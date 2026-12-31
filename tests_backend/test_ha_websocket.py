"""WebSocket API tests (CI): layout ops, config rev conflict, not_ready gate."""
import asyncio
import copy
import json
import logging
import threading
import time
from pathlib import Path
from types import SimpleNamespace

import pytest


@pytest.fixture(autouse=True)
def _enable_custom_integrations(enable_custom_integrations):
    """Allow loading custom_components in the test hass."""
    yield

from homeassistant.auth.const import GROUP_ID_READ_ONLY, GROUP_ID_USER
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator
from custom_components.houseplan.room_appearance import normalize_room_appearance
from custom_components.houseplan.graph_write import normalize_graph_config
from custom_components.houseplan.core.historical.scale_migration import normalize_pair
from custom_components.houseplan.core.lighting_settings import materialize_plan_lighting
from custom_components.houseplan.graph_node_write import move_graph_node_space
from custom_components.houseplan.plan_graph import project_graph_space
from custom_components.houseplan.plan_graph_exact import decode_point, encode_point, read_source_point

from custom_components.houseplan.const import (
    CONF_ADMIN_ONLY,
    DOMAIN,
    SUPPORT_API_VERSION,
    SUPPORT_PREVIEW_TTL_S,
    VERSION,
)
from custom_components.houseplan.websocket_api import (
    _space_delete_candidate, _space_delete_target, _space_marker_dependencies, _support_repairs,
)


async def _setup(
    hass: HomeAssistant, *, options: dict | None = None
) -> MockConfigEntry:
    entry = MockConfigEntry(
        domain=DOMAIN, title="House Plan", data={}, options=options or {}
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def _accepted_config(client) -> dict:
    """Re-read actual server authority before constructing the next UI intent."""
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    answer = await client.receive_json()
    assert answer["success"], answer
    return answer["result"]["config"]


def _node_intent(space, point, target, axis=None) -> dict:
    identity = next(n["id"] for n in space["plan_graph"]["nodes"]
                    if decode_point(n["p"]) == read_source_point(point))
    return {"point": point, "target": target, "axis": axis, "split_ids": {},
            "node_id": identity, "target_p": encode_point(read_source_point(target))}


def _add_current_room(config, space_id, room, cm):
    """Craft an explicit valid graph edit so domain guards, not stale carriers, judge it."""
    result = copy.deepcopy(config)
    space = next(s for s in result["spaces"] if s["id"] == space_id)
    graph = copy.deepcopy(space["plan_graph"])
    nodes = ["test-room:" + room["id"] + ":" + str(i) for i in range(len(room["poly"]))]
    edges = ["test-edge:" + room["id"] + ":" + str(i) for i in range(len(nodes))]
    graph["nodes"].extend({"id": node, "p": encode_point(read_source_point(point))}
                          for node, point in zip(nodes, room["poly"], strict=True))
    graph["edges"].extend({"kind": "wall", "id": edge, "from": nodes[i],
                          "to": nodes[(i + 1) % len(nodes)], "cm": cm} for i, edge in enumerate(edges))
    graph["rooms"].append({"room": room["id"], "edges": [
        {"kind": "wall", "id": edge, "reverse": False} for edge in edges]})
    graph["nodes"].sort(key=lambda item: item["id"])
    graph["edges"].sort(key=lambda item: item["kind"] + ":" + item["id"])
    graph["rooms"].sort(key=lambda item: item["room"])
    space["rooms"].append(copy.deepcopy(room))
    result["spaces"][result["spaces"].index(space)] = project_graph_space(space, graph)["space"]
    return result


async def _access_token_for_group(hass: HomeAssistant, group_id: str) -> str:
    """Create an authenticated non-owner client for one real HA system group."""
    user = await hass.auth.async_create_user(
        f"House Plan {group_id}", group_ids=[group_id]
    )
    refresh_token = await hass.auth.async_create_refresh_token(
        user, client_id="http://houseplan.test"
    )
    return hass.auth.async_create_access_token(refresh_token)


@pytest.mark.parametrize("opacity", [None, 0, 0.375, 1])
async def test_issue_931_plan_opacity_ws_store_reload_and_legacy_absence(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, opacity: float | None,
) -> None:
    """The real storage path preserves absent/zero/fraction/full, not a frontend default."""
    from custom_components.houseplan.store import get_data

    entry = await _setup(hass)
    client = await hass_ws_client(hass)
    source = {"spaces": [{"id": "floor", "title": "Floor", "coordinate_version": 1, "rooms": [],
                          "view_box": [0, 0, 1, 1]}], "markers": [], "settings": {}}
    if opacity is not None:
        source["spaces"][0]["plan_opacity"] = opacity
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": source, "expected_rev": 0})
    accepted = await client.receive_json()
    assert accepted["success"], accepted
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    first = (await client.receive_json())["result"]
    stored = await get_data(hass).config_store.async_load()
    assert stored["config"] == first["config"]
    space = first["config"]["spaces"][0]
    if opacity is None:
        assert "plan_opacity" not in space
    else:
        assert space["plan_opacity"] == opacity
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    from custom_components.houseplan.core.historical.scale_migration import normalize_pair
    assert (await client.receive_json())["result"]["config"] == materialize_plan_lighting(normalize_pair(first["config"], {})[0])


@pytest.mark.parametrize(("group_id", "admin_only", "allowed"), [
    (None, True, True),
    (GROUP_ID_USER, False, True),
    (GROUP_ID_USER, True, False),
    (GROUP_ID_READ_ONLY, False, False),
])
async def test_issue_892_optimize_cleanup_acl_pair_and_undo(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
    group_id: str | None, admin_only: bool, allowed: bool,
) -> None:
    """Real authenticated WS boundary: unused k is deleted/restored as one pair."""
    from custom_components.houseplan.store import get_data

    await _setup(hass, options={CONF_ADMIN_ONLY: admin_only})
    owner = await hass_ws_client(hass)
    source = {"spaces": [{"id": "floor", "title": "Floor", "coordinate_version": 1, "view_box": [0, 0, 1, 1],
                           "rooms": []}], "markers": [], "settings": {}}
    await owner.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": source, "expected_rev": 0})
    assert (await owner.receive_json())["success"]
    await owner.send_json_auto_id({"type": "houseplan/config/get"})
    snapshot = (await owner.receive_json())["result"]
    runtime = get_data(hass)
    assert runtime is not None
    original_layout = {"grp_obsolete": {"s": "deleted", "x": 0.25, "y": 0.5, "k": 1.6}}
    # Seed a pre-existing legacy position, not private application UI state.
    await runtime.store.async_save({"layout": original_layout, "rev": 1})
    client = owner if group_id is None else await hass_ws_client(
        hass, access_token=await _access_token_for_group(hass, group_id))
    await client.send_json_auto_id({"type": "houseplan/plan/optimize", "coordinate_api": 1, "config": snapshot["config"],
        "layout": {}, "expected_config_rev": snapshot["rev"], "expected_layout_rev": 1})
    answer = await client.receive_json()
    assert answer["success"] is allowed, answer
    if not allowed:
        assert answer["error"]["code"] == "unauthorized"
        assert "Houseplan write permission" in answer["error"]["message"]
        assert "administrators" not in answer["error"]["message"]
        assert (await runtime.store.async_load())["layout"] == original_layout
        assert (await runtime.config_store.async_load())["rev"] == snapshot["rev"]
        await client.send_json_auto_id({"type": "houseplan/plan/optimize_undo",
            "expected_config_rev": snapshot["rev"], "expected_layout_rev": 1})
        denied = await client.receive_json()
        assert denied["error"]["code"] == "unauthorized"
        assert "Houseplan write permission" in denied["error"]["message"]
        return
    applied = answer["result"]
    assert applied["can_undo"] is True
    assert (await runtime.store.async_load())["layout"] == {}
    # A fresh authenticated reader sees the durable pair and the existing
    # cold-client Undo handshake, not an optimistic browser-only flag.
    reader = await hass_ws_client(hass)
    await reader.send_json_auto_id({"type": "houseplan/config/get"})
    reread_config = (await reader.receive_json())["result"]
    await reader.send_json_auto_id({"type": "houseplan/layout/get"})
    reread_layout = (await reader.receive_json())["result"]
    # Optimize legitimately promotes the submitted legacy model. Compare its
    # accepted canonical storage boundary, not the pre-Optimize source shape.
    assert reread_config["config"] == (await runtime.config_store.async_load())["config"]
    assert reread_config["rev"] == applied["config_rev"]
    assert reread_layout["layout"] == {}
    assert reread_layout["rev"] == applied["layout_rev"]
    assert reread_config["can_optimize_undo"] is True
    assert reread_config["undo_kind"] == "optimize"
    await client.send_json_auto_id({"type": "houseplan/plan/optimize", "coordinate_api": 1, "config": snapshot["config"],
        "layout": {}, "expected_config_rev": snapshot["rev"], "expected_layout_rev": 1})
    stale = await client.receive_json()
    assert stale["success"] is False and stale["error"]["code"] == "conflict"
    await client.send_json_auto_id({"type": "houseplan/plan/optimize_undo",
        "expected_config_rev": applied["config_rev"], "expected_layout_rev": applied["layout_rev"]})
    restored = await client.receive_json()
    assert restored["success"], restored
    assert (await runtime.store.async_load())["layout"] == original_layout
    assert (await runtime.config_store.async_load())["config"] == snapshot["config"]
    await reader.send_json_auto_id({"type": "houseplan/layout/get"})
    assert (await reader.receive_json())["result"]["layout"] == original_layout


async def test_spiral_stair_direction_round_trip_1787(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    stairs = [
        {"id": f"helix-{i}", "kind": "spiral", "x": (10 + i * 18) / 100, "y": 0.5,
         "angle": 45, "direction": spin, "radius": 0.07, "target_space_id": "lower", **options}
        for i, (spin, options) in enumerate([
            ("clockwise", {}), ("counterclockwise", {"descending": False}),
            ("clockwise", {"descending": True}), ("counterclockwise", {"descending": True}),
        ])
    ]
    config = {"spaces": [
        {"id": "upper", "title": "Upper", "coordinate_version": 1, "view_box": [0, 0, 1, 1], "rooms": [], "stairs": stairs},
        {"id": "lower", "title": "Lower", "coordinate_version": 1, "view_box": [0, 0, 1, 1], "rooms": []},
    ], "markers": [], "settings": {}}
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0})
    saved = await client.receive_json()
    assert saved["success"], saved
    reader = await hass_ws_client(hass)
    await reader.send_json_auto_id({"type": "houseplan/config/get"})
    assert (await reader.receive_json())["result"]["config"]["spaces"][0]["stairs"] == stairs


@pytest.mark.parametrize("fixed_neighbours", [False, True])
async def test_issue_803_node_protocol_apply_undo_redo_conflict_and_acl(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, fixed_neighbours: bool,
) -> None:
    """Real registration/store/ACL and revision lock; no private WS invocation."""
    from custom_components.houseplan.wall_segment_model import commit_wall_segment_model

    entry = await _setup(hass)
    client = await hass_ws_client(hass)
    source = {"spaces": [{"id": "f", "title": "Floor", "coordinate_version": 1, "view_box": [0, 0, 1, 1], "rooms": [],
        "partitions": [{"id": "h", "a": [-1, 0], "b": [1, 0], "cm": 0},
                       {"id": "v", "a": [0, -1], "b": [0, 1], "cm": 25}],
        "openings": [{"id": "door", "type": "door", "x": 0, "y": 0.65, "length": 0.1, "angle": -90,
                      "host": {"kind": "partition", "id": "v", "t": 0.825}}]}],
        "markers": [], "settings": {}}
    if fixed_neighbours:
        source["spaces"][0]["partitions"].extend([
            {"id": "far-a", "a": [0, -1], "b": [-0.5, -1], "cm": 15},
            {"id": "far-b", "a": [0, 1], "b": [0.5, 1], "cm": 0},
        ])
    source, _ = commit_wall_segment_model(source)
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": source, "expected_rev": 0})
    saved = await client.receive_json()
    assert saved["success"], saved
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    snapshot = (await client.receive_json())["result"]
    assert snapshot["wall_node_move_api"] == 1
    assert snapshot["vacuum_dock_restart_api"] == 1
    before = snapshot["config"]["spaces"][0]
    assert before["settings"]["plan_lighting_version"] == 1
    events = []
    unsubscribe = hass.bus.async_listen("houseplan_config_updated", lambda event: events.append(event.data))
    operation = _node_intent(before, [0, 0], [.25, 0], "partition:h")
    message = {"type": "houseplan/wall/node_move", "space_id": "f", "intent": operation,
               "expected_rev": snapshot["rev"]}
    contender = await hass_ws_client(hass)
    await asyncio.gather(client.send_json_auto_id(dict(message)), contender.send_json_auto_id(dict(message)))
    answers = await asyncio.gather(client.receive_json(), contender.receive_json())
    applied = next(answer for answer in answers if answer["success"])
    rejected = next(answer for answer in answers if not answer["success"])
    assert rejected["error"]["code"] == "conflict", answers
    assert applied["success"], applied
    after = applied["result"]["config"]
    assert len(after["spaces"][0]["partitions"]) == 4 + 2 * fixed_neighbours
    assert [(e["kind"], e["id"]) for e in after["spaces"][0]["plan_graph"]["edges"]] == [
        (e["kind"], e["id"]) for e in before["plan_graph"]["edges"]]
    assert after["spaces"][0]["openings"][0]["host"]["id"] == before["openings"][0]["host"]["id"]
    await client.send_json_auto_id(message)
    stale = await client.receive_json()
    assert not stale["success"] and stale["error"]["code"] == "conflict"
    readonly = await hass_ws_client(hass, access_token=await _access_token_for_group(hass, GROUP_ID_READ_ONLY))
    await readonly.send_json_auto_id({**message, "expected_rev": applied["result"]["rev"]})
    denied = await readonly.receive_json()
    assert not denied["success"] and denied["error"]["code"] == "unauthorized"
    forged = move_graph_node_space(before, _node_intent(before, [0, 1], [0, 1.2]))
    await client.send_json_auto_id({**message, "expected_rev": applied["result"]["rev"],
                                   "direction": "undo", "before_space": forged})
    refused = await client.receive_json()
    assert not refused["success"] and refused["error"]["code"] == "node_move_invalid"
    await client.send_json_auto_id({**message, "expected_rev": applied["result"]["rev"],
                                   "direction": "undo", "before_space": before})
    undo = await client.receive_json()
    assert undo["success"], undo
    assert undo["result"]["config"]["spaces"][0] == before
    # An ordinary writer cannot replace only compatibility carriers while
    # echoing the unchanged current graph, even when this was a valid node move.
    projection_only = copy.deepcopy(undo["result"]["config"])
    projection_only["spaces"][0]["partitions"] = copy.deepcopy(after["spaces"][0]["partitions"])
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": projection_only,
                                   "expected_rev": undo["result"]["rev"]})
    ordinary = await client.receive_json()
    assert not ordinary["success"] and ordinary["error"]["code"] == "wall_model_client_outdated"
    await client.send_json_auto_id({**message, "expected_rev": undo["result"]["rev"]})
    redo = await client.receive_json()
    assert redo["success"], redo
    assert redo["result"]["config"] == after
    await hass.async_block_till_done()
    assert [event["rev"] for event in events] == [snapshot["rev"] + i for i in (1, 2, 3)]
    unsubscribe()
    # Persisted catalogue/hosts survive a real integration unload/reload.
    assert await hass.config_entries.async_unload(entry.entry_id)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    reloaded = (await client.receive_json())["result"]
    assert reloaded["config"] == normalize_pair(after, {})[0]
    # The first client save already materialized lighting; reload is not a write.
    assert reloaded["rev"] == redo["result"]["rev"]


async def test_issue_803_second_host_identity_gate_rejects_foreign_rehost(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A future planner defect must not bypass the independent identity gate."""
    from custom_components.houseplan.core import plan_commands as api
    from custom_components.houseplan.wall_segment_model import commit_wall_segment_model

    await _setup(hass)
    client = await hass_ws_client(hass)
    source = {"spaces": [{"id": "f", "title": "Floor", "coordinate_version": 1, "view_box": [0, 0, 1, 1], "rooms": [],
        "partitions": [{"id": "h", "a": [-1, 0], "b": [1, 0], "cm": 0},
                       {"id": "v", "a": [0, -1], "b": [0, 1], "cm": 25},
                       {"id": "z", "a": [2, 0], "b": [2, 1], "cm": 25},
                       {"id": "z-copy", "a": [2, 0], "b": [2, 1], "cm": 25}],
        "openings": [{"id": "foreign", "type": "door", "x": 2, "y": .5, "length": .1,
                      "angle": -90, "host": {"kind": "partition", "id": "z", "t": .5}}]}],
        "markers": [], "settings": {}}
    source, _ = commit_wall_segment_model(source)
    # Migration deduplicates a legacy coincident carrier. A deliberately
    # independent CURRENT edge keeps its own valid ID for the second gate.
    graph = copy.deepcopy(source["spaces"][0]["plan_graph"])
    original = next(edge for edge in graph["edges"] if edge["kind"] == "partition" and edge["id"] == "z")
    graph["edges"].append({**original, "id": "z-copy"})
    graph["edges"].sort(key=lambda edge: edge["kind"] + ":" + edge["id"])
    source["spaces"][0] = project_graph_space(source["spaces"][0], graph)["space"]
    assert {"z", "z-copy"} <= {p["id"] for p in source["spaces"][0]["partitions"]}
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": source, "expected_rev": 0})
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    before = (await client.receive_json())["result"]
    planner = api.node_move_candidate

    def defective_planner(*args, **kwargs):
        candidate = planner(*args, **kwargs)
        candidate["spaces"][0]["openings"][0]["host"]["id"] = "z-copy"
        return candidate

    monkeypatch.setattr(api, "node_move_candidate", defective_planner)
    events = []
    unsubscribe = hass.bus.async_listen("houseplan_config_updated", lambda event: events.append(event.data))
    await client.send_json_auto_id({"type": "houseplan/wall/node_move", "space_id": "f",
        "expected_rev": before["rev"], "intent": _node_intent(before["config"]["spaces"][0], [0, 0], [.25, 0], "partition:h")})
    refused = await client.receive_json()
    assert not refused["success"] and refused["error"]["code"] == "node_move_invalid", refused
    await hass.async_block_till_done()
    assert events == []
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    after = (await client.receive_json())["result"]
    assert after["rev"] == before["rev"] and after["config"] == before["config"]
    unsubscribe()


@pytest.mark.parametrize("failure", ["migration", "type", "unexpected", "invalid"])
async def test_issue_891_node_processing_refusal_is_safe_retryable_and_does_not_write(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch: pytest.MonkeyPatch,
    failure: str,
) -> None:
    from custom_components.houseplan.core import plan_commands as api
    from custom_components.houseplan.wall_segment_model import WallSegmentMigrationError
    import voluptuous as vol

    await _setup(hass)
    client = await hass_ws_client(hass)
    source = {"model_version": 10, "spaces": [{"id": "f", "title": "Floor", "coordinate_version": 1, "view_box": [0, 0, 1, 1], "rooms": [],
        "wall_segments": [], "partitions": [{"id": "w", "a": [0, 0], "b": [1, 0], "cm": 0}]}],
        "markers": [], "settings": {}}
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": source, "expected_rev": 0})
    saved = await client.receive_json()
    assert saved["success"], saved
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    before = (await client.receive_json())["result"]
    events = []
    unsubscribe = hass.bus.async_listen("houseplan_config_updated", lambda event: events.append(event.data))

    def broken(*args, **kwargs):
        if failure == "invalid":
            raise vol.Invalid("private request material")
        if failure == "migration":
            raise WallSegmentMigrationError("private migration material")
        if failure == "type":
            raise TypeError("private processing material")
        raise RuntimeError("private traceback material")

    monkeypatch.setattr(api, "node_move_candidate", broken)
    await client.send_json_auto_id({"type": "houseplan/wall/node_move", "space_id": "f",
        "expected_rev": before["rev"], "intent": {"point": [0, 0], "target": [.25, .25]}})
    refused = await client.receive_json()
    assert not refused["success"], refused
    assert refused["error"]["code"] == ("node_move_invalid" if failure == "invalid" else "node_move_backend_unavailable")
    assert "private" not in refused["error"]["message"]
    await hass.async_block_till_done()
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    after = (await client.receive_json())["result"]
    assert after["rev"] == before["rev"] and after["config"] == before["config"]
    assert events == []
    unsubscribe()


async def test_config_get_advertises_radar_only_while_coordinator_is_ready(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    ready = (await client.receive_json())["result"]
    assert ready["radar_stage1_api"] == 1

    from custom_components.houseplan.store import get_data

    runtime = get_data(hass)
    assert runtime is not None and runtime.radar_coordinator is not None
    coordinator = runtime.radar_coordinator
    runtime.radar_coordinator = None
    try:
        await client.send_json_auto_id({"type": "houseplan/config/get"})
        unavailable = (await client.receive_json())["result"]
        assert "radar_stage1_api" not in unavailable
    finally:
        runtime.radar_coordinator = coordinator


def _space(space_id: str, room_id: str) -> dict:
    return {
        "id": space_id, "title": space_id, "coordinate_version": 1, "view_box": [0, 0, 1, 1],
        "rooms": [{
            "id": room_id, "name": room_id,
            "poly": [[0, 0], [1, 0], [1, 1], [0, 1]],
        }],
        "plan_url": None,
    }


def test_issue_244_space_delete_dependency_and_tombstone_candidate() -> None:
    config = {
        "spaces": [_space("f1", "r1"), _space("f2", "r2")],
        "markers": [
            {"id": "all", "binding": "virtual", "space": "f1", "room_id": "r1"},
            {"id": "position", "binding": "virtual", "space": "f2"},
            {
                "id": "removed", "binding": "entity:light.old", "removed": True,
                "space": "f1", "room_id": "r1", "name": "Kept",
            },
        ],
        "settings": {
            "summary_panel": {
                "version": 1, "title": "Summary", "show_on_mobile": True,
                "blocks": [],
            },
            "show_room_tooltip": False,
            "future_namespace": {"sentinel": "kept"},
        },
    }
    config["spaces"][1]["stairs"] = [{
        "id": "stairs", "kind": "spiral", "x": 0.5, "y": 0.5,
        "angle": 0, "direction": "clockwise", "radius": 0.1,
        "target_space_id": "f1",
    }]
    layout = {"all": {"s": "f1"}, "position": {"s": "f1"}, "removed": {"s": "f1"}}
    assert _space_marker_dependencies(config, layout, "f1") == ["all", "position"]

    config["markers"] = [config["markers"][2]]
    candidate, candidate_layout, dependencies, removed_layout = _space_delete_candidate(
        config, layout, "f1",
    )
    assert dependencies == []
    assert [item["id"] for item in candidate["spaces"]] == ["f2"]
    assert candidate["spaces"][0]["stairs"][0]["target_space_id"] is None
    assert candidate["markers"][0] == {
        "id": "removed", "binding": "entity:light.old", "removed": True, "name": "Kept",
    }
    assert candidate_layout == {}
    assert removed_layout == 3
    assert candidate["settings"] == config["settings"]
    assert config["markers"][0]["space"] == "f1"
    assert config["spaces"][1]["stairs"][0]["target_space_id"] == "f1"


def test_issue_244_last_occupied_space_candidate_detaches_all_affected_markers() -> None:
    config = {
        "spaces": [_space("only", "room-only")],
        "markers": [
            {
                "id": "direct", "binding": "virtual", "space": "only",
                "room_id": "room-only", "name": "Kept", "icon": "mdi:lightbulb",
            },
            {
                "id": "position", "binding": "virtual", "name": "Position",
            },
            {
                "id": "removed", "binding": "entity:light.old", "removed": True,
                "space": "only", "room_id": "room-only", "name": "Tombstone",
            },
            {
                "id": "unrelated", "binding": "virtual", "space": "legacy",
                "name": "Unrelated",
            },
        ],
        "settings": {},
    }
    layout = {
        "direct": {"s": "only", "x": 0.1, "y": 0.2},
        "position": {"s": "only", "x": 0.3, "y": 0.4},
        "rl_room-only": {"s": "only", "x": 0.5, "y": 0.6},
    }

    candidate, candidate_layout, dependencies, removed_layout = _space_delete_candidate(
        config, layout, "only",
    )

    assert dependencies == ["direct", "position"]
    assert candidate["spaces"] == []
    assert candidate_layout == {}
    assert removed_layout == 3
    by_id = {marker["id"]: marker for marker in candidate["markers"]}
    for marker_id in ("direct", "position", "removed"):
        assert "space" not in by_id[marker_id]
        assert "room_id" not in by_id[marker_id]
    assert by_id["direct"]["icon"] == "mdi:lightbulb"
    assert by_id["unrelated"]["space"] == "legacy"
    assert config["markers"][0]["space"] == "only"
    assert layout["direct"]["s"] == "only"


async def test_issue_244_space_delete_is_authoritative_and_revision_guarded(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    config = {
        "spaces": [_space("f1", "r1"), _space("f2", "r2")],
        "markers": [{"id": "device", "binding": "virtual", "space": "f1"}],
        "settings": {},
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0,
    })
    config_set = await client.receive_json()
    assert config_set["success"]
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1, "layout": {
            "device": {"s": "f1", "x": 0.2, "y": 0.3},
            "rl_r1": {"s": "f1", "x": 0.5, "y": 0.5},
        },
    })
    layout_set = await client.receive_json()
    assert layout_set["success"]

    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1",
        "expected_config_rev": config_set["result"]["rev"],
        "expected_layout_rev": layout_set["result"]["rev"],
    })
    blocked = await client.receive_json()
    assert not blocked["success"] and blocked["error"]["code"] == "space_in_use"

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    unchanged_config = await client.receive_json()
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    unchanged_layout = await client.receive_json()
    assert unchanged_config["result"]["rev"] == config_set["result"]["rev"]
    assert unchanged_layout["result"]["rev"] == layout_set["result"]["rev"]
    # #295: the card compares this against its own version before showing the
    # «update House Plan» preflight hint — the field must be the live
    # integration VERSION, not the export-document snapshot.
    from custom_components.houseplan.const import VERSION
    assert unchanged_config["result"]["integration_version"] == VERSION

    config = copy.deepcopy(unchanged_config["result"]["config"])
    config["markers"] = [{
        "id": "device", "binding": "virtual", "space": "f1", "removed": True,
        "name": "Kept tombstone",
    }]
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": config,
        "expected_rev": unchanged_config["result"]["rev"],
    })
    config_set = await client.receive_json()
    assert config_set["success"]
    assert config_set["result"]["layout_changes"] == {"device": None}
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    before_delete_config = (await client.receive_json())["result"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    before_delete_layout = (await client.receive_json())["result"]
    assert before_delete_layout["rev"] == unchanged_layout["result"]["rev"] + 1
    assert before_delete_layout["layout"] == {"rl_r1": {"s": "f1", "x": 0.5, "y": 0.5}}
    # Tombstoning is now a paired cleanup. The former revision must still
    # refuse Delete, rather than letting a stale writer overwrite that pair.
    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1",
        "expected_config_rev": config_set["result"]["rev"],
        "expected_layout_rev": unchanged_layout["result"]["rev"],
    })
    stale = await client.receive_json()
    assert not stale["success"] and stale["error"]["code"] == "conflict"
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    assert (await client.receive_json())["result"] == before_delete_config
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    assert (await client.receive_json())["result"] == before_delete_layout
    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1",
        "expected_config_rev": before_delete_config["rev"],
        "expected_layout_rev": before_delete_layout["rev"],
    })
    deleted = await client.receive_json()
    assert deleted["success"]
    assert deleted["result"]["removed_layout"] == 1

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    final_config = (await client.receive_json())["result"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    final_layout = (await client.receive_json())["result"]
    assert [item["id"] for item in final_config["config"]["spaces"]] == ["f2"]
    assert final_config["config"]["markers"][0] == {
        "id": "device", "binding": "virtual", "removed": True,
        "name": "Kept tombstone",
    }
    assert final_layout["layout"] == {}
    assert final_config["rev"] == before_delete_config["rev"] + 1
    assert final_layout["rev"] == before_delete_layout["rev"] + 1
    assert final_config["can_optimize_undo"] is True
    assert final_config["undo_kind"] == "space_delete"
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo", "expected_config_rev": final_config["rev"],
        "expected_layout_rev": final_layout["rev"],
    })
    restored = await client.receive_json()
    assert restored["success"], restored
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    restored_config = (await client.receive_json())["result"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    restored_layout = (await client.receive_json())["result"]
    assert restored_config["config"] == before_delete_config["config"]
    assert restored_layout["layout"] == before_delete_layout["layout"]
    assert restored_config["rev"] == final_config["rev"] + 1
    assert restored_layout["rev"] == final_layout["rev"] + 1
    assert restored_config["can_optimize_undo"] is False


async def test_issue_244_last_occupied_space_delete_preserves_marker_records(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    config = {
        "spaces": [_space("only", "room-only")],
        "markers": [{
            "id": "device", "binding": "virtual", "space": "only",
            "room_id": "room-only", "name": "Kept", "icon": "mdi:lightbulb",
        }],
        "settings": {},
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0,
    })
    config_set = await client.receive_json()
    assert config_set["success"]
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1,
        "layout": {"device": {"s": "only", "x": 0.2, "y": 0.3}},
    })
    layout_set = await client.receive_json()
    assert layout_set["success"]

    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "only",
        "expected_config_rev": config_set["result"]["rev"],
        "expected_layout_rev": layout_set["result"]["rev"],
    })
    deleted = await client.receive_json()
    assert deleted["success"]

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    final_config = (await client.receive_json())["result"]["config"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    final_layout = (await client.receive_json())["result"]["layout"]
    assert final_config["spaces"] == []
    assert final_config["markers"] == [{
        "id": "device", "binding": "virtual", "name": "Kept",
        "icon": "mdi:lightbulb",
    }]
    assert final_layout == {}


# ---- #819: space delete together with its markers ---------------------------

_SPACE_DELETE_WITH_MARKERS = (
    Path(__file__).parents[1] / "test" / "fixtures" / "space-delete-with-markers.json"
)


def _space_delete_with_markers_cases() -> list[dict]:
    return json.loads(_SPACE_DELETE_WITH_MARKERS.read_text(encoding="utf-8"))["cases"]


@pytest.mark.parametrize(
    "case", _space_delete_with_markers_cases(), ids=lambda case: case["name"],
)
def test_issue_819_space_delete_target_matches_the_card_fixture(case: dict) -> None:
    """The shared fixture: the card's mirror counts and deletes the same set."""
    config = copy.deepcopy(case["config"])
    layout = copy.deepcopy(case["layout"])
    assert _space_marker_dependencies(config, layout, case["spaceId"]) == case["dependencies"]

    target_config, target_layout, dependencies, removed_layout, removed_markers = (
        _space_delete_target(config, layout, case["spaceId"], remove_markers=case.get("removeMarkers", True))
    )

    assert removed_markers == case["removedMarkers"]
    assert target_config == case["configAfter"]
    assert target_layout == case["layoutAfter"]
    assert removed_layout == len(case["layout"]) - len(case["layoutAfter"])
    if case["removedMarkers"]:
        assert dependencies == []
    assert config == case["config"], "input config is immutable"
    assert layout == case["layout"], "input layout is immutable"


def test_issue_819_space_delete_target_without_the_flag_is_the_244_candidate() -> None:
    case = _space_delete_with_markers_cases()[0]
    assert _space_delete_target(case["config"], case["layout"], case["spaceId"]) == (
        *_space_delete_candidate(case["config"], case["layout"], case["spaceId"]), [],
    )


async def _seed_space_delete_with_markers(
    hass: HomeAssistant, client,
) -> tuple[dict, int, int, dict]:
    """Store the fixture pair, its attachments, trails and a switched-off light."""
    from custom_components.houseplan.const import FILES_DIR
    from custom_components.houseplan.core.graph_write import normalize_graph_config

    case = _space_delete_with_markers_cases()[0]
    case["config"], case["layout"] = normalize_pair(normalize_graph_config(case["config"]), case["layout"])
    case["configAfter"], case["layoutAfter"] = normalize_pair(normalize_graph_config(case["configAfter"]), case["layoutAfter"])
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": copy.deepcopy(case["config"]),
        "expected_rev": 0,
    })
    config_set = await client.receive_json()
    assert config_set["success"], config_set
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1, "layout": copy.deepcopy(case["layout"]),
    })
    layout_set = await client.receive_json()
    assert layout_set["success"], layout_set
    await client.send_json_auto_id({
        "type": "houseplan/virtual_light/toggle", "marker_id": "by_layout",
    })
    toggled = await client.receive_json()
    assert toggled["success"] and toggled["result"]["on"] is False

    files = Path(hass.config.path(FILES_DIR))

    def _write() -> None:
        for name in ("by_space/manual.pdf", "by_layout/leftover.pdf", "keeper/wiring.pdf"):
            (files / name).parent.mkdir(parents=True, exist_ok=True)
            (files / name).write_bytes(b"%PDF-1.4")

    await hass.async_add_executor_job(_write)
    recorder = hass.data[DOMAIN]["trail_recorder"]
    recorder.book.data = {
        marker_id: {"current": {"points": [[1, 2]]}}
        for marker_id in ("hidden_room", "keeper")
    }
    await recorder.store.async_save(copy.deepcopy(recorder.book.data))
    # The layout writer forgets the tombstone's position on its own.
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    stored_layout = (await client.receive_json())["result"]["layout"]
    return case, config_set["result"]["rev"], layout_set["result"]["rev"], stored_layout


async def test_issue_819_space_delete_with_markers_is_one_authoritative_write(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """AC2: one pair write deletes the space and its markers like the dialog's Delete."""
    from homeassistant.const import EVENT_CALL_SERVICE

    from custom_components.houseplan.const import FILES_DIR

    await _setup(hass)
    client = await hass_ws_client(hass)
    case, config_rev, layout_rev, stored_layout = await _seed_space_delete_with_markers(hass, client)

    # Without the flag the answer is the old one and nothing is written.
    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1",
        "expected_config_rev": config_rev, "expected_layout_rev": layout_rev,
    })
    blocked = await client.receive_json()
    assert not blocked["success"] and blocked["error"]["code"] == "space_in_use"
    assert "4 active marker" in blocked["error"]["message"]
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    before_delete_config = (await client.receive_json())["result"]

    events: list[str] = []
    service_calls: list[object] = []
    unsubscribe = [
        hass.bus.async_listen(name, lambda event: events.append(event.event_type))
        for name in ("houseplan_config_updated", "houseplan_layout_updated")
    ]
    unsubscribe.append(hass.bus.async_listen(EVENT_CALL_SERVICE, service_calls.append))
    try:
        await client.send_json_auto_id({
            "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1",
            "expected_config_rev": config_rev, "expected_layout_rev": layout_rev,
            "remove_markers": True,
        })
        deleted = await client.receive_json()
        await hass.async_block_till_done()
    finally:
        for stop in unsubscribe:
            stop()
    assert deleted["success"], deleted
    assert deleted["result"]["config_rev"] == config_rev + 1
    assert deleted["result"]["layout_rev"] == layout_rev + 1
    assert deleted["result"]["removed_markers"] == case["removedMarkers"]
    assert deleted["result"]["removed_layout"] == len(stored_layout) - len(case["layoutAfter"])
    assert sorted(events) == ["houseplan_config_updated", "houseplan_layout_updated"]
    assert service_calls == [], "Home Assistant entities and devices are not touched"

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    final = (await client.receive_json())["result"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    final_layout = (await client.receive_json())["result"]
    assert final["rev"] == config_rev + 1 and final_layout["rev"] == layout_rev + 1
    assert [space["id"] for space in final["config"]["spaces"]] == ["f2"]
    by_id = {marker["id"]: marker for marker in final["config"]["markers"]}
    for tombstone in ("by_space", "hidden_room"):
        assert by_id[tombstone] == {
            "id": tombstone, "binding": by_id[tombstone]["binding"],
            "removed": True, "hidden": True,
        }
    assert "lamp_twin" not in by_id and "by_layout" not in by_id
    assert by_id["keeper"]["controls"] == ["light.kitchen", "marker:keeper_light"]
    assert by_id["keeper_light"].get("controls") is None
    strips = {strip["id"]: strip for strip in final["config"]["spaces"][0]["led_strips"]}
    assert strips["strip"]["marker"] is None and strips["strip"]["active"] is True
    assert strips["kept_strip"]["marker"] == "keeper"
    remaining = final["config"]["spaces"][0]
    assert remaining["stairs"] == case["configAfter"]["spaces"][0]["stairs"]
    assert by_id["keeper"]["vacuum"] == case["configAfter"]["markers"][1]["vacuum"]
    assert final["config"]["settings"]["marker_area_snapshot"] == {
        "keeper": {"binding": "entity:switch.keeper", "area": "bedroom"},
    }
    assert set(final_layout["layout"]) == set(case["layoutAfter"])
    assert final["virtual_lights"]["off"] == [], "the manual light state goes with its marker"

    files = Path(hass.config.path(FILES_DIR))
    exists = await hass.async_add_executor_job(lambda: {
        name: (files / name).exists()
        for name in ("by_space", "by_layout", "keeper/wiring.pdf")
    })
    assert exists == {"by_space": True, "by_layout": False, "keeper/wiring.pdf": True}
    assert final["can_optimize_undo"] is True and final["undo_kind"] == "space_delete"
    recorder = hass.data[DOMAIN]["trail_recorder"]
    assert set(recorder.book.data) == {"keeper"}

    # #1287 retains referenced attachments while the one-deep Undo is live;
    # unrelated leftovers are still cleaned immediately. Undo restores the
    # accepted pair and its PDF, never the previous runtime cleaning trail.
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo", "expected_config_rev": final["rev"],
        "expected_layout_rev": final_layout["rev"],
    })
    restored = await client.receive_json()
    assert restored["success"], restored
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    restored_config = (await client.receive_json())["result"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    restored_layout = (await client.receive_json())["result"]
    assert restored_config["config"] == before_delete_config["config"]
    assert restored_layout["layout"] == stored_layout
    assert restored_config["rev"] == final["rev"] + 1
    assert restored_layout["rev"] == final_layout["rev"] + 1
    assert restored_config["can_optimize_undo"] is False
    assert await hass.async_add_executor_job((files / "by_space/manual.pdf").is_file)
    assert set(recorder.book.data) == {"keeper"}

    # A later ordinary edit expires a second Delete's Undo and releases only
    # its no-longer-referenced PDF, preserving the surviving device's file.
    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1", "remove_markers": True,
        "expected_config_rev": restored_config["rev"], "expected_layout_rev": restored_layout["rev"],
    })
    deleted_again = await client.receive_json()
    assert deleted_again["success"], deleted_again
    assert deleted_again["result"]["config_rev"] == restored_config["rev"] + 1
    assert deleted_again["result"]["layout_rev"] == restored_layout["rev"] + 1
    assert await hass.async_add_executor_job((files / "by_space/manual.pdf").is_file)
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    expiring = (await client.receive_json())["result"]
    edit = copy.deepcopy(expiring["config"])
    edit["spaces"][0]["title"] += " edited"
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": edit, "expected_rev": expiring["rev"],
    })
    saved = await client.receive_json()
    assert saved["success"], saved
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    expired = (await client.receive_json())["result"]
    assert expired["can_optimize_undo"] is False
    assert expired["config"] == edit
    exists = await hass.async_add_executor_job(lambda: {
        name: (files / name).exists()
        for name in ("by_space/manual.pdf", "by_layout", "keeper/wiring.pdf")
    })
    assert exists == {"by_space/manual.pdf": False, "by_layout": False, "keeper/wiring.pdf": True}


async def test_issue_819_space_delete_with_markers_conflict_deletes_nothing(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """AC4: a plan changed after the confirmation keeps the space and every marker."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    _case, config_rev, layout_rev, stored_layout = await _seed_space_delete_with_markers(
        hass, client,
    )
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    before = (await client.receive_json())["result"]["config"]

    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1",
        "expected_config_rev": config_rev - 1, "expected_layout_rev": layout_rev,
        "remove_markers": True,
    })
    stale = await client.receive_json()
    assert not stale["success"] and stale["error"]["code"] == "conflict"

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    after = (await client.receive_json())["result"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    after_layout = (await client.receive_json())["result"]
    assert after["rev"] == config_rev and after_layout["rev"] == layout_rev
    assert after["config"] == before
    assert after_layout["layout"] == stored_layout
    assert set(hass.data[DOMAIN]["trail_recorder"].book.data) == {"hidden_room", "keeper"}


async def test_issue_819_last_space_ignores_the_flag(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """AC5: the last space detaches its markers, with or without the flag."""
    from custom_components.houseplan.core.graph_write import normalize_graph_config

    await _setup(hass)
    client = await hass_ws_client(hass)
    case = _space_delete_with_markers_cases()[1]
    case["config"], case["layout"] = normalize_pair(normalize_graph_config(case["config"]), case["layout"])
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": copy.deepcopy(case["config"]),
        "expected_rev": 0,
    })
    config_set = await client.receive_json()
    assert config_set["success"], config_set
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1, "layout": copy.deepcopy(case["layout"]),
    })
    layout_set = await client.receive_json()
    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": case["spaceId"],
        "expected_config_rev": config_set["result"]["rev"],
        "expected_layout_rev": layout_set["result"]["rev"],
        "remove_markers": True,
    })
    deleted = await client.receive_json()
    assert deleted["success"] and deleted["result"]["removed_markers"] == []
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    final = (await client.receive_json())["result"]["config"]
    assert final["spaces"] == [] and final["markers"] == case["configAfter"]["markers"]


async def test_issue_826_absent_space_delete_preserves_dangling_references(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch,
) -> None:
    """The endpoint rejects absent targets before candidate cleanup or storage."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    case, config_rev, layout_rev, _ = await _seed_space_delete_with_markers(hass, client)
    runtime = get_data(hass)
    config = copy.deepcopy(case["config"])
    config["spaces"][1]["stairs"][0]["target_space_id"] = "missing"
    keeper = next(marker for marker in config["markers"] if marker["id"] == "keeper")
    keeper["vacuum"]["map_routes"][0]["space"] = "missing"
    await runtime.config_store.async_save({"config": config, "rev": config_rev})
    before_config = copy.deepcopy(await runtime.config_store.async_load())
    before_layout = copy.deepcopy(await runtime.store.async_load())
    writes: list[dict] = []

    async def unexpected_write(value: dict) -> None:
        writes.append(copy.deepcopy(value))

    monkeypatch.setattr(runtime.config_store, "async_save", unexpected_write)
    monkeypatch.setattr(runtime.store, "async_save", unexpected_write)
    for remove_markers in (False, True):
        await client.send_json_auto_id({
            "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "missing",
            "expected_config_rev": config_rev, "expected_layout_rev": layout_rev,
            "remove_markers": remove_markers,
        })
        rejected = await client.receive_json()
        assert not rejected["success"] and rejected["error"]["code"] == "space_not_found"
        assert await runtime.config_store.async_load() == before_config
        assert await runtime.store.async_load() == before_layout
    assert writes == []


async def test_layout_roundtrip(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)

    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    resp = await client.receive_json()
    assert resp["success"] and resp["result"]["layout"] == {}

    await client.send_json_auto_id(
        {"type": "houseplan/layout/set", "coordinate_api": 1, "layout": {"dev1": {"s": "f1", "x": 0.5, "y": 0.5}}}
    )
    assert (await client.receive_json())["success"]

    await client.send_json_auto_id(
        {"type": "houseplan/layout/update", "coordinate_api": 1, "device_id": "dev2", "pos": {"s": "f1", "x": 0.1, "y": 0.2}}
    )
    assert (await client.receive_json())["success"]

    await client.send_json_auto_id({"type": "houseplan/layout/delete", "device_id": "dev1"})
    assert (await client.receive_json())["success"]

    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    resp = await client.receive_json()
    assert set(resp["result"]["layout"]) == {"dev2"}


async def test_deleted_marker_rejects_a_stale_layout_update(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """A late drag from another tab must not resurrect a deleted position."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    cfg = {
        "spaces": [],
        "markers": [
            {"id": "dev1", "binding": "device:dev1", "removed": True},
            {"id": "dev_both", "binding": "device:old", "removed": True},
            {"id": "dev_both", "binding": "device:current"},
            {"id": "v_live", "binding": "virtual", "name": "Still here"},
            {"id": "v_real", "binding": "device:real-device"},
        ],
        "settings": {},
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": cfg, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]

    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1,
        "device_id": "dev1",
        "pos": {"s": "f1", "x": 0.1, "y": 0.2},
    })
    ignored = await client.receive_json()
    assert ignored["success"] and ignored["result"]["ignored"] == "removed"

    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1,
        "device_id": "dev_both",
        "pos": {"s": "f1", "x": 0.15, "y": 0.25},
    })
    tombstone_and_live = await client.receive_json()
    assert tombstone_and_live["success"]
    assert "ignored" not in tombstone_and_live["result"]

    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1,
        "device_id": "v_deleted",
        "pos": {"s": "f1", "x": 0.3, "y": 0.4},
    })
    ignored_virtual = await client.receive_json()
    assert ignored_virtual["success"]
    assert ignored_virtual["result"]["ignored"] == "missing_virtual"

    # `v_` is only the historical virtual naming convention. An explicit
    # non-virtual marker with that prefix must remain positionable.
    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1,
        "device_id": "v_real",
        "pos": {"s": "f1", "x": 0.2, "y": 0.25},
    })
    real = await client.receive_json()
    assert real["success"] and "ignored" not in real["result"]

    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    assert (await client.receive_json())["result"]["layout"] == {
        "dev_both": {"s": "f1", "x": 0.15, "y": 0.25},
        "v_real": {"s": "f1", "x": 0.2, "y": 0.25},
    }

    # The compatibility wholesale endpoint applies the same filter.
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1,
        "layout": {
            "dev1": {"s": "f1", "x": 0.1, "y": 0.2},
            "v_deleted": {"s": "f1", "x": 0.3, "y": 0.4},
            "v_live": {"s": "f1", "x": 0.4, "y": 0.5},
            "v_real": {"s": "f1", "x": 0.45, "y": 0.55},
            "rl_r1": {"s": "f1", "x": 0.35, "y": 0.45},
            "ordinary_auto_device": {"s": "f1", "x": 0.5, "y": 0.6},
        },
        "expected_rev": 2,
    })
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    assert (await client.receive_json())["result"]["layout"] == {
        "v_live": {"s": "f1", "x": 0.4, "y": 0.5},
        "v_real": {"s": "f1", "x": 0.45, "y": 0.55},
        "rl_r1": {"s": "f1", "x": 0.35, "y": 0.45},
        "ordinary_auto_device": {"s": "f1", "x": 0.5, "y": 0.6},
    }


async def test_standalone_label_patch_keeps_legacy_ha_point_writes(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    facts = (await client.receive_json())["result"]
    assert facts["room_label_layout_api"] == 1
    assert "room_label_layout_patch_api" not in facts
    saved = {
        "rl_room": {"s": "floor", "x": .25, "y": .35, "k": 1.2},
        "automatic_device": {"s": "floor", "x": .5, "y": .55},
    }
    for key, position in saved.items():
        await client.send_json_auto_id({
            "type": "houseplan/layout/update", "coordinate_api": 1, "device_id": key, "pos": position,
        })
        assert (await client.receive_json())["success"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    assert (await client.receive_json())["result"]["layout"] == saved


async def test_trail_delete_clears_the_server_book(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    await _setup(hass)
    recorder = hass.data[DOMAIN]["trail_recorder"]
    recorder.book.data["m1"] = {"current": {"points": [[1, 2]]}}
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/trail/delete", "marker_id": "m1"})
    response = await client.receive_json()
    assert response["success"] and response["result"]["removed"] is True
    assert "m1" not in recorder.book.data


async def test_trail_delete_rejects_non_admin_without_mutation(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    await _setup(hass)
    recorder = hass.data[DOMAIN]["trail_recorder"]
    recorder.book.data["m1"] = {"current": {"points": [[1, 2]]}}
    # The current HA harness authenticates websocket clients by access token;
    # older releases accepted a `user=` shortcut which no longer exists.
    client = await hass_ws_client(hass, access_token=hass_read_only_access_token)
    await client.send_json_auto_id({"type": "houseplan/trail/delete", "marker_id": "m1"})
    response = await client.receive_json()
    assert not response["success"] and response["error"]["code"] == "unauthorized"
    assert "m1" in recorder.book.data


async def test_config_set_purges_tombstoned_and_absent_trails_durably(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """#335 AC1/AC2: the durable config owns the durable trail book."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    initial = {
        "spaces": [],
        "markers": [
            {"id": "tombstone", "binding": "entity:vacuum.tombstone"},
            {"id": "hard_drop", "binding": "entity:vacuum.hard_drop"},
            {"id": "live", "binding": "entity:vacuum.live"},
            {
                "id": "hidden", "binding": "entity:vacuum.hidden",
                "hidden": True,
            },
        ],
        "settings": {},
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": initial, "expected_rev": 0,
    })
    first = await client.receive_json()
    assert first["success"]
    await hass.async_block_till_done()

    recorder = hass.data[DOMAIN]["trail_recorder"]
    recorder.book.data = {
        marker_id: {"current": {"points": [[index, index + 1]]}}
        for index, marker_id in enumerate(("tombstone", "hard_drop", "live", "hidden"))
    }
    await recorder.store.async_save(copy.deepcopy(recorder.book.data))

    candidate = copy.deepcopy(initial)
    candidate["markers"] = [
        {
            "id": "tombstone", "binding": "entity:vacuum.tombstone",
            "removed": True, "hidden": True,
        },
        {"id": "live", "binding": "entity:vacuum.live"},
        {
            "id": "hidden", "binding": "entity:vacuum.hidden",
            "hidden": True,
        },
    ]
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": candidate,
        "expected_rev": first["result"]["rev"],
    })
    removed = await client.receive_json()
    assert removed["success"]
    assert set(recorder.book.data) == {"live", "hidden"}
    assert set(await recorder.store.async_load() or {}) == {"live", "hidden"}

    # A semantic no-op is not a lifecycle transition and must not perform a
    # surprise cleanup. A later real config commit will reconcile this orphan.
    recorder.book.data["late_orphan"] = {"current": {"points": [[9, 10]]}}
    await recorder.store.async_save(copy.deepcopy(recorder.book.data))
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": candidate,
        "expected_rev": removed["result"]["rev"],
    })
    noop = await client.receive_json()
    assert noop["success"] and noop["result"]["rev"] == removed["result"]["rev"]
    assert "late_orphan" in recorder.book.data
    assert "late_orphan" in (await recorder.store.async_load() or {})


async def test_issue_495_config_set_dropping_a_route_purges_its_runs_durably(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """#495 AC6: a route deleted from a live marker takes its runs off the disk, not just out of memory."""
    await _setup(hass)
    client = await hass_ws_client(hass)

    def robot(*route_ids: str) -> dict:
        return {
            "id": "robot", "binding": "entity:vacuum.robot", "space": "f1",
            "vacuum": {"source": "camera.map", "map_routes": [
                {"id": route_id, "source": "camera.map", "map_id": route_id,
                 "space": "f1", "calibration": [1, 0, 0, 0, 1, 0]}
                for route_id in route_ids
            ]},
        }

    initial = {"spaces": [_space("f1", "r1")], "markers": [robot("vr_old", "vr_keep")], "settings": {}}
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": initial, "expected_rev": 0,
    })
    first = await client.receive_json()
    assert first["success"], first
    await hass.async_block_till_done()

    recorder = hass.data[DOMAIN]["trail_recorder"]
    recorder.book.data = {"robot": {
        "current": {"route_id": "vr_old", "map_id": "vr_old", "points": [[1, 2]]},
        "previous": {"route_id": "vr_keep", "map_id": "vr_keep", "points": [[3, 4]]},
    }}
    await recorder.store.async_save(copy.deepcopy(recorder.book.data))

    candidate = {**await _accepted_config(client), "markers": [robot("vr_keep")]}
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": candidate,
        "expected_rev": first["result"]["rev"],
    })
    dropped = await client.receive_json()
    assert dropped["success"], dropped

    await client.send_json_auto_id({"type": "houseplan/trail/get"})
    trails = (await client.receive_json())["result"]["trails"]
    assert trails["robot"].get("current") is None
    assert trails["robot"]["previous"]["route_id"] == "vr_keep"
    durable = await recorder.store.async_load() or {}
    assert durable["robot"].get("current") is None, "the dropped run must not survive a restart"
    assert durable["robot"]["previous"]["route_id"] == "vr_keep"


async def test_config_rev_conflict(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    cfg = {"spaces": [], "markers": [], "settings": {}}

    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": cfg, "expected_rev": 0})
    resp = await client.receive_json()
    assert resp["success"] and resp["result"]["rev"] == 1

    # stale expected_rev must be rejected with `conflict`
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": cfg, "expected_rev": 0})
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "conflict"

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    resp = await client.receive_json()
    assert resp["result"]["rev"] == 1


async def test_issue_340_config_set_without_revision_is_bootstrap_only(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A missing revision may initialise an empty store, never replace it."""
    from custom_components.houseplan import websocket_api as wsapi
    from custom_components.houseplan.store import OPTIMIZE_BACKUP, get_data

    wsapi._MISSING_REV_DEBUGGED.discard("config/set")
    await _setup(hass)
    first_client = await hass_ws_client(hass)
    stale_client = await hass_ws_client(hass)
    first_config = {
        "spaces": [],
        "markers": [{"id": "first", "binding": "virtual", "name": "First"}],
        "settings": {},
    }
    stale_config = {
        "spaces": [],
        "markers": [{"id": "stale-secret", "binding": "virtual", "name": "Stale"}],
        "settings": {},
    }
    config_events: list[dict] = []
    hass.bus.async_listen(
        "houseplan_config_updated", lambda event: config_events.append(event.data)
    )

    # The sole legacy compatibility path: before any document exists there is
    # no newer work to overwrite.  The write becomes rev 1 under write_lock.
    await first_client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": copy.deepcopy(first_config),
    })
    bootstrap = await first_client.receive_json()
    await hass.async_block_till_done()
    assert bootstrap["success"] and bootstrap["result"]["rev"] == 1
    assert config_events == [{"rev": 1}]

    runtime = get_data(hass)
    assert runtime is not None
    stored_before = copy.deepcopy(await runtime.config_store.async_load())
    backup = {
        "kind": "optimize",
        "after_config_rev": 1,
        "after_layout_rev": 7,
        "sentinel": "keep",
    }
    await runtime.store.async_save({
        "layout": {}, "rev": 7, OPTIMIZE_BACKUP: copy.deepcopy(backup),
    })
    config_events.clear()

    with caplog.at_level(logging.DEBUG, logger="custom_components.houseplan.websocket_api"):
        await stale_client.send_json_auto_id({
            "type": "houseplan/config/set", "coordinate_api": 1, "config": copy.deepcopy(stale_config),
        })
        rejected = await stale_client.receive_json()
    await hass.async_block_till_done()
    assert not rejected["success"]
    assert rejected["error"]["code"] == "conflict"
    assert "revision is required" in rejected["error"]["message"].lower()
    assert await runtime.config_store.async_load() == stored_before
    assert (await runtime.store.async_load())[OPTIMIZE_BACKUP] == backup
    assert config_events == []
    ws_records = [
        record for record in caplog.records
        if record.name == "custom_components.houseplan.websocket_api"
    ]
    assert any("write rejected" in record.getMessage() for record in ws_records)
    assert all("stale-secret" not in record.getMessage() for record in ws_records)

    # Even an exact semantic no-op may not be used to bypass the CAS guard.
    with caplog.at_level(logging.DEBUG, logger="custom_components.houseplan.websocket_api"):
        await stale_client.send_json_auto_id({
            "type": "houseplan/config/set", "coordinate_api": 1, "config": copy.deepcopy(first_config),
        })
        noop_without_revision = await stale_client.receive_json()
    await hass.async_block_till_done()
    assert not noop_without_revision["success"]
    assert noop_without_revision["error"]["code"] == "conflict"
    assert await runtime.config_store.async_load() == stored_before
    assert config_events == []
    assert sum(
        "config/set without expected_rev" in record.getMessage()
        for record in caplog.records
        if record.name == "custom_components.houseplan.websocket_api"
    ) == 1

    # The same client succeeds after reading and returning the current rev.
    await stale_client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": copy.deepcopy(stale_config),
        "expected_rev": 1,
    })
    retried = await stale_client.receive_json()
    assert retried["success"] and retried["result"]["rev"] == 2


async def test_issue_356_layout_set_without_revision_is_bootstrap_only(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A revision-less wholesale layout may initialise, never replace, a store."""
    from custom_components.houseplan import websocket_api as wsapi
    from custom_components.houseplan.store import OPTIMIZE_BACKUP, get_data

    wsapi._MISSING_REV_DEBUGGED.discard("layout/set")
    await _setup(hass)
    first_client = await hass_ws_client(hass)
    stale_client = await hass_ws_client(hass)
    first_layout = {"first": {"s": "floor", "x": 0.2, "y": 0.3}}
    stale_layout = {"stale-secret": {"s": "floor", "x": 0.8, "y": 0.7}}
    layout_events: list[dict] = []
    hass.bus.async_listen(
        "houseplan_layout_updated", lambda event: layout_events.append(event.data)
    )

    # Revision zero has no saved work to overwrite, so it is the sole
    # compatibility path that may omit expected_rev.
    await first_client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1, "layout": copy.deepcopy(first_layout),
    })
    bootstrap = await first_client.receive_json()
    await hass.async_block_till_done()
    assert bootstrap["success"] and bootstrap["result"]["rev"] == 1
    assert layout_events == [{"rev": 1}]

    runtime = get_data(hass)
    assert runtime is not None
    backup = {
        "kind": "optimize",
        "after_config_rev": 4,
        "after_layout_rev": 1,
        "sentinel": "keep",
    }
    stored_before = copy.deepcopy(await runtime.store.async_load())
    await runtime.store.async_save({
        **stored_before, OPTIMIZE_BACKUP: copy.deepcopy(backup),
    })
    stored_before = copy.deepcopy(await runtime.store.async_load())
    layout_events.clear()

    with caplog.at_level(
        logging.DEBUG, logger="custom_components.houseplan.websocket_api",
    ):
        await stale_client.send_json_auto_id({
            "type": "houseplan/layout/set", "coordinate_api": 1, "layout": copy.deepcopy(stale_layout),
        })
        rejected = await stale_client.receive_json()
    await hass.async_block_till_done()
    assert not rejected["success"]
    assert rejected["error"]["code"] == "conflict"
    assert "revision is required" in rejected["error"]["message"].lower()
    assert await runtime.store.async_load() == stored_before
    assert layout_events == []
    ws_records = [
        record for record in caplog.records
        if record.name == "custom_components.houseplan.websocket_api"
    ]
    assert any("write rejected" in record.getMessage() for record in ws_records)
    assert all("stale-secret" not in record.getMessage() for record in ws_records)

    # An equal body is still a write attempt and must not bypass the CAS guard.
    with caplog.at_level(logging.DEBUG, logger="custom_components.houseplan.websocket_api"):
        await stale_client.send_json_auto_id({
            "type": "houseplan/layout/set", "coordinate_api": 1, "layout": copy.deepcopy(first_layout),
        })
        noop_without_revision = await stale_client.receive_json()
    await hass.async_block_till_done()
    assert not noop_without_revision["success"]
    assert noop_without_revision["error"]["code"] == "conflict"
    assert await runtime.store.async_load() == stored_before
    assert layout_events == []
    assert sum(
        "layout/set without expected_rev" in record.getMessage()
        for record in caplog.records
        if record.name == "custom_components.houseplan.websocket_api"
    ) == 1

    # Reading and returning the current revision preserves the ordinary path.
    await stale_client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1,
        "layout": copy.deepcopy(stale_layout),
        "expected_rev": 1,
    })
    retried = await stale_client.receive_json()
    assert retried["success"] and retried["result"]["rev"] == 2


async def test_canonical_rewrites_are_noops_without_events_or_undo_loss(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """#224: a read/write echo must not manufacture another edit."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    config_events = []
    layout_events = []
    hass.bus.async_listen(
        "houseplan_config_updated", lambda event: config_events.append(event.data)
    )
    hass.bus.async_listen(
        "houseplan_layout_updated", lambda event: layout_events.append(event.data)
    )

    noisy_config = {
        "spaces": [{
            "id": "floor",
            "title": "Floor",
            "coordinate_version": 1,
            "view_box": [0, 0, 1, 1],
            "rooms": [{
                "id": "room",
                "name": "Room",
                "poly": [[0.1234567896, 0], [0.5, 0], [0.5, 0.5]],
            }],
        }],
        "markers": [],
        "settings": {},
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": noisy_config, "expected_rev": 0,
    })
    first = await client.receive_json()
    assert first["success"] and first["result"]["rev"] == 1
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    canonical_config = (await client.receive_json())["result"]["config"]
    assert canonical_config["spaces"][0]["rooms"][0]["poly"][0][0] == noisy_config["spaces"][0]["rooms"][0]["poly"][0][0]

    runtime = get_data(hass)
    assert runtime is not None
    layout_data = await runtime.store.async_load() or {}
    layout_data["optimize_backup"] = {"sentinel": True}
    await runtime.store.async_save(layout_data)

    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": canonical_config, "expected_rev": 1,
    })
    noop = await client.receive_json()
    assert noop["success"] and noop["result"]["rev"] == 1
    assert len(config_events) == 1
    assert "optimize_backup" in (await runtime.store.async_load())

    # CAS remains authoritative even when the body is otherwise identical.
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": canonical_config, "expected_rev": 0,
    })
    stale = await client.receive_json()
    assert not stale["success"] and stale["error"]["code"] == "conflict"

    noisy_layout = {
        "lamp": {"s": "floor", "x": 0.1234567896, "y": -0.1234567896}
    }
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1, "layout": noisy_layout, "expected_rev": 0,
    })
    first_layout = await client.receive_json()
    assert first_layout["success"] and first_layout["result"]["rev"] == 1
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    canonical_layout = (await client.receive_json())["result"]["layout"]
    assert canonical_layout["lamp"]["x"] == 0.12345679

    layout_data = await runtime.store.async_load() or {}
    layout_data["optimize_backup"] = {"sentinel": True}
    await runtime.store.async_save(layout_data)
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1,
        "layout": canonical_layout,
        "expected_rev": 1,
    })
    layout_noop = await client.receive_json()
    assert layout_noop["success"] and layout_noop["result"]["rev"] == 1

    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1,
        "device_id": "lamp",
        "pos": canonical_layout["lamp"],
    })
    point_noop = await client.receive_json()
    assert point_noop["success"] and point_noop["result"]["rev"] == 1
    assert len(layout_events) == 1
    assert "optimize_backup" in (await runtime.store.async_load())


async def test_optimize_undo_restores_geometry_but_not_legacy_noisy_bits(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Current graph Undo preserves structural exact points and ordinary layout scalar policy."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    noisy_config = {
        "spaces": [{
            "id": "floor",
            "title": "Floor",
            "view_box": [0, 0, 1, 1],
            "rooms": [{
                "id": "room",
                "name": "Room",
                "poly": [[0.1234567896, 0], [0.5, 0], [0.5, 0.5]],
            }],
        }],
        "markers": [],
        "settings": {},
    }
    noisy_layout = {
        "lamp": {"s": "floor", "x": -0.1234567896, "y": 0.5}
    }
    # Seed the pre-#224 store directly: public writers can no longer create it.
    await runtime.config_store.async_save({"config": noisy_config, "rev": 1})
    await runtime.store.async_save({"layout": noisy_layout, "rev": 1})

    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1,
        "config": noisy_config,
        "layout": noisy_layout,
        "expected_config_rev": 1,
        "expected_layout_rev": 1,
    })
    optimized = await client.receive_json()
    assert optimized["success"]
    stored_layout = await runtime.store.async_load()
    backup = stored_layout["optimize_backup"]
    assert backup["config"]["spaces"][0]["rooms"][0]["poly"][0][0] == noisy_config["spaces"][0]["rooms"][0]["poly"][0][0]
    assert backup["layout"]["lamp"]["x"] == -0.12345679

    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": 2,
        "expected_layout_rev": 2,
    })
    undone = await client.receive_json()
    assert undone["success"] and undone["result"]["can_undo"] is False
    restored_config = (await runtime.config_store.async_load())["config"]
    restored_layout = (await runtime.store.async_load())["layout"]
    assert restored_config["spaces"][0]["rooms"][0]["poly"][0][0] == noisy_config["spaces"][0]["rooms"][0]["poly"][0][0]
    assert restored_layout["lamp"]["x"] == -0.12345679


@pytest.mark.parametrize(("source_name", "candidate_name", "partition_id"), [
    ("276-coincident-partition.json", "280-optimize-rehost-candidate.json", "redundant"),
    ("276-coincident-partition.json", "280-optimize-rehost-current.json", "redundant"),
    ("281-resize-outer-partitions.json", "281-resize-outer-candidate.json", "top-left"),
])
async def test_optimize_accepts_proved_rehost_and_undo_restores_host(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
    source_name: str, candidate_name: str, partition_id: str,
) -> None:
    """#280/#281: the real WS boundary accepts shared and outer proof."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    fixture_dir = Path(__file__).parents[1] / "test" / "fixtures"
    previous = json.loads(
        (fixture_dir / source_name).read_text(encoding="utf-8")
    )
    candidate = json.loads(
        (fixture_dir / candidate_name).read_text(encoding="utf-8")
    )
    graph_change = None
    if candidate_name == "280-optimize-rehost-current.json":
        graph_change = candidate["graph_change"]
        candidate = candidate["config"]
    await runtime.config_store.async_save({"config": previous, "rev": 1})
    await runtime.store.async_save({"layout": {}, "rev": 1})

    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1,
        "config": candidate,
        "layout": {},
        "expected_config_rev": 1,
        "expected_layout_rev": 1,
        **({"graph_change": graph_change} if graph_change is not None else {}),
    })
    optimized = await client.receive_json()
    assert optimized["success"], optimized
    stored = (await runtime.config_store.async_load())["config"]
    if candidate_name == "280-optimize-rehost-current.json":
        assert stored == candidate, "entire current frontend candidate survives the independent WS boundary"
    stored_space = stored["spaces"][0]
    assert stored_space.get("partitions") in (None, [])
    wall_ids = {segment["id"] for segment in stored_space["wall_segments"]}
    assert wall_ids
    for opening in stored_space["openings"]:
        assert opening["host"]["kind"] == "wall"
        assert opening["host"]["id"] in wall_ids

    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": 2,
        "expected_layout_rev": 2,
    })
    undone = await client.receive_json()
    assert undone["success"] and undone["result"]["can_undo"] is False
    restored = (await runtime.config_store.async_load())["config"]
    restored_space = restored["spaces"][0]
    assert any(item["id"] == partition_id for item in restored_space["partitions"])
    assert restored_space["openings"][0]["host"] == {
        "kind": "partition", "id": partition_id, "t": 0.5, "tq": ["1", "2"],
    }


async def test_plan_optimize_persists_exact_storage_roundtrip_target(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch
) -> None:
    """#248: intent, normal commit and reads expose one canonical pair."""
    from custom_components.houseplan.store import get_data

    fixture = json.loads((
        Path(__file__).parents[1]
        / "test"
        / "fixtures"
        / "optimize-storage-roundtrip.json"
    ).read_text(encoding="utf-8"))
    source = fixture["input"]
    expected = fixture["expected"]
    # The current client target is prepared from the raw SOURCE, retaining its
    # stable migration IDs. Reconstructing a graph from the old float target
    # creates different source-reference IDs and is not the current protocol.
    expected["config"] = normalize_graph_config(normalize_room_appearance(source["config"]))

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None

    layout_writes = []
    real_layout_save = runtime.store.async_save

    async def capture_layout_write(value: dict) -> None:
        layout_writes.append(copy.deepcopy(value))
        await real_layout_save(value)

    # #333: the junction gate treats an empty previous as "a first write may
    # not arrive already broken", and the roundtrip fixture legitimately
    # carries a 6 cm wall (below П3). The subject of #248 is byte-exact
    # STORAGE of an optimize commit, not first-write semantics — so the
    # fixture is seeded as the stored document first and optimize inherits
    # its violations per rule, exactly like a real repair flow.
    await runtime.config_store.async_save(
        {"config": copy.deepcopy(source["config"]), "rev": 1}
    )
    monkeypatch.setattr(runtime.store, "async_save", capture_layout_write)
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1,
        "config": source["config"],
        "layout": source["layout"],
        "expected_config_rev": 1,
        "expected_layout_rev": 0,
    })
    response = await client.receive_json()
    assert response["success"], response
    assert response["result"]["config_rev"] == 2
    assert response["result"]["layout_rev"] == 1

    intent_write = next(
        item for item in layout_writes if "optimize_pending" in item
    )
    pending = intent_write["optimize_pending"]
    final_config = await runtime.config_store.async_load()
    final_layout = await runtime.store.async_load()

    assert pending["config"] == expected["config"]
    assert pending["layout"] == expected["layout"]
    assert final_config["config"] == expected["config"]
    assert final_layout["layout"] == expected["layout"]
    assert "optimize_pending" not in final_layout
    assert json.dumps(pending["config"], sort_keys=True, separators=(",", ":")) == \
        json.dumps(final_config["config"], sort_keys=True, separators=(",", ":"))
    assert json.dumps(pending["layout"], sort_keys=True, separators=(",", ":")) == \
        json.dumps(final_layout["layout"], sort_keys=True, separators=(",", ":"))


async def test_config_set_validates_new_marker_light_links(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    base = {
        "spaces": [], "settings": {},
        "markers": [{"id": "lamp", "binding": "virtual", "is_light": True}],
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": base, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]

    invalid = {
        **base,
        "markers": [*base["markers"], {
            "id": "controller", "binding": "virtual",
            "controls": ["marker:missing"],
        }],
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": invalid, "expected_rev": 1,
    })
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "marker_control_missing"

    # Rejection is atomic: the failed graph never increments the revision.
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]
    assert stored["rev"] == 1 and stored["config"] == base


async def test_plan_optimize_rejects_new_marker_light_cycle(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    base = {
        "spaces": [], "settings": {},
        "markers": [
            {"id": "a", "binding": "virtual", "is_light": True},
            {"id": "b", "binding": "virtual", "is_light": True},
        ],
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": base, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]
    cyclic = {
        **base,
        "markers": [
            {**base["markers"][0], "controls": ["marker:b"]},
            {**base["markers"][1], "controls": ["marker:a"]},
        ],
    }
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1, "config": cyclic, "layout": {},
        "expected_config_rev": 1, "expected_layout_rev": 0,
    })
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "marker_control_cycle"

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]
    assert stored["rev"] == 1 and stored["config"] == base


async def test_config_set_rejects_duplicate_active_marker_ids(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """The ordinary config writer must enforce the active marker id invariant."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    duplicate = {
        "spaces": [], "settings": {},
        "markers": [
            {"id": "duplicate", "binding": "virtual", "name": "First"},
            {"id": "duplicate", "binding": "virtual", "name": "Second"},
        ],
    }

    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": duplicate, "expected_rev": 0,
    })
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"] == {
        "code": "invalid_config", "message": "duplicate active marker id",
    }

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]
    assert stored["rev"] == 0 and stored["config"]["markers"] == []


async def test_space_delete_rejects_changed_legacy_duplicate_marker_ids(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """A structural writer cannot retain a duplicate group that it changes."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    legacy = {
        "spaces": [_space("only", "room-only")], "settings": {},
        "markers": [
            {
                "id": "duplicate", "binding": "virtual", "name": "First",
                "space": "only", "room_id": "room-only",
            },
            {
                "id": "duplicate", "binding": "virtual", "name": "Second",
                "space": "only", "room_id": "room-only",
            },
        ],
    }
    before_config = {"config": legacy, "rev": 1}
    before_layout = {"layout": {}, "rev": 0}
    await runtime.config_store.async_save(before_config)
    await runtime.store.async_save(before_layout)

    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "only",
        "expected_config_rev": 1, "expected_layout_rev": 0,
    })
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"] == {
        "code": "invalid_config", "message": "duplicate active marker id",
    }
    assert await runtime.config_store.async_load() == before_config
    assert await runtime.store.async_load() == before_layout


async def test_plan_optimize_rejects_duplicate_active_marker_ids(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """Optimize must not bypass the same marker id invariant as config/set."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    base = {"spaces": [], "markers": [], "settings": {}}
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": base, "expected_rev": 0,
    })
    seeded = await client.receive_json()
    assert seeded["success"] and seeded["result"]["rev"] == 1
    duplicate = {
        **base,
        "markers": [
            {"id": "duplicate", "binding": "virtual", "name": "First"},
            {"id": "duplicate", "binding": "virtual", "name": "Second"},
        ],
    }

    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1, "config": duplicate, "layout": {},
        "expected_config_rev": 1, "expected_layout_rev": 0,
    })
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"] == {
        "code": "invalid_config", "message": "duplicate active marker id",
    }

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored_config = (await client.receive_json())["result"]
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    stored_layout = (await client.receive_json())["result"]
    assert stored_config["rev"] == 1 and stored_config["config"] == base
    assert stored_layout["rev"] == 0 and stored_layout["layout"] == {}


@pytest.mark.parametrize("endpoint", [
    "houseplan/config/set",
    "houseplan/plan/optimize",
])
async def test_493_ordinary_writers_share_summary_panel_contract(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, endpoint: str,
) -> None:
    """Omission, explicit empty and new broken refs mean the same on both paths."""
    await _setup(hass)
    hass.states.async_set("sensor.live", "1", {"friendly_name": "Live"})
    client = await hass_ws_client(hass)
    summary = {
        "version": 1, "title": "Summary", "show_on_mobile": True,
        "blocks": [{
            "id": "b1", "title": "General", "visible": True,
            "scope": {"type": "all"},
            "values": [{
                "id": "v1", "label": "Live",
                "source": {"type": "entity", "entity_id": "sensor.live"},
            }],
        }],
    }
    base = {
        "spaces": [], "markers": [],
        "settings": {
            "summary_panel": summary,
            "show_room_tooltip": False,
            "future_namespace": {"sentinel": "kept"},
        },
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": base, "expected_rev": 0,
    })
    seeded = await client.receive_json()
    assert seeded["success"], seeded
    hass.states.async_remove("sensor.live")  # the stored source is now an allowed old broken ref

    def message(candidate: dict, config_rev: int, layout_rev: int = 0) -> dict:
        result = {"type": endpoint, "config": candidate}
        if endpoint == "houseplan/config/set":
            result["expected_rev"] = config_rev
        else:
            result.update({
                "layout": {}, "expected_config_rev": config_rev,
                "expected_layout_rev": layout_rev,
            })
        return result

    omitted = copy.deepcopy(base)
    omitted["settings"].pop("summary_panel")
    omitted["settings"]["bg_color"] = "#112233"
    await client.send_json_auto_id(message(omitted, 1))
    preserved = await client.receive_json()
    assert preserved["success"], preserved
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]["config"]
    assert stored["settings"]["summary_panel"] == summary
    assert stored["settings"]["show_room_tooltip"] is False
    assert stored["settings"]["future_namespace"] == {"sentinel": "kept"}

    broken = copy.deepcopy(stored)
    broken["settings"]["summary_panel"]["blocks"][0]["values"][0]["source"] = {
        "type": "entity", "entity_id": "sensor.not_readable",
    }
    await client.send_json_auto_id(message(
        broken, 2, 1 if endpoint == "houseplan/plan/optimize" else 0,
    ))
    refused = await client.receive_json()
    assert not refused["success"] and refused["error"]["code"] == "invalid_format"

    hass.states.async_set("sensor.allowed", "2", {"friendly_name": "Allowed"})
    allowed = copy.deepcopy(stored)
    allowed["settings"]["summary_panel"]["blocks"][0]["values"][0]["source"] = {
        "type": "entity", "entity_id": "sensor.allowed",
    }
    await client.send_json_auto_id(message(
        allowed, 2, 1 if endpoint == "houseplan/plan/optimize" else 0,
    ))
    accepted_ref = await client.receive_json()
    assert accepted_ref["success"], accepted_ref

    empty = copy.deepcopy(allowed)
    empty["settings"]["summary_panel"] = {
        "version": 1, "title": "Empty", "show_on_mobile": True, "blocks": [],
    }
    await client.send_json_auto_id(message(
        empty, 3, 2 if endpoint == "houseplan/plan/optimize" else 0,
    ))
    accepted = await client.receive_json()
    assert accepted["success"], accepted
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    final = (await client.receive_json())["result"]["config"]
    assert final["settings"]["summary_panel"]["blocks"] == []


@pytest.mark.parametrize("endpoint,field,value", [
    ("houseplan/config/set", "lock", "lock.private"),
    ("houseplan/plan/optimize", "flip_h", False),
])
async def test_config_writers_reject_invalid_passage_atomically(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
    endpoint: str, field: str, value: object,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    base = {"spaces": [], "markers": [], "settings": {}}
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": base, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]

    passage = {
        "id": "passage", "type": "passage", "x": 0.5, "y": 0.5,
        "angle": 0, "length": 0.09, field: value,
    }
    invalid = {"spaces": [{
        "id": "ground", "title": "Ground", "coordinate_version": 1, "view_box": [0, 0, 1, 1],
        "rooms": [], "openings": [passage],
    }], "markers": [], "settings": {}}
    message = {"type": endpoint, "config": invalid, "coordinate_api": 1}
    if endpoint == "houseplan/config/set":
        message["expected_rev"] = 1
    else:
        message.update({
            "layout": {}, "expected_config_rev": 1, "expected_layout_rev": 0,
        })
    await client.send_json_auto_id(message)
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "invalid_passage_fields"
    assert "lock.private" not in response["error"]["message"]

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]
    assert stored["rev"] == 1 and stored["config"] == base
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    layout = (await client.receive_json())["result"]
    assert layout["rev"] == 0 and layout["layout"] == {}


@pytest.mark.parametrize("endpoint", [
    "houseplan/config/set",
    "houseplan/plan/optimize",
])
async def test_config_writers_reject_partition_opening_without_jamb_atomically(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, endpoint: str,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    base = {"spaces": [], "markers": [], "settings": {}}
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": base, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]

    invalid = {"spaces": [{
        "id": "ground", "title": "Ground", "coordinate_version": 1, "view_box": [0, 0, 1, 1],
        "rooms": [],
        "partitions": [{"id": "wall", "a": [0, 0], "b": [1, 0], "cm": 15}],
        "openings": [{
            "id": "door", "type": "door", "x": 0.1, "y": 0,
            "angle": 0, "length": 0.2,
            "host": {"kind": "partition", "id": "wall", "t": 0.1},
        }],
    }], "markers": [], "settings": {}}
    message = {"type": endpoint, "config": invalid, "coordinate_api": 1}
    if endpoint == "houseplan/config/set":
        message["expected_rev"] = 1
    else:
        message.update({
            "layout": {}, "expected_config_rev": 1, "expected_layout_rev": 0,
        })
    await client.send_json_auto_id(message)
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "invalid_partition_opening_jamb_margin"
    # #42: the message is structured JSON details now (the legacy
    # "space=... opening=... margin_cm=..." string is gone); the client
    # localizes from the code and reads the fields from the JSON payload.
    details = json.loads(response["error"]["message"])
    assert details["space"] == "ground"
    assert details["opening"] == "door"
    assert details["margin_cm"] == 7.5

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]
    assert stored["rev"] == 1 and stored["config"] == base
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    layout = (await client.receive_json())["result"]
    assert layout["rev"] == 0 and layout["layout"] == {}


async def test_plan_optimize_pair_and_one_deep_undo_survives_geometry_repair(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Maintenance preserves the one-deep snapshot and its revision guard."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    original = {
        "spaces": [], "markers": [],
        "settings": {
            "summary_panel": {
                "version": 1, "title": "Summary", "show_on_mobile": True,
                "blocks": [],
            },
            "show_room_tooltip": False,
            "future_namespace": {"sentinel": "undo-kept"},
        },
    }
    original = normalize_graph_config(original)
    original_layout = {"dev": {"s": "f1", "x": 0.1, "y": 0.2}}

    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": original, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1, "layout": original_layout, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]

    original = await _accepted_config(client)
    optimized = copy.deepcopy(original)
    optimized_layout = {"dev": {"s": "f1", "x": 0.125, "y": 0.25}}
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1,
        "config": optimized,
        "layout": optimized_layout,
        "expected_config_rev": 1,
        "expected_layout_rev": 1,
    })
    resp = await client.receive_json()
    assert resp["success"]
    assert resp["result"]["config_rev"] == 2
    assert resp["result"]["layout_rev"] == 2
    assert resp["result"]["can_undo"] is True

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    assert (await client.receive_json())["result"]["can_optimize_undo"] is True

    # Explicit geometry maintenance must not silently consume the advertised
    # one-deep plan undo (#87).  It advances only the layout revision, so the
    # preserved snapshot must advance its freshness marker with it.
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "f1", "aspect": 2.0,
    })
    repaired = await client.receive_json()
    assert repaired["success"] and repaired["result"]["rev"] == 3
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    assert (await client.receive_json())["result"]["can_optimize_undo"] is True

    # Repair's own undo is maintenance as well and must carry the outer plan
    # snapshot forward instead of consuming it.
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "f1",
        "aspect": 2.0, "undo": True,
    })
    repaired_undo = await client.receive_json()
    assert repaired_undo["success"] and repaired_undo["result"]["rev"] == 4
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    assert (await client.receive_json())["result"]["can_optimize_undo"] is True

    # Re-apply repair so the final assertion covers Optimize Undo directly
    # after a geometry mutation, exactly as reported in #87.
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "f1", "aspect": 2.0,
    })
    repaired_again = await client.receive_json()
    assert repaired_again["success"] and repaired_again["result"]["rev"] == 5

    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": 2,
        "expected_layout_rev": 5,
    })
    resp = await client.receive_json()
    assert resp["success"] and resp["result"]["can_undo"] is False

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    cfg = (await client.receive_json())["result"]
    assert cfg["config"] == original
    assert cfg["can_optimize_undo"] is False
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    layout = (await client.receive_json())["result"]
    assert layout["layout"] == original_layout

    from custom_components.houseplan.store import get_data

    stored = await get_data(hass).store.async_load()
    assert "repair_backup" not in stored, (
        "full plan undo invalidates the nested repair undo"
    )


async def test_issue_491_config_writer_resolves_pending_pair_before_cas(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """A stale config edit cannot consume a half-finished Optimize intent."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    before = {"spaces": [], "markers": [], "settings": {}}
    target = {
        "model_version": 11,
        "spaces": [],
        "markers": [{"id": "target", "binding": "virtual"}],
        "settings": {},
    }
    target_layout = {
        "dev": {"s": "f1", "x": 0.4, "y": 0.5},
        "other": {"s": "f1", "x": 0.7, "y": 0.8},
    }
    backup = {
        "kind": "optimize", "config": before, "layout": {},
        "after_config_rev": 2, "after_layout_rev": 2,
    }
    await runtime.config_store.async_save({"config": before, "rev": 1})
    await runtime.store.async_save({
        "layout": {}, "rev": 1,
        "optimize_pending": {
            "kind": "optimize", "config": target, "layout": target_layout,
            "config_rev": 2, "layout_rev": 2,
            "final_metadata": {"optimize_backup": backup, "future": {"kept": True}},
        },
    })

    candidate = {
        **target,
        "markers": [
            *target["markers"],
            {"id": "next", "binding": "virtual"},
        ],
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": candidate, "expected_rev": 1,
    })
    stale = await client.receive_json()
    assert not stale["success"] and stale["error"]["code"] == "conflict"
    assert await runtime.config_store.async_load() == {"config": target, "rev": 2}
    resolved_layout = await runtime.store.async_load()
    assert resolved_layout["layout"] == target_layout
    assert resolved_layout["rev"] == 2
    assert resolved_layout["future"] == {"kept": True}
    assert "optimize_pending" not in resolved_layout

    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": candidate, "expected_rev": 2,
    })
    saved = await client.receive_json()
    assert saved["success"] and saved["result"]["rev"] == 3
    assert (await runtime.store.async_load())["layout"] == target_layout


async def test_issue_491_point_layout_writer_applies_delta_to_recovered_pair(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """A drag after a half-commit preserves every recovered foreign point."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    config = {"model_version": 11, "spaces": [], "markers": [], "settings": {}}
    old_layout = {"dev": {"s": "f1", "x": 0.1, "y": 0.2}}
    target_layout = {
        "dev": {"s": "f1", "x": 0.4, "y": 0.5},
        "other": {"s": "f1", "x": 0.7, "y": 0.8},
    }
    await runtime.config_store.async_save({"config": config, "rev": 2})
    await runtime.store.async_save({
        "layout": old_layout, "rev": 1,
        "optimize_pending": {
            "kind": "optimize", "config": config, "layout": target_layout,
            "config_rev": 2, "layout_rev": 2,
            "final_metadata": {"optimize_backup": {"after_config_rev": 2,
                                                     "after_layout_rev": 2}},
        },
    })

    moved = {"s": "f1", "x": 0.9, "y": 0.6}
    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1, "device_id": "dev", "pos": moved,
    })
    response = await client.receive_json()
    assert response["success"] and response["result"]["rev"] == 3
    stored = await runtime.store.async_load()
    assert stored["layout"] == {"dev": moved, "other": target_layout["other"]}
    assert "optimize_pending" not in stored
    assert "optimize_backup" not in stored


@pytest.mark.parametrize("writer", ["set", "delete", "repair"])
async def test_issue_491_every_layout_writer_fences_a_pending_pair(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, writer: str,
) -> None:
    """CAS, point-delete and maintenance all start from the recovered layout."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    config = {"model_version": 11, "spaces": [], "markers": [], "settings": {}}
    target_layout = {
        "dev": {"s": "f1", "x": 0.2, "y": 0.25},
        "other": {"s": "f2", "x": 0.7, "y": 0.8},
    }
    backup = {"after_config_rev": 2, "after_layout_rev": 2}
    await runtime.config_store.async_save({"config": config, "rev": 1})
    await runtime.store.async_save({
        "layout": {"dev": {"s": "f1", "x": 0.1, "y": 0.1}}, "rev": 1,
        "optimize_pending": {
            "kind": "optimize", "config": config, "layout": target_layout,
            "config_rev": 2, "layout_rev": 2,
            "final_metadata": {"optimize_backup": backup},
        },
    })

    if writer == "set":
        await client.send_json_auto_id({
            "type": "houseplan/layout/set", "coordinate_api": 1,
            "layout": {"replacement": {"s": "f3", "x": 0.5, "y": 0.5}},
            "expected_rev": 1,
        })
    elif writer == "delete":
        await client.send_json_auto_id({
            "type": "houseplan/layout/delete", "device_id": "dev",
        })
    else:
        await client.send_json_auto_id({
            "type": "houseplan/geometry/repair", "space_id": "f1", "aspect": 2.0,
        })
    response = await client.receive_json()
    stored = await runtime.store.async_load()
    assert "optimize_pending" not in stored

    if writer == "set":
        assert not response["success"] and response["error"]["code"] == "conflict"
        assert stored["layout"] == target_layout and stored["rev"] == 2
        assert stored["optimize_backup"] == backup
    elif writer == "delete":
        assert response["success"] and response["result"]["rev"] == 3
        assert stored["layout"] == {"other": target_layout["other"]}
        assert "optimize_backup" not in stored
    else:
        assert response["success"] and response["result"]["rev"] == 3
        assert stored["layout"]["other"] == target_layout["other"]
        assert stored["layout"]["dev"] != target_layout["dev"]
        assert stored["optimize_backup"]["after_layout_rev"] == 3


async def test_issue_491_space_delete_fences_before_pair_revisions(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """A paired writer cannot replace an older unresolved paired operation."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    before = {
        "spaces": [_space("f1", "r1")], "markers": [], "settings": {},
    }
    from custom_components.houseplan.core.graph_write import normalize_graph_config

    before = normalize_graph_config(before)
    target = copy.deepcopy(before)
    target["spaces"][0]["title"] = "Recovered"
    target_layout = {"dev": {"s": "f1", "x": 0.4, "y": 0.5}}
    await runtime.config_store.async_save({"config": before, "rev": 1})
    await runtime.store.async_save({
        "layout": {}, "rev": 1,
        "optimize_pending": {
            "kind": "optimize", "config": target, "layout": target_layout,
            "config_rev": 2, "layout_rev": 2, "final_metadata": {},
        },
    })

    await client.send_json_auto_id({
        "type": "houseplan/space/delete", "coordinate_api": 1, "space_id": "f1",
        "expected_config_rev": 1, "expected_layout_rev": 1,
    })
    response = await client.receive_json()
    assert not response["success"] and response["error"]["code"] == "conflict"
    assert await runtime.config_store.async_load() == {"config": target, "rev": 2}
    assert await runtime.store.async_load() == {"layout": target_layout, "rev": 2}


async def test_issue_491_failed_fence_blocks_point_write_and_keeps_intent(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch,
) -> None:
    """A continuing Store failure cannot turn recovery into an ordinary edit."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    before = {"spaces": [], "markers": [], "settings": {}}
    target = {
        "model_version": 11,
        "spaces": [], "markers": [{"id": "target", "binding": "virtual"}],
        "settings": {},
    }
    old_layout = {"dev": {"s": "f1", "x": 0.1, "y": 0.2}}
    pending = {
        "kind": "optimize", "config": target,
        "layout": {"dev": {"s": "f1", "x": 0.4, "y": 0.5}},
        "config_rev": 2, "layout_rev": 2,
        "final_metadata": {"optimize_backup": {"sentinel": True}},
    }
    await runtime.config_store.async_save({"config": before, "rev": 1})
    await runtime.store.async_save({
        "layout": old_layout, "rev": 1, "optimize_pending": pending,
    })

    real_config_save = runtime.config_store.async_save

    async def refuse_recovery(value: dict) -> None:
        if value.get("rev") == 2:
            raise OSError("target config remains unavailable")
        await real_config_save(value)

    monkeypatch.setattr(runtime.config_store, "async_save", refuse_recovery)
    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1, "device_id": "dev",
        "pos": {"s": "f1", "x": 0.9, "y": 0.9},
    })
    response = await client.receive_json()
    assert not response["success"] and response["error"]["code"] == "commit_failed"
    assert await runtime.config_store.async_load() == {"config": before, "rev": 1}
    stored = await runtime.store.async_load()
    assert stored["layout"] == old_layout
    assert stored["optimize_pending"] == pending


async def test_issue_491_optimize_fail_after_final_write_is_success(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch,
) -> None:
    """A post-durable Store exception is decided by exact reload, not guessed."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    before = {"spaces": [], "markers": [], "settings": {}}
    target = {**before, "model_version": 1}
    await runtime.config_store.async_save({"config": before, "rev": 1})
    await runtime.store.async_save({"layout": {}, "rev": 1, "future": "kept"})
    real_layout_save = runtime.store.async_save
    failed = False

    async def fail_after_final(value: dict) -> None:
        nonlocal failed
        await real_layout_save(value)
        if value.get("rev") == 2 and "optimize_pending" not in value and not failed:
            failed = True
            raise OSError("reported failure after durable final layout")

    monkeypatch.setattr(runtime.store, "async_save", fail_after_final)
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1, "config": target, "layout": {},
        "expected_config_rev": 1, "expected_layout_rev": 1,
    })
    response = await client.receive_json()
    assert response["success"] and response["result"]["can_undo"] is True
    assert failed
    assert (await runtime.config_store.async_load())["rev"] == 2
    stored = await runtime.store.async_load()
    assert stored["rev"] == 2 and "optimize_pending" not in stored
    assert stored["future"] == "kept"


async def test_issue_491_optimize_failure_restores_before_pair(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch,
) -> None:
    """Persistent target failure reports an error only after exact rollback."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    before = {"spaces": [], "markers": [], "settings": {}}
    target = {**before, "model_version": 1}
    before_layout = {"dev": {"s": "f1", "x": 0.1, "y": 0.2}}
    before_store = {
        "layout": before_layout, "rev": 1,
        "future": {"must": "survive"},
    }
    await runtime.config_store.async_save({"config": before, "rev": 1})
    await runtime.store.async_save(before_store)
    real_config_save = runtime.config_store.async_save

    async def refuse_target(value: dict) -> None:
        if value.get("rev") == 2:
            raise OSError("optimize target unavailable")
        await real_config_save(value)

    monkeypatch.setattr(runtime.config_store, "async_save", refuse_target)
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1, "config": target,
        "layout": {"dev": {"s": "f1", "x": 0.8, "y": 0.9}},
        "expected_config_rev": 1, "expected_layout_rev": 1,
    })
    response = await client.receive_json()
    assert not response["success"] and response["error"]["code"] == "commit_failed"
    assert await runtime.config_store.async_load() == {"config": before, "rev": 1}
    assert await runtime.store.async_load() == before_store


async def test_issue_491_optimize_undo_failure_restores_pre_undo_pair(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch,
) -> None:
    """Undo uses the same retry/rollback protocol and keeps its live backup."""
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    before = {"spaces": [], "markers": [], "settings": {}}
    optimized = {**before, "model_version": 1}
    await runtime.config_store.async_save({"config": before, "rev": 1})
    await runtime.store.async_save({"layout": {}, "rev": 1})
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1, "config": optimized, "layout": {},
        "expected_config_rev": 1, "expected_layout_rev": 1,
    })
    assert (await client.receive_json())["success"]
    exact_config = await runtime.config_store.async_load()
    exact_layout = await runtime.store.async_load()
    real_config_save = runtime.config_store.async_save

    async def refuse_undo_target(value: dict) -> None:
        if value.get("rev") == 3:
            raise OSError("undo target unavailable")
        await real_config_save(value)

    monkeypatch.setattr(runtime.config_store, "async_save", refuse_undo_target)
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": 2, "expected_layout_rev": 2,
    })
    response = await client.receive_json()
    assert not response["success"] and response["error"]["code"] == "commit_failed"
    assert await runtime.config_store.async_load() == exact_config
    assert await runtime.store.async_load() == exact_layout


async def test_not_ready_without_entry(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """WS commands answer not_ready when the integration has no loaded entry."""
    # register only the WS commands, without an entry
    from custom_components.houseplan import websocket_api as hp_ws

    hp_ws.async_register(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "not_ready"


async def test_decor_asset_resolve_requires_runtime_before_io(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch,
) -> None:
    """#432 AC3: lifecycle refusal precedes even construction of a store path."""
    from custom_components.houseplan import websocket_api as hp_ws

    hp_ws.async_register(hass)

    def forbidden_path(*_args, **_kwargs):
        raise AssertionError("asset filesystem touched before the runtime gate")

    monkeypatch.setattr(hp_ws, "Path", forbidden_path)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({
        "type": "houseplan/assets/resolve", "asset_ids": ["a" * 64],
    })
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "not_ready"


async def test_plan_set_validates(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)

    await client.send_json_auto_id(
        {"type": "houseplan/plan/set", "space_id": "../evil", "ext": "png", "data": "aGk="}
    )
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "invalid_space_id"

    await client.send_json_auto_id(
        {"type": "houseplan/plan/set", "space_id": "s1", "ext": "png", "data": "%%%not-base64%%%"}
    )
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "invalid_data"

    await client.send_json_auto_id(
        {"type": "houseplan/plan/set", "space_id": "s1", "ext": "png", "data": "aGVsbG8="}
    )
    resp = await client.receive_json()
    url = resp["result"]["url"]
    assert resp["success"]
    # versioned name: "<space>.<token>.<ext>" (review R2-1)
    name = url.rsplit("/", 1)[-1]
    assert name.startswith("s1.") and name.endswith(".png") and len(name.split(".")) == 3


async def test_admin_check_fails_closed(hass, hass_ws_client):
    """audit B2/T4: with no config entry the policy is unknown — deny writes.

    This used to allow them: plan uploads slipped through during a reload.
    """
    from custom_components.houseplan import websocket_api as wsapi

    class _User:
        is_admin = False

    class _Conn:
        user = _User()

    # no entry at all → non-admin must be refused
    assert wsapi._check_write(hass, _Conn()) is False

    class _Admin:
        is_admin = True

    class _AdminConn:
        user = _Admin()

    assert wsapi._check_write(hass, _AdminConn()) is True


async def test_may_write_defaults_admin_only_when_option_missing(hass):
    """audit P0-4: empty options ⇒ admin-only (matches the card UI)."""
    from custom_components.houseplan.auth import may_write

    await _setup(hass)  # options={}

    class _User:
        is_admin = False

    class _Admin:
        is_admin = True

    # missing / unset key must not open writes to every household user
    assert may_write(hass, _User()) is False
    assert may_write(hass, _Admin()) is True


async def test_may_write_honours_explicit_admin_only_false(hass):
    """#626: admin_only off admits household users, never HA read-only users."""
    from custom_components.houseplan.auth import may_write

    entry = MockConfigEntry(
        domain=DOMAIN, title="House Plan", data={}, options={CONF_ADMIN_ONLY: False}
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    household = SimpleNamespace(
        is_admin=False, groups=[SimpleNamespace(id=GROUP_ID_USER)]
    )
    read_only = SimpleNamespace(
        is_admin=False, groups=[SimpleNamespace(id=GROUP_ID_READ_ONLY)]
    )
    mixed = SimpleNamespace(
        is_admin=False,
        groups=[
            SimpleNamespace(id=GROUP_ID_USER),
            SimpleNamespace(id=GROUP_ID_READ_ONLY),
        ],
    )
    admin = SimpleNamespace(is_admin=True)

    assert may_write(hass, admin) is True
    assert may_write(hass, household) is True
    assert may_write(hass, read_only) is False
    assert may_write(hass, mixed) is False
    assert may_write(hass, SimpleNamespace(is_admin=False, groups=[])) is False
    assert may_write(hass, SimpleNamespace(is_admin=False)) is False
    assert may_write(
        hass, SimpleNamespace(is_admin=False, groups=[SimpleNamespace()])
    ) is False


async def test_issue_626_authenticated_read_acl_matrix_and_trail_projection(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    """#626 AC2/AC4/AC5/AC7: one observable matrix pins every read role."""
    await _setup(hass, options={CONF_ADMIN_ONLY: False})
    admin = await hass_ws_client(hass)
    household = await hass_ws_client(
        hass, access_token=await _access_token_for_group(hass, GROUP_ID_USER)
    )
    read_only = await hass_ws_client(
        hass, access_token=hass_read_only_access_token
    )

    recorder = hass.data[DOMAIN]["trail_recorder"]
    stored_trails = {
        "robot": {
            "current": {
                "source": "camera.private_map",
                "route": {"source": "camera.private_route", "id": "ground"},
                "points": [[10.0, 20.0]],
            },
            "previous": {
                "source": "sensor.private_map",
                "points": [[30.0, 40.0]],
            },
        }
    }
    recorder.book.data = copy.deepcopy(stored_trails)

    for client, can_write in (
        (admin, True),
        (household, True),
        (read_only, False),
    ):
        await client.send_json_auto_id({"type": "houseplan/config/get"})
        config = await client.receive_json()
        assert config["success"] and config["result"]["can_write"] is can_write

        await client.send_json_auto_id({"type": "houseplan/layout/get"})
        assert (await client.receive_json())["success"]

        await client.send_json_auto_id({"type": "houseplan/trail/get"})
        trails_response = await client.receive_json()
        assert trails_response["success"]
        public_trails = trails_response["result"]["trails"]
        assert public_trails["robot"]["current"]["points"] == [[10.0, 20.0]]
        assert "source" not in json.dumps(public_trails)

        for command in ("houseplan/plans/list", "houseplan/assets/list"):
            await client.send_json_auto_id({"type": command})
            response = await client.receive_json()
            if can_write:
                assert response["success"], (command, response)
            else:
                assert not response["success"]
                assert response["error"]["code"] == "unauthorized"

    assert recorder.book.data == stored_trails, "View projection must not mutate storage"

    candidate = {"spaces": [], "markers": [], "settings": {}}
    await household.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": candidate, "expected_rev": 0,
    })
    assert (await household.receive_json())["success"]
    await read_only.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": candidate, "expected_rev": 1,
    })
    refused = await read_only.receive_json()
    assert not refused["success"] and refused["error"]["code"] == "unauthorized"


async def test_issue_844_houseplan_writer_is_not_ha_configuration_admin(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """Real HA panels and Houseplan ACL: can_write is not admin navigation."""
    from homeassistant.setup import async_setup_component

    await _setup(hass, options={CONF_ADMIN_ONLY: False})
    assert await async_setup_component(hass, "config", {})
    await hass.async_block_till_done()
    admin = await hass_ws_client(hass)
    household = await hass_ws_client(
        hass, access_token=await _access_token_for_group(hass, GROUP_ID_USER)
    )
    readonly = await hass_ws_client(
        hass, access_token=await _access_token_for_group(hass, GROUP_ID_READ_ONLY)
    )
    for client, can_write, config_panel in (
        (admin, True, True), (household, True, False), (readonly, False, False),
    ):
        await client.send_json_auto_id({"type": "houseplan/config/get"})
        reply = await client.receive_json()
        assert reply["success"] and reply["result"]["can_write"] is can_write
        await client.send_json_auto_id({"type": "get_panels"})
        panels = await client.receive_json()
        assert panels["success"], panels
        assert ("config" in panels["result"]) is config_panel


async def test_issue_626_plans_list_refuses_viewer_before_scanning(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """#626 AC3: refusal happens before filesystem work or catalog disclosure."""
    await _setup(hass, options={CONF_ADMIN_ONLY: False})
    read_only = await hass_ws_client(
        hass, access_token=hass_read_only_access_token
    )

    def unexpected_executor_call(*_args, **_kwargs):
        raise AssertionError("plans/list touched the filesystem for a viewer")

    monkeypatch.setattr(hass, "async_add_executor_job", unexpected_executor_call)
    await read_only.send_json_auto_id({"type": "houseplan/plans/list"})
    response = await read_only.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "unauthorized"


async def test_config_get_reports_can_write(hass: HomeAssistant, hass_ws_client: WebSocketGenerator) -> None:
    """audit P0-4: config/get carries can_write so the card mirrors may_write."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    resp = await client.receive_json()
    assert resp["success"]
    assert resp["result"]["can_write"] is True  # hass_ws_client is an admin
    assert "config" in resp["result"] and "rev" in resp["result"]
    assert resp["result"]["support_api"] == SUPPORT_API_VERSION
    assert "support_api" not in resp["result"]["config"]

    await client.send_json_auto_id({
        "type": "houseplan/config/get", "fields": ["settings"],
    })
    projected = await client.receive_json()
    assert projected["success"]
    assert projected["result"]["support_api"] == SUPPORT_API_VERSION
    assert "support_api" not in projected["result"]["config"]


@pytest.mark.parametrize("label", [None, "{broken", '{"schema": 1, "channel": "beta", '
                                   '"source": "0000000000000000000000000000000000000000"}'],
                         ids=["release", "broken-label", "foreign-channel"])
async def test_issue_836_config_get_reports_build_identity_fields(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch, label: str | None,
) -> None:
    """К4: two separate fields; integration_version and the rest keep their contract."""
    from custom_components.houseplan import build_identity

    fingerprint = "f00dfeed" * 8
    (tmp_path / "frontend").mkdir()
    (tmp_path / "frontend" / "houseplan-assets.json").write_text(
        json.dumps({"schema": 1, "fingerprint": fingerprint}), encoding="utf-8")
    if label is not None:
        (tmp_path / "BUILD.json").write_text(label, encoding="utf-8")
    monkeypatch.setattr(build_identity, "INTEGRATION_ROOT", tmp_path)
    await _setup(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    resp = await client.receive_json()
    assert resp["success"], resp
    result = resp["result"]
    assert result["integration_version"] == VERSION
    assert result["frontend_fingerprint"] == fingerprint
    assert result["build"] is None, "a missing or invalid label is a release"
    assert "build" not in result["config"] and "frontend_fingerprint" not in result["config"]

    (tmp_path / "frontend" / "houseplan-assets.json").unlink()
    entry = hass.config_entries.async_entries(DOMAIN)[0]
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    reloaded = (await client.receive_json())["result"]
    assert reloaded["frontend_fingerprint"] is None, "no asset manifest — unknown fingerprint"
    assert reloaded["integration_version"] == VERSION


def _support_preview_request(draft_id: str = "draft-browser-one") -> dict:
    return {
        "type": "houseplan/support/preview",
        "card_version": "1.70.0-beta.2",
        "browser_family": "chromium",
        "browser_major": 140,
        "language": "en",
        "coarse_pointer": False,
        "hover_capable": True,
        "registry_access": "full",
        "registry_age_bucket": "fresh",
        "draft_id": draft_id,
    }


def test_support_repairs_aggregate_safe_translation_key_families(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from types import SimpleNamespace

    registry = SimpleNamespace(issues={
        (DOMAIN, "private-space-alpha"): SimpleNamespace(
            translation_key="broken_plan",
            translation_placeholders={"space": "private room"},
        ),
        (DOMAIN, "private-space-beta"): SimpleNamespace(
            translation_key="broken_plan",
            translation_placeholders={"space": "another private room"},
        ),
        (DOMAIN, "future-secret-id"): SimpleNamespace(
            translation_key="future_repair", translation_placeholders={"secret": "value"},
        ),
        (DOMAIN, "unsafe-secret-id"): SimpleNamespace(
            translation_key="Unsafe-family", translation_placeholders={},
        ),
        (DOMAIN, "missing-key-secret-id"): SimpleNamespace(
            translation_key=None, translation_placeholders={},
        ),
        ("foreign_domain", "foreign-secret-id"): SimpleNamespace(
            translation_key="foreign_repair", translation_placeholders={},
        ),
    })
    monkeypatch.setattr(
        "custom_components.houseplan.websocket_api.ir.async_get",
        lambda _hass: registry,
    )

    repairs = _support_repairs(object())
    assert repairs == [
        {"code": "broken_plan", "count": 2},
        {"code": "future_repair", "count": 1},
    ]
    serialized = json.dumps(repairs)
    assert "private-space" not in serialized
    assert "private room" not in serialized
    assert "Unsafe-family" not in serialized
    assert "foreign" not in serialized


@pytest.mark.parametrize("labelled", [False, True], ids=["release", "dev"])
async def test_issue_836_support_preview_and_export_carry_the_dev_label_only_on_dev(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch, labelled: bool,
) -> None:
    """К8 through the real WS handlers: one copy of the backend label, else no field."""
    from custom_components.houseplan import build_identity

    source = "024b6595" + "1" * 32
    if labelled:
        (tmp_path / "BUILD.json").write_text(
            json.dumps({"schema": 1, "channel": "dev", "source": source}), encoding="utf-8")
    monkeypatch.setattr(build_identity, "INTEGRATION_ROOT", tmp_path)
    await _setup(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(_support_preview_request("draft-build-label"))
    preview = await client.receive_json()
    assert preview["success"], preview
    package = json.loads(preview["result"]["text"])
    await client.send_json_auto_id({"type": "houseplan/export/create", "kind": "full"})
    exported = await client.receive_json()
    assert exported["success"], exported
    document = exported["result"]["document"]
    if labelled:
        assert package["build"] == {"channel": "dev", "source": source}
        assert document["build"] == {"channel": "dev", "source": source}
        keys = list(document)
        assert keys[keys.index("integration_version") + 1] == "build"
    else:
        assert "build" not in package
        assert "build" not in document
    assert package["versions"]["integration"] == VERSION
    assert document["integration_version"] == VERSION


async def test_support_preview_quota_rejects_before_store_load_or_executor(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    runtime = get_data(hass)
    assert runtime is not None
    runtime.support_previews = {
        f"token-{index}": {
            "owner": f"owner-{index}", "draft_id": f"draft-{index}",
            "expires": float("inf"),
        }
        for index in range(3)
    }
    calls = {"loads": 0, "executor": 0}

    async def _unexpected_load():
        calls["loads"] += 1
        raise AssertionError("quota rejection must precede store loads")

    async def _unexpected_executor(*_args):
        calls["executor"] += 1
        raise AssertionError("quota rejection must precede snapshot build")

    monkeypatch.setattr(runtime.config_store, "async_load", _unexpected_load)
    monkeypatch.setattr(runtime.store, "async_load", _unexpected_load)
    monkeypatch.setattr(hass, "async_add_executor_job", _unexpected_executor)
    await client.send_json_auto_id(_support_preview_request("draft-over-quota"))
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "support_rate_limited"
    assert calls == {"loads": 0, "executor": 0}


async def test_support_preview_failed_refresh_keeps_previous_token(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    request = _support_preview_request("draft-refresh-failure")
    await client.send_json_auto_id(request)
    first = (await client.receive_json())["result"]
    runtime = get_data(hass)
    assert runtime is not None and first["token"] in runtime.support_previews

    def _failed_build(*_args, **_kwargs):
        raise ValueError("controlled build failure")

    monkeypatch.setattr(
        "custom_components.houseplan.websocket_api.build_support_package", _failed_build,
    )
    await client.send_json_auto_id(request)
    failed = await client.receive_json()
    assert not failed["success"]
    assert failed["error"]["code"] == "support_rejected"
    assert list(runtime.support_previews) == [first["token"]]


async def test_support_preview_final_quota_check_closes_executor_race(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import threading

    from custom_components.houseplan import websocket_api as support_ws
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    runtime = get_data(hass)
    assert runtime is not None
    runtime.support_previews = {
        f"existing-{index}": {
            "owner": f"owner-{index}", "draft_id": f"existing-draft-{index}",
            "expires": float("inf"),
        }
        for index in range(2)
    }
    barrier = threading.Barrier(2, timeout=10)
    real_build = support_ws.build_support_package

    def _racing_build(*args, **kwargs):
        barrier.wait()
        return real_build(*args, **kwargs)

    monkeypatch.setattr(support_ws, "build_support_package", _racing_build)
    first_client = await hass_ws_client(hass)
    second_client = await hass_ws_client(hass)
    await first_client.send_json_auto_id(_support_preview_request("draft-race-one"))
    await second_client.send_json_auto_id(_support_preview_request("draft-race-two"))
    first, second = await asyncio.gather(
        first_client.receive_json(), second_client.receive_json(),
    )
    responses = [first, second]
    assert sum(1 for response in responses if response["success"]) == 1
    rejected = next(response for response in responses if not response["success"])
    assert rejected["error"]["code"] == "support_rate_limited"
    assert len(runtime.support_previews) == 3


async def _support_submit_request(client, token: str, idempotency_key: str) -> dict:
    await client.send_json_auto_id({
        "type": "houseplan/support/submit",
        "message": "Support preview lifecycle proof",
        "preview_token": token,
        "idempotency_key": idempotency_key,
    })
    return await client.receive_json()


async def test_support_preview_is_authorized_exact_and_consumed_only_after_success(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(_support_preview_request())
    built = await client.receive_json()
    assert built["success"]
    preview = built["result"]
    assert preview["text"].endswith("\n")
    assert preview["size"] == len(preview["text"].encode("utf-8"))
    assert "houseplan-support-package" in preview["text"]

    captured: dict = {}

    async def _submit(_hass, **kwargs):
        captured.update(kwargs)
        return "hpr-test-0001"

    monkeypatch.setattr(
        "custom_components.houseplan.websocket_api.async_submit_report", _submit,
    )
    await client.send_json_auto_id({
        "type": "houseplan/support/submit",
        "message": "A private support message",
        "contact": "contact example",
        "preview_token": preview["token"],
        "idempotency_key": "report-browser-one",
    })
    sent = await client.receive_json()
    assert sent["success"] and sent["result"]["report_id"] == "hpr-test-0001"
    assert captured["attachment"] == preview["text"].encode("utf-8")
    assert captured["message"] == "A private support message"

    await client.send_json_auto_id({
        "type": "houseplan/support/submit",
        "message": "retry",
        "preview_token": preview["token"],
        "idempotency_key": "report-browser-one",
    })
    consumed = await client.receive_json()
    assert not consumed["success"]
    assert consumed["error"]["code"] == "support_preview_expired"


async def test_support_preview_replacement_and_discard_are_draft_local(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _setup(hass)
    submitted: list[dict] = []

    async def _submit(_hass, **kwargs):
        submitted.append(kwargs)
        return "hpr-preview-lifecycle"

    monkeypatch.setattr(
        "custom_components.houseplan.websocket_api.async_submit_report", _submit,
    )
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(_support_preview_request("draft-same-card"))
    first = (await client.receive_json())["result"]
    await client.send_json_auto_id(_support_preview_request("draft-other-card"))
    other = (await client.receive_json())["result"]
    await client.send_json_auto_id(_support_preview_request("draft-same-card"))
    replacement = (await client.receive_json())["result"]
    assert len({first["token"], other["token"], replacement["token"]}) == 3

    # Replacement invalidates only the older token from the same card draft.
    replaced = await _support_submit_request(client, first["token"], "replaced-token-proof")
    assert not replaced["success"]
    assert replaced["error"]["code"] == "support_preview_expired"

    other_sent = await _support_submit_request(client, other["token"], "other-draft-proof")
    assert other_sent["success"]
    assert other_sent["result"]["report_id"] == "hpr-preview-lifecycle"
    assert len(submitted) == 1
    assert submitted[0]["attachment"] == other["text"].encode("utf-8")

    # Discard stays idempotent, but its effect is proved by a subsequent submit.
    await client.send_json_auto_id({
        "type": "houseplan/support/preview/discard", "token": first["token"],
    })
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id({
        "type": "houseplan/support/preview/discard", "token": replacement["token"],
    })
    assert (await client.receive_json())["success"]
    discarded = await _support_submit_request(client, replacement["token"], "discarded-token-proof")
    assert not discarded["success"]
    assert discarded["error"]["code"] == "support_preview_expired"
    assert len(submitted) == 1


async def test_support_preview_token_expires_at_ttl_without_transport(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _setup(hass)
    clock = {"now": 1_000.0}
    monkeypatch.setattr(
        "custom_components.houseplan.websocket_api._support_monotonic",
        lambda: clock["now"],
    )
    submitted: list[dict] = []

    async def _submit(_hass, **kwargs):
        submitted.append(kwargs)
        return "hpr-preview-ttl"

    monkeypatch.setattr(
        "custom_components.houseplan.websocket_api.async_submit_report", _submit,
    )
    client = await hass_ws_client(hass)

    await client.send_json_auto_id(_support_preview_request("draft-before-ttl"))
    fresh = (await client.receive_json())["result"]
    clock["now"] += SUPPORT_PREVIEW_TTL_S - 1
    before_ttl = await _support_submit_request(client, fresh["token"], "before-ttl-proof")
    assert before_ttl["success"]
    assert submitted[0]["attachment"] == fresh["text"].encode("utf-8")

    await client.send_json_auto_id(_support_preview_request("draft-at-ttl"))
    expiring = (await client.receive_json())["result"]
    clock["now"] += SUPPORT_PREVIEW_TTL_S
    at_ttl = await _support_submit_request(client, expiring["token"], "at-ttl-proof")
    assert not at_ttl["success"]
    assert at_ttl["error"]["code"] == "support_preview_expired"
    assert len(submitted) == 1


async def test_support_text_only_submit_carries_safe_versions_without_plan_data(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await _setup(hass)
    captured: dict = {}

    async def _submit(_hass, **kwargs):
        captured.update(kwargs)
        return "hpr-text-0001"

    monkeypatch.setattr(
        "custom_components.houseplan.websocket_api.async_submit_report", _submit,
    )
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({
        "type": "houseplan/support/submit",
        "message": "text only",
        "idempotency_key": "report-text-only",
    })
    response = await client.receive_json()
    assert response["success"]
    assert captured["attachment"] is None
    assert captured["attachment_sha256"] is None
    assert captured["versions"]["card"] == VERSION
    assert captured["versions"]["integration"] == VERSION
    assert set(captured["versions"]) == {
        "card", "integration", "home_assistant", "model", "export_schema",
    }


async def test_support_commands_reject_read_only_user_before_build_or_transport(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass, access_token=hass_read_only_access_token)
    await client.send_json_auto_id(_support_preview_request())
    response = await client.receive_json()
    assert not response["success"] and response["error"]["code"] == "unauthorized"

    await client.send_json_auto_id({
        "type": "houseplan/support/submit",
        "message": "not allowed",
        "idempotency_key": "report-read-only",
    })
    response = await client.receive_json()
    assert not response["success"] and response["error"]["code"] == "unauthorized"


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("browser_major", True),
        ("browser_major", "140"),
        ("coarse_pointer", "false"),
        ("draft_id", 12345678),
    ],
)
async def test_support_preview_schema_does_not_coerce_client_facts(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    field: str,
    value,
) -> None:
    await _setup(hass)
    client = await hass_ws_client(hass)
    request = _support_preview_request()
    request[field] = value
    await client.send_json_auto_id(request)
    response = await client.receive_json()
    assert not response["success"]
    assert response["error"]["code"] == "invalid_format"


async def test_files_migrate_copies_and_reports_mapping(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """review CR-2/CR-3: migrate COPIES, never overwrites, and reports the mapping."""
    import os

    from custom_components.houseplan.const import FILES_DIR

    await _setup(hass)
    client = await hass_ws_client(hass)

    base = hass.config.path(FILES_DIR)
    src = os.path.join(base, "old1")
    dst = os.path.join(base, "new1")

    def _prepare() -> None:
        os.makedirs(src, exist_ok=True)
        os.makedirs(dst, exist_ok=True)
        with open(os.path.join(src, "m.pdf"), "wb") as fh:
            fh.write(b"SOURCE")
        # a DIFFERENT file already owns the name in the destination
        with open(os.path.join(dst, "m.pdf"), "wb") as fh:
            fh.write(b"OTHER")

    await hass.async_add_executor_job(_prepare)

    await client.send_json_auto_id(
        {"type": "houseplan/files/migrate", "from_id": "old1", "to_id": "new1"}
    )
    resp = await client.receive_json()
    assert resp["success"], resp
    mapping = resp["result"]["mapping"]
    assert mapping["m.pdf"] != "m.pdf"  # renamed instead of overwriting

    def _read_all() -> tuple[bool, bytes, bytes]:
        with open(os.path.join(dst, "m.pdf"), "rb") as fh:
            other = fh.read()
        with open(os.path.join(dst, mapping["m.pdf"]), "rb") as fh:
            copied = fh.read()
        return os.path.isfile(os.path.join(src, "m.pdf")), other, copied

    src_kept, other, copied = await hass.async_add_executor_job(_read_all)
    assert src_kept, "migrate must COPY, not move (review CR-2)"
    assert other == b"OTHER" and copied == b"SOURCE"

    # cleanup runs only after the config is safely committed, and since v1.46.5
    # reports how many files it removed rather than a bare boolean — it now also
    # keeps anything the stored configuration still references
    await client.send_json_auto_id({"type": "houseplan/files/cleanup", "marker_id": "old1"})
    resp2 = await client.receive_json()
    assert resp2["success"] and resp2["result"]["removed"] >= 1 and resp2["result"]["kept"] == 0
    assert not await hass.async_add_executor_job(lambda: os.path.isdir(src))


async def _cfg(spaces: list[dict]) -> dict:
    """Minimal accepted configuration with the given spaces."""
    return normalize_graph_config({
        "spaces": [
            {"id": sp["id"], "title": sp["id"], "plan_url": sp.get("plan_url"),
             "aspect": 1.4, "coordinate_version": 1, "view_box": [0, 0, 1, 1], "rooms": []}
            for sp in spaces
        ],
        "markers": [],
    })


async def _save(client, config, expected_rev):
    await client.send_json_auto_id(
        {"type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": expected_rev}
    )
    return await client.receive_json()


async def _upload(client, space_id, data=b"x", ext="png"):
    import base64 as _b64

    await client.send_json_auto_id({
        "type": "houseplan/plan/set", "space_id": space_id, "ext": ext,
        "data": _b64.b64encode(data).decode(),
    })
    resp = await client.receive_json()
    return resp["result"]["url"], resp["result"]["url"].rsplit("/", 1)[-1]


async def test_plan_upload_does_not_touch_the_previous_file(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """review R2-1: a rejected config write must leave the stored plan intact.

    The upload used to overwrite "<space>.<ext>" (and unlink the other
    extension) BEFORE the revision-checked config write, so a conflict left the
    live plan replaced — or, with a new extension, pointing at a deleted file.
    """
    from pathlib import Path

    from custom_components.houseplan.const import PLANS_DIR

    await _setup(hass)
    client = await hass_ws_client(hass)
    plans = Path(hass.config.path(PLANS_DIR))
    plans.mkdir(parents=True, exist_ok=True)
    for stale in plans.glob("s9.*"):
        stale.unlink()
    legacy = plans / "s9.svg"  # what an older version stored, still referenced
    legacy.write_bytes(b"<svg>old</svg>")

    url0 = "/api/houseplan/content/plans/_/s9.svg"
    resp = await _save(client, await _cfg([{"id": "s9", "plan_url": url0}]), 0)
    rev = resp["result"]["rev"]
    assert legacy.is_file()

    url1, first = await _upload(client, "s9", b"hello")
    # config write rejected (stale revision): nothing on disk may change
    bad = await _save(client, await _cfg([{"id": "s9", "plan_url": url1}]), rev - 1)
    assert not bad["success"] and bad["error"]["code"] == "conflict"
    assert legacy.read_bytes() == b"<svg>old</svg>"
    assert (plans / first).read_bytes() == b"hello"

    # a second attempt neither overwrites the first nor the legacy file
    url2, second = await _upload(client, "s9", b"world")
    assert second != first
    assert (plans / first).read_bytes() == b"hello"
    assert legacy.is_file()

    # config accepted → the superseded file goes, the referenced one stays.
    # `first` is a rejected upload: it is young, so it is kept for now.
    ok = await _save(client, await _cfg([{"id": "s9", "plan_url": url2}]), rev)
    assert ok["success"]
    assert (plans / second).read_bytes() == b"world"
    assert not legacy.exists(), "the superseded plan is collected"
    assert (plans / first).is_file(), "a fresh unreferenced upload is NOT collected"


async def test_late_commit_of_one_client_never_deletes_another_client_s_plan(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """review R3-1: collection belongs to the commit, not to a client's request.

    With the previous `plan/cleanup(keep=...)` command, this interleaving left
    the accepted configuration pointing at a file that had just been deleted:

        A: upload PA, config/set(PA) accepted
        B: upload PB, config/set(PB) accepted
        A: cleanup(keep=PA)  ->  removes PB

    Collection now runs inside config/set under the write lock, so a late
    client cannot express an opinion about a revision it never saw.
    """
    from pathlib import Path

    from custom_components.houseplan.const import PLANS_DIR

    await _setup(hass)
    a = await hass_ws_client(hass)
    b = await hass_ws_client(hass)
    plans = Path(hass.config.path(PLANS_DIR))
    plans.mkdir(parents=True, exist_ok=True)
    for stale in plans.glob("r1.*"):
        stale.unlink()

    url0, p0 = await _upload(a, "r1", b"zero")
    rev = (await _save(a, await _cfg([{"id": "r1", "plan_url": url0}]), 0))["result"]["rev"]

    url_a, pa = await _upload(a, "r1", b"aaa")
    rev_a = (await _save(a, await _cfg([{"id": "r1", "plan_url": url_a}]), rev))["result"]["rev"]
    assert not (plans / p0).exists(), "P0 was superseded by A"

    url_b, pb = await _upload(b, "r1", b"bbb")
    ok = await _save(b, await _cfg([{"id": "r1", "plan_url": url_b}]), rev_a)
    assert ok["success"]

    # the accepted configuration points at PB, and PB is on disk
    assert (plans / pb).read_bytes() == b"bbb"
    assert not (plans / pa).exists(), "PA was superseded by B's commit"


async def test_commit_does_not_collect_another_client_s_uncommitted_upload(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """review R3-1, second interleaving: B uploads, A commits, then B commits.

    A's commit must not remove PB — B has not written its configuration yet, so
    PB is unreferenced but belongs to a live transaction. Age is the guard.
    """
    from pathlib import Path

    from custom_components.houseplan.const import PLANS_DIR

    await _setup(hass)
    a = await hass_ws_client(hass)
    b = await hass_ws_client(hass)
    plans = Path(hass.config.path(PLANS_DIR))
    plans.mkdir(parents=True, exist_ok=True)
    for stale in plans.glob("r2.*"):
        stale.unlink()

    url0, _p0 = await _upload(a, "r2", b"zero")
    rev = (await _save(a, await _cfg([{"id": "r2", "plan_url": url0}]), 0))["result"]["rev"]

    _url_b, pb = await _upload(b, "r2", b"bbb")     # B uploads, does not commit
    url_a, pa = await _upload(a, "r2", b"aaa")
    rev_a = (await _save(a, await _cfg([{"id": "r2", "plan_url": url_a}]), rev))["result"]["rev"]
    assert (plans / pb).is_file(), "an uncommitted upload survives someone else's commit"

    # B now commits on top of A's revision — its file is still there
    ok = await _save(b, await _cfg([{"id": "r2", "plan_url": "/api/houseplan/content/plans/_/" + pb}]), rev_a)
    assert ok["success"]
    assert (plans / pb).read_bytes() == b"bbb"
    assert not (plans / pa).exists()


async def test_a_rejected_upload_is_kept_not_aged_out(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """v1.46.6: age is never a reason to delete a plan file.

    It used to be, for "a file of a space that has a plan and never was one" —
    an upload whose save had failed. That raced the retry: the sweep removed the
    file while the next save was committing a reference to it. Keeping it costs
    a few megabytes nobody can lose.
    """
    import os
    import time

    from custom_components.houseplan.const import PLANS_DIR, SCHEDULED_GRACE_S
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    plans = hass.config.path(PLANS_DIR)

    url0, p0 = await _upload(client, "r3", b"zero")
    rev = (await _save(client, await _cfg([{"id": "r3", "plan_url": url0}]), 0))["result"]["rev"]

    _url, orphan = await _upload(client, "r3", b"never saved")
    old = time.time() - SCHEDULED_GRACE_S * 12
    os.utime(os.path.join(plans, orphan), (old, old))

    # a commit, and the scheduled pass, and any amount of age: it stays
    assert (await _save(client, await _cfg([{"id": "r3", "plan_url": url0}]), rev))["success"]
    data = get_data(hass)
    await data.sweep()
    await hass.async_block_till_done()

    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, orphan))
    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, p0))


async def test_collection_ignores_files_that_are_not_plans(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """The plans directory may hold nothing else, but be sure we only take ours."""
    import os
    import time
    from pathlib import Path

    from custom_components.houseplan.const import PLANS_DIR, PLAN_ORPHAN_TTL_S

    await _setup(hass)
    client = await hass_ws_client(hass)
    plans = Path(hass.config.path(PLANS_DIR))
    plans.mkdir(parents=True, exist_ok=True)
    old = time.time() - PLAN_ORPHAN_TTL_S - 60
    for name in ("notes.txt", "deep.name.with.dots.png", "readme"):
        (plans / name).write_bytes(b"x")
        os.utime(plans / name, (old, old))

    rev = (await _save(client, await _cfg([{"id": "r4", "plan_url": None}]), 0))["result"]["rev"]
    assert rev
    assert (plans / "notes.txt").is_file()
    assert (plans / "deep.name.with.dots.png").is_file()
    assert (plans / "readme").is_file()


async def test_a_marker_showing_its_value_can_be_saved(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """issue #3: display='value' was rejected, and one bad marker fails the lot.

    A user could not save the configuration at all after setting any sensor to
    "value instead of an icon" — the editor offered the option, the schema had
    never heard of it.
    """
    await _setup(hass)
    client = await hass_ws_client(hass)

    cfg = await _cfg([{"id": "f1", "plan_url": None}])
    cfg["markers"] = [
        {"id": "sensor.t", "binding": "entity:sensor.t", "display": "value"},
        {"id": "sensor.h", "binding": "entity:sensor.h", "display": "badge"},
    ]
    ok = await _save(client, cfg, 0)
    assert ok["success"], ok.get("error")

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    got = await client.receive_json()
    assert [m["display"] for m in got["result"]["config"]["markers"]] == ["value", "badge"]


async def test_a_failing_collector_does_not_undo_an_accepted_save(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch
) -> None:
    """review R4-1: garbage collection runs behind an already durable write.

    If it raised, the client got an error for a revision the store had already
    accepted — and its retry then failed with `conflict`, because the server had
    moved on. The commit stands and the event fires regardless.
    """
    from custom_components.houseplan.core import content_files as wsapi

    await _setup(hass)
    client = await hass_ws_client(hass)

    events = []
    hass.bus.async_listen("houseplan_config_updated", lambda ev: events.append(ev.data))

    def _boom(*_a, **_k):
        raise OSError("the plans directory is on fire")

    monkeypatch.setattr(wsapi, "retire_plans", _boom)

    cfg = await _cfg([{"id": "r5", "plan_url": None}])
    ok = await _save(client, cfg, 0)
    assert ok["success"], "an accepted revision must be reported as accepted"
    rev = ok["result"]["rev"]

    await hass.async_block_till_done()
    assert events and events[-1]["rev"] == rev, "the update event still fires"

    # the store really holds the new revision, and the reported rev is usable
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    got = await client.receive_json()
    assert got["result"]["rev"] == rev
    assert [sp["id"] for sp in got["result"]["config"]["spaces"]] == ["r5"]

    monkeypatch.undo()
    again = await _save(client, cfg, rev)
    assert again["success"], "the next CAS on the reported revision goes through"


async def test_content_signed_path_opens_without_a_bearer_header(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_client_no_auth
) -> None:
    """B1 follow-up: a browser <image>/<a> sends no Authorization header.

    The unsigned url must be refused and the signed one must work — otherwise
    plan backgrounds and PDF links 401 on a real dashboard (reproduced live,
    2026-07-27).
    """
    import os

    from custom_components.houseplan.const import CONTENT_URL, PLANS_DIR

    await _setup(hass)
    plans = hass.config.path(PLANS_DIR)

    def _write() -> None:
        os.makedirs(plans, exist_ok=True)
        with open(os.path.join(plans, "s1.png"), "wb") as fh:
            fh.write(b"PNGDATA")

    await hass.async_add_executor_job(_write)
    path = f"{CONTENT_URL}/plans/_/s1.png"

    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/content/sign", "paths": [path]})
    resp = await client.receive_json()
    assert resp["success"], resp
    signed = resp["result"]["urls"][path]
    assert "authSig=" in signed

    http = await hass_client_no_auth()
    assert (await http.get(path)).status == 401          # unsigned: refused
    ok = await http.get(signed)
    assert ok.status == 200 and await ok.read() == b"PNGDATA"

    # only our own endpoint may be signed
    await client.send_json_auto_id(
        {"type": "houseplan/content/sign", "paths": ["/api/other/secret"]}
    )
    resp2 = await client.receive_json()
    assert resp2["success"] and resp2["result"]["urls"] == {}


async def test_decor_asset_upload_deduplicates_and_rejects_mime_spoofing(
    hass: HomeAssistant,
    monkeypatch,
) -> None:
    """#51: the authenticated HTTP writer owns validation and identity."""
    import base64

    from custom_components.houseplan import http_api as hp_http
    from custom_components.houseplan.http_api import HouseplanDecorAssetUploadView

    await _setup(hass)
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    )

    class _User:
        is_admin = True

    class _Part:
        name = "file"
        filename = "pixel.png"

        def __init__(self, mime: str) -> None:
            self.headers = {"Content-Type": mime}
            self._sent = False

        async def read_chunk(self, _size):
            if self._sent:
                return b""
            self._sent = True
            return png

    class _Reader:
        def __init__(self, mime: str) -> None:
            self._part = _Part(mime)

        def __aiter__(self):
            return self

        async def __anext__(self):
            if self._part is None:
                raise StopAsyncIteration
            part, self._part = self._part, None
            return part

    class _Request:
        app = {hp_http.KEY_HASS: hass}
        content_length = len(png) + 256
        query: dict[str, str] = {}

        def __init__(self, mime: str) -> None:
            self._mime = mime
            self._user = _User()

        def get(self, _key, default=None):
            return self._user

        async def multipart(self):
            return _Reader(self._mime)

    view = HouseplanDecorAssetUploadView()
    from custom_components.houseplan.core import file_uploads, upload_commands

    real_validate = upload_commands.validate_asset
    validation_lock = threading.Lock()
    active_validations = 0
    max_active_validations = 0

    def observed_validate(*args, **kwargs):
        nonlocal active_validations, max_active_validations
        with validation_lock:
            active_validations += 1
            max_active_validations = max(max_active_validations, active_validations)
        try:
            time.sleep(0.03)
            return real_validate(*args, **kwargs)
        finally:
            with validation_lock:
                active_validations -= 1

    monkeypatch.setattr(upload_commands, "validate_asset", observed_validate)
    first, duplicate = await asyncio.gather(
        view.post(_Request("image/png")), view.post(_Request("image/png")),
    )
    assert max_active_validations == 1
    rows = [json.loads(first.text), json.loads(duplicate.text)]
    assert {row["reused"] for row in rows} == {False, True}
    assert rows[0]["asset"]["asset_id"] == rows[1]["asset"]["asset_id"]

    # A promoted blob whose sidecar was lost still consumes physical quota,
    # but re-uploading the exact content repairs metadata without adding bytes.
    from custom_components.houseplan.const import ASSETS_DIR

    aid = rows[0]["asset"]["asset_id"]
    root = Path(hass.config.path(ASSETS_DIR))
    (root / f"{aid}.json").unlink()
    monkeypatch.setattr(file_uploads, "MAX_DECOR_ASSETS_COUNT", 1)
    repaired = await view.post(_Request("image/png"))
    repaired_body = json.loads(repaired.text)
    assert repaired.status == 200
    assert repaired_body["reused"] is False
    assert json.loads((root / f"{aid}.json").read_text(encoding="utf-8"))["asset_id"] == aid

    # Only quota exhaustion is a storage-capacity response.
    (root / f"{aid}.json").unlink()
    (root / f"{aid}.png").unlink()
    monkeypatch.setattr(file_uploads, "MAX_DECOR_ASSETS_COUNT", 0)
    full = await view.post(_Request("image/png"))
    assert full.status == 507
    assert json.loads(full.text)["error"] == "capacity_exceeded"

    # A matching filename never licenses overwriting bytes whose digest does
    # not match the content-addressed id.
    blob = root / f"{aid}.png"
    blob.write_bytes(b"corrupt")
    rejected = await view.post(_Request("image/png"))
    assert rejected.status == 400
    assert json.loads(rejected.text)["error"] == "invalid_image"
    assert blob.read_bytes() == b"corrupt"
    assert not (root / f"{aid}.json").exists()

    blob.unlink()
    monkeypatch.setattr(
        file_uploads, "physical_asset_usage",
        lambda _root: (_ for _ in ()).throw(OSError("inventory failed")),
    )
    failed = await view.post(_Request("image/png"))
    assert failed.status == 500
    assert json.loads(failed.text)["error"] == "io_error"

    spoofed = await view.post(_Request("image/jpeg"))
    assert spoofed.status == 400
    assert json.loads(spoofed.text)["error"] == "invalid_format"


@pytest.mark.parametrize("background", [False, True])
async def test_decor_asset_resolve_readonly_is_limited_to_referenced_ids(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
    hass_read_only_access_token: str,
    monkeypatch,
    background: bool,
) -> None:
    """#432 AC1/AC2: View keeps its images without exposing the catalog."""
    import hashlib

    from custom_components.houseplan.core import content_files as wsapi
    from custom_components.houseplan.const import ASSETS_DIR

    await _setup(hass)
    admin = await hass_ws_client(hass)
    root = Path(hass.config.path(ASSETS_DIR))
    root.mkdir(parents=True, exist_ok=True)
    payloads = (b"referenced", b"not-referenced")
    asset_ids = []
    for index, payload in enumerate(payloads):
        aid = hashlib.sha256(payload).hexdigest()
        asset_ids.append(aid)
        (root / f"{aid}.png").write_bytes(payload)
        (root / f"{aid}.json").write_text(json.dumps({
            "asset_id": aid, "name": f"{index}.png", "mime": "image/png",
            "ext": ".png", "width": 1, "height": 1, "bytes": len(payload),
            "created_at": f"2026-01-0{index + 1}T00:00:00Z",
        }), encoding="utf-8")

    cfg = await _cfg([{"id": "one", "plan_url": None}])
    if background:
        cfg["spaces"][0].setdefault("settings", {})["background_images"] = {
            "mode": "off", "dusk": asset_ids[0],
        }
    else:
        cfg["spaces"][0]["decor"] = [{
            "id": "picture", "kind": "image", "asset_id": asset_ids[0],
            "x": 0.1, "y": 0.2, "w": 0.3, "h": 0.4,
        }]
    assert (await _save(admin, cfg, 0))["success"]

    looked_up = []
    real_read_asset = wsapi.read_asset

    def observed_read_asset(asset_root: Path, asset_id: str):
        looked_up.append(asset_id)
        return real_read_asset(asset_root, asset_id)

    monkeypatch.setattr(wsapi, "read_asset", observed_read_asset)
    readonly = await hass_ws_client(hass, access_token=hass_read_only_access_token)
    await readonly.send_json_auto_id({
        "type": "houseplan/assets/resolve", "asset_ids": asset_ids,
    })
    response = await readonly.receive_json()
    assert response["success"]
    assert [row["asset_id"] for row in response["result"]["assets"]] == [asset_ids[0]]
    assert response["result"]["missing"] == [asset_ids[1]]
    assert looked_up == [asset_ids[0]], "forbidden metadata/blob must not be touched"

    looked_up.clear()
    await admin.send_json_auto_id({
        "type": "houseplan/assets/resolve", "asset_ids": asset_ids,
    })
    response = await admin.receive_json()
    assert response["success"] and len(response["result"]["assets"]) == 2
    assert set(looked_up) == set(asset_ids)


async def test_decor_asset_resolve_non_admin_is_writer_when_admin_only_is_off(
    hass: HomeAssistant,
    hass_ws_client: WebSocketGenerator,
) -> None:
    """#432 AC2: resolve follows may_write instead of hard-coding admin."""
    import hashlib

    from custom_components.houseplan.const import ASSETS_DIR

    entry = MockConfigEntry(
        domain=DOMAIN, title="House Plan", data={}, options={CONF_ADMIN_ONLY: False},
    )
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    payload = b"writer-by-option"
    aid = hashlib.sha256(payload).hexdigest()
    root = Path(hass.config.path(ASSETS_DIR))
    root.mkdir(parents=True, exist_ok=True)
    (root / f"{aid}.png").write_bytes(payload)
    (root / f"{aid}.json").write_text(json.dumps({
        "asset_id": aid, "name": "writer.png", "mime": "image/png", "ext": ".png",
        "width": 1, "height": 1, "bytes": len(payload),
        "created_at": "2026-01-01T00:00:00Z",
    }), encoding="utf-8")

    client = await hass_ws_client(
        hass, access_token=await _access_token_for_group(hass, GROUP_ID_USER)
    )
    await client.send_json_auto_id({
        "type": "houseplan/assets/resolve", "asset_ids": [aid],
    })
    response = await client.receive_json()
    assert response["success"]
    assert response["result"]["assets"][0]["asset_id"] == aid


async def test_decor_asset_list_resolve_delete_and_signed_content(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_client_no_auth,
) -> None:
    """#51: references are authoritative and corrupt content always fails dark."""
    import base64
    import hashlib

    from custom_components.houseplan.const import ASSETS_DIR, CONTENT_URL
    from custom_components.houseplan.asset_integrity import AssetIntegrityVerifier

    await _setup(hass)
    client = await hass_ws_client(hass)
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    )
    aid = hashlib.sha256(png).hexdigest()
    root = Path(hass.config.path(ASSETS_DIR))
    root.mkdir(parents=True, exist_ok=True)
    (root / f"{aid}.png").write_bytes(png)
    (root / f"{aid}.json").write_text(json.dumps({
        "asset_id": aid, "name": "pixel.png", "mime": "image/png", "ext": ".png",
        "width": 1, "height": 1, "bytes": len(png), "created_at": "2026-01-01T00:00:00Z",
    }), encoding="utf-8")
    hash_calls = 0

    def counted_hash(path: Path) -> str:
        nonlocal hash_calls
        hash_calls += 1
        return hashlib.sha256(path.read_bytes()).hexdigest()

    hass.data[DOMAIN]["asset_integrity_verifier"] = AssetIntegrityVerifier(
        hasher=counted_hash,
    )

    cfg = await _cfg([{"id": "one", "plan_url": None}])
    cfg["spaces"][0]["decor"] = [{
        "id": "picture", "kind": "image", "asset_id": aid,
        "x": 0.1, "y": 0.2, "w": 0.3, "h": 0.4,
    }]
    saved = await _save(client, cfg, 0)
    assert saved["success"]

    await client.send_json_auto_id({"type": "houseplan/assets/list"})
    listed = await client.receive_json()
    assert listed["result"]["assets"][0]["used_by"] == [
        {"space_id": "one", "decor_id": "picture"},
    ]
    await client.send_json_auto_id({"type": "houseplan/assets/resolve", "asset_ids": [aid, aid]})
    resolved = await client.receive_json()
    assert resolved["success"] and len(resolved["result"]["assets"]) == 1

    await client.send_json_auto_id({"type": "houseplan/assets/delete", "asset_id": aid})
    blocked = await client.receive_json()
    assert not blocked["success"] and blocked["error"]["code"] == "in_use"

    path = f"{CONTENT_URL}/assets/_/{aid}.png"
    await client.send_json_auto_id({"type": "houseplan/content/sign", "paths": [path]})
    signed = (await client.receive_json())["result"]["urls"][path]
    http = await hass_client_no_auth()
    response = await http.get(signed)
    assert response.status == 200 and await response.read() == png
    assert response.headers["Content-Type"].startswith("image/png")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert hash_calls == 1, "WS and HTTP must share one unchanged-file digest"

    (root / f"{aid}.png").write_bytes(b"tampered")
    assert (await http.get(signed)).status == 404
    assert hash_calls == 2

    (root / f"{aid}.png").write_bytes(png)
    assert (await http.get(signed)).status == 200
    assert hash_calls == 3
    await client.send_json_auto_id({
        "type": "houseplan/assets/resolve", "asset_ids": [aid],
    })
    resolved_after_http = await client.receive_json()
    assert resolved_after_http["success"]
    assert hash_calls == 3, "HTTP and WS must share one unchanged-file digest"
    cfg["spaces"][0]["decor"] = []
    saved = await _save(client, cfg, saved["result"]["rev"])
    assert saved["success"]
    await client.send_json_auto_id({"type": "houseplan/assets/delete", "asset_id": aid})
    removed = await client.receive_json()
    assert removed["success"] and removed["result"]["removed"] is True
    await client.send_json_auto_id({"type": "houseplan/assets/delete", "asset_id": aid})
    repeated = await client.receive_json()
    assert repeated["success"] and repeated["result"]["removed"] is False


async def test_decor_asset_delete_removes_exact_orphans_only(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """#434: explicit delete is a bounded cleanup path, not a catalog lookup."""
    from custom_components.houseplan.const import ASSETS_DIR

    await _setup(hass)
    client = await hass_ws_client(hass)
    aid = "a" * 64
    root = Path(hass.config.path(ASSETS_DIR))
    root.mkdir(parents=True, exist_ok=True)
    exact = [root / f"{aid}.png", root / f"{aid}.svg"]
    for path in exact:
        path.write_bytes(b"orphan")
    meta = root / f"{aid}.json"
    meta.write_text("{", encoding="utf-8")
    unknown = root / f"{aid}.gif"
    unknown.write_bytes(b"keep")
    prefix = root / f"{aid}0.png"
    prefix.write_bytes(b"keep")
    directory = root / f"{aid}.webp"
    directory.mkdir()

    await client.send_json_auto_id({"type": "houseplan/assets/delete", "asset_id": aid})
    response = await client.receive_json()
    assert response["success"] and response["result"]["removed"] is True
    assert all(not path.exists() for path in [*exact, meta])
    assert unknown.read_bytes() == b"keep"
    assert prefix.read_bytes() == b"keep"
    assert directory.is_dir()

    await client.send_json_auto_id({"type": "houseplan/assets/delete", "asset_id": aid})
    repeated = await client.receive_json()
    assert repeated["success"] and repeated["result"]["removed"] is False


async def test_signing_one_path_may_fail_without_failing_the_request(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch
) -> None:
    """review R5-1: pin the contract the card now codes against.

    One unsignable path must NOT fail the whole call — a single bad url would
    otherwise block the signatures of every other file in the batch. The answer
    is a partial map, and the card treats a path missing from it as a failure
    for that path (backing off) rather than as success.
    """
    from custom_components.houseplan import websocket_api as wsapi
    from custom_components.houseplan.const import CONTENT_URL

    await _setup(hass)
    good = f"{CONTENT_URL}/plans/_/good.png"
    bad = f"{CONTENT_URL}/plans/_/bad.png"

    real = wsapi.async_sign_path if hasattr(wsapi, "async_sign_path") else None
    assert real is None  # imported inside the handler, so patch the source module

    import homeassistant.components.http.auth as ha_auth

    original = ha_auth.async_sign_path

    def _sign(hass_, *args, **kwargs):
        path = next((a for a in args if isinstance(a, str) and a.startswith("/")), "")
        if path == bad:
            raise ValueError("cannot sign this one")
        return original(hass_, *args, **kwargs)

    monkeypatch.setattr(ha_auth, "async_sign_path", _sign)

    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/content/sign", "paths": [good, bad]})
    resp = await client.receive_json()
    assert resp["success"], "one bad path must not fail the batch"
    urls = resp["result"]["urls"]
    assert good in urls and "authSig=" in urls[good]
    assert bad not in urls, "an unsignable path is absent, never an unsigned url"


async def test_config_write_is_capped_by_total_size(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_client,
) -> None:
    """HP-1454-05: per-field limits bound each list, this bounds their product."""
    from custom_components.houseplan.validation import MAX_CONFIG_BYTES, MAX_TEXT

    await _setup(hass)
    client = await hass_ws_client(hass)
    cfg = await _cfg([{"id": "f1", "plan_url": None}])
    # every field inside the caps, the whole thing far past them
    blob = "d" * MAX_TEXT
    cfg["settings"] = {"known_devices": [blob] * (MAX_CONFIG_BYTES // MAX_TEXT + 100)}
    # The documented config ceiling now exceeds HA's unchanged4MiB WS input.
    # Exercise the real authorized HTTP staging path, then the ordinary WS
    # writer/validator via a compact owner-bound one-use token.
    http = await hass_client()
    message = {"type": "houseplan/config/set", "coordinate_api": 1, "config": cfg, "expected_rev": 0}
    raw = json.dumps(message, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    assert MAX_CONFIG_BYTES < len(raw) < 32 * 1024 * 1024
    staged_response = await http.post("/api/houseplan/structural/upload", data=raw,
        headers={"content-type": "application/json"})
    assert staged_response.status == 200
    staged = await staged_response.json()
    await client.send_json_auto_id({"type": message["type"], "expected_rev": 0,
        "upload_token": staged["token"], "upload_sha256": staged["sha256"]})
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "too_large"

    cfg["settings"] = {"known_devices": ["ok"]}
    assert (await _save(client, cfg, 0))["success"]


async def test_layout_keeps_its_revision_and_announces_changes(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1454-08: point-wise writes used to drop the revision and say nothing.

    layout/set offered optimistic locking, but every drag wrote {"layout": …}
    and reset the counter to 0, so the lock protected nothing; and a static card
    on the same dashboard never learned that a marker had moved.
    """
    await _setup(hass)
    client = await hass_ws_client(hass)
    events: list[dict] = []
    hass.bus.async_listen("houseplan_layout_updated", lambda ev: events.append(ev.data))

    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    assert (await client.receive_json())["result"]["rev"] == 0

    await client.send_json_auto_id(
        {"type": "houseplan/layout/set", "coordinate_api": 1, "layout": {"a": {"x": 1, "y": 2}}, "expected_rev": 0}
    )
    rev = (await client.receive_json())["result"]["rev"]
    assert rev == 1

    await client.send_json_auto_id(
        {"type": "houseplan/layout/update", "coordinate_api": 1, "device_id": "b", "pos": {"x": 3, "y": 4}}
    )
    assert (await client.receive_json())["result"]["rev"] == 2

    await client.send_json_auto_id({"type": "houseplan/layout/delete", "device_id": "b"})
    assert (await client.receive_json())["result"]["rev"] == 3

    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    got = await client.receive_json()
    assert got["result"]["rev"] == 3 and got["result"]["layout"] == {"a": {"x": 1, "y": 2}}

    # a stale wholesale write is refused, which it could not be before
    await client.send_json_auto_id(
        {"type": "houseplan/layout/set", "coordinate_api": 1, "layout": {}, "expected_rev": 1}
    )
    bad = await client.receive_json()
    assert not bad["success"] and bad["error"]["code"] == "conflict"

    await hass.async_block_till_done()
    # the bus does not promise ordering between separately fired events
    assert sorted(e["rev"] for e in events) == [1, 2, 3]


async def test_uploaded_svg_is_sandboxed_and_a_pdf_is_not(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_client
) -> None:
    """HP-1454-01: user SVG served from HA's origin must not be a live document.

    Only SVG gets the header: a CSP on a PDF response can break the browser's
    built-in viewer, and a raster image cannot execute anything anyway.
    """
    import os

    from custom_components.houseplan.const import CONTENT_URL, FILES_DIR, PLANS_DIR

    await _setup(hass)
    plans = hass.config.path(PLANS_DIR)
    files = os.path.join(hass.config.path(FILES_DIR), "m1")

    def _write() -> None:
        os.makedirs(plans, exist_ok=True)
        os.makedirs(files, exist_ok=True)
        with open(os.path.join(plans, "x.svg"), "wb") as fh:
            fh.write(b"<svg xmlns='http://www.w3.org/2000/svg'/>")
        with open(os.path.join(plans, "x.png"), "wb") as fh:
            fh.write(b"PNG")
        with open(os.path.join(files, "m.pdf"), "wb") as fh:
            fh.write(b"%PDF-1.4")

    await hass.async_add_executor_job(_write)
    http = await hass_client()

    svg = await http.get(f"{CONTENT_URL}/plans/_/x.svg")
    assert svg.status == 200
    csp = svg.headers.get("Content-Security-Policy", "")
    assert "sandbox" in csp and "script-src 'none'" in csp
    assert svg.headers["Content-Type"].startswith("image/svg+xml")

    png = await http.get(f"{CONTENT_URL}/plans/_/x.png")
    assert png.status == 200 and "Content-Security-Policy" not in png.headers

    pdf = await http.get(f"{CONTENT_URL}/files/m1/m.pdf")
    assert pdf.status == 200 and "Content-Security-Policy" not in pdf.headers
    assert await pdf.read() == b"%PDF-1.4"


@pytest.mark.parametrize("kind", ["furniture", "assets"])
async def test_model_cache_varies_by_authorization(hass, hass_client, hass_client_no_auth, kind) -> None:
    import hashlib

    from custom_components.houseplan.const import ASSETS_DIR, CONTENT_URL
    from custom_components.houseplan.core.furniture_catalog import CATALOG_DIR

    await _setup(hass)
    body = b"synthetic content-addressed model"
    digest = hashlib.sha256(body).hexdigest()

    def write_model() -> None:
        objects = Path(hass.config.path(*((CATALOG_DIR, "objects") if kind == "furniture" else (ASSETS_DIR,))))
        objects.mkdir(parents=True, exist_ok=True)
        (objects / f"{digest}.glb").write_bytes(body)

    await hass.async_add_executor_job(write_model)
    path = f"{CONTENT_URL}/{kind}/_/{digest}.glb"
    authenticated = await hass_client()
    async with authenticated.get(path) as response:
        assert response.status == 200 and await response.read() == body
        assert response.headers["Vary"] == "Authorization"
        assert response.headers["Cache-Control"] == "private, max-age=31536000, immutable"
    anonymous = await hass_client_no_auth()
    async with anonymous.get(path) as response:
        assert response.status == 401


async def test_upload_never_overwrites_an_existing_attachment(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_client
) -> None:
    """HP-1454-02: an upload is not part of the config transaction.

    Writing straight to `<marker>/<filename>` meant a cancelled dialog — or a
    rejected save — left the stored url serving the new bytes. And two new
    markers both uploading `manual.pdf` shared one physical file.
    """
    import os
    import uuid

    from custom_components.houseplan.const import CONTENT_URL, FILES_DIR

    await _setup(hass)
    http = await hass_client()
    # Unique per run: the HA test config dir is shared across the module, so a
    # fixed marker id accumulates files across retries and poisons the assert.
    marker_id = f"m9_{uuid.uuid4().hex[:8]}"

    async def upload(name: str, data: bytes) -> str:
        import aiohttp

        writer = aiohttp.FormData()
        writer.add_field("marker_id", marker_id)
        writer.add_field("file", data, filename=name)
        resp = await http.post("/api/houseplan/upload", data=writer)
        assert resp.status == 200, await resp.text()
        return (await resp.json())["url"]

    first = await upload("manual.pdf", b"ONE")
    second = await upload("manual.pdf", b"TWO")
    assert first != second, "the second upload must not take the first name"

    folder = os.path.join(hass.config.path(FILES_DIR), marker_id)
    names = sorted(
        n for n in await hass.async_add_executor_job(os.listdir, folder) if n.startswith("manual")
    )
    assert names == ["manual-2.pdf", "manual.pdf"]

    got = await http.get(first.replace(CONTENT_URL, CONTENT_URL))
    assert await got.read() == b"ONE", "the first file is untouched"
    got2 = await http.get(second)
    assert await got2.read() == b"TWO"


async def test_attachment_upload_rejects_impossible_content_length_before_multipart(
    hass: HomeAssistant,
) -> None:
    from custom_components.houseplan import http_api
    from custom_components.houseplan.http_api import HouseplanUploadView

    await _setup(hass)
    multipart_called = False

    class _User:
        is_admin = True

    class _Request:
        app = {http_api.KEY_HASS: hass}
        content_length = http_api.MAX_FILE_BYTES + http_api._FLUSH_AT + 1

        def get(self, _key, default=None):
            return _User()

        async def multipart(self):
            nonlocal multipart_called
            multipart_called = True
            raise AssertionError("multipart must not be read after early rejection")

    response = await HouseplanUploadView().post(_Request())
    assert response.status == 413
    assert json.loads(response.text)["error"] == "too_large"
    assert multipart_called is False


async def test_attachment_upload_rejects_impossible_quota_before_multipart(
    hass: HomeAssistant, monkeypatch,
) -> None:
    """#625 AC5: a payload floor over quota never creates or reads a part."""
    from custom_components.houseplan import http_api
    from custom_components.houseplan.http_api import HouseplanUploadView

    await _setup(hass)
    monkeypatch.setattr(http_api, "MAX_FILES_BYTES", 0)
    multipart_called = False

    class _User:
        is_admin = True

    class _Request:
        app = {http_api.KEY_HASS: hass}
        content_length = http_api._FLUSH_AT + 1

        def get(self, _key, default=None):
            return _User()

        async def multipart(self):
            nonlocal multipart_called
            multipart_called = True
            raise AssertionError("multipart must not be read after early rejection")

    response = await HouseplanUploadView().post(_Request())
    assert response.status == 507
    assert json.loads(response.text)["error"] == "quota_exceeded"
    assert multipart_called is False


async def test_upload_leaves_no_temporary_behind(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, hass_client, monkeypatch
) -> None:
    """HP-1460-02: every exit path must take its temporary file with it.

    The streaming rewrite kept one `tmp_path` and cleaned it in an
    `except Exception`, which cancellation (a BaseException) walks straight
    past — and the attachment collector only ever looks inside marker folders,
    so a stranded `.upload-*` was never seen again.
    """
    import os

    from custom_components.houseplan import http_api
    from custom_components.houseplan.const import FILES_DIR
    from custom_components.houseplan.plans import TMP_PREFIX

    await _setup(hass)
    http = await hass_client()
    root = hass.config.path(FILES_DIR)

    def temps() -> list[str]:
        return [n for n in os.listdir(root) if n.startswith(TMP_PREFIX)]

    import aiohttp

    def form(*files, marker="m8"):
        w = aiohttp.FormData()
        w.add_field("marker_id", marker)
        for name, data in files:
            w.add_field("file", data, filename=name)
        return w

    # two file parts: refused, and nothing left over
    resp = await http.post("/api/houseplan/upload", data=form(("a.pdf", b"A"), ("b.pdf", b"B")))
    assert resp.status == 400 and (await resp.json())["error"] == "one_file_only"
    assert temps() == []

    # a rejected extension after the temporary already exists
    resp = await http.post("/api/houseplan/upload", data=form(("evil.exe", b"X")))
    assert resp.status == 400
    assert temps() == []

    # promotion itself blows up
    real = http_api.publish_attachment

    def _boom(*_a, **_k):
        raise OSError("disk on fire")

    monkeypatch.setattr(http_api, "publish_attachment", _boom)
    resp = await http.post("/api/houseplan/upload", data=form(("c.pdf", b"C")))
    assert resp.status == 500
    assert temps() == [], "a failed promotion must not strand the upload"
    monkeypatch.setattr(http_api, "publish_attachment", real)

    # and the happy path leaves nothing either
    resp = await http.post("/api/houseplan/upload", data=form(("d.pdf", b"D")))
    assert resp.status == 200
    assert temps() == []


async def test_repair_issue_goes_when_its_space_does(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1454-09: the cleanup used to walk only spaces that still exist.

    So deleting or renaming a space with a missing plan left its warning in
    Repairs with nothing able to clear it.
    """
    from homeassistant.helpers import issue_registry as ir

    from custom_components.houseplan.const import DOMAIN as HP_DOMAIN

    await _setup(hass)
    client = await hass_ws_client(hass)
    registry = ir.async_get(hass)

    # A reference can only go bad AFTER it is stored — config/set refuses a new
    # one that is already broken (HP-1470-02). So: attach a real plan, then let
    # the file disappear the way it does in life, from outside Home Assistant.
    import os

    from custom_components.houseplan.const import PLANS_DIR

    url, name = await _upload(client, "r7", b"PLAN")
    rev = (await _save(client, await _cfg([{"id": "r7", "plan_url": url}]), 0))["result"]["rev"]
    await hass.async_block_till_done()
    assert registry.async_get_issue(HP_DOMAIN, "broken_plan_r7") is None, "the file is there"

    await hass.async_add_executor_job(
        os.remove, os.path.join(hass.config.path(PLANS_DIR), name)
    )
    rev = (await _save(client, await _cfg([{"id": "r7", "plan_url": url}]), rev))["result"]["rev"]
    await hass.async_block_till_done()
    assert registry.async_get_issue(HP_DOMAIN, "broken_plan_r7") is not None

    # the space is deleted entirely — the warning must not outlive it
    await _save(client, await _cfg([{"id": "other", "plan_url": None}]), rev)
    await hass.async_block_till_done()
    assert registry.async_get_issue(HP_DOMAIN, "broken_plan_r7") is None


async def test_cancelling_an_upload_takes_its_temporary_with_it(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1460-02, properly this time: cancellation, not an ordinary error.

    `asyncio.CancelledError` is a BaseException, so the old `except Exception`
    never saw it and an aborted transfer stranded its `.upload-*`. The previous
    test claimed to cover this and did not — it only exercised error paths.
    """
    import asyncio
    import os

    from custom_components.houseplan.const import FILES_DIR
    from custom_components.houseplan.http_api import HouseplanUploadView
    from custom_components.houseplan.plans import TMP_PREFIX

    entry = await _setup(hass)
    root = hass.config.path(FILES_DIR)
    os.makedirs(root, exist_ok=True)

    started = asyncio.Event()

    class _Part:
        name = "file"
        filename = "big.pdf"

        async def read_chunk(self, _size):
            started.set()
            await asyncio.sleep(3600)  # the client stopped sending; we wait

    class _Reader:
        def __aiter__(self):
            return self

        async def __anext__(self):
            if getattr(self, "_done", False):
                raise StopAsyncIteration
            self._done = True
            return _Part()

    from custom_components.houseplan import http_api as hp_http

    class _User:
        is_admin = True

    class _Request:
        app = {hp_http.KEY_HASS: hass}

        def get(self, _key, default=None):
            return _User()

        async def multipart(self):
            return _Reader()

    task = hass.async_create_task(HouseplanUploadView().post(_Request()))
    await started.wait()
    await asyncio.sleep(0)
    assert [n for n in os.listdir(root) if n.startswith(TMP_PREFIX)], "temp exists mid-upload"

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    await hass.async_block_till_done()

    assert [n for n in os.listdir(root) if n.startswith(TMP_PREFIX)] == [], (
        "a cancelled upload must not leave its temporary behind"
    )
    assert entry


async def _seed_aged(hass, names) -> None:
    """Create the given files and backdate them past the orphan TTL."""
    import os
    import time

    from custom_components.houseplan.const import SCHEDULED_GRACE_S

    old = time.time() - SCHEDULED_GRACE_S - 60  # past every grace

    def _do() -> None:
        for path in names:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as fh:
                fh.write(b"x")
            os.utime(path, (old, old))

    await hass.async_add_executor_job(_do)


def _paths(hass):
    import os

    from custom_components.houseplan.const import FILES_DIR, PLANS_DIR

    files = hass.config.path(FILES_DIR)
    plans = hass.config.path(PLANS_DIR)
    return files, plans, {
        "kept_file": os.path.join(files, "m5", "kept.pdf"),
        "kept_plan": os.path.join(plans, "s5.tok.png"),
        "orphan_file": os.path.join(files, "up_cancelled", "manual.pdf"),
        # a plan file is never collected by age any more; keep one around and
        # assert exactly that
        "kept_reject": os.path.join(plans, "s5.reject.png"),
    }


async def _referenced_config() -> dict:
    cfg = await _cfg([{"id": "s5", "plan_url": "/api/houseplan/content/plans/_/s5.tok.png"}])
    cfg["markers"] = [
        {"id": "m5", "binding": "virtual",
         "pdfs": [{"name": "k", "url": "/api/houseplan/content/files/m5/kept.pdf"}]}
    ]
    return cfg


async def _assert_swept(hass, p) -> None:
    import os

    assert await hass.async_add_executor_job(os.path.isfile, p["kept_file"]), "referenced file kept"
    assert await hass.async_add_executor_job(os.path.isfile, p["kept_plan"]), "referenced plan kept"
    assert not await hass.async_add_executor_job(os.path.isfile, p["orphan_file"]), (
        "a staging folder from a dialog nobody saved is the one thing age collects"
    )
    assert await hass.async_add_executor_job(os.path.isfile, p["kept_reject"]), (
        "a plan file is never removed for being old"
    )


async def test_startup_sweep_collects_what_no_commit_will(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1461-01 / HP-1462-01: collection must not depend on a future save.

    The files are seeded AFTER the configuration is stored. The previous version
    of this test seeded them before, and `config/set` collects too — so it
    passed without the startup pass doing anything, hiding HP-1462-01: during
    setup the entry is not "loaded" yet, so looking its runtime data up by
    domain returned None and the pass degraded to removing streaming
    temporaries only.
    """
    import os

    await _setup(hass)
    client = await hass_ws_client(hass)
    files, _plans, p = _paths(hass)
    # the plan it names has to exist: config/set refuses a NEW broken
    # reference (HP-1470-02). The orphans still arrive after the save.
    await _seed_aged(hass, [p["kept_plan"]])
    assert (await _save(client, await _referenced_config(), 0))["success"]

    await _seed_aged(hass, list(p.values()))

    entry = hass.config_entries.async_entries(DOMAIN)[0]
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    await _assert_swept(hass, p)
    assert not await hass.async_add_executor_job(
        os.path.isdir, os.path.join(files, "up_cancelled")
    ), "the emptied staging folder goes with its last file"


async def test_periodic_sweep_collects_too(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """The scheduled pass, invoked directly rather than by faking a 24 h jump.

    Firing a time change proves the timer fires; awaiting the callback proves it
    does the work. This asserts the second, which is the part that regressed.
    """
    from custom_components.houseplan.store import get_data

    await _setup(hass)
    client = await hass_ws_client(hass)
    _files, _plans, p = _paths(hass)
    # the plan it names has to exist: config/set refuses a NEW broken
    # reference (HP-1470-02). The orphans still arrive after the save.
    await _seed_aged(hass, [p["kept_plan"]])
    assert (await _save(client, await _referenced_config(), 0))["success"]

    await _seed_aged(hass, list(p.values()))

    data = get_data(hass)
    assert data is not None and data.sweep is not None, "setup must publish the sweep"
    await data.sweep()
    await hass.async_block_till_done()

    await _assert_swept(hass, p)


async def test_sweep_and_a_config_write_do_not_race(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """Both take the same write lock, so an accepted config cannot lose a file.

    Without it the sweep could decide a file is unreferenced, a commit could
    start referencing it, and the file would go — leaving the accepted revision
    pointing at nothing.
    """
    import asyncio
    import os

    await _setup(hass)
    client = await hass_ws_client(hass)
    _files, plans, p = _paths(hass)
    # the plan it names has to exist: config/set refuses a NEW broken
    # reference (HP-1470-02). The orphans still arrive after the save.
    await _seed_aged(hass, [p["kept_plan"]])
    rev = (await _save(client, await _referenced_config(), 0))["result"]["rev"]

    # an aged, currently unreferenced plan that the commit below adopts
    newcomer = os.path.join(plans, "s5.newcomer.png")
    await _seed_aged(hass, [p["kept_file"], p["kept_plan"], newcomer])

    cfg2 = await _referenced_config()
    cfg2["spaces"][0]["plan_url"] = "/api/houseplan/content/plans/_/s5.newcomer.png"

    # Drive the sweep directly rather than through a reload: an entry reload has
    # an unload window in which any WS call legitimately answers `not_ready`, so
    # a save racing THAT proves nothing about the lock and fails at random.
    from custom_components.houseplan.store import get_data

    data = get_data(hass)
    assert data is not None and data.sweep is not None
    _swept, saved = await asyncio.gather(data.sweep(), _save(client, cfg2, rev))
    await hass.async_block_till_done()

    # assert the CONCRETE outcome: a save that came back `not_ready` would leave
    # the old config pointing at the old file and satisfy a vaguer check
    assert saved["success"], saved.get("error")
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]["config"]
    assert stored["spaces"][0]["plan_url"].endswith("s5.newcomer.png")
    assert await hass.async_add_executor_job(
        os.path.isfile, os.path.join(plans, "s5.newcomer.png")
    ), "the file the accepted config points at must exist"


async def test_files_cleanup_keeps_referenced_files(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """v1.46.5: the client may say what it no longer needs, never what may go.

    `files/cleanup` used to rmtree the folder it was handed. A partial migration
    leaves some urls pointing into that folder — the copy deliberately does not
    rewrite the ones it could not confirm — so those were live links to files
    being deleted. A wrong id from any client had the same effect on a device's
    manuals.
    """
    import os

    from custom_components.houseplan.const import FILES_DIR

    await _setup(hass)
    client = await hass_ws_client(hass)
    folder = os.path.join(hass.config.path(FILES_DIR), "m7")

    def _seed() -> None:
        os.makedirs(folder, exist_ok=True)
        for n in ("kept.pdf", "orphan.pdf"):
            with open(os.path.join(folder, n), "wb") as fh:
                fh.write(b"x")

    await hass.async_add_executor_job(_seed)

    cfg = await _cfg([{"id": "s7", "plan_url": None}])
    cfg["markers"] = [
        {"id": "other", "binding": "virtual",
         "pdfs": [{"name": "k", "url": "/api/houseplan/content/files/m7/kept.pdf"}]}
    ]
    assert (await _save(client, cfg, 0))["success"]

    await client.send_json_auto_id({"type": "houseplan/files/cleanup", "marker_id": "m7"})
    resp = await client.receive_json()
    assert resp["success"] and resp["result"] == {"ok": True, "removed": 1, "kept": 1}

    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(folder, "kept.pdf")), (
        "a file the configuration still references survives a cleanup of its folder"
    )
    assert not await hass.async_add_executor_job(os.path.isfile, os.path.join(folder, "orphan.pdf"))


async def test_detaching_a_plan_keeps_the_file(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1465-01, through the real save — where the earlier tests never looked.

    Every check for this lived in the pure collector with old and new config
    equal, i.e. the scheduled pass. The transition that matters is a save, and
    there the file was deleted the moment the reference was cleared.
    """
    import os

    from custom_components.houseplan.const import PLANS_DIR

    await _setup(hass)
    client = await hass_ws_client(hass)
    plans = hass.config.path(PLANS_DIR)

    url, name = await _upload(client, "d1", b"PLAN", ext="png")
    rev = (await _save(client, await _cfg([{"id": "d1", "plan_url": url}]), 0))["result"]["rev"]
    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, name))

    # detach: the space stays, its plan does not
    rev = (await _save(client, await _cfg([{"id": "d1", "plan_url": None}]), rev))["result"]["rev"]
    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, name)), (
        "the editor says the image stays on disk — it has to actually stay"
    )

    # a restart does not change its mind either
    entry = hass.config_entries.async_entries(DOMAIN)[0]
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, name))

    # Re-read the migrated floor, as a current client does after reload.
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    snapshot = (await client.receive_json())["result"]
    assert snapshot["coordinate_api"] == 1
    rev = snapshot["rev"]
    current = snapshot["config"]

    async def write(config, revision):
        await client.send_json_auto_id({"type": "houseplan/config/set", "config": config,
                                        "coordinate_api": 1, "expected_rev": revision})
        answer = await client.receive_json()
        assert answer["success"], answer
        return answer["result"]["rev"]

    # re-attach, then replace: THAT removes the one it replaced
    current["spaces"][0]["plan_url"] = url
    rev = await write(current, rev)
    url2, name2 = await _upload(client, "d1", b"NEWPLAN", ext="png")
    current["spaces"][0]["plan_url"] = url2
    rev = await write(current, rev)
    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, name2))
    assert not await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, name))

    # and deleting the space keeps its plan
    await write(await _cfg([]), rev)
    await hass.async_block_till_done()
    assert await hass.async_add_executor_job(os.path.isfile, os.path.join(plans, name2))


async def test_stored_plans_can_be_listed_and_deleted_on_request(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1466-01/-02: "we never delete" needs the files to be findable.

    A detached plan stays on disk. Without a way to see it, that is neither a
    recovery path nor a disk policy — it is just accumulation. Listing gives
    both: the user attaches it again, or deletes it on purpose, which is the
    only way a plan file is ever removed.
    """
    await _setup(hass)
    client = await hass_ws_client(hass)

    used_url, used = await _upload(client, "p1", b"USED", ext="png")
    _free_url, free = await _upload(client, "p2", b"FREE", ext="png")
    rev = (await _save(client, await _cfg([{"id": "p1", "plan_url": used_url}]), 0))["result"]["rev"]

    await client.send_json_auto_id({"type": "houseplan/plans/list"})
    # the HA test config dir is shared across the module: look at ours, not all
    plans = {p["name"]: p for p in (await client.receive_json())["result"]["plans"]}
    assert {used, free} <= set(plans)
    assert plans[used]["used_by"] and not plans[free]["used_by"]
    assert plans[used]["size"] == 4 and plans[free]["url"].endswith(free)

    # a plan a space still uses is refused — the config decides, not the client
    await client.send_json_auto_id({"type": "houseplan/plans/delete", "name": used})
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "in_use"

    # an unused one goes on request
    await client.send_json_auto_id({"type": "houseplan/plans/delete", "name": free})
    assert (await client.receive_json())["result"]["removed"] is True

    # detach the other, and now it is deletable — and listed as free until then
    await _save(client, await _cfg([{"id": "p1", "plan_url": None}]), rev)
    await client.send_json_auto_id({"type": "houseplan/plans/list"})
    plans = {p["name"]: p for p in (await client.receive_json())["result"]["plans"]}
    assert used in plans, "the detached plan is still there, ready to re-attach"
    assert not plans[used]["used_by"]
    assert free not in plans, "and the one we deleted is gone"

    # nothing outside the plans folder can be reached through the name
    await client.send_json_auto_id(
        {"type": "houseplan/plans/delete", "name": "../../configuration.yaml"}
    )
    bad = await client.receive_json()
    assert not bad["success"] and bad["error"]["code"] == "invalid_name"


async def test_config_set_refuses_a_plan_that_no_longer_exists(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1470-02: a stored internal plan url must name a file that exists.

    The card can pick a plan and delete it from the same dialog, and two clients
    can do the same in either order. The lock serialises them; it says nothing
    about whether the file survived, so the check has to be here.
    """
    await _setup(hass)
    client = await hass_ws_client(hass)

    url, name = await _upload(client, "x1", b"PLAN", ext="png")
    await client.send_json_auto_id({"type": "houseplan/plans/delete", "name": name})
    assert (await client.receive_json())["result"]["removed"] is True

    resp = await _save(client, await _cfg([{"id": "x1", "plan_url": url}]), 0)
    assert not resp["success"] and resp["error"]["code"] == "missing_plan"

    # an external or legacy url is the user's business, not ours to verify
    assert (await _save(client, await _cfg([{"id": "x1", "plan_url": "/local/mine.png"}]), 0))["success"]


async def test_uploads_are_bounded_by_a_store_quota(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch
) -> None:
    """HP-1470-01: nothing is deleted for being old, so growth stops at the door."""
    from custom_components.houseplan.core import file_uploads as wsapi

    from pathlib import Path

    from custom_components.houseplan.const import PLANS_DIR
    from custom_components.houseplan.plans import dir_usage

    await _setup(hass)
    client = await hass_ws_client(hass)
    # every test in this module shares one config directory, so the plans folder
    # is not empty here — budget two more from whatever is already stored
    stored, _b = await hass.async_add_executor_job(
        lambda: dir_usage(Path(hass.config.path(PLANS_DIR)))[::-1]
    )
    monkeypatch.setattr(wsapi, "MAX_PLANS_FILES", stored + 2)

    await _upload(client, "q1", b"one")
    await _upload(client, "q1", b"two")

    import base64

    await client.send_json_auto_id({
        "type": "houseplan/plan/set", "space_id": "q1", "ext": "png",
        "data": base64.b64encode(b"three").decode(),
    })
    resp = await client.receive_json()
    assert not resp["success"] and resp["error"]["code"] == "too_many_files"


async def test_parallel_uploads_cannot_slip_past_the_quota_together(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, monkeypatch
) -> None:
    """HP-1490-02: N uploads used to measure the store before any of them
    wrote, so all N passed a quota only one of them fits under. The
    check→write pair is one job under upload_lock now, so whatever the
    interleaving, at most ONE of two competing uploads can take the last slot.
    """
    import asyncio
    import base64

    from custom_components.houseplan.core import file_uploads as wsapi
    from custom_components.houseplan.const import PLANS_DIR
    from custom_components.houseplan.plans import dir_usage
    from pathlib import Path

    await _setup(hass)
    c1 = await hass_ws_client(hass)
    c2 = await hass_ws_client(hass)
    _bytes, stored = await hass.async_add_executor_job(
        dir_usage, Path(hass.config.path(PLANS_DIR))
    )
    monkeypatch.setattr(wsapi, "MAX_PLANS_FILES", stored + 1)  # room for ONE

    payload = base64.b64encode(b"PLAN").decode()

    async def upload(client, sid):
        await client.send_json_auto_id({
            "type": "houseplan/plan/set", "space_id": sid, "ext": "png", "data": payload,
        })
        return await client.receive_json()

    r1, r2 = await asyncio.gather(upload(c1, "pa"), upload(c2, "pb"))
    oks = [r for r in (r1, r2) if r["success"]]
    errs = [r for r in (r1, r2) if not r["success"]]
    assert len(oks) == 1, "exactly one takes the last slot"
    assert errs and errs[0]["error"]["code"] == "too_many_files"
    _bytes2, after = await hass.async_add_executor_job(
        dir_usage, Path(hass.config.path(PLANS_DIR))
    )
    assert after == stored + 1, "the store holds what the quota promised, not more"


async def test_layout_coordinates_are_bounded(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1500-03: any finite float used to pass, and one stored 1e100
    stretched every client's frame until the plan was invisible. Positions are
    normalised to the canvas; +-4 is generous slack for an icon dragged past an
    edge, not an envelope for absurdity."""
    await _setup(hass)
    client = await hass_ws_client(hass)

    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1, "device_id": "d1",
        "pos": {"s": "f1", "x": 1e100, "y": 0.5},
    })
    resp = await client.receive_json()
    assert not resp["success"], "an absurd coordinate is refused at the door"

    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1, "device_id": "d1",
        "pos": {"s": "f1", "x": -1.2, "y": 0.5},
    })
    resp = await client.receive_json()
    assert resp["success"], "a bit past the edge is a dragged icon, not an attack"


async def test_geometry_repair_is_explicit_previewable_and_undoable(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1500-01: an install that crashed in the v1.48 migration window has a
    square config and an old-coordinates layout, and NOTHING left to tell —
    both triggers went with the write that succeeded. No automation can fix
    that safely (a correct layout looks the same), so the repair is a person
    saying "this space, this old aspect": preview first, one-deep backup with
    the write, undo restores it."""
    await _setup(hass)
    client = await hass_ws_client(hass)

    # the stranded state: nothing in the layout says it is old
    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1,
        "layout": {"lamp": {"s": "wide", "x": 0.2, "y": 0.1},
                   "other": {"s": "elsewhere", "x": 0.9, "y": 0.9}},
    })
    assert (await client.receive_json())["success"]
    # Unknown/new service metadata must survive every layout writer. This is
    # the mutation guard against restoring geometry/repair's old allow-list
    # payload, which silently erased import/optimizer state (#50/R4, #87).
    from custom_components.houseplan.store import get_data

    runtime = get_data(hass)
    stored = await runtime.store.async_load()
    stored["future_metadata"] = {"must": "survive-repair"}
    await runtime.store.async_save(stored)

    # preview does not touch the store
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "wide", "aspect": 2.0, "dry_run": True,
    })
    dry = (await client.receive_json())["result"]
    assert dry["moved"] == 1 and dry["after"]["lamp"]["y"] == 0.3
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    assert (await client.receive_json())["result"]["layout"]["lamp"]["y"] == 0.1

    # the repair itself
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "wide", "aspect": 2.0,
    })
    res = (await client.receive_json())["result"]
    assert res["moved"] == 1
    repaired_store = await runtime.store.async_load()
    assert repaired_store["future_metadata"] == {"must": "survive-repair"}
    assert repaired_store["repair_backup"]["space"] == "wide"
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    lay = (await client.receive_json())["result"]["layout"]
    assert lay["lamp"] == {"s": "wide", "x": 0.2, "y": 0.3}
    assert lay["other"] == {"s": "elsewhere", "x": 0.9, "y": 0.9}, "another space untouched"

    # a routine drag must not eat the backup...
    await client.send_json_auto_id({
        "type": "houseplan/layout/update", "coordinate_api": 1, "device_id": "other",
        "pos": {"s": "elsewhere", "x": 0.5, "y": 0.5},
    })
    assert (await client.receive_json())["success"]

    # ...because undo is the safety net for repairing the WRONG space
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "wide", "aspect": 2.0, "undo": True,
    })
    res = (await client.receive_json())["result"]
    assert res["restored"] == 1
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    lay = (await client.receive_json())["result"]["layout"]
    assert lay["lamp"] == {"s": "wide", "x": 0.2, "y": 0.1}, "back to before the repair"
    assert lay["other"]["x"] == 0.5, "the drag after the repair survives the undo"

    # undo without a backup for that space is a clean error
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "nosuch", "aspect": 2.0, "undo": True,
    })
    bad = await client.receive_json()
    assert not bad["success"] and bad["error"]["code"] == "no_backup"


async def test_a_noop_repair_does_not_eat_the_backup(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator
) -> None:
    """HP-1501-02: a repair that matches nothing used to answer moved: 0 and
    replace the one-deep backup with an empty one — a typo after a wrong
    repair destroyed the only way back. Now it is an error, the revision does
    not move, and the previous repair is still undoable."""
    await _setup(hass)
    client = await hass_ws_client(hass)

    await client.send_json_auto_id({
        "type": "houseplan/layout/set", "coordinate_api": 1,
        "layout": {"lamp": {"s": "wide", "x": 0.2, "y": 0.1}},
    })
    assert (await client.receive_json())["success"]

    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "wide", "aspect": 2.0,
    })
    rev = (await client.receive_json())["result"]["rev"]

    # the typo: syntactically valid, matches nothing
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "wid", "aspect": 2.0,
    })
    bad = await client.receive_json()
    assert not bad["success"] and bad["error"]["code"] == "nothing_to_repair"

    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    got = (await client.receive_json())["result"]
    assert got["rev"] == rev, "a refused repair moves nothing, including the revision"

    # the wrong-space repair from before the typo is STILL undoable
    await client.send_json_auto_id({
        "type": "houseplan/geometry/repair", "space_id": "wide", "aspect": 2.0, "undo": True,
    })
    res = (await client.receive_json())["result"]
    assert res["restored"] == 1
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    lay = (await client.receive_json())["result"]["layout"]
    assert lay["lamp"] == {"s": "wide", "x": 0.2, "y": 0.1}


async def test_330_config_set_validators_run_in_the_executor(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """#330 AC1: CPU-цепочка валидаторов config/set исполняется вне event loop.

    Полный тайминг loop в юните хрупок; контракт AC1 держится на том, что вся
    дорогая работа (schema + junction limits) уходит из главного потока.
    Патч-обёртка записывает поток, в котором реально исполнился
    validate_junction_limits, — на event loop это был бы MainThread. Вердикты
    при этом не меняются: чистая запись принята, запись с новым нарушением
    отклонена тем же стабильным кодом из executor-пути.
    """
    import threading

    from custom_components.houseplan.core import plan_commands as hp_ws_module

    await _setup(hass)
    client = await hass_ws_client(hass)

    seen_threads: list[str] = []
    original_validate = hp_ws_module.validate_junction_limits

    def recording(*args, **kwargs):
        seen_threads.append(threading.current_thread().name)
        return original_validate(*args, **kwargs)

    hp_ws_module.validate_junction_limits = recording
    try:
        config = {
            "spaces": [_space("f1", "r1")],
            "markers": [],
            "settings": {},
        }
        await client.send_json_auto_id({
            "type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0,
        })
        result = await client.receive_json()
        assert result["success"], result
        assert seen_threads, "validate_junction_limits не был вызван вовсе"
        assert all(name != "MainThread" for name in seen_threads), (
            "цепочка валидаторов обязана исполняться в executor (#330 §4.1), "
            f"а исполнилась в: {seen_threads}"
        )

        # Вердикты не изменились: запись, добавляющая нарушение угла (шпиль
        # ~2°), отклоняется стабильным кодом из того же executor-пути.
        broken = copy.deepcopy(config)
        broken["spaces"][0]["rooms"].append({
            "id": "spike", "name": "spike",
            "poly": [[0.30, 0.70], [0.3167, 0.24], [0.36, 0.68]],
        })
        broken["spaces"][0]["walls"] = [
            {"key": "s0", "a": [0.30, 0.70], "b": [0.3167, 0.24], "cm": 15},
            {"key": "s1", "a": [0.3167, 0.24], "b": [0.36, 0.68], "cm": 15},
            {"key": "s2", "a": [0.36, 0.68], "b": [0.30, 0.70], "cm": 15},
        ]
        broken = normalize_graph_config(broken)
        await client.send_json_auto_id({
            "type": "houseplan/config/set", "coordinate_api": 1, "config": broken, "expected_rev": 1,
        })
        refused = await client.receive_json()
        assert not refused["success"]
        assert refused["error"]["code"] == "junction_limit_angle"
    finally:
        hp_ws_module.validate_junction_limits = original_validate


async def test_333_optimize_refuses_a_crafted_violation_and_keeps_the_plan(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """#333 AC1: optimize-payload с новым нарушением отклонён стабильным
    кодом, хранимые config и layout байт-неизменны."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    config = {"spaces": [_space("f1", "r1")], "markers": [], "settings": {}}
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]

    crafted = _add_current_room(stored["config"], "f1", {
        "id": "spike", "name": "spike",
        "poly": [[0.30, 0.70], [0.3167, 0.24], [0.36, 0.68]],
    }, 15)
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1,
        "config": crafted, "layout": {},
        "expected_config_rev": stored["rev"], "expected_layout_rev": 0,
    })
    refused = await client.receive_json()
    assert not refused["success"]
    assert refused["error"]["code"] == "junction_limit_angle"
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    after = (await client.receive_json())["result"]
    assert after["config"] == stored["config"]
    assert after["rev"] == stored["rev"]


async def test_333_optimize_inherits_stored_violations(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """#333 AC2: эхо-оптимизация плана, уже несущего нарушение, проходит —
    наследование по правилу работает и в optimize-пути."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    spike_space = {
        "id": "s", "title": "s", "view_box": [0, 0, 1, 1],
        "rooms": [{
            "id": "spike", "name": "spike",
            "poly": [[0.30, 0.70], [0.3167, 0.24], [0.36, 0.68]],
        }],
        "walls": [
            {"key": "s0", "a": [0.30, 0.70], "b": [0.3167, 0.24], "cm": 15},
            {"key": "s1", "a": [0.3167, 0.24], "b": [0.36, 0.68], "cm": 15},
            {"key": "s2", "a": [0.36, 0.68], "b": [0.30, 0.70], "cm": 15},
        ],
        "plan_url": None,
    }
    from custom_components.houseplan.store import get_data

    runtime = get_data(hass)
    await runtime.config_store.async_save({
        "config": {"spaces": [spike_space], "markers": [], "settings": {}},
        "rev": 1,
    })
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]
    echo = copy.deepcopy(stored["config"])
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1,
        "config": echo, "layout": {},
        "expected_config_rev": stored["rev"], "expected_layout_rev": 0,
    })
    result = await client.receive_json()
    assert result["success"], result


async def test_333_optimize_refreshes_the_junction_baseline_cache(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """#333 AC3: после успешного optimize следующий config/set берёт
    baseline из кэша и не судит previous заново."""
    from custom_components.houseplan.core import plan_commands as hp_ws_module

    await _setup(hass)
    client = await hass_ws_client(hass)
    config = {"spaces": [_space("f1", "r1")], "markers": [], "settings": {}}
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0,
    })
    assert (await client.receive_json())["success"]
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]

    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "coordinate_api": 1,
        "config": copy.deepcopy(stored["config"]), "layout": {},
        "expected_config_rev": stored["rev"], "expected_layout_rev": 0,
    })
    optimized = await client.receive_json()
    assert optimized["success"], optimized

    baseline_sides: list[str] = []
    original = hp_ws_module.validate_junction_limits

    def recording(config_arg, previous=None, **kwargs):
        if kwargs.get("baseline_counts") is None:
            baseline_sides.append("previous-re-judged")
        else:
            baseline_sides.append("cache")
        return original(config_arg, previous, **kwargs)

    hp_ws_module.validate_junction_limits = recording
    try:
        follow_up = copy.deepcopy(stored["config"])
        follow_up["spaces"][0]["rooms"][0]["name"] = "renamed"
        await client.send_json_auto_id({
            "type": "houseplan/config/set", "coordinate_api": 1, "config": follow_up,
            "expected_rev": optimized["result"]["config_rev"],
        })
        assert (await client.receive_json())["success"]
    finally:
        hp_ws_module.validate_junction_limits = original
    assert baseline_sides == ["cache"], (
        "config/set после optimize обязан взять baseline из кэша, "
        f"а вышло: {baseline_sides}"
    )


async def test_issue_780_old_client_deleting_a_bound_marker_still_saves(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """A client that does not know LED strips deletes the bound marker: the
    write stands, the strip keeps its geometry unbound, and the answer tells a
    new client to re-read. A duplicate or foreign link still rejects."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    space = _space("f1", "r1")
    space["led_strips"] = [{
        "id": "led-1", "points": [[0.1, 0.1], [0.6, 0.1], [0.6, 0.5]],
        "marker": "lamp", "active": False,
    }]
    config = {
        "spaces": [space, _space("f2", "r2")],
        "markers": [{"id": "lamp", "binding": "entity:light.kitchen"}],
        "settings": {},
    }
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0,
    })
    first = await client.receive_json()
    assert first["success"], first
    # The empty marker.space was adopted from the strip's space.
    assert first["result"]["led_strips"] == {"unbound": 0, "space_adopted": 1}

    config = await _accepted_config(client)
    old_client = copy.deepcopy(config)
    old_client["markers"] = []
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": old_client,
        "expected_rev": first["result"]["rev"],
    })
    second = await client.receive_json()
    assert second["success"], second
    assert second["result"]["led_strips"] == {"unbound": 1, "space_adopted": 0}

    await client.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await client.receive_json())["result"]
    strip = stored["config"]["spaces"][0]["led_strips"][0]
    assert strip == {
        "id": "led-1", "points": [[0.1, 0.1], [0.6, 0.1], [0.6, 0.5]],
        "marker": None, "active": True,
    }

    foreign = copy.deepcopy(config)
    foreign["markers"] = [{"id": "lamp", "binding": "entity:light.kitchen", "space": "f2"}]
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": foreign,
        "expected_rev": second["result"]["rev"],
    })
    rejected = await client.receive_json()
    assert not rejected["success"]
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    unchanged = (await client.receive_json())["result"]
    assert unchanged["rev"] == second["result"]["rev"], "a rejected write leaves the revision"


async def test_issue_780_old_writer_omitting_led_strips_keeps_the_shapes(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    """r1 H1: a previous frontend does not know the field and sends every space
    without it. The omission is not a deletion: the stored shapes survive, a
    link to a marker the same write deleted becomes unbound, and only an
    explicit list from a new client removes them. Judged by a fresh connection."""
    await _setup(hass)
    client = await hass_ws_client(hass)
    space = _space("f1", "r1")
    shapes = [
        {"id": "led-1", "points": [[0.1, 0.1], [0.6, 0.1], [0.6, 0.5]], "marker": "lamp", "active": False},
        {"id": "led-2", "points": [[0.2, 0.2], [0.5, 0.2]], "marker": None, "active": True},
    ]
    config = {
        "spaces": [{**space, "led_strips": copy.deepcopy(shapes)}, _space("f2", "r2")],
        "markers": [{"id": "lamp", "binding": "entity:light.kitchen", "space": "f1"}],
        "settings": {},
    }
    await client.send_json_auto_id({"type": "houseplan/config/set", "coordinate_api": 1, "config": config, "expected_rev": 0})
    first = await client.receive_json()
    assert first["success"], first

    # The old writer: the same plan, no `led_strips` key anywhere.
    config = await _accepted_config(client)
    old_writer = copy.deepcopy(config)
    for item in old_writer["spaces"]:
        item.pop("led_strips", None)
    old_writer["markers"][0]["name"] = "Kitchen strip"
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": old_writer, "expected_rev": first["result"]["rev"],
    })
    kept = await client.receive_json()
    assert kept["success"], kept
    assert "led_strips" not in kept["result"], "nothing to normalise: the shapes came back as stored"

    # The old writer deletes the bound marker: the save stands, the kept shape unbinds.
    deleting = copy.deepcopy(old_writer)
    deleting["markers"] = []
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": deleting, "expected_rev": kept["result"]["rev"],
    })
    unbound = await client.receive_json()
    assert unbound["success"], unbound
    assert unbound["result"]["led_strips"] == {"unbound": 1, "space_adopted": 0}

    fresh = await hass_ws_client(hass)
    await fresh.send_json_auto_id({"type": "houseplan/config/get"})
    stored = (await fresh.receive_json())["result"]
    assert stored["config"]["spaces"][0]["led_strips"] == [
        {**shapes[0], "marker": None, "active": True}, shapes[1],
    ]
    assert "led_strips" not in stored["config"]["spaces"][1]

    # A new client deletes every shape with an explicit empty list.
    explicit = copy.deepcopy(stored["config"])
    explicit["spaces"][0]["led_strips"] = []
    await client.send_json_auto_id({
        "type": "houseplan/config/set", "coordinate_api": 1, "config": explicit, "expected_rev": stored["rev"],
    })
    assert (await client.receive_json())["success"]
    reader = await hass_ws_client(hass)
    await reader.send_json_auto_id({"type": "houseplan/config/get"})
    emptied = (await reader.receive_json())["result"]
    assert emptied["config"]["spaces"][0].get("led_strips") == []
