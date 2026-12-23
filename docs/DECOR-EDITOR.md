# Background editor: decor, plan image and text labels

This document is the source of truth for the decorative layer: the Background
editor, the plan image backdrop (formerly `BACKDROP.md`) and the text label with
live Home Assistant values (formerly `LIVE-TEXT.md`). Furniture symbols keep
their own contract in `FURNITURE.md`. Sections are numbered so that code
comments can point at them (`docs/DECOR-EDITOR.md §3.2`).

## 1. Purpose and invariants

Transient placement/drawing previews have one visible owner (#1080). A full
host render restores the settled copy and clears the live layer in the same
turn; the next live frame prepares its actual furniture/image/shape preview
before hiding only the matching settled transient kind. Saved decor remains
visible. A cancelled or detached scheduled frame cannot paint a later action.
Losing native capture cancels a rectangle/ellipse draft without saving it.

### Multiple selection (#1038)

In Select, Ctrl/Cmd+click toggles one current-space decor ID. A clean ordinary
click selects one object; dragging a selected member retains and moves the
whole set. Ctrl+A selects current-space decor; Ctrl+M selects only decor
furniture. Devices shown as furniture, rooms, walls and the backdrop are excluded.
An armed idle shape/furniture tool can become Select; an active drawing anchor,
draft or pointer gesture consumes these shortcuts without changing its state.
Fields, search, dialogs and the shared colour picker retain their native keys.

Each selected member reuses the complete singleton frame (#1081), including
line endpoints and measured text bounds. These painted frames remain inert:
there is no common frame, individual resize/rotation or group hit surface.
Compact desktop keeps
selection and move; the existing wide Properties panel supplies group fields.
At N>1, geometry, type-specific and individual action fields stay disabled with
a reason. Arrow keys do not move a hidden singleton. Right/double click explicitly
returns to the existing singleton flow. Empty click or idle Escape clears the set.
The release decides: a press on empty space that became a pan or a pinch keeps
one selected object, or the set, and its Properties (#1955).

One immutable begin snapshot and one leader snap produce a literal dx/dy for
all IDs, excluding every selected member from snap targets. A nonfinite result
or stored-axis extent beyond the existing CANVAS bound refuses the whole move;
members are never individually clamped. Cancel restores all begin records and
the original selection. One accepted group write creates one command in the
existing 50-command geometry history; refusal creates none.

Only identical kinds share colour fields: rect/ellipse each have independent
stroke and fill pairs, line/text/furniture have their existing colour/opacity
pair, images have opacity only. Mixed kinds can move but cannot be recoloured.
Different values are mixed independently by channel. Only actual input causes
write a channel, preserving every member's opposite value, optional-key absence,
fill flag and foreign attributes. Open/focus/cancel/untouched confirmation are
not writes. Invalid HEX/alpha keeps the compound field owned and blocks completion.
Selection is volatile and retires on external adoption, authority, navigation
or detach; it never enters config, transfer, asset storage or reload state.

The toolbar palette always sets creation defaults, including with a group
selected; existing objects are edited through Properties. Applying their
colour/opacity must not rebuild physical walls or light barriers (#1071).
Structural floor fingerprints exclude decor; complete configuration/history
fingerprints still include every annotation. Decor-only Undo/Redo retains
unchanged physical records and their caches (#1075), including a legacy source
that has not made its first structural write (#1222). It does not migrate that
source or rewrite its walls. The actual before/target snapshots must agree on
every other persisted field, without node, chain, room-reference effects or
pending physical writes; a click-Line session cursor is not a persisted field.
Mixed steps still use the conservative structural restore; resulting walls
match a cold card.

The trash tool is **Delete** (#976), with a32px arrow/cross cursor (hotspot2,2)
also over transparent decor hit shapes. It retains confirmation and named
Undo/Redo. An enabled toolbar tool closes an open secondary menu and activates
in the same native pointer/keyboard action; a canvas press only dismisses it.
There is no synthetic replay click or bypass of disabled/inert controls.

The Background editor is a visual annotation layer. Its shapes, furniture,
custom images, text and plan image never participate in rooms, wall geometry,
light routing, device state or Home Assistant actions.

The Shapes menu groups Line, Rectangle and Ellipse before Text (#963). Selection
retains its native frame/handles without adding name/dimension captions; user
text and normal room/device readings remain. Standalone stairs are contextual
architecture at35% opacity here, and regain their normal opacity on leaving.

| Invariant | Contract |
|---|---|
| Coordinates | Axis-aligned positions and ordinary shape dimensions are quantised to the space grid. A rotated ordinary-shape resize keeps its opposite world-space corner fixed and quantises dimensions; its derived unrotated storage origin is not post-snapped. Furniture is the explicit exception: resize is continuous, stores positive extents and projects crossing into `flip_h`/`flip_v`. |
| Physical values | Stroke and text sizes are stored in centimetres; the UI shows cm/in for small values and m/ft for object dimensions. |
| Undo | Decor and backdrop use the same named 50-command stack as plan geometry. |
| Cancel | `Esc` restores the state at the start of an active drag/draw/resize/rotate gesture. A completed gesture is reverted with Undo. |
| Selection | One click selects; drag moves; Arrow keys move the selected decor by one visible grid cell without re-running magnets; the selected object has one common transform frame; double click opens all editable properties. |
| Scale | Corner drag preserves aspect ratio. Hold `Shift` for independent axes. Furniture and custom images also have four one-axis middle handles and may cross the fixed edge to mirror. |
| Rotation | Ordinary decor uses 5° steps by default; furniture and custom images are free by default. `Shift` snaps every rotation handle to absolute plan-space 45° bearings, including the backdrop. Modifier press/release updates the held preview without pointer motion. Lines use endpoint handles instead of a rotation handle. |
| Magnet targets | Only other decor objects and room contours: corners, edge centres, centres and edges. The image, devices and openings are excluded. |
| Context emphasis | Decor and its editing chrome stay fully opaque. Rooms, labels, devices, openings, positive-thickness walls and solid/dashed zero-thickness walls are contextual only and render at 35% opacity. The whole device presentation (core, ring, capsule, values and badges) is pointer-inert: it never hovers, opens, acts or drags, and the active Background tool receives a press through it. The Plan editor shows devices the same way, as a per-marker 35% fade because room labels share the layer there (#687, `UX-MODES.md` › Plan). |
| View composition | All decor kinds form one layer above room/data fills, room hover fill and opening-tunnel fills. Live Glow, sun, physical walls, opening symbols, devices and room labels remain above decor. The plan image remains below it (§3.3). |
| Compatibility | Legacy `width`, text `size/scale` and `plan_scale` remain readable. New writes use `width_cm`, `size_cm` and `plan_scale_x/y`. |

## 2. Tools

| Tool | Pointer action | Live feedback | Properties |
|---|---|---|---|
| Select | Select/move any decor object; corner handles resize; upper handle rotates | common selection frame and standard move/resize/rotate cursors | double click opens geometry, angle, contour/fill colour and opacity; text also exposes its content |
| Plan backdrop | Move the image by its body; resize/rotate by the frame (§3.2) | size badge; 5° rotation step | double click opens width, height and angle |
| Line | Click the start, then successive endpoints; `Shift` selects an exact 45° direction; `Esc` ends the chain | unsaved preview, length, angle, magnetic alignment guides | endpoint handles; length, angle, stroke colour/opacity/thickness; Solid or Dashed style |
| Rectangle | Drag a diagonal; `Shift` makes a square | width × height and area | size, angle, contour, optional independent fill colour/opacity |
| Oval | Drag its bounding box; `Shift` makes a circle | `R` for a circle, `Rx × Ry` for an oval | bounding size, angle, contour and optional fill |
| Text | Click to open the text form (§5) | the saved label is selected immediately | content with inline HA variables, colour/opacity, physical size and angle |
| Furniture | Pick a symbol, then click its centre; mouse placement commits on release, dragging pans | wall magnet unless `Shift` is held | signed size, H/V mirror, angle and contour style; corners resize smoothly, four middle handles change one axis, rotation is free/`Shift` 45° |
| Image | Upload PNG/JPEG/WebP/SVG or pick a stored file, then click its centre (§7) | exact one-shot preview; no wall magnet | opacity, file replacement, signed size, H/V mirror and angle; the whole rotated rectangle is selectable |
| Erase | Click a decor object; text uses its whole logical bounding box, including spaces between glyphs | confirmation dialog, then atomic removal of the whole object | A miss changes nothing; Undo restores a removed object |

The editor always opens on **Select**. If the space has an image, the Plan
backdrop tool appears next to Select but is never armed implicitly.

With an armed furniture preview, mouse movement exceeding the existing stage
threshold of 8 CSS pixels in `abs(dx)+abs(dy)` permanently chooses pan for that
press, including when it returns to its origin. Pan keeps the selected symbol
and current preview, adds no decor/history step and uses grabbing. Cancel,
capture loss, window blur or a space/mode/symbol change retires placement;
the next deliberate click works normally. Image and touch/pen contracts remain
on their existing routes (#1081).

Each successful creation replaces the previous single selection, including the
wide Properties owner and its matching frame (#1047). Drawing tools stay armed;
an unfinished/invalid draft creates nothing. Properties finishes its existing
field before allowing a new drawing gesture and never redirects that draft.
Compact drawing retains the native ID; Select exposes its normal transform frame.

Line uses the Walls click-chain interaction (#1046). Each accepted endpoint
saves one independent line and becomes the next anchor. The hover length uses
the common editor dimension mechanism (#1398, CANVAS §9);
the existing midpoint angle badge keeps its exact-45° emphasis. This is a
presentation change only, not a new snapping or commit path. The first click,
hover, repeated/too-short point and Esc do not save. Pan, pinch, second contact,
pointer cancellation and compatibility clicks cannot add an endpoint; the next
clean contact works again. Shift preview and commit share `snapSegment45`;
incompatible magnets cannot pull an exact ray off its direction. Shift changes
also refresh a stationary preview. Finishing retains Line and accepted objects.
The accepted endpoint uses the precise final pointer position: a browser's
rounded `click` coordinates cannot select a different ray or move the next anchor.
Tool/mode/space/authority changes, external config adoption and disconnect retire
the session. Its anchor is never stored in config or transferred to View.

Decor shapes are inert under a drawing tool — a new line must be able to start
exactly on the end of an old one (owner, 2026-08-04). The **Text tool has one
exception**, asked for by the owner on the same day:

| Text tool, press on… | What happens |
|---|---|
| an existing **label** | its editor opens (the same form, prefilled) |
| empty canvas | a new label is created there |
| a **non-text** shape (line, rect, ellipse) | a new label is created there; the shape stays inert |

## 3. Plan image backdrop

### 3.1. Placement model

The source image is first fitted proportionally into the square plan canvas by
`fitInSquare(plan_aspect, NORM_W)`. The optional transform is then applied:

| Field | Meaning | Default |
|---|---|---:|
| `plan_x`, `plan_y` | top-left offset from the fitted rectangle, normalised by `NORM_W` | `0` |
| `plan_scale_x`, `plan_scale_y` | independent width/height multipliers | `1` |
| `plan_angle` | rotation around the transformed rectangle centre, normalised to -180..180 | `0°` |
| `plan_scale` | legacy uniform fallback for both axes | `1` |

`planRect()` is the single reader used by the full card, static card and content
bounds. New writes remove `plan_scale`; **Оптимизировать планы** converts it
losslessly to both axis fields. Reset removes every transform field and is
itself undoable.

### 3.2. Editor behaviour

The plan image is interactive only while **Plan backdrop** is selected:

| Context | Image opacity | Frame/body interaction |
|---|---:|---|
| View, Plan editor, Device editor | 1.0 | none |
| Background editor, Select/drawing/furniture/erase | 0.5 | none; the stage remains available for pan/draw |
| Background editor, Plan backdrop | 1.0 | move, proportional/independent resize, rotate |

- body drag moves it;
- four corner handles preserve ratio by default; `Shift` allows independent axes;
- the upper handle rotates in 5° steps, or snaps to 45° bearings with `Shift`;
- double click opens numeric width, height and angle;
- `Esc` restores the transform at pointer-down;
- release creates one named command in the shared 50-step history.

Cancellation by Esc, pointercancel or loss of that gesture's pointer capture
restores the transform without a write or history step. The completed terminal
frame removes the backdrop's grabbing cursor and size badge immediately; the
armed Plan backdrop tool keeps its normal grab cursor. Its next begin restores
the grabbing class even after a retained Lit frame. Other tool/camera classes
remain owned by their existing paths. Moves retain their frame scheduling (#908).

The editor-only `BackdropFrameGestureRuntime` owns the live drag, derived
rectangle/frame and transform operations through fourteen purpose callbacks.
The editor runtime still owns dialogs, shared cancellation and persistence;
the card supplies the existing opaque pointer-queue identity. There is no
second history, persistence owner or View-side eager editor import (#861).

Move and resulting top-left coordinates are grid-bound. Width and height are
quantised when resized or entered numerically. There is no positional modifier
that bypasses the grid.

The frame chrome — dashed outline, four corner handles, one rotate handle on a
stem — is the mechanics every decor transform frame reuses: chrome that never
takes a pointer, handles that always do, with a **hit** radius of 1.8 % of the
visible view so they stay finger-sized at any zoom. A live backdrop gesture
**freezes the view frame**: the picture is a content item, so letting a drag
grow the frame would rescale the view mid-gesture and the picture would run
away from the finger; the frame catches up on release. The backdrop transform
is part of the model fingerprint, so a drag never leaves a memoised model (and
the content frame built from it) showing the old rectangle.

### 3.3. Rendering and layer order

The optional finite `spaces[].plan_opacity` is 0…1 (absence means 1). It multiplies
the existing editor context fade: full opacity in View, static and PDF and when
editing the backdrop, half in other Background tools, with Plan retaining its
existing context fade. Zero is a real transparent image, not a missing image.
Resetting the transform preserves this opacity; copy, full/space/plan-only
export/import and geometry history preserve presence/value without a load rewrite.

Wide editor cards (≥1024 px) expose the shared numeric Properties column. Decor
X/Y are the selection-frame centre. Width/height resizing preserves that centre;
line length/angle use the native grid, stairs remain continuous. Text dimensions
are measured, not editable. Image ratio lock is local to the selection and starts
enabled. Text variable insertion keeps the captured range and uses the existing
live-text resolver for both preview and rendering. Full dialogs and native
drag/resize/rotate handles remain the editing authorities.

The image is purely decorative and never changes rooms, walls, openings,
devices, Glow or sun geometry. It is still a content item for fit/pan bounds;
for a rotated image all four rotated corners contribute to those bounds. A
rotated backdrop is hit-tested in its own local coordinate system.

Layer order, top to bottom:

```text
devices and room labels
opening symbols / positive and zero-thickness walls / late room-hover outline
sun rays
live Glow pools
decor
room hover fill / data room fills and tunnels
plan image
room-shaped paper
scene background
```

The paper remains room-shaped; an image without rooms does not create opaque
paper behind itself (`SUN.md` describes the paper).

### 3.4. Large images (#39)

Before any decode the picked raster is classified from its header bytes only
(`src/backdrop-probe.ts`): PNG IHDR (+colour type/tRNS for alpha), JPEG SOF,
WebP VP8/VP8L/VP8X. Thresholds live in that module as the single calibration
point: a decoded size above `WARN_DECODED_BYTES` (128 MiB ≈ 32 MP) opens a
warning dialog with the real numbers and offers an aspect-preserving reduced
copy (longest side `DOWNSCALE_TARGET_PX` = 4096; PNG with alpha stays PNG,
opaque images become JPEG q0.9, EXIF orientation honoured); a side beyond
`HARD_DIMENSION` (16384, the browser canvas cap) offers only Cancel. A failed
or timed-out decode of the reduced copy shows a toast and leaves staging clean
— the original the user declined is never uploaded silently. Unreadable
headers behave like a warning without numbers. SVG is never rasterised and
skips the probe entirely. Calibration matrix and rationale:
`docs/specs/039-large-backdrops.md`, rerun via
`demo/benchmark_backdrop_decode.mjs`.

## 4. Style and units

New decor writes use:

```text
color, opacity, width_cm
fill, fill_color, fill_opacity       rectangles and ovals only
size_cm                              text only
line_style: dashed                   dashed lines only; absence means Solid
```

`width_cm` and text `size_cm` are independent physical styles. Resizing a
rectangle or sofa does not make its outline thicker. A legacy object with render-unit `width` stays
pixel-identical until edited or explicitly optimised; conversion is
`width_cm = width / GRID_PITCH × cell_cm`.

The primary toolbar always exposes the shared session-default colour and
opacity for new lines, shape outlines, text and furniture. Custom images keep
their own pixels and opacity and do not consume that colour. The same picker also
remains in the applicable drawing context tray; both surfaces read and write one
style state. Width, fill and other active-tool values stay in the context tray
over the stage rather than changing the height of the permanent editor toolbar.
Double-click properties edit an existing object without creating a second style
model: saving colour/opacity for an existing line, shape or furniture item also
becomes the visible default for the next object, as before. Shape fill remains
independent. Select actions and the furniture palette use variants of the same
overlay host, so opening them never refits the plan.

Line style is intentionally absent from the drawing toolbar. Every new and
legacy line is Solid by default. Double-click a line with **Select** to switch
that individual object between **Solid** and **Dashed**; switching back removes
the optional `line_style` key instead of persisting a redundant default.

## 5. Text labels and live values

Released in v1.59.0-rc.1. The shape:
`{kind:'text', x, y, text, color, opacity?, size_cm?, angle?}` — plus legacy
`size?`, `scale?`, `entity?`, `attr?` and `unit?` fields that older plans may
still carry. New live references are stored only inside `text`; existing linked
labels render unchanged and migrate to inline references when that conversion
is lossless. A legacy explicit `unit`, or an attribute name that cannot be
represented by the inline grammar, stays in the legacy fields when edited.

A label is the caption on the wall the plan could not say otherwise: *water
tank 68 %*, *garage 12 °C*, *watering tonight at 20:00* — free-standing text in
the user's own words that happens to contain a live number. It is **not a
second device marker** (no tap action, icon, state class or room aggregation),
**not a template engine** (no expressions, conditions, arithmetic, Jinja or
nested braces) and **not an auto-layout** (no wrapping, no shrink-to-fit).

### 5.1. Inline HA variables

`text` is both the visible copy and the complete template. It may contain any
number of HA references mixed with ordinary text and line breaks:

- `{sensor.water_tank}` — the entity state;
- `{climate.hall:current_temperature}` — one attribute;
- `Бак {sensor.water_tank}, зал {climate.hall:current_temperature}` — several
  independent values in one label.

The editor writes the colon form because the boundary between entity and
attribute is unambiguous. Hand-written `{climate.hall.current_temperature}` is
accepted too: the first two dot-separated parts form the entity id and the
rest is the attribute. Invalid brace contents stay literal, while a valid but
missing entity or attribute renders as a dash. The 200-character limit is the
limit of the saved template; each resolved value is still clipped to 60
characters.

### 5.2. Rendering rules

- The value is read live from `hass` on every render — the same source as the
  rest of the card, no polling and no subscriptions of its own. A new `hass`
  repaints the label; nothing is re-created.
- **Unavailable / unknown / missing or deleted-from-plan entity** → the value
  renders as `—` (an em dash) **and the dash carries no unit** («— °C» is not
  a reading); the rest of the template stays. A label that silently disappears
  when a sensor dies is worse than one that says "no data".
- Deletion does not rewrite the label template. Re-adding the same HA binding
  makes the saved variable live again.
- An attribute that is not on the entity, or that is a dict, renders as the
  same dash. A list attribute is joined with `, `; `0` and `false` are values,
  not absences.
- **Home Assistant formats the value; we write no formatting of our own.** We
  do not round, reformat or localise decimal separators ourselves: the state
  object goes to **HA's own formatter** (`hass.formatEntityState`, and
  `hass.formatEntityAttributeValue` for an attribute) through the single
  wrapper `hassValue()` in `src/logic.ts` — the same call HA's more-info
  makes. So the label obeys the sensor's `display_precision`, the user's
  decimal separator and the state translations (`on` → *Включено*), because
  those are the user's HA settings and the settings are the one source of
  truth. What is forbidden is duplicating that logic here, not delegating it.
  An older HA without the formatter falls back to the raw state. Imperial/
  metric is not our business either — the value and the unit come from HA
  (`STYLING-HOOKS.md` §6).
- **Units belong to Home Assistant.** State variables use HA's formatted state,
  including its unit. Attribute variables use HA's attribute formatter and do
  not inherit the entity state's unit. There is no separate unit override in
  the editor; a literal suffix can be typed immediately after the token.
- The value is clipped to `LIVE_TEXT_VALUE_MAX` (60) characters: an attribute
  that turns out to be a 4 KB string must not become the plan's wallpaper.
- Editors and kiosk render it identically; in the Background editor the
  *live* value is shown (not the raw template), so the user sees what visitors
  will see while positioning it. The read-only `houseplan-space-card` draws
  only the plan image and custom decor images (`src/space-render.ts`); lines,
  shapes, furniture and text labels — live or not — are full-card only.

### 5.3. The block: size, rotation, lines

- **`size_cm`** — the canonical physical font size, shown as centimetres or
  inches and written both by the numeric properties field and by dragging a
  corner of the selected block. Text always scales proportionally, including
  with `Shift`; changing the plan scale therefore keeps the label's physical
  size meaningful. The backend bounds it to `0.1…2000 cm`.
- **`angle`** — degrees, written by the handle above the block. The step is
  **5°**, the same step a device icon rotates in; **Shift** snaps the absolute
  angle to 45° bearings but never disables positional grid snapping. Rotating back to zero
  removes the field, so a straight label stores nothing.
- **Legacy size is read without a silent migration.** A stored `size` is read
  as the multiplier it used to render at — `s` = 0.7 (14 px), `m` = 1 (20 px),
  `l` = 1.5 (30 px) — so an old label comes back at exactly its old size. An
  explicit legacy `scale` wins. The first corner drag or properties save
  replaces both with the equivalent `size_cm`; **Оптимизировать планы**
  performs the same lossless conversion explicitly for the whole model. `size`
  stays in `DECOR_SCHEMA` (bounded to the three known values) precisely
  because old plans keep sending it.
- **Line breaks are the user's own.** The dialog's field is a textarea; a
  newline is stored and rendered as a newline (one `<tspan>` per line, line
  height 1.2 em). The label **never wraps by itself** — a caption that reflows
  on every state change is a caption that jumps around the plan. A
  200-character line stays one line.
- **Multi-line blocks are centred**, horizontally (the decor layer's
  `text-anchor: middle`) and vertically: the anchor `x/y` sits in the middle
  of the block, so adding a second line grows the label in both directions.
- Both gestures pivot on the **anchor** (`x`/`y`), not on a box corner, so a
  label never walks away from the point it was placed at, and a rotated block
  still scales along the same axis. The frame reuses the backdrop frame's
  mechanics and sizes (§3.2). What you **see** is a quarter of the hit radius
  (owner, 2026-08-05: «уменьшить в 4 раза») — a bead, not a button, so the
  frame stops covering the words it frames. The two are different elements:
  an invisible `.dthandle` circle at the full radius owns the gesture, a
  `.dtknob` circle at `hr / 4` owns the paint and takes no pointer. The
  clickable area is therefore unchanged; only the ink shrank — the same split
  the wall-resize handles use (`RESIZE.md`).
- The frame is measured from the rendered glyphs (`getBBox`), so it appears
  one frame after the text and follows every edit of it.

### 5.4. The dialog

- The textarea is the sole source of the label. It accepts ordinary copy,
  line breaks, and manually typed references in any order; Ctrl/⌘+Enter saves.
- «Insert HA variable» contains an entity picker. After an entity is selected,
  the second control offers its state and actual attribute names.
- Choosing the state or an attribute immediately inserts the complete token at
  the textarea's current selection/caret, then returns focus after the token.
  The user can continue typing or insert another variable, including one from
  another entity, until the 200-character field limit is reached.
- There is no unit field, single-slot hint, or separate preview. The label on
  the plan is already the live preview and uses the same text template.

### 5.5. Backend

`DECOR_SCHEMA`, text branch: `text` ≤ 200 characters, `opacity` 0…1, newlines
and inline references included; canonical `size_cm` is finite `0.1…2000`;
`angle` is optional and finite `-360…360`. Legacy `size`, `scale` (`0.15…20`)
and `entity`/`attr`/`unit` remain accepted and bounded so old saved plans
continue to validate and render. The frontend writes none of them after an
ordinary representable label has been edited. It deliberately retains them
when dropping an explicit unit or non-representable attribute would change
what the label says. Tests: `tests_backend/test_validation.py`
(`test_decor_text_live_fields`, `test_decor_text_block_scale_and_angle`).

## 6. Interaction state machine

```text
idle → draft/move/scale/rotate → release → named history command → debounced save
                          ↘ Esc → restore transaction start → idle
```

Only the active tool owns pointer events. Drawing tools can therefore start a
new line or figure exactly on top of an existing object. Select and Erase are
the general tools that target existing decor; the Text tool's exception is in
§2. The backdrop body belongs only to the Plan backdrop tool.

For an active Line chain, `Ctrl/Cmd+Z` and Redo walk its accepted commands and
restore the corresponding session anchor. After Esc they change stored lines
without reviving the chain; another command or an external revision ends it.
For other tools, `Ctrl/Cmd+Z` first cancels an unfinished draft or live gesture, then walks the
shared history. `Ctrl+Shift+Z` and `Ctrl+Y` obey the same transaction boundary:
the first invocation cancels a live gesture, the next redoes. Native text-field
history wins while focus is inside an input.

With **Select** active, each Arrow key moves any selected line, shape, text,
furniture or custom image by one current grid cell along the canvas axes.
`Shift` does not accelerate this command. The move preserves any existing
off-grid remainder and deliberately bypasses decor and wall magnets, so it can
fine-tune furniture away from a wall. Each keydown is one named Undo step;
controls, dialogs and live pointer gestures keep their own Arrow behaviour.

### 6.1. Decor order and context actions (#1035)

The stored `decor` array is bottom-to-top paint order, also used by native SVG
selection. Bring to front moves one entry to the end; Send to back moves it to
the start. Sibling order and object values stay intact. Commands never cross
the decor layer (§3.3), and an already-extreme object is a no-op without a save
or history entry. PDF retains primitive order; static space cards retain the
relative order of their supported decor images.

The selected object's Properties footer has the two order buttons in one row
immediately above Delete, like the reflection pair. Narrow editors retain the
commands in the existing secondary actions. Right-click selects the invoked
object and opens Properties, Bring to front, Send to back, Create a copy and Delete. When two or more objects selectable in the current editor occupy the point, Objects under the pointer lists them. Room floors are excluded. A contained object takes priority over its cover. Partial overlaps use paint order. Order and dismissal preserve the selection.
Escape/outside click dismiss without editing; a dismissing canvas press cannot
draw or drag. Mode/space/write authority/revision changes retire callbacks.

Copy adds a separately identified, selected entry at the top, shifted one grid
cell beside the source; blocked directions reverse. Occupied candidate anchors
are skipped, and impossible placement or the object limit reports a refusal.
Values are deep-copied, including compatible unknown fields. Images keep the
same `asset_id`: no new file/catalog item, upload or resource deletion. Order,
copy and delete use one named transaction each in the existing history/writer.
No new schema or migration, View actions, sorting during render or touch gesture.

### 6.2. Desk-mounted computer (#1451)

The selected free `computer`, or an eligible `desk`/`desk_corner` beneath it,
offers **Place on desk** in the Background editor's selection actions. The
computer's equipment centre must lie on the real usable surface, not the cutout
of a corner desk. Empty desks and other table families do not create equipment.
A mounted desk offers **Remove from desk**. These actions require the optional
server capability `furniture_workstation_api: 1`, desktop editor write
permission and the same current space/revision/authority as other decor
commands. A stale callback or readonly View cannot perform them.

Mounting creates a typed same-floor one-to-one relationship between the two
existing decor records. The desk carries the derived monitor, keyboard and
mouse; the computer record becomes its independent tower crop. The tower
keeps its physical location, angle, reflections and style. Moving, reflecting,
resizing or rotating the desk changes only the desk and its derived equipment,
not that floor tower. Removal restores the complete computer around the
tower's current box, even if the desk changed in the meantime. Exact crop
coordinates and transform formulas are in [FURNITURE](FURNITURE.md#desk-mounted-computer-1451).

Each completed mount/removal uses the existing geometry snapshot, one named
history step and the ordinary configuration writer. Undo/Redo restores both
records atomically. Deleting one endpoint detaches its surviving counterpart
in the same delete transaction; it never removes unrelated objects or files.
A refused write must not leave half of the relationship saved.

Single-object **Create a copy** copies independently: a desk copy is ordinary,
and a tower copy is first reassembled into a complete computer and then gets
the normal one-cell offset and fresh identity. The original pair is unchanged.
No copy may point into the source pair. Whole-space/furniture transfers remap
both IDs and the relationship together; they do not turn transient selection
groups into new saved groups.

The Flat editor and architectural PDF use original top-view SVG artwork:
desktop equipment is cropped onto the desk, and only the tower is drawn in
the saved tower box. The PDF remains vector-based, with the same angle,
reflections and crop-aware fit; neither print nor View writes geometry.
Static `houseplan-space-card` still displays supported decor images rather
than furniture and is not expanded by this feature.

### 6.3. Television on a TV cabinet (#1511)

When the center of a freestanding TV overlaps an empty TV cabinet, selecting
either piece offers **Place on TV cabinet**. This centers and aligns the TV
with the cabinet while keeping its dimensions and style. Select the cabinet
to move the pair or choose **Remove from TV cabinet**. Removing the link or
deleting the cabinet puts the surviving TV on the floor at its current
position. Mount and unmount each add one Undo/Redo step.

The pair survives a reload and a whole-space copy. A single-object copy is
independent. The actions require ordinary edit access and the
`furniture_tv_mount_api: 1` server capability.

## 7. Custom image lifecycle


The **Image** tool opens one shared catalog. Upload accepts decoded PNG, JPEG
and WebP or a strict, canonical SVG; each canonical file is limited to 2 MiB.
The dedicated store is capped at 200 files / 256 MiB and lives at
`config/houseplan/assets`. An asset id is the SHA-256 of canonical bytes, so an
identical upload reuses one file. Config records contain only `asset_id` and
the normal decor transform.

Placement is one-shot: select a file, inspect the pointer preview, click once,
then the editor returns to Select. The initial width is 100 cm; height preserves
the file ratio and is capped at 200 cm. Unlike furniture, images never magnetise
to walls. Removing or replacing an object does not remove the shared file. The
catalog can explicitly delete a file only when the backend finds no references
in any space.

Missing or hash-mismatched content fails dark in View and the static card. In
Background it becomes a bounded selectable crossed placeholder so the user can
replace it without losing position, size, rotation, mirror or layer order.
JSON export v2 records hashes and availability but never embeds image bytes; an
import with missing bytes requires confirmation and preserves that placeholder.
Full admin ZIP (#936) wraps that document and includes referenced canonical
image bytes, deduplicated by hash. Restore regenerates validated sidecars and
immediately resolves their metadata before rendering decor, without waiting
for a later HA update. Transforms/asset identity and the 2 MiB/decode/SVG
policy stay unchanged. Missing images in an explicitly incomplete ZIP retain
the same repairable placeholder. Publishing/Undo never garbage-collect assets.

**Backend invariants.** Raster input is fully decoded and SVG passes a strict
allowlist before promotion. `houseplan/assets/resolve` takes its reference
snapshot under the config write lock, does file I/O after releasing it and reads
only the requested sidecars. Resolve and HTTP GET share one memory-only
`AssetIntegrityVerifier` per HA instance: streamed SHA-256, at most 256 digests
keyed by canonical path plus size/mtime/ctime, per-file-version single-flight
with a bounded follower wait. Both stat signatures must be a regular file, so
bytes changed mid-read never enter the cache; missing, changed, non-regular or
corrupt files fail dark. The frontend `ContentSigner` batches `<image>`
signatures. Quota counts every regular `<sha256><allowed-ext>` blob by actual
size, including blobs with absent or malformed sidecars; a sidecar without a
blob does not count, and entries vanishing mid-scan are skipped. Delete rechecks
references across every space under the config write lock and removes only the
exact sidecar and allow-listed blob names under the reference/upload locks:
never a prefix, temp file, directory or unknown extension. There is no automatic
orphan collector. Failed resolve transport calls are not cached.

## 8. Code ownership

| Concern | File |
|---|---|
| persisted decor types and custom-image transform contract | `src/editors/decor/types.ts` |
| physical style conversion, oriented boxes, resize and snapping | `src/editors/decor/geometry.ts` |
| furniture-only continuous resize, flip projection and SVG transform | `src/furniture.ts` |
| shared colour/opacity field | `src/hp-color-opacity.ts` |
| orchestration, dialogs, SVG transform frames, backdrop gestures and reset | `src/houseplan-card.ts` |
| live text: `liveText`, `liveTextReference`, `liveTextToken`, `liveTextValue`, `decorTextScale`, `decorTextLines`, `hassValue` (pure, unit-tested) | `src/logic.ts` |
| fitted/transformed backdrop rectangle and rotated bounds | `src/space-geometry.ts` |
| static-card backdrop and decor images | `src/space-render.ts` |
| large-image probe and thresholds | `src/backdrop-probe.ts` |
| accepted persisted ranges (`DECOR_SCHEMA`, backdrop transform) | `custom_components/houseplan/validation.py` |
| image validation, content identity and catalog | `custom_components/houseplan/decor_assets.py` |
| authenticated upload/list/resolve/delete | `custom_components/houseplan/http_api.py`, `custom_components/houseplan/websocket_api.py` |
| explicit legacy conversion | `src/plan-optimizer.ts` |

Smokes: `demo/smoke_decor.mjs`, `demo/smoke_decor_text.mjs`,
`demo/smoke_live_text.mjs`, `demo/smoke_backdrop.mjs`,
`demo/smoke_backdrop_guard.mjs`, `demo/smoke_bg_color.mjs`.

## 9. Edge cases

- Degenerate drafts below half a cell are discarded and do not enter history.
- Unknown furniture symbols remain stored but render nothing in an older card.
- Furniture `w/h` never become negative: signed property values and handle
  crossing are stored as positive extents plus optional boolean mirror flags.
- Select uses the furniture's plan-art silhouette plus a line target extending
  10 physical centimetres beyond painted strokes. Interiors are selectable;
  empty bounding-box space remains a miss. Overlaps follow the decor layer order.
- A rotated box contributes all four rotated corners to content bounds.
- A transparent custom image is selected by its complete rotated rectangle,
  not only opaque pixels.
- Changing `cell_cm` changes the rendered width/font size of canonical physical
  styles, as expected: it changes the scale of the whole space. Legacy
  render-unit strokes/text retain their old pixels until migration.
- External config revisions clear the session history; undo never applies a
  command to a different server revision.
- A refused Undo/Redo of a decor or backdrop step follows the shared rule
  (#883, `UX-MODES.md`): a temporary refusal keeps the step, a step that can
  never be restored is removed alone with its name and reason, and the Plan
  steps around it stay available.

## Space copies (#1156)

Copy space exposes two independent choices, both off at each new opening.
Furniture is exactly kind=furniture, matching the furniture-only selection;
lines, shapes, text and custom images belong to the other decor choice.
Device furniture remains a marker and is not copied. Group selection is
transient, so copying a category does not introduce saved parent/child links.
Selected objects retain paint order, styles, asset_id and live text references
with fresh IDs; excluding a category only affects the new space.

An explicitly saved workstation (#1451) is not a transient selection group.
With Furniture selected, both endpoints are copied and their local reference
is rewritten to the new computer ID by the shared TS/Python copy contract.
With Furniture excluded, neither endpoint is copied. The original pair and
all other spaces remain untouched. Full/space JSON, plan-only space transfer
and the whole-house container preserve the same relationship; unsupported
optional links are detached with a computed import warning, not guessed from
another floor's IDs. See [compatibility](CONFIG-COMPATIBILITY.md#desk-computer-workstation-1451).
