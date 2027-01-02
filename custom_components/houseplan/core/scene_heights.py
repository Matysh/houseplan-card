"""Physical centimetres for the 3D wall cut, openings, furniture and stairs."""
from __future__ import annotations

import voluptuous as vol

SCENE_HEIGHTS_API = 1
OPENING_HEIGHT_DEFAULTS_API = 1
OPENING_SPAN_HEIGHT_API = 1
SCENE_HEIGHTS_WITH_DEFAULTS_WRITER = 2
SCENE_HEIGHTS_WITH_SPAN_WRITER = 3
VARIABLE_SPAN_OPENINGS = ("passage", "gate")
SPACE_OPENING_HEIGHT_DEFAULT_FIELDS = (
    "door_height_default_cm", "window_sill_default_cm", "window_height_default_cm",
)


def _strict_number(value: object) -> int | float:
    if (type(value) is not int and type(value) is not float) or value != value:
        raise vol.Invalid("3D height must be a number")
    return value


WALL_SECTION_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=1, max=600))
OPENING_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=1, max=600))
SILL_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=0, max=600))
ROOM_LABEL_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=0, max=600))
FURNITURE_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=0.1, max=10000))
STAIR_HEIGHT_CM = vol.All(_strict_number, vol.Range(min=1, max=10000))
FURNITURE_ELEVATION_CM = vol.All(_strict_number, vol.Range(min=0, max=10000))


def opening_height_fields(opening: dict) -> tuple[str, ...]:
    kind = opening.get("type")
    if kind == "window":
        return "height_cm", "sill_height_cm"
    if kind == "door" or kind in VARIABLE_SPAN_OPENINGS:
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
    writer_version = writer if type(writer) is int else None
    if not previous or writer_version == SCENE_HEIGHTS_WITH_SPAN_WRITER:
        return
    preserve_existing_dimensions = writer_version not in (SCENE_HEIGHTS_API, SCENE_HEIGHTS_WITH_DEFAULTS_WRITER)
    fields: tuple[str, ...] = () if writer_version == SCENE_HEIGHTS_WITH_DEFAULTS_WRITER else SPACE_OPENING_HEIGHT_DEFAULT_FIELDS
    if preserve_existing_dimensions:
        fields += ("wall_section_height_cm",)
    old = _records(previous, "spaces")
    for identity, space in _records(candidate, "spaces").items():
        before = old.get(identity)
        if before is None:
            continue
        old_settings = before.get("settings")
        if isinstance(old_settings, dict) and any(field in old_settings for field in fields):
            settings = space.setdefault("settings", {})
            if isinstance(settings, dict):
                for field in fields:
                    if field in old_settings:
                        settings.setdefault(field, old_settings[field])
        old_openings = _records(before, "openings")
        for opening_id, opening in _records(space, "openings").items():
            previous_opening = old_openings.get(opening_id, {})
            kind = opening.get("type")
            previous_kind = previous_opening.get("type")
            if kind in VARIABLE_SPAN_OPENINGS or previous_kind in VARIABLE_SPAN_OPENINGS:
                if kind != previous_kind:
                    # Older clients cannot set a fixed span height, but can
                    # still explicitly edit door and window dimensions.
                    if kind in VARIABLE_SPAN_OPENINGS:
                        opening.pop("height_cm", None)
                    continue
            elif not preserve_existing_dimensions:
                continue
            for field in opening_height_fields(opening):
                if field in previous_opening:
                    opening.setdefault(field, previous_opening[field])
        if not preserve_existing_dimensions:
            continue
        old_decor = _records(before, "decor")
        for decor_id, item in _records(space, "decor").items():
            previous_item = old_decor.get(decor_id, {})
            if item.get("kind") == previous_item.get("kind") == "furniture":
                for field in ("height_cm", "elevation_cm"):
                    if field in previous_item:
                        item.setdefault(field, previous_item[field])
