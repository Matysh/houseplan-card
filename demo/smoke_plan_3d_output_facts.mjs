/** #2171: the GPU name is asked from the shared context once and shown next to the version, the rate of
 * 3D paints is observed without drawing, and a stand can keep the full raster during movement. */
import assert from 'node:assert/strict';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const NAME = 'ANGLE (Test, Generic GPU 42 Direct3D11 vs_5_0 ps_5_0, D3D11)';
const instrument = name => {
  const state = window.__gpu = { contexts: 0, reads: 0 };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const gl = getContext.call(this, kind, ...args);
    if (kind !== 'webgl2' || !gl || gl.__named) return gl;
    gl.__named = true;
    state.contexts++;
    const getExtension = gl.getExtension.bind(gl), getParameter = gl.getParameter.bind(gl);
    gl.getExtension = id => id === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : getExtension(id);
    gl.getParameter = id => id === 0x9246 ? (state.reads++, name) : getParameter(id);
    return gl;
  };
};
const open = (name, writer) => startIsoPaintScene({
  editableFinishes: writer,
  // Facts, not pixels: any Chromium can judge them.
  launchOptions: {}, width: 700, height: 500, browserArgs: ['--enable-unsafe-swiftshader'],
  configureFixture(fixture) {
    const [space] = fixture.config.spaces;
    Object.assign(space, { cell_cm: 2.54, view_box: [0, 0, 1, 1], openings: [], decor: [], wall_columns: [], partitions: [],
      rooms: [{ id: 'room', name: 'Room', poly: [[.1,.1],[.9,.1],[.9,.9],[.1,.9]] }] });
    space.settings = { ...space.settings, time_lighting_3d: false, constant_light_3d: 'day' };
    fixture.config.spaces = [space];
    fixture.config.markers = [];
    fixture.layout = {};
    Object.assign(fixture, { devices: {}, entities: {}, states: {} });
  },
  initScript: `(${instrument})(${JSON.stringify(name)})`,
});
/** The line beside the version and the one beside the 3D switch. */
const shown = (page, writer = true) => page.evaluate(async writer => {
  const card = window.__isoPaint, read = {};
  for (const [name, open, dialog] of [['about', '_openSupportDialog', '#support-dialog'], ['settings', '_openSettingsDialog', '[data-kind="settings"]']].slice(0, writer ? 2 : 1)) {
    card[open]();
    const find = () => card.renderRoot.querySelector(`${dialog} .body`);
    for (let i = 0; i < 500 && !find(); i++) await new Promise(resolve => setTimeout(resolve, 20));
    const body = find();
    read[name] = body?.querySelector('[data-hp="plan-3d-about"]')?.textContent ?? null;
    read[`${name}Fits`] = body.scrollWidth <= body.clientWidth + 1;
    card._supportDialog = card._settingsDialog = null;
    await card.updateComplete;
  }
  return read;
}, writer);

const { page, browser } = await open(NAME, true);
try {
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.settledForPreparation);
  const facts = () => page.evaluate(() => window.__isoPaint.houseplan3dDiagnostics());
  const settled = await facts();
  assert.equal(settled.gpu, NAME);
  assert.equal(settled.output.motion, undefined, 'a settled plan has no frame rate');
  assert.ok(settled.output.width > 0 && settled.output.height > 0);
  assert.deepEqual(await page.evaluate(() => window.__gpu), { contexts: 1, reads: 1 }, 'one context, asked once');

  const move = setup => page.evaluate(async setup => {
    const card = window.__isoPaint, host = card._plan3dHost, { viewport } = host;
    if (setup.full !== undefined) card.houseplan3dFullMotion(setup.full);
    const before = card.houseplan3dDiagnostics().output.motion?.frames ?? 0;
    // A gesture chooses its own scale when it starts; hold the wanted one.
    viewport.motionResolution.move = () => { viewport.motionResolution.scale = .5; };
    const view = { ...card._view };
    for (let i = 1; i <= 5; i++) {
      viewport.motionResolution.painted = () => {};
      host.paintCamera({ ...view, x: view.x + i * view.w / 100 });
      await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
    }
    delete viewport.motionResolution.painted;
    delete viewport.motionResolution.move;
    const { motion } = card.houseplan3dDiagnostics().output;
    return { ...motion, frames: motion.frames - before };
  }, setup);
  const reduced = await move({});
  assert.ok(reduced.frames >= 2 && reduced.frames <= 5, `camera paints are counted: ${reduced.frames}`);
  assert.equal(reduced.scale, .5);
  assert.ok(Math.abs(reduced.width - settled.output.width / 2) <= 1);
  const full = await move({ full: true });
  assert.equal(full.scale, 1);
  assert.deepEqual([full.width, full.height], [settled.output.width, settled.output.height], 'the stand keeps the full raster');
  const last = await move({ full: false });
  // An animation under the still camera uses the full raster and keeps the camera's facts.
  const animated = await page.evaluate(async () => {
    const card = window.__isoPaint, host = card._plan3dHost;
    host.viewport.present({ ...host.frame, motion: false, animated: true }, true);
    return card.houseplan3dDiagnostics().output;
  });
  assert.equal(animated.animation.scale, 1);
  assert.equal(animated.motion.scale, .5, 'support still gets the scale of the last movement');
  assert.equal(animated.motion.at, last.at);
  assert.equal(last.series, full.series, 'paints without a still frame between them are one movement');
  await page.waitForFunction(() => window.__isoPaint._plan3dHost.settledForPreparation);
  await page.evaluate(() => { const host = window.__isoPaint._plan3dHost; host.viewport.present({ ...host.frame, motion: false }, true); });
  const next = await move({});
  assert.equal(next.series, last.series + 1, 'a still frame ends the movement');
  // The card itself paints that still frame: two clicks of the wheel are two movements.
  const box = await page.evaluate(() => {
    const { x, y, width, height } = window.__isoPaint._plan3dHost.canvas.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2 };
  });
  await page.mouse.move(box.x, box.y);
  const clicks = [];
  for (let i = 0; i < 3; i++) {
    const { frames } = (await facts()).output.motion;
    await page.mouse.wheel(0, -120);
    await page.waitForFunction(frames => window.__isoPaint.houseplan3dDiagnostics().output.motion.frames > frames, frames);
    await page.waitForTimeout(1000);
    await page.waitForFunction(() => window.__isoPaint._plan3dHost.settledForPreparation);
    clicks.push((await facts()).output.motion.series);
  }
  assert.deepEqual(clicks.slice(1), [clicks[0] + 1, clicks[0] + 2], 'every wheel click is its own movement');

  await page.waitForFunction(() => window.__isoPaint._plan3dHost.settledForPreparation);
  const idle = await page.evaluate(async () => {
    const card = window.__isoPaint, { output } = card._plan3dHost.viewport, { draw } = output;
    let draws = 0;
    output.draw = function (...args) { draws++; return draw.apply(this, args); };
    const before = card.houseplan3dDiagnostics().output.motion;
    for (let i = 0; i < 20; i++) { card.houseplan3dDiagnostics(); await new Promise(resolve => setTimeout(resolve, 25)); }
    delete output.draw;
    return { draws, before, after: card.houseplan3dDiagnostics().output.motion };
  });
  assert.equal(idle.draws, 0, 'observation never draws');
  assert.deepEqual(idle.after, idle.before, 'the last measured movement stays');

  assert.deepEqual(await shown(page), { about: `3D: ${NAME}`, aboutFits: true, settings: `3D: ${NAME}`, settingsFits: true });
  assert.equal(await page.evaluate(() => window.__gpu.reads), 1);

  // A plan that fell back to 2D names the existing reason instead of the GPU.
  await page.evaluate(async () => {
    const card = window.__isoPaint;
    card._plan3dHost.viewport.fail('webgl-lost');
    while (card._effectiveProjection() === 'iso') await new Promise(resolve => setTimeout(resolve, 20));
    await card.updateComplete;
  });
  const fallback = await shown(page);
  assert.equal(fallback.about, '3D: The WebGL context could not recover.');
  assert.equal(fallback.settings, fallback.about);
  // The editors are flat, but the reason of the View's fallback stays.
  await page.evaluate(async () => { window.__isoPaint._setMode('plan'); });
  await page.waitForFunction(() => window.__isoPaint._mode === 'plan' && !window.__isoPaint._modeTransitionBusy);
  assert.equal((await shown(page)).about, fallback.about);
  assert.equal(await reportPageErrors(), false);
  console.log(JSON.stringify({ gpu: settled.gpu, reduced, full }));
} finally { await browser.close(); }

// A reader has a shorter version window and no settings.
const reader = await open(NAME, false);
try {
  await reader.page.waitForFunction(() => window.__isoPaint._plan3dHost?.settledForPreparation);
  assert.deepEqual(await shown(reader.page, false), { about: `3D: ${NAME}`, aboutFits: true });
} finally { await reader.browser.close(); }

// Real animations of the card: lamps that fade and a vacuum that drives, with pauses between them.
const robot = 'vacuum.rate_test', lamp = 'light.rate_test';
const scene = await startIsoPaintScene({
  launchOptions: {}, width: 700, height: 500, browserArgs: ['--enable-unsafe-swiftshader'], reducedMotion: 'no-preference',
  configureFixture(fixture) {
    const [space] = fixture.config.spaces;
    Object.assign(space, { cell_cm: 5, view_box: [0, 0, 1, 1], openings: [], decor: [], wall_columns: [], partitions: [], led_strips: [],
      rooms: [{ id: 'room', name: 'Room', area: 'room', poly: [[.1,.1],[.9,.1],[.9,.9],[.1,.9]] }] });
    space.settings = { ...space.settings, glow_enabled: true, time_lighting_3d: false, constant_light_3d: 'day' };
    fixture.config.spaces = [space];
    fixture.areas = { room: { area_id: 'room', name: 'Room' } };
    fixture.devices = { robot: { id: 'robot', name: 'Robot' }, lamp: { id: 'lamp', name: 'Lamp', area_id: 'room' } };
    fixture.entities = { [robot]: { entity_id: robot, device_id: 'robot', platform: 'tasshack' },
      [lamp]: { entity_id: lamp, device_id: 'lamp', platform: 'demo' } };
    fixture.states = {
      [robot]: { entity_id: robot, state: 'cleaning', attributes: { vacuum_position: { x: 300, y: 300 }, map_name: 'test' } },
      [lamp]: { entity_id: lamp, state: 'off', attributes: { rgb_color: [255,140,30], brightness: 255, color_mode: 'rgb', supported_color_modes: ['rgb'] } },
    };
    Object.assign(fixture.config.settings, { known_devices: ['robot', 'lamp'], new_device_ids: [],
      marker_area_snapshot: { lamp: { binding: 'device:lamp', area: 'room' } } });
    fixture.config.markers = [{ id: 'lamp', binding: 'device:lamp', space: space.id, glow_radius_cm: 500 },
      { id: 'robot', binding: 'device:robot', name: 'Robot', icon: 'mdi:robot-vacuum', space: space.id,
        vacuum: { source: robot, trail_mode: 'never', map_routes: [
          { id: 'route', source: robot, map_id: 'test', space: space.id, calibration: [1,0,0,0,1,0] }] } }];
    fixture.layout = { lamp: { s: space.id, x: .7, y: .5 }, robot: { s: space.id, x: .2, y: .2 } };
  },
});
try {
  const { page } = scene;
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.settledForPreparation);
  /** Change one state and return the series of every animation paint until the card is still again. */
  const animate = (entity, next, { pulse = false, vanish = false } = {}) => page.evaluate(async ({ entity, next, pulse, vanish }) => {
    const card = window.__isoPaint, host = card._plan3dHost, { viewport } = host;
    const facts = () => viewport.facts.animation ?? { frames: 0, series: 0 };
    const series = [], change = next => {
      const { states } = card.hass, old = states[entity];
      card.hass = { ...card.hass, states: { ...states, [entity]: { ...old, ...next, attributes: { ...old.attributes, ...next.attributes } } } };
    };
    let { frames } = facts(), still = 0;
    change(next);
    // One second without an animation paint is the pause before the next one.
    for (const from = performance.now(); still < 1000 && performance.now() - from < 12000;) {
      // The robot stops being active while its puck is still driving.
      if (vanish && series.length >= 5) { vanish = false; change({ state: 'docked' }); }
      const at = performance.now();
      await new Promise(resolve => requestAnimationFrame(resolve));
      await new Promise(resolve => setTimeout(resolve));
      // What the timer of a pulsing device does about 20 times a second.
      if (pulse) host.scheduleAnimation(false, host.now());
      const now = facts();
      if (now.frames !== frames) { series.push(now.series); still = 0; } else still += performance.now() - at;
      frames = now.frames;
    }
    return { paints: series.length, series: [...new Set(series)] };
  }, { entity, next, pulse, vanish });
  // The first fade compiles its shaders and may be one long frame.
  await animate(lamp, { state: 'on' });
  await animate(lamp, { state: 'off' });
  const on = await animate(lamp, { state: 'on' });
  const off = await animate(lamp, { state: 'off' });
  const drives = [];
  for (const [x, options] of [[600, {}], [350, {}], [650, { pulse: true }], [300, { vanish: true }]])
    drives.push(await animate(robot, { attributes: { vacuum_position: { x, y: 500 } } }, options));
  assert.ok(drives[3].paints < drives[1].paints / 2, 'the robot vanished in the middle of its movement');
  const again = await animate(lamp, { state: 'on' });
  const last = await animate(lamp, { state: 'off' });
  const all = [on, off, ...drives, again, last];
  for (const [i, { paints, series }] of all.entries()) {
    assert.ok(paints >= 2, `animation ${i} was painted: ${paints}`);
    assert.deepEqual(series, [on.series[0] + i], `animation ${i} is one series from its first paint to the last`);
  }
  console.log(JSON.stringify(all));
  assert.equal(await reportPageErrors(), false);
} finally { await scene.browser.close(); }
