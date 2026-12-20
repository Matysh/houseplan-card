import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneAreaToM2, viewCoordinateBasis, PLAN_FLOOR_EDGE_RENDER } from '../test-build/view-coordinate-basis.js';
import { sceneWallSectionHeight } from '../test-build/iso-projection.js';
import { SURFACE_GRAIN_PERIOD_METERS, grainShader } from '../test-build/plan-3d-surface-grain.js';
import { iconUnit, spaceModels } from '../test-build/space-geometry.js';
import { wallHatchSceneStep } from '../test-build/wall-thickness.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`);
const current = { id: 'floor', coordinate_version: 1, title: 'Floor', rooms: [],
  settings: { wall_section_height_cm: 137.25 } };

test('1850 model marks, device-size floor, cut height and grain have one physical size', () => {
  for (const cell_cm of [0.1, 1, 1.37, 2.54, 5, 100]) {
    const historical = { ...current, coordinate_version: undefined, cell_cm };
    const withShadow = { ...current, cell_cm };
    const before = viewCoordinateBasis(historical), after = viewCoordinateBasis(withShadow);
    assert.strictEqual(after, viewCoordinateBasis(current));
    const [oldIcon, newIcon] = [historical, withShadow].map(raw => iconUnit(spaceModels({ spaces: [raw] })[0]));
    near(oldIcon / before.sceneUnitsPerCm, newIcon / after.sceneUnitsPerCm);
    near(sceneWallSectionHeight(before, historical) / before.sceneUnitsPerCm, 137.25);
    near(sceneWallSectionHeight(after, withShadow) / after.sceneUnitsPerCm, 137.25);
    near(PLAN_FLOOR_EDGE_RENDER * before.canonicalToScene / before.sceneUnitsPerCm,
      PLAN_FLOOR_EDGE_RENDER / after.sceneUnitsPerCm);
    const oldArea = (125 * before.sceneUnitsPerCm) * (200 * before.sceneUnitsPerCm);
    const currentArea = (125 * after.sceneUnitsPerCm) * (200 * after.sceneUnitsPerCm);
    near(sceneAreaToM2(oldArea, before.sceneUnitsPerCm), 2.5);
    near(sceneAreaToM2(currentArea, after.sceneUnitsPerCm), 2.5);
  }
  assert.deepEqual(SURFACE_GRAIN_PERIOD_METERS, { floor: 3.2, wall: 0.64 });
  assert.match(grainShader('floor'), /uHpMeter \* 3\.20/);
  assert.match(grainShader('wall'), /uHpMeter \* 0\.64/);
});

test('1850 hatch spacing uses a 40-unit canonical mark and an explicit older projection', () => {
  const canon = viewCoordinateBasis(current), archive = viewCoordinateBasis({ cell_cm: 5 });
  assert.equal(wallHatchSceneStep(canon.canonicalToScene), 40);
  assert.equal(wallHatchSceneStep(archive.canonicalToScene), 8);
  near(wallHatchSceneStep(canon.canonicalToScene) / canon.sceneUnitsPerCm, 9.6);
  near(wallHatchSceneStep(archive.canonicalToScene) / archive.sceneUnitsPerCm, 9.6);
});
