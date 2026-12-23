import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneGestureFromPath, clampSurfacePosition, selectionTraySide } from '../test-build/canvas-surface-gestures.js';

const node = (...selectors) => ({ matches: list => list.split(',').some(s => selectors.includes(s)) });
test('scene input refuses every screen surface and native editable path', () => {
  for (const selector of ['[data-scene-surface]', 'hp-dialog', '.editor-secondary', '.summary-overlay',
    '.summary-control', '.recoveryoverlay', 'input', 'textarea', 'select',
    '[contenteditable]:not([contenteditable="false"])']) {
    assert.equal(sceneGestureFromPath([node('span'), node(selector), node('.stage'), null]), false, selector);
  }
  for (const target of ['.stage', '.room', '.backdrop', '.roomlabel', '.rlhandle', 'button'])
    assert.equal(sceneGestureFromPath([node(target), node('.stage'), {}]), true, target);
});
test('surface bounds retain the full rectangle, including after stage resize', () => {
  const surface = { width: 240, height: 100 }, stage = { width: 1000, height: 700 };
  assert.deepEqual(clampSurfacePosition({ x: 120, y: 80 }, surface, stage), { x: 120, y: 80 });
  assert.deepEqual(clampSurfacePosition({ x: -2000, y: -2000 }, surface, stage), { x: 8, y: 8 });
  assert.deepEqual(clampSurfacePosition({ x: 2000, y: 2000 }, surface, stage), { x: 752, y: 592 });
  assert.deepEqual(clampSurfacePosition({ x: 752, y: 592 }, surface, { width: 500, height: 300 }), { x: 252, y: 192 });
  assert.deepEqual(clampSurfacePosition({ x: 50, y: 50 }, surface, { width: 200, height: 90 }), { x: 8, y: 8 });
});

test('quick actions switch to the clear edge as the selection crosses the stage (#1963)', () => {
  const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
  const stage = rect(0, 100, 390, 780);
  const bottom = rect(20, 659, 370, 770), top = rect(20, 110, 370, 221);
  assert.equal(selectionTraySide(stage, bottom, rect(19, 730, 80, 778), 'bottom'), 'top');
  assert.equal(selectionTraySide(stage, top, rect(19, 730, 80, 778), 'top'), 'top');
  assert.equal(selectionTraySide(stage, top, rect(180, 130, 195, 175), 'top'), 'bottom');
  assert.equal(selectionTraySide(stage, top, rect(180, 300, 240, 450), 'top'), 'bottom');
  assert.equal(selectionTraySide(stage, bottom, rect(380, 730, 390, 778), 'bottom'), 'bottom');
});

test('quick actions choose less overlap with a large selection; offstage content is ignored', () => {
  const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
  const stage = rect(0, 120, 844, 390), bottom = rect(230, 315, 614, 380);
  assert.equal(selectionTraySide(stage, bottom, rect(0, 185, 844, 440), 'bottom'), 'top');
  assert.equal(selectionTraySide(stage, bottom, rect(0, 50, 844, 420), 'bottom'), 'bottom');
  assert.equal(selectionTraySide(stage, bottom, rect(345, 410, 450, 480), 'bottom'), 'bottom');
  assert.equal(selectionTraySide(stage, bottom, rect(430, 340, 430, 340), 'bottom'), 'top');
});
