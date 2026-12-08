import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plan3dWallContactOverlaps } from '../test-build/plan-3d-wall-contact.js';

const wall = { id:'wall',a:[0,0],b:[100,0],normal:[0,1] };
const shape = { marker:{id:'probe',x:50,y:10,diameter:16,box:{left:-10,top:-10,right:10,bottom:10}},
  angle:0,box:{left:-10,top:-10,right:10,bottom:10},radius:5,walls:{top:'wall'} };
const rect = (left,right) => [[[[left,-10],[right,-10],[right,0],[left,0],[left,-10]]]];
const levels = [{height:60,geometry:rect(0,100)},{height:140,geometry:rect(0,30)}];

test('3D contact compares the whole device body with the local wall height',()=>{
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,levels),false);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:66,thickness:10},140,levels),true);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:70,thickness:10},140,levels),true,'touching the cap is not above it');
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140),true,'inherited ordinary wall');
});

test('a narrow taller owner inside the contact span is not missed',()=>{
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,
    [levels[0],{height:140,geometry:rect(51,52)}]),true);
});

test('a wall height update changes contact without changing coordinates',()=>{
  const saved = structuredClone(shape);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,levels),false);
  assert.equal(plan3dWallContactOverlaps(shape,wall,{top:80,thickness:10},140,[{height:100,geometry:rect(0,100)}]),true);
  assert.deepEqual(shape,saved);
});
