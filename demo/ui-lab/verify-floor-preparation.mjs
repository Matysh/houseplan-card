/** Run against a built local UI Lab with its default two-floor fixture. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL(process.argv[2] ?? 'http://127.0.0.1:8891/');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1366, height: 820 } });
const faults = [];
const workers = [];
page.on('pageerror', error => faults.push(String(error)));
page.on('worker', worker => workers.push(new URL(worker.url())));
const wait = id => page.waitForFunction(id => {
  const card = window.__lab?.card, host = card?._plan3dHost;
  return card?._space === id && !card._floorPreparation?.pending && !card._booting && card._floorModelsReady()
    && card._spatial.hasCurrentPaint() && host?.viewport.painted?.complete && !card._floorSwitch;
}, id, { timeout: 100_000 });
const select = id => page.evaluate(id => {
  window.__lab.card.shadowRoot.querySelector('[data-hp="space-tab"][data-space="' + id + '"]').click();
}, id);
try {
  await page.addInitScript(() => Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: 4 }));
  await page.goto(url.href);
  await wait('lab_ground');
  await page.evaluate(() => {
    const host = window.__lab.card._plan3dHost, prepare = host.prepareFloor.bind(host);
    host.prepareFloor = async (...args) => {
      host.prepareFloor = prepare;
      await new Promise(resolve => { window.releaseFloorPreparation = resolve; });
      const result = await prepare(...args);
      window.interruptedPreparation = result;
      return result;
    };
  });
  await page.waitForFunction(() => typeof window.releaseFloorPreparation === 'function', undefined, { timeout: 90000 });
  await page.locator('houseplan-card [data-hp="mode-tab"][data-mode="paint"]').click();
  await page.waitForFunction(() => window.__lab.card._editorSessions.session && !window.__lab.card._floor3dIdle?.work);
  await page.evaluate(() => window.releaseFloorPreparation());
  await page.waitForFunction(() => window.interruptedPreparation === false);
  assert.equal(await page.evaluate(() => window.__lab.card._plan3dHost.parked.size), 0);
  await page.locator('houseplan-card [data-mode="paint"] + .editor-close-slot [data-hp="editor-close"]').click();
  await page.waitForFunction(() => !window.__lab.card._editorSessions.session);
  await page.waitForFunction(() => window.__lab.card._plan3dHost?.parked.has('lab_upper'), undefined, { timeout: 90_000 });
  await page.evaluate(() => {
    const host = window.__lab.card._plan3dHost;
    window.initialHost = host;
    window.startRenderer = host.viewport.output.renderer;
    window.ground = host.world;
    window.upper = host.parked.get('lab_upper');
    if (host.canPrepareFloor('third-floor')) throw new Error('preparation would evict a complete floor');
    if (!window.upper.labModels.group.children.length || window.upper.effectsPending)
      throw new Error('incomplete parked physical scene');
  });
  const result = [];
  for (const id of ['lab_upper', 'lab_ground', 'lab_upper']) {
    await page.evaluate(id => {
      const card = window.__lab.card;
      const canvas = card.shadowRoot.querySelector('canvas[data-hp-plan-3d]');
      window.hpFloorGaps = 0;
      const sample = () => {
        if (card._space === id && !card._floorSwitch && card._spatial.hasCurrentPaint()) return;
        const wrap = canvas.closest('.zoomwrap');
        const style = getComputedStyle(canvas);
        if (!wrap || !canvas.isConnected || style.visibility !== 'visible' || Number(getComputedStyle(wrap).opacity) < .99) {
          window.hpFloorGaps++;
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }, id);
    await select(id);
    await wait(id);
    result.push(await page.evaluate(id => {
      const host = window.__lab.card._plan3dHost;
      return {
        id,
        host: host === window.initialHost,
        scene: host.world === (id === 'lab_upper' ? window.upper : window.ground),
        renderer: host.viewport.output.renderer === window.startRenderer,
        dormant: host.parked.size,
        emptyFrames: window.hpFloorGaps,
      };
    }, id));
  }
  assert.ok(result.every(step => step.host && step.scene && step.renderer && step.dormant === 1 && step.emptyFrames === 0), JSON.stringify(result));
  assert.ok(workers.some(worker => worker.origin === url.origin && worker.pathname.includes('floor-worker-')));
  assert.equal(await page.evaluate(() => window.__lab.card.houseplanFloorCacheDiagnostics().cache.scheduler.fallbackJobs), 0);
  await page.evaluate(() => {
    const card = window.__lab.card;
    for (const id of ['lab_ground', 'lab_upper', 'lab_ground']) card._tabClick(id);
  });
  await wait('lab_ground');
  const recovered = await page.evaluate(async () => {
    const card = window.__lab.card, view = card._plan3dHost;
    const gl = view.viewport.output.renderer.getContext();
    const loss = gl.getExtension('WEBGL_lose_context');
    if (!loss) return false;
    const restored = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebGL restore event missing')), 30000);
      gl.canvas.addEventListener('webglcontextrestored', () => { clearTimeout(timer); resolve(); }, { once: true });
    });
    loss.loseContext();
    await new Promise(resolve => setTimeout(resolve, 200));
    if (view.parked.size) throw new Error('inactive scenes retained after context loss');
    loss.restoreContext();
    await restored;
    return true;
  });
  assert.equal(recovered, true);
  await wait('lab_ground');
  await select('lab_upper');
  await wait('lab_upper');
  assert.deepEqual(faults, []);
  console.log(JSON.stringify({ result, rapidSelection: 'lab_ground', editorCancelledAndResumed: true, contextRestored: recovered,
    workers: workers.map(worker => worker.pathname) }));
} finally {
  await browser.close();
}
