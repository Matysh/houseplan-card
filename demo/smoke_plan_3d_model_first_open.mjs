/** #2136: the first 3D open links GLB shaders before drawing and keeps one loading status. */
import assert from 'node:assert/strict';
import { modelGlbFixture } from './helpers/model-glb-fixture.mjs';
import { lampCatalog } from './helpers/light-models-fixture.mjs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const { bytes, row } = modelGlbFixture();
const stock = lampCatalog(), stockId = stock.manifest.items.test_table.model;
const { page, browser } = await startIsoPaintScene({
  // Program order and DOM continuity, no pixels: any Chromium can judge them.
  launchOptions: {}, width: 900, height: 720, browserArgs: ['--enable-unsafe-swiftshader'], reducedMotion: 'no-preference',
  configureFixture(fixture) {
    fixture.decorAssets = [row];
    fixture.stockCatalog = { automatic: true, loading: false, error: null, manifest: stock.manifest,
      reference: { format: 1, version: stock.manifest.version, sha256: 'c'.repeat(64) } };
    fixture.config.spaces = [fixture.config.spaces[0]];
    fixture.config.spaces[0].decor = [{ id: 'model', kind: 'model3d', asset_id: row.asset_id, name: row.name,
      x: .36, y: .36, w: .15, h: .075, height_cm: 60, elevation_cm: 0 },
    { id: 'table', kind: 'furniture', symbol: 'test_table', x: .6, y: .36, w: .16, h: .09 }];
  },
  async beforeFixture(page) {
    await page.route('**' + row.url, async route => {
      // Longer than the delay after which a hidden status would come back.
      await new Promise(resolve => setTimeout(resolve, 400));
      await route.fulfill({ contentType: row.mime, body: bytes });
    });
    await page.route('**/' + stockId + '.glb', route => route.fulfill({ contentType: row.mime, body: stock.bytes }));
  },
  initScript: () => {
    window.__modelPrograms = [];
    window.__statusFrames = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      const gl = getContext.call(this, kind, ...args);
      if (kind !== 'webgl2' || !gl || gl.__modelProbe) return gl;
      gl.__modelProbe = true;
      const parallel = gl.getExtension('KHR_parallel_shader_compile');
      const completion = parallel?.COMPLETION_STATUS_KHR ?? 0x91b1;
      const wrap = (name, run) => { const native = gl[name].bind(gl); gl[name] = (...args) => run(native, ...args); };
      wrap('getExtension', (native, name) => name === 'KHR_parallel_shader_compile'
        ? parallel ?? { COMPLETION_STATUS_KHR: completion } : native(name));
      const shaders = new WeakSet(), programs = new WeakSet(), completed = new WeakSet();
      wrap('shaderSource', (native, shader, source) => {
        // The physical receiver of the plan, not the thumbnail of the same GLB.
        if (/#define SHADER_TYPE MeshStandardMaterial/.test(source) && source.includes('uHpLights')) shaders.add(shader);
        native(shader, source);
      });
      wrap('attachShader', (native, program, shader) => {
        if (shaders.has(shader)) programs.add(program);
        native(program, shader);
      });
      wrap('getProgramParameter', (native, program, name) => {
        const value = name === completion && !parallel ? true : native(program, name);
        if (name === completion && value) completed.add(program);
        return value;
      });
      wrap('useProgram', (native, program) => {
        const viewport = window.__isoPaint?._plan3dHost?.viewport;
        if (viewport && !viewport.initialComplete && programs.has(program))
          window.__modelPrograms.push(completed.has(program));
        native(program);
      });
      return gl;
    };
    const sample = () => {
      const card = document.querySelector('houseplan-card');
      const stage = card?.shadowRoot?.querySelector('.stage');
      // The harness replaces its own default card with this one.
      if (stage && card === window.__isoPaint) {
        const pill = card.shadowRoot.querySelector('.floor-preparation-status');
        const motion = name => pill?.getAnimations({ subtree: true }).find(item => item.animationName === name);
        window.__statusFrames.push(pill ? { spin: motion('hp-ui-spin')?.startTime,
          entering: motion('hp-ui-appear')?.playState === 'running' } : null);
      }
      if (card !== window.__isoPaint || !card?._plan3dHost?.viewport.initialComplete) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  },
});

try {
  await page.waitForFunction(() => window.__isoPaint._plan3dHost?.viewport.painted?.complete
    && window.__isoPaint._plan3dHost.world.hasModels);
  const { programs, frames } = await page.evaluate(() => ({ programs: window.__modelPrograms, frames: window.__statusFrames }));
  assert.ok(programs.length, 'the first complete frame draws the physical model');
  assert.ok(programs.every(Boolean), 'its real programs completed asynchronously before use');

  const first = frames.findIndex(Boolean), last = frames.findLastIndex(Boolean);
  assert.ok(first >= 0, 'a cold 3D open shows its status');
  const wait = frames.slice(first, last + 1);
  assert.ok(wait.every(Boolean), 'the status never blinks during one wait');
  assert.ok(wait.every(frame => frame.spin === 0), 'every icon turns from the same origin');
  const settled = wait.findIndex(frame => !frame.entering);
  assert.ok(settled < 0 || wait.slice(settled).every(frame => !frame.entering), 'the status slides in only once');
  assert.equal(await reportPageErrors(), false);
  console.log(JSON.stringify({ programs: programs.length, statusFrames: wait.length }));
} finally {
  await browser.close();
}
