import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GRID_IMPERIAL_CELL_CM,
  GRID_VISUAL_REFERENCE_CELL_CM,
  gridVisualScale,
  gridVisualUnits,
  wallThickHoverHalfUnits,
  wallNodeHitRadius, wallNodeRadius,
} from '../test-build/grid-scale.js';

const GRID_PITCH = 1000 / 240;

test('visual scale preserves the 5 cm reference and follows physical equivalence', () => {
  assert.equal(GRID_VISUAL_REFERENCE_CELL_CM, 5);
  assert.equal(gridVisualScale(5), 1);
  for (const cellCm of [1, 2.54, 10, 25]) {
    assert.equal(gridVisualScale(cellCm), 5 / cellCm);
    assert.equal(gridVisualUnits(2.5, cellCm), 2.5 * (5 / cellCm));
  }
});

test('invalid visual-scale inputs retain the legacy 5 cm appearance', () => {
  for (const value of [NaN, Infinity, -Infinity, 0, -1, undefined, null, '', '1', 'not-a-number']) {
    assert.equal(gridVisualScale(value), 1);
  }
});

test('wall thickness hover uses physical centimetres and keeps the visible outline for zero (#303)', () => {
  for (const cm of [3, 12.5, 50])
    assert.ok(Math.abs(wallThickHoverHalfUnits(cm) * 2 / GRID_PITCH - cm) < 1e-12);
  for (const cm of [0, -1, NaN, Infinity, -Infinity])
    assert.ok(Math.abs(wallThickHoverHalfUnits(cm) * 2 / GRID_PITCH - 15) < 1e-12);
});

test('imperial height fields use centimetres per inch independently of grid scale', () => {
  assert.equal(GRID_IMPERIAL_CELL_CM, 2.54);
});


test('node hit radius includes the complete physical circle/stroke and keeps a 12px minimum (#1259)', () => {
  for (const units of [0.1, 1, 5, 25]) {
    const radius = wallNodeHitRadius(units);
    assert.equal(radius, Math.max(12 * units, wallNodeRadius() + 2 * units));
    assert.ok(radius >= 12 * units);
    assert.ok(radius >= wallNodeRadius() + 2 * units);
  }
});
