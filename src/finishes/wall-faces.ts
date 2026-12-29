import { difference, intersection, type Geom } from 'polyclip-ts';
import { edgeKey, type EdgeRef, type PlanGraph } from '../plan-graph';
import { faceRooms } from '../wall-finish-binding';
import { exteriorCornerTop, exteriorWallCorners, straightWall, type WallSide } from './wall-selection';
import { BOOLEAN_COORD_QUANTUM, columnBody, normalizeBooleanBody } from '../physical-geometry';
import type { Plan3dVertex } from '../plan-3d-mesh';
import { columnFinishOf, type SurfaceFinish } from '../surface-finish';
import type { PartitionCfg, WallColumnCfg, WallSegmentEntry } from '../types';

type Point = readonly [number, number];
type Ring = readonly Plan3dVertex[];
type Face = readonly Ring[];

type Frame = readonly [number, number, number, number];
interface FittedFrame {
  bounds: Frame;
  nominal: Point;
}

interface Plane {
  normal: Point;
  offset: number;
  tangent: Point;
  lo: number;
  hi: number;
  start: number;
  clipLo?: number;
  clipHi?: number;
  height?: number;
  frame?: FittedFrame;
  rounded?: boolean;
  pigment: () => SurfaceFinish;
}

interface Top {
  ring: readonly (readonly number[])[];
  pigment: () => SurfaceFinish;
  height?: number;
}

export type PaintedWall = (WallSegmentEntry | PartitionCfg) & { finishKind?: EdgeRef['kind'] };

export interface FinishProjection {
  finish: SurfaceFinish;
  basis: 'flat' | { tangent: Point; start: number; frame?: readonly [number, number, number, number] };
  faces: Face[];
  rounded?: boolean;
}
export interface FinishFaceParts {
  plain: Face[];
  painted: FinishProjection[];
}

function onPlane(ring: Ring, region: Plane): boolean {
  return ring.every(vertex => Math.abs(dot(point(vertex), region.normal) - region.offset) <= intersectEpsilon);
}

function visibleFrame(region: Plane, faces: readonly Face[]): Frame | undefined {
  if (!region.frame) return region.height ? [region.lo - region.start, -region.height, region.hi - region.start, 0] : undefined;
  const { bounds: [wantedLo, bottom, wantedHi, top], nominal: [baseLo, baseHi] } = region.frame;
  if (wantedLo >= baseLo && wantedHi <= baseHi) return region.frame.bounds;
  // Match the physical intervals within the candidate join, including a
  // disjoint trim face beyond a short bevel. Never shrink the nominal span.
  let lo = baseLo, hi = baseHi;
  for (const [ring] of faces) {
    if (!onPlane(ring, region)) continue;
    const interval = ring.map(vertex => dot(point(vertex), region.tangent));
    const min = Math.min(...interval), max = Math.max(...interval);
    if (min < baseLo && max >= wantedLo - BOOLEAN_COORD_QUANTUM) lo = Math.min(lo, Math.max(wantedLo, min));
    if (max > baseHi && min <= wantedHi + BOOLEAN_COORD_QUANTUM) hi = Math.max(hi, Math.min(wantedHi, max));
  }
  return [lo, bottom, hi, top];
}

const dot = (a: readonly number[], b: Point): number => a[0] * b[0] + a[1] * b[1];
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
  private readonly cornerCaps: Top[] = [];
  private wallsById = new Map<string, PaintedWall>();
  private columnsById = new Map<string, WallColumnCfg>();

  restyle(walls: readonly PaintedWall[], columns: readonly WallColumnCfg[]): void {
    this.wallsById = new Map(walls.map(wall => [this.key(wall), wall]));
    this.columnsById = new Map(columns.map(column => [column.id, column]));
  }

  private key(wall: PaintedWall): string { return (wall.finishKind ?? '') + ':' + wall.id; }

  constructor(walls: readonly PaintedWall[], columns: readonly WallColumnCfg[], unitsPerCm: number, sectionHeight: number,
    graph?: PlanGraph, allWalls: readonly PaintedWall[] = walls) {
    this.restyle(walls, columns);
    let rooms: ReturnType<typeof faceRooms> | undefined;
    let resolved: Map<string, PaintedWall> | undefined;
    const corners = exteriorWallCorners(allWalls, unitsPerCm, graph);
    const extendCorner = corners.extension;
    const fittedWall = (wall: PaintedWall, side: WallSide, axis: Point, style?: SurfaceFinish): FittedFrame | undefined => {
      if (!graph || !wall.finishKind || !style?.image || !style.image.fit || style.image.fit === 'tile') return;
      rooms ??= faceRooms(graph);
      resolved ??= new Map(allWalls.filter(wall => !!wall.finishKind)
        .map(wall => [edgeKey({ id: wall.id, kind: wall.finishKind! }), wall]));
      const run = straightWall(graph, { edge: { kind: wall.finishKind, id: wall.id }, side }, rooms);
      let min = Infinity, max = -Infinity, height = 0;
      let nominalMin = Infinity, nominalMax = -Infinity;
      for (const { edge, side: partSide } of run) {
        const part = resolved.get(edgeKey(edge));
        if (!part) continue;
        const dx = part.b[0] - part.a[0], dy = part.b[1] - part.a[1];
        const length = Math.hypot(dx, dy);
        if (!length) continue;
        const facing = dot([dx / length, dy / length], axis);
        const start = dot(part.a, axis), end = dot(part.b, axis);
        nominalMin = Math.min(nominalMin, start, end);
        nominalMax = Math.max(nominalMax, start, end);
        const a = start - facing * extendCorner(part, part.a, partSide);
        const b = end + facing * extendCorner(part, part.b, partSide);
        min = Math.min(min, a, b);
        max = Math.max(max, a, b);
        height = Math.max(height, Math.min(sectionHeight, (part.height_cm ?? Infinity) * unitsPerCm));
      }
      return Number.isFinite(min) ? { bounds: [min, -height, max, 0], nominal: [nominalMin, nominalMax] } : undefined;
    };
    for (const column of columns) {
      if (!columnFinishOf(column.finish)) continue;
      const ring = columnBody(column, unitsPerCm).map(([x, y]): Point => [x, y]);
      const pigment = () => columnFinishOf(this.columnsById.get(column.id)?.finish)!;
      this.caps.push({ ring, pigment });
      let distance = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(length > 0)) continue;
        const tangent: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
        const normal: Point = [tangent[1], -tangent[0]];
        const lo = dot(a, tangent);
        this.sides.push({ normal, offset: dot(a, normal), tangent, lo, hi: lo + length,
          start: lo - distance, rounded: column.shape === 'circle', pigment });
        distance += length;
      }
    }
    for (const wall of walls) {
      const finish = wall.finish;
      if (!finish || !(wall.cm > 0)) continue;
      const id = this.key(wall);
      const pigment = (face: keyof NonNullable<PaintedWall['finish']>) => () => this.wallsById.get(id)!.finish![face]!;
      const [x, y] = wall.a, [u, v] = wall.b;
      const length = Math.hypot(u - x, v - y);
      if (!(length > 0)) continue;
      const tangent: Point = [(u - x) / length, (v - y) / length];
      const normal: Point = [tangent[1], -tangent[0]];
      const half = wall.cm * unitsPerCm / 2;
      const along = dot([x, y], tangent), across = dot([x, y], normal);
      const height = Math.min(sectionHeight, (wall.height_cm ?? Infinity) * unitsPerCm);
      if (finish.top) {
        const top = pigment('top');
        // Use the physical boolean grid for the cap and its adjoining pieces.
        const ring = normalizeBooleanBody([
          [x + normal[0] * half, y + normal[1] * half], [u + normal[0] * half, v + normal[1] * half],
          [u - normal[0] * half, v - normal[1] * half], [x - normal[0] * half, y - normal[1] * half],
        ]);
        if (ring) this.caps.push({ ring, pigment: top });
        for (const point of [wall.a, wall.b]) {
          const corner = corners.at(point), arm = corners.arm(wall, point);
          if (!corner || !arm) continue;
          // The two arms share this patch only up to the lower cap. Above
          // that there is no two-wall exterior joint to coat.
          const cornerHeight = Math.min(height, ...corner.arms.map(({ wall }) => (wall.height_cm ?? Infinity) * unitsPerCm));
          const ring = exteriorCornerTop(corner, arm);
          if (ring) this.cornerCaps.push({ ring, height: cornerHeight, pigment: top });
        }
      }
      for (const side of ['left', 'right'] as const) {
        const style = finish[side];
        if (!style) continue;
        const forward = side === 'left';
        const startExtension = extendCorner(wall, wall.a, side);
        const endExtension = extendCorner(wall, wall.b, side);
        const start = along - startExtension, end = along + length + endExtension;
        const lo = forward ? start : -end, hi = forward ? end : -start;
        const axis: Point = forward ? tangent : [-tangent[0], -tangent[1]];
        // The shell rounds its boolean operands. Give only the exterior mitre
        // ends one physical quantum, without moving the fitted image frame.
        this.sides.push({ normal, offset: across + (forward ? half : -half), tangent: axis, lo, hi,
          clipLo: (forward ? startExtension : endExtension) > 0 ? lo - BOOLEAN_COORD_QUANTUM : undefined,
          clipHi: (forward ? endExtension : startExtension) > 0 ? hi + BOOLEAN_COORD_QUANTUM : undefined,
          start: 0, height, frame: fittedWall(wall, side, axis, style), pigment: pigment(side) });
      }
      if (finish.start) this.sides.push({ normal: tangent, offset: along, tangent: normal, lo: across - half,
        hi: across + half, start: 0, pigment: pigment("start") });
      if (finish.end) this.sides.push({ normal: tangent, offset: along + length, tangent: normal, lo: across - half,
        hi: across + half, start: 0, pigment: pigment("end") });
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
        if (!onPlane(face[0], region)) continue;
        const lo = region.clipLo ?? region.lo, hi = region.clipHi ?? region.hi;
        uncoated = uncoated.flatMap(ring => {
          const interval = ring.map(vertex => dot(point(vertex), region.tangent));
          if (Math.max(...interval) <= lo || Math.min(...interval) >= hi) return [ring];
          const section = clip(clip(ring, region.tangent, lo, 1), region.tangent, hi, -1);
          if (!visibleRing(section)) return [ring];
          let projection = painted.get(region);
          if (!projection) {
            const frame = visibleFrame(region, faces);
            projection = { get finish() { return region.pigment(); }, basis: { tangent: region.tangent, start: region.start, frame }, faces: [], rounded: region.rounded };
            painted.set(region, projection);
          }
          projection.faces.push([section]);
          return [clip(ring, region.tangent, lo, -1), clip(ring, region.tangent, hi, 1)].filter(visibleRing);
        });
      }
      for (const ring of uncoated) plain.push([ring]);
    }
    return { plain, painted: [...painted.values()] };
  }

  splitCaps(faces: readonly Face[]): FinishFaceParts {
    const plain: Face[] = [];
    const painted = new Map<Top['pigment'], FinishProjection>();
    const regions = [...this.caps, ...this.cornerCaps];
    for (const face of faces) {
      const height = face[0][0][2];
      const elevate = (polygons: Geom): Face[] => (polygons as number[][][][]).map(polygon =>
        polygon.map(ring => ring.map(([x, y]): Plan3dVertex => [x, y, height])));
      let remaining: Geom = [face.map(ring => ring.map(vertex => [vertex[0], vertex[1]]))];
      let split = false;
      for (const cap of regions) {
        if (!remaining.length) break;
        if (cap.height !== undefined && Math.abs(height - cap.height) > BOOLEAN_COORD_QUANTUM) continue;
        const ring: Geom = [cap.ring.map(([x, y]): [number, number] => [x, y])];
        try {
          const shared = intersection(remaining, ring);
          if (!shared.length) continue;
          remaining = difference(remaining, ring);
          split = true;
          let projection = painted.get(cap.pigment);
          if (!projection) {
            projection = { get finish() { return cap.pigment(); }, basis: 'flat', faces: [] };
            painted.set(cap.pigment, projection);
          }
          projection.faces.push(...elevate(shared));
        } catch {
          // A malformed legacy contour keeps the ordinary material.
        }
      }
      // Intersection/difference can leave zero-width rings at a shared
      // diagonal. Keep every remainder representable on the physical grid.
      const uncovered = elevate(remaining);
      plain.push(...(split ? uncovered.filter(([ring]) =>
        normalizeBooleanBody(ring.map(([x, y]) => [x, y])) !== null) : uncovered));
    }
    return { plain, painted: [...painted.values()] };
  }
}

export { openingFinishProjection, paintableOpeningPart } from './opening-faces';
