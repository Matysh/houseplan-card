"""The stored device elevation follows its space and active representation."""
from __future__ import annotations

import copy
from pathlib import Path

import pytest
import voluptuous as vol
from pure_imports import load_pure

height_model = load_pure("hp_marker_height", Path(__file__).resolve().parents[1]
                        / "custom_components/houseplan/core/marker_height.py")
marker_height_number = height_model.marker_height_number
validate_marker_height_changes = height_model.validate_marker_height_changes
validate_marker_height_representations = height_model.validate_marker_height_representations


def _plan() -> dict:
    return {
        "spaces": [
            {"id": "low", "settings": {"wall_section_height_cm": 100}},
            {"id": "high", "settings": {"wall_section_height_cm": 280},
             "rooms": [{"area": "room"}], "led_strips": [{"marker": "strip"}]},
        ],
        "markers": [
            {"id": "icon", "binding": "entity:sensor.test", "area": "room", "space": "low", "height_cm": 273.52},
            {"id": "strip", "binding": "virtual", "space": "high", "height_cm": 277.975},
            {"id": "floor", "binding": "virtual", "space": "low", "height_cm": 0},
            {"id": "auto", "binding": "virtual", "space": "low"},
        ],
    }


def test_per_space_and_representation_can_save_the_actual_top():
    config = _plan()
    assert validate_marker_height_representations(config) is config
    validate_marker_height_changes(config, None)

    for row in (0, 1):
        edited = copy.deepcopy(config)
        edited["markers"][row]["height_cm"] += 0.001
        with pytest.raises(vol.Invalid, match="space's limit") as exc:
            validate_marker_height_changes(edited, config)
        assert exc.value.path == ["markers", row, "height_cm"]


def test_legacy_marker_only_strip_never_grandfathers_new_led_node_heights():
    previous = _plan()
    edited = copy.deepcopy(previous)
    edited["spaces"][1]["led_strips"][0].update({"id": "new-trace", "heights_cm": [278.50, None]})
    with pytest.raises(vol.Invalid, match="LED node height") as exc:
        validate_marker_height_changes(edited, previous)
    assert exc.value.path == ["spaces", 1, "led_strips", 0, "heights_cm", 0]
    edited["spaces"][1]["led_strips"][0]["heights_cm"] = [277, None]
    validate_marker_height_changes(edited, previous)


def test_disabling_the_led_validates_its_restored_icon():
    config = _plan()
    edited = copy.deepcopy(config)
    edited["spaces"][1]["led_strips"][0]["active"] = False
    with pytest.raises(vol.Invalid, match="space's limit") as exc:
        validate_marker_height_changes(edited, config)
    assert exc.value.path == ["markers", 1, "height_cm"]


def test_legacy_low_wall_remains_readable_but_new_writes_are_bounded():
    config = _plan()
    config["markers"][2]["height_cm"] = 120
    assert validate_marker_height_representations(config) is config
    validate_marker_height_changes(config, copy.deepcopy(config))
    with pytest.raises(vol.Invalid, match="space's limit"):
        validate_marker_height_changes(config, None)
    edited = copy.deepcopy(config)
    edited["markers"][2]["height_cm"] = 93.52
    validate_marker_height_changes(edited, config)


def test_shorter_cut_or_room_migration_preserves_existing_height_but_not_new_edits():
    config = _plan()
    lowered = copy.deepcopy(config)
    lowered["spaces"][1]["settings"]["wall_section_height_cm"] = 140
    assert validate_marker_height_representations(lowered) == lowered
    validate_marker_height_changes(lowered, config)
    assert lowered["markers"] == config["markers"]
    migrated = copy.deepcopy(config)
    migrated["spaces"][0]["rooms"] = migrated["spaces"][1].pop("rooms")
    validate_marker_height_changes(migrated, config)
    changed = copy.deepcopy(migrated)
    changed["markers"][0]["height_cm"] = 100
    with pytest.raises(vol.Invalid, match="space's limit"):
        validate_marker_height_changes(changed, migrated)


@pytest.mark.parametrize("height", [True, float("nan"), float("inf"), -0.01, 600.01, "275"])
def test_marker_height_scalar_rejects_nonphysical_input(height):
    with pytest.raises(vol.Invalid):
        marker_height_number(height)
