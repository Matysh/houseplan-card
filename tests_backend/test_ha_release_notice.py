"""The installed release notice relies on HA identity and survives reconnects."""

import asyncio
import json

import pytest
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan import release_notice
from custom_components.houseplan.auth import may_write
from custom_components.houseplan.const import DOMAIN, INSTALL_VERSION_KEY


@pytest.fixture
async def installed(hass, enable_custom_integrations, monkeypatch, tmp_path):
    payload = {
        "version": "2.3.0",
        "showWhatsNew": True,
        "en": "## Houseplan 2.3.0 release\n\nSomething new",
        "ru": "## Релиз Houseplan 2.3.0\n\nЧто-то новое",
        "actions": [],
    }
    path = tmp_path / "release_notice.json"
    monkeypatch.setattr(release_notice, "VERSION", "2.3.0")
    monkeypatch.setattr(release_notice, "NOTICE_PATH", path)

    async def setup(*, first=None, opt_in=True, version="2.3.0"):
        data = {**payload, "version": version}
        if opt_in is None:
            del data["showWhatsNew"]
        else:
            data["showWhatsNew"] = opt_in
        path.write_text(json.dumps(data), encoding="utf-8")
        entry = MockConfigEntry(domain=DOMAIN, options={"admin_only": False},
                                data={INSTALL_VERSION_KEY: first} if first else {})
        entry.add_to_hass(hass)
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        return entry

    return setup


async def request(client, operation, version="2.3.0"):
    await client.send_json_auto_id({"type": release_notice.NOTICE_COMMAND, "operation": operation, "version": version})
    return await client.receive_json()


async def test_release_notice_concurrent_tabs_and_reload(hass, installed, hass_ws_client):
    entry = await installed()
    first, second = await hass_ws_client(hass), await hass_ws_client(hass)
    assert (await request(first, "get"))["result"]["ru"].endswith("Что-то новое")
    claims = await asyncio.gather(request(first, "claim"), request(second, "claim"))
    assert sorted(response["result"] for response in claims) == [False, True]
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    third = await hass_ws_client(hass)
    assert (await request(third, "claim"))["result"] is False
    assert (await request(third, "get"))["result"]["version"] == "2.3.0"
    second_admin = await hass.auth.async_create_user("Second admin", group_ids=[GROUP_ID_ADMIN])
    token = await hass.auth.async_create_refresh_token(second_admin, "http://localhost")
    other = await hass_ws_client(hass, hass.auth.async_create_access_token(token))
    assert (await request(other, "claim"))["result"] is True


@pytest.mark.parametrize(("first", "opt_in", "version", "available", "can_offer"), [
    ("2.3.0", True, "2.3.0", True, False),
    ("2.3.0-beta.6", True, "2.3.0", True, False),
    ("2.2.1", True, "2.3.0", True, True),
    (None, False, "2.3.0", True, False),
    (None, None, "2.3.0", True, False),
    (None, True, "2.2.1", False, False),
])
async def test_release_notice_policy(hass, installed, hass_ws_client, first, opt_in, version, available, can_offer):
    await installed(first=first, opt_in=opt_in, version=version)
    client = await hass_ws_client(hass)
    result = (await request(client, "get"))["result"]
    assert bool(result) is available
    assert (await request(client, "claim"))["result"] is can_offer
    assert (await request(client, "get", "2.3.0-beta.6"))["result"] is None


async def test_release_notice_denies_nonadmin_even_with_edit_rights(hass, installed, hass_ws_client):
    await installed()
    editor = await hass.auth.async_create_user("Plan editor", group_ids=[GROUP_ID_USER])
    assert may_write(hass, editor)
    token = await hass.auth.async_create_refresh_token(editor, "http://localhost")
    client = await hass_ws_client(hass, hass.auth.async_create_access_token(token))
    for operation in ("get", "claim", "seen"):
        assert (await request(client, operation))["error"]["code"] == "unauthorized"
    admin = await hass_ws_client(hass)
    assert (await request(admin, "seen"))["result"] is True
    assert (await request(admin, "claim"))["result"] is False
