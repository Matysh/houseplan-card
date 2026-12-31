/** #2130: compare real WebGL pixels on camera cuts and painted sides. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { rollup } from 'rollup';
import json from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { enforcePinnedBrowser, requirePinnedBrowser } from '../scripts/browser-attestation.mjs';
import { finish, watchPage } from './serve.mjs';

const bundle = await rollup({ input: {
  engine: 'node_modules/three/build/three.module.js',
  world: 'test-build/plan-3d-world.js',
}, plugins: [nodeResolve(), json()] });
const { output } = await bundle.generate({ format: 'es', entryFileNames: '[name].js' });
await bundle.close();
const modules = new Map(output.filter(entry => entry.type === 'chunk').map(entry => ['/' + entry.fileName, entry.code]));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  if (requirePinnedBrowser('cutaway section finish')) await enforcePinnedBrowser(browser, chromium);
  const page = watchPage(await browser.newPage());
  await page.route('http://cutaway-finish.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    const body = modules.get(path);
    return route.fulfill(body ? { contentType: 'text/javascript', body } : { status: 404 });
  });
  await page.goto('http://cutaway-finish.test/');
  const run = (angle, variant = 'corner', width) => page.evaluate(async ({ angle, variant, width }) => {
    const T = await import('/engine.js');
    const { Plan3dWorld } = await import('/world.js');
    const unitsPerCm = 1000 / 240;
    const h = 140, size = 400;
    const half = width ? width * unitsPerCm / 2 : 8;
    const length = width ? 400 * unitsPerCm : 120;
    const rect = (x, z, right, bottom) => [[x,z],[right,z],[right,bottom],[x,bottom],[x,z]];
    const world = new Plan3dWorld(document, .005);
    const render = new T.WebGLRenderer({ antialias: false });
    render.setSize(size, size, false);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const rotate = ([x,z]) => [x * cos - z * sin, x * sin + z * cos];
    const room = rect(0,0,length,length).map(rotate);
    const low = variant === 'low';
    const door = variant === 'door';
    const head = 100;
    const night = [.108,.161,.26];
    const segments = [
      { id: 'horizontal', a: [0,0], b: [length,0], half, full: low ? 120 : h },
      { id: 'vertical', a: [0,0], b: [0,length], half, full: low ? 90 : h },
    ].map(w => ({ ...w, a: rotate(w.a), b: rotate(w.b) }));
    const parts = [
      ...(door ? [
        { owners: ['horizontal'], ring: rect(half,-half,46,half) },
        { owners: ['horizontal'], ring: rect(74,-half,length,half) },
      ] : [{ owners: ['horizontal'], ring: rect(half,-half,length,half) }]),
      { owners: ['vertical'], ring: rect(-half,half,half,length) },
      { owners: segments.map(w => w.id), ring: rect(-half,-half,half,half) },
    ].map(part => ({ ...part, ring: part.ring.map(rotate) }));
    const opening = {
      id: 'door', type: 'door', wallHeight: h, apertureTop: head, windowProfile: null,
      axis: { center: rotate([60,0]), tangent: rotate([1,0]), start: rotate([46,0]), end: rotate([74,0]) },
      face: { depth: half * 2, selectedStart: rotate([46,-half]), selectedEnd: rotate([74,-half]),
        oppositeStart: rotate([46,half]), oppositeEnd: rotate([74,half]) },
      reveals: [], leaves: [],
    };
    const outline = [[[
      [-half,-half],[length,-half],[length,half],[half,half],[half,length],[-half,length],[-half,-half],
    ].map(rotate)]];
    const physical = { walls: outline, floor: [[room]], openings: door ? [opening] : [],
      openingSurfaces: [], wallHeight: h,
      cutaway: { cm: 1, full: h, hosts: door ? { door: 'horizontal' } : {}, rooms: [room], segments, parts },
      ...(low && { wallHeightFootprints: [
        { height: 90, geometry: outline },
        { height: 120, geometry: [[rect(-half,-half,120,half).map(rotate)]] },
      ] }),
    };
    const prepare = async (cut, finishColor, topColors) => {
      const finish = { material: 'wood', variant: 'board', color: finishColor };
      world.present({
        physical, cameraCut: 'facade',
        display: { color: cut, opacity: 1, wallFill: { c: '#b52824', a: 1 } },
        architectureFinish: { scope: 'test', walls: segments.map((w, index) => ({
          ...w, cm: 2 * half / unitsPerCm, ...(low && { height_cm: w.full / unitsPerCm }), finish: {
            left: finish, right: finish, start: finish, end: finish,
            ...(topColors?.[index] && { top: { material: 'paint', color: topColors[index] } }),
          },
        })), images: [], columns: [], openings: [] },
        lights: [], paper: '#b5bcc4', rooms: [], panels: [], furniture: [], visualScale: 1,
        decorWidth: 1000, decorHeight: 1000,
      });
      await world.architectureFinishReady;
    };
    const cameraAt = (x,y,z) => {
      const camera = new T.OrthographicCamera(-135,135,135,-135,1,2000);
      const [cx,cz] = rotate([x,z]), [aimX,aimZ] = rotate([35,35]);
      camera.position.set(cx,y,cz); camera.lookAt(aimX,42,aimZ); camera.updateMatrixWorld(true);
      return camera;
    };
    const views = [cameraAt(-370,285,240), cameraAt(240,285,-370)];
    const overhead = cameraAt(35,580,35);
    const sample = (camera, points) => {
      render.render(world.scene, camera);
      const gl = render.getContext();
      return points.map(([x,y,z]) => {
        const [px,pz] = rotate([x,z]);
        const p = new T.Vector3(px,y,pz).project(camera);
        const pixel = new Uint8Array(4);
        gl.readPixels(Math.floor((p.x+1)*size/2),Math.floor((p.y+1)*size/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return [...pixel.slice(0,3)];
      });
    };
    const frame = (i, time) => {
      const camera = views[i];
      world.cut.pose(camera,false,true,time);
      const swap = ([x,y,z]) => i === 0 ? [x,y,z] : [z,y,x];
      const standingHeight = segments[i].full;
      const across = width ? [-.65,-.35,.65].map(fraction => fraction * half) : [-5,-3,5];
      const cut = across.flatMap(x => (low ? [30,60,78] : [30,70,115]).map(y => [x,y,half]));
      const tops = across.map(x => [x,standingHeight,half-1]);
      const sides = [13,26,52,66,81,105].flatMap(x => [25,60,110].map(y => [x,y,half]));
      const values = sample(camera, [...cut, ...tops, [94,standingHeight,0], ...sides].map(swap));
      return { low: [...world.cut.walls.values()].filter(w => w.low).map(w => w.id),
        cut: values.slice(0,9), top: values.slice(9,12), wallTop: values[12], side: values.slice(13) };
    };
    try {
      if (width) {
        await prepare('#93cee1', '#34658e', ['#f040a0']);
        return frame(0,0);
      }
      if (variant !== 'corner') {
        await prepare('#93cee1', '#34658e', ['#f040a0', '#64e851']);
        const paintedDay = frame(0,0);
        world.presentLights([],night);
        const paintedNight = frame(0,300);
        const authoredSide = low && sample(views[0], [[0,107,half]])[0];
        await prepare('#93cee1', '#34658e');
        const plainDay = frame(0,600);
        world.presentLights([],night);
        const plainNight = frame(0,900);
        return { paintedDay, paintedNight, authoredSide, plainDay, plainNight,
          bands: world.cut.bands.map(({ bottom, top }) => [bottom,top]) };
      }
      await prepare('#c8c0b2', '#58301f');
      const initial = [frame(0,0), frame(1,300)];
      world.cut.pose(overhead,false,true,600);
      const raised = [...world.cut.walls.values()].map(w => w.current);
      const raisedCorner = sample(views[0], [[-half,65,56]])[0];
      const repeat = frame(0,900);
      await prepare('#93cee1', '#58301f');
      const newCut = frame(0,1200);
      await prepare('#93cee1', '#34658e');
      const newSide = frame(0,1500);
      await prepare('#93cee1', '#34658e', ['#f040a0', '#64e851']);
      const paintedTop = [frame(0,1800), frame(1,2100)];
      await prepare('#93cee1', '#34658e', ['#f040a0', '#f7be30']);
      const editedTop = frame(0,2400);
      return { initial, repeat, raised, raisedCorner, newCut, newSide, paintedTop, editedTop };
    } finally { world.dispose(); render.dispose(); }
  }, { angle, variant, width });
  const difference = (a,b) => Math.max(...a.map((v,i) => Math.abs(v-b[i])));
  for (const angle of [0, Math.PI / 6]) {
    const frames = await run(angle);
    const { initial, repeat, raised, raisedCorner, newCut, newSide, paintedTop, editedTop } = frames;
    assert.deepEqual(initial.map(f => f.low), [['vertical'],['horizontal']]);
    assert.deepEqual(raised, [140,140]);
    assert.ok(difference(raisedCorner,initial[0].top[1]) > 30, 'raised wall has a normal finished face');
    for (const f of [...initial, repeat, newCut, newSide, ...paintedTop, editedTop]) {
      assert.ok(f.cut.every((pixel,i) => difference(pixel,f.top[Math.floor(i/3)]) <= 2),
        'the full exposed end matches its own upper section: ' + JSON.stringify({ angle, ...f }));
      assert.ok(f.side.every(pixel => f.top.every(color => difference(pixel,color) > 30)),
        'the adjoining ordinary side keeps its side finish: ' + JSON.stringify({ angle, ...f }));
    }
    assert.ok(difference(initial[0].top[1],newCut.top[1]) > 25, 'cut color changes in both planes');
    assert.deepEqual(newCut.cut,newSide.cut,'side finish change leaves the cut unchanged');
    assert.ok(difference(newCut.side[3],newSide.side[3]) > 25, 'the side finish change is visible');
    assert.deepEqual(paintedTop.map(f => f.wallTop), [[240,64,160],[100,232,81]], 'each standing wall has its own cap finish');
    assert.ok(paintedTop.every((f,i) => difference(f.cut[0],initial[i].cut[0]) > 25), 'paint replaces the default cut color in both views');
    assert.ok(paintedTop[0].cut.some((pixel,i) => difference(pixel,editedTop.cut[i]) > 30), 'editing the finish updates its part of the cut');
    assert.deepEqual(paintedTop[0].side,editedTop.side,'top finish change leaves the ordinary side unchanged');
  }
  for (const variant of ['door', 'low']) {
    const { paintedDay, paintedNight, authoredSide, plainDay, plainNight, bands } = await run(0, variant);
    if (variant === 'door') assert.ok(bands.some(([bottom,top]) => bottom === 100 && top === 140), 'standing wall has a door lintel');
    for (const f of [paintedDay, paintedNight, plainDay, plainNight]) {
      assert.deepEqual(f.low, ['vertical']);
      assert.ok(f.cut.every((pixel,i) => difference(pixel,f.top[Math.floor(i/3)]) <= 2),
        'the complete end inherits its cap across height and light changes: ' + JSON.stringify({ variant, ...f }));
    }
    assert.ok(difference(paintedDay.top[0],paintedNight.top[0]) > 25, 'painted cap responds to night lighting');
    if (variant === 'low') {
      assert.ok(difference(plainDay.top[0],plainNight.top[0]) > 25, 'unpainted low cap responds to night lighting');
      assert.ok(paintedNight.top.every(color => difference(authoredSide,color) > 25), 'authored step above the cut keeps its side finish');
    } else assert.deepEqual(plainDay.top,plainNight.top,'plain full-height section remains unlit');
  }
  for (const [angle,width] of [[0,20], [Math.atan2(3,4),10]]) {
    const f = await run(angle, 'precision', width);
    assert.deepEqual(f.low,['vertical']);
    assert.ok(f.top.some(pixel => difference(pixel,[240,64,160]) <= 2), 'standing wall has a painted top near the cut');
    assert.ok(f.cut.every((pixel,i) => difference(pixel,f.top[Math.floor(i/3)]) <= 2),
      'unevenly rounded coordinates preserve the cap color across the full width: ' + JSON.stringify({ angle, width, ...f }));
  }
  await finish(browser, 'PASS vertical cut surfaces use the section color');
} finally { await browser.close(); }
