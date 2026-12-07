"""Furniture and architectural stair finishes survive the normal config schema."""
import json
from pathlib import Path

import pytest
from voluptuous import Invalid

from custom_components.houseplan.core.validation import DECOR_SCHEMA, STAIR_SCHEMA

PALETTES = Path(__file__).resolve().parents[1] / "src/furniture-palettes.json"


SOFA = dict(id="corner", kind="furniture", symbol="sofa_corner_right", x=.1, y=.1, w=.2, h=.15)
STAIRS = dict(id="steps", kind="straight", x=.2, y=.3, angle=90, length=.2, width=.1,
              direction="forward", target_space_id="upper")


def test_every_catalog_finish_preset_can_be_saved():
    presets = json.loads(PALETTES.read_text(encoding="utf-8"))
    for preset in [*presets, "original"]:
        patterns = {"furn.seat": preset}
        shape = dict(SOFA, material_patterns=patterns)
        assert DECOR_SCHEMA(shape)["material_patterns"] == patterns


@pytest.mark.parametrize(("shape", "schema", "colors"), [
    (SOFA, DECOR_SCHEMA, {"sofa.seat": "#c7a498", "sofa.frame": "#788997", "sofa.back": "#f7e6cc"}),
    (dict(SOFA, symbol="bed_double"), DECOR_SCHEMA, {"bed.linen": "#cfd1ce", "bed.pillows": "#eedad0"}),
    (STAIRS, STAIR_SCHEMA, {"stair.tread": "#555b68", "stair.riser": "#a7adb7", "stair.frame": "#414858"}),
])
def test_optional_finishes_preserved(shape, schema, colors):
    assert "material_colors" not in schema(shape.copy())
    assert schema(dict(shape, material_colors=colors))["material_colors"] == colors


@pytest.mark.parametrize(("shape", "schema", "colors"), [
    (SOFA, DECOR_SCHEMA, {"sofa.seat": "#c7a49800"}),
    (STAIRS, STAIR_SCHEMA, {"stair.frame": "#fff"}),
    (STAIRS, STAIR_SCHEMA, {"sofa.seat": "#223344"}),
])
def test_invalid_finishes_rejected(shape, schema, colors):
    with pytest.raises(Invalid):
        schema(dict(shape, material_colors=colors))


@pytest.mark.parametrize("pattern", ["solid","oak","linen","felt","stone"])
def test_pattern_coexists_with_existing_color(pattern):
    row=DECOR_SCHEMA(dict(SOFA,material_colors={"sofa.seat":"#acbdba"},material_patterns={"sofa.seat":pattern}))
    assert row["material_colors"]=={"sofa.seat":"#acbdba"}
    assert row["material_patterns"]=={"sofa.seat":pattern}
    assert "material_patterns" not in DECOR_SCHEMA(SOFA.copy())


@pytest.mark.parametrize("override",[{"sofa.seat":"url(foo)"},{"sofa.seat":"default"},{"bad":"oak"},
                                    {f"sofa.part{i}":"felt" for i in range(11)}])
def test_invalid_pattern_rejected(override):
    with pytest.raises(Invalid):
        DECOR_SCHEMA(dict(SOFA, material_patterns=override))


def test_exclusive_mode_and_dormant_choices_roundtrip():
    choice=dict(material_modes={"sofa.seat":"catalog","sofa.back":"color"},
                material_patterns={"sofa.seat":"linen_blue","sofa.back":"felt_cream"},
                material_colors={"sofa.seat":"#763028"})
    assert all(DECOR_SCHEMA(dict(SOFA,**choice))[k]==v for k,v in choice.items())
    with pytest.raises(Invalid):
        DECOR_SCHEMA(dict(SOFA, material_modes={"sofa.seat": "both"}))


@pytest.mark.parametrize(("shape", "schema"), [(STAIRS, STAIR_SCHEMA), (SOFA, DECOR_SCHEMA)])
def test_railing_preserved_and_validated(shape, schema):
    assert "railing" not in schema(shape.copy())
    for side in ("left", "right", "both", "none"):
        assert schema(dict(shape, railing=side))["railing"] == side
    with pytest.raises(Invalid):
        schema(dict(shape, railing="outside"))
