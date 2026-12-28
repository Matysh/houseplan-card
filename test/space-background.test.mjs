import assert from 'node:assert/strict';
import test from 'node:test';
import { adoptDecorAssets, decorAssetIds } from '../test-build/decor-assets.js';
import { copySpaceBackground, copySpaceLighting, newSpaceDialogDraft, savedSpaceDialogDraft, spaceDialogSettings } from '../test-build/editors/space-dialog-draft.js';
import { spaceDialogDraftKey } from '../test-build/editors/space-form-state.js';
import { backgroundAssetId, backgroundClock, spaceBackgroundOf } from '../test-build/space-background.js';

const id = char => char.repeat(64);
const slots = { all: id('a'), dawn: id('e'), day: id('b'), dusk: id('c'), night: id('d') };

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
  assert.equal(Object.hasOwn(spaceDialogSettings(savedSpaceDialogDraft(ordinary)), 'background_images'), false);
  const previous = { unrelated: 42, background_images: { mode: 'phases', ...slots } };
  const draft = savedSpaceDialogDraft({ ...ordinary, settings: previous });
  const file = new File(['#abc'], 'pick.svg', { type: 'image/svg+xml', lastModified: 1 });
  const next = { ...draft, bgMode: 'static',
    backgroundUploads: { day: file } };
  const settings = spaceDialogSettings(next, previous);
  assert.deepEqual(settings.background_images, { mode: 'off', ...slots });
  assert.equal(settings.unrelated, 42);
  assert.equal(JSON.stringify(settings).includes('pick.svg'), false);
  assert.equal(spaceDialogDraftKey(next), spaceDialogDraftKey({ ...next, backgroundUploads: {} }));
  assert.notEqual(spaceDialogDraftKey(draft), spaceDialogDraftKey({ ...draft, backgroundUploads: { day: file } }));
});

test('The four background choices round-trip independently of lighting and retain saved slots', () => {
  const draft = newSpaceDialogDraft('Ground floor');
  assert.equal(draft.bgMode, 'daynight');
  const space = { id: 'a', title: draft.title };
  for (const [bgMode, mode, base] of [['single', 'single', 'static'], ['static', 'off', 'static'],
    ['phases', 'phases', 'daynight'], ['daynight', 'off', 'daynight']]) {
    const settings = spaceDialogSettings({ ...draft, bgMode, bgColor: '#112233', backgroundImages: slots,
      timeLighting3d: false, moon: true, sunRays: true });
    assert.equal(settings.bg_mode, base);
    assert.deepEqual(settings.background_images, { mode, ...slots });
    const reopened = savedSpaceDialogDraft({ ...space, settings });
    assert.equal(reopened.bgMode, bgMode);
    assert.equal(reopened.bgColor, '#112233');
    assert.deepEqual(reopened.backgroundImages, slots);
    assert.deepEqual([reopened.timeLighting3d, reopened.moon, reopened.sunRays], [false, true, true]);
  }
});

test('The background source and copy status do not dirty a space, and copying affects only background fields', () => {
  const dst = { ...newSpaceDialogDraft('Target'), northDeg: 33, moon: true, sunRays: true,
    backgroundPicker: { slot: 'all' }, backgroundUploads: { all: new File(['old'], 'old.png') } };
  const draft = { ...dst, backgroundCopyFrom: 'source', backgroundCopyResult: 'same' };
  assert.equal(spaceDialogDraftKey(draft), spaceDialogDraftKey(dst));
  for (const [mode, base, expected] of [['single', 'static', 'single'], ['phases', 'daynight', 'phases'],
    ['off', 'daynight', 'daynight'], ['off', 'static', 'static']]) {
    const source = { bg_mode: base, bg_color: '#082547', background_images: { mode, ...slots },
      north_deg: 127, moon: false, sun_rays: false, wall_section_height_cm: 250 };
    const next = copySpaceBackground(draft, source);
    assert.deepEqual(next, { ...draft, bgMode: expected, bgColor: '#082547', backgroundImages: slots,
      backgroundPicker: undefined, backgroundUploads: undefined });
    assert.deepEqual(copySpaceBackground(next, source), next);
    next.backgroundImages.day = id('f');
    assert.equal(source.background_images.day, slots.day);
  }
});

test('Copy an inherited color without overwriting an explicit space override', () => {
  const global = { bg_color: '#112233', bg_mode: 'static' };
  const draft = newSpaceDialogDraft('Target');
  const copied = copySpaceBackground(draft, {}, global);
  assert.equal(copied.bgColor, '#112233');
  assert.equal(copied.bgMode, 'static');
  const own = copySpaceBackground(draft, { bg_color: '#112244', bg_mode: 'daynight' }, global);
  assert.equal(own.bgColor, '#112244');
  assert.equal(own.bgMode, 'daynight');
});

test('Unrelated edits and copies preserve the base behind older background images', () => {
  for (const [mode, base, images] of [['phases', 'static', { night: slots.night }], ['single', 'daynight', { all: slots.all }]]) {
    const saved = { bg_mode: base, bg_color: '#123456', background_images: { mode, ...images } };
    const source = savedSpaceDialogDraft({ id: 'a', title: 'Source', settings: saved });
    const target = newSpaceDialogDraft('Target');
    for (const draft of [source, copySpaceBackground(target, saved)]) {
      const result = spaceDialogSettings({ ...draft, showNames: !draft.showNames });
      assert.equal(result.bg_mode, base);
      assert.equal(result.bg_color, saved.bg_color);
      assert.deepEqual(result.background_images, saved.background_images);
    }
    const normal = copySpaceBackground(source, { background_images: { mode: 'phases', night: slots.night }, bg_mode: 'daynight' });
    assert.equal(spaceDialogSettings(normal).bg_mode, 'daynight');
  }
});

test('#2036 ambient presets survive saving, lighting copy and mode switches, and reset independently', () => {
  const floor = settings => savedSpaceDialogDraft({ id:'lab', title:'Lab', settings });
  const initial = floor({ time_lighting_3d:false });
  assert.equal(initial.constantLight3d, 'day');
  assert.equal(floor({constant_light_3d:'invalid'}).constantLight3d, 'day');
  for (const preset of ['night', 'twilight']) {
    const changed = { ...initial, constantLight3d:preset };
    assert.notEqual(spaceDialogDraftKey(initial), spaceDialogDraftKey(changed));
    const saved = spaceDialogSettings(changed);
    const copy = copySpaceLighting(newSpaceDialogDraft('Other'), saved);
    assert.equal(copy.constantLight3d, preset);
    assert.equal(copy.timeLighting3d, false);
    assert.equal(floor(spaceDialogSettings({...copy,timeLighting3d:true})).constantLight3d, preset);
    assert.equal(copySpaceBackground(copy).constantLight3d, preset);
    assert.equal(copySpaceLighting(copy).constantLight3d, 'day');
    assert.equal(spaceDialogSettings(initial, saved).constant_light_3d, undefined);
  }
});

test('Section resets are independent, keep room colours and clear pending uploads or invalid input', () => {
  const original = savedSpaceDialogDraft({ id: 'floor', title: 'Floor', settings: {
    bg_mode: 'static', bg_color: '#123456', background_images: { mode: 'phases', night: slots.night },
    north_deg: 157, sun_rays: true, moon: true, glow_radius_cm: 250, time_lighting_3d: false,
    fill_colors: { glow_light: { c: '#123456', a: 1 }, light_on: { c: '#123123', a: 0.4 } },
  } });
  const reset = copySpaceLighting({ ...original, northBadInput: true, glowRadiusInput: '-1' });
  const fresh = newSpaceDialogDraft('Floor');
  for (const k of ['northDeg', 'northBadInput', 'sunRays', 'moon', 'glowRadiusCm', 'glowRadiusInput', 'timeLighting3d'])
    assert.equal(reset[k], fresh[k]);
  assert.deepEqual(reset.lightColors.glow_light, fresh.lightColors.glow_light);
  assert.deepEqual(reset.lightColors.light_on, original.lightColors.light_on);
  assert.equal(spaceDialogSettings(reset).bg_mode, 'static');
  const bg = copySpaceBackground({ ...original, backgroundUploads: { day: new File(['x'], 'day.png') } });
  assert.equal(bg.backgroundUploads, undefined);
  assert.equal(bg.bgColor, null);
  assert.equal(spaceDialogSettings(bg).bg_mode, 'daynight');
  assert.equal(spaceDialogSettings(bg).background_images, undefined);
  assert.equal(bg.northDeg, 157);
  assert.deepEqual(bg.lightColors, original.lightColors);
});
