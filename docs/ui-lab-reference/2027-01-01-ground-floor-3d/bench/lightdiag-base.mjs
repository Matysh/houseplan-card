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
await page.waitForFunction(()=>main.viewport.keepsFullPixels&&!main.viewport.refinement&&!main.viewport.reveal.active&&!main.world.loading);await page.waitForTimeout(1400);
const sleep=ms=>page.waitForTimeout(ms);
const setup=()=>page.evaluate(()=>{
 const h=window.main=__lab.card._plan3dHost,w=h.world,l=w.light,v=h.viewport,o=v.output,r=o.renderer;
 if(!window.original) window.original={pixel:v.pixelSize, uniforms:l.uniforms.uHpLightCount.value,probes:l.reflections.rooms.map(p=>p.enabled.value),sources:h.presentation.world.lights};
 window.bench=async (mode,action,ms)=>{
 let events=0,sum=0,total=0,calls=0,tris=0,frames=[],count=0;
 const pre=r.render;
 r.render=function(...args){const s=performance.now();try{return pre.apply(this,args)}finally{sum+=performance.now()-s;events++;calls+=r.info.render.calls;tris+=r.info.render.triangles}};
 const isPaint=w.paintPick;
 const paint=v.onPaint;v.onPaint=function(...a){count++;return paint.apply(this,a)};
 const start=performance.now();let now=start,i=0;
 while(now-start<ms){
 await new Promise(requestAnimationFrame);const t=performance.now();frames.push(t-now);now=t;
 const dir=i++%24<12?1:-1;
 if(action==='orbit')h.navigate('orbit',dir*2.7,0);else h.navigate('dolly',dir*.095,0);
 }
 const sz=[h.canvas.width,h.canvas.height];
 if(action==='orbit')h.releaseOrbit(performance.now());
 v.onPaint=paint;r.render=pre;
 const sorted=frames.sort((a,b)=>a-b);
 return {mode,action,fps:+(1000*count/(now-start)).toFixed(1),p95:Math.round(sorted[Math.floor(frames.length*.95)]),render:+(sum/events).toFixed(2),calls:Math.round(calls/events),tris:Math.round(tris/events),sz,n:l.uniforms.uHpLightCount.value,paint:isPaint,cut:!!w.cut,depth:l.depthWanted};
 };
});
await setup();result.samples=[];
const sample=async(mode,actions=['orbit','dolly'],ms=1250)=>{
 await page.evaluate(mode=>{const h=main,w=h.world,l=w.light,v=h.viewport,g=window.original;
 const paint=w.paintPick;
 v.pixelSize=function(x){const sz=g.pixel.call(this,1);if(mode==='narrow')sz.width=1006;return sz};
 if(!paint){l.uniforms.uHpLightCount.value=['dark','none'].includes(mode)?0:g.uniforms;
 w.viewOverlays.visible=!['hidden','none'].includes(mode);
 w.ribbons.visible=mode!=='ribbon';
 l.reflections.rooms.forEach((p,i)=>p.enabled.value=['mirror','none'].includes(mode)?0:g.probes[i]);
 }
 h.draw(true);
 },mode);
 await sleep(350);
 for(const a of actions){const q=await page.evaluate(([m,a,ms])=>bench(m,a,ms),[mode,a,ms]);result.samples.push(q);console.log(mode,a,q.fps,q.render,q.calls,q.sz,q.n);save();await sleep(450)}
};
for(let m of ['warmup','view','dark','mirror','hidden','ribbon','none','narrow','view2'])await sample(m);
await page.evaluate(()=>__lab.card.shadowRoot.querySelector('[data-mode="paint"]').click());await sleep(3900);await setup();await sample('paint');await sample('paint2');
}finally{await browser.close()}
