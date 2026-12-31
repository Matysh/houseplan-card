import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launch, reportPageErrors } from './serve.mjs';
import { modelGlbFixture } from './helpers/model-glb-fixture.mjs';

const { bytes, row } = modelGlbFixture();
const { page, browser } = await launch({ width: 1200, height: 900 }, 1,
  ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']);
const card = page.locator('houseplan-card');
const warning = card.locator('[data-hp="model-view-notice"]');
const summary = warning.locator('summary');
const topView = id => card.locator('[data-kind="model3d"][data-id="' + id + '"] [data-model-view="top"]');

async function expectWarning(groups) {
  await warning.waitFor();
  assert.equal(await warning.count(), 1);
  assert.equal(await summary.textContent(), 'GLB models skipped: ' + Object.values(groups).flat().length);
  if (await warning.getAttribute('open') === null) await summary.click();
  const actual = await warning.locator('[data-model-failure]').evaluateAll(items => Object.fromEntries(items.map(item => [
    item.dataset.modelFailure, Array.from(item.querySelectorAll('li'), name => name.textContent),
  ])));
  assert.equal(await warning.locator('[data-model-failure]').count(), Object.keys(groups).length);
  assert.deepEqual(actual, groups);
  assert.equal(await card.locator('.stage').evaluate(stage => stage.inert), false);
}

try {
  const mixed = await page.evaluate(({ row, bytes }) => {
    const original = window.__card, base = original.hass;
    const config = structuredClone(original._serverCfg);
    const data = (digit, fields = {}) => {
      const asset_id = digit.repeat(64);
      return { ...row, asset_id, url: '/api/houseplan/content/assets/_/' + asset_id + '.glb', ...fields };
    };
    const good = row;
    const large = data('5', { model: { ...row.model, packets: 128 } });
    const beyondBudget = data('6', { model: { ...row.model, packets: 128 } });
    const invalid = data('7'), noPreview = data('8'), unavailable = data('9'), recovering = data('a');
    const blob = input => URL.createObjectURL(new Blob([new Uint8Array(input)], { type: row.mime }));
    const goodUrl = blob(bytes), invalidUrl = blob(new Uint8Array(bytes.length)), previewUrl = blob(bytes);
    const rows = [good, large, beyondBudget, invalid, noPreview];
    const signed = Object.fromEntries(rows.map(asset => [asset.url, goodUrl]));
    signed[invalid.url] = invalidUrl;
    signed[noPreview.url] = previewUrl;
    signed[recovering.url] = goodUrl;

    let failTopView = false;
    const toDataURL = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (failTopView && this.width === 1024) {
        failTopView = false;
        throw Error('Simulated top-view rendering failure');
      }
      return toDataURL.apply(this, args);
    };
    const fetch = window.fetch;
    window.fetch = function (url, init) {
      if (String(url) === previewUrl) failTopView = true;
      return fetch.call(this, url, init);
    };

    const place = (id, name, asset, x) => ({
      id, kind: 'model3d', name, asset_id: asset.asset_id, x, y: .4, w: .08, h: .04,
      height_cm: 40, elevation_cm: 0, opacity: 1,
    });
    const first = { id: config.spaces[0].id, title: 'Model floor', cell_cm: 5, view_box: [0, 0, 1, 1],
      rooms: [{ id: 'r', name: 'Room', poly: [[.04,.04],[.96,.04],[.96,.96],[.04,.96]] }],
      settings: { show_borders: true, hide_decor: false } };
    config.markers = [{ id: 'notice-neighbor', binding: 'virtual', space: first.id,
      name: 'Neighbor', icon: 'mdi:lightbulb' }];
    const painted = place('visible', 'Visible.glb', good, .32);
    first.decor = [
      painted, place('large', 'Large.glb', large, .42), place('over', 'Over budget.glb', beyondBudget, .52),
      place('missing-a', 'Missing A.glb', unavailable, .36), place('missing-b', 'Missing B.glb', unavailable, .43),
      place('broken', 'Broken.glb', invalid, .52), place('preview', 'No 2D preview.glb', noPreview, .62),
    ];
    config.spaces = [
      first,
      { ...first, id: 'single-notice', title: 'Single failure', decor: [painted, place('retry', 'Retry.glb', recovering, .54)] },
      { ...first, id: 'no-notice', title: 'Healthy floor', decor: [painted] },
    ];
    const catalogGate = Promise.withResolvers();
    const transport = { read: 0, release: catalogGate.resolve, recovered: false };
    window.__modelNoticeTransport = transport;
    const callWS = async command => {
      if (command.type === 'houseplan/config/get') {
        return { ...(await base.callWS(command)), config: structuredClone(config), model_assets_api: 1 };
      }
      if (command.type === 'houseplan/layout/get') {
        return { layout: { 'notice-neighbor': { s: first.id, x: .25, y: .45 } }, rev: 1 };
      }
      if (command.type === 'houseplan/assets/resolve') {
        transport.read++;
        await catalogGate.promise;
        return { assets: (transport.recovered ? [...rows, recovering] : rows)
          .filter(asset => command.asset_ids.includes(asset.asset_id)) };
      }
      if (command.type === 'houseplan/content/sign') {
        const original = await base.callWS(command);
        return { urls: { ...original?.urls, ...Object.fromEntries(command.paths.filter(path => signed[path])
          .map(path => [path, signed[path]])) } };
      }
      return base.callWS(command);
    };
    window.__mountModelNotice = view => {
      const next = document.createElement('houseplan-card');
      next.setConfig({ type: 'custom:houseplan-card', view });
      next.hass = { ...base, callWS, fetchWithAuth: (path, init) => signed[path]
        ? window.fetch(signed[path], init) : Promise.resolve(new Response(null, { status: 404 })) };
      window.__card.replaceWith(next);
      window.__card = next;
    };
    window.__mountModelNotice('flat');
    return first.id;
  }, { bytes: [...bytes], row });

  await page.waitForFunction(() => window.__modelNoticeTransport.read > 0);
  assert.equal(await warning.count(), 0, 'pending catalog has not omitted a model');
  await page.evaluate(() => window.__modelNoticeTransport.release());
  await topView('visible').waitFor();
  const shared = { 'over-budget': ['Over budget.glb'], missing: ['Missing A.glb', 'Missing B.glb'],
    'decode-error': ['Broken.glb'] };
  await expectWarning({ ...shared, 'preview-error': ['No 2D preview.glb'] });
  assert.ok(await card.locator('.stage .dev').count(), 'existing devices and the plan stay available');
  const width = await card.evaluate(element => element._viewOr(element._baseVb()).w);
  const stage = await card.locator('.stage').boundingBox();
  await page.mouse.move(stage.x + stage.width * .5, stage.y + stage.height * .6);
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(previous => window.__card._viewOr(window.__card._baseVb()).w < previous, width);
  const evidence = process.env.HP_MODEL_NOTICE_EVIDENCE;
  if (evidence) {
    await mkdir(evidence, { recursive: true });
    await page.screenshot({ path: join(evidence, '2d.png') });
  }
  await page.evaluate(() => {
    const card = window.__card;
    for (let n = 0; n < 3; n++) card.hass = { ...card.hass };
  });
  await expectWarning({ ...shared, 'preview-error': ['No 2D preview.glb'] });

  const showFloor = async id => {
    await page.evaluate(id => window.__card._commitSpace(id), id);
    await page.waitForFunction(id => {
      const card = window.__card, stage = card.renderRoot.querySelector('.stage');
      return card._space === id && !!stage && !stage.inert && !card._floorSwitch && card._floorModelsReady();
    }, id);
  };
  await showFloor('single-notice');
  await expectWarning({ missing: ['Retry.glb'] });
  await showFloor('no-notice');
  assert.equal(await warning.count(), 0, 'the previous floor does not leak its warning');
  await page.evaluate(() => { window.__modelNoticeTransport.recovered = true; });
  await showFloor('single-notice');
  await topView('retry').waitFor();
  assert.equal(await warning.count(), 0, 'the warning clears when re-entering the repaired floor');

  await page.evaluate(() => {
    window.__modelNoticeTransport.recovered = false;
    window.__mountModelNotice('iso');
  });
  await page.waitForFunction(() => window.__card._model?.length > 0);
  await page.evaluate(id => window.__card._commitSpace(id), mixed);
  await page.waitForFunction(id => {
    const card = window.__card;
    return card._space === id && card._plan3dHost?.world?.labModels?.group.children.length === 3
      && card._spatial.hasCurrentPaint() && !card.renderRoot.querySelector('.stage')?.inert;
  }, mixed);
  await expectWarning(shared);
  if (evidence) await page.screenshot({ path: join(evidence, '3d.png') });
  await showFloor('single-notice');
  await expectWarning({ missing: ['Retry.glb'] });
  await showFloor('no-notice');
  assert.equal(await warning.count(), 0);
  assert.equal(await reportPageErrors(), false);
  console.log('#1658 GLB warning, grouped reasons and current-floor recovery in 2D and native 3D passed');
} finally {
  await browser.close();
}
