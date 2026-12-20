"""Versioned, copy-only decoders for stored plans and portable imports.

Revision, locks and durable recovery belong to store.py. This module never
guesses a structural wall migration or rewrites an unrepresentable old value.
"""
from __future__ import annotations

import math as math
from copy import deepcopy as deepcopy
from dataclasses import dataclass as dataclass
from typing import Any as Any

from .constants import MAX_CONFIG_TEXT as MAX_CONFIG_TEXT
from .constants import PLAN_MODEL_VERSION as PLAN_MODEL_VERSION
from .coordinate_units import migration_cell_cm as migration_cell_cm
from .geometry_migration import migrate_config as migrate_config
from .geometry_migration import migrate_layout as migrate_layout
from .geometry_migration import pending_from_config as pending_from_config

CONFIG_MIGRATION_VERSION = 1
CONFIG_MIGRATION_PASSPORT = "config_migration"
CONFIG_MIGRATION_BACKUP = "config_migration_backup"
_GRID_PITCH = 1000.0 / 240.0


@dataclass(frozen=True)
class MigratedPair:
    config: dict[str, Any]
    layout: dict[str, Any]
    steps: tuple[str, ...]


def migration_version(passport: Any) -> int:
    """Absent is the original decoder; an unknown passport is never current."""
    if passport is None:
        return 0
    if not isinstance(passport, dict):
        raise ValueError("invalid config migration passport")
    version = passport.get("version")
    if isinstance(version, bool) or not isinstance(version, int) or not 0 <= version <= CONFIG_MIGRATION_VERSION:
        raise ValueError("unsupported config migration version")
    return version


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    try:
        return float(value) if math.isfinite(value) else None
    except OverflowError:
        return None


def _records(owner: dict[str, Any], key: str):
    values = owner.get(key)
    if isinstance(values, list):
        yield from (item for item in values if isinstance(item, dict))


def _settings(owner: dict[str, Any]) -> dict[str, Any]:
    value = owner.get("settings")
    return value if isinstance(value, dict) else {}


def _in_range(value: Any, minimum: float, maximum: float) -> bool:
    number = _number(value)
    return number is not None and minimum <= number <= maximum


def _scalar_edits_v1(config: dict[str, Any]):
    """Propose only applicable edits. The same predicates decide copy/no-op."""
    for marker in _records(config, "markers"):
        if marker.get("display") == "ripple":
            yield "display-ripple", marker, {"display": "icon_ripple"}, ()
        vacuum = marker.get("vacuum")
        if (isinstance(vacuum, dict) and "trail" in vacuum
            and (vacuum["trail"] is None or isinstance(vacuum["trail"], bool))
            and (vacuum.get("trail_mode") is None or vacuum["trail_mode"] in ("never", "cleaning", "always"))):
            mode = vacuum.get("trail_mode")
            yield "vacuum-trail", vacuum, {
                "trail_mode": mode if mode is not None else ("never" if vacuum["trail"] is False else "cleaning"),
            }, ("trail",)

    for space in _records(config, "spaces"):
        if "segments" in space:
            yield "derived-segments", space, {}, ("segments",)
        axes = ("plan_scale_x", "plan_scale_y")
        if ("plan_scale" in space
            and (space["plan_scale"] is None or _in_range(space["plan_scale"], 0.01, 100))
            and all(space.get(axis) is None or _in_range(space[axis], 0.01, 100) for axis in axes)):
            uniform = space["plan_scale"] if space["plan_scale"] is not None else 1.0
            yield "plan-scale", space, {axis: uniform for axis in axes if space.get(axis) is None}, ("plan_scale",)
        settings = _settings(space)
        if (settings.get("fill_mode") == "glow"
            and ("glow_enabled" not in settings or isinstance(settings["glow_enabled"], bool))):
            yield "space-glow", settings, {"glow_enabled": settings.get("glow_enabled", True), "fill_mode": "none"}, ()
        for room in _records(space, "rooms"):
            local = _settings(room)
            glow = local.get("glow")
            if local.get("fill_mode") == "glow" and (glow is None or isinstance(glow, bool)):
                yield "room-glow", local, {"glow": True if glow is None else glow}, ("fill_mode",)

        # Do not infer units for an unknown source. Geometry/import validation
        # and the read-only fallback own the remaining style representation.
        try:
            cell = migration_cell_cm(space)
        except ValueError:
            continue
        for shape in _records(space, "decor"):
            if ("width" in shape and _in_range(shape["width"], 0.1, 30)
                and ("width_cm" not in shape or _in_range(shape["width_cm"], 0.1, 100))):
                width = shape["width_cm"] if "width_cm" in shape else shape["width"] / _GRID_PITCH * cell
                if 0.1 <= width <= 100:
                    yield "decor-width", shape, {"width_cm": width}, ("width",)
            if (shape.get("kind") == "text" and ("size" in shape or "scale" in shape)
                and ("scale" not in shape or _in_range(shape["scale"], 0.15, 20))
                and ("size" not in shape or shape["size"] in ("s", "m", "l"))
                and ("size_cm" not in shape or _in_range(shape["size_cm"], 0.1, 2000))):
                scale = shape.get("scale", {"s": 0.7, "m": 1.0, "l": 1.5}.get(shape.get("size"), 1.0))
                size = shape["size_cm"] if "size_cm" in shape else 20.0 * scale / _GRID_PITCH * cell
                if 0.1 <= size <= 2000:
                    yield "decor-text-size", shape, {"size_cm": size}, ("size", "scale")

    settings = _settings(config)
    if ("weather_entity" in settings and (settings["weather_entity"] is None
        or isinstance(settings["weather_entity"], str) and len(settings["weather_entity"]) <= MAX_CONFIG_TEXT)):
        yield "weather-option", settings, {}, ("weather_entity",)
    if settings.get("filter_seeded") is True and isinstance(settings.get("show_all"), bool):
        yield "seeded-show-all", settings, {}, ("show_all",)


def _scalars_v1(config: dict[str, Any]) -> list[str]:
    steps: list[str] = []
    for step, record, values, retired in _scalar_edits_v1(config):
        record.update(values)
        for key in retired:
            record.pop(key, None)
        steps.append(step)
    return steps


def canonical_config(config: dict[str, Any]) -> dict[str, Any]:
    """The config-only write decoder, after strict scalar validation.

    Incoming config/set must pass its existing model-downgrade guard first.
    Coordinate-frame migration needs the pair and is deliberately absent here.
    """
    if not _has_scalar_edits(config):
        return config
    result = deepcopy(config)
    _scalars_v1(result)
    return result


def _has_scalar_edits(config: dict[str, Any]) -> bool:
    """Only proven scalar edits justify copying the source pair."""
    return next(_scalar_edits_v1(config), None) is not None


def needs_canonical_config(config: dict[str, Any]) -> bool:
    return _needs_v1(config)


def _needs_v1(config: dict[str, Any]) -> bool:
    """Conservative ordinary-write scope fence, including retained selectors.

    An unconvertible legacy value is not a licence to skip full validation.
    Read-side copy/no-op uses the narrower applicable edit predicate.
    """
    settings = config.get("settings") or {}
    if ("weather_entity" in settings and (settings["weather_entity"] is None
        or isinstance(settings["weather_entity"], str) and len(settings["weather_entity"]) <= MAX_CONFIG_TEXT)):
        return True
    if settings.get("filter_seeded") is True and "show_all" in settings:
        return True
    for marker in config.get("markers") or []:
        if marker.get("display") == "ripple" or isinstance(marker.get("vacuum"), dict) and "trail" in marker["vacuum"]:
            return True
    for space in config.get("spaces") or []:
        if any(key in space for key in ("aspect", "plan_scale", "segments")):
            return True
        if (space.get("settings") or {}).get("fill_mode") == "glow":
            return True
        if any((room.get("settings") or {}).get("fill_mode") == "glow" for room in space.get("rooms") or []):
            return True
        if any("width" in shape or shape.get("kind") == "text" and ("size" in shape or "scale" in shape)
               for shape in space.get("decor") or []):
            return True
    return False


def migrate_pair(
    config: dict[str, Any], layout: dict[str, Any], *,
    passport: Any = None, square_pending: dict[str, float] | None = None,
) -> MigratedPair:
    """Decode all supported releases in order, before schema/host proof/use.

    The passport versions the decoder, not geometry or the user's settings.
    Even a v1 writer may receive an old backup again, so selectors remain
    authoritative. A current document is an exact no-op, including omission.
    """
    migration_version(passport)
    if not isinstance(config, dict) or not isinstance(layout, dict):
        raise ValueError("invalid config migration document")
    model = config.get("model_version", 0)
    if isinstance(model, bool) or not isinstance(model, int) or not 0 <= model <= PLAN_MODEL_VERSION:
        raise ValueError("unsupported plan model version")
    factors = {**(square_pending or {}), **pending_from_config(config)}
    if not factors and not _has_scalar_edits(config):
        return MigratedPair(config, layout, ())
    result = deepcopy(config)
    positions = deepcopy(layout) if factors else layout
    steps: list[str] = []
    if factors:
        migrate_config(result)
        migrate_layout(positions, factors)
        steps.append("square-canvas")
    steps.extend(_scalars_v1(result))
    return MigratedPair(result, positions, tuple(dict.fromkeys(steps)))
