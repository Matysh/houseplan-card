"""Strict, allowlisted House Plan support-package projection (#43).

This module deliberately has no Home Assistant imports.  Besides making the
privacy boundary easy to test, that prevents an innocent serializer helper from
gaining access to registries, states, URLs or paths that the package must never
contain.  The caller supplies one coherent config/layout copy and bounded,
already-classified runtime facts; this code constructs a new object field by
field.  It never serializes the source and then tries to redact it.
"""

from __future__ import annotations

import hashlib
import json
import re
import secrets
from collections import Counter
from dataclasses import dataclass, field
from typing import Any

from .const import (
    EXPORT_VERSION,
    MAX_SUPPORT_ATTACHMENT_BYTES,
    PLAN_MODEL_VERSION,
    UI_LANGUAGES,
)
from .led_strip_inventory import led_strip_counts

PACKAGE_FORMAT = "houseplan-support-package"
PACKAGE_VERSION = 1
PACKAGE_VERSIONS = (1, 2)
_SAFE_VERSION = re.compile(r"\A[0-9A-Za-z._+-]{1,32}\Z")
_SAFE_ICON = re.compile(r"\Amdi:[a-z0-9-]{1,80}\Z")
_BROWSERS = frozenset({"chromium", "firefox", "webkit", "unknown"})
_REGISTRY_ACCESS = frozenset({"full", "partial", "unavailable"})
_REGISTRY_AGE = frozenset({"fresh", "stale", "unknown"})
_VALUE_BADGE_POSITIONS = frozenset({"right", "bottom", "left", "top"})


class SupportPackageError(ValueError):
    """A stable public failure without source data in its text."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _safe_version(value: object) -> str:
    text = str(value or "unknown")
    return text if _SAFE_VERSION.fullmatch(text) else "unknown"


def validate_frontend_facts(value: object) -> dict[str, Any]:
    """Accept only the small runtime enum/boolean contract from the browser."""
    if not isinstance(value, dict):
        raise SupportPackageError("support_rejected")
    browser = value.get("browser_family")
    language = value.get("language")
    registry = value.get("registry_access")
    age = value.get("registry_age_bucket")
    major = value.get("browser_major")
    if browser not in _BROWSERS or language not in UI_LANGUAGES:
        raise SupportPackageError("support_rejected")
    if registry not in _REGISTRY_ACCESS or age not in _REGISTRY_AGE:
        raise SupportPackageError("support_rejected")
    if isinstance(major, bool) or not isinstance(major, int) or not 0 <= major <= 999:
        raise SupportPackageError("support_rejected")
    for key in ("coarse_pointer", "hover_capable"):
        if not isinstance(value.get(key), bool):
            raise SupportPackageError("support_rejected")
    return {
        "browser_family": browser,
        "browser_major": major,
        "language": language,
        "coarse_pointer": value["coarse_pointer"],
        "hover_capable": value["hover_capable"],
        "registry_access": registry,
        "registry_age_bucket": age,
    }


@dataclass
class _Pseudonyms:
    namespace: str
    maps: dict[str, dict[str, str]] = field(default_factory=dict)

    def get(self, kind: str, raw: object) -> str | None:
        if raw is None:
            return None
        value = str(raw)
        if not value:
            return None
        items = self.maps.setdefault(kind, {})
        if value not in items:
            items[value] = f"{kind}-{self.namespace}-{len(items) + 1}"
        return items[value]


def _copy_keys(source: object, keys: tuple[str, ...]) -> dict[str, Any]:
    if not isinstance(source, dict):
        return {}
    return {key: source[key] for key in keys if key in source}


def _point(value: object) -> list[float] | None:
    if not isinstance(value, (list, tuple)) or len(value) != 2:
        return None
    if any(
        isinstance(item, bool) or not isinstance(item, (int, float)) for item in value
    ):
        return None
    return [value[0], value[1]]


def _points(value: object) -> list[list[float]]:
    if not isinstance(value, list):
        return []
    return [point for item in value if (point := _point(item)) is not None]


def _entity_ref(ids: _Pseudonyms, value: object) -> str | None:
    return ids.get("entity", value)


def _binding(ids: _Pseudonyms, value: object) -> tuple[str, str]:
    text = str(value or "")
    if text == "virtual":
        return "virtual", "virtual"
    kind, separator, raw = text.partition(":")
    if separator and kind in {"device", "entity"} and raw:
        # Reuse the same per-kind namespace as controls/value sources so one
        # raw entity remains one pseudonym everywhere in this package.
        pseudo = ids.get(kind, raw)
        return kind, f"{kind}:{pseudo}"
    return "unknown", "unknown"


def _custom_fill(value: object) -> dict[str, Any] | None:
    if not isinstance(value, dict):
        return None
    return _copy_keys(value, ("c", "a"))


# The ten active palette slots the card reads (src/logic.ts DEFAULT_FILL_COLORS).
# The config schema stays open on purpose so older or extended configs keep
# loading; a package must not carry a key the product never defined (#498).
SUPPORT_FILL_COLOR_KEYS = (
    "light_on",
    "light_off",
    "light_none",
    "temp_cold",
    "temp_ok",
    "temp_hot",
    "lqi_low",
    "lqi_high",
    "glow_light",
    "wall_fill",
)


def _global_settings(value: object) -> dict[str, Any]:
    out = _copy_keys(
        value, ("glow_radius_cm", "bg_color", "north_deg", "bg_mode", "sun_rays")
    )
    if not isinstance(value, dict):
        return out
    sun_ray_origin = value.get("sun_ray_origin")
    if sun_ray_origin in ("inner", "outer"):
        out["sun_ray_origin"] = sun_ray_origin
    show_room_tooltip = value.get("show_room_tooltip")
    if isinstance(show_room_tooltip, bool):
        out["show_room_tooltip"] = show_room_tooltip
    show_lqi = value.get("show_lqi")
    if isinstance(show_lqi, bool) or show_lqi == "low":
        out["show_lqi"] = show_lqi
    show_device_battery = value.get("show_device_battery")
    if isinstance(show_device_battery, bool) or show_device_battery == "low":
        out["show_device_battery"] = show_device_battery
    volumetric_view = value.get("volumetric_view")
    if isinstance(volumetric_view, bool):
        out["volumetric_view"] = volumetric_view
    moon = value.get("moon")
    if isinstance(moon, bool):
        out["moon"] = moon
    fill_colors = value.get("fill_colors")
    if isinstance(fill_colors, dict):
        palette = {
            key: _copy_keys(fill_colors[key], ("c", "a"))
            for key in SUPPORT_FILL_COLOR_KEYS
            if isinstance(fill_colors.get(key), dict)
        }
        if palette:
            out["fill_colors"] = palette
    style = value.get("decor_default_style")
    if isinstance(style, dict):
        out["decor_default_style"] = _copy_keys(
            style,
            ("color", "opacity", "width_cm", "fill", "fill_color", "fill_opacity"),
        )
    return out


def _space_settings(value: object) -> dict[str, Any]:
    out = _copy_keys(
        value,
        (
            "show_borders",
            "show_names",
            "room_color",
            "bg_color",
            "room_opacity",
            "fill_mode",
            "glow_enabled",
            "temp_min",
            "temp_max",
            "show_lqi",
            "hide_decor",
            "hide_openings",
            "label_temp",
            "label_hum",
            "label_co2",
            "label_lqi",
            "label_light",
            "card_font_scale",
            "card_name_scale",
            "card_label_scale",
            "north_deg",
            "bg_mode",
            "sun_rays",
            "plan_lighting_version",
            "time_lighting_3d",
            "constant_light_3d",
            "sun_ray_origin",
            "moon",
            "glow_radius_cm",
        ),
    )
    if isinstance(value, dict) and value.get("show_lqi_mode") in (
        "inherit",
        "on",
        "low",
        "off",
    ):
        out["show_lqi_mode"] = value["show_lqi_mode"]
    if isinstance(value, dict) and value.get("show_device_battery_mode") in ("inherit", "all", "low", "off"):
        out["show_device_battery_mode"] = value["show_device_battery_mode"]
    for key in ("custom_fill", "name_color", "wall_fill", "opening_accent_3d"):
        if isinstance(value, dict) and key in value:
            out[key] = _custom_fill(value.get(key))
    if isinstance(value, dict) and isinstance(palette := value.get("fill_colors"), dict):
        from .core.lighting_settings import MOVED_COLORS

        out["fill_colors"] = {
            key: _custom_fill(palette[key]) for key in MOVED_COLORS if key in palette
        }
    return out


def _room_settings(ids: _Pseudonyms, value: object) -> dict[str, Any]:
    out = _copy_keys(value, ("fill_mode", "glow", "name_scale", "label_scale", "sun_transparent"))
    if not isinstance(value, dict):
        return out
    for key in ("custom_fill", "name_color"):
        if key in value:
            out[key] = _custom_fill(value.get(key))
    for key in ("temp_source", "hum_source", "co2_source"):
        source = value.get(key)
        if source:
            kind, pseudo = _binding(ids, source)
            out[key] = pseudo
            out[f"{key}_kind"] = kind
    return out


def _project_room(ids: _Pseudonyms, room: dict[str, Any], index: int) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": ids.get("room", room.get("id")),
        "name": f"Room {index}",
    }
    out.update(_copy_keys(room, ("x", "y", "w", "h")))
    if "poly" in room:
        out["poly"] = _points(room.get("poly"))
    if isinstance(room.get("wall_ids"), list):
        out["wall_ids"] = [ids.get("wall", item) for item in room["wall_ids"]]
    if isinstance(room.get("open_to"), list):
        out["open_to"] = [ids.get("room", item) for item in room["open_to"]]
    settings = _room_settings(ids, room.get("settings"))
    if settings:
        out["settings"] = settings
    return out


def _project_decor(ids: _Pseudonyms, item: dict[str, Any]) -> dict[str, Any]:
    kind = str(item.get("kind") or "unknown")
    out: dict[str, Any] = {"id": ids.get("decor", item.get("id")), "kind": kind}
    out.update(
        _copy_keys(
            item,
            (
                "color",
                "opacity",
                "width_cm",
                "width",
                "x1",
                "y1",
                "x2",
                "y2",
                "line_style",
                "x",
                "y",
                "w",
                "h",
                "angle",
                "fill",
                "fill_color",
                "fill_opacity",
                "size",
                "size_cm",
                "scale",
                "symbol",
                "flip_h",
                "flip_v",
            ),
        )
    )
    if kind == "text":
        out["text"] = "[redacted text]"
        if item.get("entity"):
            out["entity"] = _entity_ref(ids, item.get("entity"))
    return out


def _project_value_source(ids: _Pseudonyms, value: object) -> dict[str, Any] | None:
    if not isinstance(value, dict):
        return None
    kind = value.get("kind")
    if kind in {"entity_state", "entity_attribute"}:
        out: dict[str, Any] = {
            "kind": kind,
            "entity_id": _entity_ref(ids, value.get("entity_id")),
        }
        # Attribute names can be arbitrary user strings and are not needed to
        # reproduce geometry or marker placement, so they are deliberately absent.
        return out
    if kind == "derived_lqi":
        return {"kind": kind}
    if kind == "derived_marker_state":
        raw = str(value.get("ref") or "")
        marker = raw[7:] if raw.startswith("marker:") else raw
        return {"kind": kind, "ref": f"marker:{ids.get('marker', marker)}"}
    return None


def _project_value_badge(ids: _Pseudonyms, value: object) -> dict[str, Any] | None:
    """Project the compatibility-tolerant badge config into safe scalar fields."""
    if not isinstance(value, dict):
        return None
    out: dict[str, Any] = {}
    enabled = value.get("enabled")
    if isinstance(enabled, bool):
        out["enabled"] = enabled
    position = value.get("position")
    if isinstance(position, str) and position in _VALUE_BADGE_POSITIONS:
        out["position"] = position
    source = _project_value_source(ids, value.get("source"))
    if source is not None:
        out["source"] = source
    return out or None


def _project_marker(ids: _Pseudonyms, marker: dict[str, Any]) -> dict[str, Any]:
    binding_kind, binding = _binding(ids, marker.get("binding"))
    out: dict[str, Any] = {
        "id": ids.get("marker", marker.get("id")),
        "binding": binding,
        "binding_kind": binding_kind,
    }
    out.update(
        _copy_keys(
            marker,
            (
                "hidden",
                "removed",
                "tap_action",
                "tap_confirm",
                "display",
                "ripple_color",
                "ripple_size",
                "size",
                "angle",
                "glow_radius_cm",
                "glow_color",
                "is_light",
                "use_climate_temp",
            ),
        )
    )
    hide_battery = marker.get("hide_battery")
    if isinstance(hide_battery, bool):
        out["hide_battery"] = hide_battery
    hide_signal = marker.get("hide_signal")
    if isinstance(hide_signal, bool):
        out["hide_signal"] = hide_signal
    icon = marker.get("icon")
    if isinstance(icon, str) and _SAFE_ICON.fullmatch(icon):
        out["icon"] = icon
    if marker.get("space"):
        out["space"] = ids.get("space", marker.get("space"))
    if marker.get("room_id"):
        out["room_id"] = ids.get("room", marker.get("room_id"))
    for key in ("light_entity", "toggle_entity", "tap_target", "more_info_entity"):
        if marker.get(key):
            out[key] = _entity_ref(ids, marker.get(key))
    controls = marker.get("controls")
    if isinstance(controls, list):
        out["controls"] = [_entity_ref(ids, value) for value in controls]
    vacuum = marker.get("vacuum")
    if isinstance(vacuum, dict):
        out["vacuum"] = _copy_keys(
            vacuum, ("live", "trail", "trail_mode", "room_highlight", "new_run_after_dock")
        )
    for key in ("value_source",):
        projected = _project_value_source(ids, marker.get(key))
        if projected:
            out[key] = projected
    safe_badge = _project_value_badge(ids, marker.get("value_badge"))
    if safe_badge is not None:
        out["value_badge"] = safe_badge
    return out


def _project_opening_features(ids: _Pseudonyms, space: dict, opening: dict) -> dict | None:
    features = opening.get("opening_features")
    if not isinstance(features, dict) or type(features.get("version")) is not int or features["version"] != 1:
        return None
    out = _copy_keys(features, ("version", "mechanism", "slide_direction", "manual", "side"))
    if opening.get("type") == "window":
        out["leaves"] = []
        for leaf in features.get("leaves", [])[:4]:
            if not isinstance(leaf, dict):
                continue
            projected = _copy_keys(leaf, ("hinge", "manual", "invert"))
            projected["id"] = ids.get("opening-leaf", json.dumps(
                [space.get("id"), opening.get("id"), leaf.get("id")], separators=(",", ":")))
            if leaf.get("contact"):
                projected["contact"] = _entity_ref(ids, leaf["contact"])
            shade = leaf.get("shade")
            if isinstance(shade, dict):
                projected["shade"] = _copy_keys(shade, ("enabled", "manual", "invert"))
                if shade.get("contact"):
                    projected["shade"]["contact"] = _entity_ref(ids, shade["contact"])
            out["leaves"].append(projected)
    return out


def _project_space(
    ids: _Pseudonyms, space: dict[str, Any], index: int
) -> dict[str, Any]:
    out: dict[str, Any] = {
        "id": ids.get("space", space.get("id")),
        "title": f"Space {index}",
        "has_plan": bool(space.get("plan_url")),
    }
    out.update(
        _copy_keys(
            space,
            (
                "cell_cm",
                "plan_aspect",
                "plan_x",
                "plan_y",
                "plan_scale",
                "plan_scale_x",
                "plan_scale_y",
                "plan_angle",
                "plan_opacity",
                "view_box",
                "zero_wall_style",
            ),
        )
    )
    settings = _space_settings(space.get("settings"))
    if settings:
        out["settings"] = settings

    out["rooms"] = [
        _project_room(ids, room, room_index)
        for room_index, room in enumerate(space.get("rooms") or [], 1)
        if isinstance(room, dict)
    ]
    out["wall_segments"] = [
        {
            "id": ids.get("wall", item.get("id")),
            "a": _point(item.get("a")),
            "b": _point(item.get("b")),
            "cm": item.get("cm"),
        }
        for item in space.get("wall_segments") or []
        if isinstance(item, dict)
    ]
    out["walls"] = [
        {
            "key": ids.get("wall", item.get("key")),
            "cm": item.get("cm"),
            **(
                {"a": _point(item.get("a")), "b": _point(item.get("b"))}
                if "a" in item and "b" in item
                else {}
            ),
        }
        for item in space.get("walls") or []
        if isinstance(item, dict)
    ]
    out["partitions"] = [
        {
            "id": ids.get("partition", item.get("id")),
            "a": _point(item.get("a")),
            "b": _point(item.get("b")),
            "cm": item.get("cm"),
        }
        for item in space.get("partitions") or []
        if isinstance(item, dict)
    ]
    if isinstance(space.get("plan_graph"), dict):
        graph = space["plan_graph"]
        def node_ref(value):
            return ids.get("node", str(space.get("id")) + "\0" + str(value))

        out["plan_graph"] = {
            "version": graph.get("version"),
            "nodes": [{"id": node_ref(row.get("id")), "p": row.get("p")} for row in graph.get("nodes", [])],
            "edges": [{"id": ids.get(row.get("kind"), row.get("id")), "kind": row.get("kind"), "from": node_ref(row.get("from")), "to": node_ref(row.get("to")), "cm": row.get("cm")} for row in graph.get("edges", [])],
            "rooms": [{"room": ids.get("room", row.get("room")), "edges": [{"id": ids.get(ref.get("kind"), ref.get("id")), "kind": ref.get("kind"), "reverse": ref.get("reverse")} for ref in row.get("edges", [])]} for row in graph.get("rooms", [])],
            "dependencies": [{"node": node_ref(row.get("node")), "kind": row.get("kind"), "refs": [{"from": node_ref(ref.get("from")), "to": node_ref(ref.get("to"))} for ref in row.get("refs", [])], "parameters": row.get("parameters")} for row in graph.get("dependencies", [])],
        }
    out["wall_columns"] = [
        {
            "id": ids.get("column", item.get("id")),
            **_copy_keys(item, ("shape", "center", "cm", "angle")),
        }
        for item in space.get("wall_columns") or []
        if isinstance(item, dict)
    ]
    out["openings"] = []
    for opening in space.get("openings") or []:
        if not isinstance(opening, dict):
            continue
        projected: dict[str, Any] = {"id": ids.get("opening", opening.get("id"))}
        projected.update(
            _copy_keys(
                opening,
                (
                    "type",
                    "x",
                    "y",
                    "angle",
                    "length",
                    "light_transparent",
                    "invert",
                    "flip_h",
                    "flip_v",
                ),
            )
        )
        for key in ("contact", "lock"):
            if opening.get(key):
                projected[key] = _entity_ref(ids, opening.get(key))
        features = _project_opening_features(ids, space, opening)
        if features is not None:
            projected["opening_features"] = features
        host = opening.get("host")
        if isinstance(host, dict) and host.get("kind") in {"wall", "partition"}:
            kind = host["kind"]
            projected["host"] = {
                "kind": kind,
                "id": ids.get(kind, host.get("id")),
                "t": host.get("t"),
                **({"tq": host["tq"]} if "tq" in host else {}),
            }
        out["openings"].append(projected)
    out["decor"] = [
        _project_decor(ids, item)
        for item in space.get("decor") or []
        if isinstance(item, dict)
    ]
    out["stairs"] = []
    for item in space.get("stairs") or []:
        if not isinstance(item, dict):
            continue
        projected = {"id": ids.get("stair", item.get("id"))}
        projected.update(
            _copy_keys(
                item,
                (
                    "kind",
                    "x",
                    "y",
                    "angle",
                    "direction",
                    "length",
                    "width",
                    "radius",
                    "color",
                    "opacity",
                    "fill_color",
                    "fill_opacity",
                ),
            )
        )
        if item.get("target_space_id"):
            projected["target_space_id"] = ids.get("space", item.get("target_space_id"))
        out["stairs"].append(projected)
    out["open_spans"] = [
        {"a": _point(item.get("a")), "b": _point(item.get("b"))}
        for item in space.get("open_spans") or []
        if isinstance(item, dict)
    ]
    return out


def _project_layout(ids: _Pseudonyms, layout: object) -> dict[str, Any]:
    if not isinstance(layout, dict):
        return {}
    marker_ids = ids.maps.get("marker", {})
    room_ids = ids.maps.get("room", {})
    out: dict[str, Any] = {}
    for raw_key, value in layout.items():
        if not isinstance(raw_key, str) or not isinstance(value, dict):
            continue
        if raw_key in marker_ids:
            key = marker_ids[raw_key]
        elif raw_key.startswith("rl_") and raw_key[3:] in room_ids:
            key = "rl_" + room_ids[raw_key[3:]]
        else:
            # Unknown keys may be stale device ids.  Omitting them is the only
            # fail-closed choice; copying them would disclose the raw id.
            continue
        position = _copy_keys(value, ("x", "y", "k"))
        if value.get("s"):
            position["s"] = ids.get("space", value.get("s"))
        out[key] = position
    return out


def _summary(config: object, layout: object) -> dict[str, Any]:
    spaces = config.get("spaces", []) if isinstance(config, dict) else []
    markers = config.get("markers", []) if isinstance(config, dict) else []
    kinds: Counter[str] = Counter()
    bindings: Counter[str] = Counter()
    lifecycles: Counter[str] = Counter()
    decor_kinds: Counter[str] = Counter()
    for marker in markers:
        if not isinstance(marker, dict):
            continue
        bindings[_binding_kind(marker.get("binding"))] += 1
        lifecycles[
            "removed"
            if marker.get("removed")
            else "hidden"
            if marker.get("hidden")
            else "active"
        ] += 1
    for space in spaces:
        if not isinstance(space, dict):
            continue
        for opening in space.get("openings") or []:
            if isinstance(opening, dict):
                kinds[str(opening.get("type") or "unknown")] += 1
        for item in space.get("decor") or []:
            if isinstance(item, dict):
                decor_kinds[str(item.get("kind") or "unknown")] += 1
    return {
        "spaces": len(spaces),
        "rooms": sum(
            len(space.get("rooms") or []) for space in spaces if isinstance(space, dict)
        ),
        "walls": sum(
            len(space.get("wall_segments") or space.get("walls") or [])
            for space in spaces
            if isinstance(space, dict)
        ),
        "partitions": sum(
            len(space.get("partitions") or [])
            for space in spaces
            if isinstance(space, dict)
        ),
        "columns": sum(
            len(space.get("wall_columns") or [])
            for space in spaces
            if isinstance(space, dict)
        ),
        "openings": dict(sorted(kinds.items())),
        "decor": dict(sorted(decor_kinds.items())),
        "stairs": sum(
            len(space.get("stairs") or [])
            for space in spaces
            if isinstance(space, dict)
        ),
        "markers": {
            "total": len(markers),
            "lifecycle": dict(sorted(lifecycles.items())),
            "binding": dict(sorted(bindings.items())),
        },
        # #780: counters only — no coordinates, room names or HA identifiers.
        "led_strips": _led_strip_summary(spaces),
        "layout_entries": len(layout) if isinstance(layout, dict) else 0,
    }


def _led_strip_summary(spaces: list[Any]) -> dict[str, int]:
    counts = led_strip_counts(
        {"spaces": [space for space in spaces if isinstance(space, dict)]}
    )
    return {
        "total": counts["led_strips"],
        "unbound": counts["led_strips_unbound"],
        "hidden": counts["led_strips_hidden"],
    }


def _binding_kind(value: object) -> str:
    text = str(value or "")
    if text == "virtual":
        return "virtual"
    if text.startswith("device:"):
        return "device"
    if text.startswith("entity:"):
        return "entity"
    return "unknown"


def build_support_package(
    config: dict[str, Any],
    layout: dict[str, Any],
    *,
    config_rev: int,
    layout_rev: int,
    card_version: str,
    integration_version: str,
    home_assistant_version: str,
    runtime: dict[str, Any],
    repairs: list[dict[str, Any]] | None = None,
    namespace: str | None = None,
    build: dict[str, str] | None = None,
    package_version: int = 1,
    diagnostics: dict[str, Any] | None = None,
    server_snapshot: dict[str, Any] | None = None,
) -> tuple[bytes, dict[str, Any]]:
    """Build canonical bytes and a bounded summary for the preview response."""
    if type(package_version) is not int or package_version not in PACKAGE_VERSIONS:
        raise SupportPackageError("support_rejected")
    if package_version == 1 and diagnostics is not None:
        raise SupportPackageError("support_rejected")
    facts = validate_frontend_facts(runtime)
    from .support_diagnostic_values import DiagnosticIds

    namespace = namespace or secrets.token_hex(4)
    ids: Any = DiagnosticIds(namespace) if package_version == 2 else _Pseudonyms(namespace)
    spaces = [item for item in config.get("spaces", []) if isinstance(item, dict)]
    markers = [item for item in config.get("markers", []) if isinstance(item, dict)]
    projected_spaces = [
        _project_space(ids, space, index) for index, space in enumerate(spaces, 1)
    ]
    projected_markers = [_project_marker(ids, marker) for marker in markers]
    summary = _summary(config, layout)
    package: dict[str, Any] = {
        "format": PACKAGE_FORMAT,
        "version": package_version,
        "versions": {
            "card": _safe_version(card_version),
            "integration": _safe_version(integration_version),
            "home_assistant": _safe_version(home_assistant_version),
            "model": PLAN_MODEL_VERSION,
            "export_schema": EXPORT_VERSION,
        },
        "runtime": facts,
        "revisions": {"config": int(config_rev), "layout": int(layout_rev)},
        "summary": summary,
        "validation": {
            "config": "valid",
            "layout": "valid",
            "unknown_fields": "dropped",
        },
        "repairs": repairs or [],
        "plan_backup": {
            "config": {
                "model_version": int(config.get("model_version", PLAN_MODEL_VERSION)),
                "settings": _global_settings(config.get("settings")),
                "spaces": projected_spaces,
                "markers": projected_markers,
            },
            "layout": _project_layout(ids, layout),
        },
    }
    if build:
        # #836: the dev label only; a release/beta package keeps its bytes.
        package["build"] = {"channel": build["channel"], "source": build["source"]}
    if package_version == 2:
        from .support_config_projection import extend_config_projection
        from .support_diagnostics import build_diagnostics
        from .support_wire_schema import WireRejected, validate_package

        try:
            extend_config_projection(config, package["plan_backup"]["config"], ids)
            package["diagnostics"] = build_diagnostics(
                config,
                ids=ids,
                config_rev=config_rev,
                layout_rev=layout_rev,
                client=diagnostics,
                server=server_snapshot,
            )
            # Runtime-only automatic devices have stable marker references too.
            package["plan_backup"]["layout"] = _project_layout(ids, layout)
            validate_package(package)
        except WireRejected as error:
            raise SupportPackageError(str(error)) from error
    raw = (
        json.dumps(
            package,
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
            allow_nan=False,
        )
        + "\n"
    ).encode("utf-8")
    if len(raw) > MAX_SUPPORT_ATTACHMENT_BYTES:
        raise SupportPackageError("support_package_too_large")
    return raw, {
        "size": len(raw),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "spaces": summary["spaces"],
        "format": PACKAGE_FORMAT,
        "version": package_version,
        "versions": package["versions"],
        **(
            {"coverage": package["diagnostics"]["coverage"]}
            if package_version == 2
            else {}
        ),
    }
