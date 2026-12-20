/** Issue #173/#478: Walls use canonical partitions and session-only chains. */
import { launch, checkAll, finish } from './serve.mjs';
import { isDeepStrictEqual } from 'node:util';

const { page, browser } = await launch({ width: 1100, height: 820 }, 1);
// Restoring an object can change its property insertion order. Compare every
// field strictly, including all ordered arrays, rather than JSON key order.
await page.exposeFunction('sameWallToolState', (before, after) => isDeepStrictEqual(before, after));
page.on('console', message => {
  if (message.text().startsWith('ROOM_PROOF_ROLLBACK ')) console.log(message.text());
});

const result = await page.evaluate(async () => {
  const out = {};
  const card = window.__card;
  const root = () => card.shadowRoot || card.renderRoot;
  const update = async () => { card.requestUpdate(); await card.updateComplete; };
  const space = () => card._serverCfg.spaces[0];
  const keyDown = async (key, init = {}) => {
    window.dispatchEvent(new KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true, ...init,
    }));
    await update();
  };
  const click = async (x, y) => {
    const stage = root().querySelector('.stage');
    const rect = stage.getBoundingClientRect();
    const view = card._viewOr(card._baseVb());
    card._markupClick(new MouseEvent('click', {
      clientX: rect.left + ((x - view.x) / view.w) * rect.width,
      clientY: rect.top + ((y - view.y) / view.h) * rect.height,
      bubbles: true, cancelable: true,
    }));
    await update();
  };
  const reset = async () => {
    card._serverCfg = {
      model_version: 10,
      spaces: [{
        id: 'walls', title: 'Walls', cell_cm: 5, view_box: [0, 0, 1, 0.7],
        rooms: [], wall_segments: [], partitions: [], openings: [], wall_columns: [],
      }],
      markers: [], settings: {},
    };
    card._space = 'walls'; card._layout = {}; card._cfgEpoch++;
    card._modelCache = null; card._frame = null; card._geometryHistory.clear();
    card._path = []; card._activeWallChainId = null;
    card._activeWallChainPartitionIds = []; card._wallChainSegmentCms = [];
    card._wallChainRedo = []; card._wallFaceBatch = null; card._roomDialog = false;
    card._toast = ''; await window.__hpTest.setMode('plan'); card._tool = 'draw';
    await update();
  };
  const draw = async (points, cms = []) => {
    card._drawWallField = String(cms[0] ?? 15);
    await click(...points[0]);
    for (let index = 1; index < points.length; index++) {
      card._drawWallField = String(cms[index - 1] ?? 15);
      await click(...points[index]);
    }
  };
  const rejectCreatedRoomProof = async action => {
    // Room commits now prove their explicit graph candidate directly, rather
    // than asking the host's old render-model cache for a nullable model.
    // Invoke the actual physical checker first, then inject a producer failure
    // at that supported boundary. Never fabricate a successful proof.
    const original = card._checkSpacePhysicalGeometry;
    const observed = { calls: 0, otherwiseValid: true };
    card._checkSpacePhysicalGeometry = function (config, id, capture) {
      const actual = original.call(this, config, id, capture);
      if (config.spaces.find(space => space.id === id)?.rooms.length) {
        observed.calls++;
        observed.otherwiseValid &&= actual.ok === true;
        throw Error('injected current physical-producer failure');
      }
      return actual;
    };
    try { await action(); await update(); }
    finally { card._checkSpacePhysicalGeometry = original; }
    return observed;
  };

  await reset();
  const toolbarLabels = [...root().querySelectorAll(
    '.planbar .editbar-tools > button, .wallsgroup > button',
  )].map((button) => (button.textContent || '').trim());
  out.oneWallsButton = toolbarLabels.filter((label) => ['Walls', 'Стены'].includes(label)).length === 1;
  out.partitionButtonRemoved = !toolbarLabels.some((label) => ['Partition', 'Перегородка'].includes(label));
  const rooms = root().querySelector('[data-editor-group="rooms"]');
  rooms?.click(); await update();
  out.splitRemains = !!root().querySelector('[data-group-item="split"]');
  rooms?.click(); await update();

  await draw([[100, 100], [300, 100], [300, 250]], [12, 23]);
  out.eachAcceptedSegmentIsCanonical = space().partitions.length === 2
    && JSON.stringify(space().partitions.map((item) => item.cm)) === JSON.stringify([12, 23])
    && card._activeWallChainPartitionIds.length === 2
    && !('room_drafts' in space());
  const historyBeforeFinish = card._geometryHistory.undoName;
  card._activateMarkupTool('select'); await update();
  out.toolChangeOnlyEndsSession = space().partitions.length === 2
    && card._path.length === 0 && card._activeWallChainPartitionIds.length === 0
    && card._geometryHistory.undoName === historyBeforeFinish;

  await reset();
  await draw([[100, 100], [300, 100], [300, 250]], [12, 23]);
  const beforeEscape = JSON.stringify(space().partitions);
  await keyDown('Escape');
  out.escapeKeepsAcceptedWalls = card._tool === 'draw' && card._path.length === 0
    && JSON.stringify(space().partitions) === beforeEscape;
  const afterFirstEscape = JSON.stringify(space());
  await keyDown('Escape');
  out.repeatedEscapeIsNoop = JSON.stringify(space()) === afterFirstEscape;

  await reset();
  const beforeFirstPoint = JSON.stringify(space());
  await click(200, 200); await keyDown('Escape');
  out.escapeDropsOnlyTransientFirstPoint = card._path.length === 0
    && space().partitions.length === 0 && JSON.stringify(space()) === beforeFirstPoint;

  await reset();
  await draw([[100, 450], [300, 450], [300, 650]]);
  await keyDown('z', { code: 'KeyZ', ctrlKey: true });
  out.ctrlZRemovesLastAcceptedWall = space().partitions.length === 1
    && card._path.length === 2 && card._activeWallChainPartitionIds.length === 1;

  await reset();
  await draw([[100, 100], [300, 100], [300, 300], [100, 300], [100, 100]]);
  out.closedFaceOpensDialog = card._roomDialog && card._wallFaceBatch?.candidates.length === 1
    && space().partitions.length === 4;
  card._nameSel = 'Graph room'; card._saveRoom(); await update();
  out.acceptConsumesCoincidentPartitions = space().rooms.length === 1
    && space().rooms[0].name === 'Graph room' && !space().partitions?.length
    && !('room_drafts' in space());

  await reset();
  await draw([[500, 100], [700, 100], [700, 300], [500, 300], [500, 100]]);
  const beforeCancel = JSON.stringify(space().partitions);
  card._roomDialogCancel(); await update();
  out.cancelKeepsWallsAndRestoresSession = !card._roomDialog && !card._wallFaceBatch
    && JSON.stringify(space().partitions) === beforeCancel
    && card._path.length === 5 && card._activeWallChainPartitionIds.length === 4;

  await reset();
  await draw([[100, 100], [300, 100], [300, 300], [100, 300], [100, 100]]);
  const geometryBeforeNullModel = structuredClone(space());
  const faceHistoryBeforeProof = card._geometryHistory.size;
  const faceProof = await rejectCreatedRoomProof(() => {
    card._nameSel = 'Must roll back'; card._saveRoom();
  });
  out.roomFailureReachesCurrentPhysicalProof = faceProof.calls === 1 && faceProof.otherwiseValid;
  out.nullModelRollsBackWholeRoomMutation = await window.sameWallToolState(space(), geometryBeforeNullModel)
    && space().rooms.length === 0 && card._path.length === 0
    && card._activeWallChainPartitionIds.length === 0
    && !card._roomDialog && !card._wallFaceBatch
    && card._geometryHistory.size === faceHistoryBeforeProof;
  if (!out.nullModelRollsBackWholeRoomMutation) console.log('ROOM_PROOF_ROLLBACK', JSON.stringify({ phase: 'face', before: geometryBeforeNullModel, after: space(),
    path: card._path, chainIds: card._activeWallChainPartitionIds, dialog: card._roomDialog,
    batch: !!card._wallFaceBatch, historyBefore: faceHistoryBeforeProof, historyAfter: card._geometryHistory.size }));

  await reset();
  card._path = [[100, 100], [300, 100], [300, 300], [100, 300], [100, 100]];
  card._wallChainSegmentCms = [15, 15, 15]; card._closingWallCm = 15;
  const classicBeforeNullModel = structuredClone(space());
  const classicHistoryBeforeProof = card._geometryHistory.size;
  const classicProof = await rejectCreatedRoomProof(() => {
    card._nameSel = 'Classic must roll back'; card._commitRoom();
  });
  out.classicFailureReachesCurrentPhysicalProof = classicProof.calls === 1 && classicProof.otherwiseValid;
  out.classicNullModelRollsBackWholeRoomMutation = await window.sameWallToolState(space(), classicBeforeNullModel)
    && space().rooms.length === 0 && card._path.length === 5
    && card._geometryHistory.size === classicHistoryBeforeProof;
  if (!out.classicNullModelRollsBackWholeRoomMutation) console.log('ROOM_PROOF_ROLLBACK', JSON.stringify({ phase: 'classic', before: classicBeforeNullModel, after: space(),
    path: card._path, chainIds: card._activeWallChainPartitionIds, dialog: card._roomDialog,
    batch: !!card._wallFaceBatch, historyBefore: classicHistoryBeforeProof, historyAfter: card._geometryHistory.size }));

  await reset();
  space().partitions = [{
    id: 'foreign-overlap', a: [0.05, 0.25], b: [0.5, 0.25], cm: 15,
  }, {
    id: 'foreign-unrelated', a: [0.825, 0.8], b: [0.975, 0.8], cm: 15,
  }];
  card._cfgEpoch++; card._modelCache = null;
  await draw([[250, 250], [750, 250], [750, 750], [250, 750], [250, 250]]);
  out.partialOverlapOpensRoomDialog = !!card._roomDialog;
  card._nameSel = 'Partial overlap'; card._saveRoom(); await update();
  const acceptedPartitions = space().partitions || [];
  const tail = acceptedPartitions.find((item) => item.id === 'foreign-overlap');
  const unrelated = acceptedPartitions.find((item) => item.id === 'foreign-unrelated');
  const expectedForeign = {
    id: 'foreign-unrelated', a: [0.825, 0.8], b: [0.975, 0.8], cm: 15,
  };
  out.acceptSplitsOnlyCoincidentForeignInterval = (acceptedPartitions.length === 2
    && JSON.stringify(tail?.a) === JSON.stringify([0.05, 0.25])
    && JSON.stringify(tail?.b) === JSON.stringify([0.25, 0.25])
    && await window.sameWallToolState(unrelated, expectedForeign))
    || JSON.stringify(acceptedPartitions);
  await card._editorRuntime.optimizePlans.open(); await update();
  out.acceptedRoomIsOptimizeFixedPoint = card._alignDialog?.report?.partitionsReconciled === 0
    && card._alignDialog?.changed === false;
  return out;
});

await finish(browser, checkAll(result));
