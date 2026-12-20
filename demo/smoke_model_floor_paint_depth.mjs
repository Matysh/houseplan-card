/** Sample model interiors, not edges, while the actual room face is drawn. */
import assert from 'node:assert/strict';
import { modelGlbFloorContactFixture } from './helpers/model-glb-fixture.mjs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';
import { RENDER_UNITS_PER_CM } from '../test-build/physical-coordinates.js';

const { bytes, row } = modelGlbFloorContactFixture({ opaqueRaised:true });
const placements = [
  {id:'low',x:.28,y:.37,w:.17,h:.19,height_cm:4,elevation_cm:0},
  {id:'zero',x:.52,y:.38,w:.16,h:.18,height_cm:.01,elevation_cm:0},
  {id:'raised',x:.44,y:.62,w:.18,h:.15,height_cm:4,elevation_cm:25},
].map(item=>({...item,kind:'model3d',asset_id:row.asset_id,name:row.name}));
const executablePath = process.env.HP_FLOOR_DEPTH_DIAGNOSTIC_BROWSER;
const { page, browser } = await startIsoPaintScene({
  width:1280, height:830,
  browserArgs:executablePath ? ['--enable-gpu','--disable-software-rasterizer','--use-angle=d3d11']
    : ['--enable-unsafe-swiftshader'],
  ...(executablePath ? {launchOptions:{executablePath}} : {}),
  configureFixture(fixture) {
    fixture.decorAssets=[row];
    fixture.layout={}; fixture.devices={}; fixture.entities={}; fixture.areas={}; fixture.states={};
    fixture.config.markers=[];
    fixture.config.spaces=[{
      id:fixture.config.spaces[0].id,title:'Room paint',cell_cm:5,view_box:[0,0,1,1],
      rooms:[{id:'room',name:'Room',poly:[[.04,.04],[.96,.04],[.96,.96],[.04,.96]]}],
      decor:placements,settings:{show_names:false,hide_decor:false},
    }];
  },
  beforeFixture: page => page.route('**'+row.url,route=>route.fulfill({ contentType:row.mime,body:bytes })),
});

try {
  await page.waitForFunction(()=>window.__isoPaint._plan3dHost?.viewport.painted?.complete
    && window.__isoPaint._plan3dHost.world.labModels.group.children.length===3);
  const result=await page.evaluate(unit=>{
    const { world,viewport,canvas,presentation }=window.__isoPaint._plan3dHost;
    const original=viewport.painted, camera=original.camera.clone();
    const {decorWidth:width,decorHeight:depth,modelShapes}=presentation.world;
    const [,,planWidth,planDepth]=window.__isoPaint._curSpaceCfg.view_box;
    const floorWidth=width*planWidth, floorDepth=depth*planDepth;
    const cameraScale=floorWidth/1000;
    const gl=viewport.output.renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
    const gpu=info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    const target=camera.position.clone().set(floorWidth*.48,0,floorDepth*.53);
    const offset=target.clone(), sample=target.clone();
    const ctx=canvas.getContext('2d');
    const draw=()=>{
      const frame={...original,camera};
      viewport.present(frame,true);
      if (viewport.painted!==frame) throw Error('diagnostic pose was not painted');
    };
    const pixel=(x,y,z)=>{
      sample.set(x,y,z).project(camera);
      const u=Math.floor((sample.x+1)*canvas.width*.5),v=Math.floor((1-sample.y)*canvas.height*.5);
      if(u<0||u>=canvas.width||v<0||v>=canvas.height) throw Error('test point left view: '+JSON.stringify({x,y,z,u,v}));
      return [...ctx.getImageData(u,v,1,1).data.slice(0,3)];
    };
    const collect=()=>({
      floor:[[.72,.53],[.75,.65],[.24,.60],[.35,.86],[.72,.32],[.23,.23]]
        .map(([x,z])=>pixel(floorWidth*x,0,floorDepth*z)),
      models:modelShapes.map(s=>{
        const colors=[];
        for(const x of [.28,.42,.58,.72])for(const z of [.28,.42,.58,.72])
          colors.push(pixel((s.x+s.w*x)*width,(s.elevation_cm+s.height_cm)*unit,(s.y+s.h*z)*depth));
        return {id:s.id,colors};
      }),
    });
    const diff=(a,b)=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
    // The paint is a different polygon from the base, as it is in a plan
    // with adjacent rooms. Identical triangles can hide depth disagreement.
    const geometry=[[[[.1,.11],[.90,.09],[.90,.91],[.10,.92],[.12,.42]]
      .map(([x,z])=>[floorWidth*x,floorDepth*z])]];
    const painted = { ...presentation.world, rooms: [{id:'room', geometry, color:'#164575',opacity:1}] };
    const rows=[];
    try {
      for (const opacity of [.93,1]) for (const [az,el,radius,near,fov] of [[120,56,4800,2,18],[119.88,56,4800,2,18],[120.12,56,4800,2,18],
        [165,53,4600,1.25,18],[240,35,4200,2,19],[15,63,3600,75,27],[45,31,2800,110,30]]) {
        const a=az*Math.PI/180,e=el*Math.PI/180;
        camera.position.copy(target).add(offset.set(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)).multiplyScalar(radius*cameraScale));
        camera.up.set(0,1,0);camera.lookAt(target);camera.updateMatrixWorld(true);
        camera.fov=fov;camera.aspect=canvas.width/canvas.height;camera.near=near*cameraScale;camera.far=(radius+3000)*cameraScale;
        camera.updateProjectionMatrix();
        painted.rooms[0].opacity=opacity;
        world.present(painted);
        draw();
        const actual=collect();
        world.ground.visible=false;
        draw();
        const noShadow=collect();
        const shadowLeak=Math.max(...actual.floor.map((c,i)=>diff(c,noShadow.floor[i])));
        world.ground.visible=true;
        world.present({ ...painted, rooms:[] });
        draw();
        const reference=collect();
        rows.push({opacity,az,el,radius,near,tint:Math.min(...actual.floor.map((c,i)=>diff(c,reference.floor[i]))),shadowLeak,
          models:actual.models.map(({id,colors},i)=>({
            id,delta:Math.max(...colors.map((c,j)=>diff(c,reference.models[i].colors[j]))),
            red:reference.models[i].colors.filter(c=>c[0]>c[1]+70).length,
          }))});
      }
    } finally { world.present(presentation.world);world.ground.visible=true;viewport.present({...original},true); }
    return {gpu,rows};
  },RENDER_UNITS_PER_CM);
  assert.ok(result.rows.every(row=>row.tint>=20 && row.models.every(m=>m.red===16)),
    'reference must show red surfaces and bare floor must still be tinted: '+JSON.stringify(result));
  assert.ok(result.rows.every(row=>row.models.every(m=>m.delta<=5)),
    'room paint must not cross model depth: '+JSON.stringify(result));
  assert.ok(result.rows.every(row=>row.shadowLeak<=2),
    'ground underlay must not tint bare floor: '+JSON.stringify(result));
  assert.equal(await reportPageErrors(),false);
  console.log('OK: room paint is visible on the floor, not over low or raised GLB surfaces: '+JSON.stringify(result));
} finally { await browser.close(); }
