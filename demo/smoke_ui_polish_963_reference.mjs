import {waitForUiKitPaint} from './helpers/ui-kit-paint.mjs';
// Public old Git bundle + immutable approved prototype vs current product.
// Both pages use genuine pinned HA, identical synthetic data, font, DPR and camera.
import {launchHaDialogFixture,applyHaDialogTypography} from './helpers/ha-dialog-fixture.mjs';
import {UI_POLISH_963_HA_PIN} from './helpers/ui-polish-963-pin.mjs';
import {prepareUi963Page,createUi963Reference,UI_963_BASE} from './helpers/ui-polish-963-reference.mjs';
import {buttonPaint} from './helpers/button-paint.mjs';
import {enforcePinnedBrowser} from '../scripts/browser-attestation.mjs';
import {assertFreshDemoBundle} from './bundle-freshness.mjs';
import {fileURLToPath} from 'node:url';
import {checkAll,watchPage,finish} from './serve.mjs';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join} from 'node:path';

const output=process.env.HP_UI_963_OUT||'artifacts/ui-polish-963';mkdirSync(output,{recursive:true});
const fixture=await launchHaDialogFixture({authentic:true,pin:UI_POLISH_963_HA_PIN,
 wheelPath:process.env.HP_UI_963_HA_WHEEL,extraModules:['33396','95788'],viewport:{width:1440,height:1000},
 videoDir:process.env.HP_UI_963_VIDEO?join(output,'video'):undefined});
const {page}=fixture,out={},measurements=[];watchPage(page);await enforcePinnedBrowser(fixture.browser);
const palettes={light:['#fff','#f1f7f8','#28343c','#74818a','#e1e6e9','#078a9e'],dark:['#17222e','#0f1822','#e7eef4','#a6b6c3','#354755','#67cfe8']};
const setup=async p=>{
 if(process.env.HP_QA_SEGOE_DIR){
  const fonts=process.env.HP_QA_SEGOE_DIR;
  await p.route('**/__963_fonts/*',route=>route.fulfill({contentType:'font/ttf',body:readFileSync(join(fonts,new URL(route.request().url()).pathname.split('/').pop()))}));
  await p.addStyleTag({content:[['segoeui.ttf',400],['seguisb.ttf',600],['segoeuib.ttf',700]].map(([file,weight])=>`@font-face{font-family:'Segoe UI';src:url('/__963_fonts/${file}');font-weight:${weight}}`).join('')});
  await p.evaluate(async()=>{await Promise.all([400,600,700].map(w=>document.fonts.load(`${w} 14px "Segoe UI"`)));await document.fonts.ready;});
 }else await applyHaDialogTypography(p);
};
const theme=async(p,colors)=>p.evaluate(colors=>{
 const c=window.__card;['--card-background-color','--secondary-background-color','--primary-text-color','--secondary-text-color','--divider-color','--primary-color'].forEach((key,i)=>c.style.setProperty(key,colors[i]));
 c.hass={...c.hass,themes:{...c.hass.themes,darkMode:colors[0]!=='#fff'}};
 c.style.setProperty('--ha-card-background',colors[0]);c.style.setProperty('--primary-background-color',colors[1]);c.style.setProperty('--text-primary-color','#fff');
},colors);
const select=async(p,mode,selector)=>{
 await p.evaluate(mode=>window.__hpTest.setMode(mode),mode);await p.waitForFunction(()=>!window.__card._modeTransitionBusy);
 if(selector==='@contour'){
  const point=await p.locator('houseplan-card .plan-svg').evaluate(el=>{const s=window.__ui963FixtureScale,p=new DOMPoint(400*s,100*s).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};});
  await p.mouse.click(point.x,point.y);await p.waitForTimeout(300);return;
 }
 const target=p.locator('houseplan-card '+selector);
 if(selector.includes('partition')){const r=await target.boundingBox();await target.click({position:{x:r.width*.25,y:r.height/2}});}
 else if(selector.includes('led-select')){const point=await target.evaluate(el=>{const p=el.getPointAtLength(el.getTotalLength()*.25).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};});await p.mouse.click(point.x,point.y);}
 else await target.click();
 await p.evaluate(()=>window.__hpTest.settled());await p.waitForTimeout(300);
};
const metrics=p=>p.locator('houseplan-card [data-hp=properties-panel]').evaluate(panel=>{
 const top=panel.getBoundingClientRect(),rect=el=>{const r=el.getBoundingClientRect();return [r.x-top.x,r.y-top.y,r.width,r.height];};
 return {panel:rect(panel),groups:[...panel.querySelectorAll('.hp-prop-group')].filter(el=>getComputedStyle(el).display!=='none').map(el=>({
   heading:el.querySelector('.hp-prop-group-title')?.textContent.trim(),box:rect(el),
   hint:[...el.querySelectorAll('.hp-prop-hint')].filter(e=>getComputedStyle(e).display!=='none').map(e=>({text:e.textContent.trim(),box:rect(e)})),
   fields:[...el.querySelectorAll('[data-property]')].filter(e=>getComputedStyle(e).display!=='none').map(e=>({key:e.dataset.property,box:rect(e)})),
 })), title:panel.querySelector('.hp-prop-title')?.textContent.trim(),line:getComputedStyle(panel.querySelector('.hp-prop-foot')).borderTopColor,actions:[...panel.querySelectorAll('.hp-prop-action')].map(el=>{const s=getComputedStyle(el);return {key:el.dataset.action,disabled:el.matches(':disabled,[aria-disabled="true"]'),text:el.textContent.trim(),border:s.borderColor,color:s.color,background:s.backgroundColor,height:el.getBoundingClientRect().height,radius:s.borderRadius,fontSize:s.fontSize,opacity:s.opacity,cursor:s.cursor};})};
});
// #1148/#1150 moves action paint to the accepted shared Kit. The immutable
// #963 files/SHA remain the independent oracle for geometry, labels and state.
// Idle paint comes from this fixture's prescribed theme, not sampled product CSS.
// Genuine pinned HA exposes semantic --error-color:#db4437 in both themes.
const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(byte=>parseInt(byte,16)).join(', ')+')';
const kitAction=(action,colors)=>{
 const danger=action.key==='properties-delete',ink=danger?'rgb(219, 68, 55)':rgb(colors[2]);
 return action.color===ink&&action.border===(danger?ink:rgb(colors[4]))
   &&action.background==='rgba(0, 0, 0, 0)'&&action.height>=36
   &&action.radius==='5px'&&action.fontSize==='12px'
   &&action.opacity===(action.disabled?'0.5':'1')
   &&action.cursor===(action.disabled?'not-allowed':'pointer');
};
try{
 await prepareUi963Page(page,fixture.url);await assertFreshDemoBundle(page,fileURLToPath(new URL('..',import.meta.url)));
 const reference=await createUi963Reference(fixture);await setup(page);await setup(reference);
 const scenes=[['wall','plan','[data-hp=partition][data-id=wall]'],['column','plan','[data-hp=wall-column][data-id=column]'],
 ['window','plan','.opening[data-id=window] .op-hit'],['door','plan','.opening[data-id=door] .op-hit'],
 ['rectangle','decor','.decorlayer [data-id=rect]'],['text','decor','.decorlayer [data-id=text]'],
 ['device','devices','.dev[data-id=lamp]'],['led','devices','[data-led-select=led]'],['contour','plan','@contour']];
 for(const [name,colors]of Object.entries(palettes)){
  for(const p of [reference,page])await theme(p,colors);
  // #1035 adds two decor actions. Keep the immutable oracle for every older
  // action, and compare the new ones with genuine enabled/disabled reference
  // controls reached through ordinary mode/selection input, never a CSS patch.
  await select(reference,'devices','.dev[data-id=lamp]');
  const neutral=(await metrics(reference)).actions[0];
  await reference.evaluate(async()=>{await window.__hpTest.setMode('view');await window.__hpTest.setMode('plan');});
  await reference.waitForFunction(()=>!window.__card._modeTransitionBusy);
  const disabled=(await metrics(reference)).actions.find(a=>a.disabled);
  out[name+'_reference_action_witnesses']=neutral?.text==='Копировать'&&!neutral.disabled&&!!disabled;
  console.log(name,'action references',JSON.stringify({neutral,disabled}));
  for(const [scene,mode,selector]of scenes){
   for(const p of [reference,page])await select(p,mode,selector);
   const approved=await metrics(reference),actual=await metrics(page),prefix=name+'_'+scene;
   out[prefix+'_selected']=!!approved.title&&!!actual.title&&!/Ничего не выбрано|Nothing selected/.test(approved.title+' '+actual.title);
   const near=(a,b)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i])<=1);
   out[prefix+'_panel']=near(approved.panel,actual.panel);
   // #1348 adds one accepted door toggle above the existing flip controls.
   // Derive its exact row/gap from the immutable prototype; keep every old
   // field, group and one-pixel geometry tolerance intact.
   const expected=structuredClone(approved);
   if(scene==='wall'||scene==='contour'){
    // #1381/#1399: only the approved explanation changed. Measure its fixed
    // literal copy in the independent prototype's font/width, never sample
    // current product geometry or loosen the one-pixel comparison.
    const copy='Длина по оси. Размеры сторон показаны на плане. Для части участков показана длина по оси.';
    const index=expected.groups.findIndex(group=>group.fields.some(field=>field.key==='length'));
    const group=expected.groups[index],hint=group.hint[0];
    const height=await reference.locator('.hp-prop-group').nth(index).locator('.hp-prop-hint').evaluate((el,text)=>{
     const probe=el.cloneNode(true);probe.textContent=text;
     Object.assign(probe.style,{position:'absolute',visibility:'hidden',width:`${el.getBoundingClientRect().width}px`,height:'auto'});
     el.parentElement.append(probe);const height=probe.getBoundingClientRect().height;probe.remove();return height;
    },copy);
    const extra=height-hint.box[3];hint.text=copy;hint.box[3]=height;group.box[3]+=extra;
    for(const after of expected.groups.slice(index+1)){
     after.box[1]+=extra;for(const field of after.fields)field.box[1]+=extra;for(const h of after.hint)h.box[1]+=extra;
    }
    out[prefix+'_dimension_hint_copy_and_geometry']=actual.groups[index].hint.length===1
     &&actual.groups[index].hint[0].text===copy&&near(hint.box,actual.groups[index].hint[0].box);
   }
   if(scene==='door'){
    const group=expected.groups.find(g=>g.fields.some(f=>f.key==='flip_h'));
    if(group?.fields[0]?.key!=='flip_h')throw Error('Immutable door group must begin with flip_h');
    const flipIndex=group.fields.findIndex(f=>f.key==='flip_h');
    const first=group.fields[flipIndex],second=group.fields.find(f=>f.key==='flip_v');
    const extra=second.box[1]-first.box[1];
    const toggle={key:'light_transparent',box:[...first.box]};
    group.fields.slice(flipIndex).forEach(field=>field.box[1]+=extra);group.fields.splice(flipIndex,0,toggle);group.box[3]+=extra;
    // #1475 appends a full-width position selector after the flip controls.
    // Derive its height from the independent full-width opening field.
    const fullField=expected.groups.flatMap(candidate=>candidate.fields).find(field=>field.key==='gap');
    const rowGap=extra-first.box[3];
    const [x,y,width,height]=second.box;
    group.fields.push({key:'swing_position',box:[x,y+height+rowGap,width,fullField.box[3]]});
    group.box[3]+=rowGap+fullField.box[3];
   }
   if(scene==='led'){
    // #1838 adds an untitled, full-width node chooser and height input before
    // Position. Use the immutable prototype for insets, gaps and old fields;
    // the UI Kit segmented choice control is 35 px instead of the 36 px input.
    const [position,geometry,,details]=expected.groups;
    const [gx,gy,gw]=position.box;
    const [left,,width,hintHeight]=position.hint[0].box;
    const {box:[,,,inputHeight]}=position.fields[0];
    const rowGap=geometry.fields[2].box[1]-geometry.fields[0].box[1]-inputHeight;
    const top=details.fields[0].box[1]-details.box[1];
    const hintGap=position.hint[0].box[1]-position.fields[0].box[1]-inputHeight;
    const bottom=position.box[1]+position.box[3]-position.hint[0].box[1]-hintHeight;
    const choiceHeight=inputHeight-1, firstY=gy+top, secondY=firstY+choiceHeight+rowGap;
    const hintY=secondY+inputHeight+hintGap;
    const height=hintY+hintHeight+bottom-gy;
    for(const group of expected.groups){
      group.box[1]+=height;
      for(const row of [...group.fields,...group.hint])row.box[1]+=height;
    }
    const hint={text:'Выберите точку ленты, чтобы изменить её высоту в 3D.',box:[left,hintY,width,hintHeight]};
    expected.groups.unshift({box:[gx,gy,gw,height],hint:[hint],fields:[
      {key:'led_node',box:[left,firstY,width,choiceHeight]},{key:'led_height_0',box:[left,secondY,width,inputHeight]},
    ]});
    out[prefix+'_led_height_hint']=actual.groups[0].hint.length===1
      &&actual.groups[0].hint[0].text===hint.text&&near(hint.box,actual.groups[0].hint[0].box);
   }
   out[prefix+'_section_geometry']=expected.groups.length===actual.groups.length&&expected.groups.every((group,i)=>near(group.box,actual.groups[i].box));
   out[prefix+'_field_geometry']=expected.groups.every((group,i)=>group.fields.length===actual.groups[i]?.fields.length&&group.fields.every((f,j)=>f.key===actual.groups[i].fields[j].key&&near(f.box,actual.groups[i].fields[j].box)));
   const addedKeys=mode==='decor'?['properties-decor-front','properties-decor-back']:[];
   const added=actual.actions.filter(a=>addedKeys.includes(a.key));
   const semantic=actions=>actions.map(({text,disabled})=>({text,disabled}));
   if(scene==='window'||scene==='door'){
    // The current opening properties expose the full dialog alongside the
    // original Delete action. Keep the immutable reference for its state.
    expected.actions.unshift({key:'properties-opening-settings',text:'Настройки проёма',disabled:false});
    out[prefix+'_opening_settings_action']=actual.actions[0]?.key==='properties-opening-settings';
   }
   out[prefix+'_action_semantics']=JSON.stringify(semantic(expected.actions))===JSON.stringify(semantic(actual.actions.filter(a=>!addedKeys.includes(a.key))));
   out[prefix+'_action_paint']=actual.actions.filter(a=>!addedKeys.includes(a.key)).every(a=>kitAction(a,colors));
   if(mode==='decor')out[prefix+'_order_action_paint']=JSON.stringify(added.map(a=>a.key))===JSON.stringify(addedKeys)
     &&added.every(a=>kitAction(a,colors));
   measurements.push({scene:prefix,approved,actual});
   console.log(prefix,JSON.stringify(Object.fromEntries(Object.entries(out).filter(([k])=>k.startsWith(prefix)))));
   for(const [p,label]of [[reference,'approved'],[page,'product']])await p.screenshot({path:join(output,`${prefix}-${label}.png`)});
   for(const action of actual.actions.filter(a=>a.disabled)){
    const before=await page.evaluate(()=>JSON.stringify(window.__card._serverCfg));
    await page.locator('houseplan-card .hp-prop-action[data-action="'+action.key+'"]').hover();
    await waitForUiKitPaint(page);
    const hovered=(await metrics(page)).actions.find(a=>a.key===action.key);
    out[prefix+'_'+action.key+'_disabled_hover']=kitAction(hovered,colors)
      &&before===await page.evaluate(()=>JSON.stringify(window.__card._serverCfg));
   }
   await page.mouse.move(0,0);await waitForUiKitPaint(page);
  }
 }
 // Same genuine form/footer and visible lettering in all supported languages/themes.
 const save=[];
 for(const lang of ['ru','en','de','fr'])for(const [name,colors]of Object.entries(palettes)){
  const paints=[];
  for(const p of [reference,page]){
   await p.evaluate(async lang=>{const c=window.__card;c.setConfig({...c._config,language:lang});await window.__hpTest.setMode('view');},lang);
   await p.waitForFunction(()=>!window.__card._modeTransitionBusy);await theme(p,colors);
   await p.locator('houseplan-card [data-hp=settings]').filter({visible:true}).first().click();
   const d=p.locator('houseplan-card hp-dialog[data-kind=settings]');await d.waitFor();await p.waitForTimeout(300);
   paints.push(await buttonPaint(d.locator('.hpf-footer [data-hp=dialog-confirm]')));
   await p.screenshot({path:join(output,`${lang}-${name}-save-${p===page?'product':'approved'}.png`)});
   await p.keyboard.press('Escape');await d.waitFor({state:'detached'});
  }
  out[`${lang}_${name}_approved_save_ink`]=paints.every(p=>p.height>=44&&p.textInkOffset!==null&&Math.abs(p.iconOffset)<=.25)&&Math.abs(paints[0].textInkOffset-paints[1].textInkOffset)<=.5;
  save.push({lang,theme:name,approved:paints[0],actual:paints[1]});
  console.log(lang,name,'Save paint',JSON.stringify(paints));
 }
 writeFileSync(join(output,'comparison.json'),JSON.stringify({base:UI_963_BASE,
  productFingerprint:await page.evaluate(()=>globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__),
  referenceFingerprint:await reference.evaluate(()=>globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__),
  ha:fixture.provenance,font:process.env.HP_QA_SEGOE_DIR?'Segoe UI':'pinned HA Roboto',dpr:1,out,measurements,save},null,2));
 await fixture.assertClean();checkAll(out);await finish(fixture.browser,out);
}finally{
 writeFileSync(join(output,'measurements.json'),JSON.stringify({out,measurements},null,2));await fixture.close();
}
