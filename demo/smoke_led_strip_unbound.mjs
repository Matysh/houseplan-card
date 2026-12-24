// The same saved strip can change ownership while the current plan stays open.
import assert from 'node:assert/strict';
import { launch, finish } from './serve.mjs';

const {page,browser}=await launch({width:1150,height:800},1,[],{reducedMotion:'reduce'});
try {
  const changeOwner = marker => page.evaluate(marker => window.__hpTest.setServerConfig(cfg=>{
    cfg.spaces[0].led_strips[0].marker=marker;
  }),marker);
  await page.evaluate(async () => {
    const c=window.__card, hp=window.__hpTest;
    const poly=[[.3,.3],[4.7,.3],[4.7,4.7],[.3,4.7]];
    const wall_ids=['n','e','s','w'];
    c.hass={...c.hass,states:{...c.hass.states,'light.sample':{
      entity_id:'light.sample', state:'on', attributes:{rgb_color:[60,180,255],brightness:255}}}};
    await hp.setServerConfig(cfg=>{
      cfg.settings={...cfg.settings,volumetric_view:false};
      cfg.markers=[{id:'owner',binding:'entity:light.sample',space:'f1',is_light:true,room_id:'room'}];
      cfg.spaces=[{id:'f1',title:'LED',coordinate_version:1,view_box:[0,0,5,5],
        settings:{glow_enabled:true,show_names:false,show_borders:true},
        rooms:[{id:'room',name:'Room',poly,wall_ids,settings:{glow_enabled:true}}],
        wall_segments:wall_ids.map((id,i)=>({id,a:poly[i],b:poly[(i+1)%4],cm:20})),
        led_strips:[{id:'path',marker:null,points:[[1,2.4],[2.5,2.4],[4,2.4]],heights_cm:[100,100,140]},
          {id:'hidden',marker:null,points:[[1,3],[2,3]],active:false}]}];
    });
    await hp.setLayout({owner:{s:'f1',x:.75,y:.8}});
    await hp.switchSpace('f1');
    await hp.setMode('view');
    c._fitAll();
  });
  const flat = async () => {
    await page.waitForFunction(()=>window.__card.shadowRoot.querySelector('[data-led-strip="path"][data-state="off"]'));
    const result=await page.evaluate(()=>{
      const root=window.__card.shadowRoot, group=root.querySelector('[data-led-strip="path"]');
      const core=group.querySelector('.led-core'), box=core.getBoundingClientRect();
      return [root.querySelectorAll('[data-led-strip]').length,core.getAttribute('stroke'),
        getComputedStyle(core).strokeOpacity, getComputedStyle(core).pointerEvents,box.width>0,
        !!group.querySelector('.led-hit,[tabindex],[role=button]'),group.hasAttribute('data-marker'),
        !!root.querySelector('[data-led-field]')];
    });
    assert.deepEqual(result,[1,'#FFFFFF','0.7','none',true,false,false,false]);
  };
  await flat();
  await changeOwner('owner');
  await page.waitForFunction(()=>window.__card.shadowRoot.querySelector('[data-led-strip="path"][data-state="on"] .led-hit')
    && window.__card.shadowRoot.querySelector('[data-led-field]'));
  await changeOwner(null);
  await flat();
  console.log('2D: standalone, bind, unbind and light removal OK');
  await page.evaluate(()=>window.__hpTest.setVolumetricView(true));
  const read3d=async owner=>{
    await page.waitForFunction(owner=>{
      const h=window.__card._plan3dHost;
      return h?.canvas.hasAttribute('data-hp-plan-3d-ready') && h.viewport.painted?.camera
        && h.presentation.world.ribbons?.length===1
        && (h.presentation.world.ribbons[0].owner??null)===owner;
    },owner,{timeout:15000});
    return page.evaluate(()=>{
      const h=window.__card._plan3dHost, w=h.presentation.world;
      const r=w.ribbons[0], camera=h.viewport.painted.camera;
      const box=h.canvas.getBoundingClientRect(), mesh=h.world.ribbonMeshes.get(r.id).body;
      const a=camera.position.clone().set(r.anchors[1][0],r.levels[1],r.anchors[1][1]).project(camera);
      const x=box.left+(1+a.x)*box.width/2, y=box.top+(1-a.y)*box.height/2;
      return {color:r.color,opacity:r.opacity,levels:r.levels,mesh:mesh.visible && mesh.geometry.attributes.position.count>0,
        policy:mesh.userData.plan3dPick,click:h.pickRibbon(x,y)??null, hover:h.pickRibbon(x,y,6,true)??null,
        light:w.lights.some(s=>s.key==='led:f1|path')};
    });
  };
  const initial=await read3d(null);
  assert.ok(await page.evaluate(()=>Math.abs(window.__card._zoom-1)<.001),
    'switching a fitted plan into 3D while the destination is preparing must retain its full fit');
  console.log('3D passive',initial);
  assert.ok(initial.levels[2]>initial.levels[1] && initial.mesh);
  assert.equal(initial.color,'#FFFFFF');
  assert.equal(initial.opacity,.7);
  assert.deepEqual(initial.policy,{occludes:false});
  assert.equal(initial.light,false); assert.equal(initial.click,null); assert.equal(initial.hover,null);
  await changeOwner('owner');
  const bound=await read3d('owner');
  assert.equal(bound.click,'owner');
  assert.equal(bound.policy.id,'owner');
  assert.ok(bound.light);
  await changeOwner(null);
  assert.deepEqual(await read3d(null),initial);
  console.log('3D: mesh, heights, bind, unbind, light and picking OK');
  await page.evaluate(()=>window.__hpTest.setMode('devices'));
  await page.waitForFunction(()=>window.__card.shadowRoot.querySelector('[data-led-unbound="path"]'));
  const root=page.locator('houseplan-card');
  assert.ok(await root.locator('[data-led-unbound="path"]').getAttribute('stroke-dasharray'));
  assert.equal(await root.locator('[data-led-strip="path"]').count(),0);
  assert.equal(await root.locator('[data-led-select="path"]').count(),1);
  console.log('Devices: one dashed editable path OK');
} finally { await finish(browser); }
