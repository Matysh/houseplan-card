import type { ServerConfig } from './types';
import { structuralWallNodes, type NodeMoveSpace, type WallNode } from './wall-node-move';
import { commitWallSegmentModel, WallSegmentModelError } from './wall-segment-model';

export interface WallNodeTopology { source: NodeMoveSpace; nodes: WallNode[] }

/** One canonical detached read projection, shared by native and worker paths.
 * Legacy-invalid data never becomes a set of editable handles. */
export function prepareWallNodeTopology(
  modelVersion: ServerConfig['model_version'], raw: NodeMoveSpace,
): WallNodeTopology | null {
  let source: NodeMoveSpace;
  try {
    source = commitWallSegmentModel({ model_version: modelVersion, spaces: [raw] }).config.spaces[0];
  } catch (error) {
    if (!(error instanceof WallSegmentModelError)) throw error;
    return null;
  }
  return { source, nodes: structuralWallNodes(source) };
}
