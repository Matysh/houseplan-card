import test from 'node:test';
import assert from 'node:assert/strict';
import { SnapPreference, snapOptions, SNAP_CENTIMETRES } from '../test-build/snap-step.js';
import { graphDrawGridPoint } from '../test-build/graph-draw-binding.js';
import { GRID_PITCH } from '../test-build/canvas-constants.js';
import { decodePoint, mul, exact, eq, parseDecimal } from '../test-build/plan-exact.js';

test('#1844: user and unit preferences survive reopening but never bleed into each other', () => {
  const store = new Map(), open = () => new SnapPreference(() => ({
    getItem: key => store.get(key), setItem: (key, value) => store.set(key, value),
  }));
  const state = open();
  assert.equal(state.read('A', false), 1);
  state.set('A', false, 10);
  assert.equal(state.read('B', false), 1);
  state.set('B', false, 0.1);
  assert.equal(state.read('A', true), 2.54);
  state.set('A', true, 0.15875);
  state.set('A', false, 3.14);
  assert.equal(open().read('A', false), 10);
  assert.equal(open().read('A', true), 0.15875);
  assert.equal(open().read('B', false), 0.1);
  const blocked = new SnapPreference(() => { throw Error('unavailable'); });
  blocked.set('A', true, 30.48);
  assert.equal(blocked.read('A', true), 30.48);
});

test('#1844: negative and diagonal grid points are exact for both unit systems', () => {
  const units = { mm: 'mm', cm: 'cm', m: 'm' };
  assert.deepEqual([false,true].flatMap(i => snapOptions(i, units).map(o => o.cm)), SNAP_CENTIMETRES);
  for (const step of SNAP_CENTIMETRES) {
    const point = [-71, 23].map(n => n * step * GRID_PITCH);
    const p = decodePoint(graphDrawGridPoint(point, point, GRID_PITCH, undefined, step));
    assert.ok(eq(mul(p[0], exact(240n)), mul(exact(-71n), parseDecimal(step))));
    assert.ok(eq(mul(p[1], exact(240n)), mul(exact(23n), parseDecimal(step))));
  }
});
