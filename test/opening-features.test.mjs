import { planLengthToCm } from '../test-build/physical-coordinates.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  assertOpeningFeatures, changeOpeningOrientation, clearOpeningBindings, openingOrientationActions, openingTransmissionIntervals,
  reparameterizeOpeningFeatures, resolveOpeningPosition, resolveOpeningVisual, validOpeningSectionWidth,
} from '../test-build/opening-features.js';
import {windowLeafLayout} from '../test-build/window-leaf-layout.js';
import {openingEntityReferences} from '../test-build/logic.js';
import {acceptOpeningLeafDraft, openingDialogLengthCm, openingDialogNormalizedLength, openingWidthDraftInvalid,
  openingWidthFieldValue} from '../test-build/opening-dialog-model.js';
import {transportOpeningOrientations} from '../test-build/opening-orientation.js';

test('#1024 orientation adapter leaves malformed imported records to the existing validator',()=>{
  for(const openings of [null,[null,3,{}],[{id:'bad',type:'window',opening_features:{version:1}}]]){
    const source={openings},after=structuredClone(source);
    assert.doesNotThrow(()=>transportOpeningOrientations(source,after));
    assert.deepEqual(after,source);
  }
});

const window = (count = 2) => ({ id: 'window', type: 'window', x: 0.5, y: 0, length: 0.2, angle: 0,
  opening_features: { version: 1, side: 'negative', leaves: Array.from({ length: count }, (_, i) => ({
    id: `leaf-${i}`, hinge: i % 2 ? 'end' : 'start', manual: 'closed',
    contact: `binary_sensor.leaf_${i}`, shade: { enabled: true, manual: 'open', contact: `cover.shade_${i}` },
  })) } });
const noState = () => null;

test('#1024 v1 accepts 1–4 equal leaves and rejects mixed/future forms without mutation', () => {
  for (const count of [1, 2, 3, 4]) assert.doesNotThrow(() => assertOpeningFeatures(window(count)));
  for (const patch of [{ contact: null }, { invert: false }, { flip_h: false }, { flip_v: false }]) {
    const input = { ...window(), ...patch }, before = structuredClone(input);
    assert.throws(() => assertOpeningFeatures(input), /invalid_opening_features/);
    assert.deepEqual(input, before);
  }
  for (const value of [null, { version: 2 }, { ...window().opening_features, leaves: [] },
    { ...window().opening_features, leaves: window(5).opening_features.leaves },
    { ...window().opening_features, unexpected: true }]) {
    assert.throws(() => assertOpeningFeatures({ ...window(), opening_features: value }));
  }
  const duplicate = window(); duplicate.opening_features.leaves[1].id = 'leaf-0';
  assert.throws(() => assertOpeningFeatures(duplicate));
  for (const type of ['door', 'gate']) {
    assert.doesNotThrow(() => assertOpeningFeatures({ type, opening_features: { version: 1, mechanism: 'slide', manual: 'open', slide_direction: 'end' } }));
    assert.throws(() => assertOpeningFeatures({ ...window(), type }));
  }
  assert.throws(() => assertOpeningFeatures({ ...window(), type: 'passage' }));
});

test('#1024 entity is authoritative; unknown never returns manual or inverted fallback', () => {
  assert.deepEqual(resolveOpeningPosition({ manual: 'closed' }, 'open', noState), { source: 'manual', amount: 0 });
  for (const state of [null, { state: 'unknown' }, { state: 'unavailable', attributes: { current_position: 80 } }]) {
    assert.deepEqual(resolveOpeningPosition({ contact: 'cover.test', manual: 'open', invert: true }, 'open', () => state),
      { source: 'entity', amount: null });
  }
  assert.equal(resolveOpeningPosition({ contact: 'cover.test', invert: true }, 'closed',
    () => ({ state: 'open', attributes: { current_position: '25' } })).amount, 0.75);
  assert.equal(resolveOpeningPosition({ contact: 'binary_sensor.test' }, 'closed', () => ({ state: 'on' })).amount, 1);
  assert.equal(resolveOpeningPosition({}, 'closed', noState).amount, 0);
  assert.equal(resolveOpeningPosition({}, 'open', noState).amount, 1);
});

test('#1024 shades mask only confirmed closed shares; neighbours merge before optical geometry', () => {
  const input = window(4);
  assert.deepEqual(openingTransmissionIntervals(input, noState), [[0, 1]]);
  const read = entity => ({ state: entity.endsWith('_1') ? 'closed' : 'open' });
  assert.deepEqual(openingTransmissionIntervals(input, read), [[0, 0.25], [0.5, 1]]);
  input.opening_features.leaves[1].shade.enabled = false;
  assert.deepEqual(openingTransmissionIntervals(input, read), [[0, 1]]);
  for (const leaf of input.opening_features.leaves) {
    leaf.shade.enabled = true; delete leaf.shade.contact; leaf.shade.manual = 'closed';
  }
  assert.deepEqual(openingTransmissionIntervals(input, noState), []);
  assert.deepEqual(openingTransmissionIntervals({ ...input, opening_features: undefined }, noState), [[0, 1]]);
});

test('#1024 half-turn carries whole leaves/disabled shades once; top and source identity remain', () => {
  const input = window(3), before = structuredClone(input);
  input.opening_features.leaves[1].hinge = 'top';
  input.opening_features.leaves[2].shade.enabled = false;
  const transformed = reparameterizeOpeningFeatures(input, 91);
  assert.equal(transformed.angle, -89);
  assert.equal(transformed.opening_features.side, 'positive');
  assert.deepEqual(transformed.opening_features.leaves.map(x => [x.id, x.hinge]),
    [['leaf-2', 'end'], ['leaf-1', 'top'], ['leaf-0', 'end']]);
  assert.equal(transformed.opening_features.leaves[0].shade.contact, 'cover.shade_2');
  assert.equal(transformed.opening_features.leaves[0].shade.enabled, false);
  assert.deepEqual(reparameterizeOpeningFeatures(transformed, transformed.angle), transformed);
  const restored = reparameterizeOpeningFeatures(transformed, -91);
  assert.deepEqual(restored.opening_features, input.opening_features);
  assert.equal(input.angle, before.angle);
  assert.equal(reparameterizeOpeningFeatures(input, -90).opening_features.side, 'negative');
  assert.equal(reparameterizeOpeningFeatures(input, 90).opening_features.side, 'positive');
  assert.equal(reparameterizeOpeningFeatures(input, 450).opening_features.side, 'positive');
});

test('#1024 copy clears all bindings including disabled shades without changing the source', () => {
  const input = window(), before = structuredClone(input);
  input.opening_features.leaves[0].shade.enabled = false;
  const copy = clearOpeningBindings(input);
  for (const leaf of copy.opening_features.leaves) {
    assert.equal('contact' in leaf, false); assert.equal('contact' in leaf.shade, false);
  }
  assert.equal(copy.opening_features.leaves[0].shade.enabled, false);
  assert.equal(copy.opening_features.leaves[0].manual, 'closed');
  assert.equal(input.opening_features.leaves[0].contact, before.opening_features.leaves[0].contact);
});

test('#1024 an absent active slide direction defaults to end and transfers on a half-turn', () => {
  const input={id:'door',type:'door',angle:89,opening_features:{version:1,mechanism:'slide'}};
  const transformed=reparameterizeOpeningFeatures(input,91);
  assert.equal(transformed.opening_features.slide_direction,'start');
  assert.equal('slide_direction' in input.opening_features,false);
});


test('#1635 opening menu changes only the selected orientation field', () => {
  const original = { ...window(), height_cm: 100, sill_height_cm: 90, host: { kind: 'wall', id: 'wall' } };
  const rotated = changeOpeningOrientation(original, 'side', 1);
  assert.deepEqual(rotated, { ...original, opening_features: { ...original.opening_features, side: 'positive' } });
  assert.equal(original.opening_features.side, 'negative');
  assert.equal(changeOpeningOrientation(original, 'side', 0), null);
  const door = { type: 'door', id: 'door', length: .1, x: .3, y: .2, angle: 37, swing_position: 60 };
  assert.deepEqual(changeOpeningOrientation(door, 'hinges'), { ...door, flip_h: true });
  assert.deepEqual(changeOpeningOrientation({ ...door, flip_h: true }, 'hinges'), door);
  assert.deepEqual(changeOpeningOrientation(door, 'side'), { ...door, flip_v: true });
  assert.deepEqual(openingOrientationActions({ ...door, type: 'passage' }), { hinges: false, side: false, disabled: false });
  for (const type of ['door', 'gate']) {
    const sliding = { ...door, type, opening_features: { version: 1, mechanism: 'slide' } };
    assert.equal(changeOpeningOrientation(sliding, 'side', 1), null);
    assert.equal(changeOpeningOrientation(sliding, 'hinges', 1), null);
  }
  assert.equal(changeOpeningOrientation({ ...door, opening_features: { version: 99 } }, 'side', 1), null);
});

test('#1669 physical window widths agree with the backend vectors', () => {
  const vectors = JSON.parse(readFileSync(new URL('./fixtures/window-sections-1669.json', import.meta.url), 'utf8'));
  for (const {name, totalCm, leaves, valid, widths, deficit, remainder} of vectors) {
    const layout = windowLeafLayout(leaves, totalCm);
    assert.equal(layout.valid, valid, name);
    assert.equal(layout.sections[0].start, 0, name);
    assert.equal(layout.sections.at(-1).end, 1, name);
    for (let i = 1; i < leaves.length; i++) assert.equal(layout.sections[i].start, layout.sections[i - 1].end, name);
    if (widths) {
      for (let i = 0; i < widths.length; i++)
        assert.ok(Math.abs(layout.sections[i].widthCm - widths[i]) < 0.000001, name);
    }
    if (deficit) assert.equal(layout.deficit, deficit, name);
    if (remainder) assert.equal(layout.remainder, remainder, name);
  }
  const leaves = [{width_cm:80}, {width_cm:50}, {}];
  assert.deepEqual(windowLeafLayout(leaves, 180).sections.map(s => s.maximumCm), [110, 80, 50]);
  assert.equal(planLengthToCm(.75), 180);
});

test('#1669 display width hides coordinate noise; only an explicit v2 upgrade corrects a matching old span', () => {
  const original = {...window(), length:.583333333}; // The nine-decimal encoding of 140 cm.
  const lengthCm = openingDialogLengthCm(original);
  assert.equal(lengthCm, 140);
  assert.equal(openingWidthFieldValue(planLengthToCm(.333333335)), '80');
  assert.equal(openingWidthFieldValue(planLengthToCm(.416666665)), '100');
  assert.equal(openingWidthFieldValue(140.2), '140.2');
  const draft = {type:'window', lengthCm, openingFeatures:structuredClone(original.opening_features)};
  assert.equal(openingDialogNormalizedLength(draft, original), original.length);
  draft.openingFeatures = {version:2,side:'negative',leaves:[
    {id:'door',hinge:'start',door:true,width_cm:60}, {id:'fixed',hinge:'fixed',width_cm:80},
  ]};
  assert.equal(openingWidthDraftInvalid(draft), false);
  assert.equal(validOpeningSectionWidth({...original, opening_features:draft.openingFeatures}), true,
    'canonical coordinates keep this rounded physical width within section precision');
  const saved = {...original, opening_features:draft.openingFeatures,
    length:openingDialogNormalizedLength(draft, original)};
  assert.equal(saved.length, 140 / (240));
  assert.equal(validOpeningSectionWidth(saved), true);
  assert.equal(openingDialogNormalizedLength(draft, saved), saved.length);
  const nonTenth = {...original, length:.58337};
  assert.equal(openingDialogNormalizedLength(draft, nonTenth), nonTenth.length,
    'do not alter a real measurement just because its label is rounded');
});

test('a width rounded before coordinate migration still permits an explicit section upgrade', () => {
  const original = {...window(),length:.029166667*20}; // legacy round(140 / 4800, 9) × 20
  const lengthCm = openingDialogLengthCm(original);
  assert.equal(lengthCm,140);
  const draft={type:'window',lengthCm,openingFeatures:original.opening_features};
  assert.equal(openingDialogNormalizedLength(draft,original),original.length,'ordinary v1 edit keeps stored width');
  draft.openingFeatures={version:2,side:'negative',leaves:[
    {id:'door',hinge:'start',door:true,width_cm:60},{id:'fixed',hinge:'fixed',width_cm:80},
  ]};
  assert.equal(openingWidthDraftInvalid(draft),false);
  assert.equal(validOpeningSectionWidth({...original,opening_features:draft.openingFeatures}),false,
    'unchanged strict validation still rejects the mismatched raw span');
  const saved={...original,opening_features:draft.openingFeatures,length:openingDialogNormalizedLength(draft,original)};
  assert.equal(saved.length,140/240);
  assert.equal(validOpeningSectionWidth(saved),true);
  const offGrid={...original,length:140.001/240};
  assert.equal(openingDialogLengthCm(offGrid),planLengthToCm(offGrid.length));
  assert.equal(openingDialogNormalizedLength(draft,offGrid),offGrid.length);
  const v2={...saved,length:original.length};
  assert.equal(openingDialogLengthCm(v2),planLengthToCm(v2.length));
  assert.equal(openingDialogNormalizedLength(draft,v2),v2.length);
});

test('#1669 v2 validates canonical flags, preserves fixed bindings on round trip, and does not downgrade', () => {
  const original = window(3);
  const [door, fixed, regular] = original.opening_features.leaves;
  Object.assign(door, {door:true, opaque:true, width_cm:60});
  Object.assign(fixed, {hinge:'fixed', width_cm:40});
  assert.throws(() => assertOpeningFeatures(original));
  original.opening_features.version = 2;
  assert.doesNotThrow(() => assertOpeningFeatures(original));
  for (const bad of [{door:false}, {opaque:false}, {hinge:'top'}, {width_cm:60.01}, {width_cm:Infinity}]) {
    const malformed = structuredClone(original);
    Object.assign(malformed.opening_features.leaves[0], bad);
    assert.throws(() => assertOpeningFeatures(malformed));
  }
  const badWindow = structuredClone(original);
  badWindow.opening_features.leaves[1].opaque = true;
  assert.throws(() => assertOpeningFeatures(badWindow));
  const reversed = reparameterizeOpeningFeatures(original, 180);
  assert.deepEqual(reversed.opening_features.leaves.map(leaf => [leaf.id, leaf.hinge, leaf.width_cm]),
    [[regular.id, 'end', undefined], [fixed.id, 'fixed', 40], [door.id, 'end', 60]]);
  assert.deepEqual(reparameterizeOpeningFeatures(reversed, -180).opening_features, original.opening_features);
  const moving = { openings: [{ ...structuredClone(original), angle: -85 }] };
  transportOpeningOrientations({ openings: [{ ...original, angle: 85 }] }, moving,
    new Map([[original.id, 10]]));
  assert.deepEqual(moving.openings[0].opening_features, reversed.opening_features);
  assert.equal(changeOpeningOrientation(original, 'side', 1), null);
  assert.equal(changeOpeningOrientation(original, 'side', 2)?.opening_features.side, 'positive');
  assert.equal(validOpeningSectionWidth({ ...original, length: original.length * 2.5 }), true);
  assert.equal(validOpeningSectionWidth({ ...original, length: original.length * 2.4 }), false);

  const visual = resolveOpeningVisual(original, () => ({state:'on'}), 1);
  assert.deepEqual([visual.leaves[1].amount, visual.leaves[1].unknown, visual.leaves[1].sensorDriven], [0, false, false]);
  const references = openingEntityReferences(original);
  assert.ok(!references.includes(fixed.contact));
  assert.ok(references.includes(fixed.shade.contact));
  const copied = clearOpeningBindings(original);
  assert.equal(copied.opening_features.leaves[1].contact, undefined);
  assert.equal(copied.opening_features.leaves[1].width_cm, 40);
  assert.equal(original.opening_features.leaves[1].contact, fixed.contact);

  const legacy = window(2);
  const saved = acceptOpeningLeafDraft({type:'window', openingFeatures:legacy.opening_features,
    editingLeaf:{id:'leaf-0', value:{id:'leaf-0', hinge:'fixed'}, dirty:true}});
  assert.equal(saved.openingFeatures.version, 2);
  const reset = acceptOpeningLeafDraft({...saved, editingLeaf:{id:'leaf-0', value:{id:'leaf-0', hinge:'start'}, dirty:true}});
  assert.equal(reset.openingFeatures.version, 2);
  assert.equal(openingWidthDraftInvalid({...saved, openingFeatures:{version:99}}), true);
});
