// Mouse, touch, confirmation, restricted user, states, icon recovery and lowered walls.
import { writeFileSync } from 'node:fs';
import { home, lamp, manifest, open, screen } from './scene.mjs';
const out = {};
const LAMPS = [['light_orbit', 'orbit', 320, 230, {}], ['light_wall', 'wall', 200, 437, { angle: 180, elevation: 153 }],
  ['light_floor', 'floor', 110, 110, {}], ['light_spot', 'spot', 760, 400, { angle: 180 }]];
const config = (extra = {}, markers = {}, active = true) => home({ section: 140, lower: 'facade', ...extra,
  decor: LAMPS.map(([s, m, x, y, o]) => lamp(s, m, x, y, { ...o, active })),
  markers: LAMPS.map(([, id, x, y]) => ({ id, x, y, tap_action: 'toggle', ...markers[id] })) });
const AIM = { 'chandelier shade': ['orbit', 320 + 38.3, 230 + 13.6, 196 + 8.2], 'chandelier stem (batched body)': ['orbit', 317.4, 232.6, 262],
  'floor lamp shade': ['floor', 110, 110, 146], 'floor lamp stand (batched body)': ['floor', 110, 110, 60], 'sconce on the lowered wall': ['wall', 200, 435, 170],
  'spot body': ['spot', 760, 400, 268] };
const calls = page => page.evaluate(() => { const c = window.__calls.splice(0); return c.map(([d, s, x]) => `${d}.${s} ${x?.entity_id}`); });
const state = page => page.evaluate(() => {
  const card = window.__card, m = card._plan3dHost.world.labModels;
  return { icons: [...card.renderRoot.querySelectorAll('.dev')].map(d => d.dataset.hpId ?? d.dataset.id ?? d.dataset.device).length,
    glow: Object.fromEntries([...m.glow].map(([k, v]) => [k, Math.round(v[0].emissiveIntensity * 100) / 100])),
    lights: card._plan3dPresentation.world.lights.filter(l => !l.sun).map(l => `${l.id.slice(6)}:${Math.round(l.height / (1000 / 240))}cm:${l.surfaces?.length ?? 'point'}`) };
});
async function pointer(touch) {
  const { page, browser } = await open(config(), { touch });
  const r = {};
  try {
    for (const [name, [id, ...p]] of Object.entries(AIM)) {
      const at = await screen(page, ...p);
      const picked = await page.evaluate(({ x, y }) => window.__card._plan3dHost.pick(x, y) ?? null, at);
      await (touch ? page.touchscreen.tap(at.x, at.y) : page.mouse.click(at.x, at.y));
      await page.waitForTimeout(350);
      r[name] = { expected: id, picked, calls: await calls(page) };
    }
    const table = await screen(page, 300, 250, 76);
    await (touch ? page.touchscreen.tap(table.x, table.y) : page.mouse.click(table.x, table.y));
    await page.waitForTimeout(350);
    r['table under the chandelier'] = { expected: 'nothing', calls: await calls(page) };
    if (!touch) {
      const at = await screen(page, 110, 110, 146);
      await page.mouse.move(at.x, at.y); await page.waitForTimeout(900);
      r['hover'] = await page.evaluate(() => ({ cursor: window.__card._stageEl.hasAttribute('data-ribbon-hover') }));
      r['reachable by keyboard'] = await page.evaluate(() => window.__card.renderRoot.querySelectorAll('.dev[tabindex], [data-hp-3d-device][tabindex]').length);
      const before = await page.evaluate(() => { const m = window.__card._plan3dHost.world.labModels; window.__first = m.group.children[0]; window.__key = m.shadowKey; window.__faces = 0; return m.group.children.length; });
      await page.evaluate(() => window.__set({ 'light.orbit': { entity_id: 'light.orbit', state: 'off', attributes: { friendly_name: 'orbit' } } }));
      await page.waitForTimeout(900);
      const off = await state(page);
      await page.evaluate(() => window.__set({ 'light.orbit': { entity_id: 'light.orbit', state: 'on', attributes: { friendly_name: 'orbit', brightness: 128, rgb_color: [255, 60, 60], supported_color_modes: ['rgb'], color_mode: 'rgb' } } }));
      await page.waitForTimeout(900);
      r['off, then half red'] = { models: before, off: off.glow.orbit, on: (await state(page)).glow.orbit,
        rebuilt: await page.evaluate(() => { const m = window.__card._plan3dHost.world.labModels; return m.group.children[0] !== window.__first || m.shadowKey !== window.__key; }) };
      await page.evaluate(() => window.__set({ 'light.orbit': { entity_id: 'light.orbit', state: 'unavailable', attributes: { friendly_name: 'orbit' } } }));
      await page.waitForTimeout(600);
      const shade = await screen(page, ...AIM['chandelier shade'].slice(1));
      await page.mouse.click(shade.x, shade.y); await page.waitForTimeout(300);
      r['unavailable'] = { glow: (await state(page)).glow.orbit, calls: await calls(page) };
    }
  } finally { await browser.close(); }
  out[touch ? 'touch' : 'mouse'] = r;
}
async function guarded() {
  const { page, browser } = await open(config({}, { orbit: { tap_confirm: true } }), { canWrite: false, admin: false });
  try {
    const at = await screen(page, ...AIM['chandelier shade'].slice(1));
    await page.mouse.click(at.x, at.y); await page.waitForTimeout(500);
    const asked = await page.evaluate(() => !!window.__card._tapConfirm), early = await calls(page);
    await page.locator('[data-hp="dialog-confirm"]').click(); await page.waitForTimeout(400);
    const after = await calls(page);
    const free = await screen(page, ...AIM['floor lamp shade'].slice(1));
    await page.mouse.click(free.x, free.y); await page.waitForTimeout(400);
    out['reader without edit rights'] = { 'confirmation asked': asked, 'called before answer': early, 'after answer': after, 'lamp without confirmation': await calls(page),
      'can edit': await page.evaluate(() => window.__card._canEdit) };
  } finally { await browser.close(); }
}
async function recovery() {
  const cases = { 'GLB missing': [config(), { lost: LAMPS.map(l => l[0]) }], 'old package': [config(), { pack: manifest({ old: true }) }],
    'icon chosen': [config({}, {}, false), {}], 'model chosen': [config(), {}] };
  const entries = await Promise.all(Object.entries(cases).map(async ([name, [cfg, options]]) => {
    const { page, browser } = await open(cfg, options);
    try {
      const icon = page.locator('.dev[data-id="orbit"], .dev').first();
      const s = await state(page);
      const count = await icon.count();
      return [name, { ...s, 'choice kept': await page.evaluate(() => window.__card._decorList.filter(d => d.light?.active).length), icon: count > 0 }];
    } finally { await browser.close(); }
  }));
  out['icon recovery'] = Object.fromEntries(entries);
}
// The saved icon stays at 440, 330 while the lamp shines from its own source.
async function position() {
  const read = async (view, active) => {
    const { page, browser } = await open(home({ section: 140, markers: [{ id: 'main', x: 440, y: 330 }], decor: [lamp('light_orbit', 'main', 320, 230, { active })] }), { view });
    try {
      return await page.evaluate(() => { const card = window.__card, p = card._pos(card._devices[0]), k = 1000 / 240, saved = card._renderLayout.main;
        return { shines: [p.x, p.y].map(v => Math.round(v / k)), 'light mask': card._plan3dPresentation?.world.lights.map(l => l.points[0].map(v => Math.round(v / k)))[0], saved: [saved.x, saved.y].map(v => Math.round(v * 240)) }; });
    } finally { await browser.close(); }
  };
  const [flat, iso, icon] = await Promise.all([read('flat', true), read('iso', true), read('iso', false)]);
  out['icon saved elsewhere'] = { 'model, 2D': flat, 'model, 3D': iso, 'icon, 3D': icon };
}
async function walls() {
  const read = async lower => {
    const { page, browser } = await open(config({ lower }));
    try {
      const points = await Promise.all([[440, 120, 0], [170, 170, 0], [650, 120, 0]].map(p => screen(page, ...p)));
      const light = await page.evaluate(points => {
        const { canvas, world } = window.__card._plan3dHost, box = canvas.getBoundingClientRect(), k = canvas.width / box.width, context = canvas.getContext('2d');
        return { floor: points.map(p => { const d = context.getImageData(Math.round((p.x - box.left) * k), Math.round((p.y - box.top) * k), 1, 1).data; return [...d].slice(0, 3); }),
          lights: JSON.stringify(window.__card._plan3dPresentation.world.lights.map(l => [l.id, l.surfaces, l.beam, l.visible])).length, cut: !!world.cut };
      }, points);
      const at = await screen(page, ...AIM['sconce on the lowered wall'].slice(1));
      await page.mouse.click(at.x, at.y); await page.waitForTimeout(350);
      return { ...light, 'sconce click': await calls(page) };
    } finally { await browser.close(); }
  };
  const [full, facade, nearest] = await Promise.all([read(undefined), read('facade'), read('nearest')]);
  out['lowered walls'] = { full, facade, nearest };
}
await Promise.all([pointer(false), pointer(true)]);
await Promise.all([guarded(), walls()]);
await recovery();
await position();
writeFileSync(new URL('results-interaction.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out, null, 1));
