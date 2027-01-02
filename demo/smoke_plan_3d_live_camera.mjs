import assert from 'node:assert/strict';
import { startIsoPaintScene, settleIsoPaint, zoomIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const twoFrames = page => page.evaluate(() => new Promise(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(resolve))));
const fallbackId = 'perf-device-3';
const start = async mobile => {
  const size = mobile ? { width: 520, height: 820 } : { width: 1280, height: 900 };
  const env = await startIsoPaintScene({ ...size, browserArgs: ['--enable-unsafe-swiftshader'],
    reducedMotion: 'no-preference', hasTouch: mobile, isMobile: mobile,
    configureFixture: fixture => {
      fixture.config.markers.push({ id: fallbackId, binding: `device:${fallbackId}`,
        display: 'icon', icon: 'mdi:hp-1686-uncached' });
    },
    beforeFixture: page => page.evaluate(() => {
      const prototype = customElements.get('ha-icon').prototype;
      const render = prototype._r;
      prototype._r = function () {
        render.call(this);
        if (this.getAttribute('icon') === 'mdi:hp-1686-uncached') this.shadowRoot?.querySelector('path')?.remove();
      };
    }),
  });
  await env.page.locator('houseplan-card canvas[data-hp-plan-3d-ready]').waitFor();
  return env;
};

async function startTrace(page) {
  await page.evaluate(({ delay, fallbackId }) => {
    const c = window.__isoPaint, host = c._plan3dHost;
    const root = c.renderRoot;
    const label = [...root.querySelectorAll('.roomlabel[data-hp-world]')]
      .find(element => element.textContent.includes('Room 1.3'));
    if (!label) throw new Error('Fixture room label is missing');
    const fallback = root.querySelector(`.dev[data-id="${fallbackId}"][data-hp-world]`);
    if (!fallback || fallback.hasAttribute('data-hp-3d-native')
      || getComputedStyle(fallback.querySelector('.device-core')).opacity === '0')
      throw new Error('The moving witness must use a real visible DOM fallback face');
    const [x, z, y] = label.dataset.hpWorld.split(',').map(Number);
    const mesh = host.world.structure.children[0].geometry;
    const viewport = host.viewport;
    if (window.hpCameraWitness?.host !== host) {
      // The free camera object is reused. Clone on the actual copy so a
      // delayed raster cannot be mistaken for the latest requested pose.
      const witness = { host, camera: viewport.painted?.camera.clone() };
      const onPaint = viewport.onPaint.bind(viewport);
      viewport.onPaint = frame => { witness.camera = frame.camera.clone(); onPaint(frame); };
      window.hpCameraWitness = witness;
    }
    const sample = () => {
      const current = root.querySelector('.roomlabel[data-id="' + label.dataset.id + '"]');
      const camera = window.hpCameraWitness.camera;
      if (!current || !camera) return;
      const box = host.canvas.getBoundingClientRect();
      const css = element => {
        const layer = element.offsetParent.getBoundingClientRect();
        return [layer.left + layer.width * parseFloat(element.style.getPropertyValue('--hp-free-x')) / 100,
          layer.top + layer.height * parseFloat(element.style.getPropertyValue('--hp-free-y')) / 100];
      };
      const screen = (a, b, d) => {
        const point = camera.position.clone().set(a, b, d).project(camera);
        return [box.left + (point.x + 1) * box.width / 2, box.top + (1 - point.y) * box.height / 2];
      };
      const [dx, dz, dy] = fallback.dataset.hpWorld.split(',').map(Number);
      const html = css(fallback), gpu = screen(dx, dy, dz);
      const labelCss = css(current), labelGpu = screen(x, y, z);
      const moving = current.closest('.stage').hasAttribute('data-hp-3d-overlay-motion');
      const floor = camera.position.clone().set(x, 0, z).project(camera);
      const cx = box.left + (floor.x + 1) * box.width / 2, cy = box.top + (1 - floor.y) * box.height / 2;
      const inFrame = cx > box.left + 2 && cx < box.right - 2 && cy > box.top + 2 && cy < box.bottom - 2;
      // In the direct view the empty anchor SVG is not the input surface.
      // Ask the browser for the actual interactive floor path instead.
      const hit = inFrame && root.elementsFromPoint(cx, cy).find(el => el.matches('[data-hp-room-hit]'));
      return { time: performance.now(), html, moving, labelCss,
        labelError: Math.hypot(labelCss[0] - labelGpu[0], labelCss[1] - labelGpu[1]),
        mismatch: Math.hypot(html[0] - gpu[0], html[1] - gpu[1]),
        floorHit: hit ? hit.dataset.id === label.dataset.id : null,
        reused: host.world.structure.children[0].geometry === mesh };
    };
    if (delay && !host.delayWitness) {
      const present = viewport.present.bind(viewport);
      viewport.present = (frame, immediate) => {
        if (frame.motion && immediate) requestAnimationFrame(() => present(frame, true));
        else present(frame, immediate);
      };
      host.delayWitness = true;
    }
    window.hpCameraTrace = [];
    window.hpStopCameraTrace?.();
    let tick;
    const trace = () => {
      const fact = sample();
      if (fact) window.hpCameraTrace.push(fact);
      tick = requestAnimationFrame(trace);
    };
    trace();
    window.hpStopCameraTrace = () => cancelAnimationFrame(tick);
  }, { delay: process.env.HP_1566_DELAY_WEBGL === '1', fallbackId });
}

async function finishTrace(page, label, { fast = false, minimum = 3 } = {}) {
  const samples = await page.evaluate(() => {
    window.hpStopCameraTrace();
    return window.hpCameraTrace;
  });
  assert.ok(samples.length >= 3, `${label}: no in-flight samples`);
  let consecutive = 0, fastSamples = 0, moving = 0;
  const delays = [];
  for (let i = 1; i < samples.length; i++) {
    const [a, b] = [samples[i - 1].html, samples[i].html];
    const motion = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (motion < 1) continue;
    moving++;
    delays.push(samples[i].time - samples[i - 1].time);
    consecutive = motion >= 10 ? consecutive + 1 : 0;
    fastSamples = Math.max(fastSamples, consecutive);
  }
  assert.ok(moving >= minimum, `${label}: only ${moving} moving frames`);
  if (fast) assert.ok(fastSamples >= 3, `${label}: witness must expose a one-frame lag`);
  const error = Math.max(...samples.map(fact => fact.mismatch));
  assert.ok(error <= 2, `${label}: GPU/DOM diverged by ${error.toFixed(2)} CSS px`);
  assert.ok(samples.every(fact => fact.moving || fact.labelError <= 2),
    `${label}: an invisible label target must match the painted position after settling`);
  if (fast) {
    const movingTargets = samples.filter(fact => fact.moving).map(fact => fact.labelCss.join(','));
    assert.ok(movingTargets.some((target, i) => i > 0 && target === movingTargets[i - 1]),
      `${label}: the invisible target must stay at rest during visible motion`);
  }
  assert.ok(!samples.some(fact => fact.floorHit === false), `${label}: floor hit belongs to a different room`);
  assert.ok(samples.every(fact => fact.reused), `${label}: motion rebuilt the world mesh`);
  delays.sort((a, b) => a - b);
  const p95 = delays[Math.ceil(delays.length * .95) - 1];
  console.log(`${label}: ${moving} moving frames; maximum error ${error.toFixed(3)} px`
    + (p95 === undefined ? '' : `; local frame interval p95 ${p95.toFixed(1)} ms`));
}

const { page, browser } = await start(false);
try {
  const card = page.locator('#host > houseplan-card');
  // The wide desktop fixture has inline controls. Playwright waits for a
  // stable click target even when software WebGL delays browser frames.
  const clickAction = action => card.locator('.head [data-hp="' + action + '"]').click();
  const stage = card.locator('.stage');
  await zoomIsoPaint(page, 1.8);
  const rect = await stage.boundingBox();
  const x = rect.x + rect.width * .20, y = rect.y + rect.height * .69;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, -40);
  await page.waitForFunction(() => window.__isoPaint._plan3dHost.freeCamera);
  await settleIsoPaint(page);
  await startTrace(page);
  await page.mouse.down({ button: 'right' });
  for (let step = 1; step <= 6; step++) {
    // #2165: the camera divides a step between frames. Steps this long still
    // move the picture by more than 10 px in each of them.
    await page.mouse.move(x + step * 60, y + step * 8);
    await twoFrames(page);
  }
  // The held camera arrives before the release, so the release may not move it.
  await page.waitForFunction(() => !window.__isoPaint._plan3dHost.goal);
  await finishTrace(page, 'held pan', { fast: true });
  const lastHeld = await page.evaluate(() => window.hpCameraTrace.at(-1).html);
  await page.mouse.up({ button: 'right' });
  const pickedImmediately = await card.evaluate(c => [...c.renderRoot.querySelectorAll('.dev[data-hp-3d-native]')]
    .some(element => {
      const bounds = element.querySelector('.device-core').getBoundingClientRect();
      return c._plan3dHost.pick(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2) === element.dataset.id;
    }));
  assert.ok(pickedImmediately, 'native pick is available after releasing pan without waiting for a redraw');
  await settleIsoPaint(page);
  await startTrace(page);
  await twoFrames(page);
  await finishTrace(page, 'pan terminal', { minimum: 0 });
  const terminal = await page.evaluate(() => window.hpCameraTrace.at(-1).html);
  assert.ok(Math.hypot(lastHeld[0] - terminal[0], lastHeld[1] - terminal[1]) <= 2, 'terminal pan must not jump');

  const wheel = async (name, delta, anchor) => {
    await page.mouse.move(rect.x + anchor * rect.width, rect.y + rect.height * .55);
    await startTrace(page);
    for (let i = 0; i < 7; i++) {
      await page.mouse.wheel(0, delta);
      await twoFrames(page);
    }
    await settleIsoPaint(page);
    await finishTrace(page, name);
  };
  await wheel('wheel in near center', -40, .55);
  await wheel('wheel out near edge', 40, .85);
  // Free azimuth is already aligned with the saved preset. The first
  // command returns to that preset; the next command advances to 45°.
  await clickAction('rotate-right');
  await page.waitForFunction(() => !window.__isoPaint._plan3dHost.freeCamera);
  assert.equal(await card.evaluate(c => c._rotation), 0);
  await clickAction('rotate-right');
  await page.waitForFunction(() => window.__isoPaint._rotation === 45 && !window.__isoPaint._plan3dHost.freeCamera);
  await settleIsoPaint(page);
  const iconReading = await card.evaluate(c => {
    const root = c.renderRoot;
    return c._plan3dHost.markers.flatMap(marker => {
      const node = root.querySelector(`.dev[data-id="${CSS.escape(marker.id)}"] .device-core > ha-icon`);
      const glyph = marker.faces[0]?.glyph;
      if (!node || !glyph || glyph.kind !== 'icon') return [];
      const style = getComputedStyle(node);
      const local = style.transform === 'none' ? 0 : Math.atan2(new DOMMatrix(style.transform).b, new DOMMatrix(style.transform).a);
      const expected = Number.parseFloat(style.rotate) * Math.PI / 180 + local;
      return [{ id: marker.id, aligned: Number.isFinite(glyph.angle)
        && Math.abs(Math.sin((glyph.angle - expected) / 2)) < 1e-5 }];
    });
  });
  assert.ok(iconReading.length > 8 && iconReading.every(icon => icon.aligned),
    'direct 3D inks use the same reading rotation as the interactive SVG/CSS markers');
  await wheel('perspective wheel near edge', 39, .82);

  await clickAction('zoom-fit');
  await settleIsoPaint(page);
  await startTrace(page);
  await clickAction('zoom-in');
  await settleIsoPaint(page);
  // In 3D the button requests one physical dolly step and then repaints
  // at full fidelity in the same pose.
  await finishTrace(page, 'zoom button', { minimum: 1 });
  await clickAction('zoom-fit');
  await settleIsoPaint(page);
  const hits = await card.evaluate(c => [...c.renderRoot.querySelectorAll('.dev[data-hp-3d-native]')]
    .filter(element => {
      const rect = element.querySelector('.device-core').getBoundingClientRect();
      return c._plan3dHost.pick(rect.x + rect.width / 2, rect.y + rect.height / 2) === element.dataset.id;
    }).length);
  assert.ok(hits >= 8, `the visible frame must receive its device hits, saw ${hits}`);
  await startTrace(page);
  await card.locator('.roomlabel .rlfit', { hasText: 'Room 1.3' }).press('Enter');
  await page.waitForFunction(() => window.__isoPaint._roomFocus?.roomId
    && !window.__isoPaint._plan3dHost.returning);
  await settleIsoPaint(page);
  await finishTrace(page, 'room focus', { minimum: 1 });
  await page.setViewportSize({ width: 1060, height: 800 });
  await settleIsoPaint(page);
  await startTrace(page);
  await twoFrames(page);
  await finishTrace(page, 'resized perspective viewport', { minimum: 0 });
  const idle = await card.evaluate(async c => {
    const snapshot = c._plan3dHost.viewport.painted;
    for (let i = 0; i < 10; i++) await new Promise(resolve => requestAnimationFrame(resolve));
    return c._plan3dHost.viewport.painted === snapshot;
  });
  assert.ok(idle, 'a settled camera must not keep drawing');
} finally {
  await browser.close();
}

const touch = await start(true);
try {
  await zoomIsoPaint(touch.page, 1.5);
  const rect = await touch.page.locator('#host > houseplan-card .stage').boundingBox();
  const x = rect.x + rect.width * .47, y = rect.y + rect.height * .52;
  const session = await touch.page.context().newCDPSession(touch.page);
  const spread = (type, radius) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints: type === 'touchEnd' ? [] : [{ id: 0, x: x - radius, y }, { id: 1, x: x + radius, y }],
  });
  await startTrace(touch.page);
  await spread('touchStart', 39);
  for (const r of [51, 65, 80, 98, 113]) {
    await spread('touchMove', r);
    await twoFrames(touch.page);
  }
  await finishTrace(touch.page, 'held mobile pinch');
  await spread('touchEnd', 0);
  await settleIsoPaint(touch.page);
  if (await reportPageErrors()) throw new Error('Uncaught browser error while moving the camera');
} finally {
  await touch.browser.close();
}
