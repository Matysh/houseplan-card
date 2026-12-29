# Config compatibility inventory (#1015, #1860, #1865)

The [outcome table](#outcome-by-mechanism-1865) states what happened to every
mechanism; counts and check results are in
[Outcome of the cleanup](CONFIG-COMPATIBILITY.md#outcome-of-the-cleanup-1865).

This is the follow-through audit for [#1859](https://github.com/Matysh/houseplan-card/issues/1859). It records a baseline and evidence for later changes; **#1860 does not change product behavior, remove a decoder, change a format, or authorize a release**.

## Baseline for 3.0.0

- Audited dev: [`6f8e6bbb6f`](https://github.com/Matysh/houseplan-card/commit/6f8e6bbb6f4bdc0c7a30a25416260485b0663395). Input Git trees: `src` `70f888b2e9be2ff067845c91f6543c725c38d13d`, `custom_components/houseplan` `81beebb5e99a36fded842fcc768b2fe47de93970`, `scripts/sh3d-convert` `8216b36ddb287dc1f2fe6fa6105a245ec7a9dd0e`.
- **932 exact matching lines** in 223 source files: 623 TypeScript, 309 Python; 527 assigned to a branch and 405 explicit non-branch exclusions. SHA-256 of sorted hit identities: `f1d9edde966d31e534c4a80e07a235967e93467bdfc613da5509731fd2de23a1`. The historical #1015 count of 223 **lines** is a different snapshot, not this file count.
- For comparisons use [the exact machine inventory](../scripts/config-compatibility-inventory.json), the [mechanism catalog](../scripts/config-compatibility-catalog.mjs) and [boundary audit](../scripts/config-compatibility-boundaries.mjs). The original bounded query is `legacy|deprecated|compat|fallback for old` over `src/**/*.ts` and `custom_components/houseplan/**/*.py`. New, missing and duplicate hit identities still fail the original inventory check. Converter, host, Store, cache and archive boundaries are additionally checked by named source anchors; their generated/vendor code is not folded into the 932.
- Reproduce the current scan with `node scripts/config-compatibility-inventory.mjs --check` (or `--scan` for raw rows). Reproduce the table with `node scripts/config-compatibility-report.mjs`. For 3.0 use the same search roots, query, stable cutoff concept and overlapping mechanism-location counts. Report the delta in working duplicates separately from changes in required adapters or isolated migrations. Hit counts are not reader or removal counts.
- Release evidence: [published stable snapshot](../scripts/config-published-releases.json), collected from all pages of the GitHub Releases API, excluding drafts, prereleases and non-`vN.N.N` tags. Sort by actual publication time. For a dated entry, intersect `git tag --contains <commit>` with the published sequence; the first containing stable is the evidence. [#1015 policy](CONFIG-COMPATIBILITY.md#compatibility-lifetime-and-canonical-migration-1015) allows retirement only **after** the second subsequent stable and with lossless evidence at every supported input. A newer stable, an unknown date or a beta is not permission by itself.
- [#1846 evidence](https://github.com/Matysh/houseplan-card/issues/1846) remains separate: the coordinate guard reported 1,505 → 205 hits and 95 named exceptions with a different query. Old Store and backups may skip releases. They need a direct chain from saved metadata through paired migration (and recovery on interruption) to the canonical graph; they must never depend on installing interim releases. Do not equate Store **1.2**, structural model **11**, coordinate version **1**, portable export **1–3** with optional furniture **4/5**, house document **4**, or archive container versions.

## Handoff to #1859

| Stage | Concrete follow-up |
|---|---|
| [#1861](https://github.com/Matysh/houseplan-card/issues/1861) — ingress | Normalize editable scalar/display/scale/Glow/appearance forms before working consumers, where the audit says `normalize-on-input`. Exercise old Store, older-backend View, config/layout WS and portable/ZIP restores, standalone and converter input that reaches them. Keep absence, zero, explicit false, opaque compatibility fields and unknown-version refusal distinct. Materialize only the authorized owner/roster or represented subset; verify skipped upgrades, original-pair recovery and no-op reopening. |
| [#1862](https://github.com/Matysh/houseplan-card/issues/1862) — working code | Removed duplicate interpretation of persisted device, Glow and backdrop settings in working readers. The separate derived-segments write cleanup belongs to #1863. |
| [#1863](https://github.com/Matysh/houseplan-card/issues/1863) — writes | Compare strict stale writers, paired CAS and current clients/snapshots before removing duplicate cleanup. Preserve explicit old-backend read-only and standalone capability boundaries, transport guards, canonical shadow and supported compatible converter output. |
| [#1864](https://github.com/Matysh/houseplan-card/issues/1864) — old restores | Preserve/install a single versioned upgrade/import route for square-canvas, Store 1.1 background and known old scalar/structural forms. Exercise full/space/plan-only archives, files, positions, state and unknown fields. Verify existing archive-only transformations stay reachable and the current renderer no longer invokes them. |
| [#1865](https://github.com/Matysh/houseplan-card/issues/1865) — comparison | Rerun the same bounded scan and published-release check; compare named mechanisms/locations, deleted versus kept readers, and document file/fixture evidence for each decision. Keep unproven forms with their reason, not a calendar deadline. |

The audit’s candidate for duplicate obsolete segment disposal was resolved by #1863: the outbound boundary owns the current write, while old input and Optimize still have their explicit readers. The `weather-option` working duplicate was already retired in #1015, not by this task. An archive/read-only adapter, an opaque stored value or a supported **current** compatible wire writer is not dead code.

## Evidence by mechanism

### Ingress follow-through (#1861)

The shared v1 fixtures cover both the Python Store/import decoder and the
read-only TypeScript projection, including current v1 coordinates with old
scalars. Ripple, trail, uniform scale, space/room Glow, representable decor
sizes, obsolete segments/weather and seeded discovery have an ingress path.
Old hosts, browser caches and standalone feeds are read without granting
write authority. The server still owns durable migration and recovery.

The unresolved v1 forms are not a removal list (the first of them, decor widths
and text sizes outside the former limits, was closed by #1865): active unseeded discovery
needs its roster; omitted room appearance still inherits. Old external screen
profiles, live text units, opaque/unknown options and uncertain structural,
asset or vacuum ownership keep their existing readers. Pre-square aspect stays
in the versioned upgrade/restore path. Before #1862/#1863 remove a runtime
reader, prove all remaining callers are behind the same owning ingress and
exercise the retained forms, including Optimize's report when relevant.
#1864 must keep supported historical archives readable and recoverable.

### Historical boundary (#1864)

Decoders needed only by earlier installations and archives moved to
`core/historical/`; the registry and source anchors name the new files. The
entrances and verified routes are listed in
[Historical plans](CONFIG-COMPATIBILITY.md#historical-plans-1864).

<!-- generated audit start -->
Snapshot: 125 published stable releases through **v2.1.3** (2026-12-20).

Mechanisms: **29** registered persisted entries, plus **6** named source/envelope boundary checks (not additional persisted-field branches).

Locations overlap: count a mechanism once per location, not per file, consumer or keyword hit.

| Location | Mechanisms | Meaning |
|---|---:|---|
| runtime-duplicate | 6 | Historical decoding or cleanup still present in ordinary TS/Python working code; count mechanisms, not each call site. |
| entry-adapter | 31 | Required source/transport/ingress projection or validation, including a deliberately compatible writer. |
| versioned-migration | 16 | Named upgrade, recovery or historical-import migration code; never remove solely because the working reader is gone. |

| Audit disposition | Mechanisms | Meaning |
|---|---:|---|
| cleanup-candidate | 0 | Narrow working-code cleanup to prove in a follow-up; no permission to delete. |
| normalize-on-input | 4 | Not converted at the entrance yet, so working code still reads the form. The outcome row says what would have to change first. |
| retain | 20 | Required supported input, current contract, non-equivalent representation or explicit fallback. |
| upgrade-archive-only | 2 | Historical transformation already belongs to upgrade/restore; keep that reader for skipped updates and backups. |
| retired-runtime | 9 | Working duplicate already removed; historical ingress support remains. |

### Outcome by mechanism (#1865)

| Status | Mechanisms | Meaning |
|---|---:|---|
| reader-removed | 9 | Working code no longer reads the old form. The server decoder and the read-only View projection still do. |
| isolated | 4 | The old form is still converted, only by upgrade and restore code outside ordinary operation. This is a move, not a removal. |
| kept | 22 | The form is still read where it was, for the stated reason. |

| Mechanism | Status | Decided in | Grounds | Where the old form is converted | Tests | Next review |
|---|---|---|---|---|---|---|
| [centimetre-coordinates](#mechanism-centimetre-coordinates) | isolated | #1864 | Old plans must still open directly; ordinary code uses fixed centimetre units only. | core/historical/scale_migration.py at setup and import; read-only projection in View | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [view-coordinate-basis.test.mjs](../test/view-coordinate-basis.test.mjs), [test_coordinate_scale_migration.py](../tests_backend/test_coordinate_scale_migration.py), [test_coordinate_scale_extras.py](../tests_backend/test_coordinate_scale_extras.py), [test_plan_graph_scale_structure.py](../tests_backend/test_plan_graph_scale_structure.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Two stable releases after 2.2.0, only for the View of older servers. The upgrade itself has no end date. |
| [opening-features](#mechanism-opening-features) | kept | #1865 | A missing record is a normal current opening, not an old spelling. | Not converted; an explicit edit writes the record | [opening-features.test.mjs](../test/opening-features.test.mjs), [test_opening_features.py](../tests_backend/test_opening_features.py), [test_opening_orientation.py](../tests_backend/test_opening_orientation.py), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [test_ha_space_copy.py](../tests_backend/test_ha_space_copy.py) | Only if the editor starts to write the record for every new opening. |
| [external-screen-views](#mechanism-external-screen-views) | kept | #1865 | Version 1 profiles stay valid until edited; the server stores them as they are. | Projection on read; the profile editor writes the current version | [external-screen-views.test.mjs](../test/external-screen-views.test.mjs), [test_external_screens.py](../tests_backend/test_external_screens.py), [test_ha_external_screens_websocket.py](../tests_backend/test_ha_external_screens_websocket.py) | When the server converts profiles on load. A second published stable after the replacement and an equivalent for every old value are required. |
| [external-screen-projection](#mechanism-external-screen-projection) | kept | #1865 | Version 2 profiles stay valid until edited; an angle of 0 is a choice, not a missing value. | Projection on read; the profile editor writes the current version | [external-screen-views.test.mjs](../test/external-screen-views.test.mjs), [test_external_screens.py](../tests_backend/test_external_screens.py), [test_ha_external_screens_websocket.py](../tests_backend/test_ha_external_screens_websocket.py) | Together with external-screen-views. |
| [display-ripple](#mechanism-display-ripple) | reader-removed | #1865 | The two-stable window has passed, and every value accepted by the storage schema now has an exact current form at each entrance. | Server v1 decoder on Store load, ordinary write and import; read-only projection in View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [vacuum-trail](#mechanism-vacuum-trail) | reader-removed | #1865 | The two-stable window has passed, and every value accepted by the storage schema now has an exact current form at each entrance. | Server v1 decoder on Store load, ordinary write and import; read-only projection in View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [plan-scale](#mechanism-plan-scale) | reader-removed | #1865 | The two-stable window has passed, and every value accepted by the storage schema now has an exact current form at each entrance. | Server v1 decoder on Store load, ordinary write and import; read-only projection in View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [backdrop.test.mjs](../test/backdrop.test.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [space-glow](#mechanism-space-glow) | reader-removed | #1865 | The two-stable window has passed, and every value accepted by the storage schema now has an exact current form at each entrance. | Server v1 decoder on Store load, ordinary write and import; read-only projection in View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [room-glow](#mechanism-room-glow) | reader-removed | #1865 | The two-stable window has passed, and every value accepted by the storage schema now has an exact current form at each entrance. | Server v1 decoder on Store load, ordinary write and import; read-only projection in View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [decor-width](#mechanism-decor-width) | reader-removed | #1865 | The two-stable window has passed, and every value accepted by the storage schema now has an exact current form at each entrance. The former gap for very thin and very thick lines is closed by widening the decoder to the schema limits. | Server v1 decoder on Store load, ordinary write and import; read-only projection in View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [decor-geometry.test.mjs](../test/decor-geometry.test.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [decor-text-size](#mechanism-decor-text-size) | reader-removed | #1865 | The two-stable window has passed, and every value accepted by the storage schema now has an exact current form at each entrance. The former gap for very large labels is closed by widening the decoder to the schema limits. | Server v1 decoder on Store load, ordinary write and import; read-only projection in View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [decor-geometry.test.mjs](../test/decor-geometry.test.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [decor-live-link](#mechanism-decor-live-link) | kept | #1865 | The inline form cannot express an explicit unit or an arbitrary attribute name. | Optimize or an explicit edit, only when the text stays the same | [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | When the inline form can carry units and attributes. |
| [square-canvas](#mechanism-square-canvas) | isolated | #1975 | The old canvas is refused on Store and import. Retained originals can still be exported for rollback. | Rollback source export only; ordinary reads do not migrate it | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Use the published v2.2.0 as the conversion bridge. |
| [derived-segments](#mechanism-derived-segments) | reader-removed | #1863 | Nothing has read the list since v1.21.1; the editor no longer scrubs its own copy. | Dropped by the outgoing write, the server decoder, View and Optimize | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [zero-wall-boundaries](#mechanism-zero-wall-boundaries) | kept | #1865 | Some old boundaries have no proven wall; replacing them would change openings and light. | Exact ones become zero-thickness walls during the graph upgrade | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [test_wall_segment_model.py](../tests_backend/test_wall_segment_model.py), [wall-segment-model.test.mjs](../test/wall-segment-model.test.mjs) | When a refused or uncertain boundary has a safe result for the user. |
| [wall-model-chain](#mechanism-wall-model-chain) | isolated | #1975 | Store and import refuse pre-graph plans. Exact wall projection and compilation of authored candidates still serve current tools. | The source model is checked in core/plan_format.py | [test_historical_boundary.py](../tests_backend/test_historical_boundary.py), [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [test_wall_segment_model.py](../tests_backend/test_wall_segment_model.py), [wall-segment-model.test.mjs](../test/wall-segment-model.test.mjs) | Model 11 is the minimum persisted plan format. |
| [discovery-materialization](#mechanism-discovery-materialization) | kept | #1865 | show_all is still the current choice of an installation whose devices have not been listed yet. Only the outdated copy after listing is dropped. | Server decoder and View, only with filter_seeded:true | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | When a new installation writes the explicit device list from the start. |
| [room-appearance](#mechanism-room-appearance) | kept | #1865 | A missing local colour is a current value: it inherits. | An ordinary save or transfer writes the local form | [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [room-appearance.test.mjs](../test/room-appearance.test.mjs) | When inheritance of the common wall colour is retired as a product feature. |
| [space-lighting](#mechanism-space-lighting) | kept | #2036 | Unmarked sources still need the old settings precedence; the marked view does not inherit again. | Startup and portable boundaries materialize old global lighting once and keep a separate rollback source. | [test_lighting_settings.py](../tests_backend/test_lighting_settings.py), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [space-background.test.mjs](../test/space-background.test.mjs) | When all supported legacy inputs can be decoded without the mixed-version View projection. |
| [space-font-scale](#mechanism-space-font-scale) | kept | #1865 | The current editor still keeps the common scale for return to an older version. | Saving space settings writes the two separate scales | [test_validation.py](../tests_backend/test_validation.py), [device-battery-settings.test.mjs](../test/device-battery-settings.test.mjs) | When returning to a version older than v1.82.0 is no longer considered. |
| [vacuum-map-calibration](#mechanism-vacuum-map-calibration) | kept | #1865 | An old calibration does not say which robot and floor it belongs to. | The route editor, after the source is proven | [test_vacuum_routes.py](../tests_backend/test_vacuum_routes.py), [vacuum-routes.test.mjs](../test/vacuum-routes.test.mjs) | When a source can be proven without the user. |
| [marker-cover-action](#mechanism-marker-cover-action) | kept | #1865 | The old action names an exact target; a general toggle may choose another one. | Not converted | [test_validation.py](../tests_backend/test_validation.py), [device-toggle.test.mjs](../test/device-toggle.test.mjs) | When the current action can name the same target. |
| [marker-value-presentation](#mechanism-marker-value-presentation) | kept | #1865 | The old form can show two values, the current badge shows one. | An explicit badge edit | [device-face.test.mjs](../test/device-face.test.mjs), [logic.test.mjs](../test/logic.test.mjs) | When one badge can show both values. |
| [layout-owner-repair](#mechanism-layout-owner-repair) | kept | #1865 | An unknown owner of a position must not be guessed. | Optimize, with proof from the device list | [space-reference-repair.test.mjs](../test/space-reference-repair.test.mjs) | No end date: archives can bring such positions at any time. |
| [content-url](#mechanism-content-url) | kept | #1865 | An old local link and an external link share one field. | Projection on read | [logic.test.mjs](../test/logic.test.mjs), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py) | When the server can prove which stored links are its own. |
| [full-card-rotation-fallback](#mechanism-full-card-rotation-fallback) | kept | #1865 | The value is in the dashboard YAML, which House Plan does not rewrite. | Not converted | [card-editor-validation.test.mjs](../test/card-editor-validation.test.mjs), [card-rotation-preference.test.mjs](../test/card-rotation-preference.test.mjs) | When Home Assistant or the user migrates dashboard cards. |
| [card-option](#mechanism-card-option) | kept | #1865 | Accepted and ignored so that an old dashboard card still opens. | Not converted | [config-audit.test.mjs](../test/config-audit.test.mjs) | Together with full-card-rotation-fallback. |
| [weather-option](#mechanism-weather-option) | reader-removed | #1015 | Nothing has read the setting since v1.60.2; it was already retired before this work. | Dropped by the server decoder and View | [retired-forms.test.mjs](../test/retired-forms.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Remove the View projection when the View of servers older than 2.2.0 is no longer promised. Keep the server decoder while old Store files and archives are supported. |
| [unused-vacuum-options](#mechanism-unused-vacuum-options) | kept | #1865 | No replacement was ever chosen, so deleting them would lose user data. | Not converted | [test_validation.py](../tests_backend/test_validation.py), [config-audit.test.mjs](../test/config-audit.test.mjs) | A product decision about these two settings. |
| [store-background-1.1](#mechanism-store-background-1-1) | isolated | #1975 | An old Store envelope can be read without invoking an automatic save. | Legacy config/layout envelopes are preserved on load | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py) | Open pre-graph Store data in v2.2.0. |
| [portable-envelope](#mechanism-portable-envelope) | kept | #1975 | The envelope and plan model have independent versions. | Import requires a model-11 graph before converting coordinates | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [test_house_archive.py](../tests_backend/test_house_archive.py), [test_core_archive_compatibility.py](../tests_backend/test_core_archive_compatibility.py) | Pre-graph source files can be converted in v2.2.0. |
| [backup-and-transfer-zips](#mechanism-backup-and-transfer-zips) | kept | #1975 | Archive manifest support does not imply support for an earlier plan model. | Archive readers check the document model and graph before extracting plan files | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [test_ha_backup_archive.py](../tests_backend/test_ha_backup_archive.py), [test_house_archive.py](../tests_backend/test_house_archive.py) | Pre-graph source archives can be converted in v2.2.0. |
| [cache-formats](#mechanism-cache-formats) | kept | #1865 | A cache is disposable: a mismatch rebuilds it and never becomes a plan. | Rebuilt from the plan | [floor-cache-codec.test.mjs](../test/floor-cache-codec.test.mjs), [floor-cache-runtime.test.mjs](../test/floor-cache-runtime.test.mjs), [floor-cache-preview.test.mjs](../test/floor-cache-preview.test.mjs) | With any change of the cache format. |
| [mixed-host-transport](#mechanism-mixed-host-transport) | kept | #1858 | A new card must still show a plan served by an older integration. | Read-only projection; editing needs the current server format | [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [config-store.test.mjs](../test/config-store.test.mjs), [standalone-plan-host-boundary.test.mjs](../test/standalone-plan-host-boundary.test.mjs), [test_ha_standalone_core_transport.py](../tests_backend/test_ha_standalone_core_transport.py) | Together with the View promise for servers older than 2.2.0. |
| [converter-compatible-output](#mechanism-converter-compatible-output) | kept | #1864 | The default download must open in published stable versions. | Import reads both variants | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py), [converter-output.test.mjs](../test/converter-output.test.mjs), [test_sh3d_convert.py](../tests_backend/test_sh3d_convert.py), [test_ifc_converter.py](../tests_backend/test_ifc_converter.py) | Two stable releases after 2.2.0. |

### Mechanisms added by this work

| Mechanism | Task | What it does | Code | Tests | Next review |
|---|---|---|---|---|---|
| coordinate-write-evidence | #1858 | The card edits only after the server confirms the current coordinate format; a reconnect pauses editing until this is confirmed again. | [writesAllowed](../src/coordinate-write-lock.ts), [coordinatesWritable](../src/ha-plan-host.ts) | [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs), [coordinate-write-barrier-guard.test.mjs](../test/coordinate-write-barrier-guard.test.mjs) | Keep: it protects a plan from an outdated client or server. |
| view-scalar-projection | #1861, #1865 | View converts old settings of an older server in memory. It is the browser copy of the server decoder. | [projectViewConfigScalars](../src/view-config-compatibility.ts), [RETIRED_RANGES](../src/retired-forms.ts) | [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [retired-forms.test.mjs](../test/retired-forms.test.mjs) | Remove together with the View promise for servers older than 2.2.0. |
| current-plan-recognition | #1864 | Decides from the document whether the upgrade code is needed at all. | [is_current_pair](../custom_components/houseplan/core/plan_format.py), [has_historical_fields](../custom_components/houseplan/core/plan_format.py) | [test_historical_boundary.py](../tests_backend/test_historical_boundary.py) | Keep while the upgrade code exists; extend with every newly retired field. |
| pair-admission | #1864 | One check of plan and positions for a current and an upgraded import. | [admit_pair](../custom_components/houseplan/core/pair_admission.py) | [test_historical_boundary.py](../tests_backend/test_historical_boundary.py), [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py) | Keep: a current import needs it as well. |
| upgrade-notices | #1864 | Home Assistant Repairs says why a saved plan was not upgraded. | [report_plan_upgrade](../custom_components/houseplan/repairs.py) | [test_ha_historical_upgrade.py](../tests_backend/test_ha_historical_upgrade.py) | Keep while the upgrade code exists. |
| old-import-names | #1864 | Three small files keep former Python import names of the moved decoders. Product code does not use them. | [historical](../custom_components/houseplan/config_migrations.py), [historical](../custom_components/houseplan/geometry_migration.py), [historical](../custom_components/houseplan/plan_graph_migration.py) | [test_historical_boundary.py](../tests_backend/test_historical_boundary.py) | Remove when no outside tool imports them; two stable releases after 2.2.0 is the earliest date. |
| retired-form-guard | #1865 | Fails when an old field is read outside its named places. It is a check, not product code. | [checkRetiredForms](../scripts/retired-form-guard.mjs), ["readers"](../scripts/retired-form-boundaries.json) | [retired-forms.test.mjs](../test/retired-forms.test.mjs) | Shrink its list whenever a reader disappears; a stale entry fails too. |

### Input paths

| Input | Owning sources and existing evidence |
|---|---|
| <a id="input-store"></a>store | HA Store setup/recovery: config and layout as a pair. [async_resolve_pending_pair](../custom_components/houseplan/store.py). Evidence: [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py), [test_coordinate_scale_migration.py](../tests_backend/test_coordinate_scale_migration.py). |
| <a id="input-wsread"></a>wsRead | HA WebSocket config/get, layout/get, old-backend View and current host. [ws_config_get](../custom_components/houseplan/websocket_api.py), [HaPlanHost](../src/ha-plan-host.ts), [projectViewPlanPair](../src/view-source-coordinates.ts), [projectViewConfigScalars](../src/view-config-compatibility.ts). Evidence: [config-store.test.mjs](../test/config-store.test.mjs), [view-coordinate-basis.test.mjs](../test/view-coordinate-basis.test.mjs), [view-config-compatibility.test.mjs](../test/view-config-compatibility.test.mjs), [smoke_legacy_coordinates_readonly.mjs](../demo/smoke_legacy_coordinates_readonly.mjs). |
| <a id="input-wswrite"></a>wsWrite | HA WebSocket ordinary config/layout writes, guarded copy and revision checks. [expected_layout_rev](../custom_components/houseplan/websocket_api.py), [async_converge_store_pair](../custom_components/houseplan/store.py). Evidence: [test_ha_space_copy.py](../tests_backend/test_ha_space_copy.py), [test_coordinate_scale_migration.py](../tests_backend/test_coordinate_scale_migration.py). |
| <a id="input-transfer"></a>transfer | Portable full/space/plan-only export JSON, preview/revalidate/apply and house transfer ZIP. [parse_document](../custom_components/houseplan/core/import_export.py), [prepare_export_document](../custom_components/houseplan/core/import_export.py), [read_archive](../custom_components/houseplan/core/house_archive.py). Evidence: [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [test_house_archive.py](../tests_backend/test_house_archive.py). |
| <a id="input-backup"></a>backup | Full ZIP backup, snapshot and restore through the paired write boundary. [BackupService](../custom_components/houseplan/backup_service.py), [read_archive](../custom_components/houseplan/core/backup_archive.py). Evidence: [test_ha_backup_archive.py](../tests_backend/test_ha_backup_archive.py). |
| <a id="input-card"></a>card | Lovelace YAML/UI is owned by Home Assistant; card/panel presentation and external profiles are distinct. [fullCardPresentationConfig](../src/card-editor-validation.ts), [externalScreensForEdit](../src/external-screens.ts). Evidence: [card-rotation-preference.test.mjs](../test/card-rotation-preference.test.mjs), [external-screen-views.test.mjs](../test/external-screen-views.test.mjs). |
| <a id="input-cache"></a>cache | Browser startup/floor caches and source-keyed derived geometry, never write authority. [STARTUP_FLOOR_DB](../src/startup-floor-store.ts), [cacheSpaceCoordinates](../src/floor-cache-key.ts). Evidence: [floor-cache-runtime.test.mjs](../test/floor-cache-runtime.test.mjs), [floor-cache-codec.test.mjs](../test/floor-cache-codec.test.mjs). |
| <a id="input-standalone"></a>standalone | Standalone PlanHost handshake, plan-only source, load and transfer. [validateStandaloneHandshake](../src/standalone-plan-host.ts), [PLAN_ONLY_CAPABILITIES](../src/plan-capabilities.ts). Evidence: [standalone-plan-host-boundary.test.mjs](../test/standalone-plan-host-boundary.test.mjs), [test_ha_standalone_core_transport.py](../tests_backend/test_ha_standalone_core_transport.py). |
| <a id="input-converters"></a>converters | Easy, Picture Elements, Sweet Home 3D and IFC through the shared export adapter. [modernDocument](../scripts/sh3d-convert/output.mjs), [documentForDownload](../scripts/sh3d-convert/output.mjs). Evidence: [converter-output.test.mjs](../test/converter-output.test.mjs), [test_sh3d_import_preview.py](../tests_backend/test_sh3d_import_preview.py), [test_ifc_converter.py](../tests_backend/test_ifc_converter.py). |

### Decisions by mechanism

Evidence links are named existing witnesses, not a claim that every referred test was rerun for #1860 or that it proves all supported inputs.

<a id="mechanism-centimetre-coordinates"></a>

#### centimetre-coordinates — retain

- Form: per-space cell_cm, implicitly 5 when absent → coordinate_version:1 with fixed centimetre cells.
- Producer: Old HA stores, backups and exports; dev writers use v1, while the compatible converter target deliberately omits the version and leaves cell_cm:1. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache), [converters](#input-converters).
- Consumers/boundaries: [normalize_pair](../custom_components/houseplan/core/historical/scale_migration.py), [coordinate_cm](../custom_components/houseplan/core/coordinate_units.py), [centimetresPerCell](../src/physical-coordinates.ts), [scale_structure](../custom_components/houseplan/core/historical/scale_structure.py), [async_migrate_scale](../custom_components/houseplan/store.py). Values: No version + no cell_cm is historical 5; no version + cell_cm:1 is also legal. v1 uses 240 cm/unit and permits no shadow or shadow=1. Zero, inconsistent v1 metadata and unknown versions are not canonical.
- First stable: v1 introduced by #1842 (31ec93f3b60cd56296f662f63a9d5f642d061ac8); the canonical ingress and cache boundary from #1846/#1848 is in dev, not in any published stable through v2.1.3.. Until: **not scheduled (keep)**.
- Removal gate: Keep pair migration, uncertain-source recovery, read-only projection, converter wire projection and cache isolation; reconsider only the proven duplicate consumers, never the reader needed for old plans. Evidence: [test_coordinate_scale_migration.py](../tests_backend/test_coordinate_scale_migration.py), [test_coordinate_scale_extras.py](../tests_backend/test_coordinate_scale_extras.py), [test_plan_graph_scale_structure.py](../tests_backend/test_plan_graph_scale_structure.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py). Missing proof: Recheck the mixed-backend product contract after #1858 is shipped; do not infer editor support from archive or frontend acceptance.

<a id="mechanism-opening-features"></a>

#### opening-features — retain

- Form: implicit two-leaf window or swing door/gate, parent contact/invert/flips → optional strict v1 independent leaves/shades or motion/manual namespace; window v2 adds fixed, window/door, glazing and widths.
- Producer: Implicit single openings still come from ordinary creation/import; section-aware edits write v1 or v2 and portable imports can contain either. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone).
- Consumers/boundaries: [materializeWindowFeatures](../src/opening-features.ts), [guard_opening_features_write](../custom_components/houseplan/core/opening_features.py). Values: Missing feature record is a valid implicit opening. Unknown feature versions are rejected for structural import/write; unset leaf fields do not authorize a downgrade.
- First stable: [v1.85.2](https://github.com/Matysh/houseplan-card/releases/tag/v1.85.2) ([6057dcd2](https://github.com/Matysh/houseplan-card/commit/6057dcd21148e9992229e6151f4baa4681ef0052)). Until: **v1.86.1 (inclusive)**. Additive availability (not a retirement decision): Window sections v2 (#1669): [v2.1.0](https://github.com/Matysh/houseplan-card/releases/tag/v2.1.0) ([28def1c7](https://github.com/Matysh/houseplan-card/commit/28def1c7be8e330d82469982a26fcca53488801c)).
- Removal gate: No full deprecation: retain implicit/v1 decoding and version protection unless the new editor can produce every old meaning without loss. V1 and v2 have separate publication anchors. Evidence: [opening-features.test.mjs](../test/opening-features.test.mjs), [test_opening_features.py](../tests_backend/test_opening_features.py), [test_opening_orientation.py](../tests_backend/test_opening_orientation.py), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [test_ha_space_copy.py](../tests_backend/test_ha_space_copy.py).

<a id="mechanism-external-screen-views"></a>

#### external-screen-views — normalize-on-input

- Form: v1 flat presentation per profile → v2 default_view plus space_views by stable space ID.
- Producer: Saved v1 flat screen profiles and older backends; editing a profile saves per-space v2/v3 rather than forcing a rewrite on read. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [card](#input-card).
- Consumers/boundaries: [externalScreensForEdit](../src/external-screens.ts), [EXTERNAL_SCREENS_SCHEMA](../custom_components/houseplan/core/validation.py). Values: Missing per-space override inherits the default; unknown IDs and allowed opaque fields survive projection. Do not equate omission with a reset.
- First stable: [v1.84.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.84.0) ([e7331b1f](https://github.com/Matysh/houseplan-card/commit/e7331b1fb1c00579d447f8a811d5e548217947dd)). Until: **v1.85.1 (inclusive)**.
- Removal gate: Test mixed-backend projection and all imports before narrowing the working reader; old profile decoding must remain at ingress. Evidence: [external-screen-views.test.mjs](../test/external-screen-views.test.mjs), [test_external_screens.py](../tests_backend/test_external_screens.py), [test_ha_external_screens_websocket.py](../tests_backend/test_ha_external_screens_websocket.py).

<a id="mechanism-external-screen-projection"></a>

#### external-screen-projection — normalize-on-input

- Form: same installation-wide projection and four profile angles → explicit independent Flat/2.5D per view and eight valid isometric angles.
- Producer: Saved v2 screen profiles and export snapshots; the explicit editor produces v3 views with independent mode and angle. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [card](#input-card).
- Consumers/boundaries: [externalScreensForEdit](../src/external-screens.ts), [EXTERNAL_SCREENS_V3_SCHEMA](../custom_components/houseplan/core/validation.py). Values: An explicit angle of 0 is an orientation, not a missing value. A v2 writer must not clobber v3 fields; the wire schema can preserve a future namespace opaquely without treating it as editable v2.
- First stable: [v1.86.1](https://github.com/Matysh/houseplan-card/releases/tag/v1.86.1) ([32f6cee0](https://github.com/Matysh/houseplan-card/commit/32f6cee03f6979a588a9b8d5df4c1716281ae62e)). Until: **v2.0.1 (inclusive)**.
- Removal gate: Prove all old angles/inheritance and v2-writer behavior after normalization, while retaining the opaque/version guard. Evidence: [external-screen-views.test.mjs](../test/external-screen-views.test.mjs), [test_external_screens.py](../tests_backend/test_external_screens.py), [test_ha_external_screens_websocket.py](../tests_backend/test_ha_external_screens_websocket.py).

<a id="mechanism-display-ripple"></a>

#### display-ripple — retired-runtime

- Form: display:ripple → display:icon_ripple.
- Producer: Historical marker display:ripple from older HA and restores; current writers use icon_ripple. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [currentDisplayToken](../src/retired-forms.ts), [currentDisplayToken](../src/view-config-compatibility.ts), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Only the known token ripple is an alias. Missing display uses normal defaults; numeric zero or an unknown token is not this migration.
- First stable: [v1.59.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.59.0) ([d2bec266](https://github.com/Matysh/houseplan-card/commit/d2bec266ed2c2c01167a15c910c028cc3bfa17fa)). Until: **v1.59.2 (inclusive)**.
- Removal gate: Working code was cleaned in #1865. Keep the server decoder for old Store files and archives, and the View projection while an older server may still supply the form. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-vacuum-trail"></a>

#### vacuum-trail — retired-runtime

- Form: trail:boolean|null → trail_mode:never|cleaning|always.
- Producer: Older HA and archived marker settings use trail; current vacuum editor writes trail_mode. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [currentTrailMode](../src/retired-forms.ts), [currentTrailMode](../src/view-config-compatibility.ts), [migrateLosslessly](../src/plan-optimizer.ts), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Explicit valid trail_mode wins; false is never, old true/omission otherwise use cleaning. An unknown current mode is validated, not a numeric/boolean alias.
- First stable: [v1.54.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.54.0) ([75524d9d](https://github.com/Matysh/houseplan-card/commit/75524d9d853710dbde2672c6c0bf87e4b84e03fa)). Until: **v1.54.2 (inclusive)**.
- Removal gate: Working code was cleaned in #1865. Keep the server decoder for old Store files and archives, and the View projection while an older server may still supply the form. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-plan-scale"></a>

#### plan-scale — retired-runtime

- Form: plan_scale uniform, per-axis overrides optional → plan_scale_x/y independent.
- Producer: Old drawings and transfers with uniform plan_scale; current backdrop editor writes independent scales. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache), [converters](#input-converters).
- Consumers/boundaries: [planScale](../src/view-config-compatibility.ts), [scaleBackdrop](../src/view-source-coordinates.ts), [migrateLosslessly](../src/plan-optimizer.ts), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Axes inherit independently only when missing/null. Explicit numbers are not tested by truthiness; invalid scales still follow schema/geometry bounds.
- First stable: [v1.60.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.60.0) ([29fb9deb](https://github.com/Matysh/houseplan-card/commit/29fb9deb43f59f9c2477ae4b11391dc76b0efb15)). Until: **v1.60.3 (inclusive)**.
- Removal gate: Working code was cleaned in #1865. Keep the server decoder for old Store files and archives, and the View projection while an older server may still supply the form. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-space-glow"></a>

#### space-glow — retired-runtime

- Form: fill_mode:glow → fill_mode:none + glow_enabled.
- Producer: Old space fill_mode:glow in saved configs/exports; current settings separate fill and Glow. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [isGlowFill](../src/retired-forms.ts), [isGlowFill](../src/view-config-compatibility.ts), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Explicit glow_enabled:false wins. No flag is not an explicit off; unknown fill token is not Glow.
- First stable: [v1.61.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.61.0) ([fb382bfa](https://github.com/Matysh/houseplan-card/commit/fb382bfa11d4bf7bbd826c01ae7330757e836b90)). Until: **v1.63.0 (inclusive)**.
- Removal gate: Working code was cleaned in #1865. Keep the server decoder for old Store files and archives, and the View projection while an older server may still supply the form. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-room-glow"></a>

#### room-glow — retired-runtime

- Form: room fill_mode:glow → inherited fill + room glow boolean.
- Producer: Old room fill_mode:glow in room settings or transfer; room editor writes a separate override on top of space inheritance. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [isGlowFill](../src/retired-forms.ts), [isGlowFill](../src/view-config-compatibility.ts), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Explicit false stays off; omission inherits where applicable. Do not turn inherited fill into an explicit fill mode.
- First stable: [v1.61.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.61.0) ([fb382bfa](https://github.com/Matysh/houseplan-card/commit/fb382bfa11d4bf7bbd826c01ae7330757e836b90)). Until: **v1.63.0 (inclusive)**.
- Removal gate: Working code was cleaned in #1865. Keep the server decoder for old Store files and archives, and the View projection while an older server may still supply the form. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-decor-width"></a>

#### decor-width — retired-runtime

- Form: width in render units → width_cm physical.
- Producer: Historical render-unit width in drawings and earlier tools; editor/converters prefer physical width_cm. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache), [converters](#input-converters).
- Consumers/boundaries: [RETIRED_RANGES.width](../src/view-config-compatibility.ts), [scaleDecor](../src/view-source-coordinates.ts), [migrateLosslessly](../src/plan-optimizer.ts), [_legacy_style](../custom_components/houseplan/core/historical/scale_extras.py), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Positive authoritative width_cm wins; absent falls back. Zero/invalid dimensions are not equivalent to valid positive width. The decoder covers the whole range the schema accepts; other values are not converted.
- First stable: [v1.60.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.60.0) ([29fb9deb](https://github.com/Matysh/houseplan-card/commit/29fb9deb43f59f9c2477ae4b11391dc76b0efb15)). Until: **v1.60.3 (inclusive)**.
- Removal gate: Working code was cleaned in #1865. Keep the server decoder for old Store files and archives, and the View projection while an older server may still supply the form. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-decor-text-size"></a>

#### decor-text-size — retired-runtime

- Form: size:s|m|l or scale multiplier → size_cm physical.
- Producer: Older render-unit size/scale on labels; current style editors/converters emit physical size_cm. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache), [converters](#input-converters).
- Consumers/boundaries: [retiredTextScale](../src/retired-forms.ts), [retiredTextScale](../src/view-config-compatibility.ts), [scaleDecor](../src/view-source-coordinates.ts), [migrateLosslessly](../src/plan-optimizer.ts), [_legacy_style](../custom_components/houseplan/core/historical/scale_extras.py), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Explicit valid size_cm wins, then old scale before s/m/l. Zero/unknown token is not a physical size; do not clamp a legally larger old rendering during read.
- First stable: [v1.60.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.60.0) ([29fb9deb](https://github.com/Matysh/houseplan-card/commit/29fb9deb43f59f9c2477ae4b11391dc76b0efb15)). Until: **v1.60.3 (inclusive)**.
- Removal gate: Working code was cleaned in #1865. Keep the server decoder for old Store files and archives, and the View projection while an older server may still supply the form. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-decor-live-link"></a>

#### decor-live-link — retain

- Form: one entity/attr/unit + optional {} placeholder → inline {entity[:attribute]} references.
- Producer: Historical one-entity text was serialized by older editors; explicit attribute/unit and old input can survive current transfer. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone).
- Consumers/boundaries: [liveText](../src/logic.ts), [_decorTextDialog](../src/houseplan-editor-runtime.ts), [migrateLosslessly](../src/plan-optimizer.ts). Values: No entity leaves static text; explicit units/attributes and a numeric reading of zero must stay visible. A template with unknown tokens is not rewritten automatically.
- First stable: Inline replacement is beta-era; a full semantic replacement for explicit units/noncanonical attribute names does not exist.. Until: **not scheduled (keep)**.
- Removal gate: Only retire after the new template grammar exactly represents old units and attribute names on every supported input. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-square-canvas"></a>

#### square-canvas — upgrade-archive-only

- Form: aspect-based paired coordinates → square config/layout coordinates + plan_aspect.
- Producer: The aspect metadata identifies a pre-graph canvas. A retained rollback export or read-only View can still encounter it. Inputs: [store](#input-store), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup).
- Consumers/boundaries: [migrate_config/migrate_layout](../custom_components/houseplan/core/historical/geometry_migration.py), [migrate_pair](../custom_components/houseplan/core/historical/config_migrations.py). Values: Old aspect is not the current image aspect. Do not treat unspecified/invalid/nonpositive source aspect as physical scaling evidence.
- First stable: [v1.49.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.49.0) ([94b29896](https://github.com/Matysh/houseplan-card/commit/94b298962a34baf8da16b15484304092bcfe191c)). Until: **v1.50.1 (inclusive)**.
- Removal gate: Since #1975 the Store and import refuse this source without converting it. Use v2.2.0 to complete a legacy upgrade. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-derived-segments"></a>

#### derived-segments — retired-runtime

- Form: standalone per-space segments → walls derived from room contours.
- Producer: Stale clients or backups can still submit obsolete spaces[].segments. Current writes discard only that list on the outbound copy; no current renderer consumes it. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [canonicalizeConfigWrite](../src/coordinate-canonicalization.ts), [migrateLosslessly](../src/plan-optimizer.ts), [SPACE_SCHEMA](../custom_components/houseplan/core/validation.py), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: Absent, empty or populated historical segment lists do not stand in for wall_segments, partitions, draft segments, walls or the graph.
- First stable: [v1.21.1](https://github.com/Matysh/houseplan-card/releases/tag/v1.21.1) ([65268a79](https://github.com/Matysh/houseplan-card/commit/65268a798524531d7d7ff10d1454fe5f1b27bd4f)). Until: **v1.21.3 (inclusive)**.
- Removal gate: Keep v1 decoding, the stale-input schema and the explicit Optimize report. #1863 removed only the ordinary editor duplicate; retain the named outbound boundary. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-zero-wall-boundaries"></a>

#### zero-wall-boundaries — retain

- Form: open_spans/open_to virtual contours below model9 → proven cm:0 wall atoms.
- Producer: Older structural drafts and archived layouts carry open_spans/open_to; current structure uses zero-thickness wall atoms. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone).
- Consumers/boundaries: [legacyZeroContourLines](../src/zero-walls.ts), [expandLegacyOpenSpans](../src/open-spans.ts), [commitWallSegmentModelInPlace](../src/wall-segment-model.ts), [commit_wall_segment_model](../custom_components/houseplan/core/wall_segment_model.py). Values: cm:0 is meaningful and must not become default positive thickness. Missing draft ownership is not proof of an exterior or opaque wall.
- First stable: [v1.68.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.68.0) ([a66fb7ef](https://github.com/Matysh/houseplan-card/commit/a66fb7ef53906bed33c6f92369b14e8e398be3bd)). Until: **v1.69.0 (inclusive)**.
- Removal gate: Keep the degraded read path and versioned structural decoder until proof covers openings, lighting, tolerated drafts and host resolution across all inputs. Evidence: [test_wall_segment_model.py](../tests_backend/test_wall_segment_model.py), [wall-segment-model.test.mjs](../test/wall-segment-model.test.mjs).

<a id="mechanism-wall-model-chain"></a>

#### wall-model-chain — retain

- Form: catalogue-less rooms, old drafts, midpoint-only thickness/host evidence → model11 exact graph with derived catalogue and proven hosts.
- Producer: Saved Store and portable input require an exact graph; supplied draft geometry can still be compiled by the editor and converters. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [converters](#input-converters).
- Consumers/boundaries: [commitWallSegmentModelInPlace](../src/wall-segment-model.ts), [exactCoveringWall](../src/wall-thickness.ts), [dimensionCarriers/WallDimensionGeometry](../src/wall-side-dimension-geometry.ts), [commit_wall_segment_model](../custom_components/houseplan/core/wall_segment_model.py), [validate_wall_model_transition](../custom_components/houseplan/core/validation.py). Values: Missing root model_version is historical, not 11. Unknown forward version is not silently selected; explicit cm:0 remains valid evidence.
- First stable: Multiple independent structural migrations; model number is not a scalar-field sunset date.. Until: **not scheduled (keep)**.
- Removal gate: Reject a missing graph at saved-plan boundaries. Keep exact projection and draft compilation for current authors. Evidence: [test_wall_segment_model.py](../tests_backend/test_wall_segment_model.py), [wall-segment-model.test.mjs](../test/wall-segment-model.test.mjs).

<a id="mechanism-discovery-materialization"></a>

#### discovery-materialization — normalize-on-input

- Form: unseeded runtime discovery filter → filter_seeded + explicit hidden marker intents.
- Producer: Older or still-unseeded installations use show_all; the editor with authoritative device roster seeds explicit markers. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [seedHiddenBindings/buildDevices](../src/devices.ts), [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py). Values: False has meaning, absent uses the applicable defaults, seeded true is the only evidence for removing the obsolete flag. In both cards, a stale flag cannot override seeded filtering.
- First stable: [v1.51.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.51.0) ([694e1e9a](https://github.com/Matysh/houseplan-card/commit/694e1e9a3b3c1564d0f10eae036fc59dd7d02240)). Until: **v1.51.2 (inclusive)**.
- Removal gate: Do not seed from a backup without its roster. Prove authoritative seeding, preserved hidden devices, old View and repeat-open no-op. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-room-appearance"></a>

#### room-appearance — normalize-on-input

- Form: global wall fill / coupled room caption colour → local wall_fill/name_color.
- Producer: Historical global wall palette/coupled label colour from old installs and snapshot; current space edits author local wall_fill/name_color. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone).
- Consumers/boundaries: [spaceAppearanceOf](../src/room-appearance.ts), [normalize_room_appearance](../custom_components/houseplan/core/room_appearance.py). Values: Absence intentionally inherits. Valid explicitly authored colour stays authoritative; numeric zero and invalid colour are not defaults.
- First stable: [v1.83.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.83.0) ([a94ad5a9](https://github.com/Matysh/houseplan-card/commit/a94ad5a92105075eae18f4ae48648abe8c629f98)). Until: **v1.84.0 (inclusive)**.
- Removal gate: Prove independent wall fill, labels and metrics on old View, transfer and detached source; preserve omitted current defaults. Evidence: [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [room-appearance.test.mjs](../test/room-appearance.test.mjs).

<a id="mechanism-space-lighting"></a>

#### space-lighting — retain

- Form: installation-wide lighting and background inherited by floors → plan_lighting_version:1 with independent space settings.
- Producer: Previous stores/archives carry global background, compass, rays, moon and selected palette entries; current settings are per-space. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone).
- Consumers/boundaries: [lightingSpaceOf](../src/space-lighting-settings.ts), [materialize_space_lighting](../custom_components/houseplan/core/lighting_settings.py). Values: The marker makes omission a current value and prevents stale saves from restoring inherited defaults. Zero degrees, alpha zero and false are explicit values.
- First stable: Per-space lighting is not yet in a stable release.. Until: **not scheduled (keep)**.
- Removal gate: Keep the separately verified before-image and the old-host View adapter until that mixed-version read and legacy imports are retired. Evidence: [test_lighting_settings.py](../tests_backend/test_lighting_settings.py), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [space-background.test.mjs](../test/space-background.test.mjs).

<a id="mechanism-space-font-scale"></a>

#### space-font-scale — retain

- Form: card_font_scale common multiplier → independent card_name_scale/card_label_scale.
- Producer: Current space Save carries an existing common rollback mirror through previous settings; new rows author separate name and label scales. Old HA and archives can provide only the common field. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone).
- Consumers/boundaries: [spaceDisplayOf](../src/logic.ts), [SPACE_DISPLAY_SCHEMA](../custom_components/houseplan/core/validation.py), [spaceDialogSettings](../src/editors/space-dialog-draft.ts). Values: Omitted independent names/labels inherit common value. Explicit valid sizes are retained separately; zero is not a synonym for inheritance.
- First stable: [v1.82.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.82.0) ([acd2e668](https://github.com/Matysh/houseplan-card/commit/acd2e6685f8e511d8ccbe3a1064d03a983d39a84)). Until: **v1.83.1 (inclusive)**.
- Removal gate: The mirror is still preserved by a current writer and read by old consumers. Remove only after deliberate preservation-policy change and precise old-source text-scale proof. Evidence: [test_validation.py](../tests_backend/test_validation.py), [device-battery-settings.test.mjs](../test/device-battery-settings.test.mjs).

<a id="mechanism-vacuum-map-calibration"></a>

#### vacuum-map-calibration — retain

- Form: map_id→matrix without source/space → explicit versioned map_routes.
- Producer: Existing backups/older HA can have only map_id calibration; authorized route edits with a proven source author map_routes. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup).
- Consumers/boundaries: [effectiveRoutes](../src/vacuum-routes.ts), [convertLegacyRoutes](../src/vacuum-route-edit.ts), [scale_marker_extras](../custom_components/houseplan/core/historical/scale_extras.py), [effective_routes](../custom_components/houseplan/core/vacuum_routes.py). Values: Source/space may be absent, not equivalent to a guessed floor. Zero-valued transform coefficients can be valid; invalid matrices are not route evidence.
- First stable: A total replacement needs exact robot source/space evidence unavailable in a context-free old backup.. Until: **not scheduled (keep)**.
- Removal gate: Only convert or retire after proving original robot/map/floor identity; use repeat-open plus old backup and provider-trail cases. Evidence: [test_vacuum_routes.py](../tests_backend/test_vacuum_routes.py), [vacuum-routes.test.mjs](../test/vacuum-routes.test.mjs).

<a id="mechanism-marker-cover-action"></a>

#### marker-cover-action — retain

- Form: tap_action:cover → UI projection toggle.
- Producer: Persisted explicit cover action from older markers remains accepted; current UI projects it without rewriting untouched marker. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup).
- Consumers/boundaries: [resolveToggle/legacy-cover](../src/device-toggle.ts), [TAP_ACTIONS](../src/logic.ts). Values: Missing action uses ordinary intent; explicit cover is not generic toggle. Unknown field or zero cannot substitute a chosen target.
- First stable: No semantically identical replacement for explicit historical cover-target authority.. Until: **not scheduled (keep)**.
- Removal gate: Require equivalent entity/service intent in all valid legacy bindings before replacement; preserve existing safety gating. Evidence: [test_validation.py](../tests_backend/test_validation.py), [device-toggle.test.mjs](../test/device-toggle.test.mjs).

<a id="mechanism-marker-value-presentation"></a>

#### marker-value-presentation — retain

- Form: implicit temperature/humidity source + secondary metric → explicit value_badge single source.
- Producer: Old implicit source and supplemental metric come from saved marker and live HA resolution; explicit user edit authors value_badge. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup).
- Consumers/boundaries: [legacySource](../src/device-value-badge.ts), [legacySupplementalMetrics](../src/device-face.ts). Values: Missing/nullable value_badge is not a zero-valued sensor reading; two old metrics can be visible and one current field cannot always express them.
- First stable: The new single badge cannot represent two old metrics without loss.. Until: **not scheduled (keep)**.
- Removal gate: Keep old resolution until a tested canonical choice preserves both observable metrics without guessing. Evidence: [device-face.test.mjs](../test/device-face.test.mjs), [logic.test.mjs](../test/logic.test.mjs).

<a id="mechanism-layout-owner-repair"></a>

#### layout-owner-repair — retain

- Form: grp_<HA-area> and old/missing space references → exact owner-derived stable space reference.
- Producer: Older layout keys and imported historical layouts may carry unstable area references; current writers use exact proven owners and space IDs. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone).
- Consumers/boundaries: [repairSpaceReferences](../src/space-reference-repair.ts), [resolveInitialSpace](../src/initial-load.ts). Values: Origin x/y=0 is a real placement; a missing space reference is not a fallback to an unrelated active floor, and unknown owners are preserved on refusal.
- First stable: Unverified owner/registry-unavailable references intentionally have no guessed replacement.. Until: **not scheduled (keep)**.
- Removal gate: Require same-owner proof against a real roster and repeat-open/restore coverage before removing historical owner resolution. Evidence: [space-reference-repair.test.mjs](../test/space-reference-repair.test.mjs).

<a id="mechanism-content-url"></a>

#### content-url — retain

- Form: /houseplan_files/plans|files old URL → /api/houseplan/content authenticated URL.
- Producer: Historical backup or old backend can produce old owned file URL; current files and external references still share URL fields. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [contentUrl](../src/logic.ts), [ws_content_sign](../custom_components/houseplan/websocket_api.py). Values: Missing/empty attachment is not a file. External/unknown URLs are not proof of a House Plan owned path.
- First stable: External URLs and historical local URLs share fields; exact scoped rewrite provenance is not established.. Until: **not scheduled (keep)**.
- Removal gate: Preserve scoped old local-content projection and asset ownership on old backend/import; no blind rewrite by field or string resemblance. Evidence: [logic.test.mjs](../test/logic.test.mjs), [test_ha_import_export.py](../tests_backend/test_ha_import_export.py).

<a id="mechanism-full-card-rotation-fallback"></a>

#### full-card-rotation-fallback — retain

- Form: optional rotation selected as a legacy quarter-turn fallback beneath local settings → optional plan_rotation explicitly authors an independent angle for a full dashboard card.
- Producer: Older and manually authored Lovelace YAML can still specify rotation; new editor has optional independent plan_rotation. Inputs: [card](#input-card).
- Consumers/boundaries: [fullCardPresentationConfig](../src/card-editor-validation.ts), [legacyRotation](../src/editor.ts). Values: Omitted plan_rotation keeps fallback semantics; 0 is a valid explicit current angle, not missing. Unsupported angles are not a generic default.
- First stable: [v1.86.1](https://github.com/Matysh/houseplan-card/releases/tag/v1.86.1) ([50624511](https://github.com/Matysh/houseplan-card/commit/506245111566c6fb36bb8076042a626684051a28)). Until: **v2.0.1 (inclusive)**.
- Removal gate: House Plan Store cannot rewrite dashboard YAML. Require a deliberate external configuration migration and precedence/fixed-floor tests. Evidence: [card-editor-validation.test.mjs](../test/card-editor-validation.test.mjs), [card-rotation-preference.test.mjs](../test/card-rotation-preference.test.mjs).

<a id="mechanism-card-option"></a>

#### card-option — retain

- Form: Lovelace tap_action → per-marker action.
- Producer: Existing Lovelace YAML may retain card-level tap_action; runtime uses per-marker actions rather than reading that card setting. Inputs: [card](#input-card).
- Consumers/boundaries: [CardConfig](../src/types.ts). Values: Missing, zero or unknown retired card option gives no additional live action. Existing YAML is not rewritten.
- First stable: External Lovelace option; House Plan server cannot rewrite another integration’s persisted card config.. Until: **not scheduled (keep)**.
- Removal gate: No live behavior to remove. Dropping tolerated YAML needs a separate external configuration policy; not part of scalar Store cleanup. Evidence: [config-audit.test.mjs](../test/config-audit.test.mjs).

<a id="mechanism-weather-option"></a>

#### weather-option — retired-runtime

- Form: unused weather entity setting → sun geometry/elevation without weather entity.
- Producer: Older backup or stale input may carry weather_entity; current writer and lighting calculations no longer use it. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [cache](#input-cache).
- Consumers/boundaries: [_scalars_v1](../custom_components/houseplan/core/historical/config_migrations.py), [_saveSettingsDialog](../src/houseplan-editor-runtime.ts), [CONFIG_SCHEMA](../custom_components/houseplan/core/validation.py). Values: Absent is normal; decoder drops only the bounded retired field. Unknown settings are not reclassified or removed.
- First stable: [v1.60.2](https://github.com/Matysh/houseplan-card/releases/tag/v1.60.2) ([2a8302f4](https://github.com/Matysh/houseplan-card/commit/2a8302f4d6af58a6f2182bc569e4003b658a1d4d)). Until: **v1.61.0 (inclusive)**.
- Removal gate: Working duplicate was already retired in #1015. Keep the historical decoder/strict stale-input behavior as long as old restores are supported. Evidence: [test_config_migrations.py](../tests_backend/test_config_migrations.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-unused-vacuum-options"></a>

#### unused-vacuum-options — retain

- Form: opaque hidden vacuum options → no replacement decision.
- Producer: Only persisted opaque marker vacuum room_highlight/segment_map from older or untouched data; no canonical replacement established. Inputs: [store](#input-store), [wsRead](#input-wsread), [wsWrite](#input-wswrite), [transfer](#input-transfer), [backup](#input-backup).
- Consumers/boundaries: [MARKER_SCHEMA](../custom_components/houseplan/core/validation.py). Values: Absent means no payload; false, zero or opaque accepted values must not be collapsed by an audit counter.
- First stable: No supported replacement or product retirement decision has been proven.. Until: **not scheduled (keep)**.
- Removal gate: No authority to drop stored options. Require explicit product decision, replacement semantics and lossless restore/write proof. Evidence: [test_validation.py](../tests_backend/test_validation.py), [config-audit.test.mjs](../test/config-audit.test.mjs).

<a id="mechanism-store-background-1-1"></a>

#### store-background-1.1 — upgrade-archive-only

- Form: Store 1.x below 1.2 with implicit background; modern missing setting still has a default → Static default for migration; current static/daynight preserves authored behavior..
- Producer: Old Store and backups; explicit or absent current background accepted by their respective schemas. Inputs: [store](#input-store), [backup](#input-backup), [transfer](#input-transfer).
- Consumers/boundaries: [migrate_config_background_mode](../custom_components/houseplan/store.py), [_materialize_global_background](../custom_components/houseplan/core/import_export.py). Values: Only the historical Store hook supplies static for a non-current legacy token. Current invalid import data is not reinterpreted as old Store.
- First stable: Store hook and ordinary optional default are distinct; there is no equivalent replacement for the historical upgrade hook.. Until: **not scheduled (keep)**. Additive availability (not a retirement decision): Store 1.2 background upgrade: [v1.64.0](https://github.com/Matysh/houseplan-card/releases/tag/v1.64.0) ([debb13ba](https://github.com/Matysh/houseplan-card/commit/debb13baa280042c79a004c97152e3b1be5ab11b)).
- Removal gate: Retain old Store upgrader and current missing default; do not treat absent as an expired field. Evidence: [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [test_ha_config_migrations.py](../tests_backend/test_ha_config_migrations.py).

<a id="mechanism-portable-envelope"></a>

#### portable-envelope — retain

- Form: Portable JSON v1/v2 (including compatible converter v2); v3 adds opening-feature envelope. Furniture extensions use v4/v5; kind:house uses a separate v4 document. → Explicitly validated version, kind and contents. A supported envelope must contain model 11 with its graph..
- Producer: HA export, backup snapshot, plan-only standalone or converter; full-installation ZIP and house ZIP are separate manifests. Inputs: [transfer](#input-transfer), [backup](#input-backup), [standalone](#input-standalone), [converters](#input-converters).
- Consumers/boundaries: [FURNITURE_EXPORT_VERSIONS](../custom_components/houseplan/core/import_export.py), [EXPORT_VERSION](../custom_components/houseplan/core/house_document.py). Values: Unknown versions fail instead of opening as current; field omission and explicit zero/null follow each payload schema.
- First stable: No single successor across full, space, plan-only, furniture and house documents; format version is not a release number.. Until: **not scheduled (keep)**.
- Removal gate: Keep compatible envelope parsers for model-11 documents. Older plan models are refused independently of the envelope version. Evidence: [test_ha_import_export.py](../tests_backend/test_ha_import_export.py), [test_house_archive.py](../tests_backend/test_house_archive.py), [test_core_archive_compatibility.py](../tests_backend/test_core_archive_compatibility.py).

<a id="mechanism-backup-and-transfer-zips"></a>

#### backup-and-transfer-zips — retain

- Form: Existing full ZIP manifest v1 and house transfer archive v1/v2 with nested documents → Validate the document model and graph in staged restore or transfer. Then convert the supported graph coordinates when needed..
- Producer: BackupService and house transfer export; old saved copies are external files with no guaranteed rewrite. Inputs: [backup](#input-backup), [transfer](#input-transfer).
- Consumers/boundaries: [houseplan-full-backup](../custom_components/houseplan/core/backup_archive.py), [houseplan-plan-transfer](../custom_components/houseplan/core/house_archive.py). Values: Missing assets remain represented as missing, not blank/zero assets; unknown manifests are rejected.
- First stable: Current persisted external backup ABI, no announced equivalent replacement.. Until: **not scheduled (keep)**.
- Removal gate: Preserve the two manifest readers and paired recovery. Refuse a pre-graph document before materializing a candidate. Evidence: [test_ha_backup_archive.py](../tests_backend/test_ha_backup_archive.py), [test_house_archive.py](../tests_backend/test_house_archive.py).

<a id="mechanism-cache-formats"></a>

#### cache-formats — retain

- Form: Previously generated startup/IndexedDB snapshots and derived floor cache → Versioned format, source-aware identity and preview fallback; invalid/unmatched entries rebuild from the authoritative plan..
- Producer: Browser startup/floor workers from the available host source; snapshots do not author persisted config/layout. Inputs: [cache](#input-cache), [wsRead](#input-wsread), [standalone](#input-standalone).
- Consumers/boundaries: [STARTUP_FLOOR_DB](../src/startup-floor-store.ts), [FLOOR_CACHE_ALGORITHM](../src/floor-cache-key.ts), [decodeGeometryValue](../src/floor-cache-codec.ts). Values: Zero coordinates may be valid. Missing/corrupt/unknown cache yields miss or authorized preview fallback, not edit permission or a new saved plan.
- First stable: Derived cache is disposable; no config migration timeout applies.. Until: **not scheduled (keep)**.
- Removal gate: Only discard historical cache compatibility with a tested schema/key bump, cold/warm parity and preserved view/editor authority. Evidence: [floor-cache-codec.test.mjs](../test/floor-cache-codec.test.mjs), [floor-cache-runtime.test.mjs](../test/floor-cache-runtime.test.mjs), [floor-cache-preview.test.mjs](../test/floor-cache-preview.test.mjs).

<a id="mechanism-mixed-host-transport"></a>

#### mixed-host-transport — retain

- Form: Older backend read result/capability advertisement and standalone plan-only source → Project and validate before rendering. Write capability and revision checks are separate from View and cache state..
- Producer: HA integration, older backend still supported for View, or explicitly capability-scoped standalone adapter. Inputs: [wsRead](#input-wsread), [wsWrite](#input-wswrite), [standalone](#input-standalone).
- Consumers/boundaries: [ws_layout_get](../custom_components/houseplan/websocket_api.py), [fetchFresh](../src/config-store.ts), [validateStandaloneHandshake](../src/standalone-plan-host.ts). Values: Missing capability is not true; zero revision is a valid revision, not a missing acknowledgement.
- First stable: Active compatibility requirement (#1858); no stable removal date is assigned.. Until: **not scheduled (keep)**.
- Removal gate: Keep mixed-version View and standalone capabilities. Confirm #1858 behavior after release; do not infer old-server write authority from geometry or version string. Evidence: [config-store.test.mjs](../test/config-store.test.mjs), [standalone-plan-host-boundary.test.mjs](../test/standalone-plan-host-boundary.test.mjs), [test_ha_standalone_core_transport.py](../tests_backend/test_ha_standalone_core_transport.py).

<a id="mechanism-converter-compatible-output"></a>

#### converter-compatible-output — retain

- Form: Prior unversioned converter files and supported compatible download without coordinate_version. → Both use the exact same physical model11 graph and positions; current writes coordinate_version:1, compatible keeps cell_cm:1 and omits the version in the v2 envelope..
- Producer: Shared writer for Easy, Picture Elements, Sweet Home 3D and IFC: compatible remains the default; current target is explicit. Inputs: [converters](#input-converters), [transfer](#input-transfer), [standalone](#input-standalone).
- Consumers/boundaries: [documentForDownload](../scripts/sh3d-convert/output.mjs), [DEFAULT_DOWNLOAD_TARGET](../scripts/sh3d-convert/output.mjs). Values: Omitting the version in this exact output does not imply a missing cell size; numeric positions may be zero. Unknown targets/refused bounds are not silently reprojected.
- First stable: #1853 changes the producer in dev, not a published stable retirement of compatible downloads.. Until: **not scheduled (keep)**.
- Removal gate: Keep compatible output and direct old-file import. Require tested old-version consumption, original coordinate fixtures and an explicit policy before retiring either target. Evidence: [converter-output.test.mjs](../test/converter-output.test.mjs), [test_sh3d_convert.py](../tests_backend/test_sh3d_convert.py), [test_ifc_converter.py](../tests_backend/test_ifc_converter.py).

<!-- generated audit end -->

## Surface-finish extension in v2.3.0 (#1779)

The optional graph, room, opening and column fields, portable export version
6, and `surface_finish_api` write gate are recorded in
[Architectural surface finishes](CONFIG-COMPATIBILITY.md#architectural-surface-finishes-1779).
Pre-existing formats retain their original inventory entries.
