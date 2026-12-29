import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodePoint, readSourcePoint } from '../test-build/plan-exact.js';
import { physicalBodySet } from '../test-build/physical-geometry.js';
import { plan3dWallShell, plan3dWallSideFaces } from '../test-build/plan-3d-wall-shell.js';
import { MasonryFinishFaces } from '../test-build/finishes/wall-faces.js';
import { architectureFinishScene } from '../test-build/finishes/scene.js';
import { resolveSurfaceSelection } from '../test-build/finishes/picking.js';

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
