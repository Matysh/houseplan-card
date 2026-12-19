"""Versioned opening features: lossless data contract, not another wall model."""
from __future__ import annotations

import math
from typing import Any

import voluptuous as vol

from .coordinate_canonicalization import LATTICE_GRID_N
from .coordinate_units import coordinate_cm
from .opening_features_model import clear_opening_bindings as clear_opening_bindings
from .opening_features_model import (
    reparameterize_opening_features as reparameterize_opening_features,
)

API_VERSION = 1
WINDOW_SECTIONS_API = 2
SECTION_EPSILON_CM = 0.000001


def _version(value):
    if type(value) is not int or value not in (API_VERSION, WINDOW_SECTIONS_API):
        raise vol.Invalid("Unsupported opening_features version")
    return value


def _text(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 512:
        raise vol.Invalid("Opening binding must be a nonempty string")
    return value


def _section_width(value: object) -> object:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        try:
            width = float(value)
            if math.isfinite(width) and width > 0 and math.isfinite(width * 10):
                if abs(width - round(width * 10) / 10) <= SECTION_EPSILON_CM:
                    return value
        except OverflowError:
            pass
    raise vol.Invalid("Section width must be a positive number in tenths of a centimetre")


def _only_true(value: object) -> bool:
    if value is not True:
        raise vol.Invalid("Section flags must be true or absent")
    return True


POSITION_FIELDS: dict[vol.Marker, Any] = {
    vol.Optional("manual"): vol.In(("open", "closed")),
    vol.Optional("contact"): vol.Any(None, _text),
    vol.Optional("invert"): bool,
}
SHADE_SCHEMA = vol.Schema({vol.Required("enabled"): bool, **POSITION_FIELDS})
_LEAF_FIELDS = {
    vol.Required("id"): vol.All(_text, vol.Length(max=120)),
    **POSITION_FIELDS,
    vol.Optional("shade"): SHADE_SCHEMA,
}
LEAF_SCHEMA = vol.Schema({**_LEAF_FIELDS, vol.Required("hinge"): vol.In(("start", "end", "top"))})
SECTION_SCHEMA = vol.Schema({
    **_LEAF_FIELDS,
    vol.Required("hinge"): vol.In(("start", "end", "top", "fixed")),
    vol.Optional("door"): _only_true,
    vol.Optional("opaque"): _only_true,
    vol.Optional("width_cm"): _section_width,
})


def _window_schema(version: int, leaf_schema: vol.Schema) -> vol.Schema:
    return vol.Schema({
        vol.Required("version"): vol.All(_version, vol.In((version,))),
        vol.Required("side"): vol.In(("negative", "positive")),
        vol.Required("leaves"): vol.All([leaf_schema], vol.Length(min=1, max=4)),
    })


_WINDOW_V1_SCHEMA = _window_schema(API_VERSION, LEAF_SCHEMA)
_WINDOW_V2_SCHEMA = _window_schema(WINDOW_SECTIONS_API, SECTION_SCHEMA)
WINDOW_FEATURES_SCHEMA = vol.Any(_WINDOW_V1_SCHEMA, _WINDOW_V2_SCHEMA)
MOTION_FEATURES_SCHEMA = vol.Schema({
    vol.Required("version"): vol.All(_version, vol.In((1,))),
    vol.Optional("mechanism"): vol.In(("swing", "slide")),
    vol.Optional("slide_direction"): vol.In(("start", "end", "up")),
    vol.Optional("manual"): vol.In(("open", "closed")),
})
# Keep the variants flat (and v1 variant positions stable) in the generated schema manifest.
OPENING_FEATURES_SCHEMA = vol.Any(_WINDOW_V1_SCHEMA, MOTION_FEATURES_SCHEMA, _WINDOW_V2_SCHEMA)


SWING_POSITION_SCHEMA = vol.Any("auto", "negative", "positive", "center")


def validate_opening_features(opening: dict) -> dict:
    """Select the strict schema by parent type, rejecting mixed legacy fields."""
    if "swing_position" in opening:
        SWING_POSITION_SCHEMA(opening["swing_position"])
        if opening.get("type") != "door":
            # Previous clients preserve extra keys even when replacing the type.
            opening = {key: value for key, value in opening.items() if key != "swing_position"}
    if "opening_features" not in opening:
        return opening
    features = opening["opening_features"]
    kind = opening.get("type")
    if kind == "window":
        WINDOW_FEATURES_SCHEMA(features)
        if any(key in opening for key in ("contact", "invert", "flip_h", "flip_v")):
            raise vol.Invalid("Explicit window cannot have parent contact/invert/flip fields")
        ids = [leaf["id"] for leaf in features["leaves"]]
        if len(set(ids)) != len(ids):
            raise vol.Invalid("Window leaf IDs must be unique inside the opening")
        for leaf in features["leaves"]:
            if leaf.get("door") and leaf["hinge"] not in ("start", "end"):
                raise vol.Invalid("A door section requires side hinges")
            if leaf.get("opaque") and not leaf.get("door"):
                raise vol.Invalid("Only door sections can be opaque")
    elif kind in ("door", "gate"):
        MOTION_FEATURES_SCHEMA(features)
        if features.get("slide_direction") == "up" and (kind != "gate" or features.get("mechanism") != "slide"):
            raise vol.Invalid("Upward motion requires a sliding gate")
    else:
        raise vol.Invalid("Opening features are not applicable to this opening type")
    return opening


def valid_window_section_layout(leaves: list[dict], total_cm: float) -> bool:
    """Check that the canonical physical layout exists, without storing derived widths."""
    if not math.isfinite(total_cm) or total_cm <= 0 or not 1 <= len(leaves) <= 4:
        return False
    explicit = any(leaf.get("door") or "width_cm" in leaf for leaf in leaves)
    if not explicit:
        return True  # Legacy fully automatic windows never acquired a new minimum.
    manual = 0.0
    automatic_minimum = 0.0
    has_auto = False
    for leaf in leaves:
        minimum = 60.0 if leaf.get("door") else 20.0
        if "width_cm" not in leaf:
            automatic_minimum += minimum
            has_auto = True
        else:
            width = leaf["width_cm"]
            try:
                _section_width(width)
            except vol.Invalid:
                return False
            if width < minimum:
                return False
            manual += width
    return (
        manual + automatic_minimum - total_cm <= SECTION_EPSILON_CM
        and (has_auto or total_cm - manual <= SECTION_EPSILON_CM)
    )


def validate_opening_section_widths(opening: dict, cell_cm: Any) -> None:
    """Validate after shape checks, including when legacy import repair would move the host."""
    features = opening.get("opening_features")
    if opening.get("type") != "window" or not features or features["version"] != WINDOW_SECTIONS_API:
        return
    try:
        total_cm = float(opening["length"]) * LATTICE_GRID_N * float(cell_cm)
    except (KeyError, TypeError, ValueError, OverflowError) as error:
        raise vol.Invalid("Invalid window section span") from error
    if not valid_window_section_layout(features["leaves"], total_cm):
        raise vol.Invalid(f"Window {opening.get('id', '')} sections do not fit the opening width")


class OpeningFeaturesWriterRequired(vol.Invalid):
    """Reject old whole-document writes before any preservation/normalization."""

    code = "opening_features_client_outdated"


def guard_opening_features_write(candidate: dict, previous: dict | None, writer=None) -> None:
    version = writer if type(writer) is int else None
    if version == WINDOW_SECTIONS_API:
        return
    old_spaces = previous.get("spaces", []) if isinstance(previous, dict) else []
    new_spaces = candidate.get("spaces", []) if isinstance(candidate, dict) else []

    def rows(spaces):
        result = {}
        guarded = set()
        if not isinstance(spaces, list):
            return result, guarded
        for space in spaces:
            if not isinstance(space, dict):
                continue  # The type schema owns malformed unrelated records.
            openings = space.get("openings")
            if not isinstance(openings, list):
                continue
            for opening in openings:
                if not isinstance(opening, dict):
                    continue
                if not isinstance(space.get("id"), str) or not isinstance(opening.get("id"), str):
                    continue
                key = (space.get("id"), opening.get("id"))
                features = opening.get("opening_features")
                v1 = isinstance(features, dict) and type(features.get("version")) is int and features["version"] == API_VERSION
                row = {"opening": opening}
                if "opening_features" in opening and not v1:
                    # The physical meaning of a v2 span changes with the floor's scale.
                    row["cell_cm"] = coordinate_cm(space)
                result.setdefault(key, []).append(row)
                if "opening_features" in opening and (not v1 or version != API_VERSION):
                    guarded.add(key)
        return result, guarded

    old, old_extended = rows(old_spaces)
    new, new_extended = rows(new_spaces)
    # The generic schema still rejects malformed records. This guard must not
    # equate JSON true with numeric 1 (Python's ordinary equality does).
    from .partition_promotion import _same_json_fields
    for identity in old_extended | new_extended:
        if not _same_json_fields({"rows": old.get(identity)}, {"rows": new.get(identity)}):
            raise OpeningFeaturesWriterRequired(
                "Update House Plan and reload before editing an extended opening"
            )
