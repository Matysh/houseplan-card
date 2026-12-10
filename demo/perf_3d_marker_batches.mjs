import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { assertFreshDemoBundle } from './bundle-freshness.mjs';
import { launchColdView, reportPageErrors, requirePinnedBrowser } from './serve.mjs';
import { makeLargeHouseFixture } from './fixtures/large-house.mjs';
import { addPerf3dFurniture } from './fixtures/perf-3d-furniture.mjs';
import { testSurfaceReady } from './helpers/test-surface-ready.mjs';

// Run against any checked-out build; use the same script, browser and pinned catalog for both sides.
const arg = name => process.argv.find(item=>item.startsWith('--'+name+'='))?.slice(name.length+3);
const root = resolve(arg('target-root') ?? '.');
const plain = process.argv.includes('--plain');
requirePinnedBrowser('#1755 marker draw and raster evidence');
const trace = process.argv.includes('--trace');
const short = process.argv.includes('--short');
const framePrefix = arg('frames');
const cpu = Number(arg('cpu') ?? 4);
const artifact = arg('catalog');
assert.ok(Number.isInteger(cpu) && cpu>0);
assert.ok(plain || artifact, 'Pass the directory of the pinned furniture catalog package');
const fixture = makeLargeHouseFixture({
  floors: 2, roomsPerFloor: short ? 3 : 12, devices: short ? 12 : 120,
  openings: short ? 4 : 60, partitions: short ? 0 : 20, columns: short ? 0 : 8, decor: 0, stairs: 0,
});
const raw = plain ? null : await readFile(join(artifact, 'manifest.json'));
const manifest = raw ? JSON.parse(raw) : null;
const ref = manifest && { format: 1, version: manifest.version, sha256: createHash('sha256').update(raw).digest('hex') };
if (!plain) addPerf3dFurniture(fixture);
const floor = fixture.config.spaces[0].id;
fixture.config.settings.volumetric_view = true;

const stress = process.argv.includes('--stress');
const glass = process.argv.includes('--glass');
const glassSimple = process.argv.includes('--glass-simple');
const rich = process.argv.includes('--rich');
if (stress || glass) {
  const lower = Object.values(fixture.layout).filter(item => item.s === floor).slice(0,12);
  for (const [i,layout] of lower.entries()) {
    layout.x = .33 + i%3 * .004;
    layout.y = .32 + Math.floor(i/3)* .005;
  }
}
if (glass || glassSimple) {
  const space = fixture.config.spaces[0];
  Object.assign(space.settings,{transparent_walls_3d:true, room_opacity:.55});
  if (glass && plain) space.decor.push({id:'shelf-under-glass',kind:'furniture',symbol:'wardrobe',x:.32,y:.3,w:.07,h:.05});
}
if (rich) {
  const virtual='fixture-virtual-outline';
  fixture.layout[virtual] = {s:floor,x:.51,y:.3};
  // Use artwork already in both demo bundles; the fixture itself can seed the
  // candidate's icon pack, but cannot seed the previously bundled reference.
  fixture.config.markers.push({id:virtual,space:floor,binding:'virtual',icon:'mdi:fan',
    display:'static_icon',show_outline:true});
  const firstOnFloor=Object.values(fixture.entities).filter(item=>fixture.layout[item.device_id]?.s===floor);
  const offline=firstOnFloor.find(item=>item.entity_id.startsWith('switch.'));
  fixture.states[offline.entity_id].state='unavailable';
  const sensor=firstOnFloor.find(item=>item.entity_id.startsWith('sensor.'));
  fixture.config.markers.push({id:sensor.device_id,space:floor,binding:'device:'+sensor.device_id,
    display:'value',value_badge:{enabled:true,position:'right',source:{kind:'entity_state',entity_id:sensor.entity_id}}});
}
const { page, browser } = await launchColdView({ width: 1280, height: 800 }, 1,
  ['--enable-unsafe-swiftshader'], { reducedMotion: 'reduce', createPage: async context => {
    const target = await context.newPage();
    await target.addInitScript(() => {
      const contexts = new Set();
      const canvas = HTMLCanvasElement.prototype;
      const getContext = canvas.getContext;
      canvas.getContext = function (type, ...args) {
        const answer = getContext.call(this, type, ...args);
        if (type === 'webgl2' && answer) contexts.add(answer);
        return answer;
      };
      let draws = 0, multiDrawCalls = 0, multiDrawCount = 0;
      const gl = WebGL2RenderingContext.prototype;
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const original = gl[name];
        gl[name] = function (...args) { draws++; return original.apply(this, args); };
      }
      const getExtension = gl.getExtension, wrapped = new WeakSet();
      gl.getExtension = function (name) {
        const ext = getExtension.call(this,name);
        if (ext && name === 'WEBGL_multi_draw' && !wrapped.has(ext)) {
          wrapped.add(ext);
          for (const method of ['multiDrawArraysWEBGL','multiDrawElementsWEBGL','multiDrawArraysInstancedWEBGL','multiDrawElementsInstancedWEBGL']) {
            const original = ext[method];
            ext[method] = function(...args) {
              const drawcount = args.at(-1);
              draws += drawcount;
              multiDrawCount += drawcount;
              multiDrawCalls++;
              return original.apply(this,args);
            };
          }
        }
        return ext;
      };
      window.__hpMarkerDraws = { draws: () => draws, contexts: () => contexts.size,
        multiDraw: () => ({calls:multiDrawCalls,count:multiDrawCount}) };
    });
    return target;
  } }, resolve(root,'demo/srv'), root);

try {
  if (trace) page.on('console', message => {
    if (message.text().startsWith('[#1755]')) console.error(message.text());
  });
  const sourceSha=execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
  const build=await assertFreshDemoBundle(page,root);
  const cdp = await page.context().newCDPSession(page);
  if (cpu !== 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  const count = { modelGets: 0 };
  await page.route(/\/fixture-1755\/[a-f0-9]{64}\.(?:glb|webp|png)$/, async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (name.endsWith('.glb')) count.modelGets++;
    const body = await readFile(join(artifact, 'objects', name));
    assert.equal(createHash('sha256').update(body).digest('hex'), name.split('.')[0]);
    await route.fulfill({ status: 200, body });
  });
  await page.addScriptTag({ content: `window.__hpSurfaceReady=${testSurfaceReady.toString()};` });
  const report = await page.evaluate(async ({ fixture, floor, manifest, ref, trace, short, capture, glass, glassSimple }) => {
    const mark = (phase, value = null) => { if (trace) console.log('[#1755]', phase, JSON.stringify(value)); };
    mark('begin', { focused: document.hasFocus(), visible: document.visibilityState });
    window.__card?.remove();
    localStorage.clear();
    localStorage.setItem('houseplan_card_view_v1', JSON.stringify(Object.fromEntries(fixture.config.spaces.map(space => [space.id, 'iso']))));
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', default_floor: floor, view: 'iso', icon_size: 3.4 });
    const connection = Object.assign(new EventTarget(), {
      connected: true, subscribeEvents: async () => () => {}, subscribeMessage: async () => () => {},
    });
    const hass = {
      language: 'en', locale: { language: 'en' }, user: { id: 'perf', name: 'Synthetic benchmark', is_admin: true },
      connection, states: fixture.states, devices: fixture.devices, entities: fixture.entities, areas: fixture.areas,
      config: { unit_system: { length: 'km' } }, localize: () => null,
      formatEntityState: state => state.state, callService: async () => {},
      callWS: async message => {
        if (message.type === 'houseplan/config/get') return { config: structuredClone(fixture.config), rev: 1, can_write: true };
        if (message.type === 'houseplan/layout/get') return { layout: structuredClone(fixture.layout), rev: 1 };
        if (message.type === 'houseplan/content/sign') return { urls: Object.fromEntries(message.paths
          .filter(path => path.includes('/furniture/')).map(path => [path, '/fixture-1755/' + path.split('/').pop()])) };
        if (message.type === 'config/device_registry/list') return Object.values(fixture.devices);
        if (message.type === 'config/entity_registry/list') return Object.values(fixture.entities);
        if (message.type === 'config_entries/get') return [{ entry_id: 'perf_entry', domain: 'houseplan_perf', title: 'Synthetic fixture' }];
        if (message.type === 'manifest/list') return [{ domain: 'houseplan_perf', name: 'Performance' }];
        return { ok: true };
      },
      ...(manifest ? { fetchWithAuth: async (path, init) => {
        if (path.startsWith('/api/houseplan/furniture/catalog'))
          return Response.json({ automatic: true, loading: false, error: null, reference: ref, manifest });
        if (path.startsWith('/api/houseplan/content/furniture/') && path.endsWith('.glb'))
          return fetch('/fixture-1755/' + path.split('/').pop(), init);
        return new Response(null, { status: 404 });
      } } : {}),
    };
    document.getElementById('host').replaceChildren(card);
    card.hass = hass;
    window.__card = card;
    mark('mounted');
    const begin = performance.now();
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const deadline = begin + 40000;
    let nextNotice = begin + 3000;
    let host;
    for (;;) {
      host = card._plan3dHost;
      const ready = window.__hpSurfaceReady(card) && host?.canvas?.hasAttribute('data-hp-plan-3d-ready')
        && host?.viewport.painted?.complete && !host?.light.blends.size
        && (!manifest || host?.world?.labModels?.group.children.length === 52);
      if (ready) break;
      if (trace && performance.now() >= nextNotice) {
        mark('waiting', {
          ms: Math.round(performance.now() - begin), view: card._renderProjection,
          booting: card._booting, limit: card._floorPreparation?.pending,
          complete: host?.viewport.painted?.complete, fades: host?.light.blends.size,
          placements: host?.world?.labModels?.group.children.length ?? null,
        });
        nextNotice += 3000;
      }
      if (performance.now() > deadline) throw Error(JSON.stringify({
        message: 'Fixture did not produce the requested full scene',
        view: card._renderProjection, complete: host?.viewport.painted?.complete,
        placements: host?.world?.labModels?.group.children.length ?? null,
        catalogue: card._furnitureCatalog?.available, fallback: card._plan3dFailure,
      }));
      await delay(50);
    }
    mark('ready');
    await frame();
    const renderer = host.viewport.output.renderer;
    const render = renderer.render;
    const samples = [];
    const world = host.world;
    if (glass && !world.transparency.mesh) throw Error('Fixture did not activate real BSP');
    if (glassSimple && (world.transparencyEnabled || world.transparency.mesh || !host.input?.display?.transparentWalls3d &&
        card._serverCfg.spaces[0].settings.transparent_walls_3d !== true)) throw Error('Fixture is not the glass-without-BSP branch');
    const sources = [...world.markers.markers.values()].map(item => item.body);
    const originalDirect = renderer.renderBufferDirect;
    const containsObject = (group, item) => {
      for (let cursor = item; cursor; cursor = cursor.parent) if (cursor === group) return true;
      return false;
    };
    let activeBreakdown = null;
    let activeCatalog = null;
    renderer.renderBufferDirect = function(...args) {
      const [,scene,,material,object] = args;
      const before = window.__hpMarkerDraws.draws();
      try { return originalDirect.apply(this,args); }
      finally {
        if (activeBreakdown && scene === host.frame.scene) {
          const calls = window.__hpMarkerDraws.draws() - before;
          if (containsObject(world.labModels.group,object) || containsObject(world.labModels.stockBatches,object)) {
            const reason = containsObject(world.labModels.stockBatches,object) ? 'batch' : material.transparent ? 'blendOrOpacity'
              : material.alphaMap || material.alphaTest ? 'alphaMask' : material.map ? 'mapOrPattern'
              : material.vertexColors ? 'otherLitOrSingleton' : 'unlitOrContrast';
            activeBreakdown.catalog += calls;
            activeCatalog[reason] = (activeCatalog[reason] ?? 0) + calls;
          } else if (containsObject(world.markers.group,object)) activeBreakdown.markers += calls;
          else if (containsObject(world.markerGlass,object) || object.userData.plan3dBatchKind === 'outline') activeBreakdown.outlines += calls;
          else if (object === world.transparency.mesh) activeBreakdown.bsp += calls;
        }
      }
    };
    renderer.render = function (...args) {
      const observed = args[0] === host.frame.scene;
      const start = performance.now(), before = window.__hpMarkerDraws.draws();
      if (observed) {
        activeBreakdown = { catalog: 0, markers: 0, outlines: 0, bsp: 0 };
        activeCatalog = {};
      }
      try { return render.apply(this, args); }
      finally {
        if (observed) {
          const commands = window.__hpMarkerDraws.draws() - before;
          const other = commands - Object.values(activeBreakdown).reduce((a, b) => a + b, 0);
          samples.push({ commands, ...activeBreakdown, other, catalogReasons: activeCatalog, rendererMs: +(performance.now() - start).toFixed(2) });
          activeBreakdown = null;
        }
      }
    };
    const gl = renderer.getContext();
    const debugRenderer = gl.getExtension('WEBGL_debug_renderer_info');
    const sceneSnapshot = () => ({
      furniture: host.world.labModels.group.children.length,
      batches: host.world.labModels.stockBatches.children.length,
      markers: host.paintedMarkers.length,
      markerFaces: host.paintedMarkers.reduce((n, item) => n + item.faces.length, 0),
      markerState: sources.reduce((t,body) => {
        const material = body.material[0];
        const mode = material.transparent ? 'blend' : 'opaque';
        const key = [mode,material.polygonOffsetUnits,material.map?.id ?? 'solid'].join('/');
        t[key] = (t[key] ?? 0)+1;
        return t;
      },{}),
      contextCount: window.__hpMarkerDraws.contexts(),
      renderer: gl.getParameter(debugRenderer?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
      stencil:gl.getContextAttributes().stencil,
      bspActive:!!world.transparency.mesh,
      multiDrawExtension:!!gl.getExtension('WEBGL_multi_draw'),
      multiDraw:window.__hpMarkerDraws.multiDraw(),
      dpr: devicePixelRatio,
    });
    try {
      const attempts = short ? 2 : 7;
      for (let i = 0; i < attempts; i++) {
        host.viewport.present({ ...host.frame }, true);
        await frame();
        mark('settled', samples.at(-1));
      }
      const settled = samples.splice(0);
      if (settled.length !== attempts) throw Error('Unexpected count of steady scene passes: ' + JSON.stringify(settled));
      const presetPng = capture ? host.canvas.toDataURL('image/png') : undefined;
      const before = host.viewport.painted.camera.position.toArray();
      for (let i = 0; i < attempts; i++) { host.navigate('orbit', 6, 2); await frame(); await frame(); }
      mark('orbit', samples.length);
      const after = host.viewport.painted.camera.position.toArray();
      if (!before.some((value, i) => value !== after[i])) throw Error('Benchmark did not move the camera');
      const orbit= samples.slice(),orbitPng=capture?host.canvas.toDataURL('image/png'):undefined;
      const camera=host.viewport.painted.camera;
      const orbitPose={position:after,matrix:camera.matrixWorld.elements,projection:camera.projectionMatrix.elements,
        canvas:[host.canvas.width,host.canvas.height],frameMotion:host.viewport.painted.motion};
      if (orbit.length !== attempts) throw Error('Unexpected orbit frame count: '+orbit.length);
      const matrixFloats=world.markers.batches?.group.children.reduce((sum,mesh)=>
        sum+mesh.geometry.getAttribute('hpMarkerSlot').array.at(-1)+1,0) ?? 0;
      return { ...sceneSnapshot(), settled, orbit, presetPng,orbitPng,orbitPose,markerMatrixBytes:matrixFloats*64 };
    } finally { renderer.render = render; renderer.renderBufferDirect = originalDirect; }
  }, { floor, fixture, manifest, ref, trace, short, capture: !!framePrefix, glass, glassSimple });
  if (framePrefix) {
    for (const [pose, key] of [['preset', 'presetPng'], ['orbit', 'orbitPng']]) {
      await writeFile(`${framePrefix}-${pose}.png`, Buffer.from(report[key].split(',')[1], 'base64'));
      delete report[key];
    }
  }
  console.log(JSON.stringify({sourceSha,build,browser:browser.version(),viewport:[1280,800],cpu,catalog:ref,...count,...report},null,2));
  assert.ok(report.markers > 0 && report.orbit.length > 0);
  assert.equal(report.furniture, plain ? 0 : 52);
  if (!plain) assert.ok(count.modelGets > 0, 'must fetch catalog GLBs, not generate fallbacks');
  assert.equal(await reportPageErrors(),false);
} finally {
  await browser.close();
}
