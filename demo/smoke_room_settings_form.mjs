// #946: compact room form, one inherited fill select, independent sizing and existing save guards.
import { launch, checkAll, finish, requirePinnedBrowser } from './serve.mjs';
import { stackedFieldChecks } from './helpers/stacked-fields.mjs';

requirePinnedBrowser('#1013 room form geometry');
const { page, browser } = await launch({ width: 1280, height: 900 });
page.on('console', message => { if (message.text().startsWith('room overflow')) console.log(message.text()); });

const out = await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const upd = async () => { c.requestUpdate(); await window.__hpTest.settled(); };
  const dlg = () => sr().querySelector('hp-dialog[data-kind="room"]');
  const q = (sel) => dlg()?.querySelector(sel);
  const qa = (sel) => [...(dlg()?.querySelectorAll(sel) || [])];
  const saveBtn = () => q('.dialog-action-commit [data-hp="dialog-confirm"]');
  const statusText = () => q('.hpf-status')?.textContent.trim() || '';
  const input = (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const change = (el) => el.dispatchEvent(new Event('change', { bubbles: true }));
  const spId = c._space;
  const setSpace = (settings) => {
    c._serverCfg = { ...c._serverCfg, spaces: c._serverCfg.spaces.map((s) => s.id !== spId ? s
      : ({ ...s, settings: { ...(s.settings || {}), ...settings } })) };
  };
  setSpace({ fill_mode: 'light', show_names: true, card_font_scale: 1.2, label_temp: true, label_hum: true, label_light: true, label_co2: true });
  c._setMode('plan'); await upd();
  const room = c._curSpaceCfg.rooms[0];
  c._openRoomEdit(room); await upd();
  const pristineStatus = statusText();
  o.savedStatusVisible = pristineStatus.length > 0;

  // #2053: room identity, caption and sources, then fill and sunlight together.
  o.threeCardsInOrder = JSON.stringify(qa('.hpf-card').map(card => card.dataset.card))
    === JSON.stringify(['basics', 'sources', 'fill']);
  o.basicsNamesOptionalArea = !!q('.hpf-card[data-card="basics"] .hpf-head')
    && !!q('.hpf-card[data-card="basics"] #room-name')
    && !!q('.hpf-card[data-card="basics"] #room-area')
    && !!q('#room-area')?.closest('.hpf-field')?.querySelector('hp-help');
  o.noLegacyMarkup = qa('.srcrow, .namein, .areasel, .dropbtn, .droppanel, .candlist, .roomtemprange, .hpf-scale, .opv, fieldset').length === 0;
  o.subtitleShowsRoomAndSpace = dlg().subtitle.includes(c._spaceModel().title) && !!dlg().shadowRoot.querySelector('.subtitle');
  o.previewKept = !!q('.hpf-card[data-card="sources"] .hpf-tint.hpf-preview .cardpreview');
  const nameBox = q('#room-name').getBoundingClientRect();
  const areaBox = q('#room-area').closest('hp-settings-select').getBoundingClientRect();
  o.desktopBasicsAreSideBySide = areaBox.left >= nameBox.right && Math.abs(areaBox.top - nameBox.top) < 2;
  o.contextualHelpAtTheRelevantField = !!q('.hpf-card[data-card="sources"] .hpf-head hp-help')
    && !!q('select[name="rfill"]')?.closest('.hpf-field')?.querySelector('hp-help')
    && !!q('#room-sun-transparent')?.closest('.hpf-toggle')?.querySelector('hp-help');

  // --- AC2: оболочка — 560, один скроллер -----------------------------------
  const nameScale = q('#room-name-scale').getBoundingClientRect();
  const readingScale = q('#room-label-scale').getBoundingClientRect();
  o.desktopScalesAreSideBySide = readingScale.left >= nameScale.right && Math.abs(readingScale.top - nameScale.top) < 2;
  const shell = dlg().shadowRoot;
  o.shellIs560 = dlg().hasAttribute('form-shell') && Math.round(shell.querySelector('.surface').getBoundingClientRect().width) === 610;
  o.bodyHasNoOwnScroller = getComputedStyle(q('.body')).overflowY === 'visible' && getComputedStyle(q('.body')).maxHeight === 'none';

  // --- #946: one inherited fill menu and atomic color/opacity picker.
  const fill = () => q('select[name="rfill"]');
  o.oneFillSelect = fill()?.value === '' && fill().options.length === 6
    && !q('#room-fill-inherit') && !q('input[name="rfill"]');
  o.noSectionNavigation = !q('.hpf-settings-nav') && !q('.hpf-settings-mobile');
  const pickMode = async (mode) => { fill().value = mode; change(fill()); await upd(); };
  await pickMode('custom');
  o.customShowsColorPlate = c._roomFill === 'custom' && !!q('.hpf-colorrow .hpf-colorfield hp-color-opacity[hide-label]')
    && !!q('.hpf-colorfield .hpf-hex') && qa('input[type="color"]').length === 0
    && !q('.hpf-colorfield .hpf-link') && !q('.hpf-colorfield .hpf-opacity input');
  q('hp-color-opacity').dispatchEvent(new CustomEvent('hp-color-opacity-change', {detail:{color:'#12ab34',opacity:0.45},bubbles:true}));
  await upd();
  o.atomicColorAndOpacity = c._roomCustomFill?.c === '#12ab34' && Math.abs(c._roomCustomFill.a - 0.45) < 1e-9
    && !q('.hpf-colorfield .hpf-link');
  // --- границы комфорта: два поля с единицей, легенда, ссылка «Как у пространства»
  await pickMode('temp');
  o.tempRangeIsTwoUnitFields = c._roomCustomFill === null && !!q('#room-temp-min') && !!q('#room-temp-max')
    && qa('.hpf-temprange .hpf-unit').length === 2 && !!q('.hpf-temprange .hpf-callout')
    && !q('[data-room-range-reset]');
  input(q('#room-temp-min'), '30'); input(q('#room-temp-max'), '10'); await upd();
  // перевёрнутый диапазон валиден — границы меняются местами при чтении (roomTempThresholdDraft)
  o.typedBoundsWriteOwnKeys = c._roomTempMin === '30' && c._roomTempMax === '10' && saveBtn().disabled === false;
  // нечисло в поле type=number браузер не пропустит — ломаем черновик напрямую, как smoke_room_temperature_thresholds
  c._roomTempMin = 'broken'; await upd();
  o.brokenBoundBlocksSave = saveBtn().disabled === true && !!q('.hpf-temprange .hpf-error')
    && !!q('.hpf-status .hpf-link') && !!q('[data-room-range-reset]');
  q('.hpf-status .hpf-link').click(); await upd();
  o.reviewLinkFocusesFirstProblem = (sr().activeElement ?? document.activeElement)?.id === 'room-temp-min';
  q('[data-room-range-reset]').click(); await upd();
  o.resetRestoresInheritedBounds = c._roomTempMin === '' && c._roomTempMax === '' && !q('.hpf-temprange .hpf-error');
  await pickMode('');
  o.inheritUsesOneSelectedOption = c._roomFill === '' && fill().value === ''
    && !q('.hpf-temprange') && !q('#room-fill-inherit');

  // #2053: source and inherited fallback share one visible picker per metric.
  c.hass = { ...c.hass, states: { ...c.hass.states, 'sensor.room_form_temp': { state: '21.5', attributes: { friendly_name: 'Form temp' } } },
    entities: { ...c.hass.entities, 'sensor.room_form_temp': {} } };
  await upd();
  const source = () => q('#room-temp-source');
  const picker = () => q('.hpf-card[data-card="sources"] .hpf-picker:has(.hpf-panel)');
  const average = source().textContent.trim();
  o.sourcesAlwaysShowCurrent = ['temp', 'hum', 'co2'].every(kind => q(`#room-${kind}-source`)?.textContent.trim() === average)
    && !!average && !q('.hpf-panel');
  source().click(); await upd();
  const filter = () => picker().querySelector('.hpf-panel input.hpf-input');
  o.pickOpensPanelInFlow = source().getAttribute('aria-expanded') === 'true'
    && sr().activeElement === filter() && qa('.hpf-cand[role="option"]').length > 0
    && q('.hpf-list')?.getAttribute('role') === 'listbox'
    && getComputedStyle(picker().querySelector('.hpf-panel')).position !== 'absolute';
  input(filter(), 'Form temp'); await upd();
  const cands = qa('.hpf-cand[role="option"]');
  o.filterNarrowsCandidates = cands.length >= 1 && cands.every(b => b.textContent.includes('Form temp'));
  const humBefore = c._roomHumSrc;
  cands[0].click(); await upd();
  o.pickWritesTempSourceOnly = c._roomTempSrc === 'entity:sensor.room_form_temp' && c._roomHumSrc === humBefore
    && !q('.hpf-panel') && source().textContent.includes('Form temp') && sr().activeElement === source();
  source().click(); await upd();
  o.buttonReopensPanelWithSelection = !!q('.hpf-cand.sel[aria-selected="true"]');
  filter().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
  await upd();
  o.escapeKeepsDraftAndReturnsFocus = !q('.hpf-panel') && c._roomTempSrc === 'entity:sensor.room_form_temp' && sr().activeElement === source();
  source().click(); await upd();
  qa('.hpf-cand').find(b => b.textContent.trim() === average).click(); await upd();
  o.averageClearsSource = c._roomTempSrc === '' && source().textContent.trim() === average && !q('.hpf-panel');

  // --- independent numbers + sliders, no reset buttons; sample is synthetic.
  const preview = () => q('.cardpreview');
  const px = cls => parseFloat(getComputedStyle(preview().querySelector(cls)).fontSize);
  o.sizesHaveNoReset = !!q('#room-name-scale') && !!q('#room-label-scale')
    && qa('.hpf-card[data-card="sources"] .hpf-link').length === 0
    && qa('.hpf-card[data-card="sources"] .hpf-range-ends').length === 2
    && q('.hpf-card[data-card="sources"] .hpf-room-pair + .hpf-hint')?.textContent.includes('120');
  const beforeMetrics = px('.cpmeta');
  input(q('#room-name-scale'), '150'); change(q('#room-name-scale')); await upd();
  o.numberWritesNameScaleOnly = Math.abs(c._roomNameScale - 1.5) < 1e-9 && c._roomLabelScale === 1
    && Math.abs(px('.cpmeta') - beforeMetrics) < .01 && Math.abs(px('.cpname') - 28.8) < .01;
  const beforeName = px('.cpname');
  const ranges = qa('.hpf-card[data-card="sources"] input[type=range]');
  input(ranges[1], '140'); await upd();
  o.sliderWritesMetricScaleOnly = c._roomLabelScale === 1.4 && px('.cpname') === beforeName
    && Math.abs(px('.cpmeta') - 20.2) < .06;
  o.previewHasIconsAndTextCo2 = !!preview().querySelector('ha-icon[icon="mdi:thermometer"]')
    && !!preview().querySelector('ha-icon[icon="mdi:water-percent"]')
    && !!preview().querySelector('ha-icon[icon="mdi:lightbulb-on"]')
    && !preview().querySelector('.cpco2 ha-icon') && preview().textContent.includes('CO₂ 820 ppm');
  setSpace({ label_temp: false, label_hum: false, label_light: false, label_co2: false, label_lqi: false }); await upd();
  o.previewHidesDisabledMetrics = !!preview().querySelector('.cpname') && !preview().querySelector('.cpmeta').childElementCount;
  setSpace({ show_names: false }); await upd();
  o.previewExplainsWhenHidden = !preview() && !!q('.hpf-room-example .hpf-hint')?.textContent.trim();
  setSpace({ show_names: true }); await upd();

  // --- К10: Save только при изменениях, вопрос при закрытии -------------------
  c._roomDialogCancel(); await upd();
  c._openRoomEdit(c._curSpaceCfg.rooms[0]); await upd();
  o.saveDisabledWhenClean = saveBtn().disabled === true && statusText() === pristineStatus;
  input(q('#room-name'), `${c._nameSel} x`); await upd();
  o.saveEnabledWhenDirtyWithStatus = saveBtn().disabled === false && statusText().length > 0 && statusText() !== pristineStatus;
  input(q('#room-name'), c._nameSel.slice(0, -2)); await upd();
  o.cleanAgainWhenReverted = saveBtn().disabled === true && statusText() === pristineStatus;
  input(q('#room-name'), ''); await upd();
  o.emptyNameIsAProblem = saveBtn().disabled === true && !!q('#room-name[aria-invalid="true"]')
    && !!q('.hpf-card[data-card="basics"] .hpf-error') && !!q('.hpf-status .hpf-link');
  input(q('#room-name'), 'Room 600'); await upd();
  dlg().dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
  await upd(); await new Promise((r) => setTimeout(r, 60));
  const confirm = () => sr().querySelector('hp-confirm hp-dialog');
  o.discardAsksFirst = !!confirm() && !!dlg();
  o.discardLabelsAreShort = ['Вернуться', 'Continue', 'Fortfahren', 'Continuer']
    .includes(confirm()?.querySelector('[data-hp="dialog-cancel"]')?.textContent.trim())
    && ['Не сохранять', 'Discard', 'Verwerfen', 'Abandonner']
      .includes(confirm()?.querySelector('[data-hp="dialog-confirm"]')?.textContent.trim());
  confirm()?.querySelector('[data-hp="dialog-cancel"]')?.click(); await upd(); await new Promise((r) => setTimeout(r, 60));
  o.keepEditingKeepsDialog = !!dlg() && !confirm() && c._roomDialog === true && c._nameSel === 'Room 600';
  dlg().dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
  await upd(); await new Promise((r) => setTimeout(r, 60));
  confirm()?.querySelector('[data-hp="dialog-confirm"]')?.click(); await upd(); await new Promise((r) => setTimeout(r, 60));
  o.discardCloses = !dlg() && c._roomDialog === false && c._curSpaceCfg.rooms[0].name !== 'Room 600';
  c._openRoomEdit(c._curSpaceCfg.rooms[0]); await upd();
  dlg().dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
  await upd(); await new Promise((r) => setTimeout(r, 60));
  o.cleanClosesImmediately = !dlg() && !confirm();

  // --- create-режим: Keep as walls слева, Save без «грязи», защита введённого имени (#851)
  c._tool = 'draw'; c._resetRoomDialogFields(); c._roomDialog = true; await upd();
  o.createHasKeepAsWallsOnLeft = (() => {
    const keep = qa('.dialog-action-footer .btn').find((b) => b.textContent.trim() === c._t('btn.keep_as_walls'));
    return !!keep && keep.getBoundingClientRect().left < saveBtn().getBoundingClientRect().left;
  })();
  o.createSaveBlockedUntilNameOrArea = saveBtn().disabled === true && !!q('.hpf-status .hpf-link');
  input(q('#room-name'), 'New 600'); await upd();
  o.createSaveEnabledWithName = saveBtn().disabled === false && statusText().length > 0 && !q('.hpf-status .hpf-link');
  dlg().dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
  await upd(); await new Promise((r) => setTimeout(r, 60));
  o.dirtyCreateAsksBeforeCancel = !!dlg() && !!confirm() && c._roomDialog === true;
  confirm()?.querySelector('[data-hp="dialog-confirm"]')?.click();
  await upd(); await new Promise((r) => setTimeout(r, 60));
  o.createDiscardClosesWithoutSaving = !dlg() && !confirm() && c._roomDialog === false
    && !c._curSpaceCfg.rooms.some((r) => r.name === 'New 600');
  return o;
});

// --- AC2: полосы экранов ------------------------------------------------------
const bands = {};
for (const width of [320, 390, 480, 560, 768, 1280, 1920]) {
  await page.setViewportSize({ width, height: 900 });
  const m = await page.evaluate(async (w) => {
    const c = window.__card;
    const sr = () => c.shadowRoot || c.renderRoot;
    c._roomDialogCancel(); c.requestUpdate(); await c.updateComplete;
    c._openRoomEdit(c._curSpaceCfg.rooms[0]); c._roomFill = 'temp'; c.requestUpdate(); await c.updateComplete;
    await new Promise((r) => setTimeout(r, 60));
    const dlg = sr().querySelector('hp-dialog[data-kind="room"]');
    const surface = dlg.shadowRoot.querySelector('.surface');
    const content = dlg.shadowRoot.querySelector('.content');
    const body = dlg.querySelector('.body');
    const sw = Math.round(surface.getBoundingClientRect().width);
    const expected = w >= 600 ? sw === 610 : w > 480 ? sw <= Math.round(w * 0.94) + 1 : sw === w;
    const noHorizontal = content.scrollWidth <= content.clientWidth + 1 && body.scrollWidth <= body.clientWidth + 1;
    if (!noHorizontal) console.log('room overflow', JSON.stringify({width:w,content:[content.clientWidth,content.scrollWidth],body:[body.clientWidth,body.scrollWidth],nodes:[...body.querySelectorAll('*')].filter(n=>n.getBoundingClientRect().right>body.getBoundingClientRect().right+1).map(n=>({tag:n.tagName,cls:n.className,width:n.getBoundingClientRect().width,right:n.getBoundingClientRect().right})).slice(0,15)}));
    const grid = dlg.querySelector('.hpf-card[data-card="basics"] .hpf-room-pair');
    const layout = { container: grid.getBoundingClientRect().toJSON(), fields:
      ['#room-name', '#room-area'].map((id) => {
        const control = dlg.querySelector(id);
        return { field: control.closest('.hpf-field').getBoundingClientRect().toJSON(),
          control: (control.closest('hp-settings-select') || control).getBoundingClientRect().toJSON() };
      }) };
    const footer = dlg.querySelector('.dialog-action-footer');
    const footerVisible = footer.getBoundingClientRect().bottom <= innerHeight + 1;
    const sourcesFit = [...dlg.querySelectorAll('.hpf-room-source button')].every((l) => {
      const b = l.getBoundingClientRect(); return b.right <= content.getBoundingClientRect().right + 1;
    });
    c._roomDialogCancel(); c.requestUpdate(); await c.updateComplete;
    return { sw, expected, noHorizontal, layout, footerVisible, sourcesFit };
  }, width);
  bands[`w${width}_surfaceWidth`] = m.expected;
  bands[`w${width}_noHorizontalScroll`] = m.noHorizontal;
  bands[`w${width}_footerVisible`] = m.footerVisible;
  const [name, area] = m.layout.fields.map(({ control }) => control);
  if (m.layout.container.width < 504) {
    const { sectionSpacing: _oldDivider, ...stacked } = stackedFieldChecks(m.layout);
    for (const [key, pass] of Object.entries(stacked)) bands[`w${width}_basics_${key}`] = pass;
    bands[`w${width}_basics_rowSpacing`] = Math.abs(m.layout.fields[1].field.top - m.layout.fields[0].field.bottom - 14) < 1;
  } else {
    bands[`w${width}_basics_alignedColumns`] = area.left >= name.right && Math.abs(area.top - name.top) < 2;
  }
  bands[`w${width}_sourcesFit`] = m.sourcesFit;
}

await page.emulateMedia({ reducedMotion: 'reduce' });
for (const width of [320, 390]) {
  await page.setViewportSize({ width, height: 820 });
  const result = await page.evaluate(async () => {
    const card = window.__card;
    card._openRoomEdit(card._curSpaceCfg.rooms[0]);
    card._roomFill = 'temp';
    card.requestUpdate();
    await card.updateComplete;
    const dialog = card.renderRoot.querySelector('hp-dialog[data-kind="room"]');
    const name = dialog.querySelector('#room-name');
    name.value = 'Living room lighting and reading area on the ground floor';
    name.dispatchEvent(new Event('input', { bubbles: true }));
    await card.updateComplete;
    await dialog.updateComplete;
    const header = dialog.shadowRoot.querySelector('.surface > .header');
    const content = dialog.shadowRoot.querySelector('.content');
    const footer = dialog.querySelector('.dialog-action-footer');
    const title = header.querySelector('.title-text');
    const text = [...title.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    const range = document.createRange();
    range.selectNodeContents(text);
    const headingFits = () => {
      const area = header.getBoundingClientRect();
      const lines = [...range.getClientRects()];
      return lines.length > 1 && lines.every((line) => line.top >= Math.max(0, area.top) - 1
        && line.bottom <= Math.min(innerHeight, area.bottom) + 1);
    };
    const titleInViewport = headingFits();
    const bodyAndFooterUsable = content.clientHeight > 0 && content.scrollHeight > content.clientHeight
      && footer.getBoundingClientRect().bottom <= innerHeight + 1;
    dialog.dispatchEvent(new CustomEvent('hp-close', { bubbles: true, composed: true }));
    await card.updateComplete;
    const confirmation = card.renderRoot.querySelector('hp-confirm hp-dialog');
    const back = confirmation?.querySelector('.danger-confirm-footer button');
    const titleBehindConfirmation = !!back && headingFits();
    back?.click();
    await card.updateComplete;
    card._roomDialogCancel();
    await card.updateComplete;
    return { titleInViewport, bodyAndFooterUsable, titleBehindConfirmation };
  });
  for (const [key, value] of Object.entries(result)) bands[`w${width}_${key}`] = value;
}

checkAll(out);
checkAll(bands);
await finish(browser, { ...out, ...bands });
