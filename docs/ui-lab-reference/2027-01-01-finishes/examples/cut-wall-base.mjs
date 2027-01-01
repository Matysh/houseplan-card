import { chromium } from 'playwright';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--use-angle=d3d11','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1920,height:1080}});
page.on('pageerror',e=>console.log(e.message.slice(0,200)));
try{
const result={};page.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,100))});
await page.addInitScript(()=>{window.slow=[];new PerformanceObserver(list=>{for(const t of list.getEntries())slow.push([Math.round(t.startTime),Math.round(t.duration)])}).observe({type:'longtask',buffered:true})});
await page.route('**/fixture.json*',async route=>{const res=await route.fetch(), f=await res.json();const sp=f.config.spaces.find(s=>s.id==='lab_ground');sp.settings??={};sp.settings.room_color='#ff0033';sp.settings.room_opacity=0;sp.settings.lower_walls_3d='nearest';console.log("previous tops",sp.plan_graph.edges.filter(x=>x.props?.finish?.top).length);await route.fulfill({response:res,json:f});});
await page.goto('http://127.0.0.1:8891/HousePlan'+(process.argv[2].includes('base')?'?noPrewarm':''));
const wait=async id=>page.waitForFunction(id=>{const c=window.__lab?.card,h=c?._plan3dHost;return c?._space && (!id||c._space===id) && !c._floorPreparation?.pending && !c._booting && c._floorModelsReady() && c._spatial.hasCurrentPaint() && h?.viewport.painted && h.world.labModels.group.children.length>0 && !c._floorSwitch},id,{timeout:150000});
await wait(null);
const timer=setInterval(async()=>{try{writeFileSync(process.argv[2]+'.progress',JSON.stringify(await page.evaluate(()=>{const h=__lab.card._plan3dHost;return [performance.now(),__lab.warm,h?.held,h?.navigationFrame,h?.viewport?.refinement?.rounds,h?.viewport?.reveal.active,h?.world?.light.ledShadows.pending,__lab.card._bootFading,__lab.card._floorSwitch?.phase,slow.slice(-4)]})))}catch{}},1200);timer.unref();const base=process.argv[2].includes('base');
const save=()=>writeFileSync(process.argv[2],JSON.stringify(result));
result.start=await page.evaluate(()=>{const h=__lab.card._plan3dHost;window.main=h; window.initial=h.world;return Math.round(performance.now())});
await page.waitForFunction(()=>main.viewport.keepsFullPixels&&!main.viewport.refinement&&!main.viewport.reveal.active&&!main.world.loading);await page.waitForTimeout(1400);
const sleep=ms=>page.waitForTimeout(ms);

result.initial=await page.evaluate(()=>[main.presentation.world.display.color,main.presentation.world.display.opacity,!!main.world.cut]);console.log(result.initial);save();
await page.evaluate(()=>__lab.card.shadowRoot.querySelector('[data-mode="paint"]').click());await sleep(2900);
result.picks=await page.evaluate(()=>{const c=__lab.card,h=c._plan3dHost,session=c._editorSessions.session,box=h.canvas.getBoundingClientRect();const found=[];for(let i=1;i<30&&found.length<4;i++){for(let j=1;j<36;j++){let hit=session.hit({clientX:box.left+box.width*j/36,clientY:box.top+box.height*i/30});if(hit?.kind==='wallCut'){found.push(hit);break}}}session.pick(found[0]??{kind:'wallCut',id:'all'});return found});console.log(result.picks);await sleep(500);
result.outline=await page.evaluate(()=>{const c=__lab.card,h=c._plan3dHost,w=h.world,p=h.presentation.world,e=c._editorSessions.session.editor,selection=e.outline(true);const f=w.paintOutlineTargets(selection,p.paintSources,p.rooms,p.renderWallHeight);e.set(e.target.sections[0],{material:'wood',color:'#884411'});return [selection.addresses,f.faces.map(x=>x.faces.length),e.edits().length]});console.log(result.outline);save();await sleep(1100);
result.saved=await page.evaluate(async()=>{const c=__lab.card,w=c._plan3dHost.world,e=c._editorSessions.session.editor;const preview=w.architecturalFinishes.wallCut;await e.commit();return [preview,e.error,c._curSpaceCfg.wall_cut_finish,c._serverCfg.spaces.map(s=>s.wall_cut_finish)]});console.log(result.saved);save();await sleep(700);
await page.evaluate(()=>__lab.card.shadowRoot.querySelector('[data-mode="paint"] + .editor-close-slot [data-hp="editor-close"]').click());await sleep(2400);
result.view=await page.evaluate(()=>{const h=__lab.card._plan3dHost,w=h.world;let faces=[];const m=w.architecturalFinishes.materials,mesh=m.mesh;m.mesh=function(p,...a){if(p.finish?.color==='#884411')faces.push([p.basis==='flat'?'top':'side',p.faces.length,p.finish.material]);return mesh.call(this,p,...a)};if(w.cut){const walls=[...w.cut.walls.values()];walls.forEach((v,i)=>v.current=i%2?v.full:w.cut.stub);w.cut.onPose(true)}return [w.architecturalFinishes.wallCut,!!w.cut,faces.length,faces.filter(a=>a[0]==='top').length,faces.filter(a=>a[0]==='side').length]});console.log(result.view);save();
}finally{await browser.close()}
