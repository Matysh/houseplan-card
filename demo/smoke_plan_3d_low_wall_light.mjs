import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const output = resolve(process.argv[2] ?? 'artifacts/process-next/low-wall-light');
mkdirSync(output, { recursive: true });
const results = [];
const lowLamps = { floor: 0, fractional: .1, near: 1 };
const cases = [['lamp',60], ['lamp',140], ['led',60], ['led',140],
  ...Object.keys(lowLamps).flatMap(name => [[name,60],[name,0]])];
for (const [emitter, wallHeight] of cases) {
  const { page, browser } = await startIsoPaintScene({ width: 1100, height: 900,
    configureFixture(fixture) {
      const space = fixture.config.spaces[0];
      // 3.35 m to the far probe on a dark receiver. At 6.6 m the new
      // inverse-square response on white paint was below one sRGB step.
      space.cell_cm = 2.54; space.view_box = [0, 0, 1, 1];
      space.rooms = [{ id: 'test-room', name: 'Room', area: 'test-area',
        poly: [[.1,.1],[.9,.1],[.9,.9],[.1,.9]] }];
      space.openings = []; space.decor = []; space.wall_columns = [];
      space.partitions = !wallHeight ? [] : [{ id: 'low-wall', a: [.5,.25], b: [.5,.75], cm: 20, height_cm: wallHeight }];
      space.settings = { ...space.settings, fill_mode: 'custom', custom_fill: { c: '#252a34', a: 1 },
        glow_enabled: true, wall_section_height_cm: 140, time_lighting_3d: false, constant_light_3d: 'day' };
      fixture.config.settings.glow_radius_cm = 1000;
      fixture.config.settings.known_devices = ['lamp'];
      fixture.config.settings.new_device_ids = [];
      fixture.config.settings.marker_area_snapshot = { lamp: { binding: 'device:lamp', area: 'test-area' } };
      fixture.areas = { 'test-area': { area_id: 'test-area', name: 'Room' } };
      fixture.devices = { lamp: { id: 'lamp', name: 'Lamp', area_id: 'test-area' } };
      fixture.entities = { 'light.test_lamp': { entity_id: 'light.test_lamp', device_id: 'lamp', platform: 'demo' } };
      fixture.states = { 'light.test_lamp': { entity_id: 'light.test_lamp', state: 'off',
        attributes: { rgb_color: [255,140,30], brightness: 255, color_mode: 'rgb', supported_color_modes: ['rgb'] } } };
      fixture.config.markers = [{ id: 'lamp', binding: 'device:lamp', space: space.id, glow_radius_cm: 1000 }];
      space.led_strips = emitter === 'led' ? [{ id: 'strip', marker: 'lamp', points: [[.7,.45],[.7,.55]] }] : [];
      if (emitter in lowLamps) fixture.config.markers[0].height_cm = lowLamps[emitter];
      if (emitter === 'led') fixture.config.markers[0].height_cm = 120;
      fixture.layout = { lamp: { s: space.id, x: .7, y: .5 } };
    },
  });
  try {
    await page.locator('houseplan-card canvas[data-hp-plan-3d-ready]').waitFor();
    const sample = async () => {
      await settleIsoPaint(page);
      return page.evaluate(async ({wallHeight,emitter}) => {
        const card = window.__isoPaint, host = card._plan3dHost;
        const { canvas } = host, { camera } = host.viewport.painted;
        const ctx = canvas.getContext('2d');
        const read = (x, y, z) => {
          const point = camera.position.clone().set(x*2.54,z,y*2.54).project(camera);
          const px = Math.round((point.x+1)*canvas.width/2), py = Math.round((1-point.y)*canvas.height/2);
          const rgba = ctx.getImageData(px-1,py-1,3,3).data;
          return [0,1,2].map(channel => Array.from({length:9},(_,i)=>rgba[i*4+channel]).reduce((a,b)=>a+b)/9);
        };
        const cap = read(500,500,wallHeight*card._gridPitch);
        const foreground = [...host.world.structure.children.slice(1),host.world.openings,host.world.architecture];
        const visible = foreground.map(object => object.visible);
        const atlas = host.world.light.shadows.uniforms.uHpShadowAtlas.value;
        let far, middle, near, local;
        try {
          foreground.forEach(object => { object.visible = false; });
          host.draw();
          await new Promise(resolve => requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          // From x=700 at 140 cm the ray to x=400 now hits the 60 cm wall
          // below its top. The ray to x=150 clears both faces.
          far = read(150,500,0); middle = read(400,500,0); near = read(480,500,0); local = read(800,500,0);
          if (host.world.light.shadows.uniforms.uHpShadowAtlas.value !== atlas)
            throw Error('floor readback changed physical shadow geometry');
        } finally {
          foreground.forEach((object,i)=>{object.visible=visible[i];});host.draw();
        }
        const light = host.presentation.world.lights[0];
        const covers = x => (light?.wallVisible ?? light?.visible)?.some(path=>ctx.isPointInPath(new Path2D(path),x*2.54,500*2.54,light.rule??'evenodd')) ?? false;
        return {cap,far,middle,near,local,transport:[covers(150),covers(400),covers(480)],lowEdges:light?.lowWalls?.length??0};
      },{wallHeight,emitter});
    };
    const off = await sample();
    await page.evaluate(async () => {
      const card = window.__isoPaint;
      card.hass = { ...card.hass, states: { ...card.hass.states,
        'light.test_lamp': { ...card.hass.states['light.test_lamp'],state:'on' } } };
      await card.updateComplete;
    });
    await page.waitForFunction(()=>window.__isoPaint._plan3dHost.presentation.world.lights.length===1);
    const on = await sample();
    const warmth = rgb => rgb[0]-rgb[2];
    const delta = Object.fromEntries(['cap','far','middle','near','local'].map(key=>[key,warmth(on[key])-warmth(off[key])]));
    results.push({emitter,wallHeight,off,on,delta});
    await page.screenshot({path:resolve(output,`${emitter}-wall-${wallHeight}.png`)});
    assert.equal(await reportPageErrors(),false);
    assert.deepEqual(await page.evaluate(()=>window.__isoPaintWrites),[]);
  } finally { await browser.close(); }
}
writeFileSync(resolve(output,'result.json'),JSON.stringify(results,null,2));
console.log(JSON.stringify(results));
for (const emitter of ['lamp','led']) {
  const [low,full] = results.filter(row=>row.emitter===emitter);
  assert.deepEqual(low.on.transport,[true,true,true],'2D transport no longer extrudes a low wall to infinity');
  assert.ok(low.on.lowEdges>0,'low masonry keeps its actual height barriers');
  assert.ok(low.delta.far>20,`${emitter}: ray clearing the low wall lights the far floor: ${low.delta.far}`);
  assert.ok(Math.max(low.delta.middle,low.delta.near)<low.delta.far*.4,`${emitter}: ray through the low wall stays in shadow: ${low.delta.near}`);
  assert.ok(low.delta.cap>15,`${emitter}: the visible top receives live light: ${low.delta.cap}`);
  assert.ok(full.delta.far<low.delta.far*.25,'ordinary wall still blocks the same floor ray');
}

for (const source of Object.keys(lowLamps)) {
  const [blocked, clear] = results.filter(row => row.emitter === source);
  assert.deepEqual(blocked.on.transport, [true,true,true]);
  assert.ok(blocked.on.lowEdges > 0 && blocked.delta.local > 0);
  for (const key of ['far','middle','near']) {
    assert.ok(clear.delta[key] > 0, 'floor lamp reaches ' + key + ' without the wall');
    assert.equal(blocked.delta[key], 0, source + ' lamp cannot cross the low wall at ' + key);
  }
}
