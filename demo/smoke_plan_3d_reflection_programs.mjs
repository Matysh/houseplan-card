/** #2146: a room capture only draws with programs that Three linked in an earlier turn. */
import assert from 'node:assert/strict';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const instrument = parallelLinks => {
  const state = window.__capturePrograms = { used: 0, late: 0, unfinished: 0 };
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
    const gl = getContext.call(this, kind, ...args);
    if (kind !== 'webgl2' || !gl || gl.__captureProbe) return gl;
    gl.__captureProbe = true;
    const native = gl.getExtension('KHR_parallel_shader_compile');
    const completion = native?.COMPLETION_STATUS_KHR ?? 0x91b1;
    const wrap = (name, run) => { const original = gl[name].bind(gl); gl[name] = (...args) => run(original, ...args); };
    const thisTurn = new WeakSet(), polls = new WeakMap();
    wrap('getExtension', (original, name) => name !== 'KHR_parallel_shader_compile' ? original(name)
      : parallelLinks ? native ?? { COMPLETION_STATUS_KHR: completion } : null);
    wrap('linkProgram', (original, program) => {
      thisTurn.add(program);
      setTimeout(() => thisTurn.delete(program));
      original(program);
    });
    wrap('getProgramParameter', (original, program, name) => {
      if (name !== completion) return original(program, name);
      // Report every link as unfinished at first, like a busy driver.
      const count = (polls.get(program) ?? 0) + 1;
      polls.set(program, count);
      return count > 2 && (!native || original(program, name));
    });
    wrap('useProgram', (original, program) => {
      if (program && window.__isoPaint?._plan3dHost?.world.light.reflections.capturing) {
        state.used++;
        if (thisTurn.has(program)) state.late++;
        if (parallelLinks && !(polls.get(program) > 2)) state.unfinished++;
      }
      original(program);
    });
    return gl;
  };
};

async function scenario(parallelLinks) {
  const { page, browser } = await startIsoPaintScene({
    // Program order, no pixels: any Chromium can judge it.
    launchOptions: {}, width: 800, height: 600, browserArgs: ['--enable-unsafe-swiftshader'],
    configureFixture(fixture) {
      fixture.config.spaces = [fixture.config.spaces[0]];
      for (const room of fixture.config.spaces[0].rooms)
        room.finish = { floor: { material: 'wood', variant: 'board', gloss: 'gloss' } };
    },
    initScript: `(${instrument})(${parallelLinks})`,
  });
  try {
    await page.waitForFunction(() => {
      const world = window.__isoPaint._plan3dHost?.world;
      return [...(world?.floorFinishes?.covered ?? [])].some(id => world.light.reflections.floor(id)?.map.value);
    });
    const result = await page.evaluate(() => window.__capturePrograms);
    assert.ok(result.used, 'the capture draws the room');
    assert.equal(result.late, 0, 'the capture links nothing of its own');
    assert.equal(result.unfinished, 0, 'every capture program reported completion first');
    // #2147: the shader fills what the capture leaves transparent, such as the open top.
    const [up, down] = await page.evaluate(() => {
      const host = window.__isoPaint._plan3dHost, { reflections } = host.world.light;
      const { target } = reflections.rooms.find(room => room.map.value), middle = target.width / 2;
      return [2, 3].map(face => {
        const pixel = new Uint8Array(4);
        host.viewport.output.renderer.readRenderTargetPixels(target, middle, middle, 1, 1, pixel, face);
        return pixel[3];
      });
    });
    assert.deepEqual([up, down], [0, 255], 'only real surfaces are opaque in a capture');
    assert.equal(await reportPageErrors(), false);
    console.log(JSON.stringify({ parallelLinks, ...result }));
  } finally {
    await browser.close();
  }
}

await Promise.all([scenario(true), scenario(false)]);
