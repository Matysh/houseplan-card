/** #2162: a floor with an endless animation opens from another 3D floor while its programs are
 * still linking. The lamp coat of an unavailable device repaints every frame (#1778). */
import assert from 'node:assert/strict';
import { launch, reportPageErrors, watchPage } from './serve.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';
import { furniture, mountLamps } from './helpers/light-models-fixture.mjs';

const instrument = () => {
  // Report each link a moment later, as a driver with parallel compilation does.
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const gl = getContext.call(this, kind, ...args);
    if (kind !== 'webgl2' || !gl || gl.__links) return gl;
    const links = gl.__links = new WeakMap();
    const native = gl.getExtension('KHR_parallel_shader_compile');
    const completion = native?.COMPLETION_STATUS_KHR ?? 0x91b1;
    const wrap = (name, run) => { const original = gl[name].bind(gl); gl[name] = (...args) => run(original, ...args); };
    wrap('getExtension', (original, name) => name === 'KHR_parallel_shader_compile'
      ? native ?? { COMPLETION_STATUS_KHR: completion } : original(name));
    wrap('linkProgram', (original, program) => { links.set(program, performance.now()); original(program); });
    wrap('getProgramParameter', (original, program, name) => name !== completion ? original(program, name)
      : performance.now() - (links.get(program) ?? 0) > 300 && (!native || original(program, name)));
    return gl;
  };
};
const { page, browser } = await launch({ width: 800, height: 600 }, 1, ['--enable-unsafe-swiftshader'], {
  reducedMotion: 'no-preference',
  createPage: async context => { await context.addInitScript(instrument); return watchPage(await context.newPage()); },
});
try {
  await installHpTestOnPage(page);
  await mountLamps(page);
  const lamp = furniture('l', 'test_pendant', 480, 330, 60, 60, { height_cm: 40, elevation_auto: true, light: { marker: 'a', active: true } });
  await page.evaluate(async lamp => {
    await __hpTest.setServerConfig(cfg => {
      const upper = structuredClone(cfg.spaces[0]);
      Object.assign(upper, { id: 'f2', title: 'Upper', decor: [lamp] });
      upper.rooms[0].id = 'upper-room';
      cfg.spaces.push(upper);
      cfg.markers.find(marker => marker.id === 'a').space = 'f2';
    });
    await __hpTest.setLayout({ a: { s: 'f2', x: 1, y: 1 }, b: { s: 'f1', x: 3.4, y: 2.5 }, c: { s: 'f1', x: 1, y: 2.5 } });
    __lamps.set('light.lamp_a', 'unavailable');
    await __hpTest.setVolumetricView(true);
  }, lamp);
  await page.waitForFunction(() => {
    const view = __card._plan3dHost?.viewport;
    return view?.painted?.complete && view.painted === view.frame && !__card._floorSwitch;
  });
  await page.evaluate(() => {
    const host = window.__host = __card._plan3dHost;
    window.__ground = host.world.scene;
    host.canPrepareFloor = () => false;
    window.__asked = 0;
    const tick = host.world.constructor.prototype.animateLampAlerts;
    host.world.constructor.prototype.animateLampAlerts = function (time) {
      const live = tick.call(this, time);
      if (live) window.__asked++;
      return live;
    };
    __card._pickSpace('f2');
  });
  await page.waitForFunction(() => {
    const { viewport, world } = __card._plan3dHost ?? {};
    return __card._space === 'f2' && viewport?.painted?.complete && viewport.painted.scene === world.scene
      && world.scene !== window.__ground && !__card._floorSwitch;
  }, undefined, { timeout: 11_000 });
  const before = await page.evaluate(() => window.__asked);
  assert.ok(before > 0, 'the new floor does ask for an endless animation');
  await page.waitForFunction(count => window.__asked > count + 5, before);
  assert.equal(await page.evaluate(() => __card._plan3dHost === window.__host), true, '3D has not failed or restarted');

  // Leaving while exact shadows are still linked leaves nothing of the old floor to paint.
  const held = await page.evaluate(() => new Promise(resolve => {
    const { viewport } = window.__host, draw = viewport.output.draw;
    let draws = 0;
    viewport.output.draw = function (frame, ...rest) { if (frame.complete !== undefined) draws++; return draw.call(this, frame, ...rest); };
    viewport.onRefine?.(true);
    viewport.refinement = { looked: performance.now(), waited: 0, rounds: 0, timer: setTimeout(() => viewport.pollRefinement(), 50) };
    viewport.present({ ...viewport.frame });
    window.__host.holdOutgoing(true);
    const pending = !!viewport.refinement;
    setTimeout(() => { const during = draws; window.__host.holdOutgoing(false); setTimeout(() => resolve({ pending, during, after: draws }), 400); }, 400);
  }));
  assert.equal(held.pending, false);
  assert.equal(held.during, 0, 'a held floor is not painted');
  assert.ok(held.after > 0, 'a cancelled switch leaves a live picture');
  assert.equal(await reportPageErrors(), false);
  console.log(JSON.stringify(held));
} finally { await browser.close(); }
