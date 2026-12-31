/** #2123, #2126: a kiosk dashboard card follows a screen profile, and the profile can
 * lock the camera. Real touch, wheel and mouse input on the actual card. */
import { launch, checkAll, finish } from './serve.mjs';
const { page, browser } = await launch({ width: 1000, height: 700 }, 1, [], { hasTouch: true },
  undefined, undefined, '/demo.html?external-screens=1');
const out = {};
try {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Both screen-wide options are written by the profile constructor.
  Object.assign(out, await page.evaluate(async () => {
    const card = window.__card, root = card.renderRoot, sleep = ms => new Promise(done => setTimeout(done, ms));
    const until = async probe => { for (let i = 0; i < 300; i++) { const value = probe(); if (value) return value; await sleep(20); } throw Error('timeout: ' + probe); };
    const view = { rotation: 0, zoom: 1, summary: 'hide', center_summary: false, icon_scale: null, font_scale: null };
    const config = structuredClone(card._serverCfg);
    const [a, b] = config.spaces;
    config.settings = { ...config.settings, volumetric_view: false, external_screens: { version: 3, next_id: 2, screens: [
      { id: 1, space: null, cycle: 0, idle: 0, default_view: view,
        space_views: { [a.id]: { ...view, zoom: 1.5 }, [b.id]: { ...view, zoom: .8 } } }] } };
    const rev = window.__pushServerConfig(config);
    await until(() => card._cfgRev === rev);
    await until(() => root.querySelector('[data-hp="settings"]')).then(button => button.click());
    await until(() => root.querySelector('[data-hp="external-screen-edit"]')).then(button => button.click());
    const box = await until(() => root.querySelector('#screen-lock-camera'));
    const before = box.checked;
    box.click(); await card.updateComplete;
    const shadows = await until(() => root.querySelector('#screen-reduced-shadows'));
    const shadowsBefore = shadows.checked;
    shadows.click(); await card.updateComplete;
    root.querySelector('[data-hp="external-screen-ok"]').click(); await card.updateComplete;
    const draft = card._settingsDialog.externalScreens.screens[0];
    card._settingsDialog = null; await card.updateComplete;
    return { constructorSavesTheLock: !before && draft.lock_camera === true,
      constructorSavesReducedShadows: !shadowsBefore && draft.reduced_shadows === true };
  }));
  const install = () => page.evaluate(() => {
    window.__setProfile = patch => {
      const config = structuredClone(window.__profileConfig ?? window.__card._serverCfg);
      const row = config.settings.external_screens.screens[0];
      Object.assign(row, patch.row);
      if (patch.view) for (const view of [row.default_view, ...Object.values(row.space_views)]) Object.assign(view, patch.view);
      for (const space of config.spaces) space.settings = { ...space.settings, show_borders: true };
      window.__profileConfig = config;
      return window.__pushServerConfig(config);
    };
    window.__mountCard = config => {
      const host = document.getElementById('host');
      host.style.cssText = 'width:100%;margin:0;padding:0';
      const dashboard = document.createElement('hui-masonry-view'), card = document.createElement('houseplan-card');
      card.hass = window.__mkHass();
      card.setConfig({ type: 'custom:houseplan-card', kiosk: true, ...config });
      dashboard.cards = [card]; dashboard.append(card); host.replaceChildren(dashboard);
      window.__c = card;
    };
  });
  await install();
  await page.evaluate(() => { window.__setProfile({ row: { lock_camera: true } }); window.__mountCard({ screen_profile: 1 }); });
  const ready = () => page.waitForFunction(() => {
    const c = window.__c;
    return c._loadOk && !c._booting && c._continuity.state === 'steady' && !c._floorPreparation?.pending
      && !c._slide && !c._modeTransitionBusy && !c._cameraTransition.active && c._renderProjection === c._desiredProjection
      && !c.renderRoot.querySelector('[data-hp-floor-cache="pending"]')
      && (c._hasScreenProfile ? c._screenAtReference : !!c._view);
  }, null, { timeout: 20000 });
  const camera = () => page.evaluate(() => JSON.stringify([window.__c._space, window.__c._zoom, window.__c._view,
    !!window.__c._plan3dHost?.freeCamera]));
  const percent = () => page.evaluate(() => window.__c._zoomBadge.percent);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const settle = () => page.waitForTimeout(450);
  const drag = async (from, dx, dy) => {
    await touch('touchStart', [from]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[from[0] + dx * i / 8, from[1] + dy * i / 8]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []); await settle();
  };
  const pinch = async () => {
    await touch('touchStart', [[450, 350], [530, 350]]);
    for (let i = 1; i <= 8; i++) { await touch('touchMove', [[450 - i * 12, 350], [530 + i * 12, 350]]); await page.waitForTimeout(16); }
    await touch('touchEnd', []); await settle();
  };
  /** A point inside a room that no device, label or lock owns. */
  const roomPoint = () => page.evaluate(() => {
    const c = window.__c, stage = c._stageEl.getBoundingClientRect();
    for (let y = stage.top + 80; y < stage.bottom - 60; y += 23) for (let x = stage.left + 90; x < stage.right - 90; x += 23) {
      const hit = c.renderRoot.elementFromPoint(x, y);
      const path = []; for (let node = hit; node; node = node.parentNode) path.push(node);
      const owner = c._planGestureOwner({ composedPath: () => path, target: hit, clientX: x, clientY: y });
      if (owner?.kind === 'room') return [x, y];
    }
    throw Error('no free room point');
  });
  const tap = async point => { await touch('touchStart', [point]); await touch('touchEnd', []); };
  const gestures = async () => {
    const moved = {}, start = await camera();
    const step = async (name, run) => { const before = await camera(); await run(); moved[name] = await camera() !== before; };
    await step('pinch', pinch);
    await step('drag', () => drag([500, 350], 120, 90));
    await step('wheel', async () => { await page.mouse.move(500, 350); await page.mouse.wheel(0, -300); await settle(); });
    await step('mouseDrag', async () => {
      await page.mouse.move(500, 350); await page.mouse.down(); await page.mouse.move(600, 420, { steps: 6 }); await page.mouse.up(); await settle();
    });
    return { moved, start, end: await camera() };
  };

  await ready();
  out.cardOpensAtTheProfileZoom = await percent() === 150;
  const locked = await gestures();
  out.lockedGesturesLeaveTheCamera = locked.start === locked.end && !Object.values(locked.moved).some(Boolean);
  const point = await roomPoint();
  await tap(point); await settle();
  out.lockedRoomTapLeavesTheCamera = await camera() === locked.start;
  await tap(point); await page.waitForTimeout(80); await tap(point); await settle();
  out.lockedDoubleTapLeavesTheCamera = await camera() === locked.start;
  const device = await page.evaluate(() => {
    const c = window.__c, stage = c._stageEl.getBoundingClientRect();
    for (const node of c.renderRoot.querySelectorAll('.dev[data-id]')) {
      const box = node.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2;
      if (x < stage.left + 60 || x > stage.right - 60 || y < stage.top + 60 || y > stage.bottom - 60) continue;
      if (c.renderRoot.elementFromPoint(x, y)?.closest('.dev') === node) return { id: node.dataset.id, point: [x, y] };
    }
    throw Error('no visible device');
  });
  await page.evaluate(() => {
    const c = window.__c, original = c._clickDevice; window.__tapped = [];
    c._clickDevice = function (event, item) { window.__tapped.push(item?.id); return original.call(this, event, item); };
    c.requestUpdate();
  });
  await tap(device.point); await settle();
  out.lockedDeviceStillTakesTheTap = await page.evaluate(id => window.__tapped.includes(id), device.id);
  await page.evaluate(async () => { const c = window.__c; c._closeInfoCard(); c._cancelDangerConfirm(); await c.updateComplete; });
  await ready();
  const floor = await page.evaluate(() => window.__c._space);
  await drag([980, 350], -250, 4); await ready();
  out.lockedSwipeSwitchesTheFloor = await page.evaluate(id => window.__c._space !== id, floor) && await percent() === 80;
  out.lockedCardSavesNoViewport = await page.evaluate(() => !Object.keys(localStorage).some(key => key.startsWith('houseplan_card_viewport')));

  // Profile edits reach the painted card. The lock also undoes an earlier zoom.
  await page.evaluate(() => window.__setProfile({ row: { lock_camera: false } }));
  await page.waitForFunction(() => !window.__c._cameraLocked); await ready();
  const free = await gestures();
  out.unlockedGesturesMoveTheCamera = Object.values(free.moved).every(Boolean);
  // #2125: a double tap goes back to the profile zoom, after a pinch and out of a room.
  const doubleTap = async () => { const at = await roomPoint(); await tap(at); await page.waitForTimeout(80); await tap(at); await settle(); await ready(); };
  await doubleTap();
  out.doubleTapReturnsToTheProfileZoom = await percent() === 80;
  await tap(await roomPoint()); await page.waitForTimeout(400); await settle();
  const inRoom = await percent();
  await doubleTap();
  out.doubleTapLeavesARoomForTheProfileZoom = inRoom !== 80 && await percent() === 80;
  out.doubleTapSavesNoViewport = await page.evaluate(() => !Object.keys(localStorage).some(key => key.startsWith('houseplan_card_viewport')));
  await pinch();
  await page.evaluate(() => window.__setProfile({ row: { lock_camera: true } }));
  await page.waitForFunction(() => window.__c._cameraLocked); await ready();
  out.lockReturnsToTheProfileView = await percent() === 80;

  // 3D: orbit starts a free camera, so the lock has to stop it before that.
  await page.evaluate(() => window.__setProfile({ row: {}, view: { view: 'iso' } }));
  await page.waitForFunction(() => window.__c._renderProjection === 'iso' && !!window.__c._navigation3d, null, { timeout: 25000 }); await ready();
  out.lockedProjectionChangeKeepsTheProfileZoom = await page.evaluate(() => window.__c._screenAtReference);
  const shadowHost = await page.evaluateHandle(() => window.__c._plan3dHost);
  await page.evaluate(() => window.__setProfile({ row: { reduced_shadows: true } }));
  await page.waitForFunction(host => host === window.__c._plan3dHost && Array.isArray(host.world.pointShadowIds), shadowHost);
  await page.evaluate(() => window.__setProfile({ row: { reduced_shadows: false } }));
  await page.waitForFunction(host => host === window.__c._plan3dHost && host.world.pointShadowIds === undefined, shadowHost);
  await shadowHost.dispose();
  out.liveProfileSwitchesReducedShadows = true;
  await page.evaluate(() => window.__setProfile({ row: { lock_camera: false } }));
  await page.waitForFunction(() => !window.__c._cameraLocked); await ready();
  await drag([500, 350], 120, 40);
  out.unlocked3dOrbits = await page.evaluate(() => !!window.__c._plan3dHost.freeCamera);
  await page.evaluate(() => window.__setProfile({ row: { lock_camera: true } }));
  await page.waitForFunction(() => window.__c._cameraLocked && !window.__c._plan3dHost.freeCamera); await ready();
  const iso = await gestures();
  out.locked3dLeavesTheCamera = iso.start === iso.end && !Object.values(iso.moved).some(Boolean);

  // The card's own explicit options lead the profile; its number may be stale.
  const second = await page.evaluate(() => window.__c._model[1].id);
  await page.evaluate(floor => {
    window.__setProfile({ row: { cycle: 30 }, view: { view: 'flat', rotation: 180 } });
    window.__mountCard({ screen_profile: 1, floor, cycle: 0, plan_rotation: 90 });
  }, second);
  await ready();
  out.cardOptionsLeadTheProfile = await page.evaluate(id => window.__c._space === id && window.__c._rotation === 90
    && window.__c._kioskCycle === 0 && window.__c._cameraLocked, second);
  await page.evaluate(() => window.__mountCard({ screen_profile: 1 })); await ready();
  out.profileFillsTheRest = await page.evaluate(() => window.__c._rotation === 180 && window.__c._effectiveCycle === 30);
  await page.evaluate(() => window.__mountCard({ screen_profile: 99 })); await ready();
  await pinch();
  out.unknownProfileIsAnOrdinaryKiosk = await page.evaluate(() => !window.__c._hasScreenProfile && window.__c._zoom > 1.05);
  await page.evaluate(() => window.__mountCard({ screen_profile: 1, kiosk: false })); await ready();
  out.profileNeedsKiosk = await page.evaluate(() => !window.__c._hasScreenProfile && !window.__c._kiosk);

  // #2126: 100% equals the implicit default view, and the swipe still has to work.
  const spaces = () => page.evaluate(() => window.__cs.map(card => card._space));
  await page.evaluate(() => {
    localStorage.removeItem('houseplan_card_nav_v1');
    window.__setProfile({ row: { cycle: 0 }, view: { zoom: 1, rotation: 0, summary: 'hide' } });
    window.__mountCard({ screen_profile: 1 }); window.__cs = [window.__c];
    const other = document.createElement('houseplan-card'); other.hass = window.__mkHass();
    other.setConfig({ type: 'custom:houseplan-card', kiosk: true, screen_profile: 1 });
    window.__c.parentElement.append(other); window.__cs.push(other);
  });
  await ready();
  await page.waitForFunction(() => window.__cs[1]._loadOk && window.__cs[1]._screenAtReference);
  const opened = await spaces();
  await drag([980, 350], -250, 4); await ready();
  const swiped = await spaces();
  out.swipeWorksAtFullFit = await percent() === 100 && swiped[0] !== opened[0];
  // The first swipe saved a floor for this browser; the other card stays where it is.
  await page.evaluate(async () => { window.__cs[1].requestUpdate(); await window.__cs[1].updateComplete; });
  out.anotherCardKeepsItsFloor = opened[0] === opened[1] && (await spaces())[1] === opened[1];

  // #2126: a touch during the summary panel motion must not strand a locked plan.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => {
    window.__profileConfig.settings.summary_panel = { version: 1, title: 'Summary', show_on_mobile: true, blocks: [{
      id: 'b', title: 'State', visible: true, scope: { type: 'all' }, values: [{ id: 'v', label: 'Value', source: { type: 'entity', entity_id: 'sensor.none' } }] }] };
    window.__setProfile({ row: { lock_camera: true }, view: { summary: 'show', center_summary: true } });
    window.__mountCard({ screen_profile: 1 });
  });
  await ready();
  const beside = await camera();
  // Count the check only when the press really lands inside the short motion.
  await page.evaluate(() => {
    const c = window.__c, down = c._stagePointerDown; window.__pressedInMotion = null;
    c._stagePointerDown = function (event) { window.__pressedInMotion ??= c._cameraTransition.active; return down.call(this, event); };
    c.requestUpdate();
  });
  await page.evaluate(() => window.__setProfile({ row: {}, view: { summary: 'hide' } }));
  await page.waitForFunction(() => window.__c._cameraTransition.active, null, { polling: 'raf' });
  await tap([400, 350]);
  await page.waitForFunction(() => !window.__c._cameraTransition.active); await settle();
  out.lockedTouchFinishesTheSummaryMotion = await page.evaluate(() => window.__c._screenAtReference && window.__c._swipeZone)
    && await camera() !== beside;
  out.touchLandedInsideTheMotion = await page.evaluate(() => window.__pressedInMotion === true);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // #2126: the floor restored after a document reload is not up for selection again.
  for (const lock_camera of [false, true]) {
    await page.evaluate(lock => {
      localStorage.removeItem('houseplan_card_nav_v1');
      window.__setProfile({ row: { lock_camera: lock }, view: { zoom: 1, summary: 'hide', center_summary: false } });
      window.__mountCard({ screen_profile: 1 });
    }, lock_camera);
    await ready();
    const first = await page.evaluate(() => window.__c._space);
    await drag([980, 350], -250, 4); await ready();
    const shown = await page.evaluate(() => window.__c._space);
    const config = await page.evaluate(floor => {
      localStorage.setItem('houseplan_card_nav_v1', JSON.stringify({ space: floor }));
      return window.__profileConfig;
    }, first);
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => { setTimeout(() => window.__c._reloadDocument()); })]);
    await page.waitForFunction(() => window.__card?._loadOk);
    await install();
    await page.evaluate(value => {
      window.__profileConfig = value; window.__pushServerConfig(value); window.__mountCard({ screen_profile: 1 });
    }, config);
    await ready();
    await page.waitForFunction(() => window.__c._recoveryViewportTaken && !window.__c._recoveryViewport);
    await page.evaluate(async () => { window.__c.requestUpdate(); await window.__c.updateComplete; });
    out[lock_camera ? 'lockedReloadKeepsTheShownFloor' : 'reloadKeepsTheShownFloor'] = first !== shown
      && await page.evaluate(id => window.__c._space === id && window.__c._hasScreenProfile, shown);
  }

  // The dashboard editor lists the profiles and explains a missing one.
  Object.assign(out, await page.evaluate(async () => {
    const editor = await window.__c.constructor.getConfigElement();
    editor.hass = window.__mkHass(); editor.setConfig({ type: 'custom:houseplan-card', kiosk: true, screen_profile: 7 });
    document.body.append(editor);
    for (let i = 0; i < 200 && !(editor._screens && editor.renderRoot?.querySelector('.screen-profile-error')); i++) await new Promise(done => setTimeout(done, 20));
    const field = () => editor._schema.find(item => item.name === 'screen_profile');
    const values = field().selector.select.options.map(option => option.value).join(',');
    let saved; editor.addEventListener('config-changed', event => { saved = event.detail.config; });
    const change = value => editor._valueChanged(new CustomEvent('x', { detail: { value: { ...editor._formData, ...value } } }));
    change({ screen_profile: '1' }); const picked = saved.screen_profile;
    change({ screen_profile: '' }); const cleared = !('screen_profile' in saved);
    const result = { editorListsProfiles: values === ',1,7' && !field().disabled,
      editorWarnsAboutMissing: !!editor.renderRoot.querySelector('.screen-profile-error'), editorWritesNumber: picked === 1 && cleared };
    editor.setConfig({ type: 'custom:houseplan-card' });
    result.editorAsksForKiosk = field().disabled === true;
    editor.remove(); return result;
  }));
  if (process.env.HP_DEBUG) console.log(JSON.stringify({ locked, free, iso }, null, 1));
} catch (error) {
  console.error(error, await page.evaluate(() => { const c = window.__c; return c && { zoom: c._zoom, screen: c._externalScreen,
    space: c._space, state: c._continuity.state, reference: !!c._screenReference, at: c._screenAtReference, proj: c._renderProjection }; }));
  process.exitCode = 1;
}
checkAll(out); await finish(browser, out);
