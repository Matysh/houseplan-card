import assert from 'node:assert/strict';
import {Vector3,Mesh,MeshBasicMaterial,DoubleSide,Raycaster} from 'three';
import {plan3dCamera} from './plan-3d-camera.js';
import {isoCameraFor} from './iso-projection.js';
import {Plan3dFreeCamera} from './plan-3d-free-camera.js';
import {physicalStairVolume} from './stairs-volume.js';
import {planFaceMesh} from './plan-3d-mesh.js';
const bounds={x:100,y:80,w:1100,h:700},crop={x:-20,y:60,w:900,h:520};
for(const turn of [0,45,90,135,180,225,270,315]) {
 const exact=plan3dCamera(isoCameraFor(turn),bounds,bounds,84,crop);
 const free=new Plan3dFreeCamera(exact,.6,bounds,900/520);
 for(const point of [[100,0,80],[500,84,300],[900,60,650]]) {
  const a=new Vector3(...point).project(exact),b=new Vector3(...point).project(free.camera);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y)<1e-10,'enter free without visual jump');
 }
 free.orbit(170,10000,900,520);free.update(900/520);
 assert.equal(free.altitude,90);assert.ok(free.camera.matrixWorld.elements.every(Number.isFinite));
 free.orbit(0,-10000,900,520);free.update(900/520);assert.equal(free.altitude,0);
 const before=free.camera.position.clone(),direction=free.camera.getWorldDirection(new Vector3());
 for(let i=0;i<100;i++){free.dolly(1,.5,.5);free.update(900/520);}
 assert.ok(free.camera.position.distanceTo(before)>100);
 assert.ok(free.camera.position.y>=72-1e-8);
 assert.ok(free.camera.getWorldDirection(new Vector3()).dot(direction)>.999);
 const restored=new Plan3dFreeCamera(exact,.6,bounds,900/520,free.state());
 assert.ok(restored.camera.position.distanceTo(free.camera.position)<1e-8);
}
const stair={id:'s',kind:'straight',x:.5,y:.5,angle:0,direction:'forward',length:.24,width:.1,height_cm:280};
const solid=physicalStairVolume(stair,5),open=physicalStairVolume({...stair,undercut:true},5);
assert.equal(open.height,solid.height);assert.deepEqual(open.footprint,solid.footprint);
const bottoms=open.faces.filter(f=>f.name.startsWith('underside-')&&!f.name.startsWith('underside-riser'));
assert.ok(bottoms.length>0&&bottoms.length<open.steps);
assert.ok(bottoms.every(f=>f.vertices.every(p=>p[2]>0)),'visible undersides stay above the floor');
for(const angle of [0,37,90,173])for(const height_cm of [20,140,280,1000])for(const undercut of [false,true]) {
 const volume=physicalStairVolume({...stair,angle,height_cm,undercut},5);
 assert.equal(Math.min(...volume.faces.flatMap(f=>f.vertices.map(p=>p[2]))),0,'stairs stay grounded');
 assert.ok(volume.faces.every(f=>!f.vertices.every(p=>p[2]===0)),'no duplicate floor-contact surface');
}
for(const f of open.faces)for(let i=0;i<f.vertices.length;i++){
 const a=f.vertices[i],b=f.vertices[(i+1)%f.vertices.length];
 assert.ok(Math.abs(a[2]-b[2])<1e-8||Math.hypot(a[0]-b[0],a[1]-b[1])<1e-8,'no sloping underside edge');
}
const mesh=volume=>new Mesh(planFaceMesh(volume.faces.map(f=>[f.vertices])),new MeshBasicMaterial({side:DoubleSide}));
const ray=new Raycaster(new Vector3(580,20,350),new Vector3(0,0,1));
assert.ok(ray.intersectObject(mesh(solid)).length>0,'solid blocks underneath');
assert.equal(ray.intersectObject(mesh(open)).length,0,'open underside is really empty');
console.log('PASS: 8 exact-to-free projections; pole/height/forward travel/restore; stepped underside and open ray.');
