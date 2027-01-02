import { jsonValueEqual } from '../json-value-equal';
import { edgeKey, projectGraphSpace, type EdgeRef, type PlanGraph } from '../plan-graph';
import { columnFinishOf, type OpeningPart, type SurfaceFinish, type WallFace } from '../surface-finish';
import type { OpeningCfg, RoomCfg, WallColumnCfg } from '../types';
import { finishOf, withFinish } from '../wall-finish-binding';
import type { DecorShape } from '../editors/decor/types';
import type { Stair } from '../stairs';
import { paintObjectColor, savedObjectColor, type PaintObjectCollection } from './object-color';

export type FinishAddress =
  | { kind: 'wallCut'; id: 'all' }
  | { kind: 'floor'; id: string }
  | { kind: 'column'; id: string }
  | { kind: 'wall'; edge: EdgeRef; face: WallFace }
  | { kind: 'opening'; id: string; part: OpeningPart }
  | { kind: 'openingTint'; id: string }
  | { kind: 'object'; id: string; collection: PaintObjectCollection; part: string };

export interface FinishSpace {
  wall_cut_finish?: SurfaceFinish;
  finish_appearance_version?: 1;
  plan_graph?: PlanGraph;
  rooms: RoomCfg[];
  wall_columns?: WallColumnCfg[];
  openings?: OpeningCfg[];
  stairs?: Stair[];
  decor?: DecorShape[];
}

export interface FinishChange {
  address: FinishAddress;
  before?: SurfaceFinish | string;
  after?: SurfaceFinish;
}

const keyOf = (address: FinishAddress): string => address.kind === 'wall'
  ? JSON.stringify([address.kind, edgeKey(address.edge), address.face])
  : address.kind === 'object' ? JSON.stringify([address.kind, address.id, address.collection, address.part])
  : JSON.stringify([address.kind, address.id, address.kind === 'opening' ? address.part : '']);

export function findFinish(space: FinishSpace, address: FinishAddress): SurfaceFinish | string | undefined {
  switch (address.kind) {
    case 'wallCut': return space.wall_cut_finish;
    case 'floor':
      return space.rooms.find(room => room.id === address.id)?.finish?.floor;
    case 'column':
      return space.wall_columns?.find(column => column.id === address.id)?.finish;
    case 'opening': {
      const opening = space.openings?.find(item => item.id === address.id);
      if (address.part === 'leaf_edge' && opening?.legacy_leaf_edge_3d && !opening.finish?.leaf_edge)
        return JSON.stringify(opening.legacy_leaf_edge_3d);
      return opening?.finish?.[address.part];
    }
    case 'openingTint':
      return JSON.stringify(space.openings?.find(item => item.id === address.id)?.legacy_tint_3d);
    case 'object': {
      const row = address.collection === 'stairs' ? space.stairs?.find(item => item.id === address.id)
        : decorPaintable(space.decor?.find(item => item.id === address.id));
      return savedObjectColor(row, address.part);
    }
    case 'wall': {
      const wall = space.plan_graph?.edges.find(edge => edgeKey(edge) === edgeKey(address.edge));
      return finishOf(wall?.props)[address.face];
    }
  }
}

function decorPaintable(shape: DecorShape | undefined) {
  return shape?.kind === 'furniture' || shape?.kind === 'model3d' ? shape : undefined;
}

function optionalFinish<T extends { finish?: unknown }>(record: T, finish: T['finish']): T {
  if (typeof finish === 'string' || (finish && Object.keys(finish).length)) return { ...record, finish };
  const clean = { ...record };
  delete clean.finish;
  return clean;
}

export function updateFinishes<T extends FinishSpace>(space: T, changes: readonly FinishChange[],
  direction: 'apply' | 'undo' = 'apply'): T {
  let result = space;
  let graph = space.plan_graph;
  for (const { address, before, after } of changes) {
    const expected = direction === 'apply' ? before : after;
    const stored = direction === 'apply' ? after : before;
    const value = columnFinishOf(stored);
    if (!jsonValueEqual(findFinish(space, address) ?? null, expected ?? null)) throw new Error('stale-surface-finish');
    switch (address.kind) {
      case 'wallCut':
        result = { ...result };
        if (value) result.wall_cut_finish = value;
        else delete result.wall_cut_finish;
        break;
      case 'floor':
        if (!result.rooms.some(room => room.id === address.id)) throw new Error('missing-surface');
        result = { ...result, rooms: result.rooms.map(room => room.id === address.id
          ? optionalFinish(room, value ? { floor: value } : undefined) : room) };
        break;
      case 'column':
        if (!result.wall_columns?.some(column => column.id === address.id)) throw new Error('missing-surface');
        result = { ...result, wall_columns: result.wall_columns.map(column => column.id === address.id
          ? optionalFinish(column, stored) : column) };
        break;
      case 'openingTint': {
        if (!result.openings?.some(opening => opening.id === address.id)) throw new Error('missing-surface');
        result = { ...result, openings: result.openings.map(opening => {
          if (opening.id !== address.id) return opening;
          const { legacy_tint_3d: _legacy, ...clean } = opening;
          return typeof stored === 'string' ? { ...clean, legacy_tint_3d: JSON.parse(stored) } : clean;
        }) };
        break;
      }
      case 'opening': {
        if (!result.openings?.some(opening => opening.id === address.id)) throw new Error('missing-surface');
        result = { ...result, openings: result.openings.map(opening => {
          if (opening.id !== address.id) return opening;
          const finish = { ...opening.finish };
          if (value) finish[address.part] = value;
          else delete finish[address.part];
          const clean = optionalFinish(opening, finish);
          if (address.part !== 'leaf_edge') return clean;
          const { legacy_leaf_edge_3d: _legacy, ...edge } = clean;
          return typeof stored === 'string' ? { ...edge, legacy_leaf_edge_3d: JSON.parse(stored) } : edge;
        }) };
        break;
      }
      case 'object': {
        const { collection, id, part } = address;
        if (collection === 'stairs') {
          if (!result.stairs?.some(stair => stair.id === id)) throw new Error('missing-surface');
          result = { ...result, stairs: result.stairs.map(stair => stair.id === id
            ? paintObjectColor(stair, collection, part, value) : stair) };
        } else {
          if (!decorPaintable(result.decor?.find(shape => shape.id === id))) throw new Error('missing-surface');
          result = { ...result, decor: result.decor!.map(shape => {
            const item = shape.id === id && decorPaintable(shape);
            return item ? paintObjectColor(item, collection, part, value) : shape;
          }) };
        }
        break;
      }
      case 'wall': {
        const key = edgeKey(address.edge);
        if (!graph?.edges.some(edge => edgeKey(edge) === key)) throw new Error('missing-surface');
        graph = { ...graph, edges: graph.edges.map(edge => {
          if (edgeKey(edge) !== key) return edge;
          const props = withFinish(edge.props, { ...finishOf(edge.props), [address.face]: value });
          const next = { ...edge };
          if (props) next.props = props;
          else delete next.props;
          return next;
        }) };
        break;
      }
    }
  }
  return graph && graph !== space.plan_graph ? projectGraphSpace(result, graph).space as T : result;
}

/** One draft can alter several parts and expand each change to its chosen peers. */
export class SurfaceFinishDraft {
  private readonly changes = new Map<string, FinishChange>();

  constructor(readonly baseline: FinishSpace) {}

  get dirty(): boolean { return this.changes.size > 0; }

  set(address: FinishAddress, value?: SurfaceFinish, includeRelated = false): void {
    const key = keyOf(address);
    const before = findFinish(this.baseline, address);
    if (!includeRelated && jsonValueEqual(columnFinishOf(before) ?? null, value ?? null)) this.changes.delete(key);
    else this.changes.set(key, { address, before, after: value });
  }

  get(address: FinishAddress): SurfaceFinish | undefined {
    const entry = this.changes.get(keyOf(address));
    return entry ? entry.after : columnFinishOf(findFinish(this.baseline, address));
  }

  edits(expand?: (address: FinishAddress) => readonly FinishAddress[],
    valueFor: (address: FinishAddress, after?: SurfaceFinish) => SurfaceFinish | undefined = (_address, after) => after): FinishChange[] {
    const output = new Map<string, FinishChange>();
    const add = (address: FinishAddress, before: FinishChange['before'], proposed?: SurfaceFinish) => {
      const after = valueFor(address, proposed);
      const key = keyOf(address);
      if (!output.has(key) && !jsonValueEqual(before ?? null, after ?? null))
        output.set(key, { address, before, after });
    };
    for (const { address, before, after } of this.changes.values()) add(address, before, after);
    if (expand) for (const { address, after } of this.changes.values()) {
      for (const peer of expand(address)) add(peer, findFinish(this.baseline, peer), after);
    }
    return [...output.values()];
  }
}
