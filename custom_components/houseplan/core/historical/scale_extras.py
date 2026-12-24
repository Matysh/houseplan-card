"""Rebase non-structural plan coordinates in a private migration candidate.

The caller owns decoding, validation, versioning and publishing the pair.
Never traverse arbitrary numbers: HA readings, centimetres, angles, asset
transforms and future metadata have no relationship to the plan grid.
"""
from __future__ import annotations

import math
from typing import Any

from ..constants import CANVAS_LIMIT
from ..coordinate_canonicalization import DECOR_BOX_KINDS
from ..vacuum_routes import normalize_route_matrix


def _number(value: Any, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"invalid {name}")
    try:
        if math.isfinite(value):
            return float(value)
    except OverflowError:
        pass
    raise ValueError(f"non-finite {name}")


def _records(owner: dict, key: str) -> list[dict]:
    records = owner.get(key, [])
    if not isinstance(records, list) or not all(isinstance(item, dict) for item in records):
        raise ValueError(f"invalid {key}")
    return records


def _coordinate(value: Any, factor: float, name: str) -> float:
    number = _number(value, name)
    result = number * factor
    if not -CANVAS_LIMIT <= result <= CANVAS_LIMIT or (number != 0 and result == 0):
        raise ValueError(f"unrepresentable {name}")
    return result


def _fields(item: dict, factor: float, *fields: str) -> None:
    for key in fields:
        item[key] = _coordinate(item.get(key), factor, key)


def _legacy_style(shape: dict, old_cm: float) -> None:
    # Earlier decoders only upgraded styles within the old physical bounds.
    # Legacy units are 1000 per 240 cells. Missing width is already physical,
    # but a text label without ANY size used the 20-unit font.
    if "width" in shape:
        width = _number(shape.pop("width"), "decor.width")
        if not 0.1 <= width <= 30:
            raise ValueError("invalid legacy decor width")
        shape.setdefault("width_cm", width * old_cm * 240 / 1000)
    if shape["kind"] == "text" and "size_cm" not in shape:
        sizes = {"s": 14, "m": 20, "l": 30}
        size = shape.pop("size", "m")
        if not isinstance(size, str) or size not in sizes:
            raise ValueError("invalid legacy decor size")
        font: float = sizes[size]
        if "scale" in shape:
            scale = _number(shape.pop("scale"), "decor.scale")
            if not 0.15 <= scale <= 20:
                raise ValueError("invalid legacy decor scale")
            font = 20 * scale
        shape["size_cm"] = font * old_cm * 240 / 1000


def scale_extras(space: dict, factor: float, target_cm: float) -> None:
    """Scale space-owned supplemental geometry; leave cell_cm to the caller."""
    if _number(factor, "factor") <= 0 or _number(target_cm, "target_cm") <= 0:
        raise ValueError("invalid physical scale")
    for shape in _records(space, "decor"):
        kind = shape.get("kind")
        if kind == "line":
            _fields(shape, factor, "x1", "y1", "x2", "y2")
        elif kind == "text":
            _fields(shape, factor, "x", "y")
        elif kind in DECOR_BOX_KINDS:
            _fields(shape, factor, "x", "y", "w", "h")
        else:
            raise ValueError("unknown decor geometry")
        _legacy_style(shape, factor * target_cm)

    for stair in _records(space, "stairs"):
        if stair.get("kind") == "straight":
            _fields(stair, factor, "x", "y", "width", "length")
        elif stair.get("kind") == "spiral":
            _fields(stair, factor, "x", "y", "radius")
        else:
            raise ValueError("unknown stair geometry")

    for key in ("led_strips", "room_drafts"):
        for item in _records(space, key):
            points = item.get("points")
            if not isinstance(points, list) or len(points) < 2:
                raise ValueError(f"invalid {key} points")
            for index, point in enumerate(points):
                if not isinstance(point, list) or len(point) != 2:
                    raise ValueError(f"invalid {key} point")
                points[index] = [_coordinate(v, factor, key) for v in point]


def _matrix(values: Any, factor: float) -> list[float]:
    # M maps raw robot samples to plan coordinates. Scale both rows, including
    # their translations. Neither robot samples nor history are plan geometry.
    try:
        matrix = normalize_route_matrix(values)
    except OverflowError as error:
        raise ValueError("unrepresentable vacuum calibration") from error
    if matrix is None:
        raise ValueError("invalid vacuum calibration")
    result = [value * factor for value in matrix]
    if any(not math.isfinite(new) or (old != 0 and new == 0)
           for old, new in zip(matrix, result, strict=True)):
        raise ValueError("unrepresentable vacuum calibration")
    return result


def scale_marker_extras(marker: dict, scales: dict[str, float], target_cm: float) -> None:
    """Rebase calibrations by their actual owner, not the visible floor.

    Orphans have no source space to convert: keep them intact for the existing
    dormant-reference recovery path, never guess a scale from a different floor.
    """
    owner = scales.get(str(marker.get("space") or ""))
    vacuum = marker.get("vacuum")
    if isinstance(vacuum, dict):
        if vacuum.get("map_routes") is not None:
            for route in _records(vacuum, "map_routes"):
                factor = scales.get(str(route.get("space") or ""))
                if factor is not None and factor != 1 and route.get("calibration") is not None:
                    route["calibration"] = _matrix(route["calibration"], factor)
        # A legacy map is relative to the dock. Keep the dictionary separate:
        # an explicit empty routes list must still suppress legacy fallback.
        legacy = vacuum.get("calibration")
        if isinstance(legacy, dict) and owner is not None and owner != 1:
            for map_id, matrix in legacy.items():
                legacy[map_id] = _matrix(matrix, owner)

    radar = marker.get("radar")
    if not isinstance(radar, dict) or radar.get("version") != 1 or owner in (None, 1):
        return
    mount, calibration = radar.get("mount"), radar.get("calibration")
    if not isinstance(mount, dict) or not isinstance(calibration, dict):
        raise ValueError("invalid radar geometry")
    old_cm = _number(calibration.get("cell_cm"), "radar.calibration.cell_cm")
    if not math.isclose(old_cm, owner * target_cm, abs_tol=1e-9):
        raise ValueError("radar calibration does not match the source scale")
    _fields(mount, owner, "x", "y")
    if calibration.get("refs") is not None:
        for ref in _records(calibration, "refs"):
            plan = ref.get("plan")
            if not isinstance(plan, dict):
                raise ValueError("invalid radar reference")
            _fields(plan, owner, "x", "y")
    calibration["cell_cm"] = target_cm
