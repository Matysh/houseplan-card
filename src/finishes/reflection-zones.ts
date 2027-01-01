import { difference, intersection, union } from 'polyclip-ts';
import type { IsoOpeningBasis } from '../iso-openings';
import type { PlanPoint } from '../iso-projection';

type Ring = [number, number][];
type Shape = Ring[][];
type Room = {id: string; geometry: unknown};
type Edge = {a: PlanPoint; b: PlanPoint};
const eps = 1e-5;

// Painted floor polygons reach the wall axis inside a threshold. Only a
// shared segment outside those apertures denotes an imaginary partition.
function overlap({a, b}: Edge, other: Edge): Edge | undefined {
  const x = b[0]-a[0], z = b[1]-a[1], length = Math.hypot(x,z);
  if (length <= eps) return;
  const offset = (p: PlanPoint) => Math.abs((p[0]-a[0])*z-(p[1]-a[1])*x) / length;
  if (offset(other.a)>eps || offset(other.b)>eps) return;
  const along = (p: PlanPoint) => ((p[0]-a[0])*x+(p[1]-a[1])*z) / length;
  const u = along(other.a), v = along(other.b);
  const lo = Math.max(0,Math.min(u,v)), hi = Math.min(length,Math.max(u,v));
  if (hi-lo <= eps) return;
  const at = (d: number): PlanPoint => [a[0]+x*d/length,a[1]+z*d/length];
  return {a:at(lo), b:at(hi)};
}

export interface Threshold {
  opening: IsoOpeningBasis;
  left: string;
  right: string;
}

export function reflectionZones(rooms: readonly Room[], openings: readonly IsoOpeningBasis[]) {
  const owner = new Map(rooms.map(r=>[r.id,r.id]));
  const thresholds = new Map<string,Threshold>();
  const edges = rooms.map(r => (r.geometry as Shape).flatMap(poly=>poly.flatMap(ring=>
    ring.map((a,i)=>({a,b:ring[(i+1)%ring.length]})))));
  const portals = openings.map(opening=>({opening,a:opening.axis.start,b:opening.axis.end}));
  for (let i=0; i<rooms.length; i++) for (let j=0; j<i; j++) {
    const left=rooms[i].id, right=rooms[j].id;
    if (owner.get(left)===owner.get(right)) continue;
    pair: for (const edge of edges[i]) for (const other of edges[j]) {
      const shared=overlap(edge,other);
      if (!shared) continue;
      const dx = shared.b[0] - shared.a[0], dz = shared.b[1] - shared.a[1];
      const length = Math.hypot(dx, dz);
      const along = ([x, z]: PlanPoint) => ((x - shared.a[0]) * dx + (z - shared.a[1]) * dz) / length;
      const cuts: [number, number][] = [];
      for (const portal of portals) {
        const segment = overlap(shared, portal);
        const { opening } = portal;
        if (!segment || opening.face.depth <= eps) continue;
        const u = along(segment.a), v = along(segment.b);
        cuts.push([Math.min(u, v), Math.max(u, v)]);
        if (opening.type !== 'window') thresholds.set(opening.id, { opening, left, right });
      }
      cuts.sort((first, second) => first[0] - second[0]);
      let covered = 0;
      for (const [lo, hi] of cuts) {
        if (lo > covered + eps) break;
        covered = Math.max(covered, hi);
      }
      if (covered >= length - eps) continue;
      const from=owner.get(left), to=owner.get(right)!;
      for (const [id,zone] of owner) if (zone===from) owner.set(id,to);
      break pair;
    }
  }
  const zones=rooms.filter(room=>owner.get(room.id)===room.id).map(room=>{
    const geometries=rooms.filter(r=>owner.get(r.id)===room.id).map(r=>r.geometry as Shape);
    if (geometries.length===1) return room;
    // Remove internal edges also from the clear ceiling rectangle. Never
    // replace an L-shaped space, columns or stair holes with a bounding box.
    try { return {id:room.id,geometry:union(geometries[0],...geometries.slice(1))}; }
    catch { return {id:room.id,geometry:geometries.flat()}; }
  });
  return {zones,owner,thresholds:[...thresholds.values()].filter(t=>owner.get(t.left)!==owner.get(t.right))};
}

export interface FloorPart {
  geometry: unknown;
  threshold?: Threshold;
}

// Clip only the painted floor, never the pick geometry. Each small strip
// reads just two captures even in a hall with many adjoining rooms.
export function splitThresholds(geometry: unknown, thresholds: readonly Threshold[]): FloorPart[] {
  let rest = geometry as Shape;
  const parts: FloorPart[]=[];
  for (const threshold of thresholds) {
    const {selectedStart:a, selectedEnd:b, oppositeEnd:c, oppositeStart:d}=threshold.opening.face;
    const strip: Shape = [[[a,b,c,d,a].map(([x,z])=>[x,z])]];
    try {
      const patch=intersection(rest,strip);
      if (!patch.length) continue;
      rest=difference(rest,strip);
      parts.push({geometry:patch,threshold});
    } catch { /* Leave a degenerate threshold in its original floor. */ }
  }
  if(rest.length) parts.push({geometry:rest});
  return parts;
}
