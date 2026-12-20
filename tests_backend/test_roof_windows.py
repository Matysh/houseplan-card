"""A skylight is a stored room object, never a wall cut or a light."""
from __future__ import annotations

import copy
import json
from dataclasses import replace
from types import SimpleNamespace

import pytest
import voluptuous as vol

from custom_components.houseplan.core.command_ports import CommandError, CommandPolicy
from custom_components.houseplan.core.house_document import (
    build_merge,
    export_document,
    parse_document,
)
from custom_components.houseplan.core.import_export import (
    _project_plan_only_space,
    build_space_merge,
)
from custom_components.houseplan.core.roof_windows import validate_roof_window_edits
from custom_components.houseplan.core.validation import CONFIG_SCHEMA
from tests_backend.test_plan_commands import valid_service


def skylight(**settings):
    return {
        "id": "roof-1", "room_id": "room", "x": .45, "y": .45,
        "width": .08, "height": .10, "angle": 23, "appearance": "outline", "light": False,
        **settings,
    }


def floor(roof, **settings):
    return {
        "id": "floor", "title": "Floor", "cell_cm": 5, "view_box": [0, 0, 1, 1],
        "rooms": [{"id": "room", "name": "Room", "poly": [[0, 0], [1, 0], [1, 1], [0, 1]]}],
        "roof_windows": [roof],
        **settings,
    }


def config(space):
    return {"spaces": [space], "markers": [], "settings": {}}


@pytest.mark.parametrize("override", [
    {"width": False}, {"width": 0}, {"height": float("nan")},
    {"angle": "23"}, {"angle": 360}, {"light": True},
])
def test_skylight_shape_refuses_non_numeric_fields_and_unimplemented_light(override):
    with pytest.raises(vol.Invalid):
        CONFIG_SCHEMA(config(floor(skylight(**override))))


def test_skylight_id_cannot_alias_a_room_id():
    with pytest.raises(vol.Invalid, match="ids must be unique"):
        CONFIG_SCHEMA(config(floor(skylight(id="room"))))


@pytest.mark.parametrize(("source", "span"), [
    ({"coordinate_version": 1}, 240),
    ({"coordinate_version": 1, "cell_cm": 5}, 240),
    ({"cell_cm": 2.54}, 609.6),
    ({}, 1200),
])
def test_roof_window_physical_minimum_uses_source_span(source, span):
    space = floor(skylight(width=30 / span, height=30 / span))
    del space["cell_cm"]
    space.update(source)
    validate_roof_window_edits(config(space), None)
    space["roof_windows"][0]["width"] = 29 / span
    with pytest.raises(vol.Invalid, match="between 30 and 300 cm"):
        validate_roof_window_edits(config(space), None)


def test_concave_room_cannot_be_bridged_by_window_even_with_all_corners_inside():
    outline = [[0, 0], [.43, 0], [.43, .42], [.47, .42], [.47, 0], [1, 0], [1, 1], [0, 1]]
    outside = config(floor(skylight(angle=0), rooms=[{"id": "room", "poly": outline}]))
    with pytest.raises(vol.Invalid, match="inside its room"):
        validate_roof_window_edits(outside, None)
    valid = copy.deepcopy(outside)
    valid["spaces"][0]["roof_windows"][0]["y"] = .55
    validate_roof_window_edits(valid, None)


@pytest.mark.parametrize("obstruction", [
    {"partitions": [{"a": [.42, .3], "b": [.42, .6], "cm": 20}]},
    {"wall_segments": [{"a": [.42, .3], "b": [.42, .6], "cm": 20}]},
    {"wall_columns": [{"shape": "square", "center": [.40, .455], "cm": 30, "angle": 25}]},
    {"wall_columns": [{"shape": "circle", "center": [.40, .455], "cm": 30}]},
])
def test_masonry_overlap_is_refused_without_extending_the_wall_past_an_end(obstruction):
    qualifying = config(floor(skylight(), **obstruction))
    with pytest.raises(vol.Invalid, match="wall masonry"):
        validate_roof_window_edits(qualifying, None)
    qualifying["spaces"][0]["roof_windows"][0]["y"] = .8
    validate_roof_window_edits(qualifying, None)


@pytest.mark.parametrize("policy", [CommandPolicy.HA, CommandPolicy.PLAN_ONLY])
async def test_shared_cas_writes_persist_skylight_and_keep_older_writes(policy):
    commands = valid_service()
    commands.environment = replace(commands.environment, policy=policy)

    async def save(draft, rev):
        return await commands.execute({"type": "houseplan/config/set", "config": draft, "expected_rev": rev})

    draft = copy.deepcopy(commands.storage.config_data["config"])
    roof = skylight()
    initial_walls = copy.deepcopy(draft["spaces"][0]["wall_segments"])
    draft["spaces"][0]["roof_windows"] = [roof]
    added = await save(draft, 4)
    assert added["rev"] == 5
    assert commands.storage.config_data["config"]["spaces"][0]["roof_windows"] == [roof]
    assert commands.storage.config_data["config"]["spaces"][0]["wall_segments"] == initial_walls

    invalid = copy.deepcopy(added["config"])
    invalid["spaces"][0]["roof_windows"][0]["room_id"] = "lost"
    with pytest.raises(CommandError, match="inside its room") as bad_room:
        await save(invalid, 5)
    assert bad_room.value.code == "invalid_format"
    assert commands.storage.config_data["config"]["spaces"][0]["roof_windows"] == [roof]
    assert commands.storage.config_data["rev"] == 5

    old_writer = copy.deepcopy(added["config"])
    old_writer["spaces"][0]["title"] = "Other title"
    old_writer["spaces"][0].pop("roof_windows")
    metadata = await save(old_writer, 5)
    assert metadata["config"]["spaces"][0]["roof_windows"] == [roof]

    cleared = copy.deepcopy(metadata["config"])
    cleared["spaces"][0]["roof_windows"] = []
    deleted = await save(cleared, 6)
    assert not deleted["config"]["spaces"][0].get("roof_windows")
    assert commands.storage.config_data["config"]["spaces"][0]["wall_segments"] == initial_walls


def test_unchanged_window_stays_in_storage_after_its_room_is_lost():
    previous = config(floor(skylight()))
    candidate = copy.deepcopy(previous)
    candidate["spaces"][0]["rooms"] = []
    validate_roof_window_edits(candidate, previous)
    assert candidate["spaces"][0]["roof_windows"] == previous["spaces"][0]["roof_windows"]


def test_plan_only_copy_preserves_roof_geometry_and_remaps_its_owner():
    source = CONFIG_SCHEMA(config(floor(skylight())))
    plan = _project_plan_only_space(source["spaces"][0])
    assert plan["roof_windows"] == source["spaces"][0]["roof_windows"]
    result, _layout, _details = build_space_merge(
        {"payload": {"config": config(plan), "layout": {}}},
        {"spaces": [], "markers": [], "settings": {}}, {}, "skip",
    )
    room = result["spaces"][0]["rooms"][0]
    roof = result["spaces"][0]["roof_windows"][0]
    assert roof["id"] != "roof-1"
    assert room["id"] == roof["room_id"] != "room"
    assert (roof["x"], roof["y"], roof["angle"]) == (.45, .45, 23)


def test_portable_house_rekeys_windows_on_both_floors_and_preserves_detached_owner():
    attached = skylight()
    detached = skylight(id="orphan-roof", room_id="missing-room")
    spaces = [floor(attached), floor(attached, id="other-floor", roof_windows=[attached, detached])]
    identity = SimpleNamespace(instance_id="skylight-house", integration_version="test")
    document, _ = export_document(identity, {"config": {**config(spaces[0]), "spaces": spaces}}, {})
    restored = parse_document(json.dumps(document).encode())
    assert restored["payload"]["config"]["spaces"][1]["roof_windows"] == [attached, detached]

    candidate, _layout, details = build_merge(restored, config(spaces[0]), {})
    floors = candidate["spaces"]
    assert floors[0] == spaces[0]
    assert len({space["roof_windows"][0]["id"] for space in floors}) == 3
    centimetres = {"x": 2.25, "y": 2.25, "width": .4, "height": .5}
    for space in floors[1:]:
        imported = space["roof_windows"][0]
        assert imported == {**attached, **centimetres, "id": imported["id"], "room_id": space["rooms"][0]["id"]}
    dormant = floors[2]["roof_windows"][1]
    assert dormant == {**detached, **centimetres, "id": dormant["id"]}
    assert details["warnings"] == [
        {"code": "orphan_roof_window", "space_id": "other-floor", "target": "missing-room"},
    ]


async def test_optimizer_cannot_drop_an_unmentioned_roof_or_change_it_to_an_invalid_footprint():
    commands = valid_service()
    before = commands.storage.snapshot()
    roof = skylight()
    draft = copy.deepcopy(before.config_data["config"])
    draft["spaces"][0]["roof_windows"] = [roof]
    added = await commands.execute({"type": "houseplan/config/set", "config": draft, "expected_rev": 4})

    older_client = copy.deepcopy(added["config"])
    older_client["spaces"][0].pop("roof_windows")
    optimize = {"type": "houseplan/plan/optimize", "config": older_client, "layout": before.layout_data["layout"],
                "expected_config_rev": 5, "expected_layout_rev": 7}
    optimized = await commands.execute(optimize)
    assert optimized["config"]["spaces"][0]["roof_windows"] == [roof]
    persisted = commands.storage.snapshot()

    invalid = copy.deepcopy(optimized["config"])
    invalid["spaces"][0]["roof_windows"][0]["x"] = 3
    with pytest.raises(CommandError, match="inside its room") as bad_roof:
        await commands.execute({**optimize, "config": invalid, "expected_config_rev": 6, "expected_layout_rev": 8})
    assert bad_roof.value.code == "invalid_format"
    assert commands.storage.snapshot() == persisted
