"""Graph-format cutoff and centimetre conversion on a real Home Assistant Store."""
from __future__ import annotations

import hashlib
import importlib.abc
import io
import json
import sys
from copy import deepcopy
from pathlib import Path
from zipfile import ZipFile

import historical_home as home
import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.helpers import issue_registry as ir
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan.const import DOMAIN
from custom_components.houseplan.repairs import PLAN_UPGRADE_ISSUE
from custom_components.houseplan.store import HouseplanStore

HISTORY = "custom_components.houseplan.core.historical"
FILES = {"houseplan/plans/ground.png": b"\x89PNG\r\n\x1a\nground", "houseplan/files/lamp/manual.pdf": b"%PDF-1.4 manual"}
ARCHIVES = Path(__file__).resolve().parents[1] / "demo/fixtures/core-compatibility"
CONVERTED = Path(__file__).resolve().parents[1] / "scripts/sh3d-convert/golden"
STORE_KEYS = ("houseplan.config", "houseplan.layout")


@pytest.fixture(autouse=True)
def _allow_integration(enable_custom_integrations):
    yield


@pytest.fixture
def blocked_history(monkeypatch):
    """Any touch of a historical decoder fails, as if the package were not shipped."""
    class Refuse(importlib.abc.MetaPathFinder):
        def find_spec(self, name, path=None, target=None):
            if name == HISTORY or name.startswith(HISTORY + "."):
                raise ImportError(f"historical decoder reached: {name}")
            return None

    for name in [name for name in sys.modules if name == HISTORY or name.startswith(HISTORY + ".")]:
        monkeypatch.delitem(sys.modules, name)
    core = sys.modules.get("custom_components.houseplan.core")
    if hasattr(core, "historical"):
        monkeypatch.delattr(core, "historical")
    monkeypatch.setattr(sys, "meta_path", [Refuse(), *sys.meta_path])


def seed(hass, hass_storage, tag: str) -> tuple[dict, dict]:
    """The exact files of that release, with the pictures and attachments beside them."""
    envelopes = (tuple(json.loads((home.FIXTURES / "v2.1.3" / f"untouched-store-{half}.json").read_bytes())
        for half in ("config", "layout")) if tag == "v2.1.3-untouched" else home.store(tag))
    for key, envelope in zip(STORE_KEYS, envelopes, strict=True):
        assert envelope["key"] == key
        hass_storage[key] = deepcopy(envelope)
    seed_files(hass)
    return envelopes


def seed_files(hass) -> None:
    for name, body in FILES.items():
        path = Path(hass.config.path(name))
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)


def assert_files(hass) -> None:
    assert {name: Path(hass.config.path(name)).read_bytes() for name in FILES} == FILES


async def start(hass) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    entry.add_to_hass(hass)
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


async def stored(entry) -> tuple[dict, dict]:
    runtime = entry.runtime_data
    return deepcopy(await runtime.config_store.async_load()), deepcopy(await runtime.store.async_load())


def spy_writes(monkeypatch) -> list[str]:
    """Plan stores only: other setup-time stores are not part of the plan."""
    writes: list[str] = []
    save = HouseplanStore.async_save

    async def record(store, data):
        if store.key in STORE_KEYS:
            writes.append(store.key)
        await save(store, data)

    monkeypatch.setattr(HouseplanStore, "async_save", record)
    return writes


async def client_for(hass, hass_ws_client, hass_client):
    socket, http = await hass_ws_client(hass), await hass_client()

    async def call(command: str, **message):
        await socket.send_json_auto_id({"type": f"houseplan/{command}", **message})
        reply = await socket.receive_json()
        assert reply["success"], reply
        return reply["result"]

    return call, http


async def upload(http, raw: bytes, url: str = "import") -> dict:
    response = await http.post(f"/api/houseplan/{url}/preview", data=raw,
        headers={"X-Houseplan-Operation": "a" * 32})
    assert response.status == 200, await response.text()
    return await response.json()


async def apply(call, reply: dict) -> dict:
    # An attachment of another installation is named in the preview and needs consent.
    return await call("import/apply", token=reply["token"], expected_config_rev=reply["expected_config_rev"],
        expected_layout_rev=reply["expected_layout_rev"], confirm_missing_content=True,
        **({"transfer_kind": "house"} if reply["preview"].get("kind") == "house" else {}))


async def archive(call, http, **message) -> bytes:
    prepared = await call("export/create", card_version="test", **message)
    if "download_url" in prepared:
        response = await http.get(prepared["download_url"])
    else:
        response = await http.post(f"/api/houseplan/backup/export/{prepared['token']}",
                                   json={"confirm_missing_content": True})
    assert response.status == 200, await response.text()
    return await response.read()


@pytest.mark.parametrize("tag", home.GRAPH_STORES)
async def test_frozen_graph_store_upgrades_directly_and_only_once(hass, hass_storage, hass_ws_client,
                                                                  hass_client, monkeypatch, tag):
    seed(hass, hass_storage, tag)
    entry = await start(hass)
    config, layout = await stored(entry)
    home.check(config["config"], layout["layout"], tag)
    home.expect_settings(config["config"], layout["layout"], tag)
    assert_files(hass)
    assert ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE) is None

    # A restart on the upgraded pair reads it as current and writes nothing.
    writes = spy_writes(monkeypatch)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert (writes, await stored(entry)) == ([], (config, layout))

    # Saving a small edit keeps every drawn thing exactly where it was.
    call, _http = await client_for(hass, hass_ws_client, hass_client)
    view = await call("config/get")
    view["config"]["markers"][0]["name"] = "Renamed lamp"
    await call("config/set", config=view["config"], expected_rev=view["rev"], coordinate_api=1)
    edited, after = await stored(entry)
    home.check(edited["config"], after["layout"], tag)
    assert edited["config"]["markers"].pop(0)["name"] == "Renamed lamp"
    assert edited["config"]["markers"] == config["config"]["markers"][1:]
    assert edited["config"]["settings"] == config["config"]["settings"] and after == layout


@pytest.mark.parametrize("tag", home.GRAPH_STORES)
async def test_frozen_graph_json_restores_directly_and_exports_the_same(
        hass, hass_storage, hass_ws_client, hass_client, tag):
    entry = await start(hass)
    seed_files(hass)
    # JSON names local files; only the same installation can find them again.
    entry.runtime_data.instance_id = "synthetic-historical-producer"
    call, http = await client_for(hass, hass_ws_client, hass_client)
    await apply(call, await upload(http, (home.FIXTURES / tag / "full.json").read_bytes()))
    config, layout = (half[key] for half, key in zip(await stored(entry), ("config", "layout"), strict=True))
    home.check(config, layout, tag)
    home.expect_settings(config, layout, tag)

    exported = await call("export/create", kind="full", card_version="test")
    await apply(call, await upload(http, json.dumps(exported["document"]).encode()))
    again = [half[key] for half, key in zip(await stored(entry), ("config", "layout"), strict=True)]
    assert again == [config, layout]
    assert_files(hass)


@pytest.mark.parametrize("tag", home.GRAPH_STORES)
async def test_graph_space_joins_a_current_home_without_changing_it(hass, hass_storage, hass_ws_client,
                                                                      hass_client, tag):
    seed(hass, hass_storage, home.CURRENT)
    entry = await start(hass)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    _before, places = await stored(entry)
    reply = await upload(http, (home.FIXTURES / tag / "space.json").read_bytes())
    await apply(call, reply)
    after, positions = await stored(entry)
    home.check({**after["config"], "spaces": after["config"]["spaces"][:2]}, places["layout"], home.CURRENT)
    assert {key: positions["layout"][key] for key in places["layout"]} == places["layout"]
    added = after["config"]["spaces"][2]
    drawn = home.expected(tag)["floors"]["ground"]
    corners = lambda points: sorted((round(x * home.SPAN_CM, 3), round(y * home.SPAN_CM, 3)) for x, y in points)  # noqa: E731
    outline = {point for room in added["rooms"] for point in corners(room["poly"])}
    assert {point for corner in drawn["rooms"].values() for point in corner} <= outline
    assert {(item["type"], round(item["length"] * home.SPAN_CM, 3)) for item in added["openings"]} == {
        ("door", 90), ("window", 150)}
    assert all(item["host"]["id"] in {wall["id"] for wall in added["wall_segments"]} for item in added["openings"])


@pytest.mark.parametrize("path", [
    home.FIXTURES / "v2.0.0/full-backup.zip", home.FIXTURES / "v2.1.3/full-backup.zip",
    home.FIXTURES / "v2.2.0-beta.8/full-backup.zip"], ids=lambda path: path.parent.name)
async def test_frozen_full_zip_restores_the_picture_and_the_plan(hass, hass_storage, hass_ws_client,
                                                                 hass_client, path):
    tag = path.parent.name
    entry = await start(hass)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    await apply(call, await upload(http, path.read_bytes(), "backup/import"))
    config, layout = await stored(entry)
    measured = home.measure(config["config"], layout["layout"], tag)
    picture = measured["floors"]["ground"]["backdrop"].pop("url")
    wanted = home.expected(tag)
    wanted["floors"]["ground"]["backdrop"].pop("url")
    assert home.differences(measured, wanted) == []
    assert Path(hass.config.path("houseplan/plans", picture)).read_bytes().startswith(b"\x89PNG")


@pytest.mark.parametrize("name", ["full-backup.zip", "plan-transfer.zip"])
@pytest.mark.parametrize("tag", ["v1.86.0", "v1.86.1"])
async def test_first_exact_graph_archives_still_restore(hass, hass_ws_client, hass_client, tag, name):
    """Those releases wrote no floor scale: their fractions are 1200 cm canvases."""
    entry = await start(hass)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    full = name.startswith("full")
    raw = (ARCHIVES / tag / name).read_bytes()
    await apply(call, await upload(http, raw, "backup/import" if full else "transfer/import"))
    config, layout = await stored(entry)
    floors = config["config"]["spaces"]
    assert [space["title"] for space in floors] == ["Synthetic floor 0", "Synthetic floor 1"]
    for index, space in enumerate(floors):
        assert space["coordinate_version"] == space["cell_cm"] == 1
        assert {tuple(round(v * home.SPAN_CM, 3) for v in p) for p in space["rooms"][0]["poly"]} == {
            (0, 0), (1200, 0), (1200, 1200), (0, 1200)}
        stair, = space["stairs"]
        assert [round(stair[key] * home.SPAN_CM, 3) for key in ("x", "y", "length", "width")] == [600, 600, 360, 240]
        assert stair["target_space_id"] == floors[1 - index]["id"]
        picture = Path(hass.config.path("houseplan/plans", space["plan_url"].rsplit("/", 1)[1]))
        assert picture.read_bytes().startswith(b"\x89PNG")
    label = layout["layout"][f"rl_{floors[0]['rooms'][0]['id']}"]
    assert [round(label[key] * home.SPAN_CM, 3) for key in ("x", "y")] == [240, 360] and label["k"] == 1.2
    # A plan transfer carries the drawing only; the full copy also carries devices.
    assert [marker["id"] for marker in config["config"]["markers"]] == (["synthetic_marker"] if full else [])


@pytest.mark.parametrize("name", ["flat-two-rooms.space-1", "easy-content.space-1", "ifc-synthetic.space-2"])
@pytest.mark.parametrize("compatible", [False, True], ids=["fixed-units", "compatible"])
async def test_converter_download_keeps_its_physical_size(hass, hass_ws_client, hass_client, name, compatible):
    """The compatible download only omits the version: its 1 cm step already means 240 cm per unit."""
    document = json.loads((CONVERTED / f"{name}.json").read_text(encoding="utf-8"))
    source, = document["payload"]["config"]["spaces"]
    assert source["coordinate_version"] == source["cell_cm"] == 1
    if compatible:
        del source["coordinate_version"]
    entry = await start(hass)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    await apply(call, await upload(http, json.dumps(document).encode()))
    space, = (await stored(entry))[0]["config"]["spaces"]
    assert space["coordinate_version"] == space["cell_cm"] == 1
    corners = lambda rooms: sorted(sorted((round(x * 240, 3), round(y * 240, 3)) for x, y in room["poly"])  # noqa: E731
                                   for room in rooms)
    assert corners(space["rooms"]) == corners(source["rooms"]) != []
    sizes = lambda items: sorted((item["type"], round(item["length"] * 240, 3)) for item in items)  # noqa: E731
    assert sizes(space.get("openings", [])) == sizes(source.get("openings", []))


async def test_current_home_never_reaches_a_historical_decoder(
        blocked_history, hass, hass_storage, hass_ws_client, hass_client, monkeypatch):
    seed(hass, hass_storage, home.CURRENT)
    writes = spy_writes(monkeypatch)
    entry = await start(hass)
    config, _layout = await stored(entry)
    assert entry.state is ConfigEntryState.LOADED
    assert all(s["settings"]["plan_lighting_version"] == 1 for s in config["config"]["spaces"])
    assert writes.count("houseplan.config") == 1
    assert "houseplan.pair_intent" not in writes or writes.count("houseplan.pair_intent") == 1
    call, http = await client_for(hass, hass_ws_client, hass_client)
    view = await call("config/get")
    view["config"]["markers"][0]["name"] = "Renamed lamp"
    saved = await call("config/set", config=view["config"], expected_rev=view["rev"], coordinate_api=1)
    assert saved["rev"] == view["rev"] + 1
    config, layout = await stored(entry)
    home.measure(config["config"], layout["layout"], home.CURRENT)

    full = (await call("export/create", kind="full", card_version="test"))["document"]
    space = (await call("export/create", kind="space", space_id="ground", card_version="test"))["document"]
    packed = await archive(call, http, kind="full", archive=True)
    house = await archive(call, http, kind="house", plan_only=True)
    await apply(call, await upload(http, json.dumps(full).encode()))
    restored = (await stored(entry))[0]["config"]
    assert [restored[key] for key in ("spaces", "markers")] == [config["config"][key] for key in ("spaces", "markers")]
    await apply(call, await upload(http, packed, "backup/import"))
    await apply(call, await upload(http, json.dumps(space).encode()))
    await apply(call, await upload(http, house, "transfer/import"))
    assert len((await stored(entry))[0]["config"]["spaces"]) == 5
    assert await hass.config_entries.async_reload(entry.entry_id)


async def test_a_new_installation_never_reaches_a_historical_decoder(
        blocked_history, hass, hass_storage, hass_ws_client, hass_client):
    entry = await start(hass)
    call, http = await client_for(hass, hass_ws_client, hass_client)
    view = await call("config/get")
    view["config"]["settings"]["north_deg"] = 10
    await call("config/set", config=view["config"], expected_rev=view["rev"], coordinate_api=1)
    empty = (await call("export/create", kind="full", card_version="test"))["document"]
    await apply(call, await upload(http, json.dumps(empty).encode()))
    await apply(call, await upload(http, (home.FIXTURES / home.CURRENT / "full.json").read_bytes()))
    config, _layout = await stored(entry)
    assert [space["id"] for space in config["config"]["spaces"]] == ["ground", "upper"]


async def test_a_kept_old_value_does_not_rewrite_the_plan_on_every_start(hass, hass_storage, monkeypatch):
    """Such a plan stays on the historical side, but every step has its own trigger."""
    seed(hass, hass_storage, home.CURRENT)
    hass_storage[STORE_KEYS[0]]["data"]["config"]["spaces"][0]["decor"][0]["width"] = 10_000
    before = deepcopy([hass_storage[key]["data"] for key in STORE_KEYS])
    entry = await start(hass)
    first = await stored(entry)
    assert first[0]["config"]["spaces"][0]["decor"] == before[0]["config"]["spaces"][0]["decor"]
    assert first[0]["rev"] == before[0]["rev"] + 1 and first[1]["rev"] == before[1]["rev"]
    assert first[1]["layout"] == before[1]["layout"]
    assert first[1]["lighting_migration_backup"]["store"].startswith("houseplan.plan_graph_source.")
    writes = spy_writes(monkeypatch)
    assert await hass.config_entries.async_reload(entry.entry_id)
    assert (writes, await stored(entry)) == ([], first)


@pytest.mark.parametrize("undo", [False, True])
async def test_old_proportion_repair_does_not_move_devices_of_a_centimetre_floor(
        hass, hass_storage, hass_ws_client, monkeypatch, undo):
    seed(hass, hass_storage, "v2.1.3")
    old = {"space": "ground", "positions": {"lamp": {"s": "ground", "x": .1, "y": .1}}}
    hass_storage[STORE_KEYS[1]]["data"]["repair_backup"] = old
    entry = await start(hass)
    before, writes = await stored(entry), spy_writes(monkeypatch)
    socket = await hass_ws_client(hass)
    await socket.send_json_auto_id({"type": "houseplan/geometry/repair", "space_id": "ground", "aspect": 2, "undo": undo})
    assert (await socket.receive_json())["error"]["code"] == ("no_backup" if undo else "nothing_to_repair")
    assert (writes, await stored(entry)) == ([], before)


async def test_centimetre_upgrade_needs_the_coordinate_reader(blocked_history, hass, hass_storage):
    tag = "v2.1.3"
    from custom_components.houseplan.core.import_export import parse_document
    from custom_components.houseplan.core.pair_admission import admit_pair

    before = seed(hass, hass_storage, tag)
    entry = await start(hass)
    assert entry.state is ConfigEntryState.SETUP_RETRY
    assert [hass_storage[key]["data"] for key in STORE_KEYS] == [half["data"] for half in before]
    with pytest.raises(ImportError, match="historical decoder reached"):
        document = parse_document((home.FIXTURES / tag / "full.json").read_bytes())
        admit_pair({**document["payload"]["config"], "model_version": document["model_version"]},
                   document["payload"]["layout"])


async def test_unconvertible_plan_is_explained_and_the_notice_clears(hass, hass_storage, monkeypatch):
    seed(hass, hass_storage, "v2.1.3")
    # A floor of the wrong scale is worse than no floor: the source is refused.
    broken = hass_storage[STORE_KEYS[0]]["data"]["config"]
    broken["spaces"][0]["rooms"][1]["poly"][0] = [.9, .9]
    refused = deepcopy([hass_storage[key]["data"] for key in STORE_KEYS])
    writes = spy_writes(monkeypatch)
    entry = await start(hass)
    issue = ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE)
    assert issue.translation_key == "plan_upgrade_source_invalid" and issue.severity is ir.IssueSeverity.ERROR
    # Its first conversion step would succeed alone; a refused upgrade writes none.
    assert (writes, list(await stored(entry))) == ([], refused)
    assert_files(hass)

    # The documented action: working copies put back, then another start.
    assert await hass.config_entries.async_unload(entry.entry_id)
    seed(hass, hass_storage, "v2.1.3")
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE) is None
    restored, places = await stored(entry)
    home.check(restored["config"], places["layout"], "v2.1.3")


@pytest.mark.parametrize("failure,notice", [
    ("snapshot", "snapshot_unavailable"), ("write", "rolled_back"),
    ("rejected_disk", "snapshot_unavailable"), ("rejected_plan", "source_invalid")])
async def test_a_failed_last_step_names_its_reason_and_keeps_the_original(hass, hass_storage, monkeypatch,
                                                                          failure, notice):
    tag = "v2.1.3"
    """The step that failed is undone; the pair of the old release stays recoverable."""
    from custom_components.houseplan import plan_graph_source, websocket_api
    from custom_components.houseplan.import_export import ImportFailure
    from custom_components.houseplan.store import CONFIG_MIGRATION_BACKUP

    originals = [half["data"] for half in seed(hass, hass_storage, tag)]
    save = HouseplanStore.async_save

    async def full_disk(store, data):
        spaces = (data.get("config") or {}).get("spaces") or []
        if "optimize_pending" not in data and any("coordinate_version" in space for space in spaces):
            raise OSError("no space left")
        await save(store, data)

    async def no_snapshot(*_args):
        raise OSError("no space left")

    async def reject(*_args):
        raise ImportFailure("migration_source_unavailable" if failure == "rejected_disk" else "projection_mismatch", "")

    with monkeypatch.context() as broken:
        if failure == "snapshot":
            broken.setattr(plan_graph_source, "save_source", no_snapshot)
        elif failure == "write":
            broken.setattr(HouseplanStore, "async_save", full_disk)
        else:
            broken.setattr(websocket_api, "_commit_pair", reject)
        entry = await start(hass)
        issue = ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE)
        assert issue.translation_key == f"plan_upgrade_{notice}"
        config, layout = await stored(entry)
        assert [config, layout] == originals and CONFIG_MIGRATION_BACKUP not in layout
    assert await hass.config_entries.async_reload(entry.entry_id)
    config, layout = await stored(entry)
    home.check(config["config"], layout["layout"], tag)
    assert ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE) is None


async def test_removing_the_integration_removes_its_notice(hass, hass_storage):
    seed(hass, hass_storage, "v1.80.1")
    hass_storage[STORE_KEYS[0]]["data"]["config"]["spaces"][0]["rooms"][1]["poly"][0] = [.9, .9]
    entry = await start(hass)
    assert ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE)
    await hass.config_entries.async_remove(entry.entry_id)
    assert ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE) is None


@pytest.mark.parametrize("half", STORE_KEYS)
@pytest.mark.parametrize("tag", ["v1.84.0", "v2.1.3"])
async def test_an_interrupted_upgrade_finishes_or_returns_the_original_pair(hass, hass_storage, monkeypatch,
                                                                            tag, half):
    """Each plan write of the upgrade fails once in turn; the person only restarts."""
    before = seed(hass, hass_storage, tag)
    save, seen = HouseplanStore.async_save, 0
    fail_at = 1

    async def flaky(store, data):
        nonlocal seen
        if store.key == half:
            seen += 1
            if seen == fail_at:
                raise OSError("disk failure")
        await save(store, data)

    monkeypatch.setattr(HouseplanStore, "async_save", flaky)
    outcomes = []
    while True:
        seen = 0
        entry = await start(hass)
        reached = seen >= fail_at
        if entry.state is not ConfigEntryState.LOADED or getattr(entry.runtime_data, "coordinate_recovery", None):
            # Nothing half-converted is ever shown, and the original stays recoverable.
            outcomes.append("held")
            fail_at = 0
            await hass.config_entries.async_unload(entry.entry_id)
            await hass.config_entries.async_setup(entry.entry_id)
            await hass.async_block_till_done()
        else:
            outcomes.append("finished")
        assert entry.state is ConfigEntryState.LOADED
        config, layout = await stored(entry)
        assert "optimize_pending" not in layout
        home.check(config["config"], layout["layout"], tag)
        assert await hass.config_entries.async_remove(entry.entry_id)
        if not reached:
            break
        fail_at = len(outcomes) + 1
        for key, envelope in zip(STORE_KEYS, before, strict=True):
            hass_storage[key] = deepcopy(envelope)
    # The last round had nothing left to fail, so every write was tried.
    assert len(outcomes) >= 2 and outcomes[-1] == "finished"


def _broken(tag: str, change) -> bytes:
    document = json.loads((home.FIXTURES / tag / "full.json").read_text(encoding="utf-8"))
    change(document)
    return json.dumps(document).encode()


@pytest.mark.parametrize("raw,code", [
    (_broken("v1.69.0", lambda d: d.update(export_version=999)), "unsupported_export_version"),
    (_broken("v1.69.0", lambda d: d.update(model_version=99)), "future_model"),
    (_broken("v2.1.3", lambda d: d["payload"]["config"]["spaces"][0].update(rooms="broken")), "invalid_config"),
    ((home.FIXTURES / "v1.80.1/full.json").read_bytes()[:-400], "invalid_json"),
], ids=["format", "newer", "damaged", "cut"])
async def test_refused_file_leaves_the_current_home_untouched(hass, hass_storage, hass_client, monkeypatch,
                                                              raw, code):
    seed(hass, hass_storage, home.CURRENT)
    entry = await start(hass)
    before, writes = await stored(entry), spy_writes(monkeypatch)
    response = await (await hass_client()).post("/api/houseplan/import/preview", data=raw)
    assert (response.status, (await response.json())["error"]) == (400, code)
    assert (writes, await stored(entry)) == ([], before)
    assert_files(hass)


@pytest.mark.parametrize("tag", (*home.PRE_GRAPH, "v2.1.3-untouched"))
@pytest.mark.parametrize("pending", [False, True])
async def test_refused_store_preserves_raw_pair_and_pre_graph_intent(
    blocked_history, hass, hass_storage, monkeypatch, tag, pending,
):
    seed(hass, hass_storage, tag)
    cfg, loc = (hass_storage[key]["data"] for key in STORE_KEYS)
    if pending:
        loc["optimize_pending"] = {"kind": "config_migration", "config": deepcopy(cfg["config"]),
            "layout": deepcopy(loc["layout"]), "config_rev": cfg["rev"] + 1, "layout_rev": loc["rev"] + 1}
    before = deepcopy([hass_storage[key] for key in STORE_KEYS])
    writes = spy_writes(monkeypatch)
    entry = await start(hass)
    issue = ir.async_get(hass).async_get_issue(DOMAIN, PLAN_UPGRADE_ISSUE)
    assert issue.translation_key == "plan_upgrade_obsolete_plan_format"
    assert entry.runtime_data.coordinate_recovery == "obsolete_plan_format"
    assert entry.runtime_data.config_store.coordinate_read_only
    assert (writes, [hass_storage[key] for key in STORE_KEYS]) == ([], before)
    assert_files(hass)


def old_zip(path, *, missing_graph):
    with ZipFile(path) as source:
        infos = source.infolist()
        entries = {info.filename: source.read(info) for info in infos}
    document = json.loads(entries["document.json"])
    if missing_graph:
        document["payload"]["config"]["spaces"][0].pop("plan_graph")
    else:
        document["model_version"] = 10
    manifest = json.loads(entries["manifest.json"])
    data = entries["document.json"] = json.dumps(document).encode()
    manifest["document"].update(bytes=len(data), sha256=hashlib.sha256(data).hexdigest())
    entries["manifest.json"] = json.dumps(manifest).encode()
    result = io.BytesIO()
    with ZipFile(result, "w") as archive:
        for info in infos:
            archive.writestr(info, entries[info.filename])
    return result.getvalue()


@pytest.mark.parametrize("route,kind", [
    ("import", "full"), ("import", "space"), ("backup/import", "full-backup"), ("transfer/import", "plan-transfer"),
])
@pytest.mark.parametrize("missing_graph", [False, True])
async def test_every_import_route_refuses_the_old_model_or_missing_graph_before_writing(
    hass, hass_storage, hass_client, monkeypatch, route, kind, missing_graph,
):
    seed(hass, hass_storage, home.CURRENT)
    entry = await start(hass)
    before, writes = await stored(entry), spy_writes(monkeypatch)
    if route == "import":
        def obsolete(document):
            if missing_graph:
                document["payload"]["config"]["spaces"][0].pop("plan_graph")
            else:
                document.update(model_version=10, card_version="v2.1.3", integration_version="v2.1.3")

        if missing_graph:
            document = json.loads((home.FIXTURES / "v2.1.3" / f"{kind}.json").read_bytes())
            obsolete(document)
        elif kind == "full":
            document = json.loads((home.FIXTURES / "v2.1.3/untouched-original.json").read_bytes())
        else:
            document = json.loads((home.FIXTURES / "v1.80.1" / f"{kind}.json").read_bytes())
        raw = json.dumps(document).encode()
    else:
        raw = old_zip(ARCHIVES / "v1.86.1" / f"{kind}.zip", missing_graph=missing_graph)
    response = await (await hass_client()).post(f"/api/houseplan/{route}/preview", data=raw,
        headers={"X-Houseplan-Operation": "a" * 32})
    assert (response.status, (await response.json())["error"]) == (400, "obsolete_plan_format")
    assert (writes, await stored(entry)) == ([], before)
    assert_files(hass)
