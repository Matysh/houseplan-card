import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { documentForDownload, modernDocument, MAX_CONFIG_BYTES } from '../scripts/sh3d-convert/output.mjs';
import { validateGraph, verifyGraphProjection } from '../test-build/plan-graph.js';

test('#937 canonical emitter builds the real catalogue and hosts, not a changed version number', () => {
  const old = JSON.parse(readFileSync(new URL('../scripts/sh3d-convert/golden/flat-two-rooms.space-1.json', import.meta.url)));
  const { document, notes } = modernDocument(old.payload.config.spaces[0], { planOnly: true, now: '2000-01-01T00:00:00Z' });
  const space = document.payload.config.spaces[0];
  assert.equal(document.model_version, 11);
  assert.equal(validateGraph(space.plan_graph).ok, true);
  verifyGraphProjection(space, space.plan_graph);
  assert.equal(space.wall_segments.length, 7);
  assert.ok(space.rooms.every(room => room.wall_ids.length === room.poly.length));
  assert.deepEqual(space.openings.map(opening => opening.host.kind), ['wall', 'wall']);
  assert.deepEqual(notes, []);
  const again = modernDocument(space, { planOnly: true, now: '2000-01-01T00:00:00Z' });
  assert.deepEqual(again.document, document, 'current graph and exact hosts survive an emitter round trip');
  assert.equal(document.transfer.plan_only, true);
  assert.deepEqual(document.placement_manifest, []);
});

test('#937 ordinary space carries exact markers/layout/content and an independent partition opening', () => {
  const space = { id: 'test', title: 'Test', cell_cm: 5, rooms: [], plan_url: '/local/test.png',
    partitions: [{ id: 'p1', a: [0.1, 0.2], b: [0.9, 0.2], cm: 20 }],
    openings: [{ id: 'o1', type: 'door', x: 0.5, y: 0.2, angle: 0, length: 0.1 }] };
  const marker = { id: 'v_test', binding: 'entity:light.test', space: 'test', name: 'Lamp' };
  const { document } = modernDocument(space, { markers: [marker], layout: { v_test: { x: 0.3, y: 0.4, s: 'test' } } });
  assert.equal(document.transfer, undefined, 'real bindings must not claim plan-only privacy');
  assert.equal(document.payload.config.spaces[0].wall_segments.length, 0);
  assert.equal(document.payload.config.spaces[0].openings[0].host.kind, 'partition');
  assert.deepEqual(document.placement_manifest, [{ layout_id: 'v_test', space_id: 'test',
    owner: 'marker', owner_id: 'v_test', binding: 'entity:light.test', label: 'Lamp', icon: null }]);
  assert.deepEqual(document.content_manifest, [{ kind: 'plan', owner: 'space', owner_id: 'test',
    field: 'plan_url', url: '/local/test.png', storage: 'external', exists_at_export: null }]);
});

test('#1167 converter automatically normalizes duplicate carriers and preserves an exact hosted opening', () => {
  const space = { id: 'test', title: 'Test', cell_cm: 5, rooms: [],
    partitions: ['a', 'b'].map(id => ({ id, a: [0.1, 0.2], b: [0.9, 0.2], cm: 20 })),
    openings: [{ id: 'o1', type: 'door', x: 0.5, y: 0.2, angle: 0, length: 0.1 }] };
  const result = modernDocument(space);
  const normalized = result.document.payload.config.spaces[0];
  assert.equal(normalized.partitions.length, 1);
  assert.deepEqual(normalized.openings[0].host, { kind: 'partition', id: 'a', t: 0.5, tq: ['1','2'] });
  assert.deepEqual(result.notes, []);
  const reversed = modernDocument({ ...space, partitions: [...space.partitions].reverse() });
  assert.deepEqual(reversed.document.payload.config, result.document.payload.config);
  verifyGraphProjection(normalized, normalized.plan_graph);
  assert.throws(() => modernDocument({ ...space, cell_cm: Infinity }), /non_finite/);
  assert.throws(() => modernDocument(space, { layout: { unknown: { x: 1, y: 1 } } }), /unknown/);
  assert.throws(() => modernDocument(space, { planOnly: true, markers: [{ id: 'unsafe', binding: 'entity:light.a' }] }), /invalid_plan_only/);
  assert.throws(() => modernDocument({ ...space, plan_url: '/local/a.png' }, { planOnly: true }), /invalid_plan_only/);
  assert.throws(() => modernDocument({ ...space, oversized: 'x'.repeat(MAX_CONFIG_BYTES) }), /output_too_large/);
});

test('#937 input geometry budget is not permission to exceed the real target partition limit', () => {
  const space = { id: 'limit', title: 'Limit', cell_cm: 5, view_box: [0, 0, 1, 1], rooms: [],
    partitions: Array.from({ length: 2001 }, (_, index) => ({ id: `p-${index}`, cm: 10,
      a: [0, index / 5000], b: [1, index / 5000] })) };
  assert.throws(() => modernDocument(space), error => error.code === 'output_too_complex');
});

test('#1853 compatibility removes only the version marker, retaining graph and scale', () => {
  const modern = JSON.parse(readFileSync(new URL('../scripts/sh3d-convert/golden/flat-two-rooms.space-1.json', import.meta.url)));
  const copy = documentForDownload(modern);
  assert.notEqual(modern, copy);
  const space = modern.payload.config.spaces[0], compatible = copy.payload.config.spaces[0];
  assert.equal(space.coordinate_version, 1);
  assert.equal(compatible.coordinate_version, undefined);
  assert.equal(compatible.cell_cm, 1);
  assert.deepEqual({ ...compatible, coordinate_version: 1 }, space);
  assert.deepEqual(copy.transfer, modern.transfer);
  assert.equal(documentForDownload(modern, 'current'), modern);
});

test('#1853 ranges exceeding old bounds never get squeezed into a compatible download', () => {
  const { document } = modernDocument({ id: 'large', title: 'Large', rooms: [], view_box: [-3500, -.2, 7000, .4],
    partitions: [{ id: 'span', a: [-3499, 0], b: [3499, 0], cm: 10 }] }, { planOnly: true });
  assert.equal(documentForDownload(document, 'current').payload.config.spaces[0].view_box[2], 7000);
  assert.throws(() => documentForDownload(document, 'compatible'), e => e.code === 'output_compatible_bounds');
});
