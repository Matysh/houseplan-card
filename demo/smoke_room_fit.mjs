// #152: the browser-painted room owns a clean View tap and the shared camera
// fits its exact rendered geometry. This smoke is part of the pre-beta matrix;
// the implementation cycle itself remains typecheck + unit + build.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1000, height: 800 }, 1);

const out = await page.evaluate(async () => {
  const c = window.__card;
  const root = c.shadowRoot || c.renderRoot;
  const result = {};
  const config = {
    spaces: [{
      id: 'fit-floor', title: 'Fit floor', view_box: [0, 0, 1, 1],
      settings: { show_borders: true, show_names: true },
      partitions: [{ id: 'fit-wall', a: [0.1, 0.1], b: [0.9, 0.1], cm: 15 }],
      rooms: [
        { id: 'outer', name: 'Outer', area: 'fit_outer',
          poly: [[0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95]] },
        { id: 'room-a', name: 'Office', area: 'fit_office',
          poly: [[0.55, 0.15], [0.85, 0.15], [0.85, 0.45], [0.72, 0.45], [0.72, 0.35], [0.55, 0.35]] },
      ],
    }],
    markers: [], settings: { filter_seeded: true },
  };
  // #896: GET documents are detached. Publish the seed so both this card and
  // the later cold kiosk accept the same saved floor, not a private alias.
  await window.__hpTest.setServerConfig(config);
  await window.__hpTest.switchSpace('fit-floor');
  await window.__hpTest.setMode('view');

  const waitCamera = async () => {
    const started = performance.now();
    while (c._cameraTransition?.active) {
      if (performance.now() - started > 1200) throw new Error('room camera did not settle');
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    await c.updateComplete;
  };
  const viewPose = () => ({ zoom: c._zoom, viewBox: { ...c._view } });
  const samePose = (a, b) => Math.abs(a.zoom - b.zoom) < 1e-8
    && ['x', 'y', 'w', 'h'].every(key => Math.abs(a.viewBox[key] - b.viewBox[key]) < 1e-8);
  const waitMs = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));
  const waitRoomDecision = () => waitMs(370);
  const pointer = (target, type, id, x = 500, y = 300, extra = {}) =>
    target.dispatchEvent(new PointerEvent(type, {
      bubbles: true, composed: true, cancelable: true, pointerId: id,
      pointerType: 'mouse', isPrimary: true, button: 0,
      buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
      clientX: x, clientY: y, ...extra,
    }));
  const roomNode = () => root.querySelector('[data-hp="room"][data-id="room-a"]');
  const room = () => c._spaceModel().rooms.find((item) => item.id === 'room-a');
  const margins = () => {
    const bounds = c._roomFitBounds(room(), c._spaceModel());
    const view = c._view;
    return {
      left: (bounds.x - view.x) / view.w,
      right: (view.x + view.w - bounds.x - bounds.w) / view.w,
      top: (bounds.y - view.y) / view.h,
      bottom: (view.y + view.h - bounds.y - bounds.h) / view.h,
    };
  };

  // #896: the cold boot grace can still resize the stage on the first input
  // (_bootSoftCancel). It is independent from room-tap arbitration: observe
  // its real completion before measuring the unchanged 120/250ms tap window.
  const readyStarted = performance.now();
  while (c._bootSoft || c._booting || c._bootFading || c._refitRaf) {
    if (performance.now() - readyStarted > 5000) throw new Error('room fixture boot/layout did not settle');
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  await c.updateComplete;
  await waitCamera();
  localStorage.setItem('houseplan_card_zoom_v1', JSON.stringify({ 'fit-floor': 1 }));
  const beforeDelayedRoomFit = JSON.stringify({ zoom: c._zoom, view: c._view });
  pointer(roomNode(), 'pointerdown', 15201);
  pointer(roomNode(), 'pointerup', 15201);
  result.singleRoomTapWaitsForSecondTap = !c._cameraTransition?.active
    && c._roomFocus === null
    && JSON.stringify({ zoom: c._zoom, view: c._view }) === beforeDelayedRoomFit;
  await waitMs(120);
  result.singleRoomTapStillWaitsInsideWindow = !c._cameraTransition?.active
    && c._roomFocus === null
    && JSON.stringify({ zoom: c._zoom, view: c._view }) === beforeDelayedRoomFit;
  await waitMs(250);
  const tweenStarted = c._cameraTransition?.active === true;
  const syncFrames = [];
  if (tweenStarted) {
    // The fast path normally updates the presented camera without a Lit render.
    // Force reconciliation before the first animation frame, while the tween is
    // known to be active. Unrelated state may legitimately do the same, and HTML
    // overlays must still consume the presented viewBox.
    c.requestUpdate();
    await c.updateComplete;
    const activeView = c._view;
    const activeLabel = root.querySelector('.roomlabel[data-id="room-a"]');
    const activeSvg = root.querySelector('.plan-svg') || root.querySelector('.zoomwrap > svg');
    // #713: the 2.5D floor is the Flat plane — a label anchor is its scene point.
    const position = [c._labelPos(room(), 'fit-floor').x, c._labelPos(room(), 'fit-floor').y];
    const expectedLeft = ((position[0] - activeView.x) / activeView.w) * 100;
    const expectedTop = ((position[1] - activeView.y) / activeView.h) * 100;
    const matrix = activeSvg?.getScreenCTM();
    const paintedPosition = matrix && new DOMPoint(...position).matrixTransform(matrix);
    const labelRect = activeLabel?.getBoundingClientRect();
    const stageRect = root.querySelector('.stage')?.getBoundingClientRect();
    syncFrames.push(!!paintedPosition && !!labelRect && !!stageRect
      && Math.abs(paintedPosition.x - (stageRect.left + stageRect.width * expectedLeft / 100)) < 1
      && Math.abs(paintedPosition.y - (stageRect.top + stageRect.height * expectedTop / 100)) < 1
      && Math.abs(labelRect.left + labelRect.width / 2
        - paintedPosition.x) < 1
      && Math.abs(labelRect.top + labelRect.height / 2
        - paintedPosition.y) < 1);
  }
  result.svgAndHtmlShareTweenFrames = tweenStarted
    && syncFrames.length === 1 && syncFrames.every(Boolean);
  await waitCamera();
  const flatMargins = margins();
  result.cleanRoomTapFits = Object.values(flatMargins).every((value) => value >= 0.099);
  result.oneFlatAxisUsesTenPercent = Math.min(...Object.values(flatMargins)) <= 0.102;
  result.roomIntentIsSessionOnly = c._roomFocus?.roomId === 'room-a'
    && JSON.parse(localStorage.getItem('houseplan_card_zoom_v1'))['fit-floor'] === 1;

  const settled = JSON.stringify(c._view);
  pointer(roomNode(), 'pointerdown', 15202);
  pointer(roomNode(), 'pointerup', 15202);
  await waitRoomDecision();
  await waitCamera();
  result.repeatedFitIsNoOp = !c._cameraTransition.active && JSON.stringify(c._view) === settled;

  const roomLabel = root.querySelector('.roomlabel[data-id="room-a"]');
  const label = roomLabel?.querySelector('.rlfit[role="button"]') || roomLabel;
  result.labelIsKeyboardAction = label?.getAttribute('role') === 'button'
    && label?.getAttribute('tabindex') === '0'
    && /Office/.test(label?.getAttribute('aria-label') || '');
  c._resetZoom(); await waitCamera();
  label.focus();
  label.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
  await waitCamera();
  result.keyboardUsesSameCommand = c._roomFocus?.roomId === 'room-a'
    && (root.activeElement === label || document.activeElement === label);

  const editorLabelsArePassive = [];
  for (const mode of ['devices', 'decor']) {
    c._mode = mode;
    c.requestUpdate();
    await c.updateComplete;
    const editorLabel = root.querySelector('.roomlabel[data-id="room-a"]');
    editorLabelsArePassive.push(editorLabel
      && !editorLabel.hasAttribute('role')
      && !editorLabel.hasAttribute('tabindex')
      && !editorLabel.hasAttribute('aria-label'));
  }
  result.editorsDoNotExposeRoomAction = editorLabelsArePassive.every(Boolean);
  c._mode = 'view';
  c.requestUpdate();
  await c.updateComplete;

  c._resetZoom(); await waitCamera();
  c._clearRoomFocus(true);
  const currentLabel = root.querySelector('.roomlabel[data-id="room-a"]');
  const ownerProbe = document.createElement('span');
  ownerProbe.setAttribute('role', 'button');
  ownerProbe.dataset.roomFitBlock = 'smoke-action';
  currentLabel.append(ownerProbe);
  pointer(ownerProbe, 'pointerdown', 15203);
  pointer(ownerProbe, 'pointerup', 15203);
  await c.updateComplete;
  result.commonInteractiveOwnerSuppressesRoomFit = c._roomPointer === null
    && c._roomFocus === null;
  const areaLink = currentLabel.querySelector('.rlgo');
  const beforeLink = JSON.stringify(c._view);
  pointer(areaLink, 'pointerdown', 15204);
  pointer(areaLink, 'pointerup', 15204);
  await c.updateComplete;
  result.areaLinkSuppressesRoomFit = JSON.stringify(c._view) === beforeLink
    && c._roomPointer === null && c._roomFocus === null;

  c._clearRoomFocus(true);
  pointer(roomNode(), 'pointerdown', 152041);
  pointer(roomNode(), 'pointerup', 152041);
  pointer(ownerProbe, 'pointerdown', 152042);
  pointer(ownerProbe, 'pointerup', 152042);
  await waitRoomDecision();
  result.interactiveSecondTapCancelsPendingRoomFit = c._roomFocus === null
    && !c._cameraTransition.active;

  c._clearRoomFocus(true);
  pointer(roomNode(), 'pointerdown', 152043);
  pointer(roomNode(), 'pointerup', 152043);
  c._clearRoomFocus(true);
  await waitRoomDecision();
  result.lifecycleCleanupCancelsPendingRoomFit = c._roomFocus === null
    && !c._cameraTransition.active;

  const stage = root.querySelector('.stage');
  const base = c._baseVb();
  const moveAway = async () => {
    c._clearRoomFocus(true);
    c._applyView(2, base[0] + base[2] * 0.65, base[1] + base[3] * 0.4);
    await c.updateComplete;
  };
  await moveAway();
  c._fitAll('fit');
  await waitCamera();
  const toolbarTarget = JSON.stringify({ zoom: c._zoom, view: c._view });

  await moveAway();
  c._showFar = false;
  c._frame = null;
  c._roomFocus = { spaceId: 'fit-floor', roomId: 'outer' };
  const beforeFirstTap = JSON.stringify({ zoom: c._zoom, view: c._view });
  let firstTapUpdates = 0;
  const requestUpdate = c.requestUpdate;
  c.requestUpdate = (...args) => { firstTapUpdates++; return requestUpdate.apply(c, args); };
  pointer(stage, 'pointerdown', 44901, 400, 500);
  pointer(stage, 'pointerup', 44901, 401, 500);
  c.requestUpdate = requestUpdate;
  result.firstBackgroundTapIsPassive = firstTapUpdates === 0
    && JSON.stringify({ zoom: c._zoom, view: c._view }) === beforeFirstTap;
  pointer(stage, 'pointerdown', 44902, 650, 500);
  pointer(stage, 'pointerup', 44902, 651, 500);
  result.normalViewUsesDoubleTapReason = c._cameraTransition.state?.reason === 'double-tap';
  await waitCamera();
  result.normalViewDoubleClickMatchesFitAll = c._showFar === true && c._roomFocus === null
    && JSON.stringify({ zoom: c._zoom, view: c._view }) === toolbarTarget;

  await moveAway();
  pointer(stage, 'pointerdown', 44903, 400, 500, { pointerType: 'touch' });
  pointer(stage, 'pointerup', 44903, 400, 500, { pointerType: 'touch' });
  pointer(stage, 'pointerdown', 44904, 500, 500, { pointerType: 'pen' });
  pointer(stage, 'pointerup', 44904, 500, 500, { pointerType: 'pen' });
  result.mixedModalitiesDoNotPair = c._zoom === 2 && !c._cameraTransition.active;
  pointer(stage, 'pointerdown', 44905, 550, 500, { pointerType: 'pen' });
  pointer(stage, 'pointerup', 44905, 550, 500, { pointerType: 'pen' });
  await waitCamera();
  result.penPairUsesSameFitAll = JSON.stringify({ zoom: c._zoom, view: c._view }) === toolbarTarget;

  await moveAway();
  pointer(stage, 'pointerdown', 44906, 400, 500, { pointerType: 'touch' });
  pointer(stage, 'pointerup', 44906, 400, 500, { pointerType: 'touch' });
  pointer(stage, 'pointerdown', 44907, 400, 500, { pointerType: 'touch' });
  pointer(stage, 'pointercancel', 44907, 400, 500, { pointerType: 'touch' });
  pointer(stage, 'pointerdown', 44908, 400, 500, { pointerType: 'touch' });
  pointer(stage, 'pointerup', 44908, 400, 500, { pointerType: 'touch' });
  result.cancelDisarmsThePreviousTap = c._zoom === 2 && !c._cameraTransition.active;

  pointer(roomNode(), 'pointerdown', 15205, 500, 300);
  pointer(roomNode(), 'pointermove', 15205, 520, 300);
  pointer(roomNode(), 'pointerup', 15205, 520, 300);
  await c.updateComplete;
  result.panCancelsRoomIntent = c._roomFocus === null && c._roomPointer === null;

  pointer(roomNode(), 'pointerdown', 15206, 500, 300);
  pointer(roomNode(), 'pointerup', 15206, 500, 300);
  await waitRoomDecision();
  await waitCamera();
  c.style.width = '760px';
  c._lastValidStageSize = [1000, c._stageEl.clientHeight];
  c._refitView();
  await new Promise((resolve) => setTimeout(resolve, 80));
  await c.updateComplete;
  const resizedMargins = margins();
  result.resizeRefitsAtomically = c._roomFocus?.roomId === 'room-a'
    && Object.values(resizedMargins).every((value) => value >= 0.099);

  c.style.width = '1000px';
  await new Promise((resolve) => setTimeout(resolve, 100));
  c._clearRoomFocus(true);
  await window.__hpHarnessProjection(c, 'iso');
  await window.__hpEnsureHarnessIsoRuntime(c);
  const isoDeadline = performance.now() + 5000;
  while (!c._plan3dHost?.canvas.hasAttribute('data-hp-plan-3d-ready') || !c._plan3dHost.viewport.painted) {
    if (performance.now() > isoDeadline) throw new Error('section fixture never painted 3D');
    await new Promise(requestAnimationFrame);
  }
  const host = c._plan3dHost;
  const { camera } = host.viewport.painted;
  const canvas = host.canvas.getBoundingClientRect();
  const height = c._plan3dPresentation.sectionHeight;
  // Authored points inside room-a at the visible wall section. Avoid label
  // controls so this tap exercises the spatial room query and its real DOM path.
  const roomTap = [[820, 210], [590, 190], [800, 390]].map(([x, y]) => {
    // The unversioned scene above is on the historical 5 cm basis.
    const point = camera.position.clone().set(x * 5, height, y * 5).project(camera);
    const clientX = canvas.left + (point.x + 1) * canvas.width / 2;
    const clientY = canvas.top + (1 - point.y) * canvas.height / 2;
    return { clientX, clientY, target: root.elementFromPoint(clientX, clientY) };
  }).find(({ target }) => target?.closest('.stage') && !target.closest('.roomlabel,.rlfit,.opening,.dev,button'));
  if (!roomTap) throw new Error('no visible surface point inside the fixture room');
  pointer(roomTap.target, 'pointerdown', 15207, roomTap.clientX, roomTap.clientY);
  pointer(roomTap.target, 'pointerup', 15207, roomTap.clientX, roomTap.clientY);
  await waitRoomDecision();
  await waitCamera();
  const isoMargins = margins();
  result.isoUsesProjectedBounds = c._effectiveProjection() === 'iso' && !host.freeCamera
    && c._roomFocus?.roomId === 'room-a'
    && Object.values(isoMargins).every((value) => value >= 0.099)
    && (c._zoom === 8 || Math.min(...Object.values(isoMargins)) <= 0.102);

  const presetBeforeFit = viewPose();
  for (const id of [16880, 16881, 16882, 16883]) {
    pointer(c._stageEl, 'pointerdown', id, 15, 500);
    pointer(c._stageEl, 'pointerup', id, 15, 500);
    if (id % 2 === 1) await waitCamera();
    if (id === 16881) result.presetDoubleFitChangesCamera = !samePose(viewPose(), presetBeforeFit);
  }
  result.presetRepeatReturnsPreviousZoomAndCenter = samePose(viewPose(), presetBeforeFit) && !host.freeCamera;

  const kiosk = document.createElement('houseplan-card');
  kiosk.setConfig({ type: 'custom:houseplan-card', kiosk: true, cycle: 0 });
  kiosk.hass = c.hass;
  kiosk.style.cssText = 'position:fixed;inset:0;width:900px;height:700px;z-index:99';
  document.body.appendChild(kiosk);
  await new Promise((resolve) => setTimeout(resolve, 450));
  kiosk.hass = { ...c.hass };
  await kiosk.updateComplete;
  const kioskRoot = kiosk.shadowRoot || kiosk.renderRoot;
  // The cold kiosk loads its own saved floor; a loaded machine needs longer.
  const kioskStarted = performance.now();
  while (!kioskRoot.querySelector('[data-hp="room"][data-id="room-a"]')
    || kiosk._bootSoft || kiosk._booting || kiosk._bootFading || kiosk._refitRaf || kiosk._cameraTransition.active) {
    if (performance.now() - kioskStarted > 15000) throw new Error('cold kiosk did not load the saved floor');
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  const kioskRoom = kioskRoot.querySelector('[data-hp="room"][data-id="room-a"]');
  const kioskPointer = (target, type, id) => target.dispatchEvent(new PointerEvent(type, {
    bubbles: true, composed: true, cancelable: true, pointerId: id,
    pointerType: 'touch', isPrimary: true, button: 0,
    buttons: type === 'pointerdown' ? 1 : 0, clientX: 450, clientY: 300,
  }));
  kioskPointer(kioskRoom, 'pointerdown', 15208);
  kioskPointer(kioskRoom, 'pointerup', 15208);
  const kioskSingleWaits = kiosk._roomFocus === null && !kiosk._cameraTransition.active;
  await waitRoomDecision();
  while (kiosk._cameraTransition.active) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  result.kioskSingleRoomTapFitsAfterDelay = kioskSingleWaits
    && kiosk._roomFocus?.roomId === 'room-a';

  kiosk._clearRoomFocus(true);
  kiosk._applyView(2);
  const beforeKioskPair = JSON.stringify({ zoom: kiosk._zoom, view: kiosk._view });
  kioskPointer(kioskRoom, 'pointerdown', 15209);
  kioskPointer(kioskRoom, 'pointerup', 15209);
  const kioskRoomPairHasNoIntermediateMotion = !kiosk._cameraTransition.active
    && JSON.stringify({ zoom: kiosk._zoom, view: kiosk._view }) === beforeKioskPair;
  kioskPointer(kiosk._stageEl, 'pointerdown', 15210);
  kioskPointer(kiosk._stageEl, 'pointerup', 15210);
  result.kioskRoomThenBackgroundUsesDoubleFit = kioskRoomPairHasNoIntermediateMotion
    && kiosk._cameraTransition.state?.reason === 'double-tap'
    && kiosk._roomFocus === null;
  while (kiosk._cameraTransition.active) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  kiosk._clearRoomFocus(true);
  kiosk._applyView(2);
  for (const id of [15211, 15212]) {
    kioskPointer(kiosk._stageEl, 'pointerdown', id);
    kioskPointer(kiosk._stageEl, 'pointerup', id);
  }
  const resetStarted = performance.now();
  while (kiosk._cameraTransition.active && performance.now() - resetStarted < 1200) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }
  result.kioskBackgroundDoubleTapStillResets = Math.abs(kiosk._zoom - 1) < 1e-9;
  for (const id of [15213, 15214]) {
    kioskPointer(kiosk._stageEl, 'pointerdown', id);
    kioskPointer(kiosk._stageEl, 'pointerup', id);
  }
  result.kioskRepeatKeepsFit = kiosk._zoom === 1 && !kiosk._cameraTransition.active;
  kiosk.remove();

  return result;
});

// #1687, #1688: native input fits and restores the camera in each mode.
const editors = await launch({ width: 1180, height: 900 }, 1, [], { hasTouch: true },
  undefined, undefined, '/demo.html?large-coordinate-fixture');
try {
  const editorPage = editors.page;
  const settled = () => editorPage.waitForFunction(() => {
    const card = window.__card;
    return !card._modeTransitionBusy && !card._cameraTransition.active
      && !card._bootSoft && !card._booting && !card._refitRaf;
  });
  const point = () => editorPage.evaluate(() => {
    const card = window.__card, stage = card._stageEl, rect = stage.getBoundingClientRect();
    const svg = card.renderRoot.querySelector('svg.plan-svg');
    const targets = new Set();
    for (const fx of [.04, .20, .40, .60, .80, .96]) {
      for (const fy of [.90, .75, .60, .45, .30, .15]) {
        const x = Math.round(rect.left + rect.width * fx), y = Math.round(rect.top + rect.height * fy);
        const target = card.renderRoot.elementFromPoint(x, y);
        if (target === svg || target === stage || target?.matches('.zoomwrap,.hp-backdrop,.room-hit,[data-hp="room"]')) return { x, y };
        if (target) targets.add(target.tagName + ':' + target.getAttribute('class'));
      }
    }
    throw new Error(`editor fixture has no free space in ${card._mode}: ${[...targets].join(', ')}`);
  });
  const camera = () => editorPage.evaluate(() => {
    const card = window.__card;
    return { zoom: card._zoom, view: { ...card._view }, mode: card._mode,
      room: card._roomFocus, rev: card._cfgRev, layout: card._layoutRev };
  });
  const zoomIn = () => editorPage.evaluate(async () => {
    const card = window.__card;
    const box = card._view;
    card._applyView(2, box.x + box.w * .62, box.y + box.h * .40);
    card.requestUpdate();
    await card.updateComplete;
  });
  const sameView = (a, b) => a.zoom === b.zoom && a.mode === b.mode
    && a.room === b.room && a.rev === b.rev && a.layout === b.layout
    && ['x', 'y', 'w', 'h'].every(key => Math.abs(a.view[key] - b.view[key]) < 1e-8);
  const double = async input => {
    const p = await point();
    if (input === 'mouse') await editorPage.mouse.dblclick(p.x, p.y);
    else {
      await editorPage.touchscreen.tap(p.x, p.y);
      await editorPage.touchscreen.tap(p.x, p.y);
    }
    await settled();
  };
  for (const mode of ['view', 'plan', 'devices', 'decor']) {
    await editorPage.evaluate(async mode => {
      await window.__hpTest.setMode(mode);
      if (mode === 'plan' || mode === 'decor') await window.__hpTest.setTool('select');
      await window.__hpTest.settled();
    }, mode);
    await settled();
    await editorPage.evaluate(() => window.__card._fitAll());
    await settled();
    const fit = await camera();
    out[`${mode}FixtureIsInMode`] = fit.mode === mode && fit.zoom === 1;
    for (const input of ['mouse', 'touch']) {
      await zoomIn();
      const before = await camera();
      await double(input);
      const actual = await camera();
      out[`${mode}-${input}FitMatchesCommand`] = sameView(actual, fit) || JSON.stringify({ actual, fit });
      await double(input);
      const restored = await camera();
      out[`${mode}-${input}RepeatRestoresZoomAndCenter`] = sameView(restored, before)
        || JSON.stringify({ restored, before });
    }
    if (mode === 'view') {
      const hostSpace = await editorPage.evaluate(() => {
        const card = window.__card;
        return { current: card._space, other: card._model.find(item => item.id !== card._space)?.id };
      });
      const invalidations = {
        wheel: async () => {
          const p = await point();
          await editorPage.mouse.move(p.x, p.y);
          await editorPage.mouse.wheel(0, -100);
        },
        pan: async () => {
          const p = await point();
          await editorPage.mouse.move(p.x, p.y);
          await editorPage.mouse.down();
          await editorPage.mouse.move(p.x + 55, p.y - 20);
          await editorPage.mouse.up();
        },
        fitButton: () => editorPage.locator('[data-hp="zoom-fit"]').evaluate(button => button.click()),
        spaceChange: async () => {
          if (!hostSpace.other) throw new Error('test needs a second space');
          await editorPage.evaluate(id => window.__hpTest.switchSpace(id), hostSpace.other);
        },
      };
      for (const [action, invalidate] of Object.entries(invalidations)) {
        await zoomIn();
        await double('mouse');
        const armed = await editorPage.evaluate(() => !!window.__card._doubleFitReturn);
        await invalidate();
        await settled();
        out[`clearReturnOn-${action}`] = armed && await editorPage.evaluate(() => !window.__card._doubleFitReturn);
      }
      await editorPage.evaluate(id => window.__hpTest.switchSpace(id), hostSpace.current);
    }
    if (mode === 'plan') {
      await editorPage.evaluate(() => window.__hpTest.setTool('draw'));
      await zoomIn();
      const drawing = await point();
      await editorPage.mouse.dblclick(drawing.x, drawing.y);
      await settled();
      out.editorDrawKeepsThePointerPair = await editorPage.evaluate(() => {
        const card = window.__card;
        return card._tool === 'draw' && card._path.length > 0 && card._zoom === 2;
      });
      await editorPage.evaluate(() => window.__hpTest.setTool('select'));
    }
  }

  await zoomIn();
  const p = await point();
  await editorPage.mouse.click(p.x, p.y);
  await editorPage.mouse.move(p.x, p.y);
  await editorPage.mouse.down();
  await editorPage.mouse.move(p.x + 55, p.y - 20);
  await editorPage.mouse.up();
  await settled();
  out.editorPanDoesNotPairWithTap = (await camera()).zoom === 2;

} finally {
  await editors.browser.close();
}

await finish(browser, checkAll(out));
