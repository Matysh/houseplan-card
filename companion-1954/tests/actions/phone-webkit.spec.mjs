// House Plan in WebKit, the engine of an iPhone and of the Home Assistant app on
// it (houseplan-card#1954): what a tap does. Pinch, pan and a long press are in
// phone-view.spec.mjs: Playwright can press with two fingers only in Chromium.
// An emulated phone is not the phone: its own keyboard, bars and app stay unchecked.
import { BACKDROP, FLAT } from '../lib/actions-flat.mjs';
import { known } from '../lib/camera.mjs';
import { callService, waitForState } from '../lib/ha-api.mjs';
import { HP, hp } from '../lib/hooks.mjs';
import { field } from '../lib/plan.mjs';
import { dialogs, expect, fits, IPHONE, SIZES, test } from '../lib/phone.mjs';
import { painted } from '../lib/scene-3d.mjs';

const LIGHT = 'light.bed_light';
test.use(IPHONE);
test.describe.configure({ timeout: 150_000 }); // a test machine is slower than a phone

for (const size of Object.keys(SIZES)) test.describe(() => {
  test.use({ size });
  test(`phone · iphone, view · ${size}`, async ({ plan }) => {
    await callService('light', 'turn_off', { entity_id: LIGHT });
    await waitForState(LIGHT, 'off');
    await plan.prepare({ light: LIGHT });
    await plan.open();
    // the first camera is now and then taken before the header has its second row
    if (size === 'sideways') await known({ issue: 'houseplan-card#1964', until: 'v2.2.0-beta.7', sometimes: true }, () => plan.camera.fitted());
    await expect(async () => { await plan.open(); await plan.camera.fitted(); }).toPass({ timeout: 40_000 });
    const stored = await plan.read(), whole = await plan.camera.still();
    await plan.click([640, 220]);
    await waitForState(LIGHT, 'on');
    await plan.click([640, 220]);
    await waitForState(LIGHT, 'off');
    await plan.click([280, 120]);
    await expect(plan.dialog('info')).toContainText('Lamp');
    await fits(plan.dialog('info'));
    await plan.dialog('info').locator(HP.dialogCancel).first().tap();
    await expect(plan.dialog('info')).toBeHidden();
    await plan.floor(BACKDROP);
    await expect(plan.host.locator(hp('backdrop')).first()).toBeVisible();
    await plan.floor(FLAT);
    await plan.camera.same(whole, 'the whole plan again');
    expect(await plan.read(), 'nothing of the plan changed').toEqual(stored);
  });
  test(`phone · iphone, dialogs · ${size}`, async ({ plan }) => { await plan.open(); await dialogs(plan); });
});
test('phone · iphone, 3d', async ({ plan }) => {
  await plan.open();
  await plan.header(hp('view-3d'));
  await painted(plan.host);
  await plan.host.locator(hp('device', { id: 'lamp' })).first().tap();
  await expect(plan.dialog('info')).toContainText('Lamp');
});
test('phone · iphone, change a number', async ({ plan }) => {
  await plan.open('decor');
  const panel = await plan.numbers([110, 510]);
  await field(panel, 'properties-w').fill('200');
  await plan.turnPhone('sideways');
  await expect(field(panel, 'properties-w'), 'a turn of the phone keeps the number').toHaveValue('200');
  await plan.does(() => plan.save(), { changed: { sofa: { x: 10, w: 200 } } }, { shows: ['sofa'] });
});
