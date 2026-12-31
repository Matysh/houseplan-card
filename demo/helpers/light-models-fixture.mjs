// #1778: a synthetic catalogue of three lamps and a table for the browser scenarios. No network, no real package.
import { modelGlbFixture } from './model-glb-fixture.mjs';

const PREVIEW = 'b'.repeat(64), REFERENCE = { format: 1, version: 'lamps-test', sha256: 'c'.repeat(64) };
export const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30"><rect width="60" height="30" fill="#345"/></svg>';
export const cm = value => value / 240;

export function lampCatalog() {
  // 150 x 120 x 75 cm of geometry; every item stretches it to its own size.
  const { row, bytes } = modelGlbFixture({ materials: [{ name: 'furn.lights', doubleSided: true,
    pbrMetallicRoughness: { baseColorFactor: [.6, .6, .6, 1], metallicFactor: 0, roughnessFactor: 1 } }] });
  const item = (name, category, width, depth, height, elevation, light) => ({ name: { en: name, ru: name }, category, group: 'furniture',
    fallback: [], width, depth, height, elevation, model: row.asset_id, preview: PREVIEW, ...(light ? { light: { glow: ['furn.lights'], ...light } } : {}) });
  return { bytes, manifest: { format: 1, version: REFERENCE.version, features: ['material-finishes'], items: {
    test_pendant: item('Test pendant', 'light', 60, 60, 40, 190, { mount: 'ceiling', source: [.75, 0, .375] }),
    test_flush: item('Test flush mount', 'light', 45, 45, 12, 210, { mount: 'ceiling', source: [.75, 0, .375] }),
    test_sconce: item('Test sconce', 'light', 40, 20, 30, 150, { mount: 'wall', source: [.75, .6, .375], axis: [0, -1, 1], beam_deg: 80 }),
    test_table_lamp: item('Test table lamp', 'light', 40, 40, 50, 0, { mount: 'table', source: [.75, .9, .375] }),
    test_table: item('Test table', 'table', 160, 90, 75, 0),
  }, objects: { [row.asset_id]: { bytes: row.bytes, kind: 'glb', model: row.model }, [PREVIEW]: { bytes: SVG.length, kind: 'webp' } } } };
}
export const furniture = (id, symbol, x, y, w, h, extra = {}) => ({ id, kind: 'furniture', symbol, x: cm(x - w / 2), y: cm(y - h / 2), w: cm(w), h: cm(h), width_cm: 2, ...extra });

export const LAMP_FILES = /\/fixture-lamps\/[a-f0-9]+\.(?:glb|webp)$/;

/** One room of 9.6 x 7.2 m with lights a, b and c. `broken` loses the model files, `__lamps.fail` refuses plan writes. */
export async function mountLamps(page, { decor = [], strips = [], markers = {}, settings = {}, broken = false } = {}) {
  const { bytes, manifest } = lampCatalog();
  await page.route(LAMP_FILES, route => {
    const model = route.request().url().endsWith('.glb');
    return model && broken ? route.fulfill({ status: 404, body: '' })
      : route.fulfill({ contentType: model ? 'model/gltf-binary' : 'image/svg+xml', body: model ? bytes : SVG });
  });
  // The demo's fixed host is narrower than the page.
  await page.locator('#host').evaluate(host => host.style.removeProperty('width'));
  await page.addStyleTag({ content: '#host { width:calc(100vw - 16px); }' });
  await page.evaluate(async ({ manifest, reference, decor, strips, markers, settings }) => {
    const card = window.__card, hp = window.__hpTest, base = card.hass;
    const lab = window.__lamps = { services: [], writes: 0, fail: false };
    const local = path => '/fixture-lamps/' + path.split('/').pop();
    const state = (id, value, attributes) => ({ entity_id: id, state: value, attributes });
    const lights = Object.fromEntries(['a', 'b', 'c'].map(key => ['light.lamp_' + key, state('light.lamp_' + key, 'off',
      { friendly_name: 'Lamp ' + key, brightness: 255, rgb_color: [255, 220, 180], color_mode: 'rgb', supported_color_modes: ['rgb'] })]));
    card.hass = { ...base, states: { ...base.states, ...lights, 'sun.sun': state('sun.sun', 'below_horizon', { elevation: -30, azimuth: 0, rising: false }) },
      callWS: async message => {
        if (message.type === 'houseplan/content/sign') return { urls: Object.fromEntries(message.paths.map(path => [path, local(path)])) };
        if (message.type === 'houseplan/config/set') { if (lab.fail) throw new Error('offline'); lab.writes++; }
        const result = await base.callWS(message);
        return message.type === 'houseplan/config/get' ? { ...result, light_models_api: 1, model_assets_api: 1 } : result;
      },
      callService: async (domain, service, data) => {
        lab.services.push([domain, service, data?.entity_id].flat().join('.'));
        const id = [data?.entity_id].flat()[0], old = card.hass.states[id];
        if (old) lab.set(id, old.state === 'on' ? 'off' : 'on');
      },
      fetchWithAuth: async (path, init) => path.startsWith('/api/houseplan/furniture/catalog')
        ? Response.json({ automatic: true, loading: false, error: null, reference, manifest })
        : /\.(?:glb|webp)$/.test(path) ? fetch(local(path), init) : base.fetchWithAuth(path, init) };
    lab.set = (id, value, attributes = {}) => {
      const old = card.hass.states[id];
      card.hass = { ...card.hass, states: { ...card.hass.states, [id]: { ...old, state: value, attributes: { ...old.attributes, ...attributes } } } };
    };
    // The demo already asked for a catalogue once; the next ordinary read is half a minute away.
    card._furnitureCatalog.release();
    await card._reloadConfigOnly(true);
    await hp.setServerConfig(cfg => {
      cfg.settings = { ...cfg.settings, bg_mode: 'static' };
      cfg.markers = ['a', 'b', 'c'].map(key => ({ id: key, binding: 'entity:light.lamp_' + key, name: 'Lamp ' + key, space: 'f1', is_light: true, tap_action: 'toggle', ...markers[key] }));
      cfg.spaces = [{ id: 'f1', title: 'Lamps', coordinate_version: 1, view_box: [0, 0, 4.4, 3.4],
        settings: { glow_enabled: true, show_names: false, show_borders: true, custom_fill: { c: '#7a8088', a: 1 }, fill_mode: 'custom', ...settings },
        rooms: [{ id: 'room', name: 'Room', poly: [[.2, .2], [4.2, .2], [4.2, 3.2], [.2, 3.2]] }], decor, led_strips: strips }];
    });
    await hp.setLayout({ a: { s: 'f1', x: 1, y: 1 }, b: { s: 'f1', x: 3.4, y: 2.5 }, c: { s: 'f1', x: 1, y: 2.5 } });
    card._fitAll();
  }, { manifest, reference: REFERENCE, decor, strips, markers, settings });
}
