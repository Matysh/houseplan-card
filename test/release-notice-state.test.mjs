import test from 'node:test';
import assert from 'node:assert/strict';
import { ReleaseNotice } from '../test-build/release-notice-state.js';

const notice = { version: '2.3.0', showWhatsNew: true, ru: 'Анонс', en: 'Notes', actions: [] };
const settle = () => new Promise(resolve => setImmediate(resolve));

function fixture() {
  const calls = [];
  let receiveClaim = () => {};
  const request = async operation => {
    calls.push(operation);
    if (operation === 'get') return notice;
    if (operation === 'claim') return new Promise(resolve => { receiveClaim = resolve; });
    return true;
  };
  const ctx = { authority: {}, version: notice.version, mode: 'view', canEdit: true, autoReady: true, request };
  let context = ctx;
  const controller = new ReleaseNotice(() => context, () => controller.sync());
  return {
    ctx, request, calls, controller, receiveClaim: () => receiveClaim(true),
    leave: () => { context = null; controller.sync(); },
    restore: () => { context = ctx; controller.sync(); },
  };
}

test('a dialog and a reconnect defer the claimed release notice without consuming it twice', async () => {
  const { ctx, request, calls, controller, receiveClaim } = fixture();
  controller.sync();
  await settle();
  assert.deepEqual(calls, ['get', 'claim']);
  ctx.autoReady = false;
  receiveClaim();
  await settle();
  assert.equal(controller.visible, null, 'the other dialog still owns the surface');
  ctx.request = undefined;
  controller.sync();
  assert.equal(controller.available, true, 'a brief transport loss retains the approved text and reserved display');
  ctx.request = request;
  controller.sync();
  assert.equal(controller.visible, null, 'reconnection does not dismiss the other dialog');
  ctx.autoReady = true;
  controller.sync();
  assert.deepEqual(controller.visible, notice);
  ctx.request = undefined;
  ctx.autoReady = false;
  controller.sync();
  assert.deepEqual(controller.visible, notice, 'an already visible card survives the loss');
  ctx.request = request;
  ctx.autoReady = true;
  controller.sync();
  assert.deepEqual(calls, ['get', 'claim']);
  assert.ok(controller.dismiss());
  controller.sync();
  assert.equal(controller.visible, null);
});

test('manual reading consumes a pending display, and leaving the page retires the session', async () => {
  const { ctx, calls, controller, receiveClaim, leave, restore } = fixture();
  controller.sync();
  await settle();
  ctx.autoReady = false;
  receiveClaim();
  await settle();
  assert.ok(controller.open());
  assert.ok(controller.dismiss());
  ctx.autoReady = true;
  controller.sync();
  assert.equal(controller.visible, null);
  assert.deepEqual(calls, ['get', 'claim', 'seen']);
  leave();
  assert.equal(controller.available, false);
  assert.equal(controller.open(), false);
  restore();
  await settle();
  assert.equal(calls.filter(operation => operation === 'get').length, 2);
  assert.equal(controller.visible, null);
});

test('a failed read retries once the same authority reconnects', async () => {
  const { ctx, request, calls, controller, receiveClaim } = fixture();
  let failures = 0;
  ctx.request = async () => { failures++; throw Error('connection lost'); };
  controller.sync();
  await settle();
  controller.sync();
  assert.equal(failures, 1, 'rendering does not retry the failed call');
  ctx.request = undefined;
  controller.sync();
  ctx.request = request;
  controller.sync();
  await settle();
  assert.deepEqual(calls, ['get', 'claim']);
  assert.ok(controller.available);
  receiveClaim();
  await settle();
  assert.deepEqual(controller.visible, notice);
});
