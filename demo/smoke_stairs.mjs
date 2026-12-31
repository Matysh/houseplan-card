// #663: straight and spiral stairs are plan-editor objects, clean View links
// between spaces, and flat floor content in 2.5D. #676: the editing layer is
// drag-to-draw, an overlay frame with bearing-aware cursors, edge magnets and
// a dialog that keeps untouched sizes; View hover announces the target floor.
// Exercise only public DOM hooks and the harness facade for writes; card
// internals are read-only oracles.
import { launch, checkAll, finish } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { SOFTWARE_3D_FLOOR_TIMEOUT_MS } from './helpers/hp-test.mjs';
import { stairsPlacementPreview } from './helpers/stairs-placement-preview.mjs';
import { commitWallSegmentModel } from '../test-build/wall-segment-model.js';
import { fixtureWallKey } from './fixtures/wall-key.mjs';
import { isDeepStrictEqual } from 'node:util';

const { page, browser } = await launch({ width: 2000, height: 850 }, undefined, [],
  { floorTimeoutMs: SOFTWARE_3D_FLOOR_TIMEOUT_MS });
await prepareDesktopControls(page);
// Browser-side setup may await these actions, but input comes from Playwright
// rather than dispatchEvent: the regression exercises actual pointer/key tails.
await page.exposeFunction('__stairHistoryNative', async action => {
  if (action.kind === 'click') await page.mouse.click(action.at.x, action.at.y);
  else if (action.kind === 'move') {
    await page.mouse.move(action.from.x, action.from.y); await page.mouse.down();
    await page.mouse.move(action.to.x, action.to.y, { steps: 8 }); await page.mouse.up();
  } else if (action.kind === 'key') await page.keyboard.press(action.key);
  else throw new Error('Unknown native stair-history action');
});
await page.exposeFunction('__stairCanonicalFixture', config => commitWallSegmentModel(config).config);
const out = await page.evaluate(async () => {
  const card = window.__card;
  const hp = window.__hpTest;
  const root = () => card.renderRoot;
  const settled = () => hp.settled();
  const settleCamera = async () => {
    for (let guard = 0; card._cameraTransition?.active && guard < 90; guard++)
      await new Promise((resolve) => requestAnimationFrame(resolve));
    await settled();
  };
  // A gesture's save is debounced, and the write adopts the canonical record
  // it sends (`x: 0.21699999999999997` becomes `0.217`). The card's own
  // «writes idle» — no debounced save pending, nothing in flight — marks the
  // moment the stored stair is final (#708).
  const writesIdle = async () => {
    const busy = () => card._saveConfigDebounced.pending() || card._writesPending > 0;
    const deadline = performance.now() + 5000;
    while (busy() && performance.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 16));
    await settled();
    return !busy();
  };
  const spaceCfg = (id) => card._serverCfg.spaces.find((space) => space.id === id);
  const stairs = (id = 'f1') => spaceCfg(id)?.stairs || [];
  const stairNode = (id) => root().querySelector(`[data-hp="stair"][data-id="${id}"]`);
  const frame = () => root().querySelector('[data-hp="stair-frame"]');
  const handleAt = (index) => frame()?.querySelectorAll('.hp-stair-resize')[index];
  const handlePoint = (node) => [Number(node?.getAttribute('cx')), Number(node?.getAttribute('cy'))];
  const selectStair = async (id) => {
    stairNode(id)?.querySelector('.hp-stair-hit')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, composed: true }),
    );
    await settled();
  };
  // The browser synthesizes a click on the pressed element after every
  // pointerup; a gesture witness must send that click too (#676 К6).
  const clickOn = (node) => node?.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true,
  }));
  const dragStage = async (from, to, id, extra = {}) => {
    pointer(stage(), 'pointerdown', from, id, extra);
    pointer(stage(), 'pointermove', [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], id, extra);
    pointer(stage(), 'pointermove', to, id, extra);
    pointer(stage(), 'pointerup', to, id, extra);
    clickOn(stage());
    await settled();
  };
  const planSvg = () => root().querySelector('.plan-svg');
  const stage = () => root().querySelector('.stage');
  const screen = ([x, y]) => {
    const point = new DOMPoint(x, y).matrixTransform(planSvg().getScreenCTM());
    return { clientX: point.x, clientY: point.y };
  };
  const clickPlan = async (point) => {
    stage().dispatchEvent(new MouseEvent('click', {
      ...screen(point), bubbles: true, composed: true, cancelable: true, button: 0,
    }));
    await settled();
  };
  const pointer = (target, type, point, id, extra = {}) => target.dispatchEvent(new PointerEvent(type, {
    ...screen(point), bubbles: true, composed: true, cancelable: true,
    pointerId: id, pointerType: extra.pointerType || 'mouse',
    button: type === 'pointerdown' ? 0 : -1, isPrimary: extra.isPrimary ?? true,
    shiftKey: !!extra.shiftKey,
  }));
  const chooseStair = async (kind) => {
    await hp.setTool('stairs');
    const item = root().querySelector(`[data-hp="tray"] [data-group-item="${kind}"]`);
    item?.click();
    await settled();
    return !!item;
  };
  const setDialogSelect = (select, value) => {
    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  };
  const openStairDialog = async (id) => {
    stairNode(id)?.dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, composed: true, cancelable: true,
    }));
    await settled();
    await window.__hpUiCapture?.('stairs-dialog', 'hp-dialog[data-kind="stairs"]');
    return root().querySelector('[data-hp="dialog"][data-kind="stairs"]');
  };
  const saveDialog = async (dialog) => {
    dialog?.querySelector('.dialog-action-footer .btn.on')?.click();
    await settled();
  };
  const activeSpace = () => root().querySelector('[data-hp="space-select-value"]')?.value
    || root().querySelector('[data-hp="space-tab"][aria-current="page"]')?.getAttribute('data-id');
  // #740 AC2: all treads of one stair are a single path whose `M` subpaths
  // count the physical treads — equal intervals closest to 30 cm, ties upward
  // (#683); a straight run draws the inner divisions, a spiral every radius.
  const intervals = (cm) => {
    const lower = Math.max(1, Math.floor(cm / 30));
    const upper = Math.max(1, Math.ceil(cm / 30));
    return Math.abs(cm / upper - 30) <= Math.abs(cm / lower - 30) ? upper : lower;
  };
  const physicalTreads = (stair) => (stair.kind === 'straight'
    ? intervals(stair.length * 240) - 1
    : intervals(Math.PI * 2 * (stair.radius * 2 / 3) * 240));
  const treadsAreOnePath = (id, trapezoids, layer) => {
    const node = stairNode(id);
    const stair = stairs().find((item) => item.id === id);
    const count = (selector) => node?.querySelectorAll(selector).length ?? -1;
    const subpaths = node?.querySelector('path.hp-stair-tread')?.getAttribute('d')?.match(/M/g)?.length ?? 0;
    // The View layer marks its symbols; the plan editor's are unmarked.
    return !!node && !!stair && node.classList.contains('hp-stair-view') === (layer === 'view')
      && count('path.hp-stair-tread') === 1 && count('line.hp-stair-tread') === 0
      && count('.hp-stair-tread') === 1 && count('.hp-stair-trapezoid') === trapezoids
      && count('.hp-stair-arrow') === 1 && count('.hp-stair-outline') === 1
      && count('.hp-stair-hit') === 1
      && subpaths > 0 && subpaths === physicalTreads(stair);
  };
  const closeTo = (a, b, tolerance = 1e-5) => Math.abs(a - b) <= tolerance;
  const pathClose = (a, b, tolerance = 1e-5) => {
    const numbers = (value) => String(value || '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) || [];
    const left = numbers(a);
    const right = numbers(b);
    return left.length === right.length
      && left.every((value, index) => closeTo(value, right[index], tolerance));
  };
  const stairStyle = (stair) => ({
    color: stair?.color, opacity: stair?.opacity,
    fill_color: stair?.fill_color, fill_opacity: stair?.fill_opacity,
  });
  const axisAngleDistance = (angle) => {
    const normalized = ((angle % 180) + 180) % 180;
    return Math.min(normalized, 180 - normalized);
  };
  const result = {};
  let dialog;

  // Keep the 12 m fixture footprint in the current 240 cm coordinate frame.
  const fixtureScale = 5;
  const fixturePoint = ([x, y]) => [x * fixtureScale, y * fixtureScale];
  const currentFixture = (config => {
    for (const space of config.spaces) delete space.stairs;
    const first = config.spaces.find((space) => space.id === 'f1');
    first.coordinate_version = 1;
    first.cell_cm = 1;
    first.rooms = first.rooms.map(room => ({ ...room, poly: room.poly.map(fixturePoint) }));
    first.view_box = [0, 0, fixtureScale, fixtureScale];
    first.plan_scale_x = fixtureScale;
    first.plan_scale_y = fixtureScale;
    first.plan_y = Number(((1 - 1 / first.plan_aspect) * (fixtureScale - 1) / 2).toFixed(9));
    // The partition sits well away from the r1/r4 room boundary (y = 0.58):
    // the #676 magnet measures from the stair's own side, and the nearest
    // parallel face wins, so the fixture must not put two faces within reach.
    first.partitions = [...(first.partitions || []), {
      id: 'stair-smoke-wall', a: fixturePoint([0.15, 0.65]), b: fixturePoint([0.85, 0.65]), cm: 20,
    }];
    return config;
  })(structuredClone(card._serverCfg));
  await hp.setServerConfig(await window.__stairCanonicalFixture(currentFixture));
  await hp.switchSpace('f1');
  await hp.setMode('plan');
  await settleCamera();

  result.straightToolExists = await chooseStair('straight');
  // The default stair's upper side starts 20 render units below the
  // partition face, inside the 25-unit reach but not already flush
  // (#676 К3 measures from the side). The exposed side of the body is the only
  // candidate: the face hidden inside the masonry never pulls the stair up.
  await clickPlan([2000, 3520]);
  const straight = stairs().find((stair) => stair.kind === 'straight');
  result.straightCreatedOnlyOnCurrentFloor = !!straight && stairs('garden').length === 0;
  result.wallMagnetUsesPhysicalFace = !!straight
    && closeTo(straight.y * 1000 - 3250, straight.width * 500 + 20 * (1000 / 240) / 2, 0.01)
    && closeTo(axisAngleDistance(straight.angle), 0);

  result.spiralToolExists = await chooseStair('spiral');
  await clickPlan([2890, straight.y * 1000]);
  const spiral = stairs().find((stair) => stair.kind === 'spiral');
  result.spiralCreated = !!spiral && stairs().length === 2;
  const stairContactTolerance = 1 / Math.abs(planSvg().getScreenCTM().a);
  result.stairMagnetTouchesOtherFootprint = !!straight && !!spiral
    && closeTo(Math.abs(spiral.x - straight.x) * 1000,
      (straight.length / 2 + spiral.radius) * 1000, stairContactTolerance);
  result.renderedTypesAndDirections = !!root().querySelector(
    '[data-hp="stair"][data-kind="straight"] .hp-stair-arrow',
  ) && !!root().querySelector('[data-hp="stair"][data-kind="spiral"] .hp-stair-arrow');
  result.newStairsSnapshotCurrentDecorStyle = [straight, spiral].every((stair) =>
    stair.color === card._decorStyle.color
      && stair.opacity === card._decorStyle.opacity
      && stair.fill_color === card._decorStyle.color
      && stair.fill_opacity === 0);
  result.straightHasTrapezoidAndSpiralDoesNot =
    stairNode(straight.id)?.querySelectorAll('.hp-stair-trapezoid').length === 3
    && stairNode(spiral.id)?.querySelectorAll('.hp-stair-trapezoid').length === 0;
  result.editorTreadsAreOnePath = treadsAreOnePath(straight.id, 3, 'editor')
    && treadsAreOnePath(spiral.id, 0, 'editor');

  // A legacy record remains untouched on read; its first explicit Save writes
  // the complete visual quartet using the current decor fallback.
  await hp.setServerConfig((config) => {
    const legacy = config.spaces.find((space) => space.id === 'f1').stairs
      .find((stair) => stair.id === spiral.id);
    delete legacy.color;
    delete legacy.opacity;
    delete legacy.fill_color;
    delete legacy.fill_opacity;
    return config;
  });
  await hp.switchSpace('f1');
  await hp.setMode('plan');
  await settleCamera();
  const legacyRead = stairs().find((stair) => stair.id === spiral.id);
  result.legacyReadDoesNotMaterializeStyle = !Object.hasOwn(legacyRead, 'color')
    && stairNode(spiral.id)?.style.getPropertyValue('--hp-stair-line') === card._decorStyle.color;
  dialog = await openStairDialog(spiral.id);
  await saveDialog(dialog);
  const materialized = stairs().find((stair) => stair.id === spiral.id);
  result.firstLegacySaveMaterializesStyle = materialized.color === card._decorStyle.color
    && materialized.opacity === card._decorStyle.opacity
    && materialized.fill_color === card._decorStyle.color
    && materialized.fill_opacity === 0;

  // Drag-to-draw (#676 AC1): a press-drag-release on the stage draws the
  // straight stair at the drawn size with the ascent along the drag; the
  // draft is visible while the pointer is down; a spiral takes the square.
  await chooseStair('straight');
  const drawnBefore = stairs().length;
  // Room r1 spans x 200–2750, y 700–2900: every drawn side stays farther than
  // the magnet reach from its walls, so the drawn size is exactly the drag.
  pointer(stage(), 'pointerdown', fixturePoint([200, 300]), 6650);
  pointer(stage(), 'pointermove', fixturePoint([260, 280]), 6650);
  await settled();
  result.draftIsVisibleWhileDrawing = !!root().querySelector('.hp-stair.draft')
    && !!frame() && stairs().length === drawnBefore;
  pointer(stage(), 'pointermove', fixturePoint([200 + 150, 300 - 50]), 6650);
  pointer(stage(), 'pointerup', fixturePoint([200 + 150, 300 - 50]), 6650);
  clickOn(stage());
  await settled();
  const drawn = stairs().filter((stair) => stair.kind === 'straight').pop();
  result.dragDrawsTheDrawnSize = stairs().length === drawnBefore + 1 && !!drawn
    && closeTo(drawn.length * 1000, 750, 0.01) && closeTo(drawn.width * 1000, 250, 0.01)
    && drawn.angle === 0 && drawn.direction === 'forward'
    && closeTo(drawn.x * 1000, 1375, 0.01) && closeTo(drawn.y * 1000, 1375, 0.01)
    && !root().querySelector('.hp-stair.draft');
  await dragStage(fixturePoint([300, 500]), fixturePoint([320, 300]), 6651);
  const drawnUp = stairs().filter((stair) => stair.kind === 'straight').pop();
  result.dragUpwardRisesUpward = !!drawnUp && drawnUp.angle === 270
    && closeTo(drawnUp.length * 1000, 1000, 0.01)
    && closeTo(drawnUp.width * 1000, 30 * (1000 / 240), 0.01);
  await chooseStair('spiral');
  await dragStage(fixturePoint([700, 300]), fixturePoint([760, 340]), 6652);
  const drawnRound = stairs().filter((stair) => stair.kind === 'spiral').pop();
  result.dragDrawsTheSpiralSquare = !!drawnRound && closeTo(drawnRound.radius * 1000, 150, 0.01)
    && closeTo(drawnRound.x * 1000, 3650, 0.01) && closeTo(drawnRound.y * 1000, 1650, 0.01);
  // The stairs drawn here are not part of the rest of the scenario.
  await hp.setServerConfig((config) => {
    const first = config.spaces.find((space) => space.id === 'f1');
    first.stairs = first.stairs.filter((stair) => ![drawn?.id, drawnUp?.id, drawnRound?.id].includes(stair.id));
    return config;
  });
  await hp.switchSpace('f1');
  await hp.setMode('plan');
  await settleCamera();
  await chooseStair('straight');

  // Select and move the straight stair through its actual hit target.
  // #1269: observe the complete accepted record and unchanged carrier at each
  // boundary, including a real reload, rather than only comparing x/y.
  const stairCarrier = (config = card._serverCfg) => {
    const copy = structuredClone(config);
    delete copy.spaces.find(space => space.id === 'f1').stairs;
    return copy;
  };
  const stairHistoryState = () => ({
    record: structuredClone(stairs().find(stair => stair.id === straight.id)),
    count: stairs().length, carrier: stairCarrier(),
  });
  root().querySelector('[data-hp="zoom-fit"]')?.click();
  await settleCamera();
  const stairMoveBefore = stairHistoryState();
  const start = { x: straight.x, y: straight.y };
  const stairScreenPoint = (x, y) => {
    const point = screen([x, y]);
    return { x: point.clientX, y: point.clientY };
  };
  await window.__stairHistoryNative({ kind: 'click', at: stairScreenPoint(start.x * 1000, start.y * 1000) });
  await settled();
  await window.__stairHistoryNative({ kind: 'move',
    from: stairScreenPoint(start.x * 1000, start.y * 1000),
    to: stairScreenPoint(start.x * 1000 - 900, start.y * 1000 - 850) });
  await settled();
  const moveAckIdle = await writesIdle();
  const moved = structuredClone(stairs().find((stair) => stair.id === straight.id));
  const stairMoveAccepted = stairHistoryState();
  result.moveUsesContinuousTransform = !!moved
    && (!closeTo(moved.x, start.x) || !closeTo(moved.y, start.y));
  await window.__stairHistoryNative({ kind: 'key', key: 'Control+z' });
  await settled();
  const undoAckIdle = await writesIdle();
  const undone = structuredClone(stairs().find((stair) => stair.id === straight.id));
  const stairMoveUndone = stairHistoryState();
  await window.__stairHistoryNative({ kind: 'key', key: 'Control+Shift+z' });
  await settled();
  const redoAckIdle = await writesIdle();
  const redone = structuredClone(stairs().find((stair) => stair.id === straight.id));
  const stairMoveRedone = stairHistoryState();
  result.moveUndoRedo = !!undone && !!redone
    && closeTo(undone.x, start.x) && closeTo(undone.y, start.y)
    && closeTo(redone.x, moved.x) && closeTo(redone.y, moved.y);

  // Read through the actual reload/adoption path after ACK, then independently
  // read the fake integration's accepted wire document. Do not reseed config.
  await card._reloadConfigOnly(true);
  await settled();
  const reloadAckIdle = await writesIdle();
  const stairMoveReloaded = stairHistoryState();
  const stored = (await card.hass.callWS({ type: 'houseplan/config/get' })).config;
  const storedStairs = stored.spaces.find(space => space.id === 'f1').stairs;
  window.__stairHistory1269 = { before: stairMoveBefore, moved: stairMoveAccepted,
    undone: stairMoveUndone, redone: stairMoveRedone, reloaded: stairMoveReloaded,
    server: { record: storedStairs.find(stair => stair.id === straight.id),
      count: storedStairs.length, carrier: stairCarrier(stored) },
    ackIdle: moveAckIdle && undoAckIdle && redoAckIdle && reloadAckIdle };

  // Resize and Shift-rotate through the visible handles of the overlay frame.
  // The Stairs tool is still armed: the click after the gesture must not
  // place another stair (#676 AC6), and the angle must survive (AC11).
  await selectStair(straight.id);
  const stairsBeforeResize = stairs().length;
  const beforeResize = stairs().find((stair) => stair.id === straight.id);
  result.frameHasEightHandlesAndRotation = frame()?.querySelectorAll('.hp-stair-resize').length === 8
    && !!frame()?.querySelector('.hp-stair-rotate');
  const resize = handleAt(0); // (-1, -1) corner
  const resizePoint = handlePoint(resize);
  pointer(resize, 'pointerdown', resizePoint, 6632);
  pointer(stage(), 'pointermove', [resizePoint[0] - 35, resizePoint[1] - 25], 6632);
  pointer(stage(), 'pointerup', [resizePoint[0] - 35, resizePoint[1] - 25], 6632);
  clickOn(resize);
  await settled();
  const resized = stairs().find((stair) => stair.id === straight.id);
  result.resizeIsContinuous = !!beforeResize && !!resized
    && (!closeTo(beforeResize.length, resized.length) || !closeTo(beforeResize.width, resized.width));
  result.resizeUnderStairsToolAddsNoStair = stairs().length === stairsBeforeResize
    && !!root().querySelector('.hp-stair.selected');
  result.cornerResizeKeepsAngle = !!resized && closeTo(resized.angle, beforeResize.angle, 1e-9);
  const side = handleAt(5); // (1, 0) side
  const sidePoint = handlePoint(side);
  pointer(side, 'pointerdown', sidePoint, 6645);
  pointer(stage(), 'pointermove', [sidePoint[0] + 30, sidePoint[1] + 6], 6645);
  pointer(stage(), 'pointerup', [sidePoint[0] + 30, sidePoint[1] + 6], 6645);
  clickOn(side);
  await settled();
  const sideResized = stairs().find((stair) => stair.id === straight.id);
  result.sideResizeMovesOneDimension = !!sideResized && sideResized.length > resized.length
    && closeTo(sideResized.width, resized.width, 1e-9)
    && closeTo(sideResized.angle, resized.angle, 1e-9);
  const rotate = frame()?.querySelector('.hp-stair-rotate');
  const rotatePoint = handlePoint(rotate);
  pointer(rotate, 'pointerdown', rotatePoint, 6633);
  pointer(stage(), 'pointermove', [rotatePoint[0] + 47, rotatePoint[1] + 19], 6633, { shiftKey: true });
  pointer(stage(), 'pointerup', [rotatePoint[0] + 47, rotatePoint[1] + 19], 6633, { shiftKey: true });
  clickOn(rotate);
  await settled();
  const rotated = stairs().find((stair) => stair.id === straight.id);
  result.shiftRotationSnaps45 = !!rotated && closeTo(rotated.angle / 45, Math.round(rotated.angle / 45));
  result.rotateUnderStairsToolAddsNoStair = stairs().length === stairsBeforeResize;

  // Cursors follow the world bearing of each handle (#676 AC4): the stair is
  // now rotated by 45°, so a side handle points diagonally and a corner
  // handle points along an axis; the rotation handle keeps the circular cursor.
  const cursorOf = (node) => getComputedStyle(node).cursor;
  const sideCursor = cursorOf(handleAt(5));
  const cornerCursor = cursorOf(handleAt(2));
  result.cursorsFollowHandleBearing = rotated.angle % 90 === 45
    ? /nwse-resize|nesw-resize/.test(sideCursor) && /ns-resize|ew-resize/.test(cornerCursor)
    : /ns-resize|ew-resize/.test(sideCursor) && /nwse-resize|nesw-resize/.test(cornerCursor);
  result.rotationHandleHasCircularCursor = /url\(/.test(cursorOf(frame().querySelector('.hp-stair-rotate')));

  // The frame paints above wall bodies and its hit radius is constant on screen (#676 AC7).
  const wallBodies = root().querySelector('.wallbodies');
  result.frameAboveWallBodies = !!wallBodies && !!frame()
    && !!(wallBodies.compareDocumentPosition(frame()) & Node.DOCUMENT_POSITION_FOLLOWING);
  const screenRadius = () => {
    const ctm = planSvg().getScreenCTM();
    return Number(handleAt(0)?.getAttribute('r')) * Math.hypot(ctm.a, ctm.b);
  };
  const radiusAtOne = screenRadius();
  root().querySelector('[data-hp="zoom-in"]')?.click();
  root().querySelector('[data-hp="zoom-in"]')?.click();
  await settleCamera();
  const radiusZoomed = screenRadius();
  root().querySelector('[data-hp="zoom-fit"]')?.click();
  await settleCamera();
  result.handleRadiusConstantOnScreen = radiusAtOne > 0
    && Math.abs(radiusAtOne - radiusZoomed) <= 1;

  // Under «Select» a handle gesture keeps the selection (#676 AC6).
  await hp.setTool('select');
  await selectStair(straight.id);
  const selectHandle = handleAt(6);
  const selectPoint = handlePoint(selectHandle);
  pointer(selectHandle, 'pointerdown', selectPoint, 6646);
  pointer(stage(), 'pointermove', [selectPoint[0] + 10, selectPoint[1] + 12], 6646);
  pointer(stage(), 'pointerup', [selectPoint[0] + 10, selectPoint[1] + 12], 6646);
  clickOn(selectHandle);
  await settled();
  result.resizeUnderSelectKeepsSelection = !!root().querySelector('.hp-stair.selected') && !!frame();

  // Under «Walls» the frame is gone and a former handle position is plain
  // canvas (#676 AC12); back under «Select» the frame returns.
  const formerHandle = handlePoint(handleAt(6));
  await hp.setTool('draw');
  result.frameGoneUnderWallsTool = !frame();
  const pathBefore = card._path.length;
  await clickPlan(formerHandle);
  result.wallsToolClickIsAWallPoint = card._path.length === pathBefore + 1;
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await settled();
  await hp.setTool('select');
  await selectStair(straight.id);
  result.frameReturnsUnderSelect = !!frame();
  // #693: the plan editor keeps `move` over the stair body.
  result.editorStairBodyCursorIsMove = getComputedStyle(
    stairNode(straight.id)?.querySelector('.hp-stair-hit') ?? document.body).cursor === 'move';
  await hp.setTool('stairs');

  // Saving the properties dialog untouched changes nothing (#676 AC5):
  // sizes above one metre survive and no history entry is written. The
  // reference is the record after the previous gesture's write is adopted:
  // both sides of the comparison are then the same canonical stair (#708).
  const idleBeforeUntouched = await writesIdle();
  const untouched = JSON.stringify(stairs().find((stair) => stair.id === straight.id));
  const historyBefore = card._geometryHistory.size;
  dialog = await openStairDialog(straight.id);
  const fieldsShown = [...dialog.querySelectorAll('input[type="number"]')].map((input) => input.value);
  await saveDialog(dialog);
  result.untouchedDialogSaveKeepsSizes = idleBeforeUntouched
    && JSON.stringify(stairs().find((stair) => stair.id === straight.id)) === untouched
    && Number(fieldsShown[0]) > 100;
  result.untouchedDialogSaveWritesNoHistory = card._geometryHistory.size === historyBefore;

  // Both standard colour controls are persisted together. Down flips only the
  // trapezoid: the canonical arrow path does not move (#683 owner decision).
  const arrowBeforeDirection = stairNode(straight.id)?.querySelector('.hp-stair-arrow')?.getAttribute('d');
  const trapezoidBeforeDirection = [...(stairNode(straight.id)
    ?.querySelectorAll('.hp-stair-trapezoid') || [])].map((line) => line.outerHTML).join('');
  const beforeCancelledStyle = structuredClone(stairs().find((stair) => stair.id === straight.id));
  dialog = await openStairDialog(straight.id);
  let colorPickers = ['line', 'fill'].map(part => dialog?.querySelector('[data-field="stair-' + part + '-color"]'));
  result.propertiesExposeBothColourControls = colorPickers[0]?.label === 'Tread and arrow colour'
    && colorPickers[1]?.label === 'Fill colour';
  colorPickers[0]?.dispatchEvent(new CustomEvent('hp-color-opacity-change', {
    detail: { color: '#ff0000', opacity: 0.1 }, bubbles: true, composed: true,
  }));
  colorPickers[1]?.dispatchEvent(new CustomEvent('hp-color-opacity-change', {
    detail: { color: '#00ff00', opacity: 0.9 }, bubbles: true, composed: true,
  }));
  await hp.close(dialog, { via: 'cancel' });
  result.cancelKeepsStairVisualStyle = JSON.stringify(stairStyle(
    stairs().find((stair) => stair.id === straight.id),
  )) === JSON.stringify(stairStyle(beforeCancelledStyle));

  dialog = await openStairDialog(straight.id);
  colorPickers = ['line', 'fill'].map(part => dialog?.querySelector('[data-field="stair-' + part + '-color"]'));
  result.reopenRestoresPersistedStyle = colorPickers[0]?.color === beforeCancelledStyle.color
    && colorPickers[0]?.opacity === beforeCancelledStyle.opacity
    && colorPickers[1]?.color === beforeCancelledStyle.fill_color
    && colorPickers[1]?.opacity === beforeCancelledStyle.fill_opacity;
  colorPickers[0]?.dispatchEvent(new CustomEvent('hp-color-opacity-change', {
    detail: { color: '#123456', opacity: 0.7 }, bubbles: true, composed: true,
  }));
  colorPickers[1]?.dispatchEvent(new CustomEvent('hp-color-opacity-change', {
    detail: { color: '#abcdef', opacity: 0.25 }, bubbles: true, composed: true,
  }));
  await settled();
  dialog = root().querySelector('[data-hp="dialog"][data-kind="stairs"]');
  const down = [...(dialog?.querySelectorAll('.hpf-actions .btn') || [])]
    .find((button) => button.textContent.trim() === 'Down');
  down?.click();
  await saveDialog(dialog);
  const styled = stairs().find((stair) => stair.id === straight.id);
  const styledNode = stairNode(straight.id);
  result.coloursAndOpacityPersistAsOneEdit = styled?.color === '#123456'
    && styled.opacity === 0.7 && styled.fill_color === '#abcdef'
    && styled.fill_opacity === 0.25
    && styledNode?.style.getPropertyValue('--hp-stair-line') === '#123456'
    && styledNode?.style.getPropertyValue('--hp-stair-fill') === '#abcdef';
  result.downFlipsOnlyTrapezoid = styled?.direction === 'backward'
    && pathClose(styledNode?.querySelector('.hp-stair-arrow')?.getAttribute('d'), arrowBeforeDirection)
    && [...(styledNode?.querySelectorAll('.hp-stair-trapezoid') || [])]
      .map((line) => line.outerHTML).join('') !== trapezoidBeforeDirection;

  // Properties switch kind without changing identity, then switch it back and link Garden.
  dialog = await openStairDialog(straight.id);
  const depthShown = () => dialog.querySelector('label[for="stair-height-3d"]')?.textContent.includes('Stair depth');
  result.straightDepth = depthShown() && !dialog.querySelector('#stair-underside');
  const openingField = dialog.querySelector('#stair-cut');
  result.floorOpeningInDialog = openingField instanceof HTMLInputElement && openingField.value === '';
  openingField.value = '1';
  openingField.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
  await saveDialog(dialog);
  const withOpening = stairs().find(stair => stair.id === straight.id);
  result.floorOpeningClampedToFirstTread = withOpening.opening_cm > 1
    && withOpening.opening_cm < withOpening.length * 240
    && !!stairNode(straight.id)?.querySelector('path[stroke-dasharray][vector-effect="non-scaling-stroke"]');
  dialog = await openStairDialog(straight.id);
  setDialogSelect(dialog.querySelector('[data-field="stair-type"]'), 'spiral');
  await settled();
  result.spiralDepth = depthShown();
  setDialogSelect(dialog.querySelector('[data-field="stair-railing"]'), 'both');
  await saveDialog(dialog);
  const converted = stairs().find((stair) => stair.id === straight.id);
  dialog = await openStairDialog(straight.id);
  const [travel, winding] = [...dialog.querySelectorAll('.hpf-actions[role="group"]')]
    .filter(group => group.querySelector('button[aria-pressed]'));
  result.spiralKeepsDescent = converted?.descending === true
    && travel?.querySelectorAll('button')[1]?.getAttribute('aria-pressed') === 'true';
  for (const [down, reverse] of [[0, 0], [0, 1], [1, 1], [1, 0]]) {
    travel.querySelectorAll('button')[down].click();
    winding.querySelectorAll('button')[reverse].click();
    await settled();
    result['independentTravel' + down + reverse] =
      depthShown() === !!down && travel.querySelectorAll('button')[down].getAttribute('aria-pressed') === 'true'
      && winding.querySelectorAll('button')[reverse].getAttribute('aria-pressed') === 'true';
  }
  setDialogSelect(dialog.querySelector('[data-field="stair-type"]'), 'straight');
  await settled();
  setDialogSelect(dialog.querySelector('[data-field="stair-target"]'), 'garden');
  await saveDialog(dialog);
  const linked = stairs().find((stair) => stair.id === straight.id);
  result.floorOpeningSurvivesKindSwitch = linked?.opening_cm === withOpening.opening_cm
    && converted?.opening_cm === withOpening.opening_cm;
  result.kindSwitchKeepsIdentityAndLink = converted?.kind === 'spiral'
    && linked?.kind === 'straight' && linked.direction === 'backward' && !('descending' in linked)
    && linked.target_space_id === 'garden'
    && linked.color === '#123456' && linked.fill_color === '#abcdef';
  result.handrailSurvivesKindSwitch = converted?.railing === 'both' && linked?.railing === 'both';

  await hp.setMode('view');
  let linkedNode = stairNode(straight.id);
  result.viewTreadsAreOnePath = treadsAreOnePath(straight.id, 3, 'view')
    && treadsAreOnePath(spiral.id, 0, 'view');
  result.validLinkIsAccessible = linkedNode?.getAttribute('role') === 'link'
    && linkedNode?.getAttribute('data-target-state') === 'active'
    && getComputedStyle(linkedNode).cursor === 'pointer';
  // #693: in View the hit area on top of the outline shows the link's
  // pointer, not the editor's `move`.
  const hitCursor = (node) => getComputedStyle(node?.querySelector('.hp-stair-hit') ?? document.body).cursor;
  result.viewLinkHitCursorIsPointer = hitCursor(linkedNode) === 'pointer';

  // Hover on a link announces the target floor; every other target state
  // stays silent (#676 AC8). The mouse pointer type enables hover.
  const hoverCenter = [linked.x * 1000, linked.y * 1000];
  const hoverTip = async (node, expectTip) => {
    // Every step ends with a pointerleave, so `_tip` is null at the start.
    pointer(node, 'pointermove', hoverCenter, 6660);
    await settled();
    const shown = card._tip?.title ?? null;
    node?.dispatchEvent(new PointerEvent('pointerleave', { pointerId: 6660, pointerType: 'mouse' }));
    await settled();
    return expectTip ? shown === expectTip && card._tip === null : shown === null;
  };
  result.activeLinkHoverShowsTargetFloor = await hoverTip(linkedNode, 'Go to floor Garden');
  const withTarget = async (target) => {
    await hp.setServerConfig((config) => {
      config.spaces.find((space) => space.id === 'f1').stairs
        .find((stair) => stair.id === linked.id).target_space_id = target;
      return config;
    });
    await hp.switchSpace('f1');
    return stairNode(linked.id);
  };
  result.missingTargetHoverIsSilent = await hoverTip(await withTarget(null), null)
    && stairNode(linked.id)?.getAttribute('data-target-state') === 'missing';
  result.viewStairWithoutTargetHasNoMoveOrPointer = !['move', 'pointer'].includes(hitCursor(stairNode(linked.id)));
  result.selfTargetHoverIsSilent = await hoverTip(await withTarget('f1'), null)
    && stairNode(linked.id)?.getAttribute('data-target-state') === 'self';
  result.deletedTargetHoverIsSilent = await hoverTip(await withTarget('no-such-space'), null)
    && stairNode(linked.id)?.getAttribute('data-target-state') === 'deleted';
  await withTarget('garden');
  card.setConfig({ type: 'custom:houseplan-card', title: 'House Plan', icon_size: 3.4, floor: 'f1' });
  await settled();
  result.fixedFloorHoverIsSilent = await hoverTip(stairNode(linked.id), null)
    && stairNode(linked.id)?.getAttribute('data-target-state') === 'fixed';
  card.setConfig({ type: 'custom:houseplan-card', title: 'House Plan', icon_size: 3.4 });
  await settled();
  await hp.switchSpace('f1');
  await hp.setMode('view');
  linkedNode = stairNode(straight.id);

  // A pan ending on the stair owns its compatibility click and cannot navigate.
  const linkedCenter = [linked.x * 1000, linked.y * 1000];
  pointer(linkedNode, 'pointerdown', linkedCenter, 6634, { pointerType: 'touch' });
  pointer(stage(), 'pointermove', [linkedCenter[0] + 60, linkedCenter[1] + 20], 6634, { pointerType: 'touch' });
  pointer(stage(), 'pointerup', [linkedCenter[0] + 60, linkedCenter[1] + 20], 6634, { pointerType: 'touch' });
  linkedNode?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
  result.panClickSuppressed = activeSpace() === 'f1';
  await new Promise((resolve) => setTimeout(resolve, 0));
  pointer(linkedNode, 'pointerdown', linkedCenter, 6635, { pointerType: 'touch' });
  pointer(stage(), 'pointermove', [linkedCenter[0] + 35, linkedCenter[1] + 45], 6635, { pointerType: 'touch' });
  pointer(stage(), 'pointercancel', [linkedCenter[0] + 35, linkedCenter[1] + 45], 6635, { pointerType: 'touch' });
  linkedNode?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }));
  result.pointerCancelClickSuppressed = activeSpace() === 'f1';
  await new Promise((resolve) => setTimeout(resolve, 0));

  // Cancellation without any movement must also disarm the compatibility
  // click; it cannot rely on the pan path having set _suppressClick.
  pointer(stairNode(straight.id)?.querySelector('.hp-stair-hit'),
    'pointerdown', linkedCenter, 6642, { pointerType: 'touch' });
  pointer(stage(), 'pointercancel', linkedCenter, 6642, { pointerType: 'touch' });
  stairNode(straight.id)?.querySelector('.hp-stair-hit')?.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true, cancelable: true }),
  );
  result.cancelledTapClickSuppressed = activeSpace() === 'f1';

  // A motionless long press is still a gesture, not a floor-link activation.
  pointer(stairNode(straight.id)?.querySelector('.hp-stair-hit'),
    'pointerdown', linkedCenter, 6636, { pointerType: 'touch' });
  await new Promise((resolve) => setTimeout(resolve, 650));
  pointer(stage(), 'pointerup', linkedCenter, 6636, { pointerType: 'touch' });
  stairNode(straight.id)?.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true,
  }));
  result.longPressClickSuppressed = activeSpace() === 'f1';
  await new Promise((resolve) => setTimeout(resolve, 0));

  // The shared multi-touch barrier owns delayed compatibility clicks even
  // when the first finger started on this interactive child.
  pointer(stairNode(straight.id)?.querySelector('.hp-stair-hit'),
    'pointerdown', linkedCenter, 6637, { pointerType: 'touch' });
  pointer(stage(), 'pointerdown', [linkedCenter[0] + 80, linkedCenter[1] + 30], 6638, {
    pointerType: 'touch', isPrimary: false,
  });
  pointer(stage(), 'pointermove', [linkedCenter[0] + 110, linkedCenter[1] + 45], 6638, {
    pointerType: 'touch', isPrimary: false,
  });
  pointer(stage(), 'pointerup', [linkedCenter[0] + 110, linkedCenter[1] + 45], 6638, {
    pointerType: 'touch', isPrimary: false,
  });
  pointer(stage(), 'pointerup', linkedCenter, 6637, { pointerType: 'touch' });
  stairNode(straight.id)?.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true,
  }));
  result.pinchClickSuppressed = activeSpace() === 'f1';
  // A new pointer sequence is the shared guard's explicit re-arm signal.
  pointer(stage(), 'pointerdown', [40, 40], 6640);
  pointer(stage(), 'pointerup', [40, 40], 6640);

  // Store a user view on Garden through public controls, return, then navigate by stair.
  await hp.switchSpace('garden');
  root().querySelector('[data-hp="zoom-in"]')?.click();
  await settleCamera();
  const remembered = planSvg().getAttribute('viewBox');
  await hp.switchSpace('f1');
  const cleanNode = stairNode(straight.id);
  pointer(cleanNode?.querySelector('.hp-stair-hit'), 'pointerdown', linkedCenter, 6639);
  pointer(stage(), 'pointerup', linkedCenter, 6639);
  cleanNode?.querySelector('.hp-stair-hit')?.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true,
  }));
  await settleCamera();
  result.cleanClickNavigatesAndRestoresView = activeSpace() === 'garden'
    && planSvg().getAttribute('viewBox') === remembered;
  result.targetFloorGetsNoAutomaticStair = !root().querySelector('[data-hp="stair"]')
    && stairs('garden').length === 0;

  // The circular variant uses the same real hit surface and navigation path.
  await hp.setServerConfig((config) => {
    config.spaces.find((space) => space.id === 'f1').stairs
      .find((stair) => stair.id === spiral.id).target_space_id = 'garden';
    return config;
  });
  await hp.switchSpace('f1');
  const spiralNode = stairNode(spiral.id);
  const spiralCenter = [spiral.x * 1000, spiral.y * 1000];
  pointer(spiralNode?.querySelector('.hp-stair-hit'), 'pointerdown', spiralCenter, 6641);
  pointer(stage(), 'pointerup', spiralCenter, 6641);
  spiralNode?.querySelector('.hp-stair-hit')?.dispatchEvent(new MouseEvent('click', {
    bubbles: true, composed: true, cancelable: true,
  }));
  await settleCamera();
  result.spiralCleanClickNavigates = activeSpace() === 'garden';

  // Missing/self/deleted targets remain visible, repairable and inert.
  await hp.setServerConfig((config) => {
    const source = config.spaces.find((space) => space.id === 'f1');
    source.stairs.find((stair) => stair.id === linked.id).target_space_id = null;
    return config;
  });
  await hp.switchSpace('f1');
  let broken = stairNode(straight.id);
  broken?.querySelector('.hp-stair-hit')?.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  result.missingTargetIsVisibleAndInert = activeSpace() === 'f1'
    && broken?.getAttribute('data-target-state') === 'missing'
    && broken?.getAttribute('role') === 'img';
  await hp.setServerConfig((config) => {
    config.spaces.find((space) => space.id === 'f1').stairs
      .find((stair) => stair.id === linked.id).target_space_id = 'f1';
    return config;
  });
  broken = stairNode(straight.id);
  broken?.querySelector('.hp-stair-hit')?.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  result.selfTargetIsVisibleAndInert = activeSpace() === 'f1'
    && broken?.getAttribute('data-target-state') === 'self'
    && broken?.getAttribute('role') === 'img';
  await hp.setServerConfig((config) => {
    config.spaces.find((space) => space.id === 'f1').stairs
      .find((stair) => stair.id === linked.id).target_space_id = '__deleted__';
    return config;
  });
  broken = stairNode(straight.id);
  broken?.querySelector('.hp-stair-hit')?.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  await settled();
  result.deletedTargetIsVisibleAndInert = activeSpace() === 'f1'
    && broken?.getAttribute('data-target-state') === 'deleted'
    && broken?.getAttribute('role') === 'img';
  await hp.setMode('plan');
  await settleCamera();
  dialog = await openStairDialog(straight.id);
  result.brokenTargetHasRepairWarning = !!dialog?.querySelector('.hpf-hint.hpf-note-warning')
    && [...dialog.querySelectorAll('option')].every((option) => option.value !== '__deleted__');
  await hp.close(dialog, { via: 'cancel' });
  result.dialogCancelCloses = !root().querySelector('[data-hp="dialog"][data-kind="stairs"]');

  // A fixed-floor card keeps the same object visible but never presents a link.
  card.setConfig({ type: 'custom:houseplan-card', title: 'House Plan', icon_size: 3.4, floor: 'f1' });
  await settled();
  await hp.setMode('view');
  const fixed = stairNode(straight.id);
  fixed?.querySelector('.hp-stair-hit')?.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  await settled();
  result.fixedFloorIsVisibleAndInert = activeSpace() === 'f1'
    && fixed?.getAttribute('data-target-state') === 'fixed'
    && fixed?.getAttribute('role') === 'img';

  // Restore a valid link and prove that the same flat symbol/hit target is
  // projected with the floor in 2.5D and still performs its View action.
  card.setConfig({ type: 'custom:houseplan-card', title: 'House Plan', icon_size: 3.4 });
  await hp.setServerConfig((config) => {
    const source = config.spaces.find((space) => space.id === 'f1');
    source.stairs.find((stair) => stair.id === linked.id).target_space_id = 'garden';
    source.settings = { ...source.settings, show_borders: true };
    return config;
  });
  await hp.switchSpace('f1');
  try { await hp.setVolumetricView(true); }
  catch (error) {
    const diagnostic = { space: card._space, desired: card._desiredProjection, failed: card._plan3dFailure,
      floor: card._floorPreparation?.supportFacts };
    throw Error(`3D stair fixture did not start: ${JSON.stringify(diagnostic)}`, { cause: error });
  }
  for (let frame = 0; frame < 120 && !root().querySelector('canvas[data-hp-plan-3d-ready]'); frame++)
    await new Promise(resolve => requestAnimationFrame(resolve));
  const isoStair = stairNode(straight.id);
  const world = card._plan3dHost?.world;
  result.flatIsoSymbolSharesFloorProjection = stage().classList.contains('projection-iso')
    && !!isoStair?.closest('.iso-scene-surface')
    && !!isoStair?.querySelector('.hp-stair-hit')
    && !!world?.floorInkTexture
    && world.stairs.children.some(mesh => mesh.userData.plan3dPick?.id === `stair:${spiral.id}`);
  isoStair?.querySelector('.hp-stair-hit')?.dispatchEvent(
    new MouseEvent('click', { bubbles: true, composed: true }),
  );
  await settled();
  result.isoHitTargetNavigates = activeSpace() === 'garden';

  return result;
});
const earlyHistory = await page.evaluate(() => window.__stairHistory1269);
// The accepted writer drops the retired derived-segments field (#1015,
// compatibility inventory: until v1.21.3). This fixture has empty arrays only.
// Account for exactly that known ACK canonicalization; all real carriers,
// model version, foreign-floor data and unknown fields remain strict.
const expectedStairCarrier = structuredClone(earlyHistory.before.carrier);
for (const space of expectedStairCarrier.spaces)
  if (Array.isArray(space.segments) && space.segments.length === 0) delete space.segments;
checkAll({
  legacyStairMovePreservesAllOtherFields: isDeepStrictEqual({ ...earlyHistory.moved.record,
    x: earlyHistory.before.record.x, y: earlyHistory.before.record.y }, earlyHistory.before.record),
  legacyStairUndoRestoresFullRecord: isDeepStrictEqual(earlyHistory.undone.record, earlyHistory.before.record),
  legacyStairRedoRestoresFullRecord: isDeepStrictEqual(earlyHistory.redone.record, earlyHistory.moved.record),
  legacyStairReloadRestoresFullRecord: isDeepStrictEqual(earlyHistory.reloaded.record, earlyHistory.moved.record),
  legacyStairWireReadbackMatchesRedo: isDeepStrictEqual(earlyHistory.server.record, earlyHistory.moved.record),
  legacyStairArmedToolNeverDuplicates: ['moved','undone','redone','reloaded','server']
    .every(phase => earlyHistory[phase].count === earlyHistory.before.count),
  legacyStairModelAndCanonicalCarrierStayExact: ['moved','undone','redone','reloaded','server']
    .every(phase => isDeepStrictEqual(earlyHistory[phase].carrier, expectedStairCarrier)),
  legacyStairMoveUndoRedoReloadWaitForAck: earlyHistory.ackIdle,
});

// #686: a focused stair link paints no focus frame — neither the browser's
// ring nor a replacement — and it still follows with Enter. The oracle is
// pixels: the stair's area with a margin for the ring is captured unfocused
// and with keyboard focus, and the two frames must be byte-identical.
const focusProbe = await page.evaluate(async () => {
  const card = window.__card;
  const hp = window.__hpTest;
  await hp.setVolumetricView(false);
  await hp.switchSpace('f1');
  await hp.setMode('view');
  // The keyboard pixel witness starts after the native JS camera transition.
  for(let guard=0;card._cameraTransition?.active&&guard<120;guard++)await new Promise(resolve=>requestAnimationFrame(resolve));
  if(card._cameraTransition?.active)throw Error('Stair focus witness camera did not settle');
  await hp.settled();
  const node = card.renderRoot.querySelector('[data-hp="stair"][data-target-state="active"]');
  const rect = node?.getBoundingClientRect();
  return node ? { id: node.getAttribute('data-id'), x: rect.x, y: rect.y, w: rect.width, h: rect.height } : null;
});
out.focusProbeHasActiveStair = !!focusProbe && focusProbe.w > 0 && focusProbe.h > 0;
if (focusProbe) {
  const margin = 8;
  const clip = {
    x: Math.max(0, Math.floor(focusProbe.x - margin)), y: Math.max(0, Math.floor(focusProbe.y - margin)),
    width: Math.ceil(focusProbe.w + 2 * margin), height: Math.ceil(focusProbe.h + 2 * margin),
  };
  await page.mouse.move(1, 1);
  const shot = () => page.screenshot({ clip, animations: 'disabled', caret: 'hide' });
  const unfocused = await shot();
  // A real key press puts the page into keyboard modality, so the following
  // programmatic focus matches :focus-visible exactly like Tab would.
  await page.keyboard.press('Shift');
  const focused = await page.evaluate(async (id) => {
    const node = window.__card.renderRoot.querySelector(`[data-hp="stair"][data-id="${id}"]`);
    // Isolate focus paint from the browser scrolling the large SVG ancestor.
    // Keyboard modality, focus-visible and Enter navigation remain real.
    node?.focus({ preventScroll: true });
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      active: window.__card.renderRoot.activeElement === node,
      visible: !!node?.matches(':focus-visible'),
    };
  }, focusProbe.id);
  const withFocus = await shot();
  out.keyboardFocusReachesStair = focused.active && focused.visible;
  out.focusedStairPaintsNoFrame = focused.active && unfocused.equals(withFocus);
  await page.keyboard.press('Enter');
  out.focusedStairEnterNavigates = await page.evaluate(async () => {
    const card = window.__card;
    for (let guard = 0; card._cameraTransition?.active && guard < 90; guard++)
      await new Promise((resolve) => requestAnimationFrame(resolve));
    await window.__hpTest.settled();
    return card.renderRoot.querySelector('[data-hp="space-select-value"]')?.value === 'garden'
      || card.renderRoot.querySelector('[data-hp="space-tab"][aria-current="page"]')?.getAttribute('data-id') === 'garden';
  });
}

// #1098: actual native capture, thirty moves, and an HA tick while held.
const liveStart=await page.evaluate(async()=>{
 const c=window.__card,hp=window.__hpTest;
 await hp.setMode('view');await hp.setServerConfig(old=>({...old,spaces:[{id:'live1098',title:'Live',coordinate_version:1,cell_cm:1,
  rooms:[{id:'r',poly:[[.1,.1],[.9,.1],[.9,.9],[.1,.9]]}],wall_segments:[],partitions:[{id:'live-masonry',a:[.2,.6],b:[.6,.6],cm:15}],
  stairs:[{id:'live-stair',kind:'straight',x:.4,y:.4,angle:0,direction:'forward',length:.2,width:.1}]}],markers:[]}));
 await hp.setLayout({});await hp.setMode('plan');await hp.setTool('select');
 const node=c.renderRoot.querySelector('[data-hp="stair"][data-id="live-stair"] .hp-stair-hit');
 node.dispatchEvent(new MouseEvent('click',{bubbles:true,composed:true}));await hp.settled();
 const q=new DOMPoint(400,400).matrixTransform(c.renderRoot.querySelector('.plan-svg').getScreenCTM());return [q.x,q.y];
});
await page.waitForFunction(()=>!window.__card._modeTransitionBusy&&!window.__card._cameraTransition.active);
await page.mouse.move(...liveStart);await page.mouse.down();
await page.evaluate(async()=>{
 const c=window.__card;await window.__hpTest.settled();
 if(!c._editorRuntime.stairs.dragging)throw new Error('1098 native stair press did not capture');
 const probe={reasons:[],will:c.willUpdate,before:{...c._floorCacheBuilds},epoch:c._cfgEpoch,renders:0,syncs:0,body:c._renderBody,sync:c._deviceContacts.sync};
 c.willUpdate=function(changed){probe.reasons.push([...changed.keys()].map(String));return probe.will.call(this,changed);};
 c._renderBody=function(...args){probe.renders++;return probe.body.apply(this,args);}; // private-ok: #1098 passive full-render/contact-call counters; native DOM input still owns the gesture
 c._deviceContacts.sync=function(...args){probe.syncs++;return probe.sync.apply(this,args);};window.__stair1098=probe; // private-ok: #1098 passive full-render/contact-call counters; native DOM input still owns the gesture
});
await page.mouse.move(liveStart[0]+12,liveStart[1]+12,{steps:15});
// HA operational roster intake is a distinct stimulus, outside pointer-only AC1.
await page.evaluate(async()=>{const c=window.__card,p=window.__stair1098,id=Object.keys(c.hass.states)[0],old=c.hass.states[id],before=[p.renders,p.syncs];
 c.hass={...c.hass,states:{...c.hass.states,[id]:{...old,state:old.state==='on'?'off':'on'}}};
 await window.__hpTest.settled();p.tickRenders=p.renders-before[0];p.tickSyncs=p.syncs-before[1];
 p.tickKeptPreview=c._editorRuntime.stairs.dragging&&c._editorRuntime.stairs.live&&c._cfgEpoch===p.epoch&&c._serverCfg.spaces[0].stairs[0].x===.4;
});
await page.mouse.move(liveStart[0]+24,liveStart[1]+24,{steps:15});
Object.assign(out,await page.evaluate(()=>{
 const c=window.__card,p=window.__stair1098;
 const layer=c.renderRoot.querySelector('[data-hp-live-stairs]'),walls=c.renderRoot.querySelector('.wallbodies');
 return {ac1098LiveStairsKeepTheirMasonryOrder:!!layer?.querySelector('.hp-stairs-layer')&&!!walls&&!!(layer.compareDocumentPosition(walls)&Node.DOCUMENT_POSITION_FOLLOWING),
 ac1098ThirtyNativeStairMovesKeepPhysics:['wallUnion','physicalBodies','innerContour','lightBarrier'].every(k=>c._floorCacheBuilds[k]===p.before[k]),
  ac1098ThirtyNativeStairMovesKeepContacts:p.syncs-p.tickSyncs===0,ac1098ThirtyNativeStairMovesUseLive:p.renders-p.tickRenders===0&&c._liveEditorPaintCount>0,
  ac1098StairAndHaTickStayTransient:p.tickKeptPreview&&c._cfgEpoch===p.epoch&&c._serverCfg.spaces[0].stairs[0].x===.4};
}));
console.log('diagnostic1098',await page.evaluate(()=>({renders:window.__stair1098.renders,syncs:window.__stair1098.syncs,reasons:window.__stair1098.reasons})));
await page.mouse.up();
Object.assign(out,await page.evaluate(async()=>{
 const c=window.__card,p=window.__stair1098;await window.__hpTest.settled();
 c.willUpdate=p.will;c._renderBody=p.body;c._deviceContacts.sync=p.sync; // private-ok: #1098 restore the original passive counter methods after the native gesture
 const deadline=performance.now()+5000;while((c._saveConfigDebounced.pending()||c._writesPending>0)&&performance.now()<deadline)await new Promise(r=>setTimeout(r,16));
 await window.__hpTest.settled();return {ac1098NativeStairCommitPersists:c._serverCfg.spaces[0].stairs[0].x!==.4,
 ac1098NativeStairCommitKeepsMasonry:['wallUnion','physicalBodies','innerContour','lightBarrier'].every(k=>c._floorCacheBuilds[k]===p.before[k])};
}));
// #1100: an independent complete current model, after the legacy scenarios.
// Canonicalization is fixture preparation; native input owns the measured edit/history.
const historyRooms = [
  { id: 'history-left', poly: [[.5,.5],[2.5,.5],[2.5,4.5],[.5,4.5]] },
  { id: 'history-right', poly: [[2.5,.5],[4.5,.5],[4.5,4.5],[2.5,4.5]] },
];
const historyFixture = commitWallSegmentModel({spaces:[{id:'history1100',title:'History',coordinate_version:1,cell_cm:1,rooms:historyRooms,
  walls:historyRooms.flatMap(room=>room.poly.map((a,index)=>({key:fixtureWallKey(a,room.poly[(index+1)%4]),cm:10}))),
  partitions:[{id:'history-body',a:[1,3.75],b:[4,3.75],cm:15}]}],markers:[],settings:{}}).config;
historyFixture.spaces[0].stairs=[{id:'history-stair',kind:'straight',x:2,y:2,length:1,width:.5,angle:0,
  direction:'forward',color:'#ffffff',opacity:1,fill_color:'#ffffff',fill_opacity:0}];
await page.evaluate(async fixture=>{
 const hp=window.__hpTest;await hp.waitForWrites();await hp.setVolumetricView(false);await hp.setMode('view');
 await hp.setServerConfig(fixture);await hp.setLayout({});await hp.switchSpace('history1100');
 await hp.setMode('plan');await hp.setTool('select');await hp.waitForWrites();await hp.settled();
},historyFixture);
await page.waitForFunction(()=>!window.__card._modeTransitionBusy&&!window.__card._cameraTransition.active);
const historyObserve=()=>page.evaluate(()=>{
 const c=window.__card,space=c._spaceModel(),node=c.renderRoot.querySelector('[data-hp="stair"][data-id="history-stair"]');
 const areas=Object.fromEntries(space.rooms.map(room=>[room.id,c._roomArea(room)]));
 return {document:JSON.stringify(c._serverCfg),areas,
  pose:[node?.querySelector('.hp-stair-outline')?.getAttribute('points'),node?.querySelector('.hp-stair-arrow')?.getAttribute('d')],
  builds:[c._floorCacheBuilds.wallUnion,c._floorCacheBuilds.physicalBodies]};
});
const historyBefore=await historyObserve();
out.history1100CompleteCarrier=await page.evaluate(()=>{
 const c=window.__card._serverCfg;return c.model_version===11&&c.spaces.every(space=>Array.isArray(space.wall_segments)
  &&space.rooms.every(room=>Array.isArray(room.wall_ids)&&room.wall_ids.length===room.poly.length));
});
await page.locator('houseplan-card').locator('[data-hp="stair"][data-id="history-stair"] .hp-stair-hit').click();
const historyPoints=await page.evaluate(()=>{
 const matrix=window.__card.renderRoot.querySelector('.plan-svg').getScreenCTM();
 return [[2000,2000],[2750,2200]].map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(matrix);return[p.x,p.y];});
});
await page.mouse.move(...historyPoints[0]);await page.mouse.down();await page.mouse.move(...historyPoints[1],{steps:6});await page.mouse.up();
await page.evaluate(async()=>{await window.__hpTest.waitForWrites();await window.__hpTest.settled();});
const historyMoved=await historyObserve();
out.history1100NativeMoveChangesPaint=JSON.stringify(historyMoved.pose)!==JSON.stringify(historyBefore.pose);
out.history1100NativeMoveChangesRoomAreas=JSON.stringify(historyMoved.areas)!==JSON.stringify(historyBefore.areas);
for(const [direction,expected]of[['undo',historyBefore],['redo',historyMoved]]){
 await page.keyboard.press(direction==='undo'?'Control+z':'Control+Shift+z');
 await page.evaluate(async()=>{await window.__hpTest.waitForWrites();await window.__hpTest.settled();});
 const observed=await historyObserve();
 out[`history1100${direction}ExactDocument`]=observed.document===expected.document;
 out[`history1100${direction}CleanFloorReadback`]=JSON.stringify(observed.areas)===JSON.stringify(expected.areas);
 out[`history1100${direction}StairPaintReadback`]=JSON.stringify(observed.pose)===JSON.stringify(expected.pose);
 out[`history1100${direction}NoPhysicalBuilds`]=JSON.stringify(observed.builds)===JSON.stringify(historyMoved.builds);
}
Object.assign(out,await stairsPlacementPreview(page));
checkAll(out);
await finish(browser, out);
