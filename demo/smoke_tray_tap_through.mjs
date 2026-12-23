// #1965: a press selects an object at once, and its quick actions can appear
// right under the finger. The browser gives the click of that tap to whatever
// lies there by then, so one tap used to delete or copy the object.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 390, height: 780 }, 1, [], { reducedMotion: 'reduce', hasTouch: true });
page.setDefaultTimeout(5000);
await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });
const rows = {};
const card = page.locator('houseplan-card');
const settle = () => page.evaluate(async () => {
  await window.__hpTest.waitForWrites(); await window.__card.updateComplete; await window.__hpTest.settled();
});
// The object is larger than the screen: the actions have nowhere to step aside.
const seed = async () => {
  await page.evaluate(async () => {
    const t = window.__hpTest, c = window.__card;
    await t.waitForWrites();
    c._decorSel = null; c._editorRuntime?.properties.clear();
    await t.setServerConfig(cfg => ({ ...cfg, markers: [], spaces: [{ id: 'tap', title: 'Tap', coordinate_version: 1, view_box: [0, 0, 1, 1], rooms: [], wall_segments: [],
      decor: [{ id: 'rug', kind: 'rect', x: .1, y: .1, w: .8, h: .8, fill: true, fill_color: '#aabbcc', color: '#334477', width_cm: 2 }] }] }));
    await t.switchSpace('tap'); await t.setMode('decor'); await t.setTool('select');
    c._fitAll();
  });
  await page.waitForFunction(() => { const c = window.__card; return !c._cameraTransition.active && !c._modeTransitionBusy && !c._refitRaf && !c._pendingRefitSize; });
  await page.evaluate(async () => {
    const c = window.__card, v = c._view;
    c._zoomAt(c._stageEl.clientWidth / 2, c._stageEl.clientHeight / 2, 4);
    await c.updateComplete; return v.w;
  });
  await settle();
};
const state = () => page.evaluate(() => {
  const c = window.__card, root = c.renderRoot;
  return { ids: c._decorList.map(d => d.id), selected: c._decorSel, history: c._geometryHistory.size, form: c._editorRuntime.properties.panelOpen,
    focused: root.activeElement?.closest?.('.editor-secondary') ? 'tray' : 'other' };
});
const button = name => card.locator(`.decor-quick button[data-action="${name}"], .editor-secondary button[data-action="${name}"]`).first();
const centre = async locator => { const b = await locator.boundingBox(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
const cdp = await page.context().newCDPSession(page);
const tap = async p => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
  await page.waitForTimeout(40);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(250); await settle();
};
await seed();
const middle = await centre(card.locator('.stage'));
await tap({ x: middle.x, y: middle.y });
rows['the object is selected'] = (await state()).selected === 'rug';
const names = await card.locator('.editor-secondary button[data-action]').evaluateAll(list => list.map(el => el.dataset.action));
rows['delete, copy and properties are offered'] = ['decor-delete', 'decor-copy', 'decor-properties'].every(name => names.includes(name));
for (const name of ['decor-delete', 'decor-copy', 'decor-properties']) {
  await seed();
  await tap(middle);
  const at = await centre(button(name));
  await seed();
  const before = await state();
  await tap(at);
  const after = await state();
  rows[`${name}: the button came up under the finger`] = await page.evaluate(([p, name]) =>
    window.__card.renderRoot.elementFromPoint(p.x, p.y)?.closest('button')?.dataset.action === name, [at, name]);
  rows[`${name}: the tap only selects`] = after.selected === 'rug' && after.ids.join() === 'rug' && after.history === before.history && !after.form && after.focused === 'other';
  // a wrong first tap leaves nothing to press
  if (!rows[`${name}: the tap only selects`]) continue;
  await tap(at);
  const pressed = await state();
  rows[`${name}: the next tap works at once`] = name === 'decor-delete' ? pressed.ids.length === 0
    : name === 'decor-copy' ? pressed.ids.length === 2 : pressed.form;
}
await seed();
await page.mouse.click(middle.x, middle.y); await settle();
await button('decor-delete').click(); await settle();
rows['the mouse presses the button as before'] = (await state()).ids.length === 0;
await seed();
await page.mouse.click(middle.x, middle.y); await settle();
await button('decor-delete').focus(); await page.keyboard.press('Enter'); await settle();
rows['so does the keyboard'] = (await state()).ids.length === 0;
checkAll(rows);
await finish(browser, rows);
