"""One-time coordinate transition. This module never writes either store."""
from __future__ import annotations

from copy import deepcopy
from math import isfinite

import voluptuous as vol

from .config_migrations import migrate_pair
from .contact_basis import valid_contact_basis
from .coordinate_units import COORDINATE_VERSION, migration_cell_cm
from .graph_validation_scope import graph_validation_scope
from .graph_write import (
    check_graph_config_size,
    normalize_graph_config,
    verify_projection,
)
from .radar_validation import validate_marker_radars
from .scale_extras import scale_extras, scale_marker_extras
from .scale_structure import scale_structure
from .validation import (
    CONFIG_SCHEMA,
    LAYOUT_SCHEMA,
    validate_marker_vacuum_routes,
)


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
    owners: dict[str, set[str]] = {}
    for space in config["spaces"]:
        for room in space.get("rooms", []):
            owners.setdefault("rl_" + room["id"], set()).add(space["id"])
    for marker in config.get("markers", []):
        if marker.get("space") in scales:
            owners.setdefault(marker["id"], set()).add(marker["space"])
        scale_marker_extras(marker, scales, 1)
    for key, position in layout.items():
        owner = position.get("s")
        if owner in scales:
            factor = scales[owner]
        else:
            factors = {scales[s] for s in owners.get(key, set())} or set(scales.values())
            if len(factors) != 1:
                raise ValueError("ambiguous position without a source space")
            factor = factors.pop()
        for axis in ("x", "y"):
            value = position[axis]
            if type(value) not in (int, float) or not isfinite(value):
                raise ValueError("invalid device position")
            position[axis] = value * factor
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
    # Validate a detached copy: schema defaults and removal of unknown fields
    # are not a licence to rewrite unrelated user settings on startup.
    checked = CONFIG_SCHEMA(deepcopy(candidate))
    validate_marker_radars(checked, decoded.config, allow_inactive_spatial_refs=True)
    validate_marker_vacuum_routes(checked, decoded.config, allow_inactive_missing_space=True)
    LAYOUT_SCHEMA(deepcopy(positions))
    for space in checked["spaces"]:
        verify_projection(space)
    check_graph_config_size(candidate)
    return candidate, positions


def normalize_pair(config: dict, layout: dict) -> tuple[dict, dict]:
    """Recover historical units first, then convert and prove the entire pair."""
    try:
        with graph_validation_scope():
            return _convert(config, layout)
    except (vol.Invalid, KeyError, TypeError, ArithmeticError, AttributeError, IndexError) as err:
        raise ValueError(f"invalid coordinate migration: {err}") from err


def guard_coordinate_write(candidate: dict, previous: dict | None, capability: object) -> None:
    """Fence stale writers even after they have reloaded the current revision."""
    existing = (previous or {}).get("spaces") or []
    proposed = candidate.get("spaces", [])
    if not isinstance(proposed, list) or not all(isinstance(space, dict) for space in proposed):
        raise vol.Invalid("spaces must be a list of space records")
    # Creating the first space is already a coordinate-frame write. A
    # settings-only update with no plan does not create any geometry.
    if not ((not existing and proposed)
            or any("coordinate_version" in space for space in existing)):
        return
    if type(capability) is not int or capability != COORDINATE_VERSION:
        raise vol.Invalid("coordinate_api required; reload House Plan")
    old = {s["id"]: s for s in existing}
    for space in proposed:
        original = old.get(space.get("id"))
        if original is None or "coordinate_version" in original:
            try:
                if "coordinate_version" in space and migration_cell_cm(space) == 1:
                    continue
            except ValueError as err:
                raise vol.Invalid("cannot revert centimetre coordinates") from err
            raise vol.Invalid("cannot revert centimetre coordinates")
