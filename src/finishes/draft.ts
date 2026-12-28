import { jsonValueEqual } from '../json-value-equal';
import { edgeKey, projectGraphSpace, type EdgeRef, type PlanGraph } from '../plan-graph';
import type { OpeningPart, SurfaceFinish, WallFace } from '../surface-finish';
import type { OpeningCfg, RoomCfg, WallColumnCfg } from '../types';
import { finishOf, withFinish } from '../wall-finish-binding';

export type FinishAddress =
  | { kind: 'floor'; id: string }
  | { kind: 'column'; id: string }
  | { kind: 'wall'; edge: EdgeRef; face: WallFace }
  | { kind: 'opening'; id: string; part: OpeningPart };

interface FinishSpace {
  plan_graph?: PlanGraph;
  rooms: RoomCfg[];
  wall_columns?: WallColumnCfg[];
  openings?: OpeningCfg[];
}

export interface FinishChange {
  address: FinishAddress;
  before?: SurfaceFinish;
  after?: SurfaceFinish;
}

const keyOf = (address: FinishAddress): string => address.kind === 'wall'
  ? JSON.stringify([address.kind, edgeKey(address.edge), address.face])
  : JSON.stringify([address.kind, address.id, address.kind === 'opening' ? address.part : '']);

export function findFinish(space: FinishSpace, address: FinishAddress): SurfaceFinish | undefined {
  switch (address.kind) {
    case 'floor':
      return space.rooms.find(room => room.id === address.id)?.finish?.floor;
    case 'column':
      return space.wall_columns?.find(column => column.id === address.id)?.finish;
    case 'opening':
      return space.openings?.find(opening => opening.id === address.id)?.finish?.[address.part];
    case 'wall': {
      const wall = space.plan_graph?.edges.find(edge => edgeKey(edge) === edgeKey(address.edge));
      return finishOf(wall?.props)[address.face];
    }
  }
}

function optionalFinish<T extends { finish?: unknown }>(record: T, finish: T['finish']): T {
  if (finish && Object.keys(finish).length) return { ...record, finish };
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
    const value = direction === 'apply' ? after : before;
    if (!jsonValueEqual(findFinish(space, address) ?? null, expected ?? null)) throw new Error('stale-surface-finish');
    switch (address.kind) {
      case 'floor':
        if (!result.rooms.some(room => room.id === address.id)) throw new Error('missing-surface');
        result = { ...result, rooms: result.rooms.map(room => room.id === address.id
          ? optionalFinish(room, value ? { floor: value } : undefined) : room) };
        break;
      case 'column':
        if (!result.wall_columns?.some(column => column.id === address.id)) throw new Error('missing-surface');
        result = { ...result, wall_columns: result.wall_columns.map(column => column.id === address.id
          ? optionalFinish(column, value) : column) };
        break;
      case 'opening': {
        if (!result.openings?.some(opening => opening.id === address.id)) throw new Error('missing-surface');
        result = { ...result, openings: result.openings.map(opening => {
          if (opening.id !== address.id) return opening;
          const finish = { ...opening.finish };
          if (value) finish[address.part] = value;
          else delete finish[address.part];
          return optionalFinish(opening, finish);
        }) };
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

  set(address: FinishAddress, value?: SurfaceFinish): void {
    const key = keyOf(address);
    const before = findFinish(this.baseline, address);
    if (jsonValueEqual(before ?? null, value ?? null)) this.changes.delete(key);
    else this.changes.set(key, { address, before, after: value });
  }

  get(address: FinishAddress): SurfaceFinish | undefined {
    const entry = this.changes.get(keyOf(address));
    return entry ? entry.after : findFinish(this.baseline, address);
  }

  edits(expand?: (address: FinishAddress) => readonly FinishAddress[]): FinishChange[] {
    const output = new Map(this.changes);
    if (expand) {
      for (const { address, after } of this.changes.values()) {
        for (const peer of expand(address)) {
          const key = keyOf(peer), before = findFinish(this.baseline, peer);
          if (!output.has(key) && !jsonValueEqual(before ?? null, after ?? null))
            output.set(key, { address: peer, before, after });
        }
      }
    }
    return [...output.values()];
  }
}
