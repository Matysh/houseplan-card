// #239 / #1844: equivalent plans share physical dimensions and a personal snap step.
import { launch, checkAll, finish } from './serve.mjs';
import { coherentGridScaleStaticPatch } from './grid-scale-static-fixture.mjs';

const dpr = process.argv.includes('--dpr2') ? 2 : 1;
const { page, browser } = await launch({ width: 1000, height: 860 }, dpr, [], {
  reducedMotion: 'reduce',
});

await page.evaluate(async () => {
  const card = window.__card;
  const base = {
    id: 'f1', title: 'Grid invariant', plan_url: '/assets/f1.svg', plan_aspect: 1.25,
    view_box: [0, 0, 1, 1], cell_cm: 5,
    settings: {
      show_borders: true, show_names: true, fill_mode: 'custom',
      custom_fill: { c: '#d8e2e8', a: 0.22 }, room_color: '#2d8fce', room_opacity: 0.8,
      hide_decor: false, hide_openings: false, glow_enabled: true, sun_rays: false,
    },
    rooms: [{
      id: 'r1', name: 'Living room', area: 'living_room',
      poly: [[0.10, 0.12], [0.90, 0.12], [0.90, 0.88], [0.10, 0.88]],
    }, {
      id: 'grid-adjacent', name: 'Adjacent room', area: null,
      poly: [[0.62, 0.02], [0.86, 0.02], [0.86, 0.12], [0.62, 0.12]],
    }],
    open_spans: [{ a: [0.72, 0.12], b: [0.82, 0.12] }],
    openings: [
      { id: 'grid-door', type: 'door', x: 0.50, y: 0.12, angle: 0, length: 0.16 },
      { id: 'grid-window', type: 'window', x: 0.90, y: 0.48, angle: 90, length: 0.14 },
      { id: 'grid-gate', type: 'gate', x: 0.38, y: 0.88, angle: 0, length: 0.22 },
    ],
    partitions: [{ id: 'grid-partition', a: [0.28, 0.34], b: [0.72, 0.34], cm: 15 }],
    wall_columns: [{ id: 'grid-column', shape: 'circle', center: [0.72, 0.68], cm: 32 }],
    decor: [{
      id: 'grid-decor', kind: 'line', x1: 0.20, y1: 0.72, x2: 0.58, y2: 0.72,
      color: '#6b4d32', opacity: 0.9, width_cm: 1.2, line_style: 'dashed',
    }],
  };
  const baseLayout = {
    d_light1: { s: 'f1', x: 0.24, y: 0.24 },
    d_lamp: { s: 'f1', x: 0.42, y: 0.54 },
    d_tv: { s: 'f1', x: 0.70, y: 0.54 },
    d_temp: { s: 'f1', x: 0.72, y: 0.24 },
  };
  const sharedLayout = card._layout;
  await card._ensureEditorRuntime();
  const runtime = card._editorRuntime;
  const originalGridLevels = runtime._gridLevels.bind(runtime);
  const scalePoint = (point, factor) => point.map((value) => value * factor);
  const scaledFixture = (cellCm) => {
    const factor = 5 / cellCm;
    const space = structuredClone(base);
    space.cell_cm = cellCm;
    space.view_box = [0, 0, factor, factor];
    space.plan_scale_x = factor;
    space.plan_scale_y = factor;
    // Keep an intentionally transformed backdrop in both fixtures. The 1.25
    // image starts at y=.1; both its offset and that origin scale physically.
    space.plan_x = 0.02 * factor;
    space.plan_y = 0.11 * factor - 0.1;
    space.rooms.forEach((room) => { room.poly = room.poly.map((point) => scalePoint(point, factor)); });
    space.open_spans.forEach((span) => {
      span.a = scalePoint(span.a, factor);
      span.b = scalePoint(span.b, factor);
    });
    space.openings.forEach((opening) => {
      opening.x *= factor; opening.y *= factor; opening.length *= factor;
    });
    space.partitions.forEach((partition) => {
      partition.a = scalePoint(partition.a, factor);
      partition.b = scalePoint(partition.b, factor);
    });
    space.wall_columns.forEach((column) => { column.center = scalePoint(column.center, factor); });
    space.decor.forEach((shape) => {
      for (const key of ['x1', 'y1', 'x2', 'y2']) shape[key] *= factor;
    });
    return { space, factor };
  };
  const settle = async () => {
    card.requestUpdate();
    await card.updateComplete;
    for (let index = 0; index < 3; index++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    // Room paths deliberately animate between View and Plan styles for 120 ms.
    // Compare settled render states, not two different interpolation frames.
    await new Promise((resolve) => setTimeout(resolve, 150));
  };
  window.__applyGridScaleFixture = async (cellCm, mode = 'view', projection = 'flat', showGrid = false) => {
    await window.__hpTest.setMode(mode);
    const { space, factor } = scaledFixture(mode === 'view' ? cellCm : 1);
    if (cellCm === 1 || mode !== 'view') space.coordinate_version = 1;
    card._serverCfg.spaces.splice(0, card._serverCfg.spaces.length, space);
    card._space = 'f1';
    for (const key of Object.keys(sharedLayout)) delete sharedLayout[key];
    Object.assign(sharedLayout, Object.fromEntries(Object.entries(baseLayout).map(([id, pos]) => [id, {
      ...pos, x: pos.x * factor, y: pos.y * factor,
    }])));
    card._layout = sharedLayout;
    card._cfgEpoch++;
    card._modelCache = null;
    card._frame = null;
    card._view = null;
    card._showFar = false;
    card._regSignature = '';
    card._maybeRebuildDevices();
    // Keep raster comparisons independent of dot antialiasing. Exercise the
    // unmasked SVG tiles, camera and snap operation separately below.
    runtime._gridLevels = mode === 'view' || showGrid ? originalGridLevels : () => null;
    card._gridLevels = () => runtime._gridLevels();
    await window.__hpHarnessProjection(card, projection);
    card._isoFallback.clear();
    card._isoGeometryCache.clear();
    await settle();
    if (mode === 'decor') await window.__hpTest.setTool('backdrop');
    if (mode === 'plan') await window.__hpTest.setTool('draw');
    card._fitAll();
    await settle();
  };
  window.__gridScaleMetrics = () => {
    const root = card.renderRoot;
    const number = (value) => Number.parseFloat(value || '0');
    const style = (selector) => {
      const node = root.querySelector(selector);
      return node ? getComputedStyle(node) : null;
    };
    const rect = (selector) => {
      const node = root.querySelector(selector);
      if (!node) return null;
      const box = node.getBoundingClientRect();
      return [box.width, box.height];
    };
    const opening = root.querySelector('[data-id="grid-door"]');
    const outline = opening?.querySelector('.op-outline');
    const hit = opening?.querySelector('.op-hit');
    const leaf = opening?.querySelector('.op-leaf rect');
    return {
      factor: number(style('.stage')?.getPropertyValue('--hp-cell-visual-scale')),
      roomStroke: number(style('.room.styled')?.strokeWidth),
      wallStroke: number(style('.wallbody')?.strokeWidth),
      arcStroke: number(style('.op-arc')?.strokeWidth),
      openingLeafHeight: number(leaf?.getAttribute('height')),
      openingOutlineWidth: number(outline?.getAttribute('width')),
      openingHitWidth: number(hit?.getAttribute('width')),
      openingBox: rect('[data-id="grid-door"]'),
      wallBox: rect('.wallbody'),
      deviceBox: rect('[data-hp="device"]'),
      roomLabelBox: rect('[data-hp="room-label"]'),
      decorBox: rect('[data-hp="decor"][data-id="grid-decor"]'),
      glowBox: rect('.glow-spot'),
      snapNodeBox: rect('.plan-snap-node[data-kind="endpoint"]'),
      backdropHandleBox: rect('.bdhandle'),
      backdropKnobBox: rect('.bdknob'),
      backdropBox: rect('.bdbox'),
      backdropBoxStroke: number(style('.bdbox')?.strokeWidth),
      backdropBoxDash: style('.bdbox')?.strokeDasharray ?? '',
      planSnapLineStroke: number(style('.plan-snap-line')?.strokeWidth),
      snapIntervalsPerMeter: 100 * card._gridPitch / card._snapPitch,
      projection: card._effectiveProjection(),
      projectionToggleCount: root.querySelectorAll('[data-hp="projection-toggle"]').length,
      visualScaleNodes: root.querySelectorAll('.room, .wallbody, .opening').length,
      passageWidth: card._openCuts().reduce((total, [x1, y1, x2, y2]) =>
        total + Math.hypot(x2 - x1, y2 - y1), 0),
    };
  };
  window.__makeStaticGridCard = async () => {
    document.querySelector('#grid-static-host')?.remove();
    const host = document.createElement('div');
    host.id = 'grid-static-host';
    host.style.width = '780px';
    document.body.appendChild(host);
    const compact = document.createElement('houseplan-space-card');
    compact.setConfig({ type: 'custom:houseplan-space-card', space: 'f1', show_button: false });
    compact.hass = card.hass;
    host.appendChild(compact);
    const deadline = Date.now() + 6000;
    while (!compact.renderRoot?.querySelector('.hp-static-stage') && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    while ((compact._loading || !compact._snap) && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    await compact.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      config: card._serverCfg,
      layout: sharedLayout,
      revision: card._cfgEpoch,
    };
  };
});

const stage = page.locator('houseplan-card').first().locator('.stage');
const staticStage = () => page.locator('#grid-static-host houseplan-space-card .hp-static-stage');
const themeVars = {
  light: {
    '--primary-color': '#0b73b8', '--primary-text-color': '#202124',
    '--secondary-text-color': '#5f6368', '--card-background-color': '#ffffff',
    '--ha-card-background': '#ffffff', '--divider-color': '#d7d9de',
  },
  dark: {
    '--primary-color': '#3ea6ff', '--primary-text-color': '#e6e7eb',
    '--secondary-text-color': '#9aa4ad', '--card-background-color': '#202126',
    '--ha-card-background': '#202126', '--divider-color': '#3a3d45',
  },
};
const setTheme = async (theme) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: theme });
  await page.evaluate(async ({ variables, dark }) => {
    for (const [name, value] of Object.entries(variables)) {
      document.documentElement.style.setProperty(name, value);
    }
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    const card = window.__card;
    card.hass = { ...card.hass, themes: { ...(card.hass.themes || {}), darkMode: dark } };
    await card.updateComplete;
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, { variables: themeVars[theme], dark: theme === 'dark' });
};
const stableScreenshot = async (locator) => {
  let previous = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.evaluate(async () => {
      await window.__card.updateComplete;
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    const current = await locator.screenshot({ animations: 'disabled' });
    if (previous?.equals(current)) return current;
    previous = current;
  }
  throw new Error('grid scale fixture did not reach two identical consecutive paints');
};
const capture = async (cellCm, mode, {
  theme = 'light', projection = 'flat', staticCard = false, hide = [], zoom = 1,
} = {}) => {
  await setTheme(theme);
  await page.evaluate(([cell, nextMode, nextProjection]) =>
    window.__applyGridScaleFixture(cell, nextMode, nextProjection), [cellCm, mode, projection]);
  if (projection === 'iso') {
    // A stable provisional picture can precede the final shadows and loading
    // indicator by several frames. Compare the same completed render phase.
    await page.waitForFunction(() => {
      const card = window.__card;
      const stage = card.renderRoot.querySelector('.stage');
      return stage?.getAttribute('data-hp-iso-readiness') === 'ready'
        && !!stage.querySelector('canvas[data-hp-plan-3d-ready]')
        && card._spatial.hasCurrentPaint() && !card._spatial.refining
        && !stage.querySelector('.floor-preparation-status');
    }, null, { timeout: 15000 });
  }
  if (zoom !== 1) await page.evaluate(async (factor) => {
    const card = window.__card, stage = card._stageEl;
    card._zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, factor);
    await card.updateComplete;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, zoom);
  const metrics = await page.evaluate(() => window.__gridScaleMetrics());
  if (mode === 'decor') {
    // The browser resamples the same SVG backdrop at two user-space sizes with
    // small raster differences. This pair is about Background chrome; the
    // backdrop geometry itself is proved by its shared frame and handle boxes.
    await page.evaluate(() => {
      const backdrop = window.__card.renderRoot.querySelector('.hp-backdrop');
      if (backdrop) backdrop.style.visibility = 'hidden';
    });
  }
  await page.evaluate((selectors) => {
    for (const selector of selectors) {
      for (const node of window.__card.renderRoot.querySelectorAll(selector)) node.style.visibility = 'hidden';
    }
  }, hide);
  await page.evaluate(() => window.scrollTo(0, 0));
  const pixels = await stableScreenshot(stage);
  let staticPixels = null, staticWallStroke = null;
  if (staticCard) {
    const source = await page.evaluate(() => window.__makeStaticGridCard());
    const patch = coherentGridScaleStaticPatch(source);
    await page.evaluate(async (nextPatch) => {
      const compact = document.querySelector('#grid-static-host houseplan-space-card');
      if (!compact) throw new Error('grid-scale static fixture card disappeared');
      if (!compact._snap) throw new Error('grid-scale static fixture did not load its base snapshot');
      // Preserve runtime-only Set/Map values from the in-page snapshot. Only
      // config+layout cross the Playwright boundary; both come from one scale.
      compact._snap = { ...compact._snap, ...nextPatch };
      compact._loadedOnce = true;
      compact._refreshDevices();
      compact.requestUpdate();
      await compact.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, patch);
    staticPixels = await stableScreenshot(staticStage());
    staticWallStroke = await page.evaluate(() => Number.parseFloat(getComputedStyle(
      document.querySelector('#grid-static-host houseplan-space-card').renderRoot.querySelector('.wallbody'),
    ).strokeWidth));
  }
  return { metrics, pixels, staticPixels, staticWallStroke };
};
const near = (left, right, tolerance = 0.35) => Math.abs(left - right) <= tolerance;
const worldUnitKeys = new Set([
  'roomStroke', 'wallStroke', 'arcStroke', 'openingLeafHeight',
  'openingOutlineWidth', 'openingHitWidth',
]);
const metricPairsNear = (left, right) => Object.keys(left).every((key) => {
  if (key === 'factor') return true;
  const a = left[key], b = right[key];
  if (Array.isArray(a) && Array.isArray(b)) return a.every((value, index) => near(value, b[index]));
  if (worldUnitKeys.has(key)) return near(a * (right.factor / left.factor), b, 0.01);
  return typeof a === 'number' && typeof b === 'number' ? near(a, b) : a === b;
});

// #1992: both grids are drawn in the same physical units, so a pair that shrinks
// together still matches. These sizes are absolute: the door is 800 units (160 cm)
// long, its hover outline adds 50 and its hit area 60 units at each end.
const physicalSizes = ({ wallStroke, openingOutlineWidth, openingHitWidth }) =>
  near(wallStroke, 3, 0.01) && near(openingOutlineWidth, 900, 0.01) && near(openingHitWidth, 920, 0.01);

const pixelDiff = async (left, right) => page.evaluate(async ([a, b]) => {
  const decode = async (base64) => createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
  const [first, second] = await Promise.all([decode(a), decode(b)]);
  if (first.width !== second.width || first.height !== second.height) {
    return {
      sameSize: false,
      firstSize: [first.width, first.height],
      secondSize: [second.width, second.height],
      changed: Infinity,
      maxDelta: Infinity,
      meanDelta: Infinity,
    };
  }
  const canvas = document.createElement('canvas');
  canvas.width = first.width; canvas.height = first.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(first, 0, 0);
  const firstPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(second, 0, 0);
  const secondPixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  let changed = 0, maxDelta = 0, totalDelta = 0;
  let minX = first.width, minY = first.height, maxX = -1, maxY = -1;
  for (let index = 0; index < firstPixels.length; index += 4) {
    let delta = 0;
    for (let channel = 0; channel < 4; channel++) {
      delta = Math.max(delta, Math.abs(firstPixels[index + channel] - secondPixels[index + channel]));
    }
    if (delta > 2) {
      changed++;
      const pixel = index / 4;
      const x = pixel % first.width, y = Math.floor(pixel / first.width);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    maxDelta = Math.max(maxDelta, delta);
    totalDelta += delta;
  }
  return {
    sameSize: true,
    changed,
    maxDelta,
    meanDelta: totalDelta / (firstPixels.length / 4),
    pixels: firstPixels.length / 4,
    changedBounds: changed ? [minX, minY, maxX, maxY] : null,
  };
}, [left.toString('base64'), right.toString('base64')]);

const pair = async (mode, options) => ({
  reference: await capture(5, mode, options),
  detailed: await capture(1, mode, options),
});
const referenceView = await capture(5, 'view', { staticCard: true });
const detailedView = await capture(1, 'view', { staticCard: true });
const referencePlan = await capture(5, 'plan');
const detailedPlan = await capture(1, 'plan');
const gridZoom = await page.evaluate(async () => {
  await window.__applyGridScaleFixture(1, 'plan', 'flat', true);
  const card = window.__card, root = card.renderRoot, stage = root.querySelector('.stage');
  const before = JSON.stringify(card._serverCfg);
  const tile = id => {
    const pattern = root.querySelector(id);
    if (!pattern || pattern.getAttribute('patternUnits') !== 'userSpaceOnUse'
        || pattern.getAttribute('x') !== '0' || pattern.getAttribute('y') !== '0'
        || pattern.getAttribute('width') !== pattern.getAttribute('height')) return NaN;
    return Number(pattern.getAttribute('width'));
  };
  const samples = [];
  const choose = async cm => {
    const select = root.querySelector('select[data-field="snap-step"]');
    select.value = String(cm);
    select.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    await card.updateComplete;
  };
  for (const cm of [1, 10, 0.1, 100]) {
    await choose(cm);
    const pitch = card._gridPitch * cm;
    const steps = [];
    for (const zoom of [1 / 3, 1, 2, 4, 8, 4, 2, 1, 1 / 3]) {
      card._zoomAt(stage.clientWidth * 0.4, stage.clientHeight * 0.6, zoom);
      card.requestUpdate();
      await card.updateComplete;
      const fine = tile('#hp-grid') / pitch, coarse = tile('#hp-grid-major') / pitch;
      const px = card._renderPixelsPerUnit(card._viewOr(card._baseVb()));
      const radius = Number(root.querySelector('#hp-grid circle')?.getAttribute('r')) * px;
      const [x, y] = card._snap([1.1 * pitch, -2.9 * pitch]);
      if (!visibleGrid() || JSON.stringify(card._serverCfg) !== before
          || !(Math.abs(x - pitch) < 1e-8 && Math.abs(y + 3 * pitch) < 1e-8)
          || !(fine >= 1 && Math.abs(fine - Math.round(fine)) < 1e-8 && fine * pitch * px >= 7 - 1e-8)
          || !(radius > 0 && radius <= 1.400001)
          || !(coarse > fine && Math.abs(coarse / fine - Math.round(coarse / fine)) < 1e-8)) {
        throw Error('Grid, geometry or snap changed unexpectedly: ' + JSON.stringify({ cm, zoom, fine, coarse, radius, x, y }));
      }
      steps.push(Math.round(fine));
    }
    samples.push({ cm, steps });
  }
  await choose(1);
  await window.__applyGridScaleFixture(1, 'view');
  return { samples, viewHasNoGrid: !visibleGrid() };

  // Mode transitions retain the inactive editor layers. Check the paint,
  // including opacity on ancestors, rather than mere DOM membership.
  function visibleGrid() {
    return [...root.querySelectorAll('[data-hp-live-grid]')].some(rect =>
      rect.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  }
});
const darkView = await pair('view', { theme: 'dark' });
const devices = await pair('devices');
// Chromium rasterises non-scaling dashed SVG rectangles differently under
// equivalent user-space transforms. Compare the rest of Background pixel for
// pixel; the masked box and openings are covered by critical metrics and by
// the View/Plan raster pairs respectively.
const background = await pair('decor', { hide: ['.bdbox', '.opening'] });
// A physical one-CSS-pixel displacement must still fail the calibrated iso
// comparison. Restore the scene before the native editor/cancel scenarios.
const onePixelSceneShift = async (reference) => {
  const before = await page.evaluate(() => {
    const scene = window.__card.renderRoot.querySelector('.zoomwrap');
    if (!scene) throw Error('Grid negative witness needs its real scene');
    const previous = { value: scene.style.getPropertyValue('translate'),
      priority: scene.style.getPropertyPriority('translate') };
    scene.style.setProperty('translate', '1px 0px');
    return previous;
  });
  try {
    return await pixelDiff(reference.pixels, await stableScreenshot(stage));
  } finally {
    await page.evaluate((previous) => {
      const scene = window.__card.renderRoot.querySelector('.zoomwrap');
      if (previous.value) scene.style.setProperty('translate', previous.value, previous.priority);
      else scene.style.removeProperty('translate');
    }, before);
  }
};
const isoLight = await pair('view', { projection: 'iso' });
const isoLightShiftDiff = await onePixelSceneShift(isoLight.detailed);
const isoDark = await pair('view', { projection: 'iso', theme: 'dark' });
const isoDarkShiftDiff = await onePixelSceneShift(isoDark.detailed);

const zoomed = {};
for (const projection of ['flat', 'iso']) {
  const view = await pair('view', { projection, zoom: 1.4 });
  zoomed[projection] = {
    metrics: metricPairsNear(view.reference.metrics, view.detailed.metrics),
    pixels: await pixelDiff(view.reference.pixels, view.detailed.pixels),
  };
}

const openingEdgeAction = async (cellCm) => {
  await setTheme('light');
  await page.evaluate((cell) => window.__applyGridScaleFixture(cell, 'plan', 'flat'), cellCm);
  const before = await page.evaluate(() => JSON.stringify(window.__card._serverCfg));
  // #1206: the intrinsic header may legitimately hide zoom buttons at this
  // width. Use the supported Ctrl+wheel gesture to expose the SAME right edge;
  // never force-click hidden controls or bypass the camera handler.
  const box = await stage.boundingBox();
  const zoomBefore = await page.evaluate(() => window.__card._zoom);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Control');
  try {
    for (let step = 0; step < 3; step++) {
      const previous = await page.evaluate(() => window.__card._zoom);
      await page.mouse.wheel(0, 180);
      await page.waitForFunction(value => window.__card._zoom < value, previous);
    }
  } finally { await page.keyboard.up('Control'); }
  const zoomAfter = await page.evaluate(() => window.__card._zoom);
  await page.evaluate(async () => {
    const svg = window.__card.renderRoot.querySelector('.plan-svg');
    let previous = '', stable = 0;
    const deadline = performance.now() + 5000;
    while (stable < 3) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const m = svg.getScreenCTM(), next = [m.a,m.b,m.c,m.d,m.e,m.f].join(',');
      stable = next === previous ? stable + 1 : 0; previous = next;
      if (performance.now() > deadline) throw Error('Opening edge camera did not settle');
    }
  });
  const point = await page.evaluate(() => {
    const card = window.__card;
    const hit = card.renderRoot.querySelector('[data-id="grid-door"] .op-hit');
    const box = hit.getBoundingClientRect();
    const x = box.right - 0.75;
    const y = box.top + box.height / 2;
    const stack = card.renderRoot.elementsFromPoint(x, y).slice(0, 5).map((node) => ({
      tag: node.tagName.toLowerCase(),
      class: node.getAttribute('class') || '',
      id: node.closest?.('[data-id]')?.getAttribute('data-id') || '',
    }));
    return { x, y, stack };
  });
  await page.mouse.click(point.x, point.y);
  await page.evaluate(() => window.__card.updateComplete);
  const ok = await page.evaluate((snapshot) => {
    const card = window.__card;
    const opened = card._openingDialog?.id === 'grid-door';
    card._openingDialog = null;
    card.requestUpdate();
    return opened && JSON.stringify(card._serverCfg) === snapshot;
  }, before);
  return { ok: ok && zoomAfter < zoomBefore && point.stack[0]?.id === 'grid-door'
    && point.stack[0]?.class === 'op-hit', cellCm, zoomBefore, zoomAfter, stack: point.stack };
};

const backgroundCancel = async (cellCm) => {
  await setTheme('light');
  await page.evaluate((cell) => window.__applyGridScaleFixture(cell, 'decor', 'flat'), cellCm);
  const input = await page.evaluate(() => {
    const card = window.__card;
    const root = card.renderRoot;
    const handle = root.querySelector('.bdhandle[data-corner="1,1"]');
    const stageNode = root.querySelector('.stage');
    const box = handle?.getBoundingClientRect();
    if (!handle || !stageNode || !box) throw new Error('Backdrop cancel needs its real corner handle');
    // Observe native Chromium delivery, not a removed gesture owner's fields.
    window.__gridBackdropCancel = { before: structuredClone(card._serverCfg),
      history: card._geometryHistory.size, pid: null, cancelPid: null };
    stageNode.addEventListener('pointerdown', (event) => {
      window.__gridBackdropCancel.pid = event.pointerId;
    }, { capture: true, once: true });
    stageNode.addEventListener('pointercancel', (event) => {
      window.__gridBackdropCancel.cancelPid = event.pointerId;
    }, { capture: true, once: true });
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  });
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart',
      touchPoints: [{ x: input.x, y: input.y, id: 239 }] });
    await page.evaluate(() => window.__hpTest.settled());
    await page.evaluate(() => {
      window.__gridBackdropCancel.started = !!window.__card.renderRoot.querySelector('.stage.bdgrabbing');
      window.__gridBackdropCancel.badgeShown = !!window.__card.renderRoot.querySelector('.bdmeasure');
    });
    await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await page.evaluate(() => window.__hpTest.settled());
  } finally { await session.detach(); }
  return page.evaluate(() => {
    const card = window.__card, probe = window.__gridBackdropCancel;
    const before = probe.before;
    const after = structuredClone(card._serverCfg);
    const canonical = (value) => {
      if (Array.isArray(value)) return value.map(canonical);
      if (value && typeof value === 'object') return Object.fromEntries(
        Object.keys(value).sort().map((key) => [key, canonical(value[key])]),
      );
      return value;
    };
    const changedKeys = [...new Set([...Object.keys(before), ...Object.keys(after)])]
      .filter((key) => JSON.stringify(canonical(before[key])) !== JSON.stringify(canonical(after[key])));
    return {
      ok: probe.started && probe.badgeShown && probe.pid !== null && probe.cancelPid === probe.pid
        && !card.renderRoot.querySelector('.bdmeasure') && changedKeys.length === 0
        && card._geometryHistory.size === probe.history
        && !card.renderRoot.querySelector('.stage.bdgrabbing')
        && getComputedStyle(card.renderRoot.querySelector('.stage')).cursor === 'grab'
        && !card._editorRuntime.backdropGesture.active,
      startedPid: probe.pid, cancelPointerId: probe.cancelPid,
      // #908: the retained terminal must reconcile the visible cursor too.
      dragEnded: !card.renderRoot.querySelector('.bdmeasure')
        && !card.renderRoot.querySelector('.stage.bdgrabbing'),
      cursor: getComputedStyle(card.renderRoot.querySelector('.stage')).cursor,
      configSame: changedKeys.length === 0,
      changedKeys,
    };
  });
};

const referenceOpeningEdgeActs = await openingEdgeAction(5);
const detailedOpeningEdgeActs = await openingEdgeAction(1);
const referenceBackgroundCancel = await backgroundCancel(5);
const detailedBackgroundCancel = await backgroundCancel(1);
const flatDiff = await pixelDiff(referenceView.pixels, detailedView.pixels);
const staticDiff = await pixelDiff(referenceView.staticPixels, detailedView.staticPixels);
const planDiff = await pixelDiff(referencePlan.pixels, detailedPlan.pixels);
const darkViewDiff = await pixelDiff(darkView.reference.pixels, darkView.detailed.pixels);
const devicesDiff = await pixelDiff(devices.reference.pixels, devices.detailed.pixels);
const backgroundDiff = await pixelDiff(background.reference.pixels, background.detailed.pixels);
const isoLightDiff = await pixelDiff(isoLight.reference.pixels, isoLight.detailed.pixels);
const isoDarkDiff = await pixelDiff(isoDark.reference.pixels, isoDark.detailed.pixels);

// #1363: owner-approved equivalent-grid edge AA calibration for the volume comparison.
const isoPixelLimit = 300;
const pixelEquivalent = (diff, changedLimit = 150) => diff.sameSize
  && diff.changed <= changedLimit && diff.maxDelta <= 40 && diff.meanDelta <= 0.05;

// Diagnostic only: the raw diff numbers behind every pixel verdict, so a CI
// failure reports HOW FAR a pair drifted instead of a bare boolean (#302).
console.error('pixel-diffs', JSON.stringify({
  flat: flatDiff, static: staticDiff, plan: planDiff, darkView: darkViewDiff,
  devices: devicesDiff, background: backgroundDiff,
  isoLight: isoLightDiff, isoDark: isoDarkDiff, isoLightShift: isoLightShiftDiff, isoDarkShift: isoDarkShiftDiff,
}));
const out = {
  archivedPassageKeepsItsWidth: near(referenceView.metrics.passageWidth, 500)
    && near(detailedView.metrics.passageWidth, 500),
  referenceUsesCanonicalFactor: referenceView.metrics.factor === 5,
  flatZoomedFrameMatches: zoomed.flat.metrics && zoomed.flat.pixels.sameSize
    && zoomed.flat.pixels.changed === 0,
  isoZoomedFrameMatches: zoomed.iso.metrics && zoomed.iso.pixels.sameSize
    && zoomed.iso.pixels.changed === 0,
  detailedFactorIsFive: detailedView.metrics.factor === 5,
  flatCriticalMetricsMatch: metricPairsNear(referenceView.metrics, detailedView.metrics),
  viewPhysicalSizes: physicalSizes(referenceView.metrics) && physicalSizes(detailedView.metrics),
  planPhysicalSizes: physicalSizes(referencePlan.metrics) && physicalSizes(detailedPlan.metrics),
  staticWallStrokeMatchesFullCard: near(referenceView.staticWallStroke, 3, 0.01)
    && near(detailedView.staticWallStroke, 3, 0.01),
  flatPixelsMatch: pixelEquivalent(flatDiff),
  staticPixelsMatch: pixelEquivalent(staticDiff),
  planCriticalMetricsMatch: metricPairsNear(referencePlan.metrics, detailedPlan.metrics),
  planPixelsMatchWithEquivalentGridHidden: pixelEquivalent(planDiff),
  snapPrecisionIndependentOfStorage: near(detailedPlan.metrics.snapIntervalsPerMeter, 100, 1e-8)
    && near(referencePlan.metrics.snapIntervalsPerMeter, 100, 1e-8),
  gridZoomReversible: gridZoom.samples.every(({ cm, steps }) =>
    (cm === 100 || new Set(steps).size >= 2) && steps.every((step, index) =>
      step === steps.at(-1 - index) && (index === 0 || index > 4 || step <= steps[index - 1]))),
  viewHasNoGrid: gridZoom.viewHasNoGrid,
  screenFixedPlanSnapStrokeIsNotDoubleScaled: referencePlan.metrics.planSnapLineStroke === 1
    && detailedPlan.metrics.planSnapLineStroke === 1,
  openingEdgeHitAndActionMatch: referenceOpeningEdgeActs.ok && detailedOpeningEdgeActs.ok,
  darkViewCriticalMetricsMatch: metricPairsNear(darkView.reference.metrics, darkView.detailed.metrics),
  darkViewPixelsMatch: pixelEquivalent(darkViewDiff),
  devicesCriticalMetricsMatch: metricPairsNear(devices.reference.metrics, devices.detailed.metrics),
  devicesPixelsMatch: pixelEquivalent(devicesDiff),
  backgroundCriticalMetricsMatch: metricPairsNear(background.reference.metrics, background.detailed.metrics),
  backgroundPixelsMatch: pixelEquivalent(backgroundDiff),
  backgroundPointerCancelIsMutationFree: referenceBackgroundCancel.ok && detailedBackgroundCancel.ok,
  isoLightCriticalMetricsMatch: metricPairsNear(isoLight.reference.metrics, isoLight.detailed.metrics),
  isoLightPixelsMatch: pixelEquivalent(isoLightDiff, isoPixelLimit),
  isoDarkCriticalMetricsMatch: metricPairsNear(isoDark.reference.metrics, isoDark.detailed.metrics),
  isoDarkPixelsMatch: pixelEquivalent(isoDarkDiff, isoPixelLimit),
  isoLightRejectsOnePixelSceneShift: isoLightShiftDiff.sameSize
    && isoLightShiftDiff.changed > isoPixelLimit && !pixelEquivalent(isoLightShiftDiff, isoPixelLimit),
  isoDarkRejectsOnePixelSceneShift: isoDarkShiftDiff.sameSize
    && isoDarkShiftDiff.changed > isoPixelLimit && !pixelEquivalent(isoDarkShiftDiff, isoPixelLimit),
  // #649: the 3D preference lives in General settings; the card never shows a toggle.
  isoHasNoCardToggle: referenceView.metrics.projectionToggleCount === 0
    && isoLight.reference.metrics.projection === 'iso'
    && isoLight.reference.metrics.projectionToggleCount === 0,
};

if (Object.values(out).some((value) => !value)) {
  console.error('grid scale evidence:', JSON.stringify({
    gridZoom,
    referenceView: referenceView.metrics,
    staticWallStroke: [referenceView.staticWallStroke, detailedView.staticWallStroke],
    detailedView: detailedView.metrics,
    referencePlan: referencePlan.metrics,
    detailedPlan: detailedPlan.metrics,
    darkView: { reference: darkView.reference.metrics, detailed: darkView.detailed.metrics },
    devices: { reference: devices.reference.metrics, detailed: devices.detailed.metrics },
    background: { reference: background.reference.metrics, detailed: background.detailed.metrics },
    isoLight: { reference: isoLight.reference.metrics, detailed: isoLight.detailed.metrics },
    isoDark: { reference: isoDark.reference.metrics, detailed: isoDark.detailed.metrics },
    flatDiff, staticDiff, planDiff, darkViewDiff, devicesDiff, backgroundDiff,
    isoLightDiff, isoDarkDiff, isoLightShiftDiff, isoDarkShiftDiff,
    referenceBackgroundCancel, detailedBackgroundCancel,
    referenceOpeningEdgeActs, detailedOpeningEdgeActs,
  }, null, 2));
  // The nightly mutation runner keeps only the tail of a failed guard's log.
  // Keep the 3D deltas beside the verdict even after a verbose fixture dump.
  console.error('grid scale 3D deltas:', JSON.stringify({
    isoLightDiff, isoDarkDiff, isoLightShiftDiff, isoDarkShiftDiff,
  }));
}

checkAll(out);
await finish(browser, out);
