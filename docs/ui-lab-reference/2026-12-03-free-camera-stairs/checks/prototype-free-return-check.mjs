import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {plan3dCamera} from './plan-3d-camera.js';
import {isoCameraFor} from './iso-projection.js';
import {Plan3dFreeCamera} from './plan-3d-free-camera.js';
const bounds={x:100,y:80,w:1100,h:700},crop={x:-20,y:60,w:900,h:520},aspect=900/520;
for(const turn of [0,45,90,135,180,225,270,315]) {
  const exact=plan3dCamera(isoCameraFor(turn),bounds,bounds,84,crop);
  const target=new Plan3dFreeCamera(exact,.6,bounds,aspect).state();
  const free=new Plan3dFreeCamera(exact,.6,bounds,aspect);
  free.orbit(135,-90,900,520);free.update(aspect);
  free.pan(80,40,900,520);free.dolly(12,.6,.4);free.update(aspect);
  const from=free.state(),initial=free.camera.clone();
  free.interpolate(from,target,0,aspect);free.update(aspect);
  assert.ok(free.camera.position.distanceTo(initial.position)<1e-9);
  assert.ok(free.camera.quaternion.angleTo(initial.quaternion)<1e-7);
  let distance=Infinity;
  for(let i=0;i<=100;i++) {
    free.interpolate(from,target,i/100,aspect);free.update(aspect);
    const remaining=free.camera.position.distanceTo(exact.position);
    assert.ok(remaining<=distance+1e-8,'position approaches preset continuously');distance=remaining;
    assert.ok(free.camera.matrixWorld.elements.every(Number.isFinite));
  }
  assert.ok(free.camera.position.distanceTo(exact.position)<1e-9);
  for(const point of [[100,0,80],[500,84,300],[900,60,650]]) {
    const a=new Vector3(...point).project(exact),b=new Vector3(...point).project(free.camera);
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-10,'last frame matches exact preset crop');
  }
}
const exact=plan3dCamera(isoCameraFor(0),bounds,bounds,84,crop);
const free=new Plan3dFreeCamera(exact,.6,bounds,aspect),from=free.state(),to=free.state();
from.yaw=359*Math.PI/180;to.yaw=1*Math.PI/180;
free.interpolate(from,to,.5,aspect);
assert.ok(Math.min(free.azimuth,360-free.azimuth)<1e-8,'cross 360 by the short arc');
console.log('PASS: continuous return from 8 free poses; exact preset endpoints and crop; shortest turn across 360.');
