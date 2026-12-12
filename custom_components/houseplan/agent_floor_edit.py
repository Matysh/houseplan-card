"""MCP proposals and the authenticated browser's confirmation of a saved-floor edit."""
from __future__ import annotations

import json
from secrets import token_urlsafe
from time import monotonic
from types import SimpleNamespace

import voluptuous as vol
from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import SupportsResponse, callback
from homeassistant.helpers import llm, service

from .agent_floor import (
    _draft_link,
    _Drafts,
    _drafts,
    _EditDraft,
    _enabled,
    _may_submit,
    _read_code,
    _reserve_code,
    _tool_parameters,
    _tool_result,
)
from .auth import may_write
from .command_adapter import HaWriteAuthority, plan_commands
from .const import DOMAIN
from .core.agent_floor import MAX_DRAFT_BYTES
from .core.agent_floor_edit import FloorEditError, floor_edit_source, parse_floor_edit
from .core.command_ports import CommandError
from .core.input_policy import InputLimit
from .core.plan_graph_exact import GraphError
from .http_api import KEY_HASS
from .store import get_data

_SOURCE = "get_floor_edit_source"
_PROPOSE = "preview_floor_edit"
_SOURCE_SCHEMA = vol.Schema({vol.Required("space_id"): vol.All(str, vol.Length(min=1, max=64))})
_PROPOSE_SCHEMA = vol.Schema({vol.Required("edit_json"): vol.All(str, vol.Length(max=MAX_DRAFT_BYTES))})


class _EditAuthority(HaWriteAuthority):
    """Retire the ordinary writer on opt-out, reload or expiry, including at publication."""

    def __init__(self, base: HaWriteAuthority, drafts: _Drafts, edit: _EditDraft | None) -> None:
        super().__init__(base.hass, base.connection, base.runtime)
        self.drafts = drafts
        self.generation = drafts.generation
        self.edit = edit

    def ensure(self):
        super().ensure()
        if (self.drafts is not _drafts(self.hass) or self.generation != self.drafts.generation
                or not _enabled(self.hass)):
            raise CommandError("agent_floor_disabled")
        if self.edit is not None and self.edit.expires <= monotonic():
            raise CommandError("preview_expired")


def _commands(hass, user, drafts: _Drafts, edit: _EditDraft | None = None):
    runtime = get_data(hass)
    if runtime is None:
        raise CommandError("agent_floor_disabled")
    commands = plan_commands(hass, SimpleNamespace(user=user), runtime)
    commands.authority = _EditAuthority(commands.authority, drafts, edit)
    return commands


def _error(error):
    item = error.item if isinstance(error, FloorEditError) else None
    return {"error": error.code, **({"item": item} if item else {})}


async def _mcp_user(hass, context):
    if not _enabled(hass) or (drafts := _drafts(hass)) is None:
        raise CommandError("agent_floor_disabled")
    if not await _may_submit(hass, context):
        raise CommandError("unauthorized")
    user = await hass.auth.async_get_user(context.user_id)
    if not user or not user.is_admin or not may_write(hass, user):
        raise CommandError("unauthorized")
    return drafts, user


async def _source(hass, context, space_id: str) -> dict:
    try:
        drafts, user = await _mcp_user(hass, context)
        commands = _commands(hass, user, drafts)
        commands.authority.ensure()
        async with commands.storage.transaction() as transaction:
            pair = await commands.load(transaction, prepare=False)
        result = await commands.cpu.run(floor_edit_source, pair.config_data, pair.layout_data, space_id)
        if not await _may_submit(hass, context):
            raise CommandError("unauthorized")
        commands.authority.ensure()
        return result
    except (CommandError, GraphError, InputLimit) as error:
        return _error(error)


async def _propose(hass, context, edit_json: str) -> dict:
    try:
        drafts, user = await _mcp_user(hass, context)
        commands = _commands(hass, user, drafts)
        commands.authority.ensure()
        if len(edit_json) > MAX_DRAFT_BYTES:
            raise CommandError("too_large")
        proposal = await commands.cpu.run(parse_floor_edit, edit_json.encode())
        comparison = await commands.agent_floor_edit(proposal, preview=True)
        if len(json.dumps(comparison, ensure_ascii=False).encode()) > MAX_DRAFT_BYTES * 2:
            raise CommandError("agent_edit_capacity")
        if not await _may_submit(hass, context):
            raise CommandError("unauthorized")
        commands.authority.ensure()
        reservation = _reserve_code(drafts)
        if reservation is None:
            raise CommandError("agent_floor_draft_limit")
        code, expires = reservation
        drafts.edits[code] = _EditDraft(expires, proposal, comparison)
        return _draft_link(hass, "hp-edit", code)
    except (CommandError, GraphError, InputLimit) as error:
        return _error(error)
    except UnicodeError:
        return {"error": "invalid_floor_edit"}


class SourceTool(llm.Tool):
    name = "houseplan_get_floor_edit_source"
    integration = DOMAIN
    description = (
        "Read editable geometry and both revisions of the existing House Plan space named by space_id. "
        "Read houseplan_get_floor_skill for the edit format. Use the exact space ID from the user's House Plan prompt."
    )
    parameters = _tool_parameters(_SOURCE_SCHEMA, {"space_id": str})
    if hasattr(llm, "ToolAnnotations"):
        annotations = llm.ToolAnnotations(read_only=True, destructive=False, idempotent=True, open_world=False)

    async def async_call(self, hass, tool_input, llm_context):
        return _tool_result(await _source(hass, llm_context.context, tool_input.tool_args["space_id"]))


class ProposeTool(llm.Tool):
    name = "houseplan_preview_floor_edit"
    integration = DOMAIN
    description = (
        "Prepare a review link for a targeted edit to an existing House Plan space. "
        "Pass edit_json as a JSON string following the format from houseplan_get_floor_skill. "
        "Read houseplan_get_floor_edit_source first. Return the preview link to the user."
    )
    parameters = _tool_parameters(_PROPOSE_SCHEMA, {"edit_json": str})
    if hasattr(llm, "ToolAnnotations"):
        annotations = llm.ToolAnnotations(read_only=False, destructive=False, idempotent=False, open_world=False)

    async def async_call(self, hass, tool_input, llm_context):
        return _tool_result(await _propose(hass, llm_context.context, tool_input.tool_args["edit_json"]))


@callback
def async_register_floor_edit_actions(hass):
    async def source(call):
        return await _source(hass, call.context, call.data["space_id"])

    async def propose(call):
        return await _propose(hass, call.context, call.data["edit_json"])

    for action, handler, schema in ((_SOURCE, source, _SOURCE_SCHEMA), (_PROPOSE, propose, _PROPOSE_SCHEMA)):
        service.async_register_admin_service(hass, DOMAIN, action, handler, schema, supports_response=SupportsResponse.ONLY)


async def _browser_request(request):
    hass = request.app[KEY_HASS]
    principal = request.get("hass_user")
    if not may_write(hass, principal):
        raise CommandError("unauthorized")
    code = await _read_code(request)
    if code is None:
        raise CommandError("preview_expired")
    user = await hass.auth.async_get_user(principal.id)
    if not may_write(hass, user):
        raise CommandError("unauthorized")
    if not _enabled(hass) or (drafts := _drafts(hass)) is None:
        raise CommandError("agent_floor_disabled")
    return hass, user, drafts, code


def _browser_response(result, status=200):
    return web.json_response(result, status=status, headers={"Cache-Control": "no-store"})


def _browser_error(error):
    status = {"unauthorized": 403, "agent_floor_disabled": 403, "preview_expired": 404, "conflict": 409}.get(error.code, 400)
    return _browser_response(_error(error), status)


class AgentFloorEditPreviewView(HomeAssistantView):
    url = "/api/houseplan/agent-floor/edit-preview"
    name = "api:houseplan:agent-floor:edit-preview"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        try:
            hass, user, drafts, code = await _browser_request(request)
            edit = drafts.edits.get(code)
            if edit is None or edit.expires <= monotonic():
                raise CommandError("preview_expired")
            commands = _commands(hass, user, drafts, edit)
            async with commands.storage.transaction() as transaction:
                pair = await commands.load(transaction, prepare=False)
            commands.authority.ensure()
            if (int(pair.config_data.get("rev", 0)) != edit.proposal["config_rev"]
                    or int(pair.layout_data.get("rev", 0)) != edit.proposal["layout_rev"]):
                raise CommandError("conflict")
            if drafts.edits.get(code) is not edit:
                raise CommandError("preview_expired")
            # A second opening of the same draft replaces its confirmation token.
            edit.confirmation = (token_urlsafe(24), user.id)
            return _browser_response({**edit.comparison, "space_id": edit.proposal["space_id"],
                                      "apply_code": edit.confirmation[0]})
        except (CommandError, GraphError, InputLimit) as error:
            return _browser_error(error)


class AgentFloorEditApplyView(HomeAssistantView):
    url = "/api/houseplan/agent-floor/edit-apply"
    name = "api:houseplan:agent-floor:edit-apply"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        try:
            hass, user, drafts, code = await _browser_request(request)
            target = next(((key, edit) for key, edit in drafts.edits.items()
                           if edit.confirmation == (code, user.id) and edit.expires > monotonic()), None)
            if target is None:
                raise CommandError("preview_expired")
            draft_code, edit = target
            edit.confirmation = None
            try:
                result = await _commands(hass, user, drafts, edit).agent_floor_edit(edit.proposal, preview=False)
            except CommandError as error:
                # A transient save refusal can be retried if the draft and
                # browser claimant still own the same row. CAS still runs.
                if (error.code == "commit_failed" and drafts.edits.get(draft_code) is edit
                        and edit.confirmation is None and _enabled(hass)):
                    edit.confirmation = (code, user.id)
                raise
            if drafts.edits.get(draft_code) is edit:
                del drafts.edits[draft_code]
            return _browser_response({"ok": True, "rev": result["rev"]})
        except (CommandError, GraphError, InputLimit) as error:
            return _browser_error(error)
