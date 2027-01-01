"""Canonical exact-copy proof, never a client validation waiver."""
from __future__ import annotations

import copy
import re
from typing import Any

import voluptuous as vol

from .furniture_workstation import remap_workstation_items
from .opening_features import clear_opening_bindings
from .opening_orientation import transport_opening_orientations

COPY_KEYS = (
    "settings", "zero_wall_style", "cell_cm", "coordinate_version", "view_box", "plan_url", "plan_aspect",
    "plan_x", "plan_y", "plan_scale", "plan_scale_x", "plan_scale_y", "plan_angle",
    "plan_opacity", "wall_cut_finish", "finish_appearance_version",
)


def _base36(value: int) -> str:
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    result = ""
    while value:
        value, digit = divmod(value, 36)
        result = digits[digit] + result
    return result or "0"


def space_copy_candidate(config: dict, source_id: str, title: str, seed: str,
                         *, furniture: bool = False, decor: bool = False) -> dict:
    """Mirror the immutable roomless-copy projection in src/space-copy.ts.

    Identity is generated from a bounded seed; all geometry comes from the
    trusted source. Schema/size limits remain the writer's responsibility.
    """
    source = next(space for space in config["spaces"] if space["id"] == source_id)
    if not isinstance(source.get("wall_segments"), list) and int(config.get("model_version", 0)) < 8:
        from .graph_write import normalize_graph_config

        config = normalize_graph_config(config)
    spaces = config["spaces"]
    source_index = next(i for i, space in enumerate(spaces) if space["id"] == source_id)
    source = spaces[source_index]
    serial = 0

    def new_id(prefix):
        nonlocal serial
        identity = prefix + seed + _base36(serial)
        serial += 1
        return identity

    walls: dict[str, str] = {}
    partitions: dict[str, str] = {}
    carriers = []
    for collection, prefix, mapping in (("wall_segments", "cw", walls), ("partitions", "cp", partitions)):
        for wall in source.get(collection, []):
            identity = new_id(prefix)
            mapping[wall["id"]] = identity
            carriers.append({**copy.deepcopy(wall), "id": identity})
    openings = []
    for opening in source.get("openings", []):
        host = opening["host"]
        mapping = walls if host["kind"] == "wall" else partitions
        item = {**copy.deepcopy(opening), "id": new_id("co"),
                "host": {**copy.deepcopy(host), "kind": "partition", "id": mapping[host["id"]]}}
        item.pop("legacy_tint_3d", None)
        item.pop("legacy_leaf_edge_3d", None)
        item = clear_opening_bindings(item)
        openings.append(item)
    selected_decor = [item for item in source.get("decor", [])
                      if (furniture if item.get("kind") == "furniture" else decor)]
    decor_ids = {item["id"]: new_id("cd") for item in selected_decor}
    # #1803: a lamp in the copy represents no device; it keeps its place and height.
    decoration = remap_workstation_items(
        [{**{key: copy.deepcopy(value) for key, value in item.items() if key != "light"}, "id": decor_ids[item["id"]]}
         for item in selected_decor], decor_ids)
    columns = [{**copy.deepcopy(item), "id": new_id("cc")} for item in source.get("wall_columns", [])]
    stairs = [{**copy.deepcopy(item), "id": new_id("cs")} for item in source.get("stairs", [])]
    target = {"id": "s" + seed, "title": title.strip(), "rooms": [], "wall_segments": [],
              "view_box": copy.deepcopy(source["view_box"])}
    for key in COPY_KEYS:
        if key in source:
            target[key] = copy.deepcopy(source[key])
    for key, rows in (("partitions", carriers), ("openings", openings), ("decor", decoration),
                      ("wall_columns", columns), ("stairs", stairs)):
        if rows:
            target[key] = rows
    if int(config.get("model_version", 0)) >= 11:
        from .plan_graph import project_graph_space

        graph = source["plan_graph"]
        nodes = {node["id"]: new_id("cn") for node in graph["nodes"]}
        copied_graph: dict[str, Any] = {
            "version": 1,
            "nodes": [{"id": nodes[node["id"]], "p": copy.deepcopy(node["p"])} for node in graph["nodes"]],
            "edges": [{**copy.deepcopy(edge), "kind": "partition",
                       "id": (walls if edge["kind"] == "wall" else partitions)[edge["id"]],
                       "from": nodes[edge["from"]], "to": nodes[edge["to"]]} for edge in graph["edges"]],
            "rooms": [],
            "dependencies": [{**copy.deepcopy(item), "node": nodes[item["node"]],
                              "refs": [{"from": nodes[ref["from"]], "to": nodes[ref["to"]]}
                                       for ref in item["refs"]]} for item in graph["dependencies"]],
        }
        copied_graph["nodes"].sort(key=lambda item: item["id"])
        copied_graph["edges"].sort(key=lambda item: item["kind"] + ":" + item["id"])
        copied_graph["dependencies"].sort(key=lambda item: item["node"])
        target = project_graph_space(target, copied_graph)["space"]
    transport_opening_orientations({**source, "openings": [
        {**clear_opening_bindings(opening), "id": copied["id"]}
        for opening, copied in zip(source.get("openings", []), openings, strict=True)
    ]}, target)
    result = copy.deepcopy(config)
    result["spaces"].insert(source_index + 1, target)
    return result


_STATIC_COPY_FIELDS = {"id", "binding", "space", "name", "icon", "display", "tap_action", "hidden"}


def _static_marker_copies(candidate: dict, previous: dict, identity: str, added_positions: dict,
                          previous_layout: dict) -> list[dict] | None:
    """Only independent static icons with new layout rows may accompany this geometry proof."""
    old_markers = previous.get("markers") or []
    additions = (candidate.get("markers") or [])[len(old_markers):]
    if not additions:
        return []
    old_ids = {marker["id"] for marker in old_markers}
    for index, marker in enumerate(additions):
        key = marker.get("id")
        if (key != f"v_{identity[1:]}_{_base36(index)}" or key in old_ids
                or key in previous_layout or set(marker) - _STATIC_COPY_FIELDS
                or marker.get("binding") != "virtual" or marker.get("space") != identity
                or marker.get("display") != "static_icon" or marker.get("tap_action") != "none"):
            return None
        position = added_positions.get(key)
        if not isinstance(position, dict) or set(position) != {"x", "y", "s"} or position["s"] != identity:
            return None
    return additions


def is_saved_space_copy(candidate: dict, previous: dict | None, *,
                        added_positions: dict | None = None, previous_layout: dict | None = None) -> bool:
    """Prove the whole write is one exact copy of its stored predecessor.

    No request flag is trusted. Altering the source, another space, metadata,
    markers or any copied coordinate makes this an ordinary strict write.
    The only new markers allowed here are separately positioned static icons.
    The proof also handles the normal first-write migration to graph model11.
    """
    if not previous:
        return False
    old_spaces, spaces = previous.get("spaces", []), candidate.get("spaces", [])
    if len(spaces) != len(old_spaces) + 1:
        return False
    old_ids = {space["id"] for space in old_spaces}
    added = [i for i, space in enumerate(spaces) if space["id"] not in old_ids]
    if len(added) != 1 or added[0] == 0:
        return False
    index = added[0]
    target = spaces[index]
    identity = target.get("id", "")
    if not re.fullmatch(r"s[a-z0-9]{1,48}", identity):
        return False
    source_id = spaces[index - 1]["id"]
    try:
        from .graph_write import normalize_graph_config, preserve_legacy_structure
        from .marker_placement import repair_marker_spaces
        from .room_appearance import normalize_room_appearance
        from .validation import CONFIG_SCHEMA

        additions = _static_marker_copies(candidate, previous, identity, added_positions or {}, previous_layout or {})
        if additions is None:
            return False
        # Presence determines the selected categories; a partial category can
        # never match the complete source projection below.
        decoration = target.get("decor", [])
        migrating = int(candidate.get("model_version", 0)) >= 11 and int(previous.get("model_version", 0)) < 11
        sources = [previous]
        if migrating:
            sources.append(normalize_graph_config(previous))
        for trusted in sources:
            expected = space_copy_candidate(
                trusted, source_id, target["title"], identity[1:],
                furniture=any(item.get("kind") == "furniture" for item in decoration),
                decor=any(item.get("kind") != "furniture" for item in decoration),
            )
            if migrating and int(expected.get("model_version", 0)) < 11:
                expected = normalize_graph_config(expected)
            checked = CONFIG_SCHEMA(expected)
            if int(expected.get("model_version", 0)) < 11:
                checked = preserve_legacy_structure(checked, expected)
            # The ordinary writer repairs marker metadata before this exact proof.
            # Mirror only that trusted projection; rooms are never added by a copy.
            repair_marker_spaces(checked)
            if additions:
                checked.setdefault("markers", []).extend(additions)
            if candidate == normalize_room_appearance(checked):
                return True
        return False
    except (KeyError, ValueError, TypeError, StopIteration, vol.Invalid):
        # Failure of this optional proof must never reject an ordinary write.
        return False
