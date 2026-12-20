/** #1732: real depth/shading passes, empty furniture volumes and cache reuse. */
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { rollup } from 'rollup';
import json from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { enforcePinnedBrowser, requirePinnedBrowser } from '../scripts/browser-attestation.mjs';
import { finish, watchPage } from './serve.mjs';
import { RENDER_UNITS_PER_CM } from '../test-build/physical-coordinates.js';
const out=resolve(process.argv[2]??'artifacts/process-next/stock-shadows'); mkdirSync(out,{recursive:true});
const bundle=await rollup({input:{engine:'node_modules/three/build/three.module.js',world:'test-build/plan-3d-world.js'},plugins:[nodeResolve(),json()]});
const {output}=await bundle.generate({format:'es',entryFileNames:'[name].js'}); await bundle.close();
const modules=new Map(output.filter(x=>x.type==='chunk').map(x=>['/'+x.fileName,x.code]));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  if(requirePinnedBrowser('stock physical shadows')) await enforcePinnedBrowser(browser,chromium);
  const page=watchPage(await browser.newPage({viewport:{width:720,height:540}}));
  await page.route('http://stock-shadows.test/**',route=>{
    const path=new URL(route.request().url()).pathname, body=modules.get(path);
    return route.fulfill(path==='/'?{contentType:'text/html',body:'<!doctype html><body style="margin:0">'}:body?{contentType:'text/javascript',body}:{status:404});
  });
  await page.goto('http://stock-shadows.test/');
  const evidence=await page.evaluate(async unitsPerCm=>{
    const T=await import('http://stock-shadows.test/engine.js'),{Plan3dWorld}=await import('http://stock-shadows.test/world.js');
    const renderer=new T.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});renderer.setSize(720,540);document.body.append(renderer.domElement);
    const failures=[];renderer.debug.onShaderError=(g,p,v,f)=>failures.push([g.getShaderInfoLog(v),g.getShaderInfoLog(f),g.getProgramInfoLog(p)]);
    const camera=new T.OrthographicCamera(-250,250,187.5,-187.5,1,2000);camera.position.set(260,300,-580);camera.lookAt(0,40,30);
    const make=kind=>{
      const scene=new T.Group();
      const add=(size,position)=>{const mesh=new T.Mesh(new T.BoxGeometry(...size),new T.MeshStandardMaterial({color:'#adb6be'}));mesh.position.set(...position);scene.add(mesh);};
      if(kind==='bed'){add([2,.4,1],[1,.2,.5]);add([.12,1.2,1],[.06,.6,.5]);}
      if(kind==='table'||kind==='chair'){
        add([2,.1,1],[1,1,.5]);for(const x of [.05,1.95])for(const z of [.05,.95])add([.1,1,.1],[x,.5,z]);
        if(kind==='chair')add([.12,.8,1],[.06,1.4,.5]);
      }
      if(kind==='cabinet')add([2,1.2,1],[1,.6,.5]);
      if(kind==='cutout'||kind==='glass'){
        const map=new T.DataTexture(new Uint8Array([255,255,255,255,255,255,255,0,255,255,255,0,255,255,255,255]),4,1);
        map.needsUpdate=true;map.magFilter=map.minFilter=T.NearestFilter;
        const material=new T.MeshStandardMaterial(kind==='cutout'?{map,alphaTest:.5}:{transparent:true,opacity:.5});
        const mesh=new T.Mesh(new T.BoxGeometry(2,1.2,.02),material);mesh.position.set(1,.6,.01);scene.add(mesh);
      }
      scene.updateMatrixWorld(true);const bounds=new T.Box3().setFromObject(scene);
      return {scene,size:bounds.getSize(new T.Vector3()).toArray(),min:bounds.min.toArray(),record:{asset_id:kind}};
    };
    const rect=(a,b,c,d)=>[[[a,b],[c,b],[c,d],[a,d]]];
    const input={physical:{walls:[],floor:[rect(-300,-280,300,180)],openings:[],openingSurfaces:[]},
      display:{color:'#888',opacity:1,wallFill:{c:'#555',a:.6}},paper:'#777',rooms:[],panels:[],furniture:[],
      decorWidth:1000,decorHeight:1000};
    const lamp={points:[[0,-200]],height:100,radius:1000,color:'#fff',intensity:1,visible:['M -300 -280 H 300 V 180 H -300 Z']};
    const sun={...lamp,points:[[-220,-200],[220,-200]],height:200,sun:{inward:[0,1],direction:[0,20,-200],bottom:0,top:200}};
    const results=[];
    for(const kind of ['bed','table','chair','cabinet','cutout','glass']) {
      const asset=make(kind),world=new Plan3dWorld(document,.005);
      const modelHeight=asset.size[1]*100;
      const shape={id:kind,asset_id:kind,x:-.1,y:-.05,w:.2,h:.1,height_cm:modelHeight/unitsPerCm,elevation_cm:0,stock:{opacity:1}};
      const wall=new T.Mesh(new T.PlaneGeometry(600,180),world.light.material({color:'#888',side:T.DoubleSide},true));wall.rotation.y=Math.PI;wall.position.set(0,90,150);world.scene.add(wall);
      const frame=()=>{renderer.render(world.scene,camera);const pixels=new Uint8Array(720*540*4);renderer.getContext().readPixels(0,0,720,540,renderer.getContext().RGBA,renderer.getContext().UNSIGNED_BYTE,pixels);return pixels;};
      const read=(pixels,x,y,z)=>{const p=new T.Vector3(x,y,z).project(camera),a=Math.round((p.x+1)*360),b=Math.round((p.y+1)*270);let sum=0;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)sum+=pixels[((b+j)*720+a+i)*4];return sum/9;};
      for(const [emitter,source] of [['lamp',lamp],['sun',sun]]){
        const start=performance.now();world.present({...input,modelShapes:[shape],modelAssets:new Map([[kind,asset]]),lights:[source]});const coldMs=performance.now()-start;
        let depthPasses=0,depthTriangles=0,depthCalls=0;const render=renderer.render.bind(renderer);
        renderer.render=(scene,...args)=>{const value=render(scene,...args);if(scene===world.light.shadows.scene){depthPasses++;depthTriangles+=renderer.info.render.triangles;depthCalls+=renderer.info.render.calls;}return value;};
        frame();
        if(kind==='bed'&&emitter==='lamp')window.stockShadowScreenshot=renderer.domElement.toDataURL();
        // Sample the receiver without the visible furniture hiding the probe;
        // the independent physical caster and its prepared atlas stay intact.
        world.labModels.group.visible=false;world.labModels.stockBatches.visible=false;
        const actual=frame(),physical=world.labModels.stockShadowCasters,atlas=world.light.shadows.uniforms.uHpShadowAtlas.value;
        const actualStats={depthPasses,depthTriangles,depthCalls};depthPasses=0;depthTriangles=0;depthCalls=0;
        frame();camera.position.x+=1;camera.updateMatrixWorld(true);frame();camera.position.x-=1;camera.updateMatrixWorld(true);
        const warmPasses=depthPasses,atlasReused=atlas===world.light.shadows.uniforms.uHpShadowAtlas.value;
        const proxyGeometry=physical.children[0]?.children[0]?.children[0]?.geometry;
        // Controlled pre-fix representation, with identical scene/light/camera.
        const legacy=new T.Group(),box=new T.Mesh(new T.BoxGeometry(200,modelHeight,100),new T.MeshBasicMaterial());box.position.y=modelHeight/2;legacy.add(box);
        world.light.shadows.setGeometry([legacy]);const before=frame();
        world.light.shadows.setGeometry([]);const clear=frame();
        world.light.shadows.setGeometry([physical]);frame();
        const empty=read(actual,0,kind==='table'||kind==='chair'?50:80,150),oldEmpty=read(before,0,kind==='table'||kind==='chair'?50:80,150),clearEmpty=read(clear,0,kind==='table'||kind==='chair'?50:80,150);
        const solid=read(actual,emitter==='lamp'?-164:-94,80,150),clearSolid=read(clear,emitter==='lamp'?-164:-94,80,150);
        const floor=read(actual,0,0,125),clearFloor=read(clear,0,0,125);
        results.push({kind,emitter,coldMs,empty,oldEmpty,clearEmpty,solid,clearSolid,floor,clearFloor,warmPasses,atlasReused,proxyTriangles:proxyGeometry?(proxyGeometry.index?.count??proxyGeometry.getAttribute('position').count)/3:0,...actualStats});
        world.labModels.group.visible=true;world.labModels.stockBatches.visible=true;
        legacy.clear();box.geometry.dispose();box.material.dispose();renderer.render=render;
      }
      world.dispose();wall.geometry.dispose();wall.material.dispose();
    }
    renderer.dispose();return {results,failures,screenshot:window.stockShadowScreenshot};
  }, RENDER_UNITS_PER_CM);
  if(evidence.screenshot){writeFileSync(resolve(out,'bed-after.png'),Buffer.from(evidence.screenshot.split(',')[1],'base64'));delete evidence.screenshot;}
  writeFileSync(resolve(out,'evidence.json'),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
  assert.deepEqual(evidence.failures,[]);
  for(const row of evidence.results){
    assert.equal(row.warmPasses,0,'camera and warm frames reuse the atlas');assert.equal(row.atlasReused,true);
    if(row.kind==='bed'||row.kind==='cutout'){
      assert.ok(row.empty>row.oldEmpty+15,`${row.emitter}: empty space above mattress transmits light`);
      assert.ok(Math.abs(row.clearEmpty-row.empty)<12,'empty volume approaches unobstructed lighting');
      assert.ok(row.clearSolid-row.solid>15,'headboard still blocks light');
    }
    if(row.kind==='glass')assert.ok(Math.abs(row.clearEmpty-row.empty)<12,'glass passes light');
    if(row.kind==='bed')assert.ok(row.clearFloor-row.floor>15,'mattress keeps its floor shadow');
    if(row.kind==='cabinet')assert.ok(row.clearEmpty-row.empty>15,'solid cabinet still blocks light');
    if(row.kind==='table'||row.kind==='chair')assert.ok(row.empty>row.oldEmpty+15,'space between legs transmits light');
  }
  await finish(browser,'PASS stock furniture physical shadows');
} finally { await browser.close(); }
