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
  const probe = new Plan3dShaderProbe(() => ready ? 0 : 1, time.clock);
  assert.equal(probe.cold, undefined);
  time.advance(16);
  ready = true;
  time.advance(16);
  assert.equal(await probe.settled, false);
  assert.equal(time.waiting, false);
});

test('a link still running after the limit is a cold browser', async () => {
  const time = clockwork();
  const probe = new Plan3dShaderProbe(() => 1, time.clock);
  for (let i = 0; i < 30; i++) time.advance(16);
  assert.equal(probe.cold, true);
  assert.equal(await probe.settled, true);
  assert.equal(time.waiting, false);
});

test('a page too busy to look does not turn a cached program into a cold one', async () => {
  const time = clockwork();
  let ready = false;
  const probe = new Plan3dShaderProbe(() => ready ? 0 : 1, time.clock);
  ready = true;
  time.advance(3_000);
  assert.equal(await probe.settled, false);
});

test('many cached programs may take longer together than one limit', async () => {
  const time = clockwork();
  let left = 30;
  const probe = new Plan3dShaderProbe(() => left, time.clock);
  while (left) { time.advance(40); left--; }
  time.advance(16);
  assert.equal(await probe.settled, false);
});

test('a partly filled cache is cold once the cached programs are in', async () => {
  const time = clockwork();
  let left = 10;
  const probe = new Plan3dShaderProbe(() => left, time.clock);
  while (left > 3) { time.advance(40); left--; }
  for (let i = 0; i < 30 && probe.cold === undefined; i++) time.advance(16);
  assert.equal(await probe.settled, true);
});
