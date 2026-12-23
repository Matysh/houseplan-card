/**
 * The flat every action test starts from (houseplan-card#1922), written in
 * centimetres: one object of every kind, apart from each other, with readable
 * identities. It is put back before each test, so no test needs another one.
 *
 * Two spaces: `flat` holds the objects, `backdrop` only a backdrop image — on
 * the same plan the image would lie under every click.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HA_URL } from '../../scripts/users.mjs';
import { boxModel } from './box-model.mjs';
import { accessToken } from './ha-api.mjs';
import { planConfig, restorePlan } from './ha-ws.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const IMAGE = resolve(ROOT, 'fixtures/images/e2e-tile.png');
/** As Playwright takes an uploaded file. */
export const MODEL = { name: 'e2e-box.glb', mimeType: 'model/gltf-binary', buffer: boxModel() };

export const FLAT = 'flat';
export const BACKDROP = 'backdrop';
/** The part of the plan that holds every object, cm: [x1, y1, x2, y2]. */
export const AREA = [-20, -20, 720, 570];

/** Centimetres → the stored lattice (240 cm wide). */
const u = (value) => value / 240;
const p = (x, y) => [u(x), u(y)];

const NODES = {
  nw: [0, 0], n: [400, 0], ne: [700, 0], sw: [0, 300], s: [400, 300], se: [700, 300],
  mid: [0, 150], // a node in the middle of a straight wall
  'free-a': [40, 200], 'free-b': [160, 200],
};
const WALLS = {
  'living-top': ['nw', 'n'], divider: ['n', 's'], 'living-bottom': ['s', 'sw'], 'living-left-low': ['sw', 'mid'], 'living-left-up': ['mid', 'nw'],
  'bedroom-top': ['n', 'ne'], 'bedroom-right': ['ne', 'se'], 'bedroom-bottom': ['se', 's'],
};
const PARTITIONS = { partition: ['free-a', 'free-b'] };
const ROOMS = {
  living: { name: 'Living', corners: ['nw', 'n', 's', 'sw', 'mid'], walls: [['living-top'], ['divider'], ['living-bottom'], ['living-left-low'], ['living-left-up']] },
  bedroom: { name: 'Bedroom', corners: ['n', 'ne', 'se', 's'], walls: [['bedroom-top'], ['bedroom-right'], ['bedroom-bottom'], ['divider', true]] },
};
const CM = 15;
const line = ([from, to]) => ({ a: p(...NODES[from]), b: p(...NODES[to]), cm: CM });
/** The product's own legacy key of a wall: its middle and direction. */
const legacyKey = ([from, to]) => {
  const [a, b] = [NODES[from], NODES[to]];
  const turn = Math.round((a[0] === b[0] ? Math.PI / 2 : 0) * 1800) / 1800;
  return `${u((a[0] + b[0]) / 2).toFixed(6)},${u((a[1] + b[1]) / 2).toFixed(6)}@${turn.toFixed(4)}`;
};

/** Openings by kind: where each stands and which way its wall runs. */
export const OPENINGS = {
  door: { wall: 'divider', x: 400, y: 200, length: 90, angle: -90 },
  window: { wall: 'bedroom-right', x: 700, y: 150, length: 120, angle: -90 },
  passage: { wall: 'bedroom-bottom', x: 550, y: 300, length: 80, angle: 0 },
  gate: { wall: 'living-bottom', x: 150, y: 300, length: 200, angle: 0 },
};
const opening = ([type, { wall, x, y, length, angle }]) => {
  const [a, b] = WALLS[wall].map((name) => NODES[name]);
  // the place on the wall as an exact fraction of its length
  let [part, whole] = [Math.hypot(x - a[0], y - a[1]), Math.hypot(b[0] - a[0], b[1] - a[1])];
  const common = (function gcd(m, n) { return n ? gcd(n, m % n) : m; })(part, whole);
  [part, whole] = [part / common, whole / common];
  return { id: type, type, x: u(x), y: u(y), angle, length: u(length), host: { kind: 'wall', id: wall, tq: [String(part), String(whole)], t: part / whole },
    ...(type === 'passage' ? {} : { contact: null, lock: null }) };
};

const INK = { color: '#607d8b', opacity: 1 };
const FILL = { fill: true, fill_color: '#607d8b', fill_opacity: 0.25 };
const STAIR = { ...INK, target_space_id: null, fill_color: '#607d8b', fill_opacity: 0 };
/** x, y are the top left corner, as stored. */
const box = (x, y, w, h) => ({ x: u(x), y: u(y), w: u(w), h: u(h) });

/** What a space of its own settings gets from the product. */
const SETTINGS = {
  room_color: '#55606c', room_opacity: 0.55, name_color: { c: '#55606c', a: 0.8 }, wall_fill: { c: '#ffffff', a: 1 },
  fill_mode: 'custom', custom_fill: { c: '#607d8b', a: 0 }, show_borders: true, show_names: true, bg_mode: 'daynight', glow_enabled: true,
  temp_min: 20, temp_max: 25, card_name_scale: 1, card_label_scale: 1,
  label_temp: false, label_hum: false, label_co2: false, label_lqi: false, label_light: false,
};
const byId = (list) => list.sort((a, b) => (a.id < b.id ? -1 : 1));

const flat = ({ image, model }) => ({
  id: FLAT, title: 'Flat', coordinate_version: 1, cell_cm: 1, plan_url: null, view_box: [0, 0, 1, 1], plan_aspect: null,
  zero_wall_style: 'dashed',
  settings: SETTINGS,
  rooms: byId(Object.entries(ROOMS).map(([id, r]) => ({ id, name: r.name, area: null, poly: r.corners.map((n) => p(...NODES[n])), wall_ids: r.walls.map(([w]) => w) }))),
  wall_segments: byId(Object.entries(WALLS).map(([id, ends]) => ({ id, ...line(ends) }))),
  walls: Object.keys(WALLS).sort().map((id) => ({ ...line(WALLS[id]), key: legacyKey(WALLS[id]) })),
  partitions: Object.entries(PARTITIONS).map(([id, ends]) => ({ id, ...line(ends) })),
  plan_graph: { // every list in the order of identities, as the integration demands
    version: 1,
    nodes: byId(Object.entries(NODES).map(([id, [x, y]]) => ({ id, p: ['l', String(x), String(y)] }))),
    edges: [['partition', PARTITIONS], ['wall', WALLS]].flatMap(([kind, list]) => byId(Object.entries(list).map(([id, [from, to]]) => ({ id, from, to, kind, cm: CM })))),
    rooms: Object.entries(ROOMS).map(([room, r]) => ({ room, edges: r.walls.map(([id, reverse = false]) => ({ kind: 'wall', id, reverse })) })).sort((a, b) => (a.room < b.room ? -1 : 1)),
    dependencies: [],
  },
  openings: Object.entries(OPENINGS).map(opening),
  wall_columns: [{ id: 'column', shape: 'square', center: p(660, 40), cm: 20, angle: 0 }],
  roof_windows: [{ id: 'skylight', room_id: 'living', ...{ x: u(60), y: u(80), width: u(78), height: u(118) }, angle: 0, appearance: 'outline', light: false }],
  stairs: [
    { id: 'stairs', kind: 'straight', x: u(530), y: u(60), angle: 0, direction: 'forward', length: u(180), width: u(80), ...STAIR },
    { id: 'spiral', kind: 'spiral', x: u(500), y: u(210), angle: 0, direction: 'clockwise', radius: u(60), ...STAIR },
  ],
  decor: [
    { id: 'rect', kind: 'rect', ...box(20, 380, 80, 40), ...INK, width_cm: 3.6, ...FILL },
    { id: 'oval', kind: 'ellipse', ...box(140, 380, 80, 40), ...INK, width_cm: 3.6, ...FILL },
    { id: 'line', kind: 'line', x1: u(260), y1: u(400), x2: u(360), y2: u(400), ...INK, width_cm: 3.6 },
    { id: 'text', kind: 'text', x: u(440), y: u(400), text: 'Kitchen garden', ...INK, size_cm: 20 },
    { id: 'image', kind: 'image', asset_id: image, ...box(550, 360, 120, 80), opacity: 1 },
    { id: 'sofa', kind: 'furniture', symbol: 'sofa', ...box(20, 465, 180, 90), ...INK, width_cm: 1 },
    { id: 'model', kind: 'model3d', asset_id: model, name: 'e2e-box.glb', ...box(260, 470, 100, 80), height_cm: 50, elevation_cm: 0 },
  ],
  led_strips: [{ id: 'strip', points: [p(200, 40), p(360, 40)], marker: 'strip-light' }],
});

/** A POST as the administrator; the reply's JSON. */
async function upload(path, fields) {
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) typeof value === 'string' ? form.set(name, value) : form.set(name, value.blob, value.name);
  const response = await fetch(`${HA_URL}${path}`, { method: 'POST', headers: { Authorization: `Bearer ${await accessToken('admin')}` }, body: form });
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status} ${JSON.stringify(reply)}`);
  return reply;
}
const file = ({ name, mimeType, buffer }) => ({ name, blob: new Blob([buffer], { type: mimeType }) });
const picture = () => file({ name: 'e2e-tile.png', mimeType: 'image/png', buffer: readFileSync(IMAGE) });

/**
 * The furniture catalog is downloaded when somebody first looks at 3D, and only
 * then the sofa is a picture instead of an outline. Ask for it before the first
 * test, so that no frame depends on whether a 3D test has already run. Without
 * the internet the outline stays: the tests do not need the picture.
 */
async function furnitureCatalog() {
  const headers = { Authorization: `Bearer ${await accessToken('admin')}` };
  for (const end = Date.now() + 60_000; Date.now() < end; await new Promise((r) => setTimeout(r, 500))) {
    const reply = await fetch(`${HA_URL}/api/houseplan/furniture/catalog?view=3d`, { headers });
    const state = reply.ok ? await reply.json() : null;
    if (!state || (!state.loading && (state.manifest || state.error))) return;
  }
}

let assets; // the same content always gets the same id, so uploading again changes nothing
async function uploaded() {
  if (!assets) await furnitureCatalog();
  assets ??= {
    image: (await upload('/api/houseplan/assets/upload', { file: picture() })).asset.asset_id,
    model: (await upload('/api/houseplan/assets/upload', { file: file(MODEL) })).asset.asset_id,
    plan: (await upload('/api/houseplan/plans/upload', { space_id: BACKDROP, ext: 'png', file: picture() })).url,
  };
  return assets;
}

/** The documents of the flat, as the integration should store them. */
export function flatDocuments(config, { image, model, plan }, volume = false) {
  return {
    config: {
      ...config,
      model_version: 11, // the model this fixture is written in (wall_segments, plan_graph)
      settings: { ...config.settings, bg_mode: 'daynight', sun_ray_origin: 'inner', moon: true, filter_seeded: true, volumetric_view: volume },
      spaces: [flat({ image, model }), { id: BACKDROP, title: 'Backdrop', coordinate_version: 1, cell_cm: 1, plan_url: plan, plan_aspect: 1.5, view_box: [0, 0, 1, 1], rooms: [], wall_segments: [], walls: [], partitions: [],
        plan_graph: { version: 1, nodes: [], edges: [], rooms: [], dependencies: [] },
        zero_wall_style: 'dashed', settings: SETTINGS }],
      markers: [{ id: 'lamp', binding: 'virtual', name: 'Lamp', icon: 'mdi:lamp', space: FLAT, room_id: 'living' },
        { id: 'strip-light', binding: 'virtual', name: 'Strip light', icon: 'mdi:led-strip-variant', is_light: true, space: FLAT, room_id: 'living' }],
    },
    layout: { lamp: { s: FLAT, x: u(280), y: u(120) }, 'strip-light': { s: FLAT, x: u(280), y: u(40) } },
  };
}

/** Put the prepared flat into Home Assistant, whatever the previous test left; `volume` opens View in 3D, `without` leaves some openings out,
 * `stairsTo` makes the spiral stairs lead to a space, `light` puts a light of Home Assistant into the bedroom. */
export async function installFlat({ volume = false, without = [], stairsTo = null, light = null } = {}) {
  const { config } = await planConfig();
  const documents = flatDocuments(config, await uploaded(), volume);
  const [space] = documents.config.spaces;
  space.openings = space.openings.filter((o) => !without.includes(o.id));
  space.stairs.find((s) => s.id === 'spiral').target_space_id = stairsTo;
  if (light) {
    documents.config.markers.push({ id: 'light', name: 'Light', binding: `entity:${light}`, space: FLAT, room_id: 'bedroom', tap_action: 'toggle' });
    documents.layout.light = { s: FLAT, x: u(640), y: u(220) };
  }
  await restorePlan(documents);
}
