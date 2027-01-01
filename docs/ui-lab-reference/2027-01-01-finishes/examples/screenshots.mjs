import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1600,height:1000}});
page.on('pageerror',e=>console.log(e.message.slice(0,200)));
try{
const result={};page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,100))});
await page.addInitScript(()=>{window.slow=[];new PerformanceObserver(list=>{for(const t of list.getEntries())slow.push([Math.round(t.startTime),Math.round(t.duration)])}).observe({type:'longtask',buffered:true})});
await page.goto('http://127.0.0.1:8891/HousePlan'+(process.argv[2].includes('base')?'?noPrewarm':''));
const wait=async id=>page.waitForFunction(id=>{const c=window.__lab?.card,h=c?._plan3dHost;return c?._space && (!id||c._space===id) && !c._floorPreparation?.pending && !c._booting && c._floorModelsReady() && c._spatial.hasCurrentPaint() && h?.viewport.painted && h.world.labModels.group.children.length>0 && !c._floorSwitch},id,{timeout:150000});
await wait(null);
const timer=setInterval(async()=>{try{writeFileSync(process.argv[2]+'.progress',JSON.stringify(await page.evaluate(()=>{const h=__lab.card._plan3dHost;return [performance.now(),__lab.warm,h?.held,h?.navigationFrame,h?.viewport?.refinement?.rounds,h?.viewport?.reveal.active,h?.world?.light.ledShadows.pending,__lab.card._bootFading,__lab.card._floorSwitch?.phase,slow.slice(-4)]})))}catch{}},1200);timer.unref();const base=process.argv[2].includes('base');
const save=()=>writeFileSync(process.argv[2],JSON.stringify(result));
result.start=await page.evaluate(()=>{const h=__lab.card._plan3dHost;window.main=h; window.initial=h.world;return Math.round(performance.now())});
await page.waitForFunction(()=>main.viewport.keepsFullPixels&&!main.viewport.refinement&&!main.viewport.reveal.active&&!main.world.loading);await page.waitForTimeout(1400);
const sleep=ms=>page.waitForTimeout(ms);
async function shot(name){await sleep(1300);await page.screenshot({path:process.argv[2].replace('.json','-'+name+'.png')});console.log(name)}
await shot('view');

await page.evaluate(()=>__lab.card.shadowRoot.querySelector('[data-mode="paint"]').click());await sleep(2900);
await page.evaluate(()=>{const c=__lab.card,s=c._editorSessions.session,e=s.editor;window.e=e;s.pick({kind:'wallCut',id:'all'});const part=e.target.sections[0];e.setMaterial(part,'tile');e.set(part,{material:'tile',color:'#884411',variant:'subway',gloss:'satin',cell_cm:[30,15],layout:'half',joint:{mm:3,color:'#112233'},angle:35,offset_cm:[1,3]});e.setMaterial(part,'paint');e.set(part,{material:'paint',color:'#0055aa'});});await sleep(500);
const tile=page.locator('.hp-paint-sample').nth(1);await tile.click({timeout:4000});
await shot('cut');result.single=await page.evaluate(()=>e.draft.get(e.target.sections[0].address));console.log(result.single);save();
if(result.single?.color!=='#0055aa'||result.single?.variant!=='subway'||result.single?.gloss!=='satin'||result.single?.joint.mm!==3||result.single?.angle!==35)throw Error('wrong tile');
await page.evaluate(()=>{const c=__lab.card,s=c._editorSessions.session;e.abandon();s.pick({kind:'opening',id:c._curSpaceCfg.openings.find(o=>o.type==='door').id});});await sleep(500);

await shot('door');
await page.evaluate(async()=>{let c=__lab.card;await c._ensureEditorRuntime();c._editorRuntime._openSpaceDialog('edit',c._space,'3d')});await sleep(1400);
await page.evaluate(()=>{let el=__lab.card.renderRoot.querySelector('input[data-field="wall-transparency-3d"]');el.value='35';el.dispatchEvent(new Event('input',{bubbles:true,composed:true}));});
await shot('settings');
}finally{await browser.close()}
