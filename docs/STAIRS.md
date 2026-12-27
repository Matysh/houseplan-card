# Stairs

Stairs are plan-level navigation objects. They show the physical place and
direction of travel on one space and can link that space to one other House
Plan space. The link is deliberately one-way: adding or editing a stair never
creates or changes anything on the target floor.

## User contract

In Background, standalone stairs share the architecture's35% contextual opacity
(#963); editable decor remains opaque. Other modes restore the original paint
without writing any opacity into saved stairs. Selection keeps frames/handles
but adds no object-name/dimension plate. Square columns share the stair rotation
stem and bead, with the larger transparent native rotation hit target retained.

On wide Plan cards (≥1024 px), Properties exposes centre, continuous dimensions
(30…10000 cm), angle, colours and direction. The rendered 3.6 px stroke stays
fixed and its field is disabled. Native gestures, full-dialog entry, routing,
landing geometry and existing history remain unchanged (#931).

In WebGL 3D, **Down** cuts a well in the floor. A straight flight begins one
step below the rectangular rim. A spiral flight opens 270° in the selected
winding direction. The remaining quarter of the floor forms the entry landing
above the last steps. The tops of descending treads use the floor finish from
the room with the largest footprint overlap, or the base floor without a fill.
The lining continues the wall finish. The floor hides the far steps and only
visible surfaces accept pointer navigation. The destination is optional and
does not determine the geometry. Keyboard navigation uses the same link.
Where the wall continues into a well, its floor-level stroke stops at the
opening and resumes past it. The opaque room and base floor share the same
rim; the floor undercoat must not form a bright border on the cut. The
remaining wall contours and room hover still render normally.
A straight opening also has a narrow colour-only backing behind its rim:
floor colour on the free edge and masonry colour under opaque walls. It
covers missed antialiasing samples without adding a surface to depth or picking.
Room pigment and rim backing send only spatially relevant polygon components
and holes to exact clipping (#2032). Touching and enclosing contours are
retained, including at a masonry join; the aperture and pick geometry do not
depend on this paint optimization. For a cold scene with many stair flights,
the live 3D host also gives the interface a paint opportunity before preparing
geometry. It uses only the latest request and cancels retired hosts; the normal
first-frame gate still prevents a partial 3D frame from becoming visible.

The dialog and Properties use the same optional `height_cm` for both kinds:
height above the floor on ascent and depth below it on descent. Clear the
field to follow the wall cut again. This setting does not resize the 2D plan.

Spiral stairs have separate **Direction** (Up/Down) and **Winding direction**
controls. Switching between straight and spiral retains travel and target.
The installed furniture catalog supplies both spiral models even in rooms
without furniture. While the model is unavailable a native 3D flight stands
in for it. Height is measured to the last tread, not the top of a handrail.

In Properties and the full stair dialog, **Stair shape · 3D** lets a straight
ascending stair use a solid profile or an open stepped underside. Existing
stairs and new stairs default to solid. The opening leaves room for objects
and lets light through below the steps. The first step sits directly on the
floor. Both choices keep the upper steps, height, footprint, floor target and
2D symbol. The shape control is hidden for a spiral stair or a straight stair
pointing down. Reversing a straight stair retains its shape for a later ascent.

The handrail control in Properties and the stair dialog offers left, right,
both and none. On straight stairs the saved side is always relative to climbing,
including on a descending flight, preserving the original 2D plan. On spirals
the side follows travel in the chosen winding direction, up or down.
Changing railings preserves the tread heights and
the footprint. Existing native stairs with no saved railing retain their
original appearance. Catalog stairs have the equivalent control in the
furniture editor (#1714).

The Plan editor has one **Stairs** group with **Straight** and **Spiral** tools.
With a mouse, the armed tool shows one pointer-transparent default stair under
the cursor before a press (#1253). It uses the same size, current colour and
wall/stair magnets as an ordinary click. This live preview never enters saved
stairs, areas or history. Leaving the canvas, changing tool/kind/mode/space or
cancelling clears it; a host/HA update keeps a single visible owner. The press
transfers ownership to the existing draft. Inputs without hover still place by
the same gesture. Escape over hover hides only the preview: it never consumes
the release of a later navigation gesture. Hover cannot coexist with a held
stair draft or transform. Hover schedules its own coalesced local paint; it
does not own unrelated host updates for node menus, Properties or history
controls (#1338). Only a held draft or moving transform uses gesture routing.
Stairs are drawn like decor shapes (#676): press on the plan, drag and release.
The dominant drag axis is the rise axis, the ascent points from the press to
the release ("draw from the bottom up"), the sizes are the drawn extents (never
below one 30 cm tread) and the angle is 0°, 90°, 180° or 270°; equal extents
prefer the horizontal. A spiral stair takes the square of the drag, anchored at
the press. A drag shorter than one grid cell is a click and places the default
size (240 × 100 cm straight, R 90 cm spiral) at the press. The new stair stays
selected and the tool remains armed; `Esc` during the drag discards the draft.

The selected stair shows the same frame as furniture in the decor editor,
painted above wall bodies: a dashed outline, four corner and four side handles
(a spiral stair has four handles on its axis tangents), a stem with the
rotation handle above the local top side. Handle hit areas are finger-sized on
screen at every zoom. The cursor over a handle follows the handle's world
direction — `ew`/`ns` when it moves along an axis, a diagonal arrow otherwise —
and the rotation handle shows the circular cursor. Drag the body to move, a
handle to resize about the opposite side or corner (sizes stop at 30 cm and a
pointer dragged past the anchor never mirrors the stair; `Shift` keeps the
proportions), and the upper handle to rotate. Resizing never changes the angle.
Rotation is continuous; holding `Shift` snaps to the nearest multiple of 45
degrees. `Esc` cancels an active transform or clears the selection;
Delete/Backspace removes the selected stair; the ordinary Plan Undo/Redo
history covers create, edit, move, resize, rotate and delete. The click a
browser synthesizes after a gesture never reaches the plan tool: it places no
copy under Stairs and keeps the selection under Select. Under any other plan
tool the frame is not rendered at all.

Double click opens properties. A straight stair stores positive length and
width; a spiral stair stores a positive radius. The fields accept 30–10000 cm
(inches when Home Assistant is imperial); a field left untouched keeps the
stored number bit for bit, and saving without changes writes nothing. The
dialog also selects the rise direction, rotation, two colour/opacity pairs
(all linework; full-footprint fill) and an optional target space. A new stair
snapshots the current main decor colour for its outline, treads, trapezoid and
arrow; its full rectangle/circle fill starts completely transparent. The
colours then belong to that stair and do not follow later default-decor changes.
For a straight stair the choices are **Up** and **Down**. They flip only the
100%/80% trapezoid; the arrow always points along the canonical local axis, so
turn the whole stair to point the arrow elsewhere.
A target cannot be the current space. A missing, self or deleted target leaves
the stair visible and editable but shows a repair warning and makes View
activation a no-op.

In View, hovering a stair with a mouse shows the card tooltip "Go to floor
<title>" when — and only when — the stair is a valid link (`active` target
state); a missing, self, deleted or fixed-floor target shows no tooltip. The
mouse cursor follows the same condition: a pointer over a valid link, the
plan's ordinary cursor over any other stair. The move cursor is the Plan
editor's (#693).

In an ordinary multi-space card, a clean click/tap or keyboard activation on a
valid stair switches to the target tab and restores that floor's remembered
camera. A focused stair link draws no focus indicator — neither the browser's
ring nor an outline of its own (owner's decision, #686); it stays in the Tab
order, and Enter or Space still follow it. Pan, pinch, long press, swipe and pointer cancellation do not navigate.
In a card configured with `floor`, stairs are visible but inert. The target
floor receives no automatic stair or camera centring.

After a successful stair activation in View or kiosk, all stairs on the target
floor that link back to the source floor pulse together for two seconds (two
one-second ease-in-out cycles). The shared UI Kit accent (`--hp-accent`, linked
to HA `--primary-color`) paints the cached outline with a non-scaling 3 px stroke
and 22% fill; reduced motion shows the same contour statically for two seconds.
Missing or off-screen reciprocal stairs cause no additional camera movement or
edge indicator. Ordinary tab, swipe and carousel navigation does not start this
feedback. Pointer-transparent feedback preserves navigation, pan and pinch;
another floor, editor entry or disconnection clears its state and timer.
This is transient View state, never persisted geometry or stair styling.

## Geometry and drawing

Both variants use the same continuous transform contract as furniture: their
authored position, size and angle are not grid-quantised on save or by
**Optimize plans**. The wall magnet works per side (#676): a side of the box
(a tangent of the circle) that is parallel to a visible physical wall face
within 5° and within six grid cells of it lands flush on that face. While
moving, the nearest such side wins and a straight stair turns by at most 5° to
become exactly parallel — a stair standing end-on to a wall snaps with its end
and keeps its angle. While resizing or drawing, only the dragged sides snap
and the angle never changes. Room faces are one-sided; the exposed faces of
partitions and columns are derived from the body's winding, so a stair
straddling a thin wall never snaps to the face hidden inside the masonry. Any
straight/circular pair of stairs can snap footprint-to-footprint. The other
stair is never modified or linked by the magnet.

The straight symbol contains a centred full-length trapezoid. Its wide base is
100% of the stair width and its narrow base is 80%, with symmetric 10% side
insets. **Up** widens toward the arrow tip; **Down** narrows toward it. Treads
end on the trapezoid sides and never enter the side strips. The full physical
length is divided into an integer number of equal intervals whose size is
closest to 30 cm (a tie chooses the larger count), so there is no remainder.
Spiral stairs similarly divide the complete travel-line circumference at two
thirds of the radius into equal sectors closest to 30 cm. Their direction is
clockwise or counter-clockwise when viewed from above. The arrow always means
physical travel, not the direction of navigation between named tabs.

Every visible stair line has one fixed physical weight of **3.6 cm**: the
outer outline, straight-flight trapezoid, treads/sectors and complete direction
arrow all share it. There is no per-stair thickness setting. The weight follows
the plan camera like other physical drawing units, stays independent of stair
size and rotation, and is converted through the selected print scale in PDF.
Hover and selection may add their own temporary screen-space outline without
changing that physical symbol or persisted data.

The footprint overlap is removed from clean room floor area exactly once.
The well is a WebGL-only cut in the floor, room fill, images and shadows.
It does not change the stored room, walls, 2D plan or vacuum geometry. In WebGL 3D,
the ascending staircase also contributes its volume and floor shadow to the
display. WebGL depth testing handles its visibility alongside furniture and masonry.

## Persisted model

Each space may contain `stairs: []`, bounded to 250 valid records:

```json
{
  "id": "stair-main",
  "kind": "straight",
  "x": 0.42,
  "y": 0.55,
  "angle": 90,
  "length": 0.24,
  "width": 0.10,
  "direction": "forward",
  "target_space_id": "floor-2",
  "color": "#607d8b",
  "opacity": 1,
  "fill_color": "#607d8b",
  "fill_opacity": 0
}
```

`kind:"spiral"` replaces `length`/`width` with `radius` and uses direction
`clockwise` or `counterclockwise`. The optional boolean `descending` is only
valid on spiral stairs. Missing or false means Up; existing plans retain
their winding without migration. Straight stairs use `forward` or `backward`.
Coordinates and sizes use the normalized
plan coordinate system; physical labels are derived through `cell_cm`.
`target_space_id` is nullable. The four visual fields are optional for backward
compatibility. A legacy record resolves missing fields from the current main
decor colour without being rewritten; its first successful Properties save
materialises the complete visual quartet. Unknown sibling fields survive
validation and round trips for forward compatibility. Full backup/import/export,
one-space transfer, plan-only transfer, diagnostics and support packages
preserve the same records. When a complete backup removes a target space its
incoming stair
links are cleared; a one-space transfer cannot invent an external target.
Successful space deletion also clears incoming `target_space_id` to `null`
in both the server candidate and TS mirror (#826), preserving the stair and
its unknown fields. Foreign targets and missing legacy fields stay unchanged;
a blocked or absent-target deletion does not clean up any links.

## Implementation boundary

- `src/stairs.ts` owns validation, drawing geometry and area-subtraction
  primitives. The View and plan-editor symbols draw all treads of a stair as
  one `<path class="hp-stair-tread">` (one `M a L b` subpath per tread, #740);
  its `d` and the outline points are built once per cached geometry object
  (`cachedStairMarkup`), not on every render.
- `src/stairs-view.ts` is the eager read-only boundary for symbols, guarded
  navigation, arrival feedback lifecycle and touch/pointer gesture suppression.
  The card clears arrival on space/mode/lifecycle boundaries and starts its
  lifetime after Lit commits the destination layer. Shared `ui-motion` tokens
  and styles own its appearance, including reduced motion.
- `src/stairs-editor-model.ts` keeps the eager-safe helpers the View runtime
  shares (defaults, kind conversion, target state, stair-to-stair magnet);
  `src/stairs-box.ts` owns the editor-only oriented-box transforms —
  drag-to-draw, resize about the anchor, edge magnets, handle bearings and
  cursors, dialog conversion — and is imported only by the lazy editor chunk;
  `src/stairs-editor.ts` owns the lazy Plan UI (gestures, the frame rendered
  by the card in its top overlay, properties).
- `src/clean-floor.ts` and `src/summary-panel-metrics.ts` consume the same
  footprint subtraction for room cards and summary totals; PDF rendering uses
  the same stair outline/tread geometry without changing the room floor paint.
- Backend schemas and transfer/support surfaces treat `stairs` as a bounded,
  additive space collection. Old configs without it remain unchanged.

Stair move/resize/rotate previews now stay in the editor runtime (#1098).
The shared live editor redraws the stair symbols/frame; pointerup commits one
canonical record and one history step, while Escape/cancel writes nothing.
Clean-floor/summary area keys retain stairs; wall/body/contour/contact keys do
not. The canonical ACK reuses the same stair footprint key.
