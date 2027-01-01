import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { launch, finish } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { openingHitPoint } from './helpers/opening-hit.mjs';
import { SOFTWARE_3D_FLOOR_TIMEOUT_MS } from './helpers/hp-test.mjs';

const evidence = process.env.HOUSEPLAN_LED_EVIDENCE;
const control = process.env.HP_1838_CONTROL === '1';
const hardware = process.env.HOUSEPLAN_LED_HW_BROWSER;
const {page,browser}=await launch({width:1320,height:900},1,hardware ? ['--use-angle=d3d11','--enable-unsafe-swiftshader'] : [],
  {reducedMotion:'reduce', hasTouch:true, floorTimeoutMs:SOFTWARE_3D_FLOOR_TIMEOUT_MS,
    ...(hardware ? {launchOptions:{executablePath:hardware}} : {})});
const shaderErrors=[];
const shaderWarnings=[];
page.on('console',message=>{
  const text=message.text();
  if (/Program Info Log:.*warning X4000:.*f_hpPointFilterLod0/.test(text)) shaderWarnings.push(text);
  else if (/THREE\.WebGLProgram|VALIDATE_STATUS|GL_INVALID_OPERATION|Shader Error/i.test(text)) shaderErrors.push(text);
});
const setup = count => page.evaluate(async count => {
  const c=window.__card, hp=window.__hpTest;
  const room={id:'light-room',name:'Room',poly:[[.3,.3],[4.7,.3],[4.7,4.7],[.3,4.7]],
    wall_ids:['north','east','south','west'],
    settings:{glow_enabled:true,fill_mode:'custom',custom_fill:{c:'#374f65',a:1}}};
  const markers=Array.from({length:5+count},(_,i)=>({id:'m'+i,binding:'entity:light.led_'+i,space:'f1',
    is_light:true,tap_action:'info',height_cm:110, room_id:'light-room', glow_radius_cm:400}));
  const states={...c.hass.states,'sun.sun':{entity_id:'sun.sun',state:'above_horizon',
    attributes:{azimuth:270,elevation:25,rising:false}}};
  for (const [i] of markers.entries()) {
    const id='light.led_'+i;
    states[id]={entity_id:id,state:'on',attributes:{rgb_color:i<5?[242,216,180]:[255,226,152],brightness:255}};
  }
  c.hass={...c.hass,states};
  await hp.setServerConfig(cfg=>{
    cfg.markers=markers;
    cfg.settings={...cfg.settings,sun_rays:true,north_deg:0,bg_mode:'static'};
    cfg.spaces=[{id:'f1',title:'Stair and LED',coordinate_version:1,view_box:[0,0,5,5],
      settings:{glow_enabled:true,show_names:false,show_borders:true,sun_rays:true},
      rooms:[room],
      wall_segments:room.wall_ids.map((id,i)=>({id,a:room.poly[i],b:room.poly[(i+1)%4],cm:20})),
      openings:[{id:'sun-window',type:'window',x:.3,y:2.5,angle:90,length:.5,host:{kind:'wall',id:'west',t:.5}}],
      stairs:[{id:'stairs',kind:'straight',direction:'backward',x:2.5,y:2.5,angle:0,
        width:130/240,length:360/240,opening_cm:300,height_cm:210,railing:'both'}],
      led_strips:Array.from({length:count},(_,i)=>({id:'strip'+i,marker:'m'+(i+5),
        points:Array.from({length:count===1?4:12},(_,j)=>[1.82+(count===1?.4:.110)*j,2.25+i*.12]),
        heights_cm:count===1 ? [80,null,-25,-77.5] : Array.from({length:12},(_,j)=>80-j*10)})),
    }];
    if (count===1) cfg.markers[5].height_cm=27.5;
  });
  const layout=Object.fromEntries(markers.map(({id},i)=>[id,{s:'f1',x:.52+.42*(i%4),y:.58+.6*((i/4)|0)}]));
  await hp.setLayout(layout);
  await hp.switchSpace('f1');
  await hp.setMode('view');
  await hp.setVolumetricView(true);
  c._fitAll();
},count);
const ready = () => page.waitForFunction(() => {
  const c=window.__card, h=c._plan3dHost;
  return h?.canvas.hasAttribute('data-hp-plan-3d-ready') && h.viewport.painted?.camera && !c._cameraTransition.target;
});
const reading = () => page.evaluate(() => {
  const h=window.__card._plan3dHost, l=h.world.light;
  const width = light => light?.uniforms.uHpShadowAtlas.value?.image.width ?? 0;
  const data = l.shadows.uniforms.uHpShadowData.value?.image.data;
  return { lampAtlas:width(l.shadows), ledAtlas:width(l.ledShadows),
    current:!!l.ledShadows?.uniforms.uHpShadowsReady.value, exact: data ? data[0] : null,
    sun:h.presentation.world.lights.filter(source=>source.sun && source.intensity>.001).length,
    maxFaces:window.__ledFaceMax??0, turns:window.__ledFaceTurns??0,
    axis:h.presentation.world.ribbons?.[0]?.levels };
});

const nativePicks = async () => {
  await page.evaluate(async () => {
    const card = window.__card, hp = window.__hpTest;
    await hp.setServerConfig(cfg => {
      const space = cfg.spaces[0];
      space.led_strips[0].heights_cm = [75,75,75,75];
      cfg.markers.push({ ...cfg.markers[5], id:'covered-led', binding:'virtual' },
        { ...cfg.markers[5], id:'reachable-led', binding:'entity:light.reachable_led', tap_action:'toggle' });
      space.led_strips.push({
        id:'covered', marker:'covered-led', points:[[3.5,3.8],[4.15,3.8]], heights_cm:[-70,-70],
      }, {
        id:'reachable', marker:'reachable-led', points:[[2.2,3.65],[3.3,3.65]], heights_cm:[75,75],
      });
    });
    const entity_id = 'light.reachable_led';
    card.hass = { ...card.hass, states:{ ...card.hass.states, [entity_id]:{entity_id, state:'on', attributes:{}} } };
    await hp.setLayout(layout => ({ ...layout, 'covered-led':{ s:'f1', x:3.85, y:3.8 },
      'reachable-led':{ s:'f1', x:2.75, y:3.65 } }));
    await card.updateComplete;
  });
  await ready();
  const picked3d = touch => page.evaluate(touch => {
    const card = window.__card, h = card._plan3dHost;
    const { camera } = h.viewport.painted, box = h.canvas.getBoundingClientRect();
    const read = (x,y) => h.viewport.pick((x-box.left)/box.width,(y-box.top)/box.height);
    const points = strip => {
      const {anchors,levels} = h.presentation.world.ribbons.find(item=>item.id===strip);
      const a = camera.position.clone();
      return anchors.slice(1).flatMap((q,i) => {
        const p = anchors[i];
        return [.1,.25,.5,.75,.9].map(t=>{
          a.set(p[0]+(q[0]-p[0])*t,levels[i]+(levels[i+1]-levels[i])*t,p[1]+(q[1]-p[1])*t);
          // Ray crossing of the authored solid floor, independent of the picker.
          const blend = camera.position.y / (camera.position.y - a.y);
          const floorPoint = camera.position.clone().lerp(a,blend);
          a.project(camera);
          return { x:Math.floor(box.left+(1+a.x)*box.width/2), y:Math.floor(box.top+(1-a.y)*box.height/2),
            floor:[floorPoint.x,floorPoint.z], depth:a.z, below:blend>0&&blend<1 };
        });
      });
    };
    const visible = points('strip0').filter(({x,y})=>read(x,y)==='m5');
    const overStair = visible.flatMap(({x,y})=>[[3,0],[-3,0],[0,3],[0,-3],[4,2],[-4,-2],[0,5],[0,-5]]
      .map(([dx,dy])=>({x:Math.floor(x+dx),y:Math.floor(y+dy)}))).find(({x,y})=>read(x,y)==='stair:stairs' && h.pickRibbon(x,y)==='m5');
    const room = card._spaceModel().rooms[0].poly;
    const [[minX,minZ],,[maxX,maxZ]] = room;
    const covered = points('covered').find(({x,y,floor:[fx,fz],depth,below}) => below
      && depth>-1 && depth<1 && fx>minX && fx<maxX && fz>minZ && fz<maxZ
      && (fz>maxZ*.72 || fx>maxX*.75 || fz<maxZ*.34) && read(x,y)==null);
    const floorWitness = points('covered').map(({x,y,floor,below}) => ({floor,below,raw:read(x,y)}));
    const strip = points('reachable');
    const start = strip[0], end = strip.at(-1);
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const reach = touch ? 19 : 13;
    // Probe past the old margin at a point with no device directly under it.
    const beside = strip.filter(({x,y})=>read(x,y)==='reachable-led').flatMap(p=>[-1,1].map(side=>({
      x:Math.round(p.x + side * reach * (end.y - start.y) / length),
      y:Math.round(p.y - side * reach * (end.x - start.x) / length),
      depth:p.depth,
    }))).find(({x,y,depth})=>{
      const hit = read(x,y);
      return hit===undefined || hit===null
        && h.viewport.pick((x-box.left)/box.width,(y-box.top)/box.height,depth)===undefined;
    });
    return { overStair, covered, floorWitness, beside, visible:visible.length,
      underCursor:overStair && h.pickRibbon(overStair.x,overStair.y),
      blocked:covered && !h.pickRibbon(covered.x,covered.y,{touch}),
      reachable:beside && h.pickRibbon(beside.x,beside.y,{touch}),
    };
  },touch);
  await page.evaluate(() => {
    const card = window.__card;
    window.__ribbonCameraFits = [];
    const fitRoom = card._fitRoom.bind(card);
    const fitAll = card._toggleDoubleFit.bind(card);
    card._fitRoom = room => {
      window.__ribbonCameraFits.push({ room });
      return fitRoom(room);
    };
    card._toggleDoubleFit = () => {
      window.__ribbonCameraFits.push({ all: true });
      return fitAll();
    };
  });
  for (const touch of [false,true]) {
    if (touch) {
      await page.setViewportSize({width:700,height:900});
      await page.evaluate(()=>window.__card._fitAll());
      await ready();
    }
    const targets = await picked3d(touch);
    assert.ok(targets.overStair && targets.covered && targets.blocked, JSON.stringify(targets));
    assert.equal(targets.underCursor,'m5','a visible LED wins over an exact stair hit');
    const click = ({x,y}) => touch ? page.touchscreen.tap(x,y) : page.mouse.click(x,y);
    await click(targets.overStair);
    await page.waitForFunction(()=>window.__card._infoCard?.id === 'm5', null, {timeout:5000});
    await page.evaluate(async ()=>{ const c=window.__card; c._closeInfoCard(); await c.updateComplete; });
    await click(targets.covered);
    await page.evaluate(()=>window.__card.updateComplete);
    assert.equal(await page.evaluate(()=>window.__card._infoCard ?? null),null,'cannot interact with the LED through the floor');
    assert.ok(targets.beside, JSON.stringify(targets));
    assert.equal(targets.reachable,'reachable-led','the visible strip has an expanded screen-space target');
    if (!touch) {
      await page.mouse.move(targets.beside.x,targets.beside.y);
      await page.locator('houseplan-card .stage[data-ribbon-hover]').waitFor({timeout:5000});
    }
    for (const taps of touch ? [1, 2] : [1]) {
      const before = await page.evaluate(() => ({
        calls: window.__serviceCalls.length, fits: window.__ribbonCameraFits.length,
      }));
      for (let tap = 0; tap < taps; tap++) await click(targets.beside);
      await page.waitForFunction(count => window.__serviceCalls.length >= count,
        before.calls + taps, { timeout: 5000 });
      // Room fit is delayed by the 350 ms window for a second tap.
      await page.waitForTimeout(450);
      const result = await page.evaluate(({ calls, fits }) => ({
        calls: window.__serviceCalls.slice(calls).map(([domain,,data]) => [domain, data.entity_id]),
        fits: window.__ribbonCameraFits.slice(fits),
      }), before);
      assert.deepEqual(result.calls, Array.from({ length: taps }, () => ['light', 'light.reachable_led']),
        'each off-strip click or tap toggles the LED once');
      assert.deepEqual(result.fits, [], '#2155: an off-strip LED action must not move the camera');
    }
  }

};

try {
  if (evidence) await mkdir(evidence,{recursive:true});
  await setup(0);
  await ready();
  await page.waitForFunction(()=>window.__card._plan3dHost.world.light.shadows.uniforms.uHpShadowsReady.value);
  const lamps = await reading();
  assert.ok(lamps.lampAtlas);
  assert.ok(lamps.sun > 0,'the comparative fixture includes an active solar aperture');
  if (!control) {
    await page.evaluate(()=>{
      const led=window.__card._plan3dHost.world.light.ledShadows;
      const prepare=led.prepare.bind(led);
      led.prepare=renderer=>{
        prepare(renderer);
        window.__ledFaceMax=Math.max(window.__ledFaceMax??0,led.lastFaceCount);
        window.__ledFaceTurns=(window.__ledFaceTurns??0)+led.lastFaceCount;
      };
    });
  }
  await setup(1);
  await ready();
  if (!control) {
    await page.waitForFunction(()=>window.__card._plan3dHost.world.light.ledShadows.uniforms.uHpShadowsReady.value);
    const active=await reading();
    assert.equal(active.lampAtlas,lamps.lampAtlas,'LED must not cut lamp atlas resolution');
    assert.ok(active.ledAtlas>0 && active.ledAtlas<=1536);
    assert.ok(active.maxFaces>0 && active.maxFaces<=16);
    // Rejoining pieces near the edge of the stair can introduce samples
    // without changing the four authored elevations.
    for (const height of [81,28.5,-24,-76.5]) {
      assert.ok(active.axis.some(y=>Math.abs(y * .24-height)<1e-6),JSON.stringify(active.axis));
    }
  }
  if (evidence) await page.screenshot({path:join(evidence,'single-strip.png')});
  await setup(10);
  await ready();
  if (!control) await page.waitForFunction(()=>window.__card._plan3dHost.world.light.ledShadows.uniforms.uHpShadowsReady.value);
  const before=await reading();
  const renderer = await page.evaluate(()=>{
    const gl=document.createElement('canvas').getContext('webgl2');
    const extension=gl?.getExtension('WEBGL_debug_renderer_info');
    return extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
  });
  let settleTime=null;
  if (!control) {
    // Measure a single authored height edit, not a simultaneous cold restart.
    settleTime=await page.evaluate(async()=>{
      const h=window.__card._plan3dHost, led=h.world.light.ledShadows;
      const current=led.sourceKey;
      const start=performance.now();
      await window.__hpTest.setServerConfig(cfg=>{
        cfg.spaces[0].led_strips[0].heights_cm[0]=62.5;
      });
      return await new Promise((resolve,reject)=>{
        const check=()=>{
          if (led.sourceKey!==current && led.uniforms.uHpShadowsReady.value) resolve(performance.now()-start);
          else if (performance.now()-start>20000) reject(Error('LED atlas did not settle'));
          else requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
    });
  }
  if (!control && !hardware && process.env.HP_1838_PROFILE !== '1') {
    const power = await page.evaluate(async () => {
      const card = window.__card, h = card._plan3dHost;
      const atlas = h.world.light.ledShadows, key = atlas.sourceKey, texture = atlas.target.depthTexture;
      const initial = window.__ledFaceTurns;
      const neighbor = 'led:f1|strip1', target = 'led:f1|strip0';
      const sample = () => {
        const lights = h.light.frame(performance.now()).sources;
        const index = lights.findIndex(light => light.id === neighbor);
        const probed = atlas.data.image.data[index*4+3];
        return { probed, same: atlas.sourceKey === key && atlas.target.depthTexture === texture, ready: atlas.uniforms.uHpShadowsReady.value };
      };
      const samples = [];
      for (const [state,brightness] of [['on',45],['off',0],['on',243]]) {
        const id='light.led_5', old=card.hass;
        const paint = h.light.frame(performance.now()).sources.find(light=>light.id===target).intensity;
        card.hass = { ...old, states: { ...old.states, [id]: { ...old.states[id], state, attributes:{...old.states[id].attributes,brightness} } } };
        await card.updateComplete;
        const started = performance.now();
        let changed = false;
        do {
          await new Promise(requestAnimationFrame);
          const light = h.light.frame(performance.now()).sources.find(light=>light.id===target);
          changed ||= !!light && Math.abs(light.intensity-paint)>.001;
          samples.push(sample());
        } while (performance.now()-started < 650);
        if (!changed) throw Error('Fixture did not change LED optical power: '+state);
      }
      return { samples, additional:window.__ledFaceTurns-initial };
    });
    assert.ok(power.samples.every(sample=>sample.probed>0 && sample.same && sample.ready),
      'dimming and toggling a different strip must retain every frame of the neighbor’s physical shadows');
    assert.equal(power.additional,0,'optical-only changes render zero new depth faces');
  }
  const rotationStart=await reading();
  const profile=hardware || process.env.HP_1838_PROFILE==='1';
  const rotation = await page.evaluate(async ({repeats,frames}) => {
    const h=window.__card._plan3dHost, out=h.viewport.output, frame=h.viewport.painted, shot=[];
    const surface=document.createElement('canvas');
    surface.width=h.canvas.width; surface.height=h.canvas.height;
    const context=surface.getContext('2d'), size={width:surface.width,height:surface.height};
    const pose=frame.camera, orbit=pose.clone();
    const center=pose.position.clone().add(pose.getWorldDirection(pose.position.clone()).multiplyScalar(3000));
    const offset=pose.position.clone().sub(center);
    const ax=offset.clone().set(0,1,0);
    const passes=[];
    for(let repeat=0;repeat<repeats;repeat++) {
    const from=shot.length;
    for(let i=0;i<frames;i++) {
      await new Promise(resolve=>requestAnimationFrame(resolve));
      orbit.position.copy(offset).applyAxisAngle(ax,(i-17)*.004).add(center);
      orbit.lookAt(center); orbit.updateMatrixWorld(true);
      const start=performance.now();
      out.draw({...frame,camera:orbit},context,size);
      if (repeats>1) out.renderer.getContext().finish(); // compare complete GPU frames, not queued CPU work
      if(i>=6) shot.push(performance.now()-start);
    }
    const ordered=shot.slice(from).sort((a,b)=>a-b);
    passes.push(ordered[Math.ceil(.95*ordered.length)-1]);
    }
    return {passP95:passes, frames:shot, p95:shot.slice().sort((a,b)=>a-b)[Math.ceil(.95*shot.length)-1]};
  },{repeats:profile?5:1,frames:profile?36:14});
  const after=await reading();
  assert.equal(after.turns,rotationStart.turns,'camera-only motion must not regenerate LED shadow maps');
  assert.equal(after.lampAtlas,lamps.lampAtlas);
  assert.equal(after.sun,lamps.sun,'LED must not drop sunlight sources');
  assert.deepEqual(shaderErrors,[]);
  const result={control,renderer,lamps,before,after,settleTime,driverWarnings:shaderWarnings.length,...rotation};
  if (evidence) {
    await page.screenshot({path:join(evidence,'ten-strips.png')});
    await writeFile(join(evidence,'run.json'),JSON.stringify(result,null,2));
  }
  if (!control && !profile) {
    await setup(1);
    await nativePicks();
    await page.setViewportSize({width:1320,height:900});
    await setup(1);
    await prepareDesktopControls(page);
    await page.evaluate(async () => {
      const hp = window.__hpTest;
      await hp.setServerConfig(cfg => {
        const space = cfg.spaces[0];
        const marker = { ...cfg.markers[5], id: 'mounted-led', binding:'virtual' };
        cfg.markers.push(marker);
        space.led_strips.push({
          id: 'mounted', marker: marker.id, points: [[.3 + 10 / 240, 1.65], [.3 + 10 / 240, 3.2]],
        });
      });
      await hp.setLayout(layout => ({ ...layout, 'mounted-led':{ s:'f1', x:.55, y:1.55 } }));
      await hp.setMode('plan');
    });
    const stair = page.locator('[data-hp="stair"][data-id="stairs"] .hp-stair-hit').first();
    const mounted = page.locator('.led-passive [data-led-strip="mounted"] .led-core');
    await mounted.waitFor({state:'attached'});
    await stair.waitFor({state:'visible'});
    const onStrip = (id, fraction, dx = 0) => page.locator('.led-passive [data-led-strip="'+id+'"] .led-core')
      .evaluate((path, [fraction,dx]) => {
        const pt = path.getPointAtLength(path.getTotalLength()*fraction).matrixTransform(path.getScreenCTM());
        return { x:pt.x+dx, y:pt.y };
      }, [fraction,dx]);
    const selected = () => page.evaluate(() => {
      const prop = window.__card._editorRuntime.properties.identity;
      return prop && [prop.kind,prop.objectId];
    });
    const insideWall = await onStrip('mounted', .08, -6);
    await page.mouse.click(insideWall.x,insideWall.y);
    assert.deepEqual(await selected(), ['contour','west'], 'adjacent mounted LED must not intercept wall selection');
    const portal = await openingHitPoint(page.locator('[data-hp="opening"][data-id="sun-window"] > .op-hit'));
    await page.mouse.click(portal.x,portal.y);
    assert.deepEqual(await selected(), ['opening','sun-window'], 'window over a mounted LED keeps its hit area');
    const onStair = await onStrip('strip0', 1/3);
    await page.mouse.click(onStair.x,onStair.y);
    assert.deepEqual(await selected(), ['led','strip0'], 'the visible LED only supersedes the underlying stair');
    assert.equal(await page.evaluate(()=>window.__card._ledEditor.nodeIndex),1,'the overlapped authored node is selected');
    assert.equal(await page.locator('.led-editor .led-handle').count(),0,'plan selection does not arm route editing');
    const otherStair = await stair.evaluate(element => {
      const box = element.getBBox();
      const p = new DOMPoint(box.x + box.width/2, box.y + box.height * .85).matrixTransform(element.getScreenCTM());
      return { x:p.x, y:p.y };
    });
    await page.mouse.click(otherStair.x,otherStair.y);
    assert.deepEqual(await selected(), ['stair','stairs'], 'uncovered tread still selects the stairs');
    await page.evaluate(()=>window.__hpTest.setMode('devices'));
    const shape=page.locator('[data-led-select="strip0"]');
    await shape.waitFor({state:'attached'});
    await shape.dispatchEvent('click');
    await page.locator('[data-field="properties-led_node"][data-value="2"]').click();
    const field=page.locator('input[data-field="properties-led_height_2"]');
    assert.equal(await field.inputValue(),'-25');
    await field.fill('-17.5');
    // The #1807 inspector keeps the draft on Enter until the explicit Save action.
    await field.press('Enter');
    assert.equal(await page.evaluate(()=>window.__card._serverCfg.spaces[0].led_strips[0].heights_cm[2]),-25);
    await page.locator('[data-action="properties-save"]').click();
    await page.waitForFunction(()=>window.__card._serverCfg.spaces[0].led_strips[0].heights_cm[2]===-17.5);
    await page.setViewportSize({width:680,height:940});
    const compact=page.locator('#led-small-height');
    await compact.waitFor({state:'visible'});
    const toolbar=page.locator('.editor-quick[data-selection="led"]');
    await toolbar.waitFor({state:'visible'});
    const tray=page.locator('.editor-secondary:has(.editor-quick[data-selection="led"])');
    assert.equal(await tray.locator('#led-small-height').count(),1);
    assert.equal(await compact.inputValue(),'-17.5');
    assert.equal(await page.locator('.stage > .led-node-height').count(),0);
    assert.equal(await toolbar.locator('.btn span:visible').count(),0,'LED actions use icons at 680px');
    const heightBox=await compact.boundingBox(), buttonsBox=await toolbar.boundingBox();
    assert.ok(Math.abs((heightBox.y+heightBox.height/2)-(buttonsBox.y+buttonsBox.height/2))<2,
      'node height and actions share a single row');
    await compact.fill('0');
    await compact.press('Enter');
    await page.waitForFunction(()=>window.__card._serverCfg.spaces[0].led_strips[0].heights_cm[2]===0);
    if (evidence) await page.screenshot({path:join(evidence,'compact-node.png')});
  }
  console.log(JSON.stringify(result));
} finally {
  await finish(browser);
}
