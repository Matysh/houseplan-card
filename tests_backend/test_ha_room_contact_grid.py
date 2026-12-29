"""#1061: independently generated Align candidates reach the real HA writers."""
import copy
import json
from pathlib import Path

import pytest
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry
from pytest_homeassistant_custom_component.typing import WebSocketGenerator

from custom_components.houseplan.const import DOMAIN
from custom_components.houseplan.core.historical.scale_migration import normalize_pair
from custom_components.houseplan.core.lighting_settings import materialize_plan_lighting
from custom_components.houseplan.store import get_data


@pytest.fixture(autouse=True)
def _custom_components(enable_custom_integrations):
    yield


CASES = json.loads((Path(__file__).parents[1] / "test" / "fixtures"
                    / "1061-align-carrier.json").read_text(encoding="utf-8"))
ROOM_CASES = json.loads((Path(__file__).parents[1] / "test" / "fixtures"
                         / "1061-room-candidates.json").read_text(encoding="utf-8"))


async def _setup(hass: HomeAssistant):
    entry = MockConfigEntry(domain=DOMAIN, title="House Plan", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_data(hass)
    assert runtime is not None
    return entry, runtime


@pytest.mark.parametrize("case", ROOM_CASES, ids=["first-face", "second-face", "sequential-faces", "on-grid-control"])
async def test_issue_1061_runtime_room_candidates_are_server_accepted(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, case: dict,
) -> None:
    entry, runtime = await _setup(hass)
    await runtime.config_store.async_save({"config": materialize_plan_lighting(case["source"]), "rev": 7})
    original_layout = {"unrelated": {"s": "remote", "x": 0.875, "y": 0.5}}
    await runtime.store.async_save({"layout": original_layout, "rev": 4})
    client = await hass_ws_client(hass)
    old_room = case["source"]["spaces"][0]["rooms"][0]
    for index, captured in enumerate(case["candidates"]):
        candidate = materialize_plan_lighting(captured)
        await client.send_json_auto_id({
            "type": "houseplan/config/set", "config": candidate, "expected_rev": 7 + index,
        })
        accepted = await client.receive_json()
        assert accepted["success"], accepted
        stored = await runtime.config_store.async_load()
        assert stored["rev"] == 8 + index
        space = stored["config"]["spaces"][0]
        assert space["rooms"][0]["poly"] == old_room["poly"]
        assert space["rooms"][0]["wall_ids"] == old_room["wall_ids"]
        assert space["rooms"][0]["future_room"] == old_room["future_room"]
        assert space["openings"] == case["source"]["spaces"][0]["openings"]
        assert stored["config"]["spaces"][1] == candidate["spaces"][1]
        assert stored["config"]["markers"] == candidate["markers"]
        assert len(space["rooms"]) == index + 2
        for field in ("partitions", "wall_segments", "walls"):
            assert space.get(field) == candidate["spaces"][0].get(field)
        assert (await runtime.store.async_load())["layout"] == original_layout
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    reloaded = get_data(hass)
    assert reloaded is not None
    current = await reloaded.config_store.async_load()
    layout = await reloaded.store.async_load()
    assert current == {"config": normalize_pair(stored["config"], original_layout)[0],
                       "rev": stored["rev"] + 1}
    assert layout["rev"] == 5
    assert layout["layout"] == {"unrelated": {"s": "remote", "x": 4.375, "y": 2.5}}
    # Knowing the new revision alone does not let a legacy editor overwrite it.
    stale = await hass_ws_client(hass)
    await stale.send_json_auto_id({
        "type": "houseplan/config/set", "config": candidate, "expected_rev": current["rev"],
    })
    refused = await stale.receive_json()
    assert not refused["success"] and "coordinate_api" in refused["error"]["message"]
    assert await reloaded.config_store.async_load() == current
    assert await reloaded.store.async_load() == layout


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["name"])
@pytest.mark.parametrize("current", [False, True], ids=["legacy", "centimetres"])
async def test_issue_1061_align_real_writer_and_reload(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, case: dict, current: bool,
) -> None:
    entry, runtime = await _setup(hass)
    if current:
        # Already migrated clients submit model11, without a first-write patch.
        case = copy.deepcopy(case)
        case["source"], case["layout"] = normalize_pair(case["source"], case["layout"])
        case["candidate"], case["candidateLayout"] = normalize_pair(case["candidate"], case["candidateLayout"])
    await runtime.config_store.async_save({"config": materialize_plan_lighting(case["source"]), "rev": 7})
    await runtime.store.async_save({"layout": copy.deepcopy(case["layout"]), "rev": 4})
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "config": materialize_plan_lighting(case["candidate"]),
        "layout": case["candidateLayout"], "expected_config_rev": 7, "expected_layout_rev": 4,
        **({"coordinate_api": 1} if current else {"graph_change": case["graph_change"]}),
    })
    response = await client.receive_json()
    assert response["success"], response
    assert response["result"]["config_rev"] == 8
    assert response["result"]["layout_rev"] == 5
    config = await runtime.config_store.async_load()
    layout = await runtime.store.async_load()
    assert config["config"]["spaces"][0]["partitions"] == case["candidate"]["spaces"][0]["partitions"]
    assert config["config"]["spaces"][0]["openings"] == case["candidate"]["spaces"][0]["openings"]
    assert layout["layout"] == case["candidateLayout"]
    assert "optimize_pending" not in layout
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    reloaded = get_data(hass)
    assert reloaded is not None
    if not current:
        # The migration advances both revisions. Undo from the previous
        # coordinate system must not put a legacy graph back in the new pair.
        migrated = await reloaded.config_store.async_load()
        positions = await reloaded.store.async_load()
        assert (migrated["rev"], positions["rev"]) == (9, 6)
        assert (migrated["config"], positions["layout"]) == normalize_pair(config["config"], layout["layout"])
        stale = await hass_ws_client(hass)
        await stale.send_json_auto_id({
            "type": "houseplan/plan/optimize_undo", "expected_config_rev": 9, "expected_layout_rev": 6,
        })
        refused = await stale.receive_json()
        assert not refused["success"] and refused["error"]["code"] == "no_backup"
        assert await reloaded.config_store.async_load() == migrated
        assert await reloaded.store.async_load() == positions
        return
    assert await reloaded.config_store.async_load() == config
    assert await reloaded.store.async_load() == layout

    # One-deep Optimize Undo is the existing paired transaction, not a new lane.
    restored_client = await hass_ws_client(hass)
    await restored_client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo", "expected_config_rev": 8, "expected_layout_rev": 5,
    })
    undone = await restored_client.receive_json()
    assert undone["success"], undone
    restored_config = await reloaded.config_store.async_load()
    baseline = case["source"]
    assert restored_config["config"]["spaces"][0]["partitions"] == baseline["spaces"][0]["partitions"]
    assert restored_config["config"]["spaces"][0]["openings"] == baseline["spaces"][0]["openings"]
    assert restored_config["config"]["spaces"][0]["plan_graph"] == baseline["spaces"][0]["plan_graph"]
    assert restored_config["rev"] == 9
    assert (await reloaded.store.async_load())["rev"] == 6


@pytest.mark.parametrize("mutation", ["short-a", "narrower", "host-drop", "host-drop-config-set", "foreign-host", "jamb", "stale-config", "stale-layout", "old-host-fit", "valid-record-drop"])
async def test_issue_1061_bad_optimize_is_atomic(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, mutation: str,
) -> None:
    case = copy.deepcopy(CASES[1])
    # Preserve the original invalid legacy first-write witnesses. Positive
    # current graph transport is independently pinned by the producer above.
    case["candidate"] = copy.deepcopy(case.get("legacyCandidate", case["candidate"]))
    if mutation == "old-host-fit":
        case["source"]["spaces"][0]["openings"][0]["length"] = 0.5001
        case["candidate"]["spaces"][0]["openings"] = []
    if mutation == "valid-record-drop":
        case["candidate"]["spaces"][0]["openings"] = []
    _, runtime = await _setup(hass)
    await runtime.config_store.async_save({"config": case["source"], "rev": 7})
    await runtime.store.async_save({"layout": case["layout"], "rev": 4})
    before = copy.deepcopy((await runtime.config_store.async_load(), await runtime.store.async_load()))
    config_rev, layout_rev = 7, 4
    space = case["candidate"]["spaces"][0]
    if mutation == "short-a":
        space["partitions"][0]["a"][0] += 0.00001
    elif mutation == "narrower":
        space["partitions"][0]["cm"] = 10
    elif mutation in {"host-drop", "host-drop-config-set"}:
        space["openings"][0].pop("host")
    elif mutation == "foreign-host":
        space["openings"][0]["host"]["id"] = "foreign"
    elif mutation == "jamb":
        space["openings"][0]["length"] = 0.49
    elif mutation == "stale-config":
        config_rev -= 1
    elif mutation == "stale-layout":
        layout_rev -= 1
    client = await hass_ws_client(hass)
    message = {
        "type": "houseplan/plan/optimize", "config": case["candidate"],
        "layout": case["candidateLayout"], "expected_config_rev": config_rev, "expected_layout_rev": layout_rev,
    }
    if mutation == "host-drop-config-set":
        message = {"type": "houseplan/config/set", "config": case["candidate"], "expected_rev": config_rev}
    await client.send_json_auto_id(message)
    refused = await client.receive_json()
    assert not refused["success"], refused
    expected = "conflict" if mutation.startswith("stale-") else (
        "invalid_partition_opening_jamb_margin" if mutation == "jamb" else "invalid_partition_opening_host"
    )
    assert refused["error"]["code"] == expected, refused
    if mutation == "foreign-host":
        assert "host changed" in refused["error"]["message"]
    assert (await runtime.config_store.async_load(), await runtime.store.async_load()) == before


async def test_issue_1061_ordinary_drop_policy_without_carrier_trim_is_unchanged(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator,
) -> None:
    case = copy.deepcopy(CASES[1])
    _, runtime = await _setup(hass)
    await runtime.config_store.async_save({"config": case["source"], "rev": 7})
    await runtime.store.async_save({"layout": {}, "rev": 4})
    candidate = copy.deepcopy(case.get("legacyCandidate", case["candidate"]))
    candidate["spaces"][0]["partitions"] = copy.deepcopy(case["source"]["spaces"][0]["partitions"])
    candidate["spaces"][0]["openings"] = []
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "config": candidate, "layout": {},
        "expected_config_rev": 7, "expected_layout_rev": 4,
    })
    response = await client.receive_json()
    assert response["success"], response
    stored = await runtime.config_store.async_load()
    assert stored["config"]["spaces"][0]["partitions"] == case["source"]["spaces"][0]["partitions"]
    assert stored["config"]["spaces"][0]["openings"] == []


# This is a transport DTO, not a Python implementation of Optimize. The TS unit
# checks its exact output and fixed point with optimizePlans + all five shared
# invariant families. The ordinary HA writer must first produce the EXACT input.
ROOM_OPTIMIZE = json.loads((Path(__file__).parents[1] / "test" / "fixtures"
                           / "1061-room-optimize-deltas.json").read_text(encoding="utf-8"))


def _room_optimize_target(config: dict, layout: dict, edits: list) -> dict:
    target = copy.deepcopy({"config": config, "layout": layout})
    for edit in edits:
        owner = target
        for key in edit["path"][:-1]:
            assert key in owner if isinstance(owner, dict) else 0 <= key < len(owner)
            owner = owner[key]
        key = edit["path"][-1]
        assert key in owner if isinstance(owner, dict) else 0 <= key < len(owner)
        assert owner[key] == edit["before"], f"stale Optimize DTO: {edit['path']}"
        if edit.get("remove"):
            del owner[key]
        else:
            owner[key] = copy.deepcopy(edit["after"])
    return target


@pytest.mark.parametrize("recipe", ROOM_OPTIMIZE["rows"], ids=lambda row: row["name"])
async def test_issue_1061_created_room_then_full_optimize_reload_and_undo(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, recipe: dict,
) -> None:
    from hashlib import sha256

    assert ROOM_OPTIMIZE["schema"] == 1
    fixture_path = Path(__file__).parents[1] / "test" / "fixtures" / "1061-room-candidates.json"
    assert sha256(fixture_path.read_bytes()).hexdigest() == ROOM_OPTIMIZE["sourceFixtureSha256"]
    case = ROOM_CASES[recipe["caseIndex"]]
    entry, runtime = await _setup(hass)
    await runtime.config_store.async_save({"config": materialize_plan_lighting(case["source"]), "rev": 7})
    await runtime.store.async_save({"layout": copy.deepcopy(ROOM_OPTIMIZE["layout"]), "rev": 4})
    client = await hass_ws_client(hass)
    config_rev = 7
    for candidate in case["candidates"][:recipe["candidateIndex"] + 1]:
        await client.send_json_auto_id({
            "type": "houseplan/config/set", "config": materialize_plan_lighting(candidate), "expected_rev": config_rev,
        })
        created = await client.receive_json()
        assert created["success"], created
        config_rev += 1

    before_config = await runtime.config_store.async_load()
    before_layout = await runtime.store.async_load()
    assert before_config["rev"] == config_rev
    assert before_layout["rev"] == 4
    # The cross-language join is exact, including unrelated spaces/records and
    # identities. Materialize the separate lighting contract without normalizing geometry.
    assert before_config["config"] == materialize_plan_lighting(case["candidates"][recipe["candidateIndex"]])
    assert before_layout["layout"] == ROOM_OPTIMIZE["layout"]
    target = _room_optimize_target(before_config["config"], before_layout["layout"], recipe["edits"])

    # Migrate before taking the one-deep Undo snapshot: an older snapshot
    # would deliberately become stale at the coordinate-version boundary.
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_data(hass)
    assert runtime is not None
    expected = normalize_pair(before_config["config"], before_layout["layout"])
    before_config = await runtime.config_store.async_load()
    before_layout = await runtime.store.async_load()
    config_rev += 1
    assert (before_config["rev"], before_layout["rev"]) == (config_rev, 5)
    assert (before_config["config"], before_layout["layout"]) == expected
    target["config"], target["layout"] = normalize_pair(target["config"], target["layout"])
    client = await hass_ws_client(hass)

    # The on-grid control is already changed=False in the TS producer: the UI
    # sends nothing. Its unchanged pair is submitted here as an extra API
    # validation control, not an assertion that UI issues a redundant write.
    await client.send_json_auto_id({
        "type": "houseplan/plan/optimize", "config": target["config"], "layout": target["layout"],
        "expected_config_rev": config_rev, "expected_layout_rev": 5, "coordinate_api": 1,
    })
    optimized = await client.receive_json()
    assert optimized["success"], optimized
    assert optimized["result"]["config_rev"] == config_rev + 1
    assert optimized["result"]["layout_rev"] == 6
    after_config = await runtime.config_store.async_load()
    after_layout = await runtime.store.async_load()
    assert after_config["config"] == target["config"]
    assert after_config["rev"] == config_rev + 1
    assert after_layout["layout"] == target["layout"]
    assert after_layout["rev"] == 6
    assert "optimize_pending" not in after_layout
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    reloaded = get_data(hass)
    assert reloaded is not None
    assert await reloaded.config_store.async_load() == after_config
    assert await reloaded.store.async_load() == after_layout
    # Exact target equality above joins this persisted pair to the real TS
    # second-Optimize no-op assertion; HA does not require Node or a test build.
    restored_client = await hass_ws_client(hass)
    await restored_client.send_json_auto_id({
        "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": config_rev + 1, "expected_layout_rev": 6,
    })
    undone = await restored_client.receive_json()
    assert undone["success"], undone
    restored_config = await reloaded.config_store.async_load()
    restored_layout = await reloaded.store.async_load()
    assert restored_config["config"] == before_config["config"]
    assert restored_layout["layout"] == before_layout["layout"]
    assert restored_config["rev"] == config_rev + 2
    assert restored_layout["rev"] == 7
