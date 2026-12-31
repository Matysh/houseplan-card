import test from 'node:test';
import { UI_LANGUAGES } from '../scripts/i18n-languages.mjs';
import assert from 'node:assert/strict';
import {
  FURNITURE_ELEVATION_BOUNDS, FURNITURE_HEIGHT_BOUNDS, OPENING_HEIGHT_BOUNDS,
  OPENING_SILL_BOUNDS, WALL_CUT_BOUNDS, furnitureHeightDraftInvalid, sceneHeightDraftInvalid,
  sceneHeightInput, sceneHeightText,
} from '../test-build/editors/scene-height-input.js';
import { furnitureVerticalSize } from '../test-build/furniture-height.js';
import { furnitureStackSize, raiseDecorOntoSupport } from '../test-build/furniture-stacking.js';
import { resizeTv, tvDiagonalChoices, tvDiagonalInches, tvHeightCm } from '../test-build/tv-size.js';
import { propertiesT } from '../test-build/editors/properties/strings.js';
import { PROPERTIES_LANGUAGE_RUNTIME } from '../test-build/i18n/properties.js';
import { toggleTvMount } from '../test-build/tv-mount.js';
import { GRID_N } from '../test-build/canvas-constants.js';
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

const lift = (item, items, previous, dimensions) => raiseDecorOntoSupport(item, previous, items, 1200, 700, dimensions);
const desk = furniture('desk', 'desk', { height_cm: 84.125, elevation_cm: 12, w: .4, h: .3 });
const desktop = furniture('desktop', 'computer_desktop', { x: .28, y: .26, w: .1, h: .08, angle: 17 });
const model = { kind: 'model3d', id: 'model', asset_id: 'a'.repeat(64), name: 'Model',
  x: .28, y: .25, w: .1, h: .09, height_cm: 8, elevation_cm: 0 };

test('#1769 one placement raises desktop only; explicit height stays editable on the same support', () => {
  const raised = lift(desktop, [desk]);
  assert.deepEqual(raised, { ...desktop, elevation_cm: 96.125 });
  assert.equal(lift(raised, [desk], desktop), raised);
  const adjusted = { ...raised, elevation_cm: 91, x: .3 };
  assert.equal(lift(adjusted, [desk], { ...adjusted, x: .28 }), adjusted);
  const free = { ...raised, x: .8 };
  assert.equal(lift(free, [desk], raised), free);
  assert.equal(lift(free, [{...desk, x: .8, id: 'lower', height_cm: 70, elevation_cm: 0}], raised), free);
  const composite = { ...desktop, symbol: 'computer' };
  assert.equal(lift(composite, [desk]), composite);
  assert.equal(furnitureVerticalSize(desktop).bottom, 0);
  const parts = FURNITURE_VOLUME_RUNTIME.parts('computer_desktop');
  assert.ok(parts.some(part => part.name === 'monitor-screen'));
  assert.ok(parts.every(part => !part.name.startsWith('tower')));
});

test('#2044 stock and GLB transfers use the new support and keep a manual adjustment on that support', () => {
  const lower = {...desk, id: 'lower', x: .61, height_cm: 60, elevation_cm: 5};
  for (const shape of [desktop, model]) {
    const supports = [desk, lower];
    const above = lift(shape, supports);
    assert.equal(above.elevation_cm, 96.125);
    const onLower = lift({...above, x: .68}, supports, above);
    assert.equal(onLower.elevation_cm, 65);
    const manual = {...onLower, elevation_cm: 100, x: .7};
    assert.equal(lift(manual, supports, {...onLower, elevation_cm: 100}), manual);
    assert.equal(lift({...manual, x: .28}, supports, manual).elevation_cm, 96.125);
    assert.deepEqual(supports, [desk, lower]);
  }
});

test('#1769 GLB placement finds the highest eligible support and never guesses missing geometry', () => {
  const higher = {...model, id: 'higher', w: .32, h: .27, height_cm: 24, elevation_cm: 80 };
  assert.deepEqual(lift(model, [desk, higher]), { ...model, elevation_cm: 104 });
  assert.deepEqual(lift(model, [desk]), { ...model, elevation_cm: 96.125 });
  assert.equal(lift(model, [desk], undefined, () => null), model);
  const old = {...model, x: .78 };
  assert.equal(lift(model, [model], old), model);
  assert.equal(lift(model, [{...higher, x: .36}], old), model);
});

test('#1769 footprint coverage respects rotation and the mirrored corner cutout', () => {
  const desk = furniture('corner', 'desk_corner', { angle: 37, flip_h: true, flip_v: true, w: .5, h: .44 });
  function positioned(localCenter, w = .04, h = .04) {
    const [x, y] = furniturePlanPoint(desk, localCenter, 1200, 700);
    return {...desktop, x:x / 1200 - w / 2, y:y / 700 - h / 2, w, h, angle:desk.angle};
  }
  const inside = positioned([.7, .23]), missing = positioned([.7, .75]), overhang = positioned([.06, .23], .2);
  assert.ok(lift(inside, [desk]).elevation_cm > 0);
  assert.equal(lift(missing, [desk]), missing);
  assert.equal(lift(overhang, [desk]), overhang);
});

test('#1769 seats and suspended furniture cannot be lifted above adjacent furniture', () => {
  for (const symbol of ['chair', 'armchair_office', 'tv_wall', 'kitchen_wall', 'hood', 'ac']) {
    const item = { ...desktop, symbol, elevation_cm: 0 };
    assert.equal(lift(item, [desk]), item, symbol);
  }
});

test('#2138 a hanging fixture is never the support of a new or moved object', () => {
  const hanging = { ...desk, id: 'cabinet', symbol: 'kitchen_wall', height_cm: 40, elevation_cm: 180 };
  const lamp = { ...desk, id: 'pendant', height_cm: 50, elevation_cm: 200 };
  const dimensions = shape => furnitureStackSize(shape, furnitureVerticalSize, shape.id === lamp.id);
  for (const shape of [desktop, model]) {
    assert.equal(lift(shape, [hanging, lamp], undefined, dimensions), shape);
    assert.equal(lift(shape, [hanging, lamp, desk], undefined, dimensions).elevation_cm, 96.125);
    const secondDesk = { ...desk, id: 'second', x: .62, height_cm: 60, elevation_cm: 0 };
    const placed = lift(shape, [desk], undefined, dimensions);
    assert.equal(lift({ ...placed, x: .68 }, [desk, secondDesk, lamp], placed, dimensions).elevation_cm, 60);
  }
  const linked = { ...lamp, id: 'linked', light: { marker: 'light', active: true } };
  assert.equal(lift(model, [desk, linked], undefined, dimensions).elevation_cm, 96.125);
  const former = { ...model, elevation_cm: 250 };
  const lower = { ...desk, id: 'lower', x: .62, height_cm: 60, elevation_cm: 0 };
  const moved = { ...former, x: .68 };
  assert.equal(lift(moved, [lamp, lower], former, dimensions).elevation_cm, 60);
  assert.equal(lift(moved, [lower], former, dimensions), moved);
  const narrowLamp = { ...lamp, x: former.x, y: former.y, angle: 0, w: .11, h: .11 };
  const stillOnDesk = { ...former, x: .38 };
  assert.equal(lift(stillOnDesk, [desk, narrowLamp], former, dimensions).elevation_cm, 96.125);
  const adjusted = { ...model, elevation_cm: 105 };
  assert.equal(lift({ ...adjusted, x: .30 }, [desk, lamp], adjusted, dimensions).elevation_cm, 105);
});

test('#2138 a wall shelf still supports ordinary decor', () => {
  const shelf = { ...desk, symbol: 'shelf_wall', height_cm: undefined, elevation_cm: undefined };
  const stock = furnitureVerticalSize(shelf);
  assert.ok(stock.elevation > 10);
  assert.equal(lift(model, [shelf]).elevation_cm, Math.round((stock.elevation + stock.height) * 1000) / 1000);
});

test('#1769 an equipped desk supports objects at the tabletop, not at the monitor', () => {
  for (const symbol of ['desk', 'desk_corner']) {
    const shape = {...desk, symbol, workstation: 'mounted', height_cm: undefined, elevation_cm: undefined, angle:0 };
    const item = {...desktop, x:.24, y:.23, w:.05, h:.04, angle:0};
    const bare = {...shape, workstation: undefined};
    const top = furnitureVerticalSize(bare).height;
    assert.ok(furnitureVerticalSize(shape).height > top);
    assert.equal(lift(item, [shape]).elevation_cm, Math.round(top * 1000) / 1000);
    const catalog = candidate => furnitureStackSize(candidate, piece => ({
      height: piece.height_cm ?? (piece.workstation === 'mounted' ? 126 : piece.id === 'desk' ? 75 : 51),
      elevation: piece.elevation_cm ?? 0,
    }));
    assert.equal(lift(item, [{...shape, height_cm: 252, elevation_cm: 12}], undefined, catalog).elevation_cm, 162);
  }
});

test('#1769 explicit cabinet mount does not add a second lift', () => {
  const cabinet = furniture('cabinet', 'cabinet_tv', {x:.2, y:.2, w:.3, h:.2, height_cm: 77});
  const tv = {...desktop, id:'tv', symbol:'tv', x:.31, y:.28};
  const raised = lift(tv, [cabinet]);
  assert.equal(raised.elevation_cm, 77);
  const [linked] = toggleTvMount([raised, cabinet], {tv: raised, cabinet, mounted: false});
  assert.equal(linked.tv_cabinet_id, 'cabinet');
  assert.equal(linked.elevation_cm, 77);
  assert.equal(lift(linked, [cabinet]), linked);
});

test('#1769 diagonal is always shown in inches and preserves an explicit full body height', async () => {
  for (const symbol of ['tv', 'tv_wall']) {
    const automatic = { ...desktop, symbol, elevation_cm: 53.75 };
    const standard = resizeTv(automatic, 55);
    assert.equal(standard.elevation_cm, automatic.elevation_cm);
    assert.equal(standard.height_cm, undefined);
    assert.ok(Math.abs(standard.x + standard.w / 2 - (automatic.x + automatic.w / 2)) < 1e-10);
    const w = standard.w * GRID_N;
    assert.ok(Math.abs(tvDiagonalInches(w) - 55) < 1e-8);
    assert.ok(tvHeightCm(symbol, w) > 0);
    assert.equal(resizeTv({...automatic, height_cm: 77}, 55).height_cm, 77);
  }
  for (const language of UI_LANGUAGES) {
    await PROPERTIES_LANGUAGE_RUNTIME.ensure(language);
    const sizes = tvDiagonalChoices(113, value => propertiesT(language, 'tv_current', { value }));
    assert.ok(sizes.options.every(option => option.label.endsWith('″') || option.label.endsWith('″)')));
    assert.ok(sizes.options.some(option => option.label === '55″'));
  }
});
