// One administrator builds a small home from an empty space (houseplan-card#1921):
// rooms, resize, thickness, openings, stairs, furniture, a device, undo and redo,
// Optimize, reload. The short journeys check one action each; this one checks the
// seams between them, on a plan that already carries every earlier action.
//
// Each step names its whole result. The oracle is the document the integration
// stores, in centimetres: the changed value is exact and everything else on the
// plan, in the other spaces and in the layout is the same as after the previous step.
import { test, expect } from '@playwright/test';
import { requireHooks } from '../lib/contract.mjs';
import { card, evidence, expectPlanDrawn, stageOf } from '../lib/ha-page.mjs';
import { planConfig, planLayout, waitForConfig } from '../lib/ha-ws.mjs';
import { HP, hp } from '../lib/hooks.mjs';
import { centreOf, commitTyped, dragClient, enterEditor, field, hasThicknessTool, leaveEditor, selectSpace, settle, toFloor, typeThickness, useThicknessTool, useTool } from '../lib/plan.mjs';
import { clickCm, facts, identities, pixel, showArea, UNITS_PER_CM, wallKey } from '../lib/house-journey.mjs';
import { seedVariant } from '../lib/ha-ctl.mjs';

requireHooks(test, 'space-add', 'toast', 'stage@data-grid-step', 'mode-tab', 'tool', 'field', 'action', 'room-resize', 'opening', 'stair',
  'furniture-category', 'furniture-item', 'device-history', 'properties-panel', 'select-trigger', 'select-option', 'settings-section');
// Optimize looks at every floor: only here nothing but the journey's own plan can need it.
test.skip(() => seedVariant() !== 'empty', 'needs the empty seed variant');

const TITLE = 'E2E Journey';
const read = async () => ({ config: (await planConfig()).config, layout: (await planLayout()).layout });

test('a home is built from an empty space and survives undo, optimize and a reload', async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  page.setDefaultTimeout(12_000);
  await page.setViewportSize({ width: 1800, height: 1000 });
  let host = card(page);
  let spaceId;
  let known; // facts after the last finished step
  let number = 0;
  const saved = {}; // whole documents after named steps, for undo and redo

  /**
   * Do one thing and compare the stored plan with `expected`: the previous
   * facts with this step's change. A failure names the step and brings the
   * picture and the stored document.
   */
  async function step(name, act, change = {}, { removes = false } = {}) {
    const title = `${String(++number).padStart(2, '0')}-${name}`;
    await test.step(title, async () => {
      try {
        const before = known && !removes ? identities(await read(), spaceId) : [];
        await act();
        if (known) {
          const expected = { ...known, ...(typeof change === 'function' ? change(known) : change) };
          await expect.poll(async () => facts(await read(), spaceId), { message: 'the plan stored by the integration' }).toEqual(expected);
          const document = await read();
          expect(identities(document, spaceId), 'earlier objects keep their identity').toEqual(expect.arrayContaining(before));
          known = expected;
          saved[name] = document;
        }
        // a message about the step closes by its own timer: not a part of the picture
        await expect(host.locator(hp('toast'))).toHaveCount(0);
        await settle(host);
        await evidence(testInfo, page, title);
      } catch (error) {
        await testInfo.attach(`failed-${title}.png`, { body: await page.screenshot().catch(() => Buffer.alloc(0)), contentType: 'image/png' });
        await testInfo.attach(`failed-${title}.json`, { body: JSON.stringify(await read().catch((e) => String(e)), null, 2), contentType: 'application/json' });
        error.message = `step ${title}: ${error.message}`;
        throw error;
      }
    });
  }
  /** History steps put back a whole earlier document, not only its numbers. */
  const isSaved = async (name) => expect.poll(read, { message: `the stored plan is again the one after "${name}"` }).toEqual(saved[name]);

  const saveRoom = async (name) => {
    const dialog = host.locator(HP.dialog('room')).first();
    await field(dialog, 'room-name').fill(name);
    await dialog.locator(HP.dialogConfirm).filter({ hasText: /save room/i }).first().click();
    await expect(dialog).toBeHidden();
  };
  const drag = async (from, to) => dragClient(page, await pixel(host, from), await pixel(host, to));
  const placeOpening = async (kind, at, length) => {
    await useTool(host, 'opening');
    await useTool(host, kind);
    await clickCm(page, host, at);
    const dialog = host.locator(HP.dialog('opening')).first();
    await field(dialog, 'opening-length').fill(String(length));
    await dialog.locator(HP.dialogConfirm).first().click();
    await expect(dialog).toBeHidden();
  };
  /** Type a number for the selected object in the Properties panel; every value is its own save. */
  const property = async (name, value) => {
    const { rev } = await planConfig();
    const input = field(host.locator(hp('properties-panel')).first(), `properties-${name}`);
    const same = Number(await input.inputValue()) === value;
    await input.fill(String(value));
    if (same) return;
    await commitTyped(host, input);
    await expect.poll(async () => (await planConfig()).rev, { message: `Properties: ${name} is saved` }).toBeGreaterThan(rev);
  };
  const outlineOf = (...corners) => corners.map((c) => c.join(',')).sort();
  const without = (object, ...keys) => Object.fromEntries(Object.entries(object).filter(([key]) => !keys.includes(key)));

  const optimizeDialog = async () => {
    await host.locator(HP.settings).first().click();
    const settings = host.locator(HP.dialog('settings')).first();
    await settings.locator(hp('settings-section', { kind: 'general', section: 'data' })).first().click();
    await settings.locator(HP.action('plan-optimize')).click();
    await expect(host.locator(HP.dialog('settings'))).toHaveCount(2);
    return host.locator(HP.dialog('settings')).last();
  };
  const closeSettings = async () => {
    await expect(host.locator(HP.dialog('settings'))).toHaveCount(1);
    await host.locator(HP.dialog('settings')).first().locator(HP.dialogCancel).last().click();
    await expect(host.locator(HP.dialog('settings'))).toHaveCount(0);
  };

  await step('space', async () => {
    const earlier = new Set((await planConfig()).config.spaces.map((s) => s.id));
    await page.goto('/houseplan');
    host = card(page);
    // the first space of an installation has a dialog of its own, opened for the administrator
    const dialog = host.locator(HP.dialog(earlier.size ? 'space' : 'onboarding')).first();
    if (earlier.size) {
      await expect(stageOf(host)).toBeVisible({ timeout: 60_000 });
      await host.locator(HP.spaceAdd).first().click();
      await field(dialog, 'space-title').fill(TITLE);
      await field(dialog, 'space-plan-source').selectOption({ label: 'Draw it myself' });
    } else {
      await expect(dialog).toBeVisible({ timeout: 60_000 });
      await dialog.locator('input[type="text"]').first().fill(TITLE);
      await dialog.getByRole('radio', { name: /draw it myself/i }).check();
    }
    await dialog.locator(HP.dialogConfirm).first().click();
    await expect(dialog).toBeHidden({ timeout: 30_000 });
    const config = await waitForConfig((c) => c.spaces.length === earlier.size + 1, { message: 'the new space is stored' });
    const space = config.spaces.find((s) => !earlier.has(s.id));
    expect(space.title).toBe(TITLE);
    spaceId = space.id;
    if (!await host.locator(HP.mode('plan')).isVisible()) await enterEditor(host, 'plan');
    if (await host.locator(HP.tool('draw')).getAttribute('aria-pressed') !== 'true') await useTool(host, 'draw');
    await settle(host);
    await showArea(page, host, [-230, -40, 490, 340]);
    known = facts(await read(), spaceId);
    expect(without(known, 'other')).toEqual({ rooms: {}, walls: {}, partitions: {}, openings: {}, stairs: [], furniture: [], devices: [] });
  });

  await step('first-room', async () => {
    for (const corner of [[-200, 0], [150, 0], [150, 300], [-200, 300], [-200, 0]]) await clickCm(page, host, corner);
    await saveRoom('Living');
  }, {
    rooms: { Living: outlineOf([-200, 0], [150, 0], [150, 300], [-200, 300]) },
    walls: {
      [wallKey([-200, 0], [150, 0])]: 15, [wallKey([150, 0], [150, 300])]: 15,
      [wallKey([150, 300], [-200, 300])]: 15, [wallKey([-200, 300], [-200, 0])]: 15,
    },
  });

  await step('second-room', async () => {
    // three sides only: the fourth is the wall the rooms share
    for (const corner of [[150, 0], [420, 0], [420, 300], [150, 300]]) await clickCm(page, host, corner);
    await saveRoom('Bedroom');
  }, (was) => ({
    rooms: { ...was.rooms, Bedroom: outlineOf([150, 0], [420, 0], [420, 300], [150, 300]) },
    walls: { ...was.walls, [wallKey([150, 0], [420, 0])]: 15, [wallKey([420, 0], [420, 300])]: 15, [wallKey([420, 300], [150, 300])]: 15 },
  }));

  await step('resize', async () => {
    await useTool(host, 'rooms');
    await useTool(host, 'resize');
    await settle(host);
    const room = saved['second-room'].config.spaces.find((s) => s.id === spaceId).rooms.find((r) => r.name === 'Bedroom');
    const right = Math.max(...room.poly.map(([x]) => x));
    const edge = room.poly.findIndex(([x], i) => x === right && room.poly[(i + 1) % room.poly.length][0] === right);
    const from = await centreOf(host.locator(hp('room-resize', { room: room.id, edge: String(edge) })).first());
    await dragClient(page, from, { x: (await pixel(host, [450, 0])).x, y: from.y });
  }, (was) => ({
    rooms: { ...was.rooms, Bedroom: outlineOf([150, 0], [450, 0], [450, 300], [150, 300]) },
    walls: {
      ...without(was.walls, wallKey([150, 0], [420, 0]), wallKey([420, 0], [420, 300]), wallKey([420, 300], [150, 300])),
      [wallKey([150, 0], [450, 0])]: 15, [wallKey([450, 0], [450, 300])]: 15, [wallKey([450, 300], [150, 300])]: 15,
    },
  }));

  // the wall that has just been moved becomes thicker, then takes the window
  await step('thickness', async () => {
    if (hasThicknessTool()) {
      await useThicknessTool(host);
      await clickCm(page, host, [450, 150]);
      await field(host, 'wall-thickness').fill('40');
      await host.locator(HP.action('wall-thickness-apply')).first().click();
    } else {
      await useTool(host, 'select');
      await clickCm(page, host, [450, 150]);
      await typeThickness(host, 40);
    }
  }, (was) => ({ walls: { ...was.walls, [wallKey([450, 0], [450, 300])]: 40 } }));

  await step('door', () => placeOpening('door', [150, 150], 90),
    { openings: { door: { x: 150, y: 150, length: 90, angle: 90 } } });

  await step('window', () => placeOpening('window', [450, 150], 120),
    (was) => ({ openings: { ...was.openings, window: { x: 450, y: 150, length: 120, angle: 90 } } }));

  await step('door-moved', async () => {
    await useTool(host, 'select');
    await drag([150, 150], [150, 210]);
  }, (was) => ({ openings: { ...was.openings, door: { ...was.openings.door, y: 210 } } }));

  await step('stairs', async () => {
    await useTool(host, 'stairs');
    await useTool(host, 'straight');
    await drag([210, 60], [390, 60]);
    // stairs are drawn freely, to a pixel; the panel gives them exact numbers
    for (const [name, value] of [['length', 200], ['w', 80], ['x', 300], ['y', 60]]) await property(name, value);
  }, { stairs: [{ kind: 'straight', x: 300, y: 60, length: 200, width: 80, angle: 0, direction: 'forward' }] });

  await step('furniture', async () => {
    await enterEditor(host, 'decor');
    await useTool(host, 'furniture');
    await host.locator(hp('furniture-category', { id: 'sofa' })).first().click();
    await host.locator(hp('furniture-item', { id: 'sofa' })).first().click();
    await clickCm(page, host, [-60, 150]);
  }, { furniture: [{ symbol: 'sofa', x: -60, y: 150, w: 180, h: 90, angle: 0 }] });

  await step('furniture-moved', async () => {
    await page.keyboard.press('Escape');
    await drag([-60, 150], [-90, 180]);
  }, (was) => ({ furniture: [{ ...was.furniture[0], x: -90, y: 180 }] }));

  await step('furniture-rotated', async () => {
    await property('angle', 90);
  }, (was) => ({ furniture: [{ ...was.furniture[0], angle: 90 }] }));

  await step('device', async () => {
    await enterEditor(host, 'devices');
    await useTool(host, 'add-device');
    const dialog = host.locator(HP.dialog('marker')).first();
    await field(dialog, 'marker-name').fill('E2E Lamp');
    const living = saved['first-room'].config.spaces.find((s) => s.id === spaceId).rooms[0].id;
    const room = dialog.locator('hp-settings-select').filter({ has: page.locator(HP.field('marker-room')) });
    await room.locator(hp('select-trigger')).click();
    await page.locator(hp('select-option', { id: `${spaceId}#@${living}` })).filter({ visible: true }).click();
    await dialog.locator(HP.dialogConfirm).first().click();
    await expect(dialog).toBeHidden();
  }, { devices: [{ name: 'E2E Lamp', binding: 'virtual', room: 'Living', x: -25, y: 150 }] }); // the middle of the chosen room

  const marker = () => {
    const { id } = saved.device.config.markers.find((m) => m.space === spaceId);
    return host.locator(hp('device', { id })).first();
  };
  await step('device-moved', async () => {
    await dragClient(page, await centreOf(marker()), await pixel(host, [70, 60]));
  }, (was) => ({ devices: [{ ...was.devices[0], x: 70, y: 60 }] }));

  await step('device-undo-redo', async () => {
    await host.locator(hp('device-history', { action: 'undo' })).first().click();
    await isSaved('device');
    await host.locator(hp('device-history', { action: 'redo' })).first().click();
    await isSaved('device-moved');
  });

  // The plan history crosses the editors: the furniture edits are undone from
  // the Plan editor one by one, and the device added after them stays.
  const planIs = async (name) => {
    const { devices } = known;
    await expect.poll(async () => facts(await read(), spaceId), { message: `the plan is again the one after "${name}", with the device` })
      .toEqual({ ...facts(saved[name], spaceId), devices });
  };
  await step('plan-undo', async () => {
    await enterEditor(host, 'plan');
    await page.keyboard.press('Control+z');
    await planIs('furniture-moved');
    for (const name of ['furniture', 'stairs']) {
      await host.locator(HP.action('geometry-undo')).first().click();
      await planIs(name);
    }
  }, { furniture: [] }, { removes: true });

  await step('plan-redo', async () => {
    for (const name of ['furniture', 'furniture-moved', 'furniture-rotated']) {
      await host.locator(HP.action('geometry-redo')).first().click();
      await planIs(name);
    }
    await isSaved('device-moved');
  }, () => ({ furniture: facts(saved['device-moved'], spaceId).furniture }));

  await step('optimize', async () => {
    await leaveEditor(host);
    const dialog = await optimizeDialog();
    await expect(dialog).toContainText('All plans already use the current optimized data model.');
    await expect(dialog.locator(HP.dialogConfirm)).toHaveCount(0);
    await dialog.locator(HP.dialogCancel).last().click();
    await closeSettings();
    await isSaved('device-moved');
  });

  await step('reload', async () => {
    await page.reload();
    host = card(page);
    await expectPlanDrawn(page, host);
    await selectSpace(host, spaceId);
    await expect(host.locator(HP.mode('view'))).toBeVisible();
    await isSaved('device-moved');
    const space = saved['device-moved'].config.spaces.find((s) => s.id === spaceId);
    for (const room of space.rooms) await expect(host.locator(hp('room-label', { id: room.id })).first()).toContainText(room.name);
    for (const opening of space.openings) await expect(host.locator(hp('opening', { id: opening.id })).filter({ visible: true }).first()).toBeVisible();
    await expect(host.locator(hp('stair', { id: space.stairs[0].id })).filter({ visible: true }).first()).toBeVisible();
    await expect(host.locator(hp('decor', { kind: 'furniture', id: space.decor[0].id })).filter({ visible: true }).first()).toBeVisible();
    // View draws the device where the editor put it
    const at = await centreOf(marker());
    const floor = await toFloor(host, at.x, at.y);
    expect(Math.hypot(floor.x / UNITS_PER_CM - 70, floor.y / UNITS_PER_CM - 60), 'the device is drawn at its stored point, cm').toBeLessThan(2);
  });
});
