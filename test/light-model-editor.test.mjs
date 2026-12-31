// #1778: the device dialog, the pickers and the Devices-editor input of a lamp,
// against a structural host. Every command is one write and one undo step.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.window ??= { matchMedia: () => ({ matches: false }) };
const { createLightModelEditor } = await import('../test-build/light-model-editor.js');
const { LightModelView } = await import('../test-build/light-model-runtime.js');
const { shownLamp } = await import('../test-build/light-model-links.js');

const light = mount => ({ mount, source: [0, .1, .05], glow: ['furn.lights'] });
const entry = (width, depth, height, elevation, mount, finishes = []) => ({ category: 'light', name: { en: 'Lamp', ru: 'Лампа' },
  width, depth, height, elevation, model: 'm' + width, finishes, ...(mount ? { light: light(mount) } : {}) });
const LAMPS = {
  'catalog:pendant': entry(40, 40, 30, 190, 'ceiling', [{ key: 'body' }]),
  'catalog:sconce': entry(20, 10, 30, 152, 'wall', [{ key: 'body' }, { key: 'arm' }]),
  'catalog:track': entry(100, 20, 15, 200, 'wall'),
  'catalog:desk': entry(20, 20, 45, 0, 'table'),
  'catalog:sofa': { ...entry(200, 90, 80, 0), category: 'sofa' },
};
const device = (id, extra = {}) => ({ id, name: id, space: 's', bindingKind: 'device', bindingRef: 'ref-' + id, entities: [`light.${id}`], primary: `light.${id}`, marker: { id }, ...extra });

function setup({ decor = [], strips = [], markers = [], devices = [device('d')], fail = false, api = 1, confirm = true, layout = { d: { s: 's', x: .5, y: .5 } } } = {}) {
  const pushed = [], toasts = [], saves = [], opened = [], views = [];
  const deferred = Object.assign(() => {}, { pending: () => false, cancel: () => {} });
  const model = { id: 's', vb: [0, 0, 1000, 1000], rooms: [], partitions: [], wall_columns: [], wall_segments: [], stairs: [] };
  const host = {
    isConnected: true, _canEdit: true, renderRoot: {}, hass: { states: { 'light.d': {}, 'light.e': {} }, language: 'en' }, _config: { language: 'en' }, _imperial: false,
    _serverCfg: { spaces: [{ id: 's', decor, led_strips: strips, settings: { wall_section_height_cm: 270 } }, { id: 'other', decor: [], led_strips: [] }], markers, settings: {} },
    _space: 's', _mode: 'devices', _selId: null, _devices: devices, _renderDevices: devices, _layout: layout, _suppressClick: false, _showAll: false,
    _renderProjection: 'flat', _decorH: 1000, _lampUnit: 1, _markerDialog: null, _zoom: 1, _cfgEpoch: 0, _regSignature: 'x', _haLightModelsApi: api,
    get _decorList() { return this._serverCfg.spaces[0].decor; }, get _curSpaceCfg() { return this._serverCfg.spaces[0]; },
    get _lampSectionHeightCm() { return this._curSpaceCfg.settings.wall_section_height_cm; },
    _lampAssets: () => ({ has: () => true, revision: 1 }), _spaceModel: () => ({ ...model, led_strips: host._serverCfg.spaces[0].led_strips }), _display: url => url ?? '',
    _furnitureCatalog: { revision: 'r', models: () => new Map(), preview: () => 'p.svg', variant: item => LAMPS[item.symbol], item: symbol => LAMPS[symbol],
      symbols: () => Object.entries(LAMPS), renderedVerticalSize: item => ({ height: item.height_cm ?? LAMPS[item.symbol].height, elevation: item.elevation_cm ?? LAMPS[item.symbol].elevation }) },
    _screenToVb: (x, y) => [x, y], _livePos: () => ({ x: 500, y: 500 }), _applyView: (...args) => { views.push(args); return true; },
    _devicePositionHistory: { push: command => pushed.push(command), undo() {}, redo() {}, clear() { this.cleared = true; } },
    _adoption: { beginOptimistic: (base, candidate) => ({ base, candidate }), stageLocalConfig: config => { host._serverCfg = config; } },
    _saveConfigDebounced: deferred, _rollbackOptimistic: attempt => { host._serverCfg = attempt.base; return true; },
    _ledSectionConvert: id => opened.push(['strip', id]), _confirmDanger: async () => confirm, _maybeRebuildDevices() {},
    _showToast: (text, id) => toasts.push(id ?? text), _errText: error => String(error?.message ?? error), _t: key => key, requestUpdate() {},
    _editorRuntime: { properties: { selectDevice: row => { opened.push(['select', row.id]); return true; } }, _visualCommand: run => run(), _svgPoint: event => [event.clientX, event.clientY],
      _prepareConfigCandidate: config => config, _saveConfigNow: async attempt => { saves.push(attempt.candidate); if (fail) throw new Error('offline'); },
      _openMarkerDialog: (row, _, initial) => { opened.push(['dialog', row?.id]); host._markerDialog = { devId: row?.id, ...initial }; } },
  };
  const view = new LightModelView(host);
  return { host, view, lights: createLightModelEditor(host, view), pushed, toasts, saves, opened, views };
}
const lamp = (extra = {}) => ({ id: 'l', kind: 'furniture', symbol: 'catalog:pendant', x: .4, y: .4, w: .04, h: .04, ...extra });
const decorOf = host => host._serverCfg.spaces[0].decor;
const shownForm = (host, id = 'd') => host._serverCfg.spaces[0].led_strips.some(s => s.marker === id && s.active !== false) ? 'strip' : shownLamp(host._serverCfg, id) ? 'model' : 'icon';
const pick = async (lights, id, symbol, item) => { lights.picker = { device: id, item }; await lights.choose(symbol); };

test('3.2 #1778 a device becomes a lamp of real size at its icon in one write and one step', async () => {
  const { lights, host, pushed, saves } = setup();
  await pick(lights, 'd', 'catalog:pendant');
  const [item] = decorOf(host);
  assert.deepEqual([item.x + item.w / 2, item.y + item.h / 2].map(v => +v.toFixed(9)), [.5, .5]);
  assert.deepEqual(item.light, { marker: 'd', active: true }); assert.equal(item.height_cm, 30); assert.equal(item.elevation_auto, true);
  assert.equal('elevation_cm' in item, false, 'an automatic height is never written');
  assert.deepEqual(host._serverCfg.markers, [{ id: 'd', binding: 'device:ref-d', space: 's' }]);
  assert.deepEqual([saves.length, pushed.length, shownForm(host)], [1, 1, 'model']);
  await lights.history('undo', pushed[0]);
  assert.deepEqual([decorOf(host).length, host._serverCfg.markers.length, shownForm(host)], [0, 0, 'icon']);
  await lights.history('redo', pushed[0]);
  assert.deepEqual(decorOf(host), [item]);
});

test('AC1 #1778 the six transitions of the dialog are one step each', async () => {
  const { lights, host, pushed, opened } = setup({ decor: [lamp({ light: { marker: 'd', active: false } })], strips: [{ id: 's1', marker: 'd', points: [], active: false }], markers: [{ id: 'd', binding: 'device:ref-d', space: 's' }] });
  for (const form of ['model', 'strip', 'model', 'icon', 'strip', 'icon', 'model']) { await lights.show('d', form); assert.equal(shownForm(host), form); }
  assert.equal(pushed.length, 7); assert.equal(opened.filter(row => row[0] === 'select').length, 7);
  await lights.show('d', 'model'); assert.equal(pushed.length, 7, 'the same form writes nothing');
});

test('#1778 a missing form opens its own way in without a write', async () => {
  const { lights, host, saves, opened } = setup();
  await lights.show('d', 'strip'); assert.deepEqual(opened, [['strip', 'd']]);
  await lights.show('d', 'model');
  assert.equal(lights.picker?.device, 'd');
  assert.equal(lights.picker?.current(), true);
  assert.equal(saves.length, 0);
  host._canEdit = false;
  await lights.choose('catalog:pendant');
  assert.equal(lights.picker, null);
  assert.equal(saves.length, 0);
});

test('AC3 #1778 a refused write and a height conflict keep the form and tell why', async () => {
  const failed = setup({ fail: true });
  await pick(failed.lights, 'd', 'catalog:pendant');
  assert.deepEqual([decorOf(failed.host).length, failed.pushed.length, failed.toasts], [0, 0, ['light.save_failed']]);

  const row = { id: 'd', binding: 'device:ref-d', space: 's', height_cm: 9000 };
  const high = setup({ strips: [{ id: 's1', marker: 'd', points: [] }], markers: [row], devices: [device('d', { marker: row })] });
  await high.lights.show('d', 'icon');
  assert.deepEqual([shownForm(high.host), high.toasts, high.saves.length], ['strip', ['led.icon_height_conflict'], 0]);

  const back = setup({ decor: [lamp({ light: { marker: 'd', active: true } })], markers: [row], devices: [device('d', { marker: row })] });
  await back.lights.show('d', 'icon');
  assert.equal(shownForm(back.host), 'icon', 'a lamp always returns to its icon'); assert.equal(back.host._serverCfg.markers[0].height_cm, 9000);
});

test('3.6 #1778 another model keeps the item, its link, turn and height; matching finishes stay', async () => {
  const item = lamp({ symbol: 'catalog:sconce', w: .02, h: .01, angle: 90, elevation_cm: 111, height_cm: 30, elevation_auto: true, light: { marker: 'd', active: true }, material_colors: { body: '#111111', arm: '#222222' } });
  const { lights, host, pushed } = setup({ decor: [item] });
  await pick(lights, 'd', 'catalog:track', 'l');
  const [track] = decorOf(host);
  assert.deepEqual([track.id, track.angle, track.elevation_cm, track.light, track.height_cm], ['l', 90, 111, item.light, 15]);
  const back = shape => shape.x + shape.w / 2 + shape.h / 2; // at 90° the back of an item is its +x side
  assert.ok(Math.abs(back(track) - back(item)) < 1e-9, 'the back stays on the wall');
  assert.deepEqual(track.material_colors, {});
  await pick(lights, 'd', 'catalog:pendant', 'l'); assert.equal(pushed.length, 2);
  const other = setup({ decor: [item] });
  await pick(other.lights, 'd', 'catalog:pendant', 'l');
  assert.deepEqual(decorOf(other.host)[0].material_colors, { body: '#111111' });
});

test('3.9 #1778 unlink leaves an ordinary item where it stood, delete removes only the item', async () => {
  const strips = [{ id: 's1', marker: 'd', points: [], active: false }];
  const one = setup({ decor: [lamp({ light: { marker: 'd', active: true }, elevation_auto: true })], strips });
  await one.lights.unlink('d');
  assert.deepEqual(decorOf(one.host), [lamp({ elevation_auto: true })]); assert.equal(shownForm(one.host), 'icon', 'the stored strip stays hidden');
  const two = setup({ decor: [lamp({ light: { marker: 'd', active: false } }), lamp({ id: 'other' })] });
  await two.lights.removeModel('d'); assert.deepEqual(decorOf(two.host).map(item => item.id), ['other']);
  const three = setup({ decor: [lamp({ light: { marker: 'd', active: true } })], strips });
  await three.lights.dropStrip('d', true); assert.deepEqual(three.host._serverCfg.spaces[0].led_strips, [{ id: 's1', marker: null, points: [], active: true }]);
});

test('AC6 #1778 linking an item keeps its place and size, asks over a strip and refuses a second lamp', async () => {
  const bare = lamp({ w: .06, angle: 15, material_colors: { body: '#333333' } });
  const { lights, host } = setup({ decor: [bare] });
  await lights.link('l', device('d'));
  assert.deepEqual(decorOf(host)[0], { ...bare, height_cm: 30, elevation_auto: true, light: { marker: 'd', active: true } });
  const strip = () => [{ id: 's1', marker: 'd', points: [] }];
  const no = setup({ decor: [bare], strips: strip(), confirm: false });
  await no.lights.link('l', device('d')); assert.deepEqual([no.saves.length, shownForm(no.host)], [0, 'strip']);
  const yes = setup({ decor: [bare], strips: strip() });
  await yes.lights.link('l', device('d')); assert.equal(shownForm(yes.host), 'model');
  const taken = setup({ decor: [bare, lamp({ id: 'k', light: { marker: 'd', active: false } })] });
  await taken.lights.link('l', device('d')); assert.deepEqual([taken.saves.length, taken.toasts], [0, ['light.taken']]);
});

test('3.3 #1778 a new device made from an item is bound in the write of its dialog, once', () => {
  const { lights, host } = setup({ decor: [lamp()], devices: [] });
  lights.newDevice('l');
  assert.equal(lights.pendingSpace, 's');
  const candidate = structuredClone(host._serverCfg); candidate.markers.push({ id: 'n', binding: 'virtual' });
  const place = lights.linkPending(candidate, 'n');
  assert.equal(place.s, 's'); assert.ok(Math.abs(place.x - .42) < 1e-9 && Math.abs(place.y - .42) < 1e-9);
  assert.deepEqual(candidate.spaces[0].decor[0].light, { marker: 'n', active: true }); assert.equal(candidate.markers[0].space, 's');
  const again = structuredClone(host._serverCfg); again.markers.push({ id: 'n', binding: 'virtual' });
  assert.deepEqual(lights.linkPending(again, 'n'), place, 'a refused write is saved again');
  assert.deepEqual(again, candidate);
  assert.deepEqual(lights.linkPending(candidate, 'n'), place, 'a write whose answer was lost has linked it already');
  assert.equal(lights.linkPending(candidate, 'other'), null, 'the lamp of another device');
  lights.newDevice('l'); host._markerDialog = null;
  assert.equal(lights.pendingSpace, undefined, 'a closed dialog binds nothing');
});

test('AC6 #1778 the dialog of a new device opens with the height its lamp keeps', () => {
  const opens = (item, ...rest) => { const { lights, host } = setup({ decor: [...rest, item], devices: [] }); lights.newDevice(item.id);
    return [host._markerDialog.originalHeightCm, lights.automaticSize(undefined)?.elevation]; };
  const sofa = lamp({ id: 'sofa', symbol: 'catalog:table', x: .3, y: .3, w: .3, h: .3 });
  LAMPS['catalog:table'] = { ...entry(160, 90, 75, 0), category: 'table' };
  assert.deepEqual(opens(lamp({ symbol: 'catalog:sconce', elevation_cm: 120 })), [120, 152], 'its own height, with the automatic one beside it');
  assert.deepEqual(opens(lamp()), [undefined, 240]);
  assert.deepEqual(opens(lamp({ symbol: 'catalog:desk', elevation_cm: 75 }), sofa), [undefined, 75], 'the height of the support is not its own');
  delete LAMPS['catalog:table'];
  assert.equal(setup().lights.automaticSize(undefined)?.elevation, undefined, 'an ordinary new device');
});

test('3.12 #1778 an empty height field means the height of the lamp itself', () => {
  const lampOn = extra => setup({ decor: [lamp({ light: { marker: 'd', active: true }, elevation_auto: true, elevation_cm: 20, ...extra })] }).lights.automaticSize('d')?.elevation;
  assert.equal(lampOn(), 240); assert.equal(lampOn({ symbol: 'catalog:desk' }), 0);
  assert.equal(lampOn({ light: { marker: 'd', active: false } }), undefined, 'the icon keeps the hint of an icon');
});

test('#1778 "show on plan" centres the lamp and selects its device', () => {
  const { lights, views, opened } = setup({ decor: [lamp({ light: { marker: 'd', active: true } })] });
  lights.locate('d');
  assert.deepEqual(views[0].map(v => Math.round(v)), [1, 420, 420]); assert.deepEqual(opened, [['select', 'd']]);
});

test('#1778 without the server capability nothing is offered and stored links are not touched', () => {
  const old = setup({ api: null, decor: [lamp()] }), now = setup({ decor: [lamp()] });
  assert.equal(old.lights.decorRow(lamp()), undefined); assert.deepEqual(now.lights.decorRow(lamp()), { settings: false });
  assert.deepEqual(old.lights.decorRow(lamp({ light: { marker: 'd', active: true } })), { name: 'd', settings: true });
  assert.equal(now.lights.decorRow(lamp({ symbol: 'catalog:sofa' })), undefined);
});
