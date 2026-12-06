import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { makeLargeHouseFixture } from './fixtures/large-house.mjs';
import { addPerf3dFurniture } from './fixtures/perf-3d-furniture.mjs';
import { launchColdView, reportPageErrors, requirePinnedBrowser } from './serve.mjs';

const reviewDir = process.env.HP_1686_FURN_COMPARE_PNGS;
if (reviewDir) await mkdir(reviewDir, { recursive: true });

requirePinnedBrowser('#1686 furniture order and GPU draw calls');
const fixture = addPerf3dFurniture(makeLargeHouseFixture({ floors: 2, roomsPerFloor: 12, devices: 120,
  openings: 60, partitions: 20, columns: 8, decor: 120, stairs: 2 }));
fixture.config.settings = { ...fixture.config.settings, volumetric_view: true };
const { page, browser } = await launchColdView({ width: 1280, height: 800 }, 1, [], { reducedMotion: 'reduce' });

try {
  await page.evaluate(fixture => {
    window.__card?.remove();
    localStorage.clear();
    localStorage.setItem('houseplan_card_view_v1', JSON.stringify(Object.fromEntries(fixture.config.spaces.map(space => [space.id, 'iso']))));
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', title: 'Furniture draw calls',
      default_floor: fixture.config.spaces[0].id, icon_size: 3.4 });
    document.getElementById('host').replaceChildren(card);
    window.__isoPaint = card;
    card.hass = {
      language: 'en', locale: { language: 'en' }, user: { id: 'performance', name: 'Perf', is_admin: true },
      devices: fixture.devices, entities: fixture.entities, areas: fixture.areas, states: fixture.states,
      config: { unit_system: { length: 'km' } }, connection: {
        subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {},
      }, localize: () => null, formatEntityState: state => state.state, callService: async () => {},
      callWS: async message => message.type === 'houseplan/config/get' ? { config: structuredClone(fixture.config), rev: 1, can_write: true }
        : message.type === 'houseplan/layout/get' ? { layout: structuredClone(fixture.layout), rev: 1 }
        : message.type === 'config/device_registry/list' ? Object.values(fixture.devices)
        : message.type === 'config/entity_registry/list' ? Object.values(fixture.entities)
        : message.type === 'config_entries/get' ? [{ entry_id: 'perf_entry', domain: 'houseplan_perf', title: 'Synthetic fixture' }]
        : message.type === 'manifest/list' ? [{ domain: 'houseplan_perf', name: 'Performance' }] : { ok: true },
    };
  }, fixture);
  const settle = () => page.waitForFunction(() => {
    const { world, viewport } = window.__isoPaint?._plan3dHost ?? {};
    const card = window.__isoPaint;
    return world?.furniture.children.length > 100 && !world.loading && !!viewport.painted?.complete
      && !card._floorSwitch && !card._cameraTransition?.state && viewport.painted === viewport.frame;
  }, null, { timeout: 45_000 });
  await settle();

  const compare = () => page.evaluate(renderPng => {
    const host = window.__isoPaint._plan3dHost, { world, viewport, canvas } = host;
    const source = world.furniture.children, batches = world.furnitureBatches;
    const context = canvas.getContext('2d');
    const ids = new Set(source.map(mesh => mesh.name.split(':')[1]));
    const original = batches.group.children.length;
    if (!original) throw Error('Expected the furniture batching path on ordinary 3D');
    const paint = () => viewport.present({ ...host.frame }, true);
    const image = () => context.getImageData(0, 0, canvas.width, canvas.height).data;
    const witness = () => {
      // These are actual WebGL calls, not just meshes or geometry groups.
      const gl = viewport.output.renderer.getContext();
      const owners = [...source, ...batches.group.children];
      const saved = owners.map(mesh => [mesh, mesh.onBeforeRender, mesh.onAfterRender]);
      const methods = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'];
      const draws = Object.fromEntries(methods.map(name => [name, gl[name]]));
      let active = false, calls = 0;
      try {
        for (const name of methods) gl[name] = function (...args) {
          if (active) calls++;
          return draws[name].apply(this, args);
        };
        for (const [mesh, before, after] of saved) {
          mesh.onBeforeRender = function (...args) { before.apply(this, args); active = true; };
          mesh.onAfterRender = function (...args) { active = false; after.apply(this, args); };
        }
        paint();
        return calls;
      } finally {
        for (const [mesh, before, after] of saved) {
          mesh.onBeforeRender = before; mesh.onAfterRender = after;
        }
        for (const name of methods) gl[name] = draws[name];
      }
    };
    const afterCalls = witness();
    const after = image(), afterPng = renderPng ? canvas.toDataURL() : undefined;
    batches.clear();
    try {
      const beforeCalls = witness();
      const before = image(), beforePng = renderPng ? canvas.toDataURL() : undefined;
      let pixels = 0, maxDelta = 0;
      for (let i = 0; i < before.length; i += 4) {
        const delta = Math.max(Math.abs(before[i] - after[i]), Math.abs(before[i + 1] - after[i + 1]),
          Math.abs(before[i + 2] - after[i + 2]), Math.abs(before[i + 3] - after[i + 3]));
        if (delta) pixels++;
        maxDelta = Math.max(maxDelta, delta);
      }
      return { result: { items: ids.size, beforeCalls, afterCalls, pixels, maxDelta },
        png: renderPng ? { before: beforePng, after: afterPng } : undefined };
    } finally {
      batches.setSources(source.filter(mesh => mesh.material.transparent));
      paint();
    }
  }, !!reviewDir);
  for (const pose of ['preset', 'next-preset', 'free']) {
    if (pose === 'next-preset') {
      await page.locator('houseplan-card [data-hp="rotate-right"]').click();
      await settle();
    }
    if (pose === 'free') {
      await page.evaluate(() => {
        const host = window.__isoPaint._plan3dHost;
        host.navigate('orbit', 106, -22);
        host.releaseOrbit(performance.now());
      });
      await settle();
    }
    const { result, png } = await compare();
    console.log(`3D furniture ${pose}:`, JSON.stringify(result));
    if (reviewDir) for (const [variant, data] of Object.entries(png))
      await writeFile(join(reviewDir, `${pose}-${variant}.png`), Buffer.from(data.split(',')[1], 'base64'));
    assert.equal(result.items, 52);
    assert.ok(result.beforeCalls > 2 * result.items, 'the old per-part submission must be exercised');
    assert.ok(result.afterCalls > 0 && result.afterCalls <= 2 * result.items, 'at most two GPU commands per fixture item');
    assert.equal(result.pixels, 0, 'same pixels with and without furniture batch submission');
  }
  assert.equal(await reportPageErrors(), false);
} finally {
  await browser.close();
}
