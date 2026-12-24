"""#1015: lossless versioned decoders, including deliberately retained forms."""
import json
from copy import deepcopy
from pathlib import Path

import pytest
from pure_imports import load_pure

from custom_components.houseplan.core import plan_format

ROOT = Path(__file__).resolve().parents[1]
m = load_pure("custom_components.houseplan.config_migrations",
              ROOT / "custom_components/houseplan/config_migrations.py")
INGRESS_V1 = json.loads((ROOT / "test/fixtures/config-lifecycle/ingress-v1.json").read_text())


@pytest.mark.parametrize("fixture", INGRESS_V1, ids=lambda fixture: fixture["label"])
def test_1861_common_client_server_scalar_rules_and_exact_noop(fixture):
    source = deepcopy(fixture["source"])
    layout = {"bot": {"s": "a", "x": 0, "y": 0.25}}
    pair = m.migrate_pair(source, layout, passport={"version": 1})
    assert pair.config == fixture.get("expected", source)
    assert pair.layout is layout
    assert source == fixture["source"]
    if fixture.get("no_change"):
        assert pair.config is source
        assert m.canonical_config(source) is source
        assert plan_format.has_historical_fields(source), "retained aliases still demand strict ordinary-write validation"
    else:
        assert m.canonical_config(source) == fixture["expected"]
        assert pair.steps
    repeated = m.migrate_pair(pair.config, pair.layout, passport={"version": 1})
    assert repeated.config is pair.config
    assert repeated.layout is pair.layout
    assert repeated.steps == ()


def old_config():
    return {
        "spaces": [{"id": "floor", "view_box": [0, 0, 1, 1], "rooms": [],
                    "plan_scale": 2, "plan_scale_x": 3,
                    "settings": {"fill_mode": "glow", "glow_enabled": False},
                    "decor": [{"id": "line", "kind": "line", "x1": 0, "y1": 0,
                               "x2": 0.1, "y2": 0.1, "width": 2},
                              {"id": "text", "kind": "text", "x": 0.2, "y": 0.3,
                               "text": "Room", "size": "s", "scale": 1.5}]}],
        "markers": [{"id": "lamp", "display": "ripple", "tap_action": "toggle",
                     "vacuum": {"trail": False, "future": [1, 2]}}],
        "settings": {"future": {"keep": True}}, "future": ["opaque"],
    }


def test_v1_chain_preserves_effective_geometry_style_action_and_unknown_data():
    source = old_config()
    before = deepcopy(source)
    pair = m.migrate_pair(source, {"lamp": {"s": "floor", "x": 0.2, "y": 0.4}})
    space = pair.config["spaces"][0]
    assert (space["plan_scale_x"], space["plan_scale_y"]) == (3, 2)
    assert "plan_scale" not in space
    assert space["settings"] == {"fill_mode": "none", "glow_enabled": False}
    assert space["decor"][0]["width_cm"] / 5 * (1000 / 240) == pytest.approx(2)
    assert space["decor"][1]["size_cm"] / 5 * (1000 / 240) == pytest.approx(30)
    assert "scale" not in space["decor"][1] and "size" not in space["decor"][1]
    marker = pair.config["markers"][0]
    assert marker["display"] == "icon_ripple" and marker["tap_action"] == "toggle"
    assert marker["vacuum"] == {"trail_mode": "never", "future": [1, 2]}
    assert pair.config["future"] == source["future"]
    assert pair.config["settings"] == source["settings"]
    assert source == before
    again = m.migrate_pair(pair.config, pair.layout, passport={"version": 1})
    assert again.config == pair.config and again.layout == pair.layout and again.steps == ()


@pytest.mark.parametrize("trail,mode,expected", [(False, None, "never"),
    (True, None, "cleaning"), (None, None, "cleaning"), (False, "always", "always")])
def test_vacuum_explicit_current_mode_wins(trail, mode, expected):
    config = {"spaces": [], "markers": [{"id": "v", "vacuum": {"trail": trail}}]}
    if mode:
        config["markers"][0]["vacuum"]["trail_mode"] = mode
    assert m.migrate_pair(config, {}).config["markers"][0]["vacuum"] == {"trail_mode": expected}


def test_square_precedes_physical_units_and_supports_the_old_half_written_intent():
    config = old_config()
    space = config["spaces"][0]
    space["aspect"] = 0.5
    space["cell_cm"] = 5
    source_layout = {"lamp": {"s": "floor", "x": 0.2, "y": 0.4}}
    pair = m.migrate_pair(config, source_layout)
    assert pair.steps[0] == "square-canvas"
    assert pair.layout["lamp"] == {"s": "floor", "x": 0.35, "y": 0.4}
    assert pair.config["spaces"][0]["cell_cm"] == 10
    assert pair.config["spaces"][0]["decor"][0]["width_cm"] == pytest.approx(4.8)
    half_config = deepcopy(config)
    m.migrate_config(half_config)
    half = m.migrate_pair(half_config, source_layout, square_pending={"floor": 0.5})
    assert half.config == pair.config and half.layout == pair.layout


def test_largest_old_styles_convert_and_live_links_are_retained_exactly():
    config = {"spaces": [{"id": "s", "cell_cm": 1000, "rooms": [], "decor": [
        {"id": "w", "kind": "line", "width": 30},
        {"id": "t", "kind": "text", "scale": 20, "size": "l", "text": "{}",
         "entity": "sensor.temp", "attr": "state", "unit": "Kelvin"}]}]}
    before = deepcopy(config)
    result = m.migrate_pair(config, {})
    assert result.steps == ("decor-width", "decor-text-size") and config == before
    line, label = result.config["spaces"][0]["decor"]
    assert line == {"id": "w", "kind": "line", "width_cm": pytest.approx(7200)}
    assert label == {"id": "t", "kind": "text", "size_cm": 96000, "text": "{}",
        "entity": "sensor.temp", "attr": "state", "unit": "Kelvin"}


def _old_value(field, value, cell=5):
    space = {"id": "s", "title": "S", "rooms": [], "view_box": [0, 0, 1, 1], "cell_cm": cell}
    line = {"id": "w", "kind": "line", "x1": 0, "y1": 0, "x2": .1, "y2": 0}
    label = {"id": "t", "kind": "text", "x": 0, "y": 0, "text": "T"}
    if field == "plan_scale":
        space[field] = value
    else:
        (line if field == "width" else label)[field] = value
    return {"spaces": [{**space, "decor": [line, label]}], "markers": [], "settings": {}}


@pytest.mark.parametrize("field,low,high", [("plan_scale", .001, 100_000), ("width", .1, 30), ("scale", .15, 20)])
def test_the_decoder_accepts_exactly_the_old_values_the_schema_accepts(field, low, high):
    """#1865: nothing a release could save is left for a second reader."""
    from voluptuous import Invalid

    from custom_components.houseplan.core.validation import CONFIG_SCHEMA

    for value in (low, high):
        for cell in (0.1, 5, 1000):
            source = _old_value(field, value, cell)
            CONFIG_SCHEMA(deepcopy(source))
            result = m.migrate_pair(source, {}).config
            assert not plan_format.has_historical_fields(result), (field, value, cell)
            CONFIG_SCHEMA(deepcopy(result))
    for value in (low * .99, high * 1.01):
        with pytest.raises(Invalid):
            CONFIG_SCHEMA(_old_value(field, value))
        assert m.migrate_pair(_old_value(field, value), {}).steps == ()


def test_current_omission_and_unknown_fields_are_identity():
    config = {"model_version": 10, "spaces": [], "future": {"x": [1, 2]}, "settings": {}}
    assert m.migrate_pair(config, {}).config is config
    assert m.canonical_config(config) is config
    assert m.migrate_pair(config, {}).steps == ()


def test_dead_segments_and_room_glow_null_migrate_without_changing_other_settings():
    config = {"spaces": [{"id": "s", "segments": [{"old": "inert"}],
        "rooms": [{"id": "r", "settings": {"fill_mode": "glow", "glow": None, "future": [1]}}]}]}
    result = m.migrate_pair(config, {})
    assert "segments" not in result.config["spaces"][0]
    assert result.config["spaces"][0]["rooms"][0]["settings"] == {"glow": True, "future": [1]}
    assert "segments" in config["spaces"][0]


@pytest.mark.parametrize("passport", [{"version": 2}, {"version": True}, {}, [], "1"])
def test_unknown_or_corrupt_migration_passport_refuses_without_touching_source(passport):
    source = old_config()
    before = deepcopy(source)
    with pytest.raises(ValueError):
        m.migrate_pair(source, {}, passport=passport)
    assert source == before


@pytest.mark.parametrize("version", [12, True, "11", -1])
def test_unknown_model_is_not_treated_as_current(version):
    with pytest.raises(ValueError):
        m.migrate_pair({"model_version": version, "spaces": []}, {})
