"""Per-space lighting settings and the legacy appearance boundary (#2036)."""
from __future__ import annotations

from copy import deepcopy
from typing import Any

import voluptuous as vol

LIGHTING_VERSION = "plan_lighting_version"
LIGHTING_API = "plan_lighting_api"
LIGHTING_BACKUP = "lighting_migration_backup"
MOVED_SCALARS = {
    "bg_mode": "static", "bg_color": None, "north_deg": None, "sun_rays": False,
    "sun_ray_origin": "inner", "moon": False, "glow_radius_cm": 300,
}
MOVED_COLORS = {
    "glow_light": {"c": "#ffd9a0", "a": 0.85},
    "light_on": {"c": "#ffd45c", "a": 0.18},
    "light_off": {"c": "#9aa0a6", "a": 0.14},
    "light_none": {"c": "#6b7480", "a": 0},
}
LIGHTING_FIELDS = (
    *MOVED_SCALARS, "background_images", "time_lighting_3d", "constant_light_3d", "fill_colors",
)


def _object(value: Any) -> dict:
    return value if isinstance(value, dict) else {}


def lighting_settings_version(value: Any) -> int:
    if type(value) is not int or value != 1:
        raise vol.Invalid("unsupported plan lighting settings version")
    return value


def lighting_migrated(settings: dict) -> bool:
    if LIGHTING_VERSION not in settings:
        return False
    lighting_settings_version(settings[LIGHTING_VERSION])
    return True


def constant_light(value: Any) -> str:
    return value if value in ("night", "twilight") else "day"


def materialize_space_lighting(space: dict, general: dict | None = None, *, new: bool = False) -> dict:
    """Resolve a space independently; do not inherit again after it migrates."""
    settings = _object(space.get("settings"))
    if lighting_migrated(settings):
        return space
    inherited = _object(general)
    colors = _object(settings.get("fill_colors"))
    inherited_colors = _object(inherited.get("fill_colors"))
    next_settings = {**settings, LIGHTING_VERSION: 1}
    for name, fallback in MOVED_SCALARS.items():
        value = settings.get(name)
        if value is None:
            value = inherited.get(name)
        if value is None:
            value = {"bg_mode": "daynight", "moon": True}.get(name, fallback) if new else fallback
        if value is not None:
            next_settings[name] = value
        else:
            next_settings.pop(name, None)
    next_settings["time_lighting_3d"] = settings.get("time_lighting_3d") is not False
    next_settings["constant_light_3d"] = constant_light(settings.get("constant_light_3d"))
    next_settings["fill_colors"] = {**colors, **{
        key: deepcopy(colors.get(key) or inherited_colors.get(key) or fallback)
        for key, fallback in MOVED_COLORS.items()
    }}
    return {**space, "settings": next_settings}


def _without_moved_global(general: dict) -> dict:
    result = {key: value for key, value in general.items() if key not in MOVED_SCALARS}
    if "fill_colors" in result:
        result["fill_colors"] = {key: value for key, value in _object(result["fill_colors"]).items()
                                 if key not in MOVED_COLORS}
    return result


def materialize_plan_lighting(config: dict) -> dict:
    """Canonical settings-only upgrade; no write, geometry or device changes here."""
    spaces = config.get("spaces") or []
    general = _object(config.get("settings"))
    projected = [materialize_space_lighting(space, general) for space in spaces]
    cleaned = _without_moved_global(general)
    if all(next_space is space for next_space, space in zip(projected, spaces, strict=True)) and cleaned == general:
        return config
    return {**config, "spaces": projected, "settings": cleaned}


def _legacy_lighting_value(settings: dict, key: str) -> object:
    value = settings.get(key)
    if key == "background_images" and isinstance(value, dict):
        if value.get("mode") == "off" and not any(v for k, v in value.items() if k != "mode"):
            return None
    return value


def prepare_lighting_write(candidate: dict, previous: dict | None, capability: object) -> dict:
    """An ordinary write never migrates an existing space or silently drops a legacy clear."""
    modern = type(capability) is int and capability == 1
    before = {space.get("id"): _object(space.get("settings"))
              for space in (previous or {}).get("spaces") or []}
    incoming = candidate.get("spaces")
    if not isinstance(incoming, list) or not all(isinstance(space, dict) for space in incoming):
        return candidate  # the type schema will report invalid input
    migrated = {identity for identity, settings in before.items() if lighting_migrated(settings)}
    if migrated != before.keys():
        # A failed startup snapshot is not bypassed by applying a modern draft.
        # Legacy writes may continue on a completely legacy plan without conversion.
        if modern or migrated or any(lighting_migrated(_object(space.get("settings"))) for space in incoming):
            raise vol.Invalid("House Plan could not back up lighting settings. Check available disk space, "
                              "restart Home Assistant, then reload House Plan before saving.")
        return candidate
    general = _object(candidate.get("settings"))
    if not modern and not before:
        # New spaces need no migration snapshot; keep settings entered before the first floor.
        if not incoming:
            return candidate
        projected = [materialize_space_lighting(space, general, new=True) for space in incoming]
        return {**candidate, "spaces": projected, "settings": _without_moved_global(general)}
    if not modern:
        for name, fallback in MOVED_SCALARS.items():
            if name in general and general[name] != fallback:
                raise vol.Invalid("Reload House Plan before changing lighting or background settings")
        colors = _object(general.get("fill_colors"))
        if any(name in colors and colors[name] != default for name, default in MOVED_COLORS.items()):
            raise vol.Invalid("Reload House Plan before changing the lighting palette")
    projected = []
    for space in incoming:
        draft = space.get("settings")
        settings = _object(draft)
        old = before.get(space.get("id"))
        if old is None:
            projected.append(materialize_space_lighting(space, new=True))
        elif not modern:
            # Missing settings means an old caller did not edit settings. Inside
            # an explicit draft, absence is how a legacy editor clears a key.
            if isinstance(draft, dict) and any(
                _legacy_lighting_value(settings, key) != _legacy_lighting_value(old, key)
                for key in (*LIGHTING_FIELDS, LIGHTING_VERSION)
            ):
                raise vol.Invalid("Reload House Plan before changing per-space lighting")
            retained = {**settings, **{key: old[key] for key in (*LIGHTING_FIELDS, LIGHTING_VERSION) if key in old}}
            projected.append({**space, "settings": retained})
        else:
            if not lighting_migrated(settings):
                raise vol.Invalid("Reload House Plan before changing per-space lighting")
            projected.append(space)
    return {**candidate, "spaces": projected, "settings": _without_moved_global(general)}
