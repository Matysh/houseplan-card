import {installScenePaintProbe} from './helpers/scene-paint-probe.mjs';
// docs/FILTERING.md: скрытие — явная галка. Конфиг материализуется сеятелем
// (filter_seeded), галка в диалоге у всех устройств, «Показать скрытые» —
// локальный показ (#919), скрытые активные устройства рисуются как обычные.
import { launch, checkAll, finish } from './serve.mjs';
const { page, browser } = await launch();
page.on('console', message => {
  if (message.text().startsWith('auto-grid ')) console.log(message.text());
});
await installScenePaintProbe(page);
const out = {};

// --- сеятель материализует конфиг при загрузке ---------------------------
out.configSeeded = await page.evaluate(async () => {
  const c = window.__card;
  const t0 = Date.now();
  while (!c._serverCfg?.settings?.filter_seeded && Date.now() - t0 < 3000) {
    await new Promise((r) => setTimeout(r, 60));
  }
  return c._serverCfg?.settings?.filter_seeded === true;
});

// --- галка прячет, счётчик не считает, призрак только в редакторе --------
Object.assign(out, await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const visibleIds = () => [...sr().querySelectorAll('.dev')].length;
  const before = visibleIds();

  const d = c._devices.find((x) => x.space === 'f1' && x.bindingKind === 'device');
  c._serverCfg.markers = c._serverCfg.markers || [];
  c._serverCfg.markers.push({ id: d.id, binding: 'device:' + d.bindingRef, hidden: true });
  c._cfgEpoch++; c._regSignature = '';
  c._maybeRebuildDevices(); c.requestUpdate(); await window.__hpTest.settled();

  o.hiddenNotRendered = visibleIds() === before - 1;
  const built = c._devices.find((x) => x.id === d.id);
  o.stillBuilt = !!built && built.hidden === true;
  // #647 removed the header counter; the same rule is now asserted on the
  // device list the counter used to read (hidden markers are not counted).
  o.countExcludesHidden = c._devices.filter((x) => x.space === 'f1' && !x.hidden).length
    === c._devices.filter((x) => x.space === 'f1').length - 1;

  // #1081 leaves the single local reveal choice in the real card header.
  o.noGhostsInView = !sr().querySelector('.dev.ghost');
  await window.__hpTest.setMode('devices');
  while (c._modeTransitionBusy || c._cameraTransition.active) await new Promise(resolve => requestAnimationFrame(resolve));
  const ghostToggle = sr().querySelector('button[data-hp="hidden-devices"]');
  o.headerEyeTogglePresent = !!ghostToggle && ghostToggle.getBoundingClientRect().width > 0
    && ghostToggle.getAttribute('aria-pressed') === 'false';
  ghostToggle?.click(); await window.__hpTest.settled();
  o.headerEyeTogglePressed = sr().querySelector('button[data-hp="hidden-devices"]')?.getAttribute('aria-pressed') === 'true';
  const g = sr().querySelector(`.dev[data-id="${d.id}"]`);
  o.revealedInEditor = !!g && !g.classList.contains('ghost');
  o.revealedKeepsIcon = !!g?.querySelector('ha-icon');
  const ghostShell = g?.querySelector('.device-shell-frame');
  o.revealedHasOrdinaryBorder = !!ghostShell && !getComputedStyle(ghostShell).borderStyle.includes('dashed');
  // тумблер локальный: конфиг не трогается
  o.toggleIsLocal = c._serverCfg.settings.show_all === undefined;

  // --- авто-устройство тоже можно полностью удалить с плана --------------
  const ghost = c._devices.find((x) => x.id === d.id);
  c._openMarkerDialog(ghost); await window.__hpTest.settled();
  o.checkboxOn = c._markerDialog?.hideFromPlan === true;
  o.deleteForAuto = !!sr().querySelector('hp-dialog .btn.danger');
  // снимаем галку и сохраняем — маркер остаётся с hidden:false (анти-повтор)
  c._markerDialog = { ...c._markerDialog, hideFromPlan: false };
  await c._saveMarker(); await window.__hpTest.settled();
  const m = (c._serverCfg.markers || []).find((x) => x.binding === 'device:' + d.bindingRef);
  o.untickKeepsMarker = !!m && m.hidden === false;
  const back = c._devices.find((x) => x.id === d.id) || c._devices.find((x) => x.bindingRef === d.bindingRef);
  o.deviceVisibleAgain = !!back && !back.hidden;

  // --- у виртуального кнопка «Удалить» есть; удаляется только выбранный ---
  c._openMarkerDialog(); await window.__hpTest.settled();
  c._markerDialog = { ...c._markerDialog, name: 'delete-one-a', binding: 'virtual' };
  await c._saveMarker(); await window.__hpTest.settled();
  await new Promise((resolve) => setTimeout(resolve, 2));
  c._openMarkerDialog(); await window.__hpTest.settled();
  c._markerDialog = { ...c._markerDialog, name: 'delete-one-b', binding: 'virtual' };
  await c._saveMarker(); await window.__hpTest.settled();
  const virtualA = c._devices.find((x) => x.virtual && x.name === 'delete-one-a');
  const virtualB = c._devices.find((x) => x.virtual && x.name === 'delete-one-b');
  c._openMarkerDialog(virtualA); await window.__hpTest.settled();
  o.deleteForVirtual = !!sr().querySelector('hp-dialog .btn.danger');
  const savedConfirmDanger = c._confirmDanger;
  c._confirmDanger = async () => true;
  await c._deleteMarker(); await window.__hpTest.settled();
  c._confirmDanger = savedConfirmDanger;
  o.deleteOnlySelectedVirtual = !!virtualA && !!virtualB
    && !(c._serverCfg.markers || []).some((m) => m.id === virtualA.id)
    && (c._serverCfg.markers || []).some((m) => m.id === virtualB.id);

  // A re-added HA binding replaces its tombstone and receives a fresh layout
  // position instead of inheriting the deleted marker's last coordinates.
  const readd = c._devices.find((x) => x.bindingKind === 'device' && !x.hidden);
  const oldPos = { s: readd.space, x: 0.913, y: 0.917 };
  c._layout = { ...c._layout, [readd.id]: oldPos };
  c._openMarkerDialog(readd); await window.__hpTest.settled();
  c._confirmDanger = async () => true;
  await c._deleteMarker(); await window.__hpTest.settled();
  c._confirmDanger = savedConfirmDanger;
  c._openMarkerDialog(); await window.__hpTest.settled();
  c._markerDialog = {
    ...c._markerDialog,
    bindingMode: 'ha',
    binding: `device:${readd.bindingRef}`,
    name: readd.name,
  };
  await c._saveMarker(); await window.__hpTest.settled();
  const rebound = (c._serverCfg.markers || [])
    .filter((m) => m.binding === `device:${readd.bindingRef}`);
  const fresh = c._layout[readd.id];
  o.readdReplacesTombstone = rebound.length === 1 && rebound[0].removed !== true;
  o.readdUsesFreshPosition = !!fresh
    && (Math.abs(fresh.x - oldPos.x) > 1e-6 || Math.abs(fresh.y - oldPos.y) > 1e-6);

  c._markerDialog = null; await window.__hpTest.setMode('view');
  return o;
}));

// --- Revealed scalar source keeps its live value --------------------------
Object.assign(out, await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  // датчик с числом + display:value, скрыт
  c.hass = { ...c.hass, states: { ...c.hass.states,
    'sensor.power_meter': { state: '42', attributes: { unit_of_measurement: 'kW' } } } };
  c._serverCfg.markers = c._serverCfg.markers || [];
  c._serverCfg.markers.push({ id: 'pm', binding: 'entity:sensor.power_meter',
    display: 'value', hidden: true, space: 'f1' });
  c._cfgEpoch++; c._regSignature = '';
  c._maybeRebuildDevices();
  await window.__hpTest.setMode('devices'); c._showHidden = true;
  c.requestUpdate(); await window.__hpTest.settled();
  const scalar = sr().querySelector('.dev[data-id="pm"]');
  o.revealedScalarIsOrdinary = !!scalar && !scalar.classList.contains('ghost');
  o.revealedScalarShowsValue = !!scalar && scalar.textContent.includes('42');
  await window.__hpTest.setMode('view'); c._showHidden = false;
  return o;
}));

// --- Legacy ripple → icon+activity; revealed face uses ordinary presentation
Object.assign(out, await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const lamp = c._devices.find((x) => x.space === 'f1' && x.bindingKind === 'device' && !x.hidden);
  c._serverCfg.markers = c._serverCfg.markers || [];
  c._serverCfg.markers = c._serverCfg.markers.filter((m) => m.id !== lamp.id);
  c._serverCfg.markers.push({ id: lamp.id, binding: 'device:' + lamp.bindingRef,
    display: 'ripple', hidden: true });
  c._cfgEpoch++; c._regSignature = '';
  c._maybeRebuildDevices();
  await window.__hpTest.setMode('devices'); c._showHidden = true;
  c.requestUpdate(); await window.__hpTest.settled();
  const face = sr().querySelector(`.dev[data-id="${lamp.id}"]`);
  o.rippleRevealHasIcon = !!face?.querySelector('ha-icon');
  o.rippleRevealNotGhost = !!face && !face.classList.contains('ghost');
  o.rippleRevealNotNoicon = !!face && !face.classList.contains('noicon');
  c._serverCfg.markers = c._serverCfg.markers.filter((m) => m.id !== lamp.id);
  c._cfgEpoch++; c._regSignature = ''; c._maybeRebuildDevices();
  await window.__hpTest.setMode('view'); c._showHidden = false;
  return o;
}));

// --- HP-1511-01: авто-сетка одинакова на обеих карточках ------------------
Object.assign(out, await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  await customElements.whenDefined('houseplan-space-card');
  const cfg = JSON.parse(JSON.stringify(c._serverCfg));
  const f1 = cfg.spaces.find((s) => s.id === 'f1');
  // один видимый, остальные зоны living_room скрыты; layout пуст
  const vis = c._devices.filter((x) => x.area === 'living_room' && !x.virtual);
  const keep = vis[0];
  for (const d of vis.slice(1)) {
    cfg.markers = (cfg.markers || []).filter((m) => m.id !== d.id);
    cfg.markers.push({ id: d.id, binding: d.bindingKind + ':' + d.bindingRef, hidden: true });
  }
  cfg.markers = cfg.markers.filter((m) => m.id !== keep.id || !m.hidden);
  await window.__hpTest.setServerConfig(cfg);
  await window.__hpTest.setLayout({}); // no manual positions: exercise the real adopted auto grid
  await window.__hpTest.settled();
  const full = [...(c.shadowRoot || c.renderRoot).querySelectorAll('.dev')]
    .find((el) => el.dataset.id === keep.id && el.style.left && !el.classList.contains('ghost'));
  // проценты полной карточки считаются от content-fit view — переводим в vb
  const v = c._viewOr(c._baseVb());
  const fullVb = full && [
    v.x + (parseFloat(full.style.left) / 100) * v.w,
    v.y + (parseFloat(full.style.top) / 100) * v.h,
  ];

  const hass = { ...c.hass, callWS: async (m) => {
    // rev уникален: у статичной карточки модульный кэш конфига по rev,
    // и одинаковый rev в соседних тестах подсовывает чужой конфиг
    if (m.type === 'houseplan/config/get') return { config: cfg, rev: 31, coordinate_api: 1 };
    if (m.type === 'houseplan/layout/get') return { layout: {}, rev: 31 };
    // Both independently rendered cards must discover the same HA roster.
    // The scenario overrides only plan authority, not HA registry traffic.
    return c.hass.callWS(m);
  },
  // модульный кэш конфига инвалидируется только через это событие — стаб
  // сохраняет колбэк, чтобы следующий тест мог сбросить кэш
  connection: { subscribeEvents: async (cb, type) => {
    // #107 added a third, virtual-light subscription. Keep the config event
    // callback specifically; otherwise the next fixture calls the unrelated
    // virtual-light listener and reuses this stale shared config snapshot.
    if (type === 'houseplan_config_updated') window.__hpInvalidate = cb;
    return () => {};
  } } };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const card = document.createElement('houseplan-space-card');
  // Match the explicit 3.4% fixture icon size in the full card. Otherwise
  // different declump distances compare intentional YAML choices, not
  // whether the two renderers reserve the same slots for hidden devices.
  card.setConfig({ type: 'custom:houseplan-space-card', space: 'f1', icon_size: c._config.icon_size });
  card.hass = hass;
  host.appendChild(card);
  const t0 = Date.now();
  const staticMarker = () => [...(card.renderRoot?.querySelectorAll('.hp-static-stage .dev') || [])]
    .find(el => el.dataset.id === keep.id);
  while (!staticMarker() && Date.now() - t0 < 6000) {
    await new Promise((r) => setTimeout(r, 60));
  }
  await Promise.all([c.updateComplete, card.updateComplete]);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const st = staticMarker();
  // docs/CANVAS.md §4: статичная карточка теперь кадрирует СОДЕРЖИМОЕ, как и
  // полная, а не квадрат 0..1000 — координаты берём из её же viewBox
  const svgRect = card.renderRoot.querySelector('.hp-static-stage svg')?.viewBox?.baseVal;
  const stVb = st && svgRect && [
    svgRect.x + (parseFloat(st.style.left) / 100) * svgRect.width,
    svgRect.y + (parseFloat(st.style.top) / 100) * svgRect.height,
  ];
  o.autoGridParity = !!fullVb && !!stVb
    && Math.abs(fullVb[0] - stVb[0]) < 6 && Math.abs(fullVb[1] - stVb[1]) < 6;
  if (!o.autoGridParity) console.log('auto-grid ' + JSON.stringify({
    id: keep.id, fullVb, stVb,
  }));
  host.remove();
  return o;
}));

// --- HP-1510-01: LQI комнаты одинаков на полной и статичной карточке ------
Object.assign(out, await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  await customElements.whenDefined('houseplan-space-card');
  const cfg = JSON.parse(JSON.stringify(c._serverCfg));
  const f1 = cfg.spaces.find((s) => s.id === 'f1');
  f1.settings = { ...(f1.settings || {}), fill_mode: 'lqi', show_borders: true };
  // прячем ВСЕ устройства зоны living_room: комнату красит только скрытое
  for (const d of c._devices.filter((x) => x.area === 'living_room' && !x.virtual)) {
    if (!cfg.markers.some((m) => m.id === d.id)) {
      cfg.markers.push({ id: d.id, binding: d.bindingKind + ':' + d.bindingRef, hidden: true });
    } else {
      cfg.markers = cfg.markers.map((m) => (m.id === d.id ? { ...m, hidden: true } : m));
    }
  }
  c._serverCfg = cfg; c._cfgEpoch++; c._regSignature = '';
  c._maybeRebuildDevices(); c.requestUpdate(); await window.__hpTest.settled();
  const fullRoom = [...(c.shadowRoot || c.renderRoot).querySelectorAll('.room')]
    .find((r) => window.__hpSceneOpacity(r)>0 && (r.getAttribute('style') || '').includes('--room-fill'));
  const fullFill = fullRoom ? fullRoom.style.getPropertyValue('--room-fill').trim() : null;

  window.__hpInvalidate?.(); // сбросить модульный кэш от предыдущей карточки
  const hass = { ...c.hass, callWS: async (m) => {
    if (m.type === 'houseplan/config/get') return { config: cfg, rev: 57 };
    if (m.type === 'houseplan/layout/get') return { layout: {}, rev: 57 };
    return { ok: true };
  },
  connection: { subscribeEvents: async () => () => {} } };
  const host = document.createElement('div');
  document.body.appendChild(host);
  const card = document.createElement('houseplan-space-card');
  card.setConfig({ type: 'custom:houseplan-space-card', space: 'f1' });
  card.hass = hass;
  host.appendChild(card);
  const t0 = Date.now();
  while (!card.renderRoot?.querySelector('.room') && Date.now() - t0 < 6000) {
    await new Promise((r) => setTimeout(r, 60));
  }
  await Promise.all([c.updateComplete, card.updateComplete]);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const stRoom = [...card.renderRoot.querySelectorAll('.room')]
    .find((r) => (r.getAttribute('style') || '').includes('--room-fill'));
  const stFill = stRoom ? stRoom.style.getPropertyValue('--room-fill').trim() : null;
  o.fullPaintsHiddenLqi = !!fullFill;
  o.staticPaintsHiddenLqi = !!stFill;
  o.lqiParity = !!fullFill && fullFill === stFill;
  host.remove();
  return o;
}));

await finish(browser, checkAll(out));
