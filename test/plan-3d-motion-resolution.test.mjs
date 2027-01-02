import test from 'node:test';
import assert from 'node:assert/strict';
import { Plan3dMotionResolution } from '../test-build/plan-3d-motion-resolution.js';

function setup() {
  const quality = new Plan3dMotionResolution();
  let time = 0;
  const gesture = (fps, frames = 60) => {
    const scales = [];
    quality.move();
    quality.painted(time += 5000);
    scales.push(quality.scale);
    for (let i = 0; i < frames; i++) {
      quality.move();
      // A number, or the cadence that the current buffer gives.
      quality.painted(time += 1000 / (typeof fps === 'function' ? fps(quality.scale) : fps));
      if (quality.scale !== scales.at(-1)) scales.push(quality.scale);
    }
    quality.rest(time);
    return scales;
  };
  return { quality, gesture, wait: ms => { time += ms; } };
}
// A fill-bound GPU with a display that caps the cadence.
const gpu = (full, display = 60) => scale => Math.min(display, full / scale ** 2);

test('#2170 a slow gesture changes the buffer once, and the next one starts with the result', () => {
  const { gesture } = setup();
  assert.deepEqual(gesture(gpu(33)), [1, .75]);
  for (let i = 0; i < 2; i++) assert.deepEqual(gesture(gpu(33)), [.75]);
});

test('#2170 a reduction skips the sizes that cost more than they save', () => {
  const { gesture } = setup();
  assert.deepEqual(gesture(gpu(42)), [1, .75]);
  const seen = new Set(Array.from({ length: 30 }, () => gesture(gpu(42))).flat());
  assert.deepEqual([...seen].sort(), [.75, 1]);
});

test('#2170 the buffer never changes more than once in any gesture and keeps its floor', () => {
  for (const full of [4, 9, 18, 28, 40, 46, 52, 70]) for (const display of [30, 50, 60, 120]) {
    const { gesture, quality } = setup();
    for (let i = 0; i < 12; i++) {
      const scales = gesture(gpu(full, display), 90);
      assert.ok(scales.length <= 2, `${full}/${display}: ${scales}`);
      assert.ok(scales.length < 2 || scales[1] < scales[0], 'only a reduction is allowed inside a gesture');
      assert.ok(scales.every(scale => scale >= quality.minimum && scale <= 1));
    }
  }
});

test('#2170 a picture at the wanted cadence stays full', () => {
  for (const fps of [48, 50, 60, 120]) assert.deepEqual(setup().gesture(fps, 200), [1]);
});

test('#2170 the buffer grows back between gestures and a failed increase waits longer each time', () => {
  const { gesture } = setup();
  assert.deepEqual(gesture(gpu(20)), [1, .7]);
  // The lights went off: every gesture starts sharper than the last one.
  const starts = Array.from({ length: 8 }, () => gesture(60)[0]);
  assert.equal(starts.at(-1), 1);
  assert.ok(starts.every((scale, i) => !i || scale >= starts[i - 1]));

  const capped = setup();
  // .7 runs at the display cadence and .75 is already too slow.
  const edge = scale => scale <= .7 ? 60 : 22.5 / scale ** 2;
  assert.deepEqual(capped.gesture(edge), [1, .7]);
  let failures = 0;
  for (let i = 0; i < 40; i++) if (capped.gesture(edge).length > 1) failures++;
  assert.ok(failures <= 5, `a visible change in ${failures} of 40 gestures`);
});

test('#2170 a scale that only just fits is not tried larger again and again', () => {
  const { gesture } = setup();
  assert.deepEqual(gesture(gpu(25)), [1, .7]);
  for (let i = 0; i < 40; i++) assert.deepEqual(gesture(52), [.7]);
});

test('#2170 a slow display or CPU returns to the full picture and is not tried again for a minute', () => {
  for (const limit of [30, 43]) {
    const { gesture, quality, wait } = setup();
    assert.equal(gesture(limit).length, 2);
    for (let i = 0; i < 6; i++) assert.deepEqual(gesture(limit), [1]);
    wait(60_000);
    assert.equal(gesture(limit).length, 2);
    assert.equal(quality.scale < 1, true);
  }
});

test('#2170 pauses and single slow frames are not a slow GPU, a run of long frames is', () => {
  const { quality, gesture } = setup();
  let frame = 0;
  assert.deepEqual(gesture(() => ++frame % 9 === 0 ? 4 : 60, 90), [1]);
  frame = 0;
  assert.deepEqual(gesture(() => ++frame % 6 === 0 ? 20 : 60, 90), [1]);
  assert.deepEqual(gesture(4, 8), [1, .7]);
  quality.forget();
  assert.deepEqual(gesture(60), [1], 'another canvas size starts over');
});

test('#2170 a canvas resized in the middle of a gesture starts the next one afresh', () => {
  const quality = new Plan3dMotionResolution();
  let now = 0;
  const frames = count => { for (let i = 0; i < count; i++) quality.painted(now += 60); };
  quality.move(); frames(12);
  assert.equal(quality.scale, .7);
  quality.forget();
  assert.equal(quality.scale, .7, 'the gesture in progress keeps its raster');
  quality.rest(now);
  quality.move();
  assert.equal(quality.scale, 1);
});
