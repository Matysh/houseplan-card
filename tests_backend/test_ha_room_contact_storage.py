"""#1166: real frontend room candidates reach HA, reload and Undo/Redo writes."""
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
from custom_components.houseplan.plan_graph_source import load_source
from custom_components.houseplan.store import get_data

CASES = json.loads((Path(__file__).parents[1] / "test/fixtures/1166-room-candidates.json").read_text())


@pytest.fixture(autouse=True)
def _custom_components(enable_custom_integrations):
    yield


@pytest.mark.parametrize("case", CASES, ids=lambda case: f'{case["scenario"]}-{case["optimize"]}-{case["reverse"]}')
async def test_room_creation_then_reload_and_geometry_undo_redo(
    hass: HomeAssistant, hass_ws_client: WebSocketGenerator, case: dict,
) -> None:
    entry = MockConfigEntry(domain=DOMAIN, title="House Plan", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_data(hass)
    assert runtime is not None
    initial = case["original"] if case["optimize"] else case["source"]
    await runtime.config_store.async_save({"config": materialize_plan_lighting(initial), "rev": 7})
    await runtime.store.async_save({"layout": {}, "rev": 4})
    client = await hass_ws_client(hass)
    revision = 7
    if case["optimize"]:
        await client.send_json_auto_id({"type": "houseplan/plan/optimize", "config": materialize_plan_lighting(case["source"]),
                                       "layout": {}, "expected_config_rev": 7, "expected_layout_rev": 4,
                                       **({"graph_change": case["graph_change"]} if "graph_change" in case else {})})
        response = await client.receive_json()
        assert response["success"], response
        revision = 8
    # Ordinary config/set is the same durable boundary as the real editor.
    sequence = [*case["candidates"], case["candidates"][-2] if len(case["candidates"])>1 else case["source"], case["candidates"][-1]]
    for index, candidate in enumerate(sequence):
        await client.send_json_auto_id({"type": "houseplan/config/set", "config": materialize_plan_lighting(candidate),
                                       "expected_rev": revision + index})
        response = await client.receive_json()
        assert response["success"], response
        stored = await runtime.config_store.async_load()
        assert stored["rev"] == revision + index + 1
        for field in ("rooms", "wall_segments", "partitions", "openings"):
            assert stored["config"]["spaces"][0].get(field) == candidate["spaces"][0].get(field)
        assert (await runtime.store.async_load())["layout"] == {}
    layout_rev = 5 if case["optimize"] else 4
    assert (await runtime.store.async_load())["rev"] == layout_rev
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    reloaded = get_data(hass)
    assert reloaded is not None
    # First setup of a legacy fixture performs the paired centimetre migration.
    # Its before-image must still be the exact final frontend Redo candidate.
    current = await reloaded.config_store.async_load()
    layout = await reloaded.store.async_load()
    source = await load_source(hass, layout["scale_migration_backup"])
    assert source["config"] == stored["config"]
    assert source["layout"] == layout["layout"] == {}
    assert (current["rev"], layout["rev"]) == (stored["rev"] + 1, layout_rev + 1)
    assert current["config"] == normalize_pair(stored["config"], {})[0]
    assert current["config"]["spaces"][0]["coordinate_version"] == 1
    assert len(stored["config"]["spaces"][0]["rooms"]) == len(case["source"]["spaces"][0]["rooms"])+len(case["candidates"])

    # Replay the same final Undo/Redo pair in the post-reload coordinate frame.
    client = await hass_ws_client(hass)
    for rev, frame in enumerate(sequence[-2:], start=current["rev"]):
        config, _ = normalize_pair(materialize_plan_lighting(frame), {})
        await client.send_json_auto_id({
            "type": "houseplan/config/set", "config": config,
            "expected_rev": rev, "coordinate_api": 1,
        })
        response = await client.receive_json()
        assert response["success"], response
        saved = await reloaded.config_store.async_load()
        assert saved["rev"] == rev + 1
        for field in ("rooms", "wall_segments", "partitions", "openings", "plan_graph",
                      "coordinate_version", "cell_cm"):
            assert saved["config"]["spaces"][0].get(field) == config["spaces"][0].get(field)
        assert await reloaded.store.async_load() == layout
