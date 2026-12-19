"""Validate writes of free roof-window footprints in stored plan coordinates."""
from __future__ import annotations

import copy
import math
from dataclasses import dataclass

import voluptuous as vol

from .coordinate_units import coordinate_cm
from .input_policy import checkpoint
from .radar_geometry import point_in_polygon

Point = tuple[float, float]
_EPSILON = 1e-9
_CELLS_PER_CANVAS = 240.0
_MIN_CM = 30.0
_MAX_CM = 300.0


def _point(value: list[float]) -> Point:
    return float(value[0]), float(value[1])


def _polygon(room: dict) -> tuple[Point, ...]:
    if room.get("poly"):
        return tuple(_point(point) for point in room["poly"])
    x, y, width, depth = (room[key] for key in ("x", "y", "w", "h"))
    return ((x, y), (x + width, y), (x + width, y + depth), (x, y + depth))


def _rect(center: Point, half_width: float, half_depth: float, angle: float) -> tuple[Point, ...]:
    cos, sin = math.cos(angle), math.sin(angle)
    x, y = center
    return tuple((x + u * cos - v * sin, y + u * sin + v * cos)
                 for u, v in ((-half_width, -half_depth), (half_width, -half_depth),
                              (half_width, half_depth), (-half_width, half_depth)))


def _edges(points: tuple[Point, ...]):
    return zip(points, points[1:] + points[:1], strict=True)


def _enters_footprint(a: Point, b: Point, half_width: float, half_depth: float) -> bool:
    """Clip the room edge to the *interior* of an axis-aligned footprint."""
    enter, leave = 0.0, 1.0
    for start, end, half in zip(a, b, (half_width, half_depth), strict=True):
        depth = half - _EPSILON
        travel = end - start
        if abs(travel) <= _EPSILON:
            if abs(start) >= depth:
                return False
            continue
        t0, t1 = sorted(((-depth - start) / travel, (depth - start) / travel))
        enter, leave = max(enter, t0), min(leave, t1)
        if enter >= leave:
            return False
    return True


@dataclass(frozen=True)
class _Footprint:
    center: Point
    half_width: float
    half_depth: float
    angle: float

    @property
    def corners(self) -> tuple[Point, ...]:
        return _rect(self.center, self.half_width, self.half_depth, self.angle)

    def lies_in(self, room: tuple[Point, ...]) -> bool:
        corners = self.corners
        if not all(point_in_polygon(point, room) for point in (*corners, self.center)):
            return False
        # Four valid corners alone miss a notch of a concave room that enters
        # the rectangle between corners. Reject it without insetting the room.
        cos, sin = math.cos(self.angle), math.sin(self.angle)
        x, y = self.center
        frame = tuple(((px - x) * cos + (py - y) * sin, (py - y) * cos - (px - x) * sin)
                      for px, py in room)
        return not any(_enters_footprint(a, b, self.half_width, self.half_depth) for a, b in _edges(frame))


def _bounds(polygon: tuple[Point, ...]) -> tuple[float, float, float, float]:
    xs, ys = zip(*polygon, strict=True)
    return min(xs), min(ys), max(xs), max(ys)


def _convex_overlap(left: tuple[Point, ...], right: tuple[Point, ...]) -> bool:
    """Positive overlap area only, so touching the edge of masonry is valid."""
    for a, b in (*_edges(left), *_edges(right)):
        nx, ny = a[1] - b[1], b[0] - a[0]
        norm = math.hypot(nx, ny)
        if norm <= _EPSILON:
            continue
        nx, ny = nx / norm, ny / norm
        pv = [x * nx + y * ny for x, y in left]
        qv = [x * nx + y * ny for x, y in right]
        if min(max(pv), max(qv)) - max(min(pv), min(qv)) <= _EPSILON:
            return False
    return True


def _masonry(space: dict, scale: float):
    # Current writes use the projected graph wall catalogue. Historic plans
    # without a projection can still carry explicit physical walls.
    for collection in (space.get("wall_segments", space.get("walls", [])), space.get("partitions", [])):
        for wall in collection:
            checkpoint()
            if wall["cm"] <= 0 or not ("a" in wall and "b" in wall):
                continue
            a, b = _point(wall["a"]), _point(wall["b"])
            dx, dy = b[0] - a[0], b[1] - a[1]
            if math.hypot(dx, dy) <= _EPSILON:
                continue
            center = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            yield _rect(center, math.hypot(dx, dy) / 2, wall["cm"] / (2 * scale), math.atan2(dy, dx))
    for column in space.get("wall_columns", []):
        checkpoint()
        x, y = _point(column["center"])
        half = column["cm"] / (2 * scale)
        if column["shape"] == "square":
            yield _rect((x, y), half, half, math.radians(column.get("angle", 0)))
        else:
            # The painted column uses 96 sides, like columnBody on the client.
            yield tuple((x + math.cos(i * math.tau / 96) * half, y + math.sin(i * math.tau / 96) * half)
                        for i in range(96))


def preserve_missing_roof_windows(candidate: dict, previous: dict | None) -> None:
    """Keep windows if an older ordinary writer omits the whole collection."""
    old_spaces = {space["id"]: space for space in (previous or {}).get("spaces", [])}
    spaces = candidate.get("spaces")
    if not isinstance(spaces, list):
        return
    for space in spaces:
        if not isinstance(space, dict) or not isinstance(space.get("id"), str):
            continue
        old = old_spaces.get(space["id"])
        if old and old.get("roof_windows") and "roof_windows" not in space:
            space["roof_windows"] = copy.deepcopy(old["roof_windows"])


def validate_roof_window_edits(candidate: dict, previous: dict | None) -> None:
    """Only new placements must fit. Room edits may orphan existing windows."""
    old_spaces = {space["id"]: space for space in (previous or {}).get("spaces", [])}
    for space in candidate["spaces"]:
        if not space.get("roof_windows"):
            continue
        old = {row["id"]: row for row in old_spaces.get(space["id"], {}).get("roof_windows", [])}
        changed = [row for row in space["roof_windows"] if row != old.get(row["id"])]
        if not changed:
            continue
        rooms = {room["id"]: _polygon(room) for room in space["rooms"]}
        scale = _CELLS_PER_CANVAS * coordinate_cm(space)
        masonry = [(polygon, _bounds(polygon)) for polygon in _masonry(space, scale)]
        for window in changed:
            checkpoint()
            width, depth = window["width"], window["height"]
            if any(not _MIN_CM - _EPSILON <= dimension * scale <= _MAX_CM + _EPSILON
                   for dimension in (width, depth)):
                raise vol.Invalid("roof window width and length must be between 30 and 300 cm")
            room = rooms.get(window["room_id"])
            footprint = _Footprint((window["x"], window["y"]), width / 2, depth / 2, math.radians(window["angle"]))
            if room is None or not footprint.lies_in(room):
                raise vol.Invalid("roof window must fit wholly inside its room")
            corners = footprint.corners
            x0, y0, x1, y1 = _bounds(corners)
            if any(x0 < bx1 and bx0 < x1 and y0 < by1 and by0 < y1 and _convex_overlap(corners, polygon)
                   for polygon, (bx0, by0, bx1, by1) in masonry):
                raise vol.Invalid("roof window must not overlap wall masonry")
