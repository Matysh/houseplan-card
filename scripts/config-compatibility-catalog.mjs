// #1015. Decisions about persisted representations, not a second task backlog.
import published from './config-published-releases.json' with { type: 'json' };
import { COMPATIBILITY_RESULTS } from './config-compatibility-results.mjs';
import { ADDITIONAL_COMPATIBILITY, BRANCH_AUDIT } from './config-compatibility-boundaries.mjs';
export function publishedStableSequence(releases) {
  return releases.filter((item) => !item.isDraft && !item.isPrerelease && /^v\d+\.\d+\.\d+$/.test(item.tagName)
    && typeof item.publishedAt === 'string' && Number.isFinite(Date.parse(item.publishedAt)))
    .sort((a, b) => a.publishedAt.localeCompare(b.publishedAt)).map((item) => item.tagName);
}
export const PUBLISHED_STABLES = Object.freeze(publishedStableSequence(published.releases));
export function sunsetUntil(since, sequence = PUBLISHED_STABLES) {
  if (since.kind !== 'stable') return { kind: 'keep', reason: since.reason };
  const index = sequence.indexOf(since.release);
  if (index < 0) throw new Error(`Unpublished since release: ${since.release}`);
  return index + 2 < sequence.length
    ? { kind: 'stable', release: sequence[index + 2], after: since.release, count: 2 }
    : { kind: 'pending', after: since.release, count: 2, remaining: index + 3 - sequence.length };
}
const oldBackend = 'View also supports a newer frontend with an older backend; version mismatch does not gate reads. That backend cannot run the new canonical decoder.';
const unknown = (reason) => ({ kind: 'unproven', reason });
const stable = (commit, release) => ({ kind: 'stable', commit, release });
const source = (path, symbol) => ({ path, symbol });
const contractProofs = {
  'centimetre-coordinates': ['tests_backend/test_coordinate_scale_migration.py', 'tests_backend/test_coordinate_scale_extras.py',
    'tests_backend/test_plan_graph_scale_structure.py', 'tests_backend/test_ha_config_migrations.py'],
  'opening-features': ['test/opening-features.test.mjs', 'tests_backend/test_opening_features.py', 'tests_backend/test_opening_orientation.py', 'tests_backend/test_ha_import_export.py', 'tests_backend/test_ha_space_copy.py'],
  'external-screen-views': ['test/external-screen-views.test.mjs', 'tests_backend/test_external_screens.py', 'tests_backend/test_ha_external_screens_websocket.py'],
  'external-screen-projection': ['test/external-screen-views.test.mjs', 'tests_backend/test_external_screens.py', 'tests_backend/test_ha_external_screens_websocket.py'],
  'full-card-rotation-fallback': ['test/card-editor-validation.test.mjs', 'test/card-rotation-preference.test.mjs'],
  'wall-model-chain': ['tests_backend/test_wall_segment_model.py', 'test/wall-segment-model.test.mjs'],
  'zero-wall-boundaries': ['tests_backend/test_wall_segment_model.py', 'test/wall-segment-model.test.mjs'],
  'room-appearance': ['tests_backend/test_ha_import_export.py', 'test/room-appearance.test.mjs'],
  'space-lighting': ['tests_backend/test_lighting_settings.py', 'tests_backend/test_ha_import_export.py', 'test/space-background.test.mjs'],
  'space-font-scale': ['tests_backend/test_validation.py', 'test/device-battery-settings.test.mjs'],
  'vacuum-map-calibration': ['tests_backend/test_vacuum_routes.py', 'test/vacuum-routes.test.mjs'],
  'marker-cover-action': ['tests_backend/test_validation.py', 'test/device-toggle.test.mjs'],
  'marker-value-presentation': ['test/device-face.test.mjs', 'test/logic.test.mjs'],
  'layout-owner-repair': ['test/space-reference-repair.test.mjs'],
  'content-url': ['test/logic.test.mjs', 'tests_backend/test_ha_import_export.py'],
  'card-option': ['test/config-audit.test.mjs'],
  'unused-vacuum-options': ['tests_backend/test_validation.py', 'test/config-audit.test.mjs'],
};
const extraSelectors = {
  'centimetre-coordinates': [{ path: ['spaces', '*', 'coordinate_version'], test: 'absent' }],
  'wall-model-chain': [{ path: ['model_version'], test: 'absent-or-below', value: 11 }],
  'space-font-scale': [{ path: ['spaces', '*', 'settings', 'card_font_scale'], test: 'present' }],
  'space-lighting': [{ path: ['spaces', '*', 'settings', 'plan_lighting_version'], test: 'absent' }],
  'vacuum-map-calibration': [{ path: ['markers', '*', 'vacuum', 'calibration'], test: 'present' }],
  'marker-cover-action': [{ path: ['markers', '*', 'tap_action'], equals: 'cover' }],
  'marker-value-presentation': [{ path: ['markers', '*', 'value_badge'], test: 'absent-or-null' }],
  'layout-owner-repair': [{ root: 'layout', path: ['*', 's'], test: 'unverified owner/space or grp_<HA-area> key' }],
  'content-url': [{ path: ['spaces', '*', 'plan_url'], test: 'old owned static URL' },
    { path: ['markers', '*', 'pdfs', '*', 'url'], test: 'old owned static URL' }],
};
const record = (id, fields, oldForm, newForm, anchors, since, migration, reason, retire = false) => ({
  id, fields, selectors: [...fields.map((field) => ({ registry: field })), ...(extraSelectors[id] || [])],
  oldForm, newForm, anchors, since, until: sunsetUntil(since),
  provenance: since.kind === 'stable' ? { commit: since.commit, firstStable: since.release }
    : { kind: 'unproven', reason: since.reason },
  migration, proof: contractProofs[id] || ['tests_backend/test_config_migrations.py', 'tests_backend/test_ha_config_migrations.py'],
  decision: { kind: retire ? 'remove' : 'keep', reason },
  allInputsCanonical: retire,
  audit: BRANCH_AUDIT[id],
});

export const COMPATIBILITY_BRANCHES = Object.freeze([
  record('centimetre-coordinates', [], 'per-space cell_cm, implicitly 5 when absent', 'coordinate_version:1 with fixed centimetre cells',
    [source('custom_components/houseplan/core/historical/scale_migration.py', 'normalize_pair'),
      source('custom_components/houseplan/core/coordinate_units.py', 'coordinate_cm'),
      source('src/physical-coordinates.ts', 'centimetresPerCell'),
      source('custom_components/houseplan/core/historical/scale_structure.py', 'scale_structure'),
      source('custom_components/houseplan/store.py', 'async_migrate_scale')],
    unknown('v1 introduced by #1842 (31ec93f3b60cd56296f662f63a9d5f642d061ac8); the canonical ingress and cache boundary from #1846/#1848 is in dev, not in any published stable through v2.1.3.'),
    'After earlier decoders, normalize graph, floor-owned positions and extras as a pair; v1 uses 240 cm per plan unit and deliberately emits cell_cm:1 as a compatibility shadow.',
    'Keep versioned input/recovery and read-only source projection; old backend editor-availability follows #1858. No scale arithmetic in working consumers.'),
  record('opening-features', ['spaces[].openings[].opening_features'],
    'implicit two-leaf window or swing door/gate, parent contact/invert/flips',
    'optional strict v1 independent leaves/shades or motion/manual namespace; window v2 adds fixed, window/door, glazing and widths',
    [source('src/opening-features.ts', 'materializeWindowFeatures'), source('custom_components/houseplan/core/opening_features.py', 'guard_opening_features_write')],
    stable('6057dcd21148e9992229e6151f4baa4681ef0052', 'v1.85.2'),
    'Explicit feature edit only; no read/Save migration. Window v2 is written when a new section field is used. Nested bindings clear only under Copy/plan-only policy.',
    'Keep implicit and v1 readers. The opening version prevents incompatible importers from silently losing the extension without a new archive envelope.'),
  record('external-screen-views', ['settings.external_screens.version=1'],
    'v1 flat presentation per profile', 'v2 default_view plus space_views by stable space ID',
    [source('src/external-screens.ts', 'externalScreensForEdit'), source('custom_components/houseplan/core/validation.py', 'EXTERNAL_SCREENS_SCHEMA')],
    stable('e7331b1fb1c00579d447f8a811d5e548217947dd', 'v1.84.0'),
    'Read projection only; nested OK and outer Save explicitly commit v2. Unknown fields/IDs survive; known retired hidden/controls fields are removed.',
    'Keep v1 decoding and explicit import until the published stable lifetime can be counted. Ordinary v1 writers cannot downgrade v2.'),
  record('external-screen-projection', ['settings.external_screens.version=2', 'settings.external_screens.version=3'],
    'same installation-wide projection and four profile angles',
    'explicit independent Flat/2.5D per view and eight valid isometric angles',
    [source('src/external-screens.ts', 'externalScreensForEdit'), source('custom_components/houseplan/core/validation.py', 'EXTERNAL_SCREENS_V3_SCHEMA')],
    stable('32f6cee03f6979a588a9b8d5df4c1716281ae62e', 'v1.86.1'),
    'Reading v1/v2 is lossless. Confirmed profile edit and outer Save writes v3.',
    'Old backend retains v3 as opaque. No downgrade by ordinary writers.'),
  record('display-ripple', ['markers[].display=ripple'], 'display:ripple', 'display:icon_ripple',
    [source('src/retired-forms.ts', 'currentDisplayToken'), source('src/view-config-compatibility.ts', 'currentDisplayToken'),
      source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('d2bec266ed2c2c01167a15c910c028cc3bfa17fa', 'v1.59.0'), 'v1 display-ripple; strict schema retains old input, server stores current', oldBackend),
  record('vacuum-trail', ['markers[].vacuum.trail'], 'trail:boolean|null', 'trail_mode:never|cleaning|always',
    [source('src/retired-forms.ts', 'currentTrailMode'), source('src/view-config-compatibility.ts', 'currentTrailMode'), source('src/plan-optimizer.ts', 'migrateLosslessly'), source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('75524d9d853710dbde2672c6c0bf87e4b84e03fa', 'v1.54.0'), 'v1 vacuum-trail; explicit current mode wins; false maps to never, other old values to cleaning', oldBackend),
  record('plan-scale', ['spaces[].plan_scale'], 'plan_scale uniform, per-axis overrides optional', 'plan_scale_x/y independent',
    [source('src/view-config-compatibility.ts', 'planScale'), source('src/view-source-coordinates.ts', 'scaleBackdrop'), source('src/plan-optimizer.ts', 'migrateLosslessly'),
      source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('29fb9deb43f59f9c2477ae4b11391dc76b0efb15', 'v1.60.0'), 'v1 plan-scale; canonical axes win independently, absence/null falls back to old scale', oldBackend),
  record('space-glow', ['spaces[].settings.fill_mode=glow'], 'fill_mode:glow', 'fill_mode:none + glow_enabled',
    [source('src/retired-forms.ts', 'isGlowFill'), source('src/view-config-compatibility.ts', 'isGlowFill'), source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('fb382bfa11d4bf7bbd826c01ae7330757e836b90', 'v1.61.0'), 'v1 space-glow; explicit boolean wins', oldBackend),
  record('room-glow', ['spaces[].rooms[].settings.fill_mode=glow'], 'room fill_mode:glow', 'inherited fill + room glow boolean',
    [source('src/retired-forms.ts', 'isGlowFill'), source('src/view-config-compatibility.ts', 'isGlowFill'), source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('fb382bfa11d4bf7bbd826c01ae7330757e836b90', 'v1.61.0'), 'v1 room-glow; explicit boolean wins', oldBackend),
  record('decor-width', ['spaces[].decor[].width'], 'width in render units', 'width_cm physical',
    [source('src/view-config-compatibility.ts', 'RETIRED_RANGES.width'), source('src/view-source-coordinates.ts', 'scaleDecor'), source('src/plan-optimizer.ts', 'migrateLosslessly'),
      source('custom_components/houseplan/core/historical/scale_extras.py', '_legacy_style'),
      source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('29fb9deb43f59f9c2477ae4b11391dc76b0efb15', 'v1.60.0'),
    'Scalar v1 converts every width the schema accepts (0.0024..7200 cm). Canonical width wins.',
    'Keep the server decoder and the read-only View projection; never clamp a converted width to the authoring range.'),
  record('decor-text-size', ['spaces[].decor[text].size', 'spaces[].decor[text].scale'], 'size:s|m|l or scale multiplier', 'size_cm physical',
    [source('src/retired-forms.ts', 'retiredTextScale'), source('src/view-config-compatibility.ts', 'retiredTextScale'), source('src/view-source-coordinates.ts', 'scaleDecor'), source('src/plan-optimizer.ts', 'migrateLosslessly'),
      source('custom_components/houseplan/core/historical/scale_extras.py', '_legacy_style'),
      source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('29fb9deb43f59f9c2477ae4b11391dc76b0efb15', 'v1.60.0'),
    'Scalar v1 converts every size the schema accepts (0.072..96000 cm); the paired coordinate migration also states implicit fonts. Explicit scale wins over size.',
    'Keep the server decoder and the read-only View projection; never clamp a converted font to the authoring range.'),
  record('decor-live-link', ['spaces[].decor[text].entity', 'spaces[].decor[text].attr', 'spaces[].decor[text].unit'],
    'one entity/attr/unit + optional {} placeholder', 'inline {entity[:attribute]} references',
    [source('src/logic.ts', 'liveText'), source('src/houseplan-editor-runtime.ts', '_decorTextDialog'),
      source('src/plan-optimizer.ts', 'migrateLosslessly')],
    unknown('Inline replacement is beta-era; a full semantic replacement for explicit units/noncanonical attribute names does not exist.'),
    'Explicit editor/Optimize converts only representable tokens; transparent decoder retains all old links',
    'An explicit unit and arbitrary bounded attribute cannot be expressed by the inline grammar without changing HA formatting. No lossless total replacement; retain exact side fields.'),
  record('square-canvas', ['spaces[].aspect'], 'aspect-based paired coordinates', 'square config/layout coordinates + plan_aspect',
    [source('custom_components/houseplan/core/historical/geometry_migration.py', 'migrate_config/migrate_layout'),
      source('custom_components/houseplan/core/historical/config_migrations.py', 'migrate_pair')],
    stable('94b298962a34baf8da16b15484304092bcfe191c', 'v1.49.0'),
    'v1 square-canvas before scalar unit conversion; resumes old geom_pending as well as new paired intent',
    'The versioned import/load decoder remains for skipped installations and old backups. aspect is not a working-render fallback; strict ordinary write still drops stale aspect.'),
  record('derived-segments', ['spaces[].segments'], 'standalone per-space segments', 'walls derived from room contours',
    [source('src/coordinate-canonicalization.ts', 'canonicalizeConfigWrite'), source('src/plan-optimizer.ts', 'migrateLosslessly'),
      source('custom_components/houseplan/core/validation.py', 'SPACE_SCHEMA'),
      source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('65268a798524531d7d7ff10d1454fe5f1b27bd4f', 'v1.21.1'),
    'v1 derived-segments drops dead records; strict schema independently drops stale writer input',
    'No renderer consumes this dead collection. The strict stale-input decoder is retained; it cannot delete partitions or current wall catalogue records.'),
  record('zero-wall-boundaries', ['spaces[].open_spans', 'spaces[].rooms[].open_to'], 'open_spans/open_to virtual contours below model9', 'proven cm:0 wall atoms',
    [source('src/zero-walls.ts', 'legacyZeroContourLines'), source('src/open-spans.ts', 'expandLegacyOpenSpans'),
      source('src/wall-segment-model.ts', 'commitWallSegmentModelInPlace'), source('custom_components/houseplan/core/wall_segment_model.py', 'commit_wall_segment_model')],
    stable('a66fb7ef53906bed33c6f92369b14e8e398be3bd', 'v1.68.0'),
    'Existing explicit structural write/Optimize and canonical import model chain; not silently forced on every read',
    'The model9 contract intentionally changes degraded opening/light behavior and may need host proof. A lossless transparent migration for every tolerated old geometry is not proven; old backend and read-only degraded plans remain supported.'),
  record('wall-model-chain', [], 'catalogue-less rooms, old drafts, midpoint-only thickness/host evidence', 'model11 exact graph with derived catalogue and proven hosts',
    [source('src/wall-segment-model.ts', 'commitWallSegmentModelInPlace'), source('src/wall-thickness.ts', 'exactCoveringWall'),
      source('src/wall-side-dimension-geometry.ts', 'dimensionCarriers/WallDimensionGeometry'),
      source('custom_components/houseplan/core/wall_segment_model.py', 'commit_wall_segment_model'), source('custom_components/houseplan/core/validation.py', 'validate_wall_model_transition')],
    unknown('Multiple independent structural migrations; model number is not a scalar-field sunset date.'),
    'Existing versioned structural migration on import/explicit structural write; ownership proof may refuse',
    'Ambiguous wall ownership and malformed-but-readable old drafts cannot be guessed on load. Keep exact current proof/read paths; canonical walls[] is also a current projection ABI.'),
  record('discovery-materialization', ['settings.show_all'], 'unseeded runtime discovery filter', 'filter_seeded + explicit hidden marker intents',
    [source('src/devices.ts', 'seedHiddenBindings/buildDevices'), source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1')],
    stable('694e1e9a3b3c1564d0f10eae036fc59dd7d02240', 'v1.51.0'),
    'Existing editing-client seeding with authoritative roster; v1 removes show_all only when filter_seeded:true',
    'A pure decoder has no registry/provider roster and must not invent or reveal hidden devices. Unseeded forms stay until that authoritative seed; current discovery filters stay active.'),
  record('room-appearance', ['settings.fill_colors.wall_fill'], 'global wall fill / coupled room caption colour', 'local wall_fill/name_color',
    [source('src/room-appearance.ts', 'spaceAppearanceOf'), source('custom_components/houseplan/core/room_appearance.py', 'normalize_room_appearance')],
    stable('a94ad5a92105075eae18f4ae48648abe8c629f98', 'v1.83.0'),
    'Existing copy-only source projection and ordinary write/transfer materialization; defaults remain optional',
    'Additive local appearance still needs older backend reads. Materializing absent optional defaults on every current load would violate no-op; local explicit fields remain authoritative.'),
  record('space-lighting', [], 'installation-wide lighting and background inherited by floors', 'plan_lighting_version:1 with independent space settings',
    [source('src/space-lighting-settings.ts', 'lightingSpaceOf'),
      source('custom_components/houseplan/core/lighting_settings.py', 'materialize_space_lighting')],
    unknown('Per-space lighting is not yet in a stable release.'),
    'Verified Store migration and portable import; View projects older sources', 'Keep the fallback for older hosts and archives; the new reader must never re-inherit cleared overrides.'),
  record('space-font-scale', ['spaces[].settings.card_font_scale'], 'card_font_scale common multiplier', 'independent card_name_scale/card_label_scale',
    [source('src/logic.ts', 'spaceDisplayOf'), source('custom_components/houseplan/core/validation.py', 'SPACE_DISPLAY_SCHEMA'), source('src/editors/space-dialog-draft.ts', 'spaceDialogSettings')],
    stable('acd2e6685f8e511d8ccbe3a1064d03a983d39a84', 'v1.82.0'),
    'Space settings Save materializes independent fields and preserves an existing rollback mirror; it does not create that old key from scratch',
    'Absent current keys intentionally inherit old value until explicit form Save. Keep read inheritance and rollback mirror; not an orphaned decoder.'),
  record('vacuum-map-calibration', ['markers[].vacuum.calibration'], 'map_id→matrix without source/space', 'explicit versioned map_routes',
    [source('src/vacuum-routes.ts', 'effectiveRoutes'), source('src/vacuum-route-edit.ts', 'convertLegacyRoutes'),
      source('custom_components/houseplan/core/historical/scale_extras.py', 'scale_marker_extras'),
      source('custom_components/houseplan/core/vacuum_routes.py', 'effective_routes')],
    unknown('A total replacement needs exact robot source/space evidence unavailable in a context-free old backup.'),
    'Existing explicit routing edit converts whole dictionary atomically after source proof',
    'Inventing a source or floor changes route authority. Keep old dictionary and live run adoption; provider telemetry fallbacks are a separate non-config exclusion.'),
  record('marker-cover-action', ['markers[].tap_action=cover'], 'tap_action:cover', 'UI projection toggle',
    [source('src/device-toggle.ts', 'resolveToggle/legacy-cover'), source('src/logic.ts', 'TAP_ACTIONS')],
    unknown('No semantically identical replacement for explicit historical cover-target authority.'),
    'None: preserve explicit target identity; UI projects select without rewriting untouched marker',
    'Rewriting cover to generic toggle can change chosen entity/service. It is still accepted guarded action data, not an expired enum alias.'),
  record('marker-value-presentation', ['markers[].use_climate_temp'], 'implicit temperature/humidity source + secondary metric', 'explicit value_badge single source',
    [source('src/device-value-badge.ts', 'legacySource'), source('src/device-face.ts', 'legacySupplementalMetrics')],
    unknown('The new single badge cannot represent two old metrics without loss.'),
    'Only a deliberate badge edit chooses a current explicit source',
    'A second old metric and implicit primary resolution are observable. Preserve until explicit user choice; lossless total replacement does not exist.'),
  record('layout-owner-repair', [], 'grp_<HA-area> and old/missing space references', 'exact owner-derived stable space reference',
    [source('src/space-reference-repair.ts', 'repairSpaceReferences'), source('src/initial-load.ts', 'resolveInitialSpace')],
    unknown('Unverified owner/registry-unavailable references intentionally have no guessed replacement.'),
    'Existing explicit owner proof/Optimize, preserving unknown entries on refusal',
    'A missing HA roster or ambiguous owner prevents a total migration. Current f1 hint alone is not ownership; keep refusal/proof paths.'),
  record('content-url', [], '/houseplan_files/plans|files old URL', '/api/houseplan/content authenticated URL',
    [source('src/logic.ts', 'contentUrl'), source('custom_components/houseplan/websocket_api.py', 'ws_content_sign')],
    unknown('External URLs and historical local URLs share fields; exact scoped rewrite provenance is not established.'),
    'Existing owned local-path read projection; external URLs preserved',
    'Older backend static content remains supported. Blanket stored URL rewrite could change external ownership/signing; keep scoped current read adapter.'),
  record('full-card-rotation-fallback', ['card.rotation'],
    'optional rotation selected as a legacy quarter-turn fallback beneath local settings',
    'optional plan_rotation explicitly authors an independent angle for a full dashboard card',
    [source('src/card-editor-validation.ts', 'fullCardPresentationConfig'), source('src/editor.ts', 'legacyRotation')],
    stable('506245111566c6fb36bb8076042a626684051a28', 'v1.86.1'),
    'No automatic conversion. Existing rotation YAML remains the fallback identity.',
    'Earlier GUI could store zero without a deliberate orientation choice. Keep existing local priority until a new explicit angle is set.'),
  record('card-option', ['card.tap_action'], 'Lovelace tap_action', 'per-marker action',
    [source('src/types.ts', 'CardConfig')],
    unknown('External Lovelace option; House Plan server cannot rewrite another integration’s persisted card config.'),
    'Ignored current card option; optional manual cleanup has no visual effect',
    'Outside server Store/import authority. Keep permissive external option; not a runtime action branch.'),
  record('weather-option', ['settings.weather_entity'], 'unused weather entity setting', 'sun geometry/elevation without weather entity',
    [source('custom_components/houseplan/core/historical/config_migrations.py', '_scalars_v1'),
      source('src/houseplan-editor-runtime.ts', '_saveSettingsDialog'), source('custom_components/houseplan/core/validation.py', 'CONFIG_SCHEMA')],
    stable('2a8302f4d6af58a6f2182bc569e4003b658a1d4d', 'v1.60.2'),
    'v1 weather-option removes only the independently valid bounded obsolete key at load/write/import',
    'No runtime consumer exists since v1.60.2. V1 canonicalizes current inputs; older-backend values remain inert in this frontend. The duplicate settings write conversion is retired; strict stale-input schema remains.', true),
  record('unused-vacuum-options', ['markers[].vacuum.room_highlight', 'markers[].vacuum.segment_map'],
    'opaque hidden vacuum options', 'no replacement decision', [source('custom_components/houseplan/core/validation.py', 'MARKER_SCHEMA')],
    unknown('No supported replacement or product retirement decision has been proven.'),
    'None: retain losslessly', 'No replacement authority; unchanged options must survive backup/import/write.'),
]);

// First published presence is evidence of availability, not necessarily
// retirement of a preceding form (v2 windows are an additive extension).
export const AUDIT_ADDITIVE_RELEASES = Object.freeze({
  'opening-features': [{ feature:'Window sections v2 (#1669)',
    since:stable('28def1c7be8e330d82469982a26fcca53488801c','v2.1.0') }],
});

export const COMPATIBILITY_AUDIT = Object.freeze([
  ...COMPATIBILITY_BRANCHES.map(branch => ({
    id:branch.id, oldForm:branch.oldForm, newForm:branch.newForm, since:branch.since,
    until:branch.until, anchors:branch.anchors, evidence:branch.proof, ...branch.audit,
    sourceKind:'registered', result:COMPATIBILITY_RESULTS[branch.id], additive:AUDIT_ADDITIVE_RELEASES[branch.id] || [],
  })),
  ...ADDITIONAL_COMPATIBILITY.map(row => {
    const since=unknown(row.sinceReason);
    return {...row,since,until:sunsetUntil(since),sourceKind:'boundary',result:COMPATIBILITY_RESULTS[row.id],additive:row.introduced?[row.introduced]:[]};
  }),
]);

export const COMPATIBILITY_EXCLUSIONS = Object.freeze({
  'current-feature': 'Current supported behavior/default, live safety/geometry proof or a canonical projection ABI; no superseded persisted representation.',
  'provider-api': 'HA/device/provider/API capability or telemetry compatibility, not House Plan config-form decoding.',
  'session-state': 'Browser localStorage, gesture/tool/UI state, session token or dialog state, outside server config/layout.',
  'transport': 'Existing JSON/ZIP/HTTP/error response/old-client protocol compatibility; no persisted config selector.',
  'word-only': 'Documentation/reference/import or descriptive compatible geometry/naming, with no old persisted branch at this hit.',
});

export function fieldLifecycle(entry) {
  const branch = COMPATIBILITY_BRANCHES.find((item) => item.fields.includes(entry.id));
  if (entry.status !== 'current') {
    if (branch) return { branch: branch.id, since: branch.since, until: branch.until, provenance: branch.provenance };
    throw new Error(`Unclassified compatibility field: ${entry.id}`);
  }
  const reason = 'Current supported representation/default; no superseding form or sunset applies.';
  return { since: { kind: 'not-applicable', reason }, until: { kind: 'not-applicable', reason },
    provenance: { kind: 'current', source: entry.enforcedBy || entry.runtime } };
}
