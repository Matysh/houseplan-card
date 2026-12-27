import { check } from '../serve.mjs';
import { currentGraphFixture } from './graph-fixture.mjs';
import { DOUBLE_FIT_WINDOW_MS } from '../../test-build/room-fit.js';

export async function checkEditorPanelMotion(page, reducedMotion) {
  await page.emulateMedia({ reducedMotion });
  const name = label => reducedMotion + ': ' + label;
  const card = page.locator('houseplan-card');
  const stage = card.locator('.stage');
  const tray = card.locator('.editor-secondary-host.open .editor-secondary');
  const toast = card.locator('[data-hp="toast"]');
  const badge = stage.locator('.zoombadge');
  const animationEnabled = reducedMotion === 'no-preference';
  const left = [[.5,.5],[1.8,.5],[1.8,2.4],[.5,2.4]];
  const right = [[1.8,.5],[3.3,.5],[3.3,2.4],[1.8,2.4]];
  const edgePairs = [left, right].flatMap(poly => poly.map((a, i) => [a, poly[(i + 1) % poly.length]]));
  const walls = [...new Map(edgePairs.map(pair => [JSON.stringify([...pair].sort()), pair])).values()]
    .map(([a,b], i) => ({ id:'wall-'+i, a, b, cm:15 }));
  const rooms = ['room-a', 'room-b'];
  const fixture = currentGraphFixture({ spaces: [{
    id:'motion', title:'Panel motion', view_box:[0,0,4,3.2], coordinate_version:1, cell_cm:1,
    rooms:rooms.map((id,i)=>({id,name:id,poly:[left,right][i]})), wall_segments:walls,
  }], markers:[], settings:{} });
  await card.evaluate(async (c, data) => {
    await window.__hpTest.setMode('view');
    await window.__hpTest.setServerConfig(data);
    await window.__hpTest.switchSpace('motion');
    await window.__hpTest.setMode('plan');
    await window.__hpTest.setTool('select');
    c._resetZoom();
    await window.__hpTest.settled();
  }, fixture);
  const select = id => card.evaluate(async (c, room) => {
    c._editorRuntime.properties.selectRoom(room);
    await c.updateComplete;
  }, id);
  const cameraSettled = () => page.waitForFunction(() => {
    const c = window.__card;
    return !c._cameraTransition.active && !c._modeTransitionBusy && !c._refitRaf && !c._pendingRefitSize;
  });
  const zoom = async target => {
    await card.evaluate((c, target) => {
      if (target === 100) c._resetZoom();
      else c._zoomAt(c._stageEl.clientWidth / 2, c._stageEl.clientHeight / 2, target / 100);
    }, target);
    await page.waitForFunction(target => {
      const c = window.__card, badge = c.renderRoot.querySelector('.zoombadge');
      return target === 100 ? badge.hidden : !badge.hidden && badge.textContent.trim() === target + '%';
    }, target);
    await cameraSettled();
  };
  const settlePanel = () => card.evaluate(async c => {
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    await window.__hpTest.settled();
    // An exit schedules a render, then positions the existing notification.
    // Wait for that second animation as well as the one that retired the tray.
    for (let pass = 0; pass < 3; pass += 1) {
      await frame();
      const elements = c.renderRoot.querySelectorAll('.editor-secondary, .zoombadge, [data-hp="toast"]');
      const finite = [...elements].flatMap(element => element.getAnimations({ subtree: true }))
        .filter(motion => motion.effect?.getComputedTiming().endTime < Infinity);
      await Promise.all(finite.map(motion => motion.finished.catch(() => undefined)));
    }
  });
  const currentRoom = () => card.evaluate(c => c._editorRuntime.properties.roomSelection?.id);
  const measure = () => tray.evaluate(panel => {
    const bounds = selector => {
      const box = panel.querySelector(selector).getBoundingClientRect();
      return { x: box.x, right: box.right, y: box.y, bottom:box.bottom };
    };
    const box = panel.getBoundingClientRect();
    const split = bounds('[data-action="room-split"]');
    const merge = bounds('[data-action="room-merge"]');
    const readout = panel.querySelector('.editor-zoom');
    return { box:{x:box.x,right:box.right,y:box.y,bottom:box.bottom}, split, merge,
      zoom: bounds('.editor-zoom'), text: readout.textContent, hidden: readout.getAttribute('aria-hidden'),
      delete: bounds('[data-action="room-delete"]'), settings: bounds('[data-action="room-settings"]') };
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  const docked = card.locator('ha-card[data-hp-properties-wide] > .hp-properties');
  await docked.waitFor();
  await cameraSettled();
  await zoom(145);
  check(name('wide Properties leave the zoom in the corner'), [await docked.isVisible(), await badge.isVisible()], [true, true]);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await settlePanel();
    await zoom(100);
    await select(rooms[0]);
    await settlePanel();
    const at100 = await measure();
    await zoom(145);
    await settlePanel();
    const at145 = await measure();
    const centered = ({box, split, merge}) => Math.abs(split.x + merge.right - box.x - box.right) <= 2;
    check(name('room ' + width + ': one readout at the left of the first row'), [
      at145.text, at145.zoom.x < at145.settings.x, at145.zoom.y < at145.settings.bottom,
      at145.zoom.bottom > at145.settings.y, await badge.isVisible(),
    ], ['145%', true, true, true, false]);
    check(name('room ' + width + ': delete at the right of the first row'), [
      at145.delete.right >= at145.box.right - 9, Math.abs(at145.delete.y - at145.settings.y) <= 1,
      at145.split.y >= at145.delete.bottom, centered(at145),
    ], [true, true, true, true]);
    await zoom(100);
    await settlePanel();
    const reset = await measure();
    check(name('room ' + width + ': zoom disappears without moving the lower row'), [
      at100.hidden, reset.hidden, centered(reset), Math.abs(reset.split.y - at145.split.y) <= 1,
      Math.abs(reset.box.bottom - at145.box.bottom) <= 1, Math.abs(reset.split.x - at100.split.x) <= 1,
    ], ['true', 'true', true, true, true, true]);
    await card.evaluate(async c => { c._editorRuntime.properties.clear(); await c.updateComplete; });
    await settlePanel();
  }

  await page.setViewportSize({ width: 390, height: 760 });
  await settlePanel();
  await cameraSettled();
  await select(rooms[0]);
  await zoom(145);
  await settlePanel();
  // Retain the old button even if the exit finishes before the next browser
  // command. It must not be able to act on a different room.
  const old = await tray.locator('[data-action="room-delete"]').elementHandle();
  await card.evaluate(c => {
    const lower = c.renderRoot.querySelector('.editor-secondary-host.open .editor-secondary');
    const witness = { lower, animation: null, observer: null };
    witness.observer = new MutationObserver(() => {
      if (!lower.inert) return;
      witness.animation = lower.getAnimations().find(motion => motion.effect?.getKeyframes().some(frame => frame.translate?.endsWith(' 6px')));
      witness.animation?.pause();
    });
    witness.observer.observe(lower, { attributes: true, attributeFilter: ['inert'] });
    window.__editorExitWitness = witness;
  });
  let previousEmptyClick = 0;
  const clickEmpty = async () => {
    // These are separate click sequences. Pairs inside the fit gesture
    // window belong to the independently tested double-click command.
    const wait = previousEmptyClick + DOUBLE_FIT_WINDOW_MS + 20 - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    const rect = await stage.boundingBox();
    await page.mouse.click(rect.x + 14, rect.y + 16);
    previousEmptyClick = Date.now();
    await card.evaluate(c => c.updateComplete);
  };
  const captureExit = () => card.evaluate(c => {
    const { lower, animation, observer } = window.__editorExitWitness;
    observer.disconnect();
    const active = lower.isConnected && lower.inert && !!animation;
    return { active, stillShowing: !!c.renderRoot.querySelector('.editor-secondary-host.open') };
  });
  await clickEmpty();
  check(name('empty canvas clears selection'), !await currentRoom());
  const leaving = await captureExit();
  check(name('exit is inert while moving, immediate when reduced'), leaving,
    { active: animationEnabled, stillShowing: animationEnabled });
  await old.evaluate(button => button.click());
  check(name('the disappearing delete cannot open a dialog'), await card.locator('hp-dialog').count(), 0);

  // Reopen while the exit animation is deliberately paused. The new room
  // must be interactive and any command captured in the old panel retired.
  await select(rooms[1]);
  await old.evaluate(button => button.click());
  check(name('new target interrupts the old exit'), [await currentRoom(), await tray.getAttribute('inert')], [rooms[1], null]);
  check(name('retired delete cannot affect the new selection'), await card.locator('hp-dialog').count(), 0);
  await clickEmpty();
  await settlePanel();
  check(name('corner readout returns after deselection'), [
    await badge.isVisible(), await badge.textContent().then(text => text.trim()), await tray.count(),
  ], [true, '145%', 0]);

  const notice = text => card.evaluate((c, message) => {
    c._showToast(message, 'test.editor.panels');
    return c._toastTimer;
  }, text);
  const placement = async () => {
    await settlePanel();
    const tip = await toast.boundingBox();
    const active = card.locator('.hp-properties[data-compact], .editor-secondary-host.open .editor-secondary');
    const panel = await active.count() ? await active.first().boundingBox() : null;
    return { bottom: tip?.y + tip?.height, panelTop: panel?.y };
  };
  const sameToast = async (label, before, timer, text) => {
    const result = await before.evaluate(el => ({
      current: el === window.__card.renderRoot.querySelector('[data-hp="toast"]'),
      timer: window.__card._toastTimer,
      text: el.textContent.trim(),
    }));
    check(name(label), result, { current: true, timer, text });
  };
  const underPanel = ({bottom, panelTop}) => Math.abs(panelTop - bottom - 10) <= 1;

  const timer = await notice('Before selection');
  const first = await toast.elementHandle();
  const corner = await placement();
  await select(rooms[0]);
  check(name('existing notice moves only when motion is enabled'), await toast.evaluate(async el => {
    await new Promise(resolve => requestAnimationFrame(resolve));
    return el.getAnimations().some(animation => animation.effect?.getKeyframes().some(frame => frame.transform?.startsWith('translate(-50%,')));
  }), animationEnabled);
  const lifted = await placement();
  check(name('existing notification lifts above the new panel'), underPanel(lifted) && lifted.bottom < corner.bottom);
  await sameToast('lifting keeps the original node, text and timeout', first, timer, 'Before selection');

  const edge = await card.evaluate(c => c._spaceModel().wall_segments[0].id);
  const openContourProperties = async () => {
    await card.evaluate(async (c, id) => {
      c._editorRuntime.selectEditorTarget({kind:'contour', id, label:id});
      await c.updateComplete;
    }, edge);
    await tray.locator('[data-action="contour-properties"]').click();
  };
  await openContourProperties();
  const taller = await placement();
  const compact = card.locator('.hp-properties[data-compact]');
  const compactOwner = card.locator('ha-card[data-hp-compact-properties]');
  check(name('compact Properties take over the stage zoom readout'),
    [await compact.locator('.editor-zoom').textContent(), await badge.isVisible(), await tray.count(),
      await compactOwner.count()], ['145%', false, 0, 1]);
  check(name('notification follows a taller properties sheet'), underPanel(taller) && taller.bottom < lifted.bottom);
  await sameToast('resizing keeps the original notice', first, timer, 'Before selection');
  await card.locator('[data-action="properties-close"]').click();
  await settlePanel();
  await clickEmpty();
  const restored = await placement();
  check(name('closing returns the notice to its original position'), Math.round(restored.bottom), Math.round(corner.bottom));
  await sameToast('closing keeps the original notice', first, timer, 'Before selection');

  await openContourProperties();
  const closing = await card.evaluate(async c => {
    c._editorRuntime.properties.retireSelection();
    await c.updateComplete;
    const root = c.renderRoot;
    const sheet = root.querySelector('.hp-properties[data-compact]');
    const corner = root.querySelector('.zoombadge');
    return [!!sheet, !!sheet?.inert, !!root.querySelector('ha-card[data-hp-compact-properties]'),
      !corner.hidden && getComputedStyle(corner).display !== 'none'];
  });
  check(name('the same zoom owner follows the compact panel exit'), closing,
    animationEnabled ? [true, true, true, false] : [false, false, false, true]);
  await page.waitForFunction(() => !window.__card.renderRoot.querySelector('.hp-properties[data-compact]'));
  check(name('corner zoom returns after the compact panel is gone'),
    [await compactOwner.count(), await badge.isVisible()], [0, true]);

  await select(rooms[0]);
  const afterTimer = await notice('After selection');
  const second = await toast.elementHandle();
  check(name('new notification starts above the visible panel'), underPanel(await placement()));
  await sameToast('new notice retains its own lifetime', second, afterTimer, 'After selection');
  await clickEmpty();
  await settlePanel();
  await card.evaluate(async () => {
    delete window.__editorExitWitness;
    await window.__hpTest.setMode('view');
  });
  await settlePanel();
  await cameraSettled();
  await zoom(156);
  check(name('View keeps its corner readout after the editor has loaded'),
    [await badge.isVisible(), await badge.textContent().then(text => text.trim()), await compact.count(),
      await compactOwner.count()], [true, '156%', 0, 0]);
}
