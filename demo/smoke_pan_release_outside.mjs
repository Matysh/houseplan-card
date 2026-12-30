// #2083: a button released outside the card ends the drag; the plan does not
// follow the cursor afterwards and the next click works.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1300, height: 900 });
const out = {};
await page.addStyleTag({ content: '#host{position:absolute!important;left:200px;top:60px;width:900px!important}' });
await page.evaluate(() => {
  const c = window.__card;
  window.__settled = async () => {
    for (let i = 0; i < 4; i++) { await window.__hpTest.settled(); await new Promise(done => setTimeout(done, 60)); }
    while (c._cameraTransition.active || c._modeTransitionBusy) await new Promise(done => setTimeout(done, 20));
    // A released orbit runs on for a moment by inertia.
    for (let was = '', still = 0; still < 6; await new Promise(done => setTimeout(done, 40))) {
      const now = window.__cam(); still = now === was ? still + 1 : 0; was = now;
    }
  };
  window.__cam = () => JSON.stringify([window.__card._view, window.__card._zoom, window.__card._plan3dHost?.freeCameraPose ?? null]);
  window.__idle = () => window.__card._pointers.size === 0 && !window.__card._suppressClick && !window.__card._panStart;
});
const settled = () => page.evaluate(() => window.__settled());
const cam = () => page.evaluate(() => window.__cam());
/** An empty place: neither a device nor a control under the cursor. */
const box = async () => {
  const b = await page.evaluate(() => { const r = window.__card._stageEl.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
  return { ...b, px: b.x + 12, py: b.y + b.h * .6 };
};
for (const projection of ['2D', '3D']) {
  await page.evaluate(on => window.__hpTest.setVolumetricView(on), projection === '3D');
  await settled();
  // Left past the edge, over the header, and a throw that leaves in one step.
  for (const [name, to, steps] of [['beside the card', b => [b.x - 120, b.py + 40], 12], ['over the header', b => [b.x + 60, b.y - 20], 12],
    ['outside the window', b => [-40, b.py], 12], ['in one jump', b => [b.x - 150, b.py], 1], ['a few pixels away', b => [b.x - 3, b.py], 5]]) {
    const b = await box();
    const from = name === 'a few pixels away' ? [b.x + 1, b.py] : [b.px, b.py];
    await page.mouse.move(...from); await page.mouse.down();
    await page.mouse.move(...to(b), { steps });
    await page.mouse.up(); await settled();
    const released = await cam();
    out[`${projection}, ${name}: the gesture is over`] = await page.evaluate(() => window.__idle());
    await page.mouse.move(b.x + b.w * .5, b.y + b.h * .5, { steps: 8 }); await settled();
    out[`${projection}, ${name}: the plan stays`] = released === await cam();
  }
  // The drag goes on while the button is held outside, and returning keeps it.
  await page.evaluate(() => { window.__card._fitView?.(); }); await settled();
  const b = await box(), start = await cam();
  await page.mouse.move(b.px, b.py); await page.mouse.down();
  await page.mouse.move(b.x - 60, b.py, { steps: 6 }); await settled(); const outside = await cam();
  await page.mouse.move(b.x + 200, b.py, { steps: 6 }); await settled(); const back = await cam();
  await page.mouse.up(); await settled();
  out[`${projection}: a held drag follows the cursor outside and back`] = start !== outside && outside !== back;
}
// The first click after such a drag reaches a device.
await page.evaluate(() => window.__hpTest.setVolumetricView(false)); await settled();
await page.evaluate(() => { const c = window.__card; c.renderRoot.querySelector('[data-hp="zoom-fit"]')?.click(); }); await settled();
const b = await box();
await page.mouse.move(b.px, b.py); await page.mouse.down(); await page.mouse.move(b.x - 120, b.py, { steps: 6 }); await page.mouse.up(); await settled();
const device = await page.evaluate(() => {
  const c = window.__card; window.__clicked = 0;
  for (const el of c.renderRoot.querySelectorAll('.dev')) {
    const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = c.renderRoot.elementFromPoint(x, y);
    if (!hit?.closest('.dev')) continue;
    const click = c._clickDevice; c._clickDevice = function (...args) { window.__clicked++; return click.apply(this, args); };
    return { x, y };
  }
});
await page.mouse.click(device.x, device.y); await settled();
out['the first click after it reaches the device'] = await page.evaluate(() => window.__clicked) === 1;
checkAll(out);
await finish(browser);
