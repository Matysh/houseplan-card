"""The offline catalog must reject unit floats truncated to normalized integers."""
import json
import runpy
import struct
from pathlib import Path

import pytest

BUILDER = Path(__file__).resolve().parents[1] / "tools/furniture-catalog/build.py"
validate_catalog_model = runpy.run_path(str(BUILDER))["validate_catalog_model"]


def triangle(component, color):
    # Interleave colors with positions and use both view and accessor offsets.
    fmt = {5121: "B", 5123: "H", 5126: "f"}[component] * len(color)
    stride = (12 + struct.calcsize(fmt) + 3) & ~3
    data = bytearray(4 + 3 * stride)
    for i, point in enumerate(((0, 0, 0), (1, 0, 0), (0, 1, 1))):
        struct.pack_into("<3f" + fmt, data, 4 + stride * i, *point, *color)
    doc = {
        "asset": {"version": "2.0"}, "scene": 0,
        "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
        "materials": [{"name": "furn.screen"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "COLOR_0": 1}, "material": 0}]}],
        "buffers": [{"byteLength": len(data)}],
        "bufferViews": [{"buffer": 0, "byteOffset": 4, "byteLength": 3 * stride, "byteStride": stride}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "type": "VEC3", "count": 3},
            {"bufferView": 0, "byteOffset": 12, "componentType": component,
             "type": f"VEC{len(color)}", "count": 3, "normalized": component != 5126},
        ],
    }
    encoded = json.dumps(doc).encode()
    encoded += b" " * (-len(encoded) % 4)
    return (struct.pack("<4sIIII", b"glTF", 2, 28 + len(encoded) + len(data), len(encoded), 0x4E4F534A)
            + encoded + struct.pack("<II", len(data), 0x004E4942) + data)


@pytest.mark.parametrize(("component", "color"), [
    (5121, (1, 1, 1, 1)), (5121, (0, 0, 0, 1)), (5121, (1, 0, 1, 255)), (5123, (0, 1, 0)),
])
def test_bad_export_names_the_part(component, color):
    with pytest.raises(ValueError, match=r"computer_desktop.*primitive 0.*furn\.screen.*COLOR_0"):
        validate_catalog_model("computer_desktop", triangle(component, color))


@pytest.mark.parametrize(("component", "color"), [
    (5121, (0, 0, 0, 255)), (5121, (218, 218, 218, 255)), (5123, (65535, 0, 1)), (5126, (1, 1, 1, 1)),
])
def test_valid_vertex_colors(component, color):
    validate_catalog_model("computer_desktop", triangle(component, color))
