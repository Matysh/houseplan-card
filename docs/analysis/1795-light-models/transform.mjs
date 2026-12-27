// All 14 lamps, turned, mirrored and resized: the metadata formula against the matrices three.js really uses.
import { writeFileSync } from 'node:fs';
import { home, lamp, manifest, open } from './scene.mjs';
const ids = Object.entries(manifest().items).filter(([, v]) => v.light).map(([id]) => id);
const at = i => [110 + (i % 5) * 100, 120 + Math.floor(i / 5) * 130];
const decor = ids.map((id, i) => { const [x, y] = at(i), item = lamp(id, 'm' + i, x, y, { angle: 37 * i, scale: .8, flip_h: i % 2 === 1, flip_v: i % 3 === 1 });
  return { ...item, w: item.w * 1.3, height_cm: item.height_cm * 1.1 }; });
const { page, browser } = await open(home({ decor, markers: ids.map((_, i) => ({ id: 'm' + i, x: at(i)[0], y: at(i)[1] })) }));
const rows = await page.evaluate(ids => {
  const card = window.__card, world = card._plan3dHost.world.labModels, cm = 1000 / 240;
  return ids.map((id, i) => {
    const fixture = card._fixture('m' + i), v = world.group.position.clone();
    // The lamp glass keeps its own mesh, so its matrix is the placed model's matrix.
    const mesh = world.group.children.flatMap(g => { const out = []; g.traverse(o => { if (o.isMesh && o.userData.plan3dPick?.id === 'm' + i && fixture.light.glow.includes(card._furnitureCatalog.item?.(id) ? o.material.name : o.material.name)) out.push(o); }); return out; })[0];
    const points = [fixture.light.source, ...(fixture.light.emitters ?? []).map(e => e.center)], own = [fixture.emission.source, ...(fixture.light.emitters ? fixture.emission.surfaces.map(s => s.center) : [])];
    return { id, points: points.length, error_cm: mesh ? Math.max(...points.map((p, k) => { v.set(...p).applyMatrix4(mesh.matrixWorld); return Math.hypot(v.x - own[k][0], v.y - own[k][1], v.z - own[k][2]) / cm; })) : null };
  });
}, ids);
await browser.close();
writeFileSync(new URL('results-transform.json', import.meta.url), JSON.stringify(rows, null, 1) + '\n');
console.log(rows.map(r => `${r.id} ${r.points} ${r.error_cm?.toExponential(1)}`).join('\n'));
