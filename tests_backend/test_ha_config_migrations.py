"""#1015 canonical boundary on real HA Stores and ordinary I/O failures."""
import json
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace

import pytest

from custom_components.houseplan.core.plan_format import (
    CONFIG_MIGRATION_BACKUP,
    CONFIG_MIGRATION_PASSPORT,
)
from custom_components.houseplan.core.validation import ordinary_write_scope
from custom_components.houseplan.store import (
    HouseplanStore,
    async_migrate_scale,
    async_resolve_pending_pair,
    create_data,
)


@pytest.fixture(autouse=True)
def _allow_integration(enable_custom_integrations):
    yield


def empty_graph():
    return {"version": 1, "nodes": [], "edges": [], "rooms": [], "dependencies": []}


def source():
    return {"config": {"model_version": 11, "spaces": [{"id": "s", "title": "Floor",
                          "rooms": [], "wall_segments": [], "view_box": [0, 0, 1, 1],
                          "plan_graph": empty_graph()}],
                       "markers": [{"id": "lamp", "binding": "virtual", "display": "ripple"}],
                       "settings": {"future": [1, 2], "weather_entity": "weather.home"}}, "rev": 3,
            "future_wrapper": {"keep": True}}


def scalar_fixture():
    from custom_components.houseplan.core.graph_write import normalize_graph_config

    fixture = json.loads((Path(__file__).parents[1] / "test/fixtures/config-lifecycle/migration-v1.json").read_text())
    for example in [fixture, *fixture["variants"]]:
        before, expected = example["before"], example["expected"]
        # The shared v1 test vector starts before square-canvas migration.
        # Test all of its scalar rules on the already converted graph instead.
        supplied, drawn = before["config"]["spaces"][0], expected["config"]["spaces"][0]
        supplied.pop("aspect")
        supplied["view_box"] = drawn["view_box"]
        supplied["rooms"][0]["poly"] = drawn["rooms"][0]["poly"]
        for field in ("plan_aspect", "cell_cm"):
            if field in drawn:
                supplied[field] = drawn[field]
        for old_shape, shape in zip(supplied["decor"], drawn["decor"], strict=True):
            for axis in ("x", "y", "x1", "y1", "x2", "y2"):
                if axis in shape:
                    old_shape[axis] = shape[axis]
        before["layout"] = deepcopy(expected["layout"])
        for stage in (before, expected):
            stage["config"] = normalize_graph_config(stage["config"])
    return fixture


async def seed(hass, runtime=None):
    runtime = runtime or create_data(hass)
    await runtime.config_store.async_save(source())
    await runtime.store.async_save({"layout": {"lamp": {"s": "s", "x": 0.1, "y": 0.2}},
                                    "rev": 7, "future_metadata": {"keep": True}})
    return runtime


async def test_retained_scalar_does_not_rewrite_store_or_narrow_write_validation(hass):
    runtime = create_data(hass)
    config = {"model_version": 11, "spaces": [{"id": "s", "title": "Floor", "coordinate_version": 1,
                          "plan_graph": empty_graph(),
                          "decor": [{"id": "wide", "kind": "line", "width": 10_000}]}],
              "settings": {}}
    stored_config = {"config": config, "rev": 3}
    stored_layout = {"layout": {"keep": {"s": "s", "x": 0.1, "y": 0.2}}, "rev": 7}
    await runtime.config_store.async_save(deepcopy(stored_config))
    await runtime.store.async_save(deepcopy(stored_layout))

    async with runtime.write_lock:
        for _ in range(2):
            pair = await async_resolve_pending_pair(runtime)
            assert pair.config_data == stored_config
            assert pair.layout_data == stored_layout
    assert await runtime.config_store.async_load() == stored_config
    assert await runtime.store.async_load() == stored_layout
    candidate = deepcopy(config)
    candidate["spaces"][0]["title"] = "Updated floor"
    assert ordinary_write_scope(candidate, config).full


async def test_canonical_pair_persists_once_and_retains_original_snapshot(hass):
    runtime = await seed(hass)
    before_config = deepcopy(await runtime.config_store.async_load())
    before_layout = deepcopy(await runtime.store.async_load())
    async with runtime.write_lock:
        first = await async_resolve_pending_pair(runtime)
        second = await async_resolve_pending_pair(runtime)
    assert first.config_data == second.config_data and first.layout_data == second.layout_data
    assert first.config_data["rev"] == 4 and first.layout_data["rev"] == 7
    assert first.config_data["future_wrapper"] == {"keep": True}
    assert first.layout_data["future_metadata"] == {"keep": True}
    assert first.config_data["config"]["markers"][0]["display"] == "icon_ripple"
    assert first.layout_data["layout"]["lamp"]["y"] == 0.2
    backup = first.layout_data[CONFIG_MIGRATION_BACKUP]
    assert backup["config_data"] == before_config and backup["layout_data"] == before_layout
    assert first.layout_data[CONFIG_MIGRATION_PASSPORT]["version"] == 1
    assert "optimize_pending" not in first.layout_data


@pytest.mark.parametrize("half", ["intent", "config", "layout"])
async def test_failed_half_keeps_recoverable_original_and_next_load_finishes(hass, monkeypatch, half):
    runtime = await seed(hass)
    before = deepcopy(await runtime.config_store.async_load())
    real_save = HouseplanStore.async_save
    failed = False

    async def disk_failure(store, data):
        nonlocal failed
        match = ((half == "intent" and store.key == "houseplan.layout" and "optimize_pending" in data)
                 or (half == "config" and store.key == "houseplan.config")
                 or (half == "layout" and store.key == "houseplan.layout" and "optimize_pending" not in data))
        if match and not failed:
            failed = True
            raise OSError("ordinary disk failure")
        await real_save(store, data)

    monkeypatch.setattr(HouseplanStore, "async_save", disk_failure)
    async with runtime.write_lock:
        with pytest.raises(OSError):
            await async_resolve_pending_pair(runtime)
    if half != "layout":
        assert await runtime.config_store.async_load() == before
    if half != "intent":
        pending = (await runtime.store.async_load())["optimize_pending"]
        assert pending["final_metadata"][CONFIG_MIGRATION_BACKUP]["config_data"] == before
    async with runtime.write_lock:
        recovered = await async_resolve_pending_pair(runtime)
    assert recovered.config_data["rev"] == 4 and recovered.layout_data["rev"] == 7
    assert "optimize_pending" not in recovered.layout_data
    async with runtime.write_lock:
        again = await async_resolve_pending_pair(runtime)
    assert again.config_data == recovered.config_data and again.layout_data == recovered.layout_data


async def test_unknown_passport_keeps_durable_pair_unchanged(hass):
    runtime = await seed(hass)
    layout = await runtime.store.async_load()
    layout[CONFIG_MIGRATION_PASSPORT] = {"version": 999}
    await runtime.store.async_save(layout)
    before = deepcopy(await runtime.config_store.async_load()), deepcopy(await runtime.store.async_load())
    async with runtime.write_lock:
        with pytest.raises(ValueError, match="unsupported"):
            await async_resolve_pending_pair(runtime)
    assert (await runtime.config_store.async_load(), await runtime.store.async_load()) == before


async def test_coordinate_migration_keeps_independent_before_image_and_is_idempotent(hass):
    from custom_components.houseplan.plan_graph_source import load_source

    runtime = await seed(hass)
    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)
        converted = await async_migrate_scale(runtime, before)
        reread = await async_migrate_scale(runtime, await async_resolve_pending_pair(runtime))
    after = converted.config_data["config"]["spaces"][0]
    assert (after["coordinate_version"], after["cell_cm"]) == (1, 1)
    assert converted.layout_data["layout"]["lamp"] == {"s": "s", "x": .5, "y": 1.0}
    assert converted.config_data["rev"] == before.config_data["rev"] + 1
    assert converted.layout_data["rev"] == before.layout_data["rev"] + 1
    assert converted.layout_data[CONFIG_MIGRATION_BACKUP] == before.layout_data[CONFIG_MIGRATION_BACKUP]
    snapshot = await load_source(hass, converted.layout_data["scale_migration_backup"])
    assert snapshot["config"] == before.config_data["config"]
    assert snapshot["layout"] == before.layout_data["layout"]
    assert reread.config_data == converted.config_data
    assert reread.layout_data == converted.layout_data


def hosted_window(identity, tq, length, *, kind="wall", host_id="a"):
    return {
        "id": identity, "type": "window", "length": length, "angle": 0,
        "host": {"id": host_id, "kind": kind, "tq": tq},
    }


async def seed_opening_floor(hass, openings, *, cell=10, width=11, split_at=None):
    from custom_components.houseplan.core.plan_graph import project_graph_space

    stored = source()
    space = stored["config"]["spaces"][0]
    graph = empty_graph()
    points = {"a": (0, 0), "b": (width, 0), "c": (width, 20), "d": (0, 20)}
    outline = "abcd"
    if split_at is not None:
        points["q"] = (split_at, 0)
        outline = "aqbcd"
    graph["rooms"] = [{
        "room": "r", "edges": [{"kind": "wall", "id": node, "reverse": False} for node in outline],
    }]
    graph["edges"] = [
        {"kind": "wall", "id": start, "from": start, "to": end, "cm": 15}
        for start, end in zip(outline, outline[1:] + "a", strict=True)
    ]
    if any(opening["host"]["kind"] == "partition" for opening in openings):
        points.update(e=(0, 10), f=(width, 10))
        graph["edges"].append({"kind": "partition", "id": "p", "from": "e", "to": "f", "cm": 15})
    graph["edges"].sort(key=lambda edge: (edge["kind"], edge["id"]))
    graph["nodes"] = [{"id": node, "p": ["l", str(x), str(y)]} for node, (x, y) in points.items()]
    space.update(cell_cm=cell, rooms=[{"id": "r", "name": "Room"}], openings=openings)
    stored["config"]["spaces"][0] = project_graph_space(space, graph)["space"]
    runtime = create_data(hass)
    await runtime.config_store.async_save(stored)
    await runtime.store.async_save({"layout": {}, "rev": 7})
    return runtime


@pytest.mark.parametrize("numerator", [5, 6], ids=["start", "end"])
async def test_coordinate_migration_preserves_flush_window_after_rounding(hass, numerator):
    from custom_components.houseplan.core.pair_admission import admit_pair
    from custom_components.houseplan.core.validation import CONFIG_SCHEMA

    runtime = await seed_opening_floor(hass, [
        hosted_window("flush-window", [str(numerator), "11"], 0.041666667),
    ])
    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)
        CONFIG_SCHEMA(deepcopy(before.config_data["config"]))
        result = await async_migrate_scale(runtime, before)
    assert result.coordinate_failure is None
    config, layout = result.config_data["config"], result.layout_data["layout"]
    space = config["spaces"][0]
    window, = space["openings"]
    source_window, = before.config_data["config"]["spaces"][0]["openings"]
    assert space["coordinate_version"] == 1
    assert window == {
        **source_window, "x": pytest.approx(numerator * 10 / 240), "length": pytest.approx(100 / 240, abs=1e-12),
    }
    assert admit_pair(config, layout) == (config, layout)


async def test_coordinate_migration_logs_outside_opening_and_retains_source(hass, caplog):
    runtime = await seed_opening_floor(hass, [hosted_window("flush-window", ["6", "11"], 0.042)])
    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)
        result = await async_migrate_scale(runtime, before)
    assert result.coordinate_failure == "source_invalid"
    assert await runtime.config_store.async_load() == before.config_data
    assert await runtime.store.async_load() == before.layout_data
    warning, = [message for message in caplog.messages if "plan upgrade refused" in message]
    assert "wall opening must fit inside its host" in warning
    assert "flush-window" in warning


@pytest.mark.parametrize("current", [False, True], ids=["historical-fit", "current-host"])
async def test_geometry_diagnostic_is_admin_repair_detail(hass, current):
    from homeassistant.helpers import issue_registry

    from custom_components.houseplan.repairs import (
        PLAN_UPGRADE_ISSUE,
        report_plan_upgrade,
    )
    from custom_components.houseplan.websocket_api import ws_config_get

    runtime = await seed_opening_floor(hass, [
        hosted_window("full-window-id", ["6", "11"], 0.041666667 if current else 0.042),
    ])
    if current:
        async with runtime.write_lock:
            legacy = await async_resolve_pending_pair(runtime)
            converted = await async_migrate_scale(runtime, legacy)
        original = deepcopy(converted.config_data)
        original["config"]["spaces"][0]["openings"][0]["host"]["id"] = "missing-wall"
        await runtime.config_store.async_save(original)
    else:
        original = await runtime.config_store.async_load()
    original_layout = await runtime.store.async_load()

    active = await entry_runtime(hass)
    assert active.coordinate_recovery == "source_invalid"
    registry = issue_registry.async_get(hass)
    repair = registry.async_get_issue("houseplan", PLAN_UPGRADE_ISSUE)
    assert repair.translation_key == ("plan_upgrade_opening_host_fault" if current else "plan_upgrade_opening_fit")
    assert repair.translation_placeholders["id"] == "full-window-id"
    assert repair.translation_placeholders["host"] == ("missing-wall" if current else "a")
    assert await active.config_store.async_load() == original
    assert await active.store.async_load() == original_layout
    connection = Connection(admin=False)
    await ws_config_get.__wrapped__(hass, connection, {"id": 1})
    assert connection.result is None
    assert connection.error[0] == "coordinate_recovery_required"
    assert "full-window-id" not in repr(connection.error)
    report_plan_upgrade(hass, None)
    assert registry.async_get_issue("houseplan", PLAN_UPGRADE_ISSUE) is None


@pytest.mark.parametrize("kind", ["wall", "partition", "split-wall"])
async def test_coordinate_migration_preserves_touching_windows(hass, kind):
    from custom_components.houseplan.core.pair_admission import admit_pair
    from custom_components.houseplan.core.validation import CONFIG_SCHEMA

    if kind == "split-wall":
        # The touching point is inside the second atom. The first window
        # extends across the join and must retain that part of its width.
        hosts = [("a", ["4", "5"]), ("q", ["11", "35"])]
    elif kind == "partition":
        hosts = [("p", ["1", "3"]), ("p", ["3", "5"])]
    else:
        hosts = [("a", ["1", "3"]), ("a", ["3", "5"])]
    host_kind = "partition" if kind == "partition" else "wall"
    openings = [
        hosted_window(f"window-{i}", tq, 0.066666667, kind=host_kind, host_id=host)
        for i, (host, tq) in enumerate(hosts)
    ]
    # Deliberately save the windows in reverse spatial order.
    runtime = await seed_opening_floor(hass, openings[::-1], cell=5, width=60,
                                       split_at=25 if kind == "split-wall" else None)
    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)
        CONFIG_SCHEMA(deepcopy(before.config_data["config"]))
        result = await async_migrate_scale(runtime, before)
    assert result.coordinate_failure is None
    config, layout = result.config_data["config"], result.layout_data["layout"]
    windows = config["spaces"][0]["openings"]
    source_windows = before.config_data["config"]["spaces"][0]["openings"]
    for window, original in zip(windows, source_windows, strict=True):
        assert window == {
            **original, "x": pytest.approx(original["x"] * 5), "y": pytest.approx(original["y"] * 5),
            "length": pytest.approx(80 / 240, abs=1e-12),
        }
    assert admit_pair(config, layout) == (config, layout)


async def test_coordinate_migration_logs_overlapping_windows_and_retains_source(hass, caplog):
    runtime = await seed_opening_floor(hass, [
        hosted_window("window-0", ["1", "3"], 0.066666667),
        hosted_window("window-1", ["3", "5"], 0.067),
    ], cell=5, width=60)
    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)
        result = await async_migrate_scale(runtime, before)
    assert result.coordinate_failure == "source_invalid"
    assert await runtime.config_store.async_load() == before.config_data
    assert await runtime.store.async_load() == before.layout_data
    warning, = [message for message in caplog.messages if "plan upgrade refused" in message]
    assert "wall openings must not overlap" in warning
    assert "window-1" in warning


async def test_coordinate_migration_interrupted_after_config_resumes_only_once(hass, monkeypatch):
    class Interrupted(BaseException):
        """Stop the writer before its normal retry/rollback path."""

    runtime = await seed(hass)
    real_save = HouseplanStore.async_save

    async def interrupt(store, payload):
        if "scale_migration_backup" in payload and "optimize_pending" not in payload:
            raise Interrupted
        await real_save(store, payload)

    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)
        with monkeypatch.context() as patch:
            patch.setattr(HouseplanStore, "async_save", interrupt)
            with pytest.raises(Interrupted):
                await async_migrate_scale(runtime, before)
        assert (await runtime.config_store.async_load())["rev"] == before.config_data["rev"] + 1
        pending = (await runtime.store.async_load())["optimize_pending"]
        assert pending["kind"] == "scale_migration"
        recovered = await async_migrate_scale(runtime, await async_resolve_pending_pair(runtime))
    assert recovered.config_data["rev"] == before.config_data["rev"] + 1
    assert recovered.layout_data["rev"] == before.layout_data["rev"] + 1
    assert recovered.layout_data["layout"]["lamp"] == {"s": "s", "x": .5, "y": 1.0}
    assert recovered.layout_data["scale_migration_backup"] == pending["scale_source"]
    assert "optimize_pending" not in recovered.layout_data


@pytest.mark.parametrize("half", ["config", "layout"])
async def test_coordinate_migration_rolls_back_both_halves_exactly(hass, monkeypatch, half):
    runtime = await seed(hass)
    async with runtime.write_lock:
        await async_resolve_pending_pair(runtime)
        stored = await runtime.store.async_load()
        stored["layout"]["lamp"]["x"] = 0.100000000001  # near lattice, rollback must not snap
        await runtime.store.async_save(stored)
        before = await async_resolve_pending_pair(runtime)
        real_save = HouseplanStore.async_save
        attempts = 0

        async def fail_target(store, payload):
            nonlocal attempts
            config = payload.get("config") or {}
            target_config = any(space.get("coordinate_version") for space in config.get("spaces", []))
            target_layout = "scale_migration_backup" in payload and "optimize_pending" not in payload
            if (half == "config" and target_config) or (half == "layout" and target_layout):
                attempts += 1
                raise OSError("disk failure")
            await real_save(store, payload)

        monkeypatch.setattr(HouseplanStore, "async_save", fail_target)
        await async_migrate_scale(runtime, before)
        assert attempts == 2  # initial write and journal retry
        assert await runtime.config_store.async_load() == before.config_data
        assert await runtime.store.async_load() == before.layout_data
        monkeypatch.setattr(HouseplanStore, "async_save", real_save)
        recovered = await async_migrate_scale(runtime, await async_resolve_pending_pair(runtime))
    assert recovered.layout_data["layout"]["lamp"]["y"] == 1.0
    assert "optimize_pending" not in recovered.layout_data


async def test_coordinate_migration_invalid_candidate_never_starts_a_write(hass, monkeypatch):
    from custom_components.houseplan.core.historical import scale_migration

    runtime = await seed(hass)
    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)

        def invalid(*_args):
            raise ValueError("unrepresentable input")

        async def reject_write(*_args):
            pytest.fail("invalid coordinate candidate must not write either store")

        monkeypatch.setattr(scale_migration, "normalize_pair", invalid)
        monkeypatch.setattr(HouseplanStore, "async_save", reject_write)
        result = await async_migrate_scale(runtime, before)
        assert result.coordinate_failure == "source_invalid"
        assert result.config_data is before.config_data and result.layout_data is before.layout_data


async def test_1848_unavailable_recovery_snapshot_does_not_replace_the_source(hass, monkeypatch):
    from custom_components.houseplan import plan_graph_source

    active = await seed(hass)
    async with active.write_lock:
        before = await async_resolve_pending_pair(active)

        async def unwriteable(*_args):
            raise OSError("no space left")

        monkeypatch.setattr(plan_graph_source, "save_source", unwriteable)
        refused = await async_migrate_scale(active, before)
    assert refused.coordinate_failure == "snapshot_unavailable"
    assert await active.config_store.async_load() == before.config_data
    assert await active.store.async_load() == before.layout_data


class Connection:
    def __init__(self, admin=True):
        self.user = SimpleNamespace(id="migration-admin", is_admin=admin, is_owner=False)
        self.result = self.error = None

    def send_result(self, _id, result):
        self.result = result

    def send_error(self, _id, code, message):
        self.error = code, message


async def entry_runtime(hass):
    from pytest_homeassistant_custom_component.common import MockConfigEntry

    from custom_components.houseplan.const import DOMAIN

    entry = MockConfigEntry(domain=DOMAIN, data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry.runtime_data


async def recovery_export(hass, connection):
    from custom_components.houseplan.websocket_api import ws_export_create
    await ws_export_create.__wrapped__(hass, connection, {
        "id": 1, "kind": "full", "migration_source": True, "card_version": "test",
    })


async def test_1848_unconvertible_pair_is_never_viewed_as_current_and_can_be_recovered(hass):
    from custom_components.houseplan.websocket_api import ws_config_get, ws_export_create

    original = create_data(hass)
    config = {"config": {"model_version": 11, "spaces": [{"id": "f1", "title": "First", "rooms": [],
                                      "plan_graph": empty_graph(), "coordinate_version": 2}]}, "rev": 3}
    layout = {"layout": {}, "rev": 5}
    await original.config_store.async_save(config)
    await original.store.async_save(layout)
    active = await entry_runtime(hass)
    assert active.coordinate_recovery == "source_invalid"

    view = Connection()
    await ws_config_get.__wrapped__(hass, view, {"id": 1})
    assert view.result is None and view.error[0] == "coordinate_recovery_required"
    with pytest.raises(OSError, match="coordinate recovery"):
        await active.config_store.async_save({"config": {"spaces": []}, "rev": 4})
    with pytest.raises(OSError, match="coordinate recovery"):
        await active.store.async_save({"layout": {}, "rev": 6})

    message = {"id": 1, "kind": "full", "migration_source": True, "migration_source_kind": "scale"}
    denied = Connection(admin=False)
    await ws_export_create.__wrapped__(hass, denied, message)
    assert denied.result is None and denied.error[0] == "unauthorized"
    admin = Connection()
    await ws_export_create.__wrapped__(hass, admin, message)
    assert admin.error is None
    assert admin.result["document"] == {
        "format": "houseplan-coordinate-recovery", "version": 1, "reason": "source_invalid",
        "config_data": config, "layout_data": layout,
    }
    assert await active.config_store.async_load() == config
    assert await active.store.async_load() == layout
    # Simulate the documented offline restoration of a verified old pair.
    # A new runtime must retry conversion, not retain a stale process flag.
    from custom_components.houseplan.const import DOMAIN

    entry, = hass.config_entries.async_entries(DOMAIN)
    await seed(hass, original)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    view = Connection()
    await ws_config_get.__wrapped__(hass, view, {"id": 1})
    assert view.error is None
    assert view.result["config"]["spaces"][0]["coordinate_version"] == 1
    assert view.result["rev"] > config["rev"]


async def test_1848_only_the_current_client_can_create_the_first_space(hass):
    from custom_components.houseplan.websocket_api import ws_config_set

    active = await entry_runtime(hass)
    message = {"id": 1, "expected_rev": 0, "config": {
        "spaces": [{"id": "f1", "title": "First", "view_box": [0, 0, 1, 1], "rooms": []}],
        "markers": [], "settings": {},
    }}
    old = Connection()
    await ws_config_set.__wrapped__(hass, old, message)
    assert old.result is None and old.error[0] == "invalid_format"
    assert "coordinate_api" in old.error[1]
    assert await active.config_store.async_load() is None

    message["coordinate_api"] = 1
    message["config"]["spaces"][0]["coordinate_version"] = 1
    new = Connection()
    await ws_config_set.__wrapped__(hass, new, message)
    assert new.error is None
    stored = await active.config_store.async_load()
    assert stored["config"]["spaces"][0]["coordinate_version"] == stored["config"]["spaces"][0]["cell_cm"] == 1


async def test_coordinate_migration_source_export_returns_pre_scale_pair_for_admin(hass):
    from custom_components.houseplan.websocket_api import ws_export_create

    runtime = await seed(hass, await entry_runtime(hass))
    async with runtime.write_lock:
        before = await async_resolve_pending_pair(runtime)
        after = await async_migrate_scale(runtime, before)
    message = {"id": 1, "kind": "full", "migration_source": True,
               "migration_source_kind": "scale", "card_version": "test"}
    denied = Connection(admin=False)
    await ws_export_create.__wrapped__(hass, denied, message)
    assert denied.error[0] == "unauthorized" and denied.result is None
    admin = Connection()
    await ws_export_create.__wrapped__(hass, admin, message)
    assert admin.error is None
    assert admin.result["document"]["payload"] == {
        "config": before.config_data["config"], "layout": before.layout_data["layout"],
    }
    assert await runtime.config_store.async_load() == after.config_data
    assert await runtime.store.async_load() == after.layout_data


async def test_original_snapshot_exports_exact_pair_read_only_and_reimports_normally(hass):
    from custom_components.houseplan.import_export import create_preview
    from custom_components.houseplan.websocket_api import ws_import_apply

    runtime = await seed(hass, await entry_runtime(hass))
    original_config = deepcopy(await runtime.config_store.async_load())
    original_layout = deepcopy(await runtime.store.async_load())
    async with runtime.write_lock:
        await async_resolve_pending_pair(runtime)
    before = deepcopy(await runtime.config_store.async_load()), deepcopy(await runtime.store.async_load())
    connection = Connection()
    await recovery_export(hass, connection)
    assert connection.error is None
    document = connection.result["document"]
    assert document["export_version"] == 1 and document["model_version"] == 11
    assert document["payload"] == {"config": original_config["config"], "layout": original_layout["layout"]}
    assert (await runtime.config_store.async_load(), await runtime.store.async_load()) == before
    response = create_preview(runtime, json.dumps(document).encode(), owner_id=connection.user.id,
        duplicate_policy="skip", current_config_data=before[0], current_layout_data=before[1],
        config_root=Path(hass.config.path("")))
    applied = Connection()
    await ws_import_apply.__wrapped__(hass, applied, {
        "id": 2, "token": response["token"], "expected_config_rev": response["expected_config_rev"],
        "expected_layout_rev": response["expected_layout_rev"], "confirm_missing_content": True,
    })
    assert applied.error is None and applied.result["ok"]
    saved = await runtime.config_store.async_load()
    assert saved["config"]["markers"][0]["display"] == "icon_ripple"
    assert "aspect" not in saved["config"]["spaces"][0]
    assert saved["config"]["spaces"][0]["coordinate_version"] == 1
    assert (await runtime.store.async_load())["layout"]["lamp"]["y"] == 0.2 * 5


@pytest.mark.parametrize("mixed", [False, True])
async def test_old_half_intent_can_be_exported_for_rollback_but_is_not_imported(hass, mixed):
    from custom_components.houseplan.import_export import ImportFailure, parse_document

    runtime = await entry_runtime(hass)
    original = source()
    del original["config"]["model_version"]
    floor = original["config"]["spaces"][0]
    del floor["plan_graph"]
    original["config"]["markers"][0]["space"] = "s"
    # The historical writer saved config first, leaving positions in the old frame.
    floor["view_box"] = [0, 0, 1, 1]
    layout = {"lamp": {"s": "s", "x": 0.1, "y": 0.2}}
    pending = {"s": 2}
    if mixed:
        original["config"]["spaces"].append({"id": "still", "title": "Still old", "aspect": 0.5,
            "view_box": [0, 0, 1, 1], "rooms": [], "cell_cm": 5})
        original["config"]["markers"].append({"id": "second", "binding": "virtual", "space": "still"})
        layout["second"] = {"s": "still", "x": 0.2, "y": 0.3}
        pending["still"] = 0.5
    original_layout = {"layout": layout, "rev": 7, "geom_pending": pending}
    await runtime.store.async_save({"layout": {}, "rev": 1, CONFIG_MIGRATION_BACKUP: {
        "version": 1, "config_data": original, "layout_data": original_layout,
    }})
    before = deepcopy(await runtime.config_store.async_load()), deepcopy(await runtime.store.async_load())
    exported = Connection()
    await recovery_export(hass, exported)
    assert exported.error is None
    document = exported.result["document"]
    assert document["payload"]["layout"]["lamp"]["y"] == 0.35
    assert "aspect" not in document["payload"]["config"]["spaces"][0]
    if mixed:
        assert document["payload"]["config"]["spaces"][1]["aspect"] == 0.5
        assert document["payload"]["layout"]["second"]["x"] == 0.2
    with pytest.raises(ImportFailure) as error:
        parse_document(json.dumps(document).encode())
    assert error.value.code == "obsolete_plan_format"
    assert (await runtime.config_store.async_load(), await runtime.store.async_load()) == before


@pytest.mark.parametrize("snapshot", [None, {}, {"version": 2},
    {"version": 1, "config_data": {"config": []}, "layout_data": {}}])
async def test_missing_or_corrupt_source_snapshot_fails_without_store_change(hass, snapshot):
    runtime = await entry_runtime(hass)
    await runtime.store.async_save({"layout": {}, "rev": 1, CONFIG_MIGRATION_BACKUP: snapshot})
    before = deepcopy(await runtime.config_store.async_load()), deepcopy(await runtime.store.async_load())
    connection = Connection()
    await recovery_export(hass, connection)
    assert connection.result is None and connection.error[0] == "invalid_config"
    assert (await runtime.config_store.async_load(), await runtime.store.async_load()) == before


async def test_reader_cannot_export_previous_hidden_source_data(hass):
    await entry_runtime(hass)
    connection = Connection(False)
    await recovery_export(hass, connection)
    assert connection.result is None and connection.error[0] == "unauthorized"


async def test_recovery_export_rechecks_permission_after_worker_await(hass, monkeypatch):
    runtime = await seed(hass, await entry_runtime(hass))
    async with runtime.write_lock:
        await async_resolve_pending_pair(runtime)
    connection = Connection()
    real_job = hass.async_add_executor_job

    async def lose_permission(*args):
        result = await real_job(*args)
        connection.user.is_admin = False
        return result

    monkeypatch.setattr(hass, "async_add_executor_job", lose_permission)
    await recovery_export(hass, connection)
    assert connection.result is None and connection.error[0] == "unauthorized"


async def test_native_load_oracle_is_the_real_durable_store_result(hass):
    fixture = scalar_fixture()
    runtime = create_data(hass)
    await runtime.config_store.async_save({"config": fixture["before"]["config"], "rev": 3})
    await runtime.store.async_save({"layout": fixture["before"]["layout"], "rev": 7})
    async with runtime.write_lock:
        pair = await async_resolve_pending_pair(runtime)
    assert pair.config_data["config"] == fixture["expected"]["config"]
    assert pair.layout_data["layout"] == fixture["expected"]["layout"]
    assert pair.config_data["rev"] == 4 and pair.layout_data["rev"] == 7
    async with runtime.write_lock:
        reread = await async_resolve_pending_pair(runtime)
    assert reread.config_data == pair.config_data and reread.layout_data == pair.layout_data


@pytest.mark.parametrize("case", ["canonical-overrides", "largest-old-sizes", "glow-enabled"])
async def test_native_scalar_variants_are_the_real_server_result(hass, case):
    fixture = scalar_fixture()
    variant = next(item for item in fixture["variants"] if item["id"] == case)
    runtime = create_data(hass)
    await runtime.config_store.async_save({"config": variant["before"]["config"], "rev": 3})
    await runtime.store.async_save({"layout": variant["before"]["layout"], "rev": 7})
    async with runtime.write_lock:
        pair = await async_resolve_pending_pair(runtime)
        reread = await async_resolve_pending_pair(runtime)
    assert pair.config_data["config"] == variant["expected"]["config"]
    assert pair.layout_data["layout"] == variant["expected"]["layout"]
    assert pair.config_data == reread.config_data and pair.layout_data == reread.layout_data


@pytest.mark.parametrize("kind,plan_only,archive", [("full", False, False),
    ("space", False, False), ("space", True, False), ("full", False, True)])
async def test_graph_json_and_full_zip_follow_same_scalar_chain(hass, tmp_path, kind, plan_only, archive):
    from custom_components.houseplan.backup_archive import build_archive, read_archive
    from custom_components.houseplan.import_export import (
        _project_plan_only_space,
        create_export,
        parse_document,
    )

    fixture = scalar_fixture()
    runtime = create_data(hass)
    document, _ = create_export(runtime, {"config": fixture["expected"]["config"]},
        {"layout": fixture["expected"]["layout"]}, kind=kind, space_id="f1" if kind == "space" else None,
        plan_only=plan_only, card_version="test", config_root=tmp_path)
    # Genuine old-form input, not a changed implementation. Keep the existing
    # transfer/placement/content manifests while restoring old scalar fields.
    old = deepcopy(fixture["before"]["config"])
    old.pop("model_version")
    if kind == "space":
        old.pop("settings", None)
    if plan_only:
        projected = _project_plan_only_space(old["spaces"][0])
        old = {"spaces": [projected], "markers": []}
    document["payload"]["config"] = old
    document["payload"]["layout"] = {} if plan_only else fixture["before"]["layout"]
    if archive:
        path = tmp_path / "old.zip"
        build_archive(path, document, tmp_path, {})
        target = tmp_path / "restored"
        target.mkdir()
        parsed = read_archive(path, target).document
    else:
        parsed = parse_document(json.dumps(document).encode())
    space = parsed["payload"]["config"]["spaces"][0]
    assert "aspect" not in space and "plan_scale" not in space
    assert space["plan_scale_x"] == space["plan_scale_y"] == 2
    assert space["decor"][0]["width_cm"] == 2.4
    assert space["decor"][1]["size_cm"] == 36
    if not plan_only:
        assert parsed["payload"]["config"]["future_root"] == {"keep": True}
    if not plan_only:
        marker = parsed["payload"]["config"]["markers"][0]
        assert marker["display"] == "icon_ripple" and marker["tap_action"] == "toggle"
        assert marker["vacuum"]["trail_mode"] == "never"
        assert parsed["payload"]["layout"]["d_lamp"]["y"] == 0.4
    reparsed = parse_document(json.dumps(parsed).encode())
    assert reparsed["payload"] == parsed["payload"]


@pytest.mark.parametrize("bad", ["width", "width_cm", "size", "scale", "size_cm", "trail", "trail_mode",
    "plan_scale", "plan_scale_x", "glow_enabled", "room_glow", "bg_mode", "weather_type", "weather_bound"])
def test_old_alias_decoder_does_not_bypass_independent_strict_scalar_validation(tmp_path, bad):
    from custom_components.houseplan.import_export import ImportFailure, parse_document

    fixture = scalar_fixture()
    config = fixture["before"]["config"]
    space = config["spaces"][0]
    if bad in {"width", "width_cm"}:
        space["decor"][0][bad] = 0
    elif bad in {"size", "scale", "size_cm"}:
        space["decor"][1][bad] = "xxl" if bad == "size" else 0
    elif bad in {"trail", "trail_mode"}:
        config["markers"][0]["vacuum"][bad] = "corrupt"
    elif bad in {"plan_scale", "plan_scale_x"}:
        space[bad] = 0
    elif bad == "glow_enabled":
        space["settings"][bad] = "false"
    elif bad == "room_glow":
        space["rooms"][0]["settings"]["glow"] = "false"
    elif bad.startswith("weather_"):
        config["settings"]["weather_entity"] = 123 if bad == "weather_type" else "x" * 501
    else:
        config["settings"]["bg_mode"] = "corrupt"
    document = {"format": "houseplan-export", "export_version": 1, "kind": "full", "model_version": 11,
                "payload": {"config": config, "layout": fixture["before"]["layout"]},
                "placement_manifest": [], "content_manifest": []}
    with pytest.raises(ImportFailure) as error:
        parse_document(json.dumps(document).encode())
    assert error.value.code == "invalid_config"
