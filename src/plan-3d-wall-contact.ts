import { contactRotate, type ContactShape, type ContactSide, type ContactWall } from './device-contact-geometry';
import { geometryAllRings, pointInOpaquePlanBody, pointInPhysicalBody } from './physical-geometry';
import { segmentsProperlyCross } from './logic';
import type { ContactMasonry } from './device-contact-walls';

import type { CutawaySource, ForegroundCut } from './plan-3d-cutaway';

function contactSpans(shape:ContactShape, wall:ContactWall) {
  const spans:number[][][]=[];
  const b = shape.box;
  const sides: Record<ContactSide, number[][]> = {
    top: [[b.left,b.top],[b.right,b.top]], right: [[b.right,b.top],[b.right,b.bottom]],
    bottom: [[b.left,b.bottom],[b.right,b.bottom]], left: [[b.left,b.top],[b.left,b.bottom]],
  };
  for (const side of Object.keys(shape.walls) as ContactSide[]) {
    if (shape.walls[side] !== wall.id) continue;
    const [a,c] = sides[side].map(point => {
      const [x,y] = contactRotate([point[0],point[1]],shape.angle);
      const px=shape.marker.x+x,py=shape.marker.y+y,normal=wall.normal!;
      // A recognised contact may keep a small saved gap. Project
      // only this read-only query to its known wall plane, then probe inward.
      const distance=(px-wall.a[0])*normal[0]+(py-wall.a[1])*normal[1];
      return [px-normal[0]*(distance+1e-5),py-normal[1]*(distance+1e-5)];
    });
    spans.push([a,c]);
  }
  return spans;
}

/** Test the material at the actual contact span, not the tallest point of
 * the whole wall. Footprints already assign junctions to their taller owner. */
export function plan3dWallContactOverlaps(shape: ContactShape, wall: ContactWall,
  body: { top: number; thickness: number }, cut: number,
  footprints?: readonly { height: number; geometry: ContactMasonry }[]): boolean {
  let height = footprints?.length ? 0 : cut;
  if (footprints?.length && wall.normal) {
    for (const [a,c] of contactSpans(shape,wall)) {
      for (const level of footprints) {
        if (level.height <= height) continue;
        const touches = pointInOpaquePlanBody(a,level.geometry,[]) || pointInOpaquePlanBody(c,level.geometry,[])
          || geometryAllRings(level.geometry).some(ring=>ring.some((p,i)=>
            segmentsProperlyCross(a,c,p,ring[(i+1)%ring.length])));
        if (touches) height = level.height;
      }
    }
  } else if (!wall.normal) height = cut; // Existing zero-wall contact policy.
  // Merely resting on the cap has no vertical wall overlap: its complete
  // outline is above the wall. Require a positive shared vertical interval.
  return body.top > 0 && body.top-body.thickness < height-1e-6;
}

/** Resolve each contact against the same pieces that animate in the scene.
 * A contact edge can span more than one wall or a shared corner. */
export function plan3dCutContact(shape:ContactShape, wall:ContactWall, bottom:number, source:CutawaySource) {
  if(!wall.normal)return ()=>true;
  // A perpendicular wall touching only the endpoint must not keep this
  // side attached. Inset along the face as well as probing into the wall.
  const spans=contactSpans(shape,wall).map(([a,b])=>{
    const dx=b[0]-a[0],dy=b[1]-a[1];
    const t=Math.min(0.1,1e-4/Math.hypot(dx,dy));
    return [[a[0]+dx*t,a[1]+dy*t],[b[0]-dx*t,b[1]-dy*t]];
  });
  const contacts:CutawaySource['parts']=[];
  for(const part of source.parts){
    const {ring,owners:ids}=part;
    if(!spans.some(([a,b])=>pointInPhysicalBody(a,ring)||pointInPhysicalBody(b,ring)||
      ring.some((p,i)=>segmentsProperlyCross(a,b,p,ring[(i+1)%ring.length]))))continue;
    if(!ids.length)return ()=>true; // Uncut columns.
    contacts.push(part);
  }
  if(!contacts.length)return ()=>true;
  return (cut:ForegroundCut)=>contacts.some(part=>cut.partHeight(part)>bottom+1e-6);
}
