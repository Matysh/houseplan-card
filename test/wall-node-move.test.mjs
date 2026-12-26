import test from 'node:test';
import assert from 'node:assert/strict';
import { applyNodeMove, pickWallNode, prepareNodeMove, resolveNodeMoveSnap,
  structuralWallNodes, structuralNodeWalls } from '../test-build/wall-node-move.js';
import { commitWallSegmentModel, decodeLegacyWallSegmentModel } from '../test-build/wall-segment-model.js';
import { decodePoint, pointToNumbers, parseDecimal, exact, div, neg, encodePoint, add } from '../test-build/plan-exact.js';
import { SNAP_CENTIMETRES } from '../test-build/snap-step.js';
import { buildNodePreview } from '../test-build/wall-node-preview.js';
import { readFileSync } from 'node:fs';
import { increasedViolations, junctionLimitViolations } from '../test-build/junction-limits.js';

// structuredClone intentionally drops Symbol annotations; retain them when
// proving that graph-derived source/carrier metadata was never mutated.
const snapshot = value => {
  if (Array.isArray(value)) return value.map(snapshot);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Reflect.ownKeys(value)
    .filter(key => Object.prototype.propertyIsEnumerable.call(value, key))
    .map(key => [key, snapshot(value[key])]));
};

const wall = (id, a, b, cm = 0) => ({ id, a, b, cm });
const floor = partitions => ({ id: 'f', rooms: [], wall_segments: [], partitions });
const plan = (s, p, splitIds = {}) => {
  const nodes = structuralWallNodes(s), n = nodes.find(n => Math.hypot(n.point[0] - p[0], n.point[1] - p[1]) < 1e-8);
  assert.ok(n, `node ${p}`); return prepareNodeMove(s, n, nodes, splitIds);
};

test('#1844 free points use one exact physical pitch on both axes at every zoom', () => {
  const space = { ...floor([wall('a', [0, 0], [1, 0], 10)]), coordinate_version: 1, cell_cm: 1 };
  const source = commitWallSegmentModel({ spaces: [space], markers: [], settings: {} }).config.spaces[0];
  const p = plan(source, [0, 0]);
  for (const step of SNAP_CENTIMETRES) {
    const unit = div(parseDecimal(step), exact(240n));
    const expected = encodePoint([neg(unit), unit]);
    for (const zoom of [1e-6, 1e-5]) {
      const snap = resolveNodeMoveSnap(p, [-1.1 * step / 240, .9 * step / 240], zoom, null, step);
      assert.equal(snap.guide, null);
      const moved = applyNodeMove(p, snap.point, snap.axis);
      assert.ok(moved.ok && moved.changed);
      assert.deepEqual(moved.space.plan_graph.nodes.find(n => n.id === p.node.nodeId).p, expected);
    }
  }
  for (const target of [[.1 / 240, 2.54 / 240], [.1 / 240 + 1e-10, -.1 / 240]])
    assert.deepEqual(applyNodeMove(p, target, null), { ok: false, reason: 'invalid' });
});

test('#1844 an exact guide intersection at 123 cm wins over a 10 cm grid', () => {
  const space = { ...floor([wall('a', [0, 0], [123 / 240, .9]), wall('b', [0, 0], [1, 171 / 240])]),
    coordinate_version: 1, cell_cm: 1 };
  const p = plan(space, [0, 0]);
  const snap = resolveNodeMoveSnap(p, [123 / 240, 171 / 240], .0001, null, 10);
  assert.deepEqual(snap.point, [123 / 240, 171 / 240]);
  assert.equal(applyNodeMove(p, snap.point, snap.axis).ok, true);
});

test('#1851 a free node starts at its exact fractional origin at every snap step', () => {
  const origin = [.12343, -.04375];
  const raw = floor([wall('a', origin, [origin[0] + 1, origin[1]], 10)]);
  const s = commitWallSegmentModel({ spaces: [raw], markers: [], settings: {} }).config.spaces[0];
  const p = plan(s, origin);
  for (const step of [.1, .5, 2.54]) {
    for (const zoom of [1e-8, 1e-7]) {
      const pitch = step / 240;
      const pointer = [origin[0] + 1.25 * pitch, origin[1] - .8 * pitch];
      const snap = resolveNodeMoveSnap(p, pointer, zoom, null, step);
      assert.equal(snap.guide, null);
      const result = applyNodeMove(p, snap.point, snap.axis);
      assert.ok(result.ok && result.changed);
      const moved = result.space.plan_graph.nodes.find(n => n.id === p.node.nodeId).p;
      const unit = div(parseDecimal(step), exact(240n));
      const [x, y] = p.origin;
      assert.deepEqual(moved, encodePoint([add(x, unit), add(y, neg(unit))]));
      const diagonal = resolveNodeMoveSnap(p, pointer, zoom, null, step, true).point;
      assert.ok(Math.abs((diagonal[0] - origin[0]) + (diagonal[1] - origin[1])) < 1e-12);
      assert.deepEqual(resolveNodeMoveSnap(p, origin, zoom, null, step).point, origin);
    }
  }
});

test('#1844 exact nudge retains an off-grid coordinate without snapping the frozen axis', () => {
  const start = [.123456, -.234567];
  const space = { ...floor([wall('a', start, [1, 0], 10)]), coordinate_version: 1, cell_cm: 1 };
  const source = commitWallSegmentModel({ spaces: [space], markers: [], settings: {} }).config.spaces[0];
  const p = plan(source, start);
  assert.deepEqual(resolveNodeMoveSnap(p, start, 1e-6, null, 10).point, start);
  const moved = applyNodeMove(p, [start[0] + .1 / 240, start[1]], null);
  assert.ok(moved.ok && moved.changed);
  assert.deepEqual(moved.space.plan_graph.nodes.find(n => n.id === p.node.nodeId).p,
    encodePoint([add(parseDecimal(start[0]), exact(1n, 2400n)), parseDecimal(start[1])]));
});

test('#1380 a collinear endpoint move preserves the exact fixed opening center', () => {
  const base = commitWallSegmentModel({ spaces: [{ id:'f', rooms:[],
    partitions:[wall('a',[0,0],[1,0],25)], openings:[{ id:'door', type:'door', x:.75, y:0,
      angle:0, length:.1, flip_h:true, host:{kind:'partition',id:'a',t:.75} }] }], markers:[],settings:{} }).config;
  const source = base.spaces[0], before = snapshot(source);
  const result = applyNodeMove(plan(source,[0,0]),[-.5,0],null);
  assert.equal(result.ok,true);
  const opening = result.space.openings[0];
  assert.deepEqual([opening.x,opening.y,opening.host.tq,opening.flip_h],[.75,0,['5','6'],true]);
  assert.deepEqual(source,before);
});

test('#845 frozen v10 physical goldens and current graph identities retain safe movement', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/845-wall-identity-parity.json', import.meta.url))).cases;
  for (const c of cases.filter(c => c.intent)) {
    // Historical physical fixture is already materialized by the frozen v10
    // decoder. Do not reinterpret its literal after document as model11.
    const legacy = c.mode === 'pure' ? c.input : c.expected.config;
    const legacySource = legacy.spaces[0], original = snapshot(legacySource);
    const physical = applyNodeMove(plan(legacySource, c.intent.point, c.intent.split_ids), c.intent.target, c.intent.axis);
    assert.equal(physical.ok, c.expected.ok, c.name + ': frozen physical contract');
    assert.deepEqual(legacySource, original);
    if (!physical.ok) { assert.equal(physical.reason, c.expected.reason); continue; }
    const legacyAfter = decodeLegacyWallSegmentModel({ ...legacy, spaces: [physical.space] }).config;
    assert.deepEqual(legacyAfter, c.expected.after, c.name + ': exact frozen v10 golden');

    const base = commitWallSegmentModel(c.input).config, source = base.spaces[0], frozen = snapshot(source);
    const prepared = plan(source, c.intent.point, {}), requested = c.intent.axis;
    const passing = prepared.node.axes.filter(axis => axis.passing);
    const matches = passing.filter(axis => axis.walls.some(w => {
      const ref = w.kind + ':' + w.id;
      return ref === requested || ref.startsWith(requested + '~');
    }));
    const axis = requested ? (matches.length === 1 ? matches[0].key : passing.length === 1 ? passing[0].key : requested) : null;
    const moved = applyNodeMove(prepared, c.intent.target, axis);
    assert.equal(moved.ok, true, c.name + ': current graph writer');
    assert.deepEqual(source, frozen, c.name + ': never mutate the baseline');
    assert.ok(prepared.node.nodeId, c.name + ': graph-owned node identity');
    const movedNode = moved.space.plan_graph.nodes.find(n => n.id === prepared.node.nodeId);
    const indices = c.intent.target.map(value => value * 240);
    // #1282 writes an authored grid target as integer indices. The frozen v10
    // float (23 * (1/240)) is one ULP below the correctly rounded 23/240;
    // it stays literal in the legacy golden above, not in current graph wire.
    const gridTarget = indices.every(Number.isInteger);
    if (gridTarget) assert.deepEqual(movedNode.p, ['l', ...indices.map(String)], c.name + ': exact authored lattice wire');
    const currentTarget = gridTarget ? indices.map(index => index / 240) : c.intent.target;
    assert.deepEqual(pointToNumbers(decodePoint(movedNode.p)), currentTarget, c.name + ': actual target');
    const after = commitWallSegmentModel({ ...base, spaces: [moved.space] }).config;
    assert.deepEqual(after.spaces[0].plan_graph.edges.map(e => [e.kind, e.id]),
      source.plan_graph.edges.map(e => [e.kind, e.id]), c.name + ': current edge IDs persist');
    assert.equal(buildNodePreview(moved.space).safe, true, c.name + ': production physical geometry');
    assert.deepEqual(increasedViolations(junctionLimitViolations(after, 'f'),
      junctionLimitViolations(base, 'f')), [], c.name + ': no introduced junction violations');
  }
});

test('828 preserves finite fixed contacts with collinear neighbours and proven X children', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/803-wall-node-parity.json', import.meta.url)))
    .filter(c => c.name.startsWith('828-'));
  for (const c of cases) for (const reversed of [false, true]) for (const zero of [false, true]) {
    const walls = c.walls.map(w => ({ ...w, cm: zero ? 0 : w.cm }));
    const source = floor(reversed ? walls.reverse().map(w => ({ ...w, a: w.b, b: w.a })) : walls);
    const frozen = snapshot(source);
    const result = applyNodeMove(plan(source, c.point, { 'partition:v': 'new-v' }), c.target, c.axis);
    assert.equal(result.ok, c.ok, `${c.name} reversed=${reversed} zero=${zero}`);
    assert.deepEqual(source, frozen);
    if (result.ok) {
      assert.equal(buildNodePreview(result.space).safe, true, `${c.name}: physical geometry`);
      const limits = space => junctionLimitViolations({ spaces: [space] }, 'f', structuralNodeWalls(space));
      assert.deepEqual(increasedViolations(limits(result.space), limits(source)), [], 'no introduced junction violations');
      for (const old of source.partitions.filter(w => w.id.startsWith('far')))
        assert.deepEqual(result.space.partitions.find(w => w.id === old.id), old, 'foreign far neighbour stays exact');
      if (c.name.startsWith('828-X')) for (const allocation of [{ 'partition:v': 'far' }, { 'partition:far': 'new-v' }])
        assert.equal(applyNodeMove(plan(source, c.point, allocation), c.target, c.axis).ok, false, 'no forged parent or colliding split ID');
    }
  }
  const cfg = commitWallSegmentModel({ spaces: [{ id: 'f', rooms: [
    { id: 'one', poly: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    { id: 'foreign', poly: [[1, 1], [2, 1], [2, 2], [1, 2]] },
  ] }], markers: [], settings: {} }).config;
  const graph = cfg.spaces[0].plan_graph;
  const source = commitWallSegmentModel(cfg, { graphOperations: new Map([['f', {
    kind: 'set-thickness', edges: graph.edges.filter(e => e.kind === 'wall').map(e => ({ kind: e.kind, id: e.id })), cm: 25,
  }]]) }).config.spaces[0];
  const result = applyNodeMove(plan(source, [0, 1]), [-.25, .75], null);
  assert.equal(result.ok, true); assert.equal(buildNodePreview(result.space).safe, true);
  assert.deepEqual(result.space.rooms.find(r => r.id === 'foreign'), source.rooms.find(r => r.id === 'foreign'), 'foreign room retains polygon and IDs');
});
test('classification uses unique physical rays and the complete r2 matrix', () => {
  const rays = count => Array.from({ length: count }, (_, i) =>
    wall(String(i), [0, 0], [Math.cos(i * 0.41), Math.sin(i * 0.41)]));
  for (const count of [1, 2, 3, 4, 5, 6]) {
    const p = plan(floor(rays(count)), [0, 0]);
    assert.equal(p.node.valence, count); assert.equal(p.node.passing, 0); assert.equal(p.node.supported, true);
  }
  const h = wall('h', [-1, 0], [1, 0]), v = wall('v', [0, -1], [0, 1]);
  for (const [walls, p, b, supported] of [
    [[wall('h1', [-1, 0], [0, 0]), wall('h2', [0, 0], [1, 0])], 1, 0, true], [[h, wall('b', [0, 0], [0, 1])], 1, 1, true],
    [[h, v], 2, 0, true], [[h, wall('b', [0, 0], [0, 1]), wall('c', [0, 0], [1, 1])], 1, 2, false],
    [[h, v, wall('b', [0, 0], [1, 1])], 2, 1, false],
    [[h, v, wall('d', [-1, -1], [1, 1])], 3, 0, false],
  ]) {
    const s = floor(walls), target = plan(s, [0, 0]);
    assert.deepEqual([target.node.passing, target.node.branches, target.node.supported], [p, b, supported]);
    if (!supported) assert.deepEqual(applyNodeMove(target, [0.2, 0], target.node.axes[0].key),
      { ok: false, reason: 'unsupported_junction' });
  }
  const shared = floor([wall('h', [0, 0], [1, 0]), wall('copy', [0, 0], [1, 0])]);
  assert.equal(plan(shared, [0, 0]).node.valence, 1);
});
test('screen hit ambiguity has no arbitrary node choice', () => {
  const s = floor([wall('a', [0, 0], [0.004, 0.004])]);
  assert.deepEqual(pickWallNode(structuralWallNodes(s), [0, 0], 0.001), { node: null, ambiguous: true });
});

test('noisy atomized T/X use one consistent angular classifier, independent of order and a/b', () => {
  const h = [wall('h-a', [-0.012772885, -0.004954131], [0, 0]),
    wall('h-b', [0, 0], [0.014078099, 0.005460506])];
  const v = [wall('v-a', [0.003709279, -0.009286616], [0, 0]),
    wall('v-b', [0, 0], [-0.003709205, 0.009286646])];
  for (const x of [false, true]) for (const reversed of [false, true]) {
    const walls = [...h, ...(x ? v : [v[1]])];
    const source = floor(reversed ? walls.reverse().map(w => ({ ...w, a: w.b, b: w.a })) : walls);
    const frozen = snapshot(source), p = plan(source, [0, 0]);
    assert.deepEqual([p.node.axes.length, p.node.passing, p.node.branches, p.node.valence, p.node.supported],
      x ? [2, 2, 0, 4, true] : [2, 1, 1, 3, true]);
    const moved = applyNodeMove(p, [0.00319322125, 0.00123853275], 'partition:h-a');
    assert.equal(moved.ok, true);
    for (const w of source.partitions) {
      const after = moved.space.partitions.find(a => a.id === w.id);
      const end = w.a.some(v => v !== 0) ? 'a' : 'b';
      assert.deepEqual(after[end], w[end], 'fixed far end');
    }
    assert.deepEqual(source, frozen);
  }
  // Just inside/outside the shared angular boundary. Rays cannot be borrowed
  // from another axis even for a non-transitive chain of close directions.
  for (const angle of [0.00004, 0.00005]) {
    const p = plan(floor([wall('a', [-1, 0], [0, 0]),
      wall('b', [0, 0], [Math.cos(angle), Math.sin(angle)]), wall('v', [0, 0], [0, 1])]), [0, 0]);
    assert.deepEqual([p.node.axes.length, p.node.passing, p.node.branches],
      angle < 0.000045 ? [2, 1, 1] : [3, 0, 3]);
  }
  const chain = [wall('a', [-1, 0], [0, 0]),
    wall('b', [0, 0], [Math.cos(.00004), Math.sin(.00004)]),
    wall('c', [-Math.cos(.00008), -Math.sin(.00008)], [0, 0])];
  for (const walls of [chain, chain.slice().reverse().map(w => ({ ...w, a: w.b, b: w.a }))]) {
    const p = plan(floor(walls), [0, 0]);
    assert.deepEqual([p.node.axes.length, p.node.passing, p.node.branches, p.node.valence], [2, 1, 1, 3]);
  }
});

test('equal-distance H/V snap ties use stable wall ID then a/b-independent anchor', () => {
  const walls = [wall('h', [-10, -10], [10, 10]), wall('v', [5, -5], [-5, 5])];
  const expected = { point: [5, 5], axis: 'partition:h', guide: 'horizontal' };
  for (const reversed of [false, true]) {
    const source = floor(reversed ? walls.slice().reverse().map(w => ({ ...w, a: w.b, b: w.a })) : walls);
    assert.deepEqual(resolveNodeMoveSnap(plan(source, [0, 0]), [.01, .01], 1, 'partition:h'), expected);
  }
  const tied = [wall('z', [0, 0], [.05, -.05]), wall('a', [0, 0], [.05, .05])];
  for (const walls of [tied, tied.slice().reverse().map(w => ({ ...w, a: w.b, b: w.a }))])
    assert.deepEqual(resolveNodeMoveSnap(plan(floor(walls), [0, 0]), [.5, 0], .01, null),
      { point: [.5, .05], axis: null, guide: 'horizontal' });
  // Both ends of one wall equally far from the pointer: only the anchor can decide.
  for (const reversed of [false, true]) {
    const h = reversed ? wall('h', [5, 5], [-3, -3]) : wall('h', [-3, -3], [5, 5]);
    const source = floor([h, wall('v', [-40, 40], [40, -40])]);
    assert.deepEqual(resolveNodeMoveSnap(plan(source, [0, 0]), [1, 1], 1, 'partition:h').point, [-3, -3]);
  }
});

test('an exact original-axis and H/V intersection outranks longitudinal quantisation', () => {
  for (const vertical of [false, true]) {
    const swap = p => vertical ? [p[1], p[0]] : p;
    const source = floor([wall('a', [0, 0], swap([1, 0])), wall('b', [0, 0], swap([.503, 1]))]);
    const p = plan(source, [0, 0]), target = swap([.503, 0]);
    const snap = resolveNodeMoveSnap(p, target, .001, null);
    assert.deepEqual(snap, { point: target, axis: null, guide: 'axis' });
    assert.equal(applyNodeMove(p, snap.point, snap.axis).ok, true);
    // Parallel/coincident H/V is not a second point constraint: grid remains.
    const single = plan(floor([source.partitions[0]]), [0, 0]);
    assert.notDeepEqual(resolveNodeMoveSnap(single, target, .001, null).point, target);
  }
});

test('carrier ignores foreign nodes beyond its finite interval; foreign connectivity cannot exchange edges', () => {
  const s = floor([wall('h', [-1, 0], [1, 0]), wall('b', [0, 0], [0, 1]),
    wall('foreign', [2, 0], [2, 1])]);
  const frozen = snapshot(s), result = applyNodeMove(plan(s, [0, 0]), [.25, 0], 'partition:h');
  assert.equal(result.ok, true); assert.deepEqual(result.space.partitions[2], s.partitions[2]);
  assert.deepEqual(s, frozen);
  const exchange = floor([wall('a', [0, 0], [1, 0]), wall('b', [0, 0], [0, 1]),
    wall('foreign', [.5, 0], [.5, -.25])]);
  const unchanged = snapshot(exchange);
  // The old physical foreign point stays [.5,0], but would switch a -> b.
  assert.deepEqual(applyNodeMove(plan(exchange, [0, 0]), [1, -1], null), { ok: false, reason: 'invalid' });
  assert.deepEqual(exchange, unchanged);
});

test('ordinary five/six-ray nodes move every endpoint, preserving mixed thickness and far ends', () => {
  const ends = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0.25], [0.25, -1]];
  const thickness = [0, 15, 25, 100, 25, 15];
  for (const count of [5, 6]) {
    const source = floor(ends.slice(0, count).map((b, i) => wall(`ray-${i}`, [0, 0], b, thickness[i])));
    const frozen = snapshot(source), p = plan(source, [0, 0]), target = [-0.1, -0.1];
    const moved = applyNodeMove(p, target, null); assert.equal(moved.ok, true);
    assert.deepEqual(moved.space.partitions, source.partitions.map(w => ({ ...w, a: target })));
    assert.deepEqual(source, frozen);
  }
});
test('a node cannot merge into a foreign endpoint or create a new T contact', () => {
  const s = floor([wall('moving', [0, 0], [1, 0]), wall('foreign', [0.25, 0.25], [0.25, 1])]);
  const p = plan(s, [0, 0]);
  for (const target of [[0.25, 0.25], [0.25, 0.5], [1, 0]])
    assert.deepEqual(applyNodeMove(p, target, null), { ok: false, reason: 'invalid' });
});
test('frozen original axes, exact H/V and diagonal longitudinal grid at changing zoom', () => {
  const p = plan(floor([wall('a', [0, 0], [1, 1]), wall('b', [0, 0], [1, -0.5])]), [0, 0]);
  const ax = resolveNodeMoveSnap(p, [0.25, 0.251], 0.0002, null);
  assert.equal(ax.guide, 'axis'); assert.ok(Math.abs(ax.point[0] - ax.point[1]) < 1e-12);
  for (const zoom of [0.0001, 0.001]) {
    const h = resolveNodeMoveSnap(p, [0.34, 1.0005], zoom, null);
    assert.equal(h.point[1], 1); assert.equal(h.guide, 'horizontal');
  }
  const s = floor([wall('carrier', [-1, -1], [1, 1]), wall('branch', [0, 0], [0.3, 0.7])]);
  const t = plan(s, [0, 0]);
  const exact = resolveNodeMoveSnap(t, [0.699, 0.7005], 0.001, null);
  assert.deepEqual(exact.point, [0.7, 0.7]); assert.equal(exact.guide, 'horizontal');
});
test('T moves its endpoint branch only and cannot skip a foreign node or carrier end', () => {
  const s = floor([wall('h', [-1, 0], [1, 0]), wall('b', [0, 0], [0, 1]), wall('foreign', [0.5, 0], [0.5, -1])]);
  const p = plan(s, [0, 0]), axis = p.node.axes.find(a => a.passing).key;
  const result = applyNodeMove(p, [0.2, 0], axis);
  assert.equal(result.ok, true); assert.deepEqual(result.space.partitions[0], s.partitions[0]);
  assert.deepEqual(result.space.partitions[1].a, [0.2, 0]);
  for (const x of [0.5, 0.75, 1, 2]) assert.equal(applyNodeMove(p, [x, 0], axis).ok, false);
  assert.deepEqual(s.partitions[1].a, [0, 0]);
});

test('snap axes stay frozen through deformation, release outside 12px and ignore endpoint orientation', () => {
  const source = floor([wall('a', [0, 0], [1, 1]), wall('b', [0, 0], [1, -0.5])]);
  const normal = plan(source, [0, 0]);
  const reverse = plan(floor(source.partitions.map(w => ({ ...w, a: w.b, b: w.a }))), [0, 0]);
  const first = resolveNodeMoveSnap(normal, [.25, .251], .001, null);
  assert.equal(applyNodeMove(normal, first.point, first.axis).ok, true);
  for (const zoom of [.0001, .001]) for (const raw of [[-.25, -.249], [1.0005, .34], [.34, 1.0005]]) {
    const snap = resolveNodeMoveSnap(normal, raw, zoom, null);
    assert.deepEqual(resolveNodeMoveSnap(reverse, raw, zoom, null), snap);
    if (raw[0] < 0) assert.equal(snap.point[0], snap.point[1], 'original diagonal, not the deformed other arm');
    else if (raw[0] > 1) { assert.equal(snap.point[0], 1); assert.equal(snap.guide, 'vertical'); }
    else { assert.equal(snap.point[1], 1); assert.equal(snap.guide, 'horizontal'); }
  }
  assert.equal(resolveNodeMoveSnap(normal, [.251, .27], .001, null).guide, null);
  assert.deepEqual(source.partitions[0].a, [0, 0]);
});

test('X refuses an initial axis tie and never switches its chosen carrier during the gesture', () => {
  const p = plan(floor([wall('h', [-1, 0], [1, 0]), wall('v', [0, -1], [0, 1])]), [0, 0]);
  assert.deepEqual(resolveNodeMoveSnap(p, [.2, .2], .001, null), { point: [0, 0], axis: null, guide: null });
  const first = resolveNodeMoveSnap(p, [.2, .01], .001, null);
  assert.equal(first.axis, 'partition:h');
  const next = resolveNodeMoveSnap(p, [.01, .2], .001, first.axis);
  assert.equal(next.axis, first.axis); assert.equal(next.point[1], 0);
});
test('X bend keeps far ends and original-midpoint lineage, no fresh preview IDs', () => {
  for (const splitY of [0, 0.5, -0.5]) {
    const s = floor([wall('h', [-1, splitY], [1, splitY]), wall('v', [0, -1], [0, 1])]);
    const p = plan(s, [0, splitY], { 'partition:v': 'new-v' });
    const axis = p.node.axes.find(a => a.key === 'partition:h').key;
    const first = applyNodeMove(p, [0.25, splitY], axis);
    assert.equal(first.ok, true);
    assert.deepEqual(first.space.partitions[1].a, [0, -1]);
    assert.deepEqual(first.space.partitions[2].b, [0, 1]);
    assert.equal(first.space.partitions[splitY >= 0 ? 1 : 2].id, 'v');
    assert.deepEqual(applyNodeMove(p, [0.3, splitY], axis).space.partitions.map(w => w.id), first.space.partitions.map(w => w.id));
  }
});
test('T/X cannot jump through a whole carrier opening or its jamb', () => {
  for (const x of [-0.5, 0.5]) {
    const s = floor([wall('h', [-1, 0], [1, 0], 25), wall('b', [0, 0], [0, 1])]);
    s.openings = [{ id: 'door', type: 'door', x, y: 0, angle: 0, length: 0.1,
      host: { kind: 'partition', id: 'h', t: (x + 1) / 2 } }];
    const p = plan(s, [0, 0]);
    assert.equal(applyNodeMove(p, [Math.sign(x) * 0.25, 0], 'partition:h').ok, true);
    for (const magnitude of [0.445, 0.5, 0.75]) assert.deepEqual(
      applyNodeMove(p, [Math.sign(x) * magnitude, 0], 'partition:h'), { ok: false, reason: 'opening_blocked' });
  }
});
test('physical distance from the fixed end survives both endpoint orientations', () => {
  for (const reversed of [false, true]) {
    const s = floor([wall('w', reversed ? [1, 0] : [0, 0], reversed ? [0, 0] : [1, 0], 25)]);
    s.openings = [{ id: 'door', type: 'door', x: 0.75, y: 0, angle: 0, length: 0.1,
      host: { kind: 'partition', id: 'w', t: reversed ? 0.25 : 0.75 }, contact: 'sensor.a', flip_h: true }];
    const moved = applyNodeMove(plan(s, [0, 0]), [-0.5, 0], null);
    assert.equal(moved.ok, true); assert.equal(moved.space.openings[0].x, 0.75);
    assert.equal(moved.space.openings[0].host.t, reversed ? 1 / 6 : 5 / 6);
    assert.equal(moved.space.openings[0].flip_h, true); assert.equal(moved.space.openings[0].contact, 'sensor.a');
    assert.equal(applyNodeMove(plan(s, [0, 0]), [0.8, 0], null).ok, false);
  }
});
test('X children retain opening distance from their respective fixed far ends; crossing P0 refuses', () => {
  const s = floor([wall('h', [-1, 0], [1, 0]), wall('v', [0, -1], [0, 1], 25)]);
  s.openings = [-0.65, 0.65].map((y, i) => ({ id: String(i), type: 'window', x: 0, y, angle: -90, length: 0.1,
    host: { kind: 'partition', id: 'v', t: (y + 1) / 2 } }));
  const p = plan(s, [0, 0], { 'partition:v': 'new-v' });
  const r = applyNodeMove(p, [0.25, 0], 'partition:h'); assert.equal(r.ok, true);
  for (let i = 0; i < 2; i++) assert.ok(Math.abs(Math.hypot(r.space.openings[i].x,
    r.space.openings[i].y - (i ? 1 : -1)) - 0.35) < 1e-10);
  s.openings[0].host.t = 0.5; s.openings[0].y = 0;
  assert.deepEqual(applyNodeMove(plan(s, [0, 0], { 'partition:v': 'new-v' }), [0.25, 0], 'partition:h'),
    { ok: false, reason: 'opening_blocked' });
});
test('shared-room corner synchronizes catalogue, room references and metadata without moving foreign objects', () => {
  const cfg = commitWallSegmentModel({ spaces: [{ id: 'f', rooms: [
    { id: 'r1', name: 'One', area: 'area.one', poly: [[0, 0], [1, 0], [1, 1], [0, 1]] },
    { id: 'r2', name: 'Two', poly: [[1, 0], [2, 0], [2, 1], [1, 1]] },
  ], decor: [{ id: 'decor', x: 1, y: 0 }], future: { exact: 123 } }], markers: [], settings: {} }).config;
  const source = cfg.spaces[0], p = plan(source, [1, 0]);
  assert.equal(p.node.passing, 1); assert.equal(p.node.branches, 1);
  const r = applyNodeMove(p, [1.25, 0], p.node.axes.find(a => a.passing).key);
  assert.equal(r.ok, true);
  const material = commitWallSegmentModel({ ...cfg, spaces: [r.space] }).config.spaces[0];
  assert.deepEqual(material.rooms.map(r => r.id), ['r1', 'r2']);
  for (const room of material.rooms) assert.ok(room.poly.some(p => p[0] === 1.25 && p[1] === 0));
  assert.deepEqual(material.wall_segments.map(w => w.id).sort(), source.wall_segments.map(w => w.id).sort());
  assert.deepEqual(material.decor, source.decor); assert.deepEqual(material.future, source.future);
  assert.equal(material.rooms[0].area, 'area.one');
});


test('enlarged visible node radius keeps nearest selection and the original ambiguity rule (#1259)', () => {
  const nodes = structuralWallNodes(floor([wall('a', [0, 0], [1, 0])]));
  assert.equal(pickWallNode(nodes, [0.019, 0], 0.001).node, null);
  assert.deepEqual(pickWallNode(nodes, [0.019, 0], 0.001, 0.02), { node: nodes[0], ambiguous: false });
  assert.equal(pickWallNode(nodes, [0.021, 0], 0.001, 0.02).node, null);
  const near = structuralWallNodes(floor([wall('b', [0, 0], [0.004, 0.004])]));
  assert.deepEqual(pickWallNode(near, [0.016, 0], 0.001, 0.02), { node: null, ambiguous: true });
});
