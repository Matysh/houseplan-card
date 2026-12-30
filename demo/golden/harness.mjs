import { addExternalScreenFixture, prepareExternalScreens } from './external-screens.mjs';
import { prepareDeviceIconPicker } from './device-icon-picker.mjs';
import { makeLargeHouseFixture } from '../fixtures/large-house.mjs';
import { makeDirectPerspectiveFixture } from '../fixtures/direct-perspective-room.mjs';
import { makeDeviceIssuesFixture } from '../fixtures/device-issues.mjs';
import { makeMarkerAlertsFixture } from '../fixtures/marker-alerts.mjs';
import { prepareMarkerAlerts } from './marker-alerts.mjs';
import { externalSignal, installExternalAlertFixture } from '../helpers/external-alert-fixture.mjs';
import { makeDeviceContactsFixture, prepareDeviceContacts } from './device-contacts.mjs';
import { makeDeviceContactResizeFixture, prepareDeviceContactResize } from './device-contact-resize.mjs';
import { prepareApprovedUi } from './approved-ui.mjs';
import { fixtureWallKey, makeVisualMatrixFixture } from '../fixtures/visual-matrix.mjs';
import { readFileSync } from 'node:fs';
import { makeInteriorWindowFixture } from '../fixtures/interior-window-light.mjs';
import { makeClosedDoorFixture } from '../fixtures/closed-door-light.mjs';
import { prepareClosedDoorLight, inspectClosedDoorLight } from './closed-door-light.mjs';
import { prepareInteriorWindowLight } from './interior-window-light.mjs';
import { makeSunTransparentFixture } from '../fixtures/sun-transparent.mjs';
import { prepareSunTransparent } from './sun-transparent.mjs';
import { smoothWallSeamSpace } from '../fixtures/smooth-wall-seam.mjs';
import { installStaticStability, resetGoldenStability } from './static-stability.mjs';
export { resetGoldenStability } from './static-stability.mjs';
import { makeBatteryBoardFixture, prepareBatteryBoard, makeBatteryZigbeeFixture,
  prepareBatteryZigbeeOverlap, batteryZigbeeProbe, batteryZigbeeClip } from './device-battery.mjs';
import { makeZigbeeLedFixture, prepareZigbeeLed } from './zigbee-led.mjs';
import { makeLightModelsFixture, prepareLightModels } from './light-models.mjs';
import { addDecorMultiselectFixture, prepareDecorMultiselect } from './decor-multiselect.mjs';
import { addUiLab1081Fixture, prepareUiLab1081 } from './ui-lab-1081.mjs';
import { makeDeviceOfflineFixture } from '../fixtures/device-offline.mjs';
import { prepareDeviceOfflineBoard } from './device-offline.mjs';
import { makeVacuumHistoryFixture, prepareVacuumHistoryGolden } from './vacuum-history.mjs';
import { prepareViewDeviceMenu } from './view-device-menu.mjs';
import { makeStaticWallOpeningsFixture } from '../fixtures/static-wall-openings.mjs';
import { prepareStaticWallOpenings } from './static-wall-openings.mjs';
import { makeResizeJunctionFixture } from '../fixtures/resize-junctions.mjs';
import { prepareResizeJunctions } from './resize-junctions.mjs';
import { testSurfaceReady, renderedIsoReady, raisedIsoOverlaysReady } from '../helpers/test-surface-ready.mjs';
import { currentCoordinateFixture } from './coordinate-fixture.mjs';
import { currentGraphFixture } from '../helpers/graph-fixture.mjs';

const junctionArtifactsFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/302-junction-artifacts.json', import.meta.url), 'utf8',
));
const sharpApexFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/329-sharp-apex.json', import.meta.url), 'utf8',
));
const junctionTeethFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/309-junction-teeth.json', import.meta.url), 'utf8',
));
const junctionPatchFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/197-junction-patch.json', import.meta.url), 'utf8',
));
const multiWallJunctionFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/249-multiwall-junction.json', import.meta.url), 'utf8',
));
const orthogonalStripFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/275-orthogonal-strip-containment.json', import.meta.url), 'utf8',
));
const wallKeyRoundtripFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/258-wall-key-roundtrip.json', import.meta.url), 'utf8',
));
const coincidentPartitionFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/276-coincident-partition.json', import.meta.url), 'utf8',
));
const spanOverDoorFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/316-span-over-door-migrated.json', import.meta.url), 'utf8',
));
const wallUnionIsolationFixture = JSON.parse(readFileSync(
  new URL('../../test/fixtures/278-wall-union-isolation.json', import.meta.url), 'utf8',
));
// The version the frames show (#512). The card's own CARD_VERSION changes with
// every beta and used to invalidate every frame that prints it (about, the
// version-recovery banner, support and backup previews) although nothing but
// the digits changed. The harness pins the displayed version through the
// `__HP_VERSION_OVERRIDE__` seam and feeds the same constant wherever it plays
// the backend, so a version bump is invisible to golden by construction.
const cardVersion = '0.0.0-golden';
const VERSION_RELOAD_ATTEMPT_KEY = 'houseplan-card:version-reload-target:v1';

const fixtureFor = (scenario) => scenario.directPerspective ? makeDirectPerspectiveFixture()
  : scenario.resizeJunction ? makeResizeJunctionFixture(scenario.resizeJunction.kind,scenario.resizeJunction.obstacle) : scenario.staticWallOpenings ? {
  config:makeStaticWallOpeningsFixture(scenario.staticWallOpenings),layout:{},devices:{},entities:{},states:{},areas:{},
} : scenario.externalAlert ? makeMarkerAlertsFixture('form') : scenario.deviceAlerts ? makeMarkerAlertsFixture(scenario.deviceAlerts) : scenario.deviceIssues ? (() => {
  const fixture = makeVisualMatrixFixture(), sample = makeDeviceIssuesFixture();
  fixture.devices = sample.devices; fixture.entities = sample.entities; fixture.states = sample.states;
  fixture.devices.appliance.area_id = 'golden_light_left';
  fixture.config.markers = [{ id: 'appliance', binding: 'device:appliance',
    space: 'golden-lighting', icon: 'mdi:dishwasher', display: 'icon_ripple', tap_action: 'info' }];
  fixture.layout = { appliance: { s: 'golden-lighting', x: .23, y: .34 } };
  if (scenario.deviceIssues === 'alarm') {
    fixture.states['binary_sensor.appliance_aquastop_occurred'].state = 'on';
  }
  return fixture;
})() : scenario.vacuumHistory ? makeVacuumHistoryFixture(scenario.vacuumHistory)
  : scenario.coverValueSource ? (() => {
    const fixture = makeVisualMatrixFixture();
    // A manual entity marker has its own identity and explicit floor. Reusing
    // an automatic device ID made old cross-floor presentation maps alias it.
    fixture.config.markers.push({ id: 'golden-cover-value',
      binding: 'entity:cover.golden_door_half', space: scenario.space });
    fixture.layout['golden-cover-value'] = { s: scenario.space, x: 0.5, y: 0.5 };
    return fixture;
  })()
  : scenario.deviceContactResize ? makeDeviceContactResizeFixture(scenario.deviceContactResize)
  : scenario.deviceContacts ? makeDeviceContactsFixture()
  : scenario.offlineBoard ? makeDeviceOfflineFixture()
  : scenario.batteryBoard ? makeBatteryBoardFixture(scenario.batteryBoard)
  : scenario.batteryZigbeeOverlap ? makeBatteryZigbeeFixture()
  : scenario.interiorWindow ? makeInteriorWindowFixture(scenario.interiorWindow)
  : scenario.closedDoor ? makeClosedDoorFixture(scenario.closedDoor)
  : scenario.sunTransparent ? makeSunTransparentFixture(scenario.sunTransparent)
  : scenario.zigbeeLed ? makeZigbeeLedFixture()
  : scenario.lightModels ? makeLightModelsFixture(scenario.lightModels)
  : scenario.fixture === 'large'
  ? makeLargeHouseFixture({ includeStairs: false })
  : makeVisualMatrixFixture({
    applianceLifecycle: !!scenario.applianceLifecycle, ledStrips: !!scenario.ledStrips,
  });

const themeVars = {
  dark: {
    '--primary-color': '#3ea6ff', '--primary-text-color': '#e6e7eb',
    '--secondary-text-color': '#9aa4ad', '--card-background-color': '#202126',
    '--ha-card-background': '#202126', '--divider-color': '#3a3d45',
  },
  light: {
    '--primary-color': '#0b73b8', '--primary-text-color': '#202124',
    '--secondary-text-color': '#5f6368', '--card-background-color': '#ffffff',
    '--ha-card-background': '#ffffff', '--divider-color': '#d7d9de',
  },
};

const panelThemeVars = {
  dark: {
    '--primary-background-color': '#11151b',
    '--secondary-background-color': '#2b2d33',
    '--app-header-background-color': '#202126',
    '--app-header-text-color': '#e6e7eb',
    '--header-height': '56px',
  },
  light: {
    '--primary-background-color': '#eef1f4',
    '--secondary-background-color': '#e7eaee',
    '--app-header-background-color': '#ffffff',
    '--app-header-text-color': '#202124',
    '--header-height': '56px',
  },
};

async function stableEnvironment(page, scenario) {
  await resetGoldenStability(page);
  await page.evaluate(() => {
    window.__hpGoldenMediaBefore = {
      reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduce' : 'no-preference',
      colorScheme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
      forcedColors: matchMedia('(forced-colors: active)').matches ? 'active' : 'none',
    };
  });
  await page.setViewportSize(scenario.viewport);
  await page.emulateMedia({
    reducedMotion: 'reduce', colorScheme: scenario.theme,
    forcedColors: scenario.forcedColors ? 'active' : 'none',
  });
  await page.evaluate(installStaticStability);
  await page.evaluate(({
    variables, panelVariableNames, theme, panelHost, attemptedTarget, attemptKey, disableIsoFilters,
    sceneClock, wideTabs,
  }) => {
    // Moon scenes supply their own instant. Other 3D scenes share a daytime
    // clock so the fallback sky is independent of when the test runs.
    window.__hpGoldenNativeDate ||= Date;
    const NativeDate = window.__hpGoldenNativeDate;
    if (sceneClock) {
      const offset = Date.parse(sceneClock) - NativeDate.now();
      window.Date = class GoldenDate extends NativeDate {
        constructor(...args) { super(...(args.length ? args : [NativeDate.now() + offset])); }
        static now() { return NativeDate.now() + offset; }
      };
    } else {
      window.Date = NativeDate;
    }
    window.__hpGoldenNativeCssSupports ||= CSS.supports.bind(CSS);
    CSS.supports = disableIsoFilters
      ? ((property, value) => property === 'filter'
        ? false : window.__hpGoldenNativeCssSupports(property, value))
      : window.__hpGoldenNativeCssSupports;
    let style = document.getElementById('hp-golden-stability');
    if (!style) {
      style = document.createElement('style');
      style.id = 'hp-golden-stability';
      style.textContent = `
        *, *::before, *::after {
          animation: none !important;
          transition: none !important;
          caret-color: transparent !important;
          scroll-behavior: auto !important;
        }
        html, body { width: 100%; min-height: 100%; overflow: hidden; }
        body { background: var(--hp-golden-page-bg) !important;
          font-family: Arial, sans-serif !important; }
        #host { width: min(100%, 1120px) !important; margin: 0 auto !important;
          padding: 8px !important; box-sizing: border-box !important; }
        html[data-hp-golden-wide-tabs] body #host { width:100% !important; }
        html[data-hp-golden-panel], html[data-hp-golden-panel] body {
          height: 100%; min-height: 0;
        }
        html[data-hp-golden-panel] body #host {
          width: 100% !important; height: 100% !important;
          min-width: 0 !important; min-height: 0 !important;
          margin: 0 !important; padding: 0 !important;
        }
      `;
      document.head.appendChild(style);
    }
    document.documentElement.toggleAttribute('data-hp-golden-panel', panelHost);
    document.documentElement.toggleAttribute('data-hp-golden-wide-tabs', wideTabs);
    for (const name of panelVariableNames) document.documentElement.style.removeProperty(name);
    for (const [name, value] of Object.entries(variables))
      document.documentElement.style.setProperty(name, value);
    document.documentElement.style.setProperty(
      '--hp-golden-page-bg', theme === 'light' ? '#eef1f4' : '#11151b',
    );
    document.documentElement.style.colorScheme = theme;
    sessionStorage.removeItem(attemptKey);
    if (attemptedTarget) sessionStorage.setItem(attemptKey, attemptedTarget);
  }, {
    variables: {
      ...(themeVars[scenario.theme] || themeVars.dark),
      ...(scenario.panelHost ? (panelThemeVars[scenario.theme] || panelThemeVars.dark) : {}),
    },
    panelVariableNames: Object.keys(panelThemeVars.dark),
    theme: scenario.theme,
    panelHost: scenario.panelHost === true,
    wideTabs: !!scenario.tabDrag,
    attemptedTarget: scenario.versionRecoveryAttempted
      ? String(scenario.integrationVersion || '').trim() : null,
    attemptKey: VERSION_RELOAD_ATTEMPT_KEY,
    disableIsoFilters: scenario.disableIsoFilters === true,
    sceneClock: scenario.moon?.clock ||
      (scenario.projection === 'iso' || scenario.stage3Golden ? '2026-03-20T12:00:00Z' : null),
  });
}

/** Apply every data-only scenario override before the fixture crosses into the browser. */
export function prepareGoldenFixture(scenario) {
  const fixture = fixtureFor(scenario);
  if (scenario.externalScreens) addExternalScreenFixture(fixture, scenario);
  if (scenario.decorMultiselect) addDecorMultiselectFixture(fixture,scenario);
  if (scenario.uiLab1081) addUiLab1081Fixture(fixture, scenario);
  if (scenario.uiKit1051) {
    fixture.config.spaces.push({id:scenario.space,title:'UI kit',cell_cm:5,view_box:[0,0,1,1],
      rooms:[{id:'ui-room',name:'Room',poly:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]]}],
      decor:[{id:'ui-rect',kind:'rect',x:.25,y:.35,w:.25,h:.15,color:'#718B82',opacity:.75,
        fill:true,fill_color:'#C4D5CF',fill_opacity:.65,width_cm:2}],
    });
    if (scenario.menu1608 && scenario.mode === 'decor') {
      const decor = fixture.config.spaces.at(-1).decor;
      const sample = decor[0];
      decor.unshift({ ...sample, id: 'before-rect', x: .12, y: .18 });
      decor.push({ ...sample, id: 'after-rect', x: .62, y: .22 });
    }
    fixture.config.markers.push({id:'ui1051-lamp',binding:'virtual',space:scenario.space,name:'Reading lamp',icon:'mdi:lightbulb'});
    fixture.layout['ui1051-lamp']={s:scenario.space,x:.6,y:.6};
  }
  if (scenario.emptyPlan) {
    fixture.config.spaces = [];
    fixture.config.markers = [];
    fixture.layout = {};
    return fixture;
  }
  if (scenario.pdfSteppedExterior) {
    const poly = [
      [0.1, 0.1], [0.7, 0.1], [0.7, 0.3], [0.8, 0.3],
      [0.8, 0.6], [0.7, 0.6], [0.7, 0.9], [0.1, 0.9],
    ];
    const wallSegments = poly.map((a, index) => ({
      id: `pdf-step-wall-${index}`,
      a: [...a], b: [...poly[(index + 1) % poly.length]], cm: 15,
    }));
    fixture.config.spaces.push({
      id: scenario.space,
      title: 'Stepped exterior PDF',
      plan_url: null,
      view_box: [0, 0, 2, 2],
      cell_cm: 5,
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
      rooms: [{
        id: 'pdf-step-room', name: '', area: null, poly: structuredClone(poly),
        wall_ids: wallSegments.map((wall) => wall.id),
      }],
      walls: wallSegments.map((wall) => ({
        key: fixtureWallKey(wall.a, wall.b), a: [...wall.a], b: [...wall.b], cm: wall.cm,
      })),
      wall_segments: wallSegments,
      openings: [], partitions: [], wall_columns: [], decor: [],
    });
  }
  if (scenario.spanOverDoor) {
    // #316 §3.1: the scene renders the MIGRATED document — the door keeps its
    // carrying atom while the former span is zero (dashed) on both sides. The
    // fixture is produced by the real writer and pinned byte-for-byte by the
    // wall-segment-model unit test, so it cannot drift from the migration.
    const migrated = structuredClone(spanOverDoorFixture.migrated);
    fixture.config.model_version = migrated.model_version;
    fixture.config.spaces.push(...migrated.spaces);
  }
  if (scenario.coincidentPartition) {
    const state = scenario.coincidentPartition;
    if (!['before', 'thin', 'thick', 'virtual'].includes(state))
      throw new Error(`unknown coincidentPartition state: ${state}`);
    const space = structuredClone(coincidentPartitionFixture.spaces[0]);
    space.id = scenario.space;
    space.title = `Coincident partition ${state}`;
    space.settings = {
      fill_mode: 'none', show_borders: true, show_names: true,
    };
    if (scenario.hiddenWallDiagnostics) {
      space.partitions ||= [];
      space.partitions.push({
        id: 'hidden-saved-chain-edge', a: [0, 0], b: [0, 1], cm: 15,
      });
    }
    if (state !== 'before') {
      delete space.partitions;
      space.walls[0].cm = state === 'thin' ? 10 : state === 'thick' ? 30 : 20;
      const opening = space.openings[0];
      delete opening.host;
      opening.x = 0.504166667;
      opening.y = 0.5;
      opening.angle = -90;
      if (state === 'virtual') {
        space.open_spans = [{
          a: [0.5041666666666667, 0.004166666666666667],
          b: [0.5041666666666667, 0.9958333333333333],
        }];
      }
    }
    fixture.config.spaces.push(space);
  }
  if (scenario.cornerSplitWall) {
    const stage = scenario.cornerSplitWall;
    if (!['before', 'thin', 'thick', 'zero-taper'].includes(stage))
      throw new Error(`unknown cornerSplitWall stage: ${stage}`);
    if (stage === 'zero-taper') {
      const a = [0.10, 0.10], tr = [0.90, 0.10], split = [0.90, 0.405];
      const br = [0.90, 0.80], notchBottom = [0.60, 0.80];
      const notch = [0.60, 0.40], bl = [0.10, 0.40];
      const entry = (from, to, cm) => ({
        key: fixtureWallKey(from, to), a: [...from], b: [...to], cm,
      });
      fixture.config.spaces.push({
        id: scenario.space,
        name: 'Zero-depth angled Split',
        rooms: [
          { id: 'zero-divider-main', name: 'Main room', area: null,
            poly: [a, tr, split, notch, bl] },
          { id: 'zero-divider-child', name: 'New room', area: null,
            poly: [split, br, notchBottom, notch] },
        ],
        walls: [
          entry(a, tr, 15), entry(tr, split, 15), entry(split, br, 15),
          entry(br, notchBottom, 15), entry(notchBottom, notch, 15),
          entry(notch, bl, 15), entry(bl, a, 15),
        ],
        settings: {
          show_borders: true, show_names: false,
          fill_mode: 'custom', custom_fill: { c: '#536b82', a: 0.42 },
        },
      });
      return fixture;
    }
    const a = [0.10, 0.10], tr = [0.90, 0.10], split = [0.90, 0.50];
    const br = [0.90, 0.90], bl = [0.10, 0.90];
    const entry = (from, to, cm) => ({
      key: fixtureWallKey(from, to), a: [...from], b: [...to], cm,
    });
    const before = stage === 'before';
    fixture.config.spaces.push({
      id: scenario.space,
      name: 'Corner Split',
      rooms: before
        ? [{ id: 'corner-source', name: 'Before Split', area: null, poly: [a, tr, br, bl] }]
        : [
          { id: 'corner-source', name: 'Main room', area: null, poly: [a, tr, split] },
          { id: 'corner-fresh', name: 'New room', area: null, poly: [split, br, bl, a] },
        ],
      walls: before
        ? [entry(a, tr, 15), entry(tr, br, 15), entry(br, bl, 15), entry(bl, a, 15)]
        : [
          entry(a, tr, 15), entry(tr, split, 15), entry(split, br, 15),
          entry(br, bl, 15), entry(bl, a, 15), entry(a, split, stage === 'thin' ? 15 : 100),
        ],
      settings: { show_borders: true, fill_mode: 'custom', custom_fill: { c: '#536b82', a: 0.42 } },
    });
  }
  if (scenario.wallJunctions) {
    const a = [0.06, 0.06], tr = [0.94, 0.06], br = [0.94, 0.94], bl = [0.06, 0.94];
    const entry = (from, to, cm) => ({
      key: fixtureWallKey(from, to), a: [...from], b: [...to], cm,
    });
    fixture.config.spaces.push({
      id: scenario.space,
      title: 'Wall junctions',
      plan_url: null,
      view_box: [0, 0, 1, 1],
      cell_cm: 5,
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
      rooms: [{ id: 'junction-room', name: 'Room', area: null, poly: [a, tr, br, bl] }],
      walls: [entry(a, tr, 10), entry(tr, br, 10), entry(br, bl, 10), entry(bl, a, 10)],
      partitions: [
        { id: 'junction-l-a', a: [0.16, 0.25], b: [0.38, 0.25], cm: 18 },
        { id: 'junction-l-b', a: [0.38, 0.25], b: [0.38, 0.46], cm: 30 },
        { id: 'junction-oblique-a', a: [0.58, 0.22], b: [0.78, 0.38], cm: 22 },
        { id: 'junction-oblique-b', a: [0.78, 0.38], b: [0.62, 0.52], cm: 14 },
        { id: 'junction-t-through', a: [0.18, 0.70], b: [0.78, 0.70], cm: 24 },
        { id: 'junction-t-branch', a: [0.50, 0.54], b: [0.50, 0.70], cm: 16 },
        { id: 'junction-room-branch', a: [0.30, 0.82], b: [0.30, 0.94], cm: 18 },
        { id: 'junction-former-draft-a', a: [0.16, 0.54], b: [0.30, 0.54], cm: 12 },
        { id: 'junction-former-draft-b', a: [0.30, 0.54], b: [0.30, 0.64], cm: 20 },
      ],
      wall_columns: [],
    });
  }
  if (scenario.safeResizeFixture) {
    const edge = (a, b, cm = 15) => ({
      key: fixtureWallKey(a, b), a: [...a], b: [...b], cm,
    });
    const l0 = [0.08, 0.12], lm0 = [0.50, 0.12], lm1 = [0.50, 0.55], l1 = [0.08, 0.55];
    const r0 = [0.92, 0.12], r1 = [0.92, 0.55];
    const d0 = [0.35, 0.70], d1 = [0.50, 0.62], d2 = [0.65, 0.70], d3 = [0.50, 0.82];
    fixture.config.spaces.push({
      id: scenario.space,
      title: 'Safe Resize contract',
      plan_url: null,
      view_box: [0, 0, 1, 1],
      cell_cm: 1,
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
      rooms: [
        { id: 'resize-left', name: 'Resizable A', area: null, poly: [l0, lm0, lm1, l1] },
        { id: 'resize-right', name: 'Resizable B', area: null, poly: [lm0, r0, r1, lm1] },
        { id: 'resize-diagonal', name: 'Disabled diagonal', area: null, poly: [d0, d1, d2, d3] },
      ],
      walls: [
        edge(l0, lm0), edge(lm0, r0), edge(r0, r1), edge(r1, lm1),
        edge(lm1, l1), edge(l1, l0), edge(lm0, lm1),
        edge(d0, d1), edge(d1, d2), edge(d2, d3), edge(d3, d0),
      ],
      openings: [{
        id: 'resize-side-door', type: 'door', x: 0.38, y: 0.12,
        angle: 0, length: 0.08,
      }],
      partitions: [], wall_columns: [], decor: [],
    });
  }
  if (scenario.junctionNode) {
    // #302: a close-up star node. Pie-slice rooms around the centre; every
    // arm is a shared edge carrying its own thickness; a virtual arm is the
    // same edge released by an open span.
    const spec = scenario.junctionNode;
    const C = [0.5, 0.5];
    const R = 0.3;
    const arms = spec.arms
      .map((arm) => ({ ...arm, rad: (arm.deg * Math.PI) / 180 }))
      .sort((a, b) => a.deg - b.deg);
    const endOf = (arm) => [
      C[0] + Math.cos(arm.rad) * R, C[1] + Math.sin(arm.rad) * R,
    ];
    const rooms = [];
    for (let index = 0; index < arms.length; index++) {
      const a = arms[index];
      const b = arms[(index + 1) % arms.length];
      const sweep = ((b.deg - a.deg + 360) % 360) || 360;
      const arc = [];
      const steps = Math.max(1, Math.ceil(sweep / 60));
      for (let step = 0; step <= steps; step++) {
        const rad = ((a.deg + (sweep * step) / steps) * Math.PI) / 180;
        arc.push([C[0] + Math.cos(rad) * R, C[1] + Math.sin(rad) * R]);
      }
      rooms.push({
        id: `junction-slice-${index}`, name: `S${index}`, area: null,
        poly: [C.map((v) => v), ...arc],
      });
    }
    const walls = arms.map((arm) => {
      const end = endOf(arm);
      return { key: fixtureWallKey(C, end), a: [...C], b: [...end], cm: arm.cm };
    });
    const space = {
      id: scenario.space, title: 'Junction node', view_box: [0, 0, 1, 1],
      cell_cm: 5,
      rooms, walls,
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
    };
    const virtual = arms.filter((arm) => arm.virtual);
    if (virtual.length) {
      space.open_spans = virtual.map((arm) => {
        const end = endOf(arm);
        return { a: [...C], b: [...end] };
      });
    }
    if (spec.column) {
      space.wall_columns = [{
        id: 'junction-column', center: [...C], shape: 'circle', size_cm: 40,
      }];
    }
    if (spec.draft) {
      space.partitions ||= [];
      space.partitions.push({
        id: 'junction-former-draft', a: [0.5, 0.5], b: [0.75, 0.62], cm: 15,
      });
    }
    fixture.config.spaces.push(space);
  }
  if (scenario.smoothWallSeam) {
    fixture.config.spaces.push({ ...smoothWallSeamSpace(), id: scenario.space });
  }
  if (scenario.junctionArtifacts) {
    fixture.config.spaces.push({
      ...structuredClone(junctionArtifactsFixture),
      id: scenario.space,
      title: 'Junction artifacts repro',
      view_box: [0, 0, 1, 1],
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
    });
  }
  if (scenario.sharpApex) {
    // #329 §4: легаси-план, где вершина ≈9.9° раньше распадалась на
    // «трезубец». Сцена смотрит вплотную на остриё — фаска, складка-«бабочка»
    // и микро-ступеньки на гранях обязаны быть видимы как регресс.
    fixture.config.spaces.push({
      id: scenario.space,
      title: 'Sharp apex (legacy)',
      cell_cm: sharpApexFixture.cell_cm,
      model_version: sharpApexFixture.model_version,
      rooms: structuredClone(sharpApexFixture.rooms),
      walls: structuredClone(sharpApexFixture.walls),
      wall_segments: structuredClone(sharpApexFixture.wall_segments),
      openings: [], partitions: [], wall_columns: [],
      view_box: [3.58, 0.20, 0.40, 0.40],
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
    });
  }
  if (scenario.junctionTeeth) {
    fixture.config.spaces.push({
      id: scenario.space,
      title: 'Junction teeth repro',
      cell_cm: junctionTeethFixture.cell_cm,
      partitions: structuredClone(junctionTeethFixture.partitions),
      rooms: [],
      view_box: [0.1, 0.65, 3.05, 1.75],
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
    });
  }
  if (scenario.junctionPatchResilience) {
    if (!Array.isArray(scenario.retainedWedgeProbe)
        || scenario.retainedWedgeProbe.length !== 2
        || !scenario.retainedWedgeProbe.every(Number.isFinite)
        || !Array.isArray(scenario.absentWallProbes)
        || scenario.absentWallProbes.length < 1
        || scenario.absentWallProbes.some((point) => !Array.isArray(point)
          || point.length !== 2 || !point.every(Number.isFinite))) {
      throw new Error(`invalid golden retainedWedgeProbe: ${scenario.id}`);
    }
    fixture.config.spaces.push({
      ...structuredClone(junctionPatchFixture),
      id: scenario.space,
      title: 'Junction patch resilience',
      view_box: [0, 0, 1, 1],
      settings: {
        ...(junctionPatchFixture.settings || {}),
        fill_mode: 'none',
        show_borders: true,
        show_names: false,
      },
    });
  }
  if (scenario.wallUnionIsolation) {
    const source = wallUnionIsolationFixture.config.spaces[0];
    fixture.config.spaces.push({
      ...structuredClone(source),
      id: scenario.space,
      title: 'Wall union isolation',
      settings: {
        ...(source.settings || {}), fill_mode: 'none', show_borders: true, show_names: false,
      },
    });
  }
  if (scenario.multiWallJunction) {
    const contract = scenario.multiWallJunction;
    const validPoint = (point) => Array.isArray(point) && point.length === 2
      && point.every(Number.isFinite);
    if (!validPoint(contract.node) || !validPoint(contract.retainedOverlapProbe)
        || !Number.isInteger(contract.rays) || contract.rays < 3
        || !Number.isInteger(contract.enclosedHoles) || contract.enclosedHoles < 0) {
      throw new Error(`invalid golden multiWallJunction: ${scenario.id}`);
    }
    fixture.config.spaces.push({
      ...structuredClone(multiWallJunctionFixture),
      id: scenario.space,
      title: 'Multi-wall bevel',
      view_box: [0.27, 0.07, 0.20, 0.21],
      settings: {
        ...(multiWallJunctionFixture.settings || {}),
        fill_mode: 'none', show_borders: true, show_names: false,
      },
    });
  }
  if (scenario.orthogonalStripContainment) {
    const contract = scenario.orthogonalStripContainment;
    const source = orthogonalStripFixture.cases.find((item) => item.id === contract.caseId);
    if (!source || !Number.isInteger(contract.minSamples) || contract.minSamples < 1
        || !Array.isArray(source.nodes) || !source.nodes.length) {
      throw new Error(`invalid golden orthogonalStripContainment: ${scenario.id}`);
    }
    const xs = source.rooms.flatMap((room) => room.poly.map((point) => point[0]));
    const ys = source.rooms.flatMap((room) => room.poly.map((point) => point[1]));
    const pad = 0.08;
    fixture.config.spaces.push({
      ...structuredClone(source),
      id: scenario.space,
      title: 'Orthogonal strip containment',
      view_box: [
        Math.min(...xs) - pad,
        Math.min(...ys) - pad,
        Math.max(...xs) - Math.min(...xs) + pad * 2,
        Math.max(...ys) - Math.min(...ys) + pad * 2,
      ],
      settings: {
        ...(source.settings || {}),
        fill_mode: 'none', show_borders: true, show_names: false,
      },
    });
  }
  if (scenario.wallKeyRoundtrip) {
    const contract = scenario.wallKeyRoundtrip;
    const validPoint = (point) => Array.isArray(point) && point.length === 2
      && point.every(Number.isFinite);
    if (contract.variant !== 'affected' || !validPoint(contract.node)
        || !validPoint(contract.incidentArm)) {
      throw new Error(`invalid golden wallKeyRoundtrip: ${scenario.id}`);
    }
    const space = structuredClone(wallKeyRoundtripFixture.space);
    space.id = scenario.space;
    space.title = 'Wall key storage round-trip';
    space.walls[0].key = wallKeyRoundtripFixture.affected_key;
    fixture.config.spaces.push(space);
  }
  if (scenario.openingSymbolContract) {
    const contract = scenario.openingSymbolContract;
    if (!['room', 'partition'].includes(contract.kind)
        || !['flat', 'iso'].includes(contract.surface)
        || !(contract.wallCm > 0)
        || !Array.isArray(contract.openings) || !contract.openings.length) {
      throw new Error(`invalid golden openingSymbolContract: ${scenario.id}`);
    }
    const seen = new Set();
    for (const opening of contract.openings) {
      const expectedOffset = contract.surface === 'iso' && opening?.type !== 'window'
        ? 'selected-face'
        : 'center';
      if (!opening?.id || seen.has(opening.id)
          || !['door', 'window', 'gate'].includes(opening.type)
          || !Number.isFinite(opening.at) || !Number.isFinite(opening.length)
          || !(opening.length > 0) || opening.offset !== expectedOffset
          || typeof opening.flipV !== 'boolean') {
        throw new Error(`invalid golden opening symbol entry: ${opening?.id || '<empty>'}`);
      }
      seen.add(opening.id);
    }
    const tl = [0.08, 0.08], tr = [0.92, 0.08];
    const mr = [0.92, 0.50], br = [0.92, 0.92];
    const bl = [0.08, 0.92], ml = [0.08, 0.50];
    const wall = (a, b, cm = 15) => ({
      key: fixtureWallKey(a, b), a: [...a], b: [...b], cm,
    });
    let rooms;
    let walls;
    let partitions;
    let openings;
    if (contract.kind === 'room') {
      rooms = [
        { id: 'golden-opening-upper', name: 'Upper', area: null,
          poly: [tl, tr, mr, ml].map((point) => [...point]) },
        { id: 'golden-opening-lower', name: 'Lower', area: null,
          poly: [ml, mr, br, bl].map((point) => [...point]) },
      ];
      walls = [
        wall(tl, tr), wall(tr, mr), wall(mr, ml, contract.wallCm), wall(ml, tl),
        wall(mr, br), wall(br, bl), wall(bl, ml),
      ];
      partitions = [];
      openings = contract.openings.map((opening) => ({
        id: opening.id, type: opening.type,
        x: opening.at, y: 0.50, angle: 0, length: opening.length,
        flip_v: opening.flipV,
        ...(opening.type === 'door' && opening.offset === 'center' ? { swing_position: 'center' } : {}),
      }));
    } else {
      if (!Array.isArray(contract.a) || !Array.isArray(contract.b)
          || contract.a.length !== 2 || contract.b.length !== 2
          || ![...contract.a, ...contract.b].every(Number.isFinite)) {
        throw new Error(`invalid golden diagonal partition: ${scenario.id}`);
      }
      rooms = [{ id: 'golden-opening-room', name: 'Opening symbols', area: null,
        poly: [tl, tr, br, bl].map((point) => [...point]) }];
      walls = [wall(tl, tr), wall(tr, br), wall(br, bl), wall(bl, tl)];
      const a = contract.a, b = contract.b;
      partitions = [{
        id: 'golden-opening-partition', a: [...a], b: [...b], cm: contract.wallCm,
      }];
      const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
      openings = contract.openings.map((opening) => ({
        id: opening.id, type: opening.type,
        x: a[0] + (b[0] - a[0]) * opening.at,
        y: a[1] + (b[1] - a[1]) * opening.at,
        angle, length: opening.length, flip_v: opening.flipV,
        ...(opening.type === 'door' && opening.offset === 'center' ? { swing_position: 'center' } : {}),
        host: { kind: 'partition', id: 'golden-opening-partition', t: opening.at },
      }));
    }
    fixture.config.spaces.push({
      id: scenario.space,
      title: 'Opening symbol contract',
      plan_url: null,
      view_box: [0, 0, 1, 1],
      cell_cm: 5,
      settings: { fill_mode: 'none', show_borders: true, show_names: false },
      rooms, walls, partitions, openings, wall_columns: [], decor: [],
    });
  }
  const requireSpace = () => {
    const space = fixture.config.spaces.find((item) => item.id === scenario.space);
    if (!space) throw new Error(`golden override references missing space: ${scenario.space}`);
    return space;
  };
  if (scenario.ledStripOverride) {
    const space = requireSpace();
    if (space.id !== 'golden-led' || !Array.isArray(scenario.ledStripOverride.points)
        || scenario.ledStripOverride.points.length < 2) {
      throw new Error(`invalid golden ledStripOverride: ${scenario.id}`);
    }
    space.led_strips = [{
      id: 'led-owner-repro', marker: 'demo-led-strip-loop',
      points: structuredClone(scenario.ledStripOverride.points),
    }];
  }
  if (scenario.stage3Fixture) {
    const contract = scenario.stage3Fixture;
    const space = requireSpace();
    if (contract.roomMetrics) {
      if (space.id !== 'golden-lighting' || space.rooms.length !== 2)
        throw new Error(`golden Stage 4 metrics require lighting fixture: ${space.id}`);
      space.settings = {
        ...(space.settings || {}), show_names: true,
        label_temp: true, label_hum: true, label_lqi: true, label_light: true,
      };
      fixture.layout = {
        ...(fixture.layout || {}),
        'rl_light-left': { s: space.id, x: 0.465, y: 0.30 },
        'rl_light-right': { s: space.id, x: 0.535, y: 0.68 },
      };
    }
    if (contract.newDevice) {
      if (!fixture.devices?.[contract.newDevice])
        throw new Error(`golden Stage 4 new marker is missing: ${contract.newDevice}`);
      fixture.config.settings = {
        ...(fixture.config.settings || {}), new_device_ids: [contract.newDevice],
      };
    }
    if (contract.lockOpening) {
      const opening = (space.openings || []).find((item) => item.id === contract.lockOpening);
      if (!opening || !['door', 'gate'].includes(opening.type))
        throw new Error(`golden Stage 4 lock opening is missing: ${contract.lockOpening}`);
      if (!['locked', 'unlocked'].includes(contract.lockState))
        throw new Error(`golden Stage 4 lock state is invalid: ${contract.lockState}`);
      const entityId = `lock.golden_stage3_${contract.lockOpening.replaceAll('-', '_')}`;
      opening.lock = entityId;
      fixture.states[entityId] = {
        entity_id: entityId, state: contract.lockState,
        attributes: { friendly_name: `Golden Stage 4 ${contract.lockOpening} lock` },
      };
    }
  }
  if (scenario.roomLabelParity) {
    const space = requireSpace();
    if (space.id !== 'golden-lighting' || space.rooms.length !== 2)
      throw new Error(`golden roomLabelParity requires the two-room lighting fixture: ${space.id}`);
    space.settings = {
      ...(space.settings || {}),
      show_names: true,
      label_temp: true,
      label_hum: true,
      label_lqi: true,
      label_light: true,
    };
    fixture.layout = {
      ...(fixture.layout || {}),
      'rl_light-left': { s: space.id, x: 0.28, y: 0.24 },
      'rl_light-right': { s: space.id, x: 0.72, y: 0.24 },
    };
  }
  if (scenario.roomCo2) {
    const space = requireSpace();
    space.settings.label_co2 = true;
    for (const [room, value] of space.rooms.map((room, index) => [room, index ? '1234' : '850'])) {
      const entityId = `sensor.co2_${room.id.replaceAll('-', '_')}`;
      fixture.entities[entityId] = { entity_id: entityId, area_id: room.area,
        platform: 'houseplan_golden', disabled_by: null };
      fixture.states[entityId] = { entity_id: entityId, state: value,
        attributes: { device_class: 'carbon_dioxide', unit_of_measurement: 'ppm' } };
      const humidityId = entityId.replace('co2_', 'humidity_');
      fixture.entities[humidityId] = { entity_id: humidityId, area_id: room.area,
        platform: 'houseplan_golden', disabled_by: null };
      fixture.states[humidityId] = { entity_id: humidityId, state: '45',
        attributes: { device_class: 'humidity', unit_of_measurement: '%' } };
    }
  }
  if (scenario.deviceIconPicker) {
    const marker=fixture.config.markers.find(marker=>marker.id===scenario.deviceId);
    if(!marker)throw Error('Native icon picker fixture marker is missing');
    marker.icon='mdi:access-point-minus';
  }
  if (scenario.deviceName) {
    if (!scenario.deviceId || !fixture.devices?.[scenario.deviceId])
      throw new Error(`golden deviceName references missing device: ${scenario.deviceId || '<empty>'}`);
    fixture.devices[scenario.deviceId].name = scenario.deviceName;
  }
  if (scenario.fillMode || scenario.bgMode || scenario.bgColor || typeof scenario.glowEnabled === 'boolean'
      || typeof scenario.sunRays === 'boolean' || typeof scenario.showBorders === 'boolean'
      || typeof scenario.showNames === 'boolean'
      || typeof scenario.northDeg === 'number') {
    const space = requireSpace();
    space.settings = {
      ...(space.settings || {}),
      ...(scenario.fillMode ? { fill_mode: scenario.fillMode } : {}),
      ...(scenario.bgMode ? { bg_mode: scenario.bgMode } : {}),
      // #718: the scene colour of a static background, deterministic in both themes.
      ...(scenario.bgColor ? { bg_color: scenario.bgColor } : {}),
      ...(typeof scenario.glowEnabled === 'boolean' ? { glow_enabled: scenario.glowEnabled } : {}),
      ...(typeof scenario.sunRays === 'boolean' ? { sun_rays: scenario.sunRays } : {}),
      ...(typeof scenario.showBorders === 'boolean' ? { show_borders: scenario.showBorders } : {}),
      ...(typeof scenario.showNames === 'boolean' ? { show_names: scenario.showNames } : {}),
      ...(typeof scenario.northDeg === 'number' ? { north_deg: scenario.northDeg } : {}),
      ...(scenario.customFill ? { custom_fill: scenario.customFill } : {}),
    };
  }
  // Backdrop fixtures exercise legacy fallback, while the status line
  // is tested on its own and doesn't require a visible Moon in the sky.
  if (scenario.moon) fixture.config.settings = { ...(fixture.config.settings || {}), moon: true };
  if (scenario.showMoonStatus) {
    const current = requireSpace();
    current.settings = { ...current.settings, moon: true };
  }
  // #577 is deliberately global-only. Keeping this outside the per-space
  // scenario overrides makes the golden exercise the same read path as a real
  // General settings save instead of silently falling back to legacy inner.
  if (scenario.sunRayOrigin === 'inner' || scenario.sunRayOrigin === 'outer') {
    fixture.config.settings = {
      ...(fixture.config.settings || {}),
      sun_ray_origin: scenario.sunRayOrigin,
    };
  }
  // #649: the user's wall colour is global (General settings › Plan).
  if (scenario.wallFill) {
    fixture.config.settings = {
      ...(fixture.config.settings || {}),
      fill_colors: { ...(fixture.config.settings?.fill_colors || {}), wall_fill: scenario.wallFill },
    };
  }
  if (scenario.extraOpenings?.length) {
    const space = requireSpace();
    const known = new Set((space.openings || []).map((opening) => opening.id));
    for (const opening of scenario.extraOpenings) {
      if (!opening?.id || known.has(opening.id))
        throw new Error(`golden extraOpening has missing/duplicate id: ${opening?.id || '<empty>'}`);
      if (!['door', 'window', 'gate', 'passage'].includes(opening.type))
        throw new Error(`golden extraOpening has unknown type: ${opening.type}`);
      known.add(opening.id);
    }
    space.openings = [...(space.openings || []), ...structuredClone(scenario.extraOpenings)];
  }
  if (scenario.decorOverride) {
    const space = requireSpace();
    const known = new Set();
    for (const shape of scenario.decorOverride) {
      if (!shape?.id || known.has(shape.id))
        throw new Error(`golden decorOverride has missing/duplicate id: ${shape?.id || '<empty>'}`);
      if (!['line', 'rect', 'ellipse', 'text', 'furniture'].includes(shape.kind))
        throw new Error(`golden decorOverride has unknown kind: ${shape.kind}`);
      known.add(shape.id);
    }
    space.decor = structuredClone(scenario.decorOverride);
  }
  if (scenario.stairsOverride) {
    const space = requireSpace();
    const known = new Set();
    for (const stair of scenario.stairsOverride) {
      if (!stair?.id || known.has(stair.id))
        throw new Error(`golden stairsOverride has missing/duplicate id: ${stair?.id || '<empty>'}`);
      if (!['straight', 'spiral'].includes(stair.kind))
        throw new Error(`golden stairsOverride has unknown kind: ${stair.kind}`);
      known.add(stair.id);
    }
    space.stairs = structuredClone(scenario.stairsOverride);
  }
  if (scenario.openingGeometry) {
    const space = requireSpace();
    const opening = (space.openings || []).find(
      (item) => item.id === scenario.openingGeometry.id,
    );
    if (!opening || opening.type !== scenario.openingGeometry.type
        || Math.abs(Number(opening.angle) - scenario.openingGeometry.angle) > 0.001) {
      throw new Error(
        `golden openingGeometry references a missing/mismatched opening: `
        + `${scenario.openingGeometry.id}`,
      );
    }
    // This scenario must not remain byte-identical to the generic geometry
    // capture: isolate the intended diagonal symbol in the rendered fixture.
    space.openings = [opening];
  }
  if (scenario.wallReplacements?.length) {
    const space = requireSpace();
    const samePoint = (a, b) => Array.isArray(a) && Array.isArray(b)
      && Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;
    for (const replacement of scenario.wallReplacements) {
      const index = (space.walls || []).findIndex((wall) => (
        samePoint(wall.a, replacement.match?.a) && samePoint(wall.b, replacement.match?.b)
      ) || (
        samePoint(wall.a, replacement.match?.b) && samePoint(wall.b, replacement.match?.a)
      ));
      if (index < 0 || !replacement.segments?.length)
        throw new Error(`golden wallReplacement cannot find a valid wall in ${space.id}`);
      space.walls.splice(index, 1, ...structuredClone(replacement.segments));
    }
  }
  if (scenario.hideOpenings) {
    const space = requireSpace();
    space.settings = { ...(space.settings || {}), hide_openings: true };
  }
  if (scenario.roomGlow) {
    const space = requireSpace();
    const unknown = new Set(Object.keys(scenario.roomGlow));
    for (const room of space.rooms) {
      if (!(room.id in scenario.roomGlow)) continue;
      unknown.delete(room.id);
      room.settings = { ...(room.settings || {}), glow: scenario.roomGlow[room.id] };
    }
    if (unknown.size) throw new Error(`golden roomGlow references missing room(s): ${[...unknown].join(', ')}`);
  }
  if (scenario.roomCustomFill) {
    const space = requireSpace();
    const unknown = new Set(Object.keys(scenario.roomCustomFill));
    for (const room of space.rooms) {
      if (!(room.id in scenario.roomCustomFill)) continue;
      unknown.delete(room.id);
      // #581: a room colour is carried only by the room's own `custom` mode
      room.settings = { ...(room.settings || {}), fill_mode: 'custom', custom_fill: scenario.roomCustomFill[room.id] };
    }
    if (unknown.size)
      throw new Error(`golden roomCustomFill references missing room(s): ${[...unknown].join(', ')}`);
  }
  if (scenario.allLightsOff) {
    for (const [entityId, state] of Object.entries(fixture.states || {})) {
      if (!entityId.startsWith('light.')) continue;
      fixture.states[entityId] = { ...state, state: 'off' };
    }
  }
  if (scenario.stateOverrides) {
    for (const [entityId, override] of Object.entries(scenario.stateOverrides)) {
      const current = fixture.states?.[entityId];
      if (!current) throw new Error(`golden stateOverride references missing entity: ${entityId}`);
      fixture.states[entityId] = {
        ...current,
        ...structuredClone(override),
        attributes: { ...(current.attributes || {}), ...(override.attributes || {}) },
      };
    }
  }
  if (scenario.projection === 'iso' || scenario.stage3Golden) {
    const solar = fixture.states['sun.sun'];
    if (solar?.attributes && typeof solar.attributes.rising !== 'boolean')
      solar.attributes = { ...solar.attributes, rising: false };
  }
  if (scenario.markerOverrides) {
    const ids = new Set(scenario.markerOverrides.map((marker) => marker.id));
    // Runtime devices without explicit marker settings are still valid saved
    // marker targets. A visual scenario may materialize their first setting,
    // just like the real device dialog does on save.
    const known = new Set([
      ...(fixture.config.markers || []).map((marker) => marker.id),
      ...Object.keys(fixture.devices || {}),
    ]);
    const missing = [...ids].filter((id) => !known.has(id));
    if (missing.length) throw new Error(`golden markerOverrides reference missing marker(s): ${missing.join(', ')}`);
    fixture.config.markers = [
      ...(fixture.config.markers || []).filter((marker) => !ids.has(marker.id)),
      ...structuredClone(scenario.markerOverrides),
    ];
  }
  if (scenario.directLqi) {
    // #1029: the frame must depend on the public direct feed, never HA diagnostics.
    for (const [entityId, state] of Object.entries(fixture.states || {})) {
      delete state.attributes?.lqi;
      delete state.attributes?.linkquality;
      if (/(?:linkquality|_lqi)$/.test(entityId)) state.state = 'unknown';
    }
  }
  if (scenario.revealHiddenDevices) fixture.config.settings.filter_seeded = true;
  if (scenario.hiddenDisabledDevice) fixture.devices[scenario.hiddenDisabledDevice].disabled_by = 'user';
  if (scenario.markerAreaSnapshot) {
    fixture.config.settings = {
      ...(fixture.config.settings || {}),
      marker_area_snapshot: structuredClone(scenario.markerAreaSnapshot),
    };
  }
  if (scenario.layoutOverrides) {
    const missing = Object.keys(scenario.layoutOverrides).filter((id) => !(id in (fixture.layout || {})));
    if (missing.length) throw new Error(`golden layoutOverrides reference missing item(s): ${missing.join(', ')}`);
    fixture.layout = { ...(fixture.layout || {}), ...structuredClone(scenario.layoutOverrides) };
  }
  if (scenario.vacuumTrail) {
    const deviceId = 'golden-vacuum-trail';
    const vacuumEntity = 'vacuum.golden_vacuum_trail';
    const sourceEntity = 'camera.golden_vacuum_trail_map';
    const vacuumArea = requireSpace().rooms?.find((room) => room.area)?.area;
    if (!vacuumArea) throw new Error(`golden vacuum trail target has no HA area: ${scenario.space}`);
    fixture.devices[deviceId] = {
      id: deviceId, name: 'Golden vacuum trail', model: 'GOLDEN-VACUUM-TRAIL',
      area_id: vacuumArea, identifiers: [['houseplan_golden', deviceId]],
      config_entries: ['golden_entry'], entry_type: null, via_device_id: null, disabled_by: null,
    };
    fixture.entities[vacuumEntity] = {
      entity_id: vacuumEntity, device_id: deviceId, platform: 'houseplan_golden',
      config_entry_id: 'golden_entry', disabled_by: null,
    };
    fixture.entities[sourceEntity] = {
      entity_id: sourceEntity, device_id: deviceId, platform: 'houseplan_golden',
      config_entry_id: 'golden_entry', disabled_by: null,
    };
    fixture.states[vacuumEntity] = {
      entity_id: vacuumEntity, state: 'cleaning',
      attributes: { friendly_name: 'Golden vacuum trail' },
    };
    fixture.states[sourceEntity] = {
      entity_id: sourceEntity, state: 'idle', attributes: {
        friendly_name: 'Golden vacuum trail map', map_name: 'golden-trail',
        vacuum_position: { x: 850, y: 760, a: 0 },
        path: { path: structuredClone(scenario.vacuumTrail.current) },
      },
      ...(scenario.vacuumLive ? {last_updated:new Date(3000).toISOString()} : {}),
    };
    fixture.layout[deviceId] = { s: scenario.space, x: 0.12, y: 0.84 };
    fixture.config.markers = [...(fixture.config.markers || []), {
      id: deviceId, binding: `device:${deviceId}`, space: scenario.space,
      area: vacuumArea,
      vacuum: {
        source: sourceEntity, trail_mode: 'always',
        calibration: { 'golden-trail': [1, 0, 0, 0, 1, 0] },
      },
    }];
  }

  // #649: 2.5D is the installation-wide General settings switch, not alpha.
  if (scenario.projection === 'iso') {
    fixture.config.settings = { ...(fixture.config.settings || {}), volumetric_view: true };
  }

  return fixture;
}

/** Only the three existing Plan frames own this keyboard-state contract.
 * Shared-page UA focus history must not choose the visible header focus ring.
 * Keep the full scene/persistence oracle; a live Resize preview is intentional.
 */
async function preparePlanKeyboardCapture(page, scenario) {
  await page.waitForFunction(() => !window.__goldenCard.renderRoot.querySelector('.floor-preparation-status, .stage.hpsettle'),
    undefined, { timeout: 9000 });
  const guard = await page.evaluateHandle(({ space, tool }) => {
    const card = window.__goldenCard, root = card.renderRoot;
    const activePlan = root.querySelector('[data-hp="mode-tab"][data-mode="plan"].active');
    const collapsed = root.querySelector('.hdr')?.getAttribute('data-panel-flow') === '6';
    const tab = collapsed ? root.querySelector('[data-hp="header-actions-trigger"]') : activePlan;
    const deepActive = () => {
      let node = document.activeElement;
      while (node?.shadowRoot?.activeElement) node = node.shadowRoot.activeElement;
      return node;
    };
    if (!activePlan || !tab || !tab.getClientRects().length
        || card._mode !== 'plan' || card._space !== space || card._tool !== tool)
      throw Error('golden Plan keyboard precondition lacks the current active Plan tab/mode/space/tool');
    if (tool === 'resize' && !card._resize?.preview)
      throw Error('golden Plan keyboard precondition lost the intended live Resize preview');
    const read = () => {
      const stage = root.querySelector('.stage');
      if (!stage) throw Error('golden Plan keyboard precondition lacks scene geometry');
      const pending = { config: card._saveConfigDebounced.pending(), layout: card._persistLayout.pending(),
        writes: card._writesPending, dirty: card._dirtyPos.size, sent: card._sentPos.size,
        mode: card._modeTransitionBusy, camera: !!card._cameraTransition?.active };
      if (Object.values(pending).some(Boolean)) throw Error(`golden Plan keyboard precondition is not settled: ${JSON.stringify(pending)}`);
      const rect = stage.getBoundingClientRect();
      return { config: JSON.stringify(card._serverCfg), layout: JSON.stringify(card._layout),
        cfgRev: card._cfgRev, layoutRev: card._layoutRev, mode: card._mode, space: card._space, tool: card._tool,
        activePlan: activePlan.isConnected && activePlan.classList.contains('active'),
        stageRect: [rect.x, rect.y, rect.width, rect.height],
        geometry: [stage, ...stage.querySelectorAll('svg,g,path,polygon,polyline,line,rect,circle,ellipse,image,text')]
          .map(node => ({ tag: node.tagName, id: node.getAttribute('data-id'), attrs: Object.fromEntries(
            ['d','points','x','y','x1','x2','y1','y2','cx','cy','r','rx','ry','width','height','transform','viewBox']
              .filter(key => node.hasAttribute(key)).map(key => [key, node.getAttribute(key)])) })),
        resize: card._resize ? { delta: card._resize.delta, preview: card._resize.preview,
          liveLabels: card._resize.liveLabels, roomIds: card._resize.plan?.roomIds } : null };
    };
    const events = [], listener = event => { if (event.key === 'Tab') events.push(event); };
    const baseline = JSON.stringify(read()), writeChain = card._writeChain, resize = card._resize;
    // Menu invocation may remove the focused menuitem. Normalize only the
    // starting focus; the ordinary trusted Tab roundtrip and unchanged state
    // below still decide the captured ring and protect the entire live preview.
    tab.focus({ preventScroll: true });
    if (deepActive() !== tab) throw Error('golden Plan keyboard owner could not receive focus');
    document.addEventListener('keydown', listener, true);
    return { card, tab, root, deepActive, read, baseline, writeChain, resize, events, listener };
  }, { space: scenario.space, tool: scenario.safeResizePreview ? 'resize' : 'select' });
  try {
    await page.keyboard.press('Shift+Tab');
    if (!(await guard.evaluate(state => state.deepActive() !== state.tab)))
      throw Error(`golden Plan Shift+Tab did not leave its actual tab: ${scenario.id}`);
    await page.keyboard.press('Tab');
    await page.evaluate(async () => {
      await window.__goldenCard.updateComplete;
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    });
    return await guard.evaluate((state, id) => {
      if (window.__goldenCard !== state.card || state.deepActive() !== state.tab
          || !state.tab.matches(':focus-visible')) throw Error(`golden Plan keyboard focus did not return: ${id}`);
      const keys = state.events.map(event => ({ trusted: event.isTrusted, shift: event.shiftKey,
        defaultPrevented: event.defaultPrevented }));
      if (keys.length !== 2 || !keys[0].shift || keys[1].shift
          || keys.some(event => !event.trusted || event.defaultPrevented))
        throw Error(`golden Plan keyboard input was not ordinary navigation: ${id}`);
      if (state.card._writeChain !== state.writeChain || state.card._resize !== state.resize
          || JSON.stringify(state.read()) !== state.baseline)
        throw Error(`golden Plan keyboard prep changed persistence, preview or geometry: ${id}`);
      return { precondition: 'native Shift+Tab then Tab', focusVisible: true,
        mode: state.card._mode, space: state.card._space, tool: state.card._tool,
        persistenceAndGeometryUnchanged: true, trustedTabEvents: keys };
    }, scenario.id);
  } finally {
    await guard.evaluate(state => document.removeEventListener('keydown', state.listener, true));
    await guard.dispose();
  }
}

async function prepareContextMenu1608(page, scenario) {
  const root = page.locator('houseplan-card');
  const device = scenario.mode === 'devices';
  const source = root.locator(device ? '.dev[data-id="ui1051-lamp"] .device-core'
    : '.decorlayer [data-id="ui-rect"]').first();
  await source.click({ button: 'right' });
  const menu = root.locator(`[data-hp="${device ? 'device' : 'decor'}-context-menu"]:not([inert])`);
  const rows = menu.locator('button');
  await rows.first().waitFor();
  const getRows = () => rows.evaluateAll(buttons => buttons.map(button => {
    const style = getComputedStyle(button), bounds = button.getBoundingClientRect();
    return { color: style.color, background: style.backgroundColor,
      top: style.borderTop, shadow: style.boxShadow, width: bounds.width, height: bounds.height };
  }));
  const idle = await getRows();
  if (idle.length < 3 || idle[0].top === idle[1].top) throw Error('Expected an accented menu separator');
  const index = scenario.menu1608 === 'hover-middle' ? 1 : 0;
  const row = rows.nth(index);
  const active = await row.getAttribute('disabled') === null;
  if (!active) throw Error('Expected an available context menu command');
  await row.hover();
  await page.waitForFunction(({ device, index, background }) => {
    const button = window.__goldenCard.renderRoot.querySelector(
      `[data-hp="${device ? 'device' : 'decor'}-context-menu"]:not([inert])`).querySelectorAll('button')[index];
    return button.matches(':hover') && getComputedStyle(button).backgroundColor !== background;
  }, { device, index, background: idle[index].background });
  const hover = await getRows();
  const geometry = row => JSON.stringify([row.width, row.height, row.top, row.color, row.shadow]);
  if (!hover.every((item, i) => geometry(item) === geometry(idle[i])
      && (item.background !== idle[i].background) === (i === index))) throw Error('Hover must change only the row background');
  if (scenario.menu1608 === 'idle') {
    await page.mouse.move(0, 0);
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(({ device, background }) => {
      const r = window.__goldenCard.renderRoot;
      const button = r.activeElement;
      return button?.closest(`[data-hp="${device ? 'device' : 'decor'}-context-menu"]`)
        && getComputedStyle(button).backgroundColor !== background;
    }, { device, background: idle[1].background });
    const focused = await getRows();
    if (!focused.every((item, i) => geometry(item) === geometry(idle[i])))
      throw Error('Keyboard focus must preserve menu geometry and text');
    await page.keyboard.press('Escape');
    await source.click({ button: 'right' });
    await rows.first().waitFor();
    await page.mouse.move(0, 0);
  }
  return { source: scenario.mode, state: scenario.menu1608, items: idle.length };
}

export async function prepareGoldenScenario(page, scenario, customizeFixture) {
  await stableEnvironment(page, scenario);
  await page.addScriptTag({ content: `window.__hpTestSurfaceReady=${testSurfaceReady.toString()};window.__hpRenderedIsoReady=${renderedIsoReady.toString()};window.__hpRaisedIsoOverlaysReady=${raisedIsoOverlaysReady.toString()};` });
  {
    // Default capture entry is pointer input, independent of the preceding
    // scene's Tab history. Explicit keyboard/device-focus scenes establish
    // their own trusted precondition later; their rings remain observable.
    // Reset UA modality with trusted input
    // on a disposable harness button, not CSS suppressing product focus paint.
    await page.evaluate(() => {
      // Retire the previous fixture first, just as the setup below does.
      // Its native top-layer modal must not intercept the neutral click.
      window.__goldenPanel?.remove?.();window.__goldenCard?.remove?.();
      window.__goldenEditor?.remove?.();window.__card?.remove?.();
      const button=document.createElement('button');button.id='hp-golden-pointer-entry';
      button.style.cssText='position:fixed;left:0;top:0;width:2px;height:2px;padding:0;border:0;z-index:2147483647';
      button.textContent='Pointer entry';document.body.append(button);
    });
    try { await page.locator('#hp-golden-pointer-entry').click(); }
    finally { await page.evaluate(() => document.getElementById('hp-golden-pointer-entry')?.remove()); }
  }
  // Scenarios share one Playwright page, including its pointer position. A
  // scenario that deliberately hovers a marker must not leave the next one
  // capturing an unrelated room hover at the same viewport coordinates.
  await page.mouse.move(0, 0);
  const sourceFixture = prepareGoldenFixture(scenario);
  customizeFixture?.(sourceFixture, scenario);
  const optimizeFixture = scenario.dialog === 'optimize-preflight' || scenario.dialog === 'optimize-orphan-references';
  // Maintenance requires saved graph authority (#1975), not just current View coordinates.
  const authoredFixture = optimizeFixture
    ? { ...sourceFixture, config: currentGraphFixture(sourceFixture.config) } : sourceFixture;
  // The scenario definitions and probe points still describe their original
  // source frames. Publish the equivalent current pair from the mock server,
  // rather than bypassing editor admission or multiplying persisted cm fields.
  const fixture = await currentCoordinateFixture(authoredFixture);
  if (scenario.dialog === 'optimize-orphan-references') {
    // The projected View intentionally cannot assign a physical scale to
    // missing floors. Plant the authored orphan records in the mock current
    // backend, where the maintenance command must still be able to report them.
    const floorIds = new Set(fixture.config.spaces.map(space => space.id));
    for (const [id, position] of Object.entries(sourceFixture.layout)) {
      if (position.s && !floorIds.has(position.s)) fixture.layout[id] = structuredClone(position);
    }
  }
  if (fixture.historyMaterial) {
    // History returns the same saved route as config/get; its native path is
    // still expressed in robot map coordinates.
    const saved = fixture.historyMaterial.route;
    const route = fixture.config.markers.flatMap(marker => marker.vacuum?.map_routes || [])
      .find(row => row.id === saved.id && row.source === saved.source && row.space === saved.space);
    if (!route) throw new Error('Golden vacuum history has no matching stored route');
    fixture.historyMaterial = { ...fixture.historyMaterial, route };
  }

  if (scenario.headerSpaces) {
    const active = fixture.config.spaces.find(space => space.id === scenario.space);
    if (!active) throw new Error(`header-space fixture has no active space: ${scenario.id}`);
    active.title = scenario.headerSpaces.title;
  }

  const result = await page.evaluate(async ({ fixture, scenario, cardVersion, attemptKey }) => {
    // #512: the displayed version is pinned before any card is created.
    window.__HP_VERSION_OVERRIDE__ = cardVersion;
    const wait = (ms) => new Promise((done) => setTimeout(done, ms));
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const until = async (predicate, timeout = 10000) => {
      const started = performance.now();
      while (!predicate()) {
        if (performance.now() - started > timeout) throw new Error(`golden scenario timed out: ${scenario.id}`);
        await wait(15);
      }
    };
    const settleMode = async (card, expected = card._floorPendingMode?.mode || card._mode) => {
      // A Lit update may now show passive L1 while the real mode command is
      // queued behind floor preparation. Wait for the requested user surface,
      // not merely for the absence of an animation that has not started yet.
      const describe = () => ({ expected, mode:card._mode, space:card._space,
        floorPending:card._floorPendingMode && { mode:card._floorPendingMode.mode,
          warm:card._floorPendingMode.warm,resume:!!card._floorPendingMode.resume },
        floorPendingWork:card._floorPreparation?.pending, loadOk:card._loadOk, booting:card._booting,
        warmVp:card._warmVp && { space:card._warmVp.space,mode:card._warmVp.mode,projection:card._warmVp.projection },
        warmViewportPending:card._warmViewportPending,warmModeRequest:card._warmModeRequest,
        editorModeRequest:card._editorModeRequest,canEdit:card._canEdit,editorRuntime:!!card._editorRuntime,
        stageClasses:card.renderRoot.querySelector('.stage')?.className });
      const initial = describe();
      try {
        await until(() => window.__hpTestSurfaceReady(card, expected,
          scenario.emptyPlan === true || !!scenario.firstSpace));
      } catch (error) {
        throw new Error(`${error.message}; mode state ${JSON.stringify({ initial,current:describe() })}`);
      }
      await card.updateComplete;
      await frame();
    };
    /**
     * #718 AC8: Space lighting grows a status line under the moon switch once
     * the lazy moon chunk judged the opening. Wait for it, so the frame does
     * not depend on the chunk's timing; at phone width it wraps, it never
     * scrolls the dialog sideways.
     */
    const moonStatusSettled = async (card) => {
      await until(() => !!card.renderRoot.querySelector('hp-dialog [data-moon-status]'));
      await card.updateComplete;
      await frame();
      const dialog = card.renderRoot.querySelector('hp-dialog');
      const body = dialog?.querySelector('.body');
      if (innerWidth <= 390 && (!dialog || dialog.scrollWidth > dialog.clientWidth + 1
          || (body && body.scrollWidth > body.clientWidth + 1))) {
        throw new Error(`golden space-settings dialog overflows horizontally: ${scenario.id}`);
      }
    };
    const settleCamera = async (card) => {
      await until(() => !card._cameraTransition?.active, 1500);
      await card.updateComplete;
      await frame();
    };
    const ensureIsoRuntime = async (card) => {
      if (typeof card._ensureIsoSceneRuntime !== 'function'
          || !(await card._ensureIsoSceneRuntime())) {
        throw new Error(`golden isometric runtime failed to load: ${scenario.id}`);
      }
      await card.updateComplete;
      await frame();
    };
    window.__goldenPanel?.remove?.();
    window.__goldenCard?.remove?.();
    window.__goldenEditor?.remove?.();
    window.__card?.remove?.();
    window.__goldenPanel = null;
    document.getElementById('golden-pdf-page')?.remove();
    // Independent scenes must not inherit an editor/dialog from the previous
    // scene's in-memory warm owner. Reset only here, never inside mount(): a
    // scenario's deliberate warmRemount must still claim its own first mount.
    customElements.get('houseplan-card')?._warmBootReset?.();
    localStorage.clear();
    const scenarioPath = scenario.panelHost ? scenario.panelKioskUrl || '/houseplan' : '/demo.html';
    history.replaceState(null, '', scenarioPath);
    const host = document.getElementById('host');
    const cardConfig = {
      type: 'custom:houseplan-card', title: `Golden ${scenario.id}`,
      icon_size: Number.isFinite(scenario.iconSize) ? scenario.iconSize : 3.4,
      language: scenario.language || 'en',
      ...(scenario.kiosk ? { kiosk: true } : {}),
      ...(scenario.rotation !== undefined ? { rotation: scenario.rotation } : {}),
    };
    let decorStyleRevision=1;
    const hassFor = () => ({
      language: scenario.language || 'en', locale: { language: scenario.language || 'en' },
      ...(scenario.stage3Golden
        ? { themes: { darkMode: scenario.theme === 'dark' } }
        : {}),
      user: {
        id: 'golden', name: 'Golden fixture',
        is_admin: scenario.userIsAdmin ?? scenario.canWrite !== false,
      },
      devices: fixture.devices || {}, entities: fixture.entities || {},
      areas: fixture.areas || {}, states: fixture.states || {},
      floors: {
        one: { floor_id: 'one', name: 'One', level: 0 },
        two: { floor_id: 'two', name: 'Two', level: 1 },
        three: { floor_id: 'three', name: 'Three', level: 2 },
      },
      callWS: async (message) => {
        if((scenario.decorGroupStyle||scenario.resizeJunction)&&message.type==='houseplan/config/set'){
          if(scenario.resizeJunction)(window.__resizeJunctionWrites||=[]).push(structuredClone(message));
          fixture.config=structuredClone(message.config);return {ok:true,rev:++decorStyleRevision};
        }
        if (message.type === 'zha/devices' && fixture.zhaDevices) return structuredClone(fixture.zhaDevices);
        // Previews are inline pictures; fetchWithAuth below serves the models under their own paths.
        if (fixture.furnitureCatalog && message.type === 'houseplan/content/sign')
          return { urls: Object.fromEntries(message.paths.map(path => [path, path.endsWith('.webp') ? fixture.furnitureCatalog.preview : path])) };
        if (message.type === 'houseplan/config/get' && scenario.firstSpace === 'no-storage') throw Error('Integration unavailable');
        if (message.type === 'houseplan/config/get') return {
          config: structuredClone(fixture.config), rev: (scenario.decorGroupStyle||scenario.resizeJunction)?decorStyleRevision:1,
          can_write: scenario.canWrite !== false,
          // Match the current server's public graph capabilities, including
          // fixtures that exercise native editor actions after the read.
          plan_graph_api: 1, graph_change_api: 2, opening_features_api: 1, coordinate_api: 1,
          ...(scenario.firstSpace === 'empty' ? { agent_floor_api: 1, agent_floor_enabled: false } : {}),
          ...(scenario.approvedUi === 'summary' ? { summary_panel_api: 1 } : {}),
          ...(scenario.nodeMenuTool ? { wall_node_move_api: 1, wall_node_delete_api: 1 } : {}),
          ...(scenario.vacuumHistory?{vacuum_history_api:1}:{}),
          ...((scenario.externalScreens || scenario.deviceContactResize)
            ? { external_screens_api: scenario.externalScreens ? 3 : 2, summary_panel_api: 1 } : {}),
          ...(scenario.directLqi ? { zigbee_lqi_api: 1 } : {}),
          ...(fixture.furnitureCatalog ? { light_models_api: 1, model_assets_api: 1 } : {}),
          ...(Object.prototype.hasOwnProperty.call(scenario, 'integrationVersion')
            ? { integration_version: scenario.integrationVersion } : {}),
        };
        if (message.type === 'houseplan/layout/get')
          return { layout: structuredClone(fixture.layout || {}), rev: 1 };
        if (scenario.vacuumHistory&&message.type==='houseplan/vacuum/history/list')return fixture.historyCatalog;
        if (scenario.vacuumHistory&&message.type==='houseplan/vacuum/history/get')return {
          ...fixture.historyMaterial,...fixture.historyCatalog.records.find(row=>row.id===message.record_id)};
        if (scenario.vacuumHistory&&message.type==='houseplan/trail/get')return {trail_format:2,trails:fixture.historyTrails,
          vacuum_history_epochs:{default:fixture.historyCatalog.epoch,markers:{}}};
        if (message.type === 'houseplan/trail/get') return scenario.vacuumTrail ? {
          trail_format: 2,
          trails: { 'golden-vacuum-trail': {
            current: {
              map_id: 'golden-trail', started: 2, ended: null, path_format: 2,
              paths: structuredClone(scenario.vacuumTrail.current),
              quality: { source: 'native', reason: scenario.vacuumRetained ? 'coordinates_unverified' : 'ok' },
              ...(scenario.vacuumLive ? {live_tail:{version:1,epoch:'golden-current-task',
                waiting:!!scenario.vacuumPending,limited:false,
                paths:[[[520,420,1000],[850,420,2000],[850,760,3000]]]},
                quality:{source:'native',reason:scenario.vacuumPending?'run_unverified':'ok',
                  raw_points:scenario.vacuumPending?0:4,stored_points:scenario.vacuumPending?0:4}} : {}),
              ...(scenario.vacuumRetained ? { received_at: 100 } : {}), final_status: 'unconfirmed',
            },
            previous: {
              map_id: 'golden-trail', started: 1, ended: 2, path_format: 2,
              paths: [structuredClone(scenario.vacuumTrail.previous)],
              quality: { source: 'native', reason: 'ok' },
              points: structuredClone(scenario.vacuumTrail.previous),
            },
          } },
        } : { trails: {} };
        if (message.type === 'config/device_registry/list') return Object.values(fixture.devices || {});
        if (message.type === 'config/entity_registry/list') return Object.values(fixture.entities || {});
        if (message.type === 'config_entries/get')
          return [{ entry_id: 'golden_entry', domain: 'houseplan_golden', title: 'Golden fixture' }];
        if (message.type === 'manifest/list')
          return [{ domain: 'houseplan_golden', name: 'House Plan Golden' }];
        return { ok: true };
      },
      callService: async () => undefined,
      ...(fixture.furnitureCatalog ? { fetchWithAuth: async path => path.startsWith('/api/houseplan/furniture/catalog')
        ? Response.json({ automatic: true, loading: false, error: null, manifest: fixture.furnitureCatalog.manifest,
          reference: { format: 1, version: fixture.furnitureCatalog.manifest.version, sha256: 'c'.repeat(64) } })
        : path.includes('.glb') ? new Response(Uint8Array.from(fixture.furnitureCatalog.glb), { headers: { 'Content-Type': 'model/gltf-binary' } })
          : new Response('', { status: 404 }) } : {}),
      connection: {
        subscribeEvents: async () => () => undefined,
        subscribeMessage: async (callback, message) => {
          if (scenario.directLqi && message.type === 'houseplan/zigbee_lqi/subscribe') callback({
            kind: 'reset', session_id: 'golden-direct-lqi', revision: 1,
            devices: Object.fromEntries(Object.entries(scenario.directLqi).map(([id, lqi]) => [id,
              { lqi, available: true, provider: 'z2m', observed_at: 123, measurement_at: null }])),
          });
          return () => undefined;
        },
      },
      localize: () => null,
      formatEntityState: (state) => state.state,
      config: {
        unit_system: { length: 'km' },
        ...(scenario.vacuumHistory?{time_zone:scenario.vacuumHistory==='dst'?'Europe/Berlin':'Europe/Moscow'}:{}),
        ...(scenario.moon ? { latitude: scenario.moon.latitude, longitude: scenario.moon.longitude } : {}),
      },
    });
    const mount = async () => {
      let card;
      if (scenario.panelHost) {
        await import('/assets/houseplan-panel.js');
        await customElements.whenDefined('houseplan-panel');
        const panel = document.createElement('houseplan-panel');
        panel.narrow = scenario.narrow ?? scenario.viewport.width <= 600;
        panel.route = { prefix: '/houseplan', path: location.pathname.slice('/houseplan'.length) };
        panel.panel = { component_name: 'houseplan-panel' };
        host.replaceChildren(panel);
        panel.hass = hassFor();
        await until(() => !!panel.shadowRoot?.querySelector('houseplan-card'));
        card = panel.shadowRoot.querySelector('houseplan-card');
        window.__goldenPanel = panel;
      } else {
        card = document.createElement('houseplan-card');
        card.setConfig(cardConfig);
        host.replaceChildren(card);
        card.hass = hassFor();
      }
      await until(() => (scenario.firstSpace === 'no-storage' ? !card._booting && !card._serverStorage : card._loadOk)
        && card._model?.length === fixture.config.spaces.length);
      await card.updateComplete;
      const expectedDevices = Object.keys(fixture.devices || {}).length;
      if (expectedDevices && !scenario.emptyPlan)
        await until(() => card._devices?.length >= expectedDevices);
      await until(() => card._booting === false);
      if (fixture.config.spaces.length) await settleMode(card);
      // #474: designer furniture artwork is a lazy chunk. The boot gate holds
      // the veil until it settles, so by now every piece of the active space
      // must be drawn; a fallback here is red, not a silently empty frame
      // (the same rule as ensureIsoRuntime: golden never accepts a degraded
      // surface as the baseline).
      const activeDecor = fixture.config.spaces.find((space) => space.id === card._space)?.decor || [];
      const furnitureIds = activeDecor.filter((shape) => shape.kind === 'furniture').map(shape => shape.id);
      const expectedFurniture = furnitureIds.length;
      // Catalog lamps have a readiness check of their own in light-models.mjs.
      if (expectedFurniture && !fixture.furnitureCatalog) {
        await card.updateComplete;
        const root = card.shadowRoot || card.renderRoot;
        let drawn = root.querySelectorAll('[data-kind="furniture"]').length;
        if (!drawn && scenario.projection === 'iso' && !scenario.stage3Golden?.noBorders) {
          await until(() => root.querySelector('canvas[data-hp-plan-3d-ready]'));
          const meshes = card._plan3dHost?.world.furniture.children.filter(
            mesh => mesh.geometry.getAttribute('position').count > 0) ?? [];
          drawn = furnitureIds.filter(id => meshes.some(mesh => mesh.name.startsWith(`furniture:${id}:`))).length;
        }
        if (drawn < expectedFurniture) {
          throw new Error(`golden furniture artwork missing: ${scenario.id} (${drawn}/${expectedFurniture})`);
        }
      }
      if (scenario.projection === 'iso' || scenario.stage3Golden) {
        await ensureIsoRuntime(card);
      }
      // Golden scenarios intentionally call internal editor commands directly.
      // Preload the lazy runtime for that legacy harness contract; cold-View
      // loading and retry semantics are covered by smoke_lazy_editor_chunk.
      if (scenario.preloadEditorRuntime !== false && !(await card._ensureEditorRuntime())) {
        throw new Error(`golden editor runtime failed to load: ${scenario.id}`);
      }
      await frame();
      return card;
    };

    let card = await mount();
    let safeResizeCapture;
    let nativeFitCapture;
    if (scenario.warmRemount) {
      card.remove();
      await wait(0);
      card = await mount();
    }
    window.__goldenCard = card;
    if (scenario.space && card._space !== scenario.space) {
      card._pickSpace(scenario.space);
      await card.updateComplete;
      await settleMode(card);
    }
    const sourceScale = fixture.coordinateScales[card._space] ?? 1;
    window.__goldenSourceScale = sourceScale;
    const sourcePoint = ([x, y]) => [x * sourceScale * 1000, y * sourceScale * card._spaceH];
    if (scenario.mode) {
      card._setMode(scenario.mode);
      await card.updateComplete;
      await settleMode(card, scenario.mode);
    }
    if (scenario.fitEditorGeometry) {
      if (card._mode !== 'plan' && card._mode !== 'decor')
        throw new Error(`editor geometry fit requires the Plan or Background editor: ${scenario.id}`);
      // These cases witness geometry/selection, not the View→editor camera
      // handoff. Fit to the editor's settled stage before positioning probes.
      card._fitAll();
      await settleCamera(card);
      await card.updateComplete;
    }
    // Panel has no Lovelace rotation option: set the current space's turn
    // through the same toolbar controls used by the real panel.
    if (scenario.panelHost && scenario.rotation !== undefined) {
      for (let step = 0; step < 4 && card._rotation !== scenario.rotation; step++) {
        const previous = card._rotation;
        const direction = (scenario.rotation - previous + 360) % 360 > 180 ? 'left' : 'right';
        const button = card.renderRoot.querySelector(`[data-hp="rotate-${direction}"]`);
        if (!button || button.disabled) throw Error(`golden panel rotation control unavailable: ${scenario.id}`);
        button.click();
        await until(() => card._rotation !== previous && !card._rotationMotion.running, 1500);
        await settleCamera(card);
      }
      if (card._rotation !== scenario.rotation) throw Error(`golden panel rotation did not settle: ${scenario.id}`);
    }
    if (Object.prototype.hasOwnProperty.call(scenario, 'integrationVersion')) {
      const target = String(scenario.integrationVersion || '').trim();
      await until(() => card._versionRecovery?.relation?.kind === 'mismatch'
        && card.renderRoot.querySelector('.version-recovery'));
      const notice = card._versionRecovery.banner;
      const rendered = card.renderRoot.querySelector('.version-recovery');
      if (!target || notice?.backend !== target
          || rendered?.getAttribute('data-version-recovery-target') !== target) {
        throw new Error(`golden version notice target mismatch: ${scenario.id}`);
      }
      if (scenario.versionRecoveryAttempted
          && sessionStorage.getItem(attemptKey) !== target) {
        throw new Error(`golden kiosk attempted target missing: ${scenario.id}`);
      }
    }
    // #304: the two existing hidden-wall golden scenes also guard the static
    // architectural overlay in every Plan tool. Finish in draw so the reviewed
    // pixels stay stable; a missing/changed tool projection fails before capture.
    if (scenario.hiddenWallDiagnostics) {
      const tools = [
        'select', 'draw', 'column', 'merge', 'split', 'resize',
        'opening', 'boundary', 'wallthick', 'delroom',
      ];
      const snapshot = () => {
        const overlay = card.renderRoot.querySelector('[data-hp="plan-snap-overlay"]');
        if (!overlay || overlay.getAttribute('pointer-events') !== 'none') return null;
        return JSON.stringify({
          lines: [...overlay.querySelectorAll('.plan-snap-line')].map((line) => [
            line.getAttribute('data-key'), line.getAttribute('x1'), line.getAttribute('y1'),
            line.getAttribute('x2'), line.getAttribute('y2'),
          ]),
          endpoints: [...overlay.querySelectorAll('.plan-snap-node[data-kind="endpoint"]')]
            .map((node) => [node.getAttribute('data-key'), node.getAttribute('cx'), node.getAttribute('cy')]),
        });
      };
      let expected = null;
      for (const tool of tools) {
        card._tool = tool;
        card._clearPlanSnapHover();
        card.requestUpdate();
        await card.updateComplete;
        const current = snapshot();
        if (expected == null) expected = current;
        if (!current || current !== expected) {
          throw new Error(`golden plan-axis parity failed for ${tool}: ${scenario.id}`);
        }
      }
      card._tool = 'draw';
      card.requestUpdate();
      await card.updateComplete;
      await frame();
    }
    if (scenario.wallUnionIsolation) {
      const result = card._wallUnionGeometry?.();
      const paths = [...card.renderRoot.querySelectorAll('[data-hp="wall"]')];
      // The #278 fixture records a historical near-lattice shell failure.
      // #291 canonicalizes mounted input; #834 also repairs the raw computed
      // shell operands. Fault-injected units separately exercise isolation;
      // this integration frame must retain the same complete masonry.
      if (result?.status !== 'ok' || result.paths?.length !== 1
          || paths.length !== 1
          || new Set(paths.map((path) => path.dataset.component)).size !== 1) {
        throw new Error(`golden wall-union isolation contract failed: ${scenario.id}; `
          + `status=${result?.status || 'missing'}; geometryPaths=${result?.paths?.length ?? 'missing'}; `
          + `domPaths=${paths.length}; domComponents=${new Set(paths.map((path) => path.dataset.component)).size}`);
      }
    }
    if (scenario.multiWallJunction) {
      const { node, retainedOverlapProbe, enclosedHoles } = scenario.multiWallJunction;
      const wall = card.renderRoot.querySelector('[data-hp="wall"]');
      const at = (point) => new DOMPoint(...sourcePoint(point));
      if (!wall?.isPointInFill?.(at(node))
          || !wall.isPointInFill(at(retainedOverlapProbe))) {
        throw new Error(`golden multi-wall bevel contract failed: ${scenario.id}`);
      }
      // A pixel threshold missed the reported triangles because they occupy a
      // tiny fraction of the whole screenshot. Inventory empty components in
      // a local window instead: flood-fill from its edge marks real room/floor
      // background, and every remaining component is an enclosed wall hole.
      const SPAN = 0.02;
      const STEP = 0.0002;
      const side = Math.round((SPAN * 2) / STEP) + 1;
      const empty = new Uint8Array(side * side);
      for (let iy = 0; iy < side; iy++) {
        for (let ix = 0; ix < side; ix++) {
          const point = [node[0] - SPAN + ix * STEP, node[1] - SPAN + iy * STEP];
          if (!wall.isPointInFill(at(point))) empty[iy * side + ix] = 1;
        }
      }
      const seen = new Uint8Array(side * side);
      const stack = [];
      const push = (ix, iy) => {
        if (ix < 0 || iy < 0 || ix >= side || iy >= side) return;
        const index = iy * side + ix;
        if (seen[index] || !empty[index]) return;
        seen[index] = 1;
        stack.push(index);
      };
      for (let index = 0; index < side; index++) {
        push(index, 0); push(index, side - 1);
        push(0, index); push(side - 1, index);
      }
      while (stack.length) {
        const index = stack.pop();
        const ix = index % side, iy = (index - ix) / side;
        push(ix + 1, iy); push(ix - 1, iy); push(ix, iy + 1); push(ix, iy - 1);
      }
      let holes = 0;
      for (let start = 0; start < empty.length; start++) {
        if (!empty[start] || seen[start]) continue;
        let size = 0;
        seen[start] = 1;
        stack.push(start);
        while (stack.length) {
          const index = stack.pop();
          size++;
          const ix = index % side, iy = (index - ix) / side;
          push(ix + 1, iy); push(ix - 1, iy); push(ix, iy + 1); push(ix, iy - 1);
        }
        if (size >= 2) holes++;
      }
      if (holes !== enclosedHoles) {
        throw new Error(`golden enclosed-hole inventory failed: ${scenario.id}`
          + ` — expected ${enclosedHoles}, found ${holes}`);
      }
    }
    if (scenario.orthogonalStripContainment) {
      const { minSamples } = scenario.orthogonalStripContainment;
      const space = card._renderCfg?.spaces?.find((item) => item.id === scenario.space);
      const wall = card.renderRoot.querySelector('[data-hp="wall"]');
      const papers = [...card.renderRoot.querySelectorAll('.hp-paper')];
      const close = (a, b, epsilon = 1e-7) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= epsilon;
      const onSegment = (point, a, b) => {
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const length2 = dx * dx + dy * dy;
        if (!(length2 > 0)) return false;
        const t = ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / length2;
        const projected = [a[0] + dx * t, a[1] + dy * t];
        return t >= -1e-7 && t <= 1 + 1e-7 && close(point, projected, 1e-6);
      };
      const samples = [];
      for (const sourceNode of space.nodes || []) {
        // The extra nodes are the fixture's independent witness, not a
        // persisted wall coordinate field handled by the view adapter.
        const node = sourceNode.map(value => value * sourceScale);
        const rays = [];
        for (const stored of space.walls || []) {
          if (!onSegment(node, stored.a, stored.b)) continue;
          const half = ((stored.cm / space.cell_cm) * (1000 / 240)) / 2;
          for (const endpoint of [stored.a, stored.b]) {
            const dx = (endpoint[0] - node[0]) * 1000;
            const dy = (endpoint[1] - node[1]) * 1000;
            const length = Math.hypot(dx, dy);
            if (length <= 1e-5) continue;
            rays.push({ u: [dx / length, dy / length], length, half });
          }
        }
        const protectedRays = rays.filter((ray, index) => rays.some((other, otherIndex) =>
          index !== otherIndex
          && Math.abs(ray.u[0] * other.u[0] + ray.u[1] * other.u[1]) <= 1e-9));
        const maxHalf = Math.max(0, ...protectedRays.map((ray) => ray.half));
        const radius = maxHalf * 4;
        for (const ray of protectedRays) {
          const n = [-ray.u[1], ray.u[0]];
          const tLimit = Math.min(ray.length, radius);
          const tStep = Math.max(ray.half / 5, 0.25);
          const sStep = Math.max(ray.half / 5, 0.25);
          for (let t = tStep / 2; t < tLimit - tStep / 4; t += tStep) {
            for (let s = -ray.half + sStep / 2; s < ray.half - sStep / 4; s += sStep) {
              samples.push([
                node[0] * 1000 + ray.u[0] * t + n[0] * s,
                node[1] * 1000 + ray.u[1] * t + n[1] * s,
              ]);
            }
          }
        }
      }
      const misses = samples.filter((point) => {
        const probe = new DOMPoint(point[0], point[1]);
        return !wall?.isPointInFill?.(probe)
          || !papers.some((paper) => paper.isPointInFill?.(probe));
      });
      if (samples.length < minSamples || misses.length) {
        throw new Error(`golden orthogonal-strip containment failed: ${scenario.id}`
          + ` — ${misses.length}/${samples.length} protected samples missing`);
      }
    }
    if (scenario.retainedWedgeProbe) {
      const point = new DOMPoint(...sourcePoint(scenario.retainedWedgeProbe));
      const wall = card.renderRoot.querySelector('[data-hp="wall"]');
      const papers = [...card.renderRoot.querySelectorAll('.hp-paper')];
      if (!wall?.isPointInFill?.(point)
          || !papers.some((paper) => paper.isPointInFill?.(point))) {
        throw new Error(`golden retained T-junction wedge contract failed: ${scenario.id}`);
      }
      for (const absent of scenario.absentWallProbes || []) {
        const absentPoint = new DOMPoint(...sourcePoint(absent));
        if (wall?.isPointInFill?.(absentPoint)) {
          throw new Error(`golden finite multi-wall ray contract failed: ${scenario.id}`);
        }
      }
    }
    if (scenario.wallKeyRoundtrip) {
      const { node, incidentArm } = scenario.wallKeyRoundtrip;
      const wall = card.renderRoot.querySelector('[data-hp="wall"]');
      const at = (point) => new DOMPoint(...sourcePoint(point));
      if (!wall?.isPointInFill?.(at(node)) || !wall.isPointInFill(at(incidentArm))) {
        throw new Error(`golden wall-key round-trip contract failed: ${scenario.id}`);
      }
    }
    if (scenario.roomLabelParity) {
      const labels = [...card.renderRoot.querySelectorAll('.roomlabel')];
      if (labels.length !== 2
          || labels.some((label) => !label.querySelector('.rlgo') || !label.querySelector('.rlmetrics'))
          || labels.some((label) => !label.querySelector('.rlmetrics')?.textContent?.trim())) {
        throw new Error(`golden room-label parity core is incomplete: ${scenario.id}`);
      }
    }
    if (scenario.roomCo2) {
      const metrics = [...card.renderRoot.querySelectorAll('.rlm:has(ha-icon[icon="mdi:molecule-co2"])')];
      if (metrics.map(node => node.textContent.trim()).sort().join('|') !== '1234 ppm|850 ppm')
        throw new Error(`golden room CO2 readings missing: ${scenario.id}`);
      if ([...card.renderRoot.querySelectorAll('.rlmetrics')].some(row => row.querySelectorAll('.rlm').length !== 5))
        throw new Error(`golden room CO2 five-metric row missing: ${scenario.id}`);
    }
    if (scenario.projection === 'iso') {
      await ensureIsoRuntime(card);
      await card.updateComplete;
      await frame();
      if (scenario.stage3Golden?.noBorders && card._desiredProjection === 'flat') {
        // Current 3D explicitly falls back to Flat when walls are disabled.
        // Keep the same scene/registry slot and prove the safe fallback.
        await until(() => card._renderProjection === 'flat');
        if (card._spaceDisplayForRender().showBorders || card.renderRoot.querySelector('canvas[data-hp-plan-3d]'))
          throw new Error(`no-borders view retained 3D paint: ${scenario.id}`);
      } else {
        if (card._effectiveProjection?.() !== 'iso') {
          throw new Error(`isometric golden rendered Flat: ${scenario.id}`);
        }
        await until(() => card._renderProjection === 'iso');
        if (!scenario.stage3Golden?.noBorders) await until(() => window.__hpRenderedIsoReady(card));
      }
    }
    if (scenario.stage3Golden) {
      const contract = scenario.stage3Golden;
      const expectedDark = scenario.theme === 'dark';
      const renderedStage = card.renderRoot.querySelector('.stage');
      const flatFallback = contract.noBorders && card._renderProjection === 'flat';
      if (card.hass?.themes?.darkMode !== expectedDark
          || !renderedStage || !flatFallback && !renderedStage.classList.contains(expectedDark ? 'theme-dark' : 'theme-light')) {
        throw new Error(`Stage 4 golden did not use HA darkMode: ${scenario.id}`);
      }
      const raisedRoots = [...card.renderRoot.querySelectorAll(
        '[data-hp-iso-overlay-kind][data-hp-iso-floor][data-hp-iso-visual]',
      )];
      const raisedKinds = new Set(raisedRoots.map((root) =>
        root.getAttribute('data-hp-iso-overlay-kind')).filter(Boolean));
      const raisedSvg = card.renderRoot.querySelector('[data-hp="iso-raised-overlays"]');
      if (contract.noBorders) {
        if (raisedRoots.length || raisedSvg
            || card.renderRoot.querySelector('[data-hp-iso-raised="true"]')) {
          throw new Error(`Stage 4 no-borders golden retained low overlays: ${scenario.id}`);
        }
      } else {
        const missing = (contract.requiredKinds || []).filter((kind) => !raisedKinds.has(kind));
        if (missing.length) {
          throw new Error(`Stage 4 golden is missing low-overlay kinds ${missing.join(',')}: ${scenario.id}`);
        }
        if (!raisedRoots.length
            || raisedRoots.some((root) => root.getAttribute('data-hp-iso-raised') !== 'true')) {
          throw new Error(`Stage 4 golden lost the corrected low visual plane: ${scenario.id}`);
        }
        if (contract.requireOneRise && !window.__hpRaisedIsoOverlaysReady(card))
          throw new Error(`Stage 4 golden lost the shared 140 cm wall-cut plane (#1474): ${scenario.id}`);
      }
      const materialDefs = card.renderRoot.querySelectorAll('[data-hp-iso-material-def]').length;
      const volume = card.renderRoot.querySelector('canvas[data-hp-plan-3d-ready]') && card._plan3dPresentation?.world;
      if (contract.requireMaterialDefs && volume) {
        const walls = card._plan3dHost?.world.structure.children;
        if (!walls?.some((mesh, i) => i > 0 && mesh.geometry?.getAttribute('position')?.count > 0))
          throw new Error(`3D golden lost native masonry surfaces: ${scenario.id}`);
      } else if (contract.requireMaterialDefs
          && (!(materialDefs > 0) || materialDefs > contract.maxMaterialDefs)) {
        throw new Error(`Stage 4 golden material definitions ${materialDefs} are outside 1..${contract.maxMaterialDefs}: ${scenario.id}`);
      }
      if (contract.requireNoMaterialDefs && materialDefs !== 0) {
        throw new Error(`Stage 4 solid fallback retained material definitions: ${scenario.id}`);
      }
      if (scenario.forcedColors && volume) {
        const world = card._plan3dHost.world, [floor, ...walls] = world.structure.children;
        const luma = color => .2126 * color.r + .7152 * color.g + .0722 * color.b;
        const paper = luma(floor.material.color);
        const contrast = color => {
          const ink = luma(color);
          return (Math.max(ink, paper) + .05) / (Math.min(ink, paper) + .05);
        };
        if (!volume.contrastColors || !walls[0] || world.contacts.children.length
          || ![walls[0].material].flat().every(material => contrast(material.color) >= 3))
          throw new Error(`forced colours lost the contrasting WebGL floor/wall boundary: ${scenario.id}`);
      }
      if (contract.requireNoContactLimit && card._deviceContacts.resizeStatus) {
        throw new Error(`Stage 4 material fixture must fit the authored device icons: ${scenario.id}`);
      }
      if (contract.requireNoTetherCues) {
        const tether = card.renderRoot.querySelector('.iso-overlay-tether');
        const paintedFootprint = card.renderRoot.querySelector(
          '.iso-overlay-plate, .iso-overlay-plate-texture, #hp-iso-overlay-texture',
        );
        if (paintedFootprint || tether) {
          throw new Error(`Stage 4 golden retained a debug footprint/tether cue: ${scenario.id}`);
        }
      }
      if (contract.requireNoGrounding
          && card.renderRoot.querySelector('.iso-overlay-ground, #hp-iso-overlay-ground')) {
        throw new Error(`Stage 4 golden retained a per-marker ground cue: ${scenario.id}`);
      }
      if (contract.requireDenseFacets) {
        const facets = {
          value: card.renderRoot.querySelectorAll('.dev .value-badge').length,
          lqi: card.renderRoot.querySelectorAll('.dev .lqi').length,
          new: card.renderRoot.querySelectorAll('.dev .newdot').length,
          pulse: card.renderRoot.querySelectorAll('.dev .device-pulse, .dev .activity-dot').length,
          roomMetrics: card.renderRoot.querySelectorAll('.roomlabel .rlmetrics').length,
        };
        const missing = Object.entries(facets).filter(([, count]) => !(count > 0));
        if (missing.length) {
          throw new Error(`Stage 4 dense golden lacks ${missing.map(([name]) => name).join(',')}: ${scenario.id}`);
        }
      }
      if (contract.openingKinds) {
        const renderedKinds = new Set(volume ? volume.panels.filter(panel => panel.surfaces.length).map(panel => panel.type)
          : [...card.renderRoot.querySelectorAll(
          '[data-hp="iso-openings"] .iso-opening-panel[data-kind]',
        )].map((node) => node.getAttribute('data-kind')).filter(Boolean));
        const missing = contract.openingKinds.filter((kind) => !renderedKinds.has(kind));
        if (missing.length) {
          throw new Error(`Stage 4 opening golden is missing ${missing.join(',')}: ${scenario.id}`);
        }
      }
      if (contract.requirePassage) {
        const passage = card._openingsR?.find(opening => opening.type === 'passage');
        const structural = new Set(['jamb-reveal', 'opening-lintel-side', 'opening-lintel-top',
          'opening-lintel-underside']);
        const surfaces = volume ? volume.physical.openingSurfaces.filter(surface => surface.type === 'passage')
          : [...card.renderRoot.querySelectorAll('[data-hp="iso-openings"] path[data-kind="passage"]')]
            .map(node => ({ kind: node.getAttribute('data-surface'), leaf: node.hasAttribute('data-leaf') }));
        if (!passage || !surfaces.length || surfaces.some(surface => !structural.has(surface.kind) || surface.leaf)
          || volume?.panels.some(panel => panel.type === 'passage')) {
          throw new Error(`Stage 4 passage golden requires masonry without any leaf: ${scenario.id}`);
        }
      }
      if (contract.requireVacuumFloor) {
        await until(() => !!card.renderRoot.querySelector('.vactrail'));
        const vacuumRoots = [...card.renderRoot.querySelectorAll('.vacpuck, .vactrail')];
        if (!vacuumRoots.length || vacuumRoots.some((root) =>
          root.getAttribute('data-hp-iso-raised') === 'true'
          || root.hasAttribute('data-hp-iso-overlay-kind'))) {
          throw new Error(`Stage 4 golden raised a floor-bound vacuum: ${scenario.id}`);
        }
      }
    }
    if (Number.isFinite(scenario.zoom)) {
      const [zx, zy] = Array.isArray(scenario.zoomCenter) ? scenario.zoomCenter : [500, 500];
      // The matrix authors camera centres in the same historical plan space
      // as the fixture. The view API takes both axes in live plan units.
      card._applyView(scenario.zoom, zx * sourceScale, zy * sourceScale);
      card.requestUpdate();
      await card.updateComplete;
    }
    if (scenario.staticHatchSharpness) {
      const root = card.renderRoot;
      const scene = root.querySelector('.plan-svg');
      const view = card._viewOr(card._baseVb());
      const exactViewBox = `${view.x} ${view.y} ${view.w} ${view.h}`;
      const scenes = [...root.querySelectorAll('[data-hp-live-viewbox]')];
      const layers = [...root.querySelectorAll('[data-hp-live-layer="camera"]')];
      const pattern = root.querySelector('defs > pattern#hp-wall-hatch');
      const visibleKinds = new Set([...root.querySelectorAll('.opening[data-kind]')]
        .map((node) => node.getAttribute('data-kind')));
      const modelKinds = new Set((card._openingsR || []).map((opening) => opening.type));
      const settled = scene?.getAttribute('viewBox') === exactViewBox
        && scenes.every((node) => ['', 'none'].includes(getComputedStyle(node).transform))
        && scenes.every((node) => !getComputedStyle(node).willChange
          || getComputedStyle(node).willChange === 'auto')
        && layers.every((node) => ['', 'none'].includes(getComputedStyle(node).transform));
      // #689: the historical pattern at every scale (#685's gradient reverted).
      const hatch = !!pattern && !root.querySelector('linearGradient#hp-wall-hatch');
      const openings = ['door', 'window', 'gate'].every((kind) => visibleKinds.has(kind))
        && modelKinds.has('passage');
      if (!settled || !hatch || !openings
          || Math.abs(card._zoom - scenario.zoom) > 1e-9) {
        throw new Error(`static hatch sharpness contract failed: ${scenario.id}`);
      }
    }
    if (scenario.wallJunctionPreview) {
      const { path, pointer, cms, cm } = scenario.wallJunctionPreview;
      const validPoint = (point) => Array.isArray(point) && point.length === 2
        && point.every(Number.isFinite);
      if (!Array.isArray(path) || !path.length || !path.every(validPoint)
          || !validPoint(pointer) || !Array.isArray(cms) || !cms.every(Number.isFinite)
          || !(Number(cm) > 0)) {
        throw new Error(`invalid golden wallJunctionPreview contract: ${scenario.id}`);
      }
      card._tool = 'draw';
      card._activeWallChainId = null;
      card._path = path.map(sourcePoint);
      card._wallChainSegmentCms = [...cms];
      card._drawWallField = String(cm);
      card._cursorPt = sourcePoint(pointer);
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      if (!card.renderRoot.querySelector('.drawwall-preview'))
        throw new Error(`golden wall junction preview did not render: ${scenario.id}`);
    }
    if (scenario.planSnap) {
      const { tool, anchor, pointer, expectedKind } = scenario.planSnap;
      const validPoint = (point) => Array.isArray(point) && point.length === 2
        && point.every(Number.isFinite);
      if (tool !== 'draw' || !validPoint(pointer)
          || (anchor != null && !validPoint(anchor))
          || !['endpoint', 'line'].includes(expectedKind)) {
        throw new Error(`invalid golden planSnap contract: ${scenario.id}`);
      }
      card._tool = tool;
      card._activeWallChainId = null;
      card._path = anchor ? [sourcePoint(anchor)] : [];
      card._clearPlanSnapHover();
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const svgRoot = card.renderRoot.querySelector('.stage svg');
      const stage = card.renderRoot.querySelector('.stage');
      const screen = new DOMPoint(...sourcePoint(pointer))
        .matrixTransform(svgRoot.getScreenCTM());
      stage.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, composed: true, pointerId: 992, pointerType: 'mouse',
        clientX: screen.x, clientY: screen.y,
      }));
      if (scenario.id === 'plan-snap-line-gaps-dark') {
        // Judge the same final snapshot owner as the settled reference frame,
        // after the production pointer calculation and lightweight paint.
        await card._editorRuntime._whenLiveEditorSettled();
        card.requestUpdate();
      }
      await card.updateComplete;
      await frame();
      const overlay = card.renderRoot.querySelector('[data-hp="plan-snap-overlay"]');
      const active = overlay?.querySelector('.plan-snap-node[data-active="true"]');
      if (!overlay || active?.getAttribute('data-kind') !== expectedKind
          || overlay.querySelectorAll('.plan-snap-node[data-active="true"]').length !== 1) {
        throw new Error(`golden plan snap candidate did not render: ${scenario.id}`);
      }
    }
    if (scenario.safeResizePreview) {
      card._tool = 'resize';
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const handles = [...card.renderRoot.querySelectorAll('.rszhandle')];
      const enabled = handles.filter((handle) => handle.getAttribute('aria-disabled') === 'false');
      const disabled = handles.filter((handle) => handle.getAttribute('aria-disabled') === 'true');
      const handle = enabled.find((entry) =>
        Math.abs(+entry.getAttribute('cx') - 500 * sourceScale) < 0.5
        && Math.abs(+entry.getAttribute('cy') - 335 * sourceScale) < 0.5);
      if (!handle || !disabled.length || disabled.some((entry) => !entry.getAttribute('data-hp-tooltip') || !entry.getAttribute('aria-label'))) {
        throw new Error(`golden safe Resize handle matrix is incomplete: ${scenario.id}`);
      }
      const svgRoot = card.renderRoot.querySelector('.stage svg');
      const point = (x, y) => new DOMPoint(x, y).matrixTransform(svgRoot.getScreenCTM());
      const from = point(+handle.getAttribute('cx'), +handle.getAttribute('cy'));
      const wanted = point(250 * sourceScale, +handle.getAttribute('cy'));
      const send = (type, at) => handle.dispatchEvent(new PointerEvent(type, {
        bubbles: true, composed: true, cancelable: true, pointerId: 277,
        pointerType: 'mouse', button: 0, isPrimary: true,
        clientX: at.x, clientY: at.y,
      }));
      send('pointerdown', from);
      send('pointermove', wanted);
      await card._editorRuntime._whenLiveEditorSettled();
      const heldResize = card._resize, heldPreview = heldResize.preview;
      // #1203: the accepted frame owns the full Lit snapshot of a still-held
      // preview. An unrelated late Lit update must not choose its capture owner.
      // Empty requestUpdate() routes to the live layer during this gesture;
      // named invalidation selects the existing full renderer without changing tool.
      card.requestUpdate('_tool');
      await card.updateComplete;
      await card._editorRuntime._whenLiveEditorSettled();
      await frame();
      const delta = Math.abs(card._resize?.delta || 0);
      if (!card._resize?.preview || !card._resize?.liveLabels?.length || !(delta > 0 && delta < 250 * sourceScale)) {
        throw new Error(`golden safe Resize opening clamp did not render: ${scenario.id}`);
      }
      const resizeLengths = [...card.renderRoot.querySelectorAll('[data-hp="wall-side-dimension"]')];
      const resizeAreas = card._resize.liveLabels.filter((label) => label.kind === 'area');
      const measuredEdges = card.renderRoot.querySelectorAll('[data-hp="resize-measured-edge"]');
      const areaLabels = card.renderRoot.querySelectorAll('[data-hp="resize-area-label"]');
      const leaders = card.renderRoot.querySelectorAll('[data-hp="resize-area-leader"]');
      const carriers = new Map();
      for (const label of resizeLengths) {
        const sides=carriers.get(label.dataset.carrier)||new Set();
        sides.add(Number(label.dataset.side));carriers.set(label.dataset.carrier,sides);
      }
      if (resizeLengths.length !== card._resize.plan.roomIds.length * 4 || measuredEdges.length !== 0
          || carriers.size !== card._resize.plan.roomIds.length * 2
          || [...carriers.values()].some(sides=>sides.size!==2||!sides.has(-1)||!sides.has(1))
          || resizeLengths.some(label=>!(Number(label.dataset.lengthCm)>0)
            ||!(label.dataset.source==='physical'||label.dataset.source==='axis'&&label.dataset.carrier.startsWith('legacy:')))
          || resizeAreas.length !== card._resize.plan.roomIds.length
          || areaLabels.length !== resizeAreas.length || leaders.length !== resizeAreas.length) {
        throw new Error(`golden Resize measurement contract is incomplete: ${scenario.id}; ${JSON.stringify({
          rooms:card._resize.plan.roomIds,dimensions:resizeLengths.map(el=>({carrier:el.dataset.carrier,side:el.dataset.side,
            source:el.dataset.source,cm:el.dataset.lengthCm})),oldAxes:measuredEdges.length,areas:resizeAreas.length,
          areaLabels:areaLabels.length,leaders:leaders.length})}`);
      }
      if(resizeLengths.some(label=>label.dataset.source==='axis')) {
        const hint=card._editorRuntime.properties.t('wall_dimensions_axis_fallback');
        if(!card.renderRoot.querySelector('[data-hp="properties-panel"]')?.textContent.includes(hint))
          throw Error(`Legacy Resize axis fallback must be explained in Properties: ${scenario.id}`);
      }
      const fullWalls = card.renderRoot.querySelector('.wallbodies:not(.hp-resize-preview-walls)');
      const fullHandles = card.renderRoot.querySelector('.resize-layer');
      const live = card.renderRoot.querySelector('[data-hp-live-editor]');
      if (card._resize !== heldResize || card._resize.preview !== heldPreview || !heldResize.dragging
          || !fullWalls || getComputedStyle(fullWalls).opacity !== '1'
          || !fullHandles || getComputedStyle(fullHandles).opacity !== '1'
          || fullHandles.querySelectorAll('.rszhandle').length !== handles.length
          || !live || live.childElementCount !== 0 || card.renderRoot.querySelector('.hp-live-resize')
          || !card.renderRoot.querySelector('[data-hp-live-grid]')) {
        throw new Error(`golden held Resize full capture owner is incomplete: ${scenario.id}`);
      }
      safeResizeCapture = { owner: 'full-lit', heldPreview: true,
        handles: handles.length, liveChildren: live.childElementCount };
    }
    if (scenario.openingPreview) {
      const { type, pointer } = scenario.openingPreview;
      if (!['window', 'door', 'passage', 'gate'].includes(type)
        || !Array.isArray(pointer) || pointer.length !== 2
        || !pointer.every(Number.isFinite)) {
        throw new Error(`invalid golden openingPreview: ${scenario.id}`);
      }
      card._activateOpeningPlacement(type);
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      // Exercise the production pointer path after the toolbar update has
      // settled. Writing `_cursorPt` before that update is racy: replacing the
      // stage under Chromium's real pointer legitimately emits pointerleave
      // and clears the preview before capture.
      const svgRoot = card.renderRoot.querySelector('.stage svg');
      const stage = card.renderRoot.querySelector('.stage');
      const screen = new DOMPoint(...sourcePoint(pointer))
        .matrixTransform(svgRoot.getScreenCTM());
      stage.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, composed: true, pointerId: 991, pointerType: 'mouse',
        clientX: screen.x, clientY: screen.y,
      }));
      if (['opening-placement-door-thick-wall-dark', 'opening-placement-passage-thick-wall-dark',
        'opening-placement-passage-thick-wall-light'].includes(scenario.id)) {
        await card._editorRuntime._whenLiveEditorSettled();
        card.requestUpdate();
      }
      await card.updateComplete;
      await frame();
      const preview = card.renderRoot.querySelector(`.opening-preview[data-kind="${type}"]`);
      const expectedGeometry = type === 'passage'
        ? !!preview?.querySelector('.passage-preview-cut')
          && preview.querySelectorAll('.passage-preview-boundary').length === 2
        : !!preview?.querySelector('.op-leaf');
      if (!preview || !expectedGeometry) {
        const intervals = card._openingPlacementIntervalsCache?.value || [];
        const nearest = intervals.map((interval) => {
          const [px, py] = card._cursorPt || [0, 0];
          const [ax, ay] = interval.a, [bx, by] = interval.b;
          const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy || 1;
          const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length2));
          return {
            a: interval.a, b: interval.b, cm: interval.cm, open: interval.open,
            kind: interval.kind,
            distance: Math.hypot(px - (ax + dx * t), py - (ay + dy * t)),
          };
        }).sort((a, b) => a.distance - b.distance).slice(0, 3);
        throw new Error(`golden opening preview did not render: ${scenario.id}; `
          + `cursor=${JSON.stringify(card._cursorPt)} nearest=${JSON.stringify(nearest)}`);
      }
    }
    if (scenario.decorSelection) {
      card._decorTool = 'select';
      card._decorSel = scenario.decorSelection;
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const selected = card._decorList.find((shape) => shape.id === scenario.decorSelection);
      const transformFrame = card.renderRoot.querySelector('.dtframe.dtfurnitureframe');
      if (selected?.kind !== 'furniture' || !transformFrame
          || transformFrame.querySelectorAll('.dthandle.dtedge').length !== 4
          || transformFrame.querySelectorAll('.dthandle').length !== 9) {
        throw new Error(`golden furniture transform frame is incomplete: ${scenario.id}`);
      }
    }
    if (scenario.stairSelection) {
      card._activateMarkupTool('select');
      await card.updateComplete;
      const target = card.renderRoot.querySelector(
        `[data-hp="stair"][data-id="${CSS.escape(scenario.stairSelection)}"] .hp-stair-hit`,
      );
      target?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
      await card.updateComplete;
      await frame();
      if (!target || !card.renderRoot.querySelector(
        `[data-hp="stair"][data-id="${CSS.escape(scenario.stairSelection)}"].selected`,
      )) throw new Error(`golden stair selection missing: ${scenario.id}`);
    }
    if (scenario.editorTray) {
      let expectedKind = '';
      if (scenario.editorTray === 'plan-selection') {
        if (!card._editorRuntime.properties.select('partition', 'geo-partition-h')) {
          throw new Error('golden partition could not be selected');
        }
        expectedKind = 'selection';
      } else if (scenario.editorTray === 'plan-tool') {
        card._physicalSel = null;
        card._tool = 'draw';
        expectedKind = 'tool';
      } else if (scenario.editorTray === 'decor-selection') {
        card._decorTool = 'select';
        card._decorSel = 'geo-axis-h';
        expectedKind = 'selection';
      } else if (scenario.editorTray === 'decor-tool') {
        card._decorSel = null;
        card._decorTool = 'line';
        expectedKind = 'tool';
      } else if (scenario.editorTray === 'furniture-palette') {
        card._decorSel = null;
        card._furnPalette = null;
        card._editorSecondary.openPalette();
        card._decorTool = 'furniture';
        expectedKind = 'palette';
      } else if (scenario.editorTray === 'group') {
        const group = {
          id: 'golden-group', label: 'Arrange', icon: 'mdi:shape-outline', items: [
            { id: 'align', label: 'Align', icon: 'mdi:format-align-center', role: 'command', invoke: () => undefined },
            { id: 'distribute', label: 'Distribute', icon: 'mdi:format-horizontal-align-center', role: 'command', invoke: () => undefined },
          ],
        };
        Object.defineProperty(card, '_editorToolbarGroups', {
          configurable: true,
          get: () => [group],
        });
        Object.defineProperty(card._editorRuntime.modes[card._mode], 'toolbarGroups', { configurable:true, value:()=>[group] });
        card.requestUpdate();
        await card.updateComplete;await frame();
        const groupTrigger=card.renderRoot.querySelector('[data-editor-group="golden-group"]');
        if(!groupTrigger)throw Error('golden group fixture has no rendered command');
        groupTrigger.click();
        expectedKind = 'group';
      } else {
        throw new Error(`unknown golden editor tray: ${scenario.editorTray}`);
      }
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const tray = card.renderRoot.querySelector(
        `.editor-secondary-host.open .editor-secondary.kind-${expectedKind}`,
      );
      if (scenario.editorTray === 'plan-selection') {
        const properties = card.renderRoot.querySelector('[data-hp="properties-panel"]:not([data-compact])');
        const thickness = properties?.querySelector('[data-property="cm"] input');
        if (tray || !thickness || thickness.getBoundingClientRect().width <= 0) {
          throw new Error('golden wide partition must have visible thickness in Properties, without a duplicate tray');
        }
      } else if (!tray) throw new Error(`golden editor tray did not open: ${scenario.editorTray}`);
    }
    if (scenario.furniturePalette) {
      if (scenario.editorTray !== 'furniture-palette') {
        card._decorSel = null;
        card._furnPalette = null;
        card._furnCategory = null;
        card._editorSecondary.openPalette();
        card._decorTool = 'furniture';
      }
      if (scenario.furniturePalette === 'variants') {
        card._furnCategory = scenario.furnitureCategory || 'sofa';
      }
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const palette = card.renderRoot.querySelector('.furnpalette');
      if (!palette) throw new Error(`golden furniture palette did not open: ${scenario.id}`);
      const selector = scenario.furniturePalette === 'variants'
        ? '.furnitem[data-symbol]'
        : '.furnitem[data-category]';
      if (!palette.querySelector(selector))
        throw new Error(`golden furniture palette level is empty: ${scenario.id}`);
      if (scenario.furnitureCategoryArt) {
        const category = String(scenario.furnitureCategoryArt);
        if (!/^[a-z][a-z0-9_]*$/.test(category))
          throw new Error(`invalid golden furniture category: ${category}`);
        const tile = palette.querySelector(`.furnitem[data-category="${category}"]`);
        const path = tile?.querySelector('svg path');
        const body = palette.querySelector('.furnbody');
        if (!path?.getAttribute('d') || !tile || !body)
          throw new Error(`golden furniture category has no outline or palette body: ${category}`);
        const visible = () => {
          const item = tile.getBoundingClientRect(), clip = body.getBoundingClientRect();
          return item.width > 0 && item.height > 0 && item.top >= clip.top - 0.5
            && item.bottom <= clip.bottom + 0.5 && item.left >= clip.left - 0.5 && item.right <= clip.right + 0.5;
        };
        if (!visible()) {
          const item = tile.getBoundingClientRect(), clip = body.getBoundingClientRect();
          body.scrollTop += item.top - clip.top - (clip.height - item.height) / 2;
          await frame();
        }
        if (!visible()) {
          throw new Error(`golden furniture category art is not fully visible: ${category}`);
        }
      }
    }
    if (scenario.furniturePlacementPreview) {
      const { symbol, widthCm, depthCm, stagePointer, handoffStagePointer, free = false } = scenario.furniturePlacementPreview;
      const inStage = point => Array.isArray(point) && point.length === 2
        && point.every(value => Number.isFinite(value) && value > 0 && value < 1);
      if (typeof symbol !== 'string' || !(widthCm > 0) || !(depthCm > 0)
          || !inStage(stagePointer) || (handoffStagePointer && !inStage(handoffStagePointer))) {
        throw new Error(`invalid golden furniturePlacementPreview: ${scenario.id}`);
      }
      card._decorSel = null;
      card._decorTool = 'furniture';
      card._furnCategory = null;
      card._furnPalette = { symbol, w: widthCm, h: depthCm };
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const stageEl = card.renderRoot.querySelector('.stage');
      if (!stageEl) throw new Error(`golden furniture placement has no stage: ${scenario.id}`);
      // Start from the same visible canvas position as a user. An arbitrary
      // SVG inside the stage might be a palette icon, not the plan camera.
      const moveOnStage = ([x, y]) => {
        const bounds = stageEl.getBoundingClientRect();
        const point = [bounds.left + x * bounds.width, bounds.top + y * bounds.height];
        stageEl.dispatchEvent(new PointerEvent('pointermove', {
          bubbles: true, composed: true, pointerId: 993, pointerType: 'mouse',
          clientX: point[0], clientY: point[1], shiftKey: free,
        }));
        return point;
      };
      const assertPreviewInFrame = (element, [x, y]) => {
        const bounds = element.getBoundingClientRect();
        const canvas = stageEl.getBoundingClientRect();
        const palette = card.renderRoot.querySelector('.furnpalette')?.getBoundingClientRect();
        const overlapsPalette = palette && bounds.left < palette.right && bounds.right > palette.left
          && bounds.top < palette.bottom && bounds.bottom > palette.top;
        if (!(bounds.width > 0 && bounds.height > 0)
            || bounds.left < canvas.left || bounds.right > canvas.right
            || bounds.top < canvas.top || bounds.bottom > canvas.bottom || overlapsPalette
            || x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) {
          throw new Error(`golden furniture preview is not visible at the pointer: ${scenario.id}`);
        }
      };
      const screen = moveOnStage(stagePointer);
      await card._editorRuntime._whenLiveEditorSettled();
      // This first frame judges the settled layer's original wall ordering.
      // A pointer frame may legitimately retain the live editor as its owner;
      // explicitly hand it back instead of relying on incidental host updates.
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const preview = card.renderRoot.querySelector('.furniture-placement-preview');
      const wall = card.renderRoot.querySelector('[data-hp="wall"]');
      const previewBeforeWall = !!wall
        && !!(preview?.compareDocumentPosition(wall) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (!preview || preview.getAttribute('data-symbol') !== symbol
          || preview.getAttribute('aria-hidden') !== 'true'
          || getComputedStyle(preview).pointerEvents !== 'none'
          || getComputedStyle(preview).visibility !== 'visible'
          || Math.abs(Number(getComputedStyle(preview).opacity) - 0.55) > 1e-6
          || !preview.closest('.decorlayer') || !previewBeforeWall) {
        throw new Error(`golden furniture placement preview contract is incomplete: ${scenario.id}`);
      }
      assertPreviewInFrame(preview, screen);
      if (handoffStagePointer) {
        card.hass = { ...card.hass };
        // Identical HA snapshots may be deduplicated. This fixture must still
        // exercise a real full-host -> live-pointer ownership handoff.
        card.requestUpdate(); await card.updateComplete;
        const next = moveOnStage(handoffStagePointer);
        await card._editorRuntime._whenLiveEditorSettled(); await frame();
        const visible = [...card.renderRoot.querySelectorAll('.furniture-placement-preview')]
          .filter(e => getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0);
        if (visible.length !== 1)
          throw new Error(`preview handoff has ${visible.length} visible owners: ${scenario.id}`);
        assertPreviewInFrame(visible[0], next);
      }
    }
    if (scenario.hoverRoom) {
      const space = card._spaceModel();
      const room = space.rooms.find((item) => item.id === scenario.hoverRoom);
      if (!room) throw new Error(`golden hover room missing: ${scenario.hoverRoom}`);
      card._setRoomHover(space, room);
      card.requestUpdate();
      await card.updateComplete;
    }
    if (scenario.dialog === 'optimize-orphan-references') {
      await card._editorRuntime.optimizePlans.open();
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog');
      const report = card._alignDialog?.report;
      const body = dialog?.querySelector('.body');
      if (!body || report?.markersDetached !== 1
          || report?.orphanRoomLabelsRemoved !== 0
          || report?.orphanDevicePositionsRemoved !== 1
          || report?.liveMissingPositions.length !== 2
          || !body.textContent.includes(card._t('gs.optimize_references', {
            spaces: '0', rooms: '0', positions: '0', detached: '1',
          }))
          || !body.textContent.includes(card._t('gs.optimize_orphans_removed', {
            total: '1', rooms: '0', devices: '1', groups: '0',
          }))
          || !body.textContent.includes('unresolved-floor')) {
        throw new Error('golden orphan-reference Optimize dialog is incomplete: '
          + JSON.stringify({
            markersDetached: report?.markersDetached,
            orphanRoomLabelsRemoved: report?.orphanRoomLabelsRemoved,
            orphanDevicePositionsRemoved: report?.orphanDevicePositionsRemoved,
            liveMissingPositions: report?.liveMissingPositions,
            body: body?.textContent,
          }));
      }
      // These frames are the orphan-reference report witness, not a census
      // of general optimization counters. Keep the actual warning and the
      // Cleanup action in view even if other rows above become longer.
      const cleanup=body.querySelector('.optimize-cleanup');
      const orphanText=card._t('gs.optimize_orphans_removed',{total:'1',rooms:'0',devices:'1',groups:'0'});
      const orphanRow=[...body.querySelectorAll('.alignmsg')].find(row=>row.textContent.includes(orphanText));
      if(!cleanup||!orphanRow)throw Error('golden orphan summary or Cleanup action is missing');
      const scroller=dialog.shadowRoot?.querySelector('ha-dialog')?.shadowRoot?.querySelector('.body');
      const clip=scroller?.clientHeight ? scroller : body;
      orphanRow.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
      await frame();
      const panelBox=clip.getBoundingClientRect(),buttonBox=cleanup.getBoundingClientRect(),rowBox=orphanRow.getBoundingClientRect();
      if(rowBox.top<panelBox.top||buttonBox.bottom>panelBox.bottom)throw Error('golden orphan summary and Cleanup must fit together');
    } else if (scenario.dialog === 'optimize-preflight') {
      const names = [
        'Ground floor', 'Garage', card._t('gs.align_preflight_space', { n: '3' }), 'Attic',
      ];
      const failures = names.map((displayName, index) => ({
        spaceId: `golden-failure-${index + 1}`,
        displayName,
        status: 'failed',
        reason: 'wall-null',
      }));
      await card._editorRuntime.optimizePlans.open();
      // #1170: opening the dialog first mounts the asynchronous status view.
      // Inject display-only failure data only after the real preview is ready;
      // otherwise the in-flight preview overwrites it before the screenshot.
      await until(() => card.renderRoot.querySelector('hp-dialog[icon="mdi:broom"] .body:not(.optimize-status)'));
      card._alignDialog = {
        ...card._alignDialog,
        preflight: {
          fingerprint: 'golden-optimize-preflight',
          spaces: failures,
          failures,
          ok: false,
        },
        cm: 0, where: '', changed: true, busy: false,
      };
      card.requestUpdate();
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog[icon="mdi:broom"]');
      const body = dialog?.querySelector('.body');
      const refusal = scenario.language === 'ru'
        ? 'Эта оптимизация не применена.' : 'This optimization was not applied.';
      // These new messages belong to the lazy settings dictionary, not _t.
      // A literal refusal plus native support/copy controls is an independent
      // observation of the failed-result branch, not a translated key fallback.
      if (!names.every(name => body?.textContent?.includes(name))
          || !body.textContent.includes(refusal)
          || !body.textContent.includes(card._t('gs.preflight_reason_wall-null'))
          || !dialog.querySelector('.optimize-support')
          || !dialog.textContent.includes(card._t('gs.preflight_copy'))
          || dialog.querySelector('[data-hp="dialog-confirm"]')) {
        throw new Error('golden Optimize preflight failure dialog is incomplete: '
          + JSON.stringify({ phase: card._alignDialog?.phase, text: body?.textContent,
            confirm: !!dialog?.querySelector('[data-hp="dialog-confirm"]'),
            support: !!dialog?.querySelector('.optimize-support') }));
      }
    } else if (scenario.dialog === 'icon-rules-invalid') {
      card._setMode('devices');
      await card.updateComplete;
      await settleMode(card);
      const trigger = card.renderRoot.querySelector('[data-tool="icon-rules"]');
      if (!trigger) throw new Error(`golden icon rules trigger is missing: ${scenario.id}`);
      trigger.click();
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog[data-kind="rules"]');
      const pattern = dialog?.querySelector('[data-field="icon-rule-pattern"]');
      if (!pattern) throw new Error(`golden icon rules field is missing: ${scenario.id}`);
      pattern.value = '[';
      pattern.dispatchEvent(new Event('input', { bubbles: true }));
      await card.updateComplete;
      await frame();
      if (dialog.querySelectorAll('.rpat.bad').length !== 1
          || !dialog.querySelector('[data-action="icon-rule-delete"]')
          || !dialog.querySelector('[data-hp="dialog-confirm"]')
          || dialog.scrollWidth > dialog.clientWidth + 1) {
        throw new Error(`golden invalid icon rules dialog is incomplete or clipped: ${scenario.id}`);
      }
    } else if (scenario.dialog === 'device-inbox') {
      card._setMode('devices');
      await card.updateComplete;
      await settleMode(card);
      card._openDeviceInbox();
      if (scenario.deviceInboxTab) {
        card._deviceInbox = { ...card._deviceInbox, tab: scenario.deviceInboxTab };
      }
      await card.updateComplete;
      await frame();
      const dialog = card.renderRoot.querySelector('hp-dialog.device-inbox-dialog');
      const tabs = dialog?.querySelectorAll('.device-inbox-tabs [role="tab"]');
      const rows = dialog?.querySelectorAll('.device-inbox-row');
      if (!dialog || tabs?.length !== 4 || !rows?.length) {
        throw new Error(`golden device lifecycle catalog is incomplete: ${scenario.id}`);
      }
      const body = dialog.querySelector('.device-inbox');
      if (body && body.scrollWidth > body.clientWidth + 1) {
        throw new Error(`golden device lifecycle catalog overflows horizontally: ${scenario.id}`);
      }
    } else if (scenario.dialog === 'room-discard') {
      const room = card._curSpaceCfg?.rooms?.[0];
      if (!room) throw new Error(`golden room is missing: ${scenario.id}`);
      card._setMode('plan');
      await card.updateComplete;
      await settleMode(card);
      card._openRoomEdit(room);
      await card.updateComplete;
      const input = card.renderRoot.querySelector('hp-dialog.roomdialog #room-name');
      if (!input) throw new Error(`golden room editor is missing: ${scenario.id}`);
      input.value = `${input.value} changed`;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await card.updateComplete;
      card.renderRoot.querySelector('hp-dialog.roomdialog')
        .dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
      await card.updateComplete;
      await frame();
      const confirm = card.renderRoot.querySelector('hp-confirm hp-dialog');
      const labels = [...(confirm?.querySelectorAll('.danger-confirm-footer button') || [])]
        .map((button) => button.textContent.trim());
      if (JSON.stringify(labels) !== JSON.stringify(['Вернуться', 'Не сохранять'])) {
        throw new Error(`golden discard labels are incomplete: ${scenario.id}`);
      }
    } else if (scenario.dialog === 'room-temperature') {
      const space = card._curSpaceCfg;
      const room = space?.rooms?.[0];
      const thresholds = scenario.roomTemperature;
      if (!room || !thresholds || !Number.isFinite(thresholds.min)
          || !(thresholds.max === null || Number.isFinite(thresholds.max))) {
        throw new Error(`invalid golden room-temperature dialog: ${scenario.id}`);
      }
      space.settings = { ...(space.settings || {}), fill_mode: 'temp', temp_min: 20, temp_max: 25 };
      room.settings = {
        ...(room.settings || {}), temp_min: thresholds.min,
        ...(thresholds.max === null ? {} : { temp_max: thresholds.max }),
      };
      card._setMode('plan');
      await card.updateComplete;
      await settleMode(card);
      card._openRoomEdit(room);
      await card.updateComplete;
      await frame();
      const dialog = card.renderRoot.querySelector('hp-dialog.roomdialog');
      // #946: the compact bounds retain the same values and explicit inheritance action.
      const inputs = dialog?.querySelectorAll('.hpf-temprange input[type="number"]');
      const reset = dialog?.querySelector('[data-room-range-reset]');
      if (!dialog || inputs?.length !== 2 || inputs[0].placeholder !== '20'
          || inputs[1].placeholder !== '25' || inputs[0].value !== String(thresholds.min)
          || inputs[1].value !== (thresholds.max === null ? '' : String(thresholds.max))
          || !reset || dialog.scrollWidth > dialog.clientWidth + 1) {
        throw new Error(`golden room-temperature controls are incomplete or clipped: ${scenario.id}`);
      }
      // The room settings are longer after #2053. Verify the temperature
      // controls in the frame, not merely their presence below the scroll.
      const range = inputs[0].closest('.hpf-temprange');
      const body = dialog.shadowRoot?.querySelector('ha-dialog')?.shadowRoot?.querySelector('.body')
        || dialog.shadowRoot?.querySelector('.content');
      const rangeVisible = () => {
        const clip = body?.getBoundingClientRect(), box = range?.getBoundingClientRect();
        return clip && box && box.height > 0 && box.top >= Math.max(0, clip.top) - 1
          && box.bottom <= Math.min(innerHeight, clip.bottom) + 1;
      };
      if (!rangeVisible()) {
        range?.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        await frame();
      }
      if (!rangeVisible()) throw new Error(`golden room-temperature range is outside the visible dialog: ${scenario.id}`);
    } else if (scenario.dialog === 'device') {
      card._setMode('devices');
      await card.updateComplete;
      await settleMode(card);
      const device = card._devices.find((item) => item.id === scenario.deviceId);
      if (!device) throw new Error(`golden device missing: ${scenario.deviceId}`);
      card._openMarkerDialog(device);
      await card.updateComplete;
      const settings = card.renderRoot.querySelector('hp-dialog');
      const target = scenario.vacuumRetained || scenario.vacuumLive ? 'vacuum' : scenario.deviceStateSource || scenario.deviceIconPicker ? 'appearance' : scenario.deviceLightControls ? 'light' : scenario.deviceToggleEntity || scenario.deviceMoreInfo ? 'actions' : 'basics';
      const navigation = settings?.querySelector(`[data-section-target="${target}"]`);
      if (!navigation) throw new Error(`golden device settings section missing: ${target}`);
      navigation.click();
      await card.updateComplete;
      if (scenario.vacuumPending) {
        const details=settings.querySelector('.hpf-profile-diagnostics');
        details?.querySelector('summary')?.click();
        await card.updateComplete;
        const info=card._vacTrailDiagnostics(device),body=settings.querySelector('.hpf-settings-content');
        if (!body || !details?.open || info.display!=='vac.trail_display_pending' || info.provisional!==3)
          throw new Error('golden pending native/live diagnostics are not shown');
        body.scrollTop += details.getBoundingClientRect().top-body.getBoundingClientRect().top-12;
        await frame();
      }
      if (scenario.vacuumRetained) {
        const details = settings.querySelector('.hpf-profile-diagnostics');
        details?.querySelector('summary')?.click();
        await card.updateComplete;
        const info = card._vacTrailDiagnostics(device);
        const label = 'Showing the last accepted path; new data has not been accepted';
        const row = [...settings.querySelectorAll('.vacdiag > div')].find(item => item.textContent.includes(label));
        const body = settings.querySelector('.hpf-settings-content');
        if (!body || !row || !details?.open || info.display !== 'vac.trail_display_retained'
            || info.reason !== 'coordinates_unverified' || !(info.rendered > 0))
          throw new Error('golden retained native diagnostics are not actually shown');
        body.scrollTop += details.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
        await frame();
        const box = row.getBoundingClientRect(), view = body.getBoundingClientRect();
        if (box.top < view.top || box.bottom > view.bottom || row.scrollWidth > row.clientWidth + 1)
          throw new Error('golden retained native explanation is clipped or outside the capture');
      }
      if (scenario.deviceLightControls) {
        card._setMarkerLightRole('always');
        await card.updateComplete;
        card._setMarkerGlowMode('fixed');
        await card.updateComplete;
        // #1354: device content owns scrolling independently of section navigation.
        const dialog = card.renderRoot.querySelector('hp-dialog');
        const body = dialog?.querySelector('.hpf-settings-content');
        const roleGroup = dialog?.querySelector('input[name="marker-light-role"]')?.closest('.hpf-field');
        const glowGroup = dialog?.querySelector('input[name="marker-glow-mode"]')?.closest('.hpf-block');
        const roleInputs = roleGroup?.querySelectorAll('input[name="marker-light-role"]');
        const glowInputs = glowGroup?.querySelectorAll('input[name="marker-glow-mode"]');
        const color = glowGroup?.querySelector('hp-color-opacity');
        const brightness = glowGroup?.querySelector('input[type="range"], ha-slider');
        const radius = dialog?.querySelector('#marker-glow-radius');
        if (!body || !roleGroup || !glowGroup || roleInputs?.length !== 3 || glowInputs?.length !== 3
          || !roleInputs[1]?.checked || !glowInputs[2]?.checked
          || !color || color.disabled || !brightness || brightness.disabled || !radius || radius.disabled)
          throw new Error('golden device light-source controls are incomplete');
        const bodyRect = body.getBoundingClientRect();
        const roleRect = roleGroup.getBoundingClientRect();
        body.scrollTop += roleRect.top - bodyRect.top - 8;
        await frame();
        const visibleBody = body.getBoundingClientRect();
        const visibleRole = roleGroup.getBoundingClientRect();
        const visibleRadius = radius.getBoundingClientRect();
        if (visibleRole.top < visibleBody.top - 1 || visibleRadius.bottom > visibleBody.bottom + 1)
          throw new Error('golden viewport does not show the complete device light-source controls');
      }
      if (scenario.deviceMoreInfo) {
        const button = settings?.querySelector('#marker-more-info-entity');
        if (!button) throw new Error('more-info target picker missing');
        button.scrollIntoView({ block: 'center' });
        button.click(); await card.updateComplete; await frame();
        const picker = settings.querySelector('[data-more-info-target]');
        const panel = picker?.querySelector('.hpf-panel');
        const selected = picker?.querySelector('[role="option"][aria-selected="true"]');
        const rect = panel?.getBoundingClientRect();
        const surface = settings.shadowRoot?.querySelector('.surface')?.getBoundingClientRect();
        if (button.getAttribute('aria-expanded') !== 'true' || !picker?.querySelector('input')
            || selected?.getAttribute('data-value') !== 'switch.golden_washer_child_lock'
            || !rect || rect.width < 100 || !surface || rect.left < surface.left - 1 || rect.right > surface.right + 1
            || picker.scrollWidth > picker.clientWidth + 1)
          throw new Error('more-info picker selection/search or visible width is wrong');
      }
      if (scenario.deviceStateSource) {
        const select = settings?.querySelector('#marker-state-source');
        const preview = settings?.querySelector('hp-device-preview');
        await preview?.updateComplete;
        const explanation = preview?.renderRoot?.querySelector('[data-state-source-explanation]');
        const protectedFace = scenario.deviceStateSource === 'protected';
        if (!select || select.disabled !== protectedFace || !explanation?.textContent.trim())
          throw new Error('golden state-source control/explanation missing');
        const p = preview.presentation;
        if (scenario.deviceStateSource === 'unknown' && p.stateSource?.failure !== 'unknown')
          throw new Error('golden state-source unknown case silently fell back');
        if (['standard', 'manual'].includes(scenario.deviceStateSource) && p.visual.status !== 'working')
          throw new Error('golden state-source active case is not working');
        if (protectedFace && !p.protectedFace) throw new Error('golden protected state-source face lost authority');
        const body = settings.querySelector('.hpf-settings-content');
        if (!body) throw new Error('golden state-source scroller missing');
        body.scrollTop += select.getBoundingClientRect().top - body.getBoundingClientRect().top - 40;
        if (['unknown', 'protected'].includes(scenario.deviceStateSource))
          body.scrollTop += preview.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
        await frame();
      }
      if (scenario.deviceToggleEntity) {
        const dialog = card.renderRoot.querySelector('hp-dialog');
        const body = dialog?.querySelector('.hpf-settings-content'); // #1354: device content pane
        const select = dialog?.querySelector('#marker-toggle-entity');
        const warning = dialog?.querySelector('.markertoggleentity [role="status"]');
        const childLock = 'switch.golden_washer_child_lock';
        if (!body || !select || select.options.length !== 3)
          throw new Error('golden toggle-entity selector is incomplete');
        if (scenario.deviceToggleEntity === 'selected'
            && (select.value !== childLock || warning))
          throw new Error('golden selected toggle entity is not projected');
        if (scenario.deviceToggleEntity === 'stale'
            && (select.value !== '' || !warning?.textContent?.includes('switch.golden_washer_removed')))
          throw new Error('golden stale toggle entity warning is missing');
        const bodyRect = body.getBoundingClientRect();
        const selectRect = select.getBoundingClientRect();
        body.scrollTop += selectRect.top - bodyRect.top - 12;
        await frame();
      }
      if (scenario.openHelp) {
        const help = card.renderRoot.querySelector(`hp-help[data-help-key="${scenario.openHelp}"]`);
        await help?.updateComplete;
        const trigger = help?.renderRoot?.querySelector('.trigger');
        if (!trigger) throw new Error(`golden help trigger missing: ${scenario.openHelp}`);
        trigger.click();
        await help.updateComplete;
        await frame();
        const surface = help.renderRoot?.querySelector('.tooltip:popover-open')
          || card.renderRoot.querySelector('hp-dialog')?.renderRoot
            ?.querySelector('[data-hp-overlay="help"]')?.shadowRoot?.querySelector('.tooltip');
        if (trigger.getAttribute('aria-expanded') !== 'true' || !surface?.getBoundingClientRect().width)
          throw new Error(`golden help surface did not open: ${scenario.openHelp}`);
      }
      if (scenario.focusDialogClose) {
        const dialog = card.renderRoot.querySelector('hp-dialog');
        await dialog?.updateComplete;
        dialog?.renderRoot?.querySelector('.close')?.focus();
      }
    } else if (scenario.dialog === 'backup-export-plan-only') {
      card._openBackupExport();
      card._backupExportDialog = {
        ...card._backupExportDialog, kind: 'space', planOnly: true,
      };
      card.requestUpdate();
      await card.updateComplete;
    } else if (scenario.dialog === 'backup-full' || scenario.dialog === 'backup-space') {
      const full = scenario.dialog === 'backup-full';
      card._backupImportDialog = {
        filename: full ? 'houseplan-full-2026-08-11.json' : 'houseplan-space-ground.json',
        size: 12345,
        token: 'golden-token',
        preview: {
          kind: full ? 'full' : 'space', plan_only: !full,
          source: full ? 'foreign' : 'same',
          created_at: '2026-08-11T10:00:00Z', space_title: 'Ground (2)',
          counts: { spaces: 1, rooms: 4, markers: full ? 12 : 0, layout: full ? 15 : 4 },
          duplicates: 0,
          repaired_target_refs: full ? 0 : 3,
          preserved_unresolved_refs: full ? 0 : 1,
          reference_report: full ? {} : {
            remapped: {
              incoming: { 'layout.space': 4, 'room.open_to': 1 },
              target: { 'marker.space': 3 },
            },
            collisions: {},
            preservedUnresolved: { 'marker.room_id': 1 },
            droppedIncomingLinks: {},
            boundedLineages: 0,
            examples: [{
              bucket: 'preservedUnresolved', category: 'marker.room_id',
              owner: 'legacy-thermostat', reference: 'room_old-generation_deadbeef',
            }],
          },
          confirmation_required: full,
          content: full
            ? [{ url: '/api/houseplan/content/plans/_/ground.svg', state: 'detach_required' }]
            : [{ url: 'https://example.test/ground.svg', state: 'external' }],
        },
        expectedConfigRev: 1, expectedLayoutRev: 1,
        duplicatePolicy: 'skip', confirmMissing: false, busy: false, error: '',
      };
      card.requestUpdate();
      await card.updateComplete;
    } else if (scenario.dialog === 'decor-color') {
      card._setMode('decor');
      card._decorTool = 'select';
      await card.updateComplete;
      await settleMode(card);
      const shape = card._decorList.find((item) => item.kind === 'line');
      if (!shape) throw new Error('golden decor line missing');
      const line = card.renderRoot.querySelector(`.decorlayer line[data-hp="decor"][data-id="${CSS.escape(shape.id)}"]`);
      const matrix = line?.getScreenCTM();
      if (!matrix || !line.getTotalLength()) throw new Error('golden decor line is not painted');
      const p = line.getPointAtLength(line.getTotalLength()/2).matrixTransform(matrix);
      line.dispatchEvent(new MouseEvent('dblclick', {
        bubbles: true, cancelable: true, composed: true, button: 0, detail: 2,
        clientX: p.x, clientY: p.y,
      }));
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog');
      const picker = dialog?.querySelector('hp-color-opacity');
      await picker?.updateComplete;
      const trigger = picker?.renderRoot?.querySelector('.trigger');
      if (!trigger) throw new Error('golden decor color trigger missing');
      trigger.click();
      await picker.updateComplete;
    } else if (scenario.dialog === 'general-color') {
      card._openSettingsDialog();
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog');
      const picker = [...(dialog?.querySelectorAll('hp-color-opacity') || [])]
        .find((item) => item.dataset.field === 'gs-fill-temp_cold');
      const pane = picker?.closest('[data-settings-section]');
      const section = pane?.dataset.settingsSection;
      if (section) {
        const mobile = dialog.querySelector('.hpf-settings-mobile select');
        if (mobile?.getBoundingClientRect().width > 0) {
          mobile.value=section; mobile.dispatchEvent(new Event('change',{bubbles:true}));
        } else dialog.querySelector(`[data-section-target="${section}"]`)?.click();
        await card.updateComplete;
      }
      await picker?.updateComplete;
      const trigger = picker?.renderRoot?.querySelector('.trigger');
      if (!trigger) throw new Error('golden general-settings color trigger missing');
      trigger.scrollIntoView({ block: 'center' });
      await frame();
      trigger.click();
      await picker.updateComplete;
    } else if (scenario.dialog === 'space-help') {
      card._openSpaceDialog('edit', scenario.space);
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog');
      const help = dialog?.querySelector(`hp-help[data-help-key="${scenario.openHelp}"]`);
      const pane = help?.closest('[data-settings-section]');
      const section = pane?.dataset.settingsSection;
      if (section) {
        const mobile = dialog.querySelector('.hpf-settings-mobile select');
        if (mobile?.getBoundingClientRect().width > 0) {
          mobile.value=section; mobile.dispatchEvent(new Event('change',{bubbles:true}));
        } else dialog.querySelector(`[data-section-target="${section}"]`)?.click();
        await card.updateComplete;
      }
      await help?.updateComplete;
      const trigger = help?.renderRoot?.querySelector('.trigger');
      if (scenario.showMoonStatus) await moonStatusSettled(card);
      if (!dialog || !trigger)
        throw new Error(`golden space-settings help trigger missing: ${scenario.openHelp}`);
      trigger.scrollIntoView({ block: 'center', inline: 'nearest' });
      await frame();
      trigger.click();
      await help.updateComplete;
      await frame();
      const surface = help.renderRoot?.querySelector('.tooltip:popover-open')
        || dialog.renderRoot?.querySelector('[data-hp-overlay="help"]')
          ?.shadowRoot?.querySelector('.tooltip');
      const viewport = { width: innerWidth, height: innerHeight };
      const triggerRect = trigger.getBoundingClientRect();
      const surfaceRect = surface?.getBoundingClientRect();
      const inside = (rect) => !!rect && rect.left >= -1 && rect.top >= -1
        && rect.right <= viewport.width + 1 && rect.bottom <= viewport.height + 1;
      if (trigger.getAttribute('aria-expanded') !== 'true' || !inside(triggerRect)
          || !inside(surfaceRect) || dialog.scrollWidth > dialog.clientWidth + 1)
        throw new Error(`golden space-settings help is clipped: ${scenario.openHelp}`);
    } else if (scenario.dialog === 'support') {
      card._haIntegrationVersion = cardVersion;
      card._haSupportApi = 1;
      card._openSupportDialog();
      await card.updateComplete;
      const opened = card._supportDialog;
      const text = '{"format":"houseplan-support-package","version":1}\n';
      const preview = {
        token: 'a'.repeat(48),
        expiresAt: Date.now() + 300_000,
        size: new TextEncoder().encode(text).byteLength,
        sha256: 'b'.repeat(64),
        spaces: 2,
        format: 'houseplan-support-package',
        version: 1,
        text,
        preparedAt: Date.now() - 60_000,
      };
      const patch = scenario.supportState === 'empty' ? {}
        : scenario.supportState === 'preview' ? {
          contact: 'user@example.test', message: 'The room light is not rendered.',
          attach: true, status: 'ready', preview,
        } : scenario.supportState === 'validation' ? {
          status: 'error', errorCode: 'validation.message_required',
        } : scenario.supportState === 'success' ? {
          contact: 'user@example.test', message: 'The room light is not rendered.',
          status: 'success', reportId: 'HP-43-GOLDEN',
        } : scenario.supportState === 'relay-error' ? {
          contact: '@houseplan-user', message: 'The report relay timed out.',
          attach: true, status: 'error', preview, errorCode: 'support_rate_limited',
        } : null;
      if (!opened || !patch) {
        throw new Error(`invalid golden support state: ${scenario.id}`);
      }
      card._supportDialog = { ...opened, ...patch };
      card.requestUpdate();
      await card.updateComplete;
      await frame();
      const dialog = card.renderRoot.querySelector('#support-dialog');
      const body = dialog?.querySelector('.supportbody');
      const expected = scenario.supportState === 'preview' ? '.supportpreview'
        : scenario.supportState === 'validation' || scenario.supportState === 'relay-error'
          ? '#support-error'
          : scenario.supportState === 'success' ? '#support-receipt' : '.supportform';
      const focus = dialog?.querySelector(expected);
      focus?.scrollIntoView({ block: 'center', inline: 'nearest' });
      await frame();
      if (!dialog || !body || !focus || body.scrollWidth > body.clientWidth + 1
          || dialog.scrollWidth > dialog.clientWidth + 1
          || !dialog.querySelector('.aboutver')
          || dialog.querySelectorAll('a.aboutlink').length < 3) {
        throw new Error(`golden support dialog is incomplete or clipped: ${scenario.id}`);
      }
    } else if (scenario.dialog === 'device-ripple-color') {
      card._setMode('devices');
      await card.updateComplete;
      await settleMode(card);
      const device = card._devices.find((item) => item.id === scenario.deviceId);
      if (!device) throw new Error(`golden ripple device missing: ${scenario.deviceId}`);
      card._openMarkerDialog(device);
      card._markerDialog = { ...card._markerDialog, display: 'icon_ripple' };
      card.requestUpdate();
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog');
      const appearance = dialog?.querySelector('[data-section-target="appearance"]');
      if (!appearance) throw new Error('golden device appearance navigation missing');
      appearance.click();
      await card.updateComplete;
      const picker = [...(dialog?.querySelectorAll('hp-color-opacity') || [])]
        .find((item) => item.label === card._t('marker.activity_color'));
      await picker?.updateComplete;
      const trigger = picker?.renderRoot?.querySelector('.trigger');
      if (!trigger) throw new Error('golden ripple color trigger missing');
      trigger.scrollIntoView({ block: 'center' });
      await frame();
      trigger.click();
      await picker.updateComplete;
    } else if (scenario.dialog === 'space-room-color') {
      card._openSpaceDialog('edit', scenario.space);
      await card.updateComplete;
      const dialog = card.renderRoot.querySelector('hp-dialog');
      const appearance = dialog?.querySelector('[data-section-target="appearance"]');
      if (!appearance) throw new Error('golden space appearance navigation missing');
      appearance.click();
      await card.updateComplete;
      const picker = dialog.querySelector('hp-color-opacity[data-field="space-border-color"]');
      await picker?.updateComplete;
      const trigger = picker?.renderRoot?.querySelector('.trigger');
      if (!trigger) throw new Error('golden space room-color trigger missing');
      trigger.scrollIntoView({ block: 'center' });
      await frame();
      trigger.click();
      await picker.updateComplete;
      if (trigger.getAttribute('aria-expanded') !== 'true' || !picker.renderRoot.querySelector('.picker[role="dialog"]')) {
        throw new Error('golden wall-hatch color picker did not open');
      }
    }
    if (scenario.cardEditorInvalidDefaultFloor) {
      if (!customElements.get('ha-form')) {
        customElements.define('ha-form', class GoldenHaForm extends HTMLElement {
          set data(value) { this._data = value; this._render(); }
          set schema(value) { this._schema = value; this._render(); }
          set computeLabel(value) { this._computeLabel = value; this._render(); }
          connectedCallback() { this._render(); }
          _render() {
            if (!this.isConnected || !this._schema || !this._data) return;
            this.replaceChildren(...this._schema.map((field) => {
              const row = document.createElement('label');
              row.style.cssText = 'display:grid;gap:6px;margin:0 0 14px;color:var(--primary-text-color);font-size:14px';
              const title = document.createElement('span');
              title.textContent = this._computeLabel?.(field) || field.name;
              const input = document.createElement('div');
              input.dataset.field = field.name;
              input.textContent = String(this._data[field.name] ?? '');
              input.style.cssText = 'min-height:22px;padding:10px 12px;border:1px solid var(--divider-color);border-radius:4px;background:var(--card-background-color);font-size:16px';
              row.append(title, input);
              return row;
            }));
          }
        });
      }
      const raw = scenario.cardEditorInvalidDefaultFloor;
      const cardClass = customElements.get('houseplan-card');
      const editor = await cardClass.getConfigElement();
      editor.setConfig({
        type: 'custom:houseplan-card', title: 'Golden invalid floor',
        language: scenario.language || 'en', default_floor: raw,
      });
      editor.hass = hassFor();
      editor.style.cssText = 'display:block;box-sizing:border-box;width:720px;margin:24px auto;padding:24px;background:var(--ha-card-background);border-radius:12px;box-shadow:0 2px 8px rgba(0,0,0,.35)';
      host.replaceChildren(editor);
      window.__goldenEditor = editor;
      await until(() => editor._spacesAuthoritative === true);
      await editor.updateComplete;
      await frame();
      const alert = editor.renderRoot.querySelector('[role="alert"]');
      const field = [...editor.renderRoot.querySelectorAll('ha-form')]
        .map((form) => form.querySelector('[data-field="default_floor"]'))
        .find(Boolean);
      if (!alert?.textContent?.includes(raw) || field?.textContent !== raw) {
        throw new Error('golden invalid default_floor editor warning is incomplete');
      }
    }
    if (scenario.deviceClassOverrides) {
      for (const [id, classes] of Object.entries(scenario.deviceClassOverrides)) {
        const marker = card.renderRoot.querySelector(`[data-hp="device"][data-id="${CSS.escape(id)}"]`);
        if (!marker || !Array.isArray(classes) || !classes.length) {
          throw new Error(`invalid golden device class override: ${scenario.id}/${id}`);
        }
        marker.classList.add(...classes);
      }
    }
    if (scenario.deviceOnly) {
      const markers = [...card.renderRoot.querySelectorAll('[data-hp="device"]')];
      const selected = markers.find((marker) => marker.dataset.id === scenario.deviceOnly);
      if (!selected) throw new Error(`golden isolated device missing: ${scenario.deviceOnly}`);
      if (scenario.coverValueSource) {
        const owners = card._devices.filter(device => device.id === scenario.deviceOnly);
        if (owners.length !== 1 || owners[0].space !== scenario.space
            || owners[0].bindingRef !== 'cover.golden_door_half'
            || selected.querySelector('.valtext')?.textContent.trim() !== '42 %'
            || Number(selected.style.getPropertyValue('--dev-scale')) !== 3)
          throw new Error('golden cover value face must have one current-floor owner, 42 %, and scale 3');
      }
      for (const marker of markers) marker.style.visibility = marker === selected ? 'visible' : 'hidden';
    }
    if (scenario.focusDevice) {
      const marker = card.renderRoot.querySelector(
        `[data-hp="device"][data-id="${CSS.escape(scenario.focusDevice)}"]`,
      );
      if (!marker) throw new Error(`golden focus device missing: ${scenario.focusDevice}`);
      marker.focus({ focusVisible: true });
    }
    if (scenario.moon) {
      // The moon chunk is lazy: wait for it, then for the expected phase.
      await until(() => card.renderRoot.querySelector('.hp-moon')?.dataset.moonVisible === 'true');
      const moon = card.renderRoot.querySelector('.hp-moon');
      // #718: over "Follow the Sun" the moon is in the environment; over a
      // static background in its own sky layer, the first child of the scene.
      const stage = card.renderRoot.querySelector('.stage');
      const parent = scenario.bgMode === 'daynight'
        ? card.renderRoot.querySelector('.hp-day-cycle-env')
        : card.renderRoot.querySelector('.hp-moon-sky');
      const staticSky = scenario.bgMode === 'daynight' || (stage?.firstElementChild === parent
        && !card.renderRoot.querySelector('.hp-day-cycle-env'));
      if (moon.dataset.moonK !== scenario.moon.k || !parent || moon.parentElement !== parent || !staticSky) {
        throw new Error(`golden moon contract did not render: ${scenario.id} (k ${moon.dataset.moonK})`);
      }
      // Both fixed dates in this matrix are waxing (#1006), including Sydney.
      // Observe the rendered mask independently of moonPhasePath: the right
      // limb must be illuminated, the left one dark, and the art unmirrored.
      const mask = moon.querySelector('#hp-moon-phase path');
      if (!mask?.isPointInFill(new DOMPoint(480, 256))
          || mask.isPointInFill(new DOMPoint(32, 256))
          || [...moon.querySelectorAll('use')].some(use => use.hasAttribute('transform'))) {
        throw new Error(`golden waxing moon must change its mask, not mirror its art: ${scenario.id}`);
      }
      await frame();
    }
    if (scenario.dayCycle) {
      const environment = card.renderRoot.querySelector('.hp-day-cycle-env');
      const active = card.renderRoot.querySelector('.hp-day-cycle-bg.active');
      const paper = card.renderRoot.querySelector('.hp-paperg');
      if (environment?.dataset.dayCyclePhase !== scenario.dayCycle.phase
          || active?.dataset.dayCycleLayer !== scenario.dayCycle.phase
          || !active?.getAttribute('style')?.includes(scenario.dayCycle.top)
          || !paper) {
        throw new Error(`golden day-cycle contract did not render: ${scenario.id}`);
      }
    }
    if (scenario.vacuumLive) {
      await until(()=>!!card.renderRoot.querySelector('.vactrail .hybrid path.core'));
      const device=card._devices.find(item=>item.id==='golden-vacuum-trail');
      const info=card._vacTrailDiagnostics(device);
      if(info.provisional!==3 || !(info.rendered>0)
        || !card.renderRoot.querySelector('.vactrail .hybrid line.tip'))
        throw new Error(`golden live-tail contract is incomplete: ${scenario.id}`);
    } else if (scenario.vacuumTrail) {
      await until(() => !!card.renderRoot.querySelector('.vactrail [data-hp-plan-rotation-frame] > path.core'));
      const currentCore = card.renderRoot.querySelector('.vactrail [data-hp-plan-rotation-frame] > path.core');
      const previousCore = card.renderRoot.querySelector('.vactrail .prev path.core');
      const currentD = currentCore?.getAttribute('d') || '';
      const previousD = previousCore?.getAttribute('d') || '';
      const ink = currentCore && getComputedStyle(currentCore);
      if ((currentD.match(/M /g) || []).length !== 2
          || (currentD.match(/Q /g) || []).length < 4
          || (previousD.match(/Q /g) || []).length < 2
          || card.renderRoot.querySelector('.vactrail .case')
          || ink?.stroke !== 'rgb(100, 181, 246)'
          || ink?.strokeOpacity !== '0.7' || ink?.strokeWidth !== '0.9px') {
        throw new Error(`golden vacuum trail contract is incomplete: ${scenario.id}`);
      }
    }
    if (scenario.stage3Golden?.requireLiveLayers) {
      const renderer = card.renderRoot.querySelector('canvas[data-hp-plan-3d-ready]') && card._plan3dHost?.world;
      const shot = renderer && card._plan3dPresentation?.world;
      const live = shot ? {
        glow: shot.lights.filter(source => !source.sun && source.intensity > 0 && source.visible.length),
        sun: shot.lights.filter(source => source.sun && source.intensity > 0 && source.visible.length),
        fill: renderer.rooms.children,
        hover: renderer.roomHover?.children ?? [],
        decor: card._decorList.length && [...renderer.floorInk.children, ...renderer.furniture.children],
        vacuum: card.renderRoot.querySelectorAll('.vactrail, .vacpuck'),
      } : {
        glow: card.renderRoot.querySelectorAll('.glowlayer [data-glow-source]').length,
        sun: card.renderRoot.querySelectorAll('.sunlayer').length,
        fill: card.renderRoot.querySelectorAll('[data-hp="room"].filled').length,
        hover: card.renderRoot.querySelectorAll('[data-hp-live-room-hover]').length,
        decor: card.renderRoot.querySelectorAll('.decorlayer > *').length,
        vacuum: card.renderRoot.querySelectorAll('.vactrail, .vacpuck').length,
      };
      const missing = Object.entries(live).filter(([, item]) => !((item?.length ?? item) > 0));
      if (missing.length) {
        throw new Error(`Stage 4 combined golden lacks ${missing.map(([name]) => name).join(',')}: ${scenario.id}`);
      }
    }
    let panelHost = null;
    if (scenario.panelHost) {
      const panel = window.__goldenPanel;
      const panelRoot = panel?.shadowRoot;
      const shellPage = panelRoot?.querySelector('.page');
      const appbar = panelRoot?.querySelector('.appbar');
      const content = panelRoot?.querySelector('.content');
      const menu = card.renderRoot.querySelector('[data-hp="panel-menu"]');
      const menuExpected = !scenario.panelKioskUrl && panel?.hass?.kioskMode !== true
        && panel?.hass?.auth?.external?.config?.hasSidebar !== true
        && (panel?.narrow === true || panel?.hass?.dockedSidebar === 'always_hidden');
      const actionsOnly = card.renderRoot.querySelector('.hdr')?.dataset.panelFlow === '6';
      // #1371 keeps the native HA control separate from the disclosure.
      const menuTarget = menu;
      const firstVisible = [...card.renderRoot.querySelectorAll('.head button')].find(node => node.getBoundingClientRect().width > 0);
      const stage = card.renderRoot.querySelector('.stage');
      const empty = card.renderRoot.querySelector('.empty');
      const panelRect = panel?.getBoundingClientRect();
      const contentRect = content?.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const stageRect = stage?.getBoundingClientRect();
      if (card._kiosk !== !!scenario.panelKioskUrl
          || scenario.panelKioskUrl && (card._editorRuntime || card._onboardingRuntime
            || [...card.renderRoot.querySelectorAll('[data-hp="mode-tab"]')].some((tab) => tab.getClientRects().length))) {
        throw new Error(`golden panel route kiosk contract failed: ${scenario.id}`);
      }
      if (scenario.panelKioskPosition && (card._space !== fixture.config.spaces[scenario.panelKioskPosition - 1]?.id
          || !card._hasFixedFloor)) {
        throw new Error(`golden panel route position failed: ${scenario.id}`);
      }
      const horizontalOverflow = Math.max(
        0,
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        document.body.scrollWidth - document.body.clientWidth,
        shellPage ? shellPage.scrollWidth - shellPage.clientWidth : 0,
        content ? content.scrollWidth - content.clientWidth : 0,
      );
      if (!panel || !panelRoot || !shellPage || appbar || !content
          || panelRoot.querySelector('.toolbar,.title')
          || (menuExpected ? !menu : !!menu)
          || panel.shadowRoot.querySelectorAll('houseplan-card').length !== 1
          || card.panelHost !== true || card._config?.kiosk === true
          || card.renderRoot.querySelector('.head > .title')
          || menuExpected && (!menuTarget || menuTarget.getBoundingClientRect().width < 44
            || menuTarget.getBoundingClientRect().height < 44
            || !menu.getAttribute('aria-label')
            || firstVisible !== menuTarget)
          || horizontalOverflow > 1
          || !panelRect || panelRect.width <= 0 || panelRect.height <= 0
          || !contentRect || !cardRect
          || Math.abs(contentRect.width - cardRect.width) > 1
          || Math.abs(contentRect.height - cardRect.height) > 1
          || Math.abs(contentRect.top - panelRect.top) > 1
          || Math.abs(contentRect.height - panelRect.height) > 1) {
        throw new Error(`golden panel-host shell contract failed: ${scenario.id}`);
      }
      if (scenario.emptyPlan && !scenario.firstSpace) {
        if (!empty || card._model?.length !== 0 || card._canEdit
            || empty.querySelector('button') || card.renderRoot.querySelector('[data-editor-navigation]')
            || card.renderRoot.querySelector('hp-dialog')
            || card._editorRuntime || card._onboardingRuntime) {
          throw new Error(`golden panel read-only empty contract failed: ${scenario.id}`);
        }
      } else if (!stageRect || stageRect.width <= 0 || stageRect.height <= 0
          || stageRect.left < contentRect.left - 1 || stageRect.right > contentRect.right + 1
          || stageRect.top < contentRect.top - 1 || stageRect.bottom > contentRect.bottom + 1) {
        throw new Error(`golden panel stage contract failed: ${scenario.id}`);
      }
      if (scenario.mode === 'plan'
          && !card.renderRoot.querySelector('.editorchrome.open')) {
        throw new Error(`golden panel editor chrome did not open: ${scenario.id}`);
      }
      panelHost = {
        narrow: panel.narrow === true,
        innerMenu: menuExpected,
        outerReserve: false,
        panel: [panelRect.width, panelRect.height],
        content: [contentRect.width, contentRect.height],
        card: [cardRect.width, cardRect.height],
        stage: stageRect ? [stageRect.width, stageRect.height] : null,
        horizontalOverflow,
        emptyReadOnly: !!scenario.emptyPlan,
      };
    }
    await document.fonts?.ready;
    // Camera motion is intentionally visible in production, but reviewed
    // goldens own the settled UI. Never capture a timing-dependent RAF frame.
    await settleCamera(card);
    if (scenario.nativeFitBeforeCapture) {
      const dataReady = () => {
        const snapshot = card._renderDeviceSnapshot;
        return card._loadOk && !!card._norm && !!card._serverCfg && !!card._layout
          && card._booting === false && card._bootFading === false && card._bootSoft === false
          && card._continuity.state === 'steady' && !card._continuity.overlayVisible
          && !card._modeTransitionBusy && !card._cameraTransition?.active
          && card._writesPending === 0 && card._dirtyPos.size === 0 && card._sentPos.size === 0
          && !card._saveConfigDebounced.pending() && !card._persistLayout.pending()
          && snapshot?.sourceSequence === card._hassSequence && snapshot.geometry === card._cfgEpoch;
      };
      await until(dataReady);
      await card.updateComplete;
      const native = () => JSON.stringify([card._config, card._serverCfg, card._layout,
        card._cfgRev, card._layoutRev]);
      const facts = () => {
        const snapshot = card._renderDeviceSnapshot;
        return JSON.stringify([snapshot.sourceSequence, snapshot.geometry,
          [...snapshot.positions], [...snapshot.presentations]]);
      };
      const before = native(), beforeFacts = facts(), writeChain = card._writeChain;
      // A capture-fixture API call to the real Fit action. The responsive header
      // may hide its button; no forced click, camera assignment or timer is used.
      card._fitAll();
      await settleCamera(card);
      await until(dataReady);
      if (card._mode !== 'view' || card._space !== scenario.space
          || native() !== before || facts() !== beforeFacts || card._writeChain !== writeChain) {
        throw new Error(`golden native Fit changed lighting content: ${scenario.id}`);
      }
      const rect = node => {
        const value = node?.getBoundingClientRect();
        return value ? [value.x, value.y, value.width, value.height] : null;
      };
      nativeFitCapture = { intent: 'after-native-fit', fixtureApi: '_fitAll', dataReady: true,
        nativeContentUnchanged: true, config: { ...card._config },
        sourceSequence: card._renderDeviceSnapshot.sourceSequence, hassSequence: card._hassSequence,
        view: card._view ? { ...card._view } : null, zoom: card._zoom,
        viewBox: card.renderRoot.querySelector('svg.plan-svg')?.getAttribute('viewBox'),
        stageBounds: rect(card.renderRoot.querySelector('.stage')),
        wallBounds: rect(card.renderRoot.querySelector('.wallbodies')),
        markerBounds: [...card.renderRoot.querySelectorAll('.dev[data-id]')]
          .map(node => ({ id: node.getAttribute('data-id'), bounds: rect(node) })) };
    }
    if (scenario.uiKit1051) {
      if (scenario.uiKit1051 === 'device') {
        const device=card._devices.find(item=>item.id==='ui1051-lamp');
        if (!device) throw Error('UI-1051 device fixture missing');
        card._editorRuntime.properties.selectDevice(device);
      } else card._editorRuntime.properties.select('rect','ui-rect');
      await card.updateComplete; await frame();
      if (scenario.uiKit1051 === 'menu') {
        const node=card.renderRoot.querySelector('.decorlayer [data-id="ui-rect"]');
        const rect=node.getBoundingClientRect();
        node.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, composed: true, button: 2,
          clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2,
        }));
        await card.updateComplete; await frame();
      }
      const target=card.renderRoot.querySelector(scenario.uiKit1051==='color'?'.hp-properties'
        :scenario.uiKit1051==='menu'?'.hpf-context-menu':'.dev[data-id="ui1051-lamp"].sel');
      if (!target) throw Error(`UI-1051 focused surface missing: ${scenario.id}`);
    }
    return {
      space: card._space,
      mode: card._mode,
      ...(safeResizeCapture ? { safeResizeCapture } : {}),
      ...(nativeFitCapture ? { nativeFitCapture } : {}),
      devices: card._devices.length,
      dialog: !!card.renderRoot.querySelector('hp-dialog'),
      helpOpen: [...card.renderRoot.querySelectorAll('hp-help')]
        .some((help) => help.renderRoot?.querySelector('.trigger')?.getAttribute('aria-expanded') === 'true'),
      editorTray: card.renderRoot.querySelector('.editor-secondary-host.open .editor-secondary')
        ?.className || '',
      ...(panelHost ? { panelHost } : {}),
      defaultFloorWarning: window.__goldenEditor?.renderRoot
        ?.querySelector('[role="alert"]')?.textContent?.trim() || '',
      ...(scenario.sunRayPixels ? { sun: {
        raw: card.hass?.states?.['sun.sun']?.attributes || null,
        plan: card._planHass?.states?.['sun.sun']?.attributes || null,
        render: card._renderPlanHass?.states?.['sun.sun']?.attributes || null,
        north: card._effNorth(),
        enabled: card._effSunRays(),
        editing: card._editing,
        cachedRays: card._sunRaysCache?.rays?.length || 0,
      } } : {}),
    };
  }, { fixture, scenario, cardVersion, attemptKey: VERSION_RELOAD_ATTEMPT_KEY });
  if (scenario.rotation !== undefined) {
    result.rotation = await page.evaluate(({ expected, isIso }) => {
      const card = window.__goldenCard, root = card.renderRoot;
      const host = isIso ? card._plan3dHost : undefined;
      const camera = host?.viewport.painted?.camera;
      if (camera) {
        const box = host.canvas.getBoundingClientRect();
        const at = (x, z, height = 0) => camera.position.clone().set(x, height, z).project(camera);
        const origin = at(500, 400), along = at(600, 400), upright = at(500, 400, 100);
        if (!host.world.floorInk.children.length && !host.world.furniture.children.length)
          throw Error('rotation frame has no painted 3D decor');
        const sceneCamera = card._renderIsoScene?.camera;
        if (sceneCamera?.perspective?.heightDepth !== undefined) {
          const yaw = expected % 90 === 45 ? (expected + 45) % 360 : expected + 35;
          const angle = yaw * Math.PI / 180;
          const cos = Math.cos(angle), sin = Math.sin(angle);
          const floorScale = Math.sin(40 * Math.PI / 180);
          const [cx, cy] = sceneCamera.perspective.center;
          const [ox, oy] = sceneCamera.origin;
          // At the lens centre, perspective preserves the directions of both
          // floor axes. Away from the centre their screen slopes vary by depth.
          const rx = (cx - ox) / sceneCamera.xyScale;
          const ry = (cy - oy) / sceneCamera.xyScale / floorScale;
          const centre = [ox + cos * rx + sin * ry, oy - sin * rx + cos * ry];
          const base = at(...centre);
          const raised = at(...centre, 100);
          const direction = point => {
            const dx = (point.x - base.x) * box.width, dy = (base.y - point.y) * box.height;
            const length = Math.hypot(dx, dy);
            if (!(length > 1)) throw Error('painted perspective axis has no length');
            return [dx / length, dy / length];
          };
          const axes = [direction(at(centre[0] + 100, centre[1])), direction(at(centre[0], centre[1] + 100))];
          const follows = (axis, x, y) => axis.every((v, i) => Math.abs(v - [x, y][i] / Math.hypot(x, y)) < .001);
          if (!camera.isPerspectiveCamera || host.presentation.preset.rotDeg !== yaw ||
              Math.abs(raised.x - base.x) > 1e-5 || !(raised.y > base.y) ||
              !follows(axes[0], cos, sin * floorScale) || !follows(axes[1], -sin, cos * floorScale))
            throw Error(`painted perspective axes do not follow ${expected}: ${axes}`);
          return { expected, yaw, direction: axes[0], renderer: 'webgl' };
        }
        if (expected % 90 === 45) {
          const yaw = (expected + 45) % 360;
          if (!camera.isPerspectiveCamera || host.presentation.preset.rotDeg !== yaw
              || Math.abs(upright.x - origin.x) > 1e-5 || !(upright.y > origin.y))
            throw Error('WebGL direct camera must keep wall edges upright');
          return { expected, yaw, renderer: 'webgl' };
        }
        const dx = (along.x - origin.x) * box.width, dy = (origin.y - along.y) * box.height;
        const length = Math.hypot(dx, dy), direction = [dx / length, dy / length];
        const angle = (expected + 35) * Math.PI / 180, x = Math.cos(angle), y = Math.sin(angle) * Math.sin(40 * Math.PI / 180);
        const expectedLength = Math.hypot(x, y);
        if (!(length > 1) || direction.some((v, i) => Math.abs(v - [x, y][i] / expectedLength) > .001))
          throw Error(`painted WebGL axis does not follow ${expected}: ${direction}`);
        return { expected, direction, length, renderer: 'webgl' };
      }
      if (isIso && expected % 90 === 45) {
        const scene = card._renderIsoScene;
        const floor = root.querySelector('[data-hp-iso-perspective-floor] .iso-floor-scene');
        const expectedYaw = (expected + 45) % 360;
        if (!floor?.querySelector('.hp-paper') || !scene?.camera.perspective || scene.camera.rotDeg !== expectedYaw)
          throw Error('missing projective floor or direct camera');
        const sides = scene.geometry.sides;
        if (!sides.length || sides.some(({points:[a,b,c,d]}) => Math.abs(a[0]-d[0]) > 1e-8 || Math.abs(b[0]-c[0]) > 1e-8))
          throw Error('the direct camera must keep wall edges upright');
        return {expected,yaw:expectedYaw,verticalEdges:sides.length*2};
      }
      const layer = root.querySelector('.decorlayer'), matrix = layer?.getScreenCTM();
      if (!matrix || !layer.children.length) throw Error('rotation frame has no painted decor');
      const a = new DOMPoint(0, 0).matrixTransform(matrix);
      const b = new DOMPoint(100, 0).matrixTransform(matrix);
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const direction = [(b.x - a.x) / length, (b.y - a.y) / length];
      const angle = (expected + (isIso ? 35 : 0)) * Math.PI / 180;
      const x = Math.cos(angle);
      const y = Math.sin(angle) * (isIso ? Math.sin(40 * Math.PI / 180) : 1);
      const expectedLength = Math.hypot(x, y);
      const axis = [x / expectedLength, y / expectedLength];
      if (!(length > 1) || direction.some((value, i) => Math.abs(value - axis[i]) > .001))
        throw Error(`painted plan axis does not follow ${expected}: ${direction}`);
      return { expected, direction, length };
    }, { expected: scenario.rotation, isIso: scenario.projection === 'iso' });
  }
  if (scenario.isoBadgeDepth) {
    result.isoBadgeDepth = await page.evaluate((ids) => {
      const card = window.__goldenCard, root = card.renderRoot;
      const stage = root.querySelector('.stage.projection-iso[data-hp-iso-floor-markers]');
      if (!stage) throw Error('badge depth witness needs the raised 2.5D plane');
      const host = card._plan3dHost, camera = host?.viewport.painted?.camera;
      if (camera) {
        const painted = host.world.markers.markers;
        const rows = ids.map(id => {
          const device = host.markers.find(marker => marker.id === id);
          if (device?.faces.length !== 2) throw Error(`missing native icon/badge pair: ${id}`);
          const marker = root.querySelector(`.dev[data-id="${CSS.escape(id)}"]`);
          const badge = marker?.querySelector('.value-badge');
          const text = badge?.querySelector('.value-badge-content');
          if (!badge || !text) throw Error(`missing authored badge: ${id}`);
          const style = getComputedStyle(badge);
          const face = device.faces[1], measured = parseFloat(style.width) / parseFloat(style.height);
          const aspect = (face.right - face.left) / (face.bottom - face.top);
          if (Math.abs(aspect - measured) > .035)
            throw Error(`3D capsule uses a different badge layout: ${id} (${aspect} vs ${measured})`);
          const glyph = face.glyph, size = parseFloat(getComputedStyle(text).fontSize);
          if (glyph?.kind !== 'text' || Math.abs(glyph.fraction - size / parseFloat(style.height)) > .02)
            throw Error(`3D badge text does not match the authored font size: ${id}`);
          const poses = device.faces.map((face, i) => {
            const body = painted.get(id + ':' + i)?.body;
            if (!body?.material.every(m => m.depthTest && m.depthWrite))
              throw Error(`badge/cap is not using the depth buffer: ${id}`);
            const p = body.position.clone();
            p.x += (face.left + face.right) / 2 * device.diameter;
            p.z += (face.top + face.bottom) / 2 * device.diameter;
            return p.project(camera);
          });
          const depth = poses[0].z - poses[1].z, screen = poses[0].y - poses[1].y;
          if (Math.abs(depth) < 1e-6 || Math.abs(screen) < .003 || (depth > 0) !== (screen > 0))
            throw Error(`WebGL badge depth disagrees with projected centres: ${id}`);
          return { id, nearer: depth > 0, depth, renderer: 'webgl' };
        });
        if (!rows.some(row => row.nearer) || !rows.some(row => !row.nearer))
          throw Error('badge depth witness must include near and far badges');
        return rows;
      }
      const rows = ids.map(id => {
        const device = stage.querySelector(`.dev[data-id="${CSS.escape(id)}"]`);
        const core = device?.querySelector('.device-core');
        const badge = device?.querySelector('.device-sections .value-badge');
        const coreBox = core?.getBoundingClientRect(), badgeBox = badge?.getBoundingClientRect();
        if (!coreBox?.width || !badgeBox?.width) throw Error(`missing icon/badge pair: ${id}`);
        const depth = badgeBox.y + badgeBox.height / 2 - coreBox.y - coreBox.height / 2;
        const nearer = depth > 0;
        const order = Number(getComputedStyle(badge).zIndex) - Number(getComputedStyle(core).zIndex);
        if (Math.abs(depth) < 1 || !Number.isFinite(order) || order === 0 || (order > 0) !== nearer)
          throw Error(`badge paint order disagrees with the projected centres: ${id} (depth ${depth}, layer difference ${order})`);
        return { id, nearer, depth, order };
      });
      if (!rows.some(row => row.nearer) || !rows.some(row => !row.nearer))
        throw Error('badge depth witness must include near and far badges');
      return rows;
    }, scenario.markerOverrides.map(marker => marker.id));
  }
  if (scenario.id.startsWith('plan-rotation-phone-')) {
    result.phoneHeader = await page.evaluate((scenario) => {
      const root = window.__goldenCard.renderRoot, head = root.querySelector('.head');
      const bounds = head.getBoundingClientRect();
      const floor = root.querySelector('[data-hp="space-select"]')?.shadowRoot
        ?.querySelector('[data-hp="select-trigger"]');
      const shown = element => element && element.getBoundingClientRect().width > 0;
      const targets = [floor, ...head.querySelectorAll('button')].filter(shown);
      const actionsOnly = head.parentElement.dataset.panelFlow === '6';
      const trigger = head.querySelector('[data-hp="header-actions-trigger"]');
      const controls = [...head.querySelectorAll('button')].filter(shown);
      if (!floor || !shown(floor) || !head.querySelector('[data-hp="rotate-right"]')
          || (actionsOnly ? controls.length !== 1 || controls[0] !== trigger
            : !targets.some(target => target.dataset.hp === 'rotate-right'))
          || head.querySelector('[data-hp="header-menu"]')) throw Error('shared phone header controls are missing');
      const rows = [];
      for (const target of targets) {
        const r = target.getBoundingClientRect(), y = r.y + r.height / 2;
        if (r.width < 43.99 || r.height < 43.99 || r.x < bounds.x - .1
            || r.right > bounds.right + .1 || r.y < bounds.y - .1 || r.bottom > bounds.bottom + .1)
          throw Error(`phone target is clipped or too small: ${target.dataset.hp}`);
        if (!rows.some(value => Math.abs(value - y) < 1)) rows.push(y);
      }
      const isEditor = (scenario.mode ?? 'view') !== 'view';
      const ownedClose = head.querySelector('[data-hp="editor-close"]');
      if (isEditor && !ownedClose) throw Error('phone editor close command is missing');
      const close = !isEditor ? null : actionsOnly ? root.querySelector('.editbar-end [data-hp="editor-close"]') : ownedClose;
      if (isEditor) {
        if (!close) throw Error('phone editor close is missing');
        const r = close.getBoundingClientRect(), limit = actionsOnly ? root.querySelector('ha-card').getBoundingClientRect() : bounds;
        const size = actionsOnly ? 40 : 44;
        if (Math.abs(r.width-size) > .01 || Math.abs(r.height-size) > .01 || r.x < limit.x - .1
            || r.right > limit.right + .1 || r.y < limit.y - .1 || r.bottom > limit.bottom + .1)
          throw Error('phone editor close is clipped or incorrectly sized');
        if (actionsOnly) {
          const stack = [...close.parentElement.querySelectorAll('button')].map(el=>({el,r:el.getBoundingClientRect()}))
            .filter(item=>item.r.width).sort((a,b)=>a.r.y-b.r.y);
          if(stack.length!==3 || stack[0].el!==close || stack.some((item,i)=>Math.abs(item.r.width-40)>.01
              || Math.abs(item.r.height-40)>.01 || Math.abs(item.r.x-r.x)>.01
              || i>0 && Math.abs(item.r.y-stack[i-1].r.y-44)>.01))
            throw Error('compact editor controls must be Close/Undo/Redo in one40px column');
        }
      }
      if (!rows.length || rows.length > (actionsOnly ? 1 : 2) || head.scrollWidth > bounds.width + 1 || document.documentElement.scrollWidth > innerWidth)
        throw Error(`phone header layout is invalid: ${rows.length} rows, height ${bounds.height}`);
      const rect = close?.getBoundingClientRect();
      return { actionsOnly, rows: rows.length, height: bounds.height, width: bounds.width,
        close: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          color: getComputedStyle(close).color, opacity: getComputedStyle(close).opacity } : null };
    }, scenario);
  }
  if (scenario.headerSpaces) {
    await page.waitForFunction(() => !!window.__goldenCard.renderRoot
      .querySelector('[data-hp="space-select"]')?.shadowRoot?.querySelector('[data-hp="select-trigger"]'));
    const picker = page.locator('houseplan-card [data-hp="space-select"]');
    if (scenario.headerSpaces.open) {
      await picker.locator('[data-hp="select-trigger"]').click();
      await page.waitForFunction(() => {
        const menu = window.__goldenCard.renderRoot.querySelector('[data-hp="space-select"]')
          ?.shadowRoot?.querySelector('[data-hp="select-menu"]');
        return menu?.classList.contains('visible') && getComputedStyle(menu).opacity === '1';
      });
    }
    result.headerSpaces = await picker.evaluate((host, scenario) => {
      const field = host.querySelector('select'), root = host.shadowRoot;
      const button = root.querySelector('[data-hp="select-trigger"]');
      const bounds = button.getBoundingClientRect(), style = getComputedStyle(button);
      const standalone = host.closest('.hdr')?.dataset.panelFlow === '6';
      const rightRadius = standalone ? '7px' : '0px';
      if (field.value !== scenario.space || !button.textContent.includes(scenario.headerSpaces.title)
          || Math.abs(bounds.height - 44) > .5 || host.getAttribute('variant') !== 'header'
          || style.borderTopLeftRadius !== '7px' || style.borderBottomLeftRadius !== '7px'
          || style.borderTopRightRadius !== rightRadius || style.borderBottomRightRadius !== rightRadius
          || style.visibility !== 'visible' || style.opacity === '0')
        throw new Error(`compact floor field is not visibly usable: ${scenario.id}`);
      if (scenario.headerSpaces.open) {
        const menu = root.querySelector('[data-hp="select-menu"]'), rect = menu.getBoundingClientRect();
        if (button.getAttribute('aria-expanded') !== 'true' || !menu.classList.contains('visible')
            || rect.left < 0 || rect.right > innerWidth + 1
            || ![...menu.querySelectorAll('[role="option"]')].some(option => option.dataset.id === scenario.space))
          throw new Error(`compact floor menu is not visibly usable: ${scenario.id}`);
      }
      return { value: field.value, width: bounds.width, height: bounds.height, open: scenario.headerSpaces.open };
    }, scenario);
  }
  if (scenario.tabDrag) {
    const drag = await page.evaluate((placement) => {
      const card = window.__goldenCard;
      const tabs = [...card.renderRoot.querySelectorAll('[data-hp="space-tab"]')];
      if (tabs.length < 3) throw new Error('golden tab drag requires at least three spaces');
      const source = placement === 'before' ? tabs.at(-1) : tabs[0];
      const target = placement === 'before' ? tabs[0] : tabs.at(-1);
      const point = (element) => {
        const rect = element.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      };
      window.__goldenTabTrustedMove = false;
      window.__goldenTabCapturedTargetId = null;
      card.renderRoot.querySelector('.tabs').addEventListener('pointermove', (event) => {
        if (!event.buttons || !event.isTrusted) return;
        window.__goldenTabTrustedMove = true;
        window.__goldenTabCapturedTargetId = event.target
          ?.closest?.('[data-hp="space-tab"]')?.dataset?.id || null;
      }, { capture: true });
      return {
        sourceId: source.dataset.id,
        targetId: target.dataset.id,
        source: point(source),
        target: point(target),
      };
    }, scenario.tabDrag);
    await page.mouse.move(drag.source.x, drag.source.y);
    await page.mouse.down();
    await page.mouse.move(drag.target.x, drag.target.y, { steps: 5 });
    const state = await page.evaluate(async ({ expected, sourceId, targetId }) => {
      const card = window.__goldenCard;
      await card.updateComplete;
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
      const source = [...card.renderRoot.querySelectorAll('[data-hp="space-tab"]')]
        .find((tab) => tab.dataset.id === sourceId);
      const target = [...card.renderRoot.querySelectorAll('[data-hp="space-tab"]')]
        .find((tab) => tab.dataset.id === targetId);
      const targetRect = target?.getBoundingClientRect();
      const shadow = getComputedStyle(target).boxShadow;
      const insetX = Number(shadow.match(
        /([+-]?\d+(?:\.\d+)?)px\s+0px\s+0px\s+0px\s+inset/,
      )?.[1] || 0);
      const ok = window.__goldenTabTrustedMove
        && window.__goldenTabCapturedTargetId === sourceId
        && card._tabDrag?.id === sourceId
        && card._tabDrag?.targetId === targetId
        && card._tabDrag?.placement === expected
        && source?.classList.contains('dragging')
        && target?.classList.contains(`drop-${expected}`)
        && !target?.classList.contains(`drop-${expected === 'before' ? 'after' : 'before'}`)
        && targetRect?.width > 0 && targetRect?.height > 0
        && (expected === 'before' ? insetX > 0 : insetX < 0);
      return {
        ok,
        trusted: window.__goldenTabTrustedMove,
        capturedTargetId: window.__goldenTabCapturedTargetId,
        sourceId,
        targetId,
        placement: card._tabDrag?.placement || null,
        targetSize: targetRect ? [targetRect.width, targetRect.height] : null,
        insetX,
      };
    }, { expected: scenario.tabDrag, sourceId: drag.sourceId, targetId: drag.targetId });
    if (!state.ok) {
      throw new Error(`semantic golden tab drag failed: ${JSON.stringify(state)}`);
    }
    result.tabDrag = state;
  }
  if (scenario.hoverDevice) {
    const point = await page.evaluate((id) => {
      const marker = window.__goldenCard?.renderRoot?.querySelector(
        `[data-hp="device"][data-id="${CSS.escape(id)}"]`,
      );
      if (!marker) return null;
      const rect = marker.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }, scenario.hoverDevice);
    if (!point) throw new Error(`golden hover device missing: ${scenario.hoverDevice}`);
    await page.mouse.move(point.x, point.y);
    // Device hover has a dwell period. Capture the shown state, not the
    // pending visit; hiding it below must also retire an already shown tip.
    await page.locator('[data-hp="live-tooltip"]').waitFor({ state: 'visible' });
    if (scenario.hideHoverTooltip) {
      await page.evaluate(async () => {
        const card = window.__goldenCard;
        card._tip = null;
        card.requestUpdate();
        await card.updateComplete;
      });
    }
  }
  if (scenario.hoverStair) {
    const point = await page.evaluate((id) => {
      const stair = window.__goldenCard?.renderRoot?.querySelector(
        `[data-hp="stair"][data-id="${CSS.escape(id)}"] .hp-stair-hit`,
      );
      if (!stair) return null;
      const rect = stair.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }, scenario.hoverStair);
    if (!point) throw new Error(`golden hover stair missing: ${scenario.hoverStair}`);
    await page.mouse.move(point.x, point.y);
  }
  if (scenario.deviceAlerts) result.markerAlerts = await prepareMarkerAlerts(page, scenario);
  if (scenario.externalAlert) {
    const face = page.locator('[data-hp="device"][data-id="appliance"]');
    await installExternalAlertFixture(page, '__goldenCard');
    await page.evaluate(signal => window.__publishExternalAlerts([signal]),
      externalSignal('appliance', scenario.externalAlert));
    const indicator = scenario.externalAlert === 'alarm' ? '.device-pulse.alarm' : '.device-attention';
    await face.locator(indicator).waitFor({ state: 'attached' });
    await face.click();
    const reason = page.locator(`hp-dialog[data-kind="info"] .device-issues.${scenario.externalAlert} [data-cause^="ha-alert:"]`);
    await reason.getByText('Температура выше порога').waitFor();
  }
  if (scenario.deviceIssues) {
    const alarm = scenario.deviceIssues === 'alarm';
    const face = page.locator('[data-hp="device"][data-id="appliance"]');
    if (!await face.locator('.device-core ha-icon').evaluate(icon =>
      !!icon.shadowRoot?.querySelector('path')?.getAttribute('d'))) {
      throw new Error('golden appliance icon has no painted path');
    }
    const warningCount = await face.locator('.device-maintenance').count();
    const alarmCount = await face.locator('.device-pulse.alarm').count();
    if (warningCount !== (alarm ? 0 : 1) || alarmCount !== (alarm ? 1 : 0)) {
      throw new Error('golden maintenance/alarm priority is incorrect');
    }
    if (!alarm && !await face.locator('.device-maintenance ha-icon').evaluate(icon =>
      !!icon.shadowRoot?.querySelector('path')?.getAttribute('d'))) {
      throw new Error('golden maintenance glyph has no painted path');
    }
  }
  if (scenario.dialog === 'device-issues') {
    await page.locator('[data-hp="device"][data-id="appliance"]').click();
    await page.locator('hp-dialog[data-kind="info"] .device-issue').first().waitFor();
    const count = await page.locator('hp-dialog[data-kind="info"] .device-issue').count();
    if (count !== (scenario.deviceIssues === 'alarm' ? 2 : 1)) throw new Error('golden device issue explanation missing');
    // The clicked marker moves when fit bounds change. Its old pointer point
    // can then land on an unrelated disclosure inside the new modal. These
    // scenes own the card content, not an accidental summary hover.
    await page.mouse.move(0, 0);
  }
  if (scenario.batteryBoard) result.batteryBoard = await prepareBatteryBoard(page, scenario);
  if (scenario.deviceContacts) result.deviceContacts = await prepareDeviceContacts(page);
  if (scenario.deviceContactResize) result.deviceContactResize = await prepareDeviceContactResize(page, scenario.deviceContactResize);
  if (scenario.approvedUi) result.approvedUi = await prepareApprovedUi(page, scenario);
  if (scenario.offlineBoard) result.offlineBoard = await prepareDeviceOfflineBoard(page);
  if (scenario.revealHiddenDevices) {
    // #919 enters through the same native header action as the user. No
    // private visibility writes: a missing/wrong face fails before capture.
    await page.waitForFunction(() => !window.__goldenCard._modeTransitionBusy && !window.__goldenCard._cameraTransition.active);
    await page.locator('houseplan-card').locator('[data-hp="hidden-devices"]').click();
    await page.waitForFunction((ids) => {
      const card = window.__goldenCard;
      return ids.every(id => {
        const face = card.renderRoot.querySelector(`.dev[data-id="${id}"]`);
        const saved = card._serverCfg.markers.find(marker => marker.id === id);
        return face && !face.classList.contains('ghost') && saved?.hidden === true;
      });
    }, scenario.revealHiddenDevices);
    if (scenario.hiddenDisabledDevice) await page.waitForFunction(id =>
      !!window.__goldenCard.renderRoot.querySelector(`.dev.ha-disabled.ghost[data-id="${id}"]`), scenario.hiddenDisabledDevice);
    if (scenario.revealHiddenLedMarker) await page.waitForFunction(id =>
      !!window.__goldenCard.renderRoot.querySelector(`[data-led-strip][data-marker="${id}"]`)
        && !window.__goldenCard.renderRoot.querySelector(`.dev[data-id="${id}"]`), scenario.revealHiddenLedMarker);
    await page.mouse.move(0, 0);
  }
  if (scenario.nodeMenuTool) {
    await page.waitForFunction(() => !window.__goldenCard._modeTransitionBusy);
    await page.locator('houseplan-card').locator(`[data-hp="tool"][data-tool="${scenario.nodeMenuTool}"]`).click();
    const point = await page.evaluate(() => {
      const svg = window.__goldenCard.renderRoot.querySelector('svg.plan-svg');
      const scale = window.__goldenSourceScale;
      const p = new DOMPoint(140 * scale, 680 * scale).matrixTransform(svg.getScreenCTM());
      return { x: p.x, y: p.y };
    });
    await page.mouse.click(point.x, point.y, { button: 'right' });
    const action = page.locator('houseplan-card').locator('[data-hp="node-context-menu"]:not([inert]) [data-action="node-delete"]');
    await action.waitFor();
    if (!await action.isDisabled() || !/two walls/i.test(await action.innerText()))
      throw Error('Node endpoint must visibly explain its degree refusal under Walls');
    result.nodeMenu = await page.evaluate(() => ({ tool: window.__goldenCard._tool,
      handles: [...window.__goldenCard.renderRoot.querySelectorAll('.hp-node-handle')].filter(node=>{
        const r=node.getBoundingClientRect();
        return r.width>0&&r.height>0&&!node.closest('[inert]')&&(node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})
          || node.getRootNode().elementFromPoint(r.x+r.width/2,r.y+r.height/2)===node);
      }).length }));
    if (result.nodeMenu.tool !== scenario.nodeMenuTool || result.nodeMenu.handles !== 0)
      throw Error('Node menu must retain the selected non-Select tool without enabling Move');
  }
  if (scenario.menu1608) result.menu1608 = await prepareContextMenu1608(page, scenario);
  if (scenario.batteryZigbeeOverlap) result.batteryZigbeeOverlap = await prepareBatteryZigbeeOverlap(page);
  if (scenario.zigbeeLed) result.zigbeeLed = await prepareZigbeeLed(page);
  if (scenario.lightModels) result.lightModels = await prepareLightModels(page, scenario);
  if (scenario.vacuumHistory) result.vacuumHistory = await prepareVacuumHistoryGolden(page,scenario);
  if (scenario.decorMultiselect) result.decorMultiselect = await prepareDecorMultiselect(page,scenario);
  if (scenario.uiLab1081) result.uiLab1081 = await prepareUiLab1081(page, scenario);
  if (scenario.viewDeviceMenu) result.viewDeviceMenu = await prepareViewDeviceMenu(page, scenario);
  if (scenario.emptyPlan) {
    await page.locator('[data-hp=empty] :is([data-hp=convert-space], hp-plan-converter-info a)').waitFor();
    if (scenario.firstSpace === 'floors') {
      await page.locator('[data-hp=import-floors]').click();
      await page.locator('hp-dialog[data-kind=import]').waitFor();
    }
    await page.mouse.move(2, 2);
  }
  if (scenario.directLqi) {
    for (const [id, lqi] of Object.entries(scenario.directLqi)) {
      const line = page.locator('houseplan-card').locator(`[data-hp="device"][data-id="${id}"] .lqi`);
      await line.filter({ hasText: String(lqi) }).waitFor();
      if ((await line.textContent()).trim() !== String(lqi)) throw new Error(`direct LQI frame missing ${id}=${lqi}`);
    }
    result.directLqi = { values: scenario.directLqi, diagnosticStatesAbsent: true };
  }
  if (scenario.id === 'geometry-plan-editor-dark'
      || scenario.id === 'safe-resize-handles-clamp-light'
      || scenario.id === 'safe-resize-handles-clamp-dark') {
    result.planKeyboardFocus = await preparePlanKeyboardCapture(page, scenario);
  }
  if (scenario.interiorWindow) result.interiorWindowLight = await prepareInteriorWindowLight(
    page, fixture.windowLightProbes, !!scenario.interiorWindow.led,
  );
  if (scenario.closedDoor) {
    if (scenario.closedDoor.open) {
      result.closedDoorLight = await inspectClosedDoorLight(page, fixture.doorLightProbes);
      if (!result.closedDoorLight.target || !result.closedDoorLight.shadow) throw new Error('Open door must light both sides');
    } else result.closedDoorLight = await prepareClosedDoorLight(page, fixture, scenario.closedDoor);
  }
  if(scenario.sunTransparent)result.sunTransparent=await prepareSunTransparent(page,!!scenario.sunTransparent.sealed);
  if (scenario.externalScreens) await prepareExternalScreens(page, scenario);
  if (scenario.staticWallOpenings) result.staticWallOpenings = await prepareStaticWallOpenings(page,scenario);
  if (scenario.resizeJunction) result.resizeJunction = await prepareResizeJunctions(page,scenario);
  if (scenario.deviceIconPicker) result.deviceIconPicker=await prepareDeviceIconPicker(page,scenario.deviceIconPickerState);
  return result;
}

export async function goldenClip(page, capture) {
  if (capture === 'page') return null;
  if (capture === 'battery-zigbee-overlap') return batteryZigbeeClip(await batteryZigbeeProbe(page), page.viewportSize());
  return page.evaluate((captureKind) => {
    const card = window.__goldenCard;
    const selector=captureKind==='static-wall-openings'?'.hp-static-stage':captureKind==='vacuum-history'?'.vacuum-history':captureKind==='ui-1051-color'?'.hp-properties':captureKind==='ui-1051-menu'?'.hpf-context-menu'
      :captureKind==='ui-1051-device'?'.dev[data-id="ui1051-lamp"]':'.stage';
    const target = card?.renderRoot?.querySelector(selector);
    if (!target) throw new Error('golden stage capture target missing');
    const rect = target.getBoundingClientRect();
    if (captureKind === 'sun-window') {
      // Stable crop around the exterior window and the first part of its ray:
      // deliberately excludes room labels and device markers, whose font/icon
      // rasterisation would add noise unrelated to the visual contract.
      return {
        x: Math.max(0, Math.floor(rect.left + rect.width * 0.10)),
        y: Math.max(0, Math.floor(rect.top + rect.height * 0.02)),
        width: Math.max(1, Math.ceil(rect.width * 0.35)),
        height: Math.max(1, Math.ceil(rect.height * 0.25)),
      };
    }
    const pad = captureKind==='ui-1051-device'?20:captureKind==='ui-1051-menu'?12:2;
    const x = Math.max(0, Math.floor(rect.left - pad));
    const y = Math.max(0, Math.floor(rect.top - pad));
    const right = Math.min(window.innerWidth, Math.ceil(rect.right + pad));
    const bottom = Math.min(window.innerHeight, Math.ceil(rect.bottom + pad));
    return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
  }, capture);
}
