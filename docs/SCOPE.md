# Product scope — what House Plan is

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
| J4 | "From zero to a working plan in one evening": draw, trace a picture, import from another program, ask an AI agent, start from an example | **Closed**; all supported paths are offered on the first screen (#1980) |
| J5 | "Room climate at a glance" | **Closed** |
| J6 | "Keep the plan true as the home evolves": editors, new-device flag, multi-client sync, updates without losing the plan | **Closed**; constant upkeep |
| J7 | "Is my Zigbee mesh healthy *here*?" | **Closed** (spatial diagnostics; no persistent full-mesh graph) |
| J8 | "Show my home the way it really looks": materials, finishes, furniture, fixtures and their light | **In progress**, 2.3.0–3.0.0 |
| J9 | "Give me an editable plan without Home Assistant": standalone editor, import from other programs, AI draft, transfer into HA | **Partial**: the editor and converters ship; the personal cabinet lives in its own repository |
| J10 | "How much material does the renovation need?": quantities counted from the plan, for example tiles for a room | **Planned** |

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

## The component in one breath (README/HACS copy)

> **House Plan** is a Home Assistant integration that turns your home into a live
> plan in 2D and 3D. Draw it in the browser, trace a picture, import it from
> another program or ask an AI agent for a draft — your devices appear in place
> with live states. See what is on, what is open, what is too cold, what is
> leaking. Tap to act safely: locks never toggle by accident. Furnish the rooms
> from a catalog to make them look like yours. No YAML.

**Where users are:** Telegram chat https://t.me/ha_houseplan — the primary source
of field feedback.
