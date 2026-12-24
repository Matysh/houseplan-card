# Product scope — what House Plan is and is not

*First fixed with the owner on 2026-07-22, rewritten for the 3.0 direction in
[#1977](https://github.com/Matysh/houseplan-card/issues/1977). This document is a
guard rail: features are built, improved and accepted **only** if they serve a
job listed here. When a new idea appears, first find its row in this file; if
there is none, it belongs to HA core, to another card, or nowhere. The order of
work lives only in [GitHub Issues](https://github.com/Matysh/houseplan-card/issues)
and their labels; the 3.0 architecture is coordinated in
[#1783](https://github.com/Matysh/houseplan-card/issues/1783). Companion
documents: [UX-MODES](UX-MODES.md) (interaction model) and
[TOUCH-SUPPORT](TOUCH-SUPPORT.md) (input contract).*

## Mission

**See the whole home, understand where and what is happening, and control devices
in familiar surroundings.**

A plan with ordinary icons, set up in one evening, stays a complete product.
Furniture, finishes, 3D and the whole-house view make the home more recognisable;
none of them is a precondition for using it. Setup is done in the interface:
no YAML, no Inkscape, no external editor.

## Who it is for

| Persona | What they need | Surface |
|---|---|---|
| **Home admin** (primary) | HA enthusiast with a house or a flat, 20–200 devices; draws and maintains the plan | Desktop browser: all editors live here |
| **Household members** | Look at the plan daily and act on the obvious; never edit | Wall tablet (kiosk), phone |
| **Guests** | A glance at the home, view only | Wall tablet |
| **Planner without Home Assistant** | Draws a flat or house for a renovation or a layout, may later move it into HA | Desktop browser: standalone editor on the site |

A designer who prepares the interface, prototypes and the furniture catalog is
part of the team, not a user: tools for that work serve the personas above.

Design consequence: **View mode is the product** for household members and
guests. Editors are writer-only tools and never leak interactions into View
(UX-MODES: lock guard, inert openings, no drag in View). By default only
administrators are writers; an installation may let ordinary household users
edit, but Home Assistant's `system-read-only` group never becomes a writer.
Authenticated View deliberately shares the complete spatial plan and
represented-device configuration with household members rather than pretending
to be an entity-by-entity privacy boundary.

## User jobs

| # | Job (user's words) | Status |
|---|---|---|
| J1 | "Show the whole home and what's happening right now": device states, room fills, values, several floors, one view of the whole house | **Closed** for a floor; whole house in 3.0 |
| J2 | "Something is wrong — show me *where*": leak, smoke, gas, open doors and windows, unlocked locks, silently added devices | **Closed** |
| J3 | "Let me act on the obvious right from the plan": tap to toggle for safe domains, info cards, guarded lock action | **Closed** |
| J4 | "From zero to a working plan in one evening": draw, trace a picture, import from another program, ask an AI agent, start from an example | **Closed**; the first screen does not name every way yet |
| J5 | "Room climate at a glance" | **Closed** |
| J6 | "Keep the plan true as the home evolves": editors, new-device flag, multi-client sync, updates without losing the plan | **Closed**; constant upkeep |
| J7 | "Is my Zigbee mesh healthy *here*?" | **Closed** (spatial diagnostics; no persistent full-mesh graph) |
| J8 | "Show my home the way it really looks": materials, finishes, furniture, fixtures and their light | **In progress**, 2.3.0–3.0.0 |
| J9 | "Give me an editable plan without Home Assistant": standalone editor, import from other programs, AI draft, transfer into HA | **Partial**: the editor and converters ship; the personal cabinet lives in its own repository |

## Improvement stays inside these

- **Touch in the editors**: desktop first, best effort on touch
  ([TOUCH-SUPPORT](TOUCH-SUPPORT.md)).
- **Value display**: a single current value per device; units and precision
  follow HA formatting.
- **Accessibility**: reduced motion, labelled and focusable controls, documented
  keyboard actions. Coverage of the graphical editors remains partial.
- **Guides**: [English](USER-GUIDE.md) and [Russian](USER-GUIDE.ru.md) describe
  the same product snapshot (#1427).

Known gaps, built only on the owner's request: people in rooms beyond radar
presence (J1), one badge for "all locked / N open" (J2), threshold colours of
room metrics (J5).

## The lock invariant, stated precisely (review CR-1)

No lock or alarm panel is ever actuated **by a tap on the plan**: icons, lock
badges, `marker.controls[]` and the device card all refuse
(`resolveToggleIntent` secure targets, `isControllable`, `_cardToggle`). The
universal Toggle state option may be selected and saved, but its hint explicitly
reports a secure no-op and the click path makes no service call. There is exactly
**one** sanctioned actuation surface: the labeled Unlock/Lock button inside an
opened door card, which additionally confirms before unlocking. That is a
product decision (2026-07-22), not an oversight — but it means the invariant is
"never by accident", not "never at all". Any new actuation path must either
refuse locks or be added to this paragraph.

## Standing rule: never delete a user's file on an inference

Fixed with the owner on 2026-07-28, after automatic collection removed two
detached floor plans. The component may delete a file only when the user's
action says so — replacing a plan, removing an attachment, deleting a device.
"Nothing points at this any more" is not such an action: detaching a plan is one
click and reversible, and the editor tells the user the file stays.

The asymmetry is the whole argument. Wasted disk is visible, cheap and
reversible; a deleted file is none of those. Where the evidence is weak, keep
the file — and if a future version wants to reclaim that space, it asks.

## What we do not build

| We do not build | Boundary | Where to go instead |
|---|---|---|
| A second, separately edited 3D copy of the building | 2D and 3D show one geometry. Finishes may be chosen in 3D; walls, rooms and openings are edited in 2D | — |
| Photorealistic rendering as a goal | Physical materials, textures and light serve recognition and must keep the plan responsive | Render tools |
| CAD, construction drawings, structural or engineering calculation | A roof, stairs and finishes have only the settings needed to recognise the home | Specialised applications |
| Free flight, walking through the house, a camera below the floor | Presets, orbit, pan and physical zoom above the floor | — |
| 3D for devices without hardware graphics | They get the 2D plan, which stays complete | 2D View |
| Editor parity on phones | Best effort; it must not complicate the desktop editors | Desktop browser |
| Bulk editing and marquee selection | Copying a device and groups of identical lights cover the need | — |
| Settings in YAML or files | Every setting has an interface | — |
| History replay, graphs, statistics | We show now, not then | Recorder, history cards |
| Automations, scenes, scripts, notifications | — | HA core |
| Device and entity administration | We read the registry, we never manage it | HA registry |
| Camera streams, media controls | Our more-info opens HA's | Their own cards |
| Energy monitoring | — | HA Energy |
| A general dashboard builder | — | Dashboard cards |

### Approved exceptions

Each exception is as narrow as its row. Widening one is a new owner decision.

| Exception | Task | Boundary |
|---|---|---|
| House Plan's own radar presence and estimated-count entities | [#485](https://github.com/Matysh/houseplan-card/issues/485) | Created and removed only after an HA admin confirms. No automations; source entities are never renamed, reassigned or disabled |
| Radar observation and heatmap | [#485](https://github.com/Matysh/houseplan-card/issues/485) | Started by hand by an editor, 24 hours at most, raw points expire after 24 hours; the separate heatmap keeps coarse cells for seven days at most. No renewal, cloud upload or identity tracking. View stays current-only |
| Preview of one past cleaning path | [#999](https://github.com/Matysh/houseplan-card/issues/999) | A writer, on the current screen, from the provider's own records. No archive, retention change or robot commands |
| Print-ready PDF of a space | [#53](https://github.com/Matysh/houseplan-card/issues/53) | Read-only, current space, existing geometry. No drawing tools or all-spaces document |
| SVG of the displayed View | [#1036](https://github.com/Matysh/houseplan-card/issues/1036) | Static, active space, current appearance. Nothing is written to HA |
| Summary overlay | [#437](https://github.com/Matysh/houseplan-card/issues/437) | Read-only groups of current states and three built-in values. No arbitrary cards, formulas, history or actions |
| 3D view and its camera | [#1514](https://github.com/Matysh/houseplan-card/issues/1514), [#1650](https://github.com/Matysh/houseplan-card/issues/1650) | Renders the canonical plan with its states, actions and lights |

### Kept, not grown

- **Device links and PDF manuals**: useful in real installs, frozen.
- **Virtual devices**: placeholders for hardware that is not installed yet, plus
  the catalog operations of [#930](https://github.com/Matysh/houseplan-card/issues/930); otherwise frozen.

## The component in one breath (README/HACS copy)

> **House Plan** is a Home Assistant integration that turns your home into a live
> plan in 2D and 3D. Draw it in the browser, trace a picture, import it from
> another program or ask an AI agent for a draft — your devices appear in place
> with live states. See what is on, what is open, what is too cold, what is
> leaking. Tap to act safely: locks never toggle by accident. Furnish the rooms
> from a catalog to make them look like yours. No YAML.

**Where users are:** Telegram chat https://t.me/ha_houseplan — the primary source
of field feedback.
