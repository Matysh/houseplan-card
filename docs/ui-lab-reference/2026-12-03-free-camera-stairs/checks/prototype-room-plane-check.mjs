import assert from 'node:assert/strict';
import {Matrix4, PerspectiveCamera, OrthographicCamera, Vector3, Vector4} from 'three';
import {plan3dLabelPlane} from './plan-3d-label-plane.js';

const anchor=[120,18,240],unit=.8,width=908,height=828;
for(const camera of [new PerspectiveCamera(50,width/height,1,10000),new OrthographicCamera(-400,400,365,-365,1,10000)]) {
 for(const yaw of [0,.5,1.7,3.8])for(const elevation of [25,75,600]) {
  camera.position.set(anchor[0]+Math.sin(yaw)*450,elevation+anchor[1],anchor[2]+Math.cos(yaw)*450);
  camera.lookAt(...anchor);camera.updateMatrixWorld(true);
  const css=new Matrix4().fromArray(plan3dLabelPlane(camera,anchor,unit,width,height));
  const centre=new Vector3(...anchor).project(camera);
  for(const [x,y] of [[-90,-10],[90,-10],[-90,30],[90,30]]) {
   const hit=new Vector4(x,y,0,1).applyMatrix4(css);
   const world=new Vector3(anchor[0]+x/unit,anchor[1],anchor[2]+y/unit).project(camera);
   assert.ok(Math.abs(hit.x/hit.w-(world.x-centre.x)*width/2)<1e-8,'same horizontal hit position as fixed world plane');
   assert.ok(Math.abs(hit.y/hit.w+(world.y-centre.y)*height/2)<1e-8,'same vertical hit position as fixed world plane');
  }
 }
}
console.log('PASS: planar room label and hit surface agree across perspective/orthographic cameras, 4 yaw angles and 3 elevations.');
