/** #2130: compare real WebGL pixels on perpendicular cuts and painted sides. */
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
  const frames = await page.evaluate(async () => {
    const T = await import('/engine.js');
    const { Plan3dWorld } = await import('/world.js');
    const h = 140, half = 8, size = 400;
    const rect = (x, z, right, bottom) => [[x,z],[right,z],[right,bottom],[x,bottom],[x,z]];
    const world = new Plan3dWorld(document, .005);
    const render = new T.WebGLRenderer({ antialias: false });
    render.setSize(size, size, false);
    const room = rect(0,0,120,120);
    const segments = [
      { id: 'horizontal', a: [0,0], b: [120,0], half, full: h },
      { id: 'vertical', a: [0,0], b: [0,120], half, full: h },
    ];
    const parts = [
      { owners: ['horizontal'], ring: rect(half,-half,120,half) },
      { owners: ['vertical'], ring: rect(-half,half,half,120) },
      { owners: segments.map(w => w.id), ring: rect(-half,-half,half,half) },
    ];
    const physical = { walls: [[[
      [-half,-half],[120,-half],[120,half],[half,half],[half,120],[-half,120],[-half,-half],
    ]]], floor: [[room]], openings: [], openingSurfaces: [], wallHeight: h,
    cutaway: { cm: 1, full: h, hosts: {}, rooms: [room], segments, parts } };
    const prepare = async (cut, finishColor) => {
      const finish = { material: 'wood', variant: 'board', color: finishColor };
      world.present({
        physical, cameraCut: 'facade',
        display: { color: cut, opacity: 1, wallFill: { c: '#b52824', a: 1 } },
        architectureFinish: { scope: 'test', walls: segments.map(w => ({
          ...w, cm: 16 / (1000/240), finish: { left: finish, right: finish, start: finish, end: finish },
        })), images: [], columns: [], openings: [] },
        lights: [], paper: '#b5bcc4', rooms: [], panels: [], furniture: [], visualScale: 1,
        decorWidth: 1000, decorHeight: 1000,
      });
      await world.architectureFinishReady;
    };
    const cameraAt = (x,y,z) => {
      const camera = new T.OrthographicCamera(-135,135,135,-135,1,2000);
      camera.position.set(x,y,z); camera.lookAt(35,42,35); camera.updateMatrixWorld(true);
      return camera;
    };
    const views = [cameraAt(-370,285,240), cameraAt(240,285,-370)];
    const overhead = cameraAt(35,580,35);
    const sample = (camera, points) => {
      render.render(world.scene, camera);
      const gl = render.getContext();
      return points.map(([x,y,z]) => {
        const p = new T.Vector3(x,y,z).project(camera);
        const pixel = new Uint8Array(4);
        gl.readPixels(Math.floor((p.x+1)*size/2),Math.floor((p.y+1)*size/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return [...pixel.slice(0,3)];
      });
    };
    const frame = (i, time) => {
      const camera = views[i];
      world.cut.pose(camera,false,true,time);
      const swap = ([x,y,z]) => i === 0 ? [x,y,z] : [z,y,x];
      const cut = [-5,0,5].flatMap(x => [30,70,115].map(y => [x,y,half]));
      const values = sample(camera, [...cut, [65,h,0], [52,60,half], [66,60,half], [81,60,half]].map(swap));
      return { low: [...world.cut.walls.values()].filter(w => w.low).map(w => w.id),
        cut: values.slice(0,9), top: values[9], side: values.slice(10) };
    };
    try {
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
      return { initial, repeat, raised, raisedCorner, newCut, newSide };
    } finally { world.dispose(); render.dispose(); }
  });
  console.log(JSON.stringify(frames));
  const difference = (a,b) => Math.max(...a.map((v,i) => Math.abs(v-b[i])));
  assert.deepEqual(frames.initial.map(f => f.low), [['vertical'],['horizontal']]);
  assert.deepEqual(frames.raised, [140,140]);
  assert.ok(difference(frames.raisedCorner,frames.initial[0].top) > 30, 'raised wall has a normal finished face');
  for (const f of [...frames.initial, frames.repeat, frames.newCut, frames.newSide]) {
    assert.ok(f.cut.every(pixel => difference(pixel,f.top) <= 2), 'the full exposed end matches the plain upper section');
    assert.ok(f.side.every(pixel => difference(pixel,f.top) > 30), 'the adjacent wall keeps its side finish');
  }
  assert.ok(difference(frames.initial[0].top,frames.newCut.top) > 25, 'cut color changes in both planes');
  assert.deepEqual(frames.newCut.cut,frames.newSide.cut,'side finish change leaves the cut unchanged');
  assert.ok(difference(frames.newCut.side[0],frames.newSide.side[0]) > 25, 'the side finish change is visible');
  await finish(browser, 'PASS vertical cut surfaces use the section color');
} finally { await browser.close(); }
