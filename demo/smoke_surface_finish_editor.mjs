import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const capture = async (page, name) => {
  const directory = process.env.HOUSEPLAN_PAINT_FRAMES;
  if (!directory) return;
  await mkdir(directory, { recursive: true });
  await page.screenshot({ path: join(directory, name + '.png') });
};
const visibleFloor = page => page.evaluate(() => {
    const card = window.__isoPaint;
    const host = card._plan3dHost;
    const bounds = host.canvas.getBoundingClientRect();
    for (let y = bounds.y + 35; y < bounds.bottom - 35; y += 14) {
      for (let x = bounds.x + 35; x < bounds.right - 35; x += 14) {
        const hit = host.paintPick(x, y);
        const selection = hit && card._paintHit(hit, card._spaceModel(), card._paintRooms,
          1000 / 240, card._openingsR);
        if (selection?.kind === 'floor') return { x, y, id: selection.id };
      }
    }
    throw new Error('No visible floor is eligible for painting');
  });
const { page, browser } = await startIsoPaintScene({ editableFinishes: true });
try {
  const panel = page.locator('houseplan-card [data-hp="paint-panel"]');
  const paint = page.locator('houseplan-card [data-mode="paint"]');
  await paint.click();
  await panel.waitFor();
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.world.paintPick);
  await settleIsoPaint(page);
  assert.equal(await page.locator('houseplan-card .dev[data-hp-3d-native]').count(), 0);
  assert.equal(await panel.locator('[data-empty]').count(), 1);
  await capture(page, 'desktop-idle');
  const position = await visibleFloor(page);
  const canvas = page.locator('houseplan-card canvas[data-hp-plan-3d-ready]');
  const before = await canvas.boundingBox();
  await page.mouse.click(position.x, position.y);
  await panel.locator('[data-hp-material="tile"]').waitFor();
  assert.ok(await panel.locator('[data-hp-material="tile"] canvas').evaluate(canvas =>
    canvas.getContext('2d').getImageData(1, 1, 1, 1).data[3] === 255), 'the catalog renders the actual material preview');
  assert.deepEqual(await canvas.boundingBox(), before, 'selecting a room must not resize the canvas');
  await panel.locator('[data-hp-material="tile"]').click();
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.length), 0);
  await page.waitForFunction(id => window.__isoPaint._plan3dHost.world.floorFinishes?.covered.has(id), position.id);
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.waitForFunction(id => !window.__isoPaint._plan3dHost.world.floorFinishes?.covered.has(id), position.id);
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.length), 0);
  await panel.locator('[data-hp-material="wood"]').click();
  await settleIsoPaint(page);
  await capture(page, 'desktop-floor');
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = await page.waitForFunction(id => window.__isoPaint._serverCfg.spaces.some(
    space => space.rooms.some(room => room.id === id && room.finish?.floor?.material === 'wood')), position.id);
  assert.equal(await saved.jsonValue(), true);
  const written = await page.evaluate(() => window.__paintConfigWrites);
  assert.equal(written.length, 1);
  assert.equal(written[0].surface_finish_api, 1);
  assert.equal(written[0].expected_rev, 1);
  await panel.locator('[data-hp-material="stone"]').click();
  await page.evaluate(() => { window.__paintConfigConflict = true; });
  await panel.getByRole('button', { name: 'Save', exact: true }).click();
  await panel.getByRole('alert').getByText('The plan changed in another session.').waitFor();
  assert.equal(await panel.getByRole('button', { name: 'Save', exact: true }).isDisabled(), true);
  await panel.getByRole('button', { name: 'Discard draft and reload plan', exact: true }).click();
  await panel.locator('[data-empty]').waitFor();
  await panel.getByRole('button', { name: 'Close editor' }).click();
  await panel.waitFor({ state: 'detached' });
  await page.waitForFunction(id => {
    const card = window.__isoPaint;
    return !card._paint && card._plan3dHost?.world.floorFinishes?.covered.has(id)
      && card._spaceModel().rooms.find(room => room.id === id)?.finish?.floor?.material === 'wood';
  }, position.id);
  assert.deepEqual(await page.evaluate(() => window.__isoPaintWrites), []);
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during paint editor scenario');
  console.log('OK: 3D paint selection, unchanged canvas, preview/cancel, one saved revision, and rejected stale revision');
} finally { await browser.close(); }

const mobile = await startIsoPaintScene({ width: 420, height: 900, editableFinishes: true, isMobile: true, hasTouch: true, startFlat: true });
try {
  const header = mobile.page.locator('houseplan-card .head');
  const paint = header.locator('[data-mode="paint"]');
  if (await paint.isVisible()) await paint.tap();
  else {
    await header.locator('[data-hp="header-actions-trigger"]').tap();
    await mobile.page.getByRole('menuitem', { name: 'Paint', exact: true }).tap();
  }
  const panel = mobile.page.locator('houseplan-card [data-hp="paint-panel"][data-compact]');
  await panel.waitFor();
  const canvas = mobile.page.locator('houseplan-card canvas[data-hp-plan-3d-ready]');
  await canvas.waitFor();
  const planBox = await canvas.boundingBox(), panelBox = await panel.boundingBox();
  assert.ok(planBox.y + planBox.height <= panelBox.y + 2, 'compact inspector uses a separate area below the plan');
  await capture(mobile.page, 'mobile-idle');
  const position = await visibleFloor(mobile.page);
  await mobile.page.touchscreen.tap(position.x, position.y);
  await panel.locator('[data-hp-material="tile"]').tap();
  await panel.getByRole('button', { name: 'Save', exact: true }).tap();
  await mobile.page.waitForFunction(id => window.__isoPaint._serverCfg.spaces.some(
    space => space.rooms.some(room => room.id === id && room.finish?.floor?.material === 'tile')), position.id);
  await panel.getByRole('button', { name: 'Close editor' }).tap();
  await mobile.page.waitForFunction(() => window.__isoPaint._renderProjection === 'flat' && !window.__isoPaint._paint);
  assert.equal(await mobile.page.evaluate(() => window.__paintConfigWrites.length), 1);
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during mobile paint editor scenario');
  console.log('OK: mobile Paint entered from flat View, painted a floor by touch and returned to flat with no extra writes');
} finally { await mobile.browser.close(); }
