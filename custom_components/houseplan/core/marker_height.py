"""Physical dimensions and per-space limits for stored 3D marker heights."""
from __future__ import annotations

import voluptuous as vol

from .light_models import LINK, iter_light_models, light_model_spaces

# The world-space diameter of the standard 2.25%-wide marker on the reference
# 240-cell, 5 cm canvas. Match src/marker-height.ts and the 140 cm wall cut.
_REFERENCE_DIAMETER_CM = 2.25 / 100 * 240 * 5
_DEFAULT_SECTION_CM = 140
_MAX_SECTION_CM = 600
_ICON_THICKNESS_CM = _REFERENCE_DIAMETER_CM * 0.24
_LED_THICKNESS_CM = _REFERENCE_DIAMETER_CM * 0.075


def marker_height_number(value: object) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 <= value <= _MAX_SECTION_CM:
        raise vol.Invalid("3D marker height must be a finite number within the allowed range")
    return float(value)


def _placement(config: dict) -> tuple[dict, dict, dict, str | None]:
    spaces = {space["id"]: space for space in config.get("spaces", [])}
    areas = {
        room["area"]: space_id
        for space_id, space in spaces.items()
        for room in space.get("rooms", [])
        if room.get("area")
    }
    strips = {
        strip["marker"]: space_id
        for space_id, space in spaces.items()
        for strip in space.get("led_strips", [])
        if strip.get("marker") and strip.get("active") is not False
    }
    return spaces, areas, strips, next(iter(spaces), None)


def _marker_range(marker: dict, placement: tuple[dict, dict, dict, str | None]) -> tuple[str | None, bool, float]:
    spaces, areas, strips, first = placement
    strip_space = strips.get(marker["id"])
    area_space = areas.get(marker.get("area")) if marker.get("binding") != "virtual" else None
    space_id = strip_space or area_space or marker.get("space") or first
    settings = spaces.get(space_id, {}).get("settings") or {}
    section = settings.get("wall_section_height_cm", _DEFAULT_SECTION_CM)
    return space_id, bool(strip_space), section


def _assert_limit(height: float, index: int, strip: bool, section: float) -> None:
    max_height = max(0, section - (_LED_THICKNESS_CM if strip else _ICON_THICKNESS_CM))
    if height > max_height + 8e-13:
        raise vol.Invalid("3D marker height exceeds its space's limit", path=["markers", index, "height_cm"])


def validate_marker_height_representations(config: dict) -> dict:
    """Read retained elevations independently of today's cut or representation."""
    for index, marker in enumerate(config.get("markers", [])):
        height = marker.get("height_cm")
        if height is not None and not marker.get("removed"):
            # The thinnest possible representation supplies the absolute bound.
            # Contextual limits belong to authored writes, not loading/restoring.
            _assert_limit(height, index, True, _MAX_SECTION_CM)
    return config


def _attachment(marker: dict, strips: dict) -> tuple:
    return (*[marker.get(name) for name in ("binding", "space", "area", "room_id")], strips.get(marker["id"]))


def validate_marker_height_changes(config: dict, previous: dict | None) -> None:
    """Validate newly authored height or placement without erasing old values."""
    placement, old_placement = _placement(config), _placement(previous or {})
    old = {marker["id"]: marker for marker in (previous or {}).get("markers", []) if not marker.get("removed")}
    # #1803: while a model is shown the icon height is only kept for the return.
    # Leaving the model never fails either: a height above the cut shows as automatic.
    models = {**light_model_spaces(config, active=True), **light_model_spaces(previous or {}, active=True)}
    # A rebound device has a new ID. Its shown model is still the same item and names the old one.
    owners = {(space["id"], item["id"]): item[LINK]["marker"] for space, item in iter_light_models(previous)}
    renamed = {item[LINK]["marker"]: owners.get((space["id"], item["id"]))
               for space, item in iter_light_models(config) if item[LINK].get("active")}
    for index, marker in enumerate(config.get("markers", [])):
        height = marker.get("height_cm")
        if height is None or marker.get("removed"):
            continue
        old_marker = old.get(marker["id"]) or old.get(renamed.get(marker["id"]))
        if (old_marker and old_marker.get("height_cm") == height
                and (marker["id"] in models
                     or _attachment(old_marker, old_placement[2]) == _attachment(marker, placement[2]))):
            continue
        _, strip, section = _marker_range(marker, placement)
        _assert_limit(height, index, strip, section)
    # Records containing only a marker do not carry node heights or an ID.
    # Only an identified strip can inherit previously authorized node heights.
    old_strips = {(space["id"], strip["id"]): strip["heights_cm"]
                  for space in (previous or {}).get("spaces", [])
                  for strip in space.get("led_strips", [])
                  if strip.get("id") and strip.get("heights_cm")}
    for floor_index, space in enumerate(config.get("spaces", [])):
        section = (space.get("settings") or {}).get("wall_section_height_cm", _DEFAULT_SECTION_CM)
        limit = max(0, section - _LED_THICKNESS_CM)
        for strip_index, strip in enumerate(space.get("led_strips", [])):
            heights = strip.get("heights_cm")
            if not heights:
                continue
            before = old_strips.get((space["id"], strip.get("id")), ())
            for index, height in enumerate(heights):
                if height is None or index < len(before) and height == before[index]:
                    continue
                if height > limit + 8e-13:
                    raise vol.Invalid("3D LED node height exceeds its space's limit",
                                      path=["spaces", floor_index, "led_strips", strip_index, "heights_cm", index])
