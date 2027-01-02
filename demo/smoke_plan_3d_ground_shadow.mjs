/** #2166: real WebGL pixels of the shadows that tie the house to its background. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { rollup } from 'rollup';
import json from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { finish, watchPage } from './serve.mjs';
import { RENDER_UNITS_PER_CM } from '../test-build/physical-coordinates.js';

const bundle = await rollup({ input: {
  engine: 'node_modules/three/build/three.module.js',
  world: 'test-build/plan-3d-world.js',
}, plugins: [nodeResolve(), json()] });
const { output } = await bundle.generate({ format: 'es', entryFileNames: '[name].js' });
await bundle.close();
const modules = new Map(output.filter(entry => entry.type === 'chunk').map(entry => ['/' + entry.fileName, entry.code]));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const run = async nativeBlur => {
    const page = watchPage(await browser.newPage());
    await page.route('http://ground-shadow.test/**', route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
      const body = modules.get(path);
      return route.fulfill(body ? { contentType: 'text/javascript', body } : { status: 404 });
    });
    // WebKit has no canvas filter. Removing it here exercises the same branch.
    if (!nativeBlur) await page.addInitScript(() => { delete CanvasRenderingContext2D.prototype.filter; });
    await page.goto('http://ground-shadow.test/');
    const evidence = await page.evaluate(async cm => {
      const T = await import('/engine.js'), { Plan3dWorld } = await import('/world.js');
      const size = 600, span = 1400 * cm;
      const renderer = new T.WebGLRenderer({ antialias: false });
      renderer.setSize(size, size, false);
      renderer.setClearColor(0xffffff, 1);
      // Straight down, so a plan point maps to one pixel. Centimetres from the plan origin.
      const camera = new T.OrthographicCamera(-span / 2, span / 2, span / 2, -span / 2, 1, 9000);
      camera.up.set(0, 0, -1); camera.position.set(0, 4000, 0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
      const rect = (x, y, r, b) => [[x, y], [r, y], [r, b], [x, b], [x, y]].map(([a, c]) => [a * cm, c * cm]);
      const physical = { floor: [[rect(-200, -200, 200, 200)]], openings: [], openingSurfaces: [], wallHeight: 250 * cm,
        walls: [[rect(-200, -200, 200, 200), rect(-180, -180, 180, 180)]] };
      const scene = new T.Group(), box = new T.Mesh(new T.BoxGeometry(1, 1, 1));
      box.position.set(.5, .5, .5); scene.add(box);
      const mask = document.createElement('canvas'); mask.width = mask.height = 64;
      mask.getContext('2d').fillRect(0, 0, 64, 64);
      const asset = { scene, size: [1, 1, 1], min: [0, 0, 0], shadowMask: mask, contactMask: mask, record: { asset_id: 'car' } };
      const side = 1000 * cm, car = (x, y, more = {}) => ({ id: 'car', asset_id: 'car', x: (x - 50) * cm / side, y: (y - 50) * cm / side,
        w: 100 * cm / side, h: 100 * cm / side, height_cm: 100, elevation_cm: 0, ...more });
      // Azimuth east: the shadow falls to the left.
      const sun = { direction: [1, 0], elevation: 45, power: .9, haze: .05 };
      const base = { physical, display: { color: '#888888', opacity: 1, wallFill: { c: '#555555', a: 1 } }, paper: '#aaaaaa',
        rooms: [], panels: [], furniture: [], lights: [], visualScale: 1, decorWidth: side, decorHeight: side };
      const world = new Plan3dWorld(document, .005);
      let disposed = 0;
      const show = async input => {
        const before = world.groundTexture;
        before?.addEventListener('dispose', () => { disposed++; });
        world.present({ ...base, ...input });
        await world.backdropReady;
        renderer.render(world.scene, camera);
        const gl = renderer.getContext(), pixels = new Uint8Array(size * size * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        const at = (x, y) => pixels[((size - 1 - Math.round((y * cm / span + .5) * size)) * size + Math.round((x * cm / span + .5) * size)) * 4 + 1];
        return { at, reused: world.groundTexture === before };
      };
      const probe = ({ at }) => ({ cast: at(-300, 0), opposite: at(300, 0), edge: at(206, 0), far: at(0, 600),
        inside: at(0, 0), carCast: at(-60, 400), car: at(58, 400) });
      const shapes = { modelShapes: [car(0, 400)], modelAssets: new Map([['car', asset]]) };
      const plain = probe(await show(shapes));
      const night = probe(await show({ ...shapes, exterior: {} }));
      const day = probe(await show({ ...shapes, exterior: { sun } }));
      camera.position.x += 3; camera.updateMatrixWorld(true);
      const moved = (await show({ ...shapes, exterior: { sun: { ...sun, direction: [1, 0] } } })).reused;
      camera.position.x -= 3; camera.updateMatrixWorld(true);
      const turned = probe(await show({ ...shapes, exterior: { sun: { ...sun, direction: [-1, 0] } } }));
      const again = probe(await show({ ...shapes, exterior: {} }));
      const contrast = probe(await show({ ...shapes, exterior: { sun }, contrastColors: { paper: '#aaaaaa', ink: '#000000' } }));
      const gone = probe(await show({ exterior: { sun } }));
      const low = await show({ exterior: {}, modelShapes: [car(0, 400, { elevation_cm: 200 })], modelAssets: shapes.modelAssets });
      const lifted = low.at(58, 400);
      // A fence 280 cm towards the sun, apart from the floor. Its shadow starts at its foot.
      const fence = { ...physical, walls: [...physical.walls, [rect(480, -300, 490, 300)]] };
      const apart = await show({ physical: fence, exterior: { sun } });
      const fenced = [470, 440, 400].map(x => apart.at(x, 0)), behind = [500, 510, 520, 530, 540, 550, 560].map(x => apart.at(x, 0));
      const sheet = document.createElement('canvas'); sheet.width = sheet.height = 8;
      const paint = sheet.getContext('2d'); paint.fillStyle = '#80c080'; paint.fillRect(0, 0, 8, 8);
      const backdrop = { url: sheet.toDataURL(), x: -500 * cm, y: -500 * cm, w: 1000 * cm, h: 1000 * cm, angle: 0, opacity: 1 };
      const image = probe(await show({ ...shapes, backdrop })), imageDay = probe(await show({ ...shapes, backdrop, exterior: { sun } }));
      const heavy = new T.Mesh(new T.PlaneGeometry(1, 1, 500, 500)); heavy.position.set(.5, .5, 0); scene.add(heavy);
      // Diagnostic only: the mask of a house next to a model of 500 000 triangles.
      const paintMask = world.groundShadow; let heavyMs = 0;
      world.groundShadow = function (...args) {
        const started = performance.now(); paintMask.apply(this, args); heavyMs = Math.round(performance.now() - started);
      };
      await show({ ...shapes, modelAssetRevision: 2, exterior: { sun } });
      const oneMs = heavyMs;
      // Diagnostic only: twelve light models around a large plot.
      heavy.removeFromParent();
      const many = Array.from({ length: 12 }, (_, i) => car(-1500 + i * 270, 400 + i % 3 * 400));
      await show({ ...shapes, modelShapes: many, modelAssetRevision: 3, exterior: { sun } });
      const manyMs = heavyMs;
      world.dispose(); renderer.dispose();
      return { plain, night, day, moved, turned, again, contrast, gone, lifted, image, imageDay, disposed, fenced, behind, heavyMs: oneMs, manyMs };
    }, RENDER_UNITS_PER_CM);
    await page.close();
    return evidence;
  };
  for (const native of [true, false]) {
    const e = await run(native);
    console.log(native ? 'canvas filter' : 'own blur', JSON.stringify(e));
    const { plain, night, day, turned, image, imageDay } = e;
    assert.equal(plain.cast, 255);
    assert.ok(night.edge < plain.edge - 25, 'the contact shadow darkens the foundation');
    assert.ok(night.car < 235, 'a model outdoors touches the ground');
    assert.ok(night.cast > 250 && night.opposite > 250, 'no directional shadow without the sun');
    assert.ok(day.cast < 200 && day.opposite > 245, 'the house shadow falls away from the sun');
    assert.ok(day.carCast < night.carCast - 20, 'the model has its own directional shadow');
    assert.ok(turned.opposite < 200 && turned.cast > 245, 'the shadow follows the sun');
    assert.ok(day.far > 250, 'the background stays clean');
    for (const other of [night, day, turned]) assert.equal(other.inside, plain.inside, 'the floor keeps its colour');
    assert.equal(e.moved, true, 'camera motion and an equal sun reuse the mask');
    assert.deepEqual(e.again, night, 'night after day leaves nothing behind');
    assert.deepEqual({ ...e.contrast, inside: 0 }, { ...plain, inside: 0 }, 'contrast colours keep the former base');
    assert.ok(e.gone.car > 250, 'a removed model takes its shadow along');
    assert.ok(e.lifted > 250, 'a model high above the ground has no contact');
    assert.ok(imageDay.cast < image.cast - 40 && imageDay.edge < image.edge - 25, 'the shadow lies over a plan image');
    assert.ok(Math.abs(imageDay.inside - image.inside) <= 1, 'the image indoors is not darkened');
    assert.ok(e.fenced.every(value => value < 215), 'a fence apart from the house is shaded from its foot');
    e.behind.reduce((a, b) => (assert.ok(Math.abs(a - b) < 40, 'its penumbra has no hard edge'), b));
    assert.ok(e.disposed >= 8, 'replaced masks are released');
  }
  await finish(browser, 'PASS ground shadow');
} finally { await browser.close(); }
