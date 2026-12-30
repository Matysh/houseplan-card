"""Extend an immutable v1 furniture package from two verified ZIPs."""
from __future__ import annotations

import argparse
import copy
import io
import tempfile
import zipfile
from pathlib import Path

from build import (
    add_item_metadata, check_item_metadata, digest, encode, manifest_ref, parse_manifest, validate_catalog_model,
)
from custom_components.houseplan.core.furniture_catalog import (
    CatalogStore, MAX_ARCHIVE, catalog_version_key, validate_pointer,
)


# A redrawn model must fit the plans that already hold it (#2108).
KEPT_FIELDS = ("width", "depth", "height", "elevation", "group", "category", "anchor", "front", "hidden")


def check_replacement(symbol: str, old: dict, new: dict) -> None:
    changed = [field for field in KEPT_FIELDS if old.get(field) != new.get(field)]
    if changed:
        raise ValueError(f"{symbol}: a replacement must keep {', '.join(changed)}")
    lost = {slot["key"] for slot in old.get("finishes", [])} - {slot["key"] for slot in new.get("finishes", [])}
    if lost:
        raise ValueError(f"{symbol}: a replacement must keep the finish parts {sorted(lost)}")


def assemble(base: bytes, addition: bytes, notice: bytes, version: str,
             replace: frozenset[str] = frozenset()) -> tuple[dict, bytes, dict]:
    # Verify both ZIPs using the same store as an actual offline installation.
    # A bad manifest, object, duplicate member or path fails before publication.
    with tempfile.TemporaryDirectory(prefix="furniture-extension-") as work:
        store = CatalogStore(Path(work))
        _, old = store.import_archive(base)
        _, new = store.import_archive(addition, activate=False)
        with zipfile.ZipFile(io.BytesIO(base)) as source:
            license_text = source.read("LICENSE.txt")
        base_version, target_version = map(catalog_version_key, (old["version"], version))
        if target_version is None or base_version is None or target_version <= base_version:
            raise ValueError("The new catalog needs a newer official calendar version")
        if old.get("features") != new.get("features") or new.get("aliases"):
            raise ValueError("An extension must preserve the format features and existing aliases")
        conflicts = new["items"].keys() & (old["items"].keys() | old.get("aliases", {}).keys())
        if conflicts - replace:
            raise ValueError(f"Existing model IDs: {sorted(conflicts - replace)}")
        for symbol in sorted(replace):
            if symbol not in old["items"] or symbol not in new["items"]:
                raise ValueError(f"{symbol}: a replacement must be in both packages")
            check_replacement(symbol, old["items"][symbol], new["items"][symbol])
        for sha, row in new["objects"].items():
            if sha in old["objects"] and old["objects"][sha] != row:
                raise ValueError(f"Conflicting object metadata: {sha}")
        for symbol, row in new["items"].items():
            model = store.object_path(row["model"], "glb").read_bytes()
            validate_catalog_model(symbol, model)
        if not notice.strip():
            raise ValueError("Provide the extension's distribution notice")
        items = copy.deepcopy(old["items"] | new["items"])
        # Files that only the replaced models used leave the package; older generations keep their own.
        used = {row[kind] for row in items.values() for kind in ("model", "preview", "mask", "neutral") if kind in row}
        orphaned = {old["items"][symbol][kind] for symbol in replace
                    for kind in ("model", "preview", "mask", "neutral") if kind in old["items"][symbol]} - used
        objects = {sha: row for sha, row in (old["objects"] | new["objects"]).items() if sha not in orphaned}
        manifest = {**old, "version": version, "items": items, "objects": objects}
        add_item_metadata(manifest["items"])
        raw = encode(manifest)
        ref = manifest_ref(parse_manifest(raw), digest(raw))
        for symbol, row in manifest["items"].items():
            check_item_metadata(symbol, row, store.object_path(row["model"], "glb").read_bytes())
        data = io.BytesIO()
        with zipfile.ZipFile(data, "w") as archive:
            def add(name: str, payload: bytes) -> None:
                info = zipfile.ZipInfo(name, (1980, 1, 1, 0, 0, 0))
                archive.writestr(info, payload, compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)

            add("manifest.json", raw)
            add("LICENSE.txt", license_text.rstrip() + b"\n\n" + notice.rstrip() + b"\n")
            for sha, row in sorted(manifest["objects"].items()):
                path = store.object_path(sha, row["kind"])
                add(f"objects/{path.name}", path.read_bytes())
        pack = data.getvalue()
        pointer = {**ref, "archive": {"sha256": digest(pack), "bytes": len(pack)}}
        validate_pointer(encode(pointer))
        # Also exercise a complete ZIP import followed by the actual transition
        # from old to new in the same store. No saved pre-existing ID is remapped.
        with tempfile.TemporaryDirectory(prefix="furniture-offline-") as verify:
            fresh = CatalogStore(Path(verify))
            old_ref, _ = fresh.import_archive(base)
            new_ref, _ = fresh.import_archive(pack, ref)
            if fresh.active()[0] != new_ref or fresh.read_manifest(old_ref) != old:
                raise ValueError("Catalog update did not preserve the old generation")
        return pointer, pack, manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    for path in ("base", "addition", "notice", "output"):
        parser.add_argument(path, type=Path)
    parser.add_argument("--version", required=True)
    parser.add_argument("--replace", action="append", default=[], metavar="SYMBOL",
                        help="take this published model from the addition; repeat for several")
    args = parser.parse_args()
    for path in (args.base, args.addition):
        if not 1 <= path.stat().st_size <= MAX_ARCHIVE:
            raise ValueError(f"Package outside catalog size budget: {path.name}")
    pointer, pack, manifest = assemble(
        args.base.read_bytes(), args.addition.read_bytes(), args.notice.read_bytes(), args.version,
        frozenset(args.replace),
    )
    args.output.mkdir(parents=True, exist_ok=False)
    (args.output / "catalog.zip").write_bytes(pack)
    (args.output / "recommendation.json").write_bytes(encode(pointer))
    print(f"{pointer['version']}: {len(manifest['items'])} items, {len(manifest['objects'])} objects, {len(pack)} bytes")
    print(f"Manifest {pointer['sha256']}, ZIP {pointer['archive']['sha256']}")


if __name__ == "__main__":
    main()
