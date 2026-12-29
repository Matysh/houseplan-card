import { directWallButtTip, directWallPairTrims, directWallSectorMitre } from '../direct-wall-geometry';
import { cross, dot, pointSub } from '../plan-exact';
import { edgeKey, graphIndex, type EdgeRef, type GraphEdge, type PlanGraph } from '../plan-graph';
import { faceRooms } from '../wall-finish-binding';
import { exteriorWallPairMitre } from '../wall-thickness';
import { BOOLEAN_COORD_QUANTUM, normalizeBooleanBody } from '../physical-geometry';

export type WallSide = 'left' | 'right';
export interface WallSideTarget { edge: EdgeRef; side: WallSide }

const opposite = (side: WallSide): WallSide => side === 'left' ? 'right' : 'left';

/** A continuous face is a straight, same-thickness run with one owner on the selected side. */
export function straightWall(graph: PlanGraph, selected: WallSideTarget, rooms = faceRooms(graph)): WallSideTarget[] {
  const index = graphIndex(graph);
  const edge = index.edges.get(edgeKey(selected.edge));
  if (!edge) return [];
  const owner = rooms.get(edgeKey(edge))?.[selected.side];
  const vector = (segment: GraphEdge) =>
    pointSub(index.points.get(segment.to)!, index.points.get(segment.from)!);
  const direction = vector(edge);
  const start = index.points.get(edge.from)!;
  const seen = new Set([edgeKey(edge)]);
  const result = [{ edge: { kind: edge.kind, id: edge.id }, side: selected.side }];

  for (const [node, sign] of [[edge.from, -1n], [edge.to, 1n]] as const) {
    let currentNode: string = node;
    for (;;) {
      const current = index.points.get(currentNode)!;
      const candidates = (index.incident.get(currentNode) ?? []).flatMap(segment => {
        if (segment.cm !== edge.cm || seen.has(edgeKey(segment))) return [];
        const end = segment.from === currentNode ? segment.to : segment.from;
        const point = index.points.get(end)!;
        if (cross(direction, pointSub(point, start)).n !== 0n ||
            dot(direction, pointSub(point, current)).n * sign <= 0n) return [];
        const side = dot(direction, vector(segment)).n > 0n ? selected.side : opposite(selected.side);
        return rooms.get(edgeKey(segment))?.[side] === owner ? [{ segment, side, end }] : [];
      });
      if (candidates.length !== 1) break;
      const { segment, side, end } = candidates[0];
      seen.add(edgeKey(segment));
      result.push({ edge: { id: segment.id, kind: segment.kind }, side });
      currentNode = end;
    }
  }
  return result;
}

type Point = readonly [number, number];
type CornerWall = {
  a: readonly number[]; b: readonly number[]; cm: number;
  id?: string; finishKind?: EdgeRef['kind'];
  height_cm?: number;
};

interface CornerArm<T> {
  wall: T;
  offset: Point;
  side: WallSide;
  extension: number;
  /** The same on the room side: a thick wall can run on to a thinner partner's face. */
  inner: number;
}

export interface ExteriorCorner<T> {
  node: Point;
  apex: Point;
  arms: [CornerArm<T>, CornerArm<T>];
}

const pointKey = (point: readonly number[]) => point[0] + ',' + point[1];

/** Index the physical join candidates: a side extends to an accepted apex or
 * along a trimmed neighbouring butt, the top covers whatever closes the join. */
export function exteriorWallCorners<T extends CornerWall>(walls: readonly T[], unitsPerCm: number, graph?: PlanGraph) {
  const owned = graph && new Set(graph.rooms.flatMap(room => room.edges.map(edgeKey)));
  const endpoints = new Map<string, T[]>();
  for (const wall of walls) {
    if (!(wall.cm > 0) || pointKey(wall.a) === pointKey(wall.b)) continue;
    for (const point of [wall.a, wall.b]) {
      const key = pointKey(point);
      const incident = endpoints.get(key) ?? [];
      incident.push(wall);
      endpoints.set(key, incident);
    }
  }
  type Join = Omit<ExteriorCorner<T>, 'apex'> & { apex?: Point; tip: Point; inner?: Point };
  const corners = new Map<string, Join | undefined>();
  const joinAt = (point: readonly number[]): Join | undefined => {
    const key = pointKey(point);
    if (corners.has(key)) return corners.get(key);
    const incident = endpoints.get(key);
    if (incident?.length !== 2) return undefined;
    const node: Point = [point[0], point[1]];
    const ray = (wall: T) => {
      const starts = pointKey(wall.a) === key;
      const end = starts ? wall.b : wall.a;
      const dx = end[0] - node[0], dy = end[1] - node[1];
      const length = Math.hypot(dx, dy);
      return { wall, starts, length, u: [dx / length, dy / length] as [number, number],
        halfDepth: wall.cm * unitsPerCm / 2 };
    };
    const [a, b] = incident.map(ray).sort((a, b) => {
      // Same ray order as the shell (positive X first, then CCW).
      const half = ([x, y]: readonly number[]) => y > 0 || y === 0 && x >= 0 ? 0 : 1;
      return half(a.u) - half(b.u) || a.u[1] * b.u[0] - a.u[0] * b.u[1] || a.halfDepth - b.halfDepth;
    });
    corners.set(key, undefined);
    if (!(a.length > 1e-9 && b.length > 1e-9 && a.halfDepth > 0 && b.halfDepth > 0)) return undefined;
    const mitre = exteriorWallPairMitre(node, a, b);
    if (!mitre) return undefined;
    const unowned = ({ id, finishKind }: CornerWall) =>
      id !== undefined && finishKind !== undefined && !owned?.has(edgeKey({ id, kind: finishKind }));
    const independent = unowned(a.wall) && unowned(b.wall);
    const sectorRay = ({ u, length, halfDepth }: typeof a) => ({ u, h: halfDepth, thickLength: length });
    const sector = a.u[0] * b.u[1] - a.u[1] * b.u[0] < 0
      ? [mitre.pA, mitre.pB, sectorRay(a), sectorRay(b)] as const
      : [mitre.pB, mitre.pA, sectorRay(b), sectorRay(a)] as const;
    const apex = graph ? directWallSectorMitre(node, ...sector, true, independent)
      : mitre.hit ? [mitre.hit[0], mitre.hit[1]] as const : undefined;
    const trimmed = graph && !apex && directWallPairTrims(sectorRay(a), sectorRay(b), mitre.pA, mitre.pB, independent)
      ? mitre.hit : undefined;
    const inside = (p: number[]) => [2 * node[0] - p[0], 2 * node[1] - p[1]];
    // Without a mitre the shell closes the join at the butt tip or with a
    // straight chord; the walls share that chord at its middle.
    const middle: Point = [(mitre.pA[0] + mitre.pB[0]) / 2, (mitre.pA[1] + mitre.pB[1]) / 2];
    const inner = graph && directWallSectorMitre(node, inside(sector[1]), inside(sector[0]), sector[3], sector[2], false, independent);
    const tip = apex ?? (graph && directWallButtTip(...sector, independent)) ?? middle;
    const end = apex ?? trimmed;
    if (!tip.every(Number.isFinite) || end && !end.every(Number.isFinite)) return undefined;
    const arm = (ray: typeof a, p: number[]): CornerArm<T> => {
      const [x, y] = ray.u;
      const offsetDirection = (p[0] - node[0]) * y - (p[1] - node[1]) * x;
      const past = (to: Point | undefined) => to ? Math.max(0, -((to[0] - node[0]) * x + (to[1] - node[1]) * y)) : 0;
      return { wall: ray.wall, offset: [p[0], p[1]],
        side: offsetDirection * (ray.starts ? 1 : -1) > 0 ? 'left' : 'right',
        extension: past(end as Point | undefined), inner: past(inner || undefined) };
    };
    const corner: Join = { node, apex, tip, inner, arms: [arm(a, mitre.pA), arm(b, mitre.pB)] };
    corners.set(key, corner);
    return corner;
  };
  const at = (point: readonly number[]): ExteriorCorner<T> | undefined => {
    const join = joinAt(point);
    return join?.apex ? { ...join, apex: join.apex } : undefined;
  };
  const arm = (wall: CornerWall, point: readonly number[]) => joinAt(point)?.arms.find(({ wall: source }) =>
    source === wall || (source.cm === wall.cm && pointKey(source.a) === pointKey(wall.a)
      && pointKey(source.b) === pointKey(wall.b)));
  /** Where a wall's top closes this join, outside and on the room side: at the mitre, the butt tip or the chord. */
  const tops = (wall: CornerWall, point: readonly number[]): [ExteriorCorner<T>, CornerArm<T>][] => {
    const join = joinAt(point), own = arm(wall, point);
    if (!join || !own) return [];
    const { node, tip, inner } = join, index = join.arms[0] === own ? 0 : 1;
    const closes = (apex: Point, arms: Join['arms']): [ExteriorCorner<T>, CornerArm<T>] => [{ node, apex, arms }, arms[index]];
    const inside = (item: CornerArm<T>): CornerArm<T> =>
      ({ ...item, offset: [2 * node[0] - item.offset[0], 2 * node[1] - item.offset[1]] });
    return [closes(tip, join.arms), ...(inner ? [closes(inner, [inside(join.arms[0]), inside(join.arms[1])])] : [])];
  };
  const extension = (wall: CornerWall, point: readonly number[], side: WallSide): number => {
    const owner = arm(wall, point);
    return !owner ? 0 : owner.side === side ? owner.extension : owner.inner;
  };
  return { at, tops, arm, extension };
}

/** The part of a face or cap a finish may cover: `above` one height, `upTo` another. */
export interface HeightRange {
  above?: number;
  upTo?: number;
}

type CornerTopRegion = HeightRange & { ring: number[][] };

export function inHeightRange({ above, upTo }: HeightRange, height: number): boolean {
  return (above === undefined || height > above + BOOLEAN_COORD_QUANTUM)
    && (upTo === undefined || height <= upTo + BOOLEAN_COORD_QUANTUM);
}

export function wallFinishHeight(wall: Pick<CornerWall, 'height_cm'>, unitsPerCm: number, sectionHeight: number): number {
  return wall.height_cm === undefined ? sectionHeight : wall.height_cm * unitsPerCm;
}

/** The shell determines which caps are actually exposed. On a shared cut the
 * diagonal splits the two owners; above one wall only the taller wall owns
 * the corner, just as in the physical height footprints. */
export function exteriorCornerTop<T extends CornerWall>(
  corner: ExteriorCorner<T>, arm: CornerArm<T>, unitsPerCm: number, sectionHeight: number,
): CornerTopRegion[] {
  const other = corner.arms[0] === arm ? corner.arms[1] : corner.arms[0];
  const h = wallFinishHeight(arm.wall, unitsPerCm, sectionHeight);
  const otherH = wallFinishHeight(other.wall, unitsPerCm, sectionHeight);
  const shared = h === otherH ? undefined : Math.min(h, otherH);
  const half = normalizeBooleanBody([[...corner.node], [...arm.offset], [...corner.apex]]);
  const regions: CornerTopRegion[] = half ? [{ ring: half, upTo: shared }] : [];
  if (h > otherH) {
    const whole = normalizeBooleanBody([[...corner.node], [...arm.offset], [...corner.apex], [...other.offset]]);
    if (whole) regions.push({ ring: whole, above: shared });
  }
  return regions;
}

/** The common column of a joint rises to its tallest wall. Above a lower
 * partner the whole column belongs to the taller one. */
export interface RaisedEnd<T> extends Required<HeightRange> {
  /** The end of the taller wall that carries the far side of the column. */
  face: 'start' | 'end';
  /** The sides in the planes of the lower wall: the far one, and what an oblique butt leaves on the near one. */
  planes: { normal: Point; offset: number; tangent: Point; lo: number; hi: number }[];
  /** How far each long side of the taller wall continues past the node. */
  reach: Record<WallSide, number>;
  top?: number[][];
  /** Other walls of the joint that also rise above the lower one: they keep their own faces. */
  peers: T[];
}

const across = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1];

function halfPlane(ring: number[][], normal: Point, limit: number): number[][] {
  return ring.flatMap((a, index) => {
    const b = ring[(index + 1) % ring.length], left = limit - across(a, normal), right = limit - across(b, normal);
    const kept = left >= 0 ? [a] : [];
    if ((left >= 0) === (right >= 0)) return kept;
    const t = left / (left - right);
    return [...kept, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]];
  });
}

export function wallRing({ a, b, cm }: CornerWall, unitsPerCm: number): number[][] {
  const dx = b[0] - a[0], dy = b[1] - a[1], half = cm * unitsPerCm / 2 / Math.hypot(dx, dy);
  const x = dy * half, y = -dx * half;
  return [[a[0] + x, a[1] + y], [b[0] + x, b[1] + y], [b[0] - x, b[1] - y], [a[0] - x, a[1] - y]];
}

export function raisedWallEnds<T extends CornerWall>(
  wall: T, walls: readonly T[], unitsPerCm: number, sectionHeight: number,
): RaisedEnd<T>[] {
  const height = (item: T) => wallFinishHeight(item, unitsPerCm, sectionHeight);
  const upTo = height(wall), half = wall.cm * unitsPerCm / 2;
  const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
  if (!(half > 0 && length > 0)) return [];
  const tangent: Point = [(wall.b[0] - wall.a[0]) / length, (wall.b[1] - wall.a[1]) / length];
  const left: Point = [tangent[1], -tangent[0]];
  return (['start', 'end'] as const).flatMap(face => {
    const node = face === 'start' ? wall.a : wall.b;
    const out: Point = face === 'start' ? [-tangent[0], -tangent[1]] : tangent;
    const joined = walls.filter(item => {
      const dx = item.b[0] - item.a[0], dy = item.b[1] - item.a[1], size = Math.hypot(dx, dy);
      if (item === wall || !(item.cm > 0 && size > 0) || item.cm === wall.cm
        && pointKey(item.a) === pointKey(wall.a) && pointKey(item.b) === pointKey(wall.b)) return false;
      const x = node[0] - item.a[0], y = node[1] - item.a[1], along = (x * dx + y * dy) / size;
      return Math.abs(x * dy - y * dx) / size <= BOOLEAN_COORD_QUANTUM
        && along >= -BOOLEAN_COORD_QUANTUM && along <= size + BOOLEAN_COORD_QUANTUM;
    });
    return joined.flatMap((low): RaisedEnd<T>[] => {
      const above = height(low);
      if (above >= upTo) return [];
      const size = Math.hypot(low.b[0] - low.a[0], low.b[1] - low.a[1]);
      let normal: Point = [(low.b[1] - low.a[1]) / size, (low.a[0] - low.b[0]) / size];
      if (across(normal, out) < 0) normal = [-normal[0], -normal[1]];
      const slope = across(normal, out);
      if (slope < .0015) return []; // a straight continuation has no common column
      const depth = low.cm * unitsPerCm / 2, body = wallRing(low, unitsPerCm);
      const past = (sign: 1 | -1, plane: 1 | -1) => (plane * depth - sign * half * across(normal, left)) / slope;
      const reach = { left: Math.max(0, past(1, 1)), right: Math.max(0, past(-1, 1)) };
      const planes = ([1, -1] as const).map(plane => {
        const facing: Point = [normal[0] * plane, normal[1] * plane], along: Point = [-facing[1], facing[0]];
        const ends = ([1, -1] as const).map(sign => across([0, 1].map(k =>
          node[k] + left[k] * half * sign + out[k] * past(sign, plane)), along));
        return { normal: facing, offset: across(node, facing) + depth, tangent: along, lo: Math.min(...ends), hi: Math.max(...ends) };
      });
      let top = halfPlane(body, left, across(node, left) + half);
      top = halfPlane(top, [-left[0], -left[1]], half - across(node, left));
      top = halfPlane(top, [-out[0], -out[1]], -across(node, out));
      return [{ face, above, upTo, reach, planes,
        top: top.length > 2 ? normalizeBooleanBody(top) ?? undefined : undefined,
        peers: joined.filter(item => height(item) > above) }];
    });
  });
}
