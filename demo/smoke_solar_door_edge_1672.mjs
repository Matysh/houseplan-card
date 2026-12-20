import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { rollup } from 'rollup';
import json from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { enforcePinnedBrowser, requirePinnedBrowser } from '../scripts/browser-attestation.mjs';
import { reportPageErrors, watchPage } from './serve.mjs';

const bundle = await rollup({
  input: {
    engine: 'node_modules/three/build/three.module.js',
    openings: 'test-build/iso-openings.js',
    viewport: 'test-build/plan-3d-viewport.js',
    world: 'test-build/plan-3d-world.js',
    neutral: 'demo/helpers/plan-3d-neutral-grain.mjs',
  },
  plugins: [nodeResolve(), json()],
});
let browser;
try {
  const { output } = await bundle.generate({ format: 'es', entryFileNames: '[name].js' });
  const modules = new Map(output.filter(entry => entry.type === 'chunk').map(entry => ['/' + entry.fileName, entry.code]));
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  if (requirePinnedBrowser('smoke_solar_door_edge_1672')) await enforcePinnedBrowser(browser, chromium);
  const page = watchPage(await browser.newPage({ deviceScaleFactor: 2 }));
  await page.route('http://solar-door.test/**', async route => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') {
      await route.fulfill({ contentType: 'text/html', body: '<!doctype html><style>body{margin:0}canvas{width:250px;height:250px}</style>' });
      return;
    }
    const javascript = modules.get(pathname);
    await route.fulfill(javascript ? { contentType: 'text/javascript', body: javascript } : { status: 404 });
  });
  await page.goto('http://solar-door.test/');
  const result = await page.evaluate(async diagnostic => {
    const T = await import('http://solar-door.test/engine.js');
    const { Plan3dWorld } = await import('http://solar-door.test/world.js');
    const { buildIsoOpeningBasis, projectIsoOpening, projectIsoOpeningStructure } = await import('http://solar-door.test/openings.js');
    const { Plan3dViewport } = await import('http://solar-door.test/viewport.js');
    const canvas = document.body.appendChild(document.createElement('canvas'));
    // Isolate solar banding from intentional plank seams and fibres.
    const { neutralGrain } = await import('http://solar-door.test/neutral.js');
    const plan = new Plan3dWorld(document, .005, undefined, neutralGrain);
    const context = canvas.getContext('2d');
    const ready = plan.scene.onBeforeRender;
    let paint, ignoreCasters = false;
    plan.scene.onBeforeRender = (...args) => {
      ready.apply(plan.scene, args);
      if (ignoreCasters) plan.light.shadows.uniforms.uHpShadowsReady.value = false;
    };
    const viewport = new Plan3dViewport(canvas, error => { throw error || Error('WebGL scene failed'); }, () => paint());
    // This frozen recipe was in the old 5 cm-cell scene. Project both the
    // geometry and the camera to the canonical scene; otherwise the current
    // light kernel covers 5 times the intended area of the same threshold.
    const scale=5;
    const s=value=>value*scale;
    const rect = (x0, x1, z0, z1) => [[[x0,z0],[x1,z0],[x1,z1],[x0,z1]].map(p=>p.map(s))];
    const door = buildIsoOpeningBasis({ id: 'door', sourceIndex: 0, type: 'door', x: 0, y: 0,
      length:s(90),angle:0,swingDepth:s(13),height_cm:210,topShift:s(20),flipH:false,flipV:false,
      face:{ox:0,oy:s(15),side:1,cm:30} },s(225));
    const input = {
      physical: { walls: [rect(-180,-45,-15,15), rect(45,180,-15,15)],
        floor: [rect(-500,300,-40,900)], wallHeight:s(225),openings:[door],
        openingSurfaces: projectIsoOpeningStructure(door, undefined, true).map(s => ({ ...s, id: door.id })) },
      display: { color:'#516676', opacity:1, wallFill:{ c:'#31343a', a:1 } },
      paper:'#202020',rooms:[],furniture:[],visualScale:scale,decorWidth:s(1000),decorHeight:s(1000),
    };
    const turn = 25 * Math.PI / 180;
    const shadows = plan.light.shadows.uniforms;
    const camera = new T.OrthographicCamera(s(-36),s(36),s(36),s(-36),s(1),s(700));
    const panels = projectIsoOpening(door, 0, undefined, true, true);
    function setup(angle, half) {
      const elevation = angle * Math.PI / 180;
      const zEdge = 13 + 8.1 * Math.cos(turn) / Math.tan(elevation);
      const edgeX = -Math.tan(turn)*(zEdge - 15);
      camera.left = camera.bottom = s(-half);
      camera.right = camera.top = s(half);
      camera.position.set(s(edgeX),s(300),s(zEdge));camera.up.set(0,0,-1);camera.lookAt(s(edgeX),0,s(zEdge));
      camera.updateProjectionMatrix();
      return { id:'sun:door',points:[[-45,15],[45,15]].map(p=>p.map(s)),height:0,radius:s(420),color:'#fff0cd',intensity:1,
        visible:[`M ${s(-420)} 0 H ${s(200)} V ${s(750)} H ${s(-420)} Z`],
        sun:{inward:[0,1],direction:[Math.sin(turn),Math.tan(elevation),-Math.cos(turn)],bottom:0,top:s(210)} };
    }
    async function frame(light, casters = true, leaf = panels) {
      ignoreCasters = !casters;
      if (casters && !shadows.uHpShadowsReady.value) plan.light.shadows.invalidate();
      plan.present({ ...input, panels: leaf, lights: light ? [light] : [] });
      await new Promise(resolve => { paint = resolve; viewport.present({ camera, scene:plan.scene }); });
      const { width, height } = canvas, { data } = context.getImageData(0,0,width,height);
      const scan = offset => Array.from({length:height}, (_, row) => data[(row * width + (width >> 1) + offset) * 4]);
      const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length;
      const rows = Array.from({length:112}, (_, dy) => {
        const row = Array.from({length:235}, (_, dx) => data[((220 + dy)*width + 75 + dx)*4]);
        const level = mean(row);
        return { level, deviation: Math.sqrt(mean(row.map(v => (v-level)**2))) };
      });
      const shoulder = rows.filter(row => row.level > 34 && row.level < 50);
      const center = scan(0);
      const penumbra = center.slice(210,330).flatMap((value, i) => value > 49 && value < 105
        ? [Math.abs(center[210+i+4] - 2*value + center[210+i-4])]
        : []);
      // Away from the rail, sample horizontally across the other edge of
      // the same spot. Smoothing along the rail must not sharpen that edge.
      const side = Array.from({length:35}, (_, i) => {
        const row = Array.from({length:200}, (_, dx) => data[((344 + 4*i)*width + 280 + dx)*4]);
        const mid = row.findIndex(value => value < 75);
        if (mid < 12 || mid > row.length - 14) return null;
        return Math.max(...row.slice(mid-12,mid+13).map((value, j) => Math.abs(row[mid-11+j] - value)));
      }).filter(value => value !== null);
      return { center, shoulder: shoulder.length ? mean(shoulder.map(row => row.deviation)) : null,
        bands: penumbra.length ? mean(penumbra) : null, sideGradient: side.length > 25 ? mean(side) : null,
        image: diagnostic ? canvas.toDataURL() : undefined };
    }
    try {
      const sun = setup(8,36);
      const dark = await frame(null);
      const noShadow = await frame(sun, false);
      const closed = await frame(sun);
      const open = await frame(sun, true, projectIsoOpening(door, 1, undefined, true, true));
      const noRoomMask = diagnostic ? await frame({...sun, visible:[]}) : undefined;
      const zoomed = await frame(setup(8,22));
      const rising = await frame(setup(15,22));
      const below = await frame(setup(19.9,22));
      const above = await frame(setup(20.1,22));
      const higher = await frame(setup(35,12));
      return { closed, noShadow, dark, open, noRoomMask, zoomed, rising, below, above, higher };
    } finally {
      viewport.dispose(); plan.dispose();
    }
  }, !!process.env.HP_1672_CAPTURE_DIR);
  if (process.env.HP_1672_CAPTURE_DIR) {
    const dir = process.env.HP_1672_CAPTURE_DIR;
    mkdirSync(dir, {recursive:true});
    for (const [name, sample] of Object.entries(result)) {
      if (!sample) continue;
      writeFileSync(join(dir, name + '.png'), Buffer.from(sample.image.split(',')[1], 'base64'));
      console.log(name, sample.shoulder, sample.bands, sample.sideGradient, JSON.stringify(sample.center.filter((_, i) => i % 4 === 0)));
    }
  }
  const [colDark, colClear, colClosed, colOpen] = ['dark','noShadow','closed','open'].map(key => result[key].center);
  const first = 60, last = 440;
  assert.ok(colClear[first] > colDark[first] + 8, 'sun aperture covers the floor at the lower probe');
  assert.ok(colClosed[first] <= colDark[first] + 2, 'closed door lower rail casts a physical shadow');
  assert.ok(colOpen[first] > colClosed[first] + 8, 'opening the door releases the central ray');
  assert.ok(colClosed[last] > colDark[last] + 8, 'sunlight reaches the floor beyond the rail');
  // The straight lower rail spans this crop. Score the stripe along the
  // rail and the abrupt brightness changes across its penumbra separately.
  for (const [label, sample] of [['8°',result.closed], ['8° zoomed',result.zoomed], ['15°',result.rising]]) {
    assert.ok(sample.shoulder !== null && sample.shoulder < .7, `${label}: jagged penumbra (${sample.shoulder})`);
    assert.ok(sample.bands !== null && sample.bands < 1.15, `${label}: brightness bands (${sample.bands})`);
  }
  const edge = colClosed.findIndex(v => v >= (colClear[first] + colDark[first]) / 2);
  assert.ok(Math.abs(edge - 268) <= 8, `the physical shadow edge must stay in place (${edge})`);
  assert.ok(result.closed.sideGradient !== null && result.closed.sideGradient < 20,
    `the side of the light must stay soft (${result.closed.sideGradient})`);
  assert.ok(result.below.shoulder !== null && result.below.shoulder < .7, 'the low-sun range stays aligned up to 20°');
  const railEdge = ({ center }) => center.findIndex((value, row) => row >= 220 && value >= (center[208] + center[440]) / 2);
  const [beforeSwitch, afterSwitch] = [result.below, result.above].map(railEdge);
  assert.ok(beforeSwitch > 220 && afterSwitch > 220 && Math.abs(beforeSwitch - afterSwitch) <= 4,
    `switching filters must keep the rail shadow in place (${beforeSwitch}, ${afterSwitch})`);
  assert.ok(result.higher.center[440] > result.higher.center[200] + 8, 'ordinary sun elevation still casts the rail shadow');
  assert.equal(await reportPageErrors(), false);
  console.log('OK: low sunlight has a smooth penumbra at both zooms, while the rail still casts a shadow');
} finally {
  await browser?.close();
  await bundle.close();
}
