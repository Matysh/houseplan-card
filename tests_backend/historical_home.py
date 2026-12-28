"""The synthetic home of the frozen producers, stated by hand in centimetres.

These numbers are what the person drew, not what any converter returned. Only
the reader below knows the current stored unit: one normalized span is 240 cm.
"""
from __future__ import annotations

import json
from pathlib import Path

FIXTURES = Path(__file__).resolve().parents[1] / "test/fixtures/historical-producers"
STORES = ("v1.47.0", "v1.60.0", "v1.69.0", "v1.80.1", "v1.84.0", "v2.0.0", "v2.1.3", "v2.2.0-beta.8")
PORTABLE = STORES[2:]
PRE_GRAPH = STORES[:4]
GRAPH_STORES = STORES[4:]
CURRENT = "v2.2.0-beta.8"
SPAN_CM = 240
# Before v1.48 the canvas was not square. It was padded evenly, so the whole
# drawing sits lower on the wide floor and further right on the tall one.
SHIFT = {"v1.47.0": {"ground": (0, 225), "upper": (300, 0)}}

GROUND_ROOMS = {"living": [(100, 100), (500, 100), (500, 400), (100, 400)],
                "kitchen": [(500, 100), (800, 100), (800, 400), (500, 400)],
                "hall": [(100, 400), (500, 400), (500, 550), (100, 550)]}
UPPER_ROOMS = {"loft": [(200, 200), (800, 200), (800, 500), (500, 500), (500, 700), (200, 700)]}
DOOR = {"at": (500, 250), "length": 90, "angle": 90, "type": "door", "flip_h": True,
        "contact": "binary_sensor.synthetic_door", "lock": "lock.synthetic_door"}
WINDOW = {"at": (300, 100), "length": 150, "angle": 0, "type": "window"}


def era(tag: str) -> tuple[int, int]:
    major, minor = tag[1:].split(".")[:2]
    return int(major), int(minor)


def store(tag: str) -> tuple[dict, dict]:
    """The two Store files exactly as that release left them on disk."""
    return tuple(json.loads((FIXTURES / tag / f"store-{half}.json").read_text(encoding="utf-8"))
                 for half in ("config", "layout"))


def pair(tag: str) -> tuple[dict, dict]:
    config, layout = store(tag)
    return config["data"]["config"], layout["data"]["layout"]


def _corners(points: list) -> list[tuple[float, float]]:
    """Drop vertices a converter may add on a straight wall; they do not move it."""
    out = []
    for index, point in enumerate(points):
        a, b = points[index - 1], points[(index + 1) % len(points)]
        if abs((point[0] - a[0]) * (b[1] - point[1]) - (point[1] - a[1]) * (b[0] - point[0])) > 1e-6:
            out.append(tuple(point))
    return out


def _cm(value: float) -> float:
    return round(value * SPAN_CM, 4) + 0.0


def _wall(item: dict, at) -> tuple:
    return (*sorted((at(item["a"]), at(item["b"]))), item["cm"])


def measure(config: dict, layout: dict, tag: str) -> dict:
    """Read a current pair back as the drawn home, in centimetres."""
    result: dict = {"floors": {}, "devices": {}}
    for space in config["spaces"]:
        assert space["coordinate_version"] == space["cell_cm"] == 1
        dx, dy = SHIFT.get(tag, {}).get(space["id"], (0, 0))

        def at(point, dx=dx, dy=dy):
            return round(_cm(point[0]) - dx, 3) + 0.0, round(_cm(point[1]) - dy, 3) + 0.0

        floor = {"title": space["title"],
                 "rooms": {room["id"]: _corners([at(p) for p in room["poly"]]) for room in space["rooms"]},
                 "openings": {}, "decor": {}}
        for item in space["openings"]:
            floor["openings"][item["id"]] = {
                "at": at((item["x"], item["y"])), "length": round(_cm(item["length"]), 3),
                **{key: item[key] for key in ("angle", "type", "flip_h", "contact", "lock") if key in item}}
        for item in space["decor"]:
            floor["decor"][item["id"]] = {
                "at": at((item["x1"], item["y1"]) if item["kind"] == "line" else (item["x"], item["y"])),
                **({"to": at((item["x2"], item["y2"]))} if item["kind"] == "line" else {}),
                **{key: round(_cm(item[key]), 3) for key in ("w", "h") if key in item},
                **{key: round(item[key], 6) for key in ("width_cm", "size_cm") if key in item},
                **{key: item[key] for key in ("text", "color", "fill", "symbol", "angle") if key in item}}
        floor["walls"] = sorted(_wall(item, at) for item in space["wall_segments"] if item["cm"])
        floor["partitions"] = sorted(_wall(item, at) for item in space.get("partitions", []))
        floor["columns"] = {item["id"]: (at(item["center"]), item["shape"], item["cm"], item["angle"])
                            for item in space.get("wall_columns", [])}
        floor["stairs"] = {item["id"]: (at((item["x"], item["y"])), round(_cm(item["length"]), 3),
            round(_cm(item["width"]), 3), item["target_space_id"]) for item in space.get("stairs", [])}
        floor["strips"] = {item["id"]: ([at(p) for p in item["points"]], item["marker"])
                           for item in space.get("led_strips", [])}
        if space.get("plan_url"):
            aspect = space["plan_aspect"]
            width, height = min(1, aspect), min(1, 1 / aspect)  # fitted into one span, then moved and scaled
            floor["backdrop"] = {"url": space["plan_url"].rsplit("/", 1)[1], "angle": space.get("plan_angle", 0),
                "at": at(((1 - width) / 2 + space["plan_x"], (1 - height) / 2 + space["plan_y"])),
                "size": (round(_cm(width * space["plan_scale_x"]), 3), round(_cm(height * space["plan_scale_y"]), 3))}
        result["floors"][space["id"]] = floor
        for key, position in layout.items():
            if position["s"] == space["id"]:
                result["devices"][key] = (space["id"], at((position["x"], position["y"])))
    return result


def expected(tag: str) -> dict:
    """The drawn home, with only what that release was able to store."""
    release = era(tag)
    ground = {
        "title": "Synthetic ground", "rooms": GROUND_ROOMS, "openings": {"door": DOOR, "window": WINDOW},
        "decor": {
            # A 2.5-unit line and the large caption on a 5 cm grid.
            "line": {"at": (150, 350), "to": (250, 350), "width_cm": 3, "color": "#112233"},
            "note": {"at": (200, 200), "size_cm": 36, "text": "Synthetic note"},
            "box": {"at": (600, 150), "w": 80, "h": 40, "fill": True}},
        "walls": [], "partitions": [], "columns": {}, "stairs": {}, "strips": {},
        "backdrop": {"url": "ground.png", "at": (0, 0), "size": (1200, 750), "angle": 0}}
    upper = {"title": "Synthetic upper", "rooms": UPPER_ROOMS, "openings": {}, "decor": {}, "walls": [],
             "partitions": [], "columns": {}, "stairs": {}, "strips": {}}
    if release >= (1, 60):
        ground["walls"] = [((100, 100), (500, 100), 40), ((500, 100), (500, 400), 12)]
        ground["decor"]["sofa"] = {"at": (150, 120), "w": 180, "h": 90, "symbol": "sofa_2", "angle": 90}
        # 1.25 of the fitted 1200 x 750 picture, moved 60 right and 30 up.
        ground["backdrop"] = {"url": "ground.png", "at": (60, 195), "size": (1500, 937.5), "angle": 3}
    if release >= (1, 69):
        upper["openings"] = {"arch": {"at": (350, 300), "length": 80, "angle": 90, "type": "passage"}}
        # The unfinished outline became two independent walls with the same body.
        upper["partitions"] = [((350, 200), (350, 450), 10), ((1000, 200), (1300, 200), 20),
                               ((1300, 200), (1300, 500), 20)]
        upper["columns"] = {"post": ((650, 350), "square", 30, 15)}
    if release >= (1, 80):
        ground["stairs"] = {"stairs": ((650, 300), 200, 90, "upper")}
        ground["strips"] = {"strip": ([(150, 150), (350, 150)], "strip_light")}
    return {"floors": {"ground": ground, "upper": upper},
            "devices": {"lamp": ("ground", (300, 250)), "rl_kitchen": ("ground", (650, 200)),
                        "robot": ("upper", (400, 600)), "switch": ("ground", (120, 500))}}


def expect_settings(config: dict, layout: dict, tag: str) -> None:
    """Links, bindings, appearance and attachments that carry no geometry."""
    release = era(tag)
    markers = {marker["id"]: marker for marker in config["markers"]}
    lamp = markers["lamp"]
    assert {key: lamp[key] for key in lamp if key != "pdfs"} == {
        "id": "lamp", "binding": "device:synthetic-lamp", "name": "Synthetic lamp", "space": "ground",
        "room_id": "living", "icon": "mdi:lamp", "is_light": True, "glow_radius_cm": 250,
        "display": "icon_ripple", "ripple_color": "#ffaa00", "ripple_size": 3, "size": 1.5, "angle": 30,
        "link": "https://example.invalid/lamp", "description": "Synthetic description"}
    (manual,) = lamp["pdfs"]
    assert manual["name"] == "Manual" and manual["url"].endswith("/files/lamp/manual.pdf")
    assert markers["robot"]["binding"] == "entity:vacuum.synthetic" and markers["robot"]["space"] == "upper"
    assert markers["robot"]["tap_action"] == "more-info"
    assert markers["switch"]["controls"] == ["marker:lamp"]
    assert ("strip_light" in markers) == (release >= (1, 80))
    assert layout["rl_kitchen"]["k"] == 1.2
    settings = config["settings"]
    assert "glow_radius_cm" not in settings and settings["known_devices"] == ["synthetic-lamp"]
    assert settings["fill_colors"] == {"temp_hot": {"c": "#ff0000", "a": .5}}
    assert "weather_entity" not in settings  # retired: it never drew anything
    ground, upper = config["spaces"]
    local = ground["settings"]
    assert all(floor["settings"]["plan_lighting_version"] == 1 for floor in (ground, upper))
    assert local["glow_radius_cm"] == upper["settings"]["glow_radius_cm"] == 300
    assert local["room_color"] == "#336699" and local["room_opacity"] == .4 and local["show_names"] is True
    rooms = {room["id"]: room for room in ground["rooms"]}
    assert rooms["living"]["area"] == "synthetic_living"
    assert rooms["kitchen"]["settings"] == {"fill_mode": "temp"}
    if release < (1, 60):
        assert local["fill_mode"] == "light"
        # A wall without a body holds no opening (#316): the records stay whole
        # and the Plan editor offers to attach them. This is not a lost door.
        assert all("host" not in item for item in ground["openings"])
        return
    assert (local["fill_mode"], local["glow_enabled"]) == ("none", True)
    assert local["north_deg"] == 45 and upper["settings"]["north_deg"] == 25 and local["bg_color"] == "#0a0b0c"
    assert "north_deg" not in settings and "bg_color" not in settings
    walls = {item["id"]: item["cm"] for item in ground["wall_segments"]}
    assert {item["id"]: walls[item["host"]["id"]] for item in ground["openings"]} == {"door": 12, "window": 40}
    vacuum = markers["robot"]["vacuum"]
    assert "trail" not in vacuum and vacuum["trail_mode"] == "cleaning"
    assert vacuum["live"] is True and vacuum["segment_map"] == {"1": "loft"}
    # Robot units to centimetres on the 2400 cm upper canvas of that release.
    assert [round(value * SPAN_CM, 6) for value in vacuum["calibration"]["map"]] == [240, 0, 480, 0, 240, 720]


def differences(got, want, path: str = "") -> list[str]:
    """Name each differing fact; a whole-home assertion message is unreadable."""
    if isinstance(got, dict) and isinstance(want, dict):
        return [line for key in sorted(got.keys() | want.keys())
                for line in differences(got.get(key), want.get(key), f"{path}/{key}")]
    return [] if got == want else [f"{path}: {got!r} != {want!r}"]


def check(config: dict, layout: dict, tag: str) -> None:
    assert differences(measure(config, layout, tag), expected(tag)) == []
