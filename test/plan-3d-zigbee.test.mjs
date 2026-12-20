import assert from 'node:assert/strict';
import test from 'node:test';
import { OrthographicCamera, Vector3 } from 'three';
import { Plan3dZigbeeRoutes } from '../test-build/plan-3d-zigbee.js';

const camera=new OrthographicCamera(-100,100,100,-100,1,1000);
const box={left:0,top:0,width:400,height:400};
const makeAnchors=(x,y)=>new Map([
  ['source',{point:new Vector3(0,0,0),clearance:13}],
  ['target',{point:new Vector3(x,y,0),clearance:6}],
]);
const present=(routes,anchors,direction='toward-target')=>routes.present([
  {origin:'source',target:'target',direction,color:'#ff6500'},
],id=>anchors.get(id),camera,box,1);
const points=root=>{
  const [shaft,head]=root.children;
  const axis=new Vector3(0,1,0).applyQuaternion(head.quaternion);
  return [shaft.position.clone().addScaledVector(axis,-shaft.scale.y/2),
    head.position.clone().addScaledVector(axis,head.scale.y/2)];
};

test('a short Zigbee arrow takes both full endpoint clearances at different heights',()=>{
  const routes=new Plan3dZigbeeRoutes(), anchors=makeAnchors(31,20);
  for(const direction of ['toward-target','toward-origin']) {
    assert.equal(present(routes,anchors,direction),true);
    const [start,end]=points(routes.group.children[0]);
    const [source,target]=direction==='toward-target'?[start,end]:[end,start];
    assert.ok(Math.abs(source.x-13.75)<1e-10,`source clearance: ${source.x}`);
    assert.ok(Math.abs(31-target.x-6.75)<1e-10,`target clearance: ${31-target.x}`);
    assert.ok(target.x>source.x);
  }
  routes.dispose();
});

test('touching endpoints retire the previous ink rather than drawing a backward route across a core',()=>{
  const routes=new Plan3dZigbeeRoutes();
  assert.equal(present(routes,makeAnchors(31,0)),true);
  assert.equal(routes.group.visible,true);
  assert.equal(present(routes,makeAnchors(20,1)),true);
  assert.equal(routes.group.visible,false);
  assert.equal(present(routes,makeAnchors(20,1)),false);
  routes.dispose();
});
