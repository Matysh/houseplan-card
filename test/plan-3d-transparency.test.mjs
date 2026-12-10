import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial,
  OrthographicCamera, Scene, Texture, Uint8BufferAttribute,
} from 'three';
import { Plan3dTransparency } from '../test-build/plan-3d-transparency.js';
import { Plan3dFurnitureBatches } from '../test-build/plan-3d-furniture-batches.js';

function furnitureSortFixture(depths, windowDepth) {
  const scene = new Scene(), sourceGroup = new Group();
  const createPart = (z, color) => {
    const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
      -1, -1, z, 1, -1, z, 0, 1, z,
    ], 3));
    geometry.computeVertexNormals();
    return new Mesh(geometry, new MeshBasicMaterial({ color, transparent: true, depthWrite: false, opacity: .43 }));
  };
  const furniture = depths.map((z, i) => createPart(z, i % 2 ? '#f00' : '#00f'));
  const window = createPart(windowDepth, '#acc');
  const batch = new Plan3dFurnitureBatches(() => new MeshBasicMaterial({ transparent: true, depthWrite: false }));
  const camera = new OrthographicCamera(-4, 4, 4, -4, .1, 25);
  sourceGroup.add(...furniture);
  scene.add(sourceGroup, window, batch.group);
  batch.setSources(furniture);
  return {
    furniture, batch, window,
    prepare(z) {
      camera.position.set(0, 0, z);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
      batch.prepare(scene, camera);
    },
    dispose() {
      batch.dispose();
      for (const mesh of [...furniture, window]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    },
  };
}

test('furniture batches preserve exact paint order across a foreign transparent surface and camera reversal', () => {
  const fixture = furnitureSortFixture([-2, -1, 1, 2], 0);
  try {
    const { batch, furniture, window } = fixture;
    fixture.prepare(8);
    assert.equal(batch.group.children.length, 2, 'the window separates two furniture runs');
    let [back, front] = batch.group.children;
    assert.deepEqual(back.geometry.drawRange, { start: 0, count: 6 });
    assert.deepEqual(front.geometry.drawRange, { start: 6, count: 6 });
    assert.equal(back.geometry.boundingSphere.center.z, -1.5);
    assert.equal(front.geometry.boundingSphere.center.z, 1.5);
    assert.equal(back.userData.plan3dPick.occludes, false);
    assert.equal(window.layers.mask, 1);
    assert.ok(furniture.every(part => part.layers.mask === 0 && part.visible), 'originals keep their geometry for non-color passes');
    assert.deepEqual([...back.geometry.index.array], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    assert.equal(back.geometry.getAttribute('hpFurniturePaint').itemSize, 4);
    fixture.prepare(-8);
    [back, front] = batch.group.children;
    assert.equal(back.geometry.boundingSphere.center.z, 1.5);
    assert.equal(front.geometry.boundingSphere.center.z, -1.5);
    assert.deepEqual([...back.geometry.index.array], [9, 10, 11, 6, 7, 8, 3, 4, 5, 0, 1, 2]);
    batch.clear();
    assert.ok(furniture.every(part => part.layers.mask === 1), 'the next repaint can use the original BSP inputs');
  } finally { fixture.dispose(); }
});

test('coincident foreign surface keeps the original stable Three object ordering', () => {
  const fixture = furnitureSortFixture([0, 0], 0);
  try {
    fixture.prepare(8);
    assert.equal(fixture.batch.group.children.length, 0);
    assert.deepEqual(fixture.furniture.map(part => part.layers.mask), [1, 1]);
  } finally { fixture.dispose(); }
});

test('#1755 outline and furniture share the sort but never cross material strata or BSP ownership', () => {
  const scene=new Scene(), furniture=new Group(), outlines=new Group();
  const face=z=>{
    const geometry=new BufferGeometry().setAttribute('position',new Float32BufferAttribute([
      -1,-1,z, 1,-1,z, 0,1,z,
    ],3));
    geometry.computeVertexNormals();
    return new Mesh(geometry,new MeshBasicMaterial({transparent:true,opacity:.5,depthWrite:false}));
  };
  furniture.add(...[-4,-3,3,4].map(face));
  outlines.add(...[-1,1].map(face));
  const batch=new Plan3dFurnitureBatches(
    ()=>new MeshBasicMaterial({transparent:true,depthWrite:false}),
    ()=>new MeshBasicMaterial({transparent:true,depthWrite:false,forceSinglePass:true}),
  );
  const camera=new OrthographicCamera(-4,4,4,-4,.1,25);
  scene.add(furniture,outlines,batch.group);
  try {
    batch.setSources(furniture.children,outlines.children);
    for (const z of [8,-8]) {
      camera.position.z=z; camera.lookAt(0,0,0); camera.updateMatrixWorld(true);
      scene.updateMatrixWorld(true);
      batch.prepare(scene,camera);
      assert.deepEqual(batch.group.children.map(o=>o.userData.plan3dBatchKind),['furniture','outline','furniture']);
      assert.notEqual(batch.group.children[0].material,batch.group.children[1].material);
      assert.ok(outlines.children.every(mesh=>mesh.layers.mask===0 && mesh.visible));
    }
    batch.clear();
    assert.ok(outlines.children.every(mesh=>mesh.layers.mask===1),'BSP gets the original sources and masks back');
  } finally {
    batch.dispose();
    for(const m of [...furniture.children,...outlines.children]) { m.geometry.dispose(); m.material.dispose(); }
  }
});

test('a transformed BLEND mesh retains attributes at a translucent wall split', () => {
  const wallGeometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([
    0, -3, -3, 0, 3, -3, 0, 0, 3,
  ], 3));
  const wall = new Mesh(wallGeometry, new MeshBasicMaterial({ transparent: true, opacity: .5 }));
  const modelGeometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute([-1, 0, .5, 1, 0, .5, 0, 2, .5], 3))
    .setAttribute('normal', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3))
    .setAttribute('uv2', new Float32BufferAttribute([0, 0, 1, 0, .5, 1], 2))
    .setAttribute('color', new Uint8BufferAttribute([255, 0, 0, 0, 0, 255, 0, 255, 0, 0, 255, 255], 4, true));
  const map = new Texture();
  map.channel = 2;
  const plastic = new MeshBasicMaterial({ map, transparent: true, opacity: .7, vertexColors: true });
  const model = new Mesh(modelGeometry, plastic);
  model.layers.set(2);
  model.scale.set(-2, 1, 1);
  const group = new Group();
  group.position.set(.5, .25, .25);
  group.add(model);

  const transparency = new Plan3dTransparency();
  try {
    const blended = transparency.setSources([wall, model], 1);
    assert.ok(blended);
    const { geometry, material } = blended;
    assert.equal(material[1], plastic, 'texture, shader and material settings are retained');
    const pos = geometry.getAttribute('position'), uv = geometry.getAttribute('uv2');
    const rgba = geometry.getAttribute('color'), normal = geometry.getAttribute('normal');
    assert.equal(rgba.itemSize, 4);
    assert.equal(model.layers.mask, 0, 'original model is only removed from color rendering');
    const records = Array.from({ length: pos.count }, (_, i) => ({
      x: pos.getX(i), y: pos.getY(i), z: pos.getZ(i), u: uv.getX(i), red: rgba.getX(i),
      green: rgba.getY(i), alpha: rgba.getW(i), normalZ: normal.getZ(i),
    })).filter(vertex => vertex.z === .75);
    assert.ok(records.some(vertex => vertex.x === 2.5 && vertex.u === 0 && vertex.alpha === 0));
    const seam = records.filter(vertex => vertex.x === 0 && vertex.y === .25);
    assert.ok(seam.length >= 2, 'the split shares matching values on each side');
    for (const vertex of seam)
      assert.deepEqual(vertex, { x: 0, y: .25, z: .75, u: .625, red: .375, green: .625, alpha: .625, normalZ: 1 });

    const camera = new OrthographicCamera(-5, 5, 5, -5, .1, 30);
    const order = offset => {
      camera.position.set(offset, 2, 6);
      camera.lookAt(0, 0, 0);
      camera.updateMatrixWorld(true);
      transparency.prepare(camera);
      return geometry.groups.map(({ materialIndex }) => materialIndex);
    };
    assert.deepEqual(order(6), [1, 0, 1]);
    // Structural materials retain their actual front face; the opposite
    // camera still paints the two GLB fragments without wrongly facing it.
    assert.deepEqual(order(-6), [1]);
    transparency.clear();
    assert.equal(model.layers.mask, 4, 'original layer is restored on disabling transparency');
  } finally {
    transparency.clear();
    map.dispose();
    modelGeometry.dispose();
    wallGeometry.dispose();
    plastic.dispose();
    wall.material.dispose();
  }
});
