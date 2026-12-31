"""Serve the installed release text and claim each user's automatic display."""

from __future__ import annotations

import json
import re
from asyncio import Lock
from pathlib import Path
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.storage import Store

from .auth import may_write
from .const import DOMAIN, INSTALL_VERSION_KEY, VERSION
from .store import get_entry

NOTICE_PATH = Path(__file__).with_suffix(".json")
NOTICE_COMMAND = f"{DOMAIN}/release_notice"
_VERSION = re.compile(r"(\d+)\.(\d+)\.(\d+)(?:-beta\.\d+)?")


def _version_key(value: object) -> tuple[int, ...]:
    match = _VERSION.fullmatch(value) if isinstance(value, str) else None
    return tuple(map(int, match.groups())) if match else ()


def _read_notice() -> dict[str, Any] | None:
    if "-" in VERSION:
        return None
    try:
        data = json.loads(NOTICE_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("version") != VERSION:
        return None
    if any(not isinstance(data.get(lang), str) or not data[lang].strip() for lang in ("ru", "en")):
        return None
    return {
        "version": VERSION,
        "showWhatsNew": data.get("showWhatsNew") is True,
        "ru": data["ru"],
        "en": data["en"],
        "actions": data.get("actions", []),
    }


class NoticeClaims:
    """Single serialized, private store for this HA instance."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store: Store[dict[str, Any]] = Store(hass, 1, f"{DOMAIN}.release_notice", private=True, atomic_writes=True)
        self.lock = Lock()

    async def claim(self, entry_id: str, user_id: str) -> bool:
        version = _version_key(VERSION)
        async with self.lock:
            if self.hass.is_stopping:
                return False
            try:
                payload = await self.store.async_load() or {}
                users = payload.get("users", {}) if payload.get("entry") == entry_id else {}
                if not isinstance(users, dict) or _version_key(users.get(user_id)) >= version:
                    return False
                await self.store.async_save({"entry": entry_id, "users": {**users, user_id: VERSION}})
                # HA's Store may log a write failure without raising it.
                saved = await self.store.async_load() or {}
                return (not self.hass.is_stopping and saved.get("entry") == entry_id
                        and saved.get("users", {}).get(user_id) == VERSION)
            except (OSError, ValueError, TypeError, AttributeError):
                return False


@callback
def async_register(hass: HomeAssistant) -> None:
    claims = NoticeClaims(hass)
    read_lock = Lock()
    notice: dict[str, Any] | None = None
    loaded = False

    @websocket_api.websocket_command({
        vol.Required("type"): NOTICE_COMMAND,
        vol.Required("version"): str,
        vol.Required("operation"): vol.In(("get", "claim", "seen")),
    })
    @websocket_api.async_response
    async def ws_notice(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
        nonlocal loaded, notice
        user = connection.user
        entry = get_entry(hass)
        if user is None or not user.is_active or not user.is_admin or entry is None:
            connection.send_error(msg["id"], "unauthorized", "unauthorized")
            return
        operation = msg["operation"]
        if operation != "get" and not may_write(hass, user):
            connection.send_error(msg["id"], "unauthorized", "unauthorized")
            return
        if msg["version"] != VERSION or not _VERSION.fullmatch(VERSION) or "-" in VERSION:
            connection.send_result(msg["id"], None if operation == "get" else False)
            return
        async with read_lock:
            if not loaded:
                notice = await hass.async_add_executor_job(_read_notice)
                loaded = True
        if connection.user is not user or not user.is_active or not user.is_admin or get_entry(hass) is not entry:
            connection.send_error(msg["id"], "unauthorized", "unauthorized")
            return
        if operation == "get":
            connection.send_result(msg["id"], notice)
            return
        installed = entry.data.get(INSTALL_VERSION_KEY)
        baseline = _version_key(installed)
        can_offer = installed is None or bool(baseline and baseline < _version_key(VERSION))
        claimed = bool(notice and notice["showWhatsNew"] and can_offer and may_write(hass, user)
                       and await claims.claim(entry.entry_id, user.id))
        connection.send_result(msg["id"], claimed)

    websocket_api.async_register_command(hass, ws_notice)
