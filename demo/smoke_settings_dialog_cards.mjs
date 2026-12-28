// #598: три диалога настроек собраны в карточки-группы. Свидетель отдельный, а
// не дописанный к существующим: девять смоков с `.srcrow` объявлены в ТЗ
// неприкосновенными (AC2), и правка любого из них стоила бы ревью опоры —
// отличить «свидетель поправлен под новую разметку» от «свидетель ослаблен под
// сломанный код» по диффу такого файла нельзя.
//
// Здесь проверяется то, чего раньше не проверял никто: состав карточек,
// клавиатура новых сегментов, размер цели и — главное — что два сообщения о
// СОСТОЯНИИ остались на виду, а не уехали под «?» заодно с пояснениями (К5).
import { launch, checkAll, finish } from './serve.mjs';

const { page, browser } = await launch();
const out = await page.evaluate(async () => {
  const o = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const cards = () => [...sr().querySelectorAll('hp-dialog .hpf-card')];
  const headings = () => cards().map((card) => card.querySelector('.hpf-head h3')?.textContent.trim());

  // #2036: the global dialog keeps installation controls, not floor lighting.
  c._openSettingsDialog(); await c.updateComplete;
  o.generalCardsInOrder = JSON.stringify(headings()) === JSON.stringify([
    'Display', 'Temperature and Zigbee fills', 'Zigbee diagnostics', 'External screens', 'Backups and maintenance',
  ]);
  o.everyGeneralCardHasContent = cards().every(card => card.querySelector('.hpf-body > *'));
  o.noDuplicateBackgroundOrLighting = !sr().querySelector('[name="gs-bg-mode"], [name="gs-sun-rays"]');
  c._settingsDialog = null; await window.__hpTest.settled();

  c._openSpaceDialog('edit', c._space); await c.updateComplete;
  o.spaceCardsInOrder = JSON.stringify(headings()) === JSON.stringify([
    'Plan', 'Room appearance', '3D settings', 'Lighting', 'Names and readings', 'Background',
  ]);
  sr().querySelector('[data-section-target="background"]').click(); await c.updateComplete;
  const bg = sr().querySelector('hp-dialog select[name="space-bg-mode"]');
  o.bgSelectHasNameAndOptions = !!bg?.getAttribute('aria-label') && bg.options.length === 4;
  const trigger=bg.closest('hp-settings-select').shadowRoot.querySelector('button');
  o.bgSelectTargetIsBigEnough=trigger.getBoundingClientRect().height>=42;
  trigger.focus();o.bgSelectTakesFocus=trigger.getRootNode().activeElement===trigger;
  const before = c._spaceDialog.bgMode, north = c._spaceDialog.northDeg;
  bg.value = before === 'daynight' ? 'static' : 'daynight';
  bg.dispatchEvent(new Event('change',{bubbles:true})); await c.updateComplete;
  o.bgSelectWritesItsOwnKey = c._spaceDialog.bgMode !== before && c._spaceDialog.northDeg === north;
  sr().querySelector('[data-section-target="lighting"]').click(); await c.updateComplete;
  const spaceInput = (id, value) => {
    const field = sr().querySelector(`hp-dialog #space-${id}`);
    field.value = value; field.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const save = () => sr().querySelector('hp-dialog[data-kind="space"] [data-hp="dialog-confirm"]');
  const light = () => c._spaceDialog;
  spaceInput('glow-radius','4.5'); await c.updateComplete;
  o.glowRadiusWrites = light().glowRadiusCm === 450;
  spaceInput('glow-radius',''); await c.updateComplete;
  o.invalidGlowKeepsOldValueButBlocksSave = light().glowRadiusCm === 450 && light().glowRadiusInput === '' && save().disabled;
  spaceInput('glow-radius','4.5'); await c.updateComplete;
  spaceInput('north-deg','400'); await c.updateComplete;
  o.invalidNorthBlocksSave = light().northDegInput === '400' && save().disabled;
  spaceInput('north-deg','45'); await c.updateComplete;
  o.northWritesWithoutReset = light().northDeg === 45;
  spaceInput('north-deg',''); await c.updateComplete;
  o.emptyNorthStaysUnset = light().northDeg === null && light().northDegInput === '';
  const glow = light().lightColors.glow_light;
  sr().querySelector('[data-field="space-glow-color"]').dispatchEvent(new CustomEvent('hp-color-opacity-change',
    {detail:{color:glow.c,opacity:.4},bubbles:true,composed:true})); await c.updateComplete;
  o.glowPlateOpacityWritesOwnKey = light().lightColors.glow_light.a === .4 && light().lightColors.glow_light.c === glow.c;
  c._spaceDialog = { ...c._spaceDialog, sunRays: true, northDeg: 0 };
  // The missing-sun status stays visible rather than becoming help text.
  const states = { ...c.hass.states };
  delete states['sun.sun'];
  c.hass = { ...c.hass, states };
  await c.updateComplete;
  const sunNote = [...sr().querySelectorAll('hp-dialog .hpf-callout')]
    .find((node) => node.textContent.includes('No sun.sun data'));
  o.sunMissingStaysVisible = !!sunNote && sunNote.getBoundingClientRect().height > 0
    && !sr().querySelector('hp-dialog hp-help[data-help-key="space.no_sun.help"]');
  sr().querySelector('[data-section-target="basics"]').click(); await c.updateComplete;
  const spaceSelects=[...sr().querySelectorAll('hp-dialog select[name]')];
  o.spaceHasNamedChoiceLists=spaceSelects.length>=6 && spaceSelects.every(select=>!!select.getAttribute('aria-label'));
  const zeroBefore=c._spaceDialog.zeroWallStyle,titleBefore=c._spaceDialog.title;
  const select=sr().querySelector('select[name="space-zero-wall-style"]');
  select.value=zeroBefore==='solid'?'dashed':'solid';select.dispatchEvent(new Event('change',{bubbles:true}));await c.updateComplete;
  o.zeroWallSelectWritesItsOwnKey=c._spaceDialog.zeroWallStyle!==zeroBefore&&c._spaceDialog.title===titleBefore;
  c._spaceDialog = null; await window.__hpTest.settled();

  return o;
});
await finish(browser, checkAll(out));
