import assert from 'node:assert/strict';
import test from 'node:test';
import { Plan3dFirstFrameShaders } from '../test-build/plan-3d-first-frame-shaders.js';

const deferred = () => Promise.withResolvers();

test('only the latest complete frame may paint after its own links have finished', async () => {
  const gate = new Plan3dFirstFrameShaders();
  const interim = { complete: false }, old = { complete: true }, next = { complete: true };
  const draft = deferred(), retired = deferred(), current = deferred();
  const unexpected = () => assert.fail('must not start an extra compilation');
  let wakes = 0;
  const wake = () => wakes++;

  assert.equal(gate.wait(interim, () => draft.promise, wake), true);
  assert.equal(gate.wait(interim, unexpected, wake), true);
  assert.equal(gate.wait(old, () => retired.promise, wake), true, 'a complete frame does not queue behind a hidden one');
  draft.resolve(); await draft.promise;
  assert.equal(wakes, 0, 'superseded links wake nobody');
  assert.equal(gate.wait(interim, unexpected, wake), true, 'the hidden interim frame never has to paint');
  assert.equal(gate.wait(next, unexpected, wake), true, 'superseding while pending does not pile up work');
  retired.resolve(); await retired.promise;
  assert.equal(gate.wait(next, () => current.promise, wake), true, 'retired links do not certify new materials');
  current.resolve(); await current.promise;
  assert.equal(gate.wait(next, unexpected, wake), false);
  assert.equal(wakes, 2);
});

test('losing a context invalidates pending work even when its frame is reused', async () => {
  const gate = new Plan3dFirstFrameShaders();
  const frame = {}, lost = deferred(), restored = deferred();
  let wakes = 0;
  const wake = () => wakes++;
  assert.equal(gate.wait(frame, () => lost.promise, wake), true);
  gate.reset();
  assert.equal(gate.wait(frame, () => restored.promise, wake), true);
  lost.resolve(); await lost.promise;
  assert.equal(wakes, 0);
  assert.equal(gate.wait(frame, () => assert.fail('still linking'), wake), true);
  restored.resolve(); await restored.promise;
  assert.equal(gate.wait(frame, () => assert.fail('already linked'), wake), false);
  assert.equal(wakes, 1);
});

test('unsupported or failed parallel preparation preserves the ordinary draw', async () => {
  const gate = new Plan3dFirstFrameShaders();
  const frame = {}, wake = () => assert.fail('unsupported devices do not schedule an async wake');
  assert.equal(gate.wait(frame, () => undefined, wake), false);
  assert.equal(gate.wait({}, () => assert.fail('already on the native path'), wake), false);
  gate.reset();
  const rejected = deferred();
  let woke = false;
  assert.equal(gate.wait(frame, () => rejected.promise, () => { woke = true; }), true);
  rejected.reject(new Error('compile'));
  await rejected.promise.catch(() => {});
  assert.equal(woke, true);
  assert.equal(gate.wait(frame, () => assert.fail('ordinary draw owns diagnostics'), wake), false);
});
