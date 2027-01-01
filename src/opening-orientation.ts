/** Physical-operation adapter around the shared opening basis transform. */
import { sourceRenderUnitsPerCm } from './physical-coordinates';
import type { OpeningCfg, RoomCfg, WallEntry, PartitionCfg } from './types';
import { roomPoly } from './logic';
import { openingInnerFaceOffset } from './wall-thickness';
import { motionOpeningFeatures, reparameterizeOpeningFeatures } from './opening-features';
import { swingDoorPositionInBasis } from './opening-symbol-placement';
import { reverseOpeningFinish } from './surface-finish';

type Point = readonly number[];
export type OpeningOrientationSpace = { rooms?: Partial<RoomCfg>[]; walls?: WallEntry[];
  partitions?: PartitionCfg[]; cell_cm?: number; coordinate_version?: number; openings?: OpeningCfg[] };
type Space = OpeningOrientationSpace;
const validOpening = (value: OpeningCfg | null | undefined): value is OpeningCfg =>
  !!value && typeof value.id === 'string'
  && [value.x, value.y, value.angle, value.length].every(item => typeof item === 'number' && Number.isFinite(item));
export function openingAxisRotation(a: Point, b: Point, nextA: Point, nextB: Point): number {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = nextB[0] - nextA[0], vy = nextB[1] - nextA[1];
  return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180 / Math.PI;
}

/** Use the real type-specific symbol resolver; do not blindly toggle flip_v. */
export function openingFaceNormal(space: Space, opening: OpeningCfg, flipV = !!opening.flip_v): [number, number] {
  const faceFlip = opening.type === 'gate' ? !flipV : flipV;
  if (opening.host?.kind === 'partition') {
    const carrier = space.partitions?.find(item => item.id === opening.host!.id);
    if (carrier) {
      const dx = carrier.b[0] - carrier.a[0], dy = carrier.b[1] - carrier.a[1], length = Math.hypot(dx, dy);
      const side = faceFlip ? 1 : -1;
      if (length) return [-dy / length * side, dx / length * side];
    }
  }
  const rooms = (space.rooms || []).map(room => ({ ...room,
    poly: roomPoly(room)?.map(point => point.map(value => value * 1000)) }));
  const face = openingInnerFaceOffset(rooms, {
    x: opening.x * 1000, y: opening.y * 1000, angle: opening.angle,
    length: opening.length * 1000, flip_v: faceFlip,
  }, space.walls || [], 1 / 240, sourceRenderUnitsPerCm(space), 1000);
  const length = Math.hypot(face.ox, face.oy);
  if (length) return [face.ox / length, face.oy / length];
  const angle = opening.angle * Math.PI / 180;
  return [-Math.sin(angle) * face.side, Math.cos(angle) * face.side];
}

/** Run after the existing physical projection, before validating its complete candidate.
 * `rotations` uses endpoint lineage during node operations; nearest-axis rotation
 * is reserved for small canonical cleanup/rehost, not a substitute for that lineage.
 * Reading/ACK never calls this adapter. Recomputing from the same before is idempotent. */
export function transportOpeningOrientations<T extends Space>(before: Space, after: T,
  rotations: ReadonlyMap<string, number> = new Map()): T {
  const old = new Map((Array.isArray(before.openings) ? before.openings : [])
    .filter(validOpening).map(opening => [opening.id, opening]));
  for (const opening of Array.isArray(after.openings) ? after.openings : []) {
    if (!validOpening(opening)) continue;
    const source = old.get(opening.id);
    if (!source || source.type !== opening.type) continue;
    const features = source.opening_features;
    const swingPosition = source.type === 'door' ? source.swing_position : undefined;
    const manualSide = swingPosition === 'negative' || swingPosition === 'positive';
    const extended = features?.version === 1 || (source.type === 'window' && features?.version === 2);
    if (!extended && !manualSide && !source.finish && !opening.legacy_leaf_edge_3d) continue;
    // Malformed imported extensions belong to schema validation.
    if (extended && source.type === 'window' && (!('leaves' in features)
      || !Array.isArray(features.leaves))) continue;
    let delta = rotations.get(opening.id);
    if (delta === undefined) {
      delta = opening.angle - source.angle;
      delta -= 180 * Math.floor((delta + 90) / 180);
    }
    const expected = source.angle + delta;
    const intended = opening.angle + 180 * Math.round((expected - opening.angle) / 180);
    if (extended) {
      const transformed = reparameterizeOpeningFeatures(source, intended);
      opening.angle = transformed.angle;
      opening.opening_features = transformed.opening_features;
    }
    const reversed = Math.cos((opening.angle - intended) * Math.PI / 180) < 0;
    if (source.finish) opening.finish = reversed ? reverseOpeningFinish(source.finish) : source.finish;
    if (reversed && opening.legacy_leaf_edge_3d) opening.legacy_leaf_edge_3d = reverseOpeningFinish(opening.legacy_leaf_edge_3d);
    if (manualSide) opening.swing_position = swingDoorPositionInBasis(swingPosition, intended, opening.angle);
    if (!extended || motionOpeningFeatures(source)?.mechanism !== 'slide') continue;
    const previous = openingFaceNormal(before, source), radians = delta * Math.PI / 180;
    const desired = [previous[0] * Math.cos(radians) - previous[1] * Math.sin(radians),
      previous[0] * Math.sin(radians) + previous[1] * Math.cos(radians)];
    const negative = openingFaceNormal(after, opening, false), positive = openingFaceNormal(after, opening, true);
    const dot = (vector: number[]) => vector[0] * desired[0] + vector[1] * desired[1];
    if (dot(positive) > dot(negative)) opening.flip_v = true;
    else delete opening.flip_v;
  }
  return after;
}
