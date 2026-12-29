/** Issues #132/#185/#186: hosted-opening lifecycle, continuity and jamb margin. */
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 960, height: 820 }, 1);
// #861: the physical owner is reached by native input, not a fabricated drag.
await page.exposeFunction('__partitionNativePhysical', async ({ from, to }) => {
  await page.mouse.move(from.x, from.y);
  if (!to) { await page.mouse.click(from.x, from.y); return; }
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.up();
});

const out = await page.evaluate(async () => {
  const result = {};
  const card = window.__card;
  const root = () => card.shadowRoot || card.renderRoot;
  const update = async () => { card.requestUpdate(); await card.updateComplete; await window.__hpTest.settled(); };
  // Fixture setup crosses the same explicit current writer as the UI. Never
  // edit a derived carrier or numeric t while retaining a contradictory graph/tq.
  const authored = async (intent, change) => {
    const before = card._geometrySnapshot();
    change(card._curSpaceCfg);
    if (!card._editorRuntime._commitPhysicalGeometry('Authored opening fixture', before, [], false, intent))
      throw new Error(`fixture intent ${intent.kind} refused: ${JSON.stringify(card._toast)}`);
    await update();
  };
  const physicalInput = async (from, to) => {
    await update();
    let previous = '', stable = 0;
    const deadline = performance.now() + 5000;
    while (stable < 3) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      const m = root().querySelector('.stage svg').getScreenCTM();
      const current = [m.a, m.b, m.c, m.d, m.e, m.f].join(',');
      stable = current === previous ? stable + 1 : 0;
      previous = current;
      if (performance.now() >= deadline) throw new Error('partition native fixture camera did not settle');
    }
    const m = root().querySelector('.stage svg').getScreenCTM();
    const screen = (point) => {
      const p = new DOMPoint(...point).matrixTransform(m);
      return { x: p.x, y: p.y };
    };
    await window.__partitionNativePhysical({ from: screen(from), to: to && screen(to) });
    await update();
  };
  const pointAfterOpening = (partition) => {
    const opening = card._curSpaceCfg.openings.find(item => item.host?.id === partition.id);
    const length = Math.hypot(partition.b[0] - partition.a[0], partition.b[1] - partition.a[1]);
    const gapEnd = opening.host.t + opening.length * 1000 / (2 * length);
    if (!(gapEnd < 1)) throw new Error('fixture needs a solid wall segment after its opening');
    const t = (3 + gapEnd) / 4;
    return [0, 1].map(axis => partition.a[axis] + (partition.b[axis] - partition.a[axis]) * t);
  };
  const pointIn = (point, body) => {
    let inside = false;
    for (let i = 0, j = body.length - 1; i < body.length; j = i++) {
      const a = body[i], b = body[j];
      if (((a[1] > point[1]) !== (b[1] > point[1]))
          && point[0] < ((b[0] - a[0]) * (point[1] - a[1])) / ((b[1] - a[1]) || 1e-12) + a[0])
        inside = !inside;
    }
    return inside;
  };

  card._serverCfg = {
    spaces: [{
      id: 'partition-openings', title: 'Partition openings', coordinate_version: 1, cell_cm: 1,
      view_box: [0, 0, 1, 1],
      rooms: [{
        id: 'room', name: 'Room', area: null,
        // Put the room settings control above the partition witness.
        poly: [[0.1, 0.02], [0.9, 0.02], [0.9, 0.64], [0.1, 0.64]],
      }],
      partitions: [{ id: 'host', a: [0.25, 0.5], b: [0.75, 0.5], cm: 15 }],
    }],
    markers: [], settings: {},
  };
  card._layout = {};
  card._space = 'partition-openings';
  card._modelCache = null;
  card._cfgEpoch++;
  let writes = 0;
  card._saveConfig = () => {
    writes++;
    card._cfgEpoch++;
    card._modelCache = null;
    card._physicalBodiesCache = null;
    card._planSnapGeometryCache = null;
    card.requestUpdate();
  };
  await window.__hpTest.setMode('plan');
  card._activateOpeningPlacement('door');
  await update();

  const centre = [500, 500];
  const candidate = card._resolveOpeningPlacement(centre);
  result.partitionCandidateCarriesStableHost = candidate?.host?.kind === 'partition'
    && candidate.host.id === 'host' && Math.abs(candidate.host.t - 0.5) < 1e-9;
  card._openingClick(centre);
  card._saveOpening();
  await update();
  let space = card._curSpaceCfg;
  let saved = space.openings?.[0];
  result.saveMaterializesHostAndCompatibilityGeometry = saved?.host?.id === 'host'
    && Math.abs(saved.host.t - 0.5) < 1e-9
    && Math.abs(saved.x - 0.5) < 1e-9
    && Math.abs(saved.y - 0.5) < 1e-9
    && !!root().querySelector(`[data-hp="opening"][data-id="${saved.id}"]`);

  const openingDialog = () => root().querySelector('hp-dialog[data-kind="opening"]');
  const hostedOpening = card._openingsR.find(opening => opening.id === saved.id);
  for (const [name, type, features] of [
    ['swingGate', 'gate', { version: 1, mechanism: 'swing' }],
    ['slidingGate', 'gate', { version: 1, mechanism: 'slide', slide_direction: 'end' }],
    ['door', 'door'],
    ['window', 'window'],
    ['passage', 'passage'],
  ]) {
    card._editOpening({ ...hostedOpening, type, opening_features: features });
    await update();
    const dialog = openingDialog();
    result[`healthyHostStartsWithOpeningType_${name}`] =
      dialog?.querySelector('.body')?.firstElementChild?.matches('label[for="optype"]') === true
      && !dialog.querySelector('[data-action="opening-rebind"]');
    card._openingDialog = null;
    await update();
  }

  const endpointCandidate = card._resolveOpeningPlacement([250, 500]);
  const endpointJamb = endpointCandidate?.target?.physicalHalfWidth || 0;
  const endpointX = 250 + (endpointCandidate?.renderedLength || 0) / 2 + endpointJamb;
  result.placementClampsToHalfThicknessJamb = !!endpointCandidate
    && Math.abs(endpointCandidate.x - endpointX) < 1e-6
    && Math.abs(endpointCandidate.host.t - (endpointX - 250) / 500) < 1e-9
    && !!endpointCandidate.measure.labels[0].text;

  // #1097: the direct jamb case enters the ordinary down handler instead
  // of fabricating a legacy owner without pointer/source/epoch identity.
  // Keep the original coordinate override until up flushes the queued move.
  const draggedId = saved.id;
  const runtime = card._editorRuntime, originalSvgPoint = runtime._svgPoint;
  card._opPointerDown(new PointerEvent('pointerdown', { pointerId: 186, clientX: 0, clientY: 0 }), saved);
  runtime._svgPoint = () => [250, 500];
  try {
    card._opPointerMove(new PointerEvent('pointermove', {
      pointerId: 186, clientX: 20, clientY: 0, bubbles: true,
    }), saved);
    card._opPointerUp(new PointerEvent('pointerup', { pointerId: 186, bubbles: true }), saved);
  } finally { runtime._svgPoint = originalSvgPoint; }
  await update();
  space = card._curSpaceCfg;
  saved = space.openings.find(opening => opening.id === draggedId);
  result.directDragStopsAtSameJambBoundary = Math.abs(saved.host.t - (endpointX - 250) / 500) < 1e-9
    && Math.abs(saved.x - endpointX / 1000) < 1e-9;

  card._editOpening(card._openingsR.find((opening) => opening.id === saved.id));
  card._openingDialog = { ...card._openingDialog, lengthCm: 600, lengthTouched: true };
  const beforeRejectedDialog = JSON.stringify(space.openings);
  const writesBeforeRejectedDialog = writes;
  const historyBeforeRejectedDialog = card._geometryHistory.size;
  await update();
  const jambWarning = openingDialog()?.querySelector('.habindingbanner[role="status"]');
  result.dialogShowsJambSpecificGuidance = !!jambWarning?.querySelector('ha-icon')
    && /Leave at least|Оставьте/.test(jambWarning.textContent);
  card._saveOpening();
  result.invalidLengthWritesNeitherConfigNorHistory = JSON.stringify(space.openings)
      === beforeRejectedDialog
    && writes === writesBeforeRejectedDialog
    && card._geometryHistory.size === historyBeforeRejectedDialog;
  card._openingDialog = null;

  await authored({ kind: 'openings', ids: [draggedId] }, space => {
    const opening = space.openings.find(opening => opening.id === draggedId);
    opening.host = { ...opening.host, t: .5, tq: ['1', '2'] };
    opening.x = .5; opening.y = .5;
    // Leave room beyond the door’s padded hit target for native wall input.
    opening.length = .25;
  });
  await authored({ kind: 'partitions', ids: ['short'] }, space => {
    space.partitions.push({ id: 'short', a: [0.2, 0.7], b: [0.29, 0.7], cm: 15 });
  });
  card._openingPlacementIntervalsCache = null;
  const previousToast = card._showToast;
  let jambToast = '';
  card._showToast = (message) => { jambToast = message; };
  const shortPoint = [245, 700];
  const shortCandidate = card._resolveOpeningPlacement(shortPoint);
  card._openingClick(shortPoint);
  card._showToast = previousToast;
  result.tooShortPartitionHasNoPreviewAndExplainsWhy = shortCandidate === null
    && (jambToast.includes('Leave at least') || jambToast.includes('Оставьте'));
  await authored({ kind: 'partitions', ids: ['short'] }, space => {
    space.partitions = space.partitions.filter(partition => partition.id !== 'short');
  });
  card._openingPlacementIntervalsCache = null;

  card._physicalBodiesCache = null;
  const bodies = card._physicalBodiesR();
  result.hostBodyHasFullDepthOpeningGap = !bodies.some((body) => pointIn(centre, body));

  const base = card._spaceModel().partitions.find((partition) => partition.id === 'host');
  await window.__hpTest.setTool('select');
  root().querySelector('[data-hp="zoom-fit"]').click();
  const from = pointAfterOpening(base);
  await physicalInput(from, [from[0] + 50, from[1] + 25]);
  await update();
  space = card._curSpaceCfg;
  const movedOpening = space.openings?.[0];
  result.rigidHostMoveKeepsTAndMovesProjectionAtomically = !!movedOpening
    && Math.abs(movedOpening.host.t - 0.5) < 1e-9
    && Math.abs(movedOpening.x - 0.55) < 1e-9
    && Math.abs(movedOpening.y - 0.525) < 1e-9;

  await physicalInput(pointAfterOpening(card._spaceModel().partitions.find(partition => partition.id === 'host')));
  card._editorRuntime._deletePhysicalSelection();
  await update();
  result.deleteRequiresAccessibleListDialog = !!card._partitionDeleteDialog
    && root().querySelectorAll('hp-dialog li').length === 1
    && !!space.partitions?.length && !!space.openings?.length;
  await window.__hpUiCapture?.('editor-legacy-confirms', 'hp-dialog[data-kind="confirm"]');
  card._partitionDeleteDialog = null;
  await update();
  result.deleteCancelIsMutationFree = !!space.partitions?.length && !!space.openings?.length;
  await physicalInput(pointAfterOpening(card._spaceModel().partitions.find(partition => partition.id === 'host')));
  card._editorRuntime._deletePhysicalSelection();
  card._confirmPartitionDelete();
  await update();
  space = card._curSpaceCfg;
  result.deleteConfirmCascadesHostAndOpening = !(space.partitions?.length) && !(space.openings?.length);
  card._editorRuntime._undoGeometry();
  await update();
  space = card._curSpaceCfg;
  result.deleteUndoRestoresHostAndOpening = space.partitions?.[0]?.id === 'host'
    && space.openings?.[0]?.host?.id === 'host';
  card._editorRuntime._redoGeometry();
  await update();
  space = card._curSpaceCfg;
  result.deleteRedoCascadesAgain = !(space.partitions?.length) && !(space.openings?.length);

  // This separate witness starts with a genuinely stored, degraded legacy
  // host. It is not a malformed edit to an accepted current graph.
  for (const position of ['center', 'positive']) {
    card._serverCfg.model_version = 10;
    for (const stored of card._serverCfg.spaces) delete stored.plan_graph;
    space.partitions = [{ id: 'replacement', a: [0.3, 0.6], b: [0.7, 0.6], cm: 15 }];
    space.openings = [{
      id: 'orphan', type: 'door', x: 0.5, y: 0.6, angle: 180, length: 0.1,
      swing_position: position, host: { kind: 'partition', id: 'missing', t: 0.5 },
    }];
    card._saveConfig();
    await update();
    card._editOpening(card._openingsR[0]);
    await update();
    const dialog = openingDialog();
    const rebind = dialog?.querySelector('[data-action="opening-rebind"]');
    const warning = dialog?.querySelector('.habindingbanner[role="status"]');
    result[`orphanShowsWarningAndRepair_${position}`] =
      warning?.querySelector('span')?.textContent === card._t('opening.partition_orphan')
      && !!rebind && !rebind.disabled;
    if (!rebind) throw new Error('Missing repair action in orphaned opening dialog');
    rebind.click();
    const preview = card._resolveOpeningPlacement([500, 600]);
    const depth = position === 'center' ? 0 : -15 / 2 * card._gridPitch;
    const savedPosition = position === 'center' ? 'center' : 'negative';
    const keepIdentity = card._openingRebindId === 'orphan';
    card._openingClick([500, 600]);
    const draftPosition = card._openingDialog?.swingPosition;
    card._saveOpening();
    await update();
    space = card._curSpaceCfg;
    result['orphanRebindPreserves_' + position] = keepIdentity && draftPosition === savedPosition
      && Math.abs(preview?.swingDepth - depth) < 1e-8
      && space.openings.length === 1 && space.openings[0].id === 'orphan'
      && space.openings[0].host?.id === 'replacement' && space.openings[0].swing_position === savedPosition;
  }

  // Production-bundle regression for #185: a legacy room-wall opening does
  // not cut the structural segment consumed by #173 room-face detection.
  card._serverCfg.model_version = 7;
  delete space.plan_graph;
  delete space.wall_segments;
  delete space.walls;
  space.rooms = [{
    id: 'room', name: 'Room', area: null,
    poly: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]],
  }];
  delete space.partitions;
  space.openings = [{
    id: 'legacy-door', type: 'door', x: 0.5, y: 0.1, angle: 0, length: 0.2,
  }];
  card._saveConfig();
  await update();
  const structural = card._planStructuralGeometrySnapshot().value;
  result.openingKeepsRoomFaceAxisContinuous = structural.segments.some((segment) =>
    segment.sourceKind === 'room'
    && Math.min(segment.a[0], segment.b[0]) <= 100 + 1e-6
    && Math.max(segment.a[0], segment.b[0]) >= 900 - 1e-6
    && Math.abs(segment.a[1] - 100) < 1e-6
    && Math.abs(segment.b[1] - 100) < 1e-6);

  return result;
});

await finish(browser, checkAll(out));
