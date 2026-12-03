import {headerActionTarget} from './helpers/header-actions.mjs';
import { launch, check, checkAll, finish } from './serve.mjs';
// #997: wide tabs are an explicit >1024px card contract, not the default viewport.
const { page, browser } = await launch({width:1800,height:900});
await page.evaluate(()=>{document.querySelector('#host').style.width='calc(100% - 16px)';});
await page.waitForFunction(()=>window.__card.renderRoot.querySelector('.tabs:not(.compact-spaces) .tabedit'));
const res = await page.evaluate(async () => {
  const out = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  const gears = () => sr().querySelectorAll('.tab .tabedit').length;
  // шестерёнки видны во всех трёх режимах
  out.viewGears = gears() > 0;
  c._setMode('plan'); await c.updateComplete;
  out.planGears = gears() > 0;
  c._setMode('devices'); await c.updateComplete;
  out.devGears = gears() > 0;
  c._setMode('view'); await c.updateComplete;
  // выравнивание: центр иконки ~ центру текста таба
  const tab = sr().querySelector('.tab');
  const icon = tab.querySelector('.tabedit');
  const tb = tab.getBoundingClientRect(), ib = icon.getBoundingClientRect();
  const tabMid = tb.top + tb.height / 2, iconMid = ib.top + ib.height / 2;
  out.alignDelta = Math.abs(tabMid - iconMid);
  out.aligned = out.alignDelta <= 1.5;
  // клик по шестерёнке в Просмотре открывает диалог пространства и не переключает таб
  const cur = c._space;
  icon.click(); await c.updateComplete;
  out.dialogOpens = !!c._spaceDialog;
  out.tabNotSwitched = c._space === cur;
  c._spaceDialog = null; await window.__hpTest.settled();
  // «+» — навигационное действие, а не инструмент редактора плана
  // (владелец 2026-08-04): кнопка есть во ВСЕХ режимах и кликабельна.
  const addBtn = () => sr().querySelector('.tab.tabadd');
  const hittable = () => {
    const b = addBtn();
    if (!b) return 'нет кнопки';
    const r = b.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) return `кнопка ${r.width}x${r.height}px`;
    const hit = sr().elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit && hit.closest && hit.closest('.tab.tabadd') === b ? true : 'перекрыта';
  };
  out.addInView = hittable();
  for (const m of ['plan', 'devices', 'decor']) {
    c._setMode(m); await c.updateComplete;
    out['addIn_' + m] = hittable();
  }
  c._setMode('view'); await c.updateComplete;
  // …и открывает именно диалог СОЗДАНИЯ
  const b0 = addBtn();
  if (b0) { b0.click(); await c.updateComplete; }
  out.addOpensCreate = !!c._spaceDialog && c._spaceDialog.mode === 'create';
  c._spaceDialog = null; await window.__hpTest.settled();
  return out;
});
// значения зафиксированы прогоном на v1.43.1 и сверены с кодом (audit T1)
checkAll(res, {
  "alignDelta": 0,
});

// киоск — витрина: редактирование недоступно, кнопки «+» нет ВООБЩЕ
// (display:none у .hdr не считается: скрытый в DOM узел всё ещё кликабелен
// программно и всё ещё ловится автотестами как «есть»)
await page.evaluate(() => {
  const c = document.createElement('houseplan-card');
  c.setConfig({ type: 'custom:houseplan-card', kiosk: true, cycle: 0 });
  c.hass = window.__mkHass();
  c.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:700px;z-index:99';
  document.body.appendChild(c);
  window.__smokeKioskCard = c;
});
await page.waitForFunction(() => {
  const c = window.__smokeKioskCard;
  const sr = c && (c.shadowRoot || c.renderRoot);
  return !!sr?.querySelector('ha-card');
});
const kio = await page.evaluate(() => {
  const out = {};
  const c = window.__smokeKioskCard;
  const sr = c.shadowRoot || c.renderRoot;
  out.kioskNoAddButton = !sr.querySelector('.tab.tabadd');
  c.remove();
  delete window.__smokeKioskCard;
  return out;
});
for (const [k, v] of Object.entries(kio)) check(k, v);

// #997: compact navigation has one separate gear for the selected space.
const compact={};
for(const mode of ['view','plan','devices','decor']) {
  await page.evaluate(mode=>window.__hpTest.setMode(mode),mode);
  let phase;
  for (const width of [600, 640, 680, 720, 760, 800, 840, 880, 920]) {
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>window.__hpTest.settled());
    phase=await page.locator('houseplan-card .hdr').getAttribute('data-panel-flow');
    if (phase==='4'||phase==='5') break;
  }
  if (phase!=='4'&&phase!=='5') throw Error('Compact navigation phase was not observed in '+mode);
  await page.locator('houseplan-card [data-hp="space-select"]').waitFor({state:'visible'});
  compact[`compactGear_${mode}`]=await page.locator('houseplan-card [data-hp="space-settings"]').evaluate(el=>{
    const r=el.getBoundingClientRect();return el.classList.contains('compact-space-settings')&&r.width===44&&r.height===44;
  });
}
await page.evaluate(()=>window.__hpTest.setMode('view'));await page.evaluate(()=>window.__hpTest.settled());
const compactSpace=await page.evaluate(()=>window.__card._space);
await page.locator('houseplan-card [data-hp="space-settings"]').click();
await page.locator('houseplan-card hp-dialog[data-kind="space"]').waitFor({state:'visible'});
compact.compactGearOpensCurrent=await page.evaluate(space=>window.__card._space===space&&window.__card._spaceDialog?.spaceId===space,compactSpace);
await page.locator('houseplan-card hp-dialog[data-kind="space"] [data-hp="dialog-cancel"]').first().click();
await page.evaluate(()=>window.__hpTest.settled());
for(const [key,value] of Object.entries(compact))check(key,value);

// мобильный вид (#616): ряд вкладок не выезжает за карточку, а «+» на ≤ 480 px
// живёт в меню шестерёнки — пункт есть, внутри карточки и попадает под палец.
await page.setViewportSize({ width: 390, height: 760 });
const narrow = await page.locator('houseplan-card .head').evaluate(head=>({
  narrowNoHOverflow:head.scrollWidth<=head.clientWidth+1,
}));
const narrowAdd=await headerActionTarget(page.locator('houseplan-card'),'space-add');
narrow.narrowAddPresent=await narrowAdd.isVisible();
narrow.narrowAddInsideCard=await narrowAdd.evaluate(btn=>{
 const br=btn.getBoundingClientRect(),cr=window.__card.renderRoot.querySelector('ha-card').getBoundingClientRect();
 return br.right<=cr.right+1&&br.left>=cr.left-1;
});
narrow.narrowAddHittable=await narrowAdd.evaluate(btn=>{
 const r=btn.getBoundingClientRect(),root=btn.getRootNode();
 return root.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('button')===btn;
});
await narrowAdd.click();await page.locator('houseplan-card hp-dialog[data-kind="space"]').waitFor({state:'visible'});
narrow.narrowAddOpensCreate=await page.evaluate(()=>window.__card._spaceDialog?.mode==='create');
for (const [k, v] of Object.entries(narrow)) check(k, v);

await finish(browser, { ...res, ...kio, ...compact, ...narrow });
