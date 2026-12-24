"""One-time coordinate transition. This module never writes either store."""
from __future__ import annotations

from copy import deepcopy
from math import isfinite

import voluptuous as vol

from ..contact_basis import valid_contact_basis
from ..coordinate_units import COORDINATE_VERSION, migration_cell_cm
from ..graph_validation_scope import graph_validation_scope
from ..graph_write import normalize_graph_config
from ..pair_admission import prove_pair
from .config_migrations import migrate_pair
from .scale_extras import scale_extras, scale_marker_extras
from .scale_structure import scale_structure


def _factor(space: dict) -> float:
    factor = migration_cell_cm(space)
    space.setdefault("cell_cm", factor)
    return factor


def _backdrop(space: dict, factor: float) -> None:
    if factor == 1 or not (space.get("plan_url") or any(
        key in space for key in ("plan_x", "plan_y", "plan_scale", "plan_scale_x", "plan_scale_y")
    )):
        return
    aspect = space.get("plan_aspect")
    if aspect is None:
        aspect = 1
    if not 0.05 <= aspect <= 20:
        raise ValueError("invalid backdrop ratio")
    uniform = space.pop("plan_scale", None)
    # planRect stores offsets relative to the aspect-fitted origin, not (0,0).
    for axis, extent in (("x", aspect), ("y", 1 / aspect)):
        origin = (1 - min(1.0, extent)) / 2
        offset = space.get("plan_" + axis)
        scale = space.get("plan_scale_" + axis)
        if scale is None:
            scale = uniform
        space["plan_" + axis] = (offset if offset is not None else 0) * factor + origin * (factor - 1)
        space["plan_scale_" + axis] = (scale if scale is not None else 1) * factor


def _positions(config: dict, layout: dict, scales: dict[str, float]) -> None:
    """Scale every position with its floor.

    A position left behind by a deleted floor has no scale and no place to be
    shown (#1995). Without a marker or a room on a remaining floor it is not
    carried over; the verified source keeps it. `src/view-source-coordinates.ts`
    follows the same rule.
    """
    owners: dict[str, set[str]] = {}
    for space in config["spaces"]:
        for room in space.get("rooms", []):
            owners.setdefault("rl_" + room["id"], set()).add(space["id"])
    for marker in config.get("markers", []):
        if marker.get("space") in scales:
            owners.setdefault(marker["id"], set()).add(marker["space"])
        scale_marker_extras(marker, scales, 1)
    for key, position in list(layout.items()):
        owner = position.get("s")
        if any(type(position[axis]) not in (int, float) or not isfinite(position[axis]) for axis in ("x", "y")):
            raise ValueError("invalid device position")
        if owner in scales:
            factor = scales[owner]
        else:
            if owner and key not in owners:
                del layout[key]
                continue
            factors = {scales[s] for s in owners.get(key, set())} or set(scales.values())
            if len(factors) != 1:
                raise ValueError("ambiguous position without a source space")
            factor = factors.pop()
        for axis in ("x", "y"):
            position[axis] *= factor
        basis = position.get("contact_basis")
        if valid_contact_basis(basis):
            for axis in ("x", "y"):
                basis["at"][axis] *= factor
            basis["diameter"] *= factor
            basis["box"] = [v * factor for v in basis["box"]]
            if not valid_contact_basis(basis):
                raise ValueError("unrepresentable device contact")


def _convert(config: dict, layout: dict) -> tuple[dict, dict]:
    decoded = migrate_pair(config, layout)
    source, positions = deepcopy(decoded.config), deepcopy(decoded.layout)
    scales = {space["id"]: _factor(space) for space in source["spaces"]}
    if len(scales) != len(source["spaces"]):
        raise ValueError("duplicate space id")
    candidate = normalize_graph_config(source)
    for space in candidate["spaces"]:
        if "coordinate_version" in space:
            continue
        factor = scales[space["id"]]
        scale_structure(space, factor)
        scale_extras(space, factor, 1)
        if "view_box" in space and space["view_box"] is not None:
            space["view_box"] = [value * factor for value in space["view_box"]]
        _backdrop(space, factor)
        # Keep a read-compatible shadow for old display-only clients.
        space.update(coordinate_version=COORDINATE_VERSION, cell_cm=1)
    _positions(candidate, positions, scales)
    prove_pair(candidate, positions, decoded.config)
    return candidate, positions


def normalize_pair(config: dict, layout: dict) -> tuple[dict, dict]:
    """Convert units for an admitted pair. The boundary owns format refusal."""
    try:
        with graph_validation_scope():
            return _convert(config, layout)
    except (vol.Invalid, KeyError, TypeError, ArithmeticError, AttributeError, IndexError) as err:
        raise ValueError(f"invalid coordinate migration: {err}") from err
