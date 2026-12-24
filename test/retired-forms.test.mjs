import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boundaryErrors, checkRetiredForms, readBoundaries, readerImporters, RETIRED_FORMS, scanRetiredForms,
  scanSource } from '../scripts/retired-form-guard.mjs';
import { currentDisplayToken, currentTrailMode, isGlowFill, retiredTextScale } from '../test-build/retired-forms.js';

test('#1865 retired readers keep the meaning each release gave the old value', () => {
  assert.equal(currentDisplayToken('ripple'), 'icon_ripple');
  for (const other of ['badge', 'unknown', 0, null, undefined]) assert.equal(currentDisplayToken(other), other);
  assert.deepEqual([{ trail: false }, { trail: true }, { trail: null }, { trail: false, trail_mode: 'always' },
    { trail: false, trail_mode: 'future' }].map(currentTrailMode), ['never', 'cleaning', 'cleaning', 'always', 'never']);
  assert.deepEqual(['glow', 'none', undefined].map(isGlowFill), [true, false, false]);
  assert.deepEqual([{ size: 's' }, { size: 'm' }, { size: 'l' }, {}, null, { size: 's', scale: 2 }, { scale: 0 },
    { scale: 'x' }, { scale: 1e9 }, { scale: 1e-9 }].map(retiredTextScale), [0.7, 1, 1.5, 1, 1, 2, 1, 1, 20, 0.15]);
});

test('#1865 no retired spelling is read outside its named boundary', () => {
  assert.deepEqual(checkRetiredForms(), []);
  const working = new Set(['working']);
  for (const places of Object.values(readBoundaries().forms)) for (const [role] of Object.values(places))
    assert.ok(!working.has(role));
});

test('#1865 a returned reader is reported with its file and line', () => {
  const boundaries = readBoundaries(), importers = readerImporters(), hits = scanRetiredForms();
  const returned = {
    'display-ripple': "export const f = (m: any) => m.display === 'ripple';",
    'vacuum-trail': 'export const f = (m: any) => m.vacuum?.trail === false;',
    'plan-scale': 'export const f = (space: any) => Number(space.plan_scale) || 1;',
    'glow-fill': "export const f = (room: any) => room.settings.fill_mode === 'glow';",
    'decor-width': "import type { DecorShape } from './t';\nexport const f = (shape: any) => shape.width ?? 1;",
    'decor-text-size': "import type { DecorShape } from './t';\nexport const f = (shape: any) => shape['scale'] ?? 1;",
    'derived-segments': 'export const f = (space: any) => { delete space.segments; };',
    'discovery-materialization': 'export const f = (settings: any) => !!settings.show_all;',
    'weather-option': "export const f = (settings: any) => settings['weather_entity'];",
  };
  assert.deepEqual(Object.keys(returned).sort(), Object.keys(RETIRED_FORMS).sort());
  for (const [form, source] of Object.entries(returned)) {
    const found = scanSource('src/returned.ts', source);
    assert.deepEqual([...new Set(found.map(hit => hit.form))], [form]);
    const errors = boundaryErrors([...hits, ...found], boundaries, importers);
    assert.equal(errors.length, 1, form);
    assert.match(errors[0], new RegExp(`outside its boundary: ${form} src/returned\\.ts, lines \\d`));
  }
  const python = scanSource('custom_components/houseplan/returned.py',
    'if marker.get("display") == "ripple":  # "trail"\n    scale = space.get("plan_scale")\n');
  assert.deepEqual(python.map(hit => [hit.form, hit.line]), [['display-ripple', 1], ['plan-scale', 2]]);
});

test('#1865 one more use, an unused permission and a new importer also fail', () => {
  const boundaries = readBoundaries(), importers = readerImporters(), hits = scanRetiredForms();
  const [first] = hits;
  assert.match(boundaryErrors([...hits, first], boundaries, importers).join(), /New use of a retired form/);
  assert.match(boundaryErrors(hits.slice(1), boundaries, importers).join(), /Stale permission/);
  assert.match(boundaryErrors(hits, boundaries, [...importers, 'src/logic.ts']).join(), /Working code imports/);
  assert.match(boundaryErrors(hits, boundaries, importers.slice(1)).join(), /Stale reader permission/);
});

test('#1865 comments, runtime trails, room Glow keys and collection sizes are not old settings', () => {
  assert.deepEqual(scanSource('src/x.ts', `import type { DecorShape } from './t';
    // 'ripple' plan_scale show_all
    export const a = (runtime: any, room: any, source: Map<string, number>, shape: DecorShape) =>
      [runtime.trail, room.settings.glow, 'glow', shape.width_cm, room.draft.segments];`), []);
});

test('#1865 View and the server decoder accept the same old ranges', () => {
  const python = readFileSync(new URL('../custom_components/houseplan/core/historical/config_migrations.py', import.meta.url), 'utf8');
  const view = readFileSync(new URL('../src/retired-forms.ts', import.meta.url), 'utf8');
  const numbers = source => [...source.matchAll(/[\d_]+(?:\.\d+)?/g)].map(([value]) => Number(value.replaceAll('_', '')));
  const server = python.match(/_PLAN_SCALE = [^]*?_TEXT_SIZE_CM = .*$/m)[0].split('\n')
    .flatMap(line => numbers(line.slice(line.indexOf('='))));
  const client = view.match(/planScale: [^]*?textSizeCm: .*$/m)[0].split('\n')
    .flatMap(line => [...line.matchAll(/\[([^\]]+)\]/g)].flatMap(([, pair]) => numbers(pair)));
  assert.equal(server.length, 10);
  assert.deepEqual(client, server);
});
