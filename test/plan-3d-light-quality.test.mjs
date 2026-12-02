import assert from 'node:assert/strict';
import test from 'node:test';
import { lightMaskTileSize, LIGHT_MASK_MAX_EDGE, LIGHT_MASK_PAD } from '../test-build/plan-3d-light-quality.js';
import { gridVisualUnits } from '../test-build/grid-scale.js';

test('a physically identical room gets the same light detail on centimetre, imperial and coarse grids', () => {
  const tiles = [1, 2.54, 5, 10, 1000].map(cell => {
    const unit = gridVisualUnits(1, cell);
    return lightMaskTileSize([420 * unit, 310 * unit], unit, 1);
  });
  assert.equal(new Set(tiles).size, 1);
  assert.ok(420 / (tiles[0] - LIGHT_MASK_PAD * 2) <= 1,
    'a normal room preserves sub-centimetre mask detail instead of a fixed 128-pixel image');
});

test('a large source radius cannot allocate an unbounded mask atlas', () => {
  for (const count of [1, 4, 17, 64, 200, 1024, 4096]) {
    const tile = lightMaskTileSize([1e7, 1e7], 1, count);
    const edge = Math.ceil(Math.sqrt(count)) * tile;
    assert.ok(edge <= LIGHT_MASK_MAX_EDGE, `${count} sources: ${edge}`);
    assert.ok(tile > 2 * LIGHT_MASK_PAD, 'each bounded tile retains a receiving area');
  }
});

test('mask quality follows physical coverage with stable power-of-two allocations', () => {
  const small = lightMaskTileSize([100, 80], 1, 1);
  const large = lightMaskTileSize([420, 310], 1, 1);
  assert.ok(large > small);
  assert.equal(lightMaskTileSize([421, 311], 1, 1), large, 'small geometric changes do not churn textures');
});
