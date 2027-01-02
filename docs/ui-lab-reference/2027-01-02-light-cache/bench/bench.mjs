// Usage: node bench.mjs <out.json> [WxH] [--cloud] ; UI Lab on :8891 (env PORT), prototype build.
// Rotation at full resolution: shadows for all / five / none, and the #2169 light cache. Interleaved repeats.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const repo = process.env.REPO ?? process.cwd();
const { chromium } = createRequire(repo + '/package.json')('playwright');
const [out, size = '3840x2160', cloud] = process.argv.slice(2);
const [width, height] = size.split('x').map(Number), ms = +(process.env.MS ?? 1500), rounds = +(process.env.ROUNDS ?? 3);
const counts = (process.env.N ?? '1,4,13').split(',').map(Number);
const browser = await chromium.launch(cloud ? { executablePath: '/opt/pw-browsers/chromium', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] }
  : { channel: 'chrome', headless: process.env.HEADED ? false : true,
    args: ['--enable-gpu', '--use-angle=d3d11', '--disable-gpu-vsync', '--disable-frame-rate-limit', ...(process.env.GPU === 'low' ? ['--force_low_power_gpu'] : process.env.GPU === 'high' ? ['--force_high_performance_gpu'] : [])] });
try {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', e => console.log('ERR', e.message.slice(0, 300)));
  if (process.env.CACHE !== '0') await page.addInitScript(() => { globalThis.__hpLightCache = true; });
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? 8891}/`);
  await page.waitForFunction(() => { const c = window.__lab?.card, h = c?._plan3dHost; return c?._space && !c._booting && c._floorModelsReady() && c._spatial.hasCurrentPaint() && h?.viewport.painted?.complete && !c._floorSwitch && !h.world.loading && !h.viewport.refinement && !h.viewport.reveal.active; }, null, { timeout: 150000 });
  await page.evaluate(() => { window.openedAt = performance.now(); });
  if (process.env.OPEN_ONLY) { console.log('opened', process.env.CACHE ?? '1', await page.evaluate(() => Math.round(openedAt))); await browser.close(); process.exit(0); }
  const head = await page.evaluate(async () => {
    const c = __lab.card, h = c._plan3dHost, m = __lab.mock;
    await m.patchStates({ 'sun.sun': { state: 'below_horizon', attributes: { elevation: -25, azimuth: 340, rising: false } } });
    await m.patchStates(Object.fromEntries(Object.keys(m.hass.states).filter(k => k.startsWith('light.')).map(k => [k, { state: 'on', attributes: { brightness: 220 } }])));
    await new Promise(r => setTimeout(r, 2500));
    const L = h.world.light, v = h.viewport, r = v.output.renderer, gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const all = h.presentation.world.lights.filter(s => !s.sun && !s.ribbon && s.intensity > 0)
      .sort((a, b) => b.radius * b.intensity - a.radius * a.intensity || a.id.localeCompare(b.id));
    const set = L.set.bind(L), pixel = v.pixelSize; let lamps = [], exact;
    L.set = (s, openings) => set(lamps, openings, exact);
    v.pixelSize = function () { return pixel.call(this, 1); };
    if (!L.cache) L.cache = { absent: true, prepare() {}, uniforms: { uHpCacheReady: { value: false } } };
    const prepare = L.cache.prepare, query = gl.getExtension('EXT_disjoint_timer_query_webgl2'), px = new Uint8Array(4);
    const wait = t => new Promise(r => setTimeout(r, t)), median = a => [...a].sort((x, y) => x - y)[a.length >> 1];
    const settle = async ready => { for (let i = 0; i < 60; i++) { h.draw(true); await wait(50); if (!L.shadowsPending && (!ready || L.cache.uniforms.uHpCacheReady.value)) return; } throw Error('not settled'); };
    window.sample = async (mode, n, ms) => {
      L.cache.prepare = prepare; L.shadows.uniforms.uHpShadowsReady.value = true;
      lamps = all.slice(0, n); exact = mode === 'five' ? lamps.slice(0, 5).map(s => s.id) : undefined;
      L.cache.pendingLight = true; L.cache.uniforms.uHpCacheReady.value = false; L.set(); await settle(mode === 'cache');
      if (mode !== 'cache') { L.cache.prepare = () => {}; L.cache.uniforms.uHpCacheReady.value = false; }
      let calls = 0; const paint = v.onPaint; v.onPaint = function (...a) { calls++; return paint?.apply(this, a); };
      const pose = h.free?.state?.(), gpu = [], open = []; let bad = 0;
      const poll = () => { while (open.length && gl.getQueryParameter(open[0], gl.QUERY_RESULT_AVAILABLE)) { const q = open.shift(); if (gl.getParameter(query.GPU_DISJOINT_EXT)) bad++; else gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); } };
      const frames = []; let i = 0, last = performance.now(); const end = last + ms;
      while (performance.now() < end || i < 3) {
        await new Promise(requestAnimationFrame);
        h.navigate('orbit', (i++ % 24 < 12 ? 1 : -1) * 2.7, 0);
        if (mode === 'none') L.shadows.uniforms.uHpShadowsReady.value = false;
        if (query) { const q = gl.createQuery(); gl.beginQuery(query.TIME_ELAPSED_EXT, q); h.draw(true); gl.endQuery(query.TIME_ELAPSED_EXT); open.push(q); } else h.draw(true);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const now = performance.now(); frames.push(now - last); last = now; if (query) poll();
      }
      if (query) { await wait(100); poll(); }
      v.onPaint = paint;
      const data = L.shadows.uniforms.uHpShadowData.value?.image.data; let shadowed = 0;
      if (data) for (let k = 0; k < n; k++) if (data[k * 4] >= 0 && data[k * 4 + 1] > 0) shadowed++;
      return { mode, lamps: n, ms: +median(frames).toFixed(1), gpu: gpu.length ? +median(gpu).toFixed(1) : null, frames: frames.length, paints: calls, bad,
        ready: L.shadows.uniforms.uHpShadowsReady.value, shadowed, count: L.uniforms.uHpLightCount.value, cache: L.cache.uniforms.uHpCacheReady.value, buffer: [h.canvas.width, h.canvas.height] };
    };
    // One lamp of n goes off and on again: time of the frames until the final picture.
    // The guaranteed minimum is 16: a program above it does not link on D3D11.
    window.units = () => { let max = 0; for (const p of r.info.programs) { let n = 0; for (let i = 0; i < gl.getProgramParameter(p.program, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(p.program, i); if ([gl.SAMPLER_2D, gl.SAMPLER_3D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW, gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D].includes(u.type)) n += u.size; } max = Math.max(max, n); } return { max, limit: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) }; };
    window.toggle = async (cached, n) => {
      L.cache.prepare = prepare; L.shadows.uniforms.uHpShadowsReady.value = true; exact = undefined;
      const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), res = {};
      lamps = all.slice(0, n); L.cache.pendingLight = true; L.cache.uniforms.uHpCacheReady.value = false; L.set(); await settle(true);
      if (!cached) { L.cache.prepare = () => {}; L.cache.uniforms.uHpCacheReady.value = false; }
      for (const [name, k] of [['off', n - 1], ['on', n]]) {
        h.draw(true); sync(); await wait(200); lamps = all.slice(0, k);
        const s = performance.now(); L.set(); h.draw(true); sync(); const first = performance.now() - s; let frames = 1, worst = first;
        if (cached) while (!L.cache.uniforms.uHpCacheReady.value && frames < 100) { await new Promise(requestAnimationFrame); const f = performance.now(); h.draw(true); sync(); worst = Math.max(worst, performance.now() - f); frames++; }
        res[name] = { first: +first.toFixed(1), worst: +worst.toFixed(1), until: +(performance.now() - s).toFixed(1), frames };
      }
      return { toggle: cached ? 'cache' : 'live', lamps: n, ...res };
    };
    return { opened: Math.round(window.openedAt), gpu: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown', ratio: devicePixelRatio, cacheBuild: !L.cache.absent, timer: !!query, available: all.length, agent: navigator.userAgent };
  });
  const result = { head, window: [width, height], samples: [] };
  console.log(JSON.stringify(head));
  for (let round = 0; round < rounds; round++) for (const n of counts) {
    const modes = (n > 5 ? ['all', 'five', 'none', 'cache'] : ['all', 'none', 'cache']).filter(mode => head.cacheBuild || mode !== 'cache');
    for (const mode of round % 2 ? modes.reverse() : modes) {
      const s = await page.evaluate(([m, n, ms]) => sample(m, n, ms), [mode, n, ms]);
      result.samples.push({ round, ...s }); console.log(JSON.stringify(s)); writeFileSync(out, JSON.stringify(result, null, 1));
    }
  }
  for (let i = 0; i < rounds; i++) for (const cached of head.cacheBuild ? [false, true] : []) {
    const t = await page.evaluate(([c, n]) => toggle(c, n), [cached, counts.at(-1)]);
    result.samples.push(t); console.log(JSON.stringify(t));
  }
  result.units = await page.evaluate(() => units()); console.log('texture units', JSON.stringify(result.units));
  writeFileSync(out, JSON.stringify(result, null, 1));
} finally { await browser.close(); }
