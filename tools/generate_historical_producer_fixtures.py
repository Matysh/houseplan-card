"""Freeze what old House Plan releases really stored and exported (#1864).

Every file is produced by the pinned release itself: its own write schema, its
own wall-model commit and its own exporter run from ``git archive`` of the tag
in a separate process. No current code, owner data or hand-stamped version is
used. The home is authored in centimetres once; each release receives it in
the units and spellings it had. Expectations are NOT generated: they are stated
by hand in tests_backend/test_historical_upgrade.py.

Fetch the tags first, then run with the Home Assistant test environment
(Python 3.14). The clock is fixed; files must reproduce byte for byte:
``python tools/generate_historical_producer_fixtures.py --check``.
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import importlib
import io
import json
import math
import subprocess
import sys
import tarfile
import tempfile
import types
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "test/fixtures/historical-producers"
# The square canvas has 240 cells since the first stored format.
CELLS = 240
VERSIONS = {
    "1.47.0": "f7fe63776a17601df1ae74723e869c4d33e4fbbd",
    "1.60.0": "6db9eb0a6602ba146784682ef62420e94e5102ac",
    "1.69.0": "9c162c092651ecccb963da48953dc6144240ca54",
    "1.80.1": "89b09f41a732ceeddd9327656aa392e5201fbedb",
    "1.84.0": "626c645948d2f9ecab458b410497641fd3487c69",
    "2.0.0": "49cef71352d216ef6121e045d877967e414442fb",
    "2.1.3": "c2c5542ada1de9ed2399acaf60001211bcfd0086",
    "2.2.0-beta.8": "8e7c406fcee40ac4c0c8a76ad07fde3489911003",
}
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n"
FILES = {"houseplan/plans/ground.png": PNG, "houseplan/files/lamp/manual.pdf": PDF}


class FixtureClock(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 24, tzinfo=UTC).astimezone(tz)


class Floor:
    """Centimetres measured from the old canvas corner -> stored numbers."""

    def __init__(self, cell_cm: float, aspect: float | None = None) -> None:
        # Before v1.48.0 y was a fraction of the HEIGHT of a non-square canvas.
        self.width, self.height = CELLS * cell_cm, CELLS * cell_cm / (aspect or 1)

    def x(self, cm: float) -> float:
        return cm / self.width

    def y(self, cm: float) -> float:
        return cm / self.height

    def at(self, x: float, y: float) -> list[float]:
        return [self.x(x), self.y(y)]


def wall_key(a: list[float], b: list[float]) -> str:
    """The v1.60 frontend identity: midpoint on the grid and undirected angle."""
    def snap(value: float) -> float:
        return math.floor(value * CELLS + .5) / CELLS
    angle = math.atan2(b[1] - a[1], b[0] - a[0]) % math.pi
    return f"{snap((a[0] + b[0]) / 2):.6f},{snap((a[1] + b[1]) / 2):.6f}@{math.floor(angle * 1800 + .5) / 1800:.4f}"


def home(era: tuple[int, int]) -> tuple[dict, dict]:
    """One two-floor home, written the way a client of that release wrote it."""
    oblong, walls, graph = era < (1, 48), era >= (1, 60), era >= (1, 69)
    late = era >= (1, 80)
    g, u = Floor(5, 1.6 if oblong else None), Floor(10, .8 if oblong else None)
    content = "/houseplan_files" if oblong else "/api/houseplan/content"
    plan_url = content + ("/plans/ground.png" if oblong else "/plans/_/ground.png")
    ground = {
        "id": "ground", "title": "Synthetic ground", "cell_cm": 5, "view_box": [0, 0, 1, 1],
        "plan_url": plan_url,
        "settings": {"show_names": True, "room_color": "#336699", "room_opacity": .4, "fill_mode": "light"},
        "rooms": [
            {"id": "living", "name": "Synthetic living", "area": "synthetic_living", "open_to": ["hall"],
             "poly": [g.at(100, 100), g.at(500, 100), g.at(500, 400), g.at(100, 400)]},
            {"id": "kitchen", "name": "Synthetic kitchen", "settings": {"fill_mode": "temp"},
             "poly": [g.at(500, 100), g.at(800, 100), g.at(800, 400), g.at(500, 400)]},
            {"id": "hall", "name": "Synthetic hall", "open_to": ["living"],
             "poly": [g.at(100, 400), g.at(500, 400), g.at(500, 550), g.at(100, 550)]}],
        "openings": [
            {"id": "door", "type": "door", "x": g.x(500), "y": g.y(250), "angle": 90, "length": g.x(90),
             "contact": "binary_sensor.synthetic_door", "lock": "lock.synthetic_door", "flip_h": True},
            {"id": "window", "type": "window", "x": g.x(300), "y": g.y(100), "angle": 0, "length": g.x(150)}],
        "decor": [
            {"id": "line", "kind": "line", "x1": g.x(150), "y1": g.y(350), "x2": g.x(250), "y2": g.y(350),
             "color": "#112233", "width": 2.5},
            {"id": "note", "kind": "text", "x": g.x(200), "y": g.y(200), "text": "Synthetic note", "size": "l"},
            {"id": "box", "kind": "rect", "x": g.x(600), "y": g.y(150), "w": g.x(80), "h": g.y(40), "fill": True}]}
    upper = {
        "id": "upper", "title": "Synthetic upper", "cell_cm": 10, "view_box": [0, 0, 1, 1], "plan_url": None,
        "rooms": [{"id": "loft", "name": "Synthetic loft", "poly": [
            u.at(200, 200), u.at(800, 200), u.at(800, 500), u.at(500, 500), u.at(500, 700), u.at(200, 700)]}],
        "openings": [], "decor": []}
    lamp = {"id": "lamp", "binding": "device:synthetic-lamp", "name": "Synthetic lamp", "space": "ground",
            "room_id": "living", "icon": "mdi:lamp", "is_light": True, "glow_radius_cm": 250,
            "display": "ripple", "ripple_color": "#ffaa00", "ripple_size": 3, "size": 1.5, "angle": 30,
            "link": "https://example.invalid/lamp", "description": "Synthetic description",
            "pdfs": [{"name": "Manual", "url": content + "/files/lamp/manual.pdf"}]}
    robot = {"id": "robot", "binding": "entity:vacuum.synthetic", "space": "upper", "tap_action": "more-info"}
    switch = {"id": "switch", "binding": "virtual", "name": "Synthetic switch", "space": "ground",
              "controls": ["marker:lamp"]}
    settings = {"glow_radius_cm": 300, "known_devices": ["synthetic-lamp"],
                "fill_colors": {"temp_hot": {"c": "#ff0000", "a": .5}}}
    if oblong:
        ground["aspect"], upper["aspect"] = 1.6, .8
    if walls:
        # The backdrop became movable, sizes became physical, walls got their own thickness.
        ground |= {"plan_aspect": 1.6, "plan_x": g.x(60), "plan_y": g.y(-30), "plan_scale": 1.25, "plan_angle": 3}
        ground["open_spans"] = [{"a": g.at(200, 400), "b": g.at(400, 400)}]
        ground["walls"] = [{"key": wall_key(a, b), "cm": cm, "a": a, "b": b} for a, b, cm in (
            (g.at(100, 100), g.at(500, 100), 40), (g.at(500, 100), g.at(500, 400), 12))]
        ground["settings"] |= {"fill_mode": "glow", "bg_mode": "daynight", "north_deg": 45}
        ground["decor"].append({"id": "sofa", "kind": "furniture", "symbol": "sofa_2",
            "x": g.x(150), "y": g.y(120), "w": g.x(180), "h": g.y(90), "angle": 90})
        robot["vacuum"] = {"live": True, "trail": True, "calibration": {"map": [.1, 0, .2, 0, .1, .3]},
                           "segment_map": {"1": "loft"}}
        settings |= {"weather_entity": "weather.synthetic", "north_deg": 25, "bg_color": "#0a0b0c"}
    if graph:
        # Free-standing walls and columns; an unfinished outline kept as a draft.
        upper["partitions"] = [{"id": "screen", "a": u.at(350, 200), "b": u.at(350, 450), "cm": 10}]
        upper["wall_columns"] = [{"id": "post", "shape": "square", "center": u.at(650, 350), "cm": 30, "angle": 15}]
        upper["room_drafts"] = [{"id": "draft", "points": [u.at(1000, 200), u.at(1300, 200), u.at(1300, 500)],
                                 "segments": [{"cm": 20}, {"cm": 20}]}]
        upper["openings"] = [{"id": "arch", "type": "passage", "x": u.x(350), "y": u.y(300), "angle": 90,
                              "length": u.y(80), "host": {"kind": "partition", "id": "screen", "t": .4}}]
    if late:
        ground["stairs"] = [{"id": "stairs", "kind": "straight", "x": g.x(650), "y": g.y(300), "angle": 0,
                             "direction": "forward", "target_space_id": "upper", "length": g.x(200), "width": g.x(90)}]
        ground["led_strips"] = [{"id": "strip", "points": [g.at(150, 150), g.at(350, 150)], "marker": "strip_light"}]
    markers = [lamp, robot, switch]
    if late:
        markers.append({"id": "strip_light", "binding": "entity:light.synthetic_strip", "space": "ground"})
    config = {"spaces": [ground, upper], "markers": markers, "settings": settings}
    layout = {"lamp": {"s": "ground", "x": g.x(300), "y": g.y(250)},
              "rl_kitchen": {"s": "ground", "x": g.x(650), "y": g.y(200), "k": 1.2},
              "robot": {"s": "upper", "x": u.x(400), "y": u.y(600)},
              "switch": {"s": "ground", "x": g.x(120), "y": g.y(500)}}
    return config, layout


def _package(name: str, path: Path) -> None:
    package = types.ModuleType(name)
    package.__path__ = [str(path)]
    sys.modules[name] = package


def _write(path: Path, value) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")


def generate(source: Path, destination: Path, version: str) -> None:
    """Runs in its own process, with only the archived release importable."""
    era = tuple(int(part) for part in version.split("-")[0].split(".")[:2])
    # Skip the release's own __init__: nothing here needs a running Home Assistant.
    core = source / "core"
    pure = core.is_dir()
    name = "custom_components.houseplan"
    _package("custom_components", source.parent)
    _package(name, source)
    if pure:
        _package(name + ".core", core)
    base = name + (".core." if pure else ".")

    def module(name: str):
        return importlib.import_module(base + name)

    constants = importlib.import_module(name + ".const")
    validation = module("validation")
    config, layout = home(era)
    # The first exact-graph releases received a model-10 plan from their own upgrade.
    if era >= (2, 0):
        config["model_version"] = 10
    elif era >= (1, 60):
        config["model_version"] = 3
    if era >= (2, 2):
        config, layout = module("scale_migration").normalize_pair(config, layout)
    elif pure:
        from_old = module("config_migrations").migrate_pair(config, layout)
        config, layout = module("graph_write").normalize_graph_config(from_old.config), from_old.layout
    elif era >= (1, 69):
        config, _ = module("wall_segment_model").commit_wall_segment_model(config)
    config = validation.CONFIG_SCHEMA(json.loads(json.dumps(config)))
    if era == (1, 47):
        # The schema of the time dropped nothing it needed for the old canvas.
        assert all("aspect" in space for space in config["spaces"])
    layout = validation.LAYOUT_SCHEMA(json.loads(json.dumps(layout)))
    config_data, layout_data = {"config": config, "rev": 7}, {"layout": layout, "rev": 5}
    destination.mkdir(parents=True, exist_ok=True)
    for half, key, data in (("config", constants.STORAGE_CONFIG_KEY, config_data),
                            ("layout", constants.STORAGE_KEY, layout_data)):
        _write(destination / f"store-{half}.json", {"version": constants.STORAGE_VERSION,
            "minor_version": constants.STORAGE_MINOR_VERSION, "key": key, "data": data})
    if era < (1, 69):
        return  # portable export did not exist yet
    portable = module("import_export")
    portable.datetime = FixtureClock
    identity = types.SimpleNamespace(instance_id="synthetic-historical-producer",
                                     integration_version=version)
    with tempfile.TemporaryDirectory(prefix="hp-history-content-") as directory:
        root = Path(directory)
        for path, body in FILES.items():
            (root / path).parent.mkdir(parents=True, exist_ok=True)
            (root / path).write_bytes(body)
        if version == "2.1.3":
            previous = destination.parent / "v1.80.1"
            config_envelope, layout_envelope = (
                json.loads((previous / f"store-{half}.json").read_bytes()) for half in ("config", "layout")
            )
            previous_config, previous_layout = config_envelope["data"], layout_envelope["data"]
            previous_config["config"]["settings"]["weather_entity"] = None
            decoded = module("config_migrations").migrate_pair(previous_config["config"], previous_layout["layout"])
            assert decoded.config["model_version"] == 10 and all(
                "plan_graph" not in space for space in decoded.config["spaces"]
            )
            layout_envelope["data"] = {**previous_layout, "config_migration": {
                "version": 1, "steps": list(decoded.steps),
            }}
            config_envelope["data"] = {**previous_config, "config": decoded.config, "rev": previous_config["rev"] + 1}
            _write(destination / "untouched-store-config.json", config_envelope)
            _write(destination / "untouched-store-layout.json", layout_envelope)
            snapshot = {"version": 1, "config_data": config_envelope["data"], "layout_data": layout_envelope["data"]}
            original, _ = portable.create_migration_source_export(identity, snapshot,
                card_version=version, config_root=root)
            _write(destination / "untouched-original.json", original)
        for kind, space_id in (("full", None), ("space", "ground")):
            document, _ = portable.create_export(identity, config_data, layout_data, kind=kind,
                space_id=space_id, card_version=version, config_root=root)
            _write(destination / f"{kind}.json", document)
            if kind == "full" and pure:
                (destination / "full-backup.zip").unlink(missing_ok=True)
                manifest = module("backup_archive").build_archive(
                    destination / "full-backup.zip", document, root, {})
                assert manifest["complete"]


def produce(out: Path) -> dict:
    records = []
    for version, pinned in VERSIONS.items():
        ref = "v" + version
        commit = subprocess.check_output(["git", "rev-parse", ref + "^{commit}"], cwd=ROOT, text=True).strip()
        assert commit == pinned, f"{ref} moved from its pinned producer: {commit}"
        with tempfile.TemporaryDirectory(prefix="hp-history-source-") as directory:
            raw = subprocess.check_output(["git", "archive", commit, "custom_components/houseplan"], cwd=ROOT)
            with tarfile.open(fileobj=io.BytesIO(raw)) as archive:
                archive.extractall(directory, filter="data")
            subprocess.run([sys.executable, "-I", str(Path(__file__).resolve()), "--source",
                str(Path(directory) / "custom_components/houseplan"), "--version", version,
                "--out", str(out / ref)], check=True)
        for path in sorted((out / ref).iterdir()):
            records.append({"path": f"{ref}/{path.name}", "producerTag": ref, "producerCommit": commit,
                            "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    provenance = {"schema": 1, "synthetic": True, "clock": "2026-12-24T00:00:00+00:00",
                  "generator": "tools/generate_historical_producer_fixtures.py", "files": records}
    (out / "provenance.json").write_text(json.dumps(provenance, indent=1) + "\n", encoding="utf-8")
    return provenance


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--version", choices=VERSIONS)
    parser.add_argument("--out", type=Path, default=OUT)
    parser.add_argument("--check", action="store_true", help="compare with the committed files, write nothing")
    args = parser.parse_args()
    if args.source:
        generate(args.source, args.out, args.version)
    elif args.check:
        with tempfile.TemporaryDirectory(prefix="hp-history-check-") as directory:
            fresh = produce(Path(directory))
        assert fresh == json.loads((OUT / "provenance.json").read_text(encoding="utf-8")), "fixtures do not reproduce"
    else:
        produce(args.out)


if __name__ == "__main__":
    main()
