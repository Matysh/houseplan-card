/** Paint, picking and the shell agree on every visible face of a joint of two or three walls.
 * Separate wall tops exist only in plans saved before #2161, so the joints use that model by default. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodePoint, readSourcePoint } from '../test-build/plan-exact.js';
import { pointInPhysicalBody } from '../test-build/physical-geometry.js';
import { plan3dWallShell, plan3dWallCaps, plan3dWallSideFaces } from '../test-build/plan-3d-wall-shell.js';
import { MasonryFinishFaces } from '../test-build/finishes/wall-faces.js';
import { architectureFinishScene } from '../test-build/finishes/scene.js';
import { resolveSurfaceSelection } from '../test-build/finishes/picking.js';
import { registerWallGraph } from '../test-build/wall-graph-source.js';
import { wallBodiesGeometry } from '../test-build/wall-thickness.js';
import { directWallHeightFootprints } from '../test-build/direct-wall-geometry.js';

const FACES = ['left', 'right', 'top', 'start', 'end'];
const paint = tag => ({ material: 'paint', color: '#a82019', tag });

function joint(walls, { section = 140, legacy = true, finish = wall => Object.fromEntries(FACES.map(face => [face, paint(wall.id + ':' + face)])) } = {}) {
  const partitions = walls.map(wall => ({ ...wall, finish: finish(wall) }));
  const key = p => p.join(',');
  const points = new Map(walls.flatMap(wall => [wall.a, wall.b]).map(p => [key(p), p]));
  const graph = { version: 1, dependencies: [], rooms: [],
    nodes: [...points].map(([id, p]) => ({ id, p: encodePoint(readSourcePoint(p)) })),
    edges: walls.map(wall => ({ id: wall.id, kind: 'partition', from: key(wall.a), to: key(wall.b), cm: wall.cm })) };
  const rooms = [];
  registerWallGraph(rooms, partitions, graph, 1);
  const space = { partitions, rooms, plan_graph: graph };
  const body = wallBodiesGeometry(rooms, [], [], [], 1, 1);
  assert.equal(body.status, 'ok');
  const heights = new Map(walls.filter(wall => wall.height_cm !== undefined).map(wall => ['partition:' + wall.id, wall.height_cm]));
  const footprints = heights.size ? directWallHeightFootprints(body.roomGeom, heights, section)
    .map(({ height, geometry }) => ({ height, polygons: geometry })) : undefined;
  const shell = plan3dWallShell(body.geom, [], section, footprints);
  const caps = plan3dWallCaps(shell.bands, shell.varied)
    .flatMap(row => row.polygons.map(polygon => polygon.map(ring => ring.map(([x, y]) => [x, y, row.high]))));
  const sides = plan3dWallSideFaces(shell.bands).map(ring => [ring]);
  const scene = architectureFinishScene(space, [], () => undefined, undefined, undefined, legacy);
  const masonry = new MasonryFinishFaces(scene.walls, [], 1, section, scene.graph, scene.allWalls);
  const pick = (point, normal) => {
    const hit = resolveSurfaceSelection({ kind: 'wall', point: [point[0], point[2], point[1]],
      normal: [normal[0], normal[2], normal[1]] }, space, [], 1, [], section);
    return hit && hit.edge.id + ':' + hit.face;
  };
  return { caps, top: masonry.splitCaps(caps), side: masonry.splitSides(sides), pick };
}

const middle = ring => [0, 1, 2].map(k => ring.reduce((sum, p) => sum + p[k], 0) / ring.length);
const width = ring => Math.max(...ring.map(p => Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1])));
const facing = ring => {
  const n = [0, 0];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
  });
  const length = Math.hypot(...n);
  return [n[0] / length, n[1] / length, 0];
};
const at = (degrees, length = 160) => {
  const r = degrees * Math.PI / 180;
  return [Math.round(100 + length * Math.cos(r)), Math.round(length * Math.sin(r))];
};
const pair = (a, b, degrees) => [
  { id: 'a', a: [0, 0], b: [100, 0], cm: a[0], ...(a[1] && { height_cm: a[1] }) },
  { id: 'b', a: [100, 0], b: at(degrees), cm: b[0], ...(b[1] && { height_cm: b[1] }) },
];

const cases = [];
for (const degrees of [-90, -45, 20, 45, 75, 90, 120, 150]) {
  for (const [a, b] of [[[20], [10]], [[10], [20]], [[20, 90], [10, 240]], [[10, 90], [20, 240]], [[20, 240], [20, 90]], [[20], [10, 240]], [[5, 240], [20]]]) {
    cases.push([`${degrees}° ${a.join('×')} / ${b.join('×')}`, pair(a, b, degrees)]);
  }
}
const stem = (cm, height) => ({ id: 'w', a: [100, 0], b: [100, 160], cm, height_cm: height });
cases.push(['T over a low wall', [{ id: 'v', a: [0, 0], b: [100, 0], cm: 20, height_cm: 90 },
  { id: 'u', a: [100, 0], b: [200, 0], cm: 20, height_cm: 90 }, stem(10, 240)]]);
cases.push(['T onto the middle of a low wall', [{ id: 'v', a: [0, 0], b: [200, 0], cm: 20, height_cm: 90 }, stem(10, 240)]]);
cases.push(['T with one low arm', [{ id: 'v', a: [0, 0], b: [100, 0], cm: 20, height_cm: 90 },
  { id: 'u', a: [100, 0], b: [200, 0], cm: 20, height_cm: 240 }, stem(10, 240)]]);

test('#2067/#2069/#2070 every visible face of a joint is painted by a wall and picks that same wall', () => {
  for (const [title, walls] of cases) {
    const { caps, top, side, pick } = joint(walls);
    assert.ok(caps.length);
    assert.deepEqual(top.plain, [], `${title}: no bare cap`);
    for (const row of top.painted) for (const [ring] of row.faces) {
      const point = middle(ring);
      if (width(ring) > .01 && pointInPhysicalBody(point, ring)) assert.equal(pick(point, [0, 0, 1]), row.finish.tag, `${title}: top at ${point}`);
    }
    assert.deepEqual(side.plain.filter(([ring]) => width(ring) > .01), [], `${title}: no bare side`);
    for (const projection of side.painted) for (const [ring] of projection.faces) {
      if (width(ring) <= .01) continue;
      assert.equal(pick(middle(ring), facing(ring)), projection.finish.tag, `${title}: side at ${middle(ring)}`);
    }
  }
});

test('#2161 with one cut for the whole space the sides of a joint keep their walls and no wall paints its own top', () => {
  for (const [title, walls] of cases) {
    const { top, side, pick } = joint(walls, { legacy: false });
    assert.deepEqual(top.painted, [], `${title}: retired tops are not painted`);
    assert.ok(top.plain.length, `${title}: the common cut covers the caps`);
    assert.deepEqual(side.plain.filter(([ring]) => width(ring) > .01), [], `${title}: no bare side`);
    for (const projection of side.painted) for (const [ring] of projection.faces) {
      if (width(ring) > .01) assert.equal(pick(middle(ring), facing(ring)), projection.finish.tag, `${title}: side at ${middle(ring)}`);
    }
  }
});

/** A low wall and two tall ones from one node; only some of them are painted. */
const threeWalls = (first, second, cm = 10) => [{ id: 'v', a: [0, 0], b: [100, 0], cm: 20, height_cm: 90 },
  { id: 'u', a: [100, 0], b: at(first), cm: 10, height_cm: 240 }, { id: 'w', a: [100, 0], b: at(second), cm, height_cm: 240 }];

test('#2084 paint and picking agree when only one wall of a three-wall joint is painted', () => {
  for (const [first, second, cm] of [[45, -45, 10], [-45, 45, 10], [90, -90, 10], [60, 120, 10], [90, 45, 20], [135, -45, 10]]) {
    for (const only of ['v', 'u', 'w']) for (const order of [[0, 1, 2], [0, 2, 1], [2, 1, 0]]) {
      const walls = threeWalls(first, second, cm), title = `${first}°/${second}° ${cm}, ${only} painted, order ${order}`;
      const { top, side, pick } = joint(order.map(index => walls[index]),
        { finish: wall => wall.id === only ? Object.fromEntries(FACES.map(face => [face, paint(wall.id + ':' + face)])) : undefined });
      const check = (faces, painted, normal) => {
        for (const [ring] of faces) {
          if (width(ring) <= .01 || normal && Math.max(...ring.map(p => p[2])) - Math.min(...ring.map(p => p[2])) <= .01) continue;
          const point = middle(ring);
          if (!normal && !pointInPhysicalBody(point, ring)) continue;
          const hit = pick(point, normal ?? [0, 0, 1]);
          if (painted) assert.equal(hit, painted, `${title}: painted at ${point}`);
          else assert.ok(!hit?.startsWith(only + ':'), `${title}: bare at ${point} picks ${hit}`);
        }
      };
      for (const row of top.painted) check(row.faces, row.finish.tag);
      for (const row of side.painted) for (const face of row.faces) check([face], row.finish.tag, facing(face[0]));
    }
  }
});

test('#2084 the shared top of two tall walls belongs to the first one in the plan', () => {
  const walls = [{ id: 'v', a: [-100, 0], b: [0, 0], cm: 20, height_cm: 90 }, { id: 'u', a: [0, 0], b: [100, 100], cm: 10, height_cm: 240 },
    { id: 'w', a: [0, 0], b: [100, -100], cm: 10, height_cm: 240 }];
  const { top, pick } = joint(walls, { finish: wall => wall.id === 'w' ? { top: paint('w:top') } : undefined });
  assert.equal(pick([-3, 0, 240], [0, 0, 1]), 'u:top');
  assert.ok(covered(top.plain, [-3, 0, 240]));
});

const low = { id: 'a', a: [0, 0], b: [100, 0], cm: 20, height_cm: 140 };
const tall = { id: 'b', a: [100, 0], b: [100, 100], cm: 10, height_cm: 240 };
const covered = (faces, [x, y, z]) => faces.some(([ring]) => ring[0][2] === z && pointInPhysicalBody([x, y], ring));
const uprightAt = (faces, y, z) => faces.filter(([ring]) => ring.every(p => Math.abs(p[1] - y) < 1e-6)
  && Math.min(...ring.map(p => p[2])) < z && Math.max(...ring.map(p => p[2])) > z);

test('#2069 the shared part of a corner belongs to the taller wall inside the low wall’s body too', () => {
  const { top, pick } = joint([low, tall]);
  const point = [97, -8, 240];
  assert.deepEqual(top.painted.filter(row => covered(row.faces, point)).map(row => row.finish.tag), ['b:top']);
  assert.equal(pick(point, [0, 0, 1]), 'b:top');
  assert.equal(pick([50, -8, 140], [0, 0, 1]), 'a:top');
});

test('#2070 the side of the column changes owner at the top of the low wall', () => {
  const { side, pick } = joint([low, tall]);
  for (const [z, owner] of [[100, 'a:left'], [200, 'b:start']]) {
    const tags = side.painted.filter(row => uprightAt(row.faces, -10, z).some(([ring]) => Math.max(...ring.map(p => p[0])) > 100));
    assert.deepEqual(tags.map(row => row.finish.tag), [owner]);
    assert.equal(pick([100, -10, z], [0, -1, 0]), owner);
  }
});

test('#2069/#2070 an unpainted taller wall keeps ordinary material above the painted low one', () => {
  const { top, side } = joint([low, tall], { finish: wall => wall.id === 'a' ? { left: paint('a:left'), top: paint('a:top') } : undefined });
  assert.ok(covered(top.plain, [97, -8, 240]));
  assert.equal(uprightAt(side.painted.flatMap(row => row.faces), -10, 200).length, 0);
  assert.ok(uprightAt(side.painted.flatMap(row => row.faces), -10, 100).length);
});

test('#2070 a taller neighbour without a finish keeps its own face in the plane of the low wall', () => {
  const { side } = joint([{ id: 'v', a: [0, 0], b: [100, 0], cm: 20, height_cm: 90 },
    { id: 'u', a: [100, 0], b: [200, 0], cm: 20, height_cm: 240 }, stem(10, 240)],
  { finish: wall => wall.id === 'w' ? { start: paint('w:start') } : undefined });
  const painted = uprightAt(side.painted.flatMap(row => row.faces), -10, 200);
  assert.ok(painted.length);
  assert.ok(Math.max(...painted.flat(2).map(p => p[0])) <= 100 + 1e-5);
});

test('#2071 a fitted image spans the real height of a wall above the section', () => {
  const image = { material: 'image', image: { asset_id: 'a'.repeat(64), fit: 'cover' } };
  const frameOf = walls => {
    const { side } = joint(walls, { finish: wall => wall.id === 'a' ? { left: image } : undefined });
    return side.painted.find(row => row.finish === image).basis.frame;
  };
  const wall = height => ({ id: 'a', a: [0, 0], b: [100, 0], cm: 20, ...(height && { height_cm: height }) });
  assert.deepEqual(frameOf([wall(240)]), [0, -240, 100, 0]);
  assert.deepEqual(frameOf([wall(90)]), [0, -90, 100, 0]);
  assert.deepEqual(frameOf([wall()]), [0, -140, 100, 0]);
});
