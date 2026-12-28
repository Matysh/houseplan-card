from copy import deepcopy

import pytest
import voluptuous as vol

from custom_components.houseplan.core.backup_archive import image_refs
from custom_components.houseplan.core.content_index import ContentRef, content_references
from custom_components.houseplan.core.decor_assets import asset_refs
from custom_components.houseplan.core.surface_finish import (
    SurfaceFinishClientOutdated,
    guard_surface_finish_write,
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
    previous = {"spaces": [finished_space()]}
    candidate = deepcopy(previous)
    candidate["spaces"][0]["rooms"][0]["name"] = "Updated name"
    guard_surface_finish_write(candidate, previous, None)

    candidate["spaces"][0]["openings"][0]["angle"] = 90
    with pytest.raises(SurfaceFinishClientOutdated):
        guard_surface_finish_write(candidate, previous, None)
    guard_surface_finish_write(candidate, previous, 1)


def test_legacy_client_cannot_remove_or_introduce_finishes():
    painted = {"spaces": [finished_space()]}
    blank = {"spaces": [{"id": "floor"}]}
    with pytest.raises(SurfaceFinishClientOutdated):
        guard_surface_finish_write(blank, painted, None)
    with pytest.raises(SurfaceFinishClientOutdated):
        guard_surface_finish_write(painted, blank, None)
