import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {Plan3dMarkerLayer} from './plan-3d-markers.js';

const paints=[];
const context={fillRect(){},translate(){},scale(){},rotate(){},fillText(){},
  getImageData(x,y,w,h){paints.push(w);return {data:new Uint8ClampedArray(w*h*4)};}};
const layer=new Plan3dMarkerLayer({createElement(){return {getContext(){return context;}};}});
const markers=[{id:'one',center:[0,0],height:20,diameter:40,faces:[{
  left:-.5,right:.5,top:-.5,bottom:.5,rx:.5,ry:.5,color:'#222',edge:'#808080',foreground:'#fff',
  glyph:{kind:'text',value:'42',font:'sans-serif',fraction:.5},
}]}];
const camera=new PerspectiveCamera(50,1,1,5000);
const present=distance=>{
  camera.position.set(0,20+distance,distance*.25);camera.lookAt(0,20,0);camera.updateMatrixWorld(true);
  layer.present(markers,1,{camera,width:1600,height:1600});
  return layer.group.children[0];
};
let body=present(2500);
assert.equal(paints.at(-1),64,'overview is inexpensive');
const coarse=body.geometry.getAttribute('position').count;
body=present(70);
assert.equal(paints.at(-1),1024,'free-camera approach upgrades raster despite unchanged nominal density');
assert.ok(body.geometry.getAttribute('position').count>coarse,'close-up circle has finer geometry');
assert.equal(body.position.y,20,'cap height remains authored');
const highGeometry=body.geometry,highTexture=body.material[0].map,paintCount=paints.length;
body=present(71);
assert.equal(body.geometry,highGeometry,'nearby camera poses reuse geometry');
assert.equal(body.material[0].map,highTexture,'nearby camera poses reuse texture');
assert.equal(paints.length,paintCount,'unchanged quality does not rerasterize');
body=present(2500);
assert.equal(paints.at(-1),64,'zooming out releases the high-resolution allocation');
assert.equal(body.geometry.getAttribute('position').count,coarse);
camera.position.set(0,20,0);camera.lookAt(0,20,100);camera.updateMatrixWorld(true);
layer.present(markers,1,{camera,width:1600,height:1600});
assert.ok(layer.group.children[0].geometry.getAttribute('position').count>0,'near-plane crossing stays finite');
layer.dispose();
console.log('PASS: unchanged-crop dolly quality, curved silhouette, cache reuse, zoom-out release and near-plane crossing.');
