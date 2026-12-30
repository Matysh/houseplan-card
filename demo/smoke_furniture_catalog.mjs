import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { launchColdView, reportPageErrors } from './serve.mjs';
import { modelGlbFixture } from './helpers/model-glb-fixture.mjs';
import { loadBundledPlan3dHost } from './helpers/plan-3d-bundle.mjs';

const preview = 'b'.repeat(64), reference = { format: 1, version: 'test-v1', sha256: 'c'.repeat(64) };
const source = process.env.HP_FURNITURE_CATALOG_V1;
const out = process.env.HP_FURNITURE_EVIDENCE;
const local = source ? JSON.parse(await readFile(join(source, 'latest.json'), 'utf8')) : null;
const makeFixture = () => {
  const { row, bytes } = modelGlbFixture();
  const item = { name: { en: 'Stock chair', ru: 'Stock chair' }, category: 'chair', group: 'furniture',
    width: 50, depth: 50, height: 100, elevation: 0, model: row.asset_id, preview,
    fallback: [{ x: 0, y: 0, w: 1, h: 1, radius: .04, bottom: 0, top: 100 }] };
  return { manifest: { format: 1, version: reference.version, features: ['material-finishes'], items: {
    chair: item, future_chair: item, sofa_corner_right: { ...item, hidden: true },
    salon_modular: { ...item, category: 'sofa', name: { en: 'Modular sofa', ru: 'Модульный диван' } },
    dock_wash: { ...item, category: 'vacuums', name: { en: 'Washing dock', ru: 'Моющая станция' } },
  },
    objects: { [row.asset_id]: { bytes: row.bytes, kind: 'glb', model: row.model } } },
  files: { [row.asset_id]: [...bytes] } };
};
const fixture = local ? {
  manifest: JSON.parse(await readFile(join(source, 'manifests', local.sha256 + '.json'), 'utf8')),
  files: {},
} : makeFixture();
const publicSymbol = Object.entries(fixture.manifest.items).filter(([, item]) => !item.hidden).map(([id]) => id);
const samples = ['computer_desktop', 'stairs_top_landing'].filter(id => publicSymbol.includes(id));
// A release candidate can exercise the exact added models instead of sampling
// the old catalog. The normal smoke still uses its deterministic small fixture.
const chosen = process.env.HP_FURNITURE_SYMBOLS?.split(',');
if (chosen) assert.ok(local && chosen.length && new Set(chosen).size === chosen.length
  && chosen.every(id => publicSymbol.includes(id)), 'requested symbols must be public and present in the local catalog');
const sampled = chosen ?? [...samples, ...publicSymbol.filter(id => !samples.includes(id))];
const count = chosen?.length ?? (local ? 53 : 2);
const inCanonicalPlan = shape => ({ ...shape, x: shape.x * 5, y: shape.y * 5, w: shape.w * 5, h: shape.h * 5 });
const decor = Array.from({ length: count }, (_, n) => ({
  kind: 'furniture', id: 'stock-' + n, symbol: sampled[n], x: .13 + n % 8 * .095,
  y: .13 + Math.floor(n / 8) * .105, w: .055, h: .055, angle: n % 3 * 30, flip_h: n % 2 === 0,
  ...(n === 0 ? { color: '#563a2c', opacity: .8, height_cm: 84, elevation_cm: 12 } : {}),
  ...(chosen && sampled[n] === 'vacuum_wash' ? { material_colors: { 'furn.body': '#286c8d' } } : {}),
})).map(inCanonicalPlan);
const { page, browser } = await launchColdView({ width: 1280, height: 800 }, 1, ['--enable-unsafe-swiftshader'], { reducedMotion: 'reduce' });

try {
  let assetRequestCount = 0;
  let delayAssets = true;
  let assetStatus = 200;
  let releaseAssets;
  const barrier = new Promise(resolve => { releaseAssets = resolve; });
  await page.route(/\/fixture-catalog\/[a-f0-9]+\.(?:glb|webp|png)$/, async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    const [sha, ext] = name.split('.');
    if (ext === 'glb') {
      assetRequestCount++;
      if (delayAssets) await barrier;
      if (assetStatus !== 200) return route.fulfill({ status: assetStatus });
    }
    const body = local ? await readFile(join(source, 'objects', name))
      : ext === 'glb' ? Buffer.from(fixture.files[sha])
      : Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
    if (local) assert.equal(createHash('sha256').update(body).digest('hex'), sha);
    await route.fulfill({ status: 200, contentType: ext === 'glb' ? 'model/gltf-binary' : local && ext === 'webp' ? 'image/webp' : 'image/png', body });
  });
  const mount = (view, placements = decor) => page.evaluate(({ view, manifest, ref, decor }) => {
    const previous = window.__card, base = window.__catalogHass ?? previous.hass;
    window.__catalogHass = base;
    window.__catalogCalls = [];
    window.__catalogTransportFailure = false;
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', default_floor: 'catalog-floor', view });
    const room = { id: 'room', name: 'Room', poly: [[.2,.2],[4.8,.2],[4.8,4.8],[.2,4.8]] };
    const first = { id: 'catalog-floor', title: 'Catalog floor', coordinate_version: 1, cell_cm: 1, view_box: [0,0,5,5],
      rooms: [room], decor, settings: { show_names: false, hide_decor: false } };
    const other = { ...first, id: 'catalog-second', title: 'Other floor', decor: [] };
    localStorage.clear();
    const connection = Object.assign(new EventTarget(), base.connection, { connected: true });
    card.hass = { ...base, connection, callWS: async command => {
      if (command.type === 'houseplan/config/get') {
        const response = await base.callWS(command);
        return { ...response, config: { ...response.config, spaces: [first, other], markers: [],
          settings: { ...response.config.settings, volumetric_view: true } } };
      }
      if (command.type === 'houseplan/content/sign') {
        return { urls: Object.fromEntries(command.paths.filter(path => path.includes('/furniture/'))
          .map(path => [path, '/fixture-catalog/' + path.split('/').pop()])) };
      }
      return base.callWS(command);
    }, fetchWithAuth: async (path, init) => {
      window.__catalogCalls.push(path);
      if (path.startsWith('/api/houseplan/furniture/catalog')) {
        return Response.json({ automatic: true, loading: false, error: null, reference: ref, manifest });
      }
      if (path.startsWith('/api/houseplan/content/furniture/')) {
        if (path.endsWith('.glb') && window.__catalogTransportFailure)
          throw new TypeError('Fixture transport unavailable');
        return fetch('/fixture-catalog/' + path.split('/').pop(), init);
      }
      return new Response(null, { status: 404 });
    } };
    document.getElementById('host').replaceChildren(card);
    window.__card = card;
  }, { view, manifest: fixture.manifest, ref: local ? { format: 1, version: local.version, sha256: local.sha256 } : reference, decor: placements });

  await mount('flat');
  await page.waitForFunction(count => {
    const card = window.__card;
    return !card._booting && !card._bootFading && !card._floorPreparation?.pending
      && card.renderRoot.querySelectorAll('image[data-furniture-preview="catalog"]').length === count;
  }, count);
  if (chosen?.includes('vacuum_wash')) {
    // A real package uses the same authored finish and its mask on the plan.
    const robot = decor.find(shape => shape.symbol === 'vacuum_wash');
    assert.deepEqual(fixture.manifest.items.vacuum_wash.finishes.map(slot => [slot.key, slot.color]),
      [['furn.body', '#ffffff']]);
    await page.waitForFunction(shape => {
      const catalog = window.__card._furnitureCatalog;
      const preview = catalog.preview(shape);
      return preview?.startsWith('data:image/png;base64,');
    }, robot);
  }
  assert.ok((await page.evaluate(() => window.__catalogCalls)).every(path => !path.includes('?view=3d')));
  if (out) {
    await mkdir(out, { recursive: true });
    await page.screenshot({ path: join(out, '2d.png') });
  }

  await mount('flat', [
    { kind: 'furniture', id: 'chair-in-corner', symbol: 'chair', x: .32, y: .60, w: .08, h: .09 },
    { kind: 'furniture', id: 'sectional', symbol: 'sofa_corner_right', x: .20, y: .20, w: .48, h: .57 },
  ].map(inCanonicalPlan));
  const previewFor = id => page.locator(`image[data-furniture-preview="catalog"][data-id="${id}"]`);
  const toolbar = page.locator('[data-hp="toolbar"][data-kind="decor"]');
  await expect(previewFor('sectional')).toBeVisible();
  await page.locator('[data-hp="mode-tab"][data-mode="decor"]').click();
  await expect(toolbar.locator('[data-tool="select"]')).toHaveClass(/\bon\b/);
  const strokePoint = (selector, id) => page.locator(`.stage.mode-decor ${selector}[data-id="${id}"]`)
    .evaluate(path => {
      const { x, y } = path.getPointAtLength(4).matrixTransform(path.getScreenCTM());
      return { x, y };
    });
  const chairStroke = await strokePoint('.dfurniturehit:not(.dfurniturefill)', 'chair-in-corner');
  await page.mouse.click(chairStroke.x, chairStroke.y);
  await expect.poll(() => page.evaluate(() => window.__card._decorSel)).toBe('chair-in-corner');

  await toolbar.locator('[data-tool="erase"]').click();
  const blankCorner = await previewFor('sectional').evaluate(image => {
    const point = new DOMPoint(image.width.baseVal.value * .14, image.height.baseVal.value * .88);
    return point.matrixTransform(image.getScreenCTM()).toJSON();
  });
  const confirm = page.locator('hp-dialog[data-kind="confirm"]');
  await page.mouse.click(blankCorner.x, blankCorner.y);
  await expect(confirm).toHaveCount(0);
  await expect(previewFor('sectional')).toBeVisible();
  const sofaStroke = await strokePoint('.derasehit', 'sectional');
  await page.mouse.click(sofaStroke.x, sofaStroke.y);
  await confirm.locator('[data-hp="dialog-confirm"]').click();
  await expect(previewFor('sectional')).toHaveCount(0);
  await expect(previewFor('chair-in-corner')).toBeVisible();

  if (fixture.manifest.items.salon_modular && fixture.manifest.items.dock_wash) {
    // #1918: the colour preview does not supply hit geometry, and the empty
    // corner of a new catalog-only model must not cover an object underneath.
    await mount('flat', [
      { kind: 'rect', id: 'under-sofa', x: .57, y: .60, w: .08, h: .09, fill: true },
      { kind: 'furniture', id: 'module', symbol: 'salon_modular', x: .20, y: .20, w: .56, h: .57 },
    ].map(inCanonicalPlan));
    const preview = previewFor('module');
    await expect(preview).toBeVisible();
    await page.locator('[data-hp="mode-tab"][data-mode="decor"]').click();
    await toolbar.locator('[data-tool="select"]').click();
    await expect(toolbar.locator('[data-tool="select"]')).toHaveClass(/\bon\b/);
    const point = (x, y) => preview.evaluate((image, [x, y]) =>
      new DOMPoint(image.width.baseVal.value * x, image.height.baseVal.value * y)
        .matrixTransform(image.getScreenCTM()).toJSON(), [x, y]);
    const select = async (x, y, id) => {
      const target = await point(x, y);
      await page.mouse.click(target.x, target.y);
      await expect.poll(() => page.evaluate(() => window.__card._decorSel)).toBe(id);
    };
    await select(.73, .78, 'under-sofa');
    await select(.22, .78, 'module');
    await toolbar.locator('[data-tool="furniture"]').click();
    await page.locator('[data-action="furniture-category-filter"]').click();
    const vacuums = page.locator('[data-hp="furniture-category"][data-id="vacuums"]');
    await expect(vacuums.locator('svg path[stroke="currentColor"]')).toHaveCount(1);
    await vacuums.click();
    const dock = page.locator('[data-hp="furniture-item"][data-id="dock_wash"]');
    await expect(dock.locator('svg path[stroke="currentColor"]')).toHaveCount(1);
    await expect(dock.locator('img, image')).toHaveCount(0);
    if (out) await page.screenshot({ path: join(out, 'vacuum-menu.png') });
  }

  const bundle = JSON.parse(await readFile(new URL('./srv/assets/houseplan-assets.json', import.meta.url), 'utf8'));
  const runtime = bundle.files.find(file => /(?:^|\/)plan-3d-runtime-[^/]+\.js$/.test(file.path)).path;
  await page.evaluate(async ({ runtime, loadSource }) => {
    const Plan3dHost = await (new Function('return (' + loadSource + ')'))()(runtime);
    const stats = window.__stockStartup = { parallel: null, links: 0, draws: 0, first: null };
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const context = getContext.call(this, kind, ...args);
      if (kind === 'webgl2' && context) stats.parallel = !!context.getExtension('KHR_parallel_shader_compile');
      return context;
    };
    for (const [command, counter] of [['linkProgram', 'links'], ['drawElements', 'draws'], ['drawArrays', 'draws']]) {
      const original = WebGL2RenderingContext.prototype[command];
      WebGL2RenderingContext.prototype[command] = function (...args) {
        stats[counter]++;
        return original.apply(this, args);
      };
    }
    const present = Plan3dHost.prototype.present;
    Plan3dHost.prototype.present = function (...args) {
      const viewport = this.viewport;
      if (!stats.first && !viewport.__startupFrameObserved) {
        viewport.__startupFrameObserved = true;
        const paint = viewport.onPaint;
        viewport.onPaint = frame => {
          if (frame.complete && !stats.first) stats.first = {
            furniture: this.world.labModels.group.children.length, shadowCasters: this.world.labModels.stockShadowCasters.children.length,
            shadows: this.world.labModels.shadows.length, fallback: this.world.furniture.children.length,
          };
          paint(frame);
        };
      }
      return present.apply(this, args);
    };
  }, { runtime, loadSource: loadBundledPlan3dHost.toString() });
  const firstModelRequest = page.waitForRequest(/\/fixture-catalog\/[a-f0-9]+\.glb$/);
  await mount('iso');
  await firstModelRequest;
  assert.ok(await page.evaluate(() => {
    const card = window.__card;
    return card._floorPassive && !card._plan3dHost
      && card.renderRoot.querySelector('[data-hp-floor-cache="preparing"]');
  }), 'the first 3D frame must wait on the startup surface while stock models load');
  await expect.poll(() => page.evaluate(() => window.__stockStartup.parallel)).not.toBeNull();
  const duringLoad = await page.evaluate(() => window.__stockStartup);
  assert.equal(duringLoad.draws, 0, 'warming shaders must not render a temporary scene');
  assert.equal(duringLoad.first, null);
  if (duringLoad.parallel) assert.ok(duringLoad.links > 0, 'start compiling while the GLB remains blocked');
  const catalogCalls = await page.evaluate(() => window.__catalogCalls);
  assert.ok(catalogCalls.some(path => path.includes('?view=3d')));
  assert.ok(catalogCalls.some(path => /^\/api\/houseplan\/content\/furniture\/_\/[a-f0-9]{64}\.glb$/.test(path)),
    'the stock GLB request uses a stable authenticated path');
  if (out) await page.screenshot({ path: join(out, '3d-loading.png') });
  delayAssets = false;
  releaseAssets();
  const waitForFurnitureFrame = () => page.waitForFunction(count => {
    const card = window.__card, host = card._plan3dHost;
    return card._spatial.hasCurrentPaint() && !host?.viewport.blocked
      && host?.viewport.painted === host?.frame && host?.world?.labModels.group.children.length === count;
  }, count, { timeout: 45_000 }); // software 3D on a busy runner: slow, not stuck
  await waitForFurnitureFrame().catch(async error => {
      console.log(await page.evaluate(() => {
        const card = window.__card, host = card._plan3dHost;
        return { calls: window.__catalogCalls, mode: card._mode, display: card._spaceDisplayForRender(),
          catalog: card._furnitureCatalog.revision, decor: card._decorList.length,
          fallbackCount: host?.world?.furniture.children.length, modelCount: host?.world?.labModels.group.children.length,
          stockShapes: host?.presentation?.world?.modelShapes, render: card._renderProjection };
    }), { assetRequestCount });
      await reportPageErrors();
      throw error;
    });
  const rendered = await page.evaluate(() => {
    const card = window.__card, { world, presentation } = card._plan3dHost;
    const input = presentation.world;
    return {
      config: structuredClone(card._decorList),
      stock: input?.modelShapes?.map(shape => [shape.id, shape.height_cm, shape.elevation_cm]),
      shadowCasters: world.labModels.stockShadowCasters.children.length,
      fallback: world.furniture.children.length,
    };
  });
  const firstFrame = await page.evaluate(() => window.__stockStartup.first);
  assert.ok(firstFrame);
  assert.deepEqual({ ...firstFrame, shadows: local ? count : firstFrame.shadows },
    { furniture: count, shadowCasters: count, shadows: count, fallback: 0 });
  assert.equal(rendered.shadowCasters, count);
  assert.equal(rendered.fallback, 0);
  assert.deepEqual(rendered.stock?.[0], ['stock-0', 84, 12]);
  assert.deepEqual(rendered.config, decor);
  const unique = new Set(decor.map(shape => fixture.manifest.items[shape.symbol].model)).size;
  assert.equal(assetRequestCount, unique);
  if (out) {
    await page.screenshot({ path: join(out, '3d.png') });
    await writeFile(join(out, 'result.json'), JSON.stringify({ placements: count, unique, ...rendered }, null, 2));
  }
  // Lovelace detaches and later reconnects the same card on a view change.
  const detachment = await page.evaluate(() => {
    const card = window.__card;
    const before = card._plan3dHost.world.labModels.shadows.length;
    card.remove();
    const assets = card._spatial.presentation?.world.modelAssets;
    const stale = [...assets?.values() ?? []].some(asset => [asset.shadowMask, asset.contactMask]
      .some(mask => mask && (!mask.width || !mask.height)));
    return { before, stale };
  });
  if (!local) assert.equal(detachment.before, count, 'the fixture must render stock model contact shadows');
  assert.equal(detachment.stale, false, 'a detached card must release its presentation with its shadow masks');
  await page.evaluate(() => document.getElementById('host').append(window.__card));
  await waitForFurnitureFrame();
  if (!local) {
    assert.equal(await page.evaluate(() => window.__card._plan3dHost.world.labModels.shadows.length), count);
  }
  const waitForFallback = () => page.waitForFunction(() => {
    const card = window.__card, host = card._plan3dHost;
    return card._spatial.hasCurrentPaint() && host?.viewport.painted?.complete
      && host.world.furniture.children.length > 0 && host.world.labModels.group.children.length === 0;
  }, null, { timeout: 15_000 });
  const failOnMount = async (status, transport = false) => {
    assetStatus = status;
    await page.evaluate(transport => {
      window.__catalogTransportFailure = transport;
      const card = window.__card;
      card.remove();
      document.getElementById('host').append(card);
      window.__failedCatalogCard = card;
    }, transport);
    await waitForFallback();
  };
  const modelRequests = () => page.evaluate(() => window.__catalogCalls.filter(path =>
    /^\/api\/houseplan\/content\/furniture\/_\/[a-f0-9]{64}\.glb$/.test(path)).length);
  const tick = () => page.evaluate(async () => {
    window.__card.requestUpdate();
    await window.__card.updateComplete;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const returnToTab = () => page.evaluate(() => {
    const previous = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      visibility = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
    } finally {
      if (previous) Object.defineProperty(document, 'visibilityState', previous);
      else Reflect.deleteProperty(document, 'visibilityState');
    }
  });
  const reconnect = () => page.evaluate(() => {
    const { connection } = window.__card.hass;
    connection.connected = false;
    connection.dispatchEvent(new Event('disconnected'));
    connection.connected = true;
    connection.dispatchEvent(new Event('ready'));
  });

  await failOnMount(503);
  let failedRequests = await modelRequests();
  assetStatus = 200;
  await tick();
  assert.equal(await modelRequests(), failedRequests, 'an ordinary card update must not retry the failed GLB');
  await returnToTab();
  await waitForFurnitureFrame();
  assert.equal(await modelRequests(), failedRequests + unique);
  assert.ok(await page.evaluate(() => window.__card === window.__failedCatalogCard && window.__card.isConnected));

  await failOnMount(200, true);
  failedRequests = await modelRequests();
  await page.evaluate(() => { window.__catalogTransportFailure = false; });
  await reconnect();
  await waitForFurnitureFrame();
  assert.equal(await modelRequests(), failedRequests + unique);
  assert.ok(await page.evaluate(() => window.__card === window.__failedCatalogCard && window.__card.isConnected));

  await failOnMount(404);
  failedRequests = await modelRequests();
  assetStatus = 200;
  await returnToTab();
  await tick();
  assert.equal(await modelRequests(), failedRequests, 'a missing catalog file must not be retried on tab return');
  assert.equal(await reportPageErrors(), false);
  console.log('Furniture catalog: 2D previews, complete first 3D frame, and recovery on ' + count + ' saved placements');
} finally {
  await browser.close();
}
