import test from 'node:test';
import assert from 'node:assert/strict';
import { HaPlanHost, haPlanHost } from '../test-build/ha-plan-host.js';
import { hostAuthorityKey, once } from '../test-build/plan-host.js';
import { ConfigWriteContext, captureWriteAuthority } from '../test-build/config-write-context.js';

const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const source = (extra = {}) => ({ user: { id: 'a', is_admin: true }, states: {}, callWS: async () => ({}), ...extra });
const command = { type: 'houseplan/config/get' };

test('#1435 a present HA snapshot can paint passive information without transport', async () => {
  const host=new HaPlanHost({user:{id:'a',is_admin:true},language:'en',states:{}});
  assert.equal(host.environment.ready,true);
  assert.equal(host.environment.connected,false);
  assert.equal(host.environment.permissions.read,false);
  assert.equal(host.environment.presentation.language,'en');
  await assert.rejects(host.request(command),{code:'not_ready'});
  host.update(undefined);assert.equal(host.environment.ready,false);
  host.update({language:'ru'});assert.equal(host.environment.ready,true);
  assert.equal(host.environment.connected,false);
});

test('#1433 service adapter preserves the three-argument HA call unless a target is supplied', async () => {
  const calls=[],raw=source({callService(...args){assert.equal(this,raw);calls.push(args);return Promise.resolve('ok');}});
  const host=new HaPlanHost(raw),data={entity_id:'light.ceiling'},target={area_id:'kitchen'};
  assert.equal(await host.deviceServices.call('light','turn_on',data),'ok');
  await host.deviceServices.call('light','turn_off',data,target);
  assert.deepEqual(calls,[['light','turn_on',data],['light','turn_off',data,target]]);
});

test('#1392 opaque authority keeps original transport/user identity and multi-card reuse', () => {
  const connection = {}, fallback = {};
  assert.equal(hostAuthorityKey(connection, 'a', fallback), hostAuthorityKey(connection, 'a', {}));
  assert.notEqual(hostAuthorityKey(connection, 'a', fallback), hostAuthorityKey(connection, 'b', fallback));
  const callWS = async () => ({});
  assert.equal(new HaPlanHost(source({ callWS })).authorityKey, new HaPlanHost(source({ callWS })).authorityKey);
});

test('#1392 ordinary ticks retain write authority and lend state/registry rows', async () => {
  const pending = deferred(), callWS = () => pending.promise, states = {};
  const host = new HaPlanHost(source({ callWS, states }));
  const key = host.authorityKey, write = host.writeAuthorityRevision, revision = host.environmentRevision;
  const response = host.request(command);
  host.update(source({ callWS, states }));
  assert.equal(host.authorityKey, key);
  assert.equal(host.writeAuthorityRevision, write);
  assert.ok(host.environmentRevision > revision);
  assert.equal(host.environment.states, states);
  assert.equal(host.environment.registry.authoritative, false);
  pending.resolve({ config: {} });
  assert.deepEqual(await response, { config: {} });
});

test('#1392 a temporary missing HA snapshot suspends dispatch without inventing a foreign authority', async () => {
  const input = source({ connection: {} }), host = new HaPlanHost(input);
  const key = host.authorityKey, revision = host.writeAuthorityRevision;
  host.update(undefined);
  assert.equal(host.environment.ready, false);
  assert.equal(host.environment.connected, false);
  assert.equal(host.authorityKey, key);
  assert.equal(host.writeAuthorityRevision, revision);
  await assert.rejects(host.request(command), { code: 'not_ready' });
  host.update(input);
  assert.equal(host.environment.ready, true);
  assert.equal(host.authorityKey, key);
  assert.equal(host.writeAuthorityRevision, revision);
  await host.request(command);
  host.update(null);
  host.update(source({ connection: input.connection, user: { id: 'other', is_admin: true } }));
  assert.notEqual(host.authorityKey, key);
  assert.ok(host.writeAuthorityRevision > revision);
});

test('#1392 permission and telemetry publications do not invent another HA input frame', () => {
  const input = source(), host = new HaPlanHost(input);
  const key = host.environment.inputKey, revision = host.environmentRevision;
  host.setServerWrite(false);
  host.invalidateData();
  assert.equal(host.environment.inputKey, key);
  assert.ok(host.environmentRevision > revision);
  host.update(input);
  assert.equal(host.environment.inputKey, key, 'the same reused HA object stays one input');
  host.update({ ...input });
  assert.notEqual(host.environment.inputKey, key, 'a new HA snapshot is consumed once');
});

for (const kind of ['connection', 'user', 'permissions']) test(`#1392 ${kind} A→B→A cannot revive an awaited response`, async () => {
  const pending = deferred(), a = {}, b = {}, raw = source({ connection: a, callWS: () => pending.promise });
  const host = new HaPlanHost(raw), result = host.request(command), initial = host.authorityKey;
  if (kind === 'connection') raw.connection = b;
  if (kind === 'user') raw.user.id = 'b';
  if (kind === 'permissions') raw.user.is_admin = false;
  host.update(raw);
  if (kind === 'connection') raw.connection = a;
  if (kind === 'user') raw.user.id = 'a';
  if (kind === 'permissions') raw.user.is_admin = true;
  host.update(raw);
  assert.equal(host.authorityKey, initial);
  pending.resolve({ config: {} });
  await assert.rejects(result, { code: 'context-changed' });
});

test('#1392 presentation bridge has only four read-only fields, never auth or transport', () => {
  const raw = source({ language: 'en', auth: { data: { access_token: 'private-fixture' } }, connection: {},
    localize(key) { assert.equal(this, raw); return key; } });
  const host = new HaPlanHost(raw), bridge = host.environment.presentation;
  assert.deepEqual(Object.keys(bridge).sort(), ['language', 'locale', 'localize', 'themes']);
  for (const key of ['states', 'user', 'connection', 'callWS', 'callService', 'fetchWithAuth', 'auth']) assert.equal(key in bridge, false);
  assert.equal(Object.isFrozen(bridge), true);
  assert.equal(bridge.localize('key'), 'key');
  assert.ok(!JSON.stringify(host.environment).includes('private-fixture'));
});

test('#1392 environment leases are independent and idempotent for the same callback', () => {
  const raw = source(), host = new HaPlanHost(raw); let calls = 0;
  const receive = () => { calls++; }, one = host.subscribeEnvironment(receive), two = host.subscribeEnvironment(receive);
  host.update(raw); assert.equal(calls, 2);
  one(); one(); host.update(raw); assert.equal(calls, 3);
  two(); host.update(raw); assert.equal(calls, 3);
});

test('#1392 a same-connection reconnect is not a foreign authority, but offline dispatch is refused', async () => {
  let calls = 0; const connection = { connected: true }, raw = source({ connection, callWS: async () => { calls++; return {}; } });
  const host = new HaPlanHost(raw), key = host.authorityKey, revision = host.writeAuthorityRevision;
  connection.connected = false; host.update(raw);
  await assert.rejects(host.request(command), { code: 'not_ready' });
  connection.connected = true; host.update(raw);
  assert.equal(host.authorityKey, key); assert.equal(host.writeAuthorityRevision, revision);
  await host.request(command); assert.equal(calls, 1);
});

test('#1392 short detached transport events preserve recovery demand without detached reads', async () => {
  const connection = new EventTarget(); connection.connected = true;
  connection.subscribeEvents = async () => () => undefined;
  let requests = 0, deliveries = 0;
  const raw = source({ connection, devices: {}, entities: {}, areas: {}, callWS: async () => { requests++; return []; } });
  const host = new HaPlanHost(raw), key = host.authorityKey, write = host.writeAuthorityRevision;
  const release = host.subscribeEnvironment(() => { deliveries++; });
  await new Promise(resolve => setTimeout(resolve, 0));
  release(); const before = requests, previousDeliveries = deliveries, previous = host.environment.connectionRevision;
  connection.dispatchEvent(new Event('disconnected'));
  assert.equal(host.environment.connected, false);
  connection.dispatchEvent(new Event('ready'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(host.environment.connected, true);
  assert.ok(host.environment.connectionRevision > previous);
  assert.equal(requests, before); assert.equal(deliveries, previousDeliveries);
  assert.equal(host.authorityKey, key); assert.equal(host.writeAuthorityRevision, write);
  const again = host.subscribeEnvironment(() => { deliveries++; });
  for (let attempt = 0; requests <= before && attempt < 50; attempt++)
    await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(requests > before);
  again(); host.update(null); // Immediately retire this test's private grace timer/listeners.
});

test('#1392 an obsolete asynchronous subscription is released and cannot deliver A→B→A data', async () => {
  const pending = deferred(); let forward, removes = 0, deliveries = 0;
  const connection = { subscribeEvents(receive) { forward = receive; return pending.promise; } };
  const raw = source({ connection }), host = new HaPlanHost(raw);
  const result = host.subscribe('houseplan_layout_updated', () => { deliveries++; });
  raw.connection = {}; host.update(raw); raw.connection = connection; host.update(raw);
  forward({ data: { rev: 3 } }); assert.equal(deliveries, 0);
  pending.resolve(() => { removes++; });
  await assert.rejects(result, { code: 'context-changed' });
  assert.equal(removes, 1);
});

test('#1392 an adopted subscription disposer retires callbacks exactly once', async () => {
  let forward, removes = 0, deliveries = 0;
  const connection = { subscribeEvents: async receive => { forward = receive; return () => { removes++; }; } };
  const host = new HaPlanHost(source({ connection }));
  const release = await host.subscribe('houseplan_layout_updated', () => { deliveries++; });
  forward({ data: {} }); release(); release(); forward({ data: {} });
  assert.equal(removes, 1); assert.equal(deliveries, 1);
});

test('#1392 authenticated JSON keeps HA receiver and structured HTTP errors', async () => {
  const raw = source({ async fetchWithAuth(path, init) {
    assert.equal(this, raw); assert.equal(path, '/api/houseplan/structural/upload');
    assert.equal(JSON.parse(init.body).type, command.type);
    return new Response('not JSON', { status: 413 });
  } });
  await assert.rejects(new HaPlanHost(raw).http.postJson('/api/houseplan/structural/upload', command), { code: 'too_large' });
});

test('#1392 JSON fallback stays authenticated callApi, not raw bearer fetch', async () => {
  const raw = source({ async callApi(method, path, value) {
    assert.equal(this, raw); assert.equal(method, 'POST');
    assert.equal(path, 'houseplan/structural/upload'); assert.deepEqual(value, command);
    return { token: 'fixture' };
  } });
  assert.deepEqual(await new HaPlanHost(raw).http.postJson('/api/houseplan/structural/upload', command), { token: 'fixture' });
  await assert.rejects(new HaPlanHost(source()).http.postJson('/api/houseplan/structural/upload', command), { code: 'upload_unavailable' });
});

test('#1392 file-upload bearer fallback is private and refuses foreign HTTP paths', async t => {
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (path, init) => {
    requests++; assert.equal(path, '/api/houseplan/upload');
    assert.equal(init.headers.get('authorization'), 'Bearer private-fixture');
    return new Response('{}');
  });
  const host = new HaPlanHost(source({ auth: { data: { access_token: 'private-fixture' } } }));
  await host.http.request('/api/houseplan/upload', { method: 'POST' });
  await assert.rejects(host.http.request('https://foreign.invalid/upload'), { code: 'invalid_payload' });
  await assert.rejects(host.http.request('/api/houseplan/../../auth'), { code: 'invalid_payload' });
  assert.equal(requests, 1);
});

test('#1392 callApi cancellation cannot yield a successful upload result', async () => {
  const pending = deferred(), controller = new AbortController(); let calls = 0;
  const host = new HaPlanHost(source({ callApi() { calls++; return pending.promise; } }));
  const result = host.http.postJson('/api/houseplan/structural/upload', command, controller.signal);
  controller.abort(); pending.resolve({ token: 'fixture' });
  await assert.rejects(result, { name: 'AbortError' });
  await assert.rejects(host.http.postJson('/api/houseplan/structural/upload', command, controller.signal), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('#1392 compatibility lookups synchronize changed state without duplicate no-op ticks', () => {
  const raw = source(), host = haPlanHost(raw), revision = host.environmentRevision;
  assert.equal(haPlanHost(raw), host); assert.equal(host.environmentRevision, revision);
  raw.states = { 'light.fixture': { state: 'on', attributes: {} } };
  assert.equal(haPlanHost(raw).environment.states, raw.states);
  assert.equal(host.environmentRevision, revision + 1);
});

test('#1392 once retires its lease even if transport cleanup throws', () => {
  let calls = 0; const release = once(() => { calls++; throw new Error('cleanup'); });
  assert.throws(release, /cleanup/); release(); assert.equal(calls, 1);
});

test('#1392 common write owner revokes role A→B→A but preserves ordinary ticks and reconnect bookkeeping', () => {
  const raw = source({ connection: { connected: true } }), port = new HaPlanHost(raw);
  const context = new ConfigWriteContext(), provider = { planHost: port };
  context.observe(port); const claim = context.claim(), current = captureWriteAuthority(provider);
  port.update({ ...raw, states: {} }); context.observe(port);
  assert.equal(context.current(claim, port), true); assert.equal(current(), true);
  raw.connection.connected = false; port.update(raw); context.observe(port);
  assert.equal(context.owns(claim), true); assert.equal(current(), true);
  raw.connection.connected = true; raw.user.is_admin = false; port.update(raw); context.observe(port);
  raw.user.is_admin = true; port.update(raw); context.observe(port);
  assert.equal(context.current(claim, port), false); assert.equal(current(), false);
});

test('#1392 cached server permission is invalidated when HA admin rights change', () => {
  const raw = source(), port = new HaPlanHost(raw);
  port.setServerWrite(true); assert.equal(port.environment.permissions.write, true);
  raw.user.is_admin = false; port.update(raw);
  assert.equal(port.environment.permissions.write, false);
  port.setServerWrite(true); // An explicitly permitted non-admin writer remains supported.
  port.update({ ...raw, states: {} });
  assert.equal(port.environment.permissions.write, true);
});

test('#1392 smart-home metadata invalidates View without renewing write authority', () => {
  const raw = source({ services: { light: {} }, config: { time_zone: 'UTC' } }), port = new HaPlanHost(raw);
  const key = port.authorityKey, write = port.writeAuthorityRevision, before = port.environment.smartHomeRevision;
  port.update({ ...raw, states: {} });
  assert.equal(port.environment.smartHomeRevision, before);
  port.update({ ...raw, services: { switch: {} } });
  assert.ok(port.environment.smartHomeRevision > before);
  assert.equal(port.authorityKey, key); assert.equal(port.writeAuthorityRevision, write);
});

test('#1392 an ignored HTTP abort retains the late Response for domain-owned token cleanup', async () => {
  const pending = deferred(), controller = new AbortController();
  const port = new HaPlanHost(source({ fetchWithAuth: () => pending.promise }));
  const reply = port.http.request('/api/houseplan/backup/import/preview', { signal: controller.signal });
  controller.abort(); pending.resolve(Response.json({ token: 'late-opaque-fixture' }));
  assert.deepEqual(await (await reply).json(), { token: 'late-opaque-fixture' });
  await assert.rejects(port.http.request('/api/houseplan/upload', { signal: controller.signal }), { name: 'AbortError' });
});

test('#1858 HA authoring requires a current raw coordinate pair independently of editor chrome', async () => {
  const commands = [];
  const listeners = new Map();
  const connection = {
    addEventListener(name, callback) { listeners.set(name, callback); },
    removeEventListener(name) { listeners.delete(name); },
  };
  const lastWrite = deferred();
  const raw = source({ connection, callWS: async message => {
    commands.push(message.type);
    return message.type === 'houseplan/layout/set' ? lastWrite.promise : {};
  } });
  const host = new HaPlanHost(raw, true);
  const release = host.subscribeEnvironment(() => {});
  const configSet = { type: 'houseplan/config/set' };
  const current = { coordinate_api: 1, config: { spaces: [{ coordinate_version: 1 }] } };
  const layoutSet = { type: 'houseplan/layout/set' };

  try {
    await assert.rejects(host.request(configSet), { code: 'context-changed' });
    host.acceptCoordinateEvidence(current, false);
    await assert.rejects(host.request(configSet), { code: 'context-changed' });
    for (const invalid of [
      { config: current.config },
      { coordinate_api: 2, config: current.config },
      { coordinate_api: 1, config: { spaces: [{ cell_cm: 1 }] } },
      { coordinate_api: 1, config: { spaces: [{ coordinate_version: 1 }, {}] } },
      { coordinate_api: 1, config: { spaces: [{ coordinate_version: 1, cell_cm: 5 }] } },
    ]) {
      host.acceptCoordinateEvidence(invalid, true);
      await assert.rejects(host.request(configSet), { code: 'context-changed' });
      await assert.rejects(host.http.postJson('/api/houseplan/structural/upload', configSet), { code: 'context-changed' });
    }
    assert.deepEqual(commands, []);

    host.acceptCoordinateEvidence({ ...current, config: { spaces: [] } }, true);
    await host.request(configSet);
    host.acceptCoordinateEvidence(current, true);
    const oldReply = assert.rejects(host.request(layoutSet), { code: 'context-changed' });
    // The HA websocket library may send ready on the same connection object.
    listeners.get('ready')();
    await assert.rejects(host.request(configSet), { code: 'context-changed' });
    host.acceptCoordinateEvidence(current, true);
    lastWrite.resolve({});
    await oldReply;

    host.setServerWrite(false);
    await assert.rejects(host.request(configSet), { code: 'unauthorized' });
    await host.request({ type: 'houseplan/config/get' });
    await host.request({ type: 'houseplan/virtual_light/toggle' });
    assert.deepEqual(commands, [configSet.type, layoutSet.type, 'houseplan/config/get', 'houseplan/virtual_light/toggle']);
  } finally { release(); }
});
