import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1920,height:1080}});
page.on('pageerror',e=>console.log(e.message.slice(0,200)));
try{
const result={};page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,100))});
await page.addInitScript(()=>{window.slow=[];new PerformanceObserver(list=>{for(const t of list.getEntries())slow.push([Math.round(t.startTime),Math.round(t.duration)])}).observe({type:'longtask',buffered:true})});
await page.route('**/fixture.json*',async route=>{const res=await route.fetch(), f=await res.json();const sp=f.config.spaces.find(s=>s.id==='lab_ground');sp.settings??={};sp.settings.opening_accent_3d={c:'#cc8866',a:.65};await route.fulfill({response:res,json:f});});
await page.goto('http://127.0.0.1:8891/HousePlan'+(process.argv[2].includes('base')?'?noPrewarm':''));
const wait=async id=>page.waitForFunction(id=>{const c=window.__lab?.card,h=c?._plan3dHost;return c?._space && (!id||c._space===id) && !c._floorPreparation?.pending && !c._booting && c._floorModelsReady() && c._spatial.hasCurrentPaint() && h?.viewport.painted && h.world.labModels.group.children.length>0 && !c._floorSwitch},id,{timeout:150000});
await wait(null);
const timer=setInterval(async()=>{try{writeFileSync(process.argv[2]+'.progress',JSON.stringify(await page.evaluate(()=>{const h=__lab.card._plan3dHost;return [performance.now(),__lab.warm,h?.held,h?.navigationFrame,h?.viewport?.refinement?.rounds,h?.viewport?.reveal.active,h?.world?.light.ledShadows.pending,__lab.card._bootFading,__lab.card._floorSwitch?.phase,slow.slice(-4)]})))}catch{}},1200);timer.unref();const base=process.argv[2].includes('base');
const save=()=>writeFileSync(process.argv[2],JSON.stringify(result));
result.start=await page.evaluate(()=>{const h=__lab.card._plan3dHost;window.main=h; window.initial=h.world;return Math.round(performance.now())});
await page.waitForFunction(()=>main.viewport.keepsFullPixels&&!main.viewport.refinement&&!main.viewport.reveal.active&&!main.world.loading);await page.waitForTimeout(1400);
const sleep=ms=>page.waitForTimeout(ms);

result.legacy=await page.evaluate(()=>{const c=__lab.card,sp=c._curSpaceCfg;window.door=sp.openings.find(o=>o.type==='door').id;const t=main.presentation.world.openingTints;return [sp.settings.opening_accent_3d,sp.openings.length,t?.length,t?.find(o=>o[0]===door)]});console.log(result.legacy);save();
await page.evaluate(()=>__lab.card.shadowRoot.querySelector('[data-mode="paint"]').click());await sleep(2900);
await page.evaluate(()=>__lab.card._editorSessions.session.pick({kind:'opening',id:door}));await sleep(650);
result.sections=await page.locator('.hp-paint-section-title').allTextContents();console.log(result.sections.map(s=>s.slice(0,40)));
result.edits=await page.evaluate(()=>{const e=__lab.card._editorSessions.session.editor;e.paintAll({material:'paint',color:'#884411'});const edge=e.target.sections.find(s=>s.label==='leaf_edge');const all=e.edits().map(x=>x.address.part);e.set(edge,{material:'paint',color:'#00ff00'});return [all,e.edits().map(x=>[x.address.part,x.after?.color])]});console.log(result.edits);save();
await sleep(750);result.painted=await page.evaluate(()=>{const w=__lab.card._plan3dHost.world,parts={};w.scene.traverse(o=>{const p=o.userData.paintPick;if(p?.id===door)parts[p.part]=(parts[p.part]||0)+1});return [w.architecturalFinishes?.openings?.get(door)?.leaf_edge,parts]});console.log(result.painted);save();
}finally{await browser.close()}
