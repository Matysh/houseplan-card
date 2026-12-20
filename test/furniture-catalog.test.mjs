import assert from 'node:assert/strict';
import test from 'node:test';
import { FurnitureCatalogClient } from '../test-build/furniture-catalog.js';
import { decodeModelAsset, LabModelWorld } from '../test-build/lab-models.js';
import { cloneModelForPreview } from '../test-build/model-preview-renderer.js';
import { stockPrimitiveSeparated } from '../test-build/model-stock-geometry.js';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Texture } from 'three';
import { modelGlbFixture } from '../demo/helpers/model-glb-fixture.mjs';
import { furnitureVerticalSize } from '../test-build/furniture-height.js';
import { resolveFurniturePlacement } from '../test-build/furniture-placement.js';

const model = 'a'.repeat(64), preview = 'b'.repeat(64);
const item = { name: { en: 'New chair', ru: 'New chair' }, group: 'furniture', category: 'chair',
  width: 40, depth: 60, height: 100, elevation: 25, model, preview,
  fallback: [{ x: 0, y: 0, w: 1, h: 1, radius: 0, bottom: 0, top: 100 }] };
const state = { automatic: true, loading: false, error: null,
  reference: { format: 1, version: 'v1', sha256: 'c'.repeat(64) },
  manifest: { format: 1, version: 'v1', items: { future_chair: item }, objects: {
    [model]: { bytes: 42, kind: 'glb', model: { triangles: 9000, packets: 3, texels: 0 } },
  } } };
const flush = () => new Promise(resolve => setImmediate(resolve));

test('#1689 switching to 3D while reading 2D still triggers installation once', async t => {
  const calls = [];
  let releaseFlat;
  const flat = new Promise(resolve => { releaseFlat = resolve; });
  const client = new FurnitureCatalogClient({
    isConnected: true,
    planHost: { authorityKey: {}, environment: { connected: true, permissions: { read: true } },
      http: { request: url => {
        calls.push(url);
        return url.endsWith('?view=3d') ? Promise.resolve(Response.json(state)) : flat;
      } },
    },
    requestUpdate() {},
  });
  t.after(() => client.release());
  client.update(false);
  client.update(true);
  assert.equal(calls.length, 1);
  releaseFlat(Response.json({ ...state, manifest: null, reference: null }));
  await flush();
  assert.equal(calls.length, 2);
  assert.ok(calls[1].endsWith('?view=3d'));
  assert.equal(client.symbols()[0][0], 'future_chair');
  assert.match(client.preview('future_chair'), /\/furniture\/_\/b{64}\.webp$/);
  assert.deepEqual(client.fallback({ symbol: 'future_chair' }), [{ ...item.fallback[0], name: '0' }]);
  assert.equal(client.item('constructor'), undefined);
  const shapes = Array.from({ length: 60 }, (_, i) => ({ id: String(i), asset_id: model }));
  assert.equal(client.pickModels(shapes, [], new Map()).length, 55);
});

test('a detached catalog owner cannot restart a retired read and reconnect loads a fresh catalog', async t => {
  let resolveOld;
  const old = new Promise(resolve => { resolveOld = resolve; });
  let calls = 0, updates = 0;
  const host = {
    isConnected: true,
    planHost: { authorityKey: {}, environment: { connected: true, permissions: { read: true } },
      http: { request: () => ++calls === 1 ? old : Promise.resolve(Response.json(state)) },
    },
    requestUpdate: () => { updates++; },
  };
  const client = new FurnitureCatalogClient(host);
  t.after(() => client.release());

  client.update(true);
  assert.equal(calls, 1);
  host.isConnected = false;
  client.release();
  client.update(false);
  resolveOld(Response.json(state));
  await flush();
  assert.equal(calls, 1);
  assert.equal(updates, 0);
  assert.equal(client.available, false);

  host.isConnected = true;
  client.update(true);
  await flush();
  assert.equal(calls, 2);
  assert.equal(updates, 1);
  assert.equal(client.symbols()[0][0], 'future_chair');
});

test('#1768 local About status does not suppress the first real 3D request', async t => {
  const calls = [];
  let releaseLocal;
  const local = new Promise(resolve => { releaseLocal = resolve; });
  const client = new FurnitureCatalogClient({
    isConnected: true,
    planHost: { authorityKey: {}, environment: { connected: true, permissions: { read: true } },
      http: { request(url) { calls.push(url); return url.endsWith('?status=1') ? local : Promise.resolve(Response.json(state)); } } },
    requestUpdate() {},
  });
  t.after(() => client.release());
  client.readStatus();
  client.update(true);
  assert.deepEqual(calls, ['/api/houseplan/furniture/catalog?status=1']);
  releaseLocal(Response.json(state));
  await flush();
  assert.deepEqual(calls, ['/api/houseplan/furniture/catalog?status=1', '/api/houseplan/furniture/catalog?view=3d']);
  assert.equal(client.item('future_chair').name.en, 'New chair');
});

test('#1768 a saved preference does not strand a pending manual refresh', async t => {
  const status = { recommended: state.reference, recommendationState: 'current', managedBy: 'integration',
    refreshing: false, result: null, latestError: false };
  const snapshot = { ...state, status };
  let finishRefresh;
  const refreshing = new Promise(resolve => { finishRefresh = resolve; });
  const calls = [];
  const client = new FurnitureCatalogClient({
    isConnected: true,
    planHost: { authorityKey: {}, environment: { connected: true, permissions: { read: true, admin: true } },
      http: { request(url, init) {
        calls.push(url);
        if (init?.body === '{"refresh":true}') return refreshing;
        return Promise.resolve(Response.json(snapshot));
      } } },
    requestUpdate() {},
  });
  t.after(() => client.release());
  client.update(false);
  await flush();
  const action = client.refresh();
  assert.equal(client.refreshPending, true);
  await client.change(false);
  finishRefresh(Response.json({ ...snapshot, status: { ...status, result: 'updated' } }));
  await action;
  assert.equal(client.refreshPending, false);
  assert.ok(calls.at(-1).endsWith('?status=1'));
});

test('#1689 future symbols use the normal placement path and legacy vertical scale', () => {
  const box = resolveFurniturePlacement({ symbol: 'future_chair', catalogSymbol: true, widthCm: 40, depthCm: 60,
    point: [500, 500], canvasW: 1000, canvasH: 1000, gridPitch: 1000 / 240, walls: [], wallReach: 12, free: true });
  assert.equal(box.symbol, 'future_chair');
  assert.equal(box.w, 40 / 240);
  assert.equal(box.h, 60 / 240);
  const fallback = furnitureVerticalSize({ symbol: 'future_chair' }, item);
  assert.equal(fallback.height, 67.2);
  assert.equal(fallback.elevation, 16.8);
  assert.equal(furnitureVerticalSize({ symbol: 'future_chair', height_cm: 125 }, item).height, 125);
});

test('#1689 opaque stock meshes batch across mirrored instances and leave transparent meshes sortable', async () => {
  const { row, bytes } = modelGlbFixture();
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const asset = await decodeModelAsset(row, data, false, false);
  const world = new LabModelWorld();
  const furniture = { kind: 'model3d', asset_id: row.asset_id, name: 'Stock furniture', x: .2, y: .1, w: .2, h: .15,
    height_cm: 80, elevation_cm: 15, stock: { opacity: 1 } };
  try {
    world.present([{ ...furniture, id: 'one' }, { ...furniture, id: 'two', flip_h: true, x: .56 },
      { ...furniture, id: 'glass', stock: { opacity: .4 } }], 1000, 1000, 5, new Map([[row.asset_id, asset]]));
    assert.equal(world.stockBatches.children.length, 1);
    const geometry = world.stockBatches.children[0].geometry;
    assert.equal(geometry.attributes.normal.count, geometry.attributes.position.count);
    assert.ok(geometry.attributes.normal.array.some(n => Number.isFinite(n) && Math.abs(n) > 0));
    assert.equal(geometry.index.count, row.model.triangles * 2 * 3);
    const half = geometry.index.count / 2;
    assert.deepEqual([...geometry.index.array.slice(half, half + 3)],
      [geometry.attributes.position.count / 2, geometry.attributes.position.count / 2 + 2, geometry.attributes.position.count / 2 + 1]);
    const blended = [];
    world.group.traverse(object => { if (object.material?.transparent) blended.push(object.material.opacity); });
    assert.deepEqual(blended, [.4]);
  } finally { world.dispose(); }
});

test('#1747 catalog preparation belongs to the decoded asset, not the placement or scene', async () => {
  const { row, bytes } = modelGlbFixture({rgba:[230,180,120,190]});
  const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer, false, false);
  const assets = new Map([[row.asset_id, asset]]);
  const floors = [new LabModelWorld(), new LabModelWorld()];
  const placed = (i) => ({id:`part-${i}`,asset_id:row.asset_id,kind:'model3d',name:'Shared',
    x:i*.01,y:.2,w:.03,h:.03,height_cm:43,elevation_cm:0,flip_h:i%2===0,stock:{opacity:.4}});
  const meshes = (scene) => {
    const list = [];
    scene.group.traverse(o => { if (o instanceof Mesh) list.push(o); });
    return list;
  };
  let lit, contrast, released = 0;
  try {
    for (const n of [1,10,50]) {
      floors[0].present(Array.from({length:n}, (_,i) => placed(i)), 1000, 1000, 5, assets, n);
      const current = meshes(floors[0]);
      assert.equal(current.length,n);
      lit ??= current[0].geometry;
      assert.ok(current.every(mesh => mesh.geometry === lit));
    }
    let originalGeometry;
    asset.scene.traverse(o => { if (o instanceof Mesh) originalGeometry = o.geometry; });
    assert.notEqual(lit,originalGeometry);
    assert.equal(lit.getAttribute('color').getW(0), Math.fround(originalGeometry.getAttribute('color').getW(0)));
    floors[1].present([placed(100)], 900, 600, 5, assets, 1, '#e3e3e3');
    contrast = meshes(floors[1])[0].geometry;
    assert.notEqual(contrast,lit);
    assert.equal(contrast.getAttribute('color').getX(0),1);
    for (const geometry of [lit,contrast]) geometry.addEventListener('dispose',() => released++);
    floors[0].dispose();
    assert.equal(released,0,'the second owner pins the prepared variants and source');
    floors[1].present([placed(100)], 900, 600, 5, assets, 2);
    assert.equal(meshes(floors[1])[0].geometry,lit,'light variant is still reusable');
    floors[1].dispose();
    assert.equal(released,2,'last owner releases all prepared variants exactly once');
  } finally { for (const floor of floors) floor.dispose(); }
});

test('#1747 preview owns texture objects without disposing shared images or scene resources', async () => {
  const { row, bytes } = modelGlbFixture();
  const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer, false, false);
  let original;
  asset.scene.traverse(o => { if (o instanceof Mesh) original = o; });
  original.material.map = new Texture();
  original.geometry.setIndex([0,1,2]);
  original.geometry.addGroup(0,3,0);
  original.geometry.setDrawRange(0,3);
  original.material.emissiveMap = original.material.map;
  let originalDisposed = 0;
  for (const value of [original.geometry,original.material,original.material.map]) {
    value.addEventListener('dispose', () => originalDisposed++);
  }
  const preview = cloneModelForPreview(asset.scene);
  let copy;
  preview.model.traverse(o => { if (o instanceof Mesh) copy = o; });
  assert.notEqual(copy.material,original.material);
  assert.notEqual(copy.geometry,original.geometry);
  assert.equal(copy.geometry.index,original.geometry.index);
  assert.equal(copy.geometry.getAttribute('position'),original.geometry.getAttribute('position'));
  assert.deepEqual(copy.geometry.groups,original.geometry.groups);
  assert.deepEqual(copy.geometry.drawRange,original.geometry.drawRange);
  assert.notEqual(copy.material.map,original.material.map);
  assert.equal(copy.material.map,copy.material.emissiveMap);
  assert.equal(copy.material.map.source,original.material.map.source);
  let disposed = 0;
  let geometryDisposed = 0;
  copy.geometry.addEventListener('dispose',() => geometryDisposed++);
  copy.material.map.addEventListener('dispose',() => disposed++);
  preview.dispose();
  assert.equal(disposed,1);
  assert.equal(geometryDisposed,1);
  assert.equal(originalDisposed,0);
});

test('#1747 also keeps the independent draw path for intersecting parts of a single catalog model', async () => {
  const { row, bytes } = modelGlbFixture();
  const asset = await decodeModelAsset(row, Uint8Array.from(bytes).buffer, false, false);
  let original;
  asset.scene.traverse(o => { if (o instanceof Mesh) original = o; });
  const intersecting = new Mesh(original.geometry.clone(),original.material);
  intersecting.position.x=.25;
  const isolated = new Mesh(original.geometry.clone(),original.material);
  isolated.position.x=2;
  asset.scene.add(intersecting,isolated);
  asset.scene.updateMatrixWorld(true);
  assert.equal(stockPrimitiveSeparated(asset,original.geometry),false);
  assert.equal(stockPrimitiveSeparated(asset,intersecting.geometry),false);
  assert.equal(stockPrimitiveSeparated(asset,isolated.geometry),true);
});

test('#1747 opaque coplanar panels need the original draw order even with zero depth extent', () => {
  const scene = new Group();
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    0,0,0, 1,0,0, 0,0,1,
  ],3));
  const paint = new MeshBasicMaterial();
  const first = new Mesh(geometry,paint), second = new Mesh(geometry.clone(),paint);
  const elevated = new Mesh(geometry.clone(),paint);
  second.position.x=.2;
  elevated.position.y=.2;
  scene.add(first,second,elevated);
  scene.updateMatrixWorld(true);
  const asset = {scene};
  assert.equal(stockPrimitiveSeparated(asset,first.geometry),false);
  assert.equal(stockPrimitiveSeparated(asset,second.geometry),false);
  assert.equal(stockPrimitiveSeparated(asset,elevated.geometry),true);
});

test('#1747 keeps a flat decal and two solids sharing a face off the batch path', () => {
  const scene = new Group();
  const paint = new MeshBasicMaterial();
  const lower = new Mesh(new BoxGeometry(1,1,1),paint);
  const upper = new Mesh(new BoxGeometry(1,1,1),paint);
  upper.position.y = 1;
  const decal = new Mesh(new BufferGeometry().setAttribute('position',new Float32BufferAttribute([
    -.4,.5,-.4, .4,.5,-.4, -.4,.5,.4,
  ],3)),paint);
  const separate = new Mesh(new BoxGeometry(1,1,1),paint);
  separate.position.y = 2.01;
  scene.add(lower,upper,decal,separate);
  scene.updateMatrixWorld(true);
  const asset = {scene};
  for (const mesh of [lower,upper,decal]) assert.equal(stockPrimitiveSeparated(asset,mesh.geometry),false);
  assert.equal(stockPrimitiveSeparated(asset,separate.geometry),true);
});
