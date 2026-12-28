import { pointInPolygon, roomPoly } from '../logic';
import { edgeKey, type EdgeRef, type PlanGraph } from '../plan-graph';
import type { OpeningPart, WallFace } from '../surface-finish';
import type { OpeningCfg, SpaceModel } from '../types';
import { faceRooms } from '../wall-finish-binding';
import type { FinishRole } from './catalog';
import type { FinishAddress } from './draft';
import type { PaintSection, PaintTarget } from './editor';
import type { PropertiesString } from '../editors/properties/strings';
import type { ModelFinish } from '../model-finishes';
import type { PaintObjectCollection } from './object-color';
import type { SurfaceSelection } from './picking';
import { straightWall, type WallSide } from './wall-selection';

const sides = ['left', 'right'] as const;

function roomSides(graph: PlanGraph, space: SpaceModel, unit: number) {
  const rooms = faceRooms(graph);
  for (const partition of space.partitions) {
    const [x, y] = partition.a, [u, v] = partition.b;
    const length = Math.hypot(u - x, v - y);
    if (!length) continue;
    const reach = (partition.cm / 2 + .1) * unit / length;
    const info = rooms.get(edgeKey({ kind: 'partition', id: partition.id }));
    if (!info) continue;
    for (const [side, sign] of [['left', 1], ['right', -1]] as const) {
      const probe = [(x + u) / 2 + (v - y) * reach * sign, (y + v) / 2 + (x - u) * reach * sign];
      info[side] = space.rooms.find(room => {
        const polygon = roomPoly(room);
        return polygon && pointInPolygon(probe, polygon);
      })?.id;
    }
  }
  return rooms;
}

const wallAddress = (edge: EdgeRef, face: WallFace): FinishAddress => ({ kind: 'wall', edge: { kind: edge.kind, id: edge.id }, face });

export function paintTarget(space: SpaceModel, openings: readonly OpeningCfg[], selection: SurfaceSelection, unit: number): PaintTarget {
  const graph = space.plan_graph;
  const section = (address: FinishAddress, role: FinishRole, label?: OpeningPart): PaintSection => ({ address, role, label, same: [] });
  if (selection.kind === 'floor') return { selection, title: space.rooms.find(room => room.id === selection.id)?.name,
    sections: [section(selection, 'floor')] };
  if (selection.kind === 'column') return { selection, sections: [section(selection, 'column')] };
  if (selection.kind === 'object' || !graph) return { selection, sections: [] };
  const rooms = roomSides(graph, space, unit);
  if (selection.kind === 'wall') {
    const { face, edge } = selection;
    if (face === 'start' || face === 'end') return { selection, sections: [section(wallAddress(edge, face), 'end')] };
    const side = face === 'top' ? 'left' : face;
    const owner = rooms.get(edgeKey(edge))?.[side];
    const same = straightWall(graph, { edge, side }, rooms).slice(1)
      .map(row => wallAddress(row.edge, face === 'top' ? 'top' : row.side));
    const grouped = face !== 'top' && (owner || edge.kind === 'wall');
    const group = grouped ? graph.edges.flatMap(peer => peer.cm <= 0 || !owner && peer.kind !== 'wall' ? []
      : sides.filter(direction => rooms.get(edgeKey(peer))?.[direction] === owner &&
        (owner || sides.some(other => rooms.get(edgeKey(peer))?.[other] !== undefined)))
        .map(direction => wallAddress(peer, direction))) : undefined;
    return { selection, sections: [{ address: wallAddress(edge, face), role: face === 'top' ? 'top' : 'wall', same, group }],
      groupLabel: grouped ? owner ? 'wholeRoom' : 'facade' : undefined };
  }
  const picked = openings.find(opening => opening.id === selection.id);
  if (!picked) return { selection, sections: [] };
  const leaf = picked.type === 'door' || picked.type === 'gate' || picked.type === 'window'
    && !!(picked.opening_features && 'leaves' in picked.opening_features && picked.opening_features.leaves.some(item => item.door));
  const parts: OpeningPart[] = picked.type === 'passage' ? ['reveal']
    : picked.type === 'window' ? ['frame', 'reveal', 'sill', ...(leaf ? ['leaf_a', 'leaf_b'] as const : [])]
      : ['leaf_a', 'leaf_b', 'frame', 'reveal'];
  const side: WallSide = selection.side === 'leaf_b' ? 'right' : 'left';
  const hosts = (opening: OpeningCfg) => opening.host && rooms.get(edgeKey(opening.host));
  const owner = hosts(picked)?.[side];
  const peers = openings.filter(peer => peer.id !== picked.id && peer.type === picked.type &&
    (owner ? sides.some(other => hosts(peer)?.[other] === owner)
      : peer.host?.kind === 'wall' && sides.some(other => hosts(peer)?.[other] === undefined)));
  return { selection, groupLabel: peers.length ? 'matchingOpenings' : undefined, sections: parts.map(part => {
    const common = part !== 'leaf_a' && part !== 'leaf_b';
    const group = common || part === selection.side ? peers.map(peer => {
      const peerSide = owner ? (hosts(peer)?.left === owner ? 'leaf_a' : 'leaf_b')
        : hosts(peer)?.left === undefined ? 'leaf_a' : 'leaf_b';
      return { kind: 'opening', id: peer.id, part: common ? part : peerSide } as const;
    }) : undefined;
    return { ...section({ kind: 'opening', id: picked.id, part }, common ? part : 'leaf', part), group };
  }) };
}

export function paintObjectTarget(selection: Extract<SurfaceSelection, { kind: 'object' }>, collection: PaintObjectCollection,
  id: string, slots: readonly ModelFinish[], title?: string): PaintTarget {
  return { selection, title, sections: slots.map(slot => ({
    address: { kind: 'object', id, collection, part: slot.key }, role: 'leaf', same: [],
    colorOnly: { label: ('finish_' + slot.key.split('.')[1]) as PropertiesString, original: slot.color },
  })) };
}
