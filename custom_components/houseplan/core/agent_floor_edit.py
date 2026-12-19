"""Bounded edits to a saved floor, expressed in the floor's physical frame."""
from __future__ import annotations

import json
import math
import re
from fractions import Fraction
from typing import Any

from .agent_floor import MAX_DRAFT_BYTES, _check_junctions, _inside
from .command_ports import CommandError
from .contact_basis import valid_contact_basis
from .coordinate_units import coordinate_cm
from .input_policy import (
    STRICT_INPUT_POLICY,
    charge_work,
    check_json_bounds,
    finite_json_float,
    has_input_scope,
    input_scope,
)
from .plan_graph import (
    MODEL_VERSION,
    apply_graph_patch,
    edge_key,
    project_graph_space,
    validate_graph,
)
from .plan_graph_exact import (
    GRID_N,
    ExactPoint,
    GraphError,
    cross,
    decode_point,
    decode_rational,
    encode_point,
    encode_rational,
    parse_decimal,
)

EDIT_FORMAT = "houseplan-floor-edit"
EDIT_VERSION = 1
_MAX_ROWS = 400
_NEW_ID = re.compile(r"[A-Za-z0-9_-]{1,48}\Z")
_KINDS = ("nodes", "walls", "rooms", "openings")
_GEOMETRY = {"plan_graph", "wall_segments", "walls", "partitions", "rooms", "openings"}
_OPENING_TYPES = {"door", "window", "passage"}


class FloorEditError(CommandError):
    def __init__(self, code: str, item: str | None = None) -> None:
        super().__init__(code)
        self.item = item


def _record(value: Any, required: set[str], optional: set[str] | frozenset[str] = frozenset()) -> dict:
    if not isinstance(value, dict) or not required <= value.keys() or value.keys() - required - optional:
        raise FloorEditError("invalid_floor_edit")
    return value


def _id(value: Any, *, new: bool = False) -> str:
    if not isinstance(value, str) or not value or len(value) > 4096 or new and not _NEW_ID.fullmatch(value):
        raise FloorEditError("invalid_floor_edit_id")
    return value


def _unique_pairs(pairs: list[tuple[str, Any]]) -> dict:
    result: dict = {}
    for key, value in pairs:
        if key in result:
            raise FloorEditError("invalid_floor_edit")
        result[key] = value
    return result


def parse_floor_edit(raw: bytes) -> dict:
    try:
        with input_scope(STRICT_INPUT_POLICY):
            check_json_bounds(raw, MAX_DRAFT_BYTES)
            value = json.loads(raw, object_pairs_hook=_unique_pairs, parse_float=finite_json_float,
                               parse_constant=finite_json_float)
    except (ValueError, RecursionError, UnicodeError) as error:
        raise FloorEditError("invalid_floor_edit") from error
    doc = _record(value, {"format", "version", "space_id", "config_rev", "layout_rev", "changes"})
    if doc["format"] != EDIT_FORMAT or type(doc["version"]) is not int or doc["version"] != EDIT_VERSION:
        raise FloorEditError("unsupported_floor_edit")
    _id(doc["space_id"])
    if any(type(doc[key]) is not int or doc[key] < 0 for key in ("config_rev", "layout_rev")):
        raise FloorEditError("invalid_floor_edit")
    _record(doc["changes"], set(), set(_KINDS))
    return doc


def _check_bound(space: dict) -> None:
    graph = space.get("plan_graph")
    if not isinstance(graph, dict):
        raise FloorEditError("agent_edit_model")
    if any(len(graph[key]) > _MAX_ROWS for key in ("nodes", "edges", "rooms", "dependencies")) or len(space.get("openings", [])) > _MAX_ROWS:
        raise FloorEditError("agent_edit_capacity")


def _floor(config: dict, space_id: str) -> dict:
    if config.get("model_version") != MODEL_VERSION:
        raise FloorEditError("agent_edit_model")
    space = next((row for row in config.get("spaces", []) if row["id"] == space_id), None)
    if space is None:
        raise FloorEditError("agent_edit_space_not_found")
    _check_bound(space)
    return space


def _scale(space: dict) -> Fraction:
    return parse_decimal(coordinate_cm(space)) * GRID_N


def _edge_ref(raw: Any) -> tuple[str, str]:
    return edge_key(_record(raw, {"kind", "id"}))


def _opening_linked(opening: dict) -> bool:
    return bool(opening.get("contact") or opening.get("lock") or opening.get("opening_features"))


def _span(index, key: tuple[str, str]) -> float:
    edge = index.edges[key]
    a, b = index.points[edge["from"]], index.points[edge["to"]]
    return math.hypot(float(b.x - a.x), float(b.y - a.y))


def floor_edit_source(config_data: dict, layout_data: dict, space_id: str) -> dict:
    space = _floor(config_data.get("config") or {}, space_id)
    with input_scope(STRICT_INPUT_POLICY):
        index = validate_graph(space["plan_graph"])
        unit = _scale(space)
        nodes = [{"id": name, "x_cm": float(point.x * unit), "y_cm": float(point.y * unit)}
                 for name, point in index.points.items()]
        walls = [{"id": edge["id"], "kind": edge["kind"], "from": edge["from"], "to": edge["to"],
                  "thickness_cm": edge["cm"]} for edge in index.edges.values()]
        rooms = [{"id": room["id"], "name": room["name"], "boundary": index.rooms[room["id"]],
                  "linked": bool(room.get("area"))} for room in space.get("rooms", [])]
        openings = []
        for opening in space.get("openings", []):
            host = opening.get("host")
            row = {"id": opening["id"], "type": opening["type"], "width_cm": float(unit) * opening["length"],
                   "linked": _opening_linked(opening)}
            if host:
                key = edge_key(host)
                row.update(wall={"kind": key[0], "id": key[1]}, offset_cm=float(unit) * _span(index, key) * host["t"])
            openings.append(row)
        reply = {"format": EDIT_FORMAT, "version": EDIT_VERSION, "space_id": space_id, "title": space["title"],
                 "config_rev": int(config_data.get("rev", 0)), "layout_rev": int(layout_data.get("rev", 0)),
                 "nodes": nodes, "walls": walls, "rooms": rooms, "openings": openings}
        if len(json.dumps(reply, ensure_ascii=False).encode()) > MAX_DRAFT_BYTES:
            raise FloorEditError("agent_edit_capacity")
        return reply


def _edits(changes: dict, name: str, existing: dict):
    bucket = _record(changes.get(name, {}), set(), {"set", "remove"})
    def key(raw):
        return _edge_ref(raw) if name == "walls" else _id(raw)
    setting, removing = bucket.get("set", []), bucket.get("remove", [])
    if any(not isinstance(rows, list) or len(rows) > _MAX_ROWS for rows in (setting, removing)):
        raise FloorEditError("agent_edit_capacity")
    remove = [key(value) for value in removing]
    removing_ids = set(remove)
    items = {}
    for row in setting:
        _record(row, {"id"}, {"x_cm", "y_cm"} if name == "nodes" else
                {"kind", "from", "to", "thickness_cm"} if name == "walls" else
                {"name", "boundary"} if name == "rooms" else {"type", "wall", "offset_cm", "width_cm"})
        identity = key({"kind": row.get("kind"), "id": row["id"]} if name == "walls" else row["id"])
        if identity in items or identity in removing_ids:
            raise FloorEditError("ambiguous_floor_edit", row["id"])
        if identity not in existing:
            _id(row["id"], new=True)
        items[identity] = row
    if len(removing_ids) != len(remove):
        raise FloorEditError("ambiguous_floor_edit")
    for identity in remove:
        if identity not in existing:
            raise FloorEditError("agent_edit_unknown_id", identity[1] if name == "walls" else identity)
    return items, remove


def _axis(row: dict, key: str, original: Fraction, scale: Fraction) -> Fraction:
    if key not in row:
        return original
    value = parse_decimal(row[key])
    # Round-tripping the exposed centimetre view does not snap an exact point.
    if value == parse_decimal(float(original * scale)):
        return original
    return value / scale


def _node(row: dict, previous: dict | None, scale: Fraction) -> dict:
    if previous is None and not {"x_cm", "y_cm"} <= row.keys():
        raise FloorEditError("invalid_floor_edit", row["id"])
    point = decode_point(previous["p"]) if previous else ExactPoint(Fraction(0), Fraction(0))
    x = _axis(row, "x_cm", point.x, scale)
    y = _axis(row, "y_cm", point.y, scale)
    return {"id": row["id"], "p": encode_point(ExactPoint(x, y))}


def _wall(row: dict, previous: dict | None) -> dict:
    out = {**(previous or {}), "id": row["id"], "kind": row["kind"]}
    for field in ("from", "to"):
        if field in row or not previous:
            out[field] = _id(row.get(field))
    if "thickness_cm" in row or not previous:
        cm = parse_decimal(row.get("thickness_cm"))
        if not 0 <= cm <= 100:
            raise FloorEditError("invalid_thickness", row["id"])
        out["cm"] = float(cm)
    return out


def _room(row: dict, before: dict | None, boundary: list[dict] | None) -> tuple[dict, dict]:
    name = row.get("name", before["name"] if before else None)
    if not isinstance(name, str) or not name.strip() or len(name) > 120:
        raise FloorEditError("invalid_floor_edit", row["id"])
    cycle = row.get("boundary", boundary)
    if not isinstance(cycle, list) or not 3 <= len(cycle) <= _MAX_ROWS:
        raise FloorEditError("invalid_floor_edit", row["id"])
    return {**(before or {}), "id": row["id"], "name": name.strip()}, {"room": row["id"], "edges": cycle}


def _geometry(index, edge: dict) -> tuple:
    return (index.points[edge["from"]], index.points[edge["to"]], edge["cm"])


def _guard_wall_contacts(space: dict, layout: dict, changed: list[tuple], scale: float) -> None:
    if not changed:
        return
    room_labels = {"rl_" + row["id"] for row in space.get("rooms", [])}
    for key, pos in layout.items():
        if key in room_labels or not isinstance(pos, dict) or pos.get("s") not in (None, space["id"]):
            continue
        basis = pos.get("contact_basis")
        if not valid_contact_basis(basis) or basis["at"] != {key: pos.get(key) for key in ("x", "y", "s")}:
            raise FloorEditError("agent_edit_device_contact")
        x, y = float(pos["x"]), float(pos["y"])
        reach = 2 * math.hypot(max(abs(basis["box"][0]), abs(basis["box"][2])),
                               max(abs(basis["box"][1]), abs(basis["box"][3])))
        for a, b, cm in changed:
            margin = reach + 4 * cm / scale + 1 / GRID_N
            if (min(a.x, b.x) - margin <= x <= max(a.x, b.x) + margin
                    and min(a.y, b.y) - margin <= y <= max(a.y, b.y) + margin):
                raise FloorEditError("agent_edit_device_contact")


def _opening(row: dict, old: dict | None, index, scale: float, changed_keys: set) -> dict:
    identity = row["id"]
    old_host = old.get("host") if old else None
    wall = row.get("wall")
    host = _edge_ref(wall) if wall is not None else edge_key(old_host) if old_host else None
    kind = row.get("type", old["type"] if old else None)
    if host is None or host not in index.edges or not isinstance(kind, str) or kind not in _OPENING_TYPES:
        raise FloorEditError("invalid_floor_edit_opening", identity)
    if old and (not old_host or old["type"] not in _OPENING_TYPES or
                (_opening_linked(old) and (kind != old["type"] or host != edge_key(old_host) or host in changed_keys))):
        raise FloorEditError("agent_edit_protected_opening", identity)
    span = _span(index, host)
    width = old["length"] if old else 0
    if "width_cm" in row:
        width = float(parse_decimal(row["width_cm"])) / scale
    if "offset_cm" in row:
        offset = parse_decimal(row["offset_cm"])
        if not 0 <= offset <= span * scale:
            raise FloorEditError("invalid_floor_edit_opening", identity)
        ratio = offset / parse_decimal(span * scale)
    elif old_host and host == edge_key(old_host) and host not in changed_keys:
        ratio = decode_rational(old_host["tq"])
    else:
        raise FloorEditError("invalid_floor_edit_opening", identity)
    if not math.isfinite(width) or not 0 < width <= span:
        raise FloorEditError("invalid_floor_edit_opening", identity)
    edge = index.edges[host]
    a, b = index.points[edge["from"]], index.points[edge["to"]]
    angle = (math.degrees(math.atan2(float(b.y - a.y), float(b.x - a.x))) + 90) % 180 - 90
    return {**(old or {}), "id": identity, "type": kind, "x": 0.0, "y": 0.0, "angle": angle,
            "length": width, "host": {"kind": host[0], "id": host[1], "t": float(ratio), "tq": encode_rational(ratio)}}


def build_floor_edit(config: dict, layout: dict, proposal: dict) -> dict:
    """Only the requested floor changes, and only its geometry is replaced."""
    with input_scope(None if has_input_scope() else STRICT_INPUT_POLICY):
        try:
            return _build(config, layout, proposal)
        except GraphError as error:
            raise FloorEditError(error.code, error.reason) from error


def _build(config: dict, layout: dict, proposal: dict) -> dict:
    space = _floor(config, proposal["space_id"])
    graph = space["plan_graph"]
    before = validate_graph(graph)
    scale = _scale(space)
    changes = proposal["changes"]
    nodes, removed_nodes = _edits(changes, "nodes", before.nodes)
    walls, removed_walls = _edits(changes, "walls", before.edges)
    rooms_meta = {row["id"]: row for row in space.get("rooms", [])}
    rooms, removed_rooms = _edits(changes, "rooms", rooms_meta)
    opens_meta = {row["id"]: row for row in space.get("openings", [])}
    openings, removed_openings = _edits(changes, "openings", opens_meta)
    protected_nodes = set(before.dependencies) | {ref[side] for dependency in graph["dependencies"]
        for ref in dependency["refs"] for side in ("from", "to")}
    pending_nodes = [_node(row, before.nodes.get(identity), scale) for identity, row in nodes.items()]
    touched_nodes = {row["id"] for row in pending_nodes if row != before.nodes.get(row["id"])}
    if touched := protected_nodes & (touched_nodes | set(removed_nodes)):
        raise FloorEditError("agent_edit_protected_node", min(touched))
    foreign_rooms = {row["id"] for other in config["spaces"] if other["id"] != space["id"] for row in other.get("rooms", [])}
    for identity in removed_rooms:
        if (rooms_meta[identity].get("area")
                or any((rooms_meta[identity].get("settings") or {}).get(key) for key in ("temp_source", "hum_source", "co2_source"))
                or any(row.get("room_id") == identity for row in config.get("markers", []))):
            raise FloorEditError("agent_edit_protected_room", identity)
        del rooms_meta[identity]
    room_graph = []
    for identity, row in rooms.items():
        if identity not in rooms_meta and identity in foreign_rooms:
            raise FloorEditError("agent_edit_duplicate_room", identity)
        room, circuit = _room(row, rooms_meta.get(identity), before.rooms.get(identity))
        rooms_meta[identity] = room
        room_graph.append(circuit)
    patch = {
        "nodes": {"set": pending_nodes, "remove": removed_nodes},
        "edges": {"set": [_wall(row, before.edges.get(key)) for key, row in walls.items()],
                  "remove": [{"kind": kind, "id": identity} for kind, identity in removed_walls]},
        "rooms": {"set": room_graph, "remove": removed_rooms},
        "dependencies": {"set": [], "remove": []},
    }
    # The graph replay validates the previous room IDs too, so validate the
    # resulting owner set against the separate room metadata during projection.
    graph = apply_graph_patch(graph, patch)["graph"]
    after = validate_graph(graph)
    for identity, incident in after.incident.items():
        if not incident and (identity not in before.incident or before.incident[identity]):
            raise FloorEditError("agent_edit_orphan_node", identity)
    changed_keys = {key for key in before.edges.keys() | after.edges.keys()
                    if key not in before.edges or key not in after.edges
                    or _geometry(before, before.edges[key]) != _geometry(after, after.edges[key])}
    for dependency in graph["dependencies"]:
        for ref in dependency["refs"]:
            a, b = before.points[ref["from"]], before.points[ref["to"]]
            for key in changed_keys & before.edges.keys():
                charge_work()
                c, d, _cm = _geometry(before, before.edges[key])
                if cross(a, b, c) or cross(a, b, d):
                    continue
                ac, bc, cc, dc = (p.x if a.x != b.x else p.y for p in (a, b, c, d))
                if max(min(ac, bc), min(cc, dc)) < min(max(ac, bc), max(cc, dc)):
                    raise FloorEditError("agent_edit_protected_node", dependency["node"])
    checked = set()
    for key in sorted(changed_keys & after.edges.keys()):
        a, b, _ = _geometry(after, after.edges[key])
        for peer, row in after.edges.items():
            pair = tuple(sorted((key, peer)))
            if key == peer or pair in checked:
                continue
            checked.add(pair)
            charge_work()
            c, d, _ = _geometry(after, row)
            try:
                _check_junctions({"target": (a, b), "other": (c, d)})
            except ValueError as error:
                raise FloorEditError(getattr(error, "reason", "invalid_floor_edit"), key[1]) from error
    geometries = [_geometry(index, index.edges[key]) for key in changed_keys for index in (before, after) if key in index.edges]
    _guard_wall_contacts(space, layout, geometries, float(scale))
    for identity in removed_openings:
        if _opening_linked(opens_meta[identity]) or opens_meta[identity]["type"] not in _OPENING_TYPES:
            raise FloorEditError("agent_edit_protected_opening", identity)
        del opens_meta[identity]
    for identity, old in opens_meta.items():
        host = old.get("host")
        if geometries and (not host or edge_key(host) in changed_keys) and identity not in openings:
            raise FloorEditError("agent_edit_protected_opening", identity)
    for identity, row in openings.items():
        opens_meta[identity] = _opening(row, opens_meta.get(identity), after, float(scale), changed_keys)
    projected = project_graph_space({**space, "rooms": list(rooms_meta.values()),
                                     "openings": list(opens_meta.values())}, graph)["space"]
    def cycle_points(index, cycle):
        return [index.points[index.edges[edge_key(row)]["to" if row["reverse"] else "from"]] for row in cycle]

    def witnesses(poly):
        return [*poly, *(ExactPoint((a.x + b.x) / 2, (a.y + b.y) / 2)
                        for a, b in zip(poly, poly[1:] + poly[:1], strict=True))]

    cycles = {identity: cycle_points(after, cycle) for identity, cycle in after.rooms.items()}
    for identity, points in cycles.items():
        if identity in before.rooms and cycle_points(before, before.rooms[identity]) == points:
            continue
        for other, polygon in cycles.items():
            if other == identity:
                continue
            charge_work(4 * len(points) * len(polygon))
            if (set(points) == set(polygon) or any(_inside(point, polygon) for point in witnesses(points))
                    or any(_inside(point, points) for point in witnesses(polygon))):
                raise FloorEditError("overlapping_rooms", identity)
    _check_bound(projected)
    old_polys = {row["id"]: row["poly"] for row in space.get("rooms", [])}
    new_polys = {row["id"]: row["poly"] for row in projected.get("rooms", [])}
    for window in space.get("roof_windows", []):
        owner = window["room_id"]
        if old_polys.get(owner) != new_polys.get(owner):
            raise FloorEditError("agent_edit_protected_room", owner)
    if projected == space:
        raise FloorEditError("agent_edit_no_changes")
    return {**config, "spaces": [projected if row["id"] == space["id"] else row for row in config["spaces"]]}


def verify_floor_edit_scope(before_config: dict, candidate: dict, identity: str) -> None:
    """Refuse unexpected normalization or cleanup of unrelated saved content."""
    def unrelated(config):
        before = {key: value for key, value in config.items() if key != "spaces"}
        return before, [{key: value for key, value in space.items() if key not in _GEOMETRY}
                        if space["id"] == identity else space for space in config["spaces"]]
    if unrelated(before_config) != unrelated(candidate):
        raise FloorEditError("agent_edit_protected_content")


def floor_edit_comparison(before: dict, after: dict, identity: str) -> dict:
    first, second = (_floor(config, identity) for config in (before, after))
    def view(space):
        walls = [*space.get("wall_segments", []), *space.get("partitions", [])]
        return {"title": space["title"], "cell_cm": coordinate_cm(space),
                "wall_segments": [{key: row[key] for key in ("id", "a", "b", "cm")} for row in walls],
                "rooms": [{key: row[key] for key in ("name", "poly")} for row in space.get("rooms", [])],
                "openings": [{key: row[key] for key in ("type", "x", "y", "angle", "length", "host") if key in row}
                             for row in space.get("openings", [])]}
    left, right = view(first), view(second)
    points = [point for side in (left, right) for row in side["wall_segments"] for point in (row["a"], row["b"])]
    x, y = ([point[axis] for point in points] or [0, 1] for axis in (0, 1))
    pad = max(.08, max(max(x) - min(x), max(y) - min(y)) * .06)
    box = [min(x) - pad, min(y) - pad, max(x) - min(x) + 2 * pad, max(y) - min(y) + 2 * pad]
    left["view_box"] = right["view_box"] = box
    def indexed(space):
        walls = {("wall", row["id"]): row for row in space.get("wall_segments", [])}
        walls.update({("partition", row["id"]): row for row in space.get("partitions", [])})
        return {"walls": {edge_key(row): (row, walls[edge_key(row)]) for row in space["plan_graph"]["edges"]},
                "rooms": {row["id"]: row for row in space.get("rooms", [])},
                "openings": {row["id"]: row for row in space.get("openings", [])}}
    old, new = indexed(first), indexed(second)
    def describe(category, item, source):
        if category == "rooms":
            return str(source[item]["name"])
        return ":".join(item) if isinstance(item, tuple) else item

    summary = {}
    for key, prior in old.items():
        target = new[key]
        summary[key] = {"added": [describe(key, item, target) for item in target if item not in prior],
                        "removed": [describe(key, item, prior) for item in prior if item not in target],
                        "changed": [describe(key, item, target) for item in target if item in prior and prior[item] != target[item]]}
    return {"before": left, "after": right, "changes": summary}
