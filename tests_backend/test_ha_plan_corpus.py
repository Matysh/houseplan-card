"""The owner's real homes of past releases go through the real start and import (#1979)."""
from __future__ import annotations

import hashlib
import json
from copy import deepcopy

import plan_corpus as corpus
import pytest
from homeassistant.helpers import issue_registry as ir
from test_ha_historical_upgrade import (
    STORE_KEYS,
    apply,
    client_for,
    spy_writes,
    start,
    stored,
    upload,
)

from custom_components.houseplan.const import (
    DOMAIN,
    STORAGE_MINOR_VERSION,
    STORAGE_VERSION,
)
from custom_components.houseplan.core.backup_archive import build_archive
from custom_components.houseplan.core.finish_appearance import materialize_plan_finish_appearance
from custom_components.houseplan.core.lighting_settings import materialize_plan_lighting
from custom_components.houseplan.repairs import PLAN_UPGRADE_ISSUE

REVISIONS = (41, 17)


@pytest.fixture(autouse=True)
def _allow_integration(enable_custom_integrations):
    yield


def seed(hass_storage, name: str) -> list[dict]:
    """Both Store files as that release left them, with revisions of a plan in use."""
    halves = [{field: value, "rev": rev} for field, value, rev in
              zip(("config", "layout"), corpus.pair(name), REVISIONS, strict=True)]
    for key, data in zip(STORE_KEYS, halves, strict=True):
        hass_storage[key] = {"version": STORAGE_VERSION, "minor_version": STORAGE_MINOR_VERSION, "key": key,
                             "data": deepcopy(data)}
    return halves


def assert_same_home(name: str, config: dict, layout: dict) -> None:
    source, places = corpus.pair(name)
    assert corpus.differences(corpus.physical(source, places), corpus.physical(config, layout)) == []
    assert corpus.counts(config) == corpus.counts(source)
    assert [marker["id"] for marker in config["markers"]] == [marker["id"] for marker in source["markers"]]
    assert all(space["coordinate_version"] == space["cell_cm"] == 1 for space in config["spaces"])


def test_corpus_covers_every_group_and_matches_its_passports():
    assert len(corpus.OBSOLETE) >= 3 and len(corpus.CONVERTED) >= 4
    assert len(corpus.ADMITTED) > len(corpus.CONVERTED)
    files = {path.stem for path in corpus.CORPUS.glob("*.json")} - {"passports"}
    assert files == {item["name"] for item in corpus.PASSPORTS} and len(files) == len(corpus.PASSPORTS)
    for item in corpus.PASSPORTS:
        body = (corpus.CORPUS / f"{item['name']}.json").read_bytes()
        config, layout = corpus.pair(item["name"])
        assert hashlib.sha256(body).hexdigest() == item["sha256"], "existing snapshots are never rewritten"
        assert (config["model_version"], len(config["markers"]), len(layout)) == (
            item["model_version"], item["markers"], item["positions"])
        assert corpus.counts(config)[:-1] == [
            [space["id"], space["rooms"], space["walls"], space["openings"]] for space in item["floors"]]
        # The three fields that decide the outcome.
        assert [(space.get("cell_cm"), space.get("coordinate_version"), "plan_graph" in space)
                for space in config["spaces"]] == [
            (space["cell_cm"], space["coordinate_version"], space["plan_graph"]) for space in item["floors"]]


@pytest.mark.parametrize("name", corpus.ADMITTED)
async def test_real_home_starts_with_the_same_physical_size_and_only_once(hass, hass_storage, monkeypatch, name):
    halves = seed(hass_storage, name)
    entry = await start(hass)
    config, layout = await stored(entry)
    assert ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE) is None
    assert_same_home(name, config["config"], layout["layout"])
    if name not in corpus.CONVERTED:
        lit = materialize_plan_lighting(halves[0]["config"])
        finished = materialize_plan_finish_appearance(lit)
        assert config["config"] == finished
        assert config["rev"] == halves[0]["rev"] + 1 + (finished is not lit)
        assert layout["rev"] == halves[1]["rev"]
        assert layout["layout"] == halves[1]["layout"]
        assert layout["lighting_migration_backup"]["store"].startswith("houseplan.plan_graph_source.")
        assert all(space["settings"]["plan_lighting_version"] == 1 for space in config["config"]["spaces"])

    writes = spy_writes(monkeypatch)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert (writes, await stored(entry)) == ([], (config, layout))


@pytest.mark.parametrize("name", corpus.OBSOLETE)
async def test_old_real_home_is_refused_before_any_write(hass, hass_storage, monkeypatch, name):
    seed(hass_storage, name)
    before = {key: json.dumps(hass_storage[key]) for key in STORE_KEYS}
    writes = spy_writes(monkeypatch)
    entry = await start(hass)
    assert entry.runtime_data.coordinate_recovery == "obsolete_plan_format"
    issue = ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE)
    assert issue.translation_key == "plan_upgrade_obsolete_plan_format"
    # Byte for byte, revisions included; no graph and no other new store.
    assert writes == [] and {key: json.dumps(hass_storage[key]) for key in STORE_KEYS} == before
    assert not [key for key in hass_storage if key.startswith("houseplan.plan_graph_source")]


def packed(tmp_path, name: str, form: str) -> tuple[bytes, str]:
    document = corpus.document(name)
    if form == "json":
        return json.dumps(document).encode(), "import"
    path = tmp_path / "home.zip"
    build_archive(path, document, tmp_path, {})
    return path.read_bytes(), "backup/import"


@pytest.mark.parametrize("form", ["json", "zip"])
async def test_real_home_import_admits_a_graph_and_refuses_an_older_plan(
        hass, hass_ws_client, hass_client, tmp_path, form):
    entry = await start(hass)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    raw, url = packed(tmp_path, corpus.CONVERTED[-1], form)
    await apply(call, await upload(http, raw, url))
    config, layout = await stored(entry)
    assert_same_home(corpus.CONVERTED[-1], config["config"], layout["layout"])

    old = tmp_path / "old"
    old.mkdir()
    raw, url = packed(old, corpus.OBSOLETE[-1], form)
    response = await http.post(f"/api/houseplan/{url}/preview", data=raw,
                               headers={"X-Houseplan-Operation": "b" * 32})
    assert response.status == 400 and "obsolete_plan_format" in await response.text()
    assert await stored(entry) == (config, layout)


@pytest.mark.parametrize("name", corpus.CONVERTED)
async def test_1993_original_of_a_real_home_is_downloaded_unchanged_and_restores(
        hass, hass_storage, hass_ws_client, hass_client, name):
    seed(hass_storage, name)
    entry = await start(hass)
    upgraded = await stored(entry)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    original = await exported_original(call)
    config, layout = corpus.pair(name)
    assert original["payload"] == {"config": config, "layout": layout} and original["model_version"] == 11
    assert await stored(entry) == upgraded

    await apply(call, await upload(http, json.dumps(original).encode()))
    restored, places = await stored(entry)
    assert_same_home(name, restored["config"], places["layout"])


async def exported_original(call) -> dict:
    return (await call("export/create", kind="full", migration_source=True, migration_source_kind="scale"))["document"]


@pytest.mark.parametrize("path", ["start", "import"])
async def test_1995_positions_of_a_deleted_floor_do_not_stop_a_real_home(
        hass, hass_storage, hass_ws_client, hass_client, path):
    """The owner's v1.79.0 home had three of them; its later exports had none."""
    name, forgotten = "v1.86.1", {"grp_forgotten": {"s": "f2", "x": 0.4, "y": 0.6},
                                  "rl_forgotten": {"s": "smrnf8s7x", "x": 0.1, "y": 0.2, "k": 1.4}}
    source, places = corpus.pair(name)
    assert len({space["cell_cm"] for space in source["spaces"]}) > 1, "floors of different grids"
    if path == "start":
        seed(hass_storage, name)
        hass_storage[STORE_KEYS[1]]["data"]["layout"].update(deepcopy(forgotten))
    entry = await start(hass)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    if path == "import":
        document = corpus.document(name)
        document["payload"]["layout"].update(deepcopy(forgotten))
        await apply(call, await upload(http, json.dumps(document).encode()))
    assert ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE) is None
    config, layout = await stored(entry)
    assert_same_home(name, config["config"], layout["layout"])
    assert layout["layout"].keys() == places.keys()
    if path == "start":
        assert (await exported_original(call))["payload"]["layout"] == {**places, **forgotten}
