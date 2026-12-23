// LED strips; the device itself is covered by tests/editor-devices.admin.spec.mjs (houseplan-card#1922).
import { expect, near, test } from '../lib/actions.mjs';

test('strip · create', async ({ plan }) => {
  await plan.open('devices');
  await plan.does(async () => {
    await plan.tool('led-strip');
    await plan.click([440, 160]);
    await plan.click([440, 270]);
    await plan.key('Escape');
    await plan.action('led-later').click();
  }, { added: [{ points: [[near(440), near(160)], [near(440), near(270)]], marker: null }] });
});
test('strip · move', async ({ plan }) => {
  await plan.open('devices');
  await plan.select([280, 40]);
  // a strip has no body to take: it moves by its nodes
  await plan.does(() => plan.drag([360, 40], [360, 90]), { changed: { strip: { points: [[200, 40], [near(360), near(90)]] } } }, { shows: ['strip-light'] });
});
test('strip · change', async ({ plan }) => {
  await plan.open('devices');
  await plan.select([280, 40]);
  await plan.field('properties-led_node', '0').click();
  await plan.does(() => plan.properties({ led_height_0: 100 }), { changed: { strip: { heights_cm: [100, null] } } }, { shows: ['strip-light'] });
});
test('strip · delete', async ({ plan }) => {
  await plan.open('devices');
  await plan.select([280, 40]);
  await plan.does(() => plan.action('led-delete').click(), { removed: ['strip'] }, { shows: ['strip-light'] }); // the device stays, as an icon
  await expect(plan.host.locator(plan.selector.hook('device', { id: 'strip-light' })).first()).toBeVisible();
});
test('strip · undo and redo', async ({ plan }) => {
  await plan.open('devices');
  await plan.select([280, 40]);
  await plan.undoesAndRepeats(() => plan.drag([360, 40], [360, 90]), { undo: 'device-undo', redo: 'device-redo' });
});
