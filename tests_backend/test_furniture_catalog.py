"""Stock furniture packages, retries and plan transfer references."""
import asyncio
import copy
import io
import zipfile
from time import time
from types import SimpleNamespace

import pytest

# FurnitureCatalog is an HA service for every test in this module (#436).
pytest.importorskip("homeassistant")

from PIL import Image
from test_house_archive import PNG, document
from test_model_assets import VERTICES, glb

from custom_components.houseplan.core import house_archive
from custom_components.houseplan.core.furniture_catalog import (
    CatalogError, CatalogStore, digest, encode, manifest_ref, parse_manifest,
)
from custom_components.houseplan.core.house_prefix import canonical_prefix
from custom_components.houseplan.core.model_assets import validate_model
from custom_components.houseplan.furniture_catalog import FurnitureCatalog

def preview_bytes():
    buffer = io.BytesIO()
    Image.new("RGBA", (2, 2), "#96a4b8").save(buffer, "WEBP", lossless=True)
    return buffer.getvalue()


def catalog(version="first"):
    model = glb(lambda _: None, *VERTICES)
    preview = preview_bytes()
    model_hash, preview_hash = digest(model), digest(preview)
    item = {
        "name": {"en": "Chair", "ru": "Chair"}, "group": "furniture", "category": "chair",
        "width": 200, "depth": 100, "height": 200, "elevation": 0, "model": model_hash,
        "preview": preview_hash, "anchor": "base-center", "front": "positive-z",
        "fallback": [{"x": 0, "y": 0, "w": 1, "h": 1, "radius": 0, "bottom": 0, "top": 200}],
    }
    manifest = {"format": 1, "version": version, "items": {"chair": item},
                "objects": {model_hash: {"bytes": len(model), "kind": "glb", "model": validate_model(model).wire()},
                            preview_hash: {"bytes": len(preview), "kind": "webp"}}}
    return manifest, {f"objects/{model_hash}.glb": model, f"objects/{preview_hash}.webp": preview}


def archive(manifest, files):
    output = io.BytesIO()
    with zipfile.ZipFile(output, "w") as package:
        package.writestr("manifest.json", encode(manifest))
        for name, content in files.items():
            package.writestr(name, content)
    return output.getvalue()


def pointer(manifest, package):
    return {**manifest_ref(manifest, digest(encode(manifest))),
            "archive": {"bytes": len(package), "sha256": digest(package)}}


def test_pack_validates_objects_and_keeps_last_version_on_corruption(tmp_path):
    store = CatalogStore(tmp_path)
    manifest, files = catalog()
    ref, decoded = store.import_archive(archive(manifest, files))
    assert manifest == decoded and store.active() == (ref, manifest)
    second = copy.deepcopy(manifest)
    second["version"] = "second"
    corrupted = {name: bytes(len(content)) for name, content in files.items()}
    with pytest.raises(CatalogError, match="object_integrity"):
        store.import_archive(archive(second, corrupted))
    assert store.active() == (ref, manifest)
    row = next(row for row in second["objects"].values() if row["kind"] == "glb")
    row["model"]["triangles"] = 9001
    with pytest.raises(CatalogError, match="model_budget"):
        parse_manifest(encode(second))



def test_detailed_manifest_checks_materials_and_rail_references():
    manifest, _ = catalog()
    manifest["features"] = ["material-finishes"]
    item = manifest["items"]["chair"]
    mask = "1" * 64
    manifest["objects"][mask] = {"kind": "png", "bytes": 1}
    item["mask"] = mask
    item["finishes"] = [{"key": "furn.seat", "color": "#223344", "surface": "fabric", "pattern": "linen"}]
    item["stair_variants"] = {"left": "chair", "right": "right", "both": "both", "none": "none"}
    for side in ("right", "both", "none"):
        manifest["items"][side] = {key: value for key, value in item.items() if key != "stair_variants"}
        manifest["items"][side]["hidden"] = True
    assert parse_manifest(encode(manifest)) == manifest
    corrupt = copy.deepcopy(manifest)
    corrupt["items"]["chair"]["finishes"].append({"key": "furn.seat", "color": "#ff0000"})
    with pytest.raises(CatalogError, match="invalid_finishes"):
        parse_manifest(encode(corrupt))
    item["stair_variants"]["right"] = "missing"
    with pytest.raises(CatalogError, match="invalid_stair_variants"):
        parse_manifest(encode(manifest))

def test_house_v2_references_catalog_and_keeps_user_bytes(tmp_path):
    store = CatalogStore(tmp_path / "catalog")
    manifest, files = catalog()
    ref, _ = store.import_archive(archive(manifest, files))
    source = document()
    assert store.for_document(source) == []
    source["payload"]["config"]["spaces"][0]["decor"].append({
        "kind": "furniture", "symbol": "chair", "id": "test-chair", "x": .1, "y": .1, "w": .1, "h": .1,
    })
    path = tmp_path / "plan.zip"
    meta = house_archive.build_archive(path, source, lambda _: (PNG, ".png"), catalog_refs=store.for_document(source))
    assert meta["furniture_catalogs"] == [ref]
    assert path.read_bytes().startswith(canonical_prefix(2))
    restored = house_archive.read_archive(path)
    assert restored.manifest == meta
    assert len(meta["blobs"]) == 1
    with zipfile.ZipFile(path) as output:
        assert set(output.namelist()) == {"mimetype", "manifest.json", "document.json", *meta["blobs"]}


@pytest.mark.asyncio
async def test_two_viewers_share_initial_zip_and_updates_download_only_new_hashes(tmp_path):
    async def executor(func, *args):
        return await asyncio.to_thread(func, *args)

    hass = SimpleNamespace(config=SimpleNamespace(path=lambda path: str(tmp_path / path)),
                           async_add_executor_job=executor, async_create_task=lambda task, _: asyncio.create_task(task))
    service = FurnitureCatalog(hass)
    manifest, files = catalog()
    package = archive(manifest, files)
    metadata = pointer(manifest, package)
    responses = {"latest.json": encode(metadata), f"packages/{metadata['archive']['sha256']}.zip": package}
    requests = []

    async def download(path, _limit, *, optional=False, **_kwargs):
        requests.append(path)
        if optional and path not in responses:
            return None, None
        return responses[path], "etag"

    service._get = download
    await service.initialize()
    service.start()
    first = service.job
    service.start()
    assert service.job is first
    await first
    assert requests == ["latest-material-finishes.json", "latest.json", f"packages/{metadata['archive']['sha256']}.zip"]
    assert service.active[0]["version"] == "first"
    assert service.etag_source == "latest.json"
    newer = copy.deepcopy(manifest)
    newer["version"] = "second"
    newer["features"] = ["material-finishes"]
    new_model = glb(lambda _: None, *(value * 1.1 for value in VERTICES))
    new_hash = digest(new_model)
    row = {"bytes": len(new_model), "kind": "glb", "model": validate_model(new_model).wire()}
    newer["objects"][new_hash] = row
    newer["items"]["new_chair"] = {**newer["items"]["chair"], "model": new_hash, "future_note": "ignored"}
    new_package = archive(newer, {**files, f"objects/{new_hash}.glb": new_model})
    metadata = pointer(newer, new_package)
    responses = {"latest-material-finishes.json": encode(metadata), f"manifests/{metadata['sha256']}.json": encode(newer),
                 f"objects/{new_hash}.glb": new_model}
    requests.clear()
    (service.store.path / "settings.json").write_bytes(
        encode({"automatic": True, "next_check": time() + 3600, "etag": '"legacy"'})
    )
    service = FurnitureCatalog(hass)
    service._get = download
    await service.initialize()
    assert service.active[0]["version"] == "first"
    service.start()
    assert service.job is not None
    assert service.etag is None
    await service.job
    assert service.active[0]["version"] == "second"
    assert requests == ["latest-material-finishes.json", f"manifests/{metadata['sha256']}.json", f"objects/{new_hash}.glb"]
    restarted = FurnitureCatalog(hass)
    await restarted.initialize()
    restarted.start()
    assert restarted.job is None and restarted.etag == "etag"
    assert restarted.etag_source == "latest-material-finishes.json"

    await service.settings(False)
    service.checked_until = 0
    service.start()
    assert service.job is None
    restarted = FurnitureCatalog(hass)
    await restarted.initialize()
    assert restarted.active[0] == service.active[0] and not restarted.enabled
