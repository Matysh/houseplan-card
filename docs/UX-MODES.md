# UX redesign: three modes (approved 2026-07-21)

Main-panel `hpprofile=N` enables kiosk and resolves a server profile. Path/hpspace selects the space ahead of the profile; URL field overrides win, then explicit profile values, then local preferences/defaults. Path precedence applies only to hpkiosk/hpspace, so query profile/overrides work on /kiosk/N too. Explicit summary/scale overrides lock their corresponding local control; kiosk never renders the two summary control buttons, even for legacy controls=true or hpcontrols=1; summary contents/preferences remain active (#1132). Local preferences share the panel root across all kiosk aliases; Lovelace identities stay unchanged. A Lovelace card with `kiosk: true` may name a profile itself through `screen_profile: N` (#2123): its own explicit `floor`, `cycle`, `view` and `plan_rotation` win, then the profile, then local preferences. A profile's `lock_camera` pins the camera to the profile reference in both hosts: pinch, pan, wheel, double tap, room focus and 3D orbit are inert, while device taps, space switching and the size hold keep working. General settings → External screens is writer-only and follows the approved UI-002r3 constructor. Its outer Save closes through the shared animated exit only after a same-session successful ACK (#1113).

In ordinary View, right-click a device to choose Device settings, HA more-info, Device card, Hide (or Show on plan for a hidden device shown through the eye), or Delete. Read-only users retain informational commands; writer commands are disabled with a reason. Kiosk keeps its existing refusal and touch hold keeps opening the device card. Delete removes the plan representation only after the existing confirmation. The menu uses the common UI Kit and leaves the current mode, floor and camera unchanged. (#1089)

Main sidebar kiosk entry (#1103) accepts /houseplan/kiosk[/N] and the equivalent root hpkiosk=1/hpspace=N query. Explicit path wins entirely; invalid positions mean all spaces. The runtime routeKiosk property shares the existing effective kiosk/fixed-space guards, not persisted settings. View/dirty decisions remain coherent through SPA navigation; no implicit browser fullscreen or change to HA sidebar preferences; #1120 governs the main-page header and menu.

> Approved design for reorganizing all card interactions into three tab-like modes.
> Driven by the owner's mandate and confirmed by real user feedback
> ([issue #3](https://github.com/Matysh/houseplan-card/issues/3): *"When moving the
> map around, I sometimes move the doors/sensors around"*). This document is the
> source of truth for the implemented mode architecture and later iterations.

## Principle

Vacuum history (#999) is an explicit writer-only preview entered through the
existing device settings outside kiosk. View and Devices render the selected
history on the ordinary overlay surface; Plan and Background suppress it and
disable Show with an explanation, without switching modes. The filled Show
button and dated banner mean that accepted history is actually painted.
Choosing another list row does not replace it. Close preserves even a pending
Show; Hide, space/robot change, revoked authority or confirmed new cleanup
retires it. Reload has no persisted preview to restore.

The approved #963 chrome places the right-hand header actions in one wrapping
pool, with three44px zoom targets and joined44px summary controls. The composite
settings glyph shows a complete gear and panel; active toggles use an accent
border, transparent face and normal icon colour (#976).
Space navigation and editor switches remain separate. Rooms contains Merge,
Split, Resize and Delete; Background's Shapes contains Line, Rectangle and
Ellipse before Text. Undo/Redo are named icon buttons immediately before Close
in all three editor bars. Editor/header hints use the common delayed hp-help
surface in the top layer; visible tool captions do not repeat as tooltips.
Wide Properties begins at the shared header's lower edge, with static expanded
headings and intrinsic section transitions (240ms, disabled for reduced motion).

Devices editor (#866) has a session-local Snapping toggle (default ON) and
Alt bypass for wall/device contacts only; #873 equal spacing remains independent.
Dragging moves one marker, never its connected neighbours. Flat View/kiosk may
show derived shared outlines but no editor toggle, drag handle or group action.
Individual tap/hold/confirmation authority remains unchanged.

The main /houseplan panel (#1120) has one full-height card header, without
a separate outer title bar or 56 px reserve. The 44 px HA menu is first inside it:
visible for narrow HA or a hidden wide sidebar; native HA kiosk or an external
provider's hasSidebar:true hides it. House Plan route/profile kiosk hides the
whole header and menu; Back or the ordinary /houseplan URL exits.

Adaptation measures actual content, names, locale and available container
width. In order: short Plan/Devices/Background labels with equal pencils become
distinct compact icons; exactly Zoom out/Fit all/Zoom in disappear; space tabs
become a dropdown; the editor/action gap shrinks to 10 px. Before the controls
wrap, #1364 selects one compact row: the space selector (or a plain name when
only one space is available) and a 44px vertical-ellipsis action button. Pinned
cards also retain their space name. The menu reuses all permitted original
commands, including space settings and Add space. Expansion restores the reverse
sequence, without fixed width thresholds. This supersedes the hiding and
two-row compact matrix of #1347. Groups and editor close have44px targets; rotation/zoom
are separate outlined groups with10px between them. Gestures retain zoom.
Properties independently uses 1024 px of card width. #1184 applies this same
header, ordered intrinsic measurement and 44px targets to Lovelace. Only the
shell differs: HA menu belongs to the panel, while Lovelace starts directly with
space navigation (#1207). Saved custom title remains available for PDF only and
does not participate in header measurement. Sections uses the theme's card
radius, including the stage's lower corners, and a header in normal flow without
the outer HA header's sticky offset. The full-screen panel keeps square corners.
There is no separate viewport-based phone gear menu. Narrow View and editors
share the single-row intrinsic action-menu variant; internal editor toolbars
retain their own wrapping. Each embedded card measures its own container,
including fonts and content changes, independently of the window and neighbours.
Space tabs/dropdown retain accepted selection, dirty-navigation guards and
editor reorder when tabs are visible. Kiosk hides either placement's header.

A segmented control in the card header with three tabs; the active one is visually
highlighted, and edit modes add a colored frame around the stage so the mode is
obvious at a glance:

**[ 📐 Plan editor ] [ 🔧 Device editor ] [ ✏️ Background editor ]** — View has
NO tab (since v1.30.2). The Background editor (v1.33.0) manages a purely visual
decor layer (lines/rects/ovals/text/furniture/images in `space.decor`, one layer
above room fills and below live Glow, walls, devices and labels —
`DECOR-EDITOR.md` §1; inert everywhere outside its editor).

- **View** is the implicit default state: no editor tab is active. Navigation
  persistence remembers only the last space. Cold-start precedence for an
  unpinned card is a valid `#space=` hash → the `LS_NAV` space → `default_floor`
  → the first space, each checked against the live model (`resolveInitialSpace`,
  `src/initial-load.ts`); a card with `floor` neither reads nor writes `LS_NAV`
  (#93, #210). Reloading the page or leaving
  `/houseplan` (or a dashboard hosting the card) for another Home Assistant
  route and returning always opens View
  for that space; editor mode, selection and open editor dialogs are session
  state. A purely technical same-route Lovelace remount may preserve an
  unfinished editor session so an internal DOM rebuild does not destroy work.
- Activating an editor tab highlights it and opens that editor's bottom toolbar
  (all three editors have one). The toolbar and the header each
  carry an **X** that closes the editor back to View; re-clicking the active tab
  does nothing; editors switch directly with a short content fade and an
  interpolation between their measured toolbar heights, including wrapped
  multi-row layouts. Toolbar height, usable plan height, zoom/centre, canvas
  background and editor-specific layers move on one short timeline, so opening
  an editor never flashes a default scale or a mixed dark/white frame. A rapid
  second choice retargets from the visible intermediate frame. Reduced-motion
  preferences apply the same final state immediately. The header X sits in a
  44 × 44 px outlined close slot immediately after the active editor; in
  View there is no empty reserve. All editors remain directly reachable at
  narrow widths, through the same wrapping layout as the panel (#1184).
  The current physical scale and camera centre survive all mode switches.
  Exiting saves the editor's current working zoom for that floor, rather than
  restoring the old View camera. Frame changes rebase relative zoom, not object
  screen size; see CANVAS for expanded bounds and per-floor/reload policy.
- An editor's primary toolbar contains only persistent tools. Close is pinned
  in its own end cap. Selection actions, active-tool parameters, operation
  hints and palettes appear in one translucent context tray over the stage, so
  they do not shrink/refit the plan or move Close. Wall drawing and selected-wall
  actions keep the tray at the bottom centre of the visible plan (#1946). The tray is also
  the shared second-level surface for future explicitly approved tool groups;
  existing tools are not grouped automatically.
- All editor tabs are shown only to admins when
  `admin_only` is on.

## Input support policy

`TOUCH-SUPPORT.md` is authoritative for input parity:

- View and kiosk are fully supported touch surfaces. Essential information and
  safe actions may not depend on hover, a fine pointer or keyboard modifiers.
- Plan, Device and Background editors are desktop-first. Mouse/keyboard in a
  desktop browser is the reference editing environment.
- Editor operation on touch is best effort. A gesture or precision operation
  may be awkward, reduced or absent when correct parity is disproportionately
  expensive.
- Best effort never relaxes data integrity, permissions, destructive
  confirmations or protection against a pinch/pointer cancellation being saved
  as an unintended edit.

The presence of editor tabs on a tablet is not a promise of complete editor
support. User documentation recommends desktop for creation and maintenance.

## View — display and device interaction only

An optional live/tips, summary or Zigbee chunk failure has a persistent named
notice, not a disappearing toast (#848). The base plan and other safe actions
remain accessible. One explicit same-build retry keeps the notice until success;
a terminal failure offers reload only. A disabled summary/topology function is
not shown as broken. Kiosk recovery shares the version controller's existing
safety/claim, ordinary View reload is explicit and retains the editor discard
policy if invoked while editing.

Allowed: pan/zoom (wheel, pinch, buttons, double-click/tap on background, room
fill or passive room label to Fit all), switching spaces, device tap
(info / more-info / toggle per settings), long-press → info card, lock-badge tap
→ door/lock info card (openings themselves are inert in View; the card carries an
explicit Unlock/Lock button — the only way to operate a lock from the card;
plan-icon taps never toggle locks),
room-card link icon → HA area (HA administrators only, outside kiosk), clean single room click/tap → delayed room fit
(350 ms decision window; keyboard activation is immediate), room hover
highlight, hover tooltips (name, clean-floor area, temperature, signal).

Every toggle row in a device information card follows the existing confirmation
checkbox only when its effective action is Toggle or Run and the checkbox is
enabled (#849). A saved hidden value under Info, More-info or None does not ask.
The exact selected row is the sole service target, never the marker's controls
group; confirmation re-resolves its state and rejects a replaced binding, row
set, card, HA connection/user authority or unavailable/secure target. An ordinary
state frame may update the operation's direction without cancelling it; changing
only an explicit entity's registry parent does not replace that entity target.
Dispatch alone produces press feedback.
The lock-information badge is a named, focusable button with Enter/Space parity;
it never actuates a lock. Its Flat target remains about 15 px by owner choice
(#849). In 3D the projected body participates in the scene pick pass.

Room, device, opening and shared-control hover is a mouse-only transient layer:
the card enables it per instance after real mouse input on fine/hover hardware,
clears it on touch/pen and on mode, space or lifecycle boundaries, and restores
it when a real mouse is used again. Keyboard focus, selection and semantic
device state do not depend on that gate. Visible keyboard focus on a View device
opens the same marker-anchored tooltip as mouse hover; it moves with Tab focus
and closes at the usual focus, mode, space and lifecycle boundaries. Room hover
does not replace it; ordinary mouse hover on another device may show that
device temporarily, then pointerleave restores the still-focused device.
Touch and pen do not open it. A device action that actually dispatches
briefly scales its painted shell to 95% and back over 200 ms; informational,
editor and no-op paths do not imitate a successful action.

The global `settings.show_room_tooltip` preference controls only the floating
room information window. Missing or invalid values mean enabled; exact `false`
hides the window while room highlight and every device tooltip remain active.

The #437 summary is a screen-space View overlay, not another mode and not part
of the plan camera. Its header control separates settings from the local
show/hide choice. Shared block contents are available only to an authorised
non-kiosk editor; read-only users see the same dialog shell with local show and
View-size controls only. Kiosk keeps configured visibility without header controls.
In a landscape/square House Plan stage
the panel is on the right; in a portrait stage it is centred at the bottom.
Native HA `narrow` controls the independent mobile permission. Insufficient
measured stage space temporarily hides the overlay without changing the saved
local choice. The overlay remains View-only. Its settings and local show/hide
buttons remain direct header actions at every width outside kiosk, including
all three editors. Settings and the local choice can be changed there, but the
overlay appears only after returning to View. `houseplan-space-card` never renders any summary surface.

**General settings → Display → Show Zigbee signal** (#876), immediately after
battery status, is writer-only outside kiosk and defaults on. Each space's
Appearance → Visible layers offers Use general settings (including its current
on/off state), On or Off. Those controls affect system signal captions and
their existing tooltip/preview surfaces, not the independent room-card metric,
fills, explicit values or the opt-in topology control below. View/kiosk/static
remain display-only; mouse/keyboard is the editor reference.

The admin-only **General settings → Show Zigbee links on device hover** option
is off by default. Once an admin explicitly reads cached ZHA data or updates a
configured Zigbee2MQTT map, mouse hover temporarily draws only the observed
direct links incident to that device. A linked marker in another space is
counted beside the source without drawing an inter-space line. Hover never
fetches data; touch, pen, keyboard focus, kiosk, editors and the static card do
not expose this diagnostic layer. While it is visible, topology lines, arrows
and bubbles are above room names and unrelated device markers; the complete
source and locally connected marker shells stay above the topology. The layer
remains pointer-transparent and therefore does not change any existing action.

The same diagnostic gesture works on a device represented by an LED strip
(#1004). Its real visible path is highlighted, with a small fixed-screen halo
at half the path length; the arrow approaches that halo rather than the
strip's bounding box. Either hovered end uses the same endpoint. Existing
mouse/admin/View gates and physical-radio mapping apply; passive value badges,
touch, kiosk and editors do not become new topology entry points.

The outgoing remote-space caption includes the destination device name in
parentheses when known (#802). While actual diagnostic text badges are visible,
the matching device's pointer tooltip moves to a free part of the visible stage;
it hides only if no full non-overlapping placement fits and returns when space
becomes available. Marker positions and local routes do not move. Focus-only
tooltips, rooms and devices without diagnostic text retain their usual behaviour.

Removed from this mode (they move, not die):
- icon dragging ("drag anywhere", v1.9 — consciously reversed),
- room-label dragging,
- opening dragging along walls and double-click properties (v1.23.1),
- every edit button in the header (+device, 👁 show-all, ↺ reset, ⬡ rules, ⚙ general,
  per-space gear, markup toggle).

The device information card exposes **Edit** only to a Houseplan writer outside
kiosk (`can_write`, not HA `is_admin`). Direct and late lazy-runtime entries,
new-device acknowledgement and warm dialog restoration obey the same gate
(#844). Read-only/kiosk still have device controls, more-info and Close.
The saved **Device settings** action opens that same device editor without
changing mode (#1050). It requires the current loaded House Plan writer
authority outside kiosk; otherwise it shows the permission hint, without
loading the editor or falling back to information UI. In ordinary View, right
click instead opens the shared five-command device menu (#1089); its Device
settings item opens the same editor and is disabled for read-only users.
Kiosk retains its permission hint without opening the menu. The explicit
more-info action and long press retain their own behaviour. A delayed opening
must retain its original route, space, mode, HA/user authority and exact current
visible marker binding; ordinary HA state ticks do not invalidate the target.
The room's Area icon remains a passive part of the draggable label in Plan,
including for writers without HA-admin rights; it never navigates from Plan.
In View it is a separate native HA-admin button with an accessible name,
keyboard activation and a 44px touch floor; activating it never fits the room.
The room name remains an independent fit action. Other editors keep a passive
icon, and kiosk never displays it (#894).
On screens without hover the View Area shortcut is clipped and non-interactive
until keyboard focus, preventing its invisible target from covering stairs or
blocking pan. Keyboard focus restores the native 44px button; mouse-capable
desktop presentation is unchanged (#1128).

Header in View and editors uses the same outlined groups in the panel and
Lovelace (#1184). Actual content and container width select intrinsic phases:
compact editor icons, fewer zoom buttons, floor dropdown, then wrapping rows.
Summary and other permitted actions stay direct; no phone gear or empty editor
close reserve is retained. Gestures still zoom; kiosk hides the header.

## Plan — geometry and appearance of the space

Ordinary entry selects **Select** when the current space has rooms, contour
wall segments, independent walls (including zero-thickness), columns, openings
or stairs; without these it selects **Walls** (#928). Background images, decor,
devices and LED strips alone do not count. A real exit/reentry recomputes this;
rendering, an active-tab click and warm session adoption do not replace the
manual tool. Explicit new-space/onboarding and space-copy workflows retain
their Walls start. Entering does not write geometry or start a chain.
If a legacy wall model cannot be safely projected, Select stays usable without
node handles; it never repairs stored data or relaxes the write preflight.

- Right-click on a structural node opens its existing Delete menu with any
  idle Plan tool (#1075), without changing that tool or placing an object.
  Cold non-Select entry also loads the menu; moving nodes and their handles
  remain Select-only. Active chain, dirty field, dialog, transition and writer
  guards retain their current meaning; View/kiosk do not gain node input.
- **Select** alone offers rooms inside existing unoccupied closed wall faces
  (#1176): real mouse hover uses View's floor wash, accent halo and outline;
  clicking the same candidate opens the existing room form. Physical objects,
  contour walls, node handles, openings, stairs and room labels retain their
  input priority. Occupied, exterior and unclosed faces are not offered. **Walls**
  always starts/continues drawing inside these contours without a room offer;
  closing a newly drawn region still uses the existing automatic room queue.
- **Select** also moves wall nodes (#803): a saved endpoint, shared room corner
  or supported T/X intersection has a `grab` cursor; capture uses `grabbing`.
  The 12 CSS-pixel node hit wins there, while dragging a wall body outside it
  retains the existing rigid move. Nearby distinct nodes that cannot be
  distinguished request zoom instead of choosing arbitrarily.
- Drawing, node moves, Resize and idle wall selection share one read-only
  two-sided dimension model (#1381). During a gesture only physically changed
  intervals and their positively overlapping opposite-side counterparts show;
  this does not expand transitively or to unrelated collinear carriers. Resize
  measures both affected rooms at once and retains their area labels. Selected
  walls keep A/B endpoint tags, not the old offset axis ruler. Whole-body drags
  hide selection dimensions; cancellation restores a fresh current selection.
  An invalid/outline node preview or a merge/attach hover without an admitted
  physical candidate hides dimensions rather than showing old, mismatched faces.
  Escape reaches an active native gesture before Properties deselects it.
  Thin screen-space rails/witnesses and a scroll-owned numbered fallback add
  no input, writes, history, View/kiosk behavior or new touch guarantee.
- During a node drag the affected old walls remain visible at .35 opacity,
  including their hatch/axes and opening cuts; old opening symbols and active
  handles are hidden. One complete proposed position remains translucent;
  full hass/Lit frames never add a settled preview copy (#828). Unaffected geometry stays
  normal. Esc before release cancels the whole gesture, including late move/up
  events. Valid release is one atomic save and one Undo step; Undo/Redo restores
  exact IDs, geometry and opening hosts. Esc after a completed save is not Undo.
  Suppression of the gesture's trailing click is limited to pointer-compatible
  clicks on the stage; unrelated header/toolbar and keyboard activations remain
  usable without requiring another mouse press first.
- Undo/Redo of a node move (#843) is part of the shared Plan/Background history:
  any tool, after a mode, floor or editor change, by the toolbar button or the
  keyboard. Only capture and handles need Plan/Select; View, kiosk and
  non-writers get no geometry Undo. An unfinished Draw/Split draft or a text
  field keeps the first press. The step waits for this card's own pending or
  in-flight Save and is one server operation: the cursor, the «Undone/Redone»
  toast and the result floor (shown like any history step, editor and tool kept)
  follow acceptance; while it is in flight Undo/Redo are inactive. Refusals are
  named and keep the history: unavailable right now (transport, own write
  failed, backend processing failure or unknown code), update required for an
  incompatible client/model, another client changed the plan (`history.conflict`,
  both histories invalidated as before), the space cannot be opened
  (`floor` pinned elsewhere, refused before sending). If the person changed the
  target floor outside history (a title, a room), only that step is removed with
  «can no longer be undone/redone: the floor plan has changed». A node may be
  moved right after the person's own edit; another client's floor change still
  refuses it.
- A refused ordinary Undo/Redo (#883) never clears the history and never applies
  another step with the same press; the floor, editor, tool and plan stay and
  one toast explains it (no «Undone/Redone»). A step on a floor the card's
  `floor` forbids keeps its place in both directions: «This operation belongs to
  a space unavailable in this card. Open a card with access to that space or
  remove the fixed-floor setting.»; a temporary failure says «This operation is not
  available right now. Try again.». A step that can never be restored (its space
  is gone, its saved state or geometry cannot be safely restored) is removed
  alone: «Cannot undo/redo “name”: reason. Only this operation was removed from
  history.»; the remaining steps keep their order. In an active Walls chain a
  temporary refusal keeps its points and redo points; a removed step ends the
  chain as a session (saved walls unchanged, no Save, Walls stays selected), and
  the next press is an ordinary step.
- Repeated Undo/Redo in an active Walls chain keeps every session redo point
  and exact persisted segment ID/thickness (#891). An own rejected strict
  physical save rolls back only its physical batch and removes its exact
  provisional commands, not independent Background/other-floor history;
  a temporary deferred Undo/Redo failure restores an already accepted command's
  original cursor for an explicit retry. Surviving
  presentation snapshots cannot restore refused walls. Ordinary drag failures
  distinguish changed-plan conflict, update-required, proved unsafe geometry
  and temporary connection/backend failure. A new attempt is always explicit.
- A T slides on its original passing wall. An X freezes one original carrier
  and bends its transverse wall at the new node without moving the far ends.
  Doors/windows keep their physical distance from the fixed end; an unsafe
  interval, collision or unsupported complex through-junction refuses the whole
  edit. Frozen-axis / H/V / longitudinal-grid magnets follow CANVAS.md §9.3.
- Node handles and capture exist only in Plan / Select with write permission,
  never in other Plan tools, View, Devices, Background, read-only or kiosk.
  This is desktop mouse/keyboard editing; touch does not start a node move and
  a second pointer/pinch cancels it without saving. Tool, mode, floor, revision,
  permission and lifecycle changes also cancel unfinished gestures.

- Toolbar tools: **Walls** (one continuous chain with its session wall-thickness
  field, default 15 cm — docs/WALL-THICKNESS.md §6), Delete room, Merge, Split,
  Resize, Column,
  Opening (place / drag along walls / properties), Thickness
  (docs/WALL-THICKNESS.md — click a wall, set cm/inches from HA's unit system;
  `0..100`, while empty/invalid values are rejected), Room labels (drag
  positions — labels are part of the plan).
- Space gear dialog (title, plan image / hand-drawn, scale, Display section, show_lqi),
  add space, floors import, delete space. Saving a **new** space opens this
  editor with the draw tool armed (an empty floor has nothing useful in View).
- ⚙ General settings (fill palette) lives here — it is about the plan's appearance.

- Devices are landmarks here exactly as in Background (#687, #362): the same
  markers as View at 35% (each marker's own opacity multiplied, as the
  Background layer does) and fully pointer-inert — every press, hover and
  cursor belongs to the Plan tool, room label or room settings button below.
  Room labels share the device layer and stay opaque and interactive.
- Independent partitions and columns are masonry for hit testing as well as
  area/light: room hover stops at their physical bodies just as it stops at a
  thick room wall. This does not split the room or change its HA area.
- Changing Plan tool, editor or floor, `Esc`, the tray's Reset and route/hash
  departure finish an open Walls chain as ordinary partitions
  (docs/WALL-THICKNESS.md §11, Finishing a chain). Closing one or more planar
  faces opens the room queue; its decisions are buffered and applied as one
  Undo/Redo transaction. Re-selecting Walls, pan, pinch and pointer
  cancellation are not finish actions.
- If chain finalization fails, Keep editing preserves the session; explicit
  Leave without finishing forgets only its path/chain membership/hover, keeps
  persisted partitions and executes the requested tool/editor/floor change.
  Failed Escape/Reset without a destination leaves into Select; successful
  Escape retains Walls. Dirty device/room forms resolve their discard question
  first. Pending confirmations revalidate their own lifecycle, floor, geometry
  and navigation intent; rejected hash navigation restores the actual floor's
  URL. An actual external HA route departure is not intercepted (#851).
- Opening places every existing opening type on a room wall or a finished
  independent Walls segment. A hosted opening moves with that segment; deleting
  the segment requires an explicit cascade confirmation. Its physical gap does
  not break the structural wall axis used to recognize closed rooms (#185).
- Zero thickness is part of the ordinary wall system. **Walls** may draw it and
  **Thickness** may apply it to a contour, draft or independent segment. Space
  settings choose one common dashed/solid appearance: dashed transmits Glow and
  sun; solid is a zero-area light barrier. A zero wall cannot host an opening.

### What a space may choose not to draw (2026-08-05)

Four switches in the space's Display section decide how much of the plan is
inked. All of them are **display only** — nothing is deleted, nothing changes
meaning, and each layer stays visible in the editor that owns it, because a
layer you cannot see is a layer you cannot edit.

| Setting | Off (default) | On | Always drawn in |
|---|---|---|---|
| `show_borders` — «Всегда отображать границы комнат» | in View, room borders and zero-thickness wall lines are hidden | both are drawn | room borders: Plan; zero-thickness walls: all editors |
| `show_names` — «Показывать названия» | no room name/card is drawn in View, kiosk or the static card | the HTML room card is drawn | Plan, for positioning only |
| `hide_decor` — «Скрыть декоративный слой» | decor is drawn | lines, shapes, labels and furniture are hidden | the Background editor |
| `hide_openings` — «Скрыть проёмы» | doors, windows and gates are drawn | their symbols are hidden | the Plan editor |

- **Zero-thickness walls follow `show_borders` in View.** Every editor
  deliberately shows their axes regardless of the switch: hiding geometry
  while editing a plan, device placement or its underlay makes those modes
  visually ambiguous. Their solid/dashed choice still affects light while the
  line itself is hidden.
- **`show_names: false` means no permanent fallback label.** View (2D and
  3D), kiosk and `houseplan-space-card` all omit the room name. Plan may
  show the same HTML card temporarily so its saved position remains editable;
  returning to View hides it again. Re-enabling names restores the saved
  layout rather than creating a new one.
- **Their geometry and their presentation are separate.** Every zero wall ends
  on its saved axis node. In View a neighbouring thick body may paint over the
  line end so it visually stops at the masonry face; editors paint the full
  axis over the body for unambiguous editing.
- **`hide_openings` hides the symbol, not the opening.** Light still spills
  through it, the sun still enters at a window, a contact sensor still opens
  it, and the resize tool still anchors to it. Anything else would be a second
  meaning for one setting.
- Both hide switches store **nothing when off** (the key is omitted, as
  `bg_color` is), so a plan written before this reads back byte-for-byte.
  Backend: `show_names`, `hide_decor` and `hide_openings` are strictly `bool`
  and optional.

## Devices — placement and marker configuration

- Icon dragging (ONLY here). At owner-card width ≥1024 px, click selects a device
  in the shared Properties column; double-click / Open device settings opens the
  full edit dialog. Below that width a click opens the **edit dialog directly**
  (binding, name, icon, size/angle, display as icon / icon + activity / value,
  activity color and size, tap override,
  model/link/description/PDFs, room).
- The toolbar always keeps device Undo/Redo beside Close. One released
  drag is one command; cancellation, no movement and a failed write create no
  command. The independent 50-step session stack also uses `Ctrl/Cmd+Z`,
  `Ctrl/Cmd+Shift+Z` and `Ctrl+Y`. Panel icon size/angle changes share this ordered
  history with position/LED and Copy/Delete commands, preserving unrelated
  marker keys. Unrelated marker configuration edits and Plan/Background edits
  do not become device-history steps.
- Copy/Delete (#1073) and their inverse use server-confirmed completion: the
  history cursor moves only after acceptance. The toolbar retains a visible
  operation status and disables conflicting actions until the outcome is
  known; a lost reply is resolved with the same operation identity. Position,
  size/angle, appearance and LED commands keep their existing optimistic
  preview, cursor movement and rollback on refusal. One action never skips a
  refused step to execute the next. Text controls retain native Undo.
- Delete from the device dialog, Properties and Devices catalogue while this
  editor is active shares that ordered history; batch Delete is one paired
  command. Inverse deltas restore the affected marker/tombstone, placement,
  related control edges, room snapshot, LED binding and attachments while
  preserving unrelated current fields and geometry. Restored robots consume
  current telemetry; runtime cleanup paths are never history payloads.
- Structural commands are scoped to one card/user/connection, with at most
  50 retained commands and a bounded lease of 24 hours without activity.
  Identity/ABA, related-data and revision conflicts refuse safely; only an
  unusable step is retired, preserving independent history. Pruning, clearing
  or ending the session releases file pins. Collection checks current refs,
  other pins and unchanged authorized bytes before deleting a released file.
  An unsupported backend retains ordinary Copy/Delete without claiming new
  structural Undo. View/kiosk gain no history writer or editor interaction;
  no persisted config migration or HA registry mutation is introduced.
- + add device/entity/virtual, the bottom-left "Hide" / "Show" action in an
  existing device dialog (the one hiding mechanism, docs/FILTERING.md),
  👁 "Show hidden" (the same browser-local display choice as the full-card
  header eye, available in every mode; active hidden rows behave normally),
  ⬡ icon rules.

- **LED strip** (#780) — the only place a strip is drawn or edited. The tool
  sits next to «Add»; it is a temporary drawing mode inside Devices, not a
  separate editor. Clean clicks add points (pan, pinch, a second finger,
  cancel and the synthetic click after navigation never do), snapping to the
  grid and to physical wall faces / zero-wall axes; a new segment stops at
  the first face of masonry, a partition, a column or a window. `Ctrl/Cmd+Z`
  removes the chain's own point first, `Esc` finishes. A finished strip opens
  the device picker. Switching the space finishes an unfinished chain in the
  space it was drawn in (never in the one shown next) and opens no picker
  there. A clicked strip is selected (session state only) and
  shows vertex handles and the LED branch of the secondary tray. An ordinary
  icon clicked while a strip is selected selects the icon on a wide card (or
  opens its own dialog on a narrow card). The
  device dialog switches the representation («Appearance on the plan»: icon,
  LED strip or 3D model, #1778). A shown lamp model replaces the icon as the
  handle of its device: it is dragged, turned and nudged in Devices. Geometry and representation changes are LED commands of the same
  device history; the stack still never absorbs unrelated marker settings or
  Plan/Background edits. Plan and Background show strips as a passive
  translucent mark only — no tool, handles or targets.

## Background — the decor underlay

- Toolbar tools: Select / optional Plan backdrop / Line / Rectangle / Oval /
  Text / Furniture / Erase, plus contour colour+opacity, physical width,
  optional fill colour+opacity and shared Undo/Redo. Shapes are drag-drawn
  with grid/decor/room snap and a live preview.
- In **Select**, double click always means “edit this object”. Text opens its
  text/HA-variable form; a line, rectangle, oval or furniture symbol opens the
  complete numeric/style form, with Fill where the shape supports it. Every
  selected kind has the common move/resize/rotate controller; lines use end
  handles. The main plan image is transformed only in its own tool and fades to
  half its saved opacity
  below the other Background tools.
- **Live size badge** (owner 2026-08-04): while a LINE is being dragged out, the
  same `.measurelabel` the Plan editor puts on a wall shows «length · angle» —
  `segmentCm` over the space's `cell_cm`, metres or feet per the HA unit system,
  green on a 45° multiple. It rides the MIDDLE of the segment (a wall badge
  follows the cursor because the cursor is the wall's free end; a decor line is
  pulled out by both ends at once), updates on every move and disappears the
  moment the shape is committed. Rectangles show size and area; circles show
  `R`, and non-circular ovals `Rx × Ry`; a draft with no size shows nothing.

## Plan — independent physical objects

- **Walls** draws one continuous crash-safe chain. Newly closed planar faces
  may become rooms; changing tool/editor/floor, `Esc` or the tray's Reset
  finishes an open chain as independent wall objects. A click on another saved
  draft endpoint may join it, while branching from the middle of a saved draft
  is unsupported.
- Finished independent walls remain selectable physical objects. **Column**
  places a square column whose side is the current Thickness value. Neither an
  independent wall nor a column creates a room or HA area by itself. A closed
  independent-wall ring subtracts only its wall body from room floor.
- Door, window, gate and passage may be hosted by one finished independent wall
  segment. Drafts and columns are never opening targets. Missing hosts fail
  dark and expose a rebind action only in Plan.
- **Stairs** places a straight flight or a one-turn spiral as a separate Plan
  object. It uses furniture-like continuous move/resize/rotation and physical
  wall/stair magnet rather than the grid-bound wall contract. Its optional
  one-way target is edited in properties; in View only a clean activation of a
  valid target switches floors. The target floor is never modified.
- **Select** is the only mode in which these objects intercept input. It offers
  rigid grid-bound drag, double-click/tap properties, Delete, and a rotate
  handle for square columns (5° steps; Shift is free). Draft Delete removes the
  whole outline; its properties dialog separately offers segment deletion.
- Physical objects are inert in View/kiosk. `show_borders: false` hides their
  paint in View without changing area or light physics.

## Deprecations decided

1. "Drag anywhere" (v1.9) — reversed by this design.
2. Opening drag / dbl-click properties in view (v1.23.1) — moved into Plan.
3. The markup toggle button — replaced by the Plan tab.
4. Legacy localStorage mode (card without the integration) — candidate for removal
   in the next major; adds branching for a half-working scenario.

## Follow-up features from issue #3 — all shipped

The five follow-ups approved with this design are in the product: state-
reflecting icons and the alarm pulse (`DEVICE-PRESENTATION.md`), `display:
value` (the value face), the light colour in the activity effect (v1.27.0,
narrowed in v1.52.0 to the Glow spot and the activity fallback — the icon tint
was removed by the owner's rule) and rooms without an HA area with manual
placement by room id. The three implementation iterations (mode shell, Plan
tab, Devices tab) are history in the changelog. Not planned: music notes for
players, directional TV effects.


## Kiosk mode (v1.41.0)

`kiosk: true` on the card is the fourth interaction surface: the full View
experience with the header removed and editors hard-blocked (even for
admins). Swipe switches spaces at 1:1 zoom only (zoomed gestures pan;
double tap resets zoom); `cycle: N` auto-advances spaces with a 60 s pause
after any manual plan/dialog operation. With an active carousel (N>0, multiple
spaces, no fixed floor), 60 idle seconds return zoom/pan to Fit all independently
of the next tick. Every carousel arrival starts at Fit all and saves that base
zoom only for its floor in this browser. Local cards/confirmations and active
gestures hold both fit and cycling; closing a local dialog restarts 60 seconds.
Ordinary cards, cycle 0, one-space and fixed-floor kiosks never reset by idleness.
Accepted space changes close old View cards/confirmations without an action;
dispatch re-resolves the captured floor/marker/opening/lock before sending.
A 3 s long-press on empty plan opens the per-screen size
popover (localStorage). Once movement crosses the existing pan/swipe threshold,
that press cannot open the popover, even after returning to its origin; small
stationary jitter below the threshold still permits the hold (#825). Nav
persistence never restores an editor here.
The original hold's release and delayed click stay inert after the size dialog
appears. Fresh click/tap and Enter/Space on its focused button work immediately
after release, without tapping the plan to unlock the dialog (#831).

## Paint editor (#1779)

Paint follows Background in the edit tabs and is also available in the
compact header menu. It opens the current floor in a temporary 3D
presentation with even daylight, a reserved Properties panel, and no
device controls. Selecting a surface opens its material controls.
A dirty draft stays local until Save, and changing the selection,
changing floors or leaving offers Save, Discard and Keep editing.
