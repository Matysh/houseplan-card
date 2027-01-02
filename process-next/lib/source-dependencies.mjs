import { readFile, stat } from 'node:fs/promises';
import { resolve, relative, dirname, extname } from 'node:path';
const safeRelative = value => typeof value === 'string' && value && !value.startsWith('-') && !value.includes('\\') && !value.split('/').includes('..') && !value.startsWith('/') && !value.includes(':');
// These modules describe future worker commands; literals there are not calls.
// Ordinary tests may spawn a script instead of importing it. Keep their literal
// repository paths conservative for both selection and result fingerprints.
// Runtime witnesses name their owner; dynamic scanners name the text trees they read.
const DECLARED_SOURCE_SCOPES = new Map([
  ['demo/smoke_plan_3d_lower_walls.mjs', ['src/plan-3d-cutaway.ts', 'src/plan-3d-host.ts',
    'src/plan-3d-free-camera.ts', 'src/plan-3d-world.ts']],
  ['demo/smoke_plan_3d_cut_finish.mjs', ['src/plan-3d-world.ts', 'src/plan-3d-cutaway.ts',
    'src/plan-3d-wall-shell.ts', 'src/finishes/wall-faces.ts', 'src/finishes/surface-renderer.ts']],
  ['demo/smoke_plan_3d_marker_batches.mjs', ['src/plan-3d-marker-batches.ts', 'src/plan-3d-markers.ts',
    'src/plan-3d-world.ts', 'src/plan-3d-viewport.ts', 'src/plan-3d-host.ts',
    'src/plan-3d-furniture-batches.ts', 'src/plan-3d-transparency.ts']],
  ['demo/smoke_stock_physical_shadows.mjs', ['src/stock-shadow-geometry.ts', 'src/lab-models.ts', 'src/model-assets.ts', 'src/plan-3d-world.ts']],
  ...['demo/smoke_model_floor_paint_depth.mjs', 'demo/smoke_model_floor_contact.mjs'].map(file =>
    [file, ['src/plan-3d-world.ts', 'src/plan-3d-viewport.ts', 'src/lab-models.ts', 'demo/helpers/model-glb-fixture.mjs']]),
  ...['demo/smoke_plan_3d_catalog_texture_batches.mjs', 'demo/smoke_model_preview_reuse.mjs'].map(file =>
    [file, ['src/lab-models.ts', 'src/model-assets.ts', 'src/model-preview-renderer.ts',
      'src/model-stock-geometry.ts', 'demo/helpers/model-glb-fixture.mjs']]),
  // #1600: package staging enumerates the canonical core tree; the historical
  // conformance dynamically opens frozen producer ZIPs. These are real reads
  // for both selection and cached-result invalidation, not product UI builds.
  ['tests_backend/test_core_distribution.py', ['custom_components/houseplan/core/**/*.py',
    'tools/build_core_package.py', 'demo/fixtures/core-compatibility/**/*', 'docs/CORE-HOST.md']],
  ['tests_backend/test_core_archive_compatibility.py', ['demo/fixtures/core-compatibility/**/*']],
  // #1737: the backend hygiene contract globs every test module (HA
  // declarations, pure imports). Declaring its product-source scans as well
  // would attach it to every backend product task as an addressed contract.
  ['tests_backend/test_backend_quality.py', ['tests_backend/*.py']],
  ['tools/build_core_package.py', ['custom_components/houseplan/core/**/*.py',
    'demo/fixtures/core-compatibility/**/*', 'docs/CORE-HOST.md', 'LICENSE', 'package.json']],
  ['demo/smoke_device_contact_badges_1517.mjs', ['src/device-contact-card.ts', 'src/device-contact-layout.ts', 'src/device-contact-screen.ts', 'src/device-contact-render.ts', 'src/houseplan-card.ts', 'src/render-snapshot-capture.ts', 'src/device-face.ts', 'src/styles/devices.styles.ts']],
  ['demo/smoke_device_contact_half_turn_2041.mjs', ['src/device-contact-card.ts', 'src/device-contact-layout.ts', 'src/device-contact-screen.ts', 'src/device-contact-render.ts', 'src/device-contact-basis.ts', 'src/device-contact-write.ts', 'src/houseplan-card.ts', 'src/space-card.ts']],
  ['demo/smoke_device_contact_profile_1517.mjs', ['src/device-contact-card.ts', 'src/device-contact-layout.ts', 'src/device-contact-render.ts', 'src/houseplan-card.ts', 'src/external-screens.ts']],
  ['demo/smoke_device_contact_resize_1517.mjs', ['src/device-contact-card.ts', 'src/device-contact-layout.ts', 'src/device-contact-render.ts', 'src/houseplan-card.ts', 'src/iso-scene-geometry.ts']],
  ['demo/smoke_plan_rotation.mjs', ['src/view-frame.ts', 'src/iso-projection.ts', 'src/plan-rotation-motion.ts']],
  ['demo/smoke_floor_persistent_cache.mjs', ['src/floor-cache-preview.ts', 'src/projection-view-camera.ts']],
  ['demo/smoke_iso_device_presentation.mjs', ['src/iso-device-face.ts', 'src/device-contact-render.ts',
    'src/iso-marker-outline.ts', 'src/iso-marker-glass.ts', 'src/plan-3d-viewport.ts',
    'src/styles/iso-lab-markers.styles.ts', 'src/iso-projection.ts']],
  ['demo/smoke_iso_device_signal.mjs', ['src/device-face.ts', 'src/styles/devices.styles.ts', 'src/styles/iso-lab-markers.styles.ts', 'src/plan-3d-viewport.ts']],
  ['demo/smoke_mode_transition.mjs', ['src/mode-transition-presentation.ts', 'src/mode-transition.ts']],
  ['demo/smoke_mode_endpoints.mjs', ['src/mode-transition-presentation.ts', 'src/mode-presentation.ts']],
  ['demo/smoke_plan_3d_marker_height.mjs', ['src/marker-height.ts', 'src/card-plan-3d.ts', 'src/iso-projection.ts', 'src/plan-3d-world.ts', 'src/led-strip-runtime.ts']],
  ['demo/smoke_plan_3d_wall_contact_height.mjs', ['src/plan-3d-wall-contact.ts', 'src/card-plan-3d.ts', 'src/device-contact-render.ts']],
  ['demo/smoke_webgl_door_lintel.mjs', ['src/plan-3d-light-field.ts', 'src/finishes/surface-renderer.ts',
    'src/led-strip-field.ts', 'src/led-strip-runtime.ts']],
  ['demo/smoke_plan_3d_low_wall_light.mjs', ['src/glow-scene.ts', 'src/houseplan-card.ts',
    'src/plan-3d-light-field.ts', 'src/plan-3d-world.ts', 'src/plan-3d-light-motion.ts', 'src/led-strip-field.ts']],
  ['demo/smoke_plan_3d_shared_low_wall_light.mjs', ['src/glow-scene.ts', 'src/houseplan-card.ts',
    'src/plan-3d-light-field.ts', 'src/plan-3d-world.ts', 'src/space-geometry.ts']],
  ['demo/smoke_vacuum_3d_floor.mjs', ['src/houseplan-card.ts', 'src/card-plan-3d.ts', 'src/plan-3d-host.ts',
    'src/plan-3d-markers.ts', 'src/marker-height.ts', 'src/vacuum-view.ts', 'src/styles/devices.styles.ts']],
  ['demo/smoke_plan_3d_card.mjs', ['src/card-plan-3d.ts', 'src/plan-3d-host.ts']],
  ['demo/smoke_plan_3d_addressed_updates.mjs', ['demo/perf_3d_counters.mjs', 'demo/fixtures/perf-3d-furniture.mjs',
    'src/card-plan-3d.ts', 'src/plan-3d-dom-changes.ts', 'src/plan-3d-captions.ts', 'src/plan-3d-contact-shadow.ts']],
  ['test/plan-3d-contact-shadow.test.mjs', ['src/plan-3d-contact-shadow.ts']],
  ['demo/smoke_plan_3d_decor_detail.mjs', ['src/plan-3d-floor-detail.ts', 'src/plan-3d-host.ts',
    'src/plan-3d-world.ts', 'src/houseplan-card.ts', 'src/decor-assets.ts']],
  ['demo/smoke_plan_3d_furniture_ink.mjs', ['src/furniture-volume-runtime.ts', 'src/plan-3d-world.ts',
    'src/houseplan-card.ts', 'demo/helpers/iso-paint-scene.mjs']],
  ['demo/smoke_plan_3d_furniture_batches.mjs', ['src/plan-3d-furniture-batches.ts', 'demo/fixtures/perf-3d-furniture.mjs']],
  ['test/plan-3d-transparency.test.mjs', ['src/plan-3d-furniture-batches.ts', 'src/plan-3d-transparency.ts']],
  ['demo/smoke_plan_3d_resume.mjs', ['src/card-plan-3d.ts', 'src/plan-3d-host.ts', 'src/plan-3d-viewport.ts',
    'src/plan-3d-recovery-budget.ts', 'src/plan-3d-discard.ts', 'src/visual-continuity.ts', 'src/styles/plan.styles.ts']],
  ['demo/smoke_plan_3d_startup_failures.mjs', ['src/card-plan-3d.ts', 'src/plan-3d-host.ts',
    'src/plan-3d-viewport.ts', 'src/plan-3d-failure.ts', 'src/plan-3d-startup-guard.ts', 'src/plan-3d-recovery-budget.ts']],
  ['demo/smoke_plan_3d_model_first_open.mjs', ['src/plan-3d-world.ts', 'src/plan-3d-viewport.ts',
    'src/plan-3d-first-frame-shaders.ts', 'src/startup-status.ts', 'src/card-plan-3d.ts', 'src/model-assets.ts']],
  ['demo/smoke_plan_3d_output_facts.mjs', ['src/plan-3d-gpu.ts', 'src/plan-3d-viewport.ts', 'src/plan-3d-host.ts',
    'src/card-plan-3d.ts', 'src/editors/general-settings-dialog.ts']],
  ['demo/smoke_plan_3d_floor_animated.mjs', ['src/plan-3d-host.ts', 'src/plan-3d-viewport.ts',
    'src/plan-3d-first-frame-shaders.ts', 'src/lab-models.ts']],
  ['demo/smoke_plan_3d_floor_first_open.mjs', ['src/plan-3d-host.ts', 'src/plan-3d-viewport.ts',
    'src/plan-3d-first-frame-shaders.ts']],
  ['demo/smoke_plan_3d_cold_shadows.mjs', ['src/plan-3d-shader-probe.ts', 'src/plan-3d-shadow-reveal.ts',
    'src/plan-3d-viewport.ts', 'src/plan-3d-light-field.ts', 'src/card-plan-3d.ts', 'src/finishes/room-probes.ts',
    'src/plan-3d-world.ts', 'src/plan-3d-first-frame-shaders.ts']],
  ['demo/smoke_plan_3d_motion_layers.mjs', ['src/plan-3d-motion-layers.ts', 'src/plan-3d-motion-resolution.ts',
    'src/plan-3d-viewport.ts', 'src/plan-3d-host.ts', 'src/plan-3d-inertia.ts', 'src/plan-3d-free-camera.ts',
    'src/plan-3d-markers.ts', 'src/plan-3d-captions.ts']],
  ['demo/smoke_plan_3d_reflection_contents.mjs', ['src/plan-3d-world.ts', 'src/plan-3d-light-field.ts', 'src/finishes/room-probes.ts']],
  ['demo/smoke_isometric_contract.mjs', ['src/card-plan-3d.ts', 'src/plan-3d-host.ts']],
  ['demo/smoke_startup_floor.mjs', ['src/card-plan-3d.ts', 'src/startup-floor.ts']],
  ['demo/smoke_iso_flat_parity.mjs', ['src/card-plan-3d.ts', 'src/mode-transition-presentation.ts', 'src/iso-projection.ts', 'src/projection-view-camera.ts', 'src/screen-camera.ts']],
  ['demo/smoke_iso_raster_parity.mjs', ['src/iso-projection.ts', 'src/iso-scene-geometry.ts', 'src/projection-view-camera.ts']],
  ['tests_backend/test_plan_graph_support.py', ['custom_components/houseplan/support_wire_schema.py', 'scripts/support-relay/hp_relay/support_wire_schema.py']],
  ['demo/smoke_native_card_presentation.mjs', ['src/houseplan-card.ts', 'src/card-rotation-preference.ts', 'src/external-screens.ts', 'src/panel-route-kiosk.ts']],
  ['demo/smoke_card_screen_profile.mjs', ['src/external-screens.ts', 'src/editors/external-screens.ts', 'src/route-kiosk.ts', 'src/screen-camera.ts', 'src/editor.ts', 'src/card-editor-validation.ts']],
  ['demo/smoke_device_save_placement.mjs', ['src/marker-placement.ts', 'src/coordinate-canonicalization.ts', 'src/houseplan-editor-runtime.ts', 'src/editors/marker-dialog.ts', 'src/editors/marker-form-state.ts', 'src/marker-height.ts']],
  // #1423: this HA comparison imports the synthetic dispatcher as a Python
  // namespace outside custom_components; its transitive core is still real.
  ['tests_backend/test_ha_standalone_core_transport.py', ['demo/standalone/core_process.py']],
  // The converter tsc entry and backend literals are real build inputs, not card dist.
  ['scripts/sh3d-convert/build-runtime.mjs', ['scripts/sh3d-convert/geometry-entry.ts', 'scripts/sh3d-convert/tsconfig.json', 'custom_components/houseplan/core/validation.py', 'custom_components/houseplan/core/led_strips.py']],
  ['demo/smoke_header_observer_retirement.mjs', ['src/houseplan-card.ts']],
  ['demo/smoke_legacy_coordinates_readonly.mjs', ['src/ha-plan-host.ts', 'src/coordinate-write-lock.ts', 'src/config-adoption.ts', 'src/houseplan-card.ts', 'src/physical-coordinates.ts',
    'src/view-source-coordinates.ts', 'src/view-config-compatibility.ts', 'src/retired-forms.ts']],
  ['test/retired-forms.test.mjs', ['custom_components/houseplan/core/historical/config_migrations.py']],
  ['test/view-config-compatibility.test.mjs', ['test/fixtures/config-lifecycle/ingress-v1.json']],
  ['tests_backend/test_config_migrations.py', ['test/fixtures/config-lifecycle/ingress-v1.json']],
  // #1864: frozen files written by the code of old tags, read by path at run time.
  ['tests_backend/historical_home.py', ['test/fixtures/historical-producers/**/*']],
  ['tests_backend/test_historical_boundary.py', ['custom_components/houseplan/**/*.py', 'test/fixtures/historical-producers/**/*']],
  ['tests_backend/test_ha_historical_upgrade.py', ['test/fixtures/historical-producers/**/*',
    'demo/fixtures/core-compatibility/**/*', 'scripts/sh3d-convert/golden/*.json']],
  // #1979: anonymous snapshots of real homes, read by path at run time.
  ['tests_backend/plan_corpus.py', ['test/fixtures/plan-corpus/**/*']],
  ['tests_backend/test_ha_plan_corpus.py', ['test/fixtures/plan-corpus/**/*', 'tests_backend/test_ha_historical_upgrade.py']],
  ['tests_backend/test_plan_corpus_snapshot.py', ['test/fixtures/plan-corpus/**/*', 'scripts/plan_corpus_snapshot.py']],
  ['test/plan-corpus-view.test.mjs', ['test/fixtures/plan-corpus/**/*']],
  ['demo/smoke_modes.mjs', ['src/houseplan-card.ts', 'src/header-menu.ts', 'src/styles/panel-header.styles.ts']],
  ['demo/smoke_toolbar_stable_width.mjs', ['src/houseplan-card.ts', 'src/panel-header-flow.ts', 'src/header-actions-menu.ts', 'src/styles/panel-header.styles.ts']],
  ['demo/smoke_ui_polish_963.mjs', ['src/houseplan-card.ts', 'src/panel-header-flow.ts', 'src/header-actions-menu.ts', 'src/styles/panel-header.styles.ts']],
  ['demo/smoke_compact_header_polish.mjs', ['src/houseplan-card.ts', 'src/houseplan-panel.ts', 'src/panel-sidebar-state.ts', 'src/panel-header-menu.ts', 'src/panel-header-flow.ts', 'src/header-actions-menu.ts', 'src/editor-context-menu.ts', 'src/editor-context-menu.styles.ts', 'src/styles/panel-header.styles.ts', 'src/styles/plan.styles.ts', 'src/ui-motion.ts']],
  ['demo/smoke_header_actions_menu.mjs', ['src/houseplan-card.ts', 'src/header-actions-menu.ts', 'src/panel-header-flow.ts', 'src/styles/panel-header.styles.ts', 'src/header-space-select.ts', 'src/editor-context-menu.ts']],
  ['demo/smoke_header_mode_position_regression.mjs', ['src/editors/properties/styles.ts', 'src/styles/panel-header.styles.ts', 'src/styles/navigation.styles.ts']],
  ['demo/smoke_roof_windows.mjs', ['src/roof-windows.ts', 'src/roof-window-geometry.ts', 'src/roof-window-world.ts', 'src/card-runtime.ts']],
  ['demo/smoke_scene_heights.mjs', ['src/editors/scene-height-input.ts', 'src/editors/space-dialog-draft.ts',
    'src/editors/space-form-state.ts', 'src/editors/space-form.ts', 'src/furniture-height.ts',
    'src/furniture-stacking.ts', 'src/tv-size.ts', 'src/decor-image-editor.ts', 'src/opening-dialog-model.ts']],
  ['demo/smoke_opening_entity_search.mjs', ['src/houseplan-editor-runtime.ts', 'src/settings-select-control.ts',
    'test/helpers/graph-fixture.mjs', 'src/wall-segment-model.ts']],
  ['demo/smoke_model_asset_editor.mjs', ['src/lab-model-editor.ts', 'src/lab-models.ts', 'src/model-assets.ts',
    'src/plan-3d-world.ts', 'src/space-card.ts', 'demo/helpers/model-glb-fixture.mjs']],
  ['demo/smoke_model_asset_failures.mjs', ['src/model-assets.ts', 'src/lab-models.ts', 'src/styles/chrome.styles.ts',
    'demo/helpers/model-glb-fixture.mjs']],
  ['demo/smoke_plan_3d_model_resume.mjs', ['src/model-assets.ts', 'src/visual-continuity.ts',
    'src/card-plan-3d.ts', 'demo/helpers/plan-3d-resume-fixture.mjs', 'demo/helpers/model-glb-fixture.mjs']],
  ['demo/smoke_editor_chrome_alignment.mjs', ['src/styles/navigation.styles.ts', 'src/styles/chrome.styles.ts', 'src/hp-color-opacity.ts']],
  ['demo/smoke_settings_scroll.mjs', ['src/hp-dialog.ts', 'src/styles/settings-dialogs.styles.ts']],
  ['demo/smoke_device_settings_scroll.mjs', ['src/hp-dialog.ts', 'src/styles/settings-dialogs.styles.ts']],
  ['demo/smoke_iso_wall_transparency.mjs', ['src/plan-3d-viewport.ts', 'src/plan-3d-world.ts', 'src/iso-materials.ts', 'src/editors/space-form.ts', 'src/editors/space-dialog-draft.ts']],
  ['demo/smoke_first_space_converter.mjs', ['src/first-plan.ts', 'src/plan-converter.ts']],
  ['demo/smoke_empty_backup_import.mjs', ['src/first-plan.ts', 'src/first-plan-example.ts', 'src/first-plan-example.json']],
  ['demo/smoke_first_space_floor_import.mjs', ['src/first-plan.ts', 'src/floor-import-dialog.ts', 'src/houseplan-onboarding-runtime.ts', 'src/houseplan-editor-runtime.ts', 'src/editors/space-form.ts']],
  ['demo/smoke_new_space_name.mjs', ['src/editors/space-form.ts', 'src/editors/space-form-state.ts', 'src/editors/space-dialog-draft.ts', 'src/houseplan-onboarding-runtime.ts', 'src/houseplan-editor-runtime.ts', 'src/hp-dialog.ts']],
  ['demo/smoke_projection_interrupted.mjs', ['src/mode-transition-presentation.ts', 'src/card-runtime.ts', 'src/houseplan-card.ts']],
  ['demo/smoke_readonly_cold_start.mjs', ['src/houseplan-card.ts', 'src/houseplan-event-sync.ts', 'src/ha-plan-host.ts', 'src/config-store.ts']],
  ['demo/smoke_editor_projection_fit.mjs', ['src/mode-transition-presentation.ts', 'src/houseplan-editor-runtime.ts', 'src/houseplan-card.ts']],
  ['demo/smoke_editor_panels_2021.mjs', ['src/editor-secondary.ts', 'src/editor-secondary.styles.ts', 'src/editor-zoom.ts',
    'src/editor-zoom.styles.ts', 'src/houseplan-editor-runtime.ts', 'src/live-viewport.ts', 'src/toast-presentation.ts']],
  ['demo/smoke_wall_bottom_bar.mjs', ['src/editor-quick-actions.ts', 'src/editor-secondary.ts', 'src/editor-secondary.styles.ts', 'src/houseplan-editor-runtime.ts', 'src/toast-presentation.ts']],
  ['demo/smoke_properties_empty_sketch.mjs', ['src/editors/properties/empty-sketch.ts', 'src/editors/properties/surface.ts', 'src/editors/properties/styles.ts', 'src/editors/properties/editor.ts']],
  ['demo/smoke_new_space_view.mjs', ['src/space-arrival.ts', 'src/houseplan-onboarding-runtime.ts', 'src/houseplan-editor-runtime.ts']],
  ['demo/smoke_iso_warm_wall_base.mjs', ['src/houseplan-card.ts', 'src/plan-3d-world.ts', 'src/styles/base.styles.ts']],
  ['demo/smoke_opening_swing_arc.mjs', ['src/render/opening-symbol.ts', 'src/styles/plan.styles.ts']],
  ['demo/smoke_iso_sun.mjs', ['src/iso-sun.ts', 'src/plan-3d-light-motion.ts', 'src/sun.ts', 'src/styles/plan.styles.ts']],
  ['demo/smoke_device_icon_picker.mjs', ['src/editors/hp-icon-picker.ts', 'src/icon-catalog.ts', 'demo/helpers/mdi-assets.mjs', 'src/mdi-icon-catalog.ts', 'src/mdi-icon-data.json', 'src/editors/marker-dialog.ts', 'src/houseplan-editor-runtime.ts', 'src/styles/form-kit.styles.ts', 'src/styles/floating-surface.styles.ts', 'src/styles/settings-action.styles.ts', 'src/hp-settings-select.ts']],
  ['scripts/config-compatibility-inventory.mjs', ['src/**/*.ts', 'custom_components/houseplan/**/*.py']],
  ['scripts/retired-form-guard.mjs', ['src/**/*.ts', 'custom_components/houseplan/**/*.py', 'scripts/retired-form-boundaries.json']],
  ['scripts/coordinate-unit-guard.mjs', ['src/**/*.ts', 'custom_components/houseplan/**/*.py',
    'scripts/sh3d-convert/*.mjs', 'scripts/sh3d-convert/*.ts', 'scripts/sh3d-convert/page/*.mjs',
    'scripts/coordinate-unit-guard.py', 'scripts/coordinate-unit-exceptions.json']],
  ['test/isometric-contract.test.mjs', ['demo/smoke_*.mjs']],
  ['test/smoke-exception-guard.test.mjs', ['demo/smoke_*.mjs']],
  ['test/smoke-harness-contract.test.mjs', ['demo/smoke_*.mjs']],
]);
const COMMAND_DECLARATIONS = new Set(['process-next/lib/catalog.mjs', 'process-next/lib/task-selection.mjs', 'process-next/lib/s6-budget.mjs', 'process-next/lib/source-dependencies.mjs', 'process-next/catalog/selections.mjs', 'process-next/lib/background.mjs', 'process-next/lib/e2e.mjs', 'process-next/lib/converters.mjs', 'scripts/mutation-registry.mjs']);
export const declaredSourceInputs = path => DECLARED_SOURCE_SCOPES.get(path) ?? [];
export function dependencyReader(root) {
    const cache = new Map();
    function direct(file) {
        if (!cache.has(file))
            cache.set(file, (async () => {
                try {
                    if (!(await stat(resolve(root, file))).isFile())
                        return null;
                    if (!/\.(?:mjs|cjs|js|ts|py)$/.test(file))
                        return [];
                    const text = await readFile(resolve(root, file), 'utf8');
                    const edges = [...(DECLARED_SOURCE_SCOPES.get(file) || [])];
                    // A literal inside fixture source text is data being constructed, not
                    // a second import/read of the host repository. Ignore comments as well.
                    const literalStarts = new Set([...text.matchAll(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g)]
                        .filter(m => !m[0].startsWith('/')).map(m => m.index));
                    // Keep ordinary repository literals conservative, including spawn targets.
                    // The explicit worker declaration modules above describe future calls:
                    // a worker's command array is
                    // a declaration, not an import of every executable it may later launch.
                    for (const match of text.matchAll(/['"]((?:src|demo|scripts|docs|custom_components|dist|test\/fixtures)\/[^'"\n]+\.(?:mjs|ts|json|html))['"]/g)) {
                        if (!literalStarts.has(match.index))
                            continue;
                        const prefix = text.slice(Math.max(0, match.index - 180), match.index);
                        if (!COMMAND_DECLARATIONS.has(file) || /^(?:src\/|test\/fixtures\/|demo\/fixtures\/)/.test(match[1])
                            || /(?:\breadFile(?:Sync)?\s*\(|\bnew\s+URL\s*\()[^;]*$/.test(prefix))
                            edges.push(match[1]);
                    }
                    // Dynamic directory readers cannot honestly be narrowed to literal imports.
                    if (/\breaddirSync\b|\bimport\s*\(\s*[^'"\s]/.test(text) && file.startsWith('test/'))
                        edges.push('src/**');
                    for (const match of text.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|new\s+URL\s*\(\s*)['"](\.[^'"]+)['"]/g)) {
                        const quote = match.index + match[0].search(/['"]/);
                        if (!literalStarts.has(quote))
                            continue;
                        let candidate = relative(root, resolve(root, dirname(file), match[1].split(/[?#]/)[0])).replaceAll('\\', '/');
                        if (!safeRelative(candidate))
                            continue;
                        if (candidate.startsWith('test-build/'))
                            candidate = candidate.replace(/^test-build\//, 'src/').replace(/\.js$/, '.ts');
                        if (file.endsWith('.ts') && candidate.endsWith('.js'))
                            edges.push(candidate.replace(/\.js$/, '.ts'));
                        edges.push(...(extname(candidate) ? [candidate] : [candidate, `${candidate}.ts`, `${candidate}.mjs`, `${candidate}.js`]));
                    }
                    if (file.endsWith('.py'))
                        for (const match of text.matchAll(/^\s*from\s+(custom_components\.houseplan(?:\.[\w.]+)?|tests_backend(?:\.[\w.]+)?|\.[\w.]*)\s+import\s+([^\n]+)/gm)) {
                            const module = match[1], base = module.startsWith('.') ? relative(root, resolve(root, dirname(file), ...Array(Math.max(0, module.match(/^\.+/)[0].length - 1)).fill('..'), module.replace(/^\.+/, '').replaceAll('.', '/'))).replaceAll('\\', '/') : module.replaceAll('.', '/');
                            edges.push(base + '.py', base + '/__init__.py');
                            for (const name of match[2].replace(/[()]/g, '').split(',')) {
                                const value = name.trim().split(/\s+/)[0];
                                if (/^\w+$/.test(value))
                                    edges.push(base + '/' + value + '.py');
                            }
                        }
                    if (file.endsWith('.py'))
                        for (const match of text.matchAll(/^\s*import\s+([^\n]+)/gm))
                            for (const part of match[1].split(',')) {
                                const name = part.trim().split(/\s+/)[0];
                                if (!/^(?:custom_components\.houseplan|tests_backend)\./.test(name))
                                    continue;
                                const module = name.replaceAll('.', '/');
                                edges.push(module + '.py', module + '/__init__.py');
                            }
                    return edges;
                }
                catch {
                    return null;
                }
            })());
        return cache.get(file);
    }
    return direct;
}
