import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferAttribute, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, Texture } from 'three';
import { Plan3dMarkerBatches } from '../test-build/plan-3d-marker-batches.js';
import { planPrismMesh } from '../test-build/plan-3d-mesh.js';

function marker(id, x, rank = 0, shape = 'box') {
  const mesh = planPrismMesh([[[[-1,-1],[1,-1],[1,1],[-1,1]]]],-1,0);
  mesh.groups[1].count += mesh.groups.pop().count;
  const body = new Mesh(mesh, ['#aa2810','#808080'].map(color => new MeshBasicMaterial({
    color, toneMapped:false, polygonOffset:rank>0, polygonOffsetUnits:-16*rank,
  })));
  body.position.x=x;
  body.renderOrder=id;
  body.userData.plan3dPick={id:String(id),geometryOnly:true};
  return {body,shape};
}

function camera(x=0,z=8) {
  const camera = new PerspectiveCamera(35,1,.1,100);
  camera.position.set(x,0,z);
  camera.lookAt(x,0,0);
  camera.updateMatrixWorld(true);
  return camera;
}

test('#1755 state changes touch only their paint interval and keep exact source transforms and ID', () => {
  const batch=new Plan3dMarkerBatches();
  const a=marker(1,0),b=marker(2,5);
  try {
    batch.present([a,b]);
    const [draw]=batch.group.children;
    assert.equal(batch.group.children.length,1);
    const colors=draw.geometry.getAttribute('hpMarkerPaint');
    const before=[...colors.array];
    colors.clearUpdateRanges();
    a.body.material[0].color.set('#2255ff');
    batch.present([a,b]);
    assert.equal(batch.group.children[0],draw);
    const cap = a.body.geometry.groups[0].count;
    assert.deepEqual(colors.updateRanges,[{start:0,count:cap*3}]);
    assert.deepEqual([...colors.array.slice(cap*3)], before.slice(cap*3));

    const view=camera();
    batch.prepare(view);
    assert.deepEqual(draw.userData.plan3dPick,{occludes:false});
    assert.deepEqual([a.body.layers.mask,a.body.visible,a.body.userData.plan3dPick.id],[0,true,'1']);
    b.body.position.x+=1;
    batch.present([a,b]);
    assert.equal(batch.group.children[0],draw,'moving an already separate body reuses geometry and UVs');
    const shader={uniforms:{},vertexShader:'#include <common>\n#include <project_vertex>',fragmentShader:'#include <common>\nvec4 diffuseColor = vec4( diffuse, opacity );'};
    draw.material.onBeforeCompile(shader);
    draw.onBeforeRender(null,null,view);
    const wanted=new Matrix4().multiplyMatrices(view.matrixWorldInverse,b.body.matrixWorld);
    assert.deepEqual([...shader.uniforms.hpMarkerModelView.value.slice(32,48)], [...Float32Array.from(wanted.elements)]);
    batch.clear();
    assert.equal(b.body.layers.mask,1);
  } finally { batch.clear(); }
});

test('#1755 atlas ownership moves only the affected chunk and holds unchanged neighbors', () => {
  const batch=new Plan3dMarkerBatches(), page=new Texture(), newPage=new Texture();
  const bodies=[marker(1,0),marker(2,5),marker(3,10)];
  const attach=(body,map)=>{
    body.material[0].map=map;
    body.geometry.setAttribute('uv',new BufferAttribute(new Float32Array(body.geometry.getAttribute('position').count*2),2));
  };
  try {
    for(const {body} of bodies) attach(body,page);
    batch.present(bodies);
    const edge=batch.group.children.find(mesh=>!mesh.material.map);
    const old=batch.group.children.find(mesh=>mesh.material.map===page);
    const disposed=[];
    old.geometry.addEventListener('dispose',()=>disposed.push(old));
    page.addEventListener('dispose',()=>disposed.push(page));
    attach(bodies[2].body,newPage);
    batch.present(bodies);
    assert.equal(batch.group.children.find(mesh=>!mesh.material.map),edge);
    assert.notEqual(batch.group.children.find(mesh=>mesh.material.map===page),old);
    assert.ok(batch.group.children.find(mesh=>mesh.material.map===newPage));
    assert.deepEqual(disposed,[old],'the atlas page still belongs to the source atlas');
  } finally { batch.clear(); page.dispose(); newPage.dispose(); }
});

test('#1755 touching or partly overlapping bodies keep their ordered draw, exact ranked stacks can batch', () => {
  const batch = new Plan3dMarkerBatches();
  const a=marker(1,0), b=marker(2,5,1);
  try {
    batch.present([a,b]);batch.prepare(camera());
    assert.equal(batch.group.children.length,2);
    b.body.position.x=2.0005;
    batch.present([a,b]);batch.prepare(camera());
    assert.equal(batch.group.children.length,0,'a sub-thickness gap remains original at different depthRank too');
    assert.equal(a.body.layers.mask,1);
    b.body.position.x=.5;
    batch.present([a,b]);batch.prepare(camera());
    assert.equal(batch.group.children.length,0,'partly coincident volumes remain original');
    b.body.position.x=0;
    batch.present([a,b]);batch.prepare(camera());
    assert.equal(batch.group.children.length,2);
    assert.equal(a.body.layers.mask,0);
    batch.prepare(camera(0,.1));
    assert.equal(batch.group.visible,false,'near cut restores original draw order before bias can clamp');
    assert.equal(b.body.layers.mask,1);
    batch.prepare(camera());
    assert.equal(batch.group.visible,true);
    assert.equal(b.body.layers.mask,0);
  } finally { batch.clear(); }
});

test('#1755 a moving vacuum and any device it can contact stay independent for all positions', () => {
  const batch = new Plan3dMarkerBatches();
  const robot = {...marker(1,10),moving:true};
  const dock = marker(2,0), wall = marker(3,0);
  wall.body.position.y = 5;
  try {
    batch.present([robot,dock,wall]);
    batch.prepare(camera());
    const [paint] = batch.group.children;
    assert.ok(paint);
    assert.deepEqual([robot.body,dock.body,wall.body].map(body=>body.layers.mask),[1,1,0]);
    robot.body.position.x = 0;
    batch.present([robot,dock,wall]);
    batch.prepare(camera());
    assert.equal(batch.group.children[0],paint,'the robot does not invalidate the static batches');
    assert.deepEqual([robot.body,dock.body,wall.body].map(body=>body.layers.mask),[1,1,0]);
  } finally { batch.clear(); }
});
