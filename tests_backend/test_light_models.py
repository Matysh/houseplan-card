"""#1778: catalog lamps that represent a device — schema, write path, transfer rules."""
from __future__ import annotations

import copy
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
import voluptuous as vol

from custom_components.houseplan.core import light_models as lm
from custom_components.houseplan.core import validation as v
from custom_components.houseplan.core.import_export import (
    build_space_merge,
    create_export,
    parse_document,
)
from custom_components.houseplan.core.marker_height import (
    validate_marker_height_changes,
)
from custom_components.houseplan.marker_copy import marker_copy_candidate
from custom_components.houseplan.marker_history import (
    HistoryError,
    MarkerHistory,
    delete_candidate,
)
from tests_backend.test_led_strips import _config, _old_writer, _strip


def _lamp(item_id="lamp-1", marker="lamp", active=True, **extra) -> dict:
    item = {"id": item_id, "kind": "furniture", "symbol": "light_table", "x": .2, "y": .2, "w": .1, "h": .1,
            "elevation_auto": True, **extra}
    if marker is not None:
        item["light"] = {"marker": marker, "active": active}
    return item


def _plan(*items, strips=None, markers=None, extra_spaces=()) -> dict:
    config = _config(strips, markers, extra_spaces=extra_spaces)
    config["spaces"][0]["decor"] = list(items)
    return config


def _check(config: dict) -> dict:
    return v.CONFIG_SCHEMA(copy.deepcopy(config))


def _write(candidate: dict, previous: dict) -> dict:
    return _check(v.prepare_ordinary_summary_candidate(copy.deepcopy(candidate), previous, set(), v.CONFIG_SCHEMA))


def _links(config: dict, space: int = 0) -> dict:
    return {item["id"]: item.get("light") for item in config["spaces"][space].get("decor", [])}


# ---------- schema ----------

def test_link_and_height_rule_are_stored_exactly() -> None:
    item = _check(_plan(_lamp()))["spaces"][0]["decor"][0]
    assert item["light"] == {"marker": "lamp", "active": True}
    assert item["elevation_auto"] is True and "elevation_cm" not in item


@pytest.mark.parametrize("light", [
    None, "lamp", {}, {"marker": "lamp"}, {"marker": "", "active": True},
    {"marker": "x" * (lm.LED_MARKER_MAX + 1), "active": True}, {"marker": 3, "active": True}, {"marker": "lamp", "active": 1},
    {"marker": "lamp", "active": None},
])
def test_malformed_link_is_refused(light) -> None:
    with pytest.raises(vol.Invalid):
        _check(_plan({**_lamp(marker=None), "light": light}))


@pytest.mark.parametrize("value", [False, None, 1, "true"])
def test_height_rule_accepts_only_true(value) -> None:
    with pytest.raises(vol.Invalid):
        _check(_plan({**_lamp(), "elevation_auto": value}))


@pytest.mark.parametrize("extra", [{"light": {"marker": "lamp", "active": True}}, {"elevation_auto": True}])
def test_only_furniture_represents_a_light(extra) -> None:
    with pytest.raises(vol.Invalid):
        _check(_plan({"id": "r", "kind": "rect", "x": 0, "y": 0, "w": .1, "h": .1, **extra}))


@pytest.mark.parametrize("light", [{"marker": "lamp", "active": True}, {"marker": "missing", "active": False, "later": 1}])
def test_a_link_of_an_uploaded_model_from_a_later_version_is_kept_and_ignored(light) -> None:
    model = {"id": "m", "kind": "model3d", "asset_id": "a" * 64, "name": "Chandelier", "x": .1, "y": .1, "w": .1, "h": .1,
             "height_cm": 40, "elevation_cm": 200, "light": light}
    stored = _check(_plan(model, _lamp()))
    assert _links(stored) == {"m": light, "lamp-1": {"marker": "lamp", "active": True}}
    assert [item["id"] for _space, item in lm.iter_light_models(stored)] == ["lamp-1"]
    changed = copy.deepcopy(stored)
    changed["spaces"][0]["decor"][0]["x"] = .3
    assert _write(changed, stored)["spaces"][0]["decor"][0] == {**stored["spaces"][0]["decor"][0], "x": .3}
    with pytest.raises(vol.Invalid):
        _check(_plan({**model, "elevation_auto": True}))


def test_a_plan_without_models_is_unchanged() -> None:
    plan = _check(_plan(_lamp(marker=None)))
    assert _check(plan) == plan
    assert "light" not in plan["spaces"][0]["decor"][0]


# ---------- step B: no previous plan ----------

@pytest.mark.parametrize("marker", ["missing", "gone"])
def test_a_broken_link_goes_and_the_item_stays(marker) -> None:
    markers = [{"id": "lamp", "binding": "virtual", "space": "ground"},
               {"id": "gone", "binding": "virtual", "space": "ground", "removed": True}]
    item = _check(_plan(_lamp(marker=marker), markers=markers))["spaces"][0]["decor"][0]
    assert item == {key: value for key, value in _lamp().items() if key != "light"} | {
        key: item[key] for key in ("x", "y", "w", "h")}


def test_a_foreign_item_that_comes_first_does_not_take_the_link() -> None:
    plan = _plan(_lamp("foreign"), extra_spaces=("upper",),
                 markers=[{"id": "lamp", "binding": "virtual", "space": "upper"}])
    plan["spaces"][1]["decor"] = [_lamp("right"), _lamp("repeat")]
    checked = _check(plan)
    assert _links(checked) == {"foreign": None}
    assert _links(checked, 1) == {"right": {"marker": "lamp", "active": True}, "repeat": None}


def test_an_empty_marker_space_is_set_once() -> None:
    plan = _plan(_lamp("first"), extra_spaces=("upper",), markers=[{"id": "lamp", "binding": "virtual"}])
    plan["spaces"][1]["decor"] = [_lamp("second")]
    checked = _check(plan)
    assert checked["markers"][0]["space"] == "ground"
    assert _links(checked)["first"] and _links(checked, 1) == {"second": None}


def test_two_active_forms_without_a_previous_plan_keep_the_strip() -> None:
    checked = _check(_plan(_lamp(), strips=[_strip()]))
    assert _links(checked)["lamp-1"] == {"marker": "lamp", "active": False}
    assert checked["spaces"][0]["led_strips"][0].get("active") is not False


# ---------- step A: what this write changed ----------

def test_strip_to_model_wins_when_the_writer_forgot_to_hide_the_strip() -> None:
    previous = _check(_plan(_lamp(active=False), strips=[_strip()]))
    candidate = copy.deepcopy(previous)
    candidate["spaces"][0]["decor"][0]["light"]["active"] = True
    saved = _write(candidate, previous)
    assert _links(saved)["lamp-1"]["active"] is True
    strip = saved["spaces"][0]["led_strips"][0]
    assert strip["active"] is False and strip["marker"] == "lamp"


def test_model_to_strip_by_an_older_card_hides_the_model() -> None:
    previous = _check(_plan(_lamp(), strips=[_strip(active=False)]))
    candidate = copy.deepcopy(previous)
    candidate["spaces"][0]["led_strips"][0]["active"] = True
    saved = _write(candidate, previous)
    assert _links(saved)["lamp-1"]["active"] is False
    assert saved["spaces"][0]["led_strips"][0]["active"] is True


def test_of_two_copies_the_stored_owner_keeps_the_link() -> None:
    previous = _check(_plan(_lamp()))
    candidate = copy.deepcopy(previous)
    candidate["spaces"][0]["decor"].insert(0, {**copy.deepcopy(candidate["spaces"][0]["decor"][0]), "id": "copy"})
    assert _links(_write(candidate, previous)) == {"copy": None, "lamp-1": {"marker": "lamp", "active": True}}


def test_an_old_tab_without_strips_does_not_lose_the_shown_model() -> None:
    previous = _check(_plan(_lamp(), strips=[_strip(active=False)]))
    saved = _write(_old_writer(previous), previous)
    assert _links(saved)["lamp-1"]["active"] is True
    assert saved["spaces"][0]["led_strips"][0]["active"] is False


def test_changes_made_by_the_server_are_reported() -> None:
    sent = _plan(_lamp(), _lamp("repeat"), strips=[_strip()])
    links = lm.light_model_links(sent)
    assert lm.light_model_changes(links, _check(sent)) == 2
    kept = _check(_plan(_lamp()))
    assert lm.light_model_changes(lm.light_model_links(kept), kept) == 0


# ---------- height ----------

def test_a_model_keeps_an_icon_height_above_a_lowered_wall() -> None:
    markers = [{"id": "lamp", "binding": "virtual", "space": "ground", "height_cm": 250}]
    previous = _check(_plan(_lamp(), markers=markers))
    lowered = copy.deepcopy(previous)
    lowered["spaces"][0].setdefault("settings", {})["wall_section_height_cm"] = 100
    validate_marker_height_changes(lowered, previous)
    back = copy.deepcopy(lowered)
    back["spaces"][0]["decor"][0]["light"]["active"] = False
    validate_marker_height_changes(back, lowered)
    raised = copy.deepcopy(back)
    raised["markers"][0]["height_cm"] = 260
    with pytest.raises(vol.Invalid):
        validate_marker_height_changes(raised, back)


def test_a_rebound_model_takes_its_icon_height_along() -> None:
    markers = [{"id": "lamp", "binding": "virtual", "space": "ground", "height_cm": 120}]
    previous = _check(_plan(_lamp(), markers=markers))
    previous["spaces"][0].setdefault("settings", {})["wall_section_height_cm"] = 100

    def rebound(height: float, *, active: bool = True, item: str | None = None) -> dict:
        config = copy.deepcopy(previous)
        config["markers"][0].update(id="d_new", binding="entity:light.kitchen", height_cm=height)
        lamp = config["spaces"][0]["decor"][0]
        lamp["light"] = {"marker": "d_new", "active": active}
        if item:
            lamp["id"] = item
        return config

    validate_marker_height_changes(rebound(120), previous)
    # A new value, a shown icon and another item are authored now, so the limit applies.
    for config in (rebound(121), rebound(120, active=False), rebound(120, item="other")):
        with pytest.raises(vol.Invalid):
            validate_marker_height_changes(config, previous)


# ---------- device copy ----------

def _copy(config, position=None):
    marker = {"id": "v_copy", "binding": "virtual", "space": "ground", "is_light": True, "height_cm": 12}
    return marker_copy_candidate(config, {}, "lamp", "entity:light.kitchen", marker,
                                 position or {"s": "ground", "x": 2, "y": 3}, set())[0]


def test_device_copy_repeats_the_shown_model_at_its_position() -> None:
    source = _check(_plan(_lamp(elevation_cm=70, angle=30), strips=[_strip(active=False)]))
    copied = _check(_copy(source))
    original, replica = copied["spaces"][0]["decor"]
    assert original == source["spaces"][0]["decor"][0]
    assert replica["id"].startswith("lamp-copy-") and replica["light"] == {"marker": "v_copy", "active": True}
    assert (replica["x"] + replica["w"] / 2, replica["y"] + replica["h"] / 2) == pytest.approx((2, 3))
    assert {key: replica[key] for key in ("elevation_cm", "angle", "elevation_auto", "symbol")} == {
        key: original[key] for key in ("elevation_cm", "angle", "elevation_auto", "symbol")}
    assert len(copied["spaces"][0]["led_strips"]) == 1
    assert "height_cm" not in copied["markers"][-1]


def test_device_copy_leaves_a_hidden_model_behind() -> None:
    strip = _copy(_check(_plan(_lamp(active=False), strips=[_strip()])))
    assert len(strip["spaces"][0]["decor"]) == 1 and len(strip["spaces"][0]["led_strips"]) == 2
    icon = _copy(_check(_plan(_lamp(active=False))))
    assert len(icon["spaces"][0]["decor"]) == 1


def test_device_copy_of_a_model_needs_a_position() -> None:
    with pytest.raises(vol.Invalid):
        _copy(_check(_plan(_lamp())), {"s": "ground"})


# ---------- structural history ----------

def _deleted(tmp_path: Path, *items):
    config = _check(_plan(*items))
    before = {"config": config, "layout": {}}
    target, layout = delete_candidate(config, {}, [{"id": "lamp", "binding": "entity:light.kitchen"}])
    after = {"config": _check(target), "layout": layout}
    service = MarkerHistory()
    return service, service.prepare(before, after, {"lamp"}, tmp_path), before, after


def test_delete_leaves_the_lamp_and_undo_links_it_again(tmp_path: Path) -> None:
    sofa = _lamp("sofa", None, symbol="sofa_2")
    service, command, before, after = _deleted(tmp_path, sofa, _lamp())
    assert _links(after["config"]) == {"sofa": None, "lamp-1": None}
    assert after["config"]["spaces"][0]["decor"][1]["elevation_auto"] is True
    # Other furniture moved, was added and changed places meanwhile.
    decor = after["config"]["spaces"][0]["decor"]
    decor[0]["x"] = 1
    decor.insert(0, _lamp("new", None))
    restored = service.candidate(command, after, False, tmp_path)["config"]
    assert _links(restored) == {"new": None, "sofa": None, "lamp-1": {"marker": "lamp", "active": True}}
    assert restored["spaces"][0]["decor"][1]["x"] == 1


def test_undo_refuses_a_lamp_that_was_removed(tmp_path: Path) -> None:
    service, command, _before, after = _deleted(tmp_path, _lamp())
    after["config"]["spaces"][0]["decor"] = []
    with pytest.raises(HistoryError):
        service.candidate(command, after, False, tmp_path)


# ---------- export and import ----------

def _document(tmp_path: Path, kind: str, **options) -> dict:
    document, _ = create_export(
        SimpleNamespace(integration_version="2.2.1", instance_id="a"),
        {"config": _check(_plan(_lamp())), "rev": 2}, {"layout": {}, "rev": 3},
        kind=kind, space_id="ground" if kind == "space" else None, card_version="review",
        config_root=tmp_path, **{"plan_only": False, **options})
    return parse_document(json.dumps(document).encode())


def test_full_export_keeps_the_link(tmp_path: Path) -> None:
    item = _document(tmp_path, "full")["payload"]["config"]["spaces"][0]["decor"][0]
    assert item["light"] == {"marker": "lamp", "active": True} and item["elevation_auto"] is True


def test_plan_only_export_keeps_the_lamp_without_its_device(tmp_path: Path) -> None:
    document = _document(tmp_path, "space", plan_only=True)
    item = document["payload"]["config"]["spaces"][0]["decor"][0]
    assert "light" not in item and item["elevation_auto"] is True
    assert '"marker"' not in json.dumps(document["payload"])


def test_space_import_follows_the_new_marker_or_drops_the_link(tmp_path: Path) -> None:
    document = _document(tmp_path, "space")
    target = _check(_config(markers=[{"id": "lamp", "binding": "entity:light.other", "space": "ground"}]))
    merged, _layout, _details = build_space_merge(document, target, {}, "skip")
    marker = next(m for m in merged["markers"] if m["binding"] == "entity:light.kitchen")
    assert merged["spaces"][-1]["decor"][0]["light"] == {"marker": marker["id"], "active": True}
    assert marker["id"] != "lamp"
    taken = _check(_config())
    for policy in ("skip", "virtual"):
        merged, _layout, _details = build_space_merge(document, taken, {}, policy)
        item = merged["spaces"][-1]["decor"][0]
        assert "light" not in item and item["elevation_auto"] is True
