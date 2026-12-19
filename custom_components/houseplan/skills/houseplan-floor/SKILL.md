---
name: houseplan-floor
description: Draft a new House Plan floor from a measured sketch or description, or propose edits to a saved space through Home Assistant MCP.
---

# Draw or edit a House Plan floor

## Draft a new floor

Create a draft for one new floor so the user can review it and import it in House Plan.

1. Read the dimensions from the user’s sketch or description. If the scale is missing, ask for a known length. Clarify contradictory dimensions and ambiguous joins before drawing. Use centimetres, with X increasing rightwards and Y downwards.
2. Build the version 1 document below. Each wall has one ID and two endpoints. Split both walls at every junction and use exactly the same coordinates for their shared endpoint. Adjacent rooms share the same wall record. Follow each room’s closed boundary in order, setting `reverse` when traversing from B to A. An opening’s offset is the distance from A to its centre along its host wall.
3. Send this document as a JSON string in `draft_json` to `houseplan_preview_floor` if available. With ha-mcp, find `houseplan.preview_floor` via `ha_list_services` and call it with `ha_call_service`, `data: {draft_json: ...}` and `return_response: true`.
4. A response with `error` can include the affected `item`. Fix only what the verified dimensions support. On success give the user `preview_url`. If there is only `preview_path`, ask them to open that path on their Home Assistant address. Ask them to verify the result and confirm the import in House Plan.
5. Without an MCP connection, save the same document as a UTF-8 JSON file and give it to the user to upload from House Plan’s **General settings → Backup and transfer**.

```json
{
  "format": "houseplan-floor-draft",
  "version": 1,
  "title": "Ground floor",
  "walls": [
    {"id": "north", "a": [0, 0], "b": [400, 0], "thickness_cm": 15},
    {"id": "east", "a": [400, 0], "b": [400, 320], "thickness_cm": 15},
    {"id": "south", "a": [400, 320], "b": [0, 320], "thickness_cm": 15},
    {"id": "west", "a": [0, 320], "b": [0, 0], "thickness_cm": 15}
  ],
  "rooms": [
    {"id": "living", "name": "Living room", "boundary": [
      {"wall": "north", "reverse": false}, {"wall": "east", "reverse": false},
      {"wall": "south", "reverse": false}, {"wall": "west", "reverse": false}
    ]}
  ],
  "openings": [
    {"id": "entry", "type": "door", "wall": "south", "offset_cm": 90, "width_cm": 80}
  ]
}
```

Opening types are `door`, `window` and `passage`. Empty room and opening lists are valid when the user has only supplied the walls. Keep intermediate guesses in the conversation until the user can confirm them.

## Edit a saved space

Use this route only when the user asks to change a saved space and provides its exact space ID from **Edit with AI**. Read the source with `houseplan_get_floor_edit_source(space_id)`. With ha-mcp, discover the `houseplan` services via `ha_list_services`. Call `houseplan.get_floor_edit_source` with that ID and `return_response: true`.

Use the source's `space_id`, `config_rev` and `layout_rev` in the proposal. Coordinates are absolute centimetres in that floor's frame. Omit an unchanged axis to preserve its exact coordinate. A value equal to the returned centimetre value also preserves the exact stored coordinate. Do not copy the whole source into the proposal.

```json
{
  "format": "houseplan-floor-edit",
  "version": 1,
  "space_id": "example-floor",
  "config_rev": 8,
  "layout_rev": 3,
  "changes": {
    "nodes": {"set": [{"id": "new-a", "x_cm": 100, "y_cm": 80}, {"id": "new-b", "x_cm": 225, "y_cm": 80}]},
    "walls": {"set": [{"kind": "partition", "id": "divider", "from": "new-a", "to": "new-b", "thickness_cm": 12}]},
    "rooms": {"set": [{"id": "living", "name": "Study"}]},
    "openings": {"remove": ["old-opening"]}
  }
}
```

- The four buckets `nodes`, `walls`, `rooms` and `openings` each take optional `set` and `remove`. Omit unneeded buckets. A set updates the named object's supplied fields. Use a fresh ID with letters, digits, underscores or hyphens for additions. Remove nodes, rooms and openings by ID. Remove walls by `{"kind":"wall","id":"wall-id"}` or the equivalent partition reference.
- New nodes need both coordinates. New edges need `kind` (`wall` or `partition`), `from`, `to` and `thickness_cm`. At junctions use the same node ID. When dividing a wall, submit the new node, all changed edges, any changed room cycles and explicit new carriers and offsets for affected ordinary openings together. Remove any nodes orphaned by the edit.
- A room boundary is a closed sequence of `{"kind":"wall","id":"edge-id","reverse":false}`; partitions cannot form a room boundary. New rooms need `name` and `boundary`. An opening can be a `door`, `window` or `passage`. New openings need a `wall` reference, `offset_cm` from its start to the centre, and `width_cm`. Openings affected by changed hosts need an explicit offset.
- Respect protected associations. Dependency nodes and their supports, rooms with bindings or roof windows, linked openings, opening hosts without known geometry and walls whose contact with devices cannot be safely preserved can cause a refusal. A link refusal must not be worked around by removing or renaming the associated object. The first release handles up to 400 records per geometry category and a 192 KiB payload.

Send the edit document as a JSON string in `edit_json` to `houseplan_preview_floor_edit`, or call `houseplan.preview_floor_edit` through ha-mcp with `return_response: true`. Return the preview link. The user reviews and applies it in House Plan. If the result is `conflict`, read the source again and prepare the edit against the new revisions. If another error identifies an object, correct the geometry only when the user's description supports the correction.
