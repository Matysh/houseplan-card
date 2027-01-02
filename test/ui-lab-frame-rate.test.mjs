import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameRateMeter, frameRateText } from '../demo/ui-lab/frame-rate.mjs';

/** Polls every 250 ms while paints follow `interval`, as the lab does. */
function move(meter, state, interval, duration, size = { width: 1600, height: 900, scale: 1 }) {
  let value;
  const from = state.now;
  for (let t = from; t < from + duration; t += 250) {
    const frames = Math.floor((t - from) / interval);
    state.now = t;
    value = meter.sample({ frames: state.frames + frames + 1, at: from + frames * interval, ...size }, t);
  }
  state.frames += Math.floor((state.now - from) / interval) + 1;
  state.at = from + Math.floor((state.now - from) / interval) * interval;
  return value;
}

test('#2171: the lab rate follows paints, not polls, on fast and very slow GPUs', () => {
  for (const interval of [1000 / 60, 40, 700]) {
    const value = move(new FrameRateMeter(), { now: 100, frames: 0 }, interval, 5000);
    assert.ok(Math.abs(value.fps - 1000 / interval) < 1000 / interval * .03, `${interval}: ${value.fps}`);
    assert.equal(value.moving, true);
  }
});

test('#2171: a stop keeps the last value and its raster; the next movement ignores the pause', () => {
  const meter = new FrameRateMeter(), state = { now: 0, frames: 0 }, small = { width: 800, height: 450, scale: .5 };
  move(meter, state, 20, 2000, small);
  const still = { frames: state.frames, at: state.at, ...small };
  let value;
  for (let t = state.now; t < state.now + 10_000; t += 250) value = meter.sample(still, t);
  assert.equal(value.moving, false);
  assert.ok(Math.abs(value.fps - 50) < 2);
  assert.match(frameRateText(value), /^3D 50 к\/с · 800×450 \(50 %\) · последнее$/);
  state.now += 10_000;
  value = move(meter, state, 40, 2000);
  assert.ok(Math.abs(value.fps - 25) < 1, String(value.fps));
  assert.match(frameRateText(value), /^3D 25 к\/с · 1600×900$/);
});

test('#2171: no movement gives no rate, and a replaced 3D output starts again', () => {
  const meter = new FrameRateMeter();
  assert.equal(meter.sample(undefined, 0), undefined);
  assert.equal(meter.sample({ frames: 1, at: 0, width: 1, height: 1, scale: 1 }, 10), undefined);
  move(meter, { now: 1000, frames: 50 }, 20, 1000);
  const value = move(meter, { now: 2000, frames: 0 }, 50, 1500);
  assert.ok(Math.abs(value.fps - 20) < 1, String(value.fps));
});
