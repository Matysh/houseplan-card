/** #1669: saved mixed openings, real mouse/keyboard and Chromium touch. */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { launch, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { wallKey } from '../test-build/wall-thickness.js';

const poly = [[.1,.1],[.9,.1],[.9,.8],[.1,.8]];
const leaves = [
  { id: 'door', hinge: 'top', manual: 'closed' },
  { id: 'fixed', hinge: 'end', contact: 'binary_sensor.only_section', shade: { enabled: true, contact: 'cover.only_section' } },
  { id: 'auto', hinge: 'start' },
];
const config = currentGraphFixture({ spaces: [{ id: 'mixed', title: 'Mixed opening', cell_cm: 5,
  rooms: [{ id: 'room', name: 'Room', poly }],
  walls: poly.map((a, i) => { const b = poly[(i + 1) % poly.length]; return { a, b, cm:20, key:wallKey(a,b,1/240) }; }),
  openings: [{ id: 'mixed-window', type: 'window', x: .45, y: .1, angle: 0, length: .15,
    opening_features: { version: 1, side: 'negative', leaves } }],
}], markers: [], settings: { filter_seeded: true } });
const { page, browser } = await launch({ width: 1600, height: 1280 }, 1, [], { hasTouch: true });
page.setDefaultTimeout(7500);
const card = page.locator('houseplan-card');
const dialog = card.locator('hp-dialog[data-kind="opening"]');
const confirm = dialog.locator('[data-hp="dialog-confirm"]');
const close = dialog.getByRole('button', { name: 'Cancel', exact: true });
const width = dialog.locator('#opening-leaf-width');
const length = dialog.locator('[data-field="opening-length"]');
const rows = dialog.locator('.opening-leaf-row');
const preview = dialog.locator('.opening-preview-drag');
const insertion = dialog.locator('.opening-preview-insertion');
const settle = () => page.evaluate(() => window.__hpTest.settled());
const waitWrites = () => page.evaluate(() => window.__hpTest.waitForWrites());
const writes = () => page.evaluate(() => window.__sectionWrites);
const saved = () => page.evaluate(() => window.__card._curSpaceCfg.openings[0]);
const order = () => rows.evaluateAll(items => items.map(row => row.dataset.sectionId));
const edit = async id => { await dialog.locator(`[data-action="opening-leaf-edit"][data-leaf-id="${id}"]`).click(); await settle(); };
const open = async () => {
  const point = await page.evaluate(() => {
    const svg = window.__card.renderRoot.querySelector('svg.plan-svg');
    const frame = svg.querySelector('[data-hp-plan-rotation-frame]') || svg;
    const point = new DOMPoint(450, 100).matrixTransform(frame.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  await page.mouse.dblclick(point.x, point.y);
  await dialog.waitFor();
  await settle();
};
const choose = async (field, text) => {
  const control = dialog.locator(`hp-settings-select:has(select[name="${field}"])`);
  await control.locator('button').click();
  await control.getByRole('option', { name: text, exact: true }).click();
  await settle();
};
const finishLeaf = async () => { await confirm.click(); await settle(); };
const oneOutline = async input => {
  // Both click and Tab must focus the native control inside the shared wrap.
  await input.hover();
  await input.click();
  const snapshot = () => input.evaluate(node => {
    const inner = getComputedStyle(node), wrap = getComputedStyle(node.closest('.hpf-unit'));
    return { inner: [inner.borderTopWidth, inner.outlineStyle, inner.boxShadow],
      focused: node.matches(':focus'), border: wrap.borderTopWidth, color: wrap.borderTopColor };
  });
  const clicked = await snapshot();
  await input.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.deepEqual(await snapshot(), clicked, 'mouse and keyboard share the same unit-field focus');
  assert.equal(clicked.focused, true);
  assert.deepEqual(clicked.inner, ['0px', 'none', 'none'], 'input contributes no second outline');
  assert.notEqual(clicked.border, '0px', 'wrap retains the visible outline');
};
const bothIndicators = async () => {
  await insertion.waitFor({ state: 'visible' });
  assert.equal(await dialog.locator('.leaf-drop-before, .leaf-drop-after').count(), 1);
  assert.equal(await dialog.locator('.opening-leaf-row.leaf-drag-source').count(), 1);
  assert.equal(await dialog.locator('[data-preview-leaf].leaf-drag-source').count(), 1);
};
const cleared = async () => {
  await insertion.waitFor({ state: 'hidden' });
  assert.equal(await dialog.locator('.leaf-drop-before, .leaf-drop-after, .leaf-drag-source').count(), 0);
};
const pointAt = async (locator, x = .5, y = .5) => {
  const box = await locator.boundingBox();
  assert.ok(box);
  return { x: box.x + box.width * x, y: box.y + box.height * y };
};

try {
  await prepareDesktopControls(page);
  await page.evaluate(async config => {
    const c = window.__card, call = c.hass.callWS.bind(c.hass);
    window.__sectionWrites = [];
    window.__sectionsApi = 2;
    c.hass = { ...c.hass, states: { ...c.hass.states,
      'binary_sensor.only_section': { state: 'on', attributes: {} },
      'cover.only_section': { state: 'open', attributes: {} },
    }, callWS: async message => {
      if (message.type === 'houseplan/config/set') window.__sectionWrites.push(structuredClone(message));
      const response = await call(message);
      return message.type === 'houseplan/config/get' ? { ...response, opening_features_api: 1, window_sections_api: window.__sectionsApi,
        scene_heights_api: 1, opening_height_defaults_api: 1 } : response;
    } };
    await window.__hpTest.setServerConfig(config);
    await window.__hpTest.switchSpace('mixed');
    await window.__hpTest.setMode('plan'); await window.__hpTest.setTool('select');
    await window.__hpTest.waitForWrites();
    window.__sectionWrites = [];
  }, config);
  await open();
  const height = dialog.locator('#opening-height_cm');
  const sill = dialog.locator('#opening-sill_height_cm');
  await oneOutline(height);
  await oneOutline(sill);
  await edit('door');
  const makeDoor = dialog.locator('[data-field="opening-leaf-door"]');
  await makeDoor.click(); await settle();
  assert.equal(await dialog.locator('select[name="opening-leaf-hinge"]').inputValue(), 'start');
  assert.deepEqual(await dialog.locator('select[name="opening-leaf-hinge"] option').evaluateAll(options =>
    options.map(option => option.value).filter(Boolean)), ['start', 'end']);
  await choose('opening-leaf-material', 'Opaque');
  await oneOutline(width);
  assert.equal(await width.getAttribute('min'), '60');
  assert.equal(await width.getAttribute('max'), '140');
  await width.fill('80'); await finishLeaf();
  await edit('fixed');
  await choose('opening-leaf-hinge', 'Fixed');
  assert.equal(await dialog.locator('select[name="opening-leaf-contact"]').count(), 0);
  assert.equal(await dialog.locator('select[name="opening-leaf-shade_contact"]').inputValue(), 'cover.only_section');
  assert.equal(await width.getAttribute('max'), '80');
  await width.fill('50'); await finishLeaf();
  assert.equal((await writes()).length, 0, 'nested Done only updates the parent draft');
  assert.match((await rows.nth(2).innerText()), /50 cm/);
  if (process.env.HP_1669_CAPTURE_DIR) {
    // Diagnostic screenshots only; do not generate or replace golden frames.
    // Reproduce the approved 140 cm allocation on this synthetic fixture.
    await edit('door'); await width.fill('60'); await finishLeaf();
    await edit('fixed'); await width.fill('40'); await finishLeaf();
    await length.fill('140'); await settle();
    await dialog.locator('.opening-leaf-list-section').screenshot({
      path: join(process.env.HP_1669_CAPTURE_DIR, 'mixed-window-140cm.png'),
    });
    await edit('door');
    await dialog.locator('.opening-leaf-form').screenshot({
      path: join(process.env.HP_1669_CAPTURE_DIR, 'mixed-window-140cm-door.png'),
    });
    await width.fill('80'); await finishLeaf();
    await edit('fixed'); await width.fill('50'); await finishLeaf();
    await length.fill('180'); await settle();
  }
  await length.fill('145'); await settle();
  assert.equal(await confirm.isDisabled(), true);
  assert.match(await dialog.locator('[role="alert"].opening-width-error').innerText(), /Missing 5 cm/);
  assert.match((await rows.nth(0).innerText()), /80 cm/);
  assert.match((await rows.nth(1).innerText()), /50 cm/);
  await length.fill('180'); await settle();
  await edit('auto');
  assert.equal(await width.getAttribute('max'), '50');
  await width.fill('50'); await finishLeaf();
  await length.fill('185'); await settle();
  assert.equal(await confirm.isDisabled(), true);
  assert.match(await dialog.locator('[role="alert"].opening-width-error').innerText(), /5 cm remains unassigned/);
  await edit('auto'); await dialog.locator('[data-action="opening-leaf-auto"]').click(); await finishLeaf();
  await length.fill('180'); await settle();

  // List with keyboard, preview with native mouse: both write to one order.
  await rows.first().locator('.opening-leaf-drag').press('ArrowDown'); await settle();
  assert.deepEqual(await order(), ['fixed', 'door', 'auto']);
  await preview.nth(1).press('ArrowRight'); await settle();
  assert.deepEqual(await order(), ['fixed', 'auto', 'door']);
  await preview.first().scrollIntoViewIfNeeded();
  let start = await pointAt(preview.first()), end = await pointAt(preview.last(), .8);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await bothIndicators();
  await page.mouse.up(); await settle();
  await cleared();
  assert.deepEqual(await order(), ['auto', 'door', 'fixed']);

  // CDP drives real browser input and pointer capture; no dispatchEvent/model mutation.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: p ? [{ ...p, id: 1, radiusX: 3, radiusY: 3, force: 1 }] : [],
  });
  const cross = async (start, end) => {
    await touch('touchStart', start);
    for (let i = 1; i <= 5; i++) await touch('touchMove', { x: start.x + (end.x - start.x) * i / 5,
      y: start.y + (end.y - start.y) * i / 5 });
  };
  await preview.first().scrollIntoViewIfNeeded();
  start = await pointAt(preview.first());
  end = await pointAt(preview.last(), .8);
  await cross(start, end);
  await bothIndicators();
  await touch('touchCancel'); await settle();
  await cleared();
  assert.deepEqual(await order(), ['auto', 'door', 'fixed'], 'cancelled preview touch cannot reorder');
  await preview.first().focus();
  await cross(start, end);
  await bothIndicators();
  await page.keyboard.press('Escape');
  await touch('touchEnd'); await settle();
  await cleared();
  assert.equal(await dialog.isVisible(), true, 'Escape cancels the gesture without closing the opening draft');
  assert.deepEqual(await order(), ['auto', 'door', 'fixed']);
  await rows.last().scrollIntoViewIfNeeded();
  start = await pointAt(rows.last().locator('.opening-leaf-drag'));
  end = await pointAt(rows.first().locator('.opening-leaf-drag'), .5, .15);
  await cross(start, end);
  await bothIndicators();
  await touch('touchCancel'); await settle();
  await cleared();
  assert.deepEqual(await order(), ['auto', 'door', 'fixed'], 'cancelled touch cannot reorder');
  await cross(start, end);
  await bothIndicators();
  await touch('touchEnd'); await settle();
  await cleared();
  assert.deepEqual(await order(), ['fixed', 'auto', 'door']);

  await confirm.click(); await waitWrites(); await settle();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal((await writes()).length, 1);
  assert.equal((await writes())[0].opening_features_api, 2);
  const record = (await saved()).opening_features;
  assert.equal(record.version, 2);
  assert.deepEqual(record.leaves, [
    { ...leaves[1], hinge: 'fixed', width_cm: 50 }, leaves[2],
    { ...leaves[0], hinge: 'start', door: true, opaque: true, width_cm: 80 },
  ]);
  await page.evaluate(() => window.__card._reloadConfigOnly(true)); await settle();
  await open();
  assert.deepEqual(await order(), ['fixed', 'auto', 'door']);
  await edit('fixed');
  await choose('opening-leaf-hinge', 'Right');
  assert.equal(await dialog.locator('select[name="opening-leaf-contact"]').inputValue(), 'binary_sensor.only_section');
  await close.click(); await close.click(); await settle();
  assert.deepEqual((await saved()).opening_features, record, 'nested and parent Cancel preserve stored settings');

  const properties = card.locator('[data-property="length"] input');
  await properties.fill('145'); await properties.press('Enter');
  await card.getByText('The current sections do not fit. Adjust their widths in the opening settings.', { exact: true }).waitFor();
  assert.equal((await writes()).length, 1, 'direct numeric resize must not write an invalid span');
  assert.equal((await saved()).length, .15);
  await properties.press('Escape');

  await page.evaluate(() => window.__card._editorRuntime._openSpaceDialog('edit', 'mixed'));
  const space = card.locator('hp-dialog[data-kind="space"]');
  await space.locator('#space-cell-cm').fill('4');
  await space.locator('[data-hp="dialog-confirm"]').click();
  await space.getByText('Changing scale would make the sections of window 1 too wide or leave a gap. Adjust the widths or set them to Auto.',
    { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.__card._curSpaceCfg.cell_cm), 5);
  assert.equal((await writes()).length, 1, 'invalid scale change must not issue a config write');
  await space.getByRole('button', { name: 'Cancel', exact: true }).click();
  const discard = card.locator('hp-dialog[data-kind="confirm"]');
  if (await discard.isVisible()) await discard.locator('[data-hp="dialog-confirm"]').click();
  await space.waitFor({ state: 'hidden' });

  await page.evaluate(async () => {
    window.__sectionsApi = undefined;
    await window.__card._reloadConfigOnly(true);
  });
  await open();
  assert.equal(await confirm.isDisabled(), true, 'a backend advertising only v1 cannot edit stored sections');
  assert.equal(await dialog.locator('[data-action="opening-delete"]').isDisabled(), true);
  assert.equal((await writes()).length, 1);
  await close.click(); await settle();
  await page.evaluate(async () => {
    window.__sectionsApi = 2;
    await window.__hpTest.setServerConfig(cfg => {
      const space = cfg.spaces.find(row => row.id === 'mixed');
      space.cell_cm = 20;
      const opening = space.openings[0];
      opening.length = .029166667; // Exactly how the old writer rounded 140 / 4800.
      opening.opening_features = {version:1,side:'negative',leaves:[
        {id:'door',hinge:'start'}, {id:'fixed',hinge:'end'},
      ]};
    });
  });
  await open();
  assert.equal(await length.inputValue(), '140');
  await edit('door');
  await dialog.locator('[data-field="opening-leaf-door"]').click(); await settle();
  await width.fill('60'); await finishLeaf();
  await edit('fixed'); await width.fill('80'); await finishLeaf();
  assert.equal(await confirm.isEnabled(), true, 'old storage rounding cannot make a precise manual total fail');
  await confirm.click(); await waitWrites(); await settle();
  await dialog.waitFor({state:'hidden'});
  assert.equal((await saved()).length, 140 / 4800);
  assert.deepEqual((await saved()).opening_features.leaves.map(leaf => leaf.width_cm), [60,80]);
  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    const opening = cfg.spaces.find(row => row.id === 'mixed').openings[0];
    delete opening.opening_features;
    opening.type = 'door';
    opening.length = .016666667;
  }));
  await open();
  assert.equal(await length.inputValue(), '80', 'ordinary door width does not expose storage precision');
  await close.click(); await settle();
  console.log('PASS #1669 window section editor: mixed widths, focus, HID + touch, reload and v1 gate');
} finally {
  await finish(browser);
}
