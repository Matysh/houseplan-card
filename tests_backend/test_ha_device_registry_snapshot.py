"""Registry projections preserve their data using both Home Assistant APIs (#1740)."""
from __future__ import annotations

from collections import UserDict
from types import SimpleNamespace

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan.radar_validation import radar_registry_evidence
from custom_components.houseplan.registry_snapshot import import_registry_snapshot
from custom_components.houseplan.zigbee_lqi_model import device_entries


@pytest.mark.parametrize("legacy_mapping", [True, False], ids=["old-mapping", "entry-collection"])
@pytest.mark.asyncio
async def test_device_registry_projections(hass: HomeAssistant, monkeypatch, legacy_mapping: bool) -> None:
    config = MockConfigEntry(domain="esphome")
    config.add_to_hass(hass)
    radar = dr.async_get(hass).async_get_or_create(
        config_entry_id=config.entry_id, identifiers={("esphome", "radar-1740")}, model="HLK-LD2450",
    )
    disabled = SimpleNamespace(id="disabled", model=None, disabled_by="user")
    child = SimpleNamespace(id="child", parent_device_id=radar.id)
    devices = UserDict({radar.id: radar, disabled.id: disabled}) if legacy_mapping else (radar, disabled)
    registry = SimpleNamespace(devices=devices, child_devices=(child,))
    entity = er.async_get(hass).async_get_or_create(
        "sensor", "esphome", "radar-target-x", device_id=radar.id, suggested_object_id="radar_x",
    )
    monkeypatch.setattr(dr, "async_get", lambda _hass: registry)

    evidence = radar_registry_evidence(hass)
    assert evidence["devices"] == {radar.id: {"model": "HLK-LD2450"}, "disabled": {"model": ""}}
    assert evidence["entities"][entity.entity_id] == {"device_id": radar.id, "platform": "esphome"}

    snapshot = import_registry_snapshot(hass)
    assert snapshot["active_device"] == {radar.id}
    assert snapshot["disabled_device"] == {"disabled"}
    assert entity.entity_id in snapshot["active_entity"]
    assert list(device_entries(registry)) == [radar, disabled, child]
