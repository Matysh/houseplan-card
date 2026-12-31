/**
 * #1777/#2141: only turning the camera changes foreground walls, after release.
 *
 * Real mouse and touch pan, wheel zoom and pinch move the painted camera while
 * keeping the cut and its meshes intact, even after the quality timer and
 * gesture release. Optional timing reports frame costs without imposing a limit.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finish } from './serve.mjs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { projectGraphSpace } from '../test-build/plan-graph.js';

const { config: lab } = JSON.parse(readFileSync(new URL('./ui-lab/default-plan/fixture.json', import.meta.url), 'utf8'));
const canvas = 'houseplan-card canvas[data-hp-plan-3d-ready]';
const timing = process.argv.includes('--timing');

// Gestures use the light paint fixture: the product abandons a 3D first
// frame after 12 s, which two saturated scenes on a shared two-core runner
// can exceed. Frame costs use the saturated UI Lab ground floor.
function scene(mode, saturated = false) {
  return startIsoPaintScene({
    width: 1100, height: 800, dpr: 1, reducedMotion: 'no-preference', hasTouch: true,
    browserArgs: ['--enable-unsafe-swiftshader'],
    configureFixture(fixture) {
      const extra = { transparent_walls_3d: true, ...(mode ? { lower_walls_3d: mode } : {}) };
      if (!saturated) {
        const [first, ...rest] = fixture.config.spaces;
        fixture.config.spaces = [{ ...first, settings: { ...first.settings, ...extra } }, ...rest];
        return;
      }
      fixture.config.model_version = lab.model_version;
      // Keep the authoritative lab graph; refresh its archived derived walls
      // before the paint fixture validates the current model.
      fixture.config.spaces = lab.spaces.map(space => {
        const projected = projectGraphSpace(space, space.plan_graph).space;
        return space.id !== 'lab_ground' ? projected
          : { ...projected, settings: { ...projected.settings, ...extra } };
      });
    },
  });
}

// The camera and the cut are at rest. Lighting repaints present a copy of
// the frame, so compare the painted camera rather than the frame object.
const rest = page => page.waitForFunction(() => {
  const host = window.__isoPaint._plan3dHost;
  return host && !host.world.cut?.active && !host.held && !host.zooming && !host.coasting && !host.orbiting
    && !host.navigationFrame && host.viewport.painted?.camera === host.frame?.camera && !host.viewport.painted?.motion;
}, null, { timeout: 60000 }).catch(async error => {
  const state = await page.evaluate(() => {
    const host = window.__isoPaint._plan3dHost;
    return { active: host?.world.cut?.active, held: host?.held, zooming: host?.zooming, coasting: host?.coasting,
      orbiting: host?.orbiting, pending: !!host?.navigationFrame, motion: host?.viewport.painted?.motion,
      painted: host?.viewport.painted?.camera === host?.frame?.camera, visible: host?.viewport.visible };
  });
  throw new Error('3D view did not come to rest: ' + JSON.stringify(state), { cause: error });
});
// The presented camera, independent of the cut.
const camera = page => page.evaluate(() => window.__isoPaint._plan3dHost.frame?.camera.matrixWorld.elements.join(','));
const moved = (page, before) => page.waitForFunction(k =>
  window.__isoPaint._plan3dHost.frame?.camera.matrixWorld.elements.join(',') !== k, before, { timeout: 60000 });
const frames = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function instrument(page) {
  return page.evaluate(() => {
    const host = window.__isoPaint._plan3dHost, world = host.world, cut = world.cut;
    // The smoke itself knows when a gesture is held and when the last zoom
    // step arrived; the invariant does not trust the host's own flags.
    const record = window.__lowerWalls = { poses: [], quietHeld: 0, quietZoom: 0, holding: false, lastDolly: -Infinity, lastMove: -Infinity,
      rebuilds: 0, compose: [], onPose: [], draws: [], paints: [], phase: 'idle' };
    const navigate = host.navigate.bind(host);
    host.navigate = (kind, ...args) => {
      if (kind === 'dolly') record.lastDolly = performance.now();
      if (kind === 'pan' || kind === 'pinch') record.lastMove = performance.now();
      return navigate(kind, ...args);
    };
    if (cut) {
      const select = cut.select.bind(cut);
      cut.select = direction => {
        record.poses.push({ holding: record.holding, orbiting: host.orbiting,
          sinceZoom: Math.round(performance.now() - record.lastDolly) });
        return select(direction);
      };
      const onPose = cut.onPose;
      cut.onPose = done => {
        const start = performance.now();
        onPose(done);
        record.onPose.push(performance.now() - start);
      };
    }
    const replace = world.replace.bind(world);
    world.replace = (group, objects) => {
      if (group === world.joinedCut && objects.length) record.rebuilds++;
      return replace(group, objects);
    };
    const sync = world.syncTransparency.bind(world);
    world.syncTransparency = () => {
      const dirty = world.transparencyDirty, start = performance.now();
      sync();
      if (dirty) record.compose.push(performance.now() - start);
    };
    // Synchronous costs: the host's scene/camera update and the viewport's
    // WebGL draw plus backing-store copy (Plan3dViewport.drawMs).
    const draw = host.draw.bind(host);
    host.draw = (...args) => {
      // A full (not camera-only) draw is where the 160 ms quality timer
      // used to pose the cut. Count it while a gesture is held or a zoom
      // series continues; lighting repaints are copies and do not count.
      if (args[1] === false && record.holding && performance.now() - record.lastMove >= 150) record.quietHeld++;
      if (args[1] === false && performance.now() - record.lastDolly < 380) record.quietZoom++;
      const start = performance.now();
      draw(...args);
      record.draws.push([record.phase, performance.now() - start]);
    };
    const onPaint = host.viewport.onPaint;
    host.viewport.onPaint = frame => {
      record.paints.push([record.phase, host.viewport.drawMs, !!world.cut?.active]);
      onPaint(frame);
    };
    return !!cut;
  });
}

const ZOOM_REST = 380; // src/plan-3d-host.ts ZOOM_REST_MS (400), less timer jitter
const hold = (page, value) => page.evaluate(value => { window.__lowerWalls.holding = value; }, value);
const read = page => page.evaluate(() => {
  const host = window.__isoPaint._plan3dHost, cut = host.world.cut;
  const record = window.__lowerWalls;
  return { free: host.freeCamera, same: cut === window.__lowerWallsCut,
    direction: cut?.selectedDirection.toArray(),
    heights: cut ? [...cut.walls.values()].map(({ id, low, current }) => [id, low, current]) : [],
    active: !!cut?.active, selections: record.poses.length, rebuilds: record.rebuilds,
    transitionFrames: record.paints.filter(([, , active]) => active).length };
});
const wallState = ({ direction, heights, active, selections, rebuilds, transitionFrames }) =>
  ({ direction, heights, active, selections, rebuilds, transitionFrames });
const sameWalls = async (page, before, message) => assert.deepEqual(wallState(await read(page)), wallState(before), message);
const phase = (page, name) => page.evaluate(name => { window.__lowerWalls.phase = name; }, name);

async function orbit(page, box, dx, whileHeld) {
  const x = box.x + box.width * .5, y = box.y + box.height * .55;
  await page.mouse.move(x, y);
  await phase(page, 'rotate');
  await hold(page, true);
  await page.mouse.down();
  await page.mouse.move(x + dx, y - 20, { steps: 24 });
  if (whileHeld) await whileHeld();
  await hold(page, false);
  await page.mouse.up();
  await phase(page, 'after');
  await rest(page);
  await phase(page, 'idle');
}

const stats = values => {
  const sorted = [...values].sort((a, b) => a - b), at = q => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
  return sorted.length ? { n: sorted.length, p50: +at(.5).toFixed(1), p95: +at(.95).toFixed(1), max: +sorted.at(-1).toFixed(1) } : { n: 0 };
};

async function measure(page, box) {
  for (const dx of [180, -220, 160]) await orbit(page, box, dx);
  return page.evaluate(() => {
    const { draws, paints, rebuilds, compose, onPose } = window.__lowerWalls;
    const first = rows => rows.filter((row, i) => row[0] === 'after' && rows[i - 1]?.[0] !== 'after').map(row => row[1]);
    return {
      rotateDraw: draws.filter(row => row[0] === 'rotate').map(row => row[1]),
      rotatePaint: paints.filter(row => row[0] === 'rotate').map(row => row[1]),
      stopDraw: first(draws), stopPaint: first(paints),
      transitionPaint: paints.filter(row => row[0] === 'after' && row[2]).map(row => row[1]),
      rebuilds, compose, onPose,
    };
  });
}

const report = {};
const on = await scene('nearest');
try {
  const { page } = on;
  const view = page.locator(canvas);
  await view.waitFor({ timeout: 120000 }); // a cold software-rendered first frame on a shared runner
  await rest(page);
  assert.ok(await instrument(page), 'the ground floor has a camera cut');
  await page.evaluate(() => { window.__lowerWallsCut = window.__isoPaint._plan3dHost.world.cut; });
  const first = await read(page);
  assert.ok(first.heights.some(([, low]) => low), 'the first pose lowers at least one wall');
  const box = await view.boundingBox();
  assert.ok(box);
  const x = box.x + box.width * .5, y = box.y + box.height * .55;

  // Orbit enters the free camera. Release is the only gesture that changes the cut.
  const unturned = await camera(page);
  await orbit(page, box, 180, async () => {
    await moved(page, unturned);
    await sameWalls(page, first, 'a held orbit keeps the existing wall heights');
  });
  const orbited = await read(page);
  assert.ok(orbited.free, 'orbit enters the free camera');
  assert.notDeepEqual(orbited.direction, first.direction, 'release commits the new direction');
  assert.notDeepEqual(orbited.heights, first.heights, 'the changed angle raises or lowers walls');
  assert.equal(orbited.selections, first.selections + 1);
  assert.ok(orbited.rebuilds > first.rebuilds, 'a real height change updates the mesh');

  // Right-button pan, including a full-quality draw while the mouse is held.
  const quietBeforePan = await page.evaluate(() => window.__lowerWalls.quietHeld);
  let previousCamera = await camera(page);
  await page.mouse.move(x, y);
  await hold(page, true);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x - 90, y + 40, { steps: 6 });
  await moved(page, previousCamera);
  await page.waitForFunction(n => window.__lowerWalls.quietHeld > n, quietBeforePan, { timeout: 60000 });
  await sameWalls(page, orbited, 'held mouse pan keeps the walls and meshes');
  await hold(page, false);
  await page.mouse.up({ button: 'right' });
  await rest(page);
  await sameWalls(page, orbited, 'releasing mouse pan keeps the walls and meshes');

  // The wheel rest delay redraws the scene without changing or restarting the cut.
  previousCamera = await camera(page);
  await page.mouse.move(x, y);
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(90);
  }
  await moved(page, previousCamera);
  await rest(page);
  await sameWalls(page, orbited, 'wheel zoom keeps the walls and meshes after its rest delay');

  const cdp = await page.context().newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([px, py], i) => ({ x: px, y: py, id: i + 1 })),
  });
  const quietBeforeTouch = await page.evaluate(() => window.__lowerWalls.quietHeld);
  previousCamera = await camera(page);
  await hold(page, true);
  // Give each change separate frames to distinguish movement from finger spread.
  await touch('touchStart', [[x - 60, y], [x + 60, y]]);
  await frames(page);
  await touch('touchMove', [[x - 60, y + 30], [x + 60, y + 30]]);
  await moved(page, previousCamera);
  await sameWalls(page, orbited, 'touch pan keeps the walls and meshes');
  previousCamera = await camera(page);
  await touch('touchMove', [[x - 95, y + 30], [x + 95, y + 30]]);
  await moved(page, previousCamera);
  await page.waitForFunction(n => window.__lowerWalls.quietHeld > n, quietBeforeTouch, { timeout: 60000 });
  await sameWalls(page, orbited, 'held pinch keeps the walls and meshes');
  await hold(page, false);
  await touch('touchEnd', []);
  await rest(page);
  await sameWalls(page, orbited, 'releasing pinch keeps the walls and meshes');

  const { poses, quietHeld, quietZoom } = await page.evaluate(() => window.__lowerWalls);
  const final = await read(page);
  assert.ok(final.same, 'the measured cut was not replaced during the scenario');
  assert.ok(quietHeld > 0, 'the quality timer drew a held gesture');
  assert.deepEqual(poses.filter(p => p.holding || p.orbiting || p.sinceZoom < ZOOM_REST), [],
    'the cut is never recalculated while a gesture is held, a zoom series continues or an orbit is active');
  report.gestures = { poses: poses.length, quietHeld, quietZoom, lowWalls: final.heights.filter(([, low]) => low).length,
    rebuildsAfterOrbit: final.rebuilds - orbited.rebuilds };
} finally {
  await finish(on.browser);
}

if (timing) {
  // Both modes start from the same fresh default camera.
  for (const [name, mode] of [['off', undefined], ['on', 'nearest']]) {
    const env = await scene(mode, true);
    try {
      const { page } = env;
      const view = page.locator(canvas);
      await view.waitFor({ timeout: 120000 }); // a cold software-rendered first frame on a shared runner
      await rest(page);
      assert.equal(await instrument(page), !!mode);
      report[name] = await measure(page, await view.boundingBox());
    } finally {
      await finish(env.browser);
    }
  }
  const summary = {};
  for (const mode of ['off', 'on']) {
    const { rebuilds, compose, onPose, ...frames } = report[mode];
    summary[mode] = { ...Object.fromEntries(Object.entries(frames).map(([key, values]) => [key + 'Ms', stats(values)])),
      joinedCutRebuilds: rebuilds, compositorRebuildMs: stats(compose), onPoseMs: stats(onPose) };
  }
  console.log(JSON.stringify({ case: 'lower-walls-frame-cost', gestures: report.gestures, ...summary }, null, 1));
} else {
  console.log(JSON.stringify({ case: 'lower-walls-gestures', ...report.gestures }));
}
