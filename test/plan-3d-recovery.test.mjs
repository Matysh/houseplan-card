import assert from 'node:assert/strict';
import test from 'node:test';
import { Plan3dRestoreBudget, PLAN_3D_RESTORE_VISIBLE_MS } from '../test-build/plan-3d-recovery-budget.js';
import { takeDiscardedPanel } from '../test-build/plan-3d-discard.js';

function fakeClock() {
  let now = 0, next = 0;
  const tasks = new Map();
  return {
    now: () => now,
    setTimeout(fn, delay) { const id = ++next; tasks.set(id, [now + delay, fn]); return id; },
    clearTimeout(id) { tasks.delete(id); },
    advance(ms) {
      const end = now + ms;
      for (;;) {
        const task = [...tasks].sort(([, a], [, b]) => a[0] - b[0])[0];
        if (!task || task[1][0] > end) break;
        const [id, [when, fn]] = task;
        now = when; tasks.delete(id); fn();
      }
      now = end;
    },
    pending: () => tasks.size,
  };
}

test('#1609 one recovery spends visible time only, including repeated losses and visibility signals', () => {
  const clock = fakeClock();
  let calls = 0;
  const budget = new Plan3dRestoreBudget(clock, () => { calls++; });
  budget.begin(false);
  assert.equal(clock.pending(), 0);
  clock.advance(20000);
  budget.visibility(true);
  clock.advance(1700);
  budget.begin(true);
  budget.visibility(true);
  budget.visibility(false);
  assert.equal(clock.pending(), 0);
  clock.advance(40000);
  budget.begin(false);
  budget.visibility(true);
  clock.advance(PLAN_3D_RESTORE_VISIBLE_MS - 1701);
  assert.equal(calls, 0);
  clock.advance(1);
  assert.equal(calls, 1);
});

test('#1609 full paint or retirement cancels the old deadline', () => {
  const clock = fakeClock();
  let calls = 0;
  const budget = new Plan3dRestoreBudget(clock, () => { calls++; });
  budget.begin(true);
  clock.advance(3000);
  budget.finish();
  budget.begin(true);
  clock.advance(PLAN_3D_RESTORE_VISIBLE_MS - 1);
  assert.equal(calls, 0);
  clock.advance(1);
  assert.equal(calls, 1);
});

function documentAt(initial, current = initial, wasDiscarded = true) {
  return {
    wasDiscarded,
    defaultView: {
      location: { href: 'http://demo.local' + current },
      performance: { getEntriesByType: () => initial ? [{ name: 'http://demo.local' + initial }] : [] },
    },
  };
}

test('#1609 discard is a one-shot for the initial panel route, not for a HA SPA remount', () => {
  const document = documentAt('/houseplan?kiosk=1', '/houseplan?kiosk=1#space=f2');
  assert.equal(takeDiscardedPanel(document, '/houseplan'), true);
  assert.equal(takeDiscardedPanel(document, '/houseplan'), false);
  assert.equal(takeDiscardedPanel(documentAt('/lovelace', '/houseplan'), '/houseplan'), false);
  assert.equal(takeDiscardedPanel(documentAt('/', '/houseplan'), '/houseplan'), false);
  assert.equal(takeDiscardedPanel(documentAt('/houseplanner'), '/houseplan'), false);
  assert.equal(takeDiscardedPanel(documentAt('', '/houseplan'), '/houseplan'), false);
  assert.equal(takeDiscardedPanel(documentAt('/houseplan', '/houseplan', false), '/houseplan'), false);
});

test('#2027 a link can take longer than the ordinary first-frame wait', () => {
  const clock = fakeClock();
  let expired = 0;
  const budget = new Plan3dRestoreBudget(clock, () => expired++, 12_000, 30_000);
  budget.begin(true);
  clock.advance(3_000);
  budget.workInProgress(true);
  clock.advance(15_000);
  assert.equal(expired, 0, 'visible linking spends the shared work allowance first');
  budget.workInProgress(false);
  clock.advance(8_999);
  assert.equal(expired, 0, 'the remaining nine seconds resume once linking finishes');
  clock.advance(1);
  assert.equal(expired, 1);
});

test('#2027 the visible limit is shared by sync work and repeated GPU links, excluding hidden time', () => {
  const clock = fakeClock();
  let expired = 0;
  const budget = new Plan3dRestoreBudget(clock, () => expired++, 12_000, 30_000);
  budget.begin(true);
  clock.advance(5_000);
  budget.worked(5_000);
  budget.workInProgress(true);
  clock.advance(11_000);
  budget.visibility(false);
  clock.advance(60_000);
  assert.equal(expired, 0);
  budget.visibility(true);
  budget.workInProgress(false);
  clock.advance(2_000);
  budget.workInProgress(true);
  clock.advance(23_999);
  assert.equal(expired, 0);
  clock.advance(1);
  assert.equal(expired, 1, '12 seconds of wait plus 30 seconds of work is the hard visible limit');
  budget.workInProgress(false);
  assert.equal(clock.pending(), 0, 'a retired compilation cannot restart the timer');
  budget.begin(true);
  clock.advance(12_000);
  assert.equal(expired, 2, 'a new viewport budget starts as normal waiting');
});

test('#1973 the page\'s own work is given back once per wait and never without end', () => {
  const clock = fakeClock();
  let calls = 0;
  const budget = new Plan3dRestoreBudget(clock, () => { calls++; }, 12_000, 30_000);
  // A blocked page: time passes, but an overdue timer cannot run before the work is reported.
  const busy = ms => { const before = clock.now; clock.now = () => before() + ms; budget.worked(ms); };
  budget.begin(true);
  clock.advance(3_000);
  busy(21_000);
  assert.equal(calls, 0);
  clock.advance(8_999);
  assert.equal(calls, 0, 'nine of the twelve seconds were left after a frame of 21 seconds');
  clock.advance(1);
  assert.equal(calls, 1, 'waiting itself still ends');

  budget.begin(true);
  busy(25_000);
  busy(25_000);
  assert.equal(clock.pending(), 1);
  clock.advance(0);
  assert.equal(calls, 2, 'only 30 of the 50 seconds are given back');

  budget.begin(true);
  budget.finish();
  budget.worked(5_000);
  assert.equal(clock.pending(), 0, 'work after the end starts nothing');
  budget.begin(false);
  budget.worked(5_000);
  assert.equal(clock.pending(), 0, 'nor does it in a hidden tab');

  const plain = new Plan3dRestoreBudget(clock, () => { calls++; });
  plain.begin(true);
  clock.advance(3_000);
  plain.worked(3_000);
  clock.advance(1_000);
  assert.equal(calls, 3, 'an ordinary recovery keeps its four seconds');
});
