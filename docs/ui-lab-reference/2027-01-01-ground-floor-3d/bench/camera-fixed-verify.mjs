import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1366,height:820}});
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
const motion=()=>page.evaluate(async()=>{
const h=main;let n=0,now=performance.now();const t=now,frames=[];let last=now;let count=0;const paint=h.viewport.onPaint;h.viewport.onPaint=function(...a){count++;return paint.apply(this,a)};
while(now-t<3600){
 await new Promise(requestAnimationFrame);now=performance.now();frames.push(now-last);last=now;
 h.canvas.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,composed:true,pointerType:'mouse',clientX:502,clientY:402}));
 h.navigate('pan',n++%40<20?2:-2,0);
}
h.viewport.onPaint=paint;h.held=false;h.flushPendingPose();
const sorted=frames.slice().sort((a,b)=>a-b);
return {start:Math.round(t),end:Math.round(now),fps:+(n*1000/(now-t)).toFixed(1),draws:count,p95:Math.round(sorted[Math.floor(n*.95)]),max:Math.round(sorted.at(-1)),long:frames.filter(v=>v>100).length};
});
await page.waitForFunction(()=>{const h=main;return h.viewport.keepsFullPixels&&!h.viewport.refinement&&!h.viewport.reveal.active&&!h.world.loading&&performance.now()-(slow.at(-1)?.[0]??0)-(slow.at(-1)?.[1]??0)>1300},null,{timeout:40000});
result.steady=await page.evaluate(()=>performance.now());
const state=()=>page.evaluate(()=>({time:Math.round(performance.now()),pending:main.world.light.reflections.dirty,probes:main.world.light.reflections.rooms.filter(r=>r.target&&r.stamp>=0).length,programs:main.viewport.output.renderer.info.programs.length,warm:__lab.warm.state}));result.before=await state();result.first=await motion();result.stop=await state();console.log(result.before,result.first,result.stop);save();
await page.waitForTimeout(1700);
result.control=await motion();console.log('control',result.control);save();
if(!base)await page.waitForFunction(()=>['rendering','ready','failed','skipped'].includes(__lab.warm?.state),null,{timeout:60000}).catch(()=>{});else await page.waitForTimeout(5100);result.interrupt=await page.evaluate(()=>({state:__lab.warm?.state,now:performance.now()}));
result.during=await motion();console.log('motion',result.during);save();
if(!base)await page.waitForFunction(()=>['ready','failed','skipped'].includes(window.__lab.warm?.state),null,{timeout:85000}).catch(()=>{});
else await page.waitForTimeout(5500);
result.idle=await page.evaluate(()=>{const w=main.parked.get('lab_upper');window.second=w;return {now:Math.round(performance.now()),same:main.world===initial,mem:{...main.viewport.output.renderer.info.memory},cache:main.parked.size,prep:__lab.card._floorPreparation.memory.size,warm:__lab.warm,model:w?.labModels.group.children[0]?.uuid,slow:slow.filter(a=>a[0]>=__lab.warm.begin-10)}});console.log(JSON.stringify(result.idle));save();
await page.waitForTimeout(1400);result.after=await motion();console.log('after',result.after);save();
await page.waitForTimeout(1500);
for(const id of ['lab_upper','lab_ground','lab_upper']){
 await page.evaluate(id=>{window.clickAt=performance.now();window.tr=[];
if(!main.inst){
main.inst=true;
for (const [o,m] of [[main.viewport.output,'draw'],[main,'presentNow'],[__lab.card,'_slideTo'],[__lab.card,'render'],[window.second,'present']])if(o && o[m]){
const b=o[m];o[m]=function(...args){const t=performance.now(),k=this?.floorInkKey;try{return b.apply(this,args)}finally{let dt=performance.now()-t;if(dt>5||k)tr.push([m,Math.round(t-clickAt),Math.round(dt),k?k.map((v,i)=>v!==this.floorInkKey?.[i]?i:-1).filter(i=>i>=0):null])}}}}
window.complete=0;const h=main; const o=h.viewport.onPaint;h.viewport.onPaint=function(f){if(f.complete && h.presentation.floorId===id){window.complete=performance.now()-clickAt;h.viewport.onPaint=o} return o.call(this,f)};__lab.card.shadowRoot.querySelector('[data-hp="space-tab"][data-space="'+id+'"]').click()},id);
 await wait(id);
 const step=await page.evaluate(id=>({tr:window.tr,id,ms:Math.round(performance.now()-clickAt),paint:Math.round(complete),same:main===__lab.card._plan3dHost&&main.world===(id==='lab_upper'?second:initial),model:main.world.labModels.group.children[0]?.uuid,mem:{...main.viewport.output.renderer.info.memory}}),id);
 (result.steps??=[]).push(step);console.log({...step,tr:undefined});save();
 await page.waitForTimeout(1300);
}
}finally{await browser.close()}
