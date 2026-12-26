"""Admit one incoming pair as a proven current plan. Never writes a store."""
from __future__ import annotations

from copy import deepcopy
from math import isfinite

import voluptuous as vol

from .graph_validation_scope import graph_validation_scope
from .graph_write import (
    check_graph_config_size,
    normalize_graph_config,
    verify_projection,
)
from .plan_format import is_current_pair, require_supported_plan_format
from .radar_validation import validate_marker_radars
from .validation import (
    CONFIG_SCHEMA,
    LAYOUT_SCHEMA,
    validate_marker_vacuum_routes,
)


def prove_pair(candidate: dict, positions: dict, source: dict) -> None:
    """The one proof of a ready pair, current by birth or freshly converted.

    Validate a detached copy: schema defaults and removal of unknown fields
    are not a licence to rewrite unrelated user settings.
    """
    checked = CONFIG_SCHEMA(deepcopy(candidate))
    validate_marker_radars(checked, source, allow_inactive_spatial_refs=True)
    validate_marker_vacuum_routes(checked, source, allow_inactive_missing_space=True)
    LAYOUT_SCHEMA(deepcopy(positions))
    for space in checked["spaces"]:
        verify_projection(space)
    check_graph_config_size(candidate)


def _current(config: dict, layout: dict) -> tuple[dict, dict]:
    candidate, positions = normalize_graph_config(config), deepcopy(layout)
    if len({space["id"] for space in candidate["spaces"]}) != len(candidate["spaces"]):
        raise ValueError("duplicate space id")
    for space in candidate["spaces"]:
        # Already verified; an omitted read-compatible shadow is filled in.
        space.update(cell_cm=1)
    for position in positions.values():
        if any(type(position[axis]) not in (int, float) or not isfinite(position[axis]) for axis in ("x", "y")):
            raise ValueError("invalid device position")
    prove_pair(candidate, positions, config)
    return candidate, positions


def admit_pair(config: dict, layout: dict) -> tuple[dict, dict]:
    """Prove a current pair as it is; convert only a historical one.

    Host API: the documented coordinate conversion outside Home Assistant
    (docs/CORE-HOST.md, "Convert a stored project to centimetres"). Every
    refusal is a ValueError and the source pair is never modified.
    """
    require_supported_plan_format(config, layout)
    if not is_current_pair(config, layout):
        from .historical.scale_migration import normalize_pair

        return normalize_pair(config, layout)
    try:
        with graph_validation_scope():
            return _current(config, layout)
    except (vol.Invalid, KeyError, TypeError, ArithmeticError, AttributeError, IndexError) as err:
        raise ValueError(f"invalid plan pair: {err}") from err
