// #1893, #1914: real pointer sequences, real SVG hit regions and configured fixture writes.
import assert from 'node:assert/strict';
import { launch, checkAll, finish, requirePinnedBrowser } from './serve.mjs';
import { currentGraphFixture } from '../test/helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';
import { fitVisibleView } from './helpers/view-controls.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { waitForUiKitPaint } from './helpers/ui-kit-paint.mjs';

requirePinnedBrowser('1893-editor-targets');
const { browser, page } = await launch({ width: 1800, height: 900 }, 1, [], { reducedMotion: 'reduce' });
page.setDefaultTimeout(7500);
await prepareDesktopControls(page);
await page.addStyleTag({ content:'#host{width:100%;padding:0;margin:0}' });
const card = page.locator('houseplan-card');
const menus = card.locator('.hpf-context-menu:not([inert])');
const choice = card.locator('[data-hp="editor-hit-choices"]');
const facts = {};
const imageAsset = "e".repeat(64);
const shape = (id, x, y, w, h, extra = {}) => ({ id, kind: 'rect', x, y, w, h, color: '#67a', fill: true, fill_opacity: 1, fill_color: '#abc', ...extra });
const legacy = { model_version: 10, settings: {}, markers: [
  { id: 'm-small', binding: 'virtual', name: 'Small marker', space: 'edt', display: 'static_icon', size: .62 },
  { id: 'm-middle', binding: 'virtual', name: 'Middle marker', space: 'edt', display: 'static_icon', size: 1.15 },
  { id: 'm-big', binding: 'virtual', name: 'Big marker', space: 'edt', display: 'static_icon', size: 2 },
  { id: 'm-only', binding: 'virtual', name: 'Single marker', space: 'edt', display: 'static_icon' },
  { id: 'm-hidden', binding: 'virtual', name: 'Hidden marker', space: 'edt', display: 'static_icon', hidden: true },
  { id: 'm-foreign', binding: 'virtual', name: 'Other floor marker', space: 'other', display: 'static_icon' },
  { id: 'led-marker', binding: 'virtual', name: 'Strip marker', space: 'edt', display: 'static_icon', is_light: true },
], spaces: [{
  id: 'edt', title: 'Editors', cell_cm: 5, view_box: [0, 0, 1, .9],
  rooms: [
    { id: 'r', name: 'Room', poly: [[.06,.08],[.92,.08],[.92,.82],[.06,.82]] },
    { id: 'adjacent', name: 'Adjacent room', poly: [[.06,.02],[.92,.02],[.92,.08],[.06,.08]] },
  ],
  openings: [
    { id: 'door', type: 'door', x: .37, y: .08, angle: 0, length: .08 },
    { id: 'window', type: 'window', x: .56, y: .68, angle: 0, length: .08,
      host: { kind: 'partition', id: 'divider', t: .5 } },
  ],
  wall_segments: [
    { id: 'top', a: [.06,.08], b: [.92,.08], cm: 20 },
    { id: 'right', a: [.92,.08], b: [.92,.82], cm: 20 },
    { id: 'bottom', a: [.92,.82], b: [.06,.82], cm: 20 },
    { id: 'left', a: [.06,.82], b: [.06,.08], cm: 20 },
  ],
  partitions: [
    { id: 'segment', a: [.15,.73], b: [.4,.73], cm: 20 },
    { id: 'divider', a: [.46,.68], b: [.66,.68], cm: 20 },
  ],
  wall_columns: [{ id: 'post', center: [.8,.52], shape:'square', cm:50, angle:20 }],
  stairs: [{id:'steps',kind:'straight',x:.73,y:.7,length:.095,width:.055,angle:0,direction:'forward'}],
  roof_windows: [{id:'roof',room_id:'r',x:.82,y:.25,width:.075,height:.04,angle:14,appearance:'outline'}],
  led_strips: [
    {id:'unbound-led',marker:null,points:[[.19,.67],[.29,.67]],active:true},
    {id:'bound-led',marker:'led-marker',points:[[.51,.77],[.62,.77]],active:true},
  ],
  decor: [
    shape('inner',.23,.20,.10,.08), shape('middle',.20,.17,.16,.15), shape('outer',.13,.13,.30,.24),
    shape('identical-a',.55,.14,.12,.12), shape('identical-b',.55,.14,.12,.12),
    shape('part-a',.12,.45,.17,.12), shape('part-b',.24,.49,.18,.12),
    shape('covered',.50,.50,.30,.13), shape('cover-l',.48,.46,.20,.22), shape('cover-r',.66,.47,.18,.22),
    { id: 'alpha-image', kind: 'image', asset_id: imageAsset, x: .46, y: .20, w: .075, h: .0375, opacity: 1 },
    shape('alpha-cover',.454,.19,.053,.06),
    shape('turn-under',.71,.15,.13,.14),
    shape('turned',.74,.19,.075,.075,{kind:'ellipse',angle:36}),
    shape('solo-chair',.46,.34,.075,.09,{kind:'furniture',symbol:'chair'}),
    shape('chair',.63,.37,.075,.11,{kind:'furniture',symbol:'chair'}),
    shape('table',.56,.34,.23,.17,{kind:'furniture',symbol:'table'}),
  ],
},{
  id: 'other', title: 'Other floor', cell_cm: 5, view_box: [0, 0, 1, .9],
  rooms: [{ id: 'other-room', name: 'Other room', poly: [[.06,.08],[.92,.08],[.92,.82],[.06,.82]] }],
}] };
const initialLayout = {
  'm-small': {s:'edt',x:.35,y:.34},
  'm-middle': {s:'edt',x:.35,y:.34},
  'm-big': {s:'edt',x:.35,y:.34},
  'm-only': {s:'edt',x:.65,y:.26},
  'm-hidden': {s:'edt',x:.35,y:.34},
  'm-foreign': {s:'other',x:.35,y:.34},
  'led-marker': {s:'edt',x:.62,y:.77},
};
const migrated = await currentCoordinateFixture({config: legacy, layout: initialLayout});
const fixture = { ...migrated, config: currentGraphFixture(migrated.config) };
const settle = () => page.evaluate(() => window.__hpTest.settled());
const stagePoint = (x,y) => page.evaluate(([x,y]) => {
  const c = window.__card, stage = c.renderRoot.querySelector('[data-hp="stage"]');
  const p = new DOMPoint(x * 5000, y * 5000).matrixTransform(stage.getScreenCTM());
  return {x:p.x,y:p.y};
}, [x,y]);
const bodyPoint = (id, fx = .5, fy = .5) => card.locator('.decorlayer [data-id=' + id + ']').first().evaluate((element, [fx,fy]) => {
  const b = element.getBBox();
  const p = new DOMPoint(b.x + fx*b.width, b.y + fy*b.height).matrixTransform(element.getScreenCTM());
  return {x:p.x,y:p.y};
}, [fx,fy]);
const current = () => menus.first().getAttribute('data-id');
const deviceSelect = () => page.evaluate(() => window.__card._editorRuntime.properties.identity?.objectId ?? window.__card._selId);
const propertySelect = () => page.evaluate(() => window.__card._editorRuntime.properties.identity?.objectId);
const decorSelect = () => page.evaluate(() => window.__card._decorSel);
const escape = async () => { await page.keyboard.press('Escape'); await settle(); assert.equal(await menus.count(),0); };
const mode = async mode => {
  await page.evaluate(async m => {
    await window.__hpTest.setMode(m);
    if (m === 'plan') await window.__hpTest.setTool('select');
  }, mode);
  await waitForUiKitPaint(page);
};
const right = async (pt, expected) => {
  const before = await page.evaluate(() => window.__contextRecords.length);
  await page.mouse.click(pt.x,pt.y,{button:'right'});
  await menus.first().waitFor();
  await settle();
  assert.equal(await menus.count(),1,`menu count for ${expected}`);
  const observed = await page.evaluate(() => window.__contextRecords.at(-1));
  assert.equal(await page.evaluate(() => window.__contextRecords.length), before+1);
  assert.equal(observed.prevented,true,`native menu for ${expected}`);
  assert.equal(await current(), expected);
};
const candidate = id => menus.locator('[data-action="editor-context-candidate"][data-value=' + id + ']');
const alternative = menus.locator('[data-action="editor-context-other-targets"]');
const candidateIDs = () => menus.locator('[data-action="editor-context-candidate"]')
  .evaluateAll(rows => rows.map(row => row.getAttribute('data-value')).sort());
const chooserLabel = count => 'Objects under the pointer (' + count + ')';
const assertChoices = async (trigger, ids) => {
  assert.equal((await trigger.innerText()).trim(), chooserLabel(ids.length));
  await trigger.click();
  assert.deepEqual(await candidateIDs(), [...ids].sort());
};
const singleTarget = async (pt, id, action, selected) => {
  await right(pt,id);
  assert.equal(await alternative.count(),0, 'right click: ' + id);
  assert.equal(await menus.locator('[data-action=' + action + ']').count(),1);
  await escape();
  await page.mouse.click(pt.x,pt.y);
  await settle();
  assert.equal(await choice.count(),0, 'left click: ' + id);
  assert.equal(await selected(), id);
};
const hiddenToggle = card.locator('[data-hp="hidden-devices"]');
const stripMidpoint = id => card.locator('[data-led-select="' + id + '"]').evaluate(node => {
  const p = node.getPointAtLength(node.getTotalLength() / 2).matrixTransform(node.getScreenCTM());
  return {x:p.x,y:p.y};
});
const state = () => page.evaluate(() => ({
  config:JSON.stringify(window.__card._serverCfg), layout:JSON.stringify(window.__card._layout),
  epoch:window.__card._cfgEpoch,
}));
try {
  // Hold just this asset's alpha-decoder callback; its native SVG painting
  // still completes. The two clicks use the same camera and DOM geometry.
  await page.evaluate(()=>{
    const NativeImage=window.Image;
    const pending=[];
    window.__pendingEditorAlpha=pending;
    window.__releaseEditorAlpha=()=>{
      window.Image=NativeImage;
      for (const complete of pending.splice(0)) complete();
    };
    window.Image=new Proxy(NativeImage,{construct(target,args){
      const image=Reflect.construct(target,args);
      Object.defineProperty(image,'onload',{configurable:true,set(handler) {
        image.addEventListener('load',event=>{
          const complete=()=>handler.call(image,event);
          if(image.src.startsWith('data:image/svg+xml')&&image.src.includes('%23ca8'))pending.push(complete);
          else complete();
        },{once:true});
      }});
      return image;
    }});
  });
  await page.evaluate(async ({fixture, imageAsset}) => {
    const c = window.__card;
    c.setConfig({ ...c._config, language:'en' });
    const call = c.hass.callWS.bind(c.hass);
    window.__editorWrites = [];
    const asset = { asset_id: imageAsset, name: 'half-painted.svg', mime: 'image/svg+xml',
      width: 40, height: 20, bytes: 130, url: '/api/houseplan/content/assets/_/' + imageAsset + '.svg', used_by: [] };
    const artwork = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="20" height="20" fill="#ca8"/></svg>';
    c.hass = { ...c.hass, callWS: async message => {
      if (message.type === 'houseplan/assets/resolve') return { assets: [asset], missing: [] };
      if (message.type === 'houseplan/content/sign') return { urls: Object.fromEntries(message.paths.map(path =>
        [path, path === asset.url ? 'data:image/svg+xml,' + encodeURIComponent(artwork) : path])) };
      if (/^houseplan\/(config|layout|plan|geometry)\/(set|update|delete|repair)$/.test(message.type)) {
        window.__editorWrites.push(message.type);
      }
      const result = await call(message);
      return message.type === 'houseplan/config/get'
        ? { ...result, wall_node_move_api:1, wall_node_delete_api:1, decor_assets_api:1, scene_heights_api:1, wall_segment_height_api:1 } : result;
    } };
    await window.__hpTest.setServerConfig(fixture.config);
    await window.__hpTest.setLayout(fixture.layout);
    await window.__hpTest.switchSpace('edt');
    window.__contextRecords = [];
    c.addEventListener('contextmenu', event => {
      const source = event.composedPath().find(node=>node instanceof Element && node.matches('[data-hp="device"]'));
      setTimeout(() => window.__contextRecords.push({ prevented:event.defaultPrevented, pointerType:event.pointerType,
        button:event.button, buttons:event.buttons, detail:event.detail, source:source?.getAttribute('data-id') }),0);
    }, true);
  }, {fixture, imageAsset});
  await fitVisibleView(page);
  await mode('decor');
  await settle();
  let p = await bodyPoint('inner');
  const baseline = await state();
  await page.mouse.move(p.x,p.y);
  assert.equal(await card.locator('.editor-hit-outline').getAttribute('data-id'),'inner');
  await right(p,'inner'); await escape();
  await page.mouse.click(p.x,p.y); await settle();
  assert.equal(await decorSelect(),'inner');
  await choice.click();
  await menus.first().waitFor();
  assert.equal(await menus.locator('[data-action="editor-context-candidate"]').count(),3);
  assert.equal(await candidate('inner').getAttribute('aria-current'),'true');
  await candidate('outer').hover();
  assert.equal(await card.locator('.editor-hit-outline').getAttribute('data-id'),'outer');
  await candidate('outer').click();
  assert.equal(await decorSelect(),'outer');
  assert.deepEqual(await state(),baseline);
  await right(p,'outer');
  await alternative.click(); await candidate('middle').click();
  assert.equal(await current(),'middle'); await escape();
  await page.mouse.move(p.x,p.y); await page.mouse.down(); await page.mouse.move(p.x+32,p.y+18,{steps:5});
  const moved = await page.evaluate(() => window.__card._decorMove?.id);
  assert.equal(moved,'middle'); await page.mouse.up(); await settle();
  facts.nestedThreePointerMenuListAndDrag = true;

  for (const [id, fx, fy] of [['identical-b',.5,.5],['part-b',.1,.1],['turn-under',.26,.31]]) {
    p = await bodyPoint(id,fx,fy);
    await right(p,id); await escape();
    await page.mouse.click(p.x,p.y); await settle();
    assert.equal(await decorSelect(),id);
  }
  p = await bodyPoint('cover-l',.5,.7);
  await right(p,'cover-l'); await assertChoices(alternative,['cover-l','covered']); await candidate('covered').click();
  assert.equal(await current(),'covered'); await escape();
  await page.mouse.click(p.x,p.y); await settle();
  await assertChoices(choice,['cover-l','covered']); await candidate('covered').click(); await settle();
  assert.equal(await decorSelect(),'covered');
  facts.identicalPartialRotatedAndCovered = true;

  const image = card.locator('.decorlayer image[data-id="alpha-image"], .decorlayer [data-id="alpha-image"] image').first();
  await image.waitFor();
  const imagePoint = (fraction) => image.evaluate((node, at) => {
    const box = node.getBBox();
    return new DOMPoint(box.x + at * box.width, box.y + box.height / 2).matrixTransform(node.getScreenCTM()).toJSON();
  }, fraction);
  const paintedImage = await imagePoint(.25), clearImage = await imagePoint(.8);
  await page.mouse.move(paintedImage.x,paintedImage.y);
  await page.waitForFunction(()=>window.__pendingEditorAlpha.length>0);
  await right(paintedImage,'alpha-cover'); await escape();
  await page.evaluate(()=>window.__releaseEditorAlpha());
  await right(paintedImage,'alpha-image'); await escape();
  facts.containmentUsesDecodedAlphaWithoutCameraMovement = true;
  await page.waitForFunction(({x,y}) => window.__card._editorRuntime.interaction.decor.at(
    window.__card.renderRoot,{x,y}).every(hit => hit.id !== 'alpha-image'), clearImage);
  await right(clearImage,null); await escape();
  await page.mouse.click(clearImage.x,clearImage.y); await settle();
  assert.notEqual(await decorSelect(),'alpha-image');
  await page.mouse.click(paintedImage.x,paintedImage.y); await settle();
  assert.equal(await decorSelect(),'alpha-image');
  facts.transparentImagePixelHasNoOwner = true;

  const chairPaintPoint = (id = 'chair') => card.locator('.decorlayer path.dfurn[data-id=' + id + ']').first().evaluate(node => {
    const length = node.getTotalLength(), matrix = node.getScreenCTM();
    for (const fraction of [.25,.375,.5,.625,.75]) {
      const probe = node.getPointAtLength(length * fraction);
      if (node.isPointInStroke(probe)) return new DOMPoint(probe.x,probe.y).matrixTransform(matrix).toJSON();
    }
    throw Error('The Plan fixture must expose the painted chair outline');
  });
  p = await bodyPoint('chair');
  await right(p,'chair'); await escape();
  await page.mouse.click(p.x,p.y); await settle();
  assert.equal(await decorSelect(),'chair');
  const originals = await state();
  await right(p,'chair');
  await menus.locator('[data-action="decor-front"]').click(); await settle();
  const last = await page.evaluate(() => window.__card._decorList.at(-1).id);
  assert.equal(last,'chair');
  assert.notDeepEqual(await state(),originals);
  await right(p,'chair'); await escape();
  await singleTarget(await chairPaintPoint('solo-chair'),'solo-chair','decor-front',decorSelect);
  const emptyDecor = await stagePoint(.4,.65);
  await right(emptyDecor,null); assert.equal(await alternative.count(),0); await escape();
  await page.mouse.click(emptyDecor.x,emptyDecor.y); await settle(); assert.equal(await choice.count(),0);
  facts.decorShowsOnlyRealOverlapsForBothButtons = true;
  facts.furnitureAndOrder = true;
  // Read new screen-space positions after the production camera has rotated
  // and zoomed. The picker must not reuse the previous DOM transform.
  await card.locator('[data-hp="rotate-right"]').evaluate(button => button.click());
  await page.waitForFunction(() => window.__card._rotation !== 0 && !window.__card._rotationMotion.blocksInput);
  const rotatePoint = await bodyPoint('identical-b');
  await page.mouse.move(rotatePoint.x,rotatePoint.y);
  await page.mouse.wheel(0,-110); await settle();
  p = await bodyPoint('identical-b');
  await right(p,'identical-b'); await escape();
  await card.locator('[data-hp="rotate-left"]').evaluate(button => button.click());
  await page.waitForFunction(() => window.__card._rotation === 0 && !window.__card._rotationMotion.blocksInput);
  await page.evaluate(() => window.__card._fitAll());
  await settle();
  facts.pickerFollowsCamera = true;

  p = await bodyPoint('identical-b');
  await page.mouse.click(p.x,p.y); await choice.waitFor();
  await page.keyboard.press('Escape');
  await choice.waitFor({state:'hidden'});
  await page.mouse.click(p.x,p.y); await choice.waitFor();
  const zoomIn = card.locator('[data-hp="zoom-in"]:visible');
  await zoomIn.waitFor();
  const zoomBeforeKey = await page.evaluate(() => window.__card._zoom);
  await zoomIn.focus();
  assert.equal(await zoomIn.evaluate(button=>button.matches(':focus')),true);
  await page.keyboard.press('Space');
  await choice.waitFor({state:'hidden'}); await settle();
  assert.ok(await page.evaluate(() => window.__card._zoom) > zoomBeforeKey);
  await page.evaluate(() => window.__card._fitAll());
  await settle();
  facts.escapeAndKeyboardCameraDismissChoice = true;

  p = await bodyPoint('cover-l',.5,.7);
  await page.mouse.click(p.x,p.y); await choice.click();
  await candidate('cover-l').waitFor();
  await page.evaluate(()=>window.__hpTest.waitForWrites());
  const writesBeforeDeletion = await page.evaluate(() => window.__editorWrites.length);
  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    const space = cfg.spaces.find(item=>item.id==='edt');
    space.decor = space.decor.filter(item=>item.id!=='cover-l');
  }));
  await candidate('cover-l').waitFor({state:'hidden'});
  assert.equal(await page.evaluate(() => window.__editorWrites.length), writesBeforeDeletion);
  p = await bodyPoint('covered',.2,.65);
  await right(p,'covered'); await escape();
  facts.chooserDropsDeletedCandidate = true;

  await mode('devices');
  await settle();
  if (await page.evaluate(() => window.__card._showAll)) {
    await hiddenToggle.click(); await settle();
  }
  const marker = card.locator('.dev[data-id="m-small"]');
  const bounds = await marker.boundingBox();
  assert.ok(bounds);
  p = {x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
  await right(p,'m-small'); await assertChoices(alternative,['m-big','m-middle','m-small']);
  assert.ok(await page.evaluate(() => window.__card._serverCfg.markers.some(item=>item.id==='m-foreign' && item.space==='other')));
  await escape();
  const focusedMarker = card.locator('.dev[data-id="m-middle"]');
  await focusedMarker.focus();
  assert.equal(await focusedMarker.evaluate(node=>node.matches(':focus-within')),true);
  await page.keyboard.press('Shift+F10');
  await menus.first().waitFor();
  await settle();
  assert.equal(await current(),'m-middle', JSON.stringify(await page.evaluate(() => window.__contextRecords.slice(-2))));
  await escape();
  assert.equal(await card.locator('.dev[data-id="m-middle"]').evaluate(node=>node.matches(':focus-within')),true);
  await hiddenToggle.click(); await settle();
  const visibleBounds = await marker.boundingBox();
  assert.ok(visibleBounds);
  p = {x:visibleBounds.x+visibleBounds.width/2,y:visibleBounds.y+visibleBounds.height/2};
  await page.mouse.click(p.x,p.y); await choice.click();
  assert.deepEqual(await candidateIDs(),['m-big','m-hidden','m-middle','m-small']);
  await escape();
  await hiddenToggle.click(); await settle();
  const visibleAgain = await marker.boundingBox();
  assert.ok(visibleAgain);
  p = {x:visibleAgain.x+visibleAgain.width/2,y:visibleAgain.y+visibleAgain.height/2};
  facts.chooserFiltersHiddenAndOtherFloors = true;
  facts.keyboardTargetsFocusedMarker = true;
  await page.mouse.click(p.x,p.y);
  await settle();
  assert.equal(await deviceSelect(),'m-small');
  await assertChoices(choice,['m-big','m-middle','m-small']); await candidate('m-big').click();
  await settle();
  assert.equal(await deviceSelect(),'m-big', JSON.stringify(await page.evaluate(() => {
    const h = window.__card, r = h._editorRuntime, i = r.interaction;
    const c = i.choice;
    return {selected:r.properties.identity, native:h._selId, preference:i.preference?.target.id,
      current:c && i.valid(c.scope), choice:c?.selected.id, scope:c?.scope, rev:h._cfgRev, layout:h._layoutRev,
      mode:h._mode, wide:r.properties.wide, draft:r.properties.fields.draft, blocking:h._editorSecondaryDialogBlocked};
  })));
  await right(p,'m-big');
  await assertChoices(alternative,['m-big','m-middle','m-small']); await candidate('m-big').click();
  assert.equal(await current(),'m-big'); await escape();
  await page.mouse.move(p.x,p.y); await page.mouse.down();
  await page.mouse.move(p.x+48,p.y+22,{steps:5});
  assert.equal(await page.evaluate(() => window.__card._deviceDrag?.id),'m-big');
  await page.mouse.up(); await settle();
  const singleBounds = await card.locator('.dev[data-id="m-only"]').boundingBox();
  assert.ok(singleBounds);
  await singleTarget({x:singleBounds.x+singleBounds.width/2,y:singleBounds.y+singleBounds.height/2},
    'm-only','device-context-settings',deviceSelect);
  const emptyDevices = await stagePoint(.4,.65);
  await right(emptyDevices,null); assert.equal(await alternative.count(),0); await escape();
  await page.mouse.click(emptyDevices.x,emptyDevices.y); await settle(); assert.equal(await choice.count(),0);
  facts.devicesShowOnlyRealOverlapsForBothButtons = true;
  facts.markerAgreementAndDrag = true;

  await right(await stripMidpoint('bound-led'),'bound-led');
  assert.match(await menus.locator('[data-action="editor-context-led-delete"]').innerText(),/Delete strip/);
  assert.match(await menus.locator('[data-action="device-context-delete"]').innerText(),/Remove device from plan/);
  await escape();
  facts.boundStripSeparatesRemovalCommands = true;
  await right(await stripMidpoint('unbound-led'),'unbound-led');
  assert.equal(await menus.locator('[data-action="editor-context-led-bind"]').count(),1);
  assert.equal(await menus.locator('[data-action="editor-context-led-delete"]').count(),1);
  await escape();
  await card.locator('[data-tool="led-strip"]').click(); await settle();
  const free = await stagePoint(.36,.67);
  await right(free,'operation');
  assert.equal(await menus.locator('[data-action="editor-context-led-finish"]').isDisabled(),true);
  await menus.locator('[data-action="editor-context-led-cancel"]').click(); await settle();
  assert.equal(await page.evaluate(()=>window.__card._ledEditor.tool),false);
  facts.unboundStripAndDrawing = true;

  await mode('plan');
  const chairPaint = await chairPaintPoint();
  await right(chairPaint,'r');
  assert.equal(await menus.locator('[data-action="room-settings"]').count(),1);
  assert.equal(await menus.locator('[data-action="editor-context-switch-editor"]').count(),1);
  await escape();
  facts.roomKeepsCommandsOnForeignDecor = true;
  for (const [name, x, y, action] of [
    ['door',.37,.08,'opening-settings'], ['r',.26,.66,'room-settings'],
    ['segment',.27,.73,'editor-context-properties'], ['post',.8,.52,'editor-context-properties'],
    ['steps',.73,.7,'editor-context-properties'], ['roof',.82,.25,'editor-context-width'],
  ]) {
    p = await stagePoint(x,y); await right(p,name);
    assert.ok(await menus.locator('[data-action=' + action + ']').count());
    await escape();
  }
  const roomPoint = await stagePoint(.26,.66);
  await right(roomPoint,'r');
  assert.equal(await alternative.count(),0);
  assert.equal(await menus.locator('[data-action="room-settings"]').count(),1);
  await escape();
  await page.mouse.click(roomPoint.x,roomPoint.y); await settle();
  assert.equal(await choice.count(),0);
  await page.evaluate(() => window.__hpTest.setTool('resize'));
  await page.mouse.click(roomPoint.x,roomPoint.y); await settle();
  assert.equal(await page.evaluate(() => window.__card._resize.selectedRoomId),'r');
  assert.equal(await choice.count(),0);
  await page.evaluate(() => window.__hpTest.setTool('select'));
  const segmentPoint = await stagePoint(.27,.73);
  await singleTarget(segmentPoint,'segment','editor-context-properties',propertySelect);
  assert.deepEqual(await page.evaluate(() => window.__card._spaceModel().rooms
    .filter(room => room.wall_ids?.includes('top')).map(room => room.id).sort()), ['adjacent','r']);
  const sharedWall = await stagePoint(.53,.08);
  await singleTarget(await stagePoint(.23,.08),'top','editor-context-properties',propertySelect);

  // Both the room and the shared wall are under this door. Neither is
  // an alternative to the opening. The solid wall remains selectable.
  const visibleOutlines = async () => {
    await waitForUiKitPaint(page);
    return card.locator('[data-hp="opening"] .op-outline').evaluateAll(nodes =>
      nodes.filter(node => +getComputedStyle(node).opacity > 0).map(node => node.parentElement.dataset.id));
  };
  const singleOpening = async (pt, id) => {
    await page.mouse.move(pt.x,pt.y);
    await settle();
    const outline = card.locator('[data-hp="opening"][data-id="' + id + '"]:hover .op-outline');
    assert.ok(await outline.evaluate(node => +node.getAttribute('rx') > 0 && +getComputedStyle(node).opacity > 0));
    assert.equal(await card.locator('.editor-hit-outline').count(),0,'no duplicate hover frame for ' + id);
    await singleTarget(pt,id,'opening-settings',propertySelect);
    await page.mouse.move(roomPoint.x,roomPoint.y);
    assert.deepEqual(await visibleOutlines(),[id],'keep only the selected opening outlined after pointer leave');
  };
  await singleOpening(await stagePoint(.37,.0805),'door');
  await singleTarget(sharedWall,'top','editor-context-properties',propertySelect);
  assert.deepEqual(await visibleOutlines(),[],'selecting the wall clears the door outline');
  await singleTarget(await stagePoint(.64,.68),'divider','editor-context-properties',propertySelect);
  await singleOpening(await stagePoint(.56,.68),'window');
  await escape();
  assert.deepEqual(await visibleOutlines(),[],'Escape clears the selected window outline');
  await singleTarget(await stagePoint(.48,.68),'divider','editor-context-properties',propertySelect);
  await escape();
  facts.planShowsOnlyRealOverlapsForBothButtons = true;

  const partitionBefore = await page.evaluate(() => JSON.stringify(window.__card._spaceModel().partitions));
  await page.mouse.move(segmentPoint.x,segmentPoint.y); await page.mouse.down();
  await page.mouse.move(segmentPoint.x+14,segmentPoint.y+18,{steps:5});
  await page.mouse.up(); await settle();
  assert.notEqual(await page.evaluate(() => JSON.stringify(window.__card._spaceModel().partitions)), partitionBefore,
    'single-object selection must leave the partition draggable');
  facts.singlePartitionRemainsDraggable = true;
  const handle = card.locator('.hp-node-handle').first();
  const corner = await handle.evaluate(node => {
    const p = new DOMPoint(+node.getAttribute('cx'),+node.getAttribute('cy')).matrixTransform(node.getScreenCTM());
    return {x:p.x,y:p.y};
  });
  await page.mouse.click(corner.x,corner.y,{button:'right'});
  await menus.first().waitFor(); assert.equal(await menus.first().getAttribute('data-hp'),'node-context-menu');
  assert.ok(await menus.locator('[data-action^="editor-context-adjacent-wall"]').count());
  await escape();
  p = await page.evaluate(() => {
    const h = window.__card, stage = h._stageEl, box = stage.getBoundingClientRect();
    const model = h._spaceModel();
    for (const fx of [.04,.10,.25,.5,.75,.9]) for (const fy of [.10,.24,.55,.72,.90]) {
      const x = box.left + fx*box.width, y = box.top + fy*box.height;
      const paint = h.renderRoot.elementFromPoint(x,y);
      if (!(paint instanceof Element) || !paint.closest('.zoomwrap') || paint.closest('button,.physical-hit,.roomlabel')) continue;
      const world = h._editorRuntime._svgPoint({clientX:x,clientY:y});
      if (!model.rooms.some(room => h._editorRuntime._pointInRoom(world,room))
          && !h._editorRuntime.properties.planHit(world)) return {x,y};
    }
    throw Error('Fixture must expose an actual visible empty part of the stage');
  });
  const emptySnapshot=await state();
  await page.mouse.click(p.x,p.y,{button:'right'});
  await menus.first().waitFor();
  assert.equal(await menus.locator('[data-action="editor-context-fit"]').count(),1);
  await escape();
  await page.mouse.click(p.x,p.y); await settle();
  assert.equal(await choice.count(),0);
  assert.deepEqual(await state(),emptySnapshot);
  facts.planTargetsAndEmptyField = true;
  await right(await stagePoint(.25,.68),'r');
  await menus.locator('[data-action="room-settings"]').click(); await settle();
  const input = card.locator('hp-dialog #room-name'), inputBox = await input.boundingBox();
  assert.ok(inputBox);
  const roomName = await input.inputValue();
  assert.equal(roomName,'Room');
  for (let attempt=0; attempt<3; attempt++) {
    if (attempt) await input.press('End');
    await page.mouse.click(inputBox.x+12,inputBox.y+10,{button:'right'});
    await menus.locator('[data-action="editor-context-select-all"]').click();
    assert.deepEqual(await input.evaluate(el=>({
      start:el.selectionStart, end:el.selectionEnd, length:el.value.length,
    })),{start:0,end:roomName.length,length:roomName.length});
    assert.equal(await card.locator('hp-dialog [data-hp="editor-target-menu"]:not([inert])').count(),0);
  }
  facts.modalOwnsTextOperations = true;
  await card.locator('hp-dialog[data-kind="room"] .btn[data-hp="dialog-cancel"]').click();
  await settle();

  // Probe the painted band on both horizontal 20 cm walls, not just the
  // computed stroke width: non-scaling strokes can report the same value.
  const readBand = () => card.locator('.hp-prop-wall-band').evaluate(path => {
    const center = path.getPointAtLength(path.getTotalLength() / 2);
    const matrix = path.getScreenCTM(), scale = Math.hypot(matrix.c, matrix.d);
    const thickness = 20 * 1000 / 240;
    const inside = fraction => path.isPointInStroke(new DOMPoint(center.x, center.y + fraction * thickness));
    return { scale, samples: [-.26, -.24, .24, .26].map(inside),
      axis: getComputedStyle(path.nextElementSibling).vectorEffect };
  });
  for (const [id, x, y, delta] of [['top', .53, .08, -110], ['divider', .48, .68, 110]]) {
    const pt = await stagePoint(x, y);
    await page.mouse.click(pt.x, pt.y);
    await settle();
    assert.equal(await propertySelect(), id);
    const before = await readBand();
    await page.mouse.wheel(0, delta);
    await settle();
    const after = await readBand();
    assert.notEqual(after.scale, before.scale, 'zoom changed the stage transform');
    for (const result of [before, after]) {
      assert.deepEqual(result.samples, [false,true,true,false], 'band covers the central half of ' + id);
      assert.equal(result.axis, 'non-scaling-stroke', 'axis stays screen-sized');
    }
  }
  await escape();
  facts.wallSelectionScalesWithThickness = true;

  await page.setViewportSize({width:720,height:760});
  await waitForUiKitPaint(page);
  await page.evaluate(() => window.__card._fitAll());
  await settle();
  const narrowPick = async (x,y,id) => {
    const pt = await stagePoint(x,y);
    await page.mouse.click(pt.x,pt.y);
    await settle();
    assert.equal(await propertySelect(),id,'selection without the sidebar at ' + [x,y]);
    assert.equal(await card.locator('.hp-properties').count(),0);
  };
  const compact = card.locator('.editor-secondary-host.open .editor-quick');
  const quick = async (target, commands) => {
    await settle();
    assert.equal(await compact.getAttribute('data-selection'),target);
    assert.deepEqual(await compact.locator('button[data-action]').evaluateAll(nodes => nodes.map(n => n.dataset.action)),commands);
    assert.equal(await compact.evaluate(el => {
      const r=el.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && r.bottom>innerHeight-40
        && [...el.querySelectorAll('button')].every(b=>b.getAttribute('aria-label') && b.clientWidth+1>=b.scrollWidth);
    }),true,target+' actions fit at the bottom');
  };
  await narrowPick(.53,.08,'top');
  const wallActions = ['contour-properties','selection-wall-apply'];
  const thickness = compact.locator('[data-field="selection-wall-thickness"]');
  const scope = compact.locator('[data-field="wall-entire-room"]');
  const applyWidth = compact.locator('[data-action="selection-wall-apply"]');
  const widths = () => page.evaluate(() => {
    const s = window.__card._spaceModel();
    return Object.fromEntries([...s.wall_segments,...s.partitions].map(w=>[w.id,w.cm]));
  });
  const undoWidth = async () => {
    await card.locator('[data-action="geometry-undo"]').click();
    await settle();
  };
  await quick('contour',wallActions);
  const oldWidths = await widths();
  assert.equal(await thickness.inputValue(),'20');
  assert.equal(await scope.isChecked(),false);
  assert.equal(await compact.locator('[data-field="wall-target-room"]').isVisible(),false);
  await thickness.click();
  const focusFrame = () => thickness.evaluate(input => {
    const inner = getComputedStyle(input), outer = getComputedStyle(input.closest('.hpf-unit'));
    return input.matches(':focus') && inner.borderTopWidth === '0px' && inner.outlineStyle === 'none'
      && inner.boxShadow === 'none' && outer.borderTopWidth === '1px' && outer.outlineStyle === 'none'
      && outer.boxShadow.includes('inset');
  });
  assert.equal(await focusFrame(),true,'mouse focus uses only the unit frame');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  assert.equal(await focusFrame(),true,'keyboard focus uses only the unit frame');
  await thickness.fill('101');
  await applyWidth.click();
  assert.deepEqual(await widths(),oldWidths);
  assert.equal(await thickness.getAttribute('aria-invalid'),'true');
  await thickness.fill('22.5');
  await thickness.press('Enter');
  await settle();
  assert.deepEqual(await widths(),{...oldWidths,top:22.5});
  await undoWidth();
  assert.deepEqual(await widths(),oldWidths);
  await narrowPick(.53,.08,'top');
  await thickness.fill('23');
  await scope.check();
  assert.deepEqual(await widths(),oldWidths, 'checking the room scope does not commit');
  const room = compact.locator('[data-field="wall-target-room"]');
  assert.equal(await room.locator('option').count(),2);
  await compact.locator('hp-settings-select [data-hp="select-trigger"]').click();
  await page.getByRole('option',{name:'Room',exact:true}).click();
  assert.equal(await room.inputValue(),'r');
  await applyWidth.click();
  await settle();
  assert.deepEqual(await widths(),{...oldWidths,top:23,right:23,left:23,bottom:23});
  await undoWidth();
  assert.deepEqual(await widths(),oldWidths,'one undo restores the entire room');
  await narrowPick(.53,.08,'top');
  assert.equal(await scope.isChecked(),false);
  await thickness.fill('0');
  await scope.check();
  await applyWidth.click();
  await settle();
  assert.deepEqual(await widths(),oldWidths,'a room containing a door cannot lose its thickness');
  await compact.locator('[data-action="contour-properties"]').click();
  await settle();
  assert.equal(await card.locator('[data-field="properties-cm"]').count(),1);
  assert.equal(await card.locator('[data-field="properties-cm"]').inputValue(), '0', 'the rejected inline edit survives opening Properties');
  await card.locator('[data-action="properties-cancel"]').click();
  await settle();
  facts.inlineThicknessScopeAndUndo = true;
  assert.equal(await compact.count(),0);
  await card.locator('[data-action="properties-close"]').click();
  await quick('contour',wallActions);
  assert.deepEqual((await readBand()).samples,[false,true,true,false]);
  await narrowPick(.37,.08,'door');
  assert.equal(await card.locator('.hp-prop-wall-band').count(),0);
  assert.deepEqual(await visibleOutlines(),['door']);
  await quick('opening',['opening-settings','opening-delete']);
  await narrowPick(.48,.68,'divider');
  await quick('partition',['physical-properties','selection-wall-apply','physical-delete']);
  assert.equal(await scope.count(),0);
  assert.equal(await thickness.inputValue(),'20');
  await thickness.fill('24');
  await applyWidth.click();
  await settle();
  assert.deepEqual(await widths(),{...oldWidths,divider:24});
  await undoWidth();
  assert.deepEqual(await widths(),oldWidths);
  if (await propertySelect() !== 'divider') await narrowPick(.48,.68,'divider');
  assert.deepEqual((await readBand()).samples,[false,true,true,false]);
  await escape();

  // Both edits must reach the real writer in the same commit, with one Undo.
  await page.setViewportSize({width:1550,height:840});
  await waitForUiKitPaint(page);
  const wallState = id => page.evaluate(id => {
    const c=window.__card,s=c._spaceModel();
    return { wall:[...s.wall_segments,...s.partitions].find(w=>w.id===id),
      writes:window.__editorWrites.filter(type=>type==='houseplan/config/set').length };
  },id);
  for(const [kind,id,cm,height] of [['contour','top',25,135],['partition','divider',28,145]]) {
    await page.evaluate(()=>window.__hpTest.waitForWrites());
    await page.evaluate(([kind,id])=>{
      window.__card._editorRuntime.properties.select(kind,id);
    },[kind,id]);
    await settle();
    const previous=await wallState(id);
    await card.locator('[data-field="properties-cm"]').fill(String(cm));
    await card.locator('[data-field="properties-height_cm"]').fill(String(height));
    assert.deepEqual(await wallState(id),previous,kind+' draft is not written until Save');
    await card.locator('[data-action="properties-save"]').click();
    await page.evaluate(()=>window.__hpTest.waitForWrites());
    await settle();
    assert.deepEqual(await wallState(id),{wall:{...previous.wall,cm,height_cm:height},writes:previous.writes+1},kind+' writes both fields once');
    await undoWidth();
    assert.deepEqual((await wallState(id)).wall,previous.wall,kind+' one Undo restores both fields');
  }
  facts.atomicWallProperties = true;
  await escape();
  assert.equal(await propertySelect(),undefined);
  assert.equal(await card.locator('.hp-prop-wall-band').count(),0);
  await page.setViewportSize({width:720,height:760});
  await waitForUiKitPaint(page);
  await page.evaluate(()=>window.__card._fitAll());
  await settle();
  for(const [language,roomScope,openingSettings] of [
    ['de','Für den ganzen Raum ändern','Einstellungen'],
    ['fr','Modifier pour toute la pièce','Réglages'],
  ]) {
    await page.evaluate(language=>{
      const c=window.__card;c.setConfig({...c._config,language});
    },language);
    await settle();
    await narrowPick(.53,.08,'top');
    assert.equal((await scope.locator('..').innerText()).trim(),roomScope);
    await narrowPick(.37,.08,'door');
    assert.equal(await compact.locator('[data-action="opening-settings"] span').innerText(),openingSettings);
  }
  await page.evaluate(()=>{const c=window.__card;c.setConfig({...c._config,language:'en'});});
  await settle();
  await escape();
  facts.compactActionsLocalized = true;
  await narrowPick(.23,.08,'top');
  await narrowPick(.43,.58,undefined);
  assert.equal(await card.locator('.hp-prop-wall-band').count(),0);
  await quick('room',['room-settings','room-resize','room-split','room-merge','room-delete']);
  await narrowPick(.8,.52,'post');
  await quick('column',['physical-properties','physical-delete']);
  await narrowPick(.73,.7,'steps');
  await quick('stair',['stair-settings','stair-properties','stair-delete']);
  await narrowPick(.82,.25,undefined);
  await quick('roof',['roof-properties','roof-delete']);
  await compact.locator('[data-action="roof-properties"]').click();
  const compactRoof = card.locator('ha-card[data-hp-compact-properties] > [data-hp="roof-properties"][data-compact]');
  await compactRoof.waitFor();
  await page.evaluate(() => {
    const c = window.__card;
    c._zoomAt(c._stageEl.clientWidth / 2, c._stageEl.clientHeight / 2, 1.45);
  });
  await compactRoof.locator('.editor-zoom[aria-hidden="false"]').waitFor();
  assert.equal(await card.locator('.stage .zoombadge').isVisible(), false, 'compact roof Properties own the zoom');
  await card.locator('[data-hp="roof-properties"][data-compact] .barclose').click();
  await quick('roof',['roof-properties','roof-delete']);
  assert.equal(await compactRoof.count(), 0, 'roof Properties release their compact zoom slot');
  await page.evaluate(() => window.__card._resetZoom());
  await settle();
  facts.narrowWallSelectionWithoutSidebar = true;
  facts.selectionTrayFollowsPlanTarget = true;
  await page.evaluate(async layout => window.__hpTest.setLayout(layout), fixture.layout);
  await mode('devices');
  await page.evaluate(() => window.__card._fitAll());
  await settle();
  assert.equal(await page.evaluate(() => window.__card._editorRuntime.properties.wide), false);
  const narrow = await marker.boundingBox();
  assert.ok(narrow);
  p = {x:narrow.x+narrow.width/2,y:narrow.y+narrow.height/2};
  await page.mouse.click(p.x,p.y); await settle();
  assert.equal(await page.evaluate(() => !!window.__card._markerDialog), false);
  await choice.click(); await candidate('m-middle').click(); await settle();
  assert.equal(await deviceSelect(),'m-middle');
  await quick('device',['device-context-settings','device-properties','device-context-delete']);
  await right(p,'m-middle'); await escape();
  facts.narrowLayoutKeepsCandidateChoice = true;
  await page.setViewportSize({width:1800,height:900});
  await mode('decor');
  await page.evaluate(()=>window.__card._fitAll());
  await settle();
  const priorPoint=await bodyPoint('part-a',.2,.25);
  const hitsAt=pt=>page.evaluate(p=>{
    const c=window.__card;
    return c._editorRuntime.interaction.decor.at(c.renderRoot,p).map(hit=>hit.id);
  },pt);
  assert.ok((await hitsAt(priorPoint)).includes('part-a'));
  await page.evaluate(()=>window.__hpTest.setServerConfig(config=>{
    const decor=config.spaces.find(s=>s.id==='edt').decor;
    decor.find(shape=>shape.id==='part-a').y+=.7;
    return config;
  }));
  await settle();
  const movedPoint=await bodyPoint('part-a',.2,.25);
  assert.equal((await hitsAt(priorPoint)).includes('part-a'),false);
  assert.ok((await hitsAt(movedPoint)).includes('part-a'));
  facts.localDecorUpdateInvalidatesTheMovedHit = true;

  checkAll(facts);
} finally { await finish(browser); }
