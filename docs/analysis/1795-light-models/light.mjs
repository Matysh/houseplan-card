// Self-shadowing, beam, fallback and lowered walls, read from the painted pixels.
import { writeFileSync } from 'node:fs';
import { home, lamp, manifest, open, screen } from './scene.mjs';
const PROBES = { 'floor near chandelier': [440, 120, 0], 'floor by floor lamp': [170, 170, 0], 'floor under spot axis': [760, 330, 0],
  'floor behind spot': [760, 440, 0], 'floor, middle of bedroom': [690, 330, 0] };
const LAMPS = [['light_orbit', 'orbit', 320, 230, {}], ['light_wall', 'wall', 536, 330, { angle: 90, elevation: 153 }],
  ['light_floor', 'floor', 110, 110, {}], ['light_spot', 'spot', 760, 400, { angle: 180 }]];
const config = (extra = {}, active = true) => home({ section: 140, lower: 'facade', night: true, ...extra,
  decor: LAMPS.map(([s, m, x, y, o]) => lamp(s, m, x, y, { ...o, active })), markers: LAMPS.map(([, id, x, y]) => ({ id, x, y })) });
const luminance = async (page, only, change) => {
  const points = Object.fromEntries(await Promise.all(Object.entries(PROBES).map(async ([k, p]) => [k, await screen(page, ...p)])));
  return page.evaluate(({ points, only, change }) => {
    const host = window.__card._plan3dHost, { world, viewport, canvas } = host, lights = window.__card._plan3dPresentation.world.lights;
    const on = id => !only || id === 'floor|' + only;
    world.light.set(lights.map(l => ({ ...l, intensity: on(l.id) ? l.intensity : 0, ...(change === 'own body blocks' ? { owner: undefined } : {}),
      ...(change === 'no beam' ? { beam: undefined } : {}), ...(change === 'single point' ? { surfaces: undefined } : {}) })));
    world.light.shadows.invalidate();
    viewport.present({ ...host.frame }, true);
    const box = canvas.getBoundingClientRect(), k = canvas.width / box.width, context = canvas.getContext('2d');
    const faces = world.light.shadows.lastFaceCount;
    const out = Object.fromEntries(Object.entries(points).map(([name, p]) => {
      const d = context.getImageData(Math.round((p.x - box.left) * k) - 2, Math.round((p.y - box.top) * k) - 2, 5, 5).data;
      let sum = 0; for (let i = 0; i < d.length; i += 4) sum += .2126 * d[i] + .7152 * d[i + 1] + .0722 * d[i + 2];
      return [name, Math.round(sum / 25 * 10) / 10];
    }));
    return { faces, out };
  }, { points, only, change });
};
const result = {};
const run = async (name, cfg, options, tests) => {
  const { page, browser } = await open(cfg, options);
  try { for (const [label, only, change] of tests) result[`${name}: ${label}`] = await luminance(page, only, change); }
  finally { await browser.close(); }
};
await Promise.all([
  run('model', config(), {}, [['dark', 'none'], ...LAMPS.map(l => [l[1], l[1]]), ['orbit, own body blocks', 'orbit', 'own body blocks'],
    ['floor, own body blocks', 'floor', 'own body blocks'], ['spot, own body blocks', 'spot', 'own body blocks'],
    ['wall, own body blocks', 'wall', 'own body blocks'], ['spot, no beam', 'spot', 'no beam'], ['orbit, single point', 'orbit', 'single point'], ['all']]),
  run('GLB missing', config(), { lost: LAMPS.map(l => l[0]) }, [['all'], ['orbit', 'orbit']]),
  run('old package', config(), { pack: manifest({ old: true }) }, [['all'], ['orbit', 'orbit']]),
]);
writeFileSync(new URL('results-light.json', import.meta.url), JSON.stringify(result, null, 1) + '\n');
for (const [k, v] of Object.entries(result)) console.log(k.padEnd(34), String(v.faces).padStart(3), Object.values(v.out).join('  '));
console.log(Object.keys(PROBES).join(' | '));
