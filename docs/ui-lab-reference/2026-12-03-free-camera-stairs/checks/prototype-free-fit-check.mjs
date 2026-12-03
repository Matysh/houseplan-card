import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {Plan3dFreeCamera} from './plan-3d-free-camera.js';
import {plan3dCamera} from './plan-3d-camera.js';
import {isoCameraFor} from './iso-projection.js';
const b={x:100,y:80,w:1100,h:700};
const cam=new Plan3dFreeCamera(plan3dCamera(isoCameraFor(45),b,b,84,b),.6,b,1100/700);
cam.orbit(170,-80,1100,700);cam.fit(b,84);
let maximum=0;
for(const x of [100,1200])for(const z of [80,780])for(const y of [0,84]) {
 const p=new Vector3(x,y,z).project(cam.camera);maximum=Math.max(maximum,Math.abs(p.x),Math.abs(p.y));
 assert.ok(p.z>=-1&&p.z<=1&&Math.abs(p.x)<=.880001&&Math.abs(p.y)<=.880001);
}
assert.ok(maximum>.8799);
console.log('PASS: free Fit all fills the viewport with a 12% margin.');
