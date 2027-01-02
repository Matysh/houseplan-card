from copy import deepcopy

import pytest
import voluptuous as vol

from custom_components.houseplan.core.backup_archive import image_refs
from custom_components.houseplan.core.content_index import ContentRef, content_references
from custom_components.houseplan.core.decor_assets import asset_refs
from custom_components.houseplan.core.surface_finish import (
    SurfaceFinishClientOutdated,
    prepare_surface_finish_write,
    validate_finish,
)

ASSET = "a" * 64


def finished_space():
    panel = {"material": "image", "image": {"asset_id": ASSET, "fit": "cover"}}
    return {
        "id": "floor",
        "plan_graph": {"edges": [{"id": "x", "kind": "partition", "props": {"finish": {"left": panel}}}]},
        "wall_columns": [{"id": "col", "finish": {"material": "image", "image": {"asset_id": ASSET}}}],
        "rooms": [{"id": "room", "finish": {"floor": panel}}],
        "openings": [{"id": "door", "finish": {"leaf_a": panel}}],
        "wall_segments": [{"id": "projected", "finish": {"left": panel}}],
    }


@pytest.mark.parametrize("finish", [
    {}, [], {"material": "image"}, {"material": "paint", "color": 10},
    {"material": "paint", "angle": 360}, {"material": "tile", "cell_cm": [True, 20]},
    {"material": "tile", "cell_cm": [30, 0]}, {"material": "brick", "joint": {"mm": 51}},
    {"material": "wood", "scale": .24}, {"material": "carpet", "offset_cm": [1, float("inf")]},
    {"material": "image", "image": {"asset_id": "../image.svg", "fit": "tile"}},
])
def test_finish_does_not_coerce_bad_types_or_accept_out_of_range_data(finish):
    with pytest.raises(vol.Invalid):
        validate_finish(finish)


def test_finish_keeps_well_formed_new_material_or_variant():
    future = {"material": "future-material", "variant": "future_1", "color": "#aabbcc"}
    assert validate_finish(future) == future


def test_surface_images_protect_the_bytes_and_use_canonical_archive_references():
    config = {"spaces": [finished_space()]}
    references = asset_refs(config)[ASSET]
    assert len(references) == 4
    assert {row["space_id"] for row in references} == {"floor"}
    assert {row["surface_finish_field"] for row in references} == {
        "plan_graph.partition.x.finish.left.image.asset_id",
        "rooms.room.finish.floor.image.asset_id",
        "openings.door.finish.leaf_a.image.asset_id",
        "wall_columns.col.finish.image.asset_id",
    }
    assert {ref.field for ref in image_refs(config)} == {row["surface_finish_field"] for row in references}
    assert content_references(config) == {ContentRef("decor_asset", ASSET)}


def test_legacy_client_may_change_unrelated_fields_without_losing_finish():
    previous = {"spaces": [{**finished_space(), "finish_appearance_version": 1}]}
    candidate = deepcopy(previous)
    candidate["spaces"][0]["rooms"][0]["name"] = "Updated name"
    prepare_surface_finish_write(candidate, previous, None)

    candidate["spaces"][0]["openings"][0]["angle"] = 90
    with pytest.raises(SurfaceFinishClientOutdated):
        prepare_surface_finish_write(candidate, previous, None)
    prepare_surface_finish_write(candidate, previous, 1)


def test_legacy_client_cannot_remove_or_introduce_finishes():
    painted = {"spaces": [{**finished_space(), "finish_appearance_version": 1}]}
    blank = {"spaces": [{"id": "floor"}]}
    with pytest.raises(SurfaceFinishClientOutdated):
        prepare_surface_finish_write(blank, painted, None)
    with pytest.raises(SurfaceFinishClientOutdated):
        prepare_surface_finish_write(painted, blank, None)


@pytest.mark.parametrize("old_alpha, already_set, expected", [(0.35, None, 65), (0, None, 100), (0, 0, 0)])
def test_2161_migrates_glazing_and_transparency_without_mutating_sources(old_alpha, already_set, expected):
    from custom_components.houseplan.core.finish_appearance import materialize_plan_finish_appearance

    coat = {"material": "paint", "color": "#543210"}
    alternative = {"material": "paint", "color": "#aa3344"}
    tint = {"c": "#886622", "a": 0.41}
    source = {"settings": {"fill_colors": {"wall_fill": {"c": "#335577", "a": old_alpha}}},
              "spaces": [{"id": "test", "settings": {"opening_accent_3d": tint, "transparent_walls_3d": True},
                          "wall_segments": [{"id": "a", "finish": {"top": coat}},
                                            {"id": "b", "finish": {"top": alternative}}],
                          "openings": [{"id": "glass", "type": "door", "light_transparent": True,
                                        "finish": {"leaf_a": coat, "leaf_b": alternative}},
                                       {"id": "solid", "type": "door", "finish": {"leaf_a": coat}},
                                       {"id": "open", "type": "passage"}]},
                         {"id": "other"}]}
    if already_set is not None:
        source["spaces"][0]["settings"]["wall_transparency_3d"] = already_set
    before = deepcopy(source)
    migrated = materialize_plan_finish_appearance(source)
    first, other = migrated["spaces"]
    glass, solid, passage = first["openings"]
    assert other == {"id": "other"}
    assert first["settings"] == {"wall_transparency_3d": expected}
    assert first["finish_appearance_version"] == 1
    assert "wall_cut_finish" not in first
    assert first["wall_segments"] == before["spaces"][0]["wall_segments"]
    assert glass["legacy_leaf_edge_3d"] == {"leaf_a": coat, "leaf_b": alternative}
    assert "legacy_leaf_edge_3d" not in solid
    assert [opening["legacy_tint_3d"] for opening in first["openings"]] == [tint, tint, tint]
    assert passage["type"] == "passage"
    assert source == before
    assert materialize_plan_finish_appearance(migrated) is migrated


def test_2161_repeated_read_does_not_restore_reset_archived_cut():
    from custom_components.houseplan.core.finish_appearance import materialize_plan_finish_appearance
    from custom_components.houseplan.core.surface_finish import required_surface_finish_api

    technology = finished_space()
    coat = {"material": "image", "image": {"asset_id": ASSET}}
    technology["plan_graph"]["edges"][0]["props"]["finish"]["top"] = coat
    technology["wall_columns"][0]["finish"] = coat
    source = {"spaces": [technology]}
    migrated = materialize_plan_finish_appearance(source)
    floor = migrated["spaces"][0]
    assert floor["wall_cut_finish"] == coat
    assert required_surface_finish_api(migrated) == 2
    assert any(ref.field == "wall_cut_finish.image.asset_id" for ref in image_refs(migrated))
    del floor["wall_cut_finish"]
    assert materialize_plan_finish_appearance(migrated) is migrated
    assert required_surface_finish_api(migrated) == 2


def test_2161_api1_cannot_remove_new_edge_or_return_the_old_transparency_flag():
    previous = {"spaces": [{"id": "test", "finish_appearance_version": 1,
                            "settings": {"wall_transparency_3d": 0},
                            "openings": [{"id": "door", "finish": {
                                "leaf_edge": {"material": "paint", "color": "#224455"}}}]}]}
    ordinary = deepcopy(previous)
    ordinary["spaces"][0]["title"] = "Updated"
    prepare_surface_finish_write(ordinary, previous, 1)
    removing_edge = deepcopy(previous)
    removing_edge["spaces"][0]["openings"][0].pop("finish")
    with pytest.raises(SurfaceFinishClientOutdated):
        prepare_surface_finish_write(removing_edge, previous, 1)
    prepare_surface_finish_write(removing_edge, previous, 2)
    ordinary["spaces"][0]["settings"]["transparent_walls_3d"] = True
    with pytest.raises(SurfaceFinishClientOutdated):
        prepare_surface_finish_write(ordinary, previous, 1)
