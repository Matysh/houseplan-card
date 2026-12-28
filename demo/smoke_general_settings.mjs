import { launch, checkAll, finish } from './serve.mjs';
const { page, browser } = await launch();
const res = await page.evaluate(async () => {
  const out = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  c._openSpaceDialog('create');
  out.newSpaceUsesDaynight = c._spaceDialog?.bgMode === 'daynight';
  c._spaceDialog = null;
  c._importQueue = ['Imported floor'];
  c._openNextImport();
  out.floorImportUsesDaynight = c._spaceDialog?.bgMode === 'daynight';
  c._spaceDialog = null;
  // #598: every General card owns its labelled controls, including the shared palettes.
  c._openSettingsDialog(); await window.__hpTest.settled();
  const dlg = () => sr().querySelector('hp-dialog[data-kind="settings"]');
  const q = selector => dlg()?.querySelector(selector);
  const qa = selector => [...(dlg()?.querySelectorAll(selector) || [])];
  out.optimizeInMaintenance = qa('[data-card="data"] .hpf-actions button')
    .some(button => button.textContent.trim() === c._t('gs.align_all'));
  out.paletteInsideFillsCard = qa('[data-card="fills"] .hpf-colortile').length === 5;
  out.spaceSettingsAbsentFromGeneral = !q('#gs-glow-radius, select[name="gs-bg-mode"], [name="gs-sun-ray-origin"]');
  // #598: форма собрана в карточки; #600: подзаголовки внутри — `.hpf-sub h4`.
  out.cards = [...sr().querySelectorAll('hp-dialog .hpf-card > .hpf-head h3')]
    .map((l) => l.textContent.trim());
  out.groups = [...sr().querySelectorAll('hp-dialog .hpf-sub h4')].map((l) => l.textContent.trim());
  // Каждая карточка обязана быть непустой: пустая — это забытый перенос поля.
  out.everyCardHasContent = [...sr().querySelectorAll('hp-dialog .hpf-card')]
    .every((card) => card.querySelector('.hpf-body > *'));
  out.paletteCardHasItsOwnHeading = q('[data-card="fills"] > .hpf-head h3')
    ?.textContent.trim() === 'Temperature and Zigbee fills';
  // Explanations stay in immediate help. v10 keeps one visible scope caption.
  out.movedHintsHaveHelp = !sr().querySelector('hp-dialog hp-help[data-help-key="gs.backup_group.help"]')
    && ['gs-room-tooltip','gs-radar-live','gs-volumetric-view'].every(id => {
      const row=sr().querySelector(`hp-dialog #${id}`)?.closest('.hpf-toggle');
      const caption=row?.querySelector('.hpf-toggle-caption');
      return !!row?.querySelector('hp-help[instant]') && (id==='gs-room-tooltip'
        ? caption?.textContent.trim()==='Global value for the whole installation'
        : id==='gs-volumetric-view'
          ? caption?.textContent.trim()==='This feature is under development. Some rendering issues may occur.' : !caption);
    });
  // И ни одного абзаца-пояснения (`.rhint`) в форме не осталось вовсе (#600 AC7).
  out.noMovedHintParagraphs = sr().querySelectorAll('hp-dialog .rhint').length === 0;
  // #43: About moved into the dedicated Help & Feedback dialog and must not
  // survive as a duplicate at the bottom of General Settings.
  out.aboutMovedOut = !sr().querySelector('hp-dialog .aboutver')
    && sr().querySelectorAll('hp-dialog a.aboutlink').length === 0;
  // Save the shared temperature palette through the form, then render a floor using it.
  for (const tile of qa('[data-card="fills"] .hpf-colortile').slice(0, 3)) {
    tile.querySelector('hp-color-opacity').dispatchEvent(new CustomEvent('hp-color-opacity-change', {
      detail: {color:'#ff00ff', opacity:0.5}, bubbles:true, composed:true,
    }));
  }
  await window.__hpTest.settled();
  await c._saveSettingsDialog(); await window.__hpTest.settled();
  out.saved = c._serverCfg.settings.fill_colors?.temp_ok;
  await window.__hpTest.setServerConfig(cfg => {
    const settings = cfg.spaces.find(space => space.id === 'f1').settings;
    settings.fill_mode = 'temp';
    settings.show_borders = true;
    return cfg;
  });
  out.customFillUsed = [...sr().querySelectorAll('.room.styled')].some(room => (
    room.style.getPropertyValue('--room-fill').trim() === '#ff00ff'
    && Math.abs(Number(room.style.getPropertyValue('--room-fill-op')) - 0.5) < 1e-9
  ));
  // 4) show_lqi=false у пространства скрывает LQI-бейджи
  out.lqiBefore = sr().querySelectorAll('.dev .lqi').length;
  c._serverCfg = { ...c._serverCfg, spaces: c._serverCfg.spaces.map((s) => s.id !== 'f1' ? s : ({ ...s,
    settings: { ...(s.settings||{}), show_lqi: false } })) };
  c.requestUpdate(); await window.__hpTest.settled();
  out.lqiAfter = sr().querySelectorAll('.dev .lqi').length;
  // #876: historical true now inherits; only the new explicit On mode may
  // override YAML false. Keep both sides of the contrast on the accepted bus.
  c.setConfig({ ...c._config, show_signal: false });
  await window.__hpTest.setServerConfig(cfg => {
    const settings = cfg.spaces.find(space => space.id === 'f1').settings;
    settings.show_lqi = true; delete settings.show_lqi_mode;
    return cfg;
  });
  out.legacyTrueDoesNotOverrideCardDefault = sr().querySelectorAll('.dev .lqi').length === 0;
  await window.__hpTest.setServerConfig(cfg => {
    const settings = cfg.spaces.find(space => space.id === 'f1').settings;
    settings.show_lqi_mode = 'on'; settings.show_lqi = true;
    return cfg;
  });
  out.spaceLqiOverridesCardDefault = sr().querySelectorAll('.dev .lqi').length > 0;
  return out;
});
checkAll(res, {
  "cards": ["Display", "Temperature and Zigbee fills", "Zigbee diagnostics", "External screens", "Backups and maintenance"],
  "groups": ["Temperature", "Zigbee signal"],
  "optimizeInMaintenance": true,
  "paletteInsideFillsCard": true,
  "spaceSettingsAbsentFromGeneral": true,
  "everyCardHasContent": true,
  "paletteCardHasItsOwnHeading": true,
  "legacyTrueDoesNotOverrideCardDefault": true,
  "spaceLqiOverridesCardDefault": true,
  "movedHintsHaveHelp": true,
  "noMovedHintParagraphs": true,
  "aboutMovedOut": true,
  "saved": {"c": "#ff00ff", "a": 0.5},
  "customFillUsed": true,
  "newSpaceUsesDaynight": true,
  "floorImportUsesDaynight": true,
  "lqiBefore": 7,
  "lqiAfter": 0,
});
await finish(browser, res);
