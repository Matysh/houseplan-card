import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameContactShadows } from '../test-build/plan-3d-contact-shadow.js';

test('contact shadow samples against the painted width, not the last input', () => {
  const spot = width => [100, 50, width, 15, .28];
  const painted = [spot(20)];
  assert.equal(sameContactShadows(painted, [spot(20.24)], 1, 1), true);
  assert.equal(sameContactShadows(painted, [spot(20.49)], 1, 1), true);
  assert.equal(sameContactShadows(painted, [spot(20.5)], 1, 1), false);
  assert.equal(sameContactShadows(painted, [], 1, 1), false);
  assert.equal(sameContactShadows(painted, [[100.1, 50, 20, 15, .28]], 1, 1), false);
  assert.equal(sameContactShadows(painted, [[100, 50, 20, 15, .16]], 1, 1), false);
});

test('a rotated contact shadow checks both axes in the texture grid', () => {
  const dot = [100, 50, 20, 15, .28, Math.PI / 2];
  assert.equal(sameContactShadows([dot], [[100, 50, 20.25, 15, .28, dot[5]]], 1, .4), false);
  assert.equal(sameContactShadows([dot], [[100, 50, 20, 15.25, .28, dot[5]]], 1, .4), true);
});
