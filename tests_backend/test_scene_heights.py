"""Shared plan height validation, compatibility writes and plan-only export."""
from __future__ import annotations

from copy import deepcopy

import pytest
import voluptuous as vol

from custom_components.houseplan.core.graph_write import normalize_graph_config
from custom_components.houseplan.core.import_export import _project_plan_only_space
from custom_components.houseplan.core.plan_graph import project_graph_space
from custom_components.houseplan.core.validation import (
    CONFIG_SCHEMA,
    SPACE_SCHEMA,
    prepare_ordinary_summary_candidate,
)


def _config() -> dict:
    return {"spaces": [{
        "id": "ground",
        "title": "Ground floor",
        "view_box": [0, 0, 1, 1],
        "rooms": [{"id": "r1", "name": "Room", "poly": [[0, 0], [1, 0], [1, 1], [0, 1]]}],
        "settings": {
            "wall_section_height_cm": 90,
            "door_height_default_cm": 150,
            "window_sill_default_cm": 0,
            "window_height_default_cm": 100.5,
        },
        "openings": [{"id": "o1", "type": "window", "x": 0.5, "y": 0.0, "angle": 0,
                      "length": 0.2, "height_cm": 120, "sill_height_cm": 0, "contact": "binary_sensor.test"}],
        "decor": [{"kind": "furniture", "id": "desk", "symbol": "desk", "x": 0.1, "y": 0.1,
                   "w": 0.1, "h": 0.1, "height_cm": 80, "elevation_cm": 30}],
    }], "markers": []}


def _ordinary(doc: dict, previous: dict, writer=None) -> dict:
    return prepare_ordinary_summary_candidate(
        doc, previous, set(), CONFIG_SCHEMA, scene_heights_writer=writer,
    )


def test_plan_only_projects_physical_dimensions_but_not_device_binding():
    space = _config()["spaces"][0]
    space["settings"]["room_label_height_cm"] = 65.5
    original = SPACE_SCHEMA(space)
    projected = _project_plan_only_space(original)
    assert all(projected["settings"][field] == original["settings"][field] for field in (
        "wall_section_height_cm", "door_height_default_cm",
        "window_sill_default_cm", "window_height_default_cm", "room_label_height_cm",
    ))
    assert projected["openings"][0]["sill_height_cm"] == 0
    assert projected["openings"][0]["height_cm"] == 120
    assert "contact" not in projected["openings"][0]
    assert projected["decor"][0]["height_cm"] == 80
    assert projected["decor"][0]["elevation_cm"] == 30
    assert _project_plan_only_space(SPACE_SCHEMA(projected)) == projected


@pytest.mark.parametrize("height", [0, 30, 600, 65.5])
def test_room_label_height_accepts_physical_centimetres(height):
    space = _config()["spaces"][0]
    space["settings"]["room_label_height_cm"] = height
    assert SPACE_SCHEMA(space)["settings"]["room_label_height_cm"] == height


@pytest.mark.parametrize("height", [-0.01, 600.01, True, "30", float("nan"), float("inf")])
def test_room_label_height_rejects_invalid_values(height):
    space = _config()["spaces"][0]
    space["settings"]["room_label_height_cm"] = height
    with pytest.raises(vol.Invalid, match="room_label_height_cm"):
        SPACE_SCHEMA(space)


@pytest.mark.parametrize("mode", ["facade", "nearest"])
def test_issue1777_lower_walls_mode_saves_and_survives_plan_only_export(mode):
    space = _config()["spaces"][0]
    space["settings"]["lower_walls_3d"] = mode
    checked = SPACE_SCHEMA(space)
    assert checked["settings"]["lower_walls_3d"] == mode
    assert _project_plan_only_space(checked)["settings"]["lower_walls_3d"] == mode
    del space["settings"]["lower_walls_3d"]
    assert "lower_walls_3d" not in SPACE_SCHEMA(space)["settings"]


@pytest.mark.parametrize("mode", ["off", "hide", "", None, True, 1])
def test_issue1777_lower_walls_mode_rejects_unknown_values(mode):
    space = _config()["spaces"][0]
    space["settings"]["lower_walls_3d"] = mode
    with pytest.raises(vol.Invalid, match="lower_walls_3d"):
        SPACE_SCHEMA(space)


@pytest.mark.parametrize("writer", [None, False, True, "1", 99])
def test_previous_writer_keeps_known_dimensions_by_record_id(writer):
    original = _config()
    doc = deepcopy(original)
    space = doc["spaces"][0]
    space["settings"].clear()
    window, desk = space["openings"][0], space["decor"][0]
    window.pop("height_cm")
    window.pop("sill_height_cm")
    window["length"] = 0.3
    desk.pop("height_cm")
    desk.pop("elevation_cm")
    desk["x"] = 0.2
    checked = _ordinary(doc, original, writer)["spaces"][0]
    assert all(checked["settings"][field] == original["spaces"][0]["settings"][field] for field in (
        "wall_section_height_cm", "door_height_default_cm",
        "window_sill_default_cm", "window_height_default_cm",
    ))
    assert checked["openings"][0]["height_cm"] == 120
    assert checked["openings"][0]["sill_height_cm"] == 0
    assert checked["openings"][0]["length"] == 0.3
    assert checked["decor"][0]["height_cm"] == 80
    assert checked["decor"][0]["elevation_cm"] == 30
    assert checked["decor"][0]["x"] == 0.2


def test_current_writer_can_restore_defaults_and_does_not_revive_deleted_height():
    original = _config()
    doc = deepcopy(original)
    space = doc["spaces"][0]
    space["settings"].pop("wall_section_height_cm")
    window, desk = space["openings"][0], space["decor"][0]
    window.pop("height_cm")
    window.pop("sill_height_cm")
    desk.pop("height_cm")
    desk.pop("elevation_cm")
    checked = _ordinary(doc, original, 1)["spaces"][0]
    assert "wall_section_height_cm" not in checked["settings"]
    assert not checked["openings"][0].keys() & {"height_cm", "sill_height_cm"}
    assert not checked["decor"][0].keys() & {"height_cm", "elevation_cm"}


@pytest.mark.parametrize("writer", [1, 2, 3])
def test_opening_defaults_reset_requires_a_writer_that_knows_them(writer):
    original = _config()
    doc = deepcopy(original)
    space = doc["spaces"][0]
    space["settings"].clear()
    space["openings"][0].pop("height_cm")
    checked = _ordinary(doc, original, writer)["spaces"][0]
    assert "wall_section_height_cm" not in checked["settings"]
    assert "height_cm" not in checked["openings"][0]
    for key in ("door_height_default_cm", "window_sill_default_cm", "window_height_default_cm"):
        if writer == 1:
            assert checked["settings"][key] == original["spaces"][0]["settings"][key]
        else:
            assert key not in checked["settings"]


@pytest.mark.parametrize("kind, keys", [
    ("window", {"height_cm", "sill_height_cm"}),
    ("door", {"height_cm"}),
    ("gate", set()),
    ("passage", set()),
])
@pytest.mark.parametrize("writer", [None, 1, 2])
def test_opening_dimensions_follow_result_type_even_when_old_client_preserves_extensions(kind, keys, writer):
    original = _config()
    doc = deepcopy(original)
    opening = doc["spaces"][0]["openings"][0]
    opening["type"] = kind
    opening.pop("contact")
    if kind != "window":
        opening["sill_height_cm"] = "inapplicable"
    if kind in {"gate", "passage"}:
        opening["height_cm"] = "inapplicable"
    checked = _ordinary(doc, original, writer)["spaces"][0]["openings"][0]
    assert checked.keys() & {"height_cm", "sill_height_cm"} == keys


@pytest.mark.parametrize("writer", [1, 2])
def test_older_height_writers_can_set_a_door_height_after_changing_the_opening_type(writer):
    original = _config()
    original["spaces"][0]["openings"][0].update(type="gate", height_cm=160)
    doc = deepcopy(original)
    doc["spaces"][0]["openings"][0].update(type="door", height_cm=145)
    checked = _ordinary(doc, original, writer)["spaces"][0]["openings"][0]
    assert checked["height_cm"] == 145


def test_individual_wall_height_persists_in_graph_and_plan_only_export():
    config = _config()
    space = config["spaces"][0]
    space["wall_segments"] = [{"id": "north", "a": [0, 0], "b": [1, 0], "cm": 20, "height_cm": 175}]
    space["partitions"] = [{"id": "middle", "a": [.25, .6], "b": [.75, .6], "cm": 12, "height_cm": 65}]
    space["openings"] = []
    normalized = CONFIG_SCHEMA(normalize_graph_config(config))
    saved = normalized["spaces"][0]
    assert saved["wall_segments"][0]["height_cm"] == 175
    assert saved["partitions"][0]["height_cm"] == 65
    exported = _project_plan_only_space(saved)
    assert SPACE_SCHEMA(exported)["plan_graph"] == exported["plan_graph"]
    assert any(edge.get("props") == {"height_cm": 175} for edge in exported["plan_graph"]["edges"])
    edited_graph = deepcopy(saved["plan_graph"])
    partition = next(edge for edge in edited_graph["edges"] if edge["kind"] == "partition")
    partition.pop("props")
    reset = project_graph_space(saved, edited_graph)["space"]
    assert "height_cm" not in SPACE_SCHEMA(reset)["partitions"][0]
    assert SPACE_SCHEMA(reset)["settings"]["wall_section_height_cm"] == 90


@pytest.mark.parametrize("kind", ["gate", "passage"])
def test_fixed_opening_height_saves_exports_and_resets_independently_of_the_wall_cut(kind):
    original = _config()
    opening = original["spaces"][0]["openings"][0]
    opening.update(type=kind, height_cm=160)
    checked = SPACE_SCHEMA(original["spaces"][0])
    assert checked["openings"][0]["height_cm"] == 160
    assert "sill_height_cm" not in checked["openings"][0]
    assert _project_plan_only_space(checked)["openings"][0]["height_cm"] == 160

    doc = deepcopy(original)
    doc["spaces"][0]["settings"]["wall_section_height_cm"] = 220
    del doc["spaces"][0]["openings"][0]["height_cm"]
    for writer in (None, 1, 2, 99):
        older_result = _ordinary(deepcopy(doc), original, writer)["spaces"][0]
        assert older_result["settings"]["wall_section_height_cm"] == 220
        assert older_result["openings"][0]["height_cm"] == 160
    assert "height_cm" not in _ordinary(doc, original, 3)["spaces"][0]["openings"][0]


@pytest.mark.parametrize("bad_value", [True, "140", None, float("nan"), float("inf"), 10**1000, -1, 10001],
                         ids=["bool", "str", "null", "nan", "inf", "huge", "negative", "out_of_range"])
@pytest.mark.parametrize("record, field", [
    ("settings", "wall_section_height_cm"),
    ("settings", "door_height_default_cm"),
    ("settings", "window_sill_default_cm"),
    ("settings", "window_height_default_cm"),
    ("openings", "height_cm"),
    ("openings", "sill_height_cm"),
    ("decor", "height_cm"),
    ("decor", "elevation_cm"),
])
def test_applicable_height_fields_reject_non_numbers_and_out_of_range(record, field, bad_value):
    space = _config()["spaces"][0]
    target = space[record][0] if isinstance(space[record], list) else space[record]
    target[field] = bad_value
    with pytest.raises(vol.Invalid):
        SPACE_SCHEMA(space)


@pytest.mark.parametrize("field", ["height_cm", "elevation_cm"])
@pytest.mark.parametrize("bad_value", [True, "25", None, float("inf"), 10**1000, -1, 10001],
                         ids=["bool", "str", "null", "inf", "huge", "negative", "out_of_range"])
def test_model_decor_uses_same_strict_physical_bounds(field, bad_value):
    space = _config()["spaces"][0]
    model = space["decor"][0]
    model.pop("symbol")
    model.update(kind="model3d", asset_id="a" * 64, name="Fixture")
    assert SPACE_SCHEMA(space)["decor"][0]["kind"] == "model3d"
    model[field] = bad_value
    with pytest.raises(vol.Invalid):
        SPACE_SCHEMA(space)
