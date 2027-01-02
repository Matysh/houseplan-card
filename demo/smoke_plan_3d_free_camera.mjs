/** #1650: real mouse and touch input reach the physical camera and leave fixed gestures intact. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, finish } from './serve.mjs';
import { startIsoPaintScene, zoomIsoPaint } from './helpers/iso-paint-scene.mjs';

const canvas = 'canvas[data-hp-plan-3d-ready]';
const coords = (box, x, y) => [box.x + box.width * x, box.y + box.height * y];
const distance = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const evidence = process.env.HOUSEPLAN_FREE_CAMERA_SCREENSHOTS;
if (evidence) mkdirSync(evidence, { recursive: true });
const capture = async (page, name) => {
  if (evidence) await page.screenshot({ path: join(evidence, name + '.png') });
};

async function show3d(page, select = false) {
  if (select) await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  const view = page.locator(canvas);
  await view.waitFor({ state: 'visible' });
  return view;
}

async function read(page) {
  return page.evaluate(() => {
    const card = window.__isoPaint ?? window.__card;
    const host = card._plan3dHost, frame = host?.viewport.painted, stage = host?.canvas.closest('.stage');
    return {
      free: host?.freeCamera, position: frame?.camera.position.toArray(),
      orientation: frame?.camera.quaternion.toArray(), zoom: card._zoom,
      crop: [host?.crop?.x, host?.crop?.y, host?.crop?.w, host?.crop?.h],
      preset: card._rotation, coasting: !!host?.goal,
      returning: Boolean(host?.returning), returnPending: Boolean(host?.returnPending),
      captionGroup: host?.captions.group.id, captionCount: host?.captions.group.children.length,
      wallCount: host?.presentation.world.physical.walls.length,
      floorCount: host?.presentation.world.physical.floor.length,
      stageOwnsCaptions: stage?.hasAttribute('data-hp-3d-room-captions'),
      frameTimes: JSON.parse(stage?.dataset.hpCameraFrameMs ?? '[]'),
    };
  });
}

const freePose = page => page.evaluate(() => (window.__isoPaint ?? window.__card)._plan3dHost.freeCameraPose);

async function traceFit(page, label, gesture, animated = true) {
  await page.evaluate(() => {
    const host = (window.__isoPaint ?? window.__card)._plan3dHost;
    const { viewport } = host;
    const onPaint = viewport.onPaint;
    const snapshot = ({ camera }) => [...camera.position.toArray(), ...camera.projectionMatrix.elements];
    window.__fitPaints = [snapshot(viewport.painted)];
    window.__endFitTrace = () => { viewport.onPaint = onPaint; };
    viewport.onPaint = frame => {
      window.__fitPaints.push(snapshot(frame));
      onPaint(frame);
    };
  });
  await gesture();
  await page.waitForFunction(() => {
    const card = window.__isoPaint ?? window.__card, host = card._plan3dHost;
    return !card._cameraTransition.active && !host.returning
      && host.viewport.painted === host.frame && !host.viewport.painted?.motion;
  });
  const frames = await page.evaluate(() => {
    window.__endFitTrace();
    return window.__fitPaints;
  });
  const first = frames[0], last = frames.at(-1), movement = distance(first, last);
  assert.ok(movement > .001, label + ': the fit must move the camera');
  const intermediates = frames.filter(frame =>
    distance(frame, first) > movement * .02 && distance(frame, last) > movement * .02);
  if (animated) assert.ok(intermediates.length > 0, label + ': no intermediate camera frame painted '
    + JSON.stringify({ frames: frames.length, movement }));
  else assert.equal(intermediates.length, 0, label + ': reduced motion must jump to the fitted pose');
  return freePose(page);
}

function assertRestored(actual, expected) {
  for (const field of ['position', 'focus', 'lens']) {
    assert.ok(distance(actual[field], expected[field]) < 1e-6, 'repeated gesture restores ' + field);
  }
}

const desktop = await startIsoPaintScene({ width: 1220, height: 900, dpr: 2, reducedMotion: 'no-preference' });
try {
  const { page } = desktop;
  const view = await show3d(page), box = await view.boundingBox();
  assert.ok(box);
  const [fitX, fitY] = coords(box, .12, .87);
  const doubleClick = () => page.mouse.dblclick(fitX, fitY);
  await zoomIsoPaint(page, 2.4);
  await traceFit(page, 'fixed-camera double-click fit', doubleClick);
  assert.equal((await read(page)).zoom, 1);
  await traceFit(page, 'fixed-camera double-click return', doubleClick);
  const fixedRestored = await read(page);
  assert.equal(fixedRestored.zoom, 2.4);
  assert.equal(fixedRestored.free, false);
  await zoomIsoPaint(page, 1);
  const initial = await read(page);
  assert.ok(initial.position && initial.stageOwnsCaptions && initial.captionCount > 0 && initial.wallCount > 2 && initial.floorCount > 0,
    JSON.stringify(initial));
  const [x,y] = await page.evaluate(() => {
    const card = window.__isoPaint, rect = card._stageEl.getBoundingClientRect();
    for (const [u,v] of [[.47,.58],[.45,.42],[.37,.64],[.56,.62],[.27,.45],[.62,.39]]) {
      const x=rect.left+rect.width*u,y=rect.top+rect.height*v;
      const node=card.renderRoot.elementFromPoint(x,y);
      if (node?.closest('.stage') && !node.closest('button,.dev,.roomlabel,.oplock,.floor-label')
          && !card._plan3dHost.pick(x,y)) return [x,y];
    }
    throw Error('No unobstructed native orbit origin');
  });
  await capture(page, 'desktop-fixed');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 135, y - 60, { steps: 8 });
  await page.waitForFunction(initial => {
    const host=window.__isoPaint._plan3dHost, q=host.viewport.painted?.camera.quaternion.toArray();
    return host.freeCamera && q?.some((part,i)=>Math.abs(part-initial[i])>.015);
  },initial.orientation);
  const orbit = await read(page);
  assert.ok(orbit.free && distance(orbit.orientation, initial.orientation) > .05);
  assert.equal(orbit.captionGroup, initial.captionGroup);
  assert.equal(orbit.captionCount, initial.captionCount);
  await page.mouse.up();

  const [px, py] = coords(box, .5, .55);
  await page.mouse.move(px, py);
  await page.mouse.down({ button: 'right' });
  const beforePan = await read(page);
  await page.mouse.move(px - 85, py + 30, { steps: 6 });
  await page.mouse.up({ button: 'right' });
  const pan = await read(page);
  assert.ok(distance(pan.position, beforePan.position) > 10);
  assert.ok(distance(pan.orientation, beforePan.orientation) < 1e-8, 'pan does not turn the eye');
  await page.mouse.move(...coords(box, .48, .54));
  await page.mouse.wheel(0, -180);
  // #2165: the eye glides to the end of a wheel step.
  await page.waitForFunction(() => !window.__isoPaint._plan3dHost.goal);
  const approach = await read(page);
  assert.ok(distance(approach.position, pan.position) > 5);
  assert.equal(approach.zoom, initial.zoom, 'free dolly does not overwrite the stored preset scalar');
  await capture(page, 'desktop-free');
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(...coords(box, .53, .59), { steps: 4 });
  await page.mouse.up({ button: 'middle' });
  const middle = await read(page);
  assert.deepEqual(middle.crop, approach.crop, 'middle drag does not change the stored preset crop');
  assert.ok(distance(middle.position,approach.position)<1e-8, 'middle drag does not move the free eye');

  // The repeated native gesture restores the physical camera and lens, not
  // the retained scalar and crop of the underlying fixed preset.
  const beforeFit = await freePose(page);
  const fitted = await traceFit(page, 'double-click fit', doubleClick);
  assertRestored(await traceFit(page, 'double-click return', doubleClick), beforeFit);
  const buttonFit = () => page.locator('.head [data-hp="zoom-fit"]').click();
  assertRestored(await traceFit(page, 'Fit all button', buttonFit), fitted);
  assert.equal(await page.evaluate(() => window.__isoPaint._doubleFitReturn), null);
  assert.equal((await read(page)).zoom, initial.zoom);

  await page.evaluate(() => {
    const host = window.__isoPaint._plan3dHost, animate = host.animateFreeTo;
    window.__freeCameraReturnOwners = [];
    window.__freeCameraReturnSurvivesTab = [];
    host.animateFreeTo = function (...args) {
      window.__freeCameraReturnOwners.push(this.captions.group.id);
      animate.apply(this, args);
      this.canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true,composed:true}));
      window.__freeCameraReturnSurvivesTab.push(Boolean(this.returning));
    };
  });
  for (const turn of [-1, 1]) {
    await page.evaluate(async turn => { window.__isoPaint._rotatePlan(turn); await window.__isoPaint.updateComplete; }, turn);
    try {
      // Software WebGL may take over a second to draw each animation frame in the full profile.
      await page.waitForFunction(() => {
        const host = window.__isoPaint._plan3dHost;
        return host?.freeCamera === false && !host.returning && !host.returnPending
          && !!host.viewport.painted && host.viewport.painted === host.frame && !host.viewport.painted.motion;
      }, null, { polling: 100, timeout: 30_000 });
    } catch (error) {
      throw new Error(JSON.stringify({ turn, camera: await read(page) }), { cause: error });
    }
    const exact = await read(page);
    assert.equal(exact.zoom, initial.zoom);
    assert.equal(exact.captionGroup, initial.captionGroup);
  }
  assert.deepEqual(await page.evaluate(() => window.__freeCameraReturnOwners), [initial.captionGroup, initial.captionGroup]);
  assert.deepEqual(await page.evaluate(() => window.__freeCameraReturnSurvivesTab), [true,true]);
  console.log(JSON.stringify({ case: 'desktop-orbit-pan-dolly-presets', samples: approach.frameTimes }));
} finally {
  await finish(desktop.browser);
}

const mobile = await launch({ width: 430, height: 850 }, 2, [], { isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
try {
  const { page } = mobile;
  const view = await show3d(page, true), box = await view.boundingBox();
  assert.ok(box);
  const pointer = await page.context().newCDPSession(page);
  const touch = (type, points) => pointer.send('Input.dispatchTouchEvent', {
    type, touchPoints: points.map(([x, y], i) => ({ x, y, id: i + 1 })),
  });
  const [x, y] = coords(box, .5, .58);
  const before = await read(page);
  await touch('touchStart', [[x - 55, y], [x + 55, y]]);
  // Both contacts move together; their separation does not open the lens.
  await touch('touchMove', [[x - 55, y + 32], [x + 55, y + 32]]);
  await page.waitForFunction(([x, y]) => {
    const crop = window.__card._plan3dHost?.crop;
    return crop && Math.hypot(crop.x - x, crop.y - y) > 1e-5;
  }, before.crop, { timeout: 5000 });
  const panned = await read(page);
  assert.equal(panned.free, false);
  assert.equal(panned.zoom, before.zoom);
  // #1775: measure the painted floor, not the unchanged preset zoom.
  const floorSpan = () => page.evaluate(() => {
    const host = window.__card._plan3dHost, camera = host.viewport.painted.camera;
    const { x, y, w, h } = host.presentation.content;
    const center = camera.position.clone().set(x + w / 2, 0, y + h / 2);
    const right = camera.position.clone().set(1, 0, 0).applyQuaternion(camera.quaternion);
    return center.clone().addScaledVector(right, w * .05).project(camera).x - center.project(camera).x;
  });
  const span = await floorSpan();
  for (const width of [150, 110, 70, 110]) {
    await touch('touchMove', [[x - width / 2, y + 32], [x + width / 2, y + 32]]);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const ratio = await floorSpan() / span;
    assert.ok(Math.abs(ratio - width / 110) < .04, `110 → ${width} px: floor scaled by ${ratio}`);
  }
  await touch('touchMove', [[x - 100, y + 32], [x + 100, y + 32]]);
  await page.waitForFunction(() => window.__card._plan3dHost?.freeCamera === true);
  const pinched = await read(page);
  await touch('touchEnd', [[x - 100, y + 32]]);
  await touch('touchMove', [[x - 115, y + 62]]);
  assert.ok(distance((await read(page)).orientation, pinched.orientation) < 1e-8, 'lifting one finger does not start orbit');
  await touch('touchEnd', []);
  await touch('touchStart', [[x, y]]);
  await touch('touchMove', [[x + 70, y - 50]]);
  await touch('touchEnd', []);
  const orbit = await read(page);
  assert.ok(distance(orbit.orientation, pinched.orientation) > .05, 'the next one-finger gesture orbits');
  assert.equal(orbit.zoom, before.zoom);
  await capture(page, 'touch-free');
  const [fitX, fitY] = coords(box, .12, .87);
  const doubleTap = () => Promise.all([
    // Queue the native CDP inputs in order without waiting for a slow paint
    // acknowledgement between taps and spending the gesture's real time window.
    touch('touchStart', [[fitX, fitY]]), touch('touchEnd', []),
    touch('touchStart', [[fitX, fitY]]), touch('touchEnd', []),
  ]);
  const beforeFit = await freePose(page);
  await traceFit(page, 'reduced-motion double tap', doubleTap, false);
  assertRestored(await traceFit(page, 'reduced-motion return', doubleTap, false), beforeFit);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await traceFit(page, 'double-tap fit', doubleTap);
  assertRestored(await traceFit(page, 'double-tap return', doubleTap), beforeFit);
  console.log(JSON.stringify({ case: 'touch-pan-pinch-orbit' }));
} finally {
  await finish(mobile.browser);
}
