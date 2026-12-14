"""Native image regression cases. No optional Roborock install or network needed."""
from types import SimpleNamespace as Obj
import base64
import sys

import pytest
from homeassistant.components.image.const import DATA_COMPONENT

from custom_components.houseplan import vacuum_roborock as rr
from ecovacs_fixtures import png


class Message(Obj):
    def HasField(self, name):
        return hasattr(self, name)


def q7(monkeypatch):
    point = Message(x=0.25, y=-0.5)
    packet = Message(mapType=0, mapHead=Message(mapHeadId=17, minX=-1, minY=-1, maxX=1,
                     maxY=1, sizeX=40, sizeY=40, resolution=0.05), currentPose=point,
                     historyPose=Obj(points=[point, Message(x=2, y=2), point]),
                     mapExtInfo=Message(mapUploadDate=1000))
    monkeypatch.setitem(sys.modules, "roborock.map.proto.b01_scmap_pb2",
                        Obj(RobotMap=Obj(FromString=lambda raw: packet)))
    api = Obj(map=Obj(map_list=[Obj(id=17, cur=True)], current_map_id=17),
              map_content=Obj(image_content=png(metadata=True), raw_api_response=b"payload",
                              map_data=Obj(vacuum_position=Obj(x=42, y=23))))
    return Obj(coordinator=Obj(api=api), entity_id="image.map"), packet


def test_q7_current_pose_gaps_saved_dock_fallback_and_reframing(monkeypatch):
    entity, packet = q7(monkeypatch)
    frame = rr.snapshot(entity)
    value = rr.decode(frame, 1010)
    assert frame.key == "q7-17"
    assert value.bounds == pytest.approx((-1000, -950, 2000, 2000))
    assert value.position == {"x": 250, "y": 500}
    assert value.paths == [[[250, 500]], [[250, 500]]]
    assert b"private" not in base64.b64decode(value.png.split(",")[1])
    packet.mapHead.minX = -0.75
    packet.mapHead.maxX = 1.25
    assert rr.decode(frame, 1010).position == value.position
    assert rr.decode(frame, 1010).bounds[0] == -750
    assert rr.decode(frame, 1200).position is None
    packet.mapType = 1
    assert rr.decode(frame, 1010).paths == []
    packet.mapType = 0
    packet.currentPose = Message(x=99, y=2)
    assert rr.decode(frame, 1010).position is None
    del packet.currentPose
    saved = rr.decode(frame, 1010)
    assert saved.png and saved.position is None and not saved.paths
    packet.mapHead.mapHeadId = 29
    with pytest.raises(rr.EcovacsRejected, match="inactive_map"):
        rr.decode(frame, 1010)
    entity.coordinator.api.map.map_list = [Obj(id=17, cur=False), Obj(id=29, cur=False)]
    with pytest.raises(rr.EcovacsRejected, match="inactive_map"):
        rr.snapshot(entity)


async def test_v1_active_flag_trim_y_axis_and_subpaths(hass):
    dims = Obj(width=40, height=40, left=2, top=3, scale=2, rotation=0,
               to_img=lambda p: Obj(x=(p.x / 50 - 2) * 2, y=(42 - p.y / 50) * 2))
    p = Obj(x=300, y=500)
    data = Obj(image=Obj(dimensions=dims), vacuum_position=p, path=Obj(path=[[p], [p, p]]))
    content = Obj(image_content=png(), map_data=data)
    home = Obj(current_map_data=Obj(map_flag=0), home_map_content={0: content})
    async def read_image():
        return content.image_content

    entity = Obj(map_flag=0, coordinator=Obj(properties_api=Obj(home=home)),
                 entity_id="image.map", content_type="image/jpeg", async_image=read_image)
    hass.data[DATA_COMPONENT] = Obj(get_entity=lambda source: entity)
    frame = rr.snapshot(entity)
    value = await rr.read(hass, "image.map")
    assert value.png.startswith("data:image/png;base64,")
    content.image_content = b"\xff\xd8\xff" + bytes(64)
    with pytest.raises(rr.EcovacsRejected):
        await rr.read(hass, "image.map")
    content.image_content = frame.png
    assert frame.key == "v1-0" and value.bounds == (100, -2100, 2000, 2000)
    assert value.position == {"x": 300, "y": -500}
    assert value.paths == [[[300, -500]], [[300, -500], [300, -500]]]
    from dataclasses import replace
    cached = rr.decode(replace(frame, updated=100), 1000)
    assert cached.png and not cached.position and not cached.paths
    data.path = None
    assert not rr.decode(frame, 1000).paths
    home.current_map_data.map_flag = 2
    with pytest.raises(rr.EcovacsRejected, match="inactive_map"):
        rr.snapshot(entity)


def test_q10_trace_origin_not_common_mm_or_job_id(monkeypatch):
    fit = Obj(resolution=20, y_sign=1, origin_x=10, origin_y=15)
    monkeypatch.setitem(sys.modules, "roborock.map.b01_q10_render",
                        Obj(solve_q10_calibration=lambda packet, trace: fit))
    point = Obj(x=12, y=24)
    trait = Obj(_map_packet=Obj(width=40, height=40, map_id=8, header_calibration=True),
                _trace_packet=Obj(points=[point], robot_position=point, sequence=99), image_content=png())
    frame = rr.snapshot(Obj(coordinator=Obj(api=Obj(map=trait))))
    value = rr.decode(frame, 1000)
    assert frame.key == "q10-8" and value.bounds == (-500, -750, 2000, 2000)
    assert value.position == {"x": 30, "y": -60} and value.paths == [[[30, -60]]]
    trait._map_packet.header_calibration = None
    with pytest.raises(rr.EcovacsRejected):
        rr.decode(frame, 1000)


async def test_public_image_and_coordinator_must_agree(hass, monkeypatch):
    entity, packet = q7(monkeypatch)
    entity.content_type = "image/png"
    hass.data[DATA_COMPONENT] = Obj(get_entity=lambda source: entity)
    monkeypatch.setattr(rr, "time", Obj(time=lambda: 1010))

    async def read_image():
        return entity.coordinator.api.map_content.image_content

    entity.async_image = read_image
    assert (await rr.read(hass, "image.map")).position == {"x": 250, "y": 500}

    async def change():
        entity.coordinator.api.map_content.raw_api_response = b"new"
        return await read_image()

    entity.async_image = change
    with pytest.raises(rr.EcovacsRejected, match="stale"):
        await rr.read(hass, "image.map")
    entity.coordinator = None
    with pytest.raises(rr.EcovacsRejected, match="unsupported"):
        rr.current(hass, "image.map")


async def test_q7_same_device_config_entry_shared_read_and_sample_fallback(hass, monkeypatch):
    import asyncio
    from homeassistant.helpers import device_registry as dr, entity_registry as er
    from pytest_homeassistant_custom_component.common import MockConfigEntry
    from custom_components.houseplan.vacuum_ecovacs_reader import EcovacsReader, ecovacs_pair

    entity, packet = q7(monkeypatch)
    packet.historyPose.points = []
    entity.content_type = "image/png"
    calls = []

    async def read_image():
        calls.append(True)
        return entity.coordinator.api.map_content.image_content

    entity.async_image = read_image
    hass.data[DATA_COMPONENT] = Obj(get_entity=lambda source: entity)
    monkeypatch.setattr(rr, "time", Obj(time=lambda: 1010))
    registry = er.async_get(hass)
    entry = MockConfigEntry(domain="roborock", title="Test")
    entry.add_to_hass(hass)
    for name in ("robot", "other"):
        dev = dr.async_get(hass).async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={("roborock", name)})
        registry.async_get_or_create("vacuum", "roborock", name, suggested_object_id=name,
                                     device_id=dev.id, config_entry=entry)
        if name == "robot":
            registry.async_get_or_create("image", "roborock", "image-1", suggested_object_id="map",
                                         device_id=dev.id, config_entry=entry)
    hass.states.async_set("vacuum.robot", "cleaning")
    hass.states.async_set("image.map", "ready")
    assert not ecovacs_pair(hass, "image.map", "vacuum.other")
    event = asyncio.Event()
    reader = EcovacsReader(hass, lambda source: event.set())
    try:
        reader.refresh({"image.map": [("m1", "vacuum.robot"), ("m2", "vacuum.robot")]})
        await asyncio.wait_for(event.wait(), 2)
        assert len(calls) == 1
        assert reader.telemetry("image.map")["vacuum_position"] == {"x": 250, "y": 500}
        assert "path" not in reader.telemetry("image.map")
        assert reader.public()["image.map"]["native_path"] is False
        assert reader.preview("image.map")["map_id"] == "q7-17"
        registry.async_update_entity("image.map", disabled_by=er.RegistryEntryDisabler.USER)
        assert reader.telemetry("image.map") is None
        with pytest.raises(rr.EcovacsRejected):
            reader.preview("image.map")
    finally:
        reader.close()


async def recorder_with_image(hass, monkeypatch, entity, map_id):
    from homeassistant.helpers import device_registry as dr, entity_registry as er
    from pytest_homeassistant_custom_component.common import MockConfigEntry
    from custom_components.houseplan import vacuum_ecovacs_reader as reader
    from custom_components.houseplan.trails import TrailRecorder
    from test_ha_vacuum_ecovacs import Clock, settle

    clock = Clock()
    monkeypatch.setattr(rr, "time", Obj(time=lambda: 1010 + clock.now))
    monkeypatch.setattr(reader, "async_call_later", clock.schedule)
    entry = MockConfigEntry(domain="roborock", title="Test")
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id, identifiers={("roborock", "robot")})
    for domain, name in (("vacuum", "robot"), ("image", "map")):
        er.async_get(hass).async_get_or_create(domain, "roborock", name, suggested_object_id=name,
                                              config_entry=entry, device_id=device.id)
    hass.data[DATA_COMPONENT] = Obj(get_entity=lambda source: entity)
    entity.content_type = "image/png"

    async def read_image():
        return rr.snapshot(entity).png

    entity.async_image = read_image
    hass.states.async_set("vacuum.robot", "cleaning")
    hass.states.async_set("image.map", "0")
    marker = {"id": "m", "binding": "entity:vacuum.robot", "space": "floor", "vacuum": {
        "source": "image.map", "map_routes": [{"id": "route", "source": "image.map",
            "map_id": map_id, "space": "floor", "calibration": [0.02, 0, 0, 0, 0.02, 0]}]}}

    class Config:
        async def async_load(self):
            return {"config": {"spaces": [{"id": "floor", "cell_cm": 5}], "markers": [marker]}}

    recorder = TrailRecorder(hass, Obj(config_store=Config()))
    recorder.ecovacs.clock = lambda: clock.now
    await recorder.async_setup()
    lease = recorder.ecovacs.sources["image.map"]

    async def update(revision=None):
        if revision is not None:
            hass.states.async_set("image.map", str(revision))
        await hass.async_block_till_done()
        clock.tick(3)
        await settle(lambda: lease.task is None and not lease.pending)
        await hass.async_block_till_done()

    await update()
    return recorder, clock, update


async def test_q7_position_only_revisions_preserve_lines_and_real_gap(hass, monkeypatch):
    entity, packet = q7(monkeypatch)
    packet.historyPose.points = []
    recorder, clock, update = await recorder_with_image(hass, monkeypatch, entity, "q7-17")
    try:
        packet.currentPose.x = 0.35
        await update(1)
        del packet.currentPose
        await update(2)
        packet.currentPose = Message(x=0.5, y=-0.5)
        await update(3)
        packet.currentPose.x = 0.6
        await update(4)
        assert recorder.book.data["m"]["current"]["paths"] == [
            [[250, 500], [350, 500]], [[500, 500], [600, 500]]]
    finally:
        await recorder.async_teardown()


async def test_expired_image_and_docked_frame_cannot_start_movement(hass, monkeypatch):
    entity, packet = q7(monkeypatch)
    packet.historyPose.points = []
    recorder, clock, update = await recorder_with_image(hass, monkeypatch, entity, "q7-17")
    try:
        reader = recorder.ecovacs
        hass.states.async_set("vacuum.robot", "docked")
        await update()
        run = recorder.book.data["m"]["current"]
        assert run["ended"] is not None
        hass.states.async_set("vacuum.robot", "cleaning")
        await update()
        assert reader.public()["image.map"]["position"] is None
        assert run["ended"] is not None
        revision = reader.public()["image.map"]["state_revision"]
        hass.states.async_set("image.map", "0", {"attribute_revision": 2})
        await update()
        assert reader.public()["image.map"]["state_revision"] != revision
        assert reader.public()["image.map"]["position"] is None and run["ended"] is not None
        hass.states.async_set("vacuum.robot", "docked")
        await update()
        for seconds in (16, 31):
            clock.tick(seconds)
            await update()
        seen = []
        changed = reader.changed
        reader.changed = lambda src: (seen.append(src), changed(src))
        clock.tick(181)
        assert seen == ["image.map"]
        assert not reader.public()["image.map"]["position"]
        assert reader.preview("image.map")["image"]
        assert reader.sources["image.map"].task is None
        hass.states.async_set("vacuum.robot", "cleaning")
        await update()
        assert run["ended"] is not None
        assert reader.telemetry("image.map")["vacuum_position"] is None
        packet.mapExtInfo.mapUploadDate = 1010 + clock.now
        await update(1)
        assert reader.public()["image.map"]["position"]
    finally:
        await recorder.async_teardown()


async def test_q10_native_session_rotation_and_stale_trace_on_new_floor(hass, monkeypatch):
    from test_ha_vacuum_ecovacs import settle

    fit = Obj(resolution=20, y_sign=1, origin_x=10, origin_y=15)
    monkeypatch.setitem(sys.modules, "roborock.map.b01_q10_render",
                        Obj(solve_q10_calibration=lambda packet, trace: fit))

    def trace(seq, x):
        point = Obj(x=x, y=24)
        return Obj(points=[Obj(x=0, y=0), point], robot_position=point, sequence=seq)

    def floor(key):
        return Obj(width=40, height=40, map_id=key, header_calibration=True)

    trait = Obj(_map_packet=floor(8), _trace_packet=trace(0, 12), image_content=png())
    entity = Obj(coordinator=Obj(api=Obj(map=trait)), entity_id="image.map")
    recorder, clock, update = await recorder_with_image(hass, monkeypatch, entity, "q10-8")
    try:
        reader = recorder.ecovacs
        record = recorder.book.data["m"]
        first = [[[0, 0], [30, -60]]]
        await settle(lambda: record["current"]["paths"] == first)
        generation = record["current"]["_generation"]
        await update(1)
        hass.states.async_set("vacuum.robot", "paused")
        await update()
        hass.states.async_set("vacuum.robot", "cleaning")
        await update()
        assert record["current"]["_generation"] == generation and not record.get("previous")
        trait._trace_packet = trace(1, 24)
        await update(2)
        await settle(lambda: record["current"]["paths"] == [[[0, 0], [60, -60]]])
        assert record["previous"]["paths"] == first
        assert record["current"]["_generation"] != generation
        assert "job_id" not in repr(reader.public()) and "job_id" not in repr(reader.telemetry("image.map"))
        trait._map_packet = floor(9)
        await update(3)
        assert reader.telemetry("image.map") is None
        assert reader.public()["image.map"]["reason"] == "inactive_map"
        trait._trace_packet = trace(2, 36)
        await update(4)
        assert reader.telemetry("image.map")["map_name"] == "q10-9"
        assert reader.telemetry("image.map")["path"] == [[[0, 0], [90, -60]]]

        # A map edit re-renders the PNG without a fresh robot trace.
        from datetime import UTC, datetime
        clock.tick(181)
        await update()
        assert reader.public()["image.map"]["position"] is None
        trait.image_content = png(metadata=True)
        entity.image_last_updated = datetime.fromtimestamp(1010 + clock.now, UTC)
        await update(5)
        assert not reader.public()["image.map"]["native_path"]
        assert reader.telemetry("image.map")["vacuum_position"] is None
        assert reader.preview("image.map")["image"]
        trait._trace_packet = trace(2, 48)
        await update(6)
        assert reader.telemetry("image.map")["path"] == [[[0, 0], [120, -60]]]

        # An empty trace at dock is expected, not a series of transport failures.
        hass.states.async_set("vacuum.robot", "docked")
        trait._trace_packet = None
        for revision in range(7, 11):
            await update(revision)
        lease = reader.sources["image.map"]
        assert not lease.retry and not lease.failures and not reader.telemetry("image.map")
        hass.states.async_set("vacuum.robot", "cleaning")
        trait._trace_packet = trace(3, 60)
        await update(11)
        assert reader.telemetry("image.map")["path"] == [[[0, 0], [150, -60]]]
    finally:
        await recorder.async_teardown()
