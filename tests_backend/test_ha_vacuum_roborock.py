"""Native image regression cases. No optional Roborock install or network needed."""
from types import SimpleNamespace as Obj
import base64
import sys

import pytest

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


def test_v1_active_flag_trim_y_axis_and_subpaths():
    dims = Obj(width=40, height=40, left=2, top=3, scale=2, rotation=0,
               to_img=lambda p: Obj(x=(p.x / 50 - 2) * 2, y=(42 - p.y / 50) * 2))
    p = Obj(x=300, y=500)
    data = Obj(image=Obj(dimensions=dims), vacuum_position=p, path=Obj(path=[[p], [p, p]]))
    content = Obj(image_content=png(), map_data=data)
    home = Obj(current_map_data=Obj(map_flag=0), home_map_content={0: content})
    entity = Obj(map_flag=0, coordinator=Obj(properties_api=Obj(home=home)))
    frame = rr.snapshot(entity)
    value = rr.decode(frame, 1000)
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
    from homeassistant.components.image.const import DATA_COMPONENT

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
    from homeassistant.components.image.const import DATA_COMPONENT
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
