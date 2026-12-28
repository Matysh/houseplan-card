import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePoint, readSourcePoint } from '../test-build/plan-exact.js';
import { defaultFinish, finishRepeat, materialsFor, resolveFinish } from '../test-build/finishes/catalog.js';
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
