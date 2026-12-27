// The same N devices as icons and as models. Software GL: compare rows with each other, not with a real GPU.
import { writeFileSync } from 'node:fs';
import { home, lamp, manifest, open } from './scene.mjs';
const grid = n => Array.from({ length: n }, (_, i) => [100 + (i % 8) * 100 + (i % 8 >= 4 ? 45 : 0), 100 + Math.floor(i / 8) * (n > 16 ? 72 : 150)]);
const config = (n, symbol, active) => { const at = grid(n);
  return home({ section: 140, lower: 'facade', markers: at.map(([x, y], i) => ({ id: 'l' + i, x, y })),
    decor: symbol ? at.map(([x, y], i) => lamp(symbol, 'l' + i, x, y, { active, scale: .6, elevation: 210 })) : [] }); };
const one = spec => ({ light_orbit: { emitters: undefined }, light_linear: { emitters: [{ center: [0, .02, 0], half_u: [.638, 0, 0], half_v: [0, 0, .028] }] } })[spec];
const CASES = [];
for (const n of [1, 12, 40]) CASES.push([`${n} icons`, n, null], [`${n} chandeliers, 6 shades`, n, 'light_orbit'], [`${n} chandeliers, 1 source`, n, 'light_orbit', { light_orbit: one('light_orbit') }]);
CASES.push(['12 floor lamps', 12, 'light_floor'], ['12 linear, 3 points', 12, 'light_linear'], ['12 linear, 1 surface', 12, 'light_linear', { light_linear: one('light_linear') }],
  ['12 lamps as plain decor + icons', 12, 'light_orbit', null]);
const measure = async ([name, n, symbol, override]) => {
  const { page, browser } = await open(config(n, symbol, true), { pack: manifest(override === null ? { old: true } : { override: override ?? {} }) });
  try {
    return [name, await page.evaluate(() => {
      const host = window.__card._plan3dHost, { world, viewport } = host, renderer = viewport.output.renderer, gl = renderer.getContext();
      let calls = 0; const names = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced'], real = {};
      for (const k of names) { real[k] = gl[k]; gl[k] = function (...a) { calls++; return real[k].apply(this, a); }; }
      const px = new Uint8Array(4), frame = () => { const t = performance.now(); viewport.present({ ...host.frame }, true); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };
      const median = list => list.sort((a, b) => a - b)[list.length >> 1];
      frame(); calls = 0; frame(); const still = calls;
      const ms = median(Array.from({ length: 7 }, frame));
      const shadow = () => { world.light.shadows.invalidate(); calls = 0; return frame(); };
      const relight = median(Array.from({ length: 3 }, shadow)), relightCalls = calls - still, faces = world.light.shadows.lastFaceCount;
      const lights = window.__card._plan3dPresentation.world.lights;
      const toggle = median(Array.from({ length: 5 }, (_, i) => { const t = performance.now();
        const next = lights.map((l, k) => k ? l : { ...l, intensity: i % 2 ? l.intensity : 0 });
        world.light.set(next); world.labModels.setGlow(new Map(next.flatMap(l => l.owner && l.intensity ? [[l.owner, l]] : []))); return performance.now() - t; }));
      world.light.set(lights);
      return { 'draw calls': still, 'frame ms': Math.round(ms), 'shadow faces': faces, 'shadow draws': relightCalls, 'all shadows anew ms': Math.round(relight - ms), 'atlas (tiles:px)': world.light.shadows.format,
        'toggle CPU ms': Math.round(toggle * 10) / 10, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
        triangles: world.labModels.stockBatches.children.concat([]).reduce((s, m) => s + (m.geometry.index?.count ?? 0) / 3 * (m.count ?? 1), 0) };
    })];
  } finally { await browser.close(); }
};
const rows = [];
// One browser at a time: parallel runs would share the CPU that does the rendering.
for (const row of CASES) { rows.push(await measure(row)); console.log(rows.at(-1)[0].padEnd(34), JSON.stringify(rows.at(-1)[1])); }
writeFileSync(new URL('results-perf.json', import.meta.url), JSON.stringify(Object.fromEntries(rows), null, 1) + '\n');
