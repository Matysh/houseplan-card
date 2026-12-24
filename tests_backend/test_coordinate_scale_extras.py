"""#1842: non-structural coordinates retain physical dimensions and references."""
from copy import deepcopy

import pytest

from custom_components.houseplan.core.coordinate_canonicalization import canonicalize_config_geometry
from custom_components.houseplan.core.radar_geometry import project_local
from custom_components.houseplan.core.radar_validation import validate_marker_radars
from custom_components.houseplan.core.historical.scale_extras import scale_extras, scale_marker_extras
from custom_components.houseplan.core.validation import DECOR_SCHEMA, STAIR_SCHEMA
from custom_components.houseplan.core.vacuum_routes import effective_routes


@pytest.mark.parametrize("old_cm", [1, 5, 2.54, 1.37, 0.1, 1000])
def test_supplemental_geometry_has_one_physical_size(old_cm):
    def coord(cm):
        return cm / (240 * old_cm)

    kinds = ("rect", "ellipse", "image", "model3d", "furniture")
    boxes = [{"id": kind, "kind": kind, "x": coord(-30), "y": coord(12.5),
              "w": coord(240), "h": coord(265), "angle": 35, "width_cm": 2.5,
              "future": {"x": 12}} for kind in kinds]
    boxes[3].update(height_cm=150, elevation_cm=17, asset_id="a" * 64)
    boxes[4].update(symbol="sofa", flip_h=True)
    space = {
        "cell_cm": old_cm, "plan_x": 2, "plan_graph": {"nodes": []},
        "decor": [*boxes, {"kind": "line", "x1": coord(1), "x2": coord(-11),
                           "y1": coord(2), "y2": coord(300), "width_cm": 4.5}],
        "stairs": [
            {"id": "st", "kind": "straight", "x": coord(-312), "y": coord(3),
             "length": coord(430), "width": coord(95), "height_cm": 320, "angle": 37,
             "target_space_id": "up", "direction": "forward"},
            {"id": "sp", "kind": "spiral", "x": coord(21), "y": coord(-32),
             "radius": coord(65), "angle": 90, "direction": "clockwise", "descending": True},
        ],
        "led_strips": [{"id": "a", "marker": "lamp", "active": False,
                        "points": [[coord(-11), coord(13)], [coord(100), coord(30)]]}],
        "room_drafts": [{"id": "d", "segments": [{"cm": 11}],
                         "points": [[0, 0], [coord(80), coord(-90)]]}],
    }
    original = deepcopy(space)
    scale_extras(space, old_cm, 1)
    for key in ("cell_cm", "plan_x", "plan_graph"):
        assert space[key] == original[key]
    for shape in boxes:
        assert [shape[k] * 240 for k in ("x", "y", "w", "h")] == pytest.approx([-30, 12.5, 240, 265])
        assert shape["width_cm"] == 2.5 and shape["angle"] == 35 and shape["future"] == {"x": 12}
    assert boxes[3]["height_cm"] == 150 and boxes[3]["elevation_cm"] == 17
    assert boxes[4]["flip_h"] and boxes[4]["symbol"] == "sofa"
    line = space["decor"][-1]
    assert [line[k] * 240 for k in ("x1", "x2", "y1", "y2")] == pytest.approx([1, -11, 2, 300])
    assert line["width_cm"] == 4.5
    st, sp = map(STAIR_SCHEMA, space["stairs"])
    assert [st[k] * 240 for k in ("x", "y", "length", "width")] == pytest.approx([-312, 3, 430, 95])
    assert st["target_space_id"] == "up" and st["angle"] == 37 and st["height_cm"] == 320
    assert [sp[k] * 240 for k in ("x", "y", "radius")] == pytest.approx([21, -32, 65])
    assert sp["descending"]
    strip = space["led_strips"][0]
    assert strip["active"] is False and strip["marker"] == "lamp"
    assert [v * 240 for p in strip["points"] for v in p] == pytest.approx([-11, 13, 100, 30])
    draft = space["room_drafts"][0]
    assert draft["segments"] == [{"cm": 11}]
    assert [v * 240 for v in draft["points"][1]] == pytest.approx([80, -90])


@pytest.mark.parametrize("cm,style,width,expected_font,expected_width", [
    (5, {}, 2, 24, 2.4),
    (2.54, {"size": "l"}, 5, 18.288, 3.048),
    (5, {"size": "s", "scale": 1.5}, 3, 36, 3.6),
    (5, {"size_cm": 16, "width_cm": 3}, 2, 16, 3),
    (0.1, {"scale": 0.15}, 0.1, 0.072, 0.0024),
    (1000, {"scale": 20}, 30, 96000, 7200),
])
def test_legacy_styles_include_default_font_and_old_extremes(cm, style, width, expected_font, expected_width):
    text = {"kind": "text", "id": "label", "text": "Hi", "x": -1, "y": 2,
            "width": width, "entity": "sensor.room", "unit": "C", **style}
    scale_extras({"decor": [text]}, cm, 1)
    result = DECOR_SCHEMA(text)
    assert (result["x"], result["y"]) == (-cm, 2 * cm)
    assert "size" not in result and "scale" not in result and "width" not in result
    assert result["entity"] == "sensor.room" and result["unit"] == "C"
    assert result["size_cm"] == pytest.approx(expected_font)
    assert result["width_cm"] == pytest.approx(expected_width)


def test_tiny_box_remains_representable_after_save():
    box = {"kind": "image", "id": "a", "asset_id": "a" * 64, "x": -1, "y": 0, "w": 1e-7, "h": 1.37e-6}
    space = {"decor": [box]}
    scale_extras(space, 0.1, 1)
    saved = canonicalize_config_geometry({"spaces": [space]})
    result = DECOR_SCHEMA(saved["spaces"][0]["decor"][0])
    assert (result["w"], result["h"]) == pytest.approx((1e-8, 1.37e-7))
    assert canonicalize_config_geometry(saved) == saved


def test_vacuum_output_scales_per_route_and_legacy_dock_not_per_visible_marker():
    matrix = [0.2, -0.5, 120, 0.3, 0.1, -320]
    routes = [
        {"id": "r", "source": "camera.map", "map_id": "m2", "space": "up",
         "calibration": matrix, "future": {"raw": [20, 10]}},
        {"id": "n", "space": "up", "calibration": None},
        {"id": "k", "space": "done", "calibration": matrix},
        {"id": "z", "space": "deleted", "calibration": matrix},
    ]
    vacuum = {"map_routes": routes, "calibration": {"old": matrix}, "source": "camera.map"}
    marker = {"id": "robot", "space": "dock", "vacuum": vacuum, "size": 1.5}
    original = deepcopy(marker)
    scale_marker_extras(marker, {"dock": 5, "up": 2.54, "done": 1}, 1)
    assert routes[0]["calibration"] == pytest.approx([0.508, -1.27, 304.8, 0.762, 0.254, -812.8])
    assert routes[0]["future"] == {"raw": [20, 10]}
    assert routes[1:] == original["vacuum"]["map_routes"][1:]
    assert marker["size"] == 1.5
    vacuum["map_routes"] = []
    assert effective_routes("robot", vacuum, "dock") == []
    del vacuum["map_routes"]
    legacy, = effective_routes("robot", vacuum, "dock")
    assert legacy["calibration"] == pytest.approx([1, -2.5, 600, 1.5, 0.5, -1600])


@pytest.mark.parametrize("old_cm,x,y,local_points", [
    (5, 1001, -0.5, [(120, 0), (0, 120)]),
    # These oblique observations fit north before and just below 360° after.
    (2.54, 15, 7.5, [(90, 60), (-70, 80)]),
])
def test_two_point_radar_keeps_physical_projection_and_semantic_validation(old_cm, x, y, local_points):
    refs = [
        {"plan": {"x": x + u / (240 * old_cm), "y": y - v / (240 * old_cm)}, "local_cm": {"x": u, "y": v}}
        for u, v in local_points
    ]
    radar = {
        "version": 1, "enabled": True, "profile": "cartesian_v1", "room_id": "living",
        "sources": {"slots": [{"id": "one", "x_entity": "sensor.x", "y_entity": "sensor.y", "unit": "mm"}]},
        "mount": {"installation_id": "inst", "x": x, "y": y, "heading_deg": 0, "range_cm": 400},
        "calibration": {"method": "two_point", "mirror": False, "cell_cm": old_cm, "rms_cm": 0, "refs": refs},
    }
    marker = {"id": "sensor", "space": "floor", "radar": radar}
    floor = {"id": "floor", "rooms": [{"id": "living"}], "cell_cm": old_cm}
    config = {"spaces": [floor], "markers": [marker]}
    validate_marker_radars(config, validate_all=True)
    scale_marker_extras(marker, {"floor": old_cm}, 1)
    floor["cell_cm"] = 1
    validate_marker_radars(config, validate_all=True)
    assert radar["mount"] == {"installation_id": "inst", "x": x * old_cm, "y": y * old_cm,
                              "heading_deg": 0, "range_cm": 400}
    assert radar["calibration"]["cell_cm"] == 1
    for ref, local in zip(refs, local_points, strict=True):
        assert ref["local_cm"] == dict(zip(("x", "y"), local, strict=True))
        projected = project_local(
            radar["mount"], mirror=radar["calibration"]["mirror"],
            x_cm=local[0], y_cm=local[1],
        )
        assert projected == pytest.approx((ref["plan"]["x"], ref["plan"]["y"]), abs=1e-10)


@pytest.mark.parametrize("bad", [
    {"decor": [{"kind": "future", "x": 0}]},
    {"decor": [{"kind": "text", "x": True, "y": 0}]},
    {"stairs": [{"kind": "spiral", "x": 0, "y": 0, "radius": float("inf")}]},
    {"led_strips": [{"points": [[0, 0], [1, 2, 3]]}]},
    {"led_strips": [{"points": [[0, 0], [5001, 0]]}]},
])
def test_unsafe_geometry_cannot_be_published(bad):
    with pytest.raises(ValueError):
        scale_extras(bad, 1000, 1)


@pytest.mark.parametrize("extra", [
    {"radar": {"version": 1, "mount": {"x": 0, "y": 0}, "calibration": {"cell_cm": 1}}},
    {"vacuum": {"calibration": {"old": [1e308, 0, 0, 0, 1, 0]}}},
    {"vacuum": {"map_routes": [{"space": "floor", "calibration": [1, 0]}]}},
])
def test_unsafe_calibration_cannot_be_published(extra):
    with pytest.raises(ValueError):
        scale_marker_extras({"space": "floor", **extra}, {"floor": 5}, 1)
