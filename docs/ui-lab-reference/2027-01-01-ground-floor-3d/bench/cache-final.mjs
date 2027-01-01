import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1366,height:820}});
page.on('pageerror',e=>console.log(e.message.slice(0,200)));
try{
await page.goto('http://127.0.0.1:8891/HousePlan');
const wait=async id=>page.waitForFunction(id=>{const c=window.__lab?.card,h=c?._plan3dHost;return c?._space && (!id||c._space===id) && !c._floorPreparation?.pending && !c._booting && c._floorModelsReady() && c._spatial.hasCurrentPaint() && h?.viewport.painted && h.world.labModels.group.children.length>0 && !c._floorSwitch},id,{timeout:150000});
await wait(null);await page.waitForTimeout(3200);
console.log("Prepared",await page.evaluate(()=>{const c=window.__lab.card;return [c._warmedFloors?.has(c._renderCfg.spaces[1]),c._floorPreparation.memory.size,c._floorPreparation.scheduler.metrics, c._floorPreparation.metrics.producers.map(p=>p.owner)]}));
const ids=await page.evaluate(()=>{
 const c=window.__lab.card,h=c._plan3dHost,w=h.world,gl=h.viewport.output.renderer.getContext();
 const stat={start:0,h,w,active:false};
 window.perf=stat;
 function watch(o,k,name=k){
 if(typeof o?.[k]!=='function')return;
 if(o!==c && o!==c._spatial && o!==c._floorPreparation && typeof CanvasRenderingContext2D!=='undefined' && !(o instanceof CanvasRenderingContext2D) && typeof Object.getPrototypeOf(o)[k]==='function')o=Object.getPrototypeOf(o); const prev=o[k];
 o[k]=function(...args){
 if(!stat.active)return prev.apply(this,args);
 const start=performance.now();
 try{return prev.apply(this,args)}finally{
 const t=performance.now();
 (stat.events[name]??=[]).push([Math.round(start-stat.start), +(t-start).toFixed(1)]);
 if(name==='onPaint'&&args[0]?.complete)stat.events.complete??=[[Math.round(t-stat.start),0]];
 }
 }
 }
 for(const [obj,method,name] of [[c,'_slideTo'],[c,'_restoreZoom'],[c,'render'],[c._floorPreparation,'ensure'],[h,'present','host'],[w,'present','world'],[w.labModels,'present','models'],[w.labModels,'dispose','freeModels'],[w,'presentContacts'],[w,'updateRoomFinishes'],[w,'presentMarkers'],[w.light.reflections,'render','reflections'],[w.light.reflections,'invalidate'],[h.viewport,'onPaint'],[h.viewport.output,'draw','gpuDraw'],[h.viewport.output,'renderColor'],[h.viewport.context,'drawImage','copy'],[h.viewport.output.renderer,'render','render3'],[w.light.shadows,'render','shadows'],[h.viewport.output,'compileFirstFrame'],[h.viewport.output.renderer,'setSize'],[h.viewport.output.renderer,'compile'],[h.viewport.output.renderer,'compileAsync'],[h,'dispose'],[c._spatial,'sync','sync3d'],[h.viewport.output,'createRenderer'],[h.viewport.output,'retireRenderer'],[h.viewport,'flush'],[w,'dispose','disposeWorld']]) watch(obj,method,name);
 stat.gpu=gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
 stat.mem=()=>({...window.__lab.card._plan3dHost.viewport.output.renderer.info.memory,programs:window.__lab.card._plan3dHost.viewport.output.renderer.info.programs.length});
 return c._serverCfg.spaces.map(s=>s.id)
});
console.log(await page.evaluate(()=>[perf.gpu,perf.mem()]));
const frames=[];
for(const i of [0,1,0,1,0,1,0,1,0]){
 if(frames.length){
 await page.evaluate(id=>{performance.clearResourceTimings();const s=window.perf;s.events={};s.active=true;s.last=window.__lab.card._plan3dHost;s.start=performance.now();window.__lab.card.shadowRoot.querySelector('[data-hp="space-tab"][data-space="'+id+'"]').click()},ids[i]);
 await wait(ids[i]);
 }
 const run=await page.evaluate(()=>{
 const s=window.perf,c=window.__lab.card,h=c._plan3dHost,cam=h.frame.camera;
 const result={id:c._space,elapsed:Math.round(performance.now()-s.start),same:h===s.last,cache:c._floorPreparation.metrics.memoryHits,presented:c._presentedFloors.size,mem:s.mem(),events:s.events,worker:c._floorPreparation.metrics.producers,resources:performance.getEntriesByType('resource').filter(x=>/glb|webp/.test(x.name)).length};
 result.images=performance.getEntriesByType('resource').filter(x=>/glb|webp/.test(x.name)).map(x=>x.name.slice(-18));
 result.predraw=h.viewport.painted?.complete;
 result.readyAt=s.events?.complete?.[0][0];
 result.worldMem=performance.memory.usedJSHeapSize;
 if(!h.viewport.context.hpTimed){const ctx=h.viewport.context,orig=ctx.drawImage;ctx.drawImage=function(...args){const t=performance.now();try{return orig.apply(this,args)}finally{if(s.active)(s.events.ctxCopy??=[]).push([Math.round(t-s.start),Math.round(performance.now()-t)])}};ctx.hpTimed=true}
 s.worlds??=new Map();result.sameWorld=s.worlds.get(c._space)===h.world;s.worlds.set(c._space,h.world);result.parked=h.parked?.size;result.idle=c._floorPreparation.memory.size;result.foreground=h.presentation.floorId;result.geometry=h.world.structure.children[0]?.geometry.uuid;result.model=h.world.labModels.group.children[0]?.uuid;result.workerJobs=c._floorPreparation.scheduler?.metrics?.workerJobs; s.active=false;
 if(h.viewport.onPaint!==s.paint){const old=h.viewport.onPaint;h.viewport.onPaint=function(f){if(f.complete && s.active)s.events.complete??=[[Math.round(performance.now()-s.start),0]];return old.call(this,f)};s.paint=h.viewport.onPaint}
 result.camera={pose:h.free?.state(),position:cam.position.toArray(),forward:cam.getWorldDirection(cam.position.clone()).toArray(),lens:cam.projectionMatrix.toArray(),bounds:h.presentation.content,aspect:h.viewport.layoutSize(),zoom:c._zoom};
 return result;
 });
 frames.push(run);
 console.log(run.id,run.elapsed,run.readyAt,run.same,run.sameWorld,run.parked,run.cache,run.foreground,run.events?.freeModels?.length,run.mem);
 writeFileSync(process.argv[2],JSON.stringify(frames));
 await page.waitForTimeout(2000);
}
}finally{await browser.close()}
