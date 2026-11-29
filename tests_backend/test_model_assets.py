"""Canonical geometry, shared asset lifecycle and portable GLB bytes."""
from __future__ import annotations

import copy
import hashlib
import json
import math
import struct
from types import SimpleNamespace

import pytest
from voluptuous import Invalid

from custom_components.houseplan.core.backup_archive import build_archive, read_archive
from custom_components.houseplan.core.backup_files import check_files, plan_files
from custom_components.houseplan.core.decor_assets import (
    DecorAssetError, asset_refs, physical_asset_usage, public_asset, read_asset, validate_asset,
)
from custom_components.houseplan.core.file_uploads import publish, stage_asset
from custom_components.houseplan.core.import_export import create_export
from custom_components.houseplan.core.model_asset_features import guard_model_assets_write
from custom_components.houseplan.core.validation import DECOR_SCHEMA


def glb(change=lambda doc: None, *vertices):
    data = struct.pack("<" + "f" * len(vertices), *vertices)
    doc = {
        "asset": {"version": "2.0"}, "scene": 0,
        "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0}}]}],
        "buffers": [{"byteLength": len(data)}],
        "bufferViews": [{"buffer": 0, "byteLength": len(data)}],
        "accessors": [{"bufferView": 0, "componentType": 5126, "type": "VEC3", "count": len(vertices) // 3}],
    }
    change(doc)
    encoded = json.dumps(doc).encode()
    encoded += b" " * (-len(encoded) % 4)
    return (struct.pack("<4sIIII", b"glTF", 2, 28 + len(encoded) + len(data), len(encoded), 0x4E4F534A)
            + encoded + struct.pack("<II", len(data), 0x004E4942) + data)


VERTICES = (0, 0, 0, 2, 0, 0, 0, 2, 1)


def instance(asset_id, id="m"):
    return {"id": id, "kind": "model3d", "asset_id": asset_id, "name": "chair.glb", "x": .1, "y": .1,
            "w": .2, "h": .3, "height_cm": 80., "elevation_cm": 30., "angle": 20., "flip_v": True}


def test_nested_transform_uses_vertices_and_selected_scene():
    def change(doc):
        doc["accessors"][0].update({"min": [-2, -2, -2], "max": [99, 99, 99]})
        doc["nodes"] = [
            {"translation": [10, 2, 20], "children": [1]},
            {"mesh": 0, "rotation": [0, math.sqrt(.5), 0, math.sqrt(.5)], "scale": [-2, 1, 1]},
        ]
    asset = validate_asset(glb(change, *VERTICES), "chair.glb", "model/gltf-binary")
    assert asset.model.minimum == pytest.approx((10, 2, 20))
    assert asset.model.maximum == pytest.approx((11, 4, 24))
    assert (asset.model.triangles, asset.model.packets, asset.model.texels) == (1, 1, 0)


@pytest.mark.parametrize(("change", "code"), [
    (lambda doc: doc["buffers"][0].update(uri="data:,secret"), "external_model_resource"),
    (lambda doc: doc.update(images=[{"uri": ""}]), "external_model_resource"),
    (lambda doc: doc.update(extensionsUsed=["EXT_meshopt_compression"]), "unsupported_model"),
    (lambda doc: doc.update(extensionsRequired=["vendor_undecodable"]), "unsupported_model"),
    (lambda doc: doc["bufferViews"][0].update(byteLength=10000), "invalid_model"),
    (lambda doc: doc["nodes"][0].update(children=[0]), "invalid_model"),
    (lambda doc: (doc.update(nodes=[{"mesh": 0}] * 129), doc["scenes"][0].update(nodes=list(range(129)))), "model_limit"),
])
def test_invalid_glb_is_refused_before_storage(change, code):
    with pytest.raises(DecorAssetError) as failure:
        validate_asset(glb(change, *VERTICES), "test.glb")
    assert failure.value.code == code


def test_shape_backward_write_guard_preserves_unmodified_instances():
    asset_id = hashlib.sha256(glb(lambda _: None, *VERTICES)).hexdigest()
    item = DECOR_SCHEMA(instance(asset_id))
    saved = {"spaces": [{"id": "1", "decor": [item]}]}
    changed = copy.deepcopy(saved)
    changed["spaces"][0]["title"] = "Room"
    guard_model_assets_write(changed, saved, None)
    changed["spaces"][0]["decor"][0]["height_cm"] = 12
    with pytest.raises(Invalid, match="update"):
        guard_model_assets_write(changed, saved, None)
    with pytest.raises(Invalid, match="update"):
        guard_model_assets_write({"spaces": [{"id": "1", "decor": []}]}, saved, None)
    guard_model_assets_write(changed, saved, 1)


def test_glb_deduplication_and_zip_restore_recompute_catalog_metrics(tmp_path):
    source, target = tmp_path / "source", tmp_path / "target"
    asset_root = source / "houseplan" / "assets"
    raw = glb(lambda _: None, *VERTICES)
    asset = validate_asset(raw, "chair.glb")
    holder = stage_asset(asset_root, asset, "chair.glb")
    assert not publish(holder)["reused"]
    holder.release()
    holder = stage_asset(asset_root, asset, "another-name.glb")
    assert publish(holder)["reused"]
    holder.release()
    assert physical_asset_usage(asset_root) == (1, len(raw))
    assert public_asset(read_asset(asset_root, asset.asset_id))["model"] == asset.model.wire()

    config = {"spaces": [{"id": "f1", "title": "Ground", "view_box": [0, 0, 1, 1], "rooms": [],
                          "decor": [instance(asset.asset_id), instance(asset.asset_id, "m2")]}],
              "markers": [], "settings": {"filter_seeded": True}}
    assert len(asset_refs(config)[asset.asset_id]) == 2
    document, _ = create_export(SimpleNamespace(integration_version="2.0.0", instance_id="source"),
                                {"config": config}, {"layout": {}}, kind="full", space_id=None,
                                card_version="2.0.0", config_root=source)
    archive = tmp_path / "models.zip"
    manifest = build_archive(archive, document, source, {})
    entry = f"models/{asset.asset_id}.glb"
    assert manifest["complete"] and list(manifest["blobs"]) == [entry]
    assert len(manifest["images"]) == 2
    target.mkdir()
    session = "e" * 32
    from custom_components.houseplan.core.backup_files import new_stage
    staging = new_stage(target, session)
    payload = read_archive(archive, staging)
    prepared, files, included = plan_files(payload, target, session)
    assert prepared["payload"]["config"]["spaces"][0]["decor"] == config["spaces"][0]["decor"]
    assert len(included) == 2
    assert {file["kind"] for file in files} == {"decor_asset", "decor_meta"}
    meta = next(f for f in files if f["kind"] == "decor_meta")
    assert json.loads((staging / meta["stage"]).read_bytes())["model"] == asset.model.wire()
    check_files(target, {"session": session, "files": files}, publish=True)
    restored = target / "houseplan" / "assets"
    assert (restored / f"{asset.asset_id}.glb").read_bytes() == raw
    assert read_asset(restored, asset.asset_id)["model"] == asset.model.wire()



def test_draw_packet_limit_counts_compatible_batches_and_blended_surfaces():
    def opaque(doc):
        primitive = doc["meshes"][0]["primitives"][0]
        doc["meshes"][0]["primitives"] = [primitive] * 512

    asset = validate_asset(glb(opaque, *VERTICES), "many-primitives.glb")
    assert (asset.model.triangles, asset.model.packets) == (512, 1)

    def blend(doc):
        doc["materials"] = [{"alphaMode": "BLEND", "doubleSided": True}]
        primitive = doc["meshes"][0]["primitives"][0]
        primitive["material"] = 0
        doc["meshes"][0]["primitives"] = [primitive] * 64

    asset = validate_asset(glb(blend, *VERTICES), "two-sided-glass.glb")
    assert (asset.model.triangles, asset.model.packets) == (64, 128)

    def too_many_blended_surfaces(doc):
        blend(doc)
        doc["meshes"][0]["primitives"].append(doc["meshes"][0]["primitives"][0])

    with pytest.raises(DecorAssetError) as failure:
        validate_asset(glb(too_many_blended_surfaces, *VERTICES), "two-sided-glass.glb")
    assert failure.value.code == "model_limit"
