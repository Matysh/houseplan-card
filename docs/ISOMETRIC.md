# 3D View

3D targets devices with hardware-accelerated graphics and WebGL 2; the
interactive 2D view is the normal fallback when 3D is unavailable.

## Free 3D navigation (#1650)

The fixed crop and its saved zoom are separate from an in-memory physical
camera per floor. Left drag orbits, right drag pans, and the wheel or pinch
moves along a ray in the displayed frame. A deliberate flick coasts; new
input stops it. Preset turns interpolate the physical pose and lens rather
than rotating the DOM surface. Kiosk fits restore the profile camera. The
free camera is not written to configuration or to a startup snapshot.

Marker glyphs and values stay on their upper faces. Room names and readings
share a world plane 30 cm above the floor by default. Space settings → 3D
settings provides a height in centimetres for that space. GPU captions
share scene depth and the same owner across preset transitions. Geometry
and atlas resources stay resident during motion. Raster detail is reconciled
at the physical camera and device pixel ratio when the motion settles.

Catalog furniture uses a cached 24-cell-per-axis surface proxy for physical
lamp and sun shadows. Coplanar voxel faces are merged into rectangles; large
exterior-connected gaps remain open, instead of filling the complete model
bounds. A proxy that would exceed the original opaque triangle count uses
that original surface instead. BLEND glass is pass-through and alpha-cutout ranges keep their exact
geometry and texture cutoff. The decoded asset owns the shared proxy; each
placement applies the same size, elevation, rotation and reflection as the
visible GLB. Camera movement reuses the physical depth atlas. Contact/floor
masks and visible stock batching remain independent.

Visible catalog meshes reuse prepared geometry by decoded asset and variant.
Repeated opaque textured primitives with matching material state and no
overlapping parts/placements can share a draw; MASK, BLEND and ambiguous depth
remain on the original path. After baking, repeated disjoint placements may
share the remaining opaque PBR draws as complete, consistently ordered sets
(#1788). Only identical source materials, geometry and applied finishes qualify.
Instancing uses world matrices under the identity catalog parent. Each camera
pass compacts the visible placements per part. Picking still sees the original
meshes and the light atlas still culls separate shadow casters. See the
[paired measurements](https://github.com/Matysh/houseplan-card/blob/archive/materials/docs/design/1788/README.md).

User-model
previews reuse one independent WebGL context per document, release their own
temporary resources after each draw and release the context after 30 seconds
of inactivity. A lost preview context cannot invalidate the active 3D scene.

## GLB surface materials (#1786)

Only lit GLB meshes use the Three.js metallic-roughness material. House Plan
still owns lamp and sun direction, attenuation, visibility through openings
and the shadow atlas. A shared, filtered studio environment supplies reflections.
It does not capture the live room. Authored occlusion replaces placement AO.
Emissive surfaces do not cast light. Unlit materials ignore lighting.
On devices without a suitable render target or on a failed shader program,
the scene can use simpler GLB materials. No plan migration is required.

For collection authors, export self-contained glTF 2.0 binary models.
Use sRGB for base color and emissive maps, linear data for normal and
occlusion/roughness/metallic maps (R/G/B respectively). Supply consistent
vertex normals, tangent-space normal maps with matching UVs and tangents,
and check seams and mirrored parts under moving light. Reuse textures and
prefer UV0 for base color to allow repeated catalog parts to batch. Keep
recolorable parts separate. Finishes change base color or pattern only.
Check the original finish as well as a replacement. Use MASK for cutouts
and BLEND for continuous alpha. A legacy SketchUp conversion that exports
only diffuse color cannot recover original gloss or relief. Author these
channels before export if they matter.

Budget per floor for custom models is 192 packets, 500,000 triangles and
24 million texels. Catalog furniture has a separate 384-packet allowance
with the same triangle and texel ceilings. Repeated placements count toward
triangles and packets, while shared model textures count once per asset.
Avoid unique large maps for repeated items and test on a dense floor.

## Current renderer

The House Plan panel, full Lovelace cards and external screen profiles share
the 3D presentation. The existing `volumetric_view` setting and the `iso`
configuration value select it. Editors, static space cards and spaces with
hidden borders use the flat representation. 3D uses the canonical plan model
and its existing device bindings, controls, room settings and light sources.

The toolbar cube and General settings share the installation's view
preference. Profiles and full cards with an explicit view keep that view.
When the projection changes, the outgoing frame fades out and the complete
incoming frame fades in at the same camera scale and centre. A WebGL entrance
includes device contacts and outlines in its first paint. Space settings
provide the wall cut and optional door height, window sill and window height
defaults in physical centimetres. Individual opening values have priority.
An opening that touches or exceeds the cut leaves no masonry above it.

`plan-3d-runtime.ts` prepares physical walls, floor, opening poses, stairs,
furniture, LED strips and device markers for one world-space scene. All eight
presets use the same tilted perspective. Pan and zoom crop its image. The saved
orientation remains compatible with existing profiles.

A lamp model (#1778) takes the place of the device marker in the scene. It
keeps its height above a lowered wall cut and answers the identifier pass with
the id of its device. An alarm animates only the material of that model.

Each document shares one WebGL2 context. Each card retains its own displayed
canvas and updates it when a frame is needed. Walls, surfaces and device
marker bodies share the depth buffer. Opaque catalog furniture and imported
models cover device fragments behind them. Alpha-cutout holes preserve visible
device fragments and their hit targets. Blended glass participates in visible
compositing and stays pass-through for device picking. The pointer can request an identifier
pass at the current position. Keyboard focus, room labels and HA controls
stay in the DOM. GPU or runtime failure switches the card to interactive 2D
and offers recovery while preserving the saved 3D preference.
When catalog models hold the first 3D frame, the shared renderer starts
compiling common materials with `KHR_parallel_shader_compile` when available.
This only prepares GPU programs; the first complete frame still uses the
decoded models and their shadows.
The first complete frame has 12 seconds of visible time to arrive; then the
card falls back to 2D with an explicit retry. Drawing and preparing the first
scene's programs share up to 30 seconds of additional visible work, so a slow
GPU may need longer than the ordinary wait (#1973, #2027). Until there is a
complete frame the canvas is hidden. Only the synchronous compatibility path
draws one incomplete frame to warm up the programs.
When a shader fails to compile or link, the browser console warning
`HOUSEPLAN 3D shader failure` contains both shader compile statuses and
bounded driver logs, plus link status and log. It does not collect shader
source, uniform values or plan data. The physical-shadow filter sends its
unchanged 32-sample disk as a uniform, avoiding GLSL array constructors.

The live viewport publishes both the DOM projection and the visible WebGL
crop in the same frame. Thin edges follow the physical cuts and corners.
Input events share one camera paint per animation frame. Moving device and
room ink that is already in WebGL does not update its invisible DOM hit
targets until settle; visible SVG layers and keyboard focus still follow
the camera. An unchanged live snapshot does not measure or paint again.
Changes, including asynchronously resolved HA glyphs, invalidate the
affected measurement; theme, size and reattachment restore the full scope.
With only an activity ring running, at least 50 ms separates ring-only
paints. Light fades, gates and camera animation keep their ordinary cadence.
When painting is slow, gestures can use a smaller raster of that same
crop; the settled frame recovers the ordinary pixel density.
Transparent masonry reveals the hatched wall footprint under windows, not
through doorways. The floor has no decorative side extrusion, and the
same room-paint polygons as in Flat continue through each opening threshold.
In 3D the floor and room fills share one continuous wood grain, and vertical
wall faces use matte plaster (#1792). The shader varies RGB after lighting,
preserving alpha and the existing plan colours. Two deterministic, mipmapped
single-channel tiles repeat every 320 cm and 64 cm in plan coordinates.
The wall tangent and height set the axes on vertical faces. No plan fields,
downloads or per-room textures are needed. Forced colours keep solid fills.
The first visible 3D frame includes the prepared wall footprint while floor
decor loads. Sliding onto a warm floor with translucent walls preserves its opacity.
Translucent furniture renders its facing model surfaces, not a wireframe of
the far and interior faces. Stairs retain thin depth-tested contours.
Device caps and bodies can share draws when their texture and depth state
agree. Original prisms still define the physical bounds, Zigbee silhouettes,
device identity and picking. Packed vertices keep the original local
coordinates and per-source camera matrix. Distinct overlapping/contacting
bodies keep their independent order, as does a coincident stack near depth
clipping. The moving vacuum and static devices in its height band keep their
original draw order at every position without rebuilding stationary batches.
Outline faces and rims use the same transparent order as before:
the existing sorter joins adjacent outline entries with opaque or unsupported
masonry. The architectural BSP remains their only owner when active.
With opaque masonry, adjacent furniture parts in the transparent paint order
share a WebGL draw, including when their paints differ. The batch cannot
cross a window, staircase, caption or other transparent sort entry. The
original part centers and exact RGBA values remain the basis of the image;
depth ties with a foreign surface fall back to the original draw order.
When a plan has translucent masonry and furniture, the WebGL world partitions
the affected faces at architectural planes. A furniture surface can lie in
front of a wall on one side of that partition and behind it on the other.
In the resulting wall-free cells, furniture retains its previous local order.
Translucent stair surfaces, device outlines and LED cores participate in the
same partition so a wall can sit between them and another transparent object.
Floor paint, shadows and late edge ink keep their own render priorities.
Floor-level room tint, decorator ink and contact shadows share a constant
depth bias between the unshifted objects and the base floor. This avoids
pulling the tint over a thin model as the projected slope changes. The
below-floor ground shadow is blended before the opaque floor without writing
depth, independently of that bias. Elevated highlights keep their own depth
policy. Furniture and custom models keep their exact elevation.
Original geometry remains available to the separate device and stair pick pass.
The partition is rebuilt only when the contributing meshes change, not for
camera motion or a live LED paint update. A bounded build falls back to the
complete original scene for unusually complex input rather than dropping geometry.
High zoom can refine the glyph raster on visible device caps and room labels
without moving scene objects. On a settled close-up, room labels can use a
denser texture for the name and readings and regenerate their extruded edges
from the same raster. Motion reuses the existing atlas, and normal zoom uses
the original density. Room-label shadows remain non-interactive floor paint.
Device icons do not cast contact shadows. Old plans may still carry
`device_shadows_3d`; the 3D View ignores it and saving the space's display
settings drops the field. Models retain physical shadows.

In View the house and the models outside it also shade the background (#2166).
`plan-3d-ground-shadow.ts` paints one plan-space texture of at most 1536 px:
a narrow contact shadow along the floor outline and under every model that
crosses it, plus a directional shadow while the scene sky has a real sun and
the plan has a north. The Moon, the sun-rays switch and the constant 3D light
do not affect it. Walls and closed openings cast at their authored height; a
terrace without walls and an open passage do not. The length is eased to 2.4
times the height near the horizon. The mask is repainted when the outline,
the placed models or the sunlight change, never by the camera, and a
neighbouring floor prepares its own. Without a plan image the layer stays below
the floor in the opaque list. With an image it is drawn over the image and
below the room fills, cut out inside the floor outline. It is excluded from
picking, fitting and the near plane; it only extends the far plane. Browsers
without a canvas filter blur the coverage in script. Editors and contrast
colours keep the plain halo of the floor.

The 3D controller parks the last complete floor scenes by geometry, authority
and connection. A view keeps at most one inactive scene when memory is unknown
or at most 4 GB, and up to three otherwise. The visible canvas keeps its last
painted floor while the chosen replacement is loading. Geometry, physical
materials, lights, shadows and reflection probes of a neighbouring floor may
prepare after five seconds of quiet. Preparation shares the document's WebGL
renderer and pauses between stages when the visible View needs it. On selection,
the card supplies current opening and device states, flat floor ink and labels
before it reveals the new floor. The cache and its jobs are transient.

A wheel step changes distance from the point under the pointer proportionally
in overview and approaches a linear step close to the floor. During motion the
3D viewport can reduce its raster, then try it at a higher density when the
render cadence allows. It discards reductions that do not improve cadence, for
example on a 50 Hz display already hitting every refresh. The next settled
frame uses the full raster. Picking and reflection capture wait for that frame.

Floor and wall light masks choose power-of-two tile sizes from their physical
extent and source count, up to 512 texels per tile and a 2048-pixel atlas edge.
Within the same atlas format a changed source refreshes only its own mask
and depth tiles. Format changes in either direction use the current source
set, not history. A finite shared cache retains linked programs, but not
retired scene materials or textures, until context retirement. Once full,
new programs use the ordinary renderer lifetime.

For a dark first frame, View can also submit shadow-capable variants of
the actual visible receiver programs during browser idle time (Three r187,
KHR_parallel_shader_compile). Temporary copies leave the current frame
and material programs untouched. This does not draw or create a depth atlas.
A lamp activated before the links finish may still wait for the GPU. After
the first physical emitter, the world keeps using its depth-capable shader
even at zero emitters. Turning off the last one clears the caster scene,
atlas, metadata and ready flag. An LED-only scene still skips shadow work.
See [lamp transition measurements](https://github.com/Matysh/houseplan-card/blob/archive/materials/docs/design/1789/README.md).
Lamp and solar depth maps use a shared bilinear 32-tap disk filter with physical
softness and a receiver-pixel footprint. Camera motion reuses the masks.
The wall mask samples inside the lit face while physical shadow and lintel
occlusion are evaluated at the actual receiver.

Authored walls below the section cut do not extend their artificial-light
transport mask to infinite height. The canonical material-height footprints
retain ordinary walls, columns and taller junction owners in that mask; the
finite low masonry remains in the physical depth atlas. LED fields additionally
test crossings of its finite side edges at the ray's actual height. Shared
low walls are removed from the room-outline blockers in the same plan units,
so light clearing the wall can reach the next room. Exposed low wall caps
receive live lighting across their width. The ordinary section cut, including
the top above a door, keeps its unlit cut material. Flat light transport
still treats low walls as barriers without using height (#1726, #1731).

After the camera settles, the live host can refine the visible portion of the
floor paint. When the full visible area is too large to sharpen within the
texture limit, it can focus the refinement on visible uploaded images that
would otherwise be magnified from the base paint. It reuses the loaded images,
their transforms and the full decor draw order. The crop is limited to a
2048-pixel edge and replaces the corresponding part of the base texture.
Neutral previews use the base paint. 2D decor uses its regular SVG renderer.

The optional server startup preview (#1522) captures a bounded neutral WebP of
the full projected 3D scene, including furniture, plus its rectangle in
projection units. It carries no device icons, live lighting, hover paint or
source device viewport. The receiver measures its own stage and fits the same
camera/preset as the live view; it positions and clips the image without
running WebGL for the preview. The browser-local startup snapshot (#1520)
remains keyed to the actual local viewport and independent of the server copy.

On viewports without a complete first copy, a renderer with
`KHR_parallel_shader_compile` links programs for the submitted live scene before
its first draw. The same CPU color preparation as for a paint makes the
camera-dependent batches available for compilation; it runs no GPU depth
passes and does not publish an intermediate frame (#2029).
At most one unfinished program pass is owned per viewport;
a newer scene must pass preparation before it can paint. A complete scene does
not wait for the links of an intermediate one. Intermediate asset
frames may submit links but are not drawn on this path. Submission and visible
linking spend the shared 30-second startup work allowance before consuming the
ordinary 12-second visible wait; a stuck driver cannot wait indefinitely.
Hidden time spends neither allowance. Actual draws still own resource and
shader error diagnostics. Renderers without parallel linking keep the native
first-frame path.

Exact shadow programs take a second or more each when the browser has no
cached copy: after an update, in a new browser or after the cache was cleared.
Startup links one of them as a probe, and a frame that passes it also watches
its own programs, because the cache can be partial. If no watched link finishes
for 400 ms, the first frame uses the cheaper direct programs without exact
shadows or room reflections (#2158). The exact ones then link on temporary materials while the
loading status stays visible. When they are ready and the camera is still, the
display canvas crossfades to the exact picture; reduced motion switches at
once. After 30 visible seconds the shadows are drawn without waiting further.
Reflections start afterwards. With cached programs the first frame is
exact from the start. Renderers without parallel linking never take this path.

Room reflections need their own programs, because a capture renders into a
linear target with clipping planes. The room paints first. Those programs link
between paints, all at once with parallel linking and one per turn without it,
and the capture starts when they are ready (#2146). A capture always uses the
direct programs: exact shadows are not visible in its small blurred cube and
would double the expensive shader work (#2158).

The document pauses canvas paints while hidden. On return, the host samples
the current light transitions before repainting. An unfinished transition
continues from its current intensity, and an elapsed one shows the final
intensity on the first frame.

On a temporary WebGL interruption (#1609), the last complete Canvas2D output
and its matching DOM can stay on screen. The scene is inert while held.
Retention requires the same readable authority, floor, structure, camera,
CSS dimensions, and DPR, as well as intact pixels. If the display canvas
itself is lost or that scope changes, show the plan background while the new
scene is prepared. A copy belonging to the current full submission—not the
old canvas-ready flag—allows the scene to reappear. Context recovery stops
after four seconds of visible time without a complete copy and uses the
existing 2D fallback and explicit retry. Hidden tabs do not spend the budget.
Once the current geometry has been copied and the floor is ready, optional
assets have up to two seconds to arrive. An unavailable backdrop must not
leave the stage inert: reveal the live plan without it while preserving
the existing authority and frame checks. The missing asset does not count
as loaded for the startup cache or the generic continuity controller.
The texture loader also bounds the wait before publishing a copy without
a stalled backdrop. A late decode can update the current scene normally
but cannot install a texture into a superseded floor or renderer.

During an HA reconnect (#1642), a temporary withdrawal of the HA snapshot
keeps a matching complete 3D frame and its DOM. A recovered scene without
retained pixels stays covered until the pending config/layout read settles
and there is a complete copy for the current scene. A delayed recovery uses
the existing Updating plan status. When HA replaces its connection, the new
authority uses the same reveal barrier. Geometry, room captions and devices
share the 3D entrance animation (#1673).

When HA removes and recreates the main panel with the same connection and
user (#1677), the scoped plan hint and trusted warm viewport can produce the
first *native copy of the new canvas* offline, including the document-local
free camera pose. The old viewport memo cannot
prove that copy. The whole scene waits behind the usual background/status
until its new pixels are ready; it stays inert until the paired config/layout
read is accepted. A matching pair and confirmation of write access update the
visible stage without dropping its canvas or restarting the entrance. Changes
to the readable authority still quarantine the old frame; a real structural
change still crosses the full-scene recovery path. No new persistent cache is
needed.

After Chromium discards the document, the main 3D panel suppresses neutral
preview paint once, only when its initial navigation URL proves that it was
the original route. It waits for a complete live frame, using the existing
camera and floor restoration hints. BFCache keeps the live-document path.
Remounts, navigation from another panel, and ambiguous rewrites from the HA
root retain ordinary startup behavior. No extra full-frame cache is saved.
The Chromium witnesses are `node demo/smoke_plan_3d_resume.mjs` and
`node demo/smoke_plan_3d_panel_remount.mjs`. After
`npm run bundle:sync`, run
`xvfb-run -a node demo/helpers/plan-3d-lifecycle-native.mjs` on Linux for the
headed discard/reconnect and BFCache witness with a disposable browser profile.

Warm startup can show a neutral WebP from the browser or server cache for
the same camera and viewport. It contains the physical plan and decor with
neutral opening poses. Live readings, devices, lights and device-driven art
arrive with the live frame. SVG export builds a separate flat vector view
while the current 3D view stays on screen.

Decoded GLB models are reused across floor changes within the same card and
read authority. The inactive cache is bounded by 16 assets, 32 MiB of source
data, 16 million texels and 250,000 triangles. Cold model loading shares an
eight-second deadline. A waiting 3D floor requires the current frame stamp
including the model revision before it enters. Missing assets release the
wait without publishing an older floor. On tab or transport recovery a
transient GLB load failure can be retried on the current floor for both
catalog furniture and imported models (#1691, #1721).
On a same-authority panel remount, a cached 3D floor with visible model
placements waits for the connection before resolving them (#1791). After
eight seconds offline the cached floor may use its normal fallbacks. Once
online, the panel waits for the model batches, not a fixed delay. Both
model revisions identify the painted frame. A retained complete scene and
a cached floor without model placements do not pay the offline wait.
Decoded neighbors stay resident; ordinary live ticks do not retry failed
assets and permanent invalid or missing files keep their normal diagnosis.
Imported lit opaque materials use
model-space ambient shading, with up to eight depth atlases per scene.
Further models use the same base ambient adjustment.

In 3D View, room hover intersects the painted camera ray with the wall
section plane. The room's inner contour determines both the tooltip and
the highlight. The outline follows that contour at the wall cut, and the
hover tint stays on the floor. Low openings leave the section outline intact.
Click or tap to fit that same contour, including a wall inside it. Dedicated
targets such as device faces and opening controls retain their actions.
Double-clicking the scene still fits the whole plan.

### Device height

`height_cm` stores the distance from the finished floor to the underside of
a marker or active LED strip. Leaving the field empty aligns the top with the
wall cut and keeps the automatic body's usual proportions. A value of zero
places the underside directly on the floor. Explicit heights use a reference
vertical thickness derived from the standard device profile. The maximum is
the wall cut minus that thickness. Lowering the cut keeps any existing saved
elevation and uses automatic placement while that elevation does not fit.
The flat view and editors retain their plan coordinates. In WebGL a lamp emits at its explicit height and a strip at the top
of its core. In Auto both emit at the wall cut. [Light](LIGHT.md) describes
relative power, spatial falloff and the shadow calculation.

Contact components in 3D use only edges between neighbours on the same level.
Their visible wall-contact outlines additionally require overlap between the
device body's bottom/top and the actual masonry height along its contact span.
A device wholly above a low wall uses its free outline; partial overlap retains
the contact outline. A device resting on the cap has no positive vertical
overlap and also uses its free outline. This outline surrounds the same measured
and oriented faces as the 3D body, including a value badge or value-only pill.
Joined members retain the empty overlap at neighbour seams when a wall contact
is removed, so raising a same-level group does not split its common outline.
Changes to device or wall heights update this presentation
without changing saved planar positions, contact bases or the Flat view (#1727).
Automatic markers group with other automatic markers. Switching a raised
strip back to an icon may require lowering it to fit the icon's thicker body.
Copying an active strip preserves the height and creates a separate translated
copy of its path in the same write.

## Prior 2.5D implementation

The sections below record the preceding SVG renderer and the compatibility
rules carried over from it.

The SVG renderer integrated the accepted #1451 UI Lab handoff dated
18 November 2026. It replaces #713's vertical oblique, uncompressed floor.
The previous numeric camera and marker-placement policies are historical;
their rationale remains in the #89/#160/#570/#649/#713 ADRs and issues.

This is a deterministic presentation of the same canonical 2D plan, not a
second saved model, an interior editor or a free 3D camera.

### Activation and surfaces

The existing `settings.volumetric_view` enables the mode in ordinary View,
the Home Assistant panel and kiosk. Missing/false keeps Flat. All three
editors and the static space card remain Flat; static still has its existing
limited decor support. No URL, DOM dataset, alpha toggle or laboratory opening
amount enabled the released SVG presentation. Since v2.0.0 the public switch
selects the WebGL 3D presentation.

With `show_borders:false`, there is no volume: floor, furniture, fitting and
hits use Flat's quarter turns. The saved preference is not cleared.
`hide_openings` hides opening paint, not its cut or optical meaning. Hidden
decor does not request the furniture-volume registry.

The canonical settings, dimensions, positions, bindings and leaf states are
read-only inputs. Turning, viewing and entering/leaving an editor do not write
config/layout or substitute the dimensions of the demonstration house.

### One camera and one inverse

`iso-projection.ts` and the pure profile in `iso-lab-camera.ts` are shared by
main and geometry worker. The module's historical name is not an opt-in.
It reads neither `document` nor `location`.

```text
logical rotation =  0 | 45 |  90 | 135 | 180 | 225 | 270 | 315
camera yaw       = 35 | 90 | 125 | 180 | 215 | 270 | 305 |   0
elevation         = 40 degrees above the floor
floor Y scale     = sin(40 degrees)
height projection = cos(40 degrees), vertically up the screen
origin            = [500, 500]
wall/column cut   = 140 physical centimetres, converted by the space scale
```

`ISO_WALL_HEIGHT=84` is retained only as the accepted furniture recipe's
reference-scale constant. It is not the physical wall-cut height; call
`isoDisplayWallHeight()` for that height before the usual grid conversion.

Every camera uses depth-dependent scale. The near-to-far width ratio across the
calibration floor is 1.25 before the safety clamp. Height also changes apparent
size and position. Floor input uses the inverse of this lens. Device and room
overlays use the local projection at their anchors, while WebGL draws physical
bodies and resolves which surfaces receive pointer input.

`projectPlanPoint()` projects each floor or height point and `unprojectFloorPoint()` maps a floor hit back to plan coordinates. Fit, room fit, SVG floor, volume faces, HTML device
anchors, locks, LED geometry and vacuum placement use the same effective
snapshot. `isoCameraDepth()` supplies the compatible orthographic depth.
The controls move one logical position at a time in 2.5D. Physical clockwise
steps alternate 55° and 35°, so the four accepted diagonal cameras keep
their azimuths and the new views face a plan axis directly. The logical
angle is still the preference and cache key. Screen motion uses the physical
change of yaw from the camera, including when it crosses 360°.

Flat keeps 90° steps. An intermediate logical position rounds to the nearest
Flat quarter, clockwise on a tie (315° → 0°). A straight-on camera already
has that physical azimuth. The first ready ordinary View of a space with 2.5D
disabled records the rounded local preference for that space. Editors, hidden
borders and temporary loading or fallback frames use the Flat quarter without
recording it.

The stored viewport belongs to the zero-quarter presentation plane. Its centre
is not already plan XY. `projection-view-camera.ts` converts that centre through
the authoritative projection/inverse when changing planes, including an
off-centre view and hidden-border transitions. Screen width is retained and
normalized zoom is read against the new frame. Active turns use the
same compressed-plane camera algebra in `view-frame.ts`. Warm viewport state
records its actual plane separately from the desired preference.

A cold projection handoff cannot accept scene-unit fallback bounds as a
measured viewport. Both stage dimensions must be positive before fitting;
the existing restore/refit owner completes a hidden or not-yet-mounted stage.
A measured but still veiled interim Flat frame does not replace the saved
scalar zoom with its re-encoded physical scale. Accepted visible/warm cameras
continue to preserve their physical centre and pixels per unit.
If a hidden-stage restore cleared the camera, a same-size ResizeObserver
delivery must still complete that restore; an existing camera/command remains
a no-op delivery. A one-shot kiosk recovery memo stays owned until the measured
stage and destination runtime are ready, and is adopted in that destination
plane rather than reinterpreted as the temporary Flat shell.

During a wheel, pinch or pan gesture in 2.5D View, the live camera projects
from the same SVG view box. The SVG remains the hit target. A background
snapshot of its styles and imagery supplies raster frames for the projected
camera. The frame planner prioritizes visible detail, with at most 8.3 million
pixels per frame. It uses the accepted camera target and measured preparation
time to request improved density or coverage before the current image runs
out. A full-plan image of at most 1.2 million pixels fills newly exposed
areas. Its clip excludes the current scene rectangle on the same stage as
the detail bitmap. The retained edge is guarded against filtering outside
decoded pixels and snapped inward to physical pixels. The overview uses the
exact inverse of the detail's two shared hard-stop masks; two independent
polygon clips can otherwise each include a shared pixel. The complementary
masks add coverage within an isolated plan stack, without adding the backdrop
twice (#1555). Without the needed composition support, a fully covering
bitmap can still paint; an uncovered view goes back to exact SVG. Dragging keeps the
sharp vector reserve while it covers the camera. A pinch also keeps that
reserve for modest scale changes. A direct gesture forecasts from the
cadence of the sampled input. Its prepared bitmap replaces the reserve
when it improves density or visible coverage.

Architecture, floor lighting, furniture, LED strips and floor shadows share
one projected scene. Device faces, labels, routes and locks remain interactive
on the same live camera. Their positions stay fixed during zoom-in. During
zoom-out or pan the marker layer can renew its coverage independently. Before
the next plan template, the camera restores temporary marker writes so that
unchanged Lit bindings still match the authored view.

The cameras render the projected floor through a live viewport, including during camera gestures. A portable startup image approximates the floor with small affine triangles while retaining the same projected volumes.

The camera publishes one exact SVG view after the last input and retires the
temporary surfaces in that commit. Scene inputs are tied to the current plan,
rotation and theme, and an older preparation cannot overwrite newer content.
The short light crossfade uses the live SVG layers. If bitmap preparation or
the bitmap canvas API fails, View falls back to the vector camera with its
coverage reserve. Flat and the editors use their existing camera paths.

### Physical construction and openings

The canonical wall footprint, physical junctions and opening hosts remain the
only source of geometry. `iso-walls`, `iso-openings` and `iso-scene-*` derive
cutaway surfaces without rewriting wall axes, widths or opening positions.

Foreground wall selection uses the chosen yaw and tilt, with parallel
occlusion rays sampled across the floor in exterior-and-interior mode.
Camera framing and automatic eye-height levelling preserve that choice.
A rotation can trigger the wall transition after the camera settles.
For lowered walls, the boolean wall union and the jamb subtraction share
the same plan-coordinate rounding. The reveal's subtraction follows the
visible height of its host wall throughout the camera transition. At a junction,
any area of the standing wall above the shortened reveal stays filled. The
visible reveal keeps its authored plan vertices.

Windows have masonry below their sill; reveals start at the sill, the neutral
white frame reaches the cut and handles face the room. Doors and passages
have a lintel. Gates use the accepted metal sections, ribs and vertical handles.
Round columns retain a smooth projected ring.

UI-063 (#1555) removes the decorative extrusion along the outside of the
floor; the soft ground shadow remains. The cached floor-level wall footprint
uses the full wall-width union, including partition joins and columns. It
continues under windows, while doors, gates and passages cut through it.
Its white base, tint, outline and hatch use the same path and scale rules
as Flat. When both masonry surfaces in transparent wall mode are explicitly
at zero opacity, omit the base paint as well so the room floor remains
continuous. The floor worker prepares and persists only the needed base
paint paths and hatch depth; a floor without windows reuses the flat union.
The renderer retains eight keyed bases and counts synchronous misses in
the warm-switch guard. This is not a second wall model or a new saved setting.

Opening flips, host face, hinges and hardware follow the same leaf. Live
positions come from the ordinary opening resolver, including manual states,
entity availability and inversion. Unknown bound leaves keep their neutral
unknown indication rather than a fabricated open position. Supported states:

- doors: one swing leaf at up to 50 degrees, or the existing translated slide. A swing leaf defaults to the face it opens towards and can be placed at either face or the centre. The reveal and the optical barrier keep their own physical inputs (#1475);
- gates: paired leaves up to 90 degrees, or the supported slide;
- windows: 1–4 independent leaves with side opening up to 65 degrees;
- existing `hinge:top`: the accepted 2.5D depiction tilts up to 30 degrees
  around the lower edge, rather than the former symbolic parallel translation;
- passages: no moving leaf; the architectural opening and lintel remain.

`hinge:top` is not migrated or renamed. Flat symbols, contact/cover bindings
and resolved amounts retain their existing meaning. The visual interpretation
and its older-plan witness must be noted to the owner before release.
No physical curtain/shutter model, user opening height or new opening type is
introduced. The handoff's 80 cm doors and special partial states are fixtures,
never production defaults.

Closed opaque leaves and the artificial-light boundary share the selected
physical face from #1449. Transparent/open leaves and each shade section keep
their existing optical meaning. Floor sunlight lies below furniture; furniture
adds no light source or HA service action.

### Furniture and live overlays

The 60 inert companion SVGs in the furniture pack carry accepted part heights
and profiles. One generated, fingerprinted lazy registry supplies both the
plan and the standalone developer gallery. No mesh is saved in configuration.
Width/depth, rotations and mirrors use the existing decor box; model parts use
their accepted height recipe. The Flat designer art and legacy IDs are retained.
`FURNITURE.md` describes storage, the generator and workstation links.

Faces share the accepted translucent matte/glass material and camera depth
with masonry/openings. A nearer wall occludes furniture, while the far-wall
monitor remains visible. Sunlight remains on the floor; room lighting also
affects the mounted equipment and its separately placed computer tower.

Devices, contacts, LED strips and room labels keep their saved plan anchors.
The default wall cut is 140 cm. The 3D lock badge is centred along its opening
and its top follows the configured wall cut. Its body is 62% of the base
device diameter. The gap between its outer rim and the physical wall face
is half the outer diameter. Exterior doors keep the lock indoors. An interior
door places it opposite the opening direction. The native body, rim and glyph
share normal depth and hit testing with 3D devices (#1748).
Device and label edges use fixed gray. Zigbee and battery edges use a darker
version of their own colour. Device glyphs, values, badges, Zigbee, charge,
locks and room captions share a reading direction. On the four diagonal
views they follow the existing two plan axes. In each straight-on view the
text and glyphs read horizontally. The device's own icon angle still applies.
Bodies, anchors, hit targets and downward depth follow the actual camera.
The Zigbee number is a caption outside the device body mask (#1536).

A nearer wall masks covered parts of device bodies and badges. The shared
outline has independent surface masks: opaque masonry hides its covered fill,
both rims and wall returns. The rear and front paint once per component in
the farthest and nearest member's normal paint order. The complete boundary
is projected as one plan surface before the screen-vertical extrusion, which
keeps straight wall-normal returns straight. The Zigbee caption stays outside
the body mask (#1482, #1536, #1538).

Main value capsules and satellites rotate about their measured centres with
their text. Around an authored wall contact, the shell uses the support of
the rotated faces to preserve clearance along the wall normal. Both contact
sides are preserved at right-angle corners, including rotated corners. The
raised contour, body mask and hit shape follow the resulting display, while
contact membership and saved layout use the original plan coordinates.
The room captions and their metrics and Area links are painted over masonry
and furniture. Their room-fit and Area link inputs retain the native keyboard
and touch policy. Filled shadows project directly underneath onto the floor.
Shadows are SVG geometry clipped to the floor and visible structure in world
coordinates. The clips and geometry share the authored scene view box. The lock card and its confirmation own lock
actuation. LED light remains on the floor while the tape and its hit target
use the raised plane.

Space appearance uses room border colour and opacity to tint the opaque white
wall cut. In 2.5D the side masonry also has an opaque white backing: wall-fill
opacity is the tint strength, not see-through masonry. At zero tint the sides
are white; glazing and real gaps are not backed. Flat and the editors retain
their original opacity semantics. The UI-062 architectural tone follows the
camera-facing normal. Similar static room fills get a small mid-tone offset;
live room scales retain their original colours. Thin adaptive floor contacts
and vertical ridges are clipped by the already-visible face; coplanar seams
are excluded.

The opt-in **Allow transparent walls in 2.5D** space setting (#1518) uses
actual opacity for the side fill and for the cut separately. Translucent
surfaces retain their directional shading and reveal the parts of the plan
behind them. A surface with zero opacity contributes no paint or visual
occlusion. Masonry around openings and columns shares the same rule.
Opening frames, glass, furniture and raised device overlays keep their own
materials. Geometry and sun/light barriers still follow the physical plan.
In both wall modes, each visible opening face is painted as a continuous
contour at its existing depth rank. Physical holes, separate visible regions
and edges between opening materials remain in the silhouette (#1541).
Shared edges align at T-junctions before rounding the paint coordinates, so
hardware cutouts do not leave diagonal seams across door leaves (#1543).
Visible fragments of a continuous translucent surface are combined when
their actual overlaps admit a single depth order. A real order cycle keeps
local ranks and normal edge smoothing. The fill alpha applies to the paint,
not a separately composited bounding group. Padded coplanar opening joints do not draw vertical ink;
physical corners and real gaps still do (#1555).
Translucent masonry also reveals missing vertical lines at physical back
corners (#1560). These use the same adaptive stroke, clipped to their own
planes and sorted with openings and furniture. Back-facing opening masonry
is adjacency information only: it suppresses padded coplanar joints, never
adding paint. Only back planes with surviving ink enter depth resolution;
they cannot occlude other objects, cast shadows, or receive wall light.
Windows and doors use their own material. The
optional opening accent tints frames, leaves, reveals and all sill faces.
Its alpha controls tint strength. White and zero strength reproduce the
original material. Glass, shades, hardware and garage gates retain their own
materials.

### Caches and safe failure

The floor shadow clip reuses the same cut across equivalent projected
silhouettes and frame bounds. Device masks reuse identical measured geometry
per opaque scene and camera. Device anchors, body dimensions, face rotation
and glass surface depths all participate in the relevant cache keys. Recent
entries have bounded capacity (#1546).

Furniture materials sample the room-light field per part. Visible regions of
furniture are clipped against the foreground masonry. Furniture and stairs
ascending from this floor share the material opacity multiplier .65. Downstairs
retain the Flat symbol.

When the light target changes, the previous complete SVG and the incoming
one share a 500 ms opacity transition. They use distinct SVG IDs and blend
inside an isolated group. The latest target received during a transition
can start the next transition after the current one finishes. Camera changes
continue through that interval. Reduced-motion presentation updates directly.
The retained sunlight shares the live layer's animation phase: lamp toggles
neither restart settled window light nor reset a solar-threshold fade (#1509).

Raster snapshots inherit stage-owned variables and literal var() dependencies
from the product CSS and generated SVG. Unrelated HA theme tokens stay outside
the image, including tokens whose CSS blocks otherwise consume following
material declarations when reparsed (#1486). The camera animation keeps its
160 ms duration. The 230 ms wheel lease keeps late steps in the same gesture
and the precise Lit commit takes over from the prepared image. Once settled,
the scene keeps an opacity compositing hint and drops its gesture transform,
so the browser can paint the exact SVG at the new scale. A bitmap carries
the settled sunlight without restarting its CSS animation. The live SVG
continues to own the two-second fade across the solar threshold.

After zoom, the precise commit exposes the SVG and blends it with the last
bitmap at the same camera for 200 ms. The 300 ms target applies to the exact
commit. The fade starts after that commit and has its own 200 ms duration.
The scene uses complementary opacity and additive blending in isolation,
with devices and labels above the blend. A new gesture cancels the fade.
Reduced motion or an uncovered final view shows the exact frame immediately.

Physical geometry and projected variants stay separate. The structural LRU
remains bounded at eight entries; variants are keyed by saved quarter turns,
not yaw. The fingerprint includes the physical source, camera/profile and
structural algorithm. Pan, zoom and ordinary HA-only changes do not rebuild
physical walls. #1454 worker snapshots/codecs preserve the same camera and
round-column bases; persistent keys also include the build identity.

The volume registry is requested only when visible volume furniture needs it.
The WebGL floor-ink capture also waits for this registry before splitting
volume furniture from flat decor. A temporary 2D furniture symbol must not
end up in a cached floor texture underneath its 3D model.
The initial loading window/continuity waits for applicable assets but retains
its existing finite cap. A failed/mismatched registry yields the full Flat
presentation, not missing objects or an endless retry. A scene/furniture build
exception clears projected foreground, shadows and label masks in that same
first failed frame, renders all ordinary Flat decor, and leaves the next update
usable. Config/layout and the saved preference are untouched.

The existing per-source fallback latch and safe, non-private diagnostics remain.
Changed physical input or an explicit retry follows the existing lifecycle.
There is no public fault-injection flag; tests inject failures only in isolated
synthetic fixtures.

### Acceptance and limits

The original handoff is `DEV-HANDOFF-ff45c3ef.zip`, SHA-256
`25849fcbf0652186f93143844fd7255d0a905aabfdd4fb05087d428b0605fe00`.
The owner accepted comparison with its PNGs on a synthetic plan because the
separate private reference scene was not available. Record four camera turns
in light/dark themes at 1480×1080, DPR 1 and Fit. Differences in scene/browser
must not be reported as pixel-perfect equivalence. Product golden acceptance
remains separate and explicit.

Native card/panel/kiosk, off-centre projection round trips, hidden borders,
opening/shade states, safe actions, first-frame failures, gallery models and
workstation persistence/import are addressed witnesses. A laboratory
`--native` route alone is not proof of actual HA storage or ACLs.

There is no volumetric editor, free rotation, editable 3D mesh, automatic wall
binding of furniture or standalone static-card expansion. Dedicated cache
optimization and cast shadows from opening leaves remain deferred.
Testing, review, merge and releases follow `PROCESS.md`; this document adds
no new global gate or owner-GPU requirement.

## Architectural finishes (#1779)

A surface finish changes how the existing 3D faces are drawn. Apertures,
stairs and the cut wall shell retain their geometry and light blockers.
Tile repeats are expressed in centimetres. Room state fills draw above
the authored floor coating. Standard appearance and the content
fallback are used if a configured material or image cannot be drawn.

For exactly two masonry arms, the exterior side finish follows the accepted
physical mitre at right, acute and obtuse angles, including side faces exposed
by trimming the adjoining butt. Room and mixed joins keep the shell's apex
limits; fitted wall images extend only to the part of the exterior face the
shell actually exposes. Picking follows that same side; no wall or opening
geometry changes.
At a shared top cut, including lowered walls, a diagonal from the node to
the apex gives each half its own wall's top finish. Without an apex the
diagonal ends at the closing tip of the shell or at the middle of its chord.
An unpainted owner keeps its area unpainted.

At a camera-induced height step, a vertical face exposed by removing
masonry uses the base color and sky lighting of the nearest adjoining upper
surface. This holds across height bands created by sills and lintels. The cut
carries no texture. The shell compares the face with the intact wall at the same
height so ordinary sides, true ends and opening reveals retain their finishes
(#2130).

The shell raises the shared part of a joint to its tallest wall. A wall's
finish ends at its own height; above it, the taller wall owns the whole
raised part, both its top and its sides, also inside the lower wall's
rectangle (#2069, #2070). A raised side takes the taller wall's face that
looks the same way: a side or an end. Painting and picking read the same
regions from `wall-selection.ts`. The frame of a fitted image uses the real
wall height, which may exceed the section (#2071).

Paint uses a temporary, evenly lit 3D scene. It enables picking the
current visible floor, masonry and opening surfaces and reserves the
Properties panel before a selection. The draft stays outside the saved
plan until the server accepts the expected revision.
