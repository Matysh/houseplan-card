/** #314/#478: legacy drafts migrate once; current wall writes keep stable IDs. */
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1720, height: 1000 });
await page.exposeFunction('v8NativeClick',({x,y})=>page.mouse.click(x,y));

const result = await page.evaluate(async () => {
  const out = {};
  const diagnostics = {};
  const card = window.__card;
  const clone = (value) => structuredClone(value);
  const sleep = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
  let server;
  let rev = 1;
  let writes = [];
  let rejectNext = false;
  const scale=5; // physical source projection; preserve the legacy graph model version below
  const fallback = card.hass.callWS.bind(card.hass);
  card.hass = { ...card.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/set') {
      writes.push(clone(message.config));
      if (rejectNext) {
        rejectNext = false;
        const error = new Error('server rejected wall'); error.code = 'invalid_format';
        throw error;
      }
      server = clone(message.config); rev += 1;
      return { ok:true,rev,config:clone(server) };
    }
    if(message.type==='houseplan/config/get')return {config:clone(server),rev,coordinate_api:1,can_write:true,plan_graph_api:1,graph_change_api:2};
    if (message.type==='houseplan/layout/get')return {layout:{},rev:1};
    return fallback(message);
  } };
  const current = () => ({
    model_version: 10,
    spaces: [{
      id:'wall-write',title:'Wall write',coordinate_version:1,view_box:[0,0,scale,.7*scale],
      rooms: [], wall_segments: [], partitions: [], openings: [], wall_columns: [],
    }],
    markers: [], settings: { filter_seeded: true },
  });
  const reset = async (config = current()) => {
    card._saveConfigDebounced.cancel();
    await card._writeChain.catch(() => undefined);
    server = clone(config); rev = 1; writes = []; rejectNext = false;
    card._serverCfg = clone(config); card._cfgRev = rev; card._cfgContentFingerprint = '';
    card._pendingPhysicalWrites.clear(); card._geometryHistory.clear();
    card._space = config.spaces[0].id; card._layout = {}; card._cfgEpoch++;
    card._modelCache = null; card._frame = null; card._path = [];
    card._activeWallChainId = null; card._activeWallChainPartitionIds = [];
    card._wallChainSegmentCms = []; card._wallChainRedo = [];
    await card._loadFromServer();
    await window.__hpTest.setMode('plan');
    await window.__hpTest.setTool('draw');
    card._drawWallField='15';
    card._fitAll();
    await window.__hpTest.settled();
  };
  const settle = async () => {
    card._saveConfigDebounced.flush();
    await card._writeChain.catch(() => undefined); await sleep(40);
    await card._writeChain.catch(() => undefined);
  };
  const click = async (x, y) => {
    const root=card.renderRoot,svg=root.querySelector('svg.plan-svg');
    const deadline=performance.now()+5000;
    while(card._cameraTransition.active||card._modeTransitionBusy){
      if(performance.now()>deadline)throw Error('Plan camera did not settle');
      await new Promise(r=>requestAnimationFrame(r));
    }
    const mapped=new DOMPoint(x*scale,y*scale).matrixTransform(svg.getScreenCTM());
    const hit=root.elementFromPoint(mapped.x,mapped.y);
    if(!hit?.closest('.stage')||hit.closest('button,input,select,hp-dialog'))
      throw Error(`Draw point outside the unobstructed scene (${mapped.x},${mapped.y}): ${hit?.localName}.${hit?.getAttribute('class')}`);
    await window.v8NativeClick({x:mapped.x,y:mapped.y});
    await window.__hpTest.settled();
  };

  const legacy = {
    model_version: 9,
    spaces: [{
      id:'legacy',title:'Legacy',coordinate_version:1,view_box:[0,0,scale,.7*scale],
      rooms: [], wall_segments: [], partitions: [],
      room_drafts: [{
        id:'draft',points:[[.1,.1],[.3,.1],[.3,.3]].map(point=>point.map(value=>value*scale)),
        segments: [{ id: 'legacy-edge-a', cm: 21 }, { id: 'legacy-edge-b', cm: 22 }],
      }],
    }],
    markers: [], settings: { filter_seeded: true },
  };
  await reset(legacy);
  await settle();
  // A boot-time preference write may precede the editor command. Require
  // every such receipt to carry the untouched v9 draft; grade the native
  // Draw on the first write that actually changes topology.
  const legacyCarrier = sp => JSON.stringify([sp.room_drafts,sp.rooms,sp.partitions,sp.wall_segments,sp.plan_graph]);
  const initialCarrier = legacyCarrier(legacy.spaces[0]);
  const stableAtOpen = legacyCarrier(card._serverCfg.spaces[0]) === initialCarrier
    && card._serverCfg.model_version === 9
    && writes.every(write=>write.model_version===9&&legacyCarrier(write.spaces[0])===initialCarrier);
  const bootWrites = writes.length;
  await click(500, 500); await click(700, 500); await settle();
  const migrated = card._serverCfg.spaces[0];
  diagnostics.firstWrite={stableAtOpen,bootWrites,version:card._serverCfg.model_version,writes:writes.map(w=>w.model_version),
    hasDraft:'room_drafts' in migrated,edges:migrated.plan_graph?.edges.length,
    partitions:migrated.partitions.map(p=>[p.id,p.cm])};
  // This stays a real v9 Draw write. Do not pre-migrate this seed: the absence
  // of legacy room_drafts must be proved in the actual live AND wire bodies.
  out.legacyDraftMigratesOnce = stableAtOpen && card._serverCfg.model_version === 11
    && !('room_drafts' in migrated)
    && writes.length === bootWrites + 1 && writes[bootWrites].model_version === 11
    && !('room_drafts' in writes[bootWrites].spaces[0])
    && migrated.plan_graph?.edges.length === 3
    && migrated.partitions.some((item) => item.id === 'legacy-edge-a' && item.cm === 21)
    && migrated.partitions.some((item) => item.id === 'legacy-edge-b' && item.cm === 22)
    && migrated.partitions.length === 3;
  const once = JSON.stringify(card._serverCfg);
  const preparedAgain = card._editorRuntimeOrThrow()._prepareConfigCandidate(card._serverCfg);
  out.currentMigrationIsIdempotent = JSON.stringify(card._serverCfg) === once
    && JSON.stringify(preparedAgain) === once;

  await reset();
  await click(100, 100); await click(300, 100); await settle();
  const firstId = server.spaces[0].partitions[0]?.id;
  out.firstAcceptedWallReachesBackend = typeof firstId === 'string' && !!firstId;
  await click(300, 300); await settle();
  out.secondWriteKeepsFirstIdentity = server.spaces[0].partitions.length === 2
    && server.spaces[0].partitions[0].id === firstId;
  card._undoPoint(); await settle();
  out.undoRemovesOnlyTerminalWall = server.spaces[0].partitions.length === 1
    && server.spaces[0].partitions[0].id === firstId;

  await reset();
  for (const point of [[200, 200], [400, 200], [400, 400], [200, 400], [200, 200]]) {
    await click(...point); await settle();
  }
  out.closeOffersRoomAfterPersistedTerminalWall = !!card._roomDialog
    && card._curSpaceCfg.partitions.length === 4;
  diagnostics.roomBeforeSave={dialog:!!card._roomDialog,batch:card._wallFaceBatch?.candidates.length??0,
    partitions:card._curSpaceCfg.partitions?.length,path:card._path};
  card._nameSel = 'Persisted room'; card._saveRoom(); await settle();
  await card._reloadConfigOnly(true);
  out.roomSurvivesReloadWithoutCarrierDebris = card._serverCfg.spaces[0].rooms
    .some((room) => room.name === 'Persisted room')
    && !card._serverCfg.spaces[0].partitions?.length
    && !('room_drafts' in card._serverCfg.spaces[0]);

  await reset();
  await click(100, 100);
  const beforeRejection = writes.length;
  rejectNext = true; await click(300, 100); await settle();
  out.rejectedWriteRollsBackOptimisticWall = !rejectNext
    && writes.length === beforeRejection + 1 && writes[beforeRejection].spaces[0].partitions.length === 1
    && !server.spaces[0].partitions.length && !card._serverCfg.spaces[0].partitions.length
    && card._path.length === 0 && card._activeWallChainPartitionIds.length === 0
    && card._pendingPhysicalWrites.size === 0;
  diagnostics.rejection={partitions:card._serverCfg.spaces[0].partitions.length,writes:writes.length,
    path:card._path.length,chain:card._activeWallChainPartitionIds.length,pending:card._pendingPhysicalWrites.size};
  return {out,diagnostics};
});

checkAll(result.out);
await finish(browser, result);
