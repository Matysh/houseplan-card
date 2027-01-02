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
    const finishScene = architectureFinishScene(space, [], () => undefined, undefined, undefined, true);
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

test('#2145 cube refresh waits for the final light frame and captures all active rooms', async () => {
  const { RoomReflections, linkProbe } = await import('../test-build/finishes/room-probes.js');
  const { Plan3dLightMotion } = await import('../test-build/plan-3d-light-motion.js');
  const { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, WebGLCoordinateSystem } = await import('three');
  const reflections = new RoomReflections();
  const light = new Plan3dLightMotion();
  const geometry = x => [[[[x, 0], [x+80, 0], [x+80, 80], [x, 80]]]];
  reflections.configure([{ id:'a', geometry:geometry(0) },{ id:'b', geometry:geometry(80) }], [], 80);
  const scene = new Scene(), captured = [];
  for (const id of ['a','b']) {
    const mesh = new Mesh(new PlaneGeometry(), new MeshStandardMaterial());
    linkProbe(mesh.material, reflections.floor(id));
    scene.add(mesh);
  }
  let target = null;
  let prepared = 0, queued = 0, intensity = 0;
  const renderer = {
    coordinateSystem:WebGLCoordinateSystem, xr:{ enabled:false }, clippingPlanes:[], autoClear:false, extensions:new Set(['KHR_parallel_shader_compile']), info:{ programs:[] }, compile: () => new Set(),
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget(texture) { target = texture; },
    render(_scene, camera) { captured.push([Math.round(camera.getWorldPosition(camera.position.clone()).x), intensity]); },
  };
  const emit = (strength, color = '#ffffff') => [{ id:'light', points:[[0,0]], height:40, radius:90, intensity:strength, color }];
  light.set(emit(0), 'room', 0, false);
  light.set(emit(1), 'room', 0, true, [.8, .9, 1]);
  const paint = when => {
    const frame = light.frame(when);
    intensity = frame.sources[0].intensity;
    reflections.setLightingTransition(frame.active);
    reflections.sky(light.skyAt(when));
    reflections.mark();
  };
  const draw = () => reflections.render(renderer, scene, [], () => queued++, () => { prepared++; });
  for (let time = 0; time < 1350; time += 12) { paint(time); draw(); }
  assert.equal(captured.length, 0, 'every intermediate frame uses cached reflections');
  paint(1350);
  draw();
  draw();
  draw();
  assert.equal(prepared, 2);
  await Promise.resolve();
  assert.equal(queued, 1);
  assert.deepEqual(captured, [...Array(6).fill([40, 1]), ...Array(6).fill([120, 1])]);
  assert.ok(reflections.floor('a').map.value && reflections.floor('b').map.value);
});

test('#2145 a cube capture restores instances outside the viewport frustum', async () => {
  const { StockInstances } = await import('../test-build/plan-3d-stock-instances.js');
  const { Group, Matrix4, Mesh, MeshStandardMaterial, OrthographicCamera, BoxGeometry } = await import('three');
  const geometry = new BoxGeometry();
  const paint = new MeshStandardMaterial();
  const near = new Mesh(geometry, paint), beyond = new Mesh(geometry, paint);
  // Put the culled source first so preparing the viewport replaces slot zero.
  beyond.position.set(30, 0, 0);
  near.updateMatrixWorld(true);
  beyond.updateMatrixWorld(true);
  const output = new Group();
  const instances = new StockInstances();
  instances.build([[{part:beyond,original:paint}], [{part:near,original:paint}]], new Map(), output);
  const [batch] = output.children;
  const camera = new OrthographicCamera(-2, 2, 2, -2, .1, 100);
  camera.position.z = 10;
  camera.updateMatrixWorld(true);
  const matrix = new Matrix4();
  instances.prepare(camera);
  assert.equal(batch.count, 1);
  batch.getMatrixAt(0,matrix);
  assert.equal(matrix.elements[12], 0);
  instances.prepare();
  assert.equal(batch.count, 2);
  batch.getMatrixAt(0,matrix);
  assert.equal(matrix.elements[12], 30);
  batch.getMatrixAt(1,matrix);
  assert.equal(matrix.elements[12], 0);
  instances.prepare(camera);
  assert.equal(batch.count, 1);
  instances.clear();
  geometry.dispose();
  paint.dispose();
});

test('#2145 late matte floor images invalidate reflections and their removal invalidates again', async () => {
  const { RoomFinishLayer } = await import('../test-build/finishes/floor-renderer.js');
  const { MeshBasicMaterial, PlaneGeometry } = await import('three');
  let ready, marks = 0, imagePaints = 0;
  const document = { createElement(name) {
    if (name === 'img') return { naturalWidth:64, naturalHeight:64, decode:() => new Promise(resolve => { ready = resolve; }) };
    return { getContext:()=>({fillRect(){},drawImage(){}}) };
  } };
  const light = { material:options=>new MeshBasicMaterial(options), reflections:{mark(){marks++;}} };
  const layer = new RoomFinishLayer(document, light, 1, () => new PlaneGeometry().rotateX(-Math.PI / 2), () => imagePaints++);
  layer.update([{ id:'room', geometry:{}, finish:{ material:'image', gloss:'matte', image:{asset_id:'photo',fit:'cover'} },
    image:{id:'photo',url:'/photo',width:64,height:64} }]);
  assert.equal(marks, 0);
  assert.equal(layer.covered.size, 0);
  const waiting = layer.ready();
  ready();
  await waiting;
  assert.ok(layer.covered.has('room'));
  assert.equal(marks, 1);
  assert.equal(imagePaints, 1);
  layer.dispose();
  assert.equal(marks, 2);
});

test('#2145 room recoloring and a settled gate invalidate each capture once', async () => {
  const { Plan3dWorld } = await import('../test-build/plan-3d-world.js');
  const { Group, MeshBasicMaterial } = await import('three');
  let marks = 0, shadowUpdates = 0;
  const world = Object.assign(Object.create(Plan3dWorld.prototype),{
    light:{reflections:{mark(){marks++;}},material:options=>new MeshBasicMaterial(options)},
    rooms:new Group(), roomMeshes:new Map(), gateLifts:new Group(), liftingGates:new Map(), gateSteps:new Map(),
    openingMeshes:()=>[], replace(){}, shadowGateMeshes(){}, updateShadowGeometry(){shadowUpdates++;},
  });
  const geometry = [[[[0,0],[100,0],[100,100],[0,100]]]];
  world.updateRooms([{id:'room', geometry, color:'#e3ae80', opacity:1}]);
  world.updateRooms([{id:'room', geometry:structuredClone(geometry), color:'#e3ae80', opacity:1}]);
  assert.equal(marks, 1);
  world.updateRooms([{id:'room', geometry, color:'#aafe93', opacity:.5}]);
  assert.equal(marks, 2);
  world.liftingGates.set('gate',{from:0, start:0, lift:{amount:1, surfacesAt:()=>[]}, group:new Group()});
  for (const time of [0,80,160,240,319]) {
    assert.equal(world.drawGateLifts(time), true);
    assert.equal(world.gatesMoving, true);
    assert.equal(marks, 2);
  }
  assert.equal(world.drawGateLifts(320), false);
  assert.equal(world.gatesMoving, false);
  assert.equal(marks, 3);
  assert.equal(shadowUpdates, 1);
  assert.equal(world.drawGateLifts(400), false);
  assert.equal(marks, 3);
  world.updateRooms([]);
});

test('#2145 late backdrop and floor ink refresh room captures, while camera detail leaves the cache intact', async () => {
  const { Plan3dWorld } = await import('../test-build/plan-3d-world.js');
  const { RoomReflections, linkProbe } = await import('../test-build/finishes/room-probes.js');
  const { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Scene, Texture, WebGLCoordinateSystem } = await import('three');
  const reflections = new RoomReflections();
  const geometry = [[[[0,0],[100,0],[100,100],[0,100]]]];
  reflections.configure([{ id:'room', geometry }], [], 100);
  const decodes = [];
  const document = { createElement(name) {
    if (name === 'img') return { naturalWidth:128, naturalHeight:128, decode:() => new Promise(resolve => decodes.push(resolve)) };
    return {getContext:()=>({drawImage(){},getImageData(){return {data:new Uint8ClampedArray(128*128*4)};}})};
  } };
  const backdrop = new Group(), floorInk = new Group(), scene = new Scene();
  const world = Object.assign(Object.create(Plan3dWorld.prototype),{
    document, light:{reflections}, backdrop, floorInk, floorInkKey:[], imageGeneration:0, wells:{},
    replace(group, children){ group.clear(); group.add(...children); },
    planarInk(texture){ return new Mesh(new PlaneGeometry(), new MeshBasicMaterial({map:texture})); },
  });
  const receiver = new Mesh(new PlaneGeometry(), new MeshBasicMaterial());
  linkProbe(receiver.material, reflections.floor('room'));
  scene.add(receiver, backdrop, floorInk);
  let target = null;
  const faces = [];
  const renderer = {
    coordinateSystem:WebGLCoordinateSystem, xr:{enabled:false}, clippingPlanes:[], autoClear:false,
    getRenderTarget:()=>target, getActiveCubeFace:()=>0, getActiveMipmapLevel:()=>0,
    setRenderTarget(texture){target=texture;},
    render(){faces.push([backdrop.children.length>0, floorInk.children.length>0]);},
  };
  const capture = () => reflections.render(renderer, scene, []);
  const bounds = {x:0,y:0,w:100,h:100};
  world.updateBackdrop({...bounds,url:'/backdrop',angle:0,opacity:1});
  world.updateFloorInk({scope:'floor',key:['floor-art'],bounds,capture:async()=>new Blob(['<svg/>'])});
  await Promise.resolve();
  assert.equal(decodes.length,2);
  capture();
  assert.deepEqual(faces.slice(0,6),Array(6).fill([false,false]));
  decodes[0]();
  await world.backdropReady;
  capture();
  assert.deepEqual(faces.slice(6,12),Array(6).fill([true,false]));
  decodes[1]();
  await world.floorInkWork.ready;
  capture();
  assert.deepEqual(faces.slice(12,18),Array(6).fill([true,true]));
  world.floorDetail={ area:{x:10,y:10,w:20,h:20}, texture:new Texture() };
  world.renderFloorInk(bounds);
  assert.ok(floorInk.children.length > 1, 'refinement replaced display geometry');
  capture();
  assert.equal(faces.length,18);
  world.updateBackdrop(undefined);
  world.updateFloorInk(undefined);
  capture();
  assert.deepEqual(faces.slice(18),Array(6).fill([false,false]));
  reflections.invalidate();
});

test('#2145 roof windows report when real visible geometry is added, replaced or removed', async () => {
  const { RoofWindowWorld } = await import('../test-build/roof-window-world.js');
  const windows = new RoofWindowWorld();
  const window = {id:'roof',x:1,y:2,width:.9,height:1.2,angle:25};
  assert.equal(windows.present([],100,'#111111'),false);
  assert.equal(windows.present([window],100,'#111111'),true);
  assert.equal(windows.present([{...window}],100,'#111111'),false);
  assert.equal(windows.present([{...window,angle:80}],100,'#111111'),true);
  assert.equal(windows.present([],100,'#111111'),true);
  assert.equal(windows.present([],105,'#111111'),false);
});

test('#2146 reflections wait for their programs while the room keeps painting', async () => {
  const { RoomReflections, linkProbe } = await import('../test-build/finishes/room-probes.js');
  const { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, WebGLCoordinateSystem } = await import('three');
  const reflections = new RoomReflections();
  reflections.configure([{ id:'room', geometry:[[[[0,0],[80,0],[80,80],[0,80]]]] }], [], 80);
  const room = reflections.floor('room');
  const scene = new Scene(), background = scene.background;
  const floor = new Mesh(new PlaneGeometry(), new MeshStandardMaterial());
  linkProbe(floor.material, room);
  const hidden = new Mesh(new PlaneGeometry(), new MeshStandardMaterial());
  hidden.visible = false;
  scene.add(floor, hidden);
  let target = null, faces = 0, ready = false;
  const compiled = [];
  const renderer = {
    coordinateSystem:WebGLCoordinateSystem, xr:{ enabled:false }, clippingPlanes:[], autoClear:false,
    extensions:new Set(['KHR_parallel_shader_compile']),
    info:{ programs:[] },
    getRenderTarget: () => target, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget(texture) { target = texture; },
    compile(batch) {
      const materials = new Set();
      batch.traverse(object => materials.add(object.material));
      compiled.push({ materials:[...materials], target:!!target, planes:this.clippingPlanes.length });
      // Two-sided glass adds two programs; one of them may finish later.
      this.info.programs.push({ isReady: () => true }, { isReady: () => ready });
      return materials;
    },
    render() { faces++; },
  };
  let wake;
  const woken = new Promise(resolve => { wake = resolve; });
  const draw = () => reflections.render(renderer, scene, [], wake);
  draw();
  draw();
  assert.equal(faces, 0, 'no capture blocks on unfinished links');
  assert.deepEqual(compiled, [{ materials:[floor.material], target:true, planes:4 }]);
  assert.equal(room.map.value, null, 'an empty cube is never sampled');
  assert.equal(target, null);
  assert.equal(renderer.clippingPlanes.length, 0);
  assert.equal(scene.background, background);
  ready = true;
  await woken;
  draw();
  assert.equal(faces, 6);
  assert.ok(room.map.value);
  reflections.mark();
  draw();
  assert.equal(faces, 12, 'a light change captures at once with linked programs');
  assert.equal(compiled.length, 1);
  ready = false;
  floor.material.needsUpdate = true;
  reflections.mark();
  const previous = room.map.value;
  draw();
  assert.equal(compiled.length, 2);
  assert.equal(room.map.value, previous, 'the last capture stays until the new one is ready');
  reflections.invalidate();
  draw();
  assert.equal(faces, 12, 'a reset does not draw with a link that is still running');
  reflections.invalidate();
  renderer.info.programs = [];
  draw();
  assert.equal(faces, 12);
  ready = true;
  await new Promise(resolve => setTimeout(resolve, 60));
  draw();
  assert.equal(faces, 18, 'a restored context is not held up by its lost programs');
  // Another card on the same renderer has just submitted the same program.
  let shared = false;
  renderer.info.programs = [{ isReady: () => shared }];
  renderer.compile = () => new Set();
  floor.material.needsUpdate = true;
  reflections.mark();
  draw();
  assert.equal(faces, 18, 'a program submitted elsewhere is awaited too');
  shared = true;
  await new Promise(resolve => setTimeout(resolve, 60));
  draw();
  assert.equal(faces, 24);
  reflections.invalidate();
});

test('#2146 colors of one finish share relief until the last one is disposed', async () => {
  const { reliefFor, reliefs } = await import('../test-build/finishes/relief.js');
  const { physicalFinish } = await import('../test-build/finishes/physical.js');
  const { MeshStandardMaterial, Texture } = await import('three');
  const tile = color => ({ material:'tile', variant:'square', cell_cm:[30,30], layout:'grid', color, gloss:'matte', joint:{ mm:2, color } });
  const canvas = () => ({ width:8, height:8 });
  let fills = 0;
  const add = (finish) => {
    const image = canvas();
    reliefFor(image, finish, 8, () => fills++);
    return new Texture(image);
  };
  const [red, blue, wide] = [tile('#aa0000'), tile('#0000aa'), { ...tile('#aa0000'), joint:{ mm:5, color:'#aa0000' } }].map(add);
  assert.equal(fills, 2, 'color is not part of the relief, joint width is');
  assert.equal(reliefs.get(red.image), reliefs.get(blue.image));
  const light = { reflections:{ mark() {} }, material:options => new MeshStandardMaterial(options), physicalMaterial:source => source.clone() };
  const [a, b, c] = [red, blue, wide].map(map => physicalFinish(light, tile('#ffffff'), { map }));
  assert.equal(a.normalMap, b.normalMap);
  assert.equal(a.roughnessMap, b.roughnessMap);
  assert.notEqual(a.normalMap, c.normalMap);
  let released = 0;
  a.normalMap.addEventListener('dispose', () => released++);
  red.dispose();
  assert.equal(released, 0);
  blue.dispose();
  assert.equal(released, 1);
});

test('#2146 a driver without parallel links gets one reflection program per turn', async () => {
  const { RoomReflections, linkProbe } = await import('../test-build/finishes/room-probes.js');
  const { Mesh, MeshStandardMaterial, PlaneGeometry, Scene, WebGLCoordinateSystem } = await import('three');
  const reflections = new RoomReflections();
  reflections.configure([{ id:'room', geometry:[[[[0,0],[80,0],[80,80],[0,80]]]] }], [], 80);
  const scene = new Scene(), programs = [];
  // The first two materials use the same program.
  const kinds = ['wall', 'wall', 'floor'].map(name => Object.assign(new MeshStandardMaterial(), { name }));
  for (const material of kinds) {
    const mesh = new Mesh(new PlaneGeometry(), material);
    linkProbe(material, reflections.floor('room'));
    scene.add(mesh);
  }
  // A repeated or hidden material needs no link of its own.
  scene.add(new Mesh(new PlaneGeometry(), kinds[0]), new Mesh(new PlaneGeometry(), new MeshStandardMaterial({ visible:false })));
  let faces = 0, wake = () => {};
  const visits = [];
  const renderer = {
    coordinateSystem:WebGLCoordinateSystem, xr:{ enabled:false }, clippingPlanes:[], autoClear:false,
    extensions:new Set(), info:{ programs },
    getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0, setRenderTarget() {},
    compile(batch) {
      batch.traverse(({ material }) => {
        visits.push(material);
        if (!programs.some(({ name }) => name === material.name)) programs.push({ name:material.name, isReady: () => true });
      });
      return new Set();
    },
    render() { faces++; },
  };
  const turn = () => new Promise(resolve => {
    wake = resolve;
    reflections.render(renderer, scene, [], () => wake());
  });
  const names = () => programs.map(({ name }) => name);
  await turn();
  assert.deepEqual([names(), faces], [['wall'], 0]);
  await turn();
  assert.deepEqual([names(), faces], [['wall', 'floor'], 0]);
  reflections.render(renderer, scene, [], () => wake());
  assert.equal(faces, 6);
  assert.deepEqual(visits, kinds, 'a linked material is not submitted again');
  reflections.invalidate();
});

test('#2147 the ceiling glow is measured by a rectangle that no wall enters', async () => {
  const { RoomProbe, RoomReflections, bindReflection } = await import('../test-build/finishes/room-probes.js');
  const eyeIsCentered = probe => {
    // No corner can hide a part of the glow from the center of a clear rectangle.
    assert.deepEqual([probe.center.x, probe.center.z], [probe.clear.x, probe.clear.y]);
    assert.ok(probe.contains(probe.center.x, probe.center.z));
  };
  const clear = polygons => {
    const probe = new RoomProbe('room', polygons, 30);
    eyeIsCentered(probe);
    return probe.clear.toArray().map(v => +v.toFixed(3));
  };
  const box = (x, z, X, Z) => [[x, z], [X, z], [X, Z], [x, Z]];
  const glow = ([x, z, w, d], [px, pz]) => 3.2 * Math.exp(-3 * (((px - x) / w) ** 2 + ((pz - z) / d) ** 2));
  const along = ring => ring.flatMap(([x, z], i) => {
    const [X, Z] = ring[(i + 1) % ring.length];
    return Array.from({ length: 41 }, (_, k) => [x + (X - x) * k / 40, z + (Z - z) * k / 40]);
  });
  // A rectangular room keeps the look chosen by the owner: its center and half sides.
  assert.deepEqual(clear([[box(10, 20, 110, 80)]]), [60, 50, 50, 30]);
  const cut = [[0, 0], [100, 0], [100, 60], [60, 60], [60, 100], [0, 100]];
  const narrow = [[0, 0], [100, 0], [100, 30], [30, 30], [30, 100], [0, 100]];
  assert.deepEqual(clear([[cut]]), [50, 30, 50, 30]);
  const rooms = {
    cut: [[cut]], narrow: [[narrow]],
    courtyard: [[box(0, 0, 100, 100), box(30, 30, 70, 70)]],
    corridor: [[[[0, 0], [45, 0], [45, 45], [100, 45], [100, 55], [45, 55], [45, 100], [0, 100]]]],
    partition: [[box(0, 0, 100, 100), box(20, 48, 90, 52)]],
    turned: [[[[50, 0], [100, 50], [50, 100], [0, 50]]]],
    round: [[Array.from({ length: 64 }, (_, i) => [50 + 50 * Math.cos(i * Math.PI / 32), 50 + 50 * Math.sin(i * Math.PI / 32)])]],
  };
  for (const [name, polygons] of Object.entries(rooms)) {
    const area = clear(polygons);
    assert.ok(area[2] * area[3] * 4 > 1500, `${name} has room for a glow: ${area}`);
    for (const point of polygons.flat().flatMap(along)) {
      assert.ok(glow(area, point) < .17, `${name}: the glow has faded at ${point}`);
    }
  }
  const reflections = new RoomReflections();
  reflections.configure([{ id: 'room', geometry: [[box(0, 0, 100, 100)]] }], [], 30);
  const probe = reflections.floor('room');
  const shader = { uniforms: {}, fragmentShader: '#include <common>\n#include <opaque_fragment>' };
  bindReflection(shader, probe);
  reflections.configure([{ id: 'room', geometry: [[cut]] }], [], 30);
  assert.equal(reflections.floor('room'), probe);
  eyeIsCentered(probe);
  assert.deepEqual(shader.uniforms.hpRoomClear.value.toArray(), [50, 30, 50, 30], 'bound materials follow a new layout');
});

test('#2161 clears the legacy tint and edge snapshots in the same change and restores both on undo', async () => {
  const { SurfaceFinishDraft, updateFinishes } = await import('../test-build/finishes/draft.js');
  const opening = {
    id: 'glazed', type: 'door', light_transparent: true,
    legacy_tint_3d: { c: '#123456', a: .4 },
    legacy_leaf_edge_3d: { leaf_a: { material: 'paint', color: '#181818' } },
  };
  const space = { rooms: [], openings: [opening], finish_appearance_version: 1 };
  const draft = new SurfaceFinishDraft(space);
  draft.set({ kind: 'openingTint', id: opening.id }, undefined, true);
  draft.set({ kind: 'opening', id: opening.id, part: 'leaf_edge' }, { material: 'paint', color: '#191919' }, true);
  const changes = draft.edits();
  const updated = updateFinishes(space, changes);
  assert.deepEqual(updated.openings[0].finish, { leaf_edge: { material: 'paint', color: '#191919' } });
  assert.equal(updated.openings[0].legacy_tint_3d, undefined);
  assert.equal(updated.openings[0].legacy_leaf_edge_3d, undefined);
  assert.deepEqual(updateFinishes(updated, changes, 'undo'), space);
});

test('#2161 empty openings keep their migrated reveal color after an ordinary edit', async () => {
  const { retainOpeningFinish } = await import('../test-build/surface-finish.js');
  const opening = { id: 'gap', type: 'passage', length: 1.2, legacy_tint_3d: { c: '#554433', a: .45 } };
  retainOpeningFinish(opening);
  assert.deepEqual(opening.legacy_tint_3d, { c: '#554433', a: .45 });
});

test('#2161 an unfinished floor gets the plan paper or the visible fill over it', async () => {
  const { visibleFloorColor } = await import('../test-build/iso-materials.js');
  assert.equal(visibleFloorColor(undefined, 0, 'rgb(24, 36, 46)'), '#18242e');
  assert.equal(visibleFloorColor('#346788', 1, 'rgb(24, 36, 46)'), '#346788');
  assert.equal(visibleFloorColor('#aabbcc', .5, 'rgb(24, 36, 46)'), '#61707d');
});
