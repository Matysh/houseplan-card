/** A read-only adapter for plans served before the server-side coordinate
 * migration. Neither the accepted configuration, layout nor their revision
 * identity is replaced. Everything downstream of this adapter uses v1. */
import { GRID_STEP_N } from './canvas-constants';
import { DECOR_TEXT_BASE, roomEdges } from './logic';
import { decodePoint, encodePoint, mul, parseDecimal } from './plan-exact';
import { graphViewSpace } from './plan-graph-view';
import { sanitizeOpenSpans } from './open-spans';
import { retiredTextScale } from './retired-forms';
import { projectViewConfigScalars } from './view-config-compatibility';
import { renderLengthToCm, validatedSourceCoordinateFactor } from './physical-coordinates';
import { wallKey } from './wall-thickness';
import type { RadarLiveFrame } from './radar-model';
import type { ServerConfig } from './types';

type RecordObject = Record<string, any>;
type Layout = Record<string, any>;

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function sourceFactor(space: RecordObject): number | undefined {
  if (!space || typeof space !== 'object' || typeof space.id !== 'string') return undefined;
  try {
    return validatedSourceCoordinateFactor(space);
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
}

function scaleFields(record: RecordObject, factor: number, fields: readonly string[]): RecordObject {
  const result = { ...record };
  for (const key of fields) if (finite(record[key])) result[key] = record[key] * factor;
  return result;
}

function scaleDecor(shape: RecordObject, factor: number): RecordObject {
  const moved = scaleFields(shape, factor, ['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2']);
  if ('width' in moved) {
    if (!finite(moved.width_cm) && finite(moved.width)) moved.width_cm = renderLengthToCm(moved.width * factor);
    delete moved.width;
  }
  if (moved.kind === 'text' && !finite(moved.size_cm))
    moved.size_cm = renderLengthToCm(DECOR_TEXT_BASE * retiredTextScale(shape) * factor);
  return moved;
}

function scaleBackdrop(space: RecordObject, result: RecordObject, factor: number): void {
  if (!space.plan_url && !['plan_x', 'plan_y', 'plan_scale', 'plan_scale_x', 'plan_scale_y'].some(key => key in space))
    return;
  const aspect = finite(space.plan_aspect) && space.plan_aspect > 0 ? space.plan_aspect : 1;
  for (const [axis, extent] of [['x', aspect], ['y', 1 / aspect]] as const) {
    const origin = (1 - Math.min(1, extent)) / 2;
    const offset = space['plan_' + axis], scale = space['plan_scale_' + axis] ?? space.plan_scale;
    result['plan_' + axis] = (finite(offset) ? offset : 0) * factor + origin * (factor - 1);
    result['plan_scale_' + axis] = (finite(scale) && scale > 0 ? scale : 1) * factor;
  }
  delete result.plan_scale;
}

/** Key-only walls predate interval endpoints. Resolve them against the
 * source contour before scaling, so quantisation never moves an old wall. */
function scaleWalls(space: RecordObject, factor: number): RecordObject[] {
  const endpoints = new Map<string, number[][]>();
  for (const [x1, y1, x2, y2] of roomEdges(space.rooms || [])) {
    const a = [x1, y1], b = [x2, y2];
    endpoints.set(wallKey(a, b, GRID_STEP_N), [a, b]);
  }
  return space.walls.flatMap((wall: RecordObject) => {
    const old = Array.isArray(wall.a) && Array.isArray(wall.b) ? [wall.a, wall.b] : endpoints.get(wall.key);
    if (!old) return [];
    const [a, b] = old.map(point => point.map(value => value * factor));
    return [{ ...wall, a, b, key: wallKey(a, b, GRID_STEP_N) }];
  });
}

function viewSpace(space: RecordObject, factor: number): RecordObject {
  if (space.coordinate_version === 1) return space;
  const point = (p: number[]) => p.map(number => number * factor);
  const points = (list: RecordObject[], key: string) => list.map(item => ({
    ...item, [key]: item[key].map(point),
  }));
  const edges = (list: RecordObject[]) => list.map(wall => ({ ...wall, a: point(wall.a), b: point(wall.b) }));
  const result = { ...space, coordinate_version: 1, cell_cm: 1 } as RecordObject;
  if (Array.isArray(space.rooms)) result.rooms = space.rooms.map((room: RecordObject) => ({
    ...scaleFields(room, factor, ['x', 'y', 'w', 'h']),
    ...(Array.isArray(room.poly) ? { poly: room.poly.map(point) } : {}),
  }));
  if (Array.isArray(space.wall_segments)) result.wall_segments = edges(space.wall_segments);
  if (Array.isArray(space.partitions)) result.partitions = edges(space.partitions);
  if (Array.isArray(space.open_spans)) result.open_spans = edges(sanitizeOpenSpans(space.open_spans));
  if (Array.isArray(space.walls)) result.walls = scaleWalls(space, factor);
  if (Array.isArray(space.openings)) result.openings = space.openings.map((item: RecordObject) =>
    scaleFields(item, factor, ['x', 'y', 'length']));
  if (Array.isArray(space.wall_columns)) result.wall_columns = space.wall_columns.map((item: RecordObject) => ({
    ...item, center: point(item.center),
  }));
  if (Array.isArray(space.roof_windows)) result.roof_windows = space.roof_windows.map((item: RecordObject) =>
    scaleFields(item, factor, ['x', 'y', 'width', 'height']));
  if (Array.isArray(space.decor)) result.decor = space.decor.map((item: RecordObject) => scaleDecor(item, factor));
  if (Array.isArray(space.stairs)) result.stairs = space.stairs.map((item: RecordObject) =>
    scaleFields(item, factor, ['x', 'y', 'width', 'length', 'radius']));
  for (const field of ['led_strips', 'room_drafts']) {
    if (Array.isArray(space[field])) result[field] = points(space[field], 'points');
  }
  result.view_box = point(Array.isArray(space.view_box) && space.view_box.length === 4 && space.view_box.every(finite)
    && space.view_box[2] > 1e-6 && space.view_box[3] > 1e-6 ? space.view_box : [0, 0, 1, 1]);
  scaleBackdrop(space, result, factor);
  if (space.plan_graph && factor !== 1) {
    const multiplier = parseDecimal(factor);
    result.plan_graph = { ...space.plan_graph, nodes: space.plan_graph.nodes.map((node: { id: string; p: unknown }) => {
      const [x, y] = decodePoint(node.p);
      return { ...node, p: encodePoint([mul(x, multiplier), mul(y, multiplier)]) };
    }) };
    return graphViewSpace(result);
  }
  return result;
}

function markerProjection(marker: RecordObject, factors: ReadonlyMap<string, number>): RecordObject {
  const own = factors.get(marker.space) ?? 1;
  const matrix = (values: unknown, factor: number) => Array.isArray(values) && values.every(finite)
    ? values.map(value => value * factor) : values;
  const vacuum = marker.vacuum;
  const radar = marker.radar;
  let result = marker;
  if (vacuum && (own !== 1 || Array.isArray(vacuum.map_routes))) {
    result = { ...result, vacuum: { ...vacuum } };
    if (vacuum.calibration && own !== 1)
      result.vacuum.calibration = Object.fromEntries(Object.entries(vacuum.calibration)
        .map(([id, value]) => [id, matrix(value, own)]));
    if (Array.isArray(vacuum.map_routes))
      result.vacuum.map_routes = vacuum.map_routes.map((route: RecordObject) => {
        const factor = factors.get(route.space);
        return factor !== undefined && factor !== 1 && route.calibration != null
          ? { ...route, calibration: matrix(route.calibration, factor) } : route;
      });
  }
  if (radar?.version === 1 && radar.calibration && radar.mount && own !== 1) {
    const refs = radar.calibration.refs;
    result = { ...result, radar: {
      ...radar, mount: scaleFields(radar.mount, own, ['x', 'y']),
      calibration: { ...radar.calibration, cell_cm: 1, ...(Array.isArray(refs) ? {
        refs: refs.map((ref: RecordObject) => ref?.plan
          ? { ...ref, plan: scaleFields(ref.plan, own, ['x', 'y']) } : ref),
      } : {}) },
    } };
  }
  return result;
}

/** Server-authored radar frames retain the producing floor's source units. */
export function projectRadarViewFrames(config: ServerConfig | null, floor: string, frames: RadarLiveFrame[]): RadarLiveFrame[] {
  if (!frames.length) return frames;
  const factor = sourceFactor(config?.spaces.find(space => space?.id === floor));
  if (factor === undefined) return [];
  if (factor === 1) return frames;
  const point = ([x, y]: readonly [number, number]) => [x * factor, y * factor] as const;
  return frames.map(frame => ({
    ...frame,
    targets: frame.targets.map(target => ({ ...target, x: target.x * factor, y: target.y * factor })),
    ranges: frame.ranges.map(range => ({ ...range,
      x: range.x * factor, y: range.y * factor, radius: range.radius * factor,
      segments: range.segments?.map(segment => segment.map(point)),
    })),
    zones: frame.zones.map(zone => ({ ...zone, polygon: zone.polygon?.map(point) })),
  }));
}

export interface ViewPlanPair<C, L> {
  readonly config: C;
  readonly layout: L;
}

/** A floor of unknown version cannot enter a current scene. Discard its
 * positions as well, and do not infer a scale for an ambiguous owner. A
 * position of a deleted floor (#1995) follows the server's rule in
 * `core/historical/scale_migration.py`: the marker or room on a remaining
 * floor gives the scale, and without one the position is not carried over. */
export function projectViewPlanPair<C extends ServerConfig | null, L extends Layout>(
  config: C, layout: L,
): ViewPlanPair<C, L> {
  return projectViewCoordinates(projectViewConfigScalars(config, sourceFactor), layout);
}

function projectViewCoordinates<C extends ServerConfig | null, L extends Layout>(
  config: C, layout: L,
): ViewPlanPair<C, L> {
  if (!config || !Array.isArray(config.spaces)) return { config, layout };
  if (config.spaces.every(space => sourceFactor(space) === 1 && space.coordinate_version === 1))
    return { config, layout };
  const present = new Set(config.spaces.map(space => space?.id));
  const factors = new Map<string, number>();
  const owners = new Map<string, Set<string>>();
  const owned = (key: string, id: string) => {
    const spaces = owners.get(key) ?? new Set<string>();
    spaces.add(id); owners.set(key, spaces);
  };
  const spaces = config.spaces.flatMap(space => {
    const factor = sourceFactor(space);
    if (factor === undefined) return [];
    try {
      const current = viewSpace(space, factor);
      factors.set(space.id, factor);
      for (const room of current.rooms || []) if (room.id) owned('rl_' + room.id, space.id);
      return [current];
    } catch { return []; }
  });
  const markers = (config.markers || []).map(marker => {
    if (typeof marker.space === 'string' && present.has(marker.space)) owned(marker.id, marker.space);
    return markerProjection(marker, factors);
  });
  const projectedLayout = Object.fromEntries(Object.entries(layout).flatMap(([key, position]) => {
    if (!position || typeof position !== 'object') return [];
    const candidates = present.has(position.s) ? [position.s]
      : [...(owners.get(key) || (position.s ? [] : factors.keys()))];
    const scales = new Set(candidates.map(id => factors.get(id)));
    const factor = scales.size === 1 ? [...scales][0] : undefined;
    if (factor === undefined) return [];
    if (factor === 1) return [[key, position]];
    const moved = scaleFields(position, factor, ['x', 'y']);
    const basis = position.contact_basis;
    if (basis?.at && Array.isArray(basis.box)) moved.contact_basis = {
      ...scaleFields(basis, factor, ['diameter']), at: scaleFields(basis.at, factor, ['x', 'y']),
      box: basis.box.map((coordinate: number) => coordinate * factor),
    };
    return [[key, moved]];
  }));
  return {
    config: { ...config, spaces, markers } as unknown as C,
    layout: projectedLayout as L,
  };
}

/** Rendering calls share the output for one immutable source pair. */
export class ViewPlanProjection {
  private config?: ServerConfig | null;
  private layout?: Layout;
  private epoch: number | undefined;
  private scalarConfig: ServerConfig | null = null;
  private pair?: ViewPlanPair<ServerConfig | null, Layout>;

  read<C extends ServerConfig | null, L extends Layout>(config: C, layout: L, epoch?: number): ViewPlanPair<C, L> {
    if (!this.pair || this.config !== config || this.layout !== layout || this.epoch !== epoch) {
      if (!this.pair || this.config !== config || this.epoch !== epoch)
        this.scalarConfig = projectViewConfigScalars(config, sourceFactor);
      this.config = config; this.layout = layout; this.epoch = epoch;
      this.pair = projectViewCoordinates(this.scalarConfig, layout);
    }
    return this.pair as ViewPlanPair<C, L>;
  }
}
