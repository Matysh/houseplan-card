"""Config flow tests (run in CI with pytest-homeassistant-custom-component)."""
import json
from pathlib import Path

import pytest


@pytest.fixture(autouse=True)
def _enable_custom_integrations(enable_custom_integrations):
    """Allow loading custom_components in the test hass."""
    yield

from homeassistant import config_entries
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers.storage import Store
from homeassistant.helpers.translation import async_get_translations
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan.const import CONF_ADMIN_ONLY, DOMAIN, PLAN_MODEL_VERSION, UI_LANGUAGES
from custom_components.houseplan import previous_data
from custom_components.houseplan.core.graph_write import normalize_graph_config

# Capture real disk I/O at collection time, before phcc's hass_storage fixture
# replaces Store I/O. Only House Plan stores use it; HA registries stay mocked.
_DISK_LOAD = Store._async_load
_DISK_WRITE = Store._async_write_data


@pytest.fixture(autouse=True)
def _isolated_disk(hass):
    mocked_load = Store._async_load
    mocked_write = Store._async_write_data

    async def load(store):
        return await (_DISK_LOAD if store.key in previous_data.STORE_KEYS else mocked_load)(store)

    async def write(store, data):
        return await (_DISK_WRITE if store.key in previous_data.STORE_KEYS else mocked_write)(store, data)

    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(Store, "_async_load", load)
        patch.setattr(Store, "_async_write_data", write)
        yield


@pytest.fixture
def hass_config_dir(tmp_path):
    return str(tmp_path)


MARKER = {"id": "old-marker", "binding": "device:old", "space": "old"}


def _store(root, key, data):
    path = root / ".storage" / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({
        "version": 1, "minor_version": 1 if key == "houseplan.trails" else 2,
        "key": key, "data": data,
    }))
    return path


def _seed(hass, markers=(), *, settings=None):
    root = Path(hass.config.config_dir)
    config = {"model_version": PLAN_MODEL_VERSION - 1, "spaces": [{
        "id": "old", "title": "Old floor", "view_box": [0, 0, 1, 1], "rooms": [],
        "plan_url": "/api/houseplan/content/plans/_/old.svg",
    }], "markers": list(markers), "settings": {"bg_mode": "static", **(settings or {})}}
    config = normalize_graph_config(config)
    payloads = [
        {"config": config, "rev": 7},
        {"layout": {"old-marker": {"x": 0.2, "y": 0.3}}, "rev": 3},
        {}, {},
    ]
    for key, data in zip(previous_data.STORE_KEYS, payloads, strict=True):
        _store(root, key, data)
    for name in previous_data.DATA_DIRS:
        path = root / name / "nested" / "keep.bin"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"unchanged")
    (root / "houseplan/plans/old.svg").write_bytes(b'<svg xmlns="http://www.w3.org/2000/svg"/>')
    return root


def _seed_spaceless(hass, *, config=True, markers=()):
    """#877: no spaces, maybe markers, a settled layout, trails and an attachment."""
    root = Path(hass.config.config_dir)
    if config:
        _store(root, "houseplan.config", {"config": {
            "model_version": PLAN_MODEL_VERSION, "spaces": [], "markers": list(markers),
            "settings": {"bg_mode": "static"},
        }, "rev": 5})
    _store(root, "houseplan.layout", {"layout": {"old-marker": {"x": 0.2, "y": 0.3}}, "rev": 3})
    _store(root, "houseplan.trails", {})
    path = root / "houseplan/files/nested/manual.pdf"
    path.parent.mkdir(parents=True)
    path.write_bytes(b"%PDF-old")
    return root


SPACELESS = {
    "markers": {"markers": [{"id": "old-marker", "binding": "device:old"}]},
    "no-markers": {"markers": []},
    "no-config": {"config": False},
}


def _snapshot(root):
    return {str(p.relative_to(root)): (p.read_bytes() if p.is_file() else None, p.stat().st_mtime_ns)
            for p in root.rglob("*") if p.is_file() or p.is_dir()}


def _active_bytes(root):
    return {str(p.relative_to(root)): p.read_bytes() for p in root.rglob("*")
            if p.is_file() and (p.name in previous_data.STORE_KEYS or "houseplan" in p.parts)}


async def _init(hass):
    return await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )


async def _choose(hass, result, choice):
    return await hass.config_entries.flow.async_configure(
        result["flow_id"], user_input={"next_step_id": choice}
    )


async def _finish(hass, result):
    created = await hass.config_entries.flow.async_configure(
        result["flow_id"], user_input={CONF_ADMIN_ONLY: True}
    )
    await hass.async_block_till_done()
    return created


async def _ws_get(hass, hass_ws_client, method):
    client = await hass_ws_client(hass)
    await client.send_json_auto_id({"type": f"houseplan/{method}/get"})
    reply = await client.receive_json()
    assert reply["success"], reply
    return reply["result"]


async def test_user_flow_creates_entry(hass: HomeAssistant) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], user_input={CONF_ADMIN_ONLY: True}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert result["title"] == "House Plan"
    assert result["options"] == {CONF_ADMIN_ONLY: True}
    assert result["description"] == "panel_ready"
    assert not (Path(hass.config.config_dir) / "houseplan/archive").exists()


async def test_single_instance(hass: HomeAssistant) -> None:
    """manifest single_config_entry must prevent a second entry."""
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    await hass.config_entries.flow.async_configure(result["flow_id"], user_input={})
    result2 = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    assert result2["type"] is FlowResultType.ABORT
    assert result2["reason"] == "single_instance_allowed"


async def test_options_flow(hass: HomeAssistant) -> None:
    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    result = await hass.config_entries.flow.async_configure(result["flow_id"], user_input={})
    entry = hass.config_entries.async_entries(DOMAIN)[0]
    await hass.async_block_till_done()  # entry is auto-set-up after the flow

    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.options.async_configure(
        result["flow_id"], user_input={CONF_ADMIN_ONLY: True}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY
    assert entry.options == {CONF_ADMIN_ONLY: True, "agent_floor": False}


@pytest.mark.parametrize("markers", [(), (MARKER,)], ids=["no-markers", "markers"])
async def test_previous_data_menu(hass, markers):
    """#877 AC2: at least one space keeps the menu, with or without markers."""
    root = _seed(hass, markers)
    before = _snapshot(root)
    result = await _init(hass)
    assert result["type"] is FlowResultType.MENU
    assert result["step_id"] == "previous_data"
    assert result["menu_options"] == ["restore", "start_fresh"]
    placeholders = result["description_placeholders"]
    assert placeholders["spaces"] == "1" and placeholders["files"] == "4"
    assert placeholders["modified"].endswith(" UTC")
    assert placeholders["warning"] == ""
    assert _snapshot(root) == before


@pytest.mark.parametrize("markers, settings", [
    ((), {}), ((MARKER,), {}), ((MARKER,), {"real_3d": True, "volumetric_view": True}),
], ids=["no-markers", "markers", "retired-real-3d"])
async def test_restore_previous_data(hass, hass_ws_client, hass_client, markers, settings):
    root = _seed(hass, markers, settings=settings)
    before = _active_bytes(root)
    result = await _choose(hass, await _init(hass), "restore")
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "user"
    assert _active_bytes(root) == before
    assert (await _finish(hass, result))["type"] is FlowResultType.CREATE_ENTRY
    config = await _ws_get(hass, hass_ws_client, "config")
    assert config["config"]["spaces"][0]["id"] == "old"
    assert [m["id"] for m in config["config"]["markers"]] == [m["id"] for m in markers]
    client = await hass_client()
    response = await client.get("/api/houseplan/content/plans/_/old.svg")
    assert response.status == 200
    assert await response.read() == before["houseplan/plans/old.svg"]
    after = _active_bytes(root)
    # Restore retains both before-images and leaves the original plan file intact.
    from custom_components.houseplan.core.lighting_settings import LIGHTING_BACKUP, materialize_plan_lighting
    from custom_components.houseplan.plan_graph_source import load_source

    assert after.keys() == before.keys()
    stored = {key: json.loads(after.pop(".storage/houseplan." + key))["data"]
              for key in ("config", "layout", "virtual_lights")}
    assert after == {key: before[key] for key in after}
    assert stored["config"]["rev"] == config["rev"] == 9
    assert stored["config"]["config"]["spaces"][0]["coordinate_version"] == 1
    assert stored["layout"]["rev"] == 4
    assert stored["layout"]["layout"] == {"old-marker": {"x": 1, "y": 1.5}}
    assert stored["virtual_lights"] == {"config_rev": 9, "rev": 0, "off": []}
    original = await load_source(hass, stored["layout"]["scale_migration_backup"])
    for key in ("config", "layout"):
        assert original[key] == json.loads(before[".storage/houseplan." + key])["data"][key]
    before_lighting = await load_source(hass, stored["layout"][LIGHTING_BACKUP])
    from custom_components.houseplan.room_appearance import normalize_room_appearance

    assert config["config"] == normalize_room_appearance(materialize_plan_lighting(before_lighting["config"]))
    assert before_lighting["layout"] == stored["layout"]["layout"]
    assert not (root / "houseplan/archive").exists()
    if settings:
        assert all(config["config"]["settings"][key] is value for key, value in settings.items())
        candidate = config["config"]
        candidate["spaces"][0]["title"] = "Renamed"
        ws = await hass_ws_client(hass)
        await ws.send_json_auto_id({"type": "houseplan/config/set", "expected_rev": config["rev"],
                                    "coordinate_api": 1, "config": candidate})
        saved = await ws.receive_json()
        assert saved["success"], saved
        readback = (await _ws_get(hass, hass_ws_client, "config"))["config"]
        assert readback["settings"] == candidate["settings"]
        assert readback["markers"] == candidate["markers"]
        space = readback["spaces"][0]
        assert space["title"] == "Renamed"
        assert space["plan_graph"] == candidate["spaces"][0]["plan_graph"]
        assert space["plan_url"] == candidate["spaces"][0]["plan_url"]


@pytest.mark.parametrize("markers", [(), (MARKER,)], ids=["no-markers", "markers"])
async def test_start_fresh(hass, hass_ws_client, markers):
    root = _seed(hass, markers)
    before = _active_bytes(root)
    result = await _choose(hass, await _init(hass), "start_fresh")
    assert _active_bytes(root) == before
    assert (await _finish(hass, result))["type"] is FlowResultType.CREATE_ENTRY
    await _assert_fresh(hass, hass_ws_client, root, before)


async def _assert_fresh(hass, hass_ws_client, root, before):
    """Empty active plan; the whole previous set in exactly one new archive."""
    config = (await _ws_get(hass, hass_ws_client, "config"))["config"]
    assert config["spaces"] == [] and not config.get("markers")
    assert (await _ws_get(hass, hass_ws_client, "layout"))["layout"] == {}
    for name in previous_data.DATA_DIRS:
        assert list((root / name).iterdir()) == []
    archives = list((root / "houseplan/archive").iterdir())
    assert len(archives) == 1
    archived = {str(p.relative_to(archives[0])): p.read_bytes()
                for p in archives[0].rglob("*") if p.is_file()}
    assert archived == {p.replace(".storage/", "storage/").replace("houseplan/", "", 1): value
                        for p, value in before.items()}


@pytest.mark.parametrize("variant", SPACELESS)
async def test_spaceless_starts_fresh_without_menu(hass, hass_ws_client, variant):
    """#877 AC1: no spaces, no question; the final form archives like Start fresh."""
    root = _seed_spaceless(hass, **SPACELESS[variant])
    snapshot = _snapshot(root)
    before = _active_bytes(root)
    result = await _init(hass)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "user"
    assert _snapshot(root) == snapshot and not (root / "houseplan/archive").exists()
    assert (await _finish(hass, result))["type"] is FlowResultType.CREATE_ENTRY
    await _assert_fresh(hass, hass_ws_client, root, before)


@pytest.mark.parametrize("variant", SPACELESS)
async def test_spaceless_cancel_changes_nothing(hass, variant):
    root = _seed_spaceless(hass, **SPACELESS[variant])
    before = _snapshot(root)
    result = await _init(hass)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "user"
    hass.config_entries.flow.async_abort(result["flow_id"])
    await hass.async_block_till_done()
    assert _snapshot(root) == before and not (root / "houseplan/archive").exists()
    assert hass.config_entries.async_entries(DOMAIN) == []


@pytest.mark.parametrize("variant", SPACELESS)
async def test_spaceless_archive_failure_never_creates_entry(hass, monkeypatch, variant):
    root = _seed_spaceless(hass, **SPACELESS[variant])
    before = _active_bytes(root)
    result = await _init(hass)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "user"
    _fail_second_rename(monkeypatch)
    result = await _finish(hass, result)
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "archive_failed"
    assert hass.config_entries.async_entries(DOMAIN) == []
    assert _active_bytes(root) == before and not (root / "houseplan/archive").exists()


PENDING_LAYOUT = {"version": 1, "minor_version": 2, "key": "houseplan.layout", "data": {
    "layout": {}, "rev": 3,
    "optimize_pending": {"config": {"spaces": [{"id": "new"}]}, "layout": {}, "config_rev": 6},
}}
UNKNOWN = {
    "config-json": ("houseplan.config", b"invalid json"),
    "config-version": ("houseplan.config", b'{"version": 99, "data": {"config": {"spaces": []}}}'),
    "spaces-not-list": ("houseplan.config", b'{"version": 1, "data": {"config": {"spaces": {}}}}'),
    "unsafe-link": ("houseplan/files/link.pdf", None),
    "layout-unreadable": ("houseplan.layout", b"invalid json"),
    "layout-pending": ("houseplan.layout", json.dumps(PENDING_LAYOUT).encode()),
}


@pytest.mark.parametrize("case", UNKNOWN)
async def test_unknown_previous_data_keeps_menu(hass, tmp_path_factory, case):
    """#877 AC3: unknown is not empty; the menu stays and no choice archives nothing."""
    root = _seed_spaceless(hass)
    name, payload = UNKNOWN[case]
    if payload is None:
        external = tmp_path_factory.mktemp("external") / "outside.pdf"
        external.write_bytes(b"external")
        (root / name).symlink_to(external)
    else:
        (root / ".storage" / name).write_bytes(payload)
    before = _snapshot(root)
    result = await _init(hass)
    assert result["type"] is FlowResultType.MENU and result["step_id"] == "previous_data"
    assert result["menu_options"] == ["restore", "start_fresh"]
    unreadable = not case.startswith("layout-")
    placeholders = result["description_placeholders"]
    assert placeholders["spaces"] == ("—" if unreadable else "0")
    assert bool(placeholders["warning"]) is unreadable
    hass.config_entries.flow.async_abort(result["flow_id"])
    await hass.async_block_till_done()
    assert _snapshot(root) == before and not (root / "houseplan/archive").exists()
    assert hass.config_entries.async_entries(DOMAIN) == []


@pytest.mark.parametrize("choice", [None, "restore", "start_fresh"])
async def test_abort_preserves_data(hass, choice):
    root = _seed(hass)
    before = _snapshot(root)
    result = await _init(hass)
    if choice:
        result = await _choose(hass, result, choice)
    hass.config_entries.flow.async_abort(result["flow_id"])
    await hass.async_block_till_done()
    assert _snapshot(root) == before
    assert hass.config_entries.async_entries(DOMAIN) == []


async def test_archive_only_uses_original_user_step(hass):
    root = Path(hass.config.config_dir)
    path = root / "houseplan/archive/old/storage/houseplan.config"
    path.parent.mkdir(parents=True)
    path.write_bytes(b"old")
    before = _snapshot(root)
    result = await _init(hass)
    assert result["type"] is FlowResultType.FORM and result["step_id"] == "user"
    assert _snapshot(root) == before
    assert (await _finish(hass, result))["type"] is FlowResultType.CREATE_ENTRY
    assert [p.name for p in (root / "houseplan/archive").iterdir()] == ["old"]
    assert path.read_bytes() == b"old"


@pytest.mark.parametrize("payload", [b"invalid json", b'{"version": 99, "data": {}}'])
@pytest.mark.parametrize("choice", ["restore", "start_fresh"])
async def test_corrupt_previous_config(hass, payload, choice):
    root = _seed(hass)
    path = root / ".storage/houseplan.config"
    path.write_bytes(payload)
    hass.config.language = "ru"
    result = await _init(hass)
    assert result["type"] is FlowResultType.MENU
    assert result["description_placeholders"]["spaces"] == "—"
    assert result["description_placeholders"]["files"] == "4"
    assert "не удалось прочитать" in result["description_placeholders"]["warning"]
    result = await _choose(hass, result, choice)
    # Restore deliberately uses HA's normal corrupt/future Store handling.
    # No promise that setup succeeds for a broken file; the flow still creates.
    result = await _finish(hass, result)
    assert result["type"] is FlowResultType.CREATE_ENTRY
    if choice == "restore":
        if path.exists():  # HA can quarantine malformed JSON as *.corrupt.*.
            assert path.read_bytes() == payload
        else:
            assert any(p.read_bytes() == payload for p in path.parent.glob("houseplan.config*"))
    else:
        assert next((root / "houseplan/archive").glob("*/storage/houseplan.config")).read_bytes() == payload


@pytest.mark.parametrize("language", UI_LANGUAGES)
async def test_menu_translations(hass, language):
    translated = await async_get_translations(hass, language, "config", {DOMAIN})
    prefix = f"component.{DOMAIN}.config."
    description = translated[prefix + "step.previous_data.description"]
    assert all("{" + key + "}" in description for key in ("spaces", "files", "modified", "warning"))
    for key in ("step.previous_data.title", "step.previous_data.menu_options.restore",
                "step.previous_data.menu_options.start_fresh", "error.previous_data_unreadable",
                "abort.previous_data_error", "abort.archive_failed", "abort.already_in_progress"):
        assert translated[prefix + key]


def _fail_second_rename(monkeypatch):
    rename = Path.rename
    calls = 0

    def fail_second(path, destination):
        nonlocal calls
        calls += 1
        if calls == 2:
            raise PermissionError("second rename failed")
        return rename(path, destination)

    monkeypatch.setattr(Path, "rename", fail_second)


async def test_archive_failure_never_creates_entry(hass, monkeypatch):
    root = _seed(hass)
    before = _active_bytes(root)
    result = await _choose(hass, await _init(hass), "start_fresh")
    _fail_second_rename(monkeypatch)
    result = await _finish(hass, result)
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "archive_failed"
    assert hass.config_entries.async_entries(DOMAIN) == []
    assert _active_bytes(root) == before and not (root / "houseplan/archive").exists()


async def test_active_entry_prevents_archive(hass):
    root = _seed(hass)
    result = await _choose(hass, await _init(hass), "start_fresh")
    entry = MockConfigEntry(domain=DOMAIN, data={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    before = _active_bytes(root)  # Setup is permitted to migrate its own stores.
    result = await _finish(hass, result)
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "single_instance_allowed"
    assert _active_bytes(root) == before and not (root / "houseplan/archive").exists()


async def test_concurrent_flow_is_refused(hass):
    root = _seed(hass)
    first = await _choose(hass, await _init(hass), "start_fresh")
    before = _snapshot(root)
    second = await _init(hass)
    assert second["type"] is FlowResultType.ABORT and second["reason"] == "already_in_progress"
    assert _snapshot(root) == before
    hass.config_entries.flow.async_abort(first["flow_id"])


async def test_inspection_failure_preserves_data(hass, monkeypatch):
    from custom_components.houseplan import config_flow

    root = _seed(hass)
    before = _snapshot(root)

    def cannot_inspect(config_dir):
        raise PermissionError("cannot enumerate data")

    monkeypatch.setattr(config_flow, "inspect_previous_data", cannot_inspect)
    result = await _init(hass)
    assert result["type"] is FlowResultType.ABORT and result["reason"] == "previous_data_error"
    assert _snapshot(root) == before
    assert hass.config_entries.async_entries(DOMAIN) == []
