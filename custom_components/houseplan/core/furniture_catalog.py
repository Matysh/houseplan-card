"""The v1 distribution format and the on-disk stock catalog."""
from __future__ import annotations

import hashlib
import io
import json
import math
import re
import time
import zipfile
from collections.abc import Callable
from datetime import date
from pathlib import Path
from typing import Any

from .backup_archive import strict_json
from .decor_assets import validate_asset
from .import_export import ImportFailure
from .input_policy import InputLimit
from .model_assets import validate_model
from .plans import atomic_write

CATALOG_DIR = "houseplan/furniture_catalog"
CATALOG_ORIGIN = "https://raw.githubusercontent.com/Matysh/houseplan-card/furniture-catalog"
MAX_MANIFEST = 2 * 1024**2
MAX_ARCHIVE = 24 * 1024**2
MAX_OBJECTS = 1500
MAX_OBJECT = 2 * 1024**2
MAX_EXPANDED = 64 * 1024**2
HASH = re.compile(r"[0-9a-f]{64}")
SYMBOL = re.compile(r"[a-z0-9_]{1,32}")
VERSION = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,62}")
OFFICIAL_VERSION = re.compile(r"([0-9]{4})\.([0-9]{2})\.([0-9]{2})\.([0-9]{1,9})")
OBJECT_TYPES = {"glb": "model/gltf-binary", "webp": "image/webp", "png": "image/png"}
GROUPS = {"furniture", "appliance", "sanitary", "other"}
RAIL_SIDES = {"left", "right", "both", "none"}
FINISH_KEY = re.compile(r"[a-z][a-z0-9_]{0,20}\.[a-z][a-z0-9_]{0,20}")
FINISH_COLOR = re.compile(r"#[a-fA-F0-9]{6}")
FINISH_PATTERNS = {"solid", "oak", "linen", "felt", "ticking", "oak_fine", "stone"}
LIGHT_MOUNTS = {"ceiling", "wall", "floor", "table"}
# A light may sit just off the shell that carries it, never away from the model.
LIGHT_MARGIN_M = .05
CACHE_GRACE = 7 * 24 * 60 * 60


class CatalogError(ValueError):
    """The catalog cannot be activated as supplied."""


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def encode(value: Any) -> bytes:
    return (json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode()


def matches(value: Any, pattern: re.Pattern[str]) -> bool:
    return isinstance(value, str) and pattern.fullmatch(value) is not None


def number(value: Any, low: float, high: float) -> bool:
    return type(value) in (int, float) and low <= value <= high and math.isfinite(value)


def manifest_ref(manifest: dict, checksum: str) -> dict:
    return {"format": 1, "version": manifest["version"], "sha256": checksum}


def catalog_version_key(version: str) -> tuple[date, int] | None:
    """Order calendar versions without guessing the age of a custom label."""
    match = OFFICIAL_VERSION.fullmatch(version)
    if match is None:
        return None
    year, month, day, build = map(int, match.groups())
    try:
        return date(year, month, day), build
    except ValueError:
        return None


def validate_ref(value: Any) -> dict:
    if (not isinstance(value, dict) or set(value) != {"format", "version", "sha256"}
            or type(value["format"]) is not int or value["format"] != 1
            or not matches(value["version"], VERSION) or not matches(value["sha256"], HASH)):
        raise CatalogError("invalid_reference")
    return value


def decode_json(raw: bytes, limit: int) -> Any:
    try:
        return strict_json(raw, limit)
    except (ImportFailure, InputLimit) as error:
        raise CatalogError("invalid_json") from error


def validate_pointer(raw: bytes) -> dict:
    value = decode_json(raw, MAX_MANIFEST)
    if not isinstance(value, dict):
        raise CatalogError("invalid_pointer")
    validate_ref({k: value.get(k) for k in ("format", "version", "sha256")})
    archive = value.get("archive")
    if (not isinstance(archive, dict) or not matches(archive.get("sha256"), HASH)
            or type(archive.get("bytes")) is not int or not 1 <= archive["bytes"] <= MAX_ARCHIVE):
        raise CatalogError("invalid_pointer")
    return value


def _model_metrics(value: Any, detailed: bool) -> bool:
    if not isinstance(value, dict):
        return False
    for field in ("min", "max"):
        values = value.get(field)
        if not isinstance(values, list) or len(values) != 3 or not all(number(v, -100, 100) for v in values):
            return False
    return (all(a < b for a, b in zip(value["min"], value["max"], strict=True))
            and type(value.get("packets")) is int and 1 <= value["packets"] <= (8 if detailed else 3)
            and type(value.get("triangles")) is int and 1 <= value["triangles"] <= (12000 if detailed else 9000)
            and type(value.get("texels")) is int and 0 <= value["texels"] <= (512 * 1024 if detailed else 0))


def _fallback(value: Any) -> bool:
    if not isinstance(value, list) or not 1 <= len(value) <= 16:
        return False
    return all(isinstance(part, dict)
               and all(number(part.get(k), 0, 1) for k in ("x", "y", "w", "h", "radius"))
               and part["w"] > 0 and part["h"] > 0
               and part["x"] + part["w"] <= 1.00001 and part["y"] + part["h"] <= 1.00001
               and all(number(part.get(k), 0, 10000) for k in ("bottom", "top"))
               and part["bottom"] < part["top"] for part in value)


def _vector(value: Any) -> bool:
    return isinstance(value, list) and len(value) == 3 and all(number(part, -100, 100) for part in value)


def _light(value: Any, model: dict) -> bool:
    """The optional lamp description of an item, in metres of its GLB (#1804)."""
    if (not isinstance(value, dict) or not isinstance(value.get("mount"), str) or value["mount"] not in LIGHT_MOUNTS
            or not _vector(value.get("source"))):
        return False
    glow = value.get("glow")
    if (not isinstance(glow, list) or not 1 <= len(glow) <= 8 or not all(matches(key, FINISH_KEY) for key in glow)
            or len(set(glow)) != len(glow)):
        return False

    def inside(point: list) -> bool:
        return all(low - LIGHT_MARGIN_M <= part <= high + LIGHT_MARGIN_M
                   for part, low, high in zip(point, model["min"], model["max"], strict=True))

    if not inside(value["source"]):
        return False
    if "emitters" in value:
        # One stretched surface at most: every lamp stays one source of the plan.
        surfaces = value["emitters"]
        if not isinstance(surfaces, list) or len(surfaces) != 1 or not isinstance(surfaces[0], dict):
            return False
        parts: list[Any] = [surfaces[0].get(key) for key in ("center", "half_u", "half_v")]
        center, u, v = parts
        if not all(map(_vector, parts)):
            return False
        if math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) < 1e-7:
            return False
        if not all(inside([c + i * a + j * b for c, a, b in zip(center, u, v, strict=True)])
                   for i in (-1, 1) for j in (-1, 1)):
            return False
    if ("axis" in value) != ("beam_deg" in value):
        return False
    return "axis" not in value or (_vector(value["axis"]) and math.hypot(*value["axis"]) > 1e-6
                                   and number(value["beam_deg"], 1, 179))


def parse_manifest(raw: bytes) -> dict:
    value = decode_json(raw, MAX_MANIFEST)
    if not isinstance(value, dict) or type(value.get("format")) is not int:
        raise CatalogError("invalid_manifest")
    if value["format"] != 1:
        raise CatalogError("unsupported_format")
    if not matches(value.get("version"), VERSION):
        raise CatalogError("invalid_manifest")
    objects, items = value.get("objects"), value.get("items")
    if (not isinstance(objects, dict) or not 1 <= len(objects) <= MAX_OBJECTS
            or not isinstance(items, dict) or not 1 <= len(items) <= MAX_OBJECTS):
        raise CatalogError("invalid_manifest")
    detailed = value.get("features") == ["material-finishes"]
    if "features" in value and not detailed:
        raise CatalogError("invalid_manifest")
    expanded = 0
    for sha, record in objects.items():
        if (not matches(sha, HASH) or not isinstance(record, dict)
                or not isinstance(record.get("kind"), str) or record["kind"] not in OBJECT_TYPES or type(record.get("bytes")) is not int
                or not 1 <= record["bytes"] <= MAX_OBJECT):
            raise CatalogError("invalid_object")
        if record["kind"] == "glb" and not _model_metrics(record.get("model"), detailed):
            raise CatalogError("model_budget")
        expanded += record["bytes"]
    if expanded > MAX_EXPANDED:
        raise CatalogError("pack_size")

    def require_object(sha: Any, kind: str) -> None:
        if not matches(sha, HASH) or objects.get(sha, {}).get("kind") != kind:
            raise CatalogError("invalid_object_reference")

    for key, item in items.items():
        if not matches(key, SYMBOL) or not isinstance(item, dict):
            raise CatalogError("invalid_symbol")
        if (not isinstance(item.get("group"), str) or item["group"] not in GROUPS or not matches(item.get("category"), SYMBOL)
                or item.get("anchor") != "base-center" or item.get("front") != "positive-z"
                or not isinstance(item.get("name"), dict) or not isinstance(item.get("hidden", False), bool)
                or not all(isinstance(item["name"].get(lang), str) and 1 <= len(item["name"][lang]) <= 160
                           for lang in ("en", "ru"))
                or not all(number(item.get(field), .1, 10000) for field in ("width", "depth", "height"))
                or not number(item.get("elevation"), 0, 10000) or not _fallback(item.get("fallback"))):
            raise CatalogError("invalid_item")
        require_object(item.get("model"), "glb")
        require_object(item.get("preview"), "webp")
        if "light" in item and not _light(item["light"], objects[item["model"]]["model"]):
            raise CatalogError("invalid_light")
        if "surface_cm" in item and not number(item["surface_cm"], .1, item["height"]):
            raise CatalogError("invalid_item")
        if "mask" in item:
            require_object(item["mask"], "png")
        if "neutral" in item:
            require_object(item["neutral"], "webp")
        if "finishes" in item:
            finishes = item["finishes"]
            if not isinstance(finishes, list) or not 1 <= len(finishes) <= 10 or "mask" not in item:
                raise CatalogError("invalid_finishes")
            keys: set[str] = set()
            for slot in finishes:
                if (not isinstance(slot, dict) or not matches(slot.get("key"), FINISH_KEY)
                        or not matches(slot.get("color"), FINISH_COLOR)
                        or not isinstance(slot.get("surface", "hard"), str)
                        or slot.get("surface", "hard") not in {"hard", "fabric"}
                        or not isinstance(slot.get("pattern", "solid"), str)
                        or slot.get("pattern", "solid") not in FINISH_PATTERNS
                        or not isinstance(slot.get("authored", False), bool)
                        or slot["key"] in keys):
                    raise CatalogError("invalid_finishes")
                keys.add(slot["key"])
        if "stair_variants" in item:
            variants = item["stair_variants"]
            if (not isinstance(variants, dict) or set(variants) != RAIL_SIDES
                    or variants["left"] != key
                    or any(not matches(symbol, SYMBOL) or symbol not in items for symbol in variants.values())):
                raise CatalogError("invalid_stair_variants")
    aliases = value.get("aliases", {})
    if not isinstance(aliases, dict) or any(not matches(key, SYMBOL) or not matches(target, SYMBOL)
                                           or key in items or target not in items
                                           for key, target in aliases.items()):
        raise CatalogError("invalid_aliases")
    return value


def validate_object(raw: bytes, sha: str, record: dict) -> None:
    if len(raw) != record["bytes"] or digest(raw) != sha:
        raise CatalogError("object_integrity")
    kind = record["kind"]
    if kind == "glb":
        if validate_model(raw).wire() != record["model"]:
            raise CatalogError("model_metadata")
    else:
        validated = validate_asset(raw, f"{sha}.{kind}", max_bytes=MAX_OBJECT)
        if validated.data != raw:
            raise CatalogError("image_integrity")
        if validated.width > 2048 or validated.height > 2048:
            raise CatalogError("preview_size")


class CatalogStore:
    """Immutable content objects and one atomically published pointer."""

    def __init__(self, path: Path) -> None:
        self.path = path

    def object_path(self, sha: str, kind: str) -> Path:
        if not matches(sha, HASH) or kind not in OBJECT_TYPES:
            raise CatalogError("invalid_object")
        return self.path / "objects" / f"{sha}.{kind}"

    def manifest_path(self, sha: str) -> Path:
        if not matches(sha, HASH):
            raise CatalogError("invalid_reference")
        return self.path / "manifests" / f"{sha}.json"

    def read_manifest(self, ref: dict) -> dict:
        validate_ref(ref)
        raw = self.manifest_path(ref["sha256"]).read_bytes()
        manifest = parse_manifest(raw)
        if digest(raw) != ref["sha256"] or manifest["version"] != ref["version"]:
            raise CatalogError("manifest_integrity")
        return manifest

    def active(self) -> tuple[dict, dict] | None:
        try:
            pointer = decode_json((self.path / "active.json").read_bytes(), MAX_MANIFEST)
        except FileNotFoundError:
            return None
        for name in ("current", "previous"):
            if pointer.get(name) is None:
                continue
            try:
                ref = validate_ref(pointer[name])
                return ref, self.read_manifest(ref)
            except (OSError, CatalogError):
                continue
        raise CatalogError("catalog_invalid")

    def historical(self) -> list[dict]:
        try:
            refs = decode_json((self.path / "restored.json").read_bytes(), MAX_MANIFEST).get("refs", [])
            return [validate_ref(ref) for ref in refs]
        except (OSError, CatalogError, TypeError):
            return []

    def remember(self, refs: list[dict]) -> list[dict]:
        combined = list({ref["sha256"]: ref for ref in (*self.historical(), *refs)}.values())
        atomic_write(self.path / "restored.json", encode({"refs": combined}))
        return combined

    def for_document(self, document: dict) -> list[dict]:
        symbols = {item["symbol"] for space in document["payload"]["config"]["spaces"]
                   for item in space.get("decor", ()) if item.get("kind") == "furniture"}
        if not symbols:
            return []
        try:
            active = self.active()
        except (OSError, CatalogError):
            active = None
        candidates = ([active[0]] if active else []) + self.historical()
        used = []
        for ref in candidates:
            try:
                manifest = self.read_manifest(ref)
            except (OSError, CatalogError):
                continue
            items, aliases = manifest["items"], manifest.get("aliases", {})
            found = {symbol for symbol in symbols if aliases.get(symbol, symbol) in items}
            if found:
                used.append(ref)
                symbols.difference_update(found)
            if not symbols or len(used) == 16:
                break
        return used

    def prune(self, now: float | None = None) -> None:
        cutoff = (time.time() if now is None else now) - CACHE_GRACE
        try:
            pointer = decode_json((self.path / "active.json").read_bytes(), MAX_MANIFEST)
        except (OSError, CatalogError):
            return
        refs = [*self.historical(), *(ref for ref in pointer.values() if ref is not None)]
        protected_manifests = set()
        protected_objects = set()
        for ref in refs:
            try:
                manifest = self.read_manifest(ref)
            except (OSError, CatalogError):
                continue
            protected_manifests.add(ref["sha256"])
            protected_objects.update(manifest["objects"])
        for directory, protected in (("objects", protected_objects), ("manifests", protected_manifests)):
            for path in (self.path / directory).glob("*"):
                if matches(path.stem, HASH) and path.stem not in protected:
                    try:
                        if path.is_file() and path.stat().st_mtime < cutoff:
                            path.unlink(missing_ok=True)
                    except OSError:
                        continue

    def has(self, sha: str, record: dict) -> bool:
        path = self.object_path(sha, record["kind"])
        try:
            return path.stat().st_size == record["bytes"] and digest(path.read_bytes()) == sha
        except FileNotFoundError:
            return False

    def put(self, raw: bytes, sha: str, record: dict) -> None:
        validate_object(raw, sha, record)
        atomic_write(self.object_path(sha, record["kind"]), raw)

    def commit(self, raw: bytes, manifest: dict, *, activate: bool = True) -> dict:
        sha = digest(raw)
        ref = manifest_ref(manifest, sha)
        if any(not self.has(key, row) for key, row in manifest["objects"].items()):
            raise CatalogError("missing_objects")
        atomic_write(self.manifest_path(sha), raw)
        if activate:
            current = self.active()
            if current is None or current[0] != ref:
                atomic_write(self.path / "active.json", encode({"current": ref, "previous": current[0] if current else None}))
        return ref

    def import_archive(
        self, raw: bytes, expected: dict | None = None, activate: bool = True,
        *, check_reference: Callable[[dict], None] | None = None,
    ) -> tuple[dict, dict]:
        if not 1 <= len(raw) <= MAX_ARCHIVE:
            raise CatalogError("pack_size")
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            entries = archive.infolist()
            paths = {entry.filename: entry for entry in entries}
            metadata = paths.get("manifest.json")
            if (len(entries) != len(paths) or len(entries) > MAX_OBJECTS + 2
                    or metadata is None or not 1 <= metadata.file_size <= MAX_MANIFEST):
                raise CatalogError("invalid_archive")
            manifest_raw = archive.read(metadata)
            manifest = parse_manifest(manifest_raw)
            ref = manifest_ref(manifest, digest(manifest_raw))
            if expected is not None and ref != expected:
                raise CatalogError("manifest_integrity")
            if check_reference is not None:
                check_reference(ref)
            required = {f"objects/{sha}.{row['kind']}": (sha, row) for sha, row in manifest["objects"].items()}
            if set(paths) - {"manifest.json", "LICENSE.txt"} != set(required):
                raise CatalogError("invalid_archive")
            for name, (sha, row) in required.items():
                entry = paths[name]
                if entry.file_size != row["bytes"]:
                    raise CatalogError("invalid_archive")
                data = archive.read(entry)
                if self.has(sha, row):
                    if digest(data) != sha:
                        raise CatalogError('object_integrity')
                else:
                    self.put(data, sha, row)
        return self.commit(manifest_raw, manifest, activate=activate), manifest
