import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodePoint, readSourcePoint } from '../test-build/plan-exact.js';
import { physicalBodySet } from '../test-build/physical-geometry.js';
import { plan3dWallShell, plan3dWallSideFaces } from '../test-build/plan-3d-wall-shell.js';
import { MasonryFinishFaces } from '../test-build/finishes/wall-faces.js';
import { architectureFinishScene } from '../test-build/finishes/scene.js';
import { exteriorWallCorners } from '../test-build/finishes/wall-selection.js';
import { resolveSurfaceSelection } from '../test-build/finishes/picking.js';
import { registerWallGraph } from '../test-build/wall-graph-source.js';
import { wallBodiesGeometry } from '../test-build/wall-thickness.js';

const close = (a, b) => Math.abs(a - b) < 1e-6;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const node = (id, point) => ({ id, p: encodePoint(readSourcePoint(point)) });

for (const [label, dx] of [['acute', -70], ['obtuse', 70]]) {
  for (const reverse of [false, true]) {
    test(`#2058 ${label} exterior mitre has two fitted faces and picks beyond the original axes (reversed: ${reverse})`, () => {
      const corners = [[0, 0], [100, 0], [100 + dx, 70]];
      const finishes = ['a', 'b'].map(id => ({
        material: 'image', image: { asset_id: id.repeat(64), fit: 'cover' },
      }));
      const face = reverse ? 'right' : 'left';
      const edges = ['a', 'b'].map((id, i) => ({
        id, kind: 'partition', from: String(i + Number(reverse)), to: String(i + Number(!reverse)),
        cm: i ? 16 : 20,
      }));
      const partitions = edges.map(({ id, from, to, cm }, i) => ({
        id, a: corners[Number(from)], b: corners[Number(to)], cm, finish: { [face]: finishes[i] },
      }));
      // Zero-width room boundaries are not masonry rays.
      partitions.push({ id: 'zero', a: [100, 0], b: [100, -90], cm: 0 });
      const space = { partitions, plan_graph: {
        version: 1, nodes: corners.map((p, i) => node(String(i), p)), edges, rooms: [], dependencies: [],
      } };
      const { geometry } = physicalBodySet(space, 1);
      const shell = plan3dWallShell(geometry, [], 40);
      const sides = plan3dWallSideFaces(shell.bands).map(ring => [ring]);
      const scene = architectureFinishScene(space, [], () => undefined);
      const result = new MasonryFinishFaces(scene.walls, [], 1, 40, scene.graph, scene.allWalls).splitSides(sides);

      const len = Math.hypot(dx, 70);
      const outward = [[0, -1], [70 / len, -dx / len]];
      const offsets = [10, dot([100, 0], outward[1]) + 8];
      const apex = [100 + (8 * len - 10 * dx) / 70, -10];
      for (const [i, normal] of outward.entries()) {
        const onPlane = p => close(dot(p, normal), offsets[i]);
        const atApex = p => close(p[0], apex[0]) && close(p[1], apex[1]);
        const physical = sides.filter(([ring]) => ring.every(onPlane));
        assert.ok(physical.flat(2).some(atApex), 'the actual shell reaches the independently derived apex');
        const coating = result.painted.find(p => p.finish === finishes[i]);
        assert.ok(coating?.faces.flat(2).some(atApex), 'coating reaches the same apex');
        assert.ok(coating.faces.flat(2).every(onPlane), 'coating stays on its own plane');
        const bare = result.plain.filter(([ring]) => ring.every(onPlane));
        assert.deepEqual(bare, [], 'no visible bare strip on the exterior plane');
        const [tx, ty] = coating.basis.tangent;
        const frame = coating.basis.frame;
        assert.ok(close(i ? frame[0] : frame[2], dot(apex, [tx, ty])), 'image fit spans the extended physical face');
        const foot = [100 + normal[0] * (i ? 8 : 10), normal[1] * (i ? 8 : 10)];
        const p = apex.map((v, j) => v * .6 + foot[j] * .4);
        assert.deepEqual(resolveSurfaceSelection({
          kind: 'wall', point: [p[0], 20, p[1]], normal: [normal[0], 0, normal[1]],
        }, space, [], 1), { kind: 'wall', edge: { kind: 'partition', id: i ? 'b' : 'a' }, face });
      }
    });
  }
}

// Register the accepted graph, so wallBodiesGeometry dispatches to the same
// exact direct arrangement as the live view (not the legacy body union).
const productCorners = [
  { title: 'nearly straight room, unequal thickness', points: [[0, 0], [300, 0], [600, 10], [600, 300], [0, 300]], thickness: [10, 20] },
  { title: 'bounded acute room', points: [[0, 0], [300, 0], [100, 54], [0, 220]], thickness: [20, 20] },
  { title: 'ordinary acute room', points: [[0, 0], [150, 0], [70, 80]], thickness: [20, 16] },
  { title: 'ordinary obtuse room', points: [[0, 0], [150, 0], [230, 80], [0, 120]], thickness: [20, 16] },
  { title: 'obtuse 45° with exposed butt trim', points: [[0, 0], [150, 0], [230, 80], [0, 120]],
    thickness: [10, 20], buttTrim: true },
  { title: 'shallow 10° with exposed butt trim', points: [[0, 0], [150, 0], [250, 18], [0, 120]],
    thickness: [10, 20], buttTrim: true },
  { title: 'independent 45° with exposed butt trim', points: [[0, 0], [150, 0], [230, 80]],
    thickness: [10, 20], independent: true, buttTrim: true },
  { title: 'independent unequal walls one degree from straight',
    points: [[0, 0], [300, 0], [810, 9]], thickness: [10, 20], independent: true },
  { title: 'full acute independent mitre',
    points: [[0, 0], [150, 0], [0, 40]], thickness: [20, 20], independent: true },
  { title: 'room wall meeting an independent partition at a zero-width room edge',
    points: [[0, 0], [150, 0], [150, 130], [0, 130], [80, 60]], thickness: [10, 0], partition: true },
];

for (const { title, points, thickness, independent, partition, buttTrim } of productCorners) {
  test(`#2058 fitted image uses the visible direct shell: ${title}`, () => {
    const roomCount = partition ? points.length - 1 : points.length;
    const finish = { material: 'image', image: { asset_id: 'a'.repeat(64), fit: 'stretch' } };
    const edges = Array.from({ length: independent ? 2 : roomCount }, (_, index) => ({
      id: 'w' + index, kind: 'wall', from: String(index), to: String((index + 1) % roomCount),
      cm: thickness[index] ?? 10,
    }));
    if (partition) edges.push({ id: 'p', kind: 'partition', from: '1', to: '4', cm: 20 });
    const graph = {
      version: 1, nodes: points.map((p, index) => node(String(index), p)), edges, dependencies: [],
      rooms: independent ? [] : [{ id: 'room', edges: edges.filter(e => e.kind === 'wall').map(({ id, kind }) => ({ id, kind })) }],
    };
    const segments = edges.map(({ id, kind, from, to, cm }, index) => ({
      id, kind, a: points[Number(from)], b: points[Number(to)], cm, ...(index === 0 && { finish: { left: finish } }),
    }));
    const rooms = [], partitions = segments.filter(segment => segment.kind === 'partition');
    const walls = segments.filter(segment => segment.kind === 'wall');
    registerWallGraph(rooms, partitions, graph, 1);
    const space = { wall_segments: walls, partitions, plan_graph: graph, rooms };
    const result = wallBodiesGeometry(rooms, walls, [], [], 1, 1);
    assert.equal(result.status, 'ok');
    const shell = plan3dWallShell(result.geom, [], 40);
    const faces = plan3dWallSideFaces(shell.bands).map(ring => [ring]);
    const plane = p => close(p[1], -thickness[0] / 2);
    const physical = faces.filter(([ring]) => ring.every(plane));
    assert.ok(physical.length);
    const physicalMax = Math.max(...physical.flat(2).map(p => p[0]));
    const scene = architectureFinishScene(space, [], () => undefined);
    const parts = new MasonryFinishFaces(scene.walls, [], 1, 40, scene.graph, scene.allWalls).splitSides(faces);
    const matched = parts.painted.find(p => p.finish === finish);
    assert.ok(matched);
    assert.ok(close(matched.basis.frame[2], physicalMax),
      `fitted end ${matched.basis.frame[2]} must be the visible end ${physicalMax}`);
    const vertices = matched.faces.flat(2);
    assert.ok(close(Math.max(...vertices.map(p => p[0])), physicalMax));
    const candidate = exteriorWallCorners(scene.allWalls, 1, graph).at(points[1]);
    if (independent && title.startsWith('full')) {
      assert.ok(physicalMax > 150 + 40, 'a visible independent acute apex must not be capped');
      assert.ok(candidate.apex[0] > 190);
      // The physical shell may clip a candidate tip; UV fit follows the
      // visible ring, not an accepted theoretical endpoint.
      const clipped = [[[0, -10, -40], [190, -10, -40], [190, -10, 0], [0, -10, 0]]];
      const masonry = new MasonryFinishFaces(scene.walls, [], 1, 40, scene.graph, scene.allWalls);
      const [paint] = masonry.splitSides([clipped]).painted;
      assert.deepEqual(paint.basis.frame, [0, -40, 190, 0]);
    }
    if (buttTrim) {
      assert.equal(candidate, undefined, 'a visible butt trim does not imply a mitre apex');
      const beyond = points[1][0] + thickness[0] / 2;
      const outside = physical.find(([ring]) => ring.some(p => p[0] > beyond));
      assert.ok(outside, 'the physical shell includes a face beyond the fallback picking radius');
      const lo = Math.min(...outside[0].map(p => p[0]));
      const hi = Math.max(...outside[0].map(p => p[0]));
      if (title.includes('45°')) assert.ok(close(hi, 159.14213562373095) && lo <= points[1][0] + 1e-6, '#2065: one unbroken face up to the thick wall');
      const pos = [(Math.max(lo, beyond) + hi) / 2, 20, -thickness[0] / 2];
      assert.deepEqual(resolveSurfaceSelection({ kind: 'wall', point: pos, normal: [0, 0, -1] }, space, [], 1),
        { kind: 'wall', edge: { kind: 'wall', id: 'w0' }, face: 'left' });
      assert.ok(!parts.plain.some(([ring]) => ring.every(plane)), 'the thin wall no longer shows uncoated strips');
    }
    if (title.startsWith('bounded') || title.startsWith('nearly')) assert.equal(candidate, undefined);
  });
}

/** The outer contour near the node, between two points well away from it. */
function outerContour(a, middle, b, thickness) {
  const points = [a, middle, b];
  const graph = { version: 1, dependencies: [], rooms: [], nodes: points.map((p, i) => node(String(i), p)),
    edges: thickness.map((cm, i) => ({ id: 'w' + i, kind: 'partition', from: String(i), to: String(i + 1), cm })) };
  const partitions = thickness.map((cm, i) => ({ id: 'w' + i, a: points[i], b: points[i + 1], cm }));
  const rooms = [];
  registerWallGraph(rooms, partitions, graph, 1);
  const { status, geom } = wallBodiesGeometry(rooms, [], [], [], 1, 1);
  assert.equal(status, 'ok');
  assert.equal(geom.length, 1);
  const clean = [];
  for (const p of geom[0][0].slice(0, -1)) {
    if (!clean.length || Math.hypot(p[0] - clean.at(-1)[0], p[1] - clean.at(-1)[1]) > 1e-6) clean.push(p);
  }
  return clean.filter((p, i) => {
    const before = clean.at(i - 1), after = clean[(i + 1) % clean.length];
    return Math.abs((p[0] - before[0]) * (after[1] - p[1]) - (p[1] - before[1]) * (after[0] - p[0])) > 1e-6;
  });
}

for (const [thin, thick, degrees] of [[10, 20, 10], [10, 20, 45], [5, 20, 30], [15, 20, 30], [10, 12, 10], [10, 12, 30]]) {
  for (const mirror of [false, true]) {
    test(`#2065 walls ${thin} and ${thick} cm turning ${degrees}° close with one outer corner (mirrored: ${mirror})`, () => {
      const r = degrees * Math.PI / 180, end = [300 + 300 * Math.cos(r), 300 * Math.sin(r)];
      const ring = mirror
        ? outerContour(end, [300, 0], [0, 0], [thick, thin])
        : outerContour([0, 0], [300, 0], end, [thin, thick]);
      const ha = thin / 2, hb = thick / 2;
      // Outer faces: y = -ha, and the thick wall's line at hb from its axis.
      const x = 300 + (hb - ha * Math.cos(r)) / Math.sin(r);
      const outward = p => (p[0] - 300) * Math.sin(r) - p[1] * Math.cos(r);
      const near = ring.filter(p => Math.abs(p[0] - 300) < 120);
      const outer = near.filter(p => p[1] < 1e-6 && (p[0] < 300 || outward(p) > ha * .9));
      assert.ok(outer.some(p => close(p[0], x) && close(p[1], -ha)), `corner at ${x}: ${JSON.stringify(outer)}`);
      assert.deepEqual(outer.filter(p => !(close(p[0], x) && close(p[1], -ha))), [], 'neither a tooth nor a notch');
    });
  }
}

test('#2065 a nearly straight step keeps the full thick wall instead of a long taper', () => {
  const r = 3 * Math.PI / 180;
  const ring = outerContour([0, 0], [300, 0], [300 + 300 * Math.cos(r), 300 * Math.sin(r)], [10, 20]);
  const corner = [300 + 10 * Math.sin(r), -10 * Math.cos(r)];
  assert.ok(ring.some(p => close(p[0], corner[0]) && close(p[1], corner[1])), JSON.stringify(ring));
});
