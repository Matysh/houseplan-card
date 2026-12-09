import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { stockShadowGeometry } from '../test-build/stock-shadow-geometry.js';
import { disposeModelAsset, ownModelAsset } from '../test-build/model-assets.js';
import { LabModelWorld } from '../test-build/lab-models.js';

const solid = () => new MeshBasicMaterial();
function box(group, size, position, material = solid()) {
  const mesh = new Mesh(new BoxGeometry(...size), material); mesh.position.set(...position); group.add(mesh); return mesh;
}
function asset(scene, id = 'bed') {
  scene.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(scene);
  return { scene, size: bounds.getSize(new Vector3()).toArray(), min: bounds.min.toArray(), record: { asset_id: id } };
}
function bed() {
  const scene = new Group();
  box(scene, [2, .4, 1], [1, .2, .5]);
  box(scene, [.12, 1.2, 1], [.06, .6, .5]);
  return asset(scene);
}
function hits(group, from, direction) {
  group.updateMatrixWorld(true);
  return new Raycaster(new Vector3(...from), new Vector3(...direction).normalize()).intersectObject(group, true);
}

test('bed proxy clears the empty volume above its mattress, retaining mattress and headboard from both sides', () => {
  const a = bed(), proxy = stockShadowGeometry(a);
  assert.equal(hits(proxy, [1, .8, -1], [0,0,1]).length, 0);
  assert.equal(hits(proxy, [1, .8, 2], [0,0,-1]).length, 0);
  assert.ok(hits(proxy, [1, .2, -1], [0,0,1]).length);
  assert.ok(hits(proxy, [.04, .8, -1], [0,0,1]).length);
  assert.strictEqual(stockShadowGeometry(a), proxy);
  assert.ok(proxy.children[0].geometry.getAttribute('position').count / 3 <= 100);
  disposeModelAsset(a);
});

test('table legs leave a passage; solid cabinet stays closed, including maximum-boundary faces', () => {
  const scene = new Group();
  box(scene, [2,.1,1], [1,1,.5]);
  for (const x of [.05,1.95]) for (const z of [.05,.95]) box(scene,[.1,1,.1],[x,.5,z]);
  const a = asset(scene), proxy = stockShadowGeometry(a);
  assert.equal(hits(proxy,[1,.5,-1],[0,0,1]).length,0);
  assert.ok(hits(proxy,[.04,.5,-1],[0,0,1]).length);
  assert.ok(hits(proxy,[1,2,.5],[0,-1,0]).length);
  const cube = new Group(); box(cube,[1,1,1],[.5,.5,.5]);
  const cabinet=asset(cube), closed=stockShadowGeometry(cabinet);
  assert.equal(closed.children[0].geometry.getAttribute('position').count / 3, 12);
  for(const from of [[.5,.5,2],[2,.5,.5],[.5,2,.5]])
    assert.ok(hits(closed,from,from.map(v=>.5-v)).length);
  disposeModelAsset(a); disposeModelAsset(cabinet);
});

test('BLEND passes light; MASK retains UV, alpha cutoff and indexed material ranges without filling its holes', () => {
  const scene = new Group(), glass = new MeshBasicMaterial({ transparent:true, opacity:.5 });
  box(scene,[1,1,1],[.5,.5,.5],glass);
  const a=asset(scene); assert.equal(stockShadowGeometry(a).children.length,0); disposeModelAsset(a);
  const mask = new MeshBasicMaterial({ alphaTest:.5 });
  const mixed = new Group(), mesh=box(mixed,[1,1,1],[.5,.5,.5],mask);
  mesh.material=[mask,glass]; mesh.geometry.clearGroups();
  mesh.geometry.addGroup(0,6,0); mesh.geometry.addGroup(6,30,1);
  mesh.position.x=2;
  const b=asset(mixed), proxy=stockShadowGeometry(b);
  assert.equal(proxy.children.length,1);
  assert.strictEqual(proxy.children[0].material,mask);
  assert.deepEqual(proxy.children[0].geometry.drawRange,{start:0,count:6});
  assert.ok(proxy.children[0].geometry.hasAttribute('uv'));
  assert.equal(proxy.children[0].matrix.elements[12],2);
  let disposed=0; mask.addEventListener('dispose',()=>disposed++);
  disposeModelAsset(b); assert.equal(disposed,1);
});

test('batched visible stock retains per-instance shadow transforms and shared asset ownership across floors/revisions', () => {
  const a=bed(), keep=ownModelAsset(a), world=new LabModelWorld();
  const shape={id:'a',asset_id:'bed',x:0,y:0,w:.2,h:.1,height_cm:120,elevation_cm:30,angle:90,flip_h:true,stock:{opacity:1}};
  world.present([shape,{...shape,id:'b',x:.4}],10,10,5,new Map([['bed',a]]),1);
  assert.equal(world.stockShadowCasters.children.length,2);
  const [first,second]=world.stockShadowCasters.children.map(g=>g.children[0].children[0]);
  assert.strictEqual(first.geometry,second.geometry);
  // Transform a known empty/solid local ray through the exact shadow matrix.
  const root=world.stockShadowCasters.children[0].children[0];
  const p=new Vector3(1,.8,-1).applyMatrix4(root.matrixWorld);
  const dir=new Vector3(0,0,1).transformDirection(root.matrixWorld);
  assert.equal(hits(world.stockShadowCasters,p.toArray(),dir.toArray()).length,0);
  const q=new Vector3(1,.2,-1).applyMatrix4(root.matrixWorld);
  assert.ok(hits(world.stockShadowCasters,q.toArray(),dir.toArray()).length);
  let disposals=0; first.geometry.addEventListener('dispose',()=>disposals++);
  world.present([shape],10,10,5,new Map([['bed',a]]),2);
  assert.strictEqual(world.stockShadowCasters.children[0].children[0].children[0].geometry,first.geometry);
  assert.equal(disposals,0);
  world.present([{...shape,stock:{opacity:0}}],10,10,5,new Map([['bed',a]]),3);
  assert.equal(world.stockShadowCasters.children.length,0);
  world.dispose(); assert.equal(disposals,0);
  keep(); assert.equal(disposals,1);
  const changed=bed(), other=bed(); assert.notStrictEqual(stockShadowGeometry(changed),stockShadowGeometry(other));
  disposeModelAsset(changed); disposeModelAsset(other);
});

test('oblique rotations, both reflections, resizing and elevation use the visible model coordinate frame', () => {
  const a=bed(),keep=ownModelAsset(a),world=new LabModelWorld();
  for(const [angle,flip_h,flip_v] of [[0,false,false],[31,true,false],[125,false,true],[270,true,true]]){
    const shape={id:'a',asset_id:'bed',x:.1,y:.3,w:.45,h:.18,height_cm:250,elevation_cm:70,angle,flip_h,flip_v,stock:{opacity:1}};
    world.present([shape],20,12,10,new Map([['bed',a]]),angle);
    const root=world.stockShadowCasters.children[0].children[0], matrix=root.matrixWorld;
    const ray=(y)=>{
      const p=new Vector3(1,y,-1).applyMatrix4(matrix),dir=new Vector3(0,0,1).transformDirection(matrix);
      return hits(world.stockShadowCasters,p.toArray(),dir.toArray());
    };
    assert.equal(ray(.8).length,0); assert.ok(ray(.2).length);
  }
  world.present([],20,12,10,new Map(),1000); assert.equal(world.stockShadowCasters.children.length,0);
  world.dispose();keep();
});

test('a low-poly slanted surface is never expanded into a more expensive voxel mesh', () => {
  const scene=new Group(), geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute([0,0,0,1,1,0,0,0,1],3));
  scene.add(new Mesh(geometry,solid())); const a=asset(scene),proxy=stockShadowGeometry(a);
  assert.equal(proxy.children[0].geometry.getAttribute('position').count/3,1);
  disposeModelAsset(a);
});
