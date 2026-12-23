// House Plan on a phone, by fingers alone (houseplan-card#1954): everyday
// viewing, the 3D view, the header and the dialogs. View is promised to work by
// touch in full (docs/TOUCH-SUPPORT.md of the product), so a failure here is a defect.
import { BACKDROP, FLAT } from '../lib/actions-flat.mjs';
import { known, stageBox } from '../lib/camera.mjs';
import { card, expectPlanDrawn } from '../lib/ha-page.mjs';
import { callService, waitForState } from '../lib/ha-api.mjs';
import { headerActionTarget } from '../lib/header-actions.mjs';
import { HP, hp } from '../lib/hooks.mjs';
import { currentSpace } from '../lib/plan.mjs';
import { dialogs, expect, fits, PHONE, SIZES, test } from '../lib/phone.mjs';
import { onScreen, painted } from '../lib/scene-3d.mjs';

const LIGHT = 'light.bed_light';
const AT = { light: [640, 220], lamp: [280, 120], garden: [450, 500] };
const MARKS = [[0, 0], [700, 0], [700, 300], [0, 300], [350, 560]];

test.use(PHONE);
test.describe.configure({ timeout: 150_000 }); // a test machine is slower than a phone
for (const size of Object.keys(SIZES)) test.describe(() => {
  test.use({ size });

  test(`phone · a light · ${size}`, async ({ plan }) => {
    await callService('light', 'turn_off', { entity_id: LIGHT });
    await waitForState(LIGHT, 'off');
    await plan.prepare({ light: LIGHT });
    await plan.open();
    const stored = await plan.read();
    const light = plan.host.locator(hp('device', { id: 'light' })).first();
    await plan.click(AT.light);
    await waitForState(LIGHT, 'on');
    await expect(light).toHaveAttribute('data-state', 'working');
    // a long press says what it is and switches nothing
    await plan.holdAt(await plan.camera.pixel(AT.light));
    const info = plan.dialog('info');
    await expect(info).toContainText('Light');
    await waitForState(LIGHT, 'on');
    await fits(info);
    await info.getByRole('button', { name: 'On', exact: true }).tap();
    await waitForState(LIGHT, 'off');
    await info.locator(HP.dialogCancel).first().tap();
    await expect(info).toBeHidden();
    expect(await plan.read(), 'nothing of the plan changed').toEqual(stored);
  });

  test(`phone · the card of a device · ${size}`, async ({ plan }) => {
    await plan.open();
    await plan.click(AT.lamp);
    const info = plan.dialog('info');
    await expect(info).toContainText('Lamp');
    await fits(info);
    await info.locator(HP.dialogCancel).first().tap();
    await expect(info).toBeHidden();
    await plan.click(AT.lamp);
    await expect(info, 'the next tap works at once').toBeVisible();
  });

  test(`phone · another floor · ${size}`, async ({ plan }) => {
    await plan.open();
    const whole = await plan.camera.fitted();
    await plan.floor(BACKDROP);
    await expect(plan.host.locator(hp('backdrop')).first()).toBeVisible();
    await plan.floor(FLAT);
    await plan.camera.same(whole, 'the whole plan again');
  });

  test(`phone · pinch, pan and double tap · ${size}`, async ({ plan }) => {
    await plan.prepare({ light: LIGHT });
    await callService('light', 'turn_off', { entity_id: LIGHT });
    await plan.open();
    const camera = plan.camera, stored = await plan.read();
    const whole = await camera.fitted();
    // the fingers land on two devices: that is still a pinch
    const [a, b] = [await camera.pixel(AT.lamp), await camera.pixel(AT.light)];
    await plan.fingers.down(a, b);
    await plan.fingers.move([a, b], [{ x: a.x - 20, y: a.y }, { x: b.x + 20, y: b.y }]);
    await plan.fingers.up();
    expect((await camera.still()).scale, 'closer').toBeGreaterThan(whole.scale * 1.1);
    await expect(plan.host.locator(HP.dialog())).toHaveCount(0);
    await waitForState(LIGHT, 'off');
    await camera.pinch(90, 170, await camera.spot([0.5, 0.45]));
    await camera.pan({ dx: -70, dy: 45 }, { at: await camera.spot([0.6, 0.4]) });
    await camera.pinch(170, 130, await camera.spot([0.5, 0.55]));
    const near = await camera.pan({ dx: 30, dy: -20 }, { at: await camera.spot([0.4, 0.6]) });
    const corner = async () => { const box = await stageBox(plan.host); return { x: box.x + 24, y: box.y + 24 }; };
    await camera.doubleTap(await corner());
    await camera.same(whole, 'a double tap brings the whole plan back');
    await camera.doubleTap(await corner());
    await camera.same(near, 'and the next one returns to where one was');
    expect(await plan.read(), 'looking stores nothing').toEqual(stored);
  });

  test(`phone · 3d · ${size}`, async ({ plan }) => {
    // a phone on its side has a header of two rows, which leaves the 3D button out (houseplan-card#1649)
    const button = size === 'upright';
    if (!button) await plan.prepare({ volume: true });
    await plan.open();
    if (button) await plan.header(hp('view-3d'));
    await painted(plan.host);
    const look = async () => { await painted(plan.host); return Promise.all(MARKS.map((at) => onScreen(plan.host, at))); };
    const apart = (one, two) => Math.max(...one.map((p, i) => Math.hypot(p.x - two[i].x, p.y - two[i].y)));
    const width = (marks) => Math.hypot(marks[0].x - marks[1].x, marks[0].y - marks[1].y) + Math.hypot(marks[1].x - marks[2].x, marks[1].y - marks[2].y);
    const tapLamp = async () => {
      const box = await plan.host.locator(hp('device', { id: 'lamp' })).first().boundingBox();
      await plan.tapAt({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      await expect(plan.dialog('info')).toContainText('Lamp');
      await plan.dialog('info').locator(HP.dialogCancel).first().tap();
      await expect(plan.dialog('info')).toBeHidden();
    };
    const whole = await look(), box = await stageBox(plan.host);
    const onStage = (marks) => marks.every((p) => p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height);
    const all = async () => expect(onStage(whole), 'the whole flat is on the screen').toBe(true);
    await (button ? known({ issue: 'houseplan-card#1956', until: 'v2.2.0-beta.7' }, all) : all());
    await tapLamp();

    const c = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // fingers one and a half times as far apart bring the house about as much closer (#1775)
    const two = (d, dy = 0) => [{ x: c.x - d / 2, y: c.y + dy }, { x: c.x + d / 2, y: c.y + dy }];
    await plan.fingers.down(...two(100));
    await plan.fingers.move(two(100), two(150));
    await plan.fingers.up();
    const closer = await look();
    expect(width(closer) / width(whole)).toBeGreaterThan(1.25);
    expect(width(closer) / width(whole)).toBeLessThan(2.2);
    // two fingers side by side carry the house along
    await plan.fingers.down(...two(100));
    await plan.fingers.move(two(100), two(100, 50));
    await plan.fingers.up();
    const carried = await look();
    expect(carried[0].y - closer[0].y, 'the house went down with the fingers').toBeGreaterThan(20);
    expect(Math.abs(width(carried) / width(closer) - 1), 'and kept its size').toBeLessThan(0.15);
    // one finger turns it
    const from = { x: box.x + 40, y: box.y + box.height - 30 }, to = { x: from.x + 150, y: from.y - 10 };
    await plan.fingers.down(from);
    await plan.fingers.move([from], [to]);
    await plan.page.waitForTimeout(150); // the finger stops before it leaves: no swing
    await plan.fingers.up();
    expect(apart(await look(), carried), 'the house turned after the finger').toBeGreaterThan(25);
    await plan.camera.doubleTap({ x: box.x + 24, y: box.y + box.height - 24 });
    await expect.poll(async () => onStage(await look()), { message: 'a double tap brings the whole flat back, seen from the same side' }).toBe(true);
    await tapLamp();
    if (!button) return;
    await plan.header(hp('view-3d'));
    await expect(plan.host.locator('canvas[data-hp-plan-3d]')).toHaveCount(0);
    await plan.camera.fitted();
  });

  test(`phone · dialogs of the header · ${size}`, async ({ plan }) => {
    await plan.open();
    const stored = await plan.read();
    await dialogs(plan);
    expect(await plan.read(), 'reading settings stores nothing').toEqual(stored);
  });

  test(`phone · the header · ${size}`, async ({ plan }) => {
    await plan.open();
    const wide = await plan.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, 'the page does not scroll aside').toBeLessThanOrEqual(1);
    const screen = plan.page.viewportSize();
    for (const hook of [HP.modeTab('plan'), HP.modeTab('decor'), HP.modeTab('devices'), hp('rotate-right'), HP.settings]) {
      const target = await headerActionTarget(plan.host, hook, { tap: true });
      const box = await target.boundingBox();
      expect(Math.min(box.width, box.height), `${hook} is large enough for a finger`).toBeGreaterThanOrEqual(42);
      expect(box.x >= 0 && box.x + box.width <= screen.width && box.y >= 0 && box.y + box.height <= screen.height, `${hook} is on the screen`).toBe(true);
    }
  });
});

test('phone · turned in the hand', async ({ plan }) => {
  await plan.open();
  const upright = await plan.camera.fitted();
  await plan.turnPhone('sideways');
  await plan.camera.fitted();
  await plan.click(AT.lamp);
  await expect(plan.dialog('info')).toBeVisible();
  await plan.turnPhone('upright');
  await expect(plan.dialog('info'), 'the card stays open').toContainText('Lamp');
  await fits(plan.dialog('info'));
  await plan.dialog('info').locator(HP.dialogCancel).first().tap();
  await plan.camera.same(upright, 'the plan is as before');
  expect(await currentSpace(plan.host)).toBe(FLAT);
  // and a reload lying on its side shows the whole plan too
  await plan.turnPhone('sideways');
  await plan.page.reload();
  plan.host = card(plan.page);
  await expectPlanDrawn(plan.page, plan.host);
  await plan.camera.fitted();
});
