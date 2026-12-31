// #2135: both entry points into the same representation controls, using real pointer input and persisted fixtures.
import assert from 'node:assert/strict';
import { launchColdView, finish } from './serve.mjs';
import { mountLamps } from './helpers/light-models-fixture.mjs';
import { settingsSection } from './helpers/settings-section.mjs';

const { page, browser } = await launchColdView({ width: 1200, height: 900 }, 1, [], { reducedMotion: 'reduce' });
const card = page.locator('houseplan-card');
const dialog = card.locator('hp-dialog[data-kind="marker"]');
const representation = dialog.locator('[data-light-form]');
const viewMenu = card.locator('[data-hp="device-context-menu"]:not([inert])');
const picker = card.locator('hp-dialog[data-kind="light-picker"]');
const tool = card.locator('[data-hp-led-capture]');
const settle = () => page.evaluate(() => __hpTest.settled());
const mode = async next => { await page.evaluate(next => __hpTest.setMode(next), next); await settle(); };
const icon = () => card.locator('[data-hp="device"][data-id="a"] .device-core');
const formInput = name => representation.locator('label').filter({ has: page.locator('[data-field="light-form"][data-value="' + name + '"]') });
const show = async name => { await formInput(name).click(); };
const read = () => representation.evaluate(el => ({
  current: el.dataset.lightForm,
  options: [...el.querySelectorAll('[data-field="light-form"]')].map(input => [input.dataset.value, input.disabled]),
  reason: el.querySelector('#light-form-reason')?.textContent.trim() ?? null,
}));
const rightClick = async target => {
  const point = await target.evaluate(node => {
    if (!(node instanceof SVGPathElement)) return null;
    const screen = node.getPointAtLength(node.getTotalLength() / 2).matrixTransform(node.getScreenCTM());
    return [screen.x, screen.y];
  });
  if (point) await page.mouse.click(...point, { button: 'right' });
  else await target.click({ button: 'right' });
};
const open = async (target, editor = false) => {
  await rightClick(target);
  await card.locator(editor ? '[data-action="device-context-settings"]' : '[data-action="view-device-settings"]').click();
  await dialog.waitFor();
  await settingsSection(dialog, 'appearance');
  await representation.waitFor();
  assert.equal(await page.evaluate(() => __card._markerDialog.devId), 'a');
};
const close = async () => { await page.keyboard.press('Escape'); await dialog.waitFor({ state: 'detached' }); };
const config = () => page.evaluate(async () => {
  const { config } = await __card.hass.callWS({ type: 'houseplan/config/get' });
  const space = config.spaces[0];
  return { lamp: space.decor.find(i => i.light?.marker === 'a') ?? null,
    strip: space.led_strips.find(i => i.marker === 'a') ?? null,
    marker: config.markers.find(i => i.id === 'a'), writes: __lamps.writes };
});
const waitWrite = async form => {
  await page.waitForFunction(form => {
    const s = __card._serverCfg.spaces[0], strip = s.led_strips.some(i => i.marker === 'a' && i.active !== false);
    const model = s.decor.some(i => i.light?.marker === 'a' && i.light.active);
    return (strip ? 'strip' : model ? 'model' : 'icon') === form;
  }, form);
  await page.evaluate(() => __hpTest.waitForWrites());
  await settle();
};
const draw = async () => {
  await tool.waitFor({ state: 'attached' });
  await settle();
  assert.deepEqual(await page.evaluate(() => [__card._mode, __card._ledEditor.chain.convert]), ['devices', 'a']);
  const area = await tool.boundingBox();
  for (const fraction of [.45, .60]) {
    await tool.click({ position: { x: area.width * fraction, y: area.height * .55 } });
  }
  await page.waitForFunction(() => __card._ledEditor.chain?.points.length === 2);
};
const lampHandle = () => card.locator('[data-hp="lamp-hit"][data-id="a"]');
const ledHandle = () => card.locator('.led-hit[data-id="a"]');

try {
  await mountLamps(page);
  assert.deepEqual(await page.evaluate(() => [__card._mode, !!__card._editorRuntime]), ['view', false]);
  await open(icon());
  assert.equal(await page.evaluate(() => __card._mode), 'view');
  const view = await read();
  assert.deepEqual(view, { current: 'icon', options: [['icon', false], ['strip', false], ['model', false]], reason: null });

  const initial = await config();
  await dialog.locator('#marker-angle').fill('45');
  await show('model');
  await card.locator('hp-dialog[data-kind="confirm"]').waitFor();
  await page.keyboard.press('Escape');
  await card.locator('hp-dialog[data-kind="confirm"]').waitFor({ state: 'detached' });
  assert.equal(await dialog.locator('#marker-angle').inputValue(), '45');
  assert.equal(await formInput('icon').locator('input').isChecked(), true);
  assert.equal(await picker.count(), 0);
  assert.deepEqual(await config(), initial);
  await page.keyboard.press('Escape');
  await card.locator('hp-dialog[data-kind="confirm"] [data-hp="dialog-confirm"]').click();
  await dialog.waitFor({ state: 'detached' });
  await open(icon());
  await show('model');
  await picker.waitFor();
  await page.keyboard.press('Escape');
  await picker.waitFor({ state: 'detached' });
  assert.deepEqual(await config(), initial);

  await mode('devices');
  await open(icon(), true);
  assert.deepEqual(await read(), view);
  await close();
  await mode('view');
  await open(icon());
  assert.deepEqual(await read(), view);
  await show('model');
  await picker.locator('[data-field="light-model"][data-value="test_pendant"]').click();
  await waitWrite('model');
  assert.equal(await page.evaluate(() => __card._mode), 'view');
  const model = await config();
  assert.equal(model.lamp.light.active, true);
  assert.equal(model.writes, initial.writes + 1);

  await open(lampHandle());
  assert.equal((await read()).current, 'model');
  await show('strip');
  await draw();
  await card.locator('[data-led-action="cancel"]').click();
  await tool.waitFor({ state: 'detached' });
  assert.deepEqual(await config(), model);

  await card.locator('[data-tool="device-inbox"]').click();
  const catalog = card.locator('hp-dialog[data-kind="device-inbox"]');
  const row = catalog.locator('[data-hp="device-catalog-row"]').filter({ has: page.getByText('Lamp a', { exact: true }) });
  await row.locator('[data-action="device-catalog-menu"]').click();
  await row.locator('[data-action="device-catalog-edit"]').click();
  await dialog.waitFor();
  await settingsSection(dialog, 'appearance');
  await representation.waitFor();
  assert.equal((await read()).current, 'model');
  await show('strip');
  await draw();
  await catalog.waitFor({ state: 'detached' });
  await card.locator('[data-led-action="finish"]').click();
  await waitWrite('strip');
  const strip = await config();
  assert.equal(strip.strip.active, true);
  assert.equal(strip.lamp.light.active, false);
  assert.equal(strip.writes, model.writes + 1);

  await mode('view');
  await open(ledHandle());
  assert.equal((await read()).current, 'strip');
  await show('icon');
  await waitWrite('icon');
  await open(icon());
  await show('model');
  await waitWrite('model');
  assert.equal((await config()).lamp.id, model.lamp.id);
  await open(lampHandle());
  await show('strip');
  await waitWrite('strip');
  assert.equal((await config()).strip.id, strip.strip.id);
  assert.equal(await page.evaluate(() => __card._mode), 'view');

  await page.evaluate(async () => {
    const c = __card, call = c.hass.callWS;
    c.hass = { ...c.hass, callWS: async message => {
      const result = await call(message);
      return message.type === 'houseplan/config/get' ? { ...result, can_write: false } : result;
    } };
    await __hpTest.setServerConfig(cfg => cfg);
  });
  await page.waitForFunction(() => !__card._canEdit);
  await rightClick(ledHandle());
  await viewMenu.waitFor();
  assert.equal(await viewMenu.locator('[data-action="view-device-settings"]').isDisabled(), true);
  assert.equal(await dialog.count(), 0);
  console.log('#2135: cold View, editor and return to View; picker, draft, LED cancellation/finish and shared saved links');
  await finish(browser);
} catch (error) {
  console.error(await page.evaluate(() => {
    const c = window.__card, picker = c?._lightModels?.picker;
    return { mode: c?._mode, canEdit: c?._canEdit, dialog: c?._markerDialog?.devId,
      confirm: c?._dangerConfirm?.key, picker: picker?.device, pickerCurrent: picker?.current?.(),
      chain: c?._ledEditor?.chain, writes: window.__lamps?.writes };
  }).catch(() => null));
  await browser.close();
  throw error;
}
