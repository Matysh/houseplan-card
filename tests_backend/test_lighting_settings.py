"""Per-space lighting preserves the exact pre-migration plan and archived defaults."""
from copy import deepcopy

import pytest
import voluptuous as vol

from custom_components.houseplan.core.lighting_settings import (
    constant_light,
    materialize_plan_lighting,
    materialize_space_lighting,
    prepare_lighting_write,
)


def test_migration_of_effective_values_preserves_false_zero_and_independent_palettes():
    original = {
        "settings": {
            "bg_mode": "static", "bg_color": "#112233", "moon": True,
            "sun_rays": True, "north_deg": 0, "glow_radius_cm": 50,
            "fill_colors": {"light_none": {"c": "#223344", "a": 0}, "temp_ok": {"c": "#ffffff", "a": 1}},
        },
        "spaces": [
            {"id": "ground", "settings": {"sun_rays": False, "moon": False, "constant_light_3d": "twilight",
                                           "background_images": {"mode": "phases", "night": "a" * 64}}},
            {"id": "upstairs", "settings": {"bg_color": "#334455", "north_deg": 145}},
        ],
        "markers": [{"id": "unchanged"}],
    }
    initial = deepcopy(original)
    cfg = materialize_plan_lighting(original)
    first, second = [space["settings"] for space in cfg["spaces"]]
    assert first["north_deg"] == 0 and first["moon"] is False and first["sun_rays"] is False
    assert first["bg_mode"] == "static" and first["bg_color"] == "#112233"
    assert first["background_images"] == initial["spaces"][0]["settings"]["background_images"]
    assert first["time_lighting_3d"] is True and first["constant_light_3d"] == "twilight"
    assert first["glow_radius_cm"] == 50 and first["fill_colors"]["light_none"]["a"] == 0
    assert second["north_deg"] == 145 and second["bg_color"] == "#334455" and second["moon"] is True
    assert cfg["settings"] == {"fill_colors": {"temp_ok": {"c": "#ffffff", "a": 1}}}
    assert cfg["markers"] is original["markers"]
    assert original == initial
    assert materialize_plan_lighting(cfg) is cfg


def test_missing_archive_values_differ_from_defaults_for_new_space():
    archived = materialize_space_lighting({"id": "archived"})["settings"]
    fresh = materialize_space_lighting({"id": "new"}, new=True)["settings"]
    assert archived["bg_mode"] == "static" and archived["moon"] is False
    assert fresh["bg_mode"] == "daynight" and fresh["moon"] is True
    for settings in (archived, fresh):
        assert settings["plan_lighting_version"] == 1
        assert settings["sun_rays"] is False and settings["sun_ray_origin"] == "inner"
        assert "north_deg" not in settings and "bg_color" not in settings
        assert settings["glow_radius_cm"] == 300 and settings["constant_light_3d"] == "day"


def test_first_floor_written_by_an_older_client_is_immediately_editable():
    preferences = {"bg_mode": "static", "bg_color": "#112233", "north_deg": 0, "moon": False,
                   "fill_colors": {"glow_light": {"c": "#ffeeaa", "a": .6},
                                   "temp_ok": {"c": "#224455", "a": .4}}}
    empty = {"settings": preferences, "spaces": []}
    first = {**empty, "spaces": [{"id": "floor", "title": "First floor", "settings": {"sun_rays": True}}]}
    assert prepare_lighting_write(empty, None, None) is empty
    saved = prepare_lighting_write(first, empty, None)
    surface = saved["spaces"][0]["settings"]
    assert surface["plan_lighting_version"] == 1
    assert (surface["bg_mode"], surface["bg_color"], surface["north_deg"]) == ("static", "#112233", 0)
    assert surface["moon"] is False and surface["sun_rays"] is True
    assert surface["fill_colors"]["glow_light"] == preferences["fill_colors"]["glow_light"]
    assert saved["settings"] == {"fill_colors": {"temp_ok": {"c": "#224455", "a": .4}}}
    modern = {**saved, "spaces": [{**saved["spaces"][0], "title": "Renamed",
                                  "settings": {**surface, "constant_light_3d": "twilight"}}]}
    assert prepare_lighting_write(modern, saved, 1) == modern
    assert first["settings"] == preferences and "plan_lighting_version" not in first["spaces"][0]["settings"]


def test_legacy_update_never_restores_cleared_override_and_modern_save_does_not_inherit():
    previous = {"spaces": [{"id": "floor", "settings": {"plan_lighting_version": 1, "bg_mode": "daynight"}}]}
    stale = {"spaces": [{"id": "floor", "title": "New title"}],
             "settings": {"bg_mode": "static", "sun_ray_origin": "inner", "show_room_tooltip": False}}
    got = prepare_lighting_write(stale, previous, None)
    assert got["spaces"][0]["title"] == "New title"
    assert got["spaces"][0]["settings"] == previous["spaces"][0]["settings"]
    assert got["settings"] == {"show_room_tooltip": False}
    with pytest.raises(vol.Invalid, match="Reload House Plan"):
        prepare_lighting_write({**stale, "settings": {"north_deg": 180}}, previous, None)
    with pytest.raises(vol.Invalid, match="Reload House Plan"):
        prepare_lighting_write({"spaces": [{"id": "floor", "settings": {"north_deg": 180}}]}, previous, None)
    modern = prepare_lighting_write(
        {"settings": {"north_deg": 180}, "spaces": previous["spaces"]}, previous, 1
    )
    assert "north_deg" not in modern["spaces"][0]["settings"]
    assert "north_deg" not in modern["settings"]


@pytest.mark.parametrize("value", [None, "dusk", 123, True, {}])
def test_unknown_constant_preset_falls_back_to_day(value):
    assert constant_light(value) == "day"


def test_future_setting_version_refuses_migration():
    with pytest.raises(vol.Invalid, match="unsupported"):
        materialize_space_lighting({"settings": {"plan_lighting_version": 2}})


@pytest.mark.parametrize("key, value", [
    ("bg_mode", "daynight"), ("bg_color", "#123456"), ("north_deg", 0), ("sun_rays", False),
    ("background_images", {"mode": "single", "image": "a" * 64}),
])
def test_legacy_clear_inside_a_settings_object_is_not_a_success(key, value):
    current = materialize_plan_lighting({"spaces": [{"id": "floor", "settings": {key: value}}]})
    candidate = deepcopy(current)
    del candidate["spaces"][0]["settings"][key]
    with pytest.raises(vol.Invalid, match="Reload House Plan"):
        prepare_lighting_write(candidate, current, None)
    assert current["spaces"][0]["settings"][key] == value


def test_legacy_normalization_of_disabled_background_does_not_block_an_unrelated_edit():
    current = materialize_plan_lighting({"spaces": [{"id": "floor", "settings": {
        "background_images": {"mode": "off"}}}]})
    candidate = deepcopy(current)
    candidate["spaces"][0]["title"] = "New name"
    del candidate["spaces"][0]["settings"]["background_images"]
    clean = prepare_lighting_write(candidate, current, None)
    assert clean["spaces"][0]["title"] == "New name"
    assert clean["spaces"][0]["settings"] == current["spaces"][0]["settings"]


def test_modern_edit_cannot_reintroduce_an_unmarked_saved_floor():
    current = materialize_plan_lighting({"spaces": [{"id": "floor"}]})
    candidate = deepcopy(current)
    del candidate["spaces"][0]["settings"]["plan_lighting_version"]
    with pytest.raises(vol.Invalid, match="Reload House Plan"):
        prepare_lighting_write(candidate, current, 1)
