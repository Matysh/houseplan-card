"""A corpus snapshot never publishes a private word of the owner's home (#1979)."""
from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import plan_corpus as corpus
import pytest

SPEC = importlib.util.spec_from_file_location(
    "plan_corpus_snapshot", Path(__file__).resolve().parents[1] / "scripts/plan_corpus_snapshot.py")
tool = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(tool)


def home(**room_settings) -> dict:
    return {"spaces": [{"id": "floor", "title": "Dacha", "rooms": [
        {"id": "r1", "name": "Masha", "area": "masha_room", "settings": room_settings}]}],
        "markers": [{"id": "lg_light.masha", "binding": "entity:light.masha", "name": "Night light",
                     "link": "https://shop.example/lamp", "controls": ["light.masha"]}], "settings": {}}


def test_room_sensors_and_every_name_are_replaced_together():
    config, layout = tool.anonymise(
        home(temp_source="sensor.masha_temperature", hum_source="sensor.masha_humidity", co2_source="sensor.masha_co2",
             fill_mode="custom", custom_fill={"c": "#aabbcc", "a": 1}),
        {"lg_light.masha": {"s": "floor", "x": .1, "y": .2}})
    text = json.dumps([config, layout]).lower()
    assert not [word for word in ("masha", "dacha", "night light", "shop.example") if word in text]
    room, marker = config["spaces"][0]["rooms"][0], config["markers"][0]
    assert {room["settings"][key].split("_")[0] for key in ("temp_source", "hum_source", "co2_source")} == {"sensor.entity"}
    assert room["settings"]["custom_fill"] == {"c": "#aabbcc", "a": 1} and room["id"] == "r1"
    # One thing keeps one name everywhere, or the plan would lose its links.
    assert list(layout) == [marker["id"]] == ["lg_" + marker["controls"][0]]
    assert marker["binding"] == "entity:" + marker["controls"][0]


@pytest.mark.parametrize("place", ["room settings", "graph", "marker", "plan settings", "position"])
def test_a_text_field_without_a_rule_stops_the_snapshot(place):
    config, layout = home(), {"v_abcdef": {"s": "floor", "x": .1, "y": .2}}
    target = {"room settings": config["spaces"][0]["rooms"][0]["settings"],
              "graph": config["spaces"][0].setdefault("plan_graph", {}), "marker": config["markers"][0],
              "plan settings": config["settings"], "position": layout["v_abcdef"]}[place]
    target["future_note"] = "Masha's window"
    with pytest.raises(ValueError, match="no rule for"):
        tool.anonymise(config, layout)


@pytest.mark.parametrize("name", [item["name"] for item in corpus.PASSPORTS])
def test_published_snapshots_hold_only_numbered_names(name):
    config, layout = corpus.pair(name)
    # The rules that made the file still accept every field of it.
    tool.anonymise(config, layout)
    for space in config["spaces"]:
        assert space["title"].startswith("Floor ")
        assert all(room["name"].startswith("Room ") for room in space["rooms"])
    text = (corpus.CORPUS / f"{name}.json").read_text(encoding="utf-8")
    assert text.isascii() and "http" not in text and "houseplan_files" not in text
