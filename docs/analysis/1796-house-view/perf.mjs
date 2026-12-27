// Замеры: node perf.mjs [имя прогона]. HP_FRAMES: кадров на жест, HP_SIZE: 1280x800, HP_DPR: плотность.
// Числа зависят от машины, поэтому вид GPU записывается рядом с ними.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { HERE, openStand } from './stand.mjs';

const name = process.argv[2] ?? 'local', frames = Number(process.env.HP_FRAMES || 40), dpr = Number(process.env.HP_DPR || 1);
const [width, height] = (process.env.HP_SIZE || '960x600').split('x').map(Number);
// Кэш программ браузера выключен, иначе второй холодный вход был бы тёплым.
const { browser, page, errors, machine } = await openStand({ width, height, dpr, house: { wallCm: 280, lower: 'nearest', deviceCm: 110 },
  args: ['--disable-gpu-program-cache', '--disable-gpu-shader-disk-cache', '--js-flags=--expose-gc'] });
const VARIANTS = [['1 этаж', ['ground'], []], ['2 этажа', ['ground', 'upper'], []], ['3 этажа', ['ground', 'upper', 'attic'], []], ['3 этажа, два облегчены', ['ground', 'upper', 'attic'], ['ground', 'upper']]];
const order = process.env.HP_REVERSE ? [...VARIANTS].reverse() : VARIANTS;
try {
  await page.evaluate(async () => { window.__src = await window.__stand.capture(window.__house, ['upper', 'attic', 'ground'], { pause: 300 });
    // Новые данные одного устройства приходят от настоящей карточки.
    window.__tick = async (id, state) => { let last; window.__src.on((args, space) => { if (space === 'ground') last = args; }); await window.__src.setState(id, state); await new Promise(done => setTimeout(done, 700)); window.__src.on(undefined); if (!last) throw Error('карточка не прислала обновление'); return last; };
    const states = window.__house.states; window.__ticks = { sensor: [await window.__tick('sensor.ground_1', '23.7'), await window.__tick('sensor.ground_1', '21.5')], light: [await window.__tick('light.ground_10', states['light.ground_10'].state === 'on' ? 'off' : 'on'), await window.__tick('light.ground_10', states['light.ground_10'].state)] }; });
  const rows = [];
  for (const [title, ids, lean] of order) {
    const row = await page.evaluate(async ({ ids, lean, frames, width, height, dpr }) => {
      const { HouseView, frame } = window.__stand, gpu = window.__gpu, q = (list, p) => { const s = [...list].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.ceil(s.length * p) - 1)].toFixed(1); };
      window.gc?.(); await new Promise(done => setTimeout(done, 300)); gpu.reset(); const start = { ...gpu.bytes }; gpu.peak = 0;
      const heap = performance.memory?.usedJSHeapSize, t0 = performance.now();
      const view = window.__view = new HouseView(window.__src.levels, window.__poses.filter(p => ids.includes(p.id)), { width, height, dpr, lean }); view.gap = 250;
      const built = performance.now(); for (const level of view.levels) await level.world.ready(); const ready = performance.now();
      view.fit(35, 35); view.draw(); view.finish(); const first = performance.now(), links = gpu.links; view.draw(); view.finish();
      // Второй кадр догружает то, что первый поставил в очередь.
      await frame(); view.draw(); view.finish();
      const total = b => b.buffer + b.texture + b.target, held = total(gpu.bytes) - total(start), peak = gpu.peak - total(start), textures = gpu.bytes.texture - start.texture;
      gpu.reset(); view.draw(); view.finish(); const draws = gpu.draws;
      const motion = move => { const cpu = [], all = []; for (let i = 0; i < frames; i++) { move(i); view.update(); const a = performance.now(); view.draw({ moving: true }); const b = performance.now(); view.finish(); cpu.push(b - a); all.push(performance.now() - a); }
        return { cpuP50: q(cpu, .5), p50: q(all, .5), p95: q(all, .95), p99: q(all, .99) }; };
      const orbit = motion(i => view.free.orbit(width / frames, i < frames / 2 ? 1 : -1, width, height));
      const pinch = motion(i => view.free.pinch(i < frames / 2 ? 1.03 : 1 / 1.03, .5, .5));
      // Интервал между кадрами с ожиданием экрана: то, что видит человек.
      const gaps = []; let before = await new Promise(done => requestAnimationFrame(done)); for (let i = 0; i < Math.min(frames, 120); i++) { view.free.orbit(4, 0, width, height); view.update(); view.draw({ moving: true }); view.finish(); const now = await new Promise(done => requestAnimationFrame(done)); gaps.push(now - before); before = now; }
      const settle = []; for (let i = 0; i < 5; i++) { view.free.orbit(3, 0, width, height); view.update(); for (const level of view.levels) level.markersDirty = true; const a = performance.now(); view.draw(); view.finish(); settle.push(performance.now() - a); }
      const ground = view.levels[0], update = {};
      for (const [kind, ticks] of Object.entries(window.__ticks)) { const time = [], work = []; for (let i = 0; i < 6; i++) { const [presentation, , markers, outlines] = ticks[i % 2], a = performance.now(); view.present(ground, { ...ground.source, presentation, markers, outlines }); const b = performance.now(); view.draw(); view.finish(); work.push(b - a); time.push(performance.now() - a); } update[kind] = { data: q(work.slice(2), .5), withFrame: q(time.slice(2), .5) }; }
      const triangles = view.renderer.info.render.triangles, left = view.dispose(); await new Promise(done => setTimeout(done, 200));
      return { coldMs: { build: Math.round(built - t0), assets: Math.round(ready - built), firstFrame: Math.round(first - ready), total: Math.round(first - t0) }, programs: links, draws, triangles,
        gpuMb: { held: Math.round(held / 1048576), peak: Math.round(peak / 1048576), textures: Math.round(textures / 1048576), leftAfterExit: +((total(gpu.bytes) - total(start)) / 1048576).toFixed(1) },
        // Буфер экрана с четырёхкратным сглаживанием счётчик не видит, это оценка по размеру.
        screenMb: Math.round(view.size.width * view.size.height * (4 * 8 + 4) / 1048576), heapMb: heap ? Math.round((performance.memory.usedJSHeapSize - heap) / 1048576) : null, orbit, pinch, rafP50: q(gaps, .5), rafP95: q(gaps, .95), settleMs: q(settle, .5), update, left };
    }, { ids, lean, frames, width, height, dpr });
    rows.push({ title, ...row }); console.log(title, JSON.stringify(row));
  }
  writeFileSync(resolve(HERE, `results-perf-${name}.json`), JSON.stringify({ machine, frames, order: process.env.HP_REVERSE ? 'reverse' : 'direct', rows, errors }, null, 1) + '\n');
} finally { await browser.close(); }
if (errors.length) process.exitCode = 1;
