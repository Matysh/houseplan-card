import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1920,height:1080}});
page.on('pageerror',e=>console.log(e.message.slice(0,200)));
try{
const result={};page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,100))});
await page.addInitScript(()=>{window.slow=[];new PerformanceObserver(list=>{for(const t of list.getEntries())slow.push([Math.round(t.startTime),Math.round(t.duration)])}).observe({type:'longtask',buffered:true})});
await page.route('**/fixture.json*',async route=>{const res=await route.fetch(), f=await res.json();const sp=f.config.spaces.find(s=>s.id==='lab_ground');sp.settings??={};sp.settings.wall_fill={c:'#ff0000',a:.35};sp.settings.wall_transparency_3d=0;sp.wall_cut_finish={material:'wood',color:'#223344'};await route.fulfill({response:res,json:f});});
await page.goto('http://127.0.0.1:8891/HousePlan'+(process.argv[2].includes('base')?'?noPrewarm':''));
const wait=async id=>page.waitForFunction(id=>{const c=window.__lab?.card,h=c?._plan3dHost;return c?._space && (!id||c._space===id) && !c._floorPreparation?.pending && !c._booting && c._floorModelsReady() && c._spatial.hasCurrentPaint() && h?.viewport.painted && h.world.labModels.group.children.length>0 && !c._floorSwitch},id,{timeout:150000});
await wait(null);
const timer=setInterval(async()=>{try{writeFileSync(process.argv[2]+'.progress',JSON.stringify(await page.evaluate(()=>{const h=__lab.card._plan3dHost;return [performance.now(),__lab.warm,h?.held,h?.navigationFrame,h?.viewport?.refinement?.rounds,h?.viewport?.reveal.active,h?.world?.light.ledShadows.pending,__lab.card._bootFading,__lab.card._floorSwitch?.phase,slow.slice(-4)]})))}catch{}},1200);timer.unref();const base=process.argv[2].includes('base');
const save=()=>writeFileSync(process.argv[2],JSON.stringify(result));
result.start=await page.evaluate(()=>{const h=__lab.card._plan3dHost;window.main=h; window.initial=h.world;return Math.round(performance.now())});
await page.waitForFunction(()=>main.viewport.keepsFullPixels&&!main.viewport.refinement&&!main.viewport.reveal.active&&!main.world.loading);await page.waitForTimeout(1400);
const sleep=ms=>page.waitForTimeout(ms);

await page.evaluate(async()=>{const c=__lab.card;await c._ensureEditorRuntime();c._editorRuntime._openSpaceDialog('edit',c._space,'3d')});await sleep(1300);
console.log(await page.evaluate(()=>{let c=__lab.card;return [c._space,c._spaceDialog?.mode,c._spaceDialog?.wallTransparency3d,[...c.renderRoot.querySelectorAll('hp-dialog')].map(x=>x.dataset.kind),[...c.renderRoot.querySelectorAll('[data-section-target]')].map(x=>x.dataset.sectionTarget),[...c.renderRoot.querySelectorAll('input')].map(x=>x.dataset.field).filter(x=>x?.includes('3d'))]}));
const field=page.locator('input[data-field="wall-transparency-3d"]');page.setDefaultTimeout(15000);
result.form=await field.evaluate(el=>[el.value,el.min,el.max,el.parentElement.innerText,el.getAttribute("aria-label")]);console.log(result.form);save();
const read=()=>page.evaluate(()=>{const c=__lab.card,h=c._plan3dHost,w=h.world,d=h.presentation.world.display;const meshes=[...w.structure.children.slice(1),...w.joinedCut.children];const set=new Set();for(let x of meshes){if(!x.isMesh)continue;for(let m of [x.material].flat()){if(m.visible)set.add(m.opacity)}}return [c._spaceDialog?.wallTransparency3d,d.wallTransparency3d,d.wallFill,[...set].slice(0,8),w.architecturalFinishes?.wallCut?.material]});
result.rows=[];for(let n of [0,45,100,150,-1,35]){await page.evaluate(n=>{const el=__lab.card.renderRoot.querySelector('input[data-field="wall-transparency-3d"]');el.value=String(n);el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));el.dispatchEvent(new Event('change',{bubbles:true,composed:true}));},n);await sleep(470);const row=[n,await field.inputValue(),...await read()];console.log(row);result.rows.push(row);save()}
await page.evaluate(()=>__lab.card._saveSpaceDialog());await sleep(800);result.saved=await page.evaluate(()=>{const c=__lab.card;return [c._curSpaceCfg.settings.wall_fill,c._curSpaceCfg.settings.wall_transparency_3d,c._spaceDialog?.error]});console.log(result.saved);save();
}finally{await browser.close()}
