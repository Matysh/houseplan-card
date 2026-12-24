"""Portable backup and authenticated endpoint contract tests (#50).

The file intentionally carries the ``test_ha_`` prefix: importing the custom
component executes its Home Assistant package initializer even when an
individual test exercises an otherwise pure helper.
"""
from __future__ import annotations
from custom_components.houseplan.const import VERSION as INTEGRATION_VERSION

import asyncio
import copy
import hashlib
import json
import threading
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
import voluptuous as vol
from homeassistant.core import HomeAssistant
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.houseplan import import_export as import_export_api
from custom_components.houseplan import websocket_api as wsapi
from custom_components.houseplan.const import (
    CONTENT_URL,
    DEFAULT_CONFIG,
    DOMAIN,
    FILES_DIR,
    FILES_URL,
    MAX_IMPORT_PREVIEWS_PER_USER,
    MAX_IMPORT_PREVIEWS_TOTAL,
    PLAN_MODEL_VERSION,
    PLANS_DIR,
    PLANS_URL,
)
from custom_components.houseplan.http_api import KEY_HASS, HouseplanImportPreviewView
from custom_components.houseplan.import_export import (
    ImportFailure,
    build_space_merge,
    canonical_import_root,
    create_export,
    create_preview,
    get_candidate,
    parse_document,
    prepare_apply,
    revalidate_candidate,
)
from custom_components.houseplan.room_appearance import normalize_room_appearance
from custom_components.houseplan.core.historical.scale_migration import normalize_pair
from custom_components.houseplan.store import (
    async_save_layout_state,
    get_data,
    layout_store_payload,
    migrate_config_background_mode,
)
from custom_components.houseplan.vacuum_routes import effective_routes
from custom_components.houseplan.validation import MAX_LAYOUT, MAX_MARKERS
from custom_components.houseplan.wall_segment_model import (
    commit_wall_segment_model,
)


def test_issue_51_missing_decor_asset_stays_as_repairable_geometry(tmp_path: Path) -> None:
    data = b"one custom image"
    aid = hashlib.sha256(data).hexdigest()
    source = tmp_path / "source"
    target = tmp_path / "target"
    assets = source / "houseplan" / "assets"
    assets.mkdir(parents=True)
    (assets / f"{aid}.png").write_bytes(data)
    (assets / f"{aid}.json").write_text(json.dumps({
        "asset_id": aid, "name": "picture.png", "mime": "image/png",
        "ext": ".png", "width": 10, "height": 20, "bytes": len(data),
    }), encoding="utf-8")
    shape = {
        "id": "picture", "kind": "image", "asset_id": aid,
        "x": 0.1, "y": 0.2, "w": 0.3, "h": 0.4,
    }
    config = {"spaces": [{"id": "one", "decor": [shape]}]}
    manifest = import_export_api.content_manifest(config, source)
    assert manifest[0]["exists_at_export"] is True
    assert "bytes" not in manifest[0]
    document = {"payload": {"config": config}, "content_manifest": manifest}
    rows, confirmation = import_export_api._content_state(document, False, target)
    assert confirmation is True
    assert rows[0]["state"] == "missing_preserved"
    import_export_api._detach_missing(config, rows)
    assert config["spaces"][0]["decor"][0] == shape


@pytest.fixture(autouse=True)
def _enable_custom_integrations(enable_custom_integrations):
    """Allow loading custom_components in the HA harness."""
    yield


def legacy_shape_cm(item, factor=5):
    """Expected physical projection of the old fixture, never scale style/angles."""
    axes = {"x", "y", "w", "h", "x1", "y1", "x2", "y2", "length"}
    return {key: pytest.approx(value * factor, abs=1e-12) if key in axes else value
            for key, value in item.items()}


def _config() -> dict:
    legacy = {
        "model_version": PLAN_MODEL_VERSION - 1,
        "spaces": [{
            "id": "ground", "title": "Ground", "view_box": [0, 0, 1, 1],
            "rooms": [{"id": "living", "name": "Living", "poly": [[0, 0], [1, 0], [1, 1]]}],
            "plan_url": None,
        }],
        "markers": [{
            "id": "lamp", "binding": "entity:light.living", "space": "ground",
            "room_id": "living", "controls": ["switch.wall"],
        }],
        "settings": {
            "bg_mode": "static",
            "known_devices": ["old-device"],
            "new_device_ids": ["new-device"],
        },
    }
    return commit_wall_segment_model(legacy)[0]


@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
def test_issue1037_appearance_survives_transfer_without_target_global_leak(tmp_path, kind, plan_only):
    source = _config()
    source["settings"]["fill_colors"] = {"wall_fill": {"c": "#112233", "a": 0}}
    accent = {"c": "#987654", "a": 0.65}
    source["spaces"][0]["settings"] = {
        "room_color": "#456789", "room_opacity": 0.2, "future": 7, "opening_accent_3d": accent,
        "transparent_walls_3d": True, "lower_walls_3d": "nearest",
    }
    source["spaces"][0]["rooms"][0]["settings"] = {"name_color": {"c": "#abcdef", "a": 0}}
    before = copy.deepcopy(source)
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": source, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        plan_only=plan_only, card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    space = parsed["payload"]["config"]["spaces"][0]
    assert space["settings"]["name_color"] == {"c": "#456789", "a": 0.45}
    assert space["settings"]["wall_fill"] == {"c": "#112233", "a": 0}
    assert space["settings"]["opening_accent_3d"] == accent
    assert space["settings"]["transparent_walls_3d"] is True
    assert space["settings"]["lower_walls_3d"] == "nearest"
    assert space["rooms"][0]["settings"]["name_color"] == {"c": "#abcdef", "a": 0}
    assert source == before
    if kind == "space":
        target = _config()
        target["settings"]["fill_colors"] = {"wall_fill": {"c": "#ffffff", "a": 1}}
        target_before = copy.deepcopy(target["settings"])
        merged, _layout, _details = build_space_merge(parsed, target, {}, "skip")
        assert merged["spaces"][-1]["settings"]["wall_fill"] == {"c": "#112233", "a": 0}
        assert merged["spaces"][-1]["settings"]["opening_accent_3d"] == accent
        assert merged["spaces"][-1]["settings"]["transparent_walls_3d"] is True
        assert merged["spaces"][-1]["settings"]["lower_walls_3d"] == "nearest"
        assert "transparent_walls_3d" not in merged["spaces"][0]["settings"]
        assert "lower_walls_3d" not in merged["spaces"][0]["settings"]
        assert merged["settings"] == target_before


@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
def test_issue977_state_source_full_space_json_and_plan_only(tmp_path: Path, kind: str, plan_only: bool) -> None:
    config = _config()
    source = {"entity_id": "binary_sensor.own_running", "active_states": ["on"], "future": {"v": 3}}
    config["markers"][0]["state_source"] = source
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        plan_only=plan_only, card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    markers = parsed["payload"]["config"]["markers"]
    if plan_only:
        assert markers == []
        assert "binary_sensor.own_running" not in json.dumps(parsed)
    else:
        assert markers[0]["state_source"] == source


def _config_with_decor_image(asset_id: str) -> tuple[dict, dict]:
    config = _config()
    shape = {
        "id": "custom-picture", "kind": "image", "asset_id": asset_id,
        "x": 0.12, "y": 0.23, "w": 0.34, "h": 0.45,
        "angle": 12.5, "opacity": 0.6, "flip_h": True, "flip_v": False,
    }
    config["spaces"][0]["decor"] = [shape]
    return config, shape


@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
@pytest.mark.parametrize("version", [1, 2])
def test_issue1024_portable_v3_preserves_features_and_plan_only_clears_nested_sources(tmp_path, kind, plan_only, version):
    from tests_backend.test_opening_features import mixed_window, window
    config = _config()
    opening = window(3) if version == 1 else mixed_window()
    opening.update(x=.5, y=0, length=.2)
    if version == 1:
        opening["opening_features"]["leaves"][1]["hinge"] = "top"
    opening["opening_features"]["leaves"][1]["shade"]["enabled"] = False
    config["spaces"][0]["openings"] = [opening]
    original = copy.deepcopy(config)
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        plan_only=plan_only, card_version="review", config_root=tmp_path)
    assert document["export_version"] == 3
    parsed = parse_document(json.dumps(document).encode())
    result = parsed["payload"]["config"]["spaces"][0]["openings"][0]
    expected = copy.deepcopy(opening["opening_features"])
    if plan_only:
        for leaf in expected["leaves"]:
            leaf.pop("contact")
            leaf["shade"].pop("contact")
    assert result["opening_features"] == expected
    assert config == original
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = {"spaces": [], "markers": [], "settings": {}}
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5},
        config_root=tmp_path)
    restored, _, _ = prepare_apply(get_candidate(runtime, preview["token"], "alice"),
                                   current, {}, confirm_missing_content=True)
    assert restored["spaces"][0]["openings"][0]["opening_features"] == expected
    for envelope_version in [1, 2]:
        old = copy.deepcopy(document)
        old["export_version"] = envelope_version
        with pytest.raises(ImportFailure):
            parse_document(json.dumps(old).encode())
    future = copy.deepcopy(document)
    future["payload"]["config"]["spaces"][0]["openings"][0]["opening_features"]["version"] = 3
    with pytest.raises(ImportFailure, match="newer House Plan") as error:
        parse_document(json.dumps(future).encode())
    assert error.value.code == "unsupported_opening_features_version"
    if version == 2:
        invalid = copy.deepcopy(document)
        # A broken v2 geometry is refused before an opening repair could hide it.
        invalid["payload"]["config"]["spaces"][0]["openings"][0]["length"] = 0.01
        with pytest.raises(ImportFailure, match="sections do not fit") as refused:
            parse_document(json.dumps(invalid).encode())
        assert refused.value.code == "invalid_config"


@pytest.mark.parametrize("kind", ["full", "space"])
def test_issue1050_settings_action_survives_export_parse_and_apply(tmp_path: Path, kind: str) -> None:
    config = _config()
    config["markers"][0].update({
        "tap_action": "settings", "tap_target": "script.kept", "tap_confirm": True,
        "description": "Preserved settings target", "future": {"kept": [1, 2]},
    })
    before = copy.deepcopy(config)
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    assert parsed["payload"]["config"]["markers"] == config["markers"]
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = _config()
    current["markers"] = []
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5},
        config_root=tmp_path)
    imported, _, _ = prepare_apply(get_candidate(runtime, preview["token"], "alice"), current, {},
        confirm_missing_content=True)
    [marker] = imported["markers"]
    for key in ("tap_action", "tap_target", "tap_confirm", "description", "future"):
        assert marker[key] == config["markers"][0][key]
    assert config == before


@pytest.mark.parametrize("alpha", [0, 1])
def test_issue_943_legacy_darkness_survives_full_backup_without_forced_migration(tmp_path: Path, alpha: float) -> None:
    config = _config()
    config["settings"]["fill_colors"] = {
        "glow_base": {"c": "#15ff2a", "a": alpha},
        "glow_light": {"c": "#ffeedd", "a": 0.62},
    }
    config["spaces"][0]["settings"] = {"fill_mode": "glow", "glow_enabled": False}
    before = copy.deepcopy(config)
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind="full", space_id=None, card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    assert parsed["payload"]["config"]["settings"]["fill_colors"] == config["settings"]["fill_colors"]
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 4}, current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path)
    imported, _, _ = prepare_apply(get_candidate(runtime, preview["token"], "alice"), _config(), {}, confirm_missing_content=True)
    assert imported["settings"]["fill_colors"] == config["settings"]["fill_colors"]
    expected = normalize_room_appearance(config)["spaces"][0]["settings"]
    expected["fill_mode"] = "none"  # #1015 retires the alias, preserving explicit Glow false.
    assert imported["spaces"][0]["settings"] == expected
    assert config == before


@pytest.mark.parametrize("value", [True, False])
@pytest.mark.parametrize("kind", ["full", "space"])
def test_issue940_dock_policy_survives_full_space_export_parse_and_import(tmp_path: Path, value: bool, kind: str) -> None:
    config = _config()
    config["markers"][0]["vacuum"] = {"new_run_after_dock": value, "trail_mode": "always"}
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    assert parsed["payload"]["config"]["markers"][0]["vacuum"]["new_run_after_dock"] is value
    if kind == "space":
        plan, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
            {"layout": {}, "rev": 3}, kind="space", space_id="ground", plan_only=True,
            card_version="review", config_root=tmp_path)
        assert plan["payload"]["config"]["markers"] == []
        assert "new_run_after_dock" not in json.dumps(plan["payload"]["config"])
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = _config()
    current["markers"] = []
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path)
    imported, _, _ = prepare_apply(get_candidate(runtime, preview["token"], "alice"), current, {}, confirm_missing_content=True)
    assert any(marker.get("vacuum", {}).get("new_run_after_dock") is value for marker in imported["markers"])


@pytest.mark.parametrize("value", [True, False])
@pytest.mark.parametrize("kind", ["full", "space"])
def test_issue_867_signal_override_survives_export_parse_and_import(tmp_path: Path, value: bool, kind: str) -> None:
    config = _config()
    config["markers"][0].update({"hide_signal": value, "hide_battery": True})
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    assert parsed["payload"]["config"]["markers"][0]["hide_signal"] is value
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = _config()
    current["markers"] = []  # No duplicate binding to skip during a space import.
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path)
    candidate = get_candidate(runtime, preview["token"], "alice")
    imported, _layout, _details = prepare_apply(candidate, current, {}, confirm_missing_content=True)
    assert any(marker.get("hide_signal") is value and marker.get("hide_battery") is True for marker in imported["markers"])


@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
@pytest.mark.parametrize("value", [True, False])
def test_issue1078_room_sunlight_survives_transfer(tmp_path: Path, kind: str, plan_only: bool, value: bool) -> None:
    config = _config()
    config["spaces"][0]["rooms"][0].setdefault("settings", {}).update({
        "sun_transparent": value, "future_sun": {"keep": True},
    })
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        card_version="review", config_root=tmp_path, plan_only=plan_only)
    parsed = parse_document(json.dumps(document).encode())
    assert parsed["payload"]["config"]["spaces"][0]["rooms"][0]["settings"]["sun_transparent"] is value
    if not plan_only:
        assert parsed["payload"]["config"]["spaces"][0]["rooms"][0]["settings"]["future_sun"] == {"keep": True}
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = _config()
    current["markers"] = []
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path)
    candidate = get_candidate(runtime, preview["token"], "alice")
    imported, _layout, _details = prepare_apply(candidate, current, {}, confirm_missing_content=True)
    assert any(room.get("settings", {}).get("sun_transparent") is value
        for space in imported["spaces"] for room in space["rooms"])
    if not plan_only:
        assert any(room.get("settings", {}).get("future_sun") == {"keep": True}
            for space in imported["spaces"] for room in space["rooms"])


@pytest.mark.parametrize("kind", ["full", "space"])
@pytest.mark.parametrize("visible", [True, False])
def test_issue_920_co2_settings_survive_full_and_space_backup(tmp_path: Path, kind: str, visible: bool) -> None:
    config = _config()
    config["spaces"][0].setdefault("settings", {})["label_co2"] = visible
    config["spaces"][0]["rooms"][0].setdefault("settings", {}).update({
        "co2_source": "entity:sensor.room_co2", "future_co2": {"keep": True},
    })
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    exported = parsed["payload"]["config"]["spaces"][0]
    assert exported["settings"]["label_co2"] is visible
    assert exported["rooms"][0]["settings"]["co2_source"] == "entity:sensor.room_co2"
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = _config()
    current["markers"] = []
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path)
    candidate = get_candidate(runtime, preview["token"], "alice")
    imported, _layout, _details = prepare_apply(candidate, current, {}, confirm_missing_content=True)
    matching = [space for space in imported["spaces"] if space.get("settings", {}).get("label_co2") is visible
        and any(room.get("settings", {}).get("co2_source") == "entity:sensor.room_co2" for room in space["rooms"])]
    assert matching
    assert matching[0]["rooms"][0]["settings"]["future_co2"] == {"keep": True}


@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
@pytest.mark.parametrize("mode", [None, "inherit", "all", "low", "off"])
def test_issue_945_display_settings_survive_transfer(tmp_path: Path, kind: str, plan_only: bool, mode: str | None) -> None:
    config = _config()
    fields = {"card_name_scale": 1.25, "card_label_scale": 0.75}
    if mode is not None:
        fields["show_device_battery_mode"] = mode
    config["spaces"][0].setdefault("settings", {}).update(fields)
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        plan_only=plan_only, card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    settings = parsed["payload"]["config"]["spaces"][0]["settings"]
    for key, value in fields.items():
        assert settings[key] == value
    assert ("show_device_battery_mode" in settings) is (mode is not None)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = _config()
    current["markers"] = []
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path)
    candidate = get_candidate(runtime, preview["token"], "alice")
    imported, _layout, _details = prepare_apply(candidate, current, {}, confirm_missing_content=True)
    assert any(all(space.get("settings", {}).get(key) == value for key, value in fields.items()) for space in imported["spaces"])


def _missing_decor_export(
    source: Path, *, kind: str = "full", plan_only: bool = False,
    asset_id: str = "a" * 64,
) -> tuple[dict, dict]:
    config, shape = _config_with_decor_image(asset_id)
    document, _filename = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="source-instance"),
        {"config": config, "rev": 2},
        {"layout": {}, "rev": 3},
        kind=kind,
        space_id="ground" if kind == "space" else None,
        plan_only=plan_only,
        card_version="review",
        config_root=source,
    )
    return document, shape


@pytest.mark.parametrize(("kind", "plan_only"), [("full", False), ("space", False), ("space", True)])
def test_issue_1035_decor_order_and_shared_image_survive_transfer(tmp_path: Path, kind: str, plan_only: bool) -> None:
    config, image = _config_with_decor_image("a" * 64)
    decor = [
        {"id": "label", "kind": "text", "x": .2, "y": .3, "text": "Order", "size_cm": 25},
        image,
        {**image, "id": "copy", "x": .4, "opacity": .8},
        {"id": "line", "kind": "line", "x1": .1, "y1": .2, "x2": .4, "y2": .5},
    ]
    config["spaces"][0]["decor"] = decor
    config["markers"] = []
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="source"), {"config": config, "rev": 1}, {"layout": {}, "rev": 1},
        kind=kind, space_id="ground" if kind == "space" else None, plan_only=plan_only, card_version="test", config_root=tmp_path / "source",
    )
    exported = document["payload"]["config"]["spaces"][0]["decor"]
    assert exported == decor
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="target", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path / "target",
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    imported, _, _ = prepare_apply(candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=True)
    actual = imported["spaces"][0]["decor"]
    # Import allocates fresh IDs; content and relative order must remain intact.
    assert [{k: v for k, v in row.items() if k != "id"} for row in actual] == [
        {k: v for k, v in legacy_shape_cm(row).items() if k != "id"} for row in decor
    ]
    images = [row for row in actual if row["kind"] == "image"]
    assert images[0]["asset_id"] == images[1]["asset_id"] == image["asset_id"]
    assert len({row["id"] for row in actual}) == len(actual)


@pytest.mark.parametrize(
    ("kind", "plan_only"),
    [("full", False), ("space", False), ("space", True)],
    ids=["full", "space", "plan-only"],
)
def test_issue_428_missing_decor_asset_round_trips_in_every_export_mode(
    tmp_path: Path, kind: str, plan_only: bool,
) -> None:
    document, shape = _missing_decor_export(
        tmp_path / "source", kind=kind, plan_only=plan_only,
    )
    assert document["content_manifest"] == [{
        "kind": "decor_asset",
        "owner": "decor",
        "owner_id": "ground:custom-picture",
        "field": "asset_id",
        "url": shape["asset_id"],
        "asset_id": shape["asset_id"],
        "storage": "internal",
        "mime": None,
        "hash": shape["asset_id"],
        "exists_at_export": False,
    }]

    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="target-instance", import_previews={})
    response = create_preview(
        runtime,
        json.dumps(document).encode(),
        owner_id="alice",
        duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0},
        config_root=tmp_path / "target",
    )
    assert response["preview"]["confirmation_required"] is True
    assert response["preview"]["content"][0]["state"] == "missing_preserved"
    candidate = get_candidate(runtime, response["token"], "alice")
    with pytest.raises(ImportFailure) as unconfirmed:
        prepare_apply(
            candidate, {"spaces": [], "markers": []}, {},
            confirm_missing_content=False,
        )
    assert unconfirmed.value.code == "content_confirmation_required"

    imported, _layout, _details = prepare_apply(
        candidate, {"spaces": [], "markers": []}, {},
        confirm_missing_content=True,
    )
    imported_images = [
        item
        for space in imported["spaces"]
        for item in space.get("decor") or []
        if item.get("kind") == "image"
    ]
    assert len(imported_images) == 1
    # A one-space import intentionally allocates local object ids. The portable
    # asset identity and every visual field must survive that namespace remap.
    imported_without_local_id = {
        key: value for key, value in imported_images[0].items() if key != "id"
    }
    source_without_local_id = {
        key: value for key, value in shape.items() if key != "id"
    }
    assert imported_without_local_id == legacy_shape_cm(source_without_local_id)


@pytest.mark.parametrize(
    ("mime", "omit_mime"),
    [(None, False), (None, True), ("image/png", False)],
    ids=["null", "omitted", "supported"],
)
def test_issue_428_explicitly_missing_asset_accepts_bounded_mime(
    tmp_path: Path, mime: str | None, omit_mime: bool,
) -> None:
    document, _shape = _missing_decor_export(tmp_path / "source")
    if omit_mime:
        document["content_manifest"][0].pop("mime")
    else:
        document["content_manifest"][0]["mime"] = mime
    rows, confirmation = import_export_api._content_state(
        document, False, tmp_path / "target",
    )
    assert rows[0]["mime"] == mime
    assert rows[0]["state"] == "missing_preserved"
    assert confirmation is True


@pytest.mark.parametrize(
    ("exists_at_export", "mime", "remove_exists"),
    [
        (True, None, False),
        (False, "", False),
        (False, "text/plain", False),
        (False, 0, False),
        (False, [], False),
        (False, {}, False),
        (None, "image/png", True),
        (None, "image/png", False),
        (0, "image/png", False),
        (1, "image/png", False),
        ("false", "image/png", False),
        ([], "image/png", False),
        ({}, "image/png", False),
    ],
    ids=[
        "present-null-mime", "empty-mime", "unsupported-mime", "numeric-mime",
        "list-mime", "object-mime", "missing-flag", "null-flag", "zero-flag",
        "one-flag", "string-flag", "list-flag", "object-flag",
    ],
)
def test_issue_428_missing_mime_exception_remains_fail_closed(
    tmp_path: Path, exists_at_export: Any, mime: Any, remove_exists: bool,
) -> None:
    document, _shape = _missing_decor_export(tmp_path / "source")
    row = document["content_manifest"][0]
    row["exists_at_export"] = exists_at_export
    row["mime"] = mime
    if remove_exists:
        row.pop("exists_at_export")
    with pytest.raises(ImportFailure) as invalid:
        import_export_api._content_state(document, False, tmp_path / "target")
    assert invalid.value.code == "invalid_content"


@pytest.mark.parametrize("field", ["asset_id", "hash"])
def test_issue_428_missing_asset_keeps_hash_identity_strict(
    tmp_path: Path, field: str,
) -> None:
    document, _shape = _missing_decor_export(tmp_path / "source")
    document["content_manifest"][0][field] = "b" * 64
    with pytest.raises(ImportFailure) as invalid:
        import_export_api._content_state(document, False, tmp_path / "target")
    assert invalid.value.code == "invalid_content"


def test_issue_428_missing_source_reuses_only_exact_target_blob(tmp_path: Path) -> None:
    data = b"target already has the canonical custom image"
    asset_id = hashlib.sha256(data).hexdigest()
    document, _shape = _missing_decor_export(
        tmp_path / "source", asset_id=asset_id,
    )
    target_assets = tmp_path / "target" / "houseplan" / "assets"
    target_assets.mkdir(parents=True)
    blob = target_assets / f"{asset_id}.png"
    blob.write_bytes(data)

    rows, confirmation = import_export_api._content_state(
        document, False, tmp_path / "target",
    )
    assert rows[0]["mime"] is None
    assert rows[0]["exists_at_export"] is False
    assert rows[0]["exists_on_target"] is True
    assert rows[0]["state"] == "available"
    assert confirmation is False

    blob.write_bytes(b"different bytes")
    rows, confirmation = import_export_api._content_state(
        document, False, tmp_path / "target",
    )
    assert rows[0]["exists_on_target"] is False
    assert rows[0]["state"] == "missing_preserved"
    assert confirmation is True


def _document(tmp_path: Path, kind: str = "full") -> dict:
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    document, _filename = create_export(
        runtime,
        {"config": _config(), "rev": 2},
        {"layout": {"lamp": {"x": 0.4, "y": 0.5, "s": "ground"}}, "rev": 3},
        kind=kind,
        space_id="ground" if kind == "space" else None,
        card_version="1.61.0",
        config_root=tmp_path,
    )
    return document


def _downgrade_document_to_v7(document: dict) -> dict:
    """Turn a current export into the exact accepted pre-v8 carrier."""
    document["model_version"] = 7
    for space in document["payload"]["config"].get("spaces") or []:
        space.pop("plan_graph", None)
        space.pop("wall_segments", None)
        for room in space.get("rooms") or []:
            room.pop("wall_ids", None)
        for opening in space.get("openings") or []:
            if opening.get("host"):
                opening["host"].pop("tq", None)
            if (opening.get("host") or {}).get("kind") == "wall":
                opening.pop("host", None)
        for draft in space.get("room_drafts") or []:
            for segment in draft.get("segments") or []:
                segment.pop("id", None)
        # The import tests below place a passage on the top room edge. In v9
        # an omitted thickness is a real zero wall and therefore cannot host
        # an opening; keep this legacy carrier explicitly physical instead of
        # relying on the pre-v9 ambiguity of a missing `walls` entry.
        space["walls"] = [{
            "key": "0.500000,0.000000@0.0000",
            "a": [0, 0], "b": [1, 0], "cm": 15,
        }]
    return document


def test_issue_265_python_lineage_matches_shared_fixture() -> None:
    fixture = json.loads(
        (Path(__file__).parents[1] / "test" / "fixtures" / "import-id-lineage.json").read_text()
    )
    for item in fixture["cases"]:
        root, layers, bounded = canonical_import_root(item["prefix"], item["value"])
        assert root == item["root"]
        assert layers == item["layers"]
        assert bounded is item["bounded"]
    for item in fixture["generated"]:
        value = item["seed"]
        for _index in range(item["wraps"]):
            value = f"{item['prefix']}_{value}_deadbeef"
        root, layers, bounded = canonical_import_root(item["prefix"], value)
        assert root == item["root"]
        assert layers == item["layers"]
        assert bounded is item["bounded"]


def test_import_document_canonicalizes_external_coordinates(tmp_path: Path) -> None:
    document = _document(tmp_path)
    document["model_version"] = 10
    space = document["payload"]["config"]["spaces"][0]
    space.pop("plan_graph")
    room = space["rooms"][0]
    room["poly"][0][0] = 0.1234567896
    # A v8 external document is one structural transaction: compatibility
    # geometry must accompany the edited room projection. Stable IDs do not
    # change merely because their carrier moved.
    by_id = {segment["id"]: segment for segment in space["wall_segments"]}
    for index, segment_id in enumerate(room["wall_ids"]):
        by_id[segment_id]["a"] = room["poly"][index]
        by_id[segment_id]["b"] = room["poly"][(index + 1) % len(room["poly"])]
    document["payload"]["layout"]["lamp"]["x"] = -0.1234567896

    parsed = parse_document(json.dumps(document).encode("utf-8"))

    assert parsed["payload"]["config"]["spaces"][0]["rooms"][0]["poly"][0][0] == 0.12345679
    assert parsed["payload"]["layout"]["lamp"]["x"] == -0.12345679


# --- issue #225: an attachment url carries a cache-buster ---------------------
#
# Legacy references look like "/houseplan_files/files/m1/doc.pdf?v=1783170649".
# The resolver used to compare the raw tail with its sanitized form, so the
# query made the name differ from itself: the reference read as internal (by
# prefix) yet non-canonical (by name), and _content_state refused the whole
# document. Every backup holding one attachment was impossible to import back.


@pytest.mark.parametrize("url, expected_tail", [
    (f"{FILES_URL}/m1/doc.pdf?v=1783170649", ("m1", "doc.pdf")),
    (f"{CONTENT_URL}/files/m1/doc.pdf?v=1783170649", ("m1", "doc.pdf")),
    (f"{FILES_URL}/m1/doc.pdf#page=2", ("m1", "doc.pdf")),
    (f"{FILES_URL}/m1/doc.pdf?v=1#page=2", ("m1", "doc.pdf")),
    (f"{FILES_URL}/m1/doc.pdf", ("m1", "doc.pdf")),
])
def test_issue_225_attachment_url_resolves_regardless_of_query(
    tmp_path: Path, url: str, expected_tail: tuple[str, str],
) -> None:
    """AC1: query and fragment address the transfer, never the file."""
    resolved = import_export_api._internal_path(tmp_path, url)
    assert resolved is not None, url
    kind, path = resolved
    assert kind == "attachment"
    assert path == tmp_path / FILES_DIR / expected_tail[0] / expected_tail[1]


@pytest.mark.parametrize("url", [
    f"{PLANS_URL}/f1.svg?v=1",
    f"{CONTENT_URL}/plans/_/f1.svg?v=1#page=2",
    f"{PLANS_URL}/f1.svg",
])
def test_issue_225_plan_url_resolves_regardless_of_query(tmp_path: Path, url: str) -> None:
    """AC1: the plan branch of the same resolver behaves identically."""
    resolved = import_export_api._internal_path(tmp_path, url)
    assert resolved == ("plan", tmp_path / PLANS_DIR / "f1.svg")


@pytest.mark.parametrize("url", [
    f"{FILES_URL}/../../secret.pdf?v=1",
    f"{FILES_URL}/m1/../../secret.pdf",
    f"{CONTENT_URL}/plans/_/../x.svg?v=1",
    f"{PLANS_URL}/../x.svg",
])
def test_issue_225_traversal_stays_closed_with_a_query(tmp_path: Path, url: str) -> None:
    """AC4: dropping the query must not widen what a path segment may be."""
    assert import_export_api._internal_path(tmp_path, url) is None


@pytest.mark.parametrize("url", [
    f"{FILES_URL}/m1/doc.pdf?x=/../../etc",
    f"{FILES_URL}/m1/doc.pdf#/../..",
])
def test_issue_225_hostile_looking_query_does_not_reject_a_valid_path(
    tmp_path: Path, url: str,
) -> None:
    """AC4a: the guard is the path split, not string filtering.

    A query may contain anything at all — slashes and dot-dots included — and
    still address the very same file. Rejecting on the sight of ".." would fail
    a legitimate reference while adding no protection: the path segments are
    what the resolver validates.
    """
    assert import_export_api._internal_path(tmp_path, url) == (
        "attachment", tmp_path / FILES_DIR / "m1" / "doc.pdf",
    )


def test_issue_225_external_url_is_still_external(tmp_path: Path) -> None:
    """AC5: nothing outside the internal namespaces became internal."""
    assert import_export_api._internal_path(
        tmp_path, "https://example.invalid/floor.svg?v=1",
    ) is None
    assert import_export_api._looks_internal("https://example.invalid/floor.svg?v=1") is False


@pytest.mark.parametrize("url", [
    f"https://evil.example{FILES_URL}/m1/doc.pdf",
    f"https://evil.example{CONTENT_URL}/files/m1/doc.pdf?v=1",
    f"//evil.example{FILES_URL}/m1/doc.pdf",
    f"https://evil.example{PLANS_URL}/f1.svg",
])
def test_issue_225_absolute_url_never_resolves_onto_a_local_file(
    tmp_path: Path, url: str,
) -> None:
    """AC5: only a same-document reference may be resolved by its path.

    A scheme or an authority means the path belongs to another host. Taking it
    would let a crafted document describe an outside link as a local file —
    the same inconsistency the resolver is meant to prevent, mirrored
    (review CODE-REVIEW-225-r1, M1).
    """
    assert import_export_api._internal_path(tmp_path, url) is None
    assert import_export_api._looks_internal(url) is False


@pytest.mark.parametrize("same_source, expected_state, expected_confirmation", [
    (True, "available", False),
    (False, "detach_required", True),
])
def test_issue_225_content_state_accepts_a_cache_busted_attachment(
    tmp_path: Path, same_source: bool, expected_state: str, expected_confirmation: bool,
) -> None:
    """AC2: both branches of the ownership question, neither an outright refusal."""
    url = f"{FILES_URL}/lamp/manual.pdf?v=1783170649"
    attachment = tmp_path / FILES_DIR / "lamp" / "manual.pdf"
    attachment.parent.mkdir(parents=True, exist_ok=True)
    attachment.write_bytes(b"%PDF-1.4\n")
    config = _config()
    config["markers"][0]["pdfs"] = [{"name": "Manual", "url": url}]
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    document, _ = create_export(
        runtime, {"config": config}, {"layout": {}}, kind="full", space_id=None,
        card_version="1.61.0", config_root=tmp_path,
    )
    rows, confirmation = import_export_api._content_state(document, same_source, tmp_path)
    assert [row["state"] for row in rows] == [expected_state]
    assert confirmation is expected_confirmation
    assert rows[0]["url"] == url, "the stored reference is preserved, cache-buster included"


def test_issue_225_backup_with_an_attachment_survives_a_full_round_trip(
    tmp_path: Path,
) -> None:
    """AC3: export then import the same document back, no manual edits."""
    url = f"{FILES_URL}/lamp/manual.pdf?v=1783170649"
    attachment = tmp_path / FILES_DIR / "lamp" / "manual.pdf"
    attachment.parent.mkdir(parents=True, exist_ok=True)
    attachment.write_bytes(b"%PDF-1.4\n")
    config = _config()
    config["markers"][0]["pdfs"] = [{"name": "Manual", "url": url}]
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    document, _ = create_export(
        runtime, {"config": config}, {"layout": {}}, kind="full", space_id=None,
        card_version="1.61.0", config_root=tmp_path,
    )
    response = create_preview(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={}),
        json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    content = response["preview"]["content"]
    assert [row["state"] for row in content] == ["available"]
    assert response["preview"]["confirmation_required"] is False


def test_background_defaults_and_store_migration_preserve_legacy_view() -> None:
    assert DEFAULT_CONFIG["settings"]["bg_mode"] == "daynight"
    assert DEFAULT_CONFIG["settings"]["sun_ray_origin"] == "inner"

    legacy = {
        "config": {
            "spaces": [{
                "id": "ground",
                "settings": {"bg_mode": "daynight", "future_space": 1},
            }],
            "markers": [],
            "settings": {"future_global": {"kept": True}},
            "future_root": "kept",
        },
        "rev": 17,
        "future_store": [1, 2],
    }
    migrated = migrate_config_background_mode(legacy)
    assert migrated["config"]["settings"] == {
        "future_global": {"kept": True}, "bg_mode": "static",
    }
    assert migrated["config"]["spaces"][0]["settings"] == {
        "bg_mode": "daynight", "future_space": 1,
    }
    assert migrated["rev"] == 17 and migrated["future_store"] == [1, 2]
    assert "bg_mode" not in legacy["config"]["settings"]
    assert migrate_config_background_mode(migrated) is migrated

    layout = {"layout": {}, "rev": 4}
    assert migrate_config_background_mode(layout) is layout


@pytest.mark.parametrize("mode", ["inherit", "on", "off"])
@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
def test_issue_876_lqi_visibility_transfer_keeps_local_mode_without_changing_target_global(
    tmp_path: Path, mode: str, kind: str, plan_only: bool,
) -> None:
    source = _config()
    source["settings"]["show_lqi"] = False
    source["settings"]["future_namespace"] = {"kept": 2}
    source["spaces"][0]["settings"] = {"show_lqi_mode": mode, "show_lqi": mode == "on"}
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": source}, {"layout": {}},
        kind=kind, space_id=None if kind == "full" else "ground", plan_only=plan_only,
        card_version="1.81.0", config_root=tmp_path,
    )
    parsed = parse_document(json.dumps(document).encode())
    settings = parsed["payload"]["config"]["spaces"][0]["settings"]
    assert settings["show_lqi_mode"] == mode
    assert settings["show_lqi"] is (mode == "on")
    if kind == "full":
        assert parsed["payload"]["config"]["settings"]["show_lqi"] is False
        assert parsed["payload"]["config"]["settings"]["future_namespace"] == {"kept": 2}
    else:
        target = _config()
        target["settings"]["show_lqi"] = True
        target["settings"]["future_namespace"] = {"kept": 3}
        before = copy.deepcopy(target["settings"])
        merged, _layout, _details = build_space_merge(parsed, target, {}, "skip")
        assert merged["spaces"][-1]["settings"]["show_lqi_mode"] == mode
        assert merged["settings"] == before


def test_background_mode_is_materialized_across_export_and_legacy_import(tmp_path: Path) -> None:
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    inherited = _config()
    inherited["settings"]["bg_mode"] = "daynight"
    inherited["spaces"][0].setdefault("settings", {}).pop("bg_mode", None)

    space_document, _ = create_export(
        runtime, {"config": inherited}, {"layout": {}},
        kind="space", space_id="ground", card_version="1.64.0", config_root=tmp_path,
    )
    exported_space = space_document["payload"]["config"]["spaces"][0]
    assert exported_space["settings"]["bg_mode"] == "daynight"

    full_document, _ = create_export(
        runtime, {"config": {**_config(), "settings": {}}}, {"layout": {}},
        kind="full", space_id=None, card_version="1.64.0", config_root=tmp_path,
    )
    assert full_document["payload"]["config"]["settings"]["bg_mode"] == "static"

    full_document["payload"]["config"]["settings"].pop("bg_mode")
    parsed_full = parse_document(json.dumps(full_document).encode())
    assert parsed_full["payload"]["config"]["settings"]["bg_mode"] == "static"

    space_document["payload"]["config"]["spaces"][0]["settings"].pop("bg_mode")
    parsed_space = parse_document(json.dumps(space_document).encode())
    assert parsed_space["payload"]["config"]["spaces"][0]["settings"]["bg_mode"] == "static"
    target = _config()
    target["settings"]["bg_mode"] = "daynight"
    merged, _layout, _details = build_space_merge(parsed_space, target, {}, "skip")
    assert merged["spaces"][-1]["settings"]["bg_mode"] == "static"


def test_issue_577_full_export_preserves_sun_ray_origin(tmp_path: Path) -> None:
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    config = _config()
    config["settings"]["sun_ray_origin"] = "outer"
    document, _ = create_export(
        runtime, {"config": config}, {"layout": {}},
        kind="full", space_id=None, card_version="1.76.0", config_root=tmp_path,
    )
    assert document["payload"]["config"]["settings"]["sun_ray_origin"] == "outer"
    parsed = parse_document(json.dumps(document).encode())
    assert parsed["payload"]["config"]["settings"]["sun_ray_origin"] == "outer"


@pytest.mark.parametrize("value", [True, False])
def test_issue_792_full_export_and_import_preserve_device_battery(tmp_path: Path, value: bool) -> None:
    """The optional installation-wide preference survives a full backup."""
    config = _config()
    config["settings"]["show_device_battery"] = value
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config}, {"layout": {}},
        kind="full", space_id=None, card_version="review", config_root=tmp_path,
    )
    assert document["payload"]["config"]["settings"]["show_device_battery"] is value
    parsed = parse_document(json.dumps(document).encode())
    assert parsed["payload"]["config"]["settings"]["show_device_battery"] is value


def test_issue_661_full_export_and_import_preserve_the_moon(tmp_path: Path) -> None:
    """#661 AC9: `settings.moon` travels with a full backup both ways."""
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    for value in (True, False):
        config = _config()
        config["settings"]["moon"] = value
        document, _ = create_export(
            runtime, {"config": config}, {"layout": {}},
            kind="full", space_id=None, card_version="1.79.0", config_root=tmp_path,
        )
        assert document["payload"]["config"]["settings"]["moon"] is value
        parsed = parse_document(json.dumps(document).encode())
        assert parsed["payload"]["config"]["settings"]["moon"] is value


@pytest.mark.parametrize(
    ("kind", "plan_only"),
    [("full", False), ("space", False), ("space", True)],
    ids=["full", "space", "plan-only"],
)
def test_493_import_authority_preserves_or_replaces_global_namespaces(
    tmp_path: Path, kind: str, plan_only: bool,
) -> None:
    source = _config()
    source["settings"].update({
        "source_known": True,
        "show_device_battery": True,
        "source_future": {"sentinel": "source"},
    })
    source["settings"].pop("summary_panel", None)
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="source-instance"),
        {"config": source, "rev": 2}, {"layout": {}, "rev": 3},
        kind=kind, space_id="ground" if kind == "space" else None,
        plan_only=plan_only, card_version="review", config_root=tmp_path,
    )
    current = _config()
    current["settings"].update({
        "summary_panel": {
            "version": 1, "title": "Target", "show_on_mobile": True, "blocks": [],
        },
        "target_known": False,
        "show_device_battery": False,
        "target_future": {"sentinel": "target"},
    })
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="target-instance", import_previews={})
    preview = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice",
        duplicate_policy="skip", current_config_data={"config": current, "rev": 7},
        current_layout_data={"layout": {}, "rev": 8}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, preview["token"], "alice")
    imported, _layout, _details = prepare_apply(
        candidate, current, {}, confirm_missing_content=True,
    )
    if kind == "full":
        assert "summary_panel" not in imported["settings"]
        assert imported["settings"]["source_known"] is True
        assert imported["settings"]["show_device_battery"] is True
        assert imported["settings"]["source_future"] == {"sentinel": "source"}
        assert "target_future" not in imported["settings"]
    else:
        assert imported["settings"] == current["settings"]


def test_strict_parser_rejects_duplicate_proto_and_future_model(tmp_path: Path) -> None:
    with pytest.raises(ImportFailure, match="Duplicate") as duplicate:
        parse_document(b'{"format":"houseplan-export","format":"houseplan-export"}')
    assert duplicate.value.code == "invalid_json"
    with pytest.raises(ImportFailure) as proto:
        parse_document(b'{"__proto__":{},"format":"houseplan-export"}')
    assert proto.value.code == "invalid_json"
    document = _document(tmp_path)
    document["model_version"] = 999
    with pytest.raises(ImportFailure) as future:
        parse_document(json.dumps(document).encode())
    assert future.value.code == "future_model"
    document = _document(tmp_path)
    document["model_version"] = True
    with pytest.raises(ImportFailure) as boolean:
        parse_document(json.dumps(document).encode())
    assert boolean.value.code == "invalid_format"


@pytest.mark.parametrize("value", ["abc", {"bad": 1}, -1, 10**20, True])
def test_parser_rejects_invalid_dropped_marker_link_counter(tmp_path: Path, value: Any) -> None:
    document = _document(tmp_path)
    document["transfer"]["dropped_marker_links"] = value
    with pytest.raises(ImportFailure) as invalid:
        parse_document(json.dumps(document).encode())
    assert invalid.value.code == "invalid_format"


def test_full_preview_drops_dormant_broken_and_duplicate_links(tmp_path: Path) -> None:
    document = _document(tmp_path)
    markers = document["payload"]["config"]["markers"]
    markers.extend([
        {"id": "plain", "binding": "virtual", "is_light": False},
        {"id": "dumb", "binding": "virtual", "is_light": True},
        {
            "id": "controller", "binding": "virtual",
            "controls": [
                "marker:missing", "marker:plain", "marker:dumb", "marker:dumb",
                "switch.keep",
            ],
        },
    ])
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    assert response["preview"]["dropped_marker_links"] == 3
    candidate = get_candidate(runtime, response["token"], "alice")
    assert candidate["document"]["payload"]["config"] == document["payload"]["config"]
    imported = candidate["target_config"]
    controller = next(marker for marker in imported["markers"] if marker["id"] == "controller")
    assert controller["controls"] == ["marker:dumb", "switch.keep"]


def test_full_import_rejects_duplicate_active_marker_ids(tmp_path: Path) -> None:
    document = _document(tmp_path)
    document["payload"]["config"]["markers"].append({
        "id": "lamp", "binding": "virtual", "name": "Ambiguous duplicate",
    })
    with pytest.raises(ImportFailure) as invalid:
        create_preview(
            SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={}),
            json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
            current_config_data={"config": _config(), "rev": 1},
            current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
        )
    assert invalid.value.code == "invalid_config"
    assert str(invalid.value) == "duplicate active marker id"


@pytest.mark.parametrize("kind", ["self", "cycle"])
def test_full_preview_repairs_self_and_cycle_but_ordinary_write_stays_strict(kind: str, tmp_path: Path) -> None:
    document = _document(tmp_path)
    markers = document["payload"]["config"]["markers"]
    if kind == "self":
        markers.append({
            "id": "self", "binding": "virtual", "is_light": True,
            "controls": ["marker:self"],
        })
        expected = "marker_control_self"
    else:
        markers.extend([
            {"id": "a", "binding": "virtual", "is_light": True, "controls": ["marker:b"]},
            {"id": "b", "binding": "virtual", "is_light": True, "controls": ["marker:a"]},
        ])
        expected = "marker_control_cycle"
    with pytest.raises(wsapi.MarkerControlError) as invalid:
        wsapi.validate_marker_controls(document["payload"]["config"], validate_all=True)
    assert invalid.value.code == expected
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    wsapi.validate_marker_controls(candidate["target_config"], validate_all=True)
    assert response["preview"]["recovery"]["counts"] == {"controls": 1}
    repaired = {marker["id"]: marker for marker in candidate["target_config"]["markers"]}
    assert repaired["self" if kind == "self" else "b"]["controls"] is None
    assert candidate["document"]["payload"]["config"]["markers"] == markers


@pytest.mark.parametrize("kind", ["full", "space"])
def test_invalid_passage_import_is_rejected_before_preview(kind: str, tmp_path: Path) -> None:
    document = _document(tmp_path, kind)
    document["payload"]["config"]["spaces"][0]["openings"] = [{
        "id": "forged-passage", "type": "passage", "x": 0.5, "y": 0.5,
        "angle": 0, "length": 0.09, "lock": "lock.private",
    }]
    _downgrade_document_to_v7(document)
    with pytest.raises(ImportFailure) as invalid:
        create_preview(
            SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={}),
            json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
            current_config_data={"config": _config(), "rev": 1},
            current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
        )
    assert invalid.value.code == "invalid_passage_fields"
    assert "lock.private" not in str(invalid.value)


def test_canonical_passage_import_survives_space_id_remap(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    document["payload"]["config"]["spaces"][0]["openings"] = [{
        "id": "passage", "type": "passage", "x": 0.5, "y": 0,
        "angle": 0, "length": 0.09, "future": {"kept": True},
    }]
    _downgrade_document_to_v7(document)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    # create_preview owns the v7→current-model materialization before the merge. Calling
    # build_space_merge again with the untouched v7 source would deliberately
    # bypass that production boundary and mix model versions.
    merged = candidate["target_config"]
    passage = merged["spaces"][-1]["openings"][0]
    assert passage["type"] == "passage"
    assert passage["id"] != "passage"
    assert passage["future"] == {"kept": True}


def test_canonical_passage_full_preview_preserves_geometry_and_extensions(tmp_path: Path) -> None:
    document = _document(tmp_path, "full")
    document["payload"]["config"]["spaces"][0]["openings"] = [{
        "id": "passage", "type": "passage", "x": 0.4, "y": 0,
        "angle": 0, "length": 0.12, "future": {"kept": True},
    }]
    _downgrade_document_to_v7(document)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    assert candidate["document"]["payload"]["config"]["spaces"][0]["openings"] == [{
        "id": "passage", "type": "passage", "x": 0.4, "y": 0,
        "angle": 0, "length": 0.12, "future": {"kept": True},
    }]


@pytest.mark.parametrize("current_kind", ["empty", "other"])
def test_full_preview_preserves_legacy_near_end_partition_opening(
    tmp_path: Path, current_kind: str,
) -> None:
    document = _document(tmp_path, "full")
    document["model_version"] = 10
    space = document["payload"]["config"]["spaces"][0]
    space.pop("plan_graph")
    space["partitions"] = [{
        "id": "wall", "a": [0, 0], "b": [1, 0], "cm": 100,
    }]
    space["openings"] = [{
        "id": "legacy-door", "type": "door", "x": 0.1, "y": 0,
        "angle": 0, "length": 0.2,
        "host": {"kind": "partition", "id": "wall", "t": 0.1},
    }]
    current = (
        {"spaces": [], "markers": [], "settings": {}}
        if current_kind == "empty" else _config()
    )
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice",
        duplicate_policy="skip", current_config_data={"config": current, "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    restored = candidate["document"]["payload"]["config"]["spaces"][0]
    assert restored["openings"][0]["host"]["t"] == 0.1


def test_layout_writer_preserves_unrelated_metadata_and_removes_only_named_keys() -> None:
    stored = {
        "layout": {"old": {"x": 0, "y": 0}}, "rev": 4,
        "repair_backup": {"space": "ground"}, "optimize_pending": {"target": True},
        "future_metadata": {"kept": True},
    }
    result = layout_store_payload(
        stored, {"new": {"x": 1, "y": 1}}, 5, remove=("optimize_pending",)
    )
    assert result["repair_backup"] == {"space": "ground"}
    assert result["future_metadata"] == {"kept": True}
    assert "optimize_pending" not in result
    assert result["layout"] == {"new": {"x": 1, "y": 1}}
    assert result["rev"] == 5


def test_export_is_not_locked_by_legacy_room_drafts(tmp_path: Path) -> None:
    """#529: возможность забрать бэкап — последняя линия обороны.

    Экспорт зовёт ту же миграцию модели стен, что и карточка, поэтому конфиг с
    наследием `room_drafts` при текущей версии модели запирал и её: план нельзя
    было ни отредактировать, ни выгрузить, чтобы починить руками.
    """
    config = _config()
    config["model_version"] = PLAN_MODEL_VERSION
    config["spaces"][0]["room_drafts"] = []
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")

    document, filename = create_export(
        runtime,
        {"config": config, "rev": 1},
        {"layout": {}},
        kind="full", space_id=None, card_version="1.74.0", config_root=tmp_path,
    )

    assert filename.endswith(".json")
    assert all(
        "room_drafts" not in space for space in document["payload"]["config"]["spaces"]
    )


def test_full_export_has_versioned_envelope_and_live_layout(tmp_path: Path) -> None:
    config = _config()
    config["markers"].append({"id": "gone", "binding": "virtual", "removed": True})
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    document, filename = create_export(
        runtime,
        {"config": config, "rev": 1},
        {"layout": {
            "lamp": {"x": 0.4, "y": 0.5, "s": "ground"},
            "gone": {"x": 0.1, "y": 0.2, "s": "ground"},
        }},
        kind="full", space_id=None, card_version="1.61.0", config_root=tmp_path,
    )
    assert document["format"] == "houseplan-export"
    assert document["export_version"] == 2
    assert document["model_version"] == PLAN_MODEL_VERSION
    assert "model_version" not in document["payload"]["config"]
    assert document["source_fingerprint"].startswith("sha256:")
    assert set(document["payload"]["layout"]) == {"lamp"}
    assert document["placement_manifest"][0]["layout_id"] == "lamp"
    assert filename.startswith("houseplan-full-") and filename.endswith(".json")


def _plan_only_source() -> tuple[dict[str, Any], dict[str, Any]]:
    config = _config()
    # Author this fixture in the historical representation, then explicitly
    # migrate the complete geometry below. Never mutate a current projection.
    config["model_version"] = 10
    for source_space in config["spaces"]:
        source_space.pop("plan_graph")
    space = config["spaces"][0]
    space.update({
        "cell_cm": 5,
        "plan_url": "https://example.invalid/floor.svg",
        "plan_x": 0.1,
        "plan_y": -0.2,
        "plan_scale_x": 1.2,
        "plan_scale_y": 0.8,
        "plan_angle": 15,
        "plan_opacity": 0.375,
        "settings": {
            "show_names": True, "north_deg": 90, "sun_rays": True,
            "future_binding": "sensor.secret",
        },
        "future_space": {"entity": "sensor.secret"},
        "openings": [{
            "id": "window", "type": "window", "x": 0.5, "y": 0.5,
            "angle": 0, "length": 0.2, "contact": "binary_sensor.window",
            "lock": "lock.window", "invert": True, "flip_h": True,
            "host": {"kind": "partition", "id": "partition", "t": 0.5},
            "future_opening": "sensor.secret",
        }],
        # Keep this fixture current. Legacy walls and room drafts are covered by
        # the dedicated migration cases below and must not leak into v10 exports.
        "walls": [],
        "partitions": [{"id": "partition", "a": [0, 0.5], "b": [1, 0.5], "cm": 12}],
        "wall_columns": [{"id": "column", "shape": "circle", "center": [0.2, 0.2], "cm": 30}],
        "stairs": [{
            "id": "stairs", "kind": "straight", "x": 0.35, "y": 0.45,
            "angle": 12.5, "direction": "forward", "length": 0.2, "width": 0.1, "height_cm": 280,
            "color": "#123456", "opacity": 0.75,
            "fill_color": "#abcdef", "fill_opacity": 0.2,
            "target_space_id": "upper", "undercut": True, "future_stair": "drop",
        }, {
            "id": "helix", "kind": "spiral", "x": 0.6, "y": 0.6, "angle": 35,
            "direction": "counterclockwise", "radius": 0.08, "descending": True,
            "target_space_id": "upper",
        }],
        "decor": [
            {
                "id": "modern", "kind": "text", "x": 0.2, "y": 0.2,
                "text": "Temp {sensor.kitchen} / {climate.hall.current_temperature} °C",
                "future_decor": "sensor.secret",
            },
            {
                "id": "legacy", "kind": "text", "x": 0.3, "y": 0.3,
                "text": "Tank {} / {}", "entity": "sensor.tank",
                "attr": "level", "unit": "%",
            },
            {
                "id": "static", "kind": "text", "x": 0.4, "y": 0.4,
                "text": "Literal {not a reference} and sensor.user_text",
            },
            {
                "id": "furniture", "kind": "furniture", "symbol": "sofa",
                "x": 0.5, "y": 0.5, "w": 0.2, "h": 0.1, "angle": 10,
                "flip_h": True, "flip_v": False,
            },
        ],
    })
    room = space["rooms"][0]
    room.update({
        "area": "living-area",
        "settings": {
            "fill_mode": "custom", "custom_fill": {"c": "#123456", "a": 0.4},
            "temp_min": 18.5, "temp_max": 24,
            "temp_source": "sensor.room_temp", "hum_source": "sensor.room_humidity",
            "future_room_binding": "sensor.secret",
        },
        "future_room": "sensor.secret",
    })
    config["markers"].append({
        "id": "note", "binding": "virtual", "space": "ground",
        "room_id": "living", "name": "Boiler", "icon": "mdi:fire",
    })
    layout = {
        "lamp": {"x": 0.4, "y": 0.5, "s": "ground"},
        "note": {"x": 0.2, "y": 0.3, "s": "ground"},
        "lg_light.group": {"x": 0.1, "y": 0.1, "s": "ground"},
        "auto-device": {"x": 0.8, "y": 0.8, "s": "ground"},
        "rl_living": {
            "x": 0.45, "y": 0.55, "s": "ground", "k": 1.4,
            "future": "drop",
        },
        "rl_other": {"x": 0.1, "y": 0.1, "s": "other"},
    }
    return commit_wall_segment_model(config)[0], layout


def test_plan_only_export_projects_geometry_and_round_trips_room_labels(tmp_path: Path) -> None:
    config, layout = _plan_only_source()
    config['spaces'][0]['settings']['label_co2'] = True
    config['spaces'][0]['rooms'][0]['settings']['co2_source'] = 'entity:sensor.room_co2'
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    document, _ = create_export(
        runtime, {"config": config}, {"layout": layout}, kind="space",
        space_id="ground", plan_only=True, card_version="review", config_root=tmp_path,
    )
    payload = document["payload"]
    exported = payload["config"]["spaces"][0]
    assert document["transfer"] == {"dropped_marker_links": 0, "plan_only": True}
    assert payload["config"]["markers"] == []
    assert payload["layout"] == {
        "rl_living": {"x": 0.45, "y": 0.55, "s": "ground", "k": 1.4},
    }
    assert document["placement_manifest"] == [{
        "layout_id": "rl_living", "space_id": "ground", "owner": "room_label",
        "owner_id": "living", "binding": None, "label": None, "icon": None,
    }]
    assert document["content_manifest"][0]["url"] == "https://example.invalid/floor.svg"
    assert all(item.get("owner") != "marker" for item in document["content_manifest"])

    assert "future_space" not in exported
    assert exported["plan_opacity"] == 0.375
    assert exported["settings"] == {
        "show_names": True, "north_deg": 90, "sun_rays": True, "bg_mode": "static",
        "label_co2": True, "hide_openings": True,
        "name_color": {"c": "#55606c", "a": 0.8}, "wall_fill": {"c": "#ffffff", "a": 1},
    }
    room = exported["rooms"][0]
    assert "area" not in room and "future_room" not in room
    assert room["settings"] == {
        "fill_mode": "custom", "custom_fill": {"c": "#123456", "a": 0.4},
        "temp_min": 18.5, "temp_max": 24,
    }
    opening = exported["openings"][0]
    assert opening["flip_h"] is True
    assert opening["host"] == {"kind": "partition", "id": "partition", "t": 1.0, "tq": ["1", "1"]}
    assert [opening["x"], opening["y"]] == [0.5, 0.5]
    assert not {"contact", "lock", "invert", "future_opening"} & set(opening)
    by_id = {item["id"]: item for item in exported["decor"]}
    assert by_id["modern"]["text"] == "Temp — / — °C"
    assert by_id["legacy"]["text"] == "Tank — / —"
    assert not {"entity", "attr", "unit"} & set(by_id["legacy"])
    assert by_id["static"]["text"] == "Literal {not a reference} and sensor.user_text"
    assert by_id["furniture"]["symbol"] == "sofa"
    assert by_id["furniture"]["flip_h"] is True
    assert by_id["furniture"]["flip_v"] is False
    assert exported["stairs"] == [{
        "id": "stairs", "kind": "straight", "x": 0.35, "y": 0.45,
        "angle": 12.5, "direction": "forward", "target_space_id": "upper",
        "length": 0.2, "width": 0.1, "height_cm": 280, "undercut": True,
        "color": "#123456", "opacity": 0.75,
        "fill_color": "#abcdef", "fill_opacity": 0.2,
    }, {
        "id": "helix", "kind": "spiral", "x": 0.6, "y": 0.6, "angle": 35,
        "direction": "counterclockwise", "radius": 0.08, "descending": True,
        "target_space_id": "upper",
    }]

    parsed = parse_document(json.dumps(document).encode())
    preview = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
        registry_snapshot={"areas": set()},
    )
    assert preview["preview"]["plan_only"] is True
    assert preview["preview"]["counts"]["markers"] == 0
    assert preview["preview"]["counts"]["layout"] == 1
    assert preview["preview"]["duplicates"] == 0
    assert preview["preview"]["missing_areas"] == []
    assert preview["preview"]["bindings"] == {
        "device": 0, "entity": 0, "virtual": 0,
        "active": 0, "disabled": 0, "missing": 0,
    }
    candidate = get_candidate(runtime, preview["token"], "alice")
    refreshed = revalidate_candidate(
        candidate, {"config": {"spaces": [], "markers": []}, "rev": 2},
        {"layout": {}, "rev": 3}, duplicate_policy="skip", config_root=tmp_path,
    )
    assert refreshed["preview"]["plan_only"] is True
    merged, merged_layout, details = prepare_apply(
        candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=False,
    )
    assert merged["markers"] == []
    assert merged["spaces"][0]["plan_opacity"] == 0.375
    assert merged["spaces"][0]["coordinate_version"] == 1
    assert merged["spaces"][0]["cell_cm"] == 1
    imported_room = merged["spaces"][0]["rooms"][0]
    assert imported_room.get("area") is None
    assert merged["spaces"][0]["stairs"][0]["target_space_id"] is None
    assert merged["spaces"][0]["stairs"][0]["height_cm"] == 280
    assert merged["spaces"][0]["stairs"][0]["undercut"] is True
    assert merged["spaces"][0]["stairs"][1]["descending"] is True
    assert merged_layout == {
        "rl_" + imported_room["id"]: {
            "x": 2.25, "y": 2.75, "s": details["space_id"], "k": 1.4,
        },
    }
    assert parsed["transfer"]["plan_only"] is True


def test_issue1394_single_space_transfer_keeps_original_multifloor_home(tmp_path: Path) -> None:
    """Limited presentation is not permission to prune the original document."""
    config, layout = _plan_only_source()
    upper = copy.deepcopy(_config()["spaces"][0])
    upper["id"] = "upper"
    upper["title"] = "Upper"
    config["spaces"].append(upper)
    before, before_layout = copy.deepcopy(config), copy.deepcopy(layout)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    full, _ = create_export(runtime, {"config": config}, {"layout": layout}, kind="full", space_id=None,
                            card_version="review", config_root=tmp_path)
    assert full["payload"]["config"]["spaces"][0]["stairs"][0]["target_space_id"] == "upper"
    assert full["payload"]["config"]["spaces"][0]["stairs"][1]["descending"] is True
    for plan_only in (False, True):
        document, _ = create_export(runtime, {"config": config}, {"layout": layout}, kind="space",
                                    space_id="ground", plan_only=plan_only, card_version="review", config_root=tmp_path)
        preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
                                 current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
                                 current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
                                 registry_snapshot={"areas": set()})
        candidate = get_candidate(runtime, preview["token"], "alice")
        imported, _, _ = prepare_apply(candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=False)
        assert len(imported["spaces"]) == 1
        assert imported["spaces"][0]["stairs"][0]["target_space_id"] is None
        imported["spaces"][0]["title"] = "Edited after import in HA"
        assert commit_wall_segment_model(imported)[0]["spaces"][0]["title"] == "Edited after import in HA"
    assert config == before
    assert layout == before_layout


def test_ordinary_space_export_is_unchanged_when_plan_only_is_false(tmp_path: Path) -> None:
    config, layout = _plan_only_source()
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    implicit, _implicit_name = create_export(
        runtime, {"config": config}, {"layout": layout}, kind="space",
        space_id="ground", card_version="review", config_root=tmp_path,
    )
    explicit, _explicit_name = create_export(
        runtime, {"config": config}, {"layout": layout}, kind="space",
        space_id="ground", plan_only=False, card_version="review", config_root=tmp_path,
    )
    for value in (implicit, explicit):
        value.pop("created_at")
    assert implicit == explicit
    assert "plan_only" not in implicit["transfer"]
    assert implicit["payload"]["config"]["markers"]
    settings = implicit["payload"]["config"]["spaces"][0]["rooms"][0]["settings"]
    assert settings["temp_min"] == 18.5
    assert settings["temp_max"] == 24
    assert settings["future_room_binding"] == "sensor.secret"
    assert set(implicit["payload"]["layout"]) == {
        key for key, pos in layout.items() if pos.get("s") == "ground"
    }


@pytest.mark.parametrize(
    "mutation",
    [
        "marker", "layout", "area", "temperature", "opening", "legacy_decor",
        "live_token", "unknown", "placement", "layout_scale",
        "marker_content", "invalid_content",
    ],
)
def test_parser_rejects_forged_plan_only_privacy_claim(
    tmp_path: Path, mutation: str,
) -> None:
    config, layout = _plan_only_source()
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config}, {"layout": layout},
        kind="space", space_id="ground", plan_only=True,
        card_version="review", config_root=tmp_path,
    )
    space = document["payload"]["config"]["spaces"][0]
    if mutation == "marker":
        document["payload"]["config"]["markers"].append({
            "id": "forged", "binding": "virtual", "name": "Forged",
        })
    elif mutation == "layout":
        document["payload"]["layout"]["sensor.secret"] = {
            "x": 0.1, "y": 0.2, "s": "ground",
        }
        document["placement_manifest"].append({
            "layout_id": "sensor.secret", "space_id": "ground",
            "owner": "auto_device", "owner_id": "sensor.secret",
            "binding": "device:sensor.secret", "label": None, "icon": None,
        })
    elif mutation == "area":
        space["rooms"][0]["area"] = "secret-area"
    elif mutation == "temperature":
        space["rooms"][0].setdefault("settings", {})["temp_source"] = "sensor.secret"
    elif mutation == "opening":
        space["openings"][0]["contact"] = "binary_sensor.secret"
    elif mutation == "legacy_decor":
        space["decor"][0]["entity"] = "sensor.secret"
    elif mutation == "live_token":
        space["decor"][0]["text"] = "Leaked {sensor.secret}"
    elif mutation == "unknown":
        space["future_binding"] = "sensor.secret"
    elif mutation == "placement":
        document["placement_manifest"][0]["owner"] = "auto_device"
    elif mutation == "layout_scale":
        document["payload"]["layout"]["rl_living"]["k"] = "sensor.secret"
    elif mutation == "marker_content":
        document["content_manifest"].append({"owner": "marker"})
    elif mutation == "invalid_content":
        document["content_manifest"].append("sensor.secret")
    with pytest.raises(ImportFailure) as invalid:
        parse_document(json.dumps(document).encode())
    assert invalid.value.code == "invalid_format"


@pytest.mark.parametrize("value", [1, "true", None, {}, []])
def test_parser_requires_strict_plan_only_boolean(tmp_path: Path, value: Any) -> None:
    document = _document(tmp_path, "space")
    document["transfer"]["plan_only"] = value
    with pytest.raises(ImportFailure) as invalid:
        parse_document(json.dumps(document).encode())
    assert invalid.value.code == "invalid_format"


def test_plan_only_cannot_be_requested_for_full_export(tmp_path: Path) -> None:
    with pytest.raises(ImportFailure) as invalid:
        create_export(
            SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": _config()}, {"layout": {}},
            kind="full", space_id=None, plan_only=True,
            card_version="review", config_root=tmp_path,
        )
    assert invalid.value.code == "invalid_format"


@pytest.mark.parametrize("experimental_settings", [{}, {"real_3d": True, "volumetric_view": False},
                                                     {"real_3d": True, "volumetric_view": True}])
def test_full_export_import_round_trip_restores_model_version(tmp_path: Path, experimental_settings) -> None:
    """Restore the model and ordinary settings from stable and experimental backups."""
    document = _document(tmp_path)
    document["payload"]["config"]["settings"].update(experimental_settings)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    config, _layout, _details = prepare_apply(
        candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=False,
    )
    assert config["model_version"] == document["model_version"] == PLAN_MODEL_VERSION
    expected = _config()
    expected["settings"].update(experimental_settings)
    assert config == normalize_room_appearance(normalize_pair(expected, {})[0])


def test_issue_836_dev_label_rides_the_envelope_and_imports(tmp_path: Path) -> None:
    """К8: `build` only with a label, next to integration_version; import accepts it."""
    source = "024b6595" + "1" * 32
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    data = ({"config": _config(), "rev": 2}, {"layout": {}, "rev": 3})
    plain, _ = create_export(runtime, *copy.deepcopy(data), kind="full", space_id=None,
                             card_version="1.80.1", config_root=tmp_path)
    labelled, _ = create_export(runtime, *copy.deepcopy(data), kind="full", space_id=None,
                                card_version="1.80.1", config_root=tmp_path,
                                build={"channel": "dev", "source": source})
    assert "build" not in plain
    assert labelled["build"] == {"channel": "dev", "source": source}
    keys = list(labelled)
    assert keys[keys.index("integration_version") + 1] == "build"
    assert [key for key in keys if key != "build"] == list(plain), "envelope order unchanged"
    def strip(document: dict) -> dict:
        return {k: v for k, v in document.items() if k not in {"build", "created_at"}}

    assert strip(labelled) == strip(plain)

    response = create_preview(
        runtime, json.dumps(labelled).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    config, _layout, _details = prepare_apply(
        candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=False,
    )
    assert config == normalize_room_appearance(normalize_pair(_config(), {})[0])
    assert "build" not in config


@pytest.mark.parametrize("scale", [1, 5, 2.54, 1.375, None])
def test_coordinate_import_scales_only_incoming_space_and_only_once(tmp_path, scale):
    source, current = _config(), _config()
    if scale is not None:
        source["spaces"][0]["cell_cm"] = scale
    current["spaces"][0]["cell_cm"] = 7
    current["markers"] = []
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    layout = {"lamp": {"s": "ground", "x": .25, "y": -.125}}
    for stage in range(2):
        source_id = source["spaces"][-1]["id"]
        document, _ = create_export(runtime, {"config": source}, {"layout": layout}, kind="space",
            space_id=source_id, card_version="test", config_root=tmp_path)
        preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
            current_config_data={"config": current, "rev": stage}, current_layout_data={"layout": {}, "rev": stage},
            config_root=tmp_path)
        candidate = get_candidate(runtime, preview["token"], "alice")
        source, layout, details = prepare_apply(candidate, current, {}, confirm_missing_content=True)
        assert source["spaces"][0]["cell_cm"] == 7
        migrated = source["spaces"][-1]
        assert migrated["id"] == details["space_id"]
        assert migrated["coordinate_version"] == migrated["cell_cm"] == 1
        factor = scale or 5
        assert migrated["view_box"] == [0, 0, factor, factor]
        assert migrated["rooms"][0]["poly"] == [[0, 0], [factor, 0], [factor, factor]]
        assert list(layout.values()) == [{"s": migrated["id"], "x": .25 * factor, "y": -.125 * factor}]


def _decor_1847_config(coordinates: dict, *, explicit: bool = False) -> dict:
    line = {"id": "line", "kind": "line", "x1": 0, "y1": 0, "x2": .1, "y2": .1, "width": 2}
    text = {"id": "text", "kind": "text", "x": .2, "y": .3, "text": "Room", "size": "s", "scale": 1.5}
    if explicit:
        line["width_cm"] = .9
        text["size_cm"] = 11
    return {"model_version": PLAN_MODEL_VERSION, "spaces": [{
        "id": "f1", "title": "Floor", "view_box": [0, 0, 1, 1], "rooms": [],
        "plan_graph": {"version": 1, "nodes": [], "edges": [], "rooms": [], "dependencies": []},
        "decor": [line, text], **coordinates,
    }], "markers": []}


def _assert_decor_1847(config: dict, factor: float, width_cm: float, size_cm: float) -> None:
    line, text = config["spaces"][-1]["decor"]
    assert (line["width_cm"], text["size_cm"]) == pytest.approx((width_cm, size_cm))
    assert (line["x1"], line["y1"], line["x2"], line["y2"], text["x"], text["y"]) == pytest.approx(
        (0, 0, .1 * factor, .1 * factor, .2 * factor, .3 * factor))
    assert "width" not in line and "size" not in text and "scale" not in text


@pytest.mark.parametrize("kind", ["space", "full"])
@pytest.mark.parametrize("coordinates,factor,explicit", [
    ({"coordinate_version": 1}, 1, False),
    ({"coordinate_version": 1, "cell_cm": 1}, 1, False),
    ({}, 5, False),
    ({"cell_cm": 5}, 5, False),
    ({"cell_cm": 2.54}, 2.54, False),
    ({"coordinate_version": 1}, 1, True),
])
def test_1847_decor_keeps_physical_units_through_preview_apply_and_reimport(
    tmp_path: Path, kind: str, coordinates: dict, factor: float, explicit: bool,
) -> None:
    from custom_components.houseplan.core.import_export import prepare_preview

    rt = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="1847")
    config = _decor_1847_config(coordinates, explicit=explicit)
    sizes = (.9, 11) if explicit else (.48 * factor, 7.2 * factor)
    for _ in range(2):
        # Render the old wire form directly: the export writer may already canonicalize it.
        document = {"format": "houseplan-export", "export_version": 1, "kind": kind,
                    "model_version": PLAN_MODEL_VERSION, "payload": {"config": config, "layout": {}},
                    "placement_manifest": [], "content_manifest": []}
        preview, candidate = prepare_preview(rt, json.dumps(document).encode(), owner_id="review-owner",
            duplicate_policy="skip", current_config_data={}, current_layout_data={}, config_root=tmp_path)
        assert preview["preview"]["kind"] == kind
        _assert_decor_1847(candidate["target_config"], factor, *sizes)
        config, _, _ = prepare_apply(candidate, {}, {}, confirm_missing_content=True)
        _assert_decor_1847(config, factor, *sizes)


@pytest.mark.parametrize("coordinates", [
    {"coordinate_version": 2}, {"coordinate_version": True},
    {"coordinate_version": 1, "cell_cm": 5}, {"cell_cm": "unknown"}, {"cell_cm": 0},
])
def test_1847_invalid_coordinate_units_do_not_get_a_guessed_default(coordinates: dict) -> None:
    config = _decor_1847_config(coordinates)
    document = {"format": "houseplan-export", "export_version": 1, "kind": "full",
                "model_version": PLAN_MODEL_VERSION, "payload": {"config": config, "layout": {}},
                "placement_manifest": [], "content_manifest": []}
    with pytest.raises(ImportFailure) as error:
        parse_document(json.dumps(document).encode())
    assert error.value.code == "invalid_config"


async def test_1847_startup_migrates_v1_decor_without_cell_and_persists_once(hass: HomeAssistant) -> None:
    from custom_components.houseplan.store import create_data

    store = create_data(hass)
    await store.config_store.async_save({"config": _decor_1847_config({"coordinate_version": 1}), "rev": 3})
    await store.store.async_save({"layout": {}, "rev": 7})
    entry = await _setup(hass)
    first = await entry.runtime_data.config_store.async_load()
    _assert_decor_1847(first["config"], 1, .48, 7.2)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert await entry.runtime_data.config_store.async_load() == first


@pytest.mark.parametrize("kind", ["full", "space"])
@pytest.mark.parametrize("target_current", [False, True])
def test_v7_export_and_import_always_materialize_the_current_model(
    tmp_path: Path, kind: str, target_current: bool,
) -> None:
    legacy = _config()
    legacy["model_version"] = 7
    for space in legacy["spaces"]:
        space.pop("plan_graph", None)
        space.pop("wall_segments", None)
        space["room_drafts"] = [{
            "id": "legacy-draft",
            "points": [[0.1, 0.1], [0.3, 0.1]],
            "segments": [{"cm": 10}],
        }]
        for room in space.get("rooms") or []:
            room.pop("wall_ids", None)
        for opening in space.get("openings") or []:
            if (opening.get("host") or {}).get("kind") == "wall":
                opening.pop("host", None)
        for draft in space.get("room_drafts") or []:
            for segment in draft.get("segments") or []:
                segment.pop("id", None)
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"),
        {"config": legacy}, {"layout": {}}, kind=kind,
        space_id="ground" if kind == "space" else None,
        card_version="review", config_root=tmp_path,
    )
    target = _config() if target_current else copy.deepcopy(legacy)
    if kind == "space":
        target["spaces"] = []
        target["markers"] = []
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": target, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    result = candidate["target_config"]
    assert document["model_version"] == PLAN_MODEL_VERSION
    assert result.get("model_version", 0) == PLAN_MODEL_VERSION
    assert all("wall_segments" in space for space in result["spaces"])
    assert all("room_drafts" not in space for space in result["spaces"])
    assert all(space.get("partitions") for space in result["spaces"])


def test_preview_tokens_are_bounded_owned_expiring_and_single_use(
    tmp_path: Path, monkeypatch,
) -> None:
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    raw = json.dumps(_document(tmp_path)).encode()
    # Separate the two equal production limits so this assertion still kills a
    # mutant that accidentally removes only the per-user eviction branch.
    monkeypatch.setattr(
        import_export_api, "MAX_IMPORT_PREVIEWS_TOTAL", MAX_IMPORT_PREVIEWS_PER_USER + 5,
    )
    tokens = []
    for _index in range(MAX_IMPORT_PREVIEWS_PER_USER + 1):
        response = create_preview(
            runtime, raw, owner_id="alice", duplicate_policy="skip",
            current_config_data={"config": _config(), "rev": 1},
            current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
        )
        tokens.append(response["token"])
    assert len(runtime.import_previews) == MAX_IMPORT_PREVIEWS_PER_USER
    assert tokens[0] not in runtime.import_previews

    live = tokens[-1]
    with pytest.raises(ImportFailure) as wrong_owner:
        get_candidate(runtime, live, "bob")
    assert wrong_owner.value.code == "preview_owner_mismatch"
    get_candidate(runtime, live, "alice", consume=True)
    with pytest.raises(ImportFailure) as consumed:
        get_candidate(runtime, live, "alice")
    assert consumed.value.code == "preview_expired"

    expiring = create_preview(
        runtime, raw, owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )["token"]
    runtime.import_previews[expiring]["expires"] = 0
    with pytest.raises(ImportFailure) as expired:
        get_candidate(runtime, expiring, "alice")
    assert expired.value.code == "preview_expired"
    assert expiring not in runtime.import_previews

    monkeypatch.setattr(import_export_api, "MAX_IMPORT_PREVIEWS_TOTAL", MAX_IMPORT_PREVIEWS_TOTAL)
    global_runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    global_tokens = [
        create_preview(
            global_runtime, raw, owner_id=f"owner-{index}", duplicate_policy="skip",
            current_config_data={"config": _config(), "rev": 1},
            current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
        )["token"]
        for index in range(MAX_IMPORT_PREVIEWS_TOTAL + 1)
    ]
    assert len(global_runtime.import_previews) == MAX_IMPORT_PREVIEWS_TOTAL
    assert global_tokens[0] not in global_runtime.import_previews


@pytest.mark.parametrize("stored", [None, 0, 3, 9])
def test_export_materializes_supported_models_into_the_current_envelope(
    tmp_path: Path, stored: int | None,
) -> None:
    config = _config()
    for space in config["spaces"]:
        space.pop("plan_graph")
    if stored is None:
        config.pop("model_version", None)
    else:
        config["model_version"] = stored
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"),
        {"config": config}, {"layout": {}}, kind="full", space_id=None,
        card_version="1.61.0", config_root=tmp_path,
    )
    assert document["model_version"] == PLAN_MODEL_VERSION
    assert "model_version" not in document["payload"]["config"]
    assert all(
        "room_drafts" not in space
        for space in document["payload"]["config"].get("spaces") or []
    )


def test_export_rejects_boolean_stored_model_before_schema_coercion(tmp_path: Path) -> None:
    config = _config()
    config["model_version"] = True
    with pytest.raises(ImportFailure) as invalid:
        create_export(
            SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config}, {"layout": {}},
            kind="full", space_id=None, card_version="1.61.0", config_root=tmp_path,
        )
    assert invalid.value.code == "invalid_config"


@pytest.mark.parametrize("kind", ["full", "space"])
def test_export_copies_toggle_entity_literal(tmp_path: Path, kind: str) -> None:
    config = _config()
    config["markers"][0]["toggle_entity"] = "switch.channel_2"
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"),
        {"config": config}, {"layout": {}}, kind=kind,
        space_id="ground" if kind == "space" else None,
        card_version="1.65.0", config_root=tmp_path,
    )
    marker = document["payload"]["config"]["markers"][0]
    assert marker["toggle_entity"] == "switch.channel_2"


@pytest.mark.parametrize("kind", ["full", "space"])
def test_issue1087_more_info_target_survives_real_transfer_and_virtual_copy_strips_it(tmp_path: Path, kind: str) -> None:
    config = _config()
    config["markers"][0].update(binding="device:floor", more_info_entity="climate.floor")
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    document, _ = create_export(
        runtime, {"config": config}, {"layout": {}}, kind=kind,
        space_id="ground" if kind == "space" else None,
        card_version="1.83.0-beta.2", config_root=tmp_path,
    )
    assert document["payload"]["config"]["markers"][0]["more_info_entity"] == "climate.floor"
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    restored, _, _ = prepare_apply(candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=False)
    assert restored["markers"][0]["more_info_entity"] == "climate.floor"
    if kind == "space":
        virtual, _, _ = build_space_merge(document, config, {}, "virtual")
        assert virtual["markers"][-1]["binding"] == "virtual"
        assert "more_info_entity" not in virtual["markers"][-1]


@pytest.mark.parametrize("recorded_icon", ["mdi:motion-sensor", "custom:picture", None])
def test_space_import_uses_recorded_automatic_icons_only_for_static_copies(tmp_path: Path, recorded_icon):
    source = _config()
    source["markers"].append({"id": "manual-icon", "binding": "entity:switch.kitchen", "space": "ground",
                              "icon": "mdi:kettle"})
    layout = {
        "lamp": {"s": "ground", "x": .15, "y": .25},
        "area-device": {"s": "ground", "x": .7, "y": .8},
    }
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    document, _ = create_export(runtime, {"config": source}, {"layout": layout}, kind="space", space_id="ground",
                                card_version="2.1.0", config_root=tmp_path)
    if recorded_icon is not None:
        document["static_device_icons"] = {"lamp": recorded_icon, "area-device": recorded_icon, "manual-icon": "mdi:door"}
    persisted = parse_document(json.dumps(document).encode())
    merged, positions, details = build_space_merge(persisted, source, layout, "virtual", same_source=True)
    assert not merged["markers"][0].get("icon")
    assert merged["markers"][1]["icon"] == "mdi:kettle"
    copied = merged["markers"][2:]
    assert all(marker["binding"] == "virtual" for marker in copied)
    supported = recorded_icon == "mdi:motion-sensor"
    assert copied[0].get("icon") == ("mdi:motion-sensor" if supported else None)
    assert copied[1]["icon"] == "mdi:kettle"
    assert copied[2]["icon"] == ("mdi:motion-sensor" if supported else "mdi:map-marker-outline")
    assert positions[copied[2]["id"]] == {"s": details["space_id"], "x": .7, "y": .8}


def test_space_import_remaps_owned_ids_and_duplicate_policy(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    document["payload"]["config"]["markers"][0]["toggle_entity"] = "switch.channel_2"
    current = _config()
    current["spaces"][0]["id"] = "existing"
    current["spaces"][0]["title"] = "Ground"
    current["markers"][0]["space"] = "existing"
    merged, layout, details = build_space_merge(
        document, current, {"lamp": {"x": 0.1, "y": 0.1, "s": "existing"}}, "skip"
    )
    assert len(merged["spaces"]) == 2
    assert merged["spaces"][-1]["id"] != "ground"
    assert merged["spaces"][-1]["title"] == "Ground (2)"
    assert details["duplicates"] >= 1 and details["skipped"] == 1
    assert all(position["s"] == details["space_id"] for key, position in layout.items() if key != "lamp")

    virtual, _layout, vdetails = build_space_merge(document, current, {}, "virtual")
    copied = virtual["markers"][-1]
    assert copied["binding"] == "virtual"
    assert copied["display"] == "static_icon"
    assert "controls" not in copied
    assert "toggle_entity" not in copied
    assert vdetails["virtualized"] == 1


@pytest.mark.parametrize("policy", ["virtual", "skip"])
def test_space_import_keeps_occupied_areas_on_the_existing_floor(tmp_path: Path, policy: str):
    source, _ = commit_wall_segment_model({
        "spaces": [{
            "id": "ground", "title": "Ground", "view_box": [0, 0, 3, 1],
            "rooms": [
                {"id": "living", "name": "Living", "area": "living",
                 "poly": [[0, 0], [1, 0], [1, 1], [0, 1]]},
                {"id": "office", "name": "Office", "area": "office",
                 "poly": [[2, 0], [3, 0], [3, 1], [2, 1]]},
            ],
        }],
        "markers": [{"id": "lamp", "binding": "entity:light.living", "space": "ground",
                     "room_id": "living", "tap_action": "toggle", "controls": ["switch.wall"]}],
        "settings": {},
    })
    current = copy.deepcopy(source)
    # Office is free in the destination (but still bound in the exported document).
    current["spaces"][0]["rooms"][1].pop("area")
    layout = {
        "lamp": {"s": "ground", "x": .15, "y": .25},
        "area-device": {"s": "ground", "x": .7, "y": .8},
    }
    original_config, original_layout = copy.deepcopy(current), copy.deepcopy(layout)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    document, _ = create_export(
        runtime, {"config": source}, {"layout": layout}, kind="space", space_id="ground",
        card_version="2.0.1", config_root=tmp_path,
    )
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy=policy,
        current_config_data={"config": current, "rev": 4},
        current_layout_data={"layout": layout, "rev": 5}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    merged, positions, _ = prepare_apply(candidate, current, layout, confirm_missing_content=False)
    assert current == original_config
    assert layout == original_layout
    original, imported = merged["spaces"]
    assert [(room["name"], room.get("area")) for room in original["rooms"]] == [
        ("Living", "living"), ("Office", None),
    ]
    assert {room["name"]: room.get("area") for room in imported["rooms"]} == {
        "Living": None, "Office": "office",
    }
    assert merged["markers"][0]["binding"] == "entity:light.living"
    assert merged["markers"][0]["tap_action"] == "toggle"
    assert {key: positions[key] for key in layout} == layout
    copied = merged["markers"][1:]
    if policy == "virtual":
        assert len(copied) == 2  # A configured marker and a registry-only device placement.
        assert all(m["binding"] == "virtual" and m["display"] == "static_icon" for m in copied)
        assert all(not m.get("controls") and not m.get("tap_action") for m in copied)
        assert {(positions[m["id"]]["x"], positions[m["id"]]["y"], positions[m["id"]]["s"]) for m in copied} == {
            (.75, 1.25, imported["id"]), (3.5, 4, imported["id"]),
        }
    else:
        assert copied == []
        assert positions == layout


def test_preview_is_owner_bound_and_foreign_full_drops_discovery_lists(tmp_path: Path) -> None:
    document = _document(tmp_path)
    document["payload"]["config"]["settings"]["marker_area_snapshot"] = {
        "lamp": {"binding": "entity:light.living", "area": "living"},
    }
    document["source_fingerprint"] = "sha256:foreign"
    raw = json.dumps(document).encode()
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, raw, owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 4},
        current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path,
    )
    with pytest.raises(ImportFailure) as owner:
        get_candidate(runtime, response["token"], "bob")
    assert owner.value.code == "preview_owner_mismatch"
    candidate = get_candidate(runtime, response["token"], "alice")
    config, _layout, _details = prepare_apply(
        candidate, _config(), {}, confirm_missing_content=True,
    )
    assert "known_devices" not in config["settings"]
    assert "new_device_ids" not in config["settings"]
    assert "marker_area_snapshot" not in config["settings"]


def test_same_source_full_import_preserves_marker_area_snapshot(tmp_path: Path) -> None:
    document = _document(tmp_path)
    snapshot = {"lamp": {"binding": "entity:light.living", "area": "living"}}
    document["payload"]["config"]["settings"]["marker_area_snapshot"] = snapshot
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 4},
        current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    config, _layout, _details = prepare_apply(
        candidate, _config(), {}, confirm_missing_content=True,
    )
    assert config["settings"]["marker_area_snapshot"] == snapshot


def test_preview_candidate_digest_and_global_memory_cap_are_enforced(tmp_path: Path) -> None:
    document = _document(tmp_path)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    tokens = []
    for owner in range(MAX_IMPORT_PREVIEWS_TOTAL + 1):
        response = create_preview(
            runtime, json.dumps(document).encode(), owner_id=f"owner-{owner}",
            duplicate_policy="skip", current_config_data={"config": _config(), "rev": 1},
            current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
        )
        tokens.append(response["token"])
    assert len(runtime.import_previews) == MAX_IMPORT_PREVIEWS_TOTAL
    assert tokens[0] not in runtime.import_previews

    candidate = runtime.import_previews[tokens[-1]]
    candidate["document"]["payload"]["config"]["settings"]["mutated"] = True
    with pytest.raises(ImportFailure) as changed:
        get_candidate(runtime, tokens[-1], f"owner-{MAX_IMPORT_PREVIEWS_TOTAL}")
    assert changed.value.code == "invalid_format"


def test_foreign_content_never_binds_to_same_named_local_file(tmp_path: Path) -> None:
    plans = tmp_path / PLANS_DIR
    plans.mkdir(parents=True, exist_ok=True)
    (plans / "portable.svg").write_text("<svg/>", encoding="utf-8")
    config = _config()
    config["spaces"][0]["plan_url"] = "/api/houseplan/content/plans/_/portable.svg"
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="source-instance"), {"config": config}, {"layout": {}},
        kind="full", space_id=None, card_version="review", config_root=tmp_path,
    )
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="target-instance", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    row = response["preview"]["content"][0]
    assert row["exists_on_target"] is True
    assert row["state"] == "detach_required"
    assert response["preview"]["confirmation_required"] is True
    candidate = get_candidate(runtime, response["token"], "alice")
    with pytest.raises(ImportFailure) as unconfirmed:
        prepare_apply(candidate, _config(), {}, confirm_missing_content=False)
    assert unconfirmed.value.code == "content_confirmation_required"


def test_preview_counts_only_stored_wall_entries(tmp_path: Path) -> None:
    document = _document(tmp_path)
    document["payload"]["config"].pop("model_version", None)
    response = create_preview(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={}),
        json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    assert response["preview"]["counts"]["walls"] == 0


def test_parser_caps_placement_manifest_rows(tmp_path: Path) -> None:
    document = _document(tmp_path)
    document["placement_manifest"] = [
        {"layout_id": f"row-{index}"} for index in range(MAX_LAYOUT + 1)
    ]
    with pytest.raises(ImportFailure) as oversized:
        parse_document(json.dumps(document).encode())
    assert oversized.value.code == "too_large"


def test_preview_rejects_manifest_that_omits_a_payload_reference(tmp_path: Path) -> None:
    config = _config()
    config["spaces"][0]["plan_url"] = "/api/houseplan/content/plans/_/plan.svg"
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a")
    document, _ = create_export(
        runtime, {"config": config}, {"layout": {}}, kind="full", space_id=None,
        card_version="1.61.0", config_root=tmp_path,
    )
    document["content_manifest"] = []
    with pytest.raises(ImportFailure) as invalid:
        create_preview(
            SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={}),
            json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
            current_config_data={"config": _config(), "rev": 1},
            current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
        )
    assert invalid.value.code == "invalid_content"


def test_revalidate_full_refreshes_revisions_and_registry_summary(tmp_path: Path) -> None:
    document = _document(tmp_path)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 2}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    refreshed = revalidate_candidate(
        candidate, {"config": _config(), "rev": 7}, {"layout": {}, "rev": 8},
        duplicate_policy="skip", config_root=tmp_path,
        registry_snapshot={
            "active_device": set(), "disabled_device": set(),
            "active_entity": {"light.living"}, "disabled_entity": set(), "areas": set(),
        },
    )
    assert refreshed["expected_config_rev"] == 7
    assert refreshed["expected_layout_rev"] == 8
    assert refreshed["preview"]["bindings"]["active"] == 1


def test_space_remap_covers_marker_id_layout_and_vacuum_segment_map(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    document["payload"]["config"]["markers"][0]["vacuum"] = {
        "segment_map": {"12": "living"},
    }
    merged, layout, details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    imported = next(space for space in merged["spaces"] if space["id"] == details["space_id"])
    imported_room = imported["rooms"][0]["id"]
    marker = next(marker for marker in merged["markers"] if marker.get("space") == details["space_id"])
    assert marker["id"] != "lamp"
    assert marker["vacuum"]["segment_map"] == {"12": imported_room}
    assert marker["id"] in layout and "lamp" not in layout


def _issue_611_space_document(tmp_path: Path) -> dict[str, Any]:
    config = _config()
    config["markers"][0]["vacuum"] = {
        "source": "camera.robot",
        "map_routes": [{
            "id": "route-ground", "source": "camera.robot", "map_id": "ground-map",
            "space": "ground", "calibration": [1, 0, 0, 0, 1, 0],
        }],
    }
    document, _filename = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"),
        {"config": config, "rev": 2},
        {"layout": {"lamp": {"x": 0.4, "y": 0.5, "s": "ground"}}, "rev": 3},
        kind="space", space_id="ground", card_version="review", config_root=tmp_path,
    )
    return parse_document(json.dumps(document).encode())


@pytest.mark.parametrize("same_source", [False, True], ids=["foreign", "same-instance"])
def test_issue_611_incoming_route_follows_fresh_space(
    tmp_path: Path, same_source: bool,
) -> None:
    document = _issue_611_space_document(tmp_path)
    current = _config() if same_source else {"spaces": [], "markers": [], "settings": {}}
    if same_source:
        current["markers"] = []

    merged, _layout, details = build_space_merge(
        document, current, {}, "skip", same_source=same_source,
    )
    marker = next(
        item for item in merged["markers"]
        if item.get("space") == details["space_id"]
    )

    assert marker["space"] != "ground"
    assert marker["vacuum"]["map_routes"][0]["space"] == details["space_id"]
    assert details["reference_report"]["remapped"]["incoming"] == {
        "marker.space": 1,
        "marker.room_id": 1,
        "marker.vacuum.map_routes.space": 1,
        "layout.owner": 1,
        "layout.space": 1,
    }


@pytest.mark.parametrize(
    "dead_space", ["ground", "space_ground_aaaaaaaa"], ids=["exact", "lineage"],
)
def test_issue_611_target_route_follows_safe_space_repair(
    tmp_path: Path, dead_space: str,
) -> None:
    document = _document(tmp_path, "space")
    current = {
        "spaces": [],
        "markers": [{
            "id": "target-vac", "binding": "virtual", "space": dead_space,
            "vacuum": {
                "source": "camera.robot",
                "map_routes": [{
                    "id": "route-ground", "source": "camera.robot",
                    "map_id": "ground-map", "space": dead_space,
                    "calibration": [1, 0, 0, 0, 1, 0],
                }],
            },
        }],
        "settings": {},
    }

    merged, _layout, details = build_space_merge(document, current, {}, "skip")
    marker = next(item for item in merged["markers"] if item["id"] == "target-vac")

    assert marker["space"] == details["space_id"]
    assert marker["vacuum"]["map_routes"][0]["space"] == details["space_id"]
    assert details["repaired_target_refs"] == 2
    assert details["reference_report"]["remapped"]["target"] == {
        "marker.space": 1,
        "marker.vacuum.map_routes.space": 1,
    }


def test_issue_611_live_target_route_is_not_rebound(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    current = _config()
    current["markers"][0]["vacuum"] = {
        "source": "camera.robot",
        "map_routes": [{
            "id": "route-ground", "source": "camera.robot", "map_id": "ground-map",
            "space": "ground", "calibration": [1, 0, 0, 0, 1, 0],
        }],
    }

    merged, _layout, details = build_space_merge(document, current, {}, "skip")
    marker = next(item for item in merged["markers"] if item["id"] == "lamp")

    assert marker["space"] == "ground"
    assert marker["vacuum"]["map_routes"][0]["space"] == "ground"
    assert details["repaired_target_refs"] == 0
    assert "marker.vacuum.map_routes.space" not in \
        details["reference_report"]["remapped"]["target"]


def test_issue_611_ambiguous_target_route_is_preserved_and_reported() -> None:
    current = {
        "spaces": [{
            "id": "space_ground_aaaaaaaa", "title": "Existing",
            "view_box": [0, 0, 1, 1], "rooms": [],
        }],
        "markers": [{
            "id": "target-vac", "binding": "virtual", "space": "space_ground_aaaaaaaa",
            "vacuum": {"map_routes": [{"space": "space_ground_bbbbbbbb"}]},
        }],
        "settings": {},
    }
    report = import_export_api._empty_reference_report()

    repaired, _layout, count = import_export_api._repair_target_space_refs(
        current, {}, {"space": {"ground": "space_ground_cccccccc"}}, {}, report, set(),
    )

    assert repaired["markers"][0]["vacuum"]["map_routes"][0]["space"] == \
        "space_ground_bbbbbbbb"
    assert count == 0
    assert report["preservedUnresolved"] == {
        "marker.vacuum.map_routes.space": 1,
    }


def test_issue_663_full_import_repairs_stair_floor_target_by_exact_space_map() -> None:
    current = {
        "spaces": [{
            "id": "space-ground", "title": "Ground", "view_box": [0, 0, 1, 1],
            "rooms": [], "stairs": [{
                "id": "stair-new", "kind": "straight", "x": 0.5, "y": 0.5,
                "angle": 0, "direction": "forward", "length": 0.2, "width": 0.1, "height_cm": 280,
                "target_space_id": "upper",
            }],
        }, {
            "id": "space-upper", "title": "Upper", "view_box": [0, 0, 1, 1],
            "rooms": [],
        }],
        "markers": [], "settings": {},
    }
    report = import_export_api._empty_reference_report()
    repaired, _layout, count = import_export_api._repair_target_space_refs(
        current, {}, {"space": {"ground": "space-ground", "upper": "space-upper"}},
        {}, report, set(),
    )
    assert repaired["spaces"][0]["stairs"][0]["target_space_id"] == "space-upper"
    assert count == 1
    assert report["remapped"]["target"] == {"stair.target_space_id": 1}


@pytest.mark.parametrize(
    "vacuum",
    [
        {"source": "camera.robot", "map_routes": []},
        {"source": "camera.robot", "calibration": {"ground-map": [1, 0, 0, 0, 1, 0]}},
    ],
    ids=["empty-explicit-routes", "legacy-calibration"],
)
def test_issue_611_non_route_vacuum_shapes_stay_unchanged(
    tmp_path: Path, vacuum: dict[str, Any],
) -> None:
    document = _document(tmp_path, "space")
    document["payload"]["config"]["markers"][0]["vacuum"] = copy.deepcopy(vacuum)

    merged, _layout, details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    marker = next(item for item in merged["markers"] if item["space"] == details["space_id"])

    assert marker["vacuum"] == vacuum


def test_issue_244_space_import_repairs_existing_target_refs_with_exact_map(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    current = {
        "spaces": [],
        "markers": [{
            "id": "target-vac", "binding": "virtual", "space": "ground",
            "room_id": "living", "vacuum": {"segment_map": {"12": "living"}},
        }],
        "settings": {},
    }
    current_layout = {
        "target-vac": {"s": "ground", "x": 0.2, "y": 0.3},
        "rl_living": {"s": "ground", "x": 0.6, "y": 0.7},
    }

    merged, layout, details = build_space_merge(
        document, current, current_layout, "skip",
    )
    imported = next(space for space in merged["spaces"] if space["id"] == details["space_id"])
    imported_room = imported["rooms"][0]["id"]
    marker = next(marker for marker in merged["markers"] if marker["id"] == "target-vac")

    assert marker["space"] == details["space_id"]
    assert marker["room_id"] == imported_room
    assert marker["vacuum"]["segment_map"] == {"12": imported_room}
    assert layout["target-vac"] == {
        "s": details["space_id"], "x": 0.2, "y": 0.3,
    }
    assert "rl_living" not in layout
    assert layout["rl_" + imported_room]["s"] == details["space_id"]
    assert details["repaired_target_refs"] == 6


def test_issue_265_space_import_repairs_unique_previous_generation_lineage(
    tmp_path: Path,
) -> None:
    document = _document(tmp_path, "space")
    current = {
        "spaces": [],
        "markers": [{
            "id": "target-vac", "binding": "virtual",
            "space": "space_ground_aaaaaaaa",
            "room_id": "room_living_bbbbbbbb",
            "vacuum": {"segment_map": {"12": "room_living_cccccccc"}},
        }],
        "settings": {},
    }
    current_layout = {
        "target-vac": {
            "s": "space_ground_dddddddd", "x": 0.2, "y": 0.3,
        },
        "rl_room_living_eeeeeeee": {
            "s": "space_ground_ffffffff", "x": 0.6, "y": 0.7,
        },
    }

    merged, layout, details = build_space_merge(
        document, current, current_layout, "skip",
    )
    imported = next(space for space in merged["spaces"] if space["id"] == details["space_id"])
    imported_room = imported["rooms"][0]["id"]
    marker = next(item for item in merged["markers"] if item["id"] == "target-vac")

    assert marker["space"] == details["space_id"]
    assert marker["room_id"] == imported_room
    assert marker["vacuum"]["segment_map"] == {"12": imported_room}
    assert layout["target-vac"] == {
        "s": details["space_id"], "x": 0.2, "y": 0.3,
    }
    assert "rl_room_living_eeeeeeee" not in layout
    assert layout["rl_" + imported_room]["s"] == details["space_id"]
    assert details["repaired_target_refs"] == 6
    assert details["reference_report"]["remapped"]["target"] == {
        "marker.space": 1,
        "marker.room_id": 1,
        "marker.vacuum.segment_map": 1,
        "layout.space": 2,
        "layout.room_label": 1,
    }
    assert details["preserved_unresolved_refs"] == 0


def test_issue_244_space_import_does_not_repair_target_while_source_exists(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    current = _config()
    current_layout = {"lamp": {"s": "ground", "x": 0.2, "y": 0.3}}

    merged, layout, details = build_space_merge(
        document, current, current_layout, "skip",
    )

    marker = next(marker for marker in merged["markers"] if marker["id"] == "lamp")
    assert marker["space"] == "ground"
    assert marker["room_id"] == "living"
    assert layout["lamp"]["s"] == "ground"
    assert details["repaired_target_refs"] == 0


def test_issue_265_import_of_import_flattens_every_owned_namespace(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    space = document["payload"]["config"]["spaces"][0]
    # Historical transfer mapper coverage; current graph remapping is tested separately.
    document["model_version"] = 10
    space.pop("plan_graph")
    space["partitions"] = [{
        "id": "part", "a": [0, 0.5], "b": [1, 0.5], "cm": 15,
    }]
    space["openings"] = [{
        "id": "door", "type": "door", "x": 0.5, "y": 0.5,
        "angle": 0, "length": 0.2,
        "host": {"kind": "partition", "id": "part", "t": 0.5},
    }]
    first, _layout, first_details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    imported = first["spaces"][0]
    document["payload"]["config"]["spaces"] = [imported]
    document["payload"]["config"]["markers"] = []
    document["payload"]["layout"] = {}
    document["placement_manifest"] = []
    second, _layout, second_details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    copied = second["spaces"][0]

    assert first_details["space_id"].startswith("space_ground_")
    assert second_details["space_id"].startswith("space_ground_")
    assert "space_space_" not in second_details["space_id"]
    for collection, nested_prefix in (
        ("rooms", "room_room_"),
        ("partitions", "partition_partition_"),
        ("openings", "opening_opening_"),
    ):
        assert all(nested_prefix not in item["id"] for item in copied[collection])


def test_issue_265_cross_generation_target_repair_fails_closed_when_ambiguous(
    tmp_path: Path,
) -> None:
    document = _document(tmp_path, "space")
    current = {
        "spaces": [{
            "id": "space_ground_aaaaaaaa", "title": "Existing",
            "view_box": [0, 0, 1, 1], "rooms": [],
        }],
        "markers": [{
            "id": "orphan", "binding": "virtual", "space": "space_ground_bbbbbbbb",
        }],
        "settings": {},
    }
    merged, _layout, details = build_space_merge(document, current, {}, "skip")
    marker = next(item for item in merged["markers"] if item["id"] == "orphan")

    assert marker["space"] == "space_ground_bbbbbbbb"
    assert details["repaired_target_refs"] == 0
    assert details["preserved_unresolved_refs"] == 1
    assert details["reference_report"]["preservedUnresolved"] == {
        "marker.space": 1,
    }


def test_issue_265_target_marker_links_require_an_imported_light_target(
    tmp_path: Path,
) -> None:
    document = _document(tmp_path, "space")
    # The copied owner is still a marker/layout target, but cannot become a
    # marker:* light target after the transfer policy removes light semantics.
    document["payload"]["config"]["markers"][0]["is_light"] = False
    current = {
        "spaces": [],
        "markers": [{
            "id": "controller", "binding": "virtual", "space": "ground",
            "controls": ["marker:lamp"],
        }],
        "settings": {},
    }

    merged, _layout, details = build_space_merge(document, current, {}, "skip")
    controller = next(item for item in merged["markers"] if item["id"] == "controller")

    assert controller["controls"] == ["marker:lamp"]
    assert details["reference_report"]["preservedUnresolved"] == {
        "marker.controls": 1,
    }


def test_issue_265_bounded_lineage_report_counts_unique_ids_once(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    nested = "ground"
    for _index in range(17):
        nested = f"space_{nested}_deadbeef"
    document["payload"]["config"]["spaces"][0]["id"] = nested
    document["payload"]["config"]["markers"][0]["space"] = nested
    document["payload"]["layout"]["lamp"]["s"] = nested

    _merged, _layout, details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )

    assert details["reference_report"]["boundedLineages"] == 1


def test_issue_265_maximum_marker_candidate_keeps_report_bounded(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    current = {
        "spaces": [],
        "markers": [
            {
                "id": f"legacy-{index}",
                "binding": "virtual",
                "space": "space_ground_aaaaaaaa",
            }
            for index in range(MAX_MARKERS - 1)
        ],
        "settings": {},
    }

    merged, _layout, details = build_space_merge(document, current, {}, "skip")

    assert len(merged["markers"]) == MAX_MARKERS
    assert details["repaired_target_refs"] == MAX_MARKERS - 1
    assert details["reference_report"]["remapped"]["target"] == {
        "marker.space": MAX_MARKERS - 1,
    }
    assert len(details["reference_report"]["examples"]) == 24
    assert all(
        marker["space"] == details["space_id"]
        for marker in merged["markers"]
    )


def test_issue_265_apply_uses_the_exact_materialized_preview_candidate(
    tmp_path: Path, monkeypatch,
) -> None:
    document = _document(tmp_path, "space")
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 2},
        current_layout_data={"layout": {}, "rev": 3}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    preview_space = candidate["details"]["space_id"]

    def fail_if_rebuilt(*_args, **_kwargs):
        raise AssertionError("Apply must not allocate another import id")

    monkeypatch.setattr(import_export_api, "_fresh", fail_if_rebuilt)
    config, layout, details = prepare_apply(
        candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=False,
    )
    assert config == candidate["target_config"]
    assert layout == candidate["target_layout"]
    assert details == candidate["details"]
    assert details["space_id"] == preview_space


def test_space_merge_remaps_every_space_owned_id_and_room_link(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    space = document["payload"]["config"]["spaces"][0]
    # Historical transfer mapper coverage; current graph remapping is tested separately.
    document["model_version"] = 7
    space.pop("plan_graph")
    space["rooms"] = [
        {"id": "living", "name": "Living", "poly": [[0, 0], [1, 0], [1, 0.5]],
         "open_to": ["kitchen"]},
        {"id": "kitchen", "name": "Kitchen", "poly": [[0, 0.5], [1, 0.5], [1, 1]]},
    ]
    space["openings"] = [
        {
            "id": "op1", "type": "door", "x": 0.5, "y": 0.25,
            "angle": 0, "length": 0.1,
            "host": {"kind": "partition", "id": "part1", "t": 0.5},
        },
    ]
    space["decor"] = [
        {"id": "dec1", "kind": "line", "x1": 0, "y1": 0, "x2": 1, "y2": 1,
         "color": "#ffffff", "opacity": 1, "width_cm": 1},
    ]
    space["partitions"] = [{"id": "part1", "a": [0, 0.25], "b": [1, 0.25], "cm": 15}]
    space["wall_columns"] = [
        {"id": "column1", "shape": "square", "center": [0.2, 0.2], "cm": 30},
    ]
    merged, _layout, details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    imported = next(item for item in merged["spaces"] if item["id"] == details["space_id"])
    old_ids = {"ground", "living", "kitchen", "op1", "dec1", "part1", "column1"}
    imported_ids = {imported["id"]}
    for collection in ("rooms", "openings", "decor", "partitions", "wall_columns"):
        imported_ids.update(str(item["id"]) for item in imported.get(collection) or [])
    assert not old_ids & imported_ids
    room_ids = {room["id"] for room in imported["rooms"]}
    assert set(imported["rooms"][0]["open_to"]) <= room_ids
    imported_partition = imported["partitions"][0]["id"]
    assert imported["openings"][0]["host"] == {
        "kind": "partition", "id": imported_partition, "t": 0.5,
    }


def test_space_merge_remaps_internal_marker_light_links(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    markers = document["payload"]["config"]["markers"]
    markers[0]["name"] = "Living lamp"
    markers[0]["controls"] = ["marker:dumb", "light.external"]
    markers.append({
        "id": "dumb", "binding": "virtual", "space": "ground",
        "room_id": "living", "name": "Dumb lamp", "is_light": True,
    })
    merged, _layout, details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    imported = [m for m in merged["markers"] if m.get("space") == details["space_id"]]
    by_name = {m.get("name"): m for m in imported}
    assert by_name["Living lamp"]["controls"] == [
        "marker:" + by_name["Dumb lamp"]["id"], "light.external",
    ]
    assert details["dropped_marker_links"] == 0


def test_issue_90_space_merge_remaps_internal_badge_marker_link(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    markers = document["payload"]["config"]["markers"]
    markers[0]["name"] = "Controller"
    markers[0]["value_badge"] = {
        "enabled": True,
        "source": {"kind": "derived_marker_state", "ref": "marker:dumb"},
        "position": "bottom",
    }
    markers.append({
        "id": "dumb", "binding": "virtual", "space": "ground",
        "room_id": "living", "name": "Dumb lamp", "is_light": True,
    })
    merged, _layout, details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    imported = [m for m in merged["markers"] if m.get("space") == details["space_id"]]
    by_name = {m.get("name"): m for m in imported}
    assert by_name["Controller"]["value_badge"]["source"]["ref"] == \
        "marker:" + by_name["Dumb lamp"]["id"]
    assert details["dropped_marker_links"] == 0


def test_issue_378_space_merge_remaps_internal_value_face_marker_link(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    markers = document["payload"]["config"]["markers"]
    markers[0]["name"] = "Controller"
    markers[0]["value_source"] = {
        "kind": "derived_marker_state", "ref": "marker:dumb",
    }
    markers.append({
        "id": "dumb", "binding": "virtual", "space": "ground",
        "room_id": "living", "name": "Dumb lamp", "is_light": True,
    })
    merged, _layout, details = build_space_merge(
        document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    imported = [m for m in merged["markers"] if m.get("space") == details["space_id"]]
    by_name = {m.get("name"): m for m in imported}
    assert by_name["Controller"]["value_source"]["ref"] == \
        "marker:" + by_name["Dumb lamp"]["id"]
    assert details["dropped_marker_links"] == 0


def test_space_export_drops_marker_links_outside_selection(tmp_path: Path) -> None:
    config = _config()
    config["markers"][0]["controls"] = ["marker:outside", "light.keep"]
    config["markers"].append({
        "id": "outside", "binding": "virtual", "space": "other",
        "name": "Other lamp", "is_light": True,
    })
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {"lamp": {"s": "ground", "x": 0.5, "y": 0.5}}},
        kind="space", space_id="ground", card_version="1.61.0", config_root=tmp_path,
    )
    marker = document["payload"]["config"]["markers"][0]
    assert marker["controls"] == ["light.keep"]
    assert document["transfer"]["dropped_marker_links"] == 1


def test_issue_90_space_export_disables_badge_link_outside_selection(tmp_path: Path) -> None:
    config = _config()
    config["markers"][0]["value_badge"] = {
        "enabled": True,
        "source": {"kind": "derived_marker_state", "ref": "marker:outside"},
        "position": "left",
    }
    config["markers"].append({
        "id": "outside", "binding": "virtual", "space": "other",
        "name": "Other lamp", "is_light": True,
    })
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {"lamp": {"s": "ground", "x": 0.5, "y": 0.5}}},
        kind="space", space_id="ground", card_version="1.61.0", config_root=tmp_path,
    )
    badge = document["payload"]["config"]["markers"][0]["value_badge"]
    assert badge == {"enabled": False, "source": None, "position": "left"}
    assert document["transfer"]["dropped_marker_links"] == 1


def test_issue_378_space_export_drops_value_face_link_outside_selection(tmp_path: Path) -> None:
    config = _config()
    config["markers"][0]["value_source"] = {
        "kind": "derived_marker_state", "ref": "marker:outside",
    }
    config["markers"].append({
        "id": "outside", "binding": "virtual", "space": "other",
        "name": "Other lamp", "is_light": True,
    })
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {"lamp": {"s": "ground", "x": 0.5, "y": 0.5}}},
        kind="space", space_id="ground", card_version="1.61.0", config_root=tmp_path,
    )
    marker = document["payload"]["config"]["markers"][0]
    assert "value_source" not in marker
    assert document["transfer"]["dropped_marker_links"] == 1


def test_issue_385_space_export_drops_badge_and_value_face_links_together(tmp_path: Path) -> None:
    """#385(г) AC5: the PAIRED neutralisation formats, both at once.

    An external value_badge ref is disarmed by fields (enabled=False,
    source=None — enabled is part of the badge model) while an external
    value_source ref is disarmed by dropping the key (absence IS auto).
    Both count in dropped_marker_links; the asymmetry is intentional and
    round-trip-safe for existing exports.
    """
    config = _config()
    config["markers"][0]["value_badge"] = {
        "enabled": True, "position": "right",
        "source": {"kind": "derived_marker_state", "ref": "marker:outside"},
    }
    config["markers"][0]["value_source"] = {
        "kind": "derived_marker_state", "ref": "marker:outside",
    }
    config["markers"].append({
        "id": "outside", "binding": "virtual", "space": "other",
        "name": "Other lamp", "is_light": True,
    })
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {"lamp": {"s": "ground", "x": 0.5, "y": 0.5}}},
        kind="space", space_id="ground", card_version="1.61.0", config_root=tmp_path,
    )
    marker = document["payload"]["config"]["markers"][0]
    assert marker["value_badge"]["enabled"] is False
    assert marker["value_badge"]["source"] is None
    assert "value_source" not in marker
    assert document["transfer"]["dropped_marker_links"] == 2


def test_issue_378_virtualized_duplicate_drops_value_face_link(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    controller = document["payload"]["config"]["markers"][0]
    controller["name"] = "Controller"
    controller["value_source"] = {
        "kind": "derived_marker_state", "ref": "marker:dumb",
    }
    document["payload"]["config"]["markers"].append({
        "id": "dumb", "binding": "virtual", "space": "ground", "is_light": True,
    })
    current = {
        "spaces": [], "markers": [{"id": "existing", "binding": controller["binding"]}],
    }
    merged, _layout, details = build_space_merge(document, current, {}, "virtual")
    imported_controller = next(
        marker for marker in merged["markers"]
        if marker.get("name") == controller.get("name") and marker.get("binding") == "virtual"
    )
    assert "value_source" not in imported_controller
    assert details["dropped_marker_links"] == 1


def test_space_merge_drops_link_when_target_is_virtualized_duplicate(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    controller = document["payload"]["config"]["markers"][0]
    controller["controls"] = ["marker:smart", "light.keep"]
    document["payload"]["config"]["markers"].append({
        "id": "smart", "binding": "device:shared-target", "space": "ground",
        "room_id": "living", "name": "Smart target", "is_light": True,
    })
    current = {
        "spaces": [], "settings": {},
        "markers": [{"id": "existing", "binding": "device:shared-target"}],
    }
    merged, _layout, details = build_space_merge(document, current, {}, "virtual")
    imported_controller = next(
        marker for marker in merged["markers"]
        if marker.get("binding") == controller.get("binding")
    )
    assert imported_controller["controls"] == ["light.keep"]
    assert details["dropped_marker_links"] == 1


def test_space_merge_drops_dormant_link_and_counts_virtualized_controller_links(
    tmp_path: Path,
) -> None:
    dormant = _document(tmp_path, "space")
    controller = dormant["payload"]["config"]["markers"][0]
    controller["controls"] = ["marker:plain", "switch.keep"]
    dormant["payload"]["config"]["markers"].append({
        "id": "plain", "binding": "virtual", "space": "ground", "is_light": False,
    })
    merged, _layout, details = build_space_merge(dormant, {"spaces": [], "markers": []}, {}, "skip")
    imported_controller = next(
        marker for marker in merged["markers"] if marker.get("binding") == controller["binding"]
    )
    assert imported_controller["controls"] == ["switch.keep"]
    assert details["dropped_marker_links"] == 1

    virtualized = _document(tmp_path, "space")
    controller = virtualized["payload"]["config"]["markers"][0]
    controller["name"] = "Controller"
    controller["controls"] = ["marker:dumb"]
    virtualized["payload"]["config"]["markers"].append({
        "id": "dumb", "binding": "virtual", "space": "ground", "is_light": True,
    })
    current = {
        "spaces": [], "markers": [{"id": "existing", "binding": controller["binding"]}],
    }
    merged, _layout, details = build_space_merge(virtualized, current, {}, "virtual")
    imported_controller = next(
        marker for marker in merged["markers"]
        if marker.get("name") == controller.get("name") and marker.get("binding") == "virtual"
    )
    assert "controls" not in imported_controller
    assert details["dropped_marker_links"] == 1


@pytest.mark.asyncio
async def test_async_layout_writer_preserves_and_can_replace_metadata() -> None:
    class _Store:
        saved: dict[str, Any] | None = None

        async def async_save(self, value: dict[str, Any]) -> None:
            self.saved = value

    store = _Store()
    runtime = SimpleNamespace(store=store)
    stored = {
        "layout": {"old": {"x": 0}}, "rev": 2,
        "geom_pending": {"s": 1}, "repair_backup": {"kept": True},
    }
    await async_save_layout_state(runtime, stored, {"new": {"x": 1}}, 3)
    assert store.saved["geom_pending"] == {"s": 1}
    assert store.saved["repair_backup"] == {"kept": True}
    await async_save_layout_state(
        runtime, store.saved, {}, 4, metadata={"only": True}, replace_metadata=True,
    )
    assert store.saved == {"only": True, "layout": {}, "rev": 4}


async def _setup(hass: HomeAssistant) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, title="House Plan", data={}, options={})
    entry.add_to_hass(hass)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry


class _Connection:
    def __init__(self, *, is_admin: bool = True) -> None:
        self.user = SimpleNamespace(id="review-owner", is_admin=is_admin)
        self.result: dict[str, Any] | None = None
        self.error: tuple[str, str] | None = None

    def send_result(self, _msg_id: int, result: dict[str, Any]) -> None:
        self.result = result

    def send_error(self, _msg_id: int, code: str, message: str) -> None:
        self.error = (code, message)


@pytest.mark.parametrize("projection", [{}, {"space_id": "ground", "fields": ["spaces"]}])
async def test_issue1037_get_materialises_legacy_colour_without_storage_or_revision_write(hass, projection):
    await _setup(hass)
    rt = get_data(hass)
    config = _config()
    config["settings"]["fill_colors"] = {"wall_fill": {"c": "#112233", "a": 0}}
    config["spaces"][0]["settings"] = {"room_color": "#456789", "room_opacity": 0.2}
    await rt.config_store.async_save({"config": config, "rev": 31})
    await rt.store.async_save({"layout": {}, "rev": 7})
    before_config, before_layout = copy.deepcopy(await rt.config_store.async_load()), copy.deepcopy(await rt.store.async_load())
    for _ in range(2):
        response = _Connection()
        await wsapi.ws_config_get.__wrapped__(hass, response, {"id": 1037, "type": "houseplan/config/get", **projection})
        assert response.error is None
        assert response.result["rev"] == 31
        settings = response.result["config"]["spaces"][0]["settings"]
        assert settings["name_color"] == {"c": "#456789", "a": 0.45}
        assert settings["wall_fill"] == {"c": "#112233", "a": 0}
    assert await rt.config_store.async_load() == before_config
    assert await rt.store.async_load() == before_layout


async def _candidate(
    hass: HomeAssistant,
    _tmp_path: Path,
    *,
    target_config: dict[str, Any] | None = None,
    kind: str = "full",
    duplicate_policy: str = "skip",
) -> tuple[Any, dict[str, Any], dict[str, Any]]:
    rt = get_data(hass)
    assert rt is not None
    current_config = _config()
    current_layout = {"lamp": {"x": 0.1, "y": 0.2, "s": "ground"}}
    await rt.config_store.async_save({"config": current_config, "rev": 1})
    await rt.store.async_save({
        "layout": current_layout, "rev": 1,
        "repair_backup": {"must": "survive-failure"},
        # #1015 resolves actual geom_pending before any preview token can be
        # issued. An unrelated metadata extension still proves exact rollback
        # preservation; dedicated canonical-boundary tests cover the old intent.
        "future_metadata": {"ground": 1.5},
    })
    incoming = json.loads(json.dumps(target_config or current_config))
    incoming["spaces"][0]["title"] = "Imported"
    config_root = Path(hass.config.path(""))
    document, _ = create_export(
        rt, {"config": incoming, "rev": 7},
        {"layout": {"lamp": {"x": 0.7, "y": 0.8, "s": "ground"}}, "rev": 9},
        kind=kind, space_id="ground" if kind == "space" else None,
        card_version="1.61.0", config_root=config_root,
    )
    response = create_preview(
        rt, json.dumps(document).encode(), owner_id="review-owner",
        duplicate_policy=duplicate_policy,
        current_config_data={"config": current_config, "rev": 1},
        current_layout_data={"layout": current_layout, "rev": 1}, config_root=config_root,
    )
    return rt, response, document


async def _apply(hass: HomeAssistant, response: dict[str, Any], *, confirm: bool = False) -> _Connection:
    connection = _Connection()
    await wsapi.ws_import_apply.__wrapped__(hass, connection, {
        "id": 42,
        "type": "houseplan/import/apply",
        "token": response["token"],
        "expected_config_rev": response["expected_config_rev"],
        "expected_layout_rev": response["expected_layout_rev"],
        "confirm_missing_content": confirm,
    })
    return connection


async def test_export_and_revalidate_ws_endpoints_use_server_owned_state(
    hass: HomeAssistant, tmp_path: Path,
) -> None:
    """The WS boundary must never accept an export payload or revalidate one."""
    await _setup(hass)
    _rt, response, _document_value = await _candidate(hass, tmp_path, kind="space")

    exported = _Connection()
    await wsapi.ws_export_create.__wrapped__(hass, exported, {
        "id": 40, "type": "houseplan/export/create", "kind": "full",
        "card_version": "review",
    })
    assert exported.error is None and exported.result
    document = exported.result["document"]
    assert document["model_version"] == PLAN_MODEL_VERSION
    assert "model_version" not in document["payload"]["config"]

    plan_exported = _Connection()
    await wsapi.ws_export_create.__wrapped__(hass, plan_exported, {
        "id": 44, "type": "houseplan/export/create", "kind": "space",
        "space_id": "ground", "plan_only": True, "card_version": "review",
    })
    assert plan_exported.error is None and plan_exported.result
    plan_document = plan_exported.result["document"]
    assert plan_document["transfer"]["plan_only"] is True
    assert plan_document["payload"]["config"]["markers"] == []
    assert plan_document["payload"]["layout"] == {}

    refreshed = _Connection()
    await wsapi.ws_import_revalidate.__wrapped__(hass, refreshed, {
        "id": 41, "type": "houseplan/import/revalidate",
        "token": response["token"], "duplicate_policy": "skip",
    })
    assert refreshed.error is None and refreshed.result
    assert refreshed.result["token"] == response["token"]
    assert refreshed.result["expected_config_rev"] == response["expected_config_rev"]
    assert refreshed.result["expected_layout_rev"] == response["expected_layout_rev"]


async def test_full_export_waits_for_a_concurrent_paired_write(
    hass: HomeAssistant,
) -> None:
    """An export sees either complete pair, never config from mid-commit."""
    await _setup(hass)
    rt = get_data(hass)
    assert rt is not None
    old_config = _config()
    old_layout = {"lamp": {"x": 0.1, "y": 0.2, "s": "ground"}}
    await rt.config_store.async_save({"config": old_config, "rev": 1})
    await rt.store.async_save({"layout": old_layout, "rev": 1})

    config_written = asyncio.Event()
    finish_pair = asyncio.Event()
    new_config = json.loads(json.dumps(old_config))
    new_config["spaces"][0]["title"] = "Concurrent target"
    new_layout = {"lamp": {"x": 0.8, "y": 0.9, "s": "ground"}}

    async def write_pair() -> None:
        async with rt.write_lock:
            await rt.config_store.async_save({"config": new_config, "rev": 2})
            config_written.set()
            await finish_pair.wait()
            await rt.store.async_save({"layout": new_layout, "rev": 2})

    writer = asyncio.create_task(write_pair())
    await config_written.wait()
    exported = _Connection()
    export = asyncio.create_task(wsapi.ws_export_create.__wrapped__(hass, exported, {
        "id": 43, "type": "houseplan/export/create", "kind": "full",
        "card_version": "review",
    }))
    await asyncio.sleep(0)
    assert not export.done(), "export must wait while the paired writer owns the lock"
    finish_pair.set()
    await writer
    await export

    assert exported.error is None and exported.result
    payload = exported.result["document"]["payload"]
    assert payload["config"]["spaces"][0]["title"] == "Concurrent target"
    assert payload["layout"] == new_layout


async def test_config_get_does_not_wait_for_slow_export_materialization(
    hass: HomeAssistant, monkeypatch,
) -> None:
    from custom_components.houseplan.core import portable_commands

    await _setup(hass)
    rt = get_data(hass)
    assert rt is not None
    await rt.config_store.async_save({"config": _config(), "rev": 1})
    await rt.store.async_save({"layout": {}, "rev": 1})

    started = threading.Event()
    release = threading.Event()
    original = portable_commands.prepare_export_document

    def slow_export(*args, **kwargs):
        started.set()
        assert release.wait(5), "test did not release the delayed export"
        return original(*args, **kwargs)

    monkeypatch.setattr(portable_commands, "prepare_export_document", slow_export)
    exported = _Connection()
    export_task = asyncio.create_task(wsapi.ws_export_create.__wrapped__(hass, exported, {
        "id": 45, "type": "houseplan/export/create", "kind": "full",
        "card_version": "review",
    }))
    try:
        assert await hass.async_add_executor_job(started.wait, 2)
        read = _Connection()
        await asyncio.wait_for(
            wsapi.ws_config_get.__wrapped__(
                hass, read, {"id": 46, "type": "houseplan/config/get"},
            ),
            timeout=1,
        )
        assert read.error is None and read.result is not None
        assert not export_task.done()
    finally:
        release.set()
        await export_task


async def test_import_attachment_scan_runs_in_executor(
    hass: HomeAssistant, tmp_path: Path, monkeypatch,
) -> None:
    from custom_components.houseplan.core.content_index import FilesystemContentIndex

    await _setup(hass)
    _rt, response, _document_value = await _candidate(hass, tmp_path)
    loop_thread = threading.get_ident()
    called_from: list[int] = []

    original = FilesystemContentIndex.existing

    def observed_scan(self, references):
        called_from.append(threading.get_ident())
        return original(self, references)

    monkeypatch.setattr(FilesystemContentIndex, "existing", observed_scan)
    connection = await _apply(hass, response)
    assert connection.error is None and connection.result is not None
    assert called_from and all(thread_id != loop_thread for thread_id in called_from)


@pytest.mark.parametrize(("endpoint", "message"), [
    (wsapi.ws_export_create, {
        "id": 50, "type": "houseplan/export/create", "kind": "full", "card_version": "review",
    }),
    (wsapi.ws_import_revalidate, {
        "id": 51, "type": "houseplan/import/revalidate", "token": "opaque",
        "duplicate_policy": "skip",
    }),
    (wsapi.ws_import_apply, {
        "id": 52, "type": "houseplan/import/apply", "token": "opaque",
        "expected_config_rev": 0, "expected_layout_rev": 0,
        "confirm_missing_content": False,
    }),
])
async def test_portable_backup_ws_endpoints_reject_non_editors(
    hass: HomeAssistant, endpoint, message: dict[str, Any],
) -> None:
    connection = _Connection(is_admin=False)
    await endpoint.__wrapped__(hass, connection, message)
    assert connection.result is None
    assert connection.error and connection.error[0] == "unauthorized"


class _ImportPreviewRequest:
    def __init__(self, hass: HomeAssistant, *, is_admin: bool) -> None:
        self.app = {KEY_HASS: hass}
        self.query: dict[str, str] = {}
        self.content_length = 0
        self._user = SimpleNamespace(id="http-review", is_admin=is_admin)

    def get(self, key: str, default=None):
        return self._user if key == "hass_user" else default


async def test_import_preview_http_rejects_non_editor_and_reports_not_ready(
    hass: HomeAssistant,
) -> None:
    view = HouseplanImportPreviewView()
    forbidden = await view.post(_ImportPreviewRequest(hass, is_admin=False))
    assert forbidden.status == 403
    unavailable = await view.post(_ImportPreviewRequest(hass, is_admin=True))
    assert unavailable.status == 503


async def test_import_apply_conflict_preserves_state_and_preview_token(
    hass: HomeAssistant, tmp_path: Path,
) -> None:
    await _setup(hass)
    rt, response, _document_value = await _candidate(hass, tmp_path)
    current = await rt.config_store.async_load()
    await rt.config_store.async_save({**current, "rev": 2})
    connection = await _apply(hass, response)
    assert connection.result is None
    assert connection.error and connection.error[0] == "conflict"
    assert response["token"] in rt.import_previews
    assert (await rt.config_store.async_load())["config"]["spaces"][0]["title"] == "Ground"
    assert (await rt.store.async_load())["layout"]["lamp"]["x"] == 0.1


async def test_apply_confirmed_detach_does_not_collect_files_and_commits_pair(
    hass: HomeAssistant, tmp_path: Path, monkeypatch,
) -> None:
    from custom_components.houseplan.command_adapter import HaPlanContent

    await _setup(hass)
    config = _config()
    config["spaces"][0]["plan_url"] = "/api/houseplan/content/plans/_/missing.svg"
    rt, response, _ = await _candidate(hass, tmp_path, target_config=config)
    assert response["preview"]["confirmation_required"] is True
    collections = []

    async def observed_collection(*args):
        collections.append(args)

    monkeypatch.setattr(HaPlanContent, "retire", observed_collection)
    connection = await _apply(hass, response, confirm=True)
    assert connection.error is None and connection.result and connection.result["ok"]
    assert collections == [], "import apply must not collect plans or attachments"
    stored_config = await rt.config_store.async_load()
    stored_layout = await rt.store.async_load()
    assert stored_config["config"]["spaces"][0].get("plan_url") is None
    assert stored_config["rev"] == stored_layout["rev"] == 2
    assert "optimize_pending" not in stored_layout
    assert "repair_backup" not in stored_layout
    assert "geom_pending" not in stored_layout
    assert stored_layout["optimize_backup"]["kind"] == "import"


async def test_full_import_undo_is_one_shot_and_reports_its_kind(
    hass: HomeAssistant, tmp_path: Path,
) -> None:
    await _setup(hass)
    rt, response, _ = await _candidate(hass, tmp_path)
    applied = await _apply(hass, response)
    assert applied.result and applied.result["can_undo"] is True

    status = _Connection()
    await wsapi.ws_config_get.__wrapped__(hass, status, {
        "id": 60, "type": "houseplan/config/get",
    })
    assert status.result and status.result["undo_kind"] == "import"

    undone = _Connection()
    await wsapi.ws_plan_optimize_undo.__wrapped__(hass, undone, {
        "id": 61, "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": 2, "expected_layout_rev": 2,
    })
    assert undone.error is None and undone.result and undone.result["can_undo"] is False
    assert (await rt.config_store.async_load())["config"]["spaces"][0]["title"] == "Ground"
    assert (await rt.store.async_load())["layout"]["lamp"]["x"] == 0.1

    repeated = _Connection()
    await wsapi.ws_plan_optimize_undo.__wrapped__(hass, repeated, {
        "id": 62, "type": "houseplan/plan/optimize_undo",
        "expected_config_rev": 3, "expected_layout_rev": 3,
    })
    assert repeated.error and repeated.error[0] == "no_backup"


@pytest.mark.parametrize("kind", ["import", "import_rollback"])
async def test_setup_recovers_durable_import_pair(
    hass: HomeAssistant, kind: str,
) -> None:
    entry = await _setup(hass)
    rt = get_data(hass)
    assert rt is not None
    current = _config()
    target = json.loads(json.dumps(current))
    target["spaces"][0]["title"] = f"Recovered {kind}"
    target_layout = {"lamp": {"x": 0.8, "y": 0.7, "s": "ground"}}
    await rt.config_store.async_save({"config": current, "rev": 1})
    await rt.store.async_save({
        "layout": {"lamp": {"x": 0.1, "y": 0.2, "s": "ground"}},
        "rev": 1,
        "stale_metadata": True,
        "optimize_pending": {
            "kind": kind,
            "config": target,
            "layout": target_layout,
            "config_rev": 2,
            "layout_rev": 2,
            "final_metadata": {"future_metadata": {"kept": True}},
        },
    })

    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    recovered = get_data(hass)
    assert recovered is not None
    config_data = await recovered.config_store.async_load()
    layout_data = await recovered.store.async_load()
    from custom_components.houseplan.plan_graph_source import load_source
    restored = await load_source(hass, layout_data["scale_migration_backup"])
    assert restored["config"] == target and restored["layout"] == target_layout
    assert restored["config_rev"] == restored["layout_rev"] == 2
    assert config_data["rev"] == layout_data["rev"] == 3
    assert config_data["config"]["spaces"][0]["title"] == f"Recovered {kind}"
    assert layout_data["layout"]["lamp"] == {"x": 4, "y": 3.5, "s": "ground"}
    assert layout_data["future_metadata"] == {"kept": True}
    assert "stale_metadata" not in layout_data
    assert "optimize_pending" not in layout_data


async def test_setup_recovers_exact_optimize_storage_roundtrip_pair(
    hass: HomeAssistant,
) -> None:
    """#248: startup recovery converges on the same shared canonical target."""
    fixture = json.loads((
        Path(__file__).parents[1]
        / "test"
        / "fixtures"
        / "optimize-storage-roundtrip.json"
    ).read_text(encoding="utf-8"))
    expected = fixture["expected"]

    entry = await _setup(hass)
    rt = get_data(hass)
    assert rt is not None
    await rt.config_store.async_save({"config": DEFAULT_CONFIG, "rev": 1})
    await rt.store.async_save({
        "layout": {},
        "rev": 1,
        "optimize_backup": {"sentinel": True},
        "optimize_pending": {
            "kind": "optimize",
            "config": expected["config"],
            "layout": expected["layout"],
            "config_rev": 2,
            "layout_rev": 2,
            "clear_backup": False,
        },
    })

    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    recovered = get_data(hass)
    assert recovered is not None
    config_data = await recovered.config_store.async_load()
    layout_data = await recovered.store.async_load()
    from custom_components.houseplan.plan_graph_source import load_source
    restored = await load_source(hass, layout_data["scale_migration_backup"])
    assert restored["config"] == expected["config"] and restored["layout"] == expected["layout"]
    assert restored["config_rev"] == restored["layout_rev"] == 2
    assert config_data["rev"] == layout_data["rev"] == 3
    assert (config_data["config"], layout_data["layout"]) == normalize_pair(expected["config"], expected["layout"])
    assert layout_data["optimize_backup"] == {"sentinel": True}
    assert "optimize_pending" not in layout_data


async def test_apply_rechecks_plan_file_under_the_write_lock(
    hass: HomeAssistant, tmp_path: Path,
) -> None:
    await _setup(hass)
    plans = Path(hass.config.path(PLANS_DIR))
    plans.mkdir(parents=True, exist_ok=True)
    plan = plans / "race.svg"
    plan.write_text("<svg/>", encoding="utf-8")
    config = _config()
    config["spaces"][0]["plan_url"] = "/api/houseplan/content/plans/_/race.svg"
    _rt, response, _ = await _candidate(hass, tmp_path, target_config=config)
    assert response["preview"]["confirmation_required"] is False
    plan.unlink()
    connection = await _apply(hass, response)
    assert connection.result is None
    assert connection.error and connection.error[0] == "missing_plan"


async def test_apply_rechecks_attachment_under_the_write_lock(
    hass: HomeAssistant, tmp_path: Path,
) -> None:
    await _setup(hass)
    attachment_dir = Path(hass.config.path(FILES_DIR)) / "lamp"
    attachment_dir.mkdir(parents=True, exist_ok=True)
    attachment = attachment_dir / "manual.pdf"
    attachment.write_bytes(b"%PDF-1.4\n")
    config = _config()
    config["markers"][0]["pdfs"] = [{
        "name": "Manual", "url": "/api/houseplan/content/files/lamp/manual.pdf",
    }]
    _rt, response, _ = await _candidate(hass, tmp_path, target_config=config)
    assert response["preview"]["confirmation_required"] is False
    attachment.unlink()
    connection = await _apply(hass, response)
    assert connection.result is None
    assert connection.error and connection.error[0] == "missing_content"


async def test_space_apply_commits_remapped_config_and_layout_as_one_pair(
    hass: HomeAssistant, tmp_path: Path,
) -> None:
    await _setup(hass)
    rt, response, _ = await _candidate(
        hass, tmp_path, kind="space", duplicate_policy="virtual",
    )
    connection = await _apply(hass, response)
    assert connection.error is None and connection.result
    assert connection.result["kind"] == "space" and connection.result["can_undo"] is False
    config_data = await rt.config_store.async_load()
    layout_data = await rt.store.async_load()
    assert len(config_data["config"]["spaces"]) == 2
    assert config_data["rev"] == layout_data["rev"] == 2
    assert len(layout_data["layout"]) == 2
    assert "optimize_pending" not in layout_data


async def test_pair_retries_a_fail_after_layout_write_before_success(
    hass: HomeAssistant, tmp_path: Path, monkeypatch,
) -> None:
    await _setup(hass)
    rt, response, _ = await _candidate(hass, tmp_path)
    real_save = rt.store.async_save
    state = {"calls": 0}

    async def fail_after_target_write(value: dict[str, Any]) -> None:
        state["calls"] += 1
        await real_save(value)
        if state["calls"] == 2:
            raise OSError("fail after durable target layout write")

    monkeypatch.setattr(rt.store, "async_save", fail_after_target_write)
    connection = await _apply(hass, response)
    assert connection.error is None and connection.result and connection.result["ok"]
    config_data = await rt.config_store.async_load()
    layout_data = await rt.store.async_load()
    assert config_data["config"]["spaces"][0]["title"] == "Imported"
    assert layout_data["layout"]["lamp"]["x"] == 3.5
    assert "optimize_pending" not in layout_data


async def test_issue_491_import_apply_fences_an_older_pending_pair(
    hass: HomeAssistant, tmp_path: Path,
) -> None:
    """A preview made before recovery conflicts after the exact pair is resolved."""
    await _setup(hass)
    rt, response, _ = await _candidate(hass, tmp_path)
    recovered_config = _config()
    recovered_config["spaces"][0]["title"] = "Recovered before import"
    recovered_layout = {"lamp": {"x": 0.4, "y": 0.5, "s": "ground"}}
    current_layout = await rt.store.async_load()
    await rt.store.async_save({
        **current_layout,
        "optimize_pending": {
            "kind": "optimize", "config": recovered_config,
            "layout": recovered_layout, "config_rev": 2, "layout_rev": 2,
            "final_metadata": {"future": {"kept": True}},
        },
    })

    connection = await _apply(hass, response)
    assert connection.result is None
    assert connection.error and connection.error[0] == "conflict"
    assert await rt.config_store.async_load() == {
        "config": recovered_config, "rev": 2,
    }
    stored = await rt.store.async_load()
    assert stored == {
        "future": {"kept": True}, "layout": recovered_layout, "rev": 2,
    }


async def test_success_events_are_emitted_only_after_both_target_writes(
    hass: HomeAssistant, tmp_path: Path, monkeypatch,
) -> None:
    await _setup(hass)
    rt, response, _ = await _candidate(hass, tmp_path)
    real_config_save = rt.config_store.async_save
    real_layout_save = rt.store.async_save
    durable = {"config": False, "layout": False}
    observed: list[tuple[str, bool, bool]] = []

    async def config_save(value: dict[str, Any]) -> None:
        await real_config_save(value)
        if value.get("rev") == 2:
            durable["config"] = True

    async def layout_save(value: dict[str, Any]) -> None:
        await real_layout_save(value)
        if value.get("rev") == 2 and "optimize_pending" not in value:
            durable["layout"] = True

    def fire(
        _bus: Any,
        event_type: str,
        _event_data: dict[str, Any] | None = None,
        **_kwargs: Any,
    ) -> None:
        if event_type in {"houseplan_config_updated", "houseplan_layout_updated"}:
            observed.append((event_type, durable["config"], durable["layout"]))

    monkeypatch.setattr(rt.config_store, "async_save", config_save)
    monkeypatch.setattr(rt.store, "async_save", layout_save)
    # EventBus uses slots, so patch the class rather than trying to attach a
    # replacement callable to this particular Home Assistant instance.
    monkeypatch.setattr(type(hass.bus), "async_fire", fire)
    connection = await _apply(hass, response)
    assert connection.error is None and connection.result
    assert [item[0] for item in observed] == [
        "houseplan_config_updated", "houseplan_layout_updated",
    ]
    assert all(config_done and layout_done for _event, config_done, layout_done in observed)


async def _apply_with_registry_hook(
    hass: HomeAssistant, tmp_path: Path, monkeypatch, hook,
) -> tuple[Any, dict[str, Any], _Connection, list[str]]:
    """Apply a full import; ``hook(rt, token)`` runs after both halves are durable."""
    await _setup(hass)
    rt, response, _ = await _candidate(hass, tmp_path)
    real_commit = wsapi._commit_pair

    async def commit_then_hook(runtime: Any, pending: dict[str, Any], rollback: dict[str, Any], **kwargs) -> None:
        await real_commit(runtime, pending, rollback, **kwargs)
        hook(runtime, response["token"])

    fired: list[str] = []

    def fire(_bus: Any, event_type: str, _event_data: dict[str, Any] | None = None, **_kwargs: Any) -> None:
        if event_type in {"houseplan_config_updated", "houseplan_layout_updated"}:
            fired.append(event_type)

    monkeypatch.setattr(wsapi, "_commit_pair", commit_then_hook)
    monkeypatch.setattr(type(hass.bus), "async_fire", fire)
    connection = await _apply(hass, response)
    return rt, response, connection, fired


async def test_issue_495_apply_result_follows_the_commit_when_the_preview_expires_meanwhile(
    hass: HomeAssistant, tmp_path: Path, monkeypatch,
) -> None:
    """#495 AC1: a TTL that lapses during the write cannot turn a durable import into an error."""
    def expire(rt: Any, token: str) -> None:
        rt.import_previews[token]["expires"] = 0

    rt, response, connection, fired = await _apply_with_registry_hook(hass, tmp_path, monkeypatch, expire)
    assert connection.error is None, connection.error
    assert connection.result and connection.result["ok"]
    assert connection.result["config_rev"] == connection.result["layout_rev"] == 2
    assert fired == ["houseplan_config_updated", "houseplan_layout_updated"]
    assert response["token"] not in rt.import_previews
    assert (await rt.config_store.async_load())["rev"] == 2
    assert (await rt.config_store.async_load())["config"]["spaces"][0]["title"] == "Imported"


async def test_issue_495_apply_result_survives_eviction_by_a_newer_preview(
    hass: HomeAssistant, tmp_path: Path, monkeypatch,
) -> None:
    """#495 AC2: previews made by the same user during the write may evict the token; the import stands."""
    monkeypatch.setattr(import_export_api, "MAX_IMPORT_PREVIEWS_PER_USER", 1)
    newer: list[str] = []

    def evict(rt: Any, token: str) -> None:
        raw = json.dumps(create_export(
            rt, {"config": _config(), "rev": 1}, {"layout": {}, "rev": 1},
            kind="full", space_id=None, card_version="1.61.0",
            config_root=Path(hass.config.path("")),
        )[0]).encode()
        newer.append(create_preview(
            rt, raw, owner_id="review-owner", duplicate_policy="skip",
            current_config_data={"config": _config(), "rev": 1},
            current_layout_data={"layout": {}, "rev": 1}, config_root=Path(hass.config.path("")),
        )["token"])
        assert token not in rt.import_previews, "the hook must evict the applying token"

    rt, response, connection, fired = await _apply_with_registry_hook(hass, tmp_path, monkeypatch, evict)
    assert connection.error is None, connection.error
    assert connection.result and connection.result["ok"]
    assert fired == ["houseplan_config_updated", "houseplan_layout_updated"]
    assert response["token"] not in rt.import_previews
    assert newer and all(token in rt.import_previews for token in newer)
    assert (await rt.store.async_load())["rev"] == 2


async def test_pair_rolls_back_before_reporting_a_persistent_target_failure(
    hass: HomeAssistant, tmp_path: Path, monkeypatch,
) -> None:
    entry = await _setup(hass)
    rt, response, _ = await _candidate(hass, tmp_path)
    real_save = rt.config_store.async_save

    async def refuse_target(value: dict[str, Any]) -> None:
        if value.get("rev") == 2:
            raise OSError("target config cannot be saved")
        await real_save(value)

    monkeypatch.setattr(rt.config_store, "async_save", refuse_target)
    connection = await _apply(hass, response)
    assert connection.result is None
    assert connection.error and connection.error[0] == "commit_failed"
    config_data = await rt.config_store.async_load()
    layout_data = await rt.store.async_load()
    assert config_data["rev"] == layout_data["rev"] == 1
    assert config_data["config"]["spaces"][0]["title"] == "Ground"
    assert layout_data["layout"]["lamp"]["x"] == 0.1
    assert layout_data["repair_backup"] == {"must": "survive-failure"}
    assert layout_data["future_metadata"] == {"ground": 1.5}
    assert "optimize_pending" not in layout_data

    monkeypatch.setattr(rt.config_store, "async_save", real_save)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    rt = get_data(hass)
    assert rt is not None
    assert (await rt.config_store.async_load())["config"]["spaces"][0]["title"] == "Ground"


def test_apply_schema_accepts_only_an_opaque_preview_token() -> None:
    with pytest.raises(vol.Invalid):
        wsapi.ws_import_apply._ws_schema({
            "id": 1,
            "type": "houseplan/import/apply",
            "payload": _config(),
            "expected_config_rev": 1,
            "expected_layout_rev": 1,
        })


def test_issue_162_space_export_drops_map_routes_of_other_spaces(tmp_path: Path) -> None:
    """Маршрут в чужое пространство нельзя увезти: его цели в экспорте нет."""
    config = _config()
    config["markers"][0]["vacuum"] = {
        "source": "camera.robot",
        "map_routes": [
            {"id": "vr1", "source": "camera.robot", "map_id": "m1",
             "space": "ground", "calibration": [1, 0, 0, 0, 1, 0]},
            {"id": "vr2", "source": "camera.robot", "map_id": "m2",
             "space": "other", "calibration": [2, 0, 0, 0, 2, 0]},
        ],
    }
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {"lamp": {"s": "ground", "x": 0.5, "y": 0.5}}},
        kind="space", space_id="ground", card_version="1.61.0", config_root=tmp_path,
    )
    vacuum = document["payload"]["config"]["markers"][0]["vacuum"]
    assert [route["id"] for route in vacuum["map_routes"]] == ["vr1"]
    assert vacuum["source"] == "camera.robot", "корневой источник остаётся"
    assert document["transfer"]["dropped_marker_links"] == 1


def test_issue_443_space_export_preserves_explicit_empty_routes(tmp_path: Path) -> None:
    """Filtering the last route must not revive a retained legacy matrix."""
    config = _config()
    config["markers"][0]["vacuum"] = {
        "source": "camera.robot",
        "calibration": {"legacy": [1, 0, 0, 0, 1, 0]},
        "map_routes": [
            {"id": "vr-other", "source": "camera.robot", "map_id": "m2",
             "space": "other", "calibration": [2, 0, 0, 0, 2, 0]},
        ],
    }
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {}}, kind="space", space_id="ground", card_version="1.71.0",
        config_root=tmp_path,
    )
    vacuum = document["payload"]["config"]["markers"][0]["vacuum"]
    assert vacuum["map_routes"] == []
    assert vacuum["calibration"] == {"legacy": [1, 0, 0, 0, 1, 0]}
    assert effective_routes("marker", vacuum, "ground") == []
    assert document["transfer"]["dropped_marker_links"] == 1


def test_issue_162_full_export_round_trips_every_map_route(tmp_path: Path) -> None:
    config = _config()
    routes = [
        {"id": "vr1", "source": "camera.robot", "map_id": "m1",
         "space": "ground", "calibration": [1, 0, 0, 0, 1, 0]},
        {"id": "vr2", "source": "camera.other", "map_id": "m2",
         "space": "other", "calibration": [2, 0, 0, 0, 2, 0]},
    ]
    config["markers"][0]["vacuum"] = {"source": "camera.robot", "map_routes": routes}
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {}}, kind="full", space_id=None, card_version="1.61.0",
        config_root=tmp_path,
    )
    assert document["payload"]["config"]["markers"][0]["vacuum"]["map_routes"] == routes
    assert document["transfer"]["dropped_marker_links"] == 0


def test_issue_162_space_export_keeps_legacy_calibration_untouched(tmp_path: Path) -> None:
    config = _config()
    config["markers"][0]["vacuum"] = {
        "source": "camera.robot", "calibration": {"m1": [1, 0, 0, 0, 1, 0]},
    }
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config},
        {"layout": {"lamp": {"s": "ground", "x": 0.5, "y": 0.5}}},
        kind="space", space_id="ground", card_version="1.61.0", config_root=tmp_path,
    )
    vacuum = document["payload"]["config"]["markers"][0]["vacuum"]
    assert vacuum == {"source": "camera.robot", "calibration": {"m1": [1, 0, 0, 0, 1, 0]}}
    assert document["transfer"]["dropped_marker_links"] == 0


# ---------- #780: LED strips through export/import ----------

def _led_config() -> dict:
    config = _config()
    config["spaces"][0]["led_strips"] = [
        {"id": "led-a", "points": [[0.1, 0.1], [0.5, 0.1], [0.5, 0.4]], "marker": "lamp"},
        {"id": "led-b", "points": [[0.2, 0.6], [0.8, 0.6]], "marker": None},
    ]
    return config


def _led_document(tmp_path: Path, kind: str, *, plan_only: bool = False, config=None) -> dict:
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"),
        {"config": config or _led_config(), "rev": 2},
        {"layout": {"lamp": {"x": 0.4, "y": 0.5, "s": "ground"}}, "rev": 3},
        kind=kind, space_id="ground" if kind == "space" else None,
        plan_only=plan_only, card_version="review", config_root=tmp_path,
    )
    return parse_document(json.dumps(document).encode())


def test_issue_780_full_round_trip_keeps_geometry_links_and_hidden_shapes(tmp_path: Path) -> None:
    config = _led_config()
    config["spaces"][0]["led_strips"][0]["active"] = False
    document = _led_document(tmp_path, "full", config=config)
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    imported, _layout, details = prepare_apply(
        candidate, {"spaces": [], "markers": []}, {}, confirm_missing_content=False,
    )
    strips = imported["spaces"][0]["led_strips"]
    assert strips[0] == {
        "id": "led-a", "points": [[0.5, 0.5], [2.5, 0.5], [2.5, 2]],
        "marker": "lamp", "active": False,
    }
    assert strips[1]["marker"] is None
    assert candidate["details"]["unbound_led_strips"] == 0


def test_issue_780_full_import_unbinds_a_link_whose_marker_is_absent(tmp_path: Path) -> None:
    config = _led_config()
    document = _led_document(tmp_path, "full", config=config)
    document["payload"]["config"]["markers"] = []
    document["payload"]["layout"] = {}
    document["placement_manifest"] = []
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": {"spaces": [], "markers": []}, "rev": 0},
        current_layout_data={"layout": {}, "rev": 0}, config_root=tmp_path,
    )
    candidate = get_candidate(runtime, response["token"], "alice")
    strip = candidate["target_config"]["spaces"][0]["led_strips"][0]
    assert strip["marker"] is None and strip["active"] is True
    assert strip["points"] == [[0.5, 0.5], [2.5, 0.5], [2.5, 2]]
    assert candidate["details"]["unbound_led_strips"] == 1


def test_issue_780_space_import_remaps_the_link_through_the_marker_id_map(tmp_path: Path) -> None:
    document = _led_document(tmp_path, "space")
    # The target already owns a marker with the source id: a coinciding old id
    # must never bind the strip to the target's own device.
    target = _config()
    target["markers"][0]["binding"] = "entity:light.other"
    merged, _layout, details = build_space_merge(document, target, {}, "skip")
    space = merged["spaces"][-1]
    imported_marker = next(
        m for m in merged["markers"]
        if m.get("space") == details["space_id"] and m.get("binding") == "entity:light.living"
    )
    strip = space["led_strips"][0]
    assert strip["marker"] == imported_marker["id"] != "lamp"
    assert imported_marker["space"] == space["id"]
    assert space["led_strips"][1]["marker"] is None
    assert details["unbound_led_strips"] == 0


def test_issue_780_skipped_duplicate_marker_leaves_an_unbound_strip(tmp_path: Path) -> None:
    document = _led_document(tmp_path, "space")
    merged, _layout, details = build_space_merge(document, _config(), {}, "skip")
    assert details["skipped"] == 1
    strip = merged["spaces"][-1]["led_strips"][0]
    assert strip["marker"] is None and strip["active"] is True
    assert strip["points"] == [[0.1, 0.1], [0.5, 0.1], [0.5, 0.4]]
    assert details["unbound_led_strips"] == 1


def test_issue_780_virtualised_duplicate_does_not_keep_the_link(tmp_path: Path) -> None:
    document = _led_document(tmp_path, "space")
    merged, _layout, details = build_space_merge(document, _config(), {}, "virtual")
    assert details["virtualized"] >= 1
    assert merged["spaces"][-1]["led_strips"][0]["marker"] is None
    assert details["unbound_led_strips"] == 1


def test_issue_780_plan_only_export_keeps_geometry_without_device_links(tmp_path: Path) -> None:
    document = _led_document(tmp_path, "space", plan_only=True)
    strips = document["payload"]["config"]["spaces"][0]["led_strips"]
    assert strips == [
        {"id": "led-a", "points": [[0.1, 0.1], [0.5, 0.1], [0.5, 0.4]], "marker": None, "active": True},
        {"id": "led-b", "points": [[0.2, 0.6], [0.8, 0.6]], "marker": None, "active": True},
    ]
    assert "lamp" not in json.dumps(document["payload"])
    # A forged link in a plan-only document has no live marker to point at
    # (plan-only carries none): the shared write path unbinds it, nothing leaks.
    forged = copy.deepcopy(document)
    forged["payload"]["config"]["spaces"][0]["led_strips"][0]["marker"] = "lamp"
    parsed = parse_document(json.dumps(forged).encode())
    assert parsed["payload"]["config"]["spaces"][0]["led_strips"][0]["marker"] is None


# --- #1033: openings whose host no longer holds them are repaired, not refused.

def _opening_house_document(tmp_path: Path, kind: str = "full") -> dict:
    from tests_backend.test_opening_repair import _door, _house, _partition_door

    config = _house(
        _door("d1", 0.3, lock="lock.front"), _door("w1", 0.5, 0.06), _partition_door(),
    )
    document, _ = create_export(
        SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        card_version="review", config_root=tmp_path,
    )
    # These #1033 cases deliberately corrupt historical opening projections.
    # Current11 graph projections fail closed; legacy repair keeps its contract.
    document["model_version"] = 10
    for space in document["payload"]["config"]["spaces"]:
        space.pop("plan_graph")
        for opening in space.get("openings", []):
            if opening.get("host"):
                opening["host"].pop("tq", None)
    return document


def _doc_opening(document: dict, opening_id: str, space: int = 0) -> dict:
    return next(o for o in document["payload"]["config"]["spaces"][space]["openings"]
                if o["id"] == opening_id)


def _break_far(document: dict) -> str:
    _doc_opening(document, "d1")["y"] = 0.3
    return "d1"


def _break_overlap(document: dict) -> str:
    window = _doc_opening(document, "w1")
    window["x"], window["host"]["t"] = 0.32, 0.3
    return "w1"


def _break_fit(document: dict) -> str:
    _doc_opening(document, "d1")["length"] = 0.5
    return "d1"


def _break_partition(document: dict) -> str:
    _doc_opening(document, "pd")["length"] = 0.3
    return "pd"


def _break_gone_host(document: dict) -> str:
    _doc_opening(document, "d1")["host"]["id"] = "wall-gone"
    return "d1"


def _break_near(document: dict) -> str:
    _doc_opening(document, "d1")["y"] = 0.2 + (1 / 240) * 0.01
    return "d1"


def _preview(tmp_path: Path, document: dict, current: dict | None = None):
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="instance-a", import_previews={})
    response = create_preview(
        runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current or _config(), "rev": 1},
        current_layout_data={"layout": {}, "rev": 1}, config_root=tmp_path,
    )
    return runtime, response, get_candidate(runtime, response["token"], "alice")


def test_issue1033_full_import_keeps_a_door_off_its_wall_after_confirmation(tmp_path: Path) -> None:
    document = _opening_house_document(tmp_path)
    _break_far(document)
    door = copy.deepcopy(_doc_opening(document, "d1"))
    with pytest.raises(vol.Invalid, match="must match its host"):
        from custom_components.houseplan.validation import CONFIG_SCHEMA
        CONFIG_SCHEMA({**copy.deepcopy(document["payload"]["config"]), "model_version": 10})
    _runtime, response, candidate = _preview(tmp_path, document)
    preview = response["preview"]
    assert preview["opening_repairs"] == {
        "rehosted": 0, "detached": 1, "legacy_detached": 0,
        "examples": [{"space_id": "ground", "space_title": "Ground", "opening_id": "d1",
                      "type": "door", "result": "detached"}],
    }
    assert preview["confirmation_required"] is True
    assert "openings_detached" in preview["warnings"]
    assert "content_detach_required" not in preview["warnings"]
    with pytest.raises(ImportFailure) as refused:
        prepare_apply(candidate, {}, {}, confirm_missing_content=False)
    assert refused.value.code == "content_confirmation_required"
    config, _layout, details = prepare_apply(candidate, {}, {}, confirm_missing_content=True)
    imported = next(o for o in config["spaces"][0]["openings"] if o["id"] == "d1")
    assert imported == {key: value for key, value in legacy_shape_cm(door).items() if key != "host"}
    assert details["opening_repairs"]["detached"] == 1
    # A recheck of the same preview keeps the confirmation it needs.
    again = revalidate_candidate(
        candidate, {"config": _config(), "rev": 1}, {"layout": {}, "rev": 1},
        duplicate_policy="skip", config_root=tmp_path,
    )
    assert again["preview"]["confirmation_required"] is True
    assert again["preview"]["opening_repairs"]["detached"] == 1


def test_issue1033_a_door_just_off_its_wall_is_put_back_without_confirmation(tmp_path: Path) -> None:
    from custom_components.houseplan.validation import CONFIG_SCHEMA

    document = _opening_house_document(tmp_path)
    host_id = _doc_opening(document, "d1")["host"]["id"]
    _break_near(document)
    _runtime, response, candidate = _preview(tmp_path, document)
    preview = response["preview"]
    assert (preview["opening_repairs"]["rehosted"], preview["opening_repairs"]["detached"]) == (1, 0)
    assert preview["confirmation_required"] is False
    assert "openings_detached" not in preview["warnings"]
    config, _layout, _details = prepare_apply(candidate, {}, {}, confirm_missing_content=False)
    door = next(o for o in config["spaces"][0]["openings"] if o["id"] == "d1")
    assert door["host"]["id"] == host_id and door["y"] == 1
    assert CONFIG_SCHEMA(copy.deepcopy(config)) == config


@pytest.mark.parametrize("breaks,result", [
    (_break_far, "detached"), (_break_overlap, "detached"), (_break_fit, "detached"),
    (_break_partition, "detached"), (_break_gone_host, "rehosted"),
])
def test_issue1033_repair_touches_nothing_but_the_broken_opening(tmp_path: Path, breaks, result) -> None:
    from custom_components.houseplan.validation import CONFIG_SCHEMA

    reference_document = _opening_house_document(tmp_path)
    document = copy.deepcopy(reference_document)
    broken = breaks(document)
    _, response, candidate = _preview(tmp_path, document)
    repairs = response["preview"]["opening_repairs"]
    assert repairs[result] == 1 and repairs["rehosted" if result == "detached" else "detached"] == 0
    assert repairs["examples"][0]["opening_id"] == broken
    config, _layout, _details = prepare_apply(candidate, {}, {}, confirm_missing_content=True)
    assert CONFIG_SCHEMA(copy.deepcopy(config)) == config
    # The same file without the broken opening imports to the same plan.
    space = reference_document["payload"]["config"]["spaces"][0]
    space["openings"] = [o for o in space["openings"] if o["id"] != broken]
    _, _, reference = _preview(tmp_path, reference_document)
    expected, _layout, _details = prepare_apply(reference, {}, {}, confirm_missing_content=True)
    actual_space, expected_space = config["spaces"][0], expected["spaces"][0]
    for key in set(actual_space) | set(expected_space):
        if key != "openings":
            assert actual_space.get(key) == expected_space.get(key), key
    assert [o for o in actual_space["openings"] if o["id"] != broken] == expected_space["openings"]
    assert {k: v for k, v in config.items() if k != "spaces"} == \
        {k: v for k, v in expected.items() if k != "spaces"}


def test_issue1033_space_import_repairs_only_the_incoming_space(tmp_path: Path) -> None:
    current = _config()
    document = _opening_house_document(tmp_path, "space")
    _break_far(document)
    _, response, candidate = _preview(tmp_path, document, current)
    assert response["preview"]["opening_repairs"]["detached"] == 1
    assert response["preview"]["confirmation_required"] is True
    config, _layout, _details = prepare_apply(candidate, {}, {}, confirm_missing_content=True)
    _, _, unbroken = _preview(tmp_path, _opening_house_document(tmp_path, "space"), current)
    expected, _layout, _details = prepare_apply(unbroken, {}, {}, confirm_missing_content=True)
    assert len(config["spaces"]) == 2
    assert config["spaces"][0] == expected["spaces"][0]  # the current space is untouched
    incoming = {o.get("lock") or o["type"]: o for o in config["spaces"][1]["openings"]}
    assert "host" not in incoming["lock.front"]
    assert incoming["lock.front"]["y"] == 1.5
    file_openings = {o.get("lock") or o["type"]: o for o in document["payload"]["config"]["spaces"][0]["openings"]}
    for key, opening in incoming.items():
        if key == "lock.front":
            continue
        source = legacy_shape_cm(file_openings[key])
        assert {k: opening[k] for k in ("x", "y", "angle", "length", "type")} == \
            {k: source[k] for k in ("x", "y", "angle", "length", "type")}
        assert opening["host"]["t"] == source["host"]["t"]


def test_issue1033_older_model_reports_what_its_migration_left_unhosted(tmp_path: Path) -> None:
    document = _document(tmp_path, "full")
    document["payload"]["config"]["spaces"][0]["openings"] = [
        {"id": "on-wall", "type": "door", "x": 0.5, "y": 0, "angle": 0, "length": 0.09},
        {"id": "orphan", "type": "window", "x": 0.5, "y": 0.4, "angle": 0, "length": 0.05},
    ]
    _downgrade_document_to_v7(document)
    _, response, candidate = _preview(tmp_path, document)
    repairs = response["preview"]["opening_repairs"]
    assert repairs == {
        "rehosted": 0, "detached": 0, "legacy_detached": 1,
        "examples": [{"space_id": "ground", "space_title": "Ground", "opening_id": "orphan",
                      "type": "window", "result": "detached"}],
    }
    assert response["preview"]["confirmation_required"] is False
    config, _layout, _details = prepare_apply(candidate, {}, {}, confirm_missing_content=False)
    openings = {o["id"]: o for o in config["spaces"][0]["openings"]}
    assert "host" in openings["on-wall"] and "host" not in openings["orphan"]


def test_issue1033_other_invalid_geometry_is_still_refused(tmp_path: Path) -> None:
    document = _opening_house_document(tmp_path)
    _break_far(document)
    document["payload"]["config"]["spaces"][0]["decor"] = [
        {"id": "flat", "kind": "rect", "x": 0.1, "y": 0.1, "w": 0, "h": 0.1},
    ]
    with pytest.raises(ImportFailure) as refused:
        _preview(tmp_path, document)
    assert refused.value.code == "invalid_config"


def test_issue1033_a_forged_repair_report_in_the_file_is_ignored(tmp_path: Path) -> None:
    document = _opening_house_document(tmp_path)
    document.setdefault("transfer", {})["opening_repairs"] = {"rehosted": 0, "detached": 0, "examples": []}
    _break_far(document)
    _, response, _candidate = _preview(tmp_path, document)
    assert response["preview"]["opening_repairs"]["detached"] == 1
    clean = _opening_house_document(tmp_path)
    clean.setdefault("transfer", {})["opening_repairs"] = {"rehosted": 0, "detached": 5, "examples": []}
    _, response, _candidate = _preview(tmp_path, clean)
    assert response["preview"]["opening_repairs"]["detached"] == 0
    assert response["preview"]["confirmation_required"] is False

@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
def test_issue1000_alert_definitions_full_space_json_and_plan_only(tmp_path: Path, kind: str, plan_only: bool) -> None:
    config = _config()
    rules = [{"id": "a", "type": "threshold", "level": "attention", "entity_id": "sensor.co2", "operator": "gt", "value": 1000}]
    config["markers"][0]["alert_sources"] = rules
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        plan_only=plan_only, card_version="review", config_root=tmp_path)
    parsed = parse_document(json.dumps(document).encode())
    markers = parsed["payload"]["config"]["markers"]
    assert markers == [] if plan_only else markers[0]["alert_sources"] == rules
    assert "pending" not in json.dumps(parsed) and "active_since" not in json.dumps(parsed)


def test_current_graph_import_refuses_projection_only_edit(tmp_path):
    document = _document(tmp_path)
    document["payload"]["config"]["spaces"][0]["rooms"][0]["poly"][0][0] += .1
    with pytest.raises(ImportFailure, match="projection_mismatch"):
        parse_document(json.dumps(document).encode())


def test_current_space_transfer_remaps_graph_and_exact_host_without_reconstruction(tmp_path):
    from custom_components.houseplan.plan_graph import verify_projection
    config, layout = _plan_only_source()
    original = copy.deepcopy(config["spaces"][0])
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="source"), {"config": config},
                               {"layout": layout}, kind="space", space_id="ground",
                               card_version="review", config_root=tmp_path)
    merged, _, _ = build_space_merge(document, {"spaces": [], "markers": [], "settings": {}}, {}, "skip")
    target = merged["spaces"][0]
    verify_projection(target)
    before_graph, graph = original["plan_graph"], target["plan_graph"]
    assert not {n["id"] for n in before_graph["nodes"]} & {n["id"] for n in graph["nodes"]}
    assert sorted(n["p"] for n in graph["nodes"]) == sorted(n["p"] for n in before_graph["nodes"])
    assert sorted(e["cm"] for e in graph["edges"]) == sorted(e["cm"] for e in before_graph["edges"])
    old, new = original["openings"][0], target["openings"][0]
    assert new["host"]["id"] != old["host"]["id"]
    assert new["host"]["tq"] == old["host"]["tq"] == ["1", "1"]
    assert [new["x"], new["y"], new["length"]] == [old["x"], old["y"], old["length"]]


@pytest.mark.parametrize("kind,plan_only", [("full", False), ("space", False), ("space", True)])
@pytest.mark.parametrize("value", [None, False, True])
def test_glass_and_swing_door_placement_survive_transfer(tmp_path, kind, plan_only, value):
    config = _config()
    space = config["spaces"][0]
    wall = next(w for w in space["wall_segments"]
        if all(point[1] == 0 for point in (w["a"], w["b"])))
    door = {"id": "glass-door", "type": "door", "x": .5, "y": 0, "angle": 0, "length": .2,
        "host": {"kind": "wall", "id": wall["id"], "t": .5, "tq": ["1", "2"]},
        "contact": "binary_sensor.door", "lock": "lock.door"}
    if value is not None:
        door["light_transparent"] = value
        door["swing_position"] = "positive" if value else "center"
    space["openings"] = [door]
    from custom_components.houseplan.plan_graph import project_graph_space
    next(edge for edge in space["plan_graph"]["edges"] if edge["id"] == wall["id"])["cm"] = 20
    config["spaces"][0] = project_graph_space(space, space["plan_graph"])["space"]
    document, _ = create_export(SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same"), {"config": config, "rev": 2},
        {"layout": {}, "rev": 3}, kind=kind, space_id="ground" if kind == "space" else None,
        card_version="test", config_root=tmp_path, plan_only=plan_only)
    parsed = parse_document(json.dumps(document).encode())
    restored = parsed["payload"]["config"]["spaces"][0]["openings"][0]
    assert restored.get("light_transparent") is value
    assert restored.get("swing_position") == door.get("swing_position")
    assert ("swing_position" in restored) is (value is not None)
    assert restored["type"] == "door"
    if not plan_only:
        assert restored["contact"] == door["contact"]
        assert restored["lock"] == door["lock"]
    runtime = SimpleNamespace(integration_version=INTEGRATION_VERSION, instance_id="same", import_previews={})
    current = _config()
    preview = create_preview(runtime, json.dumps(document).encode(), owner_id="alice", duplicate_policy="skip",
        current_config_data={"config": current, "rev": 4}, current_layout_data={"layout": {}, "rev": 5}, config_root=tmp_path)
    imported, _, _ = prepare_apply(get_candidate(runtime, preview["token"], "alice"), current, {}, confirm_missing_content=True)
    assert any(o.get("light_transparent") is value and o.get("swing_position") == door.get("swing_position")
               for s in imported["spaces"] for o in s.get("openings", []))
