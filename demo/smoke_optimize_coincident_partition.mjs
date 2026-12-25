// #276: production-bundle Preview -> Apply -> reload -> one-shot Undo for an
// exact partition which duplicates one solid shared room wall and hosts a door.
import { launch, checkAll, finish } from './serve.mjs';
import { exposeCurrentGraph } from './helpers/graph-fixture.mjs';

const { page, browser } = await launch({ width: 900, height: 820 });
await exposeCurrentGraph(page);
const out = await page.evaluate(async () => {
  const result = {};
  const card = window.__card;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const wallHostResolves = (space, opening) => opening.host?.kind === 'wall'
    && (space.wall_segments || []).some((segment) => segment.id === opening.host.id);
  const end = 5, sharedX = end / 2;
  const original = await window.__currentGraph({
    model_version: 7,
    spaces: [{
      id: 'coincident', title: 'Coincident', coordinate_version: 1, view_box: [0, 0, end, end],
      rooms: [
        { id: 'left', name: 'Left', area: null,
          poly: [[0, 0], [sharedX, 0], [sharedX, end], [0, end]] },
        { id: 'right', name: 'Right', area: null,
          poly: [[sharedX, 0], [end, 0], [end, end], [sharedX, end]] },
      ],
      walls: [{
        key: '2500.000000,2500.000000@1.5706',
        a: [sharedX, 0], b: [sharedX, end], cm: 20,
      }],
      partitions: [{ id: 'redundant', a: [sharedX, 0], b: [sharedX, end], cm: 20 }],
      openings: [{
        id: 'door', type: 'door', x: 0, y: 0, angle: 0, length: 1,
        contact: 'binary_sensor.test_door', lock: 'lock.test_door', flip_h: true,
        host: { kind: 'partition', id: 'redundant', t: 0.5 },
      }],
    }],
    markers: [], settings: {},
  });

  let serverConfig = clone(original), serverLayout = {}, backup = null;
  // #896: the custom optimizer and the ordinary Thickness Save share one
  // coherent wire store. A GET-only rev=3 used to conflict with base rev=1.
  const { createFixtureStore } = await import('/fixture-state.js');
  const store = createFixtureStore(serverConfig, serverLayout, () => {}, {
    configRevision: card._cfgRev, layoutRevision: card._layoutRev, coordinateApi: 1,
  });
  const sent = [];
  const baseCall = card.hass.callWS.bind(card.hass);
  card.hass = {
    ...card.hass,
    callWS: async (message) => {
      if (message.type === 'houseplan/plan/optimize') {
        sent.push(message.type);
        backup = { config: clone(serverConfig), layout: clone(serverLayout) };
        serverConfig = clone(message.config); serverLayout = clone(message.layout);
        return { ok: true, config_rev: store.pushConfig(serverConfig),
          layout_rev: store.pushLayout(serverLayout), can_undo: true, config: clone(serverConfig), layout: clone(serverLayout) };
      }
      if (message.type === 'houseplan/plan/optimize_undo') {
        sent.push(message.type);
        serverConfig = clone(backup.config); serverLayout = clone(backup.layout);
        backup = null;
        return { ok: true, config_rev: store.pushConfig(serverConfig),
          layout_rev: store.pushLayout(serverLayout), can_undo: false };
      }
      if (message.type === 'houseplan/config/get')
        return { ...store.handle(message), can_optimize_undo: !!backup };
      const response = store.handle(message);
      if (response !== undefined) {
        serverConfig = store.handle({ type: 'houseplan/config/get' }).config;
        serverLayout = store.handle({ type: 'houseplan/layout/get' }).layout;
        return response;
      }
      return baseCall(message);
    },
  };

  card._serverCfg = clone(original); card._layout = {};
  card._modelCache = null; card._frame = null; card._space = 'coincident';
  card.requestUpdate(); await card.updateComplete;

  await card._editorRuntime.optimizePlans.open(); await card.updateComplete;
  const preview = card._alignDialog;
  const previewSpace = preview?.config?.spaces?.[0];
  result.previewIsExact = !!preview?.changed && preview.preflight?.ok === true
    && preview.report.partitionsReconciled === 1
    && preview.report.openingsRehosted === 1
    && preview.config.model_version === 11
    && Array.isArray(previewSpace.partitions) && previewSpace.partitions.length === 0
    && wallHostResolves(previewSpace, previewSpace.openings[0]);
  result.previewDoesNotWrite = sent.length === 0
    && JSON.stringify(card._serverCfg) === JSON.stringify(original);
  result.reportRendersBothCounters = card.renderRoot.querySelectorAll('hp-dialog .alignmsg').length >= 2;

  await card._editorRuntime.optimizePlans.run(); await card.updateComplete;
  const applied = card._serverCfg.spaces[0];
  result.applyUsesOneAtomicWrite = sent.filter((type) => type === 'houseplan/plan/optimize').length === 1;
  result.applyKeepsOpeningFields = Array.isArray(applied.partitions) && applied.partitions.length === 0
    && wallHostResolves(applied, applied.openings[0])
    && applied.openings[0].id === 'door'
    && applied.openings[0].contact === 'binary_sensor.test_door'
    && applied.openings[0].lock === 'lock.test_door'
    && applied.openings[0].flip_h === true
    && Math.abs(applied.openings[0].x - sharedX) < 1e-9
    && Math.abs(applied.openings[0].y - end / 2) < 1e-9;
  result.applyEnablesUndo = card._canOptimizeUndo === true;

  await card._loadFromServer(); await card.updateComplete;
  result.reloadKeepsCanonicalBody = Array.isArray(card._serverCfg.spaces[0].partitions) && card._serverCfg.spaces[0].partitions.length === 0
    && wallHostResolves(card._serverCfg.spaces[0], card._serverCfg.spaces[0].openings[0]);

  await card._undoPlanOptimization(); await card.updateComplete;
  result.undoRestoresHostedPartition = JSON.stringify(card._serverCfg.spaces[0].partitions)
      === JSON.stringify(original.spaces[0].partitions)
    && JSON.stringify(card._serverCfg.spaces[0].openings)
      === JSON.stringify(original.spaces[0].openings)
    && card._canOptimizeUndo === false;

  // Undo restored the legacy v7 body. Let its real adoption/migration write
  // finish before asking for a NEW preview: #892 correctly refuses a preview
  // whose frozen source changes while its pending writes are being joined.
  // This observer neither flushes nor cancels that write. The stale-preview
  // refusal itself remains covered by smoke_optimize_context's held Save.
  await window.__hpTest.waitForWrites();

  // Apply once more and prove the ordinary shared wall is no longer hidden
  // underneath an independent-wall blocker in the remaining Thickness tool.
  await card._editorRuntime.optimizePlans.open(); await card.updateComplete;
  await card._editorRuntime.optimizePlans.run(); await card.updateComplete;
  result.secondApplyWasAccepted = sent.filter((type) => type === 'houseplan/plan/optimize').length === 2;
  const beforeThickness = card._serverCfg.spaces[0];
  result.thicknessStartsOnCanonicalBody = Array.isArray(beforeThickness.partitions) && beforeThickness.partitions.length === 0
    && wallHostResolves(beforeThickness, beforeThickness.openings[0]);
  card._setMode('plan'); card._markup = true;
  card._modelCache = null; card.requestUpdate(); await card.updateComplete;
  card._tool = 'wallthick';
  card._wallThickClick([sharedX * 1000, end * 500]);
  result.thicknessToolSelectsCanonicalWall = !!card._wallDialog;
  card._wallDialog = { ...card._wallDialog, value: '10' };
  card._wallThickApply(false); await card.updateComplete;
  await window.__hpTest.waitForWrites();
  const finalSpace = card._serverCfg.spaces[0];
  result.thicknessChangesSingleBody = Array.isArray(finalSpace.partitions) && finalSpace.partitions.length === 0
    && finalSpace.walls.length === 1 && finalSpace.walls[0].cm === 10
    && wallHostResolves(finalSpace, finalSpace.openings[0]);
  return result;
});

await finish(browser, checkAll(out));
