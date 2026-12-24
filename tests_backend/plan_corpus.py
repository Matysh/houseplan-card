"""Real homes of the owner, saved by past releases and made anonymous (#1979).

The measurements below read raw stored numbers only. They use no product code,
so a wrong conversion cannot agree with itself.
"""
from __future__ import annotations

import json
from math import hypot
from pathlib import Path

CORPUS = Path(__file__).resolve().parents[1] / "test/fixtures/plan-corpus"
PASSPORTS = json.loads((CORPUS / "passports.json").read_text(encoding="utf-8"))
OBSOLETE = [item["name"] for item in PASSPORTS if item["outcome"] == "obsolete_plan_format"]
ADMITTED = [item["name"] for item in PASSPORTS if item["outcome"] != "obsolete_plan_format"]
CONVERTED = [item["name"] for item in PASSPORTS if item["outcome"] == "converted"]
# One stored unit is 240 grid steps; the step had its own length before centimetres.
GRID_STEPS = 240
# Far below what a stored decimal can carry, far above float noise.
TOLERANCE_CM = 1e-6


def pair(name: str) -> tuple[dict, dict]:
    value = json.loads((CORPUS / f"{name}.json").read_text(encoding="utf-8"))
    return value["config"], value["layout"]


def document(name: str) -> dict:
    """The full export of that release, rebuilt around the stored pair."""
    from custom_components.houseplan.core.import_export import content_manifest

    config, layout = pair(name)
    return {"format": "houseplan-export", "export_version": 3, "kind": "full",
            "created_at": "2026-12-24T00:00:00Z", "source_fingerprint": "sha256:" + "0" * 64,
            "card_version": "", "integration_version": "2.2.0", "model_version": config.pop("model_version"),
            "payload": {"config": config, "layout": layout},
            "placement_manifest": [], "transfer": {},
            # Its pictures stayed at home: the list is honest, the files are missing.
            "content_manifest": content_manifest(config, Path("/nonexistent"))}


def _area(points: list) -> float:
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(points, points[1:] + points[:1], strict=True))) / 2


def physical(config: dict, layout: dict) -> dict[tuple, tuple]:
    """Every drawn thing and every device by identity, in centimetres of the real home."""
    measured: dict[tuple, tuple] = {}
    steps = {space["id"]: GRID_STEPS * space["cell_cm"] for space in config["spaces"]}
    for space in config["spaces"]:
        floor, cm = space["id"], steps[space["id"]]
        for room in space.get("rooms", []):
            points = [[x * cm, y * cm] for x, y in room["poly"]]
            xs, ys = zip(*points, strict=True)
            # Square metres: a millimetre on a long wall must not hide in a big number.
            measured[floor, "room", room["id"]] = (_area(points) / 1e4, min(xs), min(ys), max(xs), max(ys))
        for kind in ("wall_segments", "partitions"):
            for wall in space.get(kind, []):
                (ax, ay), (bx, by) = wall["a"], wall["b"]
                measured[floor, kind, wall["id"]] = (hypot(bx - ax, by - ay) * cm, ax * cm, ay * cm, bx * cm, by * cm)
        for opening in space.get("openings", []):
            measured[floor, "opening", opening["id"]] = tuple(opening[key] * cm for key in ("length", "x", "y"))
        for stair in space.get("stairs", []):
            measured[floor, "stair", stair["id"]] = tuple(
                stair[key] * cm for key in ("length", "width", "radius", "x", "y") if key in stair)
        for shape in space.get("decor", []):
            measured[floor, "decor", shape["id"]] = tuple(
                shape[key] * cm for key in ("x", "y", "w", "h", "x1", "y1", "x2", "y2") if key in shape)
    for name, place in layout.items():
        # A device kept from a removed floor has no scale to be measured in.
        if place.get("s") in steps:
            measured[place["s"], "position", name] = (place["x"] * steps[place["s"]], place["y"] * steps[place["s"]])
    return measured


def differences(before: dict, after: dict) -> list:
    lost = [("lost" if key in before else "new", key) for key in sorted(before.keys() ^ after.keys())]
    return lost + [(key, before[key], after[key]) for key in before.keys() & after.keys()
                   if len(before[key]) != len(after[key])
                   or any(abs(a - b) > TOLERANCE_CM for a, b in zip(before[key], after[key], strict=True))]


def counts(config: dict) -> list:
    return [[space["id"], *(len(space.get(key) or []) for key in ("rooms", "wall_segments", "openings"))]
            for space in config["spaces"]] + [len(config["markers"])]
