import assert from 'node:assert/strict';
import test from 'node:test';
import { subscribeHouseplanEvent } from '../test-build/houseplan-event-sync.js';

const EVENT = 'houseplan_layout_updated';
const settle = () => new Promise(resolve => setImmediate(resolve));
function socket() {
  const listeners = { ready: new Set(), disconnected: new Set() };
  const s = { registered: true, generic: [], own: [], released: [], listeners,
    fire: type => { for (const listener of [...listeners[type]]) listener(); } };
  s.connection = {
    addEventListener: (type, listener) => listeners[type].add(listener),
    removeEventListener: (type, listener) => listeners[type].delete(listener),
    subscribeEvents: async (receive, event) => { s.generic.push(event); s.receive = receive; return () => s.released.push('generic'); },
    subscribeMessage: async (receive, command, options) => {
      s.own.push([command, options]);
      if (!s.registered) throw Object.assign(new Error('Unknown command.'), { code: 'unknown_command' });
      const id = s.own.length; s.receive = receive;
      return async () => { s.released.push(id); throw new Error('socket is closing'); };
    },
  };
  return s;
}

test('#2009 administrators and hosts without a user keep the HA event bus', async () => {
  for (const user of [{ is_admin: true }, {}, undefined]) {
    const s = socket(), frames = [];
    const stop = await subscribeHouseplanEvent({ connection: s.connection, user }, value => frames.push(value), EVENT);
    s.receive({ data: { rev: 2 } }); stop();
    assert.deepEqual([s.generic, s.own, frames, s.released], [[EVENT], [], [{ data: { rev: 2 } }], ['generic']]);
  }
});
test('#2009 other users listen through the integration and never ask HA for a refused event', async () => {
  const s = socket(), frames = [];
  const source = { connection: s.connection, user: { is_admin: false } };
  const stop = await subscribeHouseplanEvent(source, value => frames.push(value), EVENT);
  assert.deepEqual(s.own, [[{ type: 'houseplan/events/subscribe', event: EVENT }, { resubscribe: false }]]);
  s.receive({ data: { rev: 2 } }); stop(); stop(); s.receive({ data: { rev: 3 } });
  await settle();
  assert.deepEqual([frames, s.released], [[{ data: { rev: 2 } }], [1]]);
  s.registered = false;
  await assert.rejects(subscribeHouseplanEvent(source, () => {}, EVENT), /Unknown command/);
  assert.deepEqual(s.generic, []);
  assert.deepEqual([s.listeners.ready.size, s.listeners.disconnected.size], [0, 0]);
});
test('#2009 an HA restart retries until the integration is back, then asks for a fresh read once', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const s = socket(), frames = [];
  const stop = await subscribeHouseplanEvent({ connection: s.connection, user: { is_admin: false } }, value => frames.push(value), EVENT);
  const old = s.receive;
  s.fire('disconnected'); s.registered = false; s.fire('ready'); await settle();
  t.mock.timers.tick(1_000); await settle();
  assert.equal(s.own.length, 3); assert.deepEqual(frames, []);
  s.registered = true; t.mock.timers.tick(2_000); await settle();
  assert.equal(s.own.length, 4); assert.deepEqual(frames, [{ data: {} }]);
  old({ data: { rev: 9 } }); s.receive({ data: { rev: 10 } });
  assert.deepEqual(frames.at(-1), { data: { rev: 10 } }); assert.equal(frames.length, 2);
  s.registered = false; s.fire('disconnected'); s.fire('ready'); await settle(); stop();
  t.mock.timers.tick(60_000); await settle();
  assert.equal(s.own.length, 5, 'a released subscription stops retrying'); assert.equal(frames.length, 2);
});
test('#2009 a subscription confirmed after its socket was lost is released, not adopted', async () => {
  const s = socket(), frames = []; let confirm;
  const own = s.connection.subscribeMessage;
  s.connection.subscribeMessage = (receive, ...rest) => { s.connection.subscribeMessage = own; s.receive = receive;
    return new Promise(resolve => { confirm = () => resolve(() => s.released.push('late')); }); };
  const pending = subscribeHouseplanEvent({ connection: s.connection, user: { is_admin: false } }, value => frames.push(value), EVENT);
  const late = s.receive; s.fire('disconnected'); s.fire('ready'); confirm();
  const stop = await pending; await settle();
  late({ data: { rev: 1 } });
  assert.deepEqual([s.released, frames], [['late'], [{ data: {} }]]); stop();
});
