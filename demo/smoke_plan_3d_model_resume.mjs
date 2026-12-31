import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launchColdView, reportPageErrors, requirePinnedBrowser } from './serve.mjs';
import { modelGlbFixture } from './helpers/model-glb-fixture.mjs';
import { fixture, mountResumeFixture } from './helpers/plan-3d-resume-fixture.mjs';

requirePinnedBrowser('GLB tab recovery');
const { row, bytes } = modelGlbFixture({ repetitions: 2 });
const options = { ...fixture, config: structuredClone(fixture.config) };
const space = options.config.spaces[0];
space.decor = [...space.decor ?? [], {
  id: 'tab-model', kind: 'model3d', asset_id: row.asset_id, name: row.name,
  x: .12, y: .16, w: .18, h: .12, height_cm: 60, elevation_cm: 0,
}];
const { page, browser } = await launchColdView(
  // This scenario asserts full-frame ownership and exact meshes, not raster
  // throughput. Avoid a larger desktop viewport than the witness needs so
  // software rendering does not compete with the model's real deadline.
  { width: 800, height: 620 }, 1, [], { reducedMotion: 'reduce' },
  undefined, undefined, '/demo.html?panel-cold=1', false,
);
const stage = page.locator('houseplan-panel houseplan-card .stage');
const inspectModel = () => {
  const { card } = window.__tabResume;
  const element = card(), host = element?._plan3dHost;
  const wrap = element?.renderRoot.querySelector('.zoomwrap');
  // Sample visible pixels, not the readiness flag that the test is exercising.
  if (!host?.keepsFullPixels || !host.canvas.isConnected
      || !wrap?.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return null;
  const group = host.world.labModels.group;
  let triangles = 0;
  group.traverseVisible(node => {
    if (node.isMesh) triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3;
  });
  return { triangles, space: element._space, fetches: window.__modelFiles.length };
};
const modelState = () => page.evaluate(() => window.__inspectTabModel());
const ready = (name, count, timeout = 15_000) => page.waitForFunction(({ triangles, count }) => {
  const state = window.__inspectTabModel();
  return state?.triangles === triangles && state.fetches === count;
}, { triangles: name === 'healthy' ? row.model.triangles : 0, count }, { timeout });
// #1827: the cold panel start builds the floor, its geometry worker and the
// GLB: about 4 s in WSL, several times longer on a hosted runner. Recovery
// phases below stay warm and keep the 15 s bound. The product still gives
// the GLB 8 s, so S6 runs this smoke without competing steps (#1828).
const COLD_START_MS = 60_000;
const remountWithFailure = () => page.evaluate(() => {
  window.__modelTabVisibility(true);
  window.__modelUnavailable = true;
  window.__tabResume.panel.remove();
  window.__modelTabVisibility(false);
  window.__mountModelTab();
});

try {
  const entry = readFileSync(new URL('./srv/demo.html', import.meta.url));
  await page.route('**/houseplan?panel-cold=1', route => route.fulfill({ contentType: 'text/html', body: entry }));
  await page.goto('http://demo.local/houseplan?panel-cold=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async () => { await import('/assets/houseplan-panel.js'); });
  await page.evaluate(({ fixture, inspect }) => {
    window.__mountTabFixture = (new Function('return (' + fixture + ')'))();
    window.__inspectTabModel = (new Function('return (' + inspect + ')'))();
  }, { fixture: mountResumeFixture.toString(), inspect: inspectModel.toString() });
  await page.evaluate(({ data, row, bytes, space, stock }) => {
    localStorage.clear();
    localStorage.setItem('houseplan_card_view_v1', JSON.stringify({ [space]: 'iso' }));
    window.__card?.remove();
    window.__modelFiles = [];
    window.__modelUnavailable = false;
    const fetch = window.fetch;
    window.fetch = async function (input, init) {
      if (new URL(String(input), document.baseURI).pathname !== row.url) return fetch.call(this, input, init);
      window.__modelFiles.push(window.__modelUnavailable ? 503 : 200);
      await window.__customGate;
      return Promise.resolve(window.__modelUnavailable
        ? new Response(null, { status: 503 }) : new Response(Uint8Array.from(bytes)));
    };
    window.__mountModelTab = (mixed = false) => {
      if (mixed) data.config.spaces[0].decor.push({
        kind: 'furniture', id: 'tab-chair', symbol: 'chair', x: .6, y: .6, w: .08, h: .08,
      });
      window.__mountTabFixture({ data });
      const { panel } = window.__tabResume;
      const base = panel.hass;
      panel.hass = { ...base, fetchWithAuth: async path => {
        if (path.startsWith('/api/houseplan/furniture/catalog')) return Response.json(stock.catalog);
        if (path.endsWith(stock.id + '.glb')) {
          window.__chairs = (window.__chairs ?? 0) + 1;
          await window.__stockGate;
          return new Response(Uint8Array.from(stock.bytes));
        }
        if (path === row.url) return window.fetch(path);
        return new Response(null, { status: 404 });
      }, callWS: async request => {
        if (request.type === 'houseplan/assets/resolve') return { assets: [row] };
        const response = await base.callWS(request);
        return request.type === 'houseplan/config/get' ? { ...response, model_assets_api: 1 } : response;
      } };
    };
    const realDate = Date.now;
    let hidden = false;
    let elapsed = 0;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => hidden ? 'hidden' : 'visible' });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Date.now = () => realDate() + elapsed;
    window.__modelTabVisibility = value => {
      hidden = value;
      if (!hidden) elapsed += 61000;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    window.__mountModelTab();
  }, { data: options, row, bytes: [...bytes], space: space.id, stock: chairFixture() });
  await stage.waitFor({ timeout: 30_000 });
  try { await ready('healthy', 1, COLD_START_MS); }
  catch (error) {
    console.error('First model frame:', JSON.stringify(await page.evaluate(() => {
      const { card, calls } = window.__tabResume, element = card();
      return { space: element?._space, projection: element?._renderProjection, files: window.__modelFiles,
        calls: [...new Set(calls)], continuity: element?._continuity.state,
        model: window.__inspectTabModel(),
        note: element?.renderRoot.querySelector('[data-hp="model-view-notice"]')?.textContent?.trim() };
    })));
    throw error;
  }
  const first = await modelState();
  assert.equal(first?.triangles, row.model.triangles);
  assert.equal(first?.space, space.id);

  await remountWithFailure();
  try { await ready('placeholder', 2); }
  catch (error) {
    console.error('Restored panel diagnostics:', JSON.stringify(await page.evaluate(() => {
      const { card, calls } = window.__tabResume, element = card();
      return { space: element?._space, projection: element?._renderProjection, files: window.__modelFiles, calls: [...new Set(calls)],
        models: element?._decorList.filter(item => item.kind === 'model3d').map(item => item.id),
        continuity: element?._continuity.state, ready: element?._loadOk, meshes: element?._plan3dHost?.world.hasModels };
    })));
    throw error;
  }
  const failed = await modelState();
  console.log('After restored panel tried while GLB was unavailable:', JSON.stringify(failed));
  assert.equal(failed?.triangles, 0);
  assert.deepEqual(await page.evaluate(() => window.__modelFiles), [200, 503]);

  // The pane remains the same DOM instance after the transport returns;
  // neither a reload, another floor nor the editor can mask this regression.
  await page.evaluate(() => {
    const { card, connection } = window.__tabResume;
    window.__retainedModelCard = card();
    window.__modelUnavailable = false;
    connection.connected = false;
    connection.dispatchEvent(new Event('disconnected'));
    connection.connected = true;
    connection.dispatchEvent(new Event('ready'));
  });
  try { await ready('healthy', 3); }
  catch (error) {
    console.error('Restored transport, observed scene:', JSON.stringify(await modelState()));
    throw error;
  }
  assert.deepEqual(await modelState(), { triangles: row.model.triangles, space: space.id, fetches: 3 });
  assert.equal(await page.evaluate(() => window.__retainedModelCard === window.__tabResume.card()), true);
  await page.evaluate(() => { window.__modelTabVisibility(true); window.__modelTabVisibility(false); });
  await page.waitForFunction(() => window.__tabResume.card()?._continuity.state === 'steady', null, { timeout: 10_000 });
  assert.deepEqual(await modelState(), { triangles: row.model.triangles, space: space.id, fetches: 3 },
    'ordinary resume must retain an already decoded model without fetching it');

  await remountWithFailure();
  await ready('placeholder', 4);
  await page.evaluate(() => {
    window.__retainedModelCard = window.__tabResume.card();
    window.__modelUnavailable = false;
    window.__modelTabVisibility(true);
    window.__modelTabVisibility(false);
  });
  await ready('healthy', 5);
  assert.deepEqual(await modelState(), { triangles: row.model.triangles, space: space.id, fetches: 5 });
  assert.equal(await page.evaluate(() => window.__retainedModelCard === window.__tabResume.card()), true);
  assert.deepEqual(await page.evaluate(() => window.__modelFiles), [200, 503, 200, 503, 200]);
  await page.evaluate(() => {
    window.__tabResume.panel.remove();
    window.__mountModelTab(true);
  });
  const expected = row.model.triangles + modelGlbFixture().row.model.triangles;
  await page.waitForFunction(n => window.__inspectTabModel()?.triangles === n
    && window.__tabResume.card()._continuity.state === 'steady', expected);
  const remountOffline = () => page.evaluate(() => {
    const audit = window.__tabResume, { connection, panel } = audit;
    audit.before = window.__modelFiles.length;
    audit.beforeStock = window.__chairs;
    window.__modelTabVisibility(true);
    connection.connected = false;
    connection.dispatchEvent(new Event('disconnected'));
    panel.hass = { ...panel.hass, connected: false };
    const hass = panel.hass;
    panel.remove();
    window.__modelTabVisibility(false);
    window.__customGate = new Promise(resolve => { audit.custom = resolve; });
    window.__stockGate = new Promise(resolve => { audit.stock = resolve; });
    const next = audit.panel = document.createElement('houseplan-panel');
    next.route = { prefix: '/houseplan', path: '' };
    next.panel = { component_name: 'houseplan-panel' };
    next.hass = hass;
    audit.card = () => next.shadowRoot?.querySelector('houseplan-card');
    const start = performance.now();
    const frames = audit.frames = [];
    document.getElementById('host').replaceChildren(next);
    requestAnimationFrame(function tick() {
      const state = window.__inspectTabModel();
      if (state && frames.at(-1)?.triangles !== state.triangles)
        frames.push({ ...state, ms: Math.round(performance.now() - start) });
      if (next.isConnected && audit.frames === frames) requestAnimationFrame(tick);
    });
  });
  const reconnect = () => page.evaluate(() => {
    const { connection, panel } = window.__tabResume;
    connection.connected = true;
    connection.dispatchEvent(new Event('ready'));
    panel.hass = { ...panel.hass, connected: true };
  });
  await remountOffline();
  await page.waitForFunction(() => window.__tabResume.card()?._renderProjection === 'iso');
  await page.waitForTimeout(900);
  await reconnect();
  await page.waitForFunction(() => window.__modelFiles.length > window.__tabResume.before);
  await page.waitForTimeout(350);
  await page.evaluate(() => window.__tabResume.custom());
  await page.waitForFunction(() => window.__chairs > window.__tabResume.beforeStock);
  await page.waitForTimeout(350);
  await page.evaluate(() => window.__tabResume.stock());
  await page.waitForFunction(n => window.__tabResume.frames.at(-1)?.triangles === n, expected);
  const frames = await page.evaluate(() => window.__tabResume.frames);
  console.log('Offline remount, visible mesh changes:', frames);
  assert.deepEqual(frames.map(f => f.triangles), [expected]);
  await page.waitForFunction(() => window.__tabResume.card()._continuity.state === 'steady');
  await remountOffline();
  await page.waitForFunction(() => window.__tabResume.frames.length, null, { timeout: 15_000 });
  const offline = await page.evaluate(() => window.__tabResume.frames[0]);
  console.log('Prolonged offline fallback:', offline);
  assert.ok(offline.ms >= 7900 && offline.triangles === 0);
  await page.evaluate(() => { window.__tabResume.custom(); window.__tabResume.stock(); });
  await reconnect();
  await page.waitForFunction(n => window.__inspectTabModel()?.triangles === n, expected);
  if (await reportPageErrors()) throw new Error('Uncaught browser error in the resumed GLB scene');
  console.log('GLB mesh recovered after HA reconnected and on tab visibility, without reload or redundant download');
  console.log('PROCESS_NEXT_RESULT ' + JSON.stringify({ status: 'passed', counts: { tests: 5, passed: 5, failed: 0, skipped: 0 } }));
} finally {
  await browser.close();
}

function chairFixture() {
  const { row, bytes } = modelGlbFixture();
  const reference = { format: 1, version: 'test-v1', sha256: 'c'.repeat(64) };
  const chair = { name: { en: 'Chair', ru: 'Стул' }, category: 'chair', group: 'furniture',
    width: 50, depth: 50, height: 100, elevation: 0, model: row.asset_id, preview: 'b'.repeat(64),
    fallback: [{ x: 0, y: 0, w: 1, h: 1, radius: .04, bottom: 0, top: 100 }] };
  return { id: row.asset_id, bytes: [...bytes], catalog: { automatic: true, loading: false, error: null, reference,
    manifest: { format: 1, version: reference.version, items: { chair },
      objects: { [row.asset_id]: { bytes: row.bytes, kind: 'glb', model: row.model } } } } };
}
