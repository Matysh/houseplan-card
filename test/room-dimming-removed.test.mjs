import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_FILL_COLORS, fillColorsOf } from '../test-build/logic.js';

test('#943 retired darkness never enters the runtime palette, even with opaque legacy input', () => {
  for (const legacy of [undefined, { c: '#00ff00', a: 1 }, { c: '#000000', a: 1 }, { c: '#ffffff', a: 0 }]) {
    const settings = { fill_colors: { ...(legacy ? { glow_base: legacy } : {}) } };
    const space = { fill_colors: { ...settings.fill_colors,
      glow_light: { c: '#ffeedd', a: .62 }, light_on: { c: '#aabbcc', a: .37 } } };
    const before = structuredClone([settings, space]);
    const colors = fillColorsOf(settings, space);
    assert.equal(Object.hasOwn(colors, 'glow_base'), false, 'retired darkness must not be an active role');
    assert.equal(Object.hasOwn(DEFAULT_FILL_COLORS, 'glow_base'), false, 'new settings/Reset must not create it');
    assert.deepEqual(colors.glow_light, { c: '#ffeedd', a: .62 });
    assert.deepEqual(colors.light_on, { c: '#aabbcc', a: .37 });
    assert.deepEqual([settings, space], before, 'reading legacy settings must not migrate/write the stored input');
  }
});

test('#943 presence of a retired role cannot change any active palette value', () => {
  const settings = { fill_colors: { wall_fill: { c: '#abcdef', a: .7 } } };
  const space = { fill_colors: { glow_light: { c: '#123456', a: .4 }, light_off: { c: '#998877', a: 0 } } };
  const expected = fillColorsOf(settings, space);
  const legacy = { glow_base: { c: '#ff00ff', a: 1 } };
  assert.deepEqual(fillColorsOf({ fill_colors: { ...settings.fill_colors, ...legacy } },
    { fill_colors: { ...space.fill_colors, ...legacy } }), expected);
  assert.equal(expected.light_off.a, 0, 'transparent active roles remain transparent');
});
