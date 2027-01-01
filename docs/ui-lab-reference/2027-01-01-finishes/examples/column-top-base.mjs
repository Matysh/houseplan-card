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


await page.evaluate(()=>__lab.card.shadowRoot.querySelector('[data-mode="paint"]').click());await sleep(2900);
await page.evaluate(()=>{const c=__lab.card,s=c._editorSessions.session,e=s.editor;window.e=e;s.pick({kind:'wallCut',id:'all'});const part=e.target.sections[0];e.setMaterial(part,'tile');e.set(part,{material:'tile',color:'#884411',variant:'subway',gloss:'satin',cell_cm:[30,15],layout:'half',joint:{mm:3,color:'#112233'},angle:35,offset_cm:[1,3]});e.setMaterial(part,'paint');e.set(part,{material:'paint',color:'#0055aa'});});await sleep(500);
const tile=page.locator('.hp-paint-sample').nth(1);await tile.click({timeout:4000});
await shot('cut');result.single=await page.evaluate(()=>e.draft.get(e.target.sections[0].address));console.log(result.single);save();
if(result.single?.color!=='#0055aa'||result.single?.variant!=='subway'||result.single?.gloss!=='satin'||result.single?.joint.mm!==3||result.single?.angle!==35)throw Error('wrong tile');

result.column=await page.evaluate(()=>{
 const c=__lab.card,h=c._plan3dHost,w=h.world,s=c._editorSessions.session;
 const column=c._spaceModel().wall_columns[0], [x,z]=column.center;
 const frame=h.viewport.interactiveFrame(.5,.5),cam=frame.camera, box=h.canvas.getBoundingClientRect();
 const y=Math.max(...w.paintGeometry.caps.map(f=>f[0][0][2]));
 const v=cam.position.clone().set(x,y,z).project(cam);
 const event={clientX:box.left+(1+v.x)*box.width/2,clientY:box.top+(1-v.y)*box.height/2};
 const top=s.hit(event), hit=h.paintPick(event.clientX,event.clientY);
 const masonry=w.architecturalFinishes.masonry;
 const sides=masonry.splitSides(w.paintGeometry.sides).painted.filter(row=>row.finish===column.finish||row.finish?.color===column.finish?.color);
 const caps=masonry.splitCaps(w.paintGeometry.caps).painted.map(row=>row.finish?.color);
 const p=h.presentation.world;
 const outline=w.paintOutlineTargets(s.editor.outline(true),p.paintSources,p.rooms,p.renderWallHeight);
 return {id:column.id,x,y,z,event,hit,top,sides:sides.length,caps,full:outline.faces.some(row=>row.faces===w.paintGeometry.caps),finish:w.architecturalFinishes.wallCut};
});console.log(result.column);save();
if(result.column.top?.kind!=='wallCut'||!result.column.full||!result.column.sides||result.column.caps.length)throw Error('wrong column');
}finally{await browser.close()}
