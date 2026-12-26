"""Recognise graph plans before decoding settings or converting coordinates."""
from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

import voluptuous as vol

from .constants import PLAN_MODEL_VERSION
from .coordinate_units import COORDINATE_VERSION, migration_cell_cm

CONFIG_MIGRATION_VERSION = 1
CONFIG_MIGRATION_PASSPORT = "config_migration"
CONFIG_MIGRATION_BACKUP = "config_migration_backup"


class ObsoletePlanFormat(ValueError):
    """The source must be upgraded in a release with a pre-graph reader."""

    code = "obsolete_plan_format"

    def __init__(self) -> None:
        super().__init__("The plan has no model-11 graph. Open it in House Plan v2.2.0 and export a new copy.")


def require_supported_plan_format(
    config: dict, layout: dict, *, square_pending: object = None,
) -> None:
    """Check the original document, before schema defaults or projections."""
    if not isinstance(config, dict) or not isinstance(layout, dict):
        raise ValueError("invalid plan pair")
    spaces = config.get("spaces", [])
    if not isinstance(spaces, list) or any(not isinstance(space, dict) for space in spaces):
        raise ValueError("invalid plan spaces")
    model = config.get("model_version", 0)
    if type(model) is not int or not 0 <= model <= PLAN_MODEL_VERSION:
        raise ValueError("unsupported plan model version")
    if square_pending:
        raise ObsoletePlanFormat
    if model == 0 and not spaces and not layout:
        # A floorless Store can have settings and unplaced devices before
        # any plan model is written.
        return
    if model != PLAN_MODEL_VERSION or any(
        space.get("plan_graph") is None or "aspect" in space for space in spaces
    ):
        raise ObsoletePlanFormat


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


def _records(owner: dict[str, Any], key: str) -> Iterator[dict[str, Any]]:
    values = owner.get(key)
    if isinstance(values, list):
        yield from (item for item in values if isinstance(item, dict))


def _settings(owner: dict[str, Any]) -> dict[str, Any]:
    value = owner.get("settings")
    return value if isinstance(value, dict) else {}


def has_historical_fields(config: dict[str, Any]) -> bool:
    """A retired spelling is present, whether or not it can be converted.

    An unconvertible old value keeps its reader and also keeps the document in
    full validation (`ordinary_write_scope`). Every decoder rule must be
    covered here; the reverse is not required.
    """
    settings = _settings(config)
    if "weather_entity" in settings or settings.get("filter_seeded") is True and "show_all" in settings:
        return True
    for marker in _records(config, "markers"):
        vacuum = marker.get("vacuum")
        if marker.get("display") == "ripple" or isinstance(vacuum, dict) and "trail" in vacuum:
            return True
    for space in _records(config, "spaces"):
        if any(key in space for key in ("aspect", "plan_scale", "segments")):
            return True
        if _settings(space).get("fill_mode") == "glow":
            return True
        if any(_settings(room).get("fill_mode") == "glow" for room in _records(space, "rooms")):
            return True
        if any("width" in shape or shape.get("kind") == "text" and ("size" in shape or "scale" in shape)
               for shape in _records(space, "decor")):
            return True
    return False


def has_current_coordinates(config: dict[str, Any]) -> bool:
    """Every floor states the fixed centimetre frame; inconsistent metadata does not count."""
    spaces = config.get("spaces") or []
    if not isinstance(spaces, list):
        return False
    try:
        return all(isinstance(space, dict) and space.get("coordinate_version") == COORDINATE_VERSION
                   and migration_cell_cm(space) == 1 for space in spaces)
    except ValueError:
        return False


def _needs_decoding(config: Any, layout: Any) -> bool:
    if not isinstance(config, dict) or not isinstance(layout, dict):
        return True
    model = config.get("model_version", 0)
    if type(model) is not int or not 0 <= model <= PLAN_MODEL_VERSION:
        return True
    return has_historical_fields(config)


def is_current_pair(config: Any, layout: Any) -> bool:
    """The exact graph in centimetres, with nothing left for a decoder.

    Positions without any floor have no unit to be read in, so they are not
    current: the historical path refuses them as ambiguous.
    """
    if _needs_decoding(config, layout):
        return False
    spaces = config.get("spaces", [])
    if spaces == []:  # a new installation states no model yet
        return not layout
    return (isinstance(spaces, list) and config.get("model_version") == PLAN_MODEL_VERSION
            and has_current_coordinates(config) and all(space.get("plan_graph") is not None for space in spaces))


def decode_pair(
    config: dict[str, Any], layout: dict[str, Any], *,
    passport: Any = None,
) -> MigratedPair:
    """Decode scalar aliases on input already admitted by its owning boundary."""
    migration_version(passport)
    if not _needs_decoding(config, layout):
        return MigratedPair(config, layout, ())
    from .historical.config_migrations import migrate_pair

    return migrate_pair(config, layout, passport=passport)


def canonical_config(config: dict[str, Any]) -> dict[str, Any]:
    """Strict write boundary: a stale client may still send a retired spelling.

    Incoming config/set must pass its existing model-downgrade guard first.
    Coordinate-frame migration needs the pair and is deliberately absent here.
    """
    if not has_historical_fields(config):
        return config
    from .historical.config_migrations import canonical_config as decode

    return decode(config)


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
