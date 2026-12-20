import { archivedSceneProjection } from './helpers/archived-scene-projection.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneAreaToM2, CANONICAL_VIEW_BASIS, PLAN_FLOOR_EDGE_RENDER } from '../test-build/view-coordinate-basis.js';
import { sceneWallSectionHeight } from '../test-build/iso-projection.js';
import { SURFACE_GRAIN_PERIOD_METERS, grainShader } from '../test-build/plan-3d-surface-grain.js';
import { iconUnit, markerPos, spaceModels } from '../test-build/space-geometry.js';
import { ViewPlanProjection, projectViewPlanPair, projectRadarViewFrames } from '../test-build/view-source-coordinates.js';
import { DemandSpaceModels } from '../test-build/demand-space-models.js';
import { floorCacheKeys } from '../test-build/floor-cache-key.js';
import { RENDER_UNITS_PER_CM } from '../test-build/physical-coordinates.js';
import { wallHatchSceneStep } from '../test-build/wall-thickness.js';
import { resolveZeroWalls } from '../test-build/zero-walls.js';
import { GRID_PITCH, NORM_W } from '../test-build/canvas-constants.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} vs ${b}`);
const current = { id: 'floor', coordinate_version: 1, title: 'Floor', rooms: [],
  settings: { wall_section_height_cm: 137.25 } };

test('1850 model marks, device-size floor, cut height and grain have one physical size', () => {
  for (const cell_cm of [0.1, 1, 1.37, 2.54, 5, 100]) {
    const historical = { ...current, cell_cm };
    delete historical.coordinate_version;
    const withShadow = { ...current, cell_cm: 1 };
    const before = archivedSceneProjection(cell_cm), after = CANONICAL_VIEW_BASIS;
    const [oldIcon, newIcon] = [historical, withShadow].map(raw => iconUnit(spaceModels({ spaces: [raw] })[0]));
    near(oldIcon, newIcon);
    near(newIcon / after.sceneUnitsPerCm, 1200);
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
  const canon = CANONICAL_VIEW_BASIS, archive = archivedSceneProjection(5);
  assert.equal(wallHatchSceneStep(canon.canonicalToScene), 40);
  assert.equal(wallHatchSceneStep(archive.canonicalToScene), 8);
  near(wallHatchSceneStep(canon.canonicalToScene) / canon.sceneUnitsPerCm, 9.6);
  near(wallHatchSceneStep(archive.canonicalToScene) / archive.sceneUnitsPerCm, 9.6);
});

test('1855 icon size and device placement agree for direct, lazy and reused floors', () => {
  const historical = { id: 'floor', title: 'Floor', rooms: [],
    view_box: [.1, -.2, 1, .9], partitions: [{ id: 'p', a: [0, 0], b: [.075, 0], cm: 25 }],
    plan_url: '/local/plan.svg', plan_aspect: 2, plan_x: .1, plan_y: -.08,
    openings: [{ id: 'o', x: .03125, y: 0, length: .05, angle: 15, type: 'window' }],
    decor: [{ id: 'd', kind: 'text', x: .25, y: .375, size: 's', width: 3 }],
    stairs: [{ id: 's', kind: 'straight', x: .15, y: .125, width: .075, length: .3 }],
    led_strips: [{ id: 'l', points: [[.1, .2], [.3, .4]], glow_cm: 125 }],
  };
  const mkPair = { spaces: [historical], markers: [{ id: 'm', space: 'floor' }], settings: {} };
  const layout = { m: { s: 'floor', x: .123, y: .875 } };
  const original = structuredClone({ mkPair, layout });
  const reader = new ViewPlanProjection();
  const projected = reader.read(mkPair, layout);
  assert.strictEqual(reader.read(mkPair, layout), projected);
  const config = projected.config, raw = config.spaces[0];
  assert.equal(raw.coordinate_version, 1);
  assert.deepEqual(raw.view_box, [.5, -1, 5, 4.5]);
  assert.deepEqual(raw.partitions[0], { id: 'p', a: [0, 0], b: [.375, 0], cm: 25 });
  assert.equal(raw.openings[0].length, .25);
  assert.equal(raw.openings[0].angle, 15);
  assert.deepEqual(raw.led_strips[0].points, [[.5, 1], [1.5, 2]]);
  assert.equal(raw.led_strips[0].glow_cm, 125);
  assert.equal(raw.stairs[0].length, 1.5);
  near(raw.decor[0].size_cm, 16.8);
  near(raw.decor[0].width_cm, 3.6);
  assert.deepEqual({ mkPair, layout }, original, 'read-only projection never adopts or writes the result');
  const current = projectViewPlanPair(config, projected.layout);
  assert.strictEqual(current.config, config);
  assert.strictEqual(current.layout, projected.layout);

  const direct = spaceModels(config)[0];
  const demand = new DemandSpaceModels();
  const [delayed] = demand.read(config);
  assert.equal(demand.work.builds, 0);
  assert.equal(iconUnit(direct), 1200 * RENDER_UNITS_PER_CM);
  assert.equal(iconUnit(delayed), iconUnit(direct));
  assert.deepEqual(delayed.partitions, direct.partitions);
  const [reused] = demand.read(structuredClone(config));
  assert.deepEqual(reused.partitions, direct.partitions);
  assert.equal(demand.work.builds, 1);
  for (const model of [direct, delayed, reused]) {
    const position = markerPos({ id: 'm', space: 'floor' }, projected.layout, config, {}, model);
    near(position.x, 615); near(position.y, 4375);
    assert.deepEqual(model.bg, direct.bg);
    assert.equal(iconUnit(model), 5000);
  }
  assert.notDeepEqual(floorCacheKeys(historical, historical), floorCacheKeys(raw, raw),
    'a legacy floor cache cannot replace the canonical frame');
  assert.deepEqual(floorCacheKeys(raw, raw),
    floorCacheKeys({ ...raw, cell_cm: undefined }, { ...raw, cell_cm: undefined }));
});

test('1855 open spans in a read-only archived floor retain their contour cuts', () => {
  const historical = {
    id: 'archive', title: 'Archived rooms', cell_cm: 5,
    rooms: [
      { id: 'left', poly: [[0, 0], [.5, 0], [.5, 1], [0, 1]] },
      { id: 'right', poly: [[.5, 0], [1, 0], [1, 1], [.5, 1]] },
    ],
    open_spans: [
      { a: [.5, .25], b: [.5, .75] },
      { a: [.5, .75], b: [.5, .7505] },
      { a: null, b: [.5, 1] },
    ],
  };
  const config = { spaces: [historical], markers: [], settings: {} };
  const source = structuredClone(config);
  const projected = projectViewPlanPair(config, {}).config;
  const [floor] = spaceModels(projected);
  const walls = resolveZeroWalls(projected.spaces[0], floor, NORM_W, GRID_PITCH * .02);
  assert.deepEqual(walls.contour, [[2500, 1250, 2500, 3750]]);
  assert.deepEqual(walls.transmissive, walls.contour);
  assert.deepEqual(config, source);
  assert.strictEqual(projectViewPlanPair(projected, {}).config, projected);
});

test('1855 refuses unsupported coordinate versions and ambiguous old positions', () => {
  const source = { spaces: [current, { ...current, id: 'legacy', coordinate_version: 2 },
    { id: 'archive', title: 'Archive', rooms: [], cell_cm: 2.54 }], markers: [], settings: {} };
  const { config, layout } = projectViewPlanPair(source, { orphan: { x: .5, y: .5 },
    old: { s: 'archive', x: .5, y: .5 }, unknown: { s: 'legacy', x: 1, y: 1 } });
  assert.deepEqual(config.spaces.map(space => space.id), ['floor', 'archive']);
  assert.deepEqual(layout, { old: { s: 'archive', x: 1.27, y: 1.27 } });
});


test('1855 transforms paired legacy calibration and radar payloads in the owning source frames', () => {
  const config = {
    spaces: [ { id: 'legacy', cell_cm: 5 }, { id: 'other', cell_cm: 2 } ],
    markers: [{ id: 'm', space: 'legacy', vacuum: {
      calibration: { local: [1, 0, .1, 0, 1, .2] },
      map_routes: [{ space: 'other', calibration: [1, 0, .3, 0, 1, .4] }],
    }, radar: { version: 1, mount: { x: .1, y: .2, heading_deg: 30 }, calibration: {
      cell_cm: 5, refs: [{ plan: { x: .4, y: .6 }, sensor: { x: .01, y: .02 } }],
    } } }],
  };
  const layouts = { m: { s: 'legacy', x: .2, y: .4,
    contact_basis: { at: { x: .2, y: .4 }, diameter: .08, box: [.1, -.2, .3, -.4] },
  } };
  const result = projectViewPlanPair(config, layouts);
  const marker = result.config.markers[0];
  assert.deepEqual(marker.vacuum.calibration.local, [5, 0, .5, 0, 5, 1]);
  assert.deepEqual(marker.vacuum.map_routes[0].calibration, [2, 0, .6, 0, 2, .8]);
  assert.deepEqual(marker.radar.mount, { x: .5, y: 1, heading_deg: 30 });
  assert.deepEqual(marker.radar.calibration.refs[0], { plan: { x: 2, y: 3 }, sensor: { x: .01, y: .02 } });
  assert.equal(marker.radar.calibration.cell_cm, 1);
  assert.deepEqual(result.layout.m.contact_basis, { at: { x: 1, y: 2 }, diameter: .4, box: [.5, -1, 1.5, -2] });
  const emitted = [{ targets: [{ x: .2, y: .4 }], ranges: [{ x: .1, y: .2, radius: .4,
    segments: [[[.1, .2], [.4, .6]]] }], zones: [{ polygon: [[.1, .2], [.4, .6]] }] }];
  assert.deepEqual(projectRadarViewFrames(config, 'legacy', emitted), [{
    targets: [{ x: 1, y: 2 }], ranges: [{ x: .5, y: 1, radius: 2, segments: [[[.5, 1], [2, 3]]] }],
    zones: [{ polygon: [[.5, 1], [2, 3]] }],
  }]);
  assert.strictEqual(projectRadarViewFrames(result.config, 'legacy', emitted), emitted);
  assert.deepEqual(emitted[0].targets, [{ x: .2, y: .4 }]);
});
