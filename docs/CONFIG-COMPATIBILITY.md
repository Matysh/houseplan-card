# Config compatibility registry

## Independent 3D finishes (#2161)

`surface_finish_api: 2` protects the shared space `wall_cut_finish`, opening
`finish.leaf_edge`, saved opening tint and edge snapshots, and integer
`settings.wall_transparency_3d` (0–100). Clients with API 1 may keep these values
intact through ordinary edits. The transfer format is JSON 7 or ZIP with
`required_api.surface_finish_api: 2` when the extended format is used.
Previous files remain readable.

Startup stores and verifies a before-image, then commits the conversion as a
recoverable pair. Space `finish_appearance_version: 1` makes conversion
idempotent after a reset. Distinct or partial legacy wall tops remain in the
backup and the shared cut starts neutral. If the backup or write fails, the
stored pair stays available in its previous appearance and appearance writes
wait for a successful restart. The download command is
`houseplan/export/create` with `kind: "full"`, `migration_source: true` and
`migration_source_kind: "finishes"`. Restore that source with the compatible
integration and frontend if rolling back the migration.

## Space lighting and background (#2036)

An unmarked space gets the previous effective values from its own and then
its installation settings. In particular, an old plan with no background
mode stays static, while new spaces default to time of day. A marked space
(`plan_lighting_version: 1`) never inherits the retired general fields.
Temperature and Zigbee palettes keep their installation-wide owner.

Before a Store migration, the integration verifies a separate
`lighting_migration_backup` of the admitted pair. Administrators can obtain
it with `houseplan/export/create`, `kind: "full"`, `migration_source: true`,
`migration_source_kind: "lighting"`. Use the source with a version that
supports its data if reverting. House transfer v4 with `required_api.plan_lighting_api: 1`
requires a version that understands independent space lighting.

## Lamp models (#1778)

A furniture item of `spaces[].decor[]` may carry `light: {marker, active}` and
`elevation_auto: true`. Both are optional and do not bump the plan model.
`config/get` advertises `light_models_api: 1`; without it the card does not
offer models. On every write the server keeps at most one link per marker and
one shown form (icon, strip or model), drops a link to a missing marker and
leaves the item. When it had to change something, the response carries
`light_models.changed` and the card re-reads the plan. An older card that
switches a device to an LED strip therefore hides its model.
An older integration ignores `light` in the furniture catalog.

## Desk-computer workstation (#1451)

Optional `spaces[].decor[]` fields do not bump plan model11, Store or a ZIP
container version. A `furniture` record for `desk`/`desk_corner` may carry
`workstation: 'mounted'` and `workstation_tower_id`; its single same-space
`computer` endpoint carries `workstation: 'tower'` and no reference field.
The role enum and nonempty bounded string are declared in the furniture type
schema; semantic validation additionally requires the proper symbols and a
unique one-to-one link. A missing/duplicate/cross-floor endpoint or use on
another decor kind is not a valid new save. Other table types and roles are
not implicitly enabled by generic furniture categories or `ALLOW_EXTRA`.

The data remain ordinary positive furniture boxes, mirrors and angles. The
desktop components are derived from the desk; the tower stores its existing
world placement as a crop. No volume mesh, per-part heights, second geometry
model or camera is persisted. Existing plans without these fields keep their
boxes and identifiers without background migration. `lab_workstation` and
`lab_tower_id` are private prototype data, not compatibility aliases or an
automatically imported product API. Unknown furniture IDs retain their
existing readable/opaque behavior.

`config/get` advertises optional `furniture_workstation_api: 1`. A capable
client sends that exact integer on `config/set`, `space/delete` and
`plan/optimize`; it is not a new mandatory/base standalone-host handshake.
Before normalization and storage, the shared old-writer guard compares endpoint
presence, kind/symbol, role and reference by `(space.id, decor.id)`. Without
the exact marker, creating, changing or dropping that metadata or an endpoint
refuses with `furniture_workstation_client_outdated`; changing coordinates or
style while preserving the relationship is permitted. Boolean `true` is not
API version `1`. The marker grants no ACL, CAS, invariant or size-limit bypass.
Node intents derive their candidates from stored data and retain decor, so
they do not acquire this whole-document marker. View remains read-only.
Since #2044, the current editor no longer creates or manually detaches
computer pairs. The role fields, guards and render variants deliberately
remain supported for old plans and compatible writers; there is no migration
or rewrite on load. New placements use ordinary models and elevation instead.

Endpoint cleanup, history and copies use the existing transactional command
lane. A partial-object copy becomes standalone; copying a complete pair remaps
its own decor IDs. The roomless space-copy proof is
mirrored in TS and Python. Single-space import and whole-house append use
their respective complete/scoped decor maps; they never bind to source or
another floor's IDs. In an import, only a malformed optional relationship is
detached, with a server-computed `workstation_repairs` report and
`workstations_detached` warning. The objects remain; an orphaned tower is
reassembled when its existing bounds allow it. File-provided repair reports
are not trusted. Full-ZIP double parsing preserves the first server report,
and house repair metadata travels outside its closed wire document. These
repairs do not remove unknown/private fields to make a plan-only file pass
its independent privacy validation.

Full/space JSON containing the relationship uses `export_version: 4`, including
a raw migration-source rollback export; without it, the previous version
selection (1/2/3 as applicable) remains unchanged. A v1/2/3 document cannot
smuggle workstation metadata. The JSON reader accepts v4 only for its existing
`full`/`space` kinds: an extracted `kind: house` document is still refused.
The house ZIP keeps its existing export v4 and adds
`required_api.furniture_workstation_api: 1` only when the relationship is
present. Unsupported integer API requirements fail as `unsupported-transfer`;
malformed requirement values are invalid input. The physical archive remains
unchanged. This preserves refusal by older strict readers instead of silently
losing a pointer during remap.

Older cards cannot faithfully draw the split top-view computer; retaining raw
optional fields is not a promise of old visual parity. Downgrade does not
rewrite the plan or invent a migration. Keep a compatible backup before
editing with an older installation. Flat View/editor and PDF retain the
relationship's meaning through shared source crops; the static space card is
not given new furniture support. The volume camera/profile and the changed
3D depiction of legacy `hinge: top` are presentation contracts in
[ISOMETRIC](ISOMETRIC.md), not migrations of saved window data.

Introduced in #1451 and published in stable v1.86.0. This section sets no
retirement boundary for older data.

## Television on a TV cabinet (#1511)

The optional `tv_cabinet_id` field on a `tv` names one `cabinet_tv` in the
same space. Each cabinet accepts one television. Older configurations work
without migration. A server advertises `furniture_tv_mount_api: 1` in addition
to `furniture_workstation_api: 1`. Writers supporting TV links send
`furniture_workstation_api: 2`. Version 1 clients continue to edit computer
workstations and must preserve stored TV links.

Portable full and space JSON containing TV links uses `export_version: 5`.
House ZIPs containing TV links require `required_api.furniture_workstation_api: 2`.
Space copies and compatible imports remap the cabinet reference within the
floor. Import repair removes invalid references and retains the furniture.

## Plan-only house container (#1464)

This is a separate `houseplan-plan-transfer` ZIP, archive_version1, with a first
stored `mimetype` entry `application/vnd.houseplan.plan+zip;version=1`. Its
document is houseplan-export export_version4/kind house/model11 and requires
house_transfer_api1 plus literal transfer.plan_only=true. These numbers do not
replace the independently selected space/full JSON versions (including the
conditional furniture-link v4/v5 above) or full-backup archive_version1. Extracted
document.json is refused by the ordinary JSON ingress. Keep all old readers.

The optional handshake selects one upload route before sending bytes. A known
house prefix on an old backend gets an update notice without upload; a future
house version gets unsupported-transfer; the new house endpoint rejects a
non-house container before allocating staging. Full ZIP stays installation-
backup/admin-only; typed house cancellation is a separate writer operation.

All floor IDs and scoped structural IDs are mapped before cross-floor stairs.
Append does not repair target orphans or replace existing settings/layout.
Representable inherited appearance is materialized per floor; global palettes,
lighting, Moon and volumetric settings remain the target's authority. This is
not a pixel-identical snapshot. Original image bytes/EXIF are not anonymized.

The HA house cap is 576 MiB compressed/expanded and 512 ZIP entries; strict hosts
retain their lower 256/512 MiB caps. Background/decor and public storage limits
remain unchanged. Recovery uses its own typed house_import files+pair intent,
without saved Zigbee cache or full-backup slots. Finish any pending intent
before downgrading; a completed imported plan uses the existing saved model.

Plan transfer (#1464) shipped in stable v1.86.0. The separately verified website
editor and core artifacts (#1465) were published with stable v1.86.1.

## Shared command host (#1460)

Host extraction changes no saved model, JSON or archive version. The HA and
standalone adapters use one command implementation; historical pure imports
remain identity facades. `CommandPolicy.PLAN_ONLY` is distinct from resource
`InputPolicy` and refuses full/archive variants before creating a preview.
Legacy JSON cancellation deliberately retains archive-admin/no-op semantics.
Command API owns and closes preparation budgets before durable writes; callers
must not add an external strict scope with a post-commit timeout checkpoint.
See [CORE-HOST](CORE-HOST.md) for storage/content/lease guarantees and package
dependencies; packaging does not imply a published website or release.

## Explicit input profiles (#1395)

No schema/model/ZIP version changes. Installed HA keeps existing byte, storage,
backdrop SVG and geometry limits; the core's new `input_scope(STRICT_INPUT_POLICY)`
is an explicit opt-in for a future untrusted caller, not a Store/startup/save
default. It adds pre-decoder JSON/XML bounds and request-wide cooperative work
and time budgets, rejects non-whitelisted backdrop SVG without rewriting it,
and requires a full raster decoder. Deep-copy failures become safe domain
errors; overflowing JSON floats and malformed ZIP directories are refused at
ingress. No existing files are removed or sanitized. See
[audit and exact limits](security/1395-input-audit.md), including the requirement
for separate worker isolation/quotas before exposing a public server.

## Space opening defaults (#1649)

Optional space settings store centimetres in `door_height_default_cm`,
`window_sill_default_cm` and `window_height_default_cm`. Empty fields remove
their keys. Heights accept 1–600 cm and sills accept 0–600 cm. A missing key
keeps the existing baseline (128.8, 53.2 and 86.8 cm, respectively); dimensions
set on an individual opening override the space settings. Plan-only and full
exports carry these settings.

A server advertising `opening_height_defaults_api: 1` accepts
`scene_heights_api: 2` on config writes, including Optimize Plans. Clients that
send writer version 1 can still clear the older height fields; ordinary writes
from older clients preserve omitted opening defaults.

## Passage and gate heights (#1659)

Passages and gates accept the optional `height_cm` field (1–600 cm). When
absent, their opening and any gate leaves reach the current 3D wall cut. A
stored height remains in the plan even when a lower wall cut limits what is
visible. Plan-only and full exports carry the value.

A server advertising `opening_span_height_api: 1` accepts
`scene_heights_api: 3` on config writes. Previous writers keep omitted heights
on unchanged passage and gate records. Writer versions 1 and 2 still own the
height fields they support.

## Wall segment height (#1661)

Optional `height_cm` (1–600 cm) is an edge property of both room walls and
independent walls. The graph projects it to `wall_segments` and `partitions`.
Both plan-only and full exports carry the value. When absent, the segment
inherits the space wall section height. A server advertising
`wall_segment_height_api: 1` supports editing or clearing this property.

## Opening features v1 (#1024)

Optional spaces[].openings[].opening_features version1 does not bump model11,
graph or storage schema. Windows hold one side and 1–4 equal stable-ID leaves:
hinge start/end/top, optional manual/contact/invert and shade
enabled/manual/contact/invert. Explicit windows forbid parent contact/invert/
flip_h/flip_v. Doors/gates hold swing/slide, retained slide_direction and manual;
their parent contact/invert/lock remain authoritative.

Sliding gates additionally accept `slide_direction: up` (#1662).
The stored value survives rotation, while the older start/end directions
still follow the opening axis. The new value is valid only on gates with
the slide mechanism. Existing start/end values stay valid.

Doors may also store the optional top-level visual field
swing_position (#1475). The values are auto, negative, positive and center.
With no field the swing leaf follows its opening direction. A manual sign
follows the oriented physical opening basis. The choice is retained while
sliding and survives plan copies and transfers. Ordinary saves and reads
keep an absent field absent until the user selects a position.

Absence keeps the implicit old representation. Reads, an untouched dialog and
ordinary Save do not materialize it. Explicit leaf edits copy the old contact/
invert to two outer-hinged leaves before removing forbidden parent fields.
A bound unavailable source never falls back to manual. Known v1 is strictly
validated; unknown versions remain opaque/read-only and cannot be partly imported.

Physical axis normalization transfers whole leaf records once: reverse order,
start/end hinges, common side and retained slide direction on odd half-turns.
Active slides preserve the transported physical face using the type-specific
resolver. Node operations use endpoint lineage, not nearest-angle guesses for
large real rotations; unchanged reads and ACKs do not repeat the transfer.

Fresh config/get advertises opening_features_api=1. Compatible whole-document
and Optimize messages carry an outer marker of the same exact integer. Under
the write lock, before preservation/normalization, older writers may change
unrelated data only if every extended parent is semantically identical,
including geometry and removal. Boolean/number substitution is not equality.
Ordinary ACL/CAS/graph/fit checks still apply; no permission bypass is added.

Portable documents containing the extension use export_version3 unless the
workstation extension above requires version4; documents without either retain
their previous version selection, and versions1/2 are still read. ZIP container
format is unchanged.
Full/space transfer, recovery and history preserve nested settings. Plan-only
uses its existing source-removal semantics. Space Copy clears every contact/
lock, including disabled shades, retains local leaf IDs/manual values and proves
the complete TS/Python projection against the trusted original (#1227). No copy
geometry exemption is widened. Support uses a closed allowlist, scoped leaf
pseudonyms and shared entity references, never source labels or arbitrary fields.

Introduced in #1024 at `6057dcd21148e9992229e6151f4baa4681ef0052` and published
in stable v1.85.2. Implicit readers and old-backend refusal remain supported.

### Window sections v2 (#1669)

The window parent and its wall host remain unchanged. Version 2 extends its
stable-ID leaves with `hinge: fixed`, `door: true`, `opaque: true` (door only)
and manual `width_cm` in tenths of a centimetre. Doors use side hinges only.
Absent width means Auto; absent opacity means glazed. A fixed window retains
its contact configuration without using it; its shade stays active.

In the current format the parent span is `length × 240` centimetres. The
source decoder applies the declared cell size for archived plans. Manual widths and
doors enable the 20 cm window and 60 cm door minima; fully automatic windows
without a door retain their equal division and no new minimum. The sum and
physical fit use a 0.000001 cm tolerance; canonical writes retain the exact
normalized length of v2 windows. The first new feature upgrades to v2 without
changing old records or silently downgrading an existing v2. Reversing the
axis retains IDs, widths, fixed/upper hinges and bindings.

`config/get` still reports `opening_features_api: 1` for old tabs. The additional
`window_sections_api: 2` signals that sending `opening_features_api: 2` is safe.
Writers without v2 can carry unchanged v2 records through unrelated writes,
but cannot add, remove, modify or change the scale of these records.
An older cached tab can still be refused even for an unrelated edit if its
generic normalizer rounds an exact v2 length before sending it. Reloading the
tab restores editing; the server does not accept a lossy rewrite.
Authoritative geometry commands still preserve section meaning. Archives need
no new envelope version; older readers refuse the unknown extension version.

## Exact structural graph, model 11 (#1167)

`spaces[].plan_graph` version 1 is structural authority. `poly`, `wall_ids`,
`wall_segments`, `partitions` and `walls` remain derived projection ABI;
opening hosts add exact `tq` while retaining numeric `t`. Current graphs are
never inferred from changed projections. Old readers stay available for
untouched legacy input and older-backend View; an old writer cannot downgrade
or erase a model-11 graph. Legacy normalization is automatic at the first
structural write/import/Optimize, bounded from the original source, and saves
an immutable original pair before the existing durable paired intent.
Store 1.2, portable envelope/archive 2 and scalar migration passport 1 keep
their independent versions. The graph passport/source reference is separate.
Full/space/plan-only transfers, copies and Undo preserve graph closure and exact
hosts; support uses a closed pseudonymous geometry projection, never the source
backup. Config and portable limits are 16/32 MiB; oversized normal writes use
upload/token without changing HA's WS limit. See [PLAN-GRAPH.md](PLAN-GRAPH.md).

Projection equality ignores JSON object-key order, including nested opaque
properties, so Python write replies remain usable by the frontend (#1256/#1257).
Array order, fields and scalar values remain strict; reading a projection never
repairs a disagreement with its authoritative graph.

The beta.3 release repair preserves coincident legacy partitions with different
cm instead of merging them by their endpoint pair. The historical #478 source
keeps all four IDs and its separate 0/22cm carriers; TS, Python and the first HA
structural write share a complete independently constructed target. The retained
pre-graph Resize atom splitter uses the legacy materializer on its bounded
edited projection; current graph Resize keeps its explicit graph writer.

#1216 keeps model/store/envelope versions unchanged. `graph_change` v2 replaces
the repeated diagnostic base with a structural digest; v1 retains its former
server-authoritative behavior, including when client/server baselines differ.
The v2 format is selected only for literal `config/get.graph_change_api:2`;
unknown/older backends keep the v1 client path for Save and Optimize/Copy.
Canonical graph room-ID order is also projection order: legacy migration may
reorder JSON rooms and overlap layers, while stable IDs/bindings and space order
remain intact. Historical graph-source refs live at `passports.previous_backup`
and remain selectable through the existing admin-only source export.
Unreleased model 11 has no published stable sunset date for its legacy decoders.

## Compatibility lifetime and canonical migration (#1015)

Every actual superseded config/layout representation has a stable branch ID,
selector, old/current forms, source anchors, `since` (introducing commit and
first **published stable**), `until`, migration/proof and keep/remove decision.
The field registry carries a typed lifecycle passport even for current fields:
current/not-applicable never receives a fabricated expiry. The complete
[inventory](CONFIG-COMPATIBILITY-INVENTORY.md) links every current bounded
frontend/backend search hit to a branch or an explicit exclusion.

Support lasts through the second subsequently published stable after the first
stable replacement. Patch versions count; prereleases, betas and elapsed months
do not. `until` is the concrete second publication in the recorded release
sequence, with structured pending when it does not yet exist. Unknown provenance
or a non-equivalent replacement means explicit keep. Retirement is allowed
**after** that boundary, only with executed lossless migration and all-input
proof. Reached-until diagnostics do not grant removal/merge authority.
When changing a compatibility branch, establish its lifetime from published
releases. If that basis is unavailable, say so; do not substitute an old stable
snapshot. This product contract does not require the former task-packet generator;
task preparation follows [PROCESS.md](../PROCESS.md).
Older backend View remains supported, so its read-only projection stays; the
inventory records that boundary. Editors and other working code need no decoder
of their own (#1865).

`core/historical/config_migrations.py` owns decoder **v1**. The common locked Store fence first
finishes an existing `optimize_pending`, then migrates the square coordinate
frame (including old `geom_pending`) before scalar units. It handles ripple,
vacuum trail, uniform plan scale, independent Glow and every decor width and
text size the schema accepts; it removes dead segments and an already-seeded
show_all flag and the bounded inert weather setting. Explicit current values win. Explicit live-text units/attributes, unseeded discovery and ambiguous structural
ownership retain their documented readers. Current omissions stay absent;
current reads inspect selectors without copying all geometry. The Store fence
runs before migration-sensitive writes, backup and commands; plain WebSocket
config/get does not promise to write back a canonical pair. No geometry model,
Store1.2 or export/archive version is raised for these scalar changes.

#1861 composes the representable scalar decoder with the existing read-only
View projection. Full panel, embedded space cards and print consume this
projection from current or older hosts and cached snapshots. Only changed
branches are copied; layout-only refreshes do not repeat scalar projection.
It never updates the original pair, revisions or capabilities, or feeds
projected values back into a write. Config/layout imports, ZIPs and Store
recovery still use the server decoder. Standalone reads share the same View
boundary without changing their host capabilities. The width formula uses
the original source factor before the coordinate projection changes it.

References to ambiguous owners still need the existing readers. Since #1865
every width and label size the schema accepts is projected. Pre-square aspect remains an upgrade/restore
operation. Omitted room appearance still inherits; external screen profiles
are not rewritten automatically. Seeded discovery ignores obsolete show_all
in both card types, while unseeded discovery and manual hidden markers retain
their meaning. The full card's View roster uses projected settings; shared
settings readers for auto-save and provenance, and hidden-device seeding,
use the authoritative pair. Radar live bindings, LED supply links and
room climate bindings have separate owners unaffected by these scalars.
The conservative write-validation scope is independent of whether the
decoder can represent any pending scalar as a persisted value.

The first semantic change saves the exact original config/layout pair in
`config_migration_backup` metadata **before** either half changes. The target,
original snapshot, revisions and exact final metadata use the existing durable
paired intent. Recovery converges before another writer reads CAS revisions;
events are emitted only after durable completion. A failure retains the source
or its recoverable intent for retry. Config and layout revisions increase only
when their respective contents change. Metadata passport `config_migration`
versions the decoder, preserves unknown siblings and rejects unknown/corrupt
versions; it is not a wall-model counter. New stale writer inputs still pass
strict schema and structural downgrade guards before canonical scalar output.
The source pair is the ordinary Store-loader result; the pre-existing Store1.2
format hook for implicit background defaults is retained. Current absent
background mode still means Static and is not an expired representation. V1
does not reinterpret an invalid current/import background token as old data.

Setup runs this fence before Radar/trail consumers. Config/layout reads and
ordinary writers share it. JSON/ZIP import decodes the source before schema and
host proof; preview/revalidation snapshot the already-canonical current pair.
The existing model8→9→10 import/explicit-edit chain remains separately guarded:
silently guessing ownership on tolerated read-only geometry is prohibited.
Unknown fields and an already-current document round-trip without another
revision increase. Old backups do not require intermediate installations.

### Centimetre coordinates (#1842)

After pending repairs and the earlier square-canvas and scalar decoders,
HA converts each unversioned floor once. A missing historical cell is 5 cm.
With `coordinate_version: 1` one normalized span is 240 cm and `cell_cm: 1`
is only a compatibility copy. Unit preferences never choose a new floor's
coordinates. Exact graph points are scaled before projection. Scaled positions
and contact faces use the owning space; a robot route uses its destination.
Physical fields, angles, relative zoom and screen preferences do not scale.

Before enlarging a historical floor, the migration fits tolerated rounding
at the ends of continuous walls or partitions and at contacts between their
hosted openings. The resulting widths preserve the centres and exact anchors
and are checked with the current geometry rules.

Converter #1853 authors entirely in these fixed units. Its default compatible
download drops only the version marker, retaining the 1 cm shadow so
the receiving legacy reader derives the same 240 cm span. SH3D and IFC keep
plan-only privacy: old allow-lists reject the new metadata, not the geometry.

A cached config/layout pair is a read-only hint until the server supplies
current revisions. A successful migration advances **both** revisions and
invalidates old Undo. Writers must echo the advertised `coordinate_api: 1`
when replacing the configuration, optimizing, deleting a floor, copying a
device or writing positions on a migrated installation.

The working geometry (#1849) uses the same fixed span on both sides: 1 cm
is 1/240 of a normalized plan, not a snap step. Wall/column/opening geometry
receives only a projection into its output frame. Measurements, junction
limits, writer preflight, opening placement checks and displacement reports
use physical centimetres, including displacement reports for archived layouts.
The editor, View, live summary and contact renderers use fixed centimetre
conversions after adoption. Roof-window dimensions and wall-side measurements
use that same frame. The raw-input junction validators agree before adoption:
an unversioned floor defaults to five centimetres when the field is absent,
while v1 represents a 240 cm span. Inconsistent metadata fails at the source
boundary. Optimize and archive diagnostics may compare source evidence and
a candidate in their declared frames, using the same wall and opening passes.
The exact graph stores fractional coordinates and exact host parameters;
reprojection does not replace them with display-rounded values.

Pre-migration import and archive readers decode their source span. When the
panel or dashboard card reads an older plan, it converts a detached copy of
the configuration and positions before building View models. The same geometry
feeds Flat, 3D, cached View and PDF. This conversion keeps the accepted server
pair and its revision as received, and requires no write permission. A floor of
unknown coordinate version and its associated positions cannot enter View.
Cache entries generated with older projections are invalidated.

An HA-backed card admits editing (#1858) only after accepting the current
server pair with coordinate capability 1 and explicitly versioned v1 spaces.
A config-only refresh can revoke this evidence. A brief reconnect pauses authoring while
the card checks both live revisions and saved bodies. Matching evidence keeps
unsent edits. An incompatible or replaced pair retires their write generation. Pending
or incompatible installations retain the detached View projection and ordinary
device controls. An administrator with write permission sees the integration
update message when the accepted config is incompatible.
Radar setup and vacuum transforms still translate external coordinates, not
editor settings. A versioned radar owner requires calibration metadata with
exactly the fixed unit. A vacuum route without a known destination frame has
no live position; its stored calibration is not guessed or erased.

Run `node scripts/coordinate-unit-guard.mjs` to check the boundary in
TypeScript, Python and the converter sources. The guard recognizes historical
storage reads, fallbacks and values reaching geometry through aliases,
conditional assignments, numeric projections and Python keyword arguments.
`--scan` lists the file, function and rule for each match.
`scripts/coordinate-unit-exceptions.json` records the exact counts and reasons
for the remaining allowances. They cover archival decoders and verification,
raw import and Optimize, external calibration, PDF source inputs and the
converter's literal compatibility shadow. The checks reject added and stale
matches outside the exact named allowances, including new calls to retired
scale helpers. Screen, print and device projections keep their own units.

In #1856 the same expanded scanner and final detector settings checked
`a217d0f32d` and the integrated candidate. Recognized matches went from 1505 in 91 files to
205 in 32 files. TypeScript went from 1332 to 110, Python from
93 to 94, and converters from 80 to 1. The committed
allowances went from 431 to 95; the starting policy was written
before converter coverage. One expression can match several rules. These
counts measure recognized syntax and tracked data flow.

The conversion is prepared and checked off-store. An ambiguous position or
an unrepresentable result leaves the source in place. A position whose floor was
deleted takes the scale of its marker or room on a remaining floor. Without one
it has no scale and nowhere to appear, so the new pair does not carry it over
(#1995); the before-image keeps it. View applies the same rule. A separate verified
before-image is required even if a scalar or graph backup already exists.
A failed pair write rolls back; a pending intent is recovered before use.
To retrieve the logical **pre-coordinate** pair as an administrator:

```json
{"type":"houseplan/export/create","kind":"full","migration_source":true,"migration_source_kind":"scale"}
```

If conversion cannot complete and there is no converted pair, House Plan
enters coordinate recovery mode. Ordinary plan reads/writes are unavailable;
they never consume a mismatched or unconverted pair. The request above
returns `houseplan-coordinate-recovery.json` with both exact source Store
payloads, not an ordinary import document. Keep it together with a full HA
backup. Use a known-good Home Assistant backup of both stores to restore the
installation, then reload the integration to retry migration. Do not mix
payloads from different snapshots. The maintenance export is only available to
an administrator and does not change either store.

The first ordinary write that creates a space also requires
`coordinate_api: 1` and an explicit `coordinate_version: 1`. Settings-only
updates with no geometry do not create a coordinate frame. Browser warm
snapshots from the previous format are not reused.

Save the response's document separately. Restoring it on a compatible older
installation preserves the old units; importing it on a current installation
converts the original coordinates once again. Keep a full HA backup including
assets before downgrading: the JSON is not an archive of uploaded files.

An administrator can retrieve the original snapshot using the existing
read-only WebSocket export command (no new UI mode):

```json
{"type":"houseplan/export/create","kind":"full","migration_source":true}
```

It returns the original **logical pair** in the existing v1 portable envelope,
without current-model scalar materialization or storage writes. The internal
raw snapshot remains exact, including an old `geom_pending` intent. If that old
writer had already squared one config floor but not its layout, export completes
that saved intent on the detached layout copy. A floor still carrying `aspect`
keeps its original portable frame, so ordinary Import transforms it exactly once.
The saved snapshot and current durable pair are never changed by export.
Missing/corrupt source
is a safe error; writer/admin permission is checked again after the worker await.
Save the returned `document` as JSON and use ordinary Import on a compatible
version when reverting/downgrading. This does not restore removed file bytes:
files and retention are untouched. Never edit `.storage` by hand. Current normal
exports retain their existing envelope and materialization behavior.

### Removed from the v1.83 development runtime (Unreleased)

The `weather-option` deadline is v1.61.0: its replacement first shipped in the
published v1.60.2, followed by v1.60.3 and v1.61.0. There has been no runtime
consumer since that replacement. Canonical v1 now removes its valid bounded
input before current load/write/import, retaining the original source snapshot.
The duplicate `_saveSettingsDialog` deletion is retired in a separate cleanup
commit. An older backend may still hold the inert value; this frontend does not
interpret it. Strict schema acceptance remains as an independent stale-input
validator, not a working runtime reader.

The independent duplicate ripple **write conversion** in geometry cleanup is
also removed. Its read decoder remains for older backends. Other runtime
readers are kept for the precise reasons in the inventory; a reached deadline
does not erase an all-input boundary or a non-equivalent value. This section
describes the development line and does not claim that v1.83 stable is published.

## Device HA dialog entity (#1087)

Optional markers[].more_info_entity is an entity_id string or null; absence/null is Auto. The editor removes the field on explicit Auto and preserves untouched absence/null or stale historical data. Changed values and full imports validate type, format and binding kind; the backend has no HA registry, so runtime independently proves own-device membership, enabled/readable target and exact entity bindings. Changing binding clears only this override in the draft; changing tap action preserves it for the HA footer button. Full/space JSON/ZIP and ordinary marker history/Optimize retain it. Plan-only carries no markers; virtualized duplicate imports drop this HA reference. Closed support projections pseudonymize it in the shared entity namespace, with matching integration/relay wire schemas. No migration or model bump; older strict backends may reject the new field, so retain a backup before downgrade.

## Device threshold alarms (#1000)

Optional markers[].alert_sources is an ordered array of at most three closed threshold definitions: stable local id, threshold discriminator, attention/alarm level, exact own entity_id, optional single direct attribute, eq/ne/gt/lt/ge/le operator and a finite JSON number or exact string. Absence stays absent; deleting the last rule removes the field. There is no schema/Store/archive version bump or read-time rewrite. New invalid/future/external definitions are rejected; an unchanged opaque previous block retains the established previous-aware writer compatibility and remains inert.

Full/space JSON, ZIP, structural history and copies preserve definitions and raw value types. Plan-only exports and closed support projections omit device rules with the existing marker policy. Rebinding/copying preserves the definition but grants no source authority; virtual, foreign, disabled and missing bindings cannot read an old source. Pending and active confirmation state is per-card memory, never config/layout/history/export. Old strict backends may reject this optional field; remove rules before downgrading if needed. No services are added.


## Hidden Zigbee placement diagnostics (#1077)

No persisted config/layout/cache schema or version changes. Hidden/shown status
is derived from the effective local display roster and retained user intent;
it never rewrites a marker's hidden flag, HA binding or provider snapshot.
Rollback restores the former diagnostics without changing saved plans.

## Rooms letting sunlight through (#1078)

Optional `rooms[].settings.sun_transparent` is a strict boolean; absence means
false, with no inheritance, migration, model bump or write during reads. The
editor writes only true and removes the key when switched off, retaining unknown
settings. Full/space/plan-only JSON and ZIP, existing config snapshots/history,
Optimize and closed support projections preserve it. Space copy keeps its
existing geometry-only contract (no rooms or room settings are copied).
The field affects only sunlight, never room geometry or artificial lighting.
Keep a backup before downgrade if exact sunlight appearance is required.

## Own offline presentation (#1026)

No persisted fields, model/Store/ZIP versions or migrations change. The own
availability fact and eligible content opacity are derived runtime presentation.
Existing source, controls, marker appearance and LED settings are neither
rewritten nor normalized by state ticks. Reverting the task restores the former
paint without changing saved plans or backups.

## Dreame native recovery (#1048)

No config/model/Store/public trail format changes. The existing private
three-field provider tuple is normalized only for bounded coordinate-identity
comparison in the pinned ordinary Dreame passport; reads do not rewrite it.
A valid accepted snapshot updates the normal run and debounce. Old known-format
native values with a high frame recover without deleting Store or re-saving
calibration. Unknown formats and private/public projections retain their rules.
An old writer can restore the old transport-fence bug after downgrade; the
update performs no destructive downgrade migration or trail-store reset.

## Independent room appearance (#1037)


The space may also carry an optional **3D opening accent** (#1474) at
`space.settings.opening_accent_3d`, with six-digit HEX `c` and finite
opacity `a` between 0 and 1. The reader treats absence as neutral white at
strength 1. An older ordinary writer that omits the field preserves a saved
value. Space copy, full and plan-only backups, whole-house transfer and
support settings carry an explicit value. The portable house allowlist
includes the field. Wall tops continue to read `room_color` / `room_opacity`
and sides read `wall_fill`. The coordinates, physical wall cut, masks and
light profiles require no new persisted representation.

Optional Boolean `space.settings.transparent_walls_3d` (#1518) permits actual
colour opacity for both kinds of 3D masonry. Absent and false preserve the
opaque white backing. Copies and full or plan-only exports retain the switch
along with the existing colour fields. The setting affects paint only.

Optional `space.settings.lower_walls_3d` (#1777) selects which foreground
walls 3D lowers to 15 cm after the camera stops: `"facade"` (exterior runs
facing the camera) or `"nearest"` (the nearest walls that block the view,
including partitions). Absence keeps every wall at its own height and is the
value of new and earlier saved spaces; the dialog removes the key for
"Do not hide". New writes reject any other value, and the reader treats an
unknown value as absent. The setting is per space, independent of
`transparent_walls_3d`, and survives copies and full or plan-only exports.
It changes only the camera view: saved geometry, individual wall heights,
2D, editors, exported documents, lighting obstruction and HA data are unchanged.

Additive optional `space.settings.name_color` and `space.settings.wall_fill`
store `{c: '#RRGGBB', a: finite JSON number 0..1}`. New writes reject null,
booleans, strings and out-of-range alpha; zero is explicit. Compatible unknown
siblings survive ordinary writes. `room.settings.name_color` additionally accepts
null/absence, meaning inherit the complete space caption colour. Reset removes
only this key, independently of `fill_mode/custom_fill`. Room custom fill still
requires the room's own custom mode.

Legacy wall lines keep `room_color/room_opacity`. Missing caption colour resolves
to that colour with `min(1, oldOpacity + 0.25)`; missing wall-body colour resolves
to the source document's old `settings.fill_colors.wall_fill`, then white/1.
Python `normalize_room_appearance` returns an idempotent detached copy; config/get
projects it before selecting fields or a floor, without saving or changing rev.
Ordinary writes and export/import materialise this copy; import does so before
extracting/remapping a floor, preventing the target's global palette leaking in.
Ordinary previous-aware writers preserve missing new space keys from previous
effective values, but never preserve an intentionally removed room override.
The frontend also materialises legacy values before a General Settings save.
Geometry-only CONFIG_SCHEMA validation stays appearance-neutral; it validates
the new optional values but never adds defaults to a geometry operation.

New UI-created spaces have explicit slate wall lines/.55, slate captions/.8,
white wall bodies/1 and custom room fill/0. Copies keep source appearance.
Full/space JSON/ZIP, plan-only transfer and the closed diagnostic projection
retain these fields. No model-v10, store or archive version bump. The legacy
global wall-fill field is accepted for read compatibility, not ongoing inheritance.
Old versions cannot reproduce separate captions/per-floor wall fills after
downgrade; keep the original backup for an exact old appearance.

## Straight stair underside (#1653)

The optional boolean `spaces[].stairs[].undercut` belongs to straight stairs.
Only `true` on an ascending stair selects the stepped underside in 3D. Missing
or false means solid. Reversing a straight stair keeps the saved choice, while
converting to spiral removes it. Full backups and both kinds of single-space
transfer carry the field. No schema, Store or archive version changes, and
existing plans do not require a rewrite.

## Straight stair floor opening (#1839)

The optional physical length `spaces[].stairs[].opening_cm` shortens the floor opening of a straight descending stair, not the flight. Its raw value survives resizing, type changes, coordinate migration and plan-only export. Missing means the full length; a saved value is limited to one tread through the full length when rendered.

## Marker ordinary state source (#977)

Optional `markers[].state_source = {entity_id, active_states?}`; absent/null
is Auto. Changed writes validate a HA entity id and, when present, 1–32 unique
trimmed states of at most 255 Unicode code points (no CR/LF or reserved states).
Structural reads are opaque; untouched future blocks/keys remain lossless.
Changed invalid blocks and full imports fail semantic validation. Server
validation has no HA registry: runtime must prove ownership before reading.
Full/space JSON/ZIP preserve the marker field; rebinding/copying never grants
another device's authority. Closed support projections intentionally omit it.
No migration, model-version bump or background write.

Properties panel (#931) adds only optional `spaces[].plan_opacity`: a strict
finite JSON number in [0,1]; null, booleans and numeric strings are rejected.
Absence renders as 1 and stays absent until an explicit edit. Model v10 does not
change. Full, space and plan-only transfer, copying, support projection and
geometry history preserve the field. Older strict validators do not recognise
this field: keep a backup before downgrade; no automatic downgrade rewrite is
performed. Selection, collapsed groups, image ratio lock, unfinished fields and
colour/text picker state are session-only, never persisted config keys.

Full ZIP backup (#936) is a separate `houseplan-full-backup` container v1,
not a model-version bump (plan model remains v10). Its `document.json` uses
the existing validated export envelope and unknown-field round-trip policy.
Space/plan-only and ordinary-editor full JSON remain byte-contract compatible.
Saved Z2M schema1 gains optional `generation`; old caches without it receive
a digest generation. Portable snapshots contain accepted topics/maps/dates,
never source entry/job ownership; restore binds the current entry and marks
maps stale. ZIP intents extend the existing pair journal conditionally with
server-chosen files and cache state; legacy JSON transactions are unchanged.
Finish/recover a pending ZIP transaction before downgrading: older backends
cannot interpret that journal or the ZIP container. No load-time model rewrite
or file garbage collection is introduced.

ZIP preview cancellation (#971) adds only an optional transport operation id:
new uploads send `X-Houseplan-Operation`, and admin WS cancel accepts exactly one
of `operation_id` or the existing `token`. Legacy uploads/token cancellation
remain supported; no plan/container/store model, JSON bytes or durable journal
shape changes. The id and short-lived cancellation records never enter backups.

Portable repair (#973) changes no persistent schema, model or ZIP version.
Export and import share a copy-only recovery pass: stale radar owner/room/allowed
rooms/scale leaves the known block disabled with its sources/mount/calibration
intact; a vacuum route to a missing floor disables live positioning without
rewriting its matrices or guessing a target. Invalid/self/cyclic marker controls
and dependent marker values use explicit, reported neutralization. Only transfer
validators accept these dormant spatial references; normal Save/setup/activation
remain strict. Unknown compatible fields and temporarily absent HA entities are
not removed. Optional `transfer.recovery` is export metadata, never a permission
to skip checks: import discards this historical report without interpreting or
forwarding its shape and recomputes a bounded report from the actual candidate.
The report is digest-bound, and unchanged revalidation retains the same allocated
copy IDs. Source archives and working config/layout are not rewritten by export.

Room CO₂ (#920) adds optional `spaces[].settings.label_co2` (only exact `true`
enables it, absence means off) and `rooms[].settings.co2_source` (missing,
null or empty means automatic). Unknown saved source strings survive unrelated
edits but do not invent a reading. Geometry/model versions stay the same.
Full and space backups/copies preserve both fields; plan-only transfer keeps
the display flag but drops HA-bound room sources, including CO₂. Support
projection pseudonymises sources; capture applies the existing read ACL.

House Plan accepts some fields that are no longer written by the current UI.
They are not all equivalent: some preserve an old visual exactly, some are
losslessly migrated on an explicit edit, some are immediately discarded by
backend validation, and a small number still need a product decision.

The machine-readable source of truth is
`scripts/config-field-registry.mjs`. Every entry records:

- persisted path and type;
- inheritance level and default;
- whether the current UI exposes it;
- the runtime consumer (or the fact that no supported consumer was found);
- migration behaviour;
- the read-compatibility decision.

The registry started from the compatibility and internal-field debt identified
by HP-DATA-01 and has grown with every model change since. The schema itself is
machine-checked by `test/config-schema-parity.test.mjs` (#33): backend and
frontend enums agree except through an explicit allow-list, and every entry of
this registry resolves to a path of the generated schema manifest or to an
explicit passport. A field missing here is therefore a documentation gap, not
an unknown schema.

## Schema manifest and parity (#33)

The additive #1045 `houseplan/wall/node_delete` endpoint is gated by
`wall_node_delete_api === 1` in config/get transport metadata. Its intent is
only `{point}` with space_id/expected_rev; an arbitrary candidate is rejected.
Undo supplies before_space and must reproduce the complete current canonical
document through the same forward deletion. Independent original-carrier
lineage authorizes host IDs before strict opening/junction validation. The
existing atomic writer persists the result; config/model/Store versions do
not change. Older clients retain node_move API1; an older backend disables
Delete with update advice. A refused Delete inverse leaves local history and
cursor intact, including proof, revision and transport refusals.

The #803 `houseplan/wall/node_move` protocol is capability-gated by
`config/get.wall_node_move_api === 1`. It requires writer ACL and `expected_rev`
under the shared config write lock. The client sends the frozen point, target,
carrier key and stable split IDs, not an arbitrary edited config. The server
derives and validates the incident delta. Undo also sends `before_space`; the
server accepts it only when the same forward operation reproduces the complete
current canonical document, including every foreign/unknown field. Ordinary
`config/set` still cannot rehost a partition opening. No receipt, node graph or
new model version is persisted. Hover/preview/cancel of legacy plans are read-only;
Node-processing exceptions (#891) return sanitized `node_move_backend_unavailable`
before any config/revision change; unlike explicit domain proof codes this is
retryable and does not invalidate a node-history command. Unknown codes are
also refusals, never success. Existing clients remain compatible and storage,
expected revisions, proof barriers and capability version are unchanged.
only an accepted operation crosses the existing materialization barrier.
The independent host-ID ledger also read-normalises a copy of the original
durable record before deriving wall identities. It does not mistake an absent
legacy wall catalogue for a missing node, or trust the candidate's host IDs:
only original transverse-X interval/midpoint lineage permits a changed ID.

The Voluptuous schema in `custom_components/houseplan/validation.py` is the only
owner of the persisted config/layout shape. `scripts/dump-config-schema.py`
walks it into the deterministic `scripts/config-schema.json`;
`tests_backend/test_config_schema_manifest.py` regenerates the manifest and fails
on uncommitted drift. `test/config-schema-parity.test.mjs` compares manifest
enums with the exported frontend lists (`DISPLAY_MODES`, `TAP_ACTIONS`,
`SPACE_FILL_MODES`/`ROOM_FILL_MODES`, `OPENING_TYPES`, `VACUUM_TRAIL_MODES`,
`ZERO_WALL_STYLES`, `BG_MODES`, `SUN_RAY_ORIGINS`). Every divergence is blessed
in `scripts/schema-compat-allowlist.mjs` with a reason and an owning issue; an
entry that no longer matches a real divergence fails the test, so the list
cannot rot. Registry entries resolve to a manifest path or carry an explicit
`schema: 'allow-extra' | 'lovelace-card'` passport; implemented mechanisms cite
their code point in `enforcedBy`. `test/fixtures/config-lifecycle/`
(`oldest-supported`, `current`, `future-fields`) pins the load contract: each
passes the schema losslessly and future fields round-trip exactly.

## Offline inventory

Exported JSON can be inspected without uploading it or changing it:

```bash
npm run audit:config -- path/to/houseplan-config.json
npm run audit:config -- --json path/to/houseplan-config.json > findings.json
```

The auditor accepts either the config object itself or an export wrapper with a
top-level `config` object. It reports only fields known to the registry, shows at
most three example paths in human-readable mode and always exits read-only. With
no file it prints the current registry.

## Status meanings

| Status | Meaning |
|---|---|
| `decision-required` | Preserve the field until its supported UI/runtime fate is explicitly decided |
| `deprecated-read` | Current writes use another representation; reads preserve old data/visuals |
| `migrate-on-write` | A lossless current representation is materialised during the documented write path |
| `migrate-on-settings-save` | Removed from current settings semantics and dropped only when those settings are explicitly saved |
| `drop-on-validation` | A stale client may submit it, but backend validation removes it safely |

Unknown future fields remain outside this report and continue to follow the
backend's forward-compatibility policy. Absence from the report is therefore
not permission to delete a field.

## Revision-less config writers (#340)

The current frontend has sent `expected_rev` with every `config/set` since
v1.4.4. A client without that field may initialise an empty configuration store
at revision zero, where no newer work exists to overwrite. Once a document has
been saved, omission is a `conflict` and leaves the config, revision, backup and
events unchanged — including when the submitted document would otherwise be a
semantic no-op.

There is no version-based compatibility window for writes over a non-zero
revision. Without a server-issued token, an old client and a stale concurrent
writer produce the same request; accepting either would reopen last-writer-wins
data loss. This changes only the WebSocket write contract. Stored config,
model/store versions, exports and read compatibility are unchanged.
The same rule applies to `layout/set` (#356).

## Crash-resumable config/layout pairs (#491)

Full-card resume reconciliation (#902) is session-only. A full read intersecting
an own point-write is reread after settlement before authoritative adoption;
the ACK still comes from the original server operation. No pending position is
promoted into accepted cache, no server rollback or persisted Undo is added,
and newer external layout revisions retain their existing authority. An idle
View/kiosk still reads one pair. Config/layout schemas and CAS are unchanged.

`optimize_pending` is the durable authority for every paired config/layout
write: Optimize, Optimize Undo, full import and space deletion. Current intents
carry canonical target documents, their exact target revisions and exact final
layout-store metadata. The intent is written before either visible half and is
removed only by the final layout write after config and layout both match it.
On a persistent target failure, an explicit rollback intent restores the exact
before-pair, including its revisions and unknown metadata.

Before every runtime config/layout writer reads revisions or validates its own
candidate, the common write fence resolves a valid pending intent and reloads
both stores. Old CAS revisions conflict normally; point layout writes then
change only their named entry on the recovered layout. If recovery cannot yet
finish, the new write is rejected without deleting the intent or backup.
Startup invokes the same resolver before storage migrations. Legacy valid
intents without `final_metadata` retain their previous compatibility fallback;
there are no new persisted fields, store/model version bumps, export fields or
read-side repair semantics.

## Room hover information preference (#426)

`settings.show_room_tooltip` is an optional global boolean. Absence and any
invalid legacy/future value read as the historical enabled default; only exact
`false` hides the floating room information window. Saving the enabled value
removes the key. The field does not change room highlighting or device
tooltips, and does not require a model/store version migration.

An older frontend ignores the field and temporarily shows the room window. An
older backend preserves it through the existing unknown-settings policy, so a
new frontend restores the disabled behavior after upgrade. Full backup/import
preserves the setting and the privacy-safe support projection includes only a
validated boolean.

## Shared Zigbee signal visibility (#876)

`settings.show_lqi` is optional and accepts a strict boolean or `"low"` (#1130). Absence or
invalid historical values read as on. General settings stores Off as false
and removes the key for On; low-only stores `"low"`. No model/store version changes or read-side writes.

`space.settings.show_lqi_mode` is optional `inherit | on | low | off`. An explicit
on/low/off wins over every shared/card preference. Without a valid new mode, old
`show_lqi:false` remains a local Off; historical true/absence inherits because
old forms wrote true on every Save. Inherit removes both local keys; on/off
writes a matching legacy boolean mirror; low uses true. Unknown unrelated settings survive.
Only exact Lovelace `show_signal:false` is a card exception; true, absence and
invalid historical values inherit. Both visual card editors hide that legacy
option but preserve it on unrelated edits.

Full backup/import retains shared and local values. Space/plan-only transfer
and copy retain local mode without changing target global settings. Support
packages include only the valid boolean/low/enum, never current radio readings.
Older clients ignore the shared setting/new enum but read explicit mode mirrors;
inherited floors temporarily follow their old card default after downgrade.

Low-only filters only system marker LQI lines at the inclusive threshold 50.
The colour/band boundaries, chosen values/badges, tooltips and room metrics retain
their existing policy. Ordinary snapshots keep the same two boolean projections;
only a floor configured for low-only captures its distinct third presentation.
Static cards also invalidate capture when the need for that projection changes.
Before downgrade, enable the shared setting if that old appearance is required.

## Derived device contacts (#866)

No schema/model bump, shape selector, group/attachment ID or saved shell angle.
The anchor remains the icon-core centre in layout x/y/s. Only a proven safe
wall/device contact is saved continuously (nine-decimal canonical point), rather
than rounded to the placement grid. Save/load/export/import retain that point
and unknown sibling fields. Optimize rederives all-floor positive contacts
against candidate wall geometry; changed/removed hosts get no blanket exemption.
Snapping is session-local, ON by default; Alt bypasses only wall/device magnets.
An older client reads the same positions and shows independent shells; exact
contact preservation through an older Optimize is not promised.

#1003 adds optional `layout.<marker-id>.contact_basis` (no model/store version
bump). Version 1 contains `at: {x,y,s}`, `diameter`, `box: [left,top,right,bottom]`
in normalised plan units and optional `legacy: true`. Here `s` is the **space ID**,
not a group/attachment ID. Only a valid block matching the entry's exact authored
x/y/s participates. `legacy` records the old loose recognition of an explicitly
materialised legacy component; a new drag writes an exact reference instead.
#2041 adds optional `turned: true`: the marker was placed on a plan turned 180°,
so `box` is reversed in plan axes. Absent means an upright box. Older versions
ignore the field and still recognise the contact; a mixed-width group can then
align to its other edge until it is moved again.
No values, HA bindings, shell angle or displayed live positions are stored.
#1517 stores a proved original basis on an explicit individual size edit.
Per-card and screen profile scale stays presentation-only, as do derived
centres and limited diameters. Legacy reads consider only the authored card
size before profile overrides and the standard panel size.

Reads never migrate a document. Malformed/stale/future blocks remain inert and
lossless; changed known-v1 writes validate finite bounds/shape/identity and a 2 KiB
block limit. Each relative box coordinate is at most 64 core diameters, so a
finite but corrupt tiny-core/huge-face block cannot exhaust the spatial index.
Full/space JSON/ZIP retain the extension. Copy-space remaps `at.s`
only for a valid matching basis. Optimize uses the reference face when proving a
contact, not the possibly changed live value; removed wall hosts get no exemption.
Old frontends may drop constraints on an explicit point edit and cannot reproduce
the new reflow, but continue reading ordinary x/y/s. Older backends preserve
unknown layout siblings; the new paired materialisation is sent only after
`config/get.device_contact_api === 1` advertises support.

The first relevant metric settings Save can send optional `contact_layout` and
`expected_layout_rev` on existing `config/set`. Both revisions are checked before
its durable pair commit. An explicit multi-member drag/Undo uses a fresh **full**
`layout/get` plus `layout/set` CAS (`expected_rev`, `expected_config_rev`), patches
only its named placements and preserves foreign-floor/unknown siblings. It never
uses an active-floor projection as the replacement body. No live rendering writes
occur. Cancel/refusal restores the local draft; a lost ACK is reconciled by a read,
not a wholesale replay. These extensions add no new endpoint or permission path.

## Device battery indicators (#792, #807)

`settings.show_device_battery` is an optional global setting, enabled by
default on existing and new installations. Only exact `false` hides the
passive battery indicators; the exact string `"low"` (#807) keeps only the red
low state (`low`: below 20 % or a binary `on`); saving «All» removes the key.
This does not change a manually configured battery value badge, LQI or device
actions. The backend accepts only a boolean or `"low"`, and the privacy-safe
support projection includes only a validated value.

Frontends before #807 test `!== false`, so they read `"low"` as «All»: the
indicators come back on every battery device until the frontend is updated.
Backends before #807 reject `"low"` (the field was a strict boolean), so the
low-only mode needs the matching backend; frontend and backend ship together.

Full backup/import preserves the setting; importing a single space leaves the
installation's global preference untouched. Older frontends ignore it and
older backends preserve it through the unknown-settings policy. There is no
model/store migration and no persisted charge or per-marker source selection:
the own-device source and its current state are resolved from HA at runtime.

`marker.hide_battery` is an optional strict boolean added by #806. Only exact
`true` suppresses the passive battery for that marker; absence and `false`
inherit the global default-on policy. The device dialog stores the default as
absence. Full backup/import and the privacy-safe support projection retain the
boolean. Older clients ignore it, so no model/store version migration is
required. It does not select a battery entity or persist charge state.

`marker.hide_signal` (#867) is likewise an optional strict boolean; only exact
`true` hides that marker's system plan LQI line. Default/false saves as absence.
Explicit values/badges, tooltip and requested topology remain available, subject
to their existing effective display policies. Full/space export/import and the
privacy-safe support projection preserve the flag; no migration or background
write is required. Old clients ignore it. Physical ownership, live readings and
canonical topology representatives are derived at runtime, never persisted.

<a id="25d-view-setting-649"></a>

## 3D View setting (#649, #1514)

`settings.volumetric_view` is an optional global boolean for the whole
installation — every space, user, device and kiosk. Only exact `true` turns the
View into WebGL 3D on supported surfaces. Before v2.0.0 the same value selected
SVG 2.5D. Absence, `false` or anything else read as Flat. Saving `false`
removes the key. The backend accepts only a boolean
(`vol.Optional("volumetric_view"): bool`), and the privacy-safe support
projection copies only a validated boolean. There is no migration: the former
per-device, per-space alpha choice (`houseplan_card_view_v1` in the browser)
was never part of the config and is no longer read.

Frontends predating #649 ignore the field and show Flat. An older backend preserves
it through the unknown-settings policy. Full backup/import carries `settings`
whole, so the value survives.

## Moon (#661, #718)

`settings.moon` is an optional global boolean: the moon behind the plan at
dawn, dusk and night for every space, user, device and kiosk, with any
background (#718 — before it, only on "Follow the Sun"). Only exact `true`
switches it on; absence, `false` or anything else read as off. Saving `false`
removes the key. There is no per-space moon switch, and the effective
`bg_mode` of a space is no longer a condition: a space with a static
background, its own or the global one, shows the moon too. The backend accepts only a boolean
(`vol.Optional("moon"): bool`), and the privacy-safe support projection copies
only a validated boolean. New installations get `moon: true` in
`DEFAULT_CONFIG`; an existing config has no key and keeps its look after the
update (docs/SUN.md). "Reset to defaults" in General settings sets `true`. The
store and model versions do not change; there is no migration.

An older frontend ignores the field and shows no moon; a #661 frontend with a
#718 config shows it only on `daynight`, as before. #718 adds no field and no
migration: an installation that already has `moon: true` with a static
background sees the moon there after the update, and the same switch turns it
off. An older backend preserves it through the unknown-settings policy. Full backup/import carries
`settings` whole, so the value survives; a one-space export does not carry
global settings.

## Stairs (#663)

`spaces[].stairs[]` is an optional bounded (250 records per space)
discriminated collection. `kind: "straight"` stores positive `length` and
`width` plus `direction: "forward" | "backward"`; `kind: "spiral"` stores a
positive `radius` plus `direction: "clockwise" | "counterclockwise"`. Both
variants carry stable `id`, continuous normalized centre `x/y`, scalar
`angle`, and an optional nullable `target_space_id`. Optional `color`,
`opacity`, `fill_color` and `fill_opacity` store the stair-owned screen style.
Their absence is the legacy form: renderers/dialogs resolve the current decor
default without rewriting the config, and the first successful Properties save
materialises all four fields. Changing the global decor default later does not
recolour a stair that already owns the fields.

Stair transforms follow furniture's continuous contract. Config writes apply
only the nine-decimal scalar cleanup to position, size and angle; they do not
use near-lattice snapping, and Optimize does not move them. Full backup,
support data and diagnostics retain the bounded records. Full import remaps a
known target space id and clears a target that was not imported; single-space
transfer cannot invent a link to an external floor. Deleting a target space
clears incoming links without deleting the source stair.

The collection is additive and requires no model/store version migration. A
current frontend renders and edits it; a legacy frontend ignores the objects.
The current backend preserves valid records through unrelated writes, while a
backend predating the field must not be used to edit a newer configuration.

## Sun-ray window face (#577)

`settings.sun_ray_origin` is an optional global enum: `inner` or `outer`.
Absence and an unknown read-side value resolve to `inner`, preserving the exact
pre-#577 source geometry without rewriting an existing configuration. Saving
General settings materialises a valid value; new installations start with
`inner`. Backend writes reject every other value. There is deliberately no
per-space override and no model/store version bump.

Full backup/import preserves the enum. The privacy-safe support projection
includes only a validated `inner`/`outer` scalar. Older frontends ignore a
preserved value and temporarily render the historical inner mode; a current
frontend restores the selected mode after upgrade.

## Summary panel namespace (#437)

`settings.summary_panel` is an optional shared versioned object. Absence means
that the frontend derives one localized default block without writing the
server; an explicit `blocks: []` remains intentionally empty. Version 1 bounds
the panel to 10 blocks and 20 values per block, uses stable block/value ids,
and accepts only entity state sources or the three built-in read-only values.
New entity and space references are checked identically at `config/set` and
`plan/optimize`; an unchanged old broken reference remains editable and is
shown as a warning.

Version 1 also accepts optional `weather: { enabled: boolean, entity_id?: string }`.
The weather source is a saved `weather.*` reference, checked for readability on
new assignments; an unchanged deleted source remains editable. Forecasts and
current weather are runtime HA data, never stored in this namespace. Older
clients preserve the optional object. The diagnostic support projection omits
weather configuration and its runtime data.

An old ordinary client that omits an existing namespace cannot erase it. A
bounded future version is preserved losslessly but stays inert in an older
frontend. Full backup/restore remains authoritative. Per-user/per-card show and
View scale preferences, HA states, registry snapshots, computed totals and
clock values are browser runtime data and never enter server config, exports or
support packages. `config/get.summary_panel_api === 1` is a runtime capability,
not persisted user configuration and not a store/model version bump.

Browser-local summary preferences are keyed by HA user, route, host and logical
card slot; the resolved summary-local key is the scale authority and the legacy
kiosk key only seeds its first load. A native Masonry slot is the top-level
card's index in `hui-masonry-view.cards` (dashboard config order, stable while
HA moves cards between responsive columns); a nested stack/conditional appends
only its composed descendant path. The `masonry-v2` marker separates these keys
from the older ambiguous DOM-path keys (#561), so earlier per-card Masonry
choices may need to be set again. While the canonical array or matching ancestor
is not available yet, preferences stay session-only and no guessed persistent
key is read or written (`summary-panel-identity.ts`).

The main HA panel uses a `panel-root-v2` slot at the route prefix supplied by
its shell (#1286), not a resolver DOM position or the currently visited foreign
HA page. If the canonical record is absent, readable version-1 legacy panel
records for this exact user/route/host can seed it only when their normalized
preferences agree. Reading does not rewrite or delete them; the next explicit
edit writes the canonical record. Conflicting historical records have no
recency evidence: they remain untouched and require choosing the preference
once again. Lovelace cards, other users/routes and future records are excluded.

The writer authority is explicit:

| Writer | Summary-panel authority |
|---|---|
| `config/set`, Optimize | Candidate; omission preserves the exact stored namespace, while explicit `blocks: []` remains empty |
| Full import | Archive is authoritative, including an absent namespace |
| Space/plan-only import | Exact global settings of the target installation |
| Optimize/Import Undo | Exact configuration from the corresponding backup |
| Create/copy/delete space | Ordinary candidate built over current global settings; no scope is silently remapped or removed |

Every row also preserves unrelated known and future settings namespaces. Only
the two ordinary WebSocket writers apply the caller's current entity-read
permissions to newly selected version-1 references; an authoritative restore
may legitimately carry a broken transfer reference for later replacement.

## Contextual Zigbee topology (#54)

Own-device LQI (#1029) has independent capability `zigbee_lqi_api:1` and an
authenticated read-only `houseplan/zigbee_lqi/subscribe` projection. Household,
admin and system-read-only users can read represented physical devices; no raw
inventory, IEEE, routes, MQTT topics/credentials or arbitrary topic parameter
crosses that boundary. The three topology commands retain their admin-only ACL.
The current room/marker scope includes hidden markers and exact entity parents.

This feed is volatile entry memory, not config/layout/backup/browser storage.
There is no new model field or migration. Existing `z2m_base_topics` serves
passive LQI independently of topology `enabled`; OFF/cache clear does not clear
LQI, and reset returns to the default `zigbee2mqtt` topic in a new generation.
New clients with older backends use the HA state/attribute fallback without
issuing an unsupported subscription. Old clients continue using HA data.
Connection/user changes discard the client projection, integration unload clears
the server cache, and snapshot session/revision prevent stale callback reuse.
The optional capability probe uses existing `config/get fields:['model_version']`
(#1053): the small model-tag body is ignored, capability/revision stay outside
the projection. `fields:[]` means a full document, so it is not used here.
There is no config adoption or schema change. Missing capability,
unknown command, unauthorized or invalid-format projection refusal retains HA
fallback without a retry loop. Detached full/space cards cannot reacquire it;
same-element reconnect rejoins the shared connection/user feed.

`settings.zigbee_topology` is an optional global object. Only exact
`enabled: true` activates the admin-only full-card View layer; absence,
malformed values and older configs are off. `z2m_base_topics` is a bounded list
of exact MQTT base topics: empty entries, wildcards, duplicates and control
characters are dropped. Disabling the feature retains valid topics; resetting
General settings removes the object.

Provider data are not plan/config fields and never enter plan backup/export,
support diagnostics or browser storage. ZHA remains connection/page-memory-only;
failed ZHA reads retain the previous cache with its original timestamp.

Since #912, successful validated Z2M raw maps and their original `obtained_at`
are stored separately in private, atomic HA Store v1
`houseplan.zigbee_maps.<config_entry_id>`. Its payload has `schema: 1`, exact
`entry_id` and at most eight exact-topic records `{map, obtained_at}`. No job,
transaction, session, timer, subscription or incomplete request is persisted.
Reload/restart restores maps as stale without MQTT work; age never deletes them.
Each map retains the 2 MiB / 1000 nodes / 6000 links limits. Unreadable, foreign,
future-schema or oversized storage is refused without an automatic empty rewrite.
HA's own corrupt-file handling may retain a recoverable `.corrupt` backup.
An explicit Update or saved OFF can replace rejected storage with a valid current
payload: an earlier read error is diagnostic, not a permanent write lock. Only
that action's real write failure refuses it; a successful write clears the read
diagnostic. Ordinary startup still preserves the rejected data without rewriting.

An accepted explicit Update durably clears that topic before publishing the new
request; failure/cancel/restart cannot restore the old map. A repeated Update
during loading joins the current job without clearing again. Saving links OFF
clears all maps and retires active jobs' right to write; unsaved dialog drafts do
not clear anything. All config writers use the same serialized hook. The clear
is saved before the OFF config write/ACK; a failed clear refuses the save. If the
subsequent config write fails, the cache may already be empty, never resurrected.
Changing topics only hides unconfigured maps, not deleting them. Capacity refuses
another topic rather than evicting a successful map. A failed new-result save may
leave a live map visible with an explicit non-durable warning.

No model/config migration is required. The settings' unknown-key policy remains
unchanged. The frontend requires both `zigbee_scan_api: 1` and
`zigbee_maps_api: 1`; older backends show an update/restart hint, never silently
fall back to browser MQTT or keep-on-refresh-error semantics. All three scan WS
commands require a real HA administrator, independently of editor `admin_only`.

## Vacuum map routes (#162)

#1002 adds optional `marker.vacuum.trail_color: #RRGGBB | null` and
`trail_opacity: number | null` (finite, 0–1; booleans/strings refused).
Absent/null fields independently use `#64B5F6`/0.7 without materialising config
or migrating Store versions. Full JSON/ZIP and space JSON retain appearance;
closed support projections intentionally omit it. Untouched dialogs retain
absence, and appearance saves preserve the latest source/routes/calibration.
Old strict backends may reject the new fields: keep card and integration
versions aligned, and back up before a downgrade.

#940 adds optional `marker.vacuum.new_run_after_dock: boolean | null`. Only exact
true enables the position-only dock policy; absent/null/false remain Off with
no read-default migration. Full/space transfer and marker copy retain it;
plan-only transfer contains no markers. Optimize, calibration and unrelated
edits preserve the setting. Native path/session information always wins.
The new backend advertises `vacuum_dock_restart_api:1` in a fresh config/get;
the full card clears this runtime capability on foreign HA/user replacement.
Unsupported/unverified backends show a disabled switch while retaining true.
The config/layout/model and trail Store versions stay unchanged; bounded dock
proof is private Store metadata, not a public schema or exported history.
Before a backend downgrade, back up and remove the unsupported field with the
current writer: an older strict vacuum schema may reject it. Off reverts only
the opt-in fallback; it does not disable source-first/explicit-empty behaviour.

`marker.vacuum.map_routes` is an optional array of
`{ id, source, map_id, space, calibration? }`, at most 32 per marker, with `id`
and the pair `(source, map_id)` unique inside the marker. It requires no model
or store version bump: absence reads as the historical behaviour.

Reading is lossless in both directions. When `map_routes` is absent or `null`,
every valid `calibration[map_id]` is an effective route into the dock's space,
so nothing is migrated on load and an ordinary save of other marker fields
leaves the vacuum block untouched. Any array is explicit authority: an empty
`map_routes: []` means that no route is configured and suppresses every
retained legacy matrix. The first explicit routing edit converts the whole
legacy dictionary at once and needs an exact source to do it; partial
conversion is refused, and `calibration` is removed only after the config write
succeeds.

Semantic validation is change-aware: an untouched legacy or future-shaped block
never blocks an unrelated save, while an edited one must be valid or the write
is refused atomically with `invalid_vacuum_map_route`. A full export/import
round-trips routes verbatim. A single-space export drops routes that point at
other spaces and counts them in `dropped_marker_links`, because their target
would not exist in the imported document. If that removes the last explicit
route, the export keeps `map_routes: []` rather than writing `null`, so a later
import cannot make legacy calibration authoritative again.

Downgrade: an older frontend ignores `map_routes` and falls back to the legacy
`calibration` dictionary, which the conversion removed — such a plan shows the
robot only where a matrix still exists, and re-upgrading restores routing
without data loss because the routes themselves are preserved by the
unknown-fields policy. Server trails written by a newer backend carry
`route_id`/`source`; an older frontend ignores both and matches runs by
`map_id` exactly as before.

The trail Store remains version 1 (#872); runs add `path_format:2`, ordered
`paths`, quality/provenance and private generation/provider-map identity.
Known malformed runs are isolated without dropping other robots; unknown
future formats are not interpreted or rewritten. Legacy `points` projects
one contiguous fragment, never a flattened bridge through gaps. Downgrading
to an old writer may discard additive full geometry: back up the HA
`.storage/houseplan.trails` file first. Ordinary plan/support exports do not
contain trails. `trail/get` advertises `trail_format:2` and only exposes an
allowlist; source/job/token/raster fields stay private. Old clients ignore
additive fields and old servers retain the existing browser fallback.
Source-first empty updates expose empty paths/points and a bounded
`empty_integration` reason in format 2, so old format-2 clients cannot resurrect
the previous current from server geometry. Support/relay allowlists add only
the public boolean and reason; matching relay deployment precedes HACS release.

#1049 adds private bounded activity/pending/provisional fields to known Store-v1
runs, not plan JSON/ZIP or config/model versions. `trail_format:2` is unchanged;
`live_tail_format:1` and optional closed per-run `live_tail` are additive. Old
clients ignore the new tail; new clients without the capability keep the prior
format-2 behavior. Native raw data is retained across downgrade; the temporary
tail may be lost by an old writer. Restart/new-task pending native is projected
as empty paths/points even to old clients until a current read, never silently
deleted from Store. Unknown future whole-run formats are not rewritten.

## Stable wall identity — model v8 (#282)

#845 aligns the existing browser/server materialization contract, without a
new model or migration on read. Wall and draft-partition IDs reserve stairs
as well as rooms/openings/decor/partitions/columns; initial collisions use the
existing deterministic suffix rule, while a conflicting current identity fails.
Lineage ties, catalogue order and owner seeds use Unicode code points, not a
locale or UTF-16 ordering. Existing complete catalogue IDs remain intact.
Commit canonicalizes named coordinates to the nine-decimal storage contract
**before** twelve-decimal deterministic seed keys: raw odd multiples of
`1/8192` therefore do not establish a rounding defect between the runtimes.
Compatibility wall keys also retain the established #258 near-lattice boundary
before midpoint rounding; the stored geometry itself is not snapped again.

Resize's coalesced handles are a read-only interaction projection, not the
persisted atom index (#832). Before a candidate crosses this write barrier, it
restores the existing structural order/IDs and synchronizes the compatibility
contours of shared-ID consumers. An unchanged room may move a derived collinear
same-thickness seam point on its unchanged carrier; physical corners and fields
remain fixed. Otherwise it refuses. No schema/version change or repair on read.

Model v8 adds `space.wall_segments[]`, ordered `rooms[].wall_ids[]`, IDs on
`room_drafts[].segments[]`, and tagged wall hosts on room-wall openings. These
fields are authoritative for wall identity, thickness and opening ownership.
The historical `rooms[].poly`, `space.walls[]` and opening coordinates remain
materialised compatibility projections.

Reading a v7 store is side-effect free. A v8 wall catalog is materialised only
before a structural write, through **Optimize plans**, or when a v7 candidate is
imported into a v8 target. A v7-to-v7 import remains v7. Full and space-only
export/import preserve IDs; copy/merge deterministically remaps IDs together
with all references. There is no automatic downgrade from v8 to v7.

An older frontend may read the compatibility projection of a v8 config. Its
byte-equivalent legacy round-trip is accepted and the backend restores the v8
fields. If the legacy-visible structural projection changed, the backend
rejects the write instead of allowing thickness, draft identity or an opening
host to detach. A migration or transition conflict is fail-closed: the previous
config and revision remain unchanged.

The stale-client comparison is deliberately limited to contour-coupled legacy
geometry: rooms, compatibility `walls` and `open_spans`. Self-identifying
`room_drafts`, `partitions`, `wall_columns` and explicitly hosted `openings` may
change without rewriting the room-wall catalog, but still pass the complete v8
schema. Write-time sanitation and Undo preserve every surviving draft-segment
ID. If a physical `config/set` is rejected, the frontend restores the earliest
snapshot in that pending batch before attempting a best-effort authoritative
reload; rejected draft geometry cannot be promoted by a later gesture (#314).

Ordinary config/set also accepts a fully consumed independent wall promoted back
to a room wall (#996) only after a server-side proof of the same space, carrier
ID, scale, unordered axis, positive thickness and resolved opening geometry and
settings. This repairs Keep walls → Undo/Redo/recreate without changing v10,
reading or migrating any plan. Different IDs, partial residual rehosting and
combined physical/opening edits retain the existing refusal. Import and Optimize
do not opt into this ordinary-writer capability; their prior policies remain.

## Canonical zero-thickness walls — model v9 (#306)

Model v9 removed the separate virtual-boundary representation. A contour atom,
independent partition or then-current draft segment with `cm:0` became the only form of
a wall axis without masonry. `space.zero_wall_style` is optional and accepts
`dashed | solid`; missing or unknown values read as `dashed`. Dashed zero walls
transmit Glow and sunlight, while solid zero walls are exact line barriers.

`space.open_spans[]` and `rooms[].open_to[]` remain compatibility reads for v8
documents only. Explicit valid spans win; `open_to` expands to the full proven
shared boundary only when spans are absent. The first structural write,
confirmed **Optimize plans**, or import into a current target atomizes that
geometry into stable `wall_segments[].cm=0`, preserves surviving IDs, and then
removes both legacy fields in one transaction. An opening never blocks that
migration (#316): the atom carrying an existing opening keeps its positive
thickness (the zero run continues on both sides), an ambiguous carrier is
resolved deterministically (current host, then distance, thicker cm, smaller
id), and an opening with no usable carrier at all persists **unhosted** — a
valid degraded v9 state that is inert in the physics (no body, tunnel or cut),
renders by its own `x/y`, survives later writes untouched and may be re-placed
in the editor. Post-migration structural writes keep the fail-closed refusal
for an opening that LOST its carrier. Presentation,
marker and ordinary space-settings writes do not trigger the migration.

An opening is never moved onto a wall that is not its qualifying current host
— by the self-heal, the initial migration or a v10 write re-hosting a lost
carrier — when its interval there overlaps an opening that stays on that wall
(#1033). An opening whose own wall no longer qualifies is leaving and frees
its interval. Such a wall does not qualify: the self-heal leaves the opening
unhosted, the migration takes the next qualifying carrier by the same
tie-break or none, and a v10 write that lost a carrier refuses with
`opening-host` as with no candidate. Attaching it would fail the schema's
overlap check on every later write of the plan. The rule is mirrored in
`src/wall-segment-model.ts` and pinned by
`test/fixtures/1033-opening-overlap-guard.json` for both runtimes.

Import repairs, instead of refusing, an opening whose host the schema would
refuse (#1033). The repair runs on the raw document before the schema and asks
the schema's own host predicates on the same numbers. Openings that pass keep
their host in document order. Every other opening loses `host` and gets the
placement its next write would give it: a v10 or later document heals onto a unique
free qualifying wall, a v8–v9 document takes the initial-migration tie-break
among free walls. A placed opening's centre moves onto the wall (at most 1/50
of a grid step). The preview reports `opening_repairs`; keeping an opening off
its wall requires the content confirmation. Pre-v8 documents only lose broken
partition hosts; what their migration leaves unhosted is reported as
`legacy_detached` without a confirmation.

The transfer-only repair also understands a canonical exact `tq` on current11
and explicitly legacy10 hosts (#1238). Its numeric `t` must agree with that
rational; malformed or inconsistent intent remains a schema refusal. Scalar
and coordinate-frame decoding still precede this repair. Current graph hosts
are checked against their exact projection; a nearby repair computes a fresh
exact parameter and projects only that opening. The accepted graph and every
room/wall/partition projection remain subject to the unchanged strict schema:
repair never drops the graph or rebuilds its projections to hide corruption.
Current fit and overlap use the same collinear physical runs as the schema,
including valid openings across atom seams. Atom IDs within one such run do
not create a second candidate carrier, and every atom shares its interval
ledger. Distinct identity, thickness, properties or ambiguous branches keep
their existing continuity boundaries. A current host missing `tq` is repaired
through the same transfer path; an intact exact host remains unchanged.

There is deliberately no provenance flag. Existing v8 `cm:0` and atoms derived
from legacy virtual spans are identical. Consequently some old plans may change
line style or light transmission after upgrade; this is the accepted migration
trade-off. Canonical v9 export/import never recreates `open_spans/open_to`, and
downgrade after the first v9 structural write is unsupported.

## Ordinary wall chains — model v10 (#478)

Model v10 removes persisted `space.room_drafts`. Each accepted segment of the
Walls tool is written immediately as one ordinary `space.partitions[]` record;
the active chain id, ordered partition ids, path and per-edge thickness list are
session-only. Switching tool/editor/space, leaving the card or reloading only
ends that session. Accepted segments remain independently selectable walls and
are not resumed as a chain.

The v9→v10 migration converts every valid draft edge one-for-one into a
partition. A unique existing segment id is retained; a missing, empty or
colliding id is replaced deterministically from the space, draft and edge
index, with a stable numeric suffix when needed. Draft order and each edge's
`cm` are preserved, existing partitions are not merged, and the carrier record
is removed atomically. Malformed geometry or invalid thickness fails closed.

A current v10 document that still carries `room_drafts` is **healed, not
refused** (#529). The key is removed the same way the first migration removes
it: an empty carrier silently, drafts converted one for one into partitions.
Refusing it locked the plan completely — the card runs the same migration, so
structural edits were rejected before the request left the browser, and export
calls it too, so no backup could be taken to repair the file by hand.

A stale writer is identified where it can actually be identified — in
`validate_wall_model_transition`, which sees both the submission and the stored
plan: drafts appearing over a stored plan that does not have them are refused
with the outdated-client error, regardless of the `model_version` the client
submitted (a stale card echoes back the number it was given). The schema
invariant still refuses a non-empty carrier as the last line.

Import preview, full/space backup restore and Optimize materialize this legacy
shape before current processing, report converted draft/segment counts, and
never export `room_drafts` from a current configuration. A room accepted from a
closed active chain consumes only exactly coincident chain partitions in the
same room transaction. Cancel/Keep-as-walls leaves all accepted partitions
unchanged. Downgrade after the first v10 structural write cannot restore the
old resumable-chain behaviour.

## Canonical geometry on write (#224, #291)

Config and layout schemas canonicalize only named persisted numbers. Lattice
coordinate/size components use the exact nearest `k / 240` double only when
their deviation is below `1e-4` of one grid step; authored values farther from
a node keep the nine-decimal scalar storage contract. Backdrop transforms,
angles, lengths and normalized ratios always use that scalar contract. Common
storage helpers repeat the same idempotent operation for internal writers,
while the frontend adopts the exact candidate it sends. This removes ULP noise
without changing the schema, JSON number type, model/store version or visible
placement.

Decor uses an explicit box-geometry catalog shared by the frontend contract and
mirrored by the integration: `rect`, `ellipse`, `furniture` and `image`.
Their `x/y/w/h` fields follow the lattice rule above and `angle` follows the
scalar rule; image asset, opacity, mirror flags and unknown fields are not
geometry and remain unchanged.

The operation is lossless at the product scale and intentionally narrow.
`view_box`, `cell_cm`, `plan_aspect`, physical centimetre values,
presentation settings, colours, opacity/brightness/temperature, vacuum
calibration and unknown/future numeric fields retain their exact input values.
No recursive “round every number” migration is allowed.

Existing stores remain byte-for-byte untouched on read. Their geometry becomes
canonical on the next config/layout write; Optimize Plans is the immediate bulk
path. Optimize/Import/repair Undo restores the previous semantic geometry and
unknown fields in canonical representation, not the invisible noisy IEEE-754
tail. A repeated canonical Save with the current revision is a no-op and does
not invalidate the one-deep maintenance backup.

Optimize itself removes measured near-node tails before visible grid alignment,
then returns and compares the same storage-canonical config/layout pair as the
writers. Consequently the normal commit, durable pending recovery, update-event
reload and a cold read all converge on one JSON value set; feeding any of them
back to Optimize is a no-op (#248). Its separate lattice report counts cleaned
coordinate components and untouched authored off-grid values without mixing
their sub-pixel maximum with visible grid movement.

Wall-thickness compatibility keys use the same boundary without depending on
which side of it produced the key (#258). A `wallKey` endpoint already within
`max(pitch · 10⁻⁶, 10⁻⁹)` of a grid node is treated as that exact node before
midpoint quantisation, so `83/240` and persisted `0.345833333` identify one
stretch. Existing entries whose old midpoint key landed one grid step away are
read immediately by strict equality of their lossless `a/b` endpoint pair;
read does not rewrite config and does not broaden parent/child matching.
Explicit Optimize rewrites the compatibility key, retains `cm`, endpoints and
unknown siblings, and its next in-memory or backend storage round-trip is a
no-op. Legacy key-only records continue through the previous midpoint fallback.

Explicit Optimize also has one deliberately lossy wall-thickness repair. A
positive interval shorter than half a grid step may inherit its two equal
positive neighbours only when all three belong to one original straight room
edge and exact owners are unambiguous. One endpoint may be a room T-node: only
the interval `cm` changes, so that node and its perpendicular incident geometry
remain intact. An opening/open-span endpoint, two room topology endpoints,
unequal neighbours, a half-step-or-longer interval or conflicting owners always
block the repair. Normal read, render, Save and editor paths remain lossless;
only confirmed Optimize applies it, with the ordinary preview and server Undo
(#198, #273).

Explicit Optimize may also straighten a stored wall whose slope is non-zero
but no more than `0.25°` from an axis (#290). This is a confirmed lossy repair,
not a read migration or schema change. All coincident room-owner endpoints move
together, wall/opening identities are reprojected by the canonical pipeline,
and true diagonals survive byte-equivalent. Older clients continue reading the
result as ordinary polygon geometry; reverting code does not require a storage
migration.

## Open-passage opening type (#157)

`space.openings[].type` additionally accepts the literal `passage`. Its
canonical record contains only `id`, `type`, `x`, `y`, `angle`, `length` and
unknown extension siblings. The door-only keys `contact`, `lock`, `invert`,
`flip_h` and `flip_v` are inapplicable; their presence is invalid even when the
value is `null` or `false`.

New/changed records and every full/space import are validated fail-closed with
`invalid_passage_fields`. An already stored broken passage may survive an
unrelated write unchanged so legacy data cannot lock the whole plan; removing
bad keys is allowed, while adding or changing one is rejected. An explicit UI
save of a passage deletes all five known keys and preserves unknown siblings.
Stale binding values remain inert at runtime and create no entity subscription.

Older v1.64.x frontends do not know the literal. Downgrade is read-only
best-effort: do not edit an open passage with an old frontend, because its
fallback may show or rewrite it as a door. Before a permanent rollback, convert
saved passages deliberately in a current version; automatic conversion is not
performed because it would invent a leaf and binding semantics.

## Furniture mirror flags (#383)

`space.decor[]` furniture records may contain optional boolean `flip_h` and
`flip_v`. Their `w` and `h` remain strictly positive; absent flags mean the
historical unmirrored orientation, so no migration is required. Full, space
and plan-only transfers preserve both flags, while coordinate canonicalization
and Optimize leave them untouched.

The same field names already exist on door/window/gate opening records, where
they describe leaf direction. This is not a shared semantic field: openings
and furniture are validated, canonicalized and exported through separate
object schemas and allowlists. Older renderers ignore furniture flags and show
the original orientation; older plan-only exporters may omit them.

## Custom decor images and export v2 (#51)

`space.decor[]` accepts an additive `kind:'image'` variant with a lowercase
64-character SHA-256 `asset_id`, positive `x/y/w/h`, optional `angle`,
`flip_h`, `flip_v` and `opacity`. File bytes are not config fields and live in
`config/houseplan/assets`. New backend + old frontend is read-only for configs
that already contain this unknown kind: a current frontend exposes the tool
only after `houseplan/config/get` advertises `decor_assets_api:1`.

Portable export format v2 adds extension-neutral `decor_asset` manifest rows.
It records content hash and source availability but never embeds file bytes or
signed URLs. The importer continues to accept v1. A matching verified local
hash is reused; otherwise import requires confirmation and preserves the image
record as an editor repair placeholder instead of removing its geometry.
When the source blob and metadata are already absent, the canonical row has
`exists_at_export:false` and may have `mime:null`; that exact missing state is
importable in full, single-space and plan-only documents. Missing MIME is not a
general validation bypass: the availability flag must be a literal boolean,
identity/hash remain exact, and every supplied non-null MIME must be supported.
Before a permanent downgrade, remove all image objects with a current card and
then explicitly delete their now-unused files from the palette.

The #432 backend hardening does not change that schema, URL shape, export format
or `decor_assets_api:1` capability. A read-only user still resolves images used
by the saved config; only arbitrary unreferenced ids are now returned as
`missing`. Writers keep the full catalog contract. Authenticated and signed
exact content URLs remain valid, while integrity results are shared in a bounded
memory-only cache. Old and new cards therefore remain rolling-compatible with
the hardened integration; the cache is discarded on restart and needs no data
migration or downgrade step.

#434 keeps the same capability version and wire formats while tightening the
rolling boundary. Embedded `houseplan-space-card` instances call
`houseplan/assets/resolve` only after a fresh `config/get` returns exact
`decor_assets_api:1`; cached config from localStorage starts unverified, and a
later missing or malformed capability revokes a previously learned value even
when config content is identical. Positive and missing resolve results are
cached only for the same connection, config revision and id set. No persisted
field, schema migration, export-version change or downgrade action is added.

Decor quota now follows physical allow-listed hash blobs rather than trusted
catalog metadata. An exact re-upload may restore a missing or broken sidecar at
full quota because it adds no blob; the response uses `reused:false` to state
that the catalog entry was created by this request. Older cards can continue to
list and resolve valid rows and ignore this response distinction.

## Independent-wall opening host (#132)

`space.openings[].host` is an optional discriminated object
`{kind:'partition', id:string, t:number}`. Its absence preserves the historical
room-wall association. When present, the referenced partition in the same
space and normalized `t` are authoritative; the legacy `x/y/angle` siblings
remain a materialized compatibility projection for older readers. Full export,
plan-only export, merge and optimization preserve the host object.

Current writes validate the reference, fit and non-overlap. They also reject a
stale writer that keeps an existing opening but silently drops its host; this
prevents a downgrade from converting it into a nearby room-wall opening. Old
frontends may display only the materialized projection, so opening or editing a
hosted opening with an old bundle is unsupported. A missing/invalid host is not
re-associated automatically: current renderers fail dark and Plan offers an
explicit rebind.

The sole host-removal exception is the explicit Optimize reconciliation from
#276/#280. The server does not trust a client counter: it independently proves
that the old partition was removed, its complete segment is either one solid
outer boundary owned by exactly one room or one solid shared boundary owned by
exactly two rooms, the replacement wall envelope is not narrower, the
materialized centre/angle and every unrelated opening field are unchanged, and
no new slot overlaps. This capability is enabled only by
`houseplan/plan/optimize`; ordinary config writes and crafted candidates keep
the fail-closed `invalid_partition_opening_host` result.

New hosted openings and direct changes to `host.id`, `host.t`, `length`, host
span or host thickness reserve a jamb at both endpoints equal to half the
actual partition thickness. This is semantic delta validation, not a schema or
migration: an unchanged legacy near-end opening, an unrelated edit and a rigid
translation of its host remain valid and are never silently clamped. Full
backup restore intentionally uses the structural zero-margin fit boundary even
without a trusted previous config, so older backups remain restorable; the next
direct geometry edit must satisfy the current jamb rule.

## Four-phase background default and transfer (#146)

The schema remains `settings.bg_mode: static | daynight` globally and per
space; absence is still accepted for older files and the runtime's final
fallback remains `static`. New semantics are materialized instead of changing
that fallback:

- new integration config uses explicit global `daynight`;
- manual and Floors/Areas space creation writes explicit per-space `daynight`;
- storage minor v1.2 migrates a missing or invalid legacy global token to
  `static` once, while preserving valid global/per-space values, unknown
  siblings, revisions, and the other stores;
- full export/import always carries an explicit global mode, with legacy
  missing mode becoming `static` before preview/apply;
- a space export copies its effective mode into the exported space; a legacy
  space import without a mode becomes `static` before merge, regardless of the
  target installation's global setting.

Import preview and apply therefore operate on the same normalized candidate.
Explicit `static` and `daynight` survive same-instance and foreign transfer.

## Additive plan-only space transfer (#167)

`houseplan/export/create` accepts `plan_only: true` only for a one-space
export. The resulting version-1 envelope adds `transfer.plan_only: true`,
contains no markers and retains only canonical `rl_<room_id>` room-label
layout. Normal full/space exports never write `plan_only: false`, so their
existing document shape and lossless compatibility remain unchanged; an
absent field still means an ordinary export.

Plan-only data is a fail-closed allowlist projection of supported geometry,
presentation and content references. Known Area, temperature/humidity,
opening and decor bindings are removed and recognized live-text references are
frozen as `—`. Import rejects a true flag on a full export, non-boolean values,
or any document whose projected config, layout, placement or content owner no
longer satisfies that privacy contract. There is no persisted config/layout
migration: the new field exists only in the portable envelope.

## Legacy device tap action

The current `settings` tap action opens the existing House Plan device editor
only for a loaded writer outside kiosk (#1050). It is another literal in the
existing marker field, without a Store/model/archive version or migration.
Opening settings and saving another field preserve the original action,
`tap_target` and `tap_confirm`; generic transfer and device copying retain the
literal. An older frontend projects this unknown token to Info, never to Toggle
or Run. An older strict backend can reject a Save containing it; the existing
atomic rollback keeps the accepted document and draft. Back up before downgrade
and do not silently mass-rewrite saved actions.

The canonical marker token `tap_action: none` is an explicit saved no-op. It is
different from an absent, `null` or empty action: those values retain the
domain default (Toggle for a primary `light.*`, Device card otherwise). The
current frontend consumes short click/tap and keyboard activation before any
capability, UI or HA dispatch, while hold and context-menu paths are unchanged;
the current backend accepts the literal. Generic full/space transfer preserves
it without migration, while virtual duplication continues to omit tap action
with the other device-specific behaviour. On downgrade, an older frontend
safely projects the unknown token to Device card, but an older backend rejects
a subsequent config write containing it. Therefore rollback must keep backend
read/write acceptance until stored `none` values have been migrated to `info`.

The historical marker token `tap_action: cover` remains accepted indefinitely.
It is projected in the current UI as the universal **Toggle state** action and
keeps cover-first target priority at runtime. Merely opening and saving an
unrelated marker field preserves the literal `cover` token; once the user edits
the action selector, the current canonical `toggle` token is written. The UI
never creates new `cover` values. Unknown or unavailable cover capabilities
remain a safe no-op and are never replaced by a guessed service call.
An absent action on a primary `light.*` likewise stays absent on an untouched
Open → Save.

The universal `toggle` resolver uses the current HA registry as its capability
boundary. A disabled, orphaned or not-yet-verified device target is therefore
a visible/explained safe no-op; it is not silently retargeted to a sibling
entity and does not fall back to opening the info card. Entity bindings that
still have a live, enabled service target may continue to work while registry
metadata is refreshing. Persisted actions are preserved in both cases so a
temporarily unavailable binding recovers without a config rewrite.

## Space settings compatibility (#945)

`space.settings.card_name_scale` and `card_label_scale` are independent finite
0.5–3 multipliers. Each missing/invalid value reads the old numeric
`card_font_scale`, or 1. They replace that base rather than multiply it; room
`name_scale` and `label_scale` multiply the corresponding base. Ordinary Space
Save materialises both resolved new keys, including explicit 1 over a legacy 2,
and preserves the legacy key and unknown siblings for rollback. Opening a form
alone never writes configuration.

`show_device_battery_mode` is `inherit | all | low | off`; absence inherits.
An explicit local `all` wins over global `off`. The marker `hide_battery` flag
can only hide the resulting system indicator; explicit values/badges retain
their own policy. All full/static/snapshot/preview consumers use the device's
space. Inherit Save removes only the local key. Full/space/plan-only transfer
and the closed pseudonymous support projection retain these display settings.

Validated copies resolve legacy `show_borders` by the previous default (true
without a plan image, false with one) and set `hide_openings` to its inverse.
Absence still represents false; an unrelated geometry write does not gain a
redundant false key or an empty settings object. The read-side resolver applies
the same rule immediately, before any Save.
This intentionally replaces the formerly independent opening visibility;
objects, sensors, wall bodies and light geometry remain unchanged. Repeating
normalisation is idempotent. Persisting the validated copy stays in existing
write owners; there is no background write on opening settings.

An inherited static background with an active local colour becomes explicit
local static, preserving its current appearance. An inactive local colour under
global day/night does not become active. Selecting “As in General” clears both
local mode and colour in the draft; untouched effective values are never stored.

## Independent Glow compatibility

The historical space and room token `fill_mode: glow` retains its reader for older backends; #1015 canonical server v1 converts it before current use. Runtime projects it into an ordinary inherited data fill plus an
enabled Glow overlay; explicit `glow_enabled` / room `glow` booleans win until
their owning form is saved. #945 removes the Space suppression control; an
ordinary Space Save writes `glow_enabled: true`, while Cancel/read preserve the
legacy false. Room suppression is retained until its own redesigned form (#946)
is saved. Device light role `never` remains a distinct supported control.
A normal edit that replaces the legacy token writes the resolved boolean in the
same operation. Optimize Plans applies the same lossless, idempotent model-v7
migration while preserving unknown sibling settings.

Since #943 the uniform room-darkness feature is removed. Valid historical
`settings.fill_colors.glow_base` remains readable/importable/exportable but is
excluded from the active runtime palette and every rendering surface. Reading,
rendering and switching modes send no write. New defaults and Reset omit it;
an explicit General settings Save writes the active palette without this role,
preserving the existing save semantics for all other settings. No model/store
version bump or forced migration is involved. The legacy `fill_mode: glow`
still projects independent light pools with the existing explicit-boolean
precedence; it never revives uniform darkness. A diagnostic support export
includes only the ten active palette roles; a full user backup may retain the
raw legacy key. Downgrading to old executable code can restore its old effect.

## Space reference repair (model v7)

Missing `marker.space`, `marker.room_id`, `vacuum.segment_map` and layout
ownership remain readable by the permissive persisted schemas. They are never
rewritten during load or an unrelated Save. Explicit Optimize may map an
untruncated exact `space_<old>_<8 hex>` / `room_<old>_<8 hex>` import signature,
or use the production HA Area placement for an active real marker. Without a
valid target it removes the marker's missing placement but preserves its old
position for the owner-aware cleanup decision.

The same explicit Optimize candidate automatically removes layout entries only
for owners proven absent: missing room labels, removed marker tombstones, and
known devices or `lg_` entities absent from an authoritative HA registry/state
roster. A live owner in a deleted space is preserved unless the administrator
explicitly opts into removing its old position. A limited or unavailable
registry and an unknown/future layout namespace always preserve the entry;
nested vacuum mappings likewise remain stored and reported. This is a runtime
read-model decision, not a persisted migration: schemas, store/model versions
and the layout shape are unchanged. The pass is data-driven, undoable,
idempotent and runs even when `model_version` is already 7.

A one-space import uses its known id map (not a heuristic) to repair matching
orphan target references when the original space id is absent. Full restore is
unchanged. Space deletion now uses a revision-guarded config/layout transaction
and refuses active marker dependencies while another space remains; removed
tombstones keep their metadata and lose only placement fields owned by the
deleted space. Deleting the sole remaining space is the intentional exception:
all affected active and removed marker records survive with only `space` and
`room_id` cleared, preserving the empty-state contract. Older clients can read
every repaired candidate because the schemas and field shapes did not change.

Current `fill_mode` additionally accepts `custom`. Its optional color is stored
as `{c:'#RRGGBB',a:0..1}` in `space.settings.custom_fill` and, for an explicit
room override, `room.settings.custom_fill`. Missing or invalid historical data
is projected at render time through room → space → `#607d8b`/`0.18`; merely
reading it never rewrites the config.

Since #581 the room override is read only together with the room's **own**
`fill_mode: 'custom'`. A `room.settings.custom_fill` stored without that mode —
older editors wrote it when a room was switched back to "as the space" — is
projected as the space colour on every surface (card, space-card, PDF) without
being rewritten; the next save of that room through its dialog removes the
field. New saves never write `custom_fill` without `fill_mode: 'custom'`. The
field shapes and the backend schema are unchanged, so older clients read
configs saved by newer ones as "a room without its own colour" — the same
picture the newer client shows. Backend writes keep the strict shared
hex/finite-alpha contract. An explicit `null` is accepted at either level and
has the same projection semantics as a missing override.

The current space editor presents `custom` as the ordinary/default room fill
instead of offering a separate `none` choice. A historical space-level `none`
is still rendered losslessly until edited, then the dialog projects it to
`custom` with the existing/default color at zero opacity and materializes that
visually equivalent choice on Save. Newly created spaces use the same
zero-opacity custom value, so the UI change does not introduce a visible floor.
Neither zero-opacity custom nor `none` adds uniform darkness (#943).
`none` remains accepted by the model and exposed at room level,
where it is still required to suppress an inherited
LQI/light/temperature/custom fill for one room.

Rooms may also store optional `settings.temp_min` and `settings.temp_max`
finite numbers. Each absent or explicit `null` side independently inherits
`space.settings.temp_min` / `temp_max` (and then the product default). The
effective pair is sorted only at the read boundary, so a partial override is
not materialised merely because its inherited counterpart crosses it. Current
writers sort two explicitly entered values and omit cleared keys. The fields
affect only temperature room/tunnel fills. Older cards ignore them and may
erase them if they rebuild that room's settings after a downgrade.

## Per-marker light role and Glow appearance

`marker.is_light` is tri-state. Missing/null means automatic device-role
discovery, `true` forces the marker's own controllable entity to be a spatial
source, and `false` suppresses that own source. External `controls` are not
suppressed: they continue to contribute to room light state and counts without
placing a Glow pool at the controller. This intentionally changes the read
semantics of hand-written legacy `is_light: false`: older frontends treated it
like Auto, while current frontends treat it as Never. The historical writer
only emitted `true` or `null`, so ordinary UI-authored configs are unaffected.

`marker.glow_color` is optional and strict: `{c:'#RRGGBB'}` fixes colour while
keeping live brightness; `{c:'#RRGGBB',bri:0.01..1}` fixes both. Missing/null
uses the live source. Invalid objects fall back atomically to live values and
never partially reach SVG. `{c,bri:null}` is accepted for compatibility,
projects like `{c}`, and is canonicalised to `{c}` by the next marker save.
Older frontends ignore this field at render time and may erase it when they
rebuild the same marker after a downgrade; this limitation cannot be repaired
retroactively.

`marker.light_entity` optionally stores the leading `light.*`/`switch.*` for an
Always source with several controllable entities. It is copied literally by
full and space transfer: entity ids are instance-specific and are never
remapped. Missing/invalid selections remain stored, produce a dialog warning
and temporarily fall back to the normal deterministic selection; merely
opening or saving another field does not erase them. Older frontends ignore the
unknown field and may erase it only if they reconstruct that marker.

`marker.toggle_entity` optionally stores the exact own `light.*`/`switch.*`
operated by Toggle. Absence/null keeps the historical single-target resolver
and external-only controls groups bit-for-bit. A present active choice is exact:
temporary missing/unavailable/secure state never retargets it to a sibling. A
choice no longer belonging to the marker remains stored, warns in the dialog
and temporarily uses the historical fallback. New/changed values are
domain-bounded by lossless delta validation; an untouched future literal can
round-trip. Full and space transfer copy the entity id literally, while a
duplicate marker virtualised during space import drops the HA-dependent field.
Older frontends ignore it and may erase it if they reconstruct the marker.
`light_entity`, `toggle_entity` and `tap_target` are independent.

`marker.controls[]` additionally accepts `marker:<marker_id>` links to forced
plan sources. Runtime and old frontends continue to filter those strings out of
HA service calls. New writes validate target existence, forced-source role,
self-reference, duplicates and cycles; an already stored broken legacy link is
allowed to round-trip so unrelated edits cannot lock the plan. Deleting or
rebinding a target removes or rewrites references atomically. A space export
remaps links whose two ends are inside the exported space and reports/drops
links leaving it; full export preserves valid links literally. The explicit
portable recovery report (#973) accounts for invalid/self/cyclic links removed
from the copy; this is not a relaxation of ordinary control writes.

`marker.value_badge` is an optional explicit value satellite. Its absence is
the legacy compatibility state: the historical temperature/humidity heuristic
and global `show_temperature` gate remain in force. An explicit
`{enabled:false,...}` suppresses that heuristic; an enabled badge stores one
discriminated source and one of four stable positions. Unknown sibling keys in
the badge and source objects are preserved. New/changed records are validated,
while an untouched old broken source remains readable and round-trippable.
`derived_marker_state.ref` uses the same `marker:<id>` namespace as controls:
space transfer remaps an internal target and disables/counts a link whose
target is outside the transfer. Older clients ignore the field and may erase
it if they reconstruct the same marker after a downgrade.

`marker.display` gained a fifth accepted token, `value_static_icon` (#588),
beside `badge`, `icon_ripple`, `value` and `static_icon` (plus the read-only
legacy `ripple`). The shape of the field does not change and there is no
migration. A client older than the mode meets an unknown token at its existing
read boundary (`normalizeDeviceDisplay`) and projects it to `badge`: the marker
appears as an ordinary coloured icon. The degradation is visible but safe — the
stored value is not rewritten, and only an explicit re-save of that marker by
the user would replace it. The backend accepts the new token on write and keeps
accepting every previous one.

`marker.value_source` is an optional explicit source for the inner face of a
`display: value` or `display: value_static_icon` marker. Absence or `null` preserves the historical automatic
entity-state choice; an object uses exactly the same discriminated source
contract and formatter as `marker.value_badge.source`. A missing explicit
source stays selected and renders `—` rather than silently falling back. The
top-level schema remains lossless: unchanged future literals round-trip, while
new or changed values receive strict delta validation. Marker-id rewrites and
full/space transfer preserve, remap or report/drop `derived_marker_state.ref`
through the same reference seam as controls and value badges. Older clients
ignore the field and may erase it if they reconstruct the marker.

## Active marker ID uniqueness (#625)

At every write boundary, a marker `id` may identify at most one active record
(`removed` is not `true`). A tombstone and one active marker with the same id
remain valid: the tombstone records lifecycle history and does not suppress the
live marker's layout update.

The structural `CONFIG_SCHEMA` remains permissive so an installation that
already contains two active legacy records is still readable. The semantic
validator compares the candidate with the previously stored document: an
unchanged duplicate group may survive an unrelated save, but a new duplicate
or any edit that leaves the group ambiguous is rejected as `invalid_config`
with the stable detail `duplicate active marker id`. Removing/tombstoning enough
records to leave one active marker is the supported repair. A full import is authoritative and therefore
strict even when its source document contains legacy duplicates; there is no
automatic deletion or migration.

## Atomic marker writes (#442)

Writer/cache clarification (#890): the compatible LS_CFG wire keys are unchanged,
but cache bodies are isolated server-confirmed snapshots, never pending edits
labelled with an old accepted revision. Cache restore is a cold display hint,
not write authority. Public card-option updates retain the live document and
history; a different HA connection/user retires that authority and fences old
queued writes/replies until new authoritative reads complete. Its write queue,
pending count and optimistic rollback ownership are retired separately from old
in-flight transports; new reads/saves do not wait for those old replies. Vacuum routing
uses its canonical attempt; refused New acknowledgement restores only its own
attention while preserving newer discovery and accepted revisions. No schema,
model version, server ACL or revision wire format changes.

The Device editor builds a separate complete config candidate and treats a
successful `houseplan/config/set` response as the durable boundary. If semantic
validation, transport or schema validation rejects that request, the card
restores the preceding server-confirmed config and content fingerprint, rebuilds
the visible marker set, and keeps the independent dialog draft available for
Retry. A revision loaded after a conflict or newer local content always wins;
an older rejection cannot overwrite either one.

Layout placement, obsolete-layout cleanup and copied-file cleanup happen only
after config acceptance. Their failure can report an error and keep the dialog
open, but cannot roll back a marker already accepted by the server. This is a
frontend transaction contract only: marker schema, validators, revision wire
format and downgrade behaviour are unchanged.

## Persistent manual virtual-light state

The exact `virtual` + `is_light:true` + `tap_action:toggle` combination has a
shared operational on/off state. It is not a Marker/ServerConfig field: the
integration stores `{rev, config_rev, off[]}` under a separate versioned Store
key and exposes an optional `virtual_lights` snapshot in `houseplan/config/get`.
It is excluded from layout, full/space export, import and HA entities. Missing
Store data or a missing wire field projects to `on`.

Compatibility matrix:

| Frontend | Backend | Behaviour |
|---|---|---|
| old | new | Extra snapshot/event are ignored; the marker keeps historical #84/#94 behaviour and config remains intact |
| new | old | Missing snapshot starts `on`; an unsupported toggle command reports an error and creates no optimistic local state |
| new | new | Server snapshot is authoritative; revisioned events synchronize full and static cards |

Every current config writer reconciles the Store. Rename, move, hide and
unrelated edits preserve off bits for still-eligible stable marker ids;
binding/role/action changes, tombstones and deletion prune them. Re-entering the
triple therefore starts on. If `config_rev` skips the revision recorded by the
operational Store — for example after downgrade, an old writer or an interrupted
pair — all off bits are cleared rather than resurrected against unknown marker
lifecycle history. Older integrations safely ignore the separate Store on
downgrade.

## Marker Area provenance (#126)

`settings.marker_area_snapshot` is optional internal lifecycle metadata. Each
entry records one exact `device:*` or `entity:*` binding and its last accepted
non-empty HA Area. The map is capped at 20,000 entries and remains subject to
the 2 MiB config limit. Absence triggers a conservative one-time backfill:
positions move only when another Area-bound room or another space proves that
the saved point is stale; boundary, outside and ambiguous points are preserved.

Same-source full backups preserve the map. Full imports from another source
drop it together with discovery lifecycle lists, and space-only imports never
carry this global metadata. Old frontends ignore the field; defensive reads in
new frontends skip malformed entries independently. Rebinding and marker
deletion remove the obsolete entry, and provenance advances only after the
corresponding stale layout position has been deleted successfully.

Automatic orphan cleanup is fail-safe. It uses the full Device/Entity Registry,
exact live entity states and saved live markers rather than the filtered list
of icons that can currently be drawn. A completely empty relevant registry
namespace never deletes provenance. A binding missing from a non-empty full
registry is removed only after the same absence is observed in two distinct
authoritative revisions; the first observation requests one shared registry
refresh. This confirmation is runtime-only and restarts after a card remount.
Explicit marker deletion, rebinding and leaving registry-following placement
keep their immediate lifecycle cleanup.

## Wall junction limits (#329)

Junction limits (minimum 15° between neighbouring walls of one node, at most
six walls per node, a wall at least 20 cm long and never shorter than its own
thickness, 5 cm between non-incident nodes and node to foreign wall, at least
25 cm² of room interior left after the masonry) are a WRITE contract, not a
document contract. An existing plan that violates them stays valid and stays
readable: migration to the current model, JSON import, backup restore and full/space
transfer never run the check, and an edit that does not touch the offending
element still saves.

The gate compares the candidate against the pre-edit document **after both
have gone through the same wall-segment migration** — `commitWallSegmentModel`
on the card, `commit_wall_segment_model` in
`custom_components/houseplan/junction_limits.py` — and counts violations **per
rule**, not per subject id: a structural write re-keys contour atoms, so
subject identity is not stable across the barrier. Only a rule whose violation
count grows is a refusal.

Migrating the baseline is not a detail. The limits read `wall_segments`, so a
document older than the catalogue reports no walls at all and therefore no
violations, whatever its geometry. Judged raw, such a baseline turns every
inherited violation of a real plan into a "new" one on the first structural
write after the card is updated, and an unrelated edit is refused.

Compatibility matrix:

| Frontend | Backend | Behaviour |
|---|---|---|
| old | new | No change: the limits live in the card's write barrier, the backend contract is untouched |
| new | old | No change: an inherited violation is never re-judged, so an old backend's documents keep loading and editing |
| new | new | A write that ADDS a violation is refused in the surface where it was made — a toast naming the rule for drawing and Thickness, a stopped wall for Resize |

Intermediate wall-chain clicks in a current model-v10 document use the bounded
local write proof from #461. This is runtime-only: each accepted
`partitions[]` record and the WebSocket payload remain the same full config,
including unknown fields. A pre-v10 first structural write, any diff not proven
to be one active-chain partition append, and room creation from a closed chain
retain the full-space migration, physical and junction barrier. Old frontends
and old backends therefore see no new field or protocol, and a backend rejection
still rolls the complete pending physical transaction back to its earliest
snapshot.

## Optimize plans: explicit whole-plan maintenance («Оптимизировать планы»)

Existing and imported plans may still hold grid-bound coordinates between the
nodes. Ordinary grid-bound editor operations do not create more; explicitly
continuous objects are exempt (the snap contract itself is `CANVAS.md` §9). General settings contain
a **Plan maintenance** group whose action previews and then repairs old
data through all current passes: model upgrades, mandatory grid
alignment, exact open-span canonicalisation and wall-interval compaction.
Unlike live snapping, the explicit maintenance pass also replaces a stored
coordinate which is only one or several ULPs away from its node with the exact
computed node. That has no visible displacement but removes topology noise at
its persisted source.

Why an action rather than a silent migration:

1. It moves the user's data without asking. A house plan is a drawing;
   the card has no mandate to redraw it on a version bump.
2. A silent migration is unattributable. When a room looks 3 cm wrong
   the owner cannot tell whether the card did it or they did.
3. An update that touches stored geometry cannot be rolled back by
   downgrading the card. The explicit action has a one-deep snapshot and
   can also simply not be pressed.

`optimizePlans(config, layout)` (`src/plan-optimizer.ts`) is the pure
orchestrator. It converts legacy fields with an exact mapping, projects
`open_spans` (or the `open_to` fallback) into stable zero-thickness wall atoms,
calls the grid projection, rekeys exact wall endpoints onto moved rooms,
compacts consecutive atoms only when thickness and physical ownership both
match, and stamps `model_version`. Outer/shared transitions and changes of
shared-room pair remain exact breakpoints even at equal thickness. Unknown
fields are preserved and every pass is idempotent.

The explicit pass also repairs pre-existing near-axis room walls, saved wall
chains and independent walls after ordinary grid alignment (#290). Coincident
room-owner copies count as one physical wall and move as one endpoint
equivalence class. The preview reports the unique count, maximum physical
movement and unsafe skipped candidates; only Confirm writes, and Undo restores
the prior geometry. Exact axes and true diagonals are not candidates.

The optimizer deliberately does **not** alter backdrop calibration or saved
view boxes, deduplicate markers, or delete files. It may delete an unattached
layout entry only after classifying its owner against current rooms, marker
tombstones and an authoritative HA device/entity roster. Proven-absent room
labels, devices and group markers are cleaned; live owners are preserved unless
the plan writer explicitly opts into removing their old positions, and an
incomplete registry or unknown namespace always fails closed. The cleanup is
part of the pure candidate, Undo and idempotence contract. File collection
remains the backend's reference-aware scheduled job.

#892 adds a separate opt-in for proven-unused missing-space positions. Legacy
`grp_*` keys with no current marker/device/entity consumer can be classified
without a full registry; an opaque historical HA device ID requires an
authoritative full Device/Entity roster plus state-only entities. Unknown
namespaces, unknown fields, malformed records and unsupported model versions
are retained. Current room-label `k` remains live even if its `s` is stale;
an unused eligible record, including `k`, is removed as a whole. Hidden markers
are consumers. Exact import lineage repair runs before eligibility checks.
This is an explicit maintenance candidate, never a read-time migration.

The dialog anchors both source revisions, config/layout content, owner-proof
context, HA connection and the existing write-authority claim. It rechecks after
queued writes before sending the
same candidate with the anchored CAS revisions. Changed evidence requires a
fresh report and new consent. A reply from a replaced HA connection or user is
not adopted. Optimize/Undo use the existing Houseplan `may_write` policy, not a new
administrator-only rule; kiosk refuses these UI actions. Existing paired
storage intent/rollback/one-deep Undo and compatibility schemas are unchanged.

The shared Optimize/full-import Undo tail also retains its original HA transport
and connection/user generation through the paired reads and backdrop adoption
(#901). A foreign context or detach retires only its local UI completion; it
does not reverse a write already accepted by the original server. The new context
reads its own Undo availability. No persisted field or protocol revision changes.

`alignAllToGrid(spaces, layout)` (`src/align-grid.ts`) is pure: it
copies its input, never mutates it, and returns the new spaces, the new
layout and the report. The dialog therefore measures and commits the
**same object** — the numbers it promises cannot differ from what it
does. The resulting config+layout pair is sent to
`houseplan/plan/optimize`; the backend persists a durable intent before
either store changes, commits both revisions, and retains one snapshot.
`houseplan/plan/optimize_undo` restores it only while neither revision
has changed since the optimization. A crash between store writes is
completed from the intent on the next integration setup.

The grid pass deliberately excludes the complete transform of `furniture`,
uploaded `image` decor and `spaces[].stairs[]`. Their position, size and
rotation are continuously authored values (#383, #663), so changing even one of those fields would make
Optimize create debt from a normal editor operation. Other decor kinds and
storage-level numeric canonicalization keep their existing grid contract
(#477).

The pair returned by `optimizePlans` passes the same lattice-aware boundary as
the storage writers **before** visible Align and before `changed` is computed.
This boundary is required because the normalized grid step `1 / 240` has no
finite decimal representation: an exact node and a nine-decimal JSON echo may
be visually identical but not `===`. Update-event reload and a cold read
therefore receive exactly the pair retained by the preview, and a second run
cannot manufacture fresh coordinate noise (#248, #291).

Model v8 adds a second, identity-preserving stage at this write boundary
(#282). `materializeWallSegmentModel()` atomizes canonical room contours into
`wall_segments[]`, keeps the deterministic parent ID on one split child, emits
UUIDs only for genuinely new v8 atoms, and refreshes `rooms[].wall_ids[]`,
draft IDs and tagged opening hosts together. The historical `walls[]` entries
are regenerated from this catalog as a compatibility view. Reading or fitting
the canvas never runs this migration; only physical edits, Optimize and a
v7-to-v8 import may materialise it. Failure keeps the previous view, history
and persisted revision intact.

Guarantees are covered by `test/align-grid.test.mjs` and the orchestration/
idempotence case in `test/plan-optimizer.test.mjs`:

* every grid-bound element ends on a node; a rect's FAR corner too (a
  snapped *size* on an off-grid origin leaves the other side between
  the nodes);
* an opening ends on its wall, at whole steps along it, inside it, and
  **with the wall's own angle** — the angle is written, so it is part of
  the diff (AUD-158B1-02: an opening already on its wall with a wrong
  angle used to be returned changed inside `changed: false`, which made
  it unfixable);
* a stray opening with no wall within 6 steps is left exactly where it
  is rather than teleported;
* **idempotent across storage**: a second run in memory, after the lattice-aware
  writer round-trip, after update-event reload or after a cold read reports
  `moved: 0`, `changed: false`, and `latticeCoordinatesCanonicalized: 0`, and returns
  objects deep-equal to the first persisted result;
* the report is an **upper bound**, not a sample (AUD-158B1-01).

Before a changed preview can expose Apply, `checkOptimizeGeometry(config)`
(`src/plan-geometry-preflight.ts`) runs the exact candidate through the shared
production input projection and canonical wall/floor boolean builders for every
space. `failed-core`, `degraded-extra` or an exception is a structural failure;
an empty successful geometry and an empty/image-only space are not. One failure
blocks the whole operation and the endpoint is not called. The dialog retains
only bounded statuses plus `contentFingerprint(candidate.config)`: unchanged
Apply reuses that result, while a changed fingerprint is checked again and
fails closed.
This frontend barrier does not replace backend permission, schema, revision or
crash-recovery checks and is not a security attestation from an untrusted
client.

The same projection has a one-space transaction entry point for ordinary
physical edits (#278). Room/wall/open-span/opening/partition/column
candidates are validated before entering Undo or the save queue. A physical
fingerprint is rechecked immediately before the deferred config write; failure
restores the saved geometry and produces no WebSocket call. Presentation-only
edits deliberately do not invoke this barrier, so a legacy degraded plan can
still be renamed, exported and inspected.

### The report is a promise

For current model 11, the numerical engine proposes repairs; its counters are
not the report. Movement is measured between the accepted input and final graph,
once per surviving node identity, plus actual opening ends, columns, decor and
retained layout positions. A rejected off-grid dependency target contributes
nothing. Near-axis counts include only proposals that became exact axes in the
written graph. Changes within `1e-4` of a grid step are coordinate maintenance,
separate from visible movement. Actual wall/partition `collapse-node` operations
count as merges; exact opening `tq` rewrites without movement have their own
line. A compatibility/scalar-only rewrite is still explained as representation
maintenance. Legacy migration counters retain their previous meaning.

Delete/Merge room removes only the absorbed/deleted rooms' `rl_<id>` layout
records. Those bounded positions (including absence and opaque metadata) belong
to the same local geometry-history command as the room topology; Undo/Redo and
refused queued writes restore their own deltas. `config/set` persists this
cleanup as a recoverable config/layout pair and returns point-wise
`layout_changes`. The optional `room_label_layout` patch restores only labels
whose rooms exist in the source/target configurations, with `expected_layout_rev`
CAS and capability `room_label_layout_api: 1`. A foreign or unverified owner is
not permission for unrelated cleanup. Explicit marker removal/tombstoning also
removes its owned position in the configuration transaction.

Space deletion already removed all layout records naming that space, in either
deletion mode. Its existing one-deep paired Undo slot now retains the complete
source pair until the next ordinary edit, reports `undo_kind: space_delete`, and
pins deleted markers' attachments for that interval. General settings exposes
the same Undo control with the space-delete label; no extra confirmation is
introduced. The Devices editor retains its existing session-local structural
Delete/Undo/Redo history. Optimize's imported/legacy orphan diagnostics and
explicit cleanup rules remain unchanged.

The confirmation is the decision gate in front of a geometry rewrite, so
`maxShift`/`maxShiftCm` must never be smaller than what the run does:

* displacement is measured on the geometry **actually written back** —
  all FOUR corners of a rect, minimum-size correction included. The two
  corners nobody used to measure are exactly the two that can be worst:
  they carry the X error of one side together with the Y error of the
  other, which is √2 of either;
* an opening is measured on its **ends**, flip-invariantly, so turning
  it in place costs what it really costs and a 180° rewrite costs
  nothing;
* the maximum is accumulated in **centimetres**, each space through its
  own `cell_cm`, and the report names the space it belongs to. One
  normalised maximum converted through the *first* space's cell size
  promised 2.5 cm for a vertex that moved 50 cm on a 100 cm floor;
* the dialog rounds the last tenth **up** and, on a multi-space plan,
  says which space the maximum is in; openings corrected in angle alone
  are counted on a line of their own.

`latticeCoordinatesCanonicalized` counts individual near-node coordinate
components actually rewritten by the storage boundary. Its maximum is measured
in each value's own `cell_cm`, displayed with three significant digits and kept
separate from visible `moved/maxShift*`. Only touched spaces receive a detail
line; each line also states how many authored off-grid components were observed
and left unchanged. Layout values without a named space contribute only to the
summary. The older `coordsCanonicalized` remains an internal Align counter and
does not absorb this storage-only work.

One undo is available until the next config or layout edit. It restores
the stored snapshot; re-running optimization itself is never treated as
undo because a grid projection is not invertible.

## Square canvas and legacy `aspect` (v1.48)

Until v1.48 a space stored `aspect` and coordinates were normalised x by width,
y by height. The render space is now `NORM_W × NORM_W`; a plan image is fitted
by its own ratio (`fitInSquare`) and that ratio is stored as `plan_aspect` so
the layout does not jump before the file loads. Setup still upgrades a legacy
`aspect` once through `core/historical/geometry_migration`: the box is padded to a square and
every coordinate re-expressed as one uniform scale plus offset in render units
(angles and proportions exact), with `cell_cm` scaled for tall plans. A durable
`geom_pending` intent is written to the layout store before the config half
removes `aspect`; the next start finishes whichever half is missing
(HP-1490-01), and update events fire only after both halves are durable.
Installations stranded before that intent existed are repaired only explicitly
with `houseplan/geometry/repair` (HP-1500-01). Since #1864 the command refuses
a floor already in centimetres, where the old canvas scale is unknown.

## Legacy content URLs

`/houseplan_files/…` is a public static path for frontend code only (card,
panel, lazy chunks), because a Lovelace resource must load without
authentication. Plans and marker files are served only by the authenticated
`HouseplanContentView` (`/api/houseplan/content/<plans|files>/…`, signed URLs).
Stored configs may still hold older `/houseplan_files/plans|files/…` URLs:
`contentUrl()` rewrites them on every read and portable import accepts both
prefixes, so there is no storage migration.

## LED strips: `space.led_strips` (#780)

```ts
led_strips?: Array<{
  id: string; points: [number, number][]; marker: string | null; active?: boolean;
  heights_cm?: Array<number | null>;
}>;
```

- Optional; absent = no strips; no `model_version` bump. Coordinates are the
  space's normalised coordinates (scalar JSON-noise cleanup only, no lattice
  snap — a strip lies on real wall faces).
- 2–50 points (a closed strip repeats its first point and needs three distinct
  vertices), non-zero length, finite coordinates; at most 50 records per space
  **including** hidden shapes; unique `id` per space; at most one record per
  marker in the whole config. `active` is a strict boolean; `false` needs a
  marker.
- **Node elevations (#1838).** The optional array parallels `points` exactly.
  Each number is the bottom elevation in centimetres (−600 to 600); zero
  is explicit and null inherits the general marker height. A closed contour
  repeats the first elevation at the final point. All-null data is omitted.
  New edits obey the current wall-cut limit; lowering the cut does not
  erase a stored height. Both exports and the anonymised geometry projection
  preserve these centimetres without coordinate scaling.
- **Write-path normalisation** (`led_strips.py`, after structure/duplicate
  checks, before referential validation, one transaction): a link to a marker
  that is missing (deleted, tombstoned) becomes `marker: null, active: true`
  with id and points kept; an existing live marker with an empty `space`
  adopts the strip's space. A non-empty foreign `space` or a second link
  still rejects the whole write. `config/set` reports the counts
  `{led_strips: {unbound, space_adopted}}`; older clients may ignore them.
- **Older clients.** An ordinary writer (`config/set`, Optimize) that omits
  the field keeps the stored shapes of every space it still sends: the backend
  copies them from the stored revision before normalisation
  (`preserve_led_strips`, r1 H1). Omission is never a deletion; a new client
  deletes shapes only with an explicit list (`[]` removes all). Deleting a
  bound marker in the same write succeeds and leaves an unbound strip; a
  removed space takes its strips with it. Full import/restore is authoritative
  and does not preserve.
- **Transfer.** Full export/import keeps geometry, links and `active`. A
  space import remaps links through the same marker-id map as the devices;
  a strip whose marker did not travel (skipped duplicate, absent) arrives
  unbound — the count is in the import summary. «Plan only» export drops every
  link (`marker: null, active: true`).
- **Diagnostics** count strips, unbound and hidden ones only — no ids,
  coordinates, room names or HA identifiers.
- **Optimize plans** reports strips passing through walls and never edits them.


Room settings #946 introduce no new stored keys. Empty fill selection keeps inheritance; min/max retain independent omission and unknown fields remain. An ordinary Room save retires a legacy `glow:false` override by writing `glow:true`; opening/cancelling the form never writes it. Sample values and effective Space values are not materialized.


Device settings #947 add no persisted fields. Existing hide_signal/hide_battery flags, missing sources and unknown fields keep their owners. Showing a default Glow radius or a normalized preview size does not write an override. Saved manual/future radar data remains preserved and runtime behavior unchanged; new tab eligibility reads hardware recognition independently of stored radar data.

Room source fidelity and retained-carrier Align (#1061) change no schema or
read/import/export normalization. Topology keys never authorize a different
persisted off-grid scalar. Optimize independently reproduces its existing
pre-snap canonicalization, JavaScript nearest-grid rounding and storage target
for a known same-ID carrier with unchanged metadata/thickness. Original hosted
openings must fit the snapped axis using the same pre-Align scalar
canonicalization and existing EPS; deleting an opening from the submitted after
cannot erase this source constraint. Each original hosted record must remain
present once under its own ID and partition-host identity for this new exception.
This is not a global deletion ban: an unchanged carrier and the original complete
replacement/rehost proofs retain their ordinary Optimize/repair policy.
Only that exact nondegenerate result avoids
structural-removal proof. Other cuts, unknown
carrier semantics, changed thickness, removed/replaced carriers and opening
host/fit/jamb checks retain the complete original proof. Ordinary config/set
does not acquire this Optimize exception. Paired revisions, intent/recovery and
one-deep Undo are unchanged; no automatic Optimize or migration runs on read.

## External screens namespace (#1113)

<a id="per-space-presentation-v2-1165"></a>

### Per-space presentation, v3 (#1165, #1516)

The current bounded namespace is `{version:3,next_id,screens}`. Profile globals
are `id`, `space`, `cycle`, `idle` and the optional booleans `lock_camera`
(#2123) and `reduced_shadows` (#1790). An absent flag means off. Older
frontends and backends preserve these fields as unknown data, so the version stays 3.
`default_view` supplies the complete view for
spaces without an explicit `space_views[stableSpaceId]` record. Version 3 keeps
v2's zoom, summary, centering and scales, with optional `view: flat|iso`. On v2.0.0 and later `iso` selects WebGL 3D.
Rotation is an integer number of degrees, 0–315 in steps of 45, or null
to inherit the browser's main-plan angle. Explicit Flat allows quarter-turns.
An inherited view applies the effective projection's nearest angle without
rewriting the authored value. The namespace remains limited to 20 profiles
and 128 KiB UTF-8 JSON. Unchanged missing-space references survive; new ones fail.

The v1/v2 readers retain their strict quarter-turn schemas. Reading and
canceling never convert persisted data. A confirmed edit prepares a detached
v3 draft. Outer Save commits it with the same stable IDs, defaults and known
settings. The `view` member becomes reserved in v3; other unknown data survives.
Omitting the namespace in an ordinary write preserves it. Ordinary writers
cannot downgrade a stored namespace. Explicit authoritative import retains
its replacement semantics. Versions above 3 remain opaque, bounded and
read-only. An older backend treats v3 as an opaque future object so unrelated
writes remain possible. A rolled-back frontend falls back to unprofiled kiosk
settings if its saved namespace is v3. New profiles start with angle 0 and
inherit the installation view. The v3 rotation field is required and accepts
null when the local angle should apply. The authoring capability is `external_screens_api:3`.
Event capability and patch envelope remain version 1. The support projection
includes typed v3 views and applies existing space pseudonyms.

Full Lovelace cards may name a profile with `screen_profile: N`; it is part of
the card's YAML, takes effect only with `kiosk: true`, and an unknown number
means a kiosk without a profile.

Full Lovelace cards have separate optional `view` and `plan_rotation`.
The former inherits the installation preference, the latter inherits the
previous local-then-legacy-`rotation` policy. Explicit zero remains distinct
from inheritance. Reading the new fields or changing other editor settings
does not materialize a default rotation. Toolbar choices persist per
dashboard placement, user, installation, and space, bound to the authored
values for that card. The main view keeps its existing local storage key.
External URL/preset values do not write into either key.

`settings.external_screens` is optional. Absence means no profiles and opening settings creates no write. Version1 is `{version:1,next_id,screens:[...]}` with at most20 profiles. Each profile has a positive safe-integer `id`, stable space ID or `null`, rotation0/90/180/270, integer cycle/idle0–3600s, summary/hidden_devices `local|show|hide`, icon_scale/font_scale `null` or0.5–3 in0.05 steps, and boolean controls. Names and credentials are not stored.

IDs are durable links: they are unique, below next_id, never reused, and ordinary writes cannot decrease next_id or introduce a previously retired number. New/changed profiles require an existing referenced space; unchanged dangling profiles survive and warn in the form. Old ordinary writers that omit the namespace preserve the accepted one before normalization. Version>1 remains opaque and bounded to128KiB, survives losslessly, and is inert in this frontend. The form refuses editing that future namespace. Full import/restore carries its source namespace as-is and does not inherit the old installation counter. Store/model versions stay unchanged.

The support projection keeps only typed numbers, booleans/enumerations and pseudonymized space identity; unknown v1 fields are omitted, future namespaces report unsupported_version. `external_screens_api:1` is a runtime config/get capability, never persisted. Without it the UI asks to update/restart the backend.

The existing config-updated event may additionally carry `external_screens_update:{version:1,base_rev,value}` only after a durable ordinary write proved that this namespace was the sole config delta. A loaded main-panel kiosk can adopt an exact-successor patch through the common adoption owner, retaining all other body identities and server capabilities. Unknown/missing/mixed/stale/gapped events and pending writers use ordinary config reload. This is additive: old clients still observe rev and reload. Revision2 uses
`external_screens_events_api:1` and the fixed authenticated read-only command
`houseplan/external_screens/subscribe` for main-panel clients. This replaces their
single config event transport with subscribeMessage; Lovelace and old backends
retain their previous path. HA core custom-event permissions are unchanged.
Initial ready/resync carries only the authoritative rev and never a complete
configuration candidate. Exact-base/successor namespace-only patches retain the
common adoption boundary; mixed/gap/replay/pending-writer require ordinary reload.
Each own connection-owned listener checks active user identity per delivery and
is removed on unsubscribe/disconnect/revocation. There is no persisted event
ledger, new write permission or alternate writer.

Introduced2026-10-28 by#1113; no reader removal or compatibility deadline is introduced.

#1132: legacy external-screen controls booleans and hpcontrols URL syntax remain
readable but inert in kiosks. Reading/cancelling never converts stored profiles.
New profiles and explicitly confirmed nested edits write controls:false; unknown
fields, revisions, outer Save and Cancel retain their previous contracts.

## Saved-space copying (#1227)

Copy preserves accepted geometry without running Optimize or a new geometry
preflight. Rooms remain omitted, their walls become independent partitions,
opening contact/lock bindings are cleared, and the furniture/decor choices
retain their existing meaning. A room-wall opening or legacy near-end opening
does not acquire a new D/2 requirement merely because its carrier and ID change.

The ordinary config/set writer proves the entire copy against the stored
source, including the normal first-write graph migration, generated identities,
category selection and unchanged remaining configuration. Only that exact
projection inherits its own geometry baseline. Schema, host fit/references,
ACL, expected revision, resource limits and atomic storage remain enforced;
there is no client validation-waiver flag or persistent exemption. A later
direct geometry edit uses the existing D/2 and junction-delta rules. No stored
model or wire format changes. An older backend may still reject a near-end
copy; the existing write refusal/rollback remains safe.

## Bounded reader cleanup (#1862)

This removes duplicate interpretation, not the old-source reader or a stored
field. The #1015 window for each replacement below has elapsed. The ingress
fixtures still exercise v1 migration and View against the same old/current
forms; the working readers must also preserve the accepted source pair.

| Input | First stable and the next two | Reader no longer needed | What stays |
|---|---|---|---|
| Marker display | v1.59.0 → v1.59.1 → v1.59.2 | Neutral-face gates in alarms, vacuum overlay, history, editor and support diagnostics no longer decode ripple. Both spellings are dynamic. | The known alias at stored token ingress; normal display selection still validates unknowns independently. |
| Vacuum trail | v1.54.0 → v1.54.1 → v1.54.2 | View projection no longer maintains a second list/default for trail modes. | The stored-mode resolver for raw editor and runtime inputs (removed later by #1865); malformed current fields are not rewritten in View, and false is preserved when there is no valid current mode. |
| Space and room Glow | v1.61.0 → v1.62.0 → v1.63.0 | View, appearance, support provenance and room draft no longer have separate legacy-Glow interpretations. | Explicit false, room inheritance, unknown stored fill tokens, and the original settings for confirmed saves. |
| Backdrop scale | v1.60.0 → v1.60.2 → v1.60.3 | Paint and gesture draft no longer resolve the uniform fallback independently. | Per-axis values, paint/gesture bounds, and strict v1 ingress; schema-invalid old values are not repaired by editing the document on read. |

Flat View, 3D and PDF continue to use effective appearance and backdrop
geometry; no renderer, cache payload, HA action or save/ACK protocol takes
ownership of the configuration. The read-only coordinate admission is unchanged.
Old physical-coordinate, external-screen, optional-field and converter decoders
remain where an accepted source can still supply an old value or exact
projection is not established. #1865 later removed the working readers of old
decor widths and label sizes. Optimize/report accounting,
workspace write preparation and archived restore remain outside this cleanup.
New material readers (#1797, #1831) should use the existing working geometry
and appearance projections, not inspect historic stored tokens.

## Write cleanup and retained guards (#1863)

The retired spaces[].segments list was replaced in **v1.21.1** and
supported through the next two published stables (**v1.21.2**, **v1.21.3**).
This change retires the editor's in-place scrubber, not support for a saved
old plan. canonicalizeConfigWrite drops the list on the outbound copy for
both HA and standalone. The documented standalone host still validates with
the shared Python core; arbitrary hosts without this validation are out of
contract. Removing the list on the outbound copy also keeps the client
canonical if an unchanged save returns only a revision, not a document.
Accepted source and cache remain separate. The
queued editor save proves the #842 no-removal condition once on its current
candidate; the early preparation and actual dispatch remain separate
because the live revision/owner can change between them.

| Write path | Disposition |
|---|---|
| Current ordinary config/save and current standalone | One outbound form. Column normalization and the #842 destructive-change confirmation remain. |
| Old tab / old HA / reconnect | Keep the stale-input Python schema, v1 conversion and compatibility barriers. Old HA stays read-only; a tab outside its capability/revision cannot erase newer data. |
| Layout and structural node commands, history / Undo/Redo | Keep their own source/config rev, exact-graph proof, position owner, capabilities and rollback. Config and layout are not interchangeable. |
| Copy/delete, transfer and restore | Keep their existing geometry and user-intent validation; archive decoding and paired recovery still own supported old input. |
| Optimize/Undo | Keep explicit cleanup and user-facing migration counts, and the paired snapshot/revisions. Do not reuse the ordinary outbound scrubber before Optimize measures raw differences. |

wall_segments, graph, partitions and room_drafts[].segments are **not**
the obsolete field. The cross-entrance witnesses use an old request and a
current request, verify equal accepted geometry, reject a stale revision,
and compare the old and current Optimize reports. The schema and protocol
versions do not change.

<a id="historical-plans-1864"></a>

## Stored plan format cutoff (#1975)

v1.84.0 introduced model 11. Once saved in this model, a plan carries an
authoritative graph on every floor. The Store and portable admission paths
check the model and graph in the source before applying defaults, decoding
scalar settings or converting units. A floorless Store without positions may
contain settings and unplaced devices before it has a plan model.
An untouched Store from v1.84.0–v2.1.3 can still contain an older model.

A pre-graph Store enters the existing read-only recovery state and Home
Assistant Repairs shows the reason. Its raw Store documents and any obsolete
pending write stay intact. A pending write with a supported graph target can
still finish. For a pre-graph home, temporarily install v2.2.0 and reload the
integration before updating again. For a pre-graph backup or transfer, import
it in v2.2.0 and make a new export. Normal configuration access and import are
unavailable while the saved home is in recovery.

Full JSON, one-space JSON (including standalone), full ZIP and house-transfer
ZIP use the same cutoff and return the stable code
`obsolete_plan_format` before issuing a preview or changing the receiving plan.
The envelope or archive version still selects the container reader. It does
not identify the floor model.

### Graph plans saved in grid coordinates

Graph plans that use the earlier coordinate frame continue to convert into
centimetres. This preserves room geometry, wall and opening ownership, file
references and the physical device positions. The original Store pair is
saved independently and pending writes recover through the paired-write
protocol. Compatible converter downloads without `coordinate_version`
still carry model 11 and an explicit 1 cm scale.

`core/historical/` keeps the supported scalar migrations, coordinate transition
and helpers shared by authored drafts and old source exports. Loading an
unsupported stored plan or a portable archive no longer runs a square-canvas
migration or builds its graph from a projection.

| Format witness | Saved Store | Full JSON | One space | Full ZIP | House transfer |
|---|---|---|---|---|---|
| Before model 11, including an untouched v2.1.3 Store | Refused | Refused | Refused | Refused | Refused |
| v1.84.0 with a saved graph | Converts | Converts | Converts | — | — |
| v1.86.0 and v1.86.1 with a saved graph | — | — | — | Converts | Converts |
| v2.0.0 and v2.1.3 with a saved graph | Converts | Converts | Converts | Converts | — |
| Current graph with centimetre coordinates | Opens directly | Opens directly | Opens directly | Opens directly | Opens directly |

The fixtures in `test/fixtures/historical-producers/` preserve the formats of
their named producers; Home Assistant and archive tests verify the outcomes.

### What stays outside

| Code | Why it is not historical |
|---|---|
| `wall_segment_model` | Projects and validates walls in current edits |
| `opening_repair`, `portable_recovery` | Repair any imported file, including a current one |
| `room_appearance` | Omitted appearance is a current value that inherits |
| `view-config-compatibility.ts`, `view-source-coordinates.ts` and the browser graph mirror | A new card still opens a plan served by an older integration, read-only. See [the outcome](#outcome-of-the-cleanup-1865) |

## Outcome of the cleanup (#1865)

This closes the comparison with the #1860 audit. The status of every mechanism,
its grounds, tests and next review are in one
[outcome table](CONFIG-COMPATIBILITY-INVENTORY.md#outcome-by-mechanism-1865),
generated from `scripts/config-compatibility-results.mjs`.

| Status | Mechanisms |
|---|---:|
| Old form no longer read by working code | 9, one of them (`weather-option`) before this work |
| Converted only by upgrade and restore code (moved, not removed) | 4 |
| Kept with a reason | 21 |

This cleanup retained those scalar forms. The later [plan cutoff](#stored-plan-format-cutoff-1975) applies before their decoding on Store and import.

### What #1865 removed

Cards, editors, PDF and diagnostics no longer interpret the old spellings of
pulse, vacuum trail, backdrop scale, space and room Glow, line width and label
size. They receive the current field:

- a current server converts the Store at start, on write and on import, and
  converts the backup that Undo restores (#1971);
- View of an older server works with the converted copy in memory;
- editors open only after the server confirms the current coordinate format;
- a standalone host validates with the shared core of the same release.

The converters used to leave very thin and thick lines and very large labels in
the old form. They now cover everything the storage schema accepts, so no
accepted value depends on a working reader.

### Before and after

Baseline: `6f8e6bbb6f`, the commit of the #1860 audit. The same scanner measures
both trees: `node scripts/retired-form-guard.mjs --measure --root <checkout>`.
A place is one read, comparison or declared type of an old form.

| Old form | Working code: places (files) | Optimize | View projection | Server upgrade code |
|---|---|---|---|---|
| `display: ripple` | 4 (4) → 0 | – | 0 → 1 | 2 → 1 |
| `vacuum.trail` | 1 (1) → 0 | 3 → 2 | 0 → 5 | 6 → 5 |
| `plan_scale` | 16 (8) → 0 | 3 → 3 | 3 → 7 | 7 → 8 |
| `fill_mode: glow` (space and room) | 11 (6) → 0 | – | 0 → 1 | 4 → 2 |
| `decor.width` | 11 (6) → 0 | 3 → 3 | 3 → 7 | 7 → 5 |
| `decor.size`, `decor.scale` | 8 (3) → 0 | 6 → 6 | 0 → 8 | 14 → 11 |
| `segments` | 1 (1) → 0, plus 1 at the outgoing write | 2 → 2 | 0 → 1 | 1 → 1 |
| `weather_entity` | 0 → 0 | – | 0 → 3 | 9 → 5 |
| `show_all` (kept) | 6 (4) → 6 (4) | – | 0 → 2 | 3 → 2 |

Working code lost **52** places. The View projection gained 29, because an older
server cannot convert its own plan. Recognition of an old plan
(`plan_format.py`) added 10. So the interpretation has one owner per runtime,
but the total number of mentions did not fall by 52.

| Code, lines | Before | After |
|---|---:|---:|
| Server upgrade code (six modules, now in `core/historical/`) | 1541 | 1494 |
| Recognition and shared admission of a pair | – | 227 |
| View of an older server (coordinates and settings) | 236 | 421 |

| Task | Product files | Product lines | JavaScript bundle, bytes |
|---|---:|---|---:|
| #1861 | 5 | +240 −90 | +3,618 |
| #1862 | 13 | +106 −70 | +304 |
| #1863 | 4 | +20 −21 | −105 |
| #1864 | 36 | +544 −305 | +2,929 |
| #1865 | 22 | +154 −181 | −1,195 |

Each bundle is compared with the parent of its own commit, uncompressed, all
chunks. In total the cleanup added 5,551 bytes to about 8.5 MB (0.07 %): it made
the code simpler to follow, not the download smaller. Other work merged between
these commits is not included.

### Inputs and results

All rows ran on the #1865 tree. The upgrade scenarios of #1864 were repeated,
not quoted.

| Input | Upgrade or read | Write and reload | Refusal or failure |
|---|---|---|---|
| Store of v1.47.0, v1.60.0, v1.69.0, v1.80.1, v2.0.0, v2.1.3 | Direct upgrade, passed | Second start changes nothing, passed | Interrupted or failed write, invalid plan: the original pair returns, passed |
| Full JSON of v1.69.0–v2.2.0-beta.8 | Passed | Export equals the restored plan, passed | Damaged and newer files leave the plan intact, passed |
| One space from the same files | Passed | The current home is unchanged, passed | – |
| Full ZIP of v1.86.0–v2.2.0-beta.8 | Passed, with pictures | Passed | Damaged and unsafe archives are refused, passed |
| House transfer ZIP of v1.86.0, v1.86.1 | Passed | Passed | – |
| Converter download, both variants | Sizes unchanged, passed | Passed | – |
| New card, older server | Browser: old pulse, Glow, line, label and backdrop are drawn with the same sizes as the current form, passed | Every write is refused locally, passed | Lost connection and mixed answers, passed |
| Old card, current server | – | An old setting is converted on write, passed | A write without the current capability is refused, passed |
| Standalone host | Same View boundary, passed | Same answers as the server, passed | Same error codes, passed |
| Browser cache | Not used as a plan, passed | – | A mismatch rebuilds it, passed |

Evidence: `test_ha_historical_upgrade.py`, `test_historical_boundary.py`,
`test_ha_config_migrations.py`, `test_config_migrations.py`,
`test_ha_backup_archive.py`, `test_house_archive.py`,
`test_coordinate_scale_migration.py`, `test_ha_standalone_core_transport.py`,
`retired-forms.test.mjs`, `view-config-compatibility.test.mjs`,
`floor-cache-*.test.mjs` and `demo/smoke_legacy_coordinates_readonly.mjs`.
Files written by v1.47.0 and v1.60.0 exist only as a Store.
A direct upgrade can also give a room stored as a rectangle beside polygon rooms
extra wall pieces; see [#1968](https://github.com/Matysh/houseplan-card/issues/1968).

### Keeping it this way

`scripts/retired-form-guard.mjs` reads TypeScript and Python and compares every
use of nine old forms with `scripts/retired-form-boundaries.json`. A new reader,
one more use in a permitted file, a new importer of `src/retired-forms.ts` and an
unused permission all fail. `config-lifecycle.test.mjs` runs it for every product
change. When a setting is retired later, add its detector and permitted places
together with the server decoder, the View projection and an outcome row.

The check reads source text. It does not follow values, so it is a reminder, not
a proof that no old form is read:

| Old form | What the check recognises | What it misses |
|---|---|---|
| `display: ripple`, `plan_scale`, `show_all`, `weather_entity` | The word itself, anywhere in the code; in Python, in double quotes | A name assembled at run time |
| `decor.width`, `decor.size`, `decor.scale` | A read from a variable with an expected name: `shape`, `sh`, `source`, `moved`, `patch`, `visual` or `label` in TypeScript files that handle drawn objects, `shape` in Python | The same read from a variable with any other name |
| `vacuum.trail` | TypeScript: a read from `vacuum`, `input` or `v`. Python: the word in double quotes | In TypeScript, the same read from a variable with any other name |
| `segments` | TypeScript: a read from `space` or `sp`. Python: only `"segments" in space` and `space.pop("segments"` | The same read from a variable with any other name; in Python also `space.get("segments")` and `space["segments"]` |
| `fill_mode: glow` | A direct comparison with the string `glow`, and its place in a type or a list of modes | `switch`, a lookup table, a comparison with a constant |

For the forms read from a variable, TypeScript destructuring counts only when the
value goes into a name that starts with `_`, as in `{ width: _old }`.

`width`, `size`, `scale` and `glow` are also names of current settings, so a
search for the bare word would report working code. A review of a new reader of
drawn objects, vacuums or Glow still has to check the field it reads.

## Architectural surface finishes (#1779)

Graph model 11 keeps finishes optional. Canonical owners are
edge `props.finish`, room `finish.floor`, column `finish`, and opening
`finish`. Portable export version 6 is used when a document contains one of
these values. Whole-house archives declare `surface_finish_api` when needed.
The media references keep their content IDs and count as uses of gallery files.

The first finish editor advertised `surface_finish_api: 1`. See [the
#2161 migration](#independent-3d-finishes-2161) for the current API 2 write
contract and the protection applied to writes from older clients.
Opening a plan without finishes needs no migration. A well-formed unknown material is retained and displayed
using the ordinary appearance. An unavailable image uses the same
fallback and retains its media reference.
