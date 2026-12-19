"""One volatile own-radio LQI projection per House Plan entry."""
from __future__ import annotations

import asyncio
import json
from datetime import timedelta
from time import time
from uuid import uuid4

from homeassistant.config_entries import SIGNAL_CONFIG_ENTRY_CHANGED
from homeassistant.core import callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.event import async_track_time_interval

from .zigbee_lqi_model import (
    MAX_DEVICES,
    MAX_SNAPSHOT_BYTES,
    child_device_entries,
    config_entry_ids,
    lqi_scope_key,
    registry_ieee,
    represented_devices,
)
from .zigbee_lqi_z2m import Z2mLqiReader
from .zigbee_lqi_zha import read_zha
from .zigbee_topology import ZigbeeScanError, normalize_base_topic


class ZigbeeLqiCoordinator:
    def __init__(self, hass, entry):
        self.hass = hass
        self.entry = entry
        self.closed = False
        self.session_id = uuid4().hex
        self.revision = 0
        self.config: dict = {}
        self.rows: dict = {}
        self.values: dict = {}
        self.bindings: dict = {}
        self.listeners: set = set()
        self.removers: list = []
        self._refresh_task = None
        self._refresh_again = False
        self._structure_dirty = True
        self._generation = 0
        self._projected_available = {"z2m": False, "zha": False}
        self._entity_devices: dict = {}
        self._emit_timer = None
        self._zha_gateway = None
        self._zha_entry = None
        self._zha_devices: dict = {}
        self._zha_available = False
        # #1096: what `represented_devices` read of the last applied config;
        # None until setup so the first save after setup always rebuilds.
        self._scope_key = None
        self.z2m = Z2mLqiReader(hass, self.request_refresh, self._z2m_value, self._z2m_removed)

    async def async_setup(self, config):
        self.config = config
        self._scope_key = lqi_scope_key(config)
        self.z2m.retain_topics(self._topics())
        @callback
        def registry_changed(event):
            changes = event.data.get("changes") or {}
            identity_fields = {"area_id", "device_id", "disabled_by", "entity_id",
                               "identifiers", "config_entries", "config_entry_id", "parent_device_id"}
            if event.data.get("action") == "update" and identity_fields.isdisjoint(changes):
                return
            # An unrelated slow subscribe must not keep revoked rows alive.
            affected = {event.data.get("device_id")}
            if event.event_type == "entity_registry_updated":
                affected.update(self._entity_devices.get(key) for key in (
                    event.data.get("entity_id"), changes.get("entity_id")))
            affected.discard(None)
            for device_id in affected:
                if self.rows.pop(device_id, None) is not None:
                    self._changed()
            if event.event_type == "device_registry_updated" and event.data.get("action") == "remove":
                self.values = {source: value for source, value in self.values.items()
                               if self.bindings.get(source) not in affected}
            self.request_refresh()

        for event in ("device_registry_updated", "entity_registry_updated"):
            self.removers.append(self.hass.bus.async_listen(event, registry_changed))

        @callback
        def entry_changed(_change, entry):
            if entry.domain in {"mqtt", "zha"}:
                self.request_refresh()

        self.removers.append(async_dispatcher_connect(self.hass, SIGNAL_CONFIG_ENTRY_CHANGED, entry_changed))
        self.removers.append(async_track_time_interval(self.hass, self._tick, timedelta(seconds=30)))
        self.request_refresh()

    async def _tick(self, _now=None):
        self.request_refresh(structural=False)

    async def async_config_saved(self, config):
        # #1096: `represented_devices` reads only room areas and active marker
        # bindings of the config (plus the registries). A save that changed
        # neither keeps the scope, bindings and rows: no registry walk.
        scope_key = lqi_scope_key(config)
        self.config = config
        if scope_key == self._scope_key:
            return
        self._scope_key = scope_key
        # Retire read authority now; the asynchronous transport refresh cannot
        # leave devices from a removed plan visible in a WS snapshot.
        devices = dr.async_get(self.hass)
        entities = er.async_get(self.hass).entities
        scope = represented_devices(config, devices, entities)
        topics = self._topics()
        self.z2m.retain_topics(topics)
        self.bindings = {source: key for source, key in self.bindings.items()
                         if key in scope and (source[0] != "z2m" or source[1] in topics)}
        self.values = {source: value for source, value in self.values.items() if source in self.bindings}
        self.rows = {key: row for key, row in self.rows.items() if key in set(self.bindings.values())}
        self._changed()
        self.request_refresh()

    @callback
    def request_refresh(self, *, structural=True):
        if self.closed:
            return
        if structural:
            self._structure_dirty = True
            self._generation += 1
        self._refresh_again = True
        if self._refresh_task is None:
            # Install the owner before retained MQTT can call back during
            # subscribe. A nested refresh must join this one, not start a twin.
            self._refresh_task = self.entry.async_create_background_task(
                self.hass, self._refresh_loop(), "houseplan-lqi", eager_start=False)

    async def _refresh_loop(self):
        try:
            while self._refresh_again and not self.closed:
                self._refresh_again = False
                await self.async_refresh()
        finally:
            self._refresh_task = None

    def _topics(self):
        settings = self.config.get("settings") or {}
        topology = settings.get("zigbee_topology") or {}
        values = topology.get("z2m_base_topics") or ["zigbee2mqtt"]
        topics = []
        for value in values[:8]:
            try:
                topic = normalize_base_topic(value)
            except ZigbeeScanError:
                continue
            if topic not in topics:
                topics.append(topic)
        return topics or ["zigbee2mqtt"]

    async def async_refresh(self):
        if self.closed:
            return
        generation = self._generation
        topics = self._topics()
        gateway, zha_entry, zha_values = read_zha(self.hass)
        provider_entry = self.hass.config_entries.async_get_entry(zha_entry) if zha_entry else None
        if provider_entry is None or provider_entry.domain != "zha" or provider_entry.disabled_by is not None:
            gateway = None
        self._zha_available = gateway is not None
        if gateway is not None:
            if self._zha_gateway is not gateway or self._zha_entry != zha_entry:
                self.values = {key: value for key, value in self.values.items() if key[0] != "zha"}
                self._structure_dirty = True
            if self._zha_devices.keys() != zha_values.keys():
                self._structure_dirty = True
            self._zha_gateway = gateway
            self._zha_entry = zha_entry
            self._zha_devices = zha_values
        if self._structure_dirty:
            self._rebuild_bindings(topics)
            self._structure_dirty = False
            self._project(self._zha_available)
        for source in self.bindings:
            if source[0] == "zha" and gateway is not None and self._put(source, zha_values.get(source[2])):
                self._project_one(source)
        self._availability_changed("zha")
        addresses = {(source[1], source[2]): self.z2m.inventories[source[1]][source[2]]
                     for source in self.bindings if source[0] == "z2m"}
        await self.z2m.reconcile(topics, addresses)
        if not self.closed and generation == self._generation:
            self._availability_changed("z2m")

    def _rebuild_bindings(self, topics):
        devices = dr.async_get(self.hass)
        entities = er.async_get(self.hass).entities
        scope = represented_devices(self.config, devices, entities)
        owners = {child.id: child.parent_device_id for child in child_device_entries(devices)
                  if child.parent_device_id in scope and child.disabled_by is None}
        self._entity_devices = {key: owner for key, entity in entities.items()
                                if (owner := owners.get(entity.device_id, entity.device_id)) in scope}
        candidates: dict = {}
        for device_id in scope:
            device = devices.async_get(device_id)
            entry_ids = config_entry_ids(device)
            for identity in device.identifiers:
                # Third-party integrations can leave malformed registry entries.
                if not isinstance(identity, (tuple, list)) or len(identity) != 2:
                    continue
                domain, identifier = identity
                ieee = registry_ieee(domain, identifier)
                if not ieee:
                    continue
                if (domain == "zha" and self._zha_entry in entry_ids and ieee in self._zha_devices
                    and (entry := self.hass.config_entries.async_get_entry(self._zha_entry)) is not None
                    and entry.domain == "zha"):
                    candidates.setdefault(device_id, set()).add(("zha", self._zha_entry, ieee))
                elif domain == "mqtt" and any(
                    (entry := self.hass.config_entries.async_get_entry(key)) is not None and entry.domain == "mqtt"
                    for key in entry_ids
                ):
                    for topic in topics:
                        if ieee in self.z2m.inventories.get(topic, {}):
                            candidates.setdefault(device_id, set()).add(("z2m", topic, ieee))
        # Both one-device/many-provider and one-provider/many-device conflicts
        # refuse direct data. A consumer can independently use its HA fallback.
        bindings = {}
        duplicated: set = set()
        for device_id, sources in candidates.items():
            if len(sources) != 1:
                continue
            source = next(iter(sources))
            if source in bindings:
                duplicated.add(source)
            bindings[source] = device_id
        for source in duplicated:
            bindings.pop(source, None)
        if len(bindings) > MAX_DEVICES:
            bindings = {}
        self.values = {key: value for key, value in self.values.items()
                       if key in bindings and self.bindings.get(key) == bindings[key]}
        self.bindings = bindings

    def _put(self, source, value):
        if value is None:
            return self.values.pop(source, None) is not None
        elif source not in self.values or self.values[source]["lqi"] != value:
            # observed_at means when this cache first saw this value, never
            # measurement time, last_seen or a periodic read timestamp.
            self.values[source] = {"lqi": value, "observed_at": time(), "measurement_at": None}
            return True
        return False

    def _z2m_value(self, source, value):
        key = ("z2m", *source)
        if self.closed or key not in self.bindings or source[1] not in self.z2m.inventories.get(source[0], {}):
            return
        # Keep the latest bounded input during a structural await; a fresh
        # binding proof will either publish it or discard the retired source.
        if self._put(key, value) and not self._structure_dirty:
            self._project_one(key)

    def _z2m_removed(self, source):
        key = ("z2m", *source)
        self.values.pop(key, None)
        self._project_one(key)
        self.bindings.pop(key, None)

    def _row(self, source):
        value = self.values.get(source)
        if value is None:
            return None
        available = self.z2m.connected if source[0] == "z2m" else self._zha_available
        return {**value, "provider": source[0], "available": available}

    def _project_one(self, source):
        device_id = self.bindings.get(source)
        if self.closed or device_id is None:
            return
        row = self._row(source)
        if row is None:
            if self.rows.pop(device_id, None) is not None:
                self._changed()
        elif self.rows.get(device_id) != row:
            self.rows[device_id] = row
            self._changed()

    def _availability_changed(self, provider):
        available = self.z2m.connected if provider == "z2m" else self._zha_available
        if available == self._projected_available[provider]:
            return
        self._projected_available[provider] = available
        for source in self.bindings:
            if source[0] == provider:
                self._project_one(source)

    def _project(self, zha_available):
        self._zha_available = zha_available
        self._projected_available = {"z2m": self.z2m.connected, "zha": zha_available}
        rows = {device_id: row for source, device_id in self.bindings.items()
                if (row := self._row(source)) is not None}
        if rows != self.rows:
            self.rows = rows
            self._changed()

    def _changed(self):
        if self.closed or self._emit_timer is not None:
            return
        self._emit_timer = self.hass.loop.call_later(1, self.flush)

    @callback
    def flush(self):
        if self._emit_timer:
            self._emit_timer.cancel()
            self._emit_timer = None
        if self.closed:
            return
        self.revision += 1
        event = self.snapshot()
        for listener in tuple(self.listeners):
            listener(event)

    def snapshot(self):
        rows = self.rows
        if len(json.dumps(rows, separators=(",", ":")).encode()) > MAX_SNAPSHOT_BYTES:
            rows = {}
        # Full bounded snapshots also make a revision gap recoverable without
        # an extra fetch racing the subscription's first event.
        return {"kind": "reset", "session_id": self.session_id, "revision": self.revision,
                "devices": {key: dict(row) for key, row in rows.items()}}

    def add_listener(self, listener):
        if self.closed or len(self.listeners) >= 32:
            raise ValueError("not_ready")
        self.listeners.add(listener)
        return lambda: self.listeners.discard(listener)

    async def async_close(self):
        if self.closed:
            return
        self.closed = True
        for remove in self.removers:
            remove()
        self.removers.clear()
        self.z2m.close()
        if self._emit_timer:
            self._emit_timer.cancel()
            self._emit_timer = None
        if self._refresh_task:
            self._refresh_task.cancel()
            await asyncio.gather(self._refresh_task, return_exceptions=True)
        for listener in tuple(self.listeners):
            listener({"kind": "closed", "session_id": self.session_id, "revision": self.revision + 1})
        self.listeners.clear()
        self.values.clear()
        self.bindings.clear()
        self.rows.clear()
        self._entity_devices.clear()
        self._zha_devices.clear()
        self._zha_gateway = None
        self._zha_entry = None
