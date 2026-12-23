// #157: open passage is negative architecture across editor, Full/Static and
// light transport. The pure symbol/static/iso guards have dedicated mutants;
// this browser scenario proves the assembled user flow and rendered geometry.
import { launch, checkAll, finish } from './serve.mjs';
import { createRequire } from 'node:module';
import { currentGraphFixture, editGraphFixture } from './helpers/graph-fixture.mjs';
import { hostedRoomOpening } from './helpers/hosted-opening.mjs';
const { PNG } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle');

const { page, browser } = await launch();
await page.exposeFunction('__hpCurrentPassageFixture', (seed, spaceId) => {
  const config = currentGraphFixture(seed);
  editGraphFixture(config, spaceId, { kind: 'openings', ids: ['passage-main'] }, draft => {
    draft.openings = [hostedRoomOpening(draft, draft.openings[0])];
  });
  return config;
});
const out = await page.evaluate(async () => {
  const c = window.__card;
  const scale = 5, point = xy => xy.map(n => n * scale);
  const root = () => c.shadowRoot || c.renderRoot;
  const settle = async () => {
    c._cfgEpoch++;
    c._lightBarrierCache = null;
    c.requestUpdate();
    await c.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await window.__hpTest.settled();
  };
  const settleMode = async () => {
    const started = performance.now();
    do { await new Promise((resolve) => requestAnimationFrame(resolve)); }
    while (c._modeTransitionBusy && performance.now() - started < 1500);
    await settle();
  };
  const pitch = 1 / 240;
  const wallKey = (a, b) => {
    const q = (value) => Math.round(value / pitch) * pitch;
    let dx = b[0] - a[0]; let dy = b[1] - a[1];
    const length = Math.hypot(dx, dy) || 1;
    dx /= length; dy /= length;
    if (dx < -1e-12 || (Math.abs(dx) <= 1e-12 && dy < 0)) { dx = -dx; dy = -dy; }
    let angle = Math.atan2(dy, dx);
    if (angle < 0) angle += Math.PI;
    angle = Math.round(angle * 1800) / 1800;
    return `${q((a[0] + b[0]) / 2).toFixed(6)},${q((a[1] + b[1]) / 2).toFixed(6)}@${angle.toFixed(4)}`;
  };
  const seed = structuredClone(c._serverCfg);
  let sp = seed.spaces.find((space) => space.id === c._space);
  sp.rooms = [
    // Keep the installed demo ceiling light bound after the config push.
    { id: 'passage-left', name: 'Left', area: 'living_room',
      poly: [[0.1, 0.2], [0.5, 0.2], [0.5, 0.7], [0.1, 0.7]],
      settings: { fill_mode: 'none' } },
    { id: 'passage-right', name: 'Right', area: 'kitchen',
      poly: [[0.5, 0.2], [0.9, 0.2], [0.9, 0.7], [0.5, 0.7]],
      settings: { fill_mode: 'none' } },
  ].map(room => ({ ...room, poly: room.poly.map(point) }));
  sp.walls = [{
    key: wallKey(point([0.5, 0.2]), point([0.5, 0.7])),
    a: point([0.5, 0.2]), b: point([0.5, 0.7]), cm: 20,
  }];
  sp.openings = [{
    id: 'passage-main', type: 'passage', x: 2.5, y: 2.25,
    angle: 90, length: 0.5, future_material: 'stone',
  }];
  sp.settings = { ...(sp.settings || {}), show_borders: true, hide_openings: false,
    fill_mode: 'glow', glow_enabled: true };
  seed.settings = {
    ...(seed.settings || {}), glow_radius_cm: 800,
  };
  await window.__hpTest.setServerConfig(await window.__hpCurrentPassageFixture(seed, sp.id));
  sp = c._serverCfg.spaces.find((space) => space.id === c._space);
  const light = c._devices.find((device) => device.space === c._space
    && device.entities.some((entity) => entity.startsWith('light.') && c.hass.states[entity]?.state === 'on'));
  if (light) c._layout = { ...c._layout, [light.id]: { s: c._space, x: 1.5, y: 2.25 } };

  const litRings = () => [...root().querySelectorAll('defs clipPath[id^="hp-glowclip"] path.glow-lit')]
    .flatMap((path) => (path.getAttribute('d') || '').split('M').filter(Boolean).map((subpath) => {
      const values = (subpath.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
      const ring = [];
      for (let index = 0; index + 1 < values.length; index += 2) ring.push([values[index], values[index + 1]]);
      return ring;
    }));
  const isLit = (point) => litRings().some((ring) => {
    let inside = false;
    for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
      const [x1, y1] = ring[index]; const [x2, y2] = ring[previous];
      if ((y1 > point[1]) !== (y2 > point[1])
        && point[0] < ((x2 - x1) * (point[1] - y1)) / ((y2 - y1) || 1e-12) + x1) inside = !inside;
    }
    return inside;
  });

  c._setMode('view');
  await settleMode();
  const result = {};
  result.interiorPassageTransmitsLight = !!light && isLit(point([650, 450]));
  result.wallOutsidePassageStaysDark = !!light && !isLit(point([650, 260]));

  sp.openings[0].type = 'future-opening';
  await settle();
  await new Promise((resolve) => setTimeout(resolve, 650));
  await settle();
  result.unknownOpeningFailsDark = !isLit(point([650, 450]));
  sp.openings[0].type = 'passage';
  await settle();

  await window.__hpTest.setMode('plan');
  await settleMode();
  c._activateOpeningPlacement('passage');
  await settle();
  result.passagePresetIs90cm = c._openingPreset?.type === 'passage'
    && c._openingPreset?.lengthCm === 90;
  const committed = root().querySelector('.opening[data-kind="passage"]');
  result.committedHasHitboxButNoSymbol = !!committed?.querySelector('.op-hit')
    && committed.querySelectorAll('.op-leaf,.op-arc,.op-glass,line').length === 0;

  // Cancel is a pure draft operation, including stale values hidden by the
  // passage radio. Save canonicalises those known fields but keeps extensions.
  Object.assign(sp.openings[0], {
    type: 'door', contact: 'binary_sensor.window', lock: 'lock.front_door',
    invert: true, flip_h: true, flip_v: true,
  });
  await settle();
  c._editOpening(c._openingsR.find((opening) => opening.id === 'passage-main'));
  c._openingDialog = { ...c._openingDialog, type: 'passage' };
  await settle();
  const beforeCancel = JSON.stringify(sp.openings[0]);
  result.warningIsVisibleAndAccessible = !!root().querySelector(
    '.habindingbanner[role="status"][aria-live="polite"]',
  );
  result.passageHidesBindingAndFlipControls = root().querySelectorAll(
    'hp-dialog .body select:not([name="optype"]), hp-dialog .body input[type="checkbox"], hp-dialog [data-action="opening-entity-open"]',
  ).length === 0;
  c._openingDialog = null;
  await settle();
  result.cancelKeepsOriginalOpening = JSON.stringify(sp.openings[0]) === beforeCancel;

  c._editOpening(c._openingsR.find((opening) => opening.id === 'passage-main'));
  c._openingDialog = { ...c._openingDialog, type: 'passage' };
  c._saveOpening();
  await settle();
  const saved = sp.openings.find((opening) => opening.id === 'passage-main');
  result.saveIsCanonicalAndLossless = saved?.type === 'passage'
    && saved.future_material === 'stone'
    && ['contact', 'lock', 'invert', 'flip_h', 'flip_v']
      .every((field) => !Object.prototype.hasOwnProperty.call(saved, field));
  result.noPassageLockBadge = root().querySelectorAll('.oplock').length === 0;
  c._openingInfo = c._openingsR.find((opening) => opening.id === 'passage-main');
  await settle();
  result.stalePassageInfoIsInert = root().querySelectorAll('.oprow,.lockact').length === 0;
  c._openingInfo = null;

  // Exercise the actual static custom element with the same immutable snapshot.
  // #896: let the actual save settle and publish the fixture, never race its
  // pending GET with a private _snap replacement.
  await window.__hpTest.waitForWrites();
  await window.__hpTest.setServerConfig(structuredClone(c._serverCfg));
  await window.__hpTest.setLayout(structuredClone(c._layout));
  const staticCard = document.createElement('houseplan-space-card');
  staticCard.setConfig({ type: 'custom:houseplan-space-card', space: c._space, show_button: false });
  staticCard.hass = c.hass;
  document.body.append(staticCard);
  await staticCard.updateComplete;
  await new Promise((resolve) => setTimeout(resolve, 350));
  staticCard.requestUpdate();
  await staticCard.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const staticRoot = staticCard.shadowRoot || staticCard.renderRoot;
  const staticWallBodyPaths = [...staticRoot.querySelectorAll('.wallbodies path')];
  const svgPoint = (x, y) => new DOMPoint(...point([x, y]));
  const passagePoint = svgPoint(500, 450);
  const solidWallPoint = svgPoint(500, 260);
  result.staticCutsEmptyPassageWithoutDarkness = staticWallBodyPaths.length > 0
    && staticWallBodyPaths.every((path) => !path.isPointInFill(passagePoint))
    && staticWallBodyPaths.some((path) => path.isPointInFill(solidWallPoint))
    && !staticRoot.querySelector('.static-opening-tunnels [data-kind="passage"]')
    && !staticRoot.querySelector('.glow-base-layer,.glow-base-tunnels');
  result.staticDoesNotInventPassageSymbol = staticRoot.querySelectorAll('[data-hp="opening"]').length === 0;
  staticCard.remove();

  // #943: rooms with fill:none no longer add a darkness-filled tunnel.
  // Keep actual floor coverage of both halves after #1250 removed tunnel fills.
  await window.__hpTest.setServerConfig(cfg => ({ ...cfg, spaces: cfg.spaces.map(space => space.id !== c._space ? space : ({
    ...space, rooms: space.rooms.map((room, index) => ({ ...room,
      settings: { ...room.settings, fill_mode: 'custom',
        custom_fill: { c: index === 0 ? '#224466' : '#668822', a: index === 0 ? 0.42 : 0.6 } },
    })),
  })) }));
  const dataCard = document.createElement('houseplan-space-card');
  dataCard.setConfig({ type: 'custom:houseplan-space-card', space: c._space, show_button: false });
  dataCard.hass = c.hass;
  document.body.append(dataCard);
  const dataRoot = () => dataCard.shadowRoot || dataCard.renderRoot;
  const roomShape = id => dataRoot()?.querySelector(`[data-hp="room"][data-id="${id}"].filled`);
  const started = performance.now();
  while (!roomShape('passage-left') || !roomShape('passage-right')) {
    if (performance.now() - started > 3000) throw new Error('Static passage data fill did not load');
    await new Promise(resolve => requestAnimationFrame(resolve));
  }
  await dataCard.updateComplete;
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const left = roomShape('passage-left'), right = roomShape('passage-right');
  const color = shape => [shape.style.getPropertyValue('--room-fill'), Number(shape.style.getPropertyValue('--room-fill-op'))];
  const colors = [color(left), color(right)];
  const leftPassage = svgPoint(496,450), rightPassage = svgPoint(504,450);
  const dataWalls = [...dataRoot().querySelectorAll('.wallbodies path')];
  result.staticDataFillStillRepeatsBothRooms = colors.some(([c, a]) => c === '#224466' && a === 0.42)
    && colors.some(([c, a]) => c === '#668822' && a === 0.6)
    && dataWalls.length > 0 && dataWalls.every(path => !path.isPointInFill(passagePoint))
    && dataWalls.some(path => path.isPointInFill(solidWallPoint))
    && left.isPointInFill(leftPassage) && !left.isPointInFill(rightPassage)
    && right.isPointInFill(rightPassage) && !right.isPointInFill(leftPassage)
    && !dataRoot().querySelector('.static-opening-tunnels')
    && !dataRoot().querySelector('.glow-base-layer,.glow-base-tunnels');
  const screenPoint = (shape, point) => {
    const p = point.matrixTransform(shape.getScreenCTM());return [p.x,p.y];
  };
  result.staticDataProbe = {
    left:screenPoint(left,leftPassage), right:screenPoint(right,rightPassage),
    leftFloor:screenPoint(left,svgPoint(420,450)), rightFloor:screenPoint(right,svgPoint(580,450)),
  };
  window.__passageDataCard = dataCard;

  return result;
});

const { staticDataProbe: probes, ...checks } = out;
const image = PNG.sync.read(await page.screenshot({fullPage:true}));
const pixel = ([x,y]) => { const i=(Math.round(y)*image.width+Math.round(x))*4;return [...image.data.subarray(i,i+3)]; };
const close = (a,b) => a.every((v,i)=>Math.abs(v-b[i])<=5);
checks.staticPassagePixelsMatchEachOwningFloor = close(pixel(probes.left),pixel(probes.leftFloor))
  && close(pixel(probes.right),pixel(probes.rightFloor))
  && !close(pixel(probes.left),pixel(probes.right));
await page.evaluate(()=>{window.__passageDataCard.remove();delete window.__passageDataCard;});
checkAll(checks);
await finish(browser, checks);
