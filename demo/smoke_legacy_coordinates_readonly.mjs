// #1858. Run after test-build and bundle sync. All writes stop at the fake HA.
import assert from 'node:assert/strict';
import { launch, reportPageErrors } from './serve.mjs';
import { commitWallSegmentModel } from '../test-build/wall-segment-model.js';

function fixture(current) {
  // Same physical floor. Do not derive the reference with the View projection under test.
  const span = current ? 240 : 1200;
  const point = (x, y) => [x / span, y / span];
  return commitWallSegmentModel({
    spaces: [{
      id: 'sample1', title: 'Review', view_box: [0, 0, 1200 / span, 1200 / span],
      ...(current ? { coordinate_version: 1, cell_cm: 1 } : { cell_cm: 5 }),
      settings: { fill_mode: current ? 'none' : 'glow', glow_enabled: false },
      rooms: [{ id: 'r', name: 'Room', area: null, settings: current ? { glow: true } : { fill_mode: 'glow' }, poly: [
        point(120, 120), point(1080, 120), point(1080, 1080), point(120, 1080),
      ] }],
      partitions: [{ id: 'p', a: point(240, 480), b: point(720, 480), cm: 25 }],
      decor: [{ id: 'rect', kind: 'rect', x: 360 / span, y: 660 / span,
        w: 300 / span, h: 150 / span, color: '#718B82', fill: true, opacity: 1, angle: 0,
        ...(current ? { width_cm: 3 } : { width: 2.5 }) },
      { id: 'label', kind: 'text', x: 600 / span, y: 240 / span, text: 'Old label', color: '#718B82',
        ...(current ? { size_cm: 16.8 } : { size: 's' }) }],
      plan_url: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>',
      plan_aspect: 1, plan_x: 60 / span, plan_y: 0,
      ...(current ? { plan_scale_x: 2.5, plan_scale_y: 3 } : { plan_scale: .6, plan_scale_x: .5 }),
    }],
    markers: [{ id: 'lamp', binding: 'virtual', name: 'Lamp', icon: 'mdi:lamp', space: 'sample1',
      display: current ? 'icon_ripple' : 'ripple' }], settings: { filter_seeded: true, known_devices: [], new_device_ids: [] },
  }).config;
}

const { page, browser } = await launch({ width: 1800, height: 920 });
const notice = page.locator('houseplan-card [data-hp="coordinate-update-notice"]');
const responseFor = (current, config = fixture(current), canWrite = true) => ({
  config, rev: 9, can_write: canWrite, plan_graph_api: 1, wall_node_move_api: 1,
  ...(current ? { coordinate_api: 1 } : { integration_version: '2.1.3' }),
});

async function mount(current, { response = responseFor(current), hold = false } = {}) {
  await page.evaluate(({ response, hold }) => {
    const hass = window.__mkHass(), fallback = hass.callWS.bind(hass);
    const listeners = new Map();
    const emit = event => { for (const listener of [...(listeners.get(event) ?? [])]) listener(); };
    const connection = {
      connected: true,
      addEventListener(event, callback) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event).add(callback);
      },
      removeEventListener(event, callback) { listeners.get(event)?.delete(callback); },
    };
    let releaseRead, readBarrier, answer = response, failingReads = 0;
    const failures = [];
    const pauseRead = () => { readBarrier = new Promise(resolve => { releaseRead = resolve; }); };
    window.fixtureHa = {
      pauseRead, failures,
      failReads(count) { failingReads = count; },
      releaseRead() { releaseRead?.(); readBarrier = undefined; },
      reconnect(next) {
        connection.connected = false;
        emit('disconnected');
        answer = next;
        connection.connected = true;
        emit('ready');
      },
    };
    if (hold) pauseRead();
    hass.user = { ...hass.user, is_admin: response.can_write };
    hass.devices = {}; hass.entities = {}; hass.states = {}; hass.connection = connection;
    window.writes = [];
    hass.fetchWithAuth = async (path, init) => {
      if (init?.method === 'POST') window.writes.push({ type: 'http-post', path });
      return new Response('{"ok":true}');
    };
    const reads = new Set([
      'houseplan/content/sign', 'houseplan/assets/resolve', 'houseplan/plans/list',
      'houseplan/trail/get', 'houseplan/startup_floor/get',
    ]);
    hass.callWS = async msg => {
      if (msg.type.endsWith('registry/list')) return [];
      if (msg.type === 'houseplan/config/get') {
        if (failingReads > 0) {
          failures.push(performance.now());
          if (--failingReads === 0) pauseRead();
          throw new Error('test integration has not loaded yet');
        }
        await readBarrier;
        return structuredClone(answer);
      }
      if (msg.type === 'houseplan/layout/get') return { layout: {}, rev: 9 };
      if (msg.type.startsWith('houseplan/') && !reads.has(msg.type)) {
        window.writes.push(structuredClone(msg));
        throw new Error('test intercepted plan mutation');
      }
      return fallback(msg);
    };
    window.__card.remove();
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', title: 'Test', language: 'en' });
    document.getElementById('host').appendChild(card);
    window.__card = card;
    card.hass = hass;
  }, { response, hold });
  if (!hold) await settleView();
}

async function settleView() {
  await page.waitForFunction(() => {
    const c = window.__card;
    return !c._booting && c._loadOk && c._space === 'sample1' && !c._modeTransitionBusy && c._mode === 'view';
  });
  assert.equal(await wallLength(), '4.80 m');
  assert.deepEqual(await scalarPaint(), [3, 'none', false, { glow: true }]);
  assert.deepEqual(await paint(), { stroke: 12.5, font: 70, backdrop: [50, 0, 500, 600], lamp: 'icon_ripple' });
}

/** #1865: what the browser drew, not the projected document. Every reader below knows current fields only.
 * The image box is in the 1000-unit paint basis (backdropPaintBox), hence a fifth of the stored centimetre box. */
async function paint() {
  await page.waitForFunction(() => ['rect', 'label'].every(id =>
    window.__card.renderRoot.querySelector(`[data-hp="decor"][data-id="${id}"]`)));
  return page.evaluate(() => {
    const root = window.__card.renderRoot, number = value => Math.round(Number.parseFloat(value) * 1e6) / 1e6;
    const drawn = (id, tag) => { const node = root.querySelector(`[data-hp="decor"][data-id="${id}"]`);
      return node?.matches(tag) ? node : node?.querySelector(tag); };
    const image = root.querySelector('[data-hp="backdrop"]'), picture = image?.matches('image') ? image : image?.querySelector('image');
    const rect = drawn('rect', 'rect'), text = drawn('label', 'text');
    return { stroke: number(rect?.getAttribute('stroke-width') ?? getComputedStyle(rect).strokeWidth),
      font: number(text?.getAttribute('font-size') ?? getComputedStyle(text).fontSize),
      backdrop: ['x', 'y', 'width', 'height'].map(name => number(picture?.getAttribute(name))),
      lamp: window.__card._devices.find(device => device.id === 'lamp')?.marker?.display };
  });
}

function scalarPaint() {
  return page.evaluate(() => {
    const floor = window.__card._renderCfg.spaces[0];
    return [floor.decor[0].width_cm, floor.settings.fill_mode, floor.settings.glow_enabled, floor.rooms[0].settings];
  });
}

async function directWrites() {
  return page.evaluate(async () => {
    const c = window.__card;
    const candidate = structuredClone(c._serverCfg);
    let refused = 0;
    try { await c._sendConfigCandidate(candidate); } catch { refused++; }
    for (const type of ['config/set', 'layout/update', 'layout/set', 'layout/delete',
      'wall/node_move', 'marker/copy', 'marker/history', 'plan/optimize_undo', 'import/apply']) {
      try { await c.planHost.request({ type: 'houseplan/' + type }); } catch { refused++; }
    }
    try { await c.planHost.http.postJson('/api/houseplan/structural/upload', {}); } catch { refused++; }
    try { await c.planHost.http.request('/api/houseplan/agent-floor/edit-apply', { method: 'POST' }); } catch { refused++; }
    return { canEdit: c._canEdit, requests: window.writes.map(m => m.type), refused };
  });
}

async function queueWidth(cm) {
  await page.evaluate(value => {
    const card = window.__card;
    card._serverCfg.spaces[0].decor[0].w = value / 240;
    card._saveConfig();
    if (!card._saveConfigDebounced.pending()) throw new Error('expected a queued config write');
  }, cm);
}

function wallLength() {
  return page.evaluate(() => {
    const c = window.__card, p = c._model[0].partitions[0];
    return c._fmtLen(p.a, p.b);
  });
}

try {
  await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });
  await mount(true);
  await page.evaluate(() => window.__hpTest.setMode('plan'));
  assert.equal(await wallLength(), '4.80 m');
  await page.evaluate(async () => {
    await window.__hpTest.setMode('decor');
    window.__card._editorRuntime.properties.select('rect', 'rect');
  });
  const width = page.locator('houseplan-card [data-hp="properties-panel"] [data-property="w"] input');
  assert.equal(Number(await width.inputValue()), 300);
  await width.fill('120');
  await width.press('Enter');
  await page.evaluate(() => window.__hpTest.settled());
  assert.equal(await page.evaluate(() => window.writes.some(m => m.type === 'houseplan/config/set')), false,
    'editing the coordinate field must not write before explicit Save');
  await page.locator('houseplan-card [data-action="properties-save"]').click();
  await page.waitForFunction(() => window.writes.some(m => m.type === 'houseplan/config/set'));
  const write = await page.evaluate(() => window.writes.find(m => m.type === 'houseplan/config/set'));
  assert.equal(write.coordinate_api, 1);
  assert.equal(write.config.spaces[0].coordinate_version, 1);
  assert.equal(write.config.spaces[0].decor[0].w * 240, 120);
  console.log('v1: 4.80 m in View and Plan, 300 cm in Background, 120 cm sent');

  await mount(false);
  const modes = [];
  for (const mode of ['plan', 'devices', 'decor']) {
    const button = page.locator(`houseplan-card [data-hp="mode-tab"][data-mode="${mode}"]:visible`).first();
    if (await button.isVisible() && await button.isEnabled()) {
      await button.click();
      await page.evaluate(() => window.__hpTest.settled());
    }
    modes.push(await page.evaluate(() => window.__card._mode));
  }
  await page.waitForFunction(() => !!window.__card.renderRoot.querySelector('[data-hp="coordinate-update-notice"]'));
  assert.match(await notice.textContent(), /Update the House Plan integration/);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+Shift+z');
  assert.deepEqual({ modes, ...await directWrites() }, {
    modes: ['view', 'view', 'view'], canEdit: false, requests: [], refused: 12,
  }, 'Legacy HA must allow viewing only, even when can_write is true');
  assert.equal(await page.evaluate(async () => {
    await window.__card.planHost.deviceServices.call('light', 'toggle', { entity_id: 'light.ceiling' });
    return window.__serviceCalls.at(-1)?.[1];
  }), 'toggle');

  const missingCell = fixture(false);
  delete missingCell.spaces[0].cell_cm;
  await mount(false, { response: responseFor(false, missingCell) });
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });

  const mixed = fixture(true);
  mixed.spaces.push({ ...fixture(false).spaces[0], id: 'legacy' });
  await mount(true, { response: responseFor(true, mixed) });
  assert.match(await notice.textContent(), /contains incompatible coordinates/);
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });

  await mount(true, { response: responseFor(true, fixture(true), false) });
  assert.equal(await notice.count(), 0);
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });

  // Preserve a previously accepted snapshot, then suspend the next card's live read.
  await mount(true);
  await mount(false, { hold: true });
  await page.waitForFunction(() => window.__card._serverCfg?.spaces[0]?.id === 'sample1');
  assert.equal(await page.evaluate(() => window.__card._loadOk), false);
  await page.evaluate(async () => {
    const card = window.__card;
    card._pendingNavMode = 'plan';
    await card._requestMode('decor');
  });
  assert.equal(await page.evaluate(() => window.__card._mode), 'view');
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });
  await page.evaluate(() => window.fixtureHa.releaseRead());
  await settleView();
  assert.equal(await page.evaluate(() => window.__card._pendingNavMode), null);

  // #1861: cold card starts from an older accepted raw snapshot. The
  // server reply uses the canonical representation, without a write from View.
  await mount(false);
  assert.equal(await page.evaluate(() => window.__card._serverCfg.spaces[0].decor[0].width), 2.5);
  await mount(true, { hold: true });
  await page.waitForFunction(() => window.__card._serverCfg?.spaces[0]?.decor[0]?.width === 2.5);
  assert.equal(await page.evaluate(() => window.__card._loadOk), false);
  assert.deepEqual(await scalarPaint(), [3, 'none', false, { glow: true }]);
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });
  await page.evaluate(() => window.fixtureHa.releaseRead());
  await settleView();
  assert.equal(await page.evaluate(() => Object.hasOwn(window.__card._serverCfg.spaces[0].decor[0], 'width')), false);
  assert.deepEqual(await page.evaluate(() => window.writes), []);

  await mount(true);
  await page.evaluate(() => window.__hpTest.setMode('decor'));
  await queueWidth(121);
  await page.evaluate(next => {
    window.fixtureHa.pauseRead();
    window.fixtureHa.reconnect(next);
  }, responseFor(true));
  assert.equal(await page.evaluate(() => window.__card._mode), 'decor');
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });
  await page.evaluate(() => window.fixtureHa.releaseRead());
  await page.waitForFunction(() => window.writes.some(m => m.type === 'houseplan/config/set'));
  assert.equal(await page.evaluate(() => window.__card._mode), 'decor');
  assert.equal(await page.evaluate(() => window.writes[0].config.spaces[0].decor[0].w * 240), 121);

  await mount(true);
  await page.evaluate(() => window.__hpTest.setMode('decor'));
  await queueWidth(122);
  await page.evaluate(next => window.fixtureHa.reconnect(next), responseFor(false));
  await settleView();
  assert.match(await notice.textContent(), /Update the House Plan integration/);
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });
  await page.evaluate(next => window.fixtureHa.reconnect(next), responseFor(true));
  await page.waitForFunction(() => window.__card._canEdit);
  assert.equal(await notice.count(), 0);
  assert.deepEqual(await page.evaluate(() => window.writes), []);
  await page.evaluate(() => window.__hpTest.setMode('plan'));
  assert.equal(await wallLength(), '4.80 m');

  await mount(true);
  await page.evaluate(() => window.__hpTest.setMode('decor'));
  await queueWidth(123);
  await page.evaluate(next => {
    window.fixtureHa.failReads(4);
    window.fixtureHa.reconnect(next);
  }, responseFor(true));
  const leave = page.getByRole('button', { name: 'Close editor (back to view)' });
  await leave.waitFor({ timeout: 5000 });
  assert.equal(await leave.isEnabled(), true);
  await settleView();
  const failures = await page.evaluate(() => window.fixtureHa.failures);
  assert.equal(failures.length, 4);
  failures.slice(1).forEach((time, index) => {
    assert.ok(time - failures[index] >= [950, 1950, 3950][index], 'recheck backs off before retrying');
  });
  assert.equal(await page.evaluate(() => window.__card._serverCfg.spaces[0].decor[0].w * 240), 300);
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });
  await page.evaluate(() => window.fixtureHa.releaseRead());
  await page.waitForFunction(() => window.__card._canEdit);
  assert.deepEqual(await page.evaluate(() => window.writes), []);

  await page.evaluate(() => window.__hpTest.setMode('decor'));
  await page.evaluate(next => {
    window.fixtureHa.pauseRead();
    window.fixtureHa.reconnect(next);
  }, responseFor(true));
  await leave.click();
  await settleView();
  assert.deepEqual(await directWrites(), { canEdit: false, requests: [], refused: 12 });
  await page.evaluate(() => window.fixtureHa.releaseRead());
  await page.waitForFunction(() => window.__card._canEdit);

  assert.equal(await reportPageErrors(), false);
  console.log('legacy, mixed, reader and cached plans are read-only; compatible reconnect preserves queued edits');
} finally {
  await browser.close();
}
