import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finish, launchColdView, requirePinnedBrowser } from './serve.mjs';
import { fixture, mountResumeFixture } from './helpers/plan-3d-resume-fixture.mjs';

requirePinnedBrowser('first complete WebGL frame and startup faults');
const html = readFileSync(new URL('./srv/demo.html', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('./srv/assets/houseplan-assets.json', import.meta.url), 'utf8'));
const chunk = manifest.files.find(file => /(?:^|\/)plan-3d-runtime-[^/]+\.js$/.test(file.path))?.path;
assert.ok(chunk);
const { browser, page } = await launchColdView({ width: 1000, height: 760 }, 1, [], {
  reducedMotion: 'reduce',
}, undefined, undefined, '/demo.html?panel-cold=1', false);
page.setDefaultTimeout(18_000);

try {
  await page.route('**/houseplan?panel-cold=1', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => {
    window.__gpuStarts = 0;
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind !== 'webgl2') return getContext.call(this, kind, ...args);
      window.__gpuStarts++;
      const key = Object.keys(sessionStorage).find(key => key.startsWith('houseplan:3d-start:'));
      if (key) window.__armed = [key, sessionStorage.getItem(key)];
      if (window.__startupFault === 'context') return null;
      const gl = getContext.call(this, kind, ...args);
      if (!gl) return gl;
      const shaderSource = gl.shaderSource.bind(gl);
      gl.shaderSource = (shader, source) => shaderSource(shader,
        window.__startupFault === 'shader-compile' ? source + '\n#error test_compile_failure\n' : source);
      const getProgramParameter = gl.getProgramParameter.bind(gl);
      gl.getProgramParameter = (program, kind) => window.__startupFault === 'shader-link' && kind === gl.LINK_STATUS
        ? false : getProgramParameter(program, kind);
      const getError = gl.getError.bind(gl);
      gl.getError = () => window.__startupFault === 'resource' ? gl.OUT_OF_MEMORY : getError();
      return gl;
    };
    window.__readyDuringFault = false;
    const setAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      if (name === 'data-hp-plan-3d-ready' && window.__startupFault) window.__readyDuringFault = true;
      return setAttribute.call(this, name, value);
    };
  });

  async function mount(fault, stale) {
    await page.goto('http://demo.local/houseplan?panel-cold=1', { waitUntil: 'domcontentloaded' });
    await page.evaluate(async ({ chunk, source, data, fault, stale }) => {
      if (stale) sessionStorage.setItem(...stale);
      window.__startupFault = fault;
      await import('/assets/houseplan-panel.js');
      const { Plan3dHost } = await import('/assets/' + chunk);
      const present = Plan3dHost.prototype.present;
      Plan3dHost.prototype.present = function (...args) {
        if (!this.viewport.__firstFrameHook) {
          this.viewport.__firstFrameHook = true;
          const paint = this.viewport.present.bind(this.viewport);
          this.viewport.present = (frame, immediate) => paint(
            window.__startupFault === 'first-frame' ? { ...frame, complete: false } : frame, immediate);
        }
        return present.apply(this, args);
      };
      const mountResumeFixture = new Function('return (' + source + ')')();
      mountResumeFixture({ data });
    }, { chunk, source: mountResumeFixture.toString(), data: fixture, fault, stale });
  }

  const panel = page.locator('houseplan-panel houseplan-card');
  const ready = () => panel.locator('[data-hp-plan-3d-ready]').waitFor();
  const facts = () => page.evaluate(() => {
    const card = window.__tabResume.card();
    return {
      starts: window.__gpuStarts, readyDuringFault: window.__readyDuringFault,
      projection: card._renderProjection, preference: card._serverCfg.settings.volumetric_view,
      armed: window.__armed, pending: Object.keys(sessionStorage).filter(key => key.startsWith('houseplan:3d-start:')),
      wrote: window.__tabResume.calls.includes('houseplan/config/set'),
    };
  });

  async function fallback(phase) {
    const status = panel.locator('[data-hp-3d-failure="' + phase + '"]');
    await status.waitFor();
    await page.waitForFunction(() => {
      const card = window.__tabResume.card();
      return card?._renderProjection === 'flat' && !card.renderRoot.querySelector('.stage')?.inert;
    });
    const details = await facts();
    assert.equal(details.preference, true, phase);
    assert.equal(details.readyDuringFault, false, phase);
    assert.equal(details.wrote, false, phase);
    assert.equal(await panel.locator('[data-hp-plan-3d-ready]').count(), 0, phase);
    return status;
  }

  async function retry(status) {
    await page.evaluate(() => { window.__startupFault = null; });
    await status.getByRole('button', { name: 'Retry 3D' }).click();
    await ready();
    assert.deepEqual((await facts()).pending, []);
    assert.equal((await facts()).wrote, false);
  }

  await mount('context');
  let status = await fallback('context');
  assert.ok((await facts()).armed, 'startup guard is persisted before requesting a GPU');
  await retry(status);

  for (const phase of ['shader-compile', 'shader-link', 'resource', 'first-frame']) {
    await mount(phase);
    status = await fallback(phase);
    assert.equal((await facts()).starts, 1, 'fall back once for ' + phase);
    await retry(status);
  }

  const stale = (await facts()).armed;
  await mount(null, stale);
  status = await fallback('interrupted-start');
  assert.equal((await facts()).starts, 0, 'interrupted startup must not access the GPU');
  await mount(null);
  status = await fallback('interrupted-start');
  assert.equal((await facts()).starts, 0, 'reloading the fallback does not repeat the GPU startup');
  await retry(status);

  await mount('first-frame');
  await page.waitForFunction(() => window.__armed && window.__gpuStarts === 1);
  await mount(null);
  await ready();
  assert.deepEqual((await facts()).pending, [], 'orderly navigation clears an unfinished mark');
  console.log('Context, compile, link, resource and first-frame failures fall back to interactive 2D; explicit retry and startup guard passed.');
} finally {
  await finish(browser, {});
}
