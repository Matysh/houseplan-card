// Looking at the plan in View: closer, aside, turned, back to the whole plan;
// and the whole plan is what a person sees first (houseplan-card#1953).
import { FLAT, BACKDROP } from '../lib/actions-flat.mjs';
import { expect, test } from '../lib/actions.mjs';
import { Camera, known } from '../lib/camera.mjs';
import { card, expectPlanDrawn } from '../lib/ha-page.mjs';
import { planConfig, coordinateWriteFields, wsCall } from '../lib/ha-ws.mjs';
import { HP, hp } from '../lib/hooks.mjs';
import { enterEditor, leaveEditor, selectSpace, settle } from '../lib/plan.mjs';

/** The first camera of a kiosk is taken before the content of the floor is known. */
const NOT_FITTED = { issue: 'houseplan-card#1949', until: 'v2.2.0-beta.6' };
const open = async (plan) => { await plan.open(null, { area: null }); return new Camera(plan); };
/** The page is loaded again, or another address is opened. */
async function load(plan, path) {
  await (path ? plan.page.goto(path) : plan.page.reload());
  plan.host = card(plan.page);
  await expectPlanDrawn(plan.page, plan.host);
}

for (const quarters of [0, 1, 2, 3]) {
  test(`camera view · wheel and pan at ${quarters * 90}`, async ({ plan }) => {
    const camera = await open(plan);
    const stored = await plan.read();
    await camera.turn(quarters);
    await camera.fitted();
    await camera.wheel(3);
    await camera.pan({ dx: -160, dy: 90 });
    await camera.pan({ dx: 60, dy: 120 });
    await camera.wheel(-5, await camera.spot([0.7, 0.3]));
    await camera.pan({ dx: 140, dy: -50 });
    await camera.press('zoom-fit');
    await camera.fitted();
    expect(await plan.read(), 'looking stores nothing').toEqual(stored);
  });
}

test('camera view · buttons', async ({ plan }) => {
  const camera = await open(plan);
  const whole = await camera.fitted();
  const closer = await camera.press('zoom-in');
  expect(closer.scale).toBeGreaterThan(whole.scale * 1.2);
  await camera.press('zoom-in');
  await camera.press('zoom-out');
  await camera.same(closer, 'a step back is the step forward undone');
  await camera.press('zoom-fit');
  await camera.same(whole, 'the whole plan again');
});
test('camera view · turn and back', async ({ plan }) => {
  const camera = await open(plan);
  const whole = await camera.still();
  for (let i = 0; i < 4; i++) { await camera.turn(1); await camera.fitted(); }
  await camera.same(whole, 'four quarters are a whole turn');
  await camera.turn(1);
  await camera.turn(-1);
  await camera.same(whole, 'there and back');
  // a turn of a plan that was moved and enlarged keeps the turn after a reload
  await camera.turn(-1);
  await load(plan);
  expect((await camera.fitted()).turn).toBe(270);
});
test('camera view · double click', async ({ plan }) => {
  const camera = await open(plan);
  const whole = await camera.fitted();
  await camera.wheel(4);
  const near = await camera.pan({ dx: 60, dy: 40 });
  await camera.doubleClick(await camera.pixel([450, 330])); // the garden, below the rooms
  await camera.same(whole, 'the whole plan');
  await camera.doubleClick(await camera.pixel([450, 330]));
  await camera.same(near, 'the second double click returns to where one was');
});
test('camera view · limits', async ({ plan }) => {
  const camera = await open(plan);
  const whole = await camera.still();
  const at = await camera.spot();
  const roll = async (delta) => { await plan.page.mouse.move(at.x, at.y); for (let i = 0; i < 30; i++) await plan.page.mouse.wheel(0, delta); return camera.still(); };
  expect((await roll(-100)).scale / whole.scale, 'eight times closer and no more').toBeCloseTo(8, 1);
  expect((await roll(100)).scale / whole.scale, 'three times further and no more').toBeCloseTo(1 / 3, 2);
  // however long somebody pulls, the plan can be brought back
  const box = await plan.host.locator('.stage').first().boundingBox();
  for (let i = 0; i < 6; i++) await plan.dragPixels({ x: box.x + 60, y: box.y + 700 }, { x: box.x + box.width - 60, y: box.y + 700 });
  await camera.press('zoom-fit');
  await camera.same(whole, 'the whole plan again');
});
test('camera view · pinch', async ({ plan }) => {
  const camera = await open(plan);
  await camera.turn(1);
  await camera.pinch(120, 240);
  await camera.pinch(300, 150);
});
test('camera view · a click after moving', async ({ plan }) => {
  const camera = await open(plan);
  await camera.turn(1);
  await camera.wheel(3);
  await camera.pan({ dx: -120, dy: 80 });
  await camera.click([280, 120]);
  await expect(plan.host.locator(HP.dialog()).or(plan.page.locator('ha-more-info-dialog')).first(), 'the lamp under the pointer answers').toBeVisible();
});

// --- the whole plan is on the screen until somebody changes the scale ---

test('camera fitted · open and reload', async ({ plan }) => {
  const camera = await open(plan);
  await camera.fitted();
  await load(plan);
  await camera.fitted();
});
test('camera fitted · the scale of a floor is remembered', async ({ plan }) => {
  const camera = await open(plan);
  const closer = await camera.wheel(3, await camera.spot());
  await load(plan);
  expect((await camera.still()).scale, 'the same scale after a reload').toBeCloseTo(closer.scale, 2);
  await selectSpace(plan.host, BACKDROP);
  await selectSpace(plan.host, FLAT);
  expect((await camera.still()).scale, 'the same scale after another floor').toBeCloseTo(closer.scale, 2);
});
test('camera fitted · another floor and back', async ({ plan }) => {
  const camera = await open(plan);
  await selectSpace(plan.host, BACKDROP);
  const [picture, stage] = [await plan.host.locator(hp('backdrop')).first().boundingBox(), await plan.host.locator('.stage').first().boundingBox()];
  expect(picture.x >= stage.x - 1 && picture.y >= stage.y - 1 && picture.x + picture.width <= stage.x + stage.width + 1 && picture.y + picture.height <= stage.y + stage.height + 1, 'the picture is on the screen as a whole').toBe(true);
  await selectSpace(plan.host, FLAT);
  await camera.fitted();
});
test('camera fitted · a deleted floor', async ({ plan }) => {
  const camera = await open(plan);
  await selectSpace(plan.host, BACKDROP);
  await plan.host.locator(hp('space-settings', { id: BACKDROP })).first().click();
  await plan.dialog('space').locator(hp('space-delete')).first().click();
  await plan.dialog('confirm').locator(HP.dialogConfirm).first().click();
  await expectPlanDrawn(plan.page, plan.host);
  await known(NOT_FITTED, () => camera.fitted());
});
test('camera fitted · editors', async ({ plan }) => {
  const camera = await open(plan);
  const whole = await camera.fitted();
  for (const editor of ['plan', 'decor', 'devices']) {
    await enterEditor(plan.host, editor);
    await camera.still();
    await camera.showAll();
    await leaveEditor(plan.host);
    await camera.still();
    await camera.press('zoom-fit'); // the working camera of an editor becomes the one of View
    await camera.same(whole, `the whole plan after the ${editor} editor`);
  }
});
for (const [name, small] of Object.entries({ 'a narrow window': { width: 700, height: 900 }, 'a low window': { width: 1300, height: 560 } })) {
  test(`camera fitted · ${name}`, async ({ plan }) => {
    const camera = await open(plan);
    const whole = await camera.fitted();
    await plan.page.setViewportSize(small);
    await settle(plan.host);
    await camera.fitted();
    await plan.page.setViewportSize({ width: 1800, height: 1000 });
    await settle(plan.host);
    await camera.same(whole, 'the window is as before');
  });
}
test('camera fitted · dashboards', async ({ plan }) => {
  plan.host = card(plan.page);
  const camera = new Camera(plan);
  for (const path of ['/house-plan/plan', '/e2e-sections/plan', '/e2e-sections/masonry']) {
    await load(plan, path);
    await camera.fitted();
  }
  await camera.wheel(2);
  await camera.pan({ dx: 40, dy: 30 });
});

// --- kiosk: the plan on the wall has no buttons to bring it back ---

test('camera kiosk · open', async ({ plan }) => {
  plan.host = card(plan.page);
  const camera = new Camera(plan);
  await known(NOT_FITTED, async () => {
    for (const path of ['/houseplan?hpkiosk=1&hpspace=1', '/houseplan/kiosk/1', '/house-plan/kiosk']) {
      await load(plan, path);
      await camera.fitted();
    }
  });
});
test('camera kiosk · by hand and back', async ({ plan }) => {
  plan.host = card(plan.page);
  const camera = new Camera(plan);
  await load(plan, '/houseplan/kiosk/1');
  const empty = async () => { const box = await camera.spot([0, 0]); return { x: box.x + 30, y: box.y + 30 }; };
  await camera.doubleClick(await empty());
  const whole = await camera.fitted();
  await camera.wheel(3);
  await camera.pan({ dx: 90, dy: 60 });
  await camera.doubleClick(await empty());
  await camera.same(whole, 'a double click brings the whole plan back');
});
test('camera kiosk · second floor', async ({ plan }) => {
  // the flat is the second floor here: it is opened after another one
  const before = await planConfig();
  const config = structuredClone(before.config);
  config.spaces.reverse();
  await wsCall({ type: 'houseplan/config/set', config, expected_rev: before.rev, ...coordinateWriteFields(before) });
  plan.host = card(plan.page);
  const camera = new Camera(plan);
  await known(NOT_FITTED, async () => {
    for (const path of ['/houseplan?hpkiosk=1&hpspace=2', '/houseplan/kiosk/2']) {
      await load(plan, path);
      await camera.fitted();
      await load(plan);
      await camera.fitted();
    }
  });
});
test('camera kiosk · a turned screen', async ({ plan }) => {
  await plan.page.setViewportSize({ width: 412, height: 840 });
  plan.host = card(plan.page);
  const camera = new Camera(plan);
  await load(plan, '/houseplan/kiosk/1');
  await known(NOT_FITTED, async () => {
    const upright = await camera.fitted();
    await plan.page.setViewportSize({ width: 840, height: 412 });
    await camera.fitted();
    await plan.page.setViewportSize({ width: 412, height: 840 });
    await camera.same(upright, 'the screen is as before');
  });
});
