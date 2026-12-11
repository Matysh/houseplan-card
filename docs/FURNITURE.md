# Furniture library

Status: **implemented and expanded by issues #159 and #383**. The Background editor
stores furniture as ordinary decor:

```text
{ kind: "furniture", symbol, x, y, w, h, color, opacity, width_cm, angle?, flip_h?, flip_v?,
  workstation?, workstation_tower_id? }
```

`w` and `h` are always positive physical extents. Optional boolean `flip_h`
and `flip_v` mirror the drawing inside that unchanged box; absent flags are
the original orientation. Existing furniture therefore keeps its position,
size, rotation, orientation and styling after an update.

`workstation` and `workstation_tower_id` are the optional, explicitly edited
desk/computer relationship described below. They are absent on ordinary
furniture; no relationship is inferred or saved by viewing a plan.

## Downloadable catalog

The integration downloads the official v1 package when a viewer enters 3D.
It validates and caches files under <config>/houseplan/furniture_catalog,
outside the integration and the user-uploaded decor directory. General settings
allow admins to disable automatic downloads and install the full ZIP manually.
2D uses the installed top views in View and in the editor. Without an installed
catalog, the regular editor and interactive views use the built-in SVGs and
3D volumes. The portable plan ZIP references catalog metadata by SHA-256.

**About → Furniture catalog** shows the installed version, the minimum version
recommended by the integration, and whether the two match. Opening About only
reads the local state. Readers can see it without access to the editor or the
feedback form. Home Assistant administrators can **Update catalog** from 2D
or 3D, even when automatic updates are turned off. This is a one-off check:
it preserves the setting and continues to use the previous working catalog
if the update fails. Both automatic and manual checks keep an installed newer
catalog; the recommended pointer remains usable if the public latest lags it.

For an offline Home Assistant, open **About → Furniture catalog**. Download
the **recommended catalog (ZIP)** on a device with Internet access, transfer the
file, then select **Install from ZIP** as a Home Assistant administrator. The
link is pinned to the release's recommended archive; the archive itself is
not shipped with the integration. A successful upload updates the catalog in
the current plan without refreshing the page or changing automatic updates.
Invalid archives and dated downgrades leave the active catalog in place. If
an older archive is needed by an existing restored plan, uploading it makes
it available to that plan without replacing the active catalog.

An externally provisioned installation can set `"managedBy": "host"` in
`<config>/houseplan/furniture_catalog/settings.json` before loading the integration.
The host installs data via the catalog store and updates its `active.json`
atomically. Home Assistant does not fetch catalog updates in this mode.
An administrator can still install a local ZIP; a successful activation
becomes the current catalog until a subsequent installation by the host.
**Check status** rereads the active reference without restarting HA.
Turning off automatic downloads alone does not enable host management.

See [the catalog publishing guide](../tools/furniture-catalog/README.md) for
the format, validation, and release procedure.

The detailed catalog (#1714) contains 92 visible entries, including holiday
decor. Use **Properties → Appearance** on a selected item to set supported
finishes by part. The same choice appears in the 2D plan and in WebGL 3D.
For a catalog stair, **Handrails on ascent** offers left, right, both and none.
The selected side follows the climb even after reflecting the stair. Its
steps keep their heights.

To explore the pack, import either single-floor JSON in **Backups → Import**:
[the furniture showroom](../demo/fixtures/furniture-showrooms/houseplan-space-furniture-showroom.json)
or [the holiday showroom](../demo/fixtures/furniture-showrooms/houseplan-space-holiday-showroom.json).
Open 3D to load the official catalog if automatic downloads are enabled.

## Library and source

The public library contains **60** top-view symbols, all of them designer
artwork from the corrected `assets/furniture/houseplan-0.4.1/svg/plan` (#593,
#606). The previous split — 44 designer symbols plus 12 built-ins drawn from
unit-box primitives — is gone: pack 0.4.0 redrew those 12 ids (refrigerator,
dishwasher, washer, dryer, air conditioner, water heater, shower, sink, stairs,
fireplace, plant and rug) and added `computer`, `hood`, `oven` and `cactus`.
Pack 0.4.1 corrects that last public id to `exercise` while retaining the
original drawing and a read-only alias for saved `cactus` objects.

The designer pack also contains 33 front-view category illustrations in
`svg/menu`. All 33 categories are populated. Pack 0.4.0 mistakenly labeled
an exercise-machine drawing as `cactus` and put it under `plant`; 0.4.1 keeps
that drawing unchanged under public id `exercise` in the `exercise` category.
The `bookshelf` and `shelf_floor` plan drawings were also exchanged in 0.4.1
to match their names. Menu artwork is unchanged. A saved `cactus` continues to
render and edit as an exercise machine without rewriting the stored id; an
explicit new selection writes `exercise`.

`pack.json` is the source of truth for stable ids, categories, names,
default centimetre dimensions and SVG paths. Run:

```powershell
npm run furniture:generate
npm run furniture:check
```

The generator validates a deliberately small, inert SVG subset and produces:

- `src/furniture-plan-catalog.generated.ts` — ids, groups, categories and
  default sizes; the only part of the pack in the initial View graph;
- `src/furniture-plan-art.generated.ts` — the 61 top-view drawings, a lazy
  chunk (#474) loaded by `src/furniture-art-runtime.ts` when a plan draws
  furniture and imported statically by the editor;
- `src/furniture-menu-art.generated.ts` for the lazy editor graph only.

Generated files are never edited manually. The generator runs only as an
explicit CLI (#884). Importing its exported
`PLAN_BOUNDS_TOLERANCE` does not read the pack, write generated modules or print
CLI output. `furniture:check` remains a read-only exact-byte comparison and
refuses stale or missing modules; unit tests must not silently regenerate them.

The 93 drawings were created by
Sergey Matyunin (`Matysh`) and granted to the project under its MIT License in
[issue #593](https://github.com/Matysh/houseplan-card/issues/593#issuecomment-5739841899).
No separate attribution is required in the interface. The 0.4.1 pack's own
`README.md` records the reviewed 0.4.0 source archive, its SHA-256 and the
precise corrections; the historical 0.4.0 README remains unchanged.

## Palette interaction

Furniture is a two-level non-modal palette in the editor context tray:

1. The first level shows front-view **categories**, grouped as Furniture,
   Appliances, Plumbing and Other.
2. Every category opens a second level, including categories that have only
   one variant.
3. The second level shows the real top-view drawings. Back returns to the
   category list and clears any armed symbol.
4. Picking a variant arms one placement and reveals editable Width and Depth
   in the Home Assistant length unit. With a mouse, moving over the plan shows
   the real top-view symbol at its exact future size, wall magnet, rotation and
   canvas clamp. Editing Width or Depth updates that ghost immediately without
   requiring another pointer move.
5. Clicking the plan places exactly the previewed object and returns to Select.
   Shift keeps the established free-placement behaviour. The ghost is a
   transient, 55%-opaque rendering aid: it is never saved and never enters
   Undo history.
6. Pointer leave, Escape, palette/tool/editor/space changes and remount clear
   the ghost. Unknown or stale symbol ids show and save nothing.

Touch and pen do not emulate hover or show a placement ghost. Their best-effort
editor path saves one object only after a clean tap; movement, pointer cancel
or a second contact cancels that pending stamp so pinch/cancel cannot create
furniture accidentally. View and kiosk touch guarantees remain unchanged.

The properties dialog remains a flat native select, grouped by category. Its
optgroup label includes both the parent group and category because HTML selects
cannot nest optgroups.

## Transform interaction

Selected furniture has four corner and four middle-edge resize handles. Corner
resize is continuous and preserves the original aspect ratio; `Shift` lets
width and depth change independently. A middle handle changes only its local
axis, including on a rotated object. Dragging any handle across the fixed
opposite edge keeps the gesture alive and mirrors the corresponding axis.

Rotation is continuous normally and snaps to the nearest multiple of 45° while
`Shift` is held. The rotation handle uses a circular-arrow cursor. These rules
are furniture-only: other decor and the backdrop keep their existing grid and
modifier contracts.

Properties show signed width/depth. A negative width is horizontal mirror and
a negative depth is vertical mirror; the two adjacent checkboxes are the same
state expressed explicitly. Save stores the absolute extents plus optional
flags. Zero is not a valid saved dimension.

## Rendering contract

Each object is still one visible `<path>` and one erase hit path. In Select,
an additional invisible path follows the same artwork and extends the target
10 physical centimetres beyond each visible stroke edge; empty areas of the
bounding box remain non-interactive. Designer artwork
keeps its native SVG `viewBox`; the renderer applies the user's stored width
and depth with a non-uniform transform. `vector-effect="non-scaling-stroke"`
rejects only that local width/depth distortion in the visible result; the
renderer separately applies the outer plan viewBox scale to the stroke width.
Consequently:

- resizing changes the physical object box without distorting line weight;
- camera zoom changes the visible line weight exactly like other physical
  decor with the same `width_cm`;
- the user's decor colour, opacity and physical line width remain authoritative;
- `data-hp="decor"`, `data-kind="furniture"`, `data-id` and `data-symbol`
  remain stable for card-mod;
- an id unknown to an older card remains valid data and simply renders
  nothing instead of breaking the plan.

The workstation below is the narrow compound-art exception: a mounted desk
also draws the computer's desktop equipment, while the independent computer
record draws only its tower. With the catalog installed, flat View, the decor
editor and the static `houseplan-space-card` show its top-view previews.
The editor uses the original vector outlines for selection and erasing.
Without the catalog, flat View and the editor use the built-in top views.
Architectural PDF uses the built-in top views and crop coordinates.

The top edge of every drawing is BACK (`y = 0`). Placement and dragging put
BACK on a **physical surface** of a wall, including the local atomic
half-thickness; the invisible centreline is not the contact surface. An outer
wall exposes both its room-facing and exterior surfaces, so raw pointer intent
keeps furniture inside or outside instead of pulling it through the masonry.
On a shared wall the raw pointer side selects the room. A new placement exactly
on an outer-wall axis defaults inside, while an exact-axis drag keeps the
piece's current side. The magnet reach is measured from the selected physical
surface. `Shift` keeps free placement and bypasses the wall magnet. Preview,
commit and drag share the same surface resolver. Furniture is decor:
it has no entity, state, room aggregation, collision model or automatic
binding to later wall edits, and already saved coordinates are never migrated.

## Desk-mounted computer (#1451)

The WebGL 3D presentation builds volume surfaces from the furniture profiles
for the same saved plan objects. The developer gallery uses the same profiles
for SVG previews. The ordinary plan artwork above remains
the source of the Flat editor and PDF. See [3D rendering](ISOMETRIC.md#current-renderer)
for the camera, materials and layer order.

For a separate monitor and peripherals, choose `computer_desktop` (Monitor
and keyboard), which has no floor tower. It lands on an eligible tabletop like
other furniture and imported models, and its elevation remains editable.
Equipped desks support it at the tabletop rather than at the top of the
existing monitor. This is placement only, not a link to the supporting object.

In the desktop Background editor, a writer can explicitly **Place on desk**
when an existing free `computer` lies over the usable surface of a straight
`desk` or `desk_corner`. A selected eligible desk can target that same computer.
The corner's missing quadrant is not a mounting surface. An empty desk does
not create a computer, and dining/coffee tables are not supported targets.
The mounted desk offers **Remove from desk**. Ordinary View/kiosk remain
non-editing; the action also requires the server's optional
`furniture_workstation_api: 1` capability and the normal live write authority.

Persisted representation:

- The desk owns `workstation: 'mounted'` and a nonempty
  `workstation_tower_id` pointing to one `computer` on the same floor.
- That computer owns `workstation: 'tower'`, no tower-reference field, and
  its own ordinary position, positive extents, angle, mirrors and style.
- Roles, furniture symbols and a unique one-to-one reference are validated.
  A new malformed, cross-floor or ambiguous relationship is not a valid save.
- Monitor, keyboard and mouse are derived from the desk's transform and
  tabletop recipe. Moving, resizing or mirroring the desk does not move the
  independently editable tower. No mesh, equipment coordinates or view camera
  are written into the plan.

The original computer SVG has source dimensions 120 × 60. Desktop equipment
is cropped to `[0, 0, 80, 60]`; the tower uses `TOWER_BOX = [90, 0, 30, 60]`.
Mounting crops the existing tower **in place**, without adopting the desk's
angle or mirrors. For the original computer's normalized width `w`, centre
`C` and angle `a`, the tower centre is
`C + R(a) × [(flip_h ? -1 : 1) × 0.375w, 0]`; its saved width becomes `w/4`,
with the original depth, orientation and style. Its x/y are the unrotated box
origin around that centre.

Removal reverses this crop around the **current** tower: full width is four
times its current width, with the same inverse centre offset and current
depth/angle/mirrors. It does not use the desk's old dimensions or placement.
Thus a tower moved independently remains the anchor of the restored ordinary
computer even after the desk was resized or reflected. Undo restores the
whole before-snapshot, rather than attempting that inverse as a second edit.

Mount/remove and counterpart cleanup use one existing geometry-history step
and one configuration write. Deleting the desk restores the surviving
computer; deleting the computer leaves an ordinary desk. Deleting both removes
both without touching other decor. A single-object copy is independent: a
copied desk has no equipment link, while a copied tower becomes an ordinary
full computer before the normal copy offset. The source pair is untouched.
A complete furniture/space or plan transfer remaps both decor IDs and the
reference together. There is no pointer back to the original space.

Architectural PDF draws the desk plus clipped equipment and the independently
positioned clipped tower as vectors. Clip, drawing, rotation, reflection and
print-fit translation use the same affine transform. Discarded parts of the
original computer path do not enlarge the printed footprint; a crop does not
leak into following PDF commands. This changes neither the plan nor the
ordinary print options.

## Television on a TV cabinet (#1511)

The `tv` shape can carry an explicit `tv_cabinet_id` reference to one
`cabinet_tv` on the same floor. Flat and architectural PDF center the TV over
the cabinet and apply its rotation and reflections. In 3D the stand rests at
the height of the cabinet model's `console-top` part. The TV retains its own
dimensions and style. An overlapping TV with no link still stands on the
floor.

## Compatibility and performance

The backend schema additively accepts optional boolean furniture `flip_h` and
`flip_v`; no configuration version or migration is needed. Every public id that
existed before #593 still exists and keeps its default centimetre dimensions to
the number: pack 0.4.0 changes the drawing inside the box, never the box. An
already saved object's `w` and `h` are never rewritten, and an id unknown to an
older card remains valid data that simply renders nothing.

Pack 0.4.1 reads legacy `symbol: cactus` as `exercise` in the regular plan,
editor preview/properties and PDF path. The alias is read-only: ordinary saves
leave the stored id and all physical/style fields alone. An explicit variant
change stores the new id. Downgrading to a pre-0.4.1 card does not draw a newly
placed `exercise`, but does not discard its saved record.

Plan artwork is available in View and kiosk: a plan with furniture requests the
artwork chunk once per page before its first frame, and the first-open veil
waits for it; a plan without furniture never requests it. If the chunk cannot
be loaded, **nothing** is drawn until the page reloads, and a toast says so
once. Before #593 the 12 primitive symbols drew regardless; that promise was
withdrawn deliberately when they became designer artwork, so the failure now
behaves the same way for all 60 pieces instead of for 48 of them. Front-view
menu art is imported only after the editor runtime is requested. The editor
hands its statically imported drawings over synchronously (`adopt`), a chunk
from another build counts as a failed load, and the boot veil waits for the
artwork only up to the card's `BOOT_MAX_MS` cap. Touch View/kiosk support is
blocking; editor ergonomics on touch remain best effort under
`docs/TOUCH-SUPPORT.md`.

In v2.0.0 WebGL builds furniture bodies from the #1451 volume profiles. The
lazy registry is generated from annotated SVGs and shared by the plan and the
developer gallery. If the registry fails to load, has a different build
fingerprint or fails validation, the card shows the complete Flat scene with
ordinary plan artwork and retains the saved 3D preference. The same fallback
applies if the 3D scene fails to initialize.
New workstation data, portable version selection and the old-client write
barrier are documented in [CONFIG-COMPATIBILITY](CONFIG-COMPATIBILITY.md#desk-computer-workstation-1451).
