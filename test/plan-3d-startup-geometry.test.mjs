import assert from 'node:assert/strict';
import test from 'node:test';
import { Plan3dStartupGeometry } from '../test-build/plan-3d-startup-geometry.js';

function harness() {
  const frames = new Map(), timers = new Map();
  let id = 0, hidden = false;
  const add = (queue, call) => (queue.set(++id, call), id);
  const flush = queue => {
    const batch = [...queue.values()];
    queue.clear();
    for (const call of batch) call();
  };
  const start = new Plan3dStartupGeometry({
    requestAnimationFrame: call => add(frames, call), cancelAnimationFrame: id => frames.delete(id),
    setTimeout: call => add(timers, call), clearTimeout: id => timers.delete(id),
  }, () => hidden);
  return {
    start,
    frame: () => flush(frames),
    task: () => flush(timers),
    queues: () => [frames.size, timers.size],
    visible: value => { hidden = !value; start.visibilityChanged(); },
  };
}

test('heavy first geometry waits through paint and consumes only the latest request', () => {
  const {start, frame, task, queues} = harness();
  const seen = [];
  start.submit(() => seen.push('obsolete'));
  start.submit(() => seen.push('also obsolete'));
  assert.deepEqual(queues(), [1, 0]);
  frame();
  assert.deepEqual(seen, [], 'geometry must not block the animation frame itself');
  start.submit(() => seen.push('current'));
  assert.deepEqual(queues(), [0, 1]);
  task();
  frame();
  assert.deepEqual(seen, ['current']);
  assert.deepEqual(queues(), [0, 0]);
});

test('hidden time does not run first geometry, and visibility uses the newest request', () => {
  const {start, frame, task, queues, visible} = harness();
  const seen = [];
  start.submit(() => seen.push('old'));
  frame();
  visible(false);
  start.submit(() => seen.push('visible'));
  assert.deepEqual(queues(), [0, 0]);
  task();
  visible(true);
  frame();
  task();
  assert.deepEqual(seen, ['visible']);
});

test('a retired host does not run its queued first geometry or replay it on resume', () => {
  const {start, frame, task, queues, visible} = harness();
  start.submit(() => assert.fail('retired geometry must not publish'));
  frame();
  start.cancel();
  task();
  visible(false);
  visible(true);
  assert.deepEqual(queues(), [0, 0]);
});
