// #1913: dark real-WebGL stair well, including the MSAA pixels on its rim.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launch, finish } from './serve.mjs';
import { makeInteriorWindowFixture } from './fixtures/interior-window-light.mjs';
import { fixtureWallKey } from './fixtures/visual-matrix.mjs';

const output = process.env.HOUSEPLAN_STAIR_SEAM_EVIDENCE;
const {page,browser}=await launch({width:1320,height:920},1,[],{reducedMotion:'reduce'},
  undefined,undefined,'/demo.html?large-coordinate-fixture');
try {
  const {config}=makeInteriorWindowFixture();
  const floor=config.spaces[0];
  const poly=[[.4,.6],[4.6,.6],[4.6,4.4],[.4,4.4]];
  floor.rooms=[{id:'one',name:'Synthetic room',poly,
    settings:{fill_mode:'custom',custom_fill:{c:'#253145',a:1}}}];
  floor.walls=poly.map((a,i)=>{
    const b=poly[(i+1)%poly.length];
    return {key:fixtureWallKey(a,b),a,b,cm:30};
  });
  Object.assign(floor,{coordinate_version:1,cell_cm:1,view_box:[0,0,5,5],wall_columns:[],openings:[],stairs:[
    {id:'corner',kind:'straight',direction:'backward',angle:180,
      x:.4+15/240+.6+.000000008,y:.6+15/240+.4+.000000008,length:1.2,width:.8,color:'#2a3440'},
  ]});
  floor.settings={...floor.settings,show_names:false,glow_enabled:false,wall_fill:{c:'#292929',a:1}};
  config.markers=[];
  config.settings={...config.settings,glow_enabled:false};
  await page.evaluate(async config=>{
    await window.__hpTest.settled();
    await window.__hpTest.setServerConfig(()=>config);
    await window.__hpTest.setLayout({});
    await window.__hpTest.switchSpace('f1');
    await window.__hpTest.setVolumetricView(true);
    window.__card._fitAll();
  }, config);
  await page.waitForFunction(()=>window.__card._plan3dHost?.viewport.painted?.camera
     && !window.__card._cameraTransition.target&&!window.__card._screenFitRequest);
  const hoverPoint=await page.evaluate(()=>{
    const host=window.__card._plan3dHost,{camera}=host.viewport.painted, box=host.canvas.getBoundingClientRect();
    const p=camera.position.clone().set(2700,0,2200).project(camera);
    return [box.left+(1+p.x)*box.width/2,box.top+(1-p.y)*box.height/2];
  });
  if(output)await mkdir(output,{recursive:true});
  const records=[];
  for(const hovered of [false,true]){
    await page.mouse.move(...(hovered?hoverPoint:[1,1]));
    await page.waitForFunction(hovered=>{
      const card=window.__card;
      return (card._hoverRoom?.room.id==='one')===hovered
        && !!card._plan3dHost.viewport.painted.scene.getObjectByName('room-hover-floor')===hovered;
    },hovered);
    for (const pose of [0,1]) {
      const result=await page.evaluate(({pose,output})=>{
        const host=window.__card._plan3dHost, frame=host.viewport.painted;
        const camera=frame.camera.clone();
        const positions=[[2500,2250,2560],[2000,1810,2930]];
        camera.position.set(...positions[pose]);
        camera.lookAt(1060,-215,1060);
        camera.updateMatrixWorld(true);
        const size=host.viewport.pixelSize(), canvas=document.createElement('canvas');
        camera.clearViewOffset();
        camera.aspect=size.width/size.height;
        camera.fov=pose ? 44 : 39;
        camera.updateProjectionMatrix();
        canvas.width=size.width;
        canvas.height=size.height;
        const ctx=canvas.getContext('2d');
        if(!host.viewport.output.draw({...frame,camera},ctx,size))throw Error('Missing WebGL capture');
        const {volume}=host.presentation.world.stairs.find(stair=>stair.id==='corner');
        const project=([x,z])=>{
          const v=camera.position.clone().set(x,0,z).project(camera);
          return [(1+v.x)*size.width/2,(1-v.y)*size.height/2];
        };
        const pixels=ctx.getImageData(0,0,size.width,size.height).data;
        // Along the middle of each projected rim edge, count samples where
        // adjacent dark surfaces are interrupted by bright ink or paper.
        // A 3x3 neighbourhood catches subpixel coverage at more than one zoom.
        const edge=(a,b)=>{
          const [x,y]=project(a),[u,v]=project(b);
          const samples=80;
          if([x,u].some(p=>p<3||p>=size.width-3)||[y,v].some(p=>p<3||p>=size.height-3))
            throw Error('Rim outside frame: '+JSON.stringify([x,y,u,v,size]));
          let bright=0,peak=0;
          for(let i=0;i<samples;i++){
            const t=.14+.72*i/(samples-1);
            const px=Math.floor(x+(u-x)*t),py=Math.floor(y+(v-y)*t);
            let max=0;
            for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
              const k=4*((py+dy)*size.width+px+dx);
              max=Math.max(max,pixels[k],pixels[k+1],pixels[k+2]);
            }
            if(max>96)bright++;
            peak=Math.max(peak,max);
          }
          return {bright,peak};
        };
        const ring=volume.opening??volume.footprint;
        const rim=ring.map((a,i)=>edge(a,ring[(i+1)%ring.length]));
        // Left of the flight the normal wall still meets solid flooring.
        const wall=ring[1][0], tail=ring[1][1];
        const wallBase=edge([wall,tail+95],[wall,tail+235]);
        return {rim,wallBase,...(output ? {png:canvas.toDataURL('image/png').split(',')[1]} : {})};
      },{pose,output:!!output});
      const {png,...stats}=result;
      if(output)await writeFile(join(output,`${hovered?'hover':'idle'}-${pose}.png`),Buffer.from(png,'base64'));
      records.push({hovered,pose,...stats});
    }
  }
  console.log(JSON.stringify(records));
  for(const {rim,wallBase,pose,hovered} of records){
    assert.ok(rim.every(edge=>edge.bright<=3),`Unexpected bright rim at pose ${pose}, hover=${hovered}`);
    if(pose===0)assert.ok(wallBase.bright>8,'ordinary wall-to-floor ink remains visible');
  }
} finally {
  await finish(browser);
}
