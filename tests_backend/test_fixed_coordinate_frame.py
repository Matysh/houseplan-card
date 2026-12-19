"""Use the same physical-frame witnesses as the TypeScript working model."""
import json
from pathlib import Path

import pytest

from custom_components.houseplan.core.coordinate_units import CM_PER_PLAN_UNIT
from custom_components.houseplan.core.scale_migration import normalize_pair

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
