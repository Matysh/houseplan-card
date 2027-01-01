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
const state=()=>page.evaluate(()=>({time:Math.round(performance.now()),pending:main.world.light.reflections.dirty,probes:main.world.light.reflections.rooms.filter(r=>r.target&&r.stamp>=0).length,programs:main.viewport.output.renderer.info.programs.length,warm:__lab.warm.state}));
await page.evaluate(()=>{window.counts=[];window.ev=[];const v=main.viewport,fn=v.pick;v.pick=function(...args){const p=fn.apply(this,args);counts.push([main.routeMotionActive,p]);return p};main.canvas.closest('.stage').addEventListener('hp-3d-route-frame',e=>ev.push(e.detail));});
await page.mouse.move(550,360);
await page.mouse.wheel(0,-100);
await page.waitForTimeout(800);
const examine=()=>page.evaluate(()=>{const o=__lab.card.shadowRoot.querySelector('hp-zigbee-topology-overlay');return {events:ev.splice(0).filter(k=>k!=='paint'),hits:counts.length,inMotion:counts.splice(0).filter(x=>x[0]).length,moving:main.routeMotionActive,full:main.viewport.keepsFullPixels,overlay:!!o,active:o?._hovered,free:main.freeCamera}});
result.wheel=await examine();
await page.mouse.down({button:'right'});
await page.mouse.move(694,404,{steps:55});result.pan=await examine();
await page.mouse.up({button:'right'});await page.waitForTimeout(800);result.released=await examine();
const target=await page.evaluate(()=>{for(const m of main.markers){let p=main.screenRouteAnchor(m.id);if(p&&p[0]>110&&p[0]<900&&p[1]>130&&p[1]<740&&main.pickPaintedDevice(...p)===m.id)return {p,id:m.id}}});
if(target){await page.mouse.move(...target.p);await page.waitForTimeout(700);result.hover=await examine();result.hover.id=target.id;
 await page.mouse.wheel(0,100);await page.waitForTimeout(950);result.hoverAfter=await examine();}
console.log(result);save();}finally{await browser.close()}
