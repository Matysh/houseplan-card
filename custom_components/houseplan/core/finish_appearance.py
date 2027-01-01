"""One-way upgrade from per-wall cuts and shared opening tint."""
from __future__ import annotations

import math
from copy import deepcopy
from typing import Any

import voluptuous as vol

from .room_appearance import resolve_space_appearance

FINISH_APPEARANCE_VERSION = "finish_appearance_version"
FINISH_APPEARANCE_BACKUP = "finish_appearance_migration_backup"


def wall_transparency_percent(value: Any) -> int:
    if type(value) is not int or not 0 <= value <= 100:
        raise vol.Invalid("Wall transparency must be a whole percentage from 0 to 100")
    return value


def finish_appearance_version(value: Any) -> int:
    if type(value) is not int or value != 1:
        raise vol.Invalid("Unsupported finish appearance version")
    return value


def _record(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def _rows(owner: dict, key: str) -> list[dict]:
    value = owner.get(key)
    return [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []


def _wall_tops(space: dict) -> list[dict | None]:
    graph = space.get("plan_graph")
    if isinstance(graph, dict):
        owners = [
            _record(edge.get("props")) for edge in _rows(graph, "edges")
            if edge.get("kind") in ("wall", "partition")
        ]
    else:
        owners = [*_rows(space, "wall_segments"), *_rows(space, "partitions")]
    return [
        *[_record(owner.get("finish")).get("top") for owner in owners],
        *[column.get("finish") for column in _rows(space, "wall_columns")],
    ]


def _legacy_leaf_edges(opening: dict) -> dict:
    if opening.get("type") != "door" or opening.get("light_transparent") is not True:
        return {}
    finish = _record(opening.get("finish"))
    if "leaf_edge" in finish or "legacy_leaf_edge_3d" in opening:
        return {}
    return {name: finish[name] for name in ("leaf_a", "leaf_b") if isinstance(finish.get(name), dict)}


def finish_appearance_pending(space: dict) -> bool:
    settings = _record(space.get("settings"))
    if "opening_accent_3d" in settings or "transparent_walls_3d" in settings:
        return True
    if space.get(FINISH_APPEARANCE_VERSION) == 1:
        return False
    return any(isinstance(top, dict) for top in _wall_tops(space)) or any(
        _legacy_leaf_edges(opening) for opening in _rows(space, "openings")
    )


def plan_finish_appearance_pending(config: dict) -> bool:
    return any(finish_appearance_pending(space) for space in _rows(config, "spaces"))


def materialize_plan_finish_appearance(config: dict) -> dict:
    pending = [index for index, space in enumerate(config.get("spaces") or [])
               if isinstance(space, dict) and finish_appearance_pending(space)]
    if not pending:
        return config

    result = deepcopy(config)
    for index in pending:
        space = result["spaces"][index]
        already_applied = space.get(FINISH_APPEARANCE_VERSION) == 1
        settings = _record(space.get("settings")).copy()
        accent = _record(settings.pop("opening_accent_3d", None))
        transparent = settings.pop("transparent_walls_3d", None)
        if not already_applied:
            if "wall_transparency_3d" not in settings and transparent is True:
                fill = resolve_space_appearance(space, result.get("settings"))["wall_fill"]
                alpha = _record(fill).get("a")
                if isinstance(alpha, int | float) and not isinstance(alpha, bool) and 0 <= alpha <= 1:
                    settings["wall_transparency_3d"] = math.floor(100 * (1 - alpha) + 0.5)
            shade = accent.get("c")
            valid_shade = isinstance(shade, str) and shade.lower() != "#ffffff" and accent.get("a", 1) != 0
            for opening in _rows(space, "openings"):
                if valid_shade and opening.get("type") != "passage":
                    opening.setdefault("legacy_tint_3d", accent)
                edges = _legacy_leaf_edges(opening)
                if edges:
                    opening["legacy_leaf_edge_3d"] = edges
            tops = _wall_tops(space)
            if tops and isinstance(tops[0], dict) and all(finish == tops[0] for finish in tops):
                space.setdefault("wall_cut_finish", tops[0])
        if settings or "settings" in space:
            space["settings"] = settings
        space[FINISH_APPEARANCE_VERSION] = 1
    return result
