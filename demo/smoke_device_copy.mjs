import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
// #935: native editor context menu, real persisted wire pair and cold reader.
import { launch, check, checkAll, finish } from './serve.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
const { page, browser } = await launch({ width: 2000, height: 1000 });
await prepareDesktopControls(page);
page.on('pageerror',error=>console.error('copy-page-error',error.message));
let card = page.locator('houseplan-card');
await page.evaluate(async () => {
  const c = window.__card;
  await window.__hpTest.waitForWrites();
  const devices = [...c._devices];
  window.__copyAuto = devices.find(d => d.space === c._space && d.primary?.startsWith('light.'));
  const auto = window.__copyAuto;
  if (!auto) throw new Error('copy fixture needs an actual HA light');
  await window.__hpTest.setServerConfig(cfg => {
    cfg.markers = devices.filter(d => d.id !== auto.id).map(d => ({ ...d.marker, id: d.id,
      binding: d.marker?.binding || `${d.bindingKind}:${d.bindingRef}`, hidden: true }));
    cfg.markers.push({ id: 'v_source', binding: 'virtual', space: c._space, name: 'Copy lamp 4',
      room_id: cfg.spaces.find(s => s.id === c._space).rooms[0].id,
      is_light: true, tap_action: 'toggle', icon: 'mdi:desk-lamp', controls: [auto.primary],
      description: 'Independent original', glow_color: { c: '#123456', bri: .5 } },
    { id: 'v_controller', binding: 'virtual', space: c._space, name: 'Controller', controls: ['marker:v_source', auto.primary] },
    { id: 'v_led', binding: 'virtual', space: c._space, name: 'Strip', is_light: true, icon: 'mdi:led-strip-variant', height_cm: 136 },
    { id: 'v_taken', binding: 'virtual', space: c._space, name: 'Copy lamp 2', hidden: true });
    cfg.spaces.find(s => s.id === c._space).led_strips = [{ id: 'copy-led', marker: 'v_led', points: [[.25,.65],[.55,.65],[.55,.75]] }];
    return cfg;
  });
  await window.__hpTest.setLayout(layout => ({ ...layout,
    v_source: { s: c._space, x: .3, y: .35 }, v_controller: { s: c._space, x: .7, y: .35 },
    [auto.id]: { s: c._space, x: .5, y: .35 } }));
  await window.__hpTest.setMode('devices');
  window.__copyWrites = [];
  const original = c.hass.callWS;
  c.hass = { ...c.hass, callWS: async message => {
    if (message.type === 'houseplan/marker/copy') {
      window.__copyWrites.push(structuredClone(message));
      const fault = window.__copyFault; window.__copyFault = null;
      if (fault === 'reject') throw Object.assign(new Error('copy rejected'), { code: 'conflict' });
      if (fault === 'hold') await new Promise(resolve => { window.__copyRelease = resolve; });
      const reply = await original(message);
      if (fault === 'lost') throw new Error('reply lost after acceptance');
      return reply;
    }
    const reply=await original(message);
    return message.type==='houseplan/config/get'?{...reply,can_write:window.__copyWriter!==false}:reply;
  } };
});
const settled = () => page.waitForFunction(() => !window.__card._devicePositionBusy
  && !window.__card._modeTransitionBusy && !window.__card._modeTransitionPreparing);
await settled();
await card.locator('[data-hp="zoom-fit"]').click();
const snapshot = () => page.evaluate(async () => {
  const c = window.__card, cfg = await c.hass.callWS({ type: 'houseplan/config/get' });
  const layout = await c.hass.callWS({ type: 'houseplan/layout/get' });
  return { cfg: cfg.config, layout: layout.layout, cr: cfg.rev, lr: layout.rev,
    writes: window.__copyWrites.length, services: window.__serviceCalls.length, toast: c._toast };
});
// Exit animations retain an inert surface in the DOM. LED commands may
// open in the generic editor target menu; follow only the active copy action.
const activeMenu = card.locator('.hpf-context-menu:not([inert])');
const copyAction = activeMenu.locator('[data-hp="device-copy"]');
const open = async id => {
  const target=card.locator(`[data-hp="device"][data-id="${id}"], [data-hp="led-device-select"][data-id="${id}"]`);
  if(await target.evaluate(el=>el.tagName.toLowerCase()==='path')) {
    // SVG horizontal strokes have zero DOM bbox height but are painted/hittable.
    const point=await target.evaluate(el=>{const p=el.getPointAtLength(el.getTotalLength()/2);
      const s=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM());return{x:s.x,y:s.y};});
    // #1992: page.mouse.click sends the move and the press together, and Chromium
    // then drops pointerdown over the strip. Separate steps deliver a real press.
    await page.mouse.move(point.x,point.y);
    await page.mouse.down({button:'right'});await page.mouse.up({button:'right'});
  } else await target.click({ button: 'right' });
  try { await copyAction.waitFor({ state: 'visible', timeout: 5000 }); }
  catch(error) {
    console.log('copy-menu-diagnostic',await page.evaluate(id=>{
      const c=window.__card;return {id,mode:c._mode,load:c._loadOk,norm:c._norm,canEdit:c._canEdit,kiosk:c._kiosk,
        busy:c._devicePositionBusy,drag:!!c._deviceDrag,device:c._devices.find(d=>d.id===id),menu:c._editorRuntime?.deviceCopy?.menu};
    },id));throw error;
  }
};
const copy = async id => { await open(id); await copyAction.click(); await settled(); };
const before = await snapshot();
await open('v_source');
check('four-ordered-menu-items', await activeMenu.locator('[role="menuitem"]').count(), 4);
check('copy-label', await copyAction.innerText(), 'Copy device');
check('menu-inside-viewport', await activeMenu.evaluate(el => {
  const r = el.getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
}), true);
await page.keyboard.press('Escape');
check('escape-closes-without-creating', await card.locator('[data-hp="device-context-menu"]:not([inert])').count(), 0);
check('escape-restores-device-focus', await card.locator('[data-hp="device"][data-id="v_source"]').evaluate(el => el.getRootNode().activeElement === el), true);
await open('v_source'); await card.locator('[data-hp="zoom-fit"]').click();
check('outside-closes-menu', await card.locator('[data-hp="device-context-menu"]:not([inert])').count(), 0);
await copy('v_source');
const first = await snapshot(), newMarker = first.cfg.markers.find(m => !before.cfg.markers.some(old => old.id === m.id));
if (!newMarker) throw new Error(`copy command created nothing: ${JSON.stringify({writes:first.writes,toast:first.toast,cr:first.cr,lr:first.lr})}`);
checkAll({ oneVirtualCopy: !!newMarker && newMarker.binding === 'virtual' && first.cfg.markers.length === before.cfg.markers.length + 1,
  firstHoleNotNext: newMarker?.name === 'Copy lamp 3', incomingAppended: first.cfg.markers.find(m=>m.id==='v_controller').controls.join('|') === [...before.cfg.markers.find(m=>m.id==='v_controller').controls,`marker:${newMarker?.id}`].join('|'),
  outgoingKept: JSON.stringify(newMarker?.controls) === JSON.stringify(before.cfg.markers.find(m=>m.id==='v_source').controls),
  originalUnchanged: JSON.stringify(first.cfg.markers.find(m=>m.id==='v_source'))===JSON.stringify(before.cfg.markers.find(m=>m.id==='v_source')),
  originalPositionUnchanged: JSON.stringify(first.layout.v_source)===JSON.stringify(before.layout.v_source),
  oneWrite: first.writes===before.writes+1, noServiceFromMenuOrCopy:first.services===before.services,
  copiedRoom:newMarker?.room_id===before.cfg.markers.find(m=>m.id==='v_source').room_id });
await copy(newMarker.id);
check('copy-numbered-source-reuses-same-series', (await snapshot()).cfg.markers.at(-1).name, 'Copy lamp 5');

const auto = await page.evaluate(() => ({ id: window.__copyAuto.id, icon: window.__copyAuto.icon, name: window.__copyAuto.name }));
await copy(auto.id);
const autoCopy = (await snapshot()).cfg.markers.at(-1);
checkAll({ autoSourceHadNoMarker:!before.cfg.markers.some(m=>m.id===auto.id), autoCopyVirtual:autoCopy.binding==='virtual',
  autoIconPinned:autoCopy.icon===auto.icon, autoRoleAlways:autoCopy.is_light===true,
  ownSelectorsAbsent:!('light_entity' in autoCopy)&&!('toggle_entity' in autoCopy), manualBrightness:typeof autoCopy.glow_color?.bri==='number' });

const ledBefore = await snapshot(); await copy('v_led'); const ledAfter = await snapshot();
const ledCopy = ledAfter.cfg.markers.at(-1);
const ledOriginal = ledBefore.cfg.spaces.find(space => space.id === ledCopy.space).led_strips[0];
const savedStrips = ledAfter.cfg.spaces.find(space => space.id === ledCopy.space).led_strips;
const copiedStrip = savedStrips.find(strip => strip.marker === ledCopy.id);
const near = (a, b) => Math.abs(a - b) < 1e-9;
const position = ledAfter.layout[ledCopy.id];
checkAll({
  ledOriginalUnchanged: JSON.stringify(savedStrips.find(strip => strip.marker === 'v_led')) === JSON.stringify(ledOriginal),
  ledCopyHasSeparateShape: !!copiedStrip && copiedStrip.id !== ledOriginal.id,
  ledCopyShapeTranslated: copiedStrip?.points.length === ledOriginal.points.length
    && copiedStrip.points.every((point, i) => point.every((value, axis) =>
      near(value - copiedStrip.points[0][axis], ledOriginal.points[i][axis] - ledOriginal.points[0][axis]))),
  ledCopySameHeight: ledCopy.height_cm === 136,
  ledCopyRendersAsStrip: await card.locator(`.led-select-hit[data-id="${ledCopy.id}"]`).count() === 1,
  ledOriginalStillStrip: await card.locator('.led-select-hit[data-id="v_led"]').count() === 1,
  // Half the original length (.30 + .10) lies .20 from the first point on the horizontal leg.
  ledCopyAtSavedPosition: !!copiedStrip && near(copiedStrip.points[0][0] + .20, position.x)
    && near(copiedStrip.points[0][1], position.y),
  ledCopyOffsetFromOriginal: !near(position.x, .45) || !near(position.y, .65),
});

// A Linux context-menu sequence may finish without a scene pointerup. The
// completed LED command must leave no pan owner for a later buttons=0 move.
const viewportAfterLed = await page.evaluate(() => JSON.stringify(window.__card._view));
const sourceBox = await card.locator('[data-hp="device"][data-id="v_source"]').boundingBox();
await page.mouse.move(sourceBox.x + sourceBox.width / 2, sourceBox.y + sourceBox.height / 2);
if (!check('led-context-menu-retires-scene-pan', await page.evaluate(() => JSON.stringify(window.__card._view)), viewportAfterLed)) {
  await finish(browser); process.exit(1); // A later target is no longer visible after this failed invariant.
}

// #1992: the scene's own pointerup hides a pan started by the press, so hold the
// button: moving off the strip must leave the plan where it is.
const strip = await card.locator('.led-select-hit[data-id="v_led"]').evaluate(el => {
  const p = el.getPointAtLength(el.getTotalLength() / 2);
  const s = new DOMPoint(p.x, p.y).matrixTransform(el.getScreenCTM()); return { x: s.x, y: s.y };
});
await page.mouse.move(strip.x, strip.y);
await page.evaluate(() => { window.__ledPress = 0;
  window.addEventListener('pointerdown', event => { if (event.button === 2) window.__ledPress++; }, { capture: true, once: true }); });
await page.mouse.down({ button: 'right' });
await page.mouse.move(strip.x - 60, strip.y - 60, { steps: 4 });
const heldView = await page.evaluate(() => JSON.stringify(window.__card._view));
await page.mouse.up({ button: 'right' });
check('led-held-press-reached-the-page', await page.evaluate(() => window.__ledPress), 1);
if (!check('led-held-press-does-not-pan', heldView, viewportAfterLed)) {
  await finish(browser); process.exit(1);
}
await page.keyboard.press('Escape');

// #935: the shared editor input stops the right button before the device; the
// middle one reaches it and must not arm a drag.
{
  await settled();
  const before = await snapshot();
  const box = await card.locator('[data-hp="device"][data-id="v_source"]').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y); await page.mouse.down({ button: 'middle' });
  await page.mouse.move(x + 40, y + 20, { steps: 4 });
  check('middle-button-does-not-arm-a-drag', await page.evaluate(() => window.__card._deviceDrag === null));
  await page.mouse.up({ button: 'middle' }); await settled();
  check('middle-button-keeps-position', (await snapshot()).layout, before.layout);
}

// Stale menu, current permission and a real rejected transport all preserve the pair.
await open('v_source');
const staleAction = await copyAction.elementHandle();
await page.evaluate(async()=>{await window.__hpTest.setServerConfig(cfg=>({...cfg,settings:{...cfg.settings,copy_fixture:1}}));});
const staleBefore = await snapshot();
// Keep the exact old owner: a queued click must not retarget a newer action.
await staleAction.evaluate(button=>button.click()); await staleAction.dispose(); await settled();
check('stale-config-menu-no-write',(await snapshot()).writes,staleBefore.writes);
await open('v_source');
await page.evaluate(async()=>{window.__copyWriter=false;await window.__hpTest.setServerConfig(cfg=>cfg);});
await copyAction.waitFor({state:'hidden'});
check('permission-loss-closes-menu-no-write',(await snapshot()).writes,staleBefore.writes);
await page.evaluate(async()=>{window.__copyWriter=true;await window.__hpTest.setServerConfig(cfg=>cfg);await window.__hpTest.setMode('devices');});
await settled();
await page.evaluate(()=>{window.__copyFault='reject';});
const rejectedBefore=await snapshot();await copy('v_source');const rejectedAfter=await snapshot();
checkAll({ rejectedNoMarker:JSON.stringify(rejectedBefore.cfg)===JSON.stringify(rejectedAfter.cfg),
  rejectedNoPosition:JSON.stringify(rejectedBefore.layout)===JSON.stringify(rejectedAfter.layout), rejectedNoSuccess:rejectedAfter.toast!=='Copy created' });

await page.evaluate(()=>{window.__copyFault='hold';});
const heldBefore=await snapshot();await open('v_source');
await copyAction.click();
await page.waitForFunction(()=>typeof window.__copyRelease==='function');
await card.locator('[data-hp="device"][data-id="v_source"]').click({button:'right'});
check('pending-copy-cannot-open-second-command',await card.locator('.hpf-context-menu:not([inert]) [data-hp="device-copy"]').count(),0);
await page.evaluate(()=>window.__copyRelease());await settled();
check('pending-copy-one-write',(await snapshot()).writes,heldBefore.writes+1);

await page.evaluate(()=>{window.__copyFault='lost';});
const lostBefore=await snapshot();await copy('v_source');const lostAfter=await snapshot();
checkAll({ lostReplyOneWrite:lostAfter.writes===lostBefore.writes+1, lostReplyOneMarker:lostAfter.cfg.markers.length===lostBefore.cfg.markers.length+1,
  acceptedAfterLostReply:lostAfter.toast==='Copy created', lostReplyCopyHasPosition:!!lostAfter.layout[lostAfter.cfg.markers.at(-1).id] });

await open('v_source'); await page.evaluate(()=>window.__hpTest.setMode('view'));
await settled();
check('mode-change-closes-menu',await card.locator('[data-hp="device-context-menu"]:not([inert])').count(),0);
const viewBefore=(await snapshot()).writes;
await card.locator('[data-hp="device"][data-id="v_source"]').click({button:'right'});
check('view-keeps-more-info-not-copy-menu',await copyAction.count(),0);
check('view-context-no-copy-write',(await snapshot()).writes,viewBefore);
await page.keyboard.press('Escape');
await settled();

// A fresh card reads the saved fixture pair, not the optimistic old card objects.
await page.evaluate(()=>window.__hpTest.waitForWrites());
await page.evaluate(()=>{
  const old=window.__card;
  const next=document.createElement('houseplan-card');next.setConfig({type:'custom:houseplan-card',icon_size:3.4});
  window.__copyCold=next;old.parentNode.append(next);next.hass=old.hass;
});
await page.waitForFunction(()=>window.__copyCold._loadOk&&window.__copyCold._devices.some(d=>d.name==='Copy lamp 3'));
await page.evaluate(()=>{const old=window.__card;window.__card=window.__copyCold;old.remove();});
await page.evaluate(()=>window.__hpTest.setMode('devices'));await settled();
check('cold-reader-retains-independent-virtual-copy',await page.evaluate(id=>{
  const c=window.__card,d=c._devices.find(d=>d.id===id);return d?.bindingKind==='virtual'&&d.name==='Copy lamp 3'&&!!c._layout[id];
},newMarker.id),true);
await card.locator(`.led-select-hit[data-id="${ledCopy.id}"]`).waitFor({ state: 'attached' });
check('cold-reader-retains-strip-height', await page.evaluate(id =>
  window.__card._devices.find(device => device.id === id)?.marker.height_cm, ledCopy.id), 136);
await card.locator(`[data-hp="device"][data-id="${newMarker.id}"]`).click();
await card.locator('[data-field="properties-settings"]').click();
await card.locator('#marker-name').fill('Changed copy only');
await card.locator('[data-hp="dialog-confirm"]').click();
await page.evaluate(()=>window.__hpTest.waitForWrites());
const final=await snapshot();
check('editing-copy-does-not-rename-original',final.cfg.markers.find(m=>m.id==='v_source').name,'Copy lamp 4');
check('editing-copy-persists',final.cfg.markers.find(m=>m.id===newMarker.id).name,'Changed copy only');
check('all-copy-actions-service-free',final.services,before.services);
mkdirSync('artifacts/935',{recursive:true});
writeFileSync('artifacts/935/copied-plan.json',JSON.stringify({config:final.cfg,layout:final.layout},null,2));
await finish(browser);
