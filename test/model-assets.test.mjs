import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4, OrthographicCamera, MeshBasicMaterial, ShaderLib, Texture } from 'three';
import { Plan3dLightField } from '../test-build/plan-3d-light-field.js';
import { modelBudget, readModelAssets, ensureModelViews, modelViewsReady, loadedModelAssets, modelStatus,
  clearModelViews, modelViewFailures, ownModelAsset, resumeModelViews, prepareFloorModels } from '../test-build/model-assets.js';
import { decodeModelAsset, LabModelWorld } from '../test-build/lab-models.js';
import { RENDER_UNITS_PER_CM } from '../test-build/physical-coordinates.js';
import { modelGlbFixture } from '../demo/helpers/model-glb-fixture.mjs';

const testProjection = RENDER_UNITS_PER_CM / 5;

test('#1627 the catalog accepts exact GLB paths and bounded canonical metrics', () => {
  const { row } = modelGlbFixture();
  assert.deepEqual(readModelAssets({ assets: [row] }), [row]);
  assert.deepEqual(readModelAssets({ assets: [
    { ...row, url: row.url + '?external=true' },
    { ...row, model: { ...row.model, packets: 129 } },
    { ...row, model: { ...row.model, max: [0,1.2,.75] } },
    { ...row, mime: 'image/png' },
  ] }), []);
});

test('#1627 saved placement order charges every draw and counts shared textures once', () => {
  const { row } = modelGlbFixture();
  const hashes = ['1', '2', '3', '4'].map(value => value.repeat(64));
  const rows = hashes.map((asset_id, i) => [asset_id, {
    ...row, asset_id, model: { ...row.model, triangles: 100000, texels: 8_000_000, packets: [40, 128, 60, 20][i] },
  }]);
  const shapes = [
    { id: 'first', asset_id: hashes[0] },
    { id: 'same', asset_id: hashes[0] },
    { id: 'over', asset_id: hashes[1] },
    { id: 'later', asset_id: hashes[2] },
    { id: 'last', asset_id: hashes[3] },
    { id: 'missing', asset_id: 'x' },
  ];
  assert.deepEqual([...modelBudget(shapes, new Map(rows))], [
    ['first', 'pending'], ['same', 'pending'], ['over', 'over-budget'], ['later', 'pending'],
    ['last', 'pending'], ['missing', 'missing'],
  ]);
});

test('returning to a floor reuses decoded models synchronously and clears them with authority', async t => {
  const { row, bytes } = modelGlbFixture();
  let fetches = 0, updated;
  t.mock.method(globalThis, 'fetch', async () => { fetches++; return new Response(bytes); });
  const documentBefore = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const locationBefore = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { baseURI: 'http://lab/' } });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'http://lab' } });
  t.after(() => {
    if (documentBefore) Object.defineProperty(globalThis, 'document', documentBefore); else delete globalThis.document;
    if (locationBefore) Object.defineProperty(globalThis, 'location', locationBefore); else delete globalThis.location;
  });
  const host = { planHost: { authorityKey: 'session-a',
    environment: { ready: true, permissions: { read: true } },
    content: { resolveAssets: async () => ({ assets: [row] }), resolve: async () => ({ [row.url]: row.url }) },
  }, requestUpdate: () => updated?.() };
  t.after(() => clearModelViews(host));
  const shapes = [{ id: 'm', asset_id: row.asset_id }];
  const firstPaint = new Promise(resolve => { updated = resolve; });
  ensureModelViews(host, shapes);
  assert.equal(modelViewsReady(host, shapes), false);
  await firstPaint;
  const asset = loadedModelAssets(host).get(row.asset_id);
  assert.ok(asset);
  let disposals = 0;
  asset.scene.traverse(mesh => { if (mesh.isMesh) mesh.geometry.addEventListener('dispose', () => disposals++); });
  const releaseRenderer = ownModelAsset(asset);
  ensureModelViews(host, []);
  assert.equal(disposals, 0, 'leaving the floor keeps its decoded content warm');
  ensureModelViews(host, shapes);
  assert.equal(modelViewsReady(host, shapes), true, 'no late decode/update on warm entry');
  assert.equal(loadedModelAssets(host).get(row.asset_id), asset);
  assert.equal(fetches, 1);
  ensureModelViews(host, []);
  host.planHost.authorityKey = 'session-b';
  assert.equal(modelViewsReady(host, shapes), false, 'a different authority cannot reuse this cache');
  assert.equal(disposals, 0, 'an outgoing renderer keeps its own reference');
  releaseRenderer();
  assert.equal(disposals, 1, 'last owner releases the old geometry');

  // Three inactive 8M-texel assets exceed the 16M cache allowance. The oldest
  // one must leave while the two recent models remain immediately reusable.
  const rows = ['a', 'b', 'c'].map(char => {
    const asset_id = char.repeat(64);
    return { ...row, asset_id, url: `/api/houseplan/content/assets/_/${asset_id}.glb`,
      model: { ...row.model, texels: 8_000_000 } };
  });
  host.planHost.content.resolveAssets = async () => ({ assets: rows });
  host.planHost.content.resolve = async paths => Object.fromEntries(paths.map(path => [path, path]));
  const released = [0, 0, 0];
  for (const [i, record] of rows.entries()) {
    const ready = new Promise(resolve => { updated = resolve; });
    ensureModelViews(host, [{ id: `m${i}`, asset_id: record.asset_id }]);
    await ready;
    loadedModelAssets(host).get(record.asset_id).scene.traverse(mesh => {
      if (mesh.isMesh) mesh.geometry.addEventListener('dispose', () => released[i]++);
    });
    ensureModelViews(host, []);
  }
  assert.deepEqual(released, [1, 0, 0], 'inactive cache evicts oldest decoded content at its budget');
  const recent = [{ id: 'm2', asset_id: rows[2].asset_id }];
  ensureModelViews(host, recent);
  assert.equal(modelViewsReady(host, recent), true);
  assert.equal(fetches, 4, 'recent model does not fetch again');
});

test('#2162 a neighbour floor is prepared without the one model that does not load', async t => {
  const { row, bytes } = modelGlbFixture();
  const broken = { ...row, asset_id: 'b'.repeat(64), url: row.url.replace(row.asset_id, 'b'.repeat(64)) };
  t.mock.method(globalThis, 'fetch', async url =>
    String(url).includes(broken.asset_id) ? new Response(null, { status: 404 }) : new Response(bytes));
  const before = ['document', 'location'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]);
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { baseURI: 'http://lab/' } });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'http://lab' } });
  t.after(() => { for (const [key, value] of before) if (value) Object.defineProperty(globalThis, key, value); else delete globalThis[key]; });
  const host = { planHost: { authorityKey: 'session-a',
    environment: { ready: true, permissions: { read: true } },
    content: { resolveAssets: async () => ({ assets: [row, broken] }),
      resolve: async () => ({ [row.url]: row.url, [broken.url]: broken.url }) },
  }, requestUpdate() {} };
  t.after(() => clearModelViews(host));
  const shapes = [{ id: 'bad', asset_id: broken.asset_id }, { id: 'good', asset_id: row.asset_id }];
  const ready = await prepareFloorModels(host, shapes, async () => {}, () => true);
  assert.deepEqual(ready.shapes.map(shape => shape.id), ['good']);
  assert.deepEqual([...ready.assets.keys()], [row.asset_id]);
  ready.release();
  await assert.rejects(prepareFloorModels(host, shapes, async () => {}, () => false), { name: 'AbortError' });
});

test('#1644 a stalled asset catalog finishes the current model frame and discards a late result', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { row } = modelGlbFixture({});
  const shapes = [{ id: 'm', asset_id: row.asset_id }];
  let resolveCatalog;
  let updates = 0;
  let signedRequests = 0;
  const host = { planHost: { authorityKey: 'stall',
    environment: { ready: true, permissions: { read: true } },
    content: {
      resolveAssets: () => new Promise(resolve => { resolveCatalog = resolve; }),
      resolve: async () => { signedRequests++; return {}; },
    },
  }, requestUpdate: () => { updates++; } };
  t.after(() => clearModelViews(host));
  ensureModelViews(host, shapes);
  assert.equal(modelViewsReady(host, shapes), false);
  t.mock.timers.tick(8_000);
  await new Promise(setImmediate);
  assert.equal(modelViewsReady(host, shapes), true);
  assert.equal(modelStatus(host, 'm'), 'timeout');
  resolveCatalog({ assets: [row] });
  await new Promise(setImmediate);
  assert.equal(updates, 1);
  assert.equal(signedRequests, 0);
});

test('#1658 a successful HTTP response can time out while reading the GLB', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { row, bytes } = modelGlbFixture();
  const shapes = [{ id: 'm', asset_id: row.asset_id, name: 'Stalled model.glb' }];
  const open = Promise.withResolvers();
  const ready = Promise.withResolvers();
  const documentBefore = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const locationBefore = Object.getOwnPropertyDescriptor(globalThis, 'location');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { baseURI: 'http://lab/' } });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'http://lab' } });
  t.after(() => {
    if (documentBefore) Object.defineProperty(globalThis, 'document', documentBefore); else delete globalThis.document;
    if (locationBefore) Object.defineProperty(globalThis, 'location', locationBefore); else delete globalThis.location;
  });
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(Uint8Array.from(bytes.subarray(0, 4)));
        signal.addEventListener('abort', () => controller.error(signal.reason), { once: true });
      },
    });
    const response = new Response(body, { status: 200 });
    open.resolve();
    return response;
  });
  const host = { planHost: { authorityKey: 'stall',
    environment: { ready: true, permissions: { read: true } },
    content: {
      resolveAssets: async () => ({ assets: [row] }),
      resolve: async () => ({ [row.url]: row.url }),
    },
  }, requestUpdate: ready.resolve };
  t.after(() => clearModelViews(host));
  ensureModelViews(host, shapes, 'lower');
  await open.promise;
  assert.equal(modelViewsReady(host, shapes, 'lower'), false);
  assert.deepEqual([...modelViewFailures(host, shapes, 'lower', true)], []);
  t.mock.timers.tick(8_000);
  await ready.promise;
  assert.equal(modelViewsReady(host, shapes, 'lower'), true);
  assert.deepEqual([...modelViewFailures(host, shapes, 'lower', true)], [['timeout', ['Stalled model.glb']]]);
  assert.deepEqual([...modelViewFailures(host, shapes, 'upper', false)], []);
});

test('#1658 unexpected catalog errors use a neutral reason and retry on floor entry', async t => {
  const shape = { id: 'm', asset_id: 'a'.repeat(64), name: 'Unresolved model.glb' };
  let fail = true;
  let updated = Promise.withResolvers();
  const host = { planHost: { authorityKey: 'catalog',
    environment: { ready: true, permissions: { read: true } },
    content: { resolveAssets: async () => {
      if (fail) throw Error('unexpected catalog error');
      return { assets: [] };
    } },
  }, requestUpdate: () => updated.resolve() };
  t.after(() => clearModelViews(host));
  ensureModelViews(host, [shape], 'lower');
  await updated.promise;
  assert.deepEqual([...modelViewFailures(host, [shape], 'lower', false)],
    [['prepare-error', ['Unresolved model.glb']]]);
  fail = false;
  updated = Promise.withResolvers();
  ensureModelViews(host, [shape], 'upper');
  await updated.promise;
  assert.deepEqual([...modelViewFailures(host, [shape], 'lower', false)], []);
  assert.deepEqual([...modelViewFailures(host, [shape], 'upper', false)],
    [['missing', ['Unresolved model.glb']]]);
});

test('#1691 resume retries temporary failures once and retains healthy GLBs and permanent diagnoses', async t => {
  const { row, bytes } = modelGlbFixture();
  const assets = ['healthy', 'temporary', 'gone', 'invalid'].map((name, i) => {
    const asset_id = String(i + 1).repeat(64);
    return { ...row, name, asset_id, url: `/api/houseplan/content/assets/_/${asset_id}.glb` };
  });
  const [healthy, temporary, gone, invalid] = assets;
  const shapes = assets.map(({ asset_id, name }, i) => ({ id: 'm' + i, asset_id, name }));
  for (const [name, value] of Object.entries({ document: { baseURI: 'http://lab/' }, location: { origin: 'http://lab' } })) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => { if (saved) Object.defineProperty(globalThis, name, saved); else delete globalThis[name]; });
  }
  const attempts = [];
  let temporaryResponse = () => new Response(null, { status: 503 });
  t.mock.method(globalThis, 'fetch', async url => {
    const path = new URL(url).pathname;
    attempts.push(path);
    if (path === temporary.url) return temporaryResponse();
    if (path === gone.url) return new Response(null, { status: 404 });
    return new Response(path === invalid.url ? new Uint8Array(bytes.length) : bytes);
  });
  let update = Promise.withResolvers();
  const env = { ready: true, connected: true, permissions: { read: true } };
  const host = { planHost: { authorityKey: 'same-home', environment: env, content: {
    resolveAssets: async () => ({ assets }), resolve: async paths => Object.fromEntries(paths.map(path => [path, path])),
  } }, requestUpdate: () => update.resolve() };
  t.after(() => clearModelViews(host));
  const ensure = () => ensureModelViews(host, shapes, 'floor');
  ensure();
  await update.promise;
  const retained = loadedModelAssets(host).get(healthy.asset_id);
  assert.ok(retained);
  assert.equal(modelStatus(host, shapes[1].id), 'missing');
  assert.equal(modelStatus(host, shapes[2].id), 'missing');
  assert.equal(modelStatus(host, shapes[3].id), 'decode-error');
  ensure();
  assert.deepEqual(attempts, assets.map(asset => asset.url));

  env.connected = false;
  resumeModelViews(host); ensure();
  assert.equal(attempts.length, 4, 'transport loss is not a retry signal');
  env.connected = true;
  resumeModelViews(host); resumeModelViews(host);
  assert.equal(modelViewsReady(host, shapes, 'floor'), false, 'a queued retry is not a finished frame');
  update = Promise.withResolvers();
  ensure();
  assert.equal(modelStatus(host, shapes[0].id), 'visible');
  assert.equal(loadedModelAssets(host).get(healthy.asset_id), retained);
  await update.promise;
  ensure();
  assert.deepEqual(attempts.slice(4), [temporary.url], 'one failed retry must not loop');

  // A return while a request is still in flight is remembered exactly once.
  const held = Promise.withResolvers();
  temporaryResponse = () => held.promise;
  resumeModelViews(host);
  update = Promise.withResolvers();
  ensure();
  resumeModelViews(host);
  held.resolve(new Response(null, { status: 503 }));
  await update.promise;
  assert.equal(modelViewsReady(host, shapes, 'floor'), false, 'no ready gap before the deferred retry');
  temporaryResponse = () => new Response(bytes);
  update = Promise.withResolvers();
  ensure();
  await update.promise;
  assert.equal(modelStatus(host, shapes[1].id), 'visible');
  assert.equal(loadedModelAssets(host).get(healthy.asset_id), retained);
  assert.deepEqual([...modelViewFailures(host, shapes, 'floor', false)], [['missing', ['gone']], ['decode-error', ['invalid']]]);
  assert.deepEqual(attempts.slice(4), [temporary.url, temporary.url, temporary.url]);
});

test('#1627 actual GLB decode merges compatible triangle lists and leaves BLEND draw packets sortable', async () => {
  const fixtures = [
    [modelGlbFixture({ repetitions: 130 }), 1],
    [modelGlbFixture({ repetitions: 3, materials: [{ alphaMode: 'BLEND', doubleSided: true,
      pbrMetallicRoughness: { baseColorFactor: [.8,.2,.1,.4] } }] }), 3],
  ];
  for (const [{ bytes, row }, draws] of fixtures) {
    const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer);
    const geometry = [];
    asset.scene.traverse(node => { if (node.isMesh) geometry.push(node.geometry); });
    assert.equal(geometry.length, draws);
    assert.equal(geometry.reduce((count, mesh) => count + mesh.getAttribute('position').count / 3, 0), row.model.triangles);
  }
});

test('#1627 unlit vertex RGBA bypasses scene shading while MASK and BLEND keep distinct caster behavior', async () => {
  const make = async (alphaMode, unlit) => {
    const { bytes, row } = modelGlbFixture({ rgba: [127, 95, 207, 128], materials: [{
      alphaMode, alphaCutoff: .32,
      pbrMetallicRoughness: { baseColorFactor: [.7, .05, .33, .42] },
      ...(unlit ? { extensions: { KHR_materials_unlit: {} } } : {}),
    }] });
    const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer);
    let lightCalls = 0, mesh;
    const view = new LabModelWorld(undefined, params => {
      lightCalls++;
      return new MeshBasicMaterial(params);
    });
    view.present([{ id: 'm', kind: 'model3d', name: row.name, asset_id: row.asset_id,
      w: .1, h: .15, x: .5, y: .5, height_cm: 70, elevation_cm: 0 }], 1000, 1000, testProjection,
    new Map([[row.asset_id, asset]]));
    view.group.traverse(node => { if (node.isMesh) mesh = node; });
    const material = mesh.material, channels = mesh.geometry.getAttribute('color');
    const result = { lightCalls, rgba: [channels.getX(0), channels.getY(0), channels.getZ(0), channels.getW(0)],
      color: material.color.toArray(), alpha: material.opacity, threshold: material.alphaTest,
      blended: mesh.userData.hpLightTransparent, depthWrite: material.depthWrite };
    view.dispose();
    return result;
  };
  const [unlit, masked, blended] = await Promise.all([make('BLEND', true), make('MASK', false), make('BLEND', false)]);
  assert.equal(unlit.lightCalls, 0);
  assert.deepEqual(unlit.rgba, [127, 95, 207, 128].map(channel => channel / 255));
  assert.deepEqual(unlit.color, [.7, .05, .33]);
  assert.equal(unlit.alpha, .42);
  assert.equal(unlit.blended, true);
  assert.equal(unlit.depthWrite, false);
  assert.equal(masked.lightCalls, 1);
  assert.equal(masked.threshold, .32);
  assert.ok(Math.abs(masked.rgba[3] - 128 / 255) < 1e-6);
  assert.equal(masked.blended, false);
  assert.equal(masked.depthWrite, true);
  assert.equal(blended.lightCalls, 1);
  assert.equal(blended.threshold, 0);
  assert.equal(blended.blended, true);
  assert.equal(blended.depthWrite, false);
});

function physicalWorld() {
  const field = new Plan3dLightField({ createElement: () => ({ getContext() { return { canvas: this }; } }) }, .1);
  const world = new LabModelWorld(undefined, params => field.material(params), source => field.physicalMaterial(source, 'model'));
  return { world, field };
}

test('#1786 placement, finish, reload and fallback keep original GLB channels isolated', async () => {
  const { bytes, row } = modelGlbFixture({ rgba: [127, 95, 207, 128], materials: [{
    name: 'furn.top', doubleSided: true, alphaMode: 'MASK', alphaCutoff: .33,
    emissiveFactor: [.15,.1,0],
    pbrMetallicRoughness: { baseColorFactor: [.6,.4,.3,1], metallicFactor: .93, roughnessFactor: .21 },
  }] });
  const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer, false, false);
  const { world, field } = physicalWorld();
  const original = asset.scene.getObjectByProperty('isMesh', true).material;
  const finish = {key:original.name, color:'#d4ba97', pattern:'oak_fine', authored:true};
  const item = {id:'a', asset_id:row.asset_id, x:.1, y:.1, w:.1, h:.1, height_cm:45, elevation_cm:12,
    stock:{opacity:1, finishes:[finish]}};
  const again = (shapes, rev, ink) => world.present(shapes, 800, 600, testProjection, new Map([[row.asset_id,asset]]), rev, ink);
  const mesh = i => world.group.children[i].getObjectByProperty('isMesh', true);
  const release = ownModelAsset(asset);
  try {
    for (const k of ['map','normalMap','metalnessMap','roughnessMap','aoMap','emissiveMap']) original[k] = new Texture();
    original.normalScale.set(.7,-.7);
    original.map.channel = 2;
    original.map.repeat.set(2,3);
    again([item, {...item, id:'b', x:.6, material_colors:{[finish.key]:'#2255aa'}}],1);
    const a=mesh(0).material, b=mesh(1).material;
    assert.notEqual(a,original);
    assert.ok(a.isMeshStandardMaterial && b.isMeshStandardMaterial);
    assert.equal(a.map,original.map);
    assert.equal(a.map.channel,2);
    assert.deepEqual(a.map.repeat.toArray(),[2,3]);
    assert.equal(b.map,null);
    assert.equal(b.color.getHexString(),'2255aa');
    assert.deepEqual(a.color.toArray(),[.6,.4,.3]);
    assert.equal(mesh(0).geometry.attributes.color.getX(0), Math.fround(127/255));
    for (const m of [a,b]) {
      for (const k of ['normalMap','metalnessMap','roughnessMap','aoMap','emissiveMap']) assert.equal(m[k],original[k]);
      assert.deepEqual(m.normalScale.toArray(),[.7,-.7]);
      assert.deepEqual(m.emissive.toArray(),[.15,.1,0]);
      assert.deepEqual([m.metalness,m.roughness,m.alphaTest,m.side],[.93,.21,.33,original.side]);
      const shader={...ShaderLib.standard, uniforms:{}};
      m.onBeforeCompile(shader);
      assert.match(shader.fragmentShader, /hpModelLight\(material,/);
      assert.ok(shader.uniforms.uHpMasks);
      assert.ok(!shader.uniforms.uLabAoDepth, 'authored AO replaces generated placement AO');
    }
    again([],2);
    again([item],3,'#222222');
    assert.ok(mesh(0).material.isMeshBasicMaterial);
    again([item],4);
    assert.equal(mesh(0).material.map,original.map);
    assert.equal(mesh(0).material.roughness,.21);
    assert.ok(world.useSimpleMaterials());
    assert.equal(mesh(0).material.map, original.map);
    assert.ok(mesh(0).material.isMeshBasicMaterial);
    assert.equal(mesh(0).material.alphaTest,.33);
    assert.ok(!world.useSimpleMaterials(), 'no recursive retries');
  } finally { world.dispose(); field.dispose(); release(); }
});

test('#1786 equal tints with different roughness and metalness never share a draw', async () => {
  const {world,field}=physicalWorld(), assets=new Map(), shapes=[];
  try {
    for(const [i,[metallicFactor,roughnessFactor]] of [[0,.9],[0,.18],[.95,.18]].entries()){
      const {bytes,row}=modelGlbFixture({materials:[{pbrMetallicRoughness:{metallicFactor,roughnessFactor}}]});
      assets.set(row.asset_id,await decodeModelAsset(row,Uint8Array.from(bytes).buffer,false,false));
      for(const x of [.1,.5]) shapes.push({id:String(shapes.length), asset_id:row.asset_id, x, y:i/4,
        w:.1,h:.1,height_cm:72,elevation_cm:0,stock:{opacity:1}});
    }
    world.present(shapes,800,600,testProjection,assets);
    assert.deepEqual(world.stockBatches.children.map(({material:m})=>[m.metalness,m.roughness]),
      [[0,.9],[0,.18],[.95,.18]]);
    assert.equal(world.stockShadowCasters.children.length,6);
    assert.equal(field.models.size,3);
    world.dispose();
    assert.equal(field.models.size,0);
  } finally { world.dispose(); field.dispose(); }
});

test('#1788 repeated opaque PBR parts retain individual culling, picks and casters', async () => {
  const { bytes, row } = modelGlbFixture({ materials: [{ name:'furn.top', pbrMetallicRoughness:{roughnessFactor:.4} }] });
  const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer, false, false);
  const original = asset.scene.getObjectByProperty('isMesh',true).material;
  original.normalMap = new Texture();
  const { world, field } = physicalWorld();
  const release = ownModelAsset(asset);
  const finish = {key:original.name, color:'#d4ba97', pattern:'oak_fine', authored:true};
  const items = [.1,.4,.7].map((x,i)=>({id:String(i), asset_id:row.asset_id, x, y:.1, w:.1, h:.1,
    angle:90*i, height_cm:45, elevation_cm:12, stock:{opacity:1, finishes:[finish]}}));
  const present = (shapes, rev) => world.present(shapes,800,600,testProjection,new Map([[row.asset_id,asset]]),rev);
  try {
    present(items,1);
    const [batch] = world.stockBatches.children;
    assert.ok(batch?.isInstancedMesh);
    assert.equal(batch.count,3);
    assert.equal(batch.material.normalMap,original.normalMap);
    assert.equal(batch.userData.plan3dPick.occludes,false);
    assert.equal(world.stockShadowCasters.children.length,3);
    const camera = new OrthographicCamera(-90,90,500,-500,.1,3000);
    for(const i of [1,2,0]) {
      const source = world.group.children[i].getObjectByProperty('isMesh',true);
      assert.equal(source.layers.mask,0);
      camera.position.set((items[i].x+.05)*800,0,1200);
      camera.updateMatrixWorld();
      world.instances.prepare(camera);
      assert.equal(batch.count,1);
      const matrix = new Matrix4();
      batch.getMatrixAt(0,matrix);
      assert.deepEqual(matrix.elements,source.matrixWorld.elements.map(Math.fround));
    }
    camera.position.x = -1000;
    camera.updateMatrixWorld();
    world.instances.prepare(camera);
    assert.equal(batch.visible,false);
    let disposed = 0;
    batch.addEventListener('dispose',()=>disposed++);
    let revision=1;
    for(const change of [{flip_h:true},{stock:{opacity:.4}},{x:.1},{material_colors:{[finish.key]:'#2255aa'}}]){
      present([items[0],{...items[1],...change}],++revision);
      assert.equal(world.stockBatches.children.length,0);
    }
    assert.equal(disposed,1);
    present(items,++revision);
    assert.equal(world.stockBatches.children[0].count,3);
  } finally { world.dispose(); field.dispose(); release(); }
  assert.equal(field.models.size,0);
});

test('#2136 an uploaded model has one stable authenticated address, with the signed one as a fallback', async t => {
  const { row, bytes } = modelGlbFixture();
  const shapes = [{ id: 'm', asset_id: row.asset_id }];
  const requests = [], signed = [];
  let statuses = [];
  t.mock.method(globalThis, 'fetch', async url => {
    signed.push(String(url));
    const status = statuses.shift() ?? 200;
    return new Response(status === 200 ? bytes : undefined, { status });
  });
  const saved = ['document', 'location'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]);
  Object.defineProperty(globalThis, 'document', { configurable: true, value: { baseURI: 'http://lab/' } });
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { origin: 'http://lab' } });
  t.after(() => { for (const [name, value] of saved)
    if (value) Object.defineProperty(globalThis, name, value); else delete globalThis[name]; });
  const load = async request => {
    const ready = Promise.withResolvers();
    let attempts = 0;
    const host = { planHost: { authorityKey: 'uploads',
      environment: { ready: true, connected: true, permissions: { read: true } }, http: { request },
      content: { resolveAssets: async () => ({ assets: [row] }),
        resolve: async () => ({ [row.url]: row.url + '?authSig=' + ++attempts }) },
    }, requestUpdate: ready.resolve };
    t.after(() => clearModelViews(host));
    ensureModelViews(host, shapes);
    await ready.promise;
    return modelStatus(host, 'm');
  };
  assert.equal(await load(async path => { requests.push(path); return new Response(bytes); }), 'visible');
  assert.deepEqual([requests, signed], [[row.url], []], 'the browser cache sees the same URL on every open');
  const signedFallback = async () => { throw Object.assign(new Error('not_ready'), { code: 'not_ready' }); };
  assert.equal(await load(signedFallback), 'visible');
  assert.deepEqual(signed.splice(0), ['http://lab' + row.url + '?authSig=1']);
  statuses = [401, 200];
  assert.equal(await load(signedFallback), 'visible');
  assert.deepEqual(signed.splice(0), [1, 2].map(n => 'http://lab' + row.url + '?authSig=' + n));
  statuses = [401, 401];
  assert.equal(await load(signedFallback), 'missing');
  assert.deepEqual(signed.splice(0), [1, 2].map(n => 'http://lab' + row.url + '?authSig=' + n));
  statuses = [403];
  assert.equal(await load(signedFallback), 'missing');
  assert.deepEqual(signed.splice(0), ['http://lab' + row.url + '?authSig=1']);

  // Rights may change while the bytes are on their way: the next resume asks again.
  let attempts = 0, settled = Promise.withResolvers();
  const host = { planHost: { authorityKey: 'uploads',
    environment: { ready: true, connected: true, permissions: { read: true } },
    http: { request: async () => {
      if (!attempts++) throw Object.assign(new Error('context-changed'), { code: 'context-changed' });
      return new Response(bytes);
    } },
    content: { resolveAssets: async () => ({ assets: [row] }) },
  }, requestUpdate: () => settled.resolve() };
  t.after(() => clearModelViews(host));
  ensureModelViews(host, shapes);
  await settled.promise;
  assert.notEqual(modelStatus(host, 'm'), 'visible');
  resumeModelViews(host);
  settled = Promise.withResolvers();
  ensureModelViews(host, shapes);
  await settled.promise;
  assert.equal(modelStatus(host, 'm'), 'visible');
  assert.equal(attempts, 2);
});
