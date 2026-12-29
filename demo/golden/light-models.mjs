// #1778: lamps on the floor, on a table, on a wall and under the ceiling, by day and by night.
import { makeVisualMatrixFixture, fixtureWallKey } from '../fixtures/visual-matrix.mjs';
import { furniture, lampCatalog, SVG } from '../helpers/light-models-fixture.mjs';

const SPACE = 'golden-light-models';
const LAMPS = [
  ['lamp-ceiling', 'test_pendant', 330, 220, 60, 60],
  ['lamp-wall', 'test_sconce', 330, 40, 40, 20],
  ['lamp-table', 'test_table_lamp', 520, 360, 40, 40],
  ['lamp-floor', 'test_table_lamp', 130, 360, 40, 40],
];

export function makeLightModelsFixture({ on }) {
  const fixture = makeVisualMatrixFixture();
  const room = { id: 'lamp-room', name: 'Lamps', poly: [[.125, .125], [2.625, .125], [2.625, 1.875], [.125, 1.875]] };
  const { bytes, manifest } = lampCatalog();
  fixture.furnitureCatalog = { manifest, glb: [...bytes], preview: `data:image/svg+xml,${encodeURIComponent(SVG)}` };
  fixture.config.spaces = [{ id: SPACE, title: 'Lamps', plan_url: null, view_box: [0, 0, 2.75, 2], cell_cm: 5, rooms: [room],
    walls: room.poly.map((a, i) => {
      const b = room.poly[(i + 1) % room.poly.length]; return { a, b, key: fixtureWallKey(a, b), cm: 12 };
    }), wall_segments: [], partitions: [], wall_columns: [], openings: [],
    decor: [furniture('table', 'test_table', 520, 360, 160, 90, { height_cm: 75, elevation_cm: 0 }),
      ...LAMPS.map(([marker, symbol, ...box]) => furniture(`model-${marker}`, symbol, ...box, { elevation_auto: true, light: { marker, active: true } }))],
    settings: { fill_mode: 'none', show_names: false, show_borders: true, glow_enabled: true, sun_rays: false } }];
  fixture.devices = {}; fixture.areas = {}; fixture.entities = {}; fixture.states = {};
  fixture.layout = {};
  fixture.config.markers = LAMPS.map(([id, , x, y]) => {
    const entity = `light.${id.replaceAll('-', '_')}`;
    fixture.states[entity] = { entity_id: entity, state: on ? 'on' : 'off', attributes: { friendly_name: id,
      supported_color_modes: ['rgb'], ...(on ? { color_mode: 'rgb', brightness: 220, rgb_color: [255, 214, 170] } : {}) } };
    fixture.layout[id] = { s: SPACE, x: x / 240, y: y / 240 };
    return { id, binding: `entity:${entity}`, space: SPACE, room_id: room.id, name: id, is_light: true, tap_action: 'toggle' };
  });
  fixture.states['sun.sun'] = { entity_id: 'sun.sun', state: on ? 'below_horizon' : 'above_horizon',
    attributes: { elevation: on ? -30 : 45, azimuth: 180, rising: false } };
  fixture.config.settings = { ...fixture.config.settings, sun_rays: false, moon_enabled: false, marker_area_snapshot: {} };
  return fixture;
}

/** A frame with an icon in place of a model that is still loading must not become a reference. */
export async function prepareLightModels(page, scenario) {
  const flat = scenario.projection !== 'iso';
  await page.waitForFunction(({ ids, flat }) => {
    const card = window.__goldenCard, root = card.renderRoot;
    return (flat ? root.querySelectorAll('.lamp-top').length === ids.length
      : !!root.querySelector('canvas[data-hp-plan-3d-ready]') && ids.every(id => card._fixture(id)?.shown));
  }, { ids: LAMPS.map(([id]) => id), flat });
  return { lamps: LAMPS.length };
}
