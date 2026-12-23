// #1955: looking at another part of the plan is not a change of selection. In
// the Background editor a press on empty space cleared it at once, before it
// was known whether the press was a tap or a pan.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1400, height: 900 }, 1, [], { reducedMotion: 'reduce', hasTouch: true });
page.setDefaultTimeout(5000);
// A wide card keeps Properties docked beside the plan.
await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });
const rows = {};
const box = (id, x) => ({ id, kind: 'rect', x, y: .4, w: .12, h: .1, fill: true, fill_color: '#aabbcc', color: '#334477', width_cm: 2 });
await page.evaluate(async decor => {
  const t = window.__hpTest;
  await t.setServerConfig(cfg => ({ ...cfg, markers: [], spaces: [
    { id: 'pan', title: 'Pan', coordinate_version: 1, view_box: [0, 0, 1, .8], rooms: [], wall_segments: [], decor },
  ] }));
  await t.switchSpace('pan'); await t.setMode('decor'); await t.setTool('select');
}, [box('one', .15), box('two', .35)]);
const card = page.locator('houseplan-card');
const settle = () => page.evaluate(() => window.__hpTest.settled());
// Trusted presses use measured pixels, so the fit has to finish moving them.
const fit = async () => {
  await page.evaluate(() => window.__card._fitAll());
  await page.waitForFunction(() => {
    const c = window.__card;
    return !c._cameraTransition.active && !c._modeTransitionBusy && !c._refitRaf && !c._pendingRefitSize;
  });
  await settle();
};
await fit();
const state = () => page.evaluate(async () => {
  const c = window.__card; await c.updateComplete;
  const m = c.renderRoot.querySelector('[data-hp="stage"]').getScreenCTM();
  return { ids: [...c._editorRuntime.properties.decorSelectionIds].sort().join(), native: c._decorSel, x: m.e, y: m.f, scale: m.a,
    pointers: c._pointers.size, panel: !!c.renderRoot.querySelector('[data-hp="properties-panel"] [data-property]') };
});
const centre = async id => {
  const b = await card.locator(`.dshape[data-hp="decor"][data-id="${id}"]`).first().boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const pick = async (...ids) => {
  for (const [i, id] of ids.entries()) {
    if (i) await page.keyboard.down('Control');
    await page.mouse.click(...await centre(id));
    if (i) await page.keyboard.up('Control');
    await settle();
  }
};
const empty = async () => {
  const b = await card.locator('.stage').boundingBox();
  return [Math.round(b.x + b.width * .5), Math.round(b.y + b.height * .16)];
};
const cdp = await page.context().newCDPSession(page);
const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
const at = (x, y, id = 1) => ({ x, y, id });
const kept = (before, after) => after.ids === before.ids && after.native === before.native && after.panel && before.panel && !after.pointers;

for (const [name, ids] of [['one shape', ['one']], ['a group', ['one', 'two']]]) {
  await pick(...ids);
  let before = await state();
  rows[`${name}: is selected`] = before.ids === ids.join() && before.panel;
  const [x, y] = await empty();
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 70, y - 40, { steps: 6 });
  rows[`${name}: kept while the mouse pans`] = (await state()).ids === before.ids;
  await page.mouse.up(); await settle();
  let after = await state();
  rows[`${name}: the mouse pans and keeps it`] = Math.abs(after.x - before.x - 70) < 2 && kept(before, after);
  before = after;
  await touch('touchStart', at(x, y)); await touch('touchMove', at(x - 30, y + 20)); await touch('touchMove', at(x - 60, y + 30));
  await touch('touchEnd'); await settle();
  after = await state();
  rows[`${name}: a finger pans and keeps it`] = Math.abs(after.x - before.x + 60) < 2 && kept(before, after);
  before = after;
  await touch('touchStart', at(x - 40, y)); await touch('touchStart', at(x - 40, y), at(x + 40, y, 2));
  await touch('touchMove', at(x - 60, y), at(x + 60, y, 2)); await touch('touchMove', at(x - 80, y), at(x + 80, y, 2));
  await touch('touchEnd', at(x - 80, y)); await touch('touchEnd'); await settle();
  after = await state();
  rows[`${name}: a pinch zooms and keeps it`] = after.scale > before.scale * 1.3 && kept(before, after);
  await touch('touchStart', at(x, y)); await touch('touchCancel'); await settle();
  rows[`${name}: a cancelled press keeps it`] = kept(before, await state());
  await fit();
  await page.mouse.click(...await empty()); await settle();
  after = await state();
  rows[`${name}: a click on empty space clears it`] = after.ids === '' && after.native === null;
  await pick(...ids);
  await touch('touchStart', at(...await empty())); await touch('touchEnd'); await settle();
  after = await state();
  rows[`${name}: so does a tap`] = after.ids === '' && after.native === null;
}
checkAll(rows);
await finish(browser, rows);
