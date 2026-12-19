import test from 'node:test';
import assert from 'node:assert/strict';
import {
  centimetresPerCell, centimetresToNormalized, normalizedToCentimetres,
  centimetresToRender, renderToCentimetres,
} from '../test-build/physical-coordinates.js';
import { spaceModels } from '../test-build/space-geometry.js';

test('#1843: a versioned floor uses centimetres independently of UI units, step and shadow field', () => {
  assert.equal(centimetresPerCell({}), 5);
  assert.equal(centimetresPerCell({ cell_cm: 2.54 }), 2.54);
  for (const settings of [{ imperial: true, snap: 2.54 }, { imperial: false, snap: 10 }]) {
    for (const shadow of [{}, { cell_cm: 5 }, { cell_cm: 1 }]) {
      const floor = { id: 's', coordinate_version: 1, rooms: [], ...shadow };
      assert.equal(centimetresPerCell(floor), 1);
      assert.equal(spaceModels({ spaces: [floor], settings })[0].cellCm, 1);
    }
  }
});

test('#1843: physical and render distances round-trip without quantizing', () => {
  for (const cm of [0, -0.1, 123.04, -3289.102]) {
    for (const scale of [0.1, 1, 1.37, 2.54, 5]) {
      const position = centimetresToNormalized(cm, scale);
      assert.ok(Math.abs(position * 240 * scale - cm) < 1e-9);
      assert.ok(Math.abs(normalizedToCentimetres(position, scale) - cm) < 1e-9);
      assert.ok(Math.abs(renderToCentimetres(centimetresToRender(cm, scale), scale) - cm) < 1e-9);
    }
  }
});
