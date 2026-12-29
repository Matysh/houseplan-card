import { directWallPairTrims, directWallSectorMitre } from '../direct-wall-geometry';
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
}

export interface ExteriorCorner<T> {
  node: Point;
  apex: Point;
  arms: [CornerArm<T>, CornerArm<T>];
}

const pointKey = (point: readonly number[]) => point[0] + ',' + point[1];

/** Index the physical join candidates separately: the upper corner requires
 * an accepted apex, but trimming a neighbouring butt can also expose a side. */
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
  type Join = Omit<ExteriorCorner<T>, 'apex'> & { apex?: Point };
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
    const apex = graph
      ? (a.u[0] * b.u[1] - a.u[1] * b.u[0] < 0
        ? directWallSectorMitre(node, mitre.pA, mitre.pB, sectorRay(a), sectorRay(b), true, independent)
        : directWallSectorMitre(node, mitre.pB, mitre.pA, sectorRay(b), sectorRay(a), true, independent))
      : mitre.hit ? [mitre.hit[0], mitre.hit[1]] as const : undefined;
    const tip = apex ?? (graph && directWallPairTrims(sectorRay(a), sectorRay(b), mitre.pA, mitre.pB, independent)
      ? mitre.hit : undefined);
    if (!tip?.every(Number.isFinite)) return undefined;
    const arm = (ray: typeof a, p: number[]): CornerArm<T> => {
      const [x, y] = ray.u;
      const offsetDirection = (p[0] - node[0]) * y - (p[1] - node[1]) * x;
      return { wall: ray.wall, offset: [p[0], p[1]],
        side: offsetDirection * (ray.starts ? 1 : -1) > 0 ? 'left' : 'right',
        extension: Math.max(0, -((tip[0] - node[0]) * x + (tip[1] - node[1]) * y)) };
    };
    const corner: Join = { node, apex, arms: [arm(a, mitre.pA), arm(b, mitre.pB)] };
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
  const extension = (wall: CornerWall, point: readonly number[], side: WallSide): number => {
    const owner = arm(wall, point);
    return owner?.side === side ? owner.extension : 0;
  };
  return { at, arm, extension };
}

export interface CornerTopLevel {
  splitHeight?: number;
  above?: true;
}

type CornerTopRegion = CornerTopLevel & { ring: number[][] };

export function cornerTopAtHeight({ splitHeight, above }: CornerTopLevel, height: number): boolean {
  return splitHeight === undefined || (height > splitHeight + BOOLEAN_COORD_QUANTUM) === (above === true);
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
  const splitHeight = h === otherH ? undefined : Math.min(h, otherH);
  const half = normalizeBooleanBody([[...corner.node], [...arm.offset], [...corner.apex]]);
  const regions: CornerTopRegion[] = half ? [{ ring: half, splitHeight }] : [];
  if (h > otherH) {
    const whole = normalizeBooleanBody([[...corner.node], [...arm.offset], [...corner.apex], [...other.offset]]);
    if (whole) regions.push({ ring: whole, splitHeight, above: true });
  }
  return regions;
}
