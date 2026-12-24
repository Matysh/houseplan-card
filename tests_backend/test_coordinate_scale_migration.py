"""Paired coordinate version, backdrop origins and stale clients (#1842)."""
import json
from copy import deepcopy
from pathlib import Path

import pytest
import voluptuous as vol

from custom_components.houseplan.core.historical.scale_migration import normalize_pair
from custom_components.houseplan.core.plan_format import guard_coordinate_write
from custom_components.houseplan.core.validation import SPACE_SCHEMA


def floor(**options):
    return {"id": "a", "title": "A", "rooms": [], "wall_segments": [], "view_box": [-1, 0, 1, 1],
            "plan_graph": {"version": 1, "nodes": [], "edges": [], "rooms": [], "dependencies": []}, **options}


@pytest.mark.parametrize("factor", [1, 2.54, 5, 1.37, 0.1, 1000])
@pytest.mark.parametrize("aspect", [.5, 1, 2])
def test_backdrop_and_contact_are_relative_to_the_original_fitted_rectangle(factor, aspect):
    old = floor(cell_cm=factor, plan_aspect=aspect, plan_scale_x=30, plan_scale_y=.01,
                plan_x=-.125, plan_y=.25, plan_angle=30, plan_opacity=.4)
    cfg = {"model_version": 11, "spaces": [old]}
    pos = {"s": "a", "x": 1001, "y": -.125}
    layout = {"lamp": {**pos, "contact_basis": {"v": 1, "at": dict(pos), "diameter": .1,
                                               "box": [-.05, -.05, .2, .05]}}}
    snapshot = deepcopy((cfg, layout))
    converted, positions = normalize_pair(cfg, layout)
    assert (cfg, layout) == snapshot
    new = converted["spaces"][0]
    assert new["cell_cm"] == new["coordinate_version"] == 1
    assert new["view_box"] == [-factor, 0, factor, factor]
    for axis, origin in (("x", max(0, 1 - aspect) / 2), ("y", max(0, 1 - 1 / aspect) / 2)):
        assert new["plan_" + axis] + origin == pytest.approx((old["plan_" + axis] + origin) * factor)
        assert new["plan_scale_" + axis] == pytest.approx(old["plan_scale_" + axis] * factor)
    assert new["plan_angle"] == 30 and new["plan_opacity"] == .4
    basis = positions["lamp"]["contact_basis"]
    assert basis["at"] == {"s": "a", "x": 1001 * factor, "y": -.125 * factor}
    assert basis["diameter"] == .1 * factor
    assert basis["box"] == [v * factor for v in [-.05, -.05, .2, .05]]
    assert normalize_pair(converted, positions) == (converted, positions)


def test_current_space_never_inherits_legacy_five_and_rejects_old_writers():
    current = floor(coordinate_version=1)
    cfg = {"model_version": 11, "spaces": [current, floor(id="b")]}
    new, positions = normalize_pair(cfg, {"x": {"x": .5, "y": 2, "s": "a"}, "y": {"x": .5, "y": 2, "s": "b"}})
    assert [s["cell_cm"] for s in new["spaces"]] == [1, 1]
    assert positions["x"]["y"] == 2 and positions["y"]["y"] == 10
    assert SPACE_SCHEMA(current)["cell_cm"] == 1
    guard_coordinate_write(new, new, 1)
    for api in (True, None, 2):
        with pytest.raises(vol.Invalid):
            guard_coordinate_write(new, new, api)
    with pytest.raises(vol.Invalid):
        guard_coordinate_write(cfg, new, 1)
    with pytest.raises(ValueError, match="ambiguous"):
        normalize_pair(cfg, {"unknown": {"x": 0, "y": 1}})


@pytest.mark.parametrize("previous", [None, {"spaces": []}])
def test_1848_first_space_cannot_introduce_a_pretransition_frame(previous):
    modern = {"spaces": [{"id": "f1", "coordinate_version": 1}]}
    unversioned = {"spaces": [{"id": "f1", "cell_cm": 5}]}
    guard_coordinate_write({"spaces": []}, previous, None)
    with pytest.raises(vol.Invalid, match="coordinate_api"):
        guard_coordinate_write(unversioned, previous, None)
    with pytest.raises(vol.Invalid, match="cannot revert"):
        guard_coordinate_write(unversioned, previous, 1)
    guard_coordinate_write(modern, previous, 1)


@pytest.mark.parametrize("options", [
    {"coordinate_version": True}, {"coordinate_version": 2}, {"coordinate_version": 1, "cell_cm": 5},
    {"cell_cm": 1001}, {"cell_cm": .01}, {"cell_cm": float("nan")},
])
def test_bad_version_or_factor_refuses_entire_candidate(options):
    cfg = {"model_version": 11, "spaces": [floor(), floor(id="b", **options)]}
    with pytest.raises(ValueError):
        normalize_pair(cfg, {})
    assert cfg["spaces"][0] == floor()


DELETED_FLOOR = json.loads((Path(__file__).resolve().parents[1] / "test/fixtures/deleted-floor-positions.json")
                           .read_text(encoding="utf-8"))


def deleted_floor_pair(case, grids=None, **position):
    floors = [floor(id=name, cell_cm=cell) for name, cell in (grids or DELETED_FLOOR["grids"]).items()]
    config = {"model_version": 11, "spaces": floors,
              "markers": deepcopy(DELETED_FLOOR["markers"])}
    place = {**DELETED_FLOOR["position"], **({"s": case["s"]} if "s" in case else {}), **position}
    return config, {case["key"]: place}


@pytest.mark.parametrize("case", DELETED_FLOOR["cases"], ids=lambda case: case["what"])
def test_1995_position_of_a_deleted_floor_never_refuses_the_plan(case):
    config, layout = deleted_floor_pair(case)
    source = deepcopy((config, layout))
    _converted, positions = normalize_pair(config, layout)
    place, factor = layout[case["key"]], case["factor"]
    assert positions == ({} if factor is None else
                         {case["key"]: {**place, "x": place["x"] * factor, "y": place["y"] * factor}})
    assert (config, layout) == source


def test_1995_floors_of_one_scale_follow_the_same_rule():
    grids = dict.fromkeys(DELETED_FLOOR["grids"], 5)
    assert normalize_pair(*deleted_floor_pair({"key": "grp_old", "s": "gone"}, grids))[1] == {}
    assert normalize_pair(*deleted_floor_pair({"key": "device"}, grids))[1]["device"]["y"] == 2.5


def test_1995_unknown_scale_and_damaged_coordinates_are_still_refused():
    with pytest.raises(ValueError, match=DELETED_FLOOR["refused"]["error"]):
        normalize_pair(*deleted_floor_pair(DELETED_FLOOR["refused"]))
    for value in (float("nan"), float("inf"), "1", True):
        with pytest.raises(ValueError):
            normalize_pair(*deleted_floor_pair({"key": "grp_old", "s": "gone"}, x=value))
