"""Saved-space edits use the same validated writer and keep both revision guards."""
from __future__ import annotations

import asyncio
import copy
import json
from pathlib import Path
from urllib.parse import urlsplit

import pytest

# Home Assistant is required by the whole module (#436).
pytest.importorskip("homeassistant")

from homeassistant.core import Context
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import llm

from custom_components.houseplan.agent_floor import _drafts
from custom_components.houseplan.core.agent_floor import floor_draft_document
from custom_components.houseplan.core.agent_floor_edit import (
    FloorEditError,
    build_floor_edit,
    floor_edit_comparison,
    floor_edit_source,
    parse_floor_edit,
)
from custom_components.houseplan.core.plan_graph import project_graph_space
from tests_backend.test_ha_backup_archive import http_user, setup  # noqa: F401
from tests_backend.test_ha_house_transfer import ws_request


@pytest.fixture(autouse=True)
def _enable_custom(enable_custom_integrations):
    yield


@pytest.fixture
def sketch():
    path = Path(__file__).parents[1] / "custom_components/houseplan/skills/houseplan-floor/SKILL.md"
    return json.loads(path.read_text(encoding="utf-8").split("```json\n", 1)[1].split("```", 1)[0])


def config_for(sketch):
    left = floor_draft_document(sketch)["payload"]["config"]["spaces"][0]
    left = {**left, "id": "test-floor", "title": "Editable floor"}
    right = {"id": "other-floor", "title": "Other floor", "view_box": [0, 0, 1, 1], "coordinate_version": 1,
             "plan_graph": {"version": 1, "nodes": [], "edges": [], "rooms": [], "dependencies": []},
             "rooms": [], "partitions": [], "wall_segments": [], "walls": [], "openings": []}
    return {"model_version": 11, "settings": {}, "markers": [], "spaces": [left, right]}


def proposal(source, changes):
    keys = ("format", "version", "space_id", "config_rev", "layout_rev")
    return {**{key: source[key] for key in keys}, "changes": changes}


def test_agent_geometry_uses_coordinate_version_without_legacy_shadow(sketch):
    original = config_for(sketch)
    config = copy.deepcopy(original)
    floor = config["spaces"][0]
    assert floor["coordinate_version"] == floor.pop("cell_cm") == 1
    expected = floor_edit_source({"config": original}, {}, "test-floor")
    assert floor_edit_source({"config": config}, {}, "test-floor") == expected
    comparison = floor_edit_comparison(original, config, "test-floor")
    assert comparison["before"] == comparison["after"]
    assert "cell_cm" not in floor


def test_read_projection_round_trip_preserves_exact_coordinates(sketch):
    config = config_for(sketch)
    space = config["spaces"][0]
    graph = copy.deepcopy(space["plan_graph"])
    graph["nodes"][0]["p"] = ["q", "1", "193", "0", "1"]
    space = project_graph_space(space, graph)["space"]
    config["spaces"][0] = space
    source = floor_edit_source({"config": config, "rev": 6}, {"rev": 3}, "test-floor")
    assert set(source) == {"format", "version", "space_id", "title", "config_rev", "layout_rev",
                           "nodes", "walls", "rooms", "openings"}
    out = build_floor_edit(config, {}, proposal(source, {
        "nodes": {"set": [source["nodes"][0]]},
        "rooms": {"set": [{"id": "living", "name": "Study"}]},
    }))
    assert out["spaces"][0]["plan_graph"] == graph
    assert out["spaces"][0]["rooms"][0]["name"] == "Study"
    assert out["spaces"][1] == config["spaces"][1]
    assert out["spaces"][0]["openings"] == space["openings"]


@pytest.mark.parametrize(("changes", "code"), [
    ({"rooms": {"remove": ["living"]}}, "agent_edit_protected_room"),
    ({"walls": {"remove": [{"kind": "wall", "id": "south"}]}}, "invalid_plan_graph"),
    ({"openings": {"remove": ["entry"]}}, "agent_edit_protected_opening"),
    ({"openings": {"set": [{"id": "entry", "type": ["window"]}]}}, "invalid_floor_edit_opening"),
    ({"nodes": {"set": [{"id": "lonely", "x_cm": 50, "y_cm": 50}]}}, "agent_edit_orphan_node"),
])
def test_invalid_or_bound_edits_are_refused(sketch, changes, code):
    config = config_for(sketch)
    floor = config["spaces"][0]
    floor["rooms"][0]["area"] = "bound-study"
    floor["openings"][0]["lock"] = "lock.synthetic"
    before = copy.deepcopy(config)
    source = floor_edit_source({"config": config}, {}, "test-floor")
    assert source["rooms"][0]["linked"] and source["openings"][0]["linked"]
    assert "lock.synthetic" not in json.dumps(source)
    with pytest.raises(FloorEditError) as error:
        build_floor_edit(config, {}, proposal(source, changes))
    assert error.value.code == code
    assert config == before



def test_wall_near_positioned_device_is_protected(sketch):
    config = config_for(sketch)
    source = floor_edit_source({"config": config}, {}, "test-floor")
    pos = {"x": .85, "y": .07, "s": "test-floor"}
    layout = {"private_lamp": {**pos, "contact_basis": {
        "v": 1, "at": pos, "diameter": .02, "box": [-.01, -.01, .01, .01],
    }}}
    with pytest.raises(FloorEditError, match="agent_edit_device_contact"):
        build_floor_edit(config, layout, proposal(source, {
            "walls": {"set": [{"kind": "wall", "id": "north", "thickness_cm": 20}]},
        }))

def test_rejects_empty_or_ambiguous_proposal_envelope(sketch):
    config = config_for(sketch)
    source = floor_edit_source({"config": config}, {}, "test-floor")
    with pytest.raises(FloorEditError, match="agent_edit_no_changes"):
        build_floor_edit(config, {}, proposal(source, {}))
    raw = json.dumps(proposal(source, {"rooms": {}})).encode()
    assert parse_floor_edit(raw)["changes"] == {"rooms": {}}
    with pytest.raises(FloorEditError, match="invalid_floor_edit"):
        parse_floor_edit(raw.replace(b'"version": 1', b'"version": 1, "version": 1'))


@pytest.fixture
async def installed(hass, hass_client, sketch):
    entry, runtime = await setup(hass)
    hass.config_entries.async_update_entry(entry, options={"agent_floor": True, "admin_only": False})
    await hass.async_block_till_done()
    admin, agent = await http_user(hass, hass_client)
    user, browser = await http_user(hass, hass_client, admin=False)
    another, outsider = await http_user(hass, hass_client, admin=False)
    config = config_for(sketch)
    config["spaces"][0]["rooms"][0]["area"] = "bound-study"
    config["spaces"][0]["decor"] = [{"id": "keep-decor", "kind": "text", "x": 1.4, "y": 1.1, "text": "Keep"}]
    config["markers"] = [{"id": "keep-device", "binding": "virtual", "space": "test-floor", "room_id": "living"}]
    position = {"x": 1.5, "y": 1.1, "s": "test-floor"}
    await runtime.store.async_save({"rev": 0, "layout": {"keep-device": {
        **position, "contact_basis": {"v": 1, "at": position, "diameter": .02, "box": [-.01, -.01, .01, .01]},
    }}})
    saved = await ws_request(browser, {
        "type": "houseplan/config/set", "config": config, "expected_rev": 0, "coordinate_api": 1,
    })
    assert saved["ok"]
    return entry, runtime, admin, user, agent, browser, outsider


async def call(hass, user, action, data):
    return await hass.services.async_call("houseplan", action, data,
        blocking=True, return_response=True, context=Context(user_id=user.id))


def link_code(draft):
    assert "error" not in draft, draft
    return urlsplit(draft["preview_path"]).fragment.removeprefix("hp-edit=")


_PREVIEW = "/api/houseplan/agent-floor/edit-preview"
_APPLY = "/api/houseplan/agent-floor/edit-apply"


async def test_mcp_edit_and_browser_confirmation_use_same_authority(hass, installed):
    _entry, runtime, admin, user, _agent, browser, outsider = installed
    before = await runtime.config_store.async_load()
    layout = await runtime.store.async_load()
    context = llm.LLMContext(platform="test", context=Context(user_id=admin.id),
                             language="en", assistant="test", device_id=None)
    api = await llm.async_get_api(hass, "houseplan", context)
    tools = {tool.name: tool for tool in api.tools}

    async def llm_call(name, args):
        result = await tools[name].async_call(hass, llm.ToolInput(tool_name=name, tool_args=args), context)
        return getattr(result, "data", result)

    with pytest.raises(Unauthorized):
        await call(hass, user, "get_floor_edit_source", {"space_id": "test-floor"})
    source = await call(hass, admin, "get_floor_edit_source", {"space_id": "test-floor"})
    assert source == await llm_call("houseplan_get_floor_edit_source", {"space_id": "test-floor"})
    assert "other-floor" not in json.dumps(source)
    assert source["config_rev"] == before["rev"]
    assert source["layout_rev"] == layout["rev"]
    data = {"edit_json": json.dumps(proposal(source, {
        "rooms": {"set": [{"id": "living", "name": "Study"}]},
        "openings": {"remove": ["entry"]},
        "nodes": {"set": [{"id": "new-a", "x_cm": 120, "y_cm": 160}, {"id": "new-b", "x_cm": 195, "y_cm": 160}]},
        "walls": {"set": [{"id": "short-partition", "kind": "partition", "from": "new-a", "to": "new-b", "thickness_cm": 10}]},
    }))}
    service_code = link_code(await call(hass, admin, "preview_floor_edit", data))
    native_code = link_code(await llm_call("houseplan_preview_floor_edit", data))
    assert native_code != service_code
    assert (await browser.post(_APPLY, data=service_code)).status == 404
    first = await browser.post(_PREVIEW, data=service_code)
    assert first.status == 200, await first.text()
    assert first.headers["Cache-Control"] == "no-store"
    prepared = await first.json()
    assert prepared["changes"]["rooms"]["changed"] == ["Study"]
    assert prepared["changes"]["walls"]["added"] == ["partition:short-partition"]
    assert prepared["changes"]["openings"]["removed"] == ["entry"]
    assert prepared["before"]["view_box"] == prepared["after"]["view_box"]
    assert (await outsider.post(_APPLY, data=prepared["apply_code"])).status == 404
    assert (await runtime.config_store.async_load()) == before
    assert (await runtime.store.async_load()) == layout

    # Opening and cancelling the first preview did not publish anything.
    second = await browser.post(_PREVIEW, data=native_code)
    prepared = await second.json()
    first_reply, duplicate = await asyncio.gather(
        browser.post(_APPLY, data=prepared["apply_code"]),
        browser.post(_APPLY, data=prepared["apply_code"]),
    )
    assert sorted([first_reply.status, duplicate.status]) == [200, 404], [await first_reply.text(), await duplicate.text()]
    after = await runtime.config_store.async_load()
    assert after["rev"] == before["rev"] + 1
    assert after["config"]["spaces"][1] == before["config"]["spaces"][1]
    floor = after["config"]["spaces"][0]
    assert after["config"]["markers"] == before["config"]["markers"]
    assert floor["decor"] == before["config"]["spaces"][0]["decor"]
    assert floor["id"] == "test-floor"
    assert floor["rooms"][0]["name"] == "Study" and floor["rooms"][0]["area"] == "bound-study"
    assert floor["openings"] == [] and floor["partitions"][0]["id"] == "short-partition"
    assert (await runtime.store.async_load()) == layout


async def test_edit_refuses_layout_conflict_and_revoked_opt_in(hass, installed):
    entry, runtime, admin, _user, _agent, browser, _outsider = installed
    source = await call(hass, admin, "get_floor_edit_source", {"space_id": "test-floor"})
    data = {"edit_json": json.dumps(proposal(source, {"rooms": {"set": [{"id": "living", "name": "Study"}]}}))}
    draft = link_code(await call(hass, admin, "preview_floor_edit", data))
    result = await browser.post(_PREVIEW, data=draft)
    code = (await result.json())["apply_code"]
    layout = await runtime.store.async_load()
    await runtime.store.async_save({**layout, "rev": layout["rev"] + 1})
    assert (await browser.post(_APPLY, data=code)).status == 409
    assert (await browser.post(_PREVIEW, data=draft)).status == 409
    assert await call(hass, admin, "preview_floor_edit", data) == {"error": "conflict"}
    assert (await runtime.config_store.async_load())["rev"] == source["config_rev"]

    hass.config_entries.async_update_entry(entry, options={"agent_floor": False})
    await hass.async_block_till_done()
    assert not _drafts(hass).edits
    assert await call(hass, admin, "get_floor_edit_source", {"space_id": "test-floor"}) == {
        "error": "agent_floor_disabled",
    }
    assert (await browser.post(_PREVIEW, data=draft)).status == 403


def test_agent_reverses_the_named_painted_wall_and_keeps_adjacent_wall_editable(sketch):
    config = config_for(sketch)
    space = config["spaces"][0]
    graph = copy.deepcopy(space["plan_graph"])
    opening_hosts = {(item["host"]["kind"], item["host"]["id"]) for item in space["openings"]}
    edge, neighbour = [row for row in graph["edges"] if (row["kind"], row["id"]) not in opening_hosts][:2]
    copper = {"material": "metal", "color": "#b57755"}
    white = {"material": "paint", "color": "#ffffff"}
    edge["props"] = {**edge.get("props", {}), "finish": {"left": copper, "end": white}}
    config["spaces"][0] = project_graph_space(space, graph)["space"]
    source = floor_edit_source({"config": config}, {}, space["id"])
    assert next(row for row in source["walls"] if row["id"] == edge["id"])["finished"] is True

    rooms = [{"id": cycle["room"], "boundary": [
        {**step, "reverse": not step["reverse"]} if step["id"] == edge["id"]
        and step["kind"] == edge["kind"] else step
        for step in cycle["edges"]
    ]} for cycle in graph["rooms"]]
    result = build_floor_edit(config, {}, proposal(source, {
        "walls": {"set": [
            {"id": edge["id"], "kind": edge["kind"], "from": edge["to"], "to": edge["from"]},
            {"id": neighbour["id"], "kind": neighbour["kind"], "thickness_cm": 12},
        ]},
        "rooms": {"set": rooms},
    }))
    by_id = {row["id"]: row for row in result["spaces"][0]["plan_graph"]["edges"]}
    assert by_id[edge["id"]]["props"]["finish"] == {"right": copper, "start": white}
    assert by_id[neighbour["id"]]["cm"] == 12

    with pytest.raises(FloorEditError) as caught:
        build_floor_edit(config, {}, proposal(source, {
            "walls": {"remove": [{"id": edge["id"], "kind": edge["kind"]}]},
        }))
    assert caught.value.code == "agent_edit_finished_surface"
