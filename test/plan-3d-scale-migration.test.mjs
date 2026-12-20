// #1842 / #1843: compare actual server output with the old physical scene,
// using the 2D camera and a Three.js ray against the rendered room triangles.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Mesh, Raycaster, Vector2 } from 'three';
import { GRID_PITCH, NORM_W } from '../test-build/canvas-constants.js';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';
import { RENDER_UNITS_PER_CM, renderLengthFromCm } from '../test-build/physical-coordinates.js';
import { clientToScenePoint, isoCameraFor, isoWallSectionHeightCm, isoPerspectiveCamera, projectedFrame } from '../test-build/iso-projection.js';
import { fitView, pointStrictlyInside } from '../test-build/logic.js';
import { plan3dCamera, plan3dPointAtHeight, planWorldPoint } from '../test-build/plan-3d-camera.js';
import { planPrismMesh } from '../test-build/plan-3d-mesh.js';
import { spaceFrame, spaceModels } from '../test-build/space-geometry.js';
import { framePercent } from '../test-build/view-frame.js';
import { cameraTargetAtAnchor } from '../test-build/viewport-transition.js';

const stage = { left: 21, top: 46, width: 900, height: 640 };
const sample = { west: [-85, -20], east: [75, 35] }; // cm
// The backend test verifies these pairs against the migration on every run.
const scenes = JSON.parse(readFileSync(new URL('./fixtures/plan-3d-scale-migration.json', import.meta.url), 'utf8'));

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, actual + ' != ' + expected);
function observe([source, positions], yaw, zoom, reference) {
  const { config, layout } = projectViewPlanPair(source, positions);
  const [model] = spaceModels(config);
  const cm = 1 / RENDER_UNITS_PER_CM;
  const bounds = spaceFrame(model);
  const height = renderLengthFromCm(isoWallSectionHeightCm(config.spaces[0]));
  const preset = yaw === null ? null : isoCameraFor(yaw);
  const frame = preset ? projectedFrame({ rect: bounds, wallHeight: height },
    isoPerspectiveCamera(preset, bounds, bounds, height)) : bounds;
  const fit = fitView([frame.x, frame.y, frame.w, frame.h], stage.width / stage.height);
  const view = cameraTargetAtAnchor({ zoom: 1, viewBox: fit }, zoom, fit, stage.width, stage.height, 405, 304).viewBox;
  const camera = preset && plan3dCamera(preset, bounds, bounds, height, view);
  const screen = (point, z = 0) => {
    if (!camera) return framePercent(point, view).map(n => n / 100);
    const v = planWorldPoint(...point, z).project(camera);
    return [(v.x + 1) / 2, (1 - v.y) / 2];
  };
  const meshes = camera && model.rooms.map(room => {
    const mesh = new Mesh(planPrismMesh([[room.poly]], -1, 0));
    mesh.name = room.id;
    return mesh;
  });
  const result = {};
  for (const room of model.rooms) {
    const label = layout['rl_' + room.id];
    const location = screen([label.x * NORM_W, label.y * NORM_W]);
    result[room.id] = [...location, ...room.poly.flatMap(p => [...screen(p), ...screen(p, height)])];
    // Pick the OLD pixel after migration too. Reprojecting and picking the
    // new location instead would hide a visually displaced room or label.
    const [x, y] = reference?.[room.id] ?? location;
    assert.ok(x > 0 && x < 1 && y > 0 && y < 1, 'sample on screen');
    const point = camera ? plan3dPointAtHeight(camera, x, y, 0)
      : clientToScenePoint([stage.left + x * stage.width, stage.top + y * stage.height], stage, view);
    point.forEach((v, i) => close(v * cm, sample[room.id][i]));
    assert.equal(model.rooms.find(r => pointStrictlyInside(point, r.poly))?.id, room.id);
    if (camera) {
      const ray = new Raycaster();
      ray.setFromCamera(new Vector2(2 * x - 1, 1 - 2 * y), camera);
      assert.equal(ray.intersectObjects(meshes)[0]?.object.name, room.id);
    }
  }
  return result;
}

test('#1842 migrated physical rooms keep 2D/3D framing, height, zoom anchor and picks', () => {
  for (const { before, after } of scenes) {
    assert.equal(after[0].spaces[0].coordinate_version, 1);
    for (const yaw of [null, 0, 45, 135]) for (const zoom of [.75, 1, 1.5]) {
      const reference = observe(before, yaw, zoom);
      const result = observe(after, yaw, zoom, reference);
      assert.deepEqual(Object.keys(result).sort(), Object.keys(sample).sort());
      for (const id of Object.keys(sample)) result[id].forEach((value, i) => close(value, reference[id][i]));
    }
  }
});
