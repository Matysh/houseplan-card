import assert from 'node:assert/strict';
import test from 'node:test';
import { adoptDecorAssets, decorAssetIds } from '../test-build/decor-assets.js';
import { savedSpaceDialogDraft, spaceDialogSettings } from '../test-build/editors/space-dialog-draft.js';
import { spaceDialogDraftKey } from '../test-build/editors/space-form-state.js';
import { backgroundAssetId, backgroundClock, spaceBackgroundOf } from '../test-build/space-background.js';

const id = char => char.repeat(64);
const slots = { all: id('a'), day: id('b'), dusk: id('c'), night: id('d'), dawn: id('e') };

test('#1745 each light phase selects its own slot; single and off do not depend on phases', () => {
  for (const phase of ['day', 'dusk', 'night', 'dawn']) {
    assert.equal(backgroundAssetId(spaceBackgroundOf({ mode: 'single', ...slots }), phase), slots.all);
    assert.equal(backgroundAssetId(spaceBackgroundOf({ mode: 'phases', ...slots }), phase), slots[phase]);
    assert.equal(backgroundAssetId(spaceBackgroundOf({ mode: 'off', ...slots }), phase), undefined);
  }
  assert.equal(backgroundAssetId(spaceBackgroundOf({ mode: 'phases', all: slots.all, day: 'wrong' }), 'day'), undefined);
  assert.equal(backgroundAssetId(spaceBackgroundOf({ mode: 'unexpected', ...slots }), 'day'), undefined);
});

test('#1745 static fallback clock updates the photo only on phase changes', () => {
  const background = spaceBackgroundOf({ mode: 'phases', ...slots });
  const from = (hour, minute) => new Date(2026, 11, 9, hour, minute);
  const day = backgroundClock([null, ''], background, {}, from(12, 0));
  const later = backgroundClock([null, ''], background, {}, from(12, 30));
  const night = backgroundClock([null, ''], background, {}, from(1, 0));
  assert.deepEqual([day[0].source, day[1], later[1], night[1]],
    ['clock', 'background:day', 'background:day', 'background:night']);
  assert.strictEqual(backgroundClock(day, background, {}, from(1, 0)), day);
  assert.deepEqual(backgroundClock([null, ''], { mode: 'single', ...slots }, {}, from(1, 0)), [null, '']);
});

test('#1745 signed asset enumeration retains all inactive references and deduplicates decor', () => {
  assert.deepEqual(decorAssetIds({ spaces: [{
    settings: { background_images: { mode: 'off', ...slots, other: id('f') } },
    decor: [{ kind: 'image', asset_id: slots.day }],
  }] }), Object.values(slots));
  assert.deepEqual(decorAssetIds({ spaces: [{
    settings: { background_images: { mode: 'off', ...slots } },
    decor: [{ kind: 'image', asset_id: slots.day }],
  }] }, false), [slots.day]);
  assert.equal(adoptDecorAssets({ assets: [null, undefined, { asset_id: slots.day, mime: 'model/gltf-binary',
    name: 'model', bytes: 42, width: 10, height: 10, url: `/api/houseplan/content/assets/_/${slots.day}.glb` }] }).size, 0);
});

test('#1745 save writes retained digest references, never its local draft File', () => {
  const ordinary = { id: 'f1', title: 'Ground floor', settings: {} };
  assert.equal(Object.hasOwn(spaceDialogSettings(savedSpaceDialogDraft(ordinary, false)), 'background_images'), false);
  const previous = { unrelated: 42, background_images: { mode: 'phases', ...slots } };
  const draft = savedSpaceDialogDraft({ ...ordinary, settings: previous }, false);
  const file = new File(['#abc'], 'pick.svg', { type: 'image/svg+xml', lastModified: 1 });
  const next = { ...draft, backgroundImages: { ...draft.backgroundImages, mode: 'off' },
    backgroundUploads: { day: file } };
  const settings = spaceDialogSettings(next, previous);
  assert.deepEqual(settings.background_images, { mode: 'off', ...slots });
  assert.equal(settings.unrelated, 42);
  assert.equal(JSON.stringify(settings).includes('pick.svg'), false);
  assert.notEqual(spaceDialogDraftKey(next), spaceDialogDraftKey({ ...next, backgroundUploads: {} }));
});
