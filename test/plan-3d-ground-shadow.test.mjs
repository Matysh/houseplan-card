import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, BoxGeometry, Group, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { blurAlpha, exteriorSunOf, groundShadowBounds, houseBodies, outdoorModels, shadowSlope, stampTriangle } from '../test-build/plan-3d-ground-shadow.js';
import { CardPlan3d } from '../test-build/card-plan-3d.js';
import { planSky } from '../test-build/plan-3d-sky.js';
import { freeCameraClipRange } from '../test-build/plan-3d-free-camera.js';
import { RENDER_UNITS_PER_CM as cm } from '../test-build/physical-coordinates.js';

const source = { azimuth: 90, elevation: 45, color: [1, 1, 1], intensity: .8, haze: .1 };
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: ${actual} ≠ ${expected}`);
const square = (x, y, size) => [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]];

test('#2166 only the real sun above the horizon and a known north give a direction', () => {
  assert.ok(exteriorSunOf(source, 0));
  assert.equal(exteriorSunOf({ ...source, lunar: 1 }, 0), undefined, 'the Moon casts nothing outside');
  assert.equal(exteriorSunOf(source, null), undefined, 'an unknown north is not guessed');
  assert.equal(exteriorSunOf({ ...source, elevation: -2 }, 0), undefined);
  assert.equal(exteriorSunOf({ ...source, intensity: 0 }, 0), undefined);
  assert.equal(exteriorSunOf(undefined, 0), undefined);
});

test('#2166 the scene sky feeds the shadow, also with a constant 3D light', () => {
  const at = (elevation, ...rest) => exteriorSunOf(planSky({ states: { 'sun.sun': { state: elevation > 0 ? 'above_horizon' : 'below_horizon',
    attributes: { azimuth: 180, elevation, rising: false } } } }, undefined, undefined, new Date('2026-06-01T12:00:00Z'), ...rest).source, 0);
  assert.ok(at(40).power > at(6).power && at(6).power > at(4).power, 'the shadow fades with the direct light');
  assert.equal(at(2), undefined);
  assert.equal(at(-20), undefined);
  assert.equal(at(40, false, 'night').elevation, 40, 'constant light fixes the ambience, not the sun');
});

test('#2166 a shadow points away from the sun relative to north and has a limited length', () => {
  const slope = (north, azimuth = 90, elevation = 45) => shadowSlope(exteriorSunOf({ ...source, azimuth, elevation }, north));
  // North at the top of the plan: an eastern sun throws the shadow to the left.
  assert.ok(slope(0)[0] < -.5); near(slope(0)[1], 0, 'due west');
  const turned = slope(90);
  near(turned[0], 0, 'the plan turned by 90°');
  near(Math.abs(turned[1]), Math.abs(slope(0)[0]), 'the same length');
  let last = 0;
  for (const elevation of [80, 60, 30, 10, 4, .5]) {
    const length = Math.hypot(...slope(0, 90, elevation));
    assert.ok(length > last && length <= 2.4, `${elevation}°: ${length}`);
    last = length;
  }
  assert.deepEqual(shadowSlope(undefined), [0, 0]);
});

const asset = (size = [2, 1, 1]) => {
  const scene = new Group(), body = new Mesh(new BoxGeometry(...size));
  body.position.set(size[0] / 2, size[1] / 2, size[2] / 2);
  scene.add(body);
  return { scene, size, min: [0, 0, 0] };
};
const place = (overrides = {}, scale = [100, 100, 100]) => ({ asset: asset(), scale,
  shape: { id: 'car', asset_id: 'car', x: .5, y: .5, w: .2, h: .1, elevation_cm: 0, height_cm: 100 / cm, ...overrides } });

test('#2166 models outside or across the outline cast, models indoors do not', () => {
  const pick = (x, more) => outdoorModels([place({ x, ...more })], [square(0, 0, 1000)], 1000, 1000).length;
  assert.equal(pick(.4), 0, 'indoors');
  assert.equal(pick(.9), 1, 'across the wall');
  assert.equal(pick(1.5), 1, 'outdoors');
  assert.equal(pick(1.5, { elevation_cm: -10 }), 0, 'below the floor');
  const courtyard = [[...square(0, 0, 1000), [[400, 400], [600, 400], [600, 600], [400, 600], [400, 400]]]];
  assert.equal(outdoorModels([place({ x: .4, y: .45 })], courtyard, 1000, 1000).length, 1, 'a courtyard is outdoors');
});

test('#2166 a turned, mirrored and lifted model keeps its drawn size', () => {
  const [model] = outdoorModels([place({ x: 2, angle: 90, elevation_cm: 30 }, [-100, 50, 100])], [square(0, 0, 1000)], 1000, 1000);
  near(model.width, -200, 'mirrored width');
  near(model.rx, 50, 'turned half width');
  near(model.ry, 100, 'turned half depth');
  near(model.bottom, 30 * cm, 'bottom');
  near(model.top, 30 * cm + 50, 'drawn height, not the configured one');
});

test('#2166 walls and closed openings cast, a terrace and an open passage do not', () => {
  const face = { selectedStart: [0, 0], selectedEnd: [10, 0], oppositeEnd: [10, 5], oppositeStart: [0, 5] };
  const opening = type => ({ type, wallHeight: 250, face });
  assert.deepEqual(houseBodies({ walls: [square(0, 0, 10)], openings: [opening('passage')] }, 250).map(b => b.height), [250]);
  assert.equal(houseBodies({ walls: [], openings: [opening('door'), opening('gate'), opening('window')] }, 250).length, 4);
  const low = houseBodies({ walls: [], openings: [], wallHeightFootprints: [{ height: 90, geometry: [square(0, 0, 9)] },
    { height: 250, geometry: [square(0, 0, 4)] }] }, 250);
  assert.deepEqual(low.map(b => b.height), [90, 250], 'every wall keeps its own height');
});

test('#2166 every soft edge ends inside the texture', () => {
  const floor = [square(0, 0, 1000)], sun = exteriorSunOf({ ...source, elevation: 8 }, 0);
  const plain = { floor, scale: 1, outside: false, house: [], models: [] };
  const base = groundShadowBounds(plain);
  assert.equal(base.x, -20);
  const contact = groundShadowBounds({ ...plain, light: {} });
  near(contact.x, -65 * cm, 'contact halo');
  const house = groundShadowBounds({ ...plain, light: { sun }, house: [{ polygons: floor, height: 250 }] });
  assert.ok(house.x < 250 * shadowSlope(sun)[0], 'grows along the shadow');
  assert.ok(house.x + house.w - 1000 < (-house.x) / 2, 'towards the sun only the penumbra is added');
  const tree = outdoorModels([place({ x: 1.2 }, [100, 2000, 100])], floor, 1000, 1000);
  const tall = groundShadowBounds({ ...plain, light: { sun }, models: tree });
  const tip = tree[0].x - tree[0].rx + 2000 * shadowSlope(sun)[0];
  assert.ok(tall.x < tip - 3 * .046 * 2000, 'a model taller than the house keeps its penumbra');
  assert.equal(groundShadowBounds({ ...plain, floor: [] }), undefined);
});

test('#2166 a wall apart from the floor keeps its whole shadow inside the texture', () => {
  const floor = [square(0, 0, 1000)], sun = exteriorSunOf({ ...source, elevation: 45 }, 0);
  const bounds = house => groundShadowBounds({ floor, scale: 1, outside: false, models: [], light: { sun }, house });
  const house = { polygons: floor, height: 250 };
  // The sun is in the east: a fence there throws its shadow back towards the house.
  const fence = bounds([house, { polygons: [[[[1600, 200], [1610, 200], [1610, 800], [1600, 800], [1600, 200]]]], height: 140 }]);
  assert.ok(fence.x + fence.w > 1610 + 20, 'the foot of the fence and its penumbra');
  // Every wall is softened by the blur of the highest, so a low one needs the same margin.
  const penumbra = shadowSlope(sun)[0] * 250 - bounds([house]).x;
  const parapet = bounds([house, { polygons: [square(1000, 0, 400)], height: 1 }]);
  near(parapet.x + parapet.w, 1400 + penumbra, 'a low wall beyond the high one');
});

test('#2166 stamping ignores winding, clips, and never loses a tiny triangle', () => {
  const draw = (...points) => { const cover = new Uint8Array(100); stampTriangle(cover, 10, 10, points); return cover; };
  const sum = cover => cover.reduce((a, b) => a + b, 0);
  const front = draw(0, 0, 10, 0, 0, 10);
  assert.deepEqual(draw(0, 0, 0, 10, 10, 0), front);
  assert.ok(Math.abs(sum(front) - 50) <= 6);
  assert.equal(sum(draw(4.1, 4.1, 4.2, 4.1, 4.1, 4.2)), 1);
  assert.equal(sum(draw(-50, -50, 60, -50, 5, 90)), 100);
  assert.equal(sum(draw(20, 20, 30, 20, 20, 30)), 0);
});

test('#2166 the WebKit blur keeps the mass and has no hard edge', () => {
  const size = 41, data = new Uint8ClampedArray(size * size * 4);
  for (let y = 13; y < 28; y++) for (let x = 13; x < 28; x++) data[(y * size + x) * 4 + 3] = 255;
  const mass = () => data.reduce((sum, value, i) => i % 4 === 3 ? sum + value : sum, 0);
  const before = mass();
  blurAlpha(data, size, size, 3);
  assert.ok(Math.abs(mass() / before - 1) < .03);
  const row = Array.from({ length: size }, (_, x) => data[(20 * size + x) * 4 + 3]);
  for (let i = 1; i < size; i++) assert.ok(Math.abs(row[i] - row[i - 1]) < 45, `step at ${i}`);
  assert.equal(row[0], 0);
  assert.equal(data[(20 * size + 20) * 4], 0, 'colour channels are untouched');
});

test('#2166 a long shadow moves the far plane only', () => {
  const camera = new PerspectiveCamera();
  camera.position.set(0, 500, 1000); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
  const house = new Box3(new Vector3(-200, 0, -200), new Vector3(200, 200, 200));
  const shadow = new Box3(new Vector3(-900, 0, -2000), new Vector3(900, 0, 700));
  const plain = freeCameraClipRange(camera, house, 1), extended = freeCameraClipRange(camera, house, 1, Infinity, shadow);
  assert.equal(extended.near, plain.near);
  assert.ok(extended.far > plain.far + 1000);
});

test('#2166 the picture kept for the next start has contact shadows but no sun of its hour', () => {
  const sources = { floorInk: () => undefined, rooms: () => [], panels: () => [] };
  const preview = world => {
    const card = new CardPlan3d({});
    card.presentation = { world };
    card.prepareStartupPreview(sources);
    return card.startupSource().world.exterior;
  };
  assert.deepEqual(preview({ exterior: { sun: exteriorSunOf(source, 0) } }), {});
  assert.equal(preview({}), undefined);
});
