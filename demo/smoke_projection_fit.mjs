// #1956: a whole plan stays whole when 2D and 3D change places, and a scale
// the user chose stays his. Each projection has a fit of its own.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1660, height: 900 });
const out = {};
for (const [motion, center] of [['no-preference', false], ['reduce', false], ['no-preference', true]]) {
  const name = `${motion}${center ? ', centred beside the summary' : ''}`;
  await page.emulateMedia({ reducedMotion: motion });
  Object.assign(out, await page.evaluate(async ({ motion, center, name }) => {
    const c = window.__card, t = window.__hpTest, rows = {};
    document.getElementById('host').style.width = '100%';
    const wait = async (ready, label) => {
      const end = performance.now() + 12000;
      while (!ready()) {
        if (performance.now() > end) throw Error(`${motion}: ${label}`);
        await new Promise(done => setTimeout(done, 25));
      }
      await t.settled();
    };
    const show = async target => {
      const button = c.renderRoot.querySelector('[data-hp="view-3d"]'), source = c._renderProjection;
      // Until the middle of the fade the outgoing projection is the only one:
      // asked at the start, where the end is measured, and after every frame.
      const early = [], prepare = c._modePresenter.prepare;
      c._modePresenter.prepare = function (...args) { early.push(c._effectiveProjection()); return prepare.apply(this, args); };
      button.click();
      for (const end = performance.now() + 1500; performance.now() < end && c._renderProjection === source;) {
        await new Promise(requestAnimationFrame);
        if (c._modeProjectionSource) early.push(c._renderProjection, c._effectiveProjection());
      }
      c._modePresenter.prepare = prepare;
      const smooth = motion !== 'reduce';
      rows[`${name}: the outgoing ${source} plan is left alone`] = (rows[`${name}: the outgoing ${source} plan is left alone`] ?? true)
        && (smooth ? early.length > 2 && early.every(projection => projection === source) : !early.length);
      await wait(() => c._renderProjection === target && !c._modeTransitionBusy && !button.disabled, target);
    };
    // What a person sees: the frame of the content against the painted box.
    const whole = () => {
      if (center) {
        const shown = c._screenReference?.camera.viewBox, unit = c._view.w / c._stageEl.clientWidth;
        return !!shown && ['x', 'y', 'w', 'h'].every(key => Math.abs(shown[key] - c._view[key]) <= unit)
          && !c._screenReferencePending && !c.renderRoot.querySelector('.zoombadge:not([hidden])');
      }
      const [x, y, w, h] = c._baseVb(), v = c._view, unit = v.w / c._stageEl.clientWidth;
      return v.x <= x + unit && v.y <= y + unit && v.x + v.w >= x + w - unit && v.y + v.h >= y + h - unit
        && Math.max(w / v.w, h / v.h) > .99 && Math.abs(c._zoom - 1) < .001 && !c.renderRoot.querySelector('.zoombadge:not([hidden])');
    };
    const pixels = () => c._stageEl.clientWidth / c._view.w;
    if (center && !c.planHost.capabilities.summary) throw Error('the fixture has no summary');
    await wait(() => c._reducedMotion === (motion === 'reduce'), 'motion');
    await t.setServerConfig(cfg => {
      for (const space of cfg.spaces) space.settings = { ...space.settings, show_borders: true };
      cfg.settings = { ...cfg.settings, center_summary: center };
      return cfg;
    });
    // As after opening the page in 3D: that projection had the first fit.
    await t.setVolumetricView(true);
    await wait(() => c._renderProjection === 'iso' && !c._modeTransitionBusy, 'start in 3D');
    c._zoomBySpace = {}; c._restoreZoom();
    await wait(() => whole(), 'the first fit in 3D');
    await show('flat');
    rows[`${name}: 3D to 2D stays whole`] = whole();
    await show('iso');
    rows[`${name}: 2D to 3D stays whole`] = whole();
    await show('flat');
    rows[`${name}: and back again`] = whole();
    c.renderRoot.querySelector('[data-hp="zoom-in"]').click();
    await wait(() => !c._cameraTransition.active && !whole(), 'zoom in');
    const chosen = pixels(), saved = c._zoomBySpace[c._space];
    await show('iso');
    rows[`${name}: a chosen scale is kept in 3D`] = Math.abs(pixels() / chosen - 1) < .001;
    await show('flat');
    rows[`${name}: and is the same in 2D`] = Math.abs(pixels() / chosen - 1) < .001 && Math.abs(c._zoomBySpace[c._space] - saved) < .001;
    c.renderRoot.querySelector('[data-hp="zoom-fit"]').click();
    await wait(() => !c._cameraTransition.active && whole(), 'fit');
    return rows;
  }, { motion, center, name }));
}
checkAll(out);
await finish(browser, out);
