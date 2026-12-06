// #1485/#1566: real drag and pinch at DPR2 keep the presented perspective camera in sync.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { check, finish } from './serve.mjs';
import { settleIsoPaint, startIsoPaintScene, zoomIsoPaint } from './helpers/iso-paint-scene.mjs';

const executablePath = process.env.HP_WHEEL_BROWSER;
const output = process.env.HP_ISO_DIRECT_CAPTURE;
const manual = Boolean(executablePath);
const fallbackId = 'perf-device-3';
const { browser, page, provenance } = await startIsoPaintScene({
  width: 1100, height: 760, dpr: 2, hasTouch: true, reducedMotion: 'no-preference',
  browserArgs: manual ? ['--enable-gpu'] : ['--enable-unsafe-swiftshader'],
  configureFixture: fixture => {
    const points = fixture.config.spaces[0].rooms.flatMap(room => room.poly);
    const centre = axis => (Math.min(...points.map(point => point[axis]))
      + Math.max(...points.map(point => point[axis]))) / 2;
    Object.assign(fixture.layout[fallbackId], { x: centre(0), y: centre(1) });
    fixture.config.markers.push({ id: fallbackId, binding: `device:${fallbackId}`,
      display: 'icon', icon: 'mdi:hp-direct-input-dom-witness' });
  },
  beforeFixture: page => page.evaluate(() => {
    const prototype = customElements.get('ha-icon').prototype;
    const render = prototype._r;
    prototype._r = function () {
      render.call(this);
      if (this.getAttribute('icon') === 'mdi:hp-direct-input-dom-witness') this.shadowRoot?.querySelector('path')?.remove();
    };
  }),
  ...(manual ? { launchOptions: { executablePath, headless: false } } : {}),
});
const stage = page.locator('houseplan-card .stage');
const session = await page.context().newCDPSession(page);
const touch = (type, x, y, radius) => session.send('Input.dispatchTouchEvent', {
  type,
  touchPoints: type === 'touchEnd' ? [] : [{ x: x - radius, y, id: 1 }, { x: x + radius, y, id: 2 }],
});

async function measure(gesture) {
  await zoomIsoPaint(page, gesture === 'pinch' ? 1.5 : 3);
  if (manual) await setTimeout(500);
  const { x, y, width, height } = await stage.boundingBox();
  const startX = x + width * .34, cy = y + height * .65;
  const centre = x + width * .55, radius = width * .079;
  const duration = manual ? 2500 : 380;
  const steps = manual ? 90 : 6;
  const pinch = gesture === 'pinch';
  await page.evaluate(({ gesture, fallbackId }) => {
    const card = window.__isoPaint, root = card.renderRoot;
    const host = card._plan3dHost;
    const roomId = root.querySelector('.roomlabel[data-hp-world]').dataset.id;
    const fallback = root.querySelector(`.dev[data-id="${fallbackId}"][data-hp-world]`);
    if (!fallback || fallback.hasAttribute('data-hp-3d-native')
      || getComputedStyle(fallback.querySelector('.device-core')).opacity === '0')
      throw Error('Expected a visible DOM device face that WebGL cannot replace');
    const model = host.world.structure.children[0].geometry;
    const viewport = host.viewport;
    const witness = window.__isoDirectPaint ??= { host };
    if (witness.host !== host || !witness.camera) {
      witness.host = host;
      witness.camera = viewport.painted.camera.clone();
      const onPaint = viewport.onPaint.bind(viewport);
      viewport.onPaint = frame => { witness.camera = frame.camera.clone(); onPaint(frame); };
    }
    window.__isoDirectPose = () => {
      const camera = witness.camera;
      return { free: host.freeCamera, eye: camera.position.toArray(), orientation: camera.quaternion.toArray(),
        forward: camera.getWorldDirection(camera.position.clone()).toArray() };
    };
    const initial = window.__isoDirectPose();
    const result = { initial, gaps: [], activeFrames: 0, alignedFrames: 0, errorPx: 0,
      roomMotionFrames: 0, roomTargetsFrozen: true, reused: true };
    const room = () => root.querySelector(`.roomlabel[data-hp-world][data-id="${roomId}"]`);
    const position = element => ['--hp-free-x', '--hp-free-y'].map(name =>
      parseFloat(element.style.getPropertyValue(name)));
    window.__isoDirectError = element => {
      const [x, z, y] = element.dataset.hpWorld.split(',').map(Number);
      const gpu = witness.camera.position.clone().set(x, y, z).project(witness.camera);
      const canvas = host.canvas.getBoundingClientRect(), layer = element.offsetParent.getBoundingClientRect();
      const [cssX, cssY] = position(element);
      return Math.hypot(
        canvas.x + (gpu.x + 1) * canvas.width / 2 - layer.x - layer.width * cssX / 100,
        canvas.y + (1 - gpu.y) * canvas.height / 2 - layer.y - layer.height * cssY / 100);
    };
    window.__isoDirectRoom = room;
    let previous, frame, lastFrozenRoom;
    const sample = time => {
      if (gesture === 'pinch' ? card._pinchStart : card._panLock === 'pan') {
        result.activeFrames++;
        if (previous !== undefined) result.gaps.push(time - previous);
        previous = time;
        if (host.freeCamera && fallback.offsetParent && !fallback.hasAttribute('data-hp-free-hidden')) {
          result.alignedFrames++;
          result.errorPx = Math.max(result.errorPx, window.__isoDirectError(fallback));
        }
        const label = room();
        if (label?.closest('.stage')?.hasAttribute('data-hp-3d-overlay-motion')) {
          result.roomMotionFrames++;
          const current = position(label).join(',');
          result.roomTargetsFrozen &&= host.captions.group.visible && getComputedStyle(label).pointerEvents === 'none'
            && (lastFrozenRoom === undefined || lastFrozenRoom === current);
          lastFrozenRoom = current;
        } else {
          lastFrozenRoom = undefined;
        }
        result.reused &&= host.world.structure.children[0].geometry === model;
      }
      frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
    window.__stopIsoDirectInput = () => {
      cancelAnimationFrame(frame);
      return { ...result, presented: window.__isoDirectPose() };
    };
  }, { gesture, fallbackId });

  if (pinch) await touch('touchStart', centre, cy, radius);
  else {
    await page.mouse.move(startX, cy);
    await page.mouse.down();
  }
  const start = performance.now();
  let delivered = 0;
  for (let step = 1; step <= steps;) {
    await setTimeout(Math.max(0, start + step * duration / steps - performance.now()));
    const fraction = step / steps;
    if (pinch) await touch('touchMove', centre, cy, radius * (1 + .57 * fraction));
    else await page.mouse.move(startX + width * .32 * fraction, cy + height * .06 * fraction);
    delivered++;
    if (!manual) await page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))));
    step = manual ? Math.min(steps + 1, Math.max(step + 1, Math.floor((performance.now() - start) / duration * steps) + 1)) : step + 1;
    if (step > steps && fraction !== 1) step = steps;
  }
  const result = await page.evaluate(async () => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return window.__stopIsoDirectInput();
  });
  if (output && !pinch) await stage.screenshot({ path: join(output, 'drag-held.png') });
  if (pinch) await touch('touchEnd');
  else {
    await page.mouse.up();
    await page.mouse.move(4, 4);
  }
  await settleIsoPaint(page);
  if (output && !pinch) await stage.screenshot({ path: join(output, 'drag-settled.png') });
  const settled = await page.evaluate(() => {
    const card = window.__isoPaint;
    const host = card._plan3dHost, box = host.canvas.getBoundingClientRect();
    const fullDensity = Math.abs(host.canvas.width - box.width * devicePixelRatio) <= 1;
    const label = window.__isoDirectRoom();
    return { pose: window.__isoDirectPose(), fullDensity, current: host.viewport.painted.camera === host.frame.camera,
      roomErrorPx: label?.offsetParent ? window.__isoDirectError(label) : Infinity,
      moving: label?.closest('.stage')?.hasAttribute('data-hp-3d-overlay-motion') };
  });
  const dot = (a, b) => a.reduce((sum, value, index) => sum + value * b[index], 0);
  const moved = pose => {
    if (!pose.free) return false;
    if (pinch) return dot(pose.eye.map((value, index) => value - result.initial.eye[index]), result.initial.forward) > 1;
    return Math.abs(dot(pose.orientation, result.initial.orientation)) < .9999;
  };
  const same = (a, b) => a.every((value, index) => Math.abs(value - b[index]) < 1e-5);
  const restored = settled.current && moved(settled.pose) && same(settled.pose.eye, result.presented.eye)
    && same(settled.pose.orientation, result.presented.orientation);
  const durationMs = result.gaps.reduce((sum, gap) => sum + gap, 0);
  check(gesture + ' activates through browser input', result.activeFrames > 2);
  check(gesture + ' changes the camera', moved(result.presented));
  check(gesture + ' paints WebGL and visible DOM together', result.alignedFrames > 2 && result.errorPx <= 1);
  check(gesture + ' keeps non-interactive room targets frozen during WebGL motion',
    result.roomMotionFrames > 2 && result.roomTargetsFrozen);
  check(gesture + ' aligns the room targets again at rest', !settled.moving && settled.roomErrorPx <= 1);
  check(gesture + ' retains geometry', result.reused);
  check(gesture + ' keeps the exact end pose', restored);
  check(gesture + ' restores full density at rest', settled.fullDensity);
  return { gesture, delivered, activeFrames: result.activeFrames, errorPx: result.errorPx, roomErrorPx: settled.roomErrorPx,
    roomMotionFrames: result.roomMotionFrames, roomTargetsFrozen: result.roomTargetsFrozen,
    fps: Math.round(10000 * result.gaps.length / durationMs) / 10,
    longFrames: result.gaps.filter(gap => gap > 50).length, longestMs: Math.max(0, ...result.gaps),
    reused: result.reused, restored };
}

try {
  await stage.locator('canvas[data-hp-plan-3d-ready]').waitFor();
  await page.locator('houseplan-card [data-hp="rotate-right"]').click();
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.presentation?.preset?.rotation === 45
    || window.__isoPaint._rotation === 45);
  await settleIsoPaint(page);
  if (output) await mkdir(output, { recursive: true });
  let renderer;
  if (manual) {
    const cdp = await browser.newBrowserCDPSession();
    const { gpu } = await cdp.send('SystemInfo.getInfo');
    renderer = gpu.auxAttributes.glRenderer;
    if (gpu.featureStatus.gpu_compositing !== 'enabled' ||
      await page.evaluate(() => document.visibilityState) !== 'visible') throw Error('Expected a visible GPU-composited window');
    await cdp.detach();
  }
  const results = [await measure('drag'), await measure('pinch')];
  console.log(JSON.stringify({ provenance, renderer, results }));
} finally {
  await session.detach();
  await finish(browser);
}
