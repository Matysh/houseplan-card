"""#1227: a real frontend copy crosses the real HA writer without new geometry rules."""
from __future__ import annotations

import copy
import json
import subprocess
from pathlib import Path

import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan.const import DOMAIN
from custom_components.houseplan.graph_write import normalize_graph_config
from custom_components.houseplan.room_appearance import normalize_room_appearance
from custom_components.houseplan.space_copy import (
    is_saved_space_copy,
    space_copy_candidate,
)
from custom_components.houseplan.store import async_save_layout_state, get_data
from custom_components.houseplan.validation import CONFIG_SCHEMA
from custom_components.houseplan.wall_segment_model import _wall_key

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(autouse=True)
def custom_integrations(enable_custom_integrations):
    yield


def source_fixture(kind="wall"):
    walls = [
        {"id": f"w{i}", "a": a, "b": b, "cm": 40, "owners": ["room"]}
        for i, (a, b) in enumerate((([0, 0], [1, 0]), ([1, 0], [1, 1]),
                                  ([1, 1], [0, 1]), ([0, 1], [0, 0])))
    ]
    space = {"id": "source", "title": "Source", "view_box": [0, 0, 3, 1], "cell_cm": 5,
             "rooms": [{"id": "room", "name": "Room", "poly": [[0, 0], [1, 0], [1, 1], [0, 1]],
                        "wall_ids": [wall["id"] for wall in walls]}],
             "wall_segments": walls,
             "walls": [{"key": _wall_key(wall["a"], wall["b"]), "a": wall["a"], "b": wall["b"], "cm": 40} for wall in walls],
             "partitions": [{"id": "partition", "a": [2, 0], "b": [3, 0], "cm": 40}],
             "openings": [{"id": "door", "type": "door", "x": .11 if kind == "wall" else 2.11,
                           "y": 0, "angle": 0, "length": .2,
                           "host": {"kind": kind, "id": "w0" if kind == "wall" else "partition", "t": .11}}]}
    return CONFIG_SCHEMA({"model_version": 10, "spaces": [space], "markers": [], "settings": {}})


def frontend_copy(config, seed="proof", source_id="source", **options):
    # Run the shipped TypeScript builder, not a Python facsimile of its result.
    code = """import {createSpaceCopyCandidate} from './test-build/space-copy.js';
    import {canonicalizeConfigWrite} from './test-build/coordinate-canonicalization.js';
    let text='';for await(const chunk of process.stdin)text+=chunk;
    const {config,seed,source_id,options}=JSON.parse(text);
    console.log(JSON.stringify(canonicalizeConfigWrite(createSpaceCopyCandidate(config,source_id,'Copy',seed,options).config)));"""
    result = subprocess.run(["node", "--input-type=module", "-e", code], cwd=ROOT,
                            input=json.dumps({"config": config, "seed": seed, "source_id": source_id, "options": options}),
                            capture_output=True, text=True, check=False)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


async def setup_source(hass, kind, model, *, many=False):
    entry = MockConfigEntry(domain=DOMAIN, title="House Plan", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    source = source_fixture(kind)
    if model == 0:
        source.pop("model_version", None)
        source["spaces"][0].pop("wall_segments", None)
        source["spaces"][0]["rooms"][0].pop("wall_ids", None)
        if kind == "wall":
            source["spaces"][0]["openings"][0].pop("host", None)
    if many:
        source["spaces"][0]["partitions"].extend(
            {"id": f"extra{i}", "a": [0, 2 + i / 50], "b": [1, 2 + i / 50], "cm": 40} for i in range(20)
        )
    if model == 11:
        source = CONFIG_SCHEMA(normalize_graph_config(source))
    # Emulate an already saved/readable legacy near-end record, exactly the
    # compatibility case: new placement is deliberately stricter.
    runtime = get_data(hass)
    await runtime.config_store.async_save({"rev": 7, "config": source})
    return source


async def write(client, config, rev, previous=None):
    message = {"type": "houseplan/config/set", "config": config, "expected_rev": rev}
    if previous is not None:
        # Match the ordinary frontend transport on the first graph write.
        code = """import {legacyGraphWriteChange} from './test-build/graph-write-change.js';
        let text='';for await(const chunk of process.stdin)text+=chunk;
        const {previous,config}=JSON.parse(text);
        console.log(JSON.stringify(legacyGraphWriteChange(previous,config,2) ?? null));"""
        result = subprocess.run(["node", "--input-type=module", "-e", code], cwd=ROOT,
                                input=json.dumps({"previous": previous, "config": config}),
                                capture_output=True, text=True, check=True)
        change = json.loads(result.stdout)
        if change is not None:
            message["graph_change"] = change
    await client.send_json_auto_id(message)
    answer = await client.receive_json()
    return answer


async def read(client):
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    result = await client.receive_json()
    assert result["success"], result
    return result["result"]


async def test_copy_with_static_devices_commits_positions_and_preserves_source(hass, hass_ws_client):
    source = normalize_room_appearance(await setup_source(hass, "wall", 11))
    source["markers"].append({"id": "original", "binding": "entity:switch.kitchen",
                              "space": "source", "tap_action": "toggle"})
    stored = {"original": {"x": .34, "y": .45, "s": "source"}}
    runtime = get_data(hass)
    await runtime.config_store.async_save({"rev": 7, "config": source})
    await async_save_layout_state(runtime, {}, stored, 3)
    client = await hass_ws_client(hass)
    config = frontend_copy(source, devices=[
        {"name": "Kitchen switch", "icon": "mdi:light-switch", "x": .34, "y": .45},
        {"name": "Auto sensor", "icon": "mdi:motion-sensor", "x": .7, "y": .8},
    ])
    copied = config["markers"][1:]
    positions = {copied[0]["id"]: {"x": .34, "y": .45, "s": "sproof"},
                 copied[1]["id"]: {"x": .7, "y": .8, "s": "sproof"}}
    message = {"type": "houseplan/config/set", "config": config, "expected_rev": 7,
               "expected_layout_rev": 2, "contact_layout": positions}
    await client.send_json_auto_id(message)
    refused = await client.receive_json()
    assert not refused["success"] and refused["error"]["code"] == "conflict"
    await client.send_json_auto_id({**message, "expected_layout_rev": 3})
    accepted = await client.receive_json()
    assert accepted["success"], accepted
    pair = accepted["result"]
    fresh_config = (await read(client))["config"]
    assert fresh_config["spaces"][0] == source["spaces"][0]
    assert fresh_config["markers"][0] == source["markers"][0]
    assert fresh_config["markers"][1:] == copied
    assert all(m["binding"] == "virtual" and m["tap_action"] == "none" and m["display"] == "static_icon" for m in copied)
    assert pair["layout"] == {**stored, **positions}
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    reopened = await client.receive_json()
    assert reopened["result"]["layout"] == pair["layout"]
    assert is_saved_space_copy(fresh_config, source, added_positions=positions, previous_layout=stored)
    assert not is_saved_space_copy(fresh_config, source, added_positions={}, previous_layout=stored)
    unsafe = copy.deepcopy(fresh_config)
    unsafe["markers"][1]["controls"] = ["switch.kitchen"]
    assert not is_saved_space_copy(unsafe, source, added_positions=positions, previous_layout=stored)
    incoming_old_layout = {**stored, copied[0]["id"]: {"x": 1, "y": 2, "s": "source"}}
    assert not is_saved_space_copy(fresh_config, source, added_positions=positions, previous_layout=incoming_old_layout)


async def test_1024_writer_guard_is_under_cas_and_preserves_extended_openings(hass, hass_ws_client):
    source = await setup_source(hass, "wall", 11)
    source["spaces"][0]["openings"][0]["opening_features"] = {
        "version": 1, "mechanism": "slide", "slide_direction": "end", "manual": "open"}
    await get_data(hass).config_store.async_save({"rev": 7, "config": source})
    client = await hass_ws_client(hass)
    initial = await read(client)
    assert initial["opening_features_api"] == 1
    renamed = copy.deepcopy(source)
    renamed["spaces"][0]["title"] = "Metadata only"
    assert (await write(client, renamed, 7))["success"]
    accepted = await read(client)
    for mutate in ("position", "strip", "delete", "floor"):
        candidate = copy.deepcopy(accepted["config"])
        opening = candidate["spaces"][0]["openings"][0]
        if mutate == "position":
            opening["opening_features"]["manual"] = "closed"
        elif mutate == "strip":
            opening.pop("opening_features")
        elif mutate == "delete":
            candidate["spaces"][0]["openings"] = []
        else:
            candidate["spaces"] = []
        answer = await write(client, candidate, accepted["rev"])
        assert not answer["success"]
        assert answer["error"]["code"] == "opening_features_client_outdated"
        assert (await read(client))["config"] == accepted["config"]
        assert (await read(client))["rev"] == accepted["rev"]
    changed = copy.deepcopy(accepted["config"])
    changed["spaces"][0]["openings"][0]["opening_features"]["manual"] = "closed"
    await client.send_json_auto_id({"type": "houseplan/config/set", "config": changed,
                                   "expected_rev": accepted["rev"], "opening_features_api": 1})
    assert (await client.receive_json())["success"]
    assert (await read(client))["config"]["spaces"][0]["openings"][0]["opening_features"]["manual"] == "closed"


async def test_1024_space_delete_requires_a_current_opening_writer(hass, hass_ws_client):
    source = await setup_source(hass, "wall", 11)
    source["spaces"][0]["openings"][0]["opening_features"] = {"version": 1, "mechanism": "slide"}
    await get_data(hass).config_store.async_save({"rev": 7, "config": source})
    client = await hass_ws_client(hass)
    before = await read(client)
    await client.send_json_auto_id({"type": "houseplan/layout/get"})
    layout = (await client.receive_json())["result"]
    request = {"type": "houseplan/space/delete", "space_id": source["spaces"][0]["id"],
               "expected_config_rev": before["rev"], "expected_layout_rev": layout["rev"]}
    for marker in (None, True, 3):
        await client.send_json_auto_id({**request, **({"opening_features_api": marker} if marker is not None else {})})
        answer = await client.receive_json()
        assert not answer["success"] and answer["error"]["code"] == "opening_features_client_outdated"
        assert (await read(client))["config"] == before["config"]
        assert (await read(client))["rev"] == before["rev"]
        await client.send_json_auto_id({"type": "houseplan/layout/get"})
        assert (await client.receive_json())["result"] == layout
    await client.send_json_auto_id({**request, "opening_features_api": 1})
    assert (await client.receive_json())["success"]
    assert (await read(client))["config"]["spaces"] == []


async def test_1669_window_sections_capability_persistence_and_v1_write_guard(hass, hass_ws_client):
    from tests_backend.test_opening_features import mixed_window

    await setup_source(hass, "wall", 11)
    client = await hass_ws_client(hass)
    initial = await read(client)
    assert (initial["opening_features_api"], initial["window_sections_api"]) == (1, 2)

    async def save(config, rev, writer, failure=None):
        await client.send_json_auto_id({"type": "houseplan/config/set", "config": config,
                                       "expected_rev": rev, "opening_features_api": writer})
        reply = await client.receive_json()
        if failure is not None:
            assert not reply["success"] and reply["error"]["code"] == failure, reply
        else:
            assert reply["success"], reply
        return reply

    changed = copy.deepcopy(initial["config"])
    mixed = mixed_window()["opening_features"]
    changed["spaces"][0]["openings"][0].update(type="window", opening_features=mixed)
    await save(changed, initial["rev"], 1, "opening_features_client_outdated")
    assert await read(client) == initial
    await save(changed, initial["rev"], 2)
    saved = await read(client)
    assert saved["rev"] == initial["rev"] + 1
    assert saved["config"]["spaces"][0]["openings"][0]["opening_features"] == mixed
    assert (await get_data(hass).config_store.async_load())["config"]["spaces"][0]["openings"][0]["opening_features"] == mixed

    renamed = copy.deepcopy(saved["config"])
    renamed["spaces"][0]["title"] = "Unrelated change in old client"
    await save(renamed, saved["rev"], 1)
    saved = await read(client)
    assert saved["config"]["spaces"][0]["openings"][0]["opening_features"] == mixed

    impossible = copy.deepcopy(saved["config"])
    impossible["spaces"][0]["cell_cm"] = 2
    await save(impossible, saved["rev"], 1, "opening_features_client_outdated")
    refused = await save(impossible, saved["rev"], 2, "invalid_format")
    assert "sections do not fit" in refused["error"]["message"]
    assert await read(client) == saved

    reordered = copy.deepcopy(saved["config"])
    reordered["spaces"][0]["openings"][0]["opening_features"]["leaves"].reverse()
    await save(reordered, saved["rev"], 1, "opening_features_client_outdated")
    await save(reordered, saved["rev"] - 1, 2, "conflict")
    await save(reordered, saved["rev"], 2)
    reopened = await read(client)
    assert reopened["config"]["spaces"][0]["openings"][0]["opening_features"]["leaves"] == mixed["leaves"][::-1]


async def test_1669_graph_write_reverses_v2_sections_and_cannot_forge_the_inverse(hass, hass_ws_client):
    from test_wall_node_move import current_intent, raw_fixture

    from tests_backend.test_opening_features import mixed_window

    await setup_source(hass, "wall", 11)
    raw = raw_fixture()
    opening = raw["spaces"][0]["openings"][0]
    opening.pop("flip_h")
    mixed = mixed_window()
    opening.update(type="window", length=mixed["length"], opening_features=mixed["opening_features"])
    config = normalize_room_appearance(CONFIG_SCHEMA(normalize_graph_config(raw)))
    await get_data(hass).config_store.async_save({"rev": 12, "config": config})
    client = await hass_ws_client(hass)
    before = await read(client)
    original = copy.deepcopy(before["config"]["spaces"][0])
    command = {"type": "houseplan/wall/node_move", "space_id": "f", "expected_rev": before["rev"],
               "intent": current_intent(config, {"point": [0, 0], "target": [-0.25, 0],
                                                   "axis": "partition:h", "split_ids": {}})}
    await client.send_json_auto_id(command)
    reply = await client.receive_json()
    assert reply["success"], reply
    after = await read(client)
    result = after["config"]["spaces"][0]["openings"][0]
    assert result["length"] == opening["length"] and result["angle"] > 75
    expected = copy.deepcopy(mixed["opening_features"])
    expected["side"] = "positive"
    expected["leaves"].reverse()
    expected["leaves"][0]["hinge"] = expected["leaves"][2]["hinge"] = "end"
    assert result["opening_features"] == expected

    forged = copy.deepcopy(original)
    forged["openings"][0]["opening_features"]["leaves"][0]["width_cm"] = 65
    inverse = {**command, "expected_rev": after["rev"], "direction": "undo"}
    await client.send_json_auto_id({**inverse, "before_space": forged})
    rejection = await client.receive_json()
    assert not rejection["success"], rejection
    assert await read(client) == after
    await client.send_json_auto_id({**inverse, "before_space": original})
    restored = await client.receive_json()
    assert restored["success"], restored
    assert (await read(client))["config"]["spaces"][0] == original


@pytest.mark.parametrize("version", [1, 2])
async def test_1024_frontend_copy_matches_server_and_clears_nested_disabled_bindings(hass, hass_ws_client, version):
    # The ordinary frontend copy starts from config/get's materialized appearance.
    source = normalize_room_appearance(await setup_source(hass, "wall", 11))
    accent = {"c": "#e08030", "a": .35}
    source["spaces"][0].setdefault("settings", {})["opening_accent_3d"] = accent
    opening = source["spaces"][0]["openings"][0]
    opening["type"] = "window"
    opening["opening_features"] = {"version": 1, "side": "positive", "leaves": [
        {"id": "first", "hinge": "start", "contact": "binary_sensor.shared", "manual": "closed",
         "shade": {"enabled": False, "contact": "cover.shade", "manual": "closed", "invert": True}},
        {"id": "upper", "hinge": "top", "contact": "binary_sensor.shared", "manual": "open"},
    ]}
    if version == 2:
        opening["opening_features"]["version"] = 2
        opening["opening_features"]["leaves"][0].update(door=True, opaque=True, width_cm=65.5)
        opening["opening_features"]["leaves"][1].update(hinge="fixed")
    before = copy.deepcopy(source)
    candidate = frontend_copy(source, seed="features")
    assert source == before
    assert candidate == CONFIG_SCHEMA(space_copy_candidate(source, "source", "Copy", "features"))
    assert is_saved_space_copy(candidate, source)
    assert candidate["spaces"][1]["settings"]["opening_accent_3d"] == accent
    leaves = candidate["spaces"][1]["openings"][0]["opening_features"]["leaves"]
    assert [leaf["id"] for leaf in leaves] == ["first", "upper"]
    assert all("contact" not in leaf for leaf in leaves)
    assert leaves[0]["shade"] == {"enabled": False, "manual": "closed", "invert": True}
    if version == 2:
        assert leaves[0]["door"] and leaves[0]["opaque"] and leaves[0]["width_cm"] == 65.5
        assert leaves[1]["hinge"] == "fixed"


@pytest.mark.parametrize("kind", ["wall", "partition"])
@pytest.mark.parametrize("model", [0, 10, 11])
@pytest.mark.parametrize("stale_marker", [False, True])
async def test_copy_preserves_near_end_geometry_then_regular_writes_remain_strict(hass, hass_ws_client, kind, model, stale_marker):
    source = await setup_source(hass, kind, model)
    if stale_marker:
        source["spaces"][0]["rooms"][0]["area"] = "garage"
        source["markers"] = [{"id": "sensor", "binding": "device:ble", "space": "gone", "area": "garage"}]
        await get_data(hass).config_store.async_save({"rev": 7, "config": source})
    client = await hass_ws_client(hass)
    candidate = frontend_copy(source)
    reply = await write(client, candidate, 7, previous=source)
    assert reply["success"], reply
    saved = await read(client)
    if stale_marker:
        assert saved["config"]["markers"][0]["space"] == "source"
        assert source["markers"][0]["space"] == "gone"  # proof cannot mutate its stored predecessor
    copied = saved["config"]["spaces"][1]
    opening = copied["openings"][0]
    assert opening["length"] == .2
    assert opening["host"]["t"] == .11
    assert copied["rooms"] == []
    assert saved["config"]["spaces"][0]["openings"][0]["x"] == source["spaces"][0]["openings"][0]["x"]
    # An unrelated subsequent save inherits the accepted copy after reload.
    renamed = copy.deepcopy(saved["config"])
    renamed["spaces"][1]["title"] = "Renamed"
    reply = await write(client, renamed, saved["rev"])
    assert reply["success"], reply
    saved = await read(client)
    edited = copy.deepcopy(saved["config"])
    edited["spaces"][1]["openings"][0]["length"] += .001
    rejected = await write(client, edited, saved["rev"])
    assert not rejected["success"]
    assert rejected["error"]["code"] == "invalid_partition_opening_jamb_margin"
    assert (await read(client)) == saved


@pytest.mark.parametrize("mutation", ["copied_length", "source", "settings", "extra_space", "marker"])
async def test_forged_copy_cannot_inherit_saved_geometry(hass, hass_ws_client, mutation):
    source = await setup_source(hass, "wall", 11)
    source["spaces"][0]["rooms"][0]["area"] = "garage"
    source["markers"] = [{"id": "sensor", "binding": "device:ble", "space": "gone", "area": "garage"}]
    await get_data(hass).config_store.async_save({"rev": 7, "config": source})
    client = await hass_ws_client(hass)
    candidate = frontend_copy(source)
    if mutation == "copied_length":
        candidate["spaces"][1]["openings"][0]["length"] += .001
    elif mutation == "source":
        candidate["spaces"][0]["title"] = "Changed source"
    elif mutation == "settings":
        candidate["settings"]["show_lqi"] = False
    elif mutation == "marker":
        candidate["markers"][0]["name"] = "Unrelated metadata change"
    else:
        candidate["spaces"].append({"id": "extra", "title": "Extra", "view_box": [0, 0, 1, 1],
                                    "rooms": [], "wall_segments": [], "partitions": [],
                                    "plan_graph": {"version": 1, "nodes": [], "edges": [], "rooms": [], "dependencies": []}})
    before = await read(client)
    rejected = await write(client, candidate, before["rev"])
    assert not rejected["success"], rejected
    assert (await read(client)) == before


async def test_stale_copy_revision_is_rejected(hass, hass_ws_client):
    source = await setup_source(hass, "wall", 11)
    client = await hass_ws_client(hass)
    rejected = await write(client, frontend_copy(source), 6)
    assert not rejected["success"]
    assert rejected["error"]["code"] == "conflict"
    assert (await read(client))["rev"] == 7

async def test_copy_large_graph_and_copy_again(hass, hass_ws_client):
    source = await setup_source(hass, 'wall', 11, many=True)
    client = await hass_ws_client(hass)
    reply = await write(client, frontend_copy(source), 7)
    assert reply['success'], reply
    saved = await read(client)
    # Canonical ID ordering must hold after the serial crosses base36 9/z.
    graph = saved['config']['spaces'][1]['plan_graph']
    assert [n['id'] for n in graph['nodes']] == sorted(n['id'] for n in graph['nodes'])
    assert len(graph['nodes']) > 36
    reply = await write(client, frontend_copy(saved['config'], seed='again', source_id='sproof'), saved['rev'])
    assert reply['success'], reply
    assert len((await read(client))['config']['spaces']) == 3

@pytest.mark.parametrize('furniture,decor', [(False,False), (True,False), (False,True), (True,True)])
async def test_copy_category_selection_is_proved_without_losing_geometry(hass,hass_ws_client,furniture,decor):
    source = await setup_source(hass,'wall',11)
    source['spaces'][0]['decor'] = [
        {'id':'sofa','kind':'furniture','symbol':'sofa','x':.2,'y':.3,'w':.18,'h':.075},
        {'id':'text','kind':'text','x':.5,'y':.5,'text':'Label'},
    ]
    source=CONFIG_SCHEMA(source)
    await get_data(hass).config_store.async_save({'rev':7,'config':source})
    client=await hass_ws_client(hass)
    reply=await write(client,frontend_copy(source,furniture=furniture,decor=decor),7)
    assert reply['success'],reply
    saved=await read(client)
    assert [item['kind'] for item in saved['config']['spaces'][1].get('decor',[])] == (
        (['furniture'] if furniture else []) + (['text'] if decor else []))
    assert saved['config']['spaces'][1]['openings'][0]['length']==.2


async def test_a_lamp_is_copied_without_its_device(hass, hass_ws_client):
    """#1803: the copy has the lamp in its place, but the device stays with the original."""
    source = await setup_source(hass, "wall", 11)
    source["markers"] = [{"id": "lamp-marker", "binding": "entity:light.lamp", "space": "source"}]
    source["spaces"][0]["decor"] = [
        {"id": "lamp", "kind": "furniture", "symbol": "lamp", "x": .2, "y": .3, "w": .1, "h": .1,
         "elevation_auto": True, "light": {"marker": "lamp-marker", "active": True}},
    ]
    source = CONFIG_SCHEMA(source)
    await get_data(hass).config_store.async_save({"rev": 7, "config": source})
    client = await hass_ws_client(hass)
    reply = await write(client, frontend_copy(source, furniture=True), 7)
    assert reply["success"], reply
    original, copied = (space["decor"][0] for space in (await read(client))["config"]["spaces"])
    assert original["light"] == {"marker": "lamp-marker", "active": True}
    assert "light" not in copied and copied["elevation_auto"] is True
    assert copied["id"] != "lamp" and (copied["x"], copied["y"]) == (original["x"], original["y"])


@pytest.mark.parametrize("model", [10, 11])
async def test_ordinary_space_creation_survives_an_uncopyable_source(hass, hass_ws_client, model):
    source = await setup_source(hass, "wall", 10)
    source["spaces"][0]["partitions"].extend(
        {"id": f"extra{i}", "a": [0, 2 + i / 50], "b": [1, 2 + i / 50], "cm": 40}
        for i in range(1996)
    )
    if model == 11:
        source = CONFIG_SCHEMA(normalize_graph_config(source))
    # This saved space is valid, but its 2001 combined carriers cannot all
    # become partitions in a copy (limit 2000). New empty spaces still work.
    assert len(source["spaces"][0]["partitions"]) == 1997
    await get_data(hass).config_store.async_save({"rev": 7, "config": source})
    client = await hass_ws_client(hass)
    candidate = copy.deepcopy(source)
    empty = {"id": "snew", "title": "New space", "view_box": [0, 0, 1, 1],
             "rooms": [], "wall_segments": []}
    if model == 11:
        empty["plan_graph"] = {"version": 1, "nodes": [], "edges": [], "rooms": [], "dependencies": []}
    candidate["spaces"].append(empty)
    # A failed optional proof must fall back to ordinary validation, including
    # when a legacy copy would fail schema rather than graph resource limits.
    assert not is_saved_space_copy(candidate, source)
    reply = await write(client, candidate, 7)
    assert reply["success"], reply
    saved = await read(client)
    assert saved["rev"] == 8
    assert saved["config"]["spaces"][1]["id"] == "snew"
    assert len(saved["config"]["spaces"][0]["partitions"]) == 1997


def test_swing_door_position_round_trips_through_portable_copy_and_old_writer_shape():
    source = source_fixture()
    door = source["spaces"][0]["openings"][0]
    door.update(swing_position="negative", lock="lock.hall", contact="binary_sensor.hall")
    source = CONFIG_SCHEMA(source)
    from_browser = frontend_copy(source, "swingplacement")
    from_server = space_copy_candidate(source, "source", "Copy", "swingplacement")
    assert from_browser == from_server
    assert is_saved_space_copy(normalize_room_appearance(CONFIG_SCHEMA(from_browser)), source)
    copied = CONFIG_SCHEMA(from_browser)["spaces"][1]["openings"][0]
    assert copied["swing_position"] == "negative"
    assert "contact" not in copied and "lock" not in copied
    edited = copy.deepcopy(source)
    edited["spaces"][0]["openings"][0]["type"] = "window"
    assert "swing_position" not in CONFIG_SCHEMA(edited)["spaces"][0]["openings"][0]


async def test_2161_failed_migration_can_be_retried_and_preserves_a_downloadable_before_image(
    hass, hass_ws_client, monkeypatch,
):
    from custom_components.houseplan import plan_graph_source
    from custom_components.houseplan.core.finish_appearance import (
        FINISH_APPEARANCE_BACKUP,
    )
    from custom_components.houseplan.store import (
        async_migrate_finish_appearance,
        async_resolve_pending_pair,
    )

    source = await setup_source(hass, "wall", 11)
    space = source["spaces"][0]
    tint = {"c": "#776655", "a": .35}
    space.setdefault("settings", {}).update(
        opening_accent_3d=tint, transparent_walls_3d=True, wall_fill={"c": "#ffffff", "a": .45},
    )
    runtime = get_data(hass)
    await runtime.config_store.async_save({"rev": 7, "config": source})
    await async_save_layout_state(runtime, {}, {}, 3)

    async def disk_full(*_args):
        raise OSError("no space left")

    with monkeypatch.context() as patch:
        patch.setattr(plan_graph_source, "save_source", disk_full)
        async with runtime.write_lock:
            previous = await async_resolve_pending_pair(runtime)
            failed = await async_migrate_finish_appearance(runtime, previous)
        assert failed == previous
    old_api = await hass_ws_client(hass)
    await old_api.send_json_auto_id({"type": "houseplan/config/get"})
    before = (await old_api.receive_json())["result"]
    assert before["finish_appearance_recovery"] is True
    assert before["config"]["spaces"][0]["settings"]["opening_accent_3d"] == tint
    await old_api.send_json_auto_id({"type": "houseplan/config/set", "config": before["config"],
                                     "expected_rev": before["rev"], "surface_finish_api": 2})
    rejected = await old_api.receive_json()
    assert rejected["error"]["code"] == "finish_appearance_recovery"

    save_config = runtime.config_store.async_save

    async def fail_new_config(data):
        if data.get("config", {}).get("spaces", [{}])[0].get("finish_appearance_version"):
            await disk_full()
        return await save_config(data)

    with monkeypatch.context() as patch:
        patch.setattr(runtime.config_store, "async_save", fail_new_config)
        async with runtime.write_lock:
            failed = await async_migrate_finish_appearance(runtime, previous)
        assert failed == previous
        assert await runtime.config_store.async_load() == previous.config_data
        assert await runtime.store.async_load() == previous.layout_data

    async with runtime.write_lock:
        migrated = await async_migrate_finish_appearance(runtime, previous)
        assert await async_migrate_finish_appearance(runtime, migrated) == migrated
    assert migrated.config_data["rev"] == 8
    original = await plan_graph_source.load_source(hass, migrated.layout_data[FINISH_APPEARANCE_BACKUP])
    assert original["config"] == previous.config_data["config"]
    await old_api.send_json_auto_id({"type": "houseplan/config/get"})
    result = (await old_api.receive_json())["result"]
    assert result["surface_finish_api"] == 2
    assert result["config"]["spaces"][0]["settings"]["wall_transparency_3d"] == 55
    assert result["config"]["spaces"][0]["openings"][0]["legacy_tint_3d"] == tint

async def test_2161_glazing_a_saved_painted_door_keeps_the_current_write_api(hass, hass_ws_client):
    source = await setup_source(hass, "wall", 11)
    door = source["spaces"][0]["openings"][0]
    door["finish"] = {"leaf_a": {"material": "paint", "color": "#334455"}}
    await get_data(hass).config_store.async_save({"rev": 7, "config": source})
    client = await hass_ws_client(hass)
    before = await read(client)
    assert before["surface_finish_api"] == 2
    assert "finish_appearance_version" not in before["config"]["spaces"][0]
    candidate = copy.deepcopy(before["config"])
    candidate["spaces"][0]["openings"][0]["light_transparent"] = True
    message = {"type": "houseplan/config/set", "config": candidate, "expected_rev": before["rev"]}
    await client.send_json_auto_id({**message, "surface_finish_api": 1})
    outdated = await client.receive_json()
    assert outdated["error"]["code"] == "surface_finish_client_outdated", outdated
    assert (await read(client))["rev"] == before["rev"]
    await client.send_json_auto_id({**message, "surface_finish_api": 2})
    accepted = await client.receive_json()
    assert accepted["success"], accepted
    reopened = await read(client)
    assert reopened["surface_finish_api"] == 2 and "finish_appearance_recovery" not in reopened
    stored = reopened["config"]["spaces"][0]
    assert stored["finish_appearance_version"] == 1
    assert stored["openings"][0]["finish"] == door["finish"]
    assert stored["openings"][0]["light_transparent"] is True
    assert "legacy_leaf_edge_3d" not in stored["openings"][0]
    reopened["config"]["spaces"][0]["openings"][0].pop("light_transparent")
    await client.send_json_auto_id({**message, "config": reopened["config"], "expected_rev": reopened["rev"],
                                    "surface_finish_api": 2})
    reverted = await client.receive_json()
    assert reverted["success"], reverted
    assert (await read(client))["surface_finish_api"] == 2
