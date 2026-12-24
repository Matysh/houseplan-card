"""Use the same physical-frame witnesses as the TypeScript working model."""
import json
from fractions import Fraction
from pathlib import Path

import pytest

from custom_components.houseplan.core.coordinate_units import CM_PER_PLAN_UNIT
from custom_components.houseplan.core.plan_graph import (
    project_graph_space,
    verify_projection,
)
from custom_components.houseplan.core.historical.scale_migration import normalize_pair

VECTORS = json.loads((Path(__file__).parents[1] / "test/fixtures/1849-coordinate-frame.json").read_text())


@pytest.mark.parametrize("case", VECTORS["vectors"], ids=lambda case: str(case["cell_cm"]))
def test_legacy_and_current_coordinates_have_one_physical_measure(case):
    source = {"spaces": [{
        "id": "f", "title": "Floor", "view_box": [0, 0, 1, 1], "rooms": [],
        "cell_cm": case["cell_cm"],
    }], "markers": [], "settings": {}}
    x, y = case["old"]
    config, layout = normalize_pair(source, {"device": {"s": "f", "x": x, "y": y}})
    position = layout["device"]
    actual = [position["x"], position["y"]]
    assert CM_PER_PLAN_UNIT == VECTORS["span_cm"]
    assert actual == pytest.approx(case["working"], abs=1e-12)
    assert [point * CM_PER_PLAN_UNIT for point in actual] == pytest.approx(case["cm"], abs=1e-10)
    assert normalize_pair(config, layout) == (config, layout)


def test_fixed_frame_keeps_exact_graph_anchor_and_portable_marker():
    case = VECTORS["structure"]
    before = project_graph_space({
        "id": "f", "title": "Floor", "view_box": [0, 0, 1, 1], "rooms": [],
        "cell_cm": case["cell_cm"], "openings": [case["window"]],
    }, case["graph"])["space"]
    old_window = before["openings"][0]
    layout = {"device": {"s": "f", "x": old_window["x"], "y": old_window["y"]}}
    config, placements = normalize_pair({"spaces": [before], "model_version": 11, "markers": [], "settings": {}}, layout)
    floor = config["spaces"][0]
    verify_projection(floor)
    assert floor["plan_graph"]["nodes"] == [
        {"id": node["id"], "p": point}
        for node, point in zip(case["graph"]["nodes"], case["working_points"], strict=True)
    ]
    assert floor["plan_graph"]["edges"] == case["graph"]["edges"]
    new_window = floor["openings"][0]
    assert new_window["host"] == {**case["window"]["host"], "t": 1 / 3}
    for axis in ("x", "y"):
        expected = float(Fraction(*map(int, case["working_window"][axis])))
        assert new_window[axis] == expected
        assert placements["device"][axis] == pytest.approx(expected, abs=1e-14)
    assert new_window["length"] == case["working_window"]["length"]
    assert normalize_pair(config, placements) == (config, placements)
