// node frames.mjs <output dir>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { cm, home, lamp, open } from './scene.mjs';
const OUT = process.argv[2] ?? 'frames'; mkdirSync(OUT, { recursive: true });
const LAMPS = [['light_orbit', 'orbit', 320, 230, {}], ['light_wall', 'wall', 536, 330, { angle: 90, elevation: 153 }],
  ['light_floor', 'floor', 110, 110, {}], ['light_spot', 'spot', 760, 400, { angle: 180 }]];
const all = extra => home({ section: 140, lower: 'facade', ...extra, decor: LAMPS.map(([s, m, x, y, o]) => lamp(s, m, x, y, o)), markers: LAMPS.map(([, id, x, y]) => ({ id, x, y })) });
const shots = {};
const shot = async (name, cfg, options = {}, prepare) => {
  const { page, browser } = await open(cfg, { scale: 2, size: { width: 900, height: 700 }, ...options });
  try { if (prepare) { await page.evaluate(prepare); await page.waitForTimeout(700); }
    shots[name] = await page.locator('.stage').screenshot({ type: 'jpeg', quality: 88 });
    writeFileSync(`${OUT}/${name}.jpg`, shots[name]); }
  finally { await browser.close(); }
};
// One device through all three appearances.
const strip = active => [{ id: 's', marker: 'main', active, points: [[72, 72], [540, 72], [540, 200]].map(p => p.map(cm)), heights_cm: [130, 130, 130] }];
const one = state => home({ section: 140, lower: 'facade', strips: strip(state === 'strip'), markers: [{ id: 'main', x: 440, y: 330, height_cm: 100 }],
  decor: [lamp('light_orbit', 'main', 320, 230, { active: state === 'model' })] });
// The sconce hangs on the front wall that the camera lowers.
const sconce = extra => home({ section: 140, ...extra, decor: [lamp('light_wall', 'wall', 200, 437, { angle: 180, elevation: 153 })], markers: [{ id: 'wall', x: 200, y: 437, height_cm: 170 }] });
const keep = lights => { const { world, viewport } = window.__card._plan3dHost;
  world.light.set(window.__card._plan3dPresentation.world.lights.map(l => ({ ...l, owner: undefined }))); world.light.shadows.invalidate(); viewport.present({ ...window.__card._plan3dHost.frame }, true); };
const wide = () => { const { world, viewport } = window.__card._plan3dHost;
  world.light.set(window.__card._plan3dPresentation.world.lights.map(l => ({ ...l, beam: undefined }))); viewport.present({ ...window.__card._plan3dHost.frame }, true); };
const top = () => { const host = window.__card._plan3dHost; for (let i = 0; i < 40; i++) host.navigate('orbit', 0, 40); };
const jobs = [
  ['night', all()], ['day', all({ night: false })], ['top', all(), {}, top], ['own-shadow', all(), {}, keep], ['no-beam', all(), {}, wide],
  ...['icon', 'strip', 'model'].flatMap(s => [[`${s}-3d`, one(s)], [`${s}-2d`, one(s), { view: 'flat' }]]),
  ['wall-full', sconce()], ['wall-model', sconce({ lower: 'facade' })], ['wall-icon', sconce({ lower: 'facade' }), { lost: ['light_wall'] }],
  ['wall-hidden', sconce({ lower: 'facade' }), { lost: ['light_wall'] }, () => { for (const n of window.__card.renderRoot.querySelectorAll('.dev')) n.remove(); window.__card._plan3dHost.world.markers.group.visible = window.__card._plan3dHost.world.markerGlass.visible = false;
    const h = window.__card._plan3dHost; h.viewport.present({ ...h.frame }, true); }],
];
for (let i = 0; i < jobs.length; i += 3) await Promise.all(jobs.slice(i, i + 3).map(job => shot(...job)));
const sheet = async (name, columns, cells) => {
  const browser = await chromium.launch({ executablePath: process.env.HP_CHROME ?? '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: columns * 480 + 20, height: 400 }, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:10px;background:#fff;font:15px sans-serif;display:grid;grid-template-columns:repeat(${columns},1fr);gap:10px">${cells.map(([id, text]) =>
    `<figure style="margin:0"><img style="width:100%;display:block" src="data:image/jpeg;base64,${readFileSync(`${OUT}/${id}.jpg`).toString('base64')}"><figcaption style="padding:6px 0">${text}</figcaption></figure>`).join('')}`);
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 85, fullPage: true });
  await browser.close();
};
await sheet('sheet-room', 2, [['night', 'Ночь: четыре светильника-модели'], ['day', 'День: та же комната'], ['own-shadow', 'Если корпус затеняет собственный свет'], ['top', 'Вид сверху']]);
await sheet('sheet-walk', 3, [['icon-2d', 'Значок, 2D'], ['strip-2d', 'LED-лента, 2D'], ['model-2d', '3D-модель, 2D'], ['icon-3d', 'Значок, 3D'], ['strip-3d', 'LED-лента, 3D'], ['model-3d', '3D-модель, 3D']]);
await sheet('sheet-wall', 2, [['wall-full', 'Стена 140 см'], ['wall-model', 'Стена опущена: модель остаётся'], ['wall-icon', 'Стена опущена: временный значок'], ['wall-hidden', 'Стена опущена: светильник скрыт']]);
