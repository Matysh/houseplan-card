/** #2162: first opening of an unprepared floor in a 3D view that is already running: the previous
 * floor stays still, and the new one is not drawn with programs that are still linking. */
import assert from 'node:assert/strict';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const instrument = () => {
  // Programs submitted after `hold` do not report completion until `release`.
  const state = window.__links = { hold: false, pending: 0 };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const gl = getContext.call(this, kind, ...args);
    if (kind !== 'webgl2' || !gl || gl.__held) return gl;
    const held = gl.__held = new Set();
    const native = gl.getExtension('KHR_parallel_shader_compile');
    const completion = native?.COMPLETION_STATUS_KHR ?? 0x91b1;
    const wrap = (name, run) => { const original = gl[name].bind(gl); gl[name] = (...args) => run(original, ...args); };
    wrap('getExtension', (original, name) => name === 'KHR_parallel_shader_compile'
      ? native ?? { COMPLETION_STATUS_KHR: completion } : original(name));
    wrap('linkProgram', (original, program) => {
      if (state.hold) { held.add(program); state.pending++; }
      original(program);
    });
    wrap('getProgramParameter', (original, program, name) => name !== completion ? original(program, name)
      : !(state.hold && held.has(program)) && (!native || original(program, name)));
    return gl;
  };
};

const { page, browser } = await startIsoPaintScene({
  // Program order within one browser: any Chromium can judge it.
  launchOptions: {}, width: 700, height: 500, browserArgs: ['--enable-unsafe-swiftshader'],
  configureFixture(fixture) {
    const [space] = fixture.config.spaces;
    Object.assign(space, { cell_cm: 2.54, view_box: [0, 0, 1, 1], openings: [], decor: [], wall_columns: [], partitions: [],
      rooms: [{ id: 'room', name: 'Room', poly: [[.1,.1],[.9,.1],[.9,.9],[.1,.9]] }] });
    space.settings = { ...space.settings, time_lighting_3d: false, constant_light_3d: 'day' };
    const upper = structuredClone(space);
    Object.assign(upper, { id: 'upper', title: 'Upper' });
    Object.assign(upper.rooms[0], { id: 'upper-room', finish: { floor: { material: 'wood', variant: 'board', gloss: 'gloss' } } });
    fixture.config.spaces = [space, upper];
    fixture.config.markers = [];
    fixture.layout = {};
    Object.assign(fixture, { devices: {}, entities: {}, states: {} });
  },
  initScript: `(${instrument})()`,
});
try {
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.settledForPreparation);
  await page.evaluate(() => {
    const card = window.__isoPaint, { viewport, world } = card._plan3dHost;
    const draw = viewport.output.draw;
    window.__ground = world.scene;
    window.__draws = [];
    viewport.output.draw = function (frame, ...rest) {
      // The saved startup picture has its own scene and no completeness.
      if (frame.complete !== undefined) window.__draws.push(frame.scene === window.__ground ? 'ground' : 'upper');
      return draw.call(this, frame, ...rest);
    };
    window.__links.hold = true;
    card._pickSpace('upper');
    // A late texture or shadow slice and a camera tick of the outgoing floor.
    card._plan3dHost.redrawWorld();
    card._plan3dHost.paintCamera({ ...card._view });
  });
  await page.waitForFunction(() => window.__links.pending && window.__isoPaint._plan3dHost.world.scene !== window.__ground
    && !window.__isoPaint._plan3dHost.world.loading);
  await page.waitForTimeout(500);
  const waiting = await page.evaluate(() => ({ ...window.__links, draws: [...window.__draws],
    space: window.__isoPaint._space, ink: [...window.__isoPaint._plan3dHost.canvas.getContext('2d').getImageData(0, 0, 700, 300).data].some(Boolean) }));
  assert.equal(waiting.space, 'upper');
  assert.deepEqual(waiting.draws, [], 'neither floor is drawn while the programs of the new one are linking');
  assert.ok(waiting.ink, 'the previous floor stays on screen');

  await page.evaluate(() => { window.__links.hold = false; });
  await page.waitForFunction(() => window.__isoPaint._plan3dHost.settledForPreparation && !window.__isoPaint._floorSwitch);
  const opened = await page.evaluate(() => window.__draws);
  assert.ok(opened.length && opened.every(floor => floor === 'upper'));

  // A parked floor returns at once, and a cancelled switch leaves a live picture.
  await page.evaluate(() => { window.__links.hold = true; window.__isoPaint._pickSpace(window.__isoPaint._model[0].id); });
  await page.waitForFunction(() => window.__isoPaint._plan3dHost.world.scene === window.__ground && !window.__isoPaint._floorSwitch);
  await page.evaluate(() => {
    window.__links.hold = false;
    const host = window.__isoPaint._plan3dHost;
    window.__draws.length = 0;
    host.holdOutgoing(true);
    host.redrawWorld();
    window.__frozen = window.__draws.length;
    host.holdOutgoing(false);
  });
  await page.waitForFunction(() => window.__draws.includes('ground'));
  assert.equal(await page.evaluate(() => window.__frozen), 0);
  assert.equal(await reportPageErrors(), false);
  console.log(JSON.stringify({ pending: waiting.pending, paints: opened.length }));
} finally { await browser.close(); }
