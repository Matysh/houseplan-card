import assert from 'node:assert/strict';
import {createIsoStructuralSource} from './iso-scene-geometry.js';
import {wallKey} from './wall-thickness.js';
import {buildIsoOpeningBasis} from './iso-openings.js';
import {plan3dWallShell,plan3dWallInk,plan3dWallSideFaces} from './plan-3d-wall-shell.js';
let cases=0;
for(const angle of [0,27,90,35,135]) for(const gap of [1,5,50]) {
 const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180);
 const pt=([x,y])=>[x*c-y*s+100.123,x*s+y*c+80.456];
 const along=([x,y])=>(x-100.123)*c+(y-80.456)*s;
 const poly=[[0,0],[400,0],[400,300],[0,300]].map(pt);
 const ops=[['door',100,80,0,200],['window',140+gap+60,120,90,110]].map(([type,x,length,sill_height_cm,height_cm],i)=>{const [rx,ry]=pt([x,0]);return{id:String(i),type,rx,ry,rlen:length,angle,sill_height_cm,height_cm};});
 const physical=createIsoStructuralSource({space:{id:'probe',rooms:[{id:'room',poly}],partitions:[],wall_columns:[],wall_segments:[],room_drafts:[]},rawSpace:{settings:{wall_section_height_cm:280}},openings:ops,walls:poly.map((a,i)=>({key:wallKey(a,poly[(i+1)%4],.001),cm:20})),openCuts:[],roomOpenings:()=>ops.map(o=>({x:o.rx,y:o.ry,length:o.rlen,angle})),partitionCuts:()=>[],onBuild:()=>{},gridPitch:5,cellCm:5,coordinateScale:1,wallKeyPitch:.001}).build();
 assert.ok(physical.walls.length,'fixture must contain a host wall'); const frozen=JSON.stringify(physical);
 const shell=plan3dWallShell(physical.walls,physical.openings,physical.wallHeight);
 assert.equal(shell.joined,true);
 assert.equal(shell.bands.at(-1).polygons.length,1,`continuous upper wall: ${angle}/${gap}`);
 const roof=Math.max(...physical.openings.map(o=>o.apertureTop));
 const v=plan3dWallInk(shell.bands).vertical;
 const segments=Array.from({length:v.length/6},(_,i)=>v.slice(i*6,i*6+6));
 assert.ok(segments.length>=8,'room corners remain');
 const extra=segments.filter(([x,l,y,,h])=>along([x,y])>20&&along([x,y])<380&&h>roof+1e-8);
 assert.equal(extra.length,0,`no phantom jamb edges above aperture: ${angle}/${gap}`);
 const faces=plan3dWallSideFaces(shell.bands);
 const interiorAbove=faces.filter(face=>Math.max(...face.map(p=>p[2]))>roof+1e-8&&face.every(p=>along(p)>20&&along(p)<380)&&Math.max(...face.map(along))-Math.min(...face.map(along))<1e-7);
 assert.equal(interiorAbove.length,0,'no internal planes (not merely hidden strokes)');
 assert.equal(JSON.stringify(physical),frozen,'source plan unchanged');
 cases++;
}
// Deliberate gaps much larger than roundoff must remain gaps, not be healed.
const rect=(a,b)=>[[[a,-5],[b,-5],[b,5],[a,5],[a,-5]]];
const opening=buildIsoOpeningBasis({id:'door',sourceIndex:0,type:'door',x:100,y:0,length:120,angle:0,flipH:false,flipV:false,face:{ox:0,oy:5,cm:20,side:1},topShift:20,height_cm:200},280);
const detached=plan3dWallShell([rect(0,40-1e-7),rect(160+1e-7,200)],[opening],280);
assert.equal(detached.bands.at(-1).polygons.length,3,'real separate geometry is preserved');
console.log(`PASS ${cases} adjacent opening cases; upper faces, edge ink, corners, input immutability and real gaps`);

