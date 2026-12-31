"""Structured geometry refusals preserve source IDs and discard arbitrary details."""
from custom_components.houseplan.core.geometry_object_diagnostic import (
    GeometryObjectInvalid,
    geometry_error_payload,
    object_diagnostic,
)
from custom_components.houseplan.core.import_export import ImportFailure


def test_source_diagnostic_uses_proven_remap_and_the_original_host():
    original = {
        "id": "second-floor", "title": "Second floor",
        "openings": [{"id": "old-window", "host": {"id": "old-wall", "kind": "wall"}}],
        "rooms": [{"name": "Bedroom", "wall_ids": ["old-wall"]}],
    }
    candidate = {"id": "new-floor", "title": "Copy"}
    diagnostic = object_diagnostic("fit", "opening", {"id": "allocated-id"}, candidate)
    assert diagnostic.source_ids("other-floor", original, {}) is None
    assert diagnostic.source_ids("new-floor", original, {}) is None
    actual = diagnostic.source_ids("new-floor", original, {"opening": {"old-window": "allocated-id"}})
    assert actual.record("source_file") == {
        "reason": "fit", "type": "opening", "id": "old-window", "origin": "source_file",
        "space": "second-floor", "space_title": "Second floor", "host": "old-wall", "room": "Bedroom",
    }


def test_structured_data_survives_wrappers_without_the_validation_message():
    typed = object_diagnostic("overlap", "opening", {"id": "record"}, {"id": "floor"})
    try:
        try:
            raise GeometryObjectInvalid("local path and arbitrary untyped input", typed)
        except GeometryObjectInvalid as error:
            raise ImportFailure("invalid_config", str(error)) from error
    except ImportFailure as error:
        assert geometry_error_payload(error, "plan") == {
            "geometry_object": {"reason": "overlap", "type": "opening", "id": "record", "space": "floor", "origin": "plan"},
        }
        error.geometry_object = None  # The receiving plan is not a proven source for this error.
        assert geometry_error_payload(error, "source_file") == {}
