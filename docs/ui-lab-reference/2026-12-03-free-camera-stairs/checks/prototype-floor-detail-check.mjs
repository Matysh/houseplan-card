import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { plan3dFloorDetail, floorOutsideDetail, floorDetailSvg } from './plan-3d-floor-detail.js';

const bounds={x:-2000,y:-2000,w:4000,h:4000}, pixels={width:1816,height:1656};
function camera(height,distance,target=0) {
  const c=new PerspectiveCamera(45,pixels.width/pixels.height,.1,10000);
  c.position.set(0,height,distance);c.lookAt(0,target,0);c.updateMatrixWorld(true);return c;
}
const base=.2;
const wide=plan3dFloorDetail(camera(900,900),bounds,pixels,base);
const close=plan3dFloorDetail(camera(90,90),bounds,pixels,base);
assert.ok(close.width/close.w>wide.width/wide.w*8,'actual camera dolly sharpens the floor without a 2D crop change');
const low=camera(20,300,0);
const rayTop=new Vector3(0,1,1).unproject(low).sub(new Vector3(0,1,-1).unproject(low));
assert.ok(rayTop.y>0,'low-angle regression really includes sky above the floor');
const lowTile=plan3dFloorDetail(low,bounds,pixels,.05);
assert.ok(lowTile,'visible floor still gets detail when upper rays point above horizon');
for(const tile of [wide,close,lowTile]) {
  assert.ok(tile.width<=2048&&tile.height<=2048,'texture allocation stays bounded');
  assert.ok(tile.x>=bounds.x&&tile.y>=bounds.y&&tile.x+tile.w<=bounds.x+bounds.w+1e-8);
  const area=floorOutsideDetail(bounds,tile).reduce((sum,r)=>sum+r.w*r.h,tile.w*tile.h);
  assert.ok(Math.abs(area-bounds.w*bounds.h)<1e-6,'replacement preserves coverage and transparent compositing');
}
const away=camera(10,300,2000);
assert.equal(plan3dFloorDetail(away,bounds,pixels,base),null,'no floor texture when looking away from it');
const svg=new Blob(['<svg width="908" height="828" viewBox="-2000 -2000 4000 4000"><text x="0">floor</text></svg>'],{type:'image/svg+xml'});
const detailed=await floorDetailSvg(svg,close);
assert.match(await detailed.text(),new RegExp(`width="${close.width}"`));
assert.match(await detailed.text(),/<text x="0">floor<\/text>/,'refinement uses the original ink, not an upscaled base bitmap');
console.log('PASS: camera dolly, horizon clipping, resource cap, coverage/compositing, source-detail viewport');
