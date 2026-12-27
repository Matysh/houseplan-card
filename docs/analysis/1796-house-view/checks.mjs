// Проверки без замеров времени: node checks.mjs <часть>. Части: scene, find-full, find-lower, find-low-devices, find-cut, frames-pc, frames-phone, frames-tablet.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { OUT, HERE, openStand } from './stand.mjs';

const part = process.argv[2] ?? 'scene';
const open = { wallCm: 280, lower: 'nearest', deviceCm: 110 };
const settings = { scene: { wallCm: 280 }, 'find-full': { wallCm: 280 }, 'find-lower': { wallCm: 280, lower: 'nearest' }, 'find-low-devices': open,
  'find-cut': { wallCm: 140 } }[part] ?? { ...open, furniture: 30, devices: 24, models: 0 };
const size = part === 'scene' ? { width: 1280, height: 800 } : part.startsWith('find') ? { width: 960, height: 640 }
  : { 'frames-pc': { width: 1280, height: 800 }, 'frames-phone': { width: 390, height: 700, dpr: 2, context: { isMobile: true, hasTouch: true } }, 'frames-tablet': { width: 800, height: 1100 } }[part];
const { browser, page, errors, machine } = await openStand({ ...size, texture: 256, house: settings });
const shot = name => page.locator('#stand-view').screenshot({ path: resolve(OUT, name + '.png') });
const save = result => writeFileSync(resolve(HERE, `results-${part}.json`), JSON.stringify({ machine, ...result, errors }, null, 1) + '\n');
try {
  await page.evaluate(async size => {
    const { capture, HouseView } = window.__stand;
    window.__src = await capture(window.__house, window.__poses.map(p => p.id), { pause: 300 });
    window.__view = new HouseView(window.__src.levels, window.__poses, { ...size, backdrop: false });
    for (const level of window.__view.levels) await level.world.ready();
  }, size);
  if (part.startsWith('frames')) {
    // Одинаковые ракурсы для трёх способов показа. Стены впереди опущены штатным срезом #1777.
    for (const [name, state, yaw, elevation] of [['collected', { gap: 0 }, 35, 30], ['exploded', { gap: 250 }, 35, 30], ['floor', { only: 'upper' }, 35, 45], ['top', { gap: 250 }, 35, 80]]) {
      await page.evaluate(({ state, yaw, elevation }) => { const view = window.__view; Object.assign(view, { gap: 0, only: null }, state); view.fit(yaw, elevation); view.draw(); view.draw(); }, { state, yaw, elevation });
      await shot(part.slice(7) + '-' + name);
    }
    // Лестница сверху вплотную: общий проём и вариант, где верхний этаж рисует ещё и свой спуск.
    if (part === 'frames-pc') for (const own of [false, true]) {
      await page.evaluate(own => { const view = window.__view; Object.assign(view, { gap: 0, only: null }); for (const level of view.levels) level.visible = level.id !== 'attic';
        view.levels.find(l => l.id === 'upper').world.stairs.visible = own; view.fit(35, 62);
        const { free } = view, u = 1000 / 240, shift = [305 * u - free.focus.x, 310 * u - free.focus.y, 260 * u - free.focus.z];
        free.focus.set(305 * u, 310 * u, 260 * u); free.camera.position.set(free.camera.position.x + shift[0], free.camera.position.y + shift[1], free.camera.position.z + shift[2]);
        free.camera.position.lerp(free.focus, .72); view.update(); view.draw(); view.draw(); }, own);
      await shot('pc-stair-' + (own ? 'double' : 'shared'));
    }
  } else if (part !== 'scene') {
    const rows = await page.evaluate(() => {
      const view = window.__view, rows = [];
      for (const gap of [0, 150, 300, 450]) for (const elevation of [25, 40, 60]) for (const yaw of [35, 125, 215, 305]) {
        view.gap = gap; view.fit(yaw, elevation); view.draw();
        const seen = view.census(), whole = view.census({ alone: true }), byLevel = {};
        for (const [id, area] of Object.entries(whole)) { const row = byLevel[id.split(':')[0]] ??= { all: 0, seen: 0 }; row.all++; if ((seen[id] ?? 0) >= Math.max(3, area * .3)) row.seen++; }
        rows.push({ gap, elevation, yaw, byLevel });
      }
      return rows;
    });
    const table = {};
    for (const { gap, elevation, byLevel } of rows) for (const [level, { all, seen }] of Object.entries(byLevel)) {
      const cell = ((table[`${gap} см, наклон ${elevation}°`] ??= {})[level] ??= [0, 0]); cell[0] += seen; cell[1] += all;
    }
    for (const row of Object.values(table)) for (const key of Object.keys(row)) row[key] = Math.round(row[key][0] / row[key][1] * 100);
    console.table(table); save({ visiblePercent: table });
  } else {
    const out = {};
    out.alignment = await page.evaluate(() => {
      const view = window.__view, by = id => view.levels.find(l => l.id === id), px = [];
      for (const [yaw, elevation] of [[35, 35], [160, 70], [250, 15]]) { view.fit(yaw, elevation);
        for (const [i, p] of [[100, 50], [220, 50], [220, 140], [100, 140]].entries()) {
          const a = view.project(by('upper'), ...p, 0), b = view.project(by('ground'), ...[[350, 200], [350, 320], [260, 320], [260, 200]][i], 310);
          px.push(Math.hypot((a[0] - b[0]) * view.size.width, (a[1] - b[1]) * view.size.height));
        } }
      view.fit(35, 35); const at = view.project(by('upper'), 100, 50), back = view.floorPoint(by('upper'), at[0], at[1]);
      return { maxScreenPx: Math.max(...px), pickedCm: back, pickErrorMm: Math.hypot(back[0] - 100, back[1] - 50) * 10 };
    });
    // Выбор: независимый кадр идентификаторов против штатного выбора, собранный и разнесённый дом.
    out.pick = await page.evaluate(() => {
      const view = window.__view, ways = { 'этаж за этажом, стены и полы останавливают': (u, v) => { const hit = view.pick(u, v); return hit?.id ? hit.level + ':' + hit.id : null; },
        'этаж за этажом, без остановки': (u, v) => { const hit = view.pick(u, v, false); return hit?.id ? hit.level + ':' + hit.id : null; }, 'одним проходом, общая глубина': (u, v) => view.pickHouse(u, v) }, result = {};
      for (const gap of [0, 300]) for (const yaw of [35, 215]) {
        view.gap = gap; view.fit(yaw, 40); view.draw(); view.census(); const targets = [];
        for (const level of view.levels) for (const marker of level.source.markers.filter((m, i) => i % 3 === 0)) {
          const [u, v] = view.project(level, ...[...marker.center, marker.height].map(value => value / (1000 / 240))); targets.push([u, v, view.idAt(u, v)]);
        }
        for (const [name, find] of Object.entries(ways)) {
          const row = result[`${gap ? 'разнесён' : 'собран'}, ${name}`] ??= { visible: 0, right: 0, wrong: 0, hidden: 0, hiddenHit: 0, ms: 0 }, started = performance.now();
          for (const [u, v, truth] of targets) { const found = find(u, v), got = found?.includes(':stair:') ? null : found;
            if (truth) { row.visible++; if (got === truth) row.right++; else row.wrong++; } else { row.hidden++; if (got) row.hiddenHit++; } }
          row.ms = +(row.ms + (performance.now() - started) / targets.length / 2).toFixed(1);
        }
      }
      return result;
    });
    const diff = (a, b) => { let n = 0, max = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 2) n++; max = Math.max(max, d); } return { share: +(n / (a.length / 4) * 100).toFixed(2), max }; };
    await page.evaluate(code => { window.__diff = (0, eval)('(' + code + ')'); }, diff.toString());
    // Видеокарта повторяет неподвижный кадр с редкими отличиями в отдельных пикселях. Поэтому сравниваются две серии кадров:
    // настоящее изменение разводит диапазоны значений пикселя, случайное отличие оставляет их пересекающимися.
    await page.evaluate(() => {
      window.__series = (frames = 8) => { const low = window.__view.pixels(), high = low.slice(); for (let n = 1; n < frames; n++) { const next = window.__view.pixels(); for (let i = 0; i < next.length; i++) { if (next[i] < low[i]) low[i] = next[i]; if (next[i] > high[i]) high[i] = next[i]; } } return { low, high }; };
      window.__moved = (a, b, i) => [0, 1, 2].some(k => a.low[i + k] > b.high[i + k] + 1 || b.low[i + k] > a.high[i + k] + 1);
      window.__changed = (a, b) => { let n = 0; for (let i = 0; i < a.low.length; i += 4) if (window.__moved(a, b, i)) n++; return n; };
      window.__noise = a => { let pixels = 0, max = 0; for (let i = 0; i < a.low.length; i += 4) { const d = Math.max(...[0, 1, 2].map(k => a.high[i + k] - a.low[i + k])); if (d) pixels++; max = Math.max(max, d); } return { pixels, max }; };
    });
    out.light = await page.evaluate(() => {
      const view = window.__view, by = id => view.levels.find(l => l.id === id);
      view.gap = 250; view.fit(35, 40);
      // Пиксели верхних этажей: они не меняются, если нижний убрать совсем.
      const full = view.pixels(), ground = by('ground'); ground.visible = false; const box = view.camera; view.draw(); const without = view.pixels(); ground.visible = true;
      const lights = ground.source.presentation.world.lights; const lit = window.__series(); ground.world.presentLights([]); const dark = window.__series(); ground.world.presentLights(lights);
      let above = 0, leaked = 0, below = 0; const sky = full.slice(0, 3);
      for (let i = 0; i < full.length; i += 4) { const own = [0, 1, 2].every(k => full[i + k] === without[i + k]), changed = window.__moved(lit, dark, i);
        if (own) { if ([0, 1, 2].every(k => full[i + k] === sky[k])) continue; above++; if (changed) leaked++; } else if (changed) below++; }
      return { pixelsAbove: above, leakedAbove: leaked, changedBelow: below, noise: window.__noise(lit), notRestored: window.__changed(lit, window.__series()) };
    });
    out.shared = await page.evaluate(() => {
      const view = window.__view; view.gap = 0; view.fit(35, 35);
      const passes = view.pixels(), passCalls = view.renderer.info.render.calls, one = view.drawShared(), calls = view.renderer.info.render.calls; window.__shared = true;
      return { difference: window.__diff(passes, one), passCalls, sharedCalls: calls };
    });
    await page.evaluate(() => window.__view.drawShared()); await shot('shared-scene');
    await page.evaluate(() => { window.__view.unshare(); window.__view.draw(); }); await shot('level-passes');
    out.restored = await page.evaluate(async () => {
      const view = window.__view, before = window.__series(), pose = view.free.state();
      // Уход к одному этажу и возврат к прежнему ракурсу.
      view.only = 'upper'; view.fit(80, 60); view.draw(); view.only = null;
      const free = new (view.free.constructor)(view.free.camera, 1000 / 240, view.free.bounds, view.free.aspect, structuredClone(pose)); view.free = free; view.update();
      const returned = window.__changed(before, window.__series());
      const lose = view.renderer.getContext().getExtension('WEBGL_lose_context');
      const event = name => new Promise(done => view.canvas.addEventListener(name, done, { once: true }));
      let gone = event('webglcontextlost'); lose.loseContext(); await gone;
      gone = event('webglcontextrestored'); setTimeout(() => lose.restoreContext(), 50); await gone;
      view.renderer.setClearColor(0xeef1f3, 1); for (const level of view.levels) level.world.invalidatePhysicalShadows();
      const started = performance.now(); view.pixels(); const contextMs = Math.round(performance.now() - started);
      return { noise: window.__noise(before), cameraChanged: returned, contextChanged: window.__changed(before, window.__series()), contextMs };
    });
    out.release = await page.evaluate(() => { const view = window.__view, before = view.renderer.info.memory.geometries, held = { ...window.__gpu.bytes }, base = view.base; const left = view.dispose(); for (const level of view.levels) level.source.captions.dispose(); return { before, left, base, held, after: { ...window.__gpu.bytes } }; });
    console.log(JSON.stringify(out, null, 1)); save(out);
    assert.ok(out.alignment.maxScreenPx < .01 && out.alignment.pickErrorMm < .01, 'совмещение');
    assert.ok(out.light.changedBelow > 0, 'лампы первого этажа должны менять кадр, иначе проверка пустая'); assert.equal(out.light.leakedAbove, 0, 'свет прошёл на верхние этажи');
    assert.equal(out.light.notRestored, 0, 'свет не вернулся'); assert.equal(out.restored.cameraChanged, 0, 'ракурс не вернулся'); assert.equal(out.restored.contextChanged, 0, 'кадр после потери контекста');
  }
} finally { await browser.close(); }
if (errors.length) process.exitCode = 1;
