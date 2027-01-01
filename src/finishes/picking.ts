import { exteriorCornerTop, exteriorWallCorners, inHeightRange, raisedWallEnds, wallFinishHeight } from './wall-selection';
import { isoWallSectionHeightCm } from '../iso-projection';
import { columnBody, pointInPhysicalBody, pointInPhysicalGeometry } from '../physical-geometry';
import type { EdgeRef } from '../plan-graph';
import type { WallFace } from '../surface-finish';
import type { OpeningCfg, SpaceModel } from '../types';

export type PaintWorldHit =
  | { kind: 'floor' | 'wall'; point: readonly [number, number, number]; normal: readonly [number, number, number] }
  | { kind: 'opening' | 'object'; id: string; approach?: readonly [number, number, number]; point: readonly [number, number, number]; normal: readonly [number, number, number] };

export type SurfaceSelection =
  | { kind: 'wallCut'; id: 'all' }
  | { kind: 'floor'; id: string }
  | { kind: 'column'; id: string }
  | { kind: 'opening'; id: string; side?: 'leaf_a' | 'leaf_b' }
  | { kind: 'object'; id: string }
  | { kind: 'wall'; edge: EdgeRef; face: WallFace };

type FloorArea = { id: string; geometry: unknown };

export function resolveSurfaceSelection(hit: PaintWorldHit, space: SpaceModel, rooms: readonly FloorArea[],
  unitsPerCm: number, openings: readonly OpeningCfg[] = [],
  sectionHeight = isoWallSectionHeightCm() * unitsPerCm): SurfaceSelection | undefined {
  if (hit.kind === 'object') return { kind: 'object', id: hit.id };
  if (hit.kind === 'opening') {
    const opening = openings.find(item => item.id === hit.id);
    const radians = (opening?.angle ?? 0) * Math.PI / 180;
    const facing = hit.approach ?? hit.normal;
    const direction = facing[0] * Math.sin(radians) - facing[2] * Math.cos(radians);
    return { kind: 'opening', id: hit.id, side: direction >= 0 ? 'leaf_a' : 'leaf_b' };
  }
  const [x, height, y] = hit.point;
  if (hit.kind === 'floor') {
    const room = rooms.find(row => pointInPhysicalGeometry([x, y], row.geometry));
    return room && { kind: 'floor', id: room.id };
  }
  const [nx, up, ny] = hit.normal;
  const epsilon = Math.max(.002, unitsPerCm / 200);
  for (const column of space.wall_columns ?? []) {
    if (pointInPhysicalBody([x - nx * epsilon, y - ny * epsilon], columnBody(column, unitsPerCm)))
      return { kind: 'column', id: column.id };
  }
  let match: SurfaceSelection | undefined;
  let best = Infinity;
  const wallGroups = [['wall', space.wall_segments ?? []], ['partition', space.partitions ?? []]] as const;
  const allWalls = wallGroups.flatMap(([kind, walls]) => walls.map(wall => ({ ...wall, finishKind: kind })));
  const makeCornerIndex = () => exteriorWallCorners(allWalls, unitsPerCm, space.plan_graph);
  let corners: ReturnType<typeof makeCornerIndex> | undefined;
  const cornerIndex = () => corners ??= makeCornerIndex();
  const fromAbove = Math.abs(up) > .9;
  let insideWallTop = false, exactSide = false;
  for (const [kind, walls] of wallGroups) {
    for (const wall of walls) {
      const [ax, ay] = wall.a, [bx, by] = wall.b;
      const length = Math.hypot(bx - ax, by - ay);
      if (!(length > 0) || wall.cm <= 0 || height > wallFinishHeight(wall, unitsPerCm, sectionHeight) + epsilon) continue;
      const tx = (bx - ax) / length, ty = (by - ay) / length;
      const along = (x - ax) * tx + (y - ay) * ty;
      const across = (x - ax) * ty - (y - ay) * tx;
      const half = wall.cm * unitsPerCm / 2;
      if (Math.abs(across) > half + epsilon) continue;
      const longFace = Math.abs(nx * ty - ny * tx) > .9;
      const sideGap = Math.abs(Math.abs(across) - half);
      const overhang = Math.max(-along, 0, along - length);
      let onCornerFace = false;
      if (longFace && !fromAbove && overhang > 0 && sideGap <= epsilon) {
        const extension = cornerIndex().extension(wall, along < 0 ? wall.a : wall.b, across >= 0 ? 'left' : 'right');
        onCornerFace = extension > 0 && overhang <= extension + epsilon;
      }
      if (overhang > half + epsilon && !onCornerFace) continue;
      let face: WallFace;
      let distance: number;
      if (fromAbove) {
        insideWallTop ||= overhang <= epsilon;
        face = 'top';
        distance = Math.abs(across) + overhang;
      } else if (longFace) {
        face = across >= 0 ? 'left' : 'right';
        distance = sideGap + (onCornerFace ? 0 : overhang);
      } else {
        face = along < length / 2 ? 'start' : 'end';
        distance = Math.min(Math.abs(along), Math.abs(along - length));
      }
      if (distance < best) {
        best = distance;
        match = { kind: 'wall', edge: { kind, id: wall.id }, face };
      }
      exactSide ||= !fromAbove && distance <= epsilon;
    }
  }
  if (fromAbove && !insideWallTop) {
    // At a picked exterior cap outside the rectangular wall bodies, use the
    // same wall ownership as the two visible finish regions.
    const corners = cornerIndex();
    for (const [kind, walls] of wallGroups) for (const wall of walls) {
      for (const point of [wall.a, wall.b]) {
        if (corners.tops(wall, point).some(([corner, arm]) => exteriorCornerTop(corner, arm, unitsPerCm, sectionHeight).some(region =>
          inHeightRange(region, height) && pointInPhysicalBody([x, y], region.ring))))
          return { kind: 'wall', edge: { kind, id: wall.id }, face: 'top' };
      }
    }
  }
  if (fromAbove ? !insideWallTop : !exactSide) {
    // Above a lower partner the column of a joint belongs to the taller wall.
    for (const wall of allWalls) for (const end of raisedWallEnds(wall, allWalls, unitsPerCm, sectionHeight)) {
      if (!inHeightRange(end, height)) continue;
      const select = (face: WallFace): SurfaceSelection => ({ kind: 'wall', edge: { kind: wall.finishKind, id: wall.id }, face });
      if (fromAbove) {
        if (end.top && pointInPhysicalBody([x, y], end.top)) return select('top');
        continue;
      }
      if (end.planes.some(({ normal, offset, tangent, lo, hi }) => {
        const position = x * tangent[0] + y * tangent[1];
        return Math.abs(nx * normal[0] + ny * normal[1]) > .999 && Math.abs(x * normal[0] + y * normal[1] - offset) <= epsilon
          && position >= lo - epsilon && position <= hi + epsilon;
      })) return select(end.face);
      const length = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
      const tx = (wall.b[0] - wall.a[0]) / length, ty = (wall.b[1] - wall.a[1]) / length;
      const node = end.face === 'start' ? wall.a : wall.b, out = end.face === 'start' ? -1 : 1;
      const past = ((x - node[0]) * tx + (y - node[1]) * ty) * out;
      const across = (x - node[0]) * ty - (y - node[1]) * tx, side = across >= 0 ? 'left' : 'right';
      if (Math.abs(nx * ty - ny * tx) > .999 && Math.abs(Math.abs(across) - wall.cm * unitsPerCm / 2) <= epsilon
          && past >= -epsilon && past <= end.reach[side] + epsilon) return select(side);
    }
  }
  return match;
}
