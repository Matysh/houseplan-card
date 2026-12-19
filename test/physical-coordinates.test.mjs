import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  centimetresPerCell, centimetresToNormalized, normalizedToCentimetres,
  centimetresToRender, renderToCentimetres,
  CM_PER_PLAN_UNIT, planLengthFromCm, planLengthToCm, renderLengthFromCm, renderLengthToCm,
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

test('#1849: a single working frame matches the migrated physical coordinates without rounding', () => {
  const { span_cm, vectors } = JSON.parse(readFileSync(new URL('./fixtures/1849-coordinate-frame.json', import.meta.url)));
  assert.equal(CM_PER_PLAN_UNIT, span_cm);
  const equal = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} ≠ ${expected}`);
  for (const { working, cm } of vectors) {
    for (const [i, coordinate] of working.entries()) {
      equal(planLengthToCm(coordinate), cm[i]);
      equal(planLengthFromCm(cm[i]), coordinate);
      equal(renderLengthToCm(renderLengthFromCm(cm[i])), cm[i]);
    }
  }
});
