"""Compile a bounded centimetre sketch into a native one-space export."""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import UTC, datetime
from fractions import Fraction
from itertools import combinations
from math import atan2, degrees, hypot
from typing import Any

from .plan_graph import GRAPH_VERSION, MODEL_VERSION, project_graph_space
from .plan_graph_exact import (
    GRID_N,
    ExactPoint,
    GraphError,
    cross,
    encode_point,
    intersection,
    parse_decimal,
)

DRAFT_FORMAT = "houseplan-floor-draft"
DRAFT_VERSION = 1
MAX_DRAFT_BYTES = 192 * 1024
_MAX_ITEMS = 400
_CELL_CM = 1
_SCALE_CM = _CELL_CM * GRID_N
_ID = re.compile(r"[a-zA-Z0-9_-]{1,48}\Z")


class FloorDraftError(ValueError):
    def __init__(self, reason: str, item: str | None = None) -> None:
        super().__init__(reason)
        self.reason = reason
        self.item = item

    def response(self) -> dict[str, str]:
        return {"error": self.reason, **({"item": self.item} if self.item else {})}


def _record(value: Any, keys: set[str], item: str | None = None) -> dict:
    if not isinstance(value, dict) or set(value) != keys:
        raise FloorDraftError("invalid_draft_fields", item)
    return value


def _items(value: Any, name: str) -> list:
    if not isinstance(value, list) or len(value) > _MAX_ITEMS:
        raise FloorDraftError("invalid_draft_list", name)
    return value


def _text(value: Any, item: str) -> str:
    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 120:
        raise FloorDraftError("invalid_draft_name", item)
    return value.strip()


def _id(value: Any) -> str:
    if not isinstance(value, str) or not _ID.fullmatch(value):
        raise FloorDraftError("invalid_draft_id")
    return value


def _records(value: Any, name: str, keys: set[str]) -> dict[str, dict]:
    records = {}
    for item_value in _items(value, name):
        row = _record(item_value, {"id", *keys}, name)
        item = _id(row["id"])
        if item in records:
            raise FloorDraftError("duplicate_draft_id", item)
        records[item] = row
    return records


def _cm(value: Any, lower: float, upper: float, item: str) -> Fraction:
    if type(value) not in (int, float) or not lower <= value <= upper:
        raise FloorDraftError("invalid_draft_measurement", item)
    return parse_decimal(value)


def _point(value: Any, item: str) -> ExactPoint:
    if not isinstance(value, list) or len(value) != 2:
        raise FloorDraftError("invalid_draft_point", item)
    x, y = (_cm(part, -50000, 50000, item) / _SCALE_CM for part in value)
    return ExactPoint(x, y)


def _check_junctions(segments: dict[str, tuple[ExactPoint, ExactPoint]]) -> None:
    for (first, (a, b)), (_, (c, d)) in combinations(segments.items(), 2):
        if (max(a.x, b.x) < min(c.x, d.x) or max(c.x, d.x) < min(a.x, b.x)
                or max(a.y, b.y) < min(c.y, d.y) or max(c.y, d.y) < min(a.y, b.y)):
            continue
        hit = intersection(a, b, c, d)
        if hit is not None:
            _, t, u = hit
            if (0 < t < 1 and 0 <= u <= 1) or (0 < u < 1 and 0 <= t <= 1):
                raise FloorDraftError("unsplit_wall_junction", first)
        elif not cross(a, b, c):
            p, q, r, s = (a.x, b.x, c.x, d.x) if a.x != b.x else (a.y, b.y, c.y, d.y)
            if max(min(p, q), min(r, s)) < min(max(p, q), max(r, s)):
                raise FloorDraftError("overlapping_walls", first)


def _inside(point: ExactPoint, cycle: list[ExactPoint]) -> bool:
    # Boundaries can meet. Only strict containment is an overlap.
    inside = False
    for a, b in zip(cycle, cycle[1:] + cycle[:1], strict=True):
        turn = cross(a, b, point)
        if not turn and min(a.x, b.x) <= point.x <= max(a.x, b.x) and min(a.y, b.y) <= point.y <= max(a.y, b.y):
            return False
        if (a.y > point.y) != (b.y > point.y) and (turn > 0) == (b.y > a.y):
            inside = not inside
    return inside


def floor_draft_document(value: Any) -> dict:
    raw = _record(value, {"format", "version", "title", "walls", "rooms", "openings"})
    if raw["format"] != DRAFT_FORMAT or type(raw["version"]) is not int or raw["version"] != DRAFT_VERSION:
        raise FloorDraftError("unsupported_floor_draft")
    wall_rows = _records(raw["walls"], "walls", {"a", "b", "thickness_cm"})
    if not wall_rows:
        raise FloorDraftError("missing_walls")

    nodes: dict[ExactPoint, str] = {}
    walls, segments = {}, {}
    for item, wall in sorted(wall_rows.items()):
        a, b = _point(wall["a"], item), _point(wall["b"], item)
        if a == b:
            raise FloorDraftError("zero_length_edge", item)
        segments[item] = (a, b)
        start, end = [nodes.setdefault(point, f"node-{len(nodes):04}") for point in (a, b)]
        walls[item] = {"id": item, "kind": "wall", "from": start, "to": end,
                       "cm": float(_cm(wall["thickness_cm"], 0, 100, item))}
    _check_junctions(segments)
    graph: dict[str, Any] = {"version": GRAPH_VERSION,
        "nodes": [{"id": name, "p": encode_point(point)} for point, name in nodes.items()],
        "edges": list(walls.values()), "rooms": [], "dependencies": []}

    rooms = []
    polygons: list[list[ExactPoint]] = []
    room_sides: dict[str, set[bool]] = defaultdict(set)
    for item, room in sorted(_records(raw["rooms"], "rooms", {"name", "boundary"}).items()):
        boundary: list[dict[str, Any]] = []
        for value in _items(room["boundary"], item):
            step = _record(value, {"wall", "reverse"}, item)
            wall_id = _id(step["wall"])
            if wall_id not in walls or type(step["reverse"]) is not bool:
                raise FloorDraftError("invalid_room_edge", item)
            boundary.append({"kind": "wall", "id": wall_id, "reverse": step["reverse"]})
        oriented = [segments[row["id"]][::-1] if row["reverse"] else segments[row["id"]] for row in boundary]
        if len(oriented) < 3 or any(end != oriented[(i + 1) % len(oriented)][0]
                                    for i, (_, end) in enumerate(oriented)):
            raise FloorDraftError("open_room_cycle", item)
        points = [start for start, _ in oriented]
        area = sum(a.x * b.y - a.y * b.x for a, b in oriented)
        if not area or len(set(points)) != len(points):
            raise FloorDraftError("invalid_room_cycle", item)
        for step in boundary:
            wall_id = step["id"]
            side = (area > 0) != step["reverse"]
            if len(room_sides[wall_id]) >= 2:
                raise FloorDraftError("third_wall_owner", wall_id)
            if side in room_sides[wall_id]:
                raise FloorDraftError("overlapping_rooms", item)
            room_sides[wall_id].add(side)
        for other in polygons:
            if any(_inside(point, other) for point in points) or any(_inside(point, points) for point in other):
                raise FloorDraftError("overlapping_rooms", item)
        polygons.append(points)
        graph["rooms"].append({"room": item, "edges": boundary})
        rooms.append({"id": item, "name": _text(room["name"], item)})

    openings = []
    intervals: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for item, opening in _records(raw["openings"], "openings", {"type", "wall", "offset_cm", "width_cm"}).items():
        wall_id = _id(opening["wall"])
        kind = opening["type"]
        if wall_id not in segments or kind not in ("door", "window", "passage"):
            raise FloorDraftError("invalid_draft_opening", item)
        offset = float(_cm(opening["offset_cm"], 0, 150000, item))
        width = float(_cm(opening["width_cm"], 2, 150000, item))
        a, b = segments[wall_id]
        dx, dy = float(b.x - a.x), float(b.y - a.y)
        length = hypot(dx, dy) * _SCALE_CM
        lo, hi = offset - width / 2, offset + width / 2
        if lo < -1e-8 or hi > length + 1e-8 or any(max(lo, x) < min(hi, y) - 1e-8 for x, y in intervals[wall_id]):
            raise FloorDraftError("draft_opening_outside_or_overlap", item)
        intervals[wall_id].append((lo, hi))
        angle = degrees(atan2(dy, dx))
        if angle >= 90:
            angle -= 180
        elif angle < -90:
            angle += 180
        openings.append({"id": item, "type": kind, "x": 0.0, "y": 0.0, "angle": angle,
                         "length": width / _SCALE_CM, "host": {"kind": "wall", "id": wall_id, "t": offset / length}})
    min_x, max_x = min(p.x for p in nodes), max(p.x for p in nodes)
    min_y, max_y = min(p.y for p in nodes), max(p.y for p in nodes)
    margin = Fraction(1, 4)
    box = [float(part) for part in (min_x - margin, min_y - margin, max_x - min_x + 2 * margin, max_y - min_y + 2 * margin)]
    try:
        space = project_graph_space({"id": "agent-floor", "title": _text(raw["title"], "title"),
            "cell_cm": _CELL_CM, "coordinate_version": 1, "view_box": box, "rooms": rooms, "openings": openings}, graph)["space"]
    except GraphError as err:
        raise FloorDraftError(err.reason) from err
    return {
        "format": "houseplan-export", "kind": "space", "export_version": 2, "model_version": MODEL_VERSION,
        "created_at": datetime.now(UTC).isoformat(timespec="seconds"), "card_version": "House Plan agent",
        "integration_version": "House Plan agent", "payload": {"config": {"spaces": [space], "markers": []}, "layout": {}},
        "placement_manifest": [], "content_manifest": [], "transfer": {"plan_only": True},
    }

