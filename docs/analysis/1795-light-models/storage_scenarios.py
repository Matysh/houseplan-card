"""python storage_scenarios.py — compares two ways to store the chosen appearance.

FORMS   each form keeps its own `active` (the strip as today, the model in
        decor.light = {"marker": id, "active": bool}); no active form = icon.
MARKER  marker.representation = "icon" | "strip" | "model"; strip.active is a
        mirror for clients that do not know the field.

Every write goes through the real server CONFIG_SCHEMA and the real
preserve_led_strips. Only the functions named prototype_* are new.
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3]))
from custom_components.houseplan.core.furniture_catalog import CatalogError, encode, parse_manifest  # noqa: E402
from custom_components.houseplan.core.led_strips import preserve_led_strips  # noqa: E402
from custom_components.houseplan.core.space_copy import space_copy_candidate  # noqa: E402
from custom_components.houseplan.core.validation import CONFIG_SCHEMA  # noqa: E402

LAMP = "lamp"
POINTS = [[.2, .2], [.6, .2], [.6, .5]]
BODY = {"id": "model", "kind": "furniture", "symbol": "light_orbit", "x": .4, "y": .4, "w": .1, "h": .1,
        "angle": 30, "height_cm": 84, "elevation_cm": 196}


def plan(strip=None, body=None, markers=(LAMP,)):
    space = {"id": "floor", "title": "Floor", "view_box": [0, 0, 1, 1], "rooms": [], "wall_segments": [],
             "decor": [copy.deepcopy(body)] if body else []}
    if strip:
        space["led_strips"] = [{"id": "strip", "points": copy.deepcopy(POINTS), **strip}]
    other = {"id": "attic", "title": "Attic", "view_box": [0, 0, 1, 1], "rooms": [], "wall_segments": [], "decor": []}
    return {"spaces": [space, other], "settings": {}, "markers": [
        {"id": m, "binding": f"entity:light.{m}", "space": "floor", "is_light": True, "height_cm": 210} for m in markers]}


def forms(config, marker):
    strips = [s for sp in config["spaces"] for s in sp.get("led_strips") or [] if s.get("marker") == marker]
    models = [d for sp in config["spaces"] for d in sp["decor"] if (d.get("light") or {}).get("marker") == marker]
    return strips, models


def strip_on(row):
    return row.get("active") is not False


# -- reading ---------------------------------------------------------------
def forms_view(config, marker=LAMP):
    strips, models = forms(config, marker)
    if any(m["light"].get("active") for m in models):
        return "model"
    return "strip" if any(map(strip_on, strips)) else "icon"


def marker_view(config, marker=LAMP):
    row = next(m for m in config["markers"] if m["id"] == marker)
    strips, models = forms(config, marker)
    choice = row.get("representation")
    if choice == "model" and models or choice == "icon":
        return choice
    return "strip" if any(map(strip_on, strips)) else "icon"


def old_view(config, marker=LAMP):
    """A released client: only strips; the model is decor for it."""
    return "strip" if any(map(strip_on, forms(config, marker)[0])) else "icon"


# -- writing ---------------------------------------------------------------
def choose(config, target, variant, marker=LAMP):
    out = copy.deepcopy(config)
    strips, models = forms(out, marker)
    for row in strips:
        row["active"] = target == "strip"
    if variant == "forms":
        for row in models:
            row["light"]["active"] = target == "model"
    else:
        next(m for m in out["markers"] if m["id"] == marker)["representation"] = target
    return out


def prototype_normalize(config, previous, variant):
    """One active form per marker. The form this write switched on wins."""
    live = {m["id"]: m for m in config["markers"] if not m.get("removed")}
    before = {}
    for space in (previous or {}).get("spaces", []):
        for row in space.get("led_strips") or []:
            before["strip", row["id"]] = strip_on(row)
    taken = set()
    for space in config["spaces"]:
        for item in space["decor"]:
            link = item.get("light")
            if not link:
                continue
            owner = live.get(link["marker"])
            if owner is None or link["marker"] in taken or owner.get("space") not in (None, "", space["id"]):
                del item["light"]  # deleted device, second copy or foreign space: ordinary decor again
            else:
                taken.add(link["marker"])
    for marker, row in live.items():
        strips, models = forms(config, marker)
        if variant == "forms":
            if models and models[0]["light"].get("active") and any(map(strip_on, strips)):
                switched = any(strip_on(s) and not before.get(("strip", s["id"]), False) for s in strips)
                if switched:
                    models[0]["light"]["active"] = False
                else:
                    for strip in strips:
                        strip["active"] = False
        elif row.get("representation"):
            now = any(map(strip_on, strips))
            old = any(before.get(("strip", s["id"]), False) for s in strips)
            old_row = next((m for m in (previous or {}).get("markers", []) if m["id"] == marker), {})
            if old_row.get("representation") == row["representation"] and now != old:
                row["representation"] = "strip" if now else "icon"
            for strip in strips:
                strip["active"] = row["representation"] == "strip"
    return config


def save(config, previous, variant):
    candidate = copy.deepcopy(config)
    preserve_led_strips(candidate, previous)
    return CONFIG_SCHEMA(prototype_normalize(CONFIG_SCHEMA(candidate), previous, variant))


VIEW = {"forms": forms_view, "marker": marker_view}


def linked(active_strip=False, active_model=False):
    return plan({"marker": LAMP, "active": active_strip},
                {**BODY, "light": {"marker": LAMP, "active": active_model}})


def shapes(config):
    strips, models = forms(config, LAMP)
    marker = next(m for m in config["markers"] if m["id"] == LAMP)
    return json.dumps([[s["points"] for s in strips],
                       [{k: v for k, v in m.items() if k != "light"} for m in models], marker["height_cm"]], sort_keys=True)


def run():
    result = {}

    def check(name, fact):
        result[name] = fact

    for variant in ("forms", "marker"):
        view = VIEW[variant]
        state = save(linked(), None, variant)
        origin, trail, kept, single = shapes(state), [view(state)], True, True
        for step in ("strip", "model", "strip", "icon", "model", "icon"):
            before, state = state, save(choose(state, step, variant), state, variant)
            trail.append(view(state))
            kept &= shapes(state) == origin
            strips, models = forms(state, LAMP)
            single &= not (any(map(strip_on, strips)) and view(state) == "model")
        check(f"{variant}: walk", trail)
        check(f"{variant}: vertices, transform and height kept", kept)
        check(f"{variant}: never two at once", single)

        # Undo of one switch is the previous document, one command.
        first = save(linked(True), None, variant)
        then = save(choose(first, "model", variant), first, variant)
        check(f"{variant}: undo restores strip", view(save(first, then, variant)))

        # A released client on the same plan: knows strips only.
        on_model = save(choose(linked(), "model", variant), None, variant)
        check(f"{variant}: model as an old client sees it", old_view(on_model))
        old = copy.deepcopy(on_model)
        forms(old, LAMP)[0][0]["active"] = True
        check(f"{variant}: old client switches strip on", view(save(old, on_model, variant)))
        raw = CONFIG_SCHEMA(copy.deepcopy(old))
        check(f"{variant}: same write on a server without the rule",
              {"new client": view(raw), "old client": old_view(raw)})
        on_strip = save(choose(linked(), "strip", variant), None, variant)
        old = copy.deepcopy(on_strip)
        forms(old, LAMP)[0][0]["active"] = False
        check(f"{variant}: old client switches strip off", view(save(old, on_strip, variant)))
        raw = CONFIG_SCHEMA(copy.deepcopy(old))
        check(f"{variant}: switch-off on a server without the rule",
              {"new client": view(raw), "old client": old_view(raw)})
        pre780 = copy.deepcopy(on_model)
        del pre780["spaces"][0]["led_strips"]
        after = save(pre780, on_model, variant)
        check(f"{variant}: pre-#780 client saves", [view(after), shapes(after) == shapes(on_model)])

        # Deleting the device leaves both shapes, unbound and separate.
        gone = copy.deepcopy(on_model)
        gone["markers"] = []
        after = save(gone, on_model, variant)
        space = after["spaces"][0]
        check(f"{variant}: device deleted", {"strip": [space["led_strips"][0]["marker"], space["led_strips"][0]["active"]],
                                             "model": "decor" if "light" not in space["decor"][0] else "linked"})
        # Paste of a linked model (an old client copies unknown fields).
        pasted = copy.deepcopy(on_model)
        pasted["spaces"][0]["decor"].append({**copy.deepcopy(pasted["spaces"][0]["decor"][0]), "id": "copy", "x": .7})
        after = save(pasted, on_model, variant)
        check(f"{variant}: pasted copy", [("light" in d) for d in after["spaces"][0]["decor"]])
        # Model dragged/copied to another space while the device stays.
        moved = copy.deepcopy(on_model)
        moved["spaces"][1]["decor"].append(moved["spaces"][0]["decor"].pop())
        after = save(moved, on_model, variant)
        check(f"{variant}: model in another space", ["light" in after["spaces"][1]["decor"][0], view(after)])

    old_plans = {"active strip": plan({"marker": LAMP, "active": True}), "missing active": plan({"marker": LAMP}),
                 "hidden shape": plan({"marker": LAMP, "active": False}), "unbound strip": plan({"marker": None}),
                 "icon only": plan(), "catalog lamp as decor": plan(None, BODY)}
    for name, config in old_plans.items():
        stored = CONFIG_SCHEMA(copy.deepcopy(config))
        after = {v: save(stored, stored, v) for v in VIEW}
        check(f"old plan, {name}", {"was": old_view(stored), **{v: VIEW[v](after[v]) for v in VIEW},
                                    "bytes unchanged": all(a == stored for a in after.values())})

    both = plan({"marker": LAMP}, {**BODY, "light": {"marker": LAMP, "active": True}})
    check("damaged file with two active forms", {v: VIEW[v](save(both, None, v)) for v in VIEW})
    source = CONFIG_SCHEMA(plan({"marker": LAMP, "active": False}, {**BODY, "light": {"marker": LAMP, "active": True}}))
    copied = space_copy_candidate(source, "floor", "Copy", "x1", furniture=True, decor=True)
    raw = next(s for s in copied["spaces"] if s["title"] == "Copy")["decor"][0]
    after = save(copied, source, "forms")
    check("copied space", {"released copy repeats the link": "light" in raw,
                           "after the rule": [["light" in d for d in s["decor"]] for s in after["spaces"]], "original": forms_view(after)})
    return result


def manifests(path):
    """Does a released server accept the optional `light` field? And a bad one?"""
    base = json.loads(Path(path).read_text())
    base["items"]["light_orbit"]["light"] = {"mount": {"at": "ceiling", "point": [0, .84, 0]}, "source": [0, .14, 0]}
    try:
        parse_manifest(encode(base))
        first = "accepted"
    except CatalogError as error:
        first = f"refused: {error}"
    base["features"] = ["material-finishes", "light-fixtures"]
    try:
        parse_manifest(encode(base))
        second = "accepted"
    except CatalogError as error:
        second = f"refused: {error}"
    return {"optional light field": first, "new entry in features": second}


if __name__ == "__main__":
    out = run()
    if len(sys.argv) > 1:
        out["released parse_manifest"] = manifests(sys.argv[1])
    print(json.dumps(out, ensure_ascii=False, indent=1))
