import type { DevicePlacement } from './device-position-history';
import type { SpacingMagnet } from './device-spacing';
import type { DeviceContactMagnet } from './device-contact-snap';
import type { OpeningDimension } from './opening-dimensions';
import type { OpeningPlacementCore } from './opening-placement';
import type { OpeningFaceOffset } from './opening-symbol-placement';
import type { ResolvedPartitionOpening, PartitionOpeningOrphanReason } from './partition-openings';
import type { OpeningCfg } from './types';
import type { SpaceGeometryState } from './geometry-history-state';

/** One captured opening; preview never belongs to the saved floor record. */
export interface OpeningDragState {
  id: string; moved: boolean; sx: number; sy: number; dirty: boolean;
  before: SpaceGeometryState | null; pid: number; spaceId: string; epoch: number;
  source: OpeningCfg; preview: OpeningCfg | null;
  /** Physical Properties reference captured before the first move, also for a direct drag. */
  dimensionReference?: OpeningDimension | null;
}

/** Opening rulers shared by the card shell and lazy editor runtime. */
export interface OpMeasure {
  labels: Array<{ x: number; y: number; text: string; dimension?: OpeningDimension }>;
  guide: { x: number; y: number; angle: number } | null;
}

export type OpeningPlacementCandidate = Omit<OpeningPlacementCore, 'measure'> & {
  face: OpeningFaceOffset;
  swingDepth?: number;
  measure: OpMeasure;
};

export type RenderOpening = OpeningCfg & {
  rx: number; ry: number; rlen: number;
  partitionHost?: ResolvedPartitionOpening;
  orphanReason?: PartitionOpeningOrphanReason | 'missing-wall';
};

export interface RoomMergeDialog {
  aId: string;
  bId: string;
  poly: number[][];
  pick: 'a' | 'b';
  geometryFingerprint: string;
  removedOpenings: Pick<OpeningCfg, 'id' | 'type' | 'length'>[];
}

export interface DeviceDragState {
  id: string;
  spaceId: string;
  displayName: string;
  pointerId: number;
  source: Element | null;
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  moved: boolean;
  before: DevicePlacement | null;
  start: DevicePlacement;
  /** #873: the equal-spacing magnet lives and dies with the gesture. */
  spacing: SpacingMagnet<DevicePlacement> | null;
  contact: DeviceContactMagnet | null;
  contactMembers?: readonly string[];
  lastPointer?: { clientX: number; clientY: number; altKey: boolean };
}
