import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { fixtureWallKey } from './fixtures/wall-key.mjs';
import { reportPageErrors } from './serve.mjs';

const output = resolve(process.argv[2] ?? 'artifacts/process-next/shared-low-wall-light');
mkdirSync(output, { recursive: true });

const lamp = 'light.shared_wall_lamp';
const door = 'binary_sensor.shared_wall_door';
const rect = (left, top, right, bottom) => [[left, top], [right, top], [right, bottom], [left, bottom]];
const rooms = [
  { id: 'cabinet', poly: rect(.5, .3, .9, .88) },
  { id: 'bedroom', poly: rect(.12, .3, .5, .88) },
  { id: 'hall', poly: [[.12,.12],[.9,.12],[.9,.3],[.5,.3],[.12,.3]] },
];

function configureFixture(fixture) {
  const space = fixture.config.spaces[0];
  const walls = new Map();
  for (const { poly } of rooms) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const key = fixtureWallKey(a, b);
      if (walls.has(key)) continue;
      const shared = a[0] === .5 && b[0] === .5;
      walls.set(key, { id: shared ? 'low-room-boundary' : 'wall-' + walls.size, key, a, b,
        cm: 30, ...(shared ? { height_cm: 60 } : {}) });
    }
  }
  Object.assign(space, {
    // A dark 2.87 m witness across the low wall keeps the light/shadow
    // contrast measurable with inverse-square falloff and real wall depth.
    cell_cm: 2.54, view_box: [0,0,1,1], rooms: rooms.map(room => ({ ...room, area: room.id })),
    walls: [...walls.values()].map(({ id, height_cm, ...wall }) => wall),
    wall_segments: [...walls.values()].map(({ key, ...wall }) => wall),
    openings: [{ id: 'cabinet-door', type: 'door', x: .70, y: .3, length: .15, angle: 0,
      height_cm: 100, contact: door }],
    partitions: [], decor: [], wall_columns: [], led_strips: [],
    settings: { ...space.settings, sun_rays: false, show_names: false, fill_mode: 'custom', custom_fill: { c: '#252a34', a: 1 },
      glow_enabled: true, wall_section_height_cm: 140 },
  });
  fixture.config.settings = { ...fixture.config.settings, glow_radius_cm: 1000,
    known_devices: ['lamp'], new_device_ids: [], marker_area_snapshot: { lamp: { binding: 'device:lamp', area: 'cabinet' } } };
  fixture.areas = Object.fromEntries(rooms.map(room => [room.id, { area_id: room.id, name: room.id }]));
  fixture.devices = { lamp: { id: 'lamp', name: 'Lamp', area_id: 'cabinet' } };
  fixture.entities = { [lamp]: { entity_id: lamp, device_id: 'lamp', platform: 'demo' },
    [door]: { entity_id: door, platform: 'demo' } };
  fixture.states = {
    [lamp]: { entity_id: lamp, state: 'off', attributes: {
      rgb_color: [255,140,30], brightness: 255, color_mode: 'rgb', supported_color_modes: ['rgb'],
    } },
    [door]: { entity_id: door, state: 'on', attributes: {} },
  };
  fixture.config.markers = [{ id: 'lamp', binding: 'device:lamp', space: space.id, height_cm: 180, glow_radius_cm: 100 }];
  fixture.layout = { lamp: { s: space.id, x: .7, y: .53 } };
}

const { page, browser } = await startIsoPaintScene({ width: 1280, height: 920, dpr: 2, configureFixture });
try {
  const setLamp = async (on, in3d) => {
    await page.evaluate(async ({ lamp, on }) => {
      const card = window.__isoPaint;
      card.hass = { ...card.hass, states: { ...card.hass.states,
        [lamp]: { ...card.hass.states[lamp], state: on ? 'on' : 'off' } } };
      await card.updateComplete;
    }, { lamp, on });
    if (in3d) {
      await page.waitForFunction(on => {
        const view = window.__isoPaint._plan3dHost;
        return !!view?.viewport.painted && view.presentation.world.lights.length === Number(on);
      }, on);
    } else {
      await page.waitForFunction(on => {
        const root = window.__isoPaint.renderRoot;
        return !!root.querySelector('[data-glow-source]') === on;
      }, on);
    }
    await settleIsoPaint(page);
  };
  const sample3d = async label => {
    await page.screenshot({ path: resolve(output, label + '.png') });
    return page.evaluate(async () => {
      const card = window.__isoPaint, host = card._plan3dHost;
      const { canvas } = host, { camera } = host.viewport.painted;
      const ctx = canvas.getContext('2d');
      const read = (x, y, z) => {
        const point = camera.position.clone().set(x*2.54,z,y*2.54).project(camera);
        const px = Math.round((point.x+1)*canvas.width/2), py = Math.round((1-point.y)*canvas.height/2);
        const pixels = ctx.getImageData(px-1,py-1,3,3).data;
        return [0,1,2].map(channel => Array.from({length:9},(_,i)=>pixels[i*4+channel]).reduce((a,b)=>a+b)/9);
      };
      const physical = host.presentation.world.physical;
      const [low] = physical.wallHeightFootprints;
      const opening = physical.openings.find(item => item.id === 'cabinet-door');
      if (!(low.height < physical.wallHeight && opening.apertureTop < opening.wallHeight))
        throw Error('Fixture must contain both a low wall and a full-height lintel');
      const cap = [493, 507].map(x => read(x,530,low.height));
      const lintel = [680,700,720].map(x => read(x,300,opening.wallHeight));
      const lintelSides = [601,812].map(x => read(x,300,opening.wallHeight));
      const foreground = [...host.world.structure.children.slice(1),host.world.openings,host.world.architecture];
      const visible = foreground.map(object => object.visible);
      const atlas = host.world.light.shadows.uniforms.uHpShadowAtlas.value;
      let floor;
      try {
        foreground.forEach(object => { object.visible = false; });
        host.draw();
        await new Promise(resolve => requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        // The marker's saved 180 cm does not fit under this cut. At
        // Auto (140 cm), x=230 is lit while x=350 is in the shadow.
        floor = [230,350,480,600].map(x => read(x,530,0));
        assertAtlas();
      } finally {
        foreground.forEach((object,i)=>{object.visible=visible[i];});
        host.draw();
      }
      function assertAtlas() {
        if (host.world.light.shadows.uniforms.uHpShadowAtlas.value !== atlas)
          throw Error('The receiver probe must keep the original shadow geometry');
      }
      const light = host.presentation.world.lights[0];
      const path = light?.wallVisible?.map(data=>new Path2D(data)) ?? [];
      return { cap, lintel, lintelSides, floor, transport: [230,350,493,507,600]
        .map(x=>path.some(shape=>ctx.isPointInPath(shape,x*2.54,530*2.54,light.rule??'evenodd'))),
        sectionHeight: host.presentation.sectionHeight, height: light?.height, lowEdges: light?.lowWalls?.length };
    });
  };

  const off3d = await sample3d('3d-off');
  await setLamp(true, true);
  const on3d = await sample3d('3d-on');
  await page.evaluate(async () => {
    const card = window.__isoPaint;
    card.setConfig({ ...card._config, view: 'flat' });
    await card.updateComplete;
  });
  await page.waitForFunction(() => window.__isoPaint.renderRoot.querySelector('.stage:not(.projection-iso) .plan-svg'));
  await settleIsoPaint(page);
  const points = await page.evaluate(() => {
    const svg = window.__isoPaint.renderRoot.querySelector('.stage .plan-svg');
    return [230, 600].map(x => {
      const point = new DOMPoint(x * 2.54, 530 * 2.54).matrixTransform(svg.getScreenCTM());
      return [Math.round(point.x), Math.round(point.y)];
    });
  });
  const sample2d = async label => {
    const png = await page.screenshot({path: resolve(output, label + '.png'), scale: 'css'});
    return page.evaluate(async ({ encoded, points }) => {
      const bytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], {type:'image/png'}));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0);
      image.close();
      return points.map(([x,y])=>[...ctx.getImageData(x,y,1,1).data].slice(0,3));
    }, { encoded: png.toString('base64'), points });
  };
  await setLamp(true, false);
  const on2d = await sample2d('2d-on');
  await setLamp(false, false);
  const off2d = await sample2d('2d-off');
  const warmth = ([red,,blue]) => red-blue;
  const delta = (off, on) => on.map((sample, i) => warmth(sample)-warmth(off[i]));
  const result = {
    cap: delta(off3d.cap,on3d.cap), lintel: delta(off3d.lintel,on3d.lintel),
    lintelSides: delta(off3d.lintelSides,on3d.lintelSides), floor3d: delta(off3d.floor,on3d.floor),
    floor2d: delta(off2d,on2d), transport: on3d.transport, lowEdges: on3d.lowEdges, height: on3d.height, sectionHeight: on3d.sectionHeight,
  };
  writeFileSync(resolve(output,'result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
  assert.equal(await reportPageErrors(),false);
  assert.deepEqual(await page.evaluate(()=>window.__isoPaintWrites),[]);
  assert.ok(result.height === result.sectionHeight, 'out-of-range height uses the cut');
  const [far,middle,near,source] = result.floor3d;
  assert.ok(far > 20 && Math.max(middle, near) < far * .4 && source > 20,
    'Light clears the shared low wall in 3D and leaves a near shadow');
  assert.ok(result.cap.every(value => value > 12), 'Both halves of the low cap receive live light');
  assert.ok([...result.lintel, ...result.lintelSides].every(value => Math.abs(value) <= 3),
    'The full-height wall cut stays uniform and unlit above and beside the door');
  assert.ok(Math.abs(result.floor2d[0]) <= 3 && result.floor2d[1] > 20,
    'The same low wall blocks the light in 2D while the source room still lights up');
} finally { await browser.close(); }
