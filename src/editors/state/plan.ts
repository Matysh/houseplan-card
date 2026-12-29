import type { WallGraphFace, WallFaceGraph } from '../../wall-face-graph';
import type { WallFaceRepairProposal } from '../../wall-face-repair';
import type { RoomCfg, OpeningCfg } from '../../types';
import type { MarkupTool } from '../../card-runtime';
import type { SpaceGeometryState } from '../../geometry-history-state';
import type { WallInterval } from '../../wall-thickness';
import type { OpeningDimensionContext } from '../../opening-dimensions';
import type { PlanSnapGeometry, PlanSnapCandidate, PlanSnapEndpoint, HiddenWallDiagnosticGeometry } from '../../plan-snap-overlay';
import type { JunctionLimitViolation } from '../../junction-limits';
import type { RoomMergeDialog } from '../../houseplan-editor-runtime';
import type { OpeningPlacementPreset } from '../../opening-placement';
import type { OpeningDragState, OpeningPlacementCandidate, OpMeasure } from '../../interaction-types';
import type { OpeningDialogDraft } from '../../opening-dialog-model';
import type { FillColorEntry } from '../../logic';

/** #313: one Thickness-tool hit — a room interval or independent masonry. */
export type WallThickSource = { kind: 'room' }
  | { kind: 'partition'; id: string };
export type WallFaceCandidate = WallGraphFace & {
  split?: { roomId: string; mainPoly: number[][]; newPoly: number[][] };
  consumeAllActive?: boolean;
  /** Face existed before this click; rejecting it must be a true no-op. */
  existing?: boolean;
  repair?: WallFaceRepairProposal;
};
export type WallFaceDecision = {
  candidate: WallFaceCandidate;
  create: boolean;
  name?: string;
  area?: string | null;
  settings?: RoomCfg['settings'];
};
export type WallFaceBatch = {
  spaceId: string;
  geometryFingerprint: string;
  candidates: WallFaceCandidate[];
  index: number;
  decisions: WallFaceDecision[];
  activePath: number[][];
  activeCms: number[];
  activePartitionIds: string[];
};

/** State of the Plan editor: tools, wall chain, openings and room dialog. */
export class PlanEditorState {
  _tool: MarkupTool = 'draw';
  /** Wall-thickness tool dialog (docs/WALL-THICKNESS.md). */
  _wallDialog: {
    a: number[]; b: number[];
    value: string; roomId: string | null;
    // The Thickness tool serves independent masonry too. `room` keeps
    // the historical shape (walls records + «apply to room»); the other two
    // write partition.cm / draft.segments[i].cm. The switch in
    // `_wallThickApply` applies the same `0..100` contract to every source.
    source: WallThickSource;
    sx: number; sy: number;
  } | null = null;
  /**
   * Draw-toolbar thickness field (session). `null` until Plan is entered —
   * then primed to DRAW_WALL_DEFAULT_CM. Empty string = no thickness on commit.
   */
  _drawWallField: string | null = null;
  /** Session-only identity and persisted partition IDs of the active wall chain. */
  _activeWallChainId: string | null = null;
  _activeWallChainPartitionIds: string[] = [];
  _wallChainRedo: Array<{ id: string; point: number[]; cm: number }> = [];
  _wallChainSegmentCms: number[] = [];
  _closingWallCm: number | null = null;
  /** One-click/two-click physical-object selection in the Plan editor. */
  _physicalSel: {
    kind: 'partition' | 'column'; id: string;
  } | null = null;
  _physicalDialog: {
    kind: 'partition' | 'column'; id: string; cm: string;
    shape?: 'square' | 'circle'; angle?: string; length?: string;
  } | null = null;
  _pendingPhysicalWrites = new Map<string, {
    fingerprint: string; before: SpaceGeometryState;
  }>();
  _partitionDeleteDialog: { id: string; openings: OpeningCfg[] } | null = null;
  _roomDeleteDialog: { roomId: string; name: string } | null = null;
  _openingPlacementIntervalsCache: { key: string; value: WallInterval[] } | null = null;
  _openingDimensionContextCache: {
    key: string;
    value: OpeningDimensionContext;
  } | null = null;
  _planSnapGeometryCache: { key: string; value: PlanSnapGeometry } | null = null;
  _planStructuralGeometryCache: { key: string; value: PlanSnapGeometry } | null = null;
  _planSnapHover: {
    contextKey: string; candidate: PlanSnapCandidate | null; conflicts: PlanSnapEndpoint[];
  } | null = null;
  _hiddenWallDiagnosticCache: {
    key: string; value: HiddenWallDiagnosticGeometry;
  } | null = null;
  _duplicateColumnId: string | null = null;
  _duplicateColumnTimer = 0;
  /** #329 AC7a: the limit the LAST projection broke, or null if it broke none. */
  _rszLimitViolation: JunctionLimitViolation | null = null;
  _path: number[][] = []; // current outline (render units, vertices snapped to the grid)
  _cursorPt: number[] | null = null;
  _mergeSel: string | null = null;
  _mergeDialog: RoomMergeDialog | null = null;
  _splitSel: { roomId: string; pts: number[][] } | null = null; // room being cut + the cut path so far
  // a split is applied only when the new room's dialog is confirmed — cancel leaves the room intact
  _pendingSplit: { roomId: string; mainPoly: number[][]; newPoly: number[][] } | null = null;
  /** Session-only explicit type/width chosen in the Opening sub-panel. */
  _openingPreset: OpeningPlacementPreset | null = null;
  /** Existing orphan whose next valid placement replaces only its host. */
  _openingRebindId: string | null = null;
  _openingPresetRevision = 0;
  /** Last painted hover candidate. Click may reuse it only for the same input epoch. */
  _openingHoverCandidate: OpeningPlacementCandidate | null = null;
  /** Last pointer target rejected only because its independent-wall jamb was too small. */
  _openingJambBlockCm: number | null = null;
  _openingDialog: OpeningDialogDraft | null = null;
  _opDrag: OpeningDragState | null = null;
  // live ruler badges + the "centered on the wall" tick while an opening is dragged
  _opMeasure: OpMeasure | null = null;
  /** Pending #173 face decisions. Config remains untouched until the last one. */
  _wallFaceBatch: WallFaceBatch | null = null;
  _wallRepairDiagnostic: WallFaceRepairProposal | null = null;
  /** Four exact structural entries; never keyed by HA state, hover or theme. */
  _wallFaceGraphCache: Array<{ key: string; value: WallFaceGraph }> = [];
  _areaSel = '';
  _nameSel = '';
  _roomDialog = false;
  _roomEditId: string | null = null; // gear on a room card (edit mode)
  _roomFill: '' | 'none' | 'lqi' | 'light' | 'temp' | 'custom' = ''; // '' = inherit
  /** null = inherit the space custom color; value = explicit room override. */
  _roomCustomFill: FillColorEntry | null = null;
  _roomNameColor: FillColorEntry | null = null;
  _roomTempMin = '';
  _roomTempMax = '';
  _roomTempSrc = ''; // blank inherits; zero is explicit
  _roomHumSrc = '';
  _roomCo2Src = '';
  _roomSunTransparent = false;
  _roomSrcOpen: 'temp' | 'hum' | 'co2' | null = null;
  _roomSrcFilter = '';
  _roomNameScale = 1;
  _roomLabelScale = 1;
  _rlResize: { id: string; space: string; k0: number; cx: number; cy: number; d0: number; labelGesture?: object } | null = null;
}

/** Fields whose change redraws the card. */
export const planReactiveState = [
  '_tool', '_wallDialog', '_drawWallField', '_activeWallChainId', '_physicalSel', '_physicalDialog',
  '_partitionDeleteDialog', '_roomDeleteDialog', '_duplicateColumnId', '_path', '_cursorPt',
  '_mergeSel', '_mergeDialog', '_splitSel', '_openingPreset', '_openingDialog', '_opMeasure',
  '_areaSel', '_nameSel', '_roomDialog', '_roomEditId', '_roomFill', '_roomCustomFill',
  '_roomNameColor', '_roomTempMin', '_roomTempMax', '_roomTempSrc', '_roomHumSrc', '_roomCo2Src',
  '_roomSunTransparent', '_roomSrcOpen', '_roomSrcFilter', '_roomNameScale', '_roomLabelScale',
] as const satisfies ReadonlyArray<keyof PlanEditorState>;
