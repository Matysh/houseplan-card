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
const h=main, v=h.viewport, o=v.output, r=o.renderer;
let draw=0,render=0,host=0,prep=0,ev=0,extra=0,calls=0,tris=0,loops=0;
const restore=[];
for(const [obj,key,cb] of [[h,'draw',d=>host+=d],[o,'draw',d=>draw+=d],[r,'render',d=>{render+=d;calls+=r.info.render.calls;tris+=r.info.render.triangles;loops++}],[main.world,'prepareColorScene',d=>prep+=d]]){
 const orig=obj[key];obj[key]=function(...args){const s=performance.now();try{return orig.apply(this,args)}finally{cb(performance.now()-s)}};restore.push(()=>obj[key]=orig);
}
const probe=()=>{const t=performance.now();for(let i=0;i<5;i++)cpuProbe();return +((performance.now()-t)/5).toFixed(3)};const cp=probe();
let n=0,now=performance.now();const t=now,frames=[];let last=now;let count=0;const sizes={};const paint=h.viewport.onPaint;h.viewport.onPaint=function(...a){count++;return paint.apply(this,a)};
while(now-t<2200){
 await new Promise(requestAnimationFrame);now=performance.now();frames.push(now-last);last=now;
 const e0=performance.now(); h.canvas.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,composed:true,pointerType:'mouse',clientX:502,clientY:402}));
 ev+=performance.now()-e0; sizes[h.canvas.width]=(sizes[h.canvas.width]??0)+1; h.navigate('pan',n++%40<20?2:-2,0);
}
for(let f of restore)f();h.viewport.onPaint=paint;h.held=false;h.flushPendingPose();
const sorted=frames.slice().sort((a,b)=>a-b);
const avg=t=>+(t/n).toFixed(2);
return {cp,cpu:probe(),host:avg(host),ev:avg(ev),draw:avg(draw),render:avg(render),prep:avg(prep),loops,calls:Math.round(calls/loops),tris:Math.round(tris/loops),views:o.views.size,park:h.parked.size,mem:{...r.info.memory,heap:Math.round(performance.memory.usedJSHeapSize/1e6)},sizes,start:Math.round(t),end:Math.round(now),fps:+(n*1000/(now-t)).toFixed(1),draws:count,p95:Math.round(sorted[Math.floor(n*.95)]),max:Math.round(sorted.at(-1)),long:frames.filter(v=>v>100).length};
});
await page.waitForFunction(()=>{const h=main;return h.viewport.keepsFullPixels&&!h.viewport.refinement&&!h.viewport.reveal.active&&!h.world.loading&&performance.now()-(slow.at(-1)?.[0]??0)-(slow.at(-1)?.[1]??0)>1300},null,{timeout:40000});
result.steady=await page.evaluate(()=>performance.now());
const state=()=>page.evaluate(()=>({time:Math.round(performance.now()),pending:main.world.light.reflections.dirty,probes:main.world.light.reflections.rooms.filter(r=>r.target&&r.stamp>=0).length,programs:main.viewport.output.renderer.info.programs.length,warm:__lab.warm.state}));await page.evaluate(()=>{window.cpuProbe=()=>{let start=performance.now(),x=121;for(let i=0;i<1900000;i++)x=Math.imul(x^i,13737);window.cpures=x;return +(performance.now()-start).toFixed(2)};cpuProbe();cpuProbe()});
result.steps=[];const step=async label=>{let t=await state();let q=await motion();result.steps.push({label,...t,...q});save();console.log(label,q.start,q.fps,q.host,q.render,q.cpu,q.park,q.calls,q.mem.heap,q.sizes);};
await step('first');await page.waitForTimeout(1700);await step('control');await page.waitForFunction(()=>__lab.warm.state==='ready',null,{timeout:85000});await page.waitForTimeout(1400);result.warm=await page.evaluate(()=>__lab.warm);
for(let i=0;i<10;i++){await step("ready"+i);await page.waitForTimeout(750)}save();}finally{await browser.close()}
