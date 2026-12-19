import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  createEmptySpaceConfig,
  initialSpaceDisplayDraft,
  switchSpacePlanSource,
  touchSpaceDisplay,
  applyRoomTempThresholdDraft,
  roomTempRangeFromDraft,
  roomTempThresholdDraft,
  roomTempThresholdInputValues,
  strictNumber,
} from '../test-build/space-dialog.js';

test('room temperature draft distinguishes inheritance, zero, reversal and invalid text (#487)', () => {
  assert.deepEqual(roomTempThresholdDraft('', '  '), { valid: true, min: null, max: null });
  assert.deepEqual(roomTempThresholdDraft('0', '25'), { valid: true, min: 0, max: 25 });
  assert.deepEqual(roomTempThresholdDraft('24,5', '18,5'), { valid: true, min: 18.5, max: 24.5 });
  assert.deepEqual(roomTempThresholdDraft('', '19'), { valid: true, min: null, max: 19 });
  assert.deepEqual(roomTempThresholdDraft('oops', '25'), { valid: false, min: null, max: 25 });
});

test('required dialog numbers preserve strict draft semantics (#614)', () => {
  assert.equal(strictNumber(''), null);
  assert.equal(strictNumber('  '), null);
  assert.equal(strictNumber('12px'), null);
  assert.equal(strictNumber('1,25'), 1.25);
  assert.equal(strictNumber('-0.5'), -0.5);
});

test('room temperature settings writer preserves unknown fields and removes only cleared sides (#487)', () => {
  const settings = { future: 'keep', temp_min: 18, temp_max: 24 };
  assert.equal(applyRoomTempThresholdDraft(settings, '', '0'), true);
  assert.deepEqual(settings, { future: 'keep', temp_max: 0 });
  assert.deepEqual(roomTempThresholdInputValues(settings), ['', '0']);
  assert.equal(applyRoomTempThresholdDraft(settings, 'bad', '25'), false);
  assert.deepEqual(settings, { future: 'keep', temp_max: 0 });
  assert.deepEqual(roomTempThresholdInputValues({ temp_min: Infinity, temp_max: '20' }), ['', '']);
});

test('room temperature preview uses valid drafts and falls back on invalid drafts (#487)', () => {
  const room = { settings: { temp_min: 18, temp_max: 22 } };
  assert.deepEqual(roomTempRangeFromDraft(20, 25, room, '19', '21', true), { min: 19, max: 21 });
  assert.deepEqual(roomTempRangeFromDraft(20, 25, room, 'bad', '21', true), { min: 18, max: 22 });
  assert.deepEqual(roomTempRangeFromDraft(20, 25, room, '', '19', true), { min: 19, max: 20 });
  assert.deepEqual(roomTempRangeFromDraft(20, 25, room, '19', '21', false), { min: 18, max: 22 });
});

test('a fresh space is a complete empty v8/v9 wall-model document (#324)', () => {
  assert.deepEqual(createEmptySpaceConfig('floor', 'Ground floor'), {
    id: 'floor',
    title: 'Ground floor',
    coordinate_version: 1, cell_cm: 1,
    plan_url: null,
    view_box: [0, 0, 1, 1],
    rooms: [],
    wall_segments: [],
    settings: { room_color: '#55606c', room_opacity: 0.55,
      name_color: { c: '#55606c', a: 0.8 }, wall_fill: { c: '#ffffff', a: 1 },
      fill_mode: 'custom', custom_fill: { c: '#607d8b', a: 0 } },
  });
});

test('fresh create projects honest File and Draw display defaults', () => {
  const file = initialSpaceDisplayDraft();
  assert.deepEqual(file, {
    source: 'file', showBorders: false, showNames: false, displayTouched: false,
  });

  const draw = switchSpacePlanSource(file, 'draw');
  assert.deepEqual(draw, {
    source: 'draw', showBorders: true, showNames: true, displayTouched: false,
  });
  assert.deepEqual(switchSpacePlanSource(draw, 'file'), file);
});

test('touching either display switch preserves the complete mixed pair', () => {
  const draw = switchSpacePlanSource(initialSpaceDisplayDraft(), 'draw');
  const mixed = touchSpaceDisplay(draw, 'showBorders', false);
  assert.deepEqual(mixed, {
    source: 'draw', showBorders: false, showNames: true, displayTouched: true,
  });
  assert.deepEqual(switchSpacePlanSource(mixed, 'file'), {
    ...mixed, source: 'file',
  });
  assert.deepEqual(switchSpacePlanSource(mixed, 'draw'), mixed);
});

test('every supported Draw pair remains exact after a touched source round-trip', () => {
  for (const [showBorders, showNames] of [
    [false, false], [true, false], [false, true],
  ]) {
    let draft = switchSpacePlanSource(initialSpaceDisplayDraft(), 'draw');
    draft = touchSpaceDisplay(draft, 'showBorders', showBorders);
    draft = touchSpaceDisplay(draft, 'showNames', showNames);
    const roundTrip = switchSpacePlanSource(switchSpacePlanSource(draft, 'file'), 'draw');
    assert.deepEqual(roundTrip, {
      source: 'draw', showBorders, showNames, displayTouched: true,
    });
  }
});

test('source and display transitions are immutable and preserve unrelated fields', () => {
  const draft = { ...initialSpaceDisplayDraft(), title: 'Ground', northDeg: 7.5 };
  const switched = switchSpacePlanSource(draft, 'draw');
  const touched = touchSpaceDisplay(switched, 'showNames', false);

  assert.notEqual(switched, draft);
  assert.notEqual(touched, switched);
  assert.deepEqual(draft, {
    source: 'file', showBorders: false, showNames: false, displayTouched: false,
    title: 'Ground', northDeg: 7.5,
  });
  assert.equal(touched.title, 'Ground');
  assert.equal(touched.northDeg, 7.5);
});

test('#456 Copy is an edit-settings action and is absent from onboarding', () => {
  // #592: разметка диалога пространства уехала в свой модуль целиком и
  // побайтово. Утверждения прежние — сменился только файл, в котором они
  // ищутся; регулярки намеренно оставлены дословными, чтобы перенос не смог
  // проскочить под видом «поправили тест».
  // #600: форма общая (`space-form.ts`), Copy рисуется только если порт подал
  // `copySpace`, а подаёт его один редакторский вход. Онбординг, как и прежде,
  // о копировании не знает ни словом.
  const entry = readFileSync(
    new URL('../src/editors/space-settings-dialog.ts', import.meta.url), 'utf8',
  );
  const form = readFileSync(new URL('../src/editors/space-form.ts', import.meta.url), 'utf8');
  const onboarding = readFileSync(new URL('../src/houseplan-onboarding-runtime.ts', import.meta.url), 'utf8');
  assert.match(entry, /copySpace: \(\) => openSpaceCopyDialog\(this\.host\)/);
  assert.match(form, /d\.mode === 'edit' && port\.copySpace[\s\S]*?<div class="dialog-action-group dialog-action-copy">[\s\S]*?btn\.copy/);
  assert.doesNotMatch(form, /dialog-action-danger[\s\S]{0,300}btn\.copy/);
  assert.doesNotMatch(onboarding, /btn\.copy|openSpaceCopyDialog|space\.copy_|copySpace/);
});
