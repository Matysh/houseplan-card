"""The offline catalog build: colors, lamp and seat metadata, and the derived wall tracks."""
import io
import json
import struct
import sys
import zipfile
from pathlib import Path

import pytest
from PIL import Image

from custom_components.houseplan.core.furniture_catalog import digest, encode, parse_manifest

TOOLS = Path(__file__).resolve().parents[1] / "tools/furniture-catalog"
# The scripts import each other by bare name; neither the path nor those names outlive this block.
with pytest.MonkeyPatch.context() as scripts:
    scripts.syspath_prepend(str(TOOLS))
    from build import add_item_metadata, check_item_metadata, validate_catalog_model
    from extend import assemble
    from wall_tracks import COPIES, HEADS, addition, derive, joint_of, swivel
for name in ("build", "extend", "wall_tracks"):
    sys.modules.pop(name)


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


PARTS = ("furn.body", "furn.fittings", "furn.trim", "furn.lights")


def track():
    """A track in the layout of the published model: a rail under the ceiling and three heads."""
    boxes = [(0, (-.71, .22, -.02), (.71, .25, .02))]
    for x in HEADS:
        boxes += [(1, (x - .03, .02, 0), (x + .03, .09, .06)), (2, (x - .02, .03, 0), (x + .02, .07, .05)),
                  (3, (x - .02, .01, .04), (x + .02, .03, .08))]
    data, views, accessors, primitives = bytearray(), [], [], []
    for part, low, high in boxes:
        corners = [[(low, high)[bit >> axis & 1][axis] for axis in range(3)] for bit in range(8)]
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        points = [corners[i] for a, b, c, d in faces for i in (a, b, c, a, c, d)]
        for rows in (points, [(0, 1, 0)] * len(points)):
            views.append({"buffer": 0, "byteOffset": len(data), "byteLength": 12 * len(rows)})
            accessor = {"bufferView": len(views) - 1, "componentType": 5126, "type": "VEC3", "count": len(rows)}
            if rows is points:
                accessor |= {"min": list(low), "max": list(high)}
            accessors.append(accessor)
            data += b"".join(struct.pack("<3f", *row) for row in rows)
        primitives.append({"attributes": {"POSITION": len(accessors) - 2, "NORMAL": len(accessors) - 1}, "material": part})
    doc = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
           "materials": [{"name": name} for name in PARTS], "meshes": [{"primitives": primitives}],
           "buffers": [{"byteLength": len(data)}], "bufferViews": views, "accessors": accessors}
    head = json.dumps(doc).encode()
    head += b" " * (-len(head) % 4)
    return (struct.pack("<4sIIII", b"glTF", 2, 28 + len(head) + len(data), len(head), 0x4E4F534A)
            + head + struct.pack("<II", len(data), 0x004E4942) + data)


def package(items, version):
    """``items`` maps a symbol to its GLB and fields; the rest is a valid catalog row."""
    files, objects, rows = {}, {}, {}
    image = io.BytesIO()
    Image.new("RGBA", (2, 2), "#96a4b8").save(image, "WEBP", lossless=True)

    def add(data, kind, **extra):
        objects[digest(data)] = {"kind": kind, "bytes": len(data), **extra}
        files[f"objects/{digest(data)}.{kind}"] = data
        return digest(data)

    for symbol, (glb, fields) in items.items():
        rows[symbol] = {
            "name": {"en": symbol, "ru": symbol}, "group": "furniture", "category": "lighting", "width": 142, "depth": 22,
            "height": 25, "elevation": 255, "anchor": "base-center", "front": "positive-z",
            "fallback": [{"x": 0, "y": 0, "w": 1, "h": 1, "radius": 0, "bottom": 0, "top": 25}],
            "model": add(glb, "glb", model=validate_catalog_model(symbol, glb)), "preview": add(image.getvalue(), "webp"),
            **fields}
    raw = encode({"format": 1, "version": version, "features": ["material-finishes"], "items": rows, "objects": objects})
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        for name, payload in {**files, "manifest.json": raw, "LICENSE.txt": b"terms"}.items():
            archive.writestr(name, payload)
    return data.getvalue()


def test_wall_tracks_join_the_catalog_with_lamp_metadata():
    base = package({"light_track": (track(), {})}, "2026.12.22.1")
    _, pack, manifest = assemble(base, addition(base), b"derived", "2026.12.29.1")
    assert set(manifest["items"]) == {"light_track", *COPIES}
    assert manifest["items"]["light_track"]["light"]["mount"] == "ceiling"
    old = json.loads(zipfile.ZipFile(io.BytesIO(base)).read("manifest.json"))
    # The published track keeps its objects: an update downloads the two new models only.
    assert old["objects"].items() <= manifest["objects"].items()
    for symbol, copy in COPIES.items():
        item = manifest["items"][symbol]
        assert item["light"]["mount"] == "wall" and item["elevation"] == copy["elevation"]
        axis = item["light"]["axis"]
        assert axis[1] < 0 < axis[2]
    assert manifest["items"]["light_track_wall"]["width"] == manifest["items"]["light_track_wall_vertical"]["height"] == 142
    assert parse_manifest(zipfile.ZipFile(io.BytesIO(pack)).read("manifest.json")) == manifest


@pytest.mark.parametrize("symbol", COPIES)
def test_wall_track_lights_follow_the_swivelled_heads(symbol):
    metadata = json.loads((TOOLS / "item-metadata.json").read_bytes())
    source, light = metadata["light_track"]["light"], metadata[symbol]["light"]
    turn, aside = COPIES[symbol]["turn"], COPIES[symbol]["aside"]
    _, shift = derive(track(), turn, aside)
    assert turn(swivel(aside, source["axis"])) == pytest.approx(light["axis"], abs=1e-4)
    head = turn(swivel(aside, source["source"], joint_of(source["source"])))
    # The middle head stays on the axis of the rail; heights and depths differ with the fixture's bounds.
    assert head[0] + shift[0] == pytest.approx(light["source"][0], abs=.03)


def test_metadata_covers_every_lamp_and_seat():
    metadata = json.loads((TOOLS / "item-metadata.json").read_bytes())
    lamps = {symbol for symbol, row in metadata.items() if "light" in row}
    assert len(lamps) == 16 and {symbol for symbol in lamps if metadata[symbol]["light"]["mount"] == "wall"} == {
        "light_wall", "light_wall_spot", "light_track_wall", "light_track_wall_vertical"}
    items = {"chair": {"category": "chair"}, "unknown": {"category": "sofa"}}
    add_item_metadata(items)
    check_item_metadata("chair", items["chair"], b"")
    with pytest.raises(ValueError, match="unknown.*surface_cm"):
        check_item_metadata("unknown", items["unknown"], b"")


def test_glow_must_name_a_material_of_the_model():
    light = {"glow": ["furn.lights"]}
    check_item_metadata("light_track", {"category": "lighting", "light": light}, track())
    with pytest.raises(ValueError, match=r"light_track.*furn\.shade"):
        check_item_metadata("light_track", {"category": "lighting", "light": {"glow": ["furn.shade"]}}, track())
