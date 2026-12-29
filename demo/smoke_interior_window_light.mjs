import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import assert from 'node:assert/strict';
import { mkdirSync,writeFileSync } from 'node:fs';
import { launch,finish,requirePinnedBrowser } from './serve.mjs';
import { makeInteriorWindowFixture } from './fixtures/interior-window-light.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';

requirePinnedBrowser('smoke_interior_window_light');
const dir=new URL('../artifacts/interior-window-light/',import.meta.url);
mkdirSync(dir,{recursive:true});
const {page,browser}=await launch({width:2000,height:1000});
await prepareDesktopControls(page);
const evidence={checks:[]};
try {
  const settle=async()=>{await page.evaluate(()=>window.__hpTest.settled());await page.waitForTimeout(650);};
  // The fake config/get update is the same one used by the shared facade.
  // Wait for this smoke's real rendered mode rather than the facade's fixed
  // five-second deadline for switches on software WebGL in CI.
  const setVolume = async on => {
    const revision = await page.evaluate(on => {
      const cfg = structuredClone(window.__card._serverCfg);
      cfg.settings = { ...cfg.settings, volumetric_view:on };
      return window.__pushServerConfig(cfg);
    }, on);
    await page.waitForFunction(({revision,on}) => {
      const c = window.__card, root = c.renderRoot;
      return c._cfgRev >= revision
        && !root.querySelector('ha-card[data-hp-floor-cache="pending"], .stage[inert]')
        && (on ? !!root.querySelector('canvas[data-hp-plan-3d-ready]')
          : c._renderProjection === 'flat' && !!root.querySelector('svg.plan-svg')
            && !root.querySelector('canvas[data-hp-plan-3d-ready]'));
    }, {revision,on}, {timeout:20_000});
    return revision;
  };
  const seed=async options=>{
    const fixture=await currentCoordinateFixture(makeInteriorWindowFixture(options));
    await page.evaluate(async fixture=>{
      const card=window.__card;
      window.__windowLightSourceScale=fixture.coordinateScales.f1;
      const off=Object.fromEntries(Object.entries(card.hass.states).map(([id,state])=>[id,
        id.startsWith('light.')?{...state,state:'off'}:state]));
      card.hass={...card.hass,states:{...off,...fixture.states}};
      await window.__hpTest.setServerConfig(()=>fixture.config);
      await window.__hpTest.setLayout(()=>fixture.layout);
      await window.__hpTest.setMode('view');
    },fixture);
    await page.locator('houseplan-card [data-hp="zoom-fit"]').click();await settle();
    return fixture.windowLightProbes;
  };
  const light=async state=>{
    await page.evaluate(state=>{
      const c=window.__card,s=c.hass.states['light.ceiling'];
      c.hass={...c.hass,states:{...c.hass.states,'light.ceiling':{...s,state}}};
    },state);await settle();
  };
  const inspect=(probes,{staticCard=false,led=false}={})=>page.evaluate(({probes,staticCard,led})=>{
    const c=staticCard?document.querySelector('houseplan-space-card'):window.__card,root=c.shadowRoot;
    const scale=1000*window.__windowLightSourceScale;
    if(root.querySelector('canvas[data-hp-plan-3d-ready]')){
      const lamp=c._devices.find(device=>device.primary==='light.ceiling');
      const lights=c._plan3dPresentation.world.lights.filter(light=>!light.sun&&light.intensity>0
        &&(led?light.ribbon:!light.ribbon&&light.id===`${c._space}|${lamp?.id}`));
      const ctx=document.createElement('canvas').getContext('2d');
      const has=([x,y])=>lights.some(light=>ctx.isPointInPath(new Path2D(light.visible.join(' ')),x*scale,y*scale,light.rule??'evenodd')
        &&(!light.floorClip||ctx.isPointInPath(new Path2D(light.floorClip.join(' ')),x*scale,y*scale,'evenodd')));
      return {pool:lights.length>0,paths:lights.flatMap(light=>light.visible).length,
        target:has(probes.target),shadow:has(probes.shadow),clip:lights.flatMap(light=>light.visible)};
    }
    const pool=root.querySelector(led?'.led-field-bands':'[data-glow-source="light.ceiling"] .glow-pool');
    const id=pool?.getAttribute('clip-path')?.match(/^url\(#(.+)\)$/)?.[1];
    const paths=id?[...root.querySelectorAll(`clipPath[id="${id}"] path`)]:[];
    const has=point=>paths.some(path=>path.isPointInFill(new DOMPoint(point[0]*scale,point[1]*scale)));
    const screen=point=>{
      const matrix=root.querySelector('.wallbody')?.getScreenCTM();
      const p=matrix&&new DOMPoint(point[0]*scale,point[1]*scale).matrixTransform(matrix);
      return p?{x:p.x,y:p.y}:null;
    };
    return {pool:!!pool,paths:paths.length,target:has(probes.target),shadow:has(probes.shadow),
      clip:paths.map(path=>path.getAttribute('d')),targetScreen:screen(probes.target),shadowScreen:screen(probes.shadow)};
  },{probes,staticCard,led});
  const mountStatic=()=>page.evaluate(async()=>{
    await customElements.whenDefined('houseplan-space-card');
    const host=document.createElement('div');host.style.width='800px';document.body.append(host);
    const c=document.createElement('houseplan-space-card');
    c.setConfig({type:'custom:houseplan-space-card',space:'f1',light_pools:true,live_states:true});
    c.hass=window.__card.hass;host.append(c);
  });
  const probes=await seed();
  const stored=()=>page.evaluate(()=>JSON.stringify([window.__card._serverCfg,window.__card._layout,
    window.__card._cfgRev,window.__card._layoutRev]));
  const before=await stored();
  await light('off');
  const dark=await page.screenshot({path:new URL('lamp-off.png',dir).pathname});
  await light('on');
  const flat=await inspect(probes);
  assert.ok(flat.pool&&flat.paths>0&&flat.target&&!flat.shadow,'real lamp clip crosses glass and keeps the column shadow');
  const bright=await page.screenshot({path:new URL('lamp-on.png',dir).pathname});
  const pixels=await page.evaluate(async({off,on,points})=>{
    const decode=async value=>{const image=new Image();image.src='data:image/png;base64,'+value;await image.decode();
      const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);return ctx.getImageData(0,0,canvas.width,canvas.height);};
    const [a,b]=await Promise.all([decode(off),decode(on)]);
    return points.map(p=>{let delta=0;for(let y=Math.round(p.y)-3;y<=Math.round(p.y)+3;y++)
      for(let x=Math.round(p.x)-3;x<=Math.round(p.x)+3;x++){const i=(y*a.width+x)*4;
        delta+=Math.abs(a.data[i]-b.data[i])+Math.abs(a.data[i+1]-b.data[i+1])+Math.abs(a.data[i+2]-b.data[i+2]);}
      return delta/147;});
  },{off:dark.toString('base64'),on:bright.toString('base64'),points:[flat.targetScreen,flat.shadowScreen]});
  assert.ok(pixels[0]>5,'receiving-room pixels really brighten');
  assert.ok(pixels[1]<1,'column shadow pixels remain dark');
  evidence.pixels={receivingDelta:pixels[0],shadowDelta:pixels[1]};
  await page.evaluate(()=>{const c=window.__card,s=c.hass.states['binary_sensor.window'];
    c.hass={...c.hass,states:{...c.hass.states,'binary_sensor.window':{...s,state:'on'}}};});
  await settle();assert.deepEqual((await inspect(probes)).clip,flat.clip,'opening glass leaves light unchanged');
  await page.evaluate(()=>{window.__windowLightCache=window.__card._lightBarrierCache;});
  await page.mouse.move(600,850);await page.mouse.down();await page.mouse.move(640,875,{steps:5});await page.mouse.up();
  await settle();
  assert.equal(await page.evaluate(()=>window.__windowLightCache===window.__card._lightBarrierCache),true,'pan reuses barriers');
  assert.equal(await stored(),before,'HA state and camera reads do not write configuration/layout/revisions');
  await page.evaluate(()=>window.__hpTest.setServerConfig(cfg=>{
    for(const room of cfg.spaces[0].rooms)room.settings={...room.settings,sun_transparent:true};
  }));await settle();
  assert.deepEqual((await inspect(probes)).clip,flat.clip,'#1078 sunlight flags cannot change real artificial-light transport');
  await setVolume(true);await settle();
  const isoLamp=await inspect(probes);
  assert.ok(isoLamp.pool&&isoLamp.paths>0&&isoLamp.target&&!isoLamp.shadow,
    `2.5D uses the same receiving-room and shadow transport: ${JSON.stringify({...isoLamp,clip:undefined})}`);
  await page.screenshot({path:new URL('lamp-iso.png',dir).pathname});
  await setVolume(false);await settle();
  await mountStatic();
  await page.waitForFunction(()=>document.querySelector('houseplan-space-card')?.shadowRoot
    ?.querySelector('[data-glow-source="light.ceiling"] .glow-pool'));
  await settle();
  const stat=await inspect(probes,{staticCard:true});
  assert.ok(stat.target&&!stat.shadow,'supported static card shares the window and column');
  await page.evaluate(()=>document.querySelector('houseplan-space-card').parentElement.remove());
  evidence.checks.push('lamp-flat-pixels','closed-and-open-contact','column-shadow','pan-cache','no-writes','iso','static','sun-flag-independent-glow');
  for(const options of [{partition:true},{oblique:true}]){
    const p=await seed(options),s=await inspect(p);
    assert.ok(s.target&&!s.shadow,`window variant ${JSON.stringify(options)}`);
    evidence.checks.push(JSON.stringify(options));
    await page.screenshot({path:new URL(options.partition?'partition.png':'oblique.png',dir).pathname});
  }
  const ledProbes=await seed({led:true});
  await page.waitForFunction(()=>window.__card.renderRoot.querySelector('.led-field-bands'));
  const led=await inspect(ledProbes,{led:true});
  assert.ok(led.target&&!led.shadow,'LED transport uses the same internal window and distant column');
  await page.evaluate(()=>window.__hpTest.setServerConfig(cfg=>{
    for(const room of cfg.spaces[0].rooms)room.settings={...room.settings,sun_transparent:true};
  }));await settle();
  assert.deepEqual((await inspect(ledProbes,{led:true})).clip,led.clip,'#1078 sunlight flags cannot change real LED transport');
  await setVolume(true);await settle();
  const isoLed=await inspect(ledProbes,{led:true});
  assert.ok(isoLed.target&&!isoLed.shadow,'2.5D LED shares the same transport');
  await setVolume(false);await settle();
  await mountStatic();
  await page.waitForFunction(()=>document.querySelector('houseplan-space-card')?.shadowRoot?.querySelector('.led-field-bands'));
  const statLed=await inspect(ledProbes,{staticCard:true,led:true});
  assert.ok(statLed.target&&!statLed.shadow,'static LED shares the same transport');
  await page.evaluate(()=>document.querySelector('houseplan-space-card').parentElement.remove());
  evidence.checks.push('led','led-iso','led-static','sun-flag-independent-led');
  await page.screenshot({path:new URL('led.png',dir).pathname});
  await seed();
  await page.evaluate(()=>window.__hpTest.setLayout(layout=>({...layout,d_light1:{s:'f1',
    x:.08*window.__windowLightSourceScale,y:.5*window.__windowLightSourceScale}})));
  await settle();
  assert.equal((await inspect(probes)).pool,false,'source inside exterior window stays fail-dark');
  evidence.checks.push('exterior-source-fail-dark');
  await page.evaluate(async()=>{
    window.__windowLightBeforeEdit=window.__card._lightBarrierCache;
    await window.__hpTest.setServerConfig(cfg=>({...cfg,spaces:cfg.spaces.map(space=>({...space,
      openings:space.openings.filter(opening=>opening.id!=='inner-glass')}))}));
    await window.__hpTest.setLayout(layout=>({...layout,d_light1:{s:'f1',
      x:.28*window.__windowLightSourceScale,y:.5*window.__windowLightSourceScale}}));
  });await settle();
  const changed=await inspect(probes);
  assert.ok(changed.pool&&!changed.target,'removing the window restores the opaque wall');
  assert.equal(await page.evaluate(()=>window.__windowLightBeforeEdit===window.__card._lightBarrierCache),false);
  evidence.checks.push('geometry-invalidates-barriers');

  // #1669: the same shared-wall opening carries three unequal sections.
  // Check real SVG and WebGL transport, then hide the windows with a cut
  // below their sill without losing the door on either wall.
  await page.setViewportSize({width:1320,height:840});
  const waitForMixedVolume = (revision, lowCut) => page.waitForFunction(({revision,lowCut}) => {
    const card = window.__card, root = card.renderRoot;
    const sections = card._renderIsoScene?.physical.openings.find(row => row.id === 'inner-glass')?.sections;
    return card._cfgRev >= revision && root.querySelector('canvas[data-hp-plan-3d-ready]')
      && !root.querySelector('ha-card[data-hp-floor-cache="pending"], .stage[inert]')
      && sections?.length === 3 && !!sections[1].hiddenByCut === lowCut
      && card._plan3dPresentation?.world.lights.filter(light => light.id?.startsWith('sun:outer-glass:')).length
        === (lowCut ? 1 : 3);
  }, {revision,lowCut}, {timeout:20_000});
  await seed();
  await page.evaluate(async () => {
    const c = window.__card;
    c.hass = { ...c.hass, states: { ...c.hass.states, 'sun.sun': {
      entity_id: 'sun.sun', state: 'above_horizon', attributes: { azimuth: 270, elevation: 25, rising: false },
    } } };
    await window.__hpTest.setServerConfig(cfg => {
      cfg.settings = { ...cfg.settings, sun_rays: true, north_deg: 0 };
      const space = cfg.spaces.find(row => row.id === 'f1');
      space.wall_columns = [];
      space.settings = { ...space.settings, sun_rays: true, north_deg: 0, wall_section_height_cm: 140 };
      for (const opening of space.openings) {
        delete opening.contact;
        opening.length = 140 / 240; // The fixture is already in the current coordinate frame.
        opening.sill_height_cm = 55;
        opening.height_cm = 65;
        opening.opening_features = { version: 2, side: 'negative', leaves: [
          { id: opening.id + '-door', hinge: 'start', door: true, width_cm: 60,
            ...(opening.id === 'inner-glass' ? { opaque: true, contact: 'binary_sensor.window' } : {}) },
          { id: opening.id + '-fixed', hinge: 'fixed', width_cm: 30 },
          { id: opening.id + '-window', hinge: 'end' },
        ] };
      }
    });
  });
  const mixedProbes = { target: [.64, .512], shadow: [.64, .43] };
  await settle();
  const mixedFlat = await inspect(mixedProbes);
  assert.ok(mixedFlat.target && !mixedFlat.shadow, 'opaque door blocks its span in SVG yet the adjacent fixed window passes light');
  const visibleSashes = await page.evaluate(() => Array.from(window.__card.renderRoot.querySelectorAll(
    'g[data-hinge][data-opening-leaf^="inner-glass-"]'),
  ).map(node => [node.dataset.openingLeaf, node.dataset.hinge, Number(node.querySelector('rect')?.getAttribute('width'))]));
  assert.deepEqual(visibleSashes.map(([id, hinge]) => [id, hinge]),
    [['inner-glass-door','start'], ['inner-glass-fixed','fixed'], ['inner-glass-window','end']]);
  assert.ok(visibleSashes[0][2] > visibleSashes[2][2] && visibleSashes[2][2] > visibleSashes[1][2]);
  await page.screenshot({path:new URL('mixed-sections-flat.png',dir).pathname});
  const volumeRev = await setVolume(true);
  await waitForMixedVolume(volumeRev, false);
  const mixedIso = await inspect(mixedProbes);
  assert.ok(mixedIso.target && !mixedIso.shadow, 'WebGL uses the same opaque and glazed widths');
  const inspectVolume = () => page.evaluate(() => {
    const c = window.__card;
    const sections = c._renderIsoScene.physical.openings.find(row => row.id === 'inner-glass').sections;
    const surfaces = c._renderIsoScene.physical.openingSurfaces.filter(row => row.id === 'inner-glass');
    const sun = c._plan3dPresentation.world.lights.filter(light => light.id?.startsWith('sun:outer-glass:'));
    return { floors: sections.map(s => s.leaves[0]?.bottom ?? null),
      head: surfaces.filter(surface => surface.kind === 'opening-lintel-underside').length,
      sills: surfaces.filter(surface => surface.kind === 'window-sill').length,
      sunHeights: sun.map(light => light.sun.bottom) };
  });
  const volume = await inspectVolume();
  assert.deepEqual(volume.floors, [0, volume.floors[1], volume.floors[1]]);
  assert.ok(volume.floors[1] > 0);
  assert.deepEqual([volume.head, volume.sills], [1, 1]);
  assert.deepEqual(volume.sunHeights, volume.floors);
  await page.screenshot({path:new URL('mixed-sections-webgl.png',dir).pathname});
  const cutRev = await page.evaluate(() => {
    const cfg = structuredClone(window.__card._serverCfg);
    cfg.spaces.find(row => row.id === 'f1').settings.wall_section_height_cm = 40;
    return window.__pushServerConfig(cfg);
  });
  await waitForMixedVolume(cutRev, true);
  assert.deepEqual(await inspectVolume(), { floors:[0,null,null], head:0, sills:0, sunHeights:[0] });
  await page.screenshot({path:new URL('mixed-sections-webgl-low-cut.png',dir).pathname});
  evidence.checks.push('1669-mixed-svg-and-webgl', '1669-opaque-shared-wall-mask', '1669-solar-cut-below-sill');
  evidence.completed=true;console.log(JSON.stringify(evidence));
} finally {
  writeFileSync(new URL('evidence.json',dir),JSON.stringify(evidence,null,2));await finish(browser);
}
