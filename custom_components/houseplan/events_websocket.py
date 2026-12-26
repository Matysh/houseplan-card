"""House Plan's own live events for users Home Assistant refuses on its event bus.

``subscribe_events`` accepts integration events from administrators only, and an
integration cannot extend that allowlist (#2009).
"""
from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, callback

from .virtual_lights import EVENT_VIRTUAL_LIGHT_UPDATED

TYPE = "houseplan/events/subscribe"
# Anyone may fire a bus event, so only the fields the View reads are forwarded.
EVENT_FIELDS: dict[str, tuple[str, ...]] = {
    "houseplan_config_updated": ("rev",),
    "houseplan_layout_updated": ("rev",),
    "houseplan_trail_updated": (),
    EVENT_VIRTUAL_LIGHT_UPDATED: ("marker_id", "on", "rev"),
}


@callback
def async_register(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_events_subscribe)


@websocket_api.websocket_command({
    vol.Required("type"): TYPE,
    vol.Required("event"): vol.In(EVENT_FIELDS),
})
@callback
def ws_events_subscribe(hass: HomeAssistant, connection, msg: dict[str, Any]) -> None:
    """Forward one House Plan event to any active signed-in user."""
    user = connection.user
    if user is None or not user.is_active:
        connection.send_error(msg["id"], "unauthorized", "unauthorized")
        return
    fields = EVENT_FIELDS[msg["event"]]

    @callback
    def forward(event: Event) -> None:
        if user.is_active:
            connection.send_event(msg["id"], {
                "data": {key: event.data[key] for key in fields if key in event.data},
            })

    connection.subscriptions[msg["id"]] = hass.bus.async_listen(msg["event"], forward)
    connection.send_result(msg["id"])
