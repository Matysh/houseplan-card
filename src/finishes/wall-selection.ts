import { cross, dot, pointSub } from '../plan-exact';
import { edgeKey, graphIndex, type EdgeRef, type GraphEdge, type PlanGraph } from '../plan-graph';
import { faceRooms } from '../wall-finish-binding';

export type WallSide = 'left' | 'right';
export interface WallSideTarget { edge: EdgeRef; side: WallSide }

const opposite = (side: WallSide): WallSide => side === 'left' ? 'right' : 'left';

/** A continuous face is a straight, same-thickness run with one owner on the selected side. */
export function straightWall(graph: PlanGraph, selected: WallSideTarget): WallSideTarget[] {
  const index = graphIndex(graph);
  const edge = index.edges.get(edgeKey(selected.edge));
  if (!edge) return [];
  const rooms = faceRooms(graph);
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
