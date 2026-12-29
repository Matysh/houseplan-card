"""Shared validation and traversal for architectural finishes (#1779)."""

from __future__ import annotations

import math
import re
from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any

import voluptuous as vol

SURFACE_FINISH_API = "surface_finish_api"
WALL_FACES = ("left", "right", "top", "start", "end")
OPENING_PARTS = ("frame", "sill", "leaf_a", "leaf_b", "reveal")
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


def space_has_surface_finish(space: dict) -> bool:
    return any(isinstance(record.get("finish"), dict) for _, record in _finish_records(space))


@dataclass(frozen=True, slots=True)
class SurfaceImageReference:
    field: str
    image: dict
    asset_id: str


def surface_finish_image_refs(space: dict) -> Iterator[SurfaceImageReference]:
    """Yield the location and id of each image, using authoritative graph edges."""
    for location, record in _finish_records(space):
        finish = record.get("finish")
        if not isinstance(finish, dict):
            continue
        parts = (("", finish),) if location.startswith("wall_columns.") else (
            (f".{key}", part) for key, part in finish.items() if isinstance(part, dict)
        )
        for field, part in parts:
            image = part.get("image")
            if not isinstance(image, dict):
                continue
            asset = image.get("asset_id")
            if isinstance(asset, str) and ASSET_ID.fullmatch(asset):
                yield SurfaceImageReference(f"{location}.finish{field}.image.asset_id", image, asset)


class SurfaceFinishClientOutdated(vol.Invalid):
    code = "surface_finish_client_outdated"


def _saved_finishes(space: dict) -> dict:
    return {location: record["finish"] for location, record in _finish_records(space)
            if isinstance(record.get("finish"), dict)}


def guard_surface_finish_write(candidate: dict, previous: dict | None, capability: Any) -> None:
    if type(capability) is int and capability == 1:
        return
    if capability is not None:
        raise vol.Invalid("unsupported surface finish API")
    before = {space.get("id"): space for space in _rows(previous, "spaces") if isinstance(space.get("id"), str)}
    after = {space.get("id"): space for space in _rows(candidate, "spaces") if isinstance(space.get("id"), str)}
    for space_id in before.keys() | after.keys():
        old, new = before.get(space_id, {}), after.get(space_id, {})
        saved = _saved_finishes(old)
        if saved != _saved_finishes(new) or (saved and any(
            old.get(key) != new.get(key) for key in ("plan_graph", "wall_columns", "openings", "open_spans")
        )):
            raise SurfaceFinishClientOutdated("Reload House Plan before changing finished surfaces, walls or openings")
