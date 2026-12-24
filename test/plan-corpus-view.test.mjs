// #1979: a card that still talks to an older server shows the real homes in
// their physical size. tests_backend/test_ha_plan_corpus.py holds the server to
// the same stored numbers, so both converters agree with one source.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';

const read = name => JSON.parse(readFileSync(new URL(`./fixtures/plan-corpus/${name}.json`, import.meta.url), 'utf8'));
const GRID_STEPS = 240, TOLERANCE_CM = 1e-6;

/** Raw stored numbers in centimetres, without product code. */
function physical({ config, layout }) {
  const measured = new Map(), steps = new Map(config.spaces.map(space => [space.id, GRID_STEPS * space.cell_cm]));
  for (const space of config.spaces) {
    const cm = steps.get(space.id), put = (kind, item, values) => measured.set([space.id, kind, item.id].join(' '), values);
    for (const room of space.rooms ?? []) put('room', room, room.poly.flat().map(value => value * cm));
    for (const kind of ['wall_segments', 'partitions'])
      for (const wall of space[kind] ?? []) put(kind, wall, [...wall.a, ...wall.b].map(value => value * cm));
    for (const [kind, keys] of [['openings', ['length', 'x', 'y']], ['stairs', ['length', 'width', 'radius', 'x', 'y']],
      ['decor', ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2']]])
      for (const item of space[kind] ?? []) put(kind, item, keys.filter(key => key in item).map(key => item[key] * cm));
  }
  for (const [name, place] of Object.entries(layout))
    if (steps.has(place.s)) measured.set('position ' + name, [place.x, place.y].map(value => value * steps.get(place.s)));
  return measured;
}

for (const { name, outcome } of read('passports').filter(item => item.outcome !== 'obsolete_plan_format')) {
  test(`#1979 ${name} is drawn in its physical size from an older server`, () => {
    const source = read(name), before = physical(source);
    const view = projectViewPlanPair(source.config, source.layout), after = physical(view);
    assert.ok(before.size > 250, 'a real home, not an empty plan');
    assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort());
    for (const [key, values] of before) {
      assert.equal(after.get(key).length, values.length, key);
      values.forEach((value, index) => assert.ok(Math.abs(value - after.get(key)[index]) < TOLERANCE_CM, `${key}: ${value} vs ${after.get(key)[index]}`));
    }
    assert.ok(view.config.spaces.every(space => space.coordinate_version === 1 && space.cell_cm === 1));
    if (outcome === 'unchanged') assert.equal(view.config, source.config);
  });
}
