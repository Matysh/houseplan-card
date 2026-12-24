"""Centimetre conversion of canonical and legacy structures (#1842)."""
import copy
import json
from fractions import Fraction
from pathlib import Path

import pytest

from custom_components.houseplan.core.graph_write import normalize_graph_config
from custom_components.houseplan.core.plan_graph import (
    project_graph_space,
    verify_projection,
)
from custom_components.houseplan.core.plan_graph_exact import (
    ExactPoint,
    GraphError,
    decode_point,
    encode_point,
)
from custom_components.houseplan.core.historical.scale_migration import normalize_pair
from custom_components.houseplan.core.historical.scale_structure import scale_structure
from custom_components.houseplan.core.wall_segment_model import _wall_key


def test_real_migration_produces_the_2d_and_3d_view_fixtures():
    path = Path(__file__).parents[1] / "test/fixtures/plan-3d-scale-migration.json"
    pairs = json.loads(path.read_text(encoding="utf-8"))
    assert {pair["before"][0]["spaces"][0].get("cell_cm") for pair in pairs} == {
        None, 1, 2.54, 5, 1.37, 0.1,
    }
    for pair in pairs:
        converted = normalize_pair(*pair["before"])
        assert list(converted) == pair["after"]
        assert normalize_pair(*converted) == converted


def floor():
    # The diagonals meet at (1/7, 1/7). Two node IDs deliberately share
    # that point but only one belongs to the dependency.
    points = {"a": (-1, -1), "b": (1, -1), "c": (1, 1), "d": (-1, 1),
              "e": (1, Fraction(-1, 2)), "i": (Fraction(1, 7),) * 2, "j": (Fraction(1, 7),) * 2}
    graph = {
        "version": 1,
        "nodes": [{"id": key, "p": encode_point(ExactPoint(Fraction(x), Fraction(y)))}
                  for key, (x, y) in points.items()],
        "edges": [{"kind": "partition", "id": "p", "from": "a", "to": "i", "cm": 9}]
                 + [{"kind": "wall", "id": a, "from": a, "to": b, "cm": 15, "props": {"height_cm": 260}}
                    for a, b in zip("abcd", "bcda", strict=True)],
        "rooms": [{"room": "r", "edges": [{"kind": "wall", "id": key, "reverse": False} for key in "abcd"]}],
        "dependencies": [{"node": "i", "kind": "intersection",
                          "refs": [{"from": "a", "to": "c"}, {"from": "d", "to": "e"}],
                          "parameters": [["4", "7"], ["4", "7"]]}],
    }
    return project_graph_space({
        "id": "s", "rooms": [{"id": "r", "name": "Room", "settings": {"label_scale": 1.5}}],
        "openings": [
            {"id": "door", "length": 0.125, "angle": 0, "height_cm": 210,
             "host": {"id": "a", "kind": "wall", "tq": ["1", "3"]}},
            {"id": "window", "length": 0.1, "angle": 45,
             "host": {"id": "p", "kind": "partition", "tq": ["1", "2"]}},
            {"id": "free", "length": 0.2, "x": -0.5, "y": 0.25, "angle": 37},
        ],
        "wall_columns": [{"id": "col", "shape": "square", "center": [-0.5, 0.25], "angle": 30, "cm": 24}],
        "roof_windows": [{"id": "sky", "room_id": "r", "x": -0.25, "y": 0.5,
                          "width": 0.25, "height": 0.125, "angle": 30}],
    }, graph)["space"]


@pytest.mark.parametrize("factor", [1, 5, 2.54, 0.1, 1.37, 7.625, 1000])
def test_exact_intersection_and_detached_identity_survive_conversion(factor):
    space = floor()
    before = copy.deepcopy(space)
    scale_structure(space, factor)
    verify_projection(json.loads(json.dumps(space)))
    if factor == 1:
        assert space == before
    for field in ("dependencies", "edges", "rooms"):
        assert space["plan_graph"][field] == before["plan_graph"][field]
    ratio = Fraction(str(factor))
    nodes = space["plan_graph"]["nodes"]
    assert [n["id"] for n in nodes] == list("abcdeij")
    for node in nodes[-2:]:
        assert decode_point(node["p"]) == ExactPoint(ratio / 7, ratio / 7)
    assert space["rooms"][0]["poly"][0] == [-factor, -factor]
    assert space["rooms"][0]["settings"] == {"label_scale": 1.5}
    assert space["walls"][0]["key"] == _wall_key([-factor, -factor], [factor, -factor])
    assert space["partitions"][0]["b"] == [float(ratio / 7)] * 2
    door, window, free = space["openings"]
    assert door == {**before["openings"][0], "x": float(-ratio / 3), "y": -factor, "length": 0.125 * factor}
    assert window == {**before["openings"][1], "x": float(-3 * ratio / 7), "y": float(-3 * ratio / 7),
                      "length": 0.1 * factor}
    assert free == {**before["openings"][2], "x": -0.5 * factor, "y": 0.25 * factor, "length": 0.2 * factor}
    assert space["wall_columns"] == [{**before["wall_columns"][0], "center": [-0.5 * factor, 0.25 * factor]}]
    assert space["roof_windows"] == [{**before["roof_windows"][0], "x": -0.25 * factor, "y": 0.5 * factor,
                                       "width": 0.25 * factor, "height": 0.125 * factor}]


def test_legacy_room_and_key_only_wall_are_resolved_in_original_units():
    source = {"spaces": [{"id": "s", "rooms": [{"id": "r", "x": 1001, "y": 0, "w": 1, "h": 1}],
                          "walls": [{"key": _wall_key([1001, 0], [1002, 0]), "cm": 15}]}]}
    current = normalize_graph_config(source)
    space = current["spaces"][0]
    ids = space["rooms"][0]["wall_ids"]
    scale_structure(space, 5)
    verify_projection(space)
    assert space["rooms"][0]["wall_ids"] == ids
    assert space["walls"] == [{"key": _wall_key([5005, 0], [5010, 0]), "cm": 15, "a": [5005, 0], "b": [5010, 0]}]


def test_large_denominator_remains_exact_even_when_projection_underflows():
    space = floor()
    space["plan_graph"]["nodes"].append({"id": "k", "p": ["q", "1", str(2**4095), "0", "1"]})
    scale_structure(space, 0.1)
    assert space["plan_graph"]["nodes"][-1]["p"] == ["q", "1", str(10 * 2**4095), "0", "1"]
    verify_projection(space)


def test_refuse_stale_projection_instead_of_recovering_from_floats():
    space = floor()
    space["openings"][0]["x"] += 0.01
    frozen = copy.deepcopy(space)
    with pytest.raises(GraphError, match="opening_projection_mismatch"):
        scale_structure(space, 5)
    assert space == frozen


def test_overflow_does_not_replace_the_original():
    space = floor()
    space["plan_graph"]["nodes"].append({"id": "k", "p": ["l", "-1200000", "0"]})
    scale_structure(space, 1000)
    assert space["plan_graph"]["nodes"][-1]["p"] == ["l", "-1200000000", "0"]
    frozen = copy.deepcopy(space)
    with pytest.raises(GraphError, match="coordinate_range"):
        scale_structure(space, 2)
    assert space == frozen
