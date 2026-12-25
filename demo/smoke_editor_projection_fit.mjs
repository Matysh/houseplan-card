// #2008: a plan that is whole in 3D is whole in every editor and whole again
// after it. A camera the user chose is carried over, and no scale nobody chose
// becomes a preference.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1224, height: 900 });
const out = {};
for (const [motion, center] of [['no-preference', false], ['reduce', false], ['no-preference', true], ['reduce', true]]) {
  const name = `${motion}${center ? ', centred beside the summary' : ''}`;
  await page.emulateMedia({ reducedMotion: motion });
  Object.assign(out, await page.evaluate(async ({ motion, center, name }) => {
    const c = window.__card, t = window.__hpTest, rows = {};
    document.getElementById('host').style.width = '100%';
    const wait = async (ready, label) => {
      const end = performance.now() + 12000;
      while (!ready()) {
        if (performance.now() > end) throw Error(`${name}: ${label} ${JSON.stringify({ rows: Object.entries(rows).filter(row => !row[1]), zoom: c._zoom, view: c._view, base: c._baseVb(), mode: c._mode, busy: c._modeTransitionBusy, move: c._cameraTransition.active })}`);
        await new Promise(done => setTimeout(done, 20));
      }
    };
    const arrive = async mode => {
      const projection = mode === 'view' ? 'iso' : 'flat';
      await wait(() => c._mode === mode && c._renderProjection === projection && !c._modeTransitionBusy, mode);
      await t.settled();
    };
    // The frame that ends the motion is already the one that stays.
    const settle = c._modePresenter.settle;
    let end = null, jumps = 0;
    c._modePresenter.settle = function (state) { end = state.to.viewport.pixelsPerUnit; return settle.call(this, state); };
    const go = async mode => {
      end = null; c._setMode(mode); await arrive(mode);
      if (end && Math.abs(end / pixels() - 1) > .002) jumps++;
    };
    const pixels = () => c._stageEl.clientWidth / c._view.w;
    // The painted box against the frame of the content, as a person sees it.
    const whole = () => {
      if (c._usesScreenCamera) {
        const shown = c._screenReference?.camera.viewBox, unit = 1 / pixels();
        return !!shown && !c._screenReferencePending
          && ['x', 'y', 'w', 'h'].every(key => Math.abs(shown[key] - c._view[key]) <= unit);
      }
      const [x, y, w, h] = c._baseVb(), v = c._view, unit = 1 / pixels();
      return v.x <= x + unit && v.y <= y + unit && v.x + v.w >= x + w - unit && v.y + v.h >= y + h - unit
        && Math.max(w / v.w, h / v.h) > .99;
    };
    const camera = () => { const at = c._logicalViewCenter(); return { ...at, pixels: pixels() }; };
    const same = (a, b) => Math.abs(a.pixels / b.pixels - 1) < .002
      && Math.hypot(a.x - b.x, a.y - b.y) * b.pixels < 2;
    const saved = () => c._zoomBySpace[c._space];

    if (center && !c.planHost.capabilities.summary) throw Error('the fixture has no summary');
    await wait(() => c._reducedMotion === (motion === 'reduce'), 'motion');
    await t.setServerConfig(cfg => {
      for (const space of cfg.spaces) space.settings = { ...space.settings, show_borders: true };
      cfg.settings = { ...cfg.settings, center_summary: center, summary_panel: {
        version: 1, title: 'Summary', show_on_mobile: true, blocks: [{
          id: 'state', title: 'State', visible: true, scope: { type: 'all' }, values: [
            { id: 'devices', label: 'Devices', source: { type: 'system', key: 'device_count' } },
          ],
        }],
      } };
      return cfg;
    });
    await t.setVolumetricView(true);
    await arrive('view');
    const open = async () => { c._zoomBySpace = {}; c._restoreZoom(); await t.settled(); await wait(() => whole() && !c._cameraTransition.active, 'the first fit in 3D'); };
    const toggle = center && c.renderRoot.querySelector('[data-hp="summary-toggle"]');
    if (toggle && !c._summary?.screenGeometry(false)?.panel) toggle.click();
    if (center) await wait(() => c._screenPanel && c._summary.screenGeometry(false)?.panel && !c._cameraTransition.active, 'the summary beside the plan');
    await open();
    // The camera moves aside with the summary: compare with where it stays.
    const home = camera(), homeZoom = c._zoom;
    // The two fits must differ here, or the check would pass by itself.
    const chosenByNobody = (near = .002) => saved() === undefined || Math.abs(saved() - homeZoom) < near;
    for (const mode of center ? ['decor'] : ['plan', 'devices', 'decor']) {
      await go(mode);
      rows[`${name}: a whole 3D plan is whole in ${mode}`] = whole();
      rows[`${name}: ${mode} has a fit of its own`] = !same(camera(), home);
      await go('view');
      rows[`${name}: and is whole in 3D after ${mode}`] = whole() && same(camera(), home);
      rows[`${name}: ${mode} leaves no chosen scale behind`] = chosenByNobody();
    }
    // Another editor has another toolbar and keeps the camera (docs/CANVAS.md).
    await go('decor'); await go('plan'); await go('devices'); await go('view');
    rows[`${name}: whole in 3D after a walk through the editors`] = whole() && chosenByNobody();
    // The mode changes again before the first change has finished.
    for (const delay of center ? [170] : [0, 60, 170]) {
      c._setMode('decor'); await new Promise(done => setTimeout(done, delay));
      c._setMode('plan'); await arrive('plan');
      rows[`${name}: whole in the editor chosen ${delay} ms after another`] = whole();
      c._setMode('view'); await new Promise(done => setTimeout(done, delay));
      c._setMode('decor'); await arrive('decor');
      rows[`${name}: whole in the editor reopened after ${delay} ms`] = whole();
      c._setMode('view'); await arrive('view');
      rows[`${name}: whole in 3D after the changes at ${delay} ms`] = whole() && chosenByNobody();
    }

    // Turning the 3D scene is a pose of its own: the editor shows the whole
    // plan, and the pose is there again afterwards.
    c.renderRoot.querySelector('[data-hp="zoom-in"]').click();
    await wait(() => c._plan3dHost?.freeCamera, 'the 3D camera'); await t.settled();
    const at = () => JSON.stringify(c._plan3dHost.freeCameraTarget), pose = at();
    await go('devices');
    rows[`${name}: whole in the editor after the 3D camera was moved`] = whole();
    await go('view');
    rows[`${name}: the 3D camera is where it was`] = !!c._plan3dHost.freeCamera && at() === pose;
    c.renderRoot.querySelector('[data-hp="zoom-fit"]').click(); await t.settled();

    // A scale the user chose on the flat plan stays, in and out.
    const flat = async on => {
      await t.setVolumetricView(!on);
      await wait(() => c._renderProjection === (on ? 'flat' : 'iso') && !c._modeTransitionBusy, on ? '2D' : '3D');
      await t.settled();
    };
    await flat(true);
    c.renderRoot.querySelector('[data-hp="zoom-in"]').click();
    await wait(() => !c._cameraTransition.active && !whole(), 'zoom in'); await t.settled();
    await flat(false);
    const chosen = camera();
    await go('decor');
    rows[`${name}: a chosen scale and centre are kept in the editor`] = same(camera(), chosen);
    await go('view');
    rows[`${name}: and are the same in 3D again`] = same(camera(), chosen);
    // So does a position at the scale of the fit.
    await open();
    c._view = { ...c._view, x: c._view.x + 60 / pixels() }; c.requestUpdate(); await t.settled();
    const moved = camera();
    await go('plan');
    rows[`${name}: a moved plan is not centred again`] = same(camera(), moved);
    await go('view');
    // Work in the editor is a choice too.
    await open(); await go('plan');
    c.renderRoot.querySelector('[data-hp="zoom-in"]').click();
    await wait(() => !c._cameraTransition.active && !whole(), 'zoom in the editor'); await t.settled();
    const worked = camera();
    await go('view');
    rows[`${name}: a scale chosen in the editor is kept in 3D`] = same(camera(), worked);
    // The window changes while the editor is open.
    await open();
    const host = document.getElementById('host'), width = c._stageEl.clientWidth;
    await go('plan');
    const before = c._stageEl.clientWidth;
    host.style.width = '1000px';
    await wait(() => c._stageEl.clientWidth < before - 100, 'the narrow stage'); await t.settled();
    rows[`${name}: whole in the editor after a resize`] = whole();
    await go('view');
    rows[`${name}: whole in 3D after a resize in the editor`] = whole() && chosenByNobody(.2);
    host.style.width = '100%';
    await wait(() => c._stageEl.clientWidth === width, 'the wide stage'); await t.settled();
    rows[`${name}: no change ends with a jump`] = jumps === 0;
    c._modePresenter.settle = settle;
    await open();
    return rows;
  }, { motion, center, name }));
}
checkAll(out);
await finish(browser, out);
