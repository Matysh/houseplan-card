# User changelog for stable releases

Agent-authored changes since the previous stable release, newest first.
Release rules: [PROCESS.md](../PROCESS.md).
Technical history and betas: [CHANGELOG.md](CHANGELOG.md).

The 1.80.1 entry below is the owner's approved style example, translated into
English. It does not rewrite the published release.

Starting with 2.2.1, the final link opens a GitHub search for closed issues in
the release milestone, selected by name, that have the `user-affected` label.
Entries through 2.2.0 link to the milestone page by number with closed issues
(`…/milestone/N?closed=1`).

<!-- release: v2.2.1 -->
<!-- base: v2.2.0 -->
## Houseplan 2.2.1 release

🌍 **Three new languages.** House Plan now speaks Dutch, Spanish and Turkish. The card follows the language of your Home Assistant profile.

The rest of this release is polish: we fixed small bugs and rough edges of the previous version.

**Before you update.** You need Home Assistant 2026.6 or newer. If you have not installed 2.2.0 yet, update to it first and open your plan: it moves the plan to the new format. [How to update and go back](https://github.com/Matysh/houseplan-card/blob/v2.2.1/docs/USER-GUIDE.md#updating-house-plan-and-going-back)

[Full list of changes](https://github.com/Matysh/houseplan-card/issues?q=is:issue+is:closed+milestone:2.2.1+label:user-affected)

<!-- release: v2.2.0 -->
<!-- base: v2.1.3 -->
## Houseplan 2.2.0 release

🏠 **See inside your rooms.** Turn on foreground wall lowering in the 3D settings. When the camera stops, walls lower to reveal the room. Choose exterior walls only, or include interior walls that block the view.

🪜 **Make stairs match your home.** Shorten the floor opening above a straight descending staircase without changing the length or slope of the flight. The lower steps continue beneath the floor.

💡 **Run LED strips along railings or sloped ceilings.** Set a different height at each point. The strip, its light, and its shadows follow the slope in 3D.

🛋️ **59 new catalog models.** Find track lights, a modular sofa, kitchen appliances, bathroom vanities, and robot vacuums with docking stations. See them in color on the flat plan and in full 3D.

🛠️ **Edit your plan more easily.** Preview furniture changes before saving, pick the right object when several overlap, and access common actions as soon as you select something on your phone.

We also reworked how plans handle geometry to reduce mismatches in dimensions and snapping when editing, viewing, or importing. **Existing plans keep their real-world dimensions.** If you’re starting from a drawing, enter one known distance to set its scale, then adjust the snapping step independently.

[Full list of changes](https://github.com/Matysh/houseplan-card/milestone/24?closed=1)

<!-- release: v2.1.3 -->
<!-- base: v2.1.2 -->
## Houseplan 2.1.3 release

🪜 **Stairs can lead downstairs.** In 3D, descending steps disappear into an opening in the floor. For spiral stairs from the catalog, choose whether they go up or down independently of which way they turn. [#1787](https://github.com/Matysh/houseplan-card/issues/1787)

💡 **Lighting responds to height.** Raise a lamp or LED strip and its light fades on the floor. In 3D, Glow radius now controls light output. In 2D and Static views it still sets the size of the light pool. [#1808](https://github.com/Matysh/houseplan-card/issues/1808), [#1814](https://github.com/Matysh/houseplan-card/issues/1814)

🪵 **More detail in 3D.** Wood grain on floors and matte plaster on walls keep your existing plan colors. Catalog furniture and uploaded GLB models now show relief, gloss, and metallic finishes. [#1792](https://github.com/Matysh/houseplan-card/issues/1792), [#1786](https://github.com/Matysh/houseplan-card/issues/1786)

You can manually align maps from the built-in Roborock integration in vacuum settings. Position and route depend on the data your robot provides. [#1809](https://github.com/Matysh/houseplan-card/issues/1809)

Lit plans pan and rotate faster, and pinch zoom follows your fingers more closely. When a tab is restored during a Home Assistant reconnect, the plan waits for models to load. [#1816](https://github.com/Matysh/houseplan-card/issues/1816), [#1775](https://github.com/Matysh/houseplan-card/issues/1775), [#1791](https://github.com/Matysh/houseplan-card/issues/1791)

[Full changelog](https://github.com/Matysh/houseplan-card/milestone/25?closed=1)

<!-- release: v2.1.2 -->
<!-- base: v2.1.1 -->
## Houseplan 2.1.2 release

🖼️ **Backgrounds for day and night.** Give each floor a single image or choose different ones for day, sunset, night, and dawn. Animated images up to 10 MiB are supported, and uploads can be reused from the gallery. [#1745](https://github.com/Matysh/houseplan-card/issues/1745), [#1766](https://github.com/Matysh/houseplan-card/issues/1766)

🛋️ **Furniture lands where it belongs.** Place or move furniture and imported 3D models onto a tabletop or another suitable surface. You can still set the height manually. The catalog adds a monitor and keyboard without a tower, and a staircase with a top landing. [#1769](https://github.com/Matysh/houseplan-card/issues/1769)

📦 **Install the furniture catalog offline.** About shows the installed and recommended versions. Check for an update manually or upload the catalog ZIP when Home Assistant has no internet connection. [#1768](https://github.com/Matysh/houseplan-card/issues/1768), [#1770](https://github.com/Matysh/houseplan-card/issues/1770)

Fixed flicker near the floor in 3D. You can now select furniture by clicking inside its outline in the background editor. The plan editor opens after a floor switch without waiting for wall nodes to be prepared. [#1750](https://github.com/Matysh/houseplan-card/issues/1750), [#1752](https://github.com/Matysh/houseplan-card/issues/1752), [#1756](https://github.com/Matysh/houseplan-card/issues/1756)

[Full changelog](https://github.com/Matysh/houseplan-card/milestone/23?closed=1)

<!-- release: v2.1.1 -->
<!-- base: v2.1.0 -->
## Houseplan 2.1.1 release

🛋️ **New furniture, decor, and handrails.** The catalog has 92 entries with top views and 3D models. Choose colors or finishes for individual parts and pick which side gets the handrail. Two showroom floors are available to import. [#1714](https://github.com/Matysh/houseplan-card/issues/1714), [#1716](https://github.com/Matysh/houseplan-card/issues/1716)

✏️ **Draft floor plans with an AI agent.** An agent connected through MCP can draw an editable floor from a sketch or suggest changes to an existing plan. Review the result in House Plan and confirm the import or apply the changes. [#1708](https://github.com/Matysh/houseplan-card/issues/1708), [#1710](https://github.com/Matysh/houseplan-card/issues/1710), [#1713](https://github.com/Matysh/houseplan-card/issues/1713)

Catalog furniture is ready for the first 3D frame and reuses browser-cached model files on later visits. Each space can set the height of room names and readings above the floor. [#1720](https://github.com/Matysh/houseplan-card/issues/1720), [#1722](https://github.com/Matysh/houseplan-card/issues/1722), [#1723](https://github.com/Matysh/houseplan-card/issues/1723), [#1729](https://github.com/Matysh/houseplan-card/issues/1729)

In 3D, light reaches the top of a low partition and continues into the next room. Wall cuts above doors stay uniform, and furniture shadows retain gaps in the model. The 3D plan recovers when you return to its browser tab. [#1731](https://github.com/Matysh/houseplan-card/issues/1731), [#1732](https://github.com/Matysh/houseplan-card/issues/1732), [#1719](https://github.com/Matysh/houseplan-card/issues/1719), [#1721](https://github.com/Matysh/houseplan-card/issues/1721)

[Full changelog](https://github.com/Matysh/houseplan-card/milestone/22?closed=1)

<!-- release: v2.1.0 -->
<!-- base: v2.0.1 -->
## Houseplan 2.1.0 release

🧭 **Free camera in 3D.** Orbit the plan at any angle, zoom into rooms, and return smoothly to preset views. Camera movement, live readings, and light switches use fewer resources. [#1650](https://github.com/Matysh/houseplan-card/issues/1650), [#1686](https://github.com/Matysh/houseplan-card/issues/1686)

🛋️ **3D furniture catalog.** Built-in furniture has 3D models and new top views in 2D. Install the catalog to see the new artwork on furniture you have already placed at its existing sizes. [#1689](https://github.com/Matysh/houseplan-card/issues/1689)

🚪 **More control over walls and openings.** Combine windows and doors in a single opening, set individual wall and partition heights, and add gates that open upwards. A stepped cut under straight stairs can free up space under the flight. [#1669](https://github.com/Matysh/houseplan-card/issues/1669), [#1661](https://github.com/Matysh/houseplan-card/issues/1661), [#1662](https://github.com/Matysh/houseplan-card/issues/1662), [#1653](https://github.com/Matysh/houseplan-card/issues/1653)

📋 **Copy a floor with its device layout.** When copying a space, you can carry over device placements as static icons. Their positions, names, and icons are preserved. [#1680](https://github.com/Matysh/houseplan-card/issues/1680)

Zigbee links appear as 3D arrows for the device under the pointer. Imported GLB models retry loading after a temporary failure, and the editor explains why an upload was refused. [#1704](https://github.com/Matysh/houseplan-card/issues/1704), [#1691](https://github.com/Matysh/houseplan-card/issues/1691), [#1695](https://github.com/Matysh/houseplan-card/issues/1695)

[Full changelog](https://github.com/Matysh/houseplan-card/milestone/21?closed=1)

<!-- release: v2.0.1 -->
<!-- base: v2.0.0 -->
## Houseplan 2.0.1 release

📐 **3D controls on the toolbar.** The 3D button switches smoothly between plan views. Set the wall cut height and default window, sill, and door heights for each space. [#1649](https://github.com/Matysh/houseplan-card/issues/1649), [#1629](https://github.com/Matysh/houseplan-card/issues/1629)

🪟 **Skylights and openings.** Place skylights in the Plan editor and see them in both 2D and 3D. Edit or rotate openings from their context menu. [#934](https://github.com/Matysh/houseplan-card/issues/934), [#1635](https://github.com/Matysh/houseplan-card/issues/1635)

🛋️ **Import your own 3D models.** Upload GLB models in the Decor editor and place them at the desired height. You can also set the height of stairs. [#1627](https://github.com/Matysh/houseplan-card/issues/1627), [#1644](https://github.com/Matysh/houseplan-card/issues/1644)

☀️ **Lighting and shadows in 3D.** Walls, furniture, and other objects cast shadows from sunlight and point lights. Shadows have softer edges, and lighting around openings accounts for lintels. [#1631](https://github.com/Matysh/houseplan-card/issues/1631), [#1649](https://github.com/Matysh/houseplan-card/issues/1649)

The 3D plan keeps its last complete frame while Home Assistant reconnects. A discarded browser tab restores the scene as a whole. [#1642](https://github.com/Matysh/houseplan-card/issues/1642)

[Full list of changes](https://github.com/Matysh/houseplan-card/milestone/20?closed=1)

<!-- release: v2.0.0 -->
<!-- base: v1.86.1 -->
## Houseplan 2.0.0 release

🏠 **A true 3D floor plan.** The new WebGL view shows the depth of walls, openings, furniture, and devices from eight angles. Lights and LED strips illuminate both floors and walls. Uploaded decor images stay sharp when zooming in. Browsers without WebGL 2 open the flat plan; the editors and flat SVG export are still available. [#1514](https://github.com/Matysh/houseplan-card/issues/1514), [#1567](https://github.com/Matysh/houseplan-card/issues/1567), [#1618](https://github.com/Matysh/houseplan-card/issues/1618)

📐 **Height for devices and LED strips.** Set their height above the floor to place low devices at floor level and wall-mounted devices where they belong. The height also affects how LED strips light the room. The flat view is unchanged. [#1608](https://github.com/Matysh/houseplan-card/issues/1608), [#1617](https://github.com/Matysh/houseplan-card/issues/1617)

🚨 **Signals from Home Assistant automations.** Automations can show or clear Attention and Alarm signals for a device or entity on the plan. Active signals are restored after reconnecting or restarting Home Assistant. [#1001](https://github.com/Matysh/houseplan-card/issues/1001)

⚡ **Open the editor sooner.** The first editor entry and repeated floor switches after editing are faster. On Home Assistant Companion, a successful marker action gives light haptic feedback. [#1595](https://github.com/Matysh/houseplan-card/issues/1595), [#1607](https://github.com/Matysh/houseplan-card/issues/1607)

[Full list of changes](https://github.com/Matysh/houseplan-card/milestone/18?closed=1)

<!-- release: v1.86.1 -->
<!-- base: v1.86.0 -->
## Houseplan 1.86.1 release

🏠 **Eight 2.5D angles and transparent walls.** Four straight-on views with subtle perspective join the diagonal views. Enable transparent walls per space and set the opacity of the sides and top cut separately. Interior corners remain readable through walls, and their lines stay behind any doors or furniture that hide them. [#1526](https://github.com/Matysh/houseplan-card/issues/1526), [#1518](https://github.com/Matysh/houseplan-card/issues/1518), [#1560](https://github.com/Matysh/houseplan-card/issues/1560)

⚡ **See your plan sooner.** Once you’ve viewed a floor with the same Home Assistant account, a prepared preview with furniture can appear even on the first visit in a new browser. Devices and lighting appear when the live plan is ready. [#1520](https://github.com/Matysh/houseplan-card/issues/1520), [#1522](https://github.com/Matysh/houseplan-card/issues/1522)

🖥️ **A different view for each screen.** Configure plan orientation independently for full-size dashboard cards and external displays. Resizing device icons preserves their wall and group attachments when there’s room. [#1516](https://github.com/Matysh/houseplan-card/issues/1516), [#1517](https://github.com/Matysh/houseplan-card/issues/1517)

Also fixed visible seams along 2.5D wall bases and an Optimize Plans preview error just after saving a new plan. [#1555](https://github.com/Matysh/houseplan-card/issues/1555), [#1549](https://github.com/Matysh/houseplan-card/issues/1549)

[Full list of changes](https://github.com/Matysh/houseplan-card/milestone/19?closed=1)

<!-- release: v1.86.0 -->
<!-- base: v1.85.2 -->
## Houseplan 1.86.0 release

🏠 **A redesigned 2.5D view.** A new viewing angle makes layout, furniture and openings easier to see. Soft shading and fine edges distinguish walls from floors even in similar colours. Wall colour blends into a white base without making the walls see-through. Panning and zooming no longer need to redraw the plan at each step. [#1451](https://github.com/Matysh/houseplan-card/issues/1451), [#1478](https://github.com/Matysh/houseplan-card/issues/1478), [#1495](https://github.com/Matysh/houseplan-card/issues/1495)

⚡ **Faster floor loading.** Houseplan saves prepared geometry so it can show a reopened floor without rebuilding it from scratch. Device and opening states update separately. [#1454](https://github.com/Matysh/houseplan-card/issues/1454)

📦 **Move a whole house layout in one ZIP.** Export and add all floors, including stairs and images, without carrying over devices, Home Assistant bindings or global settings. Full backups are still available separately. [#1464](https://github.com/Matysh/houseplan-card/issues/1464)

🚪 **Position swing doors within the wall.** By default, the door sits on the side it opens toward. You can also place it on the other side or in the centre. [#1475](https://github.com/Matysh/houseplan-card/issues/1475)

In the plan editor, right-click a room to open its settings or edit its boundaries. You can also delete a room from its settings. [#1453](https://github.com/Matysh/houseplan-card/issues/1453)

[Full list of changes](https://github.com/Matysh/houseplan-card/milestone/16?closed=1)

<!-- release: v1.85.2 -->
<!-- base: v1.85.1 -->
## Houseplan 1.85.2 release

This release expands openings, unifies plan dimensions and makes everyday editing more reliable.

🚪 **More capable openings.** Windows support one to four independent leaves, top opening, separate sensors and shades. Each shade blocks its leaf's share of light. Doors and gates support sliding mechanisms and manual positions without a sensor. [#1024](https://github.com/Matysh/houseplan-card/issues/1024)

📏 **Shared drafting dimensions.** Two-sided dimensions while drawing walls, moving nodes, resizing rooms and selecting walls. The same mechanism covers opening offsets, background lines and equal device gaps. Dimensions follow the plan and stay clear of fixed tool controls. [#1381](https://github.com/Matysh/houseplan-card/issues/1381), [#1397](https://github.com/Matysh/houseplan-card/issues/1397), [#1398](https://github.com/Matysh/houseplan-card/issues/1398)

↔️ **Resize across junctions.** Move a wall through existing nodes in one gesture, without an intermediate save. Preserve materials, opening hosts and one Undo operation. Preview contour artifacts and redundant straight-segment nodes are removed. [#1383](https://github.com/Matysh/houseplan-card/issues/1383), [#1384](https://github.com/Matysh/houseplan-card/issues/1384)

⚙️ **Clear optimization outcomes.** Waiting states paint promptly and the report remains available after saving. Skipped repairs, rejection and unconfirmed saving are explained separately. [#1170](https://github.com/Matysh/houseplan-card/issues/1170)

⚡ **Loading and returning to the plan.** Registry reads are coalesced and temporary card moves reuse the floor model. Browsers supporting gzip receive precompressed frontend files. [#1386](https://github.com/Matysh/houseplan-card/issues/1386), [#1387](https://github.com/Matysh/houseplan-card/issues/1387)

💬 **Stable device tooltips.** A short hover delay and smooth appearance/disappearance. Tooltips stay anchored through pointer movement inside the icon and live HA updates. Metric labels, values and units wrap together. After the card reconnects, tooltips wait for fresh mouse movement. [#1409](https://github.com/Matysh/houseplan-card/issues/1409), [#1411](https://github.com/Matysh/houseplan-card/issues/1411), [#1413](https://github.com/Matysh/houseplan-card/issues/1413)

🎨 **Display fixes.** Equivalent plans with 1 cm and 5 cm grids render imported SVG backdrops and handles consistently. Icon state source uses the correct picker cursor. [#1400](https://github.com/Matysh/houseplan-card/issues/1400), [#1410](https://github.com/Matysh/houseplan-card/issues/1410)

✏️ **Lines keep their previewed direction.** When drawing with Shift in the Background editor, browser coordinate rounding no longer changes the preview when clicking. The next segment starts at the same accepted point. [#1418](https://github.com/Matysh/houseplan-card/issues/1418)

Save a plan backup before updating. Restart Home Assistant and reload Houseplan pages after updating.

All changes: [1.85.2](https://github.com/Matysh/houseplan-card/milestone/17?closed=1)

<!-- release: v1.85.1 -->
<!-- base: v1.85.0 -->
## Houseplan 1.85.1 release

This update improves the phone interface and everyday editing workflows.

📱 **A header that fits the available space.** Controls keep two ordinary rows and collapse into a full-width actions menu when a third would be needed. Space selection remains available where needed, and a separate button controls the Home Assistant sidebar. Close/Undo/Redo form a column in narrow editors. [#1347](https://github.com/Matysh/houseplan-card/issues/1347), [#1371](https://github.com/Matysh/houseplan-card/issues/1371)

🎨 **Reliable device icon selection.** The local MDI picker provides search and icon previews without relying on HA's picker component. Clear immediately restores the automatic icon for the current binding; the field and preview agree after saving. Dropdown controls no longer receive the browser's extra tap highlight. [#1375](https://github.com/Matysh/houseplan-card/issues/1375), [#1376](https://github.com/Matysh/houseplan-card/issues/1376)

🚪 **Glass doors can transmit light.** A new option for closed doors affects artificial light and exterior solar apertures. Interior doors do not extend sunlight between rooms. Glow and LED strips fade out smoothly without cutting the animation short. [#1377](https://github.com/Matysh/houseplan-card/issues/1377), [#1348](https://github.com/Matysh/houseplan-card/issues/1348)

⚙️ **Easier settings and mode changes.** Device settings sections remain reachable while scrolling, and clicking a switch label toggles the switch. Dropdowns and Help stay open after delayed scrolling. View/editor transitions are faster and more reliable. [#1354](https://github.com/Matysh/houseplan-card/issues/1354), [#1350](https://github.com/Matysh/houseplan-card/issues/1350), [#1356](https://github.com/Matysh/houseplan-card/issues/1356), [#1360](https://github.com/Matysh/houseplan-card/issues/1360), [#1344](https://github.com/Matysh/houseplan-card/issues/1344), [#1358](https://github.com/Matysh/houseplan-card/issues/1358)

🏠 **Plan interactions repaired.** Closed rooms are recognized with dangling interior walls, LED strip actions work after returning from an editor, and room settings buttons remain available during resize preview. Dragging works immediately after a double-click fit. [#1346](https://github.com/Matysh/houseplan-card/issues/1346), [#1361](https://github.com/Matysh/houseplan-card/issues/1361), [#1359](https://github.com/Matysh/houseplan-card/issues/1359), [#1371](https://github.com/Matysh/houseplan-card/issues/1371)

After updating, restart Home Assistant and reload open Houseplan pages.

All changes: [1.85.1](https://github.com/Matysh/houseplan-card/milestone/15?closed=1)

<!-- release: v1.85.0 -->
<!-- base: v1.84.0 -->
## Houseplan 1.85.0 release

This release improves plan editing and makes Zigbee LQI updates more resilient.

🧲 **Attach a wall endpoint to another wall.** Drag a dangling endpoint onto the interior of a wall or partition. Highlighting shows the attachment point, the wall splits precisely there, and Undo/Redo supports the operation. [#1330](https://github.com/Matysh/houseplan-card/issues/1330)

🪜 **See where a staircase will go.** Straight and Spiral stairs preview under the pointer before placement. Cancellation, node menus and toolbar updates work during preview. [#1253](https://github.com/Matysh/houseplan-card/issues/1253), [#1338](https://github.com/Matysh/houseplan-card/issues/1338)

↗️ **Rotate in 45° increments.** Hold Shift while rotating shapes, text, furniture, images or the plan backdrop. Pressing and releasing Shift immediately updates the preview. [#1255](https://github.com/Matysh/houseplan-card/issues/1255)

🏠 **Clearer first steps and room setup.** Empty spaces offer a shortcut to the plan editor without a misleading off-screen-plan arrow. The Home Assistant area helper stays visible in room settings. Room floors no longer protrude at mixed wall and partition junctions. [#1329](https://github.com/Matysh/houseplan-card/issues/1329), [#1333](https://github.com/Matysh/houseplan-card/issues/1333), [#1334](https://github.com/Matysh/houseplan-card/issues/1334), [#1327](https://github.com/Matysh/houseplan-card/issues/1327)

📶 **Zigbee LQI keeps updating despite malformed third-party records.** An invalid device identifier in Home Assistant's registry no longer interrupts other ZHA/Zigbee2MQTT updates. Valid identifiers on the same device continue to be processed. [#1341](https://github.com/Matysh/houseplan-card/issues/1341)

After updating, restart Home Assistant and reload open Houseplan pages.

All changes: [1.85.0](https://github.com/Matysh/houseplan-card/milestone/13?closed=1)

<!-- release: v1.84.0 -->
<!-- base: v1.83.1 -->
## Houseplan 1.84.0 release

This update makes wall editing more reliable, adds weather to the summary and expands home-screen profiles.

🧲 **Merge wall nodes by dragging.** The magnet and highlight identify the target, and a connecting wall is removed correctly. Walls and openings retain their relationships through editing, Optimize and Undo/Redo. Dragging and right-clicking also work at the visible edge of a node. [#1167](https://github.com/Matysh/houseplan-card/issues/1167), [#1305](https://github.com/Matysh/houseplan-card/issues/1305), [#1259](https://github.com/Matysh/houseplan-card/issues/1259)

🏠 **Create rooms with Select.** Hover an enclosed wall outline without a room to highlight it, then click to open room creation. Walls remains available for drawing freely inside these outlines. Room floors continue cleanly through openings, and doors and windows appear correctly in static cards. [#1176](https://github.com/Matysh/houseplan-card/issues/1176), [#1250](https://github.com/Matysh/houseplan-card/issues/1250)

🖥️ **An individual view for each space on a home screen.** Profiles provide per-space scale, rotation and presentation; idle return restores the configured view. The plan can account for the summary panel's occupied area. Kiosk adds a compact space switcher revealed by touch. [#1165](https://github.com/Matysh/houseplan-card/issues/1165), [#1127](https://github.com/Matysh/houseplan-card/issues/1127)

🌦️ **Weather in the summary panel.** Show current conditions and a three-day forecast even without other summary sections, choosing a source when several are available. Ordinary View can also centre the plan around the panel; this general option is off by default. [#1174](https://github.com/Matysh/houseplan-card/issues/1174), [#1242](https://github.com/Matysh/houseplan-card/issues/1242)

🤖 **A continuous vacuum trail.** Temporary segments connect the last downloaded route to the vacuum's current position, then give way to the real path as the integration supplies it. [#1175](https://github.com/Matysh/houseplan-card/issues/1175)

🛠️ **Smoother everyday editing.** Updated forms and buttons share a consistent presentation, and switching editors preserves the camera. Space copies can include furniture and other decor independently. Settings and node saves are faster, with fixes to exact Undo/Redo. [#1156](https://github.com/Matysh/houseplan-card/issues/1156), [#1207](https://github.com/Matysh/houseplan-card/issues/1207)

📶 **Clearer Zigbee diagnostics.** Show weak signal only, with explanations for unknown routes and differences from the integration's map. [#1130](https://github.com/Matysh/houseplan-card/issues/1130), [#1157](https://github.com/Matysh/houseplan-card/issues/1157)

After updating, restart Home Assistant and reload open House Plan pages.

All changes: [1.84.0](https://github.com/Matysh/houseplan-card/milestone/11?closed=1)

<!-- release: v1.83.0 -->
<!-- base: v1.82.0 -->
## Houseplan 1.83.0 release

House Plan is easier to edit, display on home screens and use for quick actions.

🖥️ **A view for every screen.** Rotate the plan by 90°, open kiosk links and remotely configure television and tablet profiles. [#1070](https://github.com/Matysh/houseplan-card/issues/1070), [#1103](https://github.com/Matysh/houseplan-card/issues/1103), [#1113](https://github.com/Matysh/houseplan-card/issues/1113)

🔔 **Device alerts and status.** Configure threshold rules, read Zigbee signal directly from the integration and open actions from the context menu. Off and Unavailable have distinct appearances. [#1000](https://github.com/Matysh/houseplan-card/issues/1000), [#1026](https://github.com/Matysh/houseplan-card/issues/1026), [#1029](https://github.com/Matysh/houseplan-card/issues/1029), [#1050](https://github.com/Matysh/houseplan-card/issues/1050), [#1089](https://github.com/Matysh/houseplan-card/issues/1089)

🛠️ **Precise editing and transfer.** Snap into corners, nudge with arrow keys, remove intermediate wall nodes, draw and group decor, change stacking order and choose colours. Import picture-elements and download the current view as SVG. [#1003](https://github.com/Matysh/houseplan-card/issues/1003), [#1022](https://github.com/Matysh/houseplan-card/issues/1022), [#1025](https://github.com/Matysh/houseplan-card/issues/1025), [#1035](https://github.com/Matysh/houseplan-card/issues/1035), [#1036](https://github.com/Matysh/houseplan-card/issues/1036), [#1037](https://github.com/Matysh/houseplan-card/issues/1037), [#1038](https://github.com/Matysh/houseplan-card/issues/1038), [#1045](https://github.com/Matysh/houseplan-card/issues/1045), [#1046](https://github.com/Matysh/houseplan-card/issues/1046)

🤖 **More cleanup detail.** Preview a past Dreame cleanup, choose path colour and opacity, and follow a live trail between map updates. [#999](https://github.com/Matysh/houseplan-card/issues/999), [#1002](https://github.com/Matysh/houseplan-card/issues/1002), [#1049](https://github.com/Matysh/houseplan-card/issues/1049)

💡 **Light travels between rooms.** Interior windows pass lamp and LED light; terraces and connected open rooms pass sunlight. [#1078](https://github.com/Matysh/houseplan-card/issues/1078), [#1079](https://github.com/Matysh/houseplan-card/issues/1079)

Saving and editing large plans, Undo/Redo and state updates are faster. Connection recovery, dialogs, backups and narrow-screen styling have also been improved.

[All user-facing changes](https://github.com/Matysh/houseplan-card/milestone/9?closed=1)

<!-- release: v1.82.0 -->
<!-- base: v1.81.0 -->
## Houseplan 1.82.0 release

A major editor and settings update makes plans easier to style, devices easier to arrange, and full backups easier to transfer.

🛠️ **Properties beside the plan.** One panel for precise object editing, plus redesigned Space, Room, Device and General settings with clear sections and previews. [#931](https://github.com/Matysh/houseplan-card/issues/931), [#945](https://github.com/Matysh/houseplan-card/issues/945), [#946](https://github.com/Matysh/houseplan-card/issues/946), [#947](https://github.com/Matysh/houseplan-card/issues/947), [#948](https://github.com/Matysh/houseplan-card/issues/948)

🧲 **Neatly arranged devices.** Markers snap to walls and neighbours; copy devices, filter the catalog and apply batch actions. Reveal hidden devices with one button. [#866](https://github.com/Matysh/houseplan-card/issues/866), [#935](https://github.com/Matysh/houseplan-card/issues/935), [#930](https://github.com/Matysh/houseplan-card/issues/930), [#919](https://github.com/Matysh/houseplan-card/issues/919)

💾 **Transfer and support with fewer files.** Full ZIP backups include images and saved Zigbee links. The Sweet Home 3D and Easy Floorplan converter is updated, and Help collects richer diagnostic reports. [#936](https://github.com/Matysh/houseplan-card/issues/936), [#937](https://github.com/Matysh/houseplan-card/issues/937), [#942](https://github.com/Matysh/houseplan-card/issues/942)

🤖 **Vacuum routes.** Ecovacs support includes manual map alignment. Paths follow integration data; position-only sources can start a new trail after docking. [#939](https://github.com/Matysh/houseplan-card/issues/939), [#940](https://github.com/Matysh/houseplan-card/issues/940)

🌡️ **Useful readings and activity.** Show room CO₂ alongside temperature and humidity, and choose which own-device entity determines icon activity. [#920](https://github.com/Matysh/houseplan-card/issues/920), [#977](https://github.com/Matysh/houseplan-card/issues/977)

Fixed restoring vacuum trails, rooms with retained openings and backups with stale links. Device cards explain alarm causes; Home Connect service reminders no longer trigger red pulsing. Removed Home darkness while keeping lamp glow.

[All user-facing changes in this release](https://github.com/Matysh/houseplan-card/milestone/7?closed=1)


<!-- release: v1.81.0 -->
<!-- base: v1.80.1 -->
## Houseplan 1.81.0 release

Aligning your plan is easier, vacuum maps show more detail, and Zigbee indicators can be tailored to your home. Zigbee2MQTT links now survive Home Assistant restarts.

📡 **Show only the signal you need.** Set Zigbee indicators for the whole home, a floor or an individual device. Battery and signal readings are also available for individual device entities. [#867](https://github.com/Matysh/houseplan-card/issues/867), [#876](https://github.com/Matysh/houseplan-card/issues/876)

🔗 **Links survive a restart.** Your saved Zigbee2MQTT map stays on the plan, marked as stale, until you refresh it or turn links off. [#912](https://github.com/Matysh/houseplan-card/issues/912)

🤖 **See more of your vacuum's work.** Supported maps show the full route, preserving turns and short stretches of the path. [#872](https://github.com/Matysh/houseplan-card/issues/872)

📏 **Space devices evenly.** A new snap helps keep equal gaps between icons and highlights the spacing. [#873](https://github.com/Matysh/houseplan-card/issues/873)

📐 **Line up walls more easily.** While drawing or moving nodes, horizontal and vertical wall endpoints snap into line with a parallel wall's end — even off the grid. [#885](https://github.com/Matysh/houseplan-card/issues/885)

Large-plan updates and wall-node dragging are faster. Undo and saving after errors are more reliable, and Optimize explains how to clean up old records. You can move the wall-thickness dialog while the wall being edited stays highlighted.

[All user-facing changes in this release](https://github.com/Matysh/houseplan-card/milestone/3?closed=1)

<!-- release: v1.80.1 -->
<!-- base: v1.79.0 -->
## Houseplan 1.80.1 release

Editing your plan is easier: move walls by dragging their nodes and remove unused spaces without extra steps. Battery levels are now visible on the plan, the Zigbee map is more accurate, and restoring your plans after reinstalling is simpler.

🧱 **Move walls by their nodes.** Drag corners and wall junctions in Select mode. The preview shows the result, and snapping helps line up walls. Changed your mind? Press Esc or undo the change with Undo. [#803](https://github.com/Matysh/houseplan-card/issues/803)

🔋 **Keep an eye on batteries.** See battery levels beside devices and in their tooltips. Show only low-battery warnings or hide indicators for individual devices. [#792](https://github.com/Matysh/houseplan-card/issues/792), [#806](https://github.com/Matysh/houseplan-card/issues/806), [#807](https://github.com/Matysh/houseplan-card/issues/807), [#817](https://github.com/Matysh/houseplan-card/issues/817)

📡 **A Zigbee map without guessed connections.** Connections come from ZHA and Zigbee2MQTT. Zigbee2MQTT scans keep running even after you close the browser — come back for the results later. [#798](https://github.com/Matysh/houseplan-card/issues/798), [#800](https://github.com/Matysh/houseplan-card/issues/800)

🗑️ **Remove a space in one step.** No need to take each device off the plan first. Your devices in Home Assistant stay untouched. [#819](https://github.com/Matysh/houseplan-card/issues/819)

💾 **Reinstall without losing your plans.** HousePlan offers to restore saved data or start fresh. If you choose a clean slate, your previous plans stay in an archive. [#820](https://github.com/Matysh/houseplan-card/issues/820)

Switching floors and resizing rooms is faster on large plans. LED strips cause less slowdown when zooming. We also fixed the room outline during radar setup and device and opening updates in space cards.

[All user-facing changes in this release](https://github.com/Matysh/houseplan-card/milestone/4?closed=1)

<!-- release: v1.79.0 -->
<!-- base: v1.78.0 -->
## Houseplan 1.79.0 release

Show light right where it belongs: draw an LED strip on the plan and link it to a device. In the evening, the background can show the Moon in its current phase. We also made the plan faster and steadier, with less flicker, fewer unexpected shifts and better editor recovery.

💡 **LED strips on your plan.** Draw a strip point by point, link it to a light and control it from the plan. A soft glow shows where the light is on. Switch between the strip and a regular icon without losing its shape. [#780](https://github.com/Matysh/houseplan-card/issues/780)

🌙 **The Moon in its real phase.** At dusk and night, the background can show a crescent, half or full Moon based on its current phase and position above the horizon. Enable it in General settings under Sun and Moon. [#661](https://github.com/Matysh/houseplan-card/issues/661)

In 2.5D, furniture no longer shifts when switching views, and device icons stay put when their states change. Updates and floor switching are faster, and room fills no longer flicker. Returning to the editor after the card reloads is more reliable; failed loads no longer retry without your action.

[All user-facing changes in this release](https://github.com/Matysh/houseplan-card/milestone/5?closed=1)

<!-- release: v1.78.0 -->
<!-- base: v1.77.0 -->
## Houseplan 1.78.0 release

Your plan is clearer and easier to use every day. Volumetric view is now in General settings, and stairs connect floors right on the plan. Phones leave more space for your home, card height is adjustable, and you can manage hidden devices as a group.

🧊 **Volumetric view, no experimental settings needed.** Turn on 2.5D in General settings: devices appear as raised tiles with shadows, and light from windows follows the Sun. Flat view stays familiar. [#649](https://github.com/Matysh/houseplan-card/issues/649)

🪜 **Stairs between floors.** Add straight or spiral stairs, set their dimensions and choose where they lead. In View mode, tap the stairs to switch to the linked floor. [#663](https://github.com/Matysh/houseplan-card/issues/663)

🙈 **Hide or bring back devices as a group.** Find hidden devices in the catalogue, select a few or all of them and show them on the plan in one action. You can also hide selected devices together. [#618](https://github.com/Matysh/houseplan-card/issues/618)

📐 **Card height that fits your screen.** On Sections dashboards, use Home Assistant's standard resize handle to make the plan taller or shorter. The plan and editors fit the space you give them. [#648](https://github.com/Matysh/houseplan-card/issues/648)

📱 **More room for the plan on phones.** The toolbar is more compact: everyday actions stay handy, with the rest in a menu. Editor controls no longer take up space for people who only view the plan. [#616](https://github.com/Matysh/houseplan-card/issues/616)

Panning and swiping between spaces no longer compete, and double-tap fits the plan again. Translucent device icons help you line things up in the Plan editor. We fixed number entry, Home Assistant dialogs, large-plan uploads and vacuum route links during import. Virtual lights save their latest changes more reliably when Home Assistant stops.

[All user-facing changes in this release](https://github.com/Matysh/houseplan-card/milestone/6?closed=1)
