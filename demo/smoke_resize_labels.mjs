// #300/#1381: Resize keeps one area per owner, while the common resolver
// measures both sides of the changed side walls in both rooms.
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch(undefined, 1, [], {}, undefined, undefined,
  '/demo.html?large-coordinate-fixture');

const result = await page.evaluate(async () => {
  const card = window.__card;
  const scale = 5; // physical size of the original 12 m authored floor
  const out = {};
  const update = async () => {
    card._cfgEpoch++;
    card.requestUpdate();
    await card.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  };
  const rectRoom = (id, x0, y0, x1, y1) => ({
    id, name: id, area: null,
    poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
      .map(([x, y]) => [x * scale / 1000, y * scale / 1000]),
  });

  // This smoke exercises Resize labels, not the View -> editor animation.
  // Enter atomically so the transition controller cannot settle its saved
  // camera over the explicit non-default zoom later in this scenario.
  card._setMode('plan', false);
  card._tool = 'resize';
  let space = card._serverCfg.spaces.find((candidate) => candidate.id === card._space);
  space.rooms = [
    rectRoom('label-left', 200, 100, 300, 500),
    rectRoom('label-right', 300, 100, 400, 500),
  ];
  space.openings = [];
  delete space.walls;
  delete space.open_spans;
  delete space.partitions;
  delete space.room_drafts;
  delete space.wall_columns;
  card._resize.reset();
  await update();

  // #645: move the left room's session-only gear away from the live area
  // label. The old automatic centre still collides and would add a tangent
  // offset, so this distinguishes the rendered centre from the stale one.
  const gearPoint = [292 * scale, 140 * scale];
  card._editorRuntime.roomGear.positions.set(`${space.id}\u0000label-left`, gearPoint);
  await update();

  const resizeHandle = () => [...card.renderRoot.querySelectorAll('.rszhandle')]
    .find((node) => Math.abs(Number(node.getAttribute('cx')) - 300 * scale) < 1
      && Math.abs(Number(node.getAttribute('cy')) - 300 * scale) < 1
      && node.getAttribute('aria-disabled') === 'false');
  let handle = resizeHandle();
  const stage = card.renderRoot.querySelector('.stage');
  const stageRect = stage.getBoundingClientRect();
  const svg = stage.querySelector('svg');
  const [vx, vy, vw, vh] = svg.getAttribute('viewBox').split(' ').map(Number);
  const screen = (x, y) => [
    stageRect.left + ((x * scale - vx) / vw) * stageRect.width,
    stageRect.top + ((y * scale - vy) / vh) * stageRect.height,
  ];
  const [sx, sy] = screen(300, 300);
  const [tx] = screen(325, 300);
  const [shrinkX] = screen(275, 300);
  const dispatch = (type, x, y) => handle?.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 300, pointerType: 'mouse',
    clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1,
  }));

  // Review r1 M1: this preview temporarily excludes the moved button from the
  // left room. It may use an automatic centre for label placement, but it must
  // not erase the session position because pointercancel restores the room.
  const movedGearKey = `${space.id}\u0000label-left`;
  dispatch('pointerdown', sx, sy);
  dispatch('pointermove', shrinkX, sy);
  await update();
  out.previewKeepsMovedGear = JSON.stringify(
    card._editorRuntime.roomGear.positions.get(movedGearKey),
  ) === JSON.stringify(gearPoint);
  dispatch('pointercancel', shrinkX, sy);
  await update();
  out.cancelRestoresMovedGear = JSON.stringify(
    card._editorRuntime.roomGear.positions.get(movedGearKey),
  ) === JSON.stringify(gearPoint);

  handle = resizeHandle();
  dispatch('pointerdown', sx, sy);
  dispatch('pointermove', tx, sy);
  await update();

  const live = card._resize?.liveLabels || [];
  const lengths = [...card.renderRoot.querySelectorAll('[data-hp="wall-side-dimension"]')];
  const areas = live.filter((label) => label.kind === 'area');
  out.dragStarted = card._resize?.dragging === true;
  out.bothRoomsBothSides = lengths.length === 8;
  out.movingWallLengthAbsent = lengths.every((label) =>
    Math.abs(JSON.parse(label.dataset.from)[0] - JSON.parse(label.dataset.to)[0]) > 1);
  out.oldAxisHighlightRemoved = card.renderRoot.querySelectorAll(
    '[data-hp="resize-measured-edge"],.rszmeasurehalo,.rszmeasureink',
  ).length === 0;
  out.twoAreas = card.renderRoot.querySelectorAll('[data-hp="resize-area-label"]').length === 2;
  out.twoLeaders = card.renderRoot.querySelectorAll('[data-hp="resize-area-leader"]').length === 2;
  out.oppositeSides = new Set(areas.map((label) => label.placement.side)).size === 2;
  out.gearVisible = card.renderRoot.querySelectorAll('[data-hp="room-settings"]').length === 2;
  const areaRects = [...card.renderRoot.querySelectorAll('[data-hp="resize-area-label"]')]
    .map((label) => label.getBoundingClientRect());
  out.areasDoNotOverlap = areaRects.length === 2 && (
    areaRects[0].right <= areaRects[1].left || areaRects[0].left >= areaRects[1].right
      || areaRects[0].bottom <= areaRects[1].top || areaRects[0].top >= areaRects[1].bottom
  );
  out.gearAvoided = areas.every((area) => {
    const label = card.renderRoot.querySelector(
      `[data-hp="resize-area-label"][data-room="${area.roomId}"]`,
    );
    const gear = card.renderRoot.querySelector(
      `[data-hp="room-settings"][data-room="${area.roomId}"]`,
    );
    if (!label || !gear) return false;
    const a = label.getBoundingClientRect();
    const b = gear.getBoundingClientRect();
    return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  });
  out.tangentAvoidanceUsed = areas.some((label) => Math.abs(label.placement.tangentOffsetPx) > 0);
  out.movedGearDrivesResizePlacement = (
    areas.find((label) => label.roomId === 'label-left')?.placement.tangentOffsetPx
  ) === 0;

  dispatch('pointerup', tx, sy);
  await update();
  out.cleanedAfterCommit = card._resize?.liveLabels === null
    && card.renderRoot.querySelectorAll('[data-hp^="resize-"]').length === 0;

  // Repeat the actual browser gesture at a non-default zoom. The footprint is
  // recomputed from current view.w/iconCqw rather than reusing the first frame.
  await window.__hpTest.waitForWrites();
  space = card._serverCfg.spaces.find((candidate) => candidate.id === card._space);
  space.rooms = [
    rectRoom('label-left', 200, 100, 300, 500),
    rectRoom('label-right', 300, 100, 400, 500),
  ];
  // The second scenario is a new raw pre-identity input, not an edit of the
  // graph/materialized wall catalogue produced by the first real gesture.
  card._serverCfg.model_version = 8;
  for (const source of card._serverCfg.spaces) delete source.plan_graph;
  delete space.wall_segments;
  delete space.walls;
  card._resize.reset();
  card._zoomAt(stage.clientWidth / 2, stage.clientHeight / 2, 2);
  await update();
  // Camera commands now interpolate; pointerdown intentionally cancels a live
  // transition, so start the second gesture only after the requested zoom lands.
  while (card._cameraTransition.active)
    await new Promise(resolve => requestAnimationFrame(resolve));
  const zoomHandle = [...card.renderRoot.querySelectorAll('.rszhandle')]
    .find((node) => Math.abs(Number(node.getAttribute('cx')) - 300 * scale) < 1
      && Math.abs(Number(node.getAttribute('cy')) - 300 * scale) < 1
      && node.getAttribute('aria-disabled') === 'false');
  const zoomSvg = stage.querySelector('svg');
  const zoomScreen = (x, y) => {
    const point = new DOMPoint(x * scale, y * scale).matrixTransform(zoomSvg.getScreenCTM());
    return [point.x, point.y];
  };
  const [zsx, zsy] = zoomScreen(300, 300);
  const [ztx] = zoomScreen(325, 300);
  const zoomDispatch = (type, x, y) => zoomHandle?.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerId: 301, pointerType: 'mouse',
    clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1,
  }));
  zoomDispatch('pointerdown', zsx, zsy);
  zoomDispatch('pointermove', ztx, zsy);
  await update();
  const zoomAreas = [...card.renderRoot.querySelectorAll('[data-hp="resize-area-label"]')];
  out.nonDefaultZoomActive = card._zoom > 1 && zoomAreas.length === 2;
  out.gearAvoidedAtNonDefaultZoom = zoomAreas.every((label) => {
    const gear = card.renderRoot.querySelector(
      `[data-hp="room-settings"][data-room="${label.getAttribute('data-room')}"]`,
    );
    if (!gear) return false;
    const a = label.getBoundingClientRect();
    const b = gear.getBoundingClientRect();
    return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
  });
  zoomDispatch('pointercancel', ztx, zsy);
  await update();
  out.cleanedAfterZoomCancel = card._resize?.liveLabels === null;
  return out;
});

checkAll(result);
await finish(browser);
