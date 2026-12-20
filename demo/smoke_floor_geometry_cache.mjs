// #744: the four floor-geometry caches (physical bodies, the wall union,
// inner room contours, the clean floor) are keyed by the content of ONE
// floor's record, not by the global config epoch.
//
// AC1  an edit of `f1` (a rename through the room dialog) leaves `garden`
//      warm: its first visit after the edit builds nothing. On the epoch key
//      the visit rebuilt the union (+1), every contour and clean floor (+N).
// AC2a a server push that changes walls of BOTH floors (shared walls: one
//      thickness moves the faces of two rooms) while `f1` is on screen: each
//      floor draws the walls and areas an independent card computes from
//      scratch on the same config, and they differ from the previous ones.
// AC2b a stair placed on `f1` through the stairs tool shrinks the room by its
//      footprint, as the independent card says, and `garden` keeps its clean
//      floors (the stairs editor used to clear the cache of every floor).
// AC2c a live Resize preview on `f1`: the frame follows the preview record,
//      as the independent card on that record says; cancelling restores the
//      walls and areas of the stored record. Both frames of a held drag are
//      judged: the live layer that paints the moving wall, and the settled
//      scene that replaces it whenever the host renders mid-drag (a structural
//      HA metadata update, a toast expiring) and draws the
//      preview record through the floor-geometry caches.
// #769 AC8 one source of the union and bodies keys (src/floor-geometry-key.ts),
//      judged on the AC2c drag. (a) A host render mid-drag draws the union a
//      fresh card builds on the preview record — paths and `sourceFingerprint`
//      — building it once (no seed since #451, see `_rszAcceptPreview`); a
//      second host render at the same preview builds nothing. (b) Cancel and
//      the way back to View build no union, bodies, contours or floors, and the
//      union is the fresh card's on the stored record. (c) The bodies re-keyed
//      for the preview are the fresh card's, a door cut into a partition next
//      to the moving wall included.
// #769 AC7 / #1457: a full union pool must still count a real cold build.
//      Resize uses a new preview record, outside #1454's prepared floor frame;
//      it evicts from the full pool without increasing its size. A later warm
//      switch deliberately restores the prepared frame without a main build.
//
// The independent card is the oracle: a new `houseplan-card` given the same
// config through its own `config/get`, with nothing in its caches to reuse.
// Card internals are read-only here; writes go through the harness facade,
// the room dialog, the stairs tool, real pointer input and the demo's Home
// Assistant stub (a service call delivers the new entity state).
import { launch, checkAll, finish } from './serve.mjs';
import { fixtureWallKey } from './fixtures/wall-key.mjs';
import { floorCacheBuilds, floorCacheSnapshot, judgeSwitchCycle } from './performance/switch-cycle-guard.mjs';

const { page, browser } = await launch({ width: 1100, height: 850 });
// #769: the same snapshot, counters and decision as the benchmark's #735 guard.
await page.addScriptTag({
  content: `window.__hpSwitchCycleGuard = { snapshot: ${floorCacheSnapshot.toString()}, `
    + `builds: ${floorCacheBuilds.toString()}, judge: ${judgeSwitchCycle.toString()} };`,
});

/** Every edge of every room once, as a real wall record of `cm`. */
const wallsOf = (rooms, cm, overrides = {}) => {
  const byKey = new Map();
  for (const room of rooms) {
    room.poly.forEach((a, index) => {
      const b = room.poly[(index + 1) % room.poly.length];
      const key = fixtureWallKey(a, b);
      if (!byKey.has(key)) byKey.set(key, { key, cm: overrides[key] ?? cm, a, b });
    });
  }
  return [...byKey.values()];
};
const toPlan = ([x, y]) => [x * 5, y * 5];
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(toPlan);
// On the 1/240 editor grid, every interior edge shared by exactly two rooms.
const f1Rooms = [
  { id: 'r1', name: 'Living room', area: 'living_room', poly: rect(0.1, 0.15, 0.5, 0.5) },
  { id: 'r2', name: 'Kitchen', area: 'kitchen', poly: rect(0.5, 0.15, 0.9, 0.5) },
  { id: 'r3', name: 'Hallway', area: 'hallway', poly: rect(0.1, 0.5, 0.5, 0.85) },
  { id: 'r4', name: 'Bedroom', area: 'bedroom', poly: rect(0.5, 0.5, 0.9, 0.85) },
];
const gardenRooms = [
  { id: 'g1', name: 'Garden west', area: 'garden', poly: rect(0.1, 0.2, 0.5, 0.8) },
  { id: 'g2', name: 'Garden east', poly: rect(0.5, 0.2, 0.9, 0.8) },
];
const f1Shared = fixtureWallKey(toPlan([0.5, 0.15]), toPlan([0.5, 0.5]));
const gardenShared = fixtureWallKey(toPlan([0.5, 0.2]), toPlan([0.5, 0.8]));
const fixture = {
  f1: {
    rooms: f1Rooms,
    walls: wallsOf(f1Rooms, 15),
    partitions: [
      { id: 'f1-wall', a: toPlan([0.6, 0.62]), b: toPlan([0.8, 0.62]), cm: 10 },
      // #769 AC8 c: a door cut into a partition beside the wall the drag moves.
      { id: 'f1-door-wall', a: toPlan([0.52, 0.32]), b: toPlan([0.77, 0.32]), cm: 10 },
    ],
    openings: [{
      id: 'f1-door', type: 'door', x: 0.5575 * 5, y: 0.32 * 5, angle: 0, length: 0.04 * 5,
      host: { kind: 'partition', id: 'f1-door-wall', t: 0.15 },
    }],
    wall_columns: [{ id: 'f1-column', shape: 'circle', center: toPlan([0.7, 0.3]), cm: 20 }],
  },
  garden: {
    rooms: gardenRooms,
    walls: wallsOf(gardenRooms, 15),
    partitions: [{ id: 'garden-wall', a: toPlan([0.2, 0.5]), b: toPlan([0.4, 0.5]), cm: 10 }],
    wall_columns: [{ id: 'garden-column', shape: 'square', center: toPlan([0.7, 0.5]), cm: 20, angle: 0 }],
  },
  // AC2a: one push thickens the shared wall of each floor.
  thick: {
    f1: wallsOf(f1Rooms, 15, { [f1Shared]: 30 }),
    garden: wallsOf(gardenRooms, 15, { [gardenShared]: 30 }),
  },
};

const res = await page.evaluate(async (fixture) => {
  const out = {};
  const diag = {};
  const card = window.__card;
  const hp = window.__hpTest;
  const root = () => card.renderRoot;
  const settled = () => hp.settled();
  const frames = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const writesIdle = async () => {
    const busy = () => card._saveConfigDebounced.pending() || card._writesPending > 0;
    const deadline = performance.now() + 5000;
    while (busy() && performance.now() < deadline) await new Promise((done) => setTimeout(done, 16));
    await settled();
    return !busy();
  };

  // ---- what a floor shows: wall outlines and room areas ---------------------
  const wallPaths = (host = card) => [...host.renderRoot.querySelectorAll('[data-hp="wall"]')]
    .map((node) => `${node.getAttribute('data-kind')}:${node.getAttribute('d')}`).join(' | ');
  const areas = (host = card) => Object.fromEntries((host._spaceModel()?.rooms || [])
    .map((room) => [room.id, host._roomArea(room)]));
  const shown = (host = card) => ({
    space: host._spaceModel()?.id, walls: wallPaths(host), areas: areas(host),
  });
  const sameShown = (a, b) => a.space === b.space && a.walls === b.walls
    && JSON.stringify(a.areas) === JSON.stringify(b.areas);
  // #769 AC8: the union and the physical bodies the floor's caches hold.
  const unionOf = (host = card) => {
    const value = host._wallUnionCache?.value;
    return value ? JSON.stringify({
      status: value.status, d: value.d, paths: value.paths, paperD: value.paperD,
      depthUnits: value.depthUnits, openingPadUnits: value.openingPadUnits ?? null,
      fillRule: value.fillRule, sourceFingerprint: value.sourceFingerprint ?? null,
    }) : null;
  };
  const bodiesOf = (host = card) => {
    const frame = host._physicalBodiesCache;
    return frame ? JSON.stringify({
      partitions: frame.partitions, columns: frame.columns, patches: frame.patches, all: frame.all,
    }) : null;
  };
  const sizes = () => ({
    wallUnionPool: card._wallUnionPool.size,
    innerContour: card._innerContourCache.size,
    cleanFloor: card._cleanFloorCache.size,
  });
  const gardenCleanKeys = () => [...card._cleanFloorCache.keys()].filter((key) => key.startsWith('garden|'));

  // ---- the oracle: a fresh card on the given config -------------------------
  let oracleRev = 900000;
  const oracle = async (config, spaceId) => {
    const rev = ++oracleRev;
    const base = card.hass;
    const hass = {
      ...base,
      callWS: async (message) => {
        if (message.type === 'houseplan/config/get')
          return { config: structuredClone(config), rev, can_write: false };
        if (message.type === 'houseplan/config/set') return { ok: true, rev };
        return base.callWS(message);
      },
    };
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:700px;opacity:0;pointer-events:none';
    document.body.appendChild(host);
    const fresh = document.createElement('houseplan-card');
    fresh.setConfig({ type: 'custom:houseplan-card', floor: spaceId });
    host.appendChild(fresh);
    fresh.hass = hass;
    const deadline = performance.now() + 9000;
    while (performance.now() < deadline && !(fresh._loadOk && fresh._booting === false
      && !fresh._bootFading && !fresh._floorPreparation?.pending && !fresh._floorPassive
      && !!fresh.renderRoot.querySelector('.stage:not([data-hp-floor-cache]) svg.plan-svg:not([data-hp-cache-preview])')
      && fresh._cfgRev === rev && fresh._spaceModel()?.id === spaceId)) {
      await new Promise((done) => setTimeout(done, 30));
    }
    fresh.hass = { ...hass };
    await fresh.updateComplete;
    await frames();
    await fresh.updateComplete;
    const value = {
      ...shown(fresh), union: unionOf(fresh), bodies: bodiesOf(fresh), ready: fresh._cfgRev === rev,
    };
    host.remove();
    return value;
  };
  window.__hp744 = { diag, shown, sameShown, oracle, settled, writesIdle, unionOf, bodiesOf };

  // ---- fixture: walls on every room edge, a partition and a column per floor -
  // The demo record still carries the legacy `segments: []`, and the first
  // write of the card canonicalises EVERY floor (`_dropLegacySegments` drops
  // it and gives a square column its `angle`): a real, one-time change of
  // garden's record. The fixture starts canonical, so the rename below is
  // the only change.
  await hp.setServerConfig((cfg) => {
    for (const space of cfg.spaces) {
      const own = fixture[space.id];
      if (!own) continue;
      Object.assign(space, structuredClone(own), { coordinate_version: 1, cell_cm: 1 });
      space.settings = { ...(space.settings || {}), show_borders: true };
      delete space.stairs;
      delete space.segments;
    }
    return cfg;
  });
  await hp.switchSpace('f1');
  await writesIdle();
  const f1Initial = shown();
  out.fixtureF1HasWallBodies = f1Initial.walls.includes('union:') && Object.keys(f1Initial.areas).length === 4;

  // ======================= AC1: an edit of f1 leaves garden warm ============
  await hp.switchSpace('garden');
  const gardenInitial = shown();
  out.fixtureGardenHasWallBodies = gardenInitial.space === 'garden' && gardenInitial.walls.includes('union:')
    && Object.keys(gardenInitial.areas).length === 2;
  const gardenBodiesKey = card._physicalBodiesCache?.key ?? null;
  out.fixtureGardenHasPhysicalBodies = !!gardenBodiesKey && (card._physicalBodiesR()?.length ?? 0) >= 2;
  const gardenRecord = () => JSON.stringify(card._serverCfg.spaces.find((space) => space.id === 'garden'));
  const gardenRecordBefore = gardenRecord();
  await hp.switchSpace('f1');

  await hp.setMode('plan');
  const epochBeforeRename = card._cfgEpoch;
  const dialog = await hp.openRoomEdit('r1');
  await hp.input(dialog.querySelector('#room-name'), 'Living room 744');
  dialog.querySelector('[data-hp="dialog-confirm"]')?.click();
  await settled();
  await hp.setMode('view');
  out.ac1WritesSettled = await writesIdle();
  const renamed = card._serverCfg.spaces.find((space) => space.id === 'f1')
    ?.rooms.find((room) => room.id === 'r1')?.name;
  out.ac1TheEditIsARealSave = renamed === 'Living room 744' && card._cfgEpoch > epochBeforeRename;
  out.ac1TheEditLeavesGardenRecordAlone = gardenRecord() === gardenRecordBefore;

  const beforeVisit = sizes();
  const buildsBeforeVisit = window.__hpSwitchCycleGuard.builds(card);
  await hp.switchSpace('garden');
  const afterVisit = sizes();
  const buildsAfterVisit = window.__hpSwitchCycleGuard.builds(card);
  // #769: the same visit by the build counters, which a full LRU cannot hide.
  out.ac1GardenVisitBuildsNothingByCounter = Object.fromEntries(['wallUnion', 'innerContour', 'cleanFloor']
    .map((family) => [family, buildsAfterVisit[family] - buildsBeforeVisit[family]]));
  diag.ac1 = { beforeVisit, afterVisit, gardenBodiesKey, after: card._physicalBodiesCache?.key };
  out.ac1GardenVisitBuildsNoWallUnion = afterVisit.wallUnionPool - beforeVisit.wallUnionPool;
  out.ac1GardenVisitBuildsNoContour = afterVisit.innerContour - beforeVisit.innerContour;
  out.ac1GardenVisitBuildsNoCleanFloor = afterVisit.cleanFloor - beforeVisit.cleanFloor;
  out.ac1GardenKeepsItsPhysicalBodiesKey = card._physicalBodiesCache?.key === gardenBodiesKey;
  out.ac1GardenLooksTheSame = sameShown(shown(), gardenInitial);

  // ============ AC2a: a server push changes both floors while f1 is shown ====
  const gardenBefore = shown();
  await hp.switchSpace('f1');
  const f1Before = shown();
  await hp.setServerConfig((cfg) => {
    for (const space of cfg.spaces) {
      if (fixture.thick[space.id]) space.walls = structuredClone(fixture.thick[space.id]);
    }
    return cfg;
  });
  const pushed = structuredClone(card._serverCfg);
  const f1After = shown();
  await hp.switchSpace('garden');
  const gardenAfter = shown();
  const f1Oracle = await oracle(pushed, 'f1');
  const gardenOracle = await oracle(pushed, 'garden');
  diag.ac2a = { f1Before, f1After, f1Oracle, gardenBefore, gardenAfter, gardenOracle };
  out.ac2aOraclesReady = f1Oracle.ready && gardenOracle.ready;
  out.ac2aPushChangedBothFloors = f1After.walls !== f1Before.walls && gardenAfter.walls !== gardenBefore.walls
    && f1After.areas.r1 !== f1Before.areas.r1 && f1After.areas.r2 !== f1Before.areas.r2
    && gardenAfter.areas.g1 !== gardenBefore.areas.g1 && gardenAfter.areas.g2 !== gardenBefore.areas.g2;
  out.ac2aCurrentFloorEqualsAFreshCard = sameShown(f1After, f1Oracle);
  out.ac2aOtherFloorEqualsAFreshCard = sameShown(gardenAfter, gardenOracle);

  // ======== AC2b: a stair on f1 shrinks its room; garden keeps its floors =====
  const gardenKeys = gardenCleanKeys();
  out.ac2bGardenHasCleanFloors = gardenKeys.length >= 2;
  await hp.switchSpace('f1');
  await hp.setMode('plan');
  const r3 = () => card._spaceModel().rooms.find((room) => room.id === 'r3');
  const areaBeforeStair = card._roomArea(r3());
  await hp.setTool('stairs');
  const straight = root().querySelector('[data-hp="tray"] [data-group-item="straight"]');
  straight?.click();
  await settled();
  // The default straight stair (240 × 100 cm) centred well inside r3.
  const at = new DOMPoint(1500, 3400).matrixTransform(root().querySelector('.plan-svg').getScreenCTM());
  root().querySelector('.stage').dispatchEvent(new MouseEvent('click', {
    clientX: at.x, clientY: at.y, bubbles: true, composed: true, cancelable: true, button: 0,
  }));
  await settled();
  await writesIdle();
  const stairs = card._serverCfg.spaces.find((space) => space.id === 'f1')?.stairs || [];
  out.ac2bTheStairIsPlaced = !!straight && stairs.length === 1;
  const areaAfterStair = card._roomArea(r3());
  const stairOracle = await oracle(structuredClone(card._serverCfg), 'f1');
  const number = (text) => Number(String(text).replace(/[^\d.,-]/g, '').replace(',', '.'));
  diag.ac2b = { areaBeforeStair, areaAfterStair, oracle: stairOracle.areas.r3, gardenKeys };
  out.ac2bRoomAreaShrinks = number(areaAfterStair) < number(areaBeforeStair);
  out.ac2bRoomAreaEqualsAFreshCard = stairOracle.ready && areaAfterStair === stairOracle.areas.r3;
  out.ac2bGardenCleanFloorsKept = gardenKeys.filter((key) => !card._cleanFloorCache.has(key));

  // ======== AC2c setup: the Resize tool and the r1/r2 shared wall handle =====
  // Outer walls of this fixture are partial (their records span two rooms) and
  // stay disabled; the shared wall moves the faces of both rooms.
  // The drag starts on a quiet card. A host render ends the live layer of a
  // held drag (`updated()` commits it) and nothing repaints it until the next
  // accepted move. The rename's toast expires 3.5 s after the save; on a fast
  // runner that landed after the last move (Validate run 36875756451), and the
  // live frame below found no live layer. The settled frame is taken on
  // purpose, by a state change, after the live one.
  const toastDeadline = performance.now() + 5000;
  while (root().querySelector('[data-hp="toast"]') && performance.now() < toastDeadline)
    await new Promise((done) => setTimeout(done, 30));
  out.ac2cStartsWithoutAToast = !root().querySelector('[data-hp="toast"]');
  await settled();
  await hp.setTool('resize');
  // The cache witness needs an on-screen handle, not the previous fit for
  // the demo floor that was replaced with the physically larger fixture.
  await card._fitAll();
  for (let frame=0; frame<180 && (card._cameraTransition.target || card._screenFitRequest); frame++)
    await new Promise(resolve => requestAnimationFrame(resolve));
  out.ac2cFitFinished = !card._cameraTransition.target && !card._screenFitRequest;
  await settled();
  diag.ac2cStored = shown();
  const handle = [...root().querySelectorAll('.rszhandle:not(.rszcorner)')].find((node) =>
    Math.abs(Number(node.getAttribute('cx')) - 2500) < 0.5
      && Math.abs(Number(node.getAttribute('cy')) - 1625) < 0.5);
  out.ac2cHandleEnabled = handle?.getAttribute('aria-disabled') === 'false';
  const box = handle?.getBoundingClientRect();
  const leftBy = new DOMPoint(2250, 1625).matrixTransform(root().querySelector('.plan-svg').getScreenCTM());
  out.ac2cGesture = box ? {
    x: box.left + box.width / 2, y: box.top + box.height / 2, toX: leftBy.x,
  } : null;
  // private-ok: #1457 plants the same full-LRU boundary as #769 AC7, but on
  // an actual new Resize record rather than a prepared frame's warm restore.
  const pool = card._wallUnionPool;
  for (let filler = 0; pool.size < 8; filler++)
    pool.set(`preview-filler-${filler}`, { key: `preview-filler-${filler}`, value: null });
  const storedKey = card._wallUnionCache?.key, storedEntry = pool.get(storedKey);
  pool.delete(storedKey); pool.set(storedKey, storedEntry);
  diag.ac7PreviewPool = { keys: [...pool.keys()], storedKey };
  out.ac7PreviewStartsWithFullPool = pool.size === 8 && !!storedEntry;
  diag.ac8BuildsBeforeDrag = window.__hpSwitchCycleGuard.builds(card);
  return out;
}, fixture);

// ======== AC2c: hold a real drag of the shared wall 250 units into r1 ==========
const { ac2cGesture: gesture, ...checks } = res;
if (gesture) {
  await page.mouse.move(gesture.x, gesture.y);
  await page.mouse.down();
  checks.ac2cNativeHandleOwnsThePress = await page.evaluate(() => window.__card._resize.dragging);
  await page.mouse.move((gesture.x + gesture.toX) / 2, gesture.y, { steps: 3 });
  await page.mouse.move(gesture.toX, gesture.y, { steps: 3 });
  Object.assign(checks, await page.evaluate(async () => {
    const card = window.__card;
    const { diag, shown, settled } = window.__hp744;
    await settled();
    const preview = card._resize.preview;
    diag.ac2cPreview = shown();
    diag.ac2cPreviewRecord = preview ? structuredClone(preview.sp) : null;
    diag.ac2cLiveAreas = (card._resize.liveLabels || []).filter((label) => label.kind === 'area')
      .map((label) => [label.roomId, label.text]);
    return { ac2cPreviewIsLive: !!preview && preview.space === 'f1' && card._resize.dragging };
  }));
  // #896: state-only HA ticks intentionally defer during Resize (#451).
  // A genuine independent theme-metadata frame must still render the host;
  // neither stimulus may change the connection/user or replace the preview.
  Object.assign(checks, await page.evaluate(async () => {
    const card = window.__card;
    const { diag, shown, settled } = window.__hp744;
    const { unionOf, bodiesOf } = window.__hp744;
    const builds = () => window.__hpSwitchCycleGuard.builds(card);
    const growth = (before, after) => Object.fromEntries(Object.keys(after)
      .map((family) => [family, after[family] - before[family]]));
    const record = JSON.stringify(card._resize.preview?.sp ?? null);
    const beforeHostRender = builds();
    const context = [card.hass.connection, card.hass.user];
    let renders = 0;
    const originalRender = card.render;
    card.render = function (...args) { renders++; return originalRender.apply(this, args); };
    try {
    await card.hass.callService('light', 'toggle', { entity_id: 'light.ceiling' });
    await settled();
    const deferredRenders = renders;
    card.hass = { ...card.hass, themes: { ...card.hass.themes } };
    await settled();
    const firstMetadataRenders = renders - deferredRenders;
    diag.ac2cSettled = shown();
    // #769 AC8 a/c: the union of this preview already exists — built once by
    // its first reader, nothing seeds it (see `_rszAcceptPreview`) — so host
    // renders mid-drag build no union, and the bodies re-keyed on every
    // accepted frame are never rebuilt through the whole drag. Clean floors
    // are uncached during a preview by design (#744) and are not judged here.
    diag.ac8aUnion = unionOf();
    diag.ac8cBodies = bodiesOf();
    await card.hass.callService('light', 'toggle', { entity_id: 'light.ceiling' });
    await settled();
    const beforeSecondMetadata = renders;
    card.hass = { ...card.hass, themes: { ...card.hass.themes } };
    await settled();
    diag.ac2cStimuli = { deferredRenders, firstMetadataRenders,
      secondStateRenders: beforeSecondMetadata - firstMetadataRenders,
      secondMetadataRenders: renders - beforeSecondMetadata };
    diag.ac8bBuildsBeforeCancel = builds();
    diag.ac8aUnionBuildsOnTheWayToTheFirstHostRender = beforeHostRender.wallUnion - diag.ac8BuildsBeforeDrag.wallUnion;
    return {
      ac7PreviewReallyEvictsFromFullPool: card._wallUnionPool.size === 8
        && card._wallUnionCache?.key !== diag.ac7PreviewPool.storedKey
        && !diag.ac7PreviewPool.keys.includes(card._wallUnionCache?.key)
        && diag.ac7PreviewPool.keys.some(key => !card._wallUnionPool.has(key)),
      ac7EvictingPreviewMissCountsBuild: diag.ac8aUnionBuildsOnTheWayToTheFirstHostRender > 0,
      ac2cStateTickActuallyDefers: deferredRenders === 0 && beforeSecondMetadata === firstMetadataRenders,
      ac2cMetadataActuallyRendersTwice: firstMetadataRenders === 1 && renders - beforeSecondMetadata === 1,
      ac2cStimuliKeepTheAuthorityContext: card.hass.connection === context[0] && card.hass.user === context[1],
      ac2cStateChangeKeepsThePreview: card._resize.dragging
        && JSON.stringify(card._resize.preview?.sp ?? null) === record,
      ac8aHostRendersMidDragBuildNoUnion: growth(beforeHostRender, diag.ac8bBuildsBeforeCancel).wallUnion,
      ac8aTheUnionIsStillTheDrawnOne: unionOf() === diag.ac8aUnion,
      ac8cTheDragNeverRebuildsTheBodies: growth(diag.ac8BuildsBeforeDrag, diag.ac8bBuildsBeforeCancel).physicalBodies,
    };
    } finally { card.render = originalRender; }
  }));
  await page.keyboard.press('Escape');
  await page.mouse.up();
  Object.assign(checks, await page.evaluate(async () => {
    const card = window.__card;
    const { diag, shown, sameShown, oracle, settled } = window.__hp744;
    await settled();
    const out = {};
    const cancelled = shown();
    out.ac2cCancelled = !card._resize.dragging && !card._resize.preview;
    out.ac2cCancelRestoresTheStoredFrame = sameShown(cancelled, diag.ac2cStored);
    const record = diag.ac2cPreviewRecord;
    if (record) {
      const config = structuredClone(card._serverCfg);
      config.spaces = config.spaces.map((space) => (space.id === 'f1' ? record : space));
      const fresh = await oracle(config, 'f1');
      diag.ac2cOracle = fresh;
      out.ac2cOracleReady = fresh.ready;
      out.ac2cPreviewMovesBothRooms = diag.ac2cPreview.areas.r1 !== diag.ac2cStored.areas.r1
        && diag.ac2cPreview.areas.r2 !== diag.ac2cStored.areas.r2;
      // The live layer draws the moving wall; its faces are where the fresh
      // card on the preview record draws them, and not where they were. Should
      // a host render still land after the last move, the settled scene draws
      // the drag instead, and its walls are judged the same way: a stale
      // (stored) union has none of the moved faces.
      const numbers = (text) => new Set((text.match(/-?\d+(?:\.\d+)?/g) || []).map(Number));
      const parts = (walls, kind) => walls.split(' | ').filter((part) => part.startsWith(`${kind}:`));
      const stored = numbers(diag.ac2cStored.walls);
      const moved = [...numbers(fresh.walls)].filter((value) => !stored.has(value));
      const live = parts(diag.ac2cPreview.walls, 'preview');
      const drawn = numbers((live.length ? live : parts(diag.ac2cPreview.walls, 'union')).join(' '));
      const missing = moved.filter((value) => !drawn.has(value));
      out.ac2cPreviewWallStandsWhereAFreshCardDrawsIt = moved.length > 0 && !missing.length;
      // The settled scene mid-drag is the fresh card's frame on the preview
      // record: the same union path, the same areas. A key that ignores the
      // preview hands it the stored union and contours.
      const union = (frame) => parts(frame?.walls || '', 'union').join(' | ');
      const settledUnion = union(diag.ac2cSettled);
      out.ac2cSettledFrameEqualsAFreshCard = !!settledUnion && settledUnion === union(fresh)
        && JSON.stringify(diag.ac2cSettled.areas) === JSON.stringify(fresh.areas);
      diag.ac2cJudged = {
        layer: live.length ? 'preview' : 'union', moved: moved.length, missing,
        settledUnion: !settledUnion ? 'none' : settledUnion === union(fresh) ? 'fresh'
          : settledUnion === union(diag.ac2cStored) ? 'stored' : 'other',
      };
      // Room areas through the cached contour, and the live labels beside the
      // moving wall, are the fresh card's numbers for the preview record.
      out.ac2cPreviewAreasEqualAFreshCard = JSON.stringify(diag.ac2cPreview.areas) === JSON.stringify(fresh.areas);
      out.ac2cLiveAreaLabelsEqualAFreshCard = diag.ac2cLiveAreas.length === 2
        && diag.ac2cLiveAreas.every(([roomId, text]) => fresh.areas[roomId] === text);
    }
    diag.ac2cCancelled = cancelled;
    // #769 AC8 b: back in View after the cancel, nothing of the floor is built
    // and the union is the fresh card's on the stored record.
    const { unionOf, bodiesOf } = window.__hp744;
    await window.__hpTest.setMode('view');
    const after = window.__hpSwitchCycleGuard.builds(card);
    out.ac8bCancelAndViewBuildNoUnionBodiesContoursOrFloors = ['wallUnion', 'physicalBodies', 'innerContour', 'cleanFloor']
      .map((family) => after[family] - diag.ac8bBuildsBeforeCancel[family]);
    const stored = await oracle(structuredClone(card._serverCfg), 'f1');
    out.ac8bStoredOracleReady = stored.ready;
    out.ac8bTheUnionEqualsAFreshCardOnTheStoredRecord = !!stored.union && unionOf() === stored.union;
    out.ac8bTheBodiesEqualAFreshCardOnTheStoredRecord = !!stored.bodies && bodiesOf() === stored.bodies;
    if (diag.ac2cOracle) {
      const fresh = diag.ac2cOracle;
      out.ac8aTheDrawnUnionEqualsAFreshCardOnThePreview = !!fresh.union && diag.ac8aUnion === fresh.union;
      out.ac8cTheReKeyedBodiesEqualAFreshCardOnThePreview = !!fresh.bodies && diag.ac8cBodies === fresh.bodies;
      const bodies = JSON.parse(fresh.bodies || 'null');
      out.ac8cTheFixtureCutsAPartitionWithADoor = !!bodies
        && bodies.all.length > bodies.partitions.length + bodies.columns.length + bodies.patches.length;
    }
    return out;
  }));
  if (!checks.ac2cPreviewWallStandsWhereAFreshCardDrawsIt || !checks.ac2cSettledFrameEqualsAFreshCard
    || !checks.ac2cLiveAreaLabelsEqualAFreshCard) {
    // Validate prints only `diagnostic` lines and the tail of a failed smoke.
    const judged = await page.evaluate(() => {
      const { ac2cJudged, ac2cLiveAreas, ac2cOracle } = window.__hp744.diag;
      return { ...ac2cJudged, liveAreas: ac2cLiveAreas, referenceAreas: ac2cOracle?.areas };
    });
    console.log(`diagnostic ac2c: ${JSON.stringify(judged)}`);
  }
}

// ======== AC7 (#769/#1454): prepared restore in a full pool builds nothing ===
Object.assign(checks, await page.evaluate(async () => {
  const card = window.__card;
  const hp = window.__hpTest;
  const guard = window.__hpSwitchCycleGuard;
  const out = {};
  await hp.setMode('view');
  await hp.switchSpace('garden');
  const gardenKey = card._wallUnionCache?.key;
  await hp.switchSpace('f1');
  const f1Key = card._wallUnionCache?.key;
  const pool = card._wallUnionPool;
  out.ac7BothFloorsPooled = !!gardenKey && !!f1Key && pool.has(gardenKey) && pool.has(f1Key);
  // The planted state of the contract (#769 AC7): no product path evicts one
  // floor's union while its contours stay warm on a two-floor plan, so the pool
  // is filled by hand. Read-only everywhere else.
  pool.delete(gardenKey); // private-ok: #769 AC7 planted eviction of garden's union
  for (let filler = 0; pool.size < 8; filler++) {
    pool.set(`filler-${filler}`, { key: `filler-${filler}`, value: null }); // private-ok: #769 AC7 fills the LRU to its limit
  }
  const f1Entry = pool.get(f1Key);
  pool.delete(f1Key); // private-ok: #769 AC7 keeps the shown floor most recent
  pool.set(f1Key, f1Entry); // private-ok: #769 AC7 keeps the shown floor most recent
  out.ac7PoolFullWithoutGarden = pool.size === 8 && !pool.has(gardenKey) && pool.has(f1Key);
  const sizesBefore = guard.snapshot(card);
  const buildsBefore = guard.builds(card);
  const preparedHitsBefore = card.houseplanFloorCacheDiagnostics().cache.memoryHits;
  const switches = 4;
  for (let index = 0; index < switches; index++) await hp.switchSpace(index % 2 ? 'f1' : 'garden');
  const sizesAfter = guard.snapshot(card);
  const buildsAfter = guard.builds(card);
  const verdict = guard.judge({ before: buildsBefore, after: buildsAfter, switches });
  out.ac7TheWarmCycleBuildsNoUnion = buildsAfter.wallUnion - buildsBefore.wallUnion;
  out.ac7PreparedFrameRestoresEvictedUnion = card.houseplanFloorCacheDiagnostics().cache.memoryHits > preparedHitsBefore;
  out.ac7ItsContoursAndFloorsStayWarm = [
    buildsAfter.innerContour - buildsBefore.innerContour, buildsAfter.cleanFloor - buildsBefore.cleanFloor,
  ];
  out.ac7TheUnionIsBackAndOneEntryEvicted = pool.has(gardenKey) && pool.size === 8;
  out.ac7EverySizeStays = JSON.stringify(sizesAfter) === JSON.stringify(sizesBefore);
  // The guard before #769: green, nothing grew.
  out.ac7TheSizeGuardSeesNothing = Object.keys(sizesAfter).filter((key) => sizesAfter[key] > sizesBefore[key]);
  out.ac7TheDecisionAcceptsPreparedRestore = verdict.failures;
  return out;
}));

// #1098: one-room area/backdrop oracle observes values as well as warm keys.
Object.assign(checks, await page.evaluate(async () => {
 const c=window.__card,hp=window.__hpTest,out={},counter=()=>({...c._floorCacheBuilds,contacts:c._deviceContacts.work.rebuilds});
 const cfg={id:'cache1098',title:'Cache',coordinate_version:1,cell_cm:1,view_box:[0,0,1,1],
  rooms:[{id:'one',poly:[[.1,.1],[.6,.1],[.6,.6],[.1,.6]]}],wall_segments:[],
  stairs:[{id:'area-stair',kind:'straight',x:.3,y:.3,angle:0,direction:'forward',length:.2,width:.1}],
  plan_url:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/%3E',plan_aspect:2};
 await hp.setMode('view');await hp.setServerConfig(old=>({...old,spaces:[cfg],markers:[]}));await hp.setLayout({});
 const area=()=>c._roomArea(c._spaceModel().rooms[0]),beforeArea=area();
 const fields=['wallUnion','physicalBodies','innerContour','contacts'];
 const assertWarm=(name,before)=>{const after=counter();out[name]=fields.every(k=>after[k]===before[k]);return after;};
 let before=counter();
 const cleanBuilds=()=>{const d=c.houseplanFloorCacheDiagnostics();return d.main.cleanFloorGeometry
  +d.cache.producers.reduce((n,p)=>n+(p.counts.cleanFloorGeometry||0),0);};
 const workerBefore=cleanBuilds();
 await hp.setServerConfig(old=>{old.spaces[0].stairs[0].x=.6;old.spaces[0].stairs[0].y=.6;});
 const nextArea=area();let after=assertWarm('ac1098StairCommitKeepsMasonryAndContacts',before);
 out.ac1098StairBuildsOneCleanFloor=cleanBuilds()-workerBefore===1;
 const fresh=await window.__hp744.oracle(structuredClone(c._serverCfg),'cache1098');
 out.ac1098StairAreaIsFreshAndChanged=fresh.ready&&nextArea===fresh.areas.one&&nextArea!==beforeArea;
 before=counter();await hp.setServerConfig(old=>old);area();after=assertWarm('ac1098CanonicalAckKeepsMasonryAndContacts',before);
 out.ac1098AckKeepsCleanFloor=after.cleanFloor===before.cleanFloor;
 before=counter();await hp.setServerConfig(old=>{old.spaces[0].led_strips=[{id:'source',points:[[.2,.2],[.3,.2]],marker:null}];});
 area();after=assertWarm('ac1098LedCommitKeepsMasonryAndContacts',before);out.ac1098LedKeepsCleanFloor=after.cleanFloor===before.cleanFloor;
 const attrs=()=>{const image=c.renderRoot.querySelector('image[data-hp="backdrop"]');return ['x','y','width','height','transform'].map(k=>image?.getAttribute(k));};
 const oldAttrs=attrs();before=counter();
 await hp.setServerConfig(old=>Object.assign(old,{spaces:old.spaces.map(s=>({...s,plan_x:.07,plan_y:.09,plan_scale_x:1.2,plan_scale_y:.8,plan_angle:30}))}));
 const r=c._spaceModel().bg,shown=attrs();
 // The independent formula of planRect for aspect2, these known scales/offsets.
 const expected=['14','68','240','80','rotate(30 670 540) scale(5)'];
 out.ac1098BackdropAttrsAreFresh=JSON.stringify(shown)===JSON.stringify(expected)&&JSON.stringify(shown)!==JSON.stringify(oldAttrs)
  &&r.x===70&&r.y===340&&r.w===1200&&r.h===400&&r.angle===30;
 area();after=assertWarm('ac1098BackdropCommitKeepsMasonryAndContacts',before);out.ac1098BackdropKeepsCleanFloor=after.cleanFloor===before.cleanFloor;
 return out;
}));
checkAll(checks, {
  ac1GardenVisitBuildsNothingByCounter: { wallUnion: 0, innerContour: 0, cleanFloor: 0 },
  ac8aHostRendersMidDragBuildNoUnion: 0,
  ac8cTheDragNeverRebuildsTheBodies: 0,
  ac8bCancelAndViewBuildNoUnionBodiesContoursOrFloors: [0, 0, 0, 0],
  ac7TheWarmCycleBuildsNoUnion: 0,
  ac7PreparedFrameRestoresEvictedUnion: true,
  ac7ItsContoursAndFloorsStayWarm: [0, 0],
  ac7TheSizeGuardSeesNothing: [],
  ac7TheDecisionAcceptsPreparedRestore: [],
  ac1GardenVisitBuildsNoWallUnion: 0,
  ac1GardenVisitBuildsNoContour: 0,
  ac1GardenVisitBuildsNoCleanFloor: 0,
  ac2bGardenCleanFloorsKept: [],
});
if (process.env.HP_744_DIAG) console.log(JSON.stringify(await page.evaluate(() => window.__hp744.diag), null, 1));
await finish(browser, checks);
