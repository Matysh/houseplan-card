/** #1670: inspect the GLSL passed to WebGL and compare both shadow renders. */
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
  shadows: 'test-build/plan-3d-physical-shadows.js',
  neutral: 'demo/helpers/plan-3d-neutral-grain.mjs',
  openings: 'test-build/iso-openings.js',
  viewport: 'test-build/plan-3d-viewport.js',
}, plugins: [nodeResolve(), json()] });
const { output } = await bundle.generate({ format: 'es', entryFileNames: '[name].js' });
await bundle.close();
const modules = new Map(output.filter(entry => entry.type === 'chunk').map(entry => ['/' + entry.fileName, entry.code]));
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  if (requirePinnedBrowser('GLSL shadow parity')) await enforcePinnedBrowser(browser, chromium);
  const page = watchPage(await browser.newPage());
  await page.route('http://shadow-shader.test/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html>' });
    const body = modules.get(path);
    return route.fulfill(body ? { contentType: 'text/javascript', body } : { status: 404 });
  });
  await page.goto('http://shadow-shader.test/');
  const evidence = await page.evaluate(async () => {
    const T = await import('http://shadow-shader.test/engine.js');
    const { Plan3dWorld, plan3dStartupShaderScene } = await import('http://shadow-shader.test/world.js');
    const { Plan3dViewport } = await import('http://shadow-shader.test/viewport.js');
    const { buildIsoOpeningBasis, projectIsoOpeningStructure } = await import('http://shadow-shader.test/openings.js');
    const { Plan3dPhysicalShadows, PHYSICAL_SHADOW_GLSL } = await import('http://shadow-shader.test/shadows.js');
    const size = 256;
    const window = buildIsoOpeningBasis({ id: 'sun-window', sourceIndex: 0, type: 'window', x: 0, y: 0,
      angle: 0, length: 48, sill_height_cm: 19, height_cm: 31,
      flipH: false, flipV: false, face: { ox: 0, oy: 5, cm: 12, side: 1 } }, 50);
    const rect = (x1, z1, x2, z2) => [[[x1, z1], [x2, z1], [x2, z2], [x1, z2]]];
    const worldInput = {
      physical: { walls: [rect(-65, -5, -24, 5), rect(24, -5, 65, 5), rect(-25, 27, 25, 33)],
        floor: [rect(-100, -100, 100, 100)], openings: [window],
        openingSurfaces: projectIsoOpeningStructure(window, undefined, true).map(face => ({ ...face, id: window.id })) },
      display: { color: '#888888', opacity: 1, wallTransparency3d: 0, wallFill: { c: '#515151', a: .6 } },
      paper: '#101010', rooms: [], panels: [], furniture: [], cellCm: 5, visualScale: 1, decorWidth: 1000, decorHeight: 1000,
    };
    const lamp = { points: [[-16, 48]], height: 65, radius: 150, color: '#ffac50', intensity: .8,
      visible: ['M -100 -100 H 100 V 100 H -100 Z'] };
    const sun = { points: [[-24, 5], [24, 5]], height: 50, radius: 160, color: '#ffe9b4', intensity: .62,
      visible: ['M -65 -5 L 95 -5 L 95 115 L -65 115 Z'],
      sun: { inward: [0, 1], direction: [-44, 50, -95], bottom: 19, top: 50 } };
    const camera = new T.OrthographicCamera(-63, 63, 63, -63, 1, 400);
    camera.position.set(48, 105, 163);
    camera.lookAt(0, 9, 28);
    const disk = Array.from({ length: 32 }, (_, i) => {
      const a = i * 2.399963229728653, r = Math.sqrt((i + .5) / 32);
      return `vec2(${(Math.cos(a) * r).toFixed(8)},${(Math.sin(a) * r).toFixed(8)})`;
    }).join(',');
    const arrayConstructor = /\b[a-z_]\w*\s*\[\s*\d*\s*\]\s*\(/i;
    const has = (source, name) => new RegExp(`^\\s*#define ${name}\\b`, 'm').test(source);

    // Exercise both production paths against 32 independent bilinear taps.
    // Two copies of a noisy tile bordered by different depths expose slot
    // rounding and any crossing into adjacent atlas tiles.
    function pointFilter(reduced = false) {
      const n = 32, width = 3*n;
      const data = new Uint8Array(width*width);
      for (let y=0;y<width;y++) for (let x=0;x<width;x++) {
        const col=Math.floor(x/n), row=Math.floor(y/n);
        data[y*width+x] = col === row && col !== 1 ? ((x%n)*59 + (y%n)*133) % 256 : col>row ? 0 : 255;
      }
      const atlas = new T.DataTexture(data,width,width,T.RedFormat);
      atlas.needsUpdate = true;
      const shadow = new Plan3dPhysicalShadows();
      const uniforms = shadow.uniforms;
      uniforms.uHpShadowTexel.value = 1/width;
      uniforms.uHpShadowAtlas.value = atlas;
      const canvas = document.createElement('canvas');
      const renderer = new T.WebGLRenderer({canvas,alpha:true});
      renderer.setSize(size,size,false);
      const gl = renderer.getContext();
      const material = new T.ShaderMaterial({ uniforms,
        defines: reduced ? { HP_REDUCED_MODEL_POINT_SHADOWS: 1 } : {},
        vertexShader: 'void main() { gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader: `
          int cachedReads=0;
          int taps=0;
          vec4 counted(sampler2D atlas, ivec2 pixel, int lod) {
            cachedReads++;
            return texelFetch(atlas,pixel,lod);
          }
        ` + PHYSICAL_SHADOW_GLSL
          .replaceAll('texelFetch(uHpShadowAtlas,', 'counted(uHpShadowAtlas,')
          .replace('sum+=hpPointTap(', 'taps++; sum+=hpPointTap(')
          .replace('sum+=mix(rows.x,rows.y,fraction.y);', 'taps++; sum+=mix(rows.x,rows.y,fraction.y);') + `
          void main() {
            vec2 tile=vec2(1./3.);
            vec2 uv=tile*(gl_FragCoord.xy-.5)/255.;
            float r=gl_FragCoord.x<85.?1.75:gl_FragCoord.x<170.?2.:2.25;
            vec2 radius=vec2(r, mod(gl_FragCoord.y-.5,3.)==0. ? 0. : r)*uHpShadowTexel;
            vec2 slope=vec2(.73,-.45);
            float reference=0.;
            for (int i=0;i<${reduced ? 8 : 32};i++)
              reference+=hpPointTap(vec2(0.),tile,uv,uHpShadowFilter[i]*radius*${reduced ? '2.' : '1.'},slope,.52,.008);
            float a=hpPointFilter(vec2(0.),tile,uv,radius,slope,.52,.008);
            bool wrongPath=cachedReads!=(${reduced ? '0' : 'r<=2.?36:0'}) || taps!=${reduced ? 8 : 32};
            float b=hpPointFilter(2.*tile,tile,uv,radius,slope,.52,.008);
            gl_FragColor=vec4(float(abs(a-reference/${reduced ? 8 : 32}.)>1.e-6),float(a!=b),a,float(!wrongPath));
          }`,
      });
      const plane = new T.Mesh(new T.PlaneGeometry(2,2),material);
      plane.frustumCulled = false;
      const scene = new T.Scene();
      scene.add(plane);
      try {
        renderer.render(scene,camera);
        const rgba = new Uint8Array(size*size*4);
        gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
        let mismatch=0, moved=0, mixed=0, wrongPath=0;
        for (let i=0;i<rgba.length;i+=4) {
          if (!rgba[i+3]) wrongPath++;
          if (rgba[i]) mismatch++;
          if (rgba[i+1]) moved++;
          if (rgba[i+2]>0 && rgba[i+2]<255) mixed++;
        }
        return { mismatch, moved, mixed, wrongPath };
      } finally {
        plane.geometry.dispose(); material.dispose(); atlas.dispose(); shadow.dispose();
        renderer.dispose(); renderer.forceContextLoss();
      }
    }
    // #1836: an unoccluded wall spans the central and side cube faces.
    // Compare the actual depth test with the same frame without casters.
    function wallProbe(lowPrecision) {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', { antialias:false });
      const storage = gl.texStorage2D.bind(gl);
      let reduced = 0;
      if (lowPrecision) gl.texStorage2D = (target, levels, format, w, h) => {
        if (format === gl.DEPTH_COMPONENT24 || format === gl.DEPTH_COMPONENT32F) {
          format = gl.DEPTH_COMPONENT16;
          reduced++;
        }
        storage(target, levels, format, w, h);
      };
      const renderer = new T.WebGLRenderer({canvas, context:gl});
      renderer.setSize(size,size,false);
      const world = new Plan3dWorld(document,.005);
      const input = { ...worldInput, physical:{walls:[rect(-100,-10,100,0)],floor:[rect(-100,-100,100,100)],
        openings:[],openingSurfaces:[],wallHeight:140},
        // A darker baseline leaves room for the direct-light checks below.
        display:{...worldInput.display,legacyWallAppearance:{transparent:false},wallFill:{c:'#137e81',a:1}} };
      const cam = new T.OrthographicCamera(-120,120,120,-120,1,1000);
      const read = () => {
        renderer.render(world.scene,cam);
        const bytes = new Uint8Array(size*size*4);
        gl.readPixels(0,0,size,size,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
        return (x,y) => {
          const p = new T.Vector3(x,y,0).project(cam);
          return bytes[(Math.floor((1+p.y)*size/2)*size+Math.floor((1+p.x)*size/2))*4];
        };
      };
      const rows = [];
      try {
        for (const x of [-80,95]) {
          cam.position.set(x,138,260);
          cam.lookAt(0,70,0);
          world.present({...input,lights:[]});
          const off = read();
          for (const distance of [57,60]) {
            world.present({...input,lights:[{...lamp,height:110,points:[[0,distance]],intensity:1}]});
            const on = read();
            const ready = world.light.shadows.uniforms.uHpShadowsReady;
            if (!ready.value) throw Error('missing depth atlas');
            ready.value=false;
            const reference = read();
            ready.value=true;
            const samples = [[0,90],[0,30],[-85,90],[85,90],[0,110]];
            for (const [a,b] of samples) {
              const expected = reference(a,b);
              if (expected - off(a,b) < 40 || Math.abs(on(a,b) - expected) > 2)
                throw Error('wall self-shadow: '+JSON.stringify({x,distance,a,b,off:off(a,b),on:on(a,b),expected}));
              rows.push(on(a,b));
            }
          }
        }
        if (lowPrecision && !reduced) throw Error('missing 16-bit depth fixture');
        return rows.length;
      } finally { world.dispose(); renderer.dispose(); renderer.forceContextLoss(); }
    }
    const wallSamples = [wallProbe(false),wallProbe(true)];
    const filter = pointFilter();
    const reducedFilter = pointFilter(true);
    const materialProfile = () => {
      const world = new Plan3dWorld(document, .005);
      const field = world.light;
      const source = new T.MeshStandardMaterial({ color: '#999999', roughness: .25 });
      const model = field.physicalMaterial(source, 'model');
      const finish = field.physicalMaterial(source, 'finish');
      const wall = field.material({ color: '#999999' }, true);
      const lamps = [{ ...lamp, id: 'profile-lamp' }];
      const sample = material => {
        const shader = { ...(material === wall ? T.ShaderLib.basic : T.ShaderLib.standard), uniforms: {} };
        material.onBeforeCompile(shader);
        const key = material.customProgramCacheKey();
        const reduced = has(shader.fragmentShader, 'HP_REDUCED_MODEL_POINT_SHADOWS');
        if (reduced !== key.includes(':reduced-point:') || !has(shader.fragmentShader, 'HP_PHYSICAL_SHADOWS'))
          throw Error('Profile shader and program cache key disagree');
        return { version: material.version, reduced };
      };
      try {
        field.set(lamps);
        const full = [model, finish, wall].map(sample);
        field.set(lamps, undefined, ['profile-lamp']);
        const reduced = [model, finish, wall].map(sample);
        field.set(lamps);
        return { full, reduced, restored: [model, finish, wall].map(sample) };
      } finally {
        source.dispose(); model.dispose(); finish.dispose(); wall.dispose(); world.dispose();
      }
    };
    const profileMaterials = materialProfile();
    function render(reference, lateUv = false) {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2', { antialias: false, alpha: true });
      if (!gl) throw Error('WebGL2 required for shader proof');
      let constructors = 0, rewritten = 0;
      const variants = new Set(), shaderFailures = [];
      const shaderSource = gl.shaderSource.bind(gl);
      gl.shaderSource = (shader, source) => {
        const depth = has(source, 'HP_PHYSICAL_SHADOWS');
        if (reference && depth) {
          // Re-create the previous static kernel declaration in the final
          // shader only. All other code, data, camera and passes stay equal.
          const uniform = 'uniform vec2 uHpShadowFilter[32];';
          if (!source.includes(uniform)) throw Error('missing 32-point kernel uniform');
          source = source.replace(uniform, `const vec2 uHpShadowFilter[32]=vec2[32](${disk});`);
          rewritten++;
        }
        if (lateUv && source.includes('vec3 hpLit(')) {
          // Also compare the PBR result to the original unconditional BRDF.
          source = source.replace('if (!solar && dot(geometryNormal,lightDir) <= 0.0) continue;', '')
            .replace('if (visible == 0.0) continue;', '');
          // Point masks do not apply to solar or depth-mapped LED paths.
          const begin = source.indexOf('      if (!solar && !stripDepth) {', source.indexOf('      vec4 maskData = hpData(index+7);'));
          const end = source.indexOf('      vec4 optical =', begin);
          const opticalEnd = source.indexOf('      if (solar) {', end);
          if (begin < 0 || end < 0 || opticalEnd < 0 || !source.slice(begin,end).includes('texture2D(uHpMasks,maskUv)'))
            throw Error('missing early receiver mask branch');
          // Reference reads the optical parameters and emitter before the mask.
          source = source.slice(0,begin) + source.slice(end,opticalEnd) + source.slice(begin,end) + source.slice(opticalEnd);
        }
        if (arrayConstructor.test(source)) constructors++;
        if (source.includes('vec3 hpLit(')) {
          variants.add([depth ? 'depth' : 'direct', has(source, 'HP_ARCHITECTURAL_RECEIVER') ? 'wall' : 'surface',
            has(source, 'USE_MAP') ? 'map' : 'untextured', has(source, 'OPAQUE') ? 'opaque' : 'transparent'].join(':'));
        }
        shaderSource(shader, source);
      };
      const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: true });
      renderer.debug.onShaderError = (g, program, vertex, fragment) => shaderFailures.push(
        [g.getShaderInfoLog(vertex), g.getShaderInfoLog(fragment), g.getProgramInfoLog(program)]);
      renderer.setSize(size, size, false);
      const world = new Plan3dWorld(document, .005);
      const texture = new T.DataTexture(new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255,
        0, 0, 255, 255, 255, 255, 255, 255]), 2, 2, T.RGBAFormat);
      texture.needsUpdate = true;
      const a = new T.Mesh(new T.BoxGeometry(15, 11, 12), world.light.material({ map: texture }));
      const b = new T.Mesh(new T.BoxGeometry(14, 17, 15),
        world.light.material({ color: '#8faabb', opacity: .6, transparent: true }));
      a.position.set(-15, 5.5, 25);
      b.position.set(20, 8.5, 42);
      const surface = new T.MeshStandardMaterial({ normalMap: texture, normalScale: new T.Vector2(.9,-.9) });
      const mapped = new T.Mesh(new T.BoxGeometry(15,9,13), world.light.physicalMaterial(surface, 'model'));
      mapped.position.set(6,4.5,30);
      world.scene.add(a, b, mapped);
      const pixels = () => {
        renderer.render(world.scene, camera);
        const rgba = new Uint8Array(size ** 2 * 4);
        gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
        if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL render/read failed');
        return rgba;
      };
      const frames = {};
      try {
        for (const [mode, lights] of [['dark', []], ['lamp', [lamp]], ['sun', [sun]]]) {
          world.present({ ...worldInput, lights });
          frames[mode] = pixels();
          if (lights.length) {
            const ready = world.light.shadows.uniforms.uHpShadowsReady;
            if (!ready.value) throw Error(mode + ' did not prepare a depth atlas');
            ready.value = false;
            frames[`${mode}WithoutShadows`] = pixels();
            ready.value = true;
          }
        }
        return { frames, variants: [...variants], constructors, rewritten, shaderFailures };
      } finally {
        surface.dispose();
        for (const mesh of [a, b, mapped]) { mesh.geometry.dispose(); mesh.material.dispose(); }
        texture.dispose();
        world.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      }
    }

    const actual = render(false);
    // Fail on the shipped shader before constructing the reference, so this
    // assertion is also a readable pre-fix regression witness.
    if (actual.constructors) return { rejectedConstructors: actual.constructors, actual: actual.variants };
    const reference = render(true);
    const lateUv = render(false, true);
    const diff = (a, b) => {
      let count = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i] !== b[i] || a[i+1] !== b[i+1] || a[i+2] !== b[i+2] || a[i+3] !== b[i+3]) count++;
      }
      return count;
    };

    // Both texture readback and depth passes use the real browser pipeline.
    // Do not infer the amount of work from the final image alone.
    // #1792 Keep the exact atlas comparison on uniform paper.
    // Also measure the textured variant independently below.
    const { neutralGrain } = await import('http://shadow-shader.test/neutral.js');
    const atlasWorld = () => new Plan3dWorld(document, .005, undefined, neutralGrain);
    const floor = atlasWorld();
    const startup = plan3dStartupShaderScene(document);
    // Startup links what a plan with sun and lamps draws before its shadows.
    const lit = atlasWorld();
    lit.light.assumeLitVariants(false);
    const cap = lit.light.material({}, true);
    const side = lit.light.material({}, true, false, false, 'wall');
    const prepared = new Set(startup.scene.children.map(mesh => mesh.material.customProgramCacheKey()));
    const warmWalls = cap.customProgramCacheKey() !== side.customProgramCacheKey()
      && [cap, side].every(material => prepared.has(material.customProgramCacheKey()));
    cap.dispose();
    side.dispose();
    startup.dispose();
    lit.dispose();
    const viewportCanvas = document.createElement('canvas');
    // Keep repeated pixel reads on one canvas backend from the first paint.
    viewportCanvas.getContext('2d',{willReadFrequently:true});
    Object.assign(viewportCanvas.style, { width: size + 'px', height: size + 'px' });
    document.body.append(viewportCanvas);
    const failures = [];
    const viewport = new Plan3dViewport(viewportCanvas, phase => failures.push(phase), () => {});
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    let linked = 0, depth = 0, readback = 0;
    const insertCounter = (object, method, measure) => {
      const original = object[method];
      object[method] = function (...args) { measure(...args); return original.apply(this, args); };
      return () => { object[method] = original; };
    };
    const stopLink = insertCounter(WebGL2RenderingContext.prototype, 'linkProgram', () => linked++);
    const stopReadback = insertCounter(CanvasRenderingContext2D.prototype, 'getImageData', (_x, _y, w, h) => { readback += w * h; });
    let destroyDepthCounter = () => {};
    const lights = Array.from({ length: 6 }, (_, index) => ({ ...lamp, id: 'lamp-' + index,
      points: [[-25 + 10 * index, 48 + index]], color: index % 2 ? '#f49062' : '#ffe08a' }));
    const five = lights.filter((_, index) => index !== 2);
    const paint = (world, active) => {
      world.present({ ...worldInput, lights: active });
      viewport.present({ scene: world.scene, camera }, true);
    };
    const snapshot = () => viewportCanvas.getContext('2d').getImageData(0, 0, size, size).data;
    let floorDisposed = false;
    let reuse;
    const transition = {};
    const surface = new T.MeshStandardMaterial({ color: '#bd8b45', roughness: .37 });
    const accent = new T.Mesh(new T.BoxGeometry(11,14,12),floor.light.physicalMaterial(surface, 'model'));
    accent.position.set(17,7,32);
    floor.scene.add(accent);
    try {
      // #1789. Count real receiver links separately from atlas-only programs.
      // Pause the idle callback until the original dark paint is sampled.
      const nativeIdle = globalThis.requestIdleCallback;
      let idle;
      globalThis.requestIdleCallback = callback => { idle = callback; return 1; };
      try { paint(floor, []); }
      finally { globalThis.requestIdleCallback = nativeIdle; }
      const renderer = viewport.output.renderer;
      const parallel = renderer.extensions.has('KHR_parallel_shader_compile');
      const initialDark = snapshot();
      const gl = renderer.getContext();
      const receiverCount = () => renderer.info.programs.filter(p =>
        gl.getAttachedShaders(p.program)?.some(s=>gl.getShaderSource(s)?.includes('uHpShadowsReady'))).length;
      const empty = () => !floor.light.shadows.active && !floor.light.shadows.target &&
        !floor.light.shadows.uniforms.uHpShadowAtlas.value && !floor.light.shadows.uniforms.uHpShadowData.value &&
        !floor.light.shadows.uniforms.uHpShadowsReady.value;
      linked = 0;
      transition.scheduled = !!idle;
      if (parallel) idle?.();
      else {
        // SwiftShader may lack KHR. Check the submission logic separately
        // while still verifying that production did not schedule it there.
        floor.light.warmDepth(renderer,floor.scene,camera,()=>viewport.output.retainPrograms(renderer));
      }
      transition.parallel = parallel;
      transition.idleLinks = linked;
      transition.idleEmpty = empty();
      const warmed = receiverCount();
      paint(floor, []);
      transition.sameIdle = diff(initialDark,snapshot());
      paint(floor, [lamp]);
      transition.onLinks = receiverCount() - warmed;
      const firstOn = snapshot();
      transition.lightPixels = diff(initialDark,firstOn);
      const version = accent.material.version;
      linked = 0;
      paint(floor, []);
      transition.offLinks = linked;
      transition.sameDark = diff(initialDark,snapshot());
      transition.released = empty();
      paint(floor, [lamp]);
      transition.againLinks = linked;
      transition.sameLight = diff(firstOn,snapshot());
      transition.unchanged = accent.material.version === version;
      paint(floor, [sun]);
      const sunlight = snapshot();
      paint(floor, [sun,lamp]);
      paint(floor, [sun]);
      // The window regains the whole atlas in the next frame.
      while (floor.light.shadowsPending) paint(floor, [sun]);
      transition.sunPixels = diff(sunlight,snapshot());
      transition.sunActive = floor.light.shadows.uniforms.uHpShadowsReady.value;
      floor.scene.remove(accent);
      accent.geometry.dispose();
      accent.material.dispose();
      surface.dispose();
      // The same live output is used by different worlds (e.g. floor swaps).
      // Scope the depth count to nested shadow scenes, not presentation draws.
      destroyDepthCounter = insertCounter(viewport.output.renderer, 'render', scene => {
        if (scene === floor.light.shadows.scene) depth++;
      });
      const counts = active => {
        linked = depth = readback = 0;
        paint(floor, active);
        return { linked, depth, readback };
      };
      counts(five);
      const maskTile = floor.light.tile;
      const fiveBefore = snapshot();
      const inserted = counts(lights);
      const warmSix = snapshot();
      const cold = atlasWorld();
      let sameSix;
      try {
        paint(cold, lights);
        sameSix = diff(warmSix, snapshot());
      } finally { cold.dispose(); }
      const removed = counts(five);
      const sameFive = diff(fiveBefore, snapshot());

      const dimensions = [], formatPasses = [], two = lights.slice(0, 2);
      let twoBefore, sameTwo;
      counts([]);
      for (const active of [two, lights.slice(0, 3), two]) {
        formatPasses.push(counts(active).depth);
        dimensions.push(floor.light.shadows.target.width);
        if (!twoBefore) twoBefore = snapshot();
        else if (active === two) sameTwo = diff(twoBefore, snapshot());
      }

      const short = { ...lamp, id: 'short', height: 10, radius: 25, points: [[0, 38]],
        visible: ['M -20 20 L 20 20 L 20 60 L -20 60 Z'] };
      const wide = { ...lamp, id: 'wide', radius: 800, points: [[0, 38]], visible: ['M -800 -800 H 800 V 800 H -800 Z'] };
      counts([short]);
      const shortBefore = snapshot(), shortTile = floor.light.tile;
      counts([short, wide]);
      const wideTile = floor.light.tile;
      counts([short]);
      const shortAfter = floor.light.tile, sameShort = diff(shortBefore, snapshot());

      counts([]);
      counts([lights[0]]);
      counts([]);
      const firstLightAgain = counts([lights[0]]).linked;
      // Temporary pick materials and complete world materials may retire;
      // that does not make the same linked variant new to the context.
      const pickLinks = Array.from({ length: 3 }, () => {
        linked = 0;
        viewport.pick(.5, .5);
        return linked;
      });
      floor.dispose(); floorDisposed = true;
      const next = new Plan3dWorld(document, .005);
      try {
        linked = 0;
        paint(next, [lights[0]]);
        reuse = { maskTile, inserted, removed, sameFive, sameSix, dimensions, formatPasses, sameTwo,
          shortTile, wideTile, shortAfter, sameShort, firstLightAgain, pickLinks, warmFloorLinks: linked, failures };
        paint(next, five);
        paint(next, lights);
        const textured = snapshot();
        const fresh = new Plan3dWorld(document, .005);
        try {
          paint(fresh, lights);
          const reference = snapshot();
          let maxChannel = 0;
          for (let i = 0; i < reference.length; i++)
            maxChannel = Math.max(maxChannel, Math.abs(reference[i] - textured[i]));
          reuse.textured = { pixels: diff(textured, reference), maxChannel };
        } finally { fresh.dispose(); }
      } finally { next.dispose(); }
    } finally {
      destroyDepthCounter();
      stopReadback();
      stopLink();
      viewport.dispose();
      if (!floorDisposed) floor.dispose();
      viewportCanvas.remove();
    }
    return { filter, reducedFilter, profileMaterials, wallSamples, transition, warmWalls, rejectedConstructors: 0, actual: actual.variants, reference: reference.variants,
      rewritten: reference.rewritten, referenceConstructors: reference.constructors,
      errors: [...actual.shaderFailures, ...reference.shaderFailures, ...lateUv.shaderFailures],
      different: Object.fromEntries(['dark', 'lamp', 'sun'].map(mode =>
        [mode, diff(actual.frames[mode], reference.frames[mode])])),
      earlyRejectionPixels: Object.fromEntries(['dark', 'lamp', 'sun'].map(mode =>
        [mode, diff(actual.frames[mode], lateUv.frames[mode])])),
      shadowPixels: Object.fromEntries(['lamp', 'sun'].map(mode =>
        [mode, diff(actual.frames[mode], actual.frames[`${mode}WithoutShadows`])])), reuse };
  });
  assert.deepEqual(evidence.wallSamples,[20,20]);
  assert.ok(evidence.filter.mixed > 20000, JSON.stringify(evidence.filter));
  assert.equal(evidence.filter.wrongPath, 0, 'use the 36-read path only for narrow filters and all 32 taps on mixed tiles');
  assert.equal(evidence.filter.mismatch, 0, 'all 32 bilinear weights retained including grazing and wide kernels');
  assert.equal(evidence.filter.moved, 0, 'depth must not cross tile edges or change with slot');
  assert.ok(evidence.reducedFilter.mixed > 20000, JSON.stringify(evidence.reducedFilter));
  assert.equal(evidence.reducedFilter.wrongPath, 0, 'reduced shadows read eight taps at every radius');
  assert.equal(evidence.reducedFilter.mismatch, 0, 'reduced taps form an eight-point disk at the full filter radius');
  assert.equal(evidence.reducedFilter.moved, 0, 'reduced shadows stay inside their atlas tile');
  const { full, reduced, restored } = evidence.profileMaterials;
  assert.deepEqual(full.map(value => value.reduced), [false, false, false]);
  assert.deepEqual(reduced, [{ version: full[0].version + 1, reduced: true }, full[1], full[2]]);
  assert.deepEqual(restored, [{ version: full[0].version + 2, reduced: false }, full[1], full[2]]);
  assert.ok(evidence.warmWalls, 'startup covers both flat low-wall caps and plaster sides');
  assert.equal(evidence.rejectedConstructors, 0, 'GLSL sent to WebGL must contain no array constructor');
  assert.deepEqual(evidence.errors, []);
  for (const mode of ['direct', 'depth']) {
    for (const receiver of ['surface:untextured:opaque', 'wall:untextured:opaque',
      'surface:map:opaque', 'surface:untextured:transparent']) {
      assert.ok(evidence.actual.includes(`${mode}:${receiver}`), JSON.stringify(evidence));
    }
  }
  assert.deepEqual(evidence.actual, evidence.reference);
  assert.ok(evidence.rewritten >= 4);
  assert.equal(evidence.referenceConstructors, evidence.rewritten);
  assert.deepEqual(evidence.different, { dark: 0, lamp: 0, sun: 0 }, 'previous and new kernels paint the same pixels');
  assert.deepEqual(evidence.earlyRejectionPixels, { dark: 0, lamp: 0, sun: 0 },
    'earlier receiver rejection keeps the previous shader result');
  assert.ok(evidence.shadowPixels.lamp > 100 && evidence.shadowPixels.sun > 100, JSON.stringify(evidence));
  const { transition, reuse } = evidence;
  assert.equal(transition.scheduled,transition.parallel);
  assert.ok(transition.idleLinks > 0, JSON.stringify(transition));
  assert.equal(transition.onLinks,0, JSON.stringify(transition));
  assert.ok(transition.lightPixels > 100);
  for (const key of ['idleEmpty','released','unchanged','sunActive']) assert.equal(transition[key],true,key);
  for (const key of ['sameIdle','sameDark','offLinks','againLinks','sameLight','sunPixels'])
    assert.equal(transition[key],0,key);
  assert.deepEqual(reuse.failures, []);
  assert.equal(reuse.inserted.depth, 6, JSON.stringify(reuse));
  assert.equal(reuse.inserted.readback, reuse.maskTile ** 2, JSON.stringify(reuse));
  assert.equal(reuse.removed.depth, 0, JSON.stringify(reuse));
  assert.equal(reuse.removed.readback, 0, JSON.stringify(reuse));
  assert.equal(reuse.sameFive, 0, 'removing one of six lights retains the same image');
  assert.equal(reuse.sameSix, 0, 'stable physical slots paint the same pixels as a cold six-source atlas');
  assert.ok(reuse.textured.pixels <= 4 && reuse.textured.maxChannel <= 3,
    'six sources also match on wood to within isolated colour rounding ' + JSON.stringify(reuse.textured));
  assert.deepEqual(reuse.formatPasses, [12, 6, 0], 'a third light draws only its own depth, and two lights keep theirs');
  assert.deepEqual(reuse.dimensions, [2048, 2048, 2048]);
  assert.equal(reuse.sameTwo, 0, 'another light has no effect on a returned source set');
  assert.ok(reuse.shortTile < reuse.wideTile && reuse.shortTile === reuse.shortAfter, JSON.stringify(reuse));
  assert.equal(reuse.sameShort, 0);
  assert.equal(reuse.firstLightAgain, 0);
  assert.deepEqual(reuse.pickLinks.slice(1), [0, 0]);
  assert.equal(reuse.warmFloorLinks, 0);
  console.log(JSON.stringify(evidence));
} finally {
  await finish(browser);
}
