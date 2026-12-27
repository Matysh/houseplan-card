// Synthetic room for #1795. Nothing here comes from a real installation.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchColdView } from '../../../demo/serve.mjs';
import { testSurfaceReady } from '../../../demo/helpers/test-surface-ready.mjs';
import { fixtureWallKey } from '../../../demo/fixtures/wall-key.mjs';
// `npx tsc -p tsconfig.test.json && node scripts/fix-test-build.mjs`
import { migrateGraphSpace } from '../../../test-build/plan-graph.js';

export const ROOT = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
/** Directory with specs.json, manifest.json and objects/ of catalog 2026.12.22.1. */
export const CATALOG = process.env.HP_LIGHT_CATALOG ?? '/tmp/cat';
const read = name => JSON.parse(readFileSync(`${CATALOG}/${name}`, 'utf8'));
const specs = read('specs.json').filter(row => row.kind === 'light' || row.anchorAt);

/** The proposed optional manifest field, built from the authored specification. */
export function lightField(spec) {
  return { mount: { at: spec.anchorAt, point: spec.mount }, source: spec.source,
    ...(spec.emitters ? { emitters: spec.emitters.map(center => ({ center: center.position ?? center })) } : {}),
    ...(spec.axis ? { axis: spec.axis, beam_deg: 80 } : {}), glow: ['furn.lights'] };
}
export function manifest({ old = false, override = {} } = {}) {
  const value = read('manifest.json');
  if (!old) for (const spec of specs) if (value.items[spec.id]) value.items[spec.id].light = { ...lightField(spec), ...override[spec.id] };
  return value;
}

const CM = 1 / 240, at = cm => cm * CM;
export const cm = at;
/** Placement by the centre of the box, all in centimetres. */
export function lamp(symbol, marker, x, y, extra = {}) {
  const item = read('manifest.json').items[symbol], { active = true, elevation, angle = 0, scale = 1, id = 'body-' + marker, ...rest } = extra;
  return { id, kind: 'furniture', symbol, x: at(x - item.width * scale / 2), y: at(y - item.depth * scale / 2),
    w: at(item.width * scale), h: at(item.depth * scale), angle, height_cm: item.height * scale,
    elevation_cm: elevation ?? item.elevation, ...(marker ? { light: { marker, active } } : {}), ...rest };
}
const furniture = (id, symbol, x, y, w, h, angle = 0) => ({ id, kind: 'furniture', symbol, x: at(x - w / 2), y: at(y - h / 2), w: at(w), h: at(h), angle });

/** Living room 500x400 and bedroom 300x400 with one shared wall at x=560. */
export function home({ decor = [], strips = [], markers = [], section = 280, lower, night = true } = {}) {
  const rect = (id, name, x, y, w, h) => ({ id, name, poly: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(p => p.map(at)) });
  const rooms = [rect('living', 'Living', 60, 60, 500, 400), rect('bed', 'Bedroom', 560, 60, 300, 400)];
  const lines = [[60, 60, 560, 60], [560, 60, 860, 60], [860, 60, 860, 460], [860, 460, 560, 460], [560, 460, 60, 460], [60, 460, 60, 60], [560, 60, 560, 460]];
  const space = { id: 'floor', title: 'Test floor', coordinate_version: 1, cell_cm: 1, view_box: [0, 0, at(920), at(520)], rooms,
    walls: lines.map(([a, b, c, d]) => ({ key: fixtureWallKey([at(a), at(b)], [at(c), at(d)]), cm: 15, a: [at(a), at(b)], b: [at(c), at(d)] })),
    decor: [furniture('sofa', 'sofa_three_seat', 200, 405, 210, 90, 180), furniture('table', 'table_dining', 320, 230, 160, 90),
      ...[[270, 165, 0], [370, 165, 0], [270, 295, 180], [370, 295, 180]].map(([x, y, a], i) => furniture('chair' + i, 'chair', x, y, 45, 48, a)),
      furniture('bed', 'bed_double', 720, 180, 160, 200), ...decor],
    led_strips: strips,
    settings: { fill_mode: 'custom', custom_fill: night ? { c: '#59616c', a: 1 } : { c: '#d9cdb8', a: 1 },
      wall_fill: night ? { c: '#6d747f', a: 1 } : { c: '#f4f1ea', a: 1 }, glow_enabled: true, show_borders: true, show_names: false, wall_section_height_cm: section,
      bg_mode: 'static', bg_color: night ? '#10141b' : '#eef1f4', ...(lower ? { lower_walls_3d: lower } : {}) } };
  const graph = migrateGraphSpace(space).space;
  const second = { ...space, id: 'second', title: 'Second', decor: [], led_strips: [] };
  return { model_version: 11, spaces: [graph, migrateGraphSpace(second).space], settings: { glow_radius_cm: 300, volumetric_view: true },
    markers: markers.map(({ id, x, y, ...row }) => ({ id, binding: `entity:light.${id}`, space: 'floor', is_light: true, name: id, ...row })),
    layout: Object.fromEntries(markers.map(({ id, x, y }) => [id, { s: 'floor', x: at(x), y: at(y) }])) };
}

export async function open(config, { pack = manifest(), states = {}, canWrite = true, admin = true, view = 'iso', size = { width: 1200, height: 760 }, scale = 1, touch = false, lost = [] } = {}) {
  const { page, browser } = await launchColdView(size, scale, [], { reducedMotion: 'reduce', hasTouch: touch,
    launchOptions: { executablePath: process.env.HP_CHROME ?? '/opt/pw-browsers/chromium' } }, resolve(ROOT, 'demo/srv'), ROOT);
  const gone = new Set(lost.map(id => pack.items[id].model + '.glb'));
  await page.route('**/fixture-1795/*', route => {
    if (gone.has(route.request().url().split('/').pop())) return route.fulfill({ status: 404 });
    try { return route.fulfill({ status: 200, contentType: 'model/gltf-binary', body: readFileSync(`${CATALOG}/objects/${route.request().url().split('/').pop()}`) }); }
    catch { return route.fulfill({ status: 404 }); }
  });
  await page.addScriptTag({ content: `window.__ready=${testSurfaceReady.toString()};` });
  const { layout, ...cfg } = config;
  await page.evaluate(({ cfg, layout, states, pack, canWrite, admin, view }) => {
    window.__card?.remove(); localStorage.clear();
    window.__calls = []; window.__cfg = cfg;
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', default_floor: 'floor', view, icon_size: 3 });
    const entities = {}, live = {};
    for (const { id } of cfg.markers) {
      entities['light.' + id] = { entity_id: 'light.' + id, platform: 'synthetic' };
      live['light.' + id] = { entity_id: 'light.' + id, state: 'on', attributes: { friendly_name: id, brightness: 255, supported_color_modes: ['brightness'], color_mode: 'brightness' }, ...states[id] };
    }
    const connection = Object.assign(new EventTarget(), { connected: true, subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {} });
    const base = { language: 'en', locale: { language: 'en' }, user: { id: 'u', name: 'Synthetic', is_admin: admin }, connection, devices: {}, entities, areas: {},
      config: { unit_system: { length: 'km' } }, services: { light: { toggle: {}, turn_on: {}, turn_off: {} }, homeassistant: { toggle: {}, turn_on: {}, turn_off: {} } }, localize: () => null, formatEntityState: s => s.state,
      callService: async (domain, service, data) => { window.__calls.push([domain, service, data]); },
      callWS: async m => m.type === 'houseplan/config/get' ? { config: structuredClone(window.__cfg), rev: 1, can_write: canWrite }
        : m.type === 'houseplan/layout/get' ? { layout, rev: 1 }
        : m.type === 'houseplan/content/sign' ? { urls: Object.fromEntries(m.paths.map(p => [p, '/fixture-1795/' + p.split('/').pop()])) }
        : /registry\/list$/.test(m.type) ? (m.type.includes('entity') ? Object.values(entities) : []) : m.type === 'config_entries/get' || m.type === 'manifest/list' ? [] : { ok: true },
      fetchWithAuth: async (path, init) => path.startsWith('/api/houseplan/furniture/catalog')
        ? Response.json({ automatic: true, loading: false, error: null, reference: { format: 1, version: pack.version, sha256: 'a'.repeat(64) }, manifest: pack })
        : path.endsWith('.glb') ? fetch('/fixture-1795/' + path.split('/').pop(), init) : new Response(null, { status: 404 }) };
    window.__set = next => { Object.assign(live, next); card.hass = { ...base, states: { ...live } }; };
    document.getElementById('host').replaceChildren(card);
    window.__card = card; window.__set({});
  }, { cfg, layout, states, pack, canWrite, admin, view });
  const settle = async () => {
    await page.waitForFunction(iso => {
      const card = window.__card, host = card._plan3dHost;
      if (!window.__ready(card)) return false;
      return !iso || host?.canvas?.hasAttribute('data-hp-plan-3d-ready') && host.viewport.painted?.complete && host.viewport.painted === host.viewport.frame;
    }, view === 'iso', { timeout: 60000 });
    await page.waitForTimeout(400);
  };
  await settle();
  return { page, browser, settle };
}
/** Screen position of a plan point at a height, both in centimetres. */
export const screen = (page, x, y, z) => page.evaluate(([x, y, z]) => {
  const host = window.__card._plan3dHost, u = 1000 / 240, box = host.canvas.getBoundingClientRect();
  const camera = host.viewport.painted.camera, v = camera.position.clone().set(x * u, z * u, y * u).project(camera);
  return { x: box.left + (v.x + 1) / 2 * box.width, y: box.top + (1 - v.y) / 2 * box.height };
}, [x, y, z]);
