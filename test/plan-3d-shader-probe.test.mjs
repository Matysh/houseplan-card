import assert from 'node:assert/strict';
import test from 'node:test';
import { Plan3dShaderProbe } from '../test-build/plan-3d-shader-probe.js';

function clockwork() {
  let time = 0, next;
  return {
    clock: { now: () => time, setTimeout: callback => { next = callback; } },
    advance(ms) { time += ms; const run = next; next = undefined; run?.(); },
    get waiting() { return !!next; },
  };
}

test('a link that finishes quickly keeps the exact first frame', async () => {
  const time = clockwork();
  let ready = false;
  const probe = new Plan3dShaderProbe(() => ready, time.clock);
  assert.equal(probe.cold, undefined);
  time.advance(16);
  ready = true;
  time.advance(16);
  assert.equal(await probe.settled, false);
  assert.equal(time.waiting, false);
});

test('a link still running after the limit is a cold browser', async () => {
  const time = clockwork();
  const probe = new Plan3dShaderProbe(() => false, time.clock);
  for (let i = 0; i < 30; i++) time.advance(16);
  assert.equal(probe.cold, true);
  assert.equal(await probe.settled, true);
  assert.equal(time.waiting, false);
});

test('a page too busy to look does not turn a cached program into a cold one', async () => {
  const time = clockwork();
  let ready = false;
  const probe = new Plan3dShaderProbe(() => ready, time.clock);
  ready = true;
  time.advance(3_000);
  assert.equal(await probe.settled, false);
});
