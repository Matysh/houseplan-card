import { contactRotate, type ContactShape, type ContactSide, type ContactWall } from './device-contact-geometry';
import { geometryAllRings, pointInOpaquePlanBody } from './physical-geometry';
import { segmentsProperlyCross } from './logic';
import type { ContactMasonry } from './device-contact-walls';

/** Test the material at the actual contact span, not the tallest point of
 * the whole wall. Footprints already assign junctions to their taller owner. */
export function plan3dWallContactOverlaps(shape: ContactShape, wall: ContactWall,
  body: { top: number; thickness: number }, cut: number,
  footprints?: readonly { height: number; geometry: ContactMasonry }[]): boolean {
  let height = footprints?.length ? 0 : cut;
  if (footprints?.length && wall.normal) {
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
        // A recognised legacy contact may keep a small saved gap. Project
        // only this read-only query to its known wall plane, then probe inward.
        const distance=(px-wall.a[0])*normal[0]+(py-wall.a[1])*normal[1];
        return [px-normal[0]*(distance+1e-5),py-normal[1]*(distance+1e-5)];
      });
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
