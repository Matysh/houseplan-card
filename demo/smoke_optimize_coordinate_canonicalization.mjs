// #223/#248/#291: explicit Optimize removes stored ULP noise once and stays a
// no-op after the lattice-aware backend write, event reload and cold reload.
import { launch, checkAll, finish } from './serve.mjs';
import { exposeCurrentGraph } from './helpers/graph-fixture.mjs';

const { page, browser } = await launch({ width: 920, height: 840 });
await exposeCurrentGraph(page);
const out = await page.evaluate(async () => {
  const result = {};
  const card = window.__card;
  const noisyFloor = [
    [[0.46666666666666673, 0.7083333333333334], [0.6125, 0.9],
      [0.4666666666666667, 1], [0.46666666666666673, 0.9]],
    [[0.1625, 0.3], [0.3458333333333333, 0],
      [0.46666666666666673, 1], [0.3458333333333333, 1]],
    [[0.7, 0], [0.8, 0], [0.8, 0.7083333333333334], [0.7, 0.7083333333333334]],
    [[0.7, 0.7083333333333335], [0.8, 0.7083333333333335], [0.8, 1], [0.7, 1]],
    [[0.85, 0], [0.9, 0], [0.9, 0.4], [0.85, 0.4]],
    [[0.85, 0.5], [0.9, 0.5], [0.9, 1], [0.85, 1]],
  ];
  const original = await window.__currentGraph({
    model_version: 6,
    spaces: [{
      id: 'noisy', title: 'Noisy floor', coordinate_version: 1, view_box: [0, 0, 5, 5],
      // The persisted floor is already migrated, but can still contain tiny
      // near-lattice error from editing or from a converted historical plan.
      rooms: noisyFloor.map((poly, room) => ({
        id: `room-${room}`, poly: poly.map(([x, y], vertex) => [
          Math.round(x * 1200) / 240 + (room >= 3 && vertex === 2 ? 2e-8 : 0),
          Math.round(y * 1200) / 240,
        ]),
      })),
      future: { kept: true },
    }],
    markers: [], settings: {},
  });
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const canonicalScalar = (value) => {
    const sign = value < 0 || Object.is(value, -0) ? -1 : 1;
    const result = sign * (Math.floor(Math.abs(value) * 1e9 + 0.5) / 1e9);
    return result === 0 ? 0 : result;
  };
  const canonicalCoordinate = (value) => {
    const scaled = value * 240;
    const nearest = Math.round(scaled);
    if (Math.abs(scaled - nearest) < 1e-4) return nearest / 240 || 0;
    return canonicalScalar(value);
  };
  const canonicalConfig = (source) => {
    const value = clone(source);
    for (const space of value.spaces || []) {
      for (const room of space.rooms || []) {
        if (room.poly) room.poly = room.poly.map(([x, y]) => [
          canonicalCoordinate(x), canonicalCoordinate(y),
        ]);
      }
    }
    return value;
  };
  const canonicalLayout = (source) => Object.fromEntries(Object.entries(clone(source))
    .map(([id, pos]) => [id, {
      ...pos, x: canonicalCoordinate(pos.x), y: canonicalCoordinate(pos.y),
    }]));
  const isCanonical = (value) => value === canonicalCoordinate(value);
  let serverConfig = clone(original), serverLayout = {}, backup = null;
  let configRev = card._cfgRev, layoutRev = card._layoutRev;
  let lastToast = '';
  const sent = [];
  const baseCall = card.hass.callWS.bind(card.hass);
  card.hass = {
    ...card.hass,
    callWS: async (message) => {
      if (message.type === 'houseplan/plan/optimize') {
        sent.push(message.type);
        backup = {
          config: canonicalConfig(serverConfig), layout: canonicalLayout(serverLayout),
        };
        serverConfig = canonicalConfig(message.config);
        serverLayout = canonicalLayout(message.layout);
        configRev++; layoutRev++;
        return { ok: true, config_rev: configRev, layout_rev: layoutRev, can_undo: true };
      }
      if (message.type === 'houseplan/plan/optimize_undo') {
        sent.push(message.type);
        serverConfig = clone(backup.config); serverLayout = clone(backup.layout);
        configRev++; layoutRev++;
        return { ok: true, config_rev: configRev, layout_rev: layoutRev, can_undo: false };
      }
      if (message.type === 'houseplan/config/get')
        return {
          config: clone(serverConfig), rev: configRev, can_write: true, coordinate_api: 1,
          can_optimize_undo: !!backup, undo_kind: backup ? 'optimize' : null,
        };
      if (message.type === 'houseplan/layout/get')
        return { layout: clone(serverLayout), rev: layoutRev };
      return baseCall(message);
    },
  };
  const baseToast = card._showToast.bind(card);
  card._showToast = (message) => { lastToast = message; baseToast(message); };
  card._config = { ...card._config, language: 'en' };
  card._serverCfg = clone(original); card._layout = {};
  card._modelCache = null; card._frame = null; card._space = 'noisy';
  card.requestUpdate(); await card.updateComplete;

  await card._editorRuntime.optimizePlans.open(); await card.updateComplete;
  const preview = card._alignDialog;
  const previewText = card.renderRoot.querySelector('hp-dialog .body')?.textContent || '';
  result.previewOffersInvisibleCleanup = !!preview?.changed
    && preview.report.moved === 0
    // Three displaced source values occur ten times in the stored graph and
    // its room and wall projections.
    && preview.report.coordsCanonicalized === 0
    && preview.report.latticeCoordinatesCanonicalized === 10
    && preview.report.maxShift === 0
    && preview.report.maxShiftCm === 0
    && preview.report.latticeMaxShiftCm > 0;
  result.previewNamesLatticeWorkAndSpace = previewText.includes(
    'Noisy coordinate values canonicalized:',
  ) && previewText.includes('maximum movement:')
    && previewText.includes('Noisy floor: coordinate values canonicalized:')
    && previewText.includes('off-grid values left unchanged: 0.');
  result.previewKeepsSubMillimetrePrecision = /maximum movement: [0-9.]+e-[0-9]+ cm/.test(
    previewText,
  );
  result.previewOffersApply = !!card.renderRoot.querySelector('hp-dialog .btn.on');
  result.previewDoesNotWrite = sent.length === 0
    && JSON.stringify(card._serverCfg) === JSON.stringify(original);

  card._alignDialog = null; await card.updateComplete;
  result.cancelDoesNotWrite = sent.length === 0
    && JSON.stringify(card._serverCfg) === JSON.stringify(original);

  await card._editorRuntime.optimizePlans.open(); await card.updateComplete;
  await card._editorRuntime.optimizePlans.run(); await card.updateComplete;
  result.applyUsesOneAtomicWrite = sent.filter((type) => type === 'houseplan/plan/optimize').length === 1;
  result.applyStoresOnlyCanonicalRoomCoordinates = card._serverCfg.spaces[0].rooms
    .every((room) => room.poly.every(([x, y]) => isCanonical(x) && isCanonical(y)));
  result.applyGeometryEqualsBackendTarget = card._serverCfg.model_version === serverConfig.model_version
    && JSON.stringify(card._serverCfg.spaces) === JSON.stringify(serverConfig.spaces);
  result.applyLayoutEqualsBackendTarget = JSON.stringify(card._layout)
    === JSON.stringify(serverLayout);
  result.applyPreservesUnknownFields = card._serverCfg.spaces[0].future?.kept === true;
  result.resultExplainsZeroMoveCleanup = card._alignDialog?.phase === 'result'
    && card._alignDialog.report.latticeCoordinatesCanonicalized > 0
    && !card.renderRoot.querySelector('hp-dialog')?.textContent.includes('0 records maintained');

  await Promise.all([card._reloadConfigOnly(true), card._reloadLayoutOnly()]);
  await window.__hpTest.settled();
  await card._editorRuntime.optimizePlans.open(); await card.updateComplete;
  result.serverEventReloadIsExactNoOp = card._alignDialog?.changed === false
    && card._alignDialog.report.latticeCoordinatesCanonicalized === 0
    && !card.renderRoot.querySelector('hp-dialog .btn.on');
  card._alignDialog = null; await card.updateComplete;

  // #824: a cold card really loads; clearing a live card's private fields can
  // race its already-running automatic intake, whose duplicate read coalesces.
  const cold = document.createElement('houseplan-card');
  cold.setConfig({ type: 'custom:houseplan-card', floor: 'noisy', title: 'Cold canonical fixture' });
  cold.hass = card.hass;
  document.body.append(cold);
  const deadline = performance.now() + 6000;
  while ((!cold._loadOk || cold._booting) && performance.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 16));
  }
  await cold._ensureEditorRuntime();
  await cold._editorRuntime.optimizePlans.open(); await cold.updateComplete;
  result.coldReloadIsExactNoOp = cold._loadOk && cold._alignDialog?.changed === false
    && cold._alignDialog.report.latticeCoordinatesCanonicalized === 0
    && !cold.renderRoot.querySelector('hp-dialog .btn.on');
  cold.remove();

  await card._undoPlanOptimization(); await card.updateComplete;
  result.undoUsesServerSnapshot = sent.filter((type) => type === 'houseplan/plan/optimize_undo').length === 1;
  const canonicalOriginal = canonicalConfig(original);
  result.undoRestoresCanonicalSnapshot = card._serverCfg.model_version === canonicalOriginal.model_version
    && JSON.stringify(card._serverCfg.spaces) === JSON.stringify(canonicalOriginal.spaces);
  result.undoIsOneDeep = card._canOptimizeUndo === false;
  return { checks: result, report: preview?.report };
});

if (!out.checks.previewOffersInvisibleCleanup) console.log('actual Optimize report', out.report);
await finish(browser, checkAll(out.checks));
