import { difference, intersection, type Geom } from 'polyclip-ts';
import { edgeKey, type EdgeRef, type PlanGraph } from '../plan-graph';
import { faceRooms } from '../wall-finish-binding';
import { exteriorCornerTop, exteriorWallCorners, inHeightRange, raisedWallEnds, straightWall, wallFinishHeight, wallRing,
  type HeightRange, type WallSide } from './wall-selection';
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
  upTo?: number;
  pigment: () => SurfaceFinish;
}

/** A stretch of a plane. Without an owner it keeps the ordinary material. */
interface Zone extends HeightRange {
  plane: Pick<Plane, 'normal' | 'offset' | 'tangent'>;
  lo: number;
  hi: number;
  owner?: Plane;
}

interface Top extends HeightRange {
  ring: readonly (readonly number[])[];
  /** Without a pigment the area keeps the ordinary material. */
  pigment?: () => SurfaceFinish;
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

function onPlane(ring: Ring, region: Zone['plane']): boolean {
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

type Measure = (vertex: Plan3dVertex) => number;
const elevation: Measure = vertex => vertex[2];

function clip(ring: Ring, measure: Measure, limit: number, sign: -1 | 1): Ring {
  const polygon: Plan3dVertex[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const left = (measure(a) - limit) * sign;
    const right = (measure(b) - limit) * sign;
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

function widerThanGrid(ring: Ring): boolean {
  if (normalizeBooleanBody(ring.map(([x, y]) => [x, y])) === null) return false;
  const [[x, y]] = ring;
  let area = 0, extent = 0;
  ring.forEach((a, index) => {
    const b = ring[(index + 1) % ring.length];
    area += (a[0] - x) * (b[1] - y) - (a[1] - y) * (b[0] - x);
    extent = Math.max(extent, Math.hypot(a[0] - x, a[1] - y));
  });
  return Math.abs(area) > 4 * BOOLEAN_COORD_QUANTUM * extent;
}

/** Take one interval out of a face; what is left goes on to the next owner. */
function cut(ring: Ring, measure: Measure, lo: number, hi: number): { inside?: Ring; rest: Ring[] } {
  const interval = ring.map(measure), min = Math.min(...interval), max = Math.max(...interval);
  if (max <= lo || min >= hi) return { rest: [ring] };
  const inside = clip(clip(ring, measure, lo, 1), measure, hi, -1);
  if (!visibleRing(inside)) return { rest: [ring] };
  return { inside, rest: [clip(ring, measure, lo, -1), clip(ring, measure, hi, 1)].filter(visibleRing) };
}

/** Use the same planes as the existing wall shell. A coating changes only
 * those faces, never the light blockers or the size of the aperture. */
export class MasonryFinishFaces {
  private readonly sides: Plane[] = [];
  private readonly caps: Top[] = [];
  private readonly cornerCaps: Top[] = [];
  /** The column of a joint above its lower wall, after every wall's own faces. */
  private readonly raisedSides: Zone[] = [];
  private readonly raisedCaps: Top[] = [];
  private wallsById = new Map<string, PaintedWall>();
  private columnsById = new Map<string, WallColumnCfg>();

  restyle(walls: readonly PaintedWall[], columns: readonly WallColumnCfg[]): void {
    this.wallsById = new Map(walls.map(wall => [this.key(wall), wall]));
    this.columnsById = new Map(columns.map(column => [column.id, column]));
  }

  private key(wall: PaintedWall): string { return (wall.finishKind ?? '') + ':' + wall.id; }

  constructor(walls: readonly PaintedWall[], columns: readonly WallColumnCfg[], unitsPerCm: number, sectionHeight: number,
    graph?: PlanGraph, allWalls: readonly PaintedWall[] = walls, legacyColumnTops = false) {
    this.restyle(walls, columns);
    let rooms: ReturnType<typeof faceRooms> | undefined;
    let resolved: Map<string, PaintedWall> | undefined;
    const corners = exteriorWallCorners(allWalls, unitsPerCm, graph);
    const extendCorner = corners.extension;
    const raised = (wall: PaintedWall) => raisedWallEnds(wall, allWalls, unitsPerCm, sectionHeight);
    const joints = new Map<PaintedWall, ReturnType<typeof raised>>();
    const raisedAt = (wall: PaintedWall) => {
      let ends = joints.get(wall);
      if (!ends) joints.set(wall, ends = raised(wall));
      return ends;
    };
    const extendRaised = (wall: PaintedWall, face: 'start' | 'end', side: WallSide) =>
      Math.max(0, ...raisedAt(wall).filter(end => end.face === face).map(end => end.reach[side]));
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
        const a = start - facing * Math.max(extendCorner(part, part.a, partSide), extendRaised(part, 'start', partSide));
        const b = end + facing * Math.max(extendCorner(part, part.b, partSide), extendRaised(part, 'end', partSide));
        min = Math.min(min, a, b);
        max = Math.max(max, a, b);
        height = Math.max(height, wallFinishHeight(part, unitsPerCm, sectionHeight));
      }
      return Number.isFinite(min) ? { bounds: [min, -height, max, 0], nominal: [nominalMin, nominalMax] } : undefined;
    };
    for (const column of columns) {
      if (!columnFinishOf(column.finish)) continue;
      const ring = columnBody(column, unitsPerCm).map(([x, y]): Point => [x, y]);
      const pigment = () => columnFinishOf(this.columnsById.get(column.id)?.finish)!;
      if (legacyColumnTops) this.caps.push({ ring, pigment });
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
    // Of several raised neighbours the first in the plan owns their shared
    // column, painted or not: picking resolves it in the same order (#2084).
    const order = new Map(allWalls.map((wall, index) => [wall, index]));
    const reserved = new Set<PaintedWall>();
    const reserve = (wall: PaintedWall) => {
      if (reserved.has(wall)) return;
      reserved.add(wall);
      const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
      const tangent: Point = [(wall.b[0] - wall.a[0]) / length, (wall.b[1] - wall.a[1]) / length];
      const normal: Point = [tangent[1], -tangent[0]];
      const half = wall.cm * unitsPerCm / 2, along = dot(wall.a, tangent), across = dot(wall.a, normal);
      for (const { face, reach, planes, top: ring, above, upTo } of raisedAt(wall)) {
        if (ring) this.raisedCaps.push({ ring, above, upTo });
        const node = face === 'start' ? along : along + length, out = face === 'start' ? -1 : 1;
        const sides = (['left', 'right'] as const).map(side => ({ normal, tangent, offset: across + (side === 'left' ? half : -half),
          lo: Math.min(node, node + out * reach[side]), hi: Math.max(node, node + out * reach[side]) }));
        for (const plane of [...planes, ...sides]) if (plane.hi > plane.lo) this.raisedSides.push({ plane,
          lo: plane.lo - BOOLEAN_COORD_QUANTUM, hi: plane.hi + BOOLEAN_COORD_QUANTUM, above, upTo });
      }
    };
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
      const height = wallFinishHeight(wall, unitsPerCm, sectionHeight);
      const ends = raisedAt(wall);
      for (const { peers } of ends) for (const peer of peers) if (order.get(peer)! < order.get(wall)!) reserve(peer);
      if (finish.top) {
        const top = pigment('top');
        // Use the physical boolean grid for the cap and its adjoining pieces.
        const ring = normalizeBooleanBody([
          [x + normal[0] * half, y + normal[1] * half], [u + normal[0] * half, v + normal[1] * half],
          [u - normal[0] * half, v - normal[1] * half], [x - normal[0] * half, y - normal[1] * half],
        ]);
        if (ring) this.caps.push({ ring, upTo: height, pigment: top });
        for (const point of [wall.a, wall.b]) {
          for (const [corner, arm] of corners.tops(wall, point)) {
            for (const region of exteriorCornerTop(corner, arm, unitsPerCm, sectionHeight))
              this.cornerCaps.push({ ...region, pigment: top });
          }
        }
        for (const { top: ring, above, upTo, peers } of ends) {
          if (!ring) continue;
          for (const peer of peers) this.raisedCaps.push({ ring: wallRing(peer, unitsPerCm), above,
            upTo: wallFinishHeight(peer, unitsPerCm, sectionHeight) });
          this.raisedCaps.push({ ring, above, upTo, pigment: top });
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
        const plane: Plane = { normal, offset: across + (forward ? half : -half), tangent: axis, lo, hi, upTo: height,
          clipLo: (forward ? startExtension : endExtension) > 0 ? lo - BOOLEAN_COORD_QUANTUM : undefined,
          clipHi: (forward ? endExtension : startExtension) > 0 ? hi + BOOLEAN_COORD_QUANTUM : undefined,
          start: 0, height, frame: fittedWall(wall, side, axis, style), pigment: pigment(side) };
        this.sides.push(plane);
        for (const end of ends) {
          const from = end.face === 'start' ? along - end.reach[side] : along + length;
          const to = end.face === 'start' ? along : along + length + end.reach[side];
          this.raise(end, forward ? from : -to, forward ? to : -from, plane, unitsPerCm, sectionHeight);
        }
      }
      for (const face of ['start', 'end'] as const) {
        if (!finish[face]) continue;
        const own = pigment(face);
        this.sides.push({ normal: tangent, offset: face === 'start' ? along : along + length, tangent: normal,
          lo: across - half, hi: across + half, start: 0, upTo: height, pigment: own });
        for (const end of ends) if (end.face === face) for (const plane of end.planes)
          this.raise(end, plane.lo, plane.hi, { ...plane, start: 0, pigment: own }, unitsPerCm, sectionHeight);
      }
    }
  }

  private raise({ above, upTo, peers }: ReturnType<typeof raisedWallEnds<PaintedWall>>[number], lo: number, hi: number,
    owner: Plane, unitsPerCm: number, sectionHeight: number): void {
    // A neighbour of the same joint keeps its own coplanar face, painted or not.
    for (const peer of peers) {
      const ring = wallRing(peer, unitsPerCm);
      for (const [a, b] of [[ring[0], ring[1]], [ring[3], ring[2]]]) {
        if ([a, b].some(p => Math.abs(dot(p, owner.normal) - owner.offset) > intersectEpsilon)) continue;
        const from = dot(a, owner.tangent), to = dot(b, owner.tangent);
        this.raisedSides.push({ plane: owner, lo: Math.min(from, to), hi: Math.max(from, to), above,
          upTo: wallFinishHeight(peer, unitsPerCm, sectionHeight) });
      }
    }
    if (hi > lo) this.raisedSides.push({ plane: owner, lo: lo - BOOLEAN_COORD_QUANTUM, hi: hi + BOOLEAN_COORD_QUANTUM, above, upTo, owner });
  }

  splitSides(faces: readonly Face[]): FinishFaceParts {
    const plain: Face[] = [];
    const painted = new Map<Plane, FinishProjection>();
    const zones: Zone[] = [...this.sides.map((plane): Zone => ({ plane, lo: plane.clipLo ?? plane.lo, hi: plane.clipHi ?? plane.hi,
      upTo: plane.upTo, owner: plane })), ...this.raisedSides];
    for (const face of faces) {
      let uncoated = [face[0]];
      for (const { plane, lo, hi, above, upTo, owner } of zones) {
        if (!uncoated.length) break;
        // Only the region's native plane can receive its finish.
        if (!onPlane(face[0], plane)) continue;
        uncoated = uncoated.flatMap(ring => {
          const span = cut(ring, vertex => dot(point(vertex), plane.tangent), lo, hi);
          if (!span.inside) return span.rest;
          const level = cut(span.inside, elevation,
            (above ?? -Infinity) - BOOLEAN_COORD_QUANTUM, (upTo ?? Infinity) + BOOLEAN_COORD_QUANTUM);
          if (!level.inside) return [ring];
          if (!owner) plain.push([level.inside]);
          else {
            let projection = painted.get(owner);
            if (!projection) {
              const frame = visibleFrame(owner, faces);
              projection = { get finish() { return owner.pigment(); }, basis: { tangent: owner.tangent, start: owner.start, frame }, faces: [], rounded: owner.rounded };
              painted.set(owner, projection);
            }
            projection.faces.push([level.inside]);
          }
          return [...span.rest, ...level.rest];
        });
      }
      for (const ring of uncoated) plain.push([ring]);
    }
    return { plain, painted: [...painted.values()] };
  }

  splitCaps(faces: readonly Face[]): FinishFaceParts {
    const plain: Face[] = [];
    const painted = new Map<NonNullable<Top['pigment']>, FinishProjection>();
    const regions = [...this.caps, ...this.cornerCaps, ...this.raisedCaps];
    for (const face of faces) {
      const height = face[0][0][2];
      const elevate = (polygons: Geom): Face[] => (polygons as number[][][][]).map(polygon =>
        polygon.map(ring => ring.map(([x, y]): Plan3dVertex => [x, y, height])));
      // Both operands stay on the physical grid at every step. Off it, an
      // almost coincident edge can make the boolean lose the whole overlap.
      const snap = (value: number) => Math.round(value / BOOLEAN_COORD_QUANTUM) * BOOLEAN_COORD_QUANTUM;
      const grid = (polygons: readonly (readonly (readonly (readonly number[])[])[])[]): Geom => polygons.map(polygon =>
        polygon.map(ring => ring.map((point): [number, number] => [snap(point[0]), snap(point[1])])));
      let remaining = grid([face]);
      let split = false;
      for (const cap of regions) {
        if (!remaining.length) break;
        if (!inHeightRange(cap, height)) continue;
        const { pigment } = cap;
        const ring: Geom = [cap.ring.map(([x, y]): [number, number] => [snap(x), snap(y)])];
        try {
          const shared = intersection(remaining, ring);
          if (!shared.length) continue;
          remaining = grid(difference(remaining, ring) as number[][][][]);
          split = true;
          if (!pigment) {
            plain.push(...elevate(shared));
            continue;
          }
          let projection = painted.get(pigment);
          if (!projection) {
            projection = { get finish() { return pigment(); }, basis: 'flat', faces: [] };
            painted.set(pigment, projection);
          }
          projection.faces.push(...elevate(shared));
        } catch {
          // A malformed legacy contour keeps the ordinary material.
        }
      }
      // Intersection/difference can leave zero-width rings at a shared
      // diagonal. Keep every remainder wider than the physical grid.
      // The shell itself can hand over such a ring at a sharp corner.
      plain.push(...(split ? elevate(remaining) : [face]).filter(([ring]) => widerThanGrid(ring)));
    }
    return { plain, painted: [...painted.values()] };
  }
}

export { openingFinishProjection, paintableOpeningPart } from './opening-faces';
