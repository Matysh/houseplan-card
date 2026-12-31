# Touch support policy

Kiosk's space switcher (#1127) is a pointer-transparent hidden overlay until a
field tap/click reveals it. Its 44×44 buttons work at any zoom, stop underlying
plan gestures, and scroll within the field when needed. Pointer ownership keeps
it visible through pan/pinch; five idle seconds hide it and remove it from focus
and hit testing. Fixed floors and single-space profiles have no switcher.
It never reserves camera space or changes fitting.

External-screen profiles (#1113) configure main-panel kiosk from a desktop General settings dialog. Kiosk pan/pinch, double-tap Fit all, edge swipe and3-second size hold remain supported; with a profile, Fit all returns to the profile's scale (#2125). A profile with `lock_camera` (#2123) turns pan, pinch, double tap, room focus and 3D orbit off without consuming taps on devices, edge swipe or the size hold; a moved finger still does not click. Explicit profile/link scales lock only their local sliders. Idle fit without auto-advance waits while a finger or modal owns the interaction and runs once per idle period. This adds no editor touch-parity obligation.

The main panel also enters the same kiosk explicitly through /houseplan/kiosk[/N] or root hpkiosk=1/hpspace=N (#1103). The main-panel kiosk now hides the whole card header, including its HA menu (#1120); Back or the ordinary /houseplan URL exits. One-based position pins one space; absent/invalid positions retain all-space swipe behavior. This does not change the input support policy.

Approved by the owner on **2026-08-08**. This document is the source of truth
for product scope, implementation trade-offs, documentation and release
acceptance on touch devices.

In live 3D (#1650), a single finger orbits after the movement threshold.
Use two fingers to pan; a deliberate spread or pinch moves the camera through
the plan. Lifting only one contact does not start a fresh orbit or activate
an object. The enabled outside edge of the kiosk keeps its floor swipe, and
Fit all or double tap restores the configured kiosk viewpoint. This does not
change the 2D or editor gestures.

## Product contract

House Plan is a **touch-first product in View and kiosk**, but its editors are
**desktop-first administration tools**.

This contract applies equally to the primary `/houseplan` sidebar panel and to
optional dashboard cards. In ordinary panel View, the 44 × 44 px HA menu follows
native visibility policy: narrow HA or a hidden wide sidebar, except native HA
kiosk or an external provider with hasSidebar:true. House Plan kiosk hides its
whole header and menu; Home Assistant kiosk state does not silently enable
House Plan's separate card kiosk mode.

| Surface | Desktop browser with mouse/keyboard | Touch/coarse-pointer device |
|---|---|---|
| View | Fully supported | **Fully supported; must be convenient and reliable** |
| Sidebar panel shell and drawer access | Fully supported | **Fully supported** |
| Kiosk | Supported | **Primary supported environment** |
| View dialogs and safe device actions | Fully supported | **Fully supported** |
| Plan editor | **Reference editing environment** | Best effort; partial, awkward or missing operations are allowed |
| Device editor | **Reference editing environment** | Best effort |
| Background editor | **Reference editing environment** | Best effort |

Users must be told to create and maintain plans in a desktop browser. A tablet
or phone may expose the editor tabs, and individual operations may work, but
editor parity with desktop is not promised.

## What “fully supported View” means

Quarter-turn buttons use the shared 280 ms presentation (#1119), with reduced
motion retaining its final frame. Plan gestures stay blocked only during that
finite motion; queued header turns remain usable and retirement restores input.
Screen-facing contact silhouettes remain the same basis for painted badges and
native device hits after each quarter turn. Properties in all three editors
use the owning card's 1024 px boundary; editor touch remains best effort.

On phones, tablets, wall panels and HA Companion apps, the ordinary View must:

The main /houseplan panel (#1120) has one full-height card header, without
a separate outer title bar or 56 px reserve. The 44 px HA menu is first inside it:
visible for narrow HA or a hidden wide sidebar; native HA kiosk or an external
provider's hasSidebar:true hides it. House Plan route/profile kiosk hides the
whole header and menu; Back or the ordinary /houseplan URL exits.

Adaptation measures actual content, names, locale and available container
width. In order: short Plan/Devices/Background labels with equal pencils become
distinct compact icons; exactly Zoom out/Fit all/Zoom in disappear; space tabs
become a dropdown; the editor/action gap shrinks to 10 px. The ordinary presentation uses up to two rows. If it needs a third row,
#1371 selects one row with the space context and a44 ×44px vertical-ellipsis
action button. Multiple available spaces use the standard dropdown;
one available space, including a pinned card, uses its plain name. Long names
truncate. The menu retains permitted original commands, including current space settings
and Add space. Zoom out/Fit all/Zoom in are omitted from the compact menu;
gestures retain zoom. The native44 ×44px HA drawer control stays separate,
left of the space context, under its existing visibility policy.
Expansion restores the reverse sequence without fixed width thresholds.
Header groups and ordinary editor close have44px targets. In the compact
editor chrome, Close/Undo/Redo form a40 ×40px column with4px gaps;
ordinary and two-row editor layout is unchanged. Rotation/zoom
are separate outlined groups with10px between them. Gestures retain zoom.
Properties independently uses 1024 px of card width. Lovelace uses the same
content-based header (#1184), starting with space navigation and receiving no HA menu.

- render the plan and current states correctly;
- use the same content-based header in panel and Lovelace at every width,
  preserving actions and44px View targets through the compact menu after two ordinary rows;
- select floor tabs or the shared dropdown by actual available space, retaining
  touch selection, accepted floor and editor dirty-navigation guards;
- keep editor close reachable through the compact menu or shared 44px slot.
  There is no viewport-based gear menu or fixed 1024px header threshold.
  Internal editor toolbars may wrap; editors remain desktop-first/best effort on touch;
- support convenient pan, pinch zoom and space switching;
- keep the room Area administration shortcut out of the touch hit plane on
  screens without hover. The shortcut is visually clipped and non-interactive
  until deliberate keyboard focus; its native 44px keyboard target and desktop
  behavior remain available. Stairs/devices and pan own the freed space (#1128);
- treat a linked stair as a floor-navigation target only after a clean tap;
  pan, pinch, long press, swipe and cancellation tails must stay inert;
- reserve floor switching for an inward horizontal gesture that starts in the
  48 CSS px strip of an edge with a neighbouring space; a drag elsewhere and
  an unavailable edge must pan the plan;
- fit the whole plan after two clean taps on background, room fill or a passive
  room label. A single room tap fits only after the 350 ms second-tap window,
  with no intermediate camera motion; keyboard room activation stays immediate;
- provide a touch path for essential information that desktop exposes through
  hover;
- open and close View dialogs without clipping their essential content or
  actions;
- perform supported device actions safely and predictably;
- remain usable after backgrounding, resize, orientation changes and warm
  remount;
- preserve kiosk gestures and prevent accidental editor interactions.

The kiosk's empty-stage 3 s hold is cancelled when the existing movement
classifier recognizes pan or swipe. Returning to the original press point does
not re-arm it; small sub-threshold jitter still permits stationary holding.
After that hold opens the screen-size dialog, releasing it or receiving a
delayed compatibility click must not operate the dialog. A new deliberate tap
after release works immediately, including when the release did not reach the
stage; no extra stage tap or waiting period is required (#831).

An active kiosk carousel returns the plan to Fit all after 60 idle seconds,
then continues on its next tick. A down contact, active camera/gesture or local
dialog holds both fit and cycling; closing a local dialog starts a new 60s pause.
Plan wheel/keyboard and dialog input count alongside touch. No pointermove
polling or gesture thresholds change. Idle reset is absent without active
cycling. A floor change closes old View action contexts; a confirmation never
operates a marker or door which has moved, disappeared or changed its lock (#846).

The View marker's 600 ms hold is cancelled by its own release/cancel/capture
loss, navigation, blur, page hiding or detach. A blur-interrupted short or long
press never activates on release. Hidden/pagehide forget old physical contacts
but retain inert click/contextmenu tails; the first deliberate new touch, mouse
or keyboard action works immediately. Capture loss before physical up does not
make a still-held contact fresh; implicit capture loss after an accepted room
tap does not cancel its delayed room fit. Existing device cards remain open
through blur/backgrounding. The kiosk's separate 3 s hold policy is unchanged.

During every intermediate pan or pinch frame, walls, floors, room fills,
hatching, lighting and markers must remain continuously painted. The scene SVGs
stay on one promoted compositor path from the first movement until the terminal
frame; a budgeted redraw or an unrelated Home Assistant state update must never
flash white, become transparent or momentarily expose the stage background.
This contract applies equally to browsers and HA Companion WebViews.
LED light remains continuously visible during zoom, but its gradient may use
24 instead of 48 bands while the scale actually changes (#789, owner-approved
2026-10-04). The original quality returns after 160 ms without a scale change,
including a pause with fingers still down. This is the same bounded policy on
mouse and touch, not permission to hide lighting or simplify geometry, walls,
openings or idle frames. Pure pan and static cards keep full LED quality.
`smoke_daycycle_layer_budget` additionally proves that the first camera move on
a 1 cm/grid-point day-cycle plan switches its filtered paper silhouette to the
screen-bounded fallback, leaves no implicit overlap-promoted plan layer, and
samples the compositor-presented pinch frames. A fresh idle frame still matches
the accepted `day-cycle-*` goldens; the real-device beta pass remains the field
acceptance for WebView-specific tile loss (#582).

Once a second touch joins an input sequence, that whole sequence is navigation
only, whichever contact began on a device marker. Marker tap, long press,
confirmation, service calls and touch-generated context menu stay blocked
through every release, cancellation or lost capture and through any delayed
browser compatibility activation. A new pointer down after the old contacts
have ended starts a deliberate input sequence immediately; users never have to
wait before the next single tap or long press. A later real mouse pointerdown or
keyboard context-menu key is likewise fresh intent and preserves the desktop
context-menu contract.

The optional Device settings short-tap action (#1050) opens the existing dialog
only for a House Plan writer outside kiosk. View right click (#1089) first opens
the shared five-command device menu; its Settings command has the same guard.
Read-only users retain the two information commands; kiosk retains the previous
right-click refusal and never opens this menu. A real desktop context-menu key
uses the same menu, while an outside closing click cannot activate the device
under it. A fresh pointer or key works immediately after that consumed tail.
Touch long press remains informational; pinch/cancel compatibility tails never
become a settings entry. Opening settings does not enable stage editor tools,
and editing within the dialog retains the existing desktop-first guarantee.

The summary panel, both halves of its control, and its simple settings form are
supported View surfaces: each control has a 44 × 44 px or larger target, panel
scrolling owns its touch gesture instead of zooming the plan, and the settings
dialog retains reachable content and actions on a narrow viewport. The panel
may hide because its measured House Plan stage is too small; this is responsive
safety, not loss of the user's per-card show preference.

A touch-only failure in View is a product defect, not an accepted limitation of
the editor policy.

## Pointer modality and hover ownership

Hover is instance-local and follows the latest real pointer input. It is
enabled only after a mouse event when the browser also reports fine,
hover-capable hardware. Touch and pen input immediately clear transient room
and device hover, including tooltips; browser-generated compatibility mouse
events must not restore it. A later real mouse move on a hybrid device restores
desktop hover without a reload. Space/mode changes, page hiding and remounts
also discard transient hover. Keyboard focus and explicit click/tap surfaces
remain independent of this visual hover gate.

Browser-generated enter/over events after layout or remount cannot reactivate
a retired mouse-hover gate. A new mouse move or press revalidates it; keyboard
focus remains independent of ignored boundary events.

Device pointer tooltips wait 150 ms within one hover owner. Movement during
that dwell updates the prospective anchor; after opening the anchor stays put.
Live HA commits retain the current presentation and refresh its content without
replaying entry. Device surfaces use UI Kit's 180/140 ms opacity reveal/leave,
with immediate paint under reduced motion. Departure and hard lifecycle changes
retire pending visits; a real viewport resize can reclamp an open tooltip.

In View, a device reached with visible keyboard focus opens the same anchored
device tooltip as mouse hover. It follows focus from marker to marker and closes
on blur, space/mode changes, page hiding or remount. Touch and pen still never
open it and immediately clear it on hybrid hardware.

When device markers are packed more tightly than their 44 × 44 px minimum
targets, the marker visibly painted under the pointer owns that point. Only an
otherwise empty overlap of invisible target floors is resolved by the nearest
marker core. This same screen-space owner is held for the complete pointer
sequence, so hover, tap, long press, context menu and Devices-editor drag cannot
switch to a neighbour between press and release. Saved marker coordinates and
the visible layout are not moved to manufacture separation.

The default-on **Show the room information window on hover** preference applies
only after this pointer-modality gate has enabled real mouse hover. Turning it
off leaves the room highlight and device tooltips unchanged; it does not add a
touch or pen replacement for the room window.

A double tap on free canvas space fits the plan in Plan and Background with
Select active, and in Devices when the LED drawing tool is inactive. Objects
and edit handles keep their gestures. In ordinary View and the editors, a
second double tap from the fitted view restores the previous zoom and centre.
Pan, zoom, Fit all and space changes clear that return point.

## What “best-effort editors” means

On a coarse-pointer or no-hover device, an editor operation may:

- have less convenient hit targets or gestures;
- require a workflow that is practical only with a mouse and keyboard;
- omit a desktop-only shortcut or precision interaction;
- be hidden or disabled when no safe touch interaction exists;
- have a documented layout or usability limitation;
- be intentionally deferred when touch parity is disproportionately expensive.

This is an explicit scope decision. New editor features are designed and
accepted against the desktop reference environment first. Touch editor support
is added when it is cheap, robust and does not complicate the desktop model.

## Safety floor that still applies to touch editors

“Best effort” never permits:

- data corruption or silent loss of saved plan data;
- an unsafe Home Assistant service call;
- bypassing permissions or destructive confirmation;
- leaving the card permanently stuck outside View;
- an editor exception that breaks ordinary View or kiosk;
- saving unintended geometry merely because a pinch, pointer cancellation or
  second touch was misread as a click.

If a desktop interaction cannot be translated safely to touch, prefer a clear
disabled/absent action and a desktop recommendation over a deceptively working
control.

The shared editor context tray follows this safety floor: its visible surface
owns its pointer events, narrow action rows scroll internally, and a press used
only to dismiss an explicit group/palette is consumed instead of falling
through to the plan. A button of the tray or of Properties works only for a
press that began on that surface: the tap that selected an object never presses
the action that appeared under the finger (#1965); the next tap works at once.
Pinch/pan outside the tray remains scene-owned. This is a
safety guarantee, not a promise of full touch parity for editor precision work.

The same ownership applies to the wall-thickness dialog and LED picker (#900):
pointer, touch and pen input on them never pans or pinches the plan or writes
geometry. A surface contact cannot join a scene pinch. The thickness dialog's
background can be dragged on desktop; moving it by touch remains best effort.
Wheel over the thickness dialog leaves both the plan and its number unchanged;
the LED picker keeps its own normal list scrolling.

The Plan editor's Walls chain follows the same floor. One clean tap may append
one segment; pan, pinch, a second pointer, `pointercancel` and a suppressed
synthetic click never append, finish or convert the chain. An open chain
finishes as ordinary walls only through an explicit finish action: a
tool/editor/floor change, `Esc`, the tray's Reset, route/hash departure or
rejecting every closed face (docs/WALL-THICKNESS.md §11, Finishing a chain).
Junction hover is best effort on coarse pointers; click resolution remains
authoritative.
With no active chain, a clean tap inside an exact bounded wall face may offer a
room without drawing another segment; the tap is resolved again at commit time.
Desktop `Shift` bypasses that offer and constrains drawing to an exact 45° ray;
touch has no separate modifier gesture. A pan, pinch, cancellation or second
pointer never accepts a face, applies a small-gap repair or creates a room.

Stair placement and transforms remain best-effort editor interactions on
touch, but the safety floor is strict: cancellation and navigation gestures do
not create, move, save or follow a stair. A long press in View does not activate
its target floor, and the next deliberate tap is re-armed immediately.

During a View/editor visual transition the moving stage is inert while the
header tabs remain available. A pinch, cancelled pointer or synthetic click
cannot operate stale geometry; leaving the editor is always a single safe
action. The decorative smoothness of the editor chrome remains best effort on
coarse-pointer devices, while the correct final View frame is release-blocking.

### LED strip tool (#780)

The LED tool applies the same safety floor as the wall chain: only a clean
tap adds a point; pan, pinch, a second finger, `pointercancel`, a lost
capture and the synthetic click after navigation add nothing, finish nothing
and open no picker. The touch hint does not require keyboard modifiers:
switching the tool off finishes the chain. In the View the whole stripe is
one target with `max(22 CSS px, t/2)` hit radius; a pan or pinch over it calls
no action, long press or more-info, and the next clean tap works at once.

## Deliberate degradation rule

When an editor change would be expensive to implement correctly for touch, the
change may ship as desktop-only or with reduced touch behaviour if all of the
following are true:

1. View and kiosk are unaffected.
2. Plan data and device actions remain safe.
3. Desktop editing is complete and tested.
4. The touch limitation is deliberate, described in the user-facing
   limitations and, where useful, next to the affected workflow.
5. Existing automated touch-editor coverage is explicitly updated or
   reclassified in the same change; it is not silently ignored.
6. The release notes mention the limitation when it is material to users.

An accidental regression is not made acceptable merely by calling it
best-effort after discovery.

## Input classification

Do not classify support from screen width alone.

- `pointer: coarse`, no hover, touch pointer events and mobile/Companion
  environments are touch scenarios.
- A narrow desktop window with a fine pointer remains a desktop editing
  scenario.
- Hybrid laptops must keep both View paths usable. Their editors may use the
  desktop path when a fine pointer and keyboard are actually available.
- Stylus editing is best effort unless a specific feature explicitly promises
  it.

## Testing and release gates

Release-blocking guarantees:

1. View on desktop.
2. View and kiosk on representative touch/mobile environments.
3. All editors on desktop with mouse/keyboard.
4. The touch-editor safety floor above.

Touch-editor feature parity is not a general release gate. Targeted tests may
still protect individual touch workflows that the product intentionally keeps;
removing such a guarantee requires an explicit scope/documentation change, not
just deletion of the failing test.

The companion Home Assistant suite does this on an emulated phone, upright and
on its side, with touches alone (#1954). View, 3D, the header and its dialogs
are checked as fully supported; taps are also checked in WebKit. In the editors
it protects the common edits that work today — drawing a room, placing, moving
and deleting a door, placing and moving furniture, adding and moving a device,
typing a number in Properties — and the safety floor for pinch and pan. This
does not extend the best-effort promise to other editor operations.

Stable-release manual coverage must include at least one phone/Companion View
and one wall-tablet/kiosk View. Editor smoke coverage on touch is scoped to
safe entry/exit, no accidental mutation during multi-touch, and any separately
promised workflow.

## Documentation rule

Every user-facing description of the editors must recommend desktop for plan
creation and maintenance. Documentation must not imply full touch-editor
support merely because the tabs are visible on a tablet. New editor feature
specifications and code reviews must state one of:

- `Touch editor: supported`;
- `Touch editor: best effort / intentionally degraded`;
- `Touch editor: not exposed`.

If touch work is omitted because of cost, that is an accepted product decision
only after it is written down.
