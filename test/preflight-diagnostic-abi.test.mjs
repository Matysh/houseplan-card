import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticPhysicalArgs } from '../scripts/preflight-diagnostic-abi.mjs';
import { prepareSourcePhysicalGeometryInputs } from '../test-build/plan-geometry-preflight.js';
import { spaceModels } from '../test-build/space-geometry.js';
import { wallBodiesGeometry } from '../test-build/wall-thickness.js';

test('#1849 direct diagnostics send matching arguments to each compiled ABI', () => {
  const raw = { id: 'case', coordinate_version: 1, rooms: [],
    wall_columns: [{ id: 'column', shape: 'square', center: [.5, .5], cm: 30 }] };
  const space = spaceModels({ spaces: [raw] })[0];
  const input = prepareSourcePhysicalGeometryInputs(raw, space);
  assert.equal(Object.hasOwn(input, 'cellCm'), false);
  assert.deepEqual(diagnosticPhysicalArgs(input), [1 / 240, 1000 / 240, 1000]);
  const result = wallBodiesGeometry(space.rooms, input.walls, input.openCuts, input.roomOpenings,
    ...diagnosticPhysicalArgs(input), input.physicalBodies);
  assert.equal(result.status, 'ok');
  assert.ok(result.geom.length > 0, 'the calibration column must produce actual masonry');
  assert.ok(result.geom.flat(2).every(point => point.every(Number.isFinite)));
  assert.deepEqual(diagnosticPhysicalArgs({ wallKeyPitch: 1 / 240, cellCm: 5, gridPitch: 1000 / 240, coordScale: 1000 }),
    [1 / 240, 5, 1000 / 240, 1000]);
  assert.throws(() => diagnosticPhysicalArgs({ ...input, unitsPerCm: NaN }), /Invalid diagnostic physical projection/);
});
