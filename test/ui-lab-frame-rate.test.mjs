import test from 'node:test';
import assert from 'node:assert/strict';
import { FrameRateMeter, frameRateText, movingPaints } from '../demo/ui-lab/frame-rate.mjs';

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

test('#2171: a short movement after a short pause is measured without the pause', () => {
  const size = { width: 1600, height: 900, scale: 1 };
  for (const interval of [20, 100]) for (const pause of [500, 1000, 1500]) for (const phase of [0, 90, 180]) {
    const meter = new FrameRateMeter(), resume = 1500 + pause;
    // Paints: 1.5 s of movement, a pause, then 700 ms of movement.
    const times = [];
    for (let t = 0; t <= 1500; t += interval) times.push(t);
    for (let t = resume; t <= resume + 700; t += interval) times.push(t);
    let value, fresh;
    for (let now = phase; now <= resume + 1500; now += 250) {
      const done = times.filter(t => t <= now);
      value = meter.sample({ frames: done.length, at: done.at(-1), ...size }, now);
      if (now > resume && value.moving) fresh = value;
    }
    const label = `${interval} ms, pause ${pause}, phase ${phase}`;
    assert.ok(fresh, `${label}: the second movement is measured`);
    assert.ok(Math.abs(value.fps - 1000 / interval) < 1000 / interval * .1, `${label}: ${value.fps}`);
    assert.equal(value.moving, false);
  }
});

test('#2171: a rate is never averaged over two rasters or shown before a restarted output is measured', () => {
  const meter = new FrameRateMeter(), state = { now: 0, frames: 0 }, small = { width: 800, height: 450, scale: .5 };
  move(meter, state, 50, 1000);
  let value = move(meter, state, 20, 1000, small);
  assert.ok(Math.abs(value.fps - 50) < 2, String(value.fps));
  assert.equal(value.width, 800);
  assert.equal(meter.sample(undefined, state.now), undefined);
  value = meter.sample({ frames: 1, at: state.now, ...small }, state.now + 1);
  assert.equal(value.moving, false, 'the old rate is not the current one');
});

test('#2171: an animation is shown only when the camera has long been still', () => {
  const camera = { frames: 5, at: 1000, scale: .5 }, animation = { frames: 9, at: 1500, scale: 1 };
  assert.equal(movingPaints({ motion: camera, animation }).kind, 'camera');
  assert.equal(movingPaints({ motion: camera, animation: { ...animation, at: 3500 } }).kind, 'animation');
  assert.equal(movingPaints({ animation }).kind, 'animation');
  assert.equal(movingPaints({}), undefined);
  assert.equal(movingPaints(undefined), undefined);
});

test('#2171: a click or a gesture shorter than a poll is never joined with the next movement', () => {
  const size = { width: 1600, height: 900, scale: 1 };
  const play = (movements, phase) => {
    const meter = new FrameRateMeter(), paints = [], values = [];
    for (const [series, [from, duration]] of movements.entries())
      for (let at = from; at <= from + duration; at += 20) paints.push({ series, at });
    const end = paints.at(-1).at + 3000;
    for (let now = phase; now <= end; now += 250) {
      const done = paints.filter(paint => paint.at <= now);
      if (done.length) values.push(meter.sample({ frames: done.length, ...done.at(-1), ...size }, now));
    }
    return values.at(-1);
  };
  for (const phase of [0, 60, 120, 180, 240]) {
    for (const first of [0, 100, 200]) for (const pause of [500, 1000, 1500]) {
      const value = play([[100, first], [100 + first + pause, 700]], phase);
      assert.ok(Math.abs(value.fps - 50) < 5, `first ${first}, pause ${pause}, phase ${phase}: ${value.fps}`);
    }
    const clicks = [[0, 0], [1000, 0], [1900, 0]];
    assert.equal(play(clicks, phase), undefined, 'single paints have no rate');
    const kept = play([[0, 1000], [2000, 0], [3000, 0]], phase);
    assert.ok(Math.abs(kept.fps - 50) < 5, `phase ${phase}: the last measured rate stays, ${kept.fps}`);
  }
});
