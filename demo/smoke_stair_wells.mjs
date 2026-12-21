// #1787: real WebGL picking on stairs, with no furniture on either floor.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launch, finish } from './serve.mjs';
import { modelGlbFixture } from './helpers/model-glb-fixture.mjs';

const source = process.env.HP_FURNITURE_CATALOG_V1;
const out = process.env.HOUSEPLAN_STAIR_EVIDENCE;
const local = source && JSON.parse(await readFile(new URL('../custom_components/houseplan/furniture_catalog_recommendation.json', import.meta.url), 'utf8'));
const { row, bytes } = modelGlbFixture();
const reference = local || { format: 1, version: 'test-v1', sha256: 'c'.repeat(64) };
const manifest = local ? JSON.parse(await readFile(join(source, 'manifests', local.sha256 + '.json'), 'utf8'))
  : { format: 1, version: reference.version, features: ['material-finishes'], items: {
    stairs_spiral: { name: { en: 'Spiral stairs', ru: 'Лестница' }, category: 'stairs', group: 'furniture', fallback: [],
      width: 200, depth: 200, height: 280, elevation: 0, model: row.asset_id, preview: 'b'.repeat(64) },
  }, objects: { [row.asset_id]: { bytes: row.bytes, kind: 'glb', model: row.model } } };
const { page, browser } = await launch({ width: 1260, height: 900 }, 1, [], { hasTouch: true, reducedMotion: 'reduce' });
const shot = name => out && page.screenshot({path:join(out, name + '.png')});
try {
  if (out) await mkdir(out, {recursive:true});
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  let loads = 0;
  await page.route(/\/fixture-stairs\/[a-f0-9]+\.glb$/, async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    loads++;
    await barrier;
    const body = local ? await readFile(join(source, 'objects', name)) : bytes;
    await route.fulfill({ contentType: 'model/gltf-binary', body });
  });
  await page.evaluate(async ({manifest, reference}) => {
    const card = window.__card, hp = window.__hpTest, base = card.hass;
    card.hass = { ...base, callWS: async message => {
      if (message.type === 'houseplan/content/sign') return {urls: Object.fromEntries(message.paths
        .map(path => [path, '/fixture-stairs/' + path.split('/').pop()]))};
      return base.callWS(message);
    }, fetchWithAuth: async (path, init) => {
      if (path.startsWith('/api/houseplan/furniture/catalog'))
        return Response.json({ automatic:true, loading:false, error:null, reference, manifest });
      if (path.endsWith('.glb')) return fetch('/fixture-stairs/' + path.split('/').pop(), init);
      return base.fetchWithAuth(path, init);
    } };
    await hp.setServerConfig(cfg => {
      cfg.markers = [];
      cfg.spaces = ['f1','f2'].map((id,i) => ({id, title:id, coordinate_version:1, view_box:[0,0,5,5],
        settings:{show_names:false,show_borders:true}, rooms:[{id:'room',name:'Room',
          settings:{fill_mode:'custom',custom_fill:{c:'#364859',a:1}},
          poly:[[.3,.3],[4.7,.3],[4.7,4.7],[.3,4.7]]}],
        stairs:[
          {id:'flight',kind:'straight',x:1.45,y:2.5,width:.9,length:2.25,angle:90,
            direction:i?'forward':'backward',target_space_id:i?'f1':'f2'},
          {id:'helix',kind:'spiral',x:3.4,y:2.5,radius:.85,angle:0,railing:'both',
            direction:i?'counterclockwise':'clockwise',descending:!i,target_space_id:i?'f1':'f2'},
        ]}));
    });
    await hp.setLayout({});
    await hp.switchSpace('f1');
    await hp.setVolumetricView(true);
    card._fitAll();
  }, {manifest, reference});
  const ready = async space => page.waitForFunction(space => {
    const card = window.__card, host = card._plan3dHost;
    return card._space === space && !card._floorSwitch && host?.canvas.hasAttribute('data-hp-plan-3d-ready')
      && host.presentation?.world.stairs?.some(stair => stair.catalog && stair.id === 'helix');
  }, space, {timeout:15000});
  const hit = id => page.evaluate(id => {
    const host = window.__card._plan3dHost, rect = host.canvas.getBoundingClientRect();
    const { camera } = host.viewport.painted;
    const flight = host.presentation.world.stairs.find(item => item.id === id);
    const origin = flight.volume.footprint;
    const x = origin.reduce((sum,p) => sum+p[0],0)/origin.length;
    const y = origin.reduce((sum,p) => sum+p[1],0)/origin.length;
    const point = camera.position.clone().set(x, flight.volume.descending ? 0 : flight.volume.height/2, y).project(camera);
    const cx = rect.left + (point.x+1)*rect.width/2, cy = rect.top + (1-point.y)*rect.height/2;
    for (const [dx,dy] of [[0,0],[20,0],[-20,0],[0,20],[0,-20],[32,20],[-32,-20]]) {
      if (host.pickPaintedDevice(cx+dx,cy+dy) === 'stair:'+id) return [cx+dx,cy+dy];
    }
    throw Error('No visible surface: '+id);
  }, id);
  await page.waitForFunction(()=>!window.__card._cameraTransition.target&&!window.__card._screenFitRequest
    && window.__card._plan3dHost?.viewport.painted?.camera);
  await page.waitForFunction(() => window.__card._plan3dHost?.presentation?.world.stairs?.length === 2, null, {timeout:9000});
  assert.equal(await page.evaluate(() => window.__card._plan3dHost.presentation.world.stairs.find(s => s.id === 'helix').catalog), false);
  assert.ok(await hit('helix'));
  await shot('fallback');
  release();
  await ready('f1');
  await shot('descent');
  // The uncut quarter is the room floor, not a clickable part of the flight.
  const landing = await page.evaluate(() => {
    const host = window.__card._plan3dHost, rect = host.canvas.getBoundingClientRect();
    const { camera } = host.viewport.painted;
    const { cx, cy, radius } = host.presentation.world.stairs.find(s => s.id === 'helix').volume.helix;
    const point = camera.position.clone().set(cx + .50 * radius, 0, cy - .50 * radius).project(camera);
    const x = rect.left + (point.x + 1) * rect.width / 2, y = rect.top + (1 - point.y) * rect.height / 2;
    return { x, y, pick: host.pickPaintedDevice(x, y) };
  });
  assert.notEqual(landing.pick, 'stair:helix');
  await page.mouse.click(landing.x, landing.y);
  assert.equal(await page.evaluate(() => window.__card._space), 'f1');
  const helix = await hit('helix');
  await page.mouse.click(...helix);
  await ready('f2');
  await shot('ascent');
  await page.touchscreen.tap(...await hit('flight'));
  await ready('f1');
  const [x,y] = await hit('flight');
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 65, y + 32, { steps: 4 });
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.__card._space), 'f1', 'drag must not navigate');
  await page.evaluate(async () => {
    await window.__hpTest.setServerConfig(cfg => {
      Object.assign(cfg.spaces.find(s => s.id === 'f1').stairs.find(s => s.id === 'flight'),
        { length: 1.5, width: 130 / 240, height_cm: 210, opening_cm: 60, railing:'both' });
    });
  });
  await page.waitForFunction(() => window.__card._plan3dHost?.presentation.world.stairs
    ?.some(s => s.id === 'flight' && s.volume.openingRatio != null));
  const covered = await page.evaluate(() => {
    const host = window.__card._plan3dHost, rect = host.canvas.getBoundingClientRect();
    const { camera } = host.viewport.painted;
    const { volume } = host.presentation.world.stairs.find(s => s.id === 'flight');
    const [a,b,c,d] = volume.footprint;
    const t = .72;
    const point = camera.position.clone().set(
      ((a[0]+d[0])*(1-t)+(b[0]+c[0])*t)/2, 0,
      ((a[1]+d[1])*(1-t)+(b[1]+c[1])*t)/2).project(camera);
    const pick = host.pickPaintedDevice(rect.left + (point.x+1)*rect.width/2, rect.top + (1-point.y)*rect.height/2);
    return { pick, steps:volume.steps, openingRatio:volume.openingRatio };
  });
  assert.equal(covered.steps,12);
  assert.ok(Math.abs(covered.openingRatio-1/6)<1e-8);
  assert.notEqual(covered.pick,'stair:flight','the closed part of the floor does not pick the hidden flight');
  await shot('1839-short-opening');
  assert.ok(loads > 0);
  console.log('PASS #1787: fallback, catalog, two-way visible WebGL stairs', loads);
} finally {
  await finish(browser);
}
