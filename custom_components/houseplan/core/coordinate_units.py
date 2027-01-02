"""Physical units of stored geometry, independent of editor and display settings."""
from __future__ import annotations

from typing import Any

COORDINATE_VERSION = 1
# An integer scale lets the exact graph keep fractional coordinates.
CM_PER_PLAN_UNIT = 240
CELL_CM_MIN = 0.1
CELL_CM_MAX = 1000.0


def plan_length_from_cm(cm: float) -> float:
    return cm / CM_PER_PLAN_UNIT


def plan_length_to_cm(distance: float) -> float:
    return distance * CM_PER_PLAN_UNIT


def source_plan_span_cm(space: dict[str, Any], *, legacy_default: float = 5) -> float:
    """Physical span of raw input; v1 is fixed, only archived formats get decoded."""
    if space.get("coordinate_version") == COORDINATE_VERSION:
        return CM_PER_PLAN_UNIT
    return CM_PER_PLAN_UNIT * float(space.get("cell_cm", legacy_default))


def coordinate_cm(space: dict[str, Any], *, legacy_default: float = 5) -> Any:
    """Centimetres per 1/240 canvas unit; preserve legacy precision and validation."""
    if space.get("coordinate_version") == COORDINATE_VERSION:
        return 1
    return space.get("cell_cm", legacy_default)


def migration_cell_cm(space: dict[str, Any]) -> float:
    """Resolve the source unit before decoding any fields that depend on it."""
    current = "coordinate_version" in space
    if current and (type(space["coordinate_version"]) is not int
                    or space["coordinate_version"] != COORDINATE_VERSION):
        raise ValueError("unsupported coordinate version")
    cell = space.get("cell_cm", 1 if current else 5)
    if type(cell) not in (int, float) or not CELL_CM_MIN <= cell <= CELL_CM_MAX:
        raise ValueError("invalid legacy cell size")
    if current and cell != 1:
        raise ValueError("inconsistent coordinate version")
    return cell
