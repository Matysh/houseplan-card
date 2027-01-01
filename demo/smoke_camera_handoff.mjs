// #2078-#2082: a plan nobody has moved stays whole, and a camera the user chose
// is kept, whatever editor or floor the plan passes through.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1400, height: 900 });
const out = {};
// One part or one kind of motion can be run alone: `… paint2d reduce`.
const args = process.argv.slice(2), motions = ['no-preference', 'reduce'];
const only = args.find(arg => !motions.includes(arg));
for (const motion of motions.filter(value => !args.some(arg => motions.includes(arg)) || args.includes(value))) {
  await page.emulateMedia({ reducedMotion: motion });
  Object.assign(out, await page.evaluate(async ({ motion, only }) => {
    const c = window.__card, t = window.__hpTest, rows = {}, host = document.getElementById('host');
    host.style.width = '100%';
    const wait = async (ready, label) => {
      const end = performance.now() + 12000;
      while (!ready()) {
        if (performance.now() > end) throw Error(`${motion}: ${label} ${JSON.stringify({ rows, mode: c._mode, session: c._editorSessions.id, projection: c._renderProjection, busy: c._modeTransitionBusy })}`);
        await new Promise(done => setTimeout(done, 20));
      }
    };
    const pixels = () => c._stageEl.clientWidth / c._viewOr(c._baseVb()).w;
    const camera = () => { const at = c._logicalViewCenter(); return { ...at, pixels: pixels() }; };
    const same = (a, b) => Math.abs(a.pixels / b.pixels - 1) < .002 && Math.hypot(a.x - b.x, a.y - b.y) * b.pixels < 2;
    const fits = () => {
      const fit = c._fittedViewport(c._stageEl.clientWidth, c._stageEl.clientHeight);
      return same(camera(), { x: fit.centerX, y: fit.centerY, pixels: fit.pixelsPerUnit });
    };
    const settled = async () => { await wait(() => !c._modeTransitionBusy && !c._cameraTransition.active, 'motion'); await t.settled(); await new Promise(done => setTimeout(done, 120)); await t.settled(); };
    const at = async (mode, projection) => {
      await wait(() => (mode === 'paint' ? c._editorSessions.id === 'paint' && c._mode === 'view' : c._mode === mode && !c._editorSessions.id)
        && c._renderProjection === projection, `${mode} ${projection}`);
      await settled();
    };
    const flat = async on => { await t.setVolumetricView(!on); await at('view', on ? 'flat' : 'iso'); };
    const tab = async (mode, projection = mode === 'paint' ? 'iso' : 'flat') => {
      c.renderRoot.querySelector(`[data-mode="${mode}"]`).click(); await at(mode, projection);
    };
    const closePaint = async () => {
      const close = () => c.renderRoot.querySelector('[data-mode="paint"] + .editor-close-slot [data-hp="editor-close"]');
      await wait(close, 'the Paint close button');
      close().click();
    };
    const resize = async width => {
      const before = c._stageEl.clientWidth; host.style.width = width;
      await wait(() => c._stageEl.clientWidth !== before, 'resize'); await settled();
    };
    const open = async () => { c._zoomBySpace = {}; c._restoreZoom(); await settled(); c.renderRoot.querySelector('[data-hp="zoom-fit"]').click(); await settled(); };
    const zoomIn = async () => {
      c.renderRoot.querySelector('[data-hp="zoom-in"]').click(); await settled();
      c._view = { ...c._view, x: c._view.x + 40 / pixels() }; c.requestUpdate(); await settled();
    };
    const row = (name, ok, more) => { rows[`${motion}: ${name}`] = ok; if (!ok && more) rows[`${motion}: ${name} (detail)`] = JSON.stringify(more); };
    const compare = (name, was) => row(name, same(camera(), was), { was, now: camera(), zoom: c._zoom });
    const whole = name => row(name, fits(), { now: camera(), fit: c._fittedViewport(c._stageEl.clientWidth, c._stageEl.clientHeight), zoom: c._zoom });
    await t.setServerConfig(cfg => { for (const s of cfg.spaces) s.settings = { ...s.settings, show_borders: true }; return cfg; });
    const parts = {
      async paint2d() {
        await flat(true);
        for (const chosen of [false, true]) {
          const kind = chosen ? 'chosen' : 'whole';
          await open(); if (chosen) await zoomIn();
          const was = camera();
          await tab('paint');
          if (chosen) compare(`#2078 ${kind}: paint opens on the same place`, was); else whole(`#2078 ${kind}: paint opens whole`);
          c.renderRoot.querySelector('[data-mode="paint"]').click(); await at('paint', 'iso');
          await closePaint(); await at('view', 'flat');
          if (chosen) compare(`#2078 ${kind}: 2D after paint`, was); else whole(`#2078 ${kind}: 2D after paint`);
          for (const mode of ['plan', 'decor', 'devices']) {
            await tab('paint'); await tab(mode);
            if (chosen) compare(`#2078 ${kind}: ${mode} after paint`, was); else whole(`#2078 ${kind}: ${mode} after paint`);
            c._setMode('view'); await at('view', 'flat');
            if (chosen) compare(`#2078 ${kind}: 2D after ${mode}`, was); else whole(`#2078 ${kind}: 2D after ${mode}`);
          }
          await tab('paint'); await resize('1200px');
          if (!chosen) whole(`#2078 ${kind}: paint after a resize`);
          await closePaint(); await at('view', 'flat');
          if (chosen) compare(`#2078 ${kind}: 2D after a resize in paint`, was); else whole(`#2078 ${kind}: 2D after a resize in paint`);
          await resize('100%');
        }
        // Paint opened again before the way back has reached its middle.
        const press = mode => c.renderRoot.querySelector(`[data-mode="${mode}"]`).click();
        for (const chosen of [true, false]) for (const [way, leave] of [['closed', 'paint'], ['left for plan', 'plan']]) for (const delay of [0, 60, 250]) {
          await flat(true); await open(); if (chosen) await zoomIn();
          const was = camera(), name = `#2078 ${chosen ? 'chosen' : 'whole'}: ${way} and opened again after ${delay} ms`;
          await tab('paint');
          if (leave === 'paint') await closePaint(); else press(leave);
          await new Promise(done => setTimeout(done, delay)); press('paint');
          await at('paint', 'iso');
          if (chosen) compare(`${name}, paint`, was); else whole(`${name}, paint`);
          await closePaint(); await at('view', 'flat');
          if (chosen) compare(`${name}, 2D`, was); else whole(`${name}, 2D`);
        }
        for (const chosen of [true, false]) for (const delay of [0, 60, 250, 420]) {
          await flat(true); await open(); if (chosen) await zoomIn();
          const was = camera(), name = `#2078 ${chosen ? 'chosen' : 'whole'}: opened and closed after ${delay} ms`;
          press('paint'); await wait(() => c._editorSessions.id === 'paint', name); await new Promise(done => setTimeout(done, delay)); await closePaint();
          await at('view', 'flat');
          if (chosen) compare(name, was); else whole(name);
        }
      },
      async editors() {
        for (const on of [true, false]) {
          const base = on ? '2D' : '3D';
          await flat(on);
          for (const mode of ['plan', 'decor', 'devices']) {
            await open(); await tab(mode); await zoomIn();
            const was = camera();
            await tab('paint'); compare(`#2079 ${base}: paint keeps the camera chosen in ${mode}`, was);
            await closePaint(); await at('view', on ? 'flat' : 'iso');
            await open(); await tab(mode); await resize('1200px');
            await tab('paint'); whole(`#2079 ${base}: paint after a resize in ${mode}`);
            await closePaint(); await at('view', on ? 'flat' : 'iso'); whole(`#2079 ${base}: view after paint and a resize in ${mode}`);
            await resize('100%');
          }
        }
      },
      async floors() {
        const create = async (from, during) => {
          const spaces = c._serverCfg.spaces.length;
          c._openSpaceDialog('create');
          await wait(() => c._spaceDialog, `the dialog of a new floor from ${from}`);
          c._spaceDialog = { ...c._spaceDialog, title: `${from} ${spaces}`, source: 'draw' };
          await t.settled();
          const save = c.renderRoot.querySelector('hp-dialog[data-kind="space"] [data-hp="dialog-confirm"]');
          save.click();
          if (during) { await wait(() => c._mode === 'plan', 'the plan of the new floor'); host.style.width = '1200px'; }
          await wait(() => c._serverCfg.spaces.length === spaces + 1 && !c._spaceDialog, 'the new floor');
          await at('plan', 'flat');
        };
        const first = c._space;
        // An unsaved colour is settled before the dialog of a new floor opens.
        await flat(true); await tab('paint');
        c._haSurfaceFinishApi = 2; // the stand's server does not announce it
        const paint = c._editorSessions.session.editor;
        paint.pick({ kind: 'floor', id: c._spaceModel().rooms[0].id });
        paint.set(paint.target.sections[0], { material: 'paint', color: '#336699' });
        c._openSpaceDialog('create'); await settled();
        row('#2080: unsaved paint holds a new floor', paint.dirty && !!paint.pending && !c._spaceDialog, { dirty: paint.dirty, pending: !!paint.pending, dialog: !!c._spaceDialog, target: paint.target?.sections?.length });
        const discardPaint = () => c.renderRoot.querySelector('hp-dialog[data-paint-unsaved] [data-hp="paint-discard"]');
        await wait(discardPaint, 'the unsaved Paint dialog');
        discardPaint().click();
        await wait(() => c._spaceDialog, 'the dialog after the answer');
        row('#2080: the dialog follows the answer', c._editorSessions.id === 'paint' && !paint.dirty);
        c._spaceDialog = null; await settled();
        const home = async () => { c._setMode('view'); c._pickSpace(first); await wait(() => c._space === first, 'home'); };
        for (const from of ['2D', '3D', 'paint']) for (const during of [false, true]) {
          await home(); await flat(from !== '3D'); await open();
          if (from === 'paint') await tab('paint');
          const name = `${from === 'paint' ? '#2080' : '#2081'}: a new floor from ${from}${during ? ' with a resize' : ''}`;
          await create(from, during);
          row(`${name} opens one editor`, !c._editorSessions.id && c.renderRoot.querySelectorAll('.modetab.active').length === 1
            && !c.renderRoot.querySelector('[data-hp="paint-panel"]'));
          const shown = camera(), fit = c._fittedViewport(c._stageEl.clientWidth, c._stageEl.clientHeight);
          row(`${name} is centred and whole`, Math.hypot(shown.x - fit.centerX, shown.y - fit.centerY) * shown.pixels < 2
            && shown.pixels / fit.pixelsPerUnit < 1.08 && shown.pixels / fit.pixelsPerUnit > .98, { shown, fit });
          host.style.width = '100%'; await settled();
        }
      },
      async pendingView() {
        await flat(true); await open(); await tab('plan');
        const before = camera(), ensure = c._ensureFloorPreparation;
        let deferred = 0;
        // An edit can invalidate geometry before View measures its toolbar.
        // During that gap there is no cached fit for the edited revision.
        c._ensureFloorPreparation = function () {
          if (this._mode === 'view') { deferred++; return false; }
          return ensure.call(this);
        };
        try {
          c._setMode('view');
          // Wait for the handoff, not for input in the intentionally inert floor.
          await wait(() => c._mode === 'view' && c._renderProjection === 'flat' && !c._modeTransitionBusy, 'held View handoff');
          const held = camera();
          const ratio = held.pixels / before.pixels;
          row('#2116: no fit to the temporary square', deferred > 0 && ratio > .9 && ratio < 1.1,
            { before, held, ratio });
        } finally {
          c._ensureFloorPreparation = ensure;
          c.requestUpdate(); await settled();
        }
        whole('#2116: fitted after readiness');
      },
      async window() {
        // The stage changes its size at some moment of the way into an editor.
        const box = () => { const g = c._frameOf(); const v = c._viewOr(c._baseVb()); return { v, base: c._baseVb(), g }; };
        for (const on of [true, false]) for (const mode of ['plan', 'decor', 'devices', 'paint']) for (const delay of motion === 'reduce' ? [0, 200] : [0, 60, 200, 420]) {
          await flat(on); await open();
          const cut = () => {
            const size = [c._stageEl.clientWidth, c._stageEl.clientHeight], fit = c._fittedViewport(...size), now = camera();
            return now.pixels / fit.pixelsPerUnit > 1.08 || Math.hypot(now.x - fit.centerX, now.y - fit.centerY) * now.pixels > 3;
          };
          const name = `#2082: ${on ? '2D' : '3D'}, resized ${delay} ms into ${mode}`;
          c.renderRoot.querySelector(`[data-mode="${mode}"]`).click();
          await new Promise(done => setTimeout(done, delay)); host.style.width = '1100px'; host.style.height = '700px';
          await at(mode, mode === 'paint' ? 'iso' : 'flat');
          row(`${name}, is whole in the editor`, !cut(), { zoom: c._zoom, ...box() });
          c._setMode('view'); await at('view', on ? 'flat' : 'iso');
          row(`${name}, and after it`, !cut(), { zoom: c._zoom, ...box() });
          host.style.width = '100%'; host.style.height = ''; await settled();
        }
      },
    };
    // Every part starts from View on the first floor, whatever the previous one left open.
    const first = c._space;
    for (const [name, run] of Object.entries(parts)) if (!only || only === name) {
      await run();
      c._setMode('view'); c._pickSpace(first);
      await wait(() => c._mode === 'view' && c._space === first && !c._editorSessions.id, `the end of ${name}`); await settled();
    }
    return rows;
  }, { motion, only }));
}
checkAll(out);
await finish(browser);
