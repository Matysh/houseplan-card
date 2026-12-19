import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan3dWallContactOverlaps } from '../test-build/plan-3d-wall-contact.js';
import { CONTACT_EPS } from '../test-build/device-contact-geometry.js';
import { DeviceContactRenderer, pulseClearance } from '../test-build/device-contact-render.js';
import { DeviceContactScene } from '../test-build/device-contact-scene.js';
import { contactAtWall, contactShapeJoinDepth } from '../test-build/device-contact-geometry.js';
import { markerContactChains } from '../test-build/iso-marker-outline.js';
import { isoDeviceFaceBounds } from '../test-build/iso-device-face.js';

const wall = { id:'wall',a:[0,0],b:[100,0],normal:[0,1] };
const shape = { marker:{id:'probe',x:50,y:10,diameter:16,box:{left:-10,top:-10,right:10,bottom:10}},
  angle:0,box:{left:-10,top:-10,right:10,bottom:10},radius:5,walls:{top:'wall'} };
const rect = (left,right) => [[[[left,-10],[right,-10],[right,0],[left,0],[left,-10]]]];
const levels = [{height:60,geometry:rect(0,100)},{height:140,geometry:rect(0,30)}];

test('3D contact compares the whole device body with the local wall height',()=>{
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,levels),false);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:66,thickness:10},140,levels),true);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:70,thickness:10},140,levels),false,'a device resting on the cap is wholly above its wall face');
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140),true,'inherited ordinary wall');
});

test('a narrow taller owner inside the contact span is not missed',()=>{
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,
    [levels[0],{height:140,geometry:rect(51,52)}]),true);
});

test('a saved contact gap within recognition tolerance still reads the actual wall plane',()=>{
  const shifted={...shape,marker:{...shape.marker,y:shape.marker.y+CONTACT_EPS/2}};
  assert.equal(plan3dWallContactOverlaps(shifted,wall,{top:50,thickness:10},140,levels),true);
});

test('a wall height update changes contact without changing coordinates',()=>{
  const saved = structuredClone(shape);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,levels),false);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,[{height:100,geometry:rect(0,100)}]),true);
  assert.deepEqual(shape,saved);
});

test('raised joined bodies keep one enclosing contour, including a retained wall and a turned badge',()=>{
  for(const yaw of [0,45,90,135]) {
    const renderer=new DeviceContactRenderer(), wall={id:'wall',a:[-500,0],b:[500,0],normal:[0,1]};
    const marker={id:'a',x:0,y:100,diameter:80,box:{left:-51,right:195,top:-51,bottom:51}};
    const first=contactAtWall(marker,wall)[0].shape;
    const step=first.box.right-first.box.left-contactShapeJoinDepth(first,first,'right');
    renderer.scene=new DeviceContactScene([first.marker,{...first.marker,id:'b',x:first.marker.x+step}],[wall]);
    renderer.plane=[1,0,0,1];renderer.glassProjection={camera:{rotDeg:yaw}};
    const writes=[];
    // Only the DOM measurement boundary is synthetic. The real scene, present(),
    // face orientation, height filtering and contour union execute unchanged.
    for(const id of ['a','b']) {
      const shell={className:'measured-'+id,matches:()=>false,querySelectorAll:()=>[],style:{setProperty:(...args)=>writes.push(args)}};
      const element={querySelector:()=>shell,classList:{contains:()=>false}};
      renderer.elements.set(id,{element});
      renderer.faces.set(JSON.stringify([shell.className]),[
        {left:-.5,right:.5,top:-.5,bottom:.5,rx:.5,ry:.5},
        {left:.6,right:2.3,top:-.22,bottom:.22,rx:.22,ry:.22},
      ]);
    }
    const ids=new Set(['a','b']), levels=new Map([['a','70'],['b','70']]);
    assert.deepEqual(renderer.scene.component('a'),['a','b'],'input is a real connected pair');
    renderer.volumeOutlines(ids,levels);const planar=JSON.stringify([...renderer.scene.shapes]),written=writes.length;
    for(const allow of [()=>false,shape=>shape.marker.id==='b']) {
      const outlines=renderer.volumeOutlines(ids,levels,allow);
      assert.equal(outlines.length,1);assert.deepEqual(outlines[0].members,['a','b']);
      const chains=markerContactChains(outlines[0].outline).map(chain=>[...chain]);
      // Wall-owned spans deliberately omit stroke. Join contiguous open pieces
      // before closing across that span; two detached outer rings cannot join.
      const same=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])<1e-5;
      for(let changed=true;changed&&chains.length>1;) {
        changed=false;
        outer:for(let i=0;i<chains.length;i++)for(let j=i+1;j<chains.length;j++) {
          let a=chains[i],b=chains[j];
          if(same(a[0],b[0]))a=[...a].reverse();
          else if(same(a.at(-1),b.at(-1)))b=[...b].reverse();
          else if(same(a[0],b.at(-1)))[a,b]=[b,a];
          if(same(a.at(-1),b[0])) {
            chains[i]=[...a,...b.slice(1)];chains.splice(j,1);changed=true;break outer;
          }
        }
      }
      assert.equal(chains.length,1,`joined contour stays connected at yaw ${yaw}`);
      const ring=chains[0],contains=(x,y)=>{
        let inside=false;
        for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
          const a=ring[i],b=ring[j];
          if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;
        }
        return inside;
      };
      for(const id of ids) {
        const shape=renderer.scene.shapes.get(id),d=shape.marker.diameter;
        for(const face of renderer.volumeFaces(id)) {
          const b=isoDeviceFaceBounds([face]),cx=(b.left+b.right)/2,cy=(b.top+b.bottom)/2;
          for(const [x,y] of [[b.left,cy],[b.right,cy],[cx,b.top],[cx,b.bottom]])
            assert.ok(contains(shape.marker.x+x*d,shape.marker.y+y*d),`${id} body fits contour at yaw ${yaw}`);
        }
      }
    }
    assert.equal(writes.length,written,'height-only filtering does not repaint canonical DOM');
    const split=renderer.volumeOutlines(ids,new Map([['a','70'],['b','55']]),shape=>shape.marker.id==='b');
    assert.equal(split.length,2,'different elevations retain separate physical contours');
    assert.equal(JSON.stringify([...renderer.scene.shapes]),planar,'planar basis, graph and positions unchanged');
  }
});

test('paired activity leaves a gap for adjacent faces, including unequal diameters', () => {
  const a = {left:0,top:0,right:48,bottom:24};
  const b = {left:52,top:0,right:64,bottom:12};
  const c = {left:0,top:28,right:24,bottom:52};
  const group = [a,b,c];
  assert.deepEqual(pulseClearance(a,group,24), {right:1.84/24,bottom:1.84/24});
  assert.deepEqual(pulseClearance(b,group,12), {left:1.84/12});
  assert.deepEqual(pulseClearance(a,[a],24), {});
});
