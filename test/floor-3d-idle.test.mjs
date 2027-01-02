import test from 'node:test';
import assert from 'node:assert/strict';
import { Floor3dIdle } from '../test-build/floor-3d-idle.js';

function setup() {
  let now = 0, id = 0, visible = true, settled = true, active = true;
  const jobs = new Map(), phases = [];
  const schedule = (fn, delay) => { jobs.set(++id, { fn, at: now + delay }); return id; };
  const cancel = id => { jobs.delete(id); };
  const runner = new Floor3dIdle({
    performance: { now: () => now },
    setTimeout: schedule,
    clearTimeout: cancel,
    requestIdleCallback: fn => schedule(() => fn({ timeRemaining: () => 8 }), 10),
    cancelIdleCallback: cancel,
  });
  return {
    runner, phases,
    hide(value) { visible = !value; },
    ready(value) { settled = value; },
    active(value) { active = value; },
    start(key, midway) {
      runner.update(key, () => active, () => settled, () => visible, async (gate, current) => {
        phases.push([key, 'start', now]);
        await midway?.();
        await gate();
        if (current()) phases.push([key, 'done', now]);
      });
    },
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        const job = [...jobs.entries()].filter(([, value]) => value.at <= end)
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (!job) break;
        jobs.delete(job[0]);
        now = job[1].at;
        job[1].fn();
        for (let turn = 0; turn < 4; turn++) await Promise.resolve();
      }
      now = end;
    },
  };
}

test('#2160 floor preparation waits for five seconds of quiet after the actual ready frame', async () => {
  const { phases, start, ready, advance } = setup();
  ready(false);
  start('ground');
  await advance(12000);
  assert.deepEqual(phases, []);
  ready(true);
  await advance(4950);
  assert.deepEqual(phases, []);
  await advance(350);
  assert.deepEqual(phases.map(phase => phase.slice(0, 2)), [['ground', 'start'], ['ground', 'done']]);
  assert.ok(phases[0][2] >= 17000);
});

test('#2160 edits and floor changes retire pending work and input/hidden state pauses remaining slices', async () => {
  const { phases, runner, start, advance, hide } = setup();
  start('ground', () => { runner.input(); hide(true); });
  await advance(5300);
  assert.equal(phases.length, 1);
  await advance(2000);
  assert.equal(phases.length, 1);
  runner.input();
  hide(false);
  await advance(1500);
  assert.equal(phases.length, 1);
  start('upper');
  await advance(6900);
  assert.deepEqual(phases.map(phase => phase.slice(0, 2)), [['ground', 'start'], ['upper', 'start'], ['upper', 'done']]);
  assert.ok(phases[1][2] >= 12300);
});


test('#2160 cancelling an in-flight floor on opening an editor allows the same floor to prepare on return', async () => {
  const { phases, runner, start, advance } = setup();
  start('ground', () => runner.cancel());
  await advance(5300);
  assert.deepEqual(phases.map(p => p[1]), ['start']);
  start('ground');
  await advance(5400);
  assert.deepEqual(phases.map(p => p[1]), ['start', 'start', 'done']);
  start('ground');
  await advance(5400);
  assert.equal(phases.length, 3, 'a successful job is not repeated for the same selection');
});

test('#2162 a failed preparation is not repeated for the same floor and configuration', async () => {
  const { phases, start, advance } = setup();
  const fail = () => { throw new Error('model missing'); };
  start('ground|1', fail);
  await advance(5400);
  for (let render = 0; render < 20; render++) { start('ground|1', fail); await advance(6000); }
  assert.equal(phases.length, 1);
  start('ground|2');
  await advance(5400);
  assert.deepEqual(phases.map(phase => phase.slice(0, 2)),
    [['ground|1', 'start'], ['ground|2', 'start'], ['ground|2', 'done']], 'a new configuration is a new attempt');
});

test('#2160 a retired input record can be replaced without changing floor or epoch', async () => {
  const { phases, active, start, advance } = setup();
  start('ground');
  await advance(3000);
  active(false);
  await advance(300);
  active(true);
  start('ground');
  await advance(4800);
  assert.deepEqual(phases, []);
  await advance(400);
  assert.deepEqual(phases.map(p => p[1]), ['start', 'done']);
});
