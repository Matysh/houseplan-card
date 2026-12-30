# Filtering: hide versus delete

Agreed with the owner 2026-07-29. This document is the source of truth for the
mechanism; the code follows it.

HA registry deactivation is a separate runtime condition. Its full contract is
specified in `archive:legacy/docs/superpowers/specs/2026-08-08-ha-disabled-devices-design.md`.

## Principle

Whether a device is on the plan is an EXPLICIT, per-device fact. The
bottom-left actions have deliberately different meanings: Hide/Show is a
reversible presentation flag, while Delete removes the plan object and every
plan-level contribution. The old on-the-fly filtering algorithm survives only
as the SEEDER of initial hidden flags.

## Data model

- `marker.hidden: true` — hidden from the plan. For an auto device without a
  marker, hiding creates a stub marker (this mechanism predates this spec).
- `marker.hidden: false` (marker present) — explicitly VISIBLE: the seeder
  never touches a device that has any marker, so unhiding must KEEP the stub
  marker. That is the re-seed protection.
- `marker.removed: true` — a minimal binding tombstone. It is not a marker and
  is never built, rendered, shown as a ghost or aggregated. It exists only so
  automatic discovery cannot immediately recreate the deleted device. The
  same binding remains available in Add; saving it again replaces the
  tombstone and starts with a fresh position.
- A `device:D` tombstone also exposes D's active child entities in Add when
  **Show entities** is enabled. Saving one `entity:X` keeps the parent
  tombstone and restores only X: the live exact entity binding overrides the
  tombstone for X, while D and every sibling without its own live marker stay
  deleted. Adding D later is still an explicit exact re-add and may coexist
  with X under the rule below.
- A live `entity:X` marker owns X inside its automatic parent `device:D`. A
  residual auto-device contains only active, HA-visible siblings not owned by
  other entity markers and disappears when that set is empty. A user-hidden
  live marker still owns X; an entity tombstone does not. An explicit
  `device:D` remains complete and may intentionally coexist with explicit
  entity markers.
- No marker — never evaluated by the seeder yet, or a plain physical device.
- `bindingStatus: ha_disabled` is runtime-only. It is derived from Home
  Assistant's device/entity registries and is never written into a marker or
  confused with `marker.hidden`.
- `settings.filter_seeded: true` — this config has been materialised.
- `settings.show_all` — removed (deleted during materialisation). The old
  toggle was shared config state; the new one is browser-local display intent.

## Seeding

"Non-physical" = the old filter rules: excluded integration domains, model
"Group", scene-like models, bridges, myheat children, and individual lamp
devices in an area covered by a light group (when group folding is on).

The two inputs of that rule are visible settings, not hidden knobs (#44):
`settings.group_lights` and `settings.exclude_integrations` are edited in the
Devices catalog's **Discovery filters** section. One resolver,
`effectiveExcludedIntegrations()` (`devices.ts`), feeds discovery, the
materialisation seed and room climate on both cards; the section's preview diffs
the real `seedHiddenBindings()` and `buildDevices()` outputs for current and
draft settings, so no second copy of the filter logic exists. Both fields are
`current` in the field registry (#33).

The seeder runs on the editing client (write permission required) whenever
devices rebuild, and creates `hidden: true` stub markers for non-physical
devices in BOUND areas that have NO marker. It is idempotent: marked devices
are never revisited. It fires on:

1. first load of a config without `filter_seeded` (materialises the current
   behaviour; nothing changes visually, the flags become real and editable);
2. an area newly bound to the plan;
3. a new device appearing in a bound area — non-physical ones are hidden
   silently (no red dot); physical ones keep the red-dot flow.

Entity-marker ownership uses the same residual projection here as in the
renderer. The seeder never turns an automatic parent with an empty or
HA-hidden-only residual into a persistent hidden `device:D` stub.

Until a config is seeded (`filter_seeded` absent), `buildDevices` applies the
LEGACY runtime filter, so a read-only client on an old config sees exactly
the old behaviour until an editing client materialises it.

## Behaviour

| State | Renders | Devices catalog | Room/light/climate data | Add/re-add action |
|---|---:|---:|---:|---:|
| visible marker/device | yes | — | yes | no duplicate |
| `hidden: true`, local eye Off | no | hidden category | LQI/climate yes, visible light no | no duplicate |
| `hidden: true`, local eye On (#919) | ordinary active face | still hidden category | ordinary light/Glow/LED; unchanged LQI/climate | no duplicate |
| HA `disabled_by != null` (device/entity/all children) | no | disabled ghost | no | no |
| registry access limited, binding unverified | no, no false ghost | support status only | no | no |
| `removed: true` | no | no | no | yes |

- Hidden devices ARE built (flagged `hidden`). The full card/panel's eye
  **Show hidden devices** reveals active user-hidden rows as ordinary devices
  in View, Plan, Devices and Background. Saved `hidden` stays true. Status,
  values, activity, permitted actions, light fill/Glow and LED representation
  behave normally; Background/Plan retain their ordinary passive layer rules.
  This never revives removed, HA-disabled, orphaned or unverified bindings.
  `houseplan-space-card` does not inherit the full card's display choice.
- The Device editor exposes one lifecycle catalog built by the pure
  `device-inbox.ts` projection. Exact bindings stay in one user-intent category
  (`on_plan`, `available`, `hidden`, `readd`); HA disabled/orphaned/unverified
  is an independent operational status and never silently moves a row.
  The binding picker and the catalog share the pure `bindingCandidates()`
  eligibility helper; filtering and paging run only after the full candidate
  snapshot, so large registries cannot hide later exact entities.
  `buildDeviceInbox()` combines runtime devices, markers, tombstones, HA binding
  statuses and `new_device_ids` without owning persistence or Lit state.
- **Show hidden on plan** in that catalog mirrors the eye; it is not a second
  choice. The browser remembers the choice per HA user, route and stable card
  placement, default Off for a new/unknown identity. Storage failure keeps
  session-only behavior. No config/layout write, history command or HA service
  is emitted by toggling. The catalog category remains Hidden. In Devices only,
  a disabled ghost is grey and explicitly labelled;
  it cannot be dragged or shown until the binding is activated in HA. Its
  dialog still permits metadata edits, Open in HA and Delete. Opening,
  searching, filtering and Find are read-only.
- Room LQI counts hidden devices (owner's decision).
- #867: room LQI counts one exact physical HA radio per room, not each of its
  device/entity markers. Local signal-line hiding does not remove this vote.
  Hidden saved markers still count; removed/HA-disabled/orphaned/unverified do not.
  A live exact entity restored under a plan-only device tombstone may read its
  own still-existing HA parent's diagnostics, but neither restores its siblings'
  functional roles nor resurrects the removed device marker.
- Saving a newly created, uniquely HA-Area-bound room silently acknowledges
  only the already-present automatic devices first placed by that Save
  (including automatic light groups). The lazy editor's
  `room-device-discovery.ts` freezes that finite set before discovery runs
  and sends its `known_devices` baseline in the same accepted config write
  as the room. Cancel, Undo before sending and refused writes acknowledge
  nothing; a layout-only failure does not undo an accepted config. Existing
  `new_device_ids`, including one for the same ID, are never cleared.
  Later arrivals, even while Save is pending, use ordinary new-device discovery;
  changing an existing room's Area and actual device relocation get no exemption.
  This adds no persisted field or standing Area exemption.
- A direct device/entity marker without an explicit House Plan room follows an
  authoritative HA Area change. A saved drag position is discarded only after
  the target Area resolves to exactly one room; explicit placement, virtual
  markers and automatic composite light groups never enter this lifecycle.
  The move reuses `new_device_ids`, while limited registry access makes no
  placement or metadata decision. Lifecycle cleanup is also independent of
  this display roster: filtered or unmapped devices remain alive when their
  exact binding exists in the full registry, a relevant empty namespace is
  never destructive, and a missing binding needs two distinct non-empty
  authoritative revisions before its Area provenance is removed.
- With the eye Off, hidden devices are NOT content for the CONTENT FRAME (docs/CANVAS.md §4,
  audit DEV-2C947-01). The frame is presentation: an object the plan does not
  draw may not decide what the plan opens on. Hiding a marker that had once
  been dragged into the yard used to leave the visible house a dot in the
  corner of a frame 112x too wide — on the full card and on
  `houseplan-space-card` alike. They keep their place in the auto-grid roster
  (so a visible neighbour does not move when one is hidden) and in every
  aggregation listed here. With the eye On, active revealed rows are ordinary
  frame content (including Fit all/outlier handling). The eye itself preserves
  the current camera and screen icon sizes; the editor frame only grows.
- Light fill and glow do NOT count hidden devices with the eye Off. With it On,
  revealed active lights contribute normally. Room climate is registry-wide and
  unaffected; the reveal adds no second LQI/climate vote.
- Batch Hide/Show (#618) on the catalog's `on_plan` / `hidden` tabs writes the
  same markers as the single-row action (`applyInboxVisibility` is shared: a
  single row is a batch of one) in ONE `houseplan/config/set`. Show keeps the
  marker with `hidden: false`, including an automatic `h…` stub, so the seeder
  does not re-hide it. #930 extends selection to all deletable On-plan/Hidden
  rows, virtual markers included; inactive HA rows still refuse Hide/Show for
  the entire mixed set. Select all and every batch use the complete filtered
  space/search/new result, before paging. Filter changes clear selection.
  Virtual identity is the marker ID, never the shared `virtual` binding.
- #930 batch Delete confirms the exact named targets once and writes one config
  candidate, through the same deletion owner as single Delete. It retains the
  original tab/filter after success. Space resolution uses actual placed
  membership; available/re-add candidates require a unique Area→space mapping,
  with ambiguity kept in No space. Virtual rows have no HA lifecycle candidates.
- Hide/Show is also available from the lifecycle catalog; the bottom-left
  "Hide" / "Show" action remains in the dialog of every
  existing device kind, virtual included; changing it is applied by "Save".
- "Delete" appears beside Hide/Show for every existing marker. It asks for
  confirmation and commits immediately. HA device/entity markers leave only
  the tombstone above; virtual markers are removed outright.
- Deleting a generated light-group binding also removes that group from the
  plan's light-source set. On a legacy unseeded config its formerly folded
  member lamps may consequently appear as ordinary devices. This is deliberate
  delete semantics, not restoration of a hidden group.
- Deletion removes the marker layout, pending activity state, attachments and
  saved vacuum trails. A late drag from a stale browser tab is ignored by the
  server while the tombstone exists.
- A deleted **device binding** is excluded from room LQI, light-source
  resolution, room light statistics/fill/Glow, registry-wide climate averages
  and explicit room sources, except for an exact child entity restored as a
  live marker as described above. That exception is exact: it restores X's
  normal marker-level state and aggregates, never the parent or its siblings.
  An **entity binding** tombstone suppresses that standalone plan object; it
  does not remove the same entity from the data of a still-live parent HA
  device. Tombstones are binding-scoped, not mutations of the HA registry.
- Exact `opening.contact` and `opening.lock` references are independent of a
  standalone plan marker: deleting that marker does not remove the entity from
  the opening picker and does not stop the saved opening from following its HA
  state. The tombstone still suppresses every marker-level contribution and is
  not removed or rewritten by choosing the entity in an opening.
- References in live text and another marker's persisted `controls` are
  retained but become inactive (`—` or no control action respectively).
  Adding the binding again restores those references without reconstructing
  configuration or performing an unrelated Save first.
- The same inactive rule applies while a saved binding is HA-disabled. The
  marker, room metrics, Glow/light fill, registry-wide climate, live text,
  openings, controls, vacuum puck and trails all ignore it. Reactivation of the
  same registry ID restores the existing metadata and layout; a prior explicit
  `hidden: true` remains hidden.
- Full entity/device registries are fetched and subscribed once per HA
  connection and shared by every full/static House Plan card on the page.
  The authority is also scoped to the current HA user. A two-second grace
  retains subscription coverage across DOM moves; gap events mark the cache
  dirty without background reads. A longer absence, missing event coverage or
  a real reconnect requires a fresh load. Superseded replies/subscription ACKs
  cannot replace the current snapshot or release its subscriptions (#1386).
  Non-admin clients which cannot read them use positive current registry/state
  evidence only. Unknown absence is `unverified`, never guessed to be disabled
  or deleted. The last authoritative disabled result is cached separately from
  config to prevent a stale warm-boot flash.
- Duplicate names are still numbered, light groups still fold — those are
  aggregation, not hiding.

## What a marker shows

Room CO₂ (#920) follows the active-registry and placement policy of room
temperature/humidity: hidden or unplaced sources count, deleted, disabled,
orphaned or unverified sources do not. One physical device votes once per room,
even with both device and entity markers. An explicit source overrides
automatic discovery filters, never lifecycle/read access; unavailability
yields no reading, not a fallback to the average.

Presentation — which entity the plate, icon morph and activity follow, and the
owner's rules for covers and media players — is not filtering. Its source of
truth is `DEVICE-PRESENTATION.md`, section «Source precedence: what a marker
shows»; this document only decides whether the device is on the plan at all.
