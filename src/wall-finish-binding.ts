/** #1779. Finish belongs to a named graph edge and to its
 * physical face relative to from -> to. No coordinates or room IDs are stored. */
import { jsonValueEqual } from './json-value-equal';
import { decodePoint, toNumber } from './plan-exact';
import type { GraphEdge, PlanGraph } from './plan-graph';
import type { WallFinish } from './surface-finish';

type Side = 'left' | 'right';
type Props = Record<string, unknown> | undefined;
// Per-edge top finishes are archives for downgrade and do not constrain geometry.
const LONG = ['left', 'right'] as const;
const compact = (finish: WallFinish): WallFinish | undefined => {
  const entries = Object.entries(finish).filter(([, value]) => value !== undefined);
  return entries.length ? Object.fromEntries(entries) : undefined;
};
export const finishOf = (props: Props): WallFinish => (props?.finish as WallFinish | undefined) || {};
export function withFinish(props: Props, finish: WallFinish): Props {
  const { finish: _old, ...rest } = props || {}, next = compact(finish);
  const result = next ? { ...rest, finish: next } : rest;
  return Object.keys(result).length ? result : undefined;
}
export const flipFinish = ({ left, right, top, start, end }: WallFinish): WallFinish =>
  compact({ left: right, right: left, top, start: end, end: start }) || {};
export const oriented = (props: Props, reverse: boolean): WallFinish =>
  reverse ? flipFinish(finishOf(props)) : finishOf(props);
const setProps = (edge: GraphEdge, props: Props): void => { if (props) edge.props = props; else delete edge.props; };

/** Two sections continue through one node with the same look on every long face.
 * Butt faces hidden at the seam are irrelevant. */
export function samePropsThrough(a: GraphEdge, b: GraphEdge, node: string): boolean {
  if (!jsonValueEqual(withFinish(a.props, {}) || null, withFinish(b.props, {}) || null)) return false;
  const reverse = (a.from === node) === (b.from === node);
  const fa = finishOf(a.props), fb = oriented(b.props, reverse);
  return LONG.every(face => jsonValueEqual(fa[face] ?? null, fb[face] ?? null));
}
/** collapse-node: retained edge keeps its long faces, the far butt face is adopted. */
export function collapseFinish(keep: GraphEdge, remove: GraphEdge, node: string, source: 'retained' | 'removed' = 'retained'): void {
  const reverse = (keep.from === node) === (remove.from === node);
  const other = oriented(remove.props, reverse), own = { ...finishOf(keep.props) };
  if (source === 'removed') for (const face of LONG) own[face] = other[face];
  if (keep.from === node) own.start = other.start; else own.end = other.end;
  setProps(keep, withFinish(keep.props, own));
}
/** insert-on-edge: the new seam exposes no butt face. */
export function splitFinish(first: GraphEdge, second: GraphEdge): void {
  setProps(first, withFinish(first.props, { ...finishOf(first.props), end: undefined }));
  setProps(second, withFinish(second.props, { ...finishOf(second.props), start: undefined }));
}
/** convert-edge onto an existing wall. An assigned face wins over inheritance;
 * two different assignments are reported, never overwritten silently. */
export function mergeFinish(target: Props, source: Props, reverse: boolean): { finish: WallFinish; conflicts: string[] } {
  const a = finishOf(target), b = oriented(source, reverse), finish: WallFinish = { ...a }, conflicts: string[] = [];
  for (const face of ['left', 'right', 'start', 'end'] as const) {
    if (b[face] === undefined) continue;
    if (a[face] === undefined) finish[face] = b[face];
    else if (!jsonValueEqual(a[face], b[face])) conflicts.push(face);
  }
  return { finish, conflicts };
}

/** Which room each long face looks into. Absent means outside / no room.
 * Derived, never saved. */
export function faceRooms(graph: PlanGraph): Map<string, { left?: string; right?: string }> {
  const points = new Map(graph.nodes.map(n => [n.id, decodePoint(n.p).map(toNumber)]));
  const edges = new Map(graph.edges.map(e => [e.kind + ':' + e.id, e]));
  const result = new Map<string, { left?: string; right?: string }>(graph.edges.map(e => [e.kind + ':' + e.id, {}]));
  for (const room of graph.rooms) {
    let area = 0;
    for (const ref of room.edges) {
      const e = edges.get(ref.kind + ':' + ref.id)!;
      const a = points.get(ref.reverse ? e.to : e.from)!, b = points.get(ref.reverse ? e.from : e.to)!;
      area += a[0] * b[1] - a[1] * b[0];
    }
    for (const ref of room.edges) {
      const side: Side = (area > 0) !== ref.reverse ? 'right' : 'left';
      result.get(ref.kind + ':' + ref.id)![side] = room.room;
    }
  }
  return result;
}
/** Resize can turn one shared wall into two. Each copy keeps the face of the
 * room it followed; the copied finish of the room that left is dropped. If no
 * other piece carries that room's face, the physical finish stays. */
export function settleClonedFaces(before: PlanGraph, after: PlanGraph,
  descendants: Readonly<Record<string, readonly string[]>>): PlanGraph {
  const old = faceRooms(before), now = faceRooms(after);
  const result: PlanGraph = JSON.parse(JSON.stringify(after));
  const edges = new Map(result.edges.map(e => [e.kind + ':' + e.id, e]));
  let changed = false;
  for (const source of before.edges) {
    const key = source.kind + ':' + source.id, pieces = descendants[key] || [];
    if (pieces.length < 2 || !source.props?.finish) continue;
    for (const side of ['left', 'right'] as const) {
      const room = old.get(key)![side];
      if (!room || !pieces.some(p => now.get(p)?.[side] === room)) continue;
      for (const piece of pieces) {
        const edge = edges.get(piece);
        // Only a verbatim clone is judged here; a neighbour that absorbed the
        // vanished part keeps its own finish.
        if (!edge || now.get(piece)?.[side] === room
          || !jsonValueEqual(finishOf(edge.props)[side] ?? null, finishOf(source.props)[side] ?? null)) continue;
        if (finishOf(edge.props)[side] === undefined) continue;
        setProps(edge, withFinish(edge.props, { ...finishOf(edge.props), [side]: undefined }));
        changed = true;
      }
    }
  }
  return changed ? result : after;
}
