"""#2009: users HA refuses on its event bus still follow the open plan."""
from __future__ import annotations

import copy

import pytest
from homeassistant.auth.const import GROUP_ID_READ_ONLY, GROUP_ID_USER
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan.const import DOMAIN
from custom_components.houseplan.events_websocket import EVENT_FIELDS, TYPE


@pytest.fixture(autouse=True)
def _custom_integrations(enable_custom_integrations):
    yield


async def setup(hass, hass_ws_client, group=GROUP_ID_READ_ONLY):
    entry = MockConfigEntry(domain=DOMAIN, title="House Plan", data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    user = await hass.auth.async_create_user("Wall TV", group_ids=[group])
    refresh = await hass.auth.async_create_refresh_token(user, client_id="http://houseplan.test")
    viewer = await hass_ws_client(hass, access_token=hass.auth.async_create_access_token(refresh))
    return viewer, user


async def subscribe(viewer, event):
    await viewer.send_json_auto_id({"type": TYPE, "event": event})
    result = await viewer.receive_json()
    assert result["success"] is True, result
    return result["id"]


@pytest.mark.parametrize("group", [GROUP_ID_USER, GROUP_ID_READ_ONLY])
async def test_viewer_follows_a_saved_plan_and_unsubscribes(hass, hass_ws_client, group):
    viewer, _ = await setup(hass, hass_ws_client, group)
    event = "houseplan_config_updated"
    count = hass.bus.async_listeners().get(event, 0)
    ident = await subscribe(viewer, event)
    admin = await hass_ws_client(hass)
    await admin.send_json_auto_id({"type": "houseplan/config/get"})
    full = (await admin.receive_json())["result"]
    config = copy.deepcopy(full["config"])
    config.setdefault("settings", {})["show_lqi"] = not config["settings"].get("show_lqi", False)
    await admin.send_json_auto_id({
        "type": "houseplan/config/set", "config": config, "expected_rev": full["rev"],
    })
    saved = await admin.receive_json()
    assert saved["success"] is True, saved
    frame = await viewer.receive_json()
    assert frame["id"] == ident
    assert frame["event"] == {"data": {"rev": saved["result"]["rev"]}}
    await viewer.send_json_auto_id({"type": "unsubscribe_events", "subscription": ident})
    assert (await viewer.receive_json())["success"] is True
    assert hass.bus.async_listeners().get(event, 0) == count


async def test_every_event_forwards_only_its_own_fields(hass, hass_ws_client):
    viewer, _ = await setup(hass, hass_ws_client)
    noisy = {"rev": 7, "marker_id": "lamp", "on": False, "secret": "foreign",
             "external_screens_update": {"value": {"secret": "foreign"}}}
    expected = {
        "houseplan_config_updated": {"rev": 7},
        "houseplan_layout_updated": {"rev": 7},
        "houseplan_trail_updated": {},
        "houseplan_virtual_light_updated": {"rev": 7, "marker_id": "lamp", "on": False},
    }
    assert set(EVENT_FIELDS) == set(expected)
    for event, data in expected.items():
        ident = await subscribe(viewer, event)
        hass.bus.async_fire(event, noisy)
        frame = await viewer.receive_json()
        assert (frame["id"], frame["event"]) == (ident, {"data": data})


async def test_foreign_events_stay_closed(hass, hass_ws_client):
    viewer, _ = await setup(hass, hass_ws_client)
    for event in ["private_foreign_event", "state_changed", "*", None]:
        await viewer.send_json_auto_id({"type": TYPE, "event": event})
        assert (await viewer.receive_json())["error"]["code"] == "invalid_format"


async def test_deactivated_user_receives_nothing_and_disconnect_removes_the_listener(hass, hass_ws_client):
    viewer, user = await setup(hass, hass_ws_client)
    event = "houseplan_layout_updated"
    count = hass.bus.async_listeners().get(event, 0)
    ident = await subscribe(viewer, event)
    user.is_active = False
    hass.bus.async_fire(event, {"rev": 1})
    user.is_active = True
    hass.bus.async_fire(event, {"rev": 2})
    frame = await viewer.receive_json()
    assert (frame["id"], frame["event"]) == (ident, {"data": {"rev": 2}})
    await viewer.close()
    await hass.async_block_till_done()
    assert hass.bus.async_listeners().get(event, 0) == count
