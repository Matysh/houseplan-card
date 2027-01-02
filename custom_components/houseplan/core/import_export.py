"""Portable House Plan backup/export and two-phase import service.

The browser never interprets an import document.  It uploads bytes for a
bounded server-side preview, receives a short-lived opaque token and can apply
only the exact candidate that produced that preview.
"""
from __future__ import annotations

import hashlib as hashlib
import json as json
import math as math
import re as re
import secrets as secrets
import time as time
import unicodedata as unicodedata
from datetime import UTC as UTC
from datetime import datetime as datetime
from pathlib import Path as Path
from typing import Any as Any
from typing import Callable as Callable
from urllib.parse import urlsplit as urlsplit

import voluptuous as vol

from .constants import ASSETS_DIR as ASSETS_DIR
from .constants import CONTENT_URL as CONTENT_URL
from .constants import EXPORT_VERSION as EXPORT_VERSION
from .constants import FILES_DIR as FILES_DIR
from .constants import FILES_URL as FILES_URL
from .constants import IMPORT_PREVIEW_TTL_S as IMPORT_PREVIEW_TTL_S
from .constants import MAX_EXPORT_BYTES as MAX_EXPORT_BYTES
from .constants import MAX_IMPORT_PREVIEWS_PER_USER as MAX_IMPORT_PREVIEWS_PER_USER
from .constants import MAX_IMPORT_PREVIEWS_TOTAL as MAX_IMPORT_PREVIEWS_TOTAL
from .constants import PLAN_MODEL_VERSION as PLAN_MODEL_VERSION
from .constants import PLANS_DIR as PLANS_DIR
from .constants import PLANS_URL as PLANS_URL
from .content_index import (
    ContentIndex,
    ContentRef,
    FilesystemContentIndex,
    internal_reference,
)
from .coordinate_units import source_plan_span_cm
from .decor_assets import background_image_refs
from .finish_appearance import materialize_plan_finish_appearance
from .furniture_workstation import merge_repair_reports as merge_workstation_reports
from .furniture_workstation import (
    remap_workstation_items,
    repair_workstations,
    required_workstation_api,
)
from .geometry_object_diagnostic import GeometryObjectDiagnostic, geometry_diagnostic
from .input_policy import InputLimit, check_json_bounds, checkpoint, finite_json_float
from .led_strips import led_strip_link_report as led_strip_link_report
from .led_strips import plan_only_strips as plan_only_strips
from .led_strips import unbind_strips as unbind_strips
from .light_models import unlink_light_models
from .opening_features import WINDOW_SECTIONS_API, validate_opening_section_widths
from .opening_features import clear_opening_bindings as clear_opening_bindings
from .opening_features import validate_opening_features as validate_opening_features
from .opening_repair import MAX_REPAIR_EXAMPLES as MAX_REPAIR_EXAMPLES
from .opening_repair import merge_repair_reports as merge_repair_reports
from .opening_repair import repair_imported_openings as repair_imported_openings
from .plan_format import ObsoletePlanFormat, require_supported_plan_format
from .plan_format import decode_pair as decode_pair
from .plan_graph_exact import GraphError as GraphError
from .portable_recovery import prepare_portable_markers as prepare_portable_markers
from .ports import PortableIdentity
from .ports import PortableRuntime as PortableRuntime
from .room_appearance import normalize_room_appearance as normalize_room_appearance
from .scene_heights import opening_height_fields
from .surface_finish import required_surface_finish_api, surface_finish_image_refs
from .validation import CONFIG_SCHEMA as CONFIG_SCHEMA
from .validation import LAYOUT_SCHEMA as LAYOUT_SCHEMA
from .validation import MAX_CONFIG_BYTES as MAX_CONFIG_BYTES
from .validation import MAX_CONTROLS as MAX_CONTROLS
from .validation import MAX_LAYOUT as MAX_LAYOUT
from .validation import MAX_MARKERS as MAX_MARKERS
from .validation import MAX_SPACES as MAX_SPACES
from .validation import DuplicateMarkerIdError as DuplicateMarkerIdError
from .validation import MarkerControlError as MarkerControlError
from .validation import OpeningPassageError as OpeningPassageError
from .validation import PartitionOpeningHostError as PartitionOpeningHostError
from .validation import (
    PartitionOpeningJambMarginError as PartitionOpeningJambMarginError,
)
from .validation import sanitize_filename as sanitize_filename
from .validation import sanitize_marker_id as sanitize_marker_id
from .validation import validate_active_marker_ids as validate_active_marker_ids
from .validation import validate_opening_passages as validate_opening_passages
from .validation import (
    validate_partition_opening_hosts as validate_partition_opening_hosts,
)
from .wall_segment_model import WallSegmentMigrationError as WallSegmentMigrationError
from .wall_segment_model import commit_wall_segment_model as commit_wall_segment_model

FORMAT = "houseplan-export"


# Full/space JSON version required by each furniture-link capability.
FURNITURE_EXPORT_VERSIONS = (0, 4, 5)
SURFACE_FINISH_EXPORT_VERSIONS = (0, 6, 7)


def _portable_version(config: dict[str, Any], *, plain: int) -> int:
    """The JSON version a reader needs for this plan; `plain` when it uses no newer feature."""
    finish_version = SURFACE_FINISH_EXPORT_VERSIONS[required_surface_finish_api(config)]
    if finish_version:
        return finish_version
    return FURNITURE_EXPORT_VERSIONS[required_workstation_api(config)] or (EXPORT_VERSION if any(
        "opening_features" in opening for space in config.get("spaces") or []
        for opening in space.get("openings") or []
    ) else plain)


def create_migration_source_export(runtime: PortableRuntime, snapshot: dict[str, Any], *,
    card_version: str, config_root: Path) -> tuple[dict[str, Any], str]:
    """Read-only rollback copy: the original logical pair in the v1 envelope.

    Do not send it through create_export's current-model materialization. A
    downgrade needs the original representation, not a newly upgraded copy.
    An older half-written geometry intent is completed on the detached layout
    only where config is already square. Raw internal snapshot/current bytes
    stay untouched; a floor still carrying aspect keeps its old portable frame.
    """
    if not isinstance(snapshot, dict) or type(snapshot.get("version")) is not int or snapshot["version"] != 1:
        raise ImportFailure("invalid_config", "Original migration snapshot is unavailable or invalid")
    config_data, layout_data = snapshot.get("config_data"), snapshot.get("layout_data")
    if not isinstance(config_data, dict) or not isinstance(layout_data, dict):
        raise ImportFailure("invalid_config", "Original migration snapshot is unavailable or invalid")
    config = _json_copy(config_data.get("config"))
    layout = _json_copy(layout_data.get("layout") or {})
    if not isinstance(config, dict) or not isinstance(layout, dict):
        raise ImportFailure("invalid_config", "Original migration snapshot is unavailable or invalid")
    old_pending = layout_data.get("geom_pending") or {}
    if not isinstance(old_pending, dict):
        raise ImportFailure("invalid_config", "Original migration snapshot is unavailable or invalid")
    from .historical.geometry_migration import migrate_layout, pending_from_config

    old_frames = pending_from_config(config)
    unfinished_layout = {str(key): value for key, value in old_pending.items() if str(key) not in old_frames}
    migrate_layout(layout, unfinished_layout)
    model = _stored_model_version(config)
    document = {
        "format": FORMAT, "export_version": _portable_version(config, plain=1),
        "kind": "full", "model_version": model,
        "created_at": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "source_fingerprint": source_fingerprint(runtime.instance_id),
        "card_version": card_version, "integration_version": runtime.integration_version,
        "payload": {"config": config, "layout": layout},
        "placement_manifest": placement_manifest(config, layout),
        "content_manifest": content_manifest(config, config_root), "transfer": {},
    }
    try:
        raw = json.dumps(document, ensure_ascii=False, allow_nan=False).encode("utf-8")
        checked = parse_document(raw)
        _materialize_import_candidate(checked, {"spaces": [], "markers": [], "settings": {}}, {},
            duplicate_policy="skip", same_source=True, content=[], confirmation_required=False)
    except ImportFailure as err:
        # A rollback copy may be meant for a previous integration release.
        if err.code != ObsoletePlanFormat.code:
            raise
    except (ValueError, TypeError, vol.Invalid) as err:
        raise ImportFailure("invalid_config", "Original migration snapshot cannot be imported") from err
    return document, "houseplan-migration-original.json"


def _appearance_config(config: dict[str, Any]) -> dict[str, Any]:
    """Validate, then materialise source appearance before extraction/merge.

    Geometry-only CONFIG_SCHEMA callers deliberately remain appearance-neutral.
    """
    return normalize_room_appearance(CONFIG_SCHEMA(config))


_PROTO_KEYS = {"__proto__", "prototype", "constructor"}
_SAFE_FILE = re.compile(r"[^A-Za-z0-9._-]+")
_LIVE_TEXT_TOKEN = re.compile(r"\{([^{}\r\n]+)\}")
_LIVE_TEXT_ENTITY = re.compile(r"^[a-z0-9_]+\.[a-z0-9_]+$")
_LIVE_TEXT_ATTRIBUTE = re.compile(r"^[a-zA-Z0-9_.-]+$")
_PLAN_ONLY_DASH = "—"
_IMPORT_ID_NAMESPACES = {
    "space", "room", "marker", "partition", "wall", "opening", "decor", "column", "stair", "skylight",
}
_MAX_IMPORT_LINEAGE_DEPTH = 16
_REPORT_EXAMPLE_LIMIT = 24
_DECOR_ASSET_MIME_BY_SUFFIX = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}
_DECOR_ASSET_MIME_TYPES = frozenset(_DECOR_ASSET_MIME_BY_SUFFIX.values())

_SPACE_PLAN_FIELDS = (
    "id", "title", "cell_cm", "coordinate_version", "plan_url", "plan_aspect", "plan_x", "plan_y",
    "plan_scale", "plan_scale_x", "plan_scale_y", "plan_angle", "plan_opacity", "view_box",
    "zero_wall_style", "wall_cut_finish", "finish_appearance_version",
)
_SPACE_DISPLAY_FIELDS = (
    "show_borders", "show_names", "room_color", "bg_color", "room_opacity", "name_color", "wall_fill",
    "opening_accent_3d", "transparent_walls_3d", "wall_transparency_3d", "device_shadows_3d", "lower_walls_3d", "wall_section_height_cm", "room_label_height_cm",
    "door_height_default_cm", "window_sill_default_cm", "window_height_default_cm",
    "fill_mode", "custom_fill", "glow_enabled", "temp_min", "temp_max",
    "show_lqi", "show_lqi_mode", "hide_decor", "hide_openings", "label_temp", "label_hum",
    "label_co2", "label_lqi", "label_light", "card_font_scale", "card_name_scale", "card_label_scale",
    "show_device_battery_mode", "north_deg", "bg_mode",
    "sun_rays", "background_images",
    "plan_lighting_version", "time_lighting_3d", "constant_light_3d",
    "moon", "sun_ray_origin", "glow_radius_cm", "fill_colors",
)
_ROOM_PLAN_FIELDS = ("finish", "id", "name", "open_to", "x", "y", "w", "h", "poly", "wall_ids")
_ROOM_DISPLAY_FIELDS = (
    "fill_mode", "custom_fill", "glow", "temp_min", "temp_max", "name_scale", "label_scale", "name_color", "sun_transparent",
)
_DECOR_COMMON_FIELDS = ("id", "kind", "color", "opacity", "width_cm", "width")
_MATERIAL_PLAN_FIELDS = ("material_colors", "material_patterns", "material_modes")
_DECOR_KIND_FIELDS = {
    "line": ("x1", "y1", "x2", "y2", "line_style"),
    "rect": ("x", "y", "w", "h", "angle", "fill", "fill_color", "fill_opacity"),
    "ellipse": ("x", "y", "w", "h", "angle", "fill", "fill_color", "fill_opacity"),
    "text": ("x", "y", "text", "size", "size_cm", "scale", "angle"),
    "furniture": ("symbol", "x", "y", "w", "h", "angle", "flip_h", "flip_v",
                  "workstation", "workstation_tower_id", "tv_cabinet_id", "height_cm", "elevation_cm", "elevation_auto", "railing")
                 + _MATERIAL_PLAN_FIELDS,
    "image": ("asset_id", "x", "y", "w", "h", "angle", "flip_h", "flip_v"),
    "model3d": ("asset_id", "name", "x", "y", "w", "h", "angle", "flip_h", "flip_v", "height_cm", "elevation_cm")
               + _MATERIAL_PLAN_FIELDS,
}


class ImportFailure(Exception):
    """Stable public import error."""

    geometry_object: GeometryObjectDiagnostic | None

    def __init__(self, code: str, message: str = "", *, reason: str | None = None) -> None:
        super().__init__(message or code)
        self.code = code
        self.message = message or code
        self.reason = reason

    @property
    def public_message(self) -> str:
        """Protocol text never reflects raw validation input or local paths."""
        return self.code


def source_fingerprint(instance_id: str) -> str:
    raw = "houseplan-export-v1|" + instance_id
    return "sha256:" + hashlib.sha256(raw.encode()).hexdigest()


def _json_copy(value: Any) -> Any:
    checkpoint()
    try:
        result = json.loads(json.dumps(value, ensure_ascii=False, allow_nan=False))
    except RecursionError as err:
        raise ImportFailure("invalid_config", "The document structure cannot be processed") from err
    checkpoint()
    return result


def _background_mode(settings: Any) -> str | None:
    if not isinstance(settings, dict):
        return None
    mode = settings.get("bg_mode")
    return mode if mode in ("static", "daynight") else None


def _materialize_global_background(config: dict[str, Any], fallback: str = "static") -> str:
    """Make the global mode portable instead of relying on a code default."""
    from .lighting_settings import lighting_migrated

    settings = config.get("settings")
    if not isinstance(settings, dict):
        settings = {}
        config["settings"] = settings
    mode = _background_mode(settings) or fallback
    if all(lighting_migrated(space.get("settings") or {}) for space in config.get("spaces") or []):
        return mode
    settings["bg_mode"] = mode
    return mode


def _materialize_space_background(space: dict[str, Any], fallback: str) -> str:
    """Make one space independent from the target installation's default."""
    settings = space.get("settings")
    if not isinstance(settings, dict):
        settings = {}
        space["settings"] = settings
    mode = _background_mode(settings) or fallback
    settings["bg_mode"] = mode
    return mode


def _stored_model_version(config: dict[str, Any]) -> int:
    """Return the model actually stored without silently upgrading it."""
    value = config.get("model_version", 0)
    if value is None:
        return 0
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ImportFailure("invalid_config", "Invalid configuration model version")
    return value


def _document_digest(document: dict[str, Any]) -> str:
    """Digest the normalized candidate a preview token is allowed to apply."""
    checkpoint()
    try:
        raw = json.dumps(
            document,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=True,
            allow_nan=False,
        ).encode("utf-8")
    except RecursionError as err:
        raise ImportFailure("invalid_config", "The document structure cannot be processed") from err
    checkpoint()
    return hashlib.sha256(raw).hexdigest()


def live_layout(config: dict[str, Any], layout: dict[str, Any]) -> dict[str, Any]:
    """Return only positions that still have a possible live owner."""
    markers = config.get("markers") or []
    removed = {str(m.get("id")) for m in markers if m.get("removed") is True}
    explicit = {
        str(m.get("id")) for m in markers if m.get("removed") is not True
    }
    return {
        key: dict(pos)
        for key, pos in layout.items()
        if key not in removed
        and (not key.startswith("v_") or key in explicit)
    }


def _pick_fields(source: dict[str, Any], fields: tuple[str, ...]) -> dict[str, Any]:
    """Copy only fields explicitly classified as portable plan data."""
    return {key: _json_copy(source[key]) for key in fields if key in source}


def _is_live_text_reference(raw: str) -> bool:
    """Mirror ``liveTextReference`` without evaluating Home Assistant state."""
    ref = raw.strip()
    if not ref:
        return False
    entity = ref
    attribute = ""
    colon = ref.find(":")
    if colon >= 0:
        entity = ref[:colon].strip()
        attribute = ref[colon + 1:].strip()
    else:
        parts = ref.split(".")
        if len(parts) > 2:
            entity = ".".join(parts[:2])
            attribute = ".".join(parts[2:])
    if _LIVE_TEXT_ENTITY.fullmatch(entity) is None:
        return False
    if colon >= 0 and not attribute:
        return False
    return not attribute or _LIVE_TEXT_ATTRIBUTE.fullmatch(attribute) is not None


def _plan_only_text(value: str) -> str:
    """Freeze every recognized live reference while preserving authored copy."""
    replaced = _LIVE_TEXT_TOKEN.sub(
        lambda match: _PLAN_ONLY_DASH
        if _is_live_text_reference(match.group(1)) else match.group(0),
        value,
    )
    return replaced.replace("{}", _PLAN_ONLY_DASH)


def _project_plan_only_room(room: dict[str, Any]) -> dict[str, Any]:
    projected = _pick_fields(room, _ROOM_PLAN_FIELDS)
    if "settings" in room:
        settings = room.get("settings")
        projected["settings"] = (
            _pick_fields(settings, _ROOM_DISPLAY_FIELDS)
            if isinstance(settings, dict) else None
        )
    return projected


def _project_plan_only_decor(shape: dict[str, Any]) -> dict[str, Any]:
    kind = str(shape.get("kind", ""))
    projected = _pick_fields(
        shape, _DECOR_COMMON_FIELDS + _DECOR_KIND_FIELDS.get(kind, ()),
    )
    if kind == "text" and isinstance(projected.get("text"), str):
        projected["text"] = _plan_only_text(projected["text"])
    return projected


def _project_plan_only_space(space: dict[str, Any]) -> dict[str, Any]:
    """Build the fail-closed geometry/presentation projection for #167."""
    projected = _pick_fields(space, _SPACE_PLAN_FIELDS)
    if "settings" in space:
        projected["settings"] = _pick_fields(
            space.get("settings") or {}, _SPACE_DISPLAY_FIELDS,
        )
        palette = projected["settings"].get("fill_colors")
        if isinstance(palette, dict):
            from .lighting_settings import MOVED_COLORS

            projected["settings"]["fill_colors"] = _pick_fields(palette, tuple(MOVED_COLORS))
    projected["rooms"] = [
        _project_plan_only_room(room) for room in space.get("rooms") or []
    ]
    collections: tuple[tuple[str, tuple[str, ...]], ...] = (
        ("walls", ("key", "cm", "a", "b")),
        ("wall_segments", ("id", "a", "b", "cm", "height_cm", "finish")),
        ("partitions", ("id", "a", "b", "cm", "height_cm", "finish")),
        ("wall_columns", ("id", "shape", "center", "cm", "angle", "finish")),
        ("open_spans", ("a", "b")),
        ("roof_windows", ("id", "room_id", "x", "y", "width", "height", "angle", "appearance", "light")),
    )
    for name, fields in collections:
        if name not in space:
            continue
        values = []
        for item in space.get(name) or []:
            selected = _pick_fields(item, fields)
            values.append(selected)
        projected[name] = values
    if "plan_graph" in space:
        # Plan-only exports retain the authoritative exact geometry but omit
        # arbitrary future/private edge properties just like the carriers.
        graph = _json_copy(space["plan_graph"])
        for edge in graph["edges"]:
            props = _pick_fields(edge.pop("props", {}), ("height_cm", "finish"))
            if props:
                edge["props"] = props
        projected["plan_graph"] = graph
    if "openings" in space:
        projected["openings"] = [
            clear_opening_bindings(_pick_fields(
                opening,
                ("id", "type", "x", "y", "angle", "length", "finish", "legacy_tint_3d", "legacy_leaf_edge_3d")
                + (() if opening.get("type") == "passage" else ("flip_h", "flip_v"))
                + (("light_transparent", "swing_position") if opening.get("type") == "door" else ())
                + (("opening_features",) if "opening_features" in opening else ())
                + opening_height_fields(opening)
                + (("host",) if opening.get("host") else ()),
            ))
            for opening in space.get("openings") or []
        ]
    if "decor" in space:
        projected["decor"] = [
            _project_plan_only_decor(shape) for shape in space.get("decor") or []
        ]
    led_strips = plan_only_strips(space)
    if led_strips is not None:
        # #780: plan-only keeps the strip geometry and never a device link.
        projected["led_strips"] = led_strips
    if "stairs" in space:
        projected["stairs"] = [
            _pick_fields(stair, (
                "id", "kind", "x", "y", "angle", "direction",
                "target_space_id", "length", "width", "radius", "height_cm", "opening_cm", "undercut", "descending",
                "color", "opacity", "fill_color", "fill_opacity", "railing", "material_colors",
            ))
            for stair in space.get("stairs") or []
        ]
    return projected


def _plan_only_room_label_layout(
    layout: dict[str, Any], space: dict[str, Any],
) -> dict[str, Any]:
    space_id = str(space.get("id", ""))
    room_ids = {str(room.get("id", "")) for room in space.get("rooms") or []}
    projected: dict[str, Any] = {}
    for key, pos in layout.items():
        if not (
            isinstance(key, str)
            and key.startswith("rl_")
            and key[3:] in room_ids
            and isinstance(pos, dict)
            and str(pos.get("s", "")) == space_id
        ):
            continue
        value = _pick_fields(pos, ("x", "y", "s"))
        scale = pos.get("k")
        if isinstance(scale, (int, float)) and not isinstance(scale, bool) \
                and math.isfinite(scale) and 0.5 <= scale <= 3:
            value["k"] = scale
        projected[key] = value
    return projected


def _marker_owned(marker: dict[str, Any], space: dict[str, Any], layout: dict[str, Any]) -> bool:
    marker_id = str(marker.get("id", ""))
    room_ids = {str(room.get("id")) for room in space.get("rooms") or []}
    pos = layout.get(marker_id)
    return bool(
        (isinstance(pos, dict) and str(pos.get("s")) == str(space.get("id")))
        or str(marker.get("space") or "") == str(space.get("id"))
        or str(marker.get("room_id") or "") in room_ids
    )


def placement_manifest(config: dict[str, Any], layout: dict[str, Any]) -> list[dict[str, Any]]:
    markers = {str(m.get("id")): m for m in config.get("markers") or []}
    room_ids = {
        str(r.get("id"))
        for sp in config.get("spaces") or []
        for r in sp.get("rooms") or []
    }
    out: list[dict[str, Any]] = []
    for key, pos in layout.items():
        marker = markers.get(key)
        if marker:
            kind = "marker"
            binding = marker.get("binding")
            label = marker.get("name")
            icon = marker.get("icon")
            owner_id = key
        elif key.startswith("rl_") and key[3:] in room_ids:
            kind, binding, label, icon, owner_id = "room_label", None, None, None, key[3:]
        elif key.startswith("lg_"):
            kind, binding, label, icon, owner_id = "light_group", "entity:" + key[3:], None, None, key
        else:
            kind, binding, label, icon, owner_id = "auto_device", "device:" + key, None, None, key
        out.append({
            "layout_id": key,
            "space_id": pos.get("s") if isinstance(pos, dict) else None,
            "owner": kind,
            "owner_id": owner_id,
            "binding": binding,
            "label": label,
            "icon": icon,
        })
    return out


def _internal_path(root: Path, url: str) -> tuple[str, Path] | None:
    # A url is parsed as a url, not as a string: everything after "?" or "#"
    # addresses the transfer, never the file. Legacy attachments carry a
    # cache-buster (".../files/m1/doc.pdf?v=1783170649"), and while the string
    # form fed "doc.pdf?v=1783170649" to sanitize_filename the name never
    # matched itself — the reference read as internal-but-non-canonical and
    # every backup holding one refused to import (issue #225). Path segments
    # keep doing the guarding: dropping the query cannot widen what a segment
    # is allowed to be.
    #
    # Only a same-document reference may be trusted this way: with a scheme or
    # an authority the path belongs to another host, and taking it would let
    # "https://evil.example/houseplan_files/files/m1/doc.pdf" resolve onto a
    # local file (review CODE-REVIEW-225-r1, M1). Such a url stays external,
    # which is also what _looks_internal says about it.
    reference = internal_reference(url)
    if reference is None:
        return None
    directory = {"plan": PLANS_DIR, "attachment": FILES_DIR, "asset_file": ASSETS_DIR}[reference.kind]
    return ("decor_asset" if reference.kind == "asset_file" else reference.kind,
            root / directory / reference.key)


def _looks_internal(url: str) -> bool:
    """Whether a URL claims one of House Plan's local namespaces."""
    return any(url.startswith(prefix) for prefix in (
        CONTENT_URL + "/", PLANS_URL + "/", FILES_URL + "/",
    ))


def content_manifest(config: dict[str, Any], config_root: Path | None = None, *,
                     content_index: ContentIndex | None = None) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if content_index is None:
        if config_root is None:
            raise ImportFailure("not_ready", "Content inventory is unavailable")
        content_index = FilesystemContentIndex(config_root)

    def add(kind: str, owner: str, owner_id: str, field: str, value: Any) -> None:
        if not isinstance(value, str) or not value:
            return
        internal = internal_reference(value)
        out.append({
            "kind": kind,
            "owner": owner,
            "owner_id": owner_id,
            "field": field,
            "url": value,
            "storage": "internal" if internal else "external",
            "exists_at_export": content_index.lookup(internal).exists if internal else None,
        })

    def add_asset(kind: str, owner: str, owner_id: str, field: str, aid: str) -> None:
        info = content_index.lookup(ContentRef(kind, aid))
        out.append({
            "kind": kind, "owner": owner, "owner_id": owner_id, "field": field,
            # Identity is extension-neutral even if target bytes are missing.
            "url": aid, "asset_id": aid, "storage": "internal", "mime": info.mime,
            "hash": aid, "exists_at_export": info.exists,
        })

    for space in config.get("spaces") or []:
        add("plan", "space", str(space.get("id")), "plan_url", space.get("plan_url"))
    for marker in config.get("markers") or []:
        for index, pdf in enumerate(marker.get("pdfs") or []):
            add(
                "attachment", "marker", str(marker.get("id")),
                f"pdfs[{index}].url", pdf.get("url") if isinstance(pdf, dict) else None,
            )
    # Asset bytes are deliberately not embedded. The manifest records identity
    # and availability so a cross-instance import can preserve the image box as
    # a repairable editor placeholder instead of silently deleting geometry.
    for space in config.get("spaces") or []:
        for shape in space.get("decor") or []:
            if not isinstance(shape, dict) or shape.get("kind") not in {"image", "model3d"}:
                continue
            aid = shape.get("asset_id")
            if not isinstance(aid, str) or not re.fullmatch(r"[0-9a-f]{64}", aid):
                continue
            asset_kind = "model3d_asset" if shape["kind"] == "model3d" else "decor_asset"
            add_asset(asset_kind, "decor", f"{space.get('id', '')}:{shape.get('id', '')}", "asset_id", aid)
        for ref in background_image_refs(space):
            add_asset("decor_asset", "space", str(space.get("id", "")), ref.field, ref.asset_id)
        for finish_ref in surface_finish_image_refs(space):
            add_asset("decor_asset", "space", str(space.get("id", "")), finish_ref.field, finish_ref.asset_id)
    return out


def _safe_title(value: str) -> str:
    safe = _SAFE_FILE.sub("-", unicodedata.normalize("NFC", value).strip()).strip("-._")
    return (safe or "space")[:60]


def prepare_export_document(
    runtime: PortableIdentity,
    config_data: dict[str, Any],
    layout_data: dict[str, Any],
    *,
    kind: str,
    space_id: str | None,
    plan_only: bool = False,
    card_version: str,
    build: dict[str, str] | None = None,
) -> tuple[dict[str, Any], str]:
    """Project exactly the selected payload before the host inspects its content."""
    if not isinstance(plan_only, bool) or plan_only and kind != "space":
        raise ImportFailure("invalid_format", "Plan-only export requires one space")
    raw_config = _json_copy(
        config_data.get("config") or {"spaces": [], "markers": [], "settings": {}}
    )
    # Read before voluptuous coercions: bool is an int subclass and must not
    # become a plausible model 1 in an otherwise valid export.
    model_version = _stored_model_version(raw_config)
    if model_version > PLAN_MODEL_VERSION:
        raise ImportFailure("future_model", "The stored plan uses a newer data model")
    try:
        raw_config["model_version"] = model_version
        config, _ = commit_wall_segment_model(raw_config)
        config = _appearance_config(config)
    except (WallSegmentMigrationError, vol.Invalid) as err:
        code = err.code if isinstance(err, WallSegmentMigrationError) else "invalid_config"
        raise ImportFailure(code, str(err)) from err
    from .lighting_settings import materialize_plan_lighting

    config = materialize_plan_lighting(config)
    model_version = PLAN_MODEL_VERSION
    # Compatibility belongs to the envelope.  Keeping this field inside the
    # payload would either duplicate it or tempt an exporter to silently stamp
    # the current version over an older/future stored model.
    config.pop("model_version", None)
    global_background = _materialize_global_background(config)
    layout = live_layout(config, LAYOUT_SCHEMA(_json_copy(layout_data.get("layout") or {})))
    stamp = datetime.now(UTC).strftime("%Y-%m-%d_%H-%M-%S")
    title = ""
    dropped_marker_links = 0
    if kind == "space":
        space = next((sp for sp in config.get("spaces") or [] if str(sp.get("id")) == space_id), None)
        if not space:
            raise ImportFailure("space_not_found", "Space was not found")
        _materialize_space_background(space, global_background)
        title = str(space.get("title") or space.get("id") or "space")
        selected_layout = {
            key: pos for key, pos in layout.items()
            if isinstance(pos, dict) and str(pos.get("s")) == str(space_id)
        }
        if plan_only:
            projected_space = _project_plan_only_space(space)
            config = {"spaces": [projected_space], "markers": []}
            layout = _plan_only_room_label_layout(selected_layout, projected_space)
        else:
            selected_markers = [
                m for m in config.get("markers") or []
                if m.get("removed") is not True and _marker_owned(m, space, selected_layout)
            ]
            selected_ids = {str(marker.get("id")) for marker in selected_markers}
            for marker in selected_markers:
                controls = marker.get("controls")
                if isinstance(controls, list):
                    kept = []
                    for ref in controls:
                        if isinstance(ref, str) and ref.startswith("marker:") \
                                and ref[len("marker:"):] not in selected_ids:
                            dropped_marker_links += 1
                            continue
                        kept.append(ref)
                    marker["controls"] = kept or None
                # #385(г): the two neutralisation formats below differ on
                # purpose and are a PAIR — each disarms an external ref the
                # way its own model represents "no source": the badge keeps
                # its object with enabled=False/source=None (enabled is part
                # of the badge model), while value_source's absence IS auto,
                # so the key is dropped. Both count in dropped_marker_links;
                # changing either format would break round-trips of existing
                # exports.
                badge = marker.get("value_badge")
                source = badge.get("source") if isinstance(badge, dict) else None
                ref = source.get("ref") if isinstance(source, dict) \
                    and source.get("kind") == "derived_marker_state" else None
                if isinstance(ref, str) and ref.startswith("marker:") \
                        and ref[len("marker:"):] not in selected_ids:
                    badge["enabled"] = False
                    badge["source"] = None
                    dropped_marker_links += 1
                value_source = marker.get("value_source")
                ref = value_source.get("ref") if isinstance(value_source, dict) \
                    and value_source.get("kind") == "derived_marker_state" else None
                if isinstance(ref, str) and ref.startswith("marker:") \
                        and ref[len("marker:"):] not in selected_ids:
                    marker.pop("value_source", None)
                    dropped_marker_links += 1
                # #162: a robot map routed into ANOTHER space cannot travel
                # with a single-space export — its target would not exist on
                # import, and a route with a dead space resolves to nothing.
                # Same neutralisation contract as the marker refs above: drop
                # it and count it, so the preview states the loss up front.
                vacuum = marker.get("vacuum")
                routes = vacuum.get("map_routes") if isinstance(vacuum, dict) else None
                if isinstance(routes, list):
                    kept_routes = [
                        route for route in routes
                        if isinstance(route, dict) and str(route.get("space")) == str(space_id)
                    ]
                    dropped_marker_links += len(routes) - len(kept_routes)
                    # An explicit list is route authority even when filtering
                    # leaves it empty. Turning [] into None would revive any
                    # legacy calibration dictionary after import (#443).
                    vacuum["map_routes"] = kept_routes
            config = {
                "spaces": [_json_copy(space)],
                "markers": _json_copy(selected_markers),
            }
            layout = selected_layout
    elif kind != "full":
        raise ImportFailure("invalid_format", "Unknown export kind")
    try:
        recovery = prepare_portable_markers(config, validate_all=True)
        validate_opening_passages(config, validate_all=True)
    except (DuplicateMarkerIdError, MarkerControlError, OpeningPassageError) as err:
        raise ImportFailure(err.code, str(err)) from err
    except vol.Invalid as err:
        raise ImportFailure("invalid_config", str(err)) from err
    dropped_marker_links += recovery["counts"].get("controls", 0) + recovery["counts"].get("value", 0)
    document = {
        "format": FORMAT,
        "export_version": _portable_version(config, plain=2),
        "kind": kind,
        "created_at": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "source_fingerprint": source_fingerprint(runtime.instance_id),
        "card_version": card_version,
        "integration_version": runtime.integration_version,
        # #836: only a dev build carries its label; a release document keeps
        # exactly its previous bytes. Importers ignore unknown envelope keys.
        **({"build": dict(build)} if build else {}),
        "model_version": model_version,
        "payload": {"config": config, "layout": layout},
        "placement_manifest": placement_manifest(config, layout),
        "content_manifest": [],
        "transfer": {
            "dropped_marker_links": dropped_marker_links,
            **({"plan_only": True} if plan_only else {}),
            **({"recovery": recovery} if recovery["total"] else {}),
        },
    }
    filename = (
        f"houseplan-full-{stamp}.json" if kind == "full"
        else f"houseplan-space-{_safe_title(title)}-{stamp}.json"
    )
    return document, filename


def finalize_export_document(document: dict[str, Any], filename: str, *,
                             config_root: Path | None = None,
                             content_index: ContentIndex | None = None) -> tuple[dict[str, Any], str]:
    """Attach the host's observation and prove the complete portable document."""
    document["content_manifest"] = content_manifest(document["payload"]["config"], config_root,
                                                    content_index=content_index)
    encoded = json.dumps(
        document, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")
    if len(encoded) > MAX_EXPORT_BYTES:
        raise ImportFailure("too_large", "Export is larger than 32 MiB")
    # Export and Import must agree on the actual portable document, not merely
    # on its marker subtrees. This is a pure dry run: no preview token, staging,
    # live config writes or HA registry-dependent repairs are involved.
    checked = parse_document(encoded)
    _materialize_import_candidate(
        checked, {"spaces": [], "markers": [], "settings": {}}, {},
        duplicate_policy="skip", same_source=True, content=[],
        confirmation_required=False,
    )
    return document, filename


def create_export(
    runtime: PortableIdentity, config_data: dict[str, Any], layout_data: dict[str, Any], *,
    kind: str, space_id: str | None, plan_only: bool = False, card_version: str,
    config_root: Path | None = None, build: dict[str, str] | None = None,
    content_index: ContentIndex | None = None,
) -> tuple[dict[str, Any], str]:
    """Compatibility entry using the same preparation/finalization as command ports."""
    document, filename = prepare_export_document(runtime, config_data, layout_data,
        kind=kind, space_id=space_id, plan_only=plan_only, card_version=card_version, build=build)
    return finalize_export_document(document, filename, config_root=config_root, content_index=content_index)


def _strict_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, value in pairs:
        if key in out:
            raise ImportFailure("invalid_json", f"Duplicate JSON key: {key}")
        if key in _PROTO_KEYS:
            raise ImportFailure("invalid_json", f"Forbidden JSON key: {key}")
        out[key] = value
    return out


def parse_document(
    raw: bytes, *, opening_repairs: dict[str, Any] | None = None,
    workstation_repairs: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Parse and validate one export; ``opening_repairs`` is a report this
    server already made for the same document (a ZIP is parsed twice)."""
    if len(raw) > MAX_EXPORT_BYTES:
        raise ImportFailure("too_large", "Import exceeds the portable document limit")
    try:
        check_json_bounds(raw, MAX_EXPORT_BYTES)
    except InputLimit as err:
        raise ImportFailure(err.code, str(err), reason=err.reason) from err
    try:
        # utf-8-sig accepts a BOM only at the very start.  A later U+FEFF is a
        # normal character and cannot disguise trailing JSON.
        text = raw.decode("utf-8-sig")
        if "\ufeff" in text:
            raise ImportFailure("invalid_json", "A UTF-8 BOM is allowed only at the start")
        document = json.loads(
            text,
            object_pairs_hook=_strict_object,
            parse_float=finite_json_float,
            parse_constant=lambda value: (_ for _ in ()).throw(
                ImportFailure("invalid_json", f"Non-finite number: {value}")
            ),
        )
    except ImportFailure:
        raise
    except (UnicodeDecodeError, json.JSONDecodeError, TypeError, ValueError, RecursionError) as err:
        raise ImportFailure("invalid_json", str(err)) from err
    from .agent_floor import (
        DRAFT_FORMAT,
        MAX_DRAFT_BYTES,
        FloorDraftError,
        floor_draft_document,
    )

    if isinstance(document, dict):
        # Only the compiler can mark the document as an agent floor.
        document.pop("_agent_floor", None)
        if document.get("format") == DRAFT_FORMAT:
            if len(raw) > MAX_DRAFT_BYTES:
                raise ImportFailure("too_large", "Floor draft exceeds the size limit")
            try:
                document = floor_draft_document(document)
            except FloorDraftError as err:
                raise ImportFailure(err.reason, reason=err.item) from err
            document["_agent_floor"] = True
    if not isinstance(document, dict) or document.get("format") != FORMAT:
        raise ImportFailure("invalid_format", "Not a House Plan export")
    if type(document.get("export_version")) is not int or document["export_version"] not in (1, 2, EXPORT_VERSION, *FURNITURE_EXPORT_VERSIONS[1:], *SURFACE_FINISH_EXPORT_VERSIONS[1:]):
        raise ImportFailure("unsupported_export_version", "Unsupported export version")
    if document.get("kind") not in ("full", "space"):
        raise ImportFailure("invalid_format", "Export kind must be full or space")
    model = document.get("model_version", 0)
    if isinstance(model, bool) or not isinstance(model, int) or model < 0:
        raise ImportFailure("invalid_format", "Invalid data model version")
    if model > PLAN_MODEL_VERSION:
        raise ImportFailure("future_model", "The export uses a newer data model")
    payload = document.get("payload")
    if not isinstance(payload, dict):
        raise ImportFailure("invalid_format", "Missing payload")
    try:
        config_candidate = _json_copy(payload.get("config"))
        # A future or mixed extension must not disappear in import repair.
        if not isinstance(config_candidate, dict):
            raise vol.Invalid("Configuration must be an object")
        # The envelope owns the model; a payload claim cannot promote an older file.
        config_candidate["model_version"] = model
        source_layout = _json_copy(payload.get("layout") or {})
        require_supported_plan_format(config_candidate, source_layout)
        if model == 0 and config_candidate.get("markers"):
            raise ObsoletePlanFormat
        furniture_version = FURNITURE_EXPORT_VERSIONS[required_workstation_api(config_candidate)]
        if document["export_version"] < furniture_version:
            raise ImportFailure("unsupported_export_version", "The export version does not support these furniture links")
        if document["export_version"] < SURFACE_FINISH_EXPORT_VERSIONS[required_surface_finish_api(config_candidate)]:
            raise ImportFailure("unsupported_export_version", "This export version does not support surface finishes")
        workstations = merge_workstation_reports(workstation_repairs, repair_workstations(config_candidate))
        for space in config_candidate.get("spaces", []):
            if not isinstance(space, dict):
                raise vol.Invalid("Space must be an object")
            for opening in space.get("openings", []):
                if not isinstance(opening, dict):
                    raise vol.Invalid("Opening must be an object")
                features = opening.get("opening_features")
                if (isinstance(features, dict) and type(features.get("version")) is int
                        and features["version"] > WINDOW_SECTIONS_API):
                    raise ImportFailure("unsupported_opening_features_version", "This opening format needs a newer House Plan version")
                validate_opening_features(opening)
                validate_opening_section_widths(opening, source_plan_span_cm(space))
                if "opening_features" in opening and document["export_version"] < 3:
                    raise ImportFailure("unsupported_export_version", "Opening features require export version 3")
        decoded = decode_pair(config_candidate, source_layout)
        config_candidate = decoded.config
        payload["layout"] = decoded.layout
        # #780: the schema step unbinds strips whose marker is not in the
        # document; count them before it does, for the import summary.
        unbound_led_strips = (
            led_strip_link_report(config_candidate)["unbound"]
            if isinstance(config_candidate, dict) else 0
        )
        # #1033: an opening its host no longer holds is repaired, not a
        # reason to refuse the whole plan. Counted here, never trusted.
        repairs = merge_repair_reports(
            opening_repairs, repair_imported_openings(config_candidate, model),
        )
        config = _appearance_config(config_candidate)
        config.pop("model_version", None)
    except ObsoletePlanFormat as err:
        raise ImportFailure(err.code, str(err)) from err
    except InputLimit as err:
        raise ImportFailure(err.code, str(err), reason=err.reason) from err
    except RecursionError as err:
        raise ImportFailure("invalid_config", "The document structure cannot be processed") from err
    except (vol.Invalid, TypeError, ValueError) as err:
        raise ImportFailure("invalid_config", str(err)) from err
    if document["kind"] == "full":
        _materialize_global_background(config)
    else:
        for space in config.get("spaces") or []:
            if isinstance(space, dict):
                _materialize_space_background(space, "static")
    try:
        layout = LAYOUT_SCHEMA(_json_copy(payload.get("layout") or {}))
    except RecursionError as err:
        raise ImportFailure("invalid_layout", "The document structure cannot be processed") from err
    except (vol.Invalid, TypeError, ValueError) as err:
        raise ImportFailure("invalid_layout", str(err)) from err
    document["payload"] = {"config": config, "layout": layout}
    placement = document.get("placement_manifest")
    if not isinstance(placement, list):
        raise ImportFailure("invalid_format", "Missing placement manifest")
    if len(placement) > MAX_LAYOUT:
        raise ImportFailure("too_large", "Placement manifest exceeds the layout limit")
    placement_ids: set[str] = set()
    for item in placement:
        if not isinstance(item, dict):
            raise ImportFailure("invalid_format", "Invalid placement manifest")
        layout_id = item.get("layout_id", item.get("key"))
        if not isinstance(layout_id, str) or layout_id in placement_ids:
            raise ImportFailure("invalid_format", "Invalid placement manifest id")
        placement_ids.add(layout_id)
    if document["kind"] == "space" and placement_ids != set(layout):
        raise ImportFailure("invalid_format", "Placement manifest does not match layout")
    dropped_marker_links = _transfer_dropped_marker_links(document)
    plan_only = _transfer_plan_only(document)
    document["transfer"] = {
        **(document.get("transfer") or {}),
        "dropped_marker_links": dropped_marker_links,
    }
    # Export's historical repair report is display metadata, not import input.
    # Do not interpret, forward or trust an arbitrary shape from the file;
    # the bounded report is rebuilt from the actual materialized candidate.
    document["transfer"].pop("recovery", None)
    # Computed here, never trusted from the file.
    document["transfer"].pop("unbound_led_strips", None)
    document["transfer"]["opening_repairs"] = repairs
    # Ignore any file-provided report. Only server-made repairs cross the
    # archive/preview double-parse boundary through the keyword above.
    document["transfer"]["workstation_repairs"] = workstations
    if unbound_led_strips:
        document["transfer"]["unbound_led_strips"] = unbound_led_strips
    if plan_only:
        _validate_plan_only_document(document, config, layout, placement)
    if len(json.dumps(
        config, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")) > MAX_CONFIG_BYTES:
        raise ImportFailure("too_large", "Imported configuration exceeds the store limit")
    return document


def _counts(config: dict[str, Any], layout: dict[str, Any]) -> dict[str, int]:
    spaces = config.get("spaces") or []
    return {
        "spaces": len(spaces),
        "rooms": sum(len(sp.get("rooms") or []) for sp in spaces),
        "walls": sum(
            len(sp.get("walls") or [])
            for sp in spaces
        ),
        "markers": len(config.get("markers") or []),
        "openings": sum(len(sp.get("openings") or []) for sp in spaces),
        "decor": sum(len(sp.get("decor") or []) for sp in spaces),
        "stairs": sum(len(sp.get("stairs") or []) for sp in spaces),
        "layout": len(layout),
    }


def _binding_key(marker: dict[str, Any]) -> str | None:
    binding = marker.get("binding")
    return binding if isinstance(binding, str) and binding != "virtual" else None


def _layout_binding(
    key: str, marker_ids: set[str], manifest: dict[str, dict[str, Any]] | None = None,
) -> str | None:
    """Recover the literal HA binding owned by a layout-only placement."""
    if key in marker_ids or key.startswith("rl_") or key.startswith("v_"):
        return None
    declared = (manifest or {}).get(key, {}).get("binding")
    if isinstance(declared, str) and declared != "virtual":
        return declared
    if key.startswith("lg_") and len(key) > 3:
        return "entity:" + key[3:]
    return "device:" + key


def _binding_inventory(
    config: dict[str, Any], layout: dict[str, Any],
    manifest: dict[str, dict[str, Any]] | None = None,
) -> set[str]:
    markers = config.get("markers") or []
    marker_ids = {str(marker.get("id")) for marker in markers}
    out = {binding for marker in markers if (binding := _binding_key(marker))}
    out.update(
        binding for key in layout
        if (binding := _layout_binding(str(key), marker_ids, manifest))
    )
    return out


def _transfer_dropped_marker_links(document: dict[str, Any]) -> int:
    """Return the bounded, schema-independent transfer loss counter."""
    transfer = document.get("transfer")
    if transfer is None:
        return 0
    if not isinstance(transfer, dict):
        raise ImportFailure("invalid_format", "Transfer metadata must be an object")
    value = transfer.get("dropped_marker_links", 0)
    maximum = MAX_MARKERS * (MAX_CONTROLS + 2)
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= maximum:
        raise ImportFailure("invalid_format", "Invalid dropped marker link count")
    return value


def _transfer_plan_only(document: dict[str, Any]) -> bool:
    """Read strict additive plan-only metadata without widening old exports."""
    transfer = document.get("transfer")
    if transfer is None:
        return False
    if not isinstance(transfer, dict):
        raise ImportFailure("invalid_format", "Transfer metadata must be an object")
    value = transfer.get("plan_only", False)
    if not isinstance(value, bool):
        raise ImportFailure("invalid_format", "Plan-only metadata must be a boolean")
    if value and document.get("kind") != "space":
        raise ImportFailure("invalid_format", "Plan-only metadata requires one space")
    return value


def _validate_plan_only_document(
    document: dict[str, Any],
    config: dict[str, Any],
    layout: dict[str, Any],
    placement: list[Any],
) -> None:
    """Reject forged plan-only flags unless every privacy invariant is true."""
    spaces = config.get("spaces") or []
    if len(spaces) != 1 or config.get("markers") != []:
        raise ImportFailure("invalid_format", "Plan-only export has invalid owners")
    expected_config = _appearance_config({
        # Privacy projection must use the same structural codec as the input.
        # Omitting the envelope version here applies legacy 9-decimal rounding
        # to current exact host.t while preserving tq, creating a false mismatch.
        "model_version": document.get("model_version", 0),
        "spaces": [_project_plan_only_space(spaces[0])],
        "markers": [],
    })
    expected_config.pop("model_version", None)
    if config != expected_config:
        raise ImportFailure("invalid_format", "Plan-only export contains private fields")
    expected_layout = _plan_only_room_label_layout(layout, spaces[0])
    if layout != expected_layout:
        raise ImportFailure("invalid_format", "Plan-only export contains device layout")
    expected_placement = placement_manifest(config, layout)
    if placement != expected_placement:
        raise ImportFailure("invalid_format", "Plan-only placement manifest is not canonical")
    content = document.get("content_manifest")
    if not isinstance(content, list) or any(
        not isinstance(item, dict)
        or not (
            item.get("owner") == "space"
            or item.get("owner") == "decor" and item.get("kind") in {"decor_asset", "model3d_asset"}
        )
        for item in content
    ):
        raise ImportFailure("invalid_format", "Plan-only export contains private content")




def _unique_title(base: str, existing: list[dict[str, Any]]) -> str:
    base = unicodedata.normalize("NFC", base).strip() or "Space"
    names = {
        unicodedata.normalize("NFC", str(sp.get("title") or "").strip()).casefold()
        for sp in existing
    }
    if unicodedata.normalize("NFC", base).casefold() not in names:
        return base
    n = 2
    while unicodedata.normalize("NFC", f"{base} ({n})").casefold() in names:
        n += 1
    return f"{base} ({n})"


def canonical_import_root(prefix: str, value: str) -> tuple[str, int, bool]:
    """Return the bounded root of ids generated by a previous space import.

    Only the exact ``<same namespace>_<stem>_<8 lowercase hex>`` envelope is
    reversible. Similar user ids, other namespaces and uppercase/short hashes
    remain literal. The layer count and bounded flag are shared with the
    TypeScript helper through one conformance fixture. The flag reports that
    another valid layer remained after the safety bound.
    """
    root = str(value)
    pattern = re.compile(rf"^{re.escape(prefix)}_(.+)_([0-9a-f]{{8}})$")
    layers = 0
    for _depth in range(_MAX_IMPORT_LINEAGE_DEPTH):
        match = pattern.fullmatch(root)
        if match is None:
            return root, layers, False
        root = match.group(1)
        layers += 1
    return root, layers, pattern.fullmatch(root) is not None


def _fresh(prefix: str, old: str, used: set[str]) -> str:
    root, _layers, _bounded = canonical_import_root(prefix, old) \
        if prefix in _IMPORT_ID_NAMESPACES else (old, 0, False)
    stem = re.sub(r"[^a-zA-Z0-9_-]+", "_", root).strip("_")[:35] or prefix
    while True:
        value = f"{prefix}_{stem}_{secrets.token_hex(4)}"
        if value not in used:
            used.add(value)
            return value


def _static_device_icon(hints: Any, marker_id: str) -> str | None:
    icon = hints.get(marker_id) if isinstance(hints, dict) else None
    return icon if isinstance(icon, str) and re.fullmatch(r"mdi:[a-z0-9-]{1,124}", icon) else None


def _orphan_marker(key: str, manifest: dict[str, Any] | None, space_id: str, used: set[str],
                   icon: str | None = None) -> dict[str, Any]:
    marker_id = _fresh("v_import", key, used)
    return {
        "id": marker_id,
        "binding": "virtual",
        "space": space_id,
        "name": (manifest or {}).get("label") or key,
        "icon": icon or (manifest or {}).get("icon") or "mdi:map-marker-outline",
        "display": "static_icon",
    }


def _empty_reference_report() -> dict[str, Any]:
    return {
        "remapped": {"incoming": {}, "target": {}},
        "collisions": {},
        "preservedUnresolved": {},
        "droppedIncomingLinks": {},
        "boundedLineages": 0,
        "examples": [],
    }


def _report_reference(
    report: dict[str, Any], bucket: str, category: str, owner: str, reference: str,
) -> None:
    section = report.setdefault(bucket, {})
    section[category] = int(section.get(category, 0)) + 1
    examples = report.setdefault("examples", [])
    if len(examples) < _REPORT_EXAMPLE_LIMIT:
        examples.append({
            "bucket": bucket, "category": category,
            "owner": str(owner)[:160], "reference": str(reference)[:160],
        })


def _report_remap(
    report: dict[str, Any], side: str, category: str, owner: str, reference: str,
) -> None:
    section = report.setdefault("remapped", {}).setdefault(side, {})
    section[category] = int(section.get(category, 0)) + 1
    examples = report.setdefault("examples", [])
    if len(examples) < _REPORT_EXAMPLE_LIMIT:
        examples.append({
            "bucket": f"remapped.{side}", "category": category,
            "owner": str(owner)[:160], "reference": str(reference)[:160],
        })


def _record_bounded_lineage(
    report: dict[str, Any], seen: set[tuple[str, str]], prefix: str, value: str,
) -> None:
    _root, _layers, bounded = canonical_import_root(prefix, value)
    if bounded:
        seen.add((prefix, value))
        report["boundedLineages"] = len(seen)


def _lineage_resolver(
    prefix: str,
    exact_map: dict[str, str],
    live_ids: set[str],
    report: dict[str, Any],
    bounded_seen: set[tuple[str, str]],
) -> Callable[[str], tuple[str | None, str]]:
    """Resolve only dead exact or uniquely provable cross-generation refs."""
    imported: dict[str, set[str]] = {}
    live: dict[str, set[str]] = {}
    for old, new in exact_map.items():
        root, _layers, bounded = canonical_import_root(prefix, old)
        imported.setdefault(root, set()).add(new)
        if bounded:
            _record_bounded_lineage(report, bounded_seen, prefix, old)
    for value in live_ids:
        root, _layers, bounded = canonical_import_root(prefix, value)
        live.setdefault(root, set()).add(value)
        if bounded:
            _record_bounded_lineage(report, bounded_seen, prefix, value)

    def resolve(reference: str) -> tuple[str | None, str]:
        if reference in live_ids:
            return None, "live"
        if reference in exact_map:
            return exact_map[reference], "exact"
        root, _layers, bounded = canonical_import_root(prefix, reference)
        if bounded:
            _record_bounded_lineage(report, bounded_seen, prefix, reference)
        candidates = imported.get(root, set())
        if not candidates:
            return None, "unrelated"
        if len(candidates) == 1 and not live.get(root):
            return next(iter(candidates)), "lineage"
        return None, "ambiguous"

    return resolve


def _repair_target_space_refs(
    current_config: dict[str, Any],
    current_layout: dict[str, Any],
    id_maps: dict[str, dict[str, str]],
    marker_link_map: dict[str, str],
    report: dict[str, Any],
    bounded_seen: set[tuple[str, str]],
) -> tuple[dict[str, Any], dict[str, Any], int]:
    """Repair target refs by exact map, then by one safe lineage candidate."""
    config = _json_copy(current_config)
    layout = _json_copy(current_layout)
    spaces = config.get("spaces") or []
    markers = config.get("markers") or []
    live_spaces = {str(item.get("id")) for item in spaces if item.get("id") is not None}
    live_rooms = {
        str(room.get("id")) for space in spaces for room in space.get("rooms") or []
        if room.get("id") is not None
    }
    live_partitions = {
        str(item.get("id")) for space in spaces for item in space.get("partitions") or []
        if item.get("id") is not None
    }
    live_markers = {
        str(marker.get("id")) for marker in markers if marker.get("id") is not None
    }
    resolve_space = _lineage_resolver(
        "space", id_maps.get("space", {}), live_spaces, report, bounded_seen,
    )
    resolve_room = _lineage_resolver(
        "room", id_maps.get("room", {}), live_rooms, report, bounded_seen,
    )
    resolve_partition = _lineage_resolver(
        "partition", id_maps.get("partition", {}), live_partitions, report, bounded_seen,
    )
    resolve_marker = _lineage_resolver(
        "marker", id_maps.get("marker", {}), live_markers, report, bounded_seen,
    )
    resolve_marker_link = _lineage_resolver(
        "marker", marker_link_map, live_markers, report, bounded_seen,
    )
    imported_space_ids = set(id_maps.get("space", {}).values())
    repaired = 0
    unresolved: set[tuple[str, str, str]] = set()

    def replace(
        owner: str, category: str, reference: Any,
        resolver: Callable[[str], tuple[str | None, str]],
    ) -> str | None:
        nonlocal repaired
        if not isinstance(reference, str) or not reference:
            return None
        mapped, reason = resolver(reference)
        if mapped is not None:
            repaired += 1
            _report_remap(report, "target", category, owner, reference)
            return mapped
        if reason == "ambiguous":
            preserve_once(owner, category, reference)
        return None

    def preserve_once(owner: str, category: str, reference: str) -> None:
        key = (owner, category, reference)
        if key in unresolved:
            return
        unresolved.add(key)
        _report_reference(
            report, "preservedUnresolved", category, owner, reference,
        )

    def preserve_related(
        owner: str, category: str, reference: Any,
        resolver: Callable[[str], tuple[str | None, str]],
    ) -> None:
        if not isinstance(reference, str) or not reference:
            return
        mapped, reason = resolver(reference)
        if mapped is not None or reason == "ambiguous":
            preserve_once(owner, category, reference)

    for space in spaces:
        space_id = str(space.get("id", "?"))
        for stair in space.get("stairs") or []:
            target = stair.get("target_space_id") if isinstance(stair, dict) else None
            mapped = replace(
                f"{space_id}:{stair.get('id', '?')}", "stair.target_space_id",
                target, resolve_space,
            )
            if mapped is not None:
                stair["target_space_id"] = mapped
        for room in space.get("rooms") or []:
            room_id = str(room.get("id", "?"))
            values = room.get("open_to")
            if isinstance(values, list):
                for value in values:
                    preserve_related(
                        f"{space_id}:{room_id}", "room.open_to", value, resolve_room,
                    )
        for opening in space.get("openings") or []:
            host = opening.get("host") if isinstance(opening, dict) else None
            if isinstance(host, dict) and host.get("kind") == "partition":
                # A partition host is space-local. An imported partition lives
                # in the new independent copy, so a pre-existing opening in a
                # different target space cannot be rebound to it safely.
                preserve_related(
                    f"{space_id}:{opening.get('id', '?')}", "opening.host",
                    host.get("id"), resolve_partition,
                )

    for marker in markers:
        marker_id = str(marker.get("id", "?"))
        mapped = replace(marker_id, "marker.space", marker.get("space"), resolve_space)
        if mapped is not None:
            marker["space"] = mapped
        may_rebind_room = marker.get("space") in imported_space_ids
        if may_rebind_room:
            mapped = replace(marker_id, "marker.room_id", marker.get("room_id"), resolve_room)
            if mapped is not None:
                marker["room_id"] = mapped
        else:
            preserve_related(
                marker_id, "marker.room_id", marker.get("room_id"), resolve_room,
            )
        vacuum = marker.get("vacuum")
        segment_map = vacuum.get("segment_map") if isinstance(vacuum, dict) else None
        if isinstance(segment_map, dict):
            for key, room_id in list(segment_map.items()):
                if may_rebind_room:
                    mapped = replace(
                        marker_id, "marker.vacuum.segment_map", room_id, resolve_room,
                    )
                    if mapped is not None:
                        segment_map[key] = mapped
                else:
                    preserve_related(
                        marker_id, "marker.vacuum.segment_map", room_id, resolve_room,
                    )
        routes = vacuum.get("map_routes") if isinstance(vacuum, dict) else None
        if isinstance(routes, list):
            for route in routes:
                if not isinstance(route, dict):
                    continue
                mapped = replace(
                    marker_id, "marker.vacuum.map_routes.space",
                    route.get("space"), resolve_space,
                )
                if mapped is not None:
                    route["space"] = mapped
        controls = marker.get("controls")
        if isinstance(controls, list):
            for index, ref in enumerate(controls):
                if not isinstance(ref, str) or not ref.startswith("marker:"):
                    continue
                old_target = ref[len("marker:"):]
                mapped = replace(
                    marker_id, "marker.controls", old_target, resolve_marker_link,
                )
                if mapped is not None:
                    controls[index] = "marker:" + mapped
                else:
                    # A duplicate may have been virtualised or otherwise lost
                    # light-source semantics. Such a marker remains a valid
                    # layout owner, but it is not a valid controls target.
                    preserve_related(
                        marker_id, "marker.controls", old_target, resolve_marker,
                    )
        badge = marker.get("value_badge")
        source = badge.get("source") if isinstance(badge, dict) else None
        if isinstance(source, dict) and source.get("kind") == "derived_marker_state":
            ref = source.get("ref")
            badge_target = ref[len("marker:"):] \
                if isinstance(ref, str) and ref.startswith("marker:") else None
            mapped = replace(
                marker_id, "marker.value_badge", badge_target, resolve_marker_link,
            )
            if mapped is not None:
                source["ref"] = "marker:" + mapped
            else:
                preserve_related(
                    marker_id, "marker.value_badge", badge_target, resolve_marker,
                )
        source = marker.get("value_source")
        if isinstance(source, dict) and source.get("kind") == "derived_marker_state":
            ref = source.get("ref")
            source_target = ref[len("marker:"):] \
                if isinstance(ref, str) and ref.startswith("marker:") else None
            mapped = replace(
                marker_id, "marker.value_source", source_target, resolve_marker_link,
            )
            if mapped is not None:
                source["ref"] = "marker:" + mapped
            else:
                preserve_related(
                    marker_id, "marker.value_source", source_target, resolve_marker,
                )
        radar = marker.get("radar")
        if isinstance(radar, dict):
            if may_rebind_room:
                mapped = replace(
                    marker_id, "marker.radar.room_id", radar.get("room_id"), resolve_room,
                )
                if mapped is not None:
                    radar["room_id"] = mapped
                allowed = radar.get("allowed_room_ids")
                if isinstance(allowed, list):
                    remapped_allowed: list[Any] = []
                    for room_id in allowed:
                        mapped = replace(
                            marker_id, "marker.radar.allowed_room_ids", room_id, resolve_room,
                        )
                        remapped_allowed.append(mapped if mapped is not None else room_id)
                    radar["allowed_room_ids"] = remapped_allowed
            else:
                preserve_related(
                    marker_id, "marker.radar.room_id", radar.get("room_id"), resolve_room,
                )
                for room_id in radar.get("allowed_room_ids") or []:
                    preserve_related(
                        marker_id, "marker.radar.allowed_room_ids", room_id, resolve_room,
                    )

    # Destination wins collisions. Rekey only proven dead plan-owned keys;
    # opaque HA owners remain literal.
    for key in list(layout):
        position = layout[key]
        if isinstance(position, dict):
            mapped_space = replace(key, "layout.space", position.get("s"), resolve_space)
            if mapped_space is not None:
                from .contact_basis import remap_contact_basis
                position = remap_contact_basis(position, mapped_space)
                layout[key] = position
        new_key: str | None = None
        category = ""
        if key.startswith("rl_"):
            if isinstance(position, dict) and position.get("s") in imported_space_ids:
                mapped_room = replace(key, "layout.room_label", key[3:], resolve_room)
                if mapped_room is not None:
                    new_key, category = "rl_" + mapped_room, "layout.room_label"
            else:
                preserve_related(key, "layout.room_label", key[3:], resolve_room)
        elif key not in live_markers:
            mapped_marker = replace(key, "layout.marker", key, resolve_marker)
            if mapped_marker is not None:
                new_key, category = mapped_marker, "layout.marker"
        if new_key is None or new_key == key:
            continue
        if new_key in layout:
            _report_reference(report, "collisions", category, key, new_key)
        else:
            layout[new_key] = position
        del layout[key]
    return config, layout, repaired


def build_space_merge(
    document: dict[str, Any],
    current_config: dict[str, Any],
    current_layout: dict[str, Any],
    duplicate_policy: str,
    *,
    same_source: bool = False,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Create the exact independent space copy used by preview and apply."""
    if duplicate_policy not in ("skip", "virtual"):
        raise ImportFailure("invalid_format", "Unknown duplicate policy")
    incoming = materialize_plan_finish_appearance(_json_copy(document["payload"]["config"]))
    spaces = incoming.get("spaces") or []
    if len(spaces) != 1:
        raise ImportFailure("invalid_config", "A space export must contain exactly one space")
    space = spaces[0]
    _materialize_space_background(space, "static")
    reference_report = _empty_reference_report()
    bounded_seen: set[tuple[str, str]] = set()
    target_config = _json_copy(current_config)
    target_layout = _json_copy(current_layout)
    used = {
        str(value)
        for sp in current_config.get("spaces") or []
        for collection in (
            (sp,), sp.get("rooms") or [],
            sp.get("partitions") or [], sp.get("wall_segments") or [],
            sp.get("wall_columns") or [],
            sp.get("openings") or [], sp.get("decor") or [], sp.get("stairs") or [],
            sp.get("roof_windows") or [],
        )
        for item in collection
        if isinstance(item, dict)
        for value in [item.get("id")]
        if value is not None
    } | {
        str(m.get("id")) for m in current_config.get("markers") or []
        if m.get("id") is not None
    } | {
        str(value)
        for incoming_space in spaces
        for collection in (
            (incoming_space,), incoming_space.get("rooms") or [],
            incoming_space.get("partitions") or [], incoming_space.get("wall_segments") or [],
            incoming_space.get("wall_columns") or [],
            incoming_space.get("openings") or [], incoming_space.get("decor") or [], incoming_space.get("stairs") or [],
            incoming_space.get("roof_windows") or [],
        )
        for item in collection
        if isinstance(item, dict)
        for value in [item.get("id")]
        if value is not None
    } | {
        str(m.get("id")) for m in incoming.get("markers") or []
        if m.get("id") is not None
    }
    used.update(window["room_id"] for window in space.get("roof_windows") or [])
    old_space_id = str(space.get("id"))
    _record_bounded_lineage(
        reference_report, bounded_seen, "space", old_space_id,
    )
    new_space_id = _fresh("space", old_space_id, used)
    id_map: dict[str, str] = {old_space_id: new_space_id}
    id_maps: dict[str, dict[str, str]] = {
        prefix: {} for prefix in _IMPORT_ID_NAMESPACES
    }
    id_maps["space"][old_space_id] = new_space_id
    for collection, prefix in (
        ("rooms", "room"), ("partitions", "partition"),
        ("wall_segments", "wall"),
        ("wall_columns", "column"), ("openings", "opening"), ("decor", "decor"),
        ("stairs", "stair"), ("roof_windows", "skylight"),
    ):
        for item in space.get(collection) or []:
            if isinstance(item, dict) and item.get("id") is not None:
                old = str(item["id"])
                _record_bounded_lineage(
                    reference_report, bounded_seen, prefix, old,
                )
                id_map[old] = _fresh(prefix, old, used)
                id_maps[prefix][old] = id_map[old]
                item["id"] = id_map[old]
    if "decor" in space:
        space["decor"] = remap_workstation_items(space["decor"], id_maps["decor"])
    old_room_ids = id_maps["room"]
    occupied_areas = {
        room["area"]
        for existing_space in current_config.get("spaces") or []
        for room in existing_space.get("rooms") or []
        if room.get("area")
    }
    for roof_window in space.get("roof_windows") or []:
        owner = roof_window["room_id"]
        if owner in old_room_ids:
            roof_window["room_id"] = old_room_ids[owner]
        else:
            _report_reference(reference_report, "preservedUnresolved", "roof_window.room_id", roof_window["id"], owner)
    for room in space.get("rooms") or []:
        # A room area also routes HA devices to its floor. Keep the existing
        # floor's ownership when importing an independent copy.
        if room.get("area") in occupied_areas:
            room.pop("area", None)
        if room.get("open_to"):
            remapped_open_to = []
            for value in room["open_to"]:
                old_value = str(value)
                mapped_value = old_room_ids.get(old_value, old_value)
                remapped_open_to.append(mapped_value)
                if mapped_value != old_value:
                    _report_remap(
                        reference_report, "incoming", "room.open_to",
                        str(room.get("id", "?")), old_value,
                    )
            room["open_to"] = remapped_open_to
        if room.get("wall_ids"):
            room["wall_ids"] = [
                id_maps["wall"].get(str(value), str(value))
                for value in room["wall_ids"]
            ]
    # Opening ownership is part of the same space-local id graph. Remap the
    # nested reference together with the partition itself; otherwise the
    # invariant validator correctly rejects a copied space whose host.id still
    # names the source partition.
    for opening in space.get("openings") or []:
        host = opening.get("host") if isinstance(opening, dict) else None
        if isinstance(host, dict) and host.get("kind") in ("partition", "wall"):
            old_host_id = str(host.get("id"))
            host_map = id_maps[host["kind"]]
            if old_host_id in host_map:
                host["id"] = host_map[old_host_id]
                _report_remap(
                    reference_report, "incoming", "opening.host",
                    str(opening.get("id", "?")), old_host_id,
                )
    if "plan_graph" in space:
        graph = space["plan_graph"]
        node_map = {node["id"]: _fresh("node", node["id"], used) for node in graph["nodes"]}
        for node in graph["nodes"]:
            node["id"] = node_map[node["id"]]
        for edge in graph["edges"]:
            edge["id"] = id_maps[edge["kind"]][edge["id"]]
            edge["from"], edge["to"] = node_map[edge["from"]], node_map[edge["to"]]
        for room in graph["rooms"]:
            room["room"] = id_maps["room"][room["room"]]
            for ref in room["edges"]:
                ref["id"] = id_maps[ref["kind"]][ref["id"]]
        for dependency in graph["dependencies"]:
            dependency["node"] = node_map[dependency["node"]]
            for ref in dependency["refs"]:
                ref["from"], ref["to"] = node_map[ref["from"]], node_map[ref["to"]]
        graph["nodes"].sort(key=lambda n: n["id"])
        graph["edges"].sort(key=lambda e: (e["kind"], e["id"]))
        graph["rooms"].sort(key=lambda r: r["room"])
        graph["dependencies"].sort(key=lambda d: d["node"])
        from .plan_graph import project_graph_space
        space.update(project_graph_space(space, graph)["space"])
    # A one-space export cannot carry a trustworthy external floor target.
    # Self-links are invalid too because the imported source gets a new id.
    for stair in space.get("stairs") or []:
        target = stair.get("target_space_id") if isinstance(stair, dict) else None
        if target is not None:
            stair["target_space_id"] = None
            _report_remap(
                reference_report, "incoming", "stair.target_space_id",
                str(stair.get("id", "?")), str(target),
            )
    space["id"] = new_space_id
    space["title"] = _unique_title(
        str(space.get("title") or old_space_id), current_config.get("spaces") or []
    )

    incoming_layout = document["payload"].get("layout") or {}
    static_icons = document.get("static_device_icons")
    manifest = {
        str(item.get("layout_id", item.get("key"))): item
        for item in document.get("placement_manifest") or []
        if isinstance(item, dict)
    }
    incoming_bindings = _binding_inventory(incoming, incoming_layout, manifest)
    current_bindings = _binding_inventory(target_config, target_layout)
    duplicate = incoming_bindings & current_bindings
    marker_map: dict[str, str] = {}
    output_markers: list[dict[str, Any]] = []
    skipped: set[str] = set()
    virtualized_targets: set[str] = set()
    virtualized = 0
    dropped_marker_links = _transfer_dropped_marker_links(document)
    for marker in incoming.get("markers") or []:
        old_id = str(marker.get("id"))
        _record_bounded_lineage(
            reference_report, bounded_seen, "marker", old_id,
        )
        binding = _binding_key(marker)
        if binding in duplicate and duplicate_policy == "skip":
            skipped.add(old_id)
            continue
        new_id = _fresh("marker", old_id, used)
        marker_map[old_id] = new_id
        id_maps["marker"][old_id] = new_id
        marker["id"] = new_id
        marker["space"] = new_space_id
        _report_remap(
            reference_report, "incoming", "marker.space", new_id, old_space_id,
        )
        if marker.get("room_id") is not None:
            old_room_id = str(marker["room_id"])
            marker["room_id"] = old_room_ids.get(old_room_id, marker["room_id"])
            if marker["room_id"] != old_room_id:
                _report_remap(
                    reference_report, "incoming", "marker.room_id", new_id, old_room_id,
                )
        radar = marker.get("radar")
        if isinstance(radar, dict):
            radar_room = radar.get("room_id")
            if radar_room is not None:
                old_radar_room = str(radar_room)
                radar["room_id"] = old_room_ids.get(old_radar_room, radar_room)
                if radar["room_id"] != old_radar_room:
                    _report_remap(
                        reference_report, "incoming", "marker.radar.room_id",
                        new_id, old_radar_room,
                    )
            allowed_rooms = radar.get("allowed_room_ids")
            if isinstance(allowed_rooms, list):
                radar["allowed_room_ids"] = [
                    old_room_ids.get(str(room_id), room_id) for room_id in allowed_rooms
                ]
        vacuum = marker.get("vacuum")
        if isinstance(vacuum, dict) and isinstance(vacuum.get("segment_map"), dict):
            remapped_segments = {}
            for key, value in vacuum["segment_map"].items():
                old_room_id = str(value)
                remapped_segments[key] = old_room_ids.get(old_room_id, value)
                if remapped_segments[key] != old_room_id:
                    _report_remap(
                        reference_report, "incoming", "marker.vacuum.segment_map",
                        new_id, old_room_id,
                    )
            vacuum["segment_map"] = remapped_segments
        # A single-space export can retain only routes owned by that space.
        # The copy itself gets a fresh id, so the retained route must follow
        # it just like marker.space does; otherwise foreign imports fail the
        # referential validator and same-instance imports silently target the
        # source floor (#611).
        if isinstance(vacuum, dict) and isinstance(vacuum.get("map_routes"), list):
            for route in vacuum["map_routes"]:
                if not isinstance(route, dict) \
                        or str(route.get("space")) != old_space_id:
                    continue
                route["space"] = new_space_id
                _report_remap(
                    reference_report, "incoming", "marker.vacuum.map_routes.space",
                    new_id, old_space_id,
                )
        if binding in duplicate and duplicate_policy == "virtual":
            virtualized += 1
            virtualized_targets.add(old_id)
            dropped_marker_links += sum(
                1 for ref in marker.get("controls") or []
                if isinstance(ref, str) and ref.startswith("marker:")
            )
            badge = marker.get("value_badge")
            source = badge.get("source") if isinstance(badge, dict) else None
            if isinstance(source, dict) and source.get("kind") == "derived_marker_state":
                dropped_marker_links += 1
            value_source = marker.get("value_source")
            if isinstance(value_source, dict) \
                    and value_source.get("kind") == "derived_marker_state":
                dropped_marker_links += 1
            if isinstance(marker.get("radar"), dict):
                _report_reference(
                    reference_report, "droppedIncomingLinks", "marker.radar",
                    new_id, old_id,
                )
            marker["binding"] = "virtual"
            marker["display"] = "static_icon"
            if not marker.get("icon") and (icon := _static_device_icon(static_icons, old_id)):
                marker["icon"] = icon
            for field in (
                "area", "controls", "tap_action", "tap_target", "tap_confirm",
                "vacuum", "is_light", "use_climate_temp", "glow_color",
                "glow_radius_cm", "light_entity", "toggle_entity", "more_info_entity", "hidden", "removed",
                "value_badge", "value_source",
                "radar",
            ):
                marker.pop(field, None)
        output_markers.append(marker)

    # Marker links share the marker id namespace and therefore follow the same
    # remap as layout ownership. Targets skipped/virtualised by duplicate
    # policy are dropped explicitly; raw marker:* values must never leak into
    # the imported independent copy.
    for marker in output_markers:
        controls = marker.get("controls")
        if isinstance(controls, list):
            remapped = []
            for ref in controls:
                if not isinstance(ref, str) or not ref.startswith("marker:"):
                    remapped.append(ref)
                    continue
                old_target = ref[len("marker:"):]
                target = None if old_target in virtualized_targets else marker_map.get(old_target)
                if not target:
                    dropped_marker_links += 1
                    continue
                remapped.append("marker:" + target)
                _report_remap(
                    reference_report, "incoming", "marker.controls",
                    str(marker.get("id", "?")), old_target,
                )
            marker["controls"] = remapped or None
        badge = marker.get("value_badge")
        source = badge.get("source") if isinstance(badge, dict) else None
        if isinstance(badge, dict) and isinstance(source, dict) and source.get("kind") == "derived_marker_state":
            ref = source.get("ref")
            old_target = ref[len("marker:"):] if isinstance(ref, str) and ref.startswith("marker:") else ""
            target = None if old_target in virtualized_targets else marker_map.get(old_target)
            if target:
                source["ref"] = "marker:" + target
                _report_remap(
                    reference_report, "incoming", "marker.value_badge",
                    str(marker.get("id", "?")), old_target,
                )
            else:
                badge["enabled"] = False
                badge["source"] = None
                dropped_marker_links += 1
        source = marker.get("value_source")
        if isinstance(source, dict) and source.get("kind") == "derived_marker_state":
            ref = source.get("ref")
            old_target = ref[len("marker:"):] \
                if isinstance(ref, str) and ref.startswith("marker:") else ""
            target = None if old_target in virtualized_targets else marker_map.get(old_target)
            if target:
                source["ref"] = "marker:" + target
                _report_remap(
                    reference_report, "incoming", "marker.value_source",
                    str(marker.get("id", "?")), old_target,
                )
            else:
                marker.pop("value_source", None)
                dropped_marker_links += 1

    # #780: an LED strip follows its marker through the same id remap; a
    # marker that was skipped or virtualised by the duplicate policy is not
    # transferred, so the strip arrives unbound (geometry kept, no device).
    unbound_led_strips = unbind_strips(space, remap={
        old_id: new_id for old_id, new_id in marker_map.items()
        if old_id not in virtualized_targets
    })
    unlink_light_models(space, {
        old_id: new_id for old_id, new_id in marker_map.items()
        if old_id not in virtualized_targets
    })

    output_markers_by_id = {
        str(marker.get("id")): marker for marker in output_markers
        if marker.get("id") is not None
    }
    marker_link_map = {
        old_id: new_id for old_id, new_id in marker_map.items()
        if (target := output_markers_by_id.get(new_id)) is not None
        and target.get("removed") is not True
        and target.get("is_light") is True
    }
    target_config, target_layout, repaired_target_refs = _repair_target_space_refs(
        current_config, current_layout, id_maps, marker_link_map,
        reference_report, bounded_seen,
    )

    output_layout: dict[str, Any] = {}
    for key, pos in (document["payload"].get("layout") or {}).items():
        if key in skipped:
            continue
        new_key = marker_map.get(key)
        if new_key is None and key.startswith("rl_"):
            room_id = old_room_ids.get(key[3:])
            new_key = "rl_" + room_id if room_id else None
        layout_binding = _layout_binding(
            key, {str(marker.get("id")) for marker in incoming.get("markers") or []}, manifest
        )
        if new_key is None and layout_binding in duplicate and duplicate_policy == "skip":
            skipped.add(key)
            continue
        if new_key is None and same_source and layout_binding and layout_binding not in duplicate:
            # Same-instance layout-only owners remain discoverable.  Foreign
            # instances cannot safely claim that their opaque HA ids identify
            # the same target object and are materialised as virtual orphans.
            new_key = key
        if new_key is None:
            orphan = _orphan_marker(key, manifest.get(key), new_space_id, used, _static_device_icon(static_icons, key))
            output_markers.append(orphan)
            new_key = orphan["id"]
            if layout_binding in duplicate and duplicate_policy == "virtual":
                virtualized += 1
        if new_key != key:
            _report_remap(
                reference_report, "incoming", "layout.owner", new_key, key,
            )
        old_layout_space = str(pos.get("s", "")) if isinstance(pos, dict) else ""
        if old_layout_space != new_space_id:
            _report_remap(
                reference_report, "incoming", "layout.space", new_key,
                old_layout_space,
            )
        from .contact_basis import remap_contact_basis
        output_layout[new_key] = remap_contact_basis(pos, new_space_id)

    merged_config = target_config
    merged_config.setdefault("spaces", []).append(space)
    merged_config.setdefault("markers", []).extend(output_markers)
    merged_layout = {**target_layout, **output_layout}
    if len(merged_config.get("spaces") or []) > MAX_SPACES \
            or len(merged_config.get("markers") or []) > MAX_MARKERS \
            or len(merged_layout) > MAX_LAYOUT:
        raise ImportFailure("capacity_exceeded", "Merged plan exceeds an item limit")
    def source_failure(code: str, err: Exception) -> ImportFailure:
        failure = ImportFailure(code, str(err))
        diagnostic = geometry_diagnostic(err)
        if diagnostic:
            original = document["payload"]["config"]["spaces"][0]
            failure.geometry_object = diagnostic.source_ids(new_space_id, original, id_maps)
        return failure

    try:
        merged_config = _appearance_config(merged_config)
    except vol.Invalid as err:
        raise source_failure("invalid_config", err) from err
    try:
        recovery = prepare_portable_markers(
            merged_config, current_config,
            marker_ids={str(marker.get("id")) for marker in output_markers},
        )
        validate_opening_passages(merged_config, current_config)
        validate_partition_opening_hosts(merged_config, current_config)
    except (
        MarkerControlError, OpeningPassageError, PartitionOpeningHostError,
        PartitionOpeningJambMarginError,
    ) as err:
        raise source_failure(err.code, err) from err
    except vol.Invalid as err:
        raise source_failure("invalid_config", err) from err
    try:
        merged_layout = LAYOUT_SCHEMA(merged_layout)
    except vol.Invalid as err:
        raise ImportFailure("invalid_layout", str(err)) from err
    if len(json.dumps(
        merged_config, ensure_ascii=False, separators=(",", ":"), allow_nan=False
    ).encode("utf-8")) > MAX_CONFIG_BYTES:
        raise ImportFailure("capacity_exceeded", "Merged configuration exceeds the store limit")
    if dropped_marker_links:
        reference_report["droppedIncomingLinks"]["marker.links"] = dropped_marker_links
    dropped_marker_links += recovery["counts"].get("controls", 0) + recovery["counts"].get("value", 0)
    return merged_config, merged_layout, {
        "space_id": new_space_id,
        "space_title": space["title"],
        "duplicates": len(duplicate),
        "skipped": len(skipped),
        "virtualized": virtualized,
        "orphan_markers": len(output_markers) - len(marker_map),
        "dropped_marker_links": dropped_marker_links,
        "unbound_led_strips": unbound_led_strips,
        "repaired_target_refs": repaired_target_refs,
        "preserved_unresolved_refs": sum(
            int(value) for value in reference_report["preservedUnresolved"].values()
        ),
        "reference_report": reference_report,
        "recovery": recovery,
    }


def _content_state(document: dict[str, Any], same_source: bool, config_root: Path | None,
                   portable_content: frozenset[tuple[str, ...]] = frozenset(), *,
                   content_index: ContentIndex | None = None) -> tuple[list[dict[str, Any]], bool]:
    """Validate the manifest against payload refs and resolve local policy.

    The manifest is descriptive, never authoritative: otherwise a crafted file
    could omit an internal ref or label it external and bypass the mandatory
    detach decision.  Every row must correspond exactly to a normalized config
    reference and its storage class is derived again on the target instance.
    """
    if content_index is None:
        if config_root is None:
            raise ImportFailure("not_ready", "Content inventory is unavailable")
        content_index = FilesystemContentIndex(config_root)
    expected = content_manifest(document["payload"]["config"], content_index=content_index)
    supplied = document.get("content_manifest")
    if not isinstance(supplied, list):
        raise ImportFailure("invalid_content", "Missing content manifest")

    def identity(item: dict[str, Any]) -> tuple[str, str, str, str, str]:
        return (
            str(item.get("kind", "")), str(item.get("owner", "")),
            str(item.get("owner_id", "")), str(item.get("field", "")),
            str(item.get("url", "")),
        )

    supplied_by_id: dict[tuple[str, str, str, str, str], dict[str, Any]] = {}
    for item in supplied:
        if not isinstance(item, dict) or not isinstance(item.get("url"), str):
            raise ImportFailure("invalid_content", "Invalid content manifest")
        key = identity(item)
        if key in supplied_by_id:
            raise ImportFailure("invalid_content", "Duplicate content manifest row")
        supplied_by_id[key] = item
    expected_ids = {identity(item) for item in expected}
    if set(supplied_by_id) != expected_ids:
        raise ImportFailure("invalid_content", "Content manifest does not match payload references")

    rows: list[dict[str, Any]] = []
    confirmation = False
    for item in expected:
        row = dict(item)
        declared = supplied_by_id[identity(item)]
        declared_exists = declared.get("exists_at_export")
        row["exists_at_export"] = declared_exists
        kind = item.get("kind")
        if kind in {"decor_asset", "model3d_asset"}:
            aid = str(item.get("asset_id") or item.get("url") or "")
            declared_mime = declared.get("mime")
            valid_mime = (
                isinstance(declared_mime, str)
                and declared_mime in ({"model/gltf-binary"} if kind == "model3d_asset" else _DECOR_ASSET_MIME_TYPES)
            )
            missing_mime = declared_exists is False and declared_mime is None
            if (declared.get("asset_id") != aid or declared.get("hash") != aid
                    or type(declared_exists) is not bool
                    or not (valid_mime or missing_mime)):
                raise ImportFailure("invalid_content", "Invalid decor asset manifest row")
            # Preserve the source description for preview/digest purposes. It
            # never selects or serves target bytes; the exact local hash below
            # remains authoritative for availability.
            row["mime"] = declared_mime
            exists = content_index.lookup(ContentRef(kind, aid)).exists
            row["exists_on_target"] = exists
            included = identity(item) in portable_content
            row["state"] = "available" if exists or included else "missing_preserved"
            confirmation = confirmation or not (exists or included)
            rows.append(row)
            continue
        internal = internal_reference(item["url"])
        if _looks_internal(item["url"]) and internal is None:
            raise ImportFailure("invalid_content", "Non-canonical internal content URL")
        if internal is not None:
            exists = content_index.lookup(internal).exists
            row["exists_on_target"] = exists
            state = "available" if (same_source and exists) or identity(item) in portable_content else "detach_required"
            confirmation = confirmation or state == "detach_required"
        else:
            state = "external"
        row["state"] = state
        rows.append(row)
    return rows, confirmation


def _detach_missing(config: dict[str, Any], content: list[dict[str, Any]]) -> None:
    spaces = {str(sp.get("id")): sp for sp in config.get("spaces") or []}
    markers = {str(m.get("id")): m for m in config.get("markers") or []}
    for item in content:
        if item.get("state") != "detach_required":
            continue
        if item.get("owner") == "space":
            owner = spaces.get(str(item.get("owner_id")))
            if owner:
                owner["plan_url"] = None
        elif item.get("owner") == "marker":
            owner = markers.get(str(item.get("owner_id")))
            if owner:
                url = item.get("url")
                owner["pdfs"] = [pdf for pdf in owner.get("pdfs") or [] if pdf.get("url") != url]


def _binding_preview(
    config: dict[str, Any],
    layout: dict[str, Any],
    document: dict[str, Any],
    registry: dict[str, set[str]] | None,
) -> dict[str, int]:
    manifest = {
        str(item.get("layout_id", item.get("key"))): item
        for item in document.get("placement_manifest") or []
        if isinstance(item, dict)
    }
    bindings = _binding_inventory(config, layout, manifest)
    result = {
        "device": sum(value.startswith("device:") for value in bindings),
        "entity": sum(value.startswith("entity:") for value in bindings),
        "virtual": sum(
            marker.get("binding") == "virtual" for marker in config.get("markers") or []
        ),
        "active": 0,
        "disabled": 0,
        "missing": 0,
    }
    if registry is None:
        return result
    for binding in bindings:
        prefix, _, target = binding.partition(":")
        if target in registry.get(f"disabled_{prefix}", set()):
            result["disabled"] += 1
        elif target in registry.get(f"active_{prefix}", set()):
            result["active"] += 1
        else:
            result["missing"] += 1
    return result


def _missing_areas(
    config: dict[str, Any], registry: dict[str, set[str]] | None,
) -> list[str]:
    if registry is None:
        return []
    available = registry.get("areas", set())
    incoming = {
        str(room.get("area"))
        for space in config.get("spaces") or []
        for room in space.get("rooms") or []
        if room.get("area")
    }
    return sorted(incoming - available)


def _materialize_import_candidate(
    document: dict[str, Any],
    current_config: dict[str, Any],
    current_layout: dict[str, Any],
    *,
    duplicate_policy: str,
    same_source: bool,
    content: list[dict[str, Any]],
    confirmation_required: bool,
    migrate_coordinates: bool = False,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Build once the normalized config/layout that the preview may apply."""
    prepared = _json_copy(document)
    imported_config = prepared["payload"]["config"]
    if confirmation_required:
        _detach_missing(imported_config, content)
    incoming_model = int(prepared.get("model_version", 0) or 0)
    migration: dict[str, int] = {}
    try:
        # Recheck detached candidates from preview leases created before the upgrade.
        imported_config["model_version"] = incoming_model
        require_supported_plan_format(imported_config, prepared["payload"]["layout"])
        imported_config, _ = commit_wall_segment_model(
            imported_config, migration_report=migration,
        )
        # Never scale the receiving installation. Graph construction needs
        # the historical units, while ID remapping needs the converted graph.
        if migrate_coordinates:
            from .pair_admission import admit_pair

            try:
                imported_config, prepared["payload"]["layout"] = admit_pair(
                    imported_config, prepared["payload"]["layout"],
                )
            except ValueError as err:
                raise ImportFailure("invalid_config", "Cannot convert the imported plan to centimetres") from err
        from .lighting_settings import materialize_plan_lighting

        # ZIP paths and source blobs have already been verified and staged.
        # The new cut and edge snapshot may add references to the same images.
        imported_config = materialize_plan_finish_appearance(materialize_plan_lighting(imported_config))
        prepared["payload"]["config"] = imported_config
    except (ObsoletePlanFormat, WallSegmentMigrationError, GraphError) as err:
        raise ImportFailure(err.code, str(err)) from err
    if prepared["kind"] == "space":
        try:
            current_config, _ = commit_wall_segment_model(current_config)
        except (ObsoletePlanFormat, WallSegmentMigrationError, GraphError) as err:
            failure = ImportFailure(err.code, str(err))
            failure.geometry_object = None  # The receiving plan is not the uploaded source.
            raise failure from err
    repairs = _opening_repair_details(prepared, imported_config, incoming_model)
    if prepared["kind"] == "space":
        config, layout, details = build_space_merge(
            prepared, current_config, current_layout, duplicate_policy,
            same_source=same_source,
        )
    else:
        config = imported_config
        _materialize_global_background(config)
        layout = _json_copy(prepared["payload"]["layout"])
        if not same_source:
            settings = config.get("settings") or {}
            settings.pop("known_devices", None)
            settings.pop("new_device_ids", None)
            settings.pop("marker_area_snapshot", None)
        details = {
            "dropped_marker_links": _transfer_dropped_marker_links(prepared),
        }
    # #780: strips unbound by the document itself (counted while parsing)
    # plus those the transfer unbound (space merge) or the schema step will.
    transfer = prepared.get("transfer") if isinstance(prepared.get("transfer"), dict) else {}
    details["unbound_led_strips"] = (
        int(details.get("unbound_led_strips", 0))
        + int(transfer.get("unbound_led_strips", 0) or 0)
        + led_strip_link_report(config)["unbound"]
    )
    try:
        config = _appearance_config(config)
    except vol.Invalid as err:
        raise ImportFailure("invalid_config", str(err)) from err
    if prepared["kind"] == "full":
        try:
            recovery = prepare_portable_markers(config, validate_all=True)
        except (DuplicateMarkerIdError, MarkerControlError) as err:
            raise ImportFailure(err.code, str(err)) from err
        except vol.Invalid as err:
            raise ImportFailure("invalid_config", str(err)) from err
        details["recovery"] = recovery
        details["dropped_marker_links"] += (
            recovery["counts"].get("controls", 0) + recovery["counts"].get("value", 0)
        )
    try:
        validate_active_marker_ids(
            config,
            current_config if prepared["kind"] == "space" else None,
            validate_all=prepared["kind"] == "full",
        )
    except DuplicateMarkerIdError as err:
        raise ImportFailure(err.code, str(err)) from err
    try:
        layout = LAYOUT_SCHEMA(layout)
    except vol.Invalid as err:
        raise ImportFailure("invalid_layout", str(err)) from err
    details = _json_copy(details)
    details["migration"] = migration
    details["opening_repairs"] = repairs
    details["workstation_repairs"] = merge_workstation_reports(
        (prepared.get("transfer") or {}).get("workstation_repairs"))
    details["counts"] = _counts(config, layout)
    return config, layout, details


def _document_opening_repairs(document: dict[str, Any]) -> dict[str, Any]:
    transfer = document.get("transfer")
    return merge_repair_reports(transfer.get("opening_repairs") if isinstance(transfer, dict) else None)


def _openings_need_confirmation(document: dict[str, Any]) -> bool:
    """#1033: an opening taken off its wall is a change the person confirms."""
    return _document_opening_repairs(document)["detached"] > 0


def _opening_repair_details(
    document: dict[str, Any], migrated: dict[str, Any], incoming_model: int,
) -> dict[str, Any]:
    """The preview report: the parse-time repairs plus, for a model older than
    the wall-segment model, what the initial migration left unhosted."""
    repairs = _document_opening_repairs(document)
    repairs["legacy_detached"] = 0
    if incoming_model < 8:
        for space in migrated.get("spaces") or []:
            for opening in space.get("openings") or []:
                if opening.get("host") is not None:
                    continue
                repairs["legacy_detached"] += 1
                if len(repairs["examples"]) < MAX_REPAIR_EXAMPLES:
                    repairs["examples"].append({
                        "space_id": str(space.get("id", ""))[:64],
                        "space_title": str(space.get("title") or space.get("id") or "")[:160],
                        "opening_id": str(opening.get("id", ""))[:64],
                        "type": str(opening.get("type", ""))[:16],
                        "result": "detached",
                    })
    return repairs


def _candidate_digest(candidate: dict[str, Any]) -> str:
    """Bind a token to both its source and the exact normalized target pair."""
    return _document_digest({
        "document": candidate.get("document"),
        "duplicate_policy": candidate.get("duplicate_policy"),
        "config_rev": candidate.get("config_rev"),
        "layout_rev": candidate.get("layout_rev"),
        "content": candidate.get("content"),
        "confirmation_required": candidate.get("confirmation_required"),
        "same_source": candidate.get("same_source"),
        "target_config": candidate.get("target_config"),
        "target_layout": candidate.get("target_layout"),
        "details": candidate.get("details"),
        "portable_content": candidate.get("portable_content"),
        "archive": candidate.get("archive"),
    })


def _agent_floor_preview(document: dict) -> dict:
    if document.get("_agent_floor") is not True:
        return {}
    space = document["payload"]["config"]["spaces"][0]
    return {"agent_floor": {field: space[field] for field in (
        "title", "view_box", "rooms", "wall_segments", "openings",
    ) if field in space}}


def prepare_preview(
    runtime: PortableIdentity,
    raw: bytes,
    *,
    owner_id: str,
    duplicate_policy: str,
    current_config_data: dict[str, Any],
    current_layout_data: dict[str, Any],
    config_root: Path | None = None,
    registry_snapshot: dict[str, set[str]] | None = None,
    portable_content: frozenset[tuple[str, ...]] = frozenset(),
    opening_repairs: dict[str, Any] | None = None,
    workstation_repairs: dict[str, Any] | None = None,
    content_index: ContentIndex | None = None,
    parsed_document: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Prepare a candidate without mutating host leases; parsed input is trusted internal output."""
    document = parsed_document if parsed_document is not None else parse_document(
        raw, opening_repairs=opening_repairs, workstation_repairs=workstation_repairs)
    same_source = document.get("source_fingerprint") == source_fingerprint(runtime.instance_id)
    incoming_config = document["payload"]["config"]
    incoming_layout = document["payload"]["layout"]
    current_config = current_config_data.get("config") or {"spaces": [], "markers": [], "settings": {}}
    current_layout = current_layout_data.get("layout") or {}
    details: dict[str, Any] = {}
    try:
        # Every imported opening is new to this installation. A forged full or
        # one-space file must not use the broken-read exception reserved for an
        # already stored legacy passage.
        validate_opening_passages(incoming_config, validate_all=True)
    except OpeningPassageError as err:
        raise ImportFailure(err.code, str(err)) from err
    content, content_confirmation = _content_state(
        document, same_source, config_root, portable_content, content_index=content_index,
    )
    openings_confirmation = _openings_need_confirmation(document)
    confirmation = content_confirmation or openings_confirmation
    target_config, target_layout, details = _materialize_import_candidate(
        document, current_config, current_layout,
        migrate_coordinates=True,
        duplicate_policy=duplicate_policy,
        same_source=same_source,
        content=content,
        confirmation_required=confirmation,
    )
    token = secrets.token_urlsafe(32)
    now = time.time()
    expires = now + IMPORT_PREVIEW_TTL_S
    candidate = {
        "owner_id": owner_id,
        "created": now,
        "expires": expires,
        "document": document,
        "duplicate_policy": duplicate_policy,
        "config_rev": int(current_config_data.get("rev", 0)),
        "layout_rev": int(current_layout_data.get("rev", 0)),
        "content": content,
        "confirmation_required": confirmation,
        "same_source": same_source,
        "target_config": target_config,
        "target_layout": target_layout,
        "details": details,
        "portable_content": sorted(portable_content),
    }
    candidate["digest"] = _candidate_digest(candidate)
    preview = {
        **_agent_floor_preview(document),
        "kind": document["kind"],
        "plan_only": _transfer_plan_only(document),
        "created_at": document.get("created_at"),
        "card_version": document.get("card_version"),
        "integration_version": document.get("integration_version"),
        "model_version": document.get("model_version", 0),
        "source": "same" if same_source else "foreign",
        "counts": _counts(incoming_config, incoming_layout),
        "current_counts": _counts(current_config, current_layout),
        "legacy_positions": sum(
            1 for pos in incoming_layout.values()
            if isinstance(pos, dict) and not pos.get("s")
        ),
        "bindings": _binding_preview(incoming_config, incoming_layout, document, registry_snapshot),
        "missing_areas": _missing_areas(incoming_config, registry_snapshot),
        "content": content,
        "confirmation_required": confirmation,
        "warnings": (["foreign_source"] if not same_source else [])
            + (["instance_bookkeeping_dropped"] if not same_source and document["kind"] == "full" else [])
            + (["content_detach_required"] if content_confirmation else [])
            + (["openings_detached"] if openings_confirmation else [])
            + (["workstations_detached"] if details.get("workstation_repairs", {}).get("detached") else [])
            + (["full_replaces_current"] if document["kind"] == "full" else []),
        **details,
    }
    return {
        "token": token,
        "preview": preview,
        "expected_config_rev": candidate["config_rev"],
        "expected_layout_rev": candidate["layout_rev"],
        "expires_at": datetime.fromtimestamp(expires, UTC).isoformat().replace("+00:00", "Z"),
    }, candidate


def cache_preview(runtime: PortableRuntime, token: str, candidate: dict[str, Any]) -> None:
    """Existing bounded retention policy; the storage adapter serializes publication."""
    now = candidate["created"]
    runtime.import_previews = {key: value for key, value in runtime.import_previews.items()
                               if value.get("expires", 0) > now}
    mine = [key for key, value in runtime.import_previews.items() if value.get("owner_id") == candidate["owner_id"]]
    while len(mine) >= MAX_IMPORT_PREVIEWS_PER_USER:
        runtime.import_previews.pop(mine.pop(0), None)
    while len(runtime.import_previews) >= MAX_IMPORT_PREVIEWS_TOTAL:
        runtime.import_previews.pop(next(iter(runtime.import_previews)), None)
    runtime.import_previews[token] = candidate


def create_preview(
    runtime: PortableRuntime, raw: bytes, *, owner_id: str, duplicate_policy: str,
    current_config_data: dict[str, Any], current_layout_data: dict[str, Any],
    config_root: Path, registry_snapshot: dict[str, set[str]] | None = None,
    portable_content: frozenset[tuple[str, ...]] = frozenset(),
    opening_repairs: dict[str, Any] | None = None,
    workstation_repairs: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compatibility entry for existing standalone pure/archive callers."""
    result, candidate = prepare_preview(runtime, raw, owner_id=owner_id, duplicate_policy=duplicate_policy,
        current_config_data=current_config_data, current_layout_data=current_layout_data,
        config_root=config_root, registry_snapshot=registry_snapshot, portable_content=portable_content,
        opening_repairs=opening_repairs, workstation_repairs=workstation_repairs)
    cache_preview(runtime, result["token"], candidate)
    return result


def get_candidate(runtime: PortableRuntime, token: str, owner_id: str, *, consume: bool = False) -> dict[str, Any]:
    candidate = runtime.import_previews.get(token)
    if not candidate or candidate.get("expires", 0) <= time.time():
        runtime.import_previews.pop(token, None)
        raise ImportFailure("preview_expired", "Import preview expired")
    if candidate.get("owner_id") != owner_id:
        raise ImportFailure("preview_owner_mismatch", "Preview belongs to another user")
    if candidate.get("digest") != _candidate_digest(candidate):
        runtime.import_previews.pop(token, None)
        raise ImportFailure("invalid_format", "Import preview candidate changed")
    if consume:
        runtime.import_previews.pop(token, None)
    return candidate


def revalidate_candidate(
    candidate: dict[str, Any],
    current_config_data: dict[str, Any],
    current_layout_data: dict[str, Any],
    *,
    duplicate_policy: str,
    registry_snapshot: dict[str, set[str]] | None = None,
    config_root: Path | None = None,
    content_index: ContentIndex | None = None,
) -> dict[str, Any]:
    """Refresh target-dependent preview data without uploading the file again."""
    if candidate.get("digest") != _candidate_digest(candidate):
        raise ImportFailure("invalid_format", "Import preview candidate changed")
    document = candidate["document"]
    current_config = current_config_data.get("config") or {
        "spaces": [], "markers": [], "settings": {},
    }
    current_layout = current_layout_data.get("layout") or {}
    previous_content = candidate.get("content")
    previous_confirmation = candidate.get("confirmation_required")
    if config_root is not None or content_index is not None:
        content, confirmation = _content_state(
            document, bool(candidate.get("same_source")), config_root,
            frozenset(tuple(row) for row in candidate.get("portable_content") or []),
            content_index=content_index,
        )
        candidate["content"] = content
        candidate["confirmation_required"] = (
            confirmation or _openings_need_confirmation(document)
        )
    unchanged = (
        duplicate_policy == candidate.get("duplicate_policy")
        and int(current_config_data.get("rev", 0)) == candidate.get("config_rev")
        and int(current_layout_data.get("rev", 0)) == candidate.get("layout_rev")
        and candidate.get("content") == previous_content
        and candidate.get("confirmation_required") == previous_confirmation
    )
    if unchanged:
        # Fresh space-copy ids are allocated once, not anew every time the
        # same preview is rechecked. Its report names exactly those ids.
        target_config = _json_copy(candidate["target_config"])
        target_layout = _json_copy(candidate["target_layout"])
        details = _json_copy(candidate["details"])
    else:
        target_config, target_layout, details = _materialize_import_candidate(
            document, current_config, current_layout,
            migrate_coordinates=True,
            duplicate_policy=duplicate_policy,
            same_source=bool(candidate.get("same_source")),
            content=candidate.get("content") or [],
            confirmation_required=bool(candidate.get("confirmation_required")),
        )
    candidate["duplicate_policy"] = duplicate_policy
    candidate["config_rev"] = int(current_config_data.get("rev", 0))
    candidate["layout_rev"] = int(current_layout_data.get("rev", 0))
    candidate["target_config"] = target_config
    candidate["target_layout"] = target_layout
    candidate["details"] = details
    candidate["digest"] = _candidate_digest(candidate)
    incoming = document["payload"]
    return {
        "preview": {
            **_agent_floor_preview(document),
            "kind": document["kind"],
            "plan_only": _transfer_plan_only(document),
            "counts": _counts(incoming["config"], incoming["layout"]),
            "current_counts": _counts(current_config, current_layout),
            "source": "same" if candidate.get("same_source") else "foreign",
            "content": candidate.get("content") or [],
            "confirmation_required": candidate.get("confirmation_required", False),
            "bindings": _binding_preview(
                incoming["config"], incoming["layout"], candidate["document"], registry_snapshot
            ),
            "missing_areas": _missing_areas(incoming["config"], registry_snapshot),
            **details,
        },
        "expected_config_rev": candidate["config_rev"],
        "expected_layout_rev": candidate["layout_rev"],
    }


def prepare_apply(
    candidate: dict[str, Any],
    current_config: dict[str, Any],
    current_layout: dict[str, Any],
    *,
    duplicate_policy: str | None = None,
    confirm_missing_content: bool,
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    if candidate.get("confirmation_required") and not confirm_missing_content:
        raise ImportFailure("content_confirmation_required", "Missing content must be confirmed")
    if duplicate_policy is not None and duplicate_policy != candidate.get("duplicate_policy"):
        raise ImportFailure("conflict", "Duplicate policy changed after the preview")
    if candidate.get("digest") != _candidate_digest(candidate):
        raise ImportFailure("invalid_format", "Import preview candidate changed")
    config = candidate.get("target_config")
    layout = candidate.get("target_layout")
    details = candidate.get("details")
    if not isinstance(config, dict) or not isinstance(layout, dict) \
            or not isinstance(details, dict):
        raise ImportFailure("invalid_format", "Import preview has no materialized candidate")
    # The current stores are intentionally unused: revisions are checked by
    # the websocket handler under the write lock before this function runs.
    _ = current_config, current_layout
    return _json_copy(config), _json_copy(layout), _json_copy(details)
