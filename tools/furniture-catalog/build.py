"""Build the independent catalog from an owner export and processed GLBs."""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from custom_components.houseplan.core.furniture_catalog import (  # noqa: E402
    digest, encode, manifest_ref, parse_manifest, validate_object,
)
from custom_components.houseplan.core.model_assets import validate_model  # noqa: E402


def build(archive_path: Path, normalized: Path, output: Path, version: str) -> None:
    base = json.loads((ROOT / "assets/furniture/houseplan-0.4.1/pack.json").read_bytes())
    builtins = {item["id"]: item for item in base["symbols"]}
    files: dict[str, bytes] = {}
    objects: dict[str, dict] = {}
    items: dict[str, dict] = {}

    def add(data: bytes, kind: str) -> str:
        sha = digest(data)
        row = {"kind": kind, "bytes": len(data)}
        if kind == "glb":
            row["model"] = validate_model(data).wire()
        validate_object(data, sha, row)
        objects[sha] = row
        files[f"objects/{sha}.{kind}"] = data
        return sha

    with zipfile.ZipFile(archive_path) as source:
        catalog = json.loads(source.read("catalog.json"))
        required = {*builtins, "desk_mounted", "desk_corner_mounted", "computer_tower"}
        if not required.issubset(catalog):
            raise ValueError("The release must retain all stock pieces and workstation variants")
        for symbol, row in catalog.items():
            if not re.fullmatch(r"[a-z0-9_]{1,32}", symbol):
                raise ValueError("Invalid catalog symbol")
            legacy = symbol.removesuffix("_mounted") if symbol.endswith("_mounted") else symbol
            if symbol == "computer_tower":
                legacy = "computer"
            source_symbol = builtins.get(legacy)
            expected = builtins.get(symbol)
            if expected and (row["width"], row["depth"]) != (expected["width_cm"], expected["depth_cm"]):
                raise ValueError(f"{symbol} changed its footprint")
            model = add((normalized / f"{symbol}.glb").read_bytes(), "glb")
            metrics = objects[model]["model"]
            actual = [100 * (metrics["max"][axis] - metrics["min"][axis]) for axis in (0, 2, 1)]
            if any(abs(a - row[field]) > .05 for a, field in zip(actual, ("width", "depth", "height"), strict=True)):
                raise ValueError(f"{symbol} changed its GLB bounds")
            item = {field: row[field] for field in ("width", "depth", "height", "elevation")}
            item.update({
                "name": {"ru": row["name"], "en": row.get("name_en") or (source_symbol or {})["name_en"]},
                "group": row.get("group") or (source_symbol or {})["group"],
                "category": row.get("category") or (source_symbol or {})["menu_icon"],
                "hidden": row.get("hidden", symbol in required and symbol not in builtins),
                "anchor": "base-center", "front": "positive-z",
                "model": model,
                "fallback": [{"x": 0, "y": 0, "w": 1, "h": 1, "radius": .06,
                              "bottom": row["elevation"], "top": row["elevation"] + row["height"]}],
                "preview": add(source.read(row["views"]["base"]), "webp"),
            })
            if row["views"].get("mask"):
                item["mask"] = add(source.read(row["views"]["mask"]), "png")
            items[symbol] = item
        license_text = source.read("LICENSE-furniture.txt")
    manifest = {"format": 1, "version": version, "items": items, "objects": objects,
                "aliases": {"cactus": "exercise"}}
    raw = encode(manifest)
    parse_manifest(raw)
    ref = manifest_ref(manifest, digest(raw))
    pack = io.BytesIO()
    with zipfile.ZipFile(pack, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in sorted({**files, "manifest.json": raw, "LICENSE.txt": license_text}.items()):
            info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            archive.writestr(info, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    archive_bytes = pack.getvalue()
    archive_hash = hashlib.sha256(archive_bytes).hexdigest()
    files[f"packages/{archive_hash}.zip"] = archive_bytes
    files[f"manifests/{ref['sha256']}.json"] = raw
    files["latest.json"] = encode({**ref, "archive": {"sha256": archive_hash, "bytes": len(archive_bytes)}})
    for name, data in files.items():
        path = output / "v1" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    print(f"{len(items)} models, {len(objects)} content objects, ZIP {len(archive_bytes)} bytes, manifest {ref['sha256']}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("owner_zip", type=Path)
    parser.add_argument("normalized_glbs", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("version")
    args = parser.parse_args()
    build(args.owner_zip, args.normalized_glbs, args.output, args.version)


if __name__ == "__main__":
    main()
