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
import { directCutawayParts, directWallHeightFootprints } from '../test-build/direct-wall-geometry.js';
import { ForegroundCut } from '../test-build/plan-3d-cutaway.js';

const red = { material: 'paint', color: '#a82019' };
const blue = { material: 'paint', color: '#2455ab' };

function setup({ reverse = false, finishes = [red, blue], end = [100, 100], direct = false, heights, cutMode, sectionHeight = 40 } = {}) {
  const partitions = [
    { id: 'a', a: [0, 0], b: [100, 0], cm: 20 },
    { id: 'b', a: [100, 0], b: end, cm: 10 },
  ].map((wall, index) => ({
    ...wall, ...(reverse && { a: wall.b, b: wall.a }),
    ...(heights && { height_cm: heights[index] }),
    ...(finishes[index] && { finish: { top: finishes[index] } }),
  }));
  if (reverse) partitions.reverse();
  const space = { partitions };
  let geometry, footprints;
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
    if (heights || cutMode) {
      const byId = new Map(partitions.filter(wall => wall.height_cm !== undefined)
        .map(wall => ['partition:' + wall.id, wall.height_cm]));
      if (cutMode) {
        const parts = directCutawayParts(result.roomGeom);
        const cut = new ForegroundCut({ full: 40, cm: 1, parts, rooms: [], hosts: {},
          segments: partitions.map(wall => ({ id: 'partition:' + wall.id, a: wall.a, b: wall.b, half: wall.cm / 2, full: 40 })),
        }, [], cutMode);
        for (const [id, wall] of cut.walls) {
          wall.current = 15;
          byId.set(id, wall.current);
        }
        assert.ok(parts.some(part => part.owners.length === 2 && cut.partHeight(part) === 15));
      }
      footprints = directWallHeightFootprints(result.roomGeom, byId, sectionHeight)
        .map(({ height, geometry: polygons }) => ({ height, polygons }));
    }
  } else ({ geometry } = physicalBodySet(space, 1));
  const shell = plan3dWallShell(geometry, [], sectionHeight, footprints);
  const caps = plan3dWallCaps(shell.bands, shell.varied)
    .flatMap(row => row.polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x, y, row.high]))));
  const scene = architectureFinishScene(space, [], () => undefined, undefined, undefined, true);
  const masonry = new MasonryFinishFaces(scene.walls, [], 1, sectionHeight, scene.graph, scene.allWalls);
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

for (const cutMode of ['facade', 'nearest']) {
  test(`#2059 both lowered walls retain their colours on the real cutaway cap (${cutMode})`, () => {
    const { caps, masonry } = setup({ direct: true, cutMode });
    assert.ok(caps.length && caps.every(face => face[0][0][2] === 15));
    const { plain, painted } = masonry.splitCaps(caps);
    assert.deepEqual(plain, []);
    assert.deepEqual(painted.filter(p => contains(p.faces, [101, -8])).map(p => p.finish), [red]);
    assert.deepEqual(painted.filter(p => contains(p.faces, [104, -2])).map(p => p.finish), [blue]);
  });
}

for (const [heights, higher, finish] of [[[24, 40], 'b', blue], [[40, 24], 'a', red]]) {
  test(`#2059 the taller wall owns the exposed corner cap (${higher})`, () => {
    const { caps, masonry, space } = setup({ direct: true, heights });
    const { plain, painted } = masonry.splitCaps(caps);
    assert.deepEqual(plain, []);
    for (const [x, y] of [[101, -8], [104, -2]]) {
      const at = (faces, h) => contains(faces.filter(face => face[0][0][2] === h), [x, y]);
      assert.ok(at(caps, 40) && !at(caps, 24), 'the actual shell exposes the corner only at the higher cap');
      assert.deepEqual(painted.filter(p => at(p.faces, 40)).map(p => p.finish), [finish]);
      assert.deepEqual(resolveSurfaceSelection({ kind: 'wall', point: [x, 40, y], normal: [0, 1, 0] }, space, [], 1),
        { kind: 'wall', edge: { kind: 'partition', id: higher }, face: 'top' });
    }
  });
}

test('#2059 an unpainted higher wall does not inherit the lower wall’s finish on the corner', () => {
  const { caps, masonry } = setup({ direct: true, heights: [24, 40], finishes: [red, undefined] });
  const result = masonry.splitCaps(caps);
  assert.ok(contains(result.plain, [101, -8]));
  assert.ok(!result.painted.some(p => contains(p.faces, [101, -8])));
});

for (const [sectionHeight, heights, top, finishes, higher, finish] of [
  [140, [undefined, 240], 240, [red, blue], 'b', blue],
  [140, [undefined, 240], 240, [undefined, blue], 'b', blue],
  [185, [undefined, 170], 185, [red, blue], 'a', red],
]) {
  test(`#2059 inherits the scene section height for the corner (${sectionHeight}, ${finishes[0]?.color ?? 'plain'}, ${top})`, () => {
    const { caps, masonry, space } = setup({ direct: true, heights, sectionHeight, finishes });
    const { plain, painted } = masonry.splitCaps(caps);
    const at = (faces, point) => contains(faces.filter(face => face[0][0][2] === top), point);
    for (const [x, y] of [[101, -8], [104, -2]]) {
      assert.ok(at(caps, [x, y]) && !at(plain, [x, y]));
      assert.deepEqual(painted.filter(p => at(p.faces, [x, y])).map(p => p.finish), [finish]);
      assert.deepEqual(resolveSurfaceSelection({ kind: 'wall', point: [x, top, y], normal: [0, 1, 0] },
        space, [], 1, [], sectionHeight), { kind: 'wall', edge: { kind: 'partition', id: higher }, face: 'top' });
    }
  });
}

test('#2161 current walls use one cut and leave retired top assignments out of the paint layer', () => {
  const { space } = setup();
  const current = architectureFinishScene(space, [], () => undefined, undefined, red);
  assert.equal(current.wallCut, red);
  assert.deepEqual(current.walls, []);
  assert.equal(space.partitions[0].finish.top, red);
  assert.equal(space.partitions[1].finish.top, blue);
});
