"""Turn a full House Plan export into an anonymous migration corpus snapshot (#1979).

Every string must match a rule below. An unknown field stops the script: a new
field needs a decision before it may reach the public repository.

    python scripts/plan_corpus_snapshot.py EXPORT.json|EXPORT.zip NAME GROUP

The original that an upgrade kept (`export/create` with `migration_source`) does
not state the release that saved it. Pass `unknown` as the fourth argument.
"""
from __future__ import annotations

import hashlib
import json
import re
import sys
import zipfile
from pathlib import Path
from typing import Any

CORPUS = Path(__file__).parents[1] / "test/fixtures/plan-corpus"
GROUPS = ("obsolete", "grid", "current")

# Private content that no migration reads: names of things, links, files, places.
DROP = {
    "cfg.markers[].description", "cfg.markers[].link", "cfg.markers[].model", "cfg.markers[].pdfs",
    "cfg.settings.exclude_integrations", "cfg.settings.north_deg", "cfg.spaces[].settings.north_deg", "cfg.settings.summary_panel",
}
# Fixed words, colours, numbers and generated geometry ids stay as they are.
KEEP = [re.compile(pattern + r"\Z") for pattern in (
    r"cfg\.markers\[\]\.(alert_sources\[\]\.(id|level|operator|type)|display|icon|ripple_color|room_id|space|tap_action"
    r"|state_source\.active_states\[\]|value_badge\.position|(value_badge\.source|value_source)\.kind|glow_color\.c)",
    r"cfg\.settings\.(bg_color|bg_mode|show_device_battery|sun_ray_origin|decor_default_style\.(color|fill_color)"
    r"|external_screens\.screens\[\]\.(hidden_devices|space|summary)|fill_colors\.\w+\.c)",
    r"cfg\.spaces\[\]\.(id|zero_wall_style)",
    r"cfg\.spaces\[\]\.decor\[\]\.(color|fill_color|id|kind|symbol|material_(colors|modes)\.\*)",
    r"cfg\.spaces\[\]\.openings\[\]\.(id|type|host\.(id|kind|tq\[\])|opening_features\.(manual|mechanism|side"
    r"|leaves\[\]\.(hinge|id|manual|shade\.manual)))",
    r"cfg\.spaces\[\]\.(led_strips|partitions|wall_segments|wall_columns)\[\]\.(id|shape)",
    r"cfg\.spaces\[\]\.plan_graph\.(nodes\[\]\.(id|p\[\])|edges\[\]\.(id|kind|from|to)"
    r"|rooms\[\]\.(room|edges\[\]\.(id|kind))|dependencies\[\]\.(kind|node|parameters\[\]\[\]|refs\[\]\.(from|to)))",
    r"cfg\.spaces\[\]\.roof_windows\[\]\.(appearance|id|room_id)",
    r"cfg\.spaces\[\]\.rooms\[\]\.(id|wall_ids\[\]|settings\.(fill_mode|(custom_fill|name_color)\.c))",
    r"cfg\.spaces\[\]\.settings\.(background_images\.mode|bg_color|bg_mode|fill_mode|lower_walls_3d|room_color|\w+\.c)",
    r"cfg\.spaces\[\]\.stairs\[\]\.(color|direction|fill_color|id|kind|target_space_id)",
    r"cfg\.spaces\[\]\.walls\[\]\.key",
    r"layout\.\*\.(s|contact_basis\.at\.s)",
)]
# Text that a person typed becomes a numbered word.
LABELS = {
    "cfg.markers[].name": "Device", "cfg.markers[].area": "area", "cfg.settings.marker_area_snapshot.*.area": "area",
    "cfg.spaces[].rooms[].area": "area", "cfg.spaces[].rooms[].name": "Room", "cfg.spaces[].title": "Floor",
    "cfg.spaces[].decor[].name": "Model", "cfg.spaces[].decor[].text": "Text",
}
ENTITIES = re.compile(r"cfg\.markers\[\]\.(alert_sources\[\]\.entity_id|tap_target|toggle_entity|vacuum\.source"
    r"|(state_source|value_badge\.source|value_source)\.entity_id)"
    r"|cfg\.spaces\[\]\.openings\[\]\.(contact|lock|opening_features\.leaves\[\]\.shade\.contact)"
    r"|cfg\.spaces\[\]\.rooms\[\]\.settings\.(temp|hum|co2)_source")
REFERENCES = {
    "cfg.markers[].id", "cfg.markers[].binding", "cfg.markers[].controls[]", "cfg.settings.known_devices[]",
    "cfg.settings.new_device_ids[]", "cfg.settings.marker_area_snapshot.*.binding", "cfg.spaces[].led_strips[].marker",
}
ASSETS = re.compile(r"cfg\.spaces\[\]\.(decor\[\]\.asset_id|settings\.background_images\.(all|day|night))")
KEYED = {"layout", "cfg.settings.marker_area_snapshot"}
OWN_KEYS = re.compile(r"cfg\.markers\[\]\.vacuum\.calibration|cfg\.spaces\[\]\.decor\[\]\.material_(colors|modes)")
ENTITY = re.compile(r"[a-z_]+\.[a-z0-9_]+\Z")
ROOM_LABEL = re.compile(r"rl_(room_)?[a-z0-9_-]+\Z")
GENERATED = re.compile(r"(marker_)?v_[a-z0-9]{6,12}(_[0-9a-f]{8})?\Z")


class Anonymiser:
    """One snapshot; the same private word always gets the same replacement."""

    def __init__(self) -> None:
        self.words: dict[tuple[str, str], str] = {}

    def _number(self, kind: str, value: str) -> int:
        known = self.words.setdefault((kind, value), str(sum(key[0] == kind for key in self.words) + 1))
        return int(known)

    def entity(self, value: str) -> str:
        if not ENTITY.match(value):
            raise ValueError("not an entity reference")
        return f"{value.partition('.')[0]}.entity_{self._number('entity', value)}"

    def reference(self, value: str) -> str:
        """A marker id, a binding or a control; all three name the same things."""
        for prefix in ("device:", "entity:", "marker:", "lg_", "grp_"):
            if value.startswith(prefix):
                return prefix + self.reference(value.removeprefix(prefix))
        if value == "virtual" or GENERATED.match(value):
            return value
        if ENTITY.match(value):
            return self.entity(value)
        return hashlib.md5(f"device {self._number('device', value)}".encode(), usedforsecurity=False).hexdigest()

    def text(self, path: str, value: str) -> str:
        if any(pattern.match(path) for pattern in KEEP):
            return value
        if kind := LABELS.get(path):
            return f"{kind}_{self._number(kind, value)}" if kind == "area" else f"{kind} {self._number(kind, value)}"
        if path in REFERENCES:
            return self.reference(value)
        if ENTITIES.fullmatch(path):
            return self.entity(value)
        if ASSETS.fullmatch(path):
            return hashlib.sha256(f"asset {self._number('asset', value)}".encode()).hexdigest()
        raise ValueError(f"no rule for {path}")

    def key(self, path: str, key: str) -> str:
        if path in KEYED:
            return key if ROOM_LABEL.match(key) else self.reference(key)
        if OWN_KEYS.fullmatch(path) or re.fullmatch(r"[a-z][a-z0-9_]{0,40}", key):
            return key
        raise ValueError(f"no rule for a key of {path}")

    def value(self, value: Any, path: str) -> Any:
        if isinstance(value, dict):
            star = path in KEYED or OWN_KEYS.fullmatch(path)
            children = {key: f"{path}.{'*' if star else key}" for key in value}
            return {self.key(path, key): self.value(item, children[key])
                    for key, item in value.items() if children[key] not in DROP}
        if isinstance(value, list):
            return [self.value(item, f"{path}[]") for item in value]
        return self.text(path, value) if isinstance(value, str) else value


def anonymise(config: dict, layout: dict) -> tuple[dict, dict]:
    names = Anonymiser()
    return names.value(config, "cfg"), names.value(layout, "layout")


def read_export(path: Path) -> dict:
    if path.suffix == ".zip":
        with zipfile.ZipFile(path) as archive:
            return json.loads(archive.read("document.json"))
    return json.loads(path.read_text(encoding="utf-8"))


def passport(name: str, group: str, document: dict, body: bytes, config: dict, layout: dict, *, kept: bool) -> dict:
    count = lambda space, key: len(space.get(key) or [])  # noqa: E731
    return {
        "name": name, "group": group,
        "outcome": {"obsolete": "obsolete_plan_format", "grid": "converted", "current": "unchanged"}[group],
        "source": "original kept by the graph upgrade" if kept else "full export",
        "houseplan": None if kept else document["integration_version"],
        "date": None if kept else document["created_at"][:10],
        "model_version": document["model_version"], "sha256": hashlib.sha256(body).hexdigest(),
        "markers": len(config["markers"]), "positions": len(layout),
        "floors": [{"id": space["id"], "cell_cm": space.get("cell_cm"),
                    "coordinate_version": space.get("coordinate_version"), "plan_graph": "plan_graph" in space,
                    "rooms": count(space, "rooms"), "walls": count(space, "wall_segments"),
                    "openings": count(space, "openings")} for space in config["spaces"]],
    }


def snapshot(document: dict, name: str, group: str, *, kept: bool = False) -> tuple[bytes, dict]:
    if document.get("kind") != "full" or group not in GROUPS:
        raise ValueError("a snapshot is one full export in a known group")
    config, layout = anonymise(document["payload"]["config"], document["payload"]["layout"])
    # The export keeps the model in its envelope; the store keeps it in the plan.
    config["model_version"] = document["model_version"]
    body = json.dumps({"config": config, "layout": layout}, ensure_ascii=False, separators=(",", ":")).encode() + b"\n"
    return body, passport(name, group, document, body, config, layout, kept=kept)


def main(source: str, name: str, group: str, release: str = "") -> None:
    target, index = CORPUS / f"{name}.json", CORPUS / "passports.json"
    passports = json.loads(index.read_text(encoding="utf-8")) if index.exists() else []
    if target.exists() or any(item["name"] == name for item in passports):
        raise SystemExit("existing snapshots are never rewritten")
    body, record = snapshot(read_export(Path(source)), name, group, kept=release == "unknown")
    CORPUS.mkdir(parents=True, exist_ok=True)
    target.write_bytes(body)
    passports = sorted([*passports, record], key=lambda item: (GROUPS.index(item["group"]), item["date"] or "~", item["name"]))
    index.write_text(json.dumps(passports, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{name}: {len(body)} bytes, {record['markers']} markers, {len(record['floors'])} spaces")


if __name__ == "__main__":
    main(*sys.argv[1:])
