/**
 * #1778: a small synthetic home for judging lamps. It is put in front of the default
 * two-floor plan; the default floors stay as they are.
 */
import { readFileSync } from 'node:fs';
import { fixtureWallKey } from '../fixtures/wall-key.mjs';

/** The fields the next catalogue package is built with. A package that has them already is left alone. */
export const itemMetadata = JSON.parse(readFileSync(new URL('../../tools/furniture-catalog/item-metadata.json', import.meta.url)));
const needed = ['light_orbit', 'light_wall', 'light_floor', 'light_task', 'light_spot', 'light_track_wall', 'light_track_wall_vertical'];
const hasLamps = manifest => needed.every(id => manifest.items?.[id]?.light);

export function withLampMetadata(manifest) {
  if (hasLamps(manifest)) return manifest;
  if (!Object.keys(manifest.items).some(id => itemMetadata[id]?.light)) return manifest;
  return { ...manifest, items: Object.fromEntries(Object.entries(manifest.items).map(([id, item]) => [id, { ...item, ...itemMetadata[id] }])) };
}

const cm = value => value / 240, SPACE = 'lab_lamps', AREA = 'lab_area_lamps';
const nodes = { A: [60, 60], B: [680, 60], C: [1060, 60], D: [1060, 330], E: [1060, 520], F: [680, 520], G: [60, 520], H: [680, 330] };
const edges = ['AB', 'BC', 'CD', 'DE', 'EF', 'FG', 'GA', 'BH', 'HF', 'HD'];
const rooms = [['living', 'Гостиная', 'ABHFG'], ['office', 'Кабинет', 'BCDH'], ['corridor', 'Коридор', 'HDEF']];
const wall = name => `lamp_wall_${name}`, point = name => nodes[name].map(cm);
const edgeOf = (a, b) => edges.includes(a + b) ? [a + b, false] : [b + a, true];

function opening(id, type, edge, at, length, extra = {}) {
  const [a, b] = [nodes[edge[0]], nodes[edge[1]]], full = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const gcd = (x, y) => y ? gcd(y, x % y) : x, k = gcd(at, full), t = at / full;
  return { id, type, x: cm(a[0] + (b[0] - a[0]) * t), y: cm(a[1] + (b[1] - a[1]) * t), angle: a[0] === b[0] ? 90 : 0, length: cm(length),
    host: { kind: 'wall', id: wall(edge), t, tq: [String(at / k), String(full / k)] }, ...extra };
}
function item(id, symbol, x, y, w, h, angle = 0, extra = {}) {
  return { id, kind: 'furniture', symbol, x: cm(x - w / 2), y: cm(y - h / 2), w: cm(w), h: cm(h), width_cm: 2, ...(angle ? { angle } : {}), ...extra };
}

export function withLampScene(fixture, manifest) {
  // A catalog without the lamps (tests, an old cache) keeps the lab exactly as it was.
  if (!hasLamps(manifest)) return fixture;
  const lamp = (id, symbol, x, y, marker, angle = 0, extra = {}) => {
    const { width, depth, height } = manifest.items[symbol];
    return item(id, symbol, x, y, width, depth, angle, { height_cm: height, ...(marker ? { elevation_auto: true, light: { marker, active: true } } : {}), ...extra });
  };
  const space = {
    id: SPACE, title: 'Светильники', plan_url: null, view_box: [0, 0, cm(1120), cm(580)], cell_cm: 1, coordinate_version: 1, plan_aspect: null,
    zero_wall_style: 'dashed', partitions: [], wall_columns: [], stairs: [],
    rooms: rooms.map(([id, name, ring]) => ({ id: `lamp_room_${id}`, name, area: `${AREA}_${id}`, poly: [...ring].map(point),
      wall_ids: [...ring].map((a, i) => wall(edgeOf(a, ring[(i + 1) % ring.length])[0])) })),
    wall_segments: edges.map(name => ({ id: wall(name), a: point(name[0]), b: point(name[1]), cm: 20 })),
    walls: edges.map(name => ({ key: fixtureWallKey(point(name[0]), point(name[1])), a: point(name[0]), b: point(name[1]), cm: 20 })),
    plan_graph: { version: 1, nodes: Object.entries(nodes).map(([name, p]) => ({ id: `lamp_node_${name}`, p: ['l', ...p.map(String)] })),
      edges: edges.map(name => ({ id: wall(name), from: `lamp_node_${name[0]}`, to: `lamp_node_${name[1]}`, kind: 'wall', cm: 20 })),
      rooms: rooms.map(([id, , ring]) => ({ room: `lamp_room_${id}`, edges: [...ring].map((a, i) => {
        const [name, reverse] = edgeOf(a, ring[(i + 1) % ring.length]); return { kind: 'wall', id: wall(name), reverse };
      }) })), dependencies: [] },
    openings: [
      opening('lamp_window_1', 'window', 'AB', 170, 150), opening('lamp_window_2', 'window', 'BC', 290, 110), opening('lamp_window_3', 'window', 'CD', 150, 110),
      opening('lamp_door_1', 'door', 'HF', 95, 80, { light_transparent: true }), opening('lamp_door_2', 'door', 'HD', 85, 80, { light_transparent: true }),
      opening('lamp_door_3', 'door', 'DE', 95, 90),
    ],
    decor: [
      item('lamp_rug', 'rug', 225, 350, 200, 140), item('lamp_sofa', 'sofa_three_seat', 225, 462, 240, 90, 180),
      item('lamp_table', 'table_dining_rounded', 490, 250, 160, 90),
      ...[[450, 178, 0], [530, 178, 0], [450, 322, 180], [530, 322, 180]].map(([x, y, angle], i) => item(`lamp_chair_${i}`, 'chair', x, y, 50, 50, angle)),
      item('lamp_desk_top', 'desk', 800, 107, 140, 70), item('lamp_desk_chair', 'chair', 800, 170, 50, 50, 180),
      item('lamp_armchair', 'armchair', 985, 262, 90, 90, 135), item('lamp_nightstand', 'nightstand', 1024, 180, 50, 40, 90),
      lamp('lamp_orbit', 'light_orbit', 490, 250, 'lab_lamp_table'),
      lamp('lamp_wall_1', 'light_wall', 380, 86, 'lab_lamp_wall'),
      lamp('lamp_wall_2', 'light_wall', 600, 86),
      lamp('lamp_floor', 'light_floor', 385, 465, 'lab_lamp_floor'),
      lamp('lamp_task', 'light_task', 755, 100, 'lab_lamp_desk'),
      lamp('lamp_track_h', 'light_track_wall', 800, 82, 'lab_lamp_track_h'),
      lamp('lamp_track_v', 'light_track_wall_vertical', 83, 130, 'lab_lamp_track_v', 270),
      ...[770, 870, 970].map((x, i) => lamp(`lamp_spot_${i + 1}`, 'light_spot', x, 425, `lab_lamp_spot_${i + 1}`, 90)),
    ],
    led_strips: [{ id: 'lamp_strip', points: [[78, 200], [78, 420]].map(p => p.map(cm)), marker: 'lab_lamp_strip', active: true }],
    settings: { ...fixture.config.spaces[0].settings, custom_fill: { c: '#8b8f94', a: 1 }, wall_fill: { c: '#4a4e55', a: .8 }, bg_mode: 'daynight',
      wall_section_height_cm: 280, show_names: false, transparent_walls_3d: false, lower_walls_3d: 'nearest' },
  };
  const devices = [
    ['table', 'Люстра над столом', 'living', 490, 250], ['wall', 'Бра у стола', 'living', 380, 110], ['wall_2', 'Второе бра', 'living', 600, 135],
    ['floor', 'Торшер', 'living', 385, 465, { rgb_color: [255, 170, 90], color_mode: 'rgb' }],
    ['sofa', 'Свет у дивана', 'living', 225, 330], ['strip', 'Подсветка стены', 'living', 120, 310, { rgb_color: [120, 150, 255], color_mode: 'rgb' }],
    ['track_h', 'Настенный трек', 'office', 800, 82], ['track_v', 'Вертикальный трек', 'living', 83, 130],
    ['desk', 'Рабочая лампа', 'office', 755, 100], ['bedside', 'Ночник', 'office', 1024, 180],
    ...[770, 870, 970].map((x, i) => [`spot_${i + 1}`, `Спот ${i + 1}`, 'corridor', x, 425]),
  ];
  const out = structuredClone(fixture), at = '2026-01-01T12:00:00Z';
  // Markers without a space belong to the first one. That was the ground floor, and stays so.
  for (const marker of out.config.markers) marker.space ??= fixture.config.spaces[0].id;
  out.config.spaces.unshift(space);
  for (const [id, name] of rooms) out.areas[`${AREA}_${id}`] = { area_id: `${AREA}_${id}`, name, floor_id: null, aliases: [], labels: [] };
  for (const [key, name, room, x, y, color = { color_temp_kelvin: 3000, color_mode: 'color_temp' }] of devices) {
    const id = `lab_lamp_${key}`, entity = `light.${id}`, smoke = `binary_sensor.${id}_smoke`;
    out.config.markers.push({ id, binding: `device:${id}`, name, icon: key === 'strip' ? 'mdi:led-strip-variant' : 'mdi:lightbulb', space: SPACE,
      area: `${AREA}_${room}`, room_id: null, is_light: true, tap_action: 'toggle' });
    out.config.settings.known_devices?.push(id);
    out.layout[id] = { s: SPACE, x: cm(x), y: cm(y) };
    out.devices[id] = { id, name, name_by_user: null, area_id: `${AREA}_${room}`, manufacturer: 'UI Lab', model: 'Lamp', identifiers: [['demo', id]],
      connections: [], config_entries: ['lab_demo_entry'], disabled_by: null, entry_type: null, via_device_id: null, labels: [] };
    // The smoke sensor of the same device is what raises the alarm.
    for (const [entity_id, title] of [[entity, name], [smoke, `${name}: дым`]])
      out.entities[entity_id] = { entity_id, name: title, platform: 'demo', area_id: `${AREA}_${room}`, device_id: id, unique_id: entity_id,
        disabled_by: null, hidden_by: null, enabled: true, hidden: false, config_entry_id: 'lab_demo_entry' };
    out.states[smoke] = { entity_id: smoke, state: 'off', attributes: { friendly_name: `${name}: дым`, device_class: 'smoke' }, last_changed: at, last_updated: at };
    out.states[entity] = { entity_id: entity, state: 'on', attributes: { friendly_name: name, brightness: 220, supported_color_modes: ['color_temp', 'rgb'],
      ...color, supported_features: 44 }, last_changed: at, last_updated: at };
  }
  return out;
}
