"""Images around the plan are shared content, not plan geometry or URLs."""
import base64
import copy
from io import BytesIO
from types import SimpleNamespace

import pytest
import voluptuous as vol
from PIL import Image
from test_model_assets import VERTICES, glb, instance

from custom_components.houseplan.core import backup_archive, backup_files, house_archive, house_document, house_files
from custom_components.houseplan.core.command_ports import CommandError
from custom_components.houseplan.core.constants import ASSETS_DIR, MAX_BACKGROUND_ASSET_BYTES, MAX_DECOR_ASSET_BYTES
from custom_components.houseplan.core.content_index import ContentRef, content_references
from custom_components.houseplan.core.decor_assets import DecorAssetError, asset_refs, read_asset, validate_asset, validate_catalog_asset
from custom_components.houseplan.core.import_export import _content_state, _detach_missing, create_export
from custom_components.houseplan.core.reference_host import ReferencePlanHost
from custom_components.houseplan.core.room_appearance import normalize_room_appearance
from custom_components.houseplan.core.space_copy import is_saved_space_copy, space_copy_candidate
from custom_components.houseplan.core.validation import CONFIG_SCHEMA
from custom_components.houseplan.core.wall_segment_model import commit_wall_segment_model

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
SVG = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 9"><rect width="20" height="9" fill="#abc"/></svg>'
ANIMATED_SVG = b"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 9">
  <rect width="20" height="9" fill="#abc">
    <animate attributeName="fill" values="#abc;#123;#abc" dur="1s" repeatCount="indefinite"/>
    <animateTransform attributeName="transform" type="translate" values="0 0;2 0;0 0" dur="1s"/>
  </rect>
</svg>"""


def animated_webp(size=None):
    stream = BytesIO()
    red = Image.new("RGB", (20, 10), (250, 32, 33))
    green = Image.new("RGB", (20, 10), (16, 200, 61))
    red.save(stream, "WEBP", save_all=True, append_images=[green], duration=320, loop=0, lossless=True)
    raw = stream.getvalue()
    if size is None:
        return raw
    # A RIFF ancillary chunk preserves both animation frames without altering the WebP signature.
    padding = size - len(raw) - 8
    return (raw[:4] + (size - 8).to_bytes(4, "little") + raw[8:]
            + b"JUNK" + padding.to_bytes(4, "little") + b"\0" * padding)


IDENTITY = SimpleNamespace(instance_id="from", integration_version="test")
SESSION = "b" * 32


def config(images=None):
    space = {"id": "floor", "title": "Floor", "rooms": [], "view_box": [0, 0, 1, 1],
             "settings": {"bg_mode": "static"}}
    if images is not None:
        space["settings"]["background_images"] = images
    return {"spaces": [space], "markers": [], "settings": {}}


def images_in(config):
    return config["spaces"][0]["settings"]["background_images"]


def test_optional_closed_settings_and_deep_copy():
    legacy = config()
    assert CONFIG_SCHEMA(legacy) == legacy
    images = {"mode": "off", "all": "a" * 64, "night": "b" * 64, "dawn": "a" * 64}
    source, _ = commit_wall_segment_model(config(images))
    source = normalize_room_appearance(CONFIG_SCHEMA(source))
    candidate = normalize_room_appearance(CONFIG_SCHEMA(space_copy_candidate(source, "floor", "Copy", "test")))
    assert is_saved_space_copy(candidate, source)
    assert candidate["spaces"][1]["settings"]["background_images"] == images
    assert candidate["spaces"][0]["settings"]["background_images"] == images
    assert candidate["spaces"][1]["settings"]["background_images"] is not images_in(candidate)
    assert content_references(candidate) == {ContentRef("decor_asset", aid) for aid in ("a" * 64, "b" * 64)}
    assert asset_refs(candidate)["a" * 64] == [
        {"space_id": space_id, "background_slot": slot}
        for space_id in ("floor", "stest") for slot in ("all", "dawn")
    ]


@pytest.mark.parametrize("invalid", [
    True, {"day": "a" * 64}, {"mode": "auto"}, {"mode": []},
    {"mode": "off", "morning": "a" * 64}, {"mode": "off", "night": None},
    {"mode": "single", "all": "https://example.invalid/floor.svg"},
    {"mode": "phases", "day": "A" * 64}, {"mode": "phases", "dusk": "a" * 64 + "\n"},
])
def test_invalid_or_non_content_id_is_rejected(invalid):
    with pytest.raises(vol.Invalid):
        CONFIG_SCHEMA(config(invalid))


async def test_view_resolution_replacement_detachment_and_explicit_deletion(tmp_path):
    host = ReferencePlanHost(config(), None, "test", tmp_path)
    png = (await host.commands.upload_asset(PNG, "day.png"))["asset"]["asset_id"]
    svg = (await host.commands.upload_asset(SVG, "night.svg"))["asset"]["asset_id"]
    for raw, name, code in ((PNG, "bad.gif", "unsupported_image"),
                            (b"x" * (MAX_DECOR_ASSET_BYTES + 1), "large.png", "too_large"),
                            (b'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><script/></svg>',
                             "unsafe.svg", "unsupported_image")):
        with pytest.raises(DecorAssetError) as error:
            await host.commands.upload_asset(raw, name)
        assert error.value.code == code

    draft = copy.deepcopy(host.config)
    draft["spaces"][0]["settings"]["background_images"] = {"mode": "off", "night": png}
    save = {"type": "houseplan/config/set", "expected_rev": 1, "config": draft, "opening_features_api": 1}
    host.authority.can_write = False
    with pytest.raises(CommandError) as error:
        await host.request(save)
    assert error.value.code == "unauthorized"
    with pytest.raises(CommandError) as error:
        await host.commands.upload_asset(PNG, "denied.png")
    assert error.value.code == "unauthorized"
    assert "background_images" not in host.config["spaces"][0]["settings"]

    host.authority.can_write = True
    await host.request(save)
    host.authority.can_write = False
    result = await host.request({"type": "houseplan/assets/resolve", "asset_ids": [png, svg]})
    assert [row["asset_id"] for row in result["assets"]] == [png]
    assert result["missing"] == [svg]
    with pytest.raises(CommandError) as error:
        await host.request({"type": "houseplan/assets/list"})
    assert error.value.code == "unauthorized"

    host.authority.can_write = True
    result = await host.request({"type": "houseplan/assets/list"})
    rows = {row["asset_id"]: row for row in result["assets"]}
    assert rows[png]["used_by"] == [{"space_id": "floor", "background_slot": "night"}]
    assert rows[svg]["used_by"] == []
    with pytest.raises(CommandError) as error:
        await host.request({"type": "houseplan/assets/delete", "asset_id": png})
    assert error.value.code == "in_use"

    images_in(draft)["night"] = svg
    await host.request({**save, "expected_rev": 2})
    assert read_asset(tmp_path / ASSETS_DIR, png) is not None
    with pytest.raises(CommandError) as error:
        await host.request({"type": "houseplan/assets/delete", "asset_id": svg})
    assert error.value.code == "in_use"
    del images_in(draft)["night"]
    await host.request({**save, "expected_rev": 3})
    assert read_asset(tmp_path / ASSETS_DIR, svg) is not None, "detachment never deletes the file"
    assert (await host.request({"type": "houseplan/assets/delete", "asset_id": svg}))["removed"]
    assert read_asset(tmp_path / ASSETS_DIR, png) is not None


async def test_image_slot_does_not_authorize_glb_for_read_only_users(tmp_path):
    host = ReferencePlanHost(config(), None, "test", tmp_path)
    aid = (await host.commands.upload_asset(glb(lambda _: None, *VERTICES), "model.glb"))["asset"]["asset_id"]
    draft = copy.deepcopy(host.config)
    draft["spaces"][0]["settings"]["background_images"] = {"mode": "single", "all": aid}
    save = {"type": "houseplan/config/set", "expected_rev": 1, "config": draft, "opening_features_api": 1}
    resolve = {"type": "houseplan/assets/resolve", "asset_ids": [aid]}
    await host.request(save)
    host.authority.can_write = False
    assert await host.request(resolve) == {"assets": [], "missing": [aid]}
    host.authority.can_write = True
    draft["spaces"][0]["decor"] = [instance(aid)]
    await host.request({**save, "expected_rev": 2, "model_assets_api": 1})
    host.authority.can_write = False
    assert [row["asset_id"] for row in (await host.request(resolve))["assets"]] == [aid]


@pytest.mark.parametrize("old,new", [
    (b'attributeName="fill"', b'attributeName="href"'),
    (b'values="#abc;#123;#abc"', b'values="#abc;url(#some)"'),
    (b'dur="1s"', b'dur="1s" onbegin="noop()"'),
])
def test_svg_animation_keeps_the_inert_image_policy(old, new):
    with pytest.raises(DecorAssetError, match="Unsupported SVG"):
        validate_catalog_asset(ANIMATED_SVG.replace(old, new, 1), "animation.svg")


def media_fixture(tmp_path, animated=False):
    source = tmp_path / "source"
    root = source / ASSETS_DIR
    root.mkdir(parents=True)
    if animated:
        assets = [validate_catalog_asset(animated_webp(MAX_BACKGROUND_ASSET_BYTES), "moving.webp"),
                  validate_catalog_asset(ANIMATED_SVG, "moving.svg")]
    else:
        assets = [validate_asset(PNG, "photo.png"), validate_asset(SVG, "sun.svg")]
    for image in assets:
        (root / f"{image.asset_id}{image.ext}").write_bytes(image.data)
    png, svg = (image.asset_id for image in assets)
    images = {"mode": "single", "all": png, "day": svg, "dusk": png, "night": svg, "dawn": png}
    return source, assets, images


@pytest.mark.parametrize("animated", [False, True])
def test_full_zip_and_missing_json_round_trip(tmp_path, animated):
    source, assets, images = media_fixture(tmp_path, animated)
    target = tmp_path / "target"
    target.mkdir()
    document, _ = create_export(IDENTITY, {"config": config(images)}, {"layout": {}},
                                kind="full", space_id=None, card_version="test", config_root=source)
    assert {row["field"]: row["asset_id"] for row in document["content_manifest"]} == {
        f"settings.background_images.{slot}": aid for slot, aid in images.items() if slot != "mode"
    }
    rows, confirmation = _content_state(document, False, target)
    assert confirmation and {row["state"] for row in rows} == {"missing_preserved"}
    _detach_missing(document["payload"]["config"], rows)
    assert images_in(document["payload"]["config"]) == images

    path = tmp_path / "full.zip"
    manifest = backup_archive.build_archive(path, document, source, {})
    assert manifest["complete"] is True and len(manifest["images"]) == 5 and len(manifest["blobs"]) == 2
    stage = backup_files.new_stage(target, SESSION)
    payload = backup_archive.read_archive(path, stage)
    restored, files, included = backup_files.plan_files(payload, target, SESSION)
    assert len(included) == 5 and len(files) == 4
    backup_files.check_files(target, {"session": SESSION, "files": files}, publish=True)
    assert images_in(restored["payload"]["config"]) == images
    assert all((target / ASSETS_DIR / f"{a.asset_id}{a.ext}").read_bytes() == a.data for a in assets)


@pytest.mark.parametrize("animated", [False, True])
def test_house_zip_preserves_active_inactive_and_missing_slots(tmp_path, animated):
    source, assets, images = media_fixture(tmp_path, animated)
    missing = "e" * 64
    images["dawn"] = missing
    target = tmp_path / "target"
    target.mkdir()
    document, _ = house_document.export_document(IDENTITY, {"config": config(images)}, {"layout": {}}, "test")
    assert images_in(document["payload"]["config"]) == images
    stage = house_files.new_stage(target, SESSION)
    path = stage / "archive.zip"
    manifest = house_archive.build_archive(
        path, document, lambda ref: backup_archive._source_image(source, ref),
    )
    assert manifest["complete"] is False and len(manifest["images"]) == 5 and len(manifest["blobs"]) == 2
    assert [row["ref"]["url"] for row in manifest["images"] if row.get("reason") == "missing"] == [missing]
    restored, descriptor = house_files.prepare_files(target, SESSION, house_archive.read_archive(path))
    assert images_in(restored["payload"]["config"]) == images
    assert len(descriptor["files"]) == 4
    house_files.publish_files(target, descriptor)
    assert all((target / ASSETS_DIR / f"{a.asset_id}{a.ext}").read_bytes() == a.data for a in assets)
