import assert from 'node:assert/strict';
import {Box3,Vector3} from 'three';
import {plan3dCamera} from './plan-3d-camera.js';
import {isoCameraFor} from './iso-projection.js';
import {Plan3dFreeCamera} from './plan-3d-free-camera.js';
const bounds={x:100,y:80,w:1100,h:700},crop={x:-20,y:60,w:900,h:520},aspect=900/520;
const world=new Box3(new Vector3(100,0,80),new Vector3(1200,180,780));
const exact=plan3dCamera(isoCameraFor(0),bounds,bounds,84,crop);
const free=new Plan3dFreeCamera(exact,.6,bounds,aspect);
free.orbit(0,10000,900,520);free.update(aspect);
const top=new Vector3(500,84,300),surface=top.clone().add(new Vector3(0,.001,0));
const before=top.clone().project(free.camera),oldGap=Math.abs(surface.clone().project(free.camera).z-before.z);
free.update(aspect,world);
const after=top.clone().project(free.camera),newGap=Math.abs(surface.clone().project(free.camera).z-after.z);
assert.ok(Math.hypot(before.x-after.x,before.y-after.y)<1e-10,'clipping must not move any surface');
assert.ok(newGap>oldGap*100,'distant top view retains more than 100 times the depth precision');
for(const x of [100,1200])for(const y of [0,180])for(const z of [80,780]) {
  const p=new Vector3(x,y,z).project(free.camera);assert.ok(p.z>=-1&&p.z<=1,'entire scene remains inside clip range');
}
const inside=free.state();inside.position=[600,100,400];inside.focus=[600,100,200];inside.elevation=0;inside.yaw=0;
const walk=new Plan3dFreeCamera(exact,.6,bounds,aspect,inside);walk.update(aspect,world);
assert.equal(walk.camera.near,.6,'walking inside keeps the centimetre near plane');
console.log(`PASS: depth precision improved ${Math.round(newGap/oldGap)}x; projection unchanged; scene not clipped; inside-room near retained.`);
