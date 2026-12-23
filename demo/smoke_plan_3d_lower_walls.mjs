/**
 * #1777: lowered foreground walls wait for the released camera.
 *
 * A held mouse pan, a held two-finger pan/pinch and a wheel series must not
 * start the wall transition, even after the 160 ms quality timer repaints the
 * held pose. Release (or the wheel rest delay) starts it. The invariant is read
 * from every camera pose, not from wall-clock gaps, so a slow runner cannot
 * turn it into a timing test. Frame costs (off versus on, saturated UI Lab
 * ground floor) are reported for the issue evidence and not asserted.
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
const signature = async page => (await read(page)).signature;
const changed = (page, before) => page.waitForFunction(s => window.__isoPaint._plan3dHost.world.cut.signature !== s,
  before, { timeout: 60000 });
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
      const pose = cut.pose.bind(cut);
      cut.pose = (...args) => {
        const before = cut.signature;
        pose(...args);
        if (cut.signature !== before) record.poses.push({ holding: record.holding, orbiting: host.orbiting,
          sinceZoom: Math.round(performance.now() - record.lastDolly) });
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
    return { cut: !!cut, signature: cut?.signature ?? null };
  });
}

const ZOOM_REST = 380; // src/plan-3d-host.ts ZOOM_REST_MS (400), less timer jitter
const hold = (page, value) => page.evaluate(value => { window.__lowerWalls.holding = value; }, value);
const read = page => page.evaluate(() => {
  const host = window.__isoPaint._plan3dHost, cut = host.world.cut;
  return { signature: cut?.signature ?? null, free: host.freeCamera, same: cut === window.__lowerWallsCut,
    low: cut ? [...cut.walls.values()].filter(wall => wall.low).length : 0 };
});
const phase = (page, name) => page.evaluate(name => { window.__lowerWalls.phase = name; }, name);

async function orbit(page, box, dx) {
  const x = box.x + box.width * .5, y = box.y + box.height * .55;
  await page.mouse.move(x, y);
  await phase(page, 'rotate');
  await page.mouse.down();
  await page.mouse.move(x + dx, y - 20, { steps: 24 });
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
  const first = await instrument(page);
  assert.ok(first.cut && first.signature, 'the ground floor has a camera cut with a first pose');
  await page.evaluate(() => { window.__lowerWallsCut = window.__isoPaint._plan3dHost.world.cut; });
  const box = await view.boundingBox();
  assert.ok(box);
  const x = box.x + box.width * .5, y = box.y + box.height * .55;

  // Orbit enters the free camera. Release poses the walls.
  await orbit(page, box, 180);
  const orbited = await read(page);
  assert.ok(orbited.free && orbited.signature !== first.signature, 'release after orbit poses the cut');

  // A right-button pan held past the 160 ms quality timer. Each baseline is
  // read just before its gesture: a queued settle draw may still pose.
  let before = await signature(page);
  await page.mouse.move(x, y);
  await hold(page, true);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(x - 90, y + 40, { steps: 6 });
  await page.waitForFunction(() => window.__lowerWalls.quietHeld > 0, null, { timeout: 60000 });
  assert.equal(await signature(page), before, 'a held pan does not pose the cut');
  await hold(page, false);
  await page.mouse.up({ button: 'right' });
  await changed(page, before);
  await rest(page);

  // A wheel series: no release event, so only the rest delay ends it.
  before = await signature(page);
  await page.mouse.move(x, y);
  for (let i = 0; i < 4; i++) {
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(90);
  }
  await changed(page, before);
  await rest(page);

  // A two-finger touch pan and pinch, held, then released.
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([px, py], i) => ({ x: px, y: py, id: i + 1 })),
  });
  const quietBeforeTouch = await page.evaluate(() => window.__lowerWalls.quietHeld);
  before = await signature(page);
  const still = await camera(page);
  await hold(page, true);
  // Each contact change gets its own frames: a slow runner must not
  // coalesce the whole gesture before the card has seen both fingers.
  await touch('touchStart', [[x - 60, y], [x + 60, y]]);
  await frames(page);
  await touch('touchMove', [[x - 60, y + 30], [x + 60, y + 30]]);
  await frames(page);
  await touch('touchMove', [[x - 95, y + 30], [x + 95, y + 30]]);
  await moved(page, still);
  await page.waitForFunction(n => window.__lowerWalls.quietHeld > n, quietBeforeTouch, { timeout: 60000 });
  assert.equal(await signature(page), before, 'a held touch pan/pinch does not pose the cut');
  await hold(page, false);
  await touch('touchEnd', []);
  await changed(page, before);
  await rest(page);

  const { poses, quietHeld, quietZoom } = await page.evaluate(() => window.__lowerWalls);
  const final = await read(page);
  assert.ok(final.same, 'the measured cut was not replaced during the scenario');
  assert.ok(quietHeld > 0, 'the quality timer drew a held gesture');
  assert.ok(poses.length >= 4, 'each released gesture posed the cut: ' + JSON.stringify(poses));
  assert.deepEqual(poses.filter(p => p.holding || p.orbiting || p.sinceZoom < ZOOM_REST), [],
    'the cut is never posed while a gesture is held, a zoom series continues or an orbit is active');
  report.gestures = { poses: poses.length, quietHeld, quietZoom, lowWalls: final.low };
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
      const first = await instrument(page);
      assert.equal(first.cut, !!mode);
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
