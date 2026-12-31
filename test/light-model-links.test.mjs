// #1778: the stored link of a lamp and its device — transitions, one undo step,
// and the height of a lamp. Pure plan edits, judged by their results.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as links from '../test-build/light-model-links.js';
import { lightModelsByMarker, lightModelHidden, lightModelsPresent, shapedMarkers } from '../test-build/light-model-gate.js';
import { historyTouchesDevice } from '../test-build/device-position-history.js';
import { adoptLamp, fixtureEmission, lampSize, modelToPlan } from '../test-build/light-fixture.js';

const lamp = (extra = {}) => ({ id: 'l', kind: 'furniture', symbol: 'catalog:lamp', x: .4, y: .4, w: .05, h: .05, ...extra });
const strip = (extra = {}) => ({ id: 's1', points: [[.1, .1], [.2, .1]], marker: 'd', ...extra });
const plan = (decor, led_strips = [], markers = [{ id: 'd', binding: 'device:x', space: 'one', height_cm: 137 }]) =>
  ({ spaces: [{ id: 'one', decor, led_strips }, { id: 'two' }], markers });
const forms = config => ({ strip: config.spaces[0].led_strips.map(s => s.active !== false), model: config.spaces[0].decor.map(i => i.light?.active) });

test('AC1/AC2 #1778 all six transitions keep one active form and every stored value', () => {
  const config = plan([lamp({ light: { marker: 'd', active: false }, elevation_cm: 51, angle: 30 })], [strip({ heights_cm: [10, 20] })]);
  const kept = JSON.stringify([config.spaces[0].decor.map(({ light, ...rest }) => rest), config.spaces[0].led_strips.map(({ active, ...rest }) => rest), config.markers]);
  for (const [form, seen] of [['model', [false, true]], ['strip', [true, false]], ['icon', [false, false]],
    ['strip', [true, false]], ['model', [false, true]], ['icon', [false, false]], ['model', [false, true]]]) {
    links.showLightForm(config.spaces[0], 'd', form);
    assert.deepEqual(forms(config), { strip: [seen[0]], model: [seen[1]] }, form);
  }
  assert.equal(JSON.stringify([config.spaces[0].decor.map(({ light, ...rest }) => rest), config.spaces[0].led_strips.map(({ active, ...rest }) => rest), config.markers]), kept);
});

test('AC4 #1778 a plan without a link is left byte for byte alone', () => {
  const config = plan([lamp()], [strip(), strip({ id: 's2', marker: null }), strip({ id: 's3', marker: 'e', active: false })]);
  const before = JSON.stringify(config);
  links.showLightForm(config.spaces[0], 'other', 'model'); links.hideLightModel(config.spaces[0], 'd');
  links.relinkLightModel(config, 'd', 'z'); links.unlinkLightModels(config, new Set(['d'])); links.moveLampHeight(config, 'd', 5);
  assert.equal(JSON.stringify(config), before);
});

test('#1778 the gate shows the strip of a damaged pair and hides the form that is not chosen', () => {
  const both = plan([lamp({ light: { marker: 'd', active: true } }), lamp({ id: 'm', light: { marker: 'e', active: false } })], [strip()]);
  const space = both.spaces[0];
  assert.equal(lightModelsByMarker(space, space.decor).size, 0);
  assert.equal(links.shownLamp(both, 'd'), undefined);
  assert.equal(shapedMarkers(space, space.decor).has('d'), true, 'the strip stands for the device');
  space.led_strips[0].active = false;
  assert.deepEqual([...lightModelsByMarker(space, space.decor).keys()], ['d']);
  assert.equal(links.shownLamp(both, 'd').id, 'l');
  assert.deepEqual([shapedMarkers(space, space.decor).has('d'), shapedMarkers(space, space.decor).has('e')], [true, false]);
  assert.deepEqual(space.decor.map(lightModelHidden), [false, true]);
  assert.deepEqual([lightModelsPresent([lamp()]), lightModelsPresent([lamp({ elevation_auto: true })]), lightModelsPresent(null)], [false, true, false]);
});

test('AC7/AC30 #1778 a deleted device leaves the lamp in place, a rebound one takes it along', () => {
  const config = plan([lamp({ light: { marker: 'd', active: false }, elevation_auto: true })]);
  links.relinkLightModel(config, 'd', 'n');
  assert.deepEqual(config.spaces[0].decor[0].light, { marker: 'n', active: false });
  links.unlinkLightModels(config, new Set(['n']));
  assert.deepEqual(config.spaces[0].decor[0], lamp({ elevation_auto: true }));
});

test('3.12 #1778 the height field belongs to the lamp shown and the icon keeps its own', () => {
  const config = plan([lamp({ light: { marker: 'd', active: true } })]);
  config.markers[0].height_cm = 90; // what the dialog wrote
  links.moveLampHeight(config, 'd', 137);
  assert.equal(config.spaces[0].decor[0].elevation_cm, 90); assert.equal(config.markers[0].height_cm, 137);
  delete config.markers[0].height_cm; // an emptied field
  links.moveLampHeight(config, 'd', undefined);
  assert.equal('elevation_cm' in config.spaces[0].decor[0], false); assert.equal('height_cm' in config.markers[0], false);
  config.spaces[0].decor[0].light.active = false; config.markers[0].height_cm = 50;
  links.moveLampHeight(config, 'd', 137);
  assert.equal(config.markers[0].height_cm, 50, 'an icon is not a lamp');
});

test('AC9 #1778 one step returns both forms, survives a later move and refuses its own fields', () => {
  const before = plan([lamp({ light: { marker: 'd', active: false } }), lamp({ id: 'sofa' })], [strip({ marker: null })]);
  const after = structuredClone(before);
  after.spaces[0].decor[0].light.active = true; after.spaces[0].led_strips[0].marker = 'd'; after.spaces[0].led_strips[0].active = false;
  const step = links.lightFormChange(before, after, 'one');
  assert.deepEqual(Object.keys(step.before.rows), ['decor:l', 'strip:s1']);
  assert.ok(historyTouchesDevice(step.before, id => id === 'd'));
  assert.ok(!historyTouchesDevice(step.before, id => id === 'x'));

  const moved = structuredClone(after);
  moved.spaces[0].decor[0].x = .8; moved.spaces[0].decor[1].angle = 45;
  assert.ok(links.lightFormCurrent(moved, step.after));
  links.restoreLightForm(moved, step.before);
  assert.equal(moved.spaces[0].decor[0].x, .8); assert.equal(moved.spaces[0].decor[1].angle, 45);
  assert.equal(moved.spaces[0].decor[0].light.active, false);
  assert.deepEqual(moved.spaces[0].led_strips[0], strip({ marker: null }), 'a stored null stays a null, an absent field stays absent');
  links.restoreLightForm(moved, step.after);
  assert.equal(moved.spaces[0].decor[0].light.active, true);

  const foreign = structuredClone(after); foreign.spaces[0].decor[0].light.marker = 'e';
  assert.ok(!links.lightFormCurrent(foreign, step.after));
  const gone = structuredClone(after); gone.spaces[0].decor.shift();
  assert.ok(!links.lightFormCurrent(gone, step.after));
  assert.equal(links.lightFormChange(before, structuredClone(before), 'one'), null);
});

test('AC9 #1778 undo of a new lamp removes it and redo brings it back', () => {
  const before = plan([lamp({ id: 'sofa' })], [], []), after = structuredClone(before);
  after.spaces[0].decor.push(lamp({ light: { marker: 'd', active: true } })); after.markers.push({ id: 'd', binding: 'device:x', space: 'one' });
  const step = links.lightFormChange(before, after, 'one'), live = structuredClone(after);
  assert.ok(links.lightFormCurrent(live, step.after)); links.restoreLightForm(live, step.before);
  assert.deepEqual(live, before); assert.ok(links.lightFormCurrent(live, step.before));
  links.restoreLightForm(live, step.after); assert.deepEqual(live, after);
});

test('AC9 #1778 undo of a deletion returns the lamp to its place in the list', () => {
  const ids = config => config.spaces[0].decor.map(item => item.id).join();
  const linked = lamp({ light: { marker: 'd', active: true } });
  for (const [decor, change, expected] of [
    [[lamp({ id: 'a' }), linked, lamp({ id: 'b' })], () => {}, 'a,l,b'],
    [[linked, lamp({ id: 'b' })], () => {}, 'l,b'],
    [[lamp({ id: 'a' }), linked, lamp({ id: 'b' })], list => list.reverse(), 'b,a,l'],
    [[lamp({ id: 'a' }), linked, lamp({ id: 'b' })], list => list.shift(), 'b,l'],
  ]) {
    const before = plan(decor), after = structuredClone(before);
    after.spaces[0].decor = after.spaces[0].decor.filter(item => item.id !== 'l');
    const step = links.lightFormChange(before, after, 'one');
    change(after.spaces[0].decor); links.restoreLightForm(after, step.before);
    assert.equal(ids(after), expected);
  }
});

test('#1778 a device without a stored marker gets one in its space, a stored one is not doubled', () => {
  const config = { spaces: [], markers: [{ id: 'old', binding: 'device:x' }, { id: 'v', binding: 'virtual' }] };
  links.pinDeviceMarker(config, { bindingKind: 'device', bindingRef: 'x' }, 'd', 'one');
  assert.deepEqual(config.markers, [{ id: 'v', binding: 'virtual' }, { id: 'd', binding: 'device:x', space: 'one' }]);
  links.pinDeviceMarker(config, undefined, 'd', 'two');
  assert.equal(config.markers[1].space, 'one');
});

// ---------------------------------------------------------------- heights
const ENTRIES = {
  lamp: { category: 'light', width: 40, depth: 40, height: 45, elevation: 0, model: 'a', light: { mount: 'table', source: [0, .4, 0], glow: ['furn.lights'] } },
  chandelier: { category: 'light', width: 60, depth: 60, height: 80, elevation: 196, model: 'b', light: { mount: 'ceiling', source: [0, .1, 0], glow: ['furn.lights'] } },
  table: { category: 'table', width: 160, depth: 90, height: 75, elevation: 0, model: 't' },
  chair: { category: 'chair', width: 50, depth: 50, height: 100, elevation: 0, model: 'c', surface_cm: 45 },
  oldchair: { category: 'chair', width: 50, depth: 50, height: 100, elevation: 0, model: 'c' },
  yard_sofa: { category: 'yard_furniture', width: 200, depth: 80, height: 75, elevation: 0, model: 'y', surface_cm: 41.55 },
  yard_picnic: { category: 'yard_furniture', width: 180, depth: 150, height: 75, elevation: 0, model: 'p', surface_cm: 44.88 },
  bookshelf: { category: 'storage', width: 80, depth: 40, height: 128, elevation: 2, model: 'b' },
  cabinet: { category: 'storage', width: 80, depth: 40, height: 60, elevation: 150, model: 'k' },
};
const catalog = { variant: shape => ENTRIES[shape.symbol.replace('catalog:', '')],
  renderedVerticalSize: shape => { const e = ENTRIES[shape.symbol.replace('catalog:', '')]; return { height: shape.height_cm ?? e.height, elevation: shape.elevation_cm ?? e.elevation }; } };
const at = (symbol, extra = {}) => ({ id: symbol, kind: 'furniture', symbol: 'catalog:' + symbol, x: .4, y: .4, w: .2, h: .2, ...extra });
const small = extra => at('lamp', { x: .48, y: .48, w: .04, h: .04, elevation_auto: true, ...extra });
const size = (item, ...items) => lampSize(item, [...items, item], catalog, 1000, 1000, 270);

test('#2134 a ceiling fixture keeps its top at the configured height and respects explicit zero', () => {
  const item = at('chandelier', { height_cm: 40 });
  const place = (shape, cm) => lampSize(shape, [shape], catalog, 1000, 1000, cm);
  assert.deepEqual(place(item, 270), { height: 40, elevation: 230, from: 'ceiling' });
  assert.equal(place(item, 300).elevation, 260);
  assert.equal(place({ ...item, height_cm: 60 }, 300).elevation, 240);
  const floor = { ...item, elevation_cm: 0 };
  assert.deepEqual(place(floor, 300), { height: 40, elevation: 0, from: 'user' });
  assert.equal(adoptLamp(floor, [floor], catalog, 1000, 1000).elevation_cm, 0);
  assert.equal(place({ ...floor, elevation_cm: undefined }, 300).elevation, 260);
  assert.equal(Object.hasOwn(item, 'elevation_cm'), false);
});

test('AC12 #1778 mounted fixtures ignore what is below, the others stand on it', () => {
  assert.deepEqual(size(at('chandelier'), at('table')), { height: 80, elevation: 190, from: 'ceiling' });
  assert.deepEqual(size(small()), { height: 45, elevation: 0, from: 'floor' });
  assert.deepEqual(size(small(), at('table')), { height: 45, elevation: 75, from: 'support', support: 'table' });
  assert.equal(size(small(), at('chair')).elevation, 45, 'the seat, not the back');
  assert.equal(size(small(), at('oldchair')).elevation, 0, 'an older catalog does not know the seat');
  assert.equal(size(small({ elevation_cm: 12 }), at('table')).elevation, 12, 'the user wins');
  assert.equal(size(at('chandelier', { elevation_cm: 0 })).elevation, 0, 'zero is a height too');
  assert.equal(size(small(), at('table', { height_cm: 90 })).elevation, 90);
});

test('#2108 a lamp stands on the cushion of a garden seat and on the top of a picnic table', () => {
  assert.equal(size(small(), at('yard_sofa')).elevation, 41.55, 'the cushion, not the back');
  assert.equal(size(small(), at('yard_sofa', { height_cm: 150 })).elevation, 83.1, 'the cushion follows a resized seat');
  assert.equal(size(small(), at('yard_picnic', { symbol: 'yard_picnic' })).elevation, 75, 'the table, not its bench');
});

test('AC12 #1778 nothing that hangs and no other lamp lifts a table lamp', () => {
  assert.equal(size(small(), at('table'), at('cabinet'), at('chandelier')).elevation, 75);
  assert.equal(size(small(), at('cabinet')).elevation, 0);
  assert.equal(size(small(), at('bookshelf')).elevation, 130, 'feet do not make a shelf hang');
  assert.equal(size(small(), at('lamp', { id: 'other' })).elevation, 0);
});

test('AC6 #1778 the first link drops only a height that repeats its support', () => {
  const adopt = (item, ...items) => adoptLamp(item, [...items, item], catalog, 1000, 1000);
  const bare = extra => { const item = small(extra); delete item.elevation_auto; return item; };
  assert.deepEqual(adopt(bare({ elevation_cm: 75 }), at('table')), { ...bare(), elevation_auto: true, height_cm: 45 });
  assert.equal(adopt(bare({ elevation_cm: 80 }), at('table')).elevation_cm, 80);
  assert.equal(adopt(at('chandelier', { elevation_cm: 75 }), at('table')).elevation_cm, 75);
  assert.equal(adopt(bare({ height_cm: 30 })).height_cm, 30);
  assert.equal(adopt(small({ elevation_cm: 75 }), at('table')).elevation_cm, 75, 'linked before: a person typed it');
});

// ---------------------------------------------------------------- point and axis
test('AC17 #1778 turn, mirror, stretch and lift move the light with the body', () => {
  const bounds = { min: [-.5, 0, -.1], size: [1, .2, .2] }; // a 100 × 20 × 20 cm bar, facing +Z
  const light = { mount: 'wall', source: [.5, .1, .1], emitters: [{ center: [0, .1, .1], half_u: [.5, 0, 0], half_v: [0, .05, 0] }],
    axis: [0, -1, 1], beam_deg: 80, glow: ['furn.lights'] };
  const box = { x: .4, y: .49, w: .1, h: .02, height_cm: 20, elevation_cm: 200 };
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-9, `${a} ≠ ${b}`));
  const emit = extra => fixtureEmission(light, modelToPlan({ ...box, ...extra }, bounds, 1000, 1000, 1));
  near(emit().source, [500, 210, 510]); near(emit().beam.axis, [0, -Math.SQRT1_2, Math.SQRT1_2]);
  near(emit({ angle: 90 }).source, [440, 210, 550]);
  near(emit({ flip_h: true }).source, [400, 210, 510]);
  near(emit({ flip_v: true }).source, [500, 210, 490]);
  assert.ok(emit({ flip_v: true }).beam.axis[2] < 0 && emit({ angle: 180 }).beam.axis[2] < 0);
  near(emit({ w: .2, height_cm: 40, elevation_cm: 0 }).source, [600, 20, 510]);
  const [surface] = emit({ angle: 90 }).surfaces; near(surface.halfU, [0, 0, 50]); near(surface.halfV, [0, 5, 0]);
  assert.equal(Math.round(Math.hypot(...emit().beam.axis) * 1e9), 1e9); assert.equal(emit().surfaces.length, 1);
});
