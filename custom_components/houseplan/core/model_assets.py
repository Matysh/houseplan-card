"""Read a bounded static glTF 2.0 binary without resolving outside resources."""
from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass
from io import BytesIO
from typing import Any

from .input_policy import (
    InputLimit,
    charge_work,
    check_json_bounds,
    checkpoint,
    finite_json_float,
)

MODEL_MIME = "model/gltf-binary"
MAX_MODEL_BYTES = 10 * 1024**2
MAX_MODEL_GEOMETRY_BYTES = 40 * 1024**2
MAX_MODEL_TRIANGLES = 100_000
MAX_MODEL_PRIMITIVES = 512
MAX_MODEL_PACKETS = 128
MAX_MODEL_TEXELS = 8_000_000
MAX_MODEL_TEXTURE_EDGE = 2048
MAX_MODEL_NODE_DEPTH = 128
_ALLOWED_EXTENSIONS = {"KHR_materials_unlit", "KHR_texture_transform", "KHR_materials_pbrSpecularGlossiness"}
_FORBIDDEN_EXTENSIONS = {
    "KHR_draco_mesh_compression", "KHR_meshopt_compression", "EXT_meshopt_compression",
    "KHR_texture_basisu", "EXT_texture_webp",
}
_COMPONENTS = {5120: ("b", 1), 5121: ("B", 1), 5122: ("h", 2), 5123: ("H", 2), 5125: ("I", 4), 5126: ("f", 4)}
_ARITY = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
_IDENTITY = (1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1., 0., 0., 0., 0., 1.)
_MERGEABLE_ATTRIBUTES = frozenset(
    {"POSITION", "NORMAL", "TANGENT", "COLOR_0", "TEXCOORD_0", "TEXCOORD_1", "TEXCOORD_2", "TEXCOORD_3"},
)


class ModelAssetError(ValueError):
    def __init__(self, code: str, message: str, *, reason: str | None = None,
                 maximum: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.reason = reason
        self.maximum = maximum


@dataclass(frozen=True, slots=True)
class ModelMetrics:
    minimum: tuple[float, ...]
    maximum: tuple[float, ...]
    triangles: int
    packets: int
    texels: int

    def wire(self) -> dict[str, Any]:
        return {"min": list(self.minimum), "max": list(self.maximum), "triangles": self.triangles,
                "packets": self.packets, "texels": self.texels}


def invalid(message: str, *, reason: str | None = None) -> ModelAssetError:
    return ModelAssetError("invalid_model", message, reason=reason)


def limit(reason: str, maximum: int, message: str) -> ModelAssetError:
    return ModelAssetError("model_limit", message, reason=reason, maximum=maximum)


def _unsupported_extension(extension: str) -> ModelAssetError:
    if extension in {"KHR_texture_basisu", "EXT_texture_webp"}:
        reason = "texture_format"
    elif extension in _FORBIDDEN_EXTENSIONS:
        reason = "mesh_compression"
    else:
        reason = "extension"
    return ModelAssetError("unsupported_model", f"Unsupported GLB extension: {extension[:120]}", reason=reason)


def _object(value):
    if not isinstance(value, dict):
        raise invalid("Expected an object in the GLB scene")
    return value


def _pairs(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise invalid("The GLB contains duplicate JSON keys")
        result[key] = value
    return result


def _array(owner, name):
    items = owner.get(name, [])
    if not isinstance(items, list):
        raise invalid(f"Invalid {name} table")
    return items


def _integer(value, name, minimum=0):
    if type(value) is not int or value < minimum:
        raise invalid(f"Invalid {name}")
    return value


def _at(table, index, name):
    index = _integer(index, name)
    if index >= len(table):
        raise invalid(f"Invalid {name} reference")
    return table[index]


def _floats(value, count, name):
    if (not isinstance(value, (list, tuple)) or len(value) != count
            or any(type(v) not in (int, float) or not math.isfinite(v) for v in value)):
        raise invalid(f"Invalid {name}")
    return tuple(float(v) for v in value)


def _decode(raw):
    if not raw:
        raise invalid("The GLB file is empty", reason="empty_file")
    if len(raw) < 32:
        raise invalid("Use a complete GLB 2.0 file with embedded data")
    if len(raw) > MAX_MODEL_BYTES:
        raise ModelAssetError("too_large", "The GLB file exceeds 10 MiB",
                              reason="file_bytes", maximum=MAX_MODEL_BYTES)
    magic, version, declared, json_bytes, json_type = struct.unpack_from("<4sIIII", raw)
    bin_offset = 20 + json_bytes
    if (magic != b"glTF" or version != 2 or declared != len(raw) or not json_bytes
            or json_type != 0x4E4F534A or json_bytes % 4 or bin_offset + 8 > len(raw)):
        raise invalid("The GLB 2.0 header or JSON chunk is invalid")
    bin_bytes, bin_type = struct.unpack_from("<II", raw, bin_offset)
    if bin_type != 0x004E4942 or not bin_bytes or bin_bytes % 4 or bin_offset + 8 + bin_bytes != len(raw):
        raise invalid("Use one embedded BIN chunk in the GLB")
    payload = raw[20:bin_offset]
    check_json_bounds(payload, MAX_MODEL_BYTES)
    try:
        data = _object(json.loads(payload.decode("utf-8"), object_pairs_hook=_pairs,
                                  parse_float=finite_json_float, parse_constant=finite_json_float))
    except (ValueError, RecursionError, OverflowError) as err:
        raise invalid("The GLB JSON chunk is invalid") from err
    if _object(data.get("asset")).get("version") != "2.0":
        raise invalid("Use glTF 2.0")
    return data, memoryview(raw)[bin_offset + 8:]


def _check_features(doc):
    for name in ("extensionsUsed", "extensionsRequired"):
        for extension in _array(doc, name):
            if not isinstance(extension, str):
                raise invalid("Invalid glTF extension name")
            if extension in _FORBIDDEN_EXTENSIONS or (name == "extensionsRequired" and extension not in _ALLOWED_EXTENSIONS):
                raise _unsupported_extension(extension)
    if any(_array(doc, name) for name in ("animations", "skins")):
        raise ModelAssetError("unsupported_model", "Only static GLB geometry is supported", reason="static")
    # Detect compression declarations even if the exporter omitted extensionsUsed.
    entries = [doc]
    while entries:
        item = entries.pop()
        if isinstance(item, dict):
            for key, value in item.items():
                if key == "extensions":
                    unsupported = _FORBIDDEN_EXTENSIONS.intersection(_object(value))
                    if unsupported:
                        raise _unsupported_extension(min(unsupported))
                if isinstance(value, (dict, list)):
                    entries.append(value)
        elif isinstance(item, list):
            entries.extend(member for member in item if isinstance(member, (dict, list)))
        charge_work()


class Geometry:
    def __init__(self, doc, buffer):
        buffers = [_object(item) for item in _array(doc, "buffers")]
        if len(buffers) != 1 or "uri" in buffers[0]:
            raise ModelAssetError("external_model_resource", "Use one embedded buffer without any URI")
        size = _integer(buffers[0].get("byteLength"), "buffer length", 1)
        if len(buffer) - size not in range(4):
            raise invalid("The GLB buffer does not match its declared size")
        self.buffer = buffer[:size]
        self.views = [_object(view) for view in _array(doc, "bufferViews")]
        for view in self.views:
            start = _integer(view.get("byteOffset", 0), "view offset")
            length = _integer(view.get("byteLength"), "view length", 1)
            if _integer(view.get("buffer"), "buffer index") != 0 or start + length > size:
                raise invalid("A GLB buffer view extends beyond the embedded data")
            if "byteStride" in view:
                stride = _integer(view["byteStride"], "view stride", 4)
                if stride > 252 or stride % 4:
                    raise invalid("Invalid GLB vertex stride")
        self.accessors = [_object(accessor) for accessor in _array(doc, "accessors")]
        decoded = 0
        for accessor in self.accessors:
            fmt, count, _, _ = self._layout(accessor)
            decoded += count * struct.calcsize("<" + fmt)
            if decoded > MAX_MODEL_GEOMETRY_BYTES:
                raise limit("geometry_bytes", MAX_MODEL_GEOMETRY_BYTES, "The GLB exceeds its total decoded geometry budget")
        self.cache: dict[int, list[tuple[Any, ...]]] = {}

    def _span(self, view_id, offset, step, count, item_size, width):
        view = _at(self.views, view_id, "buffer view")
        local = _integer(offset, "accessor offset")
        stride = view.get("byteStride", item_size) if step else item_size
        first = view.get("byteOffset", 0) + local
        if (stride < item_size or stride % width or local % width or first % width
                or local + (count - 1) * stride + item_size > view["byteLength"]):
            raise invalid("A GLB accessor extends beyond its buffer view")
        return first, stride

    def _layout(self, accessor):
        component = _integer(accessor.get("componentType"), "accessor component type")
        if component not in _COMPONENTS or accessor.get("type") not in _ARITY:
            raise invalid("Unsupported GLB accessor format")
        arity = _ARITY[accessor["type"]]
        count = _integer(accessor.get("count"), "accessor count", 1)
        fmt, width = _COMPONENTS[component]
        item_size = arity * width
        if count * item_size > MAX_MODEL_BYTES:
            raise limit("attribute_bytes", MAX_MODEL_BYTES, "A GLB accessor exceeds its decoded byte budget")
        span = (self._span(accessor["bufferView"], accessor.get("byteOffset", 0), True,
                           count, item_size, width) if "bufferView" in accessor else None)
        sparse = accessor.get("sparse")
        if span is None and sparse is None:
            raise invalid("A GLB accessor has no data")
        patch = None
        if sparse is not None:
            sparse = _object(sparse)
            patch_count = _integer(sparse.get("count"), "sparse count", 1)
            indices, values = _object(sparse.get("indices")), _object(sparse.get("values"))
            index_type = _integer(indices.get("componentType"), "sparse index type")
            if patch_count > count or index_type not in (5121, 5123, 5125):
                raise invalid("Invalid GLB sparse index table")
            index_fmt, index_width = _COMPONENTS[index_type]
            index_span = self._span(indices.get("bufferView"), indices.get("byteOffset", 0), False,
                                    patch_count, index_width, index_width)
            value_span = self._span(values.get("bufferView"), values.get("byteOffset", 0), False,
                                    patch_count, item_size, width)
            patch = (patch_count, index_fmt, index_span, value_span)
        return fmt * arity, count, span, patch

    def values(self, index: int) -> list[tuple[Any, ...]]:
        if index in self.cache:
            return self.cache[index]
        fmt, count, span, patch = self._layout(_at(self.accessors, index, "accessor"))
        read = struct.Struct("<" + fmt)
        charge_work(count)
        if span:
            first, stride = span
            data = [read.unpack_from(self.buffer, first + i * stride) for i in range(count)]
        else:
            data = [(0,) * len(fmt)] * count
        if patch:
            patch_count, index_fmt, (indices, index_stride), (values, value_stride) = patch
            read_index = struct.Struct("<" + index_fmt)
            previous = -1
            for i in range(patch_count):
                target = read_index.unpack_from(self.buffer, indices + i * index_stride)[0]
                if not previous < target < count:
                    raise invalid("A GLB sparse index is non-increasing or out of range")
                previous = target
                data[target] = read.unpack_from(self.buffer, values + i * value_stride)
        if fmt[0] == "f" and any(not math.isfinite(value) for row in data for value in row):
            raise invalid("The GLB contains a non-finite vertex attribute")
        self.cache[index] = data
        return data

    def image(self, image):
        image = _object(image)
        if "uri" in image:
            raise ModelAssetError("external_model_resource", "Embed PNG or JPEG images in GLB buffer views without URIs")
        mime = image.get("mimeType")
        if mime not in ("image/png", "image/jpeg"):
            raise ModelAssetError("unsupported_model", "GLB textures must be embedded PNG or JPEG images",
                                  reason="texture_format")
        view = _at(self.views, image.get("bufferView"), "texture view")
        start = view.get("byteOffset", 0)
        return mime, self.buffer[start:start + view["byteLength"]]


def _texture_texels(doc, geometry):
    images = [geometry.image(image) for image in _array(doc, "images")]
    samplers = [_object(sampler) for sampler in _array(doc, "samplers")]
    textures = [_object(texture) for texture in _array(doc, "textures")]
    for texture in textures:
        _at(images, texture.get("source"), "texture source")
        if "sampler" in texture:
            _at(samplers, texture["sampler"], "sampler")
    for material in _array(doc, "materials"):
        material = _object(material)
        if material.get("alphaMode", "OPAQUE") not in ("OPAQUE", "MASK", "BLEND"):
            raise invalid("Invalid GLB alpha mode")
        pbr = _object(material.get("pbrMetallicRoughness", {}))
        extensions = _object(material.get("extensions", {}))
        gloss = _object(extensions.get("KHR_materials_pbrSpecularGlossiness", {}))
        for owner, names in ((material, ("normalTexture", "occlusionTexture", "emissiveTexture")),
                             (pbr, ("baseColorTexture", "metallicRoughnessTexture")),
                             (gloss, ("diffuseTexture", "specularGlossinessTexture"))):
            for name in names:
                if name in owner:
                    _at(textures, _object(owner[name]).get("index"), "material texture")
    if not images:
        return 0
    try:
        from PIL import Image
    except ImportError as err:
        raise ModelAssetError("not_ready", "GLB texture validation requires a raster decoder") from err
    texels = 0
    for mime, view in images:
        checkpoint()
        try:
            with Image.open(BytesIO(view), formats=["PNG" if mime == "image/png" else "JPEG"]) as image:
                width, height = image.size
                if max(width, height) > MAX_MODEL_TEXTURE_EDGE:
                    raise limit("texture_edge", MAX_MODEL_TEXTURE_EDGE, "A GLB texture is larger than 2048 pixels on one side")
                texels += width * height
                if texels > MAX_MODEL_TEXELS:
                    raise limit("texture_pixels", MAX_MODEL_TEXELS, "The GLB exceeds its 8 million texel budget")
                if getattr(image, "is_animated", False):
                    raise ModelAssetError("unsupported_model", "Animated GLB textures are unsupported",
                                          reason="texture_animation")
                image.load()
        except (ModelAssetError, InputLimit):
            raise
        except Image.DecompressionBombError as err:
            raise limit("texture_edge", MAX_MODEL_TEXTURE_EDGE, "A GLB texture exceeds the size limit") from err
        except (OSError, ValueError) as err:
            raise invalid("An embedded GLB texture cannot be decoded", reason="invalid_texture") from err
    return texels


def _matrix(node):
    if "matrix" in node:
        matrix = _floats(node["matrix"], 16, "node matrix")
        if (matrix[3], matrix[7], matrix[11], matrix[15]) != (0, 0, 0, 1):
            raise invalid("The GLB contains a non-affine node matrix")
        return matrix
    x, y, z, w = _floats(node.get("rotation", (0, 0, 0, 1)), 4, "node rotation")
    if not math.isclose(x*x+y*y+z*z+w*w, 1, abs_tol=.001):
        raise invalid("A GLB node rotation is not a unit quaternion")
    sx, sy, sz = _floats(node.get("scale", (1, 1, 1)), 3, "node scale")
    tx, ty, tz = _floats(node.get("translation", (0, 0, 0)), 3, "node translation")
    return (
        (1 - 2*y*y - 2*z*z)*sx, (2*x*y + 2*w*z)*sx, (2*x*z - 2*w*y)*sx, 0.,
        (2*x*y - 2*w*z)*sy, (1 - 2*x*x - 2*z*z)*sy, (2*y*z + 2*w*x)*sy, 0.,
        (2*x*z + 2*w*y)*sz, (2*y*z - 2*w*x)*sz, (1 - 2*x*x - 2*y*y)*sz, 0.,
        tx, ty, tz, 1.,
    )


def _multiply(parent, local):
    return tuple(sum(parent[k * 4 + row] * local[column * 4 + k] for k in range(4))
                 for column in range(4) for row in range(4))


def _transform(matrix, vertex):
    return tuple(sum(vertex[k] * matrix[k * 4 + row] for k in range(3)) + matrix[12 + row]
                 for row in range(3))


@dataclass(frozen=True, slots=True)
class Primitive:
    positions: int
    indices: int | None
    triangles: int
    batch: tuple | None
    packets: int


def _primitive(primitive, geometry, materials):
    data = _object(primitive)
    if _array(data, "targets"):
        raise ModelAssetError("unsupported_model", "GLB morph targets are unsupported", reason="static")
    mode = _integer(data.get("mode", 4), "primitive mode")
    if mode not in (4, 5, 6):
        raise ModelAssetError("unsupported_model", "Use triangles for GLB surface geometry", reason="primitive_mode")
    material_id = data.get("material")
    material = _object(_at(materials, data["material"], "material")) if "material" in data else {}
    alpha = material.get("alphaMode", "OPAQUE")
    if alpha not in ("OPAQUE", "MASK", "BLEND"):
        raise invalid("Unsupported GLB material alpha mode")
    attributes = _object(data.get("attributes"))
    position_id = _integer(attributes.get("POSITION"), "POSITION accessor")
    position = _at(geometry.accessors, position_id, "POSITION accessor")
    if position.get("type") != "VEC3" or position.get("componentType") != 5126:
        raise invalid("GLB positions must be finite floating-point triples")
    count = position["count"]
    signature = []
    for semantic, accessor_id in attributes.items():
        attr = _at(geometry.accessors, accessor_id, "vertex accessor")
        if semantic.startswith(("JOINTS_", "WEIGHTS_")) or attr["count"] != count:
            raise invalid("GLB vertex attributes do not match the positions")
        if semantic in _MERGEABLE_ATTRIBUTES and attr["componentType"] == 5126 and not attr.get("normalized"):
            signature.append((semantic, attr["type"]))
    indexed = "indices" in data
    index_id = _integer(data["indices"], "indices accessor") if indexed else None
    if index_id is not None:
        access = _at(geometry.accessors, index_id, "indices")
        if access["type"] != "SCALAR" or access["componentType"] not in (5121, 5123, 5125):
            raise invalid("The GLB index accessor has an invalid format")
        vertex_count = access["count"]
    else:
        vertex_count = count
    triangles = vertex_count // 3 if mode == 4 else vertex_count - 2
    if triangles < 1 or (mode == 4 and vertex_count % 3):
        raise invalid("A GLB primitive does not contain complete triangles")
    if triangles > MAX_MODEL_TRIANGLES:
        raise limit("triangles", MAX_MODEL_TRIANGLES, "The GLB exceeds 100000 triangles")
    # Only triangle lists with identical native float attributes and material can
    # be batched inside the same node. BLEND needs each surface for depth ordering.
    batch = (material_id, indexed, tuple(sorted(signature))) if (
        mode == 4 and alpha != "BLEND" and len(signature) == len(attributes)
    ) else None
    packets = 2 if alpha == "BLEND" and material.get("doubleSided") is True else 1
    return Primitive(position_id, index_id, triangles, batch, packets)


def _scene_bounds(doc, geometry):
    materials = _array(doc, "materials")
    meshes = []
    primitive_count = 0
    for mesh in _array(doc, "meshes"):
        primitives = _array(_object(mesh), "primitives")
        primitive_count += len(primitives)
        if primitive_count > MAX_MODEL_PRIMITIVES:
            raise limit("primitives", MAX_MODEL_PRIMITIVES, "The GLB exceeds 512 source primitives")
        meshes.append([_primitive(primitive, geometry, materials) for primitive in primitives])
    nodes = [_object(node) for node in _array(doc, "nodes")]
    scenes = [_object(scene) for scene in _array(doc, "scenes")]
    selected = _at(scenes, doc.get("scene", 0), "default scene")
    seen: set[int] = set()
    pending = [(_integer(node, "node index"), _IDENTITY, 0) for node in _array(selected, "nodes")]
    bounds_min, bounds_max = [math.inf] * 3, [-math.inf] * 3
    packets = triangles = 0
    while pending:
        node_id, parent, depth = pending.pop()
        if node_id in seen:
            raise invalid("The GLB scene repeats a node in its tree")
        if depth > MAX_MODEL_NODE_DEPTH:
            raise limit("node_depth", MAX_MODEL_NODE_DEPTH, "The GLB contains too many levels of nested nodes")
        seen.add(node_id)
        node = _at(nodes, node_id, "node")
        if "skin" in node or "weights" in node:
            raise ModelAssetError("unsupported_model", "Only static GLB geometry is supported", reason="static")
        world = _multiply(parent, _matrix(node))
        pending.extend((_integer(child, "node index"), world, depth + 1) for child in _array(node, "children"))
        primitives = _at(meshes, node["mesh"], "mesh") if "mesh" in node else []
        batches = set()
        for primitive in primitives:
            if primitive.batch is None or primitive.batch not in batches:
                packets += primitive.packets
            if primitive.batch is not None:
                batches.add(primitive.batch)
            triangles += primitive.triangles
            if triangles > MAX_MODEL_TRIANGLES:
                raise limit("triangles", MAX_MODEL_TRIANGLES, "The GLB exceeds 100000 instanced triangles")
            if packets > MAX_MODEL_PACKETS:
                raise limit("draw_packets", MAX_MODEL_PACKETS, "The GLB exceeds 128 draw packets")
            vertices = geometry.values(primitive.positions)
            indices = None if primitive.indices is None else {row[0] for row in geometry.values(primitive.indices)}
            if indices and max(indices) >= len(vertices):
                raise invalid("A GLB triangle index is outside its vertex table")
            charge_work(len(vertices) if indices is None else len(indices))
            for vertex in vertices if indices is None else (vertices[index] for index in indices):
                point = _transform(world, vertex)
                for axis in range(3):
                    if not math.isfinite(point[axis]):
                        raise invalid("The transformed GLB coordinates are non-finite")
                    bounds_min[axis] = min(bounds_min[axis], point[axis])
                    bounds_max[axis] = max(bounds_max[axis], point[axis])
    if not packets or any(not 0 < high - low < math.inf for low, high in zip(bounds_min, bounds_max, strict=True)):
        raise invalid("The selected GLB scene has no positive three-dimensional bounds", reason="empty_geometry")
    return tuple(bounds_min), tuple(bounds_max), triangles, packets


def validate_model(raw: bytes) -> ModelMetrics:
    try:
        doc, data = _decode(raw)
        _check_features(doc)
        geometry = Geometry(doc, data)
        minimum, maximum, triangles, packets = _scene_bounds(doc, geometry)
        return ModelMetrics(minimum, maximum, triangles, packets, _texture_texels(doc, geometry))
    except OverflowError as err:
        raise invalid("A GLB numeric value exceeds the supported range") from err
    except TypeError as err:
        raise invalid("A GLB field has an invalid type") from err
