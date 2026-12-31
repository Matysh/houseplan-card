import assert from 'node:assert/strict';
import { launch, reportPageErrors } from './serve.mjs';
import { modelGlbFixture } from './helpers/model-glb-fixture.mjs';
import { expect } from 'playwright/test';

const { bytes, row } = modelGlbFixture({ repetitions: 2 });
const { page, browser } = await launch({ width: 1500, height: 1000 });
const card = page.locator('houseplan-card');
const modelTool = card.locator('[data-hp="tool"][data-tool="model3d"]');
const catalog = card.locator('[data-model-dialog="catalog"]');
const settings = card.locator('[data-model-dialog="properties"]');
const painted = id => card.locator('[data-kind="model3d"][data-id="' + id + '"] [data-model-view="top"]');
const field = (dialog, name) => dialog.locator('[data-model-field="' + name + '"]');
const uploadFile = (dialog, name = row.name, buffer = bytes) =>
  dialog.locator('input[type=file]').setInputFiles({ name, mimeType: row.mime, buffer });
const failedUpload = async (dialog, response, text) => {
  await page.evaluate(failure => { window.__modelTransport.nextUpload = failure; }, response);
  await uploadFile(dialog);
  await expect(dialog.getByRole('alert')).toHaveText(text);
};
const saved = () => page.evaluate(() => ({
  placements: structuredClone(window.__card._decorList.filter(shape => shape.kind === 'model3d')),
  writes: structuredClone(window.__modelTransport.writes),
}));
const settle = () => page.evaluate(() => window.__hpTest.waitForWrites());
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-5, [value, expected].join(' != '));

function stagePoint(points) {
  return card.evaluate((element, candidates) => {
    const target = element.renderRoot.querySelector('.decorlayer');
    for (const [x, y] of candidates) {
      const screen = new DOMPoint(x * 5000, y * 5000).matrixTransform(target.getScreenCTM());
      const hit = element.renderRoot.elementFromPoint(screen.x, screen.y);
      if (hit?.closest('.stage') && !hit.closest('.editor-secondary')) return { x: screen.x, y: screen.y };
    }
    throw Error('No uncovered model placement target');
  }, points);
}

async function placeAt(points) {
  const point = await stagePoint(points);
  await page.mouse.click(point.x, point.y);
  await settle();
}

async function panWithModelArmed() {
  const measure = () => card.evaluate(element => ({
    view: { ...element._viewOr(element._baseVb()) },
    assets: element._decorList.length,
    armed: element._decorImagePalette?.asset_id,
    writes: window.__modelTransport.writes.length,
  }));
  const before = await measure();
  assert.equal(before.armed, row.asset_id);
  const point = await stagePoint([[.44,.39],[.28,.55],[.63,.64]]);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 85, point.y + 36, { steps: 6 });
  await page.mouse.up();
  await settle();
  const after = await measure();
  assert.equal(after.armed, row.asset_id);
  assert.equal(after.assets, before.assets);
  assert.equal(after.writes, before.writes);
  assert.ok(Math.abs(after.view.x - before.view.x) > 25, 'drag pans the plan');
  near(after.view.w, before.view.w);
}

try {
  await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });
  await page.evaluate(async ({ row, bytes }) => {
    const c = window.__card;
    await window.__hpTest.setServerConfig(config => {
      const floor = { id: 'model-floor', title: 'Model floor', coordinate_version: 1, cell_cm: 1, view_box: [0,0,5,5],
        rooms: [{ id: 'r', name: 'Room', poly: [[.2,.2],[4.8,.2],[4.8,4.8],[.2,4.8]] }],
        decor: [], settings: { show_names: false, hide_decor: false } };
      config.spaces = [floor, { ...floor, id: 'repair-floor', title: 'Repair floor', decor: [
        { id: 'missing-model', kind: 'model3d', name: 'Missing.glb', asset_id: 'e'.repeat(64),
          x: 1.75, y: 2, w: .9, h: .75, height_cm: 80, elevation_cm: 10 },
      ] }];
      config.markers = [];
      return config;
    });
    const base = c.hass, transport = { assets: [], upload: [], writes: [], signs: 0, downloads: 0, uploadRequests: 0 };
    window.__modelTransport = transport;
    const signed = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'model/gltf-binary' }));
    const fetch = window.fetch;
    window.fetch = function (url, init) {
      if (String(url) === signed) transport.downloads++;
      return fetch.call(this, url, init);
    };
    c.hass = { ...base, callWS: async command => {
      switch (command.type) {
        case 'houseplan/config/get': return { ...(await base.callWS(command)), model_assets_api: 1 };
        case 'houseplan/config/set':
          transport.writes.push({ api: command.model_assets_api, config: structuredClone(command.config) });
          return base.callWS(command);
        case 'houseplan/assets/list': return { assets: transport.assets };
        case 'houseplan/assets/resolve':
          return { assets: transport.assets.filter(asset => command.asset_ids.includes(asset.asset_id)) };
        case 'houseplan/content/sign': {
          const result = await base.callWS(command);
          if (!command.paths.includes(row.url)) return result;
          transport.signs++;
          return { urls: { ...(result?.urls ?? {}), [row.url]: signed } };
        }
        default: return base.callWS(command);
      }
    }, fetchWithAuth: async (path, request) => {
      if (path !== '/api/houseplan/assets/upload') return base.fetchWithAuth(path, request);
      transport.uploadRequests++;
      const failure = transport.nextUpload;
      if (failure) {
        delete transport.nextUpload;
        if (failure.defer) await new Promise(resolve => { transport.releaseUpload = resolve; });
        if (failure.network) throw new TypeError('Raw network failure');
        return failure.raw ? new Response(failure.raw, { status: failure.status })
          : Response.json(failure.body, { status: failure.status });
      }
      const file = request.body.get('file');
      const data = [...new Uint8Array(await file.arrayBuffer())];
      transport.upload.push({ method: request.method, name: file.name, same: data.join(',') === bytes.join(',') });
      transport.assets = [row];
      return new Response(JSON.stringify({ asset: row, reused: false }), { headers: { 'content-type': 'application/json' } });
    } };
    c._haModelAssetsApi = 1;
    c._commitSpace('model-floor');
    await window.__hpTest.setMode('decor');
  }, { row, bytes: [...bytes] });
  await modelTool.click();
  await catalog.waitFor();
  await uploadFile(catalog, 'chair.gltf');
  await expect(catalog.getByRole('alert')).toHaveText('Choose a .glb file. Export the model as GLB 2.0.');
  await uploadFile(catalog, 'empty.glb', Buffer.alloc(0));
  await expect(catalog.getByRole('alert')).toHaveText('The file is empty. Export the model again and select the new file.');
  await uploadFile(catalog, 'large.glb', Buffer.alloc(10 * 1024 ** 2 + 1));
  await expect(catalog.getByRole('alert')).toHaveText(/too large \(maximum 10 MiB\).*export it again/);
  assert.equal(await page.evaluate(() => window.__modelTransport.uploadRequests), 0);

  await failedUpload(catalog,
    { status: 400, body: { error: 'invalid_model', message: 'Raw validation detail must not be shown' } },
    /could not be read.*export it again as GLB 2\.0/);
  await failedUpload(catalog, { status: 400, body: { error: 'external_model_resource' } },
    /refers to separate data or textures.*all textures embedded/);
  await failedUpload(catalog, { status: 400, body: { error: 'unsupported_model', reason: 'mesh_compression' } },
    /compression is unsupported.*Disable Draco and Meshopt/);
  await failedUpload(catalog, { status: 400, body: { error: 'model_limit', reason: 'triangles', limit: 90001 } },
    /too many triangles \(maximum 90,001\).*Simplify the mesh/);
  await failedUpload(catalog, { status: 400, body: { error: 'model_limit', reason: 'texture_edge', limit: 2048 } },
    /texture is too long \(maximum 2,048 px\).*Resize it/);
  await failedUpload(catalog, { status: 507, body: { error: 'capacity_exceeded', reason: 'storage_files', limit: 200 } },
    /file limit \(maximum 200\).*Remove unused files/);
  await failedUpload(catalog, { status: 403, raw: 'Forbidden' }, /permission to edit the plan/);
  await failedUpload(catalog, { status: 413, raw: 'Proxy error' }, /check the upload limit on your proxy/);
  await failedUpload(catalog, { status: 503, raw: 'Service unavailable' }, /cannot accept uploads right now.*try again/);
  await failedUpload(catalog, { network: true }, /upload was interrupted.*Check your connection/);
  await page.evaluate(() => {
    window.__modelTransport.nextUpload = { status: 400, body: { error: 'invalid_model' }, defer: true };
  });
  await uploadFile(catalog);
  await page.waitForFunction(() => window.__modelTransport.releaseUpload);
  await catalog.locator('[slot=footer]').getByRole('button', { name: 'Close', exact: true }).click();
  await catalog.waitFor({ state: 'hidden' });
  await modelTool.click();
  await catalog.waitFor();
  await page.evaluate(() => window.__modelTransport.releaseUpload());
  await expect(catalog.getByRole('alert')).toHaveCount(0);
  await uploadFile(catalog);
  await catalog.getByText(row.name, { exact: true }).waitFor();
  await expect(catalog.getByRole('alert')).toHaveCount(0);
  await page.waitForFunction(() => window.__modelTransport.signs > 0);
  await field(catalog, 'length').fill('118.5');
  await field(catalog, 'width').fill('62.5');
  await field(catalog, 'height').fill('91.5');
  await catalog.locator('[data-model-action="place"]').click();
  await catalog.waitFor({ state: 'hidden' });
  await page.getByText('Click to place. Drag to pan the plan. Press Esc to cancel.', { exact: true }).waitFor();
  await panWithModelArmed();
  await placeAt([[.44,.39],[.28,.55],[.63,.64]]);
  const first = await saved();
  assert.equal(first.placements.length, 1);
  const a = first.placements[0];
  near(a.w * 240, 118.5);
  near(a.h * 240, 62.5);
  near(a.height_cm, 91.5);
  assert.equal(a.elevation_cm, 0);
  assert.equal(a.asset_id, row.asset_id);
  assert.equal(first.writes.at(-1).api, 1);
  await painted(a.id).waitFor();
  assert.match(await painted(a.id).getAttribute('href'), /^data:image\/png;base64,/);

  await modelTool.click();
  await catalog.waitFor();
  await catalog.getByText(row.name, { exact: true }).waitFor();
  await field(catalog, 'length').fill('154');
  await field(catalog, 'height').fill('102');
  await catalog.locator('[data-model-action="place"]').click();
  await catalog.waitFor({ state: 'hidden' });
  await placeAt([[.34,.65],[.65,.3],[.2,.7]]);
  const second = await saved();
  assert.equal(second.placements.length, 2);
  const b = second.placements[1];
  assert.notEqual(b.id, a.id);
  assert.equal(b.asset_id, a.asset_id);
  assert.deepEqual(second.placements[0], a);
  near(b.w * 240, 154);
  near(b.height_cm, 102);

  // The actual transformed model, its rendered top view and the persisted
  // value must all follow the shared decor rotation gesture and history.
  await painted(a.id).click();
  const transform = card.locator('.dtframe');
  const rotation = transform.locator('.dtrot');
  await rotation.waitFor();
  assert.equal(await transform.locator('.dtedge').count(), 4);
  const rotatePoints = await transform.evaluate(el => {
    const box = el.querySelector('.dtbox');
    const knob = el.querySelector('.dtrot');
    const x = box.x.baseVal.value + box.width.baseVal.value / 2;
    const y = box.y.baseVal.value + box.height.baseVal.value / 2;
    const distance = y - knob.cy.baseVal.value;
    const m = el.getScreenCTM();
    const screen = (xx, yy) => {
      const p = new DOMPoint(xx, yy).matrixTransform(m);
      return { x: p.x, y: p.y };
    };
    return [screen(x, y - distance), screen(x + distance, y)];
  });
  const [start, end] = rotatePoints;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
  await settle();
  const rotated = (await saved()).placements[0];
  near(rotated.angle, 90);
  assert.match(await transform.getAttribute('transform'), /^rotate\(90 /);
  assert.equal((await saved()).writes.at(-1).config.spaces[0].decor[0].angle, 90);
  await card.locator('[data-hp="zoom-fit"]').focus();
  await page.keyboard.press('Control+z');
  await settle();
  assert.deepEqual((await saved()).placements[0], a);
  await page.keyboard.press('Control+Shift+z');
  await settle();
  near((await saved()).placements[0].angle, 90);
  await page.keyboard.press('Control+z');
  await settle();
  assert.deepEqual((await saved()).placements[0], a);

  await page.evaluate(() => {
    const c = window.__card;
    c.hass = { ...c.hass, config: { ...c.hass.config, unit_system: { ...c.hass.config?.unit_system, length: 'mi' } } };
  });
  await painted(b.id).dblclick({ force: true });
  await settings.waitFor();
  await settings.getByText('in', { exact: true }).first().waitFor();
  for (const [name, title] of [['length', 'Width'], ['width', 'Depth'], ['height', 'Height']]) {
    await expect(settings.locator(`.hpf-field:has([data-model-field="${name}"]) > label`)).toContainText(title);
  }
  near(Number(await field(settings, 'length').inputValue()), 154 / 2.54);
  const save = settings.locator('[data-model-action="save"]');
  await field(settings, 'height').fill('0.001');
  await save.click();
  await settings.getByRole('alert').waitFor();
  assert.deepEqual((await saved()).placements, second.placements, 'invalid input never reaches the server');
  await field(settings, 'length').fill('65');
  await field(settings, 'width').fill('33');
  await field(settings, 'height').fill('40');
  await field(settings, 'rotation').fill('31');
  await field(settings, 'elevation').fill('16');
  await save.click();
  await settings.waitFor({ state: 'hidden' });
  await settle();
  const final = await saved();
  assert.deepEqual(final.placements[0], a);
  const changed = final.placements[1];
  near(changed.w * 240, 65 * 2.54);
  near(changed.h * 240, 33 * 2.54);
  near(changed.x + changed.w / 2, b.x + b.w / 2);
  near(changed.y + changed.h / 2, b.y + b.h / 2);
  near(changed.height_cm, 40 * 2.54);
  near(changed.elevation_cm, 16 * 2.54);
  assert.equal(changed.angle, 31);
  assert.deepEqual(await page.evaluate(() => window.__modelTransport.upload), [
    { method: 'POST', name: row.name, same: true },
  ]);
  await page.evaluate(async () => {
    await window.__hpTest.switchSpace('repair-floor');
    await window.__hpTest.setMode('decor');
  });
  const missing = card.locator('[data-id="missing-model"][data-model-state="missing"]');
  await missing.waitFor();
  await missing.dblclick();
  await settings.waitFor();
  await page.evaluate(async () => {
    const c = window.__card, hass = c.hass;
    c.hass = { ...hass, language: 'ru', locale: { ...hass.locale, language: 'ru' } };
    await c.updateComplete;
  });
  await failedUpload(settings, { status: 400, body: { error: 'model_limit', reason: 'texture_pixels', limit: 8000000 } },
    /суммарно слишком много пикселей \(не более 8\s000\s000\).*Уменьшите их разрешение/);
  const beforeReplace = (await saved()).placements[0];
  assert.equal(beforeReplace.asset_id, 'e'.repeat(64), 'rejected replacement leaves the model draft intact');
  await uploadFile(settings);
  await expect(settings.getByRole('alert')).toHaveCount(0);
  await expect(save).toBeEnabled();
  await save.click();
  await settings.waitFor({ state: 'hidden' });
  await settle();
  assert.deepEqual((await saved()).placements[0], { ...beforeReplace, asset_id: row.asset_id, name: row.name });
  await page.evaluate(() => window.__hpTest.switchSpace('model-floor'));
  // Mount a fresh product card, reading only the config this editor sent to
  // the writer and the original signed bytes. No JS scene survives the mount.
  await page.evaluate(async ({ config }) => {
    const previous = window.__card;
    const restored = document.createElement('houseplan-card');
    restored.setConfig({ type: 'custom:houseplan-card', view: 'iso' });
    const upstairs = { ...structuredClone(config.spaces[0]), id: 'cache-other-floor', title: 'Other floor', decor: [] };
    config.spaces.push(upstairs);
    restored.hass = { ...previous.hass, callWS: async command => {
      if (command.type === 'houseplan/config/get')
        return { ...(await previous.hass.callWS(command)), config: structuredClone(config) };
      return previous.hass.callWS(command);
    } };
    previous.replaceWith(restored);
    window.__restoredModelCard = restored;
    window.__modelMountStarted = performance.now();
  }, final.writes.at(-1));
  await page.waitForFunction(() => {
    const restored = window.__restoredModelCard;
    return restored?._plan3dHost?.world?.labModels?.group.children.length === 2
      && restored._spatial.hasCurrentPaint() && !restored.renderRoot.querySelector('.stage')?.inert;
  }, null, { timeout: 15000 });
  const restored = await page.evaluate(() => {
    const c = window.__restoredModelCard;
    return {
      scale: c._gridPitch,
      placements: c._decorList.filter(shape => shape.kind === 'model3d'),
      models: c._plan3dHost.world.labModels.group.children.map(wrapper => ({
        position: wrapper.position.toArray(), rotation: wrapper.rotation.y,
        meshes: wrapper.children[0].children.length,
      })),
    };
  });
  assert.deepEqual(restored.placements, final.placements);
  assert.equal(restored.models.length, 2);
  assert.equal(restored.models[1].meshes, 1);
  near(restored.models[1].position[1], changed.elevation_cm * restored.scale);
  near(restored.models[1].rotation, -31 * Math.PI / 180);
  const modelPerformance = await page.evaluate(async () => {
    const card = window.__restoredModelCard, host = card._plan3dHost;
    const atlases = host.world.labModels.ambient.map(item => item.target);
    const coldVisibleMs = performance.now() - window.__modelMountStarted;
    const frames = [];
    const stage = card.renderRoot.querySelector('.stage');
    const { left, top, width, height } = stage.getBoundingClientRect();
    for (let index = 0; index < 6; index++) {
      const start = performance.now();
      stage.dispatchEvent(new WheelEvent('wheel', { deltaY: index % 2 ? 80 : -80,
        clientX: left + width / 2, clientY: top + height / 2, bubbles: true, cancelable: true }));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      frames.push(performance.now() - start);
    }
    const current = host.world.labModels.ambient.map(item => item.target);
    return { coldVisibleMs, frames, reused: current.every((texture, i) => texture === atlases[i]),
      allocated: atlases.filter(Boolean).length,
      atlasSourceBytes: atlases.reduce((sum, atlas) => sum + (atlas ? atlas.width * atlas.height * 5 : 0), 0),
      rendererTextures: host.viewport.output.renderer.info.memory.textures };
  });
  assert.equal(modelPerformance.allocated, 2, 'lit opaque models receive a GPU depth atlas');
  assert.equal(modelPerformance.reused, true, 'camera zoom reuses the already prepared model atlases');
  const downloads = await page.evaluate(() => window.__modelTransport.downloads);
  const switchFloor = async (id, modelCount) => {
    await page.evaluate(floor => window.__restoredModelCard._commitSpace(floor), id);
    await page.waitForFunction(({ floor, count }) => {
      const card = window.__restoredModelCard, stage = card.renderRoot.querySelector('.stage');
      return card._space === floor && !stage?.inert && card._spatial.hasCurrentPaint()
        && card._plan3dHost.world.labModels.group.children.length === count;
    }, { floor: id, count: modelCount });
  };
  await switchFloor('cache-other-floor', 0);
  const warmStarted = Date.now();
  await switchFloor('model-floor', 2);
  assert.equal(await page.evaluate(() => window.__modelTransport.downloads), downloads,
    'warm return reuses decoded models across the actual floor change');
  console.log(JSON.stringify({ modelPerformance, warmReturnMs: Date.now() - warmStarted }));
  assert.equal(await reportPageErrors(), false);
  console.log('#1695 GLB upload failures explain the cause, then the corrected file can be added or used as a replacement');
  console.log('#1627 GLB upload, signed 2D preview, reuse, saved transforms and fresh native 3D mount passed');
} finally {
  await browser.close();
}
