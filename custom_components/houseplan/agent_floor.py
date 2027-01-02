"""Home Assistant adapters for agent-authored floor previews."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from secrets import token_urlsafe
from time import monotonic
from typing import Any

import voluptuous as vol
from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import Context, SupportsResponse, callback
from homeassistant.helpers import llm, service
from homeassistant.helpers.network import NoURLAvailableError, get_url

from .auth import may_write
from .const import CONF_AGENT_FLOOR, DOMAIN, PANEL_URL
from .core.agent_floor import DRAFT_FORMAT, DRAFT_VERSION, MAX_DRAFT_BYTES
from .core.import_export import ImportFailure, parse_document
from .http_api import KEY_HASS
from .store import get_data, get_entry

_API_ID = "houseplan"
_PREVIEW_ACTION = "preview_floor"
_SKILL_ACTION = "get_floor_skill"
_SKILL_PATH = Path(__file__).parent / "skills" / "houseplan-floor" / "SKILL.md"
_TTL = 15 * 60
_MAX_DRAFTS = 12
_CODE = re.compile(rb"[A-Za-z0-9_-]{32}\Z")
_STATE = "agent_floor"

_SKILL_SCHEMA = vol.Schema({})
_PREVIEW_SCHEMA = vol.Schema({vol.Required("draft_json"): vol.All(str, vol.Length(max=MAX_DRAFT_BYTES))})


@dataclass(slots=True)
class _EditDraft:
    expires: float
    proposal: dict
    comparison: dict
    confirmation: tuple[str, str] | None = None


@dataclass(slots=True)
class _Drafts:
    rows: dict[str, tuple[float, bytes]] = field(default_factory=dict)
    edits: dict[str, _EditDraft] = field(default_factory=dict)
    unregister: Any = None
    generation: int = 0


def _drafts(hass) -> _Drafts | None:
    return hass.data.get(DOMAIN, {}).get(_STATE)


def _enabled(hass) -> bool:
    entry = get_entry(hass)
    return entry is not None and entry.options.get(CONF_AGENT_FLOOR) is True and get_data(hass) is not None


async def _may_submit(hass, context: Context | None) -> bool:
    user = await hass.auth.async_get_user(context.user_id) if context and context.user_id else None
    return bool(user and user.is_admin and may_write(hass, user))


def _reserve_code(drafts: _Drafts) -> tuple[str, float] | None:
    now = monotonic()
    for key, (expires, _) in tuple(drafts.rows.items()):
        if expires <= now:
            del drafts.rows[key]
    for key, edit in tuple(drafts.edits.items()):
        if edit.expires <= now:
            del drafts.edits[key]
    if len(drafts.rows) + len(drafts.edits) >= _MAX_DRAFTS:
        return None
    return token_urlsafe(24), now + _TTL


def _draft_link(hass, fragment: str, code: str) -> dict:
    path = f"{PANEL_URL}#{fragment}={code}"
    result = {"preview_path": path, "expires_in_seconds": _TTL}
    try:
        result["preview_url"] = get_url(hass, prefer_external=True) + path
    except NoURLAvailableError:
        pass
    return result


async def _preview_floor(hass, context: Context | None, draft_json: str) -> dict:
    drafts = _drafts(hass)
    if drafts is None or not _enabled(hass):
        return {"error": "agent_floor_disabled"}
    if not await _may_submit(hass, context):
        return {"error": "unauthorized"}
    generation = drafts.generation
    try:
        # A length guard precedes encoding, with the byte limit enforced again.
        if len(draft_json) > MAX_DRAFT_BYTES:
            return {"error": "too_large"}
        raw = draft_json.encode()
    except UnicodeError:
        return {"error": "invalid_json"}
    if len(raw) > MAX_DRAFT_BYTES:
        return {"error": "too_large"}
    try:
        document = await hass.async_add_executor_job(parse_document, raw)
    except ImportFailure as err:
        return {"error": err.code, **({"item": err.reason} if err.reason else {})}
    if not document.get("_agent_floor"):
        return {"error": "invalid_floor_draft"}
    if not await _may_submit(hass, context):
        return {"error": "unauthorized"}
    if drafts is not _drafts(hass) or drafts.generation != generation or not _enabled(hass):
        return {"error": "agent_floor_disabled"}

    reservation = _reserve_code(drafts)
    if reservation is None:
        return {"error": "agent_floor_draft_limit"}
    code, expires = reservation
    drafts.rows[code] = (expires, raw)
    return _draft_link(hass, "hp-draft", code)


async def _read_floor_skill(hass, context: Context | None) -> dict:
    if not _enabled(hass):
        return {"error": "agent_floor_disabled"}
    if not await _may_submit(hass, context):
        return {"error": "unauthorized"}
    try:
        markdown = await hass.async_add_executor_job(_SKILL_PATH.read_text, "utf-8")
    except (OSError, UnicodeError):
        return {"error": "agent_floor_skill_unavailable"}
    if not await _may_submit(hass, context):
        return {"error": "unauthorized"}
    if not _enabled(hass):
        return {"error": "agent_floor_disabled"}
    return {"format": DRAFT_FORMAT, "version": DRAFT_VERSION, "skill_markdown": markdown}


def _tool_parameters(schema, fields):
    # The pinned older HA exposes voluptuous, while new HA uses probatio.
    if hasattr(llm, "ToolResult"):
        from probatio import Schema

        return Schema(fields)
    return schema


def _tool_result(result):
    response = getattr(llm, "ToolResult", None)
    return response(data=result) if response else result


class _ReadFloorSkillTool(llm.Tool):
    name = "houseplan_get_floor_skill"
    integration = DOMAIN
    description = (
        "Read the House Plan floor-drawing skill before preparing a draft from a measured sketch or description. "
        "Returns geometry rules and examples for a new floor or a targeted edit to an existing space."
    )
    parameters = _tool_parameters(_SKILL_SCHEMA, {})
    if hasattr(llm, "ToolAnnotations"):
        annotations = llm.ToolAnnotations(read_only=True, destructive=False, idempotent=True, open_world=False)

    async def async_call(self, hass, tool_input, llm_context):
        return _tool_result(await _read_floor_skill(hass, llm_context.context))


class _PreviewFloorTool(llm.Tool):
    name = "houseplan_preview_floor"
    integration = DOMAIN
    description = (
        "Prepare a draft of one new House Plan floor. Read houseplan_get_floor_skill first. "
        "Pass draft_json as a JSON string containing "
        "format houseplan-floor-draft, version 1, title, walls, rooms, and openings. Use centimetres. "
        "Walls have id, a and b coordinate pairs, and thickness_cm. Rooms have id, name and a closed "
        "boundary of {wall, reverse} records. Openings have id, type (door, window or passage), wall, "
        "offset_cm from the wall start to the centre, and width_cm. Split walls at junctions. "
        "Return the preview URL to the user so they can check and import it in House Plan."
    )
    parameters = _tool_parameters(_PREVIEW_SCHEMA, {"draft_json": str})

    async def async_call(self, hass, tool_input, llm_context):
        return _tool_result(await _preview_floor(hass, llm_context.context, tool_input.tool_args["draft_json"]))


class _FloorDraftAPI(llm.API):
    requires_admin = True

    async def async_get_api_instance(self, llm_context):
        from .agent_floor_edit import ProposeTool, SourceTool

        tools = ([_ReadFloorSkillTool(), _PreviewFloorTool(), SourceTool(), ProposeTool()]
                 if await _may_submit(self.hass, llm_context.context) else [])
        return llm.APIInstance(
            api=self, llm_context=llm_context, tools=tools,
            api_prompt="Read the House Plan floor-drawing skill, then prepare a preview for the user.",
        )


@callback
def async_register_floor_actions(hass):
    async def preview(call):
        return await _preview_floor(hass, call.context, call.data["draft_json"])

    async def read_skill(call):
        return await _read_floor_skill(hass, call.context)

    service.async_register_admin_service(
        hass, DOMAIN, _PREVIEW_ACTION, preview, _PREVIEW_SCHEMA, supports_response=SupportsResponse.ONLY,
    )
    service.async_register_admin_service(
        hass, DOMAIN, _SKILL_ACTION, read_skill, _SKILL_SCHEMA, supports_response=SupportsResponse.ONLY,
    )


@callback
def async_setup_floor_drafts(hass, entry):
    domain = hass.data[DOMAIN]
    drafts = domain[_STATE] = _Drafts()

    @callback
    def clear():
        drafts.generation += 1
        drafts.rows.clear()
        drafts.edits.clear()
        if drafts.unregister is not None:
            drafts.unregister()
            drafts.unregister = None

    @callback
    def update():
        if entry.options.get(CONF_AGENT_FLOOR) is not True:
            drafts.generation += 1
            drafts.rows.clear()
            drafts.edits.clear()

    async def options_changed(_hass, _entry):
        update()

    @callback
    def unload():
        clear()
        if domain.get(_STATE) is drafts:
            domain.pop(_STATE)

    entry.async_on_unload(unload)
    entry.async_on_unload(entry.add_update_listener(options_changed))
    api = _FloorDraftAPI(hass=hass, id=_API_ID, name="House Plan")
    api.requires_admin = True
    drafts.unregister = llm.async_register_api(hass, api)


async def _read_code(request: web.Request) -> str | None:
    if request.content_length is not None and request.content_length != 32:
        return None
    raw = bytearray()
    async for part in request.content.iter_chunked(33):
        raw.extend(part)
        if len(raw) > 32:
            return None
    return raw.decode("ascii") if _CODE.fullmatch(raw) else None


class AgentFloorDraftView(HomeAssistantView):
    url = "/api/houseplan/agent-floor/resolve"
    name = "api:houseplan:agent-floor:resolve"
    requires_auth = True

    async def post(self, request: web.Request) -> web.Response:
        hass = request.app[KEY_HASS]
        if not may_write(hass, request.get("hass_user")):
            return web.json_response({"error": "unauthorized"}, status=403)
        code = await _read_code(request)
        if code is None:
            return web.json_response({"error": "invalid_floor_draft"}, status=400)
        if not may_write(hass, await hass.auth.async_get_user(request["hass_user"].id)):
            return web.json_response({"error": "unauthorized"}, status=403)
        drafts = _drafts(hass)
        row = drafts.rows.get(code) if drafts is not None and _enabled(hass) else None
        if row is None or row[0] <= monotonic():
            if drafts is not None:
                drafts.rows.pop(code, None)
            return web.json_response({"error": "preview_expired"}, status=404)
        return web.Response(body=row[1], content_type="application/json", headers={"Cache-Control": "no-store"})



class AgentFloorSkillView(HomeAssistantView):
    url = "/api/houseplan/agent-floor/skill"
    name = "api:houseplan:agent-floor:skill"
    requires_auth = True

    async def get(self, request: web.Request) -> web.StreamResponse:
        if not may_write(request.app[KEY_HASS], request.get("hass_user")):
            return web.json_response({"error": "unauthorized"}, status=403)
        return web.FileResponse(_SKILL_PATH, headers={"Content-Disposition": 'attachment; filename="SKILL.md"'})
