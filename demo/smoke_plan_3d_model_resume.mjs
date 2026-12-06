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
  { width: 1300, height: 900 }, 1, [], { reducedMotion: 'reduce' },
  undefined, undefined, '/demo.html?panel-cold=1', false,
);
const stage = page.locator('houseplan-panel houseplan-card .stage');
const inspectModel = () => {
  const { card } = window.__tabResume;
  const element = card(), host = element?._plan3dHost;
  const wrap = element?.renderRoot.querySelector('.zoomwrap');
  if (!host?.canvas.hasAttribute('data-hp-plan-3d-ready') || !element._floorModelsReady()
      || !wrap?.checkVisibility({ visibilityProperty: true })) return null;
  const group = host.world.labModels.group;
  let triangles = 0;
  group.traverseVisible(node => {
    if (node.isMesh) triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3;
  });
  return { triangles, space: element._space, fetches: window.__modelFiles.length };
};
const modelState = () => page.evaluate(() => window.__inspectTabModel());
const ready = (name, count) => page.waitForFunction(({ triangles, count }) => {
  const state = window.__inspectTabModel();
  return state?.triangles === triangles && state.fetches === count;
}, { triangles: name === 'healthy' ? row.model.triangles : 0, count }, { timeout: 15_000 });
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
  await page.evaluate(({ data, row, bytes, space }) => {
    localStorage.clear();
    localStorage.setItem('houseplan_card_view_v1', JSON.stringify({ [space]: 'iso' }));
    window.__card?.remove();
    window.__modelFiles = [];
    window.__modelUnavailable = false;
    const fetch = window.fetch;
    window.fetch = function (input, init) {
      if (new URL(String(input), document.baseURI).pathname !== row.url) return fetch.call(this, input, init);
      window.__modelFiles.push(window.__modelUnavailable ? 503 : 200);
      return Promise.resolve(window.__modelUnavailable
        ? new Response(null, { status: 503 }) : new Response(Uint8Array.from(bytes)));
    };
    window.__mountModelTab = () => {
      window.__mountTabFixture({ data });
      const { panel } = window.__tabResume;
      const base = panel.hass;
      panel.hass = { ...base, callWS: async request => {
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
  }, { data: options, row, bytes: [...bytes], space: space.id });
  await stage.waitFor({ timeout: 30_000 });
  await ready('healthy', 1);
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
  if (await reportPageErrors()) throw new Error('Uncaught browser error in the resumed GLB scene');
  console.log('GLB mesh recovered after HA reconnected and on tab visibility, without reload or redundant download');
  console.log('PROCESS_NEXT_RESULT ' + JSON.stringify({ status: 'passed', counts: { tests: 3, passed: 3, failed: 0, skipped: 0 } }));
} finally {
  await browser.close();
}
