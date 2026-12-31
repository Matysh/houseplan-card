import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePoint, readSourcePoint } from '../test-build/plan-exact.js';
import { canSetGloss, defaultFinish, finishRepeat, materialsFor, resolveFinish, tilePattern } from '../test-build/finishes/catalog.js';
import { finishTileUv, fittedImageRect, imageBudgetScale } from '../test-build/finishes/projection.js';
import { straightWall } from '../test-build/finishes/wall-selection.js';
import { collapseFinish, samePropsThrough, splitFinish } from '../test-build/wall-finish-binding.js';

const node = (id, x, y = 0) => ({ id, p: encodePoint(readSourcePoint([x, y])) });
const edge = (id, from, to, cm = 10) => ({ id, from, to, cm, kind: 'partition' });
const reference = id => ({ id, kind: 'partition' });

test('straight wall follows face orientation through a T junction but stops at a thickness step', () => {
  const edges = [edge('first', 'a', 'b'), edge('reversed', 'c', 'b'),
    edge('third', 'c', 'd'), edge('thicker', 'd', 'e', 20), edge('branch', 'b', 'tee')];
  const graph = { version: 1, nodes: [node('a', 0), node('b', 1), node('c', 2),
    node('d', 3), node('e', 4), node('tee', 1, 1)], edges, rooms: [], dependencies: [] };
  assert.deepEqual(straightWall(graph, { edge: reference('reversed'), side: 'left' }), [
    { edge: reference('reversed'), side: 'left' },
    { edge: reference('third'), side: 'right' },
    { edge: reference('first'), side: 'right' },
  ]);
});

test('split and collapse retain outer finishes and respect opposite edge orientation', () => {
  const brick = { material: 'brick' }, stone = { material: 'stone' };
  const paint = { material: 'paint', color: '#ffffff' };
  const attrs = { finish: { left: brick, right: stone, start: paint, end: paint }, height_cm: 125 };
  const first = { ...edge('left', 'a', 'b'), props: structuredClone(attrs) };
  const second = { ...edge('right', 'b', 'c'), props: structuredClone(attrs) };
  splitFinish(first, second);
  assert.deepEqual(first.props.finish, { left: brick, right: stone, start: paint });
  assert.deepEqual(second.props.finish, { left: brick, right: stone, end: paint });
  const opposite = { ...second, from: 'c', to: 'b', props: { height_cm: 125,
    finish: { left: stone, right: brick, start: paint } } };
  assert.equal(samePropsThrough(first, opposite, 'b'), true);
  collapseFinish(first, opposite, 'b');
  assert.deepEqual(first.props, attrs);
});

test('a tile repeat measures two physical tiles per axis and coordinates stay in the plan frame', () => {
  const finish = { ...defaultFinish('tile'), cell_cm: [30, 60], offset_cm: [7, 11] };
  assert.deepEqual(finishRepeat(finish), [60, 120]);
  assert.deepEqual(finishTileUv(37, 71, finish), [.5, .5]);
  assert.deepEqual(finishTileUv(67, 131, finish), [1, 0]);
  const rotated = finishTileUv(7, 41, { ...finish, angle: 90 });
  assert.ok(Math.abs(rotated[0] - .5) < 1e-10 && Math.abs(rotated[1] - 1) < 1e-10);
});

test('different picture fitting policies and a uniform image budget keep content proportions', () => {
  assert.deepEqual(fittedImageRect([300, 300], [400, 200], 'cover'), [-150, 0, 600, 300]);
  assert.deepEqual(fittedImageRect([300, 300], [400, 200], 'contain'), [0, 75, 300, 150]);
  assert.deepEqual(fittedImageRect([300, 300], [400, 200], 'stretch'), [0, 0, 300, 300]);
  assert.equal(imageBudgetScale(Array(4).fill({ width: 4000, height: 6000 })), .5);
});

test('material defaults, allowed image owners and future material fallback are data-driven', () => {
  assert.deepEqual(materialsFor('floor').slice(0, 4), ['wood', 'tile', 'stone', 'carpet']);
  assert.ok(materialsFor('column').includes('image'));
  assert.ok(!materialsFor('frame').includes('image'));
  assert.deepEqual(resolveFinish({ material: 'wood', variant: 'future' }), undefined);
  assert.equal(defaultFinish('paint', '#aa00aa').color, '#aa00aa');
  assert.equal(defaultFinish('wood', '#aa00aa').color, '#d8b688');
});

test('legacy column text is ignored as paint and survives Undo', async () => {
  const { SurfaceFinishDraft, updateFinishes } = await import('../test-build/finishes/draft.js');
  const space = { rooms: [], wall_columns: [{ id: 'legacy', shape: 'square', center: [10, 10], cm: 25, finish: 'brick' }] };
  const address = { kind: 'column', id: 'legacy' };
  const draft = new SurfaceFinishDraft(space);
  assert.equal(draft.get(address), undefined);
  draft.set(address);
  assert.deepEqual(draft.edits(), []);
  const paint = { material: 'paint', color: '#b57a58' };
  draft.set(address, paint);
  const changes = draft.edits();
  const next = updateFinishes(space, changes);
  assert.deepEqual(next.wall_columns[0].finish, paint);
  assert.deepEqual(updateFinishes(next, changes, 'undo'), space);
});

test('one draft changes multiple opening parts and restores mixed floor finishes on undo', async () => {
  const { SurfaceFinishDraft, updateFinishes } = await import('../test-build/finishes/draft.js');
  const red = { material: 'paint', color: '#ff0000' };
  const blue = { material: 'paint', color: '#0000ff' };
  const space = { rooms: [{ id: 'a', finish: { floor: red } }, { id: 'b' }],
    openings: [{ id: 'w', finish: { frame: blue } }] };
  const first = { kind: 'floor', id: 'a' }, peer = { kind: 'floor', id: 'b' };
  const draft = new SurfaceFinishDraft(space);
  draft.set(first, blue);
  draft.set({ kind: 'opening', id: 'w', part: 'frame' }, undefined);
  draft.set({ kind: 'opening', id: 'w', part: 'sill' }, red);
  const changes = draft.edits(address => address.kind === 'floor' ? [peer] : []);
  assert.equal(changes.length, 4);
  const next = updateFinishes(space, changes);
  assert.deepEqual(next.rooms.map(room => room.finish?.floor), [blue, blue]);
  assert.deepEqual(next.openings[0].finish, { sill: red });
  assert.deepEqual(updateFinishes(next, changes, 'undo'), space);
  next.rooms[1] = { ...next.rooms[1], finish: { floor: red } };
  assert.throws(() => updateFinishes(next, changes, 'undo'), /stale-surface-finish/);
});

test('style edits reuse the prepared wall boundaries', async () => {
  const { MasonryFinishFaces } = await import('../test-build/finishes/wall-faces.js');
  const paint = color => ({ material: 'paint', color });
  const a = { id: 'masonry', a: [0, 0], b: [20, 0], cm: 2, finishKind: 'wall',
    finish: { left: paint('#aa0000') } };
  const boundaries = [[[[0, -1, 0], [20, -1, 0], [20, -1, 10], [0, -1, 10]]]];
  const masonry = new MasonryFinishFaces([a], [], 1, 10);
  const old = masonry.splitSides(boundaries).painted[0];
  const coordinates = old.faces;
  assert.equal(old.finish.color, '#aa0000');
  masonry.restyle([{ ...a, finish: { left: paint('#00aa00') } }], []);
  assert.equal(old.finish.color, '#00aa00');
  assert.equal(old.faces, coordinates);
});

test('#2057 two unequal wall finishes meet at the outside mitre of the actual shell', async () => {
  const { MasonryFinishFaces } = await import('../test-build/finishes/wall-faces.js');
  const { resolveSurfaceSelection } = await import('../test-build/finishes/picking.js');
  const { architectureFinishScene } = await import('../test-build/finishes/scene.js');
  const { physicalBodySet } = await import('../test-build/physical-geometry.js');
  const { plan3dWallShell, plan3dWallSideFaces } = await import('../test-build/plan-3d-wall-shell.js');
  const cap = { material: 'paint', color: '#338800' };
  const walls = [
    { id: 'thick', a: [0, 0], b: [100, 0], cm: 20, finishKind: 'partition' },
    { id: 'thin', a: [100, 0], b: [100, 100], cm: 10, finishKind: 'partition' },
  ];
  const divider = { id: 'room-boundary', a: [100, 0], b: [200, 0], cm: 0 };
  const outerPlanes = [p => p[1] === -10, p => p[0] === 105];
  const apex = ([x, y]) => x === 105 && y === -10;

  const fitted = ['a', 'b'].map(id => ({
    material: 'image', image: { asset_id: id.repeat(64), fit: 'cover' },
  }));
  for (const [reverse, finishes] of [
    [false, [{ material: 'brick' }, { material: 'stone' }]],
    [true, [{ material: 'paint', color: '#aa0000' }, { material: 'paint', color: '#ffffff' }]],
    [false, fitted],
    [true, fitted],
  ]) {
    const face = reverse ? 'right' : 'left';
    const partitions = walls.map((wall, index) => ({
      ...wall, ...(reverse && { a: wall.b, b: wall.a }), finish: { [face]: finishes[index], top: cap },
    }));
    const allWalls = [...partitions, divider];
    const nodes = [node('a', 0), node('corner', 100), node('b', 100, 100)];
    const edges = [edge('thick', 'a', 'corner', 20), edge('thin', 'corner', 'b', 10)]
      .map(row => reverse ? { ...row, from: row.to, to: row.from } : row);
    const space = { partitions: allWalls, plan_graph: { version: 1, nodes, edges, rooms: [], dependencies: [] } };
    const { geometry } = physicalBodySet(space, 1);
    const shell = plan3dWallShell(geometry, [], 40);
    const faces = plan3dWallSideFaces(shell.bands).map(ring => [ring]);
    const finishScene = architectureFinishScene(space, [], () => undefined);
    const masonry = new MasonryFinishFaces(finishScene.walls, [], 1, 40, finishScene.graph, finishScene.allWalls);
    const parts = masonry.splitSides(faces);
    for (const [index, plane] of outerPlanes.entries()) {
      const projection = parts.painted.find(painted => painted.finish === finishes[index]);
      assert.ok(projection?.faces.length);
      assert.ok(projection.faces.flat(2).every(plane), 'finish stays on its own plane');
      assert.ok(projection.faces.flat(2).some(apex), 'both finishes reach the common outside edge');
      assert.ok(parts.plain.every(([ring]) => !ring.every(plane)), 'no bare strip on either outside plane');
      if (finishes === fitted) assert.deepEqual(projection.basis.frame.map(value => value + 0),
        index === 0 ? [0, -40, 105, 0] : [-10, -40, 100, 0], 'the image spans the extended physical face');
    }
    const caps = shell.bands[0].polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x, y, 40])));
    const paintedCaps = masonry.splitCaps(caps).painted;
    assert.equal(paintedCaps.length, 2);
    assert.ok(paintedCaps.every(painted => painted.finish === cap));
    assert.deepEqual(resolveSurfaceSelection({
      kind: 'wall', point: [105, 20, -8], normal: [1, 0, 0],
    }, space, [], 1), { kind: 'wall', edge: reference('thin'), face });
  }
});

test('outlining adjacent masonry bands removes seams but keeps an aperture', async () => {
  const { finishOutline } = await import('../test-build/finishes/outline.js');
  const rectangle = (x1, x2, y1, y2) => [[[x1, 0, y1], [x2, 0, y1], [x2, 0, y2], [x1, 0, y2]]];
  const rendered = finishOutline([{ basis: { tangent: [1, 0], start: 0 }, finish: { material: 'paint' },
    faces: [rectangle(0, 20, 0, 3), rectangle(0, 6, 3, 7), rectangle(14, 20, 3, 7), rectangle(0, 20, 7, 10)] }]);
  const horizontal = [];
  for (let index = 0; index < rendered.count; index += 2) {
    if (rendered.getY(index) === rendered.getY(index + 1)) horizontal.push([
      Math.min(rendered.getX(index), rendered.getX(index + 1)),
      Math.max(rendered.getX(index), rendered.getX(index + 1)), rendered.getY(index),
    ]);
  }
  assert.deepEqual(horizontal.sort((a, b) => a[2] - b[2]), [[0, 20, 0], [6, 14, 3], [6, 14, 7], [0, 20, 10]]);
});

test('an object finish uses its existing part colors without affecting another instance', async () => {
  const { findFinish, updateFinishes } = await import('../test-build/finishes/draft.js');
  const chair = { id: 'chair', kind: 'furniture', material_colors: { 'furn.body': '#778899', 'furn.legs': '#332211' },
    material_patterns: { 'furn.body': 'original' } };
  const other = { ...chair, id: 'other' };
  const space = { rooms: [], decor: [chair, other] };
  const address = { kind: 'object', collection: 'decor', id: chair.id, part: 'furn.body' };
  const change = { address, before: findFinish(space, address), after: { material: 'paint', color: '#113355' } };
  const next = updateFinishes(space, [change]);
  assert.equal(next.decor[0].material_colors['furn.body'], '#113355');
  assert.equal(next.decor[0].material_colors['furn.legs'], '#332211');
  assert.equal(next.decor[0].material_patterns, chair.material_patterns);
  assert.equal(next.decor[1], other);
  const reset = updateFinishes(next, [{ address, before: change.after }]);
  assert.deepEqual(reset.decor[0].material_colors, { 'furn.legs': '#332211' });
  assert.equal(reset.decor[0].material_modes, undefined);
});

test('#2145 brick keeps a fixed format and legacy plans open without losing their other settings', () => {
  const saved = { material: 'brick', color: '#765432', cell_cm: [38, 12], layout: 'grid',
    joint: { mm: 10, color: '#ffeadb' }, angle: 90, offset_cm: [3, 5] };
  const old = structuredClone(saved);
  const finish = resolveFinish(saved);
  assert.deepEqual(saved, old);
  assert.deepEqual(finish.cell_cm, [25, 6.5]);
  assert.equal(finish.variant, 'standard');
  assert.equal(finish.layout, 'half');
  assert.deepEqual(finishRepeat(finish), [130, 120]);
  assert.deepEqual(finish.joint, saved.joint);
  assert.deepEqual(finish.offset_cm, saved.offset_cm);
  assert.equal(finish.angle, saved.angle);
  for (const variant of ['standard', 'facing', 'handmade', 'aged', 'smoked']) {
    assert.equal(resolveFinish({ material: 'brick', variant }).variant, variant);
  }
  for (const variant of ['plain', 'stripe', 'pattern', 'linen']) {
    assert.equal(resolveFinish({ material: 'wallpaper', variant }).variant, variant);
  }
  for (const material of ['brick', 'concrete', 'carpet']) assert.equal(canSetGloss({ material }), false);
  assert.equal(canSetGloss({ material: 'stone', variant: 'rough' }), false);
  assert.equal(canSetGloss({ material: 'stone', variant: 'marble' }), true);
});

test('#2145 tile presets only reset size and bond on an actual pattern selection', () => {
  const square = { ...defaultFinish('tile'), color: '#112233', gloss: 'satin',
    joint: { mm: 3, color: '#445566' }, angle: 27, offset_cm: [7, 11] };
  const subway = { ...square, variant: 'subway', ...tilePattern('subway') };
  assert.deepEqual(subway.cell_cm, [20, 10]);
  assert.equal(subway.layout, 'half');
  const manual = { ...subway, cell_cm: [32, 19], layout: 'grid' };
  assert.deepEqual(resolveFinish(JSON.parse(JSON.stringify(manual))), manual);
  const again = { ...subway, variant: 'square', ...tilePattern('square') };
  assert.deepEqual(again, square);
  assert.equal(resolveFinish({ material: 'tile', variant: 'hexagon' }).variant, 'hexagon');
});

test('#2145 room probes omit overlays, stay cached during camera motion, and release inactive or context-lost maps', async () => {
  const { RoomReflections, linkProbe } = await import('../test-build/finishes/room-probes.js');
  const { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, WebGLCoordinateSystem } = await import('three');
  const mirrors = new RoomReflections();
  const rooms = [
    { id: 'left', geometry: [[[[0, 0], [100, 0], [100, 100], [0, 100]]]] },
    { id: 'right', geometry: [[[[100, 0], [200, 0], [200, 100], [100, 100]]]] },
  ];
  mirrors.configure(rooms, [], 100);
  mirrors.sceneChanged([{ walls: [['north']] }], ['door:closed', 'window:closed']);
  const scene = new Scene();
  const overlay = new Mesh(new PlaneGeometry(), new MeshStandardMaterial());
  const floor = new Mesh(new PlaneGeometry(), new MeshStandardMaterial());
  scene.add(overlay, floor);
  const room = mirrors.floor('left');
  linkProbe(floor.material, room);
  let faces = 0;
  let target = null;
  let cubeFace = 0;
  let mip = 0;
  const renderer = {
    coordinateSystem: WebGLCoordinateSystem,
    xr: { enabled: false }, clippingPlanes: [], autoClear: false,
    getRenderTarget: () => target,
    getActiveCubeFace: () => cubeFace,
    getActiveMipmapLevel: () => mip,
    setRenderTarget(texture, face = 0, level = 0) { target = texture; cubeFace = face; mip = level; },
    render(_scene, camera) {
      faces++;
      assert.equal(overlay.visible, false);
      assert.equal(room.enabled.value, 0, 'capture has no reflection feedback');
      assert.ok(camera.getWorldPosition(camera.position.clone()).distanceTo(room.center) < 1e-8);
      assert.equal(this.clippingPlanes.length, 4);
      assert.ok(this.clippingPlanes[1].distanceToPoint(camera.position.clone().setX(150)) < 0);
    },
  };
  mirrors.render(renderer, scene, [overlay]);
  const map = room.map.value;
  assert.ok(map);
  assert.equal(overlay.visible, true);
  assert.equal(target, null);
  assert.deepEqual(renderer.clippingPlanes, []);
  mirrors.configure(rooms, [], 100);
  mirrors.sceneChanged([{ walls: [['north']] }], ['window:closed', 'door:closed']);
  mirrors.render(renderer, scene, [overlay]);
  assert.equal(faces, 6);
  assert.equal(room.map.value, map);
  mirrors.sceneChanged([{ walls: [['north']] }], ['window:closed', 'door:open']);
  mirrors.render(renderer, scene, [overlay]);
  assert.equal(faces, 12);
  mirrors.sky([.8, .9, 1]);
  mirrors.render(renderer, scene, [overlay]);
  assert.equal(faces, 18);
  assert.equal(room.map.value, map);
  let released = 0;
  room.target.addEventListener('dispose', () => released++);
  mirrors.invalidate();
  assert.equal(released, 1);
  assert.equal(room.map.value, null);
  mirrors.render(renderer, scene, [overlay]);
  assert.equal(faces, 24);
  assert.notEqual(room.map.value, map);
  floor.visible = false;
  mirrors.mark();
  mirrors.render(renderer, scene, [overlay]);
  assert.equal(room.map.value, null);
  assert.equal(faces, 24);
});
