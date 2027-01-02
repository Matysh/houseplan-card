"""Shared validation and traversal for architectural finishes (#1779)."""

from __future__ import annotations

import math
import re
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

import voluptuous as vol

from .finish_appearance import (
    FINISH_APPEARANCE_VERSION,
    finish_appearance_pending,
    plan_finish_appearance_pending,
)

SURFACE_FINISH_API = "surface_finish_api"
SURFACE_FINISH_VERSION = 2
WALL_FACES = ("left", "right", "top", "start", "end")
OPENING_PARTS = ("frame", "sill", "leaf_a", "leaf_b", "leaf_edge", "reveal")
ASSET_ID = re.compile(r"[0-9a-f]{64}")
_TOKEN = re.compile(r"[a-z][a-z0-9_-]{0,63}")
_COLOR = re.compile(r"#[a-fA-F0-9]{6}")


def _token(value: Any) -> str:
    if not isinstance(value, str) or not _TOKEN.fullmatch(value):
        raise vol.Invalid("expected a material or variant identifier")
    return value


def _color(value: Any) -> str:
    if not isinstance(value, str) or not _COLOR.fullmatch(value):
        raise vol.Invalid("expected a six-digit RGB color")
    return value


def _number(value: Any) -> int | float:
    if type(value) not in (int, float) or (isinstance(value, float) and not math.isfinite(value)):
        raise vol.Invalid("expected a finite number")
    return value


def _pair(item: Any):
    return vol.All([item], vol.Length(min=2, max=2))


IMAGE_FINISH_SCHEMA = vol.Schema({
    vol.Required("asset_id"): vol.All(str, vol.Match(r"^[0-9a-f]{64}$")),
    vol.Optional("fit"): vol.In(("tile", "cover", "contain", "stretch")),
})

_FINISH_SCHEMA = vol.Schema({
    vol.Required("material"): _token,
    vol.Optional("variant"): _token,
    vol.Optional("color"): _color,
    vol.Optional("gloss"): vol.In(("matte", "satin", "gloss")),
    vol.Optional("cell_cm"): _pair(vol.All(_number, vol.Range(min=1, max=600))),
    vol.Optional("scale"): vol.All(_number, vol.Range(min=0.25, max=4)),
    vol.Optional("layout"): vol.In(("grid", "half")),
    vol.Optional("joint"): vol.Schema({
        vol.Optional("mm"): vol.All(_number, vol.Range(min=0, max=50)),
        vol.Optional("color"): _color,
    }),
    vol.Optional("angle"): vol.All(_number, vol.Range(min=0, max=360, max_included=False)),
    vol.Optional("offset_cm"): _pair(_number),
    vol.Optional("image"): IMAGE_FINISH_SCHEMA,
})


def validate_finish(value: Any) -> dict:
    checked = _FINISH_SCHEMA(value)
    if checked["material"] == "image" and "image" not in checked:
        raise vol.Invalid("an image finish requires an asset id", path=["image"])
    return checked


def _parts(keys: tuple[str, ...]):
    return vol.All(vol.Schema({vol.Optional(key): validate_finish for key in keys}), vol.Length(min=1))


WALL_FINISH_SCHEMA = _parts(WALL_FACES)
ROOM_FINISH_SCHEMA = _parts(("floor",))
OPENING_FINISH_SCHEMA = _parts(OPENING_PARTS)
LEGACY_LEAF_EDGE_SCHEMA = _parts(("leaf_a", "leaf_b"))


def _rows(record: Any, key: str) -> Iterator[dict]:
    value = record.get(key) if isinstance(record, dict) else None
    if isinstance(value, list):
        yield from (row for row in value if isinstance(row, dict))


def validate_graph_finishes(graph: dict) -> dict:
    for edge in _rows(graph, "edges"):
        props = edge.get("props")
        if isinstance(props, dict) and "finish" in props:
            WALL_FINISH_SCHEMA(props["finish"])
    return graph


def _finish_records(space: dict) -> Iterator[tuple[str, dict]]:
    for edge in _rows(space.get("plan_graph"), "edges"):
        props = edge.get("props")
        if isinstance(props, dict):
            yield f"plan_graph.{edge.get('kind')}.{edge.get('id')}", props
    for collection in ("rooms", "wall_columns", "openings"):
        for record in _rows(space, collection):
            yield f"{collection}.{record.get('id')}", record


def _finish_data(space: dict) -> Iterator[tuple[str, dict]]:
    cut = space.get("wall_cut_finish")
    if isinstance(cut, dict):
        yield "wall_cut_finish", cut
    for location, record in _finish_records(space):
        finish = record.get("finish")
        if isinstance(finish, dict):
            if location.startswith("wall_columns."):
                yield f"{location}.finish", finish
            else:
                for key, part in finish.items():
                    if isinstance(part, dict):
                        yield f"{location}.finish.{key}", part
        legacy = record.get("legacy_leaf_edge_3d")
        if location.startswith("openings.") and isinstance(legacy, dict):
            for key, part in legacy.items():
                if isinstance(part, dict):
                    yield f"{location}.legacy_leaf_edge_3d.{key}", part


def space_has_surface_finish(space: dict) -> bool:
    return next(_finish_data(space), None) is not None


def required_surface_finish_api(config: dict) -> int:
    version = 0
    for space in _rows(config, "spaces"):
        settings = space.get("settings")
        if (FINISH_APPEARANCE_VERSION in space or "wall_cut_finish" in space
                or isinstance(settings, dict) and "wall_transparency_3d" in settings):
            return SURFACE_FINISH_VERSION
        for location, record in _finish_records(space):
            if not location.startswith("openings."):
                continue
            finish = record.get("finish")
            if ("legacy_tint_3d" in record or "legacy_leaf_edge_3d" in record
                    or isinstance(finish, dict) and "leaf_edge" in finish):
                return SURFACE_FINISH_VERSION
        if not version and space_has_surface_finish(space):
            version = 1
    return version


@dataclass(frozen=True, slots=True)
class SurfaceImageReference:
    field: str
    image: dict
    asset_id: str


def surface_finish_image_refs(space: dict) -> Iterator[SurfaceImageReference]:
    """Yield the location and id of each image, using authoritative graph edges."""
    for location, part in _finish_data(space):
        image = part.get("image")
        if not isinstance(image, dict):
            continue
        asset = image.get("asset_id")
        if isinstance(asset, str) and ASSET_ID.fullmatch(asset):
            yield SurfaceImageReference(f"{location}.image.asset_id", image, asset)


class SurfaceFinishClientOutdated(vol.Invalid):
    code = "surface_finish_client_outdated"


class SurfaceFinishMigrationPending(vol.Invalid):
    code = "finish_appearance_recovery"


def require_finish_appearance_ready(config: dict) -> None:
    if plan_finish_appearance_pending(config):
        raise SurfaceFinishMigrationPending("House Plan could not back up the old finishes. Check available disk space, "
                                            "restart Home Assistant and reload House Plan before saving.")


def _saved_finishes(space: dict) -> dict:
    saved: dict[str, Any] = dict(_finish_data(space))
    settings = space.get("settings")
    if isinstance(settings, dict):
        for key in ("wall_transparency_3d", "transparent_walls_3d", "opening_accent_3d"):
            if key in settings:
                saved[key] = settings[key]
    if FINISH_APPEARANCE_VERSION in space:
        saved[FINISH_APPEARANCE_VERSION] = space[FINISH_APPEARANCE_VERSION]
    for opening in _rows(space, "openings"):
        if "legacy_tint_3d" in opening:
            saved[f"openings.{opening.get('id')}.legacy_tint_3d"] = opening["legacy_tint_3d"]
    return saved


def prepare_surface_finish_write(candidate: dict, previous: dict | None, capability: Any) -> dict:
    prior = previous or {}
    require_finish_appearance_ready(prior)
    if type(capability) is int and capability == SURFACE_FINISH_VERSION:
        for space in _rows(candidate, "spaces"):
            settings = space.get("settings")
            if isinstance(settings, dict) and {"transparent_walls_3d", "opening_accent_3d"} & settings.keys():
                raise SurfaceFinishClientOutdated("Reload House Plan before editing the old appearance settings")
        spaces = candidate.get("spaces")
        if not isinstance(spaces, list):
            return candidate
        updated = None
        for index, space in enumerate(spaces):
            if isinstance(space, dict) and FINISH_APPEARANCE_VERSION not in space and finish_appearance_pending(space):
                if updated is None:
                    updated = list(spaces)
                # The editor authors the current model. An operation such as
                # glazing a painted door must not be mistaken for old storage.
                updated[index] = {**space, FINISH_APPEARANCE_VERSION: 1}
        return {**candidate, "spaces": updated} if updated is not None else candidate
    if capability is not None and (type(capability) is not int or capability != 1):
        raise vol.Invalid("unsupported surface finish API")
    if plan_finish_appearance_pending(candidate):
        raise SurfaceFinishClientOutdated("Reload House Plan before changing the finishes or 3D appearance")
    before = {space.get("id"): space for space in _rows(prior, "spaces") if isinstance(space.get("id"), str)}
    after = {space.get("id"): space for space in _rows(candidate, "spaces") if isinstance(space.get("id"), str)}
    for space_id in before.keys() | after.keys():
        old, new = before.get(space_id, {}), after.get(space_id, {})
        saved = _saved_finishes(old)
        if capability == 1 and max(required_surface_finish_api({"spaces": [old]}),
                                   required_surface_finish_api({"spaces": [new]})) < SURFACE_FINISH_VERSION:
            continue
        if saved != _saved_finishes(new) or (saved and capability is None and any(
            old.get(key) != new.get(key) for key in ("plan_graph", "wall_columns", "openings", "open_spans")
        )):
            raise SurfaceFinishClientOutdated("Reload House Plan before changing the finishes or 3D appearance")
    return candidate
