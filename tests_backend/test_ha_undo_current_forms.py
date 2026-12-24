"""Undo returns the plan in the current form, before anything reads it again (#1971)."""
from __future__ import annotations

from copy import deepcopy

import historical_home as home
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan import websocket_api as wsapi
from custom_components.houseplan.const import DOMAIN
from custom_components.houseplan.core.plan_format import has_historical_fields
from custom_components.houseplan.store import get_data
from tests_backend import test_ha_backup_archive as archive_tests

# The archive scenario reuses the offline MQTT boundary of its own suite.
transport = archive_tests.transport


@pytest.fixture(autouse=True)
def _allow_integration(enable_custom_integrations):
    yield


def _spell_the_old_way(config: dict) -> dict:
    """The same home, with every setting below still in its retired spelling."""
    old = deepcopy(config)
    ground = old["spaces"][0]
    line, note = ground["decor"][0], ground["decor"][1]
    assert (line["kind"], note["kind"]) == ("line", "text")
    line.pop("width_cm")
    note.pop("size_cm")
    line["width"], note["size"] = 30, "l"
    for axis in ("plan_scale_x", "plan_scale_y"):
        ground.pop(axis, None)
    ground["plan_scale"] = 0.6
    ground["settings"] = {**ground.get("settings", {}), "fill_mode": "glow"}
    ground["settings"].pop("glow_enabled", None)
    old["markers"][0].update(display="ripple", vacuum={"trail": False})
    return old


def _assert_current(config: dict) -> None:
    assert not has_historical_fields(config)
    ground = config["spaces"][0]
    line, note = ground["decor"][0], ground["decor"][1]
    # One old unit is 0.24 cm on a plan whose cell is 1 cm; "l" is 1.5 x 20 units.
    assert line["width_cm"] == pytest.approx(7.2)
    assert note["size_cm"] == pytest.approx(7.2)
    assert (ground["plan_scale_x"], ground["plan_scale_y"]) == (0.6, 0.6)
    assert (ground["settings"]["fill_mode"], ground["settings"]["glow_enabled"]) == ("none", True)
    assert config["markers"][0]["display"] == "icon_ripple"
    assert config["markers"][0]["vacuum"] == {"trail_mode": "never"}


async def _home_with_backup(hass, kind: str, backup_config: dict):
    """A current home whose one-deep Undo still holds `backup_config`."""
    entry = MockConfigEntry(domain=DOMAIN, title="House Plan", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    runtime = get_data(hass)
    config, layout = home.pair(home.CURRENT)
    await runtime.config_store.async_save({"config": config, "rev": 4})
    await runtime.store.async_save({"layout": layout, "rev": 7, "optimize_backup": {
        "kind": kind, "config": backup_config, "layout": deepcopy(layout), "created": 1,
        "after_config_rev": 4, "after_layout_rev": 7}})
    return runtime


async def _undo(hass, hass_ws_client):
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": "houseplan/plan/optimize_undo",
                                    "expected_config_rev": 4, "expected_layout_rev": 7})
    reply = await client.receive_json()
    assert reply["success"], reply
    return client, reply["result"]


@pytest.mark.parametrize("kind", ["optimize", "import", "space_delete"])
async def test_undo_stores_and_answers_with_the_current_form(hass, hass_ws_client, kind):
    old = _spell_the_old_way(home.pair(home.CURRENT)[0])
    assert has_historical_fields(old)
    runtime = await _home_with_backup(hass, kind, old)

    client, answer = await _undo(hass, hass_ws_client)

    # Both halves are checked before the next read could repair them.
    stored = await runtime.config_store.async_load()
    _assert_current(stored["config"])
    _assert_current(answer["config"])
    assert answer["config"] == stored["config"]
    assert (answer["config_rev"], answer["layout_rev"], answer["can_undo"]) == (5, 8, False)
    assert stored["rev"] == 5

    # Nothing is left for the reader to convert, so a read writes nothing.
    await client.send_json_auto_id({"type": "houseplan/config/get"})
    read = (await client.receive_json())["result"]
    assert read["rev"] == 5
    _assert_current(read["config"])
    assert await runtime.config_store.async_load() == stored


async def test_undo_of_a_current_backup_changes_nothing_in_it(hass, hass_ws_client):
    config, layout = home.pair(home.CURRENT)
    config["spaces"][0]["title"] = "Before"
    runtime = await _home_with_backup(hass, "optimize", deepcopy(config))

    _client, answer = await _undo(hass, hass_ws_client)

    assert (await runtime.config_store.async_load())["config"] == config == answer["config"]
    assert (await runtime.store.async_load())["layout"] == layout == answer["layout"]


async def test_undo_of_a_full_zip_restore_stores_the_current_form(hass, tmp_path, monkeypatch):
    _, runtime, response, _, _, old_topics = await archive_tests.portable_preview(hass, tmp_path)
    applied = await archive_tests.apply(hass, response)
    assert applied.error is None, applied.error
    config, layout = home.pair(home.CURRENT)
    config["settings"]["zigbee_topology"] = {"enabled": True}
    stored_layout = deepcopy(await runtime.store.async_load())
    stored_layout["optimize_backup"].update(config=_spell_the_old_way(config), layout=layout)
    await runtime.store.async_save(stored_layout)
    purged = []

    async def observe(_hass, target):
        purged.append(deepcopy(target))
        return 0

    monkeypatch.setattr(wsapi, "_purge_trail_recorder", observe)
    undo = archive_tests.Connection()
    await wsapi.ws_plan_optimize_undo.__wrapped__(hass, undo, {
        "id": 3, "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": applied.result["config_rev"],
        "expected_layout_rev": applied.result["layout_rev"]})

    assert undo.error is None, undo.error
    _assert_current((await runtime.config_store.async_load())["config"])
    assert len(purged) == 1
    _assert_current(purged[0])
    assert runtime.zigbee_coordinator._saved == old_topics
