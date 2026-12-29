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
    digest,
    encode,
    manifest_ref,
    parse_manifest,
    validate_object,
)
from custom_components.houseplan.core.model_assets import Geometry, _decode, validate_model  # noqa: E402


def validate_catalog_model(symbol: str, raw: bytes) -> dict:
    metrics = validate_model(raw)
    # Catalog-specific export check. User uploads keep the regular glTF rules.
    doc, buffer = _decode(raw)
    geometry = Geometry(doc, buffer)
    for mesh_index, mesh in enumerate(doc["meshes"]):
        for part, primitive in enumerate(mesh["primitives"]):
            index = primitive["attributes"].get("COLOR_0")
            if index is None:
                continue
            accessor = geometry.accessors[index]
            component = accessor["componentType"]
            if component not in (5121, 5123) or not accessor.get("normalized"):
                continue
            # Geometry.values returns stored integers, before the GPU divides
            # by 255 or 65535. An exporter can truncate unit floats to 0/1.
            colors = geometry.values(index)
            rgb_max = max(max(row[:3]) for row in colors)
            if rgb_max == 1 or (rgb_max == 0 and len(colors[0]) == 4 and max(row[3] for row in colors) == 1):
                material = (doc["materials"][primitive["material"]].get("name")
                            if "material" in primitive else None)
                maximum = 255 if component == 5121 else 65535
                raise ValueError(
                    f"{symbol}: mesh {mesh_index}, primitive {part} ({material or 'unnamed'}): "
                    f"normalized COLOR_0 looks truncated to 0/1. Scale colors to 0..{maximum} "
                    "before rounding or use floating-point colors."
                )
    return metrics.wire()


# A lamp set on a seat stands on the cushion, not on the back of the model (#1778).
SEAT_CATEGORIES = {"chair", "armchair", "sofa", "bench"}


def add_item_metadata(items: dict[str, dict]) -> None:
    """Lamp descriptions and seat heights, authored once for every generation of the catalog."""
    metadata = json.loads(Path(__file__).with_name("item-metadata.json").read_bytes())
    for symbol, fields in metadata.items():
        if symbol in items:
            items[symbol].update(fields)


def check_item_metadata(symbol: str, item: dict, raw: bytes) -> None:
    """What a manifest reader cannot see: the parts inside the GLB and the seats without a height."""
    if light := item.get("light"):
        doc, _ = _decode(raw)
        missing = set(light["glow"]) - {material.get("name") for material in doc.get("materials", [])}
        if missing:
            raise ValueError(f"{symbol}: glow names missing materials {sorted(missing)}")
    if item["category"] in SEAT_CATEGORIES and "surface_cm" not in item:
        raise ValueError(f"{symbol}: a seat needs surface_cm, the height of its cushion")


def dimensions_match(metrics, row: dict) -> bool:
    return all(abs(100 * (metrics.maximum[axis] - metrics.minimum[axis]) - row[field]) <= .05
               for axis, field in ((0, "width"), (2, "depth"), (1, "height")))


def model_bytes(symbol: str, row: dict, normalized: Path, compact: Path | None) -> bytes:
    detailed = (normalized / f"{symbol}.glb").read_bytes()
    bounds = validate_model(detailed)
    if not dimensions_match(bounds, row):
        raise ValueError(f"{symbol} changed its GLB bounds")
    if compact is None:
        return detailed
    candidate = (compact / f"{symbol}.glb").read_bytes()
    optimized = validate_model(candidate)
    if (dimensions_match(optimized, row) and all(abs(a - b) <= .0005
        for a, b in zip((*bounds.minimum, *bounds.maximum), (*optimized.minimum, *optimized.maximum), strict=True))):
        return candidate
    return detailed


def build(archive_path: Path, normalized: Path, output: Path, version: str, compact: Path | None = None,
          *, detailed: bool = False, license_path: Path | None = None) -> None:
    if detailed and license_path is None:
        raise ValueError("The detailed catalog requires an explicit license file")
    base = json.loads((ROOT / "assets/furniture/houseplan-0.4.1/pack.json").read_bytes())
    builtins = {item["id"]: item for item in base["symbols"]}
    names = json.loads(Path(__file__).with_name("detailed-names.json").read_bytes()) if detailed else {}
    placements = json.loads(Path(__file__).with_name("category-overrides.json").read_bytes())
    files: dict[str, bytes] = {}
    objects: dict[str, dict] = {}
    items: dict[str, dict] = {}

    def add(data: bytes, kind: str) -> str:
        sha = digest(data)
        row = {"kind": kind, "bytes": len(data)}
        if kind == "glb":
            row["model"] = validate_catalog_model(symbol, data)
        validate_object(data, sha, row)
        objects[sha] = row
        files[f"objects/{sha}.{kind}"] = data
        return sha

    with zipfile.ZipFile(archive_path) as source:
        catalog = json.loads(source.read("catalog.json"))
        required = {*builtins, "desk_mounted", "desk_corner_mounted", "computer_tower"}
        if not required.issubset(catalog):
            raise ValueError("The release must retain all stock pieces and workstation variants")
        symbols_by_asset = {row["sha256"]: symbol for symbol, row in catalog.items()} if detailed else {}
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
            if detailed:
                direct = source.read(row["glb"])
                if digest(direct) != row["sha256"]:
                    raise ValueError(f"{symbol} changed its source asset")
                model = add(direct, "glb")
            else:
                model = add(model_bytes(symbol, row, normalized, compact), "glb")
            item = {field: row[field] for field in ("width", "depth", "height", "elevation")}
            section = row.get("section")
            if section == "rugs":
                section = "rug"
            family = row.get("stair_set", {}).get("family", symbol)
            name = names.get(symbol) or names.get(family) or row.get("name_en") or (source_symbol or {}).get("name_en")
            if not name:
                raise ValueError(f"Missing English name: {symbol}")
            item.update({
                "name": {"ru": row["name"], "en": name},
                "group": "other" if row.get("group") == "extras" else row.get("group") or (source_symbol or {})["group"],
                "category": section or row.get("category") or (source_symbol or {}).get("menu_icon") or "furniture",
                "hidden": (row.get("show_in_catalog", True) is False) if detailed
                else row.get("hidden", symbol in required and symbol not in builtins),
                "anchor": "base-center", "front": "positive-z",
                "model": model,
                "fallback": [{"x": 0, "y": 0, "w": 1, "h": 1, "radius": .06,
                              "bottom": row["elevation"], "top": row["elevation"] + row["height"]}],
                "preview": add(source.read(row["views"]["base"]), "webp"),
            })
            item.update(placements.get(symbol, {}))
            if row["views"].get("mask"):
                item["mask"] = add(source.read(row["views"]["mask"]), "png")
            if detailed:
                if slots := row["views"].get("slots"):
                    item["finishes"] = slots
                if neutral := row["views"].get("neutral"):
                    item["neutral"] = add(source.read(neutral), "webp")
                if family == symbol and (stairs := row.get("stair_set")):
                    item["stair_variants"] = {
                        side: symbols_by_asset[variant["asset"]] for side, variant in stairs["members"].items()
                    }
            items[symbol] = item
        license_text = license_path.read_bytes() if license_path else source.read("LICENSE-furniture.txt")
    if detailed:
        add_item_metadata(items)
        for symbol, item in items.items():
            check_item_metadata(symbol, item, files[f"objects/{item['model']}.glb"])
    manifest = {"format": 1, "version": version, "items": items, "objects": objects,
                "aliases": {"cactus": "exercise"}}
    if detailed:
        manifest["features"] = ["material-finishes"]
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
    pointer = "latest-material-finishes.json" if detailed else "latest.json"
    files[pointer] = encode({**ref, "archive": {"sha256": archive_hash, "bytes": len(archive_bytes)}})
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
    parser.add_argument("--compact", type=Path, help="Prefer compact models that keep the original bounds")
    parser.add_argument("--detailed", action="store_true", help="Keep authored materials and publish the enhanced pointer")
    parser.add_argument("--license", type=Path, dest="license_path", help="License and attribution document to include in the ZIP")
    args = parser.parse_args()
    build(args.owner_zip, args.normalized_glbs, args.output, args.version, args.compact,
          detailed=args.detailed, license_path=args.license_path)


if __name__ == "__main__":
    main()
