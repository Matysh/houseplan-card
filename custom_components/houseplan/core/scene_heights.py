"""Physical centimetres for the 3D wall cut, openings, furniture and stairs."""
from __future__ import annotations

import voluptuous as vol

SCENE_HEIGHTS_API = 1


def _strict_number(value: object) -> int | float:
    if (type(value) is not int and type(value) is not float) or value != value:
        raise vol.Invalid("3D height must be a number")
    return value


WALL_SECTION_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=1, max=600))
OPENING_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=1, max=600))
SILL_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=0, max=600))
FURNITURE_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=0.1, max=10000))
STAIR_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=1, max=10000))
FURNITURE_ELEVATION_CM = vol.All(_strict_number, vol.Range(min=0, max=10000))


def opening_height_fields(opening: dict) -> tuple[str, ...]:
    kind = opening.get("type")
    if kind == "window":
        return "height_cm", "sill_height_cm"
    if kind == "door":
        return ("height_cm",)
    return ()


def normalize_opening_heights(opening: dict) -> dict:
    """Validate only heights applicable to the resulting opening type."""
    allowed = opening_height_fields(opening)
    for field, bounds in (("height_cm", OPENING_HEIGHT_CM), ("sill_height_cm", SILL_HEIGHT_CM)):
        if field not in opening:
            continue
        if field not in allowed:
            opening.pop(field)
            continue
        try:
            bounds(opening[field])
        except vol.Invalid as error:
            error.prepend([field])
            raise
    return opening


def _records(parent: dict, field: str) -> dict[str, dict]:
    rows = parent.get(field)
    if not isinstance(rows, list):
        return {}
    return {
        row["id"]: row for row in rows
        if isinstance(row, dict) and isinstance(row.get("id"), str)
    }


def preserve_scene_heights(candidate: dict, previous: dict | None, writer: object) -> None:
    """Keep omitted heights from earlier ordinary writers; new writers own resets."""
    if not previous or (type(writer) is int and writer == SCENE_HEIGHTS_API):
        return
    old = _records(previous, "spaces")
    for identity, space in _records(candidate, "spaces").items():
        before = old.get(identity)
        if before is None:
            continue
        old_settings = before.get("settings")
        if isinstance(old_settings, dict) and "wall_section_height_cm" in old_settings:
            settings = space.setdefault("settings", {})
            if isinstance(settings, dict):
                settings.setdefault("wall_section_height_cm", old_settings["wall_section_height_cm"])
        old_openings = _records(before, "openings")
        for opening_id, opening in _records(space, "openings").items():
            previous_opening = old_openings.get(opening_id, {})
            for field in opening_height_fields(opening):
                if field in previous_opening:
                    opening.setdefault(field, previous_opening[field])
        old_decor = _records(before, "decor")
        for decor_id, item in _records(space, "decor").items():
            previous_item = old_decor.get(decor_id, {})
            if item.get("kind") == previous_item.get("kind") == "furniture":
                for field in ("height_cm", "elevation_cm"):
                    if field in previous_item:
                        item.setdefault(field, previous_item[field])
