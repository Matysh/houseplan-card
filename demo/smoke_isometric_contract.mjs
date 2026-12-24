// #122/#160/#570 Stage 4 + #649: settings lifecycle, visual handoff and flat editor boundary.
import { launch, checkAll, finish } from './serve.mjs';
import { raisedIsoOverlaysReady } from './helpers/test-surface-ready.mjs';

const { page, browser } = await launch({ width: 1000, height: 850 }, 1, [], {}, undefined, undefined,
  '/demo.html?large-coordinate-fixture');
await page.exposeFunction('__isoClickOpeningLock', async () => {
  const lock=page.locator('houseplan-card .oplock[role="button"]');
  try { await lock.click({timeout:5000}); }
  catch (error) {
    const state=await lock.evaluate(node=>{
      const card=window.__card,host=card._plan3dHost;
      return { free:host?.free?.state(), content:host?.presentation?.content,
        lock:node.getBoundingClientRect().toJSON(), stage:host?.canvas.getBoundingClientRect().toJSON(), style:node.getAttribute('style') };
    });
    throw new Error(JSON.stringify(state),{ cause:error });
  }
});
await page.addScriptTag({ content: 'window.__hpRaisedIsoOverlaysReady=' + raisedIsoOverlaysReady.toString() });
const out = await page.evaluate(async () => {
  const card = window.__card;
  const root = () => card.renderRoot;
  const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const waitForModeTransition = async () => {
    const started = performance.now();
    while (card._modeTransitionBusy && performance.now() - started < 12_000) await frame();
    if (card._modeTransitionBusy) throw new Error(JSON.stringify({
      reason: 'mode transition did not settle', target: card._mode, actual: card._renderProjection,
      failure: card._spatial.failure?.phase, ready: !!root().querySelector('[data-hp-plan-3d-ready]'),
    }));
  };
  const isoRuntimeRequests = () => [...performance.getEntriesByType('resource')]
    .filter((entry) => /\/plan-3d-runtime-[^/]+\.js(?:$|\?)/.test(entry.name)).length;
  const ensureIsoRuntime = async () => {
    if (typeof card._ensureIsoSceneRuntime !== 'function'
        || !(await card._ensureIsoSceneRuntime())) {
      throw new Error('isometric smoke runtime did not load');
    }
    await window.__hpTest.settled();
    await frame();
  };
  const center = (element) => {
    const rect = element.getBoundingClientRect();
    return [rect.left + rect.width / 2, rect.top + rect.height / 2];
  };
  const inside = (outer, element, tolerance = 1) => {
    const a = outer.getBoundingClientRect(), b = element.getBoundingClientRect();
    return b.left >= a.left - tolerance && b.top >= a.top - tolerance
      && b.right <= a.right + tolerance && b.bottom <= a.bottom + tolerance;
  };
  const sceneToClient = (point) => {
    const svg = root().querySelector('.plan-svg[data-projection="iso"]');
    if (!svg) return [NaN, NaN];
    const rect = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal;
    const scale = Math.min(rect.width / vb.width, rect.height / vb.height);
    return [rect.left + (rect.width - vb.width * scale) / 2 + (point[0] - vb.x) * scale,
      rect.top + (rect.height - vb.height * scale) / 2 + (point[1] - vb.y) * scale];
  };
  const owns44 = (element) => {
    if (!element) return false;
    const rect = element.getBoundingClientRect(), c = center(element);
    const pseudo = getComputedStyle(element, '::before');
    const width = Math.max(rect.width, Number.parseFloat(pseudo.width) || 0);
    const height = Math.max(rect.height, Number.parseFloat(pseudo.height) || 0);
    if (width < 44 || height < 44) return false;
    return [[0, 0], [-21, 0], [21, 0], [0, -21], [0, 21]].every(([dx, dy]) => {
      const hit = root().elementFromPoint(c[0] + dx, c[1] + dy);
      return hit === element || !!hit && element.contains(hit);
    });
  };
  // #649: 2.5D is the installation-wide General settings switch.
  // The switch arrives as a server config push: re-bind the space the smoke edits.
  const rebind = () => { configSpace = card._serverCfg.spaces.find((space) => space.id === 'f1'); };
  const enable = async () => {
    await window.__hpTest.setVolumetricView(true);
    rebind();
    await ensureIsoRuntime();
    await frame();
  };
  const result = {};
  result.cleanProfileStartsOff = window.__hpAlpha === false
    && JSON.stringify(window.__hpLabs) === '[]'
    && !root().querySelector('[data-hp="projection-toggle"]')
    && ![...root().querySelector('.stage').classList]
      .some((name) => name.startsWith('projection-'));
  result.cleanAlphaOffSkipsIsoRuntimeRequest = isoRuntimeRequests() === 0;
  // #1513: a configuration from the retired experiment follows the ordinary 2.5D switch.
  await window.__hpTest.setServerConfig(config => ({
    ...config, settings: { ...config.settings, real_3d: true },
  }));
  await window.__hpTest.settled();
  result.legacySettingKeepsFlat = card._serverCfg.settings?.real_3d === true
    && !root().querySelector('[data-projection="iso"], [data-hp-plan-3d-ready]')
    && isoRuntimeRequests() === 0;
  let configSpace = card._serverCfg.spaces.find((space) => space.id === 'f1');
  configSpace.settings = {
    ...(configSpace.settings || {}), show_borders: true, show_names: true,
  };
  // The fixture uses the authored 12 m plan, not the current 240 cm
  // coordinate unit. Its wall axis is physically 144 cm from the origin.
  const y = 0.6;
  configSpace.partitions = [{
    id: 'iso-smoke-wall', a: [0.75, y], b: [4.25, y], cm: 15,
  }];
  configSpace.openings = [
    { id: 'iso-centred-door', type: 'door', x: 1.625, y, angle: 0, length: 0.4,
      lock: 'lock.front_door',
      host: { kind: 'partition', id: 'iso-smoke-wall', t: 0.25 } },
    { id: 'iso-flipped-window', type: 'window', x: 2.5, y, angle: 0, length: 0.4,
      flip_v: true, host: { kind: 'partition', id: 'iso-smoke-wall', t: 0.5 } },
    { id: 'iso-centred-gate', type: 'gate', x: 3.025, y, angle: 0, length: 0.4,
      flip_v: false, host: { kind: 'partition', id: 'iso-smoke-wall', t: 0.65 } },
    { id: 'iso-flipped-gate', type: 'gate', x: 3.725, y, angle: 0, length: 0.4,
      flip_v: true, host: { kind: 'partition', id: 'iso-smoke-wall', t: 0.85 } },
  ];
  card._cfgEpoch++;
  card.requestUpdate();
  await window.__hpTest.settled();
  // #649 AC11: the alpha switch no longer enables 2.5D and loads nothing.
  history.replaceState(null, '', '#space=f1&hp_alpha=1');
  dispatchEvent(new HashChangeEvent('hashchange'));
  await window.__hpTest.settled();
  await frame();
  result.alphaDoesNotEnableIso = window.__hpAlpha === true && JSON.stringify(window.__hpLabs) === '[]'
    && !root().querySelector('canvas[data-hp-plan-3d]') && isoRuntimeRequests() === 0;
  history.replaceState(null, '', '#space=f1&hp_alpha=0');
  dispatchEvent(new HashChangeEvent('hashchange'));
  await window.__hpTest.settled();
  await enable();
  result.settingLoadsIsoRuntimeOnce = isoRuntimeRequests() === 1;
  result.savedPreferenceUses3d = card._serverCfg.settings?.volumetric_view === true
    && !!root().querySelector('[data-projection="iso"]')
    && !!root().querySelector('canvas[data-hp-plan-3d]');
  const openingBases = card._isoSource()?.build().openings || [];
  const basis = (id) => openingBases.find((opening) => opening.id === id);
  const centredDoor = basis('iso-centred-door');
  const flippedWindow = basis('iso-flipped-window');
  const centredGate = basis('iso-centred-gate');
  const flippedGate = basis('iso-flipped-gate');
  const wallAxisY = 144 / 240 * 1000;
  const samePoint = (a, b) => !!a && !!b
    && Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
  const leavesUseSelectedFace = (opening) => !!opening
    && opening.leaves.every((leaf) => samePoint(
      leaf.hinge,
      leaf.leaf === 0 ? opening.face.selectedStart : opening.face.selectedEnd,
    ));
  result.isoDoorUsesSelectedHostFace = centredDoor?.leaves.length === 1
    && leavesUseSelectedFace(centredDoor)
    && Math.abs(centredDoor.leaves[0].hinge[1] - wallAxisY) > 1e-6;
  result.isoWindowFlipStaysCentred = flippedWindow?.leaves.length === 2
    && flippedWindow.leaves.every(
      (leaf) => Math.abs(leaf.hinge[1] - wallAxisY) < 1e-6,
    );
  result.isoGateFlipUsesSelectedHostFace = centredGate?.leaves.length === 2
    && leavesUseSelectedFace(centredGate)
    && flippedGate?.leaves.length === 2 && leavesUseSelectedFace(flippedGate)
    && Math.sign(centredGate.face.offset[1]) === -Math.sign(flippedGate.face.offset[1])
    && centredGate.leaves.every((leaf) => Math.abs(leaf.turnDeg) === 10)
    && flippedGate.leaves.every((leaf) => Math.abs(leaf.turnDeg) === 10);
  result.isoGateFlipReversesTurn = centredGate?.leaves[0]?.turnDeg
    === -flippedGate?.leaves[0]?.turnDeg;
  result.settingStored = card._serverCfg.settings?.volumetric_view === true;
  result.noCardToggle = !root().querySelector('[data-hp="projection-toggle"]');
  const device = root().querySelector('[data-hp="device"]');
  const roomLabel = root().querySelector('[data-hp="room-label"]');
  const openingLock = root().querySelector('.oplock');
  const stage = root().querySelector('.stage');
  const projectionRoot = root().querySelector('.plan-svg[data-projection="iso"]');
  const canvas = root().querySelector('canvas[data-hp-plan-3d]');
  const world = card._plan3dPresentation?.world;
  result.isoRendered = canvas?.width > 0 && canvas?.height > 0 && !!world?.physical.walls.length;
  result.sharedProjectionSnapshot = card._plan3dHost?.view === projectionRoot
    && card._plan3dHost?.canvas === canvas && Boolean(projectionRoot?.hasAttribute('viewBox'));
  result.onlyNativeScenePaint = root().querySelectorAll('canvas[data-hp-plan-3d]').length === 1
    && !root().querySelector('.iso-walls-svg,.iso-furniture-foreground,.iso-shadows-svg');
  const surfaces = [...world.physical.openingSurfaces, ...world.panels.flatMap(panel =>
    panel.surfaces.map(surface => ({ ...surface, id: panel.id })))];
  const hasOpeningSurface = (id, kind, material) => surfaces.some(surface =>
    surface.id === id && surface.kind === kind && surface.material === material && surface.points.length >= 3);
  result.openingSurfacesKeepPhysicalParts = [
    ['iso-centred-door', 'jamb-reveal', 'reveal'],
    ['iso-centred-door', 'leaf-front', 'matte-leaf'],
    ['iso-centred-door', 'leaf-back', 'matte-leaf'],
    ['iso-centred-door', 'leaf-edge', 'matte-leaf'],
    ['iso-flipped-window', 'window-sill', 'light-sill'],
    ['iso-flipped-window', 'window-glass', 'glass-side'],
    ['iso-centred-gate', 'jamb-reveal', 'reveal'],
  ].every(([id, kind, material]) => hasOpeningSurface(id, kind, material));
  // #1474: devices, locks and captions share the 140 cm wall cut.
  const raisedRoot = (node, kind) => node?.getAttribute('data-hp-iso-overlay-kind') === kind
    && node.getAttribute('data-hp-iso-raised') === 'true'
    && node.getAttribute('data-hp-iso-floor')
    && node.getAttribute('data-hp-iso-visual');
  result.wallCutHeightOfInteractiveRoots = raisedRoot(device, 'device')
    && raisedRoot(roomLabel, 'room-label')
    && raisedRoot(openingLock, 'opening-lock') && window.__hpRaisedIsoOverlaysReady(card)
    && !root().querySelector('.iso-overlay-tether, .iso-overlay-ground, #hp-iso-overlay-ground');
  result.raisedFootprintsStayInvisible = !root().querySelector(
    '.iso-overlay-plate, .iso-overlay-plate-texture, #hp-iso-overlay-texture',
  );
  result.noDevicePreference = localStorage.getItem('houseplan_card_view_v1') === null;
  result.anchorsFinite = [device, roomLabel, openingLock].every((node) => node
    && center(node).every((value) => Number.isFinite(value)));
  card._fitAll();
  for (let guard = 0; (card._cameraTransition.active || card._plan3dHost?.returning) && guard < 90; guard++) await frame();
  const raisedNodes = [...root().querySelectorAll('[data-hp-iso-raised="true"]')]
    .filter((node) => node.closest('.devlayer'));
  const raisedGeometryMatches = (node) => {
    if (node.matches('.roomlabel')) {
      const camera=card._plan3dHost?.viewport.painted?.camera;
      const [x,z,height]=node.dataset.hpWorld.split(',').map(Number);
      if (!camera || Math.abs(height/card._gridPitch-30)>1e-6) return false;
      const p=camera.position.clone().set(x,height,z).project(camera);
      return Math.hypot(parseFloat(node.style.getPropertyValue('--hp-free-x'))-(p.x+1)*50,
        parseFloat(node.style.getPropertyValue('--hp-free-y'))-(1-p.y)*50)<.01
        && node.style.getPropertyValue('--hp-room-world-plane').startsWith('matrix3d(');
    }
    const visual = (node.getAttribute('data-hp-iso-visual') || '').split(',').map(Number);
    const floorPoint = (node.getAttribute('data-hp-iso-floor') || '').split(',').map(Number);
    if (visual.length !== 2 || floorPoint.length !== 2) return false;
    const expected = sceneToClient(visual), actual = center(node);
    return Math.hypot(actual[0] - expected[0], actual[1] - expected[1]) <= 1;
  };
  result.globalFitContainsRaisedFootprints = raisedNodes.length >= 3
    && raisedNodes.every((node) => inside(root().querySelector('.stage'), node));
  result.raisedGeometryTracksHtml = raisedNodes.every(raisedGeometryMatches);
  result.raisedTargetsOwn44Pixels = ['device', 'room-label', 'opening-lock'].every((kind) =>
    raisedNodes.filter((node) => node.getAttribute('data-hp-iso-overlay-kind') === kind).some(owns44));
  const overlaySceneSnapshot = () => [...root().querySelectorAll(
    '[data-hp-iso-raised="true"][data-hp-iso-visual]',
  )].map((node) => [
    node.getAttribute('data-hp-iso-overlay-kind'),
    node.getAttribute('data-hp-iso-floor'),
    node.getAttribute('data-hp-iso-visual'),
  ].join('|')).sort();
  const overlaysBeforeZoom = overlaySceneSnapshot();
  card._stepZoom(1);
  for (let guard = 0; card._cameraTransition.active && guard < 90; guard++) await frame();
  const overlaysAfterZoomIn = overlaySceneSnapshot();
  card._stepZoom(-1);
  for (let guard = 0; card._cameraTransition.active && guard < 90; guard++) await frame();
  result.desktopZoomKeepsOverlayScene = overlaysBeforeZoom.length >= 3
    && JSON.stringify(overlaysAfterZoomIn) === JSON.stringify(overlaysBeforeZoom)
    && JSON.stringify(overlaySceneSnapshot()) === JSON.stringify(overlaysBeforeZoom);
  const deviceBefore = device ? center(device) : null;
  const fingerprintBeforeLive = card._renderIsoScene?.key;
  const geometryBeforeLive = card._isoGeometryCache.get(fingerprintBeforeLive)?.geometry;
  // Live camera paint may temporarily omit the settled template diagnostic.
  // Read its monotonic source so an absent attribute is never counted as zero.
  const buildsBeforeLive = card._isoStructuralBuildCount;
  const sourceMethod = card._isoSource;
  const sceneMethod = card._isoScene;
  let sourceCalls = 0;
  let sceneCalls = 0;
  card._isoSource = (...args) => { sourceCalls++; return sourceMethod.apply(card, args); };
  card._isoScene = (...args) => { sceneCalls++; return sceneMethod.apply(card, args); };
  card.hass = { ...card.hass, states: { ...card.hass.states } };
  card.requestUpdate();
  await window.__hpTest.settled();
  result.oneStructuralResolvePerFrame = sourceCalls === 1 && sceneCalls === 1
    && Number.isFinite(buildsBeforeLive) && buildsBeforeLive > 0
    && card._isoStructuralBuildCount === buildsBeforeLive;
  card._isoSource = sourceMethod;
  card._isoScene = sceneMethod;
  const deviceAfter = root().querySelector('[data-hp="device"]');
  result.haUpdateKeepsGeometry = card._renderIsoScene?.key
    && card._isoGeometryCache.size === 1;
  result.haUpdateKeepsAnchor = !!deviceBefore && !!deviceAfter
    && Math.hypot(...center(deviceAfter).map((value, index) => value - deviceBefore[index])) <= 1;
  const room = card._spaceModel('f1')?.rooms?.[0];
  card._hoverRoom = room ? { space: 'f1', room } : null;
  card.requestUpdate();
  await window.__hpTest.settled();
  await frame();
  const fingerprintAfterHover = card._renderIsoScene?.key;
  const buildsAfterHover = card._isoStructuralBuildCount;
  result.haAndHoverReuseStructuralScene = !!fingerprintBeforeLive
    && fingerprintAfterHover === fingerprintBeforeLive
    && Number.isFinite(buildsBeforeLive) && buildsAfterHover === buildsBeforeLive
    && card._isoGeometryCache.get(fingerprintBeforeLive)?.geometry === geometryBeforeLive
    && card._isoGeometryCache.size === 1;
  card._hoverRoom = null;
  card.requestUpdate();
  await window.__hpTest.settled();

  const originalRoomConfig = configSpace.rooms[0];
  const roomSourceBeforePresentation = card._isoSource();
  const roomGeometryBeforePresentation = card._isoGeometryCache
    .get(roomSourceBeforePresentation.key)?.geometry;
  const buildsBeforeRoomPresentation = Number(root().querySelector('.stage')
    ?.getAttribute('data-hp-iso-structural-builds'));
  const presentationRoomConfig = {
    ...originalRoomConfig,
    name: `${originalRoomConfig.name} presentation only`,
    area: 'presentation_only_area',
    settings: {
      ...(originalRoomConfig.settings || {}),
      fill_mode: 'custom', custom_fill: { c: '#123456', a: 0.4 },
      glow: false, name_scale: 1.7, label_scale: 0.8,
    },
  };
  configSpace.rooms[0] = presentationRoomConfig;
  card._cfgEpoch++;
  card.requestUpdate();
  await window.__hpTest.settled();
  await frame();
  const roomSourceAfterPresentation = card._isoSource();
  const buildsAfterRoomPresentation = Number(root().querySelector('.stage')
    ?.getAttribute('data-hp-iso-structural-builds'));
  result.presentationRoomUpdateKeepsStructuralCache =
    roomSourceAfterPresentation.key === roomSourceBeforePresentation.key
    && buildsAfterRoomPresentation === buildsBeforeRoomPresentation
    && card._isoGeometryCache.get(roomSourceAfterPresentation.key)?.geometry
      === roomGeometryBeforePresentation;

  const workerJobsBeforeRoomGeometry = card.houseplanFloorCacheDiagnostics().cache.scheduler.workerJobs;
  const geometryRoomConfig = {
    ...presentationRoomConfig,
    poly: presentationRoomConfig.poly.map((point, index) =>
      index === 1 ? [point[0] + 0.01, point[1]] : [...point]),
  };
  configSpace.rooms[0] = geometryRoomConfig;
  card._cfgEpoch++;
  card.requestUpdate();
  await window.__hpTest.settled();
  await frame();
  const roomSourceAfterGeometry = card._isoSource();
  const buildsAfterRoomGeometry = Number(root().querySelector('.stage')
    ?.getAttribute('data-hp-iso-structural-builds'));
  result.roomGeometryUpdateInvalidatesStructuralCache =
    roomSourceAfterGeometry.key !== roomSourceAfterPresentation.key
    // Canonical structural preparation now runs in the actual worker.
    && buildsAfterRoomGeometry === buildsAfterRoomPresentation
    && card.houseplanFloorCacheDiagnostics().cache.scheduler.workerJobs === workerJobsBeforeRoomGeometry + 1
    && card.houseplanFloorCacheDiagnostics().cache.producers.at(-1)?.owner === 'worker'
    && card.houseplanFloorCacheDiagnostics().cache.producers.at(-1)?.counts.wallBodiesGeometry > 0
    && card._isoGeometryCache.get(roomSourceAfterGeometry.key)?.geometry
      !== roomGeometryBeforePresentation;
  configSpace.rooms[0] = originalRoomConfig;
  card._cfgEpoch++;
  card.requestUpdate();
  await window.__hpTest.settled();
  await frame();

  const roomFitLabel = root().querySelector('.roomlabel[data-id="r1"]');
  roomFitLabel?.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter', bubbles: true, composed: true,
  }));
  for (let guard = 0; card._cameraTransition.active && guard < 90; guard++) await frame();
  await window.__hpTest.settled();
  const ownedEntries = (card._renderIsoScene?.overlayFitEntries || [])
    .filter((entry) => entry.placement.owner?.id === 'r1');
  const ownedRoots = ownedEntries.map((entry) => entry.kind === 'device'
    ? root().querySelector(`.dev[data-id="${CSS.escape(entry.id)}"]`)
    : entry.kind === 'room-label'
      ? root().querySelector(`.roomlabel[data-id="${CSS.escape(entry.id)}"]`)
      : root().querySelector('.oplock')).filter(Boolean);
  result.roomFitContainsOwnedRaisedFootprints = ownedEntries.length >= 2
    && ownedRoots.length === ownedEntries.length
    && ownedRoots.every((node) => inside(root().querySelector('.stage'), node));
  card._fitAll();
  for (let guard = 0; card._cameraTransition.active && guard < 90; guard++) await frame();
  const originalMoreInfo = card._openMoreInfo;
  let moreInfoCalls = 0;
  card._openMoreInfo = () => { moreInfoCalls++; };
  const sensorDevice = root().querySelector('.dev[data-id="d_temp"]');
  const sensorCenter = sensorDevice ? center(sensorDevice.querySelector('.device-core') ?? sensorDevice) : [0, 0];
  const deviceContext = new MouseEvent('contextmenu', {
    bubbles: true, composed: true, cancelable: true, button: 2,
    clientX: sensorCenter[0], clientY: sensorCenter[1],
  });
  sensorDevice?.dispatchEvent(deviceContext);
  await window.__hpTest.settled();
  // #1089: the raised marker owns the context menu and its explicit Settings command.
  const menuStarted = performance.now();
  while (!root().querySelector('[data-hp="device-context-menu"]:not([inert])')
      && performance.now() - menuStarted < 5000) await frame();
  const contextMenu = root().querySelector('[data-hp="device-context-menu"]:not([inert])');
  const settingsCommand = contextMenu?.querySelector('[data-action="view-device-settings"]');
  const contextOwned = deviceContext.defaultPrevented && settingsCommand && !settingsCommand.disabled
    && card._markerDialog === null && moreInfoCalls === 0;
  settingsCommand?.click(); await frame(); await window.__hpTest.settled();
  const contextOpenedDeviceSettings = deviceContext.defaultPrevented
    && contextOwned && card._markerDialog?.devId === 'd_temp' && card._mode === 'view' && moreInfoCalls === 0;
  root().querySelector('hp-dialog[data-kind="marker"] [data-hp="dialog-cancel"]')?.click();
  await window.__hpTest.settled();
  sensorDevice?.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter', bubbles: true, composed: true,
  }));
  const keyboardOpenedDeviceCard = card._infoCard?.id === 'd_temp';
  card._closeInfoCard();
  card._openMoreInfo = originalMoreInfo;
  const cardPath = location.pathname + location.search + location.hash;
  const areaLink = root().querySelector('.roomlabel[data-id="r1"] .rlgo');
  areaLink?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  const areaPath = location.pathname;
  history.replaceState(null, '', cardPath);
  // #1093: returning from HA must notify the mounted card through the same public route event.
  window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: true } }));
  await frame(); await window.__hpTest.settled();
  // The first post-navigation action is a new physical press, not an abandoned click tail.
  await window.__isoClickOpeningLock();
  result.raisedActionsRemainOwned = contextOpenedDeviceSettings && moreInfoCalls === 0 && keyboardOpenedDeviceCard
    && areaPath === '/config/areas/area/living_room'
    && card._openingInfo?.id === 'iso-centred-door';
  card._openingInfo = null;

  card._setMode('plan');
  await window.__hpTest.settled();
  await waitForModeTransition();
  result.editorIsFlat = card._mode === 'plan'
    && !root().querySelector('[data-hp="projection-toggle"]')
    && !root().querySelector('canvas[data-hp-plan-3d]')
    && ![...root().querySelector('.stage').classList]
      .some((name) => name.startsWith('projection-'));
  card._setMode('view');
  await window.__hpTest.settled();
  await waitForModeTransition();
  result.viewRestoresIso = !!root().querySelector('.stage.projection-iso')
    && !!root().querySelector('canvas[data-hp-plan-3d]');

  const nativeCssSupports = CSS.supports;
  const fallbackCountBeforeCapabilityProbe = card._isoFallback.size;
  CSS.supports = () => { throw new Error('injected decoration capability failure'); };
  card.requestUpdate();
  await window.__hpTest.settled();
  await frame();
  result.throwingCapabilityProbeKeeps3d = card._effectiveProjection() === 'iso'
    && card._isoFallback.size === fallbackCountBeforeCapabilityProbe
    && !!root().querySelector('canvas[data-hp-plan-3d]');
  CSS.supports = nativeCssSupports;
  card.requestUpdate();
  await window.__hpTest.settled();
  await frame();
  result.capabilityProbeRecoveryKeeps3d = card._effectiveProjection() === 'iso'
    && !!root().querySelector('canvas[data-hp-plan-3d]')
    && card._isoFallback.size === fallbackCountBeforeCapabilityProbe;

  const healthySource = card._isoSource;
  let invalidAttempts = 0;
  card._view = { x: 123456, y: 234567, w: 3456, h: 4567 };
  card._isoSource = () => {
    invalidAttempts++;
    throw new Error('invalid source sentinel sensor.private_identifier https://secret.invalid');
  };
  const firstInvalidKey = card._isoInvalidKey();
  card.requestUpdate();
  await window.__hpTest.settled();
  card.hass = { ...card.hass, states: { ...card.hass.states } };
  await window.__hpTest.settled();
  const flatView = (root().querySelector('[data-hp-live-viewbox="floor"]')
    ?.getAttribute('viewBox') || '').split(/\s+/).map(Number);
  result.invalidSourceFallbackLatchedAndRefit = invalidAttempts === 1
    && card._isoFallback.has(firstInvalidKey)
    && flatView.length === 4 && flatView.every((value) => Number.isFinite(value) && Math.abs(value) < 10000);
  const fallbackFlatCamera = { x: 80, y: 90, w: 700, h: 620 };
  card._view = { ...fallbackFlatCamera };
  card.requestUpdate();
  await window.__hpTest.settled();
  result.latchedFallbackKeepsFlatCamera = JSON.stringify(card._view) === JSON.stringify(fallbackFlatCamera);
  card._isoSource = healthySource;
  await window.__hpTest.setVolumetricView(false);
  await window.__hpTest.setVolumetricView(true);
  rebind();
  result.invalidSourceExplicitRetryRestoresIso = !card._isoFallback.has(firstInvalidKey)
    && !!root().querySelector('canvas[data-hp-plan-3d]');

  const sourceKeyBeforeEpochRecovery = card._isoSource()?.key;
  const originalSmokeWall = configSpace.partitions[0];
  card._isoSource = () => {
    invalidAttempts++;
    throw new Error('second invalid source must recover after geometry changes');
  };
  const epochInvalidKey = card._isoInvalidKey();
  card.requestUpdate();
  await window.__hpTest.settled();
  card.hass = { ...card.hass, states: { ...card.hass.states } };
  await window.__hpTest.settled();
  card._isoSource = healthySource;
  configSpace.partitions[0] = { ...originalSmokeWall, cm: originalSmokeWall.cm + 1 };
  card._cfgEpoch++;
  const nextEpochInvalidKey = card._isoInvalidKey();
  card.requestUpdate();
  await window.__hpTest.settled();
  await frame();
  const sourceKeyAfterEpochRecovery = card._isoSource()?.key;
  result.invalidSourceNewFingerprintRestoresIso = invalidAttempts === 2
    && sourceKeyAfterEpochRecovery !== sourceKeyBeforeEpochRecovery
    && !card._isoFallback.has(epochInvalidKey)
    && !card._isoFallback.has(nextEpochInvalidKey)
    && card._effectiveProjection() === 'iso'
    && !!root().querySelector('canvas[data-hp-plan-3d]');
  configSpace.partitions[0] = originalSmokeWall;
  card._cfgEpoch++;
  card.requestUpdate();
  await window.__hpTest.settled();

  const source = card._isoSource;
  let attempts = 0;
  let shouldFail = true;
  const fallbackKey = 'f1|injected-render-failure';
  card._isoGeometryCache.clear();
  card._isoSource = () => ({
    key: fallbackKey,
    build: () => {
      attempts++;
      if (shouldFail) throw new Error('injected isometric failure');
      return { walls: [], floor: [], openings: [], openingSurfaces: [] };
    },
  });
  card._view = { x: 123456, y: 234567, w: 3456, h: 4567 };
  card.requestUpdate();
  await window.__hpTest.settled();
  card.hass = { ...card.hass, states: { ...card.hass.states } };
  await window.__hpTest.settled();
  result.fallbackLatched = attempts === 1
    && !root().querySelector('.stage.projection-iso')
    && !root().querySelector('canvas[data-hp-plan-3d]')
    && card._serverCfg.settings?.volumetric_view === true;
  shouldFail = false;
  await window.__hpTest.setVolumetricView(false);
  await window.__hpTest.setVolumetricView(true);
  rebind();
  result.explicitRetryRestoresIso = attempts >= 2
    && !!root().querySelector('canvas[data-hp-plan-3d]')
    && !!root().querySelector('.stage.projection-iso');
  card._isoSource = source;
  card._isoGeometryCache.delete(fallbackKey);
  card._isoFallback.delete(fallbackKey);
  card.requestUpdate();
  await window.__hpTest.settled();

  const runtime = card._isoSceneRuntime;
  const warning = console.warn;
  let lateAttempts = 0;
  const fallbackWarnings = [];
  const isoDiagnostics = [];
  const diagnosticText = (args) => args.map((value) => {
    if (value instanceof Error) return `${value.name}:${value.message}:${value.stack}`;
    if (value && typeof value === 'object') return JSON.stringify(value, (_key, item) =>
      item instanceof Error ? { name: item.name, message: item.message, stack: item.stack } : item);
    return String(value);
  }).join(' ');
  console.warn = (...args) => {
    if (/HOUSEPLAN ISO FALLBACK|hidden isometric runtime diagnostic/.test(String(args[0]))) {
      const text = diagnosticText(args);
      isoDiagnostics.push(text);
      if (String(args[0]).includes('HOUSEPLAN ISO FALLBACK')) fallbackWarnings.push(text);
    }
    else warning(...args);
  };
  const privateSpace = 'space.private_identifier';
  const privateAsset = 'https://private.invalid/iso.js?token=private-query';
  const currentSpace = card._space;
  card._space = privateSpace;
  const privateKey = `${privateSpace}|${privateAsset}`;
  card._latchIsoFallback(privateKey, new Error(`sensor.private_identifier ${privateAsset}`));
  card._space = currentSpace;
  card._isoFallback.delete(privateKey);
  card._isoSceneRuntimeLoader.options.failed(
    new Error(`${privateAsset}\nprivate stack sensor.private_identifier`), { terminal: false },
  );
  await window.__hpTest.settled();
  result.isoDiagnosticsAreRedacted = isoDiagnostics.length === 2
    && isoDiagnostics.every((text) => /"kind":|kind=/.test(text)
      && /"fingerprint":|fingerprint=/.test(text) && /"terminal":|terminal=/.test(text))
    && !isoDiagnostics.some((text) => /private_identifier|private\.invalid|sensor\.|token=|stack/i.test(text));
  isoDiagnostics.length = 0;
  fallbackWarnings.length = 0;
  const retiringHost=card._plan3dHost;
  card._rotatePlan(1);
  const lateTransitionStarted = !!(retiringHost?.returnPending || retiringHost?.returning);
  card._isoSceneRuntime = {
    ...runtime,
    buildIsoOverlayRenderScene: () => {
      lateAttempts++;
      throw new Error('entity sensor.private_identifier must not reach diagnostics');
    },
  };
  card.requestUpdate();
  await window.__hpTest.settled();
  card.hass = { ...card.hass, states: { ...card.hass.states } };
  await window.__hpTest.settled();
  result.lateFailureIsRedactedAndLatched = lateTransitionStarted && retiringHost.disposed
    && !retiringHost.returnPending && !retiringHost.returning
    && lateAttempts === 1 && fallbackWarnings.length === 1
    && /"kind":"structural"/.test(fallbackWarnings[0])
    && /"fingerprint":"[a-z0-9]+"/.test(fallbackWarnings[0])
    && /"terminal":true/.test(fallbackWarnings[0])
    && !/(private_identifier|sensor\.|https?:|token=|stack)/i.test(fallbackWarnings[0])
    && !root().querySelector('canvas[data-hp-plan-3d]')
    && card._serverCfg.settings?.volumetric_view === true;
  card._isoSceneRuntime = runtime;
  await window.__hpTest.setVolumetricView(false);
  await window.__hpTest.setVolumetricView(true);
  rebind();

  result.lateFailureExplicitRetryRestoresIso = !!root().querySelector('canvas[data-hp-plan-3d]');
  console.warn = warning;

  await window.__hpTest.setVolumetricView(false);
  await frame();
  result.removalIsImmediateFlat = card._serverCfg.settings?.volumetric_view === false
    && !root().querySelector('[data-hp="projection-toggle"]')
    && !root().querySelector('canvas[data-hp-plan-3d]')
    && !root().querySelector('[id^="hp-iso-"]')
    && ![...root().querySelector('.stage').classList]
      .some((name) => name.startsWith('projection-'));
  await enable();
  result.reenableRestoresIso = !!root().querySelector('.stage.projection-iso')
    && !!root().querySelector('canvas[data-hp-plan-3d]');
  return result;
});

checkAll(out);
await finish(browser, out);
