import assert from 'node:assert/strict';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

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
  const position = await page.evaluate(() => {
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
  const canvas = page.locator('houseplan-card canvas[data-hp-plan-3d-ready]');
  const before = await canvas.boundingBox();
  await page.mouse.click(position.x, position.y);
  await panel.locator('[data-hp-material="tile"]').waitFor();
  assert.deepEqual(await canvas.boundingBox(), before, 'selecting a room must not resize the canvas');
  await panel.locator('[data-hp-material="tile"]').click();
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.length), 0);
  await page.waitForFunction(id => window.__isoPaint._plan3dHost.world.floorFinishes?.covered.has(id), position.id);
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.waitForFunction(id => !window.__isoPaint._plan3dHost.world.floorFinishes?.covered.has(id), position.id);
  assert.equal(await page.evaluate(() => window.__paintConfigWrites.length), 0);
  await panel.locator('[data-hp-material="wood"]').click();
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
  assert.deepEqual(await page.evaluate(() => window.__isoPaintWrites), []);
  if (await reportPageErrors()) throw new Error('Uncaught browser exception during paint editor scenario');
  console.log('OK: 3D paint selection, unchanged canvas, preview/cancel, one saved revision, and rejected stale revision');
} finally { await browser.close(); }
