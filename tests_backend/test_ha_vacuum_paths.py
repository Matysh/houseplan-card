"""#872 real HA API/executor/store owners, offline deterministic providers."""
from __future__ import annotations

import asyncio
import copy
import json
from dataclasses import replace
from types import SimpleNamespace

import pytest
from homeassistant.components.camera import Camera
from homeassistant.components.camera.const import DATA_COMPONENT
from homeassistant.helpers.entity_component import EntityComponent

from custom_components.houseplan import vacuum_path_collector as module
from custom_components.houseplan.trails import TrailBook, TrailRecorder
from custom_components.houseplan.vacuum_paths import snapshot


@pytest.fixture(autouse=True)
def custom_integrations(enable_custom_integrations):
    yield


async def settle(predicate):
    for _ in range(200):
        if predicate():
            return
        await asyncio.sleep(0.001)
    assert predicate(), "background provider did not settle"


class Clock:
    def __init__(self):
        self.now = 0.0
        self.timers = []

    def schedule(self, _hass, delay, callback):
        entry = [self.now + delay, callback, True]
        self.timers.append(entry)
        return lambda: entry.__setitem__(2, False)

    def tick(self, seconds):
        self.now += seconds
        for entry in list(self.timers):
            if entry[2] and entry[0] <= self.now:
                entry[2] = False
                entry[1](None)


def context(**patch):
    original = module.PathContext("camera.map", "vacuum.robot", "floor",
                                  (("m", "route", "generation"),), True, True, "dreame_vacuum")
    return replace(original, **patch)


def payload(path=None, **fields):
    return json.dumps({"version": 2, "map_id": 1, "saved_map_id": 36,
                       "map_index": 1, "frame_id": 1,
                       "path": path if path is not None else [[1, 0, 0, 100, 0]], **fields})


async def test_public_camera_bridge_only_exact_current_camera_and_no_resources(hass):
    import logging

    class MapCamera(Camera):
        _attr_name = "Map"
        map_index = 0
        def __init__(self):
            super().__init__()
            self.calls = []

        async def map_data_string(self, *, include_resources):
            self.calls.append(include_resources)
            return payload()

    component = EntityComponent(logging.getLogger(__name__), "camera", hass)
    hass.data[DATA_COMPONENT] = component
    camera = MapCamera()
    await component.async_add_entities([camera])
    collector = module.PathCollector(hass, lambda *_: None, lambda *_: None)
    assert await collector._read_camera(camera.entity_id) == payload()
    assert camera.calls == [False]
    camera.map_index = 1
    with pytest.raises(module.PathRejected, match="unsupported"):
        await collector._read_camera(camera.entity_id)
    assert camera.calls == [False]
    collector.close()


async def test_native_empty_min_interval_active_poll_and_three_final_attempts(hass, monkeypatch):
    clock, calls, accepted = Clock(), [], []
    monkeypatch.setattr(module, "async_call_later", clock.schedule)
    async def read(_source):
        calls.append(clock.now)
        return payload([]) if len(calls) == 1 else payload(frame_id=len(calls))
    collector = module.PathCollector(hass, lambda *x: accepted.append(x), lambda *_: None,
                                     read, lambda: clock.now)
    collector.refresh([context()])
    clock.tick(0)
    await settle(lambda: len(calls) == 1 and collector.leases[("camera.map", "vacuum.robot")].task is None)
    for _ in range(100):
        collector.observe(context())
    clock.tick(9)
    assert calls == [0]
    clock.tick(1)
    await settle(lambda: len(accepted) == 2)
    assert accepted[0][1].paths == [] and accepted[1][2] is True
    clock.tick(30)
    await settle(lambda: len(calls) == 3 and len(accepted) == 3)
    collector.observe(context(moving=False))
    clock.tick(10)
    await settle(lambda: len(calls) == 4 and len(accepted) == 4)
    clock.tick(10)
    await settle(lambda: len(calls) == 5 and len(accepted) == 5)
    clock.tick(25)
    await settle(lambda: len(calls) == 6 and len(accepted) == 6)
    clock.tick(500)
    assert calls == [0, 10, 40, 50, 60, 85]
    assert all(b - a >= 10 for a, b in zip(calls, calls[1:], strict=False))
    assert not any(value.final for _, value, _ in accepted)
    collector.close()


async def test_timeout_keeps_physical_lease_across_reload_and_discards_old_owner(hass, monkeypatch):
    clock, calls, old_accept, new_accept = Clock(), [], [], []
    monkeypatch.setattr(module, "async_call_later", clock.schedule)
    monkeypatch.setattr(module, "TIMEOUT_S", 0.01)
    pending = asyncio.get_running_loop().create_future()
    async def read(_source):
        calls.append(clock.now)
        return await pending if len(calls) == 1 else payload()
    old = module.PathCollector(hass, lambda *x: old_accept.append(x), lambda *_: None,
                               read, lambda: clock.now)
    old.refresh([context()])
    clock.tick(0)
    await settle(lambda: len(calls) == 1)
    await asyncio.sleep(0.02)
    old.close()
    new = module.PathCollector(hass, lambda *x: new_accept.append(x), lambda *_: None,
                               read, lambda: clock.now)
    new.refresh([context(markers=(("m", "route", "next-generation"),))])
    clock.tick(30)
    await asyncio.sleep(0.02)
    assert len(calls) == 1, "wrapper timeout/unload must not free an underlying camera operation"
    pending.set_result(payload())
    await settle(lambda: len(calls) == 2 and len(new_accept) == 1)
    assert not old_accept
    assert new_accept[0][0].markers[0][2] == "next-generation"
    assert new_accept[0][2] is True, "first exact snapshot needs no local reset"
    new.close()


async def test_attribute_provider_gaps_reset_and_unavailable_late_result(hass, monkeypatch):
    clock, accepted = Clock(), []
    monkeypatch.setattr(module, "async_call_later", clock.schedule)
    collector = module.PathCollector(hass, lambda *x: accepted.append(x), lambda *_: None,
                                     clock=lambda: clock.now)
    current = context(platform="xiaomi_cloud_map_extractor")
    collector.observe(current, attribute_path=[])
    await settle(lambda: collector.leases[(current.source, current.vacuum)].task is None)
    collector.observe(current, attribute_path={"path": [[0, 0], [1, 1], [True, 0], [10, 10], [11, 11]]})
    await settle(lambda: len(accepted) == 2)
    assert accepted[0][1].paths == []
    assert accepted[1][1].paths == [[[0, 0], [1, 1]], [[10, 10], [11, 11]]]
    assert accepted[1][2] is True
    collector.observe(current, attribute_path=[[0, 0], [2, 2]])
    collector.observe(replace(current, available=False))
    await settle(lambda: collector.leases[(current.source, current.vacuum)].task is None)
    assert len(accepted) == 2
    collector.close()


def test_full_snapshot_book_lifecycle_budget_restart_and_private_projection():
    from custom_components.houseplan.vacuum_paths import public_trails
    book = TrailBook()
    run, _ = book.ensure_run("m", "floor", 1, "route", "camera.map")
    generation = run["_generation"]
    value = snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [100, 0]], [[100, 10], [0, 10]]], "map", 1)
    assert book.on_snapshot("m", value, 2, "route", "floor", generation, False)
    assert run["quality"]["reason"] == "ok" and run["paths"] == value.paths
    assert not book.on_snapshot("m", value, 2, "route", "floor", generation, True)
    assert run["points"] == [[100, 10], [0, 10]]
    assert not book.on_snapshot("m", value, 3, "route", "floor", generation, True)
    book.on_point("m", "floor", 999, 999, 4, "route", "camera.map")
    assert run["paths"] == value.paths, "sampled reserve must never mutate the native endpoint"
    assert run["points"] == value.paths[-1], "downgrade retains a native contiguous fragment"
    assert book.path_reason("m", "stale")
    public = public_trails(book.data)
    assert public["m"]["current"]["quality"]["source"] == "native"
    assert "camera.map" not in json.dumps(public) and "_generation" not in json.dumps(public)
    restarted = TrailBook(copy.deepcopy(book.data))
    fresher = snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [200, 0]]], "map", 2)
    assert restarted.on_snapshot("m", fresher, 5, "route", "floor", generation, False)
    restarted.end_run("m", 6)
    new, resumed = restarted.ensure_run("m", "floor", 7, "route", "camera.map")
    assert resumed and new["_generation"] == generation
    restarted.end_run("m", 8)
    new, _ = restarted.ensure_run("m", "floor", 1810, "route", "camera.map")
    assert new is restarted.data["m"]["current"] and new["_generation"] == generation
    assert new["paths"] == fresher.paths and "previous" not in restarted.data["m"]
    # A repeated digest/revision also returns False without the generation guard.
    # Use a new snapshot and prove that only its generation determines acceptance.
    late = snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [300, 0]]], "map", 3)
    before = copy.deepcopy(restarted.data)
    assert not restarted.on_snapshot("m", late, 1811, "route", "floor", "foreign-generation", True)
    assert restarted.data == before, "a foreign generation must leave the stored run unchanged"
    assert restarted.on_snapshot("m", late, 1811, "route", "floor", generation, True)
    assert new["paths"] == late.paths
    restarted.delete("m")
    assert not restarted.on_snapshot("m", late, 1812, "route", "floor", new["_generation"], True)
    assert not restarted._counts


@pytest.mark.parametrize("restart", [False, True], ids=["live", "json-restart"])
def test_full_snapshot_book_lifecycle_late_predelete_reply_cannot_overwrite_new_run(restart):
    """#974: matching marker/route/map/source cannot grant an old read a new run."""
    book = TrailBook()
    old, _ = book.ensure_run("m", "floor", 1, "route", "camera.map")
    old_generation = old["_generation"]
    initial = snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [100, 0]]], "map", 1)
    assert book.on_snapshot("m", initial, 2, "route", "floor", old_generation, True)
    assert book.delete("m")
    assert "m" not in book.data

    current, resumed = book.ensure_run("m", "floor", 3, "route", "camera.map")
    generation = current["_generation"]
    assert not resumed and generation != old_generation
    fresh = snapshot("dreame", "tasshack-2.0.2", [[[10, 10], [200, 10]]], "map", 2)
    assert book.on_snapshot("m", fresh, 4, "route", "floor", generation, True)
    if restart:
        book = TrailBook(json.loads(json.dumps(book.data)))
    before = copy.deepcopy(book.data)

    # Higher revision and different geometry avoid duplicate/stale-frame refusals.
    late = snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [999, 999]]], "map", 3)
    assert not book.on_snapshot("m", late, 5, "route", "floor", old_generation, True)
    assert book.data == before, "a deleted run's reply must not alter its replacement"
    assert book.on_snapshot("m", late, 5, "route", "floor", generation, True)
    assert book.data["m"]["current"]["paths"] == late.paths


def test_restart_sampled_run_retains_history_without_an_unobserved_connector():
    book = TrailBook()
    book.on_point("m", "floor", 0, 0, 1)
    book.on_point("m", "floor", 1, 1, 2)
    restored = TrailBook(json.loads(json.dumps(book.data)))
    restored.on_point("m", "floor", 100, 100, 3)
    restored.on_point("m", "floor", 101, 101, 4)
    assert restored.data["m"]["current"]["paths"] == [[[0, 0], [1, 1]], [[100, 100], [101, 101]]]
    assert "previous" not in restored.data["m"]


def test_snapshot_wrong_map_revision_and_corrupt_run_are_isolated(monkeypatch):
    book = TrailBook({"broken": {"current": "bad"}, "future": {"current": {
        "path_format": 99, "opaque": {"x": "retain"}}}})
    future = copy.deepcopy(book.data["future"])
    assert not book.on_point("future", "floor", 1, 1, 1)
    assert not book.end_run("future", 2)
    assert book.data["future"] == future
    run, _ = book.ensure_run("m", "floor", 1, "route")
    generation = run["_generation"]
    first = snapshot("dreame", "v2", [[[0, 0], [1, 1]]], "floor-a", 10)
    assert book.on_snapshot("m", first, 2, "route", "floor", generation, True)
    old = snapshot("dreame", "v2", [[[0, 0], [10, 10]]], "floor-a", 9)
    assert book.on_snapshot("m", old, 3, "route", "floor", generation, True)
    assert run["quality"]["reason"] == "stale", "a rejected generic revision must not remain ok"
    foreign = snapshot("dreame", "v2", [[[0, 0], [20, 20]]], "floor-b", 11)
    assert book.on_snapshot("m", foreign, 4, "route", "floor", generation, True)
    assert run["paths"] == first.paths and run["quality"]["reason"] == "coordinates_unverified"
    assert book.on_snapshot("m", first, 5, "route", "floor", generation, True)
    assert run["quality"]["reason"] == "ok", "identical geometry still recovers a stale reason"
    from custom_components.houseplan import trails
    monkeypatch.setattr(trails, "MAX_ENTRY_BYTES", 1)
    assert book.on_snapshot("m", snapshot("dreame", "v2", [[[0, 0], [2, 2]]], "floor-a", 12),
                            6, "route", "floor", generation, True)
    assert run["paths"] == first.paths and run["quality"]["reason"] == "limited"


def test_corrupt_physical_reserve_is_a_gap_not_a_store_or_event_failure():
    for last_sample in (["broken", 1, "time"], [float("nan"), 1, 1], [True, 1, 1]):
        book = TrailBook({"m": {"current": {"map_id": "floor", "started": 1,
            "ended": None, "path_format": 2, "paths": [[[0, 0], [1, 1]]],
            "_last_sample": last_sample}}})
        assert book.on_point("m", "floor", 2, 2, 2, physical_cm=(2, 2))
        assert book.data["m"]["current"]["paths"] == [[[0, 0], [1, 1]], [[2, 2]]]
        assert book.on_point("m", "floor", 3, 3, 3, physical_cm=(float("inf"), 3))
        assert "_last_sample" not in book.data["m"]["current"]
        json.dumps(book.data, allow_nan=False)


def test_four_dense_native_runs_fit_entry_quota_and_do_not_gain_sampled_connectors():
    book = TrailBook()
    geometry = [[[i % 2, i] for i in range(100000)]]
    value = snapshot("dreame", "v2", geometry, "map", 1)
    for index in range(4):
        marker = f"m{index}"
        run, _ = book.ensure_run(marker, "floor", 1, "route-" + marker)
        assert book.on_snapshot(marker, value, 2, "route-" + marker, "floor", run["_generation"], True)
        assert run["quality"]["source"] == "native"
        book.on_point(marker, "floor", 999999, 999999, 3, "route-" + marker)
        assert run["paths"] == geometry
    assert book._entry_bytes() < 64 * 1024 * 1024
    assert len(json.dumps(book.data).encode()) < 64 * 1024 * 1024
    for index in range(4):
        book.delete(f"m{index}")
    assert not book._counts


def test_future_format_is_preserved_but_its_exact_bytes_consume_entry_quota(monkeypatch):
    from custom_components.houseplan import trails
    future = {"current": {"path_format": 99, "opaque": "x" * 20000}}
    book = TrailBook({"future": copy.deepcopy(future)})
    monkeypatch.setattr(trails, "MAX_ENTRY_BYTES", 10000)
    assert book._entry_bytes() >= 20000
    book.on_point("m", "floor", 1, 1, 1)
    assert book.data["m"]["current"]["quality"]["reason"] == "limited"
    assert book.data["m"]["current"]["paths"] == [[]]
    assert book.data["future"] == future
    book.delete("future")
    assert not book._opaque_sizes


async def test_physical_projection_overflow_is_not_persisted(hass):
    recorder = TrailRecorder(hass, SimpleNamespace())
    route = {"id": "r", "space": "floor", "calibration": [2, 0, 0, 0, 2, 0]}
    recorder.routes_by_marker = {"m": [route]}
    recorder._spaces = {"floor": {"cell_cm": 5}}
    assert recorder._physical_point("m", "r", 10, 10) == (24, 24)
    # Same physical route after the legacy 5 cm coordinates are rescaled.
    recorder._spaces = {"floor": {"coordinate_version": 1}}
    route["calibration"] = [10, 0, 0, 0, 10, 0]
    assert recorder._physical_point("m", "r", 10, 10) == (24, 24)
    assert recorder._physical_point("m", "r", 1e308, 1e308) is None
    route["calibration"] = [1e308, 0, 0, 0, 1e308, 0]
    assert recorder._physical_point("m", "r", 0, 0) is None
    await recorder.async_teardown()


async def test_recorder_native_without_position_fanout_store_and_stale_delete(hass):
    from homeassistant.helpers import entity_registry as er
    registry = er.async_get(hass)
    registry.async_get_or_create("camera", "dreame_vacuum", "map", suggested_object_id="map")
    hass.states.async_set("camera.map", "idle", {"map_name": "floor"})
    hass.states.async_set("vacuum.robot", "cleaning")
    class Config:
        async def async_load(self):
            return {"config": {"spaces": [{"id": "floor", "cell_cm": 5}], "markers": [
                {"id": marker, "binding": "entity:vacuum.robot", "space": "floor", "vacuum": {
                    "source": "camera.map", "map_routes": [{"id": "route-" + marker,
                        "source": "camera.map", "map_id": "floor", "space": "floor",
                        "calibration": [1, 0, 0, 0, 1, 0]}]}}
                for marker in ("a", "b")]}}
    recorder = TrailRecorder(hass, SimpleNamespace(config_store=Config()))
    # Use generic attributes in this recorder test; camera bridge is witnessed
    # above against HA's actual EntityComponent/public helper.
    recorder.collector.read_camera = lambda _: None
    await recorder.async_setup()
    contexts = recorder._path_contexts()
    assert len(contexts) == 1 and len(contexts[0].markers) == 2
    ctx = contexts[0]
    value = snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [100, 100]]], "provider-map")
    recorder._accept_path(ctx, value, True)
    assert all(recorder.book.data[m]["current"]["paths"] == value.paths for m in ("a", "b"))
    # Saved route id can survive a target/calibration edit. The old read
    # context must not acquire the new target just because its id is equal.
    recorder.routes_by_marker["a"][0]["calibration"] = [2, 0, 0, 0, 2, 0]
    assert recorder._path_contexts()[0].identity != ctx.identity
    recorder._accept_path(ctx, snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [999, 999]]], "provider-map"), True)
    assert all(recorder.book.data[m]["current"]["paths"] == value.paths for m in ("a", "b"))
    await recorder.async_delete("a")
    recorder._accept_path(ctx, snapshot("dreame", "tasshack-2.0.2", [[[0, 0], [200, 200]]], "provider-map"), True)
    assert "a" not in recorder.book.data
    await recorder.async_teardown()
    stored = await recorder.store.async_load()
    assert "a" not in stored and stored["b"]["current"]["paths"] == value.paths


async def test_issue918_exact_owner_recovers_and_survives_real_ha_store_restart(hass):
    """The backend records before any card exists, then rehydrates honest gaps."""
    from custom_components.houseplan.vacuum_paths import public_trails
    route = {"id": "route", "source": "camera.route918", "map_id": "Map 1",
             "space": "f1", "calibration": [1, 0, 0, 0, 1, 0]}
    config = {"spaces": [{"id": "f1", "cell_cm": 5}], "markers": [{
        "id": "m", "binding": "entity:vacuum.robot918", "space": "f1", "vacuum": {
            "source": "camera.root918", "map_routes": [route]}}]}

    class Config:
        async def async_load(self):
            return {"config": config}

    runtime = SimpleNamespace(config_store=Config())
    hass.states.async_set("vacuum.robot918", "cleaning")
    hass.states.async_set("camera.root918", "idle", {
        "map_name": "1", "vacuum_position": {"x": 900, "y": 900}})
    hass.states.async_set("camera.route918", "idle", {
        "map_name": "Map 1", "vacuum_position": {"x": 10, "y": 10}})
    await hass.async_block_till_done()
    recorder = TrailRecorder(hass, runtime)
    recorder.collector.read_camera = lambda _: None
    for index in range(12):
        recorder.book.on_point("m", "1", 900 + index, 900, float(index))
    old_points = copy.deepcopy(recorder.book.data["m"]["current"]["paths"])
    await recorder.store.async_save(recorder.book.data)
    await recorder.async_setup()
    await hass.async_block_till_done()
    current = recorder.book.data["m"]["current"]
    generation = current["_generation"]
    assert current["route_id"] == "route" and current["source"] == "camera.route918"
    assert current["paths"] == [[[10.0, 10.0]]]
    assert recorder.book.data["m"]["previous"]["paths"] == old_points
    assert "route_id" not in recorder.book.data["m"]["previous"]

    for x, y in ((20, 10), (30, 20)):
        hass.states.async_set("camera.route918", "idle", {
            "map_name": "Map 1", "vacuum_position": {"x": x, "y": y}})
        await hass.async_block_till_done()
    before_root = copy.deepcopy(recorder.book.data)
    hass.states.async_set("camera.root918", "unavailable", {
        "map_name": "1", "vacuum_position": {"x": -900, "y": -900}})
    await hass.async_block_till_done()
    assert recorder.book.data == before_root
    expected = [[[10.0, 10.0], [20.0, 10.0], [30.0, 20.0]]]
    assert public_trails(recorder.book.data)["m"]["current"]["paths"] == expected
    late_context = recorder._path_contexts()[0]
    await recorder.async_teardown()
    assert (await recorder.store.async_load())["m"]["current"]["paths"] == expected

    hass.states.async_set("camera.route918", "idle", {
        "map_name": "Map 1", "vacuum_position": {"x": 40, "y": 30}})
    await hass.async_block_till_done()
    restarted = TrailRecorder(hass, runtime)
    restarted.collector.read_camera = lambda _: None
    await restarted.async_setup()
    await hass.async_block_till_done()
    current = restarted.book.data["m"]["current"]
    assert current["_generation"] == generation
    assert current["route_id"] == "route" and current["source"] == "camera.route918"
    assert current["paths"] == expected + [[[40.0, 30.0]]]
    assert restarted.book.data["m"]["previous"]["paths"] == old_points

    # A late answer held by the torn-down owner cannot alter its stored run.
    before_late = copy.deepcopy(recorder.book.data)
    recorder._accept_path(late_context, snapshot("test", "test", [[[700, 700], [800, 800]]], "map"), True)
    assert recorder.book.data == before_late
    # Nor can a live old-generation context overwrite a new route.
    old_context = restarted._path_contexts()[0]
    route["id"] = "new-route"
    await restarted.async_refresh()
    after_rebind = copy.deepcopy(restarted.book.data)
    restarted._accept_path(old_context, snapshot("test", "test", [[[700, 700], [800, 800]]], "map"), True)
    assert restarted.book.data == after_rebind
    assert restarted.book.data["m"]["current"]["route_id"] == "new-route"
    await restarted.async_teardown()
