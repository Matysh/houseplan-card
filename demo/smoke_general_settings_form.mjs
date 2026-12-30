import { waitForUiKitPaint } from './helpers/ui-kit-paint.mjs';
// #600, серия 2: «Общие настройки» по референсу archive:docs/design/600-settings-dialogs/
// (§5 SPEC.md). Фокусный свидетель формы: состав карточек и отсутствие старой
// разметки (AC1), один заголовок у карточки Zigbee (дефект 1), плитки цвета и
// плашки пишут в те же ключи (AC3/К1), Save только при изменениях и вопрос при
// закрытии (AC6/К10), цели и семантика (AC9/К7).
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch({ width: 1280, height: 900 });

// #1185: the finite dialog enter can give44px inputs fractional rectangles.
// Open once, then measure settled paint without changing the exact44px floor.
await page.evaluate(async () => {
  const c = window.__card;
  c._openSettingsDialog(); c.requestUpdate(); await window.__hpTest.settled();
});
await waitForUiKitPaint(page);

const out = await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const upd = async () => { c.requestUpdate(); await window.__hpTest.settled(); };
  const dlg = () => sr().querySelector('hp-dialog[data-kind="settings"]');
  const q = (sel) => dlg()?.querySelector(sel);
  const qa = (sel) => [...(dlg()?.querySelectorAll(sel) || [])];
  const saveBtn = () => q('[data-hp="dialog-confirm"]');
  const statusText = () => q('.hpf-status')?.textContent.trim() || '';
  const input = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };

  const d0 = JSON.parse(JSON.stringify(c._settingsDialog));
  const batterySelect = () => q('select[name="gs-device-battery"]');
  const batteryRadio = mode => ({
    checked: batterySelect()?.value === mode,
    click: () => { const el=batterySelect(); el.value=mode; el.dispatchEvent(new Event('change',{bubbles:true})); },
  });
  const batteryField = batterySelect()?.closest('.hpf-field');
  o.batteryDefaultAllInDisplay = d0.deviceBattery === 'all' && batterySelect()?.value === 'all'
    && batteryField?.closest('.hpf-card')?.dataset.card === 'display'
    && batteryField.querySelectorAll('option').length === 3 && !batteryField.querySelector('.hpf-hint');
  // #1113 adds the approved External screens section before maintenance.
  // --- AC1: five sections; legacy controls and assertions stay unchanged. ----
  o.fiveSectionsInOrder = JSON.stringify(qa('.hpf-settings-pane').map((pane) => pane.dataset.settingsSection))
    === JSON.stringify(['display', 'fills', 'external-screens', 'zigbee', 'data']);
  o.noLegacyMarkup = qa('.rhint, .srcrow, .dispsection, fieldset, .gsrow, .colorrow, .helpfieldlabel, select.areasel').length === 0;
  o.namedSelects = JSON.stringify(qa('select[name]').map(el => el.name).sort()) === JSON.stringify(['gs-device-battery','gs-show-lqi']) && qa('select[name]').every(el => el.getAttribute('aria-label'))
    && qa('input[type="radio"][name="gs-sun-ray-origin"]').length === 0;
  // Дефект 1 из #600: у карточки Zigbee один заголовок — свой, а компонент
  // внутри в режиме embedded заголовок не рисует.
  const zigbee = q('.hpf-card[data-card="zigbee"]');
  const topo = zigbee?.querySelector('hp-zigbee-topology-settings');
  o.zigbeeHeadingOnce = !!zigbee && zigbee.querySelectorAll('h3').length === 1
    && !zigbee.querySelector('.hpf-head hp-help')
    && !!topo?.hasAttribute('embedded') && !topo.shadowRoot.querySelector('.section')
    && !!topo.shadowRoot.querySelector('.hpf-toggle input[type="checkbox"]')
    && !!topo.shadowRoot.querySelector('.hpf-toggle hp-help[instant]');
  o.colorTilesCount = qa('.hpf-colortile').length === 5;
  o.appearancePlatesMovedToSpaces = !q('.hpf-card[data-card="plan"] .hpf-colorfield') && !q('.hpf-north-dial');

  // --- AC9 ----------------------------------------------------------------
  const toggles = qa('.hpf-settings-pane:not([hidden]) .hpf-toggle > input[type="checkbox"]');
  o.toggleTargetsAre44 = toggles.length >= 2 && toggles.every((i) => { const b = i.getBoundingClientRect(); return b.width >= 44 && b.height >= 44; });
  o.noRedundantSegments = qa('.hpf-seg').length === 0;

  // --- К10 ------------------------------------------------------------------
  o.saveDisabledWhenClean = saveBtn().disabled === true && statusText().length > 0;
  q('#gs-room-tooltip').click(); await upd();
  o.toggleWritesShowRoomTooltip = c._settingsDialog.showRoomTooltip === !d0.showRoomTooltip && c._settingsDialog.radarShowLive === d0.radarShowLive;
  o.saveEnabledWhenDirtyWithStatus = saveBtn().disabled === false && statusText().length > 0;
  q('#gs-room-tooltip').click(); await upd();
  o.cleanAgainWhenReverted = saveBtn().disabled === true;

  // --- К1: плитки, плашки, поля -------------------------------------------
  const temperatureTile = qa('.hpf-card[data-card="fills"] .hpf-colortile')[0];
  temperatureTile.querySelector('hp-color-opacity').dispatchEvent(new CustomEvent('hp-color-opacity-change', {detail:{color:d0.colors.temp_cold.c,opacity:.33},bubbles:true,composed:true})); await upd();
  o.tileOpacityWritesOwnKey = Math.abs(c._settingsDialog.colors.temp_cold.a - 0.33) < 1e-9
    && c._settingsDialog.colors.temp_cold.c === d0.colors.temp_cold.c
    && c._settingsDialog.colors.temp_ok.a === d0.colors.temp_ok.a;
  o.tileHexPrinted = temperatureTile.querySelector('.hpf-hex').textContent === d0.colors.temp_cold.c.toUpperCase();
  o.movedWallFillDraftPreserved = JSON.stringify(c._settingsDialog.colors.wall_fill) === JSON.stringify(d0.colors.wall_fill);
  o.noSeparateOpacityInputs = !q('.hpf-colorfield input') && !q('.hpf-colortile-meta input');
  o.noNativeColorInputs = qa('input[type="color"]').length === 0;

  // --- К10: закрытие с изменениями спрашивает ------------------------------
  dlg().dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
  await upd(); await new Promise((r) => setTimeout(r, 60));
  const confirm = () => sr().querySelector('hp-confirm hp-dialog');
  o.discardAsksFirst = !!confirm() && !!dlg();
  confirm()?.querySelector('[data-hp="dialog-cancel"]')?.click(); await upd(); await new Promise((r) => setTimeout(r, 60));
  o.keepEditingKeepsDialog = !!dlg() && c._settingsDialog !== null;
  dlg().dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
  await upd(); await new Promise((r) => setTimeout(r, 60));
  confirm()?.querySelector('[data-hp="dialog-confirm"]')?.click(); await upd(); await new Promise((r) => setTimeout(r, 60));
  o.discardCloses = !dlg() && c._settingsDialog === null;
  c._openSettingsDialog(); await upd();
  dlg().dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
  await upd(); await new Promise((r) => setTimeout(r, 60));
  o.cleanClosesImmediately = !dlg() && !confirm();

  // Reset to defaults делает форму «грязной» — есть что сохранять.
  c._openSettingsDialog(); await upd();
  [...qa('.dialog-action-footer .btn')].find((b) => b.textContent.trim() === c._t('gs.reset')).click(); await upd();
  o.resetMakesDirtyWhenDefaultsDiffer = JSON.stringify(c._settingsDialog.colors) !== JSON.stringify(d0.colors)
    ? saveBtn().disabled === false : true;
  c._settingsDialog = null; await upd();

  // #792 AC9 / #807 AC2: the battery mode uses this form's draft, cancel and shared save.
  const beforeBattery = JSON.stringify(c._serverCfg);
  const openBatterySettings = async () => {
    sr().querySelector('[data-hp="settings"]').click(); await upd();
  };
  const saveBatterySettings = async () => {
    saveBtn().click();
    for (let attempt = 0; attempt < 100; attempt++) {
      await upd();
      if (!c._settingsDialog?.busy) return;
    }
    throw new Error('battery settings save did not finish');
  };
  await openBatterySettings();
  batteryRadio('off').click(); await upd();
  o.batteryDraftDoesNotMutateSaved = c._settingsDialog.deviceBattery === 'off'
    && saveBtn().disabled === false && JSON.stringify(c._serverCfg) === beforeBattery;
  q('[data-hp="dialog-cancel"]').click(); await upd();
  o.batteryCancelAsks = !!confirm() && !!dlg();
  confirm()?.querySelector('[data-hp="dialog-confirm"]')?.click(); await upd();
  o.batteryCancelKeepsSaved = !dlg() && JSON.stringify(c._serverCfg) === beforeBattery;

  await openBatterySettings();
  o.batteryReopenAfterCancelIsAll = batteryRadio('all')?.checked === true;
  batteryRadio('off').click(); await upd();
  const originalCallWS = c.hass.callWS;
  let written;
  c.hass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/set') written = structuredClone(message);
    return originalCallWS(message);
  } };
  await saveBatterySettings();
  o.batteryFalseSavedWithRevision = !dlg() && c._serverCfg.settings.show_device_battery === false
    && written?.config.settings.show_device_battery === false && Number.isInteger(written?.expected_rev);
  await openBatterySettings();
  o.batteryReopensOffAndClean = batteryRadio('off')?.checked === true && saveBtn().disabled === true;
  const disabledConfig = structuredClone(c._serverCfg);
  batteryRadio('all').click(); await upd();
  c.hass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/set') throw new Error('battery-save-offline');
    return originalCallWS(message);
  } };
  await saveBatterySettings();
  o.batteryFailedSaveRollsBackAndKeepsDraft = JSON.stringify(c._serverCfg) === JSON.stringify(disabledConfig)
    && c._settingsDialog?.deviceBattery === 'all' && c._settingsDialog?.busy === false;
  c.hass = { ...c.hass, callWS: originalCallWS };
  await saveBatterySettings();
  o.batteryEnabledRemovesKey = !dlg() && !Object.hasOwn(c._serverCfg.settings, 'show_device_battery');
  const expectedSettings = { ...disabledConfig.settings };
  delete expectedSettings.show_device_battery;
  o.batterySavePreservesSiblingSettings = JSON.stringify(c._serverCfg.settings) === JSON.stringify(expectedSettings);
  // #807 AC2: «Low only» is written as the exact string and reopens selected.
  await openBatterySettings();
  batteryRadio('low').click(); await upd();
  written = undefined;
  c.hass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/set') written = structuredClone(message);
    return originalCallWS(message);
  } };
  await saveBatterySettings();
  o.batteryLowSavedAsString = !dlg() && c._serverCfg.settings.show_device_battery === 'low'
    && written?.config.settings.show_device_battery === 'low';
  await openBatterySettings();
  o.batteryReopensLowAndClean = batteryRadio('low')?.checked === true && saveBtn().disabled === true;
  batteryRadio('all').click(); await upd();
  c.hass = { ...c.hass, callWS: originalCallWS };
  await saveBatterySettings();
  o.batteryAllAfterLowRemovesKey = !dlg() && !Object.hasOwn(c._serverCfg.settings, 'show_device_battery');
  return o;
});

checkAll(out);
await finish(browser, out);
