// Синтетический дом. Стены и предметы заданы в сантиметрах дома, затем каждый
// этаж переводится в собственные координаты, как если бы его рисовали отдельно.
import { cmToStored, toLevel } from './levels.mjs';
import { fixtureWallKey } from '../../../demo/fixtures/wall-key.mjs';

export const LEVELS = [
  { id: 'ground', title: 'Первый этаж', cell: 5, theta: 0, T: [0, 0], H: 0 },
  { id: 'upper', title: 'Второй этаж', cell: 2.54, theta: 90, T: [400, 100], H: 310 },
  { id: 'attic', title: 'Третий этаж', cell: 1, theta: 37, T: [300, 20], H: 620 },
  // Гараж ниже жилой части: тот же механизм с другой отметкой пола.
  { id: 'garage', title: 'Гараж', cell: 5, theta: 0, T: [0, 0], H: -25 },
];

// Контрольная пара из #1841: лестница первого этажа и проём второго.
export const STAIR = [[350, 200], [350, 320], [260, 320], [260, 200]];
export const OPENING = [[100, 50], [220, 50], [220, 140], [100, 140]];

// x0, y0, x1, y1 в сантиметрах дома.
const ROOMS = {
  ground: [[0, 0, 400, 400], [400, 0, 1000, 400], [0, 400, 350, 800], [350, 400, 600, 800], [600, 400, 1000, 800]],
  // Нависает на 80 см над передней стеной и короче первого этажа.
  upper: [[0, -80, 400, 400], [400, -80, 900, 400], [0, 400, 400, 720], [400, 400, 900, 720]],
  attic: [[100, 0, 700, 380], [100, 380, 400, 640], [400, 380, 700, 640]],
  garage: [[1000, 100, 1600, 700]],
};
const FURNITURE = [['bed_double', 160, 200], ['nightstand', 45, 40], ['wardrobe', 150, 60], ['sofa', 200, 90],
  ['armchair', 85, 85], ['coffee_table', 90, 60], ['table_dining', 140, 90], ['chair', 45, 45], ['chair', 45, 45],
  ['desk', 120, 60], ['bookshelf', 90, 35], ['fridge', 60, 65]];
const KINDS = [['light', 'on'], ['sensor', '21.5'], ['binary_sensor', 'off'], ['switch', 'on'], ['climate', 'heat'],
  ['light', 'off'], ['media_player', 'playing'], ['cover', 'open'], ['sensor', '48'], ['fan', 'on']];
const FILLS = ['#d8c3a0', '#cfd8dc', '#c9d7c2', '#e2d3cf', '#d5cfe4'];

/** Стороны комнат, разрезанные в местах примыкания соседних комнат. */
function wallPieces(boxes) {
  const corners = boxes.flatMap(([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]), pieces = new Map();
  for (const [x0, y0, x1, y1] of boxes) for (const axis of [0, 1]) for (const line of axis ? [x0, x1] : [y0, y1]) {
    const [from, to] = axis ? [y0, y1] : [x0, x1];
    const stops = [...new Set([from, to, ...corners.filter(p => p[1 - axis] === line && p[axis] > from && p[axis] < to).map(p => p[axis])])].sort((a, b) => a - b);
    for (let i = 1; i < stops.length; i++) {
      const ends = [stops[i - 1], stops[i]].map(v => axis ? [line, v] : [v, line]);
      pieces.set(ends.join('/'), ends);
    }
  }
  return [...pieces.values()];
}

/** furniture и devices: на один этаж. model: строка каталога GLB, одна на все этажи. */
export function makeHouse({ furniture = 52, devices = 60, lamps = 4, backdrop = true, wallCm = 280, lower, deviceCm, model, models = 6 } = {}) {
  const spaces = [], layout = {}, deviceRows = {}, entities = {}, states = {}, areas = {}, markers = [];
  for (const level of LEVELS) {
    const at = p => cmToStored(toLevel(level, p), level.cell);
    const size = cm => cm / 240 / level.cell;
    const rooms = ROOMS[level.id].map(([x0, y0, x1, y1], i) => ({
      id: `${level.id}-room-${i}`, name: `${level.title} ${i + 1}`, area: `${level.id}_${i}`,
      poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(at),
      settings: { fill_mode: 'custom', custom_fill: { c: FILLS[i % FILLS.length], a: 1 } },
    }));
    for (const room of rooms) areas[room.area] = { area_id: room.area, name: room.name };
    // Точка внутри комнаты по порядковому номеру, вдали от лестницы.
    const spot = (index, total) => {
      const boxes = ROOMS[level.id], row = Math.floor(index / boxes.length);
      // Сдвиг на каждом круге: иначе все лампы попадают в одну комнату.
      const own = (index + row) % boxes.length, box = boxes[own], rows = Math.ceil(total / boxes.length);
      const columns = Math.ceil(Math.sqrt(rows)), lines = Math.ceil(rows / columns);
      const p = [box[0] + (box[2] - box[0]) * (.12 + .76 * ((row % columns) + .5) / columns),
        box[1] + (box[3] - box[1]) * (.12 + .76 * (Math.floor(row / columns) + .5) / lines)];
      return { p, room: rooms[own] };
    };
    const openings = [];
    for (const [i, [x0, y0, x1, y1]] of ROOMS[level.id].entries()) {
      const place = (type, p, along, length) => openings.push({ id: `${level.id}-${type}-${i}-${openings.length}`, type,
        ...Object.fromEntries(['x', 'y'].map((k, n) => [k, at(p)[n]])), angle: along - level.theta, length: size(length) });
      const free = (x, y) => !ROOMS[level.id].some((b, n) => n !== i && x > b[0] - 1 && x < b[2] + 1 && y > b[1] - 1 && y < b[3] + 1);
      if (free((x0 + x1) / 2, y0)) place('window', [(x0 + x1) / 2, y0], 0, 150);
      if (free((x0 + x1) / 2, y1)) place('window', [(x0 + x1) / 2, y1], 0, 150);
      if (!free(x1, (y0 + y1) / 2)) place('door', [x1, (y0 + y1) / 2 + 60], 90, 90);
    }
    const total = level.id === 'garage' ? [4, 6] : [furniture, devices];
    const decor = Array.from({ length: total[0] }, (_, i) => {
      const [symbol, w, h] = FURNITURE[i % FURNITURE.length], { p } = spot(i, total[0]), [x, y] = at(p);
      return { id: `${level.id}-furniture-${i}`, kind: 'furniture', symbol, x: x - size(w) / 2, y: y - size(h) / 2,
        w: size(w), h: size(h), angle: (i % 4) * 90 - level.theta, width_cm: 1 };
    });
    if (model && level.id !== 'garage') for (let i = 0; i < models; i++) {
      const { p } = spot(i * 7 + 3, 40), [x, y] = at(p);
      decor.push({ id: `${level.id}-model-${i}`, kind: 'model3d', asset_id: model.asset_id, name: model.name,
        x: x - size(35), y: y - size(20), w: size(70), h: size(40), height_cm: 80, elevation_cm: 0, angle: -level.theta });
    }
    for (let i = 0; i < total[1]; i++) {
      const [domain, state] = KINDS[i % KINDS.length], id = `${level.id}-device-${i}`, entity = `${domain}.${level.id}_${i}`;
      const { p, room } = spot(i, total[1]), [x, y] = at([p[0] + 18, p[1] - 14]);
      deviceRows[id] = { id, name: `${level.title} ${domain} ${i}`, model: 'STAND', area_id: room.area,
        identifiers: [['stand', id]], config_entries: ['stand'], entry_type: null, via_device_id: null, disabled_by: null };
      entities[entity] = { entity_id: entity, device_id: id, platform: 'stand', config_entry_id: 'stand', disabled_by: null };
      states[entity] = { entity_id: entity, state: domain === 'light' ? (Math.floor(i / 5) < lamps && i % 10 === 0 || i % 10 === 5 && i < lamps * 5 ? 'on' : 'off') : state,
        attributes: { friendly_name: deviceRows[id].name,
          ...(domain === 'sensor' ? { device_class: 'temperature', unit_of_measurement: '°C', state_class: 'measurement' } : {}),
          ...(domain === 'binary_sensor' ? { device_class: 'smoke' } : {}),
          ...(domain === 'climate' ? { current_temperature: 21.5, temperature: 22 } : {}) } };
      layout[id] = { s: level.id, x, y };
      // Без явной высоты значок висит у верха стены, то есть в собранном доме сразу под перекрытием.
      if (domain === 'light' || deviceCm) markers.push({ id, binding: `device:${id}`, ...(domain === 'light' ? { is_light: true } : {}), ...(deviceCm ? { height_cm: deviceCm } : {}) });
    }
    // Лестница занимает один и тот же прямоугольник дома на обоих этажах.
    const [cx, cy] = at([305, 260]);
    const stairs = level.id === 'ground' || level.id === 'upper' ? [{ id: `${level.id}-stair`, kind: 'straight', x: cx, y: cy,
      angle: 90 - level.theta, length: size(120), width: size(90), direction: level.id === 'ground' ? 'forward' : 'backward',
      height_cm: 310, target_space_id: level.id === 'ground' ? 'upper' : 'ground' }] : [];
    const xs = rooms.flatMap(room => room.poly.map(p => p[0])), ys = rooms.flatMap(room => room.poly.map(p => p[1]));
    spaces.push({ id: level.id, title: level.title, cell_cm: level.cell, plan_url: null,
      view_box: [Math.min(...xs) - .02, Math.min(...ys) - .02, Math.max(...xs) - Math.min(...xs) + .04, Math.max(...ys) - Math.min(...ys) + .04],
      settings: { fill_mode: 'none', glow_enabled: true, show_borders: true, show_names: true, wall_section_height_cm: wallCm,
        ...(lower ? { lower_walls_3d: lower } : {}) },
      rooms, openings, stairs, decor,
      walls: wallPieces(ROOMS[level.id]).map(([a, b]) => ({ a: at(a), b: at(b), key: fixtureWallKey(at(a), at(b)), cm: 15 })) });
  }
  return { config: { spaces, markers, settings: { glow_radius_cm: 300, volumetric_view: true, filter_seeded: true,
    known_devices: Object.keys(deviceRows).sort(), new_device_ids: [],
    marker_area_snapshot: Object.fromEntries(Object.values(deviceRows).map(d => [d.id, { binding: 'device:' + d.id, area: d.area_id }])) } },
  devices: deviceRows, entities, states, areas, layout, backdrop };
}
