import { difference, intersection, type Geom } from 'polyclip-ts';
import { columnBody } from '../physical-geometry';
import type { Plan3dVertex } from '../plan-3d-mesh';
import type { SurfaceFinish } from '../surface-finish';
import type { PartitionCfg, WallColumnCfg, WallSegmentEntry } from '../types';

type Point = readonly [number, number];
type Ring = readonly Plan3dVertex[];
type Face = readonly Ring[];

interface Plane {
  normal: Point;
  offset: number;
  tangent: Point;
  lo: number;
  hi: number;
  start: number;
  height?: number;
  finish: SurfaceFinish;
}

interface Top {
  ring: Point[];
  finish: SurfaceFinish;
}

type Wall = WallSegmentEntry | PartitionCfg;
export interface FinishProjection {
  finish: SurfaceFinish;
  basis: 'flat' | { tangent: Point; start: number; frame?: readonly [number, number, number, number] };
  faces: Face[];
}
export interface FinishFaceParts {
  plain: Face[];
  painted: FinishProjection[];
}

const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];
const point = (vertex: Plan3dVertex): Point => [vertex[0], vertex[1]];
const intersectEpsilon = .001;

function clip(ring: Ring, tangent: Point, limit: number, sign: -1 | 1): Ring {
  const polygon: Plan3dVertex[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const left = (dot(point(a), tangent) - limit) * sign;
    const right = (dot(point(b), tangent) - limit) * sign;
    if (left >= 0) polygon.push(a);
    if ((left >= 0) === (right >= 0)) continue;
    const t = left / (left - right);
    polygon.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return polygon;
}

function visibleRing(ring: Ring): boolean {
  if (ring.length < 3) return false;
  const [a] = ring;
  return ring.slice(1).some((b, index) => {
    const c = ring[index + 2] ?? a;
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-8;
  });
}

/** Use the same planes as the existing wall shell. A coating changes only
 * those faces, never the light blockers or the size of the aperture. */
export class MasonryFinishFaces {
  private readonly sides: Plane[] = [];
  private readonly caps: Top[] = [];

  constructor(walls: readonly Wall[], columns: readonly WallColumnCfg[], unitsPerCm: number, sectionHeight: number) {
    for (const column of columns) {
      if (!column.finish) continue;
      const ring = columnBody(column, unitsPerCm).map(([x, y]): Point => [x, y]);
      this.caps.push({ ring, finish: column.finish });
      let distance = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(length > 0)) continue;
        const tangent: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
        const normal: Point = [tangent[1], -tangent[0]];
        const lo = dot(a, tangent);
        this.sides.push({ normal, offset: dot(a, normal), tangent, lo, hi: lo + length,
          start: lo - distance, finish: column.finish });
        distance += length;
      }
    }
    for (const wall of walls) {
      const finish = wall.finish;
      if (!finish || !(wall.cm > 0)) continue;
      const [x, y] = wall.a, [u, v] = wall.b;
      const length = Math.hypot(u - x, v - y);
      if (!(length > 0)) continue;
      const tangent: Point = [(u - x) / length, (v - y) / length];
      const normal: Point = [tangent[1], -tangent[0]];
      const half = wall.cm * unitsPerCm / 2;
      const along = dot([x, y], tangent), across = dot([x, y], normal);
      const height = Math.min(sectionHeight, (wall.height_cm ?? Infinity) * unitsPerCm);
      if (finish.top) this.caps.push({
        ring: [[x + normal[0] * half, y + normal[1] * half], [u + normal[0] * half, v + normal[1] * half],
          [u - normal[0] * half, v - normal[1] * half], [x - normal[0] * half, y - normal[1] * half]],
        finish: finish.top,
      });
      if (finish.left) this.sides.push({ normal, offset: across + half, tangent, lo: along, hi: along + length,
        start: 0, height, finish: finish.left });
      if (finish.right) {
        const other: Point = [-tangent[0], -tangent[1]];
        this.sides.push({ normal, offset: across - half, tangent: other, lo: -along - length, hi: -along,
          start: 0, height, finish: finish.right });
      }
      if (finish.start) this.sides.push({ normal: tangent, offset: along, tangent: normal, lo: across - half,
        hi: across + half, start: 0, finish: finish.start });
      if (finish.end) this.sides.push({ normal: tangent, offset: along + length, tangent: normal, lo: across - half,
        hi: across + half, start: 0, finish: finish.end });
    }
  }

  splitSides(faces: readonly Face[]): FinishFaceParts {
    const plain: Face[] = [];
    const painted = new Map<Plane, FinishProjection>();
    for (const face of faces) {
      let uncoated = [face[0]];
      for (const region of this.sides) {
        if (!uncoated.length) break;
        // Only the region's native plane can receive its finish.
        if (face[0].some(vertex => Math.abs(dot(point(vertex), region.normal) - region.offset) > intersectEpsilon)) continue;
        uncoated = uncoated.flatMap(ring => {
          const interval = ring.map(vertex => dot(point(vertex), region.tangent));
          if (Math.max(...interval) <= region.lo || Math.min(...interval) >= region.hi) return [ring];
          const section = clip(clip(ring, region.tangent, region.lo, 1), region.tangent, region.hi, -1);
          if (!visibleRing(section)) return [ring];
          let projection = painted.get(region);
          if (!projection) {
            const frame: [number, number, number, number] | undefined = region.height
              ? [region.lo - region.start, -region.height, region.hi - region.start, 0] : undefined;
            projection = { finish: region.finish, basis: { tangent: region.tangent, start: region.start, frame }, faces: [] };
            painted.set(region, projection);
          }
          projection.faces.push([section]);
          return [clip(ring, region.tangent, region.lo, -1), clip(ring, region.tangent, region.hi, 1)].filter(visibleRing);
        });
      }
      for (const ring of uncoated) plain.push([ring]);
    }
    return { plain, painted: [...painted.values()] };
  }

  splitCaps(faces: readonly Face[]): FinishFaceParts {
    const plain: Face[] = [];
    const painted = new Map<Top, FinishProjection>();
    for (const face of faces) {
      const height = face[0][0][2];
      const elevate = (polygons: Geom): Face[] => (polygons as number[][][][]).map(polygon =>
        polygon.map(ring => ring.map(([x, y]): Plan3dVertex => [x, y, height])));
      let remaining: Geom = [face.map(ring => ring.map(vertex => [vertex[0], vertex[1]]))];
      for (const cap of this.caps) {
        const ring: Geom = [cap.ring.map(([x, y]): [number, number] => [x, y])];
        if (!remaining.length) break;
        try {
          const shared = intersection(remaining, ring);
          if (!shared.length) continue;
          remaining = difference(remaining, ring);
          let projection = painted.get(cap);
          if (!projection) {
            projection = { finish: cap.finish, basis: 'flat', faces: [] };
            painted.set(cap, projection);
          }
          projection.faces.push(...elevate(shared));
        } catch {
          // A malformed legacy contour keeps the ordinary material.
        }
      }
      plain.push(...elevate(remaining));
    }
    return { plain, painted: [...painted.values()] };
  }
}

export { openingFinishProjection } from './opening-faces';
