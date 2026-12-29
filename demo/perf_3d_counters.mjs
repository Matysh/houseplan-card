// Счётчики производительности 3D. Числа не зависят от видеокарты и стенда:
// сколько кадров, команд отрисовки, компиляций, обращений к DOM делает сценарий.
// Запуск после `npm run bundle:sync`:  node demo/perf_3d_counters.mjs
// HP_CHROME=/path/to/chrome — свой браузер вместо Playwright Chromium.
// Скрипт читает приватные поля карточки (_plan3dHost, _spatial); после переименований поправить.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { launchColdView } from './serve.mjs';
import { makeLargeHouseFixture } from './fixtures/large-house.mjs';
import { addPerf3dFurniture } from './fixtures/perf-3d-furniture.mjs';
import { testSurfaceReady } from './helpers/test-surface-ready.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ringProof = process.env.HP_1686_RING_VIDEO;
const viewport = ringProof ? { width: 520, height: 440 } : { width: 1280, height: 800 };
// «Обычный дом»: 2 этажа по 12 комнат и 60 устройств, 52 предмета мебели на этаж.
const fixture = makeLargeHouseFixture(ringProof ? { floors: 2, roomsPerFloor: 1, devices: 7,
  openings: 0, partitions: 0, columns: 0, decor: 0, stairs: 0 }
  : { floors: 2, roomsPerFloor: 12, devices: 120, openings: 60, partitions: 20, columns: 8, decor: 120, stairs: 2 });
if (!ringProof) addPerf3dFurniture(fixture);
fixture.config.settings = { ...fixture.config.settings, volumetric_view: true };
const first = fixture.config.spaces[0].id, second = fixture.config.spaces[1].id;
const onFirst = id => fixture.layout[fixture.entities[id]?.device_id]?.s === first;
const sensor = Object.keys(fixture.states).find(id => id.startsWith('sensor.') && onFirst(id));
const sensorMarker = fixture.entities[sensor].device_id;
fixture.config.markers.push({ id: sensorMarker, binding: `device:${sensorMarker}`, display: 'value' });
const ripple = Object.keys(fixture.states).find(id => id.startsWith('binary_sensor.') && (ringProof || onFirst(id)));
fixture.states[ripple] = { ...fixture.states[ripple], state: 'off', attributes: { ...fixture.states[ripple].attributes, device_class: 'occupancy' } };
fixture.config.markers.push({ id: fixture.entities[ripple].device_id, binding: `device:${fixture.entities[ripple].device_id}`, display: 'icon_ripple' });

const INIT = () => {
  const c = {}; const times = []; const bump = (n, by = 1) => { c[n] = (c[n] ?? 0) + by; };
  const GL = WebGL2RenderingContext.prototype;
  for (const name of ['drawArrays', 'drawElements']) { const o = GL[name]; GL[name] = function (...a) { bump('draw'); return o.apply(this, a); }; }
  { const o = GL.linkProgram; GL.linkProgram = function (...a) { bump('link'); return o.apply(this, a); }; }
  const C2D = CanvasRenderingContext2D.prototype;
  { const o = C2D.getImageData; C2D.getImageData = function (...a) {
    if (this === window.__hp3dMask) bump('maskPixels', (a[2] | 0) * (a[3] | 0));
    return o.apply(this, a);
  }; }
  { const o = C2D.drawImage; C2D.drawImage = function (...a) {
    if (window.__hp3dSource && a[0] === window.__hp3dSource) { bump('frames'); times.push(performance.now()); }
    return o.apply(this, a);
  }; }
  const gcs = window.getComputedStyle; window.getComputedStyle = function (...a) { if (window.__inSync) bump('getComputedStyle'); return gcs.apply(this, a); };
  { const o = Element.prototype.getBoundingClientRect; Element.prototype.getBoundingClientRect = function () { if (window.__inSync) bump('getBoundingClientRect'); return o.call(this); }; }
  { const o = CSSStyleDeclaration.prototype.setProperty; CSSStyleDeclaration.prototype.setProperty = function (...a) { bump('setProperty'); return o.apply(this, a); }; }
  window.__c = { take() { const s = { ...c, times: times.splice(0) }; for (const k of Object.keys(c)) delete c[k]; return s; } };
};

const { page, browser } = await launchColdView(viewport, 1, [],
  { ...(process.env.HP_CHROME ? { launchOptions: { executablePath: process.env.HP_CHROME } } : {}),
    ...(ringProof ? { recordVideo: { dir: resolve(ringProof, '..'), size: viewport } } : {}),
    createPage: async context => { const p = await context.newPage(); await p.addInitScript(INIT); return p; } },
  resolve(ROOT, 'demo/srv'), ROOT);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const styleMs = async () => (await cdp.send('Performance.getMetrics')).metrics.find(m => m.name === 'RecalcStyleDuration').value * 1000;
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.addScriptTag({ content: `window.__hpSurfaceReady=${testSurfaceReady.toString()};` });

await page.evaluate(async ({ fixture, first, recording }) => {
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const until = async (ok, label, timeout = 120000) => { const t = performance.now(); while (!ok()) { if (performance.now() - t > timeout) throw Error('timeout: ' + label); await frame(); } };
  window.__card?.remove(); localStorage.clear();
  localStorage.setItem('houseplan_card_view_v1', JSON.stringify(Object.fromEntries(fixture.config.spaces.map(s => [s.id, 'iso']))));
  const card = document.createElement('houseplan-card');
  card.setConfig({ type: 'custom:houseplan-card', title: 'perf', default_floor: first, icon_size: 3.4 });
  const base = {
    language: 'en', locale: { language: 'en' }, user: { id: 'perf', name: 'Perf', is_admin: true },
    devices: fixture.devices, entities: fixture.entities, areas: fixture.areas, config: { unit_system: { length: 'km' } },
    connection: { subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {} },
    localize: () => null, formatEntityState: s => s.state, callService: async () => {},
    callWS: async m => m.type === 'houseplan/config/get' ? { config: structuredClone(fixture.config), rev: 1, can_write: true }
      : m.type === 'houseplan/layout/get' ? { layout: structuredClone(fixture.layout), rev: 1 }
      : m.type === 'config/device_registry/list' ? Object.values(fixture.devices)
      : m.type === 'config/entity_registry/list' ? Object.values(fixture.entities)
      : m.type === 'config_entries/get' ? [{ entry_id: 'perf_entry', domain: 'houseplan_perf', title: 'Synthetic fixture' }]
      : m.type === 'manifest/list' ? [{ domain: 'houseplan_perf', name: 'Performance' }] : { ok: true },
  };
  let states = { ...fixture.states };
  document.getElementById('host').replaceChildren(card);
  card.hass = { ...base, states };
  const host = () => card._plan3dHost;
  const ready = async () => {
    await until(() => window.__hpSurfaceReady(card) && !card._floorSwitch && !card._cameraTransition?.state
      && host()?.canvas?.hasAttribute('data-hp-plan-3d-ready') && host().viewport.painted === host().viewport.frame, '3D ready');
    window.__hp3dSource = host().viewport.output.renderer.domElement;
    window.__hp3dMask = host().world.light.floorMaskContext;
    if (!card._spatial.__wrapped) { const sync = card._spatial.sync; card._spatial.__wrapped = true;
      card._spatial.sync = function (...a) { window.__inSync = true; try { return sync.apply(this, a); } finally { window.__inSync = false; } }; }
    await frame();
  };
  const settle = async (ms = 400) => { await card.updateComplete; await new Promise(r => setTimeout(r, ms));
    await until(() => !host().light.blends.size, 'fade'); await ready(); };
  const set = async patch => { states = { ...states };
    for (const [id, state] of Object.entries(patch)) states[id] = { ...states[id], state };
    card.hass = { ...base, states }; await card.updateComplete; };
  const lamps = Object.keys(states).filter(id => id.startsWith('light.') && fixture.layout[fixture.entities[id]?.device_id]?.s === first);
  const lampsOn = n => Object.fromEntries(lamps.map((id, i) => [id, i < n ? 'on' : 'off']));
  window.__t = { card, host, frame, ready, settle, set, lamps, lampsOn, states: () => states };
  await ready(); await new Promise(r => setTimeout(r, recording ? 350 : 4000)); await ready();
}, { fixture, first: ringProof ? second : first, recording: !!ringProof });

const rows = [];
const row = (name, now, target) => { rows.push({ 'счётчик': name, 'сейчас': now, 'цель': target }); };
const run = (body, arg) => page.evaluate(body, arg);
const addressedOnly = process.argv.includes('--addressed-only');

try {
if (ringProof) {
  const record = await run(async id => {
    const { card, host, set, frame } = window.__t;
    await set({ [id]: 'on' });
    const limit = performance.now() + 4000;
    while (!host().captions.animated(performance.now()) && performance.now() < limit) await frame();
    if (!host().captions.animated(performance.now())) throw Error('3D activity ring is not active');
    const marker = card.renderRoot.querySelector('.dev .device-pulse:not(.short)');
    if (!marker) throw Error('No continuous activity in view');
    // Let asset delivery and the state-change paint complete; this window
    // measures the steady ring, not an independent render coinciding with it.
    await new Promise(r => setTimeout(r, 1400));
    await host().canvas.ownerDocument.fonts.ready;
    window.__c.take();
    await new Promise(r => setTimeout(r, 4100));
    const { frames, times } = window.__c.take();
    return { frames, intervals: times.slice(1).map((time, i) => +(time - times[i]).toFixed(2)) };
  }, ripple);
  const video = page.video();
  await page.context().close();
  await video.saveAs(resolve(ringProof));
  console.log(JSON.stringify(record));
} else {

// 1. Состав кадра.
if (!addressedOnly) {
const scene = await run(async () => { const { host, frame } = window.__t; window.__c.take();
  const world = host().world, groups = [world.furniture, world.furnitureBatches?.group].filter(Boolean);
  const render = [], restore = [];
  for (const group of groups) group.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { onBeforeRender, onAfterRender } = mesh;
    let start = 0;
    mesh.onBeforeRender = function (...args) {
      onBeforeRender.apply(this, args);
      start = args[0].info.render.calls;
    };
    mesh.onAfterRender = function (...args) {
      render.push(args[0].info.render.calls - start);
      onAfterRender.apply(this, args);
    };
    restore.push(() => Object.assign(mesh, { onBeforeRender, onAfterRender }));
  });
  host().viewport.present({ ...host().frame }, true); await frame(); const c = window.__c.take();
  for (const reset of restore) reset();
  const items = new Set(host().world.furniture.children.map(m => m.name.split(':')[1])).size;
  return { draws: c.draw, furnitureDraws: render.reduce((total, count) => total + count, 0), items }; });
row('команд отрисовки на кадр', scene.draws, '—');
row('команд на предмет мебели', +(scene.furnitureDraws / scene.items).toFixed(1), '≤ 2');
}

// 2. Пустое обновление и тик числового датчика.
// Небо меняется с каждой минутой часов: первое обновление после её смены законно
// рисует кадр. Счёт начинается в начале минуты, после обновления, которое её учло.
await run(async () => { const { card, ready } = window.__t;
  const left = 60000 - Date.now() % 60000;
  if (left < 15000) await new Promise(r => setTimeout(r, left + 50));
  card.requestUpdate(); await card.updateComplete; await ready(); });
const empty = await run(async () => { const { card, frame } = window.__t; window.__c.take();
  card.requestUpdate(); await card.updateComplete; await frame(); await frame(); return window.__c.take(); });
row('пустое обновление: кадров / getComputedStyle / getBoundingClientRect', `${empty.frames ?? 0} / ${empty.getComputedStyle ?? 0} / ${empty.getBoundingClientRect ?? 0}`, '0 / 0 / 0');
const tick = await run(async ({id, device}) => { const { card, set, frame, host, states } = window.__t;
  const label = () => card.renderRoot.querySelector(`.dev[data-id="${CSS.escape(device)}"] .valtext`)?.textContent?.trim();
  const texture = () => host().world.contactTexture?.id; const before = texture(); window.__c.take();
  const oldLabel = label();
  await set({ [id]: String(Math.round((Number(states()[id].state) + .1) * 10) / 10) }); await frame(); await frame();
  return { ...window.__c.take(), oldLabel, newLabel: label(), contactRebuilt: texture() !== before }; },
  { id: sensor, device: sensorMarker });
row('тик датчика: кадров / getComputedStyle / getBoundingClientRect', `${tick.frames ?? 0} / ${tick.getComputedStyle ?? 0} / ${tick.getBoundingClientRect ?? 0}`, '1 / ≤ 10 / ≤ 10');
row('тик датчика: текстура контактных теней перерисована', tick.contactRebuilt, false);

if (addressedOnly) {
  assert.ok(tick.oldLabel && tick.newLabel && tick.oldLabel !== tick.newLabel, 'the sensor must actually change its authored value face');
  assert.deepEqual([empty.frames ?? 0, empty.getComputedStyle ?? 0, empty.getBoundingClientRect ?? 0], [0, 0, 0]);
  assert.equal(tick.frames, 1, JSON.stringify(tick));
  assert.ok((tick.getComputedStyle ?? 0) <= 10 && (tick.getBoundingClientRect ?? 0) <= 10, JSON.stringify(tick));
  assert.equal(tick.contactRebuilt, false);
  const idleAfterTick = await run(async () => {
    const { card, frame } = window.__t;
    window.__c.take();
    card.requestUpdate(); await card.updateComplete; await frame(); await frame();
    const counts = window.__c.take();
    return [counts.frames ?? 0, counts.getComputedStyle ?? 0, counts.getBoundingClientRect ?? 0];
  });
  const glyph = await run(async () => {
    const { card, host, frame } = window.__t;
    const children = [...card.renderRoot.querySelectorAll('.dev[data-hp-3d-native] .device-core ha-icon')];
    const icons = new Map();
    for (const icon of children) {
      const id = icon.closest('.dev').dataset.id;
      const path = icon.shadowRoot?.querySelector('path[d]');
      const ink = () => host().markers.find(marker => marker.id === id)?.faces[0]?.glyph?.paths[0]?.d;
      if (path && ink() === path.getAttribute('d')) icons.set(id, { path, ink });
      if (icons.size === 2) break;
    }
    if (icons.size !== 2) throw Error('Expected two distinct markers with native SVG ink');
    const [first, second] = icons.values();
    const paths = [first, second];
    const before = paths.map(({ ink }) => ink());
    window.__c.take();
    // Let two iconset changes reach MutationObserver in separate microtask
    // batches before the browser paints. No hass or Lit tick is needed.
    const after = ['M2 2H22V22H2Z', 'M4 4H20V20H4Z'];
    first.path.setAttribute('d', after[0]);
    await new Promise(resolve => queueMicrotask(() => queueMicrotask(resolve)));
    second.path.setAttribute('d', after[1]);
    const deadline = performance.now() + 3000;
    while (paths.some(({ ink }, i) => ink() !== after[i]) && performance.now() < deadline) await frame();
    await frame();
    const changed = window.__c.take();
    for (let i = 0; i < 3; i++) await frame();
    return { before, after, actual: paths.map(({ ink }) => ink()), changed, idle: window.__c.take().frames ?? 0 };
  });
  assert.ok(glyph.before.every((value, i) => value !== glyph.after[i]), 'both SVG paths must change');
  assert.deepEqual(glyph.actual, glyph.after);
  assert.equal(glyph.changed.frames, 1, 'glyph changes before a paint must share a frame');
  assert.equal(glyph.idle, 0);
  const freshness = await run(async () => {
    const { card, host, frame } = window.__t;
    const device = [...card.renderRoot.querySelectorAll('.dev[data-hp-3d-native]')]
      .find(node => node.querySelector('.device-core ha-icon'));
    const icon = device.querySelector('.device-core ha-icon');
    const id = device.dataset.id;
    const color = () => host().markers.find(marker => marker.id === id)?.faces[0]?.foreground;
    const hasNativeMarker = () => host().markers.some(marker => marker.id === id);
    const documentStyle = card.ownerDocument.documentElement.style;
    const themeProperty = '--primary-text-color';
    const previousThemeColor = documentStyle.getPropertyValue(themeProperty);
    const previousPriority = documentStyle.getPropertyPriority(themeProperty);
    const expectedColor = 'rgb(23, 149, 211)';
    const flush = async () => { await frame(); await frame(); await frame(); };
    const update = async () => { card.requestUpdate(); await card.updateComplete; await flush(); };
    // The pinned Chromium uses the default light-dark() icon colors. Model
    // an HA theme/card style that explicitly consumes the inherited variable.
    icon.style.setProperty('color', `var(${themeProperty})`, 'important');
    await update();
    const initialColor = color(), initialDom = getComputedStyle(icon).color;
    window.__c.take();
    documentStyle.setProperty(themeProperty, expectedColor);
    await flush();
    const themeUpdate = { dom: getComputedStyle(icon).color, native: color(), ...window.__c.take() };
    await flush();
    const afterThemeIdle = window.__c.take().frames ?? 0;
    if (previousThemeColor) documentStyle.setProperty(themeProperty, previousThemeColor, previousPriority);
    else documentStyle.removeProperty(themeProperty);
    await flush();
    const restoredColor = color();
    const raised = device.getAttribute('data-hp-3d-device');
    device.removeAttribute('data-hp-3d-device');
    await update();
    const demoted = { marker: hasNativeMarker(), ink: device.hasAttribute('data-hp-3d-native'),
      outline: device.hasAttribute('data-hp-3d-native-outline') };
    device.setAttribute('data-hp-3d-device', raised);
    await update();
    const promoted = { sameElement: card.renderRoot.querySelector(`.dev[data-id="${CSS.escape(id)}"]`) === device,
      marker: hasNativeMarker(), ink: device.hasAttribute('data-hp-3d-native') };
    return { initialColor, initialDom, expectedColor, themeUpdate, restoredColor, afterThemeIdle, demoted, promoted };
  });
  console.log('3D live theme and marker eligibility:', JSON.stringify(freshness));
  assert.equal(freshness.initialColor, freshness.initialDom);
  assert.notEqual(freshness.initialColor, freshness.expectedColor);
  assert.equal(freshness.themeUpdate.dom, freshness.expectedColor, 'fixture must change inherited icon ink');
  assert.deepEqual({ native: freshness.themeUpdate.native, frames: freshness.themeUpdate.frames, idle: freshness.afterThemeIdle,
    restored: freshness.restoredColor }, { native: freshness.expectedColor, frames: 1, idle: 0, restored: freshness.initialColor },
  'an inherited theme change must repaint once without a new HA tick');
  assert.deepEqual(freshness.demoted, { marker: false, ink: false, outline: false });
  assert.deepEqual(freshness.promoted, { sameElement: true, marker: true, ink: true });
  assert.deepEqual(idleAfterTick, [0, 0, 0], 'another empty update after a live tick should remain idle');
  console.table(rows);
} else {
// 3. Движение камеры: записи стилей и пересчёт стилей при CPU ×4, щипок.
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
const style0 = await styleMs();
const orbit = await run(async () => { const { host, frame } = window.__t; window.__c.take();
  for (let i = 0; i < 20; i++) { host().navigate('orbit', 6, 2); await frame(); }
  return window.__c.take(); });
const style1 = await styleMs();
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
row('орбита: записей стилей на кадр', Math.round((orbit.setProperty ?? 0) / 20), '≈ 0 (только видимое в DOM)');
row('орбита: пересчёт стилей на кадр при CPU ×4, мс', Math.round((style1 - style0) / 20), '≤ 15');
const pinch = await run(async () => { const { card, host, frame, settle } = window.__t;
  host().releaseOrbit?.(performance.now()); await settle(600);
  const stage = card.renderRoot.querySelector('.stage'), r = stage.getBoundingClientRect();
  const at = (id, x, y, type) => stage.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 31,
    button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, bubbles: true, composed: true, cancelable: true }));
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  at(31, cx - 60, cy, 'pointerdown'); at(32, cx + 60, cy, 'pointerdown'); await frame(); window.__c.take();
  for (let i = 1; i <= 10; i++) { at(31, cx - 60 - i * 4, cy + i * 2, 'pointermove'); at(32, cx + 60 + i * 4, cy + i * 2, 'pointermove'); await frame(); }
  const c = window.__c.take(); at(31, cx - 100, cy + 20, 'pointerup'); at(32, cx + 100, cy + 20, 'pointerup'); await settle(600);
  return c; });
row('щипок: кадров на кадр жеста', +((pinch.frames ?? 0) / 10).toFixed(1), '≤ 1');

// 4. Выбор по клику.
const pick = await run(async () => { const { host } = window.__t; const b = host().canvas.getBoundingClientRect(); const links = [];
  for (let i = 0; i < 3; i++) { window.__c.take(); host().pick(b.left + b.width * (.4 + i * .1), b.top + b.height * .5); links.push(window.__c.take().link ?? 0); }
  return links; });
row('выбор по клику: линковок на 2-й и 3-й вызов', pick.slice(1).join(' / '), '0 / 0');

// 5. Свет.
const light = await run(async () => { const { set, settle, lampsOn } = window.__t; const take = async n => { window.__c.take(); await set(lampsOn(n)); await settle(); return window.__c.take(); };
  await take(0); await take(1); await take(0); const again = await take(1); await take(5);
  const sixthOn = await take(6), sixthOff = await take(5);
  return { again: again.link ?? 0, on: sixthOn.maskPixels ?? 0, off: sixthOff.maskPixels ?? 0 }; });
row('повторное включение первой лампы: линковок', light.again, 0);
row('6-я лампа при 5 включённых: пикселей масок прочитано, тыс.', Math.round(light.on / 1000), '≈ 262 (одна маска)');
row('выключение 6-й лампы: пикселей масок прочитано, тыс.', Math.round(light.off / 1000), '≈ 0');

// 6. Кольцо активности в покое.
const ring = await run(async id => { const { set, settle } = window.__t; await set({ [id]: 'on' }); await new Promise(r => setTimeout(r, 800));
  window.__c.take(); await new Promise(r => setTimeout(r, 3000)); const { frames = 0, times } = window.__c.take();
  await set({ [id]: 'off' }); await settle(800); window.__c.take(); await new Promise(r => setTimeout(r, 2000));
  return { frames, smallestGap: times.slice(1).reduce((min, start, i) => Math.min(min, start - times[i]), Infinity),
    idle: window.__c.take().frames ?? 0 }; }, ripple);
row('покой без кольца: кадров за 2 с', ring.idle, 0);
row('покой с кольцом: кадров за 3 с', ring.frames, '≤ 60 (на программном GPU исходное число занижено)');
row('покой с кольцом: минимальный интервал, мс', Number.isFinite(ring.smallestGap) ? +ring.smallestGap.toFixed(1) : null, '≥ 50');

// 7. Смена этажа туда и обратно.
const floors = await run(async ({ first, second }) => { const { card, ready } = window.__t; const links = [];
  for (const id of [second, first, second, first]) { window.__c.take(); card._pickSpace(id); await card.updateComplete; await ready();
    await new Promise(r => setTimeout(r, 1500)); await ready(); links.push(window.__c.take().link ?? 0); }
  return links; }, { first, second });
row('смена этажа: линковок (туда / обратно / туда / обратно)', floors.join(' / '), '— / 0 / 0 / 0');

console.table(rows);
console.log(JSON.stringify({ rows }));
}
}
} finally {
  await browser.close();
}
