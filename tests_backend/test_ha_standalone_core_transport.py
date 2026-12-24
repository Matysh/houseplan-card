"""Compare the finite test dispatcher with real authenticated HA WS/Stores.

This is separate from the positive no-HA subprocess journey: importing the
dispatcher here does not activate its subprocess-only HA import prohibition.
"""
import copy
import json

import pytest
from test_ha_structural_upload import _compact
from test_ha_structural_upload import _setup as setup_http
from test_ha_wall_node_delete import setup
from test_wall_node_attach import CASES as ATTACHES
from test_wall_node_attach import config as attach_config
from test_wall_node_attach import intent as attach_intent
from test_wall_node_delete import fixture as delete_fixture
from test_wall_node_delete import graph_intent
from test_wall_node_merge import CASES as MERGES
from test_wall_node_merge import config as merge_config
from test_ha_wall_node_merge import intent as merge_intent
from test_wall_node_move import current_intent
from test_wall_node_move import fixture as move_fixture

from custom_components.houseplan.core.command_ports import CommandError
from demo.standalone.core_process import CoreTestTransport


@pytest.fixture(autouse=True)
def _custom_integrations(enable_custom_integrations):
    yield


def local(before, path, layout=None):
    result = CoreTestTransport(before["config"], "a" * 64, before["integration_version"], path)
    result.config_rev = before["rev"]
    if layout is not None:
        result.layout = copy.deepcopy(layout["layout"])
        result.layout_rev = layout["rev"]
    return result


async def send(client, message):
    await client.send_json_auto_id(message)
    return await client.receive_json()


async def test_config_cas_and_paired_optimize_undo_match_real_ha(hass, hass_ws_client, tmp_path):
    _, client, before = await setup(hass, hass_ws_client)
    layout = (await send(client, {"type": "houseplan/layout/get"}))["result"]
    core = local(before, tmp_path, layout)
    candidate = copy.deepcopy(before["config"])
    candidate["spaces"][0]["title"] = "Standalone parity"
    message = {"type": "houseplan/config/set", "config": candidate, "expected_rev": before["rev"], "opening_features_api": 1, "coordinate_api": 1}
    actual = await send(client, message)
    assert actual["success"], actual
    expected = await core.request(message)
    reread = (await send(client, {"type": "houseplan/config/get"}))["result"]
    assert reread["config"] == expected["config"] and reread["rev"] == expected["rev"]
    assert (await send(client, message))["error"]["code"] == "conflict"
    with pytest.raises(ValueError) as error:
        await core.request(message)
    assert error.value.code == "conflict"

    changed = copy.deepcopy(reread["config"])
    changed["spaces"][0]["title"] = "Paired intent"
    optimize = {"type": "houseplan/plan/optimize", "config": changed, "layout": layout["layout"],
                "expected_config_rev": reread["rev"], "expected_layout_rev": layout["rev"], "opening_features_api": 1, "coordinate_api": 1}
    actual = await send(client, optimize)
    assert actual["success"], actual
    expected = await core.request(optimize)
    assert {key: actual["result"][key] for key in expected} == expected
    undo = {"type": "houseplan/plan/optimize_undo", "expected_config_rev": expected["config_rev"], "expected_layout_rev": expected["layout_rev"]}
    actual = await send(client, undo)
    assert actual["success"], actual
    expected = await core.request(undo)
    assert {key: actual["result"][key] for key in expected} == expected


@pytest.mark.parametrize("kind", ["move", "delete", "merge", "attach"])
async def test_all_declared_node_apis_match_actual_ha_routes(hass, hass_ws_client, tmp_path, kind):
    if kind == "delete":
        source = delete_fixture()
    elif kind == "merge":
        source = merge_config(MERGES[0])
    elif kind == "attach":
        source = attach_config(ATTACHES[0])
    else:
        source = move_fixture()
    _, client, before = await setup(hass, hass_ws_client, source=source)
    if kind == "delete":
        operation = graph_intent(before["config"], [5, 0])
    elif kind == "merge":
        operation = merge_intent(before["config"]["spaces"][0], MERGES[0])
    elif kind == "attach":
        operation = attach_intent(before["config"]["spaces"][0], ATTACHES[0])
    else:
        operation = current_intent(before["config"], {"point": [0, 0], "target": [1.25, 0],
                                                      "axis": "partition:h", "split_ids": {}})
    core = local(before, tmp_path)
    assert core.API[f"wall_node_{kind}_api"] == before[f"wall_node_{kind}_api"] == 1
    message = {"type": "houseplan/wall/node_delete" if kind == "delete" else "houseplan/wall/node_move",
               "space_id": "f", "intent": operation, "expected_rev": before["rev"]}
    actual = await send(client, message)
    assert actual["success"], actual
    expected = await core.request(message)
    assert actual["result"] == expected
    undo = {**message, "expected_rev": expected["rev"], "direction": "undo", "before_space": before["config"]["spaces"][0]}
    actual = await send(client, undo)
    assert actual["success"], actual
    assert actual["result"] == await core.request(undo)


async def test_structural_staging_controls_and_commit_match_actual_http_ws(hass, hass_client, hass_access_token, tmp_path):
    http, socket, pair = await setup_http(hass, hass_client, hass_access_token)
    before, layout = pair
    core = local(before, tmp_path, layout)
    candidate = copy.deepcopy(before["config"])
    candidate["spaces"][0]["title"] = "Structural parity"
    message = {"type": "houseplan/config/set", "expected_rev": before["rev"], "config": candidate, "opening_features_api": 1, "coordinate_api": 1}
    raw = json.dumps(message, separators=(",", ":")).encode()
    response = await http.post("/api/houseplan/structural/upload", data=raw, headers={"content-type": "application/json"})
    assert response.status == 200, await response.text()
    actual_stage = await response.json()
    expected_stage = await core.post("/api/houseplan/structural/upload", message)
    assert actual_stage["purpose"] == expected_stage["purpose"]
    assert actual_stage["sha256"] == expected_stage["sha256"]
    assert await socket.pair() == pair
    actual = await socket.send(_compact(message, actual_stage))
    assert actual["success"], actual
    expected = await core.request(_compact(message, expected_stage))
    reread = await socket.pair()
    assert reread[0]["config"] == expected["config"] and reread[0]["rev"] == expected["rev"]
    assert reread[1] == layout


async def test_noop_null_labels_repair_and_space_delete_match_real_ha(hass, hass_ws_client, tmp_path):
    source = {"spaces": [{"id": "f", "title": "Floor", "view_box": [0, 0, 1, 1],
        "rooms": [{"id": "room", "name": "Room", "poly": [[0, 0], [1, 0], [1, 1], [0, 1]]}],
        "led_strips": [{"id": "strip", "points": [[.1, .1], [.6, .1]], "marker": None, "active": True}]},
        {"id": "upper", "title": "Upper", "view_box": [0, 0, 1, 1], "rooms": []}], "markers": [], "settings": {}}
    _, client, before = await setup(hass, hass_ws_client, source=source)
    layout = (await send(client, {"type": "houseplan/layout/get"}))["result"]
    core = local(before, tmp_path, layout)

    async def both(message):
        if message["type"] in {"houseplan/config/set", "houseplan/layout/set", "houseplan/space/delete"}:
            message = {"coordinate_api": 1, **message}
        actual = await send(client, message)
        assert actual["success"], actual
        expected = await core.request(message)
        assert actual["result"] == expected
        return expected

    noop = {"type": "houseplan/config/set", "config": before["config"], "expected_rev": before["rev"], "opening_features_api": 1, "coordinate_api": 1}
    assert await both(noop) == {"ok": True, "rev": before["rev"]}
    lost = {"old": {"s": "gone", "x": .2, "y": .3}}
    positions = {"rl_room": {"s": "f", "x": .2, "y": .3}, **lost}
    saved = await both({"type": "houseplan/layout/set", "layout": positions, "expected_rev": layout["rev"]})
    repair = {"type": "houseplan/geometry/repair", "aspect": 2}
    dry = await both({**repair, "space_id": "gone", "dry_run": True})
    assert dry["before"] == lost and dry["moved"] == 1
    repaired = await both({**repair, "space_id": "gone", "expected_rev": saved["rev"]})
    restored = await both({**repair, "space_id": "gone", "undo": True, "expected_rev": repaired["rev"]})
    # The old square-canvas fractions must not be applied to a centimetre floor.
    for undo, code in ((False, "nothing_to_repair"), (True, "no_backup")):
        refused = {**repair, "space_id": "f", "undo": undo}
        assert (await send(client, refused))["error"]["code"] == code
        with pytest.raises(CommandError) as error:
            await core.request(refused)
        assert error.value.code == code
    old_writer = copy.deepcopy(before["config"])
    old_writer["spaces"][0].pop("led_strips")
    changed = await both({**noop, "config": old_writer, "expected_layout_rev": restored["rev"], "room_label_layout": {"rl_room": None}})
    assert changed["rev"] == before["rev"] and changed["layout_rev"] == restored["rev"] + 1
    reread = (await send(client, {"type": "houseplan/config/get"}))["result"]
    assert reread["config"]["spaces"][0]["led_strips"] == before["config"]["spaces"][0]["led_strips"]
    assert core.layout == lost  # only the label was removed; the unrepaired owner keeps its record
    deleted = await both({"type": "houseplan/space/delete", "space_id": "upper", "expected_config_rev": changed["rev"],
                          "expected_layout_rev": changed["layout_rev"], "remove_markers": False, "opening_features_api": 1, "coordinate_api": 1})
    assert [space["id"] for space in deleted["config"]["spaces"]] == ["f"]
    await both({"type": "houseplan/plan/optimize_undo", "expected_config_rev": deleted["config_rev"],
                "expected_layout_rev": deleted["layout_rev"]})


async def test_plan_catalog_delete_matches_real_ha_content_port(hass, hass_ws_client, tmp_path):
    from pathlib import Path

    from custom_components.houseplan.core.constants import PLANS_DIR

    _, client, before = await setup(hass, hass_ws_client)
    core = local(before, tmp_path)
    name = "f.preview.png"

    def seed_files():
        for root in (tmp_path, Path(hass.config.path(""))):
            folder = root / PLANS_DIR
            folder.mkdir(parents=True, exist_ok=True)
            (folder / name).write_bytes(b"synthetic plan bytes")

    await hass.async_add_executor_job(seed_files)
    command = {"type": "houseplan/plans/delete", "name": name}
    actual = await send(client, command)
    assert actual["success"]
    assert actual["result"] == await core.request(command) == {"ok": True, "removed": True}
    assert (await send(client, {"type": "houseplan/plans/list"}))["result"]["total"] == 0
    assert (await core.request({"type": "houseplan/plans/list"}))["total"] == 0


async def test_retired_derived_segments_in_ordinary_cached_client_write(hass, hass_ws_client, tmp_path):
    _, client, before = await setup(hass, hass_ws_client)
    initial_layout = (await send(client, {"type": "houseplan/layout/get"}))["result"]
    core = local(before, tmp_path, initial_layout)
    canonical = copy.deepcopy(before["config"])
    canonical["spaces"][0]["title"] = "Updated without a derived wall list"
    canonical["spaces"][0]["future_test_field"] = {"zero": 0, "disabled": False}
    old = copy.deepcopy(canonical)
    old["spaces"][0]["segments"] = [{"a": [0, 0], "b": [1, 0]}]
    stale_form = {"type": "houseplan/config/set", "config": old, "expected_rev": before["rev"],
                  "opening_features_api": 1, "coordinate_api": 1}
    current_form = {**stale_form, "config": canonical}
    expected = await core.request(current_form)
    result = await send(client, stale_form)
    assert result["success"], result
    reread = (await send(client, {"type": "houseplan/config/get"}))["result"]
    assert reread["config"] == expected["config"]
    assert reread["rev"] == expected["rev"]
    floor = reread["config"]["spaces"][0]
    assert "segments" not in floor
    assert floor["plan_graph"] == canonical["spaces"][0]["plan_graph"]
    assert floor["future_test_field"] == {"zero": 0, "disabled": False}
    # A cached request can differ from the accepted document only by this old
    # list. The successful no-op returns a revision, not a canonical body.
    noop = await send(client, {**stale_form, "expected_rev": reread["rev"]})
    assert noop["success"] and noop["result"] == {"ok": True, "rev": reread["rev"]}
    stale_form["config"]["spaces"][0]["title"] = "Must not replace the accepted pair"
    assert (await send(client, stale_form))["error"]["code"] == "conflict"
    assert (await send(client, {"type": "houseplan/config/get"}))["result"]["config"] == reread["config"]
    assert (await send(client, {"type": "houseplan/layout/get"}))["result"] == initial_layout
