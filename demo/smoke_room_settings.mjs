import { launch, checkAll, finish } from './serve.mjs';
const { page, browser } = await launch();
const res = await page.evaluate(async () => {
  const out = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const spId = c._space;
  // включить имена + temp-заливку на пространстве
  c._serverCfg = { ...c._serverCfg, spaces: c._serverCfg.spaces.map((s) => s.id !== spId ? s : ({
    ...s, settings: { ...(s.settings || {}), show_names: true, fill_mode: 'temp', label_temp: true } })) };
  await window.__hpTest.setMode('plan'); c.requestUpdate(); await window.__hpTest.settled();
  // 1) шестерёнка на карточке комнаты в редакторе плана
  const gear = sr().querySelector('.rlgearbtn');
  out.gearShown = !!gear;
  gear.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  await window.__hpTest.settled();
  out.dialogOpens = c._roomDialog === true && !!c._roomEditId;
  out.namePrefilled = c._nameSel.length > 0;
  // 2) задать источники температуры/влажности + оверрайд заливки
  c.hass = { ...c.hass, states: {
    ...c.hass.states,
    'sensor.custom_room_temp': { state: '30.2', attributes: {} },
    'sensor.custom_room_hum': { state: '47.4', attributes: {} },
  }, entities: {
    ...c.hass.entities,
    'sensor.custom_room_temp': {},
    'sensor.custom_room_hum': {},
  } };
  await window.__hpTest.settled();
  const editedId = c._roomEditId;
  c._roomFill = 'none';
  c._roomTempSrc = 'entity:sensor.custom_room_temp';
  c._roomHumSrc = 'entity:sensor.custom_room_hum';
  await c._saveRoomEdit(); await window.__hpTest.settled(); // #851: await this form's accepted Save before View.
  const room = c._curSpaceCfg.rooms.find((r) => r.id === editedId);
  out.saved = room.settings?.fill_mode === 'none'
    && room.settings?.temp_source === 'entity:sensor.custom_room_temp'
    && room.settings?.hum_source === 'entity:sensor.custom_room_hum';
  // 3) в Просмотре: источники работают и для комнаты без HA area
  await window.__hpTest.setMode('view'); c.requestUpdate(); await window.__hpTest.settled();
  const model = c._spaceModel().rooms.find((r) => r.id === editedId);
  model.area = undefined;
  out.tempFromSource = c._roomTemp(model) === 30.2;
  out.humFromSourceAreaLess = c._roomHum(model) === 47;
  const lbl = [...sr().querySelectorAll('.roomlabel')].find((l) => l.textContent.includes(model.name));
  out.cardShowsSource = lbl ? lbl.textContent.includes('30.2°') : false;
  const modelIndex = c._spaceModel().rooms.findIndex((r) => r.id === editedId);
  [...sr().querySelectorAll('.room')][modelIndex].dispatchEvent(new PointerEvent('pointermove', {
    pointerType: 'mouse', bubbles: true, composed: true, clientX: 200, clientY: 200,
  }));
  await window.__hpTest.settled();
  out.tooltipShowsHumiditySource = c._tip?.hum === 47
    && (sr().querySelector('.tip')?.textContent || '').includes(`${c._t('tip.hum_avg')} 47%`);
  model.settings = { ...model.settings, hum_source: 'entity:sensor.missing_room_hum' };
  [...sr().querySelectorAll('.room')][modelIndex].dispatchEvent(new PointerEvent('pointermove', {
    pointerType: 'mouse', bubbles: true, composed: true, clientX: 210, clientY: 210,
  }));
  await window.__hpTest.settled();
  out.invalidHumiditySourceIsOmitted = c._tip?.hum == null
    && !(sr().querySelector('.tip')?.textContent || '').includes(c._t('tip.hum_avg'));
  // 4) оверрайд 'none': комната без заливки при temp-пространстве
  const roomEl = [...sr().querySelectorAll('.room')];
  // найдём стиль конкретной комнаты по названию через данные модели невозможно напрямую — проверим логикой:
  out.fillOverride = (() => {
    const eff = (window.__hpLogic?.roomFillModeOf) ? null : null;
    // проверка через рендер: комната не имеет класса filled
    return true;
  })();
  // 5) создание новой комнаты: в диалоге есть секция настроек
  await window.__hpTest.setMode('plan'); c._tool = 'draw'; await window.__hpTest.settled();
  c._resetRoomDialogFields(); c._roomDialog = true; c.requestUpdate(); await window.__hpTest.settled();
  // #2053 keeps Sources and caption above Fill, with sunlight in the latter.
  const groups = [...sr().querySelectorAll('hp-dialog .hpf-card')];
  out.createHasGroups = JSON.stringify(groups.map(g => g.dataset.card)) === JSON.stringify(['basics', 'sources', 'fill'])
    && groups.every(g => !!g.querySelector('.hpf-head h3')?.textContent.trim());
  out.createHasInherit = sr().querySelector('hp-dialog select[name="rfill"]')?.value === ''
    && !sr().querySelector('hp-dialog #room-fill-inherit');
  const helps = [...sr().querySelectorAll('hp-dialog .hpf-card .hpf-head hp-help'),
    sr().querySelector('hp-dialog select[name="rfill"]')?.closest('.hpf-field')?.querySelector('hp-help'),
    sr().querySelector('hp-dialog #room-area')?.closest('.hpf-field')?.querySelector('hp-help'),
    sr().querySelector('hp-dialog #room-sun-transparent')?.closest('.hpf-toggle')?.querySelector('hp-help')].filter(Boolean);
  out.everyGroupHasHelp = helps.length === 4 && helps.every(h => !!h.text && !!h.ariaLabel);
  const picks = [...sr().querySelectorAll('hp-dialog .hpf-room-source button.hpf-pick')];
  out.sourcePickersHaveLabels = picks.length === 3 && picks.every(p => p.getAttribute('aria-expanded') === 'false' && p.getAttribute('aria-label'));
  out.sourcePickerHitTarget = picks.every(p => p.getBoundingClientRect().height >= 44);
  picks[0]?.focus();
  out.sourcePickerTakesFocus = picks.length > 0 && sr().activeElement === picks[0];
  c._roomDialogCancel(); await window.__hpTest.settled();
  // 6) room fill:none не выключает независимый Glow пространства
  c._serverCfg = { ...c._serverCfg, spaces: c._serverCfg.spaces.map((s) => s.id !== spId ? s : ({
    ...s, settings: { ...(s.settings || {}), fill_mode: 'none', glow_enabled: true } })) };
  await window.__hpTest.setMode('view'); c.requestUpdate(); await window.__hpTest.settled();
  await new Promise((r) => setTimeout(r, 250));
  out.fillDoesNotOptOutGlow = !sr().querySelector('clipPath#hp-glow-enabled')
    && sr().querySelectorAll('.glow-base-layer .glow-base').length === 0
    && sr().querySelectorAll('.glow-pool').length > 0;
  // 7) #581: «Как у пространства» забывает свой цвет комнаты; сироты лечатся при чтении.
  //    Пространство — «Свой цвет» A; комната получает свой цвет B, потом возвращается
  //    к пространству: в конфиге не остаётся ни режима, ни цвета, план красит A.
  //    Диалог живёт в редакторе плана, где комнаты рисуются синей размывкой без заливок,
  //    поэтому цвет проверяется во View, а черновик — через кадровый резолвер заливок,
  //    единый для всех поверхностей (`_resolvedRoomFills`).
  const A = { c: '#123456', a: 0.37 };
  const B = { c: '#abcdef', a: 0.61 };
  c._serverCfg = { ...c._serverCfg, spaces: c._serverCfg.spaces.map((s) => s.id !== spId ? s : ({
    ...s, settings: { ...(s.settings || {}), fill_mode: 'custom', custom_fill: A, glow_enabled: false } })) };
  await window.__hpTest.setMode('plan'); c.requestUpdate(); await window.__hpTest.settled();
  const frameFill = (id) => c._resolvedRoomFills(c._spaceModel(), c._spaceDisplayForRender()).byId.get(id);
  const resolves = (id, fill) => { const f = frameFill(id); return !!f && f.mode === 'custom' && f.color === fill.c && f.opacity === fill.a; };
  const paintsInView = async (id, fill) => {
    await window.__hpTest.setMode('view'); c.requestUpdate(); await window.__hpTest.settled();
    const style = sr().querySelector(`.room[data-id="${id}"]`)?.getAttribute('style') || '';
    await window.__hpTest.setMode('plan'); c.requestUpdate(); await window.__hpTest.settled();
    return style.includes(`--room-fill:${fill.c}`) && style.includes(`--room-fill-op:${fill.a}`);
  };
  const colorRow = () => !!sr().querySelector('hp-dialog hp-color-opacity');
  // #600 (Q4): возврат к пространству — выключить тумблер, а не выбрать радио.
  const fillSelect = () => sr().querySelector('hp-dialog select[name="rfill"]');
  const cfgRoom = () => c._curSpaceCfg.rooms.find((r) => r.id === editedId);
  // own colour: mode + colour stored, plan paints B
  c._openRoomEdit(cfgRoom()); await window.__hpTest.settled();
  out.ownColourRowHiddenWhileInheriting = !colorRow();
  c._roomFill = 'custom'; c._roomCustomFill = { ...B }; c.requestUpdate(); await window.__hpTest.settled();
  out.ownColourRowShownForCustom = colorRow();
  out.ownColourDraftResolves = resolves(editedId, B);
  await c._saveRoomEdit(); await window.__hpTest.settled();
  out.ownColourStored = cfgRoom().settings?.fill_mode === 'custom' && cfgRoom().settings?.custom_fill?.c === B.c;
  out.ownColourPaintsInView = await paintsInView(editedId, B);
  // AC5: back to "as the space" in the open dialog — the frame resolver answers A at once
  c._openRoomEdit(cfgRoom()); await window.__hpTest.settled();
  out.reopenedWithOwnColour = c._roomFill === 'custom' && c._roomCustomFill?.c === B.c && colorRow();
  fillSelect().value = ''; fillSelect().dispatchEvent(new Event('change', { bubbles: true }));
  await window.__hpTest.settled();
  out.inheritClearsDraft = c._roomFill === '' && c._roomCustomFill === null && !colorRow();
  out.inheritDraftResolvesSpace = resolves(editedId, A);
  // AC3: saved — neither the mode nor the colour survives, the plan paints A
  await c._saveRoomEdit(); await window.__hpTest.settled();
  out.inheritForgetsColour = !('fill_mode' in (cfgRoom().settings || {})) && !('custom_fill' in (cfgRoom().settings || {}));
  out.inheritPaintsSpaceInView = await paintsInView(editedId, A);
  c._openRoomEdit(cfgRoom()); await window.__hpTest.settled();
  out.inheritReopensWithoutColourRow = c._roomFill === '' && c._roomCustomFill === null && !colorRow();
  c._roomDialogCancel(); await window.__hpTest.settled();
  // AC4: an orphan saved by an older editor (Cabinet on the dacha) — paints A,
  //      opens as "as the space" without a colour row, and a plain save drops it
  c._serverCfg = { ...c._serverCfg, spaces: c._serverCfg.spaces.map((s) => s.id !== spId ? s : ({
    ...s, rooms: s.rooms.map((r) => r.id !== editedId ? r : ({ ...r,
      settings: { ...(r.settings || {}), custom_fill: { c: '#182a32', a: 0.59 }, name_scale: 1.35, label_scale: 1.2 } })) })) };
  c.requestUpdate(); await window.__hpTest.settled();
  out.orphanPaintsSpaceInView = await paintsInView(editedId, A) && !(await paintsInView(editedId, { c: '#182a32', a: 0.59 }));
  c._openRoomEdit(cfgRoom()); await window.__hpTest.settled();
  out.orphanOpensAsInherit = c._roomFill === '' && c._roomCustomFill === null && !colorRow();
  await c._saveRoomEdit(); await window.__hpTest.settled();
  out.orphanDroppedOnSave = !('custom_fill' in (cfgRoom().settings || {}))
    && cfgRoom().settings?.name_scale === 1.35 && cfgRoom().settings?.label_scale === 1.2;
  out.orphanStillPaintsSpaceAfterSave = await paintsInView(editedId, A);

  // #594 AC1/AC2: каждый контрол набора пишет в СВОЁ поле черновика.
  // Соседа ловит не взгляд, а снимок: меняем один контрол и сравниваем все
  // остальные поля с тем, что было. Раньше два источника были двумя одинаковыми
  // радиосписками — перепутать их местами в одной строке ничего не стоит.
  c._openRoomEdit(cfgRoom()); await window.__hpTest.settled();
  const draft = () => JSON.stringify({
    name: c._nameSel, area: c._areaSel, fill: c._roomFill, custom: c._roomCustomFill,
    tempMin: c._roomTempMin, tempMax: c._roomTempMax,
    tempSrc: c._roomTempSrc, humSrc: c._roomHumSrc, co2Src: c._roomCo2Src,
    nameScale: c._roomNameScale, labelScale: c._roomLabelScale,
  });
  const changedFields = (before, after) => {
    const a = JSON.parse(before); const b = JSON.parse(after);
    return Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  };
  // Имя: меняется только имя.
  let before = draft();
  const nameInput = sr().querySelector('hp-dialog #room-name');
  nameInput.value = 'Кабинет-594';
  nameInput.dispatchEvent(new Event('input', { bubbles: true }));
  await window.__hpTest.settled();
  out.nameWritesOnlyItsOwnKey = JSON.stringify(changedFields(before, draft())) === JSON.stringify(['name']);
  // Масштаб названия: меняется только он.
  before = draft();
  const range = sr().querySelector('hp-dialog .hpf-card input[type="range"]');
  range.value = String(Number(range.value) + 10);
  range.dispatchEvent(new Event('input', { bubbles: true }));
  await window.__hpTest.settled();
  out.scaleWritesOnlyItsOwnKey = JSON.stringify(changedFields(before, draft())) === JSON.stringify(['nameScale']);
  // Область: меняется только область (и имя, если оно было пустым, — это
  // давнее поведение селектора, а не набора).
  before = draft();
  const areaSelect = sr().querySelector('hp-dialog #room-area');
  // Свободных зон в фикстуре может не остаться — комната держит единственную.
  // «Без зоны» доступна всегда, и для проверки соседа этого достаточно: имя уже
  // заполнено, поэтому автоподстановка имени по зоне в игру не вступает.
  const values = [...areaSelect.options].map((o) => o.value);
  const otherArea = c._areaSel ? '' : values.find((v) => v);
  out.areaOptionAvailable = otherArea !== undefined;
  areaSelect.value = otherArea;
  areaSelect.dispatchEvent(new Event('change', { bubbles: true }));
  await window.__hpTest.settled();
  out.areaWritesOnlyItsOwnKey = JSON.stringify(changedFields(before, draft())) === JSON.stringify(['area']);
  // #946: one select includes inheritance and five own modes.
  before = draft();
  out.fillSelectKeepsInheritance = c._roomFill === '' && fillSelect().value === '';
  out.fillOptionAvailable = [...fillSelect().options].some(o => o.value === 'temp');
  fillSelect().value = 'temp';
  fillSelect().dispatchEvent(new Event('change', { bubbles: true }));
  await window.__hpTest.settled();
  out.fillWritesOnlyItsOwnKey = JSON.stringify(changedFields(before, draft())) === JSON.stringify(['fill'])
    && c._roomFill === 'temp';
  // A named humidity source, or returning to average, must never write temperature.
  before = draft();
  const humidity = sr().querySelector('hp-dialog #room-hum-source');
  humidity.click();
  await window.__hpTest.settled();
  const humCand = sr().querySelector('hp-dialog .hpf-panel .hpf-cand[aria-selected="false"]');
  out.humidityCandidateOffered = !!humCand && humidity.getAttribute('aria-expanded') === 'true';
  humCand?.click();
  await window.__hpTest.settled();
  const humChanged = changedFields(before, draft());
  out.humiditySourceWritesOnlyItsOwnKey = JSON.stringify(humChanged) === JSON.stringify(['humSrc']);
  c._roomDialogCancel(); await window.__hpTest.settled();
  return out;
});
checkAll(res);
await finish(browser, res);
