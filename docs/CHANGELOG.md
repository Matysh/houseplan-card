# Changelog

## Unreleased

- Wait for the finished 3D frame before comparing equivalent grids in the browser guard. [#2175](https://github.com/Matysh/houseplan-card/issues/2175)
- In 3D the house and the models standing outside, such as a car, no longer float above the background: they have a soft contact shadow and, in sunlight, a longer one that follows the light. The directional shadow needs the north of the plan to be set. [#2166](https://github.com/Matysh/houseplan-card/issues/2166)
- Switching one lamp in 3D redraws only its own shadows, and lamps that are already on keep their shadow detail while there is room. Shadows are also finer with many lamps on. [#2167](https://github.com/Matysh/houseplan-card/issues/2167)
- See which GPU draws the 3D plan in General settings and next to the card version. The optional support package includes the GPU name and the 3D picture size. [#2171](https://github.com/Matysh/houseplan-card/issues/2171)
- Glide the 3D camera to the end of a turn, pan or zoom instead of stepping after the input, and stop it shortly after release. [#2165](https://github.com/Matysh/houseplan-card/issues/2165)
- Keep device icons and room labels at full sharpness while a slow device moves the 3D camera, and change the scene resolution at most once per gesture. [#2170](https://github.com/Matysh/houseplan-card/issues/2170)
- Open a floor for the first time in 3D without losing time to the previous one, and prepare the next floor only once when one of its models cannot load. [#2162](https://github.com/Matysh/houseplan-card/issues/2162)
- Finish all wall cuts and column tops together, paint door leaf edges, and reuse materials without changing surface colors. Set 3D wall transparency separately. Unfinished 3D walls now start white with a neutral cut. [#2161](https://github.com/Matysh/houseplan-card/issues/2161)
- Reuse 3D floors for faster switching, keep camera movement responsive and smooth reflections across open room boundaries. Device icons no longer cast contact shadows. [#2160](https://github.com/Matysh/houseplan-card/issues/2160)

- Show a 3D plan several seconds sooner when the browser has to prepare its shaders, for example after an update. Exact shadows fade in a moment later, with the loading indicator visible until then. [#2158](https://github.com/Matysh/houseplan-card/issues/2158)

- Keep device badges, room labels and Zigbee routes out of room reflections in 3D. [#2157](https://github.com/Matysh/houseplan-card/issues/2157)

- Prevent room zoom when a tap or click switches a visible LED strip in 3D. [#2155](https://github.com/Matysh/houseplan-card/issues/2155)

- Verify the visible 2D stage or the painted WebGL canvas on the first Home Assistant panel open. [#2154](https://github.com/Matysh/houseplan-card/issues/2154)

## v2.3.0-beta.8 — 2027-01-01

- Make LED strips easier to tap and click in 3D, including over a floor behind the strip. [#2153](https://github.com/Matysh/houseplan-card/issues/2153)

- Switch between Plan, Devices, Interior and Finishes without moving the open properties panel. The panel, dashboard cards and screen profiles remember their own 2D and 3D viewpoints in the browser. [#2152](https://github.com/Matysh/houseplan-card/issues/2152)

- Update five approved visual references from the v2.3.0-beta.7 stable audit. [#2151](https://github.com/Matysh/houseplan-card/issues/2151)
- Update object properties and lighting browser checks after the full v2.3.0-beta.7 audit. [#2150](https://github.com/Matysh/houseplan-card/issues/2150)
- Keep the 3D camera centered and at the same scale when reopening from the browser cache. [#2149](https://github.com/Matysh/houseplan-card/issues/2149)

- Glossy floors show a soft highlight in 3D instead of a pale patch and keep more of their chosen color. [#2147](https://github.com/Matysh/houseplan-card/issues/2147)
- Show a room with glossy finishes before its reflections are ready, and keep one copy of surface relief for all colors of a material. [#2146](https://github.com/Matysh/houseplan-card/issues/2146)
## v2.3.0-beta.7 — 2026-12-31

- See scanned surface textures and room reflections in 3D. Paint includes four wallpaper patterns, five fixed-format brick finishes and distinct square and subway tile defaults. [#2145](https://github.com/Matysh/houseplan-card/issues/2145)
- Set an open passage’s 3D height in Plan. Apply an overall finish to doors and windows or change individual parts in Paint, reuse recent swatches, and save without a camera jump. [#2144](https://github.com/Matysh/houseplan-card/issues/2144)
- Keep 3D lighting continuous across glossy walls above doorways. [#2143](https://github.com/Matysh/houseplan-card/issues/2143)
- Keep the same foreground walls lowered in 3D while zooming or panning at the chosen camera angle. [#2141](https://github.com/Matysh/houseplan-card/issues/2141)
- See the approved stable release highlights in What’s new on the Houseplan panel. The release owner can enable a one-time notice for Home Assistant administrators. [#1984](https://github.com/Matysh/houseplan-card/issues/1984)
- External screen profiles can limit 3D shadows to five regular lamps while keeping every active lamp lit. [#1790](https://github.com/Matysh/houseplan-card/issues/1790)
- Reduced shadows in external screen profiles limits 3D shadows to five regular lamps, uses fewer shadow probes for LED strips and simplifies shadow filtering on 3D furniture. All active lights still emit light. [#1790](https://github.com/Matysh/houseplan-card/issues/1790) [#2142](https://github.com/Matysh/houseplan-card/issues/2142)
- Objects placed under hanging furniture or a light fixture stay on the floor or the furniture that supports them. [#2138](https://github.com/Matysh/houseplan-card/issues/2138)
- Find walls, partitions and openings by their saved IDs, open their properties from a link, and see the object and host IDs in geometry errors when available. [#2139](https://github.com/Matysh/houseplan-card/issues/2139)
- Ceiling light models with an empty floor height hang from the space’s configured wall height in 3D. [#2134](https://github.com/Matysh/houseplan-card/issues/2134)
- Preserve openings at wall ends and touching openings when converting historical plans to centimetres. Log the opening ID and reason if host validation rejects an upgrade. [#2137](https://github.com/Matysh/houseplan-card/issues/2137)
- On the first 3D open, keep the "Updating plan" indicator on screen and moving without restarts, prepare model shaders without stopping the page, reuse uploaded models from the browser cache, and send the furniture catalogue compressed. [#2136](https://github.com/Matysh/houseplan-card/issues/2136)
- Keep the neighbouring wall solid in 3D when a wall with a door or window next to the junction lowers. [#2132](https://github.com/Matysh/houseplan-card/issues/2132)
- Furniture and imported 3D models use the same Width, Depth and Height labels in their properties. [#2131](https://github.com/Matysh/houseplan-card/issues/2131)
- Choose a device icon, LED strip or light model from the same settings in View and the Devices editor. [#2135](https://github.com/Matysh/houseplan-card/issues/2135)
- Update the browser checks that the full v2.3.0-beta.6 run found stale, run five software 3D checks without a neighbour, and give a mutation shard 4 h 40 min. [#2129](https://github.com/Matysh/houseplan-card/issues/2129)
- Vertical cuts revealed by lowered walls in 3D use the section color. Existing wall faces keep their finishes. [#2130](https://github.com/Matysh/houseplan-card/issues/2130)

- Switch floors with an edge swipe in a screen profile at 100% zoom, keep a locked plan in place when it is touched while the summary panel appears or hides, and stop one profile card from switching the floor of another. [#2126](https://github.com/Matysh/houseplan-card/issues/2126)
- Carry out the chosen editor context-menu command when the reply to your own save arrives while the menu is open. [#2128](https://github.com/Matysh/houseplan-card/issues/2128)
- Return to the screen profile's own scale, not 100%, on a double tap in kiosk, so a card with a profile keeps its default zoom. [#2125](https://github.com/Matysh/houseplan-card/issues/2125)
- Explain when an edge swipe switches floors with a screen profile, and check a double tap in 3D there. [#2133](https://github.com/Matysh/houseplan-card/issues/2133)

## v2.3.0-beta.6 — 2026-12-31

- Find Turkish furniture names and categories using any dotted or dotless form of I. [#2122](https://github.com/Matysh/houseplan-card/issues/2122)
- Choose an external screen profile in a kiosk dashboard card (`screen_profile`) and lock zoom and pan in the profile, so an accidental gesture on a wall display no longer moves the plan. [#2123](https://github.com/Matysh/houseplan-card/issues/2123)

## v2.3.0-beta.5 — 2026-12-30

- Show the search and clear icons in the standalone furniture library. [#2120](https://github.com/Matysh/houseplan-card/issues/2120)
- Keep furniture-filter keyboard selection independent of the browser language. [#2121](https://github.com/Matysh/houseplan-card/issues/2121)
- Keep 3D room names, icons and readings sharp in close-ups. [#2119](https://github.com/Matysh/houseplan-card/issues/2119)
- Refresh the six reviewed screenshots of the furniture library and placement flow. [#2118](https://github.com/Matysh/houseplan-card/issues/2118)
- Find furniture in one library by room, category, name or synonym, with typo and keyboard-layout fallback. [#2117](https://github.com/Matysh/houseplan-card/issues/2117)
- Keep the chosen plan view when closing the editor while updated floor geometry is still loading. [#2116](https://github.com/Matysh/houseplan-card/issues/2116)
- Centre the native node-move smoke on the moved wall node before each new drag. [#2112](https://github.com/Matysh/houseplan-card/issues/2112)
- Use native resize on each viewport and verify the numbered dimensions list in a crowded phone layout. [#2114](https://github.com/Matysh/houseplan-card/issues/2114)
- Use neutral ambient light for WebGL lintel and LED falloff pixel measurements. [#2115](https://github.com/Matysh/houseplan-card/issues/2115)
- Require a new saved furniture ID when testing placement after returning from 3D. [#2109](https://github.com/Matysh/houseplan-card/issues/2109)
- Keep the TV detach and pinned deletion warning checks aligned with shared properties and current settings layout. [#2110](https://github.com/Matysh/houseplan-card/issues/2110)
- Add 96 models for the home and garden to the furniture catalog: patio furniture, structures, plants, lights and appliances, each with its own line icon in the picker. The holiday firs are redrawn, and their string lights can represent a light. [#2108](https://github.com/Matysh/houseplan-card/issues/2108)
- Fit the test plan before clicking an orphan skylight or a distant room contour. [#2107](https://github.com/Matysh/houseplan-card/issues/2107)
- Verify that onboarding in a writable empty panel starts only after the user chooses an action. [#2103](https://github.com/Matysh/houseplan-card/issues/2103)
- Use visible canvas positions for real wall drawing in the node history browser test. [#2104](https://github.com/Matysh/houseplan-card/issues/2104)
- Use per-floor lighting settings and complete Home Assistant sun attributes in the WebGL solar smoke. [#2105](https://github.com/Matysh/houseplan-card/issues/2105)
- Check disk and in-memory floor camera restoration independently in the browser test. [#2102](https://github.com/Matysh/houseplan-card/issues/2102)
- Fit the test plan before checking actual clicks on legacy furniture. [#2101](https://github.com/Matysh/houseplan-card/issues/2101)
- Record 16 reviewed stable-audit visual references for navigation, settings and light models. [#2106](https://github.com/Matysh/houseplan-card/issues/2106)
- Record 32 reviewed stable-audit visual references for device groups, settings and editor panels. [#2111](https://github.com/Matysh/houseplan-card/issues/2111)
- Record 19 reviewed WebGL references for updated ambient lighting. [#2113](https://github.com/Matysh/houseplan-card/issues/2113)
- Fix the decor browser checks for viewport setup and hidden decor content. [#2099](https://github.com/Matysh/houseplan-card/issues/2099)
- Capture the selected wall in Properties and locate the wall hatch color picker by its field in visual tests. [#2098](https://github.com/Matysh/houseplan-card/issues/2098)
- Keep long settings titles fully visible on narrow screens in the native dialog. [#2097](https://github.com/Matysh/houseplan-card/issues/2097)
- Wait for the line tool hint to finish fading out in the browser test. [#2096](https://github.com/Matysh/houseplan-card/issues/2096)

## v2.3.0-beta.4 — 2026-12-30

- The camera checks in Home Assistant now cover the combinations of transitions that have failed: a new floor after a closer look, a window resized on the way to 3D or an editor, and leaving Paint. [#2052](https://github.com/Matysh/houseplan-card/issues/2052)
- Walls of clearly different thickness meet at an obtuse angle with one clean outer edge, without a tooth and a notch. [#2065](https://github.com/Matysh/houseplan-card/issues/2065)
- 3D wall-top finishes also cover an outer corner without a mitre point. [#2067](https://github.com/Matysh/houseplan-card/issues/2067)
- Where walls of different heights meet, the raised corner takes the finish of the taller wall and can be selected in Paint. [#2069](https://github.com/Matysh/houseplan-card/issues/2069), [#2070](https://github.com/Matysh/houseplan-card/issues/2070)
- A fitted image covers the full height of a wall above the section without stretched pixels at the top. [#2071](https://github.com/Matysh/houseplan-card/issues/2071)
- Wall finishes in 3D reach the outer edge where two walls meet at a right angle, including walls of different thicknesses. [#2057](https://github.com/Matysh/houseplan-card/issues/2057)
- In 3D, wall finishes and fitted images now reach the exterior edge of acute and obtuse corners. [#2058](https://github.com/Matysh/houseplan-card/issues/2058)
- In 3D, top finishes cover the exterior corner without leaving a patch of the default material. [#2059](https://github.com/Matysh/houseplan-card/issues/2059)
- Find related settings together in the General, Space, Room and Device dialogs. Preview room labels and turn off 3D device-icon shadows for a single floor. [#2053](https://github.com/Matysh/houseplan-card/issues/2053)
- Show a light as a 3D model from the furniture catalog: a pendant, a sconce, a floor lamp, a desk lamp or a track. The model stands on the plan instead of the icon, takes its height and shines from its own shade. Choosing a model needs a furniture catalog that describes lamps. [#1778](https://github.com/Matysh/houseplan-card/issues/1778)
- Release records older than the two last stables move to an archive by version, and a write refused for its size is reported as such. [#2050](https://github.com/Matysh/houseplan-card/issues/2050)
- A write refused for its size now names the file that GitHub refused. [#2087](https://github.com/Matysh/houseplan-card/issues/2087)
- The server accepts and keeps a light link on an uploaded 3D model, which a later version writes, so a plan stays editable after a rollback to 2.3.0. [#2092](https://github.com/Matysh/houseplan-card/issues/2092)
- Update the settings visual checks and keep the temperature range visible in both desktop and mobile captures. [#2094](https://github.com/Matysh/houseplan-card/issues/2094)

## v2.3.0-beta.3 — 2026-12-29

- Use Paint to change the materials of walls, floors, columns and opening parts in 3D, or recolor details of catalog furniture and stairs. [#1779](https://github.com/Matysh/houseplan-card/issues/1779)

- Set 3D lighting by the Sun, Moon and weather, or fix the ambient light while rays still follow the sky. Configure lighting and backgrounds per space, with separate copy and reset actions. [#2036](https://github.com/Matysh/houseplan-card/issues/2036)

- Document how a TV takes the cabinet height automatically, and clarify that the detach command only applies to saved links. [#2045](https://github.com/Matysh/houseplan-card/issues/2045)

- Place monitors and other models on furniture using automatic height, without manual computer mounting commands. Existing workstation layouts are preserved. [#2044](https://github.com/Matysh/houseplan-card/issues/2044)
- Use the same Russian name as the card for Home Assistant Repairs in the release notes. [#2040](https://github.com/Matysh/houseplan-card/issues/2040)
- A device marker with a value badge stays in the same place in the editor, the View and the static card when the 2D plan is turned 180°. The editor no longer leaves a gap at one wall or draws the badge over the other, and dragging snaps to the wall by the side on screen. [#2041](https://github.com/Matysh/houseplan-card/issues/2041)
- Use Claude Opus 5.6 for new specification, code and ship batch reviews. [#2028](https://github.com/Matysh/houseplan-card/issues/2028)

- Plans with a legacy text finish on a column still load and keep their original appearance. [#2046](https://github.com/Matysh/houseplan-card/issues/2046)
- Update the release checks for Paint and independent space lighting. [#2047](https://github.com/Matysh/houseplan-card/issues/2047)

## v2.3.0-beta.2 — 2026-12-27

- Repair the camera regression fixture to exercise the production startup fit after dashboard viewport persistence. [#2038](https://github.com/Matysh/houseplan-card/issues/2038)

- Dashboard cards remember the plan's zoom and position after a page reload or tablet restart. [#2035](https://github.com/Matysh/houseplan-card/issues/2035)

- Open Home Assistant Repairs directly from the saved plan recovery message. [#2034](https://github.com/Matysh/houseplan-card/issues/2034)

- When a saved plan requires recovery, the card explains that the original data is safe and directs users to Home Assistant Repairs. [#2033](https://github.com/Matysh/houseplan-card/issues/2033)

- Prepare the first 3D frame of large plans faster by limiting stair-opening calculations to nearby geometry. [#2032](https://github.com/Matysh/houseplan-card/issues/2032)
- Update seven nightly mutation guards for the current editor controls and first-plan flow. [#2030](https://github.com/Matysh/houseplan-card/issues/2030)

- Prepare furniture and outline shaders before the first 3D frame to avoid a last-moment pause. [#2029](https://github.com/Matysh/houseplan-card/issues/2029)

- Keep the interface responsive longer while the first 3D scene prepares its shaders. [#2027](https://github.com/Matysh/houseplan-card/issues/2027)
- Open the plan editor faster on large plans without moving the zoom readout. [#2026](https://github.com/Matysh/houseplan-card/issues/2026)
- Restore faster floor switches on large plans by keeping the compact editor's zoom styles out of the View scene. [#2024](https://github.com/Matysh/houseplan-card/issues/2024)

## v2.3.0-beta.1 — 2026-12-27

- Start your first plan from one screen: draw, trace a picture, convert an existing plan, ask an AI agent, or explore a furnished example. Home Assistant floors and backup import are also available there. [#1980](https://github.com/Matysh/houseplan-card/issues/1980)
- Refresh the built-in icon list for the standalone editor so the new first-plan actions have local icons. [#2022](https://github.com/Matysh/houseplan-card/issues/2022)
- Update beta regression checks for first-plan permissions, opening saves, furniture detachment and the revised editor controls. [#2023](https://github.com/Matysh/houseplan-card/issues/2023)
- Remove the stray dot that can remain on the 2D plan when a casement window or swing door is fully closed. [#2020](https://github.com/Matysh/houseplan-card/issues/2020)
- Use consistent tool menus and bottom action panels in all three editors. On phones, open full properties at the bottom, and set the exact opening offset in its settings. [#2021](https://github.com/Matysh/houseplan-card/issues/2021)
- The wall thickness field, drawing hints and selected wall actions now share one bar at the bottom centre of the plan. An invalid thickness shows the allowed range in place of the hint without moving the field, and notices stay above the bar. A selected partition no longer has a second bar while Properties is open. [#1946](https://github.com/Matysh/houseplan-card/issues/1946)
- Wall dimensions in the plan editor take the same places on the same plan: their rows, numbers and ticks no longer depend on the random IDs of wall ends. [#2018](https://github.com/Matysh/houseplan-card/issues/2018)
- Neutral device icons keep the black of the light theme when Home Assistant has not reported whether the theme is dark. [#2019](https://github.com/Matysh/houseplan-card/issues/2019)
- While nothing is selected, the Properties panel shows a sketch of the active editor below its hint: a partition with a door in Plan, a light with sensors in Devices, furniture in Background. [#1947](https://github.com/Matysh/houseplan-card/issues/1947)
- Repair the sixteen mutants the full mutation run of 2.2.1 did not catch: the checks now reach the kiosk hold, the middle mouse button, the rejected device save and the late click they are meant to protect. An unused colour picker method is removed. [#2006](https://github.com/Matysh/houseplan-card/issues/2006)
- Document the final issue links in the stable user changelogs. [#2015](https://github.com/Matysh/houseplan-card/issues/2015)
- Make the 3D lighting and floor-cache tests reliable on slower runners, and wait for Home Assistant to deliver the alert event before checking it. [#2014](https://github.com/Matysh/houseplan-card/issues/2014)

## v2.2.1 — 2026-12-26

- Add Dutch, Spanish and Turkish. [#1989](https://github.com/Matysh/houseplan-card/issues/1989)
- Require Home Assistant 2026.6 or newer, and accept saved plans and imports only in the graph format. Convert older plans in v2.2.0 first. [#1988](https://github.com/Matysh/houseplan-card/issues/1988), [#1975](https://github.com/Matysh/houseplan-card/issues/1975)
- Stop a tap that selects an object in an editor from also pressing the quick action under the finger, such as Delete. [#1965](https://github.com/Matysh/houseplan-card/issues/1965)
- Keep an open plan up to date for users without administrator rights. [#2009](https://github.com/Matysh/houseplan-card/issues/2009)
- Keep a whole plan whole when 3D is turned on or an editor is opened from it, open a new floor with its own view, and accept device taps once the 3D view has settled. [#2001](https://github.com/Matysh/houseplan-card/issues/2001), [#2008](https://github.com/Matysh/houseplan-card/issues/2008), [#2000](https://github.com/Matysh/houseplan-card/issues/2000), [#2005](https://github.com/Matysh/houseplan-card/issues/2005)
- Prepare the first 3D frame on slow devices without falling back to 2D. [#1973](https://github.com/Matysh/houseplan-card/issues/1973)
- The beta entries below preserve the complete technical history of this release cycle.

## v2.2.1-beta.3 — 2026-12-26

- Store the queue and release state without indentation: the release state had outgrown the size GitHub accepts for one write. [#2011](https://github.com/Matysh/houseplan-card/issues/2011)
- An open plan now updates by itself for users without administrator rights: plan and position changes, the vacuum path and virtual lights appear without reloading the page, and Home Assistant no longer logs refused event subscriptions. [#2009](https://github.com/Matysh/houseplan-card/issues/2009)
- A plan that is whole in 3D opens whole in every editor instead of being shifted and cropped, and is whole again in 3D afterwards. A scale or position you chose is kept. [#2008](https://github.com/Matysh/houseplan-card/issues/2008)

## v2.2.1-beta.2 — 2026-12-25

- Repair the full test set: settle the camera before capturing the outgoing floor, reuse the plan-host fixture, and run Optimize visuals and legacy-plan checks against the current graph contract. [#2004](https://github.com/Matysh/houseplan-card/issues/2004)
- The clipboard hint of the editors is translated into every language. Seven outdated checks behind the mutation run are repaired, and a red check no longer stops a run: it is recorded and the planned set continues. [#2002](https://github.com/Matysh/houseplan-card/issues/2002)
- The whole plan stays whole when 3D is turned on and the window is resized, the tab is hidden or the page is left meanwhile. A passing scale is no longer remembered. [#2001](https://github.com/Matysh/houseplan-card/issues/2001)
- After switching to 3D, device targets accept taps only when the view matches the final size of the plan. [#2005](https://github.com/Matysh/houseplan-card/issues/2005)
- Fourteen browser checks open Optimize on a plan in the current format, and the light badge check turns Glow on by its own setting. [#1999](https://github.com/Matysh/houseplan-card/issues/1999)
- A new floor always opens with its own view instead of the zoom and position of the previous one. [#2000](https://github.com/Matysh/houseplan-card/issues/2000)
- The hosted beta test set installs WebKit, so its iPhone scenarios can run. [#1997](https://github.com/Matysh/houseplan-card/issues/1997)

## v2.2.1-beta.1 — 2026-12-24

- Add Dutch, Spanish and Turkish. Search now finds Turkish names whichever of I, ı, İ and i you type, and German and French show the furniture catalog settings in their own language. [#1989](https://github.com/Matysh/houseplan-card/issues/1989)
- Stop a slow device from falling back to 2D while its first 3D frame is still being prepared, and show that frame sooner. [#1973](https://github.com/Matysh/houseplan-card/issues/1973)
- Saved plans and imports now require the graph format introduced in v1.84.0. Convert pre-graph plans in v2.2.0 before updating or restoring them. [#1975](https://github.com/Matysh/houseplan-card/issues/1975)
- Undo of Optimize, of an import and of a full ZIP restore returns the plan with its settings already in the current form. [#1971](https://github.com/Matysh/houseplan-card/issues/1971)
- About House Plan asks for a GitHub star in one line, stable release pages link to the Telegram chat, and the Marketplace name mentions 3D. [#1982](https://github.com/Matysh/houseplan-card/issues/1982)
- In PDF, background lines and labels without a size of their own are now as large as on the screen. [#1970](https://github.com/Matysh/houseplan-card/issues/1970)
- After a full test run, outdated checks and fixtures go into one task per run; each product defect keeps a task of its own. [#1985](https://github.com/Matysh/houseplan-card/issues/1985)
- The core guide for other hosts lists every name a host may import and explains how to convert a stored project to centimetres outside Home Assistant. [#1987](https://github.com/Matysh/houseplan-card/issues/1987)
- House Plan now requires Home Assistant 2026.6 or newer. Older installations keep the version they have. [#1988](https://github.com/Matysh/houseplan-card/issues/1988)
- The owner approves the user announcement of a stable before the release starts, and every channel receives that same text. [#1983](https://github.com/Matysh/houseplan-card/issues/1983)
- Move the editor context commands and the coordinate write lock out of the two largest source files into their own modules, with no change in behavior. [#1986](https://github.com/Matysh/houseplan-card/issues/1986)
- A plan with floors of different grid sizes opens after the update even if positions of a deleted floor were left in it. [#1995](https://github.com/Matysh/houseplan-card/issues/1995)
- Every finished task joins the version milestone, and the label `user-affected` marks what users can notice. The full list in announcements links to the closed tasks with that label. [#1994](https://github.com/Matysh/houseplan-card/issues/1994)
- The original plan kept before the centimetre upgrade can be exported again when doors or windows have leaves, a side or a mechanism. [#1993](https://github.com/Matysh/houseplan-card/issues/1993)
- Code paths for Home Assistant before 2026.6 are gone. Supported versions behave as before. [#1991](https://github.com/Matysh/houseplan-card/issues/1991)

- Settings from old plans are converted to the current form as soon as the plan opens, including very thin and thick lines and very large labels. The user guide has a new section about updating, restoring from a copy and returning to an earlier version. [#1865](https://github.com/Matysh/houseplan-card/issues/1865)
- Stop a tap that selects an object in an editor from also pressing the quick action that appears under the finger, such as Delete. [#1965](https://github.com/Matysh/houseplan-card/issues/1965)
- If a saved plan cannot be upgraded to the current format, Home Assistant Repairs shows the reason and what to do, and the original plan stays in place. Importing a newer or damaged backup is refused with a clear explanation. Plans and backups of earlier versions still open directly, without intermediate updates. [#1864](https://github.com/Matysh/houseplan-card/issues/1864)
- Check House Plan by touch on a phone, upright and on its side, with Home Assistant E2E tests: View, 3D, the header, dialogs and the common edits, with taps also in the engine of an iPhone. [#1954](https://github.com/Matysh/houseplan-card/issues/1954)

## v2.2.0 — 2026-12-24

- Migrate existing plans to a shared physical scale, independently of grid snapping, and calibrate a backdrop from a known distance. [#1842](https://github.com/Matysh/houseplan-card/issues/1842), [#1844](https://github.com/Matysh/houseplan-card/issues/1844), [#1845](https://github.com/Matysh/houseplan-card/issues/1845)
- Update the editor toolbars and properties, support selection of overlapping objects, and refine camera and touch behavior. [#1893](https://github.com/Matysh/houseplan-card/issues/1893), [#1924](https://github.com/Matysh/houseplan-card/issues/1924), [#1962](https://github.com/Matysh/houseplan-card/issues/1962), [#1963](https://github.com/Matysh/houseplan-card/issues/1963), [#1964](https://github.com/Matysh/houseplan-card/issues/1964)
- Add 59 catalog models and support sloped LED strips with a height at each node and matching 3D lighting. [#1918](https://github.com/Matysh/houseplan-card/issues/1918), [#1838](https://github.com/Matysh/houseplan-card/issues/1838)
- Wait for real destination geometry before fitting across projections; keep the Home Assistant sidebar policy current at the same width. [#1967](https://github.com/Matysh/houseplan-card/issues/1967)
- Require an actual touch owner for deferred room-label previews, preserving ordinary drag. [#1969](https://github.com/Matysh/houseplan-card/issues/1969)
- The beta entries below preserve the complete technical history of this release cycle.

## v2.2.0-beta.8 — 2026-12-24

- Keep devices and openings aligned with the plan when opening Houseplan on an iPhone in landscape. [#1964](https://github.com/Matysh/houseplan-card/issues/1964)
- Move the compact selection actions away from the selected object on narrow screens. [#1963](https://github.com/Matysh/houseplan-card/issues/1963)
- Keep the compact header actions menu open when Home Assistant sends an unrelated update right after the panel narrows. [#1957](https://github.com/Matysh/houseplan-card/issues/1957)
- Keep the whole plan fitted at 100% when switching between 2D and 3D, instead of storing a scale nobody chose. [#1956](https://github.com/Matysh/houseplan-card/issues/1956)
- Keep the selection in the background editor when the plan is panned or zoomed by empty space. A click or tap there still clears it. [#1955](https://github.com/Matysh/houseplan-card/issues/1955)
- Pinch the plan in mobile editors without saving a move or resize when a finger starts on an object. [#1962](https://github.com/Matysh/houseplan-card/issues/1962)
- Keep the camera from unexpectedly zooming in when returning to an editor after the floor geometry changed. [#1961](https://github.com/Matysh/houseplan-card/issues/1961)
- Check zoom, pan and rotation with Home Assistant E2E tests in View, kiosk, 3D and in the middle of an edit with every editor tool, and that the whole plan is on the screen after opening, changing floors and turning the screen. [#1953](https://github.com/Matysh/houseplan-card/issues/1953)

## v2.2.0-beta.7 — 2026-12-23

- Start new text labels at 30 cm on every floor. [#1950](https://github.com/Matysh/houseplan-card/issues/1950)

- Include zero-thickness walls when fitting the plan, so a copied floor with furniture still shows its entire outline. [#1951](https://github.com/Matysh/houseplan-card/issues/1951)
- Restore the View camera from the prepared floor instead of the temporary empty frame when opening, deleting a floor, or using kiosk mode. [#1949](https://github.com/Matysh/houseplan-card/issues/1949)
- Refresh derived walls from the authoritative UI Lab graph before timing lowered 3D walls. [#1932](https://github.com/Matysh/houseplan-card/issues/1932)
- List and remove shared-wall openings when merging rooms. Mark openings left without a wall in the plan editor and hide them in 2D and 3D View. [#1948](https://github.com/Matysh/houseplan-card/issues/1948)

- Review every E2E screenshot difference as expected, a bug, disputed or capture noise. A task announces its visual change in the release entry; without an announcement or an owner decision no frame is accepted, and the owner sees only the disputed frames. [#1923](https://github.com/Matysh/houseplan-card/issues/1923)
- Restore the Houseplan tooltip on the drawing color swatch in the background editor. [#1940](https://github.com/Matysh/houseplan-card/issues/1940)

- Keep manual vacuum-map calibration controls clear of the selected device's toolbar. [#1937](https://github.com/Matysh/houseplan-card/issues/1937)
- Keep unfinished color input when Properties switches to the compact panel. [#1939](https://github.com/Matysh/houseplan-card/issues/1939)

- Finish converting a device icon into an LED strip on the first Escape after drawing. [#1934](https://github.com/Matysh/houseplan-card/issues/1934)
- Check every kind of plan object with short independent Home Assistant E2E tests, one action each, including the 3D view; a beta runs the ones whose sources changed, stable runs all. Declare the missing editor actions and the 3D model kind in the DOM contract. [#1922](https://github.com/Matysh/houseplan-card/issues/1922)

## v2.2.0-beta.6 — 2026-12-23

- Run the independent LED light geometry checks directly in the nightly mutation guards. [#1926](https://github.com/Matysh/houseplan-card/issues/1926)

- Require a release entry only from tasks that change the shipped product, finish the bookkeeping of published releases, and handle repaired entries first. [#1927](https://github.com/Matysh/houseplan-card/issues/1927)
- Show the gallery path of every E2E suite after a run, date a new screenshot difference by the release where it appeared, and close the ones left by removed scenarios. [#1925](https://github.com/Matysh/houseplan-card/issues/1925)
- Check every beta with one long Home Assistant E2E journey that builds a home from an empty space and compares the whole stored plan after each step. [#1921](https://github.com/Matysh/houseplan-card/issues/1921)
- Organize editor properties and preview furniture changes live. On narrow screens, show contextual actions without moving the plan. Improve opening selection, wall thickness controls, navigation, and LED strip rendering. [#1924](https://github.com/Matysh/houseplan-card/issues/1924)
- Compare Home Assistant E2E screenshots with explicitly accepted frames after every beta and stable run; keep unreviewed differences in release reports without blocking a release. [#1920](https://github.com/Matysh/houseplan-card/issues/1920)
- Add 59 static 3D catalog models with line icons in the furniture picker and color previews on the plan. [#1918](https://github.com/Matysh/houseplan-card/issues/1918)
- Reduce the per-pixel cost of 3D LED lighting by packing the existing shadow samples into a compact texture. [#1917](https://github.com/Matysh/houseplan-card/issues/1917)

- Remove faint speckles and gaps at the rim of straight descending stairs in 3D. [#1915](https://github.com/Matysh/houseplan-card/issues/1915)
- Remove bright seams around descending stairwells in 3D without hiding the stair treads or the room highlight. [#1913](https://github.com/Matysh/houseplan-card/issues/1913)
- The overlap chooser opens only for two or more selectable objects. Room floors stay out of the list. [#1914](https://github.com/Matysh/houseplan-card/issues/1914)

## v2.2.0-beta.5 — 2026-12-22

- Anchor 3D Zigbee routes to the middle of sloped LED strips and keep their hover target on the tube. [#1909](https://github.com/Matysh/houseplan-card/issues/1909)
- Reuse geometry of unchanged decoration when resolving overlap clicks; keep picking aligned with pan, zoom and rotation. [#1901](https://github.com/Matysh/houseplan-card/issues/1901)
- Remove a redundant full render when starting to drag a backdrop image or pressing elsewhere with no overlap chooser to update. [#1899](https://github.com/Matysh/houseplan-card/issues/1899)
- Make the line-style browser check double-click the rendered line's actual screen position. [#1900](https://github.com/Matysh/houseplan-card/issues/1900)
- Make the device-copy browser check use the active context menu while the old one animates out. [#1902](https://github.com/Matysh/houseplan-card/issues/1902)
- Keep the guide and revealed-device drag fixtures clear of overlapping icons. [#1903](https://github.com/Matysh/houseplan-card/issues/1903)
- Update furniture and inert device landmark witnesses for painted hit targets and tool context menus. [#1904](https://github.com/Matysh/houseplan-card/issues/1904)
- Keep the shadow shader parity test aligned with the distinct LED and point receiver branches. [#1905](https://github.com/Matysh/houseplan-card/issues/1905)
- Use an unobstructed wall hit to verify thickness saves in the standalone editor. [#1906](https://github.com/Matysh/houseplan-card/issues/1906)
- Check the Properties command and choose the cabinet via actual overlapping furniture targets. [#1907](https://github.com/Matysh/houseplan-card/issues/1907)
- Extend the independent properties layout witness to cover LED node elevation controls. [#1908](https://github.com/Matysh/houseplan-card/issues/1908)
- Open line color popovers at their painted screen coordinates in the visual checks. [#1910](https://github.com/Matysh/houseplan-card/issues/1910)
- Update only the three reviewed visual references for hidden LED strips, the wall-node menu, and Zigbee over LED strips. [#1911](https://github.com/Matysh/houseplan-card/issues/1911)

## v2.2.0-beta.4 — 2026-12-21

- Save legacy windows across a continuous wall seam and explain when the opening cannot be attached to a wall. [#1895](https://github.com/Matysh/houseplan-card/issues/1895)
- Straight descending stairs can have a shorter floor opening without changing the flight. [#1839](https://github.com/Matysh/houseplan-card/issues/1839)
- Editors let you select obscured objects from the list under the pointer. Right-click opens commands for the selected object or the active tool. [#1893](https://github.com/Matysh/houseplan-card/issues/1893)
- Set the 3D height of individual LED strip nodes. Tubes and their light follow the slope and respect the floor opening and other obstacles. [#1838](https://github.com/Matysh/houseplan-card/issues/1838)

- Ordinary saves drop an obsolete derived wall list at the shared write boundary without changing real walls, undo or old-plan support. [#1863](https://github.com/Matysh/houseplan-card/issues/1863)

- The plan, editors and diagnostics now share how they read older display, Glow and backdrop settings without changing saved plans. [#1862](https://github.com/Matysh/houseplan-card/issues/1862)

- Python CI uses the Bluetooth dependency declared by its Home Assistant version so backend fixtures load on clean runners. [#1890](https://github.com/Matysh/houseplan-card/issues/1890)

## v2.2.0-beta.3 — 2026-12-21

- Fixed the frame of plans without walls, migrated window dimensions when enabling sections, and artifacts at room fill edges, LED strips and Zigbee links. Restored browser coverage for physical coordinates. [#1883](https://github.com/Matysh/houseplan-card/issues/1883)

- The finish coordinator recognizes duplicate review returns and retries transient GitHub queue reads. [#1889](https://github.com/Matysh/houseplan-card/issues/1889)

- The white floor backing follows the room outline while you resize it. [#1880](https://github.com/Matysh/houseplan-card/issues/1880)

- Header controls keep their position when opening an editor on a two-row layout. [#1876](https://github.com/Matysh/houseplan-card/issues/1876)

- The snap-step selector now uses the same tooltip as the other editor controls. [#1869](https://github.com/Matysh/houseplan-card/issues/1869)

## v2.2.0-beta.2 — 2026-12-20

- Older saved display settings are interpreted consistently in the main view and embedded cards, including while the view loads from its browser cache. [#1861](https://github.com/Matysh/houseplan-card/issues/1861)
- The coordinate write guard now checks TypeScript blocks and request fields regardless of the distance between preparation and dispatch. [#1866](https://github.com/Matysh/houseplan-card/issues/1866)
- Audited legacy plan formats against the published stable sequence and recorded which readers are still required for old files, hosts and upgrades. [#1860](https://github.com/Matysh/houseplan-card/issues/1860)
- Expanded S6 runs locally outside the merge slot by default. Completed reviews requesting changes no longer appear as failed workflows. [#1830](https://github.com/Matysh/houseplan-card/issues/1830)
- Plans from an older integration keep their correct scale in View. The editors become available after updating the House Plan integration. [#1858](https://github.com/Matysh/houseplan-card/issues/1858)
- Junction checks preserve the real lengths of older plans and use the same centimetre thresholds in the app and server. [#1856](https://github.com/Matysh/houseplan-card/issues/1856)
- Editors use a common centimetre coordinate frame. Numeric dimensions and positions stay precise at every snap step. [#1854](https://github.com/Matysh/houseplan-card/issues/1854)
- The panel and dashboard cards preserve icon and hit-area sizes on older and migrated plans, including cached views. [#1855](https://github.com/Matysh/houseplan-card/issues/1855)

- Flat View, 3D, and PDF use consistent plan dimensions, preserving icon, opening, and texture sizes. [#1850](https://github.com/Matysh/houseplan-card/issues/1850)
- Node dragging and editing steps preserve exact positions on new and migrated plans. [#1851](https://github.com/Matysh/houseplan-card/issues/1851)

- Measurements, areas, and calibrations use one centimetre coordinate frame. [#1849](https://github.com/Matysh/houseplan-card/issues/1849)

- If a plan cannot be converted to centimetre coordinates, House Plan keeps the original data for recovery instead of opening it in the new format. [#1848](https://github.com/Matysh/houseplan-card/issues/1848)

- Imported and restored drawings keep their line widths and text sizes when a centimetre-coordinate file omits the legacy grid size. [#1847](https://github.com/Matysh/houseplan-card/issues/1847)

- In Background, set the known distance between two points on a drawing and preview its new size before saving. [#1845](https://github.com/Matysh/houseplan-card/issues/1845)

- Choose a snap step beside zoom in any editor, from 1 mm to 1 m or 1/16 inch to 3 feet. Your preference applies across spaces in this browser. [#1844](https://github.com/Matysh/houseplan-card/issues/1844)

- Spaces no longer require a grid scale. Measurements on the plan, in 3D and in print are independent of display units. [#1843](https://github.com/Matysh/houseplan-card/issues/1843)

- Spaces now use a common centimetre scale, keeping physical dimensions and a backup of the original plan. [#1842](https://github.com/Matysh/houseplan-card/issues/1842)

- Plan now outlines columns, partitions and stairs hidden behind walls. Tap again after a short pause to select the wall behind a column. [#1835](https://github.com/Matysh/houseplan-card/issues/1835)

- Fixed bright borders on lit 3D walls when the shadow map uses reduced depth precision. [#1836](https://github.com/Matysh/houseplan-card/issues/1836)

- Window reveals no longer shimmer when 3D foreground walls are lowered. [#1833](https://github.com/Matysh/houseplan-card/issues/1833)
- Activity and alarm waves follow the marker and its badge without covering adjacent group members. [#1129](https://github.com/Matysh/houseplan-card/issues/1129)

## v2.2.0-beta.1 — 2026-12-17

- Walls, openings, and the active node stay aligned with the rotated plan while dragging. [#1829](https://github.com/Matysh/houseplan-card/issues/1829)
- UI Lab shows stock 3D furniture with materials: `ui-lab:prepare` also prepares the furniture catalog recommended by the checkout, and UI Lab serves it locally. A missing or damaged package is reported with a recovery command. [#1826](https://github.com/Matysh/houseplan-card/issues/1826)

- The browser test now detects overlapping hit areas on corner and side handles of furniture. [#1819](https://github.com/Matysh/houseplan-card/issues/1819)

- The GLB tab recovery browser test allows the cold panel start enough time on the slower GitHub runner; recovery checks keep their limits. [#1827](https://github.com/Matysh/houseplan-card/issues/1827)

- S6 runs the GLB tab recovery browser test without parallel steps, so a loaded runner no longer exceeds the 8 s model deadline. [#1828](https://github.com/Matysh/houseplan-card/issues/1828)

- In 3D, foreground walls can lower to 15 cm after the camera stops: exterior only, or exterior and interior walls that block the view. Junctions of walls with different heights have straight cuts. [#1777](https://github.com/Matysh/houseplan-card/issues/1777)

## v2.1.3 — 2026-12-16

- Descending stairs open into the floor in 3D. Spiral stairs support independent ascent and winding directions (#1787).
- Floors and walls have textured finishes. Furniture and GLB models display material properties (#1792, #1786, #1818).
- Lamp and strip lighting in 3D responds to height and power. Navigation with lights on is faster (#1808, #1814, #1816, #1789).
- Align maps from the built-in Roborock integration manually (#1809).
- Fixed model restoration, pinch zoom and Zigbee arrow thickness. Reduced rendering costs for furniture and outlines (#1791, #1775, #1817, #1784, #1788).

## v2.1.3-beta.4 — 2026-12-16

- In 3D, stairs going down now open into the floor. Spiral stairs can go up or down in either winding direction and use models from the furniture catalog. [#1787](https://github.com/Matysh/houseplan-card/issues/1787)
- The furniture catalog builder detects incorrectly scaled vertex colors that made Monitor and keyboard look black in 3D. [#1818](https://github.com/Matysh/houseplan-card/issues/1818)

- In 3D, Zigbee arrows keep the same thickness relative to device icons at every grid spacing. [#1817](https://github.com/Matysh/houseplan-card/issues/1817)
- Zooming, orbiting and panning a lit 3D plan are faster. Light still fades gradually and shadows retain their softness. [#1816](https://github.com/Matysh/houseplan-card/issues/1816)

## v2.1.3-beta.3 — 2026-12-15

- In 3D, Glow radius now controls light output for lamps and LED strips. Light fades gradually and can reach the floor even when a lamp is higher than its radius. In 2D and Static, the radius still sets the pool size (#1814).

## v2.1.3-beta.2 — 2026-12-15

- When Opus is unavailable, specification, code and pre-beta ship batch reviews can retry once with DeepSeek V4 Pro. The report identifies the reason and the reviewer (#1812).

- Fixed the opening drag cancellation test to verify that the editor ignores only the trailing click and opens properties on the next double-click (#1810).

- Vacuum settings now accept maps from the built-in Roborock integration for manual alignment. Position and path depend on the data supplied by the robot (#1809).

- In 3D, light from lamps and LED strips now fades with height. In Auto, both emit at the wall cut. Short-range strips may no longer light the floor (#1808).

## v2.1.3-beta.1 — 2026-12-14

- In 3D, floors now show wood grain and walls have a matte plaster finish in the existing plan colours (#1792).
- Turning off the last light in 3D no longer recompiles surface shaders. Supported browsers also prepare lighting for the first switch-on in the background (#1789).
- Repeated parts of catalog furniture now need fewer draw calls in 3D (#1788).
- Restoring the 3D panel during a Home Assistant reconnect now waits for imported models and catalog furniture before showing the floor (#1791).
- In 3D, catalog furniture and uploaded GLB models now show surface relief, gloss and metallic properties from the file (#1786).
- Adding furniture no longer forces all device outlines into separate 3D draws when the shared vertex buffer fills up (#1784).
- In the 3D overview, pinch zoom now follows the distance between your fingers in both directions (#1775).
- Restore mutation coverage for the space deletion warning staying visible while settings scroll (#1774).

## v2.1.2 — 2026-12-12

- Set a static or animated background up to 10 MiB for each space, optionally choose different images for day, sunset, night and dawn, and reuse uploads from the gallery (#1745, #1766).
- Furniture and imported 3D models rise to a suitable support when placed or moved. Height stays editable. The catalog adds a monitor-and-keyboard setup and a staircase with a top landing, and TV diagonals are set in inches (#1769).
- About shows the active and recommended furniture catalog, checks for updates without changing the automatic-update setting, and installs the separate catalog ZIP offline (#1768, #1770).
- Reuse prepared furniture geometry and reduce WebGL work. Switching floors no longer makes the plan editor wait for wall-node preparation (#1742, #1747, #1750, #1755).
- Center 3D lock icons over door openings and keep closed curtains on the correct side of the glass. Fix flicker where models or room fills meet the floor and keep room gestures available over non-interactive geometry (#1736, #1748, #1753, #1756, #1762).
- Select furniture by clicking inside its outline. When creating a space, the default name is selected for editing and the saved status appears only after the first save (#1752, #1757, #1764).
- Update the public documentation and quick-start instructions, including how to start with an AI agent connected through MCP, and avoid Home Assistant device registry deprecation warnings (#1740, #1741, #1743, #1749).

## v2.1.2-beta.4 — 2026-12-12

- Upload animated or static space backgrounds up to 10 MiB and reuse them from the gallery (#1766).

- Furniture and imported 3D models can land at tabletop height as you place or move them. The updated catalog adds a desktop computer without a tower, clearer categories and thumbnails, and TV sizing by diagonal in inches (#1769).

- Download the recommended furniture catalog separately and install it from ZIP in About, even if Home Assistant is offline (#1770).

- Show furniture catalog status and the recommended version in About. Administrators can check for updates without changing the automatic-update setting (#1768).

- Register the furniture catalog controls in About as internal `data-hp` hooks and run the hook inventory check for every changed source that renders hooks, so the nightly test-sensitivity check passes again (#1771).

## v2.1.2-beta.3 — 2026-12-11

- Refresh the 39 reviewed stable visuals for 3D floor contacts and the new-space dialog; leave all other baselines intact (#1765).

- Do not show “All changes saved” before a new space has been created (#1764).

- Verify separately that a new space can use the default name and that cancelling a clean draft needs no discard confirmation (#1763).

- Check the wall-node editor's static dependencies without allowing unrelated lazy chunks (#1760).
- Target the actual furniture outline in browser tests that exercise clicking on its stroke (#1761).
- Keep 3D room gestures through non-interactive scenery while still giving device and door-lock controls priority (#1762).

## v2.1.2-beta.2 — 2026-12-10

- Explain how to start a floor plan with an AI agent connected through MCP in both READMEs (#1743).
- Wait for the retried save in the room appearance browser check, so the deliberately refused write no longer fails the clean mutation guard (#1758).
- Open new spaces with a selected default name, and show a required-field error only after leaving the name empty (#1757).
- Keep 3D room tint and floor overlays from flickering over low furniture and imported models (#1756).
- Draw 3D device bodies and outlines in fewer GPU commands without changing their appearance or hit targets (#1755).
- Reuse prepared 3D catalog geometry and the WebGL renderer for imported model previews (#1747).

## v2.1.2-beta.1 — 2026-12-10

- Refresh houseplan.tech through v2.1.1, document the standalone editor and MCP drafts, restore the Russian URL alias, and record manual stable-site maintenance (#1741).

- Keep the base of floor-level 3D models from flickering against the floor when the camera turns (#1753).
- Select furniture in the Background editor by clicking inside its outline as well as on its edges (#1752).
- 3D door locks use raised badges centred along their openings at the wall-cut height. (#1748)

- Record the paired Flat floor-switch measurements and confirm that Flat catalog furniture does not start 3D rendering (#1742).

- Start the transition into the Plan editor without waiting for wall-node preparation after switching floors (#1750).
- Set a background image for each space, with one file for all day or separate files for day, dusk, night, and dawn (#1745).

- Document WebGL 2, the hardware recommended for 3D, and how to switch to 2D (#1749).
- Move the AI floor draft workflow and dialogs out of the main card without changing how they work (#1744).
- Restore the static DOM contract check for the AI floor dialogs, railing selector and finish color control (#1751).

- Avoid Home Assistant device registry deprecation warnings during radar validation and import preview (#1740).
- Keep unreleased entries separate from the published changelog when returning a stable or hotfix release to dev (#1738).

- Draw closed blinds on fixed 3D window sashes on the same side of the glass as the other sashes. (#1736)

- Declare the Home Assistant requirement in three backend test modules so the nightly backend quality check passes again (#1734).

- Check the Git committer before finish enters the queue, abort a failed task-branch rebase, pause between contended queue writes and select the backend hygiene check for changed backend test modules (#1737).

- Stop tracking the generated demo icon map, so browser preparation no longer leaves the checkout dirty; UI Lab builds the map from sources on request (#1739).

## v2.1.1 — 2026-12-09

- The catalog has 92 entries with 2D views and 3D models, part finishes, configurable handrail sides, and two showroom floors. Installed models remain available while catalog updates download (#1714, #1716).
- An MCP agent can draft floors and propose changes to an existing plan for preview and confirmation in House Plan (#1708, #1710, #1713, #1718).
- Furniture models and shaders prepare in parallel, and model files are reused from the browser cache. 3D rendering and model loading recover after returning to the dashboard tab (#1719, #1720, #1721, #1722, #1723, #1725).
- Room names and readings can use a configurable height. Outlines account for device height above low walls (#1727, #1729).
- 3D light crosses low partitions and illuminates their top faces. Wall cuts above doors stay uniform, and catalog furniture shadows retain gaps in the model (#1726, #1731, #1732).
- Editors use measured canvas geometry for walls, decor, openings, and selection handles. Room hover highlighting respects its configured color (#1707, #1709, #1711, #1712).

## v2.1.1-beta.4 — 2026-12-09

- Catalog furniture casts 3D lamp and sun shadows through its large gaps, instead of blocking light with its entire bounding box. (#1732)

- In 3D, light reaches the next room over a low wall and illuminates its top. The wall cut above a door stays uniform. (#1731)

- Set the height of room names and readings above the floor in each space's 3D settings (#1729).

## v2.1.1-beta.3 — 2026-12-09

- Keep detached dashboard cards from restarting furniture catalog reads and resume catalog loading when the card returns. (#1725)
- Let light clear low 3D partitions while retaining their physical shadow, and illuminate their upper faces (#1726).
- Use a free 3D device outline above a low wall, retaining wall-contact outlines where their vertical ranges overlap (#1727).

## v2.1.1-beta.2 — 2026-12-08

- Retry catalog furniture that temporarily failed to load when returning to the tab or reconnecting to Home Assistant (#1721).
- Compile common 3D shaders while catalog models load to show the first live frame sooner (#1723).
- Draw the first live 3D view sooner by combining asynchronous device icon updates into one frame (#1722).
- Show ready catalog furniture models in the first live 3D frame and reuse cached GLB files when reopening the plan (#1720).
- Fix a 3D freeze with catalog furniture when returning to a Home Assistant dashboard view (#1719).
- Give MCP floor preview and save notifications their translation identifiers (#1718).

## v2.1.1-beta.1 — 2026-12-07

- Check the new furniture catalog immediately after upgrading and keep the installed catalog available during the download (#1716).
- Add detailed 2D and 3D furniture and holiday decor, editable finishes per part, and handrail controls for stairs. Two showroom floors can be imported for a preview (#1714).
- Review and apply AI-proposed edits to a saved floor through MCP (#1713).
- Reuse measured viewport sizes and the resolved room hover color when drawing the plan (#1712).

- Use the measured plan size to draw walls, decor and edit handles without forcing a layout (#1709).
- Reuse the measured canvas size and screen coordinates when editing openings or drawing selection handles (#1711).
- Keep skylight editing handles at a consistent screen size when resizing the plan, without forcing a layout during rendering (#1707).
- Draft a new editable floor with an AI agent via Home Assistant MCP or ha-mcp, then review and import it in House Plan (#1708).
- Connected AI agents can read the floor-drawing skill through MCP (#1710).

## v2.1.0 — 2026-12-07

- Orbit and zoom freely in 3D. Rotation controls return smoothly to preset views, and repeating Fit all in an editor restores the previous view (#1650, #1687, #1688, #1692).
- Combine windows and doors in one opening, set individual wall heights, open gates upwards, and add a stepped cut below stairs (#1653, #1659, #1661, #1662, #1669).
- Built-in furniture gets 3D models and top views. Opaque geometry covers devices behind it, and floor decoration images look sharper at intermediate zoom (#1618, #1689, #1703).
- Reduce work when starting or moving 3D, updating devices, and switching lights. A WebGL startup failure leaves an interactive 2D plan with a retry control (#1663, #1686, #1700).
- Restore a complete 3D frame when returning to the tab or reconnecting to Home Assistant. Reload imported models after temporary failures and explain why GLB uploads were refused (#1658, #1673, #1677, #1691, #1695).
- Fix joints at openings, low-angle sunlight shadows, and compatibility with Mali shadow shaders. Show opening attachment warnings in the opening settings (#1660, #1668, #1670, #1672).
- Render Zigbee connections as 3D arrows for the device under the pointer after the camera moves. Keep child-channel actions and diagnostics tied to their physical device. Vacuum routes stay on the floor as the camera moves (#1650, #1665, #1678, #1704).
- Preserve device placements as static icons when copying a floor. Importing a floor preserves Home Assistant areas already used by existing rooms (#1680, #1681).
- Update 3D browser checks, visual baselines, and scheduled motion and selector checks (#1666, #1676, #1679, #1683, #1690, #1694, #1698, #1699).

## v2.1.0-beta.7 — 2026-12-07

- In 3D, opaque built-in furniture and imported models hide the parts of devices behind them (#1703).
- In 3D, Zigbee links follow the device under the pointer as the camera moves. Links are drawn as cylinders and cones in the scene. (#1704)

## v2.1.0-beta.6 — 2026-12-06

- Explain why a custom GLB upload was refused and what to change before trying again (#1695).
- Update release checks for furniture fallback contours and for the WebGL camera's visible overlays and settled hit targets (#1698, #1699).
- Keep extreme vacuum routes from overloading the browser when viewed in free-camera 3D (#1700).

## v2.1.0-beta.5 — 2026-12-06

- Fit the whole plan with a double-click or double-tap on empty editor canvas; repeat the fit gesture to restore the previous 3D view (#1687, #1688).

- Move the 3D camera smoothly when fitting the whole plan (#1692).
- Restore imported GLB models after returning to a tab or reconnecting to Home Assistant when loading was temporarily interrupted (#1691).
- Align the nightly smooth zoom check with the one camera paint per frame introduced for 3D navigation (#1690).
- Replace the built-in furniture appearance with a separate catalog of 3D models and 2D top views. Existing placements and dimensions are preserved (#1689).

- Sharpen floor decor images in 3D at intermediate zoom levels (#1618).

- Make 3D navigation and live updates lighter, reuse light and shadow work, and reduce furniture draw calls without lowering render quality (#1686).
- Restore the stable smoke check for 3D panel recovery and cover its first-frame barrier (#1683).
- Scope room-label hit targets during camera movement to 3D View, and inventory the furniture benchmark fixture (#1694).

## v2.1.0-beta.4 — 2026-12-05

- Keep real devices on their original floor when adding a backup space that uses the same Home Assistant areas (#1681).
- Optionally copy a floor's devices as static virtual icons at their existing positions. Keep resolved MDI icons in current-space exports for static import copies (#1680).
- Restore the nightly selector inventory check by registering two existing internal hooks (#1679).
- Restore a recreated Home Assistant panel as one complete 3D frame from cache, then update it in place when the connection returns (#1677).
- Keep the selected channel on existing markers when Home Assistant splits a device, and share the parent radio's Zigbee signal and links across its channels (#1678).
- Update four stable browser checks and 25 approved 3D visual references from the 2.1.0-beta.3 audit (#1676).

## v2.1.0-beta.3 — 2026-12-04

- Smooth the striped edge of sunlight on the floor by a door when the sun is low in 3D (#1672).
- Reveal the complete 3D plan together when Home Assistant replaces its connection during a tab resume (#1673).
- In 3D, open passages meet the adjoining wall when the gap rounds to 0.000 m. Lintels and jambs at real piers remain visible (#1668).

## v2.1.0-beta.2 — 2026-12-04

- Create a balcony block as a single opening: combine fixed windows, opening windows and doors, set individual widths or use Auto, and reorder sections without losing their bindings (#1669).

- Avoid a shader construct rejected by some Mali GPUs when lighting first adds shadows in 3D; keep the same shadow appearance and include driver diagnostics on failure. (#1670)

- Fix false jamb stripes where an open passage meets an adjoining wall in 3D (#1668).
- Fade Zigbee connections out while the 3D plan rotates and restore them at the new positions once the camera settles. (#1665)
- Keep LED strips interactive and their Zigbee routes aligned during free 3D navigation (#1650).
- Draw visible Zigbee readings above overlapping room captions in 3D (#1132, #1650).
- Keep vacuum trails aligned with the floor and the robot while moving the free 3D camera (#1650).
- Keep room labels easy to tap in 3D and preserve the fixed camera when fitting a room (#1650).
- Update the 3D browser checks to use the rendered WebGL frame and test the camera after remounting the scene (#1666).

## v2.1.0-beta.1 — 2026-12-04

- Allocate WebGL stencil and shadows on demand. Recover from graphics startup failures in interactive 2D with an explicit 3D retry. (#1663)
- Show wall binding details in opening settings only when the host is missing or the opening is too close to an end (#1660).
- Add a stepped open underside for straight ascending stairs in WebGL 3D. Configure it in Properties or the stair dialog (#1653).
- Show which GLB models were skipped on the current floor and why, with a specific warning when only the 2D preview fails (#1658).
- Sliding gates can lift vertically. The open gate leaves a clear opening in 2D and 3D. (#1662)
- Set a separate 3D height for any room wall segment or independent wall (#1661).
- Make gates and open passages reach the full 3D wall cut by default, with an optional fixed height (#1659).
- Orbit, pan and move through the 3D plan, return smoothly to a preset, and set device height using the actual wall cut of its floor (#1650).

## v2.0.1 — 2026-12-03

- Add skylights, GLB import, and height settings for stairs, furniture, and wall cuts (#934, #1627, #1629, #1644).
- Improve WebGL lighting. Sunlight and point lights cast shadows from plan geometry, and opening settings are available from the context menu (#1631, #1635).
- Switch 2D and 3D from the toolbar with smoother transitions, and set default window, sill, and door heights per space (#1649).
- Retain the complete 3D frame during Home Assistant reconnects. Restore text decor handles and wait for a complete frame when opening a floor with stairs (#1642, #1647).
- Align browser checks with the compact toolbar and 3D transitions, and update 31 approved visual references (#1655).
- Keep the 3D solar isolation test on visible floor pixels rather than a window reveal (#1654).

## v2.0.1-beta.4 — 2026-12-02

- Add the 3D toolbar switch, smooth 2D and 3D handoffs, per-floor opening defaults and more stable opening lighting and shadows (#1649).

- Prioritize first merge comments over older milestone retries in the coordinator (#1648).

- Restore the resize and rotation handles for text decorations and wait for the complete 3D frame when opening a floor with stairs. Update the browser checks and 37 approved visual references (#1647).

## v2.0.1-beta.3 — 2026-12-01

- Keep the complete 3D plan visible during HA reconnect and restore discarded tabs as one complete scene (#1642).

- Improve 3D model lighting, floor loading, wall openings and room zoom. Set stair height, resize or rotate decor, and keep settings navigation in place when scrolling (#1644).

- Restore mutation checks for the first 3D frame and the native body and floor shadow of offline devices (#1645).
- Preserve stable test identifiers for skylight placement and drag warnings (#1641).

## v2.0.1-beta.2 — 2026-11-30

- Place and edit room skylights on the 2D and WebGL 3D plan (#934).
- Import and place custom GLB models from the decor editor (#1627).
- Set the wall cut, opening dimensions and furniture elevations in 3D (#1629).
- In 3D, sunlight and point lights cast shadows from plan geometry (#1631).
- Open and change opening settings from the context menu. Overlapping devices and shadows render consistently in 3D (#1635).

## v2.0.1-beta.1 — 2026-11-29

- Restore the nightly mutation witnesses for Optimize preview ownership, Zigbee routes over 3D devices, and Flat View with hidden borders (#1634).

- Update the reviewed visual reference for the 3D room outline (#1633).
- In 3D, detect room hover at the wall cut and highlight the upper inner edges of the selected room (#1632).
- Refresh the House Plan 2.0.0 guide and clarify the 3D rendering documentation (#1628).

## v2.0.0 — 2026-11-28

- Stable release of the new WebGL 3D floor plan, promoted from the published v2.0.0-beta.5 without product changes.
- The complete release-line changes are listed below.

## v2.0.0-beta.5 — 2026-11-28

- Do not render a second flat outline under 3D furniture while loading the plan (#1620).
- Align browser regression assertions and seven reviewed visual baselines with the current 3D and settings UI.

## v2.0.0-beta.4 — 2026-11-28

- Keep uploaded decor images sharp when zooming in on the 3D plan (#1618).
- In 3D, LED light on the floor and walls follows the strip's configured height. Auto keeps the previous lighting (#1617).

- Compare release performance against a same-host build of the preceding stable tag (#1592).
- Report the canonical release size separately from compressed transport copies (#1593).

## v2.0.0-beta.3 — 2026-11-28

- Preserve partition openings when adding a space triggers migration to plan model 11 (#1611).
- The compact header menu shows an accent border on the item reached by keyboard. (#1614)
- Speed up first editor entry and repeated floor switches in View with the editor loaded. (#1595)
- Bound routine S6 by track, choose contract-specific witnesses, and verify expanded checks against the current candidate (#1613).

- Restore the 1.83.1 hotfix entry and document bundled frontend licenses. [#1597](https://github.com/Matysh/houseplan-card/issues/1597)
- Replace legacy SVG isometric benchmarks with diagnostic WebGL canvas/mesh, camera, light fade, GPU timer and heap measurements; report software rendering explicitly (#1599).
- Define shared-core and archive compatibility, test native 1.86.0/1.86.1 archives in installed packages, and reject mismatched wheel/HA/standalone versions at publication (#1600).
- Enabled TypeScript noImplicitAny and restored addressed Ruff/mypy checks for changed backend sources, without count ratchets or checks on documentation-only tasks (#1603).
- Remove the stale tracked frontend snapshot; installable HACS/release ZIPs keep using the verified build, and local frontend output stays ignored (#1598).

- Reduce the Home Assistant installer size by using its built-in MDI catalog (#1594).
- Document the WebGL 2 requirement for 3D view and the 2D fallback in both READMEs (#1591).
- Set device and LED strip height in 3D, use tilted perspective in all eight views, and highlight context menu rows with background only (#1608).
- Keep the moving robot vacuum marker on the floor in 3D, independently of the dock's height (#1612).
- Keep the last complete 3D floor on screen through a temporary graphics interruption, and show a new frame only once its layers are ready (#1609).
- Extract the lazy 3D host lifecycle and mode transition presentation from the main card (#1604).
- Recheck live write access before saving device positions or publishing attachments, and keep cancelled file operations from leaving partial copies (#1605).
- Device markers request light haptic feedback in the Home Assistant Companion App after a successful toggle or run action (#1607).
- The floor stays in place while the summary loads the total room area. (#1590)
- Let users save the suggested Home Assistant floor name without edits and return to normal space creation after skipping every floor (#1589).
- Keep the wall footprint at its settled colour throughout a warm 3D floor switch with translucent walls (#1587).
- Verify browser-test timeout escalation with a real child process rather than checking the runner's source text (#1615).

## v2.0.0-beta.2 — 2026-11-26

- Home Assistant automations can show and clear Attention and Alarm signals for devices or entities placed on the plan. An open plan restores active signals after reconnecting or restarting HA (#1001).
- In WebGL 3D, sunlight from windows stays on the floor and has soft edges. Lamps and LED strips continue to light walls (#1580).
- Restore the dialog focus handoff check in mutation testing (#1581). Check the merge result when automatically returning an exact published tag to dev (#1583).

## v2.0.0-beta.1 — 2026-11-26

- Use native WebGL for the volumetric plan: physical wall, opening, furniture and device depth, with lights on floors and walls. Keep the existing 2D editors and flat SVG export (#1514, #1566, #1567).
- Reveal a cold floor only after its complete frame is ready, with loading feedback while it is being prepared (#1579).
- Save room-label positions and scale in the standalone editor using point-level conflict detection and observable save outcomes (#1563).
- Test maintenance: run the nightly wall-node parity guard as a Python module with its compiled fixture dependencies (#1564).
- Keep 3D geometry in sync with labels and devices during pan and zoom, and restore fine edges, wall-base hatching, translucent stairs and soft contact shadows (#1566).
- Blend transparent walls and furniture in depth order so a wall behind a cabinet no longer darkens part of its face (#1568).
- Refine 3D walls, thresholds and translucent furniture, keep device symbols sharp at high zoom, and let lamps and LED strips light nearby walls as well as the floor (#1567).
- Remove competing wall and jamb faces that could flicker when zooming in WebGL 3D (#1569).
- Keep the outline of straight stair treads without diagonals from the mesh in WebGL 3D (#1576).
- Keep Zigbee routes behind device cores and restore marker clicks when returning from 3D to Flat (#1573).
- Keep the correct side padding on WebGL 3D value badges (#1575).
- Keep stair-arrival and marker hover feedback visible in 3D, respect forced-colour palettes, and reuse the resolved background colour on warm floor switches (#1570).
- Restore the inset room highlight and its opening gaps when hovering in WebGL 3D (#1571).
- Remove artificial strips of brighter light over door jambs in WebGL 3D (#1577).
- Show confirmed unavailable devices with the same dimmed appearance in WebGL 3D as in the flat view (#1572).
- Reuse the full 3D floor preview with furniture across phone and desktop viewports (#1574).
- Keep diagonal floor shadows smooth while zooming the WebGL 3D view (#1578).

## v1.86.1 — 2026-11-25

- Promote v1.86.1-beta.10 to stable. Includes prepared floor previews, independent screen profiles, straight-on 2.5D views and translucent masonry with depth-sorted interior corners (#1515, #1516, #1518, #1520, #1522, #1526, #1560).
- Preserve wall-base continuity beneath windows, doorway gaps and the floor shadow, and fix the first Optimize Plans preview after saving a new plan (#1549, #1555).
- Deliver the checked standalone editor and plan-core wheel separately from the HACS ZIP (#1465).

## v1.86.1-beta.10 — 2026-11-25

- Show thin interior corner lines through transparent 2.5D walls while preserving their depth and the existing wall paint (#1560).

- Test maintenance: update the reviewed 2.5D wall-base references and remove timing races from light fade and warm floor switching checks (#1557, #1558, #1559).

## v1.86.1-beta.9 — 2026-11-25

- Keep the full wall base beneath windows in 2.5D, preserve doorway gaps and soft shadows, and remove false seams beside furniture and during zoom or pan (#1555).

- UI Lab: store sessions in IndexedDB without exhausting localStorage and start with the approved two-floor demonstration plan (#1554).

- Tests: catch lost converter retries and dropped updates on reused Home Assistant snapshots (#1552).

## v1.86.1-beta.8 — 2026-11-24

- Fix the first Optimize Plans preview after saving a new plan (#1549).
- Wait for rendered browser test fixtures and isolate the summary timing check (#1549, #1550, #1551).

## v1.86.1-beta.7 — 2026-11-24

- Show one loading status when opening a plan and fade the live plan over a compatible browser/server preview or the canvas background (#1545).

- Reuse unchanged floor shadow, device body and glass masks in 2.5D (#1546).

## v1.86.1-beta.6 — 2026-11-24

- Remove the remaining diagonal seams around door hardware in oblique 2.5D views (#1543).
- Keep the outline snug around wide standalone value tiles when rotating the 2.5D plan (#1542).

- Remove internal seams from clipped window panes, frames, sills and door leaves in 2.5D (#1541).
- Keep wall-mounted devices visible when the 2.5D plan remounts at a different device size (#1540).
- Keep Glow and LED fields connected through the final frame of their fade-out (#1540).

## v1.86.1-beta.5 — 2026-11-23

- Keep shared device outlines aligned with walls and turn value capsules with their text in all 2.5D views (#1538).
- Keep the ends of wall-mounted device outlines vertical at the wall cut in straight-on 2.5D views (#1534, #1537).
- Keep Zigbee signal readings legible when a wall cuts across a device body in 2.5D (#1536).
- Restore smooth switching of light sources in straight-on 2.5D views (#1533).

## v1.86.1-beta.4 — 2026-11-23

- Resolve crossing door and wall surfaces with perspective-correct depth in straight-on 2.5D views (#1528).
- Keep window panes behind opaque upper wall cuts in straight-on 2.5D views (#1529).
- Hide the portions of 2.5D device bodies and glass outlines occluded by opaque upper wall cuts (#1530).
- Align shared device outlines with their markers in perspective 2.5D views (#1531).
- Keep plan input locked throughout rotation and avoid refreshing the startup preview when a read-only external screen receives a profile update (#1525).

## v1.86.1-beta.3 — 2026-11-23

- The four straight-on 2.5D views add a subtle perspective while keeping wall edges vertical. [#1526](https://github.com/Matysh/houseplan-card/issues/1526)
- Keep plan input locked throughout the rotation animation, and avoid refreshing startup proof when a read-only external screen receives a live profile update (#1525).

## v1.86.1-beta.2 — 2026-11-22

- A prepared floor preview, including furniture, can appear on the first open in a fresh browser after the same Home Assistant account has viewed the plan (#1522).

## v1.86.1-beta.1 — 2026-11-22

- End stalled floor preparation with a retryable error instead of leaving “Updating plan” on screen (#1521).
- On a repeat open, Flat and 2.5D can show a matching, verified static SVG before live devices and lighting are ready; progress stays in the upper-left corner of the plan (#1520).
- Opt in to translucent 2.5D walls per space while keeping the default opaque masonry (#1518).
- Move the room caption color to Names and readings, above Font sizes, with immediate preview while editing (#1519).
- Configure independent plan views and rotation for full dashboard cards and external screens, with 45° steps in 2.5D (#1516).
- Keep device wall anchors and groups when changing individual or per-screen icon sizes, with an explanation where the requested size cannot fit (#1517).
- Place a freestanding TV on a TV cabinet from the Background editor. The stand rests on the cabinet in 2.5D and moves with it (#1511).
- 2.5D plan rotation adds four straight-on views between the existing diagonal views and rounds to a clockwise quarter when returning to Flat. (#1515)
- Device settings: repair room-proved stale space references on writes and Optimize without relocating saved devices; explain invalid drafts across settings tabs. (#1512)
- Advance the release cycle during stable return to dev and refuse automatic assignment to closed milestones (#1510).
- Preserve window sunlight and its solar fade during 2.5D light-source transitions (#1509).
- Publish a checked wheel and standalone editor ZIP for the website with ordinary stable releases, separate from the HACS package (#1465).

## v1.86.0 — 2026-11-21

- Promote the verified 1.86.0 beta line to stable, including the Zigbee check for an unplaced coordinator (#1503), camera-depth order for icons and value badges, and visual references for all four 2.5D rotations (#1504).

## v1.86.0-beta.4 — 2026-11-21

- In 2.5D, icons and their value badges overlap in camera-depth order at every plan rotation (#1504).
- Stabilize the Zigbee hover check for a coordinator that is not placed on the plan (#1503).

## v1.86.0-beta.3 — 2026-11-20

- Add directional masonry shading and thin visible floor contacts and wall ridges in 2.5D. Wall-fill opacity now tints opaque white masonry without filling openings or changing Flat (#1495).
- Keep the zoom badge hidden when the fitted plan rounds to 100% in mobile editors (#1499).
- Align cold 2.5D and pan smokes with the current camera, isolate device pixel measurements from the plan background, and wait for the floor before checking restored room labels (#1496, #1497, #1498).
- Update the reviewed stable visual references and capture the four 2.5D material comparisons on independent pages (#1500, #1501).

## v1.86.0-beta.2 — 2026-11-20

- Blend the final 2.5D zoom bitmap into the exact SVG over 200 ms after the SVG is ready (#1493).
- Keep 2.5D wall cuts opaque. The wall hatch opacity blends the cut colour with white (#1491).
- Keep the day/night background during floor preparation and omit the simplified 2.5D loading silhouette while retaining cached geometry and camera hints (#1490).
- Keep window sunlight visible during 2.5D zoom and release the geometry scaling hint when the camera settles (#1489).
- Restore coverage for duplicate SVG material definitions and double projection of vacuum trails (#1492).

## v1.86.0-beta.1 — 2026-11-20

- Keep unrelated HA theme tokens outside the 2.5D raster so malformed CSS values cannot swallow wall colours, opacity and opening materials during zoom (#1486).
- Smooth 2.5D wheel zoom with background scene frames and an overview image for newly revealed edges. Restore the exact plan when the gesture ends (#1485).
- Keep device markers aligned and at the right scale throughout transitions between View and the plan, device and background editors (#1484).
- Restore the correct floor appearance and wall handles when entering or leaving the Plan editor while the camera updates (#1483).
- Keep the 2.5D zoom-out raster through delayed wheel events on large displays and avoid a duplicate camera update at settlement (#1481).
- Keep shared 2.5D device glass outside individual body-occlusion masks, avoiding cropped rims and panes across zoom levels while retaining wall depth, virtual dashes and Flat markup (#1482).
- Preserve 2.5D wall and opening materials during zoom and use the raster pixels for visible plan geometry (#1480).

## v1.85.3-beta.3 — 2026-11-20

- Reuse the painted 2.5D plan during pan and zoom, with SVG floor shadows and a shared lighting fade (#1478).
- Round each exposed corner of a shared device outline to suit its icon size in 2D and 2.5D (#1477).
- Preview the saved swing-door position when rebinding an opening to a replacement wall (#1476).
- Place swing doors at the opening-side wall face by default in Flat and 2.5D. Door properties can also fix either face or the centre. The sliding-door placement labels match its existing panel locations (#1475).
- Repair the nightly render/layout AST guard to recognize the room-label directive's explicit post-render measurements without exempting synchronous render/update reads or pure ISO helpers; retain the existing mutation witnesses (#1473).
- Bring the accepted 2.5D View into the product: raised devices, labels, LEDs and locks; two readable glyph orientations, floor-masked shadows, shared stair/furniture material, vertical wall lighting and separate opening accents with backup support (#1474).
- Defer cold projection fitting and saved-zoom restoration until both stage dimensions are measured, keeping the first cached 2.5D frame aligned with HTML devices and labels without a wheel/fit workaround (#1469).
- Reduce 2.5D paint/raster work with label-sized wall masks and isolated, silhouette-clipped furniture lighting instead of repeated light-pattern tiles; retain the accepted projection, text, occlusion, light and native interactions (#1470).

## v1.85.3-beta.2 — 2026-11-19

- Capture the reviewed ISO hover raster scene in its own browser, preventing preceding SVG-mask paint history from changing room-label pixels; keep the accepted PNG, semantic assertions and pixel tolerances unchanged (#1451).
- Judge the retained dense ISO golden scenes against the accepted floor-aligned marker plane, retaining finite-coordinate, no-nudge and missing-overlay negative controls; remove only the superseded wall-top lift oracle (#1451).
- Await actual live/empty surfaces in golden and performance fixtures; accept worker/cache ISO geometry only with ready painted masonry rather than mandatory main-thread builds. Keep pending/inert negative controls and measure floor switches through readiness (#1467).

- Restore five nightly mutation witnesses for stale authority, queued subscriptions, autofocus, prepared-cache eviction and Line input; run seven smaller nightly parts over a week with the same time limit (#1466).
- Integrate the accepted angled 2.5D presentation into ordinary View: shared main/worker camera, refined masonry and openings, 60 matching volume models, occlusion-aware live overlays and safe complete Flat fallback. Persist desk/computer links through history, copies, plan-only/full/house transfer and top-view printing, with an optional older-writer fence (#1451).

- Add a separate writer-only whole-house plan ZIP: all floors, scoped stairs and image bytes append atomically without devices/HA bindings, target orphan repair or global-setting replacement; share projection/commands with standalone hosts and retain old JSON/full-backup contracts (#1464).

- Share plan command, content/upload and preview/staging orchestration between HA and standalone hosts; prepare a self-contained Python wheel/sdist and adapter conformance suite without changing saved formats or publishing a service (#1460).
- Add local offline IFC2x3/IFC4 conversion for architectural Archicad/Revit plans, with storey selection, editable walls/rooms/openings, previews and explicit loss reports; keep KOMPAS compatibility separately unconfirmed (#1458).
- Restore nightly witnesses for full-LRU union build accounting during Resize and right-button consumption at the node editor boundary; retain prepared-floor restores and the stage's no-pan guard, update the browser inventory and wait for active-floor readiness in touch/kiosk and cold-View smokes (#1457).
- Restore the nightly junction parity module entry without PYTHONPATH and compose final diagnostic source maps for the isolated floor Worker, including generated asset URLs (#1456).
- Restore nightly mutation witnesses: prepare compiled fixtures reached through browser helper imports and model both independent late-HA recovery paths, and verify missing-contact gate paint (#1455).
- Reuse scoped persistent floor geometry and prepare cache misses in a module worker; keep passive architectural previews separate from current devices, opening states and fresh-server readiness (#1454).
- Mark the 2.5D option as under development with a visible rendering-quality note in all supported languages (#1450).
- Add a room context menu in Plan for settings, Resize, Split, Merge and deletion, plus a Delete room button in room settings using the existing wall-retention choices (#1453).

## v1.85.3-beta.1 — 2026-11-15

- Align closed-door Glow with the actual selected Iso leaf face inside its bounded wall slot; preserve Flat symbols, shared masonry, camera invariance and Sun (#1449).
- Restore integration display names in device previews through a lazy read-only metadata reader; keep transport out of the plan projection and isolate cached metadata by HA user/role (#1446).
- Compare a confirmed Windows power scheme by its single GUID, retaining raw observations, strict runtime/host conditions and existing measurement thresholds; keep its self-contained package-test reader build-free (#1448).
- Keep source-picker choice rows and checkmarks at their original positions when reserving the single 1px border, including disabled states (#1447).
- Refresh the RU/EN user guides with 24 current screenshots per language, paragraph indents and clearer, friendlier explanations; retain documented behavior, examples and anchors (#1445).
- Update the native keyboard-focus oracle to the approved single accent border; retain real Tab traversal, focus and activation (#1441).
- Wait for actual version-banner paint in its browser smoke instead of assuming two animation frames suffice under load; retain all recovery and geometry checks (#1442).

- Keep the summary weather smoke on its real synthetic config events, CAS and Save ACK; verify all locale/layout title cases through accepted server documents (#1443).
- Publish the synthetic HA transport before opening saved-plan dialogs in picker smoke fixtures; retain list geometry and file-management assertions (#1439).
- Keep context-menu width unchanged when reserving the single 1px border, including touch rows (#1444).
- Assert the approved single accent border in native button-hover oracles instead of retired inset/outer shadows; retain geometry, themes and surface shadows (#1440).
- Restore the stored wall contour on Resize cancellation after a full HA metadata frame; retain isolated preview rendering and warm geometry caches (#1436).
- Restore HA-formatted smart-home values and localized binary alert labels through a read-only HA enrichment, retaining raw models, unit deduplication and the narrow PlanHost presentation bridge (#1437).
- Restore enlarged kiosk cameras against the first real stage after document reload, avoiding the plan-aspect fallback during cold authority adoption (#1438).
- Use the real core schema and product-owned live subscription in infinite-canvas/layout smoke fixtures (#1434).
- Keep passive installation/converter information visible when HA metadata is present but the integration transport is unavailable; dispatch remains unavailable (#1435).
- Preserve borderless button footprints when reserving the single focus border, preventing extra editor toolbar wrapping (#1431).
- Align cold View and authority smoke fixtures with canonical line coordinates and the PlanHost subscription identity; retain all behavioral oracles (#1433).
- Keep orphan snapshot candidates across registry revisions of the same host authority; request confirmation through the host registry port (#1432).
- Align README and user-guide links, Marketplace installation guidance and diagnostic-data wording in RU/EN; retain legacy guide anchors (#1430).

- Use one UI Kit button border for hover, selection and real Tab/Shift+Tab traversal; preserve native focus and activation without reviving an outer ring after Escape or automatic return (#1428).

- Add a separate local standalone frontend distribution with explicit PlanHost mount/dispose, local UI/font/locale assets and a hashed manifest; retain HA entry registration/readiness, validate real-core Save/transfer journeys and report actual editor delivery measurements without publishing a website (#1423).
- Reorganize and reconcile the RU/EN user guides around user journeys, scoped settings, editor tools and display profiles; retain legacy anchors, upload-limit text contracts and documentation-only delivery (#1427).
- Bring the rewritten RU/EN README from main to dev: three ways of use, a three-step install that stresses adding the integration, new screenshots and button images under `docs/images/readme`; text and images match what is published (#1429).

- Clip artificial light at the actual closed door leaf instead of the entire wall slot; share swing/slide placement, bounded exterior pockets and regression coverage across lamp, LED and Static Glow (#1421).
- Add an explicit isolated-document presentation owner with finite local SVGs, UI Kit theme inputs, functional container/progress and shared native dialogs/controls; keep HA registration and stored models unchanged (#1422).

- Align the nightly import guard with confirmed writer revocation: require a closed dialog and inert retired Apply handler instead of reading pre-paint DOM (#1426).
- Keep SHIP-REVIEW bytes stable across tag assignment and publication retries; reproduce legacy tag:null receipts only on an exact frozen-report match, without replacing published assets (#1415).
- Reserve stable announcement emoji highlights for features, explain their concrete difference from the previous stable, and keep notable bug fixes in optional plain prose (#1425).
- Clarify stable announcement writing: let significant changes determine length without a feature quota, and exclude internal fixes to new functionality both as separate points and within feature descriptions (#1424).
- Add immutable host capability profiles and shared dispatch/UI guards for plan-only editing while retaining the full HA profile and all stored bindings; distinguish single-space transfer from installation backup (#1394).

- Audit untrusted input boundaries: fix pre-allocation ZIP entry counting, uncontrolled deep-JSON failure, overflowing JSON numbers and reflected internal errors. Add an explicitly selected strict JSON/XML/geometry/decoder profile while preserving HA limits and backdrop SVG compatibility; record evidence and bounded synthetic measurements in `docs/security/1395-input-audit.md` (#1395).
- Route plan bootstrap, edits, writes, Optimize, images and portable transfer through typed host ports with one environment driver and shared authority fencing; retain the HA adapter and add a no-hass editor/contract lab without changing persisted formats (#1392).

- Extract one HA-independent plan core for validation, geometry, migration and portable JSON/ZIP; retain import/exception identity and the HA-owned setup, locking, durability and recovery order. Load lifecycle through the import executor and migrate source readers to the actual core owners (#1391).

- Inventory HA frontend components and record the owner-selected UI Kit/local-SVG direction, isolated bootstrap measurements and deferred standalone UI/entry tasks; installed HA behavior is unchanged (#1393).

## v1.85.2 — 2026-11-13

- Promote the reviewed 1.85.2 betas with stable-release fixes and preserved visual references.
- Add independent window leaves, top opening, per-leaf sensors and shades, and manual/sliding doors and gates (#1024).
- Share two-sided drafting dimensions across walls, nodes, Resize, openings and decor; keep dimensions attached through camera motion and clear of fixed controls (#1381, #1397, #1398, #1403, #1404).
- Resize across existing junctions in one gesture while preserving wall contours, opening hosts, materials and a single Undo (#1383, #1384).
- Retain optimization outcomes, reuse registry reads and warm floor models, and negotiate verified gzip frontend chunks (#1170, #1386, #1387).
- Keep imported SVG backdrop paint and handles consistent across equivalent grid calibrations (#1400).
- Stabilize device tooltip dwell, anchoring, live updates and remount cleanup; group metric labels with values and restore picker cursors (#1409, #1410, #1411, #1413).
- Preserve strict regression checks and existing golden references while updating capture waits and declared HA test hooks (#1399, #1401, #1405, #1406, #1412, #1414, #1417, #1419).
- Preserve the final pointer's fractional coordinates when committing a decor line, so click rounding cannot change its Shift preview or continuation anchor (#1418).

## v1.85.2-beta.2 — 2026-11-13

- Keep remount/layout boundary events from reviving a retired mouse tooltip without fresh movement; preserve keyboard focus tips and normal mouse recovery (#1413, houseplan-e2e#50).

- Declare the existing live tooltip as a read-only HA E2E hook; preserve hover behavior and the strict selector contract (#1412, houseplan-e2e#50).

- Show device tooltips after a short hover dwell, keep their anchor and animation across pointer movement and live HA updates, and fade with UI Kit timing. Retire stale visits at lifecycle boundaries and reclamp on real viewport resize (#1409).

- Keep each device-tooltip metric's label, value and unit together when wrapping, while long model names and separate metrics still wrap within the viewport (#1411).

- Keep the pointer cursor on source-picker buttons, including Icon state source, while search fields retain their text cursor and disabled controls keep their existing affordance (#1410).

- Remove the unused Optimize version-comparison export and its obsolete update-advice test; current failure diagnostics remain covered (#1402).

- Route nightly mutation failures by failing check instead of appending unrelated reports to a completed task. Verify lazy furniture artwork by its emitted graph rather than retired bundle-size ceilings (#1407).
## v1.85.2-beta.1 — 2026-11-13

- Preserve the stable visual witnesses after asynchronous optimization and shared opening/dimension changes; review each changed image and reject hidden dimension text (#1401, #1403).

- Keep shared editor dimensions readable beside the floating tool tray, using the existing numbered-list fallback when needed (#1403).

- Repair the external real-HA backdrop rotation witness's coordinate basis, retaining exact angle, Shift, history, cancellation and reload checks; product behavior and golden references are unchanged (#1405).

- Declare the existing read-only dimension interval and painted rail as versioned test hooks for real HA E2E; keep the remaining renderer probes internal and the strict selector check unchanged (#1406).

- Keep the shared dimension list and labels clear of the visible zoom badge; fixed editor controls take priority when a list corner is chosen (#1404).

- Normalize backdrop image/frame paint to the same local SVG basis across grid calibrations, preserving world bounds, rotation and native gestures. Equivalent 1/5cm plans no longer change imported SVG text hinting or handle rasterization; pixel tolerances remain unchanged (#1400).

- Repair stable smoke/HA witnesses for shared drafting dimensions, asynchronous Optimize previews and anchor-following menus; retain numeric geometry, native Undo and independent prototype tolerances, and keep screenshot output out of tracked docs (#1399).

- Add independent 1–4 window leaves, top hinges, per-leaf shade light masks, manual positions and full-width sliding doors/gates. Share state resolution and symbols, retain volumetric materials, guard old writers, preserve portable v3 transfers and clear nested bindings only on space Copy (#1024, UI-059).


- Reuse the wall drafting dimension mechanism for opening selection/drag/placement, decor lines and every adjacent equal device gap. Preserve physical references through reversed host angles, camera motion, zero gaps and native snapping; keep line angles separate (#1398).

- Keep selected-wall dimensions attached throughout live pan and zoom instead of waiting for pointer release. Reproject only their screen-space layer from cached geometry, retaining fixed text/stroke size without writes or history (#1397).

- Use one read-only two-sided wall dimension layer for drawing, node moves, room Resize and idle wall selection. Measure bounded physical faces before aperture cuts, retain asymmetric chains and both Resize owners, and keep screen-space drafting ink, honest fallbacks and existing history (#1381).

- Prepare the pinned HA frontend cache before the UI Lab mutation audit on fresh workers. Keep acquisition/integrity failures separate from the browser oracle and reuse an already verified cache (#1396).

- Serve generated JavaScript chunks as negotiated build-time gzip representations, preserving raw fallback, manifest gating and immutable caching. Ship verified encoded bytes through bundle sync and installation packages; report their installation overhead separately from canonical frontend metrics (#1387, #1385).

- Reuse registry reads and physical floor models across temporary masonry card moves. Retain bounded event coverage, reconcile changes or real reconnects with one current config/layout pair, and fence obsolete registry replies and user authority (#1386, #1385).

- Resize passes existing junctions in one gesture: the intermediate X needs no save and the whole edit has one Undo. Preserve support dependencies, openings and source materials; cover consecutive junctions, reverse traversal, cancellation and reload (#1384).

- Resize paints one joined wall contour throughout the gesture, clears abandoned straight seams and preserves real T/X junction changes and opening hosts. Room-wall openings remain movable; native regression and before/during/after panel scenes cover the return gesture, cancellation, history and reload (#1383).

- Keep the paired-history mutation guard strict on native persistence and floor-model reuse while reporting timing budgets diagnostically, as in S6; preserve the measured excess and original thresholds (#1382).

- Plan optimization paints its waiting states, retains the applied report and distinguishes skipped repairs, rejection and unconfirmed saving. Its single postcheck never reapplies changes; diagnostics use existing Help, and closing the dialog does not cancel a sent request (#1170).

- Repair all four blocked mutation clean controls: adaptive editor navigation, render-layout ownership, scoped lazy Python imports and exact TS/Python node parity. Index legacy wall overlays (cold 576-atom validation ~22 s → ~2 s without raising its budget); preserve exact hosted-opening centres, authored grid targets and graph-owned deletion identities (#1380).

- Repair the backend-quality mutation clean guard: remove the retired Validate assertion, follow local test-helper imports with cycle protection, and declare the graph-source tests’ HA dependency (#1379).

## v1.85.1 — 2026-11-10

- Anchor ordinary Glow and LED fade-out cleanup after the leaving state has painted, so a late CSS start cannot truncate the 500 ms fade. Cancel pending frames and timer together for off/on, space changes and disposal (#1377).

- Align the remaining device-form/preview/icon regression witnesses with the local picker and pin the accepted keyboard-focus state for batch goldens; preserve accepted PNGs and comparison thresholds.

- Bring the reviewed 1.85.1 beta fixes to stable: retained View/editor transitions, closed-room recognition with dangling walls, glass-door light transmission, UI Kit label activation and consistent editor toolbars (#1344, #1346, #1348, #1349, #1350, #1351, #1352).
- Adapt the header to two measured rows before collapsing into a full-width actions menu, preserve native HA sidebar state and keyboard focus, and allow immediate dragging after double-click fit (#1347, #1364, #1365, #1371).
- Keep device settings navigation reachable through independent scrolling; retain dropdowns and Help after queued scroll, room controls during resize preview and LED actions after leaving an editor (#1354, #1356, #1358, #1359, #1360, #1361).
- Replace the fragile HA icon-picker adapter with a lazy local MDI catalog and SVG field; polish automatic reset/preview, keyboard selection, shared hover, clear-target geometry, arrow motion and dropdown tap paint. Preserve the busy save draft during rebinding (#1375, #1376).
- Refresh only explicitly owner-approved visual frames and retain strict product assertions while aligning browser/HA helpers with the revised header and dialog layout. Add persistent picker open/clear-hover goldens and Chromium/WebKit mobile coverage with matching CI preparation (#1353, #1357, #1362, #1363, #1370, #1372, #1373, #1375, #1376).

## v1.85.1-beta.3 — 2026-11-09

- Accept the four additional owner-reviewed header frames recovered by #1372, preserving their exact image hashes and comparison thresholds (#1373).

- Align browser/golden/HA checks with the two-row intrinsic header, separate HA control and 40px stacked editor buttons; wait for painted native targets and the adopted read-only state, and refresh only the 16 owner-approved frames (#1372).

- Keep ordinary header controls in two rows before collapsing; reveal a full-width, content-sized actions menu with source icons, native HA sidebar state and stacked editor history controls. Preserve immediate panning after double-click fit, pointer-only hover and keyboard focus when the header collapses (#1371).

- Open settings through the visible header action in the empty-backup import smoke, preserving its clean mutation guard after narrow-header menu changes (#1370).

## v1.85.1-beta.2 — 2026-11-09

- Keep Device settings navigation in place while the content scrolls, with independently reachable sections on short windows and a compact visible divider after Details (#1354).
- Keep the narrow header actions popup inside its allocated field and mount it during active drawing; retain native keyboard focus capture and wait for lazy commands in browser fixtures (#1365).

- Accept the 58 owner-reviewed stable-audit frames; calibrate equivalent-grid AA to 300 pixels only in 2.5D, with a real one-pixel scene-shift witness in both themes (#1363).
- Keep the space name or selector beside a 44px vertical-ellipsis actions menu in a single narrow header row, including single-space panels and pinned cards (#1364).

- Keep stable smoke assertions on the visible hidden-device action, the phone View header and the explicit frozen door field order (#1362).

- Restore LED strip actions after leaving an editor for View (#1361).

- Keep settings Help open after a queued scroll that already revealed its trigger; share the anchor check with dropdowns (#1360).

- Clear residual scene rotation and width after rapid View/editor handoffs (#1358).
- Keep moved room settings buttons through resize preview and cancellation (#1359).
- Update stable browser/HA observation for retained layers, compact header actions and independent settings scrolling (#1357).

- Keep settings dropdowns open after a queued scroll that revealed their trigger; actual anchor movement still dismisses the menu (#1356).

## v1.85.1-beta.1 — 2026-11-08

- Accept the four owner-approved narrow-header baselines for #1347, preserving global provenance and every other baseline (#1353).

- Collect header actions into one shared menu when the measured layout would need a third control row; retain the space picker for unpinned cards and multi-space panels (#1347).

- Align the header's editor close action with the shared navigation controls and shrink the Background toolbar colour trigger to keep all three single-row editor toolbars the same height (#1352).

- Use the standard dropdown for the opening type in the create/edit dialog, preserving type-specific fields and width defaults (#1351).

- Keep shared header buttons at the same vertical position when switching between View and editors with the wide Properties panel (#1349).
- Fix text-label activation for left-side UI Kit HA switches; preserve one change per click, disabled rows, native checkbox behavior and independent Help/links (#1350).

- Add a door-only “Lets light through” switch for closed glass doors: shared Glow and exterior solar apertures in Flat/2.5D; interior doors do not extend sunlight; retain the flag through save/export/import (#1348).

- Recognize closed room contours with dangling internal walls; retain partitions and openings without requiring Optimize (#1346).
- Fixed a stale nightly mutation witness selector after the onboarding boundary test was renamed (#1345).
- Rework View/editor transitions with retained scene surfaces, a presented endpoint before finishing, and silent editor-code preparation on writer intent (#1344).

## v1.85.0 — 2026-11-06

- Stable release from tested v1.85.0-beta.2; the user changelog describes changes since v1.84.0.
- Dangling endpoint attachment, staircase hover previews and Shift rotation at 45°: #1330, #1253, #1255, #1338.
- Empty-space and HA area guidance, mixed-junction room-floor rendering and resilient LQI refresh: #1329, #1333, #1334, #1327, #1341.
- Updated S6 selection, infrastructure tests and DOM contract; removed dead code and the retired npm assertion: #1239, #1331, #1332, #1335–#1337, #1340.

## v1.85.0-beta.2 — 2026-11-06

- Skip malformed third-party device registry identifiers before unpacking so Zigbee LQI continues updating valid ZHA/Z2M devices and valid pairs on the same device (#1341).

- Remove the obsolete assertion for the retired npm test:chunk entrypoint; retain all three behavior tests of the live helper (#1340).

## v1.85.0-beta.1 — 2026-11-06

- Accept the three room-dialog baselines for the persistent HA-area hint, preserving capture provenance and the owner decision (#1334).

- Show a loaded empty-space prompt and the guarded Plan editor entry in View; hidden objects still count as content (#1333).
- Keep the available HA-area explanation visible below the room binding field (#1334).
- Remove the dead commitWallChainSegmentGeometry export and its unused interface members and two obsolete mutation definitions while preserving graph append and live finish (#1335).

- Stair placement hover preserves node menus and panel/history updates while keeping local preview paint coalesced (#1338).

- Select: attach a dangling endpoint to a wall/partition interior with an exact split, server proof and one Undo/Redo command (#1330).

- Preserve smoke error visibility through transparent delegates and strict assertions; finish every native node-hit browser through the shared guard. #1337

- Refresh the offline converter runtime/page with the accepted PlanGraph seam-lineage mapping; track its real compiler/limit inputs independently from card artifacts, preserving fixtures and safety limits. #1336

- Repair current S6 baseline contracts and mutation witnesses; preserve actual source-scanner scopes in selection/reuse and keep infrastructure metadata out of product fallback and isolate parallel HA test directories. #1331
- Declare five existing DOM hooks in the selector contract, restoring the clean data-hp mutation guard without relaxing source completeness or negative controls. #1332
- Hide the home arrow on empty spaces, including new-space transitions and an editor's retained frame after its last object is removed; keep Fit for genuine roomless content. [#1329](https://github.com/Matysh/houseplan-card/issues/1329)
- Preview Straight and Spiral stairs under the mouse before pressing, reusing click geometry and magnets without writes; keep one live owner and consume a late release only after cancelling a held draft; hover-only Escape preserves the next navigation gesture. [#1253](https://github.com/Matysh/houseplan-card/issues/1253)

- S6 selects tests from changed behavior, component links and track; active catalog, explicit unknowns, file-level reuse and fallback preparation share one plan. #1239

- Align room paper with actual mixed-junction masonry; independent branches no longer expose white facade tips. #1327
- Background rotation: Shift snaps all handles to absolute 45° bearings and updates held previews on modifier edges. Default rotation precision and other Shift gestures stay unchanged. #1255

## v1.84.0 — 2026-11-05

- Stable release from tested v1.84.0-beta.8; the user changelog describes changes since v1.83.1. Intermediate beta history is retained below.
- Exact wall/node graph and direct junction geometry with robust migration, Optimize and history: #1167, #1216. Drag-to-merge nodes and complete painted-marker picking: #1305, #1259.
- Select-only room creation, continuous opening floors and Static fixes: #1176, #1250, #1171.
- Per-space external-screen profiles, touch kiosk navigation and summary-aware centring: #1165, #1127, #1242, #1254.
- Summary weather/forecast, continuous vacuum trails and weak Zigbee filtering: #1174, #1175, #1130.
- Shared UI Kit, smooth editor transitions, independent furniture/decor copy and faster saves: #1147–#1150, #1153, #1156, #1207, #1306.
- Public CI identity is separate from capture inputs; node hit radius uses one viewport read and complete test ports: #1322, #1324.


## v1.84.0-beta.8 — 2026-11-05
- Node hit radius borrows the already measured scale without a second viewport read; history and retained-paint test ports include the visible marker parameters. [#1324](https://github.com/Matysh/houseplan-card/issues/1324)

- Public CI retains tested-product identity across golden/process changes while bundle preparation still includes every capture input. [#1322](https://github.com/Matysh/houseplan-card/issues/1322)
- Wall-node dragging and context menus cover the complete painted marker at every zoom/grid size, including its stroke and integer context-menu coordinates, instead of falling through to the wall body. [#1259](https://github.com/Matysh/houseplan-card/issues/1259)

## v1.84.0-beta.7 — 2026-11-05
- Native input timestamp calibration takes one complete fixed series of 128 probes instead of 32, preserving the 1 ms uncertainty limit, timing budgets and unavailable failures. [#1318](https://github.com/Matysh/houseplan-card/issues/1318)
- Build/demo cache includes canonical golden capture inputs and local imports embedded in the bundle fingerprint, preventing stale preparation reuse after capture changes. [#1321](https://github.com/Matysh/houseplan-card/issues/1321)
- Accept four additional owner-reviewed opening-floor frames, preserving every other PNG and tolerance. [#1314](https://github.com/Matysh/houseplan-card/issues/1314)

- Settle actual finite UI Kit paint before inspecting settings help, preserving immediate expansion and strict hover/paint assertions instead of a fixed 160-ms wait. [#1317](https://github.com/Matysh/houseplan-card/issues/1317)
- Sample Zigbee raster coordinates after the camera and overlay layout settle, retaining strict layer/outline pixel checks and coordinate receipts. [#1319](https://github.com/Matysh/houseplan-card/issues/1319)

- Accept a node write ACK after an equal own echo with reordered object keys, retaining exact history and rejection of newer revisions, changed arrays, coordinates and opaque fields. [#1320](https://github.com/Matysh/houseplan-card/issues/1320)
- Publish verified HA dialog fixture assets atomically from private staging directories, preserving integrity checks and concurrent cold/warm readers without partial extraction or wheel collisions. [#1316](https://github.com/Matysh/houseplan-card/issues/1316)
- Check opening-floor continuity against the unified room geometry, retaining the pixel tolerance and DPR 1/2 with negative controls for gaps, invisible fills and white seams. [#1314](https://github.com/Matysh/houseplan-card/issues/1314)

- Verify both owning floor halves and actual passage pixels in Static instead of the retired tunnel fill. [#1313](https://github.com/Matysh/houseplan-card/issues/1313)

- Check the unified floor below Glow pools after #1250, retaining raster blend oracles, exact fill color/alpha and Flat/Static parity. [#1312](https://github.com/Matysh/houseplan-card/issues/1312)

- Accept the owner's reviewed Static opening-floor frame after #1250, preserving every other baseline and tolerance. [#1309](https://github.com/Matysh/houseplan-card/issues/1309)

- Verify the unified floor and opening coverage in decor layer-order smoke after #1250, retaining raster probes and all layer ordering checks. [#1311](https://github.com/Matysh/houseplan-card/issues/1311)

- Inventory the new partial #1303/#1305 fixtures in the complete wall identity corpus while preserving document passports, the historical oracle and idempotence guards. [#1308](https://github.com/Matysh/houseplan-card/issues/1308)

- Count actual TypeScript `any` types instead of prose in the lazy-runtime guard; preserve the accepted type budget and cover both positive and negative cases. [#1307](https://github.com/Matysh/houseplan-card/issues/1307)

- Speed up node saves by reusing command-local exact graph proofs and checking unchanged spaces selectively, while preserving safety checks, durable ACK, ACL/CAS and exact history. [#1306](https://github.com/Matysh/houseplan-card/issues/1306)

- Merge wall nodes by dragging in Select, with a stationary target magnet, atomic removal of a connecting edge, release-time safety checks and exact Undo/Redo. [#1305](https://github.com/Matysh/houseplan-card/issues/1305)


- Remove seven obsolete translation keys from all four locales so the clean dead-key guard runs before mutation testing; retain the existing consumer rules and mutation witness. [#1304](https://github.com/Matysh/houseplan-card/issues/1304)
- Compose opening floors into their owning room fills, with shared color/alpha and mode transitions instead of a separate tunnel patch. Preserve clean-floor area, physical cut-outs and opening hit targets; share cached presentation geometry with Static and 2.5D. [#1250](https://github.com/Matysh/houseplan-card/issues/1250)

- Keep far vertices fixed during Select node moves: retarget valid split-carrier constraints and retire stale supports through bends in both preview and server proof. Exact Undo/Redo is preserved. [#1303](https://github.com/Matysh/houseplan-card/issues/1303)

- Isolate the real HA Static handoff fixture from Lovelace's recreated cards and retain safe transport diagnostics on failure; product runtime is unchanged. [#1302](https://github.com/Matysh/houseplan-card/issues/1302)

- Sample native Zigbee hover points after painted target geometry settles; retain SVG overlap arbitration and measure tooltip layout after finite UI paint. [#1301](https://github.com/Matysh/houseplan-card/issues/1301)

- Measure Optimize retry controls after finite UI-kit paint, retaining the exact 44px touch bound and an undersized-target negative control. [#1300](https://github.com/Matysh/houseplan-card/issues/1300)

## v1.84.0-beta.6 — 2026-11-05
- Keep deletion characterization aligned with the accepted short-survivor rule: retain frozen-marker angle refusals and separately check accepted length-only deletion with exact marker cleanup/history. Product runtime is unchanged. [#1298](https://github.com/Matysh/houseplan-card/issues/1298)

- Keep the external-screen smoke pointer pressed until its kiosk scale dialog is visible, releasing in finally instead of racing a fixed 3100 ms wait. [#1297](https://github.com/Matysh/houseplan-card/issues/1297)

- Keep the native profile hold pressed until its public scale dialog appears in real HA E2E; retain delayed-timer regression evidence and the empty-space Undo readiness fix. [#1296](https://github.com/Matysh/houseplan-card/issues/1296)
- Run the selective-invalidation timing family and connected-node profile without competing runner steps; keep ordinary checks parallel and retain all budgets as visible diagnostics in the shared process, with functional and measurement-validity failures still required. [#1295](https://github.com/Matysh/houseplan-card/issues/1295)

- Wait for observed server-side decor defaults before the cold-remount cache smoke; avoid treating an async polling predicate as persistence completion and assert the stored style explicitly. [#1293](https://github.com/Matysh/houseplan-card/issues/1293)
- Preserve unchanged exact ordinates during Resize of imported current graphs, preventing near-lattice decimal recovery from creating micro-crossings against fixed neighbours. [#1292](https://github.com/Matysh/houseplan-card/issues/1292)

- Check snap junctions against their literal lattice wire, exercise Draw chain compaction through native clicks, and pin weather fixture dates across HA midnight. Product geometry and visual baselines remain unchanged. [#1294](https://github.com/Matysh/houseplan-card/issues/1294)
- Smoothly recenter an automatically fitted plan when the summary panel appears or disappears. Rapid toggles retarget the current camera; manual views and reduced-motion preferences are preserved. [#1254](https://github.com/Matysh/houseplan-card/issues/1254)
- Allow proved wall removal to leave an unchanged short segment without relaxing creation, movement, graph or opening validation. Preserve exact Undo/Redo and mirrored server acceptance. [#1258](https://github.com/Matysh/houseplan-card/issues/1258)

## v1.84.0-beta.5 — 2026-11-04
- Reconcile lattice and wall-identity test passports, canonical writer assertions and deletion/Undo oracles with the accepted model11 behavior. Preserve historical sources, genuine off-grid cases, CAS refusals and file cleanup after Undo expires. [#1290](https://github.com/Matysh/houseplan-card/issues/1290)

- Preserve exact lattice targets through wall nudges/body moves, Resize and opening movement; tolerate existing coordinate noise only at authored targets and retain accepted lattice anchors in mirrored TS/Python legacy normalization. Write affected opening angles from the normalized graph projection, synchronize the offline converter and its semantic fixtures, and retain the existing threshold mutation anchors. [#1282](https://github.com/Matysh/houseplan-card/issues/1282)
- Remove safe collinear seams exposed by completed graph edits, preserving exact opening hosts, topology/support contacts, material boundaries and unrelated components. Optimize shares the protection of seams crossed by an opening footprint. Live Draw endpoints remain until chain finish. [#1283](https://github.com/Matysh/houseplan-card/issues/1283)
- Keep the summary panel's On/Off choice and View scales across HA route navigation and reload, using a stable panel identity with conservative legacy preference recovery. [#1286](https://github.com/Matysh/houseplan-card/issues/1286)
- Preserve valid diagonal dependent junctions during current-model Optimize while retaining safe lattice repair along exact axial supports. Add reproducible native editor/layout sequences, real Resize fixed-point checks and minimized counterexamples. [#1285](https://github.com/Matysh/houseplan-card/issues/1285)

- Inspect release membership sequentially to avoid GitHub's concurrent-request limit on large releases, retaining resumable closure and comment bookkeeping. [#1289](https://github.com/Matysh/houseplan-card/issues/1289)
- Couple deleted/merged room labels to geometry history and recoverable config/layout writes; clean positions of explicitly deleted markers atomically. Space deletion retains its source pair and attachment pins for the existing one-deep Undo control. Foreign and unverified layout records remain untouched. [#1287](https://github.com/Matysh/houseplan-card/issues/1287)

- Measure model11 Optimize movement and near-axis repair on the accepted graph, count actual wall seam collapses, and explain exact opening parameter rewrites without claiming a visible move. Legacy migration reports retain their previous counters. [#1284](https://github.com/Matysh/houseplan-card/issues/1284)
## v1.84.0-beta.4 — 2026-11-04

- Reconcile Split and full-corpus test passports with independently verified stored documents, update native drag Escape expectations, and measure current summary controls after UI-kit paint while retaining the exact 44px bound and an undersize negative control. [#1281](https://github.com/Matysh/houseplan-card/issues/1281)

- Compute queue material identity from full blob IDs instead of buffering binary patch payloads, so large reviewed screenshot updates can complete through the normal queue. [#1280](https://github.com/Matysh/houseplan-card/issues/1280)

- Capture the Background editor's held pan after a complete UI frame, preserving its native pointer, camera and configuration; static golden checks no longer compare arbitrary intermediate viewport anchors. Accept the owner's 236 reviewed layout/capture frames with individual source provenance. Pixel thresholds remain unchanged. [#1277](https://github.com/Matysh/houseplan-card/issues/1277)

- Resize nodes incident fixed room walls and reuses their exact shared atoms, preserving physical identity, independent material and opening child hosts; conflicting material still refuses atomically. Derived T seams slide on uniform fixed runs without stale short atoms; exact source-material proof accepts legitimate noding after Undo. Split/conversion lineage now composes across the full original source. [#1264](https://github.com/Matysh/houseplan-card/issues/1264)

- Reuse one exact physical divider for both rooms created by Split, so their shared wall has one identity and thickness through Undo/Redo. [#1279](https://github.com/Matysh/houseplan-card/issues/1279)

- Separate Optimize browser success fixtures from overlapping components and pre-existing decimal maintenance debt; retain conservative refusal coverage and full Draw/Undo/Redo fixed-point checks. [#1272](https://github.com/Matysh/houseplan-card/issues/1272)

- Verify prepared demo icon bytes and their source digest when attesting daycycle measurements; generated icons alone no longer invalidate a clean run, while source edits and stale or altered assets still do. [#1276](https://github.com/Matysh/houseplan-card/issues/1276)

- Repair Draw snap browser expectations for the 5cm node, hidden settled ink and exact T-junction splitting; retain the acute-angle refusal and full source-span metadata checks. [#1268](https://github.com/Matysh/houseplan-card/issues/1268)

- Keep the cleanup browser suite's malformed legacy carrier authoritative after earlier model11 saves; retain K3 cancellation, retry, explicit removal and teardown checks. [#1275](https://github.com/Matysh/houseplan-card/issues/1275)

- Promote room faces using finite-side intersections, preserving reused node dependencies and consuming only named duplicate boundary atoms with identical material; keep residuals, foreign bodies and opening hosts. [#1265](https://github.com/Matysh/houseplan-card/issues/1265)

- Preserve connected exact source atoms when numeric room faces omit a nearly collinear vertex, avoiding spurious microscopic boundary pieces rejected by the ordinary backend. [#1265](https://github.com/Matysh/houseplan-card/issues/1265)

- Offer newly closed rooms from every exact child of a drawn wall segment after graph splitting, preserving the logical drawing chain and unrelated face identities. [#1265](https://github.com/Matysh/houseplan-card/issues/1265)

- Exercise ordinary room-write geometry/host validation through the production Python CPU path in room browser fixtures, retaining negative host/resize/model controls and binding backend changes to their test inputs. Port existing-face selection and exact atomic-host expectations to the accepted contracts. [#1265](https://github.com/Matysh/houseplan-card/issues/1265)

- Keep legacy wall carriers unchanged during stairs-only Undo/Redo, so moving a stair can be redone without an incidental model migration. Mixed and structural restore guards remain strict. [#1269](https://github.com/Matysh/houseplan-card/issues/1269)

- Isolate the 95px Zigbee tooltip scene from header controls and retain a real stationary hover, with explicit stage-width and hit-target preconditions. [#1271](https://github.com/Matysh/houseplan-card/issues/1271)

- Wait for mode-camera and queued refit completion before browser wheel/reveal camera observations; retain exact camera and live metadata assertions. [#1274](https://github.com/Matysh/houseplan-card/issues/1274)

- Restore shoulder rulers and room-wall centre snapping while dragging model-11 wall openings, measuring the final allowed exact host position. [#1267](https://github.com/Matysh/houseplan-card/issues/1267)

- Start the weather-only parent-render assertion after the preceding scene finishes its continuity commit, retaining the strict zero-render check for the measured weather update. [#1270](https://github.com/Matysh/houseplan-card/issues/1270)

- Keep opening-drag Escape cancellation ahead of wide Properties selection dismissal; a late pointer release cannot save the cancelled opening move. [#1278](https://github.com/Matysh/houseplan-card/issues/1278)
- Port four browser oracles to exact model-11 opening hosts, strict structural history equality, current maintenance counters and the accepted working-camera exit contract. Retain archived expectations and full behavioral checks. [#1273](https://github.com/Matysh/houseplan-card/issues/1273)

- Escape cancels an active device drag before Properties clears its selection, restoring contacts and placement without saving the cancelled gesture. [#1263](https://github.com/Matysh/houseplan-card/issues/1263)

- Read toolchain runtime pins from the active `.nvmrc` and `.python-version` files instead of the retired Validate workflow; retain launched-browser attestation and reject invalid pins. [#1262](https://github.com/Matysh/houseplan-card/issues/1262)

## v1.84.0-beta.3 — 2026-11-04

- Repair beta geometry blockers: preserve independent coincident legacy material, unbound openings during unrelated edits, exact Optimize support/lattice targets, full opening footprints and conservative reconciliation. Restore the bounded legacy Resize split materializer and accurate maintenance counters. Retain source-derived graph identities in complete regression targets; accept the 31 visual frames explicitly reviewed by the owner.

- Keep node grab cursors, context menus and endpoint movement after accepted Python integration writes by comparing graph projections independently of JSON object-key order; retain strict checks for changed values and array order. Cover consecutive saves, Undo/Redo and reload through the production Python node-write path. [#1256](https://github.com/Matysh/houseplan-card/issues/1256) [#1257](https://github.com/Matysh/houseplan-card/issues/1257)

- Limit coordinator and CI-status checkout to process tools and their imports, preserving Git ancestry and fetching other file contents only when needed. [#1252](https://github.com/Matysh/houseplan-card/issues/1252)
- Thick-wall opening fills follow the floor's shared Plan-editor transition in both directions, preventing a white flash on dark floors while retaining contact animations. [#1244](https://github.com/Matysh/houseplan-card/issues/1244)
- Keep toasts with their originating card/dialog action, including late async results; opening another dialog no longer inherits old messages, while its own errors remain visible in the HA modal. [#1246](https://github.com/Matysh/houseplan-card/issues/1246)

- Keep issue timelines focused on substantive verdicts and handoffs without routine queue or waiting notices. Publish corrections with resubmission and include the complete accepted code review in the merge result, preserving history, detail and actionable failures. [#1241](https://github.com/Matysh/houseplan-card/issues/1241)
- Use one localized Weather heading when weather is the summary panel's only visible content, preserving its saved custom title. [#1243](https://github.com/Matysh/houseplan-card/issues/1243)
- Reclaim transient wall-drawing ink after a host render so the previous preview cannot remain behind the live pointer. [#1247](https://github.com/Matysh/houseplan-card/issues/1247)
- Avoid a duplicate outer focus ring after leaving an editor or returning from a header dialog; preserve real keyboard focus. [#1248](https://github.com/Matysh/houseplan-card/issues/1248)

- Localize both card-picker entries from the current HA profile, including cold registration and later language changes, using synchronous metadata without loading full lazy locales. [#1240](https://github.com/Matysh/houseplan-card/issues/1240)

- Add an opt-in General setting to center and fit ordinary View around the visible summary panel, reusing the screen camera while preserving profile overrides and user cameras. [#1242](https://github.com/Matysh/houseplan-card/issues/1242)

- Preserve complete historical corpus inputs and a separate exact cross-runtime migration target without replacing the legacy oracle. Exercise opening previews through real container resizing while retaining strict history and zero full-floor-work checks. Correct the ambiguous-partition test to retain its positive preservation contract and expose the migration refusal as RED. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)
- Preserve complete historical corpus inputs and a separate exact cross-runtime migration target without replacing the legacy oracle. Exercise opening previews through real container resizing while retaining strict history and zero full-floor-work checks. Remaining thickness/rollback fixtures use current graph intents and physical proof; the full cleanup target preserves source authority and expected table order follows the accepted contract. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)
- Preserve complete historical corpus inputs and a separate exact cross-runtime migration target without replacing the legacy oracle. Exercise opening previews through real container resizing while retaining strict history and zero full-floor-work checks. Remaining thickness/rollback fixtures use current graph intents and physical proof; the full cleanup target preserves source authority and expected table order follows the accepted contract. Cold Zigbee settings and converter panel setup await actual native owners rather than transient frame/import promises. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)
- Preserve complete historical corpus inputs and a separate exact cross-runtime migration target without replacing the legacy oracle. Exercise opening previews through real container resizing while retaining strict history and zero full-floor-work checks. Remaining thickness/rollback fixtures use current graph intents and physical proof; the full cleanup target preserves source authority and expected table order follows the accepted contract. Cold Zigbee settings and converter panel setup await actual native owners rather than transient frame/import promises. Preserve the frozen229 legacy oracle separately from a source-verified current573 full-config passport; retain the valid #478 migration refusal as RED and execute every invariant before comparison. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)

- Port test fixtures and observers to model11, graph API 2 and current accessible UI controls. Classify all 796 unsuccessful original stable-audit entries; retain real defects and unapproved visual differences without weakening baselines or thresholds. Count the complete final pytest summary, including failures/errors, without losing red outcomes. Follow the accepted full-card heading removal while checking that the title still reaches the real PDF dialog. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)
- Reconcile a warm editor's camera against its final layout after a delayed geometry refresh, preserving an applicable user camera and native node hit-testing. [#1234](https://github.com/Matysh/houseplan-card/issues/1234)
- Carry native Draw grid indices into exact graph targets, retaining lattice points through L-shaped chains, history and reload without rounding imported off-grid points. [#1237](https://github.com/Matysh/houseplan-card/issues/1237)

- Remove the retired room draft carrier after the first Draw migration, keeping its accepted wall IDs and thicknesses exactly once. [#1233](https://github.com/Matysh/houseplan-card/issues/1233)
- Select the named parent in the large-plan Split regression after canonical room ordering; preserve real third-owner rejection and exact history checks. Product Split behavior is unchanged. [#1231](https://github.com/Matysh/houseplan-card/issues/1231)
- Refuse nonfinite column coordinates and dimensions before structural candidate cloning, preserving the original plan and history on failure. [#1230](https://github.com/Matysh/houseplan-card/issues/1230)
- Restore local host-owned exact masonry cuts during model11 opening drags without per-frame full-floor fallback; preserve foreign material, Cancel and exact Undo. [#1236](https://github.com/Matysh/houseplan-card/issues/1236)
- Repair imported opening bindings with exact host parameters before strict validation, preserving detached openings until confirmed. Keep current graph authority, reject malformed parameters and corrupt projections, and retain preview, reload and Undo behavior. [#1238](https://github.com/Matysh/houseplan-card/issues/1238)

- Preserve Optimize diagnostics and safe cleanup/recheck actions when the plan itself needs no changes. [#1229](https://github.com/Matysh/houseplan-card/issues/1229)
- Keep the unique-carrier import repair rule for saved model10 plans after the model11 upgrade; ambiguous openings stay detached, preserving their width and settings. Older initial-migration selection remains unchanged. [#1228](https://github.com/Matysh/houseplan-card/issues/1228)
- Restore Summary Retry after a temporary chunk failure by preserving the production module's named exports; check the raw-URL ABI of all optional View roots during the existing build step. [#1235](https://github.com/Matysh/houseplan-card/issues/1235)
- Derive model11 room inner floors from exact masonry domains without feeding rounded boundaries back into polyclip; valid legacy rooms no longer crash rendering after migration. [#1232](https://github.com/Matysh/houseplan-card/issues/1232)
- Port test fixtures and observers to model11, graph API 2 and current accessible UI controls. Classify all796 unsuccessful original stable-audit entries; retain real defects and unapproved visual differences without weakening baselines or thresholds. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)
- Port test fixtures and observers to model11, graph API 2 and current accessible UI controls. Classify all 796 unsuccessful original stable-audit entries; retain real defects and unapproved visual differences without weakening baselines or thresholds. Count the complete final pytest summary, including failures/errors, without losing red outcomes. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)
- Port test fixtures and observers to model11, graph API 2 and current accessible UI controls. Classify all 796 unsuccessful original stable-audit entries; retain real defects and unapproved visual differences without weakening baselines or thresholds. Count the complete final pytest summary, including failures/errors, without losing red outcomes. Follow the accepted full-card heading removal while checking that the title still reaches the real PDF dialog. [#1226](https://github.com/Matysh/houseplan-card/issues/1226)

- Make the native Draw/Resize regression check reject targets covered by editor controls and expose the original graph segments through the public zoom control. Preserve graph, metadata and history assertions; no product geometry change. [#1221](https://github.com/Matysh/houseplan-card/issues/1221)

- Accept valid Low-only Zigbee settings in support-report packages at the relay, with matching closed integration/relay validators. Deploy the accepted relay schema separately before releasing this mode. [#1223](https://github.com/Matysh/houseplan-card/issues/1223)
- Keep decor Undo/Redo on its unchanged legacy wall carrier instead of migrating the plan during Undo; restore active line-chain cursors without turning their history into a structural write. [#1222](https://github.com/Matysh/houseplan-card/issues/1222)
- Finish near-axis Optimize against coherent exact-graph projections so its first candidate is already a fixed point, including after storage round-trip. [#1224](https://github.com/Matysh/houseplan-card/issues/1224)
- Accept saved space, wall and device changes across ordinary Home Assistant state snapshots without a false context-change error, while retaining connection/user and operation-generation fences. [#1220](https://github.com/Matysh/houseplan-card/issues/1220)
- Copy saved space geometry as-is without Optimize or new opening/junction restrictions. Prove the copy against server-stored authority while retaining structural checks and strict direct edits. [#1227](https://github.com/Matysh/houseplan-card/issues/1227)

- Report HA setup failures separately from skipped or unexecuted business journeys, preserving exact selected case counts instead of turning dependency skips into product failures. [#1225](https://github.com/Matysh/houseplan-card/issues/1225)

- Synchronize the installable review workflow with the deployed ship-batch workflow; check all installed template/target pairs to prevent reinstalling stale workflows. [#1218](https://github.com/Matysh/houseplan-card/issues/1218)

- Point the CI badge directly to the actual source test run for the current stable, preserving its dynamic status and the separate CodeQL badge. [#1219](https://github.com/Matysh/houseplan-card/issues/1219)

- Restore separate CI and CodeQL badges in the README. CI reflects recorded test results for the released product in `main`, links to its evidence, and never reruns tests; missing evidence is not reported as success. [#1217](https://github.com/Matysh/houseplan-card/issues/1217)
- Build current wall junctions directly from the exact plan graph, preserving physical opening ownership across scenes. Harden legacy contact migration, source backup history, projection errors and large-write concurrency; avoid sending a duplicate first-write baseline. [#1216](https://github.com/Matysh/houseplan-card/issues/1216)

- Add Low only to Zigbee signal visibility: system LQI numbers stay on the plan only at ≤50. Spaces can override the mode, while existing settings retain their meaning. [#1130](https://github.com/Matysh/houseplan-card/issues/1130)
- Add an optional weather widget at the bottom of the summary panel, with current conditions, three daily forecasts and a saved Home Assistant weather source. Forecast updates do not repaint the plan. [#1174](https://github.com/Matysh/houseplan-card/issues/1174)

- Kiosk field interaction reveals a compact left-edge space switcher that works while zoomed and hides after five idle seconds without changing the camera. Fixed floors and single-space profiles omit it. [#1127](https://github.com/Matysh/houseplan-card/issues/1127)

- Stair navigation in View and kiosk highlights every return stair with two theme-accent pulses over two seconds, without extra camera movement; reduced motion uses static feedback. [#1126](https://github.com/Matysh/houseplan-card/issues/1126)
- Restore one batch Opus review of unreviewed ship changes before beta publication, reusing unchanged accepted changes and preserving full Russian reports with the release. Ship tasks still merge straight to S8; review retries do not rerun tests. [#1215](https://github.com/Matysh/houseplan-card/issues/1215)

- Show only “No route data” beside a Zigbee device without a displayed connection; retain incomplete-data diagnostics for visible incoming links and in settings. [#1158](https://github.com/Matysh/houseplan-card/issues/1158)

- Prepare the current branded RU/EN converter for picture-elements, explicit image dimensions and local image measurement, retaining the site shell and canonical conversion code. [#1210](https://github.com/Matysh/houseplan-card/issues/1210)
- Hold carousel and version-reload progression while a profile reference reset or explicit Fit awaits layout, so an expired interaction pause restores the current floor before the next carousel advance. [#1213](https://github.com/Matysh/houseplan-card/issues/1213)

- Easy Floorplan conversion explicitly keeps imported walls and doors visible when the floor also has a background image. [#1211](https://github.com/Matysh/houseplan-card/issues/1211)

- Explain why Zigbee2MQTT/ZHA neighbor maps can differ from confirmed routes shown by Houseplan, directly below the Zigbee links toggle. [#1157](https://github.com/Matysh/houseplan-card/issues/1157)

- Add a diagnostic stable-only journey for the three published plan converters: download the converted file and import it through a disposable Home Assistant UI, retaining artifact identities and separate failures without blocking Houseplan. [#1179](https://github.com/Matysh/houseplan-card/issues/1179)
- Configure each external screen's default view per space: rotation, 10–1000% fit scale, summary placement and icon/text sizes. Fit, idle return, carousel and edge swipe share the physical reference camera; live summary values leave it still. Migrate legacy profiles only on Save and use shared static labels, footer separators and settings layout. [#1165](https://github.com/Matysh/houseplan-card/issues/1165)

- Apply the approved beta.2 UI through shared controls: unified header help, thickness fields, choice states, room hints and plan-relative toasts. Preserve physical camera scale/centre across frame growth and editor navigation; animate the real header, Properties and scene without per-frame full renders. Sensor-open doors accent only their arc. Sections cards omit the title, inherit theme corners and remove the extra header offset. [#1207](https://github.com/Matysh/houseplan-card/issues/1207)

- Read large review diffs with a separate 32 MiB internal Git buffer while preserving bounded reviewer output and path permissions; expose empty-stderr transport failures such as ENOBUFS. [#1208](https://github.com/Matysh/houseplan-card/issues/1208)
- Store shared nodes, walls and room cycles in an exact plan graph. Structural saves automatically normalize microscopic legacy discrepancies while retaining the original paired backup. Editors, Resize, Optimize, history and transfers preserve stable IDs and exact opening hosts; large saves use the shared HTTP/token channel. [#1167](https://github.com/Matysh/houseplan-card/issues/1167)

- Grid-scale invariance smoke uses native Ctrl+wheel when the adaptive header hides zoom controls; keeps its opening-edge hit and raster assertions unchanged. [#1206](https://github.com/Matysh/houseplan-card/issues/1206)

## v1.84.0-beta.2 — 2026-11-02

- Give the lighting Golden scene an explicit native Fit camera intent after data and presentation settle, recording actual camera and marker bounds while preserving content. The original intermittent CI snapshot remains documented; no product behavior or comparison tolerance changes. [#1204](https://github.com/Matysh/houseplan-card/issues/1204)

- Select the existing full Lit capture owner for the still-held SafeResize preview, matching the prior accepted frame. Semantic checks retain the live preview and complete handles; no gesture, saved geometry or visual baseline is changed. [#1203](https://github.com/Matysh/houseplan-card/issues/1203)

- Keep the catalog's negative metadata pattern assertion out of executable source inputs, so a newly generated browser manifest cannot invalidate a cold addressed run. [#1201](https://github.com/Matysh/houseplan-card/issues/1201)

- Restore geometry-check preparation for transitive built-manifest readers and inventory the new zero-config synthetic corner fixture without changing saved identities. Keep Select-only graph assertions while reporting module size diagnostically. [#1196](https://github.com/Matysh/houseplan-card/issues/1196)
- Complete the German and French Copy furniture/decor labels. Retained Node checks follow the approved shared header and current release process while preserving measurement, stylesheet ownership and bundle behavior checks. [#1197](https://github.com/Matysh/houseplan-card/issues/1197)
- Keep one explicit loopback port throughout an owned HA E2E lab, retry only bounded bind collisions, and verify ownership before cleaning partial starts. Preserve restart/upgrade origins and save sanitized endpoint evidence. [#1199](https://github.com/Matysh/houseplan-card/issues/1199)
- Collapse detailed reviews and specification sections while keeping the Russian verdict and status visible. Confirm review-before-merge-comment ordering without extra checks or delaying the merge itself. [#1200](https://github.com/Matysh/houseplan-card/issues/1200)
- Use a wide desktop host for canvas gesture camera buttons while retaining the narrow dialog-clamp case and all interaction assertions. [#1198](https://github.com/Matysh/houseplan-card/issues/1198)

- Refresh the synthetic browser/Golden icon fixture from current sources during asset preparation, excluding local capture/private output. Capture provenance records the icon-map checksum; product runtime and visual baselines are unchanged. [#1193](https://github.com/Matysh/houseplan-card/issues/1193)

- Save avoids a duplicate full-config fingerprint walk when caching an accepted config/set response. Every acceptance still computes a fresh hash and retains isolated config/layout snapshots, revisions and rollback behavior. Bounded Save profiling and comparison are recorded for #1153. [#1153](https://github.com/Matysh/houseplan-card/issues/1153)
- Golden capture records the checked-out candidate SHA independently of the workflow event SHA, so fallback reports identify the material correctly while preserving CI provenance and the acceptance checks. [#1191](https://github.com/Matysh/houseplan-card/issues/1191)
- Document reproducible Optimize preflight research: pinned stable/current raw series locate the cost in the shared wall boolean pass; retain the old 250 ms failure and propose separate UI-blocking/reuse work without changing geometry or release gates. [#1172](https://github.com/Matysh/houseplan-card/issues/1172)

- Copy space offers independent furniture and decor checkboxes, both initially off, using the existing UI Kit. Selected objects keep their order and fields with new IDs; the source and copy validation/write lifecycle are preserved. [#1156](https://github.com/Matysh/houseplan-card/issues/1156)
- Keep the vacuum path connected to the actually animated puck across sparse telemetry and full native path catch-up; preserve observed turns, native authority and real context/teleport gaps. Unavailable robots retire stale active pucks. [#1175](https://github.com/Matysh/houseplan-card/issues/1175)
- Connected independent wall corners no longer paint the positive-area join insert as internal cap seams. Union-only full-cap supports preserve the external mitre, openings, hatch depth and raw translucent drawing preview; no saved geometry changes. [#1169](https://github.com/Matysh/houseplan-card/issues/1169)
- Preserve review rounds and correction history in process comments, explain actual status transitions, and append recovery updates without rewriting past events. Repeated delivery does not create another comment. [#1190](https://github.com/Matysh/houseplan-card/issues/1190)

- Keep the room Area administration shortcut out of the touch hit plane on screens without hover, preserving stairs, pan and intentional mouse/keyboard navigation. [#1128](https://github.com/Matysh/houseplan-card/issues/1128)

- `finish` recognizes a task already merged by the server coordinator after a queue admission race, reports successful completion immediately, and preserves real admission-loss diagnostics. [#1187](https://github.com/Matysh/houseplan-card/issues/1187)
- Panel and Lovelace share the adaptive outlined header, direct actions and 44px editor close. Preserve card titles and container sizing. The old phone gear hooks header-menu/header-menu-item/header-menu-scrim are retired; use the direct action hooks. [#1184](https://github.com/Matysh/houseplan-card/issues/1184)

- The process reads Actions review/fallback ZIPs with the REST media type expected by GitHub; release asset downloads retain their binary media type. Existing review results resume without another model call. [#1186](https://github.com/Matysh/houseplan-card/issues/1186)
- Select highlights free closed wall regions using View hover styling and opens room creation on click. Walls draws freely inside existing contours; object selection, room persistence and history keep their existing owners. [#1176](https://github.com/Matysh/houseplan-card/issues/1176)

## v1.84.0-beta.1 — 2026-11-01

- Mixed color and opacity labels fit fully in compact group Properties; ordinary values and 36px field height are preserved. [#1183](https://github.com/Matysh/houseplan-card/issues/1183)

- Editors use shared compact UI Kit actions, trays, palettes and 36px Properties fields. Backup/import, device catalog, icon rules and Help share the same form primitives; long import options wrap on narrow screens. Toolbar dimensions and existing selection, history, save/cancel and permission rules are preserved. [#1150](https://github.com/Matysh/houseplan-card/issues/1150)

- Settings content uses shared UI Kit fields, actions, toggles and surfaces: color/opacity, device preview, Summary, Zigbee, external screens, radar and vacuum. Regular settings targets remain 44px; preview demos keep HA services untouched. [#1149](https://github.com/Matysh/houseplan-card/issues/1149)

- Show doors, windows and gates on room walls in the static dashboard card, with matching wall cuts, tunnel fills and stable framing. Update symbols and cuts after plan changes without rewriting saved geometry; a missing contact keeps the same neutral symbol as the full plan. Mixed line plans with gates retain the full plan's orientation for every opening. [#1171](https://github.com/Matysh/houseplan-card/issues/1171)

- Use the shared UI Kit shell in every dialog and unify basic fields, actions and disabled states, including space copy, print export, Summary settings and variable insertion. Keep dialog actions, select and switch targets at least 44px. Preserve Summary scrolling and wide phone fields, plus save, copy, cancellation and download workflows. [#1148](https://github.com/Matysh/houseplan-card/issues/1148)
- Create rooms directly inside closed wall contours with storage-rounded T joints, without running Optimize first. Optimize preserves connected walls and openings, and existing physical walls can acquire another room owner safely. Real gaps and invalid opening-host changes remain rejected. [#1166](https://github.com/Matysh/houseplan-card/issues/1166)

- Unify View and kiosk controls, notices, device issue details and onboarding with the shared UI Kit and reduced-motion behavior. Show the oversized-plan warning during first-space setup and retain the draft on cancellation. Keep device-card spacing independent of whether settings were opened first. [#1147](https://github.com/Matysh/houseplan-card/issues/1147)

## v1.83.1 — 2026-10-31

- After updating, create rooms directly inside existing closed wall contours with storage-rounded T joints, without running Optimize first. Optimize preserves connected walls and openings, and existing physical walls can acquire another room owner safely. Real gaps and invalid opening-host changes remain rejected. [#1166](https://github.com/Matysh/houseplan-card/issues/1166)

## v1.83.0 — 2026-10-30

Stable promotion of the 1.83 line after beta.6: screen profiles and rotation, threshold alerts, editor tools, cleanup history and light between rooms. See changelog_user_stable_en.md for the full user-facing notes.

- Warm floor navigation avoids a forced stage layout when a complete continuity frame is already steady; cold and recovery paint barriers retain their geometry checks. [#1159](https://github.com/Matysh/houseplan-card/issues/1159)
- Retain up to eight guarded per-floor device-snapshot reuse windows so warm floor returns avoid rebuilding unchanged faces while preserving hidden-state freshness and bounded reset/eviction. (#1161)

## v1.83.0-beta.6 — 2026-10-30

- Keep the space-copy name dialog open when the preceding settings window finishes closing. (#1154)

## v1.83.0-beta.5 — 2026-10-30

- **Device catalog:** restored the standard spacing around an empty search result. [#1151](https://github.com/Matysh/houseplan-card/issues/1151)
- **Dialog polish:** primary Save actions, themed error/selection colors, 44px ordinary controls, correctly scoped footer rows and touch-safe summary hover. Compact editor controls retain their size. [#1145](https://github.com/Matysh/houseplan-card/issues/1145)

- Unify main-panel groups and print controls, keep actions visible as narrow headers wrap, and show clear device icons and Zigbee labels. Kiosk screens always hide control buttons over the plan. (#1132)

## v1.83.0-beta.4 — 2026-10-29

- Keep the correct header height from the first cold Lovelace frame, and avoid forced tab-layout reads when the active space is unchanged. (#1120)

- Open the main House Plan page directly in kiosk mode through /houseplan/kiosk or ?hpkiosk=1. Select one space by its displayed position with /kiosk/N or hpspace=N; invalid positions leave all spaces available. The main-page kiosk uses the full panel without a header, following #1120. (#1103)

- Settings and import dialogs wait for Home Assistant to finish bootstrapping before their components load, preventing a rare missing modal shell on cold entry. (#1125)
- The main-page header adapts to actual content: captions, zoom and floor tabs make room before actions wrap left. The HA menu sits inside this single header; kiosk hides it with the header. Narrow screens retain every action. The active editor close stays centred inside its24px target. Lovelace behavior is unchanged. (#1120)

- Show past Dreame cleanup paths when the archive omits its map slot, using the uniquely proven saved map and existing calibration. Foreign and ambiguous maps remain refused. (#1117)
- External-screen profiles configure main-panel kiosks remotely, with per-field URL overrides and live updates (#1113). Live updates also support authenticated read-only screens. Screen profiles reconnect after an integration reload.

- Rotate the plan smoothly while contact outlines follow upright device badges. Device cards and summary settings share the UI Kit; new/hidden dots remain visible above their shells. Off devices dim their icon, confirmed unavailable devices dim the whole ordinary marker, and tooltips name the state. Light spill is hidden in Plan/Background editors; Properties uses one 1024px card-width boundary. (#1119)
- Undo and Redo retain warm neighboring floors; restoring backdrop and stair edits skips unchanged wall geometry while preserving exact documents and existing refusals. (#1100)
- Moving a wall node reuses the junction baseline only for the exact stored revision, avoiding repeated scans of the previous plan. Existing structural refusals remain unchanged. (#1102)
- Drag stairs and LED vertices smoothly on large plans; their saves and backdrop transforms keep wall geometry warm while stair areas and backdrop placement stay current. (#1098)

- Move openings more smoothly on large plans while retaining warm neighbouring floors. Escape and pointer cancellation discard the opening preview; release keeps the existing saved result and validation. Preview edges follow pan, zoom and quarter turns. (#1097)
- Delete spaces without preparing configuration on the Home Assistant event loop; paired writes and revision conflicts retain their existing behavior. (#1101)
- Static cards coalesce update bursts into one shared read and ignore revisions they already have. Moving devices on the full card refreshes their positions without downloading the configuration again. (#1112)
- #1111: reduce background HA tick work with incremental state projection and demand-based ripple light resolution.
- Confirm geometry edits faster on large floors by sharing the exact wall-union proof between safety and junction checks; current-model edits retain unrelated floors and marker data. (#1099)

## v1.83.0-beta.3 — 2026-10-28

- In ordinary View, right-click a device to choose Device settings, HA more-info, Device card, Hide (or Show on plan for a hidden device shown through the eye), or Delete. Read-only users retain informational commands; writer commands are disabled with a reason. Kiosk keeps its existing refusal and touch hold keeps opening the device card. Delete removes the plan representation only after the existing confirmation. The menu uses the common UI Kit and leaves the current mode, floor and camera unchanged. Viewport resize repositions it; explicit camera/navigation changes retire the old command. (#1089)
- Save settings and device edits on a large house faster: the server validates
  and canonicalises only the floors and devices the save changed, and walks
  states, registries and plan folders only when the save can use the result.
  Saves without removed attachment references also skip the files directory;
  abandoned uploads retain their startup/periodic cleanup. Stored documents,
  revisions, events and errors are unchanged. (#1096)
- Unify dialog dropdowns and the genuine HA icon picker with the UI Kit. Long
  device sources stay within the dialog, and Escape closes the adaptive icon
  picker before its parent form and returns focus to the icon field through
  Home Assistant's native focus API. Dropdowns also keep long Summary forms
  inside their content scroller without adding an outer dialog scrollbar. (#998)
- Save appearance changes and Copy/Delete/Undo/Redo without rebuilding unchanged floor geometry; hidden floors and layers defer display work until needed, while visible values and alarms remain current. Successful Save closes promptly after its confirmed response, and confirmed deletion closes its current form in the same accepted update. A vacuum and its route history remain visible on the configured route's floor even when its dock belongs to another floor. Ordinary saves also retain unchanged device appearances without recalculating them. (#1093)


- Choose the compact floor selector before a warm card first paints, preventing
  a 9px header/stage jump when opening the plan again. (#1092)

- Remove the subtle decorative outline glow in Follow the sun mode; keep the
  changing background, opaque room paper and plan navigation. (#1092)

- Header menus remain clickable above the editor toolbar after animated mobile mode changes. (#1070)
- Keep virtual copying available for a device with a chosen Home Assistant dialog
  target. The copy clears that HA-only target while preserving alarm definitions
  and leaving the source device unchanged. (#1000)
- Avoid repeated full registry work on Zigbee signal updates. Z2M messages and
  cached ZHA polls retain the same readings without blocking HA on every packet;
  device removal, provider changes and late callbacks still retire old data. (#1090)
- Open the thermostat instead of its temperature sensor in HA; optionally choose another own entity for the More Info action and Open in HA button, with localized selection errors. (#1087)
- Configure up to three own-device threshold alarms, with Attention/Alarm levels, exact HA state/attribute comparisons and three-second confirmation on both transitions. Marker, preview and reason card share the confirmed causes; native safety and maintenance keep their meaning. The compact constructor uses common UI Kit controls and HA state choices and keeps changes local until the device is saved. (#1000)

- Show the plan converter on an empty installation and below the HA floor list.
  The floor wizard uses the common compact controls, and converter formats share
  one source with General settings in all four languages. Unavailable guidance
  does not block floor selection or manual creation. (#1020)
- Upgrade old plan representations once at the server load/import boundary,
  preserving their appearance, unknown fields and paired revisions. Interrupted
  conversions resume safely; administrators can export the original snapshot
  through the existing export API for a compatible rollback. Recovery exports
  also preserve an interrupted older coordinate conversion. (#1015)
- Rotate the displayed plan clockwise or counterclockwise in quarter turns,
  remembering each space on this device. Flat/2.5D, editors, Static and PDF
  follow the orientation while device faces and room captions remain readable;
  kiosk orientation comes from the card's `rotation` setting. (#1070)
- Below 360 px, editors may use two header rows while keeping rotation beside
  zoom. View keeps one row with 44px targets inside the card borders; its restored camera and the complete header/stage
  height settle together, including reduced motion. (#1070)
- Keep the phone actions menu usable while changing editor mode, including a
  quick second choice during the header transition. (#1070)
- Preserve the saved camera when a native HA editor toolbar has a fractional
  pixel height and View returns to its single-row header. (#1070)
- Keep the phone's editor-close icon visible on a light card when the desktop
  active-mode highlight is hidden. (#1070)
- Load Lovelace form labels with their settings language catalog; ordinary View,
  read-only and kiosk keep that catalog unloaded. Pending language changes block
  saving until translated labels or the complete English fallback are ready. (#1070)

- Clear previous furniture, shape and image placement previews after a full
  redraw followed by pointer movement; saved decor remains visible. Losing
  pointer capture cancels a rectangle or ellipse draft without saving it. (#1080)
- Bring the approved editor UI into the shared controls: individual selection
  frames, animated colour pickers, predictable new-space defaults, device menus
  and hidden markers. Furniture clicks place on release while dragging pans;
  the grid covers the incoming edge throughout navigation. (#1081)
- Undo and Redo now include device copying and deletion in the Devices editor,
  preserving the same copy ID, placement, settings, links and attachments.
  Batch deletion is one step; long operations show their pending state, and a
  confirmed refusal releases the pending operation. Unconfirmed results keep
  the result check without suggesting another Copy or Delete. (#1073)
- Space tabs fold into a shared UI Kit dropdown at a header width of 1024 px
  or less, keeping floor navigation, settings/add actions and the phone's
  one-row gear/zoom layout available. The field remains readable in light,
  dark and custom themes without loading editor styles. (#997)

- Artificial lamp and LED light passes through internal windows, including
  closed glass, with real jamb and column shadows. Exterior windows remain
  opaque; View, 2.5D and supported Static light share the same rule. (#1079)

- Distinguish user-hidden Zigbee markers from devices missing on the plan.
  Showing hidden devices now updates both route endpoints and diagnostics,
  without changing saved visibility or suppressing genuine source errors. (#1077)
- Remove a spurious internal stroke at a smooth wall bend without changing
  saved geometry, real openings, free caps or hatching, including PDF output. (#1076)

- Avoid rebuilding unchanged walls and light barriers on furniture/decor
  Undo/Redo while preserving the same history and saved result. (#1075)
- Mark terraces and other rooms as letting sunlight through: sunlight can reach
  ordinary rooms through windows beside an exterior-connected chain, while the
  marked rooms receive no rays themselves. Works in Flat and 2.5D; changing the
  option reuses unchanged wall, floor and artificial-light geometry. (#1078)

- Avoid rebuilding unchanged walls and light barriers when applying furniture
  group colour/opacity in Background properties. The toolbar palette remains
  the default style for new objects, not a group editor. (#1071)

## v1.83.0-beta.2 — 2026-10-25

- Create rooms from valid existing off-grid contours without moving their walls.
  Optimize accepts the exact supported alignment of a retained wall carrier;
  unproved trimming, unsupported wall attributes, lost opening hosts and stale
  writes remain refused. Alignment retains the original opening-fit checks;
  valid hosted openings cannot disappear during alignment. (#1061)
- Preview a selected past Dreame cleanup path on this screen without saving
  settings or controlling the robot. Hide restores the latest live path; a new
  cleanup ends preview even when its catalog arrives before live updates.
  Server-confirmed loss of access, hidden/live-disabled devices and retired or
  unavailable sources clear an already shown preview. Ordinary errors loading
  another cleanup retain the valid shown path. The banner's hover feedback
  follows the current pointer modality, including after touch input. (#999)
- Safely delete an intermediate wall node with any Plan tool: join its two neighbours
  without moving them, preserve supported openings and undo the whole edit in
  one step. Unsafe nodes explain why deletion is unavailable. Cancelled or stale
  menus cannot send a late delete. A temporary backend failure keeps the plan
  intact and explains that the deletion can be retried. (#1045)
- Select multiple Background objects with Ctrl+click, all decor with Ctrl+A,
  or furniture with Ctrl+M. Individual outlines show the selection; drag any
  member to move it together in one Undo step. Matching object types share
  independent colour/opacity fields, including opacity-only images. Selection
  can be explicitly rebuilt after another client advances the revision. A
  retained invalid field also blocks group input on a compact desktop. Invalid
  group picker input stays visible and blocks outside navigation until corrected
  or cancelled. Group colour rows leave room for both full mixed-value labels.
  Text contours measure only selected labels and reuse warm geometry. (#1038)
- Arrow keys move a selected free wall, opening or device by one grid cell,
  preserving its offset. Connected walls stay fixed; angled openings follow
  their host's dominant screen axis. Each accepted step supports Undo/Redo. (#1025)
- Restore the full card's current plan when Home Assistant changes its
  connection or user inside the same `hass` object, without another HA tick. (#1056)
- Separate a device being off from losing Home Assistant availability. Confirmed
  offline dims only the icon/value and badge contents; frames and diagnostics
  retain their appearance in Flat and 2.5D. LED strips keep their ordinary inactive shape and
  dim only badge text when present. Unknown/missing readings do not prove offline. (#1026)

- Open a device's House Plan settings directly from View with the new Device
  settings tap action or a right click. Both entries require edit permission
  outside kiosk and keep the current device and Home Assistant context. (#1050)
- Zigbee links and directional arrows also work for devices shown as LED
  strips. A small halo marks the midpoint of the visible path; participant
  highlighting follows its shape and the current plan camera. (#1004)
- Restore the full plan after Home Assistant changes while its card is detached,
  including another removal while loading, without waiting for another HA
  update or page event. Loaded, idle short returns in the same HA context
  retain their existing frame without reloading. (#1054)
- Unify editor action trays, furniture properties, context menus, disclosures
  and text links with the shared UI kit. Decor colours support inline HEX and
  opacity preview with one Undo step; device selection stays blue after hover,
  and Plan Select shows a pointer only on selectable walls. Opening an LED
  context menu cannot leave a canvas pan active after the pointer is released.
  Inline opacity values remain fully readable while editing. (#1051)

- Keep a continuous observed live tail behind a moving vacuum while the
  integration path catches up. Exact native points remain separate; confirmed
  Dreame cleanup starts no longer show the previous current trail. Diagnostics
  distinguish live positions from integration snapshots. (#1049)
- Background editor Properties follow the latest newly drawn object, so immediate
  changes affect that object. New text receives its matching selection frame;
  Escape cancels an unfinished drawing without creating another object. (#1047)
- Read Zigbee signal directly from Zigbee2MQTT and ZHA without enabling
  diagnostic entities. Existing device/room readings use the same values;
  Home Assistant diagnostics remain the fallback. Custom MQTT base topics
  can be configured with Zigbee links off. Revoked or interrupted signal feeds
  also retire cleanly when Home Assistant asynchronously refuses unsubscribe.
  Closed cards stop reading signal data and reconnect to their shared feed cleanly. (#1029, #1053)

- Recover the current Dreame path after transport map/frame resets instead of
  leaving a previous cleanup's trail behind the moving robot. Diagnostics now
  identify an errored last-accepted path explicitly. No history reset or
  recalibration is needed. (#1048)

- Draw decorative lines with successive clicks like walls: Shift aligns exact
  45° directions, Esc ends the chain, and Undo/Redo follows each accepted segment.
  Dragging and pinch navigation do not create lines. Undo/Redo of other edits
  ends the unfinished chain. Properties immediately shows the newest line while
  the tool stays armed. (#1046)

## v1.83.0-beta.1 — 2026-10-23

- Print-dialog format and background selectors retain readable contrast in the
  light theme, including without additional Home Assistant colour variables. (#1036)
- Make the inner fill of switched-off LED strips 30% transparent to the plan
  background; lit strips and the opaque rim keep their previous appearance. (#1043)
- Name the backup export button **Download**: it saves a ZIP or JSON depending
  on the backup. Full ZIP backups keep SVG backgrounds with room labels and
  large raster backgrounds instead of leaving them out as invalid. A plan with
  a door or window off its wall now imports with a repair instead of being
  refused: an opening next to a free wall is put back onto it, the rest stay in
  place without a wall after confirmation. An opening without a wall is never
  placed over another opening. Older versions refuse a ZIP whose SVG background
  they would not have packed themselves. (#1033)
- Device contacts snap to both wall faces in a corner and use an exact pitch.
  Groups reflow as values or sizes change, may safely separate if they cannot
  fit, and keep their applicable reference on reload. Virtual-only contours
  stay dashed; wall-coincident strokes, small contour teeth and the mobile
  two-row value step are removed. Live updates do not save or add Undo entries.
  (#1003)

- Centre room names over their readings in downloaded SVG files after omitting
  the Home Assistant Area link. Live captions with the link keep their existing
  alignment and actions. (#1039)
- Add Bring to front / Send to back above Delete in the Background properties
  panel, plus a four-action decor context menu. Right-click selects its object;
  order commands retain that selection. Copies appear beside their source and
  share the uploaded image file while keeping independent properties. All
  commands use the existing saved order and Undo/Redo. Secondary actions remain
  fully visible in narrow panels. (#1035)

- Download an architectural PDF or an SVG of the current View from one print
  dialog. SVG keeps the displayed projection, colours and optional devices,
  with transparent, current or custom background; PDF printing and its browser
  preferences are unchanged. (#1036)
- Configure wall lines/hatching, room captions, custom room fills and wall-body
  fills independently in each space. A room can override its entire caption
  (name and readings). Existing colours and opacity are preserved. Wall fill
  moved out of General Settings; the pre-stable `gs-wall-fill` E2E field is
  replaced by `space-wall-fill` in Space Settings. (#1037)

- Extend the declared E2E selector contract to scene geometry, device groups,
  vacuum/decor/light results, summary controls and settings fields. Interface,
  behaviour and saved configuration are unchanged. (#1011)

- Load Zigbee topology immediately after enabling links without reopening settings.
  The explicit action saves all dialog changes before updating Z2M or reading
  ZHA, keeps settings open, and never loads after a failed save. (#1031)

- Centre and unify the three colour-picker thumbs. Each shows the selected
  colour; saturation and brightness tracks now show their actual colour range. (#1008)
  Hover and keyboard focus share an accent ring that strengthens while dragging.
  Colour updates keep the popup in place throughout the input frame.
  Keyboard focus remains visible under the pointer in high contrast mode.

- The external plan converter accepts a Home Assistant `picture-elements`
  card: the image becomes the backdrop reference and the state icons, badges
  and labels become devices and live text at the same positions. The page
  measures the image file locally or takes the size typed in. Entityless icons
  and service buttons retain supported exact Run actions and confirmation;
  unsupported actions become safe information/no-op. Confirmation on information
  or no-op actions is reported as inactive. Loss codes, source indexes
  and transferred/partial/skipped counts are shown before download. (#1022)
- Show a waxing moon lit on the right and a waning moon on the left, keeping
  the north-up surface drawing unchanged across all backgrounds and cards. (#1006)
- Give each vacuum its own path colour and transparency, with a thin unoutlined
  blue default. Refresh the vacuum settings, map cards and diagnostics to match
  the accepted UI Lab design; colour previews can be saved or discarded.
  Diagnostics retain map IDs, including legacy calibration maps, with compact
  rows and accent-coloured disclosure headings, using the shared dialog kit.
  (#1002)

- Explain incomplete Zigbee diagnostic data in a collapsed “Why the data is
  incomplete” block at the end of each source section, including affected
  nodes, reported scan failures and unresolved routes. (#1005)
- Use shared dialog sections, spacing, action/help interactions and disclosures
  across settings and auxiliary dialogs; hidden fields keep a consistent layout. (#1007)
  Existing Zigbee incomplete-data disclosures retain compact status typography
  and native controls across live theme changes.
  Source-picker triggers retain the same padding and focus shape as ordinary actions.
  Conditional colour/brightness fields keep their separators and the approved toggle density.
  Palette subgroups retain their undivided layout.
  Context links and source headings stay grouped with their controls.

## v1.82.0 — 2026-10-21

- Promote the tested v1.82.0-beta.6 product to stable without new visual or
  behavioural changes. See the authored RU/EN stable notes for the full 1.82 line.

## v1.82.0-beta.6 — 2026-10-21

- Restore the native HA icon picker's themed field without a second focus
  outline, and space the manual “Active when” value from its selector. (#995)
- Restore rooms with hosted doors/windows after deleting them with Keep walls:
  Undo, Redo and recreation preserve the same wall and opening without a save error. (#996)

- Search own-device entities inside the expanded icon-state-source list;
  Escape closes only the list, without adding another field to the form. (#991)

- Keep the Home Assistant device list closed when it first appears. Escape
  closes only the expanded list and retains the device-creation draft. (#989)
### #990 — Unsaved-changes confirmation

- Smoothly open the discard confirmation, match the settings close-button
  motion, and suppress only its automatic initial focus ring. Keyboard focus,
  reduced motion and Keep/Discard behaviour remain unchanged. (#990)
- Keep device settings open while selecting, clearing or dismissing the Home
  Assistant icon picker, and remove its duplicate field border. (#988)
### #993 — Compact editor buttons in the header

- When the House Plan header is 1024 px wide or narrower (in the panel: Home
  Assistant without its sidebar), the Plan, Devices and Background editor
  buttons show only their icons. The name stays in the tooltip and in the
  button's accessible name; phones up to 480 px keep the gear menu. (#993)

## v1.82.0-beta.5 — 2026-10-21

- Simplify icon activity settings: no separate entity search, clear automatic
  and manual modes with contextual help, and one exact manual state. The
  bounded full-width preview now puts readable source and state explanations below
  the device image. (#979)

## v1.82.0-beta.4 — 2026-10-21

- Do not read or expose a foreign or disabled saved icon-state source in the
  device settings form's current-state hint. Keep the saved choice available
  for explicit correction without changing it on read. (#978)

- Choose an own-device entity for ordinary icon activity, optionally list exact
  active states and see the reason in the live preview. Device actions, safety
  and special states, values and light output keep their existing sources. (#977)
- Match the approved UI Lab secondary surfaces: consistent Help, PDF, Devices
  and Icon rules, joined summary controls and cleaner sun previews. Dialogs
  close smoothly without a return-focus flash; failed operations retain drafts.
  Background Delete activates with one click after a tool palette. Invalidated
  confirmations disappear immediately rather than retaining stale decisions.
  Device row actions stay reachable above the footer on small screens; feedback
  message and JSON fields retain their intended height. Closing confirmations
  no longer trap the next form's focus or validation warning. Warm editor
  remounts reconcile a changed scene size so visible wall nodes stay clickable. (#976)

- Allow immediate ZIP-import retry after closing or cancelling its preview,
  including cancellation before the server reply is received. A failed ZIP
  cancellation after losing admin rights does not block legacy JSON import. (#971)
- Restore backups despite stale radar, vacuum-floor and device-control links,
  preserving the plan and reporting disabled features or removed links. Export
  validates and repairs only its copy, with explicit consent before downloading
  a repaired backup; the working plan stays unchanged. (#973)
- Explain all active device alarm sources in the info card and preview.
  Verified Home Connect maintenance reminders use a passive yellow wrench
  instead of red alarm pulsing, including while the appliance is off.
  Keep the service glyph aligned at every marker scale. (#972)

- Release closing comments link the exact full CI proof and both pinned
  changelogs. Strengthen vacuum generation witnesses and bound the
  version-recovery QA action without relaxing its refusal checks. (#970, #974, #975)

## v1.82.0-beta.3 — 2026-10-19

- Add live position and native paths for supported official Ecovacs maps,
  with context-owned manual alignment of the translucent floor image on an existing plan
  and current telemetry across equivalent HA timestamp formats, without
  changing position sampling for other vacuum integrations. (#939)

- Keep save errors readable above Home Assistant and native dialogs without
  losing edits or changing retry behaviour. Nested dialogs share one notice. (#956)
- Match the approved editor UI: compact Properties sections, Rooms and Shapes
  menus, icon-only history, shared delayed tooltips, matching information
  bubbles and grouped header actions. Touch taps keep their original actions.
  Clarify window opening sides, simplify selection cues, unify column rotation,
  dim stairs in Background, and align Inbox filters and Save captions. Summary
  controls respect reduced motion. Keep the descriptive Devices and Icon rules
  hints in all four interface languages. (#963)

- Prefer the integration's complete vacuum path and session information over
  inferred dock/time boundaries, including when opening a plan mid-cleanup.
  A valid empty response now removes the stale current trail. Add an optional
  new path after docking for position-only fallback sources. (#940)

- Improve review-material retention, Windows checks, sealed review continuation,
  nightly witnesses, full smoke execution and bounded Git-fixture cleanup.
  Add the portable local UI Lab development tool.
  (#957, #960, #961, #962, #964, #965, #966, #967, #968, #969)

## v1.82.0-beta.2 — 2026-10-19

- Keep the complete opacity caption visible beside the wider numeric field
  in the shared colour picker. (#955)

- Remove the old footer border and inset from LED representation actions in
  Device settings, keeping a single divider and the approved field alignment. (#955)

- Clarify inherited glow radius and explain how to override or clear it,
  matching the approved Device guidance without storing the displayed default. (#947)

- Undo removal of a previously saved manual radar inside Device settings,
  preserving other edits, calibration and opaque future profiles. (#947)

- Keep normal device profile button sizing and typography beside contextual help. (#947)

- Restore agreed vacuum and radar field help, including immediate vacuum saves and the radar room. (#947)

- Room settings use the approved “No fill” label; all five own fill-mode
  labels are checked against the immutable reference. (#946)
- Restore the approved Room metrics group in climate-device basics, with
  contextual temperature help pointing to the current value/badge section. (#947)
- Centre Save lettering across the four interface languages and keep profile
  action buttons at the common touch size; avoid an extra navigation wrap.
  Preserve alignment with inherited demo typography as well. (#955)

- Match the approved Vacuum and Radar sections: clear property groups, shared
  switches and menus, named target actions, and expandable map/route diagnostics.
  Existing device values, calibration and write boundaries are preserved. (#947)

- Keep the Room sizing hint and preview in sync with the independent Space
  name and reading sizes, including the Room multipliers. (#945)
- Keep the LED representation explanation beside its action as contextual
  help, matching the approved Device layout; align action guidance and detail
  dividers with the same reference. (#947)
- Wide Plan, Devices and Background editors share a Properties panel for precise
  position, dimensions and appearance. Full dialogs remain available; device
  size/angle join Undo, text supports caret-aware HA variables, and main plan
  images have saved opacity. Fields wait for the current save before accepting
  more input. The panel follows the browser theme when HA supplies no explicit
  mode ([#931](https://github.com/Matysh/houseplan-card/issues/931)).
  Room context, solid colour previews, reset icon and removal hints follow the
  approved Properties design; native full dialogs preserve draft handoff. (#931)
- Keep the Room sizing hint and preview in sync with the independent Space
  name and reading sizes, including the Room multipliers. (#945)

- Unify help, button hover and stable sizing across all four settings dialogs;
  select window-ray origins directly from previews and keep100% fully visible
  in the shared colour picker. Align switch tracks and help icons with rendered
  label text, including wrapped labels. Keep palette help beside its final word,
  compact temperature fields and consistent full-width glow controls. Centre
  the visible Save lettering and icon inside all four dialogs, and remove extra
  space between profile headings and their first switch. (#955)
- Repair the hidden-device browser witness for linked virtual-light actions;
  keep the existing nightly mutation and product behavior unchanged (#953).
- Keep room-assignment guidance beside the Device room field and show the Home Assistant binding name separately from the custom plan label. (#947)

- Development checks reuse verified unchanged product inputs across metadata
  commits and pushes, keep Git/process checks fresh, and separate golden from
  the full smoke matrix. Direct producer evidence bridges branch caches (#954).
- Match Device v6 with compact binding choices, a separate Home Assistant field, the existing MDI picker and named footer actions; long radar lists also fit the native HA dialog on phones. (#947)

- Match the approved compact Room v4: separated identity fields, a compact comfort range and visible saved/draft status. (#946)

- Match Space v7 with one plan-source list, a full image preview, paired image actions, grouped metrics and named mobile footer actions. (#945)

- Administrators can back up the complete plan as a ZIP with used images and
  saved Zigbee links, restore it on another installation and undo the restore.
  Missing images require explicit consent; space transfers and ordinary-editor
  backups keep JSON ([#936](https://github.com/Matysh/houseplan-card/issues/936)).
  Proxy size rejections produce a useful message; an HTML gateway page is
  never downloaded as a fake ZIP.
- Keep the approved header, footer insets and section dividers in Home Assistant's native dialog. (#948)

- Settings actions, including Cancel, have a visible themed hover and focus state. (#948)

- Align maintenance rows and converter copy with approved General v10, including supported YAML/JSON inputs. (#948)

- Match v10 palette cards with separate headings and contextual help, and show actual space override values. (#948)

- General v10 visual acceptance: place the 2.5D switch in Appearance and use the real day-cycle palette for dawn/day/dusk/night previews and complete fallback guidance. (#948)

- Compact help controls inherit their size from each settings dialog, preserving
  the layout of the device catalogue ([#948](https://github.com/Matysh/houseplan-card/issues/948)).

- Settings toggles use the same compact spacing and keep help next to wrapped
  labels across all four forms ([#948](https://github.com/Matysh/houseplan-card/issues/948)).

- Zigbee settings ignore dismissed discovery entries, and General settings show
  only the applicable undo operation. Menu items animate hover and respect reduced
  motion ([#948](https://github.com/Matysh/houseplan-card/issues/948)).

- General settings follow the approved layout: full-width colour and radius controls,
  compass guidance beside its value, and a persistent save status ([#948](https://github.com/Matysh/houseplan-card/issues/948)).
- Device settings share five consistent sections, with extra Vacuum/Radar pages only when applicable. The real MDI picker and live face remain; previews keep a standard size, rotate the icon and retain unavailable sources. Old manual radar profiles remain editable in Details; new radar setup is offered only for recognized hardware. Shared settings surfaces, footers and controls follow the approved mockups and active HA theme ([#947](https://github.com/Matysh/houseplan-card/issues/947)).

- Room settings use one compact form and one inherited fill menu. Name and metric sizes have independent controls and a clearly labelled sample with icons and CO₂ ([#946](https://github.com/Matysh/houseplan-card/issues/946)).

- Space settings now have four clear sections, independent room-name and metric sizes, and a local battery-display policy. One switch controls room borders and opening symbols; inherited background and north controls show their source ([#945](https://github.com/Matysh/houseplan-card/issues/945)).

- Settings lists share an animated, keyboard-accessible menu across supported browsers, including the dialog-owned fallback when Popover is unavailable ([#948](https://github.com/Matysh/houseplan-card/issues/948)).
- Room cards can show CO₂ in ppm, with an automatic room average or a selected
  sensor. Off by default; room tooltips and previews use the same reading.
  Main plan and kiosk, Flat and 2.5D ([#920](https://github.com/Matysh/houseplan-card/issues/920)).
- Removed “House darkness” and its uniform room dimming from every plan view.
  Lamp/LED glow, room colours and backgrounds remain; old plans open without
  requiring a settings reset ([#943](https://github.com/Matysh/houseplan-card/issues/943)).
- General settings use six named sections, a full compass, four background
  previews, one color/opacity picker per color and a permanent Moon status. Zigbee diagnostics explain
  installed integrations, dated maps and background scans; import/export keep
  unsaved changes behind the existing discard confirmation. The form adapts to
  mobile screens and live Home Assistant themes
  ([#948](https://github.com/Matysh/houseplan-card/issues/948)).

- Grouped and wall-snapped device outlines stay aligned when zooming and use
  the same border thickness as ordinary markers
  ([#951](https://github.com/Matysh/houseplan-card/issues/951)).

- Devices includes virtual markers, a precise space filter and confirmed batch
  deletion. Selection stays within the filtered list; unavailable HA bindings
  can be deleted without pretending they can be shown or hidden. The add button
  is now called “Add device” ([#930](https://github.com/Matysh/houseplan-card/issues/930)).

- Opening an existing plan starts with Select, so the first click does not
  begin a new wall. Empty floors still start with Walls; new-space and copy
  workflows keep their drawing start
  ([#928](https://github.com/Matysh/houseplan-card/issues/928)).
  Legacy-invalid wall identifiers no longer prevent entering Select; unsafe
  node handles stay hidden without changing or repairing saved geometry.
- Vacuum paths recover when an exact map route becomes available and restore
  already recorded positions when the card opens during cleaning. The robot,
  path and live tip use the same map camera; unrelated camera updates no
  longer interrupt that run. Diagnostics explain why stored points are hidden
  ([#918](https://github.com/Matysh/houseplan-card/issues/918)).
- The header eye reveals hidden devices as ordinary devices, with their light,
  effects and controls. This browser remembers the choice per user and card;
  saved visibility and the current camera stay unchanged
  ([#919](https://github.com/Matysh/houseplan-card/issues/919)).

## v1.82.0-beta.1 — 2026-10-17
- Help & feedback can attach extended diagnostics: linked settings and display
  decisions, normalized statuses, robot calibration/routes and bounded path
  samples. Coverage and gaps are visible before sending; consent remains off
  by default and older integrations are explicitly labelled as limited
  ([#942](https://github.com/Matysh/houseplan-card/issues/942)).
  Refresh never silently broadens attachment consent after an integration update.

- Background resizing no longer rebuilds unchanged walls for device outlines,
  avoiding a pause when a decor transform ends
  ([#935](https://github.com/Matysh/houseplan-card/issues/935)).

- In the device editor, right-click → “Copy device” creates an independent
  virtual copy nearby, retaining appearance, attachments and incoming/outgoing
  control links. Names use the first free number from 2; an LED source becomes
  an ordinary copied icon without taking the original strip. Copying sends no
  equipment commands ([#935](https://github.com/Matysh/houseplan-card/issues/935)).
  A refused control graph asks the user to check the original links without
  changing the original settings.
  The LED selection target keeps a separate test hook from ordinary icons.

- The converter omits signed or unrecognised backdrop URLs with a visible loss
  report, rather than carrying access signatures into an export. Plain image
  links and bounded version/size/format selectors remain supported
  ([#941](https://github.com/Matysh/houseplan-card/issues/941)).

- The external plan converter supports Easy Floorplan YAML/JSON, including
  compatible device/Area bindings, values, furniture, text, backdrop references
  and lighting settings. Scale is estimated automatically and losses are
  reported before download. Sweet Home 3D now emits the current wall model and
  retains independent walls and wall-only floors
  ([#937](https://github.com/Matysh/houseplan-card/issues/937)).
  A missing explicitly selected Easy reading keeps an icon instead of silently
  switching to another entity; malformed boolean settings are refused.
  Imported lighting/compass options use effective space settings; output also
  respects the current backend's object and geometry limits.

- Devices can snap to physical wall faces and join nearby markers into a shared
  Flat outline, following the designer reference. Dragging still moves only one
  device, with exact-position Undo/Redo. Snapping/Alt controls only these new
  magnets; equal spacing remains independent. 2.5D keeps its previous tiles
  and unchanged fitted badge geometry reuses the contact index. Cold face sizes
  are measured in one layout batch rather than separately for every value;
  saved contacts first discard distant wall faces before exact geometry checks
  ([#866](https://github.com/Matysh/houseplan-card/issues/866)).

## v1.81.0 — 2026-10-16

- Stable promotion of the owner-accepted v1.81.0-beta.4 product, with no further
  runtime changes. User-facing release notes cover the changes since v1.80.1;
  the detailed beta history remains below.

## v1.81.0-beta.4 — 2026-10-15

- Returning to the page while a released marker move is being saved no longer
  loses the accepted position's Undo to an older reload snapshot
  ([#902](https://github.com/Matysh/houseplan-card/issues/902)).

- Device previews follow the card's selected language, including live language
  changes. A changed Home Assistant context shows a human placement-save error,
  and Optimize reports ignore inherited or non-string owner names
  ([#907](https://github.com/Matysh/houseplan-card/issues/907)).
- The edited wall stays highlighted while its thickness dialog is open, even
  when moving the dialog or navigating the plan
  ([#911](https://github.com/Matysh/houseplan-card/issues/911)).
- Late vacuum path replies and Optimize/import Undo completions no longer replace
  a plan, history or busy state after switching Home Assistant connections/users
  or detaching the card ([#901](https://github.com/Matysh/houseplan-card/issues/901)).
- Cancelling a backdrop move, resize or rotation immediately restores the
  normal cursor. Esc, touch cancellation and loss of pointer capture clear
  the preview without saving; the next drag works immediately
  ([#908](https://github.com/Matysh/houseplan-card/issues/908)).
- Selecting a wall-thickness value or using the LED device picker no longer
  moves the plan. The thickness dialog can be dragged by its background and
  label, stays inside the stage, and keeps its screen position while the plan
  moves ([#900](https://github.com/Matysh/houseplan-card/issues/900)).
- Successful Zigbee2MQTT maps survive Home Assistant restarts as stale data.
  Update removes the old map before scanning; saving links OFF clears all maps.
  A failed durable clear refuses the change instead of reporting success.
  Storage failures are explained without promising that an unsaved map will
  survive a restart. Explicit Update or saved OFF can recover a rejected cache;
  an old read error no longer permanently blocks these actions
  ([#912](https://github.com/Matysh/houseplan-card/issues/912)).
- Zigbee hover mapping reuses unchanged registry data across unrelated Home
  Assistant updates, while registry, marker and account changes still rebuild
  the exact mapping ([#906](https://github.com/Matysh/houseplan-card/issues/906)).

## v1.81.0-beta.3 — 2026-10-15

- Doors and windows hosted by a partition now follow it while dragging,
  not only after release. Esc and Undo remove the preview without leaving
  an old visible copy ([#861](https://github.com/Matysh/houseplan-card/issues/861)).

- Device-card toggle buttons respect the marker's enabled confirmation setting
  without switching a neighbouring entity or controls group. A confirmation
  opened before switching HA connections or users cannot act in the new context.
  Door lock badges
  can be reached with Tab and opened with Enter or Space; they still only show
  information ([#849](https://github.com/Matysh/houseplan-card/issues/849)).
- Editor guides no longer refer to hidden or LED-replaced icons; Walls guides
  follow the actual snapped endpoint. Leaving a page during an unfinished
  marker drag, switching floors or reconnecting the card restores its visible
  position without a ghost save or click
  ([#893](https://github.com/Matysh/houseplan-card/issues/893)).
- General settings now control Zigbee signal visibility for the whole home.
  Spaces offer Use general settings / On / Off; saved historical On values
  inherit, while existing Off choices and YAML `show_signal: false` remain
  exceptions. Explicit space On overrides both. The two visual card editors
  no longer duplicate this setting ([#876](https://github.com/Matysh/houseplan-card/issues/876)).
- Light updates on large plans now reuse unchanged device faces instead of
  rebuilding them all. Linked and virtual lights still update in the same
  Home Assistant frame, with the same appearance and controls
  ([#895](https://github.com/Matysh/houseplan-card/issues/895)).

- Switching Home Assistant connections no longer lets a late old-server
  notification interrupt the new plan's initial config/layout load
  ([#890](https://github.com/Matysh/houseplan-card/issues/890)).

- Kiosk carousels resume after zoom or pan: after 60 idle seconds the plan fits
  the screen, and local dialogs hold the floor until closed. Arrivals remember
  Fit all only for that floor on this screen. Changing floors closes old device
  and door cards; confirmed actions refuse deleted, moved or rebound targets
  ([#846](https://github.com/Matysh/houseplan-card/issues/846)).
- A cancelled or interrupted device press no longer opens its card later or
  switches the device. Returning from the background admits the first fresh tap
  without admitting old gesture tails; normal touch room-name taps still fit
  the room after implicit capture loss
  ([#847](https://github.com/Matysh/houseplan-card/issues/847)).
- Device settings can hide only that marker's system Zigbee-signal line. Entity
  markers read their own physical device's LQI without changing their controls;
  room LQI counts each physical radio once. Zigbee hover uses a stable device
  or first configured entity representative, including when another channel is
  hovered, and routes stay aligned after resizing without repeated empty-overlay
  rendering while provider data is absent. Embedded floor cards share the same
  registry-owned diagnostic index across live state updates
  ([#867](https://github.com/Matysh/houseplan-card/issues/867)).
- Door cards show their current lock/contact names and refresh when the plan
  changes. Device settings opened in View survive a warm remount visibly;
  HA Area links have their own keyboard/touch button while the room name still
  fits the room without shifting between View and Plan. The Area icon keeps
  its painted alignment inside the larger touch target. Device-bound Zigbee2MQTT
  light groups share the group icon, and non-carousel kiosks can update while
  enlarged without losing their floor or camera. A later account/placement
  change cannot inherit a delayed restoration
  ([#894](https://github.com/Matysh/houseplan-card/issues/894)).
- A persistent, named notice now explains failed View tips/live updates,
  summary or Zigbee loading. One explicit retry uses the same build's hashed
  root; a failed dependency or foreign build leaves reload-only advice. Kiosk
  shares its existing safe one-per-build reload budget, and manual recovery
  respects the editor's discard decision. Root retries retain public exports
  even when the summary editor shares helper chunks ([#848](https://github.com/Matysh/houseplan-card/issues/848)).

- Saving no longer falls back to an old cached plan when Home Assistant reapplies
  card options. Refused vacuum-map edits and New acknowledgements restore their
  own changes, and save-permission errors name saving rather than backup import
  ([#890](https://github.com/Matysh/houseplan-card/issues/890)).
- Walls drawing keeps every redo point after repeated Undo; rejected physical
  saves preserve independent Background/other-floor history without restoring
  refused walls. Node-move messages now distinguish conflicts, geometry proof
  refusals and temporary connection/backend failures; fixed-floor history uses
  the same honest message for Undo and Redo ([#891](https://github.com/Matysh/houseplan-card/issues/891)).
- Optimize offers a separate safe cleanup preview for unused positions in
  deleted spaces, followed by Apply and paired Undo. Live/hidden owners,
  live-room scale and unknown data are preserved. Archived positions are counted
  separately, vacuum warnings point to segment settings, and permissions match
  Houseplan write access. Changed preview evidence requires fresh confirmation;
  a retired response cannot replace another HA user's plan
  ([#892](https://github.com/Matysh/houseplan-card/issues/892)).

## v1.81.0-beta.2 — 2026-10-14

- View device cards no longer offer editing to read-only users or kiosk.
  Direct, delayed and warm-restored device-editor entries cannot bypass the
  permission gate or clear the New flag. Room Area navigation is HA-admin-only
  outside kiosk; Plan keeps its passive draggable icon for non-admin writers
  ([#844](https://github.com/Matysh/houseplan-card/issues/844)).

- Wall-node moves and Undo on older plans now build the same wall catalogue in
  the browser and server. Valid short contour edges no longer cause a server-only
  refusal; stair ID collisions, Unicode lineage order and boundary thickness
  inheritance have shared regression coverage and mandatory TS/Python CI parity
  ([#845](https://github.com/Matysh/houseplan-card/issues/845)).
- Device editor: a marker dragged in line with two others snaps to the point
  that repeats their spacing, at either end of a horizontal or vertical row,
  and both equal gaps are shown as thin dimension lines with their length.
  The pull is 6 px at any zoom, the stored point is exactly the shown grid
  node, and the fourth and further markers repeat the same step. Nothing
  changes in View or kiosk
  ([#873](https://github.com/Matysh/houseplan-card/issues/873)).
- On a large plan a sensor update no longer recomputes unchanged devices,
  LED strips and light geometry; the picture is the same, with less work.
  A tick of a sensor shown on the plan now resolves only the marker that reads
  it, keeps the LED strips' frame and tubes, and reuses the light graph and the
  walls' light fingerprint; a light, a door or any setting still updates in the
  same frame as before
  ([#850](https://github.com/Matysh/houseplan-card/issues/850)).

- Vacuum paths preserve turns, reversals and gaps without blind thinning.
  Supported Dreame ordinary cameras can provide full server-recorded paths;
  uncertain cleanup identity falls back safely to positions. The device
  diagnostics show path source, quality and received/stored/drawn point counts
  without letting corrupt metric samples interrupt recording. Limited paths
  show their real endpoint separately without bridging the omitted part;
  legacy input limits are reported instead of looking like missing data
  ([#872](https://github.com/Matysh/houseplan-card/issues/872)).

- A refused Undo or Redo of an ordinary Plan or Background operation no longer
  silently clears the whole history. An operation on a floor that this card's
  fixed `floor` does not show stays in place with a message on how to reach it,
  and a temporary failure asks to try again; only an operation that can never be
  restored is removed, named with its reason, while the other steps keep their
  order. One press never applies the next operation. An active wall chain keeps
  its points on a temporary refusal and ends without touching saved walls when
  its step is removed
  ([#883](https://github.com/Matysh/houseplan-card/issues/883)).
- Walls and node moves: the end of a horizontal or vertical wall now snaps to the
  line through the end of a parallel horizontal or vertical wall when the pointer
  is within 8 screen pixels, instead of only showing a guide while the grid
  decides. It lands exactly on that coordinate, even off the grid; an endpoint,
  wall axis or contour closure still wins, and slanted walls are unchanged. When
  dragging a node in Select, the same magnet combines with straightening a wall
  ([#885](https://github.com/Matysh/houseplan-card/issues/885)).
- Optimize plans no longer ends in a dead end when only old position records
  remain that it could not match to objects. The dialog says there are no
  automatic changes, explains that these records belong to floors that no
  longer exist, are not shown on the plan and can stay, and counts them by
  cause: old per-area lamp groups from before v1.5.0 (named after the HA area
  when its id matches exactly), records whose owner could not be determined,
  and records not checked because Home Assistant data was incomplete. When
  the check ran on incomplete Home Assistant data, **Check again** reloads the
  registries once, waiting at most 10 seconds.
  **Copy diagnostics** now copies every such record without names or
  coordinates, the footer says **Close** when there is nothing to apply, and
  **Details** show a known name before the id. Nothing is removed or written
  ([#869](https://github.com/Matysh/houseplan-card/issues/869)).
- Infrastructure: importing the furniture generator's tolerance no longer
  rewrites tracked art while a parallel unit checks it; explicit generation
  and strict stale-file checks are unchanged
  ([#884](https://github.com/Matysh/houseplan-card/issues/884)).
- Undo and Redo of a wall-node move now work from any Plan or Background tool,
  after a mode or floor change, and right after your own settings edit, instead
  of silently clearing the whole history. The result is shown on its floor once
  the server accepts it; a refusal names its cause, keeps the history, and only
  an operation whose floor changed since is removed. A node can also be moved
  right after your own edit
  ([#843](https://github.com/Matysh/houseplan-card/issues/843)).

- Vacuum paths stay attached to the plan while panning or zooming; their
  animated end follows the robot in Flat and 2.5D views, including pauses
  and live updates during a gesture
  ([#871](https://github.com/Matysh/houseplan-card/issues/871)).
- Unsaved input in new-device and new-room forms now asks before being discarded;
  Keep preserves the draft and restores input focus. A refused room-settings save
  keeps the form open for retry. When a wall chain cannot be finished safely, you
  can keep editing or explicitly leave without deleting already saved walls;
  a cancelled floor switch also keeps the URL on the actual floor.
  ([#851](https://github.com/Matysh/houseplan-card/issues/851)).

- Devices automatically placed in a newly created HA-bound room no longer
  get a new-device red dot. Existing marks and later discoveries are unchanged
  and a cancelled or rejected room save acknowledges nothing
  ([#879](https://github.com/Matysh/houseplan-card/issues/879)).
- Import a House Plan JSON backup directly from the empty screen next to
  Add space, without creating a temporary floor. Cancel and late preview
  responses no longer interfere with a newly opened import. Creating a floor
  on a populated plan is not blocked by settings import
  ([#875](https://github.com/Matysh/houseplan-card/issues/875)).

- A light group (a Home Assistant light group or a Zigbee2MQTT group) without
  a manually chosen icon now shows the group icon everywhere: in the device
  dialog preview, in the “Auto” icon of a newly chosen binding and on the plan
  after saving — not the default chip. Icon rules do not change a group's
  icon; a manually chosen icon still wins
  ([#878](https://github.com/Matysh/houseplan-card/issues/878)).
- Adding House Plan again over previous data without spaces no longer asks
  “Previous installation found”: once the final form is confirmed, the old set
  is archived as with “Start fresh”. Data with spaces, unreadable data or an
  interrupted plan save still shows the menu
  ([#877](https://github.com/Matysh/houseplan-card/issues/877)).
- Closing a room through an existing partition now splits its parent safely,
  preserving neighbouring rooms, unrelated walls and wall thickness. A failed save or config
  reload no longer leaves a room-creation dialog with an inert Save button
  ([#874](https://github.com/Matysh/houseplan-card/issues/874)).
- Saving a device, an LED strip, a vacuum calibration or any plan edit no longer
  deletes stored partitions or columns that fail the current check, and no
  longer drops unknown column fields. Saving stops instead and asks: “Delete
  and save” removes exactly those objects (with the openings on them) in one
  write, “Cancel” keeps the plan as it is
  ([#842](https://github.com/Matysh/houseplan-card/issues/842)).

- When saving a device, an LED strip, a vacuum calibration or a device-zone
  update fails, an earlier edit that was still waiting to be saved is saved
  afterwards instead of staying only in the open tab
  ([#842](https://github.com/Matysh/houseplan-card/issues/842)).

- Undo or Redo of a wall edit no longer saves wall geometry the strict check
  refuses just because that state was once allowed back for display: the save
  is checked and refused with the usual message
  ([#842](https://github.com/Matysh/houseplan-card/issues/842)).

## v1.81.0-beta.1 — 2026-10-12

- Activity colour now matches the actual ordinary pulse in device settings;
  colour and size survive switching Display modes. A late save no longer closes
  the next device dialog ([#865](https://github.com/Matysh/houseplan-card/issues/865)).

- Settings fields have a single focus indicator: the HA icon picker keeps its
  own highlight, while the text fallback and glow radius use their wrapper
  ([#870](https://github.com/Matysh/houseplan-card/issues/870)).

- Select node dragging clips uncovered wall strips together instead of repeatedly
  sweeping the growing floor. Failed grouped stages retain the full historical
  per-edge fallback; geometry, native input and performance budgets are unchanged
  ([#864](https://github.com/Matysh/houseplan-card/issues/864)).

- The front-end/back-end version check now notices a browser still running the
  previous card after a redeploy of the same version: the card and panel are
  registered under a URL that changes with every build, and two builds of one
  version are told apart by their fingerprint. A dev build is labelled — the
  console, “About” (with the commit link) and the Home Assistant integration
  page show `… · dev <sha>` / `+dev.<sha>`; releases and betas look as before
  ([#836](https://github.com/Matysh/houseplan-card/issues/836)).

- Stable user announcements use the shorter title “Релиз Houseplan X.Y.Z”
  (“Houseplan X.Y.Z release” in English), including the saved examples;
  published release bodies remain unchanged
  ([#841](https://github.com/Matysh/houseplan-card/issues/841)).

- Stable user announcements have separate authored histories in
  [changelog_user_stable_ru.md](changelog_user_stable_ru.md) and
  [changelog_user_stable_en.md](changelog_user_stable_en.md): the approved
  heading, short emoji features, bold titles, blank lines and compact links.
  Release bodies and Telegram use this source; this file remains the technical
  task/beta history ([#840](https://github.com/Matysh/houseplan-card/issues/840)).

- Release accounting now uses candidate-bound classifications and milestones
  relative to the previous stable; review-archive checks remain valid after
  archival (#838, #839).
- CLI reports drain stdout/stderr before exit and retain asynchronous write
  errors; repaired mutation witnesses compile and exercise their intended
  fallback, resize and history-boundary cases (#862, #868, #837).

## v1.80.1 — 2026-10-09

- Plan editing: drag wall nodes in Select with translucent original walls and
  a live preview, wall-axis and horizontal/vertical snapping, Esc cancellation
  and Undo/Redo. T/X junctions can slide along their carrier wall; previews
  remain responsive on large connected floors
  ([#803](https://github.com/Matysh/houseplan-card/issues/803),
  [#834](https://github.com/Matysh/houseplan-card/issues/834)).
- Delete a space together with its devices without changing Home Assistant.
  When reinstalling, restore previous plans or start fresh while preserving
  the old data in a permanent archive
  ([#819](https://github.com/Matysh/houseplan-card/issues/819),
  [#820](https://github.com/Matysh/houseplan-card/issues/820)).
- Battery charge on the plan: colour indicators, a low-only display option
  and per-device hiding. Tooltips show a percentage or battery status from HA
  ([#792](https://github.com/Matysh/houseplan-card/issues/792),
  [#806](https://github.com/Matysh/houseplan-card/issues/806),
  [#807](https://github.com/Matysh/houseplan-card/issues/807),
  [#817](https://github.com/Matysh/houseplan-card/issues/817)).
- Zigbee links use parents and active next hops reported by ZHA/Zigbee2MQTT
  instead of an inferred neighbour tree. Zigbee2MQTT map scans continue after
  settings or the browser are closed. Coordinators and devices with known
  outgoing links no longer show the Incomplete data caption
  ([#798](https://github.com/Matysh/houseplan-card/issues/798),
  [#800](https://github.com/Matysh/houseplan-card/issues/800),
  [#816](https://github.com/Matysh/houseplan-card/issues/816)).
- Faster floor switching and room resizing reuse unchanged geometry. View
  cards recover missed updates on return, and kiosk panning no longer opens
  the size dialog accidentally
  ([#814](https://github.com/Matysh/houseplan-card/issues/814),
  [#824](https://github.com/Matysh/houseplan-card/issues/824),
  [#825](https://github.com/Matysh/houseplan-card/issues/825)).
- Small fixes and improvements across the beta line. Update and restart the
  integration as well as refreshing the frontend.

## v1.80.1-beta.1 — 2026-10-09

- Plan / Select: moving a wall node no longer intermittently rejects safe
  neighbouring positions because of numerical noise in computed wall contours.
  Connected-floor dragging reuses unchanged geometry and coalesces pointer
  work; repeated snapped positions keep their preview without rebuilding it.
  Shared corner clipping, reusable unchanged opening masks,
  and local room-floor subtraction further reduce dragging work without
  changing wall-clearance limits.
  Starting a node drag also freezes any in-flight zoom at the presented frame.
  Numerical repair additionally preserves the specific wall contour that owns
  each hole, rejecting ambiguous repairs even when all ring counts match.
  Exactly horizontal and vertical wall faces retain their exact intersection
  coordinate. Local drag changes can reuse unchanged boolean boundaries only
  after proving separation, non-crossing and the actual ownership of holes.
  That proof also rejects crossings, overlaps and interior contacts between
  newly added edges, while preserving their ordinary shared endpoints.
  Unchanged local intersections are also reused with exact enclosure checks.
  Retrying after Esc reuses the unchanged source calculation, and live frames
  no longer repeatedly restore and hide the same source walls.
  Preview drawing also avoids an unnecessary mid-frame layout calculation
  and repeated exact-coordinate conversion.
  One live preview retains translucent original walls; cancel, the latest
  release position, opening cuts and Undo/Redo remain guarded
  ([#834](https://github.com/Matysh/houseplan-card/issues/834)).

## v1.80.0-beta.9 — 2026-10-08

- Plan / Resize: a repeated wall move after saving or Undo/Redo keeps the
  atomic wall catalogue and its room contours in sync. Hidden collinear
  identity points no longer leave a stale seam that falsely blocks the move;
  genuinely unsafe positions still stop at the last safe preview
  ([#832](https://github.com/Matysh/houseplan-card/issues/832)).
  Stored wall IDs, opening hosts/widths and unrelated room fields stay intact.
  A genuine side-wall split at a fixed neighbouring corner also remains
  possible after server rollback; the neighbour's corner is not moved.
  This split is prepared locally without rebuilding remote room geometry,
  retaining custom wall thickness and opening hosts on split children.

- Plan: accepting a geometry edit no longer lets a shared coordinate tuple
  overwrite another room or floor during wall-model adoption. Subsequent
  edits and Undo/Redo retain the accepted geometry and wall IDs
  ([#826](https://github.com/Matysh/houseplan-card/issues/826)).
- Kiosk: the screen-size dialog remains usable after a slightly jittery hold.
  A new click, tap or keyboard button activation works immediately; releasing
  the original hold cannot accidentally close or reset the dialog
  ([#831](https://github.com/Matysh/houseplan-card/issues/831)).

- View: embedded space cards refresh missed plan/device-position changes on
  return. A long return before Home Assistant is ready now waits safely;
  rapidly repeated reconnections no longer accept obsolete responses.
  A rendering timeout no longer pairs new walls and doors with old device
  states; recovery can finish without another HA update
  ([#824](https://github.com/Matysh/houseplan-card/issues/824)).
- Kiosk: a slow pan or floor swipe no longer opens the screen-size dialog
  after three seconds. Small stationary jitter still permits the usual hold
  ([#825](https://github.com/Matysh/houseplan-card/issues/825)).
- Plan / Select: moving a wall node no longer rejects an unchanged far-end
  connection merely because formerly straight walls become angled. Live
  preview and warnings no longer stick or duplicate after HA updates. The
  original walls stay visible at 35% opacity while dragging, including hatch
  and opening cuts, with one active handle; cancel and Undo/Redo remain atomic
  ([#828](https://github.com/Matysh/houseplan-card/issues/828)).
- Zigbee links: lines and arrows are no longer hidden under a device's value
  badge. Where a link ends at a device with a value badge beside it, the line
  and its arrow stay visible on top of the badge, so the direction of the link
  is readable. Device faces and captions still stay on top
  ([#829](https://github.com/Matysh/houseplan-card/issues/829)).

## v1.80.0-beta.8 — 2026-10-08

- Deleting a space now actually removes the robot-map assignments pointing
  into it, as the confirmation already promised. The dock and other maps stay
  unchanged; a rejected deletion removes no assignments
  ([#822](https://github.com/Matysh/houseplan-card/issues/822)).
- Large plans: switching floors and resizing a room no longer rebuild geometry
  that is already prepared — physical bodies and opening passages of each
  floor are kept for the next visit, and one union of the unchanged bodies
  serves every live area of a resize gesture. The plan, areas and placement
  checks are unchanged ([#814](https://github.com/Matysh/houseplan-card/issues/814)).

- Reinstalling House Plan now offers **Restore previous plans** first or
  **Start fresh** when old data remains. Fresh preserves the complete old set
  in a permanent archive; closing the wizard before final confirmation changes
  nothing. The wizard shows space/file counts and the last-modified date,
  with a warning for unreadable configurations. Manual archive recovery is
  documented ([#820](https://github.com/Matysh/houseplan-card/issues/820)).

- Zigbee hover: **Incomplete data** no longer appears on a device with a known
  outgoing route (including remote/unplaced parents), or on a coordinator.
  Incoming-only devices can still show it; stale/error statuses and the overall
  snapshot status are unchanged ([#816](https://github.com/Matysh/houseplan-card/issues/816)).

- Space settings: pressing **Delete** on a space that devices still use now
  scrolls the dialog to the warning and moves focus to it, instead of leaving
  it below the edge so the button seemed to do nothing. The warning has a new
  **Delete space with devices** button: one confirmation names the space and
  the number of devices, hidden ones counted separately, and the space and
  its devices are then deleted in one write. The devices go exactly as with
  **Delete** in their own dialog — position, attachments and robot trail are
  removed and the bindings appear in **Devices → Available again**; Home
  Assistant is not changed. If the plan changed after the confirmation,
  nothing is deleted ([#819](https://github.com/Matysh/houseplan-card/issues/819)).
- Kiosk: holding an empty spot of the plan with a mouse now opens **This
  screen's sizes** every time. After the first hold the next one used to zoom
  the plan instead of opening the dialog, and the plan stopped showing device
  state changes until it was clicked again. A short tap, a cancelled touch, a
  press interrupted by switching to another window and a pinch never open the
  dialog ([#813](https://github.com/Matysh/houseplan-card/issues/813)).
- A door or window added to the plan on another device now appears on the
  full card and on the space card in its sensor's current state right away: a
  closed door no longer shows up open and then swings shut. Real openings and
  closings still animate ([#813](https://github.com/Matysh/houseplan-card/issues/813)).
- 2.5D View: a device reached with the keyboard (Tab) is now drawn above the
  devices it overlaps, as in Flat; the ends of a highlighted Zigbee link stay
  on top ([#813](https://github.com/Matysh/houseplan-card/issues/813)).
- Device tooltip: a battery-powered device's tooltip, on mouse hover and on
  keyboard focus, in Flat and 2.5D, now shows its charge — “Battery N%”, or
  “Battery normal” / “Low battery” when Home Assistant reports only a
  low-battery flag. The line does not depend on the battery-icon settings of
  the plan and is absent when there is no current value; if the device's value
  badge already shows the same battery sensor, the charge is not repeated
  ([#817](https://github.com/Matysh/houseplan-card/issues/817)).
- Plan editor: in **Select**, drag a wall node with a translucent preview,
  original-axis and horizontal/vertical snapping, Esc cancellation and Undo/Redo.
  T junctions slide along their carrier; X junctions bend the transverse wall
  while retaining its far ends. Doors and windows retain their distance from
  the fixed end; unsafe moves are refused atomically. Changing the tool, floor
  or editing permissions also cancels a pending move safely; the toolbar's Undo
  becomes available as soon as the accepted command is recorded. Large plans
  avoid repeatedly clipping distant, disconnected rooms during local edits
  ([#803](https://github.com/Matysh/houseplan-card/issues/803)). The card and panel
  keep their reload message if an update removes an extra shared chunk.
  Noisy previously split T/X walls remain movable; equal-distance snap choices
  no longer depend on endpoint ordering. A second server check independently
  rejects unrelated opening-host changes.
  Exact intersections of an original axis and H/V remain exact after snapping.
  The independent host check also accepts old plans without a saved wall catalogue.
  Keyboard and toolbar buttons remain usable after completing or cancelling a
  node drag; only that gesture's trailing plan click is suppressed.

## v1.80.0-beta.7 — 2026-10-07

- Zigbee links in 2.5D View: the device at the other end of a hovered device's
  link now stays above the link line, as it does in Flat and as the hovered
  device itself does, instead of the line crossing its face
  ([#809](https://github.com/Matysh/houseplan-card/issues/809)).
- Summary panel: after a plan edit, **Total room area** is recalculated only
  for the floors that actually changed, and edits of devices or settings no
  longer recalculate it at all, so on a large house the new value arrives
  sooner. The number and the panel look the same
  ([#769](https://github.com/Matysh/houseplan-card/issues/769)).
- Zigbee links: a map snapshot is now marked “Stale data” after an hour instead
  of five minutes, so a fresh scan no longer looks outdated almost immediately.
  A failed refresh still marks the last snapshot stale at once. Link lines and
  arrows now pass over battery indicators instead of disappearing under them;
  device faces and captions still stay on top
  ([#808](https://github.com/Matysh/houseplan-card/issues/808)).
- In kiosk mode, holding the plan to open **This screen's sizes** no longer
  downloads the editor, and a poor connection no longer shows a "Could not load
  the editor" notice there ([#763](https://github.com/Matysh/houseplan-card/issues/763)).
- Presence radar: **Configure on plan** now shows the outline of the selected
  room. It used to be drawn far outside the setup area, so the mount point,
  direction and reference positions were placed on an empty field. The area
  now frames the plan the same way the card does, including rooms drawn outside
  the original square, and every mark lands exactly where it is clicked
  relative to the outline. Saved radar settings are unchanged
  ([#774](https://github.com/Matysh/houseplan-card/issues/774)).
- The space card no longer swings doors or recolours device markers that did
  not change when the plan is edited elsewhere or its space is changed: each
  door and marker keeps its own drawing instead of starting from its
  neighbour's ([#764](https://github.com/Matysh/houseplan-card/issues/764)).

## v1.80.0-beta.6 — 2026-10-06

- Battery icons now keep their colour readable over light and mixed plan
  backgrounds with a soft size-aware shadow. Each device also has a **Hide
  battery status on plan** switch, so one indicator can be suppressed without
  disabling the default-on global battery display for every device
  ([#806](https://github.com/Matysh/houseplan-card/issues/806)).
- The device battery setting in General settings is now a three-way choice:
  All, Low only or None. Low only keeps just the red indicators of devices
  below 20%, so a healthy house shows no battery icons at all. Update and
  restart the integration too: older integration versions refuse to save the
  new choice ([#807](https://github.com/Matysh/houseplan-card/issues/807)).

## v1.80.0-beta.5 — 2026-10-06

- Battery-powered devices now show a compact charge indicator: green at 60–100%,
  amber at 20–59%, red below 20%, or grey with a question mark when unavailable.
  It sits beside the whole device face without a percentage label. General
  settings can hide it installation-wide; the new option follows the existing
  Display controls without moving them. LED strips have no indicator
  ([#792](https://github.com/Matysh/houseplan-card/issues/792)).

- Fixed creating a room from part of a longer independent wall failing with
  conflicting wall identifiers. The outside wall pieces retain their geometry
  and thickness; no redraw or Optimize workaround is needed
  ([#804](https://github.com/Matysh/houseplan-card/issues/804)).

## v1.80.0-beta.4 — 2026-10-05

- Zigbee links to another space now name the destination device too. Device
  tooltips move around network badges and give them priority only when the card
  is too small to show both ([#802](https://github.com/Matysh/houseplan-card/issues/802)).

## v1.80.0-beta.3 — 2026-10-05

- Zigbee2MQTT map scans now continue in Home Assistant when settings or the
  browser are closed. Reopening restores the elapsed timer and scan stage;
  after 10 minutes you can cancel House Plan's wait without stopping Zigbee2MQTT
  or losing the last successful map. Update and restart the integration too
  ([#800](https://github.com/Matysh/houseplan-card/issues/800)).
- Reloading the integration also clears an old scan from an already-open page,
  so its next explicit scan can attach to the new session, including a retry
  after a temporary reload error ([#800](https://github.com/Matysh/houseplan-card/issues/800)).

## v1.80.0-beta.2 — 2026-10-05

- Fixed Zigbee2MQTT route-map updates timing out after 150 seconds on larger
  networks. House Plan now waits up to 10 minutes for the scan, while stalled
  MQTT setup or publishing still fails promptly ([#799](https://github.com/Matysh/houseplan-card/issues/799)).

## v1.80.0-beta.1 — 2026-10-05

- Zigbee hover arrows now use parents and active next hops reported by ZHA or
  Zigbee2MQTT instead of an inferred neighbour tree. Unknown, stale or incomplete
  routes are identified explicitly; all arrows are solid, with a full-range LQI
  colour scale or a grey/black outline when quality is unknown. Unplaced parent
  labels include the device name ([#798](https://github.com/Matysh/houseplan-card/issues/798)).

- LED Glow temporarily uses a lighter gradient while zooming, without hiding
  the light; full quality returns automatically when zooming pauses. Panning
  and stationary plans keep their original quality
  ([#789](https://github.com/Matysh/houseplan-card/issues/789)).

- Removed redundant card updates when many lights appear together and repeated
  light-barrier calculations within a frame; the light geometry and fades are
  unchanged. Pending LED updates are also cleared when leaving their space or
  disconnecting a card ([#789](https://github.com/Matysh/houseplan-card/issues/789)).

- An on LED strip now shows its light colour inside the outline even when
  Glow is enabled; off strips stay white
  ([#790](https://github.com/Matysh/houseplan-card/issues/790)).

## v1.79.0 — 2026-10-03

- LED strips can now replace device icons: draw and edit their shape in the
  Devices editor, bind them to a device and switch back to an icon without
  losing the shape. Lights cast a continuous, softly fading Glow field
  (30 cm radius by default), clipped by walls and closed doors. Strips work in
  Flat and 2.5D View and on the space card, and survive export/import
  ([#780](https://github.com/Matysh/houseplan-card/issues/780)).
- The optional moon shows its real phase behind the plan at dusk and night
  with any background. General settings › Sun and Moon controls it and
  explains when it is hidden
  ([#661](https://github.com/Matysh/houseplan-card/issues/661),
  [#718](https://github.com/Matysh/houseplan-card/issues/718)).
- 2.5D View keeps the flat plan's layout and camera position: walls grow
  straight up, and device icons and door locks share a consistent height.
  Device state updates no longer shift icons
  ([#713](https://github.com/Matysh/houseplan-card/issues/713),
  [#711](https://github.com/Matysh/houseplan-card/issues/711)).
- Floor switching and entering editors no longer flash room fills; editing
  one floor does not rebuild every other floor
  ([#742](https://github.com/Matysh/houseplan-card/issues/742),
  [#745](https://github.com/Matysh/houseplan-card/issues/745),
  [#746](https://github.com/Matysh/houseplan-card/issues/746),
  [#744](https://github.com/Matysh/houseplan-card/issues/744)).
- Card re-creation preserves the camera and unsaved editor dialogs while
  permissions load; newer mode and floor choices take precedence. An editor
  that fails to load retries only on the next press
  ([#762](https://github.com/Matysh/houseplan-card/issues/762),
  [#756](https://github.com/Matysh/houseplan-card/issues/756),
  [#757](https://github.com/Matysh/houseplan-card/issues/757)).
- Stair links use the pointer cursor in View
  ([#693](https://github.com/Matysh/houseplan-card/issues/693)).

## v1.79.0-beta.7 — 2026-10-03

- Fixed remaining LED-strip rendering defects: clean joins on fractional and
  slightly tilted contours, continuous light without cut-out wedges, and an
  equally soft falloff at both ends and the outside of sharp turns
  ([#788](https://github.com/Matysh/houseplan-card/issues/788)).
- Reduced redundant LED geometry work when moving the camera and computing
  strip lighting, without thinning the light sources or changing their falloff
  ([#788](https://github.com/Matysh/houseplan-card/issues/788)).

## v1.79.0-beta.6 — 2026-10-03

- Fixed rectangular LED strips on wall faces: corners remain exact miters and
  doors, gates and passages no longer pull the stripe or its Glow emitters
  back to the wall axis, causing steps and bends
  ([#787](https://github.com/Matysh/houseplan-card/issues/787)).

- Fixed LED-strip Glow end caps so free ends stay smoothly round at high zoom
  instead of exposing polygon facets depending on nearby walls
  ([#786](https://github.com/Matysh/houseplan-card/issues/786)).

## v1.79.0-beta.5 — 2026-10-03

- Fixed Glow for LED strips with mixed geometry: long free segments no longer
  lose their light when another part of the same strip follows a wall, and
  turns no longer leave isolated polygonal patches. Switching the entity now
  changes only its light and state colour, not the physical strip thickness
  ([#785](https://github.com/Matysh/houseplan-card/issues/785)).

## v1.79.0-beta.4 — 2026-10-03

- LED strips now cast a smooth, continuous Glow field without gradient bands
  or cuts at corners and fade in and out instead of switching abruptly. Their
  default Glow radius is now 30 cm. The device picker scrolls without zooming
  the plan, the radius field has one focus outline, and clicking a strip no
  longer leaves a selection outline while keyboard focus remains visible
  ([#784](https://github.com/Matysh/houseplan-card/issues/784)).

## v1.79.0-beta.3 — 2026-10-03

- LED strips: in the Devices editor, the new «LED strip» tool next to «Add»
  draws a strip on the plan point by point — it snaps to the grid and to wall
  faces and stops at walls, windows and columns, passing doors and passages.
  Bind it to a light (or any device) and the strip replaces the device's icon:
  a two-stroke stripe with the device's value badge at its middle that, when
  the light is on with Glow, casts a soft
  continuous band of its colour (50 cm by default) that does not pass through
  walls or closed doors; without Glow the stripe itself takes the light's
  colour. In the View the whole strip is one tap target, also in 2.5D and on
  the space card (light only with `light_pools`). Any device can switch between
  «Show as LED strip» and «Show as icon» in its settings; the shape is kept
  and comes back without redrawing. Drawing, editing vertices and switching are
  part of Undo/Redo; full and space exports keep the strips, a deleted device
  leaves an unbound strip, and «Optimize plans» reports strips passing through
  walls ([#780](https://github.com/Matysh/houseplan-card/issues/780)).

## v1.79.0-beta.2 — 2026-10-02

- Recreating the card in Home Assistant now keeps the editor camera steady and the
  previous View zoom even when edit permission arrives late. A newer mode or
  floor choice is no longer overridden by that delayed restoration, whether
  the editor has already loaded or is still loading. Moving the plan during
  loading no longer blocks its subsequent resize
  ([#762](https://github.com/Matysh/houseplan-card/issues/762)).

- The moon now appears with any background, not only "Follow the Sun": with a
  static background — the theme's or a colour of your own, for the whole
  installation or a single space — it stands in the same top-left corner behind
  the plan at dawn, dusk and night, in View, kiosk, the panel and the space
  card, while the background keeps its colour. If "Moon over the plan at dusk
  and night" was already on, the moon appears on static backgrounds after this
  update; switch it off in General settings › Sun and Moon to hide it. Under
  that switch a new line tells whether the moon is shown right now and, if not,
  why — daytime, the moon below 3°, new moon or no home location in Home
  Assistant ([#718](https://github.com/Matysh/houseplan-card/issues/718)).
- General settings restored after the card reloads — for example on returning
  to the tab — now show the moon's "Now: …" line too, worked out afresh at that
  moment ([#731](https://github.com/Matysh/houseplan-card/issues/731)).
- Switching floors no longer flashes rooms white and then darker than their
  fill: the new floor appears in its own colours at once, with the usual short
  slide. A real colour change on the same floor — a light turning on, a new
  temperature, hover — still fades smoothly
  ([#742](https://github.com/Matysh/houseplan-card/issues/742)).
- When the editor fails to load (e.g. offline), the card no longer retries on
  its own and repeats the notice every few seconds; the next press retries
  ([#757](https://github.com/Matysh/houseplan-card/issues/757)).
- The space card no longer flashes its rooms when the plan is edited elsewhere
  or its space is changed
  ([#745](https://github.com/Matysh/houseplan-card/issues/745)).
- An editor dialog with unsaved input now survives a card re-creation when
  write access is confirmed late
  ([#756](https://github.com/Matysh/houseplan-card/issues/756)).
- Rooms no longer flash grey or briefly darken when the space settings open or
  the plan editor is entered or left. If you recolour room shapes with card-mod,
  set `fill-opacity` / `stroke-opacity` together with `fill` / `stroke`: a room
  now keeps its transparency there in every state, and a room without a fill
  or border has them at 0
  ([#746](https://github.com/Matysh/houseplan-card/issues/746)).
- After a plan edit, switching to other floors no longer stalls: only the
  edited floor is rebuilt
  ([#744](https://github.com/Matysh/houseplan-card/issues/744)).

## v1.79.0-beta.1 — 2026-09-30

- In 2.5D View the plan no longer moves: rooms, furniture, other decor and room
  names stay exactly where they are on the flat plan, and walls grow straight up
  from it. Every device icon and door lock is lifted by the same distance, the
  wall height, instead of being shifted differently near walls. Turning 2.5D on
  or off, or opening an editor from it, keeps the zoom and position on screen
  ([#713](https://github.com/Matysh/houseplan-card/issues/713)).
- On the "Follow the Sun" background, the moon in its current phase now appears
  in the top-left corner of the scene at dawn, dusk and night, behind the plan.
  It follows the real moon over your home (Home Assistant home location), fades
  in and out as it crosses 3° above the horizon, and is hidden by day and around
  new moon. General settings: the "Sun" section is now "Sun and Moon", with a
  new switch that is on for new installations
  ([#661](https://github.com/Matysh/houseplan-card/issues/661)).
- In 2.5D View, device icons no longer shift when a device changes state (for
  example when a light turns on and shows its brightness); a Home Assistant
  update in a dense plan also no longer re-lays out every icon
  ([#711](https://github.com/Matysh/houseplan-card/issues/711)).
- In View, the mouse cursor over a stair link is now a pointer instead of the
  move cursor; stairs without a valid target now show the plan's ordinary cursor
  ([#693](https://github.com/Matysh/houseplan-card/issues/693)).

## v1.78.0 — 2026-09-28

- Volumetric 2.5D View is now a public General settings option. Device markers,
  room labels and metrics keep stable positions when switching view, loading
  the card and zooming
  ([#649](https://github.com/Matysh/houseplan-card/issues/649),
  [#651](https://github.com/Matysh/houseplan-card/issues/651),
  [#654](https://github.com/Matysh/houseplan-card/issues/654)).
- The Plan editor now supports straight and spiral stairs that can be drawn,
  moved, resized and styled, linked to a target floor and used for navigation
  between floors
  ([#663](https://github.com/Matysh/houseplan-card/issues/663),
  [#676](https://github.com/Matysh/houseplan-card/issues/676),
  [#683](https://github.com/Matysh/houseplan-card/issues/683),
  [#688](https://github.com/Matysh/houseplan-card/issues/688)).
- Phone and tablet UI is more compact and predictable: actions live in the
  mobile menu, editors close consistently, and panning, space swipes and
  double-tap no longer compete
  ([#616](https://github.com/Matysh/houseplan-card/issues/616),
  [#660](https://github.com/Matysh/houseplan-card/issues/660),
  [#691](https://github.com/Matysh/houseplan-card/issues/691)).
- Small fixes and improvements.

## v1.78.0-beta.9 — 2026-09-28

- Touch navigation now keeps ordinary one-finger drags as pan and switches
  kiosk spaces only from a 48 px inner edge with an available neighbour. Two
  clean taps on background, a room fill or a passive room label fit the whole
  plan without first jumping into the room; a single room tap still fits after
  the 350 ms decision window, consistently for touch, mouse and pen
  ([#691](https://github.com/Matysh/houseplan-card/issues/691)).

- Stair outlines, treads, trapezoids and direction arrows now share one 3.6 cm
  physical line weight. It scales with the plan instead of staying fixed in
  screen pixels, remains uniform when a stair is resized or rotated, and uses
  the same physical value in View, the Plan editor and PDF
  ([#688](https://github.com/Matysh/houseplan-card/issues/688)).
- With the day/night background, the plan no longer turns blurry after zooming
  in: walls, hatching and openings stay as sharp as when the page is opened at
  that zoom. Navigating a strongly zoomed plan no longer makes the page flash
  white. The wall hatching of
  [#685](https://github.com/Matysh/houseplan-card/issues/685) is reverted to
  its earlier pattern, which it did not fix and which gained stepped stripe
  edges ([#689](https://github.com/Matysh/houseplan-card/issues/689)).

## v1.78.0-beta.8 — 2026-09-28

- Settled zoom levels now keep physical wall hatching crisp and consistent,
  including fractional zooms and high-DPI screens. The short live zoom/pinch
  animation is unchanged, while the final wall and door/window/gate/passage
  frame is rendered directly at its target scale
  ([#685](https://github.com/Matysh/houseplan-card/issues/685)).

- A floor-link stair in View no longer shows the browser's black-and-white
  focus frame when it receives focus; it can still be reached with Tab and
  followed with Enter or Space
  ([#686](https://github.com/Matysh/houseplan-card/issues/686)).
- The Plan editor now shows device markers as translucent landmarks, exactly as
  the Background editor does: the same markers as View at 35% opacity. They
  never react to clicks, hover or the cursor, so every Plan tool, room label and
  room settings button works through them
  ([#687](https://github.com/Matysh/houseplan-card/issues/687)).

## v1.78.0-beta.7 — 2026-09-28

- Stairs now have two independent line and fill colours with opacity controls. A
  new stair snapshots the current main decor colour and starts with a fully
  transparent fill. Straight flights show an internal 100%/80% trapezoid:
  **Up/Down** flips the taper while the ascent arrow keeps its canonical
  direction, so rotating the whole stair is the way to point the arrow. Both
  straight and spiral stairs now divide their full run into equal intervals
  whose physical size is as close as possible to 30 cm, without a short last
  tread or sector. Valid floor links also consistently use the hand cursor
  ([#683](https://github.com/Matysh/houseplan-card/issues/683)).

## v1.78.0-beta.6 — 2026-09-27

- Manual virtual-light state and the latest vacuum-trail points are now flushed
  when Home Assistant stops, so changes still inside their 0.5 s / 10 s write
  debounce windows survive an ordinary restart
  ([#655](https://github.com/Matysh/houseplan-card/issues/655)).
- Stairs in the Plan editor are drawn like decor shapes: press, drag and
  release to draw a straight flight (the drag direction is the ascent) or the
  square of a spiral stair, while a click still places the default size. The
  selected stair now has the same frame as furniture, painted above wall
  bodies with corner, side and rotation handles whose cursors follow the
  handle's real direction. Resizing moves one side about the opposite one,
  never mirrors or turns the stair, and snaps the dragged side flush to a
  parallel wall face; moving snaps the nearest side and turns the stair by at
  most 5°. A resize or rotation no longer places a copy under the Stairs tool
  or drops the selection under Select, the properties dialog saves sizes above
  one metre exactly as shown, and hovering a stair with a valid target in View
  shows "Go to floor …"
  ([#676](https://github.com/Matysh/houseplan-card/issues/676)).

## v1.78.0-beta.5 — 2026-09-27

- The Plan editor can now place straight and one-turn spiral stair objects with
  physical sizes, automatic 30 cm treads and an ascent arrow. Stairs move,
  resize, rotate and snap continuously to wall faces or each other; their
  footprint is deducted from clean room area without cutting the visible
  floor. An optional one-way target turns a stair into safe floor navigation
  in View, while gestures, broken targets and fixed-floor cards remain inert.
  In either ascent direction, full treads are counted from the lower edge and
  the short remainder stays at the upper edge.
  The target floor is never changed automatically, and the first 2.5D version
  stays flat on the floor plane
  ([#663](https://github.com/Matysh/houseplan-card/issues/663)).
- In the 2.5D plan the metrics row under a room name (temperature, humidity,
  Zigbee signal, lights) no longer drifts while zooming: it keeps the same
  distance from the name at every zoom, exactly as on the flat plan. The room
  label keeps its 44 × 44 px touch target
  ([#665](https://github.com/Matysh/houseplan-card/issues/665)).
- The close **×** of the active editor now sits inside the highlighted tab: the
  accent fill of the active Plan, Devices or Decor tab continues over the
  cross, which is drawn in the tab's text colour, and the keyboard focus ring
  outlines the whole highlighted zone. The tab, the cross and the
  header keep their size and position; on a phone, where the mode tabs are
  hidden, the cross is unchanged
  ([#666](https://github.com/Matysh/houseplan-card/issues/666)).
- The static space card (`houseplan-space-card`) no longer shows a hand cursor
  over device markers and no longer swallows clicks there: the whole schematic
  is inert again, as documented, with an ordinary cursor everywhere and the
  footer button as the only clickable control. The regression came with the
  overlapping-marker fix in v1.76.0-beta.2
  ([#664](https://github.com/Matysh/houseplan-card/issues/664)).

## v1.78.0-beta.4 — 2026-09-26

- The main toolbar is steadier and more compact: its editor close **×** now
  occupies the reserved place immediately after the active editor button, the
  gap before zoom is halved, and the header width stays fixed while switching
  modes. On desktop the summary-panel settings and show/hide buttons remain
  available in every editor (the panel itself still appears only in View),
  while the phone menu remains View-only. Escape now leaves any editor after
  first dismissing its active tool, selection, drag, popover or dialog, without
  a jump in the plan height as the editor toolbar appears or disappears
  ([#660](https://github.com/Matysh/houseplan-card/issues/660)).
- A cold dashboard load with 2.5D enabled no longer briefly shows the flat plan
  or classifies every floor as dark on its first frame. The neutral House Plan
  loading surface now stays in place until the 2.5D renderer and the actual plan
  paper colour are ready, including in kiosk mode; a genuine renderer-load
  failure still opens the safe flat fallback instead of leaving the card stuck
  ([#654](https://github.com/Matysh/houseplan-card/issues/654)).
- Device and door-lock markers in the 2.5D plan no longer change their scene
  positions while the plan is zoomed or panned. Nearby markers now move away
  from a wall as one rigid group, so rows and the spacing between their
  members stay the same as on the flat plan instead of fanning into a diagonal
  or being rearranged at a different zoom
  ([#651](https://github.com/Matysh/houseplan-card/issues/651)).

## v1.78.0-beta.3 — 2026-09-25

- The 2.5D plan is now available to everyone: **General settings → Display →
  Show the plan in 2.5D** turns it on once for the whole installation — every
  space, device and kiosk — and saving switches the View at once. Device
  markers become raised tiles 12 % larger with a soft shadow on the floor and
  a frame that follows the tile on hover, focus and selection; windows cast a
  soft wash of sunlight that follows the real sun (longer when the sun is low,
  amber with fine streaks on light floors). Walls keep the wall colour from
  General settings in light and dark themes alike, and furniture keeps the
  same line width as on the flat plan. The cube button in the header, the
  phone-menu item and the hidden `hp_alpha` entry are gone; the flat plan
  remains the default and is unchanged
  ([#649](https://github.com/Matysh/houseplan-card/issues/649)).
- The full House Plan card can now be resized vertically with Home Assistant's
  standard handle in a Sections dashboard. It starts at 10 rows, has a 6-row
  minimum, and View plus all three editors fill the chosen slot without making
  the dashboard jump. Explicit Home Assistant sizing remains authoritative;
  existing auto-height Sections cards adopt the new 10-row default once. Thanks
  to @pando80 for reporting the limitation and proposing the initial direction
  ([#648](https://github.com/Matysh/houseplan-card/issues/648)).
- Home Assistant's `system-read-only` users now remain read-only even when
  House Plan editing is opened to ordinary household members. They keep the
  complete View experience, including vacuum paths, but cannot edit, upload or
  delete data; the maintenance list of stored plan files is writer-only and
  vacuum responses no longer expose the internal map-source entity ID;
  administrators retain full access
  ([#626](https://github.com/Matysh/houseplan-card/issues/626)).
- On a phone (a window 480 px wide or less) the header now takes a single row:
  space tabs, zoom and one **Actions and settings** gear. The tabs scroll
  sideways and keep the current one in view; the card title is hidden. The
  gear's menu holds everything the row no longer shows — the editors, space
  settings, adding a space, general settings, PDF, help, and the summary-panel
  settings and show/hide — each doing exactly what its old button did. A tap
  outside the menu only closes it. Users without edit rights see only the
  summary-panel items; wider screens and kiosk are unchanged
  ([#616](https://github.com/Matysh/houseplan-card/issues/616)).
- The main toolbar no longer shows the device count (“37 dev.”), and it stops
  jumping sideways when you open, close or switch editors: the editor’s close
  **×** now has its own fixed place right after the mode buttons, kept empty
  outside the editors. The × is as easy to hit as before (a 24 × 24 px target)
  and stays visible on medium-width windows too. The **Device count** value of
  the summary panel is unchanged
  ([#647](https://github.com/Matysh/houseplan-card/issues/647)).

## v1.78.0-beta.2 — 2026-09-25

- In the Plan editor, the **Room settings** button can now be moved temporarily
  within its room when it covers a wall, opening or another element. The
  position lasts until the editor is closed and does not change the plan; a
  normal click still opens settings. Cancelling a wall resize no longer resets
  that temporary position
  ([#645](https://github.com/Matysh/houseplan-card/issues/645)).
- Plan files up to 8 MB now actually upload: the plan is sent over HTTP
  instead of the Home Assistant WebSocket, whose message limit used to drop
  the connection for any plan above about 3 MB. A file over 8 MB is refused
  when it is picked, with a message naming the limit; for a raster image the
  card offers to upload a reduced copy instead
  ([#617](https://github.com/Matysh/houseplan-card/issues/617)).
- The **Devices** catalog can now hide or show many devices at once. On the
  **On plan** and **Hidden** tabs, tick rows or **Select all (N)** — N covers
  every matching row, including those behind **Show more** — and press
  **Hide selected** / **Show selected**. The whole batch is one config save
  with a toast such as “Hidden: 7”; a failed save changes nothing and keeps the
  selection. Rows disabled or missing in Home Assistant cannot be selected
  ([#618](https://github.com/Matysh/houseplan-card/issues/618)).
- Colour tiles in General settings (room fill and glow colours) show their
  opacity again: a checkerboard shows through the colour, so **No light
  sources** at 0 % no longer looks like solid grey, and the tile name stays
  readable on what is actually visible. Colour plates stay solid
  ([#615](https://github.com/Matysh/houseplan-card/issues/615)).

## v1.78.0-beta.1 — 2026-09-23

- The Furniture palette now shows the revised front-view icon for the
  Dishwasher category; placed dishwashers, their size and plan drawing are
  unchanged ([#640](https://github.com/Matysh/houseplan-card/issues/640)).
- Empty or invalid required numbers in General and Space settings no longer
  fall back to a hidden previous value: the field keeps the typed draft, shows
  an inline error and blocks saving. A virtual-device name, Run target and
  value-badge source are now validated beside their fields instead of by a
  late toast, and open dialogs retain the correct Save state across a warm card
  remount ([#614](https://github.com/Matysh/houseplan-card/issues/614)).
- Large exports no longer hold up ordinary House Plan operations, and imports
  no longer block Home Assistant while scanning attachments; uploads now
  reject impossible sizes before streaming, image
  validation is memory-bounded, rapid virtual-light toggles avoid redundant
  disk writes, and ambiguous duplicate active devices are rejected without
  stranding existing legacy configurations
  ([#625](https://github.com/Matysh/houseplan-card/issues/625)).
- Read-only household and kiosk views no longer show an administrator-only
  error when Home Assistant discovers a new device; config conflicts in View
  now refresh safely even though the editor has never been loaded
  ([#612](https://github.com/Matysh/houseplan-card/issues/612)).
- The unsaved-settings prompt is now unambiguous in Russian: **Return** keeps
  the draft, **Don't save** discards it, and the discard action no longer uses
  an open-lock icon ([#610](https://github.com/Matysh/houseplan-card/issues/610)).
- Numeric fields beside sliders in room, space and device settings now accept
  multi-digit typing without jumping to a limit: the value is committed when
  the field is left,
  snaps to the slider step and stays synchronized with the slider
  ([#608](https://github.com/Matysh/houseplan-card/issues/608)).
- After scrolling a dashboard, taps once again belong to the device directly
  under the finger, including inside nested Home Assistant panels; pinch now
  saves its final zoom once after the gesture instead of writing local storage
  on every move ([#613](https://github.com/Matysh/houseplan-card/issues/613)).
- Space imports now keep robot map routes on the imported copy: transfers to
  another Home Assistant instance no longer fail on the old floor ID, and
  same-instance copies no longer leave the robot trail on the source floor
  ([#611](https://github.com/Matysh/houseplan-card/issues/611)).
- Settings forms now keep the same reviewed shell inside Home Assistant as in
  the standalone preview: a 560 px desktop canvas with one scrollbar and a
  height cap, plus edge-to-edge fullscreen layout on phones. Other dialogs are
  unchanged ([#609](https://github.com/Matysh/houseplan-card/issues/609)).
- Fixed the close button in Home Assistant's real settings dialogs: choosing
  **Continue** after the unsaved-changes prompt now restores the same editable
  modal instead of leaving an invisible dialog that required a page reload
  ([#607](https://github.com/Matysh/houseplan-card/issues/607)).

## v1.77.0 — 2026-09-21

- Refreshed the furniture library with 60 consistently styled symbols, new
  items, and artwork matching visible dimensions without changing saved sizes
  or placement ([#593](https://github.com/Matysh/houseplan-card/issues/593),
  [#584](https://github.com/Matysh/houseplan-card/issues/584)).
- Redesigned four settings dialogs as grouped cards with contextual help,
  clearer controls and field validation while preserving saved settings
  ([#594](https://github.com/Matysh/houseplan-card/issues/594),
  [#598](https://github.com/Matysh/houseplan-card/issues/598),
  [#600](https://github.com/Matysh/houseplan-card/issues/600)).
- Added “Value + static icon” for devices: the value or state remains visible
  without icon recolouring or pulsing
  ([#588](https://github.com/Matysh/houseplan-card/issues/588)).

## v1.77.0-beta.5 — 2026-09-21

- Corrected the furniture library: Exercise equipment is available under Other,
  Plant no longer shows the mislabeled machine, and Bookcase/Floor shelving use
  the matching drawings. Existing Cactus placements remain visible without
  changing their saved size, position or styling
  ([#606](https://github.com/Matysh/houseplan-card/issues/606)).
- Polished the four settings dialogs: colour tiles show complete opacity values
  and solid swatches with uppercase hex; Wall fill has Reset, Data actions use
  outlined buttons, and the device icon field no longer duplicates its preview
  ([#605](https://github.com/Matysh/houseplan-card/issues/605)).
- Fixed settings-dialog polish: the discard prompt's buttons no longer clip,
  switch knobs sit evenly inside their tracks, and Room settings omit the
  redundant heading ([#603](https://github.com/Matysh/houseplan-card/issues/603)).

## v1.77.0-beta.4 — 2026-09-21

- Polished the redesigned settings dialogs: switches, layer rows, opacity and
  slider values now align correctly; redundant labels and dirty-state text are
  gone; action buttons remain usable on narrow screens; and presence-radar
  settings now expand directly below their switch without losing an unsaved
  draft when toggled back on ([#602](https://github.com/Matysh/houseplan-card/issues/602)).

## v1.77.0-beta.3 — 2026-09-20

- The four settings dialogs — Space, General settings, Room settings and Device
  on the plan — now follow the designer's reference layout
  (`docs/design/600-settings-dialogs/`). Each dialog is one 560 px form with a
  single scrollbar and the space name in the title; cards are flat, with a
  heading and a `?`. Inside them: full-width rows with an icon, a caption and a
  switch on the right (borders, layers, names, glow, tooltips, confirmation,
  device temperature); segmented choices where a short list used to be radios
  or a dropdown (room fill with short option names — Custom · Zigbee · Lights ·
  Temperature — zero-wall style, background, sun rays, ray origin, device
  binding, light-source role, glow mode, badge side); colour plates —
  swatch, hex code, opacity number and Reset — around the existing colour
  picker; number fields with the unit inside the frame (cm, °C, m, %, °);
  sliders paired with an editable number and Reset to 100%; chips for linked
  lights and manuals; the entity picker opens as a panel inside the card with
  its search and the "Show entities" checkbox. Room fill gets an "As the space"
  switch — turning it off opens a five-mode segment that starts at the space's
  current mode; comfort bounds are two °C fields with a Cold / Comfort / Hot
  legend. **Save** is enabled only when something changed, and closing a
  dialog with unsaved changes asks first; broken values (an empty or
  non-numeric bound, a north outside 0–359°, a missing binding)
  are named under the field and a "Review N fields" link in the footer jumps
  to the first one. The "Ask for confirmation" row is shown only for actions
  that do something; the Zigbee links card no longer repeats its heading; the
  lazy editor loads with a plain "Loading…". Every setting, key and saved value
  is the same — the forms were rebuilt, not the configuration
  ([#600](https://github.com/Matysh/houseplan-card/issues/600), closes
  [#591](https://github.com/Matysh/houseplan-card/issues/591) and
  [#599](https://github.com/Matysh/houseplan-card/issues/599)).

## v1.77.0-beta.2 — 2026-09-20

- Three settings dialogs — General settings, Space and Device on the plan — are
  now grouped into titled cards. They used to be flat columns: nine captions
  mixed with rows and paragraphs in General, and no grouping at all across the
  760-line Device form. Explanations that sat as paragraphs between fields now
  open from a «?» next to their own heading or row. The plan background choice
  became a segmented control, and so did the background and zero-wall style in
  Space: three short lists whose options are now visible at once instead of
  hiding behind a dropdown. The remaining dropdowns in these dialogs are long
  or list entities and stay dropdowns. Values, units, field order
  and every action are unchanged; warnings about broken settings — a missing
  `sun.sun` entity, or a tap target that disappeared — stay visible instead of
  hiding under «?»
  ([#598](https://github.com/Matysh/houseplan-card/issues/598)).

- The room settings dialog is grouped into four cards — Basics, Fill, Sensor
  sources and Font sizes — and each group now explains itself behind a `?` next
  to its heading instead of a paragraph inside the form. The temperature and
  humidity source is chosen with a room average / selected sensor switch. Values,
  units, field order and the save conditions are unchanged: the form was
  rearranged, not the settings
  ([#594](https://github.com/Matysh/houseplan-card/issues/594)).

- Every built-in furniture symbol was redrawn in one style, and the library grew
  to 60 top views. Twelve pieces — refrigerator, dishwasher, washing machine,
  dryer, air conditioner, water heater, shower, sink, stairs, fireplace, plant
  and rug — used to be drawn in code and looked foreign next to the rest; they
  now carry designer artwork. Four new pieces arrived — **computer**, **cooker
  hood**, **oven** and **cactus** — and with the first three, three previously
  empty categories opened in the palette, bringing it to 32. The cactus lives
  under Plant. Furniture already placed on a plan stays exactly where it is:
  position, size, rotation, mirroring, colour, opacity and line width are
  unchanged, and so are the default dimensions of every pre-existing id — only
  the drawing inside the box changes. One behaviour got deliberately worse: if
  the artwork fails to load, nothing is drawn now instead of 48 pieces out of 60
  ([#593](https://github.com/Matysh/houseplan-card/issues/593)).
- The Device editor offers a fifth **Display** option — **Value + static icon**.
  The marker shows the same number or state as **Value + state** while staying
  one colour forever: state, alarm, unavailability, live RGB colour and activity
  never paint it, and there is no pulse. The compact °/% and LQI readings and the
  separate value badge are hidden exactly as in **Always static icon** (the badge
  setting is preserved); a vacuum draws no live puck, trail or route warning, and
  its stored history is kept. An older card meeting the new mode shows the marker
  as an ordinary coloured icon — the configuration is not damaged
  ([#588](https://github.com/Matysh/houseplan-card/issues/588)).

## v1.77.0-beta.1 — 2026-09-18

- Furniture items with the same dimensions now look the same: the width and
  depth you enter match the visible size on the plan. The artwork used to fill
  only about 88 % of its own box, so a 60 × 60 cm “Kitchen base unit” looked
  about 14 % narrower — and 30 % smaller in area — than a 60 × 60 cm dishwasher.
  Furniture already placed keeps its coordinates, sizes, rotation and mirroring;
  some pieces become visually larger, which is the fix
  ([#584](https://github.com/Matysh/houseplan-card/issues/584)).
- The “Stairs” and “TV” icons in the furniture menu no longer spill outside their
  own bounds: parts of the drawing were displaced when contours were joined
  ([#584](https://github.com/Matysh/houseplan-card/issues/584)).

## v1.76.0 — 2026-09-16

- Pinch-zoom in the Home Assistant app no longer tears the picture apart: large
  plans with the “Follows the Sun” background lost their fixed white gaps in
  walls and floors, the plan no longer moves between compositor paths mid
  gesture, and a pinch that starts on a device marker no longer runs that
  device's action or opens the House Plan card together with Home Assistant
  more-info ([#582](https://github.com/Matysh/houseplan-card/issues/582),
  [#579](https://github.com/Matysh/houseplan-card/issues/579),
  [#578](https://github.com/Matysh/houseplan-card/issues/578),
  [#563](https://github.com/Matysh/houseplan-card/issues/563)).
- General settings now choose where window sunlight starts: at the inner window
  corners (the existing behaviour) or at the outer ones
  ([#577](https://github.com/Matysh/houseplan-card/issues/577)).
- “As the space” in room settings gives the room the space colour back again,
  and rooms stuck with a foreign colour are painted in the space colour on their
  own ([#581](https://github.com/Matysh/houseplan-card/issues/581)).
- Closely placed device markers no longer steal one another's hover and tap,
  keyboard focus opens the same tooltip as the mouse, and switching spaces is
  exposed to assistive technology
  ([#564](https://github.com/Matysh/houseplan-card/issues/564),
  [#565](https://github.com/Matysh/houseplan-card/issues/565)).
- A plan edited in another browser no longer rolls back to an older version, and
  dragging no longer leaves an empty strip at the incoming edge
  ([#543](https://github.com/Matysh/houseplan-card/issues/543),
  [#544](https://github.com/Matysh/houseplan-card/issues/544)).
- Small fixes and improvements: summary-panel preferences stop moving between
  Masonry cards, an upload no longer reports low disk space because of a double
  count, radar sources refresh in the settings preview, and outer-corner sun rays
  no longer shine through a thick wall
  ([#561](https://github.com/Matysh/houseplan-card/issues/561),
  [#554](https://github.com/Matysh/houseplan-card/issues/554),
  [#545](https://github.com/Matysh/houseplan-card/issues/545),
  [#580](https://github.com/Matysh/houseplan-card/issues/580)).

## v1.76.0-beta.5 — 2026-09-16

- Large plans using the “Follows the Sun” background no longer allocate their
  soft outline in the plan's full internal coordinate size. Pinch-zoom in Home
  Assistant Companion now keeps those compositor surfaces screen-sized, so
  walls and floors no longer develop fixed white gaps on 1 cm/grid-point
  spaces; the outline appearance and static backgrounds are unchanged
  ([#582](https://github.com/Matysh/houseplan-card/issues/582)).

- Sun rays from the outer window corners now respect occlusion by thick-wall
  jambs: at oblique angles only the part with a clear path through the complete
  opening reaches the room, instead of shining through solid wall
  ([#580](https://github.com/Matysh/houseplan-card/issues/580)).

- A room switched back to “As the space” no longer keeps its own colour: that
  choice now forgets the room colour, and the colour row in room settings is
  shown only under “Custom color”. Rooms already stuck with a foreign colour
  (a room colour stored without the room's own mode) are painted in the space
  colour after the update, with nothing to do
  ([#581](https://github.com/Matysh/houseplan-card/issues/581)).

## v1.76.0-beta.4 — 2026-09-15

- General settings now let window sunlight start at either the inner window
  corners (the existing default) or the outer window corners. The outer mode
  carries the visible shaft only through the physical window tunnel before it
  reaches the room; sun direction, reach, colour and shadows are unchanged
  ([#577](https://github.com/Matysh/houseplan-card/issues/577)).

- Pinch-zooming in the Home Assistant Companion app no longer repeatedly moves
  the plan between compositor paths while the fingers are still down. Walls,
  floors, fills, hatching and lighting now remain continuously painted across
  budgeted redraws and Home Assistant updates; ordinary browser, isometric and
  kiosk behaviour is unchanged
  ([#579](https://github.com/Matysh/houseplan-card/issues/579)).

- Pinch-zooming with the second finger on a device marker no longer re-arms the
  marker's long-press timer or opens both the House Plan device card and Home
  Assistant more-info. Delayed touch context-menu events are now kept inside
  the navigation gesture, while the next deliberate tap, long press, mouse
  right-click and keyboard action still work immediately
  ([#578](https://github.com/Matysh/houseplan-card/issues/578)).

## v1.76.0-beta.3 — 2026-09-14

- Internal maintenance only; the default House Plan experience is unchanged.

## v1.76.0-beta.2 — 2026-09-14

- Space navigation now exposes the current space to assistive technology, an
  alarm is no longer repeated in a device's accessible name, and keyboard
  focus opens the same device tooltip as mouse hover. Room-label colours and
  the touch/pen behaviour are unchanged. Room hover no longer replaces a
  keyboard tooltip; hovering another device temporarily shows that device and
  restores the focused one when the pointer leaves
  ([#565](https://github.com/Matysh/houseplan-card/issues/565)).

- Closely placed device markers no longer steal one another's hover, click,
  long-press or drag target. The painted marker under the pointer now wins;
  overlapping invisible touch areas fall back to the nearest marker while the
  existing 44 px minimum target remains unchanged. Keyboard and programmatic
  activation stay attached to the explicitly targeted marker
  ([#564](https://github.com/Matysh/houseplan-card/issues/564)).

- Pinch-zooming the plan from a device marker no longer runs that device's
  action through a delayed browser compatibility click. The next deliberate
  single tap works immediately, without an artificial pause
  ([#563](https://github.com/Matysh/houseplan-card/issues/563)).

## v1.76.0-beta.1 — 2026-09-13

- Summary-panel visibility and size preferences no longer move between House
  Plan cards after a full Masonry reload at another width. Masonry cards now
  use their logical dashboard order instead of visual columns; because the old
  per-card keys were ambiguous, existing Masonry panel choices may need to be
  set once again
  ([#561](https://github.com/Matysh/houseplan-card/issues/561)).

- Uploading an attachment no longer reports low disk space merely because its
  completed staging file was counted a second time. The 512 MiB safety reserve
  itself is unchanged
  ([#554](https://github.com/Matysh/houseplan-card/issues/554)).

- Range and zone radar sources now stay live in the setup preview and use the
  same complete source list for Home Assistant read-permission checks as for
  frame calculation
  ([#545](https://github.com/Matysh/houseplan-card/issues/545)).

- A plan updated from another browser no longer jumps back to an older version
  when that older response's background image finishes loading late. The newest
  accepted plan, its revision and the instant-start cache now remain together
  across overlapping reloads, reconnects and account changes
  ([#543](https://github.com/Matysh/houseplan-card/issues/543)).

- Dragging or pinching a plan no longer reveals a blank strip along the incoming
  edge while the plan catches up. The fast path now keeps the already drawn
  scene covering the card between its budgeted redraws, including when a finger
  or mouse is held still mid-gesture
  ([#544](https://github.com/Matysh/houseplan-card/issues/544)).

## v1.75.0 — 2026-09-12

- The House Plan sidebar page no longer gets stuck on a previous version of the
  card: it fetched the card through the one address in the distribution that
  carries no version, and a browser was free to serve a cached copy for hours.
  The panel now asks for the implementation by its content-hashed name — either
  the card it was built with arrives, or the panel says out loud that the page
  needs a reload
  ([#535](https://github.com/Matysh/houseplan-card/issues/535)).

## v1.75.0-beta.1 — 2026-09-12

- The House Plan sidebar page can no longer get stuck on a previous version of
  the card. It used to fetch the card through the one address in the
  distribution that carries no version, and entries are served with no caching
  instructions — so a browser was free to hand back an old copy for hours. The
  version-mismatch banner was telling the truth, but reloading the page could
  not help: the address never changed. The panel now asks for the implementation
  by its content-hashed name: either the card it was built with arrives, or the
  panel says out loud that the page needs a reload
  ([#535](https://github.com/Matysh/houseplan-card/issues/535)).

## v1.74.0 — 2026-09-11

- Switching between floors on a large plan is quick again. Every switch was
  rebuilding the device markers the slow way — comparing two hundred old
  markers against two hundred new ones only to throw all of them away — which
  cost about a tenth of a second of a frozen card each time. Nothing looks
  different, and the door that never moved still does not animate
  ([#534](https://github.com/Matysh/houseplan-card/issues/534)).

- The “Follows the sun” background no longer slows the plan down. The plan's
  outer outline is a blur over the whole sheet, and it lived in the same layer
  as the plan: any mouse movement made the engine re-run it. The outline now
  keeps its own layer. Measured on a demo-stand pan, rasterization fell from
  fifteen times a static background to the same order as one. The view is the
  same: the outline around the plan matches pixel for pixel, and the hatch
  inside the walls is anti-aliased a shade differently — splitting the layer
  moves it by a sub-pixel
  ([#532](https://github.com/Matysh/houseplan-card/issues/532)).
- The plan is noticeably smoother, and in Firefox the difference is dramatic.
  Dragging the plan used to redraw it from scratch on every frame instead of
  moving what was already drawn, and a device marker's shadow restarted an
  animation on every marker at once whenever the container width changed —
  sixty-one of them dropped Firefox to nine frames per second. Both are gone;
  the picture is exactly the same
  ([#531](https://github.com/Matysh/houseplan-card/issues/531),
  [#524](https://github.com/Matysh/houseplan-card/issues/524)).

- The printed plan is about a third larger: in-plan labels are a quarter
  smaller and the separate list of internal dimensions is gone — the numbers
  now sit on the drawing itself. Short dimensions that do not fit inside a room
  are no longer printed
  ([#530](https://github.com/Matysh/houseplan-card/issues/530)).

- A plan left over from the era of “rooms without walls” can be edited again.
  Such a plan could refuse every change with “conflicting wall identifiers”,
  send you to “Optimize plans”, which then reported that everything was already
  optimal, and refuse to export as well — leaving no way out at all. The
  leftover is now cleaned up on the first save, and a genuinely outdated card is
  told to update and reload instead
  ([#529](https://github.com/Matysh/houseplan-card/issues/529),
  reported in [#527](https://github.com/Matysh/houseplan-card/issues/527)).

- Alignment guides follow the object again while you drag it, and the summary
  panel no longer freezes the first frame on a large plan or says “Source
  unavailable” while its values are still being computed; its settings dialog
  scrolls again in Home Assistant. Switching between spaces no longer replays a
  neighbouring door's leaf movement, and the card downloads 12.8 KB less on a
  cold start
  ([#521](https://github.com/Matysh/houseplan-card/issues/521),
  [#509](https://github.com/Matysh/houseplan-card/issues/509),
  [#508](https://github.com/Matysh/houseplan-card/issues/508),
  [#525](https://github.com/Matysh/houseplan-card/issues/525),
  [#526](https://github.com/Matysh/houseplan-card/issues/526)).


## v1.74.0-beta.3 — 2026-09-11

- The printed plan is about a third larger: in-plan labels are a quarter
  smaller and the separate list of internal dimensions is gone — the numbers
  now sit on the drawing itself. Short dimensions that do not fit inside a room
  are no longer printed
  ([#530](https://github.com/Matysh/houseplan-card/issues/530)).

- Dragging the plan around is smooth again. Every frame of the gesture used to
  redraw the entire plan from scratch instead of simply moving what was already
  drawn, which on a high-refresh screen in Firefox turned panning into a slide
  show. The plan now slides with the cursor and refreshes its content a few
  times a second; the picture you end up with is exactly the same
  ([#531](https://github.com/Matysh/houseplan-card/issues/531)).

## v1.74.0-beta.2 — 2026-09-11

- A plan left over from the era of “rooms without walls” can be edited again.
  Such a plan could refuse every change with “conflicting wall identifiers”,
  send you to “Optimize plans”, which then reported that everything was already
  optimal, and refuse to export as well — leaving no way out at all. The leftover
  is now cleaned up on the first save, and a genuinely outdated card is told to
  update and reload instead
  ([#529](https://github.com/Matysh/houseplan-card/issues/529),
  reported in [#527](https://github.com/Matysh/houseplan-card/issues/527)).

- The card downloads 12.8 KB less on a cold start. The stylesheet minifier had
  never actually run — it looked for its tag written one way and the build hands
  it another — so every explanatory comment inside the stylesheets was shipped
  to the browser. Nothing looks or behaves differently; the plan simply arrives
  sooner ([#526](https://github.com/Matysh/houseplan-card/issues/526)).

- The plan is smooth again in Firefox. A device marker's shadow is sized from
  the marker, which is sized from the container, so anything that changed the
  container width — a tooltip, a scrollbar, a rotation — restarted a shadow
  animation on every marker at once. Sixty-one of them at a time dropped
  Firefox to nine frames per second; the shadow now simply appears, unchanged
  ([#524](https://github.com/Matysh/houseplan-card/issues/524)).

- Switching between spaces no longer replays a neighbouring door's leaf
  movement, in either direction. The animation now belongs to a real sensor
  change and nothing else
  ([#525](https://github.com/Matysh/houseplan-card/issues/525)).

## v1.74.0-beta.1 — 2026-09-10

- Alignment guides follow the object again while you drag it: the marker in the
  device editor, the shape and the cursor in the backdrop and plan editors. The
  dashed line and its anchor dot appear the moment the object lines up with
  another one, instead of after the gesture is over
  ([#521](https://github.com/Matysh/houseplan-card/issues/521)).

- The summary panel no longer freezes the first frame on a large plan, and it
  no longer says «Source unavailable» while its values are still being
  computed: rows show a pulsing placeholder that is replaced by the numbers as
  they arrive, and the panel fades in and out again
  ([#509](https://github.com/Matysh/houseplan-card/issues/509)).

- The summary panel settings dialog scrolls again in Home Assistant — with the
  mouse wheel on desktop and with a swipe on phones; the header and the action
  buttons stay in place
  ([#508](https://github.com/Matysh/houseplan-card/issues/508)).

## v1.73.0 — 2026-09-09

- House Plan opens from its own page in the Home Assistant sidebar, without
  requiring a separate dashboard. The regular dashboard card remains available
  ([#486](https://github.com/Matysh/houseplan-card/issues/486)).
- A configurable summary panel shows current HA values, device count, room
  area, date and time. An administrator defines shared groups, while each user
  controls visibility independently on each card. The panel, header controls
  and wide settings dialog follow the designer's layout, with smooth opening
  and closing
  ([#437](https://github.com/Matysh/houseplan-card/issues/437),
  [#505](https://github.com/Matysh/houseplan-card/issues/505)).
- Export the current space as a single-page A4 PDF with architecture, room
  names and floor areas, dimensions, hatched walls and a compass. Background,
  furniture and decor are optional; devices and live states are excluded
  ([#53](https://github.com/Matysh/houseplan-card/issues/53)).
- The first presence-radar stage displays current observations on the plan
  and supports source mapping, placement and calibration. ESPHome LD2450 and
  explicit mapping of other observation formats are supported; diagnostic
  trails remain session-local, without long-term history
  ([#485](https://github.com/Matysh/houseplan-card/issues/485)).
- Rooms can override the lower and upper comfortable-temperature limits;
  each unset limit independently inherits from the space
  ([#487](https://github.com/Matysh/houseplan-card/issues/487)).
- Each accepted wall-chain segment is saved immediately as an ordinary wall;
  unfinished chains no longer need a separate recovery mode. Finishing,
  deleting and merging rooms consistently updates geometry, device bindings
  and vacuum maps through Undo/Redo
  ([#478](https://github.com/Matysh/houseplan-card/issues/478),
  [#477](https://github.com/Matysh/houseplan-card/issues/477)).
- Zigbee topology lines and labels stay above room names and unrelated
  markers, while connected devices remain above the lines. Grey dashes have a
  contrast outline, and colour pickers now have an explicit OK button
  ([#464](https://github.com/Matysh/houseplan-card/issues/464),
  [#476](https://github.com/Matysh/houseplan-card/issues/476)).
- Recovery from storage errors during import, optimisation and space removal
  is more reliable, and deleted robot routes no longer return after restart.
  Attachment quota accounting is corrected, with stronger SVG validation and
  support-package privacy checks
  ([#491](https://github.com/Matysh/houseplan-card/issues/491),
  [#495](https://github.com/Matysh/houseplan-card/issues/495),
  [#498](https://github.com/Matysh/houseplan-card/issues/498)).
- A stable set of UI hooks is documented for external end-to-end tests and
  card-mod rules, without depending on private CSS classes
  ([#489](https://github.com/Matysh/houseplan-card/issues/489)).

## v1.73.0-beta.9 — 2026-09-09

- Reopening the plan on a page that has already loaded the summary panel no
  longer triggers a late header re-measurement and an extra round of heavy
  redraws right after the first frame: the panel's controls are part of the
  first frame, so the first device/glow update lands on a stable stage
  ([#506](https://github.com/Matysh/houseplan-card/issues/506)).

## v1.73.0-beta.8 — 2026-09-09

- Attachment uploads no longer count their own in-flight file twice against
  the storage quota, so the last file that still fits is accepted instead of
  being refused at the boundary. A decor SVG whose local references chain
  deeper than 64 hops is refused with a clear "too large" error instead of a
  server error. Support packages carry the fill palette only under the eleven
  slot names the card defines; any other key in `fill_colors` stays private
  ([#498](https://github.com/Matysh/houseplan-card/issues/498)).

- Applying a backup import no longer reports "preview expired" after the plan
  was already replaced: once both halves of the import are written, the result
  and the update events follow the commit even if the preview timed out or was
  displaced by a newer preview while the write was in flight. Deleting or
  re-targeting a robot map route now removes its recorded runs from disk as
  well as from memory, so a Home Assistant restart cannot bring them back
  ([#495](https://github.com/Matysh/houseplan-card/issues/495)).
- The summary panel, its header icons and wide settings dialog now follow the
  designer's layout. Hiding the panel is animated too; unnecessary size controls
  are removed from its settings, and the mobile switch is disabled when the panel
  is hidden on the card. Other dialogs retain their full-size action buttons
  independently of the panel ([#505](https://github.com/Matysh/houseplan-card/issues/505)).

## v1.73.0-beta.7 — 2026-09-09

- Summary-panel settings stay responsive with large Home Assistant installs:
  each value now opens one searchable source picker capped at 100 visible
  entity results instead of embedding every entity in every row. Per-card icon
  and text sizes no longer jump back after configuration refreshes, narrow and
  enlarged-text forms reflow without horizontal clipping, and leaving the
  page or changing user/permissions discards the old draft safely. Optimize
  now preserves and validates the panel by the same rules as an ordinary save
  ([#493](https://github.com/Matysh/houseplan-card/issues/493)).
- Optimize, its server-side Undo, imports and space deletion now use one
  crash-resumable config/layout commit protocol. If a temporary storage error
  leaves such a save unfinished, the next edit completes recovery before it
  checks revisions or writes anything, so it cannot silently replace half of
  the plan or lose device positions ([#491](https://github.com/Matysh/houseplan-card/issues/491)).
- Summary-panel entity values now update immediately even when the entity is
  not represented anywhere else on the plan. A recovered save whose response
  was lost also keeps unrelated changes made concurrently in another House
  Plan client instead of overwriting them on the next write, while keeping the
  current plan backdrop visible until a concurrent replacement is ready
  ([#490](https://github.com/Matysh/houseplan-card/issues/490)).
- House Plan now publishes a documented, machine-readable set of stable UI
  hooks for external end-to-end tests and advanced card-mod rules. Tests can
  detect card readiness and editor mode, address header actions, toolbars,
  dialogs, messages and sidebar-panel controls without relying on private CSS
  classes or implementation details
  ([#489](https://github.com/Matysh/houseplan-card/issues/489)).
- A configurable read-only summary panel can now show Home Assistant entity
  states, the number of represented devices, total clean room area, and the
  current date and time over the plan. Administrators define shared blocks and
  scopes; each user can show or hide the panel and adjust View icon/text sizes
  independently on each card. The panel moves between the right and bottom
  edges, respects Home Assistant mobile mode, and hides when the card is too
  small. Its settings are touch-friendly and stay attached to the same card
  when a dashboard reflows. A first camera action also waits for the final
  header geometry instead of drifting while the new control settles, and a
  warm card remount pins the exact stage height that was actually painted
  until its replacement chrome has settled, instead of briefly shifting it
  by a few pixels. Loading another language
  stays visually neutral, and room labels keep their size when the View-only
  controls disappear on entering an editor
  ([#437](https://github.com/Matysh/houseplan-card/issues/437)).
- Presence radars can now show live, room-clipped observations on the plan.
  House Plan recognizes ESPHome LD2450 coordinate sets, also supports explicit
  Cartesian, polar, range, zone-state and presence-only mappings, and provides
  an on-plan installation/calibration flow with source-health diagnostics. Raw
  observations and the short diagnostic trail remain session-only. LD2450
  auto-detection now requires an exact ESPHome, same-device registry match;
  changing a saved binding keeps its radar setup available for repair, while
  setup cancellation, source-health states and invalid reference placement
  receive distinct, actionable feedback
  ([#485](https://github.com/Matysh/houseplan-card/issues/485)).

## v1.73.0-beta.6 — 2026-09-08

- The House Plan sidebar page now shows the plan on the first open in a real
  Home Assistant install: the panel adopts the properties Home Assistant assigns
  before the element is defined and sizes itself from the viewport instead of
  its height-less container, so the page is no longer blank with a 0 px stage
  ([#488](https://github.com/Matysh/houseplan-card/issues/488)).
- Each room can now override the lower and upper comfort-temperature bounds.
  Either blank field independently inherits its space value; the setting only
  affects the room and opening-tunnel temperature fill
  ([#487](https://github.com/Matysh/houseplan-card/issues/487)).

## v1.73.0-beta.5 — 2026-09-08

- House Plan now opens directly from its own Home Assistant sidebar page, with
  the same spaces, live controls and editors as the full dashboard card. The
  optional dashboard card remains available and now defaults to full width in
  Sections layouts; users without editing permission get a safe read-only empty
  state ([#486](https://github.com/Matysh/houseplan-card/issues/486)).
- PDF export now keeps the complete horizontal/vertical dimension chain around
  rectangular facade steps instead of dropping the return depth or one of the
  adjacent exterior lengths ([#484](https://github.com/Matysh/houseplan-card/issues/484)).

## v1.73.0-beta.4 — 2026-09-07

- PDF export now fits its complete scene more efficiently on the page, uses
  hatched grey walls and a proper vector compass, and presents cleaner
  horizontal/vertical dimensions without locally duplicated opposite sides or
  labels crossing the plan geometry.
  The symbol legend is removed, and the export dialog no longer needs
  horizontal scrolling on narrow screens
  ([#482](https://github.com/Matysh/houseplan-card/issues/482)).

## v1.73.0-beta.3 — 2026-09-07

- Administrators can now save the current space as a clean one-page A4 PDF
  with architectural geometry, room names, clean-floor areas and dimensions;
  furniture, decor and the backdrop are optional. Devices and live states are
  intentionally excluded ([#53](https://github.com/Matysh/houseplan-card/issues/53)).

## v1.73.0-beta.2 — 2026-09-06

- Every color picker now has a clear full-width **OK** button. Colors and
  opacity still apply live, while invalid HEX input stays open for correction
  instead of being accepted accidentally
  ([#476](https://github.com/Matysh/houseplan-card/issues/476)).
- Wall chains now save every accepted segment immediately as an ordinary
  independent wall. Unfinished chains stay on the plan but are no longer
  specially resumed after a reload; legacy saved outlines migrate safely to
  the new model, and walls consumed by a newly created room no longer remain as
  duplicate masonry ([#478](https://github.com/Matysh/houseplan-card/issues/478)).
- Finished wall chains now merge their own compatible straight sections and
  reconcile proven duplicate masonry immediately. Room Delete/Merge keeps
  device and cross-floor vacuum room references consistent through Undo/Redo,
  while Optimize preserves smooth furniture and image transforms
  ([#477](https://github.com/Matysh/houseplan-card/issues/477)).

## v1.73.0-beta.1 — 2026-09-06

- Active Zigbee topology links and route bubbles now stay readable above room
  names and unrelated device markers, while the complete linked device markers
  — including the one under the pointer — remain on top. Unknown-quality dashed
  links also have a thin dark contrast outline
  ([#464](https://github.com/Matysh/houseplan-card/issues/464)).

## v1.72.0 — 2026-09-05

- Administrators can optionally load a ZHA or Zigbee2MQTT topology snapshot and
  inspect the selected device's observed direct neighbours on the plan. Link
  quality, unknown-quality dashes, coordinator-path arrows and honest
  cross-space or unplaced-node endings share one contextual legend and never
  trigger a network scan on hover
  ([#54](https://github.com/Matysh/houseplan-card/issues/54),
  [#450](https://github.com/Matysh/houseplan-card/issues/450),
  [#457](https://github.com/Matysh/houseplan-card/issues/457),
  [#459](https://github.com/Matysh/houseplan-card/issues/459)).
- Clicking or tapping a room now centres and fits it with 10% margins, while a
  double-click or double-tap on free background runs **Fit all**. Space settings
  can also create a room-free copy that preserves architecture, Background and
  display settings without copying placed devices
  ([#152](https://github.com/Matysh/houseplan-card/issues/152),
  [#449](https://github.com/Matysh/houseplan-card/issues/449),
  [#456](https://github.com/Matysh/houseplan-card/issues/456)).
- Large plans keep their heavy scene stable through hover, pan, pinch and editor
  drags, and intermediate wall-chain commits use bounded local validation while
  retaining the full fail-closed check at completion
  ([#451](https://github.com/Matysh/houseplan-card/issues/451),
  [#461](https://github.com/Matysh/houseplan-card/issues/461)).
- Card installation and updates are now self-diagnosing, recover safely from a
  frontend/integration version mismatch, and keep native confirmations and
  fallback dialogs centred and modal across Home Assistant reconnects
  ([#462](https://github.com/Matysh/houseplan-card/issues/462),
  [#463](https://github.com/Matysh/houseplan-card/issues/463)).
- Furniture can snap to both physical faces of an exterior wall, Arrow keys move
  selected Background objects by one grid cell, and furniture placement previews
  clear reliably when the pointer leaves the plan
  ([#447](https://github.com/Matysh/houseplan-card/issues/447),
  [#460](https://github.com/Matysh/houseplan-card/issues/460)).
- Hidden presentation experiments now use the single persistent `hp_alpha=1`
  browser switch; `hp_alpha=0` disables the complete set
  ([#448](https://github.com/Matysh/houseplan-card/issues/448)).

## v1.72.0-beta.5 — 2026-09-05

- Native House Plan confirmations and fallback dialogs now remain centred with
  a real dimmed modal backdrop. If Home Assistant temporarily detaches and
  restores the card, an open native dialog recovers the browser top layer
  instead of becoming a non-modal surface pinned to the viewport edge
  ([#463](https://github.com/Matysh/houseplan-card/issues/463)).
- Drawing a wall chain on a large plan now commits each intermediate segment
  through a bounded local safety check instead of rebuilding the whole floor
  twice, while chain completion still performs the full fail-closed validation
  ([#461](https://github.com/Matysh/houseplan-card/issues/461)).
- Card installation and updates are now self-diagnosing: House Plan
  distinguishes Lovelace resource modes, reports registration in System Health,
  gives one hard-reload notice, and safely recovers an open card whose frontend
  and integration versions differ; kiosk reloads at most once and only while
  idle ([#462](https://github.com/Matysh/houseplan-card/issues/462)).

## v1.72.0-beta.4 — 2026-09-05

- Furniture placement previews now clear reliably when the pointer leaves the
  plan, including after a full editor redraw; the live editor also exposes a
  deterministic paint barrier for browser checks
  ([#460](https://github.com/Matysh/houseplan-card/issues/460)).
- Zigbee topology links now show arrows towards the coordinator on hover;
  incoming arrows identify devices behind a router, while a short bubble
  truthfully ends the path when the next node is in another space or is not
  placed ([#457](https://github.com/Matysh/houseplan-card/issues/457)).

- The «Zigbee links» setting now carries contextual help: it explains the
  feature in one breath, spells out the legend — line colour as link quality,
  a dashed line as unreported quality, arrows as the way to the coordinator —
  and states the limits: data comes from the last load and goes stale, and
  links are shown with a mouse only
  ([#459](https://github.com/Matysh/houseplan-card/issues/459)).

- Space settings can now create a room-free copy of the current space under a
  new name, preserving walls, openings, columns, Background objects, image
  transform, scale and display settings while leaving device placement behind;
  House Plan asks separately only when the whole plan must first be optimized
  ([#456](https://github.com/Matysh/houseplan-card/issues/456)).

## v1.72.0-beta.3 — 2026-09-05

- Large plans now keep their heavy room, wall, lighting, decor and device scene
  stable during hover, pan, pinch and editor drags, and unrelated Home Assistant
  state updates no longer rebuild the full card; interactions remain visually
  and functionally unchanged while responding much more smoothly
  ([#451](https://github.com/Matysh/houseplan-card/issues/451)).

## v1.72.0-beta.2 — 2026-09-05

- Double-clicking or double-tapping free plan background in View or kiosk now
  runs the same **Fit all** action as the toolbar button; rooms, devices,
  openings and editor surfaces keep their own gestures
  ([#449](https://github.com/Matysh/houseplan-card/issues/449)).
- Zigbee2MQTT topology refresh now accepts the real camelCase raw network-map
  fields (while retaining snake_case compatibility), so valid maps populate
  devices and links instead of failing as unsupported data
  ([#450](https://github.com/Matysh/houseplan-card/issues/450)).

## v1.72.0-beta.1 — 2026-09-04

- Hidden experiments now use one indefinite browser-local switch:
  `hp_alpha=1` enables the complete alpha set and restores the existing 3-D
  View, while `hp_alpha=0` disables it. Previous `hp-labs=iso` state is not
  migrated, so testers must enable alpha again
  ([#448](https://github.com/Matysh/houseplan-card/issues/448)).
- Administrators can optionally load a ZHA or Zigbee2MQTT topology snapshot and
  see only the observed direct neighbours of the device currently under a real
  mouse pointer. The diagnostic layer is off by default, never scans on hover,
  counts rather than draws cross-space links, and stays absent from touch,
  kiosk, editors and the static card
  ([#54](https://github.com/Matysh/houseplan-card/issues/54)).
- In View and kiosk, clicking or tapping a room now centres it and fits its
  visible floor and boundary walls with 10% screen margins; a visible room
  label offers the same action from the keyboard
  ([#152](https://github.com/Matysh/houseplan-card/issues/152)).
- Furniture can now snap to either physical face of an exterior wall without
  jumping through the masonry, and Arrow keys move any selected Background
  object by exactly one current grid cell without re-running wall or decor
  magnets ([#447](https://github.com/Matysh/houseplan-card/issues/447)).

## v1.71.0 — 2026-09-04

- The Background editor can now upload and reuse private PNG, JPEG, WebP and
  safe SVG images, then place, resize, mirror, rotate, replace and layer them
  like furniture without wall magnetism; missing files keep a repairable
  placeholder and portable exports retain integrity metadata without embedding
  image bytes ([#51](https://github.com/Matysh/houseplan-card/issues/51)).
- Robot vacuums with several maps can now assign and calibrate each map against
  its own floor, route the live position and trail there while leaving the dock
  in place, and explain unassigned or ambiguous active maps instead of guessing
  where to draw them
  ([#162](https://github.com/Matysh/houseplan-card/issues/162)).
- General settings can hide the room information window without disabling its
  highlight, furniture snaps to the visible physical wall face, and the HACS
  catalog now names the integration simply **House Plan**
  ([#426](https://github.com/Matysh/houseplan-card/issues/426),
  [#445](https://github.com/Matysh/houseplan-card/issues/445),
  [#444](https://github.com/Matysh/houseplan-card/issues/444)).
- Confirmation and **Help & feedback** flows now fail safely across missing
  spaces, delayed previews, edited retries, mixed compatible versions and
  malformed nested data; Home Assistant Area tracking and rejected General,
  device or calibration saves also preserve the last confirmed plan
  ([#417](https://github.com/Matysh/houseplan-card/issues/417),
  [#418](https://github.com/Matysh/houseplan-card/issues/418),
  [#419](https://github.com/Matysh/houseplan-card/issues/419),
  [#420](https://github.com/Matysh/houseplan-card/issues/420),
  [#423](https://github.com/Matysh/houseplan-card/issues/423),
  [#439](https://github.com/Matysh/houseplan-card/issues/439),
  [#442](https://github.com/Matysh/houseplan-card/issues/442)).

## v1.71.0-beta.4 — 2026-09-04

- Furniture now snaps its back edge to the visible physical wall surface rather
  than the centreline, respecting local thickness and the intended side of a
  shared wall so the object no longer ends up inside the masonry
  ([#445](https://github.com/Matysh/houseplan-card/issues/445)).
- Rejected General settings, device-marker and robot-calibration saves now
  restore the last server-confirmed plan even when the writer canonicalizes the
  outgoing config, without losing the open editor, automatic proposal or
  manual-fit draft; success is shown only after Home Assistant accepts the
  write, and Retry no longer requires recalibration
  ([#442](https://github.com/Matysh/houseplan-card/issues/442)).
- Removing a robot vacuum's last map route now keeps the route list explicitly
  empty instead of reviving legacy calibration; routes to deleted spaces are
  grouped clearly in the editor, and the live layer avoids rescanning every
  non-vacuum device ([#443](https://github.com/Matysh/houseplan-card/issues/443)).
- A robot vacuum's second and later maps can now be added: the editor asks for
  the target floor before saving the route, and a Home Assistant rejection no
  longer leaves a phantom local route
  ([#441](https://github.com/Matysh/houseplan-card/issues/441)).

## v1.71.0-beta.3 — 2026-09-03

- When a robot vacuum is cleaning but its current map has no floor assigned, is
  not calibrated, is ambiguous or points at a deleted space, the dock now shows
  an amber warning with the exact reason instead of the plan silently showing no
  robot ([#162](https://github.com/Matysh/houseplan-card/issues/162)).
- The device editor now has a “Maps and floors” block: each map a robot vacuum
  reports can be assigned to a space, calibrated against that space and moved or
  removed later, with the dock left where it is
  ([#162](https://github.com/Matysh/houseplan-card/issues/162)).
- A robot vacuum with several maps can now show each map on its own floor: the
  dock stays in its own space while the live position and the trail appear in
  the space the active map is assigned to, and a map that is unassigned,
  ambiguous or uncalibrated draws nothing instead of guessing a floor
  ([#162](https://github.com/Matysh/houseplan-card/issues/162)).
- Custom background assets now reject special filesystem entries without
  blocking Home Assistant, tolerate files disappearing during quota scans and
  report corrupt images separately from exhausted storage; pen/touch movement
  also clears stale room hover when the room tooltip is disabled
  ([#440](https://github.com/Matysh/houseplan-card/issues/440)).
- If Home Assistant rejects a General settings save, the plan now returns to
  the last server-confirmed state instead of displaying an unsaved local draft;
  the entered values remain in the open dialog for another attempt
  ([#439](https://github.com/Matysh/houseplan-card/issues/439)).

## v1.71.0-beta.2 — 2026-09-03

- Custom background images now recover cleanly after interrupted uploads,
  consume quota consistently, retry after configuration changes and remain
  compatible with older integrations; language switching and failed support
  previews also settle safely instead of leaving stuck actions or occupied
  preview slots ([#434](https://github.com/Matysh/houseplan-card/issues/434)).
- Saved custom images remain visible to read-only household members while
  arbitrary asset lookup is blocked, and repeated card/HTTP loads now reuse one
  bounded streaming integrity check instead of re-reading every image
  ([#432](https://github.com/Matysh/houseplan-card/issues/432)).
- Custom decor images now pass through the same stable coordinate-write barrier
  as furniture and shapes, so repeated saves and **Optimize Plans** no longer
  retain image-only floating-point noise
  ([#431](https://github.com/Matysh/houseplan-card/issues/431)).
- Exports made while a reusable decor-image file is missing can now be imported
  with the existing confirmation instead of rejecting the whole plan; full,
  single-space and plan-only exports preserve the repairable image object
  ([#428](https://github.com/Matysh/houseplan-card/issues/428)).
- Oversized decor-image sources can now be added through the safe reduced-copy
  action; House Plan hides only the forbidden original instead of hiding both
  choices ([#427](https://github.com/Matysh/houseplan-card/issues/427)).
- General settings can now hide the room information window on mouse hover
  without disabling the room highlight or device tooltips; existing plans keep
  the window enabled by default ([#426](https://github.com/Matysh/houseplan-card/issues/426)).

## v1.71.0-beta.1 — 2026-09-03

- The Background editor can now upload and reuse private PNG, JPEG, WebP and
  safe SVG images, then place, resize, mirror, rotate, replace and layer them
  like furniture without wall magnetism. Missing files keep a repairable
  editor placeholder, and portable exports record hashes without embedding
  image bytes ([#51](https://github.com/Matysh/houseplan-card/issues/51)).
- **Help & feedback** now works across compatible mixed card/integration
  releases, creates safer SHA-based attachment filenames, reports every House
  Plan Repair family, and rejects exhausted preview quotas before building the
  diagnostic package ([#423](https://github.com/Matysh/houseplan-card/issues/423)).
- Support packages now type-check value-badge flags and positions while building
  their privacy projection, so malformed nested configuration cannot be copied
  verbatim into a report
  ([#420](https://github.com/Matysh/houseplan-card/issues/420)).
- Area relocation provenance now survives a temporarily empty or shortened
  Home Assistant registry: cleanup uses the full binding roster and requires
  two non-empty authoritative observations before forgetting a missing device
  ([#419](https://github.com/Matysh/houseplan-card/issues/419)).
- **Help & feedback** now keeps attachment consent authoritative when preview
  responses arrive late, and edited retries receive a fresh idempotency key so
  the updated report reaches support
  ([#418](https://github.com/Matysh/houseplan-card/issues/418)).
- Dangerous-action confirmation no longer hangs if the active space disappears
  or a request arrives while a lazy language is switching; House Plan now
  refuses safely when no confirmation dialog can be rendered
  ([#417](https://github.com/Matysh/houseplan-card/issues/417)).

## v1.70.0 — 2026-09-02

- House Plan adds a private **Help & feedback** flow, localized backend errors
  and contextual help, plus one accessible confirmation experience for
  destructive actions ([#43](https://github.com/Matysh/houseplan-card/issues/43),
  [#42](https://github.com/Matysh/houseplan-card/issues/42),
  [#86](https://github.com/Matysh/houseplan-card/issues/86),
  [#32](https://github.com/Matysh/houseplan-card/issues/32)).
- Device workflows gain visible discovery filters, position Undo/Redo, automatic
  relocation to a linked Home Assistant Area, a **Do nothing** tap action, and
  safer binding edits ([#44](https://github.com/Matysh/houseplan-card/issues/44),
  [#74](https://github.com/Matysh/houseplan-card/issues/74),
  [#126](https://github.com/Matysh/houseplan-card/issues/126),
  [#381](https://github.com/Matysh/houseplan-card/issues/381),
  [#385](https://github.com/Matysh/houseplan-card/issues/385)).
- Camera moves are now smooth, furniture can be resized, mirrored and rotated
  precisely, and tight house framing ignores hidden architecture; compatibility
  guards also protect old and future plan configs
  ([#82](https://github.com/Matysh/houseplan-card/issues/82),
  [#396](https://github.com/Matysh/houseplan-card/issues/396),
  [#383](https://github.com/Matysh/houseplan-card/issues/383),
  [#384](https://github.com/Matysh/houseplan-card/issues/384),
  [#33](https://github.com/Matysh/houseplan-card/issues/33)).
- Small fixes and improvements.

## v1.70.0-beta.5 — 2026-09-02

- The first load after upgrading no longer calculates a large floor twice while
  House Plan establishes Home Assistant Area tracking. Startup of the 20-room
  benchmark floor is back to the previous stable line's time
  ([#126](https://github.com/Matysh/houseplan-card/issues/126)).

## v1.70.0-beta.4 — 2026-09-02

- **Help & feedback** now uses the same 44 px header button as General settings,
  and its message field uses the ordinary input surface instead of a grey tint
  ([#415](https://github.com/Matysh/houseplan-card/issues/415)).

## v1.70.0-beta.3 — 2026-09-02

- The new **Help & feedback** dialog keeps version, documentation and project
  links together and can send a private report without exposing it publicly.
  A diagnostic attachment is always opt-in: House Plan shows the exact
  anonymized JSON first, removes names and Home Assistant IDs, warns that exact
  home geometry remains, and keeps failed drafts available for retry or manual
  recovery ([#43](https://github.com/Matysh/houseplan-card/issues/43)).

- Delete and unlock confirmations now use House Plan's native dialog shell and
  expose an alert dialog together with its consequence text to screen readers;
  ordinary dialogs continue to use Home Assistant's dialog chrome
  ([#406](https://github.com/Matysh/houseplan-card/issues/406)).

- A failed config write while following a device to another Home Assistant
  Area no longer silently discards its manually placed position: House Plan
  restores the point before retrying, or marks the marker for attention if the
  restore also fails. The move now removes Undo/Redo entries only for that
  marker instead of clearing position history for every device
  ([#403](https://github.com/Matysh/houseplan-card/issues/403)).

- Confirmations now work before the first space exists: deleting a stored plan
  during onboarding asks, and answers, instead of doing nothing
  ([#402](https://github.com/Matysh/houseplan-card/issues/402)).

## v1.70.0-beta.2 — 2026-08-31

- Moving a device or a directly placed entity to another Home Assistant Area
  now moves its marker to that Area's House Plan room too, even after the marker
  was dragged manually. The new position uses the normal room grid and is
  marked for attention; an explicit House Plan room still wins
  ([#126](https://github.com/Matysh/houseplan-card/issues/126)).

- Small furniture is easier to resize proportionally: the corner handle now
  wins the tap over the side handle when the two overlap, which they do on
  anything narrower than about 80 cm
  ([#400](https://github.com/Matysh/houseplan-card/issues/400)).

- Undo/Redo of marker positions no longer goes dark on its own: the card now
  keeps exactly what it sent to the server, so a reconnect or a second tab
  stops looking like someone else's edit
  ([#397](https://github.com/Matysh/houseplan-card/issues/397)).

- Dangerous actions now use one accessible House Plan confirmation dialog
  instead of the browser prompt. Device, draft, plan and space deletion plus
  lock opening share clear consequences, safe Cancel/X/Escape behaviour and
  stale-target protection ([#32](https://github.com/Matysh/houseplan-card/issues/32)).
- Zooming feels honest again: the zoom you see when you tap the plan
  mid-animation is the zoom that gets remembered, and a fast trackpad series
  keeps the point under the cursor exactly where it was
  ([#396](https://github.com/Matysh/houseplan-card/issues/396)).

## v1.70.0-beta.1 — 2026-08-30

- Wheel, zoom buttons, **Fit all**, the home arrow and kiosk double-tap now
  move the plan through a short smooth camera transition. Pinch and pan remain
  direct, and reduced-motion systems still update instantly
  ([#82](https://github.com/Matysh/houseplan-card/issues/82)).

- Backend errors now always reach you localized: every stable error code has
  a translated message in all four languages, unknown codes fall back to a
  localized text with the code instead of a raw English sentence, and the
  open-passage/jamb-margin details travel as structured data. Under the
  hood the backend gained coverage, lint and typing gates in CI
  ([#42](https://github.com/Matysh/houseplan-card/issues/42)).

- The Device editor now has its own Undo/Redo history for marker positions.
  One completed drag is one step; cancelled or failed moves add nothing, and
  the 50-step session history is available from persistent toolbar buttons or
  `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` and `Ctrl+Y`
  ([#74](https://github.com/Matysh/houseplan-card/issues/74)).

- Device discovery lost its last hidden knobs: light grouping and the
  excluded-integrations list are now visible **Discovery filters** on the
  catalog's Available tab, with appear/disappear counters before saving and
  the integration named on every excluded candidate. Room climate now follows
  the same user-configured exclusions as discovery
  ([#44](https://github.com/Matysh/houseplan-card/issues/44)).

- Old and future plan configs are now guarded by machinery instead of habit:
  the backend schema is dumped into a committed manifest, frontend and
  backend value lists are compared in CI with an explicit allow-list for the
  few legitimate compatibility divergences, and lifecycle fixtures prove a
  config from the oldest supported era — or one from the future — loads
  without silent loss ([#33](https://github.com/Matysh/houseplan-card/issues/33)).

- Critical plan, light, background and device-catalog settings now have concise
  contextual help in all four interface languages, without changing the
  setting when the help is opened
  ([#86](https://github.com/Matysh/houseplan-card/issues/86)).

- Clicking the already-selected binding in the marker dialog no longer silently
  resets the configured value source and badge to automatic — the reset now
  happens only on an actual change of binding
  ([#385](https://github.com/Matysh/houseplan-card/issues/385)).

- Furniture can now be resized smoothly with corner or one-axis handles,
  mirrored horizontally/vertically by dragging through an edge or from its
  properties, and rotated freely with `Shift` snapping to 45°. Selection also
  gets a physical 10 cm path-shaped tolerance without making the empty box
  clickable ([#383](https://github.com/Matysh/houseplan-card/issues/383)).

- Device markers can now use **Do nothing** as their tap action. Short click,
  tap, Enter and Space are then quiet no-ops, while marker appearance,
  long-press House Plan details and right-click HA more-info remain available
  ([#381](https://github.com/Matysh/houseplan-card/issues/381)).

- `fit: house` in `houseplan-space-card` no longer lets hidden architecture
  widen the tight frame: with `show_borders` off, walls, partitions and
  columns stay out of the vote, matching the existing rule for hidden opening
  symbols ([#384](https://github.com/Matysh/houseplan-card/issues/384)).

## v1.69.0 — 2026-08-30

- House Plan now speaks German and French, keeps the editors outside the
  initial View download, and lets **Value + state** select an exact reading
  source. External writers must now send `expected_rev` when updating a
  non-empty config or layout store
  ([#348](https://github.com/Matysh/houseplan-card/issues/348),
  [#371](https://github.com/Matysh/houseplan-card/issues/371),
  [#337](https://github.com/Matysh/houseplan-card/issues/337),
  [#378](https://github.com/Matysh/houseplan-card/issues/378),
  [#340](https://github.com/Matysh/houseplan-card/issues/340)).
- The Background editor gained 56 furniture types, a live placement preview,
  safe reduction for huge images, passive device landmarks, and one persistent
  default style for new objects
  ([#159](https://github.com/Matysh/houseplan-card/issues/159),
  [#359](https://github.com/Matysh/houseplan-card/issues/359),
  [#39](https://github.com/Matysh/houseplan-card/issues/39),
  [#362](https://github.com/Matysh/houseplan-card/issues/362),
  [#360](https://github.com/Matysh/houseplan-card/issues/360),
  [#377](https://github.com/Matysh/houseplan-card/issues/377)).
- Glow now follows live door and gate geometry and can be enabled in
  `houseplan-space-card`, which also offers tight whole-house framing and
  cached light rendering
  ([#20](https://github.com/Matysh/houseplan-card/issues/20),
  [#374](https://github.com/Matysh/houseplan-card/issues/374),
  [#373](https://github.com/Matysh/houseplan-card/issues/373),
  [#375](https://github.com/Matysh/houseplan-card/issues/375)).
- Small fixes and improvements.

## v1.69.0-beta.5 — 2026-08-29

- **Value + state** can now show the exact reading the user needs instead of
  relying only on the automatically chosen entity state. The Device editor
  offers the same states, useful attributes, LQI and linked-light values as
  the adjacent value badge; for example, a cover can show `42 %` position
  instead of `Open`. Existing markers keep their previous automatic behaviour,
  and tapping the value still runs the same action
  ([#378](https://github.com/Matysh/houseplan-card/issues/378)).
- Glow in `houseplan-space-card` no longer rebuilds its light graph and wall
  scene from scratch on every Home Assistant tick: the static path now shares
  the caching machinery of the full card (light-graph cache, an LRU pool of
  barrier scenes so a moving door reuses both of its states, the fast masonry
  recut path, and a cached room clip). This also fixes a light-graph cache
  regression the full card picked up in beta.4
  ([#375](https://github.com/Matysh/houseplan-card/issues/375)).
- `houseplan-space-card` can now opt into `fit: house`: the complete house
  structure fills a compact card without the ordinary 5% breathing room, while
  backdrop, decor, labels and device markers no longer make it smaller. The
  existing all-content frame remains the default and the house itself is never
  cropped ([#373](https://github.com/Matysh/houseplan-card/issues/373)).

- The Background editor's default colour and style for new objects now
  survives a page reload: the choice is saved with the plan
  (`settings.decor_default_style`) and shared by every editor of that plan
  ([#377](https://github.com/Matysh/houseplan-card/issues/377)).

- `houseplan-space-card` with `title: null` (a YAML `title:` line with no
  value) now gets the same compact frame as the explicit `title: ""`; small
  polish from the beta.4 audit rides along: furniture strokes in the labs
  isometric view follow the decor camera again, a non-boolean `light_pools`
  value no longer keeps an idle glow runtime alive, and the guides now state
  that room labels stay inert while the Background editor is active
  ([#376](https://github.com/Matysh/houseplan-card/issues/376)).

## v1.69.0-beta.4 — 2026-08-29

- The read-only `houseplan-space-card` can now opt into the full plan's radial
  Glow and wall shadows with `light_pools: true`. It uses the same source
  colour, brightness, radius, openings and physical occluders while remaining
  fully non-interactive; the option defaults to `false` to preserve the cheap
  existing-card path ([#374](https://github.com/Matysh/houseplan-card/issues/374)).

- `houseplan-space-card` with an explicit `title: ""` now removes the empty
  top framing strip together with the header, while preserving its side and
  bottom spacing ([#372](https://github.com/Matysh/houseplan-card/issues/372)).

- House Plan now speaks French: a complete community translation contributed
  by @OUARZA, loaded lazily like German so the ordinary View bundle stays the
  same size. `Français` can be selected explicitly and is chosen
  automatically for French Home Assistant profiles
  ([#371](https://github.com/Matysh/houseplan-card/issues/371)).

- Breaking for external writers (scripts, automations, custom integrations
  that write plans directly): `houseplan/config/set` and `houseplan/layout/set`
  over a non-empty store now require `expected_rev` and answer `conflict`
  without it. Read the current `rev` from `houseplan/config/get` /
  `houseplan/layout/get` first; the card itself has sent the revision since
  v1.60 and is unaffected
  ([#340](https://github.com/Matysh/houseplan-card/issues/340),
  [#356](https://github.com/Matysh/houseplan-card/issues/356),
  [#368](https://github.com/Matysh/houseplan-card/issues/368)).

- The Device editor once again has a direct **Add** button immediately before
  **Devices**, so a new marker can be created without opening the catalog
  first ([#363](https://github.com/Matysh/houseplan-card/issues/363)).

- A gate or door bound to a position-reporting cover no longer stutters the
  whole card while it moves: the light cut through the opening now steps on a
  5% grid, cutting the heavy geometry recomputes from about a hundred per
  cycle to at most twenty
  ([#366](https://github.com/Matysh/houseplan-card/issues/366)).

- The Background editor now keeps its default colour and opacity on the main
  toolbar for every tool. One choice applies to new lines, shape outlines, text
  and furniture without changing existing objects or independent shape fills
  ([#360](https://github.com/Matysh/houseplan-card/issues/360)).

- Furniture outline width now follows plan zoom like the same physical width
  on lines and shapes, while independent width/depth resizing still keeps
  horizontal, vertical and diagonal strokes equally thick
  ([#361](https://github.com/Matysh/houseplan-card/issues/361)).
- A batch of small honesty fixes from the audit: room climate now reaches
  legacy markers that never stored an explicit "no HA Area" value; a device
  whose entities were all deliberately disabled no longer glows as alive; the
  furniture preview follows Shift instantly; a right click with an armed tool
  no longer stamps objects; a dropped vacuum-trail segment (broken
  calibration) is reported in the console instead of vanishing silently
  ([#369](https://github.com/Matysh/houseplan-card/issues/369)).

- Device markers in the Background editor are now passive, translucent
  landmarks: their core, ring, value capsule and badges no longer hover, open,
  actuate or drag, and a drawing or furniture tool receives a press through
  the whole visible marker instead of losing that point
  ([#362](https://github.com/Matysh/houseplan-card/issues/362)).
- Very large backdrop images no longer freeze tablets: the card reads the
  resolution from the file header before anything heavy happens, shows the
  real numbers and offers a safe reduced copy (aspect and transparency
  preserved). Your original file is never modified, and the current plan
  survives every failure
  ([#39](https://github.com/Matysh/houseplan-card/issues/39)).

## v1.69.0-beta.3 — 2026-08-29

- Furniture placement in the Background editor now shows a translucent mouse
  preview with the exact future size, rotation and wall snap. It follows live
  size edits and disappears without a config change on cancel; on touch,
  movement, cancellation or a second contact cannot create an accidental item
  ([#359](https://github.com/Matysh/houseplan-card/issues/359)).

- Robot-vacuum trails now follow the same recorded points with softly rounded
  corners instead of a visibly segmented polyline. Current and previous runs
  use the same bounded curve, preserve telemetry gaps and never deviate by more
  than 17.5 cm from the recorded route
  ([#209](https://github.com/Matysh/houseplan-card/issues/209)).

- A robot vacuum that reports its live position no longer freezes the card
  on a freshly opened page: the map-id lookup ran inside the render cycle
  and required editor code that a cold tab has not loaded yet, so the very
  first frame was also the last one
  ([#358](https://github.com/Matysh/houseplan-card/issues/358)).

- Glow now follows the live state of bound interior doors and gates: a closed
  opening blocks light, an open one passes it, and a positional cover exposes
  the matching fraction of the aperture. Passages remain open, windows and
  exterior openings remain opaque, and unrelated Home Assistant updates reuse
  the existing light geometry ([#20](https://github.com/Matysh/houseplan-card/issues/20)).

- Tapping a device on a freshly opened page works again without first
  visiting any editor screen. A wall switch controlling virtual light sources
  (and every other tap-to-toggle device) silently ignored the tap on a cold
  tab until the device settings were opened once — the View card now resolves
  the tap entirely on its own, without the lazy editor code
  ([#357](https://github.com/Matysh/houseplan-card/issues/357)).

## v1.69.0-beta.2 — 2026-08-28

- The Background furniture library now has 56 top-view symbols and a compact
  two-level picker: choose a front-view category, then the exact plan variant.
  Existing furniture keeps its saved geometry while 18 drawings receive the
  new original artwork ([#159](https://github.com/Matysh/houseplan-card/issues/159)).

- If the optional language pack (currently German) cannot be downloaded, the
  card now says so with a toast instead of silently switching to English; the
  locale runtime the card ships is now the same code the i18n test suite
  proves ([#354](https://github.com/Matysh/houseplan-card/issues/354)).

- A stale or third-party client can no longer silently replace saved device
  positions by sending a whole layout without its revision. Revision-less
  bootstrap remains available only while the layout store is empty
  ([#356](https://github.com/Matysh/houseplan-card/issues/356)).

- Room temperature and humidity now follow where a real sensor is placed in
  House Plan instead of remaining in its Home Assistant Area. This also gives
  automatic climate values to rooms without an HA Area; labels, tooltips and
  temperature fills stay in sync ([#317](https://github.com/Matysh/houseplan-card/issues/317)).

- Active physical wall controllers that Home Assistant exposes without any own
  entities no longer look permanently unavailable: they now stay opaque and
  follow their controlled target as yellow when working or neutral otherwise
  ([#318](https://github.com/Matysh/houseplan-card/issues/318)).

- An outdated tab or third-party client can no longer silently replace a newer
  saved plan by omitting its configuration revision. House Plan rejects that
  write as a conflict and keeps the server copy intact; revision-less bootstrap
  remains available only while the configuration store is empty
  ([#340](https://github.com/Matysh/houseplan-card/issues/340)).

- The lazy editor survives flaky networks and updates: after a network
  failure the "Edit" press retries the download instead of staying dead until
  a page refresh, the toast says what to do, and a stale cached
  `houseplan-card.js` after an update shows a "reload the page" panel instead
  of an empty card. Content-hashed chunks are now served with immutable
  caching ([#353](https://github.com/Matysh/houseplan-card/issues/353)).

- A very acute apex between walls of different thickness (say 15 and 30 cm)
  on legacy plans renders as an honest tip again instead of the "trident":
  the inner-face convergence accounts for both thicknesses, not just the
  larger one ([#339](https://github.com/Matysh/houseplan-card/issues/339)).

- Vacuum trails now reconcile with ordinary plan edits on the server: deleting
  a marker also removes its stored runs even if the browser-side cleanup was
  interrupted, and a position sampled during Home Assistant startup is saved
  instead of remaining memory-only
  ([#335](https://github.com/Matysh/houseplan-card/issues/335)).

## v1.69.0-beta.1 — 2026-08-28

- House Plan now has a complete German interface. `Deutsch` can be selected
  explicitly and is chosen automatically for German Home Assistant profiles;
  the locale loads on demand without making the ordinary View bundle larger
  ([#348](https://github.com/Matysh/houseplan-card/issues/348)).

- View now starts without downloading the three editors; their shared runtime
  is loaded on first use and protected by one retry and a build-version check.
  Release tooling verifies both runtime versions, while test tooling checks the
  complete multi-file frontend asset tree rather than one JavaScript file
  ([#337](https://github.com/Matysh/houseplan-card/issues/337)).

- The wall-junction checks are honest at the boundaries: false refusals on
  microscopic coordinate noise are gone, very long walls no longer crash the
  check, and an internal check error refuses the write instead of waving it
  through
  ([#331](https://github.com/Matysh/houseplan-card/issues/331)).

- Saving and resizing large plans no longer freezes Home Assistant: the
  junction-limit checks (#329) are orders of magnitude faster — the heavy
  part left the server's main loop, repeated work is cached
  ([#330](https://github.com/Matysh/houseplan-card/issues/330)).

- Sharp room corners are honest again: a very acute apex used to break into a
  «trident» of pikes and notches, and drawing now refuses the shapes that
  cause it — walls closer than 15°, more than six walls in one node, segments
  shorter than 20 cm or than their own thickness, nodes closer than 5 cm and
  rooms with no interior left. Length is measured along the whole wall, so a
  short filler segment compensating a thickness step stays legal
  ([#329](https://github.com/Matysh/houseplan-card/issues/329)).
- The Device editor now has one searchable lifecycle catalog for devices on
  the plan, available bindings, hidden markers and bindings available to add
  again. It explains Home Assistant status separately, can find markers on the
  plan using the room names visible there, and keeps hide/show/add/re-add flows in one place
  ([#29](https://github.com/Matysh/houseplan-card/issues/29)).

## v1.68.1 — 2026-08-27

- Creating a space no longer reports `v8+ space requires wall_segments` while
  leaving an unsaved ghost space on screen; a failed space save now restores
  the server-backed state before another create or delete
  ([#324](https://github.com/Matysh/houseplan-card/issues/324)).

## v1.68.0 — 2026-08-27

- Structural plan edits now rely on stable wall-segment IDs: thickness, draft
  lineage and opening ownership survive Resize, Undo/Redo, import, optimization
  and repeated editing. The model-v9 upgrade is atomic, while conflicts between
  legacy boundaries and openings resolve automatically and deterministically.
  Exporting a backup before the first structural save or Optimize plans run is
  recommended because older versions do not understand the new wall model
  ([#282](https://github.com/Matysh/houseplan-card/issues/282),
  [#316](https://github.com/Matysh/houseplan-card/issues/316),
  [#319](https://github.com/Matysh/houseplan-card/issues/319)).
- Virtual walls are replaced by ordinary `0 cm` walls. They can be drawn and
  changed with the Walls and Thickness tools, while each space can render them
  dashed, transmitting Glow and sunlight, or solid as an exact zero-area light
  barrier ([#306](https://github.com/Matysh/houseplan-card/issues/306)).
- Wall editing is more reliable: axes and nodes remain visible across tools,
  standalone and saved-draft walls work with Thickness, and complex junctions
  and acute corners no longer leave teeth, steps or white wedges.
- Small fixes and improvements.

## v1.68.0-beta.4 — 2026-08-27

- Updating to the new wall model no longer freezes editing: the server now
  recognises the first write of a newer card over an older document (for
  example one that still carried an orphan legacy border) instead of demanding
  a card update that was already installed
  ([#319](https://github.com/Matysh/houseplan-card/issues/319)).
- Drawing works again everywhere: converting a plan to the new wall model no
  longer stops on a legacy border/opening conflict. A door standing inside a
  former «border» keeps its real wall (the gap continues on both sides), an
  ambiguous carrier is resolved deterministically, and an opening with no
  usable wall at all is kept as data — inert until you re-place it
  ([#316](https://github.com/Matysh/houseplan-card/issues/316)).

## v1.68.0-beta.3 — 2026-08-26

- Walls now use one model at every thickness. The separate **Boundary** tool
  and virtual-wall entity are gone: **Walls** and **Thickness** accept `0 cm`
  for room contours, saved drafts and independent walls. Each space can draw
  all zero-thickness walls dashed (default, transmits Glow and sun) or solid
  (an exact zero-area light barrier). Legacy virtual spans migrate atomically
  into stable model-v9 wall segments; all existing `cm:0` segments deliberately
  receive the same semantics, so a small number of old plans may change
  appearance or light transmission. Zero walls create no masonry, area or
  opening tunnel and cannot host an opening. Export a backup before the first
  structural save, import or **Optimize plans** that writes model v9: downgrade
  to an older version does not understand the new wall model, and restoring
  that backup is the supported way back
  ([#306](https://github.com/Matysh/houseplan-card/issues/306)).

## v1.68.0-beta.2 — 2026-08-26

- The Russian binding dialog names its entities toggle exactly as the user
  guide does: «Показывать сущности»
  ([#269](https://github.com/Matysh/houseplan-card/issues/269)).
- A refused geometry preflight now explains itself: the dialog names the
  reason per space, offers a one-click copyable diagnostics block (with an
  inline fallback when the clipboard is unavailable) and logs one structured
  dev record. The «update House Plan» advice only appears when the card and
  integration versions actually differ
  ([#295](https://github.com/Matysh/houseplan-card/issues/295)).

- The Thickness tool now serves every wall: standalone partitions and saved
  draft segments can be picked and resized just like room contours, with the
  independent wall winning an exact overlap. Zero stays refused for
  standalone walls — a wall without thickness does not exist
  ([#313](https://github.com/Matysh/houseplan-card/issues/313)).
- Drawing rooms on model-v8 plans is reliable again: unfinished wall chains
  keep their segment identity through intermediate saves and Undo, while a
  rejected save immediately restores the last server-accepted geometry instead
  of leaving a temporary room or stray partition on the plan
  ([#314](https://github.com/Matysh/houseplan-card/issues/314)).

## v1.68.0-beta.1 — 2026-08-26

- Two walls meeting at an acute angle keep their full drawing point again —
  the #309 chamfer now applies only to nodes of three and more walls. The
  real tooth is gone instead: the deeper wall's butt end no longer pokes
  sideways past the face of its thinner partner
  ([#310](https://github.com/Matysh/houseplan-card/issues/310)).

- Wall junctions no longer sprout teeth: a mitre apex is limited to 1.5
  half-depths and anything longer is closed with a flat drafting chamfer, so
  acute pairs lose their tails, thick multi-wall nodes lose their peaks, and
  mixed-thickness crosses no longer show a step in a foreign quadrant. Square
  corners are untouched
  ([#309](https://github.com/Matysh/houseplan-card/issues/309)).
- Structural wall edits now keep thickness, draft lineage and door/window/gate/
  passage ownership attached to stable wall-segment IDs. Existing plans upgrade
  atomically on their first structural edit or through **Optimize plans**;
  Resize, Undo/Redo and repeated edits preserve the same identities without
  accumulating off-grid coordinates. The backend Optimize transaction also
  enforces this upgrade when invoked directly. An authored wall chain remains
  valid when it becomes a room or independent walls, while a rejected
  transaction stores no partial result and no longer reports false success.
  An invalid open passage also retains its specific actionable error instead
  of being masked by the generic wall-model migration blocker. The compact
  space card keeps wall-hosted doors, windows, gates and passages visible after
  the migration as well, including the physical gap in masonry for a passage.
  Wall-hosted windows keep casting sunlight after an
  edit, partial open boundaries remain writable on migrated plans, and clearing
  wall thickness no longer restores its previous value.
  Ambiguous legacy geometry is
  left unchanged with a recovery prompt. No Plan editor controls or
  zero-thickness-wall behaviour changed
  ([#282](https://github.com/Matysh/houseplan-card/issues/282)).
- The active wall chain keeps its axis and node markers visible on already
  placed segments while drawing. The chain ink now paints above the wall
  masonry (and below the snap overlay), so each click no longer buries the
  yellow axis under the freshly persisted wall body
  ([#307](https://github.com/Matysh/houseplan-card/issues/307)).

## v1.67.0-rc.3 — 2026-08-25

- Wall junctions no longer leave white wedges and notches. A node where three
  or more walls meet is now completed with sector fans and the exact strips of
  its rays: a node closes with a full mitre, like an ordinary wall
  intersection on a drawing — the old junction chamfers are gone. The
  no-holes invariant is checked automatically on a set of 16
  close-up junction scenes and on the plan from the original report
  ([#302](https://github.com/Matysh/houseplan-card/issues/302)).
- Every Plan editor tool now shows the same complete set of wall axes and
  structural endpoints. Switching from Walls to Thickness no longer hides room
  axes, while each tool keeps its own hints and live preview
  ([#304](https://github.com/Matysh/houseplan-card/issues/304)).
- Re-importing an already imported space no longer grows nested internal-ID
  prefixes. Preview and Apply now share one immutable candidate, safely repair
  only uniquely proven references to earlier copies, and preserve ambiguous
  references without guessing or deletion; the import dialog exposes the
  reference details ([#265](https://github.com/Matysh/houseplan-card/issues/265)).
- The wall-thickness tool now highlights a real wall at its actual physical
  width instead of inflating thin walls according to the plan's grid size.
  Zero-thickness walls keep a visible, scale-independent highlight and the
  generous pointer hit area is unchanged
  ([#303](https://github.com/Matysh/houseplan-card/issues/303)).
- Contact sensors and locks in the opening properties dialog can now be
  searched by friendly name or full entity ID. The selector keeps door/window
  candidates prioritised and shows the entity ID beside every result
  ([#301](https://github.com/Matysh/houseplan-card/issues/301)).

## v1.67.0-rc.2 — 2026-08-25

- Hidden independent wall sections and saved wall chains now keep their axes
  and original endpoints visible above all masonry in every Plan tool. “Optimize
  plans” can absorb every exactly covered section into one or more consecutive
  room walls, retain any unproven residual and its openings, and remove a saved
  chain only when all of it is redundant. This clears real invisible Resize
  blockers without shrinking walls or deleting unfinished work. The server
  independently proves the complete removed axis, including walls without
  openings, and the Optimize report names redundant saved chains separately
  ([#296](https://github.com/Matysh/houseplan-card/issues/296)).
- Resize no longer proportionally shifts thickness-record endpoints on
  neighbouring walls. Fixed-topology moves now preserve unrelated wall records,
  keep new endpoints on the plan grid and their real carriers, and reject an
  ambiguous candidate before it can damage a different wall
  ([#298](https://github.com/Matysh/houseplan-card/issues/298)).
- Resize now labels and highlights only the two side walls being measured,
  removes the redundant length from the moving wall, and shows each affected
  room's live area beside its own side of that wall. Shared and narrow rooms
  keep both areas visible with leader lines, without covering each other or the
  room-settings button
  ([#300](https://github.com/Matysh/houseplan-card/issues/300)).
- “Optimize plans” and room deletion no longer combine an equal wall thickness
  across a shared-to-outer boundary or between different pairs of rooms. The
  saved wall profile keeps each physical role at its exact breakpoint, avoiding
  a record that changes meaning halfway through its span
  ([#299](https://github.com/Matysh/houseplan-card/issues/299)).
- While drawing Walls, `Esc` now finishes all accepted segments as independent
  walls and releases the last point without deleting geometry or leaving the
  tool. The next click starts a new chain; `Ctrl/Cmd+Z` remains the shortcut
  that removes the last point and segment
  ([#294](https://github.com/Matysh/houseplan-card/issues/294)).

## v1.67.0-rc.1 — 2026-08-24

- Republished the reviewed beta.10 candidate under an RC identifier so HACS
  discovers it after beta.9; the application code and user-visible behaviour
  are unchanged.

## v1.67.0-beta.10 — 2026-08-24

- Resize availability on real plans is now protected by an exact per-wall
  audit using the production safety resolver. Disabled handles explain the
  actual geometric restriction in clearer language; click, tap, Enter and
  Space expose the same reason, and a separate overlapping partition, draft or
  column now includes the safe action to remove or move it
  ([#292](https://github.com/Matysh/houseplan-card/issues/292)).
- An enabled Resize handle now follows the real pointer on the affected
  second-floor layout instead of staying inert. The gesture measures movement
  from the press point, preserves one continuous side-wall thickness record,
  keeps working outside the handle through pointer capture, and stops at the
  last renderable preview with an explicit message instead of silently doing
  nothing. Undo remains available after the write acknowledgement, including
  for an older plan that the storage boundary repairs while saving
  ([#293](https://github.com/Matysh/houseplan-card/issues/293)).
- Every saved plan coordinate now converges to the exact shared `1/240` grid
  value when it differs only by an invisible floating-point tail. Authored
  off-grid/diagonal geometry is preserved. “Optimize plans” reports the number
  of cleaned values, their sub-millimetre maximum movement and only the floors
  actually touched, while ordinary config/layout writes prevent the noise from
  returning ([#291](https://github.com/Matysh/houseplan-card/issues/291)).
- Resize now checks both side walls before starting a drag. It stops at the
  exact grid node where a wall would switch between shared and outer material,
  and disables a gesture with no safe direction, so a 20 cm shared thickness
  can no longer be stretched onto a new outer section
  ([#289](https://github.com/Matysh/houseplan-card/issues/289)).
- A short arm at a multi-wall junction no longer lets the local bevel mask
  erase the shared wall attached to its far endpoint. The four 45-step masonry
  gaps from the real second-floor plan are now closed consistently in every
  wall consumer without extending the short arm or changing saved geometry
  ([#288](https://github.com/Matysh/houseplan-card/issues/288)).
- Walls now stores visually horizontal or vertical segments on an exact axis
  instead of allowing an invisible one-grid-step slope. **Optimize plans** can
  explicitly straighten the same defect in older plans, counting a shared wall
  once, reporting the maximum movement before confirmation and preserving true
  diagonals; Cancel and one-deep Undo keep the operation reversible
  ([#290](https://github.com/Matysh/houseplan-card/issues/290)).

## v1.67.0-beta.9 — 2026-08-24

- “Optimize plans” now safely removes exact redundant partitions over outer
  room walls, including lossless reattachment of their hosted windows. Resize
  then actually moves an eligible shared wall; a handle with no valid grid step
  no longer looks enabled and explains the blocking reason
  ([#281](https://github.com/Matysh/houseplan-card/issues/281)).
- The backend now accepts a proved Optimize reconciliation of a coincident
  partition: its opening remains on the same shared wall through Apply, reload
  and Undo. Arbitrary host stripping by an ordinary write or crafted candidate
  is still rejected ([#280](https://github.com/Matysh/houseplan-card/issues/280)).
- A nearly perpendicular T-junction now preserves all physical masonry when
  its saved axis has a small valid slope. The two white wedges disappear in
  every mode without straightening stored coordinates, while deliberately
  diagonal bevels stay bounded
  ([#279](https://github.com/Matysh/houseplan-card/issues/279)).

## v1.67.0-beta.8 — 2026-08-24

- A local wall-union failure can no longer blank the masonry of an entire
  space. Valid wall components remain visible consistently in Plan, View,
  Static, hidden Iso and light barriers, while every edit that changes physical
  geometry is checked before history or storage is touched. An unsafe change is
  canceled with an explicit message; non-geometry edits remain available for
  recovery and export ([#278](https://github.com/Matysh/houseplan-card/issues/278)).
- Resize now moves only a provably safe horizontal or vertical room wall. An
  exact shared wall may reshape at most two rooms and stops at the first
  corner, opening jamb, third-room contact or other topology change; partial,
  diagonal and ambiguous walls remain visible but explain why they are
  disabled. Preview and commit use the same fixed-topology result, so resizing
  can no longer split thickness records, leave wall fragments behind or make
  the space masonry disappear. If persisted thickness or virtual-span metadata
  cannot be moved losslessly, the wall visibly stops at the last safe position
  ([#277](https://github.com/Matysh/houseplan-card/issues/277)).
- “Optimize plans” now repairs an exact redundant independent wall drawn over
  one solid shared room boundary. Its hosted door/window/gate is reattached to
  the room wall without moving or losing bindings, the wider of the two
  centred wall bodies is preserved, and Boundary/Thickness then operate on one
  canonical wall. Partial or ambiguous overlaps remain untouched
  ([#276](https://github.com/Matysh/houseplan-card/issues/276)).

## v1.67.0-beta.7 — 2026-08-24

- Perpendicular T/X wall junctions now keep the complete finite width of every
  participating wall, including neighbouring junctions whose repair windows
  overlap. Exterior-connected white corner notches, apparent thickness loss
  and the large mixed-depth wall void are removed consistently in Plan, View,
  Static, hidden Iso, paper/floor and light barriers. Optimize may correctly
  remain a no-op because valid saved axes and thicknesses are not rewritten
  ([#275](https://github.com/Matysh/houseplan-card/issues/275)).

## v1.67.0-beta.6 — 2026-08-24

- Wireless controllers now keep the same available/working state on the plan
  and in the device-dialog preview when a separately deleted target marker
  filters the configured light from the runtime roster. Live controller
  battery/LQI/update diagnostics continue to prove that the controller is
  online, while only an active controlled target makes it yellow
  ([#274](https://github.com/Matysh/houseplan-card/issues/274)).
- “Optimize plans” now removes a microscopic wall-thickness step beside a
  T-junction when the short fragment is bounded by two equal-thickness pieces
  of the same straight wall. The T-node and its perpendicular wall stay in
  place; fragments between two topology nodes or touching an opening boundary
  remain protected. Preview, Apply, reload and maintenance Undo use the same
  canonical result ([#273](https://github.com/Matysh/houseplan-card/issues/273)).
- Degree-3+ wall junctions no longer extend a short wall arm up to `8×` the
  largest half-thickness. Plan, View, Static, hidden Iso, floor, shadows and
  light barriers now stop at the real saved endpoint, including when a short
  thick arm shares its direction with a longer thin wall
  ([#271](https://github.com/Matysh/houseplan-card/issues/271)).
- Multi-wall junctions no longer retain enclosed white triangular holes when
  the legal bounded bevel reaches the exterior at only one mathematical point.
  The bevel now has a finite local exit to the surrounding room/background,
  while its `1.25 × H` limit, incident wall centrelines and the protection
  against long mitre spikes remain unchanged. Semantic geometry, browser and
  golden inventories now require zero enclosed holes across Plan, View, kiosk,
  Static, hidden Iso and light/sun barriers
  ([#272](https://github.com/Matysh/houseplan-card/issues/272)).

## v1.67.0-beta.5 — 2026-08-23

- After deleting a complete HA device from the plan, any one of its active
  entities can now be added back separately through **Add → Show entities**.
  The selected entity returns as a normal live marker with a fresh position,
  while the parent device and unselected siblings stay deleted; the complete
  device remains available for an intentional later re-add
  ([#262](https://github.com/Matysh/houseplan-card/issues/262)).
- Thick T-junctions no longer show white triangular gaps on the exterior side
  when three or more walls of different thickness meet. The bounded bevel now
  preserves valid masonry and paper up to the same limit on both sides of the
  room outline, consistently in Plan, View, kiosk, Static, hidden Iso and
  light/sun barriers, without restoring the former long mitre spike
  ([#261](https://github.com/Matysh/houseplan-card/issues/261)).
- Wall thickness now stays consistent across structural consumers when
  “Optimize plans” rewrites a compatibility key. Wall identity remains stable
  when an exact `1/240` grid endpoint is persisted with nine decimal places,
  and already affected records are read by their exact endpoint pair without
  broadening legacy midpoint matching. Optimize canonically repairs the stored
  key and remains a no-op after reload
  ([#258](https://github.com/Matysh/houseplan-card/issues/258)).

## v1.67.0-beta.4 — 2026-08-23

- Resizing a room no longer turns a thick wall into a thin centreline when the
  moved room edge covers only part of a longer wall. The covered part now keeps
  its thickness and follows the room, the untouched continuation stays in
  place, and an opening on the moved part follows it in the same Undo/Redo
  operation ([#253](https://github.com/Matysh/houseplan-card/issues/253)).
- “Optimize plans” now removes layout positions only when their room label,
  device or light-group owner is proven to no longer exist. The preview reports
  those cleanups in plain-language categories, keeps technical IDs inside
  collapsed Details, and preserves live or unverifiable owners. A separate
  opt-in can remove old positions of live objects before the main Apply; Cancel
  writes nothing and maintenance Undo restores the complete previous layout.
  This narrows the v1.59 promise to preserve every unattached entry: temporarily
  unavailable and unverified objects remain protected, while proven orphans no
  longer accumulate indefinitely
  ([#252](https://github.com/Matysh/houseplan-card/issues/252)).
- Wall junctions where three or more physical walls meet now use a bounded
  straight bevel instead of producing long hatched spikes, including mixed wall
  thicknesses. The node stays filled and matches across Plan, View, kiosk,
  Static, hidden Iso and light/shadow barriers; ordinary two-wall corners keep
  their previous shape. Clean room fills now use that same bounded masonry, so
  strongly asymmetric junctions cannot push floor outside the building or
  leave a missing floor pocket
  ([#249](https://github.com/Matysh/houseplan-card/issues/249)).
- A wireless switch or other controller no longer looks offline merely because
  its configured lamp or light group is unavailable. Fading now reflects the
  controller's own live entities (including battery and Zigbee LQI), while the
  targets still determine the yellow working state. Tapping a controller when
  none of its configured targets can be reached now names the unavailable
  target and explains that no action was performed
  ([#251](https://github.com/Matysh/houseplan-card/issues/251)).

## v1.67.0-beta.3 — 2026-08-23

- Door, window and gate symbols now remain exactly on the wall centreline for
  both opening directions. “Opens to the other side” only mirrors the door or
  window geometry, or reverses a gate's 10° turn; it no longer shifts an
  existing flipped door/window to the wall face. Jambs and wall cuts still span
  the full physical depth in Flat, Static and hidden Iso
  ([#250](https://github.com/Matysh/houseplan-card/issues/250)).

- Repeating “Optimize plans” immediately after a successful run now correctly
  reports that there is nothing to fix, including after the backend update
  event or a page reload. Optimize compares and retains the same nine-decimal
  geometry representation that the integration persists, so the binary
  `1/240` grid step no longer returns as freshly removed coordinate noise
  ([#248](https://github.com/Matysh/houseplan-card/issues/248)).

- “Optimize plans” now restores device references left behind by deleted or
  independently imported spaces. Exact import copies keep their positions;
  other active devices safely lose only the missing placement and return via
  their HA Area or the first space. The preview reports repaired and unresolved
  references. A space that still contains active devices cannot be deleted while
  another space remains; the sole remaining space can be removed without losing
  marker bindings or settings. A space import repairs matching target
  references, and the card editor warns when `default_floor` names a missing space
  ([#244](https://github.com/Matysh/houseplan-card/issues/244)).

## v1.67.0-beta.2 — 2026-08-22

- Door, window and gate symbols now sit on the centreline of thick room and
  independent walls by default, consistently in placement preview, Flat,
  Static and hidden Iso. Existing flipped doors/windows keep their explicit
  edge alignment; gates remain centred while the flip reverses their 10°
  opening direction on shared room and independent walls without a second
  mirror inversion, and jambs still span the full wall depth
  ([#242](https://github.com/Matysh/houseplan-card/issues/242)).

- Space tabs can once again be reordered with a real mouse drag in an editor.
  Browser pointer capture no longer traps the drop target on the held tab; a
  divider now marks the exact side where the space will be inserted, and
  releasing outside the tab strip leaves the saved order unchanged
  ([#243](https://github.com/Matysh/houseplan-card/issues/243)).

- Decorative lines, shapes, text and furniture are now drawn above opaque room
  fills, room hover, doorway fill and the dark Glow base, so the floor no
  longer hides them. Live light and sun, walls, opening symbols, devices and
  room labels keep their existing position above decor
  ([#231](https://github.com/Matysh/houseplan-card/issues/231)).

## v1.67.0-beta.1 — 2026-08-22

- “Optimize plans” now verifies the exact preview candidate with the same wall,
  opening, partition, column and floor geometry builders used by the card. If
  any space cannot be built safely, the preview names up to three affected
  spaces, explains how to report the problem and offers only Cancel: config,
  layout, revisions and the one-deep Undo snapshot remain untouched
  ([#199](https://github.com/Matysh/houseplan-card/issues/199)).

- Every config and device-layout write now canonicalizes persisted geometry to
  nine decimal places without snapping it to the grid. This removes invisible
  floating-point tails before they can break shared walls, room unions or Glow;
  import, maintenance recovery and server Undo use the same invariant. Repeating
  an unchanged canonical Save no longer creates a revision or consumes the
  one-deep Undo snapshot. Existing noisy plans are cleaned on their next write,
  or immediately through Optimize Plans
  ([#224](https://github.com/Matysh/houseplan-card/issues/224)).

- Grid precision no longer changes the appearance of the same physical plan.
  Room and wall outlines, openings and their hit areas, Plan hints, the static
  card and hidden isometric geometry now retain the `cell_cm: 5` visual size at
  every supported cell size, while physical objects and screen-fixed controls
  are not scaled twice. New metric spaces start at 1 cm per cell; imperial HA
  starts at 1 inch per cell and shows inches in the field. Existing values are
  neither migrated nor rounded when settings are opened and saved
  ([#239](https://github.com/Matysh/houseplan-card/issues/239)).

- While placing a door, window, gate or open passage, Plan now shows the usable
  distances from both jambs to the physical inner ends of the wall, with thin
  dimension lines and endpoint ticks. A shared wall shows four measurements —
  two for each room — and an independent wall measures to the nearest face of a
  connected wall or falls back to its own endpoint
  ([#238](https://github.com/Matysh/houseplan-card/issues/238)).

- Plan drawing is now fail-closed where precision matters: the active wall
  shows its centreline and endpoint, visually inseparable nodes ask for zoom,
  and Shift accepts only an exact 45° ray endpoint or wall intersection. A
  click inside an already closed empty wall contour can create its room; one
  unambiguous gap up to 2 cm is repaired only together with that confirmed
  room; ambiguous wider gaps remain ordinary drawing, and a wall carrying a
  hosted opening is never moved by repair. Deleting a room now explicitly
  offers to keep its exclusive physical walls or delete them, while shared
  walls and their openings survive
  ([#228](https://github.com/Matysh/houseplan-card/issues/228)).

- Resizing a room now reports the distance between wall faces, the number a tape
  measure gives: a 300 cm span between 15 cm walls reads 285 cm. The area label
  was already computed from the floor, so one bubble used to carry two
  conventions and neither number could be checked against anything. A passage or
  a side open to the next room keeps its full length, because there is no face to
  measure from. Area still subtracts columns and partitions, so length times
  length may differ from it — that gap is furniture in the room, not a change of
  ruler ([#233](https://github.com/Matysh/houseplan-card/issues/233)).

- A chain of walls now stores the thickness it was drawn with. A segment whose
  thickness was not recorded — which happened while the toolbar field was being
  edited between segments — used to be previewed at the drawn value and saved at
  15 cm, and the plan only revealed it later when the Thickness tool reported a
  number nobody had chosen. Preview, both writers and the Thickness highlight now
  read one resolver: a historical missing record inherits the previous segment,
  while the live rubber-band uses the current field value and therefore no longer
  changes thickness on click
  ([#234](https://github.com/Matysh/houseplan-card/issues/234)).

- Wall hatching no longer changes density with the space's grid scale. The same
  15 cm wall used to look different on plans with different `cell_cm` — from a
  dense set of stripes to almost none, a 25× spread. The step is now a distance
  on the plan (9.6 cm at any grid scale), which is exactly today's look at
  `cell_cm: 5`, and a wall twice as thick gets twice the stripes, like on a
  construction drawing. Hatching also stopped shifting as you zoom
  ([#230](https://github.com/Matysh/houseplan-card/issues/230)).

- A straight wall drawn in several clicks is now stored as one partition:
  seams between segments of the same thickness and direction are merged as soon
  as the chain is finished. A node stays only where something holds it — a third
  wall, a room wall, a column or the end of a saved draft. Older plans lose
  their seams through “Optimize plans”, reported on its own preview line; doors
  and windows keep their place
  ([#229](https://github.com/Matysh/houseplan-card/issues/229)).

- Space tabs can be reordered: grab a tab with the mouse in any editor mode and
  drop it where it belongs. The order is saved, and swipe and carousel
  navigation follow it. Markers stay exactly where they were
  ([#220](https://github.com/Matysh/houseplan-card/issues/220)).

- “Optimize plans” now removes microscopic floating-point noise from stored
  grid coordinates even when nothing visibly moves. Its preview separately
  reports updated spaces and cleaned coordinate values, and a second run is an
  exact no-op ([#223](https://github.com/Matysh/houseplan-card/issues/223)).
- Placing an individual Home Assistant entity no longer leaves a duplicate
  automatic marker of its complete parent device. The automatic marker now
  contains only the remaining active visible entities and disappears when
  none remain; two explicitly placed entity/device markers still coexist
  ([#226](https://github.com/Matysh/houseplan-card/issues/226)).
- Fixed a backup with PDF attachments refusing to import back with "The backup
  contains invalid or inconsistent content references". Attachment links that
  carry a cache-buster (`…/files/marker/doc.pdf?v=1783170649`) are now resolved
  by their path, as a URL rather than as a string
  ([#225](https://github.com/Matysh/houseplan-card/issues/225)).

## v1.66.0 — 2026-08-20

- Text device markers once again use a capsule-shaped outer outline instead of
  an ellipse.
- Glow no longer disappears from an entire space because of floating-point
  noise or one malformed room outline.
- Door and gate locks use green for locked and red for unlocked, while glyphs
  on orange device cores follow the light and dark themes consistently.
- Small fixes and improvements.

## v1.66.0-beta.1 — 2026-08-20

- Door and gate locks now use green for locked and red for unlocked on both
  compact opening badges and ordinary device markers. Every glyph on an orange
  device core is now white in the light theme and dark in the dark theme
  ([#219](https://github.com/Matysh/houseplan-card/issues/219)).
- Fixed Glow disappearing from an entire space when harmless floating-point
  tails or one malformed room outline upset floor clipping. Boolean inputs are
  now stabilised at render time, and a residual failure is isolated to the
  affected room without allowing light outside valid floors
  ([#218](https://github.com/Matysh/houseplan-card/issues/218)).
- Fixed Text device markers whose outer outline became an ellipse instead of
  matching the capsule-shaped value core and designer reference
  ([#217](https://github.com/Matysh/houseplan-card/issues/217)).

## v1.65.0-beta.9 — 2026-08-20

- Device marker cores now stay concentric with their outer shell at fractional
  sizes and common DPRs. Their current footprint is preserved without a late
  `0.9` visual factor, while the MDI glyph is 10% larger. A value capsule owns
  hover and the configured action across its complete visible area; opening
  lock badges follow the compact light/dark Lock/Unlock artwork; and marker
  LQI colours again move continuously from red to green
  ([#213](https://github.com/Matysh/houseplan-card/issues/213)).

## v1.65.0 — 2026-08-20

- Plan editing now uses one continuous Walls workflow, supports open passages
  and Home Assistant-aware openings in independent walls, and preserves exact
  wall thickness, snap gaps, junctions and room geometry through preview,
  optimization, import and rendering.
- Device placement and control are more predictable: exact toggle entities,
  registry-less opening bindings, linked virtual lights, room assignments
  without HA Areas and explicit appliance run states all follow the same live
  Home Assistant sources.
- Spaces can be exported as plan-only templates or pinned to one configured
  floor. New-space defaults, room labels, humidity tooltips and robot trails
  now stay consistent across the supported views and editing flows.
- Device markers use the new light/dark design system across plan, kiosk,
  editor preview and static cards, including complete interaction capsules,
  touch-safe hover handling, activity and availability states, opening locks
  and a continuous LQI colour scale.
- Small fixes and improvements.

## v1.65.0-beta.8 — 2026-08-20

- Device markers are now 10% more compact without moving their saved centres or
  shrinking the 44×44 px interaction floor, and wide Text markers keep uniform
  capsule insets. A real toggle/run dispatch gives a smooth 5% press response
  for 200 ms (with a reduced-motion alternative). Touch and pen no longer leave
  room, marker, Device preview or shared-control hover stuck; a real mouse
  restores hover on hybrid hardware without reloading
  ([#212](https://github.com/Matysh/houseplan-card/issues/212)).

## v1.65.0-beta.7 — 2026-08-20

- A card instance can now be pinned to one space with `floor`: use a stable
  space ID (recommended) or a zero-based numeric YAML index. A pinned card
  ignores shared last-space navigation, URL floor links, other floor tabs and
  kiosk swipe/cycling; an invalid value now shows a visible configuration
  error instead of silently opening another space. `default_floor` keeps its
  existing initial/fallback behaviour for unpinned cards
  ([#210](https://github.com/Matysh/houseplan-card/issues/210)).
- Device markers now match the source artwork from the designer package instead
  of the oversized rounded-square projection shipped in `v1.65.0-beta.6`.
  Icon cores are circular, MDI glyphs and adjacent value pills use the package
  proportions, and light/dark hover, active, lock, unlock, alert, selected,
  focus, virtual and unavailable layers retain the correct shell, stroke and
  shadow. The same renderer remains shared by the plan, kiosk, editor preview
  and static space card ([#211](https://github.com/Matysh/houseplan-card/issues/211)).

## v1.65.0-beta.6 — 2026-08-19

- Device markers now use the designer-supplied shared shell/core system in
  light and dark themes, with distinct focus, selected, locked, unlocked,
  active, alarm, virtual and unavailable states. Text and adjacent values live
  in one shell and are no longer ellipsized; marker LQI uses red at 0–40,
  amber at 41–179 and green at 180+. Activity motion follows the new package
  timings and colors, while saved custom pulse settings remain authoritative.
  The live vacuum puck uses the same theme-aware core, stroke and shadow.
  Interactive markers also have a 44×44 px target and reuse their existing
  click/confirmation path from Enter or Space
  ([#179](https://github.com/Matysh/houseplan-card/issues/179)).
- The new-space dialog now shows the defaults it will actually save: image
  spaces start with borders and names off, while switching to a hand-drawn
  plan visibly turns both on. After either switch is edited, changing the plan
  source preserves the complete user-selected pair; the Floors/Areas wizard
  follows the same rule ([#204](https://github.com/Matysh/houseplan-card/issues/204)).
- A robot that docks, pauses or briefly enters another available non-moving
  state now resumes the same server trail when it moves again on the same map
  within 30 minutes. Earlier points therefore survive mop washing and similar
  station visits; a map change or a longer stop still starts a new run
  ([#205](https://github.com/Matysh/houseplan-card/issues/205)).
- **Optimize plans** now removes an isolated wall-thickness fragment shorter
  than half a grid step when it sits strictly between two collinear fragments
  of the same thickness and has no room/opening node at either end. End
  fragments, real topology boundaries and ambiguous thickness changes remain
  lossless; Preview, Apply and server Undo keep their existing flow
  ([#198](https://github.com/Matysh/houseplan-card/issues/198)).

## v1.65.0-beta.5 — 2026-08-19

- Turning off **Show names** now removes room names completely in View, kiosk,
  the static card and hidden isometric mode, while Plan still exposes the
  existing draggable card for positioning. Re-enabling names restores its
  saved layout. **Breaking styling-hook change:** the fallback SVG
  `text.rlabel` / `.rlabel` public hook has been removed; enabled room names
  use `[data-hp="room-label"].roomlabel`
  ([#203](https://github.com/Matysh/houseplan-card/issues/203)).
- Closing a virtual room boundary now inherits the real thickness of an
  adjacent wall even when another room splits that saved wall into smaller
  atomic stretches. A 20/22 cm wall therefore no longer receives an accidental
  15 cm step, while partial thickness spans remain isolated
  ([#201](https://github.com/Matysh/houseplan-card/issues/201)).
- Room labels in the Plan editor now keep the same name, Home Assistant Area
  icon and state-row geometry as View, so switching modes no longer shifts a
  carefully positioned label. The icon still opens the Area only in View; in
  Plan it remains part of the label's drag surface
  ([#200](https://github.com/Matysh/houseplan-card/issues/200)).
- New and directly edited openings in independent walls now keep a physical
  jamb at each wall end equal to half that wall's thickness. Placement, drag,
  rebind and length edits share the same limit and explain a rejected edit,
  while existing near-end openings and full backups remain unchanged
  ([#186](https://github.com/Matysh/houseplan-card/issues/186)).
- The close icon in an active editor tab now has a forgiving 24 × 24 px click
  target while keeping the same compact glyph and header layout. Near-misses no
  longer fall through to the active tab's intentional no-op
  ([#195](https://github.com/Matysh/houseplan-card/issues/195)).

## v1.65.0-beta.4 — 2026-08-19

- Room hover tooltips now show average humidity next to temperature. The value
  follows the room's configured humidity source or its Home Assistant area
  average, and is omitted when no valid reading is available
  ([#196](https://github.com/Matysh/houseplan-card/issues/196)).
- A numerically degenerate virtual-wall junction can no longer erase every
  thick wall after **Optimize plans**. Computed junction patches are stabilised
  at sub-geometry precision and isolated individually, while the canonical
  masonry, floor, paper and light barriers remain available in Plan, View,
  kiosk, the static card and the hidden isometric experiment
  ([#197](https://github.com/Matysh/houseplan-card/issues/197)).
- Every remaining colour control now uses the same House Plan picker, including
  the global light/temperature/LQI/Glow/wall palettes, plan and space
  backgrounds, room colour and device activity ripple. Existing opacity appears
  inside the same surface, while colour-only fields and Default/Inherited
  behaviour keep their previous data model. On narrow screens, activity colour
  and ripple size use separate rows so both labels remain readable
  ([#180](https://github.com/Matysh/houseplan-card/issues/180)).

- Open-passage placement now previews the exact future wall cut before the
  click: a translucent wall-coloured segment shows its real length and depth,
  with two orange boundary marks at its ends. The saved passage remains a
  symbol-free physical opening ([#193](https://github.com/Matysh/houseplan-card/issues/193)).
- The House Plan color picker now draws the full spectrum directly on the Hue
  track, so the target colour family is visible before moving the slider. Mouse,
  touch and keyboard values remain unchanged, and a contrasting ring keeps the
  slider visible over every hue
  ([#192](https://github.com/Matysh/houseplan-card/issues/192)).

## v1.65.0-beta.3 — 2026-08-19

- Editor color controls now open a single House Plan picker with saturation,
  brightness, hue, exact HEX and opacity together. The nested browser color
  dialog is gone, while existing room, space, decor and Glow values keep their
  saved format ([#57](https://github.com/Matysh/houseplan-card/issues/57)).
- **Toggle state** confirmation now shows the current state and the exact
  expected result before acting. Groups show their active/total count and
  unavailable targets separately, while confirmation still re-resolves the
  live state and cancels if the target set changed
  ([#103](https://github.com/Matysh/houseplan-card/issues/103)).
- Doors, windows, gates and open passages can now be placed in finished
  independent Walls segments. They cut the full wall depth, move with their
  host, keep the same Home Assistant state/actions as room-wall openings and
  are removed only through an explicit cascade confirmation. Openings no
  longer break the structural wall axis, so drawing a closed contour still
  offers the room even when one of its walls already contains an opening.
  Space backups preserve the opening-to-wall binding when imported, while the
  editor's visual snap guide keeps its physical gap across the opening
  ([#132](https://github.com/Matysh/houseplan-card/issues/132),
  [#185](https://github.com/Matysh/houseplan-card/issues/185)).
- Door, window and gate contacts and locks now keep working when they are live
  YAML entities without a `unique_id` and therefore have no Entity Registry
  row. The picker, View animation, lock badge and opening info card now follow
  the same exact reference, while disabled, orphaned and missing entities
  remain unavailable ([#117](https://github.com/Matysh/houseplan-card/issues/117)).
- Glow now remains fail-dark if wall boolean geometry cannot be built: a light
  source inside a partition-hosted window or exterior opening stays suppressed,
  while valid interior passages remain transparent
  ([#187](https://github.com/Matysh/houseplan-card/issues/187)).
- The Plan editor's snap guide now leaves a real gap across openings hosted by
  independent Walls segments, so hover and clicks inside a door, window, gate
  or passage no longer snap to wall material that is not there
  ([#189](https://github.com/Matysh/houseplan-card/issues/189)).
- Small fixes and improvements.

## v1.65.0-beta.2 — 2026-08-18

- Composite Home Assistant devices with several light/switch entities now let
  you choose the exact entity operated by **Toggle state**. The dialog previews
  the selected target immediately, preserves missing choices with a warning,
  and can include the selected own entity in an explicitly configured group
  without changing existing plans ([#178](https://github.com/Matysh/houseplan-card/issues/178)).
- A virtual Always-light linked to a real relay now follows that relay instead
  of keeping an independent manual state. Tapping either marker operates the
  real Home Assistant device, while Glow, Light fill, room counts and both
  markers update together; removing the final link restores the preserved
  manual state ([#174](https://github.com/Matysh/houseplan-card/issues/174)).
- The Plan editor now has one **Walls** tool instead of separate Room outline
  and Partition tools. An open chain becomes ordinary walls when the tool,
  editor or floor changes; closing endpoint/T/X geometry offers every newly
  formed room in stable area order, with clean room splits and atomic
  Create/Keep/Cancel decisions. Ctrl/Cmd+click no longer adds an extra point
  while the chain is still too short to close
  ([#173](https://github.com/Matysh/houseplan-card/issues/173)).
- Collinear exterior walls now change thickness exactly at their saved
  breakpoint. After splitting a room, a 10 cm wall therefore keeps its full
  depth up to the divider without leaking onto an adjacent zero-thickness
  facade; Plan, View, static, hidden isometric and light geometry share the
  corrected outline ([#150](https://github.com/Matysh/houseplan-card/issues/150)).
- A zero-thickness Split divider no longer borrows a triangular wedge from an
  adjoining thick wall when the cut is slightly angled. The divider stays
  visually open along its full length while the real wall ends in a local cap,
  with the same geometry in Plan, View, Static, hidden isometric and lighting
  ([#172](https://github.com/Matysh/houseplan-card/issues/172)).
- Home Assistant devices and individual entities manually assigned to a room
  without an HA Area now stay in that exact room instead of returning to their
  registry Area. Existing saved assignments recover automatically, and
  editing a room within the same space keeps the marker position
  ([#170](https://github.com/Matysh/houseplan-card/issues/170)).
- Plan editor now supports **Open passage**, a 90 cm architectural opening
  with no leaf, arc or Home Assistant binding. It cuts masonry and continues
  the room floor in Full and Static views, passes interior light, and remains
  a full-height zero-panel cut in the hidden isometric experiment
  ([#157](https://github.com/Matysh/houseplan-card/issues/157)).

## v1.65.0-beta.1 — 2026-08-17

- Current-space export can now create a **Plan only** JSON template with rooms,
  walls, openings, decor, backdrop, room-label positions and scale, while
  removing devices and structural Home Assistant bindings. Import preview identifies
  the template before adding it as a new space
  ([#167](https://github.com/Matysh/houseplan-card/issues/167)).
- Composite appliances such as washing machines now use an explicit Home
  Assistant Status/Run state/Job state to show the yellow working marker during
  an active cycle. Power-on alone remains neutral, Power-off still fades stale
  activity, and ordinary lone relays keep their existing behaviour
  ([#164](https://github.com/Matysh/houseplan-card/issues/164)).
- Window sunlight now combines the Home Assistant azimuth with the literal
  direction of the compass N arrow, so a rotated real north lights the
  physically correct side of the plan. Users who mirrored the compass to work
  around the previous bug should point it back to the real north
  ([#166](https://github.com/Matysh/houseplan-card/issues/166)).
- Small fixes and improvements.

## v1.64.0-beta.3 — 2026-08-14

- Large plans no longer recompute an unused physical-wall union on every floor
  switch, and the Plan snap target before the first click updates without
  rerendering the complete card, removing the `v1.64.0` release performance
  regressions while preserving the same geometry and snap behaviour
  ([#156](https://github.com/Matysh/houseplan-card/issues/156)).
- Small fixes and improvements.

## v1.64.0 — 2026-08-14

- **Follows the Sun** now gives the plan a four-phase dawn/day/dusk/night
  environment with moving soft light while preserving the plan's live fills,
  Glow, devices, decor, vacuum, hover and window rays
  ([#146](https://github.com/Matysh/houseplan-card/issues/146)).
- Room outline and Partition drawing now exposes exact wall snap nodes and
  centre lines, closes valid contours along an existing room wall, and forms
  seamless thick corner and T-junctions in flat, static and hidden isometric
  geometry ([#137](https://github.com/Matysh/houseplan-card/issues/137),
  [#138](https://github.com/Matysh/houseplan-card/issues/138),
  [#141](https://github.com/Matysh/houseplan-card/issues/141)).
- Read-only View and kiosk cards now paint a complete first frame even when
  Home Assistant refuses live-sync event subscriptions
  ([#131](https://github.com/Matysh/houseplan-card/issues/131)).
- Virtual markers configured as an always-on light source can now be toggled
  without a Home Assistant helper, with persistent shared state across full
  and static cards ([#107](https://github.com/Matysh/houseplan-card/issues/107)).
- Opening and physical-object property dialogs keep their footer actions on one
  desktop line while retaining responsive narrow-screen wrapping
  ([#140](https://github.com/Matysh/houseplan-card/issues/140)).
- Large plans no longer recompute an unused physical-wall union on every floor
  switch, and the Plan snap target before the first click updates without
  rerendering the complete card
  ([#156](https://github.com/Matysh/houseplan-card/issues/156)).
- Small fixes and improvements.

## v1.64.0-beta.2 — 2026-08-14

- **Follows the Sun** now gives the plan a four-phase dawn/day/dusk/night
  environment with a moving soft light and alpha-aware outer outline. It uses
  `sun.sun` when its sample is complete, falls back to local browser time, and
  no longer needs the compass; the plan, Glow, fills, devices, decor, vacuum,
  hover and window rays remain visually unchanged across phases. Full View,
  kiosk and static space cards share the result. New installations and spaces
  enable it explicitly, while a one-time migration and portable import/export
  preserve every existing plan's prior background choice. Existing zoom
  percentage badges remain visible above the plan at magnification
  ([#146](https://github.com/Matysh/houseplan-card/issues/146)).
- Opening and physical-object property dialogs now use the existing 500 px
  desktop shell, keeping Delete, Cancel and Save on one line with localization
  headroom while preserving responsive wrapping on narrow screens
  ([#140](https://github.com/Matysh/houseplan-card/issues/140)).
- A new room outline that starts and ends on one uninterrupted solid interval
  of an existing room wall now closes automatically and opens the normal room
  dialog. Endpoints and wall-bound T-connection points work alike; openings,
  intentional gaps, different edges and a second point without enough sides do
  not trigger the shortcut ([#138](https://github.com/Matysh/houseplan-card/issues/138)).
- Connected Room outline and Partition segments now form one seamless thick
  wall immediately, including the live rubber-band. Right and oblique corners
  use bounded mitre/bevel joins, T-connections have no visible butt face, each
  segment keeps its own thickness, and single-segment thickness hover and free
  ends remain visible and flat consistently in
  Plan, View, static cards, hidden isometric, clean-floor and light geometry
  ([#141](https://github.com/Matysh/houseplan-card/issues/141)).
- Room outline and Partition drawing now shows wall centre lines and exact
  endpoints above existing walls. The enlarged target previews whether the
  next click will join an endpoint or create a wall-bound T-connection, while
  door/window/gate and intentional open-span gaps remain excluded
  ([#137](https://github.com/Matysh/houseplan-card/issues/137)).
- Small fixes and improvements.

## v1.64.0-beta.1 — 2026-08-14

- Read-only View and kiosk cards now paint a complete first frame even when
  Home Assistant refuses live-sync event subscriptions. The selected space,
  room fills, decor, walls, Glow and device values no longer require clicking
  the already active space tab ([#131](https://github.com/Matysh/houseplan-card/issues/131)).
- Virtual markers configured as **Light source → Always** with **Toggle state**
  can now be switched directly without an HA helper. Their shared state
  survives reloads/restarts and stays consistent across Glow, room light
  presentation, full cards and static space cards, including markers that retain
  saved outgoing controls
  ([#107](https://github.com/Matysh/houseplan-card/issues/107)).
- Small fixes and improvements.

## v1.63.0 — 2026-08-13

- Preserved explicit door, window and gate bindings when their standalone
  sensor or lock marker is removed, and fixed the supported empty state after
  deleting the last space
  ([#104](https://github.com/Matysh/houseplan-card/issues/104),
  [#111](https://github.com/Matysh/houseplan-card/issues/111)).
- Splitting a room from an existing corner no longer deforms the exterior
  facade, including with thick dividers. Flat, static and hidden isometric
  rendering use the same preserved wall geometry
  ([#123](https://github.com/Matysh/houseplan-card/issues/123)).
- Small fixes and improvements.

## v1.63.0-beta.2 — 2026-08-13

- Splitting a room from an existing corner no longer deforms the exterior wall
  or pulls a thick internal divider through the facade. Plan, View, kiosk,
  static cards, hidden isometric rendering and light obstacles now use the same
  preserved exterior geometry, including already saved plans
  ([#123](https://github.com/Matysh/houseplan-card/issues/123)).
- Small fixes and improvements.

## v1.63.0-beta.1 — 2026-08-13

- Deleting a standalone sensor or lock marker no longer breaks its explicit
  door, window or gate binding: the entity stays available in opening settings
  and continues to drive its state without restoring the marker on the plan
  ([#104](https://github.com/Matysh/houseplan-card/issues/104)).
- Fixed a crash after deleting the last space: the supported empty state now
  stays usable so a new space can be added ([#111](https://github.com/Matysh/houseplan-card/issues/111)).
- Small fixes and improvements.

## v1.62.0 — 2026-08-13

- Added portable full-plan and single-space backups with server-validated
  preview, safe import and one-step undo, plus reusable contextual help for
  complex settings ([#50](https://github.com/Matysh/houseplan-card/issues/50),
  [#68](https://github.com/Matysh/houseplan-card/issues/68)).
- Added passive light markers, explicit leading-entity selection and
  user-controlled value badges, while unifying device actions and activity
  presentation across the plan, preview and static cards
  ([#84](https://github.com/Matysh/houseplan-card/issues/84),
  [#88](https://github.com/Matysh/houseplan-card/issues/88),
  [#90](https://github.com/Matysh/houseplan-card/issues/90),
  [#94](https://github.com/Matysh/houseplan-card/issues/94),
  [#98](https://github.com/Matysh/houseplan-card/issues/98)).
- Reworked opening placement with a Window / Door / Gate submenu and a
  full-symbol preview on thick walls. Fixed room Split wall thickness, opening
  tunnel seams and Glow sources embedded in walls or exterior openings
  ([#75](https://github.com/Matysh/houseplan-card/issues/75),
  [#76](https://github.com/Matysh/houseplan-card/issues/76),
  [#81](https://github.com/Matysh/houseplan-card/issues/81),
  [#91](https://github.com/Matysh/houseplan-card/issues/91),
  [#92](https://github.com/Matysh/houseplan-card/issues/92)).
- Added coherent transitions between View and editors, restored reliable
  window sun rays, and hardened editor lifecycle, composite-device selection,
  previews and regression coverage
  ([#93](https://github.com/Matysh/houseplan-card/issues/93),
  [#95](https://github.com/Matysh/houseplan-card/issues/95),
  [#101](https://github.com/Matysh/houseplan-card/issues/101),
  [#102](https://github.com/Matysh/houseplan-card/issues/102)).
- Small fixes and improvements.

## v1.62.0-rc.1 — 2026-08-13

- Republished the reviewed beta.10 candidate under an RC identifier so HACS
  discovers it after beta.9; the application code and user-visible behaviour
  are unchanged.

## v1.62.0-beta.10 — 2026-08-13

- Fixed composite device presentation and actions after the beta review:
  an explicitly selected light entity now remains the tap target, a primary
  cover keeps the cover face, and registry-backed state selection is identical
  in the full plan, preview and static card. Strengthened Split, Glow,
  contextual-help and opening-preview regression coverage.
- A light source placed inside a physical wall, window tunnel or exterior
  door/gate opening intentionally produces no Glow; move its marker onto the
  room floor to restore illumination ([#92](https://github.com/Matysh/houseplan-card/issues/92)).
- Small fixes and improvements
  ([#108](https://github.com/Matysh/houseplan-card/issues/108)).

## v1.62.0-beta.9 — 2026-08-12

- Fixed post-review inconsistencies between device state and tap behaviour:
  exact bindings no longer toggle a sibling entity, a passive relay controls
  its leading entity, and incidental cover or humidity entities no longer
  take over a composite device's presentation.
- Hardened opening placement with shared defaults, a stable geometry cache,
  correct centre snapping and a stricter visual preview gate. Restored the
  public activity and preview-dot CSS hooks, improved help accessibility and
  strengthened internal process checks.
- Small fixes and improvements
  ([#108](https://github.com/Matysh/houseplan-card/issues/108)).

## v1.62.0-beta.8 — 2026-08-12

- Reworked opening placement in the Plan editor. **Opening** now opens a compact
  Window / Door / Gate sub-menu; choosing a type arms its 120 / 90 / 300 cm
  preset and shows the complete future architectural symbol at 50% opacity on
  top of physical walls. Thick-wall targeting, junction selection, click
  without prior hover and repeated placement are now deterministic, while the
  persisted opening model remains unchanged
  ([#75](https://github.com/Matysh/houseplan-card/issues/75),
  [#76](https://github.com/Matysh/houseplan-card/issues/76)).
- Hardened the beta after the full review: editor close/navigation can no
  longer be swallowed by an active transition or context tray; device taps,
  passive light state and value badges now use the same resolved sources on
  every surface; legacy temperature/humidity satellites are preserved; help,
  paired import/export and split-wall geometry gained the missing guards and
  regression coverage. Small fixes and internal improvements
  ([#50](https://github.com/Matysh/houseplan-card/issues/50),
  [#68](https://github.com/Matysh/houseplan-card/issues/68),
  [#84](https://github.com/Matysh/houseplan-card/issues/84),
  [#90](https://github.com/Matysh/houseplan-card/issues/90),
  [#91](https://github.com/Matysh/houseplan-card/issues/91),
  [#92](https://github.com/Matysh/houseplan-card/issues/92),
  [#94](https://github.com/Matysh/houseplan-card/issues/94),
  [#95](https://github.com/Matysh/houseplan-card/issues/95),
  [#98](https://github.com/Matysh/houseplan-card/issues/98),
  [#101](https://github.com/Matysh/houseplan-card/issues/101)).

## v1.62.0-beta.7 — 2026-08-12

- Fixed the first opening of device settings: **Display**, **Room** and
  **Leading light entity** now immediately show the value that is actually
  persisted instead of the first option. The form and its preview can no
  longer report different settings.
- Added a shared native-select contract and browser checks that reopen a device
  with non-first persisted choices. Future selectors can no longer silently
  reintroduce the unsafe binding pattern.

## v1.62.0-beta.6 — 2026-08-12

- Fixed the remaining cause of invisible window sun rays in real Home Assistant
  installations. Core/runtime entities such as `sun.sun` may have a live state
  without an Entity Registry row; House Plan now preserves that state while
  continuing to exclude explicitly disabled entities and devices
  ([#102](https://github.com/Matysh/houseplan-card/issues/102)).
- Added a deterministic visual regression crop of an exterior window and its
  ray. The browser now compares the reviewed image with the same frame after
  hiding only the sun layer and fails unless the ray paints a material number
  of pixels, so an empty screenshot cannot be accepted as success.

## v1.62.0-beta.5 — 2026-08-12

- Unified all device activity around one predictable pulse system. Alerts use
  the red alarm pulse, witnessed events use three finite waves, and ongoing
  work, movement or presence uses one continuous pulse. Static rings are gone;
  reduced-motion users get a compact dot for ordinary activity. The full plan,
  device preview and static space card now share the same resolver and renderer
  ([#98](https://github.com/Matysh/houseplan-card/issues/98)).
- Made transitions between View and all three editors coherent. Toolbar height,
  usable plan area, camera, background and editor presentation now move on one
  short timeline; editor-to-editor switches fade their incoming controls, rapid
  choices retarget from the visible frame, and reduced motion remains atomic
  ([#101](https://github.com/Matysh/houseplan-card/issues/101)).
- Fixed the device editor's **Value** selector visually showing its first row
  instead of the source that was actually saved and rendered on the plan.
  Saved source and position are now selected explicitly when the dialog opens,
  including temporarily missing sources ([#100](https://github.com/Matysh/houseplan-card/issues/100)).
- Fixed contextual help temporarily adding a vertical scrollbar to its owning
  dialog. The accessibility-only description no longer participates in the
  dialog's scroll geometry in either native Popover or fallback mode
  ([#99](https://github.com/Matysh/houseplan-card/issues/99)).
- Fixed a transition regression that could leave window sun rays invisible in
  View. The ray layer again owns its lifecycle independently from editor
  transitions, without changing sun position, window geometry or the existing
  threshold fade ([#102](https://github.com/Matysh/houseplan-card/issues/102)).

## v1.62.0-beta.4 — 2026-08-12

- Fixed contextual help showing a dead icon when its explanation was absent.
  Incomplete help content is now omitted entirely, and the plain `?` glyph was
  replaced with the consistent outlined circled-question icon
  ([#68](https://github.com/Matysh/houseplan-card/issues/68)).
- Hardened universal **Toggle state** after the beta code review. Climate,
  water-heater, siren, camera, media-player and legacy-vacuum actions now
  require the exact HA entity capability bits as well as a live service;
  clicks resolve current controls instead of a retained visual frame, and a
  disabled legacy cover keeps its original, explainable target
  ([#94](https://github.com/Matysh/houseplan-card/issues/94)).
- Fixed the device editor showing **Device card** for a lamp whose effective
  default action is **Toggle state**. Untouched actions now follow the current
  preview entity in real time, while explicit choices and lossless legacy
  storage remain unchanged
  ([#97](https://github.com/Matysh/houseplan-card/issues/97)).
- Fixed **Device card** taps doing nothing on compound curtain/cover devices.
  The local House Plan card now opens independently of a momentary HA registry
  revalidation, while HA more-info and service actions retain their safety gate
  ([#96](https://github.com/Matysh/houseplan-card/issues/96)).
- Fixed an editor-close race after a same-route technical remount. A visible
  editor now closes on the first press even while write permission is still
  resolving; the late server response can no longer reopen it
  ([#95](https://github.com/Matysh/houseplan-card/issues/95)).

## v1.62.0-beta.3 — 2026-08-12

- Replaced the separate Toggle and cover actions with one universal **Toggle
  state** action. The device editor now shows the exact target, current/next
  effect and any skipped or unsupported entities; covers and valves retain
  open/close/stop behaviour, secure devices remain no-op, and configured
  no-target actions never fall back to an info card. Existing `cover` records
  remain lossless until deliberately edited
  ([#94](https://github.com/Matysh/houseplan-card/issues/94)).
- Returning to House Plan now restores only the last space and always opens
  View. Editor mode and dialogs no longer survive page reloads or navigation
  through other Home Assistant pages; same-route technical remounts still
  protect unfinished work ([#93](https://github.com/Matysh/houseplan-card/issues/93)).
- Fixed Glow starting from inside a thick wall or an exterior opening and
  lighting one half of an exterior door or gate tunnel. Sources embedded in
  the final opaque masonry geometry now produce no Glow at all, while real
  interior passages remain transparent
  ([#92](https://github.com/Matysh/houseplan-card/issues/92)).

## v1.62.0-beta.2 — 2026-08-11

- Added a user-controlled value badge beside each device. Users can select the
  exact reading and place it on the right, bottom, left or top; preview, the
  main plan and the static space card consume one resolver, while untouched
  legacy markers retain their previous automatic behaviour
  ([#90](https://github.com/Matysh/houseplan-card/issues/90)).
- Fixed room Split losing the thickness of adjoining walls. Split now
  materializes exact intervals from the legacy wall profile before changing
  geometry, so the new thickness applies only to the divider
  ([#91](https://github.com/Matysh/houseplan-card/issues/91)).
- Hardened portable backups: full import retains the model version, write
  endpoints and preview tokens have negative coverage, and the test harness
  clears temporary plans and attachments.
- Removed the contextual-help scroll-listener leak and made the plan-wide light
  graph resolve once per frame instead of once for every marker.
- Strengthened golden, smoke and repository gates: the seam scenario now
  crosses a stepped wall, baseline inventory is exact, and temporary-file plus
  browser-quiescence flakes are eliminated.

## v1.62.0-beta.1 — 2026-08-11

- Fixed layout maintenance silently discarding the one-deep Optimize/Import
  undo snapshot. Explicit geometry repair and its undo now preserve all store
  metadata and keep the plan snapshot valid for the resulting layout revision
  ([#87](https://github.com/Matysh/houseplan-card/issues/87)).
- Added passive plan light sources and explicit leading-entity selection. A
  virtual dumb lamp can now own its Glow position, colour, brightness and
  radius while following a smart relay; multiple controllers use OR, and
  `marker:*` links are validated without ever reaching Home Assistant as entity
  IDs. Multi-channel Always sources can select the meaningful `light.*` or
  `switch.*` instead of silently using registry order
  ([#84](https://github.com/Matysh/houseplan-card/issues/84),
  [#88](https://github.com/Matysh/houseplan-card/issues/88)).
- Added portable House Plan backups: editors can export the complete model or
  one space, inspect a server-validated JSON import before any write, safely
  handle duplicate HA bindings and undo a full replacement until the next plan
  edit. Internal plans and attachments remain local references rather than
  being silently copied between Home Assistant instances
  ([#50](https://github.com/Matysh/houseplan-card/issues/50)).
- Fixed recurring one-pixel SVG seams in room-coloured door, window and gate
  tunnels. Equal and stepped wall profiles now render as continuous contours
  without translucent overlaps or gaps at fractional zoom ([#81](https://github.com/Matysh/houseplan-card/issues/81)).
- Added reusable localized help buttons for complex settings. They work with
  mouse, keyboard and touch, stay inside the viewport, and share the dialog's
  Escape and focus lifecycle ([#68](https://github.com/Matysh/houseplan-card/issues/68)).

## v1.61.0 — 2026-08-11

- Expanded robot-vacuum integration coverage with deterministic source
  selection, explicit capability and health diagnostics, gap-preserving trails,
  safer map arbitration and stricter calibration checks.
- Reworked room colour and lighting controls. Glow is an independent additive
  overlay, room fills keep their exact configured colour, and each source can
  use automatic, always-on or disabled behaviour with manual colour, brightness
  and radius where applicable.
- Light propagation now follows the same physical wall bodies drawn on the
  plan, including wall thickness, jambs, partitions and columns. Doorways and
  virtual boundaries transmit light without seams, while walls and corners cast
  stable clipped shadows.
- Returning to a tab, reconnecting Home Assistant or remounting the card keeps
  the last coherent plan frame. Devices, rooms, Glow, sun, openings, vacuums and
  live decorative text update atomically instead of flashing partial state.
- Small fixes and improvements to dialogs, room hover, device markers, editor
  stability, validation and release tooling.

## v1.61.0-beta.8 — 2026-08-11

- Plan recovery now has one bounded two-second barrier: a stalled signature or
  protected-backdrop decode can no longer leave an already complete plan below
  an opaque layer forever. The card retains its last coherent frame, while a
  cold failure exposes an explicit retryable error.
- Added an immutable per-frame data snapshot. Devices, positions, room fills,
  Glow, sun, openings, vacuums and HA variables in decorative text now update
  together instead of mixing old and new state during reconnect.
- Connection readiness is treated as recovery only after a confirmed loss;
  ordinary HA ticks no longer alter the structural frame fingerprint. Forced
  config refreshes, signed-URL caching and late image load events are now
  protected from their respective races.
- Strengthened deterministic continuity, protected-backdrop and screencast
  coverage. The browser scenario now exercises the production visibility
  listener while checking geometry, devices, Glow, sun and decor together.

## v1.61.0-beta.7 — 2026-08-11

- Fixed rare but severe Glow geometry failures: a clipping exception can no
  longer paint outside the house, a grid-snapped source on a wall stays dark,
  and the angular seam no longer cuts a wedge from an otherwise valid pool.
  Light barriers now invalidate for every changed body point, wall endpoint,
  scale or space.
- Delete/Cancel/Save in opening and space dialogs now use the same responsive
  grouped footer as physical-object properties, keeping localized actions
  inside narrow dialogs.
- Returning to a dashboard no longer hides or rebuilds an already complete
  plan. Full and compact cards keep the last coherent frame through tab sleep,
  reconnect, remount and transient resize; identical config/layout echoes are
  adopted without geometry churn, and protected backdrops share a bounded
  loaded cache. A localized recovery layer is reserved for the rare case where
  no complete frame can be retained. ([#73](https://github.com/Matysh/houseplan-card/issues/73))
- Restored the room-hover contract without bringing back the Glow flash: a
  neutral clean-floor wash now darkens the resolved room fill while its late
  outline remains above walls; Glow, sun, openings and devices stay visually
  independent. ([#79](https://github.com/Matysh/houseplan-card/issues/79))
- Working device markers keep their yellow resting plate with the ordinary
  neutral elevation shadow, use the same hover as other interactive markers,
  and no longer add an unrelated yellow outer glow.
  ([#80](https://github.com/Matysh/houseplan-card/issues/80))

## v1.61.0-beta.6 — 2026-08-11

- Fixed shared dialog layout for localized content: multi-line titles now grow
  the Home Assistant header instead of being clipped, and physical-object
  footers keep Delete inside the left inset while Cancel/Save wrap together on
  narrow dialogs. ([#77](https://github.com/Matysh/houseplan-card/issues/77),
  [#78](https://github.com/Matysh/houseplan-card/issues/78))
- Light now works one way, everywhere: a lamp lights the floor it can see.
  Walls block it with their real thickness — the same bodies the plan draws —
  as do columns and free-standing partitions; doorways, gates and virtual
  boundaries simply are not walls, so light crosses them, and a thick wall's
  jambs narrow the beam exactly as they would in the house. Everything
  else follows from that single rule — a doorway carries one continuous light
  instead of an unlit bar and a detached blob, a beam ends where the receiving
  room's own walls end, a column and a wall corner cast crisp shadows (also
  when they belong to a room further away), and shadow edges are lines with a
  hairline penumbra rather than smears. A window and an outside door stay solid
  for light — there is no floor behind a front door to light, so it no longer
  glows halfway. Pools also fade over their whole radius instead of holding a
  flat plateau to 70%, so distant floor is faint because it is distant. As a
  side effect the light layer became a single clipped circle per source. Cold
  geometry calculation on a complex plan became dramatically faster; the warm
  render path remains broadly comparable with beta.5 and is tracked separately.
  ([#71](https://github.com/Matysh/houseplan-card/issues/71))
- Fixed a one-frame Glow brightness flash when hovering any room. Room hover
  now uses a plain SVG wash and double outline without compositor filters.
  ([#72](https://github.com/Matysh/houseplan-card/issues/72))
- Prerelease publishing now accepts an intentionally skipped announcement job,
  so recovery after a partial workflow run no longer rejects a valid release.

## v1.61.0-beta.5 — 2026-08-10

- Device settings now offer Auto / Always / Never light-source roles. Per-source
  Glow can follow Home Assistant, use a custom colour with live brightness, or
  fix both colour and brightness; dim lights remain visibly readable through a
  perceptual intensity curve. ([#65](https://github.com/Matysh/houseplan-card/issues/65),
  [#66](https://github.com/Matysh/houseplan-card/issues/66),
  [#67](https://github.com/Matysh/houseplan-card/issues/67))
- Compatibility note: an explicitly stored `is_light: false` now means Never,
  rather than behaving like Auto. UI-authored historical configs normally used
  `null`, so this primarily affects hand-written YAML.

- Prerelease validation now uses a short candidate-only 60-source Glow
  performance smoke. The expensive same-runner baseline comparison remains
  mandatory for stable releases and runs on `main`, weekly and on demand.
  ([#69](https://github.com/Matysh/houseplan-card/issues/69))

- Telegram release announcements are now sent only for stable releases; betas
  and release candidates publish silently.
  ([#70](https://github.com/Matysh/houseplan-card/issues/70))

## v1.61.0-beta.4 — 2026-08-10

- Performance comparison now keeps newly introduced private members optional
  for older supported baselines while validating every present field's runtime
  type. Rewritten-push baselines prefer the candidate parent and emit a warning
  instead of silently jumping to an older release. ([#15](https://github.com/Matysh/houseplan-card/issues/15),
  [#16](https://github.com/Matysh/houseplan-card/issues/16))

- In Glow spaces, LQI/Light/Temperature modes without usable HA data now fall
  back to the dark room base instead of exposing a bright unfilled paper hole.
  A genuinely resolved data or custom fill still keeps its exact color and
  opacity. ([#61](https://github.com/Matysh/houseplan-card/issues/61))

- In space settings, Custom color is now the ordinary first room-fill mode and
  replaces the separate None choice. Historical spaces with `fill_mode: none`
  open as a zero-opacity custom color, preserving the same floor and Glow
  appearance through Preview and Save. New spaces also start at zero opacity,
  so replacing the choice does not change their previous initial appearance.
  An individual room can still suppress an inherited dynamic fill. ([#64](https://github.com/Matysh/houseplan-card/issues/64))

- Prerelease publication can now be completed with one fail-closed local
  command or a manual GitHub Actions run. Version files, bilingual release
  notes, the exact-SHA Validate result, annotated tag, both release assets and
  HACS discovery are checked before completion. Downloaded JS/ZIP contents are
  bound to the candidate hash and manifest version; per-tag concurrency rejects
  parallel publication. ZIP inspection is portable across Windows and Linux
  without a system `tar`, while standalone JS and hashes come from exact Git
  blobs rather than CRLF-sensitive worktree bytes; stale assets are repaired
  automatically and handled
  interruptions release the local lock. The public release is staged as a draft
  first and partial failures are safe to retry. Existing release workflows remain
  available as a fallback. ([#63](https://github.com/Matysh/houseplan-card/issues/63))

## v1.61.0-beta.3 — 2026-08-10

- Performance tooling now fails before measurement when a candidate/base card
  no longer exposes a private API consumed by the benchmark, documents the
  safe two-revision rename path, and falls back from an unreachable force-push
  comparison SHA to the latest reachable release. The bilingual release-body
  headings now have one explicit canonical template. ([#15](https://github.com/Matysh/houseplan-card/issues/15),
  [#16](https://github.com/Matysh/houseplan-card/issues/16),
  [#17](https://github.com/Matysh/houseplan-card/issues/17))
- Rooms and spaces can now use a persistent custom fill color and opacity,
  independently of border/name color and Home Assistant state. Room overrides
  inherit safely from the space and can be reset. ([#56](https://github.com/Matysh/houseplan-card/issues/56))
- Glow no longer darkens or tints LQI, light, temperature, or custom room
  fills: those colors stay exact while live radial light pools remain visible.
  ([#61](https://github.com/Matysh/houseplan-card/issues/61))
- The global Glow radius now sits with the other Glow settings. Small code
  review cleanups also remove an unreachable legacy branch and empty static
  SVG layers. ([#60](https://github.com/Matysh/houseplan-card/issues/60))

## v1.61.0-beta.2 — 2026-08-10

- Light-source Glow is now an independent overlay that can be combined with
  temperature, Zigbee signal, light-state or no room fill. Existing plans that
  used the legacy Glow fill keep the same effective appearance and migrate
  losslessly on a normal save or Optimize Plans.
- Overlapping light pools now blend additively, producing brighter mixed-colour
  intersections. The card verifies real SVG support at runtime and falls back
  safely to the previous normal composition on unsupported engines.
- Closing a device card opened by mouse long-press no longer leaves the plan
  attached to the cursor or reopens the dialog from a stale gesture.

## v1.61.0-beta.1 — 2026-08-09

- Stored plan colours now use one strict `#RRGGBB` contract at both API and
  render boundaries. Malformed legacy/imported values safely fall back instead
  of being able to add CSS declarations; Home Assistant RGB light colours stay
  supported through a separately generated numeric form.
- Vacuum integration coverage is now explicit and diagnosable. One sticky,
  order-independent source resolver supports same-device discovery and a lazy
  picker for registry-less map cameras, distinguishes missing, disabled,
  unavailable and limited-permission states, and never leaks stale disabled
  telemetry onto the plan.
- Xiaomi Cloud Map Extractor multi-subpath trails retain real gaps; path
  arbitration, point budgets and map IDs are deterministic across frontend and
  backend. Room calibration uses area centroids on both sides, keeps bbox-only
  integration dialects through a final bbox-centre fallback, and a physical
  error above 40 cm now requires Apply or manual fitting before config changes.
- Server trail health reports one deduplicated warning per missing/disabled
  source incident and records recovery. Documentation now states the verified
  Dreame/XCME/Valetudo capability matrix; Roomba remains Stage 2.

## v1.60.3 — 2026-08-09

- Editor toolbars now keep their working area stable: selection actions,
  transient tool settings and the furniture palette open in one accessible
  context tray over the stage, while Close remains pinned. Adaptive wide,
  medium and narrow layouts are covered by deterministic golden scenarios.
- Returning to a browser tab no longer causes the plan to flash or briefly
  reset its zoom/day state. Two-finger gestures cannot activate an underlying
  marker, and vacuum-map fitting isolates its own gesture surface.
- Thick-wall openings use one wall association for their symbol, cut and
  room-coloured tunnel. Detached/T-junction walls no longer steal a side,
  overlapping openings do not compound opacity, and adjacent atomic tunnel
  strips no longer expose thin SVG seams.
- Furniture previews stay inside their palette buttons, the editor Close icon
  is centred, and dismissing an unarmed palette no longer leaves click
  suppression behind.
- Maintenance improvements include deterministic golden-image coverage,
  same-runner performance gates and migration of the active backlog to GitHub
  Issues + Project v2.
- Small fixes and improvements.

## v1.60.3-beta.2 — 2026-08-09

- Editor toolbars now keep a stable height while selecting objects or changing
  active-tool context. Properties, Delete, drawing parameters, operation hints
  and the furniture palette use one translucent tray over the stage, so the
  plan no longer shrinks/refits and Close stays pinned. The same accessible
  surface is prepared for future explicitly designed tool groups without
  grouping any current buttons automatically.
- Two-finger gestures no longer activate an interactive plan item when a pinch
  starts over it, and robot-map calibration no longer zooms the plan underneath
  its overlay. Furniture palettes and future tool groups now dismiss reliably
  outside the card without swallowing an unrelated following click.
- Small fixes and improvements: reduced-motion navigation is respected again,
  stale contextual actions are rejected immediately after local edits, and the
  editor/performance regression checks now exercise their real UI and state.

## v1.60.3-beta.1 — 2026-08-08

- Returning to a briefly backgrounded browser tab no longer forces a one-frame
  day/night/hover reset that could make the whole plan flash. Long suspended
  tabs keep the protected settle and immediate sun catch-up.
- Thick-wall openings now use one cached wall association for their symbol,
  wall cut and room-coloured tunnel. Nearby detached walls and perpendicular
  T-junction arms can no longer steal a tunnel side, while overlapping openings
  no longer darken the room fill twice. A legacy opening whose saved angle or
  offset no longer actually aligns with a wall is no longer allowed to cut or
  shift that wall; re-snap the opening in the Plan editor to restore it.
- Expanded always-static device coverage now verifies RGB suppression,
  size/rotation, lifecycle priority, mode round trips, plan/preview/static-card
  parity and live-vacuum overlay removal.
- Maintenance groundwork adds an offline compatibility-field registry/config
  audit, a schema-valid large-house performance baseline with stale-bundle and
  precise-memory guards, deterministic golden-image capture/review
  infrastructure and the first render-only extraction from the root card.
  These changes do not alter saved data or the plan's SVG/interaction contract.

## v1.60.2 — 2026-08-08

- Door, window and gate tunnels in thick walls now continue the effective room
  fill instead of exposing a white paper strip. An exterior opening uses its
  room colour through the full wall depth; a shared opening splits cleanly on
  the wall centreline when its rooms use different fills. Glow, window sun
  rays and opening symbols keep their existing behaviour.
- Device display now has an **Always static icon** option. It keeps the normal
  dark icon unchanged by work, open, alarm, unavailable, RGB, values or sensor
  badges, and hides live vacuum puck/trail overlays. Hover, actions, controls
  and the device's separate contribution to room light remain unchanged. The
  former **Icon** option is now named **Icon + dynamic plate**.
- A controller no longer becomes a physical Glow origin merely because it has
  managed light targets. `controls` still drives group toggling, room light
  state and statistics, while the actual lamp marker owns the light pool. A
  marker's own legacy `switch.*` self-control is no longer inferred as a light;
  relay-driven fixtures require the explicit “This device is a light source” flag.

## v1.60.2-beta.3 — 2026-08-08

- Saved devices disabled in Home Assistant are now forced off the plan and all
  plan calculations until re-enabled, while the Device editor keeps a labelled
  service ghost. Registry refresh now also recovers from unavailable update
  subscriptions, and preview/static-card status hooks and explanations stay in
  sync. Small accessibility, routing and preview-parity fixes are included.
- Openings now include Gate. It keeps the same contact, lock, wall cut and Glow
  behaviour as a door, but defaults to 300 cm and uses two half-width leaves
  opening only 10° outwards, without a plan-obscuring full swing arc.
- Sunlight through windows no longer depends on a weather entity: clouds,
  rain and snow cannot dim or hide geometrically valid rays. The obsolete
  weather selector is removed; legacy stored values are safely ignored.
- Device settings now include a live display preview with the actual current
  state, effective source entities, the providing Home Assistant integration,
  an explanation of the resulting marker, and a safe local activity demo.
  The full plan, preview and read-only space card now share one presentation
  resolver and one marker-face renderer.
- Existing `Value instead of icon` markers can now show localized text states,
  not only numeric measurements. Long valid values are ellipsized without
  changing the marker hit area, while their full text remains accessible.
- When several equally valid visual sources exist, `Value instead of icon` no
  longer picks the first registry entity arbitrarily: it falls back to the
  device icon and the preview explains the ambiguity.
- Decorative lines can now be switched between Solid and Dashed in the
  properties dialog opened by double-clicking a finished line. Existing and
  newly drawn lines stay solid by default, and dashed gaps retain a comfortable
  selection target in the Background editor.
- The Plan editor now has one contextual Boundary tool instead of separate
  Virtual wall and Physical wall buttons. Two points on a solid shared wall
  open a virtual stretch; one click on a dashed stretch restores its complete
  physical body with the inherited thickness previewed before the click.
  Screen-space hit zones stay usable at every zoom, ambiguous junctions and
  independent masonry block unsafe edits, and an unfinished first point is
  cancelled by Esc, Undo/Redo, navigation, reconnect or multi-touch.
- The shared `hp-dialog` now wraps long translated titles and device names
  instead of clipping them horizontally. Numeric angle fields across editors
  display at most three decimal places without rounding stored geometry.

## v1.60.2-beta.2 — 2026-08-08

- Composite switch-only devices now use one representative lifecycle entity
  instead of treating every uncategorised feature toggle as whole-device
  activity. A dedicated Power switch is selected from generic Home Assistant
  metadata: powered-on appliances stay neutral, while off/unavailable ones use
  the existing faded presentation. Standalone relays retain their normal
  yellow working state.
- Device information uses the wide responsive dialog shell and a wrapping
  footer which keeps Edit, Open in HA and Close aligned on narrow screens.
- New Room has one save path: choosing “No area” in the area list and entering
  a name enables the regular Save action and stores `area: null`; the duplicate
  “No area” footer button has been removed.
- Erase in the Background editor gives thin lines and outlined shapes an
  invisible 16 px screen-space target without changing their appearance. The
  target remains usable at every zoom level.

## v1.60.2-beta.1 — 2026-08-07

- The final review follow-up makes geometry cache invalidation root-safe and
  LRU-bounded, keeps pan/pinch available over saved outline hit targets,
  rejects partially numeric editor values, preserves absent column angles in
  Optimize Plans and gives rotation handles a full 24 px touch target. Boolean
  geometry now has a lossless sequential fallback, and draft joining plus
  editor-to-editor height animation are covered by realistic browser smokes.

- The Plan editor now supports persistent unfinished room outlines,
  room-independent partitions and square/circular columns. They stay on the
  grid, participate in clean floor area, Glow and window-ray occlusion, and
  share the geometry Undo/Redo stack. Select provides drag, properties and a
  rotation handle for square columns; saved outlines can be resumed or joined
  endpoint-to-endpoint. Client and backend limits are aligned and invalid
  thicknesses are rejected visibly instead of being silently clamped.
- Audit hardening adds cached clean-floor/light geometry, complete blocking for
  a light embedded in masonry, leak-free point shadows behind long partitions,
  strict column validation, reconnect gesture cancellation and browser smoke
  coverage for the new physical objects.
- While drawing a room outline, Shift now locks the new segment to the nearest
  45° direction. The preview and committed vertex match, and the endpoint
  remains strictly grid-bound.
- The Plan editor toolbar now uses the compact labels Merge, Virtual wall,
  Physical wall and Thickness. Undo and Redo are icon-only while retaining
  localized tooltips and accessible names.
- The Background editor now de-emphasizes physical, thick and dashed virtual
  walls to the same 35% opacity as every other non-decor plan layer.
- Switching between editors on the same space now visibly fades in the new
  toolbar and interpolates its measured height. Different wrapping and tool
  composition no longer make the plan jump; rapid switches continue smoothly
  from the current intermediate height.
- Audit hardening makes editor history unambiguous on QWERTZ/AZERTY and
  non-Latin layouts, gives SVG text an atomic Gecko/WebKit hit-test fallback,
  and fully resets or disables hidden navigation/editor chrome after lifecycle
  changes. Exact header sizing no longer leaves a stale viewport.
- Opening and saving a marker no longer drops ordered, duplicate or temporarily
  unknown external controls. Climate recognizes preheating/defrosting and
  ignores vendor pseudo-actions before using its documented mode fallback;
  Optimize Plans repairs zero, null and negative grid scales to the 5 cm default.

## v1.60.1-beta.1 — 2026-08-07

- Climate markers whose integrations omit `hvac_action` now fall back to the
  current non-off HA mode advertised in `hvac_modes`, so enabled air
  conditioners regain their yellow working plate. A present action remains
  authoritative, therefore `hvac_action: idle` stays neutral.
- Room settings now opens at the medium dialog width. Long radio labels and
  source names wrap or ellipsize within the content area, eliminating the
  horizontal scrollbar while retaining responsive mobile sizing.
- Erase now treats a text label as one atomic decor object across its full
  bounding box. Clicking between glyphs or on its selection glow can no longer
  remove only the apparent outline; an empty-canvas miss is a true no-op.
- Space tabs, View/editor changes and switches between editors now use one
  short, subtle transition. Editor controls expand and collapse smoothly, and
  reduced-motion preferences still disable all navigation motion.
- While drawing a room outline, Ctrl/Cmd+click now closes the last point back
  to the first without adding another vertex. Closure requires at least two
  existing edges and refuses degenerate or self-intersecting contours.
- Editor Undo/Redo shortcuts now use layout-independent keyboard codes, so
  Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y work with non-Latin layouts too.
  Focused text and number fields retain their native browser history.
- Closed the v1.60.0 follow-up audit: reconnecting during resume settle can no
  longer strand the plan veil; legacy self-controlled switches retain their
  light-source intent and migrate to `is_light`; colour/opacity pickers use the
  browser top layer and flip/clamp inside small dialogs; Optimize repairs
  out-of-range `cell_cm` while preserving unknown/duplicate control targets;
  entity-bound legacy relays discard only their exact self-control and keep
  explicitly added sibling light targets; wall SVG fallbacks now use valid
  literal colours.

## v1.60.0 — 2026-08-07

- **Audit hardening.** Deleting one virtual marker no longer removes its
  neighbours; real `v_*` ids remain positionable; deletion tombstones are
  hidden for old clients and binding-scoped for entity members of live HA
  devices. Runtime-filtered controls are no longer destructively saved. Trail
  deletion is transactional. Optimisation clamps migrated physical styles,
  validates `cell_cm`, preserves invalid legacy transforms for manual repair
  and reports model-version bookkeeping honestly. Flat shapes are rejected,
  furniture selectors initialise reliably, rotated resize keeps its fixed
  corner, mode switches cancel live transforms, and the demo bundle is rebuilt
  from the same source as production. English device names containing
  `thermometer` now resolve as temperature sensors instead of matching the
  broader meter rule.
- Auto icons now update immediately after rebinding and can be explicitly
  pinned; imperial stroke-field bounds use inches; decor magnet geometry is
  memoised; Undo and Redo share the same live-gesture boundary.
- A marker can no longer list its own bound entity (or an entity of its bound
  device) as an external light control. Legacy self-controls are ignored immediately;
  marker Save removes them, and plan optimisation also cleans a directly bound
  entity self-reference. The explicit `is_light` switch
  remains the only way to classify that bound relay as a light source. Active
  fans/hoods still use the yellow working-state plate without entering Glow,
  Light fill or room light statistics.

- **The Background editor now has one coherent transform and style system.**
  Every decor kind can be selected, moved, resized proportionally (Shift for
  independent axes), rotated and edited numerically; lines expose endpoint
  handles. Stroke/text and fill have independent colour/opacity; stroke width
  and text size are canonical physical cm/in values. Rectangle drafts show area and ovals show radii. Drawing
  magnetises only to decor and room geometry. Decor and the plan image keep
  both dimensions on the grid even during proportional resize and use
  the named 50-step Undo/Redo stack. The image has an exclusive tool, fades to
  0.5 elsewhere in this editor, supports independent axes/rotation and remains
  fully opaque outside it. Legacy styles/transforms remain visually stable and
  migrate only via explicit plan optimisation.

- **Devices can now be deleted from the plan, not merely hidden.** Delete sits
  beside Hide/Show and requires confirmation. A deleted HA binding is excluded
  from rendering, Show-hidden ghosts, LQI, climate, room sources, light
  resolution/Glow/statistics, controls, openings and live text, while remaining
  available in Add. Re-adding replaces its minimal discovery tombstone and
  starts with a fresh position. Virtual markers are removed outright; layout,
  attachments, activity runtime and vacuum trails are cleaned, and stale-tab
  drag updates cannot resurrect the old position.

- **Device-dialog footer spans the dialog again.** The shared `hp-dialog`
  footer is now a full-width slot item instead of exposing its action row as a
  shrink-to-fit flex child. The divider no longer starts halfway across the
  modal, Hide stays at bottom-left, and Cancel/Save stay at bottom-right.

- **Auto device icons keep their label in the editor.** When a marker has no
  explicit icon override, the HA icon picker now receives the effective
  auto-derived icon as its display value, so the field shows both the glyph
  and `mdi:*` name instead of a nameless glyph. The stored override remains
  empty until the user actually selects an icon.

- **Media-player power is no longer mistaken for work.** `media_player`
  markers now stay neutral for `on`, `idle`, `playing`, `paused` and other
  transport states; an explicit `off` uses the same faded presentation as
  `unknown` / `unavailable`.
  This is a domain-level rule for TVs, receivers, speakers and soundbars, not
  a model exception. Mixed media entities fade only when none of them is
  currently available and powered.

- **Returning to a long-suspended View is stable.** In normal View (not kiosk),
  transient zero/partial ResizeObserver boxes no longer overwrite the saved
  viewport. After a genuinely long background sleep the plan is revealed only
  after the stage size is measurable and quiet, then zoom and centre are
  applied in one frame. Critical wall fill/stroke attributes also live directly
  on the SVG paths, so a warm Lovelace re-mount cannot show the browser's black
  default paint while component styles are being restored. Editors, kiosk and
  quick tab switches keep their existing immediate behaviour.

- **Device-info actions stay inside narrow dialogs.** The Edit, Open in HA and
  Close actions now wrap as complete buttons when the small HA dialog cannot
  fit one row; reduced mobile padding preserves useful width. The leading Edit
  action can no longer be pushed beyond the left edge of the modal.

## v1.59.2 — 2026-08-07

- **A11Y-02: one accessible dialog shell.** Every House Plan modal now uses
  `hp-dialog`: Home Assistant supplies the modal surface and focus trap through
  `ha-dialog`, while the standalone demo uses a native `<dialog>` fallback.
  Dialogs have an announced title, deterministic initial focus, Escape
  handling, contained Tab navigation and focus restoration to the control that
  opened the modal, including nested and dialog-to-dialog flows.

## v1.59.1 — 2026-08-06

This maintenance release makes device status and every light-related view use
shared semantic resolvers, softens Glow, and fixes the last compacted-wall
T-junction artifact.

- **Systemic device-state resolver instead of a “first entity”.** HA devices
  have no single state, so House Plan now excludes `config`/`diagnostic`
  entities first, resolves the device's functional role, then semantic binary
  signals, and uses generic switches only as a fallback. Passive readings are
  aggregated, so one unavailable entity no longer makes the whole marker
  unavailable. The same rule fixes X50/Customized Cleaning, presence/Anti
  interference, TRV service switches and equivalent integration mistakes. A
  real cover now also outranks its reverse-direction option, while a mixed
  lamp+cover remains a lamp unless the cover action is explicitly selected.
- **UX-12: one resolved light-source set.** Glow, Light fill, room light stats,
  marker indication and group controls now consume `resolvedLightSources(room)`.
  Its precedence is `controls` -> an explicit `is_light` source -> automatic
  `light.*`; hidden markers are excluded, entity ids are de-duplicated, and an
  explicit `room_id` outranks an HA area. Relays and controlled groups therefore
  mean the same thing in every light presentation.
- **Softer source glow.** The complete glow layer now renders at `0.7`
  opacity; room darkness and the yellow working-state plate are unchanged.
- **Clean real/virtual T-junctions after wall compaction.** A maximal real wall
  may cross several shorter collinear room sides. Exact endpoint containment
  now restores its thickness on every covered side even when the compacted
  wall's midpoint lies outside that room. Room hover therefore stays on the
  inner face and the adjoining real wall no longer exposes a false end cap at
  a virtual continuation.

## v1.59.0 — 2026-08-06

Stable 1.59 turns House Plan into a substantially more complete floor-plan
editor while keeping the card's live Home Assistant view coherent. It includes
every beta/RC change below and closes the line with clean-floor hover geometry
and robust wall unions.

- **Real walls, virtual boundaries and openings form one geometry system.** A
  room can mix wall thicknesses, a wall can contain real and virtual stretches,
  adjacent equal fragments compact again, and Resize preserves exact interval
  endpoints. Partial openings, virtual T-junctions, thick-wall door tunnels and
  sunlight from the inner corners of windows are handled consistently.
- **Plan edits are explicit and reversible.** Room outline, Split, Close
  boundary, Merge rooms, Delete room, Resize, wall thickness and opening edits
  have one result each and share a named 50-command Undo/Redo stack. Delete
  removes only the selected object.
- **One mandatory grid invariant.** Rooms, openings, markers, decor, furniture
  and backdrops always land on the grid or stay quantised along their wall.
  Optimize plans previews and applies all current lossless migrations, repairs
  legacy/off-grid data and compacts wall fragments with a safe one-step undo.
- **Editors gained production workflows.** Background objects open their
  properties on double click; furniture has real dimensions and wall snapping;
  live labels accept arbitrary text mixed with manually typed or picker-inserted
  Home Assistant tokens; layer and object visibility controls are explicit.
- **Device feedback uses one semantic language.** Yellow means actual work,
  orange means open/unlocked, alarms remain dominant, unavailable devices are
  muted, motion is a short event and presence lasts while detected. The marker
  plate, pulse/activity effect and source-light room fill now agree, including
  covers, climate, fans, relays, media players and other working devices.
- **Rooms explain themselves in View.** Glow and toasts are pointer-transparent;
  room hover and tooltips work through light pools, the tooltip reports clean
  floor area, and device dialogs expose an explicit Hide/Show action. The hover
  accent now follows the same inner wall faces used for area; nested-room walls
  use the face exposed to the parent floor, while doors, windows and virtual
  spans remain gaps.
- **Final wall-body correction.** Wall bodies are formed as the union of each
  room's own outset-minus-inset ring. A parent clean-floor contour can no longer
  erase half of a nested 15 cm wall or leave a white sliver at a complex
  multi-wall crossing.
- **Documentation was rebuilt from the product.** The complete Russian user
  guide, setting/device behaviour tables and improvement plan describe the
  shipped code; obsolete audits and one-off debug material live under
  `legacy/`.

## v1.59.0-rc.2 — 2026-08-06

The second release candidate makes plan editing predictable and reversible,
enforces one grid invariant, and completes the documentation refresh.

- **One tool — one result.** Closing a virtual boundary, merging rooms and
  deleting a room are now three separate Plan actions. Delete removes only the
  room that was explicitly clicked; the opening tool no longer closes an
  existing dashed stretch. The drawing action is renamed Room outline to state
  that it creates a closed room rather than a free wall.
- **One named geometry history.** Create, Split, Merge, Resize, room deletion,
  wall thickness, virtual-boundary edits and door/window add/edit/move/delete
  all share a 50-command Undo/Redo stack. Toolbar buttons and Ctrl+Z,
  Ctrl+Shift+Z/Ctrl+Y expose the same named steps; a new branch clears Redo.
  Echoes of the card's own server writes keep the history, while a genuinely
  newer external revision safely resets it.
- **The grid is mandatory.** Shift can no longer place rooms, markers, labels,
  decor, furniture, backdrops or openings between grid positions. Free points
  land on nodes; wall-bound objects stay projected and quantised along their
  wall. Shift remains only for explicitly angular controls. Optimize plans
  repairs old/imported off-grid data.
- **Clearer interaction feedback.** Glow is pointer-transparent, so room hover
  and tooltips work through a light pool. The View hover overlay follows the
  complete physical perimeter, including shared thick walls. Existing device
  dialogs now expose an explicit bottom-left Hide/Show action. The static
  space-card editor no longer offers the unused `aspect_ratio` setting. Toasts
  are pointer-transparent and cannot block a tool handle underneath them.
- **Documentation and repository hygiene.** A new Russian user guide and a
  code-grounded product audit/roadmap document current behaviour, setting and
  device matrices. Obsolete audits, rejected design notes and one-off debug
  scripts moved under `legacy/`; active docs and automated scenarios now match
  the grid, Undo and split-action contracts.

## v1.59.0-rc.1 — 2026-08-06

First release candidate of the 1.59 line: safe whole-plan optimization,
clearer object editing and room feedback, plus the beta.10 audit follow-ups.

- **Whole-plan optimizer with safe undo.** The former Align-to-grid action is
  now Optimize plans. One preview runs every current lossless model migration,
  aligns grid- and wall-bound geometry, materialises legacy open boundaries,
  merges touching virtual pieces and compacts equal-thickness real-wall
  fragments. Config and layout are committed through a durable two-store
  intent; one undo remains available until the next plan edit. Backdrop
  calibration, saved views, unattached layout entries and user files are left
  alone. Interrupted optimization/undo completes on the next integration setup.
- **Background-object properties on double click.** In the Background editor's
  Select mode, double-clicking any object now opens its properties: labels keep
  their text form, while lines, rectangles, ellipses and furniture get a compact
  colour / line-width dialog (plus fill for closed shapes). The new dialog is
  included in warm-remount draft recovery.
- **Rooms identify themselves in View.** Hover now highlights the room under the
  pointer, including rooms with no configured fill or HA area. The room tooltip
  also shows its formatted clean-floor area; thick walls use the same inner
  contour as room labels and resize measurements.
- **Yellow working state remains universal in source-light fill.** A device that
  is semantically on/working keeps its yellow marker plate when the space uses
  the per-source glow fill. The light pool supplements the marker state instead
  of replacing it.
- **beta.10 audit fixes.** The first real device transition after load is no
  longer consumed while rebuilding the registry, and changing a marker's
  effective source synchronously clears an old source's short effect. Editing a
  legacy live label preserves an explicit unit or a non-representable attribute
  instead of silently dropping it; the old `attr: state` selector migrates to a
  bare state token instead of a nonexistent attribute. Wall thickness fragments
  now persist exact normalised endpoints (legacy midpoint keys still read),
  survive resize, and
  compact into maximal equal-thickness solid runs after virtual pieces are
  closed. Virtual-wall dashes remain visible in all editors even with borders
  hidden. Release CI now reports GitHub/HACS prerelease-order trouble instead of
  silently publishing a beta that HACS cannot discover.

## v1.59.0-beta.10 — 2026-08-05

Tenth pre-release of the 1.59 line: one coherent device-state language and a
focused set of wall, doorway-light and background-label refinements.

- **One device-state language.** Marker plates and effects now come from one
  semantic resolver: yellow means actual work, orange means open/unlocked,
  unavailable is faded, and alarms are always red. The display list is reduced
  to Icon, Icon + activity and Value; the removed Ripple-only value migrates to
  Icon + activity on the next save. Activity distinguishes short events,
  persistent presence, mechanical travel and actual running, with
  reduced-motion fallbacks and no false event on first load or reconnect.
  Short effects also reset when a marker's effective source changes, while a
  cover's real opening/closing state takes precedence over the tap fallback.
- **Clearer wall-drawing toolbar.** The Plan editor's former “Add” tool is now
  labelled “Walls”, and its new-wall thickness field sits immediately to the
  right of that button instead of after the rest of the toolbar.
- **View-mode virtual walls sit behind thick wall bodies.** Their stored
  geometry still reaches the physical centreline, but in View the hatch masks
  the dash ends inside adjoining thick walls. All three editors keep saved
  dashes and live previews above the wall body so the complete span remains
  visible while editing.
- **Door light respects thick-wall reveals.** Light now crosses a doorway only
  through the clear width of its physical wall tunnel. The near and far inner
  face spans jointly clip the spill, so the two jamb returns cast the expected
  cut-offs for an off-centre source; zero-thickness walls retain the previous
  doorway sector.
- **Inline HA variables in decor text.** A label can now mix ordinary copy and
  multiple `{entity}` / `{entity:attribute}` references. Choosing a state or
  attribute inserts its token at the textarea caret. The separate unit field,
  one-slot hint, and preview are removed; old linked labels remain readable and
  migrate to inline tokens when edited.
- **Canonical wall fragments.** Touching or overlapping virtual stretches on
  the same boundary and room pair now collapse into one `open_span`; Split
  pieces belonging to different room pairs remain separate. When removing the
  last virtual stretches leaves an original wall solid and uniformly thick,
  its atomic thickness entries collapse back to one whole-wall key.

## v1.59.0-beta.9 — 2026-08-05

Ninth pre-release of the 1.59 line: mixed virtual/thick resize integrity and
clean, visible virtual T-junctions.

- **Resize keeps mixed virtual/thick walls intact.** A live edge drag now moves
  `open_spans` and whole/atomic thickness keys together with the room polygons;
  commit no longer drops the thickness of the solid remainders, and Undo
  restores the complete transaction.
- **Clean virtual T-junctions.** Real wall arms owned by different room
  contours receive the missing mitre at an open-span endpoint instead of a
  stepped corner. Virtual dashes and the two-click drawing preview paint above
  real wall bodies, so they stay visible right up to the junction centreline.

## v1.59.0-beta.8 — 2026-08-05

Eighth pre-release of the 1.59 line: beta.7 audit follow-ups, a fail-closed
release path, full/static wall-render parity, and sunlight anchored to the
room-side corners of thick window openings.

- **Sun rays start at the inner window corners.** With wall thickness, the
  wedge's full source span now sits on the room-side face of the opening, so
  both crisp side edges begin at its two inner corners even at an oblique sun
  angle. The clean-floor contour still clips the light at the wall body.
- **Beta.7 audit follow-up.** A Split crossing one `open_span` now keeps every
  valid room-pair piece and derives `open_to` for both children instead of
  silently turning one half back into a solid wall (`AUD-159B7-01`).
- **Release safety.** `release.yml` resolves the published tag to its exact
  commit and waits for all matching Validate runs to finish green; missing,
  failed, cancelled or timed-out validation withholds the asset
  (`AUD-159B7-02`). The same fail-closed policy has automated negative tests.
- **Test/render parity.** General-settings smoke includes the Walls group,
  inventory counts class-based and trail backend tests, and the static space
  card uses the same 3 px thin-wall hatch fallback as the full card
  (`AUD-159B7-03`, `AUD-159B7-04`).

## v1.59.0-beta.7 — 2026-08-05

Seventh pre-release of the 1.59 line: audit fixes for partial-wall geometry and
lifecycle, plus wall fill colour under the hatch.

- **Wall fill + hatch.** General setting `fill_colors.wall_fill` (default opaque
  white) paints under the diagonal hatch; the hatch stays. Thin-on-screen bodies
  keep the solid fill alone so the hatch does not collapse into noise.
- **Atomic wall intervals (AUD-159B6-01).** Thickness and open cuts follow
  shared-boundary / open-span endpoints, not whole polygon edges — a partial
  shared stretch no longer leaks thickness onto the outer remainder, and an open
  span away from the edge midpoint clears only its own piece.
- **Open-span geometry transaction (AUD-159B6-02).** `open_spans` ride in the
  resize snapshot/Undo; Split / Merge / Delete rekey, clip and sync `open_to` in
  one step without resurrecting a legacy stretch mid-mutation.
- **Backend `open_spans` schema (AUD-159B6-03)** with cap / finite points /
  dedupe; frontend fail-soft sanitises malformed entries.
- **Warm owner vs pending nav (AUD-159B6-04):** adopting a warm viewport clears
  the global LS pending mode so a neighbour card cannot overwrite the owner's
  editor and draft.
- **Smoke / inventory hygiene (AUD-159B6-06):** two-click openwall fixtures,
  island-by-id, render-perf hook on `_openPairs` / `_buildModel`, inventory
  counts `test` and `it`.

## v1.59.0-beta.6 — 2026-08-05

Sixth pre-release of the 1.59 line: partial open-wall spans and wall-centric Delete.

- **Partial open (virtual) wall spans** (`space.open_spans`): two-click openwall
  (anchor → second point on a shared wall, clamped to nearest corners); crosshair
  cursor; openings on virtual stretches are removed and cannot be placed;
  thickness clears on open and restores from neighbour / 15 cm on close. Legacy
  `open_to` still expands to the full shared boundary on read.
- **Wall-centric Delete**: virtual → solid; shared solid → confirm merge (whole
  shared boundary); outer wall or click inside room → confirm delete room.

## v1.59.0-beta.5 — 2026-08-05

Fifth pre-release of the 1.59 line: wall-thickness redesign (seamless ±½ rings, inner floor/area/sun), draw-with-thickness, new-space opens the plan editor, and audit hygiene from the beta.4 recheck.

- **Draw with wall thickness.** The Plan Draw toolbar has a thickness field
  (default 15 cm / HA inches). New rooms get that thickness on commit; shared
  walls keep the neighbour's value; empty clears. Live thick preview while
  drawing.

- **New space opens the plan editor.** Saving a newly created space switches to
  Plan with the draw tool armed, so an empty floor is not left in View with
  nothing to look at (same as the first-space onboard path).

- **Wall thickness redesign (docs/WALL-THICKNESS.md).** Walls grow ±½ from the
  centreline (outer and shared); bodies are outset−inset rings unioned into one
  hatch (seamless L/T as in the reference plan); fills/glow/sun clip to the
  inner contour; displayed m² is the clean floor; sun wedges narrow through the
  opening tunnel. Resize/undo/scale keep and re-key `walls`; openings resolve by
  wall angle; plan-editor mode restores after `can_write`. Hatch colour matches
  the wall outline.

## v1.59.0-beta.4 — 2026-08-05

Fourth pre-release of the 1.59 line: wall thickness in the plan editor, and a
fix so editors keep a white drawing sheet under the grid even when a backdrop
image is loaded.

- **Wall thickness in the plan editor (docs/WALL-THICKNESS.md).** A wall carries
  one thickness (`space.walls: [{ key, cm }]`), entered in cm or inches from HA's
  unit system. Shared walls grow half into each room; outer walls grow inward;
  open boundaries refuse thickness. Hatched bodies follow `show_borders` (always
  visible in the plan editor); openings cut the slab full-depth and door swings
  start at the inner face. Area, glow and sun stay on the polygon. The static
  space card draws the same bodies. Unit + smoke: `test/wall-thickness.test.mjs`,
  `demo/smoke_wall_thickness.mjs`.

- **Editors keep a white sheet under the grid with a backdrop.** With an uploaded
  plan image, the plan / devices / decor editors used the theme card colour under
  the grid instead of the white drawing sheet of a hand-drawn plan. They now stay
  white; View is unchanged (theme under an image, white without one).

## v1.59.0-beta.3 — 2026-08-05

The third pre-release of the 1.59 line: you can furnish the plan with
top-view symbols at real size, hide the decor layer or the openings from
View without losing them, aim card-mod at stable `data-*` hooks, and let
Home Assistant format entity values the way its own more-info does. A
handful of editor polish lands with it — bead-sized corner handles, the
backdrop editor opening on its own tool, virtual walls following the
room-border switch — plus the audit follow-ups (write policy, README
differentiation, tighter validation). Wall thickness is approved as a
written spec only (docs/WALL-THICKNESS.md); it is not coded yet.

- **Two new switches in a space's settings: «Hide the decorative layer» and
  «Hide doors and windows».** Both only hide. The shapes, labels, furniture
  and openings stay in your config, and each stays visible in the editor that
  owns it — the backdrop editor always draws decor, the plan editor always
  draws openings — because a layer you cannot see is a layer you cannot edit.
  What an opening *means* is untouched either way: light still spills through
  it, the sun still comes in at a window, a contact sensor still opens it; only
  the symbol is gone. Both are off by default and store nothing when off, so
  every existing plan reads back unchanged.

- **A space that does not draw room borders no longer draws virtual walls.**
  With «Always show room borders» off, the dashed stretches of an open boundary
  used to survive on their own, leaving a plan with no walls except a few
  floating dashes. They now follow the same switch. The plan editor still shows
  them — the Open-boundary tool has to show what it edits.

- **The backdrop editor opens on the tool it is named after.** With a picture
  in the space, «Backdrop image» is armed the moment the editor opens, so
  dragging the picture works straight away instead of after finding the tool.
  The frame was already drawn on open, which promised a draggable picture; the
  promise is now kept. Select is still one click away and still leaves the
  picture's body to the one-finger pan.

- **Corner handles are beads again, not blobs.** Every corner handle in the
  card — the backdrop frame, the room-resize frame and the robot-map fit —
  paints a circle a **quarter** of its old radius while its clickable area is
  unchanged, matching the text block's handles. A handle the size of a room
  hides the thing it is there to adjust.

- **You can furnish the plan (docs/FURNITURE.md).** The background editor
  gains a seventh tool, **Furniture**: a grouped palette of ~30 top-view
  symbols — furniture, appliances, plumbing and a few odds like stairs and a
  rug — that are placed at their **real size**. Pick a sofa, correct the
  2.2 × 0.9 m in the two fields if your sofa is a different one, click the
  plan, and 2.2 m of *your* plan is what it takes, because the size goes
  through the space's `cell_cm` like every other length in this card. While
  you place or drag it, the nearest wall within ~30 cm claims it: the piece's
  back lands flat on that wall and turns to it, so "put the bed against that
  wall" is one click. Shift suspends the magnet, as Shift suspends every snap
  here. A placed piece is selected in the **Select** tool and wears the text
  block's frame — the corner handles now set **width and depth independently**
  (a bed is not made deeper by being made wider), with live badges showing
  both in metres or feet, and the handle above it turns the piece in 5° steps.
  The symbols are **drawn by us, in code**: an icon set draws a sofa seen from
  the front in a 24 × 24 square, and stretching that into a 2.2 × 0.9 m
  rectangle gives an icon lying on the floor rather than a plan. That also
  settles the licence question outright — nothing third-party ships in the
  bundle. Every piece carries `data-kind="furniture"` and `data-symbol`, so
  card-mod can colour all the plumbing in one rule. New kind, nothing
  migrated: a plan written before this reads back byte-for-byte.

- **The plan has stable hooks for card-mod (docs/STYLING-HOOKS.md).** Every
  object the plan draws now carries the same identity — `data-hp` says what it
  is (`device`, `room`, `room-label`, `opening`, `decor`, `space-tab`),
  `data-id` is its id in your config, and where it applies `data-entity`,
  `data-area` and `data-kind` (door/window, line/rect/ellipse/text) come with
  it. That is all this is: we do not ship a CSS field, do not add a theme
  editor and do not support user stylesheets — we simply stop getting in the
  way of a power user who has already installed card-mod and only needed
  something stable to aim at. The names are a contract now: renaming one is a
  breaking change. Everything NOT in that table — editor chrome, boot classes,
  layer wrappers, dialog markup — is explicitly not the contract. The doc
  carries the table, three worked examples, the shadow-DOM limits (you can
  style an `ha-icon` host, never its insides) and a plain disclaimer that
  card-mod is not ours to support.

- **Values are formatted by Home Assistant, not by us.** Wherever the card
  prints one entity's state — the value badge of a «value instead of icon»
  marker, a live decor label, the device info card — it now goes through
  `hass.formatEntityState` (and `hass.formatEntityAttributeValue` for an
  attribute), the same call HA's own more-info makes. So a sensor's
  `display_precision` is honoured, the decimal separator is the one your
  locale uses, and `on` finally reads as *Включено* instead of `on`. The unit
  lands exactly once — the formatter usually appends it, and where it does not
  we still do — and your own unit on a decor label replaces the entity's
  rather than piling on after it. An older Home Assistant without those
  methods behaves exactly as before. The small °/% plates next to an icon keep
  their own compact form on purpose: they are a derived reading (an average
  over the area's sensors, a climate device's `current_temperature`), not an
  entity state, and the plan reads as one instrument panel because they all
  look alike.

- **The text block's handles are a quarter of the size** (owner's request).
  The corner circles and the rotate handle above a selected label are now ink
  the size of a bead instead of a button, so the frame stops covering the very
  words it frames. The area you can grab is unchanged — an invisible
  finger-sized circle still owns the gesture at the old 1.8 % of the visible
  view, exactly the split the wall-resize handles use.

- **Wall thickness — the approved spec (docs/WALL-THICKNESS.md).** Not
  implemented yet; the document captures the model (thickness on a wall, not
  a room edge), segment keys that survive resize, hatching that does not
  affect area, and how openings render in a thick wall.

Audit follow-ups from `legacy/docs/audit-v1.58.0/AUDIT-RECOMMENDATIONS.md` (2026-08-05):

- **Write policy aligned (P0-4).** `admin_only` now defaults to **on** for new
  installs and when the option key is missing; `houseplan/config/get` returns
  `can_write` from `may_write`, and the card's editor chrome follows that flag.
  Missing `hass.user` no longer fails open into the editors.
- **README differentiation (P0-3).** Comparison table now positions House Plan
  against both YAML/SVG incumbents and GUI draw cards (e.g. easy-floorplan):
  shared `.storage` map + area-bound rooms, not furniture CAD.
- **Validation tighten (P3-4).** Marker `binding` must be `device:…` /
  `entity:…` / `virtual`; `ripple_color` is `#rrggbb`; decor rect/ellipse
  extents are strictly positive; space `id` matches `SPACE_ID_RE`.
- **Hygiene (P3-5).** `quality_scale.yaml` points at the real config-flow test
  file; card-level `tap_action` documented as deprecated/ignored.

## v1.59.0-beta.2 — 2026-08-04

The second pre-release of the 1.59 line, and it is about the words you put
on the plan. A decor label can now read a live value off an entity, so a
caption becomes a readout without becoming a template language. The text
block itself lost the choice between three font sizes: it is scaled by its
corners and turned by its handle, like every other object on the plan, and
it may have more than one line. Under that, the three findings of the
beta.1 audit are closed — two identical cards no longer share one warm
memo, a rapid double re-mount no longer eats the draft, and an expired
dialog no longer holds a plan file in memory.

- **A decor label can show a live value (docs/LIVE-TEXT.md).** A text shape
  gains three optional fields — `entity`, `attr`, `unit` — and its `text`
  becomes a template whose `{}` is where the value lands: `Бак {}` reads
  *Бак 68 %*. Without a placeholder the value is appended; without an entity
  the label is byte-for-byte the static one it always was. The unit comes
  from the entity unless you type your own; a dead, unknown or missing
  entity shows an em dash instead of quietly vanishing. Nothing is rounded
  or reformatted — the value is what Home Assistant reports, because
  rounding belongs to the sensor's `display_precision`. Not a template
  language: one value, one place, no syntax to get wrong.

- **The text dialog gained an entity picker, an attribute picker and a live
  preview.** The attribute list is the chosen entity's own attributes, the
  unit field shows the entity's unit as its placeholder, and the preview is
  rendered through the very same substitution the plan uses.

- **A text block is sized by its corners and turned by its handle.** The
  choice between three font sizes is gone: select a label and pull a corner
  to scale it, or use the handle above it to rotate in 5° steps (Shift for
  any angle) — the same mechanics as the backdrop frame. Labels drawn with
  the old Small/Medium/Large come back at exactly their old size, and the
  first drag replaces that setting with the scale it meant.

- **A label can have more than one line.** The text field is a textarea now:
  your line breaks are stored and drawn as line breaks, centred, with the
  block growing around its anchor. Nothing wraps by itself — a caption that
  reflows on a state change is a caption that jumps around the plan.

- **The text tool edits the label you press on.** Drawing tools own the
  canvas (a new line must be able to start on the end of an old one), and
  that stays true — with one exception: pressing an existing label with the
  text tool opens ITS form instead of starting a second label on top of it.
  Empty canvas and non-text shapes still create a new label.

- **Two identical cards on one page no longer share a warm memo
  (AUD-159B1-01).** The memo key was the window size and the card config,
  which cannot tell two placements of the same config apart: the newer of
  them was the last writer, and a card re-created in the OTHER placement
  woke up with its neighbour's floor, editor mode and zoom — while the
  draft of its real predecessor was eaten by the mode guard. The memo now
  keeps one entry per card PLACEMENT: `location.pathname` (the dashboard
  view) joins the key, and inside a key the entry is claimed by DOM slot —
  the parent element and the index in it — with a live neighbour's entry
  never adoptable. When two placements are genuinely indistinguishable
  only the settled header height is adopted (it is the same for both),
  never the viewport and never the dialog.

- **A rapid double re-mount no longer destroys the draft
  (AUD-159B1-02).** `disconnectedCallback()` cleared the «I still owe my
  predecessor a dialog» flag BEFORE taking its snapshot, so a middle
  instance in an A→B→C rebuild wrote `dlg: null` over a draft it had not
  yet restored, and the third instance got nothing. The snapshot now runs
  while the flag is still set: an unsaved dialog simply travels down the
  chain until one instance lives long enough to reopen it.

- **An expired dialog no longer holds its payload (AUD-159B1-03).** The
  10-second revive TTL was only a rule checked at revive time; the entry
  itself kept the dialog — for a space dialog that is a whole plan file
  as base64 — until the page reloaded. Detaching now arms a guarded
  eviction that frees the payload the moment it stops being revivable
  (and drops the stale slot, so the next claim is unambiguous again).

## v1.59.0-beta.1 — 2026-08-04

Minor pre-release: the card survives a Lovelace re-mount bit-for-bit —
your pan, your zoom and even the dialog you had open come back with it —
sun rays get a hairline edge so they read on white paper, the «+» that
adds a space leaves the Plan editor for the tab row, and the list of
plans already uploaded to the server stops collapsing into a stripe.

- **The card no longer twitches — and no longer loses your open dialog —
  when you come back to the tab (docs/WARM-REMOUNT.md).** Lovelace
  re-creates the card element on a websocket reconnect; v1.58.0 removed
  the preloader flash, but the new instance still had to guess what the
  dead one had been looking at. Measured: the PAN never left the instance
  (a view parked in a corner came back re-centred: x=50 → x=250 at
  zoom 2.2), and the EDITOR zoom is deliberately not persisted while the
  editor MODE is — so a re-mount inside an editor came back at 1.0
  instead of 3.0. The warm memo now carries the whole viewport (space,
  mode, zoom, the `_view` rect itself, the view-mode snapshot, the
  «show far objects» frame, the selected tool and selection, the local
  «show hidden» toggle), so the restore is the same RECTANGLE, not the
  same zoom number — bit-for-bit, verified frame by frame.

- **An open dialog survives the re-creation with its draft.** The memo is
  module state and is never serialised, so the live draft object — a
  half-filled device dialog with its uploaded PDFs included — moves over
  for free. The rule is «revive the draft, never revive the decision»:
  the confirmations for «Align everything to the grid» and for a room
  merge are deliberately NOT restored (a modal whose whole content is
  «press OK to rewrite your plan» must not greet a returning user), nor
  is a tap confirmation (it closes over the dead instance), nor the floor
  import wizard (it reopens itself), nor any dialog with a save in flight.
  Revival requires the same space and the same mode, happens at most once
  (the snapshot is consumed), and only if the previous instance died
  within the last 10 s. A dialog closed on purpose — Esc, Cancel or
  Save — writes `null` into the memo on the very next render, so it can
  never come back (smoke_warm_dialogs).

- **Sun rays get an edge (docs/SUN.md, «The rim»).** On a white plan a
  wedge of light was nearly invisible, and no amount of opacity could fix
  it: painting light means adding luminance, and white paper has none
  left to give. Every lit wedge now carries a 1 px black hairline along
  its two SIDE edges — the ones running inward from the ends of the
  window. It fades to nothing on exactly the same axis, the same curve
  and the same 85 % threshold as the fill (a second gradient built on the
  fill's own stops), stays one screen pixel at any zoom
  (`non-scaling-stroke`), is cut by the room like the wedge itself, and
  lives in the same layer — so the 3° threshold, the two-second fade,
  cloud cover, night and the editors govern it without a line of extra
  logic. Peak opacity 0.42, picked against a white sheet and the dark
  glow canvas alike. The «shade instead of light» model of
  legacy/docs/SUN-CONTRAST.md was rejected in favour of this; that file now
  records the decision and keeps the analysis behind it.

- **The «+» that adds a space is not an editor tool.** The button next to
  the floor names only existed inside the Plan editor, so adding a second
  floor meant first opening an editor you did not want. Adding a space is
  navigation, not markup: the «+» now sits in the tab row in every mode —
  View and all three editors — exactly where the per-space gear already
  lives, and under the same admin rule. The kiosk is a shop window: the
  button is not rendered there at all (its header is `display:none`, and a
  hidden-but-present node is still clickable from script). The tab row
  wraps as before at 390 px (smoke_gear_tabs measures the overflow).

- **«Already uploaded» shows the plans again.** In both space dialogs
  (new space and space settings) the list of plans stored on the server
  collapsed into a thin rounded stripe: the rows were rendered, the box
  itself was 14 px tall. A scrolling box is a flex item whose automatic
  minimum size is zero, and the dialog body is a flex column with a
  66 vh cap — so the picker was the one child that could be squeezed to
  nothing. It no longer shrinks and keeps a floor of its own; up to five
  thumbnails are visible at once and the rest scroll. The empty and
  loading states stay readable instead of clipping their own text
  (smoke_plan_picker measures the heights — the old smoke only counted
  DOM nodes and passed).

## v1.58.0 — 2026-08-04

Minor release: the backdrop picture becomes a movable, scalable object,
the opaque plan sheet is redefined as the room contours, the decor
drawing tools stop stealing clicks, and «Align everything to the grid»
tells the truth about what it is going to do.

### The backdrop picture can be moved and scaled (docs/BACKDROP.md)

- **The plan image is no longer nailed down.** In the Background
  editor the picture gets a transform frame: drag it by its body to
  move it, pull a corner to resize it evenly (proportions kept, the
  opposite corner stays put). A live badge states the picture's real
  size in metres (or feet) while you drag, through the space's
  `cell_cm`. Position and size land on the grid; Shift steps off it.
  Nothing else moves — rooms, doors, devices and decor stay put — and
  there is no rotation.
- Three new optional space fields: `plan_x`, `plan_y`, `plan_scale`.
  Their absence is exactly the old behaviour, so **existing plans
  render bit-identically and nothing is migrated**. «Вернуть картинку»
  in the toolbar clears them.
- **The opaque plan sheet is now always the room contours.** It used
  to be the image rectangle whenever a picture was attached; now the
  picture is drawn ON the sheet — above it, below the walls. The
  scene colour (`bg_color`, the `daynight` sky) therefore reaches the
  exterior walls on an image plan too. Consequence, deliberate: a
  transparent picture over a space with no rooms drawn shows the
  scene background through itself.
- «Вписать всё» counts the moved and scaled picture, so it can no
  longer be left off screen.

### Drawing tools no longer grab the shape under the cursor

- **A drawing tool owns the canvas.** With Line, Rectangle, Oval or
  Text picked in the decor editor, clicking on an existing figure now
  starts a NEW figure instead of selecting the old one — so a line can
  begin exactly on the end of another line, and a rectangle can be
  drawn on top of a filled one. Double-clicking a text under a drawing
  tool no longer opens it for editing either. The same inertness
  applies in the «Картинка-подложка» tool, where a decor shape lying
  over the plan must not block the picture's own drag.
- «Выбрать» and «Стереть» are unchanged: shapes stay clickable there,
  which is where selecting and deleting belong.

### «Align everything to the grid» keeps its promise (AUD-158B1-01)

The action has no undo, so its confirmation dialog is the only safety
there is — and it was understating the damage.

- **The maximum shift is measured on the geometry that is actually
  written**, not on an intermediate one. A rect was measured by its
  origin and its far corner only — so the minimum-size correction that
  widens a too-thin box afterwards went unmeasured, and the two corners
  that carry the X error of one side together with the Y error of the
  other were never looked at at all. An ordinary box could move √2
  times further than promised; a box thinner than one grid step, much
  further.
- **Each space is converted through its own `cell_cm`.** The dialog
  used to take one normalised maximum and multiply it by the cell size
  of the FIRST space: a plan whose ground floor is drawn at 5 cm per
  cell and whose attic is at 100 cm promised 2.5 cm for a vertex that
  moved 50 cm. The report now carries the maximum in centimetres and
  the space it belongs to, and the dialog names that space when there
  is more than one.
- The last tenth of a centimetre is rounded **up**: the promise can
  never be smaller than the deed.

### An opening whose only error is its angle can now be fixed (AUD-158B1-02)

- A window sitting exactly on its wall but holding a wrong `angle` used
  to come back as `changed: false` — the dialog said there was nothing
  to move and offered no button, while the returned plan differed from
  the one given. Such openings could never be aligned. The angle is
  part of the diff now; the dialog counts them separately, and the
  displacement is measured on the opening's ENDS, so turning it in
  place is not free in the report either. Turning an opening end over
  end (180°) is still counted as a correction but displaces nothing.

## v1.57.0 — 2026-08-04

Minor release: the canvas becomes infinite — no more "plan size", no
more edge to run past — plus a tap action for curtains and blinds,
a polish pass over the sun, live rulers while placing openings, and a
warm re-mount that no longer flashes.

### The infinite canvas (docs/CANVAS.md)

The idea of a "grid size" or "plan size" is gone. The canvas is
conceptually unbounded — any coordinate is legal, with a `+/-5000`
limit kept only as garbage insurance (about 60 km of plan at the
card's own scale).

- **If your plan ran off the edge, it now just works.** Some plans
  grew past the old square and devices simply could not be placed
  outside it; the only workaround was to redraw everything. That
  limit no longer exists: draw, drag and place devices anywhere, and
  nothing needs to be redrawn. Your stored plan is untouched — the
  coordinates mean exactly what they always meant, and there is no
  migration.
- **Existing plans open exactly as before.** Verified on a real
  three-floor config: the opening frames come out bit-for-bit
  identical to v1.56.0.
- **The opening view is derived from what is actually drawn.**
  `view_box` is now an optional hint for the very first frame only;
  after that the starting view is always computed from the real
  content, with outliers rejected so one stray room cannot shrink the
  whole plan.
- **Pan at any zoom, in every editor.** Dragging the plan used to work
  only above 100% zoom; now it works at any zoom and in all editing
  modes, with one screen of slack around the content.
- **Zoom out to 3x the content**, so you can see the whole plan and
  the space around it.
- **"Fit everything" button** — one tap frames all the content again.
- **A "home is that way" arrow** appears when you have panned away
  from the plan, pointing back to it.
- **An adaptive grid.** The grid picks its step from the zoom
  (1 / 2 / 5 / 10 ... 1000) instead of a fixed cell, and the dots stay
  a muted hint rather than a pattern that competes with the plan.

### Curtains and blinds

- **New "Open/close" tap action for covers.** Closed opens, open
  closes, and a cover in motion stops. Offered only for the
  unprotected device classes — garage doors, doors and gates stay on
  the info dialog, on purpose.
- **The icon itself tells you the state**: it morphs between the open
  and closed shape (a table of cover classes, plus aliases resolved
  from the base icon), and pulses with a soft ring while the cover is
  travelling.
- **A curtain never wears a coloured plate.** No state fill behind a
  cover marker, ever.
- **The cover is found among all of the marker's entities**, not just
  the primary one — which is the common case for Aqara and
  zigbee2mqtt devices — and an explicit "Open/close" choice always
  wins the indication.

### Sun polish

- **Brighter, shorter rays.** Opacity up to 0.30, length down 30%,
  with crisp sides again.
- **Light fades only along the ray**, and is guaranteed to reach zero
  before the wedge ends — the wedge is now clipped by distance along
  the ray, so the "bright rim" that appeared with a low, oblique sun
  is gone.
- **A hard 3 degree threshold.** The rays appear and disappear at 3
  degrees of solar elevation over a two-second fade, instead of
  creeping in.
- **The day/night sky catches up with the sun** when you come back to
  the tab: a gap of more than 3 degrees is repainted at once, while
  normal movement keeps breathing smoothly.

### Everything else

- **Live rulers and the centre magnet while PLACING an opening**, not
  only while dragging one — with the distances measured along the
  owning room's own edge.
- **A warm re-mount.** When Lovelace recreates the card on reconnect
  there is no preloader and no flash of the plan any more, and a
  dropped WebSocket never blanks a plan that is already on screen.
- **Room borders and names default to dark grey `#55606c`** instead of
  the accent blue. If you picked a colour explicitly, nothing changes.
- **An "About" block at the end of the general settings** — card
  version, GitHub and Telegram links.
- **The icon angle now steps by 5 degrees.**
- Audit fixes: the sun-ray cache survives local edits, hidden devices
  no longer stretch the frame, the editor's grown frame does not leak
  into view mode, an outlier room no longer inflates icon sizes, and a
  kiosk pan stays a pan instead of flipping to the next floor.

## v1.56.0 — 2026-08-03

Minor release: the sun comes to the floor plan — a compass, a day/night
backdrop and real sunlight through the windows — plus room temperature
from climate devices, a design-token pass over the UI, live rulers for
opening drags, and a sun-cache fix.

- **The sun on your floor plan** (docs/SUN.md). Tell the plan where
  north is — a compass dial in the general settings, with a per-space
  override — and the card starts living by Home Assistant's own
  `sun.sun`:
  - *Day/night backdrop* (`bg_mode: daynight`): the scene behind the
    plan follows the sun's elevation — white at full day, warm gold
    through the golden hour, cooling dusk, deep night. The plan itself
    dims only ~10% at night, so the rooms stay readable.
  - *Light through the windows* (`sun_rays`): every window on an
    exterior wall casts a soft wedge of light into its room — clipped
    by the room's own contour, warmer near the horizon, stretching
    long at sunrise and sunset, short at noon, gone after dark.
  - *Clouds, if you want them* (`weather_entity`): point at a weather
    entity and an overcast sky mutes the wedges; rain or snow puts
    them out. A dead sensor never kills the sun.
  - The plan now sits on an *opaque sheet of paper* traced along the
    room contours: the scene background — `bg_color` or the daynight
    sky — is visible only around the walls and never bleeds through
    the rooms; in day/night mode the sheet casts a soft shadow.
  - The whole feature is silent until the compass is set; without
    `sun.sun` the settings dialog explains why.
- **Room temperature from climate devices.** A new checkbox in the
  device dialog puts the AC's or thermostat's `current_temperature` on
  the badge next to its icon and into the room's average temperature.
- **UI modernization.** A design-token pass over `styles.ts` — 209
  hard-coded values unified into spacing/radius/font/shadow scales —
  and native `ha-switch` / `ha-slider` controls in the dialogs, with a
  hard fallback to the old plain inputs where HA components are
  unavailable.
- **Live rulers for opening drags.** Dragging a door or window now
  shows the live distances to both ends of its wall, measured along
  the owning room's edge; a dashed guide and a soft magnet snap the
  opening to the wall's center (hold Shift to disable the magnet).
- **Fix DEV-B701-01** — the sun-ray cache is now invalidated by local
  geometry edits too, so a wedge can no longer go stale after you move
  a wall locally before the server confirms the change.

## v1.55.3 — 2026-08-02

Patch release: two fixes for the v1.55.2 first-open veil, found by an
adversarial lifecycle audit (AUD-1552-01/02).

- **A dashboard rebuild during the first open can no longer leave the
  plan hidden forever** (AUD-1552-01). Disconnecting the card while the
  boot veil was up (Lovelace recreates its DOM, a view switch remounts
  the card) killed the settle timers but kept their ids, so nothing ever
  lifted the veil again. The veil lifecycle now restarts from every
  reconnect — with a fresh clock and an unconditional hard cap — and the
  fade-out also survives a mid-fade remount.
- **The veil no longer opens early, right before a late panel lands**
  (AUD-1552-02). Two equal height reads at 200/400 ms used to reveal the
  plan at ~400 ms, so Home Assistant chrome arriving at 450+ ms jumped
  on a visible plan — exactly what the veil was meant to prevent. The
  veil now holds for a full protective window with trailing quiescence
  (height changes near the cap extend the wait), and for a short grace
  after the reveal any later shift glides via a height transition
  instead of snapping. Deliberate height changes (entering an editor)
  still apply instantly.

## v1.55.2 — 2026-08-02

Patch release: a calmer first open — no zoom flash and no layout jumps
while Home Assistant is still settling — plus a new background color
setting and two bits of editor polish.

- **Opening a plan no longer flashes the default view before your saved
  zoom** (HP-1551). The saved zoom used to be applied a beat after the
  first render, so the card painted the default fit for a frame and then
  snapped to your position. It is now applied synchronously, before the
  first paint — the plan appears exactly where you left it.
- **A first-open veil hides the plan until the layout settles**
  (HP-1552). While Home Assistant is still loading its side panels, the
  stage height can change several times, and the plan visibly jumped
  along with it. The card now waits under a dark veil with a pulsing
  house outline until the height stops moving, then reveals the plan
  already in place. Kiosk mode skips the veil entirely.
- **New setting: background color around the plan** (HP-1554). The area
  around the plan can now be any color — set it in general settings for
  the whole card, or override it per space. The backend validates the
  value as a #rrggbb hex color.
- **Round caps and joins on background-editor lines** (HP-1553). Strokes
  used to end and meet in square cuts; line ends and corners are rounded
  now, so traced walls and outlines look clean.
- **The Resize tool's wall handles now look the part.** They are half
  the previous size, show a wall-with-arrows glyph that rotates to
  follow the wall, and use the grab cursor — while the hit area stays
  exactly as large as before.

## v1.55.1 — 2026-08-01

Patch release: the four findings of the v1.55.0 audit, all in the new
Room resize tool (HP-1550-01..04).

- **A pending save can no longer leak a live drag to the server**
  (HP-1550-01). The resize preview used to be written straight into the
  shared config object, and a debounced save still queued from a
  previous edit could snapshot it mid-drag — so a resize you then
  cancelled with Esc quietly survived on the server and came back after
  a reload. The live geometry now stays in a separate overlay that only
  the renderer sees; it reaches the config exactly once, when the
  handle is released.
- **An interrupted drag is cancelled, not committed** (HP-1550-03).
  When the system cuts a drag short — switching apps, palm rejection on
  a tablet — the tool used to treat it as a release and save the
  half-finished geometry. Such interruptions now take the same path as
  Esc: the original geometry comes back, no undo step, no save.
- **A door in the middle of a wall no longer blocks resizing it**
  (HP-1550-04). The door's invisible hit area used to sit on top of the
  wall handle, making such a wall ungrabbable for both rooms. In the
  resize tool the handles now own the hit test (openings are not
  editable there anyway — they simply travel with the wall), while all
  other editor tools keep openings clickable exactly as before.
- **The ~30 cm minimum size now holds for any room shape**
  (HP-1550-02). The old check only measured parallel opposite walls, so
  a triangular room could be squeezed into a sliver, and a rotated
  room could scale its real short side below the floor unnoticed. Both
  measures are orientation-independent now: wall drags respect every
  obstacle in the wall's path (a triangle's apex, a slanted wall), and
  the scale frame uses the room's true minimum width. Rooms already
  thinner than the floor may still be improved, never made worse.

## v1.55.0 — 2026-08-01

Minor release: rooms are no longer set in stone — a dedicated Resize
tool in the plan editor changes their size by dragging walls; plus the
two findings of the v1.54.3 audit (HP-1543-01/02).

- **Room resize — a new «Размер» tool in the plan editor** (spec:
  docs/RESIZE.md). Every wall gets a handle at its midpoint; drag it
  and the whole wall moves, staying parallel to itself, with grid
  snap. Works for polygons (L-shapes included) and for legacy
  rectangles alike.
- **Shared walls always move together.** If the dragged wall coincides
  with a neighbour's boundary, the neighbour follows: your room grows,
  the neighbour shrinks — gaps and overlaps cannot appear by
  construction. At T-junctions only the coinciding stretch follows,
  inserting new corners into the neighbour's outline where needed.
- **Live numbers while you drag.** The dragged wall and its two
  adjacent walls show their lengths in real meters/feet, and the room
  area in m² updates live at the room centre — for a shared wall, the
  areas of both rooms.
- **The wall stops where it must.** Rooms cannot get thinner than
  ~30 cm (neither yours nor the neighbour's), an outline never crosses
  itself, a growing wall stops at foreign rooms and island rooms, and
  doors and windows are anchors: an opening travels with its wall, and
  a wall carrying openings can never get too short for them.
- **A scale frame for the whole room.** Click a room in the resize
  tool to select it: dragging a corner of the dashed frame scales the
  outline proportionally, with the same stops applied.
- **Esc and Ctrl+Z.** Esc cancels the current drag and puts the
  original geometry back; one released drag is one undo step, and
  Ctrl+Z walks back up to 30 of them while the tool is active.
- **Fix: room overlap detection missed equal-height rectangles slid
  over each other.** Found while building the resize stops; the
  slide-over case now counts as an overlap everywhere the check is
  consulted, including the draw tool.
- **Fix (HP-1543-01): editor zoom stayed on screen after a floor
  switch made inside the editor.** Exiting an editor on a different
  floor than the one you started on skipped the viewport restore and
  left the editor working zoom in view mode. Such an exit now falls
  back to the current floor's saved view zoom.
- **Fix (HP-1543-02): a motion sensor re-tripped mid-flash stayed
  invisible.** A rapid off→on before the current flash ended kept the
  old CSS animation timeline, so the second detection played nothing.
  Every witnessed trip now gets a fresh animation identity and the
  flash restarts; under reduced motion the static ring stays, as
  before.

## v1.54.3 — 2026-08-01

Patch release: three quality-of-life rounds — icon satellites now follow
the per-device size multiplier, editor zoom stopped leaking into view
mode, and motion sensors got a visual language of their own.

- **The per-device size multiplier now scales the icon's satellites
  too.** Reported by an owner with a screenshot: shrinking a device left
  the value badge, the temperature/humidity plates, the LQI label, the
  «new» dot and the alarm ring at full size, towering over the tiny
  icon. Every satellite now follows the multiplier along with the icon.
- **Editor zoom is a working tool, not a saved setting.** Zooming to
  500% to place a marker precisely and then closing the editor used to
  drop you into a 500% view mode. Leaving any editor now restores the
  viewport you had in view mode before you started editing.
- **Fix: editor zoom could still resurrect when switching floors.** The
  editor viewport raced the per-floor viewport store and won: switch
  floors while editing and the 500% was written down as that floor's
  saved view, greeting you on the next visit (steps to reproduce came
  from the owner). Editor zoom is never written to the store anymore.
- **Tripped motion and presence sensors signal with a yellow ring.** The
  rule stays «fill = on»: motion is a one-shot flash — three pulses at
  the moment of detection, with no pulsing during the cool-down tail —
  while occupancy/presence hold a static ring for as long as they report
  someone present.
- Stand only: a `services.yaml` for the demo stand's `demo_guard` to
  keep hassfest green; nothing of it ships in the integration.

## v1.54.2 — 2026-07-31

Patch release: the one remaining finding of the v1.54.1 re-audit
(HP-1541-01), pinned by regression tests on both sides of the contract.

- **Fix: a vacuum whose own `selected_map` is `0` split calibration and
  trail between two map ids.** The v1.54.1 map-id contract («the first value
  that exists wins, and zero is a value») was applied to the source entity
  but not to the card's fallback on the vacuum's `selected_map`: the
  frontend still judged it by truthiness and turned `0` into `default`,
  while the server recorder stored the run under `0`. Calibration was saved
  under a key the recorder never used, and the recorded trail never rendered
  after a reload. The fallback now follows the same not-nullish rule on both
  sides (`vacMapIdWithFallback` in the card, `resolve_map_id` on the
  server), with cross-runtime regressions for `selected_map` = `0`, `"0"`
  and `""`.

## v1.54.1 — 2026-07-31

Patch release: everything the adversarial audit of v1.54.0 found
(HP-1540-01..06), each fix pinned by a regression test that fails on the
old code.

- **Fix: the first calibration of a freshly discovered vacuum silently did
  nothing.** Until the device dialog was saved once, the robot had no config
  marker — yet the «Живая позиция» section was fully interactive, and every
  handler quietly bailed out while auto-calibration still announced success.
  Any vacuum edit now materialises the marker itself, and the success toast
  only appears after the matrix has verifiably landed in the config.
- **Fix: a robot whose first map is `map_index: 0` lost its server-side
  trail.** The backend picked the map id by truthiness and dropped the zero,
  so the recorded run was stored under a key the card never looked up. Both
  sides now share one explicit rule — the first value that exists wins, and
  zero is a value.
- **Fix: one robot on two floors recorded history for the last floor only.**
  The recorder kept a single marker per source entity, so the second
  placement silently evicted the first. Every marker fed by a source now
  gets its own copy of the run.
- **Fix: auto-calibration ignored plans drawn with rectangle rooms.** The
  room matcher only accepted polygon outlines and then blamed the room
  names. Legacy rectangles count like everywhere else in the card.
- **Fix: overlapping recorder refreshes leaked state subscriptions.** Two
  config saves racing each other could both subscribe and strand one
  callback until restart; refreshes are serialised now and teardown wins
  over any refresh still in flight.
- The «no rooms» / «no match» toasts and docs/VACUUM.md no longer send you
  to the three-point calibration that no longer exists — they point at
  «Подогнать вручную», which does.

## v1.54.0 — 2026-07-31

### Live robot vacuums

The plan now shows the robot while it works. The device marker stays where
you put it — that is the dock — and a round puck drives the plan in real
time, pouring its path out from under itself. Everything is display only:
the card never commands the robot.

- **Calibration without arithmetic.** «Настроить автоматически» matches the
  robot's room list against your rooms by name and solves the transform in
  one click. When names do not match, the fit panel lays the robot's rooms
  over the plan as a dashed ghost: drag it into place, stretch it by the
  corner handles, quarter-turn and mirror with two buttons. Mirror is on by
  default — every robot map we have measured flips Y versus the screen.
  One calibration per robot map, so two floors stay independent.
- **The path is recorded server-side.** The integration watches the robot
  itself, so the trail records with no card open, survives page reloads, and
  every screen sees the same line. The current run and one previous run are
  kept — cleaned versus not-yet-cleaned at a glance.
- **«Показывать путь робота»**: never / while cleaning (default) / always.
  Only the last mode also draws the previous run, faded.
- The trail never runs ahead of the icon: drawn segments lag one point and
  the growing tip is glued to the puck's animated centre every frame. It is
  drawn as a dark halo under a light core, so it stays readable over any
  room fill. The puck teleports instead of gliding when the view changes —
  zoom, floor switch or a return to the browser tab.
- Adapters: Xiaomi Cloud Map Extractor, dreame-vacuum (Tasshack), Valetudo.
  Verified against a live Dreame X50 Master.

### Also

- **«Свет по источникам» is the default fill for new spaces** and leads the
  options list. Existing plans are untouched: a space whose owner never
  chose a fill still renders as before.
- **Fixed: the "what to run" search showed no results.** The list is a
  scrollable box and, as a flex item, collapsed into a 1px sliver — the
  matches were there, rendered into nothing.

## v1.53.1 — 2026-07-30

- **Fix: the "what to run" search showed no results.** The results were
  there — the list is a scrollable box, and as a flex item inside the dialog
  body it collapsed into a 1px sliver, so 26 matching automations rendered
  into nothing visible. Reported within minutes of v1.53.0 by the owner. The
  list keeps its height now; the smoke measures that height instead of
  merely counting DOM rows, which is why it passed the broken build.

## v1.53.0 — 2026-07-30

**A tap can run your automation** (owner's spec)

- **New tap action: "Run automation/script/scene".** We cannot know every
  exotic device, but you know what a tap on it should do: pick any
  automation, script or scene from a searchable list, and the tap runs it —
  `automation.trigger`, `script.turn_on` or `scene.turn_on` per kind, with a
  "Started" toast. A script is the idiomatic HA "action", so all three
  runnable kinds are offered — no trigger-less dummy automations needed.
  Saving refuses a run action without a target; a target deleted later warns
  in the dialog and toasts safely on tap.
- **"Ask for confirmation" checkbox** — the accidental-tap guard, available
  for any state-changing action: toggle and run alike, wall-switch markers
  with bound targets included. The dialog is the card's own (Esc, backdrop
  or Cancel = nothing happens), so it works on a wall tablet.
- **Curtains toggle natively:** covers and valves joined the card-wide
  toggle domains — with one deliberate exception: garage doors, doors and
  gates (cover device classes garage/door/gate) stay OUT of the default
  toggle, an accidental tap must not open the driveway. An explicit
  per-device toggle remains the owner's conscious choice, and locks/alarm
  panels stay untouchable from the plan, as always.

## v1.52.2 — 2026-07-29

**From the v1.52.1 review** (no runtime changes — test and wording quality)

- The plan-editor regression check now targets THE lamp (HP-1521-01): the
  old assertion accepted any yellow badge, and the lit socket in the same
  fixture would have satisfied it with the lamp fix removed. Verified by
  mutation: reverting the v1.52.1 gate makes the smoke fail.
- The one remaining "yellow in every fill mode" wording — the checklist
  entry and the _stateClass comment — now states the actual contract: the
  lit-source state is computed by the glow-pool condition, and the yellow
  badge shows only where the glow spot is not drawn (HP-1521-02).

## v1.52.1 — 2026-07-29

**From the v1.52.0 review**

- **A lit lamp always has exactly one indicator (HP-1520-01).** The glow
  layer is hidden in the plan editor, but the yellow suppression still
  applied there — a lit lamp showed neither the spot nor the badge. The
  suppression gate now equals the layer's actual visibility: wherever the
  spot is not drawn, the yellow badge returns.
- **The static card honours a marker's size and rotation (HP-1513-01).** The
  same stored marker rendered at base size, unrotated, on the read-only
  card. It now mirrors the full card's --dev-scale and angle — geometry
  only, still a schematic.
- Documentation caught up with the v1.52.0 colour contract (HP-1520-02):
  the RGB-tint expectations in TESTING/UX-MODES and a stale inline comment.

## v1.52.0 — 2026-07-29

**One look for light sources, whatever flipped them** (owner's rule)

- **A lamp's colour lives only in its glow.** The RGB tint of the icon,
  border and shadow is gone: depending on whether the state carried colour
  data, the same lamp used to land in the "coloured icon on a dark badge" or
  the "plain yellow badge" branch — turning one lamp off by tap and the rest
  by the wall switch produced visibly different results. The branch is gone.
- **In glow fill the indicator IS the glow spot.** A light source's badge
  stays standard, lit or not — the pool of light around it says everything.
  A lit socket, fan or kettle keeps its yellow even in glow fill: they cast
  no light, the rule is for sources only.
- **In every other fill a lit source is plain yellow**, like a heating
  radiator valve — RGB and white lamps alike.
- Icon morphing (the shining-bulb outline) stays in every mode, and the
  ripple colour still falls back to the lamp's light colour.

## v1.51.3 — 2026-07-29

- **The icon size multiplier scales the glyph, not just the badge.** Changing
  a device's size grew the badge, the ripple and the value badges but left
  the icon itself at its default size — a big empty box around a small glyph
  (user report). The glyph now derives from the same per-device size as
  everything else and keeps its proportion at any multiplier and zoom.

## v1.51.2 — 2026-07-29

**From the v1.51.1 review**

- **The auto grid is the same on both cards (HP-1511-01).** The full card
  reserves grid cells for hidden devices (their ghosts keep a place in the
  device editor); the static card compacted the grid over visible ones only,
  so a freshly discovered marker with no saved position landed in different
  spots on the two cards. The static card now feeds the full roster to the
  same grid and still draws only the visible.
- **A ripple-display ghost keeps its base icon (HP-1511-02).** Hidden markers
  with the "ripple" presentation rendered as an icon-less inactive pulse —
  unrecognisable in the editor. A ghost now drops the display dressing
  entirely: base icon and name, whatever the display mode.

## v1.51.1 — 2026-07-29

**From the v1.51.0 review**

- **The static card counts hidden devices in room LQI again (HP-1510-01).**
  Its visibility filter had quietly become the aggregation filter: the same
  room showed different Zigbee health on the two cards. Aggregation and
  rendering use separate lists now — hidden devices count toward signal on
  both cards, are drawn on neither, and still cast no light.
- **A ghost shows no live numbers (HP-1510-02).** A hidden device in "Show
  hidden" suppressed the state colors but still painted its value text,
  temperature, humidity, LQI badge and state-morphed icon. All of that is
  gone: the ghost keeps only the base icon and name — enough to recognise it
  and open the dialog.

## v1.51.0 — 2026-07-29

**Hiding is an explicit flag now** (docs/FILTERING.md)

- **Every device dialog — virtual ones included — has a "Hide device from
  plan" checkbox.** The old on-the-fly filter survives only as the SEEDER of
  those flags: on first load by an editing client the config is materialised
  once — non-physical devices (bridges, scenes, service integrations, lamps
  folded into a light group) get the flag, and from then on the flag belongs
  to you. Unticking it is final: the seeder never revisits a device you have
  decided about. New non-physical devices hide silently; physical ones keep
  the red-dot flow.
- **"Show all" became "Show hidden"** — a local tool of the device editor
  (nothing flips on the wall tablets), showing hidden devices as translucent
  BLUE dashed ghosts: clearly apart from a grey unavailable icon, and with no
  live-state paint at all — a ghost is configuration, not status. Click one
  to untick the box. "Remove from plan" is gone for bound devices (the
  checkbox is the way); a virtual device's Delete still deletes.
- Hidden devices still count toward the room's Zigbee signal, but cast no
  glow and no light fill — an invisible device casts no visible light. Room
  climate is unchanged. Old configs behave exactly as before until an
  editing client materialises them.

**Yellow means working right now**

- One principle for the glowing icon: a light is shining, a socket is
  powering, a fan is spinning, media is playing, a vacuum is cleaning — or a
  radiator valve is ACTUALLY heating (hvac_action), not merely enabled for
  the winter. Previously a TRV could glow yellow because its anti-scaling
  service switch was on while the actually-heating one stayed dark: the
  primary-entity search let a vendor's config switch outrank the visible
  climate entity. Fixed — a service entity never beats the device's visible
  main function (this also fixes tap-toggle and icon morphing on such
  devices).
- The glow pool and the icon color now ask the same question: a lit light
  yellows its icon in every fill mode, by exactly the condition that lights
  its glow spot. The README (en+ru) documents the color language.

**The editors, on a phone**

- Pinch zoom and pan gestures now work in every editor: drawing is
  click-based, so the two coexist — a moving finger pans, two fingers pinch,
  releasing after a gesture never draws a point, a clean tap still does.

**The room settings button**

- Detached from the (movable) room name: it sits at the VISUAL centre of the
  room — the centre of the largest inscribed circle with a pull toward the
  area centroid, so an elongated room centres it on both axes and an L-shaped
  one keeps it in the middle of its widest part, never down a thin limb.
- Half its former size, sized from the device icon (70% of the icon box) and
  zooming WITH the plan instead of keeping a constant screen size.
- The small metric rows under the room name (temperature, humidity, signal,
  lights) now show in the plan editor too, and the name renders in exactly
  the same spot in view mode and in the editor.

## v1.50.4 — 2026-07-29

**From the v1.50.3 review**

- **Both cards build their model with the same code now (HP-1503-01).** The
  full card carried a hand-copied twin of the shared model builder, and the
  twin missed the legacy-store fallbacks v1.50.3 added — the same broken
  store rendered fine in the static card and as a blank `viewBox="0 0 0 0"`
  in the main one. The duplicate is gone: the full card calls the shared
  builder and only swaps in the raw plan url its signing flow needs. A new
  smoke runs the audit's exact legacy vector through both models and both
  DOM trees and asserts parity.

## v1.50.3 — 2026-07-29

**From the v1.50.2 review**

- **A size is not a coordinate (HP-1502-01).** The ±4 bound from v1.50.2
  treated all four view_box elements and room w/h alike, so `[0, 0, 0, 0]`
  and negative sizes still passed — and a zero axis serialises into
  `viewBox="0 0 0 0"`, a blank plan on every client, with the static card
  computing `aspect-ratio: 0 / 0` on top. Sizes now get their own validator:
  strictly positive, floored at one thousandth of the canvas; coordinates may
  still be negative, because a crop origin legitimately sits past the edge.
  And since a store may already hold a broken viewport from before, both
  cards fall back to the whole canvas instead of a blank screen, and a legacy
  rectangle with a negative size is read as the same rectangle drawn from the
  other corner.

**Also in this release**

- The room settings button moved to the bottom of the room card, and the room
  name renders in exactly the same spot in view mode and in the plan editor —
  the button and the metrics no longer take part in the label's centring.

## v1.50.2 — 2026-07-29

**From the v1.50.1 review**

- **Geometry magnitudes are bounded on both layers (HP-1501-01).** v1.50.1
  bounded layout positions, but room rectangles, polygon vertices, view_box
  and opening coordinates still took any finite float — one schema-valid 1e100
  vertex framed the space so wide the plan was a dot, for every client, and
  the server stored it as a perfectly good configuration. The config schema
  now bounds geometry to ±4 (angles to ±360°), and the content frame applies
  the same canvas envelope to room vertices it already applied to device
  positions — so a store that already holds an absurd coordinate from before
  this door existed still renders: the point draws wherever it is, it just no
  longer commands the frame. A vertex a bit past the canvas edge keeps
  working.
- **A no-op repair no longer eats the undo backup (HP-1501-02).** A typo'd
  space id "succeeded" with moved: 0 — and its empty result replaced the
  one-deep backup, destroying the only way back exactly when it was needed
  most: right after repairing the wrong space. Matching nothing is an error
  now (`nothing_to_repair`); nothing is written, the revision does not move,
  and the previous repair stays undoable.

## v1.50.1 — 2026-07-29

**From the v1.50.0 review**

- **A card below other dashboard content gets its stage back (HP-1500-02).**
  The v1.50.0 height measurement used the absolute document coordinate, so a
  tall card before this one was billed as "header" and the stage collapsed to
  zero. The card now measures only its own chrome plus a bounded allowance for
  what the dashboard keeps above it, and re-measures on window resize; the
  listener is removed on teardown.
- **The content frame can no longer be degenerate or absurd (HP-1500-03).**
  A lone marker in an empty space produced a zero-area viewBox — a blank
  scene; a single stored coordinate like 1e100 (any finite float passed
  validation) stretched the frame until the plan was a dot, for every viewer
  of the space. A near-zero axis now opens up to a floor of canvas around the
  marker, points far outside the canvas envelope no longer command the frame
  (they still render where they are), and the server refuses layout
  coordinates outside ±4 — generous slack for an icon dragged past an edge,
  not an envelope for absurdity. A real thin room keeps its tight frame, and
  the gate sensor slightly past the edge still counts.
- **A repair path for installs stranded by the v1.48 migration window
  (HP-1500-01).** If the old migration crashed between its two writes, the
  markers of a space are left in the old coordinates with nothing in the data
  able to prove it — and re-transforming a correct layout would corrupt it, so
  nothing automatic is safe. `houseplan/geometry/repair {space_id, aspect}` is
  the explicit answer: `dry_run` previews the exact moves, the previous
  positions ride the same store write as a one-deep backup, `undo` restores
  them, and routine drags no longer erase that backup. The v1.50.0
  `geom_pending` protocol already protects every future migration; this covers
  the installs it was too late for.

## v1.50.0 — 2026-07-28

**Owner's batch**

- **The default zoom counts devices as content.** They are allowed to stand
  outside every room — a gate sensor by the fence, a camera on a pole — and the
  opening view now includes them, even on a space with no rooms at all.
- **Entering an editor no longer shifts the plan.** The stage height assumed a
  fixed 118px of header, and the editor header is taller: the scene slid down
  by the difference and its bottom went below the fold. The card measures where
  the stage actually starts and gives it the rest of the viewport.
- **The zoom goes out as well as in.** Down to 0.4×, and zoomed out the plan
  floats centred instead of being pinned to a corner.

**From the v1.49.0 review**

- **The square-canvas migration survives a crash between its two writes
  (HP-1490-01).** Config and layout live in separate stores, written one after
  the other, and the first write deleted the very fields the second needed — a
  failure between them stranded markers in the old coordinates for good. The
  migration intent is durable now, saved before anything moves and cleared by
  the layout write itself; whichever half is missing after a crash, the next
  start finishes exactly that half, once.
- **Parallel uploads cannot slip past the store quota together (HP-1490-02).**
  N uploads all measured the store before any of them wrote, and all passed a
  limit only one of them fit under. The measure-and-write pair is one atomic
  step under its own lock — separate from the config lock, so a slow directory
  scan does not stall saves.
- **The editors see the whole canvas again (HP-1490-03).** The content frame
  also bounded pan, zoom and pointer maths, so after the first room there was
  nowhere left to draw the second one. Edit modes now measure from the full
  square; the view keeps its content fit, and switching modes refits instead of
  carrying a view clamped against the wrong base.
- **Save waits for the proportions of a picked plan (HP-1490-04).** Saving
  before the image had answered used to ship the PREVIOUS file's ratio, and the
  new plan kept the old shape for good. Picking a plan clears the old ratio at
  once, and Save awaits the bounded read; if it fails, "unknown" is stored —
  a square fallback is honest, an inherited ratio is not.
- Release hygiene from §5: package-lock.json caught up with the package
  version, and a duplicated comment in space-geometry.ts is gone.

## v1.49.0 — 2026-07-28

**The canvas is square** (see v1.48.0, released together with this one).

- **Zoom opens on what is drawn, not on the whole canvas.** A space without a
  background image now fits its rooms with a 5% margin, so a small plan on a big
  canvas fills the screen instead of sitting in the middle of it as a speck.
  With a background image nothing changes: the image is the plan, and cropping
  to the rooms would hide the parts nobody has outlined yet.
- **Switching spaces by swipe, or on the kiosk carousel, slides.** The plan
  leaves the way the finger went and the next one arrives from the other side.
  Respects "reduce motion".
- The room settings button says "Room settings" rather than just "Room", and
  lightens slightly under the cursor.
- "Curation" is called filtering everywhere — the interface, the documentation
  and the code.

**From the v1.47.0 review**

- **A plan you have just picked can no longer be deleted from the same dialog
  (HP-1470-02).** It was not saved yet, so the server correctly considered it
  free — and the save then stored a url with no file behind it. The button is
  disabled now, and, because two clients can do the same in either order, the
  server checks every internal plan url a configuration adds against the disk
  and refuses a new reference that is already broken. A url the stored
  configuration already carries is let through — a file can vanish from outside
  Home Assistant, and refusing then would block the very edit that detaches it.
  Urls that are not ours are left alone.
- **Uploads are bounded (HP-1470-01).** Nothing is deleted for being old — that
  cost real plans twice — so the limit sits where a decision is being made
  anyway: an upload is refused if the store would pass 256 MB or 200 plans
  (1 GB / 1000 for attachments), or if the disk would drop below 512 MB free.
  The plan list is capped at the 60 newest and its thumbnails load lazily.
- **Picking a saved plan reads its real proportions (HP-1470-03).** The card
  waited for nothing and, when the signature for the protected url had not
  arrived yet, saved a fallback ratio — a square plan came out stretched. It now
  waits for the signature, ties the result to the dialog that asked, and the
  preview in the dialog is signed like everything else.

## v1.48.0 — 2026-07-28 (the canvas is always square)
- **A space no longer has proportions of its own.** The drawing area is a square;
  a plan image keeps its own shape and is centred inside it, so a wide plan gets
  margins above and below and a tall one gets them at the sides. There is
  nothing left to choose — the canvas orientation setting for hand-drawn spaces
  is gone with it.
- **Existing plans are migrated once, on upgrade.** Nothing about a drawing
  changes: the box is padded out to a square and every coordinate is
  re-expressed against it — rooms, doors and windows, decor, marker positions
  and the saved viewport. Angles, room proportions and relative positions are
  preserved exactly. For a tall plan the scale in centimetres per grid cell is
  adjusted along with it, because the grid is tied to the width; without that a
  wall would silently measure less than it does.

## v1.47.0 — 2026-07-28 (pick a plan you already uploaded)
- **The space dialog can now show the plans stored on the server.** Detaching a
  plan keeps the image on disk — that has been the rule since v1.46.4, but until
  now the only way back was to find the original file on your computer and
  upload it again. "Already uploaded" lists what is there, with a thumbnail, the
  file size and which space uses it. One click attaches it; the aspect ratio is
  read from the image, exactly as on upload.
- **And it is where you delete one.** A plan file is never removed automatically
  — not for being detached, not for being old — which is only a sensible policy
  if you can see what is being kept and get rid of it deliberately. The trash
  button does that, and refuses while a space still uses the plan: the answer to
  "may this go" comes from the stored configuration, not from the browser.
- Documentation caught up with the code: several comments still described the
  age-based collection that v1.46.6 removed.

## v1.46.6 — 2026-07-28 (the detach promise, actually kept this time)
- **Switching a space to "draw" no longer deletes its image.** v1.46.4 and
  v1.46.5 said it did not, and the scheduled cleanup indeed left detached plans
  alone — but the save itself deleted the file the moment the reference was
  cleared, before any of those guards were reached. The cause: a file that left
  the configuration was called "superseded", and from that difference alone
  replacing a plan, detaching one and deleting its space are indistinguishable.
  Only the first is a deletion anybody asked for. The transition is now
  classified by the space that owned the file, and the same distinction applies
  to attachments: dropping one from a device that still exists removes it,
  deleting the device keeps its manuals.
- **A plan whose space was deleted is kept**, rather than the thirty days
  v1.46.5 promised — thirty days measured from the file's age is meaningless
  anyway, since it was usually uploaded months earlier.
- **Nothing is deleted for being old any more**, except a per-dialog staging
  folder. The rule that aged out "rejected uploads" turned out to race a retry:
  the cleanup removed the file from a failed save while the next attempt was
  committing a reference to it. A rule that can delete a file somebody is about
  to point at is not worth the disk it reclaims. Files therefore go when an
  action says so, and otherwise stay.

## v1.46.5 — 2026-07-28 (audit of every automatic deletion)
- **A detached plan is never deleted, at any age.** v1.46.4 gave it a month;
  this makes it permanent and writes the reason down where the next change will
  see it. The rule, now in docs/SCOPE.md: the component may delete a file only
  when a user action says so — replacing a plan, removing an attachment,
  deleting a device. "Nothing points at this any more" is not such an action.
  The errors are not symmetrical: wasted disk is visible, cheap and reversible;
  a deleted file is none of those.
- **`houseplan/files/cleanup` no longer takes a folder on the client's word.**
  After a device is rebound its files are copied to the new id and the old
  folder is dropped — with `rmtree`, on whatever id the card sent. Two ways that
  ends badly: a partial copy leaves some urls still pointing into that folder
  (the migration deliberately does not rewrite those, so they were live links to
  files being deleted), and a wrong or stale id from any client would destroy a
  live device's manuals. The server now checks the stored configuration itself,
  under the config lock, and removes only files nothing references.
- **A plan of a space that was deleted waits thirty days instead of an hour.**
  Deleting a space is deliberate, but an hour is a short window in which to
  notice it was a misclick.

## v1.46.4 — 2026-07-28 (data loss: detached plans were collected as garbage)
- **A plan you detach is no longer deleted an hour later.** Switching a space to
  "draw" clears the reference and, as the editor has always said, leaves the
  image on disk so you can put it back. The collection added in v1.46.0 did not
  make that distinction: it treated "nothing points at this right now" as
  abandoned and applied a one-hour rule. On the author's own instance the
  scheduled pass then removed two floor plans that had been detached weeks
  earlier, with no way to get them back. If you have detached a plan since
  v1.46.0 and your instance restarted or ran for a day, check
  `config/houseplan/plans/` before updating anything else — and please report it
  in the Telegram chat if a file is missing.
  The rule now: **a commit still removes exactly what it replaced**, because
  that it knows for certain. Beyond that the question is whether "unreferenced"
  means "abandoned", and the answer depends on the case. A space with no plan at
  all has had one detached and may want it back — its files are never collected.
  A space that does have a plan can only be holding rejected uploads of its own,
  so those still go after an hour. Attachments outside a per-dialog staging
  folder wait a month; a staging folder, which by construction only ever holds
  an upload from a dialog that was never saved, keeps the one-hour rule.

## v1.46.3 — 2026-07-28 (re-check of v1.46.2: HP-1462-01)
- **The cleanup at startup now actually cleans up.** It looked its own runtime
  data up by domain, and during startup Home Assistant does not yet consider
  the integration loaded — so the lookup came back empty and the pass quietly
  degraded to removing half-finished transfers, leaving the real work to a timer
  24 hours away. Restart more often than that and it never ran at all. It uses
  the object it was given at startup now.
- **The test that was supposed to prove this was passing for the wrong
  reason.** It created the stray files *before* saving the configuration — and
  saving collects too, so everything was already gone by the time the restart
  happened. Rewritten to seed after the save, plus a second test that fires the
  scheduled timer on its own, and a third that runs a restart and a save at the
  same time and asserts the accepted configuration never points at a file the
  cleanup removed.

## v1.46.2 — 2026-07-28 (re-check of v1.46.1: HP-1461-01, -02)
- **A file nobody ended up using is now cleaned up even if nothing is ever
  saved again (HP-1461-01).** Collection is tied to a configuration write,
  which is right for what a write supersedes but leaves a gap: cancel a dialog
  after the file has already uploaded, lose the connection just after, or call
  the upload API directly, and nothing references the file and no future write
  notices it. The daily sweep added in v1.46.1 only removed half-finished
  transfers, so the promise that a cancelled attachment disappears after an hour
  did not hold on an instance nobody edits. The sweep now compares against the
  stored configuration — under the same lock a write uses — and collects aged
  unreferenced attachments and plans as well.
- **A drag is no longer undone by someone else's move (HP-1461-02).** When the
  full card learned to follow position changes in v1.46.1, it protected the
  positions you had moved but not yet sent — except it read that list *after*
  flushing the pending write, and flushing empties it first. In a real drag,
  where a write is already scheduled, the list was therefore empty and the
  server's older position was painted over your move. The card now takes the
  snapshot before flushing and also holds on to positions that are sent but not
  yet acknowledged: until the server confirms a position, the card that moved it
  is the authority on it.
- Two tests grew up to their docstrings: the upload test now actually cancels
  the request task instead of only exercising error paths, and the position-sync
  smoke schedules a real debounced write and delays it, which is the ordering
  that lost the drag.

## v1.46.1 — 2026-07-28 (re-check of v1.46.0: HP-1460-01 … -03)
- **Two uploads of the same file name can no longer collide (HP-1460-01).**
  v1.46.0 stopped overwriting attachments, but choosing a free name and taking
  it were two steps: two uploads racing between them agreed on the same name,
  both reported success, and one set of bytes replaced the other. The name is
  now claimed atomically as it is chosen — twenty simultaneous uploads of
  `manual.pdf` produce twenty files. The same helper is used when rebinding
  moves files, which had the same gap.
  Also fixed there: a name at the length limit lost its extension, and the
  collision suffix pushed it past the limit, so the attachment was stored under
  a name the server would not serve back — a permanent 404 on a file the UI
  reported as attached.
- **An interrupted upload no longer leaves a temporary file forever
  (HP-1460-02).** Cleanup ran in an `except Exception`, which a cancelled
  request walks straight past, and the collector only ever looks inside marker
  folders — so an aborted transfer left a `.upload-*` in place with nothing able
  to remove it. Every exit path now cleans up, a request carrying two files is
  refused outright, and abandoned temporaries are swept at startup and daily.
  Uploads also write in 1 MB batches instead of one disk task per 64 KB.
- **Two full cards side by side keep the same positions (HP-1460-03).** v1.46.0
  taught the static card to follow position changes and left the full one
  behind, so dragging an icon in one window did not move it in another until a
  reload. It follows now, without disturbing a drag of its own: a revision
  arriving mid-drag is merged rather than applied over the top, and a card does
  not re-read what it just wrote itself.

## v1.46.0 — 2026-07-28 (full external audit of v1.45.4: HP-1454-01 … -10)

**Security**

- **An uploaded SVG plan is no longer a live document of your Home Assistant
  origin (HP-1454-01, high — release blocker).** Inside the card a plan is
  referenced by `<image>`, where scripts never run; but the same url opened
  directly became a top-level document of HA's own origin, and a `<script>` in
  it could read the session's `localStorage` and call the API. Uploading needs
  write access, which by default every authenticated user has, and a signed url
  is easy to hand to an administrator. Plan responses for SVG now carry a
  `sandbox` Content-Security-Policy, which drops the document into an opaque
  origin. Only SVG gets it — a CSP on a PDF can break the browser's built-in
  viewer, and a raster image cannot execute anything. Nothing changes for
  existing plans: the card renders them exactly as before.

**Data integrity**

- **A manual attached to a device no longer overwrites the previous one
  (HP-1454-02).** The upload wrote straight to `<marker>/<filename>`, outside
  the configuration transaction: cancelling the dialog, or a rejected save, left
  the stored url serving the new bytes. And every new icon uploaded into one
  shared folder, so two of them attaching `manual.pdf` ended up pointing at the
  same physical file. Uploads now take a free name and never overwrite, a new
  icon gets its own staging folder whose files move to the real icon when the
  save is accepted, and an upload nobody saved is collected an hour later. The
  name a collision falls back to changed from `manual (2).pdf` to `manual-2.pdf`
  — the old one was sanitised on the way back in, so a renamed attachment was
  written and then never served (found by the new test, and it applied to
  rebind collisions before this release too).
- **Two quick edits can no longer lose the second one (HP-1454-03).** The
  debounce spaced out the starts of a save, not the saves themselves. If one
  took longer than half a second — a busy instance, a slow link — the next edit
  went out with the same revision, the server accepted the first and rejected
  the second, and the conflict handler reloaded the server copy over the local
  one. The edit was gone, with a message blaming another window when there was
  none. Writes are now serialized: one at a time, each carrying the revision the
  previous one returned.

**Correctness and limits**

- **Open boundaries follow the geometry again (HP-1454-04).** Their cache was
  keyed on room ids and links only, so changing a space's aspect ratio or
  dragging a vertex left the open boundaries — and the light spilling through
  them — at their old coordinates until a reload. The cache is now keyed on the
  rendered model itself, which is exactly what it is computed from.
- **The configuration can no longer be made arbitrarily heavy (HP-1454-05).**
  The outer collections were capped; the ones inside them were not. A polygon
  with 150 000 points, or a list of 100 000 device ids, validated fine and then
  made every render walk it. There are now limits on polygon vertices, open-to
  links, controls, attachments, text and url lengths, plus a cap on the whole
  serialized configuration. The obsolete `segments` field is dropped by the
  server instead of trusting the card to strip it.
- **Large files stream instead of being held in memory (HP-1454-06).** A 50 MB
  manual was read whole into memory on the way in and again on the way out; a
  couple of parallel downloads were real pressure on a small Home Assistant
  host. Uploads stream to a temporary file, downloads stream from disk.

**Consistency**

- **The static space card honours per-room fill settings (HP-1454-07).** It
  builds its model with a different function, and room settings were not carried
  into it, so a room you had set to "no fill" was still painted.
- **Moving an icon updates the static card immediately (HP-1454-08).** Layout is
  separate state with no revision and no event: a drag on the full card left a
  static card next to it showing the old position until the configuration
  changed or the page was reloaded. Layout writes now keep a revision, return
  it, and announce themselves — which also makes the optimistic locking on a
  wholesale layout write mean something, since a point-wise write used to reset
  the counter.
- **A repair warning about a missing plan disappears with its space
  (HP-1454-09).** The cleanup only looked at spaces that still exist, so
  deleting or renaming one left its warning in Repairs with nothing able to
  clear it.
- Build chain: `serialize-javascript` pinned past two advisories (HP-1454-10).
  Not reachable at runtime and production dependencies were already clean, but
  it is one line.

## v1.45.4 — 2026-07-28 (review of v1.45.3: R5-1, R5-2)
- **A partly successful signing answer no longer skips the backoff (R5-1).**
  The backend signs each path independently: one it cannot sign is logged,
  skipped, and the call still succeeds with the remaining urls. The card took
  any successful call as "the whole batch is done", cleared the backoff for
  every path in it, and then wrote only the urls that came back — so a path the
  backend kept skipping was requested again on every single render, which is
  exactly the amplification v1.45.2 added the backoff to prevent. A path is now
  counted as signed only if the answer actually carries a url for it; the rest
  back off individually, keys nobody asked for are ignored, and a re-render is
  only triggered when at least one new signature arrived.
- **The status snapshot no longer contradicts the repository (R5-2).** It still
  described `main` as carrying releases up to v1.40.1 and quoted test counts
  from several releases back, while the version line right beside them was kept
  current — a maintainer or an agent reading it for handoff got a wrong branch
  model and a smaller picture of the coverage than exists. The branch roles are
  described accurately, and the counts are gone: `npm run inventory` prints them
  from the tree, so there is nothing left to go stale.

## v1.45.3 — 2026-07-27
- **"Value instead of an icon" could not be saved (issue #3).** The option was
  added to the device editor in v1.26.0, but the server-side schema only ever
  accepted `badge`, `ripple` and `icon_ripple`. Choosing it produced
  `not a valid value for dictionary value @ data['config']['markers'][n]['display']`
  — and because a single rejected marker fails the whole configuration write,
  the plan could not be saved at all until the setting was undone. Thanks to
  @RemyRoux for the report and the exact error text.
- **The option lists now live in one place and are checked across languages.**
  `DISPLAY_MODES`, `TAP_ACTIONS`, `SPACE_FILL_MODES` and `ROOM_FILL_MODES` are
  exported from the card and read by a backend test that asserts the schema
  accepts every value a user can actually pick. Adding an option to an editor
  and forgetting the schema now fails the test suite instead of surfacing
  through somebody's error message.

## v1.45.2 — 2026-07-27 (hardening from the v1.45.1 review: R4-1, R4-2)
- **A failed cleanup no longer reports an accepted save as an error (R4-1).**
  Collecting superseded plan files runs after the configuration is already
  stored, but an error while listing the directory — it can vanish or turn
  unreadable between the check and the walk — propagated out of `config/set`.
  The client then saw a failure for a revision the server had committed, and its
  retry came back as a conflict. The collector now reports "nothing collected"
  instead of raising, and `config/set` logs and proceeds: the event fires and
  the new revision is returned.
- **One signing request per url instead of one per render (R4-2).** The pending
  set was cleared when the batch went out rather than when it came back, so
  while a `content/sign` call was in flight every re-render queued another one —
  six calls where one was needed, and far worse on a socket that is slow rather
  than merely busy. Queued and in-flight are now separate states, a failure
  backs off (2 s doubling to 60 s) instead of retrying on the next frame, and a
  request that never settles stops blocking retries after 15 s. A late answer
  arriving after the card was torn down no longer triggers a render.
- Tests: eight unit tests for the signer with hand-settled promises (four fail
  on v1.45.1), a backend test asserting a broken collector still yields a
  successful save with a usable revision, and the pure-collector test extended
  to a disappearing directory.

## v1.45.1 — 2026-07-27 (follow-up review of v1.45.0: R3-1, R3-2)
- **Collecting old plan files moved into the config transaction (R3-1, high).**
  v1.45.0 made the upload safe but handed the deletion to the client: after a
  successful save the card asked the backend to remove everything except the
  file it had just committed. Two open editors could not be ordered — a delayed
  request from one client deleted the plan the other had just saved, and the
  accepted configuration was left pointing at nothing, which is the exact damage
  copy-on-write was added to prevent. The `houseplan/plan/cleanup` command is
  gone. `config/set` now collects inside its own write lock, comparing the
  configuration it replaced with the one it accepted: a file the old revision
  referenced and the new one does not is removed, and any other unreferenced
  upload is left alone until it is an hour old, because a fresh one may belong
  to a transaction that has not committed yet.
- **The static space card shows its plan background again (R3-2).** It signed
  the url and then threw the result away — `getCardSize()` mutated a throwaway
  model while `render()` rebuilt its own from the config — so the `<image>` kept
  requesting the protected path and got a 401 on every render. Both cards now
  share one signer, which also gives the static card the batching, the
  expiry handling and the periodic re-signing the main card already had. Its
  pending set is released in `finally`, so a single failed request no longer
  wedges a url for the life of the page.
- New tests: five backend cases for the two-client interleavings from the report
  (late commit, uncommitted upload, aged orphan, foreign files, rejected save),
  the collector extracted to a pure module and unit-tested, and
  `smoke_space_card_bg` for the signed background — it fails on v1.45.0 with the
  raw url in the DOM.

## v1.45.0 — 2026-07-27 (external review of v1.44.8: R2-1, R2-2, R2-3)
- **A rejected save can no longer damage a working plan (R2-1, high).** The
  plan file was written to its final name — deleting the previous extension on
  the way — *before* the revision-checked config write. If that write was then
  rejected (revision conflict, validation, lost connection), the live plan had
  already been replaced, or the stored config was left pointing at a file that
  no longer existed. Uploads now go to a versioned name
  (`<space>.<token>.<ext>`) and nothing is deleted; the card asks the backend to
  drop the superseded files only after the config write is accepted. A crash in
  between leaves one orphan, which the next successful upload collects.
- **Signed urls no longer expire for good on long-lived screens (R2-2).** The
  backend signs at most 200 paths per request and silently ignores the rest,
  while the card sent its whole cache in one call and treated any cached entry
  as valid forever. Past 200 attachments the later ones stopped being refreshed
  and, 24 hours in, quietly broke. Requests are now batched to the shared limit,
  entries carry their age (aging urls keep working while a replacement is
  fetched, expired ones are never served), and the cache is pruned to the urls
  the current config still references.
- **Room climate is computed once per update instead of once per room (R2-3).**
  Each room asked for temperature and humidity separately, and every ask
  rescanned the entire entity registry: with 60 rooms and 2000 entities that is
  ~120 traversals per render, enough to spend a whole frame on metadata that had
  not changed. One pass now builds a map for all areas, keyed on the Home
  Assistant snapshot, so fresh states are always observed while unrelated
  re-renders cost nothing. Measured in the smoke: 133 registry scans per update
  before, 2 after — and no longer growing with the number of rooms.
- `smoke_ux_fixes` wrote its screenshot to a hard-coded `/tmp` path and could
  not run on Windows; it uses the OS temp directory now.
- New tests: `smoke_plan_upload_reject` (cleanup happens only after an accepted
  save), `smoke_sign_cap` (201 urls, batching, pruning, expiry),
  `smoke_climate_once` (scan count does not grow with rooms), plus backend
  coverage for the versioned plan names and unit tests for the new helpers.

## v1.44.8 — 2026-07-27
- **An uploaded plan is actually attached to the space.** `_saveSpaceDialog`
  held a reference to the space object across the `await` that uploads the
  image. Every `houseplan_config_updated` event runs `_reloadConfigOnly()`,
  which *replaces* `_serverCfg` — so the reference became an orphan and
  `plan_url`, `aspect`, the title and all display settings were written into a
  detached object while the save shipped the untouched config. The file landed
  on disk, the plan never appeared, and re-saving could not help. Creating a
  space in that window lost the space entirely.
  The upload now happens *before* the config is touched, and nothing is held
  across an await.
- **`_saveConfigNow` marks the write in flight** (`_cfgWriting`), like the
  debounced writer already did, so a remote revision arriving mid-save defers
  its reload instead of replacing the config underneath it (audit L2 extended
  to this path).
- Regression test `demo/smoke_plan_upload_race.mjs` fails on v1.44.7 and passes
  here.

## v1.44.7 — 2026-07-27
- **Plan backgrounds are visible again (regression from v1.44.5).** Since the
  content endpoint requires authentication, the card asks the backend to sign
  the plan's url — but the signing happened inside the *memoized* space model,
  which is cached on the config fingerprint. The unsigned url froze in that
  cache, so the signature never reached the `<image>` element and the plan never
  loaded. The url is now resolved at render time, outside the cache. (PDF links
  were unaffected — they already resolved at render time.)
- **No more "failed login attempt" from your own IP.** While the plan was
  broken the browser kept requesting the unsigned path, which returns 401 and
  makes Home Assistant raise a login-attempt warning for the viewer's own
  address. The card now renders nothing until the signature is in hand, so an
  unsigned request is never made.
- **Long-lived screens no longer blink.** The 12-hour re-signing used to drop
  every signature and wait for new ones; it now keeps the current urls until the
  replacements arrive, so a wall tablet never shows an empty plan.
- Regression test `demo/smoke_plan_signed.mjs` fails on v1.44.6 and passes here.

## v1.44.6 — 2026-07-27
- **Only room *air* counts as room climate.** After v1.44.5 started reading the
  area registry instead of the visible icons, every hidden temperature entity in
  the area became a candidate — including ones that measure something other than
  the air. Three guards now run before averaging: entities marked
  diagnostic/config are skipped, entities from curated-out integrations are
  skipped, and entity ids naming a non-air medium are skipped
  (`water`, `coolant`, `flow_temp`, `return_temp`, `target`, `setpoint`, `chip`,
  `cpu`, `processor`, `board`, `device_temp`, `batter`, `freezer`, `fridge`,
  `oven`, `kettle`, `boiler`).
  On a live 60-area install this removed four real false positives: a NAS
  processor temperature, the water in a smart kettle, a 90 °C sauna heater and a
  virtual `better_thermostat` duplicating the real sensor.
- **New icon rules:** kettles/thermopots get `mdi:kettle`, saunas
  (`sauna`, `harvia`, `парная`) get `mdi:hot-tub` — previously both fell through
  to the generic thermometer rule, which is also what made them count as room
  climate.

## v1.44.5 — 2026-07-27
- **Room climate now counts every sensor in the area**, including devices that
  are not placed on the plan (hidden by curation or by you). Previously the
  average was taken over the visible icons only, so hiding a thermometer
  silently removed it from the room card, the tooltip and the temperature fill.
  Curation still applies (fridges, TRVs and chip-temperature plugs stay out),
  and an explicit per-room source still wins.
- The room tooltip no longer says "open the area" — clicking a room stopped
  navigating in v1.40.1; the link icon on the room card does that.


## v1.44.4 — 2026-07-27 (audit follow-up: B2, B5, L4)
- **One authorization policy (B2).** The HTTP upload view still failed **open**
  when the config entry was unavailable while the WebSocket path failed closed —
  the two had drifted apart. Both now call the same `may_write` helper, which
  denies non-admins whenever the policy cannot be read.
- **NaN/Infinity refused on every coordinate (B5).** The finite-number check
  guarded only layout positions; room rects, polygon vertices, `view_box` and
  opening coordinates accepted `"NaN"`, which serializes to `null` and corrupts
  the stored geometry permanently. The `MAX_OPENINGS` cap was defined but never
  wired in — the openings list was unbounded.
- **Drag hardening (L4 sub-item).** The tolerant `setPointerCapture` wrapper is
  now used by every drag pipeline (device, label, resize), not just openings —
  an inactive pointer id could kill a drag outright. Decor shapes gained a
  bounds clamp: they can no longer be dragged far outside the plan and saved
  there.

## v1.44.3 — 2026-07-27 (fix: plans and manuals load again)
- **The authenticated content endpoint had no working browser path.** v1.43.0
  closed the security hole correctly, but Home Assistant authenticates HTTP
  requests by a Bearer header or an `authSig` signed path — and an SVG
  `<image href>` or a plain `<a href>` sends neither. Plan backgrounds and PDF
  links returned **401** on a real dashboard (reproduced live before the fix).
  The card now asks the backend to sign what it displays
  (`houseplan/content/sign`, 24 h, bound to the session's refresh token, only
  for our own endpoint), re-renders when signatures arrive, and refreshes them
  every 12 hours so wall tablets keep working. A backend test fetches a signed
  url **without** an Authorization header and asserts 200, and 401 without the
  signature.


> 🇷🇺 Русская версия: [CHANGELOG.ru.md](CHANGELOG.ru.md) (записи с v1.42.0).

## v1.44.2 — 2026-07-27 (external code review: CR-1…CR-3)

A second, adversarial review (of v1.44.0) produced three findings; all are
addressed.

- **The lock invariant is now precise and enforced (CR-1).** The reviewer was
  right that "locks can never be actuated from the plan" was too absolute a
  claim: the door card's Unlock button does call the service. That button is a
  deliberate product decision, so the invariant is restated where it belongs
  ("never by an accidental tap; exactly one labeled surface"), unlocking now
  **asks for confirmation**, and a new smoke exercises all five actuation paths
  to prove icons, `controls[]` and the device card still refuse locks outright.
- **Attachment migration became transactional (CR-2).** Rebinding a marker used
  to MOVE its files before the revision-checked config save — if that save was
  rejected, the stored config kept the old urls while the files had already
  left. Now the server **copies**, the config is committed, and only then the
  old folder is removed (`houseplan/files/cleanup`).
- **Failed or partial migrations no longer rewrite urls (CR-3).** The copy
  reports an exact `{source: written}` mapping; only confirmed copies are
  rewritten, name collisions get a unique name instead of silently linking a
  pre-existing file, and a failed migration surfaces as a toast with the links
  left pointing at the still-existing originals.

## v1.44.1 — 2026-07-27
- Added the community chat everywhere users look: **https://t.me/ha_houseplan**
  (badge and header line in both READMEs, a "Getting help" section, the issue
  template contact links, CONTRIBUTING, STATUS and SCOPE).

## v1.44.0 — 2026-07-27 (user feedback: control first)

- **The device card is now a control surface.** It opens with the device's
  controllable entities: lights, switches and fans toggle straight from the
  card with finger-sized buttons, covers/locks/climate open Home Assistant's
  own more-info. Model, links and PDF manuals moved below — on a wall tablet
  this card is for running the home, not for reading documentation (field
  report). Config and diagnostic entities are not listed; locks still never
  toggle from a card tap.
- **"This device is a light source"** — a new per-device flag. A smart switch
  driving ordinary (dumb) fixtures now casts a glow in the "Light sources"
  fill without inventing a light-group helper: the glow follows the switch, or
  the lights bound under "Controls light sources" when they are set.

## v1.43.3 — 2026-07-27 (user feedback: discoverability and touch)

- **Room settings were unfindable.** The gear added in v1.42.0 lived inside the
  room label at 0.9em of its font and 60% opacity — a few pale pixels on a
  normal plan. It is now a pill button "⚙ Room" of a fixed, readable size that
  does not shrink with the card font, and it appears on **unnamed rooms too**
  (that is where you name them). This also unblocks the font-size sliders,
  which nobody could reach.
- **Metrics line enlarged** from 0.62 to 0.75 of the room name — the reporter
  could scale the name but the sensor line stayed unreadable on a tablet. The
  per-room and per-space multipliers still apply on top.
- **Touch tooltips, take two.** The `(hover: none)` guard was not enough: some
  devices, skins, styluses and paired mice report `hover: hover`, so tips still
  stuck under the finger. The card now also latches on the first touch/pen
  pointer event and drops any open tooltip on touch.

## v1.43.2 — 2026-07-27 (external audit: the test layer)

- **The smoke suite can finally fail (T1).** All 48 headless-browser smokes used
  to print booleans and exit 0 — a regression was visible in their own output
  and still reported success. `demo/serve.mjs` now exports `check`/`checkAll`/
  `finish`: every fact is asserted by name, mismatches and uncaught exceptions
  inside the card set a non-zero exit code. Verified by deliberately breaking
  the kiosk editor guard: the matching smoke went red.
- **The suite runs in CI (T2)** as a `smoke` job gated on `frontend`, against a
  freshly built bundle (the committed `demo/srv/assets` copy is a snapshot and
  would have tested stale code), uploading per-file logs on failure.
- **`docs/TESTING.md` reconciled (T3).** `[auto]` now means "a named check
  exists that fails when this breaks", and each such line names it; 72 lines
  whose automation was aspirational are honestly marked `[manual]`. Two
  long-standing contradictions fixed: the "ZERO edit buttons in View" line
  (wrong since v1.30.1) and the opening-click line (true again since v1.43.1).
- Three smokes carried expectations that predate v1.39.0/v1.25 and quietly
  described old behaviour; they now test the current contract.

## v1.43.1 — 2026-07-27 (external audit: P1 fixes)

- **Render cost (L1).** Home Assistant replaces `hass` on every state change in
  the home, and each of those renders recomputed the whole plan geometry —
  `_openPairs()` ran once per room (O(rooms³) collinear-overlap math) and the
  space model was rebuilt twice. Both are now memoized on the config's
  structural fingerprint and hoisted out of the per-room loop; cache
  invalidation happens synchronously at mutation time, not inside the debounce.
- **Opening tap vs drag (L4).** Dragging a door/window had no movement
  threshold, so any pointer jitter counted as a drag: the properties dialog
  never opened and an unchanged config was written (which then fed the L2 race).
  Now the same 3 px threshold as every other drag pipeline, and the write only
  happens when the geometry actually changed.
- **Concave rooms (G2).** Containment used the arithmetic mean of the vertices
  as an "interior point" — which lies OUTSIDE U- and L-shaped rooms, so island
  rooms in them were rejected as overlaps and their holes never rendered. A
  real interior point is computed instead (`interiorPoint`).
- **Wall dedup (G3).** `segKey` ordered endpoints by raw floats but printed
  rounded ones, so one shared wall could produce two keys and be drawn twice.
  Rounds first, then orders.
- **Backend hardening (B2–B5).** The write-authorization check now fails
  **closed** when the config entry is unavailable (it used to allow writes
  during a reload); `layout/set` supports `expected_rev` and conflicts like the
  config store; a `config/set` without `expected_rev` over a non-empty store
  logs a warning; coordinates reject NaN/Infinity, and spaces/rooms/markers/
  decor/layout have generous size caps.

## v1.43.0 — 2026-07-27 (external audit: P0 fixes)

An external code audit of v1.41.1 found four critical issues. All four are fixed
and covered by regression tests.

- **Silent data loss on save (L2).** A debounced config write read the config at
  fire time, so a `houseplan_config_updated` event arriving in between replaced
  it and the user's edit vanished with no error — reproducible in a single tab.
  The debounce now supports `flush()`/`pending()`, a reload flushes the pending
  write first and defers while a write is in flight, and a failed reload finally
  reports instead of staying silent.
- **Split corrupted room geometry (G1).** A cut starting and ending on the SAME
  wall (carving a niche — a natural action) produced two overlapping,
  self-intersecting rooms whose areas summed to twice the original, and the
  overlap guard did not catch it. Same-edge cuts now carve the niche correctly,
  and a partition invariant (parts must sum to the original) rejects anything
  else.
- **Plans and uploaded files were served without authentication (B1).** Anyone
  who could reach the HA endpoint could fetch floor plans and attached manuals
  without logging in. They are now served by an authenticated view; stored
  legacy URLs are rewritten on read, so nothing breaks. **The old public paths
  disappear after a Home Assistant restart.**
- **Dialogs could resurrect and blank the card (L3).** Closing a dialog while
  its save was in flight, on a failed save, spread `null` into a truthy husk;
  the renderer then threw and the card went blank until reload. Guarded in all
  four save routines; the error toast still fires.

## v1.42.2 — 2026-07-26
- Touch devices no longer pop hover tooltips on every tap (field feedback:
  "extra labels appear and get in the way on a tablet"). Hover tooltips are
  desktop-only now; on touch the same data lives in room cards and the
  long-press device card.

## v1.42.1 — 2026-07-26 (room-card font sizes)
- Closing the "can't change the font size" feedback: **three sliders**.
  Space settings gained a base room-card font size for the whole space;
  Room settings gained independent sizes for the room NAME and the METRICS
  line (50–300% each). Effects multiply — and stack with the card's corner
  resize and the kiosk per-screen multiplier as before.
- Both dialogs show a **live sample card** that follows the sliders as you
  drag them.

## v1.42.0 — 2026-07-26 (room settings — the third tier)
- **Settings now have four tiers**: global → space → room → device; the more
  specific tier overrides the more general one (owner's principle, fixed in
  ARCHITECTURE). This release adds the ROOM tier.
- Every room card in the Plan editor gained a **gear**: rename the room,
  change its HA area, override the **fill type** for this room only (works
  in glow spaces too — 'none' pulls the room out of the darkness), and pick
  an explicit **temperature / humidity source** — any HA device or entity —
  instead of the default room average. The source feeds the room card, the
  tooltip and the temperature fill, and works for rooms without an HA area
  (the user-feedback case: a custom template sensor bound to a room).
- The same settings section appears in the room dialog right after closing a
  contour.

## v1.41.2 — 2026-07-26
- Fixed attached PDF manuals breaking after a marker is rebound to another
  device: the id changes, but the uploaded files stayed in the OLD id's
  folder — orphaned and eventually lost (that is exactly how the sauna
  heater's manuals died). Rebinding now moves the files server-side
  (`houseplan/files/migrate`) and rewrites the attached urls.

## v1.41.1 — 2026-07-24 (docs)
- README (en/ru) reworked for discoverability: keyword-rich hero ("interactive
  floor plan card for Home Assistant"), badges, a feature-highlights list
  covering glow, controls, kiosk, virtual walls and room cards; the kiosk
  recipe moved next to Installation. Demo GIF slot ready for the new capture.

## v1.41.0 — 2026-07-24 (kiosk mode for wall devices)
- New card option **`kiosk: true`** (also in the GUI editor): the full View
  experience — live states, glow, lamp taps, info cards, locks — with no
  header and no editors at all, sized for a wall tablet or TV.
- **Swipe** left/right switches spaces at 1:1 zoom (wrap-around, dots
  indicator); while zoomed the gesture pans as usual; **double tap** resets
  zoom. **`cycle: N`** auto-advances spaces every N seconds (pauses for a
  minute after any touch) — for TVs and against OLED burn-in.
- **Per-screen sizes**: long-press an empty spot (3 s) to open a popover with
  icon and room-card-font multipliers, stored in this device's localStorage —
  every tablet/TV tunes itself once.
- Recipe for a full-screen wall dashboard (panel view + kiosk-mode/companion
  settings) added to the README.

## v1.40.2 — 2026-07-24
- Default icon rules: smart speakers (Yandex/Alice stations, «колонка»,
  generic speakers) now get **mdi:speaker**; mdi:soundbar stays for actual
  soundbars. Applies where the icon rules haven't been customized.

## v1.40.1 — 2026-07-23
- Rooms are no longer clickable in View (default cursor, empty space does
  nothing). Instead the room card shows a small **open-in-new icon** after
  the name — clicking it opens the HA area. Rooms without an area (and all
  editors) have no icon.

## v1.40.0 — 2026-07-23 (smart guides)
- **Alignment helper in every editor**: while drawing an outline, a cut or a
  decor shape, and while dragging icons, room cards or decor, thin dashed
  guides appear from the nearest object sharing your X and/or Y (one per
  axis, with a marker dot at the source) — lamps line up, lines end exactly
  above the end of a parallel line. Candidates follow the context: room
  vertices and path points in the Plan editor, other icons in the Device
  editor, decor endpoints/corners plus room vertices in the Background
  editor, other room cards while dragging one.
- The cursor badge now shows **length · angle** and turns green when the
  segment's angle is a multiple of 45°. Guides are pure indication — the
  grid keeps owning the actual position.

## v1.39.0 — 2026-07-23 (lights toggle by default)
- Pure light sources — devices whose primary entity is a `light` (bulbs,
  chandeliers, night lights, light groups) — now **toggle on click by
  default**, right from auto-placement, no per-device setting needed.
  Devices where light is a side function (a kettle's backlight: its primary
  is a sensor) keep the Device-card default. An explicit per-device choice
  always wins. The device dialog shows the effective default.

## v1.38.4 — 2026-07-23
- Plan editor: the DERIVED wall segments (the markup layer's solid lines)
  are now trimmed under open boundaries as well — v1.38.3 only trimmed the
  room outlines, so the virtual wall still looked solid in the editor.
  (`cutSegments` extracted as the shared workhorse; outlineWithout reuses it.)

## v1.38.3 — 2026-07-23
- The Plan editor now shows open boundaries as a true dash as well: the blue
  markup outlines are trimmed under the open stretches (rooms picked for
  merge/split keep their full amber highlight).

## v1.38.2 — 2026-07-23
- The card now **remembers where you were**: the selected space and the active
  editor survive navigation and closing the tab (localStorage; edit modes are
  restored for admins only). A `#space=` deep link still wins over the saved
  space. This reverses the earlier "always start in View" rule — the owner's
  call.

## v1.38.1 — 2026-07-23 (tap action cleanup, right-click more-info)
- The per-device action is now one of three: **Device card** (renamed from
  "Info card", the default), HA more-info, Toggle. The confusing "As the card
  default" option is gone — along with the card editor's global tap setting
  (it is ignored if present in old configs). Explicit per-device choices are
  untouched. RU wording: «по нажатию» instead of «по тапу».
- **Right click** on a device icon in View mode always opens HA's more-info
  dialog (editors keep the native browser menu; a virtual marker without an
  entity opens its device card).

## v1.38.0 — 2026-07-23 (binding section redesign)
- The device dialog's binding section is compact now: two radio buttons —
  **Virtual device** and **Pick from the HA list** — with a **Show entities**
  checkbox (adds every entity of the devices to the list; groups and helpers
  are always listed). The searchable dropdown appears only in HA mode and
  collapses once you pick. Save is disabled until a binding is chosen.
  The binding logic itself is unchanged.

## v1.37.3 — 2026-07-23
- Open boundaries now render as a **true dash**: the rooms' solid outlines are
  trimmed under the open stretch (outlineWithout) instead of dashes being
  painted over a solid line, and the dashed layer moved **above the glow
  pools** so light never covers it.

## v1.37.2 — 2026-07-23
- Glow falloff tuned: full brightness for the inner 70% of the radius,
  gradient on the outer 30% (was 80/20).

## v1.37.1 — 2026-07-23
- Open-boundary tool polish: the cursor stays default and only turns into a
  pointer near a wall shared by two rooms; hovering previews the exact
  stretch that would become open (amber dashed) — or red solid when the
  boundary is already open and the click would close it.

## v1.37.0 — 2026-07-23 (open boundaries — virtual walls)
- Rooms divided only by zoning can now share an **open boundary**: the new
  "Open boundary" tool in the Plan editor toggles it with a click on the wall
  two rooms share. The stretch renders dashed; while the tool is active open
  boundaries highlight amber. Stored as `room.open_to` links by room id, so
  redrawing/merging neighbours doesn't break them.
- In the light-sources fill, light flows through open boundaries freely —
  transitively across the whole connected zone (kitchen ↔ living ↔ hall as
  one open space), still limited by the glow radius. Door sectors now work
  from any outer wall of the zone.

## v1.36.4 — 2026-07-23
- Glow: sharper light edge — the pool is fully lit for the inner 80% of the
  radius, the gradient falloff lives only in the outer 20%.

## v1.36.3 — 2026-07-23
- Glow: fixed dark wedges appearing INSIDE a lit room near some doorways.
  The room outline and the door sectors were subpaths of a single clip path;
  with opposite winding directions the nonzero fill rule cancelled their
  overlap. Each contour is now its own clipPath child (children always
  union), so sectors only ever ADD light.

## v1.36.2 — 2026-07-23
- **Glow radius is now per source**: every device dialog gained a "Glow
  radius" field (in your HA units; empty = the global default from general
  settings, shown as the placeholder). A kettle's night light can glow half
  a meter while the ceiling lamp floods the room. Door sectors use the same
  per-source radius.

## v1.36.1 — 2026-07-23
- Fixed tap-toggle "doing nothing" on lamps whose individual `light.*` entity
  is **hidden in the registry** (the usual setup when lamps are folded into a
  light group): the primary entity fell through to a visible config switch
  (do-not-disturb) or an identify button, and the click toggled THAT.
  Primary selection now works in tiers — domain priority beats hiddenness,
  so a hidden light still wins over a visible config switch, while visible
  entities of the same domain keep winning over hidden ones.

## v1.36.0 — 2026-07-23 (wall switches that really switch)
- Markers gained **"Controls light sources"**: bind any set of `light.*` /
  `switch.*` entities to an icon. With tap action **Toggle**, a click flips
  them all with HA-group semantics — any on → all off, all off → all on — in
  one service call. Covers stateless remotes, one-switch-many-lights and
  dumb wall switches (place a virtual marker; no HA entity needed).
- The icon mirrors its targets: on when any target is on, tinted by the first
  lit RGB light. The info card lists every target with its state. Controls
  fire only on the explicit per-marker Toggle (owner's decision); locks and
  other domains can never be group-controlled.

## v1.35.0 — 2026-07-23 (glow fill: dark house, glowing lamps)
- New fill mode **"Light sources"**: the whole house is painted with a single
  configurable darkness color, and every lit lamp casts a radial pool of light
  around itself. The pool color comes from the lamp's `rgb_color`, else its
  color temperature (blackbody conversion), else a configurable default;
  brightness scales the intensity.
- Pools are clipped by the source's room — **plus the sector through each
  doorway** (rays from the source to the door edges, out to the glow radius),
  so light spills into neighbouring rooms through doors. Entrance doors (no
  room behind) spill nothing; windows don't spill. No shadow casting: islands
  and furniture do not block light (deliberate limitation).
- The glow radius is configured in General settings in your HA unit system
  (meters or feet; stored in cm, default 3 m). The palette gained a "glow"
  group: house darkness + default light color/intensity.

## v1.34.0 — 2026-07-22 (island rooms)
- **Nested rooms are now legal**: draw a contour fully inside an existing room
  (or around one) — a column in a ring-shaped room, an inner room, a wardrobe
  island. The parent room's fill is rendered with an evenodd hole, so a ring
  paints as a ring; the island itself stays clickable and can carry its own
  area, fill and devices. Partial overlaps and duplicate outlines are still
  rejected (`roomsOverlap` reworked; `polyContainsPoly`/`islandsOf` helpers,
  unit-tested). The per-click "point inside a room" rejection is gone —
  validation happens once, when the outline closes.

## v1.33.5 — 2026-07-22
- Editor tabs got extended tooltips explaining what each editor is for (plan
  geometry vs device icons vs visual decor).

## v1.33.4 — 2026-07-22
- Editing a device no longer makes its icon jump. Changing the HA binding
  (which changes the marker id) migrates the saved position to the new id;
  changing the room within the same space keeps the icon exactly where it
  stands (previously it re-centered in the new room). Only a brand-new icon,
  or a move to a room in a different space, is centered.

## v1.33.3 — 2026-07-22
- Device dialog: when no icon is set explicitly, the icon picker no longer
  looks empty — it shows the **auto-derived icon** (from the icon rules /
  device class) as a placeholder, with an "Auto: mdi:…" hint line underneath.
  Picking an explicit icon replaces it as before; clearing returns to auto.

## v1.33.2 — 2026-07-22
- Removed the **Reset** button from the Device editor. It wiped the entire
  layout — positions of all devices, room cards and their scales across every
  space — behind a single confirm. Low value, high blast radius.

## v1.33.1 — 2026-07-22
- The dot grid is now shown in **every editor** (Plan, Devices, Background),
  not just Plan — an instant visual cue that you are editing.
- In the Background editor, rooms, devices, openings and labels fade to 35%
  opacity so the decor you are drawing stands out; decor itself stays fully
  opaque. Other modes are unaffected.

## v1.33.0 — 2026-07-22 (background editor)
- New third mode: **Background editor**. Draw purely visual decor on the plan —
  lines, rectangles, ovals and text labels that never interact with rooms,
  devices or fills. Shapes are drag-drawn with grid snap and a live preview;
  text is placed via a small dialog (size S/M/L, color; double-click to edit).
  Toolbar: Select (move, Delete key), Erase, color, three line widths and an
  optional 25% fill for rects/ovals. Esc walks back: draft → selection →
  Select tool → View.
- The decor layer renders **under rooms** (a true underlay), is visible in all
  modes and completely click-transparent outside the editor. Stored per space
  in the server config (`space.decor`, validated on the backend, shared across
  clients with the usual rev/optimistic locking).

## v1.32.1 — 2026-07-22
- Opening tool: hovering near a wall now shows a **dashed preview** of where
  the opening would land — snapped onto the wall, default door length (90 cm),
  with a center dot. No preview far from walls or over an existing opening
  (a click there edits it instead).

## v1.32.0 — 2026-07-22 (split polyline, tool cursors, Esc)
- **Split can now cut along a polyline**, not just a straight chord: start on
  a wall, click intermediate points inside the room, finish on another wall.
  The path is validated (no wall crossings, no self-intersection) and drawn
  live with vertices and a preview segment. Two clicks still work as before.
- **Tool cursors**: Merge and delete-room show a pointer; Split shows a
  pointer while picking the room, then a crosshair while cutting.
- **Esc walks back out of Merge/Split** step by step: last cut point → first
  point → room selection → back to the Draw tool. Merge: selection → tool.

## v1.31.2 — 2026-07-22
- Plan editor: the room picked with the **Merge** tool (and the room selected
  for **Split**) is highlighted amber again. The `.outlined` markup style,
  added later in the stylesheet, was silently overriding the `.picked`
  highlight at equal specificity (source-order gotcha #4 — rule order fixed
  and documented in the stylesheet).

## v1.31.1 — 2026-07-22
- Plan editor: interacting with a room card (drag, corner-resize or a plain
  click) no longer leaks into the active markup tool — previously the click
  after a resize could add an outline point, pick a merge/split room or even
  prompt to delete the room under the card.

## v1.31.0 — 2026-07-22 (room cards)
- Room labels grew into **room cards**: the name on top, and an optional
  smaller metrics line below — temperature, humidity, average Zigbee signal
  and lights, each behind its own checkbox in the space settings (all off by
  default). Lights show On/Off, or **"1 of 3"** when only part of the room is
  lit. Rooms without an HA area keep showing just the name.
- Cards are **resizable** in the Plan editor: hovering shows corner handles;
  dragging one scales the whole card uniformly (0.5×–3×). The scale is stored
  in the layout next to the card position, and dragging keeps it.
- Fixed a latent v1.25 regression: room labels were not rendered as draggable
  HTML in the Plan editor at all (only a static SVG name), so moving them was
  impossible. The Plan editor now renders real cards (name only) that can be
  dragged and resized.
- Two markup smokes (merge/split) still called a method removed in v1.25 —
  repaired.

## v1.30.4 — 2026-07-22
- **Escape now closes every dialog** (general settings, icon rules, device
  editor, space dialog, opening editor, info cards), topmost first when
  stacked. Closing the space dialog with Esc abandons a floor-import queue,
  same as its Cancel button. Esc while drawing an outline still undoes the
  last point (dialogs take priority).

## v1.30.3 — 2026-07-22
- The **General settings** (fill palette) gear in the header is now visible in
  every mode for users who can edit, not just in the Plan editor.

## v1.30.2 — 2026-07-22 (editor tabs redesign)
- Mode tabs renamed and reduced to two: **"Plan editor"** and **"Device
  editor"**. View is no longer a tab — it is the implicit default state.
- The Device editor now has its own bottom toolbar (add / show all / reset
  layout / icon rules moved out of the header), mirroring the Plan toolbar.
- Both toolbars and the active tab itself got an **X** button that closes the
  editor and returns to View. Re-clicking the active tab does nothing;
  switching Plan↔Devices is direct.

## v1.30.1 — 2026-07-22 (space gear polish)
- The gear icon next to the space name is now visible in **every mode** (not
  just Plan) for users who can edit, so space settings are always one click
  away. The "+" (add space) tab remains Plan-only.
- Fixed the gear's vertical alignment — it sat noticeably lower than the space
  name (baseline-aligned web component); tabs are now flex-centered.

## v1.30.0 — 2026-07-22 (lock action in the opening info card)
- The door/window info card (View mode) now offers an explicit **Unlock/Lock
  button** when a lock entity is bound and available. Unlock is styled red as a
  security-sensitive action; the button is disabled during locking/unlocking and
  hidden when the lock is unavailable.
- The security rule is untouched: **tapping a lock icon on the plan still never
  toggles it** — the action lives only behind a deliberate, clearly labeled
  button, same interaction contract as HA's more-info dialog.

## v1.29.0 — 2026-07-22 (the "new device" flag)
- **Devices that appear in HA after installation no longer show up silently**:
  an auto-placed device (or light group) gets a big red dot at the top-right of
  its icon. The flag is stored server-side (`settings.new_device_ids`), so every
  client sees it — and it disappears everywhere the first time someone opens
  that device's editor.
- The baseline of known devices is seeded silently on the first run after the
  update, so **existing devices never flood the plan with dots**. Hand-made
  markers (virtual/rebindings) are never flagged — the user just created them.
  (Pure `diffNewDevices`, unit-tested; backend schema for the two new settings.)

## v1.28.1 — 2026-07-22 (View-mode polish: cursors and inert openings)
- **Device icons in View no longer show the grab cursor** (drag lives in the
  Devices mode); they show a pointer — clicking still works exactly as before.
- **Doors and windows in View are pure drawings**: no grab cursor, no hover
  outline, no hit target, no click — regardless of what is bound to them.
- **The lock badge is the one exception**: when a lock is bound, the badge is
  shown and clickable in View (pointer cursor, click opens the door/lock info
  card). It stays inert in Plan so it does not fight editing.
- In Plan an opening remains fully interactive: grab cursor + hover outline,
  dragging along walls, and a click with ANY tool opens its properties dialog.

## v1.28.0 — 2026-07-21 (sub-area rooms: manual placement without an HA area; issue #3)
- **Devices can now be placed into rooms that have no Home Assistant area.**
  The marker dialog's room list includes area-less rooms (marked "no area,
  manual"); pick one and the device/virtual marker lands at its centre. The
  marker stores `room_id`, so the choice survives edits and re-opens. The
  laundry-cupboard case from issue #3: a decorative room inside a larger area
  can now hold its own door sensor and light.
- Room reference parsing extracted as pure `parseRoomRef` (`space#area` /
  `space#@roomId`), unit-tested; backend schema for `room_id`.

## v1.27.0 — 2026-07-21 (RGB light colors + alarm pulse; issue #3)
- **RGB lights show their actual color**: an "on" light with a color tints its
  bulb icon, glow and — unless a custom ripple color is set — its presence ripple.
  Brightness is deliberately ignored (a dim red bulb still reads red); off,
  white-only and unavailable lights look as before. (Pure `lightColorOf`.)
- **Emergencies pulse red**: leak / smoke / gas / CO / safety / tamper / problem
  binary sensors and sirens in `on` get a red pulsing ring over any display mode.
  `unavailable`/`unknown` never alarm — an outage is not a fire. Honours
  `prefers-reduced-motion`. (Pure `isAlarmState`.)

## v1.26.0 — 2026-07-21 (state-reflecting icons + value display; issue #3)
- **Auto icons now reflect live state**, like core HA: door/window/garage sensors
  swap open↔closed variants, locks show locked/unlocked, a bulb lights up as
  `lightbulb-on`. Conservative by design: only well-known pairs, never when the
  user picked a custom icon, and `unavailable`/`unknown` keep the base icon.
  Gated by the existing "live states" card option. (Pure `stateIcon`, unit-tested.)
- **New marker display mode "Value instead of an icon"**: the measurement itself
  (temperature °, humidity %, or any numeric state with its unit) becomes the
  marker body — the small corner badges disappear for such markers. Direct
  request from issue #3. Non-numeric entities fall back to the icon.

## v1.25.0 — 2026-07-21 (three interaction modes: View / Plan / Devices)
The approved UX redesign (docs/UX-MODES.md), confirmed by user feedback (#3):

- **View** (default, and the only mode after every load): display and device
  interaction only — tap/long-press/tooltips/pan/zoom. Nothing can be dragged or
  edited; panning may start on top of an icon and never displaces it. The header
  carries only space tabs, the counter, zoom and the mode switcher.
- **Plan**: everything about geometry and appearance — room outline/delete/merge/
  split tools, openings (placement, drag along walls, click-to-edit), room-label
  dragging, per-space gear dialog, add space, the ⚙ fill palette. Orange stage frame.
- **Devices**: marker work — icon dragging lives ONLY here, a click opens the
  editor directly; add device, show-all curation, reset layout, icon rules. Accent frame.
- The mode switcher is a segmented control shown to administrators; the standalone
  markup toggle button is gone, "drag anywhere" (v1.9) is consciously reversed,
  and the v1.23.1 view-mode opening drag/double-click moved into Plan.

## v1.24.2 — 2026-07-16 (lights fill: a color for rooms with no light sources)
- The "Fill: lights" group in General settings gained a third color — **"No light
  sources"**. Its default opacity is 0, so rooms without any lights stay unfilled
  exactly as before; give it an opacity and such rooms get their own tint,
  distinguishable from "all lights off".

## v1.24.1 — 2026-07-16 (space tab: gear instead of pencil)
- The small icon next to a space name in the tabs is now a gear (was a pencil) —
  the dialog it opens is space *settings* (plan, display, scale), not just renaming.

## v1.24.0 — 2026-07-16 (general settings: fill palette; per-space LQI toggle)
- **New "General settings" dialog** (⚙ in the header): the fill colors used by every
  space, grouped by mode — lights (on / all off), temperature (cold / comfortable /
  hot) and zigbee signal (weak / strong endpoints of the gradient). Every color has
  its **own opacity slider**; the zigbee fill interpolates between the two configured
  endpoint colors. Stored server-side in `settings.fill_colors` (defaults are not
  persisted); the static `houseplan-space-card` uses the same palette.
- **Per-space "Show zigbee signal (LQI)" toggle** in the space dialog: hides or shows
  the LQI badges next to zigbee devices (and the signal line in room tooltips) for
  that space; when never touched, the card-level `show_signal` option applies as before.
- Fill opacity is now governed by the per-color setting; the space "Opacity" slider
  keeps controlling borders and names.
- New pure helpers `fillColorsOf` / `lerpColor` / `roomFillStyle` (+4 tests: 77 → 81);
  backend schema for `fill_colors` and `show_lqi`; smoke `smoke_general_settings`.

## v1.23.2 — 2026-07-16 (manual upload limit raised to 50 MB)
- The per-file limit for attached manuals (PDF etc.) is now **50 MB** (was 25).
  The limit is still enforced while the multipart body streams in, so an oversized
  upload is cut off early rather than buffered whole; the error toast reads the
  actual limit from the server response.

## v1.23.1 — 2026-07-17 (openings: hover, drag along walls, double-click properties)
- **Hover affordance**: an accent outline hugs the opening's wall strip on hover, with a
  grab cursor — placed openings now look grabbable.
- **Drag along walls** (view mode): an opening re-snaps continuously to the nearest derived
  wall while dragged; too far from any wall → it stays put. `snapToWall` now normalizes the
  angle to [-90, 90) — two rooms share a wall with OPPOSITE edge directions, and without this
  a drag across segment boundaries flipped the hinge side back and forth. Saved on release.
- **Click / double click**: a single click still opens the status card (now via a 250 ms
  timer); a **double click opens the properties dialog** right from view mode. The markup
  "Opening" tool behaves as before. Hit zone made slightly thicker and is now a strip along
  the wall (previously it covered the whole swing square, causing accidental hovers).
- (+1 test: 76 → 77.)

## v1.23.0 — 2026-07-17 (doors & windows with live open/lock state)
Visual language after easy-floorplan (MIT); the placement model is ours.
- **New markup tool "Opening"**: click next to a wall → the opening snaps onto the nearest
  DERIVED room wall (walls have no independent existence — v1.19.0) and takes its angle, then a
  dialog asks for type (door/window), **length in real cm** (defaults: door 90, window 120 —
  the per-space scale makes this honest), an open/close sensor (door/window-class
  `binary_sensor`/`cover`, invertible) and, for doors, a **lock entity**. The opening keeps
  absolute coordinates, so editing/merging/deleting rooms never breaks it. Click an existing
  opening with the tool to edit or delete it.
- **Live rendering**: a door is a leaf hinged at the jamb with a quarter-circle swing arc that
  "draws on" (stroke-dashoffset) as it opens; a window is two casement leaves meeting in the
  middle. Открыто → the moving parts take the accent colour and animate (CSS transitions,
  `prefers-reduced-motion` honoured). No sensor → the classic static plan: doors drawn open,
  windows closed. `unavailable`/`unknown` freeze that default — an outage must not fake motion
  (pure `openingAmount`, unit-tested). Hinge side / swing side via flip toggles.
- **Locks**: a padlock badge beside the door — green closed when `locked`, orange open when
  unlocked, grey question when unknown. The lock is NEVER toggled from the plan (the card's
  standing security rule); clicking the opening or the badge shows an **info card** with both
  states.
- New pure helpers `snapToWall` (projection + wall angle over derived edges) and
  `openingAmount`; `space.openings[]` validated server-side. (+2 tests: 74 → 76.)

## v1.22.0 — 2026-07-17 (presence ripples, per-device icon size/rotation, one-click install)
Ideas borrowed from [easy-floorplan](https://github.com/nicosandller/easy-floorplan) — the visuals,
not the model.
- **Presence ripples**: `display: badge | ripple | icon_ripple` per marker, with `ripple_color`
  and `ripple_size`. Active → pulsing rings; idle → a faint dot. Gated by the pure
  `isActiveState` — independent of the card-wide live_states toggle, and `unavailable`/`unknown`
  count as idle so an outage never leaves a ring pulsing. Honours `prefers-reduced-motion`.
- **Per-device icon `size` (×0.5–3) and `angle`** — sizing now hangs off `--dev-size`, so value
  badges scale with the device.
- **One-click install badge** (My Home Assistant → HACS) in both READMEs.
- (+1 test.)

## v1.21.3 — 2026-07-16 (room labels: no text shadow)
- Room name labels no longer carry a text shadow — crisper look on both the white
  hand-drawn canvas and plan images.

## v1.21.2 — 2026-07-16 (space-dialog polish)
- The **"Scale (cm per cell)" input is compact** again — a generic `width:100%`
  dialog rule was stretching it across the row.
- **A space with no background image now gets a white "paper" canvas** instead of
  the dark stage, so hand-drawn rooms read like a floor plan on paper.

## v1.21.1 — 2026-07-16 (audit: split snaps to the wall, docs for merge/split)
- **Fix (found in audit):** Split required each click to land on a grid node, so it
  silently refused rooms whose walls are not grid-aligned (imported or older polygons)
  — the "pick a wall" toast fired no matter where you clicked. The click now snaps to
  the room's nearest wall (`closestPointOnBoundary`) instead of the grid, with the pull
  capped at ~6 grid cells so an accidental click in the middle of a room stays a miss
  rather than becoming a wall point the user never meant; `splitRoom()` still rejects
  a cut that is not a clean wall-to-wall chord. Also makes aiming easier on the fine
  (240-cell) grid.
- **Docs:** README (en + ru) now documents room Merge, Split, the drawing ruler and the
  per-space scale — these v1.18–v1.21 features were shipped without user-facing docs.
  `docs/TESTING.md` gained merge/split rows and a fresh self-run record.
- New smokes `demo/smoke_merge_split.mjs` and `smoke_split_nonsnap.mjs`;
  `closestPointOnBoundary` unit-tested. (+1 test: 72 → 73.)

## v1.21.0 — 2026-07-16 (merge and split rooms)
- **Merge** (toolbar "Merge"): click a room, then a neighbour. Only rooms that **share a wall**
  can merge — and that is decided by the result rather than a heuristic: `mergeRooms` unions the
  outlines and accepts the pair only when they collapse into ONE hole-free outline. A corner
  touch, rooms apart, or a union enclosing a hole are refused. A dialog picks which name and
  area survive; the kept room keeps its id, so its label position and devices stay put. The
  dialog warns that the other area is released.
- **Split** (toolbar "Split"): click the room, then two points on its walls — the chord cuts it
  in two, with the live ruler on the cut. **The bigger part stays the room it was** (name, area,
  devices); the smaller becomes a new room and its dialog asks for name/area. Cancelling the
  dialog leaves the room whole — the cut is applied only on confirm. Cuts that do not run
  wall-to-wall inside the room (ends off the wall, chord leaving a concave room, a chord along a
  wall) are refused.
- Boolean geometry via **polyclip-ts** (proper ESM + native types; `polygon-clipping` ships named
  types but a default-only ESM build, which breaks either tsc or the runtime). Verified against
  the real plan, where neighbouring walls overlap collinearly instead of matching exactly —
  the case a hand-rolled union gets wrong. Bundle: 151 KB → 202 KB.
- New pure helpers: `polygonArea`, `mergeRooms`, `splitRoom`. (+5 tests: 67 → 72.)

## v1.20.0 — 2026-07-16 (rooms may not overlap)
- **A click strictly inside an existing room is refused** while drawing (toast names the room).
  Being *on* a wall stays legal — neighbouring rooms share walls, and real walls overlap
  collinearly rather than match exactly, so new vertices land on existing outlines mid-span
  all the time. `pointStrictlyInside` excludes the boundary explicitly (ray casting alone is
  unreliable exactly on an edge).
- **Closing an outline that overlaps an existing room is refused** — vertex checks alone are not
  enough: an outline drawn *around* a room has every vertex outside it. The outline stays open
  so it can be corrected. Nesting one room inside another counts as an overlap.
- New pure geometry in logic.ts: `roomPoly`, `pointOnBoundary`, `pointStrictlyInside`,
  `segmentsProperlyCross` (touching/collinear is deliberately not a crossing), `roomsOverlap`
  (edge crossings + containment probe, which also catches duplicate outlines). (+4 tests: 63 → 67.)

## v1.19.0 — 2026-07-16 (a line is never a thing of its own)
**Model change.** A wall can only exist as an edge of a closed room. Consequences:
- **Walls are derived from room outlines** (`roomEdges` in logic.ts), not stored. A wall
  shared by two rooms is emitted once, so **deleting a room keeps the borders its neighbours
  still contribute** — and drops the walls nobody else uses. This falls out of the model
  instead of needing bookkeeping.
- **An abandoned outline leaves nothing behind.** Previously every click pair was written to
  `space.segments` immediately, so a contour you never closed left orphan lines on the plan.
  Now nothing is persisted until the room is saved.
- **The "Erase line" tool is gone** — there is no standalone line to erase. Mis-clicks are
  undone with Esc / Ctrl+Z as before.
- **`space.segments` is dropped on every save** (legacy configs shed it on first write).
  Validation still tolerates the field so a stale browser tab cannot fail a save; diagnostics
  no longer reports it. Lines that belonged to no room disappear on upgrade — by design.
- Dead code removed: `_addSegment`, `_removeSegmentByKey`, `_distToSeg`, `_pathSegs`, `_segKey`.
  `segKey(a, b, prec)` gained a precision argument (normalized coords need more than render
  units). (+2 tests: 61 → 63.)

## v1.18.1 — 2026-07-16 (fix: the drawing ruler was invisible)
- Fix on top of v1.18.0: the length badge never showed up while drawing. It was rendered
  inside `.devlayer`, and `.stage.markup .devlayer { display: none }` hides that whole layer
  in markup mode (so icons do not get in the way) — the badge was in the DOM but invisible.
  It now lives in its own `.measurelayer` (absolute, `pointer-events: none`), which markup
  mode does not hide. Verified visually on a real drawn segment ("3.60 m" on screen).
- Testing lesson (see docs/TESTING.md): asserting on `textContent` is not enough — a DOM
  query passes on elements hidden by an ancestor. Check `offsetParent`/rect or look at a
  screenshot.

## v1.18.0 — 2026-07-14 (live measurements while drawing rooms + per-space scale)
- **Ruler while drawing.** In room-markup "draw" mode, a badge follows the cursor showing the
  length of the current segment (last placed vertex → cursor). Units come from the HA unit
  system: metric → metres ("1.25 m"), imperial → feet+inches ("4′ 1″").
- **Per-space scale.** New "Scale (grid cell size)" field in the space dialog — cm represented
  by one grid cell (default **5 cm**, i.e. 240 cells ≈ 12 m). Stored as `space.cell_cm`; each
  plan can have its own real-world size.
- Pure helpers `segmentCm` / `formatLength` in logic.ts (unit-tested); `_fmtLen` +
  `_renderMeasureLabel` in the card; `.measurelabel` style; i18n `space.scale_label`/`scale_unit`.
  (+3 tests: 58 → 61 frontend.)

## v1.17.2 — 2026-07-11 (humidity badge: gate on the sensor, not the icon)
- Fix on top of v1.17.1: the humidity `%` badge is now shown whenever the marker's primary
  entity is a humidity sensor (`device_class: humidity`), regardless of the resolved icon.
  Previously it required the `mdi:water-percent` icon, so a humidity sensor whose name matched
  another icon rule (e.g. a "Myheat Влажность …" sensor → boiler icon) showed no value.
  Verified live (45.2 → 45%). (+1 test: 57 → 58.)

## v1.17.1 — 2026-07-11 (humidity value next to the icon, like temperature)
- **Humidity sensors now show their value (%) next to the icon**, mirroring the temperature
  badge. Any marker resolved to the humidity icon (`mdi:water-percent`) — a humidity device or a
  humidity entity placed on its own (v1.17.0) — gets an integer `%` badge and the value in its
  tooltip. New `isHumEntity`/`humFor` (diagnostic entities excluded), `DevItem.hum`, `.hval`
  badge, gated by the same "sensor values" option as temperature. (+2 tests: 55 → 57.)

## v1.17.0 — 2026-07-11 (place individual entities, not just whole devices — issue #1)
- **You can now put a single entity on the plan as its own icon** — e.g. a climate sensor
  exposes temperature AND humidity; add the device (shows temperature) and separately add the
  humidity entity as a second icon. In the "add device" dialog, start typing in the binding
  search and individual entities now appear alongside devices/helpers (surfaced only while
  searching, so the default list stays clean); the sub-label shows the domain and parent device.
- Entity markers now get a **sensible auto icon** (name rules → `device_class` → chip) instead of
  the generic shape, and a **temperature value** when the entity is a thermometer/air-monitor.
  The `entity:<eid>` binding already existed (used by helpers/light groups); this exposes it for
  any entity. (+1 test: 54 → 55.)

## v1.16.2 — 2026-07-11 (docs+log: correct card resource URL — fixes "Custom element doesn't exist")
- **Support issue #2**: users adding a Lovelace resource that points at the on-disk path
  `/custom_components/houseplan/frontend/houseplan-card.js` get a `text/plain` MIME error and
  "Custom element doesn't exist: houseplan-card" — HA does not serve `custom_components/` over
  HTTP. The integration serves the card at **`/houseplan_files/houseplan-card.js`** (verified:
  `200 text/javascript`) and auto-registers it as a Lovelace resource in storage mode.
- README (en+ru) now documents the correct URL and the common mistake, incl. a YAML-mode
  `resources:` snippet.
- On setup the integration logs (INFO) the exact served URL and, when Lovelace resources are
  YAML-managed, how to add it manually — so the fix is discoverable from the logs.

## v1.16.1 — 2026-07-08 (space-card shows room fills as configured)
- **The static `houseplan-space-card` now renders room fills exactly as configured on the
  full card** (temperature / signal / lights coloring), as a snapshot of the states passed
  in via `hass` — reverting the v1.16.0 omission. The card still does not subscribe to state
  changes itself and stays non-interactive (`pointer-events:none`); fills refresh when HA
  hands the card an updated `hass`. Added shared `areaLqi()` in devices.ts.

## v1.16.0 — 2026-07-08 (new: houseplan-space-card + deep-link)
- **New second card `custom:houseplan-space-card`** — a READ-ONLY, static schematic of a
  single space, embeddable on any dashboard. Draws the configured plan + room borders/names +
  device markers at their saved positions, with **no interactivity** (the schematic layer is
  `pointer-events:none` — no clicks/hover/tooltips/drag/more-info) and **no live states**
  (no state subscription, no status/temperature fills). A footer button opens the space in the
  full component via a **deep-link** (`#space=<id>`). Config: `space` (required), `title`,
  `show_button`, `button_label`, `button_target`, `aspect_ratio`, `icon_size`; unknown space → a
  tidy error card. GUI editor with a space dropdown from the integration config.
- **Deep-link in the full card**: on load it reads `#space=<id>` (valid id wins over
  `default_floor`) and listens to `hashchange`, without blocking manual space switching.
- **Shared rendering**: pure geometry in `space-geometry.ts` (unit-tested), the static drawer in
  `space-render.ts`, and a **module-level config cache** (`config-store.ts`, rev-keyed, seeded from
  the full card's localStorage snapshot, invalidated on `houseplan_config_updated`) so N embedded
  cards on one board share a single WS request. Both cards ship in the one bundle.
- Tests: 48 → 54 frontend (space geometry) + demo smokes `smoke_space_card` and `smoke_deeplink`.
- Note: status/temperature fills are intentionally omitted from the static card (they are live);
  it shows configured room borders/names + neutral icons. Marker/position edits reflect after the
  config event or a reload.

## v1.15.6 — 2026-07-08 (room hover also reveals the border)
- Hovering a room now **shows its outline** even when borders are turned off. The stroke
  colour (`--room-stroke`) is now always set to the room colour and only hidden via
  `--room-stroke-op` — so the existing `stroke-opacity: 1` on hover reveals a crisp border
  (previously the stroke was `transparent` when borders were off, so hover showed nothing).

## v1.15.5 — 2026-07-08 (fix: room hover was always grey even when filled)
- Room hover now **darkens the current fill** for filled rooms and only greys **unfilled**
  ones (as intended since v1.15.1). The legacy `.room.overlay:hover` / `.room.yard:hover`
  grey rules were still matching styled rooms and, being applied to `fill` directly, beat
  the `--room-fill` variable — so a temperature/light/zigbee-filled room turned grey on
  hover. Scoped those legacy rules with `:not(.styled)`; styled rooms are now governed only
  by `.styled.filled:hover` (brightness 0.78) and `.styled:not(.filled):hover` (grey).

## v1.15.4 — 2026-07-08 (fix: device icon vertical centering — proper root cause)
- **Root cause of the off-centre icon, found in the live app** (the demo stub hid it):
  HA's real `<ha-icon>` host is `display:block` with a large inherited `line-height`
  (~22 px for a ~12 px glyph), so the SVG sat ~1.8 px **below** the badge centre.
  Fix: `.dev ha-icon` is now a zero-line-height flex box — the glyph centres exactly.
- Reverted the v1.15.3 `box-sizing: border-box` (it shrank the badge by 2 px and made the
  vertical offset *more* visible — "worse"). The 1 px anchor drift is instead corrected by
  the centering margin (`-(size/2 + 1px)`), keeping the original badge size.
- Verified in the real dashboard: anchor offset 0, glyph offset 0, badge size unchanged.
- Demo `ha-icon` stub made faithful to HA (block + line-height) so `smoke_icon_center`
  now actually reproduces and guards this; the smoke also asserts glyph-in-badge centering.

## v1.15.3 — 2026-07-08 (fix: device icon 1px off its anchor point)
- Device icon badges were sitting **1 px down-and-right of their true point**: `.dev`
  used the default `content-box`, so the 1 px border made the rendered square 2 px
  wider than the width the centering margin assumed. Added `box-sizing: border-box` —
  the badge centre now lands exactly on the device coordinate (verified in the demo:
  anchor offset 1 px → 0). The glyph itself was already centred within the square.

## v1.15.2 — 2026-07-08 (fix: room average temperature counted non-thermometers)
- **Average room temperature now uses only devices the card treats as thermometers**
  (`mdi:thermometer` / `mdi:air-filter`). Previously `areaTemp` swept every device in the
  area through `tempFor`, so fridges, TRV heads and smart plugs leaked their readings into
  the average (e.g. a 8.3 °C valve/appliance temperature dragging a room down).
- **`isTempEntity` now excludes chip/diagnostic temperatures**: `*_device_temperature`
  sensors and any entity in the `config`/`diagnostic` category are no longer treated as a
  room temperature — so even a genuine thermometer no longer reports its chip temperature.
- Affects the temperature room fill and the room tooltip average. (+3 frontend tests: 46 → 48.)

## v1.15.1 — 2026-07-06 (display-settings UX round from live usage)
- **Comfort-bounds input hardening**: clearing a temperature field can no longer
  collapse a bound to 0 (`Number('') === 0` — this silently turned "comfort from
  25" into a 0–25 range after the auto-swap, showing green at 24°). Inputs now
  parse with `parseFloat` + `isFinite` guard and the save path falls back to the
  defaults for non-finite values.
- Room tooltip now shows the **average room temperature** (what the temperature
  fill actually uses — averages every thermometer in the area, including TRVs).
- **Hover no longer recolors rooms blue**: filled rooms darken their current fill
  (`brightness(0.78)`), unfilled rooms get a light grey tint.
- Fill mode selector is a **radio group** with short labels (no color legend);
  the comfort bounds sit compactly inline on the temperature row (56 px inputs).
- The space dialog is wider (500 px) — the settings no longer feel cramped.

## v1.15.0 — 2026-07-06 (temperature room fill)
- New room fill mode **"Temperature"**: light blue below the comfort range, green
  inside it, warm yellow above. The comfort bounds (default 20–25 °C) are editable
  right in the space dialog and appear only when the mode is selected; bounds
  entered in the wrong order are swapped automatically. A room's temperature is
  the average of its devices' temperature readings; rooms without a reading stay
  unfilled. (+`areaTemp` helper, 3 new frontend tests, backend schema fields.)

## v1.14.0 — 2026-07-06 (per-space display settings, hand-drawn spaces, testing checklist)
- **Per-space "Display" settings** (space dialog): always-visible room borders,
  room name labels, a border/name color picker with an opacity slider, and a room
  fill mode — none / by zigbee signal (red→green) / by lights (yellow = something
  is on, grey = all lights off; rooms without lights stay unfilled).
- **Room name labels are draggable** like device icons; positions persist server-side
  (layout keys `rl_<roomId>`), defaults to the room centre; hidden in markup mode.
- **Hand-drawn spaces**: the space dialog got a "No image — I'll outline rooms by
  hand" option with a canvas orientation choice (landscape/portrait/square). Such
  spaces default to visible borders and names; switching an existing space to this
  mode detaches its background image. The plan image is no longer mandatory.
- Backend: explicit validation schema for the new per-space settings (+test).
- **`demo/` harness moved into the repository** (synthetic home, host page, capture
  and smoke scripts, icon-map generator) — public materials and smoke tests no
  longer depend on a perishable sandbox.
- **`docs/TESTING.md`**: a comprehensive manual-testing checklist (environments
  matrix, every feature, edge cases); policy — updated in the same commit as any
  functional change. The first self-run found and fixed two bugs:
  `plan_url` not detached on image→draw switch, and a `_stateClass` crash on
  state objects without `entity_id`.
- Tests: 43 frontend + 11 pure backend; new smokes `smoke_space_settings` and
  `smoke_edge_cases` (empty install, XSS names, legacy layout entries, 150-device perf).

## v1.13.3 — 2026-07-06 (privacy: drop legacy real-house plan sources)
- Removed the legacy `assets/` directory (real floor-plan sources from the pre-v1.3
  bundled-data era). Nothing in the build referenced it; instance data lives in
  server-side config. Note: the files remain in old git history and release archives.

## v1.13.2 — 2026-07-05 (audit round 3: fixes + buildDevices test suite)
- **buildDevices finally has a direct unit-test suite** (12 tests on a fake hass):
  area filtering, curation incl. show-all, duplicate numbering, light-group folding
  and its `group_lights=false` inverse, marker claim/metadata/hidden/virtual/entity
  paths, custom icon rules + the deliberate lock override, device_class fallback,
  primary-entity priority, LQI/temperature extraction. Frontend tests: 28 → 41.
- Fix: `t()` now substitutes **every** occurrence of a placeholder (extracted as the
  pure `subst()` helper with a regression test).
- Fix: `_saveConfigNow` refreshes the local config on a rev conflict before
  rethrowing — a retry no longer hits the same conflict (the debounced path already
  did this; the immediate path did not).
- Fix: `pointercancel` on a device icon clears the long-press timer — no phantom
  info card after an aborted touch gesture.
- Repairs check moved to `repairs.py` and now **re-runs after every config save**,
  so a missing/restored plan file is reflected in the Repairs UI without a restart.
- Documented the deliberate `mdi:lock` override in `devices.ts` (wins over custom
  rules — a mislabeled lock icon is safety-relevant confusion).
- Test infra: `tsconfig.test.json` also compiles `devices.ts`/`types.ts`;
  `scripts/fix-test-build.mjs` appends `.js` to tsc's extensionless ESM imports.

## v1.13.1 — 2026-07-05 (distribution materials)
- **Demo GIF** in the README — recorded on a fully synthetic demo home (no real
  floor plans): live states, tap-to-toggle, drag, zoom, info card, space tabs.
- GitHub issue templates (bug report with diagnostics hint, feature request),
  `CONTRIBUTING.md` (5-minute setup, ground rules, architecture pointers),
  Discussions enabled.

## v1.13.0 — 2026-07-05 (universality: floors import, icon rules, tap actions)
- **Floors import wizard**: on first run, if the HA registry has floors, the card
  offers to create a space per floor — names prefilled, the (mandatory) plan image is
  requested step by step, any floor can be skipped; after the last one the room-markup
  mode opens automatically. No floors / old HA → the old single-dialog onboarding.
- **Editable icon rules**: the built-in "name pattern → MDI icon" rules are now data
  (`settings.icon_rules`) with an in-card editor (⬡ in the header): reorder, delete,
  add, live test field, invalid-regex highlighting, one-click reset to the bilingual
  (EN/RU) defaults. Fallback chain: rules → entity `device_class` → generic chip.
  Invalid user regexes are skipped safely.
- **Tap actions**: `tap_action` card option (`info` default | `more-info` | `toggle`)
  plus a per-device override in the device dialog. Safety model: a card-wide toggle
  only affects lights/switches/fans/humidifiers; covers/valves need a conscious
  per-device toggle; locks and alarm panels never toggle from the plan. A long press
  (600 ms) always opens the info card.
- **i18n dictionaries moved to JSON** (`src/i18n/{en,ru}.json`) — new languages can be
  contributed without touching TypeScript; tests enforce key and placeholder parity.
- Light-theme pass: hardcoded dark badge backgrounds replaced with theme variables.
- Tests: 28 frontend (was 15) — tap-action resolver incl. security cases, icon-rule
  compilation/overrides/device-class fallback, floors sorting, i18n parity.

## v1.12.0 — 2026-07-05 (Quality Scale: Bronze + selected Silver/Gold)
Backend brought to Integration Quality Scale patterns (custom integrations are not
formally graded; progress is tracked in `custom_components/houseplan/quality_scale.yaml`):

- **`entry.runtime_data`** (typed `HouseplanData`: both stores + the write lock) replaces
  `hass.data[DOMAIN]` for entry data; WS handlers resolve it per call and answer
  `not_ready` while no entry is loaded. New `store.py` common module.
- **test-before-setup**: storage readability is verified in `async_setup_entry`
  (`ConfigEntryNotReady` on failure). **Unloading** is supported; WS commands and
  static paths are global by design (documented).
- **`single_config_entry: true`** in the manifest replaces the manual flow check.
- **Store versioning**: stores now carry `minor_version` and a migration hook
  (`HouseplanStore._async_migrate_func`) — schema changes get a single upgrade path.
- **Diagnostics** (`diagnostics.py`): redacted dump (options, rev, per-space stats,
  markers with personal fields redacted, layout size).
- **Repairs**: a missing plan file raises a repair issue (`broken_plan`) with
  en/ru translations; issues clear automatically when resolved.
- **System health** (`system_health.py`): rev, spaces/rooms/markers/layout counters.
- **Uninstall cleanup**: `async_remove_entry` deletes our Lovelace resource entry.
- **Tests**: config flow, WS API (layout ops, rev conflict, not_ready, plan upload
  validation), HTTP upload (ok/bad ext/traversal) on `pytest-homeassistant-custom-component`
  — run in CI on Python 3.13; pure validation tests still run anywhere.
- `strings.json` added; translations updated.

## v1.11.2 — 2026-07-05 (device dialog: usable Description height)
- The Description textarea in the device edit dialog was squeezed to ~2 lines by
  the dialog body's flex column. Now `min-height: 92px`, `flex-shrink: 0`, `rows=4`;
  still resizable vertically.

## v1.11.1 — 2026-07-05 (brand images shipped inside the integration)
- Brand icon and logo (256/512, transparent background) now live in
  `custom_components/houseplan/brand/` — the native mechanism for custom
  integrations since Home Assistant 2026.3 (served via `/api/brands/...`,
  local images take priority over the brands CDN). The former root `brand/`
  directory is gone, and no home-assistant/brands PR is needed (theirs bot
  closes such PRs as obsolete).

## v1.11.0 — 2026-07-05 (full English translation + UI localization)
- **UI localization (en/ru)**: every card string moved to `src/i18n.ts` dictionaries.
  The language follows the HA user profile (`hass.locale`) automatically; a new
  `language: en|ru` card option forces it. The GUI editor got the option and its own
  localized labels. Generated device names (light group, unnamed, virtual device)
  are localized via a `loc` callback in `BuildCtx`.
- **English-only codebase**: all comments, docstrings, section banners, JSDoc, test
  names, backend WS/HTTP error messages and log lines translated to English.
  Russian remains only where it is functional or content: the `ru` i18n dictionary,
  `translations/ru.json` (config flow), `iconFor` regex patterns matching Russian
  device names (with their test fixtures), and the Russian documentation copy.
- **Docs**: README is now English-first with a full Russian copy in `README.ru.md`;
  `docs/ARCHITECTURE.md`, `DEVELOPMENT.md`, `ROADMAP.md` and the entire CHANGELOG
  history translated to English. `translations/en.json` had Russian strings — fixed.
- Removed obsolete `RELEASE_NOTES_v1.9.3.md` and `scripts_publish.sh` (publication
  is done; the repo lives at github.com/Matysh/houseplan-card).

## v1.10.0 — 2026-07-05 (audit: write races, XSS, modularity)
**Backend**
- **Write race eliminated**: all load→modify→save cycles (`layout/set|update|delete`,
  `config/set`) are serialized by a shared `asyncio.Lock` — concurrent WS calls no longer lose
  changes, and the `expected_rev` check became atomic.
- New WS command `houseplan/layout/delete` — cleans up a position when a marker is deleted
  (previously orphans accumulated in `.storage/houseplan.layout`).
- Removed the dead WS command `houseplan/file/set` — files are uploaded over HTTP only
  (`/api/houseplan/upload`), as the card already did.
- HTTP upload: the 25 MB limit is enforced WHILE reading the multipart stream (abort at the limit),
  not after reading the whole file into memory; file `stat()` moved into the executor.
- `request.app[KEY_HASS]` instead of the deprecated `request.app["hass"]` (with a fallback for older HA).

**Frontend**
- **The god-component was broken up**: `houseplan-card.ts` 3023 → ~1990 lines.
  Styles → `styles.ts`; types → `types.ts`; building devices from the HA registries
  (curation, light groups, markers, LQI/temperature) → `devices.ts` (pure functions).
- **Last-writer-wins in the layout eliminated**: `_saveMarker` writes the position pointwise
  (`layout/update`), not the whole layout (`layout/set`) — it no longer wipes positions from other
  windows (the regression class of the v1.4.4 incident). Rebinding/deletion clean up the old position.
- **XSS closed**: marker `link` and `pdfs[].url` go through `safeUrl()` (only http(s)
  and relative paths; `javascript:`/`data:` are rejected). +12 tests.
- File uploads via `hass.fetchWithAuth` (auto-refresh of an expired token),
  fallback to the raw token.
- **The dacha hardcode removed from the GUI editor**: the "default space" list is built
  from the server config (WS `config/get`), not the baked-in f1/f2/yard.
- `rules.ts`: removed the dead export `GROUP_TITLES`; the `iconFor` regexes are precompiled.
- A single `_errText()` in all error handlers (never "[object Object]").

## v1.9.3 — 2026-07-05 (audit + refactoring + tests)
- The pure functions `fitView` (viewport contain rectangle) and `declump` (icon push-apart)
  were extracted from the card into `logic.ts` — covered by unit tests (was 9 → now 14 tests).
- `_lqiFor` and `_roomLqi` now use the shared `averageLqi` (duplicate averaging removed).
- Removed dead code left after dropping the separate edit mode: the `_edit` field (written but
  never read), the methods `_renderEditbar` and `_applyXY` (never called).
- No behavior change — only structure and test coverage. Verified: tsc, build,
  14 frontend tests + 10 backend tests green, headless smoke test (render/zoom/devices/declump) clean.

## v1.9.2 — 2026-07-05 (grid twice as fine)
- The markup/snapping grid step was halved: `GRID_N` 120 → 240. Device positions and room
  outlines are NOT recomputed and do not shift: coordinates are stored as normalized fractions and snap
  to grid nodes, and the old nodes (multiples of 1/120) are an exact subset of the new ones (multiples of 1/240).
  Verified on the live layout (65 positions — all already on the new grid). Dragging now
  allows more precise positioning.

## v1.9.1 — 2026-07-05 (Zigbee signal: reading from the attribute + ZHA)
- The signal level is now taken not only from the dedicated `*_linkquality` sensor (Z2M), but also:
  from `*_lqi` sensors (ZHA), and from the `linkquality`/`lqi` ATTRIBUTE on any entity of the device.
  This covers devices whose dedicated signal sensor is disabled but the value is available in an attribute.
- NOTE: if a device's `*_linkquality` sensor is disabled (disabled_by=integration) AND the value
  is not published anywhere as an attribute — the signal cannot be shown; enable the sensor in the HA registry.

## v1.9.0 — 2026-07-05 (UX: always-on dragging, declumping, show all, responsive)
- **Icon dragging is available at all times** — the separate "edit mode" is gone (the ✥ button removed).
  Clicking an icon opens the device card (metadata editing — via the "Edit" button
  inside it), dragging works at any moment. `_pointerDown` no longer requires `_edit`.
- **Icons no longer clump together** (`_declump`): after the automatic grid layout a push-apart pass
  runs within the room so that icons do not overlap each other.
- **Positions are pinned when a room is saved**: the auto-positions of the area's devices are written
  into the layout once, so icons do not get reshuffled when the order in the HA registry changes.
- **Duplicates are numbered instead of hidden**: devices with the same "name|area" get a suffix
  (" 2", " 3"…) instead of silently disappearing.
- **The 👁 "Show all devices" button** in the header: temporarily disables curation and shows
  all devices of the area (bridges, service records, duplicates) — in case a needed one is hidden. The `show_all`
  flag in the config settings.
- **Markup continuation hint**: after saving a room a toast shows the room counter and
  suggests outlining the next one or leaving markup mode.
- **Responsive header**: the toolbar wraps and shrinks on narrow screens (media query ≤620px).

## v1.8.4 — 2026-07-04 (onboarding: required fields + user guidance)
- Initial setup brought to the target scenario: install → space dialog →
  rooms → auto device icons.
- **The background is mandatory** when creating a space: "Save" stays disabled without an uploaded
  plan (previously only the name was required — an empty space could be created).
- **The room area is mandatory**, with an explicit escape hatch: the main "Save" requires binding to an HA area;
  for decorative rooms without devices (hall, sauna) there is a separate "No area" button
  (only a name is needed). Previously saving was possible with "name OR area".
- **User guidance:** with an empty server config the space dialog opens
  automatically; after the first space is added the card enters room markup mode
  by itself with an "outline the rooms" hint. 
- When a room with an area is saved, the icons of that area's devices are auto-placed inside the outline
  (the curated set: without bridges/service records/duplicates/individual lamps from groups), and a toast shows
  how many devices were added.

## v1.8.3 — 2026-07-04 (instant start: config cache, data in the background)
- Icons and the plan appeared with a delay — the card waited for the server response (WS `config/get`
  + connection warm-up retries), and until then the space model was empty.
- A "stale-while-revalidate" cache was introduced: a snapshot of the server config + rev + layout
  is saved in `localStorage['houseplan_card_cfg_v1']`. In `setConfig` (synchronously, before
  hass arrives) it is restored — the plan and icons are drawn immediately from the cache (verified: setConfig
  populates the model in 0.2 ms without the server), while fresh data loads in the background and updates the
  card. Live states/temperatures/signal come in as hass warms up.
- The cache is refreshed after every successful load, live resync and icon position save,
  so on the next open the current snapshot is visible. When the server is unavailable the
  last known plan is shown instead of the empty onboarding.

## v1.8.2 — 2026-07-04 (vector-crisp zoom via viewBox + full-width stage)
- Zoom moved from CSS `transform: scale()` to manipulating the SVG `viewBox`. Previously the layer
  was rasterized and then scaled — everything "blurred" when zooming in. Now the browser
  redraws the vector at the target resolution: icons, room labels, lines, hatching and the
  vector background remain crisp at any scale (verified at 274%).
- The icon layer (HTML) is positioned and scaled by the same `view`, not a global
  transform — the icons are crisp and grow together with the plan.
- The stage now occupies the full viewport width (a "contain" model by the stage aspect): when
  zoomed in the content fills the width without black bars on the sides. Fully zoomed out the
  whole plan is visible (both width and height), the margins around it are filled with the card
  background, not black.
- All coordinate math (markup click `_svgPoint`, icon drag, pan, pinch) was rewritten
  in unified `view` coordinates — editing is correct at any zoom. A ResizeObserver on the stage
  recomputes the `view` when dimensions change (sidebar, rotation). Pan/zoom are constrained to `fit`.

## v1.8.1 — 2026-07-04 (fit-to-viewport + per-space zoom persistence)
- Zooming out to the full view: the lower zoom limit = 100% coincides with the fully
  visible plan. `.stage` is now constrained by the viewport height
  (`width:min(100%, calc((100dvh − 118px) × aspect))`, `max-width:100%`, centering),
  so on reset/zoom-out the whole layout is visible both in width and height without clipping.
- The zoom level is remembered per space and locally per device
  (`localStorage['houseplan_card_zoom_v1']`, `_zoomBySpace`): switching floors
  restores each floor's zoom; on return the pan is centered and constrained.
- Verified on live HA: f1→196%, f2→140%, the yard untouched — after switching around the
  values are restored; reset gives 100% and the full plan (874≤992 px in height).


## v1.8.0 — 2026-07-04 (plan zooming)
- Zoom and pan of the layout: mouse wheel (towards the cursor), two-finger pinch on a touch screen,
  one-finger background drag when zoomed in, −/reset/+ buttons in the toolbar, a zoom badge.
- Implemented via a CSS transform on `.zoomwrap` (translate+scale); the coordinate math
  (markup clicks, icon drag, tooltips) was recomputed with zoom/pan in mind — editing
  works when zoomed in too. Pan is constrained so the content always covers the stage. Zoom 100–800%.
- `.stage`: overflow hidden + touch-action none (custom gestures instead of the browser's).

## v1.7.4 — 2026-07-04 (PDF over HTTP instead of WebSocket)
- THE ROOT CAUSE of being unable to upload a PDF: the file was sent as base64 in a single WebSocket
  message, and WS has a message-size limit — a real manual (>2–3 MB) exceeded it, the connection dropped
  ("Connection lost"), which both failed the upload and closed the dialog (WS drop → reconnect
  → re-render). Confirmed by test: 1 MB over WS is fine, 3 MB → Connection lost.
- Manual files are now uploaded through the HTTP endpoint `POST /api/houseplan/upload` (multipart,
  HomeAssistantView, requires_auth, admin_only check) — like media in HA itself. Verified:
  3 MB (182 ms) and 10 MB (446 ms) upload without a hitch.
- Readable errors everywhere (`_errText`): no more "[object Object]"; clear texts for
  too_large / bad_ext / unauthorized.
- The WS command houseplan/file/set is kept for compatibility, but the frontend uses HTTP.


## v1.7.3 — 2026-07-04 (device dialog fixes)
- PDF manuals failed to upload: the manual base64 (`btoa(String.fromCharCode(...subarray))`) crashed
  on real files (RangeError when spreading large arrays), and when the dialog was closed during an
  await it threw a null access. Replaced with `FileReader.readAsDataURL` (reliable for any size);
  the results are accumulated and added only if the dialog is still open (no exceptions).
- The device/space/room edit dialog closed on an outside click and "by itself"
  (an accidental click on the background overlay, including after closing the system file picker). Removed
  background-click closing for editor dialogs — only explicit Cancel/Save/Esc.
  The info card (read-only) still closes on an outside click.
- Verified on live HA: PDFs attach; a background click and dialog data refresh do not close the dialog.

## v1.7.2 — 2026-07-04 (fix for the mobile "configuration error")
- THE CAUSE: the card was hooked up only via `add_extra_js_url` (extra_module_url), whose loading the
  frontend does NOT wait for — on a cold start of the mobile app the dashboard was drawn
  before the element was registered → "configuration error". (All working HACS cards are Lovelace resources.)
- FIX 1: the integration registers the card as a **Lovelace resource** (module) — the frontend waits for
  those before rendering. Idempotent (updates the URL on a version change, no duplicates); a fallback to
  extra_module_url for Lovelace YAML mode. `_register_lovelace_resource` in __init__.py.
- FIX 2: `_loadFromServer` retries (up to 8 attempts on hass updates) — if hass arrived before
  WS readiness, the card does not get stuck on the onboarding but waits for the config.
- Verified: the houseplan-card.js resource is registered, extra_module_url is empty (a single clean
  module), the card renders the plan on a fresh tab without the error.

## v1.7.0 — 2026-07-04 (audit + refactoring + tests)
- Removed the sample house baked into the bundle (the dacha, ~245 KB of base64 plans + ROOMS/FLOOR_*): the bundle
  went 293 KB → 83 KB. A fresh install shows the "Add a space" onboarding, not someone else's house.
- Removed the legacy→server migration code (the dacha is already on the server config) and the dead
  device_overrides/virtual_devices paths (replaced by markers[]).
- Pure logic extracted into src/logic.ts (lqiColor, snapToGrid, segKey, pointInPolygon,
  markerIdForBinding, averageLqi) — covered by unit tests (node:test, 9 tests + iconFor).
- Backend: validation/sanitizers extracted into validation.py (no HA imports) — pytest, 10 tests.
- SECURITY: a test revealed that the file/marker name sanitizer preserved leading dots
  (a directory traversal risk via ".."); leading-dot stripping added, empty → misc/file.
- Fixed real bugs previously masked by the truncated rules.ts: DOMAIN_PRIORITY was
  cut short (breaking the more-info entity selection); _defaultPositions crashed on polygon rooms
  (now bbox). tsc --noEmit added to the build and CI — strict typing passes.
- Removed the junk duplicates src/data/{editor,rules}.ts; versions synchronized (the manifest was stuck at 1.4.0).
- CI: added typecheck, frontend and backend unit tests.

## v1.6.2 — 2026-07-04
- The "Room" field in the device dialog is now for ALL icons (not only virtual ones):
  for bound ones it "overrides the placement" (by default, the device's area); changing the
  room moves the icon to its center. Stored in marker.space/area and wins over the HA area.
- An "Edit" button was added to the info card — it opens the device edit dialog.

## v1.6.0 — 2026-07-04 (Phase 3: device editor)
- The "markers" model (config.markers[]): a hybrid — auto-discovered HA devices appear by themselves, markers
  edit/rebind/augment them and describe manual/virtual icons. The marker id
  preserves the position (device→device_id, entity→lg_<eid>, virtual→v_<rand>).
- Clicking an icon: normal mode → the info card (name, model, state, link, description,
  PDF manuals, an "Open in HA" button); edit mode → the edit dialog.
- The device dialog: name, binding (a picker of all HA+Z2M devices/groups+helpers with a text
  filter, minus already-placed ones and duplicates by name|area, plus "Virtual device"), MDI icon
  (ha-icon-picker), model, link, description, manual file attachment (PDF to the server),
  room (for virtual ones), Remove/Cancel/Save.
- Toolbar: a "+" button (tooltip "Add device") — an empty dialog.
- Backend: MARKER_SCHEMA in the config; WS houseplan/file/set (files in /config/houseplan/files/,
  ≤25 MB, served from /houseplan_files/files/); the files static path registered.
- Virtual icons are now draggable and positioned like normal ones (layout by id).

## v1.6.1 — 2026-07-04
- The binding picker hides device duplicates by "name|area" (Tuya/LocalTuya), same as the dedup on the plan.

## v1.5.1 — 2026-07-04 (space management)
- A pencil icon to the right of each space name in the top toolbar + a "+" button
  (only with a server config).
- The space dialog: a "Name" field, a preview of the current background + "Upload/Replace…"
  (SVG/PNG/JPG/WebP, base64 → houseplan/plan/set, the aspect ratio is detected from the file),
  Delete / Cancel / Save buttons. Creating an empty space and deletion (together with all its
  rooms and markup, with a confirmation). Saved via config/set with a revision.

## v1.5.0 — 2026-07-04 (light groups = entities)
- Lamps replaced by group entities: HA light groups (platform=group, area from the entity registry)
  and Z2M groups (device model=Group) are rendered with the mdi:lightbulb-group icon; a click → the group's
  more-info (controlling the whole group and its members natively in HA).
- Individual lamps are hidden in rooms that have a light group (settings.group_lights=false
  brings back the per-lamp mode).
- The old visual grouping and the custom member menu were removed (code simplification).
- The positions of the old groups (grp_<area>) were migrated to the new ids (lg_<entity_id>) in the dacha layout.

## v1.4.4 — 2026-07-04 (CRITICAL fix: configuration race)
- INCIDENT: the config was saved wholesale on a last-writer-wins basis — an open client with a
  stale copy wiped other clients' edits (the first iteration of the user's markup was lost).
- Fix: optimistic locking — the config carries a `rev`; `config/set` accepts `expected_rev`
  and returns a `conflict` error on mismatch; the client re-reads the config.
- Live synchronization: `config/set` broadcasts a `houseplan_config_updated` event; all open
  cards are subscribed and re-read the config automatically (windows no longer diverge).
- Positions during drag are saved pointwise via `layout/update` (dirty set), not a full
  `layout/set` — the layout is also no longer wiped between windows.
- A config backup before deployment: .storage/houseplan.config.bak-*.

## v1.4.3 — 2026-07-04
- Device icons snap to the same grid as the markup (the icon center = a node, snapping
  on drag and on X/Y input). The existing 57 positions in the dacha DB were snapped to the nodes.

## v1.4.2 — 2026-07-04 (markup grid)
- The grid step was halved: GRID_N 60 → 120 (step 8.33 render units ≈ 0.83% of the plan width).
- Grid points are rendered ON TOP of the plan and rooms (the grid-rect was moved from below the plan
  into the top markup layer); the points are higher-contrast (r=0.14g, outline).
- Dacha data: the boundaries of all 13 rooms were snapped to grid nodes (edge snapping, shifts ≤ half a step;
  only the instance config was edited via houseplan/config/set, the code was untouched).
- Card cache: the module URL ?v= is taken from const.VERSION — when updating the frontend, bump
  const.py and restart HA, otherwise browsers keep the old module in memory cache.

## v1.4.1 — 2026-07-04 (markup UX)
- Esc / Ctrl+Z while drawing remove the last point (and its line, if it was added
  by that step; reused walls belonging to others are untouched).
- The editing panel (markup and layout editing) was moved to the top under the card header
  and pinned together with it (a shared sticky container .hdr).
- Closing the outline automatically opens the "New room" modal dialog: the display
  name, a dropdown of ONLY the free HA areas (not assigned to any room of the config),
  Save/Cancel. Cancel (or Esc) removes the closing point — the outline can be continued.
  Choosing an area with an empty name fills in the area's name.

## v1.4.0 — 2026-07-04 (Phase 2: room markup editor)
- The "Markup" mode in the card (the mdi:vector-square-edit button, only with a server config):
  a grid of points (60 nodes across the width), lines drawn by pairs of clicks with node snapping, a polyline preview.
- A closed outline (a click on the first point) activates "Save": choosing an HA area from a
  dropdown + a name; the room is saved as a polygon (poly, normalized vertices).
- Tools: Add (drawing), Erase line (a click on a line), Delete room
  (a click inside + confirm). The "wall" lines are stored in space.segments and reused by
  neighboring rooms (shared walls — via clicks on existing nodes).
- Room rendering: polygons on par with rectangles (hover, click into the area, LQI tooltip,
  the label at the centroid); in markup mode the outlines and names of all rooms are visible.
- Backend: ROOM_SCHEMA accepts poly (≥3 vertices) or x/y/w/h; SPACE_SCHEMA — segments.

## v1.3.0 — 2026-07-04 (Phase 1: server-side configuration)
- The `houseplan.config` Store: spaces (plan, aspect, view_box, rooms), device_overrides
  (hidden/icon/name), virtual_devices, settings (exclude_integrations, group_lights).
- WS: `houseplan/config/get|set`, `houseplan/plan/set` (plan file upload as base64 →
  `<config>/houseplan/plans/`, served through /houseplan_files/plans/).
- The card: a resolve model — the server config (coordinates NORMALIZED 0..1, render 1000×1000/aspect)
  or the legacy bundle (canvas 1489×1053). Layout v2: {device_id: {s, x, y}} normalized.
- The "To server" button in edit mode — a one-click migration of the legacy config (plans, rooms,
  view_box, layout). Performed at the dacha: .storage/houseplan.config + plans/f1.svg,f2.svg.
- Read-side support for device overrides and virtual devices (the management UI — phases 3–4).

## v1.2.2 — 2026-07-04
- The card toolbar (floor tabs) pins under the HA header while scrolling
  (`position: sticky; top: var(--header-height)`; ha-card overflow: visible).
- Incident: an intermediate build on the unstable mount produced a broken bundle that crashed the
  dashboard rendering; the rule "build only in /tmp + md5 control" was locked into DEVELOPMENT.md.

## v1.2.1 — 2026-07-04
- Icons no longer enlarge on hover/drag (transform: scale removed).

## v1.2.0 — 2026-07-03
- Room boundaries snapped to the walls of the vector plan.
- Zigbee LQI: the value under the icon, the room average in the tooltip, a red→green gradient,
  the show_signal option.
- `mdi:lock` for any devices with a lock.* entity (TTLock).
- The hallway switch: the device's area in the HA registry was fixed (it was in detskaia_elina).

## v1.1.0 — 2026-07-03
- Vector backgrounds (SVG from REMPLANNER), automatic scale/offset alignment via raster correlation.
- Icon size as a % of the plan width (container queries, default 2.5%).

## v1.0.1 — 2026-07-03
- fix: nested SVG fragments via lit svg`` (the background/rooms were not rendered).
- fix: the version taken from const instead of a blocking manifest.json read in the event loop.

## v1.0.0 — 2026-07-03
- First release: the Lovelace card (TS+Lit, no token, driven by hass) + the houseplan integration
  (WS layout storage, JS serving). The prototype's model carried over: curation, lamp groups,
  iconFor, temperature, more-info, area navigation, drag layout.
