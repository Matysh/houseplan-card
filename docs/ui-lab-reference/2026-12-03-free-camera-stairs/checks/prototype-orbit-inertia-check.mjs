import assert from 'node:assert/strict';
import {orbitReleaseVelocity,orbitCoastStep} from './plan-3d-inertia.js';
const flick=[{x:0,y:0,at:0},{x:.3,y:.1,at:50},{x:.7,y:.2,at:100}];
const velocity=orbitReleaseVelocity(flick,105);
assert.ok(velocity.x>0&&velocity.y>0);
assert.ok(Math.hypot(velocity.x,velocity.y)<=6.00001);
assert.equal(orbitReleaseVelocity(flick,250),undefined,'holding before release stops momentum');
assert.equal(orbitReleaseVelocity([{x:0,y:0,at:0},{x:.02,y:0,at:100}],100),undefined,'slow precision movement stays still');
assert.equal(orbitReleaseVelocity([{x:0,y:0,at:0}],10),undefined,'tap does not launch');
const reverse=orbitReleaseVelocity([...flick,{x:.9,y:.2,at:180},{x:.5,y:.2,at:230},{x:.1,y:.2,at:280}],285);
assert.ok(reverse.x<0,'latest flick direction wins');
const integrate=hz=>{let v=velocity,x=0,y=0,last=Infinity;
 for(let i=0;i<hz*3;i++){const step=orbitCoastStep(v,1/hz);x+=step.x;y+=step.y;v=step.velocity;
 const speed=Math.hypot(v.x,v.y);assert.ok(speed<last);last=speed;}
 assert.ok(last<.02,'comes to rest');return{x,y};};
const fine=integrate(120);
for(const hz of [6,15,30,60]) {const result=integrate(hz);assert.ok(Math.hypot(result.x-fine.x,result.y-fine.y)<1e-10,'same coast at every frame rate');}
console.log('PASS: flick, hold, slow drag, tap, direction reversal, bounded speed and identical decay at 6–120 FPS.');
