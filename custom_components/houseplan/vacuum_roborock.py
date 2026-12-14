"""Read a native Roborock map without calling a service or requesting a refresh."""
from __future__ import annotations

import base64
import hashlib
import math
import struct
import time
from dataclasses import dataclass, replace
from typing import Any

from .vacuum_ecovacs import (
    MAX_PNG_BYTES,
    MAX_POINTS,
    MAX_SEGMENTS,
    EcovacsMap,
    EcovacsRejected,
    _png,
)


def _require(ok: Any, reason: str = "coordinates_unverified") -> None:
    if not ok:
        raise EcovacsRejected(reason)


@dataclass(frozen=True, slots=True)
class Snapshot:
    family: str
    map_id: int
    png: bytes
    data: Any
    extra: Any = None
    updated: float | None = None

    @property
    def key(self) -> str:
        return f"{self.family}-{self.map_id}"


@dataclass(frozen=True, slots=True)
class Reading(EcovacsMap):
    expires: float
    job_id: str | None

    def remaining(self) -> float:
        return self.expires - time.time()


@dataclass(slots=True)
class TraceGuard:
    """Q10 renders a new map with the previous independent trace until its next push."""

    packet: Any = None
    owner: str | None = None
    expires: float = 0
    generation: int = 0

    def accepts(self, frame: Snapshot) -> bool:
        if frame.family != "q10" or frame.extra is None:
            return True
        if self.packet is not frame.extra:
            self.packet, self.owner = frame.extra, frame.key
            self.generation += 1
            now = time.time()
            self.expires = min(now, frame.updated if frame.updated is not None else now) + 180
        elif self.owner != frame.key:
            self.owner = None
        return self.owner == frame.key


def snapshot(entity: Any) -> Snapshot:
    """Only synchronous cache lookups here. Never retain a coordinator across reloads."""
    coordinator = entity.coordinator
    _require(getattr(coordinator, "last_update_success", True), "unavailable")
    if hasattr(entity, "map_flag"):
        home = coordinator.properties_api.home
        flag = entity.map_flag
        _require(home.current_map_data and home.current_map_data.map_flag == flag, "inactive_map")
        content = home.home_map_content[flag]
        frame = Snapshot("v1", flag, content.image_content, content.map_data)
    elif hasattr(coordinator.api, "map_content"):
        maps = coordinator.api.map
        selected = [item.id for item in maps.map_list if item.cur]
        if len(maps.map_list) == 1 and not selected:
            selected = [maps.map_list[0].id]
        _require(len(selected) == 1 and selected[0] == maps.current_map_id, "inactive_map")
        content = coordinator.api.map_content
        frame = Snapshot("q7", selected[0], content.image_content, content.raw_api_response)
    else:
        trait = coordinator.api.map
        packet = trait._map_packet
        _require(packet is not None, "inactive_map")
        frame = Snapshot("q10", packet.map_id, trait.image_content, packet, trait._trace_packet)
    _require(type(frame.map_id) is int and 0 <= frame.map_id < 2**63, "inactive_map")
    _require(isinstance(frame.png, bytes) and frame.data is not None, "unavailable")
    timestamp = getattr(entity, "image_last_updated", None)
    return replace(frame, updated=timestamp.timestamp()) if timestamp else frame


def current(hass: Any, source: str) -> Snapshot:
    try:
        from homeassistant.components.image.const import DATA_COMPONENT

        entity = hass.data[DATA_COMPONENT].get_entity(source)
        _require(entity and entity.entity_id == source, "unavailable")
        return snapshot(entity)
    except EcovacsRejected:
        raise
    except Exception as exc:
        # Optional integration internals can disappear on reload or change version.
        raise EcovacsRejected("unsupported") from exc


def _finite(*values: float) -> bool:
    return all(type(v) in (float, int) and math.isfinite(v) and abs(v) <= 1e9 for v in values)


def _q7(frame: Snapshot, now: float):
    from roborock.map.proto.b01_scmap_pb2 import RobotMap

    _require(isinstance(frame.data, bytes) and len(frame.data) <= 8 * 1024 * 1024, "limited")
    raw = RobotMap.FromString(frame.data)
    head = raw.mapHead
    _require(raw.HasField("mapHead") and head.HasField("mapHeadId")
             and head.mapHeadId == frame.map_id, "inactive_map")
    width, height, step = head.sizeX, head.sizeY, head.resolution
    _require(_finite(head.minX, head.minY, head.maxX, head.maxY, step) and step > 0
             and head.minX < head.maxX and head.minY < head.maxY)
    # SCMap metres -> persistent millimetres. Match the renderer's inverted
    # (height - 1) row, even when the map gets recropped between pushes.
    bounds = (head.minX * 1000, -(head.minY + (height - 1) * step) * 1000,
              width * step * 1000, height * step * 1000)

    def xy(p):
        if p.HasField("x") and p.HasField("y") and head.minX <= p.x <= head.maxX \
                and head.minY <= p.y <= head.maxY:
            return [p.x * 1000, -p.y * 1000]
        return None

    # A saved map can have a synthetic vacuum_position copied from chargeStation.
    # Require the original pose, never infer it from that rendered point.
    live = raw.HasField("mapType") and raw.mapType == 0 and raw.HasField("currentPose")
    if raw.mapExtInfo.HasField("mapUploadDate"):
        live = live and -60 <= now - raw.mapExtInfo.mapUploadDate <= 180
    pos = xy(raw.currentPose) if live else None
    points = raw.historyPose.points if pos else ()
    _require(len(points) <= MAX_POINTS, "limited")
    uploaded = raw.mapExtInfo.mapUploadDate if raw.mapExtInfo.HasField("mapUploadDate") else now
    return (width, height, bounds, pos, [[xy(point) for point in points]]), uploaded


def _v1(data: Any):
    dims = data.image.dimensions
    _require(not dims.rotation and dims.scale > 0)
    width, height = dims.width, dims.height
    # V1 uses 50 mm per cell, left/bottom offsets include image trimming.
    bounds = (dims.left * 50, -(dims.top + height - 1) * 50, width * 50, height * 50)

    def xy(p):
        if p is None:
            return None
        _require(_finite(p.x, p.y))
        projected = dims.to_img(p)
        _require(abs((p.x - bounds[0]) * dims.scale / 50 - projected.x) < 0.01
                 and abs((-p.y - bounds[1]) * dims.scale / 50 - projected.y) < 0.01)
        return [p.x, -p.y]

    pos = xy(data.vacuum_position)
    lines = data.path.path if pos and data.path else ()
    _require(len(lines) <= MAX_SEGMENTS and sum(map(len, lines)) <= MAX_POINTS, "limited")
    return width, height, bounds, pos, [[xy(p) for p in line] for line in lines]


class AwaitingTrace(EcovacsRejected):
    """The Q10 library clears the trace at the dock. A new push can arrive at any time."""


def _q10(packet: Any, trace: Any):
    from roborock.map.b01_q10_render import solve_q10_calibration

    if trace is None:
        raise AwaitingTrace("coordinates_unverified")
    _require(trace.robot_position and packet.header_calibration, "coordinates_unverified")
    _require(len(trace.points) <= MAX_POINTS, "limited")
    fit = solve_q10_calibration(packet, trace)
    _require(fit and fit.resolution > 0 and fit.y_sign in (-1, 1))
    # Keep trace points and pose together in the dock-relative 2.5 mm frame.
    # Converting just the pose to Roborock mm introduces an extra origin offset.
    step = fit.resolution * 2.5
    bounds = (-fit.origin_x * step, -fit.origin_y * step, packet.width * step, packet.height * step)

    def xy(p):
        return [p.x * 2.5, -fit.y_sign * p.y * 2.5]

    return packet.width, packet.height, bounds, xy(trace.robot_position), [[xy(p) for p in trace.points]]


def decode(frame: Snapshot, now: float) -> Reading:
    """Runs in the executor. Return only bounded coordinates and sanitised PNG."""
    _require(24 <= len(frame.png) <= MAX_PNG_BYTES, "limited")
    png = _png("data:image/png;base64," + base64.b64encode(frame.png).decode("ascii"))
    expires = (frame.updated if frame.updated is not None else now) + 180
    job_id = None
    if frame.family == "q7":
        result, uploaded = _q7(frame, now)
        expires = min(expires, uploaded + 180)
    elif frame.family == "v1":
        result = _v1(frame.data)
    else:
        _require(frame.family == "q10", "unsupported")
        result = _q10(frame.data, frame.extra)
        sequence = frame.extra.sequence
        _require(type(sequence) is int and 0 <= sequence <= 255)
        job_id = f"q10-{sequence}"
    width, height, bounds, pos, lines = result
    w, h = struct.unpack_from(">II", frame.png, 16)
    _require(width > 0 and height > 0 and w * height == h * width and _finite(*bounds))
    left, top, dx, dy = bounds

    def inside(p):
        return p and _finite(*p) and left <= p[0] <= left + dx and top <= p[1] <= top + dy

    # HA can restore map content across a restart. Keep its preview usable,
    # but never attach an old position or route to a new cleaning.
    if frame.updated is not None and not -60 <= now - frame.updated <= 180:
        pos, lines = None, []
    position = None
    if pos:
        _require(inside(pos))
        position = {"x": pos[0], "y": pos[1]}
    paths: list[list[list[float]]] = []
    for line in lines:
        segment: list[list[float]] = []
        for point in line:
            if not inside(point):
                segment = []
                continue
            if not segment:
                _require(len(paths) < MAX_SEGMENTS, "limited")
                paths.append(segment)
            segment.append(point)
    return Reading(position, paths, bounds, hashlib.sha256(frame.png).hexdigest(), png, None,
                   expires, job_id if position else None)


async def read(hass: Any, source: str) -> EcovacsMap:
    from homeassistant.components.image import async_get_image

    frame = current(hass, source)
    image = await async_get_image(hass, source, timeout=10)
    # HA 2026.12.2 V1 inherits ImageEntity's JPEG label for a PNG payload.
    # Require the exact cached bytes and validate the PNG itself in decode().
    _require(image.content == frame.png, "stale")
    _require(image.content_type == "image/png" or
             (frame.family == "v1" and image.content_type == "image/jpeg"), "unsupported")
    try:
        value = await hass.async_add_executor_job(decode, frame, time.time())
    except EcovacsRejected:
        raise
    except Exception as exc:
        raise EcovacsRejected("unsupported") from exc
    latest = current(hass, source)
    _require(latest.key == frame.key and latest.png is frame.png and latest.data is frame.data
             and latest.extra is frame.extra, "stale")
    return value
