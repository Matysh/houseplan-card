import assert from 'node:assert/strict';
import { captionSides } from './plan-3d-caption-depth.js';

const width=9,height=9,data=new Uint8ClampedArray(width*height*4);
for(let y=1;y<8;y++)for(let x=1;x<8;x++) {
  if(x>=3&&x<=5&&y>=3&&y<=5)continue;
  data[(y*width+x)*4+3]=255;
}
const vertices=[];
captionSides({width,height,data},{x:-4.5,y:-4.5,w:9,h:9},[100,30,200],1,2.4,vertices);
assert.ok(vertices.length>0);
for(let i=0;i<vertices.length;i+=3) {
  assert.ok(vertices[i]>=96&&vertices[i]<=104);
  assert.ok(vertices[i+2]>=196&&vertices[i+2]<=204);
  assert.ok(Math.abs(vertices[i+1]-30)<1e-8||Math.abs(vertices[i+1]-27.6)<1e-8,
    'world extrusion hangs below the unchanged 30 cm top');
}
assert.ok(vertices.some((x,i)=>i%3===0&&Math.abs(x-101.5)<1e-8),'letter holes have their own vertical faces');
for(let i=0;i<vertices.length;i+=9) {
  const [ax,ay,az,bx,by,bz,cx,cy,cz]=vertices.slice(i,i+9);
  const normalY=(az-bz)*(cx-bx)-(ax-bx)*(cz-bz);
  assert.ok(Math.abs(normalY)<1e-8,'every new triangle is vertical, never a plate across the glyph');
}
const empty=[];
captionSides({width,height,data:new Uint8ClampedArray(data.length)},
  {x:0,y:0,w:9,h:9},[0,30,0],1,2.4,empty);
assert.equal(empty.length,0,'transparent gaps do not produce solid rectangles');
console.log('PASS: unchanged anchor/top, vertical extrusion, inner contours, empty gaps');
