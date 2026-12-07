---
name: houseplan-floor
description: Turn a measured sketch or text description into a new editable House Plan floor preview through Home Assistant or into a floor draft JSON for manual import.
---

# Draw a House Plan floor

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
