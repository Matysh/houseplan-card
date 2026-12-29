import assert from 'node:assert/strict';
import { test } from 'node:test';
import { physicalBodySet, pointInPhysicalBody } from '../test-build/physical-geometry.js';
import { plan3dWallShell, plan3dWallCaps } from '../test-build/plan-3d-wall-shell.js';
import { MasonryFinishFaces } from '../test-build/finishes/wall-faces.js';
import { architectureFinishScene } from '../test-build/finishes/scene.js';
import { resolveSurfaceSelection } from '../test-build/finishes/picking.js';
import { encodePoint, readSourcePoint } from '../test-build/plan-exact.js';
import { registerWallGraph } from '../test-build/wall-graph-source.js';
import { wallBodiesGeometry } from '../test-build/wall-thickness.js';

const red = { material: 'paint', color: '#a82019' };
const blue = { material: 'paint', color: '#2455ab' };

function setup({ reverse = false, finishes = [red, blue], end = [100, 100], direct = false } = {}) {
  const partitions = [
    { id: 'a', a: [0, 0], b: [100, 0], cm: 20 },
    { id: 'b', a: [100, 0], b: end, cm: 10 },
  ].map((wall, index) => ({
    ...wall, ...(reverse && { a: wall.b, b: wall.a }),
    ...(finishes[index] && { finish: { top: finishes[index] } }),
  }));
  if (reverse) partitions.reverse();
  const space = { partitions };
  let geometry;
  if (direct) {
    const rooms = [];
    const key = p => p.join(',');
    const points = [[0, 0], [100, 0], end];
    const graph = {
      version: 1, dependencies: [], rooms: [],
      nodes: points.map(p => ({ id: key(p), p: encodePoint(readSourcePoint(p)) })),
      edges: partitions.map(wall => ({
        id: wall.id, kind: 'partition', from: key(wall.a), to: key(wall.b), cm: wall.cm,
      })),
    };
    registerWallGraph(rooms, partitions, graph, 1);
    space.rooms = rooms;
    space.plan_graph = graph;
    const result = wallBodiesGeometry(rooms, [], [], [], 1, 1);
    assert.equal(result.status, 'ok');
    geometry = result.geom;
  } else ({ geometry } = physicalBodySet(space, 1));
  const shell = plan3dWallShell(geometry, [], 40);
  const caps = plan3dWallCaps(shell.bands, shell.varied)
    .flatMap(row => row.polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x, y, row.high]))));
  const scene = architectureFinishScene(space, [], () => undefined);
  const masonry = new MasonryFinishFaces(scene.walls, [], 1, 40, scene.graph, scene.allWalls);
  return { caps, masonry, space };
}

const contains = (faces, point) => faces.some(([ring]) => pointInPhysicalBody(point, ring));

for (const direct of [false, true]) for (const reverse of [false, true]) {
  test(`#2059 both top finishes reach the outer corner and keep separate owners (direct: ${direct}, reversed: ${reverse})`, () => {
    const { caps, masonry, space } = setup({ reverse, direct });
    const parts = masonry.splitCaps(caps);
    assert.deepEqual(parts.plain, [], 'no ordinary material is left on the actual cap');
    for (const [part, point, id] of [[red, [101, -8], 'a'], [blue, [104, -2], 'b']]) {
      assert.ok(contains(caps, point), 'witness lies on the physical exterior cap');
      const coatings = parts.painted.filter(p => contains(p.faces, point));
      assert.deepEqual(coatings.map(p => p.finish), [part], 'exactly the wall owning this half is painted');
      assert.deepEqual(resolveSurfaceSelection({
        kind: 'wall', point: [point[0], 40, point[1]], normal: [0, 1, 0],
      }, space, [], 1), { kind: 'wall', edge: { kind: 'partition', id }, face: 'top' });
    }
  });
}

test('#2059 an unpainted top does not borrow its neighbour’s finish at the outside corner', () => {
  const { caps, masonry } = setup({ finishes: [red, undefined] });
  const result = masonry.splitCaps(caps);
  assert.ok(contains(result.painted.flatMap(p => p.faces), [101, -8]));
  assert.ok(contains(result.plain, [104, -2]));
});

for (const direct of [false, true]) {
  test(`#2059 a continuous top finish covers a non-right exterior cap as well (direct: ${direct})`, () => {
    const { caps, masonry } = setup({ end: [30, 70], finishes: [red, red], direct });
    const result = masonry.splitCaps(caps);
    assert.ok(result.painted.length > 0);
    assert.deepEqual(result.plain, []);
  });
}

test('#2059 an already-prepared cap changes its corner material without rebuilding geometry', () => {
  const { caps, masonry, space } = setup();
  const part = masonry.splitCaps(caps).painted.find(p => contains(p.faces, [101, -8]));
  assert.equal(part.finish, red);
  const oldFaces = part.faces;
  const green = { material: 'paint', color: '#308324' };
  const walls = space.partitions.map(wall => ({
    ...wall, finishKind: 'partition', ...(wall.id === 'a' && { finish: { top: green } }),
  }));
  masonry.restyle(walls, []);
  assert.equal(part.finish, green);
  assert.equal(part.faces, oldFaces);
});

test('#2059 the corner finish is only attached at the shared top elevation', () => {
  const { caps, masonry } = setup();
  const above = caps.map(face => face.map(ring => ring.map(([x, y]) => [x, y, 41])));
  const result = masonry.splitCaps(above);
  assert.ok(contains(result.plain, [101, -8]));
  assert.ok(!result.painted.some(p => contains(p.faces, [101, -8])));
});
