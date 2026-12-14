/** #1808: one world unit per pixel, sample the actual receiver shaders in WebGL. */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { rollup } from 'rollup';
import json from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { enforcePinnedBrowser, requirePinnedBrowser } from '../scripts/browser-attestation.mjs';
import { finish, watchPage } from './serve.mjs';

const bundle = await rollup({ input: {
  three: 'node_modules/three/build/three.module.js',
  light: 'test-build/plan-3d-light-field.js',
}, plugins: [nodeResolve(), json()] });
const { output } = await bundle.generate({ format: 'es', entryFileNames: '[name].js' });
await bundle.close();
const modules = new Map(output.map(entry => ['/' + entry.fileName, entry.code]));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  if (requirePinnedBrowser('spatial light receivers')) await enforcePinnedBrowser(browser, chromium);
  const page = watchPage(await browser.newPage());
  await page.route('http://emission.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill(path === '/' ? { contentType: 'text/html', body: '<!doctype html>' }
      : { contentType: 'text/javascript', body: modules.get(path) });
  });
  await page.goto('http://emission.test/');
  const e = await page.evaluate(async () => {
    const T = await import('/three.js');
    const { Plan3dLightField } = await import('/light.js');
    const renderer = new T.WebGLRenderer({ antialias: false });
    renderer.setSize(201, 201);
    const field = new Plan3dLightField(document, .005);
    field.setUnitsPerCm(1);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-100.5, 100.5, 100.5, -100.5, 1, 500);
    camera.position.y = 200;
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    const base = { color: '#404040' };
    const receiver = new T.Mesh(new T.PlaneGeometry(200, 200), field.material(base));
    // Match the exact y=0 floor coordinates emitted by the plan mesh.
    // Rotating the object instead leaves a tiny nonzero y away from z=0.
    receiver.geometry.rotateX(-Math.PI / 2);
    const vertices = receiver.geometry.attributes.position;
    for (let i = 0; i < vertices.count; i++) vertices.setY(i, 0);
    scene.add(receiver);
    const lamp = { id: 'one', points: [[0,0]], height: 30, radius: 50, color: '#ff0000',
      intensity: .6, visible: ['M -100 -100 H 100 V 100 H -100 Z'] };
    const gl = renderer.getContext();
    function frame(source, probes, openings, lighting = field) {
      lighting.set(source ? [source] : [], openings);
      lighting.shadows.prepare(renderer);
      renderer.render(scene, camera);
      return probes.map(([x, y = 0]) => {
        const color = new Uint8Array(4);
        gl.readPixels(100+x, 100+y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, color);
        return color[0];
      });
    }
    const floor = [null, 0, 30, 40, 50, 60].map(h => frame(h === null ? null : { ...lamp, height: h },
      [[0], [29], [31], [39], [41], [49], [51]]));
    // A long edge can intersect the light volume even with both ends
    // outside. A distant edge first must not shift the packed rows.
    const barriers = frame({ ...lamp, lowWalls: [
      { a:[90,-80], b:[90,80], height:60 }, { a:[10,-80], b:[10,80], height:60 },
    ] }, [[-20],[20]]);
    const program = () => renderer.properties.get(receiver.material).currentProgram.program;
    const pointProgram = program();
    const strip = { ...lamp, ribbon: true, height: 12, radius: 20, points: [[-60,0], [5,0], [5,-60]] };
    const line = frame(strip, [[-60], [-30], [5,55], [5,75], [5,77], [-35,35]]);
    const extendedProgram = program();
    const pointAgain = frame(lamp, [[0], [29], [31], [39], [41], [49], [51]]);
    const retained = pointProgram !== extendedProgram && program() === extendedProgram;
    const autoLine = frame({ ...strip, automaticRibbon: true }, [[-60], [-30], [5,55], [5,75], [5,77], [-35,35]]);
    // A tall strip has a valid horizontal route through a short doorway,
    // but its ray to the far floor hits the solid head above that doorway.
    const axis = { center: [0,0], tangent: [1,0], start: [-30,0], end: [30,0] };
    const face = { depth: 2, selectedStart: [-30,1], selectedEnd: [30,1],
      oppositeStart: [-30,-1], oppositeEnd: [30,-1] };
    const openings = [{ sections: [{ axis, face, apertureTop: 10, wallHeight: 40 }] }];
    const portal = [8,30].map(height => frame({ ...strip, points: [[-20,10],[20,10]], height,
      radius: 65, automaticRibbon: true }, [[0,20],[0,-20]], openings));
    // A flush strip enters the solid head at t=0 only on the far side.
    const flush = [1,-1].map(side => [8,30].map(height => frame({ ...strip,
      points: [[-20,side],[20,side]], height, radius: 65 }, [[0,20*side],[0,-20*side]], openings)));
    const single = { type: 'window', axis, face, apertureTop: 24, wallHeight: 40,
      windowProfile: { frameBottom: 10 } };
    const throughWindow = (height, basis) => frame({ ...strip, points: [[-20,1],[20,1]],
      height, radius: 65 }, [[0,20],[0,-20]], [basis]);
    const windowRays = [8,18,30].map(height => throughWindow(height, single));
    const belowSill = throughWindow(8, { ...single, hiddenByCut: true, wallHeight: 8, apertureTop: 8 });
    const sillField = new Plan3dLightField(document, .005);
    sillField.setUnitsPerCm(1);
    const previousMaterial = receiver.material;
    receiver.material = sillField.material(base);
    const floorWindow = frame({ ...lamp, height: 0, points: [[0,12]] }, [[0,20],[0,-20]], [single], sillField);
    receiver.material = previousMaterial;
    sillField.dispose();
    const shortAuto = frame({ ...strip, height: 140, radius: 30, automaticRibbon: true }, [[0]], []);
    const wide = { center: [0,12,0], halfU: [50,0,0], halfV: [0,0,12] };
    const panel = { ...lamp, points: [], height: 90, radius: 20, surfaces: [wide] };
    const probes = [[0], [49], [65], [67], [0,27], [0,29], [0,49]];
    const horizontal = frame(panel, probes);
    const duplicate = frame({ ...panel, surfaces: [wide, wide] }, probes);
    const rotated = frame({ ...panel, surfaces: [{ ...wide, halfU: [0,0,50], halfV: [-12,0,0] }] }, probes);
    const moved = frame({ ...panel, surfaces: [{ ...wide, center: [0,12,50] }] }, [[0], [0,-50]]);
    const part = x => ({ center: [x,12,0], halfU: [0,0,0], halfV: [0,0,0] });
    const pair = { ...panel, surfaces: [part(-40), part(40)] };
    const shades = frame(pair, [[-40], [0], [40]]);
    // A real depth caster between the second shade and the probe. Wrong
    // cube selection would see a clear path from the first shade.
    const group = new T.Group();
    const blocker = new T.Mesh(new T.BoxGeometry(3, 32, 30), new T.MeshBasicMaterial());
    blocker.position.set(45, 16, 0);
    group.add(blocker);
    field.shadows.setGeometry([group]);
    const shadow = frame(pair, [[-30], [50]]);
    // No analytical wall edges here. At and near zero elevation the physical
    // filter alone must see the box on one side and open floor on the other.
    const atHorizon = () => [0,.1].map(height => frame({ ...lamp, height, points: [[35,0]] }, [[20],[50]]));
    const horizon = atHorizon();
    const versions = () => [field.masks.version, field.wallMasks.version, field.shadows.uniforms.uHpShadowData.value.version];
    frame(pair, [[-30]]);
    const before = versions(), geometry = field.shadows.scene.children[0];
    const recolored = frame({ ...pair, color: '#0000ff', intensity: .3 }, [[-30]]);
    const reused = geometry === field.shadows.scene.children[0] && JSON.stringify(before) === JSON.stringify(versions());
    field.shadows.setGeometry([]);
    const clearHorizon = atHorizon();
    receiver.position.y = 20;
    const heights = [null, 32, 47, 70];
    const top = () => heights.map(h => frame(h === null ? null : { ...lamp, height: h }, [[0], [15]])[0]);
    const furniture = top();
    receiver.geometry.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(12).fill(1), 3));
    receiver.material = field.modelMaterial(new T.MeshStandardMaterial({ color: '#808080' }));
    const model = top();
    receiver.position.set(0, 50, 0);
    receiver.rotation.x = Math.PI / 2;
    receiver.material = field.material(base, true);
    camera.position.set(0, 50, 200);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 50, 0);
    const wall = [null, 20, 80].map(h => frame(h === null ? null : { ...lamp, points: [[0,15]], height: h },
      [[0,-30], [0,30]]));
    field.dispose();
    renderer.dispose();
    return { barriers, flush, floorWindow, windowRays, belowSill, horizon, clearHorizon, floor, pointAgain, retained, line, autoLine, portal, shortAuto, horizontal, duplicate, rotated, moved, shades, shadow, reused, recolored, furniture, model, wall };
  });
  console.log(JSON.stringify(e));
  const [off, low, middle, high, limit, above] = e.floor;
  assert.ok(low[0] > middle[0] && middle[0] > high[0] && high[0] > off[0]);
  for (const [row, index] of [[low,5],[middle,3],[high,1]]) {
    assert.ok(row[index] > off[index] && row[index+1] === off[index+1], 'inside/outside sqrt(R²-h²) at ±1');
  }
  assert.ok(e.retained, 'compile extended emitters once on first use and retain the program');
  assert.deepEqual(e.pointAgain, middle, 'a point lamp looks identical after toggling the strip off');
  assert.deepEqual(limit, off);
  assert.deepEqual(above, off);
  const dark = off[0];
  assert.ok(e.barriers[0] > dark && e.barriers[1] === dark, 'long edge still blocks the ray');
  assert.ok(e.line[0] > dark && e.line[0] === e.line[1] && e.line[1] === e.line[2]);
  assert.ok(e.line[3] > dark && e.line[4] === dark && e.line[5] === dark);
  assert.deepEqual(e.autoLine, e.line);
  for (const [lowStrip, highStrip] of e.flush) {
    assert.ok(lowStrip.every(value => value > dark));
    assert.ok(highStrip[0] === dark && highStrip[1] > dark);
  }
  assert.ok(e.windowRays.every(row => row[1] > dark));
  assert.deepEqual(e.windowRays.map(row => row[0] > dark), [false,true,false]);
  assert.ok(e.floorWindow[0] === dark && e.floorWindow[1] > dark);
  assert.ok(e.belowSill[0] === dark && e.belowSill[1] > dark);
  for (const [i, clear] of e.clearHorizon.entries()) {
    assert.ok(clear.every(value => value > dark));
    assert.deepEqual(e.horizon[i], [clear[0], dark]);
  }
  assert.deepEqual(e.shortAuto, [dark]);
  assert.ok(e.portal[0][0] > dark && e.portal[1][0] === dark && e.portal[1][1] > dark);
  const [center, edge, inside, outside, end, beyond, side] = e.horizontal;
  assert.ok(center > dark && center === edge && inside > dark && end > dark);
  assert.deepEqual([outside,beyond,side], [dark,dark,dark]);
  assert.deepEqual(e.duplicate, e.horizontal, 'two coincident shades do not double the energy');
  assert.equal(e.rotated[1], dark);
  assert.equal(e.rotated[6], center);
  assert.deepEqual(e.moved, [dark,center]);
  assert.deepEqual(e.shades, [center,dark,center], 'the mount and the gap are not emitters');
  assert.ok(e.shadow[0] > dark && e.shadow[1] === dark);
  assert.ok(e.reused && e.recolored[0] < e.shadow[0], 'recolouring reuses transport and physical depth');
  for (const [unlit, near, far, boundary] of [e.furniture, e.model]) {
    assert.ok(near > far && far > unlit && boundary === unlit);
  }
  const [base, lower, upper] = e.wall;
  assert.ok(lower[0] > base[0] && upper[1] > base[1]);
  assert.deepEqual([upper[0], lower[1]], base);
} finally {
  await finish(browser);
}
