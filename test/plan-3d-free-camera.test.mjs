import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { isoCameraFor, isoDisplayWallHeight } from '../test-build/iso-projection.js';
import { plan3dCamera, plan3dFloorFrustum, plan3dPointAtHeight } from '../test-build/plan-3d-camera.js';
import { Plan3dFreeCamera } from '../test-build/plan-3d-free-camera.js';
import { glideShare, orbitCoastStep, orbitReleaseVelocity, PLAN_3D_GLIDE } from '../test-build/plan-3d-inertia.js';
import { markerHeightDraftValid, markerHeightFields, markerHeightGeometry, markerHeightLimitCm } from '../test-build/marker-height.js';

const bounds = { x: 100, y: 80, w: 1100, h: 700 };
const crop = { x: -20, y: 60, w: 900, h: 520 };
const aspect = crop.w / crop.h;
const cm = .6, section = 84;
const eye = turn => plan3dCamera(isoCameraFor(turn), bounds, bounds, section, crop);
const make = (turn = 0, pose) => new Plan3dFreeCamera(eye(turn), cm, bounds, aspect, pose);
const approximate = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} != ${b}`);
const reference = [[110, 0, 90], [500, 70, 300], [950, 60, 650]];

test('floor raster footprint reaches the real far plane even when the horizon crosses the view', () => {
  const camera = new PerspectiveCamera(90, 1, 1, 80);
  camera.position.set(123000, 20, -212000);
  camera.updateMatrixWorld(true);
  assert.equal(plan3dPointAtHeight(camera, 0, 0, 0), undefined, 'the top rays never meet the floor');
  const footprint = plan3dFloorFrustum(camera, 0);
  assert.equal(footprint.length, 4);
  const xs = footprint.map(([x]) => x), zs = footprint.map(([, z]) => z);
  approximate(Math.min(...xs), 122920);
  approximate(Math.max(...xs), 123080);
  approximate(Math.min(...zs), -212080);
  approximate(Math.max(...zs), -212020);
  assert.deepEqual(plan3dFloorFrustum(camera, -100), [], 'a wholly invisible plane needs no tiles');
});

test('floor raster footprint preserves every visible corner at presets and free-camera rotations', () => {
  for (const turn of [0, 45, 90, 180, 270]) {
    const free = make(turn);
    free.orbit(37, -23, 900, 520);
    for (const camera of [eye(turn), free.update(aspect)]) {
      const footprint = plan3dFloorFrustum(camera, 0);
      let visible = 0;
      for (const x of [0, 1]) for (const y of [0, 1]) {
        const expected = plan3dPointAtHeight(camera, x, y, 0);
        if (!expected) continue;
        visible++;
        assert.ok(footprint.some(point => Math.hypot(point[0] - expected[0], point[1] - expected[1]) < 1e-6));
      }
      assert.ok(visible >= 2);
    }
  }
});
function sameScreenPoints(a, b) {
  for (const point of reference) {
    const first = new Vector3(...point).project(a), second = new Vector3(...point).project(b);
    approximate(first.x, second.x);
    approximate(first.y, second.y);
  }
}

test('#1650: entering free navigation or landing on a preset preserves its off-axis frame', () => {
  for (const yaw of [0, 45, 90, 135, 180, 225, 270, 315]) {
    for (const zoom of [.75, 1.5]) {
      const saved = { ...crop, w: crop.w / zoom, h: crop.h / zoom };
      const fixed = plan3dCamera(isoCameraFor(yaw), bounds, bounds, section, saved);
      const free = new Plan3dFreeCamera(fixed, cm, bounds, aspect);
      sameScreenPoints(fixed, free.camera);
      const target = free.state();
      free.orbit(190, -150, 900, 520);
      free.update(aspect);
      free.pan(80, 40, 900, 520);
      free.dolly(12, .6, .4);
      const moving = free.state();
      let distance = Infinity;
      for (let frame = 0; frame <= 20; frame++) {
        free.interpolate(moving, target, frame / 20, aspect);
        const camera = free.update(aspect);
        const remaining = camera.position.distanceTo(fixed.position);
        assert.ok(remaining <= distance + 1e-8);
        distance = remaining;
      }
      sameScreenPoints(fixed, free.camera);
    }
  }
});

test('#1650: rotate over the pole and cross the starting optical focus without reversing', () => {
  const free = make();
  free.orbit(900, 100000, 900, 520);
  assert.equal(free.altitude, 90);
  assert.ok(free.update(aspect).matrixWorld.elements.every(Number.isFinite));
  const inside = free.state();
  Object.assign(inside, { position: [1100, 100, 430], focus: [1080, 100, 430], yaw: Math.PI / 2, elevation: 0 });
  const walk = make(0, inside);
  walk.update(aspect, new Box3(new Vector3(100, 0, 80), new Vector3(1200, 180, 780)));
  const forward = walk.camera.getWorldDirection(new Vector3());
  for (let step = 0; step < 75; step++) {
    walk.dolly(1, .5, .5);
    walk.update(aspect);
  }
  assert.ok(walk.camera.position.x < 300, 'passes the original focus and two interior boundaries');
  assert.ok(walk.camera.position.y >= 120 * cm);
  approximate(walk.camera.getWorldDirection(new Vector3()).angleTo(forward), 0);
  assert.equal(walk.camera.near, cm);
});

test('#1775: pinch follows finger span about the same point regardless of sample count', () => {
  for (const samples of [1, 12, 60]) {
    const free = make(45);
    const initial = free.camera.clone();
    const anchor = new Vector3(.3, -.2, .5).unproject(initial);
    const direction = initial.getWorldDirection(new Vector3());
    const depth = initial.position.distanceTo(new Vector3(...free.state().focus));
    anchor.sub(initial.position).multiplyScalar(depth / anchor.dot(direction)).add(initial.position);
    const right = new Vector3(1, 0, 0).applyQuaternion(initial.quaternion);
    const point = anchor.clone().addScaledVector(right, 50);
    const span = point.clone().project(initial).x - .3;
    let previous = 110;
    for (const end of [150, 110, 70, 110]) {
      const start = previous;
      for (let i = 1; i <= samples; i++) {
        const width = start + (end - start) * i / samples;
        free.pinch(width / previous, .65, .6);
        free.update(aspect);
        previous = width;
      }
      const center = anchor.clone().project(free.camera);
      approximate(center.x, .3);
      approximate(center.y, -.2);
      approximate((point.clone().project(free.camera).x - center.x) / span, end / 110);
    }
    sameScreenPoints(initial, free.camera);
  }
});

test('#1775: pinching near eye height still advances beyond the old focus', () => {
  const pose = make().state();
  Object.assign(pose, { position: [1100, 120 * cm, 430], focus: [1080, 120 * cm, 430], yaw: Math.PI / 2, elevation: 0 });
  const walk = make(0, pose);
  for (let i = 0; i < 8; i++) {
    walk.pinch(2, .5, .5);
    walk.update(aspect);
    assert.ok(walk.camera.position.y >= 120 * cm);
  }
  assert.ok(walk.camera.position.x < 600);
});

test('#2141 a wheel or pinch stays at the chosen wall angle when the optical camera levels out', () => {
  const close = new PerspectiveCamera(65, aspect, 1, 2000);
  close.position.set(550, 150, 500);
  close.lookAt(750, 0, 330);
  const direction = new Vector3();
  for (const zoom of [
    free => free.dolly(12, .5, .5),
    free => free.pinch(3, .5, .5),
  ]) {
    const free = new Plan3dFreeCamera(close, 1, bounds, aspect);
    const chosen = free.wallCutDirection(new Vector3());
    approximate(chosen.angleTo(close.getWorldDirection(direction)), 0);

    const opticalAltitude = free.altitude;
    zoom(free);
    free.update(aspect);
    assert.ok(free.altitude < opticalAltitude, 'the real camera levels out near its floor');
    approximate(free.wallCutDirection(direction).distanceTo(chosen), 0);
    free.orbit(0, 0, crop.w, crop.h);
    approximate(free.wallCutDirection(direction).distanceTo(chosen), 0);

    const saved = JSON.parse(JSON.stringify(free.state()));
    const restored = new Plan3dFreeCamera(free.camera, 1, bounds, aspect, saved);
    approximate(restored.wallCutDirection(direction).distanceTo(chosen), 0);
    restored.orbit(90, -80, crop.w, crop.h);
    const optical = restored.update(aspect).getWorldDirection(new Vector3());
    approximate(restored.wallCutDirection(direction).distanceTo(optical), 0);
    assert.ok(chosen.angleTo(optical) > .3, 'a deliberate turn updates the wall angle');
  }
});

test('#1650: room fit preserves the live yaw and altitude', () => {
  const free = make();
  free.orbit(170, -80, 900, 520);
  const before = [free.azimuth, free.altitude];
  const room = { x: 200, y: 180, w: 350, h: 280 };
  free.fit(room, section, true);
  assert.deepEqual([free.azimuth, free.altitude], before);
  for (const x of [200, 550]) for (const z of [180, 460]) for (const y of [0, section]) {
    const projected = new Vector3(x, y, z).project(free.camera);
    assert.ok(Math.abs(projected.x) <= .880001 && Math.abs(projected.y) <= .880001);
  }
});

test('#1650: overview fit does not try to include empty framing margin in the depth buffer', () => {
  const free = make();
  const structure = new Box3(new Vector3(430, 0, 340), new Vector3(570, section, 490));
  free.update(aspect, structure);
  const available = { x: 0, y: 0, w: .73, h: 1 };
  free.fit(bounds, section, false, aspect, available);
  const control = make();
  control.fit(bounds, section, false, aspect, available);
  assert.ok(free.camera.position.distanceTo(control.camera.position) < 1e-6,
    'near/far clipping of empty margin must not send the camera far outside the plan');
  for (const x of [bounds.x,bounds.x+bounds.w]) for (const z of [bounds.y,bounds.y+bounds.h]) {
    const p = new Vector3(x,0,z).project(free.camera);
    assert.ok(p.x >= -1 && p.x <= 2*available.w-1 && Math.abs(p.y) < 1);
  }
});

test('#1650: a flick releases inertia; a hold or fine adjustment does not', () => {
  const flick = [{ x: 0, y: 0, at: 0 }, { x: .3, y: .1, at: 50 }, { x: .7, y: .2, at: 100 }];
  const velocity = orbitReleaseVelocity(flick, 105);
  assert.ok(velocity.x > 0 && velocity.y > 0 && Math.hypot(velocity.x, velocity.y) <= 6.00001);
  assert.equal(orbitReleaseVelocity(flick, 250), undefined);
  assert.equal(orbitReleaseVelocity([flick[0], { x: .02, y: 0, at: 100 }], 100), undefined);
  const poses = [15, 60, 120].map(hz => {
    let remaining = velocity, distance = 0;
    for (let i = 0; i < hz * 2; i++) {
      const next = orbitCoastStep(remaining, 1 / hz);
      distance += next.x;
      assert.ok(Math.abs(next.velocity.x) < Math.abs(remaining.x));
      remaining = next.velocity;
    }
    return distance;
  });
  approximate(poses[0], poses[1]);
  approximate(poses[1], poses[2]);
});

test('#2165: the visible camera reaches its goal at the same moment at any frame rate', () => {
  const run = (hz, seconds) => {
    const shown = make(0), goal = make(0, shown.state());
    goal.orbit(120, 40, 900, 520); goal.pan(60, -25, 900, 520);
    for (let i = 0; i < hz * seconds; i++) shown.approach(goal, glideShare(1 / hz, PLAN_3D_GLIDE.orbit), 520);
    return { shown, goal };
  };
  const [slow, usual, fast] = [20, 60, 120].map(hz => run(hz, .1).shown.state());
  for (const other of [slow, fast]) {
    approximate(other.yaw, usual.yaw); approximate(other.elevation, usual.elevation);
  }
  const { shown, goal } = run(60, 1);
  assert.ok(shown.approach(goal, glideShare(1 / 60, PLAN_3D_GLIDE.orbit), 520) < .25, 'less than a quarter of a pixel is left within a second');
  assert.equal(shown.approach(goal, 1, 520), 0);
  assert.deepEqual(shown.state(), goal.state());
});

test('#2165: a gliding zoom keeps the point under the pointer, an orbit keeps its distance', () => {
  for (const [u, v, step] of [[.3, .7, 4], [.7, .6, 3], [.5, .8, -5]]) {
    const shown = make(0), goal = make(0, shown.state());
    const anchor = plan3dPointAtHeight(shown.camera, u, v, 0);
    for (let i = 0; i < Math.abs(step); i++) { goal.update(aspect); goal.dolly(Math.sign(step), u, v); }
    for (let i = 0; i < 30; i++) {
      shown.approach(goal, glideShare(1 / 60, PLAN_3D_GLIDE.dolly), 520);
      const at = plan3dPointAtHeight(shown.update(aspect), u, v, 0);
      assert.ok(Math.hypot(at[0] - anchor[0], at[1] - anchor[1]) < 1e-3, 'the floor slid under the pointer');
    }
  }
  const shown = make(0), goal = make(0, shown.state());
  const radius = ({ position: p, focus: f }) => Math.hypot(...p.map((part, i) => part - f[i]));
  const start = radius(shown.state());
  goal.orbit(300, 80, 900, 520);
  for (let i = 0; i < 20; i++) {
    shown.approach(goal, .2, 520);
    approximate(radius(shown.state()), start);
  }
});

test('#2165: the tilt and height limits stop a glide without a rebound', () => {
  for (const dy of [900, -900]) {
    const shown = make(0), goal = make(0, shown.state()), { minimum } = shown.state();
    goal.orbit(0, dy, 900, 520);
    let last = shown.altitude;
    for (let i = 0; i < 40; i++) {
      shown.approach(goal, .25, 520);
      assert.ok((shown.altitude - last) * Math.sign(dy) >= 0);
      assert.ok(shown.altitude >= 0 && shown.altitude <= 90 + 1e-9);
      assert.ok(shown.camera.position.y >= minimum - 1e-6);
      last = shown.altitude;
    }
  }
});

test('#2165: a flick fades within about two seconds and no smoothing means no inertia', () => {
  let velocity = { x: 6, y: 0 }, seconds = 0;
  while (Math.hypot(velocity.x, velocity.y) >= .02) { ({ velocity } = orbitCoastStep(velocity, 1 / 60)); seconds += 1 / 60; }
  assert.ok(seconds < 2.1, `${seconds}`);
  assert.equal(glideShare(1 / 60, 0), 1);
  assert.deepEqual(orbitCoastStep({ x: 3, y: 1 }, .1, 0).velocity, { x: 0, y: 0 });
});

test('#1650: the same space-dependent icon and LED bounds apply to metric, imperial and WebGL', () => {
  const floor = wall => ({ settings: { wall_section_height_cm: wall } });
  approximate(markerHeightLimitCm(false, floor(280)), 273.52);
  approximate(markerHeightLimitCm(true, floor(280)), 277.975);
  for (const wall of [1, 100, 140, 280, 600]) for (const strip of [false, true]) {
    const space = floor(wall), limit = markerHeightLimitCm(strip, space);
    for (const cell of [2.54, 5, 20]) {
      const top = isoDisplayWallHeight(space) * 5 / cell;
      const geometry = markerHeightGeometry(limit, 1000 / (240 * cell), top, 50, strip);
      assert.notEqual(geometry.level, 'auto');
      approximate(geometry.top, top);
      assert.equal(markerHeightGeometry(limit + .001, 1000 / (240 * cell), top, 50, strip).level, 'auto');
    }
    for (const ratio of [1, 2.54]) {
      const imperial = ratio !== 1;
      const draft = { heightTouched: true, heightText: String(limit / ratio) };
      assert.ok(markerHeightDraftValid(draft, imperial, limit));
      approximate(markerHeightFields(draft, imperial, limit).height_cm, limit);
      assert.equal(markerHeightDraftValid({ ...draft, heightText: String((limit + .01) / ratio) }, imperial, limit), false);
    }
  }
});

test('#1650: a lower cut uses automatic rendering without discarding the authored elevation', () => {
  const draft = { originalHeightCm: 250 };
  const low = { settings: { wall_section_height_cm: 140 } };
  const high = { settings: { wall_section_height_cm: 280 } };
  for (const strip of [false,true]) {
    const limit = markerHeightLimitCm(strip,low);
    assert.ok(markerHeightDraftValid(draft,false,limit));
    assert.deepEqual(markerHeightFields(draft,false,limit),{height_cm:250});
    assert.equal(markerHeightGeometry(250,1000/1200,isoDisplayWallHeight(low),50,strip).level,'auto');
    assert.equal(markerHeightGeometry(250,1000/1200,isoDisplayWallHeight(high),50,strip).level,'250');
    assert.equal(markerHeightDraftValid({...draft,heightTouched:true,heightText:'245'},false,limit),false);
  }
});

test('wheel scales the floor about the pointer at the same ratio on different floors and restores the view', () => {
  for (const turn of [0,45,90,270]) for (const factor of [1,3]) {
    const pose = make(turn).state();
    pose.position = pose.position.map(v => v*factor);
    const free = make(turn, pose);
    const original = free.camera.clone();
    const [x,y] = [.65,.72];
    const anchor = plan3dPointAtHeight(original,x,y,0);
    const p = new Vector3(anchor[0],0,anchor[1]);
    const q = p.clone().add(new Vector3(1,0,0).applyQuaternion(original.quaternion));
    const span = camera => q.clone().project(camera).x - p.clone().project(camera).x;
    for (const step of [.5,.5]) { free.dolly(step,x,y); free.update(aspect); }
    approximate(span(free.camera)/span(original),1.13);
    approximate(p.clone().project(free.camera).x,2*x-1);
    approximate(p.clone().project(free.camera).y,1-2*y);
    free.dolly(-1,x,y); free.update(aspect);
    sameScreenPoints(original,free.camera);
  }
});
