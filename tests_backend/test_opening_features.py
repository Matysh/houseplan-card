"""Versioned opening extensions and their writer, layout and orientation contracts."""
from __future__ import annotations

import copy
import json
from pathlib import Path

import pytest
import voluptuous as vol

from custom_components.houseplan.opening_features import (
    OpeningFeaturesWriterRequired,
    clear_opening_bindings,
    guard_opening_features_write,
    reparameterize_opening_features,
    valid_window_section_layout,
    validate_opening_features,
)
from custom_components.houseplan.validation import CONFIG_SCHEMA, ordinary_write_scope, validate_scoped_candidate

VECTORS = json.loads((Path(__file__).resolve().parents[1] / "test/fixtures/window-sections-1669.json").read_text())


def window(count=2):
    return {"id": "window", "type": "window", "x": 0.5, "y": 0, "angle": 0, "length": 0.2,
            "opening_features": {"version": 1, "side": "negative", "leaves": [
                {"id": f"leaf-{i}", "hinge": "end" if i % 2 else "start", "manual": "closed",
                 "contact": f"binary_sensor.leaf_{i}",
                 "shade": {"enabled": True, "manual": "open", "contact": f"cover.shade_{i}"}}
                for i in range(count)]}}


def mixed_window():
    item = window(3)
    item["length"] = 140 / 1200
    features = item["opening_features"]
    features["version"] = 2
    features["leaves"][0].update(door=True, opaque=True, width_cm=60)
    features["leaves"][1].update(hinge="fixed", width_cm=40)
    return item


def config(opening=None):
    return {"spaces": [{"id": "floor", "openings": [opening or window()]}], "settings": {}}


def test_old_writer_cannot_smuggle_json_boolean_number_equivalence():
    previous = config()
    candidate = copy.deepcopy(previous)
    candidate["spaces"][0]["openings"][0]["opening_features"]["leaves"][0]["shade"]["enabled"] = 1
    with pytest.raises(OpeningFeaturesWriterRequired):
        guard_opening_features_write(candidate, previous)
    for value in [None, {}, "spaces", 1]:
        with pytest.raises(OpeningFeaturesWriterRequired):
            guard_opening_features_write({"spaces": value}, previous)
    guard_opening_features_write({"spaces": {}}, {"spaces": []})


def test_absent_active_slide_direction_defaults_to_end_and_transfers_on_half_turn():
    opening = {"id": "door", "type": "door", "angle": 89,
               "opening_features": {"version": 1, "mechanism": "slide"}}
    transformed = reparameterize_opening_features(opening, 91)
    assert transformed["opening_features"]["slide_direction"] == "start"
    assert "slide_direction" not in opening["opening_features"]


def test_upward_direction_round_trips_only_for_sliding_gates():
    gate = {"id": "gate", "type": "gate", "angle": 89, "opening_features": {
        "version": 1, "mechanism": "slide", "slide_direction": "up", "manual": "closed",
    }}
    assert validate_opening_features(copy.deepcopy(gate)) == gate
    assert reparameterize_opening_features(gate, 91)["opening_features"] == gate["opening_features"]
    with pytest.raises(vol.Invalid, match="requires a sliding gate"):
        validate_opening_features({**gate, "type": "door"})
    with pytest.raises(vol.Invalid, match="requires a sliding gate"):
        validate_opening_features({**gate, "opening_features": {**gate["opening_features"], "mechanism": "swing"}})


@pytest.mark.parametrize("count", [1, 2, 3, 4])
def test_v1_window_is_lossless(count):
    original = window(count)
    assert validate_opening_features(copy.deepcopy(original)) == original


@pytest.mark.parametrize("field,value", [("contact", None), ("invert", False), ("flip_h", False), ("flip_v", False)])
def test_mixed_window_rejected(field, value):
    with pytest.raises(vol.Invalid):
        validate_opening_features({**window(), field: value})


@pytest.mark.parametrize("version", [None, True, "1", 0, 2.0, 3])
def test_future_and_coerced_versions_rejected(version):
    item = window()
    item["opening_features"]["version"] = version
    with pytest.raises(vol.Invalid):
        validate_opening_features(item)


@pytest.mark.parametrize("change", ["add", "remove", "move", "type", "mixed", "delete-space", "strip", "leaf"])
@pytest.mark.parametrize("writer", [None, 0, True, "1", 3])
def test_old_writer_rejects_every_extended_parent_mutation_before_repair(change, writer):
    previous = config()
    candidate = copy.deepcopy(previous)
    opening = candidate["spaces"][0]["openings"][0]
    if change == "add":
        previous = {"spaces": [], "settings": {}}
    elif change == "remove":
        candidate["spaces"][0]["openings"] = []
    elif change == "move":
        opening["x"] = 0.6
    elif change == "type":
        opening["type"] = "door"
    elif change == "mixed":
        opening["contact"] = None
    elif change == "delete-space":
        candidate["spaces"] = []
    elif change == "strip":
        opening.pop("opening_features")
    else:
        opening["opening_features"]["leaves"][0]["manual"] = "open"
    before = copy.deepcopy(candidate)
    with pytest.raises(OpeningFeaturesWriterRequired):
        guard_opening_features_write(candidate, previous, writer)
    assert candidate == before
    # v1 permits explicit edits/deletion, but never substitutes schema validation.
    guard_opening_features_write(candidate, previous, 1)


def test_unrelated_old_writer_roundtrip_and_key_order_are_allowed():
    previous = config()
    candidate = copy.deepcopy(previous)
    candidate["settings"]["north_deg"] = 90
    opening = candidate["spaces"][0]["openings"][0]
    candidate["spaces"][0]["openings"][0] = dict(reversed(list(opening.items())))
    guard_opening_features_write(candidate, previous)


def test_half_turn_moves_whole_leaf_and_retained_disabled_shade_once():
    original = window(3)
    original["opening_features"]["leaves"][1]["hinge"] = "top"
    original["opening_features"]["leaves"][2]["shade"]["enabled"] = False
    transformed = reparameterize_opening_features(original, 91)
    assert transformed["angle"] == -89
    assert transformed["opening_features"]["side"] == "positive"
    assert [(leaf["id"], leaf["hinge"]) for leaf in transformed["opening_features"]["leaves"]] == [
        ("leaf-2", "end"), ("leaf-1", "top"), ("leaf-0", "end")]
    assert transformed["opening_features"]["leaves"][0]["shade"] == {
        "enabled": False, "manual": "open", "contact": "cover.shade_2"}
    assert reparameterize_opening_features(transformed, -89) == transformed
    assert reparameterize_opening_features(transformed, -91)["opening_features"] == original["opening_features"]


def test_copy_preserves_ids_manual_settings_and_removes_all_contacts():
    original = window()
    original["opening_features"]["leaves"][0]["shade"]["enabled"] = False
    before = copy.deepcopy(original)
    copied = clear_opening_bindings(original)
    for leaf in copied["opening_features"]["leaves"]:
        assert "contact" not in leaf and "contact" not in leaf["shade"]
        assert leaf["manual"] == "closed"
    assert copied["opening_features"]["leaves"][0]["shade"]["enabled"] is False
    assert original == before


def test_swing_position_validation_keeps_absence_and_cleans_previous_type_changes():
    original = {"id": "door", "type": "door"}
    assert "swing_position" not in validate_opening_features(original)
    for position in ("negative", "positive", "center", "auto"):
        door = {**original, "swing_position": position}
        assert validate_opening_features(door) == door
        changed = {**door, "type": "window"}
        assert validate_opening_features(changed) == {**original, "type": "window"}
        assert changed["swing_position"] == position
    for invalid in (None, True, [], "outside"):
        with pytest.raises(vol.Invalid):
            validate_opening_features({**original, "swing_position": invalid})


@pytest.mark.parametrize("entry", VECTORS, ids=lambda entry: entry["name"])
def test_1669_shared_physical_layout_vectors(entry):
    assert valid_window_section_layout(entry["leaves"], entry["totalCm"]) is entry["valid"]


@pytest.mark.parametrize("fields", [
    {"hinge": "fixed"},
    {"hinge": "top"},
    {"door": False},
    {"door": 1},
    {"opaque": False},
    {"opaque": 1},
    {"width_cm": True},
    {"width_cm": "60"},
    {"width_cm": float("inf")},
    {"width_cm": float("nan")},
    {"width_cm": 60.01},
    {"width_cm": 0},
    {"future": "no"},
])
def test_1669_rejects_malformed_door_section(fields):
    opening = mixed_window()
    opening["opening_features"]["leaves"][0].update(fields)
    with pytest.raises(vol.Invalid):
        validate_opening_features(opening)


def test_1669_section_fields_are_versioned_and_opaque_requires_a_door():
    original = mixed_window()
    assert validate_opening_features(copy.deepcopy(original)) == original
    normal_opaque = copy.deepcopy(original)
    normal_opaque["opening_features"]["leaves"][1]["opaque"] = True
    old_contract = copy.deepcopy(original)
    old_contract["opening_features"]["version"] = 1
    for candidate in (normal_opaque, old_contract, {
        "type": "door", "opening_features": {"version": 2, "mechanism": "slide"},
    }):
        with pytest.raises(vol.Invalid):
            validate_opening_features(candidate)


@pytest.mark.parametrize("change", ["new", "strip", "reorder", "delete-space", "move", "scale", "swap-floor"])
@pytest.mark.parametrize("writer", [None, 1, True, "2", 2.0, 3])
def test_1669_v1_cannot_change_v2_or_its_physical_scale(change, writer):
    previous = config(mixed_window())
    candidate = copy.deepcopy(previous)
    opening = candidate["spaces"][0]["openings"][0]
    if change == "new":
        previous = {"spaces": [], "settings": {}}
    elif change == "strip":
        opening.pop("opening_features")
    elif change == "reorder":
        opening["opening_features"]["leaves"].reverse()
    elif change == "delete-space":
        candidate["spaces"] = []
    elif change == "move":
        opening["x"] = 0.6
    elif change == "scale":
        candidate["spaces"][0]["cell_cm"] = 4
    else:
        candidate["spaces"][0]["id"] = "elsewhere"
    with pytest.raises(OpeningFeaturesWriterRequired):
        guard_opening_features_write(candidate, previous, writer)
    guard_opening_features_write(candidate, previous, 2)


def test_1669_v1_can_still_write_v1_with_unchanged_v2():
    previous = config(mixed_window())
    previous["spaces"][0]["openings"].append({**window(), "id": "second"})
    candidate = copy.deepcopy(previous)
    # An explicit baseline scale and the default have the same physical meaning.
    candidate["spaces"][0]["cell_cm"] = 5.0
    candidate["spaces"][0]["openings"][1]["opening_features"]["leaves"][0]["manual"] = "open"
    guard_opening_features_write(candidate, previous, 1)


def test_1669_exact_manual_span_roundtrips_at_largest_supported_cell_scale():
    opening = mixed_window()
    opening["opening_features"]["leaves"][2]["width_cm"] = 245.7
    opening["length"] = 345.7 / 240000
    previous = CONFIG_SCHEMA({"spaces": [
        {"id": "floor", "title": "Floor", "cell_cm": 1000, "rooms": [], "openings": [opening], "view_box": [0, 0, 1, 1]},
    ]})
    assert previous["spaces"][0]["openings"][0]["length"] == opening["length"]
    assert CONFIG_SCHEMA(previous) == previous
    for scale, span in [(999.9, opening["length"]), (1000, opening["length"] - 0.00000001)]:
        candidate = copy.deepcopy(previous)
        candidate["spaces"][0]["cell_cm"] = scale
        candidate["spaces"][0]["openings"][0]["length"] = span
        with pytest.raises(vol.Invalid, match="sections do not fit"):
            CONFIG_SCHEMA(candidate)
        scope = ordinary_write_scope(candidate, previous)
        assert not scope.full
        with pytest.raises(vol.Invalid, match="sections do not fit"):
            validate_scoped_candidate(candidate, previous, scope)


def test_1669_half_turn_and_copy_preserve_section_identity_and_width():
    original = mixed_window()
    flipped = reparameterize_opening_features(original, 91)
    assert flipped["opening_features"]["side"] == "positive"
    leaves = flipped["opening_features"]["leaves"]
    assert [(leaf["id"], leaf["hinge"], leaf.get("width_cm")) for leaf in leaves] == [
        ("leaf-2", "end", None), ("leaf-1", "fixed", 40), ("leaf-0", "end", 60),
    ]
    assert leaves[2]["opaque"] is True and leaves[2]["shade"]["contact"] == "cover.shade_0"
    assert reparameterize_opening_features(flipped, -91)["opening_features"] == original["opening_features"]
    detached = clear_opening_bindings(flipped)
    assert detached["opening_features"]["version"] == 2
    for source, leaf in zip(leaves, detached["opening_features"]["leaves"], strict=True):
        assert leaf == {**{k: v for k, v in source.items() if k != "contact"},
                        "shade": {"enabled": True, "manual": "open"}}
