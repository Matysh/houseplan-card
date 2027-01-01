import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finish, launchColdView, requirePinnedBrowser } from './serve.mjs';
import { fixture, mountResumeFixture } from './helpers/plan-3d-resume-fixture.mjs';
import { loadBundledPlan3dHost } from './helpers/plan-3d-bundle.mjs';
import { evaluateRetainedAction } from './helpers/retained-page-action.mjs';

requirePinnedBrowser('first complete WebGL frame and startup faults');
const html = readFileSync(new URL('./srv/demo.html', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('./srv/assets/houseplan-assets.json', import.meta.url), 'utf8'));
const chunk = manifest.files.find(file => /(?:^|\/)plan-3d-runtime-[^/]+\.js$/.test(file.path))?.path;
assert.ok(chunk);
const { browser, page } = await launchColdView({ width: 1000, height: 760 }, 1, [], {
  reducedMotion: 'reduce',
}, undefined, undefined, '/demo.html?panel-cold=1', false);
page.setDefaultTimeout(30_000);

try {
  await page.route('**/houseplan?panel-cold=1', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript(() => {
    window.__gpuStarts = window.__slowTicks = window.__hiddenDraws = 0;
    window.__programPolls = window.__asyncStartupDraws = window.__liveAfterReady = 0;
    const warn = console.warn.bind(console);
    console.warn = (message, ...args) => {
      if (message === 'HOUSEPLAN 3D shader failure') window.__shaderDiagnostic = args[0];
      warn(message, ...args);
    };
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind !== 'webgl2') return getContext.call(this, kind, ...args);
      window.__gpuStarts++;
      const key = Object.keys(sessionStorage).find(key => key.startsWith('houseplan:3d-start:'));
      if (key) window.__armed = [key, sessionStorage.getItem(key)];
      if (window.__startupFault === 'context') return null;
      const gl = getContext.call(this, kind, ...args);
      if (!gl) return gl;
      const getExtension = gl.getExtension.bind(gl);
      const parallel = getExtension('KHR_parallel_shader_compile');
      const delayingLinks = () => ['pending-links', 'stuck-links'].includes(window.__startupFault);
      gl.getExtension = name => {
        if (name !== 'KHR_parallel_shader_compile') return getExtension(name);
        // Explicitly exercise both paths regardless of the machine's GPU.
        if (window.__startupFault === 'slow-shaders') return null;
        if (delayingLinks()) return parallel ?? { COMPLETION_STATUS_KHR: 0x91b1 };
        return parallel;
      };
      const shaderSource = gl.shaderSource.bind(gl);
      gl.shaderSource = (shader, source) => shaderSource(shader,
        window.__startupFault === 'shader-compile' && gl.getShaderParameter(shader, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER
          ? source + '\n#error test_compile_failure\n' : source);
      const getProgramParameter = gl.getProgramParameter.bind(gl);
      gl.getProgramParameter = (program, kind) => {
        if (delayingLinks() && kind === 0x91b1) {
          window.__programPolls++;
          return !!window.__releaseStartupLinks && (!parallel || getProgramParameter(program, kind));
        }
        return window.__startupFault === 'shader-link' && kind === gl.LINK_STATUS ? false : getProgramParameter(program, kind);
      };
      // #1973: a slow GPU keeps the page itself busy for longer than the whole first-frame wait.
      const linkProgram = gl.linkProgram.bind(gl);
      gl.linkProgram = program => {
        if (window.__startupFault === 'slow-shaders' && !window.__slowLinked) {
          window.__slowLinked = true;
          for (const until = performance.now() + 13_000; performance.now() < until;);
        }
        linkProgram(program);
      };
      const getProgramInfoLog = gl.getProgramInfoLog.bind(gl);
      gl.getProgramInfoLog = program => window.__startupFault === 'shader-link'
        ? 'test_link_failure ' + 'x'.repeat(3000) : getProgramInfoLog(program);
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
    await page.evaluate(args => { window.__startupFaultMount = args; },
      { chunk, source: mountResumeFixture.toString(), data: fixture, fault, stale, loadSource: loadBundledPlan3dHost.toString() });
    await evaluateRetainedAction(page, async () => {
      const { chunk, source, data, fault, stale, loadSource } = window.__startupFaultMount;
      delete window.__startupFaultMount;
      if (stale) sessionStorage.setItem(...stale);
      window.__startupFault = fault;
      await import('/assets/houseplan-panel.js');
      const Plan3dHost = await (new Function('return (' + loadSource + ')'))()(chunk);
      const present = Plan3dHost.prototype.present;
      Plan3dHost.prototype.present = function (...args) {
        if (!this.viewport.__firstFrameHook) {
          this.viewport.__firstFrameHook = true;
          if (window.__startupFault === 'pending-links') {
            const updateLights = this.updateLights.bind(this);
            this.updateLights = now => {
              updateLights(now);
              if (this.viewport.initialComplete) window.__liveAfterReady++;
              return true; // An active lighting animation must not starve readiness.
            };
          }
          const paint = this.viewport.present.bind(this.viewport);
          const { viewport } = this, { output } = viewport;
          if (window.__startupFault === 'stuck-links') {
            // Same production budget on a faster test clock. The unit test
            // verifies its real 12 + 30 second boundary without scaling.
            const clock = viewport.initialBudget.clock;
            const start = performance.now();
            clock.now = () => start + (performance.now() - start) * 5;
            clock.setTimeout = (callback, ms) => setTimeout(callback, ms / 5);
          }
          const compile = output.compileFirstFrame.bind(output);
          output.compileFirstFrame = (...args) => {
            window.__startupLinkAt ??= performance.now();
            return compile(...args);
          };
          const incomplete = () => window.__startupFault === 'first-frame' ||
            window.__startupFault === 'slow-shaders' && window.__slowTicks < 4;
          viewport.present = (frame, immediate) =>
            paint(incomplete() ? { ...frame, complete: false } : frame, immediate);
          const draw = output.draw.bind(output);
          output.draw = (frame, ...rest) => {
            if (window.__startupFault === 'pending-links' && !window.__releaseStartupLinks) window.__asyncStartupDraws++;
            const hidden = window.__startupFault === 'slow-shaders' && !viewport.initialComplete;
            const drawn = draw(frame, ...rest);
            // Textures and models arrive one after another, each with its own frame.
            if (hidden && frame.complete === false && !window.__hiddenDraws++) {
              const tick = () => {
                window.__slowTicks++;
                viewport.present({ ...viewport.frame, complete: true });
                if (incomplete()) setTimeout(tick, 200);
              };
              setTimeout(tick, 200);
            }
            return drawn;
          };
        }
        return present.apply(this, args);
      };
      const mountResumeFixture = new Function('return (' + source + ')')();
      mountResumeFixture({ data });
    }, 'mount 3D startup fixture (' + (fault || 'healthy') + ')');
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
      diagnosis: window.__shaderDiagnostic,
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
    if (phase === 'shader-compile' || phase === 'shader-link') {
      const shader = details.diagnosis;
      assert.deepEqual(Object.keys(shader).sort(), ['fragment', 'linkLog', 'linked', 'phase', 'vertex'], 'only driver diagnostics');
      assert.equal(shader.phase, phase);
      assert.equal(shader.linked, false);
      assert.equal(shader.vertex.compiled, true);
      assert.deepEqual(Object.keys(shader.fragment).sort(), ['compiled', 'log']);
      if (phase === 'shader-compile') {
        assert.equal(shader.fragment.compiled, false);
        assert.match(shader.fragment.log, /test_compile_failure/);
      } else {
        assert.equal(shader.fragment.compiled, true);
        assert.match(shader.linkLog, /^test_link_failure/);
        assert.equal(shader.linkLog.length, 2048);
      }
    } else assert.equal(details.diagnosis, undefined, 'no shader details for ' + phase);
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

  // #2027: the browser keeps taking frames while the current scene's links are pending.
  await mount('pending-links');
  await page.waitForFunction(() => window.__startupLinkAt && window.__programPolls > 0);
  const waiting = await page.evaluate(async () => {
    for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
    const card = window.__tabResume.card();
    return [window.__asyncStartupDraws, !!card.renderRoot.querySelector('[data-hp-plan-3d-ready]'),
      card._plan3dHost.animate];
  });
  assert.deepEqual(waiting, [0, false, 0], 'responsive waiting without an early 3D paint or invisible animation loop');
  await page.waitForFunction(() => performance.now() - window.__startupLinkAt >= 13_000);
  assert.equal(await panel.locator('[data-hp-3d-failure]').count(), 0, 'slow asynchronous linking can outlive the 12 second ordinary wait');
  assert.equal(await panel.locator('[data-hp-plan-3d-ready]').count(), 0, 'the slow links are still held');
  await page.evaluate(() => { window.__releaseStartupLinks = true; });
  await ready();
  await page.waitForFunction(() => window.__liveAfterReady > 0);

  await mount('stuck-links');
  await page.waitForFunction(() => window.__startupLinkAt && window.__programPolls > 0);
  status = await fallback('first-frame');
  assert.equal(await page.evaluate(() => performance.now() - window.__startupLinkAt >= 5_000), true,
    'pending work has its work allowance before a stuck pass falls back');
  await retry(status);

  await mount('pending-links');
  await page.waitForFunction(() => window.__startupLinkAt && window.__programPolls > 0);
  const retiredWasPainted = await page.evaluate(async () => {
    const { card, panel } = window.__tabResume;
    const previous = card();
    panel.remove();
    window.__releaseStartupLinks = true;
    for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
    return !!previous.renderRoot.querySelector('[data-hp-plan-3d-ready]');
  });
  assert.equal(retiredWasPainted, false, 'a late link cannot paint a removed 3D panel');

  // #1973: on the compatibility path only one hidden frame warms slow shaders.
  await mount('slow-shaders');
  await panel.locator('[data-hp-plan-3d-ready], [data-hp-3d-failure]').first().waitFor({ state: 'attached' });
  assert.equal(await panel.locator('[data-hp-3d-failure]').count(), 0, 'a long shader compilation is not a missing frame');
  assert.deepEqual(await page.evaluate(() => [window.__slowLinked, window.__slowTicks, window.__hiddenDraws]),
    [true, 4, 1], 'one hidden frame warms the scene');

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
  console.log('Context, compile, link, resource and first-frame failures fall back to interactive 2D; slow shaders do not; explicit retry and startup guard passed.');
} finally {
  await finish(browser, {});
}
