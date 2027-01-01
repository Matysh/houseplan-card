import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:3840,height:2160}});
page.on('pageerror',e=>console.log(e.message.slice(0,200)));
try{
const result={};page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,100))});
await page.addInitScript(()=>{window.slow=[];new PerformanceObserver(list=>{for(const t of list.getEntries())slow.push([Math.round(t.startTime),Math.round(t.duration)])}).observe({type:'longtask',buffered:true})});
const ids=['lab_marker_187','lab_marker_102','lab_marker_101'];
await page.route('**/fixture.json*',async route=>{const res=await route.fetch(), f=await res.json();for(const m of f.config.markers){if(ids.includes(m.id))m.tap_action='toggle';if(m.id==='lab_marker_113')m.controls=null;}f.virtualLightsOff=[...new Set([...(f.virtualLightsOff||[]),...ids])];await route.fulfill({response:res,json:f});});
await page.addInitScript(()=>{const gl=WebGL2RenderingContext.prototype,source=gl.shaderSource;gl.shaderSource=function(sh,s){if(s.includes('return hpPointFilter(')){s=s.replace('softness : uHpShadowSoftness','softness : abs(uHpShadowSoftness)').replace('return hpPointFilter(',"      if (uHpShadowSoftness < 0.0) {\n        float total = 0.0;\n        for (int j=0;j<4;j++) {\n          total+=hpPointTap(atlasOffset,tile.zw,uv,uHpShadowFilter[j]*radius*2.828427,slope,q.z,bias);\n        }\n        return total*.25;\n      }\n"+'return hpPointFilter(');window.testShaders=(window.testShaders||0)+1}return source.call(this,sh,s)}});await page.goto('http://127.0.0.1:8891/HousePlan'+(process.argv[2].includes('base')?'?noPrewarm':''));
const wait=async id=>page.waitForFunction(id=>{const c=window.__lab?.card,h=c?._plan3dHost;return c?._space && (!id||c._space===id) && !c._floorPreparation?.pending && !c._booting && c._floorModelsReady() && c._spatial.hasCurrentPaint() && h?.viewport.painted && h.world.labModels.group.children.length>0 && !c._floorSwitch},id,{timeout:150000});
await wait(null);
const timer=setInterval(async()=>{try{writeFileSync(process.argv[2]+'.progress',JSON.stringify(await page.evaluate(()=>{const h=__lab.card._plan3dHost;return [performance.now(),__lab.warm,h?.held,h?.navigationFrame,h?.viewport?.refinement?.rounds,h?.viewport?.reveal.active,h?.world?.light.ledShadows.pending,__lab.card._bootFading,__lab.card._floorSwitch?.phase,slow.slice(-4)]})))}catch{}},1200);timer.unref();const base=process.argv[2].includes('base');
const save=()=>writeFileSync(process.argv[2],JSON.stringify(result));
result.start=await page.evaluate(()=>{const h=__lab.card._plan3dHost;window.main=h; window.initial=h.world;return Math.round(performance.now())});
await page.waitForFunction(()=>main.viewport.keepsFullPixels&&!main.viewport.refinement&&!main.viewport.reveal.active&&!main.world.loading);await page.waitForTimeout(1400);
const sleep=ms=>page.waitForTimeout(ms);
const setup=()=>page.evaluate(()=>{
 const h=window.main=__lab.card._plan3dHost,w=h.world,l=w.light,v=h.viewport,o=v.output,r=o.renderer;
 h.startFree();window.startPose=h.free.state();
if(!window.original) window.original={pixel:v.pixelSize, uniforms:l.uniforms.uHpLightCount.value,probes:l.reflections.rooms.map(p=>p.enabled.value),cut:w.cut,project:h.projectOverlays,caption:h.captions.update,sources:h.presentation.world.lights};
 window.bench=async (mode,action,ms)=>{
 let events=0,sum=0,total=0,calls=0,tris=0,frames=[],count=0;
 const pre=r.render;
 r.render=function(...args){const s=performance.now();try{return pre.apply(this,args)}finally{sum+=performance.now()-s;events++;calls+=r.info.render.calls;tris+=r.info.render.triangles}};
 const isPaint=w.paintPick;h.free.interpolate(startPose,startPose,1,h.canvas.width/h.canvas.height);h.draw(true);await new Promise(r=>setTimeout(r,140));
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

const light=async n=>{
await page.evaluate(({ids,n})=>{const c=__lab.card;const off=new Set(c._virtualLights.off);ids.forEach((id,i)=>i<n?off.delete(id):off.add(id));c._virtualLights={...c._virtualLights,rev:c._virtualLights.rev+1,off};c._capturedSnapshotVirtual='';c.requestUpdate()}, {ids,n});
await sleep(n===1?4600:1900);
await page.evaluate(()=>{if(!main.presentation){console.error("changed "+__lab.card._space+" "+__lab.card._mode+" "+!!__lab.card._plan3dHost);if(__lab.card._plan3dHost)window.main=__lab.card._plan3dHost}});const info=await page.evaluate(()=>{const h=main,l=h.world.light;return [h.presentation.world.lights.map(s=>[s.id,s.intensity,s.points.length,s.surfaces?.length]),l.depthExact,l.shadows.active,l.shadows.casterSlots,__lab.card._renderDevices.filter(d=>d.id==='lab_marker_113').map(d=>[d.entities,d.marker.controls]),__lab.card._renderDevices.find(d=>d.id==='lab_marker_101').marker.tap_action]});
console.log(JSON.stringify(info).slice(0,440));result['light'+n]=info;save();
};
const run=async (mode,scale=1,actions=['orbit','dolly'],ms=1100)=>{
await page.evaluate(scale=>{main.viewport.pixelSize=function(x){return original.pixel.call(this,scale)}} ,scale);
for(const a of actions){const q=await page.evaluate(([m,a,ms])=>bench(m,a,ms),[mode,a,ms]);result.samples.push(q);console.log(mode,a,q.fps,q.p95,q.render,q.calls,q.sz,q.n);save();await sleep(450)}
};

const filter=async reduced=>page.evaluate(reduced=>{const u=main.world.light.uniforms;u.uHpShadowSoftness.value=(reduced?-1:1)*Math.abs(u.uHpShadowSoftness.value);main.draw(true);return [u.uHpShadowSoftness.value,window.testShaders]},reduced);
await page.evaluate(()=>{const h=main;let orig=h.fail;h.fail=function(...args){console.error("failed "+JSON.stringify(args)+new Error().stack);return orig.apply(this,args)};let r=h.viewport.output.renderer,old=r.debug.onShaderError;r.debug.onShaderError=function(gl,p,v,f){console.error("shader "+gl.getShaderInfoLog(f));return old?.apply(this,arguments)};const f=h.viewport.output.draw;h.viewport.output.draw=function(...a){try{return f.apply(this,a)}catch(e){console.error(e.message+e.stack);throw e}}});await run('warm',1,['orbit'],950);await run('zero');
await light(3);await run('warm3',1,['orbit'],950);await run('full');
console.log(await filter(true));await run('pcf4');await filter(false);await run('full2');
await page.evaluate(()=>{const u=main.world.light.uniforms;u.uHpShadowsReady.value=false;main.draw(true)});
await sleep(450);await run('offShadow');console.log('no shadows',await page.evaluate(()=>main.world.light.uniforms.uHpShadowsReady.value));await page.evaluate(()=>main.world.light.uniforms.uHpShadowsReady.value=true);await run('full3');await filter(true);await run('pcf4b');await run('pcf4-75',.75);
}finally{await browser.close()}
