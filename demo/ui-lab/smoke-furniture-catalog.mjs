#!/usr/bin/env node
/**
 * #1826: the default two-floor plan draws stock furniture from the recommended
 * catalog package served by UI Lab itself, across floor changes and a reload.
 * #1919: the same unmodified default launch allows edits on both floors.
 * Prerequisites: npm run build, npm run ui-lab:prepare (HA runtime and catalog).
 */
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { chromium, expect } from 'playwright/test';
import { createLabServer } from './server.mjs';

const { values } = parseArgs({ options: { 'ha-cache': { type: 'string' }, 'furniture-cache': { type: 'string' } } });
const server = createLabServer({ port: 0, requireFurniture: true,
  ...(values['ha-cache'] ? { haCache: values['ha-cache'] } : {}),
  ...(values['furniture-cache'] ? { furnitureCache: values['furniture-cache'] } : {}) });
const { config } = JSON.parse(readFileSync(new URL('./default-plan/fixture.json', import.meta.url)));
let browser, failed = false;
try {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  const catalog = await (await fetch(`${origin}/api/houseplan/furniture/catalog?view=3d`)).json();
  const floors = config.spaces.map(space => ({ id: space.id, title: space.title,
    furniture: (space.decor || []).filter(shape => shape.kind === 'furniture' && !shape.model3d) }))
    .filter(floor => floor.furniture.length);
  assert.ok(floors.length >= 2, 'the default plan furnishes at least two floors');
  for (const floor of floors) for (const shape of floor.furniture) {
    assert.ok(catalog.manifest.items[shape.symbol] || catalog.manifest.aliases?.[shape.symbol], `${floor.title}: ${shape.symbol} is in catalog ${catalog.manifest.version}`);
  }
  browser = await chromium.launch({ args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const external = [], models = new Map(), errors = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin || ['data:', 'blob:'].includes(url.protocol)) return route.continue();
    external.push(url.origin);
    return route.abort('blockedbyclient');
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (/^\/api\/houseplan\/(?:furniture\/catalog|content\/furniture\/)/.test(path)) models.set(path, response.status());
  });
  const card = page.locator('houseplan-card');
  const selectFloor = async floor => {
    await card.locator(`[data-hp="space-tab"][data-space="${floor.id}"]`).first().click();
    await page.waitForFunction(id => {
      const selected = window.__lab?.card;
      return selected?._space === id && !selected._floorPreparation?.pending && !selected._booting;
    }, floor.id, { timeout: 60000 });
  };
  // Every placement is a loaded catalog model; none falls back to simplified geometry.
  const drawn = async (floor, label) => {
    await selectFloor(floor);
    await page.waitForFunction(count => {
      const host = window.__lab?.card?._plan3dHost;
      return host?.world && host.viewport.painted && host.world.labModels.group.children.length === count
        && host.world.furniture.children.length === 0;
    }, floor.furniture.length, { timeout: 120000 }).catch(async error => {
      const state = await page.evaluate(() => {
        const host = window.__lab?.card?._plan3dHost;
        return { models: host?.world?.labModels.group.children.length, fallback: host?.world?.furniture.children.length,
          catalog: window.__lab?.card?._furnitureCatalog?.revision, readFailed: window.__lab?.card?._furnitureCatalog?.readFailed };
      });
      throw new Error(`${label}: ${JSON.stringify(state)}`, { cause: error });
    });
    console.log(`PASS ${label}: ${floor.furniture.length} catalog models, no simplified furniture`);
  };
  const ready = () => page.waitForFunction(() => window.__lab?.card?._devices?.length > 0, null, { timeout: 120000 });
  await page.goto(origin);
  await ready();
  const [ground, upper] = floors;
  await drawn(ground, ground.title);
  await drawn(upper, upper.title);
  await drawn(ground, `${ground.title} again`);
  await page.reload();
  await ready();
  await drawn(ground, `${ground.title} after reload`);
  for (const floor of floors) {
    await selectFloor(floor);
    await expect(card.locator('[data-hp="coordinate-update-notice"]')).toHaveCount(0);
    for (const [mode, kind] of [['plan', 'plan'], ['devices', 'device'], ['decor', 'decor']]) {
      await card.locator(`[data-hp="mode-tab"][data-mode="${mode}"]`).click({ timeout: 10000 });
      await expect(card.locator(`[data-hp="toolbar"][data-kind="${kind}"]`)).toBeVisible();
      await card.locator('[data-hp="editor-close"]').first().click();
      await expect(card.locator('ha-card[data-hp-mode="view"]')).toBeVisible();
    }
    await card.locator(`[data-hp="space-settings"][data-id="${floor.id}"]`).first().click();
    const dialog = card.locator('hp-dialog[data-kind="space"][settings-layout]');
    await dialog.locator('#space-title').fill(`${floor.title} edited locally`);
    await dialog.locator('[data-hp="dialog-confirm"]').click();
    await expect(dialog).toHaveCount(0);
  }
  await page.reload();
  await ready();
  for (const floor of floors) {
    await selectFloor(floor);
    await expect(card.locator(`[data-hp="space-tab"][data-space="${floor.id}"]`).first())
      .toContainText(`${floor.title} edited locally`);
    console.log(`PASS ${floor.title}: all three editors are writable and the local edit survives reload`);
  }
  await selectFloor(ground);
  // The 2D plan shows catalog previews; recoloured finishes compose the base, mask and neutral images.
  await page.locator('houseplan-card [data-hp="view-3d"]').click();
  await page.waitForFunction(count => {
    const images = [...window.__lab.card.renderRoot.querySelectorAll('image[data-furniture-preview="catalog"]')];
    return images.length === count && images.every(image => image.getAttribute('href')?.startsWith('/api/houseplan/content/furniture/_/'));
  }, ground.furniture.length, { timeout: 60000 });
  const finished = ground.furniture.find(shape => catalog.manifest.items[shape.symbol]?.finishes?.length && catalog.manifest.items[shape.symbol].mask);
  assert.ok(finished, 'the default plan has an item with catalog finishes');
  const recoloured = { ...finished, material_colors: { [catalog.manifest.items[finished.symbol].finishes[0].key]: '#3366aa' } };
  await page.waitForFunction(shape => {
    const art = window.__lab.card._furnitureCatalog.preview(shape);
    return art && !art.startsWith('/api/');
  }, recoloured, { timeout: 60000 });
  for (const kind of ['webp', 'png']) assert.ok([...models.keys()].some(path => path.endsWith(`.${kind}`)), `${kind} catalog images were served`);
  console.log(`PASS ${ground.title} 2D: catalog previews and finish images`);
  const glb = [...models].filter(([path]) => path.endsWith('.glb'));
  assert.ok(glb.length > 0 && [...models.values()].every(status => status === 200), JSON.stringify([...models]));
  assert.ok(models.has('/api/houseplan/furniture/catalog'), 'the card read the catalog from the lab server');
  assert.deepEqual(external, [], 'no external requests');
  assert.deepEqual(errors, [], 'no uncaught browser errors');
  console.log(`PASS catalog ${catalog.manifest.version}: ${glb.length} GLB and ${models.size - glb.length - 1} image objects served locally`);
} catch (error) {
  failed = true;
  console.error(error.stack || error);
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  console.log(failed ? 'FAIL UI Lab furniture catalog smoke' : 'OK UI Lab furniture catalog smoke');
  process.exitCode = failed ? 1 : 0;
}
