// A change from 2D to 3D takes seconds on a large plan. Whatever interrupts it,
// a whole plan is whole afterwards, a chosen scale stays, and a scale measured
// against the temporary frame of an unprepared floor never becomes a preference.
import { launch, checkAll, finish } from './serve.mjs';

const PREPARATION_MS = 1500, KEY = 'houseplan_card_zoom_v1';
const { page, browser } = await launch({ width: 1280, height: 720 });
const out = {};
await page.evaluate(async () => {
  document.getElementById('host').style.width = '100%';
  // Hold only the geometry job, as a slow machine does.
  const Native = window.Worker;
  window.__preparation = 0;
  window.Worker = class extends Native {
    constructor(url, options) { super(url, options); this.job = options?.name === 'houseplan-floor'; }
    postMessage(...args) {
      if (this.job && window.__preparation) setTimeout(() => super.postMessage(...args), window.__preparation);
      else super.postMessage(...args);
    }
  };
  window.__until = async (ready, label) => {
    const end = performance.now() + 20000;
    while (!ready()) {
      if (performance.now() > end) throw Error(label);
      await new Promise(done => setTimeout(done, 25));
    }
  };
  // The soft layout grace of a cold card is over.
  await window.__until(() => !window.__card._bootSoft && !window.__card._booting, 'boot');
  await window.__hpTest.settled();
});

async function start(chosen) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(async KEY => {
    const c = window.__card, t = window.__hpTest;
    window.__preparation = 0;
    await t.setVolumetricView(false);
    c._zoomBySpace = {}; localStorage.removeItem(KEY); c._restoreZoom();
    await t.settled();
  }, KEY);
  if (chosen) {
    await page.locator('[data-hp="zoom-in"]').click();
    await page.waitForFunction(() => window.__card._zoom > 1.3 && !window.__card._cameraTransition.active);
  }
  return page.evaluate(async ms => {
    const c = window.__card;
    await window.__hpTest.settled();
    const pixels = c._stageEl.clientWidth / c._view.w, command = c._zoomBySpace[c._space];
    const floor = c._floorPreparation;
    floor.invalidate(); floor.memory.clear(); floor.scheduler.stopWorker();
    window.__preparation = ms;
    const cfg = structuredClone(c._serverCfg);
    for (const space of cfg.spaces) space.settings = { ...space.settings, show_borders: true };
    cfg.settings = { ...cfg.settings, volumetric_view: true };
    window.__pushServerConfig(cfg);
    await window.__until(() => c._floorPreparation.pending, 'the preparation starts');
    return { pixels, command };
  }, PREPARATION_MS);
}

const interruptions = {
  'the window changes its size': async () => { await page.setViewportSize({ width: 1408, height: 952 }); },
  'the tab is hidden and shown': () => page.evaluate(async () => {
    const show = value => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => value === 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    show('hidden'); await new Promise(done => setTimeout(done, 100));
    show('visible');
  }),
  'the card is moved in the page': () => page.evaluate(async () => {
    const c = window.__card, parent = c.parentNode;
    c.remove(); await new Promise(done => setTimeout(done, 100)); parent.append(c);
  }),
  'the page is left and opened again': () => page.evaluate(async () => {
    const old = window.__card, parent = old.parentNode;
    old.remove(); await new Promise(done => setTimeout(done, 100));
    const next = document.createElement('houseplan-card');
    next.setConfig(old._config); next.hass = old.hass; parent.append(next); window.__card = next;
  }),
};

for (const [name, interrupt] of Object.entries(interruptions)) for (const chosen of [false, true]) {
  const { pixels, command } = await start(chosen);
  await interrupt();
  Object.assign(out, await page.evaluate(async ({ name, chosen, pixels, command, KEY }) => {
    const c = window.__card, rows = {};
    await window.__until(() => c._loadOk && !c._floorPreparation?.pending && c._renderProjection === 'iso'
      && !c._modeTransitionBusy && c._view, `${name}: 3D`);
    await window.__hpTest.settled();
    const [x, y, w, h] = c._baseVb(), v = c._view, unit = v.w / c._stageEl.clientWidth;
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}')[c._space];
    if (!chosen) {
      rows[`${name}: a whole plan is whole in 3D`] = Math.abs(c._zoom - 1) < .001
        && v.x <= x + unit && v.y <= y + unit && v.x + v.w >= x + w - unit && v.y + v.h >= y + h - unit;
      rows[`${name}: no other scale is saved`] = saved === undefined || Math.abs(saved - 1) < .001;
    } else {
      const now = c._stageEl.clientWidth / v.w;
      rows[`${name}: a chosen scale is kept`] = Math.abs(now / pixels - 1) < .02;
      // The preference stays the 2D command or becomes the 3D scale on screen.
      rows[`${name}: a saved scale is a real one`] = Math.abs(saved / command - 1) < .02 || Math.abs(saved / c._zoom - 1) < .02;
    }
    return rows;
  }, { name, chosen, pixels, command, KEY }));
}
checkAll(out);
await finish(browser, out);
