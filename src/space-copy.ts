import type { ServerConfig, OpeningCfg, Marker } from './types';
import { clearOpeningBindings } from './opening-features';
import { transportOpeningOrientations, type OpeningOrientationSpace } from './opening-orientation';
import { projectGraphSpace, type PlanGraph } from './plan-graph';
import { commitWallSegmentModel } from './wall-segment-model';
import { remapWorkstationItems } from './iso-lab-workstation';
import type { DecorShape } from './editors/decor/types';
import { canonicalizePosition } from './coordinate-canonicalization';
import type { DeviceLayout } from './device-position-history';

export const SPACE_COPY_LIMITS = Object.freeze({
  spaces: 50,
  partitions: 2000,
  openings: 500,
  decor: 1000,
  markers: 2000,
  positions: 5000,
  columns: 500,
  stairs: 250,
});

export type SpaceCopyErrorCode =
  | 'source_missing'
  | 'source_invalid'
  | 'spaces_limit'
  | 'partitions_limit'
  | 'openings_limit'
  | 'decor_limit'
  | 'devices_limit'
  | 'columns_limit'
  | 'stairs_limit'
  | 'opening_host_missing'
  | 'opening_host_unknown'
  | 'geometry_unsafe';

export class SpaceCopyError extends Error {
  public constructor(public readonly code: SpaceCopyErrorCode) {
    super(code);
    this.name = 'SpaceCopyError';
  }
}

type SpaceRecord = Record<string, unknown>;
type GeometryRecord = Record<string, unknown> & { id: string };

export interface SpaceCopyOptions {
  furniture?: boolean;
  decor?: boolean;
  devices?: readonly SpaceCopyDevice[];
}

export interface SpaceCopyDevice {
  name: string;
  icon: string;
  x: number;
  y: number;
  hidden?: boolean;
}

export interface SpaceCopyResult {
  config: ServerConfig;
  space: SpaceRecord & { id: string; title: string };
  sourceIndex: number;
  positions: DeviceLayout;
}

const own = (value: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);

const clone = <T>(value: T): T => value === undefined
  ? value : JSON.parse(JSON.stringify(value)) as T;

const record = (value: unknown): SpaceRecord | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as SpaceRecord : null;

function geometryList(value: unknown, required = false): GeometryRecord[] {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value)) throw new SpaceCopyError('source_invalid');
  return value.map((item) => {
    const row = record(item);
    if (!row || typeof row.id !== 'string' || !row.id) {
      throw new SpaceCopyError('source_invalid');
    }
    return row as GeometryRecord;
  });
}

const point = (value: unknown): value is [number, number] => Array.isArray(value)
  && value.length === 2 && value.every((coordinate) => Number.isFinite(coordinate));

/** Same visible convention as import: the first free "Name (N)". */
export function nextSpaceCopyTitle(
  sourceTitle: unknown,
  spaces: readonly unknown[],
  fallback: string,
): string {
  const base = String(sourceTitle ?? '').trim() || fallback;
  const names = new Set(spaces.map((item) => {
    const candidate = record(item);
    return String(candidate?.title ?? '').trim();
  }));
  let suffix = 2;
  while (names.has(`${base} (${suffix})`)) suffix++;
  return `${base} (${suffix})`;
}

/** One bounded seed for a space id and every geometry id in one copy. */
export function newSpaceCopySeed(now = Date.now(), random = Math.random()): string {
  const entropy = Math.floor(Math.max(0, Math.min(0.999999999, random)) * 0x1000000)
    .toString(36).padStart(5, '0');
  return `${Math.max(0, Math.floor(now)).toString(36)}${entropy}`;
}

const COPY_KEYS = [
  'settings', 'zero_wall_style', 'cell_cm', 'coordinate_version', 'view_box',
  'plan_url', 'plan_aspect', 'plan_x', 'plan_y', 'plan_scale',
  'plan_scale_x', 'plan_scale_y', 'plan_angle', 'plan_opacity', 'wall_cut_finish', 'finish_appearance_version',
] as const;

/**
 * Build an immutable full-config candidate. Room-owned walls become
 * independent partitions. An optional roster snapshot creates independent
 * virtual icons and a layout delta, never copies live HA bindings.
 */
export function createSpaceCopyCandidate(
  input: ServerConfig,
  sourceId: string,
  title: string,
  seed: string,
  options: SpaceCopyOptions = {},
): SpaceCopyResult {
  // Old readable plans may predate the wall catalogue. Decode their current
  // representation on a detached document, without running Optimize (#1227).
  const oldSource = input.spaces.find(space => space.id === sourceId);
  if (oldSource && !Array.isArray(oldSource.wall_segments) && Number(input.model_version || 0) < 8) {
    input = commitWallSegmentModel(input).config;
  }
  const spaces = input.spaces as SpaceRecord[];
  if (!title.trim()) throw new SpaceCopyError('source_invalid');
  if (spaces.length >= SPACE_COPY_LIMITS.spaces) throw new SpaceCopyError('spaces_limit');
  const sourceIndex = spaces.findIndex((item) => item.id === sourceId);
  if (sourceIndex < 0) throw new SpaceCopyError('source_missing');
  const source = spaces[sourceIndex];
  if (!Array.isArray(source.view_box)) throw new SpaceCopyError('source_invalid');

  const wallSegments = geometryList(source.wall_segments, true);
  const sourcePartitions = geometryList(source.partitions);
  const openings = geometryList(source.openings);
  // The editor classifies furniture by kind; all other decor stays independent.
  const decor = geometryList(source.decor).filter(item => item.kind === 'furniture'
    ? options.furniture : options.decor);
  const columns = geometryList(source.wall_columns);
  const stairs = geometryList(source.stairs);
  const partitionCount = wallSegments.length + sourcePartitions.length;
  if (partitionCount > SPACE_COPY_LIMITS.partitions) throw new SpaceCopyError('partitions_limit');
  if (openings.length > SPACE_COPY_LIMITS.openings) throw new SpaceCopyError('openings_limit');
  if (decor.length > SPACE_COPY_LIMITS.decor) throw new SpaceCopyError('decor_limit');
  if (columns.length > SPACE_COPY_LIMITS.columns) throw new SpaceCopyError('columns_limit');
  if (stairs.length > SPACE_COPY_LIMITS.stairs) throw new SpaceCopyError('stairs_limit');

  let serial = 0;
  const nextId = (prefix: string): string => `${prefix}${seed}${(serial++).toString(36)}`;
  const wallMap = new Map<string, string>();
  const partitionMap = new Map<string, string>();
  const copiedPartitions: SpaceRecord[] = [];

  for (const wall of wallSegments) {
    if (wallMap.has(wall.id) || !point(wall.a) || !point(wall.b)
        || typeof wall.cm !== 'number' || !Number.isFinite(wall.cm)) {
      throw new SpaceCopyError('source_invalid');
    }
    const id = nextId('cw');
    wallMap.set(wall.id, id);
    copiedPartitions.push({ ...clone(wall), id, a: clone(wall.a), b: clone(wall.b), cm: wall.cm });
  }
  for (const partition of sourcePartitions) {
    if (partitionMap.has(partition.id) || !point(partition.a) || !point(partition.b)
        || typeof partition.cm !== 'number' || !Number.isFinite(partition.cm)) {
      throw new SpaceCopyError('source_invalid');
    }
    const id = nextId('cp');
    partitionMap.set(partition.id, id);
    copiedPartitions.push({ ...clone(partition), id, a: clone(partition.a), b: clone(partition.b), cm: partition.cm });
  }

  const copiedOpenings = openings.map((opening) => {
    const host = record(opening.host);
    if (!host || typeof host.id !== 'string' || typeof host.kind !== 'string') {
      throw new SpaceCopyError('opening_host_missing');
    }
    const mapped = host.kind === 'wall'
      ? wallMap.get(host.id)
      : host.kind === 'partition' ? partitionMap.get(host.id) : undefined;
    if (!mapped) throw new SpaceCopyError('opening_host_unknown');
    const { legacy_tint_3d: _tint, legacy_leaf_edge_3d: _edges, ...copy } = clone(opening);
    const copied: SpaceRecord = {
      ...copy,
      id: nextId('co'),
      host: { ...clone(host), kind: 'partition', id: mapped },
    };
    return clearOpeningBindings(copied as unknown as OpeningCfg);
  });
  const decorIds = new Map(decor.map(item => [item.id, nextId('cd')]));
  const copiedDecorRows = decor.map(item => {
    // Devices are not copied, so their models become ordinary items (#1778).
    const { light: _link, ...row } = clone(item) as SpaceRecord & { light?: unknown };
    return { ...row, id: decorIds.get(item.id)! };
  });
  const copiedDecor = remapWorkstationItems(copiedDecorRows as unknown as DecorShape[], decorIds) as unknown as SpaceRecord[];
  const copiedColumns = columns.map((item) => ({ ...clone(item), id: nextId('cc') }));
  const copiedStairs = stairs.map((item) => ({ ...clone(item), id: nextId('cs') }));

  const newSpaceId = `s${seed}`;
  if (spaces.some((item) => item.id === newSpaceId)) throw new SpaceCopyError('source_invalid');
  const copiedSpace: SpaceRecord & { id: string; title: string } = {
    id: newSpaceId,
    title: title.trim(),
    rooms: [],
    wall_segments: [],
    view_box: clone(source.view_box),
  };
  for (const key of COPY_KEYS) {
    if (key !== 'view_box' && own(source, key)) copiedSpace[key] = clone(source[key]);
  }
  if (copiedPartitions.length) copiedSpace.partitions = copiedPartitions;
  if (copiedOpenings.length) copiedSpace.openings = copiedOpenings;
  if (copiedDecor.length) copiedSpace.decor = copiedDecor;
  if (copiedColumns.length) copiedSpace.wall_columns = copiedColumns;
  if (copiedStairs.length) copiedSpace.stairs = copiedStairs;

  if (Number(input.model_version || 0) >= 11) {
    const graph = source.plan_graph as PlanGraph | undefined;
    if (!graph) throw new SpaceCopyError('source_invalid');
    const nodeMap = new Map(graph.nodes.map(node => [node.id, nextId('cn')]));
    const nodeId = (id: string): string => {
      const mapped = nodeMap.get(id); if (!mapped) throw new SpaceCopyError('source_invalid'); return mapped;
    };
    const copiedGraph: PlanGraph = { version: 1,
      nodes: graph.nodes.map(node => ({ id: nodeId(node.id), p: clone(node.p) })),
      edges: graph.edges.map(edge => {
        const id = (edge.kind === 'wall' ? wallMap : partitionMap).get(edge.id);
        if (!id) throw new SpaceCopyError('source_invalid');
        return { ...clone(edge), kind: 'partition', id, from: nodeId(edge.from), to: nodeId(edge.to) };
      }), rooms: [],
      dependencies: graph.dependencies.map(dependency => ({ ...clone(dependency), node: nodeId(dependency.node),
        refs: dependency.refs.map(ref => ({ from: nodeId(ref.from), to: nodeId(ref.to) })) })),
    };
    // Remapped base36 identities do not retain lexicographic source order.
    // The server's structural graph contract requires canonical collections.
    copiedGraph.nodes.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    copiedGraph.edges.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    copiedGraph.dependencies.sort((a, b) => a.node < b.node ? -1 : a.node > b.node ? 1 : 0);
    Object.assign(copiedSpace, projectGraphSpace(copiedSpace, copiedGraph).space);
  }

  // Carrier kind changes from room-wall to partition. Resolve the same physical
  // slide face in that new frame; clearing contacts never chooses its side.
  transportOpeningOrientations({ ...source, openings: openings.map((opening, index) => ({
    ...clearOpeningBindings(clone(opening) as unknown as OpeningCfg), id: copiedOpenings[index].id,
  })) } as unknown as OpeningOrientationSpace, copiedSpace as unknown as OpeningOrientationSpace);
  const config = clone(input);
  config.spaces.splice(sourceIndex + 1, 0, copiedSpace);
  const positions: DeviceLayout = {};
  const devices = options.devices || [];
  if (devices.length) {
    const markers = config.markers ||= [];
    if (markers.length + devices.length > SPACE_COPY_LIMITS.markers) throw new SpaceCopyError('devices_limit');
    const existing = new Set(markers.map(marker => marker.id));
    for (const [index, device] of devices.entries()) {
      const id = `v_${seed}_${index.toString(36)}`;
      if (existing.has(id) || !point([device.x, device.y])) throw new SpaceCopyError('source_invalid');
      const marker: Marker = {
        id, binding: 'virtual', space: newSpaceId, name: device.name, icon: device.icon,
        display: 'static_icon', tap_action: 'none', ...(device.hidden ? { hidden: true } : {}),
      };
      markers.push(marker);
      positions[id] = canonicalizePosition({ x: device.x, y: device.y, s: newSpaceId });
    }
  }
  return { config, space: copiedSpace, sourceIndex, positions };
}
