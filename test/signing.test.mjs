import test from 'node:test';
import assert from 'node:assert/strict';
import { ContentSigner, SIGN_INFLIGHT_MS, SIGN_BACKOFF_MIN_MS } from '../test-build/signing.js';
import { SIGN_TTL_MS, SIGN_REFRESH_MS } from '../test-build/logic.js';
import { HaPlanHost } from '../test-build/ha-plan-host.js';

const URL_A = '/api/houseplan/content/plans/_/f1.tok.svg';
const URL_B = '/api/houseplan/content/files/m1/manual.pdf';
const tick = () => new Promise((r) => setTimeout(r, 45)); // > the 30 ms batch timer

test('#1392 the shared signer partitions users but reuses the same connection/user across cards', async () => {
  const connection = {}, calls = [];
  const transport = id => new HaPlanHost({ connection, user: { id },
    callWS: async message => { calls.push([id, message.paths]); return { urls: { [URL_A]: `${URL_A}?fixture=${id}` } }; } });
  const a = transport('a'), b = transport('b'), sibling = transport('a');
  const first = new ContentSigner(() => {}), second = new ContentSigner(() => {});
  first.display(a, URL_A); await tick();
  assert.equal(second.display(sibling, URL_A), `${URL_A}?fixture=a`);
  assert.equal(calls.length, 1);
  assert.equal(second.display(b, URL_A), ''); await tick();
  assert.equal(second.display(b, URL_A), `${URL_A}?fixture=b`);
  assert.equal(calls.length, 2);
  first.dispose(); second.dispose();
});

/** hass whose sign call is resolved/rejected by hand. */
function makeHass() {
  const calls = [];
  const hass = {
    callWS(m) {
      let settle;
      const p = new Promise((res, rej) => { settle = { res, rej }; });
      calls.push({ paths: m.paths, ...settle });
      return p;
    },
  };
  return { hass, calls };
}

function signer(now = () => Date.now()) {
  let updates = 0;
  const s = new ContentSigner(() => { updates++; }, now);
  return { s, updates: () => updates };
}

test('R4-2: renders during one unresolved request do not multiply it', async () => {
  const { hass, calls } = makeHass();
  const { s } = signer();
  for (let i = 0; i < 6; i++) assert.equal(s.display(hass, URL_A), '');
  await tick();
  assert.equal(calls.length, 1, 'one batched request');
  // more renders while it is still in flight
  for (let i = 0; i < 5; i++) s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 1, 'still one: the url is in flight');
  assert.deepEqual(s.inFlightUrls, [URL_A]);

  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=OK' } });
  await tick();
  assert.equal(s.display(hass, URL_A), URL_A + '?authSig=OK');
  assert.equal(calls.length, 1, 'a resolved signature starts no extra request');
  assert.deepEqual(s.inFlightUrls, []);
});

test('R4-2: a rejection frees the url but backs off before retrying', async () => {
  let t = 1_000_000;
  const { hass, calls } = makeHass();
  const { s } = signer(() => t);
  s.display(hass, URL_A);
  await tick();
  calls[0].rej(new Error('socket'));
  await tick();
  assert.deepEqual(s.inFlightUrls, [], 'released, not wedged');

  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 1, 'the very next render must not retry');

  t += SIGN_BACKOFF_MIN_MS + 1;
  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 2, 'retried once the backoff has passed');

  // the second failure waits longer than the first
  calls[1].rej(new Error('socket'));
  await tick();
  t += SIGN_BACKOFF_MIN_MS + 1;
  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 2, 'backoff doubled');
  t += SIGN_BACKOFF_MIN_MS * 2;
  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 3);

  calls[2].res({ urls: { [URL_A]: URL_A + '?authSig=OK' } });
  await tick();
  assert.equal(s.display(hass, URL_A), URL_A + '?authSig=OK');
});

test('R4-2: a request that never settles stops blocking after the timeout', async () => {
  let t = 1_000_000;
  const { hass, calls } = makeHass();
  const { s } = signer(() => t);
  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 1);

  t += SIGN_INFLIGHT_MS - 1;
  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 1, 'still presumed in flight');

  t += 2;
  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 2, 'presumed lost — asked again');

  // the FIRST promise finally answers: it must not resurrect a stale in-flight
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=LATE' } });
  await tick();
  assert.deepEqual(s.inFlightUrls, [URL_A], 'only the second attempt is in flight');
});

test('signatures age: fresh, aging, expired', async () => {
  let t = 1_000_000;
  const { hass, calls } = makeHass();
  const { s } = signer(() => t);
  s.display(hass, URL_A);
  await tick();
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=ONE' } });
  await tick();

  assert.equal(s.display(hass, URL_A), URL_A + '?authSig=ONE');
  assert.equal(calls.length, 1, 'a fresh signature asks for nothing');

  t += SIGN_REFRESH_MS + 1; // aging: keep rendering, fetch a replacement
  assert.equal(s.display(hass, URL_A), URL_A + '?authSig=ONE');
  await tick();
  assert.equal(calls.length, 2);

  t += SIGN_TTL_MS; // expired: rendering it would 401
  assert.equal(s.display(hass, URL_A), '');
  assert.equal(s.entries[URL_A], undefined, 'the dead entry is dropped');
});

test('a non-content url is passed straight through, nothing is signed', async () => {
  const { hass, calls } = makeHass();
  const { s } = signer();
  assert.equal(s.display(hass, '/local/plan.png'), '/local/plan.png');
  assert.equal(s.display(hass, ''), '');
  assert.equal(s.display(hass, null), '');
  await tick();
  assert.equal(calls.length, 0);
});

test('legacy urls are normalised before signing', async () => {
  const { hass, calls } = makeHass();
  const { s } = signer();
  s.display(hass, '/houseplan_files/plans/f1.svg');
  await tick();
  assert.deepEqual(calls[0].paths, ['/api/houseplan/content/plans/_/f1.svg']);
});

test('resign prunes to the referenced set and gives everything a fresh chance', async () => {
  let t = 1_000_000;
  const { hass, calls } = makeHass();
  const { s } = signer(() => t);
  s.display(hass, URL_A);
  s.display(hass, URL_B);
  await tick();
  calls[0].res({ urls: { [URL_A]: URL_A + '?s=1', [URL_B]: URL_B + '?s=1' } });
  await tick();
  assert.equal(Object.keys(s.entries).length, 2);

  s.resign(hass, new Set([URL_A]));
  await tick();
  assert.deepEqual(Object.keys(s.entries), [URL_A], 'the unreferenced url is dropped');
  assert.deepEqual(calls[1].paths, [URL_A]);
});

test('dispose(): a late answer warms the shared cache without rendering the old card', async () => {
  const { hass, calls } = makeHass();
  const { s, updates } = signer();
  s.display(hass, URL_A);
  await tick();
  s.dispose();
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=LATE' } });
  await tick();
  assert.equal(updates(), 0, 'no re-render after teardown');

  s.start(() => hass, () => new Set([URL_A]));
  assert.equal(s.display(hass, URL_A), URL_A + '?authSig=LATE');
  await tick();
  assert.equal(calls.length, 1, 'a reconnected card reuses the late shared result');
  assert.equal(updates(), 0);
  s.dispose();
});

test('two placements dedupe the same authority request and share readiness', async () => {
  const { hass, calls } = makeHass();
  const first = signer();
  const second = signer();
  first.s.display(hass, URL_A);
  second.s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 1);
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=SHARED' } });
  await tick();
  assert.equal(first.s.display(hass, URL_A), URL_A + '?authSig=SHARED');
  assert.equal(second.s.display(hass, URL_A), URL_A + '?authSig=SHARED');
  assert.equal(first.s.isReady(hass, URL_A), false, 'signed is not yet paintable');
  second.s.markLoaded(hass, URL_A);
  assert.equal(first.s.isReady(hass, URL_A), true, 'loaded state is authority-scoped');
});

test('prepareImage waits for a protected structural asset before adoption', async () => {
  const { hass, calls } = makeHass();
  const { s } = signer();
  const prepared = s.prepareImage(hass, URL_A);
  await tick();
  assert.equal(calls.length, 1);
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=PREPARED' } });
  assert.equal(await prepared, true);
  assert.equal(s.isReady(hass, URL_A), true);
});

test('R5-1: an empty but successful answer still backs off', async () => {
  let t = 1_000_000;
  const { hass, calls } = makeHass();
  const { s, updates } = signer(() => t);
  s.display(hass, URL_A);
  await tick();
  calls[0].res({ urls: {} }); // the backend skipped the path it could not sign
  await tick();
  assert.equal(updates(), 0, 'nothing was signed, so nothing to re-render for');

  for (let i = 0; i < 5; i++) { s.display(hass, URL_A); await tick(); }
  assert.equal(calls.length, 1, 'five renders, still one request');

  t += SIGN_BACKOFF_MIN_MS + 1;
  s.display(hass, URL_A);
  await tick();
  assert.equal(calls.length, 2, 'retried after the backoff');
});

test('R5-1: a partial answer backs off only the path that is missing', async () => {
  let t = 1_000_000;
  const { hass, calls } = makeHass();
  const { s } = signer(() => t);
  s.display(hass, URL_A);
  s.display(hass, URL_B);
  await tick();
  assert.deepEqual(calls[0].paths.sort(), [URL_B, URL_A].sort());

  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=OK' } }); // B was skipped
  await tick();
  assert.equal(s.display(hass, URL_A), URL_A + '?authSig=OK');
  assert.equal(s.display(hass, URL_B), '');
  await tick();
  assert.equal(calls.length, 1, 'the missing path is in backoff, not re-asked');

  t += SIGN_BACKOFF_MIN_MS + 1;
  s.display(hass, URL_A);
  s.display(hass, URL_B);
  await tick();
  assert.deepEqual(calls[1].paths, [URL_B], 'only the missing path is retried');

  calls[1].res({ urls: { [URL_B]: URL_B + '?authSig=OK' } });
  await tick();
  assert.equal(s.display(hass, URL_B), URL_B + '?authSig=OK');
  t += SIGN_BACKOFF_MIN_MS * 8;
  s.display(hass, URL_B);
  await tick();
  assert.equal(calls.length, 2, 'a success clears the backoff state, no stray retry');
});

test('R5-1: a key we never asked for is ignored', async () => {
  const { hass, calls } = makeHass();
  const { s } = signer();
  s.display(hass, URL_A);
  await tick();
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=OK', '/api/houseplan/content/files/x/evil.pdf': 'nope' } });
  await tick();
  assert.deepEqual(Object.keys(s.entries), [URL_A]);
});

test('#2164 a reconnect deduplicates fresh signing and rejects an old WebSocket answer', async () => {
  const connection = new EventTarget();
  connection.connected = true;
  const { hass, calls } = makeHass();
  const current = new HaPlanHost({ ...hass, connection });
  const other = new HaPlanHost({ ...hass, connection });
  const first = signer().s, second = signer().s;

  assert.equal(first.display(current, URL_A), '');
  await tick();
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=FIRST' } });
  await tick();
  assert.ok(first.display(current, URL_A).endsWith('FIRST'));
  second.display(other, URL_B);
  await tick();

  connection.connected = false;
  connection.dispatchEvent(new Event('disconnected'));
  assert.equal(first.display(current, URL_A), '');
  assert.equal(second.display(other, URL_B), '');
  await tick();
  assert.equal(calls.length, 2);

  connection.connected = true;
  connection.dispatchEvent(new Event('ready'));
  for (const [signer, host] of [[first, current], [second, other]]) {
    assert.equal(signer.display(host, URL_A), '');
    assert.equal(signer.display(host, URL_B), '');
  }
  await tick();
  assert.deepEqual(calls[2].paths.sort(), [URL_A, URL_B].sort());
  calls[1].res({ urls: { [URL_B]: URL_B + '?authSig=LATE' } });
  await tick();
  assert.deepEqual(first.inFlightUrls.sort(), [URL_A, URL_B].sort());
  assert.equal(first.display(current, URL_B), '');

  calls[2].res({ urls: { [URL_A]: URL_A + '?authSig=NEW', [URL_B]: URL_B + '?authSig=NEW' } });
  await tick();
  assert.ok(first.display(current, URL_B).endsWith('NEW'));
  assert.ok(second.display(other, URL_A).endsWith('NEW'));
  assert.equal(calls.length, 3);
  first.dispose(); second.dispose();
});

test('#2164 a queued batch cannot sign into an authority its adapter has left', async () => {
  const connection = {};
  const { hass, calls } = makeHass();
  const firstUser = { ...hass, connection, user: { id: 'first' } };
  const moving = new HaPlanHost(firstUser), sibling = new HaPlanHost(firstUser);
  const first = signer().s, second = signer().s;

  assert.equal(first.display(moving, URL_A), '');
  moving.update({ ...firstUser, user: { id: 'second' } });
  await tick();
  assert.equal(calls.length, 0, 'old queued authority never signs in the new user context');
  assert.equal(second.display(sibling, URL_A), '');
  await tick();
  assert.equal(calls.length, 1, 'the still-authorized placement may sign normally');
  calls[0].res({ urls: { [URL_A]: URL_A + '?authSig=FIRST' } });
  await tick();
  assert.ok(second.display(sibling, URL_A).endsWith('FIRST'));
  first.dispose(); second.dispose();
});

test('#2164 closed galleries return to the image budget without fetching displayed plan images again', () => {
  const { hass, calls } = makeHass();
  const { s } = signer();
  const limit = 64 * 1024 * 1024, size = 20 * 1024 * 1024;
  const paths = ['one', 'two', 'three', 'four'].map(name => '/api/houseplan/content/assets/_/' + name + '.png');
  s.start(() => hass, () => new Set([URL_A]));
  const releases = paths.map(path => s.previewImage(hass, path).retain());
  const state = s.shared;
  state.images.set(URL_A, { url: '/local/painted-plan.svg', bytes: size, aspect: 1 });
  for (const path of paths) state.images.set(path, { url: path + '?decoded', bytes: size, aspect: 1 });
  const bytes = () => [...state.images.values()].reduce((total, entry) => total + entry.bytes, 0);
  s.resign(hass, new Set([URL_A]));
  assert.ok(bytes() > limit, 'visible previews stay alive even when all would exceed the retained cache budget');
  assert.equal(state.previews.size, paths.length);

  for (const release of releases) release();
  assert.equal(state.previews.size, 0);
  assert.ok(bytes() <= limit, 'releasing preview leases immediately trims the cache');
  assert.equal(s.displayImage(hass, URL_A), '/local/painted-plan.svg');
  assert.equal(calls.length, 0, 'retained plan pixels do not require a replacement signature');
  s.dispose();
});

test('#2164 a manual retry clears a refused candidate after accepted-plan references are refreshed', () => {
  const { hass } = makeHass();
  const { s } = signer();
  s.start(() => hass, () => new Set([URL_A]));
  try {
    s.shared.failures.set(URL_B, { url: URL_B + '?authSig=403', terminal: true });
    s.resign(hass, new Set([URL_A]));
    assert.equal(s.imageRetryBlocked(hass, URL_B), true);
    s.retryImages(hass, URL_B);
    assert.equal(s.imageRetryBlocked(hass, URL_B), false);
  } finally { s.dispose(); }
});
