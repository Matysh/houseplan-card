/** #2158: with no cached shaders the plan opens first and exact shadows fade in when linked. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const instrument = mode => {
  // 'partial': the browser kept the startup probe and lost the other exact programs.
  const state = window.__exact = { ready: mode === 'warm', early: 0, used: 0, exactCaptures: 0, captures: 0 };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const gl = getContext.call(this, kind, ...args);
    if (kind !== 'webgl2' || !gl || gl.__exactProbe) return gl;
    gl.__exactProbe = true;
    const native = gl.getExtension('KHR_parallel_shader_compile');
    const completion = native?.COMPLETION_STATUS_KHR ?? 0x91b1;
    const wrap = (name, run) => { const original = gl[name].bind(gl); gl[name] = (...args) => run(original, ...args); };
    const shaders = new WeakSet(), exact = new WeakSet();
    let first;
    wrap('getExtension', (original, name) => name === 'KHR_parallel_shader_compile'
      ? native ?? { COMPLETION_STATUS_KHR: completion } : original(name));
    wrap('shaderSource', (original, shader, source) => {
      if (source.includes('#define HP_PHYSICAL_SHADOWS')) shaders.add(shader);
      original(shader, source);
    });
    wrap('attachShader', (original, program, shader) => {
      if (shaders.has(shader)) { exact.add(program); first ??= program; }
      original(program, shader);
    });
    wrap('getProgramParameter', (original, program, name) => name !== completion ? original(program, name)
      : exact.has(program) && !(mode === 'partial' && program === first) ? state.ready : !native || original(program, name));
    wrap('useProgram', (original, program) => {
      const capturing = window.__isoPaint?._plan3dHost?.world.light.reflections.capturing;
      if (program && capturing) { state.captures++; if (exact.has(program)) state.exactCaptures++; }
      if (program && exact.has(program)) { state.used++; if (!state.ready) state.early++; }
      original(program);
    });
    return gl;
  };
};

async function open(mode, reducedMotion) {
  const scene = await startIsoPaintScene({
    // Program order and a comparison within one browser: any Chromium can judge it.
    launchOptions: {}, width: 800, height: 600, browserArgs: ['--enable-unsafe-swiftshader'], reducedMotion,
    configureFixture(fixture) {
      const space = fixture.config.spaces[0];
      fixture.config.spaces = [space];
      Object.assign(space, { cell_cm: 2.54, view_box: [0, 0, 1, 1], openings: [], decor: [], wall_columns: [],
        rooms: [{ id: 'test-room', name: 'Room', area: 'test-area', poly: [[.1,.1],[.9,.1],[.9,.9],[.1,.9]],
          finish: { floor: { material: 'wood', variant: 'board', gloss: 'gloss' } } }],
        partitions: [{ id: 'low-wall', a: [.5,.25], b: [.5,.75], cm: 20, height_cm: 100 }],
        led_strips: [{ id: 'strip', marker: 'strip', points: [[.3,.3],[.3,.7]] }] });
      space.settings = { ...space.settings, glow_enabled: true, wall_section_height_cm: 140,
        time_lighting_3d: false, constant_light_3d: 'day' };
      const ids = ['lamp', 'strip'];
      Object.assign(fixture.config.settings, { glow_radius_cm: 1000, known_devices: ids, new_device_ids: [],
        marker_area_snapshot: Object.fromEntries(ids.map(id => [id, { binding: 'device:' + id, area: 'test-area' }])) });
      fixture.areas = { 'test-area': { area_id: 'test-area', name: 'Room' } };
      fixture.devices = Object.fromEntries(ids.map(id => [id, { id, name: id, area_id: 'test-area' }]));
      fixture.entities = Object.fromEntries(ids.map(id => ['light.' + id, { entity_id: 'light.' + id, device_id: id, platform: 'demo' }]));
      fixture.states = Object.fromEntries(ids.map(id => ['light.' + id, { entity_id: 'light.' + id, state: 'on',
        attributes: { rgb_color: [255,140,30], brightness: 255, color_mode: 'rgb', supported_color_modes: ['rgb'] } }]));
      fixture.config.markers = ids.map(id => ({ id, binding: 'device:' + id, space: space.id, glow_radius_cm: 1000, height_cm: 130 }));
      fixture.layout = { lamp: { s: space.id, x: .7, y: .5 }, strip: { s: space.id, x: .3, y: .5 } };
    },
    initScript: `(${instrument})('${mode}')`,
  });
  await scene.page.waitForFunction(() => window.__isoPaint._plan3dHost?.viewport.painted?.complete
    && window.__isoPaint._plan3dHost.world.light.depthWanted);
  return scene;
}
const settled = page => page.waitForFunction(() => {
  const card = window.__isoPaint, { viewport, world } = card._plan3dHost;
  return !world.light.depthHeld && !viewport.reveal.active && viewport.painted === viewport.frame
    && !world.light.ledShadows.pending && world.light.reflections.floor('test-room')?.map.value && !world.light.reflections.dirty;
});
const pixels = page => page.evaluate(() => {
  const { canvas } = window.__isoPaint._plan3dHost;
  return [...canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data];
});
const distance = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
const pill = page => page.evaluate(() => !!window.__isoPaint.renderRoot.querySelector('.floor-preparation-status'));
const shot = async (page, name) => process.env.HP_SHOTS
  && writeFileSync(`${process.env.HP_SHOTS}/${name}.png`, await page.screenshot());

async function warm() {
  const { page, browser } = await open('warm', 'no-preference');
  try {
    await settled(page);
    assert.equal(await pill(page), false, 'cached programs need no second status');
    const state = await page.evaluate(() => window.__exact);
    assert.ok(state.captures && !state.exactCaptures, 'room captures use the light receivers');
    await shot(page, 'warm');
    return await pixels(page);
  } finally { await browser.close(); }
}

async function cold(reducedMotion, mode = 'cold') {
  const { page, browser } = await open(mode, reducedMotion);
  try {
    const first = await page.evaluate(() => ({ ...window.__exact, held: window.__isoPaint._plan3dHost.world.light.depthHeld,
      reflections: !!window.__isoPaint._plan3dHost.world.light.reflections.floor('test-room')?.map.value }));
    assert.equal(first.held, true, 'the plan is on screen before its exact programs are linked');
    assert.equal(first.used, 0, 'it never draws with an unfinished program');
    assert.equal(first.reflections, false, 'room captures wait for the shadows');
    await page.waitForFunction(() => window.__isoPaint.renderRoot.querySelector('.floor-preparation-status'));
    const plain = await pixels(page);
    await shot(page, 'cold-first-' + reducedMotion);
    const fading = await page.evaluate(() => new Promise(resolve => {
      const { viewport } = window.__isoPaint._plan3dHost;
      const { canvas } = viewport, context = canvas.getContext('2d'), frames = [];
      let began = false;
      const read = () => context.getImageData(0, 0, canvas.width, canvas.height).data;
      const { reveal } = viewport, begin = reveal.begin.bind(reveal), painted = reveal.painted.bind(reveal);
      let before;
      reveal.begin = camera => { before = read(); begin(camera); };
      reveal.painted = camera => {
        painted(camera);
        if (!before || !reveal.active) return;
        // The first blend still is the old picture, translucent edges included.
        const now = read();
        let jump = 0, soft = 0;
        for (let i = 0; i < now.length; i++) jump = Math.max(jump, Math.abs(now[i] - before[i]));
        for (let i = 3; i < now.length; i += 4) if (before[i] > 8 && before[i] < 247) soft++;
        window.__start = { jump, soft };
        before = undefined;
      };
      const sample = () => {
        if (viewport.reveal.active) {
          began = true;
          const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          frames.push(sum / data.length);
        } else if (began || !window.__isoPaint._plan3dHost.world.light.depthHeld) { resolve(frames); return; }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
      window.__exact.ready = true;
    }));
    await settled(page);
    await page.waitForFunction(() => !window.__isoPaint.renderRoot.querySelector('.floor-preparation-status'));
    const exact = await page.evaluate(() => window.__exact);
    assert.ok(exact.used > 0, 'the exact programs draw the plan in the end');
    assert.equal(exact.early, 0);
    assert.equal(exact.exactCaptures, 0);
    await shot(page, 'cold-last-' + reducedMotion);
    assert.equal(await reportPageErrors(), false);
    return { plain, last: await pixels(page), fading, start: await page.evaluate(() => window.__start) };
  } finally { await browser.close(); }
}

const [reference, moving] = await Promise.all([warm(), cold('no-preference')]);
const [still, partial] = await Promise.all([cold('reduce'), cold('reduce', 'partial')]);
for (const { plain, last } of [moving, still, partial]) {
  assert.ok(distance(plain, reference) > .5, 'the fixture has visible shadows to wait for');
  assert.ok(distance(last, reference) < .1, 'both ways end with the same picture: ' + distance(last, reference));
}
assert.ok(new Set(moving.fading.map(value => value.toFixed(3))).size > 2, 'shadows appear gradually');
assert.ok(moving.start.soft > 100, 'the picture has translucent pixels to blend');
assert.ok(moving.start.jump <= 1, 'the fade starts from the old picture: ' + moving.start.jump);
assert.equal(still.fading.length, 0, 'reduced motion shows them at once');
console.log(JSON.stringify({ shadows: distance(moving.plain, reference), fade: moving.fading.length }));
