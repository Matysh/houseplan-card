import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {Plan3dFreeCamera} from './plan-3d-free-camera.js';
import {plan3dCamera} from './plan-3d-camera.js';
import {isoCameraFor} from './iso-projection.js';
const bounds={x:100,y:80,w:1100,h:700},room={x:830,y:530,w:280,h:220};
let cases=0;
for(const aspect of [1.5,.65])for(const elevation of [0,5,25,55,90])for(const yaw of [0,47,193,359]) {
  const seed=plan3dCamera(isoCameraFor(45),bounds,bounds,84,bounds);
  const free=new Plan3dFreeCamera(seed,.6,bounds,aspect);
  const initial=free.state();initial.yaw=yaw*Math.PI/180;initial.elevation=elevation*Math.PI/180;
  initial.focus=[500,90,400];initial.position=[500+Math.sin(initial.yaw)*Math.cos(initial.elevation)*1200,
    90+Math.sin(initial.elevation)*1200,400+Math.cos(initial.yaw)*Math.cos(initial.elevation)*1200];
  free.interpolate(initial,initial,1,aspect);free.update(aspect);
  const from=free.state(),first=free.camera.clone();
  const destination=new Plan3dFreeCamera(free.camera,.6,bounds,aspect,from);
  destination.fit(room,84,true,aspect);
  const to=destination.state();
  assert.equal(to.yaw,from.yaw);assert.equal(to.elevation,from.elevation);
  for(const x of [room.x,room.x+room.w])for(const z of [room.y,room.y+room.h])for(const y of [0,84]) {
    const p=new Vector3(x,y,z).project(destination.camera);
    assert.ok(Math.abs(p.x)<.88001&&Math.abs(p.y)<.88001&&p.z>=-1&&p.z<=1,'physical room fits');
  }
  let distance=Infinity;
  for(let i=0;i<=100;i++) {
    const t=i/100;
    free.interpolate(from,to,t*t*(3-2*t),aspect);free.update(aspect);
    assert.ok(free.camera.quaternion.angleTo(first.quaternion)<1e-7,'keep viewing angle');
    const remaining=free.camera.position.distanceTo(destination.camera.position);
    assert.ok(remaining<=distance+1e-8,'smoothly approach destination');distance=remaining;
    if(!i)assert.ok(free.camera.position.distanceTo(first.position)<1e-9,'no initial jump');
  }
  assert.ok(distance<1e-8,'exact endpoint');cases++;
}
console.log(`PASS: ${cases} room fits preserve orientation, contain the room, and interpolate without a starting jump.`);
