import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FURNITURE_ELEVATION_BOUNDS, FURNITURE_HEIGHT_BOUNDS, OPENING_HEIGHT_BOUNDS,
  OPENING_SILL_BOUNDS, WALL_CUT_BOUNDS, furnitureHeightDraftInvalid, sceneHeightDraftInvalid,
  sceneHeightInput, sceneHeightText,
} from '../test-build/editors/scene-height-input.js';
import { decorSupports, furnitureVerticalSize, placeDecorOnSupport } from '../test-build/furniture-height.js';
import { FURNITURE_VOLUME_RUNTIME } from '../test-build/furniture-volume-runtime.js';
import { furniturePlanPoint } from '../test-build/iso-lab-furniture.js';

await FURNITURE_VOLUME_RUNTIME.ensure();

test('optional vertical settings clear on a blank input and distinguish invalid native number input', () => {
  for (const bounds of [WALL_CUT_BOUNDS, OPENING_HEIGHT_BOUNDS, OPENING_SILL_BOUNDS,
    FURNITURE_HEIGHT_BOUNDS, FURNITURE_ELEVATION_BOUNDS]) {
    assert.deepEqual(sceneHeightInput(' ', false, bounds), { ok: true, value: undefined });
    for (const invalid of ['Infinity', '1m', 'NaN', '1e9000', '-0.05']) {
      assert.deepEqual(sceneHeightInput(invalid, false, bounds), { ok: false });
    }
    assert.equal(sceneHeightDraftInvalid({ text: '', badInput: true }, false, bounds), true);
  }
  assert.deepEqual(sceneHeightInput('0', false, WALL_CUT_BOUNDS), { ok: false });
  assert.deepEqual(sceneHeightInput('0', false, OPENING_HEIGHT_BOUNDS), { ok: false });
  assert.deepEqual(sceneHeightInput('0', false, OPENING_SILL_BOUNDS), { ok: true, value: 0 });
  assert.deepEqual(sceneHeightInput('0', false, FURNITURE_ELEVATION_BOUNDS), { ok: true, value: 0 });
  assert.equal(furnitureHeightDraftInvalid({ furnitureHeightCm: { text: '0', badInput: false } }, false), true);
  assert.equal(furnitureHeightDraftInvalid({ furnitureElevationCm: { text: '0', badInput: false } }, false), false);
});

test('imperial displays retain valid boundary values and reject values beyond each limit', () => {
  for (const bounds of [WALL_CUT_BOUNDS, OPENING_HEIGHT_BOUNDS, OPENING_SILL_BOUNDS, FURNITURE_HEIGHT_BOUNDS]) {
    for (const endpoint of bounds) {
      const result = sceneHeightInput(sceneHeightText(endpoint, true), true, bounds);
      assert.ok(result.ok && Math.abs(result.value - endpoint) < 1e-8);
    }
    assert.deepEqual(sceneHeightInput(sceneHeightText(bounds[1] + 1, true), true, bounds), { ok: false });
  }
});

const furniture = (id, symbol, patch = {}) => ({
  id, kind: 'furniture', symbol, x: .2, y: .2, w: .2, h: .2, ...patch,
});

test('legacy furniture keeps raised library geometry until explicitly changed', () => {
  const device = furniture('ac', 'ac');
  const legacy = furnitureVerticalSize(device);
  assert.ok(legacy.height > 0 && legacy.elevation > 0);
  assert.deepEqual(furnitureVerticalSize({ ...device, elevation_cm: 0 }), {
    ...legacy, elevation: 0,
  });
  assert.deepEqual(furnitureVerticalSize({ ...device, height_cm: 70.5 }), {
    ...legacy, height: 70.5,
  });
});

test('place-on performs a one-time elevation edit and preserves existing geometry and links', () => {
  const support = furniture('desk', 'desk', { height_cm: 84.125, elevation_cm: 12 });
  const chosen = furniture('tv', 'tv', { angle: 33, flip_h: true, tv_cabinet_id: 'cabinet', height_cm: 56 });
  const placed = placeDecorOnSupport(chosen, support);
  assert.deepEqual(placed, { ...chosen, elevation_cm: 96.125 });
  assert.equal(placeDecorOnSupport(placed, support), placed);
  assert.equal(placeDecorOnSupport(chosen, chosen), chosen);
  assert.equal(placeDecorOnSupport(chosen, { ...support, elevation_cm: 9999 }), chosen);
  support.elevation_cm = 200;
  assert.equal(placed.elevation_cm, 96.125);
});

test('imported models can be placed on furniture and can support other objects', () => {
  const model = { kind: 'model3d', id: 'model', asset_id: 'a'.repeat(64), name: 'Fixture model',
    x: .2, y: .2, w: .2, h: .2, flip_h: true, angle: 12, height_cm: 22, elevation_cm: 12 };
  const table = furniture('desk', 'desk', { height_cm: 75, elevation_cm: 0 });
  assert.deepEqual(decorSupports([table, model], model, 1000, 750), [table]);
  assert.deepEqual(decorSupports([table, model], table, 1000, 750), [model]);
  assert.deepEqual(placeDecorOnSupport(model, table), { ...model, elevation_cm: 75 });
  assert.deepEqual(placeDecorOnSupport(table, model), { ...table, elevation_cm: 34 });
});

test('support eligibility uses the centre in a rotated, mirrored L-shaped footprint', () => {
  const width = 1200, depth = 700;
  const support = furniture('corner', 'desk_corner', { angle: 37, flip_h: true, flip_v: true });
  function selectAt(localCenter) {
    const [x, y] = furniturePlanPoint(support, localCenter, width, depth);
    return furniture('object', 'tv', { x: x / width - .02, y: y / depth - .02, w: .04, h: .04 });
  }
  const inside = selectAt([.75, .25]);
  const missing = selectAt([.75, .75]);
  const outside = selectAt([1.2, .25]);
  const overHeight = { ...support, id: 'too-high', height_cm: 10000, elevation_cm: 1 };
  assert.deepEqual(decorSupports([support, inside, overHeight], inside, width, depth), [support]);
  assert.deepEqual(decorSupports([support], missing, width, depth), []);
  assert.deepEqual(decorSupports([support], outside, width, depth), []);
  assert.deepEqual(decorSupports([support], inside, width, 0), []);
});

test('mounted legacy TV support uses visible geometry and legacy lift', () => {
  const cabinet = furniture('cabinet', 'cabinet_tv', { x: .5, y: .6 });
  const television = furniture('tv', 'tv', { tv_cabinet_id: cabinet.id, x: 0, y: 0 });
  const chosen = furniture('item', 'ac', { x: .57, y: .67, w: .06, h: .06 });
  const items = [cabinet, television, chosen];
  assert.deepEqual(decorSupports(items, chosen, 1000, 750), [cabinet, television]);
  const unmounted = placeDecorOnSupport(chosen, television).elevation_cm;
  assert.ok(placeDecorOnSupport(chosen, television, items).elevation_cm > unmounted);
});
