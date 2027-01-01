import {waitForUiKitPaint} from './helpers/ui-kit-paint.mjs';
// Properties follows the independent #1924 UI Lab prototype. Global Settings still uses #963.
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
const scenarios=JSON.parse(readFileSync(new URL('./fixtures/ui-polish-1924-properties-reference.json',import.meta.url)));
// The editor menus unification later gave the strip its own delete, bind and unbind commands.
// The approved prototype has none, so they are declared here and its measurements stay as taken:
// its action row moves up by one 44px row, all the rest is unchanged.
const led=scenarios.scenes.led,button=(key,label,box)=>({key,label,disabled:false,box,radius:'5px',font:'12px'});
const ledRow=led.buttons.slice(0,2),ledSave=led.buttons.slice(2);
led.buttons=[button('properties-delete','Удалить ленту',[312,17.296875,32,32]),
 ...ledRow.map(b=>({...b,box:[b.box[0],b.box[1]-44,b.box[2],b.box[3]]})),
 button('properties-led-bind','Сменить устройство',[17,905,159.5,36]),
 button('properties-led-unbind','Отвязать',[184.5,905,159.5,36]),...ledSave];
const targets=[
 ['wall','plan','[data-hp=partition][data-id=wall]'],['column','plan','[data-hp=wall-column][data-id=column]'],
 ['window','plan','.opening[data-id=window] .op-hit'],['door','plan','.opening[data-id=door] .op-hit'],
 ['rectangle','decor','.decorlayer [data-id=rect]'],['text','decor','.decorlayer [data-id=text]'],
 ['device','devices','.dev[data-id=lamp]'],['led','devices','[data-led-select=led]'],['contour','plan','@contour'],
];
const panel=page.locator('houseplan-card [data-hp=properties-panel]');
const settle=()=>page.evaluate(()=>window.__hpTest.settled());
const select=async(id,mode,selector)=>{
 await page.evaluate(async mode=>{await window.__hpTest.setMode('view');await window.__hpTest.setMode(mode);},mode);
 await page.waitForFunction(()=>!window.__card._modeTransitionBusy&&!window.__card._cameraTransition.active);
 await settle();
 const hit=page.locator('houseplan-card '+(selector==='@contour'?'.plan-svg':selector));
 if(id==='contour'){
  const point=await hit.evaluate(el=>{const s=window.__ui963FixtureScale,p=new DOMPoint(400*s,100*s).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y};});
  await page.mouse.click(point.x,point.y);
 }else if(id==='wall'){
  const r=await hit.boundingBox();await hit.click({position:{x:r.width*.25,y:r.height/2}});
 }else if(id==='led'){
  const point=await hit.evaluate(el=>{
   const root=el.getRootNode();
   for(const f of [.15,.3,.45,.6,.75,.9]){
    const p=el.getPointAtLength(el.getTotalLength()*f).matrixTransform(el.getScreenCTM());
    if(root.elementFromPoint(p.x,p.y)===el)return {x:p.x,y:p.y};
   }
   throw Error('No exposed LED hit target');
  });
  await page.mouse.move(point.x,point.y,{steps:10});
  await page.mouse.click(point.x,point.y,{button:'right'});
  const menu=page.locator('houseplan-card [data-hp=editor-target-menu][data-id=led]:not([inert])');
  await menu.locator('[data-action=editor-context-properties]').click();
  await panel.locator('[data-property=led_height_0]').waitFor();
 }else await hit.click();
 await settle();
 await panel.evaluate(el=>Promise.allSettled(el.getAnimations({subtree:true}).map(a=>a.finished)));
};
const metrics=()=>panel.evaluate(panel=>{
 const p=panel.getBoundingClientRect();
 const box=el=>{const r=el.getBoundingClientRect();return [r.x-p.x,r.y-p.y,r.width,r.height];};
 const shown=el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0;};
 const groups=[...panel.querySelectorAll('.hp-prop-group')].filter(shown);
 const objectIdentity=groups.flatMap((section,index)=>{
  const input=section.querySelector('[data-field="plan-object-id"]');
  if(!input)return [];
  const copy=section.querySelector('[data-action="plan-object-copy-link"]');
  return [{id:input.value,readonly:input.readOnly,copy:!!copy&&!copy.disabled&&shown(copy),last:index===groups.length-1}];
 });
 return {title:panel.querySelector('.hp-prop-title')?.textContent.trim(),panel:box(panel),objectIdentity,
  groups:groups.filter(section=>!section.querySelector('[data-field="plan-object-id"]')).map(section=>({
   title:section.querySelector('summary')?.textContent.trim(),box:box(section),
   fields:[...section.querySelectorAll('[data-property]')].filter(shown).map(f=>[f.dataset.property,box(f)]),
   hints:[...section.querySelectorAll('.hp-prop-hint')].filter(shown).map(f=>[f.textContent.trim(),box(f)]),
  })),buttons:[...panel.querySelectorAll('.hp-prop-action')].filter(shown).map(b=>{
   const s=getComputedStyle(b);return {key:b.dataset.action,label:b.getAttribute('aria-label')||b.textContent.trim(),disabled:b.matches(':disabled,[aria-disabled=true]'),
    box:box(b),ink:s.color,bg:s.backgroundColor,border:s.borderColor,radius:s.borderRadius,font:s.fontSize,opacity:s.opacity,cursor:s.cursor};
  })};
});
const near=(a,b)=>a?.length===b?.length&&a.every((v,i)=>Math.abs(v-b[i])<=1);
const same=JSON.stringify;
const namedRows=(rows,expected)=>rows.length===expected.length&&rows.every(([key,box],i)=>key===expected[i][0]&&near(box,expected[i][1]));
const rgb=hex=>'rgb('+hex.slice(1).match(/../g).map(byte=>parseInt(byte,16)).join(', ')+')';
const actionPaint=(actual,expected,colors)=>{
 const danger=expected.key==='properties-delete',primary=expected.key==='properties-save';
 const ink=primary?'rgb(255, 255, 255)':danger?'rgb(219, 68, 55)':rgb(colors[2]);
 const bg=primary?rgb(colors[5]):'rgba(0, 0, 0, 0)';
 const border=primary?bg:danger?ink:rgb(colors[4]);
 return actual?.ink===ink&&actual.bg===bg&&actual.border===border&&actual.font===expected.font
  &&actual.radius===expected.radius&&actual.opacity===(expected.disabled?'0.5':'1')
  &&actual.cursor===(expected.disabled?'not-allowed':'pointer');
};
try{
 await prepareUi963Page(page,fixture.url);await assertFreshDemoBundle(page,fileURLToPath(new URL('..',import.meta.url)));
 // The independent #1924 measurements use pinned HA Roboto at DPR 1.
 // The optional Segoe forensic comparison still applies to the unchanged #963 global dialog below.
 await applyHaDialogTypography(page);
 const reference=await createUi963Reference(fixture);await setup(reference);
 for(const [name,colors]of Object.entries(palettes)){
  await theme(page,colors);
  for(const [scene,mode,selector]of targets){
   await select(scene,mode,selector);
   const expected=scenarios.scenes[scene],actual=await metrics(),prefix=name+'_'+scene;
   out[prefix+'_selected']=actual.title===expected.title;
   out[prefix+'_panel']=near(actual.panel,expected.panel);
   // #2139 adds a separate block with the fixture object's ID and its link.
   const expectedIdentity=['wall','window','door','contour'].includes(scene)
    ? [{id:scene,readonly:true,copy:true,last:true}] : [];
   out[prefix+'_object_identity']=same(actual.objectIdentity)===same(expectedIdentity);
   out[prefix+'_sections']=actual.groups.length===expected.groups.length&&actual.groups.every((g,i)=>g.title===expected.groups[i].title&&near(g.box,expected.groups[i].box));
   out[prefix+'_fields']=actual.groups.length===expected.groups.length&&actual.groups.every((g,i)=>namedRows(g.fields,expected.groups[i].fields));
   out[prefix+'_hints']=actual.groups.length===expected.groups.length&&actual.groups.every((g,i)=>namedRows(g.hints,expected.groups[i].hints));
   const signature=xs=>xs.map(({key,label,disabled})=>[key,label,disabled]);
   out[prefix+'_action_semantics']=same(signature(actual.buttons))===same(signature(expected.buttons));
   out[prefix+'_action_geometry']=actual.buttons.length===expected.buttons.length&&actual.buttons.every((a,i)=>near(a.box,expected.buttons[i].box));
   out[prefix+'_action_paint']=actual.buttons.length===expected.buttons.length&&actual.buttons.every((a,i)=>actionPaint(a,expected.buttons[i],colors));
   measurements.push({scene:prefix,expected,actual});
   await panel.screenshot({path:join(output,prefix+'-product.png')});
   for(const action of expected.buttons.filter(a=>a.disabled)){
    const before=await page.evaluate(()=>JSON.stringify(window.__card._serverCfg));
    await panel.locator('.hp-prop-action[data-action="'+action.key+'"]').hover();
    await waitForUiKitPaint(page);
    const hovered=(await metrics()).buttons.find(a=>a.key===action.key);
    out[prefix+'_'+action.key+'_disabled_hover']=actionPaint(hovered,action,colors)
      &&before===await page.evaluate(()=>JSON.stringify(window.__card._serverCfg));
   }
   await page.mouse.move(0,0);await waitForUiKitPaint(page);
  }
 }
 if(process.env.HP_QA_SEGOE_DIR)await setup(page);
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
 writeFileSync(join(output,'comparison.json'),JSON.stringify({base:UI_963_BASE,propertiesReference:scenarios.provenance,
  productFingerprint:await page.evaluate(()=>globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__),
  referenceFingerprint:await reference.evaluate(()=>globalThis.__HOUSEPLAN_BUILD_FINGERPRINT__),
  ha:fixture.provenance,font:process.env.HP_QA_SEGOE_DIR?'Segoe UI':'pinned HA Roboto',dpr:1,out,measurements,save},null,2));
 await fixture.assertClean();checkAll(out);await finish(fixture.browser,out);
}finally{
 writeFileSync(join(output,'measurements.json'),JSON.stringify({out,measurements},null,2));await fixture.close();
}
