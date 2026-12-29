"""Derive the two wall tracks (#1778) from the published ceiling track, as an extension package.

The ceiling side of the track goes to the wall, and its three heads are swivelled on their
stems to look into the room and down. The output is the ``addition`` ZIP of ``extend.py``.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import struct
import zipfile
from pathlib import Path

from build import digest, encode, parse_manifest, validate_catalog_model

SOURCE = "light_track"
VIEWS = Path(__file__).with_name("wall-tracks")
# The heads of the source model: where they join their stems, and below which height each part starts.
HEADS, JOINT = (-.52, 0, .52), (.13, -.0235)
HEAD_TOP = {"furn.body": .19, "furn.fittings": .1, "furn.trim": .08, "furn.lights": 1}
SIN, COS = math.sin(math.radians(25)), math.cos(math.radians(25))
COPIES = {
    "light_track_wall": {
        "turn": lambda p: (-p[0], -p[2], -p[1]), "aside": False, "elevation": 200,
        "name": {"en": "Wall track, horizontal", "ru": "Настенный трек, горизонтальный"}},
    "light_track_wall_vertical": {
        "turn": lambda p: (p[2], -p[0], -p[1]), "aside": True, "elevation": 90,
        "name": {"en": "Wall track, vertical", "ru": "Настенный трек, вертикальный"}},
}


def swivel(aside: bool, point, joint=(0, 0, 0)):
    """Tilt a head to the floor of a horizontal track; ``aside`` also turns it a quarter about its stem."""
    dx, dy, dz = (a - b for a, b in zip(point, joint, strict=True))
    down, out = dy * COS + dz * SIN, dz * COS - dy * SIN
    return ((joint[0] + out, joint[1] + down, joint[2] - dx) if aside
            else (point[0], joint[1] + down, joint[2] + out))


def joint_of(point):
    return min(HEADS, key=lambda x: abs(x - point[0])), *JOINT


def derive(source: bytes, turn, aside: bool):
    """Return the GLB with its base centre at the origin and the shift that put it there."""
    data = bytearray(source)
    length = struct.unpack_from("<I", data, 12)[0]
    doc, start = json.loads(data[20:20 + length]), 28 + length

    def rows(index):
        accessor = doc["accessors"][index]
        view = doc["bufferViews"][accessor["bufferView"]]
        if accessor["componentType"] != 5126 or view.get("byteStride", 12) != 12:
            raise ValueError("Unexpected track model layout")
        at = start + view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        return accessor, [at + 12 * i for i in range(accessor["count"])]

    if any(key in node for node in doc["nodes"] for key in ("matrix", "rotation", "scale", "translation")):
        raise ValueError("Unexpected track model transform")
    positions = {}
    for mesh in doc["meshes"]:
        for part in mesh["primitives"]:
            top = HEAD_TOP[doc["materials"][part["material"]]["name"]]
            index = part["attributes"]["POSITION"]
            accessor, places = rows(index)
            _, normals = rows(part["attributes"]["NORMAL"])
            moved = []
            for at, normal_at in zip(places, normals, strict=True):
                point, normal = struct.unpack_from("<3f", data, at), struct.unpack_from("<3f", data, normal_at)
                if point[1] < top:
                    point, normal = swivel(aside, point, joint_of(point)), swivel(aside, normal)
                moved.append(turn(point))
                struct.pack_into("<3f", data, normal_at, *turn(normal))
            positions[index] = accessor, places, moved
    every = [point for _, _, moved in positions.values() for point in moved]
    low, high = ([edge(point[axis] for point in every) for axis in range(3)] for edge in (min, max))
    shift = (-(low[0] + high[0]) / 2, -low[1], -(low[2] + high[2]) / 2)
    for accessor, places, moved in positions.values():
        for at, point in zip(places, moved, strict=True):
            struct.pack_into("<3f", data, at, *(a + b for a, b in zip(point, shift, strict=True)))
        stored = [struct.unpack_from("<3f", data, at) for at in places]
        accessor["min"], accessor["max"] = ([edge(p[axis] for p in stored) for axis in range(3)] for edge in (min, max))
    head = json.dumps(doc, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    rest = bytes(data[20 + length:])
    return (struct.pack("<4sIIII", b"glTF", 2, 20 + len(head) + len(rest), len(head), 0x4E4F534A) + head + rest), shift


def addition(base: bytes) -> bytes:
    files: dict[str, bytes] = {}
    objects: dict[str, dict] = {}
    items: dict[str, dict] = {}

    def add(data: bytes, kind: str, **extra) -> str:
        sha = digest(data)
        objects[sha], files[f"objects/{sha}.{kind}"] = {"kind": kind, "bytes": len(data), **extra}, data
        return sha

    with zipfile.ZipFile(io.BytesIO(base)) as package:
        manifest = parse_manifest(package.read("manifest.json"))
        source = manifest["items"][SOURCE]
        original = package.read(f"objects/{source['model']}.glb")
    for symbol, copy in COPIES.items():
        glb, _ = derive(original, copy["turn"], copy["aside"])
        metrics = validate_catalog_model(symbol, glb)
        width, height, depth = (round(100 * (b - a)) for a, b in zip(metrics["min"], metrics["max"], strict=True))
        items[symbol] = {
            **{key: value for key, value in source.items() if key not in ("neutral", "light")},
            "name": copy["name"], "width": width, "depth": depth, "height": height, "elevation": copy["elevation"],
            "fallback": [{**source["fallback"][0], "top": height}],
            "model": add(glb, "glb", model=metrics),
            "preview": add((VIEWS / f"{symbol}.webp").read_bytes(), "webp"),
            "mask": add((VIEWS / f"{symbol}.png").read_bytes(), "png"),
        }
    raw = encode({"format": 1, "version": "wall-tracks", "features": manifest["features"],
                  "items": items, "objects": objects})
    parse_manifest(raw)
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as archive:
        for name, payload in sorted({**files, "manifest.json": raw}.items()):
            archive.writestr(zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0)), payload,
                             compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    return data.getvalue()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("base", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_bytes(addition(args.base.read_bytes()))


if __name__ == "__main__":
    main()
