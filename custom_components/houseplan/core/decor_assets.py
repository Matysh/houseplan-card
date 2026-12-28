"""Content-addressed custom images for the decorative layer (#51).

Upload plumbing hands this module untrusted bytes. It either returns one fully
validated canonical asset or rejects the whole file; SVG is never repaired or
partially stripped.
"""
from __future__ import annotations

import hashlib as hashlib
import json as json
import math as math
import re as re
import stat as stat
import struct as struct
import xml.etree.ElementTree as ET
from collections.abc import Iterator as Iterator
from dataclasses import dataclass as dataclass
from pathlib import Path as Path
from typing import Any as Any
from typing import NoReturn
from xml.parsers import expat as expat

from .constants import CONTENT_URL as CONTENT_URL
from .constants import MAX_BACKGROUND_ASSET_BYTES
from .constants import MAX_DECOR_ASSET_BYTES as MAX_DECOR_ASSET_BYTES
from .input_policy import InputLimit, checkpoint, current_policy
from .model_assets import MODEL_MIME, ModelAssetError, ModelMetrics, validate_model

ASSET_ID_RE = re.compile(r"^[0-9a-f]{64}$")
BACKGROUND_IMAGE_SLOTS = ("all", "day", "dusk", "night", "dawn")
ASSET_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg", ".webp", ".svg", ".glb"})
MIME_BY_EXT = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
    ".webp": "image/webp", ".svg": "image/svg+xml", ".glb": MODEL_MIME,
}
EXT_BY_MIME = {
    "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp",
    "image/svg+xml": ".svg",
    MODEL_MIME: ".glb",
}
MAX_RASTER_DIMENSION = 16_384
MAX_RASTER_PIXELS = (128 * 1024 * 1024) // 4
MAX_SVG_ELEMENTS = 5_000
MAX_SVG_DEPTH = 64
# Rendering follows href/url() chains; a chain this long is not art (#498).
MAX_SVG_REF_DEPTH = 64
MAX_SVG_ATTR_CHARS = 512_000
MAX_SVG_ATTR_VALUE_CHARS = 65_536
_SVG_TAGS = frozenset({
    "svg", "g", "defs", "title", "desc", "path", "rect", "circle", "ellipse",
    "line", "polyline", "polygon", "clipPath", "mask", "linearGradient",
    "radialGradient", "stop",
})
_SVG_ATTRS = frozenset({
    "xmlns", "viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2",
    "cx", "cy", "r", "rx", "ry", "d", "points", "transform", "fill", "fill-rule",
    "fill-opacity", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
    "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "opacity", "offset",
    "stop-color", "stop-opacity", "gradientUnits", "gradientTransform", "id",
    "clip-path", "mask", "preserveAspectRatio", "href",
})
_LOCAL_REF = re.compile(r"^url\(#[A-Za-z_][A-Za-z0-9_.:-]*\)$")
_LENGTH = re.compile(r"^\s*([0-9]+(?:\.[0-9]+)?)\s*(?:px)?\s*$", re.I)
_SVG_NAMESPACE = "http://www.w3.org/2000/svg"
_SVG_UNIT_INTERVAL_ATTRS = frozenset({
    "opacity", "fill-opacity", "stroke-opacity", "stop-opacity", "offset",
})


# Allow declarative animation of presentation properties on the parent element.
# Timings and values are literals: no event handlers, references or CSS.
_SVG_ANIMATION_TAGS = frozenset({"animate", "animateTransform", "set"})
_SVG_ANIMATION_ATTRS = frozenset({
    "attributeName", "attributeType", "type", "values", "from", "to", "by",
    "dur", "begin", "end", "repeatCount", "repeatDur", "fill", "restart",
    "calcMode", "keyTimes", "keySplines", "additive", "accumulate",
})
_SVG_ANIMATED_LENGTHS = frozenset({
    "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy",
    "r", "rx", "ry", "stroke-width", "stroke-dashoffset",
})
_SVG_ANIMATED_COLORS = frozenset({"fill", "stroke", "stop-color"})
_SVG_NUMBER = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"
_SVG_ANIMATION_LENGTH = re.compile(rf"{_SVG_NUMBER}(?:%|px)?")
_SVG_ANIMATION_NUMBERS = re.compile(rf"{_SVG_NUMBER}(?:[\s,]+{_SVG_NUMBER}){{0,3}}")
_SVG_ANIMATION_COLOR = re.compile(r"#[a-fA-F0-9]{3,8}|[a-zA-Z]+|(?:rgb|rgba|hsl|hsla)\([0-9.,% +/\-]+\)")
_SVG_CLOCK = re.compile(r"(?:[+\-]?(?:\d+(?:\.\d*)?|\.\d+)(?:ms|s|min|h)?|indefinite)")
MAX_WEBP_ANIMATION_FRAMES = 600
MAX_WEBP_ANIMATION_PIXELS = 256 * 1024**2


class DecorAssetError(ValueError):
    """Stable validation failure suitable for an API error response."""

    def __init__(self, code: str, message: str, *, reason: str | None = None,
                 maximum: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.reason = reason
        self.maximum = maximum


@dataclass(frozen=True)
class ValidatedAsset:
    data: bytes
    mime: str
    ext: str
    width: int
    height: int
    model: ModelMetrics | None = None

    @property
    def asset_id(self) -> str:
        return hashlib.sha256(self.data).hexdigest()


def _check_size(data: bytes, max_bytes: int = MAX_DECOR_ASSET_BYTES) -> None:
    if not data:
        raise DecorAssetError("invalid_image", "The image is empty")
    if len(data) > max_bytes:
        message = ("The image exceeds the 2 MiB limit" if max_bytes == MAX_DECOR_ASSET_BYTES
                   else "The image exceeds its storage limit")
        raise DecorAssetError("too_large", message, reason="file_bytes", maximum=max_bytes)


def _raster_dimensions(data: bytes, ext: str) -> tuple[int, int]:
    try:
        if ext == ".png":
            if (len(data) < 45 or data[:8] != b"\x89PNG\r\n\x1a\n"
                    or data[12:16] != b"IHDR" or b"IDAT" not in data
                    or data[-8:-4] != b"IEND"):
                raise ValueError
            return struct.unpack(">II", data[16:24])
        if ext in (".jpg", ".jpeg"):
            if len(data) < 4 or data[:2] != b"\xff\xd8":
                raise ValueError
            pos = 2
            while pos + 4 <= len(data):
                if data[pos] != 0xFF:
                    pos += 1
                    continue
                marker = data[pos + 1]
                pos += 2
                if marker in (0xD8, 0xD9) or 0xD0 <= marker <= 0xD7:
                    continue
                length = int.from_bytes(data[pos:pos + 2], "big")
                if length < 2 or pos + length > len(data):
                    raise ValueError
                if marker in {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}:
                    if length < 7:
                        raise ValueError
                    return (
                        int.from_bytes(data[pos + 5:pos + 7], "big"),
                        int.from_bytes(data[pos + 3:pos + 5], "big"),
                    )
                pos += length
            raise ValueError
        if ext == ".webp":
            if len(data) < 30 or data[:4] != b"RIFF" or data[8:12] != b"WEBP":
                raise ValueError
            kind = data[12:16]
            if kind == b"VP8X":
                return (
                    1 + int.from_bytes(data[24:27], "little"),
                    1 + int.from_bytes(data[27:30], "little"),
                )
            if kind == b"VP8 ":
                idx = data.find(b"\x9d\x01\x2a", 20)
                if idx < 0 or idx + 7 > len(data):
                    raise ValueError
                return (
                    int.from_bytes(data[idx + 3:idx + 5], "little") & 0x3FFF,
                    int.from_bytes(data[idx + 5:idx + 7], "little") & 0x3FFF,
                )
            if kind == b"VP8L" and data[20] == 0x2F:
                bits = int.from_bytes(data[21:25], "little")
                return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
            raise ValueError
    except (IndexError, struct.error, ValueError) as err:
        raise DecorAssetError(
            "invalid_image", "The raster image is corrupt or has the wrong type",
        ) from err
    raise DecorAssetError("unsupported_image", "Unsupported image type")


def _validate_dimensions(width: float, height: float) -> tuple[int, int]:
    if not math.isfinite(width) or not math.isfinite(height) or width <= 0 or height <= 0:
        raise DecorAssetError("invalid_image", "The image has no usable dimensions")
    w, h = int(round(width)), int(round(height))
    if w <= 0 or h <= 0:
        raise DecorAssetError("invalid_image", "The image has no usable dimensions")
    if w > MAX_RASTER_DIMENSION or h > MAX_RASTER_DIMENSION or w * h > MAX_RASTER_PIXELS:
        raise DecorAssetError("too_large", "Decoded image dimensions exceed the safety limit")
    return w, h


def _svg_number(value: str | None) -> float | None:
    if value is None:
        return None
    match = _LENGTH.fullmatch(value)
    return float(match.group(1)) if match else None


def _validate_svg_unit_interval(name: str, value: str) -> None:
    """Reject non-finite and out-of-range opacity/gradient values."""
    raw = value.strip()
    percent = raw.endswith("%")
    try:
        number = float(raw[:-1] if percent else raw)
    except ValueError as err:
        raise DecorAssetError("invalid_image", f"The SVG {name} value is invalid") from err
    limit = 100 if percent else 1
    if not math.isfinite(number) or number < 0 or number > limit:
        raise DecorAssetError("invalid_image", f"The SVG {name} value is out of range")


def _reject_svg_declarations(data: bytes) -> None:
    """Parse with encoding-aware expat guards before building an XML tree."""
    parser = expat.ParserCreate()
    depth = elements = 0
    maximum = current_policy().xml_depth

    def start(_name: str, _attrs: Any) -> None:
        nonlocal depth, elements
        depth += 1
        elements += 1
        if maximum is not None and depth > maximum:
            raise InputLimit("xml_depth")
        if elements & 255 == 0:
            checkpoint()

    def end(_name: str) -> None:
        nonlocal depth
        depth -= 1

    def reject(*_args: Any) -> NoReturn:
        raise DecorAssetError(
            "invalid_image", "DTD, entities and processing instructions are forbidden",
        )

    parser.StartDoctypeDeclHandler = reject
    parser.EntityDeclHandler = reject
    parser.ExternalEntityRefHandler = reject
    parser.ProcessingInstructionHandler = reject
    if maximum is not None:
        parser.StartElementHandler = start
        parser.EndElementHandler = end
    try:
        parser.Parse(data, True)
        checkpoint()
    except DecorAssetError:
        raise
    except (expat.ExpatError, UnicodeError) as err:
        raise DecorAssetError("invalid_image", "The SVG is not valid XML") from err


def _validate_svg_animation(node: ET.Element, tag: str) -> None:
    target = node.get("attributeName", "")
    if tag == "animateTransform":
        transform = node.get("type", "")
        if target != "transform" or transform not in {"translate", "scale", "rotate", "skewX", "skewY"}:
            raise DecorAssetError("unsupported_image", "Unsupported SVG animation transform")
        pattern = _SVG_ANIMATION_NUMBERS
    elif target in _SVG_ANIMATED_COLORS:
        pattern = _SVG_ANIMATION_COLOR
    elif target in _SVG_ANIMATED_LENGTHS or target in _SVG_UNIT_INTERVAL_ATTRS:
        pattern = _SVG_ANIMATION_LENGTH
    else:
        raise DecorAssetError("unsupported_image", "Unsupported SVG animation target")
    options = {
        "attributeType": {"auto", "XML", "CSS"}, "fill": {"freeze", "remove"},
        "restart": {"always", "whenNotActive", "never"},
        "calcMode": {"discrete", "linear", "paced", "spline"},
        "additive": {"replace", "sum"}, "accumulate": {"none", "sum"},
    }
    for name, value in node.attrib.items():
        value = value.strip()
        if name in {"attributeName", "type"}:
            valid = name == "attributeName" or tag == "animateTransform"
        elif name in {"from", "to", "by", "values"}:
            valid = all(pattern.fullmatch(part.strip()) for part in value.split(";"))
        elif name in {"dur", "begin", "end", "repeatDur"}:
            valid = all(_SVG_CLOCK.fullmatch(part.strip()) for part in value.split(";"))
        elif name == "repeatCount":
            valid = value == "indefinite" or re.fullmatch(r"\d+(?:\.\d+)?", value) is not None
        elif name in {"keyTimes", "keySplines"}:
            valid = all(_SVG_ANIMATION_NUMBERS.fullmatch(part.strip()) for part in value.split(";"))
        else:
            valid = value in options.get(name, set())
        if not valid:
            raise DecorAssetError("unsupported_image", f"Unsupported SVG animation value: {name}")


def _validate_svg(data: bytes, max_bytes: int, allow_animation: bool) -> ValidatedAsset:
    # Byte-substring checks are bypassable with UTF-16/UTF-32. Expat detects
    # the declared/input encoding first and our handlers reject declarations
    # before entity expansion can allocate an ElementTree.
    _reject_svg_declarations(data)
    try:
        root = ET.fromstring(data)
    except (ET.ParseError, UnicodeError) as err:
        raise DecorAssetError("invalid_image", "The SVG is not valid XML") from err
    if root.tag.rsplit("}", 1)[-1] != "svg":
        raise DecorAssetError("invalid_image", "Only an SVG root is accepted")
    count = attr_chars = 0
    ids: set[str] = set()
    refs: list[str] = []
    ref_graph: dict[str, set[str]] = {}
    stack: list[tuple[ET.Element, int, str | None]] = [(root, 1, None)]
    while stack:
        node, depth, inherited_owner = stack.pop()
        count += 1
        if count > MAX_SVG_ELEMENTS or depth > MAX_SVG_DEPTH:
            raise DecorAssetError("too_large", "The SVG structure exceeds the safety limit")
        if node.tag.startswith("{"):
            namespace, tag = node.tag[1:].split("}", 1)
            if namespace != _SVG_NAMESPACE:
                raise DecorAssetError("unsupported_image", "Unknown SVG namespace")
        else:
            raise DecorAssetError("unsupported_image", "The SVG namespace is required")
        animated = allow_animation and tag in _SVG_ANIMATION_TAGS
        if tag not in _SVG_TAGS and not animated:
            raise DecorAssetError("unsupported_image", f"Unsupported SVG element: {tag}")
        node_id = node.attrib.get("id")
        owner = node_id or inherited_owner
        if node.text and node.text.strip():
            if tag not in {"title", "desc"} or len(node.text) > 4096:
                raise DecorAssetError("unsupported_image", "Unsupported or oversized SVG text")
        for raw_name, value in node.attrib.items():
            if len(value) > MAX_SVG_ATTR_VALUE_CHARS:
                raise DecorAssetError("too_large", "An SVG attribute exceeds the safety limit")
            if raw_name.startswith("{"):
                raise DecorAssetError("unsupported_image", "Namespaced SVG attributes are unsupported")
            name = raw_name
            attr_chars += len(raw_name) + len(value)
            if attr_chars > MAX_SVG_ATTR_CHARS:
                raise DecorAssetError("too_large", "The SVG attributes exceed the safety limit")
            if name not in (_SVG_ANIMATION_ATTRS if animated else _SVG_ATTRS):
                raise DecorAssetError("unsupported_image", f"Unsupported SVG attribute: {name}")
            if animated:
                continue
            if name in _SVG_UNIT_INTERVAL_ATTRS:
                _validate_svg_unit_interval(name, value)
            low = value.strip().lower()
            if any(token in low for token in ("javascript:", "data:", "http:", "https:", "//")):
                raise DecorAssetError("invalid_image", "External SVG resources are forbidden")
            if "url(" in low:
                if not _LOCAL_REF.fullmatch(value.strip()):
                    raise DecorAssetError("invalid_image", "Only local SVG references are allowed")
                ref = value.strip()[5:-1]
                refs.append(ref)
                if owner:
                    ref_graph.setdefault(owner, set()).add(ref)
            if name == "href":
                if not re.fullmatch(r"#[A-Za-z_][A-Za-z0-9_.:-]*", value.strip()):
                    raise DecorAssetError("invalid_image", "Only local SVG references are allowed")
                ref = value.strip()[1:]
                refs.append(ref)
                if owner:
                    ref_graph.setdefault(owner, set()).add(ref)
            if name == "id":
                if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_.:-]*", value) or value in ids:
                    raise DecorAssetError("invalid_image", "SVG ids must be unique and well formed")
                ids.add(value)
        if animated:
            if len(node):
                raise DecorAssetError("unsupported_image", "SVG animation must have no children")
            _validate_svg_animation(node, tag)
        stack.extend((child, depth + 1, owner) for child in node)
    if any(ref not in ids for ref in refs):
        raise DecorAssetError("invalid_image", "The SVG contains an unresolved local reference")

    _walk_reference_graph(ids, ref_graph)
    view_box = root.attrib.get("viewBox")
    width = _svg_number(root.attrib.get("width"))
    height = _svg_number(root.attrib.get("height"))
    if view_box:
        try:
            parts = [float(part) for part in re.split(r"[\s,]+", view_box.strip())]
            if len(parts) != 4:
                raise ValueError
            width, height = parts[2], parts[3]
        except ValueError as err:
            raise DecorAssetError("invalid_image", "The SVG viewBox is invalid") from err
    w, h = _validate_dimensions(width or 0, height or 0)
    ET.register_namespace("", _SVG_NAMESPACE)
    canonical = ET.tostring(
        root, encoding="utf-8", xml_declaration=False, short_empty_elements=True,
    )
    _check_size(canonical, max_bytes)
    try:
        ET.fromstring(canonical)
    except ET.ParseError as err:  # pragma: no cover - serializer invariant
        raise DecorAssetError("invalid_image", "Canonical SVG could not be reparsed") from err
    return ValidatedAsset(canonical, "image/svg+xml", ".svg", w, h)


def _walk_reference_graph(ids: set[str], ref_graph: dict[str, set[str]]) -> None:
    """Reject cycles and chains of local references longer than MAX_SVG_REF_DEPTH.

    Iterative on purpose: a flat chain of a few thousand `href`s passes every
    element/depth/attribute bound yet used to blow the interpreter's recursion
    limit inside a recursive DFS, which the upload view answered with a 500
    instead of a refusal (#498).

    The limit is the longest chain *through* a node, memoised per node, not the
    stack height of whichever traversal happened to reach it first: a chain
    cut into short segments by a hostile `id` order must still be measured
    end to end (spec review #498 r1).
    """
    longest: dict[str, int] = {}
    visiting: set[str] = set()
    for start in sorted(ids):
        if start in longest:
            continue
        stack: list[tuple[str, Iterator[str], int]] = [
            (start, iter(sorted(ref_graph.get(start, ()))), 1),
        ]
        visiting.add(start)
        while stack:
            node_id, children, chain = stack[-1]
            ref = next(children, None)
            if ref is None:
                stack.pop()
                visiting.discard(node_id)
                longest[node_id] = chain
                if chain > MAX_SVG_REF_DEPTH:
                    raise DecorAssetError("too_large", "The SVG reference chain exceeds the safety limit")
                if stack:
                    parent, parent_children, parent_chain = stack[-1]
                    stack[-1] = (parent, parent_children, max(parent_chain, chain + 1))
                continue
            if ref in visiting:
                raise DecorAssetError("invalid_image", "The SVG contains a cyclic local reference")
            if ref in longest:
                stack[-1] = (node_id, children, max(chain, longest[ref] + 1))
                continue
            if len(stack) > MAX_SVG_REF_DEPTH:
                raise DecorAssetError("too_large", "The SVG reference chain exceeds the safety limit")
            visiting.add(ref)
            stack.append((ref, iter(sorted(ref_graph.get(ref, ()))), 1))


def validate_asset(
    data: bytes, filename: str, declared_mime: str | None = None,
    *, max_bytes: int | None = None, allow_animation: bool = False,
) -> ValidatedAsset:
    """Validate and canonicalise one complete upload."""
    ext = Path(filename).suffix.lower()
    if ext == ".glb":
        claimed = str(declared_mime or "").partition(";")[0].strip().lower()
        if claimed and claimed not in {MODEL_MIME, "application/octet-stream"}:
            raise DecorAssetError("invalid_format", "The GLB filename and MIME type disagree",
                                  reason="file_format")
        if max_bytes is not None and len(data) > max_bytes:
            raise DecorAssetError("too_large", "The GLB exceeds its storage limit",
                                  reason="file_bytes", maximum=max_bytes)
        try:
            model = validate_model(data)
        except ModelAssetError as err:
            raise DecorAssetError(err.code, str(err), reason=err.reason, maximum=err.maximum) from err
        return ValidatedAsset(data, MODEL_MIME, ".glb", 0, 0, model)
    limit = MAX_DECOR_ASSET_BYTES if max_bytes is None else max_bytes
    _check_size(data, limit)
    if ext not in ASSET_EXTENSIONS:
        raise DecorAssetError("unsupported_image", "Use PNG, JPEG, WebP or SVG")
    expected_mime = MIME_BY_EXT[ext]
    claimed = str(declared_mime or "").split(";", 1)[0].strip().lower()
    if claimed and claimed != "application/octet-stream" and claimed != expected_mime:
        raise DecorAssetError("invalid_format", "The filename, MIME type and image bytes disagree")
    if ext == ".svg":
        return _validate_svg(data, limit, allow_animation)
    width, height = _validate_dimensions(*_raster_dimensions(data, ext))
    # Home Assistant ships Pillow. Header parsing above keeps this helper
    # independently testable, while a full decode here catches valid-looking
    # but truncated/corrupt payloads before they enter the authenticated store.
    try:
        checkpoint()
        from io import BytesIO

        from PIL import Image
        from PIL.WebPImagePlugin import WebPImageFile

        with Image.open(BytesIO(data)) as image:
            image.load()
            if image.size != (width, height):
                raise DecorAssetError("invalid_image", "Image dimensions are inconsistent")
            if getattr(image, "is_animated", False):
                if not allow_animation or ext != ".webp" or not isinstance(image, WebPImageFile):
                    raise DecorAssetError("unsupported_image", "Animated images are unsupported")
                frames = image.n_frames
                if frames > MAX_WEBP_ANIMATION_FRAMES or frames * width * height > MAX_WEBP_ANIMATION_PIXELS:
                    raise DecorAssetError("too_large", "WebP animation exceeds the decoded frame budget")
                for frame in range(1, frames):
                    checkpoint()
                    image.seek(frame)
                    image.load()
    except ImportError:
        # The Home Assistant runtime includes Pillow. Keeping the pure parser
        # usable without the full HA dependency set lets repository-local
        # security tests still exercise signatures, dimensions and SVG.
        if current_policy().strict:
            raise DecorAssetError("not_ready", "This profile requires a complete raster decoder") from None
    except DecorAssetError:
        raise
    except InputLimit:
        raise
    except Exception as err:  # noqa: BLE001 - decoder failures are one public error
        raise DecorAssetError("invalid_image", "The raster image cannot be decoded") from err
    mime = expected_mime
    checkpoint()
    return ValidatedAsset(data, mime, EXT_BY_MIME[mime], width, height)


def validate_catalog_asset(data: bytes, filename: str) -> ValidatedAsset:
    """Validate shared stored media regardless of which feature references it."""
    return validate_asset(data, filename, max_bytes=MAX_BACKGROUND_ASSET_BYTES, allow_animation=True)


@dataclass(frozen=True, slots=True)
class BackgroundImageRef:
    images: dict[str, Any]
    slot: str
    asset_id: str

    @property
    def field(self) -> str:
        return f"settings.background_images.{self.slot}"


def background_image_refs(space: dict[str, Any]) -> Iterator[BackgroundImageRef]:
    """All saved slots, including inactive ones, own their image bytes."""
    settings = space.get("settings")
    images = settings.get("background_images") if isinstance(settings, dict) else None
    if not isinstance(images, dict):
        return
    for slot in BACKGROUND_IMAGE_SLOTS:
        aid = images.get(slot)
        if isinstance(aid, str) and ASSET_ID_RE.fullmatch(aid):
            yield BackgroundImageRef(images, slot, aid)


def asset_refs(config: dict[str, Any] | None) -> dict[str, list[dict[str, str]]]:
    """Return server-authoritative references grouped by asset id."""
    from .surface_finish import surface_finish_image_refs
    out: dict[str, list[dict[str, str]]] = {}
    for space in (config or {}).get("spaces") or []:
        if not isinstance(space, dict):
            continue
        sid = str(space.get("id") or "")
        for shape in space.get("decor") or []:
            if not isinstance(shape, dict) or shape.get("kind") not in ("image", "model3d"):
                continue
            aid = shape.get("asset_id")
            if isinstance(aid, str) and ASSET_ID_RE.fullmatch(aid):
                out.setdefault(aid, []).append({
                    "space_id": sid, "decor_id": str(shape.get("id") or ""),
                })
        for ref in background_image_refs(space):
            out.setdefault(ref.asset_id, []).append({"space_id": sid, "background_slot": ref.slot})
        for finish_ref in surface_finish_image_refs(space):
            out.setdefault(finish_ref.asset_id, []).append({"space_id": sid, "surface_finish_field": finish_ref.field})
    return out


def asset_meta_path(root: Path, asset_id: str) -> Path:
    return root / f"{asset_id}.json"


def _physical_asset_inventory(root: Path) -> list[tuple[Path, int]]:
    """Observe regular promoted blobs once, tolerating concurrent removals."""
    try:
        if not root.is_dir():
            return []
        entries = list(root.iterdir())
    except OSError:
        return []

    inventory: list[tuple[Path, int]] = []
    for path in entries:
        if path.suffix not in ASSET_EXTENSIONS or not ASSET_ID_RE.fullmatch(path.stem):
            continue
        try:
            current = path.stat(follow_symlinks=False)
        except OSError:
            continue
        if stat.S_ISREG(current.st_mode):
            inventory.append((path, current.st_size))
    return sorted(inventory, key=lambda item: item[0].name)


def physical_asset_blobs(root: Path) -> list[Path]:
    """Return exact promoted blob files, independently from their sidecars."""
    return [path for path, _size in _physical_asset_inventory(root)]


def physical_asset_usage(root: Path) -> tuple[int, int]:
    """Return promoted blob count and actual bytes used for quota checks."""
    inventory = _physical_asset_inventory(root)
    return len(inventory), sum(size for _path, size in inventory)


def _read_catalog_row(root: Path, path: Path) -> dict[str, Any] | None:
    """Read one sidecar through the validation shared by list and resolve."""
    try:
        row = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(row, dict):
            return None
        aid = str(row.get("asset_id") or "")
        ext = row.get("ext")
        blob = root / f"{aid}{ext}"
        if (
            path.stem != aid
            or not ASSET_ID_RE.fullmatch(aid)
            or ext not in ASSET_EXTENSIONS
            or not blob.is_file()
        ):
            return None
        return row
    except (OSError, ValueError, TypeError):
        return None


def read_asset(root: Path, asset_id: str) -> dict[str, Any] | None:
    """Read one exact catalog row without scanning unrelated sidecars."""
    if not ASSET_ID_RE.fullmatch(asset_id):
        return None
    return _read_catalog_row(root, asset_meta_path(root, asset_id))


def read_catalog(root: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    if not root.is_dir():
        return rows
    for path in root.glob("*.json"):
        row = _read_catalog_row(root, path)
        if row is not None:
            rows.append(row)
    return sorted(
        rows,
        key=lambda row: (str(row.get("created_at", "")), str(row["asset_id"])),
        reverse=True,
    )


def public_asset(
    row: dict[str, Any], used_by: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    aid = str(row["asset_id"])
    ext = str(row["ext"])
    return {
        "asset_id": aid,
        "name": row.get("name", "image"),
        "mime": row.get("mime"),
        "width": row.get("width"),
        "height": row.get("height"),
        "bytes": row.get("bytes"),
        "url": f"{CONTENT_URL}/assets/_/{aid}{ext}",
        "used_by": used_by or [],
        **({"model": row["model"]} if row.get("ext") == ".glb" and "model" in row else {}),
    }
