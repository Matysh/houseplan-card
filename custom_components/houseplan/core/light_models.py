"""Catalog lamps that represent a device: the stored link and its normalisation (#1803).

The link belongs to the furniture item, so the geometry keeps one owner::

    space.decor = [{"kind": "furniture", ...,
                    "light": {"marker": str, "active": bool},   # optional
                    "elevation_auto": True}]                    # optional

``active`` selects the model as the appearance of its marker; ``False`` keeps
the model hidden while the marker shows an icon or its LED strip.
``elevation_auto`` belongs to the item, not to the link: a lamp keeps following
its support after it was unlinked, copied or imported.

The module is pure. A write goes through two steps:

A. ``resolve_light_models`` compares the write with the stored plan. Only it can
   tell which of two copies owned the link and which form was just switched on.
B. ``normalize_light_models`` needs no previous plan and runs in the schema:
   broken and foreign links first, then repeats, then the marker's space, then
   two forms that are still both active. The strip normalisation checks repeats
   first and rejects a foreign space; a lamp stays useful without its link, so
   here the link goes and the item stays.
"""
from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterator
from typing import Any

import voluptuous as vol

from .led_strips import LED_MARKER_MAX, _live_markers, _strips

LINK = "light"
AUTO = "elevation_auto"
LIGHT_MODELS_API = 1


def _marker(value: Any) -> str:
    if not isinstance(value, str) or not 1 <= len(value) <= LED_MARKER_MAX:
        raise vol.Invalid("Light model marker must be a non-empty string")
    return value


def _strict_bool(value: Any) -> bool:
    if not isinstance(value, bool):
        raise vol.Invalid("Light model active must be a boolean")
    return value


def elevation_auto(value: Any) -> bool:
    if value is not True:
        raise vol.Invalid("elevation_auto accepts only true")
    return True


LINK_SCHEMA = vol.Schema({vol.Required("marker"): _marker, vol.Required("active"): _strict_bool},
                         extra=vol.ALLOW_EXTRA)


def validate_light_model_shape(item: dict) -> dict:
    """Only furniture is a lamp in this version.

    A later version links uploaded models too (#2091). Their link is stored as it
    came and read by nobody, so a plan stays writable after a rollback.
    """
    if item["kind"] != "furniture" and (AUTO in item or LINK in item and item["kind"] != "model3d"):
        raise vol.Invalid("Only furniture can represent a light")
    return item


def iter_light_models(config: dict[str, Any] | None) -> Iterator[tuple[dict[str, Any], dict[str, Any]]]:
    """Every linked item, tolerant to a document the schema has not seen yet."""
    for space in (config or {}).get("spaces") or []:
        if not isinstance(space, dict) or not isinstance(space.get("decor"), list):
            continue
        for item in space["decor"]:
            if (isinstance(item, dict) and item.get("kind") == "furniture" and isinstance(item.get(LINK), dict)
                    and isinstance(item[LINK].get("marker"), str)):
                yield space, item


def light_model_spaces(config: dict[str, Any], *, active: bool = False) -> dict[str, str]:
    """Marker id -> space of its model; ``active`` leaves hidden models out."""
    return {item[LINK]["marker"]: space["id"] for space, item in iter_light_models(config)
            if not active or item[LINK].get("active") is True}


def _strip_markers(config: dict[str, Any] | None) -> set[str]:
    return {strip["marker"] for _space, strip in _strips(config or {})
            if isinstance(strip.get("marker"), str) and strip.get("active") is not False}


def light_model_links(config: dict[str, Any]) -> dict[tuple, Any]:
    """What a client sent; compared with the stored result to report the changes."""
    links: dict[tuple, Any] = {}
    for index, (space, item) in enumerate(iter_light_models(config)):
        links["model", index, space.get("id"), item.get("id")] = (item[LINK]["marker"], item[LINK].get("active"))
    for marker in _strip_markers(config):
        links["strip", marker] = True
    return links


def light_model_changes(sent: dict[tuple, Any], stored: dict[str, Any]) -> int:
    models = {(space.get("id"), item.get("id"), item[LINK]["marker"], item[LINK]["active"])
              for space, item in iter_light_models(stored)}
    hidden = {strip["marker"] for _space, strip in _strips(stored) if strip.get("active") is False}
    return sum(
        key[1] in hidden if key[0] == "strip" else (key[2], key[3], *value) not in models
        for key, value in sent.items()
    )


def resolve_light_models(config: dict[str, Any], previous: dict[str, Any] | None) -> None:
    """Step A: settle repeats and two active forms by what this write changed."""
    if not previous:
        return
    owners = {(space.get("id"), item.get("id"), item[LINK]["marker"]) for space, item in iter_light_models(previous)}
    linked = defaultdict(list)
    for space, item in iter_light_models(config):
        linked[item[LINK]["marker"]].append((space, item))
    for marker, rows in linked.items():
        owner = next((item for space, item in rows if (space.get("id"), item.get("id"), marker) in owners), None)
        if owner is None:
            continue
        for _space, item in rows:
            if item is not owner:
                del item[LINK]
    old_strips = _strip_markers(previous)
    old_models = light_model_spaces(previous, active=True)
    for _space, item in iter_light_models(config):
        marker = item[LINK]["marker"]
        if item[LINK].get("active") is not True or (marker in old_strips) == (marker in old_models):
            continue
        shown = [strip for _owner, strip in _strips(config)
                 if strip.get("marker") == marker and strip.get("active") is not False]
        if not shown:
            continue
        if marker in old_models:
            item[LINK] = {**item[LINK], "active": False}
        else:
            for strip in shown:
                strip["active"] = False


def normalize_light_models(config: dict[str, Any]) -> dict[str, Any]:
    """Step B, in place, after the LED strips settled their own links."""
    live = _live_markers(config)
    rows = []
    for space, item in iter_light_models(config):
        marker = live.get(item[LINK]["marker"])
        if marker is None or marker.get("space") not in (None, "", space["id"]):
            del item[LINK]
        else:
            rows.append((space, item, marker))
    taken: set[str] = set()
    strips = _strip_markers(config)
    for space, item, marker in rows:
        if marker["id"] in taken:
            del item[LINK]
            continue
        taken.add(marker["id"])
        # The first model that stays also settles an empty space for the repeats after it.
        if marker.get("space") in (None, ""):
            marker["space"] = space["id"]
        if item[LINK]["active"] and marker["id"] in strips:
            # Older cards know the strip only, so it is the form both can show.
            item[LINK] = {**item[LINK], "active": False}
    return config


def unlink_light_models(space: dict[str, Any], remap: dict[str, str] | None = None,
                        *, dropped: set[str] | None = None) -> None:
    """Follow a marker to its new id, or leave an ordinary item at the same height.

    ``dropped`` removes the links to these markers only.
    """
    for _space, item in list(iter_light_models({"spaces": [space]})):
        marker = item[LINK]["marker"]
        if dropped is not None:
            if marker in dropped:
                del item[LINK]
        elif target := (remap or {}).get(marker):
            item[LINK] = {**item[LINK], "marker": target}
        else:
            del item[LINK]
