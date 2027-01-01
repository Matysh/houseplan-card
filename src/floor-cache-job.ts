/** Data-only computation protocol. The worker never receives a host, HA
 * object, credential, service or DOM reference. */
import type { FloorGeometryInput, FloorGeometryFrame } from './floor-geometry-frame';
import type { GeometryWire } from './floor-cache-codec';
import type { LightBarrierRevision } from './glow-scene';
import type { CachePayload } from './floor-cache-store';
import type { ServerConfig } from './types';
import type { NodeMoveSpace } from './wall-node-move';
import type { WallNodeTopology } from './wall-node-topology';
import { sha256 } from './sha256';
export const cacheTextChecksum = (text: string): string => Array.from(sha256(text), byte => byte.toString(16).padStart(2, '0')).join('');
export type FloorJob = { kind: 'geometry'; input: FloorGeometryInput; disk?: CachePayload | null; memory?: GeometryWire;
  light?: LightBarrierRevision } | { kind: 'area'; raw: FloorGeometryInput['raw'] }
  | { kind: 'light'; input: FloorGeometryInput; memory: GeometryWire; light: LightBarrierRevision;
      overpass?: { heights: ReadonlyMap<string, number>; cut: number; axes: number[][] } }
  | { kind: 'wall-node-topology'; modelVersion: ServerConfig['model_version']; raw: NodeMoveSpace };
export interface FloorJobResult {
  producer?: { owner: 'main' | 'worker'; counts: Record<string, number> };
  wire?: GeometryWire; payload?: CachePayload; light?: GeometryWire; area?: number | null;
  wallNodeTopology?: WallNodeTopology | null;
  hit?: boolean; work?: FloorGeometryFrame['work']; ms: number;
}
