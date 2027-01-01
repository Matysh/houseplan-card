import assert from 'node:assert/strict';
import test from 'node:test';
import { keepModelPreviews, readModelPreviews } from '../test-build/model-preview-cache.js';

const PNG = 'data:image/png;base64,';
const canvas = name => ({ width: 4, height: 2, toDataURL: () => PNG + name });
const asset = (id = 'chair') => ({ record: { asset_id: id }, min: [0, 0, 0], size: [1, 1, 1] });

/** A browser with one Cache Storage and images that always decode. */
function browser(t, cache) {
  const saved = { caches: globalThis.caches, Image: globalThis.Image, document: globalThis.document, location: globalThis.location };
  const entries = new Map();
  Object.assign(globalThis, {
    location: { origin: 'https://home.test' },
    caches: { open: async () => cache ?? {
      match: async key => entries.has(key) ? new Response(entries.get(key)) : undefined,
      put: async (key, response) => { entries.set(key, await response.text()); },
      keys: async () => [...entries.keys()],
      delete: async key => entries.delete(key),
    } },
    Image: class { naturalWidth = 4; naturalHeight = 2; async decode() {} },
    document: { createElement: () => ({ getContext: () => ({ drawImage(image) { this.source = image.src; } }) }) },
  });
  t.after(() => Object.assign(globalThis, saved));
  return entries;
}

test('an uploaded model keeps its pictures between visits', async t => {
  const entries = browser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const drawn = { ...asset(), preview: PNG + 'p', topView: PNG + 't', shadowMask: canvas('s'), contactMask: canvas('c') };
  keepModelPreviews('home', drawn);
  assert.equal(entries.size, 0, 'nothing is encoded while the plan opens');
  t.mock.timers.tick(5_000);
  t.mock.timers.reset();
  while (!entries.size) await new Promise(setImmediate);

  const kept = await readModelPreviews('home', asset());
  assert.deepEqual([kept.preview, kept.topView], [PNG + 'p', PNG + 't']);
  assert.deepEqual([kept.shadowMask.width, kept.contactMask.height], [4, 2]);
  assert.equal(await readModelPreviews('home', asset('table')), undefined, 'another model');
  assert.equal(await readModelPreviews('other', asset()), undefined, 'another home');
});

test('a released, damaged or silent cache entry falls back to drawing', async t => {
  const entries = browser(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  keepModelPreviews('home', { ...asset(), preview: PNG, topView: PNG, shadowMask: { ...canvas('s'), width: 0 }, contactMask: canvas('c') });
  t.mock.timers.tick(5_000);
  t.mock.timers.reset();
  await new Promise(setImmediate);
  assert.equal(entries.size, 0, 'a disposed model stores nothing');

  browser(t, { match: async () => new Response('{"preview":"https://elsewhere.test/a.png"}') });
  assert.equal(await readModelPreviews('home', asset()), undefined);
  browser(t, { match: () => new Promise(() => {}) });
  assert.equal(await readModelPreviews('home', asset()), undefined, 'a stuck cache does not hold the model');
});
