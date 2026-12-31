import test from 'node:test';
import assert from 'node:assert/strict';
import { StartupStatusMotion } from '../test-build/startup-status.js';

function pill() {
  const spin = { animationName: 'hp-ui-spin', startTime: null, finish: () => assert.fail('the icon keeps turning') };
  const appear = { animationName: 'hp-ui-appear', startTime: null, finished: 0, finish() { this.finished++; } };
  return { spin, appear, getAnimations: () => [appear, spin] };
}

test('#2136 one wait keeps its motion across replaced elements', async () => {
  let now = 1000;
  const status = new StartupStatusMotion(() => now);
  const first = pill(), second = pill(), third = pill(), later = pill();
  assert.equal(status.visible, false);
  status.track(first); await Promise.resolve();
  assert.equal(status.visible, true);
  assert.equal(first.appear.finished, 0, 'the first pill slides in');
  assert.equal(first.spin.startTime, 0);

  status.track(undefined); status.track(second); await Promise.resolve();
  assert.equal(second.appear.finished, 1, 'a replacement does not slide in again');
  assert.equal(second.spin.startTime, first.spin.startTime, 'and keeps the same angle');

  status.track(third); await Promise.resolve();
  assert.equal(third.appear.finished, 1);

  status.track(undefined);
  assert.equal(status.visible, false);
  now += 5000;
  status.track(later); await Promise.resolve();
  assert.equal(later.appear.finished, 0, 'a new wait has its own entrance');
});

test('#2136 an element removed before its microtask is left alone', async () => {
  const status = new StartupStatusMotion(() => 0), gone = pill();
  status.track(gone); status.track(undefined); await Promise.resolve();
  assert.equal(gone.spin.startTime, null);
});
