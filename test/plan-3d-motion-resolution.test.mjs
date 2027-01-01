import test from 'node:test';
import assert from 'node:assert/strict';
import { Plan3dMotionResolution } from '../test-build/plan-3d-motion-resolution.js';

function setup() {
  const quality = new Plan3dMotionResolution();
  let time = 0;
  quality.painted(0);
  return {
    quality,
    run(fps, n) {
      for (let i = 0; i < n; i++) quality.painted(time += 1000 / fps);
      return quality.scale;
    },
    pause(ms) { quality.painted(time += ms); },
  };
}

test('#2160 beneficial raster reduction is retained, 55–57 FPS holds it and 58–60 FPS recovers', () => {
  for (const recovery of [58, 60]) {
    const { run } = setup();
    assert.equal(run(55, 24), 1);
    assert.equal(run(35, 6), .70);
    assert.equal(run(57, 138), .70);
    assert.equal(run(recovery, 64), .75);
    assert.equal(run(recovery, 660), 1);
  }
});

test('#2160 a trial rolls back once and waits three seconds before another increase', () => {
  const { run } = setup();
  assert.equal(run(35, 6), .70);
  assert.equal(run(57, 38), .70);
  assert.equal(run(60, 64), .75);
  assert.equal(run(45, 10), .70);
  assert.equal(run(60, 160), .70);
  assert.equal(run(60, 31), .75);
});

test('#2160 capped displays and CPU-limited paints discard an unproductive decrease', () => {
  for (const limit of [30, 43, 50]) {
    const { run } = setup();
    assert.ok(run(limit, 6) < 1);
    assert.equal(run(limit, 36), 1);
    assert.equal(run(limit, 45), 1);
  }
});

test('#2160 outliers and pauses do not degrade quality, minimum is 50% and rest resets it', () => {
  const { quality, run, pause } = setup();
  run(60, 5);
  pause(82);
  assert.equal(quality.scale, 1);
  for (let i = 0; i < 10; i++) { run(20, 1); pause(250); }
  assert.equal(quality.scale, 1);
  assert.equal(run(9, 6), .5);
  assert.equal(run(32, 24), .5);
  quality.reset();
  assert.equal(quality.scale, 1);
});

test('#2160 consecutive quarter-second paints make a probe, an isolated pause does not', () => {
  const { run } = setup();
  assert.equal(run(4, 3), .5);
  assert.equal(run(8, 12), .5, 'keep the lower raster when slow hardware renders it faster');
});

test('#2160 a cadence with no buffer-size gain remembers its retry delay across gestures', () => {
  const { quality, run } = setup();
  assert.ok(run(30, 6) < 1);
  assert.equal(run(30, 24), 1);
  quality.reset();
  assert.equal(run(30, 45), 1);
  assert.ok(run(30, 58) < 1);
});
