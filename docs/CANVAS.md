# Infinite canvas — the spec (source of truth)

## External screen reference camera (#1165)

Profiles fit the existing content bounds, including far objects, at 100% and
multiply that physical pixels-per-unit scale by the saved per-space zoom.
Optional summary centering fits into the unoccluded stage rectangle and shifts
the full-stage camera to its centre. Quarter turns and isometric presentation
use the existing canonical/projected frames. Fit/Home/double-tap (#2125),
idle return and floor arrival restore the stored profile scale. Manual camera
changes remain temporary and never write the ordinary View zoom preference.

A Lovelace card with `kiosk: true` and `screen_profile: N` uses this same
reference and saves no viewport of its own (#2123). A profile with
`lock_camera` keeps the camera on the reference: no input starts a manual
camera change, and every new reference epoch, including the one that turns the
lock on, is followed even after a manual move or a restored document viewport.

Summary show/hide (#1254) animates an already centred reference through the
shared camera controller, using the UI Kit appear/leave durations. Rapid
reversals retarget from the presented camera; manual gestures interrupt this
automatic ownership. Cold fitting, saved zoom restoration, manual views and
unaffected free areas retain their existing behavior. Reduced motion settles
atomically. Viewport painting and pointer projection use the same live camera;
there is no independent CSS scene translation or per-frame geometry/layout pass.

Reference equality allows 0.01% scale error and one CSS pixel of centre error,
with no active gesture/transition. Swipe and version reload use this reference,
not the numeric internal zoom; reload also uses the effective profile/URL cycle.
The badge reports actual scale relative to this free-area 100% fit. Structural
layout/profile/theme/font changes create a new reference epoch. Summary state
values, clock ticks and skeleton replacement only refresh its latest measured
border-box for the next epoch: they never move the camera. A manually moved
camera survives structural changes until an explicit reset, idle return or arrival.

Opening dragging (#1097) keeps the original wall snap, grid quantisation and ruler rules, but only its transient preview follows the pointer. The saved floor and geometry pools remain warm through the gesture; the local host cut follows the symbol through both live and ordinary host paint. Pointerup applies one candidate through the existing physical validation/history writer. Escape and pointercancel discard it and consume the old click tail; a movement of at most three CSS pixels retains ordinary tap behaviour. Missing local-host proof falls back to a canonical uncached drawing pass. Model11 retains exact host-owned domains and nearby foreign domains once per host/viewport. Frames recut only those host domains; changing `t/tq` on the same host does not rebuild the patch. Foreign walls/partitions and columns retain their material, and the settled floor stays outside a complementary physical-pixel clip. Missing/orphan hosts and unsupported transforms still request the observable canonical fallback. The current-graph native witness checks wall and partition openings across 30 held frames, viewport changes, Cancel, one real accepted write and exact Undo; cold-positive producer coverage follows the actual `_physicalBodiesR` callsite, rather than treating every same-shaped analytic helper as a full-floor producer.

## Consumer-scoped floor reuse (#1093)

Navigation/registry metadata does not eagerly scale hidden floor polygons. Per-card physical models are demanded lazily, bounded to eight floor identities, and invalidated by actual geometry rather than paint/title revisions. First show uses the latest coherent accepted floor; live preview and stored model remain distinct keys. A replaced mounted stage retires its old viewport/header resize observers before rebinding, and queued old callbacks cannot refit the new surface.


Status: approved by the owner 2026-08-03, **shipped in v1.57.0**.
Scope decisions final: there is no "plan size" any more, the canvas
is conceptually unbounded, storage does not change, and the
opening view is always derived from what is actually drawn.

## The problem it closes

Several users drew plans that ran past the edge of the grid and then
could not place devices outside it. The only workaround was to redraw
the whole plan. The card behaved as if the normalised unit square
(`0..1`, rendered as `NORM_W x NORM_W = 1000 x 1000` units) were a
sheet of paper with edges. It is not a sheet of paper — it is just the
coordinate system.

## Principle

1. **Coordinates preserve physical distances.** Version 1 stores 240 cm
   per normalised unit. The joint config/layout migration rebases the old
   coordinates, not physical sizes, screen preferences or relative zoom.
2. **`0..1` is not a boundary, it is an origin.** Any finite
   coordinate is legal. `2.7` simply means "2.7 canvas widths to the
   right of the origin".
3. **Nothing in the product may say "you cannot go past the edge".**
   No clamp on drawing, dragging, decor or device placement stops at
   a rectangle.
4. **What is stored is only where something is drawn.** There is no
   stored extent to keep in sync.

### Grid precision and visual units

For `coordinate_version: 1` the pitch represents 1 cm in every locale.
The retained `cell_cm: 1` supports older readers; only unversioned inputs
interpret that field (missing means 5 cm). See `physical-coordinates.ts`
and `core/coordinate_units.py`. Display units and editor precision never
change this conversion. The physical texture periods remain 320 cm on
floors and 64 cm on walls, with local UV origins.

Length and area consumers use the fixed plan/render conversions. Optimize and
canonicalization reports convert archived layout displacements using 240 cm
per normalized unit, even if the owner floor has been deleted. This reporting
rule does not place a vacuum on a missing or unknown destination floor.
Optimizing and rehosting openings does not apply view zoom or an
editor snap step to already stored lengths or offsets. A radar still needs its
actual heading, mirror and local physical measurements; a vacuum still needs
the affine transform for the source map on that floor. Only the historical unit
of an imported plan is decoded before applying these working calculations.

Editor preference (#1844): `_snapCm` is a preset in physical centimetres;
`_snapPitch` projects that distance for pointer and keyboard gestures.
Neither is a storage field. User and unit system scope the browser preference.
A coarser drawing grid is an integer multiple of that pitch with the same origin.
The fixed `_gridPitch` still converts measurements and physical sizes.
Arbitrary steps are not supported: free graph moves must remain provable on
the metric or inch lattice, with exact targets handled separately.
An edit starts at its exact authored point, not at a global grid node. Moving
a free node quantizes the displacement from that point; Shift uses the same
step along an octant. A proved intersection or a hosted target takes priority
over the step. The server independently checks the exact target, affected
geometry and write revision before persisting the plan.

A finer grid changes precision only. SVG marks are authored in the canonical
render frame. The shared View projection applies a coordinate ratio only when
painting an older read-only scene; the ratio is one for a centimetre floor.
Full and static SVG roots expose `--hp-vector-coordinate-ratio`; the former
`--hp-cell-visual-scale` remains a compatibility style property. Screen-pixel
handles, relative icon sizes and zoom do not take a second scale factor.
WebGL heights and light distances use the physical projection, as do the
320 cm floor and 64 cm wall grain periods. PDF converts the plan's render
units to centimetres before applying the chosen paper scale.

Backdrop images and their editor frame use the same normalized local SVG paint
basis (#1400). Their world-space rectangles remain unchanged: rotation is around
the original world centre, followed by the visual-unit scale. This prevents a
calibration change from rerasterizing imported SVG text or small frame circles
in a different local resolution. Content bounds, hit testing and saved transforms
still use `planRect()`; rendering never writes calibration or geometry.

### Persisted coordinate canonicalisation

Model 11 structural geometry uses exact `l`/`q` points and stable identities in
one [plan graph](PLAN-GRAPH.md). Room/wall/partition coordinates and opening
host `t` are correctly rounded projections of that graph and exact `tq`.
They do not pass through the old nine-decimal or near-grid canonicalizer.
An exact diagonal intersection can legitimately be off the coarse grid.
The first structural legacy migration freezes raw coordinates before bounded
automatic normalization; metadata saves and reads do not migrate a house.

The legacy structural decoder and nonstructural config/layout writes remove IEEE-754 representation tails from
the explicit persisted-coordinate allow-list. A value less than `1e-4` of one
grid step from a `1/240` node becomes the exact same `k / 240` double in Python
and TypeScript. A farther off-grid or diagonal value stays where the editor put
it and receives only the existing nine-decimal storage canonicalisation.
Negative zero becomes positive zero.

Before model 11 the lattice allow-list covers room outlines/extents, wall endpoints,
opening `x/y`, decor origins/sizes/endpoints, drafts, partitions, columns, open
spans and layout `x/y`. Angles, opening length/host `t`, decor scale, backdrop
transforms and every stair transform field retain the nine-decimal scalar
contract. Stairs are deliberately excluded even when a value is near a grid
node: their continuous wall-face magnet position is authored data. The traversal
deliberately excludes `cell_cm`, `plan_aspect`, `view_box`,
physical centimetre fields, colours/opacities/live values, presentation scales
and vacuum affine calibration. Unknown/future numeric fields round-trip
unchanged.

Schema validation is the public door; the common config/layout storage helpers
repeat the same idempotent operation for internal import, maintenance and
startup-recovery writers. A canonical read/write echo is a no-op: optimistic
locking is still checked, but the revision, update event and maintenance Undo
snapshot do not move. Existing stores are not rewritten on read; Optimize Plans
remains the explicit bulk-cleanup path.
`scripts/coordinate-write-barrier-guard.mjs` inventories every outbound
config/layout writer and permits direct plan-Store writes only inside
`async_save_config_state()`/`async_save_layout_state()`; the trail recorder's
operational Store is the one explicit exception (#291).

## First opening

The preparation and live render paths use one canvas background and loading
status. The first authorised plan can open after a bounded wait for an
unavailable backdrop. A complete backdrop is still required to save the
static preview. A compatible, non-interactive image from browser storage or the server
can appear while geometry and the viewport settle. The live scene can accept
input once ready. It fades in on the measured camera while the already painted
image stays underneath. If the image becomes incompatible during that fade,
remove it and expose the complete live scene in the same frame. Reduced motion
publishes the live scene in one frame (#1545).

## Model

- Canvas: an unbounded plane in the same units as the historical square
  (`0..1`, rendered `0..1000`).
- `space.view_box`: an OPTIONAL hint for the very first frame, used only when
  there is nothing to frame.
- "fit" rectangle: always the **content frame** (§4).
- Zoom-out floor: 3× the content frame (`MIN_ZOOM = 1/3`).
- Pan bounds: the content frame plus one screen of slack in each direction, at
  any zoom (§5).
- Icon size: a percentage of `iconUnit`, so it still grows with zoom (§6).
- Validation range: `±5000` (§3).

### Render frame vs. view

* **Frame** (`_baseVb()` / `spaceFrame()`) — the rectangle that "fit to
  screen" fits and that zoom `1` means. It is recomputed from content,
  never stored.
* **View** (`_view`) — the SVG `viewBox` actually painted. It is in
  absolute render units, so recomputing the frame never teleports the
  plan; it only changes what zoom `100 %` means and where panning
  stops.

### View/editor camera handoff

Entering or leaving an editor does not clear `_view` and wait for a later fit.
The current view is expressed as a world-space centre plus screen
pixels-per-unit. Both remain unchanged when entering/leaving editors, including
opening Properties, except for a whole plan that changes projection (below).
The relative zoom is re-read against the new fit. During
motion the real raster viewport keeps one fixed size and the stage clips it;
SVG and HTML layers share that camera and container-unit basis. The controller
paints geometry/styles without rebuilding the scene on each animation frame.
Header overflow is decided before motion; the real controls move by translation.
Projection changes fade out, commit one projection, then fade in on the same
220 ms timeline. Reduced motion commits the final state atomically.
Each projection has its own fit. A plan that was whole on the screen is fitted
again in the destination and stays at 100%; a plan the user moved or scaled
keeps its physical scale and centre (#1956).
The Plan, Devices and Interior editors are flat, so this also applies
between 3D View and any of them (#2008):
a plan that was whole in 3D opens whole in the editor, and one nobody moved
there is whole in 3D again. The fit is taken for the editor's own stage, with
its toolbar and Properties. A camera changed in the editor is carried back as
it is. Moving between editors never refits, and does not count as a change;
nor does a frame that has grown while editing. Orbiting or zooming the free 3D
camera has no flat equivalent: the editor opens from the fixed View camera, and
the 3D pose is there again on return. With motion the fit is taken in the
transparent middle of the fade, without it together with the mode. A change
interrupted before that still owes the fit to the next frame.

Finishes is the exception: it opens over View in 3D (#1779, #2088). A plan that was
whole opens whole in Finishes. A plan the user moved or scaled, in View or in a flat
editor, keeps its physical scale and centre, and a free 3D camera keeps its pose.
When Finishes was opened over 2D, moving the camera in it is not a View change:
leaving Finishes returns that 2D view, and going to a flat editor opens that editor
with the same returned view. Opened over 3D, Finishes is the same 3D view, and
leaving it keeps the camera where it is. If the stage changed its size meanwhile, a plan that was whole
is fitted to the new stage. The view is restored for the stage the destination
has, not for the one narrowed by the Finishes panel. Another floor, including one
created from Finishes, opens with its own view, and Finishes and a flat editor are
never open together.

In the flat editors, gestures do not update saved View intent while the editor is open.
Exiting saves the CURRENT floor's working zoom as its new View preference;
there is no restoration of the camera from editor entry (#1207 supersedes
HP-1543). Changing floors keeps the existing per-floor restore policy. The next
mode switch preserves the newly selected floor's camera. Reload restores the
saved scalar with the existing centering policy; it does not persist a new
camera-centre preference.

The default-off General setting `center_summary` uses the existing screen
camera for ordinary View only: center and Fit all use the actually visible
summary panel's free area, including right/bottom layouts and rotation.
The camera still covers the full stage. A hidden or unfitted panel reserves
nothing; HA value ticks do not recenter. Manual and warm-restored cameras and
editor handoff retain their world camera. Cold per-space restore retains the
saved canonical zoom and centers in the free area. External-screen profiles
keep their own explicit `center_summary` value; bare kiosk is unchanged.

Frame growth/shrink rebases relative zoom while retaining physical screen scale
and centre at every quarter turn. Frames still grow/recompute normally, including
the editor union and View's recomputed core. Snapshot-held device positions use
the identity of the layout actually painted, not a newer layout awaiting capture.
Automatic rebasing and first application of a saved camera may exceed ordinary
1/3–8 fit limits. Effective command bounds minimally include the shown camera.
Subsequent explicit pan/zoom steps contract those bounds towards the standard
range without snapping; Fit all explicitly returns to the standard centred fit.
Expanded bounds are local to the current camera/floor context, not configuration.

## §3 Validation limits

`custom_components/houseplan/validation.py`:

| Symbol | Range | What it is |
| --- | --- | --- |
| `_COORD` (layout x/y) | `-5_000_000 .. 5_000_000` | coordinate |
| `_GEOM` (room x/y, poly points, opening x/y, `view_box` origin) | `-5_000_000 .. 5_000_000` | coordinate |
| `_EXTENT` (room w/h, `view_box` w/h) | `0.0001 .. 5_000_000` | size — strictly positive |
| `_NORM` (decor x/y/w/h) | `-5_000_000 .. 5_000_000` | coordinate |
| stair `x/y`, `length/width/radius` | `-5_000_000 .. 5_000_000`; sizes positive | continuous transform |
| opening `length` | `0.0001 .. 5_000_000` | size — strictly positive |

`+/-5_000_000` is **garbage insurance, not a frame**. At 240 cm per normalised unit this is 12,000 km — unreachable
in a home, while still stopping a stored `1e100` from making the plan
invisible for every client (the failure HP-1500-03 / HP-1501-01
closed). Sizes stay strictly positive because SVG divides by them and
`viewBox="0 0 0 0"` paints nothing (HP-1502-01).

## §4 The content frame

`contentFrame(items, opts)` in `src/space-geometry.ts` — pure, unit
tested. Input is a list of **items**, one per drawn/placed object:

* every room (its own bounding box — polygon or legacy rect);
* the backdrop image rectangle, when the space has one;
* every opening (door/window/gate) end-to-end segment;
* every drawn zero-thickness wall axis, using its two endpoints in place of a masonry body;
* every decor shape;
* every stair, using its complete rotated rectangle or circular footprint;
* every device the layout actually places in this space **and that the card
  actually draws** — a HIDDEN device (docs/FILTERING.md) is not content: the
  frame is presentation, and an object nobody can see must not decide what the
  plan opens on. It keeps its auto-grid cell and every aggregation it feeds;
  it simply is not an item here. Ghosts in the device editor are not items
  either — reaching them is §5's job, not the opening view's.

The full card's local eye (#919) reveals active user-hidden devices as ordinary
content. Fit/outliers then include them, while toggling the eye preserves the
current camera and screen icon sizes. Inside an editor the frame still only
grows. Disabled service ghosts and the independent static card are unchanged.

Output:

```ts
{ core: Rect | null, all: Rect | null, outliers: number }
```

* `core` — bbox of the **main mass**, padded. This is the opening view.
* `all` — bbox of **everything**, padded. This is what "show the far
  objects" fits.
* `outliers` — how many items were left out of `core`.

Both rectangles are padded by `pad` (default `0.05`) of the longer
side, and degenerate axes are inflated (see §4.2).

For a space with a **backdrop image** the image rectangle is one of the
items, so the image still sets the extent — cropping to the rooms would
hide the parts of the picture nobody has outlined yet (owner, point 2).

Fallback order when there are no items at all: the stored `view_box`
(the "hint"), then the legacy unit square. This is the only place
`view_box` is still read for framing.

### §4.1 Outlier rejection

An object standing an order of magnitude further away than the rest
must not decide the opening view, but must still be reachable. The
criterion is deliberately rank-based (medians/percentiles), so a single
absurd value cannot move it:

1. Items whose coordinates fall outside the sane range
   (`+/-CANVAS_LIMIT`, i.e. the same `+/-5000` the backend accepts) are
   dropped outright — that is corruption, not content.
2. With fewer than `MIN_VOTERS = 4` items no outlier is declared:
   with two objects there is no majority to be far from.
3. `m` = component-wise **median** of the item centres.
4. `d_i` = Chebyshev distance `max(|x_i-m_x|, |y_i-m_y|)` from `m`.
5. `spread` = the **75th percentile** of `d`, floored at
   `MIN_SPREAD = 0.05 * NORM_W` (50 render units, about a small room),
   so a tightly clustered plan does not call its own neighbour an
   outlier.
6. Item `i` is an outlier iff `d_i > OUTLIER_K * spread`, with
   `OUTLIER_K = 10` — literally "an order of magnitude further than
   the bulk".
7. **Majority veto**: if more than a third of the items came out as
   outliers, this is not a plan with strays — it is a spread-out plan.
   No outliers are declared and `core = all`.

When `outliers > 0` the card shows an unobtrusive inline hint (no
modal) — "there are objects far from the plan" with a **Show** action
that fits `all`.

Whatever the vote rejects is rejected **everywhere the plan is measured**,
not only in the viewBox: §6's `iconUnit` runs the same vote over the rooms.
One notion of "the plan", or a stray the frame had just thrown out came back
as icons ninety times too big (audit DEV-2C947-03).

The radar **Configure on plan** setup (#774) frames the plan with the same
items and opens on `core`, with one exception: when `core` would cut the
contour of the room being configured it opens on `all`, so the vote can never
hide the room the user is placing the sensor in. The frame is fixed for the
setup session; the stored `view_box` still counts only when nothing is drawn.

### §4.3 The frame in an editor

Inside an editor the frame only ever **grows** (`unionRect` with the previous
one): it bounds pan and defines what zoom 1 means, and a frame that shrank the
instant a room was deleted would move the ground under a live gesture.

That union belongs to the editor session and to nothing else. The memo key
carries the growth flag, so leaving for View recomputes the frame from the
content instead of inheriting the union — otherwise a room dragged five
canvases away in the Plan editor kept View framing the empty ground it had
left behind, until some unrelated model change happened to invalidate the memo
(audit DEV-2C947-02).

### §4.2 Degenerate frames

An SVG `viewBox` with a zero axis paints nothing, so a frame still has
a floor:

* an axis shorter than `DEGENERATE = 0.03 * NORM_W` is grown to
  `FLOOR = 0.2 * NORM_W`, centred on itself. For point-only content the
  fallback span is 240 cm instead, independent of stored units. This keeps
  the camera around a lone marker or a row of markers from zooming in as
  though a single point defined a room.

That covers "one lone marker" and "a collinear row of markers". A real
thin shape (a 100-unit corridor) is well above the threshold and keeps
its tight frame. This is the only survivor of the old safety props —
the `-25 % .. 125 %` envelope that used to reject far content is gone,
replaced by §4.1 (the envelope WAS the bug: content past the old square
was silently excluded from the frame).

### §4.4 Static-card house frame

The full `houseplan-card` and the default `houseplan-space-card` continue to
use the canonical content frame above. A static card may explicitly select
`fit: house`. That second frame is structural and static-card-only:

* every sane room and (when visible) complete door/window/gate symbol
  envelope participates; positive/zero walls, independent walls and
  columns participate only while `show_borders` renders them (#384 — hidden
  architecture must not widen the tight frame, mirroring the `hide_openings`
  guard for symbols);
* every structural item is kept — the outlier vote cannot discard a detached
  but valid wing;
* there is no intentional outer padding, but analytic bounds include the
  painted half-strokes and the complete state-independent opening motion;
* backdrop, decor, room labels, devices, badges, Glow and sunlight do not vote.

Excluded auxiliary objects are not hidden; they stay in the same coordinate
system and may be clipped outside the structural frame. With no sane structural
item, the operation falls back atomically to the ordinary content frame. The
shared degenerate-axis floor still applies, so a line-only structure cannot
produce a zero-sized SVG `viewBox`.

## §5 Zoom and pan

* **Historic SVG 2.5D raster joins (#1555, through v1.86.1).** Detail and overview use one mask and its
  inverse on the same untransformed stage. The shared edge stays inside decodable
  pixels and is aligned to the device pixel grid; neither bitmap changes the
  camera transform or the SVG hit surface. If split composition is unavailable,
  covered frames can still use one bitmap, with exact SVG for uncovered
  views. See [ISOMETRIC](ISOMETRIC.md) for the hold and handoff contract.
* **Vacuum path attachment (#871).** The SVG path inside the HTML device
  layer inherits that layer's camera once. Its `viewBox` and clip follow the
  marker layer’s authored basis. In WebGL 3D the floor camera projects the trail.
  The animated tip uses the current composed SVG screen inverse. Both views use
  the same saved physical path and calibration. See [VACUUM](VACUUM.md).
* **Zoom in** — unchanged, `ZOOM_MAX = 8`.
* **Zoom out** — `MIN_ZOOM = 1/3`: you can see three times the content
  frame and no further. Empty space beyond that is not information.
* **Discrete camera motion** (#82) — wheel, `−`/`+`, Fit all, the home arrow
  and the plan-surface double-click/tap interpolate the
  existing exact camera target for
  160–220 ms with `cubic-bezier(0.2, 0.7, 0.2, 1)`. Zoom is logarithmic and
  the world centre is linear; the final frame is the same clamped `viewBox`
  the immediate path used before #82. Rapid wheel input retargets one RAF from
  the camera actually on screen, accumulates from its pending target and keeps
  the current pointer anchor. It never queues transitions or uses a CSS scale.
  Pinch and pan remain direct 1:1 gestures. Pointerdown freezes the presented
  camera; mode, space, projection, resize, structural adoption, hidden state
  and disconnect cancel or settle it before taking ownership. Reduced motion
  always commits the exact target immediately. View persists only the settled
  target once; editor camera remains session-only.
* **Dashboard reload (#2035).** An authenticated full Lovelace card with a
  stable placement remembers its settled zoom and unrotated centre per floor
  and projection in browser-local preferences, independently of other cards.
  A completed free 3D camera move keeps its pose; a preset image is not used
  as its cold preview. Restore uses the measured card size/current plan bounds
  and keeps the ordinary pan limits. This survives a new document/browser or
  device reboot in the same profile, not clearing site data. Unresolved slots,
  editor previews and external-screen profiles retain their existing rules.
  Select's node capture runs before the ordinary stage handler, so its
  successful capture explicitly performs the same presented-camera freeze.
  Rejected node hits do not claim camera ownership.
* **LED gradient during zoom (#789).** Actual scale changes temporarily paint
  24 of the retained 48 mask bands; light, geometry and the coloured strip stay
  visible. Full quality returns after 160 ms of scale inactivity, including
  a paused pinch. This also covers reduced-motion wheel/fit/button zoom, but
  not pure pan, clamped no-ops, structural resize or mode transitions. Camera
  ownership changes and teardown reset the transient state; static cards are
  unaffected. The detailed light contract is in [LIGHT](LIGHT.md).
* **Pan** — available at **every zoom**, in view mode and in every
  editor, and bounded by the content frame inflated by
  `PAN_SLACK = 1.0` of `max(view, frame)` on each side. You can walk
  off the plan (there is no edge), but not into infinity.
  Until 2026-08-04 a drag moved the view only while `zoom > 1`: on the
  old bounded canvas a plan smaller than the scene genuinely had
  nowhere to go, so the gate was harmless. With no edge left it was
  simply a missing feature, and the owner reported it as one
  («таскать план при любом масштабе»). The zoom no longer takes part
  in the decision — `_clampView` alone says how far you may walk.
* **Who owns the pointer.** A drag pans only when it starts on empty
  scene: the room-resize handles, device badges, openings, room labels
  stairs and the decor shapes take the pointer first (`_stagePointerDown`
  bails out on them), and a drawing tool that consumes the press —
  decor line/rect/ellipse/text — bails out too. Two fingers are always
  a pinch, never a pan. On a **kiosk** screen at swipe zoom (`≤ 1`,
  more than one space), a floor swipe may start only inside the inner
  **48 CSS px** strip of the left/right stage edge that has a previous/next
  space. The first movement past the 8 px Manhattan boundary becomes a swipe
  only when it points inward and `|dx| > 1.5 × |dy|`; equality, the wrong
  direction, a start outside the strip and an edge without a neighbour all
  become ordinary pan. The decision remains final until release (`_panLock`).
  Screen surfaces inside the stage (wall-thickness dialog, LED picker,
  editor tray, summary and recovery overlay) own pointer and wheel input.
  Native input, textarea, select and editable paths also refuse scene gestures;
  a contact on a surface never becomes a second scene-pinch contact (#900).
  The wall-thickness dialog lives outside the camera layers. Its background,
  label and unit drag it after more than 3 CSS px Manhattan movement; fields
  and buttons retain native input. Its full rectangle stays 8 px inside the
  stage (an oversized dialog uses the top-left inset), including after resize.
  Pan/zoom leaves its screen position fixed. Cancel/capture loss keeps its last
  position; closing discards that session position without a geometry write.
* **Room fit (#152).** A clean primary click/tap on the browser-painted room
  target fits that room's final floor plus its visible boundary wall body into
  the middle 80% of the stage. Devices, openings/actions and the HA Area link
  keep their own gesture; the non-interactive room-label surface maps to the
  same room id. The action uses the existing camera transition controller and
  does not write the per-space zoom preference. Its session-only room intent
  is reapplied atomically on a stable stage resize, then cleared by manual
  camera input, Fit all/home, mode/space/projection changes, structural
  adoption, hidden state or disconnect. A pointer tap waits up to 350 ms before
  applying room fit: this lets a second clean plan tap select Fit all without
  first animating into the room. Keyboard activation remains immediate.
* **Plan-surface fit (#449, #691).** Two clean primary clicks/taps within 350 ms
  on stage background, room fill or a non-interactive room label invoke the
  same Fit all command in View and kiosk. The two taps may use different plan
  surfaces or rooms, but must use the same pointer modality and space. A single
  room tap still fits that room once its 350 ms decision window expires; a
  single background tap stays passive. Device, vacuum, opening, stair, link and
  control paths cancel both the sequence and any pending room fit; so do pan,
  pinch, swipe, long press, cancellation, editor/mode/space/projection changes
  and lifecycle adoption. Mouse, touch and pen share this contract but do not
  pair with one another. In the Plan and Interior editors with Select active,
  and in the Devices editor outside LED drawing, the same shortcut fits from
  free canvas space. Objects and edit handles retain their gestures. The
  camera stays in the editor and a single tap never fits a room there.
  In ordinary View and the editors, repeating the gesture from its fitted
  camera returns to the preceding zoom and centre. Free 3D restores its
  physical pose and lens. A manual pan or zoom, Fit all from another control,
  or a space change discards the previous camera. Kiosk only fits.
* **The lock is final, at the release too** (audit DEV-1DA1-02). The
  release used to ask `swipeTarget()` again from the raw start→end
  vector, ignoring the lock — so a *curved* gesture (a short vertical
  lead-in that locks `pan`, then a long horizontal sweep) dragged the
  plan under the finger and still landed on another storey when it
  lifted: the worst kind of surprise on a wall tablet. `_panLock ===
  'pan'` now means no floor change, whatever the overall vector ends up
  looking like; only a gesture locked as `swipe` may reach
  `swipeTarget()`, and it never pans on the way. A motionless tap locks
  nothing, so a clean plan-surface double-tap remains available.
* **"Home is that way" arrow** — when the content frame is entirely
  outside the current view, a small pointer appears at the view edge
  in the frame's direction. Clicking it fits the content. Cheap
  insurance against getting lost in the empty plane.
  An empty space has no arrow: its fallback `view_box` and an editor's
  accumulated bounds are camera aids, not real content. Roomless content
  (for example an independent partition or backdrop) keeps the ordinary
  arrow. Presence is retained with the existing frame cache, without another
  geometry pass on each paint (#1329).

## §6 Icon size — a percentage of the plan

**Unchanged behaviour** — an icon scales with the plan, exactly as it
always did. (A first cut of the infinite canvas made it a fixed
percentage of the viewport; the owner looked at it on 2026-08-03 and
asked for the original back. The history is kept here because the
reasoning for the *numerator* below is the whole point.)

Before the infinite canvas:

```
--icon-size: iconPct * vb.w / view.w   (cqw)
```

Now (`iconCqw()` in `src/space-geometry.ts`, pure and unit tested):

```
--icon-size: iconPct * iconUnit(space) * kioskScale / view.w   (cqw)
```

Read it in render units: a marker always occupies
`iconPct/100 * iconUnit` **render units** of the plan, whatever the
frame and whatever the zoom. Dividing by the width of the visible view
turns that into the percentage of the container `cqw` means. Zoom in
2x and the marker is 2x bigger, together with the walls it sits on.

**Why the numerator changed.** `vb.w` was the stored `view_box`, and
`view_box` is not a frame any more (§4). Keeping a fixed `NORM_W`
there would have been worse than wrong: on a plan drawn 2 canvases
wide the frame is ~2.2 canvases, so every marker would come out 2.2x
smaller than on an ordinary plan — and 55x smaller on a plan 50
canvases out, i.e. an invisible dot. `iconUnit(space) =
max(NORM_W, mainMassOfTheRooms)` — the extent of the rooms **after the same
outlier vote §4.1 applies to the frame** (rooms only, so the full card and the
static card cannot drift apart), and it is:

* **exactly `NORM_W` for every plan that fits the old square**, and the
  editor has only ever stored `view_box: [0,0,1,1]`, so `iconUnit ===
  vb.w` there and the rendered pixel size is bit-identical to the
  pre-canvas card (verified against the v1.56.0 bundle at a fixed view:
  `3.400 / 3.091 / 6.182 / 12.364 cqw`, i.e. `28.52 / 26.11 / 50.22 /
  98.44 px`, both bundles);
* **proportional to an outsized plan**, so a runaway plan gets markers
  of the same apparent size as an ordinary one.

Everything else is untouched: the per-device multiplier `marker.size`
and the kiosk icon/font scales still feed `--dev-size`, and every
satellite (badges, LQI chips, presence rings, ripples) still derives
from `--dev-size`. The full card and the static
`houseplan-space-card` call the same `iconCqw()` — the static card has
no zoom, but its frame is the content now, so a bare `iconPct` would
have made its markers shrink as the frame tightened.

Public `icon_size` (default 2.5, UI range 1–6) is a compatibility unit: a
value > 8 is a legacy pixel size and falls back to 2.5, and the surface boundary
converts it through `effectiveDeviceBaseSize()` (2.5 → 2.25, #212/#213) before
`device-face.ts` sees it; the face applies no late visual factor. Marker sizes
are `cqw` inside `.stage { container-type: inline-size }`.

**Auto-placement spacing** (`defaultPositions` -> `declump`) is measured
in render units and uses the same `iconUnit`, so the icon's footprint
and the distance markers are pushed apart by can never drift apart — and
the outlier vote reaches the spacing through the very same call.

## §7 Adaptive grid

The drawing grid is a dot pattern at `pitch = NORM_W / GRID_N`. On a
plan several canvases wide, zoomed out, the dots merged into a grey
wash. `gridLevels(pitch, pxPerUnit, minPx)` (pure, unit tested) picks:

* `fine` — the smallest multiplier from `1, 2, 5, 10, 20, 50, 100,
  200, 500, 1000` whose on-screen step is at least `minPx` (7 px);
  finer dots are simply not drawn;
* `coarse` — the next multiplier that is at least `5 x fine`, drawn
  bigger/darker, so the eye keeps a scale reference (the usual CAD
  every-5th/10th-line convention);
* `null` when even the coarsest step would be sub-pixel — then there
  is no grid at all rather than a grey fog.

The grid rectangle also follows the **view**, not the old `view_box`,
so it is there wherever you pan.

The editor grid paints a bounded 25% beyond each side of that view (#1081).
The existing 100ms/15% live-camera refresh updates its rectangle together with
the scene viewBox; intervening moves use the same compositor projection and
perform no grid/layout/full-render work. This shares the scene exposure limit,
including at 800% zoom, rather than enlarging the whole plan or GPU layer.

The dots are a **hint, not content** (owner 2026-08-04): at full strength
they argued with the plan on white paper. `.griddot` is `opacity: 0.35`,
`.griddot.major` `opacity: 0.5` (styles.ts) — both muted, the CAD
hierarchy kept, coarse nodes still denser than fine ones. The grid lives
in the editors only; View never draws it (`smoke_grid_fade`).

## §8 Toolbar

The middle button of the zoom control was "Reset zoom" (`_resetZoom`,
disabled at zoom 1). It **is** the fit-everything action, so it was
re-labelled rather than duplicated: `title.zoom_fit` — "Fit all" /
«Вписать всё», icon unchanged (`mdi:fit-to-page-outline`), and it is no
longer disabled at zoom 1 (at zoom 1 off-centre it still has work to
do). It fits `core` — the same rectangle the plan opens with. Far
objects are reached through the outlier hint's **Show** action, which
fits `all`.

## §9 Drag limits and the snap contract (dev, DEV-B58)

Wall-side dimensions (#1381) are a read-only consumer of these admitted
positions, never another snap/constraint solver. Drawing compares the current
rubber band with the already confirmed graph (each click already commits its
edge), node moves use the native accepted candidate, and Resize uses its exact
preview. Canonical uncut material ownership bounds the shared resolver; an
invalid node outline hides measurements rather than reusing an obsolete face.
Merge/attach hover intentionally has no measurement until the native tool has
an admitted physical candidate; an uncomputed receiver never borrows old faces.
Before exact material construction, the reader selects a bounded graph with
complete nearby room cycles and one finite end-incidence halo (not a recursive
flood of connected rooms). Its local signature reuses dimensions across remote
graph edits. These partial graphs are read-only and never reach a writer.
Geometry is cached independently of camera/language/HA state. Projection and
collision layout use cached stage size and text metrics, keeping 1 CSS-pixel
ink and horizontal 12px labels under zoom/rotation. Ordinary ink is pointer
transparent; only the dense value list owns scrolling. No numeric input,
document writes or additional Undo command comes from showing a measurement.

Opening gaps, opening placement, decor-Line length and device equal spacing
reuse this same record/layout/formatter/renderer and camera child part (#1398).
`editor-dimension-record.ts` is the presentation contract;
`editor-dimension-adapters.ts` reads native geometry. Historical `wall-side-`
module names and test hooks remain compatible; there is no second renderer.
Selected and dragged openings show one physical Properties gap, frozen before
the first movement. A 180° host-axis reversal cannot change its physical end,
side or row. New-opening placement retains the full native physical set.
No trustworthy reference means no invented rail or zero. A legitimate zero
keeps the opening axis for its ticks. Native selection/pivot/hinge/handles and
the opening-centre magnet guide remain separate and unchanged.

Every adjacent gap of the magnet's entire continuous equal-step horizontal or
vertical row is shown centre-to-centre, including internal neighbours. Its
native run search retains actual centres as presentation metadata; target
choice, priority and capture/release remain unchanged. Shell clearance is
added outside the supports. Short values move to another row or the scroll
list, never disappear. Decor Line keeps its native angle/45° badge separately.
The common layer uses 1px strokes, 12px horizontal text, metre precision of
three decimals (existing imperial format), 12px initial offset plus 16px rows,
4px witness overshoot and a theme-surface label only (16px high, radius2,
opacity.94). Rows and numbers of wall sides follow the pose on
the plan at first sight and stay for the gesture; ticks lean by the pose on
screen. Random carrier or node IDs decide neither (#2018). Camera frames project cached records without resolving physical
faces again. These are transient editor values, not new schema/history.

### 9.1 One bound, and it is the backend's

The rule: **an editor gesture has exactly one bound, `±CANVAS_LIMIT`
(±5000 normalised, ±`SANE_LIMIT` in render units), and it is the same
number `validation.py` enforces.** It is a garbage limit — insurance
against a stored `1e100` — and never a frame. `clampCanvasR` /
`clampCanvasN` (`space-geometry.ts`) are the only two functions that may
impose it, and `_snap()` applies `clampCanvasR` on the way out, so every
gesture that goes through the snap is bounded by construction.

Room drawing, split, resize and opening placement had no clamp before
and still have none of their own — they inherit it from `_snap()` /
`clampCanvasN` at the write.

### 9.2 The grid step never changed

`_gridPitch = NORM_W / GRID_N = 1000 / 240`. Both constants; neither
depends on the content frame, the view, the zoom, `view_box`, or
`cell_cm`. `git log -S` confirms neither has been touched since v1.4.0
(the one historical change, `GRID_N` 120 → 240, halved the step, so the
old nodes stayed a subset of the new ones and every position was
preserved).

**So the infinite canvas did NOT move any existing element off the
grid.** `gridLevels()` (§7) chooses which multiples of that pitch are
still legible at the current zoom — it changes what is DRAWN, never what
is SNAPPED TO. An element that looks off-grid is off-grid because it was
placed by something that never snapped, not because the lattice moved.

### 9.3 What snaps, and to what

Two kinds of element, because a door rounded to a grid node while its
wall runs diagonally is broken geometry, not a tidy plan:

**GRID-BOUND — rounded to the nearest node:**

| Element | Where |
| --- | --- |
| the backdrop picture: move (its top-left corner) and proportional/independent corner scale | `BackdropFrameGestureRuntime.move` → `port.snap` / `snapToGrid` (docs/DECOR-EDITOR.md §3) |
| room vertices (draw tool) | `_markupClick` → `_snap` |
| split tool's interior vertices | `_splitClick` → `_snap` |
| fixed-topology room-wall resize | `_rszMove` → `_snap`; the last safe node before a corner/opening/third room wins |
| decor draft endpoints, text anchor | `_decorPointerDown` / `_stagePointerMove` → `_snap` |
| decor move | `_decorMoveUpdate` → `_snap` of the resulting ANCHOR |
| device markers without a selected wall/device contact | `_devicePlacementForCanvas` → `_persistDevicePlacement` |
| a device marker pulled to an equal-spacing target (#873) | `SpacingMagnet.resolve` (`src/device-spacing.ts`): the target itself is a node |
| room labels | `_labelMove` → `_savePos` |
| auto-placed markers (`defaultPositions`), the `spaceCenter` fallback, an undragged room label | `snapPt` |

**Equal spacing (#873, Devices editor).** The point one step past either end
of a row of markers is offered as a target only when it is already a grid
node — the ordinary device rounding (`_devicePlacementForCanvas`) leaves it in
place — and it is on the canvas. A captured marker is therefore placed exactly
there and stays GRID-BOUND, and both gaps stay equal after saving; a row of
markers between nodes offers no target (Optimize moves them onto nodes). The
pull is 6 CSS px in and 10 px out, measured from the raw pointer point, the
same at every zoom; outside it the nearest node applies as before. Alignment
guides remain indication only. This rule remains independent of #866's
Snapping switch and Alt bypass.

**Continuous device contact (#866).** A selected safe contact to a visible
physical wall face (including opening cuts), or compatible neighbouring shell,
is the device-placement exception: the same nine-decimal canonical point is
previewed and saved without grid rounding. Wall capture/release is 6/9 CSS px;
device contact is 14/22 CSS px. Without a contact, independent #873 spacing and
the grid remain fallback. Snapping defaults ON for this session; OFF/Alt bypass
only wall/device magnets, not spacing, and do not dissolve existing outlines.
Only one marker moves. Optimize preserves proven contacts against unchanged
candidate hosts, not arbitrary off-grid positions. No group data is persisted.

Device alignment and equal-spacing references come from the actually painted
icon roster (`device-icon-roster.ts`), not the full discovered device list.
Exclude the moving marker, other spaces, hidden/removed/HA-disabled markers
and an icon replaced by an active LED strip. A service ghost is a reference
only when it is actually painted and positionable. This never changes the
grid, marker rounding, equal-spacing 6/10 px hysteresis or room-label `_savePos`.
Hidden/pagehide, editor/space changes and detach retire only an unfinished
marker preview: discard queued moves/live guides, release capture and restore
both its saved coordinates and imperative painted position. No write/history
or old-tail activation follows. A drag already released to the serial writer
keeps its pending save. Shared lifecycle subscriptions are disposed on detach.

**WALL-BOUND — projected onto the wall, then the offset ALONG the wall
quantised to the same step, measured from the wall's first corner:**

| Element | Where |
| --- | --- |
| openings, placed and dragged | `snapToWall(..., { step, length })` |
| split tool's points ON a wall | `snapPointAlongPoly` |

**NODE-MOVE — constrained hybrid (#803, Plan / Select only):**

| Element | Resolver |
| --- | --- |
| a saved endpoint, shared room corner, T/X junction | `resolveNodeMoveSnap`: frozen original axes and exact incident-wall H/V goals, then parallel-wall-end alignment (#885), before the free grid fallback |

Within 12 CSS pixels, choose the nearest compatible goal; ties prefer an
original axis, then horizontal, then vertical, then the stable wall ID. Two
equal goals on the same wall use the anchor's numeric `(x,y)` order, never its
stored a/b order. A frozen axis/carrier quantises **only the longitudinal
offset**, measured from its stable wall's fixed end; never round X/Y again
after projection. An exact compatible H/V goal outranks that quantisation.
With no eligible constraint, the usual `1/240` XY grid is the fallback.
An exact point shared by the winning original-axis goal and a non-parallel H/V
goal is retained without longitudinal rounding, even with the axis guide still
active. A coincident/parallel H/V line alone is not such a point constraint.

Select dangling-end attach (#1330) follows existing endpoint Merge priority.
After a deliberate >3 CSS px drag, only a degree-one supported source may
capture a different finite carrier. Quantize distance along original.from by
Draw's GRID_STEP_N rule, then retain graphDrawTargetRef's exact projection.
Rank and test the 12 CSS px radius against that final point. Different eligible
carriers within 1 CSS px of the best distance are ambiguous and refuse the
whole gesture. No target leaves ordinary Move in charge. A zero displacement
never initiates attach. Held feedback is an outline, host line and exact target;
one release producer/proof owns the split, ACK and one history command.

A T must stay on its original passing axis. An X chooses the nearest original
axis on first unambiguous movement and freezes it for the gesture; an initial
tie is a no-op. Finite carrier ends, intervening junctions, thickness boundaries
and opening intervals/jambs are barriers, not snap destinations that can be
jumped. Distinct hit nodes less than 8 CSS pixels apart request zoom; exact
coincident endpoints are one physical node. Coordinate identity still uses the
existing positional tolerance. For grouping noisy atom directions and counting
their owned rays, TS/Python share one angular predicate
`abs(cross(unit,unit)) <= sqrt(2e-9 - 1e-18)`; an axis cannot borrow rays from
another axis. This does not round, merge or globally straighten saved geometry.

After those goals (#885), the node is the placed end of every incident wall
that is exactly horizontal or vertical at the resolved target. Within 8 CSS
pixels of the line through an end of a PARALLEL exact H/V wall (zero thickness
included; walls the node moves are not candidates) the coordinate along that
wall becomes exactly the candidate's, off-grid included; the cross coordinate
is never touched, so an H/V goal or carrier on the other coordinate stays
exact (they add up). A frozen axis/carrier allows only its own direction, so a
T aligns only along its passing wall; a diagonal one never aligns. On the same
coordinate an incident fixed end's H/V goal that is as near or nearer to the
pointer keeps the node's own result. Only one coordinate is aligned. Because
the aligned wall stays exact H/V, the target still shares a coordinate with its
fixed end, so `applyNodeMove` and the backend accept it unchanged.

The Walls tool adds one architectural resolver before the free grid fallback.
Within a 12 CSS-pixel hit zone, exact endpoints win over wall axes. Two distinct
endpoints that are less than the live 8 CSS-pixel distinguishability threshold
apart produce an explicit ambiguous result: the segment is not committed and
the user is asked to zoom. Exact coincident endpoints are still one node. The
active thick rubber-band always paints its centreline and final node above the
body; an active snap marker replaces, rather than duplicates, that final node.

After architectural snapping, a Walls segment within `0.25°` of a horizontal
or vertical axis is made exact by moving only its free endpoint (#290). Hover,
the active marker and click consume that same point. A nearby saved endpoint
which would require the forbidden one-step slope therefore loses snap
ownership instead of being joined invisibly. Shift-selected 45° rays and true
diagonals outside the shared tolerance are unchanged.

Only when no endpoint, axis or contour closure owns the point (#885): an exact
horizontal or vertical active segment aligns its free end with the line through
an end of a parallel exact H/V wall of the space — room edges, independent
walls of any thickness including zero, and the accepted segments of the active
chain — when the pointer is within 8 CSS pixels of that line on either side.
The coordinate along the segment becomes exactly the candidate's (off-grid
included); the anchor's cross coordinate stays. Several candidates: the nearest
on screen. Shift keeps it at 0°/90° and never at 45°. Order: endpoint/axis/
closure > alignment > grid; hover, labels and click consume that same point.

For Walls drawing the independent-end guide observes that very winning #885
endpoint in the existing pass, including zero-thickness walls; it never runs
a second snap query. Endpoint/axis/closure, ambiguous and true Shift-diagonal
owners cannot leave a stale independent-end guide. The former room/active-chain
indication remains unchanged, and there is only one painted guide layer.

`alignGuides()` stays indication in every context. The former "indication
only — no magnetism, the grid owns the position" rule now holds everywhere
except these two gestures: Walls drawing and the node move have the alignment
magnet above (owner's decision 2026-10-13). The radius is in screen pixels, so
zooming in narrows it in plan units; there is no bypass key.

On an axis-aligned wall whose corners are on the grid — every wall the
editor itself draws — the two rules give the same point. An opening is
also kept inside its wall by half its own length.

Three things were fixed here besides the new coverage:

* #1844: a free decor drag snaps the **delta** from the original anchor.
  A grab preserves any existing offset and does not correct an untouched
  axis. A real geometric target may override the selected increment.
* `defaultPositions` / `labelPos` / the `spaceCenter` fallback placed
  auto elements at centroids, which are not nodes for an odd-sized or
  polygonal room. These were the most likely source of "some elements
  are between the points" on an untouched plan.
* `snapToGrid` and `snapR` now return a value that is already on a node
  **bit-identical**. The round trip through a non-dyadic pitch
  (1000/240) otherwise turns an exact `500` into `500.00000000000006`,
  and "is this on the grid?" starts answering no.

### 9.4 Shift

There is no free-position mode. `Shift` never suspends coordinate
snapping. For a Walls segment with an anchor it selects the nearest 45° ray:
an endpoint is accepted only when it lies on that ray, and a wall-axis hit is
the exact forward ray/solid-segment intersection inside the pointer hit zone.
An incompatible ordinary snap is ignored; only then does the nearest grid node
on the ray become the fallback. The green angle badge uses the actual vector
(horizontal, vertical or `|dx| = |dy|`), so 89.9°/90.1° are not advertised as
exact. For other tools Shift modifies only the current gesture: square/circle creation,
independent ordinary-decor resize axes, free ordinary-decor/backdrop rotation,
the compass step, or bypassing the furniture wall magnet while the ordinary
decor/room/grid magnet remains active. Furniture resize is the explicit
exception to positional quantisation: it is continuous in both modes, with
Shift selecting independent axes, while Shift on its rotation handle snaps to
45°. Furniture placement and movement remain grid-bound.

Stairs use the continuous branch of this contract for their complete
transform. Move and resize stay off-grid when authored there; Shift snaps only
rotation to 45°. Wall magnet resolves the visible physical face (including
half-thickness) and stair magnet resolves outer footprint-to-footprint contact.
Neither save/load nor Optimize may replace that contact with a nearby lattice
node.

### 9.5 «Оптимизировать планы»

Explicit whole-plan maintenance — the preview/apply pass that repairs stored
off-node coordinates, model upgrades, open spans and wall intervals — is a
storage contract, not a canvas one: `CONFIG-COMPATIBILITY.md`, section
«Optimize plans: explicit whole-plan maintenance». Ordinary grid-bound
editing never performs it implicitly.

## What is deliberately NOT done

### Quarter-turn presentation (#1070)

The #1119 presentation owner animates each button turn for 280 ms with cubic
ease-out over the stationary background. Ordered presses retain their endpoint;
mode/floor/authority changes and disconnect retire old callbacks and restore
styles/input. Reduced motion goes directly to the same canonical final frame.
The screen-facing contact projection recomputes contours/hits from upright
measured boxes and transformed anchors/walls, without rewriting placement.

`view-frame.ts` owns exact 0/90/180/270 matrices, inverse vectors, display bounds
and HTML anchor percentages. The saved camera remains in the unrotated frame;
`_cameraView` reads it, while `_viewOr` derives a presentation view. Rotating does
not write camera numbers, canonical geometry, config or layout. Native pointer
points and screen deltas use the inverse basis; keyboard arrows share it.
All mode-transition viewport states remain canonical, including intermediate
frames. The presentation renderer derives their current scale from that same
canonical viewport rather than a terminal zoom value.

View remembers camera and rotation separately by placement, space and
projection. The initial angle falls back to existing card and device
preferences. Each explicit rotation on the main panel also updates
`houseplan_card_rotation_v1` for the static card and screen profiles that
inherit the panel angle. Dashboard cards keep their own rotation.
Quarter turns swap the fit dimensions; no repeated transform is accumulated.
SVG geometry has one plane transform and HTML screen-facing roots use the same
point helper. The #1081 grid keeps its existing exposure/refresh budget, with
coverage expressed in canonical plan coordinates inside the rotated plane.

* No new stored space/layout field. The frame is derived every time; there is
  nothing to migrate, nothing to keep in sync, nothing to corrupt.
* `view_box` is still WRITTEN as `[0,0,1,1]` on space creation and is
  still required by the schema — removing a required field is a
  breaking storage change for old clients and buys nothing.
* The outlier hint has no "hide this object" action. Deciding what to
  do with a stray marker is the device editor's job.

## Independent wall geometry

`partitions[].a/b` and `wall_columns[].center` use the
same normalized-X coordinate convention as `room.poly`; both axes are divided
by `NORM_W`. Every interactive write passes through the global grid snap and
the ±`CANVAS_LIMIT` guard. Rigid partition drag clamps one shared delta against
both endpoints, so it cannot deform the segment or let its far endpoint cross
the backend boundary. Hit areas and drag thresholds are expressed in CSS
pixels, therefore selection remains usable at every zoom.

The architectural connection overlay of the **Walls** tool and the planar
face graph that offers rooms after a closed chain are wall contracts:
`WALL-THICKNESS.md`, sections «Architectural connection overlay» and «Planar
wall faces».

## Derived floor preparation (#1454)

Mounted View/card/kiosk surfaces prepare one requested floor before any pull
reader can enter a heavy cache miss. `floor-cache-runtime.ts` owns navigation
and authority fencing, `floor-geometry-frame.ts` uses the existing canonical
algorithms, and `floor-cache-scheduler.ts` owns one isolated module worker.
The current navigation preempts obsolete work and demanded summary-area jobs;
unrequested hidden floors are not warmed eagerly. A blocked/crashed worker has
one observable canonical synchronous fallback, not an unbounded retry loop.

Hydration feeds the existing bodies, union, inner-contour, clean-floor,
opening-index/tunnel, floor-paint and isometric LRUs. The lossless graph codec
retains exact integers, shared references, non-enumerable topology and the
direct/exact-paint/isometric semantic side tables. Clean-floor area remains
lazy; serializing a frame must not trigger stair subtraction. The renderer's
current-state light scene is prepared separately and never persisted.
After structural readiness, contact/cover light revisions use a silent,
coalesced worker refresh: the current door/device UI and input remain live,
without a loading status, inert stage or camera refit. The last accepted light
table can paint briefly until the latest result arrives; navigation and
authority changes still retire that work. Light failure keeps the bounded
canonical light fallback, not a permanent loading state.
`geometry-work.ts` counts actual producer entries in each realm, including
hidden full-union fallbacks; cache-hit counters alone are insufficient proof.

L1 is an inert, bounded shape vocabulary, not saved SVG markup. It carries
anonymous **calculated** frame/fit extents from the same completed view,
including outliers and isometric overlay envelopes. Architectural bounding
boxes cannot replace that packet. The independent SHA-256 fit key includes
layout, decor, marker metric profiles, rotation and display dependencies.
Nested built-in SVG viewports are flattened through their native matrices;
images, text labels, device/live layers and executable/URL attributes are not
serialized. The normal header/viewport measuring controller also runs during
passive preparation. Matching fit inputs use the same camera; preview is not
marked complete or editable. A same-floor coherent complete frame has priority
over replacing it with L1 while a new current-state candidate is prepared.
In WebGL 3D, L1 supplies the fit/camera hint. A matching neutral 3D startup
preview may be painted separately (#1520, #1522). Flat retains its passive preview. Both loading surfaces use the same day/night environment
as the ready View; a static background retains the configured colour.

The local IndexedDB generation is optional and separate from canonical data,
backups and assets. See `WARM-REMOUNT.md` for scope, cold hints and failure
behavior. Targeted witnesses are `floor-cache-*.test.mjs`,
`smoke_floor_persistent_cache.mjs`, `smoke_floor_cache_storage.mjs`,
`smoke_floor_light_refresh.mjs` and
`performance/floor-persistent-cache.mjs`; the benchmark distinguishes cached
display from fresh accepted current readiness and retains every sample.

## Stairs/LED editor demand (#1098)

Stair previews and LED vertex points belong to the gesture until pointerup;
`routeHouseplanEditorUpdate` coalesces their paint through the existing live
editor rAF. Selection/down and the terminal commit keep ordinary host updates.
Stair cancel/Escape discards the preview without writing or bumping the config
epoch. A successful stair write uses the existing scalar canonicalization
before its optimistic frame, so the ACK retains the same clean-floor key.

`physicalSpaceRecord` remains a conservative general projection. The masonry
consumer (`physicalFloorFingerprint`, also used by demanded physical models,
bodies, inner contours, contacts and architectural lighting) additionally drops
only `led_strips`, `stairs`, `plan_x`, `plan_y`, `plan_scale`, `plan_scale_x`,
`plan_scale_y`, `plan_angle`, `plan_opacity`. `cleanFloorFingerprint` retains
`stairs`; summary areas use it too. Both retain `plan_url`, `plan_aspect`,
structural fields and every unknown field/setting. No broad `plan_*` match.

DemandSpaceModels wrappers memoize raw `stairList(raw.stairs)` and raw backdrop
`{href: raw.plan_url, ...planRect(raw,NORM_W)}` within each read. The eight-floor
physical LRU can then ignore those fields without serving stale derived data.
The outer card `_modelCache` still refreshes on the config epoch/server adoption;
its `_cfgFingerprint` retains backdrop fields. The other model owner is the
summary runtime: its read wrappers refresh on the observed config revision and
its area keys retain stairs. No model cache was narrowed beyond its consumer.


## Wall-node mouse ownership (#1259)

In Plan/Select, the transparent handle and the capture-phase node picker share
one radius: at least 12 CSS px and the physical 5 cm marker radius plus 2 CSS px.
That allowance covers the non-scaling stroke and integer contextmenu coordinate
projection on both axes. Rendering keeps the existing marker size. Move and
right-click arbitration use the same radius, including after an accepted move;
nearest-node choice and the existing 8 CSS px ambiguity rule remain unchanged.
This input metric does not alter merge magnets, physical geometry, validation,
ACL/CAS, history or ACK ownership.
