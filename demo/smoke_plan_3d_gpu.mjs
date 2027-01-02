import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { rollup } from 'rollup';
import json from '@rollup/plugin-json';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import { enforcePinnedBrowser, requirePinnedBrowser } from '../scripts/browser-attestation.mjs';
import { reportPageErrors, watchPage } from './serve.mjs';
import { blendGlbFixture } from './helpers/model-glb-fixture.mjs';

const bundle = await rollup({
  input: {
    engine: 'node_modules/three/build/three.module.js',
    gltf: 'node_modules/three/examples/jsm/loaders/GLTFLoader.js',
    assets: 'test-build/model-assets.js',
    viewport: 'test-build/plan-3d-viewport.js',
    world: 'test-build/plan-3d-world.js',
    neutral: 'demo/helpers/plan-3d-neutral-grain.mjs',
    openings: 'test-build/iso-openings.js',
    solar: 'test-build/iso-sun.js',
    transparency: 'test-build/plan-3d-transparency.js',
    volumes: 'test-build/furniture-volume-runtime.js',
    motion: 'test-build/plan-3d-light-motion.js',
    host: 'test-build/plan-3d-host.js',
  },
  plugins: [nodeResolve(), json()],
});

let browser;
try {
  const { output } = await bundle.generate({ format: 'es', entryFileNames: '[name].js' });
  const modules = new Map(output.filter(entry => entry.type === 'chunk').map(entry => ['/' + entry.fileName, entry.code]));
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  if (requirePinnedBrowser()) await enforcePinnedBrowser(browser, chromium);
  const page = watchPage(await browser.newPage());
  const errors = [], warnings = [];
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
    if (message.type() === 'warning') warnings.push(message.text());
  });
  const serveModules = async page => {
    await page.route('http://plan-3d.test/**', async route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === '/') {
        await route.fulfill({ contentType: 'text/html', body: '<!doctype html><style>canvas{width:200px;height:200px}</style>' });
        return;
      }
      const javascript = modules.get(pathname);
      await route.fulfill(javascript ? { contentType: 'text/javascript', body: javascript } : { status: 404 });
    });
    await page.goto('http://plan-3d.test/');
  };
  await serveModules(page);
  const { bytes, row } = blendGlbFixture();
  const evidence = await page.evaluate(async ({ blendBytes, row }) => {
    const T = await import('http://plan-3d.test/engine.js');
    const { Plan3dViewport } = await import('http://plan-3d.test/viewport.js');
    const { Plan3dWorld } = await import('http://plan-3d.test/world.js');
    const { buildIsoOpeningBasis, projectIsoOpeningStructure } = await import('http://plan-3d.test/openings.js');
    const { Plan3dTransparency } = await import('http://plan-3d.test/transparency.js');
    const { Plan3dLightMotion } = await import('http://plan-3d.test/motion.js');
    const { Plan3dHost } = await import('http://plan-3d.test/host.js');
    const getContext = HTMLCanvasElement.prototype.getContext;
    let contexts = 0;
    let gpu;
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      const context = getContext.call(this, kind, ...options);
      if (context && kind === 'webgl2') {
        contexts++;
        gpu = context;
      }
      return context;
    };

    const cards = Array.from({ length: 6 }, (_, index) => {
      let failures = 0;
      let paint;
      const canvas = document.createElement('canvas');
      document.body.append(canvas);
      const viewport = new Plan3dViewport(canvas, () => failures++, () => paint());
      const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 10);
      camera.position.z = 5;
      const scene = new T.Scene();
      const marker = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ color: index ? 0x00ff00 : 0xff0000 }));
      marker.userData.plan3dPick = { id: 'card-' + index };
      const wall = new T.Mesh(new T.PlaneGeometry(1, 2), new T.MeshBasicMaterial({ color: 0 }));
      wall.position.set(-.5, 0, 1);
      scene.add(wall, marker);
      const frame = { camera, scene };
      const painted = new Promise(resolve => { paint = resolve; viewport.present(frame); });
      return { viewport, canvas, frame, painted, failures: () => failures };
    });
    const contextsBeforePaint = contexts;
    await Promise.all(cards.map(card => card.painted));
    const pixel = (canvas, x, y) => Array.from(canvas.getContext('2d').getImageData(x, y, 1, 1).data);
    const pixels = cards.map(card => pixel(card.canvas, 150, 100));
    const picking = cards.map(card => [card.viewport.pick(.25, .5) ?? null, card.viewport.pick(.75, .5) ?? null]);

    const world = new Plan3dWorld(document, .005);
    const input = {
      physical: { walls: [], floor: [[[[-100, -100], [100, -100], [100, 100], [-100, 100]]]], openings: [], openingSurfaces: [] },
      display: { color: '#888888', opacity: 1, wallFill: { c: '#888888', a: 1 } },
      paper: '#101010', rooms: [], panels: [], furniture: [], cellCm: 5, visualScale: 1, decorWidth: 1000, decorHeight: 1000,
    };
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;top:0;right:0';
    document.body.append(canvas);
    const camera = new T.OrthographicCamera(-100, 100, 100, -100, 1, 300);
    camera.position.y = 150;
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    let painted;
    const lit = new Plan3dViewport(canvas, () => { throw new Error('3D lighting view failed'); }, () => painted());
    async function lightFrame(lights) {
      world.present({ ...input, lights });
      await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
      return [[102, 100], [98, 100], [124, 100], [165, 100], [122, 135]]
        .map(([x, y]) => pixel(canvas, x, y));
    }
    const paintedFloor = await (async () => {
      const room = { id: 'painted', color: '#0000ff', opacity: .8, custom: true,
        geometry: [[[[-95, -95], [0, -95], [0, 95], [-95, 95]]]],
        finish: { material: 'paint', color: '#de3020', gloss: 'matte' } };
      async function frame(rooms, contrastColors) {
        world.present({ ...input, lights: [], rooms, contrastColors });
        if (rooms.some(row => row.finish) && !contrastColors) {
          for (let frame = 0; frame < 60 && !world.floorFinishes?.covered.has(room.id); frame++)
            await new Promise(resolve => requestAnimationFrame(resolve));
          if (!world.floorFinishes?.covered.has(room.id)) throw new Error('The finish did not reach the 3D world');
        }
        await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
        return [pixel(canvas, 70, 100), pixel(canvas, 130, 100)];
      }
      const plain = await frame([]);
      const finish = await frame([room]);
      const state = await frame([{ ...room, custom: false }]);
      const forced = await frame([room], { ink: '#eeeeee', paper: '#101010' });
      const reset = await frame([]);
      return { plain, finish, state, forced, reset };
    })();
    const reflectionBoundary = await (async () => {
      const probeCanvas = document.createElement('canvas');
      probeCanvas.style.cssText = 'position:fixed;left:0;top:205px';
      document.body.append(probeCanvas);
      let resolvePaint;
      const view = new Plan3dViewport(probeCanvas, () => { throw Error('Reflection boundary view failed'); }, () => resolvePaint());
      const plan = new Plan3dWorld(document, .005);
      const eye = camera.clone();
      const colors = ['#d8281e', '#2855dc'];
      const cubes = colors.map(color => {
        const face = document.createElement('canvas');
        face.width = face.height = 32;
        const drawing = face.getContext('2d');
        drawing.fillStyle = color;
        drawing.fillRect(0, 0, 32, 32);
        const cube = new T.CubeTexture(Array(6).fill(face));
        cube.colorSpace = T.SRGBColorSpace;
        cube.generateMipmaps = true;
        cube.minFilter = T.LinearMipmapLinearFilter;
        cube.needsUpdate = true;
        return cube;
      });
      const opening = buildIsoOpeningBasis({ id: 'threshold', sourceIndex: 0, type: 'door', x: 0, y: 0,
        angle: 90, length: 60, flipH: false, flipV: false, face: { ox: -12, oy: 0, cm: 100, side: 1 } }, 80);
      const half = opening.face.depth * .5;
      const room = (id, sign, threshold) => {
        const edge = threshold ? half : 0;
        const ring = [[90, -90], [edge, -90], [edge, -30], [0, -30], [0, 30], [edge, 30], [edge, 90], [90, 90], [90, -90]]
          .map(([x, y]) => [sign * x, y]);
        return { id, color: '#808080', opacity: .8, geometry: [[ring]], finish: { material: 'paint', gloss: 'gloss', color: '#808080' } };
      };
      const measure = async threshold => {
        const rooms = [room('west', -1, threshold), room('east', 1, threshold)];
        const walls = threshold ? [-90, 30].map(z => [[[-half, z], [half, z], [half, z + 60], [-half, z + 60]]]) : [];
        plan.present({ ...input, lights: [], rooms,
          physical: { ...input.physical, walls, wallHeight: 80, openings: threshold ? [opening] : [] } });
        if (!await plan.ready()) throw Error('Reflection floor was not ready');
        const reflections = plan.light.reflections;
        // Fixed test captures isolate the actual floor material, cube sampling
        // and shader blend from video-driver timing and incidental scene light.
        reflections.setLightingTransition(true);
        const west = reflections.floor('west'), east = reflections.floor('east');
        west.map.value = cubes[0]; west.enabled.value = 1;
        east.map.value = west === east ? cubes[0] : cubes[1]; east.enabled.value = 1;
        await new Promise(resolve => {
          resolvePaint = resolve;
          view.present({ scene: plan.scene, camera: eye, complete: true });
        });
        return { sameProbe: west === east, samples: Array.from({ length: 61 }, (_, i) => pixel(probeCanvas, 70 + i, 100)),
          screenshot: probeCanvas.toDataURL('image/png').split(',')[1] };
      };
      try { return { virtual: await measure(false), threshold: await measure(true) }; }
      finally {
        view.dispose();
        plan.dispose();
        for (const texture of cubes) texture.dispose();
        probeCanvas.remove();
      }
    })();
    const paintedWalls = await (async () => {
      const wall = { a: [-60, 0], b: [60, 0], cm: 10,
        finish: { left: { material: 'paint', color: '#ee2512' },
          right: { material: 'paint', color: '#1239ee' },
          top: { material: 'paint', color: '#22ed35' } } };
      const half = input.decorWidth / 240 * wall.cm / 2;
      const shape = { ...input, lights: [], physical: { ...input.physical, wallHeight: 40,
        walls: [[[[-60, -half], [60, -half], [60, half], [-60, half]]]] } };
      async function frame(architectureFinish, position, aim, up = [0, 1, 0]) {
        camera.position.set(...position);
        camera.up.set(...up);
        camera.lookAt(...aim);
        world.present({ ...shape, architectureFinish });
        await world.ready();
        await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
        return pixel(canvas, 150, 100);
      }
      const finishes = { scope: 'test', walls: [wall], columns: [], openings: [], images: [] };
      const a = await frame(finishes, [0, 20, -150], [0, 20, 0]);
      const b = await frame(finishes, [0, 20, 150], [0, 20, 0]);
      const top = await frame(finishes, [0, 150, 0], [0, 0, 0], [0, 0, -1]);
      const reset = await frame(undefined, [0, 20, -150], [0, 20, 0]);
      camera.position.set(0, 150, 0);
      camera.up.set(0, 0, -1);
      camera.lookAt(0, 0, 0);
      return { a, b, top, reset };
    })();
    const visible = ['M 0 -100 H 100 V 100 H 0 Z'];
    const lamp = { points: [[8, 0]], height: 8, radius: 25, color: '#ff0000', intensity: 1, visible };
    const led = { ribbon: true, points: [[15, 20], [15, 50]], height: 2, radius: 10, color: '#00ff00', intensity: 1, visible };
    const frames = [await lightFrame([]), await lightFrame([lamp, led]),
      await lightFrame([{ ...lamp, color: '#0000ff' }, led])];
    const physicalLed = { ...led, intensity: 3, radius: 40, height: 15, levels: [15, 15], receivers: [-100, -100, 200, 200] };
    async function ledReceiverFrames(lights) {
      // The physical atlas submits a bounded amount of work each frame.
      for (let i = 0; i < 5; i++) await lightFrame(lights);
      return [[98,135], [122,135]].map(([x,y]) => pixel(canvas,x,y));
    }
    const ledReceivers = {
      dark: await ledReceiverFrames([]),
      all: await ledReceiverFrames([{ ...physicalLed, visible: ['M -100 -100 H 100 V 100 H -100 Z'] }]),
      restricted: await ledReceiverFrames([{ ...physicalLed, wallClip: visible }]),
    };
    const fallbackBelowFloor = await ledReceiverFrames([{ ...physicalLed, levels: undefined, height: -8 }]);
    const fallbackAboveFloor = await ledReceiverFrames([{ ...physicalLed, levels: undefined }]);
    const roomHover = await (async () => {
      const shape = { bounds: { x: -100, y: -100, w: 200, h: 200 }, accent: '#ec4030',
        fillD: 'M -35 -30 H 30 V 30 H -35 Z M -8 -8 H 8 V 8 H -8 Z',
        outlineD: 'M -35 -30 V -8 M -35 8 V 30 H 30' };
      async function frame(roomHover) {
        world.present({ ...input, paper: '#aaaaaa', lights: [] });
        world.presentRoomHover(roomHover, 1, 0);
        await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
        return [[82,100],[100,100],[145,100],[65,80],[65,100]].map(([x,y]) => pixel(canvas,x,y));
      }
      return [await frame(), await frame(shape), await frame()];
    })();
    const base = world.structure.children[0].geometry;
    base.computeBoundingBox();
    const paperHeight = [base.boundingBox.min.y, base.boundingBox.max.y];
    const windowJamb = await (async () => {
      const plan = new Plan3dWorld(document, .005);
      const rect = (x0, x1) => [[[x0, 5], [x1, 5], [x1, -5], [x0, -5], [x0, 5]]];
      const height = 50;
      const frames = [];
      for (const [type, height_cm] of [['window', 40], ['gate', undefined], ['gate', 40]]) {
        const basis = buildIsoOpeningBasis({ id: type, sourceIndex: 0, type, x: 100, y: 0,
          angle: 0, length: 120, sill_height_cm: 10, height_cm,
          flipH: false, flipV: false, face: { ox: 0, oy: 5, cm: 50, side: 1 } }, height);
        const physical = { floor: [], wallHeight: height, walls: [rect(0, 40), rect(160, 200)], openings: [basis],
          openingSurfaces: projectIsoOpeningStructure(basis, undefined, true).map(surface => ({ ...surface, id: basis.id })) };
        for (const opacity of [1, .6]) {
          plan.present({ ...input, physical, cellCm: 5, lights: [],
            display: { color: '#282828', opacity, wallFill: { c: '#282828', a: opacity }, wallTransparency3d: Math.round(100 * (1 - opacity)) } });
          for (const x of [40, 160]) for (const angle of [0, 35]) {
            const radians = angle * Math.PI / 180, direction = x === 40 ? 1 : -1;
            // The higher probe looks through a fixed gate's lintel on the
            // way to the jamb. Probe under it to measure just the wall finish.
            const look = new T.Vector3(x, type === 'gate' && height_cm !== undefined ? 12 : 28, 0);
            const p = new T.OrthographicCamera(-12, 12, 12, -12, 1, 300);
            p.position.copy(look).add(new T.Vector3(95 * direction * Math.cos(radians), 19, 95 * Math.sin(radians)));
            p.lookAt(look);
            p.updateMatrixWorld();
            const render = () => new Promise(resolve => {
              painted = resolve;
              lit.present({ scene: plan.scene, camera: p });
            });
            for (const zoom of [1, 1.43, 2.37, 3.2]) {
              p.zoom = zoom;
              p.updateProjectionMatrix();
              await render();
              // Probe inside the finish, away from frame members, ink, and edges.
              frames.push({ type, height_cm, opacity, x, angle, zoom, center: pixel(canvas, 100, 100),
                adjacent: [pixel(canvas, 97, 97), pixel(canvas, 103, 103)] });
            }
          }
        }
      }
      plan.dispose();
      return frames;
    })();
    const transparentIntersection = await (async () => {
      const order = new Plan3dTransparency();
      const scene = new T.Scene();
      const back = new T.Mesh(new T.BoxGeometry(20, 20, 20), new T.MeshBasicMaterial({ color: 0, side: T.BackSide }));
      const furniture = new T.Mesh(new T.PlaneGeometry(2, 2), alpha(0xff0000));
      const wallA = new T.Mesh(new T.PlaneGeometry(1.3, 1), alpha(0x00ff00));
      wallA.geometry.rotateY(Math.PI / 4).translate(0, -.5, 0);
      const wallB = new T.Mesh(new T.PlaneGeometry(1.3, 1), alpha(0x00ff00));
      wallB.geometry.rotateY(Math.PI / 4).translate(0, .5, 0);
      function alpha(color) {
        return new T.MeshBasicMaterial({ color, transparent: true, opacity: .5, depthWrite: false, side: T.DoubleSide, forceSinglePass: true });
      }
      const sources = [wallA, wallB, furniture];
      scene.add(back, ...sources);
      scene.onBeforeRender = (_renderer, _scene, camera) => order.prepare(camera);
      const sample = async (camera, point) => {
        camera.updateMatrixWorld();
        await new Promise(resolve => {
          painted = resolve;
          lit.present({ scene, camera });
        });
        const p = new T.Vector3(...point).project(camera);
        return pixel(canvas, Math.floor((p.x + 1) * 100), Math.floor((1 - p.y) * 100));
      };
      const frames = [];
      for (const lens of ['ortho', 'perspective']) {
        const camera = lens === 'ortho' ? new T.OrthographicCamera(-1.2, 1.2, 1.2, -1.2, .1, 20)
          : new T.PerspectiveCamera(28, 1, .1, 20);
        for (const direction of [1, -1]) {
          camera.position.set(lens === 'ortho' ? 0 : .6, 0, 5 * direction);
          camera.lookAt(0, 0, 0);
          const probes = [[-.3, .4, 0], [-.3, -.4, 0], [.3, .4, 0], [.3, -.4, 0]];
          const baseline = [];
          for (const point of probes) baseline.push(await sample(camera, point));
          scene.add(order.setSources(sources, 2));
          const sorted = [];
          for (const point of probes) sorted.push(await sample(camera, point));
          const occluder = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ color: 0x1234ab, side: T.DoubleSide }));
          occluder.position.z = direction * .8;
          scene.add(occluder);
          const opaque = await sample(camera, probes[0]);
          scene.remove(occluder);
          occluder.geometry.dispose();
          occluder.material.dispose();
          order.clear();
          frames.push({ lens, direction, baseline, sorted, opaque });
        }
      }
      for (const source of [back, ...sources]) {
        source.geometry.dispose();
        source.material.dispose();
      }
      return frames;
    })();
    const largeRadius = await lightFrame([{ ...lamp, radius: 2_000,
      visible: ['M 0 -100 L 100 -100 L 100 100 L 0 100 Z'],
      floorClip: ['M -100 -100 L 40 -100 L 40 100 L -100 100 Z', 'M -40 -100 L 100 -100 L 100 100 L -40 100 Z'],
    }]);
    const wallLighting = await (async () => {
      const w = new Plan3dWorld(document, .005);
      const physical = { ...input.physical, walls: [[[[-8,-50],[0,-50],[0,50],[-8,50]]]] };
      const p = new T.OrthographicCamera(-70,70,70,-70,1,500);
      const wallLight = { ...lamp, points: [[30,0]], height: 30, radius: 90, color: '#ff8800',
        visible: ['M 3 -70 H 85 V 70 H 3 Z'], wallVisible: ['M 0 -70 H 85 V 70 H 0 Z'] };
      const wallRibbon = { ...wallLight, points: [[0,-30],[0,30]], height: 2, radius: 32, ribbon: true };
      async function frame(lights, facing = true) {
        p.position.set(facing ? 145 : -145, 130, 50);
        p.lookAt(0, 33, 0); p.updateMatrixWorld(true);
        // A dark wall keeps the brightness probes clear of highlight clipping.
        const display = { ...input.display, legacyWallAppearance: { transparent: false } };
        w.present({ ...input, physical, lights, display });
        await new Promise(resolve => { painted = resolve; lit.present({ scene: w.scene, camera: p }); });
        const px = (x, y, z) => {
          const v = new T.Vector3(x,y,z).project(p);
          return pixel(canvas, Math.floor((v.x + 1) * 100), Math.floor((1 - v.y) * 100));
        };
        return [px(facing ? 0 : -8, 12, 0), px(facing ? 0 : -8, 47, 0), px(facing ? 22 : -22, 0, 0)];
      }
      try {
        return {
          baseline: await frame([]), lamp: await frame([wallLight]), ribbon: await frame([wallRibbon]),
          raisedRibbon: await frame([{ ...wallRibbon, height: 47 }]),
          automaticRibbon: await frame([{ ...wallRibbon, height: 47, automaticRibbon: true }]),
          raisedAgain: await frame([{ ...wallRibbon, height: 47 }]),
          disabled: await frame([{ ...wallLight, wallClip: [], floorClip: [] }]),
          back: await frame([], false), blocked: await frame([wallLight, wallRibbon], false),
        };
      } finally { w.dispose(); }
    })();
    const windowLight = await (async () => {
      const plan = new Plan3dWorld(document, .005);
      const rect = (left, right) => [[[left, -5], [right, -5], [right, 5], [left, 5]]];
      const window = buildIsoOpeningBasis({ id: 'sun-window', sourceIndex: 0, type: 'window', x: 0, y: 0,
        angle: 0, length: 48, sill_height_cm: 19, height_cm: 31,
        flipH: false, flipV: false, face: { ox: 0, oy: 5, cm: 12, side: 1 } }, 50);
      const physical = { ...input.physical, walls: [rect(-65, -24), rect(24, 65)], openings: [window],
        openingSurfaces: projectIsoOpeningStructure(window, undefined, true)
          .map(surface => ({ ...surface, id: window.id })) };
      const sun = { points: [[-24, 5], [24, 5]], height: 50, radius: 160, color: '#ffe9b4', intensity: .62,
        // The receiver covers the room and the reveal. The aperture and
        // depth pass still produce the diagonal beam and its soft edge.
        visible: ['M -65 -5 L 95 -5 L 95 115 L -65 115 Z'],
        sun: { inward: [0, 1], direction: [-44, 50, -95], bottom: 19, top: 50 } };
      const render = p => new Promise(resolve => {
        painted = resolve;
        lit.present({ scene: plan.scene, camera: p });
      });
      const raised = new T.Mesh(new T.PlaneGeometry(10, 10).rotateX(-Math.PI / 2),
        plan.light.material({ color: '#646464' }));
      raised.position.set(4, 8, 32);
      plan.scene.add(raised);
      const wall = new T.OrthographicCamera(-58, 58, 58, -58, 1, 400);
      wall.position.set(0, 62, 155);
      wall.lookAt(0, 6, 17);
      wall.updateMatrixWorld(true);
      const sample = (p, x, height, z) => {
        const { x: sx, y: sy } = new T.Vector3(x, height, z).project(p);
        return pixel(canvas, Math.floor((sx + 1) * canvas.width / 2), Math.floor((1 - sy) * canvas.height / 2));
      };
      const readings = [];
      try {
        for (const wallTransparency3d of [0, 40]) {
          const display = { ...input.display, wallTransparency3d, wallFill: { c: '#515151', a: .6 } };
          for (const lights of [[], [sun]]) {
            plan.present({ ...input, display, physical, lights });
            await render(wall);
            readings.push([sample(wall, 0, 8, 5), sample(wall, 14, 0, 52),
              sample(wall, 46, 0, 22), sample(wall, 4, 8, 32), sample(wall, 0, 0, 22)]);
          }
        }
        // The probe lies behind this interior partition along the light ray.
        // The camera is on the receiver side and still sees that floor pixel.
        const blockingWall = [[[[-25, 27], [25, 27], [25, 33], [-25, 33]]]];
        const display = { ...input.display, wallTransparency3d: 0 };
        plan.present({ ...input, display, physical, lights: [sun] });
        await render(wall);
        const litFloor = sample(wall, 14, 0, 52);
        plan.present({ ...input, display, physical: { ...physical, walls: [...physical.walls, ...blockingWall] }, lights: [sun] });
        await render(wall);
        const shadowedFloor = sample(wall, 14, 0, 52);
        plan.present({ ...input, display, physical, lights: [sun] });
        const edges = [];
        for (const zoom of [1, 8]) {
          const half = 32 / zoom;
          const x = 24 + 44 * (52 - 5) / 95, z = 52;
          const p = new T.OrthographicCamera(-half, half, half, -half, 1, 400);
          p.position.set(x, 150, z); p.up.set(0, 0, -1); p.lookAt(x, 0, z);
          await render(p);
          const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          const red = (column, row) => data[(row * canvas.width + column) * 4];
          const crossings = [];
          for (let row = 68; row < 132; row++) {
            const low = red(194, row), high = red(5, row);
            if (high - low < 20) throw Error('window beam edge lacks contrast');
            const cross = fraction => {
              const level = low + fraction * (high - low);
              for (let col = 6; col < 195; col++) {
                const left = red(col - 1, row), right = red(col, row);
                if (left > level && right <= level) return col - 1 + (left - level) / (left - right);
              }
              throw Error('window beam edge is outside the viewport');
            };
            crossings.push([row, cross(.5), cross(.1) - cross(.9)]);
          }
          const average = column => crossings.reduce((sum, point) => sum + point[column], 0) / crossings.length;
          const middle = average(1), center = average(0);
          const slope = crossings.reduce((sum, [row, cross]) => sum + (row - center) * (cross - middle), 0)
            / crossings.reduce((sum, [row]) => sum + (row - center) ** 2, 0);
          const rms = Math.sqrt(crossings.reduce((sum, [row, cross]) =>
            sum + (cross - middle - slope * (row - center)) ** 2, 0) / crossings.length);
          edges.push({ zoom, rms, width: average(2) * 2 * half / canvas.width });
        }
        return { readings, edges, litFloor, shadowedFloor };
      } finally {
        plan.scene.remove(raised);
        raised.geometry.dispose();
        raised.material.dispose();
        plan.dispose();
      }
    })();
    const revealSunlight = await (async () => {
      const { computeIsoSunLights } = await import('http://plan-3d.test/solar.js');
      const plan = new Plan3dWorld(document, .005);
      const window = buildIsoOpeningBasis({ id: 'window', sourceIndex: 0, type: 'window', x: 0, y: 0,
        angle: 0, length: 48, sill_height_cm: 19, height_cm: 31, flipH: false, flipV: false,
        face: { ox: 0, oy: 12, cm: 28.8, side: 1 } }, 50);
      const masonry = (left, right) => [[[left, -12], [right, -12], [right, 12], [left, 12]]];
      const physical = { ...input.physical, walls: [masonry(-65, -24), masonry(24, 65)], openings: [window],
        openingSurfaces: projectIsoOpeningStructure(window, undefined, true).map(surface => ({ ...surface, id: window.id })) };
      const illuminator = azimuth => {
        const [beam] = computeIsoSunLights({
          rooms: [{ id: 'interior', poly: [[-65, 0], [65, 0], [65, 100], [-65, 100]] }],
          windows: [{ id: window.id, x: 0, y: 0, angle: 0, length: 48 }],
          azimuth, elevation: 25, northDeg: 0, wallHeight: window.wallHeight,
          sillHeightByOpening: { window: window.windowProfile.glassBottom },
          topHeightByOpening: { window: window.apertureTop }, wallDepthByOpening: { window: window.face.depth },
        });
        return { id: window.id, points: [beam.a, beam.b], height: 0, radius: beam.top,
          color: '#fff0ce', intensity: .72, visible: beam.receiverPaths,
          sun: { inward: beam.normal, direction: beam.direction, bottom: beam.bottom, top: beam.top } };
      };
      const height = (window.windowProfile.glassBottom + window.apertureTop) / 2;
      const p = new T.OrthographicCamera(-28, 28, 28, -28, 1, 400);
      const render = lights => new Promise(resolve => {
        plan.present({ ...input, physical, lights });
        painted = resolve;
        lit.present({ scene: plan.scene, camera: p });
      });
      const sample = (x, z) => {
        const v = new T.Vector3(x, height, z).project(p);
        return pixel(canvas, Math.floor((v.x + 1) * canvas.width / 2), Math.floor((1 - v.y) * canvas.height / 2));
      };
      try {
        const samples = [];
        for (const side of [-1, 1]) {
          const jamb = side < 0 ? window.axis.start[0] : window.axis.end[0];
          p.position.set(-side * 100, 66, -95);
          p.lookAt(jamb, height, 0);
          p.updateMatrixWorld(true);
          const read = () => ({
            outsideHalf: sample(jamb, -6),
            fascia: sample(jamb + side * 10, -12),
          });
          await render([]);
          const dark = read();
          await render([illuminator(side * 35)]);
          const reverse = read();
          await render([illuminator(-side * 35)]);
          samples.push({ side, dark, reverse, direct: read() });
        }
        return samples;
      } finally { plan.dispose(); }
    })();
    const restoredLight = await (async () => {
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:fixed;top:220px;right:0';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '-100 -100 200 200');
      svg.style.display = 'none';
      document.body.append(canvas, svg);
      const bounds = { x: -100, y: -100, w: 200, h: 200 };
      const preset = { rotDeg: 35, tiltDeg: 50, xyScale: 1, zScale: 1, origin: [0, 0], floorScaleY: Math.sin(40 * Math.PI / 180) };
      let paints = 0;
      const host = new Plan3dHost(canvas, svg, .005, () => { throw new Error('3D light resume failed'); }, () => paints++);
      const ticks = async (count = 3) => {
        for (let i = 0; i < count; i++) await new Promise(resolve => requestAnimationFrame(resolve));
      };
      const setHidden = hidden => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      const present = (intensity, animateLights = true) => host.present({ world: { ...input, lights: [{ ...lamp, id: 'lamp', intensity }] },
        bounds, content: bounds, preset, sectionHeight: 50, lightScope: 'visibility-test', animateLights }, bounds);
      try {
        present(1, false);
        await ticks(6);
        const expectedOn = canvas.toDataURL();
        present(0, false);
        await ticks(6);
        const initialPaints = paints, off = canvas.toDataURL();
        setHidden(true);
        present(1);
        await ticks();
        const held = paints === initialPaints;
        setHidden(false);
        await new Promise(resolve => setTimeout(resolve, 600));
        await ticks();
        const on = canvas.toDataURL();
        setHidden(true);
        present(0);
        await new Promise(resolve => setTimeout(resolve, 550));
        setHidden(false);
        await ticks();
        return { initialPaints, held, litWitness: expectedOn !== off, turnedOn: on === expectedOn,
          turnedOff: canvas.toDataURL() === off };
      } finally {
        delete document.hidden;
        host.dispose();
        canvas.remove();
        svg.remove();
      }
    })();
    const motion = new Plan3dLightMotion();
    const solar = { ...lamp, id: 'window', intensity: .4, sun: { inward: [1, 0], direction: [-1, 1, 0], bottom: 0, top: 10 } };
    motion.set([{ ...lamp, id: 'lamp' }, solar], 'scene-a', 10, true);
    motion.set([solar], 'scene-a', 20, true);
    const fading = motion.frame(270);
    const settled = motion.frame(520);
    const fallingSun = { ...solar, intensity: 0, radius: 100 };
    motion.set([fallingSun], 'scene-a', 600, true);
    const belowThreshold = motion.frame(1100).sources.find(light => light.sun);
    motion.set([fallingSun, { ...lamp, id: 'lamp' }], 'scene-a', 1100, true);
    const withLamp = motion.frame(1100).sources.find(light => light.sun);
    const darkSun = motion.frame(2600).sources.find(light => light.sun);
    motion.set([{ ...solar, radius: 40 }], 'scene-a', 2800, true);
    const risingSun = motion.frame(3800).sources.find(light => light.sun);
    motion.set([{ ...lamp, id: 'lamp' }], 'scene-a', 3800, true);
    const settingSun = motion.frame(4200).sources.find(light => light.sun);
    motion.set([{ ...lamp, id: 'lamp' }], 'scene-a', 4250, true, undefined, false);
    const shuttered = motion.frame(4250).sources;
    const disabledSun = shuttered.find(light => light.sun);
    const retainedLamp = shuttered.find(light => light.id === 'lamp');
    const automatic = { ...lamp, id: 'strip', ribbon: true, automaticRibbon: true };
    motion.set([automatic], 'scene-b', 5000, true);
    motion.set([{ ...automatic, automaticRibbon: false }], 'scene-b', 5100, true);
    const configuredRibbon = motion.frame(5100).sources[0];
    const snapshot = await lit.snapshot({ scene: world.scene, camera }, { width: 200, height: 200 });
    if (!snapshot) throw new Error('Static WebP was not encoded');
    const bitmap = await createImageBitmap(snapshot);
    const staticSize = [bitmap.width, bitmap.height];
    bitmap.close();
    const image = document.createElement('canvas');
    image.width = image.height = 16;
    const ctx = image.getContext('2d');
    ctx.fillStyle = '#1234fe';
    ctx.fillRect(0, 0, 16, 16);
    const backdrop = { url: image.toDataURL(), x: -75, y: -75, w: 150, h: 150, angle: 0, opacity: 1 };
    const stairs = [{ id: 'stairs', color: '#008000', volume: {
      footprint: [[-50, -50], [-15, -50], [-15, -15], [-50, -15]], height: 20, steps: 1,
      faces: [{ name: 'tread', cap: true, vertices: [[-50, -50, 20], [-15, -50, 20], [-15, -15, 20], [-50, -15, 20]] }],
    } }];
    world.present({ ...input, lights: [], stairs, backdrop });
    const backdropReady = await world.ready();
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
    const backdropPixel = pixel(canvas, 140, 140);
    const stairPixel = pixel(canvas, 65, 65);
    const stairHit = lit.pick(.325, .325);
    // Compare the actual masked base against painting the whole floor. Reuse
    // both room geometries while changing opacity, including a partial overlap.
    const solid = { id: 'solid', color: '#b06433', geometry: [[
      [[-72,-72],[25,-72],[25,72],[-72,72]], [[-50,-10],[-50,10],[-30,10],[-30,-10]],
    ]] };
    const tint = { id: 'tint', color: '#258574', opacity: .43, geometry: [[[[-12,-50],[64,-50],[64,50],[-12,50]]]] };
    const floorLayers = [];
    const drawFloor = () => {
      lit.present({ scene: world.scene, camera }, true);
      return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const [[outer, hole]] = solid.geometry;
    const reversedRoom = [[[...outer].reverse(), hole]];
    let unpainted, forward;
    for (const [opacity, geometry = solid.geometry] of [[1], [.6], [0], [1], [1, reversedRoom]]) {
      const layers = { ...input, lights: [lamp, led], stairs, backdrop };
      // Recreate both coplanar meshes together to preserve the same blending order.
      const overlay = geometry === reversedRoom ? { ...tint, geometry: [...tint.geometry] } : tint;
      world.present({ ...layers, rooms: [{ ...solid, geometry, opacity }, overlay] });
      const actual = drawFloor();
      if (opacity === 0) unpainted = actual;
      if (opacity === 1 && geometry === solid.geometry) forward = actual;
      if (geometry === reversedRoom) {
        // The clipped and full passes could agree on an invisible room. Also
        // require the forward image and a visible change from the bare floor.
        if (!actual.every((v, i) => v === forward[i])) throw Error('reversed room changed the rendered floor');
        if (!actual.some((v, i) => i % 4 !== 3 && Math.abs(v - unpainted[i]) > 20))
          throw Error('the reversed room is invisible from above');
      }
      const hit = lit.pick(.325, .325);
      const baseMesh = world.structure.children[0];
      const enabled = !baseMesh.material.colorWrite;
      const pos = (enabled ? world.exposedFloor.children[0] : baseMesh).geometry.getAttribute('position');
      let area = 0;
      for (let i = 0; i < pos.count; i += 3) {
        const dx = n => pos.getX(i + n) - pos.getX(i);
        const dz = n => pos.getZ(i + n) - pos.getZ(i);
        area += Math.abs(dx(1) * dz(2) - dz(1) * dx(2)) / 2;
      }
      // Force the full base, then restore the same overlay without rebuilding the cut.
      world.present({ ...layers, rooms: [{ ...solid, geometry, opacity: .5 }, overlay] });
      const material = world.roomMeshes.get('solid').mesh.material;
      material.opacity = opacity;
      material.visible = opacity > 0;
      const full = drawFloor();
      // Retriangulating the grain UVs can round RGB by one code. Alpha is exact.
      const matches = actual.every((v, i) => Math.abs(v - full[i]) <= (enabled && i % 4 !== 3 ? 1 : 0));
      floorLayers.push({ enabled, hit, matches, area });
    }
    world.present({ ...input, lights: [], stairs, backdrop: { ...backdrop, opacity: 0 } });
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
    const stairWithoutBackdrop = pixel(canvas, 65, 65);
    const worldBlending = await (async () => {
      const { FURNITURE_VOLUME_RUNTIME } = await import('http://plan-3d.test/volumes.js');
      await FURNITURE_VOLUME_RUNTIME.ensure();
      const plan = new Plan3dWorld(document, .005);
      const rect = (z) => [[[-90, z], [90, z], [90, z + 4], [-90, z + 4]]];
      const back = rect(-22), front = rect(22);
      const display = { color: '#1c2430', opacity: .55, wallFill: { c: '#28323c', a: .62 }, wallTransparency3d: 38 };
      const stair = { ...stairs[0], volume: { ...stairs[0].volume, height: 14,
        faces: [{ name: 'tread', cap: true, vertices: [[-15, -12, 14], [15, -12, 14], [15, 12, 14], [-15, 12, 14]] }] } };
      const prop = { id: 'furniture', kind: 'furniture', symbol: 'fridge', x: .3, y: .3, w: .05, h: .05 };
      const furniture = [{ record: prop, shape: prop, color: '#215443', opacity: .65, liftCm: 0 }];
      const ribbon = { id: 'ribbon', owner: 'ribbon-owner', path: { points: [[28, 0], [50, 0]], closed: false },
        width: 6, depth: 6, outline: '#555555', color: '#ffce12', opacity: .45 };
      const outline = { id: 'outline', members: ['marker'], virtual: false, diameter: 8, outline: 'M 42 -6 L 52 -6 L 52 6 L 42 6 Z' };
      const p = new T.OrthographicCamera(-85, 85, 85, -85, 1, 300);
      p.position.set(0, 55, 100);
      p.lookAt(0, 14, 0);
      const bothWalls = [front, back];
      const fullPhysical = { ...input.physical, walls: bothWalls, floor: [] };
      const show = (walls, stairs, other = {}) => {
        const physical = walls === bothWalls ? fullPhysical : { ...input.physical, walls, floor: [] };
        plan.present({ ...input, physical, display, stairs, lights: [], ...other });
        lit.present({ scene: plan.scene, camera: p }, true);
        return pixel(canvas, 100, 100);
      };
      const rear = show([back], []), forward = show([front], []), step = show([], [stair]);
      const all = { furniture, ribbons: [ribbon] };
      plan.presentOutlines([outline], 22);
      const composite = show(bothWalls, [stair], all);
      const order = plan.transparency.mesh;
      if (!order) throw Error('Missing combined physical scene for #1568');
      const included = [plan.stairs, plan.markerGlass, plan.ribbons].map(group => group.children.some(
        mesh => mesh.isMesh && mesh.material.transparent && mesh.layers.mask === 0 && mesh.visible,
      ));
      const picked = lit.pick(.5, .5);
      const unchangedInput = plan.transparency.sources;
      // Keep the zero-alpha reference test on an actual transparent surface.
      // The new LED cylinder is solid and belongs to the ordinary depth pass.
      const glass = unchangedInput.find(mesh => plan.markerGlass.children.includes(mesh));
      const livePaint = glass.material;
      const tube = plan.ribbonMeshes.get(ribbon.id).body;
      const material = tube.material;
      livePaint.opacity = 0;
      plan.present({ ...input, physical: fullPhysical, display, furniture, stairs: [stair],
        lights: [], ribbons: [{ ...ribbon, opacity: 0 }] });
      lit.present({ scene: plan.scene, camera: p }, true);
      const glassTracked = order.material.includes(livePaint) && livePaint.opacity === 0;
      const stillActive = order === plan.transparency.mesh && plan.transparency.sources.includes(glass);
      const solidTube = !order.material.includes(material) && plan.ribbonMeshes.get(ribbon.id).body === tube
        && tube.material === material && material.color.getHex() === 0;
      plan.dispose();
      return { rear, forward, step, composite, included, picked, glassTracked, stillActive, solidTube,
        hadPhysicalPickSource: unchangedInput.some(mesh => mesh.userData.plan3dPick?.id === 'stair:stairs') };
    })();
    const sampleModelBlending = async physical => {
      const { GLTFLoader } = await import('http://plan-3d.test/gltf.js');
      const { ownModelAsset } = await import('http://plan-3d.test/assets.js');
      const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(blendBytes).buffer, '');
      // Keep exactly the same UV2 and RGBA data while exercising both
      // unlit and lit BLEND receivers in the wall partition (#1786).
      if (physical) {
        const pane = scene.getObjectByProperty('isMesh', true);
        const { map, color, opacity, side } = pane.material;
        pane.material = new T.MeshStandardMaterial({ map, color, opacity, side,
          transparent: true, depthWrite: false, vertexColors: true, metalness: 0, roughness: .65 });
      }
      const model = { record: row, scene, size: [2, 1.2, .3], min: [0, 0, 0] };
      const release = ownModelAsset(model);
      const plan = new Plan3dWorld(document, .005);
      const shape = { id: 'pane', kind: 'model3d', asset_id: row.asset_id,
        x: -.4, y: -.1, w: .8, h: .2, height_cm: 54, elevation_cm: 6, angle: 90 };
      const display = { color: '#3366ae', opacity: .43, wallFill: { c: '#175fce', a: .51 }, wallTransparency3d: 49 };
      // Keep the 54 cm pane, 6 cm lift and the camera/wall in the same
      // physical basis. At the old camera height the pane clips entirely.
      const authoredToCurrent = 5;
      const wall = [[[-90, -2], [90, -2], [90, 2], [-90, 2]]
        .map(point => point.map(v => v * authoredToCurrent))];
      const assetMap = new Map([[row.asset_id, model]]);
      const reach = 85 * authoredToCurrent;
      const camera = new T.OrthographicCamera(-reach, reach, reach, -reach, 5, 1900);
      const frame = (includeModel, walls, contrastColors, modelAssetRevision) => {
        plan.present({ ...input, physical: { ...input.physical, floor: [], walls, wallHeight: 58 * authoredToCurrent },
          lights: [], display, furniture: [], decorWidth: 500, decorHeight: 500,
          modelShapes: includeModel ? [shape] : [], modelAssets: assetMap, contrastColors, modelAssetRevision });
        lit.present({ scene: plan.scene, camera }, true);
      };
      const choosePoints = () => {
        const first = plan.labModels.group.children[0].getObjectByProperty('isMesh', true);
        first.updateWorldMatrix(true, false);
        return [.24, .76].map(u => new T.Vector3(2 * u, .64, .3 * u).applyMatrix4(first.matrixWorld));
      };
      const sample = points => points.map(point => {
        const p = point.clone().project(camera);
        return pixel(canvas, Math.round((p.x + 1) * 100), Math.round((1 - p.y) * 100));
      });
      const views = [];
      try {
        for (const direction of [1, -1]) {
          camera.position.set(110 * direction, 32, 100 * direction).multiplyScalar(authoredToCurrent);
          camera.lookAt(0, 14 * authoredToCurrent, 0);
          camera.updateMatrixWorld(true);
          frame(true, []);
          const points = choosePoints();
          const bare = sample(points);
          frame(false, [wall]);
          const masonry = sample(points);
          frame(true, [wall]);
          const composited = sample(points);
          const mesh = plan.transparency.mesh;
          const source = plan.labModels.group.children[0].getObjectByProperty('isMesh', true);
          const facts = { bare, masonry, composited, physical: !!source.material.isMeshStandardMaterial,
            partitioned: !!mesh && source.layers.mask === 0,
            shader: mesh?.material.includes(source.material), texture: source.material.map?.channel,
            vertexAlpha: mesh?.geometry.getAttribute('color')?.itemSize,
            shadowExcluded: source.userData.hpLightTransparent === true };
          const contrast = { paper: '#131313', ink: '#007bee' };
          frame(true, [], contrast);
          const inkBlend = sample(points);
          const authored = scene.getObjectByProperty('isMesh', true).material;
          authored.transparent = false;
          authored.alphaTest = (bare[0][3] + bare[1][3]) / 510;
          frame(true, [], contrast, 1);
          const inkMask = sample(points);
          authored.transparent = true;
          authored.alphaTest = 0;
          views.push({ ...facts, inkBlend, inkMask });
        }
        return views;
      } finally {
        plan.dispose();
        release();
      }
    };
    const modelBlending = [await sampleModelBlending(false), await sampleModelBlending(true)];
    world.present({ ...input, lights: [], backdrop: { ...backdrop, url: 'data:image/png;base64,AAAA' } });
    const invalidBackdropReady = await world.ready();
    const marker = { id: 'thermometer', center: [50, 45], diameter: 36, height: 20, faces: [{
      left: -.5, right: .5, top: -.5, bottom: .5, rx: .5, ry: .5, color: '#205020', edge: '#032003', foreground: '#ffffff',
      glyph: { kind: 'icon', bounds: [0, 0, 24, 24], angle: 0, fraction: .6,
        paths: [{ d: 'M 0 0 H 24 V 24 H 0 Z', rule: 'nonzero' }] },
    }] };
    world.presentMarkers([marker], 1);
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
    const markerIcon = pixel(canvas, 150, 145), markerBody = pixel(canvas, 136, 145);
    const markerHit = lit.pick(.75, .725);
    const fullPixels = canvas.width * canvas.height;
    // Feed the cadence at the point where successful paints are recorded.
    // The test still paints each real WebGL frame and samples native picking.
    const cadence = lit.motionResolution;
    const record = cadence.painted;
    let tick = 0;
    cadence.painted = () => record.call(cadence, tick += 1000 / 35);
    try {
      for (let frame = 0; frame < 8; frame++) lit.present({ scene: world.scene, camera, motion: true }, true);
    } finally { cadence.painted = record; }
    const motionPixels = lit.sceneSize.width * lit.sceneSize.height, motionCanvas = canvas.width * canvas.height, motionHit = lit.pick(.75, .725);
    lit.present({ scene: world.scene, camera }, true);
    const settledPixels = canvas.width * canvas.height;
    world.presentMarkers([{ ...marker, faces: [{ ...marker.faces[0], foreground: '#ff0000' }] }], 1);
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
    const markerChanged = pixel(canvas, 150, 145);
    const glyphPixels = async glyph => {
      world.presentMarkers([{ ...marker, faces: [{ ...marker.faces[0], glyph }] }], 1);
      await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
      const pixels = canvas.getContext('2d').getImageData(140, 135, 20, 20).data;
      let coverage = 0, ink = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const [r, g, b] = pixels.subarray(i, i + 3);
        if (r > 248 && g > 248 && b > 248) ink++;
        if (r > 36 && r < 245 && g > r + 2 && Math.abs(r - b) < 3) coverage++;
      }
      return { coverage, ink, center: pixel(canvas, 150, 145), hit: lit.pick(.75, .725) };
    };
    const hollowIcon = await glyphPixels({ ...marker.faces[0].glyph,
      paths: [{ d: 'M0 0H24V24H0Z M7.8 7.8V16.2H16.2V7.8Z', rule: 'evenodd' }] });
    const valueInk = await glyphPixels({ kind: 'text', value: '80%', font: 'sans-serif', fraction: .55 });
    const upper = { ...marker, id: 'upper', faces: [{ ...marker.faces[0],
      glyph: { kind: 'text', value: '80%', font: 'sans-serif', fraction: .55 } }] };
    const lower = { ...marker, id: 'lower', faces: [{ ...marker.faces[0], foreground: '#ff4050' }] };
    const stack = async markers => {
      world.presentMarkers(markers, 1);
      lit.present({ scene: world.scene, camera }, true);
      return { pixels: canvas.getContext('2d').getImageData(130, 125, 40, 40).data, hit: lit.pick(.75, .725) };
    };
    const onlyUpper = await stack([upper]);
    const both = await stack([lower, upper]), reversed = await stack([upper, lower]);
    const lowIdHigher = { ...lower, height: upper.height + 4 };
    const physicallyHigher = await stack([lowIdHigher, upper]), onlyHigher = await stack([lowIdHigher]);
    const equality = (left, right) => left.pixels.every((value, i) => value === right.pixels[i]);
    const coincident = { upperOnly: equality(both, onlyUpper), sameWhenReordered: equality(reversed, onlyUpper),
      physicalHeightWins: equality(physicallyHigher, onlyHigher), hits: [both.hit, reversed.hit, physicallyHigher.hit] };
    const furnitureOcclusion = (() => {
      const plan = new Plan3dWorld(document, .005);
      const view = camera.clone();
      // The 72 cm model now occupies 300 renderer units. Keep the synthetic
      // top camera and both depth probes at their original physical heights
      // instead of starting the camera inside the opaque box.
      view.position.y = 750;
      view.far = 1500;
      view.updateProjectionMatrix();
      view.updateMatrixWorld(true);
      const stock = { opacity: 1 };
      const box = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: '#d21728' }));
      const scene = new T.Group();
      scene.add(box);
      const asset = { scene, size: [1, 1, 1], min: [-.5, -.5, -.5] };
      const shape = { id: 'opaque', kind: 'model3d', asset_id: 'box', name: 'Opaque box',
        x: .013, y: -.08, w: .074, h: .16, height_cm: 72, elevation_cm: 0 };
      const robot = { ...marker, id: 'vacuum:robot', height: marker.height * 5, center: [50, -42] };
      const reading = { ...upper, id: 'thermometer', height: upper.height * 5, center: [50, 42] };
      const point = (x, z) => {
        const p = new T.Vector3(x, marker.height, z).project(view);
        return [(p.x + 1) / 2, (1 - p.y) / 2];
      };
      const pixelAt = (x, z) => {
        const [u, v] = point(x, z);
        return pixel(canvas, Math.floor(u * canvas.width), Math.floor(v * canvas.height));
      };
      const pickAt = (x, z) => lit.pick(...point(x, z));
      const paint = () => lit.present({ scene: plan.scene, camera: view }, true);
      const host = Object.assign(Object.create(Plan3dHost.prototype), {
        canvas, viewport: lit, world: plan, occluders: [], ray: new T.Raycaster(),
      });
      const hostPick = (x, z) => {
        const [u, v] = point(x, z), rect = canvas.getBoundingClientRect();
        return host.pick(rect.left + u * rect.width, rect.top + v * rect.height) ?? null;
      };
      try {
        const opaque = ['imported', 'stock'].map(kind => {
          // A second stock object makes the opaque stock batch participate.
          const modelShapes = kind === 'stock'
            ? [{ ...shape, stock }, { ...shape, id: 'another', x: -.09, stock }]
            : [shape];
          plan.present({ ...input, lights: [], modelShapes, modelAssets: new Map([['box', asset]]) });
          plan.presentMarkers([], 1);
          paint();
          const centers = [robot, reading].map(device => device.center);
          const baseline = centers.map(center => pixelAt(...center));
          plan.presentMarkers([robot, reading], 1);
          paint();
          const behind = centers.map((center, i) => ({
            matchesModel: pixelAt(...center).every((channel, j) => channel === baseline[i][j]), hit: pickAt(...center),
          }));
          const movedRobot = { ...robot, center: [92, -42] };
          host.markers = [movedRobot];
          plan.moveVacuumCore(robot.id, movedRobot.center);
          paint();
          const partial = [pickAt(78, -42), pickAt(94, -42), hostPick(78, -42)];
          host.markers = [{ ...robot, height: 550 }, { ...reading, height: 550 }];
          plan.presentMarkers(host.markers, 1);
          view.up.set(1, 0, 0);
          view.lookAt(0, 0, 0);
          view.updateMatrixWorld(true);
          paint();
          const inFront = centers.map(center => pickAt(...center));
          const largerHit = [pickAt(30, -42), hostPick(30, -42)];
          view.up.set(0, 0, -1);
          view.lookAt(0, 0, 0);
          view.updateMatrixWorld(true);
          return { kind, behind, partial, inFront, largerHit, batches: plan.labModels.stockBatches.children.length };
        });
        const masked = new T.DataTexture(new Uint8Array([255, 255, 255, 0, 255, 255, 255, 255]), 2, 1);
        masked.needsUpdate = true;
        const material = box.material;
        material.map = masked;
        material.alphaTest = .5;
        const model = { ...input, lights: [], modelShapes: [shape], modelAssets: new Map([['box', asset]]) };
        const centers = [[32, -42], [67, 42]];
        plan.present(model);
        plan.presentMarkers([{ ...robot, center: centers[0] }, { ...reading, center: centers[1] }], 1);
        paint();
        const cutout = centers.map(center => pickAt(...center));
        material.map = null;
        material.alphaTest = 0;
        material.opacity = .45;
        material.transparent = true;
        material.depthWrite = false;
        plan.present({ ...model, modelAssetRevision: 1 });
        paint();
        const glass = centers.map(center => pickAt(...center));
        masked.dispose();
        return { opaque, cutout, glass };
      } finally { plan.dispose(); }
    })();
    const atlas = (() => {
      const crop = camera.clone();
      const layout = [
        ...Array.from({length: 10}, (_, i) => ({ ...marker, id: 'noise-' + i, center: [42 + i, 45] })),
        { ...marker, id: 'near-a', center: [0,0] },
        { ...marker, id: 'near-b', center: [300,0] },
      ];
      const paint = () => world.presentMarkers(layout, 16, { camera: crop, width: 3200, height: 3200 });
      const cell = id => world.markers.markers.get(id + ':0').cell.page.cell;
      const bytes = () => world.markers.atlas.pages.filter(page => page.cell > 128)
        .reduce((total,page) => total + page.bytes.length, 0);
      paint();
      const before = [cell('near-a'), cell('near-b'), bytes()];
      crop.position.x = 300; crop.lookAt(300,0,0); crop.updateMatrixWorld(true);
      paint();
      return { before, after: [cell('near-a'), cell('near-b'), bytes()] };
    })();
    const steppedAtlas = (() => {
      const narrow = Array.from({ length: 10 }, (_, i) => ({
        ...marker, id: 'narrow-' + i, center: [35 + i, 0], diameter: 15,
      }));
      const wide = Array.from({ length: 9 }, (_, i) => ({
        ...marker, id: 'wide-' + i, center: [i - 4, 0], diameter: 26,
      }));
      // Retained small caps initially occupy both old pages, including the
      // sparse tail. The next zoom needs one small page and three large ones.
      const layout = [...narrow.slice(0,8), ...wide.slice(0,8), narrow[8], wide[8], narrow[9]];
      const measure = () => ({
        center: wide.map(m => world.markers.markers.get(m.id + ':0').cell.page.cell),
        edge: narrow.map(m => world.markers.markers.get(m.id + ':0').cell.page.cell),
        pages: world.markers.atlas.pages.map(page => page.cell).sort((a,b) => a-b),
      });
      world.presentMarkers(layout, 8, { camera, width: 1600, height: 1600 });
      const before = measure();
      world.presentMarkers(layout, 11, { camera, width: 2200, height: 2200 });
      const after = measure(), previous = [...world.markers.atlas.pages];
      world.presentMarkers(layout, 11, { camera, width: 2200, height: 2200 });
      return { before, after, reused: previous.every(page => world.markers.atlas.pages.includes(page)) };
    })();
    world.presentMarkers([], 1);
    // #1792 The room and the base use identical plan-space grain.
    const swatch = (start = 70) => Array.from({ length: 60 }, (_, i) => pixel(canvas, start + i, 106));
    world.present({ ...input, paper: '#a07832', lights: [] });
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
    const baseColor = swatch();
    const grainSample = async (view, changes, start, read = () => swatch(start)) => {
      world.present({ ...input, paper: '#a07832', lights: [], ...changes });
      await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera: view }); });
      return read();
    };
    const shifted = camera.clone();
    shifted.position.x += 20;
    const panned = await grainSample(shifted, {}, 50);
    const scaled = camera.clone();
    scaled.zoom = 2;
    // At 2x, the pixel centers are a quarter-unit to the left/above
    // the original probes. Align the subpixel origin and read every
    // second sample so this still compares the identical surface points.
    scaled.position.x += .25;
    scaled.position.z += .25;
    scaled.updateProjectionMatrix();
    const rescaled = await grainSample(scaled, { cellCm: 10, visualScale: .5 }, 0,
      () => Array.from({ length: 60 }, (_, i) => pixel(canvas, 40 + i * 2, 112)));
    const contrast = await grainSample(camera, { contrastColors: { ink: '#000000', paper: '#a07832' } });
    const partition = { ...input.physical, floor: [], wallHeight: 115,
      walls: [[[[-95,-30], [95,-30], [95,30], [-95,30]]]] };
    const front = new T.OrthographicCamera(-100, 100, 100, -100, 1, 300);
    front.position.set(0, 60, 150);
    const plaster = await grainSample(front, { physical: partition });
    const cut = await grainSample(camera, { physical: partition });
    world.present({ ...input, lights: [], rooms: [{ id: 'room', color: '#a07832', opacity: 1,
      geometry: [[[[-95, -95], [-95, 95], [95, 95], [95, -95]]]] }],
      ribbons: [{ id: 'strip-1', owner: 'switch-1', path: { points: [[-25, 30], [45, 30]], closed: false }, width: 8,
        depth: 8, outline: '#222222', color: '#ffff00', opacity: 1 }] });
    const ribbonCamera = camera.clone();
    ribbonCamera.position.y = 1000;
    ribbonCamera.far = 1500;
    ribbonCamera.updateProjectionMatrix();
    ribbonCamera.updateMatrixWorld(true);
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera: ribbonCamera }); });
    const roomColor = { base: baseColor, room: swatch(), panned, rescaled, contrast, plaster, cut }, ribbonColor = pixel(canvas, 110, 130), ribbonHit = lit.pick(.55, .65);
    world.present({ ...input, lights: [] });
    const outline = { id: 'outline', members: ['outline'], outline: 'M -40 0 L 40 0', diameter: 45 };
    const paintedRim = async virtual => {
      world.presentOutlines([{ ...outline, virtual }], 25);
      await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
      return Array.from({ length: 76 }, (_, i) => [99, 100].some(y => pixel(canvas, 62 + i, y)[0] > 45));
    };
    const solidRim = await paintedRim(false), dashedRim = await paintedRim(true);
    world.presentOutlines([], 25);
    world.present({ ...input, paper: '#dddddd', lights: [] });
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
    const unshadowed = [pixel(canvas, 100, 100), pixel(canvas, 132, 100)];
    world.presentContacts(input.physical.floor, { x: -100, y: -100, w: 200, h: 200 }, [[0, 0, 40, 32, .3]]);
    await new Promise(resolve => { painted = resolve; lit.present({ scene: world.scene, camera }); });
    const shadowed = [pixel(canvas, 100, 100), pixel(canvas, 132, 100)];
    lit.dispose();
    world.dispose();

    gpu.getExtension('WEBGL_lose_context').loseContext();
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const held = cards.map(card => pixel(card.canvas, 150, 100));
    const recoveringFailures = cards.map(card => card.failures());
    const deadline = performance.now() + 6500;
    while (cards.some(card => !card.failures()) && performance.now() < deadline)
      await new Promise(resolve => requestAnimationFrame(resolve));
    return { contexts, contextsBeforePaint, pixels, picking, frames, roomHover, paintedFloor, reflectionBoundary, paintedWalls, paperHeight, windowJamb, transparentIntersection, largeRadius, ledReceivers, fallbackBelowFloor, fallbackAboveFloor, wallLighting, windowLight, revealSunlight, restoredLight, staticSize, backdropReady, backdropPixel,
      invalidBackdropReady, stairPixel, stairWithoutBackdrop, stairHit, floorLayers, worldBlending, modelBlending, markerIcon, markerBody, markerHit, markerChanged, furnitureOcclusion, unshadowed, shadowed,
      fullPixels, motionPixels, motionCanvas, motionHit, settledPixels, hollowIcon, valueInk, coincident, atlas, steppedAtlas,
      roomColor, ribbonColor, ribbonHit, solidRim, dashedRim, fading, settled, belowThreshold, withLamp, darkSun, risingSun, settingSun, disabledSun, retainedLamp, configuredRibbon,
      failures: cards.map(card => card.failures()), held, recoveringFailures };
  }, { blendBytes: [...bytes], row }).catch(error => {
    for (const message of [...new Set([...errors, ...warnings])].slice(0, 12)) console.error(message);
    throw error;
  });
  const { virtual, threshold } = evidence.reflectionBoundary;
  const reflectionOutput = process.env.HOUSEPLAN_REFLECTION_EVIDENCE;
  if (reflectionOutput) {
    mkdirSync(reflectionOutput, { recursive: true });
    for (const [name, result] of Object.entries(evidence.reflectionBoundary))
      writeFileSync(join(reflectionOutput, `reflection-${name}.png`), Buffer.from(result.screenshot, 'base64'));
    writeFileSync(join(reflectionOutput, 'reflection-samples.json'), JSON.stringify({ virtual: virtual.samples, threshold: threshold.samples }));
  }
  const tone = ([r, , b]) => r - b;
  assert.equal(virtual.sameProbe, true, 'the virtual boundary has one probe');
  assert.equal(threshold.sameProbe, false, 'a real masonry wall keeps two probes');
  const virtualLine = virtual.samples.map(tone), thresholdLine = threshold.samples.map(tone);
  assert.ok(Math.abs(virtualLine[29] - virtualLine[30]) <= 3, 'no abrupt edge along the virtual boundary');
  assert.ok(thresholdLine[0] > thresholdLine[30] + 4 && thresholdLine[60] < thresholdLine[30] - 4,
    'threshold transitions from the warm probe to the cool one: ' + JSON.stringify(thresholdLine));
  const blend = thresholdLine.slice(19, 42);
  assert.ok(blend.every((sample, index) => !index || Math.abs(sample - blend[index - 1]) <= 3),
    'both halves of the threshold join with a continuous colour ramp: ' + JSON.stringify(blend));
  assert.deepEqual(errors, []);
  assert.deepEqual(evidence.furnitureOcclusion.opaque, ['imported', 'stock'].map(kind => ({
    kind, behind: Array.from({ length: 2 }, () => ({ matchesModel: true, hit: null })),
    partial: [null, 'vacuum:robot', null], inFront: ['vacuum:robot', 'thermometer'], largerHit: [null, 'vacuum:robot'],
    batches: kind === 'stock' ? 1 : 0,
  })), 'opaque imported and batched stock models occlude both GPU markers and hits');
  assert.deepEqual(evidence.furnitureOcclusion.cutout, ['vacuum:robot', null], 'cutout holes and solid pixels have different hit targets');
  assert.deepEqual(evidence.furnitureOcclusion.glass, ['vacuum:robot', 'thermometer'], 'blended glass preserves device interaction');
  assert.equal(evidence.contextsBeforePaint, 0, 'mounting viewports does not allocate WebGL');
  assert.equal(evidence.contexts, 1, 'cards with and without models share one viewport renderer');
  assert.deepEqual(evidence.picking, Array.from({ length: 6 }, (_, i) => [null, 'card-' + i]));
  assert.deepEqual(evidence.pixels, [[255, 0, 0, 255], ...Array.from({ length: 5 }, () => [0, 255, 0, 255])]);
  assert.deepEqual(evidence.held, evidence.pixels);
  assert.deepEqual(evidence.recoveringFailures, [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(evidence.failures, [1, 1, 1, 1, 1, 1]);
  assert.deepEqual(evidence.staticSize, [200, 200]);
  assert.equal(evidence.backdropReady, true);
  const [beforeHover, hovered, afterHover] = evidence.roomHover;
  assert.ok(hovered[0][0] < beforeHover[0][0] - 20, 'the hovered clean floor is visibly shaded');
  assert.deepEqual(hovered.slice(1,3), beforeHover.slice(1,3), 'holes and neighboring floors are not filled');
  assert.ok(hovered[3][0] > hovered[3][1] + 50 && Math.abs(hovered[4][0] - hovered[4][1]) < 2,
    'the accent follows the contour and does not bridge a gap');
  assert.deepEqual(afterHover, beforeHover, 'leave removes the complete hover layer');
  assert.deepEqual(evidence.backdropPixel, [18, 52, 254, 255]);
  assert.equal(evidence.invalidBackdropReady, false);
  assert.ok(evidence.stairWithoutBackdrop[1] > 50, 'the pale tread has visible fill');
  assert.ok(evidence.stairPixel[2] - evidence.stairWithoutBackdrop[2] > 65, 'the stair transmits what is behind its tread');
  assert.equal(evidence.stairHit, 'stair:stairs');
  assert.deepEqual(evidence.floorLayers.map(({ area, ...result }) => result), [true, false, false, true, true].map(enabled =>
    ({ enabled, hit: 'stair:stairs', matches: true })));
  for (const { enabled, area } of evidence.floorLayers) {
    // The 97 x 144 room has a 20 x 20 hole. Preserve that hole and a narrow edge overlap.
    assert.ok(enabled ? area >= 40000 - 97 * 144 + 400 && area < 26800 : area === 40000, 'lit base area ' + area);
  }
  const over = (near, far) => {
    const n = near[3] / 255, f = far[3] / 255, a = n + f * (1 - n);
    return near.slice(0, 3).map((channel, i) => (channel * n + far[i] * f * (1 - n)) / a).concat(255 * a);
  };
  const error = (actual, expected) => Math.hypot(...expected.map((value, channel) => actual[channel] - value));
  for (const [physical, views] of evidence.modelBlending.entries()) {
    assert.equal(views.length, 2);
    for (const [angle, view] of views.entries()) {
      assert.equal(view.physical, !!physical, 'wall blending preserves the selected material');
      assert.ok(view.partitioned && view.shader && view.shadowExcluded && view.texture === 2 && view.vertexAlpha === 4,
        'native GLB is composited by the architecture pass: ' + JSON.stringify(view));
      assert.ok(view.bare.every(pixel => pixel[0] > pixel[2] && pixel[3] > 40 && pixel[3] < 250),
        'GLB texture and vertex alpha paint both samples before the wall: ' + JSON.stringify(view));
      const [red, amber] = view.bare;
      assert.ok(amber[1] - red[1] > 65 && amber[3] - red[3] > 20,
        'both decoded texels and the vertex alpha gradient reach the canvas: ' + JSON.stringify(view));
      for (let i = 0; i < view.inkBlend.length; i++) {
        const pixel = view.inkBlend[i];
        assert.ok(pixel[2] > pixel[1] + 70 && pixel[1] > pixel[0] + 70 && Math.abs(pixel[3] - view.bare[i][3]) <= 2,
          'contrast replaces texture and vertex RGB while retaining both alpha channels: ' + JSON.stringify(view));
      }
      assert.deepEqual(view.inkMask[0], [0, 0, 0, 0], 'contrast preserves the authored cutout');
      assert.ok(view.inkMask[1][2] > view.inkMask[1][1] + 70 && view.inkMask[1][3] > 120,
        'contrast paints the surviving cutout with the line color');
      for (let side = 0; side < 2; side++) {
        const [model, wall, mixed] = [view.bare[side], view.masonry[side], view.composited[side]];
        const near = side !== angle;
        const expected = near ? over(model, wall) : over(wall, model);
        const reversed = near ? over(wall, model) : over(model, wall);
        assert.ok(wall[3] > 90 && error(mixed, expected) < 14 && error(mixed, expected) < error(mixed, reversed) / 2,
          'a 180-degree turn reverses front/back blending for the same authored points: ' + JSON.stringify(view));
      }
    }
  }
  const { forward, rear, step, composite, picked, included, glassTracked, stillActive, solidTube, hadPhysicalPickSource } = evidence.worldBlending;
  assert.ok([forward, rear, step].every(layer => layer[3] > 0 && layer[3] < 255),
    'all three independent depth samples must be translucent: ' + JSON.stringify(evidence.worldBlending));
  assert.ok(composite.every((channel, i) => Math.abs(channel - over(forward, over(step, rear))[i]) <= 5),
    'the near wall is in front of the stair while the far wall is behind: ' + JSON.stringify(evidence.worldBlending));
  assert.equal(picked, 'stair:stairs', 'color pass does not consume original stair pick geometry');
  assert.deepEqual(included, [true, true, false], 'translucent stairs and marker glass share wall depth; LED casing is opaque');
  assert.ok(glassTracked && stillActive && solidTube && hadPhysicalPickSource, 'unchanged glass paint is retained while an opaque ribbon repaints in place');
  assert.deepEqual(evidence.markerIcon, [255, 255, 255, 255]);
  assert.deepEqual(evidence.markerBody, [32, 80, 32, 255]);
  assert.equal(evidence.markerHit, 'thermometer');
  assert.ok(evidence.motionPixels < evidence.fullPixels, 'slow motion reduces raster work, not camera coverage');
  assert.equal(evidence.motionCanvas, evidence.fullPixels, 'icons and captions keep the full raster');
  assert.equal(evidence.motionHit, evidence.markerHit, 'the smaller raster retains native picking');
  assert.equal(evidence.settledPixels, evidence.fullPixels);
  assert.deepEqual(evidence.markerChanged, [255, 0, 0, 255]);
  assert.deepEqual(evidence.hollowIcon.center, evidence.markerBody, 'the icon retains the hole in its silhouette');
  assert.ok(evidence.hollowIcon.ink > 25 && evidence.hollowIcon.coverage > 8,
    'icon edges blend with the coloured face: ' + JSON.stringify(evidence.hollowIcon));
  assert.ok(evidence.valueInk.ink > 5 && evidence.valueInk.coverage > 8,
    'value text has both solid ink and antialiasing: ' + JSON.stringify(evidence.valueInk));
  assert.equal(evidence.hollowIcon.hit, 'thermometer');
  assert.equal(evidence.valueInk.hit, 'thermometer');
  assert.deepEqual(evidence.coincident, {
    upperOnly: true, sameWhenReordered: true, physicalHeightWins: true, hits: ['upper', 'upper', 'lower'],
  },
    'coincident devices show and pick exactly one cap with its own glyph, never a blend of both');
  assert.deepEqual(evidence.atlas.before, [1024,128,16 * 1024 * 1024], 'high density favors the centered cap under the atlas budget');
  assert.deepEqual(evidence.atlas.after, [128,1024,4 * 1024 * 1024], 'panning keeps a readable offscreen fallback and moves high density to the new crop');
  assert.deepEqual(evidence.steppedAtlas.before.pages, [256,256]);
  assert.deepEqual(evidence.steppedAtlas.after, {
    center: Array(9).fill(512), edge: Array(10).fill(256), pages: [256,512,512,512],
  }, 'fragmented old pages cannot starve the centered caps after a zoom step');
  assert.equal(evidence.steppedAtlas.reused, true, 'unchanged frames retain the reconciled pages');
  const wallFinish = evidence.paintedWalls;
  assert.ok(wallFinish.a[0] > wallFinish.a[2] * 2, 'left wall finish: ' + JSON.stringify(wallFinish));
  assert.ok(wallFinish.b[2] > wallFinish.b[0] * 2, 'right wall finish');
  assert.ok(wallFinish.top[1] > wallFinish.top[0] * 2, 'top wall finish');
  assert.ok(Math.abs(wallFinish.reset[0] - wallFinish.reset[2]) < 8, 'wall restores the default finish');
  const { plain, finish, state, forced, reset } = evidence.paintedFloor;
  assert.ok(finish[0][0] > finish[0][2] * 2, 'the left floor uses its finish');
  assert.deepEqual(finish[1], plain[1], 'a finish leaves the adjacent floor alone');
  assert.ok(state[0][2] > finish[0][2], 'the state fill appears above the finish');
  assert.ok(forced[0][0] === forced[0][2], 'forced colors do not show the finish');
  assert.deepEqual(reset, plain, 'removing the finish restores the original floor');
  assert.deepEqual(evidence.roomColor.room, evidence.roomColor.base, 'room tint and floor have the same continuous grain');
  const { room: swatch, panned, rescaled, contrast, plaster, cut } = evidence.roomColor;
  assert.deepEqual(contrast, Array(60).fill([160, 120, 50, 255]), 'system paper remains flat');
  for (const [view, sample] of [['pan',panned],['zoom and grid',rescaled]]) {
    const changes = sample.flatMap((pixel, i) => pixel.map((c, channel) => Math.abs(c - swatch[i][channel])));
    assert.ok(Math.max(...changes) <= 1, 'same physical coordinates retain the grain after ' + view + ': max delta ' + Math.max(...changes));
  }
  assert.ok(new Set(plaster.map(p => p[0])).size >= 4, 'vertical partitions show fine plaster');
  assert.equal(new Set(cut.map(p => p[0])).size, 1, 'the top cut stays solid');
  assert.equal(cut[0][3], 255);
  assert.ok(new Set(swatch.map(p => p[0])).size >= 4, 'visible grain inside a solid room');
  for (const [r,g,b,a] of swatch) {
    assert.equal(a, 255);
    assert.ok(r >= 130 && r <= 180 && Math.abs(g - r * .75) <= 2 && Math.abs(b - r * .3125) <= 4,
      'grain keeps the hue of #a07832 at ' + [r,g,b]);
  }
  const [ledR,ledG,ledB,ledA] = evidence.ribbonColor;
  assert.ok(ledR >= 180 && Math.abs(ledR-ledG) <= 1 && ledB === 0 && ledA === 255,
    'the diffuse tube retains its saturated yellow source colour: ' + JSON.stringify(evidence.ribbonColor));
  assert.equal(evidence.ribbonHit, 'switch-1');
  assert.ok(evidence.unshadowed[0][0] - evidence.shadowed[0][0] > 25, 'the contact shadow softens the floor under the anchor');
  assert.deepEqual(evidence.shadowed[1], evidence.unshadowed[1], 'the contact shadow stays local');
  assert.ok(evidence.solidRim.every(Boolean), 'a physical device draws a continuous rim');
  const gaps = evidence.dashedRim.filter((ink, i, samples) => !ink && samples[i - 1]).length;
  assert.ok(gaps >= 5 && evidence.dashedRim.filter(Boolean).length >= 25, 'a virtual device paints distinct dashes and gaps');
  assert.equal(evidence.fading.active, true);
  assert.deepEqual(evidence.fading.sources.map(({ id, intensity }) => [id, intensity]), [['lamp', .5], ['window', .4]]);
  assert.equal(evidence.settled.active, false);
  assert.deepEqual(evidence.settled.sources.map(({ id, intensity }) => [id, intensity]), [['window', .4]]);
  assert.ok(Math.abs(evidence.belowThreshold.intensity - .3) < 1e-9);
  assert.equal(evidence.belowThreshold.radius, 25, 'the previous solar footprint fades when crossing the threshold');
  assert.deepEqual(evidence.withLamp, evidence.belowThreshold, 'a lamp change never restarts the solar fade');
  assert.equal(evidence.darkSun.intensity, 0);
  assert.equal(evidence.risingSun.intensity, .2);
  assert.equal(evidence.risingSun.radius, 40, 'the new footprint appears with a smooth intensity change');
  assert.ok(evidence.settingSun.intensity > 0 && evidence.settingSun.intensity < evidence.risingSun.intensity,
    'an astronomical sunset fades a departing source');
  assert.equal(evidence.disabledSun, undefined, 'an explicit gate clears direct light immediately');
  assert.ok(evidence.retainedLamp.intensity > 0, 'the aperture gate leaves artificial light alone');
  assert.equal(evidence.configuredRibbon?.automaticRibbon, false, 'an authored height switches the optical mode immediately');
  const [unlit, red, blue] = evidence.frames;
  assert.deepEqual(evidence.paperHeight, [0,0], 'the floor has no exposed side under exterior walls');
  const revealColors = new Map();
  for (const frame of evidence.windowJamb) {
    const revealColor = revealColors.get(frame.opacity) ?? frame.center;
    revealColors.set(frame.opacity, revealColor);
    assert.ok(revealColor[0] > 75, 'the reveal stays distinct from the dark wall');
    assert.equal(revealColor[3], Math.round(255 * frame.opacity), 'the reveal inherits wall opacity');
    assert.deepEqual([frame.center, ...frame.adjacent], [revealColor, revealColor, revealColor],
      'finish at both jambs has the same fill throughout zoom: ' + JSON.stringify(frame));
  }
  for (const { direction, lens, baseline, sorted, opaque } of evidence.transparentIntersection) {
    const greenInFront = [64, 128, 0, 255], redInFront = [128, 64, 0, 255];
    const colors = direction > 0 ? [greenInFront, redInFront] : [redInFront, greenInFront];
    const expected = colors.flatMap(color => [color, color]);
    const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) <= 1);
    assert.ok(baseline.some((value, i) => !near(value, expected[i])), 'mesh-centre negative control must demonstrate wrong ordering');
    assert.ok(sorted.every((value, i) => near(value, expected[i])),
      'transparent wall must blend at fragment order from both sides: ' + JSON.stringify({ lens, direction, sorted }));
    assert.deepEqual(opaque, [18, 52, 171, 255], 'opaque geometry still occludes both transparent layers');
  }
  const { readings, edges, litFloor, shadowedFloor } = evidence.windowLight;
  console.log('Window sunlight:', JSON.stringify(evidence.windowLight));
  for (let i = 0; i < readings.length; i += 2) {
    const [darkWall, darkFloor, outside, darkRaised, darkNear] = readings[i];
    const [wall, floor, unlit, raised, near] = readings[i + 1];
    assert.ok(floor[0] > darkFloor[0] + 30, 'the window still casts a distinct spot on the floor');
    assert.deepEqual(wall, darkWall, 'sunlight does not brighten the wall under the sill');
    assert.deepEqual(unlit, outside, 'the beam stays within the floor footprint');
    assert.equal(darkRaised[0], 100, 'the raised-surface probe hits its own paint');
    assert.ok(raised[0] > darkRaised[0] + 20, 'an elevated surface receives the same direct sunlight');
    assert.deepEqual(near, darkNear, 'the physical sill leaves an unlit floor strip under the window');
  }
  assert.ok(litFloor[0] - shadowedFloor[0] > 25,
    'interior partition casts a sunlight shadow: ' + JSON.stringify({ litFloor, shadowedFloor }));
  assert.ok(edges.every(({ rms, width }) => rms < 1.0 && width > 0.75),
    'ordinary and high-zoom footprints have a straight soft edge');
  console.log('Oblique sunlight on window jambs:', JSON.stringify(evidence.revealSunlight));
  for (const { dark, direct, reverse } of evidence.revealSunlight) {
    assert.ok(direct.outsideHalf[0] - dark.outsideHalf[0] > 22,
      'oblique sunlight reaches the exterior half of its facing jamb');
    assert.deepEqual(reverse.outsideHalf, dark.outsideHalf, 'the same jamb stays dark with sun from the back');
    assert.deepEqual(direct.fascia, dark.fascia, 'the facade beside the opening stays dark');
  }
  const { baseline, lamp, ribbon, raisedRibbon, automaticRibbon, raisedAgain, disabled, back, blocked } = evidence.wallLighting;
  assert.ok(lamp[0][0] > baseline[0][0] + 20 && lamp[2][0] > baseline[2][0] + 20,
    'a lamp reaches the wall and floor: ' + JSON.stringify(evidence.wallLighting));
  assert.ok(ribbon[0][0] > baseline[0][0] + 20 && ribbon[2][0] > baseline[2][0] + 20,
    'an LED touching the wall lights both receivers: ' + JSON.stringify(evidence.wallLighting));
  assert.ok(ribbon[1][0] > baseline[1][0] && ribbon[1][0] < ribbon[0][0], 'the wall wash fades with height');
  assert.ok(raisedRibbon[1][0] > baseline[1][0] + 20, 'the wall wash follows the raised LED');
  assert.ok(raisedRibbon[0][0] > baseline[0][0] && raisedRibbon[0][0] < ribbon[0][0], 'the lower wall dims');
  assert.ok(raisedRibbon[2][0] > baseline[2][0] && raisedRibbon[2][0] < ribbon[2][0], 'raising the LED dims the floor');
  assert.deepEqual(automaticRibbon, raisedRibbon, 'Auto and explicit LED heights use the same spatial radius');
  assert.deepEqual(raisedAgain, raisedRibbon, 'restoring an explicit LED height preserves the same light');
  assert.deepEqual(disabled, baseline, 'disabled room receivers stay dark');
  assert.deepEqual(blocked, back, 'opaque wall blocks both sources');
  assert.ok(evidence.largeRadius[0][0] > 100, 'the near side of a closed opening remains lit at a large radius');
  assert.deepEqual(evidence.largeRadius[1], unlit[1], 'a large radius must not smear the optical mask across the opening');
  assert.ok(evidence.restoredLight.initialPaints > 0, 'the initial dark floor is painted');
  assert.equal(evidence.restoredLight.litWitness, true, 'the reference lamp visibly lights the floor');
  assert.equal(evidence.restoredLight.held, true, 'hidden light changes do not paint');
  assert.equal(evidence.restoredLight.turnedOn, true, 'returning before the fade ends resumes it with no new state updates');
  assert.equal(evidence.restoredLight.turnedOff, true, 'returning after the fade ends paints the final dark floor');
  assert.deepEqual(red[1], unlit[1], 'the planar optical mask keeps the adjacent room dark');
  const receivers = evidence.ledReceivers;
  assert.ok(receivers.all.every((pixel,i) => pixel[1] > receivers.dark[i][1] + 30),
    'the unrestricted physical LED lights both rooms: ' + JSON.stringify(receivers));
  assert.deepEqual(evidence.fallbackBelowFloor, receivers.dark, 'a solid floor blocks a below-floor LED even without depth maps');
  assert.ok(evidence.fallbackAboveFloor[1][1] > receivers.dark[1][1] + 30, 'the same fallback lights the top from above the floor');
  assert.deepEqual(receivers.restricted, [receivers.dark[0], receivers.all[1]],
    'room preferences suppress only the disallowed receiver: ' + JSON.stringify(receivers));
  assert.ok(red[2][0] > 100, 'a short radius reaches the floor inside its spatial footprint');
  assert.ok(red[3][0] > unlit[3][0] && red[3][0] < red[2][0],
    'beyond the nominal power radius the floor stays lit with weaker intensity: ' + JSON.stringify({red,unlit}));
  assert.ok(red[4][1] > 100, 'the LED lights the floor along its path');
  assert.ok(blue[0][2] > 160 && blue[0][0] === unlit[0][0], 'changing the state recolors the lit area');
  const highDpi = watchPage(await browser.newPage({ deviceScaleFactor: 2 }));
  await serveModules(highDpi);
  const receiverEdge = await highDpi.evaluate(async () => {
    const T = await import('http://plan-3d.test/engine.js');
    const { Plan3dViewport } = await import('http://plan-3d.test/viewport.js');
    const { Plan3dWorld } = await import('http://plan-3d.test/world.js');
    const { computeIsoSunLights } = await import('http://plan-3d.test/solar.js');
    // The sun illuminates toward +Z. The receiving boundary slopes across
    // that beam, well away from its lateral edge and the aperture height cut.
    const slope = -44 / 120, edgeAt = z => 60 + slope * z, z = 55;
    const [beam] = computeIsoSunLights({
      rooms: [{ id: 'host', poly: [[-90, 0], [60, 0], [16, 120], [-90, 120]] }],
      windows: [{ id: 'window', x: -15, y: 0, angle: 0, length: 150 }],
      azimuth: 0, elevation: 30, northDeg: 0, wallHeight: 70,
      sillHeightByOpening: { window: 0 }, topHeightByOpening: { window: 70 },
    });
    const light = { id: beam.openingId, points: [beam.a, beam.b], height: 0, radius: 70,
      color: '#fff0ce', intensity: .72, visible: beam.receiverPaths,
      sun: { inward: beam.normal, direction: beam.direction, bottom: beam.bottom, top: beam.top } };
    const input = {
      physical: { walls: [], floor: [[[[-100, -30], [100, -30], [100, 145], [-100, 145]]]],
        openings: [], openingSurfaces: [] },
      display: { color: '#888888', opacity: 1, wallFill: { c: '#888888', a: 1 } },
      paper: '#252525', rooms: [], panels: [], furniture: [], cellCm: 5, visualScale: 1, decorWidth: 1000, decorHeight: 1000,
    };
    // A board joint can cross the 90% threshold before the penumbra.
    const { neutralGrain } = await import('http://plan-3d.test/neutral.js');
    const plan = new Plan3dWorld(document, .005, undefined, neutralGrain);
    const canvas = document.createElement('canvas');
    document.body.append(canvas);
    let painted;
    const viewport = new Plan3dViewport(canvas, () => { throw new Error('Solar receiver viewport failed'); }, () => painted());
    const context = canvas.getContext('2d');
    const render = (camera, lights) => new Promise(resolve => {
      plan.present({ ...input, lights });
      painted = resolve;
      viewport.present({ camera, scene: plan.scene });
    });
    try {
      const scales = [];
      for (const zoom of [1, 8]) {
        const half = 32 / zoom;
        const camera = new T.OrthographicCamera(-half, half, half, -half, 1, 400);
        const centre = edgeAt(z) - 1.5;
        camera.position.set(centre, 150, z);
        camera.up.set(0, 0, -1);
        camera.lookAt(centre, 0, z);
        const sample = (x, y) => [...context.getImageData(x, y, 1, 1).data];
        await render(camera, []);
        const outsideX = Math.round((.5 + Math.min(6, half * .8) / (2 * half)) * canvas.width);
        const outsideBefore = sample(outsideX, canvas.height >> 1);
        await render(camera, [light]);
        const outsideAfter = sample(outsideX, canvas.height >> 1);
        const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
        const red = (col, row) => data[(row * canvas.width + col) * 4];
        const crossings = [];
        // Use the same strip in world Z at both zooms. Penumbra size varies
        // with distance from the window and is compared in world units.
        const band = Math.max(2, Math.floor(1.25 * canvas.height / (2 * half)));
        for (let row = (canvas.height >> 1) - band; row < (canvas.height >> 1) + band; row++) {
          const high = red(6, row), low = red(canvas.width - 7, row);
          if (high - low < 40) throw Error('Diagonal solar receiver lacks contrast');
          const crossing = f => {
            const target = low + f * (high - low);
            for (let col = 7; col < canvas.width - 6; col++) {
              const a = red(col - 1, row), b = red(col, row);
              if (a > target && b <= target) return col - 1 + (a - target) / (a - b);
            }
            throw Error('Diagonal solar receiver edge is missing');
          };
          crossings.push([row, crossing(.5), crossing(.1) - crossing(.9)]);
        }
        const average = column => crossings.reduce((sum, point) => sum + point[column], 0) / crossings.length;
        const rowMean = average(0), colMean = average(1);
        const fit = crossings.reduce((sum, [row, col]) => sum + (row - rowMean) * (col - colMean), 0)
          / crossings.reduce((sum, [row]) => sum + (row - rowMean) ** 2, 0);
        const rms = Math.sqrt(crossings.reduce((sum, [row, col]) =>
          sum + (col - colMean - fit * (row - rowMean)) ** 2, 0) / crossings.length);
        scales.push({ zoom, rms, width: average(2) * 2 * half / canvas.width / Math.hypot(1, slope),
          outsideBefore, outsideAfter, pixels: [canvas.width, canvas.height] });
      }
      return { dpr: devicePixelRatio, scales };
    } finally {
      viewport.dispose();
      plan.dispose();
    }
  });
  await highDpi.close();
  console.log('Diagonal solar receiver:', JSON.stringify(receiverEdge));
  assert.equal(receiverEdge.dpr, 2);
  for (const { rms, width, outsideBefore, outsideAfter, pixels } of receiverEdge.scales) {
    assert.deepEqual(pixels, [400, 400]);
    assert.deepEqual(outsideAfter, outsideBefore, 'solar receiver leaves the exterior floor dark');
    assert.ok(rms < 1 && width > .75, 'diagonal receiver has a straight soft edge: ' + JSON.stringify(receiverEdge));
  }
  assert.ok(Math.abs(receiverEdge.scales[0].width - receiverEdge.scales[1].width) < .35,
    'receiver softness stays in world units across zoom levels: ' + JSON.stringify(receiverEdge));
  if (await reportPageErrors()) throw new Error('Uncaught browser exception in the GPU scene');
  console.log('OK: shared WebGL2 output, covered picking, stairs, backdrop, context loss, and world-space lamp/LED light');
} finally {
  await browser?.close();
  await bundle.close();
}
