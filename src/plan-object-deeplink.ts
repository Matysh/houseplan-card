import { hashParams } from './labs';
import { NORM_W } from './canvas-constants';
import type { OpeningCfg, PartitionCfg, RoomCfg, WallSegmentEntry } from './types';

export type PlanObjectKind = 'wall' | 'partition' | 'opening';
export interface PlanObjectRef { space: string; kind: PlanObjectKind; id: string }
interface PlanObjectSpace {
  id: string;
  title?: string;
  rooms?: readonly Pick<RoomCfg, 'name' | 'wall_ids'>[];
  wall_segments?: readonly WallSegmentEntry[];
  partitions?: readonly PartitionCfg[];
  openings?: readonly OpeningCfg[];
}
export interface PlanObjectMatch extends PlanObjectRef {
  title: string;
  room?: string;
  value: WallSegmentEntry | PartitionCfg | OpeningCfg;
}

export const planObjectKinds = ['wall', 'partition', 'opening'] as const;
export const planObjectKind = (value: string): value is PlanObjectKind =>
  planObjectKinds.some(kind => kind === value);

export function readPlanObjectHash(hash: string): PlanObjectRef | 'invalid' | undefined {
  const params = hashParams(hash);
  if (!params.has('type') && !params.has('object')) return;
  if (['space', 'type', 'object'].some(key => params.getAll(key).length !== 1)) return 'invalid';
  const space = params.get('space'), kind = params.get('type') ?? '', id = params.get('object');
  return space && id && planObjectKind(kind) ? { space, kind, id } : 'invalid';
}

export function planObjectHash(hash: string, space: string, ref?: PlanObjectRef): string {
  const params = hashParams(hash);
  params.set('space', space);
  if (ref) {
    params.set('type', ref.kind);
    params.set('object', ref.id);
  } else {
    params.delete('type');
    params.delete('object');
  }
  return '#' + params.toString();
}

export function planObjectMatches(spaces: readonly PlanObjectSpace[], id: string, ref?: PlanObjectRef): PlanObjectMatch[] {
  const matches: PlanObjectMatch[] = [];
  if (!id) return matches;
  for (const space of spaces) {
    if (ref && ref.space !== space.id) continue;
    const groups = { wall: space.wall_segments, partition: space.partitions, opening: space.openings };
    for (const kind of planObjectKinds) {
      if (ref && ref.kind !== kind) continue;
      for (const value of groups[kind] ?? []) {
        if (value.id !== id) continue;
        const wall = kind === 'wall' ? id : 'host' in value && value.host?.kind === 'wall' ? value.host.id : undefined;
        const rooms = wall && space.rooms?.filter(room => room.wall_ids?.includes(wall));
        matches.push({ space: space.id, kind, id, title: space.title || space.id, value,
          room: rooms && rooms.length === 1 ? rooms[0].name : undefined });
      }
    }
  }
  return matches;
}

export function planObjectEndpoints(match: PlanObjectMatch): readonly (readonly [number, number])[] {
  const value = match.value;
  if ('a' in value) return [value.a, value.b].map(([x, y]) => [x * NORM_W, y * NORM_W]);
  const radius = value.angle * Math.PI / 180, dx = Math.cos(radius) * value.length / 2, dy = Math.sin(radius) * value.length / 2;
  return [[(value.x - dx) * NORM_W, (value.y - dy) * NORM_W], [(value.x + dx) * NORM_W, (value.y + dy) * NORM_W]];
}

export interface PlanGeometryDiagnostic {
  reason: 'fit' | 'overlap' | 'host_fault';
  type: PlanObjectKind;
  id: string;
  origin: 'plan' | 'source_file';
  space?: string;
  space_title?: string;
  host?: string;
  room?: string;
}

/** Older transports omit this field. Ignore extensions and untyped values. */
export function readPlanGeometryDiagnostic(error: unknown): PlanGeometryDiagnostic | undefined {
  if (!error || typeof error !== 'object' || !('geometry_object' in error)) return;
  const detail = error.geometry_object;
  if (!detail || typeof detail !== 'object') return;
  const { reason, type, id, origin, space, space_title, host, room } = detail as Record<string, unknown>;
  const bounded = (value: unknown, max: number) =>
    typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined;
  const fullId = bounded(id, 64);
  if (!fullId || typeof type !== 'string' || !planObjectKind(type)
    || (origin !== 'source_file' && origin !== 'plan')
    || (reason !== 'fit' && reason !== 'overlap' && reason !== 'host_fault')) return;
  return { reason, type, id: fullId, origin, space: bounded(space, 64),
    space_title: bounded(space_title, 256), host: bounded(host, 64), room: bounded(room, 256) };
}
