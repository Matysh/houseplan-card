import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShadowAtlas } from '../test-build/plan-3d-shadow-atlas.js';

const lamp = (id, power = 1, faces = 6) => ({ key: `lamp-${id}`, faces, power });
const sun = id => ({ key: `sun-${id}`, faces: 1, power: 1, sun: true });
const lamps = count => Array.from({ length: count }, (_, i) => lamp(i, 1 + i / 100));

function draw(atlas, casters) {
  const residents = atlas.update(casters);
  const drawn = residents.filter(resident => !resident.drawn).map(resident => resident.key);
  for (const resident of residents) resident.drawn = true;
  const regions = residents.flatMap(resident => resident.regions);
  for (const [i, [x, y, size]] of regions.entries()) {
    assert.ok(x >= 0 && y >= 0 && x + size <= atlas.edge && y + size <= atlas.edge);
    for (const [a, b, span] of regions.slice(0, i))
      assert.ok(x >= a + span || a >= x + size || y >= b + span || b >= y + size, 'regions never overlap');
  }
  return { drawn, detail: residents.map(resident => resident.detail) };
}

test('#2167 the dimmest of the sharpest lights gives way, and only without room', () => {
  const atlas = new ShadowAtlas(2048), all = lamps(13);
  const shrunk = [];
  let before = [];
  for (let count = 1; count <= all.length; count++) {
    const { drawn, detail } = draw(atlas, all.slice(0, count));
    const changed = before.flatMap((value, i) => value === detail[i] ? [] : [i]);
    assert.deepEqual(new Set(drawn), new Set([...changed.map(i => all[i].key), all[count - 1].key]));
    if (changed.length) shrunk.push([count, ...changed]);
    before = detail;
  }
  assert.deepEqual(shrunk, [[5, 0], [8, 1], [13, 0]]);
  assert.deepEqual(before, [128, ...Array(9).fill(256), 128, 128, 128]);
});

test('#2167 detail is never below an even division of the atlas', () => {
  for (const [count, least] of [[1, 512], [2, 512], [3, 256], [10, 256], [11, 128], [16, 128]])
    assert.ok(Math.min(...draw(new ShadowAtlas(2048), lamps(count)).detail) >= least, `${count} lamps`);
});

test('#2167 lights that went out yield first and return without a redraw', () => {
  const atlas = new ShadowAtlas(2048), all = lamps(4);
  draw(atlas, all.slice(0, 2));
  assert.deepEqual(draw(atlas, all.slice(0, 1)).drawn, []);
  assert.deepEqual(draw(atlas, all.slice(0, 2)).drawn, []);
  draw(atlas, all.slice(0, 1));
  assert.deepEqual(draw(atlas, [all[0], all[2]]), { drawn: ['lamp-2'], detail: [512, 512] });
  assert.deepEqual(draw(atlas, all.slice(0, 3)).drawn, ['lamp-1'], 'its space was reused');
});

test('#2167 a single window takes the whole atlas and shares it with the first lamp', () => {
  const atlas = new ShadowAtlas(2048);
  assert.deepEqual(atlas.update([sun(0)])[0].regions, [[0, 0, 2048]]);
  draw(atlas, [sun(0)]);
  assert.deepEqual(draw(atlas, [sun(0), lamp(0)]), { drawn: ['sun-0', 'lamp-0'], detail: [256, 512] });
  assert.deepEqual(draw(atlas, [sun(0), lamp(0), lamp(1)]).drawn, ['lamp-1']);
  const moved = draw(atlas, [sun(1), lamp(0), lamp(1)]);
  assert.deepEqual(moved.drawn, ['sun-1'], 'a moving sun leaves lamps alone');
  draw(atlas, [sun(1)]);
  assert.equal(atlas.improve(), true);
  assert.equal(atlas.improve(), false);
  assert.deepEqual(draw(atlas, [sun(1)]), { drawn: ['sun-1'], detail: [512] });
});

test('#2167 a full atlas reports that it cannot hold the lights', () => {
  assert.throws(() => new ShadowAtlas(4).update(lamps(3)), RangeError);
});
