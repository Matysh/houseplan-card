import { EditorInteraction, type EditorTarget } from './editor-interaction';
import type { EditorMenuItem } from './editor-context-menu';
import { compactSelection } from './editor-quick-actions';
import { RENDER_UNITS_PER_CM, renderLengthFromCm, renderLengthToCm, renderAreaToM2 } from './physical-coordinates';
import { markerHeightFields, markerHeightLimitCm, type MarkerHeightDraft } from './marker-height';
import type { WallSegmentEntry } from './types';
import type { PlanHost, HostPresentationContext } from './plan-host';
import { workstationTarget, toggleWorkstation, removeWorkstationItems } from './iso-lab-workstation';
import { tvCabinet, tvMountTarget, toggleTvMount } from './tv-mount';
import { furnitureVerticalSize } from './furniture-height';
import { furnitureStackSize, raiseDecorOntoSupport } from './furniture-stacking';
import { renderFurnitureCatalogAbout } from './furniture-catalog-about';
import { FURNITURE_VOLUME_RUNTIME } from './furniture-volume-runtime';
import { hasMarkers } from './plan-capabilities';
import { ModeChromeLayouts, type ModeChromeProbe } from './mode-chrome-layout';
import {WallSideDimensionEditor} from './wall-side-dimension-editor';
import {paintHouseplanMeasurements} from './live-editor';
import { PANEL_HEADER_COMPACT_SPACES_PHASE, type PanelHeaderMeasurement } from './panel-header-flow';
let nodeEditorFactory: typeof import('./wall-node-card-adapter').createWallNodeEditor | null = null;
let nodeEditorLoading: Promise<void> | null = null;
let nodeEditorFailed = false;
import { rotationAngle } from './rotation-angle';
import { prepareDialogReturnFocus } from './dialog-return-focus';
import { captureToast, type ToastCallback } from './toast-presentation';
import { physicalCandidateProof, commitEditedSpaceModel, adoptEditedSpaceModelInPlace, type PhysicalCandidateProof } from './physical-candidate-proof';
import { assertFiniteColumnInputs } from './column-input';
import { commitGraphEdit, commitGraphEditResult, type GraphEditIntent, type GraphEditResult } from './graph-edit-intent';
import { projectGraphSpace, validateGraph, type PlanGraph, type TargetPointRef } from './plan-graph';
import { graphDrawTargetRef, graphDrawTargetPoint, graphDrawGridPoint, graphDrawIndependentTarget } from './graph-draw-binding';
import { decodePoint, pointToNumbers, PLAN_MICRO_RADIUS, toNumber } from './plan-exact';
import { graphOpeningRun, graphOpeningRunTarget } from './graph-opening-run';
import { translateAuthoredCoordinate } from './authored-grid';
import { sendHouseplanWrite } from './large-write-transport';
import { resolveOpeningVisual, openingWindowHandleSides, motionOpeningFeatures, assertOpeningFeatures,
  canEditOpeningFeatures, usesWindowSections, validOpeningSectionWidth } from './opening-features';
import { openingWidthDraftInvalid, openingLeafDraftInvalid, acceptOpeningLeafDraft, openingDraftObject, draftWindowFeatures, type OpeningDialogDraft } from './opening-dialog-model';
import {
  hasOpeningSpanHeight, openingDialogVerticalFields, openingHeightBounds, openingHeightDefault, openingHeightDraftInvalid,
  openingDialogLengthCm, openingDialogNormalizedLength, openingWidthFieldValue,
} from './opening-dialog-model';
import { isoWallSectionHeightCm } from './iso-projection';
import { sceneHeightInput, sceneHeightText, furnitureHeightDraftInvalid } from './editors/scene-height-input';
import { openingFeatureFields, type OpeningFeatureFieldOptions } from './editors/opening-features-fields';
import { transportOpeningOrientations } from './opening-orientation';
import { openingPropertiesCore, propertiesOpeningSides, openingPlacementSideLabels } from './editors/properties/physical';
import { openingSwingDepth, swingDoorPositionInBasis } from './opening-symbol-placement';
/**
 * House Plan Card — an interactive house plan as a native Lovelace card.
 * Configuration sources:
 *  1) SERVER (the houseplan integration, WS houseplan/config/get) — spaces, plans,
 *     rooms, device overrides, virtual devices. Coordinates are NORMALIZED (0..1).
 *  2) LEGACY fallback — baked-in country-house data (src/data/*), coordinates in a 1489×1053 canvas.
 * The icon layout is stored on the server (houseplan/layout/*), fallback — localStorage.
 */
import { callout, disclosure, helpLabel, sourcePicker, unitInput } from './editors/form-kit';
import { selectControl } from './settings-select-control';
import { html, svg, nothing, TemplateResult } from 'lit';
import { difference, type Geom } from 'polyclip-ts';
import { renderDraftGeometry } from './agent-floor-preview';
import { LazyBackupArchiveClient } from './backup-archive-lazy';
import type { BackupExportState, ArchiveSummary } from './backup-archive-client';
import { ref } from 'lit/directives/ref.js';
import { keyed } from 'lit/directives/keyed.js';
import { WallThicknessDialogGesture } from './wall-thickness-dialog-gesture';
import { wallThicknessSelection } from './wall-thickness-selection';
import { PhysicalBodyGestureRuntime, type PhysicalBodyGesturePort } from './physical-body-gesture';
import { BackdropFrameGestureRuntime, type BackdropPlan } from './backdrop-frame-gesture';
import { displayVersion } from './card-version';
import { CatalogContextMenu } from './catalog-context-menu';
import { DecorOrderEditor } from './decor-order-editor';
import { RoomContextMenu } from './room-context-menu';
import { OpeningContextMenu } from './opening-context-menu';
import { DecorLineDrawing, type DecorLineSession } from './editors/decor/line-drawing';
import type { DecorSelectionPress } from './editors/decor/group-press';
import { allDecorSelectionIds, toggleDecorSelectionId } from './editors/decor/selection';
import { translateDecorSelection } from './editors/decor/group-edit';
import { entryBuildLabel } from './build-identity';
import { finishWarmModeAdoption, resumeWarmMode, type WarmModeHost } from './warm-mode-adoption';
import { deviceEditorAllowed } from './device-editor-access';
import { planEntryTool } from './plan-entry-tool';
import { guard } from 'lit/directives/guard.js';
import { renderVacuumSettingsSection } from './editors/vacuum-settings-section';
import { renderMarkerDialog } from './editors/marker-dialog';
import { renderSpaceSettingsDialog } from './editors/space-settings-dialog';
import { renderGeneralSettingsDialog } from './editors/general-settings-dialog';
import { ensureSettingsDialogStyles } from './editors/settings-styles';
import { renderRoomSettingsDialog } from './editors/room-settings-dialog';
import { isCo2Entity } from './room-co2';
import { newSpaceDialogDraft, savedSpaceDialogDraft, spaceDialogSettings } from './editors/space-dialog-draft';
import { uploadSpaceBackgrounds } from './editors/space-background-upload';
import { loadSpacePlanList } from './editors/space-plan-list';
import { advanceFurniturePlacementPress, type FurniturePlacementPress } from './furniture-placement-press';
import { liveGridBounds } from './live-viewport';
import { selectSettingsSection, revealSettingsField } from './editors/settings-sections';
import { normalizeRoomAppearance } from './room-appearance';
import { calibrationTarget, planVacuumFit } from './vacuum-route-edit';
import {
  cancelHouseplanPointerMove, flushHouseplanPointerMove, queueHouseplanPointerMove,
} from './pointer-move-queue';
import {
  commitHouseplanEditor, disposeHouseplanEditor, measureHouseplanDecorText,
  routeHouseplanEditorUpdate, whenHouseplanEditorSettled,
} from './live-editor';
import './hp-dialog';
import type { HpDialog } from './hp-dialog';
import type { HpConfirmRequest } from './danger-confirm';
import './hp-color-opacity';
import type { ColorPickerLabels } from './hp-color-opacity';
import './hp-help';
import type { AuthoritativeConfigResponse } from './version-recovery-card';
import type { ConfigAdoption, GatedAdoptionInput, GatedAdoptionResult } from './config-adoption';
import { isGeometryCleanupRefusal, supersedeDeferredWrite } from './config-adoption';
import type { WallNodeEditor } from './wall-node-editor';
import { type SpaceGeometryState, nodeHistoryNext } from './geometry-history-state';
import { restoreDecorOnlyHistory, restoreNonPhysicalHistory, writtenDecorTarget } from './decor-history-restore';
import { type HistoryApply, historyUnfit, runOrdinaryHistory } from './geometry-history-step';
import { PhysicalWriteHistory, physicalHistoryChanged, physicalRollbackState } from './physical-write-history';
import './hp-device-preview'; import './hp-zigbee-topology-settings';
import { adoptEditorStyles } from './editor-style-adoption'; // #805: after the CSS-bearing elements — shared gzip context
import {
  EXCLUDED_DOMAINS, DEFAULT_ICON_RULES, compileIconRules, isValidPattern, iconFor,
  type IconRule, type CompiledIconRule,
} from './rules';
import {
  snapToGrid, snapSegment45, samePoint, pointInPolygon, markerIdForBinding, formatLength, roomPoly, islandsOf,
  pointStrictlyInside, roomsOverlap, pointOnBoundary, mergeRooms, splitRoomPath, polygonArea,
  closestPointOnBoundary, pointStrictlyInside as ptInside, distToSegment, cutSegments, alignGuides,
  segmentAngle, type AlignGuide, clampScale, migratePdfUrls, snapToWall, snapPointAlongPoly,
  openingAmount, openingShoulders, filterOpeningEntityCandidates, poleOfInaccessibility,
  type FloorInfo, parseRoomRef, resolveGlowValues, normalizeGlowColorOverride, isControllable,
  spaceDisplayOf, DEFAULT_FILL_COLORS, customFillOf, type FillColors,
  type FillColorEntry, type SpaceDisplay, RUN_TARGET_DOMAINS, stageBgOf,
  showRoomTooltipOf, volumetricViewOf, normalizeDeviceDisplay, roomStoredDataFill,
  type DeviceDisplayMode, liveTextReference, liveTextToken,
} from './logic';
import {
  resolveSafeResize,
  coalesceResizeRooms,
  polyIsSimple, formatArea, MIN_ROOM_CM,
  type SafeOpeningIn, type SafeResizeObstacle, type SafeResizeOptions,
  type SafeResizePlan, type SafeResizeReason, type SafeResizeResolution,
} from './resize';
import {
  ResizeController,
  type ResizeProjectionResult,
} from './resize-controller';
import { resizeLiveCandidateSpace, resizeLiveJunctionRoomIds } from './resize-live-preflight';
import {
  prepareResizeAtomProjection, applyResizeAtomProjection, projectResizeStoredAtoms,
  prepareResizeAtomContext, type ResizeAtomContext,
} from './resize-atom-projection';
import {
  commitWallChainFinishGeometry,
} from './draft-live-commit';
import { wallChainLiveSeed } from './draft-live-preflight';
import {
  placeResizeAreaLabel,
  type ResizeAreaPlacement,
} from './resize-labels';
import { RoomGearDragController } from './room-gear-drag';
import { northDegOf, bgModeOf, sunRaysOn, sunRayOriginOf, type SunRayOrigin } from './sun';
import {
  furnitureDefaultCm,
  furnitureGraphic, furnitureCorners,
  furnitureRenderTransform, furnitureStrokePx,
  resizeFurnitureTransform,
  furnitureSignedFieldCm, furnitureSignedFieldValue,
  clampFurnCm,
  type FurnitureResizeResult,
} from './furniture';
import { WALL_SNAP_REACH_CM, resolveFurniturePlacement, snapFurnitureToWall, type FurniturePlacement } from './furniture-placement';
import { FURNITURE_ART_RUNTIME } from './furniture-art-runtime';
import { FURNITURE_ART_FINGERPRINT, GENERATED_FURNITURE_ART } from './furniture-plan-art.generated';
import { GENERATED_FURNITURE_SELECT_ART } from './furniture-select-art.generated';
import { catalogFootprints } from './furniture-catalog-footprints';
import { canonicalFurnitureId } from './furniture-id';
import { furnitureWallSurfacesFor, type FurnitureWallSurface } from './furniture-wall-surface';
import {
  rekeyWallsAfterMoveChecked, wallRecordCarrierViolations, setWallThickness,
  setWallThicknessForRoom, cmToField, wallCmToUnits, multiWallNodesForGeometry, wallBodiesGeometry,
  wallBodiesUnionPath, innerContourForRoom,
  openingInnerFaceOffsetFromIndex, resolveOpeningWallAssociation, applyWallThicknessToNewRoom,
  drawWallPreviewD, linearWallJoinPatches, DRAW_WALL_DEFAULT_CM, wallIntervals,
  materializeWallIntervals, intervalCmAt, wallHatchSceneStep, HATCH_BASE_STEP_UNITS,
  type OpeningWallIndex, type LinearWallSegment, type WallEntry, type WallInterval,
  type MultiWallNodeMap, thicknessCmAt,
} from './wall-thickness';
import {
  junctionLimitViolations, increasedViolations, removesOnlySourceLimitSegments,
  type JunctionLimitViolation, type JunctionSharedGeometry, type LimitSegment,
} from './junction-limits';
import {
  pointOnOpenCut,
} from './open-spans';
import { ContentSigner } from './signing';
import { type InitialSpaceSelection } from './initial-load';
import { selectSpaceModelById } from './space-model-selection';
import { findGeometryRemoval, normalizeLegacyGeometryInPlace, refuseGeometryWrite } from './geometry-cleanup';
import {
  applyRoomTempThresholdDraft, createEmptySpaceConfig,
  roomTempThresholdDraft, roomTempThresholdInputValues, strictNumber, type SpaceDialogState,
} from './space-dialog';
import { rememberSpaceDialogBaseline, skipSpaceImportStep, spaceDialogProblems } from './editors/space-form-state';
import { acceptGeneralBaseline, forgetGeneralBaseline, generalProblems, moonDraftOf, rememberGeneralBaseline, writeMoonSetting } from './editors/general-form-state';
import {
  deviceBatteryModeOf, markerBatteryFields, writeDeviceBatterySetting, type DeviceBatteryMode,
} from './device-battery-settings';
import { markerSignalFields } from './device-signal';
import { openMoonStatus } from './editors/moon-status';
import { globalSignalVisibleOf, writeGlobalSignalVisibility } from './signal-visibility';
import { forgetRoomBaseline, rememberRoomBaseline } from './editors/room-form-state';
import { roomSaveBusy, saveRoomEdit } from './editors/room-save';
import { acceptSavedDialogExit, dialogSession } from './editors/dialog-baseline';
import { guardDraftNavigation, requestMarkerClose, requestRoomClose } from './editors/draft-actions';
import { EditorChainExit, finishWallChainForNavigation } from './editor-chain-exit';
import { repairMarkerSpacesInPlace } from './marker-placement';
import { markerProblems, forgetMarkerBaseline, rememberMarkerBaseline, rememberMarkerRadarRemoval } from './editors/marker-form-state';
import { commitPlanOptimization } from './plan-optimize-write';
import { reloadOptimizePair } from './optimize-reload';
import type { LayoutWriteReload } from './layout-write-reload';
import { PlanOptimizationUndo, type UndoHass } from './plan-optimize-undo';
import { saveSpaceCopy } from './space-copy-runtime';
import { DeviceCopyEditor } from './device-copy-editor';
import { renderFloorImportDialog } from './floor-import-dialog';
import {
  Affine, applyAffine, readVacTelemetry, autoCalibrate, areaCentroid,
  vacCalibrationResidualCm, VAC_CALIBRATION_WARN_CM, FitParams, fitMatrix,
  reanchorFit, VacRoom, Pt as VacPt, type VacSourceCandidate, type VacSourceResolution,
} from './vacuum';
import {
  buildDevices, deviceFromMarkerDraft, effectiveExcludedIntegrations, seedHiddenBindings,
  resolvedLightSources, hasOwnSpatialSource, ownControllableEntities, selectSpatialGlowSource,
  removedPlanBindings, isRemovedPlanEntity, effectiveMarkerControls,
  persistedExternalControls, rewriteMarkerControlReferences,
  markerControlWouldCycle,
} from './devices';
import {
  bindingCandidates, buildDeviceInbox, filterDeviceInbox, INBOX_NO_SPACE, inboxSpaceFilterMatches,
  type DeviceInboxCategory, type DeviceInboxReason, type DeviceInboxRow,
} from './device-inbox';
import {
  inboxBatchView, renderInboxBatchPanel, renderInboxRowSelect, writeInboxVisibility, type InboxBatchDeps,
} from './device-inbox-batch';
import { inboxT } from './device-inbox-i18n';
import {
  formatToggleIntent, projectedTapAction, toggleDefaultDomain, type ResolvedToggleIntent, type ResolvedToggleTarget,
  type ToggleNextEffect, type ToggleNoneReason, type ToggleSkipReason,
} from './device-toggle';
import { toggleEntityWriteFields } from './marker-toggle-entity';
import { removeMarkerAreaSnapshots } from './device-area-relocation';
import { RoomDeviceDiscovery, type CreatedAreaRoom } from './room-device-discovery';
import { type VirtualLightSnapshot } from './virtual-light-state';
import type {
  OpeningCfg, RoomCfg, PartitionCfg, WallColumnCfg, SpaceModel, PdfRef,
  Marker, ServerConfig, DevItem, CardConfig, MarkerValueBadge, ValueBadgePosition,
  ValueBadgeSource,
} from './types';
import {
  radarConfigFromDraft, radarDraft, recognizeRadar, type RadarEditorDraft,
} from './radar-editor';
import { finishMarkerDialogClose } from './marker-dialog-close';
import { renderRadarSection } from './editors/radar-section';
import { radarDiscardRequest, RadarSetupController } from './radar-setup';
import type { OptimizePlansDialogState } from './optimize-plans-dialog';
import { LazyOptimizePlansDialog } from './optimize-plans-loader';
import {
  BodyObstaclesMemo, COLUMN_MAX_CM, canonicalColumnAngle, clampColumnCm, columnBody, floorMinusObstacles, geometryArea,
  partitionBody, sameColumnPlacement, physicalBodyParts, polyclipPathD, type PartitionOpeningCut,
} from './physical-geometry';
import {
  hostedOpeningIntervalsOverlap, materializePartitionOpening, partitionOpeningJambMargin,
  partitionOpeningNeedsStrictValidation, partitionOpeningFace, partitionPlacementIntervals,
  resolvePartitionOpeningCompat, resolvePartitionOpeningStrict,
  type ResolvedPartitionOpening,
} from './partition-openings';
import {
  buildHiddenWallDiagnosticGeometry, buildPlanSnapGeometry,
  resolvePlanSnapResult, resolveStrictPlanSnap,
  type HiddenWallDiagnosticGeometry,
  type PlanSnapCandidate, type PlanSnapEndpoint, type PlanSnapGeometry, type PlanSnapSegment,
} from './plan-snap-overlay';
import {
  buildWallFaceGraph, findNewWallFacesInGraphs, findWallFaceAtPoint, chainSegmentCms,
  type WallFaceGraph, type WallGraphFace, type WallGraphSourceSegment,
} from './wall-face-graph';
import { parameterOnPartition, planRoomDeletion, roomTopologyLayoutCandidate,
  captureRoomLabelPositions, restoreRoomLabelPositions, type RoomLabelPositions } from './room-deletion';
import {
  planWallFaceRepair, repairMovesHostedPartition, type WallFaceRepairProposal,
} from './wall-face-repair';
import {
  EditorSecondaryController,
  type EditorSecondaryCopy,
  type EditorSecondaryModel,
  type EditorToolbarGroup,
} from './editor-secondary';
import {
  spaceModels, iconCqw, iconUnit, gridLevels, CANVAS_LIMIT, SANE_LIMIT, GRID_PITCH, GRID_STEP_N,
  PLAN_SCALE_MIN, PLAN_SCALE_MAX, clampCanvasR, clampCanvasN, type Rect,
} from './space-geometry';
import {
  WALL_SEGMENT_MODEL_VERSION,
  commitWallSegmentModel,
  resolveGraphRoomOpeningHost, resolveRoomOpeningHost, WallSegmentModelError,
} from './wall-segment-model';
import { zeroWallHasOpening, zeroWallStyleOf } from './zero-walls';
import { KeyboardNudge } from './editors/keyboard-nudge';
import { snapNearAxisEndpoint } from './near-axis';
import { alignDrawnWallEnd, planWalls } from './wall-end-align';
import type { SpaceReferenceRepairContext } from './space-reference-repair';
import { collectSpaceMarkerDependencies, hiddenDependencyCount, spaceDeletionMessage } from './space-deletion';
import { settingsCopy } from './editors/settings-copy';
import { revealSpaceDeleteBlocker } from './editors/space-form';
import { completeSpaceDeletion } from './editors/space-delete';
import {
  checkSpacePhysicalGeometry, checkOptimizeGeometry, geometryOpenCuts, geometryOpenings,
  geometryPartitionOpeningCuts, spacePhysicalGeometryFingerprint,
  type OptimizeGeometryPreflightResult,
} from './plan-geometry-preflight';
import {
  canonicalizeConfigWrite, canonicalizePosition,
} from './coordinate-canonicalization';
import { enqueueSerializedWrite, type OptimisticAttempt } from './serialized-write-queue';
import { applyCalibrationProposal, saveAutomaticCalibration, saveManualCalibration, saveVacuumMatrix,
  type CalibrationProposal, type VacuumFit } from './vacuum-calibration-write';
import { renderVacuumFitOverlay, vacuumFitCentre } from './editors/vacuum-fit-overlay';
import { loadVacuumImageFit, vacuumImageFitCurrent } from './editors/vacuum-image-fit';
import { hasTranslation, langOf, t, type I18nKey } from './i18n';
import { supportT, type SupportI18nKey } from './i18n/support'; import { EDITOR_LANGUAGE_RUNTIME } from './i18n/editor-language'; import { writeZigbeeTopologySettings, zigbeeTopologySettingsOf, type ZigbeeTopologySettings } from './zigbee-topology-settings';
import {
  newSupportDialogState,
  supportApiCompatible,
  supportPackageVersion,
  supportConsentVersion,
  parseSupportPreview,
  supportResponseToken,
  supportCanSubmit,
  supportDraftError,
  supportErrorCode,
  supportRuntimeFacts,
  supportSizeKiB,
  supportSubmissionIdentity,
  type SupportDialogState,
  type SupportPreview,
} from './support-feedback';
import { renderBackdropGuard, renderPlanBackdropGuard, stagePlanFile, uploadPlanFile } from './backdrop-pick'; import { StairEditorRuntime, type StairEditorHostPort } from './stairs-editor';
import { CommandStack } from './command-stack';
import type { DeviceLayout, DevicePlacement, DeviceEditorHistoryState, DevicePositionState } from './device-position-history';
import { DeviceStructureHistory } from './device-structure-history';
import { PropertiesEditor, type PropertiesDecorMove } from './editors/properties/editor';
import { propertiesIcon } from './editors/properties/surface';
import { ExternalScreensEditor } from './editors/external-screens';
import { MarkerAlertsEditor } from './editors/marker-alerts';
import { SpacingMagnet, spacingMarkers } from './device-spacing'; // #873
import { DeviceContactMagnet } from './device-contact-snap';
import type { DeviceContactRenderer } from './device-contact-render';
import { deviceContactAlt, deviceContactMaintenanceFaces, renderDeviceContactGuide } from './device-contact-editor';
import { contactConfigPatch } from './device-contact-write';
import { positionableIconMarkers } from './device-icon-roster';
import { ledStripsByMarker } from './led-strip-gate';
import { markerStateSourceFields, normalizeMarkerStateSource } from './marker-state-source';
import { markerMoreInfoFields, moreInfoDraftInvalid } from './marker-more-info-fields';
import { vacuumTrailWriteFields } from './vacuum-trail-style';
import { effectiveDeviceBaseSize } from './device-marker-geometry';
import { contentFingerprint } from './visual-continuity';
import { settingsT } from './i18n/settings';
import { toolsT, type ToolsI18nKey } from './i18n/tools';
import { physicalBodiesKey, wallUnionKey, writeWallUnionPool } from './floor-geometry-key';
import { PointerModalityController } from './pointer-modality';
import { type ResolvedDevicePresentation } from './device-presentation';
import { type FiniteActivityRuntime } from './activity-runtime';
import {
  recommendedValueBadgeSource, valueBadgeCandidates, valueBadgeWriteFields, valueSourceWriteFields,
  type ValueBadgeCandidate,
} from './device-value-badge';
import { type RenderDeviceSnapshot } from './render-device-snapshot';
import { type HouseplanMode, type ModeVisualState } from './mode-transition';
import { type HaBindingStatus, type HaRegistrySnapshot } from './ha-binding-status';
import { isImageBox, type DecorShape, type DecorStyle } from './editors/decor/types';
import {
  DECOR_ASSETS_API_VERSION, type DecorAsset,
} from './decor-assets';
import { renderLabModels, renderLabModelButton, openLabModelProperties } from './lab-model-editor';
import { DecorImageEditor, type DecorShapeDialog, type FurniturePaletteSelection } from './decor-image-editor';
import {
  boxAnchors, clamp01, decorStyleOf, decorStylePatch, mergeSnapGeometry,
  normalizeAngle, resizeDecorBox, snapDecorPoint, validDecorDraft,
  type DecorBox, type SnapGeometry,
} from './editors/decor/geometry';
import { decorStyleToSettings } from './editors/decor/geometry';
import {
  openingVisibleMetrics, renderOpeningVisibleGeometry,
  openingVisibleBounds,
  type OpeningFaceOffset, type OpeningVisibleSpec,
} from './render/opening-symbol';
import {
  openingDefaultLengthCm, openingPlacementPreset, passagePlacementPreviewGeometry,
  resolveOpeningPlacementResult, sameOpeningPlacementInput,
  type OpeningPlacementPreset, type OpeningPlacementType,
} from './opening-placement';
import {
  buildOpeningDimensionContext, resolveOpeningDimensions,
  type OpeningDimensionContext,
} from './opening-dimensions';
import type { OpeningPlacementCandidate, OpMeasure, RenderOpening, OpeningDragState } from './interaction-types';
import { OpeningDragWalls, renderOpeningDragGeometry, type OpeningDragViewport } from './opening-drag-preview';
import { safeStoredColor } from './color';
import { wallNodeRadius } from './grid-scale';
import { applyOpeningMoves, mergeCollinearPartitions, spaceMergeGeometry } from './wall-merge';
import { reconcileCoincidentPartitions } from './coincident-partitions';
import { selectWallFaceLineage, settleWallFaceLineage } from './wall-face-lineage';
import { wallFaceProvenPoints } from './stored-wall-contact';
import { classifyWallFaceCandidates, selectWallFacePromotionIds } from './wall-face-room-split';
import { finalizeWallChainSpace } from './writer-fixed-point';
import {
  captureMarkerRoomReferences, restoreMarkerRoomReferences,
  rewriteMarkerRoomReferences,
} from './room-reference-transaction';

const CARD_VERSION = '2.2.0-beta.8';

// #474: the editor imports the furniture artwork statically and hands it to
// the page runtime the moment this chunk evaluates — before the loader's
// `install`, so the palette and the placement ghost never render `pending`.
FURNITURE_ART_RUNTIME.adopt(GENERATED_FURNITURE_ART, FURNITURE_ART_FINGERPRINT);

type ResizeLiveLabel = {
  kind: 'length';
  x: number;
  y: number;
  text: string;
  edge: { a: [number, number]; b: [number, number] };
} | {
  kind: 'area';
  roomId: string;
  x: number;
  y: number;
  text: string;
  placement: ResizeAreaPlacement;
};
type ResizePreview = { space: string; sp: any; roomIds: readonly string[]; graphBase?: PlanGraph };
type StructuralEditIntent = GraphEditIntent | { kind: 'prepared'; base: PlanGraph };

export interface RoomMergeDialog {
  aId: string;
  bId: string;
  poly: number[][];
  pick: 'a' | 'b';
  geometryFingerprint: string;
  removedOpenings: Pick<OpeningCfg, 'id' | 'type' | 'length'>[];
}
type ResizeWallUnion = ReturnType<typeof wallBodiesUnionPath>;
type ResizeWallArtifact = ReturnType<typeof wallBodiesGeometry>;
/** Keeps every previously valid scale at the maximum 20 cm grid scale lossless. */
const DECOR_TEXT_CM_MAX = 2000;
/** DEV-B703-01: warm re-mount memo — MODULE scope, so it lives with the loaded
 *  PAGE, not with any card instance. Lovelace re-creates card elements when
 *  the websocket reconnects after a long-backgrounded tab; the fresh instance
 *  used to run the whole first-open boot (veil + BOOT_MIN_MS + quiescence),
 *  which reads as «план перезагрузился», even though the page (and HA's
 *  chrome) never went anywhere. Within one loaded page the chrome IS already
 *  settled, so the geometry the previous instance settled at is still valid:
 *  remember it per (viewport size × card config) and let the next instance
 *  open instantly in the final geometry, no veil at all. A window resize
 *  between instances changes the key → miss → the full protective boot (the
 *  only case where the chrome may genuinely re-settle). The config part of
 *  the key keeps two DIFFERENT cards on one page from adopting each other's
 *  header height (same config twice on one view is indistinguishable — and
 *  then the heights match anyway). */

/** Rotation step of a decor text block — the same 5° a device icon turns in
 *  (marker dialog). Shift affects angle precision only, never position. */

const NORM_W = 1000; // side of the render space — the canvas is square (v1.48.0)
/** Short semantic-event / direct-terminal-transition window. Event uses
    three sequential 1.1 s waves; motion cool-down itself never animates. */

/** #313: one Thickness-tool hit — a room interval or independent masonry. */
type WallThickSource = { kind: 'room' }
  | { kind: 'partition'; id: string };
type WallThickHit = { a: number[]; b: number[]; roomId: string; segs: number[][];
  open: boolean; cm: number; source: WallThickSource };

type MarkupTool = 'select' | 'draw' | 'column' | 'merge' | 'split' | 'resize' | 'opening' | 'skylight' | 'stairs' | 'wallthick' | 'delroom';
type WallFaceCandidate = WallGraphFace & {
  split?: { roomId: string; mainPoly: number[][]; newPoly: number[][] };
  consumeAllActive?: boolean;
  /** Face existed before this click; rejecting it must be a true no-op. */
  existing?: boolean;
  repair?: WallFaceRepairProposal;
};
type WallFaceDecision = {
  candidate: WallFaceCandidate;
  create: boolean;
  name?: string;
  area?: string | null;
  settings?: RoomCfg['settings'];
};
type WallFaceBatch = {
  spaceId: string;
  geometryFingerprint: string;
  candidates: WallFaceCandidate[];
  index: number;
  decisions: WallFaceDecision[];
  activePath: number[][];
  activeCms: number[];
  activePartitionIds: string[];
};
const MAX_WALL_CHAIN_POINTS = 500;
const MAX_PARTITIONS = 2000;
const MAX_ROOMS = 400;
const MAX_WALL_COLUMNS = 500;
/** Tools of the decor (background) editor. `furniture` is the library
 *  (docs/FURNITURE.md): it opens a palette and places a symbol at real size. */
type DecorTool = 'select' | 'backdrop' | 'line' | 'rect' | 'ellipse' | 'text' | 'furniture' | 'image' | 'erase';

/**
 * Debounce with `flush()` and `pending`. Both are load-bearing: a pending
 * config write MUST be flushed before the card adopts a server revision,
 * otherwise the edit is silently dropped (audit L2, 2026-07-27).
 */
interface Debounced<T extends (...a: any[]) => void> {
  (...a: Parameters<T>): void;
  flush(): void;
  cancel(): void;
  pending(): boolean;
}

/**
 * Capture the pointer for a drag, tolerating an inactive pointerId.
 *
 * `setPointerCapture` throws for synthetic events and for pointers some
 * browsers consider gone; that killed a drag outright. The opening pipeline
 * was hardened for this, the device/label/resize ones were not (audit
 * follow-up L4 sub-item) — now they all go through here.
 */
const capturePointer = (ev: PointerEvent): void => {
  try {
    (ev.target as Element | null)?.setPointerCapture?.(ev.pointerId);
  } catch {
    /* an inactive pointerId must never kill the drag */
  }
};

interface DeviceInboxDialogState {
  tab: DeviceInboxCategory;
  search: string;
  showEntities: boolean;
  onlyNew: boolean;
  limit: number;
  spaceFilter?: string;
  /** #44: Discovery-filters drafts. `undefined` = untouched (mirror the
   * stored settings); draftExcluded `null` = "recommended" (no stored key). */
  filtersOpen?: boolean;
  draftGroupLights?: boolean;
  draftExcluded?: string[] | null;
  /** Logical row restored after a nested marker dialog closes. */
  anchor?: string;
  busy?: string;
  /** #618: exact bindings selected for a batch Hide/Show.  Ephemeral, lives
   * only in this dialog state (and therefore survives `_deviceInboxReturn`). */
  selected?: string[];
}

export interface HouseplanEditorHostPort {
  _renderAgentFloorEntry?(): TemplateResult | typeof nothing;
  _renderAgentEditEntry?(spaceId: string): TemplateResult | typeof nothing;
  readonly planHost: PlanHost;
  readonly _furnitureCatalog: import('./furniture-catalog').FurnitureCatalogClient;
  readonly _presentation: HostPresentationContext;
  readonly ownerDocument:Document;
  _modeChromeKey(width:number):string;
  _modeChromeHeaderWidth():number;
  _measureModeHeader(mode:HouseplanMode,width:number):PanelHeaderMeasurement|null;
  _prepareModeHeaderSelect(needed:boolean):Promise<void>;
  _editorToolbarGroupsFor(mode:HouseplanMode):readonly EditorToolbarGroup[];
  readonly _configWriteContext: import('./config-write-context').ConfigWriteContext;
  readonly _alerts?: import('./marker-alert-view-runtime').MarkerAlertViewRuntime;
  readonly _externalAlerts?: Pick<import('./external-alerts-runtime').ExternalAlertsRuntime, 'issues'>;
  readonly _connectionWasLost: boolean;
  readonly panelHost: boolean;
  _panelHeaderNaturalHeight(mode: HouseplanMode): number | null;
  /** #780: the LED tool lives in its own lazy chunk; the card owns its loader. */
  _ledEditor: import('./led-strip-editor').LedStripEditor | null;
  _ledButton(): TemplateResult;
  _planLedAtStair?(event: MouseEvent): { id: string; marker: string; node?: number } | null;
  _editorDeviceHits(x: number, y: number): import('./device-hit-owner').DeviceHitCandidate[];
  _fitAll(): void;
  _ledSection(devId?: string): TemplateResult | typeof nothing;
  /** No argument: strips through walls for «Optimize plans»; an import preview: its unbound-strip line. */
  _ledNote(importPreview?: { unbound_led_strips?: number }): TemplateResult | typeof nothing;
  _setMode(mode: 'view' | 'plan' | 'devices' | 'decor', animate?: boolean, warm?: boolean): void;
  _ackNewDevice: (id: string) => void;
  _activeWallChainId: string | null;
  _activeWallChainPartitionIds: string[];
  _activePlanSnapCandidate: PlanSnapCandidate | null;
  _activePlanSnapConflicts: PlanSnapEndpoint[];
  _activityRt: Map<string, FiniteActivityRuntime>;
  _adoptInitialSpace: (models: SpaceModel[], authoritative?: boolean) => InitialSpaceSelection;
  _adoptAuthoritative: (input: GatedAdoptionInput) => Promise<GatedAdoptionResult>; // #500: the one adoption entry
  _syncDecorAssets: (config: ServerConfig | null) => Promise<void>;
  _rollbackOptimistic: (attempt: OptimisticAttempt<ServerConfig>) => boolean;
  readonly _adoption: ConfigAdoption; // #500: identity owner; _serverCfg/_cfgRev/_layout/_layoutRev delegate to it
  floorPreparationSupportFacts?(): import('./floor-cache-runtime').FloorCacheRuntime['supportFacts'] | undefined;
  _alignDialog: OptimizePlansDialogState | null;
  _alignPoint: number[] | null;
  _allRoomsFlat: () => { value: string; label: string; }[];
  _angleField: (value: unknown) => string;
  _applyView: (zoom: number, cx?: number, cy?: number) => boolean;
  _areaSel: string;
  _areaToSpace: Record<string, { space: string; room: RoomCfg; }>;
  _aspectJob: Promise<number> | null;
  _autoIconForBinding: (binding: string) => string;
  _backdropGuard: import('./backdrop-pick').BackdropGuardState | null;
  _backdropDialog: { widthCm: number; heightCm: number; angle: string; } | null;
  _backupExportDialog: BackupExportState | null;
  _backupImportIntent: import('./backup-import-intent').BackupImportIntent;
  _canImportBackup: boolean;
  _backupImportDialog: { filename: string; size: number; token: string; preview: any; expectedConfigRev: number; expectedLayoutRev: number; duplicatePolicy: "skip" | "virtual"; confirmMissing: boolean; busy: boolean; error: string; } | null;
  _baseVb: (projection?: 'flat' | 'iso') => number[];
  _bindingEntities: (binding: string) => string[];
  _bindingHasAlarm: (binding: string) => boolean;
  _bindingHasClimate: (binding: string) => boolean;
  _bindingHasHaPage: (binding: string) => boolean;
  _bindingStatus: (binding: string) => HaBindingStatus;
  _bootSoftCancel: () => void;
  _cacheSnapshot: () => void;
  _canCommitSpace: (id: string, authority?: boolean) => boolean;
  /** #883: the config is the authoritative answer, not a warm-cache paint. */
  readonly _loadOk: boolean;
  _canEdit: boolean;
  _haWallNodeMoveApi: number | null;
  readonly _haPlanGraphApi: number | null;
  readonly _haOpeningFeaturesApi: number | null;
  readonly _haSceneHeightsApi?: number | null;
  readonly _haOpeningHeightDefaultsApi?: number | null;
  readonly _haOpeningSpanHeightApi?: number | null;
  readonly _haWallSegmentHeightApi?: number | null;
  readonly _haHouseTransferApi: number | null;
  readonly _haFurnitureWorkstationApi: number | null;
  _haWallNodeDeleteApi: number | null;
  _haVacuumDockRestartApi: number | null;
  _haVacuumHistoryApi: number | null;
  _haDeviceHistoryApi: number | null;
  _haExternalScreensApi: number | null;
  _canOptimizeUndo: boolean;
  _cancelCameraTransition(commitTarget?: boolean, keepPresented?: boolean): void;
  _cancelDevicePressFeedback: () => void;
  _cancelDeviceDrag: () => boolean;
  _cancelModeTransition: (commitTarget?: boolean) => void;
  _candidateDeviceSnapshot: RenderDeviceSnapshot | null;
  _capturedSnapshotConfigEpoch: number;
  _cfgEpoch: number;
  _floorKey: (spaceId: string) => string;
  readonly _cfgRev: number;
  _clearTransientHover: (suspend?: boolean) => void;
  _closeInfoCard: () => void;
  _closingWallCm: number | null;
  _cmToUnits: (cm: number) => number;
  _colorPickerLabels: ColorPickerLabels;
  _commitSpace: (id: string, authority?: boolean) => boolean;
  _commitViewModeAtomic: (from: ModeVisualState | null, targetZoom: number) => void;
  _confirmDanger: (request: HpConfirmRequest) => Promise<boolean>;
  _cancelDangerConfirm: () => void;
  _config: CardConfig | undefined;
  /** #774: the content-frame items the card frames a space with (docs/CANVAS.md §4). */
  _contentItems: (space: SpaceModel) => import('./space-geometry').ContentItem[];
  _contourClosed: boolean;
  _curSpaceCfg: any;
  _currentModeVisual: (mode?: HouseplanMode) => ModeVisualState | null;
  _captureModePresentationSource(targetMode?: HouseplanMode): void;
  readonly _modeSceneRevision: number;
  _cursorPt: number[] | null;
  _decorBoxOf: (shape: DecorShape) => DecorBox | null;
  _decorDraft: { kind: "line" | "rect" | "ellipse"; a: number[]; b: number[]; pid: number; } | null;
  _decorEraseConfirm: { id: string; kind: DecorShape["kind"]; } | null;
  _decorImagePalette: DecorAsset | null;
  _decorAssetCatalog: DecorAsset[];
  _decorAssets: Map<string, DecorAsset>;
  _decorAssetBusy: boolean;
  _decorH: number;
  _decorLargeCm: (value: number) => number;
  _decorLargeField: (cm: number) => number;
  _decorList: DecorShape[];
  _decorMove: { id: string; start: number[]; screen: number[]; orig: DecorShape; pid: number; moved: boolean;
    before: SpaceGeometryState | null; selection?: DecorSelectionPress; draft?: PropertiesDecorMove } | null;
  _decorResolvedStyle: (shape?: DecorShape | null) => DecorStyle;
  _decorSel: string | null;
  _decorShapeDialog: DecorShapeDialog | null;
  _decorSmallCm: (value: number) => number;
  _decorSmallField: (cm: number) => number;
  _decorSnapCache: { epoch: number; space: string; height: number; exclude: string; geometry: SnapGeometry; } | null;
  _decorStyle: DecorStyle;
  _decorTextCm: (value: number) => number;
  _decorTextDialog: { id?: string; x: number; y: number; text: string; color: string; opacity: number; angle: string; sizeCm: number; pickerEntity?: string; preserveLegacy?: boolean; } | null;
  _decorTextSelection: { start: number; end: number; };
  _decorTextSizeCm: (shape?: DecorShape | null) => number;
  _decorTool: DecorTool;
  _defPos: Record<string, { x: number; y: number; }>;
  _deviceInbox: DeviceInboxDialogState | null;
  _deviceInboxMemo: { key: string; rows: DeviceInboxRow[]; } | null;
  _deviceInboxReturn: DeviceInboxDialogState | null;
  _devicePresentation: (d: DevItem, showLqi?: boolean) => ResolvedDevicePresentation;
  _devicePositionBusy: boolean;
  _devicePositionHistory: CommandStack<DeviceEditorHistoryState>;
  _devices: DevItem[];
  readonly _renderDevices: readonly DevItem[];
  _dirtyPos: Set<string>;
  _display: (url: string | null | undefined) => string;
  _wallChainSegmentCms: number[];
  _wallChainRedo: Array<{ id: string; point: number[]; cm: number }>;
  _drag: { id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; labelGesture?: object } | null;
  /** #400: device dragging has its own state since #74; `_drag` is null in
   *  the devices mode, so anything excluding "the thing being dragged" there
   *  must read this instead. Only the id is needed by the editor runtime. */
  _deviceDrag: { id: string; spacing?: SpacingMagnet<DevicePlacement> | null; contact?: DeviceContactMagnet | null } | null;
  _deviceContacts: DeviceContactRenderer | undefined;
  _deviceMagnets: boolean;
  _drawWallCm: number | null;
  _drawWallField: string | null;
  _drawWallFieldValue: string;
  _drawWallMaxCm: number;
  _dtBox: { id: string; x: number; y: number; w: number; h: number; } | null;
  _dtDrag: { id: string; kind: "scale" | "rotate"; pid: number; pointerStart: number[]; ax: number; ay: number; r0: number; a0: number; textSizeCm0: number; angle0: number; sgx?: number; sgy?: number; orig?: DecorBox; origShape: DecorShape; before: SpaceGeometryState | null; lineEnd?: 0 | 1; moved: boolean; } | null;
  _dtSel: DecorShape | null;
  _duplicateColumnId: string | null;
  _duplicateColumnTimer: number;
  _editing: boolean;
  _editorChromeMode: "plan" | "devices" | "decor";
  _editorSecondary: EditorSecondaryController;
  _editorSecondaryContextId: string;
  _editorSecondaryCopy: EditorSecondaryCopy;
  _editorSecondaryDialogBlocked: boolean;
  _editorToolbarGroups: readonly EditorToolbarGroup[];
  _effectiveProjection: () => "flat" | "iso";
  _endTabDrag: () => void;
  _errText: (e: any) => string;
  _excluded: Set<string>;
  _fillColors: FillColors;
  _fmtLen: (a: number[], b: number[]) => string;
  _frame: { id: string; model: SpaceModel; layout: unknown; devs: unknown; far: boolean; grow: boolean; rect: Rect; all: Rect; outliers: number; } | null;
  _freeAreas: any[];
  _fullRegistryHass: any;
  _furnPalette: FurniturePaletteSelection | null;
  _furnCategory: string | null;
  _furnPreviewInput: { raw: [number, number]; free: boolean; } | null;
  _furnTouchPending: FurniturePlacementPress | null;
  _gearPtCache: WeakMap<number[][], number[]>;
  _geometryHistory: CommandStack<SpaceGeometryState>;
  _getAuthoritativeConfig: (input?: UndoHass | PlanHost, isCurrent?: () => boolean) => Promise<AuthoritativeConfigResponse>;
  _glowRadiusCm: number;
  _glowRadiusPlaceholder: string;
  _snapPitch: number;
  _snapCm: number;
  _gridPitch: number;
  _haIntegrationVersion: string | null;
  _haSupportApi: number | null;
  _haSupportPackageVersions?: readonly number[];
  readonly _renderDeviceSnapshot: RenderDeviceSnapshot | null;
  readonly _summary?: { supportFacts(): Record<string, unknown> };
  _haDecorAssetsApi: number | null;
  readonly _haModelAssetsApi: number | null;
  readonly _haCoordinateApi: number | null;
  _haRegistry: HaRegistrySnapshot;
  _hasFixedFloor: boolean;
  _hiddenWallDiagnosticCache: { key: string; value: HiddenWallDiagnosticGeometry; } | null;
  _hoverRoom: { space: string; room: RoomCfg; } | null;
  _iconRules: CompiledIconRule[] | undefined;
  _imperial: boolean;
  _importDialog: { floors: (FloorInfo & { checked: boolean; })[]; } | null;
  _importQueue: string[];
  _importTotal: number;
  _infoCard: DevItem | null;
  _innerRoomContour: (space: SpaceModel, roomId: string, openCuts?: number[][], roomWalls?: ReturnType<typeof wallBodiesGeometry>['roomGeom'], multiWallNodes?: MultiWallNodeMap | null | undefined) => number[][] | null;
  _junctionLimitViolations: (config: unknown, spaceId: string,
    sharedGeometry?: JunctionSharedGeometry | null, roomIds?: ReadonlySet<string>) => JunctionLimitViolation[];
  _isVacDev: (d: DevItem) => boolean;
  _kiosk: boolean;
  readonly _kioskHold: { cancel(): void };
  _kioskScale: { icon: number; font: number; };
  _isoEnabled: boolean;
  _lastValidStageSize: [number, number] | null;
  readonly _renderStageSize: readonly [number, number] | null;
  _modeSceneFinishPending: boolean;
  _renderPixelsPerUnit: (view: { w: number }) => number;
  _layout: DeviceLayout;
  readonly _layoutRev: number;
  _logicalViewCenter: () => { x: number; y: number; } | null;
  _markerDialog: (MarkerHeightDraft & { alertSources?: Marker['alert_sources']; moreInfoEntity?: Marker['more_info_entity']; moreInfoTouched?: boolean; moreInfoOpen?: boolean; moreInfoFilter?: string; vacuumTrail?: import('./vacuum-trail-style').VacuumTrailStyle; stateSourceOpen?: boolean; stateSourceFilter?: string; stateSource?: Marker['state_source']; stateSourceTouched?: boolean; devId?: string; uploadId?: string; name: string; binding: string; bindingMode: "virtual" | "ha"; bindingOpen: boolean; showEntities: boolean; bindingFilter: string; icon: string; autoIcon: string; display: DeviceDisplayMode; rippleColor: string; rippleSize: number; size: number; angle: number; tapAction: string; tapActionTouched: boolean; originalHasTapAction: boolean; originalTapAction: string | null | undefined; tapHintAnnouncement: string; toggleEntity: string; toggleEntityTouched: boolean; originalHasToggleEntity: boolean; originalToggleEntity: string | null | undefined; tapTarget: string; tapConfirm: boolean; runFilter: string; controls: string[]; controlsFilter: string; glowRadius: string; glowRadiusBadInput?: boolean; lightRole: "auto" | "always" | "never"; lightRoleTouched: boolean; originalHasIsLight: boolean; originalIsLight: boolean | null | undefined; lightEntity: string; lightEntityTouched: boolean; originalHasLightEntity: boolean; originalLightEntity: string | null | undefined; glowMode: "auto" | "color" | "fixed"; glowColor: string; glowBrightness: number; glowColorDrafted: boolean; glowBrightnessDrafted: boolean; glowTouched: boolean; originalHasGlowColor: boolean; originalGlowColor: { c: string; bri?: number | null; } | null | undefined; valueBadgeEnabled: boolean; valueBadgeSource: ValueBadgeSource | null; valueBadgePosition: ValueBadgePosition; valueBadgeTouched: boolean; originalHasValueBadge: boolean; originalValueBadge: MarkerValueBadge | null | undefined; valueSource: ValueBadgeSource | null; valueSourceTouched: boolean; originalHasValueSource: boolean; originalValueSource: ValueBadgeSource | null | undefined; useClimateTemp: boolean; hideBattery: boolean; hideSignal: boolean; model: string; link: string; description: string; pdfs: PdfRef[]; room: string; roomTouched: boolean; radar: RadarEditorDraft | null; radarEligible: boolean; radarTouched: boolean; radarRemove: boolean; hideFromPlan: boolean; busy: boolean; }) | null;
  _markerPreviewDevicesMemo: { base: readonly DevItem[]; preview: DevItem; devices: readonly DevItem[]; } | null;
  _markerPreviewMemo: { key: string; device: DevItem | null; } | null;
  _markers: Marker[];
  _markup: boolean;
  _maybeRebuildDevices: (createdRooms?: readonly CreatedAreaRoom[]) => void;
  _mergeDialog: RoomMergeDialog | null;
  _mergeSel: string | null;
  _mode: "view" | "plan" | "devices" | "decor";
  _modeTransitionBusy: boolean;
  _modeProjectionSource: 'flat' | 'iso' | null;
  _modeProjectionCrossing: boolean;
  _modeTransitionForceAtomic: boolean;
  _modeTransitionPreparing: boolean;
  _modeTransitionRequest: number;
  _modeTransitionTargetZoom: number;
  _modeTransitionVisual: ModeVisualState | null;
  _model: SpaceModel[];
  _modelCache: { key: string; model: SpaceModel[]; } | null;
  _nameSel: string;
  _newIds: Set<string>;
  _newSyncKey: string;
  _norm: boolean;
  _normPos: (space: string, x: number, y: number) => { s: string; x: number; y: number; };
  _normalizeWalls: (walls: WallEntry[] | null | undefined, cuts: number[][]) => WallEntry[];
  _noteLayoutRev: (r: any) => void;
  _opDrag: OpeningDragState | null;
  _wallUnionGeometry: () => ReturnType<typeof wallBodiesUnionPath>;
  _renderWallBodies: (display: SpaceDisplay, canonical?: boolean) => TemplateResult;
  _opMeasure: OpMeasure | null;
  _openBindingInHa: (binding: string) => void;
  _openCuts: () => number[][];
  _openingAmt: (o: OpeningCfg) => number;
  _openingDialog: OpeningDialogDraft | null;
  _openingDimensionContextCache: { key: string; value: OpeningDimensionContext; } | null;
  _openingEntityAvailable: (eid: string | null | undefined) => boolean;
  _openingFace: (opening: RenderOpening, index: OpeningWallIndex, flipV: boolean) => OpeningFaceOffset;
  _openingHoverCandidate: OpeningPlacementCandidate | null;
  _openingJambBlockCm: number | null;
  _openingPlacementIntervalsCache: { key: string; value: WallInterval[]; } | null;
  _openingPreset: OpeningPlacementPreset | null;
  _openingPresetRevision: number;
  _openingPreview: OpeningPlacementCandidate | null;
  _openingRebindId: string | null;
  _openingWallIndexFor: (space: SpaceModel, openCuts: number[][]) => { key: string; value: OpeningWallIndex; };
  _openingsR: RenderOpening[];
  _optimizeUndoBusy: boolean;
  _panLock: "pan" | "swipe" | null;
  _panStart: { sx: number; sy: number; vx: number; vy: number; } | null;
  _partitionDeleteDialog: { id: string; openings: OpeningCfg[]; } | null;
  _path: number[][];
  _pendingNavMode: "plan" | "devices" | "decor" | null;
  _pendingPhysicalWrites: Map<string, { fingerprint: string; before: SpaceGeometryState; }>;
  _pendingSplit: { roomId: string; mainPoly: number[][]; newPoly: number[][]; } | null;
  _persistLayout: Debounced<() => void>;
  _physicalBodiesCache: { key: string; drafts: number[][][]; partitions: number[][][]; columns: number[][][]; patches: number[][][]; all: number[][][]; readonly rawPatches?: number[][][]; } | null;
  _physicalBodiesR: (space?: SpaceModel | undefined) => number[][][];
  _physicalDialog: { kind: "partition" | "column"; id: string; cm: string; shape?: "square" | "circle"; angle?: string; length?: string; } | null;
  _physicalSel: { kind: "partition" | "column"; id: string; } | null;
  _pinchStart: { dist: number; zoom: number; } | null;
  _planEntityAvailable: (eid: string | null | undefined) => boolean;
  _planHass: any;
  readonly _haIntegrationMetadata: import('./integration-provider').IntegrationMetadataSource | undefined;
  _planSnapGeometryCache: { key: string; value: PlanSnapGeometry; } | null;
  _planSnapHover: { contextKey: string; candidate: PlanSnapCandidate | null; conflicts: PlanSnapEndpoint[]; } | null;
  _planStructuralGeometryCache: { key: string; value: PlanSnapGeometry; } | null;
  _pointerModality: PointerModalityController;
  _pointers: Map<number, { x: number; y: number; }>;
  _pos: (d: DevItem) => { x: number; y: number; };
  _livePos: (d: DevItem) => { x: number; y: number; };
  _persistDevicePlacement(deviceId: string, placement: DevicePlacement | null, related?:DevicePositionState['related'], guard?:import('./device-contact-write').PlacementCommandGuard): Promise<void>;
  _devicePlacementForCanvas(d:DevItem,x:number,y:number,exact?:boolean):DevicePlacement;
  _previewDevicePlacement(deviceId: string, placement: DevicePlacement | null): void;
  _prepareModeTransition: (request: number, from: ModeVisualState, targetMode: HouseplanMode) => void;
  _reducedMotion: boolean;
  _rawPhysicalBodiesR: () => number[][][];
  _regSignature: string;
  _reloadConfigOnly: (force?: boolean, observedRev?: number, afterApplied?: () => void, showToast?: ToastCallback) => Promise<void>;
  _reloadLayoutOnly: () => Promise<void>;
  _roomCo2: (room: RoomCfg, draft?: boolean) => number | null;
  _renderCompass: () => TemplateResult;
  _renderPlanHass: any;
  _resign: () => void;
  _resize: ResizeController<
    ResizePreview, ResizeLiveLabel[], SpaceGeometryState, ResizeWallUnion, ResizeWallArtifact
  >;
  _restoreZoom: () => void;
  _redoDevicePosition: () => void;
  _rlResize: { id: string; space: string; k0: number; cx: number; cy: number; d0: number; labelGesture?: object } | null;
  _roomCenter: (r: RoomCfg) => number[];
  _roomCustomFill: FillColorEntry | null;
  _roomNameColor: FillColorEntry | null;
  _roomDeleteDialog: { roomId: string; name: string; } | null;
  _roomDialog: boolean;
  _roomEditId: string | null;
  _roomFill: "" | "none" | "lqi" | "light" | "temp" | "custom";
  _roomHumSrc: string;
  _roomCo2Src: string;
  _roomSunTransparent: boolean;
  _roomLabelScale: number;
  _roomNameScale: number;
  _roomTempMin: string; _roomTempMax: string; _roomTempSrc: string;
  _roomSrcFilter: string;
  _roomSrcOpen: "temp" | "hum" | "co2" | null;
  _roomWallOpeningInputs: (openings?: readonly RenderOpening[], space?: SpaceModel | undefined) => Array<{ x: number; y: number; angle: number; length: number; }>;
  _rszLimitViolation: JunctionLimitViolation | null;
  _rulesDialog: { rules: IconRule[]; test: string; busy: boolean; } | null;
  _saveConfigDebounced: Debounced<() => void>;
  _saveNav: () => void;
  _savePos: (d: DevItem, x: number, y: number) => void;
  _beginRoomLabelGesture(id: string): object | null | undefined;
  _endRoomLabelGesture(id: string, claim?: object): void;
  _retireStandaloneLayoutWrites?(): void;
  _stageRoomLabelPosition(id: string, position: DeviceLayout[string], claim?: object): void;
  readonly _standaloneLayoutWrite?: unknown;
  _screenToVb: (sx: number, sy: number) => number[];
  _segments: number[][];
  _selId: string | null;
  _sentPos: Map<string, DeviceLayout[string] | null>;
  _serverCfg: ServerConfig | null;
  _serverStorage: boolean;
  _settings: { external_screens?: unknown; exclude_integrations?: string[]; group_lights?: boolean; show_all?: boolean; filter_seeded?: boolean; icon_rules?: { pattern: string; icon: string; }[]; show_room_tooltip?: boolean; show_lqi?: boolean; show_device_battery?: boolean; center_summary?: boolean; moon?: boolean; sun_ray_origin?: SunRayOrigin; zigbee_topology?: { enabled?: boolean; z2m_base_topics?: string[] }; radar?: { version?: 1; show_live?: boolean; [key: string]: unknown }; };
  _terminalFrame: 0 | 1 | 2;
  _settingsDialog: { colors: FillColors; glowRadius: number; glowRadiusInput: string; bgColor: string | null; northDeg: number | null; northDegInput: string; bgMode: "static" | "daynight"; sunRays: boolean; sunRayOrigin: SunRayOrigin; showRoomTooltip: boolean; showLqi: import('./signal-visibility').SignalVisibility; deviceBattery: DeviceBatteryMode; zigbeeTopology: ZigbeeTopologySettings; radarShowLive: boolean; volumetricView: boolean; centerSummary: boolean; moon: boolean; externalScreens?: unknown; busy: boolean; } | null;
  _supportDialog: SupportDialogState | null;
  _showAll: boolean;
  _showHidden: boolean;
  _setShowHidden: (shown: boolean) => void;
  _showToast: (msg: string, id?: string) => void;
  _captureToast?: () => import('./toast-presentation').ToastCallback;
  _toastPresentation: Pick<import('./toast-presentation').ToastPresentation, 'showHint' | 'clearHint'>;
  _signer: ContentSigner;
  _space: string;
  _spaceDialog: SpaceDialogState | null;
  _spaceH: number;
  _spaceModel: () => SpaceModel | undefined;
  _spaceModelById: (id: string | null | undefined) => SpaceModel | undefined;
  _roofWindows: import('./roof-windows').RoofWindowRuntime;
  _spaceWalls: WallEntry[];
  _splitSel: { roomId: string; pts: number[][]; } | null;
  _stageBgHex: () => string;
  _stageEl: HTMLElement | null;
  _stagedDeviceSnapshotToken: number;
  _suppressClick: boolean;
  _swipeStart: { x: number; y: number; id: number; } | null;
  _t: (key: I18nKey, vars?: Record<string, string | number>) => string;
  _undoDevicePosition: () => void;
  _thickWallCuts: () => number[][];
  _tip: { x: number; y: number; title: string; meta: string; lqi?: number | null; temp?: number | null; hum?: number | null; room?: boolean; } | null;
  _toggleConfirmationLines: (intent: ResolvedToggleIntent) => string[];
  _toggleConfirmationStateText: (target: ResolvedToggleTarget) => string;
  _toggleIntent: (device: DevItem, devices?: readonly DevItem[]) => ResolvedToggleIntent | null;
  _toggleMarkerDialogVisibility: () => void;
  _toggleStateText: (entityId: string, fallback: string) => string;
  _tool: MarkupTool;
  _undoKind: "optimize" | "import" | "space_delete" | null;
  _undoPoint: () => void;
  _vacAllCameraCache: { devId: string; candidates: VacSourceCandidate[]; } | null;
  _vacAllCamerasFor: string | null;
  _vacCalConfirm: CalibrationProposal | null;
  _vacEnsureMarker: (d: DevItem) => Marker | null;
  _vacEntity: (d: DevItem) => string | null;
  _vacMapId: (d: DevItem, tele: { mapId: string }, planHass?: any) => string;
  _vacFit: VacuumFit | null;
  _vacOpenAllCameras: (d: DevItem) => void;
  _vacRt: Map<string, { trail: VacPt[]; material: import('./vacuum').VacPath; lastKey: string; lastTs: number; moving: boolean; unavailable?: boolean; jump: boolean; endedTs: number; lastPos: VacPt | null; livePending?: import('./vacuum-live-tail').VacuumLivePending; }>;
  _vacSource: (d: DevItem, planHass?: any) => string | null;
  _vacRuntimeSource: (d: DevItem, planHass?: any) => import('./vacuum-runtime-source').VacuumRuntimeSource; // any-ok: card projection
  _vacObservedMapId: (d: DevItem, source: string) => string | undefined;
  _vacSourceResolution: (d: DevItem, includeAllCameras?: boolean, planHass?: any, includeRobotMaps?: boolean) => VacSourceResolution;
  _vacCandidateStatus: (entityId: string, candidate: VacSourceCandidate | null, planHass?: HouseplanEditorHostPort['_planHass']) => import('./vacuum').VacSourceStatus;
  _vacSrvTrails: import('./vacuum-trail-material').VacuumServerBook;
  _vacTrailFormat: number;
  _vacGeometryCache: import('./vacuum-path-geometry').VacuumPathGeometryCache;
  readonly _vacHistory: import('./vacuum-history').VacuumHistory;
  _vacTrailDiagnostics: (device: DevItem) => import('./vacuum-trail-diagnostics').VacuumTrailDiagnostic;
  _view: { x: number; y: number; w: number; h: number; } | null;
  _viewportGestureDirty: boolean;
  _viewOr: (vb: number[]) => { x: number; y: number; w: number; h: number; };
  _framePercent: (point: readonly number[], view: { x: number; y: number; w: number; h: number }) => [number, number];
  _planScreenDelta: (dx: number, dy: number) => [number, number];
  readonly _rotation: import('./view-frame').PlanRotation;
  _planVisibleRect: (view: { x: number; y: number; w: number; h: number }) => { x: number; y: number; w: number; h: number };
  _virtualLights: VirtualLightSnapshot;
  _visibleDeviceSnapshot: RenderDeviceSnapshot | null;
  _wallDialog: { a: number[]; b: number[]; value: string; roomId: string | null; source: WallThickSource; sx: number; sy: number; } | null;
  _wallFaceBatch: WallFaceBatch | null;
  _wallFaceGraphCache: { key: string; value: WallFaceGraph; }[];
  _wallKeyPitch: number;
  _wallRepairDiagnostic: WallFaceRepairProposal | null;
  _wallThickHover: { segs: number[][]; open: boolean; d: string; } | null;
  _wallUnionCache: { key: string; value: ReturnType<typeof wallBodiesUnionPath>; } | null;
  _wallUnionPool: Map<string, { key: string; value: ReturnType<typeof wallBodiesUnionPath>; }>;
  _writeChain: Promise<void>;
  readonly _layoutIO: LayoutWriteReload;
  _writesPending: number;
  _sendConfigCandidate: (candidate: ServerConfig, contactLayout?:DeviceLayout, acknowledgementCurrent?:()=>boolean, roomLabels?: RoomLabelPositions) => Promise<void>;
  _configWriteGuard: (pendingOnly?: boolean) => () => boolean;
  _coordinateWriteBarrier?(): Promise<void> | undefined;
  _writeConfig: (attempt?: OptimisticAttempt<ServerConfig> | null, showToast?: ToastCallback) => Promise<void>;
  _requestMode: (mode: 'view' | 'plan' | 'devices' | 'decor', animate?: boolean) => Promise<void>;
  _checkOptimizeGeometry: (config: ServerConfig) => OptimizeGeometryPreflightResult;
  _checkSpacePhysicalGeometry: (
    config: ServerConfig,
    spaceId: string,
    captureWallGeometry?: (geometry: ReturnType<typeof wallBodiesGeometry>) => void,
  ) => ReturnType<typeof checkSpacePhysicalGeometry>;
  _primeDrawWallField: () => void;
  _reloadRejectedPhysicalWrite: (showToast?: ToastCallback) => Promise<void>;
  _zoom: number;
  _zoomBySpace: Record<string, number>;
  hass: any;
  isConnected: boolean;
  renderRoot: HTMLElement | DocumentFragment;
  requestUpdate: (name?: PropertyKey, oldValue?: unknown) => void;
  updateComplete: Promise<boolean>;
}

/** Lazily loaded implementation of editor-only interaction and rendering. */
export const EDITOR_RUNTIME_FINGERPRINT = '__HOUSEPLAN_SOURCE_FINGERPRINT__';

export { EDITOR_LANGUAGE_RUNTIME }; // #627: see src/i18n/editor-language.ts

export class HouseplanEditorRuntime {
  private readonly chromeLayouts=new ModeChromeLayouts();
  private cancelChromeIdle:(()=>void)|null=null;
  public modeLayoutFor(mode:HouseplanMode){return this.chromeLayouts.get(this.host._modeChromeKey(this.properties.cardWidth),mode);}
  public async prepareModeLayouts():Promise<void>{
    try {
    const host=this.host;
    if(!host.isConnected||!host._canEdit||host._kiosk||!host._loadOk||!host._norm||!host._spaceModel()||host._modeTransitionBusy)return;
    const key=host._modeChromeKey(this.properties.cardWidth);
    if(this.chromeLayouts.ready(key))return;
    const card=host.renderRoot.querySelector<HTMLElement>('ha-card'),headWidth=host._modeChromeHeaderWidth();
    if(!card||card.clientWidth<=0||headWidth<=0)return;
    const width=card.clientWidth,plans:ModeChromeProbe[]=[];
    for(const mode of ['view','plan','devices','decor'] as const){
      const reserved=this.properties.reservedWidthForMode(mode),header=host._measureModeHeader(mode,headWidth-reserved);
      if(!header)return;
      plans.push({mode,width:width-reserved,header,chromeHeight:0,content:mode==='view'?nothing:mode==='plan'?this._renderMarkupBar():mode==='devices'?this._renderDevicesBar():this._renderDecorBar()});
    }
    await host._prepareModeHeaderSelect(plans.some(plan => plan.header.phase >= PANEL_HEADER_COMPACT_SPACES_PHASE));
    if(key!==host._modeChromeKey(this.properties.cardWidth)||!host.isConnected||host._modeTransitionBusy)return;
    await this.chromeLayouts.prepare(key,card,plans);
    } catch(error) { this.chromeLayouts.clear(); this.chromeLayouts.error=String(error); }
  }
  public scheduleModeLayouts():void{
    const host=this.host;
    if(!host.isConnected||host._mode!=='view'||!host._canEdit||host._kiosk||!host._norm||!host._spaceModel()||host._modeTransitionBusy||this.cancelChromeIdle
      )return;
    // Even a cache-hit key can read lazy font metrics. Resolve it in the idle
    // task after browser layout, never inside the terminal Lit commit.
    const run=()=>{this.cancelChromeIdle=null;void this.prepareModeLayouts();};
    if(typeof requestIdleCallback==='function'){const id=requestIdleCallback(run,{timeout:500});this.cancelChromeIdle=()=>cancelIdleCallback(id);}
    else{const id=setTimeout(run,0);this.cancelChromeIdle=()=>clearTimeout(id);}
  }
  public cancelModeLayouts():void{this.cancelChromeIdle?.();this.cancelChromeIdle=null;this.chromeLayouts.clear();}

  /** Code only: the Select controller/cache remains a distinct lazy graph. */
  public static prepareSceneCode(fresh: boolean, retryNonce: () => string): Promise<void> {
    if (nodeEditorFactory) return Promise.resolve();
    if (nodeEditorLoading) return nodeEditorLoading;
    nodeEditorLoading = (async () => {
      try {
        const module = fresh || nodeEditorFailed
          ? await import(/* @vite-ignore */ (() => {
              const url = new URL('__HOUSEPLAN_NODE_EDITOR_RETRY_ASSET__', import.meta.url);
              url.searchParams.set('hp_retry', retryNonce()); return url.href;
            })()) as typeof import('./wall-node-card-adapter')
          : await import('./wall-node-card-adapter');
        nodeEditorFactory = module.createWallNodeEditor; nodeEditorFailed = false;
      } catch (error) { nodeEditorFailed = true; throw error; }
      finally { nodeEditorLoading = null; }
    })();
    return nodeEditorLoading;
  }

  private _roomFaceCache: { key: string; graph: WallFaceGraph | null;
    masonry: readonly Geom[];
    candidates: Map<string, WallFaceCandidate | null>;
    paths: Map<string, { fillD: string; outlineD: string } | null> } | null = null;
  private _roomFaceHover: { key: string; face: WallFaceCandidate;
    paths: { fillD: string; outlineD: string } } | null = null;

  public readonly keyboardNudge = new KeyboardNudge(this);
  public readonly backupTransfer = new LazyBackupArchiveClient(this.host);
  public readonly deviceStructure = new DeviceStructureHistory(this.host);
  public readonly deviceCopy = new DeviceCopyEditor(this.host, (id, sourceId) => {
    const selected = this.properties.identity;
    if (!selected || selected.objectId !== sourceId && selected.binding !== sourceId) return;
    const device = this.host._devices.find(item => item.id === id);
    if (device) this.properties.selectDevice(device);
  }, {
    settings: (device, current) => this._openMarkerDialog(device, () => current()
      ? this.host._devices.find(item => item.id === device.id && item.space === device.space) || null : null),
    visibility: async (device, hidden) => {
      const row = this._deviceInboxRows().find(item => item.deviceId === device.id || item.markerId === device.id);
      if (row && (hidden ? row.canHide : row.canShow))
        await writeInboxVisibility(this.host, this._inboxBatchDeps(), [row], hidden, false, true);
    },
    remove: async (device, current) => {
      const { deletePlanDevice } = await import('./marker-deletion');
      if (!current()) return;
      await deletePlanDevice(this, device.id, device.marker?.binding ?? (device.bindingKind === 'virtual' ? 'virtual' : `${device.bindingKind}:${device.bindingRef}`));
    },
  }, this.deviceStructure);
  public readonly properties = new PropertiesEditor(this);
  public readonly wallDimensions = new WallSideDimensionEditor(this);
  public readonly externalScreens = new ExternalScreensEditor(this);
  public readonly markerAlerts = new MarkerAlertsEditor(this);
  public readonly decorOrder = new DecorOrderEditor(this);
  public readonly interaction = new EditorInteraction(this);
  public readonly roomMenu = new RoomContextMenu(this);
  public readonly openingMenu = new OpeningContextMenu(this);
  private readonly catalogMenu = new CatalogContextMenu(this);
  public readonly decorLine = new DecorLineDrawing({
    context: () => this.host.isConnected && this.host._mode === 'decor' && this.host._decorTool === 'line'
      && this.host._canEdit && !this.host._kiosk && this.host._curSpaceCfg && this.host.planHost.environment.connected
      ? `${this.host._space}|${this.host._decorH}|${this.host._gridPitch}|${this.host._adoption.adoptionEpoch}` : null,
    blocked: () => this.host._editorSecondaryDialogBlocked,
    current: () => this.host._configWriteGuard(),
    point: event => this._svgPoint(event), snap: (point, type) => this._decorSnap(point, type),
    pitch: () => this.host._snapPitch,
    minimumLength: () => this.host._gridPitch * .5,
    preview: (a, b) => {
      if (a && b) this.host._decorDraft = { kind: 'line', a: [...a], b: [...b], pid: -1 };
      else if (this.host._decorDraft?.kind === 'line' && this.host._decorDraft.pid === -1) this.host._decorDraft = null;
    },
    commit: (a, b, before, after) => {
      this.host._decorDraft = { kind: 'line', a, b, pid: -1 };
      this._decorCommitDraft({ before, after });
      // Select while the draft is terminal, before the continuing live preview.
      this.properties.syncNative();
    },
    queue: run => this._queuePointerMove('decor-line', run),
    cancelQueue: () => this._cancelPointerMove('decor-line'), events: window,
  });
  public readonly physicalGesture: PhysicalBodyGestureRuntime;
  public readonly backdropGesture: BackdropFrameGestureRuntime;
  private _gestureBoundary = false;
  /** The same winning #885 endpoint as the cursor/commit, never a second snap query. */
  private _wallEndGuide: AlignGuide | null = null;
  private _lastGraphEditResult: GraphEditResult<any> | null = null;
  private _chainStartTarget?: TargetPointRef;
  private _chainStartPoint?: import('./plan-graph').GraphPoint;
  private readonly _drawEdgeNodes = new Map<string, { from: string; to: string; toPoint?: import('./plan-graph').GraphPoint }>();
  private _legacyDrawBaseline: { source: string; result: ReturnType<typeof commitWallSegmentModel<ServerConfig>> } | null = null;
  private readonly physicalWriteHistory = new PhysicalWriteHistory();
  public readonly chainExit: EditorChainExit;
  private _navigationIntent = 0;
  public get navigationIntent(): number { return this._navigationIntent; }
  public invalidateEditorNavigation(): void { this._decorRotationInput=null; this._clearRoomFaceHover(); this._cancelOpeningDrag(); this.externalScreens.close(); this.markerAlerts.close(); this.keyboardNudge.retire(); this.decorLine.reset(); this.properties.retireSelection(); this.wallDimensions.retire(); this._navigationIntent++; this.interaction.reset(); this.chainExit.invalidate(); this.deviceCopy.close(); this.decorOrder.close(); this.roomMenu.close(); this.openingMenu.close(); this.catalogMenu.dispose(); this.nodeMove?.cancel(); }
  public get roomSaveBusy(): boolean { return roomSaveBusy(this.host); }
  public readonly roomDeviceDiscovery = new RoomDeviceDiscovery();
  public readonly languageRuntime = EDITOR_LANGUAGE_RUNTIME;
  public readonly stairs = new StairEditorRuntime(this.host as unknown as StairEditorHostPort, {
    select: id => this.properties.select('stair', id),
    beforeDialog: retry => this.properties.beforeIntent(retry, true),
    preferLed: (event, select) => {
      const hit = this.host._planLedAtStair?.(event);
      if (!hit) return false;
      if (select && this.properties.select('led', hit.id, hit.marker)) {
        this.stairs.select(null);
        this.host._ledEditor?.selectPlanNode(hit.id, hit.node);
      }
      return true;
    },
  });
  private _junctionBaselineCache = new Map<string, {
    fingerprint: string; violations: JunctionLimitViolation[];
  }>();
  private _resizePhysicalProof: PhysicalCandidateProof | null = null;
  private _resizePreviewNodes: MultiWallNodeMap | null = null;
  private _resizeBaselineLimits: JunctionLimitViolation[] = [];
  private _resizeAtomMap: (ResizeAtomContext & { snapshot: string }) | null = null;
  private _resizeBaseFrameStable = true;
  /** #814: the bodies' union of one Resize gesture, cleared at its begin and end. */
  readonly rszBodiesUnion = new BodyObstaclesMemo();
  private _supportExpiryTimer?: number;
  private _supportPreviewGeneration = 0;
  private _decorAssetGuardReplace: boolean | null = null;
  public readonly roomGear: RoomGearDragController;
  private readonly wallDialogGesture = new WallThicknessDialogGesture();
  public nodeMove: WallNodeEditor | null = null;
  public readonly modeSceneBuilds = { planStatic: 0, planNodes: 0, planSnap: 0 };
  private readonly _decorImages: DecorImageEditor<SpaceGeometryState | null>;
  // #592: маркерный диалог уехал в src/editors/marker-dialog.ts и обращается
  // к контроллеру оттуда. Остальной класс использует `public _x` — поле
  // следует той же договорённости, а не заводит обёртку ради одного слова.
  public readonly _radarSetup: RadarSetupController;
  /** #642: «Оптимизировать планы» — свой модуль с узким портом; #869: ленивый чанк. */
  public readonly optimizePlans: LazyOptimizePlansDialog;
  public readonly optimizationUndo: PlanOptimizationUndo;
  public constructor(public readonly host: HouseplanEditorHostPort) {
    ensureSettingsDialogStyles(host);
    this.chainExit = new EditorChainExit(request => host._confirmDanger(request), () => host._cancelDangerConfirm());
    // #805: editor-only CSS, adopted at the loader's create() — before install, so before any editor frame.
    if (!adoptEditorStyles(host)) void host.updateComplete.then(() => adoptEditorStyles(host));
    const owner = host;
    this.physicalGesture = new PhysicalBodyGestureRuntime({
      queueTarget: host, space: () => host._spaceModel() ?? null,
      storedGeometry: () => host._curSpaceCfg as ReturnType<PhysicalBodyGesturePort['storedGeometry']>,
      sceneUnitsPerCm: () => RENDER_UNITS_PER_CM,
      point: (event) => this._svgPoint(event), snap: (point) => this._snap(point),
      snapshot: () => this._geometrySnapshot(),
      commit: (key, before, selection) => this._commitPhysicalGeometry(host._t(key), before, [], true,
        selection?.kind === 'partition' ? { kind: 'partitions', ids: [selection.id] } : { kind: 'metadata' }),
      select: (selection) => {
        if (!this.properties.select(selection.kind, selection.id)) return false;
        if (selection.kind === 'contour') return true;
        if (host._physicalSel?.id !== selection.id || host._physicalSel?.kind !== selection.kind) this.keyboardNudge.retire();
        host._physicalSel = selection; return true;
      },
      openDialog: (kind, id) => this._openPhysicalDialog(kind, id),
      toast: (key) => host._showToast(host._t(key), key),
      publish: (phase) => this._publishGesture(phase), now: () => performance.now(),
    });
    this.backdropGesture = new BackdropFrameGestureRuntime({
      rotationHint: () => this.host._t('markup.shift_45'),
      queueTarget: host, plan: () => host._curSpaceCfg as BackdropPlan | null,
      mode: () => host._mode, tool: () => host._decorTool,
      point: (event) => this._svgPoint(event), snap: (point) => this._snap(point),
      gridPitch: () => host._gridPitch, snapshot: () => this._geometrySnapshot(),
      record: (key, before) => this._recordGeometry(host._t(key), before),
      save: () => this._saveConfig(), toast: (key) => host._showToast(host._t(key), key),
      configChanged: () => { host._cfgEpoch++; },
      publish: (phase) => {
        // A retained cancel can leave Lit remembering the previous true class.
        // Re-arm that owner's presentation at its next explicit begin too.
        if (phase === 'begin') host._stageEl?.classList.add('bdgrabbing');
        this._publishGesture(phase);
      },
      formatLength: (a, b) => host._fmtLen(a, b),
      rotationArm: () => this.properties.wide ? this._cssPxToRender(24) : null,
    });
    this.roomGear = new RoomGearDragController({
      mode: () => owner._mode, spaceId: () => owner._space,
      currentRoom: (roomId) => owner._spaceModel()?.rooms.find((room) => room.id === roomId),
      planPoint: (event) => this._svgPoint(event),
      queueMove: (run) => this._queuePointerMove('room-gear', run), flushMove: () => this._flushPointerMove('room-gear'),
      cancelMove: () => this._cancelPointerMove('room-gear'), requestUpdate: () => owner.requestUpdate(),
      openRoom: (room) => this._openRoomEdit(room),
    });
    this._decorImages = new DecorImageEditor(host, {
      decorSnap: (raw, pointerType) => this._decorSnap(raw, pointerType),
      raiseOnSupport: shape => this._raiseDecorAtPlacement(shape),
      geometrySnapshot: () => this._geometrySnapshot(),
      clearFurniturePreview: () => this._clearFurniturePreview(),
      recordGeometry: (name, before) => this._recordGeometry(name, before),
      saveConfig: () => this._saveConfig(),
      saveShape: () => this._decorSaveShape(),
      setGuardReplace: (replace) => { this._decorAssetGuardReplace = replace; },
      furnShiftDetach: () => this._furnShiftDetach(),
      furnPick: (symbol) => this._furnPick(symbol),
      furnFieldValue: (cm) => this._furnFieldValue(cm),
      furnFieldToCm: (value) => this._furnFieldToCm(value),
    });
    this._radarSetup = new RadarSetupController({
      hass: () => host.planHost.capabilities.radar ? host.hass : undefined,
      requestUpdate: () => host.requestUpdate(),
      t: (key, vars) => host._t(key, vars),
      configFromDraft: (draft) => host.planHost.capabilities.radar ? radarConfigFromDraft(draft) : null,
      apply: (radar) => {
        if (host.planHost.capabilities.radar && host._markerDialog) host._markerDialog = {
          ...host._markerDialog, radar, radarEligible: true, radarTouched: true, radarRemove: false,
        };
      },
      confirmDiscard: () => host._confirmDanger(radarDiscardRequest((key) => host._t(key))),
    });
    this.optimizationUndo = new PlanOptimizationUndo(host, () => this._clearGeometryGesture());
    const optimizeSource = () => ({
      configRev: host._cfgRev, layoutRev: host._layoutRev,
      configFingerprint: contentFingerprint(host._serverCfg),
      layoutFingerprint: contentFingerprint(host._layout),
      ownersFingerprint: contentFingerprint({
        revision: host._haRegistry.revision, authoritative: host._haRegistry.authoritative,
        deviceIds: Object.keys(host._haRegistry.devices || {}).sort(),
        entityIds: Object.keys(host._haRegistry.entities || {}).sort(),
        stateIds: Object.keys(host.planHost.environment.states || {}).sort(),
        effectiveAreas: host._devices.map((device) => [device.id, device.virtual, device.area]),
      }),
      connection: host.planHost.authorityKey,
      authorityCurrent: host._configWriteGuard(),
    });
    this.optimizePlans = new LazyOptimizePlansDialog({
      dialog: () => host._alignDialog,
      setDialog: (next) => { host._alignDialog = next; },
      t: (key, vars) => host._t(key, vars),
      planHost: () => host.planHost,
      config: () => host._serverCfg,
      planReady: () => !!host._norm,
      canWrite: () => host.planHost.capabilities.planMaintenance && host._canEdit && !host._kiosk,
      source: optimizeSource,
      layout: () => host._layout,
      integrationVersion: () => host._haIntegrationVersion,
      cardVersion: () => displayVersion(CARD_VERSION),
      requestUpdate: () => host.requestUpdate(),
      showToast: (message, id) => host._showToast(message, id),
      captureToast: () => captureToast(host),
      support: (message) => this._openSupportDialog(message),
      checkGeometry: (config) => host._checkOptimizeGeometry(config),
      referenceContext: (removeLive, removeInvalid) => this._optimizeReferenceContext(removeLive, removeInvalid),
      present: async () => {
        await host.updateComplete;
        await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      },
      clearGeometryGesture: () => this._clearGeometryGesture(),
      commit: (config, layout, guard) => commitPlanOptimization(host, config, layout, guard),
      reloadAfterConflict: () => reloadOptimizePair({
        planHost: host.planHost, source: optimizeSource, layoutIO: host._layoutIO,
        pending: () => host._writesPending > 0 || host._saveConfigDebounced.pending()
          || host._dirtyPos.size > 0 || host._sentPos.size > 0,
        read: (hass, current) => host._getAuthoritativeConfig(hass, current),
        adopt: input => host._adoptAuthoritative(input),
      }),
      ledNote: () => host._ledNote(),
    }, () => langOf(host._presentation, host._config?.language));
    host._editorSecondary = new EditorSecondaryController({
      root: () => host.renderRoot as ShadowRoot,
      requestUpdate: () => host.requestUpdate(),
      updateComplete: () => host.updateComplete,
      clearTip: () => { host._tip = null; },
    });
    host._resize = new ResizeController<
      ResizePreview, ResizeLiveLabel[], SpaceGeometryState, ResizeWallUnion, ResizeWallArtifact
    >();
  }
  public prepareModeWallNodes(
    load: Parameters<WallNodeEditor['prepareTopology']>[0], owns: () => boolean,
  ): Promise<boolean> {
    this._loadNodeMove();
    return this.nodeMove?.prepareTopology(load, owns) ?? Promise.resolve(false);
  }
  private _planNodeInkVisible = false;
  private _renderWallNodes(warm = false): TemplateResult | typeof nothing {
    if ((!warm && this.host._mode !== 'plan') || !this.host._canEdit || this.host._kiosk) {
      this.nodeMove?.cancel(); this._planNodeInkVisible = false; return nothing;
    }
    this._loadNodeMove();
    const nodes = this.nodeMove;
    if (!nodes) return nothing;
    if (!warm) return nodes.render();
    if (this.host._mode !== 'plan' || this.host._tool !== 'select' && nodes.dragging) nodes.cancel();
    const enabled = this.host._mode === 'plan' && this.host._tool === 'select';
    const visible = enabled || this.host._mode !== 'plan' && this.host._modeTransitionBusy && this._planNodeInkVisible;
    this._planNodeInkVisible = visible;
    const view = this.host._viewOr(this.host._baseVb()), language = langOf(this.host._presentation, this.host._config?.language);
    const inputs = [nodes, this.host._floorKey(this.host._space), this.host._renderPixelsPerUnit(view),
      nodes.activePointerId, nodes.preview?.sp, nodes.invalid, nodes.busy,
      this.host._haWallNodeMoveApi, this.host._haPlanGraphApi,
      toolsT(language, 'node_move_hint'), toolsT(language, 'node_move_update_required'),
      toolsT(language, 'node_move_unsupported_junction')];
    return svg`<g opacity=${visible ? '1' : '0'} aria-hidden=${visible ? nothing : 'true'}
      pointer-events=${visible ? 'auto' : 'none'}>
      ${guard(inputs, () => { this.modeSceneBuilds.planNodes++; return nodes.render(false, true); })}
    </g>`;
  }
    /** Writer-only Plan tools expose node menus; handles still require Select. */
  private _loadNodeMove(): void {
    if (this.nodeMove || !this.host.isConnected || !nodeEditorFactory) return;
    try {
      this.nodeMove = nodeEditorFactory<SpaceGeometryState>(this.host, {
        point: ev => this._svgPoint(ev),
        snapshot: space => this._geometrySnapshotFromConfig({ spaces: [space] }, space.id),
        introduced: (config, baseline, id, geometry, baselineGeometry) =>
          this._junctionLimitsIntroduced(config, baseline, id, geometry, undefined, baselineGeometry),
        canShow: id => this.host._canCommitSpace(id),
        show: id => this._showGeometrySpace(id),
        afterPaint:()=>paintHouseplanMeasurements(this.host),
        delete: {
          beforeIntent: retry => this.properties.beforeIntent(retry), navigation: () => this.navigationIntent,
          adjacent: wall => {
            const kind = wall.kind === 'partition' ? 'partition' : 'contour';
            const label = wall.kind === 'partition' ? this.host._t('markup.partition') : this.interaction.text('Contour wall', 'Стена контура');
            return this.interaction.item('adjacent-wall-' + wall.id, label + ' · ' + wall.id, () => {
              if (kind === 'partition' && !this.properties.wide) this._openPhysicalDialog(kind, wall.id);
              else this.selectEditorTarget({ kind, id: wall.id, label });
            });
          },
          blocked: () => !this.host._loadOk || !this.host._norm || this.host._modeTransitionBusy
            || this.host._editorSecondaryDialogBlocked || !!(this.host._panStart || this.host._drag || this.host._rlResize
              || this.host._decorMove || this.host._dtDrag || this.host._path.length || this.host._resize.dragging
              || this.physicalGesture.active || this.backdropGesture.active),
        },
      });
    } catch {
      captureToast(this.host)(this.host._t('toast.geometry_unsafe'), 'toast.geometry_unsafe');
    }
  }
private _publishGesture(phase: 'begin' | 'move' | 'end'): void {
    const boundary = this._gestureBoundary;
    if (phase !== 'move') { this._gestureBoundary = true; this.host._terminalFrame = 0; }
    try { this.host.requestUpdate(); } finally { this._gestureBoundary = boundary; }
  }
public _routeLiveEditorUpdate(name?: PropertyKey, oldValue?: unknown): boolean {
    const gearSpace = this.host._mode === 'plan' ? this.host._spaceModel() : null;
    if (gearSpace) this.roomGear.adoptPlan(gearSpace);
    return !this._gestureBoundary && routeHouseplanEditorUpdate(this.host, name, oldValue);
  }
public _beginResizeBaseFrame(): void {
    // Host intake can schedule Lit directly, bypassing the live-update route.
    // Once the base scene consumes a preview, cancel must repaint stored geometry.
    if (this.host._resize.preview) this._resizeBaseFrameStable = false;
  }
public _commitLiveEditor(deviceId?: string): void {
  this.decorLine.sync();
  commitHouseplanEditor(this.host, deviceId);
  if (this._refreshOpeningDragViewport()) this.host.requestUpdate();
  this.properties.syncNative();
  if (this.host.isConnected) this.nodeMove?.paint();
}
public _disposeLiveEditor(): void { this.decorLine.reset(); this.properties.dispose(); this.optimizationUndo.retire(); this.optimizePlans.retire(); this.wallDialogGesture.dispose(); this.invalidateEditorNavigation(); this.nodeMove?.dispose(); this._radarSetup.reset(); this.roomGear.reset(); this.roomMenu.dispose(); this.openingMenu.dispose(); disposeHouseplanEditor(this.host); }
public _visualCommand<T>(command: () => Promise<T>): Promise<T> { return this.properties.command(command); }
public _cancelRadarSetup(): void { this._radarSetup.interrupt(); }
public async _whenLiveEditorSettled(): Promise<void> {
  // An already queued pointer calculation runs before this continuation.
  // A complete Lit render may also supersede the lightweight frame, and its
  // updated() hook commits that same state before updateComplete resolves.
  await this.host.updateComplete;
  await whenHouseplanEditorSettled(this.host);
}
public _queuePointerMove(key: string, run: () => void): void { queueHouseplanPointerMove(this.host, key, run); }
public _flushPointerMove(key: string): void { flushHouseplanPointerMove(this.host, key); }
public _cancelPointerMove(key?: string): void { cancelHouseplanPointerMove(this.host, key); }
public _help(key: Extract<I18nKey, `${string}.help`>): TemplateResult | typeof nothing {
    const ariaKey = `${key}.aria` as I18nKey;
    const lang = langOf(this.host._presentation, this.host._config?.language);
    if (!hasTranslation(lang, key) || !hasTranslation(lang, ariaKey)) return nothing;
    return html`<hp-help instant data-help-key=${key}
      .text=${t(lang, key)} .ariaLabel=${t(lang, ariaKey)}></hp-help>`;
  }

/** These tails run only after editor installation; keep them out of View. */
public finishWarmModeAdoption(request: number): void {
  finishWarmModeAdoption(this.host as unknown as WarmModeHost, request);
}
public resumeWarmMode(mode: 'view' | 'plan' | 'devices' | 'decor', animate: boolean): void {
  const tool = this.host._tool;
  resumeWarmMode(this.host as unknown as WarmModeHost, mode, () => {
    this.host._setMode(mode, animate, true);
    // A delayed permission answer resumes a session, not an ordinary Plan entry.
    if (mode === 'plan' && this.host._mode === mode) this.host._tool = tool;
  });
}
/** An open room editor implies an installed runtime; View never constructs this payload. */
public warmRoomDraft() {
  const host = this.host;
  return {
    editId: host._roomEditId, fill: host._roomFill, customFill: host._roomCustomFill, nameColor: host._roomNameColor,
    tempMin: host._roomTempMin, tempMax: host._roomTempMax, tempSrc: host._roomTempSrc,
    humSrc: host._roomHumSrc, co2Src: host._roomCo2Src, srcOpen: host._roomSrcOpen, srcFilter: host._roomSrcFilter,
    sunTransparent: host._roomSunTransparent,
    nameScale: host._roomNameScale, labelScale: host._roomLabelScale,
    areaSel: host._areaSel, nameSel: host._nameSel,
    pendingSplit: host._pendingSplit, wallFaceBatch: host._wallFaceBatch,
    path: host._path,
  };
}

/** Natural header height belongs to the loaded editor's mode-layout boundary.
 * Route departure can measure View before Lit has replaced the editor DOM. */
public _modeHeaderHeight(mode: HouseplanMode): number {
    const root = this.host.renderRoot;
    const card = root.querySelector('ha-card[data-hp-mode]');
    const head = root.querySelector('.hdr > .head') as HTMLElement | null;
    if (!card || !head) return 0;
    const previousMode = card.getAttribute('data-hp-mode');
    if (previousMode !== mode) {
      const measured = this.host._panelHeaderNaturalHeight(mode);
      if (measured !== null) return measured;
    }
    const previousHeight = head.style.height;
    try {
      card.setAttribute('data-hp-mode', mode);
      head.style.height = '';
      return head.getBoundingClientRect().height;
    } finally {
      if (previousMode === null) card.removeAttribute('data-hp-mode');
      else card.setAttribute('data-hp-mode', previousMode);
      head.style.height = previousHeight;
    }
  }

public _setMode(mode: 'view' | 'plan' | 'devices' | 'decor', animate = true): void {
    if (mode !== this.host._mode && !this.properties.beforeIntent(() => this._setMode(mode, animate))) return;
    this.invalidateEditorNavigation();
    // A route departure has already happened; it keeps the existing reset
    // contract. Interactive editor navigation must resolve the open draft.
    if (animate && mode !== this.host._mode && !this._guardDraftNavigation(() => this._setMode(mode, animate))) return;
    if (mode !== this.host._mode) { this.host._cancelDangerConfirm(); this.host._ledEditor?.reset(); }
    this.host._endTabDrag();
    this._clearFurniturePreview();
    // A mode command is newer than the editor remembered by a same-route warm
    // remount. Clear it before the same-mode early return: while can_write is
    // pending, Lit may still be presenting the previous editor DOM even though
    // the new instance already fails closed to `view`. Its close button must
    // cancel the deferred editor in one press, not let the server response
    // reopen it and force a second press (#95).
    this.host._pendingNavMode = null;
    const space = this.host._spaceModel();
    if (!space) {
      this.host._cancelModeTransition(false);
      this.host._mode = 'view';
      return;
    }
    if (this.host._kiosk && mode !== 'view') return; // wall devices never edit
    if (this.host._mode === mode) {
      if (!animate && mode === 'view' && this.host._modeTransitionBusy) {
        const from = this.host._currentModeVisual(mode);
        const targetZoom = this.host._modeTransitionTargetZoom;
        this.host._cancelModeTransition(false);
        this.host._commitViewModeAtomic(from, targetZoom);
      }
      return;
    }
    if (this.host._mode === 'devices') this.host._cancelDeviceDrag();
    this.host._bootSoftCancel(); // navigation owns its own short, bounded transition
    if ((mode === 'plan' || mode === 'decor') && !this.host._norm) {
      this.host._showToast(this.host._t('toast.markup_needs_server'), 'toast.markup_needs_server');
      return;
    }
    if (this.host._wallFaceBatch) this._roomDialogCancel();
    if (this.host._mode === 'plan' && this.host._tool === 'draw'
      && !this._finishWallChainForNavigation(() => this._setMode(mode, animate), animate)) return;
    this.host._clearTransientHover(true);
    this.host._cancelDevicePressFeedback();
    const previousMode = this.host._mode;
    const previousProjection = this.host._effectiveProjection();
    const capturedVisual = this.host._currentModeVisual(previousMode);
    // The target toolbar replaces the old editor markup during the hidden
    // measurement frame. Give that incoming content its own coordinate on the
    // shared controller so editor-to-editor switches do not pop abruptly.
    const fromVisual = capturedVisual && previousMode !== 'view' && mode !== 'view'
      ? { ...capturedVisual, toolbarContentOpacity: this.host._reducedMotion ? 1 : 0.35 }
      : capturedVisual;
    this.host._cancelModeTransition(false);
    this.host._captureModePresentationSource(mode);
    this.host._editorSecondary.closeForNavigation();
    // A live decor transform is a transaction. Switching tabs must cancel and
    // restore it, not merely forget its pointer record after the config has
    // already been mutated by move/resize.
    if (this.host._decorMove || this.host._dtDrag || this.backdropGesture.active) this._cancelDecorGesture();
    // Mode changes preserve the painted physical camera, including a rapid
    // retarget. The new frame/available stage only changes its relative zoom.
    const targetZoom = this.host._zoom;
    this.host._mode = mode;
    if (mode === 'view' && previousMode !== 'view') {
      const active = this.host.renderRoot instanceof ShadowRoot ? this.host.renderRoot.activeElement : null;
      if (active instanceof HTMLElement && active.matches('.hpf-nav-item,.hpf-icon-action')) {
        // Escape is handled during window capture. Register the return-focus
        // listener after this same event has passed the shadow root, otherwise
        // it would immediately clear its own suppression.
        queueMicrotask(() => {
          if (this.host._mode === 'view' && this.host.renderRoot instanceof ShadowRoot
            && this.host.renderRoot.activeElement === active) prepareDialogReturnFocus(active);
        });
      }
    }
    if (previousMode === 'plan' && mode !== 'plan') { this.roomGear.reset(); this.nodeMove?.cancel(); }
    if (previousMode === 'devices' && mode !== 'devices') {
      this.host._deviceInbox = null;
      this.host._deviceInboxReturn = null;
      this.host._deviceInboxMemo = null;
    }
    this.host._editorChromeMode = mode === 'view' ? previousMode as 'plan' | 'devices' | 'decor' : mode;
    this.host._modeTransitionTargetZoom = targetZoom;
    const targetProjection = mode === 'view' && this.host._isoEnabled ? 'iso' : 'flat';
    this.host._modeProjectionCrossing = !!fromVisual && animate && !this.host._reducedMotion && previousProjection !== targetProjection;
    this.host._modeProjectionSource = this.host._modeProjectionCrossing ? previousProjection : null;
    const request = ++this.host._modeTransitionRequest;
    if (!animate) {
      // The only non-animated caller is route departure; keep the guard local
      // so a future editor caller cannot accidentally use View geometry.
      if (mode === 'view') {
        this.host._commitViewModeAtomic(fromVisual, targetZoom);
      }
    } else if (fromVisual) {
      this.host._modeTransitionPreparing = true;
      this.host._modeTransitionVisual = fromVisual;
      this.host._prepareModeTransition(
        request, fromVisual, mode,
      );
    } else {
      // A zero-sized stage cannot animate. Keep the functional fallback
      // atomic and publish the exact target as soon as it is measurable.
      this.host._modeTransitionPreparing = false;
      this.host._modeTransitionVisual = null;
      this.host._zoom = targetZoom;
      this.host._view = null;
      requestAnimationFrame(() => {
        if (!this.host.isConnected || request !== this.host._modeTransitionRequest || this.host._mode !== mode) return;
        this.host._applyView(targetZoom);
        this.host.requestUpdate();
      });
    }
    this.host._path = [];
    this._clearPlanSnapHover();
    this._clearOpeningPlacement(true);
    this.host._tool = mode === 'plan'
      ? planEntryTool(space, this.host._serverCfg?.spaces.find(s => s.id === space.id)?.openings)
      : 'draw';
    this.host._mergeSel = null;
    this.host._mergeDialog = null;
    this.host._splitSel = null;
    this.host._pendingSplit = null;
    this.host._selId = null;
    this.host._physicalSel = null;
    this.host._physicalDialog = null;
    this.physicalGesture.resetMove();
    this._rszResetController();
    this.host._tip = null;
    this.host._hoverRoom = null;
    this.host._decorDraft = null;
    this.host._decorSel = null;
    this.host._decorMove = null;
    this.host._backdropDialog = null;
    // Every Background session starts predictably on Select. The image has an
    // explicit tool of its own; only that tool may claim its body or frame.
    this.host._decorTool = 'select';
    this.backdropGesture.reset();
    this.host._dtDrag = null; this._decorRotationInput=null;
    this.host._dtBox = null;
    if (mode === 'plan') this._primeDrawWallField();
    this.host._saveNav();
  }

public _primeDrawWallField(): void {
    if (this.host._drawWallField === null) {
      this.host._drawWallField = cmToField(DRAW_WALL_DEFAULT_CM, this.host._imperial);
    }
  }

public _showPhysicalRange(max = this.host._drawWallMaxCm, min = 0): void {
    this.host._showToast(this.host._t('toast.physical_range', {
      min: cmToField(min, this.host._imperial),
      max: cmToField(max, this.host._imperial),
      unit: this.host._t(this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
    }), 'toast.physical_range');
  }

public _mergeSpacePartitions(sp: any, seedIds?: string[]): number {
    const partitions = (sp?.partitions || []) as PartitionCfg[];
    if (partitions.length < 2) return 0;
    const result = mergeCollinearPartitions(partitions, {
      pitch: GRID_STEP_N,
      seedIds,
      geometry: spaceMergeGeometry(sp),
    });
    if (!result.merged) return 0;
    sp.partitions = result.partitions;
    applyOpeningMoves(sp.openings, sp.partitions, result.openingMoves);
    return result.merged;
}

public _finalizeWallChainPartitions(seedIds: readonly string[]): boolean {
    if (!seedIds.length) return true;
    const sp = this.host._curSpaceCfg;
    const model = this.host._spaceModel();
    const before = this._geometrySnapshot();
    if (!sp || !model || !before) return false;
    const seed = seedIds.map((id) => wallChainLiveSeed(sp, id)).find(Boolean) || null;
    const session = {
      path: this.host._path.map((point) => [...point]),
      chainId: this.host._activeWallChainId,
      ids: [...this.host._activeWallChainPartitionIds],
      cms: [...this.host._wallChainSegmentCms],
      redo: this.host._wallChainRedo.map((item) => ({
        ...item, point: [...item.point],
      })),
      closingCm: this.host._closingWallCm,
    };
    let result;
    try {
      result = finalizeWallChainSpace(
        sp, model, this.host._openCuts(), seedIds,
        {
          pitch: this.host._wallKeyPitch,
          unitsPerCm: RENDER_UNITS_PER_CM,
          coordScale: NORM_W,
        },
      );
    } catch {
      this.host._showToast(this.host._t('toast.geometry_unsafe'), 'toast.geometry_unsafe');
      return false;
    }
    if (!result.report.changed) return true;
    const config = this.host._serverCfg;
    const index = config?.spaces?.findIndex((space) => space.id === before.spaceId) ?? -1;
    if (index < 0) return false;
    config!.spaces[index] = result.space;
    const committed = commitWallChainFinishGeometry(
      this, this.host._t('history.wall_segment'), before, seed,
    );
    if (committed) return true;
    // The common transaction clears gestures on refusal.  A finish failure is
    // fail-closed: keep the visible chain so the requested navigation can be
    // retried after the underlying geometry is fixed.
    this.host._path = session.path;
    this.host._activeWallChainId = session.chainId;
    this.host._activeWallChainPartitionIds = session.ids;
    this.host._wallChainSegmentCms = session.cms;
    this.host._wallChainRedo = session.redo;
    this.host._closingWallCm = session.closingCm;
    return false;
  }

public _finishWallChain(): boolean {
    if (this.host._tool !== 'draw' || this.host._wallFaceBatch || this.host._roomDialog) return true;
    if (!this._finalizeWallChainPartitions(this.host._activeWallChainPartitionIds)) return false;
    this.host._path = [];
    this.host._activeWallChainId = null;
    this.host._activeWallChainPartitionIds = [];
    this.host._wallChainSegmentCms = [];
    this.host._wallChainRedo = [];
    this.host._closingWallCm = null;
    this._clearPlanSnapHover();
    return true;
  }

/** Failed finalization does not authorize deleting or rewriting saved walls. */
public _finishWallChainForNavigation(navigate: () => void, interactive = true): boolean {
    return finishWallChainForNavigation(this, navigate, interactive);
  }

public _activateMarkupTool(tool: MarkupTool): void {
    if (!this.properties.beforeIntent(() => this._activateMarkupTool(tool))) return;
    this.invalidateEditorNavigation();
    if (tool === this.host._tool) return;
    if (!this._guardDraftNavigation(() => this._activateMarkupTool(tool))) return;
    if (this.host._wallFaceBatch) this._roomDialogCancel();
    if (this.host._tool === 'draw' && !this._finishWallChainForNavigation(() => this._activateMarkupTool(tool))) return;
    else this._cancelPath();
    if (this.host._tool === 'resize') {
      if (this.host._resize.dragging) this._rszCancelDrag();
      else this.host._resize.reset();
    }
    this.host._tool = tool;
    this.properties.toolChanged(tool);
    if (tool !== 'select' && tool !== 'stairs') this.stairs.clearSelection();
    if (tool === 'resize') this.host._resize.selectRoom(null);
    if (tool === 'wallthick') this.host._wallDialog = null;
  }

public _limitReached(kind: 'partition' | 'column'): boolean {
    const sp = this.host._curSpaceCfg as any;
    if (!sp) return true;
    const reached = kind === 'partition'
      ? (sp.partitions || []).length >= MAX_PARTITIONS
      : (sp.wall_columns || []).length >= MAX_WALL_COLUMNS;
    if (reached) this.host._showToast(this.host._t('toast.physical_limit'), 'toast.physical_limit');
    return reached;
  }

public _svgPoint(ev: Pick<MouseEvent, 'clientX' | 'clientY'>): number[] {
    const stage = this.host.renderRoot.querySelector('.stage') as HTMLElement;
    const r = stage.getBoundingClientRect();
    return this.host._screenToVb(ev.clientX - r.left, ev.clientY - r.top);
  }

public _snap(p: number[]): number[] {
    const g = this.host._snapPitch;
    return [clampCanvasR(snapToGrid(p[0], g)), clampCanvasR(snapToGrid(p[1], g))];
  }

public _snapDrawPoint(p: number[], lock45 = false): number[] {
    const anchor = this.host._path[this.host._path.length - 1];
    return lock45 && anchor
      ? snapSegment45(anchor, p, this.host._snapPitch, SANE_LIMIT)
      : this._snap(p);
  }

public _planSnapOpeningCuts(space: SpaceModel, openCuts: number[][]): number[][] {
    if (!this.host._openingsR.length) return [];
    const index = this.host._openingWallIndexFor(space, openCuts).value;
    const cuts: number[][] = [];
    for (const input of this.host._roomWallOpeningInputs(this.host._openingsR, space)) {
      const association = resolveOpeningWallAssociation(index, input);
      if (!association.negative && !association.positive) continue;
      const rad = input.angle * Math.PI / 180;
      const dx = Math.cos(rad) * input.length / 2;
      const dy = Math.sin(rad) * input.length / 2;
      cuts.push([input.x - dx, input.y - dy, input.x + dx, input.y + dy]);
    }
    return cuts;
  }

public _planSnapGeometrySnapshot(): { key: string; value: PlanSnapGeometry } {
    const space = this.host._spaceModel();
    if (!space) {
      return { key: `${this.host._space}|empty`, value: { segments: [], endpoints: [] } };
    }
    const key = [
      this.host._space, this.host._cfgEpoch, space.rooms.length, space.partitions.length,
    ].join('|');
    if (this.host._planSnapGeometryCache?.key === key) return this.host._planSnapGeometryCache;
    const zeroCuts = this.host._openCuts();
    const value = buildPlanSnapGeometry({
      space,
      // A zero-thickness wall is still a canonical wall axis and snap target.
      // Only an actual opening removes the presentation interval (#306).
      roomCuts: this._planSnapOpeningCuts(space, zeroCuts),
      partitionCuts: this._partitionOpeningCuts(space),
      epsilon: this.host._gridPitch * 0.0002,
    });
    this.host._planSnapGeometryCache = { key, value };
    return this.host._planSnapGeometryCache;
  }

public _hiddenWallDiagnosticSnapshot(): {
    key: string; value: HiddenWallDiagnosticGeometry;
  } {
    const space = this.host._spaceModel();
    if (!space) {
      return { key: `${this.host._space}|hidden-empty`, value: { segments: [], endpoints: [] } };
    }
    const key = [
      'hidden', this.host._space, this.host._cfgEpoch,
      space.rooms.length, space.partitions.length,
    ].join('|');
    if (this.host._hiddenWallDiagnosticCache?.key === key) {
      return this.host._hiddenWallDiagnosticCache;
    }
    const value = buildHiddenWallDiagnosticGeometry({
      space,
      epsilon: this.host._gridPitch * 0.0002,
    });
    this.host._hiddenWallDiagnosticCache = { key, value };
    return this.host._hiddenWallDiagnosticCache;
  }

public _planStructuralGeometrySnapshot(): { key: string; value: PlanSnapGeometry } {
    const space = this.host._spaceModel();
    if (!space) {
      return { key: `${this.host._space}|structural-empty`, value: { segments: [], endpoints: [] } };
    }
    const key = [
      'structural', this.host._space, this.host._cfgEpoch,
      space.rooms.length, space.partitions.length,
    ].join('|');
    if (this.host._planStructuralGeometryCache?.key === key) {
      return this.host._planStructuralGeometryCache;
    }
    const value = buildPlanSnapGeometry({
      space,
      epsilon: this.host._gridPitch * 0.0002,
    });
    this.host._planStructuralGeometryCache = { key, value };
    return this.host._planStructuralGeometryCache;
  }

public _planSnapContextKey(geometryKey: string): string {
    const first = this.host._path[0];
    const anchor = this.host._path[this.host._path.length - 1];
    return [
      geometryKey, this.host._tool, this.host._path.length, this.host._snapPitch,
      first ? `${first[0]},${first[1]}` : '',
      anchor ? `${anchor[0]},${anchor[1]}` : '',
    ].join('|');
  }

/** Bind the winning visible snap to a named exact target once per click. */
private _drawTarget(candidate: PlanSnapCandidate | null): TargetPointRef | undefined {
    const config = this.host._serverCfg, space = this.host._curSpaceCfg;
    if (!config || !space || !candidate) return undefined;
    if (space.plan_graph) return graphDrawTargetRef(space.plan_graph, candidate);
    // The first geometric write owns migration. This ephemeral baseline only
    // supplies the same stable IDs to the gesture; it is neither adopted nor saved.
    const source = JSON.stringify(config);
    if (this._legacyDrawBaseline?.source !== source)
      this._legacyDrawBaseline = { source, result: commitWallSegmentModel(config) };
    const normalized = this._legacyDrawBaseline.result.config.spaces.find(s => s.id === space.id);
    if (!normalized?.plan_graph) return undefined;
    const geometry = buildPlanSnapGeometry({ space: { rooms: [], partitions: [], plan_graph: normalized.plan_graph }, epsilon: 0 });
    const tolerance = toNumber(PLAN_MICRO_RADIUS) * NORM_W
      + Number.EPSILON * 64 * Math.max(1, ...candidate.point.map(Math.abs));
    const resolved = resolvePlanSnapResult(geometry, candidate.point,
      { tolerance, gridStep: 0, epsilon: 0 });
    return resolved.kind === 'resolved' ? graphDrawTargetRef(normalized.plan_graph, resolved.candidate) : undefined;
  }

public _resolvePlanDrawPoint(
    raw: number[], lock45: boolean,
  ): {
    point: number[]; candidate: PlanSnapCandidate | null;
    conflicts: PlanSnapEndpoint[]; ambiguous: boolean; contextKey: string;
    authoredPoint?: import('./plan-graph').GraphPoint;
  } {
    const snapshot = this._planSnapGeometrySnapshot();
    const anchor = this.host._path[this.host._path.length - 1];
    const closure = this.host._tool === 'draw' && this.host._path.length >= 3
      ? [{ point: this.host._path[0], key: 'closure:first-point' }]
      : [];
    // Accepted segments are immediately part of the canonical partition graph.
    // Keep their intermediate vertices out of ordinary snapping so the active
    // chain cannot snap onto itself. The first vertex is deliberately omitted:
    // once three points exist it remains the explicit contour-closure target.
    const excludedActivePoints = this.host._path.length > 1
      ? this.host._path.slice(1)
      : anchor ? [anchor] : [];
    const options = {
      tolerance: this._cssPxToRender(12),
      distinguishTolerance: this._cssPxToRender(8),
      gridStep: this.host._snapPitch,
      excludePoints: excludedActivePoints,
      extraEndpoints: closure,
      epsilon: this.host._gridPitch * 0.0002,
    };
    const resolution = lock45 && anchor
      ? resolveStrictPlanSnap(snapshot.value, raw, { ...options, anchor })
      : resolvePlanSnapResult(snapshot.value, raw, options);
    const candidate = resolution.kind === 'resolved' ? resolution.candidate : null;
    const snapped = candidate ? [...candidate.point] : this._snapDrawPoint(raw, lock45);
    const point = anchor ? snapNearAxisEndpoint(anchor, snapped) : snapped;
    this._wallEndGuide = null;
    const wallGuideBlocked = !!candidate || resolution.kind === 'ambiguous'
      || !!(lock45 && anchor && point[0] !== anchor[0] && point[1] !== anchor[1]);
    // #885: with no node/axis/closure owner, an exact H/V segment end aligns
    // with a parallel wall end (8 CSS px) before the grid keeps the point.
    const space = this.host._spaceModel();
    const end = !candidate && anchor && space ? alignDrawnWallEnd(anchor, point, raw,
      planWalls(snapshot.value, space), this._cssPxToRender(8), options.epsilon,
      (guide) => { if (!wallGuideBlocked) this._wallEndGuide = guide; }) : point;
    // A nearby topology endpoint loses snap ownership when the drafting rule
    // moves the actually persisted point away from it. Preview and click must
    // describe the exact same geometry (#290).
    const effectiveCandidate = candidate && samePoint(point, candidate.point) ? candidate : null;
    const chainIds=this.host._activeWallChainPartitionIds||[];
    const lastEdge=this._drawEdgeNodes?.get(chainIds[chainIds.length-1] || '');
    // The active gesture already owns its exact endpoint. Pointer movement
    // must not scan the entire graph just to recover that same anchor.
    const anchorPoint=lastEdge?.toPoint||this._chainStartPoint
      ||(this._chainStartTarget?.kind==='independent'?this._chainStartTarget.p:undefined);
    // Near-axis authoring may retire a topology snap. Retain its exact anchor,
    // but do not pretend the retired candidate was produced by the native grid.
    const authoredPoint=!effectiveCandidate?graphDrawGridPoint(end,!candidate?snapped:undefined,this.host._gridPitch,
      anchor&&anchorPoint?{point:anchor,p:anchorPoint}:undefined, this.host._snapCm):undefined;
    return {
      point: end,
      candidate: effectiveCandidate,
      ...(authoredPoint?{authoredPoint}:{}),
      conflicts: resolution.kind === 'ambiguous' ? resolution.conflicts : [],
      ambiguous: resolution.kind === 'ambiguous',
      contextKey: this._planSnapContextKey(snapshot.key),
    };
  }

public _clearPlanSnapHover(clearCursor = true): void {
    this._wallEndGuide = null;
    this.host._planSnapHover = null;
    this._syncPlanSnapActiveMarker(null);
    this._syncPlanSnapConflictMarkers([]);
    if (clearCursor) this.host._cursorPt = null;
  }

public _samePt(a: readonly number[], b: readonly number[]): boolean {
    return samePoint(a, b);
  }

public _rollbackRejectedPhysicalWrites(
    entries: Array<[string, { fingerprint: string; before: SpaceGeometryState }]>,
    proof = false,
  ): boolean {
    if (!this.host._serverCfg || !entries.length) return false;
    let restored = false;
    for (const [spaceId, attempt] of entries) {
      const pending = this.host._pendingPhysicalWrites.get(spaceId);
      // A delayed refusal cannot own a newly started physical transaction.
      if (!pending || pending.before !== attempt.before) continue;
      const live = this._geometrySnapshot(spaceId);
      if (!live) continue;
      restored = this._restoreGeometryStateInConfig(this.host._serverCfg,
        physicalRollbackState(live, pending.before)) || restored;
      restoreRoomLabelPositions(this.host._layout, this.physicalWriteHistory.roomLabels(pending.before));
      this.physicalWriteHistory.reject(this.host._geometryHistory, pending.before, proof);
      this.host._pendingPhysicalWrites.delete(spaceId);
    }
    if (!restored) return false;
    this._clearGeometryGesture();
    this.host._cfgEpoch++;
    this.host._modelCache = null;
    this.host._wallUnionCache = null;
    this.host._physicalBodiesCache = null;
    this.host._frame = null;
    this.host._regSignature = '';
    this.host._adoption.refreshConfigFingerprint();
    this.host._maybeRebuildDevices();
    this.host.requestUpdate();
    return true;
  }

public async _reloadRejectedPhysicalWrite(showToast = captureToast(this.host)): Promise<void> {
    const queued = this.host._writeChain;
    await queued.catch(() => undefined);
    await this.host._reloadConfigOnly(true, undefined, undefined, showToast);
  }

/** Keep #842's column normalization after the no-removal check. */
private _prepareCandidateWithIntactGeometry(config: ServerConfig): ServerConfig {
    normalizeLegacyGeometryInPlace(config, true);
    return canonicalizeConfigWrite(config);
  }

public _prepareConfigCandidate(config: ServerConfig): ServerConfig {
    return findGeometryRemoval(config) ? canonicalizeConfigWrite(config) : this._prepareCandidateWithIntactGeometry(config);
  }

public _writeConfig(attempt: OptimisticAttempt<ServerConfig> | null = null, candidateCurrent?: () => boolean, acknowledgementCurrent?:()=>boolean, showToast = captureToast(this.host), appendedPositions?: DeviceLayout): Promise<void> {
    this.host._writesPending++;
    const isCurrent = this.host._configWriteGuard?.() ?? (() => true);
    const ownsPending = this.host._configWriteGuard?.(true) ?? (() => true);
    this.host._writeChain = enqueueSerializedWrite(this.host._writeChain, async () => {
      const recheck = this.host._coordinateWriteBarrier?.();
      if (recheck) await recheck;
      if (!isCurrent()) throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
      if (candidateCurrent && !candidateCurrent()) throw Object.assign(new Error('candidate changed before dispatch'), { code: 'conflict' });
      if (!this.host._serverCfg) return;
      // #842 K2: R is judged on the config as handed over; refusal sends nothing, touches nothing.
      const removal = findGeometryRemoval(this.host._serverCfg);
      if (removal) throw refuseGeometryWrite(this, removal);
      const liveFingerprint = contentFingerprint(this.host._serverCfg);
      const candidate = this._prepareCandidateWithIntactGeometry(this.host._serverCfg);
      const candidateFingerprint = contentFingerprint(candidate);
      if (attempt && liveFingerprint === attempt.attemptedFingerprint) Object.assign(attempt, { revision: this.host._cfgRev, attempted: candidate, attemptedFingerprint: candidateFingerprint });
      const strictEntries = [...this.host._pendingPhysicalWrites.entries()];
      const strictCommands = strictEntries.map(([, accepted]) => this.physicalWriteHistory.capture(accepted.before));
      const roomLabelKeys = [...new Set(strictEntries.flatMap(([, accepted]) =>
        Object.keys(this.physicalWriteHistory.roomLabels(accepted.before))))];
      const roomLabels = roomLabelKeys.length ? captureRoomLabelPositions(this.host._layout, roomLabelKeys) : undefined;
      if (roomLabels) {
        // A layout-only refresh can still contain the last position of a room
        // removed by this pending gesture. Its topology intent owns null even
        // then; otherwise the server would refuse an attempted dead-label restore.
        const liveLabels = new Set(candidate.spaces.flatMap(space => (space.rooms || []).map((room: RoomCfg) => 'rl_' + room.id)));
        for (const key of roomLabelKeys) if (!liveLabels.has(key)) roomLabels[key] = null;
      }
      for (const [spaceId, accepted] of strictEntries) {
        const candidateSpace = candidate.spaces.find((space) => space.id === spaceId);
        const exactFingerprint = spacePhysicalGeometryFingerprint(candidateSpace);
        if (exactFingerprint === accepted.fingerprint) continue;
        let safe = false, proof = false;
        try { safe = this.host._checkSpacePhysicalGeometry(candidate, spaceId).ok; proof = !safe; } catch { safe = false; }
        if (!safe) {
          this._rollbackRejectedPhysicalWrites([[spaceId, accepted]], proof);
          showToast(this.host._t('toast.geometry_unsafe'), 'toast.geometry_unsafe');
          throw Object.assign(new Error('unsafe wall geometry'), { code: 'geometry-unsafe' });
        }
        accepted.fingerprint = exactFingerprint;
      }
      // Do not replace the reactive root merely because the pure helper
      // returned a clone. Besides an unnecessary render, that used to expose
      // unrelated write-time cleanup as a visual change (#224 review H1).
      // A real coordinate change still adopts the exact object sent below;
      // willUpdate owns the corresponding geometry-epoch bump.
      this.host._adoption.stageConfigCandidate(candidate);
      const discoveryWrite = appendedPositions ? undefined : this.roomDeviceDiscovery?.prepare(candidate);
      try {
        const contactLayout=appendedPositions ?? (discoveryWrite?.placements.length ? undefined
          : await contactConfigPatch(this.host,discoveryWrite?.config || candidate));
        const recheck = this.host._coordinateWriteBarrier?.();
        if (recheck) await recheck;
        if (!isCurrent()) throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
        if (candidateCurrent && !candidateCurrent()) throw Object.assign(new Error('candidate changed before dispatch'), { code: 'conflict' });
        await this.host._sendConfigCandidate(discoveryWrite?.config || candidate,contactLayout,acknowledgementCurrent,roomLabels);
      } catch (error) {
        if (!isCurrent()) throw error;
        if (discoveryWrite?.placements.length) {
          this.roomDeviceDiscovery.reject(discoveryWrite);
          this.host._newSyncKey = '';
          this.host._regSignature = '';
        }
        const rolledBack = this._rollbackRejectedPhysicalWrites(strictEntries);
        if (!rolledBack) throw error;
        // HA normally rejects with an Error-like object, but integrations and
        // test doubles may reject with a string.  Never lose the rollback tag:
        // the caller still has to schedule an authoritative re-read after the
        // synchronous, fail-closed restoration (#314).
        const failure: any = error && typeof error === 'object'
          ? error : Object.assign(new Error(String(error)), { cause: error });
        failure.physicalGeometryRolledBack = true;
        throw failure;
      }
      if (discoveryWrite) this.roomDeviceDiscovery.accept(discoveryWrite, this.host._serverCfg);
      for (const [index, [spaceId, accepted]] of strictEntries.entries()) {
        const pending = this.host._pendingPhysicalWrites.get(spaceId);
        const nextBaseline = pending?.before === accepted.before && pending.fingerprint !== accepted.fingerprint
          ? this._geometrySnapshotFromConfig(candidate, spaceId) : null;
        if (nextBaseline && pending) {
          const markerIds = this.physicalWriteHistory.roomReferenceIds(accepted.before);
          if (markerIds.length) nextBaseline.roomReferences = captureMarkerRoomReferences(candidate.markers || [], markerIds);
          const labelKeys = Object.keys(this.physicalWriteHistory.roomLabels(accepted.before));
          if (labelKeys.length) nextBaseline.roomLabelPositions = captureRoomLabelPositions(
            this.host._adoption.snapshot(null)?.layout || this.host._layout, labelKeys);
          // The next refusal owns only work newer than this accepted send, not
          // its old physical baseline. Keep the newer live candidate untouched.
          this.host._pendingPhysicalWrites.set(spaceId, { ...pending, before: nextBaseline });
        }
        this.physicalWriteHistory.accept(accepted.before, strictCommands[index], nextBaseline || undefined);
        if (pending?.before === accepted.before && pending.fingerprint === accepted.fingerprint)
          this.host._pendingPhysicalWrites.delete(spaceId);
      }
    });
    const mine = this.host._writeChain.finally(() => { if (ownsPending()) this.host._writesPending--; });
    // keep the chain itself unadorned so the next link waits for the write only
    return mine;
  }

public _saveConfig(): void {
    this.host._cfgEpoch++;
    this.host._saveConfigDebounced();
  }

/** Numerical planning carrier inside an explicit topology command, never a writer/read model. */
private _structuralDraftModel(): SpaceModel | undefined {
    const config = this.host._serverCfg, space = this.host._curSpaceCfg;
    if (!config || !space) return undefined;
    return spaceModels({ ...config, spaces: [{ ...space, plan_graph: undefined }] })[0];
  }

public _geometrySnapshotFromConfig(config: any, spaceId: string): SpaceGeometryState | null {
    const sp = config?.spaces?.find((s: any) => s.id === spaceId);
    if (!sp) return null;
    const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
    const plan_transform: SpaceGeometryState['plan_transform'] = {};
    for (const key of ['plan_x', 'plan_y', 'plan_scale', 'plan_scale_x', 'plan_scale_y', 'plan_angle', 'plan_opacity'] as const) {
      if (sp[key] !== undefined) plan_transform[key] = sp[key];
    }
    return {
      spaceId,
      ...(sp.plan_graph ? { plan_graph: copy(sp.plan_graph) } : {}),
      rooms: copy(sp.rooms || []),
      ...(Array.isArray(sp.openings) ? { openings: copy(sp.openings) } : {}),
      ...(Array.isArray(sp.walls) ? { walls: copy(sp.walls) } : {}),
      ...(Array.isArray(sp.wall_segments) ? { wall_segments: copy(sp.wall_segments) } : {}),
      ...(Array.isArray((sp as any).open_spans)
        ? { open_spans: copy((sp as any).open_spans) }
        : {}),
      ...(Array.isArray((sp as any).partitions)
        ? { partitions: copy((sp as any).partitions) }
        : {}),
      ...(Array.isArray((sp as any).wall_columns)
        ? { wall_columns: copy((sp as any).wall_columns) }
        : {}),
      ...(Array.isArray(sp.roof_windows) ? { roof_windows: copy(sp.roof_windows) } : {}),
      ...(Array.isArray(sp.decor) ? { decor: copy(sp.decor) } : {}), ...(Array.isArray(sp.stairs) ? { stairs: copy(sp.stairs) } : {}),
      plan_transform,
    };
  }

public _geometrySnapshot(spaceId = this.host._space): SpaceGeometryState | null {
    return this._geometrySnapshotFromConfig(this.host._serverCfg, spaceId);
  }

public _recordGeometry(name: string, before: SpaceGeometryState | null, decorLineSession?: DecorLineSession): void {
    if (!before) return;
    const after = this._geometrySnapshot(before.spaceId);
    if (!after || JSON.stringify(before) === JSON.stringify(after)) return;
    if (!decorLineSession) this.decorLine.reset();
    if (decorLineSession) after.decorLineSession = decorLineSession;
    if (before.wallChainSeedIds) {
      after.wallChainSeedIds = [...this.host._activeWallChainPartitionIds];
    }
    if (before.roomReferences) {
      after.roomReferences = captureMarkerRoomReferences(
        this.host._serverCfg?.markers || [],
        before.roomReferences.map((reference) => reference.markerId),
      );
    }
    if (before.roomLabelPositions) after.roomLabelPositions = captureRoomLabelPositions(
      this.host._layout, Object.keys(before.roomLabelPositions));
    const command = { name, before, after };
    this.host._geometryHistory.push(command);
    if (physicalHistoryChanged(before, after))
      this.physicalWriteHistory.record(this.host._pendingPhysicalWrites.get(before.spaceId)?.before || before, command);
    else {
      const pending = this.host._pendingPhysicalWrites.get(before.spaceId);
      if (pending) this.physicalWriteHistory.recordPresentation(pending.before, command);
    }
    this.host.requestUpdate();
  }

public _restoreGeometryStateInConfig(
    config: any, state: SpaceGeometryState, preserveIdentityHints = false,
  ): boolean {
    const sp = config?.spaces?.find((space: { id: string }) => space.id === state.spaceId);
    if (!sp) return false;
    const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
    const oldRooms = new Map((sp.rooms || []).map((room: RoomCfg) => [room.id, room]));
    sp.rooms = copy(state.rooms);
    if (preserveIdentityHints) {
      for (const room of sp.rooms) {
        const old: any = oldRooms.get(room.id);
        if (!Array.isArray(room.wall_ids) && Array.isArray(old?.wall_ids)
            && old.wall_ids.length === room.poly?.length) room.wall_ids = copy(old.wall_ids);
      }
    }
    const assign = (key: 'plan_graph' | 'openings' | 'walls' | 'wall_segments' | 'open_spans'
      | 'partitions' | 'wall_columns' | 'decor' | 'stairs' | 'roof_windows', value: unknown): void => {
      if (value !== undefined) (sp as any)[key] = copy(value);
      else if (!(preserveIdentityHints && key === 'wall_segments')) delete (sp as any)[key];
    };
    const oldOpenings = new Map((sp.openings || []).map((opening: any) => [opening.id, opening]));
    assign('plan_graph', state.plan_graph);
    assign('openings', state.openings);
    assign('walls', state.walls);
    assign('wall_segments', state.wall_segments);
    assign('open_spans', state.open_spans);
    assign('partitions', state.partitions);
    assign('wall_columns', state.wall_columns);
    assign('decor', state.decor); assign('stairs', state.stairs);
    assign('roof_windows', state.roof_windows ?? (sp.roof_windows?.length ? [] : undefined));
    if (preserveIdentityHints) {
      for (const opening of sp.openings || []) {
        const old: any = oldOpenings.get(opening.id);
        if (!opening.host && old?.host?.kind === 'wall') opening.host = copy(old.host);
      }
    }
    for (const key of ['plan_x', 'plan_y', 'plan_scale', 'plan_scale_x', 'plan_scale_y', 'plan_angle', 'plan_opacity'] as const)
      delete (sp as any)[key];
    Object.assign(sp, copy(state.plan_transform || {}));
    if (state.roomReferences) {
      config.markers ||= [];
      restoreMarkerRoomReferences(config.markers, state.roomReferences);
    }
    return true;
  }

/** #883: 'state' — the snapshot cannot be canonicalized; a non-model exception is no verdict and propagates. */
public _canonicalWallChainHistoryState(state: SpaceGeometryState): SpaceGeometryState | 'state' {
    if (this.host._activeWallChainId || !state.wallChainSeedIds?.length) return state;
    const candidate = JSON.parse(JSON.stringify(this.host._serverCfg));
    if (!this._restoreGeometryStateInConfig(candidate, state)) return 'state';
    const commit = (config: ServerConfig): ServerConfig | null => {
      try { return commitWallSegmentModel(config).config; }
      catch (error) { if (error instanceof WallSegmentModelError) return null; throw error; }
    };
    const committed = commit(candidate);
    const raw = committed?.spaces?.find((space: { id: string }) => space.id === state.spaceId);
    const model = committed && selectSpaceModelById(spaceModels(committed), state.spaceId);
    if (!committed || !raw || !model) return 'state';
    const result = finalizeWallChainSpace(
      raw,
      model,
      geometryOpenCuts(raw, model, GRID_PITCH, NORM_W),
      state.wallChainSeedIds,
      {
        pitch: GRID_STEP_N,
        unitsPerCm: RENDER_UNITS_PER_CM,
        coordScale: NORM_W,
      },
    );
    const index = committed.spaces.findIndex((space) => space.id === state.spaceId);
    committed.spaces[index] = result.space;
    // The finalizer can replace partitions with authoritative wall segments.
    // Cross that model boundary once more before recording the history state,
    // exactly as the production finish transaction does.  Otherwise a Redo
    // could restore the pre-commit carrier representation and Optimize would
    // find work immediately afterwards.
    const finalized = commit(committed);
    const normalized = finalized && this._geometrySnapshotFromConfig(finalized, state.spaceId);
    if (!normalized) return 'state';
    normalized.wallChainSeedIds = [...state.wallChainSeedIds];
    if (state.roomReferences) normalized.roomReferences = JSON.parse(JSON.stringify(state.roomReferences));
    if (state.roomLabelPositions) normalized.roomLabelPositions = structuredClone(state.roomLabelPositions);
    return normalized;
  }

public _restoreGeometryStateLocal(state: SpaceGeometryState): boolean {
    if (!this._restoreGeometryStateInConfig(this.host._serverCfg, state)) return false;
    if (state.roomLabelPositions) restoreRoomLabelPositions(this.host._layout, state.roomLabelPositions);
    this.host._cfgEpoch++;
    this.host._modelCache = null;
    // Content keys select this floor's restored geometry; foreign LRU entries remain warm.
    this.host._frame = null;
    this.host.requestUpdate();
    return true;
  }

public _wallModelBlockerLabel(error: unknown): string {
    const reason = error instanceof WallSegmentModelError ? error.reason : 'invalid-room';
    return this.host._t(`wall_model.reason.${reason}`);
  }

public _hasLegacyZeroWallFields(config: any = this.host._serverCfg): boolean {
    return (config?.spaces || []).some((space: { open_spans?: unknown[]; rooms?: RoomCfg[] }) => (
      (Array.isArray(space?.open_spans) && space.open_spans.length > 0)
      || (space?.rooms || []).some((room: RoomCfg) => (
        Array.isArray(room?.open_to) && room.open_to.length > 0
      ))
    ));
  }

public _showWallModelMigrationBlocked(error: unknown): void {
    const key = this._hasLegacyZeroWallFields()
      ? 'toast.zero_wall_migration_blocked'
      : 'toast.wall_model_migration_blocked';
    this.host._showToast(this.host._t(key, { reason: this._wallModelBlockerLabel(error) }), key);
  }

public _limitSegmentsOf(space: any): LimitSegment[] {
    const segments: LimitSegment[] = [];
    for (const segment of (space?.wall_segments || [])) {
      if (segment?.a && segment?.b) {
        segments.push({
          id: String(segment.id || ''), a: segment.a, b: segment.b, cm: Number(segment.cm),
        });
      }
    }
    for (const partition of (space?.partitions || [])) {
      if (partition?.a && partition?.b) {
        segments.push({
          id: String(partition.id || ''), a: partition.a, b: partition.b, cm: Number(partition.cm),
        });
      }
    }
    return segments;
  }

public _junctionLimitViolations(
    config: unknown, spaceId: string,
    /** #330 §4.7: an already computed masonry pass of THIS config (e.g. the
     * resize preflight's artifact) — the union is never paid twice. */
    sharedGeometry?: JunctionSharedGeometry | null,
    roomIds?: ReadonlySet<string>,
  ): JunctionLimitViolation[] {
    const space = ((config as { spaces?: Array<{ id?: unknown }> } | null)?.spaces || [])
      .find((item) => item?.id === spaceId);
    return space ? junctionLimitViolations(
      config, spaceId, this._limitSegmentsOf(space), sharedGeometry, roomIds,
    ) : [];
  }

public _junctionLimitLabel(violation: JunctionLimitViolation): string {
    const round = (value: number) => String(Math.round(value * 10) / 10);
    return this.host._t(`junction.limit_${violation.rule}` as I18nKey, {
      actual: round(violation.actual), limit: round(violation.limit),
    });
  }

public _junctionLimitsIntroduced(
    candidate: ServerConfig, previousConfig: ServerConfig, spaceId: string,
    candidateGeometry?: JunctionSharedGeometry | null,
    affectedRoomIds?: readonly string[],
    baselineGeometry?: JunctionSharedGeometry,
  ): JunctionLimitViolation[] {
    // The baseline must be the previous document AS THE CANDIDATE SEES IT: a
    // legacy space carries no wall catalogue at all, so comparing it raw with
    // a migrated candidate reported every inherited short segment as new and
    // refused legitimate resizes of real plans. Both sides therefore cross
    // the same identity barrier first. Current-version documents are already
    // materialized, while legacy documents cross that barrier once.
    const affected = affectedRoomIds?.length ? new Set(affectedRoomIds) : undefined;
    let inherited: JunctionLimitViolation[] | undefined;
    const previousSpace = (previousConfig.spaces || [])
      .find((space) => space?.id === spaceId);
    let fingerprint = '';
    try { fingerprint = spacePhysicalGeometryFingerprint(previousSpace); }
    catch { fingerprint = ''; }
    const cacheKey = Number(previousConfig.model_version || 0) + '|' + this.host._cfgRev + '|' + fingerprint;
    for (const id of this._junctionBaselineCache.keys())
      if (!this.host._serverCfg?.spaces.some(space => space.id === id)) this._junctionBaselineCache.delete(id);
    const cached = !affected ? this._junctionBaselineCache.get(spaceId) : undefined;
    if (cached && fingerprint && cached.fingerprint === cacheKey) {
      inherited = cached.violations;
    }
    if (!inherited) {
      try {
        const baseline = Number(previousConfig?.model_version || 0) >= WALL_SEGMENT_MODEL_VERSION
          ? previousConfig
          : commitWallSegmentModel(previousConfig).config;
        inherited = this.host._junctionLimitViolations(
          baseline, spaceId, affected ? null : baselineGeometry, affected,
        );
      } catch {
        // An unmigratable baseline proves nothing about inheritance; never
        // refuse the write on that basis.
        return [];
      }
      if (!affected && previousConfig && typeof previousConfig === 'object' && fingerprint) {
        this._junctionBaselineCache.set(spaceId, {
          fingerprint: cacheKey, violations: inherited,
        });
      }
    }
    let next: JunctionLimitViolation[] = [];
    let comparison = inherited;
    try {
      next = this.host._junctionLimitViolations(candidate, spaceId, candidateGeometry, affected);
      if (affected) comparison = inherited.filter(
        (item) => item.rule !== 'clearance' || affected.has(item.subject),
      );
    }
    catch {
      // #331 §2.5: candidate judgment fails closed; only an unprovable
      // baseline above is allowed to fail open.
      return [{ rule: 'check_failed', subject: spaceId, actual: 0, limit: 0 }];
    }
    const introduced = increasedViolations(next, comparison);
    if (!introduced.some(item => item.rule === 'length')) return introduced;
    const baseline = Number(previousConfig.model_version || 0) >= WALL_SEGMENT_MODEL_VERSION
      ? previousConfig : commitWallSegmentModel(previousConfig).config;
    const oldSpace = baseline.spaces.find(space => space.id === spaceId);
    const newSpace = candidate.spaces.find(space => space.id === spaceId);
    const removal = oldSpace && newSpace && removesOnlySourceLimitSegments(
      this._limitSegmentsOf(oldSpace), this._limitSegmentsOf(newSpace), oldSpace, newSpace,
    );
    return introduced.filter(item => !removal || item.rule !== 'length');
  }

public _commitPhysicalGeometry(
    name: string,
    before: SpaceGeometryState | null,
    _additionalAuthoredPoints: readonly (readonly number[])[] = [],
    recordHistory = true,
    intent: StructuralEditIntent = { kind: 'metadata' },
  ): boolean {
    this._lastGraphEditResult = null;
    if (!before || !this.host._serverCfg) return false;
    const liveCandidate = this.host._serverCfg;
    // The public guard already selects one space internally.  Give it the
    // bounded carrier as well so a writer finish cannot accidentally make a
    // future preflight implementation inspect unrelated floors (#477/#461).
    const liveSpace = liveCandidate.spaces.find((space) => space.id === before.spaceId);
    if (!liveSpace || spacePhysicalGeometryFingerprint(before)
        === spacePhysicalGeometryFingerprint(liveSpace)) return false;
    let committedCandidate: ServerConfig;
    let historyBefore = before;
    let graphEdit: GraphEditResult<any> | null = null;
    let candidateProof: PhysicalCandidateProof | null = null;
    const resizeProof = this._resizePhysicalProof;
    let labelCandidate: ReturnType<typeof roomTopologyLayoutCandidate> | undefined;
    this._resizePhysicalProof = null;
    try {
      // Prepared graph previews also retain independent column geometry.
      assertFiniteColumnInputs(liveSpace);
      // The baseline precedes the gesture. First legacy normalization must not
      // consume the edited carrier or lose the gesture during server adoption.
      const baselineSource = structuredClone(liveCandidate);
      if (!this._restoreGeometryStateInConfig(baselineSource, before))
        throw new WallSegmentModelError('invalid-room', before.spaceId);
      const legacy = Number(baselineSource.model_version || 0) < WALL_SEGMENT_MODEL_VERSION;
      const migration = legacy ? (this._legacyDrawBaseline?.source === JSON.stringify(baselineSource)
        ? this._legacyDrawBaseline.result : commitWallSegmentModel(baselineSource)) : null;
      const baseline = migration?.config || baselineSource;
      const baseSpace = baseline.spaces.find(space => space.id === before.spaceId)!;
      if (legacy) {
        historyBefore = this._geometrySnapshotFromConfig(baseline, before.spaceId) || before;
        historyBefore.wallChainSeedIds = before.wallChainSeedIds;
        historyBefore.roomReferences = before.roomReferences;
      }
      let editedSpace: any;
      if (intent.kind === 'prepared') {
        if (JSON.stringify(baseSpace.plan_graph) !== JSON.stringify(intent.base)
            || !validateGraph(liveSpace.plan_graph).ok) throw new Error('stale-graph-preview');
        editedSpace = projectGraphSpace(liveSpace, liveSpace.plan_graph!).space;
      } else {
        graphEdit = commitGraphEditResult(baseSpace, liveSpace, intent,
          legacy ? { ...baselineSource.spaces.find(space => space.id === before.spaceId),
            graphMapping: migration?.graphMappings?.get(before.spaceId) } : undefined);
        editedSpace = graphEdit.space;
      }
      // The accepted legacy baseline already materialized every draft edge.
      // The live gesture still carries its raw source key; do not reintroduce it
      // when projecting that gesture onto the migrated graph.
      if (legacy) delete editedSpace.room_drafts;
      if (intent.kind === 'delete-room' || intent.kind === 'merge-rooms') labelCandidate = roomTopologyLayoutCandidate(
        baseSpace, editedSpace, this.host._layout);
      committedCandidate = { ...baseline, ...liveCandidate, model_version: WALL_SEGMENT_MODEL_VERSION,
        spaces: baseline.spaces.map(space => space.id === before.spaceId ? editedSpace : space) };
      candidateProof = physicalCandidateProof(committedCandidate, before.spaceId,
        (config, id, capture) => this.host._checkSpacePhysicalGeometry(config, id, capture), resizeProof);
      if (!candidateProof.result.ok) throw new Error('physical-geometry');
    } catch (error) {
      this._clearGeometryGesture();
      this._restoreGeometryStateLocal(before);
      this._showWallModelMigrationBlocked(error);
      return false;
    }
    // #329: the owner's junction limits refuse the WRITE. An existing plan's
    // inherited violations are never re-judged (spec §3), so the candidate is
    // compared against the pre-edit document.
    const beforeConfig = { ...liveCandidate, spaces: [JSON.parse(JSON.stringify(liveSpace))] };
    this._restoreGeometryStateInConfig(beforeConfig, { ...before, roomReferences: undefined });
    const introduced = this._junctionLimitsIntroduced(
      committedCandidate, beforeConfig, before.spaceId, candidateProof?.geometry,
    );
    if (introduced.length) {
      this._clearGeometryGesture();
      this._restoreGeometryStateLocal(before);
      this.host._showToast(this._junctionLimitLabel(introduced[0]), `junction.limit_${introduced[0].rule}`);
      return false;
    }
    adoptEditedSpaceModelInPlace(liveCandidate, committedCandidate, before.spaceId);
    if (labelCandidate && Object.keys(labelCandidate.roomLabelPositions.before).length) {
      historyBefore.roomLabelPositions = labelCandidate.roomLabelPositions.before;
      restoreRoomLabelPositions(this.host._layout, labelCandidate.roomLabelPositions.after);
    }
    this._lastGraphEditResult = graphEdit;
    this._legacyDrawBaseline = null;
    if (recordHistory) this._recordGeometry(name, historyBefore);
    const afterSpace = liveCandidate.spaces.find((space) => space.id === before.spaceId);
    const pending = this.host._pendingPhysicalWrites.get(before.spaceId);
    this.host._pendingPhysicalWrites.set(before.spaceId, {
      before: pending?.before || historyBefore,
      fingerprint: spacePhysicalGeometryFingerprint(afterSpace),
    });
    this._saveConfig();
    return true;
  }

public _clearGeometryGesture(preserveWallChainRedo = false): void {
    this.cancelTouchLabelGestures();
    this._cancelOpeningDrag();
    this.keyboardNudge.retire();
    this.decorLine.reset();
    this.chainExit.invalidate();
    // Reload/rollback may discard a room-face proposal without its Save path.
    // Close only that creation form, never an ordinary room-settings dialog.
    if (this.host._wallFaceBatch && !this.host._roomEditId) {
      forgetRoomBaseline(this.host);
      this.host._roomDialog = false;
      this.host._nameSel = '';
      this.host._areaSel = '';
    }
    this.nodeMove?.cancel();
    this._clearFurniturePreview();
    this.host._path = [];
    this._clearPlanSnapHover();
    this._clearOpeningPlacement(false);
    this.host._mergeSel = null;
    this.host._mergeDialog = null;
    this.host._splitSel = null;
    this.host._pendingSplit = null;
    this.host._wallFaceBatch = null;
    this.host._wallRepairDiagnostic = null;
    this.host._roomDeleteDialog = null;
    this.host._wallDialog = null;
    this.host._physicalDialog = null;
    this.host._physicalSel = null;
    this.physicalGesture.reset();
    this.host._activeWallChainId = null;
    this.host._activeWallChainPartitionIds = [];
    this.host._wallChainSegmentCms = [];
    if (!preserveWallChainRedo) this.host._wallChainRedo = [];
    this.host._closingWallCm = null;
    this.host._openingDialog = null;
    this._rszResetController();
    this.host._decorDraft = null;
    this.host._decorMove = null;
    this.host._dtDrag = null; this._decorRotationInput=null;
    this.backdropGesture.reset();
  }

/** Retire only in-flight pointers; the active tool and its committed chain stay. */
public cancelTouchPreviews(): void {
    const host = this.host;
    this.roomGear.cancelForMultitouch();
    if (this.nodeMove?.dragging) this.nodeMove.cancel();
    this._cancelOpeningDrag();
    if (this.physicalGesture.drag || this.physicalGesture.rotation) this.physicalGesture.cancel();
    if (host._resize.dragging) this._rszCancelDrag();
    this.stairs.undoActiveDrag();
    this.stairs.clearPlacementPreview();
    this.decorLine.yieldToCamera();
    this._decorEmptyPress = null;
    if (host._decorMove || host._dtDrag || this.backdropGesture.active) this._cancelDecorGesture();
    if (host._furnTouchPending) this._clearFurniturePreview();
    if (host._decorDraft) host._decorDraft = null;
    this.cancelTouchLabelGestures();
    this._clearPlanSnapHover();
    this._clearOpeningPlacement(false);
    this._cancelPointerMove('markup-hover');
    this.interaction.cameraChanged();
    host.requestUpdate();
  }

public _stagePointerCancel(ev: PointerEvent): void {
    this.decorEmptyRelease(ev, false);
    this.decorLine.cancel(ev);
    this.host._kioskHold.cancel();
    if (this.host._swipeStart?.id === ev.pointerId) this.host._swipeStart = null;
    if (this.host._furnTouchPending?.pid === ev.pointerId) {
      this._clearFurniturePreview();
      this.host._pointers.delete(ev.pointerId);
      this.host.requestUpdate();
      return;
    }
    if (this.physicalGesture.drag?.pid === ev.pointerId || this.physicalGesture.rotation?.pid === ev.pointerId) {
      this.physicalGesture.cancel();
      return;
    }
    if (this.host._decorDraft?.pid === ev.pointerId) {
      this.host._decorDraft = null;
      this.host.requestUpdate();
      return;
    }
    if (this.host._decorMove?.pid === ev.pointerId || this.host._dtDrag?.pid === ev.pointerId
        || this.backdropGesture.owns(ev.pointerId)) {
      this._cancelDecorGesture();
      return;
    }
    if (this.host._tool === 'opening') {
      this.host._cursorPt = null;
      this._clearOpeningPlacement(false);
    } else if (this.host._tool === 'draw') {
      this._clearPlanSnapHover();
    }
    this.host._pointers.delete(ev.pointerId);
    if (this.host._pointers.size < 2) this.host._pinchStart = null;
    if (this.host._pointers.size === 0) {
      this.host._panStart = null;
      this.host._panLock = null; if (this['host']._suppressClick) setTimeout(() => (this['host']._suppressClick = false), 0);
    }
    if (this.host._viewportGestureDirty && this.host._pointers.size === 0) {
      this.host._viewportGestureDirty = false;
      this.host.requestUpdate();
    }
  }

/**
 * #883: apply one ordinary history snapshot — `true`, or why not. Every
 * refusal leaves geometry, effects and the active floor as before; the caller
 * keeps the command on a temporary refusal and removes only it when unfit.
 */
public _applyGeometryState(
    state: SpaceGeometryState, allowHistoryBoundaryRepair = false, source?: SpaceGeometryState,
  ): HistoryApply {
    const host = this.host, config = host._serverCfg, ready = !!host._loadOk;
    // #843: node commands are server transactions of `_runNodeHistory`, never a local state.
    if (state.nodeMove || !config) return 'retry';
    // The exact space, no first-floor fallback; only an authoritative baseline proves it gone.
    if (!config.spaces.some((space) => space.id === state.spaceId)) return ready ? 'space' : 'retry';
    // Q1: a `floor` pinned elsewhere forbids it for now; the step stays for a card that may show it.
    if (!host._canCommitSpace(state.spaceId)) return ready ? 'pinned' : 'retry';
    let before: SpaceGeometryState | null = null;
    const space = host._space;
    try {
      let target = this._canonicalWallChainHistoryState(state);
      if (target === 'state') return target;
      before = this._geometrySnapshot(target.spaceId);
      if (!before) return 'space';
      if (target.roomLabelPositions) before.roomLabelPositions = captureRoomLabelPositions(
        host._layout, Object.keys(target.roomLabelPositions));
      const liveGeometry = spacePhysicalGeometryFingerprint(before);
      if (source && !host._pendingPhysicalWrites.size && liveGeometry !== spacePhysicalGeometryFingerprint(target))
        target = writtenDecorTarget(config, before, source, target);
      const physicalChanged = liveGeometry !== spacePhysicalGeometryFingerprint(target);
      if (!physicalChanged && target.roof_windows?.length
          && !host._roofWindows.canRestoreHistory(before, target, host._spaceModelById(target.spaceId)))
        return 'geometry';
      const decorOnly = !host._pendingPhysicalWrites.size && restoreDecorOnlyHistory(config, before, target);
      const presentationOnly = decorOnly || (!physicalChanged && !host._pendingPhysicalWrites.size
        && restoreNonPhysicalHistory(config, before, target));
      if (presentationOnly) host._cfgEpoch++;
      else if (!this._restoreGeometryStateLocal(target)) return 'space';
      const restoredCandidate = config;
      // An explicit negative verdict refuses; an exception of the check is none (caught below).
      // A history snapshot can predate the write-time wall degradation that
      // canonicalized its command. Restore that one repairable baseline so
      // Undo remains byte-exact immediately; _writeConfig still degrades and
      // strictly validates the outbound candidate before it can leave the
      // card. Every other preflight failure stays fail-closed.
      const proof = (candidate: ServerConfig, previous?: PhysicalCandidateProof): PhysicalCandidateProof => {
        // F57 may repeat the same negative boundary verdict, never a positive write proof.
        const raw = candidate.spaces.find(item => item.id === target.spaceId);
        if (allowHistoryBoundaryRepair && previous && !previous.result.ok && previous.result.reason === 'wall-degraded-extra'
            && previous.fingerprint === spacePhysicalGeometryFingerprint(raw)
            && previous.modelVersion === Number(candidate.model_version || 0)) return previous;
        return physicalCandidateProof(candidate, target.spaceId,
          (cfg, id, capture) => host._checkSpacePhysicalGeometry(cfg, id, capture), previous);
      };
      const verdict = (value: PhysicalCandidateProof): boolean | null => value.result.ok ? true
        : allowHistoryBoundaryRepair && value.result.reason === 'wall-degraded-extra' ? false : null;
      const baseline = before, unsafe = (): 'geometry' => { this._restoreGeometryStateLocal(baseline); return 'geometry'; };
      const rawProof = physicalChanged ? proof(restoredCandidate) : undefined;
      if (rawProof && verdict(rawProof) === null) return unsafe();
      let committedCandidate: ServerConfig;
      try {
        if (presentationOnly) committedCandidate = restoredCandidate;
        else committedCandidate = commitEditedSpaceModel(restoredCandidate, target.spaceId);
      } catch (error) {
        if (!(error instanceof WallSegmentModelError)) throw error;
        return unsafe();
      }
      const strict = physicalChanged ? verdict(proof(committedCandidate, rawProof)) : true;
      if (strict === null) return unsafe();
      if (!presentationOnly) adoptEditedSpaceModelInPlace(restoredCandidate, committedCandidate, target.spaceId);
      if (physicalChanged) {
        const afterSpace = restoredCandidate.spaces.find((space) => space.id === target.spaceId);
        const pending = host._pendingPhysicalWrites.get(target.spaceId);
        host._pendingPhysicalWrites.set(target.spaceId, {
          before: pending?.before || before,
          // #842 F57: only a strict pass is proof; '' never matches, so a repaired boundary is checked at write.
          fingerprint: strict ? spacePhysicalGeometryFingerprint(afterSpace) : '',
        });
      }
      this._showGeometrySpace(target.spaceId, !!host._activeWallChainId && host._space === target.spaceId);
      const selected = host._dtSel;
      const cabinet = selected?.kind === 'furniture' ? tvCabinet(host._decorList, selected) : undefined;
      if (cabinet) host._decorSel = cabinet.id;
      host._modelCache = null;
      host._frame = null;
      if (!presentationOnly) { host._regSignature = ''; host._maybeRebuildDevices(); }
    } catch {
      // Unexpected: no proof of unfitness. Local changes and the floor go back to the baseline.
      if (before) this._restoreGeometryStateLocal(before);
      if (host._space !== space) this._showGeometrySpace(space);
      return 'retry';
    }
    this._saveConfig();
    host.requestUpdate();
    return true;
  }

/** Show the floor of an applied history step; editor, tool and navigation stay (#843 shares it). */
public _showGeometrySpace(spaceId: string, preserveWallChainRedo = false): void {
    this._clearGeometryGesture(preserveWallChainRedo);
    if (this.host._space !== spaceId) {
      this.host._commitSpace(spaceId);
      this.host._saveNav();
      this.host._restoreZoom();
    }
  }

private _runNodeHistory(direction: 'undo' | 'redo'): void {
    this.decorLine.reset();
    // An unfinished Draw/Split draft owns the first press; a node step never lands on it.
    if (this.host._path.length || this.host._splitSel?.pts?.length) { this._clearGeometryGesture(); return; }
    if (this.nodeMove) { this.nodeMove.history(direction); return; }
    // A cold adapter is a temporary refusal: history stays, the import enables the next attempt.
    this._loadNodeMove();
    this.host._showToast(this.host._t('history.unavailable'), 'history.unavailable');
  }

/** Undo and Redo share one transaction boundary: the first press cancels a live gesture. */
private _historyGestureFirst(): boolean {
    const host = this.host;
    if (this.nodeMove?.busy || this.nodeMove?.cancel()) return true;
    if (this.physicalGesture.drag || this.physicalGesture.rotation) this.physicalGesture.cancel();
    else if (host._decorDraft && !this.decorLine.active) { host._decorDraft = null; host.requestUpdate(); }
    else if (host._decorMove || host._dtDrag || this.backdropGesture.active) this._cancelDecorGesture();
    else if (host._resize.dragging) this._rszCancelDrag();
    else return false;
    return true;
  }

/**
 * #883: one attempt on the next ordinary command (`geometry-history-step.ts`).
 * An unfit command leaves alone; a transient Walls chain built on the stack
 * then ends as a UI session — no write, no finalization, no history step.
 */
public _stepGeometryHistory(direction: 'undo' | 'redo'): HistoryApply | null {
    const host = this.host;
    const lineToken = this.decorLine.snapshot?.token;
    const command = direction === 'undo' ? host._geometryHistory.peekUndo() : host._geometryHistory.peekRedo();
    const position = command && host._geometryHistory.positionOf(command);
    const outcome = runOrdinaryHistory({
      stack: host._geometryHistory,
      apply: (state) => this._applyGeometryState(state, true, direction === 'undo' ? command?.after : command?.before),
      text: (key, params) => host._t(key as I18nKey, params),
      toast: (text, id) => host._showToast(text, id),
    }, direction);
    const pending = command && host._pendingPhysicalWrites.get(command.before.spaceId);
    if (outcome === true && pending && command && position && physicalHistoryChanged(command.before, command.after))
      this.physicalWriteHistory.record(pending.before, command, position);
    if (historyUnfit(outcome) && host._activeWallChainId) this._clearGeometryGesture();
    if (outcome === true && command) this.decorLine.restore(
      (direction === 'undo' ? command.before : command.after).decorLineSession, lineToken);
    host.requestUpdate();
    return outcome;
  }

public _undoGeometry = (): void => {
    if (!this.properties.beforeIntent(() => this._undoGeometry())) return;
    if (this._historyGestureFirst()) return;
    // Toolbar and keyboard must remove the same terminal point of a live chain.
    if (this.host._tool === 'draw' && this.host._activeWallChainPartitionIds.length
        && this.host._path.length > 1 && typeof this.host._undoPoint === 'function') {
      this.host._undoPoint(); return;
    }
    if (nodeHistoryNext(this.host._geometryHistory, 'undo')) this._runNodeHistory('undo');
    else this._stepGeometryHistory('undo');
  };

public _redoGeometry = (): void => {
    if (!this.properties.beforeIntent(() => this._redoGeometry())) return;
    if (this._historyGestureFirst()) return;
    const host = this.host, chainId = host._activeWallChainId, redo = [...host._wallChainRedo];
    if (nodeHistoryNext(host._geometryHistory, 'redo')) { this._runNodeHistory('redo'); return; }
    if (!chainId || !redo.length) { this._stepGeometryHistory('redo'); return; }
    // The active chain: one accepted point forward; a refusal keeps (temporary) or ends (unfit) it.
    const path = host._path.map((point) => [...point]), ids = [...host._activeWallChainPartitionIds];
    const cms = [...host._wallChainSegmentCms], terminal = redo[redo.length - 1];
    if (this._stepGeometryHistory('redo') !== true) return;
    host._activeWallChainId = chainId;
    host._path = [...path, [...terminal.point]];
    host._activeWallChainPartitionIds = [...ids, terminal.id];
    host._wallChainSegmentCms = [...cms, terminal.cm];
    host._wallChainRedo = redo.slice(0, -1);
    this._clearPlanSnapHover();
  };

public _roomAt(p: number[]): RoomCfg | undefined {
    return this.host._spaceModel()?.rooms.find((r) => {
      const poly = roomPoly(r);
      return !!poly && pointStrictlyInside(p, poly);
    });
  }

public _overlapRoom(verts: number[][]): RoomCfg | undefined {
    return this.host._spaceModel()?.rooms.find((r) => {
      const poly = roomPoly(r);
      return !!poly && roomsOverlap(verts, poly);
    });
  }

public _pointInRoom(p: number[], r: RoomCfg): boolean {
    if (r.poly) return pointInPolygon(p, r.poly);
    return (
      r.x != null && p[0] >= r.x! && p[0] <= r.x! + r.w! && p[1] >= r.y! && p[1] <= r.y! + r.h!
    );
  }

public _contourSelfIntersects(poly: number[][]): boolean {
    if (!polyIsSimple(poly)) return true; // transverse crossings
    const n = poly.length;
    const eps = 0.001;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      for (let j = i + 1; j < n; j++) {
        // Neighbours deliberately share one endpoint, including first ↔ last.
        if (j === i + 1 || (i === 0 && j === n - 1)) continue;
        const c = poly[j], d = poly[(j + 1) % n];
        const cd = [c[0], c[1], d[0], d[1]];
        const ab = [a[0], a[1], b[0], b[1]];
        // This also catches a closing edge passing through an older vertex and
        // collinear overlap, which a proper-crossing test intentionally omits.
        if (distToSegment(a, cd) <= eps || distToSegment(b, cd) <= eps ||
            distToSegment(c, ab) <= eps || distToSegment(d, ab) <= eps) return true;
      }
    }
    return false;
  }

public _canAppendWallPoint(): boolean {
    if (this.host._drawWallCm == null) { this._showPhysicalRange(100); return false; }
    if (this.host._path.length >= MAX_WALL_CHAIN_POINTS) {
      this.host._showToast(this.host._t('toast.physical_limit'), 'toast.physical_limit');
      return false;
    }
    const spCfg = this.host._curSpaceCfg as any;
    if ((spCfg?.partitions || []).length >= MAX_PARTITIONS) {
      this.host._showToast(this.host._t('toast.physical_limit'), 'toast.physical_limit');
      return false;
    }
    return true;
  }

public editorHandleTarget(path: Element[]): EditorTarget | undefined {
    const h = this.host, t = this.interaction.text.bind(this.interaction);
    const match = (selector: string) => path.find(node => node.matches(selector));
    if (h._mode === 'decor') {
      const node = match('.bdhandle,.bdframe');
      if (node) return { kind: 'backdrop', id: h._space, label: t('Backdrop image', 'Картинка-подложка'), node };
      const handle = match('.dthandle,.dtframe');
      if (handle && h._decorSel) return { kind: 'decor', id: h._decorSel, label: t('Selected object', 'Выбранный объект'), node: handle };
    }
    if (h._mode === 'devices') return this.editorStripTarget(path);
    if (h._mode !== 'plan') return;
    const corner = match('[data-hp="room-resize"]');
    if (corner) {
      const id = corner.getAttribute('data-room');
      if (id) return { kind: 'room-resize', id, label: t('Room boundary', 'Граница комнаты'), node: corner };
    }
    const label = match('[data-hp="room-label"]');
    if (label && label.getAttribute('data-id')) return {
      kind: 'room-label', id: label.getAttribute('data-id')!, label: label.getAttribute('aria-label') || t('Room label', 'Подпись комнаты'), node: label,
    };
    const stair = match('[data-hp="stair-frame"]');
    const stairId = stair?.getAttribute('data-id');
    if (stairId) return { kind: 'stair', id: stairId, label: h._t('markup.stairs'), node: stair };
    const roof = match('[data-hp="roof-window"]');
    const roofId = roof?.getAttribute('data-id');
    if (roofId && match('[data-hp="roof-resize"],[data-hp="roof-rotate"]'))
      return { kind: 'roof', id: roofId, label: h._t('roof.title'), node: roof };
    const physical = match('.physical-chrome,.hp-column-frame,.rotate-handle');
    if (physical && h._physicalSel) return { ...h._physicalSel,
      label: h._t(h._physicalSel.kind === 'partition' ? 'markup.partition' : 'markup.column'), node: physical };
  }

  public editorPlanTargets(event: MouseEvent, path: Element[]): EditorTarget[] {
    const h = this.host, t = this.interaction.text.bind(this.interaction);
    const space = h._spaceModel();
    if (!space) return [];
    const raw = this._svgPoint(event), roots = h.renderRoot as ShadowRoot;
    const layers = roots.elementsFromPoint?.(event.clientX, event.clientY) ?? [];
    const openings = h._openingsR;
    const targets = new Map<string, EditorTarget>();
    const offer = (target: EditorTarget) => {
      const key = target.kind + ':' + target.id;
      if (!targets.has(key)) targets.set(key, target);
    };
    const selector = '[data-hp="opening"],[data-hp="partition"],[data-hp="wall-column"],[data-hp="stair"],[data-hp="roof-window"]';
    for (const element of [...path, ...layers]) {
      const node = element.closest(selector);
      const id = node?.getAttribute('data-id');
      if (!node || !id) continue;
      const hook = node.getAttribute('data-hp');
      if (hook === 'partition' && space.partitions.some(item => item.id === id))
        offer({ kind: 'partition', id, label: h._t('markup.partition'), node });
      else if (hook === 'wall-column' && space.wall_columns.some(item => item.id === id))
        offer({ kind: 'column', id, label: h._t('markup.column'), node });
      else if (hook === 'opening' && openings.some(item => item.id === id))
        offer({ kind: 'opening', id, label: this.properties.t('opening_settings'), node });
      else if (hook === 'stair')
        offer({ kind: 'stair', id, label: h._t('markup.stairs'), node });
      else if (hook === 'roof-window')
        offer({ kind: 'roof', id, label: h._t('roof.title'), node });
    }
    const opening = this._openingAt(raw, openings);
    if (opening) offer({ kind: 'opening', id: opening.id, label: this.properties.t('opening_settings') });
    const contour = this.properties.planHit(raw);
    if (contour) offer({ kind: 'contour', id: contour, label: t('Contour wall', 'Стена контура') });
    // An opening owns its cutout. Keep unrelated hits, even at a junction.
    for (const { id, host, orphanReason } of openings) {
      if (host && !orphanReason && targets.has('opening:' + id))
        targets.delete((host.kind === 'wall' ? 'contour:' : 'partition:') + host.id);
    }
    const face = this._existingWallFaceAt(raw);
    if (face) offer({ kind: 'wall-face', id: face.key, label: t('Closed contour', 'Замкнутый контур'), point: raw });
    for (const room of [...space.rooms].reverse())
      if (room.id && this._pointInRoom(raw, room)) offer({ kind: 'room', id: room.id, label: room.name || h._t('room.default_name') });
    return [...targets.values()];
  }

  public editorBackdropTarget(event: MouseEvent): EditorTarget | undefined {
    if (!this.host._spaceModel()?.bg || !this._backdropHit(event)) return;
    const node = this.host.renderRoot.querySelector('[data-hp="backdrop"]') ?? undefined;
    return { kind: 'backdrop', id: this.host._space,
      label: this.interaction.text('Backdrop image', 'Картинка-подложка'), node };
  }

  public editorDecorGroupCommands(id: string): EditorMenuItem[] {
    const i = this.interaction, t = i.text.bind(i), item = i.item.bind(i);
    return [
      item('group-properties', this.host._t('btn.properties'), () => this.properties.focusContextField('fill')),
      item('group-fill', t('Fill', 'Заливка'), () => this.properties.focusContextField('fill')),
      item('group-stroke', t('Outline', 'Обводка'), () => this.properties.focusContextField('stroke')),
      item('select-only', t('Select only this object', 'Выбрать только этот объект'), () => {
        if (this.properties.selectDecorIds([id])) { this.host._decorSel = id; this.host.requestUpdate(); }
      }),
      item('clear-selection', t('Clear selection', 'Снять выделение'), () => {
        if (this.properties.selectDecorIds([])) { this.host._decorSel = null; this.host.requestUpdate(); }
      }),
    ];
  }

  public editorStripTarget(path: Element[]): EditorTarget | undefined {
    const led = this.host._ledEditor;
    const node = path.find(element => element.matches('[data-led-select],[data-led-handle]'));
    const id = node?.getAttribute('data-led-select') ?? node?.getAttribute('data-editor-strip');
    const target = id && led?.contextTarget(id);
    return target ? { kind: 'led', id: target.id, label: target.name, node, device: target.device } : undefined;
  }

  public editorAlternatePlanPress(event: PointerEvent, target: EditorTarget): void {
    const source = target.node;
    if (source && (target.kind === 'partition' || target.kind === 'column')) {
      this.physicalGesture.begin(event, target.kind, target.id, { active: null, contour: null, source });
    } else if (target.kind === 'opening') {
      const current = this.host._openingsR.find(item => item.id === target.id);
      const handle = source?.querySelector('.op-hit') ?? this.host.renderRoot.querySelector(
        '[data-hp="opening"][data-id=' + CSS.escape(target.id) + '] .op-hit');
      if (current && handle) this._opPointerDown(event, current, handle);
      else this.selectEditorTarget(target);
    } else if (source && target.kind === 'stair') {
      this.stairs.beginSelectedMove(event, target.id, source);
    } else if (source && target.kind === 'roof') {
      this.host._roofWindows.beginSelectedMove(event, target.id, source);
    } else this.selectEditorTarget(target);
  }

  public selectEditorTarget(target: EditorTarget): boolean {
    const h = this.host;
    if (target.kind === 'roof') return h._roofWindows.select(target.id);
    if (target.kind === 'led') {
      if (!this.properties.select('led', target.id, target.device?.id ?? '')) return false;
      h._ledEditor?.select(target.id); return true;
    }
    if (target.kind === 'wall-face') return !!target.point && this._offerExistingWallFace(target.point);
    if (target.kind === 'room' || target.kind === 'room-label' || target.kind === 'room-resize') {
      if (!h._spaceModel()?.rooms.some(item => item.id === target.id)) return false;
      if (h._tool === 'resize') h._resize.selectRoom(target.id);
      else this.properties.selectRoom(target.id, target.kind === 'room-label');
      return true;
    }
    if (!this.properties.select(target.kind, target.id)) return false;
    if (target.kind === 'partition' || target.kind === 'column') {
      h._physicalSel = { kind: target.kind, id: target.id }; h.requestUpdate();
    } else if (target.kind === 'stair') this.stairs.select(target.id);
    return true;
  }

  public editorTargetCommands(target: EditorTarget): EditorMenuItem[] {
    const h = this.host, i = this.interaction, t = i.text.bind(i), item = i.item.bind(i);
    const choose = (field?: string) => {
      if (!this.selectEditorTarget(target)) return;
      if (target.kind === 'roof' && !this.properties.wide) h._roofWindows.openCompact();
      else if (field) this.properties.focusContextField(field);
    };
    const property = (field?: string) => item('properties', h._t('btn.properties'), () => choose(field));
    const field = (key: string, label: string) => item(key, label, () => choose(key));
    const remove = (run: () => void) => item('delete', h._t('btn.delete'), run);
    const ready = (action: () => void) => {
      if (this.properties.beforeIntent(action)) action();
    };
    switch (target.kind) {
      case 'partition':
      case 'column': {
        const kind = target.kind;
        const open = () => this._openPhysicalDialog(kind, target.id);
        const column = kind === 'column' ? h._spaceModel()?.wall_columns.find(row => row.id === target.id) : undefined;
        return [item('properties', h._t('btn.properties'), open), ...(!this.properties.wide ? [] : [
          ...(kind === 'partition' ? [field('cm', this.properties.t('thickness')),
            ...(h._haWallSegmentHeightApi === 1 ? [field('height_cm', this.properties.t('height'))] : []),
            field('a0', this.properties.t('start_x')), field('b0', this.properties.t('end_x'))]
            : [field('shape', this.properties.t('shape')), field('cm', this.properties.t(column?.shape === 'circle' ? 'diameter' : 'side')),
              ...(column?.shape === 'square' ? [field('angle', t('Rotate', 'Поворот'))] : [])]),
        ]), remove(() => ready(() => {
          if (this.selectEditorTarget(target)) void this._deletePhysicalSelection();
        }))];
      }
      case 'contour': {
        const space = h._spaceModel(), wall = space?.wall_segments.find(row => row.id === target.id);
        if (!wall) return [];
        const open = () => {
          const readonlyWall = h._spaceModel()?.wall_segments.find(row => row.id === target.id);
          if (!readonlyWall) return;
          if (this.properties.wide) choose('cm');
          else if (h._tool === 'select' && this.selectEditorTarget(target)) this.properties.openCompact(target.id, 'cm');
          else {
            this._activateMarkupTool('wallthick');
            if (h._tool === 'wallthick') this._wallThickClick([(wall.a[0] + wall.b[0]) / 2, (wall.a[1] + wall.b[1]) / 2]);
          }
        };
        const rooms = (space?.rooms ?? []).filter(room => room.wall_ids?.includes(target.id));
        return [item('properties', h._t('btn.properties'), open),
          item('cm', this.properties.t('thickness'), open),
          ...(this.properties.wide && h._haWallSegmentHeightApi === 1 ? [field('height_cm', this.properties.t('height'))] : []),
          ...rooms.map(room => item('room-' + room.id, room.name || h._t('room.default_name'), () => ready(() => this._openRoomEdit(room))))];
      }
      case 'stair': {
        const stair = h._spaceModel()?.stairs.find(row => row.id === target.id);
        if (!stair) return [];
        return [item('properties', h._t('stairs.properties'), () => this.stairs.openProperties(target.id)),
          ...(this.properties.wide ? [field(stair.kind === 'straight' ? 'length' : 'radius', t('Dimensions', 'Размеры')),
            field('angle', t('Rotate', 'Поворот')), field('direction', this.properties.t(stair.kind === 'spiral' ? 'winding' : 'direction')),
            field('stair_railing', t('Railing', 'Перила')),
            ...(stair.kind === 'spiral' ? [field('stair_travel', this.properties.t('direction'))] : [])] : []),
          remove(() => ready(() => { if (this.selectEditorTarget(target)) this.stairs.deleteSelected(); }))];
      }
      case 'roof':
        return [property(), ...(['width', 'height', 'angle'] as const).map(key =>
          item(key, h._t(key === 'height' ? 'roof.length' : key === 'width' ? 'roof.width' : 'roof.angle'), () => {
            if (h._roofWindows.select(target.id)) h._roofWindows.focusEditorField(key);
          })), remove(() => ready(() => { if (h._roofWindows.select(target.id)) h._roofWindows.remove(); }))];
      case 'room-label': {
        const open = (focusSize = false) => ready(() => {
          const room = h._spaceModel()?.rooms.find(row => row.id === target.id);
          if (!room) return;
          this._openRoomEdit(room);
          if (focusSize) void h.updateComplete.then(() =>
            h.renderRoot.querySelector<HTMLElement>('#room-label-scale')?.focus());
        });
        return [item('room-settings', h._t('room.settings_short'), () => open()),
          item('label-size', t('Label and indicator size', 'Размер подписи и показателей'), () => open(true)),
          item('reset-label', h._t('btn.reset'), () => ready(() => this.resetContextRoomLabel(target.id)))];
      }
      case 'room-resize':
        return [property(), item('finish', t('Finish resizing', 'Завершить изменение размеров'), () => this._activateMarkupTool('select')),
          item('cancel', h._t('btn.cancel'), () => { if (h._resize.dragging) this._rszCancelDrag(); this._activateMarkupTool('select'); })];
      case 'wall-face':
        return [item('create-room', t('Create room', 'Создать комнату'), () => choose())];
      case 'backdrop': {
        const open = () => { this._activateDecorTool('backdrop'); this.properties.select('backdrop', h._space); };
        const fields = this.properties.wide ? [
          ...[['x', 'Position', 'Положение'], ['w', 'Scale', 'Масштаб'], ['angle', 'Rotate', 'Поворот'], ['opacity', 'Opacity', 'Прозрачность']]
            .map(([key, en, ru]) => item(key, t(en, ru), () => { open(); this.properties.focusContextField(key); })),
        ] : [];
        return [item('properties', h._t('btn.properties'), open), ...fields,
          item('backdrop-reset', h._t('btn.reset'), () => ready(() => this.backdropGesture.resetTransform())),
          item('backdrop-source', t('Backdrop source', 'Источник подложки'), () => this._openSpaceDialog('edit', h._space))];
      }
      case 'led': {
        const commands = h._ledEditor?.contextActions(target.id) ?? [];
        const markerCommands = target.device
          ? this.deviceCopy.contextItems(target.device).filter(command => command.key !== 'settings').map(command =>
            command.key === 'delete' ? { ...command, label: t('Remove device from plan', 'Убрать устройство с плана') } : command)
          : [];
        return [property(), ...commands.map(command => item('led-' + command.key, command.label, command.invoke, command.disabled)),
          ...markerCommands];
      }
      default: return [property()];
    }
  }

  private resetContextRoomLabel(roomId: string): void {
    const h = this.host, space = h._spaceModel();
    const room = space?.rooms.find(item => item.id === roomId);
    if (!space || !room) return;
    const id = 'rl_' + roomId, token = h._beginRoomLabelGesture(id);
    if (token === null) return;
    const position = this._labelPos(room, space.id, true);
    h._stageRoomLabelPosition(id, { ...h._layout[id], s: space.id, x: position.x / NORM_W, y: position.y / NORM_W, k: 1 }, token);
    h._endRoomLabelGesture(id, token);
    h._persistLayout();
    h.requestUpdate();
  }

  public editorRadarCommands(): EditorMenuItem[] {
    const commands = this._radarSetup.contextSteps();
    if (!commands) return [];
    const h = this.host, i = this.interaction;
    const labels = {
      repeat: i.text('Pick the point again', 'Повторить выбор точки'),
      measure: h._t('radar.start_measure'), check: h._t('radar.check_third'),
      apply: h._t('btn.save'), cancel: h._t('btn.cancel'),
    };
    return (['repeat', 'measure', 'check', 'apply', 'cancel'] as const).flatMap(key => commands[key]
      ? [i.item('radar-' + key, labels[key], commands[key]!)] : []);
  }

  public editorOperationCommands(): EditorMenuItem[] {
    const h = this.host, item = this.interaction.item.bind(this.interaction), t = this.interaction.text.bind(this.interaction);
    if (h._mode === 'devices' && h._ledEditor?.tool)
      return h._ledEditor.contextDrawing().map(command => item(command.key, command.label, command.invoke, command.disabled));
    if (h._mode === 'plan' && h._tool === 'draw' && h._path.length)
      return [item('finish', t('Finish wall chain', 'Завершить цепочку стен'), () => this._finishWallChain(), h._path.length < 2),
        item('cancel', h._t('btn.cancel'), () => { this._cancelPath(); h.requestUpdate(); })];
    if (h._mode === 'decor' && h._decorDraft)
      return [item('cancel-shape', h._t('btn.cancel'), () => {
        this.decorLine.reset(); h._decorDraft = null; h.requestUpdate();
      })];
    const fit = h._vacFit;
    if (fit) return [
      item('rotate-fit', h._t('vac.fit_rotate'), () => this._vacFitTurn({ rot: ((fit.p.rot + 90) % 360) as FitParams['rot'] }), !!fit.busy),
      item('mirror-fit', h._t('vac.fit_mirror'), () => this._vacFitTurn({ mir: !fit.p.mir }), !!fit.busy),
      item('apply-fit', t('Apply alignment', 'Применить подгонку'), () => void this._vacFitSave(), !!fit.busy),
      item('cancel-fit', h._t('btn.cancel'), () => { h._vacFit = null; h.requestUpdate(); }, !!fit.busy),
    ];
    return [];
  }

  public editorFieldCommands(): EditorMenuItem[] {
    const h = this.host, item = this.interaction.item.bind(this.interaction), t = this.interaction.text.bind(this.interaction);
    const device = h._mode === 'devices', plan = h._mode === 'plan';
    const history = device ? h._devicePositionHistory : h._geometryHistory;
    const tools = (plan ? [['draw', 'Draw walls', 'Рисовать стены'], ['column', 'Place column', 'Разместить колонну'],
      ['opening', 'Place opening', 'Разместить проём'], ['stairs', 'Place stairs', 'Разместить лестницу'],
      ['skylight', 'Place roof window', 'Разместить мансардное окно']] :
      [['line', 'Line', 'Линия'], ['rect', 'Rectangle', 'Прямоугольник'], ['ellipse', 'Ellipse', 'Эллипс'], ['text', 'Text', 'Текст'],
       ['furniture', 'Furniture', 'Мебель'], ['image', 'Images and models', 'Картинки и модели']]) as Array<[string,string,string]>;
    return [
      item('fit', t('Fit all', 'Вписать всё'), () => h._fitAll()),
      item('clear', t('Clear selection', 'Снять выделение'), () => {
        this.interaction.reset();
        this.properties.clear();
        h._physicalSel = null; h._decorSel = null; h._selId = null;
        h._ledEditor?.select(null); this.stairs.clearSelection(); h._roofWindows.clear(); h.requestUpdate();
      }),
      item('undo', t('Undo', 'Отменить'), device ? () => h._undoDevicePosition() : this._undoGeometry, !history.canUndo),
      item('redo', t('Redo', 'Повторить'), device ? () => h._redoDevicePosition() : this._redoGeometry, !history.canRedo),
      ...(device ? [item('device-catalog', t('Device catalog', 'Каталог устройств'), () => this._openDeviceInbox()),
        item('led-tool', t('Draw LED strip', 'Рисовать LED-ленту'), () => h.renderRoot.querySelector<HTMLButtonElement>('[data-tool="led-strip"]')?.click())]
        : tools.map(([key, en, ru]) => item(key, t(en, ru), () => {
          const existing = h.renderRoot.querySelector<HTMLButtonElement>('[data-tool=' + CSS.escape(key) + ']');
          if (existing) existing.click();
          else if (plan) this._activateMarkupTool(key as MarkupTool);
          else this._activateDecorTool(key as DecorTool);
        }))),
    ];
  }

  public editorPanelCommands(path: Element[]): EditorMenuItem[] {
    const h = this.host, item = this.interaction.item.bind(this.interaction), t = this.interaction.text.bind(this.interaction);
    const control = path.find(node => node.matches('[data-hp="field"],[data-hp="tool"]'));
    const id = path.find(node => node.matches('[data-hp="space-tab"],[data-hp="space-select"]'))?.getAttribute('data-space');
    const result: EditorMenuItem[] = [];
    if (id || path.some(node => node.matches('[data-hp="space-switcher"],[data-hp="space-select"]')))
      result.push(item('space-settings', t('Space settings', 'Настройки пространства'), () => this._openSpaceDialog('edit', id ?? h._space)));
    if (control instanceof HTMLElement) {
      const help = control.getAttribute('data-hp-tooltip') || control.title;
      if (help) result.push(item('hint', t('Show hint', 'Показать подсказку'), () => h._showToast(help)));
    }
    return result;
  }

  public openEditorCatalogRowMenu(event: MouseEvent, path: Element[]): boolean {
    const rowNode = path.find(node => node.matches('[data-hp="device-catalog-row"]'));
    const trigger = rowNode?.querySelector<HTMLButtonElement>('[data-action="device-catalog-menu"]');
    const data = this._deviceInboxRows().find(row => row.key === rowNode?.getAttribute('data-key'));
    if (!data || !trigger) return false;
    const primary = rowNode?.querySelector<HTMLButtonElement>('.device-inbox-actions > button');
    this.catalogMenu.open(event, data, trigger, primary ?? undefined);
    return true;
  }

  public openEditorTargetIn(mode: 'plan' | 'devices' | 'decor', id: string): void {
    const h = this.host, space = h._space;
    const open = () => {
      h._setMode(mode, false);
      void h.updateComplete.then(() => {
        if (h._mode !== mode || h._space !== space || !h._configWriteGuard()()) return;
        if (mode === 'devices') {
          const device = h._devices.find(row => row.id === id && row.space === space);
          if (device && this.properties.selectDevice(device)) { h._selId = id; h.requestUpdate(); }
        } else if (mode === 'decor') {
          const shape = h._decorList.find(row => row.id === id);
          if (shape && this.properties.select(shape.kind, id)) { h._decorSel = id; h.requestUpdate(); }
        } else {
          const plan = h._spaceModel();
          const kind = h._openingsR.some(row => row.id === id) ? 'opening' : plan?.wall_segments.some(row => row.id === id) ? 'contour'
            : plan?.partitions.some(row => row.id === id) ? 'partition' : plan?.wall_columns.some(row => row.id === id) ? 'column'
            : plan?.stairs.some(row => row.id === id) ? 'stair' : 'roof';
          this.selectEditorTarget({ kind, id, label: id });
        }
      });
    };
    if (this.properties.beforeIntent(open)) open();
  }

public _markupClick(ev: MouseEvent): void {
    if (this.host._vacFit) return; // the fit overlay owns all pointer input
    if (this.host._mode === 'decor' && this.backdropGesture.calibration) {
      if (!this.host._suppressClick && ev.button === 0) {
        const point = this._backdropHit(ev);
        if (point) this.backdropGesture.pickPoint(point, this._cssPxToRender(2));
      }
      return;
    }
    if (this.host._mode === 'decor' && this.host._decorTool === 'line') {
      this.decorLine.click(ev, this.host._suppressClick); return;
    }
    this.host._ledEditor?.backgroundClick(ev);
    this.properties.backgroundClick(ev);
    if (!this.host._markup) return;
    const space = this.host._spaceModel();
    if (!space) {
      this._clearGeometryGesture();
      return;
    }
    // a pan or pinch just happened — the synthesized click is not a draw
    if (this.host._suppressClick) return;
    // Room cards swallow markup clicks: dragging, resizing or just clicking a
    // card must not feed the active tool (draw point, delete room, merge/split
    // pick, opening placement). The drag itself already stops pointer events,
    // but the synthesized `click` afterwards still bubbles to the stage.
    if (this.host._drag || this.host._rlResize) return;
    const path = (ev.composedPath?.() || []) as any[];
    if (path.some((n) => n?.classList?.contains?.('roomlabel') || n?.classList?.contains?.('rlhandle'))) return;
    if (path.some((n) => n?.classList?.contains?.('physical-hit'))) return;
    const raw = this._svgPoint(ev);
    if (this.host._tool === 'select') {
      // Real object hits keep their normal selection/drag ownership.
      if (!this._roomFaceObjectHit(raw, path) && this._offerExistingWallFace(raw)) return;
      this.properties.selectPlanPoint(raw);
      return;
    }
    if (this.host._tool === 'resize') {
      // a click picks the room for the scale frame; handle drags never get here
      if (this.host._resize.dragging || path.some((n) => n?.classList?.contains?.('rszhandle'))) return;
      const room = [...space.rooms].reverse().find((r) => this._pointInRoom(raw, r));
      this.host._resize.selectRoom(room?.id || null);
      this.host.requestUpdate();
      return;
    }
    if (this.host._tool === 'delroom') {
      this._deleteRoomClick(raw);
      return;
    }
    if (this.host._tool === 'opening') {
      this._openingClick(raw);
      return;
    }
    if (this.host._tool === 'merge') {
      this._mergeClick(raw);
      return;
    }
    if (this.host._tool === 'wallthick') {
      this._wallThickClick(raw);
      return;
    }
    if (this.host._tool === 'split') {
      this._splitClick(raw);
      return;
    }
    if (this.host._tool === 'column') {
      this._columnClick(raw);
      return;
    }
    if (this['host']._tool === 'stairs') { this.stairs.placeAt(raw); return; }
    // Walls: every completed segment is immediately an ordinary independent wall.
    this.host._wallRepairDiagnostic = null;
    const resolved = this._resolvePlanDrawPoint(raw, ev.shiftKey);
    if (resolved.ambiguous) {
      this.host._planSnapHover = {
        contextKey: resolved.contextKey, candidate: null, conflicts: resolved.conflicts,
      };
      this._syncPlanSnapActiveMarker(null);
      this._syncPlanSnapConflictMarkers(resolved.conflicts);
      this.host._showToast(this.host._t('toast.plan_snap_ambiguous'), 'toast.plan_snap_ambiguous');
      return;
    }
    let pt = resolved.point;
    if (ev.ctrlKey || ev.metaKey) {
      // The closure shortcut owns the gesture even before the chain has the
      // two existing edges required to form a room. Falling through here
      // would turn a refused Ctrl/Cmd+click into an ordinary drawing click.
      ev.preventDefault();
      if (this.host._path.length < 3) return;
      // Preserve the established shortcut, but commit its closing wall through
      // the same graph/draft path as an ordinary click on the first node.
      pt = snapNearAxisEndpoint(
        this.host._path[this.host._path.length - 1], this.host._path[0],
      );
    }
    // Island rooms (v1.34.0): drawing INSIDE an existing room is legal — the
    // contour may become a nested room (a column, an inner room). Partial
    // overlaps are still rejected, but only at closing time, when the whole
    // outline is known (roomsOverlap treats full nesting as legal).
    let clickedTarget: TargetPointRef | undefined;
    try {
      clickedTarget = this._drawTarget(resolved.candidate);
      if(!clickedTarget&&resolved.authoredPoint&&pt.every((n,i)=>n===resolved.point[i]))
        clickedTarget=graphDrawIndependentTarget(resolved.authoredPoint);
    }
    catch (error) {
      this._legacyDrawBaseline = null;
      this._showWallModelMigrationBlocked(error);
      return;
    }
    if (!this.host._path.length) {
      this._drawEdgeNodes.clear();
      this._chainStartTarget = clickedTarget;
      this._chainStartPoint = graphDrawTargetPoint(this.host._curSpaceCfg?.plan_graph
        || this._legacyDrawBaseline?.result.config.spaces.find(s=>s.id===this.host._space)?.plan_graph, clickedTarget);
      this.host._activeWallChainId = `chain-${Date.now().toString(36)}`;
      this.host._activeWallChainPartitionIds = [];
      this.host._wallChainSegmentCms = [];
      this.host._wallChainRedo = [];
      this.host._path = [pt];
      return;
    }
    const last = this.host._path[this.host._path.length - 1];
    if (this._samePt(pt, last)) return; // repeated click on the same point
    if (!this._canAppendWallPoint()) return;
    const cm = this.host._drawWallCm;
    if (cm == null) { this._showPhysicalRange(100); return; }
    const sp = this.host._curSpaceCfg as any;
    if (!sp) return;
    const beforePath = this.host._path.map((point) => [...point]);
    const beforeChainId = this.host._activeWallChainId;
    const beforeIds = [...this.host._activeWallChainPartitionIds];
    const beforeCms = [...this.host._wallChainSegmentCms];
    const graph = this.host._curSpaceCfg?.plan_graph;
    const previous = this._drawEdgeNodes.get(beforeIds[beforeIds.length - 1]);
    const first = this._drawEdgeNodes.get(beforeIds[0]);
    const from: TargetPointRef | undefined = previous && graph?.nodes.some((n: PlanGraph['nodes'][number]) => n.id === previous.to)
      ? { kind: 'existing-node', node: previous.to } : this._chainStartTarget;
    const closes = beforePath.length >= 3 && this._samePt(pt, beforePath[0]);
    const target: TargetPointRef | undefined = closes && first && graph?.nodes.some((n: PlanGraph['nodes'][number]) => n.id === first.from)
      ? { kind: 'existing-node', node: first.from } : clickedTarget;
    const beforeGraphSources = this._wallGraphSources([]);
    const before = this._geometrySnapshot();
    if (before) before.wallChainSeedIds = [...beforeIds];
    const id = `partition-${crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;
    sp.partitions ||= [];
    sp.partitions.push({
      id,
      a: [last[0] / NORM_W, last[1] / NORM_W],
      b: [pt[0] / NORM_W, pt[1] / NORM_W],
      cm,
    });
    this.host._path = [...this.host._path, pt];
    this.host._wallChainSegmentCms = [...this.host._wallChainSegmentCms, cm];
    this.host._activeWallChainPartitionIds = [...beforeIds, id];
    this.host._wallChainRedo = [];
    if (!this._commitPhysicalGeometry(this.host._t('history.wall_segment'), before, [], true,
      { kind: 'partitions', ids: [id], endpointRefs: { [id]: [from, target] } })) {
      this.host._activeWallChainId = beforeChainId;
      this.host._activeWallChainPartitionIds = beforeIds;
      this.host._path = beforePath;
      this.host._wallChainSegmentCms = beforeCms;
      return;
    }
    const created = this._lastGraphEditResult?.operations.find(op => op.kind === 'create-edge'
      && op.edge.kind === 'partition' && op.edge.id === id);
    if (created?.kind === 'create-edge') {
      const { from, to } = created.edge;
      const nodes = this.host._curSpaceCfg?.plan_graph?.nodes || [];
      this._drawEdgeNodes.set(id, { from, to, toPoint: nodes.find((n: PlanGraph['nodes'][number])=>n.id===to)?.p });
      const point = (node: string) => {
        const found = nodes.find((n: PlanGraph['nodes'][number]) => n.id === node);
        return found ? pointToNumbers(decodePoint(found.p)).map(v => v * NORM_W) : undefined;
      };
      const a = point(from), b = point(to);
      if (a) this.host._path[this.host._path.length - 2] = a;
      if (b) this.host._path[this.host._path.length - 1] = b;
    }
    this._offerWallFaces(beforePath, beforePath.length - 1, beforeGraphSources);
  }


public _activeWallSourceKey(index: number): string {
    const id = this.host._activeWallChainPartitionIds[index];
    const segment = id
      ? this._planStructuralGeometrySnapshot().value.segments.find((item) => (
        item.sourceKind === 'partition' && item.sourceId === id
      ))
      : null;
    return segment ? `static:${segment.key}` : `active:${this.host._activeWallChainId || 'session'}:${index}`;
  }

/** One logical Draw segment may have several exact graph children after noding. */
private _activeWallSourceKeys(index: number): readonly string[] {
    const id = this.host._activeWallChainPartitionIds[index];
    if (!id) return [this._activeWallSourceKey(index)];
    const ranges = this._lastGraphEditResult?.mapping.edges[`partition:${id}`] || [];
    const ids = new Set([id, ...ranges.filter(range => range.ref.kind === 'partition').map(range => range.ref.id)]);
    const keys = this._planStructuralGeometrySnapshot().value.segments
      .filter(segment => segment.sourceKind === 'partition' && ids.has(segment.sourceId))
      .map(segment => `static:${segment.key}`);
    return keys.length ? keys : [this._activeWallSourceKey(index)];
  }

public _wallGraphSources(_path: readonly (readonly number[])[]): WallGraphSourceSegment[] {
    const staticGeometry = this._planStructuralGeometrySnapshot().value;
    return staticGeometry.segments.map((segment) => ({
      a: segment.a, b: segment.b, key: `static:${segment.key}`, contour: segment.sourceKind === 'room',
    }));
  }

public _wallFaceGraph(
    sources: readonly WallGraphSourceSegment[], epsilon: number,
  ): WallFaceGraph {
    // Exact JSON identity avoids stale topology. Source keys include real
    // open-span cuts/provenance; presentation opening cuts are intentionally
    // absent from the structural graph (#185).
    const key = `${this.host._space}|${epsilon}|${JSON.stringify(sources)}`;
    const cachedIndex = this.host._wallFaceGraphCache.findIndex((entry) => entry.key === key);
    if (cachedIndex >= 0) {
      const [cached] = this.host._wallFaceGraphCache.splice(cachedIndex, 1);
      this.host._wallFaceGraphCache.push(cached);
      return cached.value;
    }
    const value = buildWallFaceGraph(sources, epsilon);
    this.host._wallFaceGraphCache.push({ key, value });
    if (this.host._wallFaceGraphCache.length > 4) this.host._wallFaceGraphCache.shift();
    return value;
  }

public _offerWallFaces(
    beforePath: number[][],
    addedSegmentIndex = this.host._path.length - 2,
    beforeGraphSources?: WallGraphSourceSegment[],
  ): void {
    if (this.host._path.length < 2 || this.host._wallFaceBatch || this.host._roomDialog) return;
    const space = this.host._spaceModel();
    if (!space) return;
    const addedSourceKey = this._activeWallSourceKey(addedSegmentIndex);
    const addedSourceKeys = this._activeWallSourceKeys(addedSegmentIndex);
    const epsilon = this.host._gridPitch * 0.0002;
    let faces: WallGraphFace[];
    let after: WallGraphSourceSegment[];
    try {
      const before = beforeGraphSources || this._wallGraphSources(beforePath);
      after = this._wallGraphSources(this.host._path);
      faces = findNewWallFacesInGraphs(
        this._wallFaceGraph(before, epsilon), this._wallFaceGraph(after, epsilon),
        addedSourceKeys,
      );
    } catch {
      // Topology is advisory. The just-persisted draft remains the source of
      // truth and drawing can continue when malformed legacy geometry exists.
      return;
    }
    if (!faces.length) {
      const repair = planWallFaceRepair(after, {
        requiredSourceKey: addedSourceKey,
        maxDistance: wallCmToUnits(2, RENDER_UNITS_PER_CM),
        gridStep: this.host._snapPitch,
        epsilon,
      });
      if (repair.kind === 'ambiguous') {
        this.host._wallRepairDiagnostic = repair.proposals[0] || null;
        this.host._showToast(this.host._t(
          this.host._drawWallCm === 0 ? 'toast.zero_wall_ambiguous' : 'toast.wall_repair_ambiguous',
        ), this.host._drawWallCm === 0 ? 'toast.zero_wall_ambiguous' : 'toast.wall_repair_ambiguous');
        return;
      }
      if (repair.kind === 'repair') {
        const candidates = this._classifyWallFaces([{ ...repair.face, repair: repair.proposal }]);
        if (candidates.length) this._beginWallFaceBatch(candidates);
      }
      return;
    }

    const eligible = this._classifyWallFaces(faces);
    if (eligible.length) this._beginWallFaceBatch(eligible);
  }

private _classifyWallFaces(faces: WallFaceCandidate[]): WallFaceCandidate[] {
    const rooms = (this.host._spaceModel()?.rooms || []).flatMap(room => {
      const poly = roomPoly(room);
      return room.id && poly ? [{ id: room.id, poly }] : [];
    });
    return classifyWallFaceCandidates(faces, rooms, this.host._gridPitch * 0.0002)
      .filter(face => !this._overlapRoom(face.ring));
  }

public _beginWallFaceBatch(candidates: WallFaceCandidate[]): void {
    this.host._wallRepairDiagnostic = null;
    this.host._wallFaceBatch = {
      spaceId: this.host._space,
      geometryFingerprint: spacePhysicalGeometryFingerprint(this.host._curSpaceCfg!),
      candidates: [...candidates].sort((left, right) =>
        left.area - right.area || left.key.localeCompare(right.key)),
      index: 0,
      decisions: [],
      activePath: this.host._path.map((point) => [...point]),
      activeCms: [...this.host._wallChainSegmentCms],
      activePartitionIds: [...this.host._activeWallChainPartitionIds],
    };
    this._clearPlanSnapHover();
    this.host._nameSel = '';
    this.host._areaSel = '';
    this._resetRoomDialogFields();
    this.host._roomDialog = true;
    rememberRoomBaseline(this.host);
  }

private _roomFaceKey(): string {
    return `${this.host._space}|${this.host._cfgEpoch}|${this.host._gridPitch}`;
  }

/** Exact, unoccupied faces only: a gap is not a hovered room proposal. */
private _existingWallFaceAt(raw: number[]): WallFaceCandidate | null {
    const key = this._roomFaceKey(), epsilon = this.host._gridPitch * 0.0002;
    if (this._roomFaceCache?.key !== key) {
      let graph: WallFaceGraph | null = null;
      try { graph = this._wallFaceGraph(this._wallGraphSources([]), epsilon); }
      catch { /* Malformed legacy topology stays advisory, including on hover. */ }
      this._roomFaceCache = { key, graph, candidates: new Map(), paths: new Map(),
        // The rendered union already includes room walls, openings and extras.
        // Keep every fallback component, including its holes; never union again.
        masonry: this.host._wallUnionGeometry()?.components.map(component => component.geom as Geom) || [],
      };
    }
    const cache = this._roomFaceCache;
    if (!cache.graph) return null;
    const face = findWallFaceAtPoint(cache.graph, raw, epsilon);
    if (!face) return null;
    // Classification/clipping is per face/revision, never per mouse sample.
    if (!cache.candidates.has(face.key)) {
      let candidate: WallFaceCandidate | null = null;
      try { candidate = this._classifyWallFaces([{ ...face, existing: true }])[0] || null; }
      catch { /* An invalid legacy face must not break the pointer handler. */ }
      cache.candidates.set(face.key, candidate);
    }
    return cache.candidates.get(face.key) || null;
  }

public planSelectionOwnsPoint(event: Pick<MouseEvent, 'clientX' | 'clientY'>): boolean {
    const point = this._svgPoint(event);
    return !!(this.properties.planHit(point) || this._existingWallFaceAt(point));
  }

public _roomFaceObjectHit(raw: number[], path: readonly EventTarget[]): boolean {
    return !!this.properties.planHit(raw) || path.some(node => node instanceof Element && node.matches(
      '.physical-hit, .roomlabel, .rlhandle, button, [data-hp="wall-node"], [data-hp="opening"], [data-hp="stair"], [data-hp="stair-frame"]',
    ));
  }

public _clearRoomFaceHover(): void {
    if (!this._roomFaceHover) return;
    this._roomFaceHover = null;
    this.host._toastPresentation.clearHint('room-face');
    this.host.requestUpdate();
  }

public get roomFaceHoverPaths(): { fillD: string; outlineD: string } | null {
    const hover = this._roomFaceHover;
    return hover && hover.key === this._roomFaceKey() && this.host._mode === 'plan'
      && this.host._tool === 'select' && this.host._pointerModality.hoverEnabled
      && !this.host._editorSecondaryDialogBlocked && !this.host._modeTransitionBusy
      && !this.host._roomDialog && !this.host._pointers.size ? hover.paths : null;
  }

/** One clipping pass per face and structural revision; revisits are lookups. */
private _buildRoomFacePaths(face: WallFaceCandidate): { fillD: string; outlineD: string } | null {
    const polygon = (ring: number[][]): Geom => [ring.map(p => [p[0], p[1]] as [number, number])];
    try {
      let floor = polygon(face.ring);
      for (const component of this._roomFaceCache!.masonry) floor = difference(floor, component);
      // An occupied nested room is a hole, just as in the ordinary View hover.
      const rooms = (this.host._spaceModel()?.rooms || []).map(roomPoly)
        .filter((poly): poly is number[][] => !!poly);
      for (const island of islandsOf(face.ring, rooms)) floor = difference(floor, polygon(island));
      const d = polyclipPathD(floor);
      return d ? { fillD: d, outlineD: d } : null;
    } catch { return null; } // Unavailable paint never falls back onto masonry.
  }

private _hoverExistingWallFace(ev: MouseEvent, path: readonly EventTarget[]): void {
    if (!this.host._pointerModality.hoverEnabled || this.host._pointers.size
        || this.host._editorSecondaryDialogBlocked || this.host._modeTransitionBusy
        || this.host._roomDialog || this.host._path.length) {
      this._clearRoomFaceHover(); return;
    }
    const raw = this._svgPoint(ev);
    const face = this._roomFaceObjectHit(raw, path) ? null : this._existingWallFaceAt(raw);
    if (!face) { this._clearRoomFaceHover(); return; }
    const key = this._roomFaceKey();
    if (this._roomFaceHover?.key === key && this._roomFaceHover.face === face) return;
    const cache = this._roomFaceCache!;
    if (!cache.paths.has(face.key)) cache.paths.set(face.key, this._buildRoomFacePaths(face));
    const paths = cache.paths.get(face.key);
    if (!paths) { this._clearRoomFaceHover(); return; }
    // Share View paint without creating a Room or rebuilding a body union.
    this._roomFaceHover = { key, face, paths };
    this.host._toastPresentation.showHint(this.host._t('toast.room_face_create'), 'room-face');
    this.host.requestUpdate();
  }

public _offerExistingWallFace(raw: number[]): boolean {
    if (this.host._mode !== 'plan' || this.host._tool !== 'select'
        || this.host._path.length || this.host._wallFaceBatch || this.host._roomDialog) return false;
    const face = this._existingWallFaceAt(raw);
    if (!face) return false;
    if (!this.properties.beforeIntent(() => this._offerExistingWallFace(raw))) return true;
    this._clearRoomFaceHover();
    this.properties.clear();
    this.host._physicalSel = null;
    this.stairs.clearSelection();
    this._beginWallFaceBatch([face]);
    return true;
  }

public _columnClick(raw: number[]): void {
    const center = this._snap(raw);
    const cm = this.host._drawWallCm;
    if (cm == null) { this._showPhysicalRange(COLUMN_MAX_CM, 1); return; }
    if (!this.host._curSpaceCfg || this._limitReached('column')) return;
    const model = this.host._spaceModel();
    if (!model) return;
    const candidate: WallColumnCfg = {
      id: 'column-' + Date.now().toString(36), shape: 'square', center, cm: clampColumnCm(cm), angle: 0,
    };
    const duplicate = (model.wall_columns || []).find((c) =>
      sameColumnPlacement(c, candidate, this.host._gridPitch * 0.02));
    if (duplicate) {
      clearTimeout(this.host._duplicateColumnTimer);
      this.host._duplicateColumnId = duplicate.id;
      this.host._duplicateColumnTimer = window.setTimeout(() => {
        this.host._duplicateColumnId = null;
      }, 900);
      this.host._showToast(this.host._t('toast.column_duplicate'), 'toast.column_duplicate');
      return;
    }
    const before = this._geometrySnapshot();
    const sp = this.host._curSpaceCfg as any;
    sp.wall_columns ||= [];
    sp.wall_columns.push({ ...candidate, center: [center[0] / NORM_W, center[1] / NORM_W] });
    this._commitPhysicalGeometry(this.host._t('history.column_add'), before);
  }

public _openPhysicalDialog(
    kind: 'partition' | 'column', id: string,
  ): void {
    if (!this.properties.beforeIntent(() => this._openPhysicalDialog(kind, id), true)) return;
    if (!this.properties.select(kind, id)) return;
    const model = this.host._spaceModel();
    if (!model) return;
    if (kind === 'partition') {
      const p = model.partitions.find((x) => x.id === id);
      if (p) this.host._physicalDialog = {
        kind, id, cm: cmToField(p.cm, this.host._imperial), length: this.host._fmtLen(p.a, p.b),
      };
    } else if (kind === 'column') {
      const c = model.wall_columns.find((x) => x.id === id);
      if (c) this.host._physicalDialog = {
        kind, id, cm: cmToField(c.cm, this.host._imperial), shape: c.shape,
        angle: this.host._angleField(c.shape === 'square' ? canonicalColumnAngle(c.angle) : 0),
      };
    }
  }

public _savePhysicalDialog = (): void => {
    const d = this.host._physicalDialog;
    const sp = this.host._curSpaceCfg as any;
    const model = this.host._spaceModel();
    if (!d || !sp || !model) return;
    const raw = strictNumber(d.cm);
    if (raw == null) {
      this._showPhysicalRange(
        d.kind === 'column' ? COLUMN_MAX_CM : 100, d.kind === 'column' ? 1 : 0,
      );
      return;
    }
    const cmRaw = this.host._imperial ? raw * 2.54 : raw;
    const max = d.kind === 'column' ? COLUMN_MAX_CM : 100;
    const min = d.kind === 'column' ? 1 : 0;
    if (!Number.isFinite(cmRaw) || cmRaw < min || cmRaw > max) {
      this._showPhysicalRange(max, min);
      return;
    }
    if (d.kind === 'column') {
      const current = model.wall_columns.find((x) => x.id === d.id);
      if (!current) return;
      const rawAngle = strictNumber(d.angle || '0');
      if (d.shape !== 'circle'
          && (rawAngle == null || rawAngle < 0 || rawAngle >= 90)) {
        this.host._showToast(this.host._t('toast.physical_angle'), 'toast.physical_angle');
        return;
      }
      const candidate: WallColumnCfg = d.shape === 'circle'
        ? { id: d.id, shape: 'circle', center: current.center, cm: cmRaw }
        : { id: d.id, shape: 'square', center: current.center, cm: cmRaw,
            angle: rawAngle! };
      if (model.wall_columns.some((c) => c.id !== d.id
          && sameColumnPlacement(c, candidate, this.host._gridPitch * 0.02))) {
        this.host._showToast(this.host._t('toast.column_duplicate'), 'toast.column_duplicate');
        return;
      }
    }
    const before = this._geometrySnapshot();
    if (d.kind === 'partition') {
      const p = (sp.partitions || []).find((x: any) => x.id === d.id);
      if (p && cmRaw === 0 && zeroWallHasOpening(sp.openings, {
        kind: 'partition', id: d.id,
      })) {
        this.host._showToast(this.host._t('toast.zero_wall_opening_conflict'), 'toast.zero_wall_opening_conflict');
        return;
      }
      if (p) p.cm = cmRaw;
    } else if (d.kind === 'column') {
      const c = (sp.wall_columns || []).find((x: any) => x.id === d.id);
      if (c) {
        c.cm = clampColumnCm(cmRaw);
        c.shape = d.shape === 'circle' ? 'circle' : 'square';
        if (c.shape === 'square') c.angle = strictNumber(d.angle || '0')!;
        else delete c.angle;
      }
    }
    const committed = this._commitPhysicalGeometry(this.host._t('history.physical_edit'), before, [], true,
      d.kind === 'partition' ? { kind: 'partitions', ids: [d.id] } : { kind: 'metadata' });
    this.host._physicalDialog = null;
    if (!committed) this.host.requestUpdate();
  };

public _deletePhysicalSelection = async (): Promise<void> => {
    if (!this.properties.beforeIntent(() => { void this._deletePhysicalSelection(); })) return;
    const sel = this.host._physicalSel;
    const sp = this.host._curSpaceCfg as any;
    if (!sel || !sp) return;
    const before = this._geometrySnapshot();
    if (sel.kind === 'partition') {
      const hosted = (sp.openings || [])
        .filter((opening: OpeningCfg) => opening.host?.kind === 'partition'
          && opening.host.id === sel.id)
        .sort((a: OpeningCfg, b: OpeningCfg) => (a.host?.t || 0) - (b.host?.t || 0));
      if (hosted.length) {
        this.host._partitionDeleteDialog = {
          id: sel.id,
          openings: hosted.map((opening: OpeningCfg) => JSON.parse(JSON.stringify(opening))),
        };
        return;
      }
    }
    const key = sel.kind === 'partition' ? 'partitions' : 'wall_columns';
    sp[key] = (sp[key] || []).filter((x: any) => x.id !== sel.id);
    if (!sp[key].length) delete sp[key];
    if (this.host._activeWallChainPartitionIds.includes(sel.id)) this._cancelPath();
    this.host._physicalSel = null;
    this.host._physicalDialog = null;
    this._commitPhysicalGeometry(this.host._t('history.physical_delete'), before, [], true,
      sel.kind === 'partition' ? { kind: 'partitions', ids: [sel.id] } : { kind: 'metadata' });
  };

public _confirmPartitionDelete = (): void => {
    const dialog = this.host._partitionDeleteDialog;
    const sp = this.host._curSpaceCfg as any;
    if (!dialog || !sp) return;
    const before = this._geometrySnapshot();
    sp.partitions = (sp.partitions || []).filter((partition: PartitionCfg) =>
      partition.id !== dialog.id);
    if (!sp.partitions.length) delete sp.partitions;
    sp.openings = (sp.openings || []).filter((opening: OpeningCfg) =>
      opening.host?.kind !== 'partition' || opening.host.id !== dialog.id);
    if (!sp.openings.length) delete sp.openings;
    this.host._partitionDeleteDialog = null;
    this.host._physicalSel = null;
    this.host._physicalDialog = null;
    this._commitPhysicalGeometry(this.host._t('history.physical_delete'), before, [], true,
      { kind: 'partitions', ids: [dialog.id] });
  };

public _rszRooms(): { id: string; poly: number[][]; wall_ids?: string[] }[] {
    const out: { id: string; poly: number[][]; wall_ids?: string[] }[] = [];
    const space = this.host._spaceModel();
    if (!space) return out;
    for (const r of space.rooms) {
      const poly = r.id ? roomPoly(r) : null;
      if (poly) out.push({
        id: r.id!, poly,
        wall_ids: Array.isArray(r.wall_ids) ? [...r.wall_ids] : undefined,
      });
    }
    return coalesceResizeRooms(out, Math.max(1e-12, this.host._gridPitch * 1e-12));
  }

public _rszOpenings(): SafeOpeningIn[] {
    return this.host._openingsR.map((o) => ({
      id: o.id, x: o.rx, y: o.ry, length: o.rlen,
      hosted: o.host?.kind === 'partition', angle: o.angle, type: o.type,
    }));
  }

public _rszObstacles(): SafeResizeObstacle[] {
    const space = this.host._spaceModel();
    if (!space) return [];
    const obstacles: SafeResizeObstacle[] = [];
    for (const partition of space.partitions || []) {
      obstacles.push({
        kind: 'segment', a: [...partition.a], b: [...partition.b],
        half: wallCmToUnits(partition.cm, RENDER_UNITS_PER_CM) / 2,
      });
    }
    for (const column of space.wall_columns || []) {
      const half = wallCmToUnits(column.cm, RENDER_UNITS_PER_CM) / 2;
      obstacles.push({
        kind: 'circle', center: [...column.center],
        radius: column.shape === 'square' ? half * Math.SQRT2 : half,
      });
    }
    return obstacles;
  }

public _rszOptsFor(a: number[], b: number[]): SafeResizeOptions {
    const cm = thicknessCmAt(this.host._spaceWalls, a, b, this.host._wallKeyPitch, NORM_W);
    const exact = this.host._spaceWalls.filter((wall) => Array.isArray(wall.a) && Array.isArray(wall.b)
      && wall.a.length >= 2 && wall.b.length >= 2).map((wall) => ({
      wall,
      a: [wall.a![0] * NORM_W, wall.a![1] * this.host._spaceH],
      b: [wall.b![0] * NORM_W, wall.b![1] * this.host._spaceH],
    }));
    const axis = Math.abs(a[0] - b[0]) <= this.host._gridPitch * 0.05 ? 'v'
      : Math.abs(a[1] - b[1]) <= this.host._gridPitch * 0.05 ? 'h' : null;
    const overlaps = exact.filter((entry) => {
      if (!axis) return false;
      if (axis === 'h') {
        if (Math.abs(entry.a[1] - a[1]) > this.host._gridPitch * 0.05
            || Math.abs(entry.b[1] - a[1]) > this.host._gridPitch * 0.05) return false;
        return Math.min(Math.max(a[0], b[0]), Math.max(entry.a[0], entry.b[0]))
          - Math.max(Math.min(a[0], b[0]), Math.min(entry.a[0], entry.b[0])) > this.host._gridPitch * 0.05;
      }
      if (Math.abs(entry.a[0] - a[0]) > this.host._gridPitch * 0.05
          || Math.abs(entry.b[0] - a[0]) > this.host._gridPitch * 0.05) return false;
      return Math.min(Math.max(a[1], b[1]), Math.max(entry.a[1], entry.b[1]))
        - Math.max(Math.min(a[1], b[1]), Math.min(entry.a[1], entry.b[1])) > this.host._gridPitch * 0.05;
    });
    const exactCms = new Set(overlaps.map((entry) => Number(entry.wall.cm)).filter((value) => value > 0));
    return {
      minDim: this.host._cmToUnits(MIN_ROOM_CM),
      eps: this.host._gridPitch * 0.05,
      step: this.host._snapPitch,
      movingHalf: cm > 0 ? wallCmToUnits(cm, RENDER_UNITS_PER_CM) / 2 : 0,
      obstacles: this._rszObstacles(),
      thicknessConflict: exactCms.size > 1,
    };
  }

public _rszResolution(
    roomId: string, edge: number, renderSnapshot?: string,
  ): SafeResizeResolution {
    const snap = this.host._resize.snapshotIdentity || renderSnapshot || this._rszSnapshot();
    const key = `${this.host._space}|${this.host._snapPitch}|${snap}`;
    const cacheKey = `${roomId}:${edge}`;
    return this.host._resize.resolve(key, cacheKey, () => {
      const rooms = [...(this.host._resize.rooms || this._rszRooms())];
      const room = rooms.find((candidate) => candidate.id === roomId);
      const a = room?.poly?.[edge] || [0, 0];
      const b = room?.poly?.[(edge + 1) % (room?.poly?.length || 1)] || [0, 0];
      return resolveSafeResize(
        rooms, [...(this.host._resize.openings || this._rszOpenings())], roomId, edge,
        this._rszOptsFor(a, b),
      );
    });
  }

public _rszSnapshot(): string {
    return JSON.stringify(this._geometrySnapshot() || {
      spaceId: this.host._space, rooms: [], openings: [], walls: [], open_spans: [],
    });
  }

public _rszResetController(): void {
    this._resizeAtomMap = null;
    const hadPreview = this.host._resize.preview !== null;
    this.host._resize.reset();
    this.rszBodiesUnion.clear();
    if (hadPreview) this.host._cfgEpoch++;
  }

public _rszProjectPreview(
    snapshot: string,
    polys: Record<string, number[][]>,
    ops: Record<string, [number, number]>,
    changedRoomIds: readonly string[],
    sourceRooms: readonly { id: string; poly: number[][]; wall_ids?: string[] }[],
  ): ResizeProjectionResult<ResizePreview, ResizeWallArtifact> {
    // #329 AC7a: only the LAST projection may explain the refusal, so the
    // previous verdict never leaks into a rejection of another kind.
    this.host._rszLimitViolation = null;
    const real = this.host._serverCfg?.spaces.find((s: any) => s.id === this.host._space);
    if (!real || !this.host._serverCfg) return { ok: false, reason: 'missing-context' };
    const graphBaseSpace = real.plan_graph ? structuredClone(real) : null;
    const s = JSON.parse(snapshot) as SpaceGeometryState; // fresh deep copies every move — free to mutate
    const sp: any = {
      ...real,
      rooms: s.rooms,
      openings: s.openings || [],
    };
    for (const key of ['walls', 'wall_segments', 'open_spans', 'partitions', 'wall_columns', 'decor'] as const) {
      if (s[key] !== undefined) (sp as any)[key] = s[key];
      else delete (sp as any)[key];
    }
    for (const key of ['plan_x', 'plan_y', 'plan_scale', 'plan_scale_x', 'plan_scale_y', 'plan_angle', 'plan_opacity'] as const) {
      if (s.plan_transform?.[key] !== undefined) (sp as any)[key] = s.plan_transform[key];
      else delete (sp as any)[key];
    }
    const H = this.host._spaceH;
    if (this._resizeAtomMap?.snapshot !== snapshot) {
      const context = prepareResizeAtomContext(s.rooms, s.wall_segments || [], changedRoomIds);
      if (!context) return { ok: false, reason: 'wall-metadata' };
      this._resizeAtomMap = { snapshot, ...context };
    }
    for (const [id, poly] of Object.entries(polys)) {
      const r = sp.rooms.find((x: any) => x.id === id);
      if (!r) continue;
      let projected = poly;
      // The graph bridge binds real corners to exact source nodes itself. The
      // legacy catalogue adapter rejects a vanishing intermediate atom before
      // the graph can reconcile two T junctions into one X (#1383).
      if (!graphBaseSpace && Array.isArray(r.wall_ids)) {
        if (!Array.isArray(r.poly) || r.poly.length !== r.wall_ids.length) return { ok: false, reason: 'wall-metadata' };
        const source = sourceRooms.find(room => room.id === id);
        if (!source) return { ok: false, reason: 'wall-metadata' };
        let correspondence = this._resizeAtomMap.rooms.get(id);
        if (!correspondence) {
          correspondence = prepareResizeAtomProjection(
            r.poly.map((p: number[]) => [p[0] * NORM_W, p[1] * H]), source.poly,
            Math.max(1e-9, this.host._gridPitch * 1e-9),
          ) || undefined;
          if (!correspondence) return { ok: false, reason: 'wall-metadata' };
          this._resizeAtomMap.rooms.set(id, correspondence);
        }
        const restored = applyResizeAtomProjection(correspondence, poly);
        if (!restored) return { ok: false, reason: 'wall-metadata' };
        projected = restored;
      }
      r.poly = projected.map((p) => [p[0] / NORM_W, p[1] / H]);
      delete r.x; delete r.y; delete r.w; delete r.h; // a resized room is saved as a polygon
    }
    for (const [id, c] of Object.entries(ops)) {
      const o = (sp.openings || []).find((x: any) => x.id === id);
      if (!o) continue;
      o.x = c[0] / NORM_W;
      o.y = c[1] / H;
    }
    // Geometry that belongs to a wall must ride in the SAME live overlay as
    // its room polygons. Map from the immutable snapshot on every move (never
    // from the previous preview), so atomic identity and thickness cannot lag
    // behind or accumulate rounding error during a long drag.
    const oldSpans: [number[], number[]][] = [];
    const newSpans: [number[], number[]][] = [];
    const atomEps = Math.max(1e-12, this.host._wallKeyPitch * 1e-9);
    for (const id of changedRoomIds) {
      const oldR = sourceRooms.find((r) => r.id === id);
      const nr = sp.rooms.find((x: any) => x.id === id);
      if (!oldR || !nr?.poly) continue;
      const newPoly = polys[id]; // compatibility records map whole user-facing runs
      if (!newPoly) return { ok: false, reason: 'wall-metadata' };
      if (oldR.poly.length !== newPoly.length) continue;
      for (let i = 0; i < oldR.poly.length; i++) {
        oldSpans.push([oldR.poly[i], oldR.poly[(i + 1) % oldR.poly.length]]);
        newSpans.push([newPoly[i], newPoly[(i + 1) % newPoly.length]]);
      }
    }
    if (oldSpans.length && !graphBaseSpace) {
      if (Array.isArray(sp.walls) && sp.walls.length) {
        const rekeyed = rekeyWallsAfterMoveChecked(
          sp.walls, oldSpans, newSpans, this.host._wallKeyPitch, NORM_W, 'fixed-topology',
        );
        if (rekeyed.rejected) return { ok: false, reason: 'wall-metadata' };
        sp.walls = rekeyed.walls;
      }
    }
    let atomCandidate;
    let graphProjection: GraphEditResult<any> | undefined;
    try {
      atomCandidate = graphBaseSpace
        ? (graphProjection = commitGraphEditResult(graphBaseSpace, sp, { kind: 'resize', rooms: [...changedRoomIds] })).space
        : projectResizeStoredAtoms(sp, this._resizeAtomMap, new Set(changedRoomIds), atomEps);
    } catch { return { ok: false, reason: 'wall-metadata' }; }
    if (!atomCandidate) return { ok: false, reason: 'wall-metadata' };
    Object.assign(sp, atomCandidate);
    const wallCarriers: [number[], number[]][] = [];
    for (const room of sp.rooms || []) {
      const poly = roomPoly(room);
      if (!poly || poly.length < 2) continue;
      for (let index = 0; index < poly.length; index++) {
        wallCarriers.push([
          [poly[index][0] * NORM_W, poly[index][1] * NORM_W],
          [poly[(index + 1) % poly.length][0] * NORM_W,
            poly[(index + 1) % poly.length][1] * NORM_W],
        ]);
      }
    }
    // Old plans may contain explicit historical debt (for example an authored
    // off-grid thickness breakpoint). Safe Resize must not silently repair it,
    // but it may not create a new invalid record either. Remove byte-identical
    // old records as a multiset and prove only newly written/split records.
    // That keeps pointermove bounded by the touched thickness profile instead
    // of comparing every historical record with every carrier twice per frame.
    const wallSignature = (wall: WallEntry): string =>
      JSON.stringify([wall?.key, wall?.cm, wall?.a, wall?.b]);
    const oldWallCounts = new Map<string, number>();
    for (const wall of s.walls || []) {
      const key = wallSignature(wall);
      oldWallCounts.set(key, (oldWallCounts.get(key) || 0) + 1);
    }
    const changedWalls: WallEntry[] = [];
    for (const wall of sp.walls || []) {
      const key = wallSignature(wall);
      const remaining = oldWallCounts.get(key) || 0;
      if (remaining) oldWallCounts.set(key, remaining - 1);
      else changedWalls.push(wall);
    }
    if (!graphBaseSpace && wallRecordCarrierViolations(changedWalls, wallCarriers, this.host._wallKeyPitch,
      NORM_W, s.walls || []).length) return { ok: false, reason: 'wall-metadata' };
    const liveRoomIds = resizeLiveJunctionRoomIds(sp.rooms || [], changedRoomIds);
    const liveSpace = resizeLiveCandidateSpace(sp, liveRoomIds);
    const liveGeometry = liveSpace && this._rszSpaceCandidateGeometry(this.host._space, liveSpace);
    if (!liveSpace || !liveGeometry?.ok)
      return { ok: false, reason: 'physical-geometry' };
    // #329 AC7a: a step that would ADD a junction-limit violation is never
    // projected, so the drag stops at the last allowed position instead of
    // committing an impossible plan.
    const limitCandidate = {
      ...this.host._serverCfg,
      spaces: (this.host._serverCfg?.spaces || []).map(
        (space) => (space?.id === this.host._space ? sp : space),
      ),
    };
    // Graph previews reuse the exact, render-scale physical proof. Keep the
    // historical lightweight reader path before the first graph migration.
    try {
      this._resizePreviewNodes = liveSpace.plan_graph
        ? liveGeometry.wallGeometry?.multiWallNodes || null
        : multiWallNodesForGeometry(liveSpace.rooms, liveSpace.walls as unknown as WallEntry[],
          [], GRID_STEP_N, RENDER_UNITS_PER_CM, NORM_W);
    } catch { this._resizePreviewNodes = null; }
    let limited: JunctionLimitViolation[];
    try {
      const affected = new Set(changedRoomIds);
      const next = this.host._junctionLimitViolations(limitCandidate, this.host._space,
        liveSpace.plan_graph ? liveGeometry.wallGeometry
          : { status: 'lightweight', multiWallNodes: this._resizePreviewNodes }, affected);
      const baseline = this._resizeBaselineLimits.filter(
        (item) => item.rule !== 'clearance' || affected.has(item.subject));
      limited = increasedViolations(next, baseline);
    } catch {
      limited = [{ rule: 'check_failed', subject: this.host._space, actual: 0, limit: 0 }];
    }
    if (limited.length) {
      this.host._rszLimitViolation = limited[0];
      return { ok: false, reason: 'junction-limit' };
    }
    return {
      ok: true,
      value: {
        preview: { space: this.host._space, sp, roomIds: [...changedRoomIds], ...(graphBaseSpace ? { graphBase: graphBaseSpace.plan_graph } : {}) },
        beforeWalls: s.walls || [],
        afterWalls: sp.walls || [], artifact: null,
        ...(graphProjection ? { graphWallRecords: graphProjection.resizeWallRecords } : {}),
      },
    };
  }
/**
 * #769: a resize moves rooms, walls and room openings, never partitions,
 * columns or the host of a partition opening, so the physical bodies of the
 * preview record are those of the stored one: the cache is re-keyed, not
 * rebuilt (smoke #769 AC8 c compares them with a fresh card). The local
 * preflight publishes no floor-wide artifact. Live paint now requests the
 * canonical preview union through the card's keyed miss branch (#1383), so
 * its cost and saved-floor cache lifetime are checked by the addressed
 * large-house interaction benchmark and floor-cache smoke.
 */
public _rszAcceptPreview(
    _preview: ResizePreview | null, _wallGeometry: ResizeWallArtifact | null,
  ): void {
    this.host._cfgEpoch++;
    if (this.host._physicalBodiesCache) this.host._physicalBodiesCache.key = physicalBodiesKey(
      this.host._floorKey(this.host._space), RENDER_UNITS_PER_CM);
  }

public _rszSpaceCandidateGeometry(spaceId: string, sp: any): {
    ok: boolean;
    wallGeometry: ReturnType<typeof wallBodiesGeometry> | null;
  } {
    if (!this.host._serverCfg) return { ok: false, wallGeometry: null };
    const candidate = {
      ...this.host._serverCfg,
      spaces: this.host._serverCfg.spaces.map((space) =>
        space.id === spaceId ? sp : space),
    } as ServerConfig;
    let wallGeometry: ReturnType<typeof wallBodiesGeometry> | null = null;
    try {
      const check = this.host._checkSpacePhysicalGeometry(
        candidate, spaceId, (geometry) => { wallGeometry = geometry; },
      );
      return { ok: check.ok, wallGeometry };
    } catch {
      return { ok: false, wallGeometry: null };
    }
  }

public _rszSpaceCandidateRenderable(spaceId: string, sp: any): boolean {
    this._resizePhysicalProof = null;
    if (!this.host._serverCfg) return false;
    try {
      const candidate = {
        ...this.host._serverCfg,
        spaces: this.host._serverCfg.spaces.map((space) =>
          space.id === spaceId ? sp : space),
      } as ServerConfig;
      this._resizePhysicalProof = physicalCandidateProof(candidate, spaceId,
        (config, id, capture) => this.host._checkSpacePhysicalGeometry(config, id, capture));
      return this._resizePhysicalProof.result.ok;
    } catch {
      return false;
    }
  }

public _rszCandidateRenderable(preview: { space: string; sp: any } | null): boolean {
    if (!preview || preview.space !== this.host._space) {
      this._resizePhysicalProof = null;
      return false;
    }
    return this._rszSpaceCandidateRenderable(preview.space, preview.sp);
  }

public _rszEdgeDown(ev: PointerEvent, roomId: string, edge: number): void {
    if (this.host._tool !== 'resize' || this.host._resize.dragging) return;
    this._resizeBaseFrameStable = true;
    ev.stopPropagation();
    ev.preventDefault();
    const rooms = this._rszRooms();
    const resolution = this._rszResolution(roomId, edge);
    if (!resolution.enabled) {
      this.host._showToast(this._rszReasonText(resolution.reason), `resize.disabled.${resolution.reason}`);
      return;
    }
    this._clearPlanSnapHover();
    capturePointer(ev);
    const plan = resolution.plan;
    try {
      this._resizeBaselineLimits = this.host._junctionLimitViolations(
        this.host._serverCfg, this.host._space, null, new Set(plan.roomIds));
    } catch { this._resizeBaselineLimits = []; }
    const start = this._svgPoint(ev);
    // #769: the card's own union key of the shown floor (its model's room count).
    const space = this.host._spaceModel();
    const unionKey = space ? wallUnionKey(this.host._floorKey(space.id), space.rooms.length) : null;
    const shown = this.host._wallUnionCache;
    const wallUnionBefore = unionKey !== null && shown?.key === unionKey ? shown.value : null;
    const snapshotIdentity = this._rszSnapshot();
    this._resizeAtomMap = null;
    this.rszBodiesUnion.clear();
    this.host._resize.begin({
      pointerId: ev.pointerId, start: [start[0], start[1]], roomId, plan,
      options: this._rszOptsFor(plan.a, plan.b), rooms,
      openings: this._rszOpenings(), snapshotIdentity,
      before: JSON.parse(snapshotIdentity) as SpaceGeometryState,
      wallUnionBefore,
      epochBefore: this.host._cfgEpoch,
    });
  }

public _rszReasonText(reason: SafeResizeReason): string {
    return this.host._t(`resize.disabled.${reason}` as I18nKey);
  }

public _rszDisabledActivate(ev: Event, reason: SafeResizeReason): void {
    ev.stopPropagation();
    ev.preventDefault();
    this.host._showToast(this._rszReasonText(reason), `resize.disabled.${reason}`);
  }

public _rszDisabledKey(ev: KeyboardEvent, reason: SafeResizeReason): void {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    this._rszDisabledActivate(ev, reason);
  }

public _rszMove(ev: PointerEvent): void {
    if (!this.host._resize.ownsPointer(ev.pointerId)) return;
    ev.stopPropagation();
    queueHouseplanPointerMove(this.host, 'resize', () => this._rszMoveNow(ev));
  }
private _rszMoveNow(ev: PointerEvent): void {
    if (!this.host._resize.ownsPointer(ev.pointerId)) return;
    ev.stopPropagation();
    const p = this._svgPoint(ev);
    const result = this.host._resize.move({
      pointerId: ev.pointerId,
      point: [p[0], p[1]],
      step: this.host._snapPitch,
      snap: (point, origin) => [
        origin[0] + snapToGrid(point[0] - origin[0], this.host._snapPitch),
        origin[1] + snapToGrid(point[1] - origin[1], this.host._snapPitch),
      ],
      project: (snapshot, polys, openings, changedRoomIds, rooms) =>
        this._rszProjectPreview(snapshot, polys, openings, changedRoomIds, rooms),
      publish: (preview, artifact) => this._rszAcceptPreview(preview, artifact),
      measure: (candidate, plan) => this._rszEdgeLabels(candidate, plan),
    });
    if (result.kind === 'rejected') {
      // Persistence metadata is part of the geometry transaction. If wall or
      // virtual-span rekeying would be lossy, keep the last complete preview:
      // the pointer visibly stops there and pointerup can commit only that
      // already-rendered safe candidate.
      if (result.notify) {
        // #329 AC7a: a step stopped by a junction limit names THAT rule — the
        // generic "geometry cannot be saved" wording would hide which limit
        // the wall ran into.
        this.host._showToast(this.host._rszLimitViolation
          ? `${this.host._t('resize.limit_stopped')} — `
            + this._junctionLimitLabel(this.host._rszLimitViolation)
          : this.host._t('resize.preview_failed'), (this.host._rszLimitViolation) ? ('message') : ('resize.preview_failed'));
      }
      this.host.requestUpdate();
      return;
    }
    if (result.kind === 'accepted') this.host.requestUpdate();
  }

public _rszUp(ev: PointerEvent): void {
    flushHouseplanPointerMove(this.host, 'resize');
    if (!this.host._resize.ownsPointer(ev.pointerId)) return;
    this._clearPlanSnapHover();
    ev.stopPropagation();
    const result = this.host._resize.finish({
      pointerId: ev.pointerId,
      currentSnapshotIdentity: this._rszSnapshot(),
      validatePreview: (preview) => this._rszCandidateRenderable(preview),
    });
    this._resizeAtomMap = null;
    this.rszBodiesUnion.clear();
    if (result.kind === 'no-op') {
      // HP-1550-01: nothing to restore — the preview never touched the config
      this.host._cfgEpoch++;
      this.host.requestUpdate();
      return;
    }
    if (result.kind === 'rejected') {
      this.host._cfgEpoch++;
      this.host._showToast(this.host._t('resize.commit_failed'), 'resize.commit_failed');
      this.host.requestUpdate();
      return;
    }
    // Commit the exact preview in one step. No simplify/rebuild pass is allowed:
    // preview and persistence share the same fixed-topology candidate.
    const preview = result.preview;
    const sp = this.host._serverCfg?.spaces.find((space) => space.id === preview.space);
    if (sp) {
      if (preview.sp.plan_graph) sp.plan_graph = preview.sp.plan_graph;
      sp.rooms = preview.sp.rooms;
      sp.openings = preview.sp.openings;
      if (Array.isArray(preview.sp.walls)) {
        if (preview.sp.walls.length) sp.walls = preview.sp.walls;
        else delete sp.walls;
      }
      if (Array.isArray(preview.sp.wall_segments)) sp.wall_segments = preview.sp.wall_segments;
    }
    // the click synthesized after the drag must not re-pick the selection
    this.host._suppressClick = true;
    setTimeout(() => (this.host._suppressClick = false), 0);
    this._commitPhysicalGeometry(this.host._t('history.resize_room'), result.before, [], true,
      preview.graphBase ? { kind: 'prepared', base: preview.graphBase }
        : { kind: 'resize', rooms: preview.roomIds });
    this.host.requestUpdate();
  }

public _rszCancelDrag(pointerId?: number): void {
    cancelHouseplanPointerMove(this.host, 'resize');
    const result = this.host._resize.cancel(this._rszSnapshot(), pointerId);
    this.rszBodiesUnion.clear();
    if (result.kind !== 'no-op') this._resizeAtomMap = null;
    if (result.kind === 'no-op') return;
    this._clearPlanSnapHover();
    // An identical cancel reuses the pre-drag structural caches and writes nothing.
    if (result.restoreEpoch !== null) this.host._cfgEpoch = result.restoreEpoch;
    else this.host._cfgEpoch++;
    if (this.host._physicalBodiesCache) this.host._physicalBodiesCache.key = physicalBodiesKey(
      this.host._floorKey(this.host._space), RENDER_UNITS_PER_CM);
    if (result.restoreWallUnion) {
      // Alias the already-proved pre-drag union under the restored floor key (#744).
      const space = this.host._spaceModel();
      if (space) this.host._wallUnionCache = writeWallUnionPool(this.host._wallUnionPool, {
        key: wallUnionKey(this.host._floorKey(space.id), space.rooms.length),
        value: result.restoreWallUnion,
      });
    }
    // Retain the canonical frame only when the drag was actually painted in
    // the isolated plan-editor layer. Programmatic/non-editor callers still
    // need a full render to replace their preview DOM.
    if (result.restoreEpoch !== null && this.host._mode === 'plan'
        && this._resizeBaseFrameStable) this.host._terminalFrame = 1;
    this.host.requestUpdate();
  }

public _rszPointerCancel(ev: PointerEvent): void {
    if (!this.host._resize.ownsPointer(ev.pointerId)) return;
    ev.stopPropagation();
    this._rszCancelDrag(ev.pointerId);
  }

public _rszEdgeLabels(
    res: { polys: Record<string, number[][]> }, plan: SafeResizePlan,
    sourceRooms: readonly { id: string; poly: number[][] }[] | null = this.host._resize.rooms,
  ): ResizeLiveLabel[] {
    const rooms = sourceRooms;
    const labels: ResizeLiveLabel[] = [];
    if (!rooms) return labels;
    // Lengths use the common two-sided resolver. Areas retain their existing
    // owner/placement and exact accepted Resize candidate.
    // Live areas sit beside the moving wall, one on each owner side. Placement
    // is pure screen-space math fed by the stage size cached by ResizeObserver;
    // no pointermove DOM measurement is allowed.
    const imperial = this.host.planHost.environment.units.length === 'mi';
    const ids = plan.roomIds;
    const walls = this.host._spaceWalls;
    const physical = this.host._physicalBodiesR();
    // #814: one union of the unchanged bodies for every room and step of the gesture.
    const obstacles = this.rszBodiesUnion.read(physical, String(RENDER_UNITS_PER_CM));
    const base = this.host._baseVb();
    const currentView = this.host._view && this.host._view.w > 0 && this.host._view.h > 0
      ? this.host._view
      : { x: base[0], y: base[1], w: base[2], h: base[3] };
    const [cachedW, cachedH] = this.host._lastValidStageSize || [currentView.w, currentView.h];
    const view = {
      ...currentView,
      stageWidth: Math.max(1, cachedW),
      stageHeight: Math.max(1, cachedH),
    };
    const space = this.host._spaceModel();
    const cfgSize = this.host._config?.icon_size ?? 2.5;
    const iconPct = cfgSize > 8 ? 2.5 : cfgSize;
    const iconPx = space
      ? iconCqw(iconPct, space, currentView.w, this.host._kiosk ? this.host._kioskScale.icon : 1)
          * view.stageWidth / 100
      : 24;
    const gearHeightPx = Math.max(10, iconPx * 0.77);
    const gearText = this.host._t('room.settings_short');
    // Mirrors the CSS proportions conservatively: icon + gap + two paddings +
    // localized text at the button's 0.42*height font size.
    const gearWidthPx = gearHeightPx * (
      0.55 + 0.35 * 0.42 + 0.76 + Math.max(1, gearText.length) * 0.66 * 0.42
    );
    for (const id of ids) {
      const poly = res.polys[id] || rooms.find((r) => r.id === id)!.poly;
      const room = space?.rooms.find((candidate) => candidate.id === id);
      const gearCenter = room
        ? (this.roomGear.previewCenter(room, poly, space!.id) || poleOfInaccessibility(poly))
        : poleOfInaccessibility(poly);
      // The preview is already the active render model. Reuse the same shared
      // masonry union + contour cache that the following render consumes;
      // rebuilding both independently here doubled one Resize frame.
      const floor = walls.length && space
        ? (innerContourForRoom(
          space.rooms, id, walls, this.host._openCuts(), this.host._wallKeyPitch,
          RENDER_UNITS_PER_CM, NORM_W, null, this._resizePreviewNodes,
        ) || poly)
        : poly;
      const m2 = renderAreaToM2(
        physical.length ? geometryArea(floorMinusObstacles(floor, obstacles)) : polygonArea(floor));
      const text = formatArea(m2, imperial);
      const placement = placeResizeAreaLabel({
        poly,
        edge: plan.edgeByRoom[id],
        text,
        view,
        gearCenter,
        gearWidthPx,
        gearHeightPx,
      });
      labels.push({
        kind: 'area', roomId: id,
        x: placement.anchor[0], y: placement.anchor[1], text, placement,
      });
    }
    return labels;
  }

public _renderResizeMeasurements(): TemplateResult | typeof nothing {
    const live = this.host._resize.liveLabels;
    if (!live?.length) return nothing;
    const areas = live.filter((label) => label.kind === 'area');
    return svg`<g class="rszmeasurelayer" aria-hidden="true" pointer-events="none">
      ${areas.map((label) => svg`<line class="rszleader" data-hp="resize-area-leader"
        data-room=${label.roomId}
        x1=${label.placement.leader.a[0]} y1=${label.placement.leader.a[1]}
        x2=${label.placement.leader.b[0]} y2=${label.placement.leader.b[1]}></line>`)}
    </g>`;
  }

public _renderResizeLayer(
    view: { x: number; y: number; w: number; h: number }, roomIds?: readonly string[],
  ): TemplateResult {
    const hr = Math.max(view.w * 0.013, 5); // finger-sized HIT radius on touch, like .vacfithandle
    // Wall-handle glyph: half the old circle — a wall segment with two arrows
    // pointing perpendicular to it (the directions the wall can be dragged).
    // Drawn in local coords (wall along X), rotated per edge at render time.
    // The invisible circle above keeps the full finger-sized hit area and the
    // HP-1550-04 hit-test priority over openings.
    const s = hr / 2, f = (v: number) => v.toFixed(1);
    const iconD =
      `M ${f(-0.7 * s)} 0 H ${f(0.7 * s)}` +
      ` M 0 ${f(-0.22 * s)} V ${f(-s)} M ${f(-0.32 * s)} ${f(-0.6 * s)} L 0 ${f(-s)} L ${f(0.32 * s)} ${f(-0.6 * s)}` +
      ` M 0 ${f(0.22 * s)} V ${f(s)} M ${f(-0.32 * s)} ${f(0.6 * s)} L 0 ${f(s)} L ${f(0.32 * s)} ${f(0.6 * s)}`;
    const parts: TemplateResult[] = [];
    const rooms = this._rszRooms();
    // A geometry snapshot is a deep clone/serialization. It is the cache key
    // for every handle in this frame, so compute it once per layer render —
    // never once per room edge. During a drag the immutable gesture snapshot
    // remains authoritative inside _rszResolution.
    const renderSnapshot = this.host._resize.snapshotIdentity || this._rszSnapshot();
    const visibleRooms = roomIds?.length ? new Set(roomIds) : null;
    for (const r of rooms) {
      if (visibleRooms && !visibleRooms.has(r.id)) continue;
      for (let i = 0; i < r.poly.length; i++) {
        const a = r.poly[i], b = r.poly[(i + 1) % r.poly.length];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < this.host._gridPitch) continue;
        const mx = f((a[0] + b[0]) / 2), my = f((a[1] + b[1]) / 2);
        const ang = f(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI);
        const resolution = this._rszResolution(r.id, i, renderSnapshot);
        const disabled = !resolution.enabled;
        const reason = disabled ? this._rszReasonText(resolution.reason) : this.host._t('title.markup_resize');
        parts.push(svg`<circle data-hp="room-resize" data-room=${r.id} data-edge=${i} class="rszhandle ${disabled ? 'disabled' : ''}"
          cx="${mx}" cy="${my}" r="${f(hr)}" tabindex="0" role="button"
          aria-disabled="${disabled ? 'true' : 'false'}" aria-label="${reason}"
          @pointerdown=${(e: PointerEvent) => this._rszEdgeDown(e, r.id, i)}
          @pointermove=${(e: PointerEvent) => this._rszMove(e)}
          @pointerup=${(e: PointerEvent) => this._rszUp(e)}
          @pointercancel=${(e: PointerEvent) => this._rszPointerCancel(e)}
          @lostpointercapture=${(e: PointerEvent) => this._rszPointerCancel(e)}
          @click=${disabled ? (e: Event) => this._rszDisabledActivate(e, resolution.reason) : null}
          data-hp-tooltip=${reason} @keydown=${disabled ? (e: KeyboardEvent) => this._rszDisabledKey(e, resolution.reason) : null}>

        </circle>`);
        parts.push(svg`<g class="rszicon ${disabled ? 'disabled' : ''}" transform="translate(${mx} ${my}) rotate(${ang})"><path class="rszhalo" d="${iconD}"></path><path class="rszink" d="${iconD}"></path></g>`);
      }
    }
    return svg`<g class="resize-layer">${parts}</g>`;
  }

public _partitionOpeningCuts(
    space: SpaceModel | undefined = this.host._spaceModel(),
    accept: (opening: OpeningCfg) => boolean = () => true,
  ): PartitionOpeningCut[] {
    if (!space) return [];
    const config = this.host._curSpaceCfg?.id === space.id ? this.host._curSpaceCfg : null;
    const openings = geometryOpenings(
      config, space, RENDER_UNITS_PER_CM, NORM_W,
    );
    return geometryPartitionOpeningCuts(openings, accept);
  }

public _decorSnapGeometry(excludeId?: string | readonly string[]): SnapGeometry {
    const space = this.host._spaceModel();
    if (!space) return { points: [], segments: [] };
    const excluded = new Set(typeof excludeId === 'string' ? [excludeId] : excludeId);
    const cacheKey = typeof excludeId === 'string' ? excludeId : JSON.stringify(excludeId ?? []);
    const cached = this.host._decorSnapCache;
    if (cached && cached.epoch === this.host._cfgEpoch && cached.space === this.host._space
        && cached.height === this.host._decorH && cached.exclude === cacheKey) {
      return cached.geometry;
    }
    const items = this.host._decorList;
    const parts: SnapGeometry[] = [];
    for (const shape of items) {
      if (excluded.has(shape.id) || shape.kind === 'furniture' && tvCabinet(items, shape)) continue;
      if (shape.kind === 'line') {
        const a = [shape.x1 * NORM_W, shape.y1 * this.host._decorH];
        const b = [shape.x2 * NORM_W, shape.y2 * this.host._decorH];
        parts.push({
          points: [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]],
          segments: [{ a, b }],
        });
      } else if (shape.kind === 'text') {
        parts.push({ points: [[shape.x * NORM_W, shape.y * this.host._decorH]], segments: [] });
      } else {
        const box = this.host._decorBoxOf(shape);
        if (box) parts.push(boxAnchors(box));
      }
    }
    for (const room of space.rooms) {
      const poly = roomPoly(room);
      if (!poly?.length) continue;
      parts.push({
        points: poly.flatMap((p, i) => {
          const q = poly[(i + 1) % poly.length];
          return [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]];
        }),
        segments: poly.map((p, i) => ({ a: p, b: poly[(i + 1) % poly.length] })),
      });
    }
    const geometry = mergeSnapGeometry(parts);
    this.host._decorSnapCache = {
      epoch: this.host._cfgEpoch, space: this.host._space, height: this.host._decorH,
      exclude: cacheKey, geometry,
    };
    return geometry;
  }

public _decorSnap(raw: number[], pointerType = 'mouse', excludeId?: string | readonly string[], origin?: number[]): number[] {
    const stage = this.host._stageEl;
    const view = this.host._viewOr(this.host._baseVb());
    const px = pointerType === 'touch' || pointerType === 'pen' ? 14 : 8;
    const tolerance = stage ? (view.w / Math.max(1, stage.clientWidth)) * px : this.host._gridPitch;
    return snapDecorPoint(
      raw, this._decorSnapGeometry(excludeId), tolerance,
      (point) => origin
        ? point.map((v, i) => origin[i] + snapToGrid(v - origin[i], this.host._snapPitch))
        : this._snap(point),
    ).point.map(clampCanvasR);
  }

public _replaceDecor(id: string, patch: Partial<DecorShape>): void {
    const sp = this.host._curSpaceCfg;
    if (!sp) return;
    sp.decor = this.host._decorList.map((shape) => shape.id === id ? { ...shape, ...patch } : shape);
    // The edited shape is excluded from the gesture's magnet candidates, so
    // keep the cached geometry of every *other* object across pointermoves.
    // A different exclude id/cache key rebuilds it when the next gesture starts.
    this.host.requestUpdate();
  }

public _cancelDecorGesture(): void {
    const backdropActive = this.backdropGesture.active;
    cancelHouseplanPointerMove(this.host, 'decor-transform');
    cancelHouseplanPointerMove(this.host, 'decor-move');
    cancelHouseplanPointerMove(this.host, 'backdrop');
    const selection = this.host._decorMove?.selection;
    const validContext = !selection || this._decorSelectionPressCurrent(selection);
    const before = validContext ? this.host._decorMove?.before || this.host._dtDrag?.before || this.backdropGesture.before : null;
    const sp = before && this.host._serverCfg?.spaces.find((space) => space.id === before.spaceId);
    if (before && sp) {
      const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));
      if (before.decor !== undefined) sp.decor = copy(before.decor);
      else delete sp.decor;
      for (const key of ['plan_x', 'plan_y', 'plan_scale', 'plan_scale_x', 'plan_scale_y', 'plan_angle', 'plan_opacity'] as const)
        delete sp[key];
      Object.assign(sp, copy(before.plan_transform || {}));
      // The restored transform is byte-identical; keep geometry caches.
      this.host._decorSnapCache = null;
    }
    this.host._decorMove = null;
    this.host._dtDrag = null; this._decorRotationInput=null;
    this.backdropGesture.reset();
    // The cancel frame may retain Lit's stage binding. Retire only this
    // owner's grabbing class; the selected backdrop tool keeps its grab cursor.
    if (backdropActive) this.host._stageEl?.classList.remove('bdgrabbing');
    // Mark after named terminal setters; only the unnamed cancel frame may be retained.
    if (before && sp && this.host._mode === 'decor') this.host._terminalFrame = 1;
    this.host.requestUpdate();
  }

/** The pointer that went down on empty space under Select, until it is lifted. */
private _decorEmptyPress: number | null = null;

/** Empty space clears the selection when the press stayed a tap (#1955). */
public decorEmptyRelease(ev: PointerEvent, tap: boolean): void {
    if (this._decorEmptyPress !== ev.pointerId) return;
    this._decorEmptyPress = null;
    if (!tap || this.host._mode !== 'decor' || this.host._decorTool !== 'select') return;
    this.properties.clear();
    this.host._decorSel = null;
  }

public _decorPointerDown(ev: PointerEvent): boolean {
    this._decorEmptyPress = null;
    const t = this.host._decorTool;
    // #369(е): only the primary mouse button places objects — a right/middle
    // click with an armed tool must not stamp furniture or start a shape.
    // Touch/pen keep their own transactions (button is 0/-1 there).
    if (ev.pointerType === 'mouse' && ev.button !== 0
        && t !== 'select' && t !== 'erase') return false;
    // A DRAWING tool owns the whole canvas. Pressing on top of an existing
    // shape must start a NEW figure at that very point — otherwise a line can
    // never begin at the end of another line, because the old line grabs the
    // press first (owner, 2026-08-04). Only select/erase talk to shapes, and
    // only for them does the shape's own handler get to deal with the event.
    const onShape = (t === 'select' || t === 'erase')
      ? ((ev.target as HTMLElement).closest?.('.dshape') as SVGElement | null)
      : null;
    if (onShape && (t === 'erase' || ev.pointerType !== 'mouse')) return true;
    if (t === 'select' && ev.pointerType === 'mouse') {
      const id = this.interaction.decorOwner(ev, '');
      const shape = this.host._decorList.find(item => item.id === id);
      if (shape) { this._decorShapeDown(ev, shape); return true; }
    }
    if (t === 'line') { this.decorLine.pointerDown(ev); return false; }
    if (t === 'rect' || t === 'ellipse') {
      ev.preventDefault();
      const p = this._decorSnap(this._svgPoint(ev), ev.pointerType);
      this.host._decorDraft = { kind: t, a: p, b: p, pid: ev.pointerId };
      capturePointer(ev);
      return true;
    }
    if (t === 'text') {
      // …and the press did NOT land on an existing label: those are the one
      // exception to the inertness above (see _decorShapeDown).
      const p = this._decorSnap(this._svgPoint(ev), ev.pointerType);
      this.host._decorTextDialog = {
        x: clampCanvasN(p[0] / NORM_W), y: clampCanvasN(p[1] / this.host._decorH),
        text: '', color: this.host._decorStyle.color, opacity: this.host._decorStyle.opacity,
        angle: '0', sizeCm: 30,
      };
      this.host._decorTextSelection = { start: 0, end: 0 };
      return true;
    }
    if (t === 'furniture' || t === 'image') {
      // The furniture tool is a STAMP: the palette arms a symbol, the press
      // puts it down at its real size and the editor goes back to `select`
      // with the new piece selected (owner: «сразу выделен»). Without an armed
      // symbol the press does nothing but keep the pan — pressing the canvas
      // must not silently place whatever was chosen last week.
      const palette = t === 'furniture' ? this.host._furnPalette : this.host._decorImagePalette;
      if (!palette) return false;
      ev.preventDefault();
      const pointerType = ev.pointerType || 'mouse';
      const model = t === 'image' && !!this.host._decorImagePalette?.modelPlacement;
      const pending = this.host._furnTouchPending;
      if (model || pointerType === 'mouse') {
        if (!model && t === 'image') {
          this._decorImagePlace(this._svgPoint(ev), pointerType);
          return true;
        }
        if (model && pending && pending.pid !== ev.pointerId) {
          pending.cancelled = true;
          return false; // Let the stage start a pinch with the new pointer.
        }
        const target = this.host._stageEl;
        try { target?.setPointerCapture(ev.pointerId); } catch { /* Browser may already have retired the pointer. */ }
        this.host._furnTouchPending = { pid: ev.pointerId, sx: ev.clientX, sy: ev.clientY, pointerType,
          cancelled: false, mouse: { space: this.host._space, palette,
            claim: this.host._configWriteContext.claim(), target, captured: !!target?.hasPointerCapture(ev.pointerId) } };
        return false; // The stage owns a drag. A stationary release stamps.
      }
      if (pending && pending.pid !== ev.pointerId) {
        pending.cancelled = true;
        this.host._furnPreviewInput = null;
        return true;
      }
      this.host._furnTouchPending = {
        pid: ev.pointerId,
        sx: ev.clientX,
        sy: ev.clientY,
        pointerType,
        cancelled: false,
      };
      this.host._furnPreviewInput = null;
      capturePointer(ev);
      return true;
    }
    // Empty-space selection belongs only to Select. Erase is an object
    // command: a miss must be a true no-op. With SVG text its painted glyphs
    // do not cover the whole logical label box, so clearing here made a click
    // between letters appear to erase only the selection outline.
    // The press may still become a pan or a pinch, so the release decides
    // (decorEmptyRelease): looking at another part of the plan is not a change
    // of selection, exactly as in the Plan and Devices editors (#1955).
    this._decorEmptyPress = t === 'select' ? ev.pointerId : null;
    // …and under its own tool the picture is grabbable by its body
    // (docs/DECOR-EDITOR.md §3.2). Only INSIDE the image rect: press beside the
    // picture and the plane still pans with one finger.
    // During calibration the stage owns the entire gesture; only a tap picks a point.
    if (this.backdropGesture.calibration) return false;
    if (this.backdropGesture.movable && this._backdropHit(ev)) {
      ev.preventDefault();
      if (!this.properties.select('backdrop', this.host._space)) return true;
      return this.backdropGesture.begin(ev);
    }
    return false; // pan is allowed
  }

private _backdropHit(ev: MouseEvent): number[] | null {
    const r = this.backdropGesture.rect;
    if (!r) return null;
    const p = this._svgPoint(ev);
    const a = (-normalizeAngle(r.angle) * Math.PI) / 180;
    const dx = p[0] - (r.x + r.w / 2), dy = p[1] - (r.y + r.h / 2);
    return Math.abs(dx * Math.cos(a) - dy * Math.sin(a)) <= r.w / 2
      && Math.abs(dx * Math.sin(a) + dy * Math.cos(a)) <= r.h / 2 ? p : null;
  }

public _decorCommitDraft(line?: { before: DecorLineSession; after: DecorLineSession }): void {
    const d = this.host._decorDraft;
    this.host._decorDraft = null;
    if (!d) return;
    const min = this.host._gridPitch * 0.5;
    if (!validDecorDraft(d.kind, d.a, d.b, min)) return;
    const W = NORM_W, H = this.host._decorH;
    const st = this.host._decorStyle;
    const before = this._geometrySnapshot();
    if (before && line) before.decorLineSession = line.before;
    const id = 'dc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    // creation had no canvas guard at all while the MOVE did — a draft could be
    // born outside the range the mover then refused to leave. One limit, both
    // ends of the gesture (docs/CANVAS.md §9).
    const cn = clampCanvasN;
    let shape: DecorShape;
    if (d.kind === 'line') {
      shape = { id, kind: 'line', x1: cn(d.a[0] / W), y1: cn(d.a[1] / H),
        x2: cn(d.b[0] / W), y2: cn(d.b[1] / H), ...decorStylePatch(st, false) } as DecorShape;
    } else {
      const x = cn(Math.min(d.a[0], d.b[0]) / W), y = cn(Math.min(d.a[1], d.b[1]) / H);
      const w = Math.abs(d.b[0] - d.a[0]) / W, h = Math.abs(d.b[1] - d.a[1]) / H;
      shape = { id, kind: d.kind, x, y, w, h, ...decorStylePatch(st, true) } as DecorShape;
    }
    const sp = this.host._curSpaceCfg;
    sp.decor = [...this.host._decorList, shape];
    this.host._decorSel = id;
    this._recordGeometry(this.host._t('history.decor_add'), before, line?.after);
    this._saveConfig();
    this.host.requestUpdate();
  }

public _decorShapeDown(ev: PointerEvent, shape: DecorShape): void {
    if (this.host._mode !== 'decor') return;
    if (ev.button > 0) return;
    // Under any other tool the shape is not a target at all: the press has to
    // reach the stage, where the drawing tool starts a new figure (or the
    // backdrop tool grabs the picture). Swallowing it here was the bug — the
    // click on a line end did nothing but keep the old selection alive.
    const t = this.host._decorTool;
    // ONE exception (owner, 2026-08-04): under the TEXT tool an existing LABEL
    // is a target again, and pressing it opens its editor instead of starting
    // a new label on top of it. Everything else stays inert — a press on a
    // line or a rectangle under the text tool still reaches the stage and
    // creates a new label there (the CSS keeps them pointer-inert, this is
    // the belt to that pair of braces).
    if (t === 'text') {
      if (shape.kind !== 'text') return;
      ev.stopPropagation();
      ev.preventDefault();
      this._decorOpenText(shape);
      return;
    }
    if (t !== 'select' && t !== 'erase') return;
    if (t === 'select') {
      const id = this.interaction.decorOwner(ev, shape.id);
      const owner = this.host._decorList.find(item => item.id === id);
      if (!owner) return; // Let the stage handle transparent pixels.
      shape = owner;
    }
    ev.stopPropagation();
    ev.preventDefault();
    const ids = this.properties.decorSelectionIds;
    const retain = t === 'select' && (ev.ctrlKey || ev.metaKey || ids.length > 1 && ids.includes(shape.id));
    const draft = t === 'select' && !retain ? this.properties.beginDraftMove(shape) : undefined;
    if (t === 'select' && !draft && (retain ? !this.properties.beforeDecorGroupPress() : !this.properties.select(shape.kind, shape.id))) return;
    if (t === 'erase') {
      this.host._decorEraseConfirm = { id: shape.id, kind: shape.kind };
      return;
    }
    if (!retain) this.host._decorSel = shape.id;
    this.host._decorMove = {
      id: shape.id, start: this._svgPoint(ev), orig: draft?.decor.get(shape.id) ?? structuredClone(shape),
      screen: [ev.clientX, ev.clientY],
      pid: ev.pointerId, moved: false, draft, before: draft ? null : this._geometrySnapshot(),
      ...(retain ? { selection: { ids: [...ids], items: structuredClone(this.host._decorList),
        screen: [ev.clientX, ev.clientY] as const, toggle: ev.ctrlKey || ev.metaKey, displaced: false, valid: true,
        authority: this.host._configWriteContext.claim(), adoption: this.host._adoption.adoptionEpoch, space: this.host._space } } : {}),
    };
    capturePointer(ev);
  }

/** For panel edits only the gesture layer changes until release, even during snapping. */
private _paintDecorMove(update: (item: DecorShape) => DecorShape): void {
    const move = this.host._decorMove;
    if (!move) return;
    if (move.draft) move.draft.decor.set(move.id, update(move.orig));
    else this.host._curSpaceCfg.decor = this.host._decorList.map(item => item.id === move.id ? update(item) : item);
    this.host.requestUpdate();
  }

public _decorMoveUpdate(ev: PointerEvent): void {
    const m = this.host._decorMove; if (!m) return;
    if (m.selection) { this._decorGroupMove(ev); return; }
    if (Math.hypot(ev.clientX - m.screen[0], ev.clientY - m.screen[1]) <= 3) {
      if (m.moved) {
        m.moved = false;
        this._paintDecorMove(() => m.orig);
      }
      return;
    }
    if (m.orig?.kind === 'furniture') { this._furnMoveUpdate(ev); return; }
    const p = this._svgPoint(ev);
    const o0: any = m.orig;
    // Keep an off-grid anchor and untouched axes unless a real target wins.
    const ax0 = (o0.kind === 'line' ? o0.x1 : o0.x) * NORM_W;
    const ay0 = (o0.kind === 'line' ? o0.y1 : o0.y) * this.host._decorH;
    const anchor = this._decorSnap(
      [ax0 + (p[0] - m.start[0]), ay0 + (p[1] - m.start[1])],
      ev.pointerType, m.id, [ax0, ay0],
    );
    let dx = (anchor[0] - ax0) / NORM_W;
    let dy = (anchor[1] - ay0) / this.host._decorH;
    // audit follow-up L4 gave decor a bounds clamp of -0.25..1.25 — the plan
    // was a sheet with edges then. It is not any more (docs/CANVAS.md): the
    // clamp is now the same garbage limit the backend enforces, so decor can
    // follow a plan that lives at 2.7 and still cannot be flung to 1e100.
    const o: any = m.orig;
    const curX = o.kind === 'line' ? Math.min(o.x1, o.x2) : o.x;
    const curY = o.kind === 'line' ? Math.min(o.y1, o.y2) : o.y;
    const w = o.kind === 'line' ? Math.abs(o.x2 - o.x1) : (o.w || 0);
    const h = o.kind === 'line' ? Math.abs(o.y2 - o.y1) : (o.h || 0);
    const lim = CANVAS_LIMIT;
    dx = Math.max(-lim - curX, Math.min(lim - curX - w, dx));
    dy = Math.max(-lim - curY, Math.min(lim - curY - h, dy));
    if (!dx && !dy && !m.moved) return;
    m.moved = !!(dx || dy);
    this._paintDecorMove(item => item.kind === 'line'
      ? { ...item, x1: o.x1 + dx, y1: o.y1 + dy, x2: o.x2 + dx, y2: o.y2 + dy }
      : { ...item, x: o.x + dx, y: o.y + dy });
  }
public _dmUp(): void {
    flushHouseplanPointerMove(this.host, 'decor-move'); const move = this.host._decorMove;
    const selection = move?.selection;
    if (move && selection && this._decorSelectionPressCurrent(selection) && !selection.displaced) {
      const ids = selection.toggle ? toggleDecorSelectionId(this.host._decorList, selection.ids, move.id) : [move.id];
      if (ids) this.properties.selectDecorIds(ids);
    }
    if (move?.moved && (!selection || selection.valid && this._decorSelectionPressCurrent(selection))) {
      if (move.draft) {
        const placed = move.draft.decor.get(move.id);
        if (placed) this.properties.finishDraftMove(move.draft, move.orig, this._raiseDecorAtPlacement(placed, move.orig));
      } else if (selection) this.properties.finishDecorGroupMove(move.before, selection, () => this._decorSelectionPressCurrent(selection));
      else {
        const space = this.host._curSpaceCfg;
        const selected = this.host._decorList.find(item => item.id === move.id);
        if (space && selected && space.id === move.before?.spaceId) {
          const raised = this._raiseDecorAtPlacement(selected, move.orig);
          if (raised !== selected) space.decor = this.host._decorList.map(item => item === selected ? raised : item);
        }
        this._recordGeometry(this.host._t('history.decor_move'), move.before); this._saveConfig();
      }
    }
    this.host._decorMove = null; this.host.requestUpdate();
  }

private _decorSelectionPressCurrent(press: DecorSelectionPress): boolean {
    return this.host.isConnected && this.host._mode === 'decor' && this.host._decorTool === 'select'
      && this.host._canEdit && !this.host._kiosk && press.space === this.host._space
      && press.adoption === this.host._adoption.adoptionEpoch
      && this.host._configWriteContext.current(press.authority, this.host.planHost);
  }

private _decorGroupMove(ev: PointerEvent): void {
    const move = this.host._decorMove, press = move?.selection;
    if (!move || !press) return;
    if (!this._decorSelectionPressCurrent(press)) {
      this.host._decorMove = null; this.properties.retireSelection(); this.host.requestUpdate(); return;
    }
    if (Math.hypot(ev.clientX - press.screen[0], ev.clientY - press.screen[1]) > 3) press.displaced = true;
    if (!press.displaced || press.toggle) return;
    const o = move.orig, p = this._svgPoint(ev), W = NORM_W, H = this.host._decorH;
    const x = (o.kind === 'line' ? o.x1 : o.x) * W, y = (o.kind === 'line' ? o.y1 : o.y) * H;
    const raw = [x + (p[0] - move.start[0]), y + (p[1] - move.start[1])];
    let anchor: number[];
    if (raw[0] === x && raw[1] === y) anchor = [x, y];
    else if (o.kind === 'furniture' && !ev.shiftKey) {
      const angle = (Number(o.angle) || 0) * Math.PI / 180;
      const center: [number, number] = [raw[0] + o.w * W / 2, raw[1] + o.h * H / 2];
      const wall = snapFurnitureToWall(center[0], center[1], o.h * H, this._furnWalls,
        renderLengthFromCm(WALL_SNAP_REACH_CM), this.host._snapPitch, center, [-Math.sin(angle), Math.cos(angle)],
        [x + o.w * W / 2, y + o.h * H / 2]);
      anchor = wall ? [wall.cx - o.w * W / 2, wall.cy - o.h * H / 2] : this._decorSnap(raw, ev.pointerType, press.ids, [x, y]);
    } else anchor = this._decorSnap(raw, ev.pointerType, press.ids, [x, y]);
    const result = translateDecorSelection(press.items, press.ids, (anchor[0] - x) / W, (anchor[1] - y) / H);
    press.valid = result.ok;
    move.moved = result.ok && result.changed;
    this.host._curSpaceCfg.decor = result.ok ? result.decor : structuredClone(press.items) as DecorShape[];
    this.host.requestUpdate();
  }

/** Canvas-only shortcuts have already passed the shared keyboard field/dialog exclusions. */
public _selectDecorShortcut(furniture: boolean): void {
    const host = this.host;
    if (!host.isConnected || host._mode !== 'decor' || !host._canEdit || host._kiosk || !host._norm || !host._loadOk
      || !host._configWriteGuard()()) return;
    if (this.decorLine.active || host._decorDraft || host._decorMove || host._dtDrag || this.backdropGesture.active
      || host._pointers.size || host._furnTouchPending) return;
    if (!this.properties.beforeIntent(() => this._selectDecorShortcut(furniture), false, true)) return;
    const ids = allDecorSelectionIds(host._decorList, furniture);
    if (!ids) return;
    this._clearFurniturePreview(); this._furnShiftDetach(); host._decorTool = 'select';
    this.properties.selectDecorIds(ids); host.requestUpdate();
  }

public _decorShapeDbl(ev: MouseEvent, shape: DecorShape): void {
    if (this.host._mode !== 'decor' || this.host._decorTool !== 'select') return;
    const id = this.interaction.decorOwner(ev, shape.id);
    const owner = this.host._decorList.find(item => item.id === id);
    if (!owner) return;
    ev.preventDefault();
    ev.stopPropagation();
    this.host._decorMove = null;
    this.host._decorSel = owner.id;
    this._openDecorProperties(owner);
  }

public _openDecorProperties(shape: DecorShape): void {
    if (!this.properties.beforeIntent(() => {
      const current = this.host._decorList.find(item => item.id === shape.id);
      if (current) this._openDecorProperties(current);
    }, true)) return;
    if (this.host._mode !== 'decor' || this.host._decorTool !== 'select') return;
    if (!this.properties.select(shape.kind, shape.id)) return;
    if (shape.kind === 'model3d') {
      openLabModelProperties(this, shape);
      return;
    }
    if (shape.kind === 'text') {
      this._decorOpenText(shape);
      return;
    }
    if (!['line', 'rect', 'ellipse', 'furniture', 'image'].includes(shape.kind)) return;
    if (shape.kind === 'image') void this._decorImageCatalogLoad();
    const style = this.host._decorResolvedStyle(shape);
    const line = shape.kind === 'line' ? shape : null;
    const box = this.host._decorBoxOf(shape);
    this.host._decorShapeDialog = {
      id: shape.id,
      kind: shape.kind as 'line' | 'rect' | 'ellipse' | 'furniture' | 'image',
      color: style.color, opacity: style.opacity, widthCm: style.widthCm,
      angle: this.host._angleField(line
        ? normalizeAngle(segmentAngle(
            [line.x1 * NORM_W, line.y1 * this.host._decorH],
            [line.x2 * NORM_W, line.y2 * this.host._decorH],
          ))
        : normalizeAngle((shape as any).angle)),
      ...(line ? {
        lengthCm: renderLengthToCm(
          Math.hypot((line.x2 - line.x1) * NORM_W, (line.y2 - line.y1) * this.host._decorH),
        ),
        lineStyle: line.line_style === 'dashed' ? 'dashed' : 'solid',
      } : {}),
      ...(box ? {
        sizeWCm: renderLengthToCm(box.w),
        sizeHCm: renderLengthToCm(box.h),
      } : {}),
      ...(shape.kind === 'furniture' ? {
        symbol: shape.symbol,
        railing: shape.railing,
        materialColors: shape.material_colors, materialPatterns:shape.material_patterns, materialModes:shape.material_modes,
        furnitureHeightCm: shape.height_cm,
        furnitureElevationCm: shape.elevation_cm,
        flipH: !!shape.flip_h,
        flipV: !!shape.flip_v,
        sizeWField: furnitureSignedFieldValue(
          renderLengthToCm(box!.w),
          !!shape.flip_h, this.host._imperial,
        ),
        sizeHField: furnitureSignedFieldValue(
          renderLengthToCm(box!.h),
          !!shape.flip_v, this.host._imperial,
        ),
      } : {}),
      ...(shape.kind === 'image' ? {
        assetId: shape.asset_id,
        flipH: !!shape.flip_h,
        flipV: !!shape.flip_v,
        sizeWField: furnitureSignedFieldValue(
          renderLengthToCm(box!.w),
          !!shape.flip_h, this.host._imperial,
        ),
        sizeHField: furnitureSignedFieldValue(
          renderLengthToCm(box!.h),
          !!shape.flip_v, this.host._imperial,
        ),
      } : {}),
      ...(shape.kind === 'rect' || shape.kind === 'ellipse' ? {
        fill: style.fill, fillColor: style.fillColor, fillOpacity: style.fillOpacity,
      } : {}),
    };
  }

public _decorOpenText(shape: DecorShape): void {
    if (shape.kind !== 'text') return;
    let text = String(shape.text ?? '');
    const hasInline = [...text.matchAll(/\{([^{}\r\n]+)\}/g)]
      .some((m) => !!liveTextReference(m[1]));
    const explicitUnit = String(shape.unit ?? '').trim();
    // Old dialogs represented the entity state as attr="state"; inline text
    // represents that same value with a bare `{entity}` token.
    const legacyAttr = String(shape.attr ?? '').trim().toLowerCase() === 'state'
      ? null
      : shape.attr;
    const legacyToken = !hasInline && !explicitUnit
      ? liveTextToken(shape.entity, legacyAttr)
      : '';
    const preserveLegacy = !!String(shape.entity ?? '').trim() && !hasInline
      && (!legacyToken || !!explicitUnit);
    if (legacyToken && !preserveLegacy) {
      const slot = text.indexOf('{}');
      text = slot >= 0
        ? text.slice(0, slot) + legacyToken + text.slice(slot + 2)
        : `${text}${text ? ' ' : ''}${legacyToken}`;
    }
    this.host._decorTextDialog = {
      id: shape.id, x: shape.x, y: shape.y, text,
      color: safeStoredColor(shape.color, this.host._decorStyle.color),
      opacity: clamp01(shape.opacity, this.host._decorStyle.opacity),
      angle: this.host._angleField(shape.angle),
      sizeCm: this.host._decorTextSizeCm(shape),
      pickerEntity: shape.entity || '',
      preserveLegacy: preserveLegacy || undefined,
    };
    this.host._decorTextSelection = { start: text.length, end: text.length };
  }

public _decorRememberTextSelection(el: HTMLTextAreaElement): void {
    this.host._decorTextSelection = {
      start: el.selectionStart ?? el.value.length,
      end: el.selectionEnd ?? el.value.length,
    };
  }

public _decorInsertLiveVariable(attr: string | null): void {
    if (!this.host.planHost.capabilities.devices) return;
    const d = this.host._decorTextDialog;
    if (!d) return;
    const token = liveTextToken(d.pickerEntity, attr);
    if (!token) return;
    const old = d.text;
    const start = Math.max(0, Math.min(old.length, this.host._decorTextSelection.start));
    const end = Math.max(start, Math.min(old.length, this.host._decorTextSelection.end));
    if (old.length - (end - start) + token.length > 200) return;
    const text = old.slice(0, start) + token + old.slice(end);
    const caret = start + token.length;
    this.host._decorTextSelection = { start: caret, end: caret };
    // Inserting a new inline reference is the explicit replacement of any
    // unrepresentable legacy link; the stale side fields can now be dropped.
    this.host._decorTextDialog = { ...d, text, preserveLegacy: undefined };
    this.host.updateComplete.then(() => {
      const el = this.host.renderRoot.querySelector<HTMLTextAreaElement>('textarea.dtarea');
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  }

public _decorSaveText(): void {
    const d = this.host._decorTextDialog;
    // The user's own line breaks are kept; the surrounding whitespace is not.
    const text = String(d?.text ?? '').replace(/\r\n?/g, '\n').trim();
    if (!d || !text) { this.host._decorTextDialog = null; return; }
    const before = this._geometrySnapshot();
    const sp = this.host._curSpaceCfg;
    const textStyle = {
      color: d.color, opacity: clamp01(d.opacity),
      size_cm: Number(Math.max(0.1, Math.min(DECOR_TEXT_CM_MAX, d.sizeCm)).toFixed(4)),
      ...(normalizeAngle(d.angle) ? { angle: normalizeAngle(d.angle) } : {}),
    };
    if (d.id) {
      sp.decor = this.host._decorList.map((x) => {
        if (x.id !== d.id) return x;
        if (x.kind !== 'text') return x;
        // Converted legacy sizes may exceed the input range. Editing only
        // the caption, colour or angle must not clamp or round the font.
        const previousSize = x.size_cm ?? this.host._decorTextSizeCm(x);
        const sizeStyle = previousSize === d.sizeCm
          ? x.size_cm !== undefined ? { size_cm: x.size_cm }
            : previousSize < 0.1 || previousSize > DECOR_TEXT_CM_MAX ? { size: x.size, scale: x.scale }
              : { size_cm: previousSize }
          : { size_cm: textStyle.size_cm };
        const { size_cm: _sizeCm, ...presentation } = textStyle;
        // A legacy unit or non-canonical attribute cannot be represented by
        // the inline grammar. Keep those fields until the user explicitly
        // replaces the binding; ordinary representable links still migrate.
        if (d.preserveLegacy) {
          const { angle: _angle, size: _size, scale: _scale, ...straight } = x;
          return { ...straight, text, ...presentation, ...sizeStyle };
        }
        // beta.9 and earlier stored one live link beside the text. Saving in
        // the new editor migrates it to inline tokens and drops the old fields.
        const { entity, attr, unit, ...rest } = x;
        const { angle: _angle, size: _size, scale: _scale, ...straight } = rest;
        return { ...straight, text, ...presentation, ...sizeStyle };
      });
    } else {
      const id = 'dc' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      sp.decor = [...this.host._decorList, { id, kind: 'text', x: d.x, y: d.y,
        text, ...textStyle }];
      this.host._decorSel = id;
    }
    this.host._decorTextDialog = null;
    this._recordGeometry(this.host._t(d.id ? 'history.decor_edit' : 'history.decor_add'), before);
    this._saveConfig();
    this.host.requestUpdate();
  }

public _decorSaveShape(): void {
    const d = this.host._decorShapeDialog;
    if (!d) return;
    const writesVertical = d.kind === 'furniture' && this.host._haSceneHeightsApi === 1;
    if (writesVertical && furnitureHeightDraftInvalid(d.furnitureHeightInput, this.host._imperial)) return;
    const before = this._geometrySnapshot();
    const style: DecorStyle = {
      color: d.color, opacity: clamp01(d.opacity),
      widthCm: Math.max(0.1, Math.min(100, Number(d.widthCm) || 0.1)),
      fill: !!d.fill, fillColor: d.fillColor || d.color,
      fillOpacity: clamp01(d.fillOpacity, 0.25),
    };
    const sp = this.host._curSpaceCfg;
    const furnitureWcm = d.kind === 'furniture' || d.kind === 'image'
      ? furnitureSignedFieldCm(
          d.sizeWField, this.host._imperial, CANVAS_LIMIT,
        ) : null;
    const furnitureHcm = d.kind === 'furniture' || d.kind === 'image'
      ? furnitureSignedFieldCm(
          d.sizeHField, this.host._imperial, CANVAS_LIMIT,
        ) : null;
    if ((d.kind === 'furniture' || d.kind === 'image')
        && (furnitureWcm === null || furnitureHcm === null)) return;
    sp.decor = this.host._decorList.map((shape) => {
      if (shape.id !== d.id) return shape;
      const fillable = d.kind === 'rect' || d.kind === 'ellipse';
      const visual = decorStylePatch(style, fillable);
      // As for text, apply authoring limits only to a newly entered value.
      if (decorStyleOf(shape, this.host._decorStyle).widthCm === d.widthCm) {
        if (shape.width_cm !== undefined) visual.width_cm = shape.width_cm;
        else if (shape.width !== undefined && (d.widthCm < 0.1 || d.widthCm > 100)) {
          delete visual.width_cm;
          visual.width = shape.width;
        } else visual.width_cm = d.widthCm;
      }
      if (shape.kind === 'line') {
        const cx = ((shape.x1 + shape.x2) / 2) * NORM_W;
        const cy = ((shape.y1 + shape.y2) / 2) * this.host._decorH;
        const length = renderLengthFromCm(Math.max(0.1, Number(d.lengthCm) || 0.1));
        const rad = (normalizeAngle(d.angle) * Math.PI) / 180;
        const dx = Math.cos(rad) * length / 2, dy = Math.sin(rad) * length / 2;
        const oldA = [shape.x1 * NORM_W, shape.y1 * this.host._decorH];
        const oldB = [shape.x2 * NORM_W, shape.y2 * this.host._decorH];
        const oldLength = renderLengthToCm(Math.hypot(oldB[0] - oldA[0], oldB[1] - oldA[1]));
        const oldAngle = this.host._angleField(normalizeAngle(segmentAngle(oldA, oldB)));
        const sameGeometry = oldLength === d.lengthCm && oldAngle === d.angle;
        const { width: _legacyWidth, line_style: _oldLineStyle, ...rest } = shape;
        return { ...rest, ...visual,
          ...(!sameGeometry ? {
            x1: clampCanvasN((cx - dx) / NORM_W), y1: clampCanvasN((cy - dy) / this.host._decorH),
            x2: clampCanvasN((cx + dx) / NORM_W), y2: clampCanvasN((cy + dy) / this.host._decorH),
          } : {}),
          ...(d.lineStyle === 'dashed' ? { line_style: 'dashed' as const } : {}),
        } as DecorShape;
      }
      if (shape.kind === 'furniture') {
        const oldW = shape.w * NORM_W, oldH = shape.h * this.host._decorH;
        const w = renderLengthFromCm(Math.abs(furnitureWcm!));
        const h = renderLengthFromCm(Math.abs(furnitureHcm!));
        const cx = shape.x * NORM_W + oldW / 2, cy = shape.y * this.host._decorH + oldH / 2;
        const angle = normalizeAngle(d.angle);
        const { width: _legacyWidth, angle: _oldAngle, flip_h: _oldFlipH,
          flip_v: _oldFlipV, railing: _oldRailing, material_colors: _oldColors, material_patterns: _oldPatterns,
          material_modes: _oldModes, height_cm, elevation_cm, ...rest } = shape;
        const height = writesVertical ? d.furnitureHeightCm : height_cm;
        const elevation = writesVertical ? d.furnitureElevationCm : elevation_cm;
        return { ...rest, ...visual,
          ...(height === undefined ? {} : { height_cm: height }),
          ...(elevation === undefined ? {} : { elevation_cm: elevation }),
          x: clampCanvasN((cx - w / 2) / NORM_W),
          y: clampCanvasN((cy - h / 2) / this.host._decorH),
          w: w / NORM_W, h: h / this.host._decorH,
          ...(d.symbol ? { symbol: d.symbol } : {}),
          ...(d.railing ? { railing: d.railing } : {}),
          ...(d.materialModes ? {material_modes:d.materialModes}:{}),
          ...(d.materialPatterns ? {material_patterns:d.materialPatterns}:{}),
          ...(d.materialColors ? {material_colors:d.materialColors} : {}),
          ...(furnitureWcm! < 0 ? { flip_h: true } : {}),
          ...(furnitureHcm! < 0 ? { flip_v: true } : {}),
          ...(angle ? { angle } : {}),
        } as DecorShape;
      }
      if (shape.kind === 'image') {
        const oldW = shape.w * NORM_W, oldH = shape.h * this.host._decorH;
        const w = renderLengthFromCm(Math.abs(furnitureWcm!));
        const h = renderLengthFromCm(Math.abs(furnitureHcm!));
        const cx = shape.x * NORM_W + oldW / 2, cy = shape.y * this.host._decorH + oldH / 2;
        const angle = normalizeAngle(d.angle);
        return {
          id: shape.id, kind: 'image' as const,
          asset_id: d.assetId || shape.asset_id,
          x: clampCanvasN((cx - w / 2) / NORM_W),
          y: clampCanvasN((cy - h / 2) / this.host._decorH),
          w: w / NORM_W, h: h / this.host._decorH,
          opacity: clamp01(d.opacity, 1),
          ...(furnitureWcm! < 0 ? { flip_h: true } : {}),
          ...(furnitureHcm! < 0 ? { flip_v: true } : {}),
          ...(angle ? { angle } : {}),
        } as DecorShape;
      }
      if (shape.kind === 'rect' || shape.kind === 'ellipse') {
        const oldW = shape.w * NORM_W, oldH = shape.h * this.host._decorH;
        const w = Math.max(this.host._gridPitch, renderLengthFromCm(Number(d.sizeWCm)));
        const h = Math.max(this.host._gridPitch, renderLengthFromCm(Number(d.sizeHCm)));
        const cx = shape.x * NORM_W + oldW / 2, cy = shape.y * this.host._decorH + oldH / 2;
        const angle = normalizeAngle(d.angle);
        const topLeft = [cx - w / 2, cy - h / 2];
        const { width: _legacyWidth, angle: _oldAngle, ...rest } = shape;
        return { ...rest, ...visual,
          x: clampCanvasN(topLeft[0] / NORM_W), y: clampCanvasN(topLeft[1] / this.host._decorH),
          w: w / NORM_W, h: h / this.host._decorH,
          ...(angle ? { angle } : {}),
        } as DecorShape;
      }
      return shape;
    });
    this.host._decorShapeDialog = null;
    this._recordGeometry(this.host._t('history.decor_edit'), before);
    this._saveConfig();
    this.host.requestUpdate();
  }

public _dtPivot(sh: DecorShape): number[] {
    if (sh.kind === 'line') return [
      ((sh.x1 + sh.x2) / 2) * NORM_W,
      ((sh.y1 + sh.y2) / 2) * this.host._decorH,
    ];
    if (sh.kind === 'furniture' || isImageBox(sh)
        || sh.kind === 'rect' || sh.kind === 'ellipse')
      return [(sh.x + sh.w / 2) * NORM_W, (sh.y + sh.h / 2) * this.host._decorH];
    return [sh.x * NORM_W, sh.y * this.host._decorH];
  }

public _dtApply(id: string, patch: { textSizeCm?: number; angle?: number }): void {
    const sp = this.host._curSpaceCfg;
    if (!sp) return;
    sp.decor = this.host._decorList.map((x) => {
      if (x.id !== id) return x;
      const rest: any = { ...x };
      if (x.kind === 'text' && patch.textSizeCm !== undefined) {
        delete rest.size;
        delete rest.scale;
      }
      const out: any = { ...rest };
      if (patch.textSizeCm !== undefined)
        out.size_cm = Number(Math.max(0.1, Math.min(DECOR_TEXT_CM_MAX, patch.textSizeCm)).toFixed(4));
      if (patch.angle !== undefined) {
        if (patch.angle) out.angle = Number(patch.angle.toFixed(2));
        else delete out.angle; // straight again = the field goes away
      }
      return out;
    });
    this.host._cfgEpoch++;
    this.host.requestUpdate();
  }

public _dtStart(
    ev: PointerEvent, kind: 'scale' | 'rotate', corner?: number[], lineEnd?: 0 | 1,
  ): void {
    const sh = this.host._dtSel;
    if (!sh) return;
    ev.stopPropagation();
    ev.preventDefault();
    const [ax, ay] = this._dtPivot(sh);
    const p = this._svgPoint(ev);
    const box = this.host._decorBoxOf(sh);
    this.host._dtDrag = {
      id: sh.id, kind, pid: ev.pointerId, pointerStart: p, ax, ay,
      r0: Math.hypot(p[0] - ax, p[1] - ay),
      a0: (Math.atan2(p[1] - ay, p[0] - ax) * 180) / Math.PI,
      textSizeCm0: sh.kind === 'text' ? this.host._decorTextSizeCm(sh) : 1,
      angle0: sh.kind === 'line' ? 0 : Number(sh.angle) || 0,
      // which corner is being pulled, and the box it started from: a piece of
      // furniture is resized about the OPPOSITE corner, so both have to be
      // remembered — a label, scaled about its anchor, needs neither
      sgx: corner?.[0], sgy: corner?.[1],
      orig: box || undefined,
      origShape: JSON.parse(JSON.stringify(sh)),
      before: this._geometrySnapshot(),
      lineEnd,
      moved: false,
    };
    this._decorRotationInput=kind==='rotate'?{drag:this.host._dtDrag,pointerAngle:this.host._dtDrag.a0}:null;
    if(kind==='rotate'&&ev.shiftKey)this._dtRotate(this.host._dtDrag.a0,true);
    capturePointer(ev);
  }

private _decorRotationInput:{drag:object;pointerAngle:number}|null=null;
public _decorRotationKey(ev:KeyboardEvent):void {
    if(ev.key!=='Shift'||this.host._mode!=='decor')return;
    flushHouseplanPointerMove(this.host,'decor-transform');
    this.backdropGesture.rotationModifier(ev.type==='keydown');
    const input=this._decorRotationInput;
    if(input&&input.drag===this.host._dtDrag&&this.host._dtDrag?.kind==='rotate')
      this._dtRotate(input.pointerAngle,ev.type==='keydown');
}
private _dtRotate(pointerAngle:number,shift:boolean):void {
    const d=this.host._dtDrag;if(!d||d.kind!=='rotate')return;
    this._decorRotationInput={drag:d,pointerAngle};
    const free = d.origShape.kind === 'furniture' || isImageBox(d.origShape);
    const ang=rotationAngle(d.angle0,d.a0,pointerAngle,shift,free?0:5);
    const changed=Math.abs(ang-d.angle0)>1e-6;
    if(!changed&&!d.moved)return;
    d.moved||=changed;
    this._dtApply(d.id,{angle:ang});
}

public _dtMove(ev: PointerEvent): void {
    const d = this.host._dtDrag;
    if (!d) return;
    const p = this._svgPoint(ev);
    if (d.lineEnd !== undefined && d.origShape.kind === 'line') {
      const old = d.origShape;
      const ox = d.lineEnd === 0 ? old.x1 : old.x2;
      const oy = d.lineEnd === 0 ? old.y1 : old.y2;
      const origin = [ox * NORM_W, oy * this.host._decorH];
      const dx = p[0] - d.pointerStart[0], dy = p[1] - d.pointerStart[1];
      const at = dx || dy ? this._decorSnap([origin[0] + dx, origin[1] + dy], ev.pointerType, d.id, origin) : origin;
      const nx = clampCanvasN(ox + (at[0] - origin[0]) / NORM_W);
      const ny = clampCanvasN(oy + (at[1] - origin[1]) / this.host._decorH);
      const changed = Math.abs(nx - ox) > 1e-9 || Math.abs(ny - oy) > 1e-9;
      if (!changed && !d.moved) return;
      d.moved = changed;
      this._replaceDecor(d.id, d.lineEnd === 0 ? { x1: nx, y1: ny } : { x2: nx, y2: ny });
      return;
    }
    if (d.kind === 'scale' && d.orig) {
      if (d.origShape.kind === 'furniture' || isImageBox(d.origShape)) {
        const box = resizeFurnitureTransform(
          { ...d.orig, flip_h: d.origShape.flip_h, flip_v: d.origShape.flip_v },
          d.sgx ?? 1, d.sgy ?? 1, p[0], p[1],
          !ev.shiftKey, renderLengthFromCm(0.1),
        );
        const changed = Math.abs(box.x - d.orig.x) > 1e-9 || Math.abs(box.y - d.orig.y) > 1e-9
          || Math.abs(box.w - d.orig.w) > 1e-9 || Math.abs(box.h - d.orig.h) > 1e-9
          || !!box.flip_h !== !!d.origShape.flip_h || !!box.flip_v !== !!d.origShape.flip_v;
        if (!changed && !d.moved) return;
        d.moved ||= changed;
        this._decorApplyFurnitureBox(d.id, box);
        return;
      }
      // Box geometry preserves ratio by default and separates axes with Shift.
      const box = resizeDecorBox(
        d.orig, d.sgx ?? 1, d.sgy ?? 1, p[0], p[1],
        !ev.shiftKey, this.host._snapPitch, this.host._gridPitch, d.pointerStart,
      );
      const changed = Math.abs(box.x - d.orig.x) > 1e-6 || Math.abs(box.y - d.orig.y) > 1e-6
        || Math.abs(box.w - d.orig.w) > 1e-6 || Math.abs(box.h - d.orig.h) > 1e-6;
      if (!changed && !d.moved) return;
      d.moved = changed;
      this._decorApplyBox(d.id, changed ? box : d.orig);
      return;
    }
    if (d.kind === 'scale') {
      // uniform, about the anchor: the distance from the anchor is invariant
      // under the block's own rotation, so a rotated block scales the same way
      const r = Math.hypot(p[0] - d.ax, p[1] - d.ay);
      if (d.r0 < 1e-6) return;
      const sizeCm = Math.max(0.1, Math.min(DECOR_TEXT_CM_MAX, d.textSizeCm0 * (r / d.r0)));
      const changed = Math.abs(sizeCm - d.textSizeCm0) > 1e-6;
      if (!changed && !d.moved) return;
      d.moved ||= changed;
      this._dtApply(d.id, { textSizeCm: sizeCm });
      return;
    }
    const a = (Math.atan2(p[1] - d.ay, p[0] - d.ax) * 180) / Math.PI;
    this._dtRotate(a,ev.shiftKey);
  }

public _dtUp(): void {
    const d = this.host._dtDrag;
    this.host._dtDrag = null; this._decorRotationInput=null;
    if (d?.moved) {
      this._recordGeometry(this.host._t('history.decor_transform'), d.before);
      this._saveConfig();
    }
    this.host.requestUpdate();
  }

public _dtMeasure(): void {
    measureHouseplanDecorText(this.host);
  }

public _deleteDecor(id: string): void {
    if (!this.properties.beforeIntent(() => this._deleteDecor(id))) return;
    if (!this.host._decorList.some((shape) => shape.id === id)) return;
    const before = this._geometrySnapshot();
    const sp = this.host._curSpaceCfg;
    sp.decor = [...removeWorkstationItems(this.host._decorList, new Set([id]))];
    if (this.host._decorSel === id) this.host._decorSel = null;
    this._recordGeometry(this.host._t('history.decor_delete'), before);
    this._saveConfig();
    this.host.requestUpdate();
  }

public _decorDeleteSel(): void {
    if (this.host._decorSel) this._deleteDecor(this.host._decorSel);
  }

public _confirmDecorErase(): void {
    const pending = this.host._decorEraseConfirm;
    this.host._decorEraseConfirm = null;
    if (pending) this._deleteDecor(pending.id);
  }

public _furnFieldValue(cm: number): number {
    return Math.round((this.host._imperial ? cm / 30.48 : cm / 100) * 100) / 100;
  }

public _furnFieldToCm(v: number): number {
    return clampFurnCm(this.host._imperial ? v * 30.48 : v * 100);
  }

/** #369(д): the preview must follow Shift even without mouse movement. */
private _furnShiftListener = (ev: KeyboardEvent): void => {
    if (ev.key !== 'Shift') return;
    const input = this.host._furnPreviewInput;
    if (!input) return;
    const free = ev.type === 'keydown';
    if (input.free === free) return;
    this.host._furnPreviewInput = { ...input, free };
    this.host.requestUpdate();
  };

private _furnShiftAttached = false;

private _furnShiftAttach(): void {
    if (this._furnShiftAttached) return;
    this._furnShiftAttached = true;
    window.addEventListener('keydown', this._furnShiftListener);
    window.addEventListener('keyup', this._furnShiftListener);
  }

public _furnShiftDetach(): void {
    if (!this._furnShiftAttached) return;
    this._furnShiftAttached = false;
    window.removeEventListener('keydown', this._furnShiftListener);
    window.removeEventListener('keyup', this._furnShiftListener);
  }

public _furnPick(symbol: string): void {
    this._clearFurniturePreview();
    const item = this.host._furnitureCatalog?.item(symbol);
    const dimensions = item ? { w: item.width, h: item.depth } : furnitureDefaultCm(symbol);
    this.host._furnPalette = { symbol, ...dimensions };
    this._furnShiftAttach();
}

/** Cached room-facing surfaces plus already-physical independent body faces. */
private get _furnWalls(): readonly FurnitureWallSurface[] {
  return furnitureWallSurfacesFor(this.host);
}

public _resolveFurniturePlacement(
    raw: number[], free = false, pointerType = 'mouse',
  ): FurniturePlacement | null {
    const pal = this.host._furnPalette;
    const sp = this.host._curSpaceCfg;
    if (!pal || !sp) return null;
    const W = NORM_W, H = this.host._decorH;
    const snapped = this._decorSnap(raw, pointerType);
    return resolveFurniturePlacement({
      symbol: pal.symbol,
      catalogSymbol: !!this.host._furnitureCatalog?.item(pal.symbol),
      widthCm: pal.w,
      depthCm: pal.h,
      point: [snapped[0], snapped[1]],
      canvasW: W,
      canvasH: H,
      gridPitch: this.host._gridPitch,
      snapPitch: this.host._snapPitch,
      walls: this._furnWalls,
      wallReach: renderLengthFromCm(WALL_SNAP_REACH_CM),
      intentPoint: [raw[0], raw[1]],
      free,
  });
}

public _furniturePreviewPlacement(): FurniturePlacement | null {
  const input = this.host._furnPreviewInput;
  if (!input || this.host._mode !== 'decor' || this.host._decorTool !== 'furniture'
      || !this.host._furnPalette || !this.host._pointerModality.hoverEnabled) return null;
  return this._resolveFurniturePlacement(input.raw, input.free, 'mouse');
}

/** One real furniture path, in the same decor composition group as saved
 * shapes. It paints after them and the whole decor layer remains below walls. */
public _renderFurniturePlacementPreview(
  furnitureScreenScale: number,
): TemplateResult | typeof nothing {
  const placement = this._furniturePreviewPlacement();
  if (!placement) return nothing;
  const palette = this.host._furnPalette;
  const appearance = { symbol: placement.symbol, railing: palette?.railing, flip_h: palette?.flip_h };
  const href = this.host._display(this.host._furnitureCatalog?.preview(appearance));
  const art = furnitureGraphic(placement.symbol) ?? { d: 'M0 0 H100 V100 H0 Z', viewW: 100, viewH: 100 };
  const transform = furnitureRenderTransform(
    { ...placement, flip_h: appearance.flip_h }, NORM_W, this.host._decorH, art.viewW, art.viewH,
  );
  const style = this.host._decorStyle;
  if (href) return svg`<image class="furniture-placement-preview" data-symbol=${placement.symbol}
    href=${href} width=${art.viewW} height=${art.viewH} transform=${transform} opacity=${style.opacity}
    preserveAspectRatio="none" pointer-events="none" aria-hidden="true"></image>`;
  const strokeWidth = furnitureStrokePx(
    renderLengthFromCm(style.widthCm),
    furnitureScreenScale,
  );
  return svg`<path class="furniture-placement-preview dfurn"
    data-symbol=${placement.symbol} d=${art.d} transform=${transform}
    stroke=${style.color} stroke-opacity=${style.opacity}
    stroke-width=${strokeWidth}
    fill="none" stroke-linecap="round" stroke-linejoin="round"
    vector-effect="non-scaling-stroke" aria-hidden="true" pointer-events="none"></path>`;
}

/** Live width/depth labels for a furniture corner resize. */
public _furnLive(): { x: number; y: number; text: string }[] | null {
  const drag = this.host._dtDrag;
  if (!drag || drag.kind !== 'scale' || !drag.orig) return null;
  const shape = this.host._decorList.find((item) => item.id === drag.id);
  if (!shape || shape.kind !== 'furniture') return null;
  const w = shape.w * NORM_W;
  const h = shape.h * this.host._decorH;
  const corners = furnitureCorners(
    shape.x * NORM_W, shape.y * this.host._decorH, w, h, Number(shape.angle) || 0,
  );
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const top = mid(corners[0], corners[1]);
  const left = mid(corners[0], corners[3]);
  return [
    { x: top[0], y: top[1], text: this.host._fmtLen([0, 0], [w, 0]) },
    { x: left[0], y: left[1], text: this.host._fmtLen([0, 0], [0, h]) },
  ];
}

private _raiseDecorAtPlacement<T extends DecorShape>(shape: T, previous?: DecorShape): T {
    const host = this.host;
    if (!host._canEdit || host._mode !== 'decor' || shape.kind === 'furniture' && host._haSceneHeightsApi !== 1)
      return shape;
    return raiseDecorOntoSupport(shape, previous, host._decorList, NORM_W, host._decorH, candidate =>
      furnitureStackSize(candidate, furniture => {
        const catalog = host._furnitureCatalog;
        if (catalog?.awaitingInitialRead) return null;
        const variant = catalog?.variant(furniture);
        if (!variant && !FURNITURE_VOLUME_RUNTIME.parts(furniture.symbol)) return null;
        return catalog?.renderedVerticalSize(furniture, variant) ?? furnitureVerticalSize(furniture);
      }));
  }

public _furnPlace(raw: number[], free = false, pointerType = 'mouse'): void {
    const placement = this._resolveFurniturePlacement(raw, free, pointerType);
    if (!placement) return;
    const sp = this.host._curSpaceCfg;
    if (!sp) return;
    const before = this._geometrySnapshot();
    const id = 'df' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const palette = this.host._furnPalette;
    const shape = {
      id, kind: 'furniture' as const, ...(placement.angle ? { angle: placement.angle } : {}), symbol: placement.symbol,
      x: placement.x, y: placement.y, w: placement.w, h: placement.h,
      ...decorStylePatch(this.host._decorStyle, false),
      ...(palette?.railing ? { railing: palette.railing } : {}),
      ...(palette?.flip_h ? { flip_h: true } : {}),
    };
    sp.decor = [...this.host._decorList, this._raiseDecorAtPlacement(shape)];
    this.host._decorSel = id;
    // …and the editor goes back to the tool that can move what was just placed
    this.host._decorTool = 'select';
    this.host._furnPalette = null;
    this.host._furnCategory = null;
    this._furnShiftDetach();
    this._clearFurniturePreview();
    this._recordGeometry(this.host._t('history.decor_add'), before);
    this._saveConfig();
    this.host.requestUpdate();
  }

public _clearFurniturePreview(): void {
    if (this.host._furnTouchPending?.mouse) {
      this.host._pointers.delete(this.host._furnTouchPending.pid);
      this.host._panStart = null; this.host._panLock = null;
      this.host._stageEl?.classList.remove('furniture-panning');
    }
    this.host._furnPreviewInput = null;
    this.host._furnTouchPending = null;
  }

/** Track only real fine-pointer hover. Touch/pen own a delayed one-tap
 * transaction below and must never resurrect a compatibility mouse ghost. */
public _furnPointerMove(ev: PointerEvent, hoverAllowed: boolean): boolean {
    const pending = this.host._furnTouchPending;
    if (pending?.pid === ev.pointerId) {
      advanceFurniturePlacementPress(pending, ev.clientX, ev.clientY);
      if (pending.mouse) {
        if (!this._furnMouseCurrent(pending)) { this._clearFurniturePreview(); return false; }
        this.host._stageEl?.classList.toggle('furniture-panning', pending.cancelled);
        const raw = pending.pointerType === 'mouse' && hoverAllowed ? this._svgPoint(ev) : null;
        this.host._furnPreviewInput = raw ? { raw: [raw[0], raw[1]], free: ev.shiftKey } : null;
        return false;
      }
      this.host._furnPreviewInput = null;
      return true;
    }
    const armed = this.host._decorTool === 'furniture'
      ? !!this.host._furnPalette
      : this.host._decorTool === 'image' && !!this.host._decorImagePalette;
    if (this.host._mode !== 'decor' || !armed) {
      this._clearFurniturePreview();
      return false;
    }
    if (ev.pointerType !== 'mouse' || !hoverAllowed) {
      this.host._furnPreviewInput = null;
      return false;
    }
    const raw = this._svgPoint(ev);
    this.host._furnPreviewInput = { raw: [raw[0], raw[1]], free: ev.shiftKey };
    return true;
  }

public _furnPointerLeave(ev: PointerEvent): void {
    if (this.host._furnTouchPending?.pid === ev.pointerId) {
      this.host._furnTouchPending.cancelled = true;
    }
    this.host._furnPreviewInput = null;
  }

public _furnPointerUp(ev: PointerEvent): boolean {
    const pending = this.host._furnTouchPending;
    if (!pending || pending.pid !== ev.pointerId) return false;
    advanceFurniturePlacementPress(pending, ev.clientX, ev.clientY);
    const mouseCurrent = !pending.mouse || this._furnMouseCurrent(pending) && this.host._pointers.size <= 1;
    this.host._furnTouchPending = null;
    this.host._stageEl?.classList.remove('furniture-panning');
    if (!pending.cancelled && mouseCurrent && this.host._mode === 'decor'
        && ((this.host._decorTool === 'furniture' && this.host._furnPalette)
          || (this.host._decorTool === 'image' && this.host._decorImagePalette))) {
      if (this.host._decorTool === 'furniture')
        this._furnPlace(this._svgPoint(ev), ev.shiftKey, pending.pointerType);
      else this._decorImagePlace(this._svgPoint(ev), pending.pointerType);
    }
    return !pending.mouse;
  }

private _furnMouseCurrent(pending: FurniturePlacementPress): boolean {
    const mouse = pending.mouse, tool = this.host._decorTool;
    const palette = tool === 'furniture' ? this.host._furnPalette
      : tool === 'image' && this.host._decorImagePalette?.modelPlacement ? this.host._decorImagePalette : null;
    return !!mouse && this.host.isConnected && this.host._canEdit && !this.host._kiosk
      && this.host._mode === 'decor' && this.host._space === mouse.space && palette === mouse.palette
      && this.host._configWriteContext.current(mouse.claim, this.host.planHost)
      && (!mouse.captured || !!mouse.target?.hasPointerCapture(pending.pid));
  }

public _furnMoveUpdate(ev: PointerEvent): void {
    const m = this.host._decorMove; if (!m) return;
    if (m.orig.kind !== 'furniture') return;
    const o: any = m.orig;
    const sp = this.host._curSpaceCfg;
    if (!sp) return;
    const W = NORM_W, H = this.host._decorH;
    const p = this._svgPoint(ev);
    const rawCx = (o.x + o.w / 2) * W + (p[0] - m.start[0]);
    const rawCy = (o.y + o.h / 2) * H + (p[1] - m.start[1]);
    let x: number, y: number;
    let angle = Number(o.angle) || 0;
    const angleRad = angle * Math.PI / 180, preferredNormal: [number, number] = [-Math.sin(angleRad), Math.cos(angleRad)];
    const snap = ev.shiftKey ? null : snapFurnitureToWall(
      rawCx, rawCy, o.h * H, this._furnWalls,
      renderLengthFromCm(WALL_SNAP_REACH_CM), this.host._snapPitch,
      [rawCx, rawCy], preferredNormal, [(o.x + o.w / 2) * W, (o.y + o.h / 2) * H]);
    if (snap) {
      x = snap.cx / W - o.w / 2;
      y = snap.cy / H - o.h / 2;
      angle = snap.angle;
    } else {
      const a = this._decorSnap(
        [o.x * W + (p[0] - m.start[0]), o.y * H + (p[1] - m.start[1])],
        ev.pointerType, m.id, [o.x * W, o.y * H],
      );
      x = o.x + (a[0] - o.x * W) / W;
      y = o.y + (a[1] - o.y * H) / H;
    }
    x = clampCanvasN(x); y = clampCanvasN(y);
    const changed = Math.abs(x - o.x) > 1e-9 || Math.abs(y - o.y) > 1e-9
        || Math.abs(angle - (Number(o.angle) || 0)) > 1e-9;
    if (!changed && !m.moved) return;
    m.moved = changed;
    this._paintDecorMove(item => {
      if (!changed) return m.orig;
      if (item.kind !== 'furniture') return item;
      const out = { ...item, x, y };
      if (angle) out.angle = Number(angle.toFixed(2));
      else delete out.angle;
      return out;
    });
  }

public _decorApplyBox(id: string, box: { x: number; y: number; w: number; h: number }): void {
    const sp = this.host._curSpaceCfg;
    if (!sp) return;
    const W = NORM_W, H = this.host._decorH;
    sp.decor = this.host._decorList.map((s) => {
      if (s.id !== id) return s;
      return {
        ...s,
        x: clampCanvasN(box.x / W), y: clampCanvasN(box.y / H),
        w: Math.max(this.host._gridPitch / W, Math.min(CANVAS_LIMIT * 2, box.w / W)),
        h: Math.max(this.host._gridPitch / H, Math.min(CANVAS_LIMIT * 2, box.h / H)),
      } as DecorShape;
    });
    this.host._cfgEpoch++;
    this.host.requestUpdate();
  }

  public _decorApplyFurnitureBox(id: string, box: FurnitureResizeResult): void {
    const sp = this.host._curSpaceCfg;
    if (!sp) return;
    const W = NORM_W, H = this.host._decorH;
    const minUnits = renderLengthFromCm(0.1);
    sp.decor = this.host._decorList.map((shape) => {
      if (shape.id !== id || (shape.kind !== 'furniture' && !isImageBox(shape))) return shape;
      const { flip_h: _oldFlipH, flip_v: _oldFlipV, ...rest } = shape;
      return {
        ...rest,
        x: clampCanvasN(box.x / W), y: clampCanvasN(box.y / H),
        w: Math.max(minUnits / W, Math.min(CANVAS_LIMIT * 2, box.w / W)),
        h: Math.max(minUnits / H, Math.min(CANVAS_LIMIT * 2, box.h / H)),
        ...(box.flip_h ? { flip_h: true } : {}),
        ...(box.flip_v ? { flip_v: true } : {}),
      } as DecorShape;
    });
    this.host._cfgEpoch++;
    this.host.requestUpdate();
  }

public _decorImagePlace(raw: number[], pointerType = 'mouse'): void {
  this._decorImages.place(raw, pointerType);
}

public _renderDecorImagePlacementPreview(): TemplateResult | typeof nothing {
  return this._decorImages.renderPlacementPreview();
}

public _catalogFootprint(symbol: string): string | undefined {
  return Object.prototype.hasOwnProperty.call(catalogFootprints, symbol)
    ? catalogFootprints[symbol] : undefined;
}

public _furnitureSelectSilhouette(symbol: string): string | undefined {
  const id = canonicalFurnitureId(symbol);
  return Object.prototype.hasOwnProperty.call(GENERATED_FURNITURE_SELECT_ART, id)
    ? GENERATED_FURNITURE_SELECT_ART[id] : undefined;
}

public _renderMissingDecorImage(
  shape: Extract<DecorShape, { kind: 'image' }>, cls: string, transform: string,
  x: number, y: number, w: number, h: number,
  down: (event: PointerEvent) => void, dbl: (event: MouseEvent) => void,
): TemplateResult {
  return this._decorImages.renderMissing(shape, cls, transform, x, y, w, h, down, dbl);
}

public async _decorImageUpload(ev: Event, replaceSelection = false): Promise<void> {
  await this._decorImages.uploadFromInput(ev, replaceSelection);
  }

private async _uploadDecorImage(
    file: Blob, name: string, replaceSelection: boolean,
): Promise<void> {
  await this._decorImages.upload(file, name, replaceSelection);
  }

public async _decorImageDelete(asset: DecorAsset): Promise<void> {
  await this._decorImages.delete(asset);
}

private async _decorImageCatalogLoad(): Promise<void> {
  await this._decorImages.loadCatalog();
}

public _renderDecorImagePalette(): TemplateResult {
  return this._decorImages.renderImagePalette();
  }

public _renderFurnPalette(): TemplateResult {
  return this._decorImages.renderFurniturePalette();
  }

public _openBackdropDialog(ev?: Event): void {
    if (!this.properties.beforeIntent(() => this._openBackdropDialog(), true)) return;
    if (!this.backdropGesture.movable || !this.backdropGesture.rect) return;
    if (!this.properties.select('backdrop', this.host._space)) return;
    ev?.preventDefault();
    ev?.stopPropagation();
    this.backdropGesture.reset();
    const r = this.backdropGesture.rect;
    this.host._backdropDialog = {
      widthCm: renderLengthToCm(r.w),
      heightCm: renderLengthToCm(r.h),
      angle: this.host._angleField(r.angle),
    };
  }

public _saveBackdropDialog(): void {
    const d = this.host._backdropDialog;
    const base = this.backdropGesture.base, current = this.backdropGesture.rect;
    if (!d || !base || !current) return;
    const angle = normalizeAngle(d.angle);
    const before = this._geometrySnapshot();
    const w = Math.min(base.w * PLAN_SCALE_MAX, Math.max(base.w * PLAN_SCALE_MIN,
      renderLengthFromCm(d.widthCm)));
    const h = Math.min(base.h * PLAN_SCALE_MAX, Math.max(base.h * PLAN_SCALE_MIN,
      renderLengthFromCm(d.heightCm)));
    const cx = current.x + current.w / 2, cy = current.y + current.h / 2;
    const topLeft = [cx - w / 2, cy - h / 2];
    this.backdropGesture.apply((topLeft[0] - base.x) / NORM_W, (topLeft[1] - base.y) / NORM_W,
      w / base.w, h / base.h, angle);
    this.host._backdropDialog = null;
    this._recordGeometry(this.host._t('history.backdrop_transform'), before);
    this._saveConfig();
  }

public _renderEditorGroupLauncher(group: EditorToolbarGroup): TemplateResult {
    return this.host._editorSecondary.renderGroupLauncher(
      group,
      this.host._editorToolbarGroups,
      this.host._editorSecondaryCopy,
    );
  }

public _runEditorContext<T>(contextId: string, action: () => T): T | undefined {
    return this.host._editorSecondary.runContext(
      contextId, this.host._editorSecondaryContextId, action,
    );
  }

public _renderEditorGroupModel(group: EditorToolbarGroup): EditorSecondaryModel {
    return this.host._editorSecondary.renderGroupModel(
      group,
      this.host._editorSecondaryContextId,
      this.host._editorSecondaryCopy,
    );
  }

public _renderDrawWallControl(): TemplateResult {
    const min = this.host._tool === 'column' ? 1 : 0;
    return html`<label class="drawwall ${this.host._drawWallCm == null ? 'invalid' : ''}">${this.host._t('wallthick.field')}
      ${unitInput({ fieldId: this.host._tool === 'column' ? 'column-size' : 'wall-thickness',
        min: Number(cmToField(min, this.host._imperial)), max: Number(cmToField(this.host._drawWallMaxCm, this.host._imperial)), step: 'any',
        value: this.host._drawWallFieldValue, maxCharacters: this.host._tool === 'draw' ? 3 : undefined,
        unit: this.host._t(this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
        ariaLabel: this.host._t('wallthick.field'),
        tooltip: this.host._t(this.host._tool === 'draw' ? 'markup.draw_wall_title' : 'physical.column_size_title'),
        onInput: raw => { this.host._drawWallField = raw; } })}
      <span class="rangehint">${this.host._t('physical.allowed_range', {
        min: cmToField(min, this.host._imperial),
        max: cmToField(this.host._drawWallMaxCm, this.host._imperial),
        unit: this.host._t(this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
      })}</span>
    </label>`;
  }

public _renderPlanSecondary(): EditorSecondaryModel | null {
    const contextId = this.host._editorSecondaryContextId;
    const sel = this.host._physicalSel;
    if (sel) {
      const exists = sel.kind === 'partition'
        ? !!this.host._curSpaceCfg.partitions?.some((item: PartitionCfg) => item.id === sel.id)
        : !!this.host._curSpaceCfg.wall_columns?.some((item: WallColumnCfg) => item.id === sel.id);
      if (!exists) return null;
      const label = sel.kind === 'partition' ? this.host._t('markup.partition')
        : sel.kind === 'column' ? this.host._t('markup.column') : this.host._t('markup.add');
      return {
        contextId,
        kind: 'selection',
        ariaLabel: this.host._t('editor.context_actions', { object: label }),
        visibleLabel: label,
        content: html`
          <button data-hp="action" data-action="physical-properties" class="btn ghost" @click=${() => this._runEditorContext(contextId, () => {
            const current = this.host._physicalSel;
            if (current) this._openPhysicalDialog(current.kind, current.id);
          })}><ha-icon icon="mdi:tune"></ha-icon>${this.host._t('btn.properties')}</button>
          <button data-hp="action" data-action="physical-delete" class="btn danger" @click=${() => this._runEditorContext(contextId, () => this._deletePhysicalSelection())}>
            <ha-icon icon="mdi:delete-outline"></ha-icon>${this.host._t('btn.delete')}
          </button>`,
      };
    }

    const hasThickness = this.host._tool === 'draw' || this.host._tool === 'column';
    const hintKey = this.host._tool === 'column' ? 'markup.hint_column'
      : this.host._tool === 'resize' ? 'markup.hint_resize'
      : this.host._tool === 'wallthick' ? 'markup.hint_wallthick'
      : null;
    const drawHint = this.host._tool === 'draw'
      ? this.host._t(this.host._path.length ? 'markup.hint_points' : 'markup.hint_start',
          this.host._path.length ? { n: this.host._path.length } : undefined)
      : '';
    if (!hasThickness && !hintKey && !drawHint) return null;
    const operation = this.host._tool === 'draw' && this.host._path.length > 0;
    return {
      contextId,
      kind: operation ? 'operation' : 'tool',
      ariaLabel: this.host._t('editor.tool_options', {
        tool: this.host._t((this.host._tool === 'draw' ? 'markup.add'
          : this.host._tool === 'column' ? 'markup.column'
          : this.host._tool === 'resize' ? 'markup.resize'
          : 'markup.wallthick') as any),
      }),
      content: html`
        ${hasThickness ? this._renderDrawWallControl() : nothing}
        ${drawHint ? html`<span class="hint">${drawHint}</span>` : nothing}
        ${hintKey ? html`<span class="hint">${this.host._t(hintKey as any)}</span>` : nothing}
        ${this.host._tool === 'draw' && this.host._path.length
          ? html`<button data-hp="action" data-action="wall-chain-reset" class="btn ghost" @click=${() => this._runEditorContext(contextId, () => {
              if (this._finishWallChainForNavigation(() => this._activateMarkupTool('select'))) this.host.requestUpdate();
            })}>
              ${this.host._t('btn.reset')}
            </button>` : nothing}`,
    };
  }

public _renderDecorSecondary(): EditorSecondaryModel | null {
    const contextId = this.host._editorSecondaryContextId;
    if (this.host._decorTool === 'furniture') {
      return {
        contextId,
        kind: 'palette',
        ariaLabel: this.host._t('editor.palette', { tool: this.host._t('decor.furniture') }),
        launcherId: 'furniture',
        dismissPolicy: this.host._furnPalette ? 'stay-open-on-canvas' : 'outside',
        dismiss: () => {
          if (this.host._decorTool !== 'furniture') return;
          this._clearFurniturePreview();
          this.host._furnPalette = null;
          this._furnShiftDetach();
          this.host._furnCategory = null;
          this.host._decorTool = 'select';
          this.host.requestUpdate();
        },
        content: this._renderFurnPalette(),
      };
    }
    if (this.host._decorTool === 'image') {
      return {
        contextId,
        kind: 'palette',
        ariaLabel: this.host._t('editor.palette', { tool: this.host._t('decor.image') }),
        launcherId: this.host._decorImagePalette?.modelPlacement ? 'model3d' : 'image',
        dismissPolicy: this.host._decorImagePalette ? 'stay-open-on-canvas' : 'outside',
        dismiss: () => {
          if (this.host._decorTool !== 'image') return;
          this._clearFurniturePreview();
          this.host._decorImagePalette = null;
          this.host._decorTool = 'select';
          this.host.requestUpdate();
        },
        content: this._renderDecorImagePalette(),
      };
    }
    const selected = this.host._dtSel;
    if (selected) {
      const label = selected.kind === 'model3d' ? selected.name : this.host._t((`decor.${selected.kind}`) as any);
      const workstation = this.host._canEdit && this.host._haFurnitureWorkstationApi
        ? workstationTarget(this.host._decorList, selected) : null;
      const tvMount = this.host._canEdit && this.host._haFurnitureWorkstationApi === 2
        ? tvMountTarget(this.host._decorList, selected) : null;
      // The inspector already owns these commands. Keep any unique detach action.
      const inPanel = this.properties?.panelOpen && this.properties.identity?.objectId === selected.id;
      if (inPanel && workstation?.desk.workstation !== 'mounted' && !tvMount?.mounted) return null;
      return {
        contextId,
        kind: 'selection',
        ariaLabel: this.host._t('editor.context_actions', { object: label }),
        visibleLabel: inPanel ? label : undefined,
        layout: 'actions',
        selectionAnchor: '.dtframe,.hp-prop-selection',
        content: html`
          <div class="decor-selection-actions">
            ${workstation?.desk.workstation === 'mounted'
              ? html`<button class="btn ghost" data-hp="action" data-action="desktop-mount"
                @click=${() => this._runEditorContext(contextId, () => {
                  const current = this.host._dtSel;
                  const space = this.host._curSpaceCfg;
                  if (!space || !this.host._canEdit || !this.host._haFurnitureWorkstationApi
                      || !current || current.id !== selected.id) return;
                  const target = workstationTarget(this.host._decorList, current);
                  if (!target) return;
                  const items = this.host._decorList;
                  const next = toggleWorkstation(items, target.desk, target.pc);
                  if (next === items) return;
                  const before = this._geometrySnapshot();
                  space.decor = [...next];
                  this.host._decorSel = target.desk.id;
                  this._recordGeometry(this.host._t(target.desk.workstation === 'mounted'
                    ? 'decor.workstation_unmount' : 'decor.workstation_mount'), before);
                  this._saveConfig();
                  this.host.requestUpdate();
                })}>${this.host._t(workstation.desk.workstation === 'mounted'
                  ? 'decor.workstation_unmount' : 'decor.workstation_mount')}</button>` : nothing}
            ${tvMount?.mounted
              ? html`<button class="btn ghost" data-hp="action" data-action="tv-mount"
                @click=${() => this._runEditorContext(contextId, () => {
                  const current = this.host._dtSel;
                  const space = this.host._curSpaceCfg;
                  if (!space || !this.host._canEdit || this.host._haFurnitureWorkstationApi !== 2
                      || !current || current.id !== selected.id) return;
                  const target = tvMountTarget(this.host._decorList, current);
                  if (!target) return;
                  const before = this._geometrySnapshot();
                  space.decor = toggleTvMount(this.host._decorList, target);
                  this.host._decorSel = target.mounted ? target.tv.id : target.cabinet.id;
                  this._recordGeometry(this.host._t(target.mounted ? 'decor.tv_unmount' : 'decor.tv_mount'), before);
                  this._saveConfig();
                  this.host.requestUpdate();
                })}>${this.host._t(tvMount.mounted ? 'decor.tv_unmount' : 'decor.tv_mount')}</button>` : nothing}
            ${inPanel ? nothing : html`<div class="decor-quick">
              <button data-hp="action" data-action="decor-properties" aria-label=${this.host._t('btn.properties')} data-hp-tooltip=${this.host._t('btn.properties')} class="btn ghost"
                @click=${() => this._runEditorContext(contextId, () => this.properties.openCompact(selected.id))}>
                <ha-icon icon="mdi:tune"></ha-icon>${this.host._t('btn.properties')}</button>
              <button data-hp="action" data-action="decor-copy" aria-label=${this.properties.t('duplicate')} data-hp-tooltip=${this.properties.t('duplicate')} class="btn ghost"
                @click=${() => this._runEditorContext(contextId, () => this.decorOrder.command(selected.id, 'copy'))}>
                ${propertiesIcon('copy')}${this.properties.t('duplicate')}</button>
              <div class="decor-order">
                ${(['front', 'back'] as const).map(direction => html`<button class="btn ghost" data-hp="action" data-action=${`decor-${direction}`}
                  aria-label=${this.properties.t(direction === 'front' ? 'bring_front' : 'send_back')}
                  data-hp-tooltip=${this.properties.t(direction === 'front' ? 'bring_front' : 'send_back')}
                  ?disabled=${(direction === 'front' ? this.host._decorList[this.host._decorList.length - 1] : this.host._decorList[0])?.id === selected.id}
                  @click=${() => this._runEditorContext(contextId, () => this.decorOrder.command(selected.id, direction))}>
                  ${propertiesIcon(direction)}${this.properties.t(direction === 'front' ? 'bring_front' : 'send_back')}</button>`)}
              </div>
              <button data-hp="action" data-action="decor-delete" class="btn danger" aria-label=${this.host._t('btn.delete')}
                data-hp-tooltip=${this.host._t('btn.delete')} @click=${() => this._runEditorContext(contextId, () => this._decorDeleteSel())}>
                ${propertiesIcon('delete')}</button>
            </div>`}
          </div>`,
      };
    }

    const draws = this.host._decorTool === 'line' || this.host._decorTool === 'rect' || this.host._decorTool === 'ellipse';
    const canFill = this.host._decorTool === 'rect' || this.host._decorTool === 'ellipse';
    const backdrop = this.host._decorTool === 'backdrop' && !!this.backdropGesture.rect;
    if (!draws && !backdrop) return null;
    return {
      contextId,
      kind: 'tool',
      ariaLabel: this.host._t('editor.tool_options', {
        tool: this.host._t((draws ? `decor.${this.host._decorTool}` : 'decor.backdrop') as any),
      }),
      content: html`
        ${draws ? html`
          <hp-color-opacity class="decor-default-color" data-hp="field" data-field="decor-color" chrome-tooltip .label=${this.host._t('decor.color')} .color=${this.host._decorStyle.color}
            .opacity=${this.host._decorStyle.opacity} .opacityLabel=${this.host._t('space.opacity')}
            .pickerLabels=${this.host._colorPickerLabels}
            @hp-color-opacity-change=${(e: CustomEvent<{ color: string; opacity: number }>) =>
              this._updateDecorStyle({ ...this.host._decorStyle, ...e.detail })}></hp-color-opacity>
          <label class="drawwall">${this.host._t('decor.width')}
            ${unitInput({ fieldId: 'decor-stroke-width', min: this.host._decorSmallField(0.1),
              max: this.host._decorSmallField(100), step: 0.1,
              value: String(this.host._decorSmallField(this.host._decorStyle.widthCm)), maxCharacters: 3,
              unit: this.host._t(this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
              ariaLabel: this.host._t('decor.width'),
              onInput: raw => this._updateDecorStyle({ ...this.host._decorStyle,
                widthCm: this.host._decorSmallCm(Number(raw)) }) })}
          </label>
          ${this.host._decorTool === 'line' ? html`<span class="hint">${this.host._t('markup.shift_45')}</span>` : nothing}
          ${canFill ? html`<label class="dfill"><input data-hp="field" data-field="decor-fill" type="checkbox" .checked=${this.host._decorStyle.fill}
              @change=${(e: Event) => this._updateDecorStyle({ ...this.host._decorStyle,
                fill: (e.target as HTMLInputElement).checked })} />${this.host._t('decor.fill')}</label>
            <hp-color-opacity data-hp="field" data-field="decor-fill-color" .label=${this.host._t('decor.fill_color')} .color=${this.host._decorStyle.fillColor}
              .opacity=${this.host._decorStyle.fillOpacity} .opacityLabel=${this.host._t('space.opacity')}
              .pickerLabels=${this.host._colorPickerLabels}
              .disabled=${!this.host._decorStyle.fill}
              @hp-color-opacity-change=${(e: CustomEvent<{ color: string; opacity: number }>) =>
                this._updateDecorStyle({ ...this.host._decorStyle,
                  fillColor: e.detail.color, fillOpacity: e.detail.opacity })}></hp-color-opacity>` : nothing}
        ` : nothing}
        ${backdrop ? this._distanceControls() : nothing}`,
    };
  }

private _distanceControls(): TemplateResult {
    const g = this.backdropGesture, c = g.calibration, t = this.host._t.bind(this.host);
    if (!c) return html`<button class="btn" data-hp="action" data-action="backdrop-distance"
      @click=${() => this.properties.invoke(()=>{g.startDistance(this.host._imperial);})}>
      <ha-icon icon="mdi:ruler"></ha-icon>${t('decor.set_distance')}</button>
      <span class="bdhint">${t('decor.backdrop_hint')}</span>`;
    const preview = g.preview;
    return html`${c.points.length < 2 ? html`<span role="status">${t(c.points.length ? 'decor.pick_second' : 'decor.pick_first')}</span>`
      : html`<label class="drawwall">${t('decor.set_distance')}
          <input data-hp="field" data-field="backdrop-distance" type="text" inputmode="decimal" size="7"
            .value=${c.raw} aria-invalid=${c.raw.trim() && !preview ? 'true' : nothing}
            @input=${(e:Event)=>g.setDistance((e.target as HTMLInputElement).value)}
            @keydown=${(e:KeyboardEvent)=>{if(e.key==='Enter')g.commitDistance();}}/>
          ${t(c.imperial ? 'gs.unit_ft' : 'gs.unit_m')}</label>
        <span role="status">${preview ? this.host._fmtLen([0,0],[preview.w,0])+' × '+this.host._fmtLen([0,0],[preview.h,0])
          : c.raw.trim() ? t('decor.invalid_distance') : nothing}</span>
        <button class="btn on" data-hp="action" data-action="distance-save" ?disabled=${!preview}
          @click=${()=>g.commitDistance()}>${t('btn.save')}</button>`}
      <button class="btn ghost" data-hp="action" data-action="distance-cancel"
        @click=${()=>g.cancelDistance()}>${t('btn.cancel')}</button>`;
  }

public _withBackdropReset(model: EditorSecondaryModel | null): EditorSecondaryModel | null {
    if (this.backdropGesture.calibration || (!this.properties.wide && model?.kind === 'selection')) return model;
    if (!this.backdropGesture.transformed || this.backdropGesture.active || model?.kind === 'palette') return model;
    const contextId = this.host._editorSecondaryContextId;
    const reset = html`<button data-hp="action" data-action="backdrop-reset" class="btn bdreset"
      @click=${() => this._runEditorContext(contextId, () => this.backdropGesture.resetTransform())}>
      <ha-icon icon="mdi:image-refresh-outline"></ha-icon>${this.host._t('decor.backdrop_reset')}
    </button>`;
    if (!model) {
      return {
        contextId,
        kind: 'tool',
        ariaLabel: this.host._t('editor.tool_options', { tool: this.host._t('decor.backdrop') }),
        content: reset,
      };
    }
    return {
      ...model,
      kind: model.kind === 'selection' ? 'mixed' : model.kind,
      content: html`${model.content}${reset}`,
    };
  }

public _renderEditorSecondary(): TemplateResult | typeof nothing {
    if (!this.host._editing) return nothing;
    // Manual vacuum alignment owns the canvas and its command bar. Keep
    // selection, but retire its ordinary tray until alignment finishes.
    if (this.host._vacFit) return this.host._editorSecondary.render(null, true);
    const group = this.host._editorSecondary.activeGroup(this.host._editorToolbarGroups);
    let model: EditorSecondaryModel | null = null;
    if (group) model = this._renderEditorGroupModel(group);
    else if (this.properties.wide || !this.properties.panelOpen) {
      model = compactSelection(this);
      if (!model) {
        if (this.host._mode === 'plan') model = this._renderPlanSecondary();
        else if (this.host._mode === 'decor') model = this._withBackdropReset(this._renderDecorSecondary());
        else model = this.host._ledEditor?.secondary() ?? null;
      }
    }
    return this.host._editorSecondary.render(model, this.host._editorSecondaryDialogBlocked);
  }

public _activateDecorTool(t: DecorTool): void {
    void this.properties.invoke(() => {
            if (this.backdropGesture.calibration) this.backdropGesture.cancelDistance();
            this.decorLine.reset();
            if ((t === 'furniture' || t === 'image') && this.host._decorTool === t) {
              this._clearFurniturePreview();
              this.host._furnPalette = null;
              this.host._decorImagePalette = null;
              this._furnShiftDetach();
              this.host._furnCategory = null;
              this.host._decorTool = 'select';
              return;
            }
            if (t === 'furniture' || t === 'image') this.host._editorSecondary.openPalette();
            if (t === 'image') void this._decorImageCatalogLoad();
            this.host._decorTool = t as typeof this.host._decorTool;
            this.properties.toolChanged(t);
            this.host._decorDraft = null;
            // the palette belongs to its tool and to nothing else: leaving the
            // tool disarms whatever was chosen, so no later click can stamp it
            if (t !== 'furniture') {
              this._clearFurniturePreview();
              this.host._furnPalette = null;
              this._furnShiftDetach();
              this.host._furnCategory = null;
            } else {
              this._clearFurniturePreview();
              this.host._furnCategory = null;
            }
            if (t !== 'image') this.host._decorImagePalette = null;
    });
  }

public _shapesToolbarGroup(): EditorToolbarGroup {
    return { id: 'shapes', label: this.host._t('decor.shapes'), icon: 'mdi:shape-outline',
      activeItemId: ['line', 'rect', 'ellipse'].includes(this.host._decorTool) ? this.host._decorTool : undefined,
      items: ([['line','mdi:vector-line','decor.line'],['rect','mdi:rectangle-outline','decor.rect'],['ellipse','mdi:ellipse-outline','decor.ellipse']] as const)
        .map(([id,icon,key]) => ({id,icon,label:this.host._t(key),role:'tool',invoke:()=>this._activateDecorTool(id)})),
    };
  }

public _roomsToolbarGroup(): EditorToolbarGroup {
    return { id: 'rooms', label: this.host._t('markup.rooms'), icon: 'mdi:floor-plan',
      activeItemId: ['merge','split','resize','delroom'].includes(this.host._tool) ? this.host._tool : undefined,
      items: ([['merge','markup.merge','title.markup_merge','mdi:vector-union'],['split','markup.split','title.markup_split','mdi:vector-polyline-remove'],['resize','markup.resize','title.markup_resize','mdi:arrow-expand-all'],['delroom','btn.delete','title.markup_delroom','mdi:delete-outline']] as const)
        .map(([id,key,hint,icon]) => ({id,icon,label:this.host._t(key),hint:this.host._t(hint),role:'tool',invoke:()=>this._activateMarkupTool(id)})),
    };
  }

  private _renderGeometryHistory(): TemplateResult {
    const actions = [
      [this.host._geometryHistory.undoName, 'mdi:undo-variant', 'history.undo_named', 'history.undo_empty', () => this._undoGeometry()],
      [this.host._geometryHistory.redoName, 'mdi:redo-variant', 'history.redo_named', 'history.redo_empty', () => this._redoGeometry()],
    ] as const;
    return html`${actions.map(([name, icon, named, empty, run], index) => {
      const title = name ? this.host._t(named, { name }) : this.host._t(empty);
      return html`<button data-hp="action" data-action=${index === 0 ? 'geometry-undo' : 'geometry-redo'} class="btn ghost" @click=${run} ?disabled=${!name || this.nodeMove?.busy}
        data-hp-tooltip=${title} aria-label=${title}><ha-icon icon=${icon} aria-hidden="true"></ha-icon></button>`;
    })}`;
  }

public _renderDecorBar(): TemplateResult {
    if (this.host._decorList.some(item => item.kind === 'furniture'))
      void FURNITURE_VOLUME_RUNTIME.ensure(this.host);
    const tools = [
      ['select', 'mdi:cursor-default-outline', 'decor.select'],
      // moving the picture is a TOOL (docs/DECOR-EDITOR.md §3.2) — offered only when
      // there IS a picture, so a hand-drawn space's bar is unchanged
      ...(this.backdropGesture.rect ? [['backdrop', 'mdi:image-move', 'decor.backdrop'] as const] : []),
      ['text', 'mdi:format-text', 'decor.text'],
      // the library sits next to the shapes it belongs with (docs/FURNITURE.md)
      ['furniture', 'mdi:sofa-outline', 'decor.furniture'],
      ...(this.host.planHost.capabilities.decorAssets && this.host._haDecorAssetsApi === DECOR_ASSETS_API_VERSION
        ? [['image', 'mdi:image-plus-outline', 'decor.image'] as const] : []),
      ['erase', 'mdi:eraser', 'decor.eraser'],
    ] as const;
    return html`<div class="editbar decorbar" data-hp="toolbar" data-kind="decor">
      <div class="editbar-tools" tabindex="-1" ?inert=${this.host._modeTransitionBusy}>
      ${tools.map(
        ([t, ic, k]) => html`${t === 'erase' ? renderLabModelButton(this) : nothing}${t === 'text' ? this.host._editorToolbarGroupsFor('decor').map(group => this._renderEditorGroupLauncher(group)) : nothing}<button class="btn dtool ${this.host._decorTool === t ? 'on' : ''}" data-hp="tool" data-tool=${t}
          data-editor-palette=${t === 'furniture' || t === 'image' ? t : nothing}
          ?data-editor-tool-intent=${t !== 'furniture' && t !== 'image'}
          aria-label=${this.host._t(k)}
          aria-pressed=${t === 'erase' ? String(this.host._decorTool === t) : nothing}
          data-hp-tooltip=${this.host._t(k)}
          @click=${() => this._activateDecorTool(t)}
          >
          <ha-icon icon=${ic} aria-hidden="true"></ha-icon>${t === 'erase' ? nothing : html`<span class="ml">${this.host._t(k)}</span>`}
        </button>`,
      )}
      </div>
      <div class="editbar-end">
      ${this._renderGeometryHistory()}
        <button class="btn barclose" data-hp-tooltip=${this.host._t('title.close_editor')} aria-label=${this.host._t('title.close_editor')} data-hp="editor-close"
          data-editor-navigation="view"
          @click=${() => this._setMode('view')}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
    </div>${renderLabModels(this)}`;
  }
public _renderDecorEraseConfirm(): TemplateResult {
    ensureSettingsDialogStyles(this.host);
    const pending = this.host._decorEraseConfirm!;
    const kind = this.host._t(`decor.${pending.kind}` as I18nKey);
    return html`<hp-dialog .hass=${this.host._presentation} class="ui-dialog" form-shell settings-layout compact wide data-kind="confirm" .title=${this.host._t('decor.erase_confirm_title')}
      icon="mdi:trash-can-outline" dismiss-on-scrim @hp-close=${() => (this.host._decorEraseConfirm = null)}>
        <div class="body"><p>${this.host._t('confirm.erase_decor', { kind })}</p></div>
        <div class="row" slot="footer">
          <span class="spacer"></span>
          <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._decorEraseConfirm = null)}>
            ${this.host._t('btn.cancel')}
          </button>
          <button class="btn danger" data-hp="dialog-confirm" @click=${() => this._confirmDecorErase()}>
            <ha-icon icon="mdi:trash-can-outline"></ha-icon>${this.host._t('decor.erase')}
          </button>
        </div>
    </hp-dialog>`;
  }

public _renderDecorTextDialog(): TemplateResult {
    const d = this.host._decorTextDialog!;
    const ent = (d.pickerEntity || '').trim();
    const st = ent ? this.host.planHost.environment.states?.[ent] : null;
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this.host._presentation} data-kind="decor" .title=${this.host._t('decor.text_title')}
      icon="mdi:format-text" dismiss-on-scrim @hp-close=${() => (this.host._decorTextDialog = null)}>
        <div class="body">
          <label>${this.host._t('decor.text_label')}</label>
          ${''/* a textarea, not an input: the user's own line breaks are kept
                 and rendered (centred). Enter is a NEW LINE here, so saving
                 moved to Ctrl/Cmd+Enter and the button. */}
          <textarea data-hp="field" data-field="decor-text" class="namein dtarea" rows="3" maxlength="200" .value=${d.text} autofocus
            @input=${(e: Event) => {
              const el = e.target as HTMLTextAreaElement;
              this._decorRememberTextSelection(el);
              this.host._decorTextDialog = { ...d, text: el.value };
            }}
            @click=${(e: Event) => this._decorRememberTextSelection(e.target as HTMLTextAreaElement)}
            @keyup=${(e: Event) => this._decorRememberTextSelection(e.target as HTMLTextAreaElement)}
            @select=${(e: Event) => this._decorRememberTextSelection(e.target as HTMLTextAreaElement)}
            @blur=${(e: Event) => this._decorRememberTextSelection(e.target as HTMLTextAreaElement)}
            @keydown=${(e: KeyboardEvent) => {
              e.stopPropagation();
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) this._decorSaveText();
            }}></textarea>
          <hp-color-opacity data-hp="field" data-field="decor-color" .label=${this.host._t('decor.color')} .color=${d.color} .opacity=${d.opacity}
            .opacityLabel=${this.host._t('space.opacity')} .pickerLabels=${this.host._colorPickerLabels}
            @hp-color-opacity-change=${(e: CustomEvent<{ color: string; opacity: number }>) =>
              (this.host._decorTextDialog = { ...d, ...e.detail })}></hp-color-opacity>
          <label>${this.host._t('decor.text_size')}</label>
          <div class="colorrow"><input data-hp="field" data-field="decor-text-size" class="namein" type="number" min="0.1"
            max=${this.host._decorSmallField(DECOR_TEXT_CM_MAX)} step="0.1"
            .value=${String(this.host._decorSmallField(d.sizeCm))}
            @input=${(e: Event) => (this.host._decorTextDialog = { ...d,
              sizeCm: this.host._decorTextCm(Number((e.target as HTMLInputElement).value)) })} />
            <span class="opl">${this.host._t(this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm')}</span></div>
          <label>${this.host._t('decor.angle')}</label>
          <input data-hp="field" data-field="decor-text-angle" class="namein" type="number" min="-180" max="180" step="1" .value=${d.angle}
            @input=${(e: Event) => (this.host._decorTextDialog = { ...d,
              angle: (e.target as HTMLInputElement).value })} />
          ${this.host.planHost.capabilities.devices ? html`<label class="dispsection">${this.host._t('decor.live_group')}</label>
          <label>${this.host._t('decor.live_entity')}</label>
          <input data-hp="field" data-field="decor-text-entity" class="namein" type="text" list="hp-dtext-ents" placeholder=${this.host._t('decor.live_entity_ph')}
            .value=${d.pickerEntity || ''}
            @input=${(e: Event) => (this.host._decorTextDialog = {
              ...d, pickerEntity: (e.target as HTMLInputElement).value,
            })} />
          <datalist id="hp-dtext-ents">
            ${Object.keys(this.host.planHost.environment.states || {}).map((id) => html`<option value=${id}></option>`)}
          </datalist>
          ${ent ? html`
            <label>${this.host._t('decor.live_attr')}</label>
            <hp-settings-select><select data-hp="field" data-field="decor-live-attribute" id="decor-live-attribute" class="namein" .value=${''}
              @change=${(e: Event) => {
                const value = (e.target as HTMLSelectElement).value;
                if (value) this._decorInsertLiveVariable(value === '__state__' ? null : value);
              }}>
              <option value="">${this.host._t('decor.live_attr_ph')}</option>
              <option value="__state__">${this.host._t('decor.live_state')}</option>
              ${Object.keys(st?.attributes || {})
                .filter((a) => !!liveTextToken(ent, a))
                .map((a) => html`<option value=${a}>${a}</option>`)}
            </select></hp-settings-select>
          ` : nothing}` : nothing}
        </div>
        <div class="row" slot="footer">
          <span class="spacer"></span>
          <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._decorTextDialog = null)}>${this.host._t('btn.cancel')}</button>
          <button class="btn on" data-hp="dialog-confirm" ?disabled=${!d.text.trim()} @click=${() => this._decorSaveText()}>${this.host._t('btn.save')}</button>
        </div>
    </hp-dialog>`;
  }

public _renderDecorShapeDialog(): TemplateResult {
  return this._decorImages.renderShapeDialog();
  }

public _renderBackdropDialog(): TemplateResult {
    const d = this.host._backdropDialog!;
    const unit = this.host._t(this.host._imperial ? 'gs.unit_ft' : 'gs.unit_m');
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this.host._presentation} data-kind="decor" .title=${this.host._t('decor.backdrop_properties')}
      icon="mdi:image-edit-outline" dismiss-on-scrim @hp-close=${() => (this.host._backdropDialog = null)}>
      <div class="body">
        <label>${this.host._t('decor.size')}</label>
        <div class="colorrow"><input data-hp="field" data-field="decor-frame-width" class="namein" type="number" min="0.01" step="0.01"
          .value=${String(this.host._decorLargeField(d.widthCm))}
          @input=${(e: Event) => (this.host._backdropDialog = { ...d,
            widthCm: this.host._decorLargeCm(Number((e.target as HTMLInputElement).value)) })} />
          <span>×</span><input data-hp="field" data-field="decor-frame-height" class="namein" type="number" min="0.01" step="0.01"
          .value=${String(this.host._decorLargeField(d.heightCm))}
          @input=${(e: Event) => (this.host._backdropDialog = { ...d,
            heightCm: this.host._decorLargeCm(Number((e.target as HTMLInputElement).value)) })} />
          <span class="opl">${unit}</span></div>
        <label>${this.host._t('decor.angle')}</label>
        <input data-hp="field" data-field="decor-frame-angle" class="namein" type="number" min="-180" max="180" step="1" .value=${d.angle}
          @input=${(e: Event) => (this.host._backdropDialog = { ...d,
            angle: (e.target as HTMLInputElement).value })} />
      </div>
      <div class="row" slot="footer"><span class="spacer"></span>
        <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._backdropDialog = null)}>${this.host._t('btn.cancel')}</button>
        <button class="btn on" data-hp="dialog-confirm" @click=${() => this._saveBackdropDialog()}>${this.host._t('btn.save')}</button>
      </div>
    </hp-dialog>`;
  }

public _cssPxToRender(px: number): number {
    const view = this.host._viewOr(this.host._baseVb());
    if (this.host._modeTransitionBusy || this.host._modeSceneFinishPending)
      return px / this.host._renderPixelsPerUnit(view);
    const size = this.host._renderStageSize;
    if (!size?.[0] || !size[1]) return (this.host._gridPitch / 8) * px;
    return Math.max(view.w / size[0], view.h / size[1]) * px;
  }

public _deleteRoomClick(raw: number[]): void {
    const space = this.host._spaceModel();
    if (!space) return;
    const room = [...space.rooms].reverse().find((r) => this._pointInRoom(raw, r));
    if (!room) {
      this.host._showToast(this.host._t('toast.delete_room_pick'), 'toast.delete_room_pick');
      return;
    }
    if (room.id) this._openRoomDelete(room.id);
  }

public _openRoomDelete(roomId: string): void {
    const room = this.host._spaceModel()?.rooms.find(candidate => candidate.id === roomId);
    if (!room || this.host._mode !== 'plan' || !this.host._canEdit || this.host._kiosk
      || !this.host._configWriteGuard()()) return;
    this.host._roomDeleteDialog = { roomId, name: room.name };
    this.host.requestUpdate();
  }

public _confirmRoomDelete = (keepWalls: boolean): void => {
    const dialog = this.host._roomDeleteDialog;
    const sp = this.host._curSpaceCfg;
    const space = this.host._spaceModel();
    if (!dialog || !sp || !space) return;
    const room = space.rooms.find((candidate) => candidate.id === dialog.roomId);
    if (!room) { this.host._roomDeleteDialog = null; return; }
    const openCuts = this.host._openCuts();
    const allIntervals = wallIntervals(
      space.rooms, this.host._spaceWalls, openCuts,
      this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    );
    const roomIntervals = allIntervals.filter((interval) => interval.roomId === room.id);
    const plan = planRoomDeletion(
      roomIntervals,
      space.partitions,
      this.host._openingsR.map((opening) => ({
        ...opening, x: opening.rx, y: opening.ry,
      })),
      this.host._gridPitch * 0.02,
    );
    const newCount = new Set(plan.materialize
      .filter((item) => !item.reusePartitionId)
      .map((item) => item.interval.key)).size;
    if (keepWalls && (sp.partitions || []).length + newCount > MAX_PARTITIONS) {
      this.host._showToast(this.host._t('toast.physical_limit'), 'toast.physical_limit');
      return;
    }
    const before = this._geometrySnapshot();
    const referenceRewrite = rewriteMarkerRoomReferences(
      this.host._serverCfg?.markers || [], { kind: 'delete', roomId: dialog.roomId },
    );
    if (before && referenceRewrite.changed) before.roomReferences = referenceRewrite.before;
    const materializedWalls = materializeWallIntervals(
      space.rooms, this.host._spaceWalls, openCuts,
      this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    );
    if (keepWalls) {
      sp.partitions ||= [];
      const targetByInterval = new Map<string, PartitionCfg>();
      const createdByKey = new Map<string, PartitionCfg>();
      const sourceWallId = (interval: { a: readonly number[]; b: readonly number[] }): string | null => {
        const match = (sp.wall_segments || []).find((segment: any) => {
          const a = [Number(segment.a?.[0]) * NORM_W, Number(segment.a?.[1]) * NORM_W];
          const b = [Number(segment.b?.[0]) * NORM_W, Number(segment.b?.[1]) * NORM_W];
          return (this._samePt(interval.a, a) && this._samePt(interval.b, b))
            || (this._samePt(interval.a, b) && this._samePt(interval.b, a));
        });
        return typeof match?.id === 'string' && match.id ? match.id : null;
      };
      const seed = Date.now().toString(36);
      for (const item of plan.materialize) {
        let target = item.reusePartitionId
          ? sp.partitions.find((partition: PartitionCfg) => partition.id === item.reusePartitionId)
          : createdByKey.get(item.interval.key);
        if (!target) {
          target = {
            id: sourceWallId(item.interval) || `partition-room-${seed}-${createdByKey.size}`,
            a: [item.interval.a[0] / NORM_W, item.interval.a[1] / NORM_W],
            b: [item.interval.b[0] / NORM_W, item.interval.b[1] / NORM_W],
            cm: item.interval.cm,
          };
          sp.partitions.push(target);
          createdByKey.set(item.interval.key, target);
        }
        targetByInterval.set(item.interval.key, target);
      }
      for (const opening of sp.openings || []) {
        const intervalKey = plan.openingIntervals.get(opening.id);
        const target = intervalKey ? targetByInterval.get(intervalKey) : null;
        const rendered = this.host._openingsR.find((candidate) => candidate.id === opening.id);
        if (!target || !rendered) continue;
        const renderTarget = {
          a: [target.a[0] * NORM_W, target.a[1] * NORM_W],
          b: [target.b[0] * NORM_W, target.b[1] * NORM_W],
        };
        opening.host = {
          kind: 'partition', id: target.id,
          t: parameterOnPartition([rendered.rx, rendered.ry], renderTarget),
        };
      }
    } else if (plan.removeOpeningIds.length) {
      const remove = new Set(plan.removeOpeningIds);
      sp.openings = (sp.openings || []).filter((opening: OpeningCfg) => !remove.has(opening.id));
      if (!sp.openings.length) delete sp.openings;
    }
    sp.rooms = sp.rooms.filter((r: any) => r.id !== room.id);
    if (referenceRewrite.changed && this.host._serverCfg) {
      this.host._serverCfg.markers = referenceRewrite.markers;
    }
    this.host._cfgEpoch++;
    const normalized = this.host._normalizeWalls(materializedWalls, this.host._openCuts());
    if (normalized.length) sp.walls = normalized;
    else delete sp.walls;
    this.host._roomDeleteDialog = null;
    this._commitPhysicalGeometry(this.host._t(
      keepWalls ? 'history.delete_room_keep_walls' : 'history.delete_room_with_walls',
    ), before, [], true, { kind: 'delete-room', room: dialog.roomId, keepWalls });
    this.host._regSignature = '';
    this.host._maybeRebuildDevices();
    this.host.requestUpdate();
  };

public _wallThickHit(raw: number[]): WallThickHit | null {
    const space = this.host._spaceModel();
    if (!space) return null;
    const pull = this.host._gridPitch * 6;
    const cuts = this.host._openCuts();
    type Hit = WallThickHit;
    // #313: the tool serves every wall — room intervals AND independent
    // masonry. On an exact overlap (the #308 duplicate) the independent wall
    // wins: it owns the hit zone, exactly like the select tool, and it is
    // the body the eye actually sees.
    let best: { hit: Hit; d: number; independent: boolean } | null = null;
    const offer = (hit: Hit, d: number, independent: boolean): void => {
      if (d > pull) return;
      if (!best || d < best.d - 1e-9
          || (independent && !best.independent && d <= best.d + 1e-9)) {
        best = { hit, d, independent };
      }
    };
    for (const iv of wallIntervals(
      space.rooms, this.host._spaceWalls, cuts,
      this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    )) {
      offer({
        a: iv.a, b: iv.b, roomId: iv.roomId,
        segs: [[iv.a[0], iv.a[1], iv.b[0], iv.b[1]]],
        open: iv.open, cm: iv.cm, source: { kind: 'room' },
      }, distToSegment(raw, [iv.a[0], iv.a[1], iv.b[0], iv.b[1]]), false);
    }
    for (const partition of space.partitions || []) {
      const a = [partition.a[0], partition.a[1]];
      const b = [partition.b[0], partition.b[1]];
      offer({
        a, b, roomId: '', segs: [[a[0], a[1], b[0], b[1]]],
        open: false, cm: Number(partition.cm) || 0,
        source: { kind: 'partition', id: partition.id },
      }, distToSegment(raw, [a[0], a[1], b[0], b[1]]), true);
    }
    return best ? (best as { hit: Hit }).hit : null;
  }

public _wallThickClick(raw: number[]): void {
    const hit = this._wallThickHit(raw);
    if (!hit) {
      this.host._showToast(this.host._t('toast.wallthick_pick'), 'toast.wallthick_pick');
      return;
    }
    const cm = hit.cm;
    this.wallThickSpace = this.host._space;
    this.wallThickSelectionCache = null;
    const view = this.host._viewOr(this.host._baseVb());
    const mx = (hit.a[0] + hit.b[0]) / 2, my = (hit.a[1] + hit.b[1]) / 2;
    const [sx, sy] = this.host._framePercent([mx, my], view);
    this.host._wallDialog = {
      a: hit.a, b: hit.b,
      value: cmToField(cm, this.host._imperial),
      roomId: hit.roomId,
      source: hit.source,
      sx, sy,
    };
  }

public _wallThickApply(allRoom: boolean): void {
    const d = this.host._wallDialog;
    if (!d) return;
    const raw = strictNumber(d.value.trim());
    if (raw == null) { this._showPhysicalRange(100); return; }
    this.applyWallThickness(d, this.host._imperial ? raw * 2.54 : raw, allRoom);
  }

public applyWallThickness(
    d: { a: number[]; b: number[]; roomId: string | null; source: WallThickSource },
    cmRaw: number, allRoom: boolean,
  ): void {
    const sp = this.host._curSpaceCfg;
    const space = this.host._spaceModel();
    if (!sp || !space || (allRoom && !d.roomId)) return;
    if (!Number.isFinite(cmRaw) || cmRaw < 0 || cmRaw > 100) {
      this._showPhysicalRange(100);
      return;
    }
    // Independent walls own their records. Zero is the same
    // canonical bodyless state here as it is for a contour atom (#306).
    if (d.source.kind !== 'room') {
      const before = this._geometrySnapshot();
      const partition = (sp.partitions || [])
        .find((item: PartitionCfg) => item.id === (d.source as { id: string }).id);
      if (!partition) return;
      if (cmRaw === 0 && zeroWallHasOpening(sp.openings, {
        kind: 'partition', id: partition.id,
      })) {
        this.host._showToast(this.host._t('toast.zero_wall_opening_conflict'), 'toast.zero_wall_opening_conflict');
        return;
      }
      partition.cm = cmRaw;
      this.host._wallDialog = null;
      const committed = this._commitPhysicalGeometry(
        this.host._t('history.wall_thickness'), before, [], true,
        { kind: 'thickness', edges: [{ kind: 'partition', id: partition.id }], cm: cmRaw },
      );
      if (committed) this.host._showToast(this.host._t('toast.wallthick_set'), 'toast.wallthick_set');
      this.host.requestUpdate();
      return;
    }
    const before = this._geometrySnapshot();
    const cm = cmRaw > 0 ? cmRaw : null;
    if (cmRaw === 0) {
      const eps = this.host._gridPitch * 0.02;
      const target = [d.a[0], d.a[1], d.b[0], d.b[1]];
      const room = (sp.rooms || []).find((item: RoomCfg) => item.id === d.roomId);
      const ids = new Set<string>(allRoom && room && Array.isArray(room.wall_ids)
        ? room.wall_ids
        : (sp.wall_segments || []).filter((segment: any) => {
            const a = [Number(segment.a?.[0]) * NORM_W, Number(segment.a?.[1]) * NORM_W];
            const b = [Number(segment.b?.[0]) * NORM_W, Number(segment.b?.[1]) * NORM_W];
            return distToSegment(a, target) <= eps && distToSegment(b, target) <= eps;
          }).map((segment: any) => String(segment.id)));
      const blocked = (sp.openings || []).some((opening: OpeningCfg) => {
        if (opening.host?.kind === 'partition') return false;
        if (opening.host?.kind === 'wall' && ids.has(opening.host.id)) return true;
        if (opening.host) return false;
        const point = [Number(opening.x) * NORM_W, Number(opening.y) * NORM_W];
        return point.every(Number.isFinite) && distToSegment(point, target) <= eps;
      });
      if (blocked) {
        this.host._showToast(this.host._t('toast.zero_wall_opening_conflict'), 'toast.zero_wall_opening_conflict');
        return;
      }
    }
    let openCuts = this.host._openCuts();
    if (cmRaw > 0 && openCuts.length) {
      // The selected zero axis is a cut only in the PRE-edit body profile.
      // Remove exactly the carriers being restored before the compatibility
      // wall normalizer runs; otherwise it discards the new positive record as
      // if the segment were still a zero interval (#306).
      const targets: number[][] = [];
      if (allRoom && d.roomId) {
        const room = (sp.rooms || []).find((item: RoomCfg) => item.id === d.roomId);
        const ids = new Set<string>(Array.isArray(room?.wall_ids) ? room.wall_ids : []);
        for (const segment of sp.wall_segments || []) {
          if (!ids.has(segment.id)) continue;
          targets.push([
            Number(segment.a?.[0]) * NORM_W, Number(segment.a?.[1]) * NORM_W,
            Number(segment.b?.[0]) * NORM_W, Number(segment.b?.[1]) * NORM_W,
          ]);
        }
        // A pre-v9 room has no catalogue IDs yet. Its current zero axes still
        // come from the rendered room outline, so use that outline as the
        // carrier set for this first explicit positive-thickness edit. The
        // common v9 barrier below will materialise stable IDs atomically.
        if (!targets.length) {
          const renderedRoom = space.rooms.find((item) => item.id === d.roomId);
          const poly = renderedRoom ? roomPoly(renderedRoom) : null;
          for (let index = 0; poly && index < poly.length; index++) {
            const a = poly[index], b = poly[(index + 1) % poly.length];
            targets.push([a[0], a[1], b[0], b[1]]);
          }
        }
      } else targets.push([d.a[0], d.a[1], d.b[0], d.b[1]]);
      const eps = this.host._gridPitch * 0.02;
      openCuts = openCuts.filter((cut) => !targets.some((target) => (
        distToSegment([cut[0], cut[1]], target) <= eps
        && distToSegment([cut[2], cut[3]], target) <= eps
        && distToSegment([target[0], target[1]], cut) <= eps
        && distToSegment([target[2], target[3]], cut) <= eps
      )));
    }
    let next: WallEntry[];
    if (allRoom && d.roomId) {
      next = setWallThicknessForRoom(
        sp.walls, space.rooms, d.roomId, cm, this.host._wallKeyPitch, openCuts, NORM_W,
      );
    } else {
      next = setWallThickness(sp.walls, d.a, d.b, cm, this.host._wallKeyPitch, NORM_W);
    }
    next = this.host._normalizeWalls(next, openCuts);
    // ADR 282 Stage 1: this writer knows that absence from `next` is an
    // explicit zero chosen by the user, not a missing compatibility record.
    // Mirror that intent into the canonical catalogue before the common
    // barrier; otherwise its lineage fallback would resurrect the old cm.
    for (const segment of sp.wall_segments || []) {
      segment.cm = thicknessCmAt(
        next, segment.a, segment.b, GRID_STEP_N, 1,
      );
    }
    if (next.length) sp.walls = next;
    else delete sp.walls;
    this.host._wallDialog = null;
    const wallTargets = allRoom ? (sp.wall_segments || []).filter((segment: WallSegmentEntry) =>
      sp.rooms.find((room: RoomCfg) => room.id === d.roomId)?.wall_ids?.includes(segment.id))
      : (sp.wall_segments || []).filter((segment: WallSegmentEntry) => {
        const target = [d.a[0], d.a[1], d.b[0], d.b[1]];
        return distToSegment(segment.a.map((n: number) => n * NORM_W), target) <= this.host._gridPitch * .02
          && distToSegment(segment.b.map((n: number) => n * NORM_W), target) <= this.host._gridPitch * .02;
      });
    if (this._commitPhysicalGeometry(this.host._t('history.wall_thickness'), before, [], true,
      { kind: 'thickness', edges: wallTargets.map((segment: WallSegmentEntry) => ({ kind: 'wall', id: segment.id })),
        ...(allRoom && d.roomId ? { rooms: [d.roomId] } : {}),
        ...(!wallTargets.length && !allRoom && d.roomId ? { selection: {room:d.roomId,
          a:d.a.map(n=>n/NORM_W),b:d.b.map(n=>n/NORM_W)} } : {}), cm: cmRaw }))
      this.host._showToast(this.host._t(cmRaw === 0 ? 'toast.wallthick_cleared' : 'toast.wallthick_set'), cmRaw === 0 ? 'toast.wallthick_cleared' : 'toast.wallthick_set');
    this.host.requestUpdate();
  }

public _wallHatchDefs(color: string): TemplateResult {
    if (!this.host._spaceWalls.length && !this.host._physicalBodiesR().length && !this.host._markup)
      return svg`` as unknown as TemplateResult;
    // The step is a physical distance now — 9.6 cm of plan, whatever the grid
    // scale — so it must NOT be compensated for zoom: a wall that changes its
    // hatching as you zoom is exactly what #230 is about (spec §4.2).
    const step = wallHatchSceneStep(1);
    const stripe = 2 * (step / HATCH_BASE_STEP_UNITS);
    // Bake the wall colour into the pattern — CSS vars on <pattern> content
    // do not inherit from the filled path, so var(--room-stroke) fell back
    // to grey while the wall outline used the real border colour.
    const stroke = color || '#607d8b';
    return svg`<defs>
      <pattern id="hp-wall-hatch" patternUnits="userSpaceOnUse"
        width="${step}" height="${step}" patternTransform="rotate(45)">
        <path d="M0 0 L0 ${step}" stroke="${stroke}" stroke-width="${stripe}"></path>
      </pattern>
    </defs>` as unknown as TemplateResult;
  }

private wallThickSpace: string | null = null;
private wallThickSelectionCache: { a: number[]; space: SpaceModel; epoch: number;
  shape: ReturnType<typeof wallThicknessSelection> } | null = null;

public _renderWallThickUi(): TemplateResult {
    const d = this.host._wallDialog;
    let selected: ReturnType<typeof wallThicknessSelection> = null;
    if (d && this.host._markup && this.host._tool === 'wallthick') {
      const space = this.host._spaceModel();
      if (space && (this.wallThickSelectionCache?.a !== d.a
          || this.wallThickSelectionCache.space !== space
          || this.wallThickSelectionCache.epoch !== this.host._cfgEpoch)) {
        this.wallThickSelectionCache = { a: d.a, space, epoch: this.host._cfgEpoch,
          shape: wallThicknessSelection(space, this.wallThickSpace, d, this.host._spaceWalls,
            this.host._openCuts(), this.host._wallKeyPitch) };
      }
      if (space) selected = this.wallThickSelectionCache?.shape ?? null;
    } else this.wallThickSelectionCache = null;
    const hover = d ? selected : this.host._wallThickHover;
    if (!hover || !hover.d) return svg`` as unknown as TemplateResult;
    return svg`<path class="wallthick-hover ${d ? 'wallthick-selected hp-editor-only-layer' : ''} ${hover.open ? 'isopen' : ''}"
      d="${hover.d}"></path>` as unknown as TemplateResult;
  }

public _renderWallThickDialog(): TemplateResult {
    const d = this.host._wallDialog;
    if (!d) return html``;
    return html`${keyed(d.a, html`<div class="wallthick-dlg" data-scene-surface ${ref(this.wallDialogGesture.bind)} style="left:${d.sx.toFixed(2)}%;top:${d.sy.toFixed(2)}%"
      @click=${(e: Event) => e.stopPropagation()}>
      <div class="row">
        <label>${this.host._t('wallthick.field')}</label>
        <input data-hp="field" data-field="wall-thickness" type="number" min="0" max="100" step="any" .value=${d.value}
          @input=${(e: Event) => {
            this.host._wallDialog = { ...d, value: (e.target as HTMLInputElement).value };
          }}
          @keydown=${(e: KeyboardEvent) => {
            if (e.key === 'Enter') { e.preventDefault(); this._wallThickApply(false); }
          }} />
        <span class="opl">${this.host._t(this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm')}</span>
      </div>
      <div class="row">
        ${d.source.kind === 'room' ? html`<button data-hp="action" data-action="wall-thickness-apply-room" class="btn ghost"
          @click=${() => this._wallThickApply(true)}>
          ${this.host._t('wallthick.apply_room')}
        </button>` : nothing}
        <span class="spacer"></span>
        <button data-hp="action" data-action="wall-thickness-apply" class="btn on" @click=${() => this._wallThickApply(false)}>
          <ha-icon icon="mdi:check"></ha-icon>
        </button>
      </div>
    </div>`)}`;
  }

public _openingAt(raw: readonly number[], openings = this.host._openingsR): RenderOpening | null {
    if (!openings.length) return null;
    const roughHits = openings.flatMap((o) => {
      const rad = o.angle * Math.PI / 180;
      const dx = raw[0] - o.rx, dy = raw[1] - o.ry;
      const localX = dx * Math.cos(rad) + dy * Math.sin(rad);
      if (Math.abs(localX) > o.rlen / 2 + (60)) return [];
      return [{ o, localY: -dx * Math.sin(rad) + dy * Math.cos(rad) }];
    });
    if (!roughHits.length) return null;
    const space = this.host._spaceModel();
    if (!space) return null;
    const openCuts = this.host._openCuts();
    const wallIndex = this.host._openingWallIndexFor(space, openCuts).value;
    return roughHits.find(({ o, localY }) => {
      const faceFlipV = o.type === 'gate' ? !o.flip_v : o.flip_v;
      const face = o.partitionHost || this.host._spaceWalls.length || o.type === 'gate'
        ? this.host._openingFace(o, wallIndex, !!faceFlipV)
        : { ox: 0, oy: 0, cm: 0, side: -1 as -1 | 1 };
      const metrics = openingVisibleMetrics({
        type: o.type,
        length: o.rlen,
        angle: o.angle,
        amount: this.host._openingAmt(o),
        flipH: !!o.flip_h,
        flipV: !!o.flip_v,
        base: '', tone: '',
        face,
      });
      // Match the committed `.op-hit` rectangle exactly. The old radial test
      // made a 3 m gate suppress placement in a huge circular area far away
      // from its visible/hit geometry.
      return Math.abs(localY) <= metrics.hitHalf;
    })?.o || null;
  }

public _resolveOpeningPlacement(raw: readonly number[]): OpeningPlacementCandidate | null {
    const preset = this.host._openingPreset;
    if (this.host._tool !== 'opening' || !preset) return null;
    const space = this.host._spaceModel();
    if (!space) return null;
    const openCuts = this.host._openCuts();
    const wallIndex = this.host._openingWallIndexFor(space, openCuts);
    const placementKey = `${wallIndex.key}|partitions:${this.host._cfgEpoch}`;
    if (!this.host._openingPlacementIntervalsCache
        || this.host._openingPlacementIntervalsCache.key !== placementKey) {
      this.host._openingPlacementIntervalsCache = {
        key: placementKey,
        value: [
          ...wallIntervals(
            space.rooms, this.host._spaceWalls, openCuts,
            this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
          ),
          ...partitionPlacementIntervals(space.partitions, RENDER_UNITS_PER_CM),
        ],
      };
    }
    if (!this.host._openingDimensionContextCache
        || this.host._openingDimensionContextCache.key !== placementKey) {
      this.host._openingDimensionContextCache = {
        key: placementKey,
        value: buildOpeningDimensionContext({
          rooms: space.rooms,
          walls: this.host._spaceWalls,
          openCuts,
          partitions: space.partitions,
          roomOpenings: this.host._roomWallOpeningInputs(),
          partitionCuts: this._partitionOpeningCuts(space),
          pitch: this.host._wallKeyPitch,
          coordScale: NORM_W,
          epsilon: this.host._gridPitch * 0.0002,
        }),
      };
    }
    const resolution = resolveOpeningPlacementResult({
      pointer: [raw[0], raw[1]],
      preset,
      geometryRevision: this.host._cfgEpoch,
      renderedLength: this.host._cmToUnits(preset.lengthCm),
      intervals: this.host._openingPlacementIntervalsCache.value,
      baseTolerance: this.host._gridPitch * 1.5,
      bodyPointerPadding: this._cssPxToRender(
        this.host._pointerModality.modality === 'touch' || this.host._pointerModality.modality === 'pen' ? 10 : 6,
      ),
      gridStep: this.host._snapPitch,
    });
    this.host._openingJambBlockCm = resolution.jambBlockedTarget
      ? renderLengthToCm(resolution.jambBlockedTarget.physicalHalfWidth)
      : null;
    const core = resolution.candidate;
    if (!core) return null;
    const faceFlipV = core.type === 'gate' ? !core.flipV : core.flipV;
    let face: OpeningFaceOffset;
    let partitionHost: ResolvedPartitionOpening | undefined;
    if (core.host) {
      const hosted = resolvePartitionOpeningCompat({
        id: 'preview', type: core.type,
        x: core.x / NORM_W, y: core.y / NORM_W,
        angle: core.angle, length: core.renderedLength / NORM_W,
        host: core.host,
      }, space.partitions, NORM_W, RENDER_UNITS_PER_CM).resolved;
      partitionHost = hosted ?? undefined;
      face = hosted
        ? partitionOpeningFace(hosted, faceFlipV)
        : { ox: 0, oy: 0, cm: 0, side: -1 };
    } else {
      face = openingInnerFaceOffsetFromIndex(
        wallIndex.value,
        { x: core.x, y: core.y, angle: core.angle, length: core.renderedLength, flip_v: faceFlipV },
      );
    }
    const imperial = this.host.planHost.environment.units.length === 'mi';
    // #238: placement labels are physical dimensions. They consume the ONE
    // resolved candidate above and never re-run pointer snap; existing-opening
    // drag deliberately keeps `_opRuler`/`openingShoulders` below.
    const dimensions = resolveOpeningDimensions(
      core, this.host._openingDimensionContextCache.value,
    );
    const labels = dimensions.map((dimension) => ({
      x: dimension.label[0],
      y: dimension.label[1],
      text: formatLength(renderLengthToCm(dimension.distance), imperial),
      dimension,
    }));
    const rebindId = this.host._openingRebindId;
    const original = rebindId
      ? this.host._curSpaceCfg?.openings?.find((opening: OpeningCfg) => opening.id === rebindId) : undefined;
    let swingPosition: OpeningCfg['swing_position'];
    if (original?.type === 'door' && motionOpeningFeatures(original)?.mechanism !== 'slide') {
      const rebound = { ...original, angle: core.angle };
      transportOpeningOrientations({ openings: [original] }, { openings: [rebound] });
      swingPosition = swingDoorPositionInBasis(rebound.swing_position, rebound.angle, core.angle);
    }
    const swingDepth = openingSwingDepth({ type: core.type, angle: core.angle, flip_v: core.flipV,
      rx: core.x, ry: core.y, rlen: core.renderedLength, partitionHost, swing_position: swingPosition }, wallIndex.value);
    return { ...core, face, swingDepth, measure: { labels, guide: core.measure.guide } };
  }

public _activateOpeningPlacement(type: OpeningPlacementType): void {
    this._activateMarkupTool('opening');
    if (this.host._tool !== 'opening') return;
    this.host._openingPreset = openingPlacementPreset(type, ++this.host._openingPresetRevision);
    this.host._openingHoverCandidate = null;
    this.host._cursorPt = null;
  }

public _clearOpeningPlacement(clearPreset: boolean): void {
    this.host._openingHoverCandidate = null;
    this.host._openingJambBlockCm = null;
    if (clearPreset) {
      this.host._openingPreset = null;
      this.host._openingRebindId = null;
    }
  }

public _openingClick(raw: number[]): void {
    const space = this.host._spaceModel();
    if (!space) return;
    // Rebind is an explicit one-shot placement: the orphan's stale fallback
    // position must not win hit testing when the replacement wall crosses it.
    const hit = this.host._openingRebindId ? null : this._openingAt(raw);
    if (hit) {
      this._editOpening(hit);
      return;
    }
    const preset = this.host._openingPreset;
    if (!preset) return;
    const cached = this.host._openingHoverCandidate;
    const place = cached && sameOpeningPlacementInput(
      cached, [raw[0], raw[1]], preset.revision, this.host._cfgEpoch,
    ) ? cached : this._resolveOpeningPlacement(raw);
    if (!place) {
      if (this.host._openingJambBlockCm != null) {
        this.host._showToast(this.host._t('opening.partition_jamb_margin', {
          distance: formatLength(this.host._openingJambBlockCm, this.host._imperial),
        }), 'opening.partition_jamb_margin');
        return;
      }
      const eps = this.host._gridPitch * 1.5;
      const snap = snapToWall(raw, space.rooms, eps);
      if (snap && pointOnOpenCut(snap.x, snap.y, snap.angle, this.host._openCuts(), eps)) {
        this.host._showToast(this.host._t('toast.opening_on_zero_wall'), 'toast.opening_on_zero_wall');
        return;
      }
      this.host._showToast(this.host._t('toast.opening_no_wall'), 'toast.opening_no_wall');
      return;
    }
    const rebound = this.host._openingRebindId
      ? this.host._curSpaceCfg?.openings?.find((item: OpeningCfg) => item.id === this.host._openingRebindId)
      : null;
    this.host._openingDialog = {
      ...(rebound ? {
        id: rebound.id,
        type: rebound.type,
        lengthCm: openingDialogLengthCm(rebound),
        lengthTouched: false,
        contact: rebound.contact || '', lock: rebound.lock || '',
        invert: !!rebound.invert, lightTransparent: rebound.light_transparent === true, flipH: !!rebound.flip_h, flipV: !!rebound.flip_v,
        ...(rebound.opening_features ? { openingFeatures: structuredClone(rebound.opening_features) } : {}),
        swingPosition: rebound.swing_position,
        height_cm: rebound.height_cm, sill_height_cm: rebound.sill_height_cm,
        fixedSpanHeight: hasOpeningSpanHeight(rebound.type) && rebound.height_cm !== undefined,
      } : {
        type: place.type, lengthCm: place.lengthCm, contact: '', lock: '',
        invert: false, lightTransparent: false, flipH: place.flipH, flipV: place.flipV,
      }),
      ...(place.host ? { host: place.host } : {}),
      x: place.x, y: place.y, angle: place.angle,
    };
    if (rebound && (rebound.opening_features || rebound.swing_position !== undefined)) {
      const sp = this.host._curSpaceCfg!;
      const draft = this.host._openingDialog;
      const target = { ...rebound, x: place.x / NORM_W, y: place.y / this.host._spaceH,
        angle: place.angle, host: place.host };
      transportOpeningOrientations(sp, { ...sp, openings: [target] });
      draft.openingFeatures = structuredClone(target.opening_features);
      draft.swingPosition = target.swing_position;
      draft.flipV = !!target.flip_v;
      draft.angle = target.angle;
    }
    this.host._openingRebindId = null;
    // rulers, tick and ghost live only through the placement gesture
    this.host._openingHoverCandidate = null;
    this.host._cursorPt = null;
  }

public _editOpening(o: RenderOpening): void {
    if (!this.properties.beforeIntent(() => {
      const current = this.host._openingsR.find(item => item.id === o.id);
      if (current) this._editOpening(current);
    }, true)) return;
    if (!this.properties.select('opening', o.id)) return;
    this.host._openingDialog = {
      id: o.id,
      type: o.type,
      height_cm: o.height_cm, sill_height_cm: o.sill_height_cm,
      fixedSpanHeight: hasOpeningSpanHeight(o.type) && o.height_cm !== undefined,
      lengthCm: openingDialogLengthCm(o),
      lengthTouched: false,
      contact: o.contact || '',
      lock: o.lock || '',
      invert: !!o.invert,
      lightTransparent: o.light_transparent === true,
      swingPosition: o.swing_position,
      flipH: !!o.flip_h,
      flipV: !!o.flip_v,
      ...(o.opening_features ? { openingFeatures: structuredClone(o.opening_features) } : {}),
      ...(o.host?.kind === 'partition' ? { host: { ...o.host } } : {}),
      ...(o.orphanReason && !o.host ? { missingWall: true } : {}),
      x: o.rx, y: o.ry, angle: o.angle,
    };
  }

private _openingDragWalls: OpeningDragWalls | null = null;
private _openingDragScreen: { basis: readonly unknown[]; viewport: OpeningDragViewport | null } | null = null;
private _openingDragClickTail: string | null = null;
/** Diagnostic fallback work, separate from the canonical floor pools. */
public _openingDragFallbackBuilds = 0;

/** Pointer input or the post-render camera commit owns the snapshot. A
 * stationary drag on an unchanged viewport needs no new DOM measurement. */
private _refreshOpeningDragViewport(onPointer = false): boolean {
    if (!this.host._opDrag?.preview) return false;
    const frame = this.host._stageEl?.querySelector<SVGGraphicsElement>('svg.plan-svg > g');
    const dpr = this.host.ownerDocument?.defaultView?.devicePixelRatio || 1;
    const size = this.host._renderStageSize;
    const basis = [frame, frame?.ownerSVGElement?.getAttribute('viewBox'), frame?.getAttribute('transform'),
      size?.[0], size?.[1], dpr];
    const previous = this._openingDragScreen;
    if (!onPointer && previous && basis.every((value, index) => value === previous.basis[index])) return false;
    const matrix = frame?.getScreenCTM();
    const viewport = matrix ? { a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d,
      e: matrix.e, f: matrix.f, dpr } : null;
    this._openingDragScreen = { basis, viewport };
    return true;
}

public _cancelOpeningDrag(pointerId?: number): boolean {
    const drag = this.host._opDrag;
    if (!drag || (pointerId !== undefined && drag.pid !== pointerId)) return false;
    cancelHouseplanPointerMove(this.host, 'opening');
    this._openingDragClickTail = drag.id;
    this.host._opDrag = null;
    this._openingDragWalls = null;
    this._openingDragScreen = null;
    this.host._opMeasure = null;
    this.host.requestUpdate();
    return true;
  }

public _renderOpeningDragBodies(display: SpaceDisplay, settled = false): TemplateResult {
    const drag = this.host._opDrag;
    const space = this.host._spaceModel();
    if (!drag?.preview || !space || drag.spaceId !== space.id || drag.epoch !== this.host._cfgEpoch) return this.host._renderWallBodies(display, true);
    const base = this.host._wallUnionGeometry();
    const openings = this.host._openingsR;
    const moving = openings.find(opening => opening.id === drag.id);
    const view = this.host._viewOr(this.host._baseVb());
    const px = this.host._renderPixelsPerUnit(view);
    if (base && moving) {
      if (!this._openingDragWalls) {
        const saved = geometryOpenings(this.host._curSpaceCfg, space, RENDER_UNITS_PER_CM, NORM_W);
        this._openingDragWalls = new OpeningDragWalls(base, space, saved, drag.id,
          items => this.host._roomWallOpeningInputs(items, space), this.host._physicalBodiesR(space),
          this.host._physicalBodiesCache);
      }
      const local = this._openingDragWalls.render(moving, this.host._renderWallBodies(display, true), display,
        px, settled ? 'settled' : 'live', this._openingDragScreen?.viewport);
      if (local) return local;
    }
    // Required correctness fallback: one uncached canonical pass, no preview
    // entry is ever inserted into or allowed to evict a saved floor's pool.
    this._openingDragFallbackBuilds++;
    const cuts = geometryPartitionOpeningCuts(openings);
    const extras = physicalBodyParts(space, RENDER_UNITS_PER_CM,
      this.host._gridPitch * .0002, cuts).all;
    const full = wallBodiesUnionPath(space.rooms, this.host._spaceWalls, this.host._openCuts(),
      this.host._roomWallOpeningInputs(openings, space), this.host._wallKeyPitch,
      RENDER_UNITS_PER_CM, NORM_W, extras);
    return full ? renderOpeningDragGeometry(full.paths, full.depthUnits, display, px) : svg``;
  }

public _opPointerDown(ev: PointerEvent, o: OpeningCfg, sourceElement?: Element): void {
    if (this.host._mode !== 'plan' || !this.host._spaceModel()) return;
    if (ev.button !== 0) return;
    // HP-1550-04: in the resize tool the wall handles own the geometry — a door
    // in the middle of a wall must neither swallow the handle nor start its own
    // drag (it travels with the wall through the resize pipeline instead)
    if (this.host._tool === 'resize') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (this.host._tool === 'select' && !this.properties.select('opening', o.id)) return;
    this._cancelOpeningDrag();
    this._openingDragClickTail = null;
    try {
      if (sourceElement) sourceElement.setPointerCapture(ev.pointerId);
      else capturePointer(ev);
    } catch {
      /* an inactive pointerId (synthetic events, some browsers) must not kill the drag */
    }
    const source = this.host._curSpaceCfg?.openings?.find((item: OpeningCfg) => item.id === o.id);
    if (!source || (source.opening_features
        && !canEditOpeningFeatures(source.opening_features.version, this.host._haOpeningFeaturesApi))) return;
    this._openingDragWalls = null;
    this.host._opDrag = {
      id: o.id, moved: false, sx: ev.clientX, sy: ev.clientY, dirty: false,
      before: this._geometrySnapshot(), pid: ev.pointerId, spaceId: this.host._space,
      epoch: this.host._cfgEpoch, source, preview: structuredClone(source),
      dimensionReference: this.properties.openingReference(source),
    };
    this._refreshOpeningDragViewport(true);
  }

public _opPointerMove(ev: PointerEvent, o: OpeningCfg): void {
    queueHouseplanPointerMove(this.host, 'opening', () => this._opPointerMoveNow(ev, o));
  }

private _opPointerMoveNow(ev: PointerEvent, o: OpeningCfg): void {
    if (!this.host._opDrag || this.host._opDrag.id !== o.id || this.host._opDrag.pid !== ev.pointerId) return;
    // audit L4: the other drag pipelines require 3 px before calling it a drag.
    // Without it every tap counted as a drag: the properties dialog never
    // opened and an unchanged config was written (which then broadcast the
    // event behind the L2 data loss).
    if (Math.abs(ev.clientX - this.host._opDrag.sx) + Math.abs(ev.clientY - this.host._opDrag.sy) <= 3) return;
    const space = this.host._spaceModel();
    if (!space) return;
    const raw = this._svgPoint(ev);
    const sp = this.host._curSpaceCfg;
    const drag = this.host._opDrag;
    const source = sp?.openings?.find((x: OpeningCfg) => x.id === o.id);
    if (drag.spaceId !== this.host._space || drag.epoch !== this.host._cfgEpoch || source !== drag.source) {
      this._cancelOpeningDrag(); return;
    }
    const cfg = drag.preview;
    if (!cfg) return;
    this._refreshOpeningDragViewport(true);
    if (space.plan_graph && cfg.host) {
      const carriers = cfg.host.kind === 'partition' ? space.partitions : space.wall_segments;
      const anchor = carriers.find(item => item.id === cfg.host!.id);
      const run = graphOpeningRun(anchor);
      if (!anchor || !run) return;
      const dx = run.b[0] - run.a[0], dy = run.b[1] - run.a[1], length = Math.hypot(dx, dy);
      if (!(length > 0)) return;
      const ux = dx / length, uy = dy / length;
      if (Math.abs((raw[0] - run.a[0]) * uy - (raw[1] - run.a[1]) * ux) > this.host._gridPitch * 4) return;
      const jamb = cfg.host.kind === 'partition'
        ? partitionOpeningJambMargin(anchor, RENDER_UNITS_PER_CM) : 0;
      const shoulder = cfg.length * NORM_W / 2 + jamb;
      if (length < shoulder * 2 - 1e-9) return;
      let angle = Math.atan2(dy, dx) * 180 / Math.PI;
      if (angle >= 90) angle -= 180;
      else if (angle < -90) angle += 180;
      let along = (raw[0] - run.a[0]) * ux + (raw[1] - run.a[1]) * uy;
      // #1267: a graph host still uses one room edge for shoulders and its
      // centre magnet. Resolve that proposal before the exact host domain;
      // the domain remains authoritative when another opening blocks it.
      const ruler = cfg.host.kind === 'wall' ? this._opRuler({
        x: run.a[0] + ux * along, y: run.a[1] + uy * along, angle,
      }, cfg.length * NORM_W) : null;
      along = ruler?.measure
        ? (ruler.x - run.a[0]) * ux + (ruler.y - run.a[1]) * uy
        : snapToGrid(along, this.host._snapPitch);
      along = Math.max(shoulder, Math.min(length - shoulder, along));
      const target = graphOpeningRunTarget(carriers, cfg.host.id,
        [translateAuthoredCoordinate(run.a[0], ux * along, NORM_W),
          translateAuthoredCoordinate(run.a[1], uy * along, NORM_W)]);
      if (!target) return;
      const changed = cfg.x !== target.normalized[0] || cfg.y !== target.normalized[1]
        || cfg.angle !== angle || cfg.host.id !== target.host.id || cfg.host.t !== target.host.t;
      drag.moved = true;
      if (changed) drag.dirty = true;
      cfg.host = target.host;
      cfg.x = target.normalized[0]; cfg.y = target.normalized[1]; cfg.angle = angle;
      transportOpeningOrientations(sp!, { ...sp!, openings: [cfg] });
      this.host._opMeasure = cfg.host?.kind === 'wall' ? this._opRuler({
        x: cfg.x * NORM_W, y: cfg.y * this.host._spaceH, angle,
      }, cfg.length * NORM_W, false).measure : null;
      this.host.requestUpdate();
      return;
    }
    if (cfg.host?.kind === 'partition') {
      const partition = space.partitions.find((item) => item.id === cfg.host!.id);
      if (!partition) return;
      const dx = partition.b[0] - partition.a[0], dy = partition.b[1] - partition.a[1];
      const length = Math.hypot(dx, dy);
      if (!(length > 1e-9)) return;
      const ux = dx / length, uy = dy / length;
      const perpendicular = Math.abs(
        (raw[0] - partition.a[0]) * uy - (raw[1] - partition.a[1]) * ux,
      );
      if (perpendicular > this.host._gridPitch * 4) return;
      const half = cfg.length * NORM_W / 2;
      const jamb = partitionOpeningJambMargin(partition, RENDER_UNITS_PER_CM);
      const shoulder = half + jamb;
      let along = (raw[0] - partition.a[0]) * ux + (raw[1] - partition.a[1]) * uy;
      along = snapToGrid(along, this.host._snapPitch);
      along = Math.max(shoulder, Math.min(length - shoulder, along));
      if (length < shoulder * 2 - 1e-9) return;
      const t = along / length;
      const nx = (partition.a[0] + ux * along) / NORM_W;
      const ny = (partition.a[1] + uy * along) / this.host._spaceH;
      let angle = Math.atan2(dy, dx) * 180 / Math.PI;
      if (angle >= 90) angle -= 180;
      else if (angle < -90) angle += 180;
      const changed = cfg.host.t !== t || cfg.x !== nx || cfg.y !== ny || cfg.angle !== angle;
      this.host._opDrag.moved = true;
      if (changed) this.host._opDrag.dirty = true;
      cfg.host = { kind: cfg.host.kind, id: cfg.host.id, t };
      cfg.x = nx; cfg.y = ny; cfg.angle = angle;
      transportOpeningOrientations(sp!, { ...sp!, openings: [cfg] });
      this.host._opMeasure = null;
      this.host.requestUpdate();
      return;
    }
    const snap = snapToWall(raw, space.rooms, this.host._gridPitch * 4);
    if (!snap) return; // too far from any wall: the opening stays where it was
    this.host._opDrag.moved = true;
    // ruler badges on both shoulders + soft magnet to the wall's center
    // (owner 2026-08-03) — the very same helper the PLACEMENT preview uses
    const r = this._opRuler(snap, cfg.length * NORM_W);
    this.host._opMeasure = r.measure;
    const nx = r.x / NORM_W;
    const ny = r.y / this.host._spaceH;
    const geometryChanged = cfg.x !== nx || cfg.y !== ny || cfg.angle !== snap.angle;
    if (geometryChanged) this.host._opDrag.dirty = true;
    cfg.x = nx;
    cfg.y = ny;
    cfg.angle = snap.angle;
    if (Number(this.host._serverCfg?.model_version || 0) >= 9) {
      const host = resolveRoomOpeningHost(cfg, sp?.wall_segments || []);
      if (host) cfg.host = host;
      else delete cfg.host;
    }
    transportOpeningOrientations(sp!, { ...sp!, openings: [cfg] });
    // Only the transient projection moves. Saved floor keys and all warm
    // geometry pools remain the same until the existing release transaction.
    this.host.requestUpdate();
  }

public _opRuler(
    snap: { x: number; y: number; angle: number },
    rlen: number,
    snapPosition = true,
  ): { x: number; y: number; angle: number; measure: OpMeasure | null } {
    const rooms = this.host._spaceModel()?.rooms || [];
    const tol = this.host._gridPitch / 2;
    let cx = snap.x, cy = snap.y;
    let sh = openingShoulders([cx, cy], snap.angle, rlen, rooms, tol);
    if (snapPosition && sh && sh.centered && (cx !== sh.wallCenter[0] || cy !== sh.wallCenter[1])) {
      [cx, cy] = sh.wallCenter;
      sh = openingShoulders([cx, cy], snap.angle, rlen, rooms, tol);
    } else if (snapPosition && sh) {
      // Not centred: quantise the offset ALONG the wall to the grid step
      // (docs/CANVAS.md §9.3). Grid-BOUND would lift the opening off a diagonal
      // wall, so the wall stays the master and the grid only says WHERE on it.
      // The magnet is consulted first on purpose — a wall whose middle is not a
      // node must still be able to hold a centred window.
      const [ax, ay] = sh.wallA, [bx, by] = sh.wallB;
      const wx = bx - ax, wy = by - ay;
      const len = Math.hypot(wx, wy);
      if (len > 0) {
        const g = this.host._snapPitch;
        const half = Math.min(rlen / 2, len / 2);
        let along = Math.round((((cx - ax) * wx + (cy - ay) * wy) / len) / g) * g;
        along = Math.max(half, Math.min(len - half, along));
        cx = ax + (along / len) * wx;
        cy = ay + (along / len) * wy;
        sh = openingShoulders([cx, cy], snap.angle, rlen, rooms, tol) || sh;
      }
    }
    if (!sh) return { x: cx, y: cy, angle: snap.angle, measure: null };
    const imperial = this.host.planHost.environment.units.length === 'mi';
    const lbl = (d: number, m: number[]) =>
      ({ x: m[0], y: m[1], text: formatLength(renderLengthToCm(d), imperial) });
    return {
      x: cx, y: cy, angle: snap.angle,
      measure: {
        labels: [lbl(sh.sideA, sh.midA), lbl(sh.sideB, sh.midB)],
        guide: sh.centered && Math.hypot(cx - sh.wallCenter[0], cy - sh.wallCenter[1]) < 1e-9
          ? { x: sh.wallCenter[0], y: sh.wallCenter[1], angle: snap.angle }
          : null,
      },
    };
  }

public _opPointerUp(ev: PointerEvent, o: OpeningCfg): void {
    if (!this.host._opDrag || this.host._opDrag.id !== o.id || this.host._opDrag.pid !== ev.pointerId) return;
    if (ev.type === 'pointercancel') { this._cancelOpeningDrag(ev.pointerId); return; }
    const owner = this.host._opDrag;
    flushHouseplanPointerMove(this.host, 'opening');
    if (this.host._opDrag !== owner) return;
    const drag = owner;
    const moved = drag.moved;
    this.host._opMeasure = null; // badges and the center tick live only through the drag
    // only write when the geometry actually changed (audit L4)
    if (moved && drag.dirty && drag.preview && drag.spaceId === this.host._space
        && drag.epoch === this.host._cfgEpoch
        && validOpeningSectionWidth(drag.preview)
        && this.host._curSpaceCfg?.openings?.find((item: OpeningCfg) => item.id === o.id) === drag.source) {
      const preview = drag.preview;
      drag.preview = null;
      Object.assign(drag.source, preview);
      if (!preview.host) delete drag.source.host;
      this.host._cfgEpoch++;
      this._commitPhysicalGeometry(this.host._t('history.move_opening'), drag.before, [], true,
        { kind: 'openings', ids: [drag.id] });
    }
    drag.preview = null;
    if (moved) this._openingDragClickTail = drag.id;
    this._openingDragWalls = null;
    this._openingDragScreen = null;
    // keep the flag until the click event that follows pointerup, then let it go
    const finish = () => { if (this.host._opDrag !== drag) return; this.host._opDrag = null; this.host.requestUpdate(); };
    if (moved) window.setTimeout(finish, 0); else finish();
  }

public _opClick(ev: MouseEvent, o: RenderOpening): void {
    // HP-1550-04: in the resize tool a click over an opening falls through to
    // the stage (room picking) instead of opening the editor dialog
    if (this.host._mode === 'plan' && this.host._tool === 'resize') return;
    ev.stopPropagation();
    if (this._openingDragClickTail === o.id) { this._openingDragClickTail = null; return; }
    if (this.host._mode === 'plan' && this.host._tool === 'select') {
      if (this.properties.select('opening', o.id) && ev.detail >= 2) this._editOpening(o);
      return;
    }
    if (this.host._opDrag?.moved) return; // that click was the tail of a drag
    // openings are inert outside Plan mode (owner's decision: View must not
    // interact with them at all); in Plan any click on an opening edits it
    if (this.host._mode === 'plan') this._editOpening(o);
  }

public _saveOpening(): void {
    const d = this.host._openingDialog;
    const sp = this.host._curSpaceCfg;
    const model = this.host._spaceModel();
    if (!d || !sp || !model) return;
    if (d.editingLeaf) {
      if (openingLeafDraftInvalid(d)) return;
      this.host._openingDialog = acceptOpeningLeafDraft(d);
      return;
    }
    if (openingWidthDraftInvalid(d) || d.lengthTouched && !(d.lengthCm >= 20 && d.lengthCm <= 600)) return;
    const supportsSpanHeight = this.host._haOpeningSpanHeightApi === 1;
    const verticalFields = openingDialogVerticalFields(d.type, supportsSpanHeight);
    if (verticalFields.some(field => openingHeightDraftInvalid(d, field, this.host._imperial))) return;
    const previous = (sp.openings || []).find((item: OpeningCfg) => item.id === d.id);
    if ((d.featuresTouched || d.openingFeatures || previous?.opening_features)
        && !canEditOpeningFeatures(d.openingFeatures?.version ?? previous?.opening_features?.version ?? 1,
          this.host._haOpeningFeaturesApi)) {
      this.host._showToast(this.host._t('opening.features.unavailable'), 'opening.features.unavailable');
      return;
    }
    const before = this._geometrySnapshot();
    const H = this.host._spaceH;
    const o: OpeningCfg = {
      ...(previous || {}),
      id: d.id || 'o' + Date.now().toString(36),
      type: d.type,
      x: d.x / NORM_W,
      y: d.y / H,
      angle: d.angle,
      length: openingDialogNormalizedLength(d, previous),
      ...(d.host ? { host: { ...d.host } } : {}),
    };
    for (const field of ['height_cm', 'sill_height_cm'] as const) {
      if (field === 'height_cm' && hasOpeningSpanHeight(d.type) && !supportsSpanHeight && previous?.type === d.type) continue;
      if (!verticalFields.includes(field)) delete o[field];
      else if (this.host._haSceneHeightsApi === 1) {
        const value = d[field];
        if (value === undefined) delete o[field];
        else o[field] = value;
      }
    }
    if (o.host?.kind === 'partition') {
      const strict = partitionOpeningNeedsStrictValidation(previous, o);
      const resolution = strict
        ? resolvePartitionOpeningStrict(
            o, model.partitions, NORM_W, RENDER_UNITS_PER_CM,
          )
        : resolvePartitionOpeningCompat(
            o, model.partitions, NORM_W, RENDER_UNITS_PER_CM,
          );
      if (!resolution.resolved) {
        const partition = model.partitions.find((item) => item.id === o.host!.id);
        if (resolution.reason === 'does-not-fit-jamb' && partition) {
          const margin = partitionOpeningJambMargin(
            partition, RENDER_UNITS_PER_CM,
          );
          this.host._showToast(this.host._t('opening.partition_jamb_margin', {
            distance: formatLength(
              renderLengthToCm(margin), this.host._imperial,
            ),
          }), 'opening.partition_jamb_margin');
        } else {
          this.host._showToast(this.host._t('opening.partition_orphan'), 'opening.partition_orphan');
        }
        return;
      }
      const siblings = (sp.openings || []).flatMap((item: OpeningCfg) => {
        if (!item.host || item.id === o.id) return [];
        const sibling = resolvePartitionOpeningCompat(
          item, model.partitions, NORM_W, RENDER_UNITS_PER_CM,
        ).resolved;
        return sibling ? [sibling] : [];
      });
      if (hostedOpeningIntervalsOverlap(resolution.resolved, siblings)) {
        this.host._showToast(this.host._t('toast.opening_no_wall'), 'toast.opening_no_wall');
        return;
      }
      Object.assign(o, materializePartitionOpening(o, resolution.resolved, NORM_W));
    } else if (Number(this.host._serverCfg?.model_version || 0) >= 9) {
      const segments = sp.wall_segments || [];
      if (sp.plan_graph) {
        // The settings dialog edits the opening in place. Use the saved
        // centre for existing openings, avoiding a render-coordinate round trip.
        if (previous) { o.x = previous.x; o.y = previous.y; }
        const binding = resolveGraphRoomOpeningHost(o, segments);
        if (!binding) {
          this.host._showToast(this.host._t('toast.opening_wall_binding_failed'), 'toast.opening_wall_binding_failed');
          return;
        }
        o.host = binding.host;
        [o.x, o.y] = binding.center;
      } else {
        const host = previous?.host?.kind === 'wall' && previous.x === o.x && previous.y === o.y
          ? { ...previous.host } : resolveRoomOpeningHost(o, segments);
        if (!host) {
          this.host._showToast(this.host._t('toast.opening_wall_binding_failed'), 'toast.opening_wall_binding_failed');
          return;
        }
        o.host = host;
      }
    } else {
      delete o.host;
    }
    if (d.type === 'door' && d.lightTransparent === true) o.light_transparent = true;
    else delete o.light_transparent;
    if (d.type === 'door' && d.swingPosition !== undefined) {
      o.swing_position = swingDoorPositionInBasis(d.swingPosition, d.angle, o.angle);
    } else delete o.swing_position;
    if (d.type === 'passage') {
      // The canonical passage record contains geometry only. Delete keys
      // instead of writing null/false so imports and old broken records have
      // one unambiguous representation after an explicit edit.
      delete o.contact;
      delete o.lock;
      delete o.invert;
      delete o.flip_h;
      delete o.flip_v;
      delete o.opening_features;
    } else {
      o.contact = d.contact || null;
      o.lock = d.type === 'door' || d.type === 'gate' ? d.lock || null : null;
      o.invert = d.invert || undefined;
      o.flip_h = d.type !== 'gate' && d.flipH || undefined;
      o.flip_v = d.flipV || undefined;
    }
    const features = d.openingFeatures || (previous?.type === d.type ? previous.opening_features : undefined);
    if (d.type !== 'passage' && features) {
      o.opening_features = structuredClone(features);
      if (d.type === 'window') {
        delete o.contact; delete o.lock; delete o.invert; delete o.flip_h; delete o.flip_v;
      }
    } else delete o.opening_features;
    // The draft owns newly configured leaf settings. Transfer its basis only
    // after host materialization, rather than resurrecting the old settings.
    if (o.opening_features && o.angle !== d.angle) {
      const intended = { ...o, angle: d.angle, swing_position: d.swingPosition };
      transportOpeningOrientations({ ...sp, openings: [intended] }, { ...sp, openings: [o] });
    }
    try { assertOpeningFeatures(o); }
    catch {
      this.host._showToast(this.host._t('opening.features.unavailable'), 'opening.features.unavailable');
      return;
    }
    sp.openings = sp.openings || [];
    const i = sp.openings.findIndex((x: OpeningCfg) => x.id === o.id);
    if (i >= 0) sp.openings[i] = o;
    else sp.openings.push(o);
    this._commitPhysicalGeometry(
      this.host._t(d.id ? 'history.edit_opening' : 'history.add_opening'), before,
      [], true, { kind: 'openings', ids: [o.id] },
    );
    this.host._openingDialog = null;
    this.host.requestUpdate();
  }

public _closeOpeningDialog(): void {
    const draft = this.host._openingDialog;
    this.host._openingDialog = draft?.editingLeaf ? { ...draft, editingLeaf: undefined } : null;
  }

private async _changeOpeningType(type: OpeningCfg['type']): Promise<void> {
    const d = this.host._openingDialog;
    if (!d || type === d.type || (d.openingFeatures
        && !canEditOpeningFeatures(d.openingFeatures.version, this.host._haOpeningFeaturesApi))) return;
    const compatibleMotion = ['door', 'gate'].includes(d.type) && ['door', 'gate'].includes(type);
    if (d.openingFeatures && !compatibleMotion) {
      const accepted = await this.host._confirmDanger({ key: 'opening-type-change', kind: 'warning',
        title: this.host._t('opening.features.confirm_type_title'), message: this.host._t('opening.features.confirm_type_body'),
        confirmLabel: this.host._t('btn.save'), cancelLabel: this.host._t('btn.cancel') });
      if (!accepted || this.host._openingDialog !== d) return;
    }
    const openingFeatures = compatibleMotion && d.openingFeatures ? { ...d.openingFeatures } : undefined;
    if (type !== 'gate' && openingFeatures && 'slide_direction' in openingFeatures
        && openingFeatures.slide_direction === 'up') delete openingFeatures.slide_direction;
    this.host._openingDialog = { ...d, type, lengthCm: d.id ? d.lengthCm : openingDefaultLengthCm(type),
      openingFeatures,
      swingPosition: type === 'door' ? d.swingPosition : undefined,
      ...(hasOpeningSpanHeight(type) !== hasOpeningSpanHeight(d.type)
        ? { height_cm: undefined, fixedSpanHeight: undefined, heightInput: undefined }
        : {}),
      featuresTouched: d.featuresTouched || !!d.openingFeatures,
      ...(type === 'gate' ? { flipH: false } : {}), contactOpen: false, lockOpen: false };
  }

public _deleteOpening(): void {
    const d = this.host._openingDialog;
    const sp = this.host._curSpaceCfg;
    if (!d?.id || !sp?.openings) return;
    const stored = sp.openings.find((opening: OpeningCfg) => opening.id === d.id)?.opening_features;
    if (stored && !canEditOpeningFeatures(stored.version, this.host._haOpeningFeaturesApi)) return;
    const before = this._geometrySnapshot();
    sp.openings = sp.openings.filter((x: OpeningCfg) => x.id !== d.id);
    this._commitPhysicalGeometry(this.host._t('history.delete_opening'), before, [], true,
      { kind: 'openings', ids: [d.id] });
    this.host._openingDialog = null;
    this.host.requestUpdate();
  }

public _rebindPartitionOpening = (): void => {
    const d = this.host._openingDialog;
    if (!d?.id) return;
    const stored = this.host._curSpaceCfg?.openings?.find((opening: OpeningCfg) => opening.id === d.id)?.opening_features;
    if (stored && !canEditOpeningFeatures(stored.version, this.host._haOpeningFeaturesApi)) return;
    const openingId = d.id;
    this._activateMarkupTool('opening');
    if (this.host._tool !== 'opening') return;
    // Tool activation clears every stale placement session. Publish the
    // rebind identity only after that gate so the next click cannot degrade
    // into creating a second opening.
    this.host._openingRebindId = openingId;
    this.host._openingPreset = {
      type: d.type,
      lengthCm: d.lengthCm,
      flipH: d.flipH,
      flipV: d.flipV,
      revision: ++this.host._openingPresetRevision,
    };
    this.host._openingDialog = null;
    this.host._openingHoverCandidate = null;
  };

public _contactCandidates(): { value: string; label: string }[] {
    const out: [string, string, number][] = [];
    for (const eid of Object.keys(this.host.planHost.environment.states)) {
      if (!this.host._openingEntityAvailable(eid)) continue;
      const dom = eid.split('.')[0];
      if (dom !== 'binary_sensor' && dom !== 'cover') continue;
      const st = this.host.planHost.environment.states[eid];
      const dc = String(st?.attributes?.device_class || '');
      const doorish = ['door', 'window', 'opening', 'garage_door', 'garage'].includes(dc);
      if (dom === 'cover' && !doorish) continue;
      out.push([eid, String(st?.attributes?.friendly_name || eid), doorish ? 0 : 1]);
    }
    return out
      .sort((a, b) => a[2] - b[2] || a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }

public _lockCandidates(): { value: string; label: string }[] {
    return Object.keys(this.host.planHost.environment.states)
      .filter((eid) => eid.startsWith('lock.') && this.host._openingEntityAvailable(eid))
      .map((eid) => ({ value: eid, label: String(this.host.planHost.environment.states[eid]?.attributes?.friendly_name || eid) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

public _toggleOpeningEntityPicker(kind: 'contact' | 'lock'): void {
    const d = this.host._openingDialog;
    if (!d) return;
    const nextOpen = kind === 'contact' ? !d.contactOpen : !d.lockOpen;
    this.host._openingDialog = {
      ...d,
      contactOpen: kind === 'contact' ? nextOpen : false,
      lockOpen: kind === 'lock' ? nextOpen : false,
    };
  }

public _filterOpeningEntities(kind: 'contact' | 'lock', value: string): void {
    const d = this.host._openingDialog;
    if (!d) return;
    this.host._openingDialog = kind === 'contact'
      ? { ...d, contactFilter: value }
      : { ...d, lockFilter: value };
  }

public _selectOpeningEntity(kind: 'contact' | 'lock', value: string): void {
    const d = this.host._openingDialog;
    if (!d) return;
    this.host._openingDialog = kind === 'contact'
      ? { ...d, contact: value, contactOpen: false, contactFilter: '' }
      : { ...d, lock: value, lockOpen: false, lockFilter: '' };
  }

public _mergeClick(raw: number[]): void {
    const space = this.host._spaceModel();
    if (!space) return;
    const rooms = space.rooms;
    const hit = [...rooms].reverse().find((r) => this._pointInRoom(raw, r));
    if (!hit?.id) return;
    const hitId = hit.id;
    if (!this.host._mergeSel || this.host._mergeSel === hitId) {
      this.host._mergeSel = this.host._mergeSel === hitId ? null : hitId; // click again = deselect
      return;
    }
    const a = rooms.find((r) => r.id === this.host._mergeSel);
    const pa = a ? roomPoly(a) : null;
    const pb = roomPoly(hit);
    const merged = pa && pb ? mergeRooms(pa, pb) : null;
    if (!merged) {
      // only rooms sharing a wall collapse into one outline (see mergeRooms)
      this.host._showToast(this.host._t('toast.merge_not_adjacent'), 'toast.merge_not_adjacent');
      this.host._mergeSel = null;
      return;
    }
    const aId = this.host._mergeSel;
    this.host._mergeSel = null;
    const sp = this.host._curSpaceCfg;
    const config = this.host._serverCfg;
    if (!sp || !config) return;
    const poly = merged.map(([x, y]) => [x / NORM_W, y / this.host._spaceH]);
    let removedOpenings: RoomMergeDialog['removedOpenings'] = [];
    if (sp.openings?.length) {
      try {
        const migration = Number(config.model_version || 0) < WALL_SEGMENT_MODEL_VERSION
          ? commitWallSegmentModel(config) : null;
        const baseline = migration?.config.spaces.find(item => item.id === sp.id) ?? sp;
        const preview = commitGraphEditResult(baseline, {
          ...sp, rooms: this._mergedRooms(sp.rooms, aId, hitId, poly),
        }, { kind: 'merge-rooms', keep: aId, drop: hitId },
        migration ? { ...sp, graphMapping: migration.graphMappings?.get(sp.id) } : undefined);
        const remaining = new Set((preview.space.openings || []).map((opening: OpeningCfg) => opening.id));
        removedOpenings = sp.openings.filter((opening: OpeningCfg) => !remaining.has(opening.id));
      } catch (error) {
        this._showWallModelMigrationBlocked(error);
        return;
      }
    }
    this.host._mergeDialog = {
      aId, bId: hitId, poly, pick: 'a', geometryFingerprint: spacePhysicalGeometryFingerprint(sp), removedOpenings,
    };
  }

private _mergedRooms(rooms: RoomCfg[], keepId: string, dropId: string, poly: number[][]): RoomCfg[] {
    return rooms.filter(room => room.id !== dropId).map(room => {
      if (room.id !== keepId) return room;
      const { x, y, w, h, ...kept } = room;
      return { ...kept, poly };
    });
  }

public _commitMerge(): void {
    const d = this.host._mergeDialog;
    const sp = this.host._curSpaceCfg;
    if (!d || !sp || !this.host._spaceModel()) return;
    if (d.geometryFingerprint !== spacePhysicalGeometryFingerprint(sp)) {
      this.host._mergeDialog = null;
      this.host._showToast(this.host._t('merge.plan_changed'), 'merge.plan_changed');
      return;
    }
    const before = this._geometrySnapshot();
    const keepId = d.pick === 'a' ? d.aId : d.bId;
    const dropId = d.pick === 'a' ? d.bId : d.aId;
    const referenceRewrite = rewriteMarkerRoomReferences(
      this.host._serverCfg?.markers || [], { kind: 'merge', dropId, keepId },
    );
    if (before && referenceRewrite.changed) before.roomReferences = referenceRewrite.before;
    const keep = sp.rooms.find((r: any) => r.id === keepId);
    if (!keep) {
      this.host._mergeDialog = null;
      return;
    }
    // the kept room keeps its id, so its label position and devices stay put
    sp.rooms = this._mergedRooms(sp.rooms, keepId, dropId, d.poly);
    if (referenceRewrite.changed && this.host._serverCfg) {
      this.host._serverCfg.markers = referenceRewrite.markers;
    }
    const committed = this._commitPhysicalGeometry(this.host._t('history.merge_rooms'), before, [], true,
      { kind: 'merge-rooms', keep: keepId, drop: dropId,
        confirmedOpeningIds: d.removedOpenings.map(opening => opening.id) });
    this.host._mergeDialog = null;
    this.host._regSignature = '';
    this.host._maybeRebuildDevices();
    if (committed) this.host._showToast(this.host._t('toast.rooms_merged', { name: keep.name || '' }), 'toast.rooms_merged');
  }

public _splitClick(raw: number[]): void {
    const space = this.host._spaceModel();
    if (!space) return;
    const rooms = space.rooms;
    if (!this.host._splitSel) {
      const hit = [...rooms].reverse().find((r) => this._pointInRoom(raw, r));
      if (!hit?.id) return;
      this.host._splitSel = { roomId: hit.id, pts: [] };
      return;
    }
    const room = rooms.find((r) => r.id === this.host._splitSel!.roomId);
    const poly = room ? roomPoly(room) : null;
    if (!room || !poly) {
      this.host._splitSel = null;
      return;
    }
    // A split point lands on the room's nearest wall — the user aims at a wall,
    // and rooms need not be grid-aligned (imported/legacy polygons), so snapping
    // to the grid would miss the outline. The pull is capped: a click far from
    // any wall (e.g. an accidental one in the middle of the room) is a miss and
    // gets the toast, not a wall the user never meant. splitRoom() still rejects
    // any cut that is not a clean wall-to-wall chord.
    // …and it is still QUANTISED: the offset ALONG the wall moves in whole grid
    // steps (docs/CANVAS.md §9), which on the axis-aligned, grid-drawn walls the
    // editor itself makes IS a grid node. There is no free-position bypass.
    const eps = this.host._gridPitch * 0.02;
    const pull = this.host._gridPitch * 6; // ≈2.5% of the plan width — generous but intentional
    const raw0 = closestPointOnBoundary(raw, poly);
    const near = raw0 ? (snapPointAlongPoly(raw0, poly, this.host._snapPitch) || raw0) : raw0;
    const wallPt = raw0 && near && Math.hypot(raw0[0] - raw[0], raw0[1] - raw[1]) <= pull ? near : null;
    const onWall = !!wallPt && pointOnBoundary(wallPt, poly, eps);
    const cur = this.host._splitSel.pts;
    if (!cur.length) {
      // the cut starts on a wall
      if (!onWall) {
        this.host._showToast(this.host._t('toast.split_pick_wall'), 'toast.split_pick_wall');
        return;
      }
      this.host._splitSel = { ...this.host._splitSel, pts: [wallPt!] };
      return;
    }
    if (!onWall) {
      // an interior click adds an intermediate vertex of the cut path
      const mid = this._snap(raw);
      if (!ptInside(mid, poly, eps)) {
        this.host._showToast(this.host._t('toast.split_pick_inside'), 'toast.split_pick_inside');
        return;
      }
      this.host._splitSel = { ...this.host._splitSel, pts: [...cur, mid] };
      return;
    }
    // a wall point finishes the cut
    const parts = splitRoomPath(poly, [...cur, wallPt!], eps);
    if (!parts) {
      this.host._showToast(this.host._t('toast.split_bad_cut'), 'toast.split_bad_cut');
      return;
    }
    this._resetRoomDialogFields();
    // the bigger part stays the room it was — name, area and devices go with it
    const [p1, p2] = parts;
    const main = polygonArea(p1) >= polygonArea(p2) ? p1 : p2;
    const fresh = main === p1 ? p2 : p1;
    this.host._pendingSplit = { roomId: room.id!, mainPoly: main, newPoly: fresh };
    this.host._cursorPt = null;
    this.host._nameSel = '';
    this.host._areaSel = '';
    this.host._roomDialog = true;
    rememberRoomBaseline(this.host);
  }

public _markupMove(ev: MouseEvent, path: readonly EventTarget[] = ev.composedPath()): void {
    if (!this.host._markup) return;
    if (this.host._tool === 'select') {
      this.properties.hoverPlan(ev);
      this._hoverExistingWallFace(ev, path);
      return;
    }
    this._clearRoomFaceHover();
    if (this.host._tool === 'column') {
      this.host._cursorPt = this._snap(this._svgPoint(ev));
      return;
    }
    if (this.host._tool === 'opening' || this.host._tool === 'wallthick') {
      // hover preview: raw cursor point; snapping happens in the preview getters
      this.host._cursorPt = this._svgPoint(ev);
      return;
    }
    const architectural = this.host._tool === 'draw' && !this.host._contourClosed;
    const cutting = this.host._tool === 'split' && !!this.host._splitSel?.pts?.length;
    if (!architectural && !cutting) return;
    const raw = this._svgPoint(ev);
    if (architectural) {
      const resolved = this._resolvePlanDrawPoint(raw, ev.shiftKey);
      this.host._planSnapHover = {
        contextKey: resolved.contextKey,
        candidate: resolved.candidate,
        conflicts: resolved.conflicts,
      };
      this._syncPlanSnapConflictMarkers(resolved.conflicts);
      this._syncPlanSnapActiveMarker(resolved.candidate);
      // Before the first click there is no rubber-band to repaint. Updating the
      // dedicated marker avoids walking the complete large-house Lit tree for
      // every mouse move while click still resolves from the event coordinate.
      if (!this.host._path.length) return;
      this.host._cursorPt = resolved.point;
      return;
    }
    this.host._cursorPt = this._snap(raw);
  }

public _saveRoom(): void {
    if (!this.host._areaSel && !this.host._nameSel.trim()) return;
    if (!roomTempThresholdDraft(this.host._roomTempMin, this.host._roomTempMax).valid) return;
    if (this.host._wallFaceBatch) {
      this._decideWallFace(true);
      return;
    }
    this._commitRoom();
  }

public _decideWallFace(create: boolean): void {
    const batch = this.host._wallFaceBatch;
    if (!batch) return;
    const candidate = batch.candidates[batch.index];
    if (!candidate) return;
    if (!create && (candidate.existing || candidate.repair) && batch.candidates.length === 1) {
      this.host._wallFaceBatch = null;
      this.host._roomDialog = false;
      this.host._nameSel = '';
      this.host._areaSel = '';
      this.host.requestUpdate();
      return;
    }
    const decision: WallFaceDecision = create ? {
      candidate,
      create: true,
      name: this.host._nameSel.trim(),
      area: this.host._areaSel || null,
      settings: this._roomSettingsFromDialog()
        ? JSON.parse(JSON.stringify(this._roomSettingsFromDialog())) : null,
    } : { candidate, create: false };
    const decisions = [...batch.decisions, decision];
    const nextIndex = batch.index + 1;
    if (nextIndex < batch.candidates.length) {
      this.host._wallFaceBatch = { ...batch, decisions, index: nextIndex };
      this.host._nameSel = '';
      this.host._areaSel = '';
      this._resetRoomDialogFields();
      rememberRoomBaseline(this.host);
      this.host.requestUpdate();
      return;
    }
    this.host._wallFaceBatch = { ...batch, decisions };
    this._applyWallFaceBatch();
  }

public _wallSourceCmAt(
    point: number[], activePath: number[][], activeCms: number[],
  ): number {
    const validCm = (value: unknown): number | null =>
      typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    const epsilon = this.host._gridPitch * 0.02;
    const model = this.host._spaceModel();
    if (!model) return DRAW_WALL_DEFAULT_CM;
    // Already-saved independent masonry is authoritative when the new chain
    // traces it. Room-owned walls are preserved by the canonical wall helpers.
    for (const segment of this._planSnapGeometrySnapshot().value.segments) {
      if (segment.sourceKind === 'room'
          || distToSegment(point, [segment.a[0], segment.a[1], segment.b[0], segment.b[1]]) > epsilon) continue;
      if (segment.sourceKind === 'partition') {
        return validCm(model.partitions.find((item) => item.id === segment.sourceId)?.cm)
          ?? DRAW_WALL_DEFAULT_CM;
      }
    }
    // Толщина отрезка активной цепочки решается тем же резолвером (#234):
    // именно это значение подсвечивает инструмент «Толщина», и расхождение с
    // записью здесь было тем способом, которым дефект и обнаружился.
    const resolved = chainSegmentCms(
      Math.max(0, activePath.length - 1), activeCms,
      this.host._drawWallCm, DRAW_WALL_DEFAULT_CM,
    );
    for (let i = 0; i + 1 < activePath.length; i++) {
      const a = activePath[i], b = activePath[i + 1];
      if (distToSegment(point, [a[0], a[1], b[0], b[1]]) <= epsilon) {
        return resolved[i] ?? DRAW_WALL_DEFAULT_CM;
      }
    }
    return DRAW_WALL_DEFAULT_CM;
  }

public _activePathWithRepair(
    path: number[][], proposal: WallFaceRepairProposal | undefined,
  ): number[][] {
    const result = path.map((point) => [...point]);
    if (!proposal) return result;
    const source = this.host._activeWallChainPartitionIds.findIndex((_, index) => (
      this._activeWallSourceKey(index) === proposal.sourceKey
    ));
    const index = source >= 0 ? source + (proposal.endpoint === 'b' ? 1 : 0) : -1;
    if (index >= 0 && index < result.length) result[index] = [...proposal.to];
    return result;
  }

public _validateWallRepair(
    proposal: WallFaceRepairProposal, activePath: number[][],
  ): boolean {
    const epsilon = this.host._gridPitch * 0.0002;
    const sources = this._wallGraphSources(activePath);
    const source = sources.find((item) => item.key === proposal.sourceKey);
    const target = sources.find((item) => item.key === proposal.targetSourceKey);
    if (!source || !target) return false;
    const current = proposal.endpoint === 'a' ? source.a : source.b;
    if (Math.hypot(current[0] - proposal.from[0], current[1] - proposal.from[1]) > epsilon) return false;
    if (distToSegment(proposal.to, [target.a[0], target.a[1], target.b[0], target.b[1]]) > epsilon) {
      return false;
    }
    if (repairMovesHostedPartition(
      proposal, (this.host._curSpaceCfg as any)?.openings || [],
    )) return false;
    return true;
  }

public _applyWallRepair(
    proposal: WallFaceRepairProposal, batch: WallFaceBatch,
  ): boolean {
    const sp = this.host._curSpaceCfg as any;
    if (!sp || !this._validateWallRepair(proposal, batch.activePath)) return false;
    const write = (point: number[]): void => {
      point[0] = proposal.to[0] / NORM_W;
      point[1] = proposal.to[1] / NORM_W;
    };
    if (!proposal.sourceKey.startsWith('static:')) return false;
    const [kind, sourceId] = proposal.sourceKey.slice('static:'.length).split('|');
    if (kind === 'partition') {
      const partition = (sp.partitions || []).find((item: PartitionCfg) => item.id === sourceId);
      if (!partition) return false;
      const renderA = [partition.a[0] * NORM_W, partition.a[1] * NORM_W];
      const renderB = [partition.b[0] * NORM_W, partition.b[1] * NORM_W];
      const point = Math.hypot(renderA[0] - proposal.from[0], renderA[1] - proposal.from[1])
          <= this.host._gridPitch * 0.0002 ? partition.a
        : Math.hypot(renderB[0] - proposal.from[0], renderB[1] - proposal.from[1])
          <= this.host._gridPitch * 0.0002 ? partition.b : null;
      if (!point) return false;
      write(point);
      const activeIndex = batch.activePartitionIds.indexOf(sourceId);
      if (activeIndex >= 0) {
        const pathIndex = activeIndex + (proposal.endpoint === 'b' ? 1 : 0);
        if (batch.activePath[pathIndex]) batch.activePath[pathIndex] = [...proposal.to];
      }
      return true;
    }
    return false;
  }

public _applyWallFaceBatch(): void {
    const batch = this.host._wallFaceBatch;
    const sp = this.host._curSpaceCfg as any;
    const model = this.host._spaceModel();
    if (!batch) return;
    if (!sp || !model) {
      this._dismissWallFaceBatch();
      this.host._showToast(this.host._t('toast.geometry_unsafe'), 'toast.geometry_unsafe');
      return;
    }
    const abort = (message: string, vars?: Record<string, string | number>): void => {
      this.host._showToast(this.host._t(message as I18nKey, vars), message);
      this._dismissWallFaceBatch();
    };
    if (batch.spaceId !== this.host._space
        || batch.geometryFingerprint !== spacePhysicalGeometryFingerprint(sp)) {
      abort('toast.geometry_unsafe');
      return;
    }
    const accepted = batch.decisions.filter((decision) => decision.create);
    const acceptedRings = accepted.map((decision) => decision.candidate.ring);
    const existingRooms = model.rooms;
    for (let i = 0; i < acceptedRings.length; i++) {
      if (this._contourSelfIntersects(acceptedRings[i]) || polygonArea(acceptedRings[i]) <= 1e-6) {
        abort('toast.contour_cannot_close');
        return;
      }
      for (let j = i + 1; j < acceptedRings.length; j++) {
        if (roomsOverlap(acceptedRings[i], acceptedRings[j])) {
          abort('toast.contour_cannot_close');
          return;
        }
      }
      const ownSplit = accepted[i].candidate.split?.roomId;
      const clash = existingRooms.find((room) => room.id !== ownSplit
        && !!roomPoly(room) && roomsOverlap(acceptedRings[i], roomPoly(room)!));
      if (clash) {
        abort('toast.room_overlap', { name: clash.name || '' });
        return;
      }
    }
    if ((sp.rooms || []).length + accepted.length > MAX_ROOMS) {
      abort('toast.physical_limit');
      return;
    }
    if (accepted.some((decision) => decision.candidate.split
        && !sp.rooms.some((room: RoomCfg) => room.id === decision.candidate.split!.roomId))) {
      abort('toast.contour_cannot_close');
      return;
    }

    const repairs = accepted
      .map((decision) => decision.candidate.repair)
      .filter((repair): repair is WallFaceRepairProposal => !!repair);
    if (repairs.length > 1 || (repairs[0] && !this._validateWallRepair(repairs[0], batch.activePath))) {
      abort('toast.wall_repair_changed');
      return;
    }
    if (!accepted.length) {
      if (!this._finalizeWallChainPartitions(batch.activePartitionIds)) return;
      forgetRoomBaseline(this.host);
      this.host._path = [];
      this.host._activeWallChainId = null;
      this.host._activeWallChainPartitionIds = [];
      this.host._wallChainSegmentCms = [];
      this.host._wallChainRedo = [];
      this.host._closingWallCm = null;
      this.host._wallFaceBatch = null;
      this.host._roomDialog = false;
      this.host._nameSel = '';
      this.host._areaSel = '';
      this.host.requestUpdate();
      this.host._showToast(this.host._t('toast.wall_chain_saved'), 'toast.wall_chain_saved');
      return;
    }
    const activePartitionIds = new Set(batch.activePartitionIds);
    const epsilon = this.host._gridPitch * 0.0002;
    const roomLineage = accepted.map((decision) => selectWallFaceLineage(
      decision.candidate.ring, model.partitions, activePartitionIds, epsilon, model.wall_segments,
    ));
    const sourceIntervals = wallIntervals(
      model.rooms, sp.walls, this.host._openCuts(),
      this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    );
    const before = this._geometrySnapshot();
    if (!before) {
      abort('toast.geometry_unsafe');
      return;
    }
    const abortMutation = (): void => {
      this._restoreGeometryStateLocal(before);
      abort('toast.geometry_unsafe');
    };
    const provenRings = this._wallFaceGraph(this._wallGraphSources(batch.activePath), epsilon)
      .faces.map(face => face.ring.map(point => [point[0] / NORM_W, point[1] / NORM_W]));
    if (repairs[0] && !this._applyWallRepair(repairs[0], batch)) {
      abort('toast.wall_repair_changed');
      return;
    }
    const hasSplit = accepted.some((decision) => !!decision.candidate.split);
    const splitWalls = hasSplit
      ? materializeWallIntervals(
          model.rooms, sp.walls, this.host._openCuts(),
          this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
        )
      : null;
    const wallsBeforeSplit = hasSplit && Array.isArray(sp.walls) ? sp.walls : null;
    for (const decision of accepted) {
      const split = decision.candidate.split;
      if (!split) continue;
      const main = sp.rooms.find((room: RoomCfg) => room.id === split.roomId);
      if (!main) {
        abortMutation();
        return;
      }
      main.poly = split.mainPoly.map((point) => [point[0] / NORM_W, point[1] / this.host._spaceH]);
      delete main.x; delete main.y; delete main.w; delete main.h;
    }

    const seed = Date.now().toString(36);
    const newRooms: Array<{ room: any; decision: WallFaceDecision }> = [];
    accepted.forEach((decision, index) => {
      const areaName = decision.area ? this.host.planHost.environment.registry.areas[decision.area]?.name : '';
      const room = {
        id: `r${seed}-${index}`,
        name: decision.name || areaName || this.host._t('room.default_name'),
        area: decision.area || null,
        poly: decision.candidate.ring.map((point) =>
          [point[0] / NORM_W, point[1] / this.host._spaceH]),
        ...(roomLineage[index].some(Boolean) ? { wall_ids: roomLineage[index] } : {}),
        ...(decision.settings ? { settings: JSON.parse(JSON.stringify(decision.settings)) } : {}),
      };
      sp.rooms.push(room);
      newRooms.push({ room, decision });
    });

    if (hasSplit) {
      const next = this.host._normalizeWalls(splitWalls, this.host._openCuts());
      if (next.length) sp.walls = next;
      else if (!wallsBeforeSplit?.length) delete sp.walls;
      else sp.walls = wallsBeforeSplit;
    }
    if (newRooms.length) {
      // Make the new model visible to the canonical wall helpers before they
      // key intervals. This is still inside the one history/save transaction.
      this.host._cfgEpoch++;
      const openCuts = this.host._openCuts();
      const updatedModel = this._structuralDraftModel();
      if (!updatedModel) {
        abortMutation();
        return;
      }
      let walls = sp.walls;
      for (const { room, decision } of newRooms) {
        const ring = decision.candidate.ring;
        const fallback = this._wallSourceCmAt(
          ring[0], batch.activePath, batch.activeCms,
        );
        walls = applyWallThicknessToNewRoom(
          walls, updatedModel.rooms, room.id, fallback,
          this.host._wallKeyPitch, openCuts, NORM_W,
        );
        for (const interval of wallIntervals(
          updatedModel.rooms, walls, openCuts,
          this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
        )) {
          if (interval.roomId !== room.id) continue;
          const covers = (a: readonly number[], b: readonly number[]) => (
            distToSegment(interval.a, [...a, ...b]) <= epsilon
            && distToSegment(interval.b, [...a, ...b]) <= epsilon
          );
          // Existing room profiles win, including explicit 0 cm. Newly
          // promoted shared cuts inherit their own carrier, not ring[0]'s cm.
          const original = sourceIntervals.find(source => covers(source.a, source.b));
          const carrier = model.partitions.find(source => covers(source.a, source.b));
          if (!original && !carrier && interval.kind !== 'outer') continue;
          const midpoint = [
            (interval.a[0] + interval.b[0]) / 2,
            (interval.a[1] + interval.b[1]) / 2,
          ];
          walls = setWallThickness(
            walls, interval.a, interval.b,
            original?.cm ?? carrier?.cm
              ?? this._wallSourceCmAt(midpoint, batch.activePath, batch.activeCms),
            this.host._wallKeyPitch, NORM_W,
          );
        }
      }
      const normalized = this.host._normalizeWalls(walls, openCuts);
      if (normalized.length) sp.walls = normalized;
      else delete sp.walls;

      // Every accepted click already wrote an ordinary partition. Once the
      // chain creates room faces, consume the coincident carriers into the
      // canonical room-wall representation in this same transaction.
      this.host._cfgEpoch++;
      const reconciledModel = this._structuralDraftModel();
      if (!reconciledModel) {
        abortMutation();
        return;
      }
      const reconciled = reconcileCoincidentPartitions(
        sp, reconciledModel, sp.walls, openCuts,
        {
          pitch: this.host._wallKeyPitch,
          unitsPerCm: RENDER_UNITS_PER_CM,
          coordScale: NORM_W,
          allowCoincidentPartitions: true, // #478 room acceptance consumes its wall carriers.
          preservePartialOpeningHosts: true,
          partitionIds: selectWallFacePromotionIds(acceptedRings, model.partitions, epsilon),
        },
      );
      if (reconciled.walls.length) sp.walls = reconciled.walls;
      else delete sp.walls;
      if (reconciled.partitions.length) sp.partitions = reconciled.partitions;
      else delete sp.partitions;
      if (reconciled.openings.length) sp.openings = reconciled.openings;
      else delete sp.openings;
      const remainingPartitionIds = new Set(reconciled.partitions.map((partition) => partition.id));
      for (const { room } of newRooms) {
        if (room.wall_ids) room.wall_ids = settleWallFaceLineage(room.wall_ids, remainingPartitionIds);
      }
    }

    // Reuse only vertices independently proved from the frozen source graph.
    // A rounded topology key or arbitrary dialog point cannot grant debt.
    const inheritedPoints = wallFaceProvenPoints(newRooms.map(({ room }) => room.poly), provenRings);
    if (!this._commitPhysicalGeometry(this.host._t('history.wall_face_batch'), before, inheritedPoints, true,
      { kind: 'faces', rooms: [...newRooms.map(({ room }) => room.id),
        ...accepted.flatMap(decision => decision.candidate.split ? [decision.candidate.split.roomId] : [])],
        consumedPartitionIds: [...selectWallFacePromotionIds(acceptedRings, model.partitions, epsilon)],
        sourceEdges: before.plan_graph?.edges.map(edge => ({ kind: edge.kind, id: edge.id })) })) {
      this._dismissWallFaceBatch();
      return;
    }
    this.host._path = [];
    this.host._activeWallChainId = null;
    this.host._activeWallChainPartitionIds = [];
    this.host._wallChainSegmentCms = [];
    this.host._wallChainRedo = [];
    this.host._closingWallCm = null;
    this.host._wallFaceBatch = null;
    this.host._roomDialog = false;
    this.host._nameSel = '';
    this.host._areaSel = '';
    this.host._regSignature = '';
    forgetRoomBaseline(this.host);
    this.host._maybeRebuildDevices(newRooms.map(({ room }) => ({
      space: this.host._space, roomId: room.id, area: room.area,
    })));
    // Match the ordinary room-save contract: newly area-bound devices are
    // auto-added and their initial positions are pinned immediately, while a
    // clean split leaves the surviving parent's existing layout untouched.
    const boundAreas = new Set(accepted
      .map((decision) => decision.area)
      .filter((area): area is string => !!area));
    if (boundAreas.size) {
      const next = { ...this.host._layout };
      for (const device of this.host._devices) {
        if (!boundAreas.has(device.area || '') || device.space !== this.host._space) continue;
        if (this.host._layout[device.id]) continue;
        const position = this.host._defPos[device.id];
        if (!position) continue;
        next[device.id] = {
          s: this.host._space, x: position.x / NORM_W, y: position.y / NORM_W,
        };
        this.host._dirtyPos.add(device.id);
      }
      this.host._layout = next;
      this.host._persistLayout();
    }
    this.host._showToast(this.host._t(accepted.length ? 'toast.wall_rooms_saved' : 'toast.wall_chain_saved', {
      n: accepted.length,
    }), accepted.length ? 'toast.wall_rooms_saved' : 'toast.wall_chain_saved');
  }

/** A refused creation cannot leave a valid-looking form with no draft (#874). */
private _dismissWallFaceBatch(): void {
    this._clearGeometryGesture();
    this.host._roomDialog = false;
    this.host._nameSel = '';
    this.host._areaSel = '';
    this.host.requestUpdate();
  }

public _commitRoom(): void {
    const sp = this.host._curSpaceCfg;
    const space = this.host._spaceModel();
    if (!sp || !space) return;
    const before = this._geometrySnapshot();
    if (!before) return;
    const session = {
      path: this.host._path, chain: this.host._activeWallChainId,
      ids: this.host._activeWallChainPartitionIds, cms: this.host._wallChainSegmentCms,
      redo: this.host._wallChainRedo, closing: this.host._closingWallCm,
      split: this.host._pendingSplit, selection: this.host._splitSel,
    };
    const abortMutation = (): void => {
      this._restoreGeometryStateLocal(before);
      this.host._showToast(this.host._t('toast.geometry_unsafe'), 'toast.geometry_unsafe');
    };
    const H = this.host._spaceH;
    const wasSplit = !!this.host._pendingSplit;
    // Split changes the two source-wall edges into shorter children. Preserve
    // the effective old profile while the original outline still proves the
    // full extent of legacy midpoint-only wall keys; after the mutation that
    // information is irrecoverable and one child would normalise to 0 cm.
    const splitWalls = wasSplit
      ? materializeWallIntervals(
          space.rooms, sp.walls, this.host._openCuts(),
          this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
        )
      : null;
    const wallsBeforeSplit = wasSplit && Array.isArray(sp.walls) ? sp.walls : null;
    let verts: number[][];
    if (this.host._pendingSplit) {
      // apply the cut now: the bigger part keeps the original room, this dialog names the rest
      const main = sp.rooms.find((r: any) => r.id === this.host._pendingSplit!.roomId);
      if (!main) {
        forgetRoomBaseline(this.host);
        this.host._showToast(this.host._t('toast.geometry_unsafe'), 'toast.geometry_unsafe');
        this.host._pendingSplit = null;
        this.host._splitSel = null;
        this.host._roomDialog = false;
        return;
      }
      main.poly = this.host._pendingSplit.mainPoly.map((p) => [p[0] / NORM_W, p[1] / H]);
      delete main.x; delete main.y; delete main.w; delete main.h;
      verts = this.host._pendingSplit.newPoly;
    } else {
      if (!this.host._contourClosed) return;
      verts = this.host._path.slice(0, -1); // without the duplicated closing vertex
    }
    const areaName = this.host._areaSel ? this.host.planHost.environment.registry.areas[this.host._areaSel]?.name : '';
    const newRoom: any = {
      id: 'r' + Date.now().toString(36),
      name: this.host._nameSel || areaName || this.host._t('room.default_name'),
      area: this.host._areaSel || null,
      poly: verts.map((p) => [p[0] / NORM_W, p[1] / H]),
      ...(this._roomSettingsFromDialog() ? { settings: this._roomSettingsFromDialog() } : {}),
    };
    sp.rooms.push(newRoom);
    // A Split rewrites the parent outline and adds a child, so a span that used
    // to sit between the parent and a neighbour may now belong to the child.
    // Geometry first, then spans and the derived open_to — otherwise border
    // trimming reads the new geometry while glow reads the old connectivity
    // (AUD-159B6-02).
    if (wasSplit) {
      const next = this.host._normalizeWalls(splitWalls, this.host._openCuts());
      if (next.length) sp.walls = next;
      else if (!wallsBeforeSplit?.length) delete sp.walls;
      else sp.walls = wallsBeforeSplit;
    }
    // Draw-session wall thickness: apply to new edges only; keep neighbour cm
    // on shared stretches. Split naming does not use the Draw field.
    if (!wasSplit) {
      const edgeCms = chainSegmentCms(
        verts.length,
        [...this.host._wallChainSegmentCms, this.host._closingWallCm ?? undefined],
        this.host._drawWallCm, DRAW_WALL_DEFAULT_CM,
      );
      const cm = edgeCms[0];
      if (cm != null) {
        this.host._cfgEpoch++; // the new room must be in the model before keying
        const openCuts = this.host._openCuts();
        const updatedSpace = this._structuralDraftModel();
        if (!updatedSpace) {
          abortMutation();
          return;
        }
        let next = applyWallThicknessToNewRoom(
          sp.walls, updatedSpace.rooms, newRoom.id, cm,
          this.host._wallKeyPitch, openCuts, NORM_W,
        );
        // The room may have been drawn while the toolbar thickness changed.
        // Shared stretches keep the already-existing physical wall; every
        // outer atomic stretch receives the value of its source draft edge.
        for (const iv of wallIntervals(
          updatedSpace.rooms, next, openCuts,
          this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
        )) {
          if (iv.roomId !== newRoom.id || iv.kind !== 'outer') continue;
          const mid = [(iv.a[0] + iv.b[0]) / 2, (iv.a[1] + iv.b[1]) / 2];
          const source = verts.findIndex((a, i) => {
            const b = verts[(i + 1) % verts.length];
            return distToSegment(mid, [a[0], a[1], b[0], b[1]]) <= this.host._gridPitch * 0.02;
          });
          if (source >= 0) next = setWallThickness(
            next, iv.a, iv.b, edgeCms[source],
            this.host._wallKeyPitch, NORM_W,
          );
        }
        next = this.host._normalizeWalls(next, openCuts);
        if (next.length) sp.walls = next;
        else delete sp.walls;

        const reconciledModel = this._structuralDraftModel();
        if (!reconciledModel) {
          abortMutation();
          return;
        }
        const reconciled = reconcileCoincidentPartitions(
          sp, reconciledModel, sp.walls, openCuts,
          {
            pitch: this.host._wallKeyPitch,
            unitsPerCm: RENDER_UNITS_PER_CM,
            coordScale: NORM_W,
            allowCoincidentPartitions: true,
          },
        );
        if (reconciled.walls.length) sp.walls = reconciled.walls;
        else delete sp.walls;
        if (reconciled.partitions.length) sp.partitions = reconciled.partitions;
        else delete sp.partitions;
        if (reconciled.openings.length) sp.openings = reconciled.openings;
        else delete sp.openings;
      }
    }
    const committed = this._commitPhysicalGeometry(
      this.host._t(wasSplit ? 'history.split_room' : 'history.add_room'), before,
      [], true, { kind: 'faces', rooms: [newRoom.id, ...(session.split ? [session.split.roomId] : [])],
        consumedPartitionIds: [...session.ids],
        sourceEdges: before.plan_graph?.edges.map(edge => ({ kind: edge.kind, id: edge.id })) },
    );
    if (!committed) {
      // Local preflight rolled back geometry, not the user's naming draft.
      this.host._path = session.path;
      this.host._activeWallChainId = session.chain;
      this.host._activeWallChainPartitionIds = session.ids;
      this.host._wallChainSegmentCms = session.cms;
      this.host._wallChainRedo = session.redo;
      this.host._closingWallCm = session.closing;
      this.host._pendingSplit = session.split;
      this.host._splitSel = session.selection;
      this.host.requestUpdate();
      return;
    }
    forgetRoomBaseline(this.host);
    this.host._path = [];
    this.host._activeWallChainId = null;
    this.host._activeWallChainPartitionIds = [];
    this.host._wallChainSegmentCms = [];
    this.host._wallChainRedo = [];
    this.host._closingWallCm = null;
    this.host._pendingSplit = null;
    this.host._splitSel = null;
    const boundArea = this.host._areaSel;
    this.host._areaSel = '';
    this.host._nameSel = '';
    this.host._roomDialog = false;
    this.host._regSignature = '';
    this.host._maybeRebuildDevices([{
      space: this.host._space, roomId: newRoom.id, area: newRoom.area,
    }]);
    // auto-add the area's device icons + PIN their positions in the layout,
    // so that icons do not get reshuffled when the order in the HA registry changes.
    let added = 0;
    if (boundArea) {
      const H2 = NORM_W;
      const next = { ...this.host._layout };
      for (const d of this.host._devices) {
        if (d.area !== boundArea || d.space !== this.host._space) continue;
        added++;
        if (this.host._layout[d.id]) continue; // placed manually — leave it alone
        const dp = this.host._defPos[d.id];
        if (!dp) continue;
        next[d.id] = { s: this.host._space, x: dp.x / NORM_W, y: dp.y / H2 };
        this.host._dirtyPos.add(d.id);
      }
      this.host._layout = next;
      this.host._persistLayout();
    }
    const roomsN = this.host._model.find((s) => s.id === this.host._space)?.rooms.length || 0;
    this.host._showToast(
      boundArea
        ? this.host._t('toast.room_saved', { n: roomsN, added })
        : this.host._t('toast.room_saved_no_area', { n: roomsN }),
    (boundArea) ? ('toast.room_saved') : ('toast.room_saved_no_area'));
  }

public _cancelPath(): void {
    this.chainExit.invalidate();
    forgetRoomBaseline(this.host);
    this.host._wallRepairDiagnostic = null;
    this.host._path = [];
    this.host._activeWallChainId = null;
    this.host._activeWallChainPartitionIds = [];
    this.host._wallChainSegmentCms = [];
    this.host._wallChainRedo = [];
    this.host._closingWallCm = null;
    this._clearPlanSnapHover();
    this.host._roomDialog = false;
    this.host._pendingSplit = null;
    this.host._wallFaceBatch = null;
    this.host._splitSel = null;
    this.host._mergeSel = null;
    this.host._mergeDialog = null;
    this.host._physicalSel = null;
    this.physicalGesture.reset();
    this._clearOpeningPlacement(true);
  }

public _roomDialogCancel(): void {
    forgetRoomBaseline(this.host);
    this.host._roomDialog = false;
    if (this.host._roomEditId) {
      this.host._roomEditId = null;
      this.host._nameSel = '';
      this.host._areaSel = '';
      return;
    }
    if (this.host._wallFaceBatch) {
      const batch = this.host._wallFaceBatch;
      this.host._wallFaceBatch = null;
      this.host._path = batch.activePath.map((point) => [...point]);
      this.host._wallChainSegmentCms = [...batch.activeCms];
      this.host._activeWallChainPartitionIds = [...batch.activePartitionIds];
      this.host._activeWallChainId ||= `chain-${Date.now().toString(36)}`;
      this.host._nameSel = '';
      this.host._areaSel = '';
      this.host.requestUpdate();
      return;
    }
    if (this.host._pendingSplit) {
      // nothing was applied yet — drop the cut entirely, the room stays whole
      this.host._pendingSplit = null;
      this.host._splitSel = null;
      return;
    }
    this.host._undoPoint();
  }

public _openDeviceInbox(): void {
    if (!hasMarkers(this.host.planHost.capabilities)) return;
    this.host._deviceInboxReturn = null;
    this.host._deviceInbox = this.host._deviceInbox || {
      tab: 'on_plan', search: '', showEntities: false, onlyNew: false, limit: 100,
    };
  }

public _closeMarkerDialog(): void {
    this.externalScreens.close();
    this.markerAlerts.close();
    if (this._radarSetup.isDirty()) { void this._closeMarkerDialogGuarded(); return; }
    this._radarSetup.reset();
    forgetMarkerBaseline(this.host);
    finishMarkerDialogClose(this.host);
  }
public _requestMarkerDialogClose(): Promise<boolean> { return requestMarkerClose(this); }
public _requestRoomDialogClose(): Promise<boolean> { return requestRoomClose(this); }
/** Retire editor-owned dialogs only after their navigation decision. */
public _retireRouteDialogs(): void {
    const host = this.host;
    this.invalidateEditorNavigation();
    host._vacCalConfirm = null;
    host._decorEraseConfirm = null;
    host._rulesDialog = null;
    host._alignDialog = null;
    this.backupTransfer.dispose();
    host._backupImportIntent.cancel(false);
    host._backupImportDialog = null;
    host._backupExportDialog = null;
    if (host._supportDialog?.preview?.token) {
      void this._discardSupportPreview(host._supportDialog.preview.token);
    }
    host._supportDialog = null;
    host._settingsDialog = null;
    host._deviceInbox = null;
    host._deviceInboxReturn = null;
    host._markerDialog = null;
    host._openingDialog = null;
    host._physicalDialog = null;
    host._wallDialog = null;
    host._backdropDialog = null;
    host._decorShapeDialog = null;
    host._decorTextDialog = null;
    host._mergeDialog = null;
    host._roomDialog = false;
}

public _guardDraftNavigation(navigate: () => void, keep?: () => void): boolean { return guardDraftNavigation(this, navigate, keep); }
private async _closeMarkerDialogGuarded(): Promise<void> {
    const session = dialogSession(this.host, 'marker');
    if (!await this._radarSetup.discardIfAllowed()) {
      if (!this.host.isConnected || dialogSession(this.host, 'marker') !== session) return;
      await this.host.updateComplete;
      if (!this.host.isConnected || dialogSession(this.host, 'marker') !== session) return;
      this.host.renderRoot
        .querySelector<HpDialog>('#marker-dialog')?.rejectClose();
      return;
    }
    if (!this.host.isConnected || dialogSession(this.host, 'marker') !== session) return;
    this._closeMarkerDialog();
  }

public _deviceInboxCandidates(showEntities: boolean) {
    return bindingCandidates({
      hass: this.host._planHass,
      devices: this.host._devices,
      markers: this.host._markers,
      showEntities,
      labels: {
        device: this.host._t('marker.sub_device'),
        z2mGroup: this.host._t('marker.sub_z2m_group'),
        group: this.host._t('marker.sub_group'),
        helper: this.host._t('marker.sub_helper'),
        entity: this.host._t('marker.sub_entity'),
      },
    });
  }

public _deviceInboxRows(): DeviceInboxRow[] {
    const dialog = this.host._deviceInbox || this.host._deviceInboxReturn;
    const showEntities = !!dialog?.showEntities;
    const key = [
      this.host._haRegistry.revision, this.host._cfgRev, this.host._cfgEpoch, this.host._regSignature,
      this.host._newSyncKey, showEntities ? 1 : 0, this.host._showAll ? 1 : 0,
      langOf(this.host._presentation, this.host._config?.language),
    ].join('|');
    if (this.host._deviceInboxMemo?.key === key) return this.host._deviceInboxMemo.rows;
    const candidates = this._deviceInboxCandidates(showEntities);
    const bindings = new Set<string>(candidates.map((item) => item.value));
    for (const marker of this.host._markers) if (marker.binding && marker.binding !== 'virtual') bindings.add(marker.binding);
    for (const device of this.host._devices) {
      if (device.bindingKind && device.bindingKind !== 'virtual' && device.bindingRef) {
        bindings.add(`${device.bindingKind}:${device.bindingRef}`);
      }
    }
    const statuses = new Map<string, HaBindingStatus>();
    for (const binding of bindings) statuses.set(binding, this.host._bindingStatus(binding));

    const areaMap = this.host._areaToSpace;
    const areaNames: Record<string, string> = {};
    for (const [id, area] of Object.entries<any>(this.host.planHost.environment.registry.areas || {})) {
      areaNames[id] = areaMap[id]?.room?.name || area?.name || id;
    }
    // A room may keep a valid HA area reference even when the current user has
    // only a limited area-registry snapshot.  Its plan-visible name is still
    // authoritative for the catalog and search.
    for (const [id, target] of Object.entries(areaMap)) {
      areaNames[id] = target.room.name || areaNames[id] || id;
    }
    const spaceNames = Object.fromEntries(this.host._model.map((space) => [space.id, space.title]));
    const spaceByArea = Object.fromEntries(
      Object.entries(areaMap).map(([area, value]) => [area, value.space]),
    );
    const integrationByBinding: Record<string, string> = {};
    const devicePlatforms = new Map<string, Set<string>>();
    for (const [entityId, entity] of Object.entries<any>(this.host._fullRegistryHass.entities || {})) {
      const platform = String(entity?.platform || '').trim();
      if (platform) integrationByBinding[`entity:${entityId}`] = platform;
      if (platform && entity?.device_id) {
        const set = devicePlatforms.get(entity.device_id) || new Set<string>();
        set.add(platform);
        devicePlatforms.set(entity.device_id, set);
      }
    }
    for (const [deviceId, platforms] of devicePlatforms) {
      integrationByBinding[`device:${deviceId}`] = [...platforms].sort().join(', ');
    }
    const reasonByBinding: Record<string, DeviceInboxReason> = {};
    for (const [deviceId, device] of Object.entries<any>(this.host._fullRegistryHass.devices || {})) {
      const binding = `device:${deviceId}`;
      const platforms = devicePlatforms.get(deviceId) || new Set<string>();
      const identifierDomain = Array.isArray(device?.identifiers?.[0])
        ? String(device.identifiers[0][0] || '') : '';
      // #44 r1-M2: a device without a single platform-bearing entity still has
      // an integration name — its identifier domain. Without this fallback the
      // reason text would render the raw {integration} placeholder.
      if (identifierDomain && !integrationByBinding[binding]) {
        integrationByBinding[binding] = identifierDomain;
      }
      const excluded = [identifierDomain, ...platforms].some((domain) => this.host._excluded.has(domain));
      if (device?.entry_type === 'service') reasonByBinding[binding] = 'service_entry';
      else if (excluded) reasonByBinding[binding] = 'excluded_integration';
      else if (device?.model === 'Group') reasonByBinding[binding] = 'grouped_light';
      else if (/scene/i.test(device?.model || '')) reasonByBinding[binding] = 'excluded_domain';
      else if (/bridge/i.test(`${device?.model || ''}${device?.name || ''}`)
          || (identifierDomain === 'myheat' && device?.via_device_id)) {
        reasonByBinding[binding] = 'represented_by_parent';
      }
    }
    const c = this.host.planHost.capabilities;
    const rows = buildDeviceInbox({
      devices: this.host._devices,
      markers: this.host._markers,
      candidates,
      statuses,
      newDeviceIds: this.host._newIds,
      showHiddenOnPlan: this.host._showAll,
      areaNames, spaceNames, spaceByArea, spaces: this.host._model, integrationByBinding, reasonByBinding,
    }).filter(row => row.kind === 'virtual' ? c.virtualDevices : c.devices);
    this.host._deviceInboxMemo = { key, rows };
    return rows;
  }

public _deviceForInboxRow(row: DeviceInboxRow): DevItem | null {
    const runtime = row.deviceId ? this.host._devices.find((item) => item.id === row.deviceId) : null;
    if (runtime) return runtime;
    const marker = row.markerId ? this.host._markers.find((item) => item.id === row.markerId) : null;
    if (!marker || marker.removed) return null;
    return {
      id: marker.id,
      name: row.name,
      model: row.model,
      area: row.areaId,
      space: row.spaceId || this.host._space,
      hidden: marker.hidden === true || row.status.kind === 'ha_disabled',
      userHidden: marker.hidden === true,
      bindingStatus: row.status,
      icon: row.icon,
      entities: row.status.kind === 'active' ? row.status.enabledEntityIds : [],
      allEntities: row.status.allEntityIds,
      primary: row.status.kind === 'active' ? row.status.enabledEntityIds[0] : undefined,
      marker,
      bindingKind: row.kind,
      bindingRef: row.kind === 'virtual' ? undefined : row.binding.slice(row.binding.indexOf(':') + 1),
      virtual: row.kind === 'virtual',
      pdfs: marker.pdfs || [],
    };
  }

public _openInboxMarker(row: DeviceInboxRow, add = false): void {
    const snapshot = this.host._deviceInbox;
    if (!snapshot) return;
    this.host._deviceInboxReturn = { ...snapshot, anchor: row.key };
    this.host._deviceInbox = null;
    if (!add) {
      const device = this._deviceForInboxRow(row);
      if (device) this._openMarkerDialog(device);
      else this._closeMarkerDialog();
      return;
    }
    this._openMarkerDialog();
    if (!this.host._markerDialog) {
      this._closeMarkerDialog();
      return;
    }
    this.host._markerDialog = {
      ...this.host._markerDialog,
      bindingMode: 'ha', binding: row.binding, bindingOpen: false,
      showEntities: row.kind === 'entity', name: '',
    };
    rememberMarkerBaseline(this.host, this.host._markerDialog);
  }

public async _setInboxHidden(row: DeviceInboxRow, hidden: boolean): Promise<void> {
    if (row.status.kind !== 'active') return;
    await writeInboxVisibility(this.host, this._inboxBatchDeps(), [row], hidden, false);
  }
public async _runViewDeviceMenuAction(device: DevItem, command: 'visibility' | 'delete', hidden: boolean, current: () => boolean): Promise<void> {
    if (!current() || this.host._mode !== 'view' || !this.host._canEdit || this.host._kiosk) return;
    if (command === 'delete') {
      const { deletePlanDevice } = await import('./marker-deletion');
      if (current()) await deletePlanDevice(this, device.id,
        device.marker?.binding ?? (device.bindingKind === 'virtual' ? 'virtual' : `${device.bindingKind}:${device.bindingRef}`), current);
      return;
    }
    const row = this._deviceInboxRows().find(item => item.deviceId === device.id || item.markerId === device.id);
    if (!row || !(hidden ? row.canShow : row.canHide) || !current()) return;
    const deps = this._inboxBatchDeps();
    await writeInboxVisibility(this.host, { ...deps, saveConfigNow: () => this._saveConfigNow(null, current) }, [row], !hidden, false, true);
  }
private _inboxBatchDeps(): InboxBatchDeps {
    return {
      rows: () => this._deviceInboxRows(), saveConfigNow: () => this._saveConfigNow(),
      deleteSelection: async () => {
        const showToast = captureToast(this.host);
        const owner = this.host._deviceInbox;
        const claim = this.host._configWriteContext.claim();
        try {
          const { deleteInboxSelection } = await import('./marker-deletion');
          if (!this.host.isConnected || this.host._deviceInbox !== owner
              || !this.host._configWriteContext.current(claim, this.host.planHost)) return;
          await deleteInboxSelection(this, () => {
        const dialog = this.host._deviceInbox;
        if (!dialog) return [];
        return inboxBatchView(dialog, filterDeviceInbox(this._deviceInboxRows(), dialog.tab,
          dialog.search, dialog.tab === 'on_plan' && dialog.onlyNew, dialog.spaceFilter)).chosen;
      }, this.host._deviceInbox?.spaceFilter === INBOX_NO_SPACE ? inboxT(this.host, 'device_inbox.no_space')
        : this.host._model.find((space) => `space:${space.id}` === this.host._deviceInbox?.spaceFilter)?.title
          || inboxT(this.host, 'device_inbox.all_spaces'));
        } catch (error) {
          if (this.host._deviceInbox === owner && this.host._configWriteContext.current(claim, this.host.planHost))
            showToast(this.host._t('toast.error', { err: this.host._errText(error) }), 'toast.error');
        }
      },
    };
  }

public _findInboxDevice(row: DeviceInboxRow): void {
    if (!row.canFind) return;
    const device = this._deviceForInboxRow(row);
    if (!device) return;
    this.host._deviceInbox = null;
    if (device.space && device.space !== this.host._space) {
      if (!this.host._commitSpace(device.space)) return;
      this.host._restoreZoom();
    }
    const focus = () => {
      const current = this.host._devices.find((item) => item.id === device.id) || device;
      const point = this.host._pos(current);
      this.host._applyView(this.host._zoom, point.x, point.y);
      this.host._selId = current.id;
      this.host.requestUpdate();
      window.setTimeout(() => {
        if (this.host._selId === current.id) {
          this.host._selId = null;
          this.host.requestUpdate();
        }
      }, 1500);
    };
    requestAnimationFrame(() => requestAnimationFrame(focus));
  }

public _deviceInboxTabKey = (event: KeyboardEvent): void => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const dialog = this.host._deviceInbox;
    if (!dialog) return;
    const tabs: DeviceInboxCategory[] = ['on_plan', 'available', 'hidden', 'readd'];
    const offset = event.key === 'ArrowRight' ? 1 : -1;
    const index = (tabs.indexOf(dialog.tab) + offset + tabs.length) % tabs.length;
    this.host._deviceInbox = { ...dialog, tab: tabs[index], limit: 100, onlyNew: false, selected: [] };
    event.preventDefault();
  };

public _openMarkerDialog(d?: DevItem, currentTarget?: () => DevItem | null): void {
    const c = this.host.planHost.capabilities;
    if (d ? (d.marker?.binding === 'virtual' || d.bindingKind === 'virtual' ? !c.virtualDevices : !c.devices) : !hasMarkers(c)) return;
    if (currentTarget) { const current = currentTarget(); if (!current) return; d = current; }
    if (!deviceEditorAllowed(this.host._canEdit, this.host._kiosk)) return;
    if (!this.properties.beforeIntent(() => {
      const current = currentTarget ? currentTarget() : d ? this.host._devices.find(item => item.id === d.id) : undefined;
      if (!d || current) this._openMarkerDialog(current || undefined, currentTarget);
    }, true)) return;
    if (d && !this.properties.selectDevice(d)) return;
    // A global-camera snapshot belongs to one explicit expansion only; never
    // carry it across device-dialog sessions.
    this.host._vacAllCamerasFor = null;
    this.host._vacAllCameraCache = null;
    if (d) this.host._ackNewDevice(d.id);
    if (!this.host._norm) {
      this.host._showToast(this.host._t('toast.marker_needs_server'), 'toast.marker_needs_server');
      return;
    }
    if (d) {
      const marker = d.marker;
      const hasIsLight = Object.prototype.hasOwnProperty.call(marker || {}, 'is_light');
      const hasLightEntity = Object.prototype.hasOwnProperty.call(marker || {}, 'light_entity');
      const hasGlowColor = Object.prototype.hasOwnProperty.call(marker || {}, 'glow_color');
      const hasValueBadge = Object.prototype.hasOwnProperty.call(marker || {}, 'value_badge');
      const hasValueSource = Object.prototype.hasOwnProperty.call(marker || {}, 'value_source');
      const hasTapAction = Object.prototype.hasOwnProperty.call(marker || {}, 'tap_action');
      const hasToggleEntity = Object.prototype.hasOwnProperty.call(marker || {}, 'toggle_entity');
      const glowOverride = normalizeGlowColorOverride(marker?.glow_color);
      const currentBadge = this.host._devicePresentation(d, true).valueBadge;
      const badgeCandidates = valueBadgeCandidates(this.host._planHass, d, this.host._devices);
      const recommendedBadge = recommendedValueBadgeSource(this.host._planHass, d, badgeCandidates);
      const radarRecognition = recognizeRadar(d, this.host._fullRegistryHass);
      const radarSpace = this.host._spaceModelById(d.space) || this.host._spaceModel();
      const markerPoint = this.host._pos(d);
      const radar = radarSpace
        ? radarDraft(d, radarSpace, [markerPoint.x, markerPoint.y], this.host._fullRegistryHass)
        : null;
      this.host._markerDialog = {
        devId: d.id,
        name: d.name,
        binding: d.bindingKind === 'virtual' ? 'virtual' : d.bindingKind + ':' + d.bindingRef,
        bindingMode: d.bindingKind === 'virtual' ? 'virtual' : 'ha',
        bindingOpen: false,
        // a marker bound to an ENTITY of a device only shows up with the box on
        showEntities: d.bindingKind === 'entity' && !!this.host._fullRegistryHass.entities[d.bindingRef || '']?.device_id,
        bindingFilter: '',
        icon: d.marker?.icon || '',
        // Resolve from the binding/rules, independently of a persisted custom icon.
        autoIcon: this.host._autoIconForBinding(d.bindingKind === 'virtual' ? 'virtual' : d.bindingKind + ':' + d.bindingRef),
        display: normalizeDeviceDisplay(d.marker?.display),
        rippleColor: safeStoredColor(d.marker?.ripple_color, ''),
        originalHeightCm: d.marker?.height_cm,
        rippleSize: Number(d.marker?.ripple_size) > 0 ? Number(d.marker!.ripple_size) : 1.5,
        size: Number(d.marker?.size) > 0 ? Number(d.marker!.size) : 1,
        angle: Number(d.marker?.angle) || 0,
        tapAction: projectedTapAction(d.marker?.tap_action, toggleDefaultDomain(d)),
        tapActionTouched: false,
        originalHasTapAction: hasTapAction,
        originalTapAction: d.marker?.tap_action,
        tapHintAnnouncement: '',
        toggleEntity: marker?.toggle_entity || '',
        toggleEntityTouched: false,
        originalHasToggleEntity: hasToggleEntity,
        originalToggleEntity: marker?.toggle_entity,
        tapTarget: d.marker?.tap_target || '',
        tapConfirm: d.marker?.tap_confirm === true,
        runFilter: '',
        // Keep unknown, temporarily inactive and duplicate external targets
        // byte-for-byte across Open → Save. Runtime uses the filtered
        // effective projection; a legacy self-reference is not a light source.
        controls: persistedExternalControls(d.marker?.binding, d.marker?.controls, d.entities),
        controlsFilter: '',
        lightRole: marker?.is_light === true ? 'always' : marker?.is_light === false ? 'never' : 'auto',
        lightRoleTouched: false,
        originalHasIsLight: hasIsLight,
        originalIsLight: marker?.is_light,
        lightEntity: marker?.light_entity || '',
        lightEntityTouched: false,
        originalHasLightEntity: hasLightEntity,
        originalLightEntity: marker?.light_entity,
        glowMode: glowOverride?.bri != null ? 'fixed' : glowOverride ? 'color' : 'auto',
        glowColor: glowOverride?.c || this.host._fillColors.glow_light.c,
        glowBrightness: Math.max(1, Math.round((glowOverride?.bri ?? 1) * 100)),
        glowColorDrafted: !!glowOverride,
        glowBrightnessDrafted: glowOverride?.bri != null,
        glowTouched: false,
        originalHasGlowColor: hasGlowColor && (!!glowOverride || marker?.glow_color === null),
        originalGlowColor: glowOverride || (marker?.glow_color === null ? null : undefined),
        valueBadgeEnabled: hasValueBadge ? marker?.value_badge?.enabled === true : !!currentBadge,
        valueBadgeSource: marker?.value_badge?.source || currentBadge?.source || recommendedBadge,
        valueBadgePosition: marker?.value_badge?.position || currentBadge?.position || 'right',
        valueBadgeTouched: false,
        originalHasValueBadge: hasValueBadge,
        originalValueBadge: marker?.value_badge,
        valueSource: marker?.value_source || null,
        stateSource: marker?.state_source, stateSourceTouched: false,
        moreInfoEntity: marker?.more_info_entity, moreInfoTouched: false,
        alertSources: marker?.alert_sources === undefined ? undefined : JSON.parse(JSON.stringify(marker.alert_sources)),
        valueSourceTouched: false,
        originalHasValueSource: hasValueSource,
        originalValueSource: marker?.value_source,
        useClimateTemp: d.marker?.use_climate_temp === true,
        hideBattery: d.marker?.hide_battery === true,
        hideSignal: d.marker?.hide_signal === true,
        glowRadius: Number(d.marker?.glow_radius_cm) > 0
          ? String(this.host._imperial
              ? Math.round((Number(d.marker!.glow_radius_cm) / 30.48) * 100) / 100
              : Math.round(Number(d.marker!.glow_radius_cm)) / 100)
          : '',
        model: d.model || '',
        link: d.link || '',
        description: d.description || '',
        pdfs: [...(d.pdfs || [])],
        room: d.marker?.room_id
          ? d.space + '#@' + d.marker.room_id
          : d.space && d.area ? d.space + '#' + d.area : '',
        roomTouched: false,
        radar,
        radarEligible: radarRecognition.eligible,
        radarTouched: false,
        radarRemove: false,
        hideFromPlan: d.marker?.hidden === true,
        busy: false,
      };
    } else {
      this.host._markerDialog = {
        name: '', binding: c.virtualDevices ? 'virtual' : '', bindingMode: c.virtualDevices ? 'virtual' : 'ha', bindingOpen: false,
        showEntities: false, bindingFilter: '', icon: '', autoIcon: this.host._autoIconForBinding('virtual'),
        display: 'badge', rippleColor: '', rippleSize: 1.5, size: 1, angle: 0,
        tapAction: 'info', tapActionTouched: false,
        originalHasTapAction: false, originalTapAction: undefined, tapHintAnnouncement: '',
        toggleEntity: '', toggleEntityTouched: false,
        originalHasToggleEntity: false, originalToggleEntity: undefined,
        tapTarget: '', tapConfirm: false, runFilter: '',
        controls: [], controlsFilter: '',
        lightRole: 'auto', lightRoleTouched: false,
        originalHasIsLight: false, originalIsLight: undefined,
        lightEntity: '', lightEntityTouched: false,
        originalHasLightEntity: false, originalLightEntity: undefined,
        glowMode: 'auto', glowColor: this.host._fillColors.glow_light.c, glowBrightness: 100,
        glowColorDrafted: false, glowBrightnessDrafted: false, glowTouched: false,
        originalHasGlowColor: false, originalGlowColor: undefined,
        valueBadgeEnabled: false, valueBadgeSource: null, valueBadgePosition: 'right',
        valueBadgeTouched: false, originalHasValueBadge: false, originalValueBadge: undefined,
        valueSource: null, valueSourceTouched: false,
        originalHasValueSource: false, originalValueSource: undefined,
        useClimateTemp: false, hideBattery: false, hideSignal: false, glowRadius: '', model: '',
        link: '', description: '', pdfs: [], room: '', roomTouched: false,
        radar: null, radarEligible: false, radarTouched: false, radarRemove: false,
        hideFromPlan: false, busy: false,
        uploadId: 'up_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      };
    }
    // #600 К10: снимок черновика — Save только при изменениях в edit
    if (this.host._markerDialog) rememberMarkerBaseline(this.host, this.host._markerDialog);
  }

public _runCandidates(): { value: string; label: string; sub: string }[] {
    const out: { value: string; label: string; sub: string }[] = [];
    for (const dom of RUN_TARGET_DOMAINS) {
      for (const [eid, st] of Object.entries<any>(this.host.planHost.environment.states)) {
        if (!eid.startsWith(dom + '.')) continue;
        if (!this.host._planEntityAvailable(eid)) continue;
        out.push({
          value: eid,
          label: st?.attributes?.friendly_name || eid,
          sub: this.host._t(('run.' + dom) as any),
        });
      }
    }
    return out.sort((a, b) => a.sub.localeCompare(b.sub) || a.label.localeCompare(b.label));
  }

public _bindingCandidates(): { value: string; label: string; sub: string }[] {
    const list = bindingCandidates({
      hass: this.host._planHass,
      devices: this.host._devices,
      markers: this.host._markers,
      showEntities: !!this.host._markerDialog?.showEntities,
      currentBinding: this.host._markerDialog?.binding,
      currentDeviceId: this.host._markerDialog?.devId,
      labels: {
        device: this.host._t('marker.sub_device'),
        z2mGroup: this.host._t('marker.sub_z2m_group'),
        group: this.host._t('marker.sub_group'),
        helper: this.host._t('marker.sub_helper'),
        entity: this.host._t('marker.sub_entity'),
      },
    });
    const f = (this.host._markerDialog?.bindingFilter || '').toLowerCase().trim();
    const filtered = f
      ? list.filter((o) => (o.label + ' ' + o.sub + ' ' + o.value).toLowerCase().includes(f))
      : list;
    filtered.sort((a, b) => a.label.localeCompare(b.label));
    return filtered.slice(0, 200);
  }

public _keepClosedAsPartitions = (): void => {
    if (this.host._wallFaceBatch) {
      this._decideWallFace(false);
      return;
    }
    if (!this.host._contourClosed || this.host._pendingSplit || !this.host._curSpaceCfg) return;
    // Every accepted edge is already an ordinary partition. Rejecting all
    // detected faces only ends the session; it must not duplicate the chain.
    if (!this._finalizeWallChainPartitions(this.host._activeWallChainPartitionIds)) return;
    this.host._roomDialog = false;
    this.host._path = [];
    this.host._activeWallChainId = null;
    this.host._activeWallChainPartitionIds = [];
    this.host._wallChainSegmentCms = [];
    this.host._wallChainRedo = [];
    this.host._closingWallCm = null;
    this.host.requestUpdate();
  };

private _toolsT(key: ToolsI18nKey, vars?: Record<string, string>): string {
    return toolsT(langOf(this.host._presentation, this.host._config?.language), key, vars);
  }

public _backupErrorText(e: any, importing = false): string {
    const code = e?.code ?? e?.error;
    if (typeof code === 'string') {
      // The shared table also serves ordinary writes; a refused file says more.
      const refused = `backup.import.${code}`;
      const importText = importing ? this._toolsT(refused as ToolsI18nKey) : refused;
      if (importText !== refused) return importText;
      const key = `backup.error.${code}`;
      const editorText = this._toolsT(key as ToolsI18nKey);
      if (editorText !== key) return editorText;
      const translated = this.host._t(key as I18nKey);
      if (translated !== key) return translated;
    }
    return this.host._errText(e);
  }

public async _pickMarkerFiles(ev: Event): Promise<void> {
    const showToast = captureToast(this.host);
    const input = ev.target as HTMLInputElement;
    const files = input.files ? [...input.files] : [];
    input.value = '';
    if (!files.length || !this.host._markerDialog) return;
    const mid = this.host._markerDialog.uploadId || this.host._markerDialog.devId || 'new';
    const uploaded: PdfRef[] = [];
    for (const file of files) {
      try {
        const fd = new FormData();
        fd.append('marker_id', mid);
        fd.append('file', file, file.name);
        const resp = await this.host.planHost.http.request('/api/houseplan/upload', { method: 'POST', body: fd });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok || json.error) {
          const map: Record<string, string> = {
            too_large: this.host._t('err.too_large', { mb: json.max_mb || 50 }),
            bad_ext: this.host._t('err.bad_ext'),
            unauthorized: this.host._t('err.unauthorized'),
          };
          throw new Error(map[json.error] || json.error || 'HTTP ' + resp.status);
        }
        uploaded.push({ name: json.name || file.name, url: json.url });
      } catch (e: any) {
        showToast(this.host._t('toast.file_failed', { name: file.name, err: this.host._errText(e) }), 'toast.file_failed');
      }
    }
    // the dialog might have closed during the upload — add only if it is still open
    if (uploaded.length && this.host._markerDialog) {
      this.host._markerDialog = { ...this.host._markerDialog, pdfs: [...this.host._markerDialog.pdfs, ...uploaded] };
      showToast(this.host._t('toast.files_attached', { n: uploaded.length }), 'toast.files_attached');
    }
  }

public _removeMarkerPdf(url: string): void {
    if (!this.host._markerDialog) return;
    this.host._markerDialog = {
      ...this.host._markerDialog,
      pdfs: this.host._markerDialog.pdfs.filter((p) => p.url !== url),
    };
  }

public _markerLightFields(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>): Partial<Marker> {
    const fields: Partial<Marker> = {};
    if (!d.lightRoleTouched) {
      if (d.originalHasIsLight) fields.is_light = d.originalIsLight ?? null;
    } else if (d.lightRole === 'always') fields.is_light = true;
    else if (d.lightRole === 'never') fields.is_light = false;

    if (!d.lightEntityTouched) {
      if (d.originalHasLightEntity) fields.light_entity = d.originalLightEntity ?? null;
    } else if (d.lightEntity) {
      fields.light_entity = d.lightEntity;
    }

    if (!d.glowTouched) {
      if (d.originalHasGlowColor) fields.glow_color = d.originalGlowColor ?? null;
    } else if (d.glowMode !== 'auto') {
      const glow: NonNullable<Marker['glow_color']> = {
        c: safeStoredColor(d.glowColor, this.host._fillColors.glow_light.c),
      };
      if (d.glowMode === 'fixed') {
        glow.bri = Math.max(0.01, Math.min(1, Math.round(d.glowBrightness) / 100));
      }
      fields.glow_color = glow;
    }
    return fields;
  }

public _markerTapActionFields(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>,
  ): Pick<Marker, 'tap_action'> | Record<string, never> {
    if (!d.tapActionTouched) {
      return d.originalHasTapAction ? { tap_action: d.originalTapAction ?? null } : {};
    }
    return { tap_action: d.tapAction || null };
  }

public _markerToggleEntityFields(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>,
  ): Pick<Marker, 'toggle_entity'> | Record<string, never> {
    return toggleEntityWriteFields({
      touched: d.toggleEntityTouched,
      originalHas: d.originalHasToggleEntity,
      original: d.originalToggleEntity,
      value: d.toggleEntity,
    });
  }

public _markerHeightLimit(draft: MarkerHeightDraft & { devId?: string; room?: string; roomTouched?: boolean }): number {
    const device = draft.devId ? this.host._devices.find(item => item.id === draft.devId) : undefined;
    const target = draft.roomTouched || !device ? parseRoomRef(draft.room ?? '')?.space : undefined;
    const space = this.host._serverCfg?.spaces.find(item => item.id === (target ?? device?.space));
    const strip = draft.devId
      ? (this.host._model?.some(item => ledStripsByMarker(item).has(draft.devId!)) ?? false)
      : !!this.host._ledEditor?.pendingBind;
    return markerHeightLimitCm(strip, space ?? this.host._curSpaceCfg);
  }

public async _saveMarker(): Promise<void> {
    const showToast = captureToast(this.host);
    const dlg = this.host._markerDialog;
    if (!dlg || dlg.busy) return;
    if (dlg.bindingMode === 'virtual' ? !this.host.planHost.capabilities.virtualDevices : !this.host.planHost.capabilities.devices) return;
    const problem = markerProblems(dlg, this._effectiveMarkerTapAction(dlg),
      moreInfoDraftInvalid(dlg, this.host._planHass, this.host._fullRegistryHass), this.host._imperial,
      this._markerHeightLimit(dlg))[0];
    if (problem) {
      showToast(settingsCopy(this.host).st(problem.message), problem.message);
      const field = this.host.renderRoot.querySelector<HTMLElement>(`#${problem.field}`);
      if (field) revealSettingsField(this.host, field);
      return;
    }
    const effectiveTapAction = this._effectiveMarkerTapAction(dlg);
    if (dlg.bindingMode === 'ha' && (!dlg.binding || dlg.binding === 'virtual')) return;
    if (dlg.binding === 'virtual' && !dlg.name.trim()) return;
    if (effectiveTapAction === 'run' && !dlg.tapTarget) return;
    if (dlg.valueBadgeTouched && dlg.valueBadgeEnabled && !dlg.valueBadgeSource) return;
    if (dlg.bindingMode === 'ha') {
      const status = this.host._bindingStatus(dlg.binding);
      const previous = dlg.devId
        ? this.host._markers.find((marker) => marker.id === dlg.devId) : null;
      const replacingWithInactive = !previous || previous.binding !== dlg.binding;
      if (status.kind !== 'active' && replacingWithInactive) {
        showToast(this.host._t(status.kind === 'ha_disabled'
          ? 'toast.ha_disabled_add' : 'toast.ha_binding_unverified'), status.kind === 'ha_disabled'
          ? 'toast.ha_disabled_add' : 'toast.ha_binding_unverified');
        return;
      }
      // Saving metadata for an already-disabled binding is allowed, but a
      // blocked Show attempt may never erase an older explicit user hidden.
      if (status.kind === 'ha_disabled' && previous?.hidden === true && !dlg.hideFromPlan) {
        this.host._markerDialog = { ...dlg, hideFromPlan: true };
        showToast(this.host._t(status.reason === 'entity'
          ? 'toast.ha_disabled_show_entity' : 'toast.ha_disabled_show_device'), status.reason === 'entity'
          ? 'toast.ha_disabled_show_entity' : 'toast.ha_disabled_show_device');
        return;
      }
    }
    const cfg = this.host._serverCfg;
    if (!cfg) return;
    const baseRevision = this.host._cfgRev;
    const baseContent = contentFingerprint(cfg);
    let candidate = JSON.parse(JSON.stringify(cfg)) as ServerConfig;
    repairMarkerSpacesInPlace(candidate);
    const markers = candidate.markers || [];
    const id = markerIdForBinding(dlg.binding, dlg.devId, () => 'v_' + Date.now().toString(36));
    const oldId = dlg.devId;
    const prevDev = oldId ? this.host._devices.find((x) => x.id === oldId) : null;
    const previousMarker = oldId ? markers.find((candidate) => candidate.id === oldId) : null;
    const previousExplicit = !!previousMarker && (
      (typeof previousMarker.area === 'string' && previousMarker.area.length > 0)
      || (previousMarker.area === null && !!previousMarker.space && !!previousMarker.room_id)
    );
    // Opening a registry-following marker shows its effective HA room in the
    // select, but that display value is not an explicit override. Preserve
    // absence until the user actually changes the selector; this also prevents
    // a dialog opened during an HA Area transition from saving its stale draft.
    const writePlacement = dlg.binding === 'virtual' || dlg.roomTouched || previousExplicit;
    const roomRef = dlg.binding === 'virtual' || dlg.roomTouched ? parseRoomRef(dlg.room) : null;
    let space: string | null = previousExplicit && !dlg.roomTouched
      ? previousMarker?.space || null : roomRef?.space || null;
    const area: string | null = previousExplicit && !dlg.roomTouched
      ? previousMarker?.area || null : roomRef?.area || null;
    const roomId: string | null = previousExplicit && !dlg.roomTouched
      ? previousMarker?.room_id || null : roomRef?.roomId || null;
    const explicitSpaceId = space || prevDev?.space || null;
    const targetSpaceModel = explicitSpaceId
      ? this.host._spaceModelById(explicitSpaceId)
      : this.host._spaceModel();
    if (!targetSpaceModel) {
      showToast(settingsCopy(this.host).st('marker.error_room'), 'marker.error_room');
      const field = this.host.renderRoot.querySelector<HTMLElement>('#marker-room');
      if (field) revealSettingsField(this.host, field);
      return;
    }
    const targetSpaceId = targetSpaceModel.id;
    if (dlg.binding === 'virtual' && !space) space = targetSpaceId;
    if (this.host._ledEditor?.markerMoveBlocked(oldId, space || targetSpaceId)) return; // #780 §5
    let radarField: Pick<Marker, 'radar'> | Record<string, never> = {};
    if (dlg.radarTouched) {
      if (dlg.radarRemove) {
        radarField = { radar: null };
      } else if (dlg.radar) {
        const radar = radarConfigFromDraft(dlg.radar);
        if (!radar) {
          showToast(this.host._t('radar.invalid'), 'radar.invalid');
          return;
        }
        radarField = { radar };
      }
    } else if (previousMarker && Object.prototype.hasOwnProperty.call(previousMarker, 'radar')) {
      radarField = { radar: previousMarker.radar };
    }
    const savingDraft = { ...dlg, busy: true };
    this.host._markerDialog = savingDraft;
    let attempt: OptimisticAttempt<ServerConfig> | null = null;
    let configAccepted = false;
    let restoreDeferred = (_rolledBack: boolean): void => undefined;
    try {
      const replacedRemovedIds = dlg.binding === 'virtual'
        ? []
        : markers
          .filter((m) => m.removed && m.binding === dlg.binding)
          .map((m) => m.id);
      const replacingRemoved = replacedRemovedIds.length > 0;
      const controls = persistedExternalControls(
        dlg.binding, dlg.controls, this.host._bindingEntities(dlg.binding),
      );
      // the vacuum block is edited live outside the dialog transaction —
      // the rebuild below must carry it over, not erase it
      const prevVac = markers.find((m0: Marker) => m0.id === id || m0.id === oldId)?.vacuum || null;
      const marker: Marker = {
        id,
        vacuum: prevVac,
        ...vacuumTrailWriteFields(prevVac, dlg),
        ...radarField,
        binding: dlg.binding,
        name: dlg.name.trim() || null,
        icon: dlg.icon || null,
        display: dlg.display !== 'badge' ? dlg.display : null,
        ripple_color: dlg.rippleColor || null,
        ...markerHeightFields(dlg, this.host._imperial, this._markerHeightLimit(dlg)),
        ripple_size: dlg.rippleSize !== 1.5 ? dlg.rippleSize : null,
        size: dlg.size !== 1 ? dlg.size : null,
        angle: dlg.angle ? dlg.angle : null,
        ...this._markerTapActionFields(dlg),
        ...this._markerToggleEntityFields(dlg),
        tap_target: effectiveTapAction === 'run' ? dlg.tapTarget || null : null,
        tap_confirm: dlg.tapConfirm ? true : null,
        controls: controls.length ? controls : null,
        // pdfs may be rewritten below when rebinding changes the marker id
        ...this._markerLightFields(dlg),
        ...this._markerValueBadgeFields(dlg),
        ...this._markerValueSourceFields(dlg),
        ...markerStateSourceFields(dlg),
        ...markerMoreInfoFields(dlg),
        ...(dlg.alertSources === undefined ? {} : { alert_sources: dlg.alertSources }),
        use_climate_temp: dlg.useClimateTemp ? true : null,
        ...markerBatteryFields(dlg.hideBattery),
        ...markerSignalFields(dlg.hideSignal),
        glow_radius_cm: (() => {
          const v = strictNumber(dlg.glowRadius);
          if (v == null || v <= 0) return null;
          return Math.round(this.host._imperial ? v * 30.48 : v * 100);
        })(),
        model: dlg.model.trim() || null,
        link: dlg.link.trim() || null,
        description: dlg.description.trim() || null,
        pdfs: dlg.pdfs,
        // Explicit false, not absence: a marker of any kind is what tells the
        // seeder "the user decided" — unticking must not invite a re-hide
        // (docs/FILTERING.md).
        hidden: dlg.hideFromPlan ? true : false,
      };
      // save the room choice (always for virtual ones; for bound ones — if chosen)
      if (writePlacement) {
        marker.space = space;
        marker.area = area;
        marker.room_id = roomId;
      } else if (marker.height_cm != null) {
        // The registry still has priority in View. Keep the resolved floor
        // as a fallback so the server can check the same physical limit.
        marker.space = targetSpaceId;
      }
      // the room changed → move the icon to its center
      const prevRoomId = prevDev?.marker?.room_id ?? null;
      const roomChanged = dlg.roomTouched && prevDev != null
        && (prevDev.space !== space || prevDev.area !== area || prevRoomId !== roomId);
      // Rebinding changes the marker id, so the uploaded files must follow.
      // Order matters (review CR-2): COPY first, save the config, and only then
      // delete the old folder. If the save is rejected, the old urls in the
      // stored config still resolve — the files never left. A failed copy
      // leaves the urls untouched and tells the user (review CR-3).
      let cleanupOldFiles = false;
      // a new icon uploaded into its own staging folder; an edited one into its
      // own id. Either way the files move to the final id here.
      const fileSrc = dlg.uploadId || oldId;
      if (fileSrc && fileSrc !== id && marker.pdfs?.length) {
        try {
          const res: any = await this.host.planHost.request({
            type: 'houseplan/files/migrate', from_id: fileSrc, to_id: id,
          });
          const mapping = res?.mapping || {};
          marker.pdfs = migratePdfUrls(marker.pdfs, fileSrc, id, mapping);
          cleanupOldFiles = Object.keys(mapping).length > 0;
        } catch (e: any) {
          showToast(this.host._t('toast.files_migrate_failed', { err: this.host._errText(e) }), 'toast.files_migrate_failed');
        }
      }
      // Rebinding changes source identity. Rewrite every marker:* edge in the
      // same config transaction before replacing the marker itself.
      candidate.markers = markers;
      if (oldId && oldId !== id)
        candidate.markers = rewriteMarkerControlReferences(candidate.markers, oldId, id);
      if (oldId && oldId !== id && marker.value_badge?.source?.kind === 'derived_marker_state'
          && marker.value_badge.source.ref === `marker:${oldId}`) {
        marker.value_badge.source = { kind: 'derived_marker_state', ref: `marker:${id}` };
      }
      if (oldId && oldId !== id && marker.value_source?.kind === 'derived_marker_state'
          && marker.value_source.ref === `marker:${oldId}`) {
        marker.value_source = { kind: 'derived_marker_state', ref: `marker:${id}` };
      }
      // remove the previous marker (by the old id and by the new id)
      candidate.markers = candidate.markers.filter(
        (m) => m.id !== id && m.id !== oldId
          && (marker.binding === 'virtual' || m.binding !== marker.binding),
      );
      candidate.markers.push(marker);
      this.host._ledEditor?.linkMarker(candidate, oldId, id);
      const obsoleteAreaSnapshotIds = new Set(replacedRemovedIds);
      if (oldId && oldId !== id) obsoleteAreaSnapshotIds.add(oldId);
      obsoleteAreaSnapshotIds.delete(id);
      if (obsoleteAreaSnapshotIds.size && candidate.settings?.marker_area_snapshot) {
        candidate.settings = {
          ...candidate.settings,
          marker_area_snapshot: removeMarkerAreaSnapshots(
            candidate.settings.marker_area_snapshot, obsoleteAreaSnapshotIds,
          ),
        };
      }
      // Position rule (owner's decision, v1.33.4): editing an existing icon —
      // rebinding it to another HA device/entity or to another room — must NOT
      // move it. Its current position (saved or the ephemeral auto one) is
      // migrated to the new marker id. Only two cases still center the icon:
      // a truly NEW icon, and a move to a room in a DIFFERENT space (keeping
      // the old coordinates there would be meaningless).
      // Write POINT-WISE (layout/update), not the whole layout — a full layout/set
      // overwrites positions changed in other windows (the v1.4.4 incident).
      let newPos: { s: string; x: number; y: number } | null = null;
      const prevRec = oldId ? this.host._layout[oldId] : null;
      const prevPos = prevRec
        ? { s: prevRec.s || prevDev?.space || this.host._space, x: prevRec.x, y: prevRec.y }
        : oldId && prevDev && this.host._defPos[oldId]
          ? this.host._normPos(prevDev.space, this.host._defPos[oldId].x, this.host._defPos[oldId].y)
          : null;
      if (!replacingRemoved && prevPos && prevPos.s === targetSpaceId) {
        // stays in place; pin it under the (possibly new) id
        if (id !== oldId || !this.host._layout[id] || roomChanged) {
          newPos = { s: prevPos.s, x: prevPos.x, y: prevPos.y };
        }
      } else if (replacingRemoved || !this.host._layout[id] || roomChanged) {
        let cx = targetSpaceModel.vb[0] + targetSpaceModel.vb[2] / 2;
        let cy = targetSpaceModel.vb[1] + targetSpaceModel.vb[3] / 2;
        const room = roomId
          ? targetSpaceModel.rooms.find((r) => r.id === roomId)
          : area
            ? targetSpaceModel.rooms.find((r) => r.area === area)
            : undefined;
        if (room) [cx, cy] = this.host._roomCenter(room);
        newPos = this.host._normPos(targetSpaceId, cx, cy);
      }
      // File copy is async: never install a candidate built from a replaced root.
      if (this.host._serverCfg !== cfg || this.host._cfgRev !== baseRevision || contentFingerprint(cfg) !== baseContent) {
        if (this.host._markerDialog === savingDraft) this.host._markerDialog = { ...savingDraft, busy: false };
        showToast(this.host._t('toast.conflict'), 'toast.conflict');
        return;
      }
      candidate = this._prepareConfigCandidate(candidate);
      attempt = this._stageOptimisticConfig(cfg, candidate);
      this.host._regSignature = '';
      this.host._maybeRebuildDevices();
      this.host.requestUpdate();
      restoreDeferred = supersedeDeferredWrite(this.host._saveConfigDebounced); // #842 K4
      await this._saveConfigNow(attempt, undefined, undefined, showToast);
      configAccepted = true;
      if (newPos) {
        const pos = canonicalizePosition(newPos);
        this.host._layout = { ...this.host._layout, [id]: pos };
        const writeHass = this.host.planHost, current = this.host._configWriteGuard();
        this.host._noteLayoutRev(await sendHouseplanWrite(writeHass, {
          type: 'houseplan/layout/update', device_id: id, pos,
          ...(this.host._haCoordinateApi === 1 ? { coordinate_api: 1 } : {}),
        }, {isCurrent:current}));
      }
      const obsoleteIds = new Set(replacedRemovedIds);
      if (oldId && oldId !== id) obsoleteIds.add(oldId);
      obsoleteIds.delete(id);
      for (const obsoleteId of obsoleteIds) {
        // Rebinding or replacing a legacy tombstone changed the icon id.
        delete this.host._layout[obsoleteId];
        await this.host.planHost.request({ type: 'houseplan/layout/delete', device_id: obsoleteId })
          .then((r: any) => this.host._noteLayoutRev(r)).catch(() => undefined);
      }
      // the config is committed — now it is safe to drop the old folder
      if (cleanupOldFiles && fileSrc) {
        await this.host.planHost
          .request({ type: 'houseplan/files/cleanup', marker_id: fileSrc })
          .catch(() => undefined); // leftovers are harmless; broken links are not
      }
      if (this.host._markerDialog === savingDraft) {
        forgetMarkerBaseline(this.host);
        this._closeMarkerDialog();
        this.host._cancelDeviceDrag();
        // #931: metadata/settings do not retire visual Undo. Identity/space
        // changes invalidate only this marker's commands, not another device's.
        if (oldId !== id || previousMarker?.binding !== marker.binding || prevDev?.space !== targetSpaceId)
          this.host._devicePositionHistory.removeWhere(({ before, after }) =>
            before.deviceId === oldId || after.deviceId === oldId || before.deviceId === id || after.deviceId === id);
      }
      this.host._regSignature = '';
      this.host._maybeRebuildDevices();
      showToast(this.host._t('toast.marker_saved'), 'toast.marker_saved');
    } catch (e: any) {
      // audit L3: the dialog may have been closed (Esc) while the save was
      // in flight — spreading null yields a truthy husk and the renderer
      // then crashes, blanking the whole card. The toast below is the
      // only remaining signal, so it must still fire.
      if (!configAccepted && attempt) {
        restoreDeferred(this.host._rollbackOptimistic(attempt));
        this.host._regSignature = '';
        this.host._maybeRebuildDevices();
        this.host.requestUpdate();
      }
      if (this.host._markerDialog === savingDraft) this.host._markerDialog = { ...savingDraft, busy: false };
      if (!isGeometryCleanupRefusal(e)) showToast(this.host._t('toast.error', { err: this.host._errText(e) }), 'toast.error');
    }
  }

public async _deleteMarker(): Promise<void> {
    const draft = this.host._markerDialog;
    if (!draft || (draft.bindingMode === 'virtual' ? !this.host.planHost.capabilities.virtualDevices : !this.host.planHost.capabilities.devices)) return;
    const showToast = captureToast(this.host);
    const session = dialogSession(this.host, 'marker');
    const targetId = this.host._markerDialog?.devId;
    const claim = this.host._configWriteContext.claim();
    try {
      const { deleteMarker } = await import('./marker-deletion');
      if (!this.host.isConnected || dialogSession(this.host, 'marker') !== session
          || this.host._markerDialog?.devId !== targetId
          || !this.host._configWriteContext.current(claim, this.host.planHost)) return;
      await deleteMarker(this);
    } catch (error) {
      if (this.host._configWriteContext.current(claim, this.host.planHost))
        showToast(this.host._t('toast.error', { err: this.host._errText(error) }), 'toast.error');
    }
  }

public _openSpaceDialog(mode: 'edit' | 'create', spaceId?: string): void {
    if (!this.properties.beforeIntent(() => this._openSpaceDialog(mode, spaceId), true)) return;
    if (!this.host._serverStorage || !this.host._serverCfg) {
      this.host._showToast(this.host._t('toast.integration_missing'), 'toast.integration_missing');
      return;
    }
    if (mode === 'edit') {
      const sp = this.host._serverCfg!.spaces.find((x: any) => x.id === spaceId);
      if (!sp) return;
      this.host._spaceDialog = savedSpaceDialogDraft(sp, this.host._serverCfg?.settings?.bg_mode, this.host._serverCfg?.settings);
    } else {
      this.host._spaceDialog = newSpaceDialogDraft(this.host._t('space.new'));
      selectSettingsSection(this.host, 'space', 'basics');
    }
    // #600 К10: снимок на момент открытия — от него считается «есть изменения».
    if (this.host._spaceDialog) rememberSpaceDialogBaseline(this.host, this.host._spaceDialog);
    loadSpacePlanList(this.host);
  }

public async _pickPlanFile(ev: Event): Promise<void> {
    if (!this.host.planHost.capabilities.planImages) return;
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.host._spaceDialog) return;
    // #39: re-selecting the same file after a guard decision must fire again.
    input.value = '';
    this._decorAssetGuardReplace = null;
    // #617: the plan limit, the format check and the #39 guard live in one
    // shared helper, so the editor and onboarding cannot drift apart.
    const payload = await stagePlanFile(this.host, file);
    if (!payload || !this.host._spaceDialog) return;
    this.host._spaceDialog = { ...this.host._spaceDialog, planFile: payload };
  }

public _renderBackdropGuard(): TemplateResult | typeof nothing {
    const decorReplace = this._decorAssetGuardReplace;
    if (decorReplace !== null) {
      return renderBackdropGuard(
        this.host,
        () => undefined,
        () => {
          this.host._backdropGuard = null;
          this._decorAssetGuardReplace = null;
        },
        this.host._presentation,
        (blob, name) => this._uploadDecorImage(blob, name, decorReplace),
        (this.host._backdropGuard?.file.size || 0) <= 2 * 1024 * 1024,
      ) ?? nothing;
    }
    return renderPlanBackdropGuard(
      this.host,
      (payload) => {
        if (this.host._spaceDialog) {
          this.host._spaceDialog = { ...this.host._spaceDialog, planFile: payload };
        }
      },
      () => { this.host._backdropGuard = null; },
      this.host._presentation,
    ) ?? nothing;
  }

public _toggleServerPlans = (): void => {
    const d = this.host._spaceDialog;
    if (!d || !d.saved?.length || d.savedBusy) return;
    this.host._spaceDialog = { ...d, pickSaved: !d.pickSaved };
  };

public _useServerPlan(url: string): void {
    const d = this.host._spaceDialog;
    if (!d) return;
    // Attach immediately — the click should not wait for anything. The OLD
    // file's proportions go right away: they describe the previous image, and
    // a Save racing the read must get "unknown", never "the wrong shape".
    this.host._spaceDialog = { ...d, planUrl: url, planFile: null, pickSaved: false, savedAspect: undefined };
    this.host._aspectJob = this._readPlanAspect(url);
  }

public async _readPlanAspect(url: string): Promise<number> {
    for (let i = 0; i < 40; i++) {           // ~6 s, then give up quietly
      const src = this.host._display(url);
      if (src) {
        const ratio = await new Promise<number>((res) => {
          const img = new Image();
          img.onload = () => res(img.naturalWidth && img.naturalHeight
            ? img.naturalWidth / img.naturalHeight : 0);
          img.onerror = () => res(0);
          img.src = src;
        });
        const cur = this.host._spaceDialog;
        if (cur && cur.planUrl === url && Number.isFinite(ratio) && ratio > 0) {
          this.host._spaceDialog = { ...cur, savedAspect: ratio };
          return ratio;
        }
        return 0;
      }
      await new Promise((r) => setTimeout(r, 150));
      if (this.host._spaceDialog?.planUrl !== url) return 0;   // the user moved on
    }
    return 0;
  }

public async _deleteServerPlan(name: string): Promise<void> {
    const showToast = captureToast(this.host);
    const dialog = this.host._spaceDialog;
    const plan = dialog?.saved?.find((candidate) => candidate.name === name);
    if (!dialog || !plan || plan.used_by.length || plan.url === dialog.planUrl) return;
    const accepted = await this.host._confirmDanger({
      key: 'delete-plan',
      kind: 'destructive',
      title: this.host._t('confirm.delete_plan_title'),
      message: this.host._t('confirm.delete_plan_body'),
      objectName: name,
      confirmLabel: this.host._t('btn.delete'),
      cancelLabel: this.host._t('btn.cancel'),
    });
    const currentDialog = this.host._spaceDialog;
    const currentPlan = currentDialog?.saved?.find((candidate) => candidate.name === name);
    if (!accepted || !currentDialog || !currentPlan
      || currentPlan.url !== plan.url || currentPlan.modified !== plan.modified
      || currentPlan.used_by.length || currentPlan.url === currentDialog.planUrl) return;
    try {
      await this.host.planHost.request({ type: 'houseplan/plans/delete', name });
      const d = this.host._spaceDialog;
      if (d?.saved) this.host._spaceDialog = { ...d, saved: d.saved.filter((p) => p.name !== name) };
    } catch (e: any) {
      showToast(this.host._t('toast.plan_delete_failed', { err: this.host._errText(e) }), 'toast.plan_delete_failed');
    }
  }

public _renderServerPlans(d: NonNullable<typeof this.host._spaceDialog>): TemplateResult {
    if (d.savedBusy) return html`<div class="savedplans hpf-file-list hpf-reading-label">${this.host._t('space.loading')}</div>`;
    const list = d.saved || [];
    if (!list.length) return html`<div class="savedplans hpf-file-list hpf-reading-label">${this.host._t('space.no_saved')}</div>`;
    const kb = (n: number) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB');
    return html`<div class="savedplans hpf-file-list">
      ${list.map((p) => html`
        <div class="savedplan hpf-file-row ${p.url === d.planUrl ? 'cur' : ''}">
          <img class="hpf-file-thumbnail" src=${this.host._display(p.url)} alt="" loading="lazy" decoding="async" />
          <div class="savedmeta">
            <b>${p.name}</b>
            <span class="muted">${kb(p.size)}${p.used_by.length
              ? ' · ' + this.host._t('space.used_by', { list: p.used_by.join(', ') })
              : ''}</span>
          </div>
          <button data-hp="action" data-action="plan-saved-use" data-value=${p.name} class="btn ghost" @click=${() => this._useServerPlan(p.url)}
            ?disabled=${p.url === d.planUrl}>${this.host._t('btn.use')}</button>
          <button data-hp="action" data-action="plan-saved-delete" data-value=${p.name} class="btn ghost danger"
            title=${p.used_by.length || p.url === d.planUrl ? this.host._t('space.in_use') : this.host._t('btn.delete')}
            ?disabled=${p.used_by.length > 0 || p.url === d.planUrl}
            @click=${() => this._deleteServerPlan(p.name)}>
            <ha-icon icon="mdi:trash-can-outline"></ha-icon>
          </button>
        </div>`)}
    </div>`;
  }

public async _saveSpaceDialog(): Promise<void> {
    const showToast = captureToast(this.host);
    const d = this.host._spaceDialog;
    if (!d || d.busy || !d.title.trim()) return;
    const owner = dialogSession(this.host, 'space');
    const contextCurrent = this.host._configWriteGuard?.() ?? (() => true);
    const ownsDialog = () => !!this.host._spaceDialog && dialogSession(this.host, 'space') === owner;
    if (spaceDialogProblems(d, 'space-dialog', this.host._imperial).length) return;
    if (d.source === 'file' && !d.planFile && !d.planUrl) {
      showToast(this.host._t('toast.plan_required'), 'toast.plan_required');
      return;
    }
    const wasFirst = d.mode === 'create' && (this.host._serverCfg?.spaces.length || 0) === 0;
    this.host._spaceDialog = { ...d, busy: true };
    try {
      const spaceId = d.mode === 'create' ? 's' + Date.now().toString(36) : d.spaceId!;
      const { background, assets } = await uploadSpaceBackgrounds(this.host, d, () => contextCurrent() && ownsDialog());
      if (!contextCurrent() || !ownsDialog()) return;

      /* Upload BEFORE touching the config, and never hold a reference to a
         config object across an await. `houseplan/config/get` runs on every
         `houseplan_config_updated` event and REPLACES `_serverCfg`; a space
         object captured before the upload is then detached, so plan_url,
         aspect and settings were written into an orphan and the save shipped
         the untouched config. Symptom: the file lands on disk, the plan never
         appears, and re-saving does not help (owner's install, 2026-07-27). */
      let uploaded: { url: string; aspect: number } | null = null;
      if (d.source === 'file' && d.planFile) {
        // #617: over HTTP, never WebSocket — a big plan used to close the socket.
        const resp = await uploadPlanFile(
          this.host.planHost, (key, vars) => this.host._t(key, vars), spaceId, d.planFile,
        );
        uploaded = { url: resp.url, aspect: d.planFile.aspect };
      }

      // A plan picked from the server list reads its proportions from the
      // image, and Save used to outrun that read: the snapshot still carried
      // the PREVIOUS file's ratio and a wide plan came out at the old shape
      // for good (HP-1490-04). Wait for the read — it is bounded (~6 s) and
      // the dialog is already busy. Unknown stays unknown, never the old
      // value: a square fallback is honest, an inherited ratio is not.
      let pickedAspect: number | null = d.savedAspect || null;
      if (!uploaded && d.source === 'file' && d.planUrl && !pickedAspect && this.host._aspectJob) {
        pickedAspect = (await this.host._aspectJob) || null;
      }

      // Upload/aspect work may outlive a route, account or replaced form.
      if (!contextCurrent() || !ownsDialog()) return;
      // from here on: no awaits until the save, so `sp` cannot be orphaned
      const cfg = this.host._serverCfg!;
      let sp: any;
      if (d.mode === 'create') {
        sp = createEmptySpaceConfig(spaceId, d.title.trim(), Number(this.host._serverCfg?.model_version || 0));
        cfg.spaces.push(sp);
      } else {
        sp = cfg.spaces.find((x: any) => x.id === spaceId);
        if (!sp) throw new Error('space ' + spaceId + ' is gone from the config');
        sp.title = d.title.trim();
      }
      if (uploaded) {
        sp.plan_url = uploaded.url;
        // the image's own proportions, so it can be centred before it loads
        sp.plan_aspect = uploaded.aspect;
      } else if (d.source === 'file' && d.planUrl && d.planUrl !== sp.plan_url) {
        // picked from the server list: no upload, just a reference — and the
        // previous image's proportions never survive the switch
        sp.plan_url = d.planUrl;
        sp.plan_aspect = pickedAspect;
      }
      // switching an existing space to "draw" detaches its background image
      // (the uploaded file stays on disk; only the reference is cleared).
      // Its transform goes with it — there is nothing left for plan_x/plan_y/
      // plan_scale to describe, and a stale one would silently apply to the
      // NEXT picture uploaded here (docs/DECOR-EDITOR.md §3 §1).
      if (d.source === 'draw') {
        sp.plan_url = null; sp.plan_aspect = null;
        delete sp.plan_x; delete sp.plan_y; delete sp.plan_scale;
        delete sp.plan_scale_x; delete sp.plan_scale_y; delete sp.plan_angle;
      }
      // Persist exactly what the dialog showed. Source defaults are projected
      // visibly while editing the create state, never hidden here at Save.
      sp.settings = spaceDialogSettings({ ...d, backgroundImages: background }, sp.settings, cfg.settings);
      // This is a geometry policy of the space, not a visual room setting.
      sp.zero_wall_style = d.zeroWallStyle;
      // Nothing to clean up from here: the backend collects the superseded
      // file inside the same locked transaction that accepted this config
      // (review R3-1). A cleanup driven from the client could not be ordered
      // against another client's commit and deleted its freshly saved plan.
      await this._saveConfigNow(null, contextCurrent, contextCurrent, showToast);
      if (!contextCurrent()) return;
      if (assets.length) {
        this.host._decorAssets = new Map([...this.host._decorAssets, ...assets.map(asset => [asset.asset_id, asset] as const)]);
        this.host._resign();
      }
      this.host._regSignature = '';
      this.host._maybeRebuildDevices();
      if (!ownsDialog()) return;
      acceptSavedDialogExit(this.host, 'space', owner);
      this.host._spaceDialog = null;
      if (d.mode === 'create') this.host._commitSpace(sp.id);
      if (this.host._importQueue.length) {
        // floors-import wizard: proceed to the next floor
        this._openNextImport();
      } else if (wasFirst || this.host._importTotal > 0) {
        // guide the user onward: straight into room markup mode
        this.host._importTotal = 0;
        this.host._commitSpace(this.host._serverCfg!.spaces[0]?.id || this.host._space);
        this._setMode('plan');
        this.host._tool = 'draw';
        this.host._path = [];
        this.host._cursorPt = null;
        this._primeDrawWallField();
        showToast(this.host._t(wasFirst && !this.host._importTotal ? 'toast.space_added_onboard' : 'import.done'), wasFirst && !this.host._importTotal ? 'toast.space_added_onboard' : 'import.done');
      } else {
        showToast(d.mode === 'create' ? this.host._t('toast.space_added') : this.host._t('toast.space_saved'), (d.mode === 'create') ? ('toast.space_added') : ('toast.space_saved'));
        // A freshly created space is empty — View has nothing to show. Open
        // the plan editor (draw tool) so the user can mark rooms immediately,
        // same as the first-space onboard path above.
        if (d.mode === 'create') {
          if (this.host._mode !== 'plan') this._setMode('plan');
          else {
            this.host._tool = 'draw';
            this.host._path = [];
            this.host._cursorPt = null;
            this._primeDrawWallField();
            this.host._saveNav();
          }
        }
      }
    } catch (e: any) {
      if (!contextCurrent()) return;
      // The dialog edits the reactive config optimistically before config/set.
      // A rejected create used to leave that unsaved space on screen; the next
      // delete then flushed the same malformed write and repeated its error.
      // Re-adopt server truth for every failed space transaction.  Conflict is
      // already reloaded by _saveConfigNow; do not issue the same read twice.
      // A lost response is safe too: if the server did commit, config/get
      // returns it.
      if (e?.code !== 'conflict') await this.host._reloadConfigOnly(true, undefined, undefined, showToast);
      if (!contextCurrent()) return;
      // audit L3: the dialog may have been closed (Esc) while the save was
      // in flight — spreading null yields a truthy husk and the renderer
      // then crashes, blanking the whole card. The toast below is the
      // only remaining signal, so it must still fire.
      if (ownsDialog()) this.host._spaceDialog = { ...this.host._spaceDialog!, busy: false };
      if (!isGeometryCleanupRefusal(e)) showToast(this.host._t('toast.error', { err: this.host._errText(e) }), 'toast.error');
    }
  }

public async _deleteSpace(withDevices = false): Promise<void> {
    const d = this.host._spaceDialog;
    if (!d || d.mode !== 'edit') return;
    const serverCfg = this.host._serverCfg;
    if (!serverCfg) return;
    const sp = serverCfg.spaces.find((x: any) => x.id === d.spaceId);
    const dependencies = collectSpaceMarkerDependencies(
      serverCfg, this.host._layout || {}, d.spaceId || '',
    );
    const deletingLastSpace = serverCfg.spaces.length === 1
      && serverCfg.spaces[0]?.id === d.spaceId;
    // #819: «with devices» deletes exactly the blocking set the user confirms.
    const removeMarkers = withDevices && dependencies.count > 0 && !deletingLastSpace;
    if (dependencies.count && !deletingLastSpace && !removeMarkers) {
      this.host._spaceDialog = { ...d, deleteBlockers: dependencies.count };
      void revealSpaceDeleteBlocker(this.host);
      return;
    }
    if (!sp) return;
    const spaceId = d.spaceId!;
    const { st } = settingsCopy(this.host);
    const hidden = hiddenDependencyCount(serverCfg, dependencies.markerIds);
    const body = this.host._t('confirm.delete_space_body');
    const accepted = await this.host._confirmDanger({
      key: 'delete-space',
      kind: 'destructive',
      title: this.host._t('confirm.delete_space_title'),
      message: spaceDeletionMessage(removeMarkers
        ? `${body} ${st('space.delete_devices_body', { n: dependencies.count })}${
          hidden ? ` ${st('space.delete_devices_hidden', { k: hidden })}` : ''}`
        : body,
      this.host._t('confirm.delete_space_vac_routes'), dependencies.routeCount),
      objectName: sp.title,
      confirmLabel: this.host._t('btn.delete'),
      cancelLabel: this.host._t('btn.cancel'),
    });
    if (accepted) await completeSpaceDeletion(this.host, spaceId, dependencies, removeMarkers);
  }

public async _saveConfigNow(attempt: OptimisticAttempt<ServerConfig> | null = null, candidateCurrent?: () => boolean, acknowledgementCurrent?:()=>boolean, showToast = captureToast(this.host), appendedPositions?: DeviceLayout): Promise<void> {
    this.host._cfgEpoch++;
    try {
      // same queue as the debounced writer: a dialog saving while a background
      // write is still out must not race it into a self-inflicted conflict
      await this._writeConfig(attempt, candidateCurrent, acknowledgementCurrent, showToast, appendedPositions);
    } catch (e: any) {
      if (e?.physicalGeometryRolledBack) await this._reloadRejectedPhysicalWrite(showToast);
      else if (e?.code === 'conflict') await this.host._reloadConfigOnly(false, undefined, undefined, showToast);
      throw e;
    }
  }

public _saveSpaceCopy(): Promise<void> {
    return saveSpaceCopy(this.host, {
      clearGeometryGesture: () => this._clearGeometryGesture(),
      saveConfigNow: (attempt, positions, current) => this._saveConfigNow(attempt, current, undefined, undefined, positions),
      setMode: () => this._setMode('plan'),
    });
  }

public _startImport(): void {
    const dlg = this.host._importDialog;
    if (!dlg) return;
    const titles = dlg.floors.filter((f) => f.checked).map((f) => f.name);
    this.host._importDialog = null;
    if (!titles.length) {
      this._openSpaceDialog('create');
      return;
    }
    this.host._importQueue = titles;
    this.host._importTotal = titles.length;
    this._openNextImport();
  }

public _openNextImport(): void {
    const title = this.host._importQueue.shift();
    if (title === undefined) return;
    this.host._spaceDialog = { ...newSpaceDialogDraft(title), customFill: null };
    rememberSpaceDialogBaseline(this.host, this.host._spaceDialog);
    selectSettingsSection(this.host, 'space', 'basics');
    loadSpacePlanList(this.host);
  }

public _skipImport(): void {
    const firstSpace = skipSpaceImportStep(this.host, () => this._openNextImport());
    if (!firstSpace) return;
    this.host._commitSpace(firstSpace);
    this._setMode('plan');
    this.host._showToast(this.host._t('import.done'), 'import.done');
  }

public _renderImportDialog(): TemplateResult {
    return renderFloorImportDialog(this.host, () => {
      this.host._importDialog = null; this._openSpaceDialog('create');
    }, () => this._startImport(), 'import-create-space');
  }

public _openSettingsDialog = (): void => {
    if (!this.properties.beforeIntent(() => this._openSettingsDialog(), true)) return;
    if (!this.host._norm || !this.host._canEdit || this.host._kiosk) return;
    // deep copy so the dialog edits do not leak into the live palette
    const cm = this.host._glowRadiusCm;
    const glowRadius = this.host._imperial
      ? Math.round((cm / 30.48) * 10) / 10
      : Math.round(cm) / 100;
    this.host._settingsDialog = {
      colors: JSON.parse(JSON.stringify(this.host._fillColors)),
      glowRadius,
      glowRadiusInput: String(glowRadius),
      bgColor: stageBgOf(this.host._settings, { bgColor: null }) || null,
      northDeg: northDegOf(this.host._settings, {}),
      northDegInput: northDegOf(this.host._settings, {}) === null ? '' : String(northDegOf(this.host._settings, {})),
      bgMode: bgModeOf(this.host._settings, {}),
      sunRays: sunRaysOn(this.host._settings, {}),
      sunRayOrigin: sunRayOriginOf(this.host._settings),
      radarShowLive: this.host._settings.radar?.show_live !== false, volumetricView: volumetricViewOf(this.host._settings), centerSummary: this.host._settings.center_summary === true, moon: moonDraftOf(this.host._settings),
      showRoomTooltip: showRoomTooltipOf(this.host._settings), zigbeeTopology: zigbeeTopologySettingsOf(this.host._settings), busy: false,
      deviceBattery: deviceBatteryModeOf(this.host._settings),
      showLqi: globalSignalVisibleOf(this.host._settings),
      externalScreens: this.host._settings.external_screens === undefined ? undefined : structuredClone(this.host._settings.external_screens),
    };
    // #600 К10: снимок на момент открытия — от него считается «есть изменения».
    rememberGeneralBaseline(this.host, this.host._settingsDialog);
    openMoonStatus(this.host); // #718 K7: the status line, outside the draft
  };

/** #731: the card revived General settings — a new opening, so a new snapshot. */
public _openMoonStatus(): void { openMoonStatus(this.host); }

public _openSupportDialog = (message = ''): boolean => {
    const previous = this.host._supportDialog;
    if (message && previous && (previous.message.trim() || previous.status !== 'idle')) return false;
    if (!this.properties.beforeIntent(() => this._openSupportDialog(message), true)) return false;
    if (!this.host._norm || !this.host._canEdit) return false;
    clearTimeout(this._supportExpiryTimer);
    this._supportExpiryTimer = undefined;
    this._supportPreviewGeneration += 1;
    this.host._supportDialog = { ...newSupportDialogState(), message };
    this.host._furnitureCatalog.readStatus();
    return true;
  };

private _supportPatch(
    draftId: string,
    patch: Partial<SupportDialogState>,
  ): SupportDialogState | null {
    const current = this.host._supportDialog;
    if (!current || current.draftId !== draftId) return null;
    const next = { ...current, ...patch };
    this.host._supportDialog = next;
    return next;
  }

private async _focusSupport(selector: string): Promise<void> {
    await this.host.updateComplete;
    this.host.renderRoot.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }

private _updateSupportDraft(field: 'contact' | 'message', value: string): void {
    const current = this.host._supportDialog;
    if (!current || current.status === 'building' || current.status === 'sending'
        || current.status === 'success') return;
    const candidate: SupportDialogState = { ...current, [field]: value };
    // Validate text independently from the optional preview. Editing must clear
    // stale transport errors, while an expired prepared package remains explicit.
    const textError = supportDraftError({ ...candidate, attach: false, preview: null });
    const showRequired = textError === 'message_required'
      && current.errorCode === 'validation.message_required';
    const immediateError = textError === 'message_too_long' || textError === 'contact_too_long';
    if (showRequired || immediateError) {
      this._supportPatch(current.draftId, {
        [field]: value,
        status: 'error',
        errorCode: `validation.${textError}`,
      });
      return;
    }
    if (candidate.attach && candidate.preview && candidate.preview.expiresAt <= Date.now()) {
      this._supportPatch(current.draftId, {
        [field]: value,
        status: 'error',
        errorCode: 'support_preview_expired',
      });
      return;
    }
    this._supportPatch(current.draftId, {
      [field]: value,
      status: candidate.attach && candidate.preview ? 'ready' : 'idle',
      errorCode: '',
    });
  }

public async _discardSupportPreview(token: string): Promise<void> {
    if (!token) return;
    try {
      await this.host.planHost.request({ type: 'houseplan/support/preview/discard', token });
    } catch {
      // Cleanup is best-effort; backend TTL is the final privacy guard.
    }
  }

public async _closeSupportDialog(): Promise<void> {
    let dialog = this.host._supportDialog;
    if (!dialog) return;
    if (dialog.status === 'building' || dialog.status === 'sending') {
      const lang = langOf(this.host._presentation, this.host._config?.language);
      const accepted = await this.host._confirmDanger({
        key: 'close-support-busy',
        kind: 'warning',
        title: supportT(lang, 'support.close_busy_title'),
        message: supportT(lang, 'support.close_busy_body'),
        confirmLabel: this.host._t('btn.close'),
        cancelLabel: this.host._t('btn.cancel'),
      });
      // The build/submit may finish while confirmation is open. Close only
      // this draft, and clean up its latest token, not the pre-await snapshot.
      const latest = this.host._supportDialog;
      if (!latest || latest.draftId !== dialog.draftId) return;
      dialog = latest;
      if (!accepted) {
        await this.host.updateComplete;
        if (this.host._supportDialog?.draftId === dialog.draftId) {
          this.host.renderRoot.querySelector<HpDialog>('#support-dialog')?.rejectClose();
        }
        return;
      }
    }
    clearTimeout(this._supportExpiryTimer);
    this._supportExpiryTimer = undefined;
    this.host._supportDialog = null;
    if (dialog.preview?.token && dialog.status !== 'success') {
      void this._discardSupportPreview(dialog.preview.token);
    }
  }

private _scheduleSupportExpiry(draftId: string, preview: SupportPreview): void {
    clearTimeout(this._supportExpiryTimer);
    const delay = Math.max(0, preview.expiresAt - Date.now());
    this._supportExpiryTimer = window.setTimeout(() => {
      const current = this.host._supportDialog;
      if (!current || current.draftId !== draftId || current.preview?.token !== preview.token
          || !current.attach || current.status === 'success' || current.status === 'sending') return;
      this._supportPatch(draftId, {
        status: 'error',
        errorCode: 'support_preview_expired',
      });
    }, Math.min(delay + 20, 2_147_483_647));
  }

private _supportFacts(): ReturnType<typeof supportRuntimeFacts> {
    const registry = this.host._haRegistry;
    return supportRuntimeFacts({
      userAgent: globalThis.navigator?.userAgent || '',
      language: langOf(this.host._presentation, this.host._config?.language),
      registryAccess: registry.access,
      registryLastSuccess: registry.lastSuccess,
    });
  }

private _supportPreviewRequestIsCurrent(draftId: string, generation: number): boolean {
    const current = this.host._supportDialog;
    return generation === this._supportPreviewGeneration
      && current?.draftId === draftId
      && current.attach;
  }

private async _buildSupportPreview(draftId: string): Promise<void> {
    const current = this.host._supportDialog;
    if (!current || current.draftId !== draftId || !current.attach
        || !supportApiCompatible(this.host._haSupportApi)) return;
    const generation = ++this._supportPreviewGeneration;
    this._supportPatch(draftId, { status: 'building', errorCode: '' });
    let issuedToken = '';
    try {
      const requestedVersion = supportConsentVersion(current.packageVersion, this.host._haSupportPackageVersions);
      const diagnostics = requestedVersion === 2
        ? (await import('./support-diagnostics')).collectSupportDiagnostics(this.host) : null;
      if (!this._supportPreviewRequestIsCurrent(draftId, generation)) return;
      const response: unknown = await this.host.planHost.request({
        type: 'houseplan/support/preview',
        card_version: displayVersion(CARD_VERSION),
        ...this._supportFacts(),
        draft_id: draftId,
        ...(requestedVersion === 2 ? { package_version: 2, diagnostics } : {}),
      });
      issuedToken = supportResponseToken(response);
      const preview = parseSupportPreview(response, requestedVersion);
      const token = preview.token;
      if (!this._supportPreviewRequestIsCurrent(draftId, generation)) {
        issuedToken = '';
        void this._discardSupportPreview(token);
        return;
      }
      if (!this._supportPatch(draftId, {
        status: 'ready',
        preview,
        errorCode: '',
        rawOpen: false,
      })) {
        issuedToken = '';
        void this._discardSupportPreview(token);
        return;
      }
      issuedToken = '';
      this._scheduleSupportExpiry(draftId, preview);
    } catch (error: unknown) {
      // The backend has allocated every syntactically valid token it returns.
      // Cleanup is independent from UI currentness: invalid, stale or locally
      // unadoptable responses must not occupy a slot until TTL.
      if (issuedToken) {
        const token = issuedToken;
        issuedToken = '';
        void this._discardSupportPreview(token);
      }
      if (!this._supportPreviewRequestIsCurrent(draftId, generation)) return;
      if (!this._supportPatch(draftId, {
        status: 'error',
        errorCode: supportErrorCode(error),
      })) return;
      void this._focusSupport('#support-error');
    }
  }

public async _setSupportAttachment(attach: boolean): Promise<void> {
    const current = this.host._supportDialog;
    if (!current || current.status === 'sending' || current.status === 'success') return;
    const token = current.preview?.token || '';
    if (!attach) {
      this._supportPreviewGeneration += 1;
      clearTimeout(this._supportExpiryTimer);
      this._supportExpiryTimer = undefined;
      this._supportPatch(current.draftId, {
        attach: false,
        packageVersion: null,
        status: 'idle',
        preview: null,
        rawOpen: false,
        errorCode: '',
      });
      if (token) void this._discardSupportPreview(token);
      return;
    }
    this._supportPatch(current.draftId, { attach: true, errorCode: '',
      packageVersion: supportPackageVersion(this.host._haSupportPackageVersions) });
    await this._buildSupportPreview(current.draftId);
  }

public async _refreshSupportPreview(): Promise<void> {
    const current = this.host._supportDialog;
    if (!current || !current.attach || current.status === 'building' || current.status === 'sending') return;
    await this._buildSupportPreview(current.draftId);
  }

public _downloadSupportPreview(): void {
    const preview = this.host._supportDialog?.preview;
    if (!preview) return;
    const blob = new Blob([preview.text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `houseplan-support-${preview.sha256.slice(0, 12)}.json`;
    anchor.style.display = 'none';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

private async _copySupportText(text: string, successKey: SupportI18nKey): Promise<void> {
    const showToast = captureToast(this.host);
    const lang = langOf(this.host._presentation, this.host._config?.language);
    try {
      await navigator.clipboard.writeText(text);
      showToast(supportT(lang, successKey), successKey);
    } catch {
      showToast(supportT(lang, 'support.copy_failed'), 'support.copy_failed');
    }
  }

public async _submitSupport(): Promise<void> {
    const current = this.host._supportDialog;
    if (!current || !supportApiCompatible(this.host._haSupportApi)) return;
    const validation = supportDraftError(current);
    if (validation) {
      this._supportPatch(current.draftId, {
        status: 'error',
        errorCode: `validation.${validation}`,
      });
      void this._focusSupport('#support-message');
      return;
    }
    if (!supportCanSubmit(current)) return;
    const submission = supportSubmissionIdentity(current);
    const sending = this._supportPatch(current.draftId, {
      status: 'sending',
      errorCode: '',
      idempotencyKey: submission.idempotencyKey,
      submissionFingerprint: submission.fingerprint,
    });
    if (!sending) return;
    try {
      const response: unknown = await this.host.planHost.request({
        type: 'houseplan/support/submit',
        message: sending.message.trim(),
        contact: sending.contact.trim(),
        ...(sending.attach && sending.preview ? { preview_token: sending.preview.token } : {}),
        idempotency_key: sending.idempotencyKey,
      });
      const reportId = response && typeof response === 'object' && 'report_id' in response
        ? String((response as { report_id?: unknown }).report_id || '') : '';
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/.test(reportId)) {
        throw { code: 'support_unavailable' };
      }
      clearTimeout(this._supportExpiryTimer);
      this._supportExpiryTimer = undefined;
      if (!this._supportPatch(current.draftId, {
        status: 'success',
        reportId,
        errorCode: '',
      })) return;
      void this._focusSupport('#support-receipt');
    } catch (error: unknown) {
      if (!this._supportPatch(current.draftId, {
        status: 'error',
        errorCode: supportErrorCode(error),
      })) return;
      void this._focusSupport('#support-error');
    }
  }

private _supportErrorText(state: SupportDialogState): string {
    const lang = langOf(this.host._presentation, this.host._config?.language);
    if (state.errorCode.startsWith('validation.')) {
      const suffix = state.errorCode.slice('validation.'.length);
      return supportT(lang, `support.validation.${suffix}` as SupportI18nKey);
    }
    return supportT(
      lang,
      `support.error.${state.errorCode || 'support_unavailable'}` as SupportI18nKey,
    );
  }

private _supportMessageKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Enter' || (!event.ctrlKey && !event.metaKey)) return;
    event.preventDefault();
    void this._submitSupport();
  }

public _renderSupportDialog(): TemplateResult {
    ensureSettingsDialogStyles(this.host);
    const state = this.host._supportDialog!;
    const lang = langOf(this.host._presentation, this.host._config?.language);
    const guideUrl = lang === 'ru'
      ? 'https://github.com/Matysh/houseplan-card/blob/main/docs/USER-GUIDE.ru.md'
      : 'https://github.com/Matysh/houseplan-card/blob/main/docs/USER-GUIDE.md';
    const compatible = this.host.planHost.capabilities.supportDiagnostics && supportApiCompatible(this.host._haSupportApi);
    const packageVersion = supportConsentVersion(state.packageVersion, this.host._haSupportPackageVersions);
    const st = (key: SupportI18nKey, vars?: Record<string, string | number>): string =>
      supportT(lang, key, vars);
    const busy = state.status === 'building' || state.status === 'sending';
    // #836: the build this document RUNS (its entry URL), the same as the console.
    const runningBuild = entryBuildLabel();
    const validation = supportDraftError(state);
    const preparedMinutes = state.preview
      ? Math.max(0, Math.floor((Date.now() - state.preview.preparedAt) / 60_000)) : 0;
    const manualRecovery = state.status === 'error'
      && !state.errorCode.startsWith('validation.');
    const contactInvalid = state.errorCode === 'validation.contact_too_long';
    const messageInvalid = state.errorCode === 'validation.message_required'
      || state.errorCode === 'validation.message_too_long';
    return html`<hp-dialog id="support-dialog" class="ui-dialog" form-shell settings-layout .hass=${this.host._presentation} data-kind="support"
      .title=${this.host._t('support.title')} icon="mdi:help-circle-outline" wide dismiss-on-scrim
      @hp-close=${() => void this._closeSupportDialog()}>
        <div class="body supportbody hpf-form">
          <section class="supportsection" aria-labelledby="support-about-heading">
            <h3 class="hpf-heading" id="support-about-heading">${st('support.about_group')}</h3>
            <div class="aboutver">${this.host._t('gs.about_version', { v: displayVersion(CARD_VERSION) })}${runningBuild ? html` · dev <a class="aboutlink" href="https://github.com/Matysh/houseplan-card/commit/${runningBuild.source}" target="_blank" rel="noopener noreferrer">${runningBuild.source.slice(0, 8)}</a>` : nothing}</div>
            ${renderFurnitureCatalogAbout(this.host._furnitureCatalog, (key, vars) => this.host._t(key, vars),
              this.host.planHost.environment.permissions.admin)}
            <div class="supportlinks">
              <a class="aboutlink" href="https://github.com/Matysh/houseplan-card" target="_blank" rel="noopener noreferrer">
                <ha-icon icon="mdi:github"></ha-icon>${this.host._t('gs.about_github')}</a>
              <a class="aboutlink" href="https://t.me/ha_houseplan" target="_blank" rel="noopener noreferrer">
                <ha-icon icon="mdi:send"></ha-icon>${this.host._t('gs.about_telegram')}</a>
            </div>
          </section>
          <section class="supportsection" aria-labelledby="support-docs-heading">
            <h3 class="hpf-heading" id="support-docs-heading">${st('support.guide_group')}</h3>
            <a class="aboutlink" href=${guideUrl} target="_blank" rel="noopener noreferrer">
              <ha-icon icon="mdi:book-open-page-variant-outline"></ha-icon>${st('support.guide')}</a>
          </section>
          ${compatible ? html`
            <section class="supportsection supportform" aria-labelledby="support-form-heading">
              <h3 class="hpf-heading" id="support-form-heading">${st('support.form_group')}</h3>
              <label for="support-contact">${st('support.contact')}</label>
              <input data-hp="field" data-field="support-contact" id="support-contact" class="namein" type="text" autocomplete="off"
                aria-invalid=${contactInvalid ? 'true' : 'false'}
                aria-describedby=${contactInvalid ? 'support-error' : nothing}
                .value=${state.contact} ?disabled=${busy || state.status === 'success'}
                @input=${(event: Event) => this._updateSupportDraft(
                  'contact', (event.target as HTMLInputElement).value,
                )} />
              <label for="support-message">${st('support.message')}</label>
              <textarea data-hp="field" data-field="support-message" id="support-message" class="supportmessage" required
                aria-invalid=${messageInvalid ? 'true' : 'false'}
                aria-describedby=${messageInvalid ? 'support-error' : nothing}
                .value=${state.message} ?disabled=${busy || state.status === 'success'}
                @keydown=${(event: KeyboardEvent) => this._supportMessageKeydown(event)}
                @input=${(event: Event) => this._updateSupportDraft(
                  'message', (event.target as HTMLTextAreaElement).value,
                )}></textarea>
              <label class="hpf-check hpf-check-wrap srcrow supportattach">
                <input data-hp="field" data-field="support-attach" type="checkbox" .checked=${state.attach} aria-describedby="support-attach-hint"
                  ?disabled=${busy || state.status === 'success'}
                  @change=${(event: Event) => void this._setSupportAttachment(
                    (event.target as HTMLInputElement).checked,
                  )} />
                <span>${st(packageVersion === 2 ? 'support.attach' : 'support.attach_legacy')}</span>
              </label>
              <p id="support-attach-hint" class="rhint">${st(packageVersion === 2 ? 'support.attach_hint' : 'support.attach_hint_legacy')}</p>
              ${packageVersion === 1 ? html`<p class="rhint" role="note">${st('support.legacy_diagnostics')}</p>` : nothing}
              ${state.attach ? html`${callout({ className:'supportwarning', kind:'warning', role:'note', icon:'mdi:shield-alert-outline', body:html`

                <span>${st('support.geometry_warning')}</span>
              ` })}` : nothing}
              ${state.status === 'building' ? html`${callout({ className:'supportstatus', kind:'info', role:'status', icon:'mdi:progress-clock', live:'polite', body:html`
                ${st('support.building')}
              ` })}` : nothing}
              ${state.attach && state.preview ? html`
                <div class="supportpreview hpf-reading-block hpf-reading-padded">
                  <div class="supportsummary">${st('support.preview_summary', {
                    version: state.preview.version,
                    spaces: state.preview.spaces,
                    size: supportSizeKiB(state.preview.size),
                  })}</div>
                  <div class="supporthash"><span>SHA-256</span><code>${state.preview.sha256}</code></div>
                  ${state.preview.coverage ? html`<section class="supportcoverage" aria-label=${st('support.coverage_title')}>
                    <strong>${st('support.coverage_title')}</strong>
                    <ul>${state.preview.coverage.map(row => html`<li>
                      ${st(('support.diag.' + row.category) as SupportI18nKey)}:
                      ${st(('support.coverage_' + row.status) as SupportI18nKey)} (${row.observed}/${row.total})
                      ${row.reasons.length ? html`<span class="rhint"> — ${row.reasons.map(reason => st(('support.diag.' + reason) as SupportI18nKey)).join('; ')}</span>` : nothing}
                    </li>`)}</ul>
                  </section>` : nothing}
                  <div class="rhint">${st('support.prepared', { n: preparedMinutes })}</div>
                  ${disclosure({ title:st('support.show_data'), action:'support-preview', open:state.rawOpen,
                    onToggle:open => this._supportPatch(state.draftId,{ rawOpen:open }), content:html`
                    ${state.rawOpen ? html`<textarea data-hp="field" data-field="support-preview-text" class="supportraw" readonly
                      .value=${state.preview.text}></textarea>` : nothing}
                  ` })}
                  <div class="supportactions">
                    <button data-hp="action" data-action="support-download" type="button" class="btn ghost" @click=${() => this._downloadSupportPreview()}>
                      <ha-icon icon="mdi:download"></ha-icon>${st('support.download')}
                    </button>
                    <button data-hp="action" data-action="support-refresh" type="button" class="btn ghost" @click=${() => void this._refreshSupportPreview()}
                      ?disabled=${busy || state.status === 'success'}>
                      <ha-icon icon="mdi:refresh"></ha-icon>${st('support.refresh')}
                    </button>
                  </div>
                </div>` : nothing}
              <p class="rhint supportprivacy">${st('support.privacy')}</p>
              ${state.status === 'error' ? html`
                ${callout({ className:'supporterror', kind:'danger', role:'alert', id:'support-error', focusable:true, body:html`<div class="supportcopy">
                  <strong>${st('support.error_title')}</strong>
                  <span>${this._supportErrorText(state)}</span>
                </div>` })}` : nothing}
              ${state.status === 'error' && state.attach && !state.preview ? html`
                <div class="supportactions">
                  <button data-hp="action" data-action="support-refresh" type="button" class="btn ghost"
                    @click=${() => void this._refreshSupportPreview()}>
                    <ha-icon icon="mdi:refresh"></ha-icon>${st('support.refresh')}
                  </button>
                </div>` : nothing}
              ${manualRecovery ? html`
                <div class="supportmanual hpf-reading-block hpf-reading-padded">
                  <strong>${st('support.manual_recovery')}</strong>
                  <div class="supportactions">
                    <button data-hp="action" data-action="support-copy-message" type="button" class="btn ghost" @click=${() => void this._copySupportText(
                      state.message, 'support.message_copied',
                    )}>${st('support.copy_message')}</button>
                    ${state.preview ? html`<button data-hp="action" data-action="support-download" type="button" class="btn ghost"
                      @click=${() => this._downloadSupportPreview()}>${st('support.download')}</button>` : nothing}
                    <a class="aboutlink" href="https://t.me/ha_houseplan" target="_blank" rel="noopener noreferrer">Telegram</a>
                    <a class="aboutlink" href="https://github.com/Matysh/houseplan-card/issues" target="_blank" rel="noopener noreferrer">GitHub</a>
                  </div>
                </div>` : nothing}
              ${state.status === 'success' ? html`
                ${callout({ className:'supportsuccess', kind:'success', role:'status', id:'support-receipt', live:'polite', focusable:true, body:html`<div class="supportcopy">
                  <strong>${st('support.success', { id: state.reportId })}</strong>
                  <button data-hp="action" data-action="support-copy-id" type="button" class="btn ghost" @click=${() => void this._copySupportText(
                    state.reportId, 'support.id_copied',
                  )}>${st('support.copy_id')}</button>
                </div>` })}` : nothing}
            </section>` : html`
            ${callout({ className:'supportupdate', kind:'info', role:'status', icon:'mdi:update', body:html`

              <span>${st('support.update_required')}</span>
            ` })}`}
        </div>
        <div class="row supportfooter" slot="footer">
          <button type="button" class="btn ghost" data-hp="dialog-cancel" @click=${() => void this._closeSupportDialog()}>
            ${this.host._t('btn.close')}
          </button>
          <span class="spacer"></span>
          ${compatible && state.status !== 'success' ? html`
            <button type="button" class="btn on" data-hp="dialog-confirm" @click=${() => void this._submitSupport()}
              ?disabled=${!supportCanSubmit(state)}>
              <ha-icon icon="mdi:send"></ha-icon>${state.status === 'sending'
                ? st('support.sending')
                : state.status === 'error' && !validation
                  ? st('support.retry') : st('support.send')}
            </button>` : nothing}
        </div>
    </hp-dialog>`;
  }

public _checkOptimizeGeometryImpl(config: ServerConfig): OptimizeGeometryPreflightResult {
    return checkOptimizeGeometry(config, {
      fallbackSpaceName: (index) => this.host._t('gs.align_preflight_space', {
        n: String(index),
      }),
    });
  }

public _checkSpacePhysicalGeometryImpl(
    config: ServerConfig,
    spaceId: string,
    captureWallGeometry?: (
      geometry: ReturnType<typeof wallBodiesGeometry>,
    ) => void,
  ) {
    return checkSpacePhysicalGeometry(config, spaceId, {
      fallbackSpaceName: (index) => this.host._t('gs.align_preflight_space', { n: String(index) }),
      captureWallGeometry: captureWallGeometry
        ? (_input, geometry) => captureWallGeometry(geometry)
        : undefined,
    });
  }

public _optimizeReferenceContext(
    removeLiveMissingPositions: boolean,
    removeInvalidMissingPositions = false,
  ): SpaceReferenceRepairContext {
    const registry = this.host._haRegistry;
    const full = this.host._fullRegistryHass;
    const names: Record<string, string> = {};
    const humanName = (...values: unknown[]): string => {
      for (const value of values) {
        const name = String(value || '').trim();
        if (name) return name;
      }
      return '';
    };
    for (const [deviceId, device] of Object.entries<any>(registry.devices || {})) {
      names[deviceId] = humanName(device?.name_by_user, device?.name, device?.model);
    }
    for (const [entityId, entity] of Object.entries<any>(registry.entities || {})) {
      names[`lg_${entityId}`] = humanName(
        this.host.planHost.environment.states?.[entityId]?.attributes?.friendly_name,
        entity?.name,
        entity?.original_name,
      );
    }
    for (const device of this.host._devices) names[device.id] = humanName(device.name, names[device.id]);
    for (const marker of this.host._serverCfg?.markers || []) {
      const separator = String(marker.binding || '').indexOf(':');
      const kind = separator > 0 ? marker.binding.slice(0, separator) : '';
      const ref = separator > 0 ? marker.binding.slice(separator + 1) : '';
      const bound = kind === 'device'
        ? full?.devices?.[ref]
        : kind === 'entity' ? full?.entities?.[ref] : null;
      names[marker.id] = humanName(
        marker.name,
        kind === 'device' ? bound?.name_by_user : null,
        bound?.name,
        kind === 'entity' ? this.host.planHost.environment.states?.[ref]?.attributes?.friendly_name : null,
        names[marker.id],
      );
    }
    return {
      deviceContactFaces: deviceContactMaintenanceFaces(this.host),
      effectiveAreaByMarker: Object.fromEntries(
        this.host._devices
          .filter((device) => !device.virtual && !!device.area)
          .map((device) => [device.id, device.area]),
      ),
      ownerRoster: {
        authoritative: registry.authoritative,
        deviceIds: Object.keys(registry.devices || {}),
        // State-only YAML entities are positive existence evidence even though
        // an authoritative Entity Registry cannot list them.
        entityIds: [...new Set([
          ...Object.keys(registry.entities || {}),
          ...Object.keys(this.host.planHost.environment.states || {}),
        ])],
        names,
      },
      removeLiveMissingPositions,
      removeInvalidMissingPositions,
    };
  }

public async _undoPlanOptimization(): Promise<void> {
    if (!this.host.planHost.capabilities.planMaintenance) return;
    if (!this.host._canEdit || this.host._kiosk) {
      this.host._showToast(settingsT(langOf(this.host._presentation, this.host._config?.language), 'gs.optimize_write_required'), 'gs.optimize_write_required');
      return;
    }
    return this.optimizationUndo.run();
  }

public _openBackupExport = (): void => {
    const c = this.host.planHost.capabilities;
    if (!c.installationBackup && !c.planTransfer) return;
    this.backupTransfer.cancelExport();
    this.host._settingsDialog = null;
    this.host._backupExportDialog = { kind: c.installationBackup ? 'full' : 'space', planOnly: !c.installationBackup, busy: false, error: '' };
  };

public async _runBackupExport(): Promise<void> {
    await this.backupTransfer.export({ card_version: displayVersion(CARD_VERSION) }, error => this._backupErrorText(error));
  }

public _closeBackupExport(): void {
    this.backupTransfer.cancelExport();
    this.host._backupExportDialog = null;
  }

private _backupImportRequest = 0;
private _backupImportAuthority?: { key: object; revision: number };

public _closeBackupImport(): void {
    this.backupTransfer.cancelImport();
    this.host._backupImportDialog = null;
    this.host._backupImportIntent.cancel();
  }

private _ownsBackupImport(request: number): boolean {
    const port = this.host.planHost, owner = this._backupImportAuthority;
    return this.host.isConnected && this.host._backupImportIntent.owns(request)
      && (request !== this._backupImportRequest || !!owner && owner.key === port.authorityKey
        && owner.revision === port.writeAuthorityRevision);
  }

public async _pickBackupImport(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || !this.host._canImportBackup) return;
    await this._importBackupFile(file);
  }

public async _importBackupFile(file: File, request = this.host._backupImportIntent.begin()): Promise<void> {
    if (!this._ownsBackupImport(request) || !this.host._canImportBackup) return;
    this._backupImportRequest = request;
    this._backupImportAuthority = { key: this.host.planHost.authorityKey, revision: this.host.planHost.writeAuthorityRevision };
    this.host._backupImportIntent.opened(request);
    this.host._settingsDialog = null;
    this.host._backupImportDialog = {
      filename: file.name, size: file.size, token: '', preview: null,
      expectedConfigRev: this.host._cfgRev, expectedLayoutRev: this.host._layoutRev,
      duplicatePolicy: 'skip', confirmMissing: false, busy: true, error: '',
    };
    try {
      if (this.host._saveConfigDebounced.pending()) this.host._saveConfigDebounced.flush();
      await this.host._writeChain;
      if (this.host._persistLayout.pending()) this.host._persistLayout.flush();
      if (!this._ownsBackupImport(request)) return;
      if (!this.host._canImportBackup) throw new Error(this.host._t('empty.read_only'));
      const data = await this.backupTransfer.preview(file);
      if (this._ownsBackupImport(request) && this.host._backupImportDialog) {
        this.host._backupImportDialog = {
          ...this.host._backupImportDialog,
          token: data.token,
          preview: data.preview,
          expectedConfigRev: data.expected_config_rev,
          expectedLayoutRev: data.expected_layout_rev,
          busy: false,
        };
      } else if (data.preview?.archive || data.preview?.kind === 'house') {
        this.backupTransfer.discard(data.token, data.preview?.kind === 'house');
      }
    } catch (error: unknown) {
      if (this._ownsBackupImport(request) && this.host._backupImportDialog) {
        this.host._backupImportDialog = { ...this.host._backupImportDialog, busy: false, error: this._backupErrorText(error, true) };
      }
    }
  }

public async _setBackupDuplicatePolicy(policy: 'skip' | 'virtual'): Promise<void> {
    const d = this.host._backupImportDialog;
    const request = this._backupImportRequest;
    if (!this._ownsBackupImport(request) || !this.host._canImportBackup
      || !d || d.busy || !d.token || policy === d.duplicatePolicy) return;
    this.host._backupImportDialog = { ...d, duplicatePolicy: policy, busy: true, error: '' };
    try {
      const response: any = await this.host.planHost.request({
        type: 'houseplan/import/revalidate', token: d.token, duplicate_policy: policy,
      });
      if (this._ownsBackupImport(request) && this.host._backupImportDialog) {
        this.host._backupImportDialog = {
          ...this.host._backupImportDialog,
          preview: { ...d.preview, ...response.preview },
          expectedConfigRev: response.expected_config_rev,
          expectedLayoutRev: response.expected_layout_rev,
          confirmMissing: false,
          busy: false,
        };
      }
    } catch (error: any) {
      if (this._ownsBackupImport(request) && this.host._backupImportDialog) {
        this.host._backupImportDialog = {
          ...this.host._backupImportDialog,
          duplicatePolicy: d.duplicatePolicy,
          preview: d.preview,
          confirmMissing: d.confirmMissing,
          busy: false,
          error: this._backupErrorText(error, true),
        };
      }
    }
  }

public async _applyBackupImport(): Promise<void> {
    const showToast = captureToast(this.host);
    const d = this.host._backupImportDialog;
    const request = this._backupImportRequest;
    if (!this._ownsBackupImport(request) || !this.host._canImportBackup
      || !d || d.busy || !d.token || !d.preview) return;
    if (d.preview.confirmation_required && !d.confirmMissing) return;
    this.host._backupImportDialog = { ...d, busy: true, error: '' };
    const previousSpace = this.host._space;
    try {
      const result: any = await this.host.planHost.request({
        type: 'houseplan/import/apply',
        ...(d.preview.kind === 'house' ? { transfer_kind: 'house' } : {}),
        token: d.token,
        expected_config_rev: d.expectedConfigRev,
        expected_layout_rev: d.expectedLayoutRev,
        duplicate_policy: d.duplicatePolicy,
        confirm_missing_content: d.confirmMissing,
      });
      // Apply is already a server transaction; close only revokes this UI's ownership.
      if (!this._ownsBackupImport(request)) return;
      const [configResponse, layoutResponse] = await Promise.all([
        this.host._getAuthoritativeConfig(),
        this.host.planHost.request<import('./config-adoption').LayoutResponse>({ type: 'houseplan/layout/get' }),
      ]);
      if (!this._ownsBackupImport(request)) return;
      const adopted = await this.host._adoptAuthoritative({ cfgResp: configResponse, layResp: layoutResponse, reason: 'import-apply', profile: 'post-write' });
      if (!this._ownsBackupImport(request)) return;
      if (adopted.status !== 'adopted') { this.host._backupImportDialog = { ...d, busy: false, error: '' }; this.host.requestUpdate(); return; }
      if (d.preview.archive || d.preview.kind === 'house') {
        await this.host._syncDecorAssets(this.host._serverCfg).catch(() => undefined);
        if (!this._ownsBackupImport(request)) return;
      }
      this.host._geometryHistory.clear();
      this.host._retireStandaloneLayoutWrites?.();
      this.host._dirtyPos.clear();
      this.host._sentPos.clear();
      this.host._defPos = {};
      this.host._cfgEpoch++;
      this.host._modelCache = null;
      this.host._frame = null;
      this.host._visibleDeviceSnapshot = null;
      this.host._candidateDeviceSnapshot = null;
      this.host._stagedDeviceSnapshotToken = -1;
      this.host._capturedSnapshotConfigEpoch = -1;
      this.host._regSignature = '';
      this.host._signer.invalidate(this.host.planHost);
      this.host._resign();
      this.host._maybeRebuildDevices();
      const spaces = this.host._serverCfg?.spaces || [];
      const nextSpace = result.kind === 'space' && result.space_id
        ? result.space_id
        : spaces.some((space) => space.id === previousSpace)
          ? previousSpace : spaces[0]?.id || this.host._space;
      if (this.host._hasFixedFloor) this.host._adoptInitialSpace(this.host._model, true);
      else this.host._commitSpace(nextSpace);
      this.host._backupImportDialog = null;
      this.host._backupImportIntent.cancel(false);
      this.host._cacheSnapshot();
      this.host.requestUpdate();
      const outcomeCounts = result.kind === 'space' ? d.preview.counts : result.counts;
      const outcome = result.kind === 'house' ? 'backup.house_done' : result.kind === 'space' ? 'backup.space_done' : 'backup.full_done';
      const outcomeValues = {
        spaces: String(outcomeCounts?.spaces || 0), rooms: String(outcomeCounts?.rooms || 0),
        markers: String(outcomeCounts?.markers || 0),
        refs: String(result.repaired_target_refs || 0),
      };
      if (result.kind === 'house') {
        showToast(this._toolsT('backup.house_done', outcomeValues), 'backup.house_done');
      } else {
        showToast(this.host._t(outcome as I18nKey, outcomeValues), outcome);
      }
    } catch (error: any) {
      if (!this._ownsBackupImport(request)) return;
      if (error?.code === 'conflict' && this.host._backupImportDialog?.token) {
        try {
          const current = this.host._backupImportDialog;
          const refreshed: any = await this.host.planHost.request({
            type: 'houseplan/import/revalidate', token: current.token,
            ...(current.preview?.kind === 'house' ? { transfer_kind: 'house' } : {}),
            duplicate_policy: current.duplicatePolicy,
          });
          if (!this._ownsBackupImport(request)) return;
          this.host._backupImportDialog = {
            ...current,
            preview: { ...current.preview, ...refreshed.preview },
            expectedConfigRev: refreshed.expected_config_rev,
            expectedLayoutRev: refreshed.expected_layout_rev,
            confirmMissing: false,
            busy: false,
            error: this.host._t('backup.revalidated'),
          };
          return;
        } catch (refreshError: any) {
          error = refreshError;
        }
      }
      if (this._ownsBackupImport(request) && this.host._backupImportDialog) {
        this.host._backupImportDialog = { ...this.host._backupImportDialog, busy: false, error: this._backupErrorText(error, true) };
      }
    }
  }

public _renderBackupExportDialog(): TemplateResult {
    const d = this.host._backupExportDialog!;
    const recovery = d.archive?.recovery || d.preparedJson?.recovery;
    const currentSpace = (this.host._serverCfg?.spaces || []).find((space) => space.id === this.host._space);
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this.host._presentation} data-kind="backup" .title=${this.host._t('backup.export_title')}
      icon="mdi:download" dismiss-on-scrim @hp-close=${() => this._closeBackupExport()}>
      <div class="body backupbody">
        <div class="rhint">${this.host._haHouseTransferApi === 1 ? this._toolsT('backup.house_export_hint') : this.host._t('backup.export_hint')}</div>
        ${!this.host.planHost.capabilities.installationBackup && this.host._haHouseTransferApi !== 1 ? callout({ text: this._toolsT('backup.single_space_limit') }) : nothing}
        ${this.host.planHost.capabilities.installationBackup ? html`<label class="hpf-check hpf-check-wrap srcrow"><input data-hp="field" data-field="backup-kind" data-value="full" type="radio" name="backup-kind" value="full"
          .checked=${d.kind === 'full'}
          ?disabled=${d.busy} @change=${() => this.backupTransfer.selectKind('full')} />
          <span>${this.host._t('backup.full')}</span></label>` : nothing}
        ${this.host.planHost.capabilities.planTransfer ? html`<label class="hpf-check hpf-check-wrap srcrow"><input data-hp="field" data-field="backup-kind" data-value="space" type="radio" name="backup-kind" value="space"
          .checked=${d.kind === 'space'} ?disabled=${d.busy || !currentSpace}
          @change=${() => this.backupTransfer.selectKind('space')} />
          <span>${currentSpace
            ? this.host._t('backup.current_space_title', { title: currentSpace.title || currentSpace.id })
            : this.host._t('backup.no_current_space')}</span></label>` : nothing}
        ${d.kind === 'space' && currentSpace && this.host.planHost.capabilities.installationBackup ? html`<label class="hpf-check hpf-check-wrap srcrow backupplanonly">
          <input data-hp="field" data-field="backup-plan-only" type="checkbox" .checked=${d.planOnly} ?disabled=${d.busy}
            @change=${(event: Event) => {
              this.backupTransfer.selectKind('space');
              this.host._backupExportDialog = {
                ...this.host._backupExportDialog!, planOnly: (event.target as HTMLInputElement).checked,
              };
            }} />
          <span><b>${this.host._t('backup.plan_only')}</b><small>${this.host._t('backup.plan_only_hint')}</small></span>
        </label>` : nothing}
        ${this.host.planHost.capabilities.planTransfer && this.host._haHouseTransferApi === 1 ? html`<label class="hpf-check hpf-check-wrap srcrow backuphouse"><input
          data-hp="field" data-field="backup-kind" data-value="house" type="radio" name="backup-kind" value="house"
          .checked=${d.kind === 'house'} ?disabled=${d.busy || !(this.host._serverCfg?.spaces?.length)}
          @change=${() => this.backupTransfer.selectKind('house')} />
          <span><b>${this._toolsT('backup.house')}</b><small>${this._toolsT('backup.house_hint')}</small></span>
        </label>` : nothing}
        ${d.kind === 'full' ? html`<div class="rhint">${this._toolsT(this.host.planHost.environment.permissions.admin ? 'backup.zip_format' : 'backup.json_legacy')}</div>` : nothing}
        ${this.backupTransfer.renderSummary((key, values) => this._toolsT(key, values), d.archive)}
        ${this.backupTransfer.renderRecovery((key, values) => this._toolsT(key, values), recovery, true)}
        ${callout({ className:'backupwarn', kind:'warning', role:'note', body:html`${d.kind === 'house' ? this._toolsT('backup.house_privacy') : d.kind === 'full' && this.host.planHost.environment.permissions.admin ? this._toolsT('backup.zip_privacy_warning') : this.host._t('backup.privacy_warning')}` })}
        ${d.error ? html`${callout({ className:'backuperror', kind:'danger', role:'alert', body:html`${d.error}` })}` : nothing}
      </div>
      <div class="row" slot="footer">
        <button class="btn ghost" autofocus data-hp="dialog-cancel" @click=${() => this._closeBackupExport()}>${this.host._t('btn.cancel')}</button>
        <span class="spacer"></span>
        <button class="btn on" data-hp="dialog-confirm" ?disabled=${d.busy || (d.kind === 'space' && !currentSpace) || (d.kind === 'house' && !this.host._serverCfg?.spaces?.length)}
          @click=${() => this._runBackupExport()}>
          <ha-icon icon="mdi:download"></ha-icon>${d.busy ? this._toolsT('backup.zip_preparing') : recovery?.total ? this._toolsT('backup.recovery.download') : d.archive && !d.archive.complete ? this._toolsT('backup.zip_download_incomplete') : this.host._t('backup.download')}
        </button>
      </div>
    </hp-dialog>`;
  }

public _renderBackupImportDialog(): TemplateResult {
    type ContentItem = { kind?: string; url: string; state?: string };
    const d = this.host._backupImportDialog!;
    const p = d.preview;
    const droppedLinks = Math.max(0, (p?.dropped_marker_links || 0)
      - (p?.recovery?.counts?.controls || 0) - (p?.recovery?.counts?.value || 0));
    const decorContent = ((p?.content || []) as ContentItem[])
      .filter((item) => item.kind === 'decor_asset');
    const decorAssetCount = new Set(decorContent.map((item) => item.url)).size;
    const missingDecor = decorContent.filter((item) => item.state === 'missing_preserved');
    const missingDecorAssetCount = new Set(missingDecor.map((item) => item.url)).size;
    const counts = p?.counts || {};
    const draftMigration = p?.migration || {};
    const report = p?.reference_report || {};
    const sum = (values: any): number => Object.values(values || {}).reduce(
      (total: number, value: any) => total + (Number(value) || 0), 0,
    );
    const allReportRows: Array<[
      'incoming_remapped' | 'target_repaired' | 'preserved_unresolved'
      | 'collisions' | 'dropped_links' | 'bounded_lineages',
      number,
    ]> = [
      ['incoming_remapped', sum(report.remapped?.incoming)],
      ['target_repaired', sum(report.remapped?.target)],
      ['preserved_unresolved', sum(report.preservedUnresolved)],
      ['collisions', sum(report.collisions)],
      ['dropped_links', sum(report.droppedIncomingLinks)],
      ['bounded_lineages', Number(report.boundedLineages) || 0],
    ];
    const reportRows = allReportRows.filter(([, value]) => value > 0);
    // #1033: openings whose host no longer held them were repaired, not refused.
    const repairs = p?.opening_repairs || {};
    const rehostedOpenings = Number(repairs.rehosted) || 0;
    const detachedOpenings = Number(repairs.detached) || 0;
    const keptOffWalls = detachedOpenings + (Number(repairs.legacy_detached) || 0);
    const repairExamples: Array<Record<string, string>> = Array.isArray(repairs.examples) ? repairs.examples : [];
    const detachedWorkstations = Number(p?.workstation_repairs?.detached) || 0;
    const houseWarnings = (p?.warnings || []).filter((warning: {code?: string}) => warning.code !== 'workstations_detached');
    const house = p?.kind === 'house';
    const zipIncomplete = !!(p?.archive && !p.archive.complete) || !!(house && !p.complete);
    const contentConfirm = zipIncomplete || ((p?.content || []) as ContentItem[])
      .some((item) => item.state === 'detach_required' || item.state === 'missing_preserved');
    const contentConfirmText = house ? this._toolsT('backup.house_confirm_missing') : zipIncomplete ? this._toolsT('backup.zip_confirm_incomplete')
      : this.host._t(missingDecor.length ? 'backup.confirm_missing_images' : 'backup.confirm_detach');
    const confirmText = detachedOpenings && !contentConfirm ? this._toolsT('backup.confirm_openings')
      : detachedOpenings ? `${contentConfirmText} ${this._toolsT('backup.confirm_openings')}` : contentConfirmText;
    return html`<hp-dialog form-shell settings-layout compact class="ui-dialog" .hass=${this.host._presentation} data-kind="backup" .title=${this.host._t('backup.import_title')}
      icon="mdi:upload" wide dismiss-on-scrim @hp-close=${() => this._closeBackupImport()}>
      <div class="body backupbody" aria-busy=${d.busy ? 'true' : 'false'}>
        ${!this.host.planHost.capabilities.installationBackup && this.host._haHouseTransferApi !== 1 ? callout({ text: this._toolsT('backup.single_space_limit') }) : nothing}
        ${p?.agent_floor ? renderDraftGeometry(p.agent_floor) : nothing}
        <div class="backupfile hpf-reading-entry"><b>${d.filename}</b><span>${(d.size / 1024).toFixed(1)} KB</span></div>
        ${d.busy && !p ? html`<div class="rhint" role="status" aria-live="polite">${this.host._t('backup.reading')}</div>` : nothing}
        ${d.error ? html`${callout({ className:'backuperror', kind:'danger', role:'alert', body:html`${d.error}` })}` : nothing}
        ${p ? html`
          <div class="backupsummary hpf-reading-entry">
            <b>${house ? this._toolsT('backup.house') : this.host._t(p.kind === 'full' ? 'backup.full' : 'backup.current_space')}</b>
            ${p.plan_only ? html`<span class="backupplanonlystatus hpf-tag">${this.host._t('backup.plan_only_preview')}</span>` : nothing}
            ${house ? nothing : html`<span>${this.host._t(p.source === 'same' ? 'backup.same_source' : 'backup.foreign_source')}</span>`}
            <span>${this.host._t('backup.created', { value: p.created_at || '—' })}</span>
            <span>${this.host._t('backup.versions', {
              card: p.card_version || '—', integration: p.integration_version || '—',
              model: String(p.model_version ?? '—'),
            })}</span>
          </div>
          ${this.backupTransfer.renderSummary((key, values) => this._toolsT(key, values), p.archive as ArchiveSummary | undefined, true)}
          ${this.backupTransfer.renderRecovery((key, values) => this._toolsT(key, values), p.recovery)}
          <div class="backupcounts">
            <span>${this.host._t('backup.count_spaces', { n: p.kind === 'full'
              ? `${p.current_counts?.spaces || 0} → ${counts.spaces || 0}` : String(counts.spaces || 0) })}</span>
            <span>${this.host._t('backup.count_rooms', { n: p.kind === 'full'
              ? `${p.current_counts?.rooms || 0} → ${counts.rooms || 0}` : String(counts.rooms || 0) })}</span>
            <span>${this.host._t('backup.count_walls', { n: p.kind === 'full'
              ? `${p.current_counts?.walls || 0} → ${counts.walls || 0}` : String(counts.walls || 0) })}</span>
            <span>${this.host._t('backup.count_openings', { n: p.kind === 'full'
              ? `${p.current_counts?.openings || 0} → ${counts.openings || 0}` : String(counts.openings || 0) })}</span>
            <span>${this.host._t('backup.count_decor', { n: p.kind === 'full'
              ? `${p.current_counts?.decor || 0} → ${counts.decor || 0}` : String(counts.decor || 0) })}</span>
            <span>${this.host._t('backup.count_markers', { n: p.kind === 'full'
              ? `${p.current_counts?.markers || 0} → ${counts.markers || 0}` : String(counts.markers || 0) })}</span>
            <span>${this.host._t('backup.count_layout', { n: p.kind === 'full'
              ? `${p.current_counts?.layout || 0} → ${counts.layout || 0}` : String(counts.layout || 0) })}</span>
          </div>
          ${p.bindings ? html`<div class="rhint">${this.host._t('backup.bindings', {
            device: String(p.bindings.device || 0), entity: String(p.bindings.entity || 0),
            virtual: String(p.bindings.virtual || 0), legacy: String(p.legacy_positions || 0),
          })}</div><div class="rhint">${this.host._t('backup.binding_status', {
            active: String(p.bindings.active || 0), disabled: String(p.bindings.disabled || 0),
            missing: String(p.bindings.missing || 0),
          })}</div>` : nothing}
          ${p.missing_areas?.length ? html`${callout({ className:'backupwarn', kind:'warning', role:'note', body:html`${this.host._t('backup.missing_areas', {
            areas: p.missing_areas.join(', '),
          })}` })}` : nothing}
          ${droppedLinks ? html`${callout({ className:'backupwarn', kind:'warning', role:'note', body:html`${this.host._t('backup.dropped_marker_links', {
            n: String(droppedLinks),
          })}` })}` : nothing}
          ${rehostedOpenings ? html`<div class="rhint">${this._toolsT('backup.openings_rehosted', {
            n: String(rehostedOpenings),
          })}</div>` : nothing}
          ${keptOffWalls ? html`${callout({ className:'backupwarn', kind:'warning', role:'note', body:html`${this._toolsT('backup.openings_detached', {
            n: String(keptOffWalls),
          })}` })}` : nothing}
          ${detachedWorkstations ? callout({className:'backupwarn',kind:'warning',role:'note',
            text:this._toolsT('backup.workstations_detached',{n:String(detachedWorkstations)})}) : nothing}
          ${repairExamples.length ? html`${disclosure({ className:'backupdetails hpf-reading-block hpf-reading-padded', action:'backup-openings-details', title:this._toolsT('backup.openings_details'), content:html`<div class="backupdetailrows">${repairExamples.map((item) => html`<span>${item.space_title || item.space_id} — ${this.host._t(
              item.type === 'window' ? 'opening.window' : item.type === 'passage' ? 'opening.passage'
                : item.type === 'gate' ? 'opening.gate' : 'opening.door',
            )} (${item.opening_id})</span>`)}</div>` })}` : nothing}
          ${this.host._ledNote(p)}
          ${draftMigration.room_drafts || draftMigration.room_draft_segments ? html`
            <div class="rhint">${this.host._t('backup.room_drafts_migrated', {
              drafts: String(draftMigration.room_drafts || 0),
              segments: String(draftMigration.room_draft_segments || 0),
            })}</div>` : nothing}
          ${p.repaired_target_refs ? html`<div class="rhint">${this.host._t('backup.repaired_target_refs', {
            n: String(p.repaired_target_refs),
          })}</div>` : nothing}
          ${p.preserved_unresolved_refs ? html`
            ${callout({ className:'backupwarn', kind:'warning', role:'note', body:html`${this.host._t('backup.preserved_unresolved_refs', {
              n: String(p.preserved_unresolved_refs),
            })}<br />${this.host._t('backup.preserved_unresolved_hint')}` })}
          ` : nothing}
          ${reportRows.length ? html`${disclosure({ className:'backupdetails hpf-reading-block hpf-reading-padded', action:'backup-import-details', title:this.host._t('backup.import_details'), content:html`<div class="backupdetailrows">
              ${reportRows.map(([key, value]) => html`<span>${this.host._t(
                `backup.import_detail.${key}`, { n: String(value) },
              )}</span>`)}
              ${(report.examples || []).slice(0, 8).map((item: { owner: unknown; reference: unknown }) => html`
                <code>${item.owner} → ${item.reference}</code>
              `)}
            </div>` })}` : nothing}
          ${house ? html`<div class="backupsummary hpf-reading-entry">
            <b>${this._toolsT('backup.house_floors')}</b>
            <ul>${(p.spaces || []).map((space: { source_title: string; title: string }) => html`<li>${space.source_title} → ${space.title}</li>`)}</ul>
            <span>${this._toolsT('backup.zip_images_summary', { n: String(counts.images || 0) })}</span>
            ${callout({ kind:'warning', role:'note', text:this._toolsT('backup.house_target_settings') })}
            ${houseWarnings.length ? disclosure({ title:this._toolsT('backup.house_warnings'),
              content:html`<ul>${houseWarnings.map((warning: { code: string; ref?: { url: string }; target?: string }) => html`<li>${warning.code === 'dangling_stair'
                ? this._toolsT('backup.house_dangling_stair', { target: warning.target || '—' })
                : warning.code === 'orphan_roof_window'
                  ? this.host._t('roof.orphan')
                  : html`${warning.ref?.url || ''} — ${this._toolsT((`backup.zip_reason.${warning.code.slice(6)}`) as ToolsI18nKey)}`}</li>`)}</ul>` }) : nothing}
          </div>` : p.kind === 'full' ? html`
            ${callout({ className:'backupwarn', kind:'warning', role:'note', body:html`${this.host._t('backup.replace_warning')}` })}
            ${p.source === 'foreign' ? html`<div class="rhint">${this.host._t('backup.foreign_bookkeeping')}</div>` : nothing}` : html`
            <div class="backupsummary hpf-reading-entry"><b>${this.host._t('backup.final_name')}</b><span>${p.space_title}</span></div>
            <div class="rhint">${this.host._t('backup.target_settings')}</div>
            ${p.duplicates ? html`<fieldset class="backupchoices hpf-reading-block hpf-reading-padded"><legend>${this.host._t('backup.duplicates', { n: String(p.duplicates) })}</legend>
              <label class="hpf-check hpf-check-wrap"><input data-hp="field" data-field="duplicate-policy" data-value="skip" type="radio" name="duplicate-policy" .checked=${d.duplicatePolicy === 'skip'}
                @change=${() => this._setBackupDuplicatePolicy('skip')} />${this.host._t('backup.skip')}</label>
              <label class="hpf-check hpf-check-wrap"><input data-hp="field" data-field="duplicate-policy" data-value="virtual" type="radio" name="duplicate-policy" .checked=${d.duplicatePolicy === 'virtual'}
                @change=${() => this._setBackupDuplicatePolicy('virtual')} />${this.host._t('backup.virtual_copy')}</label>
            </fieldset>` : nothing}`}
          ${p.content?.length ? html`<div class="backupcontent hpf-reading-block hpf-reading-padded">
            <b>${this.host._t('backup.content')}</b>
            ${decorContent.length ? html`<span>${this.host._t('backup.decor_images_summary', {
              assets: decorAssetCount, objects: decorContent.length,
              missing: missingDecorAssetCount,
            })}</span>` : nothing}
            ${(p.content as ContentItem[]).filter((item) => item.kind !== 'decor_asset').map((item) => html`<span>${item.url} · ${this.host._t(
              item.state === 'available' ? 'backup.content_available'
                : item.state === 'external' ? 'backup.content_external'
                  : 'backup.content_detach_required',
            )}</span>`)}
          </div>` : nothing}
          ${p.confirmation_required ? html`<label class="hpf-check hpf-check-wrap srcrow backupconfirm">
            <input data-hp="field" data-field="backup-confirm-missing" type="checkbox" .checked=${d.confirmMissing}
              @change=${(e: Event) => (this.host._backupImportDialog = { ...d, confirmMissing: (e.target as HTMLInputElement).checked })} />
            <span>${confirmText}</span>
          </label>` : nothing}
        ` : nothing}
      </div>
      <div class="row" slot="footer">
        <button class="btn ghost" autofocus data-hp="dialog-cancel" @click=${() => this._closeBackupImport()}>${this.host._t('btn.cancel')}</button>
        <span class="spacer"></span>
        ${p ? html`<button class="btn ${p.kind === 'full' ? 'danger' : 'on'}" data-hp="dialog-confirm"
          ?disabled=${!this.host._canImportBackup || d.busy || (p.confirmation_required && !d.confirmMissing)} @click=${() => this._applyBackupImport()}>
          <ha-icon icon=${p.kind === 'full' ? 'mdi:database-import' : 'mdi:plus'}></ha-icon>
          ${d.busy ? '…' : house ? this._toolsT('backup.house_add') : this.host._t(p.kind === 'full' ? 'backup.replace' : 'backup.add')}
        </button>` : nothing}
      </div>
    </hp-dialog>`;
  }

public _setFillColor(key: keyof FillColors, patch: Partial<{ c: string; a: number }>): void {
    const d = this.host._settingsDialog!;
    this.host._settingsDialog = { ...d, colors: { ...d.colors, [key]: { ...d.colors[key], ...patch } } };
  }

/** #377: every UI change of the session default style flows through here —
 * the style updates instantly, the persist is debounced so a palette drag
 * produces one config write. */
public _updateDecorStyle(next: DecorStyle): void {
    this.host._decorStyle = next;
    if (this._decorStylePersistTimer !== null) window.clearTimeout(this._decorStylePersistTimer);
    this._decorStylePersistTimer = window.setTimeout(() => {
      this._decorStylePersistTimer = null;
      this._persistDecorStyle();
    }, 1000);
  }

  private _decorStylePersistTimer: number | null = null;

  /** #377: mirror the current default style into settings.decor_default_style.
   * The default itself is stored as the ABSENCE of the key; a no-op diff does
   * not touch the store. Uses the ordinary serialized write path (expected_rev). */
  private _persistDecorStyle(): void {
    const cfg = this.host._serverCfg;
    if (!cfg) return;
    const patch = decorStyleToSettings(this.host._decorStyle);
    const settings: Record<string, unknown> = { ...(cfg.settings as object) };
    const before = JSON.stringify(settings.decor_default_style ?? null);
    if (patch) settings.decor_default_style = patch;
    else delete settings.decor_default_style;
    if (JSON.stringify(settings.decor_default_style ?? null) === before) return;
    this.host._serverCfg = { ...cfg, settings } as typeof cfg;
    this._saveConfig();
  }

  public async _saveSettingsDialog(options: { keepOpen?: boolean } = {}): Promise<boolean> {
    const showToast = captureToast(this.host);
    const d = this.host._settingsDialog;
    if (!d || d.busy || !this.host._canEdit || this.host._kiosk) return false;
    if (generalProblems(d).length) return false;
    const owner = dialogSession(this.host, 'settings');
    const contextCurrent = this.host._configWriteGuard?.() ?? (() => true);
    const authority = this.host.planHost.authorityKey;
    const revision = this.host.planHost.writeAuthorityRevision;
    this.host._settingsDialog = { ...d, busy: true };
    let attempt: OptimisticAttempt<ServerConfig> | null = null;
    try {
      const cfg = this.host._serverCfg!;
      const isDefault = JSON.stringify(d.colors) === JSON.stringify(DEFAULT_FILL_COLORS);
      let settings: ServerConfig['settings'] & Record<string, unknown> = { ...cfg.settings };
      if (isDefault) delete settings.fill_colors;
      else settings.fill_colors = d.colors;
      const cm = this.host._imperial ? d.glowRadius * 30.48 : d.glowRadius * 100;
      if (Number.isFinite(cm) && cm > 0 && Math.round(cm) !== 300) settings.glow_radius_cm = Math.round(cm);
      else delete settings.glow_radius_cm;
      if (d.bgColor) settings.bg_color = d.bgColor;
      else delete settings.bg_color;
      // Legacy absence means static; new installations/spaces materialise daynight.
      if (d.northDeg !== null && Number.isInteger(d.northDeg) && d.northDeg >= 0 && d.northDeg <= 359)
        settings.north_deg = d.northDeg;
      else delete settings.north_deg;
      settings.bg_mode = d.bgMode;
      if (d.sunRays) settings.sun_rays = true;
      else delete settings.sun_rays;
      settings.sun_ray_origin = d.sunRayOrigin;
      if (d.showRoomTooltip) delete settings.show_room_tooltip;
      else settings.show_room_tooltip = false;
      writeDeviceBatterySetting(settings, d.deviceBattery);
      writeGlobalSignalVisibility(settings, d.showLqi);
      if (d.volumetricView) settings.volumetric_view = true;
      else delete settings.volumetric_view;
      if (d.centerSummary) settings.center_summary = true;
      else delete settings.center_summary;
      writeMoonSetting(settings, d.moon);
      const radarSettings = settings.radar;
      if (!radarSettings || radarSettings.version == null || radarSettings.version === 1) {
        settings.radar = { ...(radarSettings || {}), version: 1 };
        if (d.radarShowLive) delete settings.radar.show_live;
        else settings.radar.show_live = false;
      }
      settings = writeZigbeeTopologySettings(settings, d.zigbeeTopology);
      if (d.externalScreens !== undefined) settings.external_screens = structuredClone(d.externalScreens);
      const nextConfig = { ...normalizeRoomAppearance(cfg), settings };
      attempt = this.host._adoption.beginOptimistic(cfg, nextConfig);
      this.host._serverCfg = nextConfig;
      await this._saveConfigNow(attempt, contextCurrent, contextCurrent, showToast);
      if (!contextCurrent()) return false;
      if (!d.showRoomTooltip && this.host._tip?.room) this.host._tip = null;
      const current = !!this.host._settingsDialog && dialogSession(this.host, 'settings') === owner
        && this.host.planHost.authorityKey === authority && this.host.planHost.writeAuthorityRevision === revision;
      if (current) {
        if (options.keepOpen) {
          acceptGeneralBaseline(this.host, d, owner);
          this.host._settingsDialog = { ...this.host._settingsDialog!, busy: false };
        } else {
          forgetGeneralBaseline(this.host); // #1113 approved Save uses the shared animated exit.
          this.host._settingsDialog = null;
        }
      }
      this.host.requestUpdate();
      showToast(this.host._t('gs.saved'), 'gs.saved');
      return current && this.host._canEdit && !this.host._kiosk;
    } catch (e: any) {
      // Esc may close the dialog in flight; the toast must still fire (audit L3).
      if (!contextCurrent()) return false;
      // Never overwrite an authoritative conflict reload or newer edit (#439).
      if (attempt) this.host._rollbackOptimistic(attempt);
      if (this.host._settingsDialog && dialogSession(this.host, 'settings') === owner)
        this.host._settingsDialog = { ...this.host._settingsDialog, busy: false };
      if (!isGeometryCleanupRefusal(e)) showToast(this.host._t('toast.error', { err: this.host._errText(e) }), 'toast.error');
      return false;
    }
  }

public _boolInput(checked: boolean, onChange: (v: boolean) => void, disabled: boolean, fieldId: string): TemplateResult {
    const h = (e: Event) => onChange(!!(e.target as HTMLInputElement).checked);
    return customElements.get('ha-switch')
      ? html`<ha-switch data-hp="field" data-field=${fieldId} .checked=${checked} .disabled=${disabled} ?disabled=${disabled} @change=${h}></ha-switch>`
      : html`<input data-hp="field" data-field=${fieldId} type="checkbox" .checked=${checked} ?disabled=${disabled} @change=${h} />`;
  }

public _rangeInput(
    min: number, max: number, step: number, value: number,
    onInput: (v: number) => void, disabled = false, ariaLabel?: string, fieldId?: string,
  ): TemplateResult {
    const h = (e: Event) => {
      const n = Number((e.target as HTMLInputElement).value);
      if (Number.isFinite(n)) onInput(n);
    };
    return customElements.get('ha-slider')
      ? html`<ha-slider data-hp="field" data-field=${fieldId} .min=${min} .max=${max} .step=${step} .value=${value}
          .disabled=${disabled} aria-label=${ariaLabel || nothing} @input=${h} @change=${h}></ha-slider>`
      : html`<input data-hp="field" data-field=${fieldId} type="range" min=${min} max=${max} step=${step} .value=${String(value)}
          ?disabled=${disabled} aria-label=${ariaLabel || nothing} @input=${h} />`;
  }

public _renderSettingsDialog(): TemplateResult { return renderGeneralSettingsDialog.call(this); }

public _openRulesDialog = (): void => {
    if (!this.host.planHost.capabilities.devices) return;
    if (!this.properties.beforeIntent(() => this._openRulesDialog(), true)) return;
    if (!this.host._norm) return;
    const custom = this.host._settings.icon_rules;
    const rules = (custom && custom.length ? custom : DEFAULT_ICON_RULES).map((r) => ({ ...r }));
    this.host._rulesDialog = { rules, test: '', busy: false };
  };

public _rulesSet(rules: IconRule[]): void {
    this.host._rulesDialog = { ...this.host._rulesDialog!, rules };
  }

public async _saveRules(): Promise<void> {
    const showToast = captureToast(this.host);
    const dlg = this.host._rulesDialog;
    if (!dlg || dlg.busy) return;
    const cleaned = dlg.rules.filter((r) => r.pattern.trim() && r.icon.trim());
    this.host._rulesDialog = { ...dlg, busy: true };
    try {
      const cfg = this.host._serverCfg!;
      const isDefault = JSON.stringify(cleaned) === JSON.stringify(DEFAULT_ICON_RULES);
      const settings: any = { ...cfg.settings };
      if (isDefault) delete settings.icon_rules;
      else settings.icon_rules = cleaned;
      this.host._serverCfg = { ...cfg, settings };
      await this._saveConfigNow(null, undefined, undefined, showToast);
      this.host._rulesDialog = null;
      this.host._regSignature = '';
      this.host._maybeRebuildDevices();
      showToast(this.host._t('rules.saved'), 'rules.saved');
    } catch (e: any) {
      // audit L3: the dialog may have been closed (Esc) while the save was
      // in flight — spreading null yields a truthy husk and the renderer
      // then crashes, blanking the whole card. The toast below is the
      // only remaining signal, so it must still fire.
      if (this.host._rulesDialog) this.host._rulesDialog = { ...this.host._rulesDialog, busy: false };
      if (!isGeometryCleanupRefusal(e)) showToast(this.host._t('toast.error', { err: this.host._errText(e) }), 'toast.error');
    }
  }

public _renderRulesDialog(): TemplateResult {
    ensureSettingsDialogStyles(this.host);
    const d = this.host._rulesDialog!;
    const compiled = compileIconRules(d.rules);
    const testIcon = d.test.trim() ? iconFor(d.test, '', compiled) : null;
    const move = (i: number, delta: number) => {
      const r = [...d.rules];
      const j = i + delta;
      if (j < 0 || j >= r.length) return;
      [r[i], r[j]] = [r[j], r[i]];
      this._rulesSet(r);
    };
    return html`<hp-dialog .hass=${this.host._presentation} class="ui-dialog rules-dialog" form-shell settings-layout data-kind="rules" .title=${this.host._t('rules.title')}
      icon="mdi:shape-plus-outline" wide @hp-close=${() => (this.host._rulesDialog = null)}>
        <div class="body">
          <div class="rhint">${this.host._t('rules.hint')}</div>
          <div class="rtest">
            <input data-hp="field" data-field="icon-rules-test" class="namein" type="text" placeholder=${this.host._t('rules.test_ph')}
              .value=${d.test}
              @input=${(e: Event) => (this.host._rulesDialog = { ...d, test: (e.target as HTMLInputElement).value })} />
            ${testIcon ? html`<ha-icon icon=${testIcon}></ha-icon><span class="rtesticon">${testIcon}</span>` : nothing}
          </div>
          ${d.rules.map((r, i) => {
            const bad = r.pattern.trim() !== '' && !isValidPattern(r.pattern);
            return html`<div class="rrow hpf-reading-row hpf-reading-entry">
              <input data-hp="field" data-field="icon-rule-pattern" class="namein rpat ${bad ? 'bad' : ''}" type="text"
                placeholder=${this.host._t('rules.pattern_ph')}
                title=${bad ? this.host._t('rules.invalid') : ''}
                .value=${r.pattern}
                @input=${(e: Event) => {
                  const rules = [...d.rules];
                  rules[i] = { ...r, pattern: (e.target as HTMLInputElement).value };
                  this._rulesSet(rules);
                }} />
              <input data-hp="field" data-field="icon-rule-icon" class="namein ricon" type="text" placeholder=${this.host._t('rules.icon_ph')}
                .value=${r.icon}
                @input=${(e: Event) => {
                  const rules = [...d.rules];
                  rules[i] = { ...r, icon: (e.target as HTMLInputElement).value };
                  this._rulesSet(rules);
                }} />
              <ha-icon class="rprev" icon=${r.icon || 'mdi:chip'}></ha-icon>
              <button data-hp="action" data-action="icon-rule-up" data-value=${i} type="button" class="btn hpf-action-icon ract" aria-label=${this.host._t('btn.up')}
                @click=${() => move(i, -1)}><ha-icon icon="mdi:arrow-up"></ha-icon></button>
              <button data-hp="action" data-action="icon-rule-down" data-value=${i} type="button" class="btn hpf-action-icon ract" aria-label=${this.host._t('btn.down')}
                @click=${() => move(i, 1)}><ha-icon icon="mdi:arrow-down"></ha-icon></button>
              <button data-hp="action" data-action="icon-rule-delete" data-value=${i} type="button" class="btn danger hpf-action-icon ract del" aria-label=${this.host._t('btn.delete')}
                @click=${() => this._rulesSet(d.rules.filter((_, j) => j !== i))}><ha-icon icon="mdi:close"></ha-icon></button>
            </div>`;
          })}
          <button data-hp="action" data-action="icon-rule-add" class="btn ghost" @click=${() => this._rulesSet([...d.rules, { pattern: '', icon: '' }])}>
            <ha-icon icon="mdi:plus"></ha-icon>${this.host._t('rules.add')}
          </button>
        </div>
        <div class="row" slot="footer">
          <button data-hp="action" data-action="icon-rules-reset" class="btn ghost" @click=${() => this._rulesSet(DEFAULT_ICON_RULES.map((r) => ({ ...r })))}>
            ${this.host._t('rules.reset')}
          </button>
          <span class="spacer"></span>
          <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._rulesDialog = null)}>${this.host._t('btn.cancel')}</button>
          <button class="btn on" data-hp="dialog-confirm" @click=${() => this._saveRules()} ?disabled=${d.busy}>
            <ha-icon icon="mdi:check"></ha-icon>${d.busy ? '…' : this.host._t('btn.save')}
          </button>
        </div>
    </hp-dialog>`;
  }

public _renderVacSection(dlg: any): TemplateResult | typeof nothing {
    return renderVacuumSettingsSection(this,dlg,key=>this._toolsT(key));
  }

public _vacMapId(d: DevItem, tele: { mapId: string }, planHass = this.host._planHass): string {
    // #358: the View card owns map-id resolution — it runs inside willUpdate
    // for every vacuum with telemetry on tabs that never load this runtime.
    return this.host._vacMapId(d, tele, planHass);
  }

public _vacSaveMatrix(
    markerId: string, source: string, mapId: string, matrix: Affine, routeId = '',
  ): Promise<boolean> {
    return saveVacuumMatrix(this, markerId, source, mapId, matrix, routeId);
  }

public _vacPlanRoomAnchors(spaceId: string | null | undefined): Array<{
    name: string; cx: number; cy: number;
  }> {
    return (this.host._spaceModelById(spaceId)?.rooms || [])
      // HP-1540-04: legacy rectangle rooms (x/y/w/h) are still first-class;
      // roomPoly() gives the same outline the renderer uses for them.
      .map((room) => ({ room, poly: roomPoly(room) }))
      .filter(({ room, poly }: any) => room.name && poly)
      .map(({ room, poly }: any) => {
        const centroid = areaCentroid(poly);
        return centroid ? { name: String(room.name), cx: centroid[0], cy: centroid[1] } : null;
      })
      .filter(Boolean) as Array<{ name: string; cx: number; cy: number }>;
  }

public async _vacAutoCalibrate(d: DevItem): Promise<void> {
    const showToast = captureToast(this.host);
    if (this.host._markerDialog?.busy) return;
    const src = this.host._vacSource(d);
    const tele = src ? readVacTelemetry(this.host.planHost.environment.states[src]?.attributes) : null;
    if (!src || !tele || tele.rooms.length < 3) {
      showToast(this.host._t('vac.autocal_no_rooms'), 'vac.autocal_no_rooms');
      return;
    }
    const mapId = this._vacMapId(d, tele);
    const target = calibrationTarget(d.id, d.marker?.vacuum ?? null, d.space, src, mapId);
    const res = autoCalibrate(tele.rooms, this._vacPlanRoomAnchors(target.space));
    if (!res) {
      showToast(this.host._t('vac.autocal_no_match'), 'vac.autocal_no_match');
      return;
    }
    const residualCm = vacCalibrationResidualCm(res.residual);
    if (residualCm > VAC_CALIBRATION_WARN_CM) {
      this.host._vacCalConfirm = {
        markerId: d.id, source: src, mapId, routeId: target.routeId, space: target.space, matrix: res.matrix,
        rooms: res.matched.length,
        error: formatLength(residualCm, this.host.planHost.environment.units.length === 'mi'),
      };
      return;
    }
    await saveAutomaticCalibration(this, {
      markerId: d.id, source: src, mapId, routeId: target.routeId, space: target.space,
      matrix: res.matrix, rooms: res.matched.length,
    });
  }

public _vacApplyCalibrationProposal(manual: boolean): Promise<void> {
    return applyCalibrationProposal(this, manual);
  }

public async _vacStartFit(d: DevItem, routeId = ''): Promise<void> {
    const showToast = captureToast(this.host);
    if (this.host._markerDialog?.busy) return;
    const src = this.host._vacSource(d);
    const tele = src ? readVacTelemetry(this.host._planHass?.states[src]?.attributes) : null;
    if (!src || !tele) {
      showToast(this.host._t('vac.cal_need_pos'), 'vac.cal_need_pos');
      return;
    }
    const mapId = this._vacMapId(d, tele);
    const preview = tele.mapBounds ? await loadVacuumImageFit(this, d, src, mapId) : undefined;
    if (tele.mapBounds && !preview) return;
    d = this.host._devices.find(item => item.id === d.id) || d;
    const plan = planVacuumFit(d.id, d.marker?.vacuum ?? null, {
      routeId, source: src, mapId, dockSpace: d.space, rooms: tele.rooms,
      mapBounds: preview?.bounds,
      viewBoxOf: (id) => (this.host._spaceModelById(id)?.vb as [number, number, number, number]) ?? null,
    });
    if (!plan) return;
    this.host._markerDialog = null;
    if (plan.space !== this.host._space && !this.host._commitSpace(plan.space)) return;
    this.host._vacFit = { markerId: d.id, source: src, mapId, routeId: plan.routeId,
      p: plan.params, drag: null, ...(preview ? { preview } : {}) };
  }

public _vacFitSave(): Promise<void> {
    if (!vacuumImageFitCurrent(this)) return Promise.resolve();
    return saveManualCalibration(this, fitMatrix);
  }

public _vacFitTurn(patch: Partial<FitParams>): void {
    const f = this.host._vacFit;
    if (!f || f.busy) return;
    const tele = readVacTelemetry(this.host._planHass?.states[f.source]?.attributes);
    const c = f.preview || tele?.mapBounds ? vacuumFitCentre(tele, f.preview) : this._vacGhostCentre(tele?.rooms || []);
    const next = { ...f.p, ...patch } as FitParams;
    this.host._vacFit = { ...f, p: reanchorFit(next, f.p, c[0], c[1]) };
  }

public _vacGhostCentre(rooms: VacRoom[]): VacPt {
    const xs: number[] = [], ys: number[] = [];
    for (const r of rooms) {
      xs.push(r.x0 ?? r.cx, r.x1 ?? r.cx);
      ys.push(r.y0 ?? r.cy, r.y1 ?? r.cy);
    }
    if (!xs.length) return [0, 0];
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  }

public _vacDelta(view: { w: number; h: number }, dxPx: number, dyPx: number): VacPt {
    const st = this.host._stageEl;
    const w = st?.clientWidth || 1, h = st?.clientHeight || 1;
    return this.host._planScreenDelta((dxPx / w) * view.w, (dyPx / h) * view.h);
  }

public _vacFitPointer(ev: PointerEvent, view: { x: number; y: number; w: number; h: number }): void {
    const f = this.host._vacFit;
    if (!f) return;
    ev.stopPropagation();
    if (f.busy) return;
    if (ev.type === 'pointerdown') {
      const t = ev.target as HTMLElement;
      const corner = t.getAttribute?.('data-corner');
      try {
        (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId);
      } catch { /* synthetic pointers (tests) have no active id — capture is a nicety */ }
      this.host._vacFit = { ...f, drag: corner
        ? { kind: 'scale', sx: ev.clientX, sy: ev.clientY, p0: { ...f.p },
            fx: Number(corner.split(',')[0]), fy: Number(corner.split(',')[1]) }
        : { kind: 'move', sx: ev.clientX, sy: ev.clientY, p0: { ...f.p }, fx: 0, fy: 0 } };
      return;
    }
    const d = f.drag;
    if (!d) return;
    if (ev.type === 'pointermove') {
      const [dx, dy] = this._vacDelta(view, ev.clientX - d.sx, ev.clientY - d.sy);
      if (d.kind === 'move') {
        this.host._vacFit = { ...f, p: { ...d.p0, ox: d.p0.ox + dx, oy: d.p0.oy + dy } };
      } else {
        // corner-stretch: uniform scale about the OPPOSITE corner (fx, fy —
        // the fixed corner in robot coords), like a graphics-editor frame
        const tele = readVacTelemetry(this.host._planHass?.states[f.source]?.attributes);
        const c = f.preview || tele?.mapBounds ? vacuumFitCentre(tele, f.preview) : this._vacGhostCentre(tele?.rooms || []);
        const m0 = fitMatrix(d.p0);
        const [gx, gy] = applyAffine(m0, c[0], c[1]);
        const [px0, py0] = applyAffine(m0, d.fx, d.fy);
        const span0 = Math.hypot(gx - px0, gy - py0) || 1;
        // distance change of the dragged corner (opposite of fixed) from centre
        const [cx0, cy0] = [2 * gx - px0, 2 * gy - py0];
        const span1 = Math.hypot(cx0 + dx * 2 - px0, cy0 + dy * 2 - py0) / 2;
        const k = Math.max(0.05, span1 / span0);
        const next = { ...d.p0, s: d.p0.s * k } as FitParams;
        this.host._vacFit = { ...f, p: reanchorFit(next, d.p0, d.fx, d.fy) };
      }
      return;
    }
    if (ev.type === 'pointerup' || ev.type === 'pointercancel') {
      this.host._vacFit = { ...f, drag: null };
    }
  }

public _renderVacFit(view: { x: number; y: number; w: number; h: number }): TemplateResult | typeof nothing {
    return renderVacuumFitOverlay(this, view);
  }

public _resetRoomDialogFields(): void {
    this.host._roomEditId = null;
    this.host._roomFill = '';
    this.host._roomCustomFill = null;
    this.host._roomNameColor = null;
    this.host._roomTempMin = ''; this.host._roomTempMax = '';
    this.host._roomTempSrc = '';
    this.host._roomHumSrc = '';
    this.host._roomCo2Src = '';
    this.host._roomSunTransparent = false;
    this.host._roomSrcOpen = null;
    this.host._roomSrcFilter = '';
    this.host._roomNameScale = 1;
    this.host._roomLabelScale = 1;
  }

public _openRoomEdit(r: RoomCfg): void {
    if (!this.properties.beforeIntent(() => {
      const current = this.host._spaceModel()?.rooms.find(room => room.id === r.id);
      if (current) this._openRoomEdit(current);
    }, true)) return;
    if (!r.id) return;
    this.host._roomEditId = r.id;
    this.host._nameSel = r.name || '';
    this.host._areaSel = r.area || '';
    this.host._roomFill = (roomStoredDataFill(r.settings) || '') as typeof this.host._roomFill;
    // #581: a colour stored without the room's own custom mode is an orphan and stays out of the draft
    const rawCustom = this.host._roomFill === 'custom' ? r.settings?.custom_fill : null;
    this.host._roomCustomFill = rawCustom && typeof rawCustom === 'object'
      ? customFillOf(rawCustom, spaceDisplayOf(this.host._curSpaceCfg).customFill) : null;
    this.host._roomNameColor = r.settings?.name_color ? { ...r.settings.name_color } : null;
    [this.host._roomTempMin, this.host._roomTempMax] = roomTempThresholdInputValues(r.settings);
    this.host._roomTempSrc = r.settings?.temp_source || '';
    this.host._roomHumSrc = r.settings?.hum_source || '';
    this.host._roomCo2Src = r.settings?.co2_source || '';
    this.host._roomSunTransparent = r.settings?.sun_transparent === true;
    this.host._roomNameScale = clampScale(r.settings?.name_scale);
    this.host._roomLabelScale = clampScale(r.settings?.label_scale);
    this.host._roomSrcOpen = null;
    this.host._roomSrcFilter = '';
    this.host._roomDialog = true;
    rememberRoomBaseline(this.host); // #600 К10: Save только при изменениях
  }

public _roomSettingsFromDialog(): RoomCfg['settings'] {
    const st: any = {};
    if (this.host._roomFill) st.fill_mode = this.host._roomFill;
    if (this.host._roomFill === 'custom' && this.host._roomCustomFill) st.custom_fill = this.host._roomCustomFill; // #581
    if (this.host._roomNameColor) st.name_color = this.host._roomNameColor;
    if (this.host._roomTempSrc) st.temp_source = this.host._roomTempSrc;
    if (this.host._roomHumSrc) st.hum_source = this.host._roomHumSrc;
    if (this.host._roomCo2Src) st.co2_source = this.host._roomCo2Src;
    if (this.host._roomSunTransparent) st.sun_transparent = true;
    applyRoomTempThresholdDraft(st, this.host._roomTempMin, this.host._roomTempMax);
    if (this.host._roomNameScale !== 1) st.name_scale = this.host._roomNameScale;
    if (this.host._roomLabelScale !== 1) st.label_scale = this.host._roomLabelScale;
    return Object.keys(st).length ? st : null;
  }

public _stageOptimisticConfig(previous: ServerConfig, candidate: ServerConfig): OptimisticAttempt<ServerConfig> {
    const attempt = this.host._adoption.beginOptimistic(previous, candidate);
    this.host._serverCfg = candidate;
    return attempt;
  }
public _saveRoomEdit(): Promise<void> { return saveRoomEdit(this); }

public _roomSrcCandidates(): { value: string; label: string; sub: string }[] {
    const h = this.host._planHass;
    const removed = removedPlanBindings(this.host._markers);
    const co2 = this.host._roomSrcOpen === 'co2';
    const co2Devices = new Set<string>();
    if (co2) for (const entityId of Object.keys(h.entities || {})) {
      const deviceId = h.entities[entityId]?.device_id;
      if (typeof deviceId === 'string' && isCo2Entity(h, entityId)) co2Devices.add(deviceId);
    }
    const q = this.host._roomSrcFilter.trim().toLowerCase();
    const list: { value: string; label: string; sub: string }[] = [];
    for (const dev of Object.values<any>(h.devices)) {
      if (dev.entry_type === 'service') continue;
      if (removed.devices.has(dev.id)) continue;
      if (co2 && !co2Devices.has(dev.id)) continue;
      const name = (dev.name_by_user || dev.name || dev.id).trim();
      if (q && !name.toLowerCase().includes(q)) continue;
      list.push({ value: 'device:' + dev.id, label: name, sub: dev.model || this.host._t('marker.sub_device') });
    }
    for (const [eid, reg] of Object.entries<any>(h.entities)) {
      if (!eid.startsWith('sensor.') || reg.hidden) continue;
      if (co2 && !isCo2Entity(h, eid)) continue;
      if (isRemovedPlanEntity(h, eid, removed)) continue;
      const label = reg.name || h.states[eid]?.attributes?.friendly_name || eid;
      if (q && !(label + ' ' + eid).toLowerCase().includes(q)) continue;
      list.push({ value: 'entity:' + eid, label, sub: eid });
    }
    list.sort((a, b) => a.label.localeCompare(b.label));
    return list.slice(0, 200);
  }

public _roomSrcLabel(src: string): string {
    const i = src.indexOf(':');
    const k = src.slice(0, i);
    const ref = src.slice(i + 1);
    if (k === 'device') {
      return this.host._fullRegistryHass.devices[ref]?.name_by_user
        || this.host._fullRegistryHass.devices[ref]?.name || ref;
    }
    return this.host._fullRegistryHass.entities[ref]?.name
      || this.host.planHost.environment.states[ref]?.attributes?.friendly_name || ref;
  }

// A touch move is provisional: a second finger can still turn it into navigation.
private touchLabel: { pointerId: number; id: string; space: string; position?: DeviceLayout[string] } | null = null;
private touchLabelResize: { pointerId: number; position?: DeviceLayout[string] } | null = null;

public cancelTouchLabelGestures(): void {
    if (!this.touchLabel && !this.touchLabelResize) return;
    if (this.touchLabel && this.host._drag?.id === this.touchLabel.id) {
      this.host._endRoomLabelGesture(this.touchLabel.id, this.host._drag.labelGesture);
      this.host._drag = null;
    }
    if (this.touchLabelResize && this.host._rlResize) {
      this.host._endRoomLabelGesture(this.host._rlResize.id, this.host._rlResize.labelGesture);
      this.host._rlResize = null;
    }
    this.touchLabel = this.touchLabelResize = null;
    this.host.requestUpdate();
  }

public _labelPos(r: RoomCfg, spaceId: string, defaultPosition = false): { x: number; y: number } {
    const id = 'rl_' + (r.id || '');
    const saved = this.touchLabel?.id === id && this.touchLabel.space === spaceId
      ? this.touchLabel.position ?? this.host._layout[id] : this.host._layout[id];
    if (!defaultPosition && saved && saved.s === spaceId) {
      return { x: saved.x * NORM_W, y: saved.y * NORM_W };
    }
    // a label nobody has dragged sits at the room's CENTROID, which is not a
    // node for an odd-sized or polygonal room — put it on the nearest one
    const c = this.host._roomCenter(r).map(n => clampCanvasR(snapToGrid(n, this.host._gridPitch)));
    return { x: c[0], y: c[1] };
  }

public _labelDown(ev: PointerEvent, r: RoomCfg, spaceId: string): void {
    if (this.host._mode !== 'plan') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (r.id) this.properties.selectRoom(r.id, true);
    const id = 'rl_' + (r.id || '');
    const labelGesture = this.host._beginRoomLabelGesture(id);
    if (labelGesture === null) return;
    const p = this._labelPos(r, spaceId);
    this.host._drag = { id, sx: ev.clientX, sy: ev.clientY, ox: p.x, oy: p.y, moved: false, labelGesture };
    if (ev.pointerType === 'touch') this.touchLabel = { pointerId: ev.pointerId, id, space: spaceId };
    capturePointer(ev);
    this.host._tip = null;
  }

public _labelMove(ev: PointerEvent, r: RoomCfg, spaceId: string): void {
    const id = 'rl_' + (r.id || '');
    if (!this.host._drag || this.host._drag.id !== id) return;
    if (this.touchLabel && this.touchLabel.pointerId !== ev.pointerId) return;
    const stage = this.host._stageEl;
    if (!stage) return;
    const space = this.host._spaceModelById(spaceId);
    if (!space) return;
    const vb = space.vb;
    const rect = stage.getBoundingClientRect();
    const v = this.host._viewOr(vb);
    const [dx, dy] = this.host._planScreenDelta(
      ((ev.clientX - this.host._drag.sx) / rect.width) * v.w,
      ((ev.clientY - this.host._drag.sy) / rect.height) * v.h);
    if (Math.abs(ev.clientX - this.host._drag.sx) + Math.abs(ev.clientY - this.host._drag.sy) > 3) this.host._drag.moved = true;
    if (!this.host._drag.moved) return;
    // DEV-B58-01, and worse than the marker's: this clamped to the space's
    // STORED view_box, which for every existing plan is the old unit square.
    // A room drawn at 2.5 had a name that could not be dragged to its own room.
    const nx = clampCanvasR(this.host._drag.ox + dx);
    const ny = clampCanvasR(this.host._drag.oy + dy);
    const label = { id, space: spaceId } as DevItem;
    if (this.touchLabel?.pointerId === ev.pointerId) {
      const pos = this.host._devicePlacementForCanvas(label, nx, ny);
      this.touchLabel.position = { ...this.host._layout[id], ...pos, s: spaceId };
      this.host.requestUpdate();
    } else if (this.host._standaloneLayoutWrite) {
      const pos = this.host._devicePlacementForCanvas(label, nx, ny);
      this.host._stageRoomLabelPosition(id, { ...this.host._layout[id], ...pos, s: spaceId }, this.host._drag.labelGesture);
      this.host._persistLayout();
    } else {
      this.host._savePos(label, nx, ny);
    }
  }

public _labelUp(r: RoomCfg, ev?: PointerEvent): void {
    if (ev?.type === 'lostpointercapture' && !this.touchLabel) return;
    const id = 'rl_' + (r.id || '');
    if (!this.host._drag || this.host._drag.id !== id) return;
    if (this.touchLabel) {
      if (this.touchLabel.pointerId !== ev?.pointerId) return;
      const { position, space } = this.touchLabel;
      this.touchLabel = null;
      if (position && ev.type === 'pointerup') {
        if (this.host._standaloneLayoutWrite) {
          this.host._stageRoomLabelPosition(id, position, this.host._drag.labelGesture);
          this.host._persistLayout();
        } else {
          this.host._savePos({ id, space } as DevItem, position.x * NORM_W, position.y * NORM_W);
        }
      }
      this.host.requestUpdate();
    }
    this.host._endRoomLabelGesture(id, this.host._drag.labelGesture);
    const moved = this.host._drag.moved;
    this.host._drag = moved ? this.host._drag : null;
    if (moved) window.setTimeout(() => (this.host._drag = null), 0);
  }

public _labelScale(r: RoomCfg): number {
    const id = 'rl_' + (r.id || '');
    const k = (this.host._rlResize?.id === id ? this.touchLabelResize?.position?.k : undefined)
      ?? this.host._layout[id]?.k;
    return typeof k === 'number' && Number.isFinite(k) ? Math.min(3, Math.max(0.5, k)) : 1;
  }

public _rlResizeDown(ev: PointerEvent, r: RoomCfg, spaceId: string): void {
    if (this.host._mode !== 'plan') return;
    ev.preventDefault();
    ev.stopPropagation();
    const card = (ev.target as HTMLElement).closest('.roomlabel') as HTMLElement | null;
    if (!card) return;
    const id = 'rl_' + (r.id || '');
    const labelGesture = this.host._beginRoomLabelGesture(id);
    if (labelGesture === null) return;
    const b = card.getBoundingClientRect();
    const cx = b.left + b.width / 2;
    const cy = b.top + b.height / 2;
    const d0 = Math.max(8, Math.hypot(ev.clientX - cx, ev.clientY - cy));
    this.host._rlResize = { id, space: spaceId, k0: this._labelScale(r), cx, cy, d0, labelGesture };
    if (ev.pointerType === 'touch') this.touchLabelResize = { pointerId: ev.pointerId };
    capturePointer(ev);
  }

public _rlResizeMove(ev: PointerEvent): void {
    const rs = this.host._rlResize;
    if (!rs) return;
    if (this.touchLabelResize && this.touchLabelResize.pointerId !== ev.pointerId) return;
    const apply = (position: DeviceLayout[string]) => {
      if (!this.touchLabelResize) this.host._stageRoomLabelPosition(rs.id, position, rs.labelGesture);
      else { this.touchLabelResize.position = position; this.host.requestUpdate(); }
    };
    ev.stopPropagation();
    const dist = Math.max(8, Math.hypot(ev.clientX - rs.cx, ev.clientY - rs.cy));
    const k = Math.min(3, Math.max(0.5, rs.k0 * (dist / rs.d0)));
    const rec = this.host._layout[rs.id];
    if (!rec || this.host._standaloneLayoutWrite && rec.s !== rs.space) {
      // the card was never dragged: pin its current default position first
      const roomId = rs.id.slice(3);
      const sp = this.host._spaceModelById(rs.space);
      if (!sp) return;
      const room = sp.rooms.find((x) => x.id === roomId);
      if (!room) return;
      const p = this._labelPos(room, rs.space);

      apply({ ...rec, s: rs.space, x: p.x / NORM_W, y: p.y / NORM_W, k });
    } else {
      apply({ ...rec, k });
    }
  }

public _rlResizeUp(ev?: PointerEvent): void {
    if (ev?.type === 'lostpointercapture' && !this.touchLabelResize) return;
    const rs = this.host._rlResize;
    if (!rs) return;
    if (this.touchLabelResize) {
      if (this.touchLabelResize.pointerId !== ev?.pointerId) return;
      const { position } = this.touchLabelResize;
      this.touchLabelResize = null;
      if (position && ev.type === 'pointerup') this.host._stageRoomLabelPosition(rs.id, position, rs.labelGesture);
      this.host.requestUpdate();
    }
    this.host._endRoomLabelGesture(rs.id, rs.labelGesture);
    this.host._rlResize = null;
    this.host._persistLayout();
  }

public _renderRoomGears(space: SpaceModel, view: { x: number; y: number; w: number; h: number }) {
    this.roomGear.adoptPlan(space);
    return space.rooms.map(room => this._renderRoomGear(room, space, view, this.host._resize.dragging));
  }

private _renderRoomGear(
    r: RoomCfg, space: SpaceModel, view: { x: number; y: number; w: number; h: number }, preview: boolean,
  ): TemplateResult | typeof nothing {
    if (!r.id) return nothing;
    const polygon = roomPoly(r);
    const c = preview ? this.roomGear.previewCenter(r, polygon, space.id) : this.roomGear.center(r, polygon, space.id);
    if (!c) return nothing;
    const [left, top] = this.host._framePercent(c, view);
    const dragging = this.roomGear.dragging(this.roomGear.key(r.id, space.id));
    return html`<button class="rlgearbtn ${dragging ? 'dragging' : ''}"
      data-hp="room-settings" data-room=${r.id}
      style="left:${left}%;top:${top}%${this.host._markup ? '' : ';display:none'}"
      ?inert=${!this.host._markup} aria-hidden=${this.host._markup ? nothing : 'true'}
      data-hp-tooltip=${this.host._t('room.settings_title')} aria-label=${this.host._t('room.settings_title')}
      @pointerdown=${(e: PointerEvent) => {
        if (!this.host._roofWindows.captureRoomGearPointer(e)) this.roomGear.pointerDown(e, r);
      }}
      @pointermove=${(e: PointerEvent) => this.roomGear.pointerMove(e)}
      @pointerup=${(e: PointerEvent) => this.roomGear.pointerUp(e)}
      @pointercancel=${(e: PointerEvent) => this.roomGear.pointerCancel(e)}
      @lostpointercapture=${(e: PointerEvent) => this.roomGear.pointerCancel(e)}
      @click=${(e: MouseEvent) => {
        if (!this.host._roofWindows.consumeRoomGearClick(e)) this.roomGear.click(e, r);
      }}>
      <ha-icon icon="mdi:cog-outline"></ha-icon>
      <span class="rlgeartext">${this.host._t('room.settings_short')}</span>
    </button>`;
  }

public _alignCandidates(): number[][] {
    const out: number[][] = [];
    const spm = this.host._spaceModel();
    if (this.host._markup) {
      if (!spm) return out;
      if (this.host._drag?.id.startsWith('rl_')) {
        // room-card drag: centers of the OTHER room cards
        const dragged = this.host._drag.id.slice(3);
        for (const r of spm.rooms) {
          if (!r.name || r.id === dragged) continue;
          const p = this._labelPos(r, this.host._space);
          out.push([p.x, p.y]);
        }
        return out;
      }
      // drawing: room vertices + current path/split points
      for (const r of spm.rooms) {
        const poly = roomPoly(r);
        if (poly) for (const p of poly) out.push(p);
      }
      if (this.host._tool === 'draw') for (const p of this.host._path) out.push(p);
      if (this.host._tool === 'split' && this.host._splitSel?.pts) for (const p of this.host._splitSel.pts) out.push(p);
      return out;
    }
    if (this.host._mode === 'devices') {
      // other icons of this space only (owner's decision)
      //
      // #400: the dragged marker is excluded by `_deviceDrag`, not `_drag`.
      // Device dragging moved into its own state with #74, and `_drag` is
      // null in this mode — so the marker being moved was listed among its
      // own alignment candidates. Nothing looked wrong because a point always
      // matches itself within tolerance: the guide was drawn from the marker
      // to itself and is indistinguishable from an honest one.
      const draggedId = this.host._deviceDrag?.id ?? this.host._drag?.id;
      for (const d of positionableIconMarkers(this.host._renderDevices, this.host._space,
          ledStripsByMarker(spm), draggedId)) {
        const p = this.host._pos(d);
        out.push([p.x, p.y]);
      }
      return out;
    }
    if (this.host._mode === 'decor') {
      const movingId = this.host._decorMove?.id;
      out.push(...this._decorSnapGeometry(movingId).points);
      if (this.host._decorDraft) out.push(this.host._decorDraft.a);
      return out;
    }
    return out;
  }

/** #873: the equal-spacing magnet of a device gesture; the markers are fixed here, at its start. */
public _deviceContact(d: DevItem, canonical: (x: number, y: number) => { x: number; y: number }): DeviceContactMagnet | null {
    const scene = this.host._deviceContacts?.scene, marker = scene?.shapes.get(d.id)?.marker;
    return scene && marker ? new DeviceContactMagnet(scene, marker, canonical) : null;
}
public _deviceContactKey(e: KeyboardEvent): void { deviceContactAlt(this.host,e,()=>this._flushPointerMove('device')); }

public _deviceSpacing(d: DevItem, place: (x: number, y: number) => DevicePlacement): SpacingMagnet<DevicePlacement> {
    const space = this.host._spaceModel();
    const size = this.host._config?.icon_size ?? 2.5; // the card's rule: above 8 is the default
    const k = this.host._norm ? NORM_W : 1;
    return new SpacingMagnet(spacingMarkers(this.host._renderDevices, d, ledStripsByMarker(space), (o) => this.host._pos(o)),
      (x, y) => {
        const p = place(x, y);
        return { p, x: p.x * k, y: p.y * k };
      },
      // half a marker shell (101.5/80 of the core): the dimension line clears it
      effectiveDeviceBaseSize(size > 8 ? 2.5 : size) / 100 * iconUnit(space!) * 0.634375,
      (x, y) => {
        const p = this.host._devicePlacementForCanvas(d, x, y, true);
        return { p, x: p.x * k, y: p.y * k };
      });
}

public _renderAlignGuides(): TemplateResult {
    const contactGuide = renderDeviceContactGuide(this.host);
    if (contactGuide) return contactGuide;
    const pt = this.host._alignPoint;
    // The common dimension layer paints equal gaps. Retain native priority:
    // a shown row replaces only the alignment guide of its own axis.
    const rows = this.host._deviceDrag?.spacing?.hint ?? [];
    // exact node match for grid-snapped things; half a cell for free-moving cards
    const tol = this.host._drag?.id.startsWith('rl_') ? this.host._gridPitch * 0.5 : this.host._gridPitch * 0.05;
    const drawing = this.host._markup && this.host._tool === 'draw';
    const offered = drawing && this._wallEndGuide ? [this._wallEndGuide]
      : pt ? alignGuides(pt, this._alignCandidates(), tol) : [];
    const guides = pt ? offered.filter((gd) => !rows.some((row) => (row.axis === 'h') === (gd.axis === 'y'))) : [];
    if (!guides.length && !rows.length) return svg`` as unknown as TemplateResult;
    const g = this.host._gridPitch;
    const over = g * 1.5; // extend a little past the point
    return svg`${guides.length ? svg`<g class="alignguides">
      ${guides.map((gd: AlignGuide) => {
        const [x1, y1, x2, y2] = gd.axis === 'x'
          ? [gd.at, gd.from[1], gd.at, pt![1] + Math.sign(pt![1] - gd.from[1]) * over]
          : [gd.from[0], gd.at, pt![0] + Math.sign(pt![0] - gd.from[0]) * over, gd.at];
        return svg`<line class="alignline" data-wall-end-guide=${drawing && gd === this._wallEndGuide ? 'true' : nothing}
          x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"></line>
          <circle class="aligndot" cx="${gd.from[0]}" cy="${gd.from[1]}"
            r="${(g * 0.8999999999999999)}"></circle>`;
      })}
    </g>` : nothing}` as unknown as TemplateResult;
  }

public _renderOpeningCenterTick(gd: { x: number; y: number; angle: number }): TemplateResult {
    const rad = ((gd.angle + 90) * Math.PI) / 180;
    const half = 75;
    return svg`<line class="alignline opcentertick"
      x1="${gd.x - Math.cos(rad) * half}" y1="${gd.y - Math.sin(rad) * half}"
      x2="${gd.x + Math.cos(rad) * half}" y2="${gd.y + Math.sin(rad) * half}"></line>` as unknown as TemplateResult;
  }

public _renderOpeningPlacementPreview(): TemplateResult {
    const candidate = this.host._openingPreview;
    if (!candidate) return svg``;
    const visibleSpec: OpeningVisibleSpec = {
      type: candidate.type,
      visual: resolveOpeningVisual({ id: 'preview', type: candidate.type, x: candidate.x, y: candidate.y,
        length: candidate.renderedLength, angle: candidate.angle, flip_h: candidate.flipH,
        flip_v: candidate.flipV }, () => null, openingAmount(candidate.type, null)),
      handleSides: openingWindowHandleSides({ type: candidate.type, rx: candidate.x, ry: candidate.y,
        angle: candidate.angle }, this.host._spaceModel()?.rooms || [], candidate.face.cm),
      length: candidate.renderedLength,
      angle: candidate.angle,
      amount: openingAmount(candidate.type, null),
      flipH: candidate.flipH,
      flipV: candidate.flipV,
      base: 'var(--hp-open)',
      tone: 'var(--hp-open)',
      face: candidate.face,
      swingDepth: candidate.swingDepth,
    };
    const passageGeometry = candidate.type === 'passage'
      ? passagePlacementPreviewGeometry(
          candidate, renderLengthFromCm(5),
        )
      : null;
    return svg`<g class="opening-preview" data-kind=${candidate.type}
      aria-hidden="true" pointer-events="none"
      transform="translate(${candidate.x} ${candidate.y}) rotate(${candidate.angle})">
      ${passageGeometry ? svg`
        <rect class="passage-preview-cut" pointer-events="none"
          x=${passageGeometry.rect.x} y=${passageGeometry.rect.y}
          width=${passageGeometry.rect.width} height=${passageGeometry.rect.height}></rect>
        ${passageGeometry.boundaries.map((boundary) => svg`
          <line class="passage-preview-boundary" pointer-events="none"
            x1=${boundary.x1} y1=${boundary.y1}
            x2=${boundary.x2} y2=${boundary.y2}></line>`)}
      ` : renderOpeningVisibleGeometry(visibleSpec)}
    </g>
    <circle class="opening-preview-dot opghost-dot" aria-hidden="true" pointer-events="none"
      cx=${candidate.x} cy=${candidate.y}
      r=${(this.host._gridPitch * 0.8999999999999999)}></circle>` as unknown as TemplateResult;
  }

private _swingDoorPositionField(draft: OpeningDialogDraft, model: SpaceModel | undefined,
    length: number, partitionHost?: ResolvedPartitionOpening): TemplateResult {
    const t = (key: I18nKey, vars?: Record<string, string | number>) => this.host._t(key, vars);
    const labels = model ? openingPlacementSideLabels({
      x: draft.x, y: draft.y, angle: draft.angle, length, partitionHost,
    }, model.rooms, this.host._openingWallIndexFor(model, this.host._openCuts()).value, [-1, 1], t)
      : [t('opening.features.face_a'), t('opening.features.face_b')];
    return html`<label for="opening-swing-position">${t('opening.features.swing_position')}</label>
      ${selectControl({ name: 'opening-swing-position', value: draft.swingPosition ?? 'auto', options: [
        { value: 'auto', label: t('opening.features.swing_auto') },
        { value: 'negative', label: labels[0] },
        { value: 'positive', label: labels[1] },
        { value: 'center', label: t('opening.features.swing_center') },
      ], onChange: swingPosition => {
        if (this.host._openingDialog === draft) this.host._openingDialog = { ...draft, swingPosition };
      } })}`;
}

public _renderOpeningDialog(): TemplateResult {
    const d = this.host._openingDialog!;
    const leafEdit = d.editingLeaf;
    const spanHeight = hasOpeningSpanHeight(d.type);
    const fixedSpanHeight = spanHeight && d.fixedSpanHeight === true;
    const verticalFields = openingDialogVerticalFields(d.type, this.host._haOpeningSpanHeightApi === 1);
    const spaceSettings = this.host._serverCfg?.spaces?.find(space => space.id === this.host._space)?.settings;
    const openingCarrier: readonly PartitionCfg[] | undefined = d.host?.kind === 'partition' ? this.host._curSpaceCfg?.partitions
      : this.host._curSpaceCfg?.wall_segments;
    const wallHeightCm = openingCarrier?.find(wall => wall.id === d.host?.id)?.height_cm
      ?? isoWallSectionHeightCm(this.host._curSpaceCfg);
    const partitions = this.host._spaceModel()?.partitions || [];
    const previous = d.id
      ? this.host._curSpaceCfg?.openings?.find((item: OpeningCfg) => item.id === d.id)
      : null;
    const writer = this.host._haOpeningFeaturesApi;
    const featuresWritable = canEditOpeningFeatures(d.openingFeatures?.version ?? previous?.opening_features?.version ?? 1, writer);
    const stale = !!(d.openingFeatures || previous?.opening_features || d.featuresTouched) && !featuresWritable;
    const dialogOpening: OpeningCfg = {
      id: d.id || 'preview', type: d.type,
      x: d.x / NORM_W, y: d.y / this.host._spaceH,
      angle: d.angle,
      length: openingDialogNormalizedLength(d, previous),
      ...(d.host ? { host: d.host } : {}),
    };
    const strict = partitionOpeningNeedsStrictValidation(previous, dialogOpening);
    const hostResolution = d.host
      ? strict
        ? resolvePartitionOpeningStrict(
            dialogOpening, partitions, NORM_W, RENDER_UNITS_PER_CM,
          )
        : resolvePartitionOpeningCompat(
            dialogOpening, partitions, NORM_W, RENDER_UNITS_PER_CM,
          )
      : null;
    const jambInvalid = hostResolution?.reason === 'does-not-fit-jamb';
    const hostPartition = d.host
      ? partitions.find((partition) => partition.id === d.host!.id)
      : null;
    const jambDistance = hostPartition
      ? formatLength(hostPartition.cm / 2, this.host._imperial)
      : '';
    const orphan = !!d.host && !hostResolution?.resolved && !jambInvalid;
    const icon = d.type === 'gate' ? 'mdi:gate'
      : d.type === 'window' ? 'mdi:window-closed-variant'
        : d.type === 'passage' ? 'mdi:arch' : 'mdi:door';
    const raw = this.host._curSpaceCfg;
    const model = this.host._spaceModel();
    const core = raw ? openingPropertiesCore({ ...dialogOpening,
      ...(previous?.host ? { host: previous.host } : {}) }, raw.partitions || [], raw.wall_segments || [], RENDER_UNITS_PER_CM) : null;
    const sides = core && model ? propertiesOpeningSides(core, model.rooms) : null;
    const oneRoom = sides?.filter(side => side.kind === 'room').length === 1 && sides.some(side => side.kind === 'outside');
    const directionOptions = (['negative', 'positive'] as const).map((value, index) => {
      const side = sides?.[index];
      return { value, label: side?.kind === 'room'
        ? oneRoom ? this.host._t('opening.features.inside') : this.host._t('opening.features.into_room', { room: side.name })
        : side?.kind === 'outside' ? this.host._t('opening.features.outside')
          : this.host._t('opening.features.side', { side: index ? 'B' : 'A' }) };
    });
    const swingPositionField = !leafEdit && d.type === 'door'
        && motionOpeningFeatures(openingDraftObject(d))?.mechanism !== 'slide'
      ? this._swingDoorPositionField(d, model, dialogOpening.length * NORM_W, hostResolution?.resolved ?? undefined)
      : nothing;
    let preview = html``;
    if (leafEdit && model) {
      const features = draftWindowFeatures(d);
      const index = features.leaves.findIndex(leaf => leaf.id === leafEdit.id);
      if (index >= 0) features.leaves[index] = leafEdit.value;
      if (usesWindowSections(leafEdit.value)) features.version = 2;
      const candidate = openingDraftObject({ ...d, openingFeatures: features });
      const rendered = this.host._openingsR.find(opening => opening.id === d.id);
      const face = rendered ? this.host._openingFace(rendered,
        this.host._openingWallIndexFor(model, this.host._openCuts()).value, !!d.flipV)
        : { ox: 0, oy: 0, cm: 0, side: -1 as const };
      const spec: OpeningVisibleSpec = { type: 'window',
        length: openingDialogNormalizedLength({ ...d, openingFeatures: features }, previous) * NORM_W,
        angle: d.angle,
        amount: 0, flipH: false, flipV: false, base: 'var(--secondary-text-color)', tone: 'var(--secondary-text-color)',
        face,
        visual: resolveOpeningVisual(candidate, eid => this.host._openingEntityAvailable(eid)
          ? this.host.planHost.environment.states[eid] : null, 0),
        handleSides: openingWindowHandleSides({ type: 'window', rx: d.x, ry: d.y, angle: d.angle },
          model.rooms, face.cm), selectedLeaf: leafEdit.id,
      };
      const angle = d.angle + this.host._rotation;
      const bounds = openingVisibleBounds({ ...spec, angle });
      if (bounds) preview = html`<figure class="opening-window-preview"><svg viewBox=${`${bounds.minX} ${bounds.minY} ${bounds.maxX - bounds.minX} ${bounds.maxY - bounds.minY}`}>
        <g transform="rotate(${angle})">${renderOpeningVisibleGeometry(spec)}</g></svg>
        <figcaption>${this.host._t('opening.features.preview_leaf', { number: index + 1, count: features.leaves.length })}</figcaption></figure>`;
    }
    const contacts = this._contactCandidates();
    const shadeContacts = [...contacts];
    for (const [id, entity] of Object.entries(this.host.planHost.environment.states) as [string, { attributes?: { friendly_name?: string } }][]) {
      if (id.startsWith('cover.') && this.host._openingEntityAvailable(id) && !shadeContacts.some(item => item.value === id)) {
        shadeContacts.push({ value: id, label: entity.attributes?.friendly_name || id });
      }
    }
    const featureOptions: OpeningFeatureFieldOptions = { draft: d,
      sensors: this.host.planHost.capabilities.devices,
      setDraft: value => { if (this.host._openingDialog === d) this.host._openingDialog = value; },
      t: (key, params) => this.host._t(key as I18nKey, params),
      read: eid => this.host._openingEntityAvailable(eid) ? this.host.planHost.environment.states[eid] : null,
      sourceName: eid => String(this.host.planHost.environment.states[eid]?.attributes?.friendly_name || eid),
      contacts, shadeContacts, directionOptions, preview,
      sillCm:d.sill_height_cm ?? openingHeightDefault('window','sill_height_cm',spaceSettings),
      heightCm:d.height_cm ?? openingHeightDefault('window','height_cm',spaceSettings),
      bool: (value, change, disabled, field) => this._boolInput(value, change, disabled, field),
      writer, disabled: !featuresWritable,
      locale: langOf(this.host._presentation, this.host._config?.language),
      confirmRemove: async (leaf, index) => {
        const configured = !!(leaf.contact || leaf.invert || leaf.shade || leaf.manual === 'open' || leaf.hinge === 'top' || leaf.door || leaf.width_cm !== undefined || leaf.hinge === 'fixed');
        const accepted = !configured || await this.host._confirmDanger({ key: 'opening-leaf-remove', kind: 'destructive',
          title: this.host._t('opening.features.confirm_remove_title'),
          message: this.host._t('opening.features.confirm_remove_body', { number: index + 1 }),
          confirmLabel: this.host._t('btn.delete'), cancelLabel: this.host._t('btn.cancel') });
        return accepted && this.host._openingDialog === d;
      },
    };
    const featureFields = openingFeatureFields({ ...featureOptions, part: d.type === 'window' ? 'all' : 'mechanism' });
    const positionFields = !leafEdit && (d.type === 'door' || d.type === 'gate')
      ? openingFeatureFields({ ...featureOptions, part: 'position' }) : nothing;
    const picker = (kind: 'contact' | 'lock', list: { value: string; label: string }[]) => {
      const cur = kind === 'contact' ? d.contact : d.lock;
      const open = kind === 'contact' ? !!d.contactOpen : !!d.lockOpen;
      const filter = kind === 'contact' ? d.contactFilter || '' : d.lockFilter || '';
      const selected = list.find((candidate) => candidate.value === cur);
      const selectedLabel = selected?.label
        || this.host.planHost.environment.states[cur]?.attributes?.friendly_name
        || this.host._fullRegistryHass.entities[cur]?.name
        || cur;
      const filtered = filterOpeningEntityCandidates(list, filter);
      return html`<div class="hpf-form">${sourcePicker({
        id: `opening-${kind}-entity`, open,
        current: cur ? { label: selectedLabel, sub: cur } : null,
        placeholder: this.host._t('opening.none'),
        ariaLabel: this.host._t(kind === 'contact' ? 'opening.contact_label' : 'opening.lock_label'),
        filter, filterPlaceholder: this.host._t('opening.search_ph'),
        candidates: [...(filter.trim() ? [] : [{ value: '', label: this.host._t('opening.none'), sub: '' }]),
          ...filtered.map(candidate => ({ ...candidate, sub: candidate.value }))],
        selected: cur, emptyText: this.host._t('marker.nothing_found'),
        onToggle: () => this._toggleOpeningEntityPicker(kind),
        onClose: () => {
          if (this.host._openingDialog === d) this.host._openingDialog = { ...d, contactOpen: false, lockOpen: false };
        },
        onFilter: value => this._filterOpeningEntities(kind, value),
        onPick: value => this._selectOpeningEntity(kind, value),
      })}</div>`;
    };
    return html`<hp-dialog form-shell settings-layout compact class="ui-dialog" .hass=${this.host._presentation} data-kind="opening" wide
      .title=${leafEdit ? this.host._t('opening.features.leaf', { number: draftWindowFeatures(d).leaves.findIndex(leaf => leaf.id === leafEdit.id) + 1 })
        : d.id ? this.host._t('opening.edit')
          : this.host._t(d.type === 'window' ? 'opening.features.window_title' : 'opening.new')} icon=${icon}
      @hp-close=${() => this._closeOpeningDialog()}>
        <div class="body">
          ${!leafEdit ? html`${d.missingWall ? html`<div class="habindingbanner" role="status">
            <ha-icon icon="mdi:alert-outline"></ha-icon>
            <span>${this.host._t('opening.wall_orphan')}</span>
          </div>` : nothing}${orphan || jambInvalid ? html`<label>${this.host._t('opening.host_partition')}</label>
            <div class="habindingbanner" role="status">
              <ha-icon icon="mdi:alert-outline"></ha-icon>
              <span>${orphan
                ? this.host._t('opening.partition_orphan')
                : this.host._t('opening.partition_jamb_margin', { distance: jambDistance })}</span>
            </div>` : nothing}
          <label for="optype">${this.host._t('opening.type_label')}</label>
          ${selectControl({ name: 'optype', value: d.type,
            options: (['window', 'door', 'passage', 'gate'] as const).map(type => ({ value: type, label: this.host._t(`opening.${type}` as I18nKey) })),
            disabled: stale,
            onChange: type => { void this._changeOpeningType(type); },
          })}

          <label>${this.host._t('opening.length_label')}</label>
          <input data-hp="field" data-field="opening-length" class="namein tempin" type="number" min="20" max="600" step="5"
            ?disabled=${stale} .value=${d.lengthTouched ? String(d.lengthCm) : openingWidthFieldValue(d.lengthCm)}
            @input=${(e: Event) => {
              const n = strictNumber((e.target as HTMLInputElement).value);
              if (n != null) this.host._openingDialog = { ...d, lengthCm: n, lengthTouched: true };
            }} />

          ` : nothing}
          ${!leafEdit && this.host._haSceneHeightsApi === 1 && verticalFields.length ? html`
            <div class="hpf-section-title">3D</div>
            ${spanHeight ? html`<label class="hpf-check hpf-check-wrap srcrow">
              ${this._boolInput(fixedSpanHeight, fixed => {
                this.host._openingDialog = {
                  ...d, fixedSpanHeight: fixed, heightInput: undefined,
                  height_cm: fixed ? wallHeightCm : undefined,
                };
              }, false, 'opening-fixed-span-height')}
              <span>${settingsCopy(this.host).st('opening.fixed_span_height')}</span>
            </label>` : nothing}
            ${verticalFields.map(key => {
              const id = `opening-${key}`, imperial = this.host._imperial;
              const bounds = openingHeightBounds(key);
              const input = d.heightInput?.[key];
              const invalid = openingHeightDraftInvalid(d,key,imperial);
              const {st} = settingsCopy(this.host);
              const label = st(key === 'height_cm' ? 'opening.height_3d' : 'opening.sill_3d');
              return html`<label for=${id}>${helpLabel(label, html`<hp-help instant
                .ariaLabel=${label} .text=${st(spanHeight ? 'opening.fixed_span_height.help' : 'opening.height_3d.help')}></hp-help>`)}</label>
                ${unitInput({id,fieldId:key, unit:this.host._t(imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
                  min:Number(sceneHeightText(bounds[0],imperial)),max:Number(sceneHeightText(bounds[1],imperial)),step:'any',
                  value: input?.text ?? sceneHeightText(d[key], imperial),
                  placeholder: sceneHeightText(spanHeight ? wallHeightCm : openingHeightDefault(d.type, key, spaceSettings), imperial),
                  disabled: stale || spanHeight && !fixedSpanHeight, invalid, preserveBadInput: input?.badInput,
                  onInput:(text, el) => {
                    const parsed = sceneHeightInput(text,imperial,bounds), badInput = el.validity.badInput;
                    this.host._openingDialog = {...d,heightInput:{...d.heightInput,[key]:{text,badInput}},
                      ...(parsed.ok && !badInput ? {[key]:parsed.value} : {})};
                  }})}
                ${invalid ? html`<p class="hpf-error" role="alert">${st(spanHeight ? 'opening.fixed_span_height.error' : 'scene.height.error')}</p>` : nothing}`;
            })}
          ` : nothing}
          ${featureFields}
          ${!featuresWritable && d.openingFeatures?.version !== 2 ? html`<div class="rhint">${this.host._t('opening.features.unavailable')}</div>` : nothing}
          ${!leafEdit && d.type === 'passage' && (d.contact || d.lock)
            ? html`<div class="habindingbanner" role="status" aria-live="polite">
                <ha-icon icon="mdi:alert-outline"></ha-icon>
                <span>${this.host._t('opening.passage_binding_warning')}</span>
              </div>`
            : nothing}

          ${this.host.planHost.capabilities.devices && !leafEdit && d.type !== 'passage' && d.type !== 'window'
            ? html`<label>${this.host._t('opening.contact_label')}</label>
                ${picker('contact', this._contactCandidates())}
                ${d.contact
                  ? html`<label class="hpf-check hpf-check-wrap srcrow">${this._boolInput(d.invert, (v) => (this.host._openingDialog = { ...d, invert: v }), false, 'opening-contact-invert')}
                      <span>${this.host._t('opening.invert')}</span></label>`
                  : nothing}`
            : nothing}

          ${positionFields}
          ${swingPositionField}
          ${this.host.planHost.capabilities.devices && !leafEdit && (d.type === 'door' || d.type === 'gate')
            ? html`<label>${this.host._t('opening.lock_label')}</label>
                ${picker('lock', this._lockCandidates())}`
            : nothing}

          ${!leafEdit && d.type === 'door'
            ? html`<label class="hpf-check hpf-check-wrap srcrow">${this._boolInput(d.lightTransparent === true, (v) => (this.host._openingDialog = { ...d, lightTransparent: v }), false, 'opening-light-transparent')}
                <span>${this.host._t('opening.light_transparent')}</span></label>`
            : nothing}

          ${!leafEdit && d.type === 'door' && motionOpeningFeatures(openingDraftObject(d))?.mechanism !== 'slide'
            ? html`<label class="hpf-check hpf-check-wrap srcrow">${this._boolInput(d.flipH, (v) => (this.host._openingDialog = { ...d, flipH: v }), false, 'opening-flip-horizontal')}
                <span>${this.host._t('opening.flip_h')}</span></label>`
            : nothing}
          ${!leafEdit && d.type !== 'passage' && d.type !== 'window'
            ? html`<label class="hpf-check hpf-check-wrap srcrow">${this._boolInput(d.flipV, (v) => (this.host._openingDialog = { ...d, flipV: v }), false, 'opening-flip-vertical')}
                <span>${this.host._t(motionOpeningFeatures(openingDraftObject(d))?.mechanism === 'slide'
                  ? 'opening.features.slide_face' : 'opening.flip_v')}</span></label>`
            : nothing}
        </div>
        <div class="row dialog-action-footer" slot="footer">
          ${d.id && !leafEdit
            ? html`<div class="dialog-action-group dialog-action-danger">
                <button data-hp="action" data-action="opening-delete" class="btn danger" ?disabled=${stale} @click=${() => this._deleteOpening()}>
                  <ha-icon icon="mdi:delete-outline"></ha-icon>${this.host._t('btn.delete')}
                </button>
              </div>`
            : nothing}
          ${(orphan || d.missingWall)
            && !leafEdit ? html`<button data-hp="action" data-action="opening-rebind" class="btn ghost" ?disabled=${stale} @click=${() => this._rebindPartitionOpening()}>
                ${this.host._t(d.missingWall ? 'opening.rebind_wall' : 'opening.rebind_partition')}
              </button>`
            : nothing}
          <div class="dialog-action-group dialog-action-commit">
            <button class="btn ghost" data-hp="dialog-cancel" @click=${() => this._closeOpeningDialog()}>${this.host._t('btn.cancel')}</button>
            <button class="btn on" data-hp="dialog-confirm"
              ?disabled=${stale || d.missingWall || openingLeafDraftInvalid(d) || !leafEdit && (openingWidthDraftInvalid(d)
                || d.lengthTouched && !(d.lengthCm >= 20 && d.lengthCm <= 600)
                || verticalFields.some(field => openingHeightDraftInvalid(d,field,this.host._imperial)))}
              @click=${() => this._saveOpening()}>
              <ha-icon icon="mdi:check"></ha-icon>${this.host._t(leafEdit ? 'opening.features.done' : 'btn.save')}
            </button>
          </div>
        </div>
    </hp-dialog>`;
  }

public _gridLevels(px = this.host._renderPixelsPerUnit(this.host._viewOr(this.host._baseVb()))): { fine: number; coarse: number } | null {
    return gridLevels(this.host._snapPitch, px, 7, this.host._snapCm, this.host._imperial);
  }

public _renderMarkupDefs(_vb: number[]): TemplateResult {
    const px = this.host._renderPixelsPerUnit(this.host._viewOr(this.host._baseVb()));
    const lv = this._gridLevels(px);
    if (!lv) return svg`<defs></defs>` as unknown as TemplateResult;
    const g = this.host._snapPitch * lv.fine;
    const G = this.host._snapPitch * lv.coarse;
    // A metre-wide step at high zoom must not paint metre-sized handles.
    const dotR = Math.min(g * 0.14, 1.4 / px);
    return svg`<defs>
        <pattern id="hp-grid" x="0" y="0" width="${g}" height="${g}" patternUnits="userSpaceOnUse">
          <circle cx="0" cy="0" r="${dotR}" class="griddot" vector-effect="non-scaling-stroke"></circle>
          <circle cx="${g}" cy="0" r="${dotR}" class="griddot" vector-effect="non-scaling-stroke"></circle>
          <circle cx="0" cy="${g}" r="${dotR}" class="griddot" vector-effect="non-scaling-stroke"></circle>
          <circle cx="${g}" cy="${g}" r="${dotR}" class="griddot" vector-effect="non-scaling-stroke"></circle>
        </pattern>
        <pattern id="hp-grid-major" x="0" y="0" width="${G}" height="${G}" patternUnits="userSpaceOnUse">
          <rect width="${G}" height="${G}" fill="url(#hp-grid)"></rect>
          <circle cx="0" cy="0" r="${dotR * 2.1}" class="griddot major"></circle>
          <circle cx="${G}" cy="0" r="${dotR * 2.1}" class="griddot major"></circle>
          <circle cx="0" cy="${G}" r="${dotR * 2.1}" class="griddot major"></circle>
          <circle cx="${G}" cy="${G}" r="${dotR * 2.1}" class="griddot major"></circle>
        </pattern>
      </defs>`;
  }

private _renderPhysicalEditorLayer(layer: 'partitions' | 'columns'): TemplateResult {
    const space = this.host._spaceModel();
    if (!space) return svg`` as unknown as TemplateResult;
    const g = this.host._gridPitch;
    const touchStroke = 24;
    const path = (poly: number[][]) => `M ${poly.map((p) => `${p[0]} ${p[1]}`).join(' L ')} Z`;
    const begin = (e: PointerEvent, kind: 'partition' | 'column', id: string) =>
      this.physicalGesture.begin(e, kind, id, {
        active: this.host._physicalSel,
        contour: this.properties.planHit(this._svgPoint(e)),
      });
    const selected = (kind: string, id: string) =>
      (this.host._physicalSel?.kind === kind && this.host._physicalSel.id === id)
      || (kind === 'column' && this.host._duplicateColumnId === id);
    if (layer === 'partitions') return svg`<g class="physical-editor">${(space.partitions || []).map((p) => {
      const body = partitionBody(p.a, p.b, p.cm, RENDER_UNITS_PER_CM);
      return body
        ? svg`<path class="physical-hit ${selected('partition', p.id) ? 'selected' : ''}"
            data-hp="partition" data-kind="partition" data-id=${p.id} d=${path(body)}
            stroke-width=${touchStroke} vector-effect="non-scaling-stroke"
            @pointerdown=${(e: PointerEvent) => begin(e, 'partition', p.id)}
            @pointermove=${(e: PointerEvent) => this.physicalGesture.move(e)}
            @pointerup=${(e: PointerEvent) => this.physicalGesture.end(e)}></path>`
        : svg`<line class="physical-hit ${selected('partition', p.id) ? 'selected' : ''}"
            data-hp="partition" data-kind="partition" data-id=${p.id}
            x1=${p.a[0]} y1=${p.a[1]} x2=${p.b[0]} y2=${p.b[1]}
            stroke-width=${touchStroke} vector-effect="non-scaling-stroke"
            @pointerdown=${(e: PointerEvent) => begin(e, 'partition', p.id)}
            @pointermove=${(e: PointerEvent) => this.physicalGesture.move(e)}
            @pointerup=${(e: PointerEvent) => this.physicalGesture.end(e)}></line>`;
    })}</g>`;
    const columns = (space.wall_columns || []).map((c) => {
      const shown = this.physicalGesture.rotation?.id === c.id
        ? { ...c, angle: this.physicalGesture.rotation.angle } as WallColumnCfg : c;
      const body = columnBody(shown, RENDER_UNITS_PER_CM);
      return svg`<path class="physical-hit ${selected('column', c.id) ? 'selected' : ''}"
        data-hp="wall-column" data-kind=${c.shape} data-id=${c.id} d=${path(body)}
        stroke-width=${touchStroke} vector-effect="non-scaling-stroke"
        @pointerdown=${(e: PointerEvent) => begin(e, 'column', c.id)}
        @pointermove=${(e: PointerEvent) => this.physicalGesture.move(e)}
        @pointerup=${(e: PointerEvent) => this.physicalGesture.end(e)}></path>`;
    });
    return svg`<g class="physical-editor">${columns}</g>`;
  }

  // Keep selection ink above masonry even without the wide Properties
  // panel. Pointer targets stay in plan-base so nodes retain their priority.
  private _renderPhysicalChrome() {
    if (!this.host._physicalSel && !this.physicalGesture.active) return nothing;
    const space = this.host._spaceModel();
    if (!space) return nothing;
    const g = this.host._gridPitch;
    const view = this.host._viewOr(this.host._baseVb());
    const unitsPerPx = 1 / this.host._renderPixelsPerUnit(view);
    const handleR = Math.max(g * 0.22, unitsPerPx * 8);
    const rotateHandleR = Math.max(handleR, unitsPerPx * 12);
    const path = (poly: number[][]) => `M ${poly.map(p => p.join(' ')).join(' L ')} Z`;
    const drag = this.physicalGesture.drag;
    const ghost = (() => {
      if (!drag?.moved) return nothing;
      if (drag.kind === 'partition' && Number((drag.base as PartitionCfg).cm) === 0) {
        const partition = drag.base as PartitionCfg;
        return svg`<line class="physical-drag zero"
          x1=${partition.a[0]} y1=${partition.a[1]}
          x2=${partition.b[0]} y2=${partition.b[1]}
          transform="translate(${drag.delta[0]} ${drag.delta[1]})"></line>`;
      }
      const poly = drag.kind === 'partition'
        ? partitionBody((drag.base as PartitionCfg).a, (drag.base as PartitionCfg).b,
            (drag.base as PartitionCfg).cm, RENDER_UNITS_PER_CM)
        : columnBody(drag.base as WallColumnCfg, RENDER_UNITS_PER_CM);
      return poly ? svg`<path class="physical-drag" d=${path(poly)}
        transform="translate(${drag.delta[0]} ${drag.delta[1]})"></path>` : nothing;
    })();
    const chrome = (() => {
      const sel = this.host._physicalSel;
      if (!sel) return nothing;
      if (sel.kind === 'partition') {
        const p = space.partitions.find((x) => x.id === sel.id);
        if (!p) return nothing;
        const body = partitionBody(p.a, p.b, p.cm, RENDER_UNITS_PER_CM);
        const mx = (p.a[0] + p.b[0]) / 2, my = (p.a[1] + p.b[1]) / 2;
        return svg`<g class="physical-chrome" data-kind="partition-selection">
          ${body
            ? svg`<path class="frame" d=${path(body)}></path>`
            : svg`<line class="frame" x1=${p.a[0]} y1=${p.a[1]}
                x2=${p.b[0]} y2=${p.b[1]}></line>`}
          <circle class="move-dot" cx=${p.a[0]} cy=${p.a[1]} r=${handleR * 0.55}></circle>
          <circle class="move-dot" cx=${p.b[0]} cy=${p.b[1]} r=${handleR * 0.55}></circle>
          <circle class="move-dot" cx=${mx} cy=${my} r=${handleR}></circle>
        </g>`;
      }
      const base = space.wall_columns.find((x) => x.id === sel.id);
      if (!base) return nothing;
      const c = this.physicalGesture.rotation?.id === base.id
        ? { ...base, angle: this.physicalGesture.rotation.angle } as WallColumnCfg : base;
      const body = columnBody(c, RENDER_UNITS_PER_CM);
      if (c.shape !== 'square') return svg`<g class="physical-chrome" data-kind="circle-selection">
        <path class="frame" d=${path(body)}></path>
        <circle class="move-dot" cx=${c.center[0]} cy=${c.center[1]} r=${handleR}></circle>
      </g>`;
      const size = wallCmToUnits(c.cm, RENDER_UNITS_PER_CM);
      const angle = canonicalColumnAngle(c.angle) * Math.PI / 180;
      const ux = Math.sin(angle), uy = -Math.cos(angle);
      const edge = [c.center[0] + ux * size / 2, c.center[1] + uy * size / 2];
      const handle = [edge[0] + ux * Math.max(g, unitsPerPx * 24),
        edge[1] + uy * Math.max(g, unitsPerPx * 24)];
      const rotationRadius = Math.max(rotateHandleR, Math.max(view.w, view.h) * .018);
      return svg`<g class="physical-chrome dtframe hp-column-frame" data-kind="square-selection">
        <path class="frame" d=${path(body)}></path>
        <circle class="move-dot" cx=${c.center[0]} cy=${c.center[1]} r=${handleR}></circle>
        <line class="dtstem" x1=${edge[0]} y1=${edge[1]} x2=${handle[0]} y2=${handle[1]}></line>
        <circle class="rotate-handle dthandle dtrot" cx=${handle[0]} cy=${handle[1]} r=${rotationRadius}
          data-kind="rotate" @pointerdown=${(e: PointerEvent) => this.physicalGesture.rotateBegin(e, base)}
          @pointermove=${(e: PointerEvent) => this.physicalGesture.rotateMove(e)}
          @pointerup=${(e: PointerEvent) => this.physicalGesture.rotateEnd(e)}></circle>
        <circle class="dtknob" aria-hidden="true" cx=${handle[0]} cy=${handle[1]} r=${rotationRadius/4}></circle>
      </g>`;
    })();
    return svg`${ghost}${chrome}`;
  }

  private _renderCoveredBodyHints(scope: string): TemplateResult {
    const space = this.host._spaceModel();
    if (!space) return svg`` as unknown as TemplateResult;
    const g = this.host._gridPitch;
    const path = (poly: number[][]) => `M ${poly.map(p => p.join(' ')).join(' L ')} Z`;
    // Clip only the diagnostic strokes, not the physical hit areas. The
    // settled and drag layers can coexist, so each needs its own SVG ids.
    const wallBody = (w: { a: number[]; b: number[]; cm: number }) => {
      const body = partitionBody(w.a, w.b, w.cm, RENDER_UNITS_PER_CM);
      if (!body) return [];
      const xs = body.map(p => p[0]), ys = body.map(p => p[1]);
      return [{ ...w, d: path(body), x0: Math.min(...xs), x1: Math.max(...xs),
        y0: Math.min(...ys), y1: Math.max(...ys) }];
    };
    const walls = (space.wall_segments || []).flatMap(wallBody);
    const independent = (space.partitions || []).flatMap(wallBody);
    // Suppress a normal T joint only for the wall it meets. Keep the
    // partition's full outline for other crossings and true buried spans.
    const overlaps = (p: typeof independent[number], w: typeof walls[number]) => {
      if (p.x1 <= w.x0 || p.x0 >= w.x1 || p.y1 <= w.y0 || p.y0 >= w.y1) return false;
      const dx = w.b[0] - w.a[0], dy = w.b[1] - w.a[1], length = Math.hypot(dx, dy);
      const distance = (pt: number[]) => ((pt[0]-w.a[0])*dy - (pt[1]-w.a[1])*dx) / length;
      const joins = (end: number[], other: number[]) => {
        if (Math.abs(distance(end)) > 1e-6) return false;
        const along = ((end[0]-w.a[0])*dx + (end[1]-w.a[1])*dy) / length;
        return along >= -1e-6 && along <= length + 1e-6
          && Math.abs(distance(other)) > wallCmToUnits(w.cm, RENDER_UNITS_PER_CM) / 2;
      };
      return !joins(p.a, p.b) && !joins(p.b, p.a);
    };
    const contours = (space.wall_columns || []).map(c => path(columnBody(c, RENDER_UNITS_PER_CM)));
    const hint = (name: string, masks: string[], lines: string[], stairs: TemplateResult[] = []) => {
      if (!masks.length || (!lines.length && !stairs.length)) return nothing;
      return svg`<defs><clipPath id=${name}>${masks.map(d=>svg`<path d=${d}></path>`)}</clipPath></defs>
        <g class="hp-occluded-body" clip-path=${'url(#'+name+')'} aria-hidden="true" pointer-events="none">
          ${stairs}
          ${lines.map(d => svg`<path d=${d} vector-effect="non-scaling-stroke"></path>
            <path d=${d} vector-effect="non-scaling-stroke" stroke-dasharray="3 3"></path>`)}
        </g>`;
    };
    return svg`
      ${independent.map((p, i) => hint('hp-room-wall-clip-' + scope + '-' + i,
        walls.filter(w => overlaps(p, w)).map(w => w.d), [p.d]))}
      ${hint('hp-body-wall-clip-' + scope, [...walls, ...independent].map(w => w.d), contours, this.stairs.occludedOutlines())}`;
  }

public _renderHiddenWallDiagnosticOverlay(warm = false): TemplateResult {
    if (!this.host._markup && !warm) return svg`` as unknown as TemplateResult;
    const geometry = this._hiddenWallDiagnosticSnapshot().value;
    const bodies = guard([this.host._floorKey(this.host._space), this.host._cfgEpoch,
      geometry, warm], () => this._renderCoveredBodyHints(warm ? 'settled' : 'live'));
    const chrome = this._renderPhysicalChrome();
    if (!geometry.segments.length) return svg`${bodies}${chrome}` as unknown as TemplateResult;
    const radius = wallNodeRadius();
    return svg`${bodies}${chrome}<g class="hidden-wall-diagnostic" data-hp="hidden-wall-diagnostic"
      data-segment-count=${geometry.segments.length}
      data-endpoint-count=${geometry.endpoints.length}
      aria-hidden="true" pointer-events="none">
      ${geometry.segments.map((segment) => svg`<line class="hidden-wall-line"
        data-key=${segment.key} data-source-kind=${segment.sourceKind}
        data-source-id=${segment.sourceId}
        x1=${segment.a[0]} y1=${segment.a[1]} x2=${segment.b[0]} y2=${segment.b[1]}
        vector-effect="non-scaling-stroke" pointer-events="none"></line>`)}
      ${geometry.endpoints.map((endpoint) => svg`<circle class="hidden-wall-node"
        data-key=${endpoint.key} data-source-kind=${endpoint.sourceKind}
        data-source-id=${endpoint.sourceId}
        cx=${endpoint.point[0]} cy=${endpoint.point[1]} r=${radius}
        pointer-events="none"></circle>`)}
    </g>` as unknown as TemplateResult;
  }

public _renderPlanSnapOverlay(warm = false): TemplateResult {
    if (!warm && !this.host._markup) {
      return svg`` as unknown as TemplateResult;
    }
    const geometry = this._planSnapGeometrySnapshot().value;
    const active = this.host._activePlanSnapCandidate;
    const conflictKeys = new Set(this.host._activePlanSnapConflicts.map((item) => item.key));
    const staticRadius = wallNodeRadius();
    const activeRadius = staticRadius;
    return svg`<g class="plan-snap-overlay" data-hp="plan-snap-overlay"
      data-segment-count=${geometry.segments.length}
      data-endpoint-count=${geometry.endpoints.length}
      aria-hidden="true" pointer-events="none">
      ${guard([geometry, staticRadius, [...conflictKeys].sort().join('|')], () => { this.modeSceneBuilds.planSnap++; return svg`
        ${geometry.segments.map((segment) => svg`<line class="plan-snap-line"
          data-key=${segment.key} data-source-kind=${segment.sourceKind}
          x1=${segment.a[0]} y1=${segment.a[1]} x2=${segment.b[0]} y2=${segment.b[1]}
          vector-effect="non-scaling-stroke" pointer-events="none"></line>`)}
        ${geometry.endpoints.map((endpoint) => svg`<circle class="plan-snap-node ${conflictKeys.has(endpoint.key) ? 'conflict' : ''}"
          data-kind="endpoint" data-key=${endpoint.key} data-active="false"
          cx=${endpoint.point[0]} cy=${endpoint.point[1]} r=${staticRadius}
          pointer-events="none"></circle>`)}
      `; })}
      <circle class="plan-snap-node ${active ? 'active' : ''} ${active?.kind === 'line' ? 'dynamic' : ''}"
        data-hp="plan-snap-active-marker"
        data-kind=${active?.kind ?? nothing} data-key=${active?.key ?? nothing}
        data-active=${active ? 'true' : 'false'}
        cx=${active?.point[0] ?? 0} cy=${active?.point[1] ?? 0} r=${activeRadius}
        visibility=${active ? 'visible' : 'hidden'} pointer-events="none"></circle>
    </g>` as unknown as TemplateResult;
  }

public _syncPlanSnapActiveMarker(candidate: PlanSnapCandidate | null): void {
    const marker = this.host.renderRoot?.querySelector<SVGCircleElement>(
      '[data-hp="plan-snap-active-marker"]',
    );
    if (!marker) return;
    marker.setAttribute('class', `plan-snap-node${candidate ? ' active' : ''}${
      candidate?.kind === 'line' ? ' dynamic' : ''
    }`);
    marker.setAttribute('data-active', candidate ? 'true' : 'false');
    marker.setAttribute('visibility', candidate ? 'visible' : 'hidden');
    if (!candidate) {
      marker.removeAttribute('data-kind');
      marker.removeAttribute('data-key');
      return;
    }
    marker.setAttribute('data-kind', candidate.kind);
    marker.setAttribute('data-key', candidate.key);
    marker.setAttribute('cx', String(candidate.point[0]));
    marker.setAttribute('cy', String(candidate.point[1]));
    marker.setAttribute('r', String(wallNodeRadius()));
  }

public _syncPlanSnapConflictMarkers(conflicts: readonly PlanSnapEndpoint[]): void {
    const keys = new Set(conflicts.map((item) => item.key));
    for (const marker of this.host.renderRoot?.querySelectorAll<SVGCircleElement>(
      '.plan-snap-node[data-kind="endpoint"]',
    ) || []) {
      marker.setAttribute('class', `plan-snap-node${keys.has(marker.dataset.key || '') ? ' conflict' : ''}`);
    }
  }

public _planSnapPhysicalSegment(segment: PlanSnapSegment): LinearWallSegment | null {
    let cm = 0;
    const space = this.host._spaceModel();
    if (!space) return null;
    if (segment.sourceKind === 'partition') {
      cm = Number(space.partitions.find((item) => item.id === segment.sourceId)?.cm) || 0;
    } else {
      cm = intervalCmAt(
        space.rooms, this.host._spaceWalls, this.host._openCuts(),
        [segment.a[0], segment.a[1], segment.b[0], segment.b[1]],
        this.host._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
      );
    }
    if (!(cm > 0)) return null;
    return {
      a: [...segment.a], b: [...segment.b],
      halfDepth: wallCmToUnits(cm, RENDER_UNITS_PER_CM) / 2,
    };
  }

public _drawPreviewJoinPatchD(
    points: number[][], halfDepths: number[],
  ): string {
    if (points.length < 2) return '';
    const preview: LinearWallSegment[] = [];
    for (let i = 0; i + 1 < points.length; i++) {
      if (!(halfDepths[i] > 0)) continue;
      preview.push({ a: points[i], b: points[i + 1], halfDepth: halfDepths[i] });
    }
    if (!preview.length) return '';
    const eps = this.host._gridPitch * 0.0002;
    const touching = this._planSnapGeometrySnapshot().value.segments
      .filter((segment) => points.some((point) => distToSegment(point, [
        segment.a[0], segment.a[1], segment.b[0], segment.b[1],
      ]) <= eps))
      .map((segment) => this._planSnapPhysicalSegment(segment))
      .filter((segment): segment is LinearWallSegment => !!segment);
    const patches = linearWallJoinPatches([...preview, ...touching], eps);
    return patches.map((patch) =>
      `M ${patch.map((point) => `${point[0]} ${point[1]}`).join(' L ')} Z`).join(' ');
  }

public _renderMarkupLayer(vb: number[]): TemplateResult {
    // Derived axes omit zero and positive-body stretches; their dedicated
    // layers paint those segments with the correct style and z-order.
    const path = this.host._path;
    const g = this.host._gridPitch;
    const view = this.host._viewOr(this.host._baseVb());
    const drawCm = this.host._tool === 'draw' ? this.host._drawWallCm : null;
    const previewPts = (() => {
      if (this.host._tool !== 'draw' || !path.length || drawCm == null) return null;
      if (this.host._contourClosed) return path;
      if (this.host._cursorPt) return [...path, this.host._cursorPt];
      return path.length >= 2 ? path : null;
    })();
    // Превью берёт толщины из того же резолвера, что и запись (#234). Раньше
    // здесь была вторая формула, и расходились они ровно на пропуске: на экране
    // текущее поле, в конфиге — 15 см.
    const previewHalfDepths = previewPts
      ? chainSegmentCms(
          previewPts.length - 1,
          this.host._contourClosed
            ? [...this.host._wallChainSegmentCms, this.host._closingWallCm ?? undefined]
            : this.host._wallChainSegmentCms,
          drawCm, DRAW_WALL_DEFAULT_CM,
        ).map((cm) => wallCmToUnits(cm, RENDER_UNITS_PER_CM) / 2)
      : [];
    const previewD = previewPts
      ? drawWallPreviewD(
          previewPts,
          wallCmToUnits(drawCm!, RENDER_UNITS_PER_CM) / 2,
          this.host._contourClosed,
          previewHalfDepths,
        )
      : '';
    const previewJoinPatchD = previewPts
      ? this._drawPreviewJoinPatchD(previewPts, previewHalfDepths)
      : '';
    const repairPreview = this.host._wallFaceBatch?.candidates[this.host._wallFaceBatch.index]?.repair
      || this.host._wallRepairDiagnostic;
    const floorView = this.host._planVisibleRect(view);
    const activeControls = !!(this.host._physicalSel || this.host._duplicateColumnId
      || this.physicalGesture.active || this.host._resize.dragging);
    const staticInputs = [this.host._floorKey(this.host._space),
      this.host._renderPixelsPerUnit(view), this.host._physicalSel?.kind, this.host._physicalSel?.id,
      this.host._duplicateColumnId, activeControls ? this.host._modeSceneRevision : 0];
    return svg`
      ${this._gridLevels()
        ? svg`<rect data-hp-live-grid x="${liveGridBounds(floorView).x}" y="${liveGridBounds(floorView).y}" width="${liveGridBounds(floorView).w}" height="${liveGridBounds(floorView).h}" fill="url(#hp-grid-major)" pointer-events="none"></rect>`
        : nothing}
      ${guard(staticInputs, () => {
        this.modeSceneBuilds.planStatic++;
        const cuts = this.host._openCuts().concat(this.host._thickWallCuts());
        const segments = cuts.length
          ? cutSegments(this.host._segments, cuts, this.host._gridPitch * .02) : this.host._segments;
        return svg`${segments.map(s => svg`<line class="seg" x1=${s[0]} y1=${s[1]} x2=${s[2]} y2=${s[3]}></line>`)}
          ${this._renderPhysicalEditorLayer('partitions')}`;
      })}
      ${''/* Nodes keep priority over partitions. Column targets sit above
           the transparent halo; capture still reserves the painted dot. */}
      ${this._renderWallNodes(true)}
      ${guard(staticInputs, () => this._renderPhysicalEditorLayer('columns'))}
      ${this.host._tool === 'column' && this.host._cursorPt && this.host._drawWallCm
        ? svg`<path class="physical-drag" d=${(() => {
            const c: WallColumnCfg = { id: 'preview', shape: 'square', center: this.host._cursorPt!, cm: this.host._drawWallCm! };
            const body = columnBody(c, RENDER_UNITS_PER_CM);
            return `M ${body.map((p) => `${p[0]} ${p[1]}`).join(' L ')} Z`;
          })()}></path>`
        : nothing}
      ${previewD
        ? svg`<path class="drawwall-preview-fill" d="${previewD}"></path>
             <path class="drawwall-preview" d="${previewD}"></path>`
        : nothing}
      ${previewPts && drawCm === 0
        ? svg`<polyline class="drawwall-zero-preview ${zeroWallStyleOf(this.host._curSpaceCfg)}"
            points=${previewPts.map((point) => point.join(',')).join(' ')}></polyline>`
        : nothing}
      ${previewJoinPatchD
        ? svg`<path class="drawwall-preview-fill" d="${previewJoinPatchD}"></path>
             <path class="drawwall-preview" style="stroke:none" d="${previewJoinPatchD}"></path>`
        : nothing}
      ${repairPreview ? svg`<line class="wall-repair-preview"
        x1=${repairPreview.from[0]} y1=${repairPreview.from[1]}
        x2=${repairPreview.to[0]} y2=${repairPreview.to[1]}
        aria-hidden="true" pointer-events="none"></line>` : nothing}
      ${this.host._tool === 'split' && this.host._splitSel?.pts?.length
        ? svg`${this.host._splitSel.pts.length > 1
              ? svg`<polyline class="pathline" points="${this.host._splitSel.pts.map((p) => p.join(',')).join(' ')}"></polyline>`
              : nothing}
            ${this.host._splitSel.pts.map((p, i) => svg`<circle class="vertex ${i === 0 ? 'first' : ''}"
              cx="${p[0]}" cy="${p[1]}" r="${(g * 1.1)}"></circle>`)}
            ${this.host._cursorPt
              ? svg`<line class="preview" x1="${this.host._splitSel.pts[this.host._splitSel.pts.length - 1][0]}" y1="${this.host._splitSel.pts[this.host._splitSel.pts.length - 1][1]}"
                  x2="${this.host._cursorPt[0]}" y2="${this.host._cursorPt[1]}"></line>`
              : nothing}`
        : nothing}
    `;
  }

public _renderActiveChainInk(): TemplateResult {
    const path = this.host._path;
    const g = this.host._gridPitch;
    return svg`
      ${path.length > 1
        ? svg`<polyline class="pathline" points="${path.map((p) => p.join(',')).join(' ')}"></polyline>`
        : nothing}
      ${path.length && this.host._cursorPt && this.host._tool === 'draw' && !this.host._contourClosed
        ? svg`<line class="active-axis" x1="${path[path.length - 1][0]}" y1="${path[path.length - 1][1]}"
            x2="${this.host._cursorPt[0]}" y2="${this.host._cursorPt[1]}" aria-hidden="true"></line>
            ${!this.host._activePlanSnapCandidate && !this.host._activePlanSnapConflicts.length
              ? svg`<circle class="active-vertex" cx="${this.host._cursorPt[0]}" cy="${this.host._cursorPt[1]}"
                  r="${wallNodeRadius()}" aria-hidden="true"></circle>` : nothing}`
        : nothing}
      ${path.map((p, i) => svg`<circle class="vertex ${i === 0 ? 'first' : ''}"
        cx="${p[0]}" cy="${p[1]}" r="${(g * 1.1)}"></circle>`)}
    ` as unknown as TemplateResult;
  }

public _renderPartitionDeleteDialog(): TemplateResult {
    const dialog = this.host._partitionDeleteDialog!;
    const imperial = this.host.planHost.environment.units.length === 'mi';
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this.host._presentation} data-kind="confirm"
      .title=${this.host._t('confirm.delete_partition_openings_title')}
      icon="mdi:wall" dismiss-on-scrim
      @hp-close=${() => (this.host._partitionDeleteDialog = null)}>
      <div class="body">
        <p>${this.host._t('confirm.delete_partition_openings_body', {
          count: dialog.openings.length,
        })}</p>
        <ul aria-label=${this.host._t('confirm.delete_partition_openings_title')}>
          ${dialog.openings.map((opening) => html`<li>${this.host._t(
            'confirm.delete_partition_openings_item', {
              type: this.host._t(`opening.${opening.type}` as I18nKey),
              length: formatLength(
                renderLengthToCm(opening.length * NORM_W),
                imperial,
              ),
            },
          )}</li>`)}
        </ul>
      </div>
      <div class="row" slot="footer">
        <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._partitionDeleteDialog = null)}>
          ${this.host._t('btn.cancel')}
        </button>
        <span class="spacer"></span>
        <button class="btn danger" data-hp="dialog-confirm" @click=${() => this._confirmPartitionDelete()}>
          <ha-icon icon="mdi:delete-outline"></ha-icon>${this.host._t('btn.delete')}
        </button>
      </div>
    </hp-dialog>`;
  }

public _renderRoomDeleteDialog(): TemplateResult {
    const dialog = this.host._roomDeleteDialog!;
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this.host._presentation} data-kind="confirm"
      .title=${this.host._t('confirm.delete_room_title', { name: dialog.name })}
      icon="mdi:floor-plan" dismiss-on-scrim
      @hp-close=${() => (this.host._roomDeleteDialog = null)}>
      <div class="body">
        <p>${this.host._t('confirm.delete_room_body')}</p>
      </div>
      <div class="row" slot="footer">
        <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._roomDeleteDialog = null)}>
          ${this.host._t('btn.cancel')}
        </button>
        <span class="spacer"></span>
        <button class="btn" data-hp="dialog-confirm" @click=${() => this._confirmRoomDelete(true)}>
          <ha-icon icon="mdi:wall"></ha-icon>${this.host._t('btn.delete_room_keep_walls')}
        </button>
        <button class="btn danger" data-hp="dialog-confirm" @click=${() => this._confirmRoomDelete(false)}>
          <ha-icon icon="mdi:delete-outline"></ha-icon>${this.host._t('btn.delete_room_with_walls')}
        </button>
      </div>
    </hp-dialog>`;
  }

public _renderPhysicalDialog(): TemplateResult {
    const d = this.host._physicalDialog!;
    const column = d.kind === 'column';
    return html`<hp-dialog form-shell settings-layout compact class="ui-dialog" .hass=${this.host._presentation} data-kind="physical" wide
      .title=${this.host._t(column ? 'physical.column_properties' : 'physical.partition_properties')}
      icon=${column ? 'mdi:vector-square' : 'mdi:wall'}
      @hp-close=${() => (this.host._physicalDialog = null)}>
        <div class="body">
          ${column ? html`<label>${this.host._t('physical.shape')}</label>
            <hp-settings-select><select data-hp="field" data-field="physical-shape" class="areasel" @change=${(e: Event) => {
              const shape = (e.target as HTMLSelectElement).value as 'square' | 'circle';
              this.host._physicalDialog = { ...d, shape };
            }}>
              <option value="square" ?selected=${d.shape === 'square'}>${this.host._t('physical.square')}</option>
              <option value="circle" ?selected=${d.shape === 'circle'}>${this.host._t('physical.circle')}</option>
            </select></hp-settings-select>` : nothing}
          <label>${this.host._t(column
            ? d.shape === 'circle' ? 'physical.diameter' : 'physical.side'
            : 'wallthick.field')}</label>
          <div class="row"><input data-hp="field" data-field="physical-size" class="namein tempin" type="number"
            min=${cmToField(column ? 1 : 0, this.host._imperial)}
            max=${cmToField(column ? 150 : 100, this.host._imperial)} step="any" .value=${d.cm}
            @input=${(e: Event) => (this.host._physicalDialog = {
              ...d, cm: (e.target as HTMLInputElement).value,
            })} />
            <span class="opl">${this.host._t(this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm')}</span></div>
          ${column && d.shape === 'square' ? html`
            <label>${this.host._t('physical.rotation')}</label>
            <input data-hp="field" data-field="physical-angle" class="namein tempin" type="number" min="0" max="89.999" step="5"
              .value=${d.angle || '0'}
              @input=${(e: Event) => (this.host._physicalDialog = {
                ...d, angle: (e.target as HTMLInputElement).value,
              })} />` : nothing}
          ${d.length ? html`<div class="muted">${this.host._t('physical.length')}: ${d.length}</div>` : nothing}
        </div>
        <div class="row dialog-action-footer physicalfooter" slot="footer">
          <div class="dialog-action-group dialog-action-danger">
            <button data-hp="action" data-action="physical-delete" class="btn danger" @click=${() => this._deletePhysicalSelection()}>
              <ha-icon icon="mdi:delete-outline"></ha-icon>${this.host._t('btn.delete')}
            </button>
          </div>
          <div class="dialog-action-group dialog-action-commit">
            <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._physicalDialog = null)}>${this.host._t('btn.cancel')}</button>
            <button class="btn on" data-hp="dialog-confirm" @click=${() => this._savePhysicalDialog()}>
              <ha-icon icon="mdi:check"></ha-icon>${this.host._t('btn.save')}
            </button>
          </div>
        </div>
    </hp-dialog>`;
  }

public _renderMarkupBar(): TemplateResult {
    return html`<div class="editbar planbar" data-hp="toolbar" data-kind="plan">
      <div class="editbar-tools" tabindex="-1" ?inert=${this.host._modeTransitionBusy}>
        <span class="wallsgroup">
        <button class="btn ${this.host._tool === 'select' ? 'on' : ''}" data-hp="tool" data-tool="select" data-editor-tool-intent
          @click=${() => this._activateMarkupTool('select')}
          data-hp-tooltip=${this.host._t('title.markup_select')}>
          <ha-icon icon="mdi:cursor-default-outline"></ha-icon>${this.host._t('markup.select')}
        </button>
        <button class="btn ${this.host._tool === 'draw' ? 'on' : ''}" data-hp="tool" data-tool="draw" data-editor-tool-intent
          aria-pressed=${this.host._tool === 'draw' ? 'true' : 'false'}
          @click=${() => this._activateMarkupTool('draw')}
          data-hp-tooltip=${this.host._t('title.markup_add')}>
          <ha-icon icon="mdi:vector-polyline-plus"></ha-icon>${this.host._t('markup.add')}
        </button>
        <button class="btn ${this.host._tool === 'column' ? 'on' : ''}" data-hp="tool" data-tool="column" data-editor-tool-intent
          @click=${() => this._activateMarkupTool('column')}
          data-hp-tooltip=${this.host._t('title.markup_column')}>
          <ha-icon icon="mdi:vector-square"></ha-icon>${this.host._t('markup.column')}
        </button>
      </span>



      ${this.host._editorToolbarGroupsFor('plan').map((group) => this._renderEditorGroupLauncher(group))}

      </div>
      <div class="editbar-end">
      ${this._renderGeometryHistory()}
        <button class="btn barclose" data-hp-tooltip=${this.host._t('title.close_editor')} aria-label=${this.host._t('title.close_editor')} data-hp="editor-close"
          data-editor-navigation="view"
          @click=${() => this._setMode('view')}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
    </div>`;
  }

public _renderDevicesBar(): TemplateResult {
    const undoName = this.host._devicePositionHistory.undoName;
    const redoName = this.host._devicePositionHistory.redoName;
    const undoTitle = undoName
      ? this.host._t('history.undo_named', { name: undoName })
      : this.deviceStructure.available ? this.host._t('history.undo_empty')
        : toolsT(langOf(this.host._presentation, this.host._config?.language), 'history.device_backend_unavailable');
    const redoTitle = redoName
      ? this.host._t('history.redo_named', { name: redoName })
      : this.deviceStructure.available ? this.host._t('history.redo_empty')
        : toolsT(langOf(this.host._presentation, this.host._config?.language), 'history.device_backend_unavailable');
    return html`<div class="editbar devbar" data-hp="toolbar" data-kind="device">
      <div class="editbar-tools" tabindex="-1" ?inert=${this.host._modeTransitionBusy}>
        <button class="btn" data-hp="tool" data-tool="add-device" data-editor-tool-intent @click=${() => this._openMarkerDialog()}
          data-hp-tooltip=${this.host._t('title.add_device')}>
          <ha-icon icon="mdi:plus-box-outline"></ha-icon>${this.host._t('devbar.add')}
        </button>
        ${this.host._ledButton()}
        <button class="btn ${this.host._deviceMagnets ? 'on' : ''}" data-hp="tool" data-tool="device-magnets" data-editor-tool-intent
          ?disabled=${!this.host._deviceContacts}
          aria-pressed=${this.host._deviceMagnets ? 'true' : 'false'} data-hp-tooltip=${toolsT(langOf(this.host._presentation, this.host._config?.language), 'editor.device_magnets_help')}
          @click=${() => { this.host._deviceMagnets = !this.host._deviceMagnets; this.host.requestUpdate(); }}>
          <ha-icon icon="mdi:magnet"></ha-icon>${toolsT(langOf(this.host._presentation, this.host._config?.language), 'editor.device_magnets')}
        </button>
        <button class="btn ${this.host._showAll ? 'on' : ''}" data-hp="tool" data-tool="device-inbox" data-editor-tool-intent @click=${() => this._openDeviceInbox()}
          data-hp-tooltip=${this.host._t('device_inbox.title')}>
          <ha-icon icon="mdi:devices"></ha-icon>${this.host._t('device_inbox.button')}
        </button>
        ${this.host.planHost.capabilities.devices ? html`<button class="btn" data-hp="tool" data-tool="icon-rules" data-editor-tool-intent @click=${() => this._openRulesDialog()} data-hp-tooltip=${this.host._t('title.icon_rules')}>
          <ha-icon icon="mdi:shape-plus-outline"></ha-icon>${this.host._t('devbar.rules')}
        </button>` : nothing}
        ${this.host._editorToolbarGroups.map((group) => this._renderEditorGroupLauncher(group))}
        ${this.deviceStructure.render()}
      </div>
      <div class="editbar-end">
        <button class="btn ghost" data-hp="device-history" data-action="undo" data-device-position-history="undo"
          @click=${() => this.host._undoDevicePosition()}
          ?disabled=${this.host._devicePositionBusy || !undoName}
          data-hp-tooltip=${undoTitle} aria-label=${undoTitle}>
          <ha-icon icon="mdi:undo-variant" aria-hidden="true"></ha-icon>
        </button>
        <button class="btn ghost" data-hp="device-history" data-action="redo" data-device-position-history="redo"
          @click=${() => this.host._redoDevicePosition()}
          ?disabled=${this.host._devicePositionBusy || !redoName}
          data-hp-tooltip=${redoTitle} aria-label=${redoTitle}>
          <ha-icon icon="mdi:redo-variant" aria-hidden="true"></ha-icon>
        </button>
        <button class="btn barclose" data-hp-tooltip=${this.host._t('title.close_editor')} aria-label=${this.host._t('title.close_editor')} data-hp="editor-close"
          data-editor-navigation="view"
          @click=${() => this._setMode('view')}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
    </div>`;
  }

/** #44: drafts merged over the stored settings — the single truth the
 * preview, the chips and Save all read. */
public _discoveryFilterState(dialog: DeviceInboxDialogState): {
  groupLights: boolean; excluded: string[]; usesProductList: boolean; dirty: boolean;
} {
    const settings = this.host._settings as { group_lights?: boolean; exclude_integrations?: string[] };
    const groupLights = dialog.draftGroupLights !== undefined
      ? dialog.draftGroupLights : settings.group_lights !== false;
    const stored = settings.exclude_integrations;
    const excluded = dialog.draftExcluded !== undefined
      ? (dialog.draftExcluded === null ? [...EXCLUDED_DOMAINS] : dialog.draftExcluded)
      : (stored ? [...stored] : [...EXCLUDED_DOMAINS]);
    const usesProductList = dialog.draftExcluded !== undefined
      ? dialog.draftExcluded === null : !stored;
    const dirty = dialog.draftGroupLights !== undefined || dialog.draftExcluded !== undefined;
    return { groupLights, excluded: excluded.sort(), usesProductList, dirty };
  }

  /** Integrations really present in the HA registry (platforms + device
   * identifier domains), for the exclusion search. */
  private _registryIntegrations(): string[] {
    const found = new Set<string>();
    // Реестр HA нетипизирован на своей стороне, но здесь читаются ровно два
    // поля и оба защищённо, поэтому хватает минимальной структурной формы —
    // она честнее `any`: описывает то, на что код действительно опирается.
    const full = this.host._fullRegistryHass as {
      entities?: Record<string, { platform?: unknown } | undefined>;
      devices?: Record<string, { identifiers?: unknown[] } | undefined>;
    } | null | undefined;
    for (const reg of Object.values(full?.entities || {})) {
      if (reg?.platform) found.add(String(reg.platform));
    }
    for (const device of Object.values(full?.devices || {})) {
      const first = device?.identifiers?.[0];
      const domain = Array.isArray(first) ? first[0] : null;
      if (domain) found.add(String(domain));
    }
    return [...found].sort();
  }

  private _discoveryPreviewMemo: { key: string; value: { appear: number; hide: number; lights: number } } | null = null;

  /** #44 AC6: the preview runs the SAME buildDevices the plan runs — draft
   * settings in, binding sets compared. Memoised so hass ticks while the
   * section is open do not redo discovery. */
public _discoveryFilterPreview(dialog: DeviceInboxDialogState): { appear: number; hide: number; lights: number } {
    const draft = this._discoveryFilterState(dialog);
    const key = [
      draft.groupLights ? 1 : 0, draft.usesProductList ? 'p' : draft.excluded.join(','),
      this.host._cfgEpoch, this.host._regSignature,
    ].join('|');
    if (this._discoveryPreviewMemo?.key === key) return this._discoveryPreviewMemo.value;
    const ctx = {
      hass: this.host.hass,
      registry: this.host._haRegistry,
      areaToSpace: Object.fromEntries(
        Object.entries(this.host._areaToSpace).map(([a, v]) => [a, v.space]),
      ),
      markers: this.host._markers,
      showAll: this.host._showAll,
      firstSpaceId: this.host._model[0]?.id || '',
      loc: (k: string) => this.host._t(k as never),
      iconRules: this.host._iconRules,
    };
    // Two shared builders, zero copies of the filter logic: the exclusion
    // materialises through seedHiddenBindings (hidden markers), the grouping
    // changes the buildDevices candidate set — the preview diffs BOTH.
    const seededOf = (settings: object, excluded: ReadonlySet<string>) => new Set(
      seedHiddenBindings({ ...ctx, settings, excluded } as never));
    const candidatesOf = (settings: object, excluded: ReadonlySet<string>) => new Set(
      buildDevices({ ...ctx, settings, excluded } as never)
        .map((device) => device.bindingRef || device.id));
    const currentExcluded = effectiveExcludedIntegrations(this.host._settings);
    const draftSettings = { ...this.host._settings, group_lights: draft.groupLights };
    const draftExcluded = new Set(draft.excluded);
    const seededNow = seededOf(this.host._settings, currentExcluded);
    const seededNext = seededOf(draftSettings, draftExcluded);
    const candidatesNow = candidatesOf(this.host._settings, currentExcluded);
    const candidatesNext = candidatesOf(draftSettings, draftExcluded);
    let appear = 0, hide = 0, lights = 0;
    const isLight = (binding: string) => binding.includes('light.');
    for (const binding of seededNow) if (!seededNext.has(binding)) { appear++; if (isLight(binding)) lights++; }
    for (const binding of seededNext) if (!seededNow.has(binding)) { hide++; if (isLight(binding)) lights++; }
    for (const binding of candidatesNext) if (!candidatesNow.has(binding)) { appear++; if (isLight(binding)) lights++; }
    for (const binding of candidatesNow) if (!candidatesNext.has(binding)) { hide++; if (isLight(binding)) lights++; }
    const value = { appear, hide, lights };
    this._discoveryPreviewMemo = { key, value };
    return value;
  }

  /** #44: one settings write per Save; defaults are stored as ABSENCE. */
public async _saveDiscoveryFilters(dialog: DeviceInboxDialogState): Promise<void> {
    const cfg = this.host._serverCfg;
    if (!cfg) return;
    const draft = this._discoveryFilterState(dialog);
    const settings: Record<string, unknown> = { ...(cfg.settings as object) };
    if (draft.groupLights) delete settings.group_lights;
    else settings.group_lights = false;
    if (draft.usesProductList) delete settings.exclude_integrations;
    else settings.exclude_integrations = draft.excluded;
    this.host._serverCfg = { ...cfg, settings } as typeof cfg;
    this.host._deviceInboxMemo = null;
    this._discoveryPreviewMemo = null;
    this.host._regSignature = ''; // force the device rebuild to see new filters
    if (this.host._deviceInbox) {
      this.host._deviceInbox = {
        ...dialog, draftGroupLights: undefined, draftExcluded: undefined,
      };
    }
    this._saveConfig();
    this.host._maybeRebuildDevices();
    this.host.requestUpdate();
  }

  private _renderDiscoveryFilters(dialog: DeviceInboxDialogState): TemplateResult {
    const draft = this._discoveryFilterState(dialog);
    const patch = (delta: Partial<DeviceInboxDialogState>) =>
      (this.host._deviceInbox = { ...dialog, ...delta });
    const preview = dialog.filtersOpen && draft.dirty ? this._discoveryFilterPreview(dialog) : null;
    const known = this._registryIntegrations().filter((name) => !draft.excluded.includes(name));
    return disclosure({ className:'device-inbox-discovery hpf-reading-block hpf-reading-padded', action:'device-discovery-settings',
      title:this.host._t('device_inbox.filters_title' as never), open:dialog.filtersOpen, onToggle:open => patch({ filtersOpen:open }), content:html`
      <label class="hpf-check hpf-check-wrap srcrow">
        <input data-hp="field" data-field="device-discovery-group-lights" type="checkbox" .checked=${draft.groupLights}
          @change=${(event: Event) => patch({
            draftGroupLights: (event.target as HTMLInputElement).checked,
          })} />
        ${this.host._t('device_inbox.filters_group_lights' as never)}
      </label>
      <div class="device-inbox-excluded">
        <span>${this.host._t('device_inbox.filters_excluded' as never)}</span>
        <div class="device-inbox-chips">
          ${draft.excluded.map((name) => html`<span class="chip hpf-chip">${name}
            <button data-hp="action" data-action="device-discovery-exclusion-remove" data-value=${name} type="button" aria-label="×"
              @click=${() => patch({ draftExcluded: draft.excluded.filter((x) => x !== name) })}>×</button>
          </span>`)}
        </div>
        <input data-hp="field" data-field="device-discovery-exclusion" type="text" list="hp-discovery-integrations"
          placeholder=${this.host._t('device_inbox.filters_search_ph' as never)}
          @change=${(event: Event) => {
            const input = event.target as HTMLInputElement;
            const name = input.value.trim();
            if (name && !draft.excluded.includes(name)) {
              patch({ draftExcluded: [...draft.excluded, name] });
            }
            input.value = '';
          }} />
        <datalist id="hp-discovery-integrations">
          ${known.map((name) => html`<option value=${name}></option>`)}
        </datalist>
        <button data-hp="action" data-action="device-discovery-exclusions-reset" type="button" class="btn ghost" ?disabled=${draft.usesProductList}
          @click=${() => patch({ draftExcluded: null })}>
          ${this.host._t('device_inbox.filters_reset' as never)}
        </button>
      </div>
      ${preview ? html`<div class="device-inbox-preview hpf-hint">
        ${this.host._t('device_inbox.filters_preview_appear' as never, { count: String(preview.appear) })}
        · ${this.host._t('device_inbox.filters_preview_hide' as never, { count: String(preview.hide) })}
        · ${this.host._t('device_inbox.filters_preview_lights' as never, { count: String(preview.lights) })}
      </div>` : nothing}
      <button data-hp="action" data-action="device-discovery-save" type="button" class="btn on" ?disabled=${!draft.dirty}
        @click=${() => this._saveDiscoveryFilters(dialog)}>
        ${this.host._t('device_inbox.filters_save' as never)}
      </button>
    ` });
  }

public _renderDeviceInbox(): TemplateResult {
    ensureSettingsDialogStyles(this.host);
    let dialog = this.host._deviceInbox!;
    if (!dialog.busy && dialog.spaceFilter && dialog.spaceFilter !== INBOX_NO_SPACE
        && !this.host._model.some((space) => `space:${space.id}` === dialog.spaceFilter)) {
      dialog = { ...dialog, spaceFilter: '', selected: [], limit: 100 };
      this.host._deviceInbox = dialog;
    }
    const rows = this._deviceInboxRows();
    const counts = Object.fromEntries((['on_plan', 'available', 'hidden', 'readd'] as const)
      .map((category) => [category, rows.filter((row) => row.category === category
        && inboxSpaceFilterMatches(row, dialog.spaceFilter)).length]));
    const filtered = filterDeviceInbox(
      rows, dialog.tab, dialog.search, dialog.tab === 'on_plan' && dialog.onlyNew, dialog.spaceFilter,
    );
    const visible = filtered.slice(0, dialog.limit);
    this.catalogMenu.sync(visible);
    const batch = inboxBatchView(dialog, filtered); // #618 B1: On plan / Hidden only
    if (!dialog.busy && dialog.selected?.length && batch.chosen.length !== dialog.selected.length) {
      dialog = { ...dialog, selected: batch.chosen.map((row) => row.key) };
      this.host._deviceInbox = dialog;
    }
    const tabLabel = (tab: DeviceInboxCategory) => this.host._t(`device_inbox.tab_${tab}` as I18nKey);
    const emptyKey = `device_inbox.empty_${dialog.tab}` as I18nKey;
    const openVirtual = () => {
      this.host._deviceInboxReturn = { ...dialog };
      this.host._deviceInbox = null;
      this._openMarkerDialog();
      if (!this.host._markerDialog) this._closeMarkerDialog();
    };
    return html`<hp-dialog class="device-inbox-dialog ui-dialog" form-shell settings-layout .hass=${this.host._presentation}
      data-kind="device-inbox"
      .title=${this.host._t('device_inbox.title')} icon="mdi:devices" wide
      @hp-close=${() => { this.catalogMenu.dispose(); this.host._deviceInbox = null; }}>
      <div class="device-inbox" ?inert=${!!dialog.busy}>
        <div class="device-inbox-head">
          <input data-hp="field" data-field="device-catalog-search" class="device-inbox-search" type="search" autofocus
            placeholder=${this.host._t('device_inbox.search')} .value=${dialog.search}
            @input=${(event: Event) => (this.host._deviceInbox = {
              ...dialog, search: (event.target as HTMLInputElement).value, limit: 100, selected: [],
            })} />
          ${this.host.planHost.capabilities.virtualDevices ? html`<button data-hp="action" data-action="device-catalog-add-virtual" type="button" class="btn" @click=${openVirtual}>
            <ha-icon icon="mdi:map-marker-plus-outline"></ha-icon>
            ${this.host._t('device_inbox.add_virtual')}
          </button>` : nothing}
        </div>
        <div class="device-inbox-tabs" role="tablist" @keydown=${(event: KeyboardEvent) => this._deviceInboxTabKey(event)}>
          ${(['on_plan', 'available', 'hidden', 'readd'] as DeviceInboxCategory[]).map((tab) => html`
            <button data-hp="field-option" data-field="device-catalog-tab" data-value=${tab} type="button" role="tab" aria-selected=${dialog.tab === tab ? 'true' : 'false'}
              class=${dialog.tab === tab ? 'on' : ''}
              @click=${() => (this.host._deviceInbox = {
                ...dialog, tab, limit: 100, onlyNew: false, selected: [],
              })}>
              ${tabLabel(tab)} <span>${counts[tab]}</span>
            </button>`)}
        </div>
        <div class="device-inbox-filters">
          <label class="device-inbox-space-filter">${inboxT(this.host, 'device_inbox.space_filter')}
            <hp-settings-select><select data-hp="field" data-field="device-catalog-space" aria-label=${inboxT(this.host, 'device_inbox.space_filter')} ?disabled=${dialog.busy}
              @change=${(event: Event) => {
                if (!dialog.busy) this.host._deviceInbox = { ...dialog,
                  spaceFilter: (event.target as HTMLSelectElement).value, selected: [], limit: 100 };
              }}>
              <option value="" .selected=${!dialog.spaceFilter}>${inboxT(this.host, 'device_inbox.all_spaces')}</option>
              ${this.host._model.map((space) => html`<option value=${`space:${space.id}`}
                .selected=${dialog.spaceFilter === `space:${space.id}`}>${space.title}</option>`)}
              <option value=${INBOX_NO_SPACE} .selected=${dialog.spaceFilter === INBOX_NO_SPACE}>${inboxT(this.host, 'device_inbox.no_space')}</option>
            </select></hp-settings-select>
          </label>
          ${dialog.tab === 'on_plan' ? html`<label>
            <input data-hp="field" data-field="device-catalog-new" type="checkbox" .checked=${dialog.onlyNew}
              @change=${(event: Event) => (this.host._deviceInbox = {
                ...dialog, onlyNew: (event.target as HTMLInputElement).checked, limit: 100, selected: [],
              })} />${this.host._t('device_inbox.only_new')}
          </label>` : nothing}
          ${dialog.tab === 'available' ? html`<label>
            <input data-hp="field" data-field="device-catalog-entities" type="checkbox" .checked=${dialog.showEntities}
              @change=${(event: Event) => {
                this.host._deviceInboxMemo = null;
                this.host._deviceInbox = {
                  ...dialog, showEntities: (event.target as HTMLInputElement).checked, limit: 100, selected: [],
                };
              }} />${this.host._t('device_inbox.show_entities')}
          </label>` : nothing}
        </div>
        ${renderInboxBatchPanel(this.host, this._inboxBatchDeps(), dialog, batch)}
        ${this.host.planHost.capabilities.devices && dialog.tab === 'available' ? this._renderDiscoveryFilters(dialog) : nothing}
        <div class="device-inbox-results" aria-live="polite">
          ${visible.length ? visible.map((row) => {
            const primary = row.category === 'on_plan'
              ? row.canFind ? html`<button data-hp="action" data-action="device-catalog-find" data-value=${row.key} type="button" class="btn" @click=${() => this._findInboxDevice(row)}>
                  <ha-icon icon="mdi:crosshairs-gps"></ha-icon>${this.host._t('device_inbox.find')}</button>`
                : html`<button data-hp="action" data-action="device-catalog-edit" data-value=${row.key} type="button" class="btn" @click=${() => this._openInboxMarker(row)}
                    ?disabled=${!row.canEdit}>${this.host._t('device_inbox.edit')}</button>`
              : row.category === 'hidden'
                ? html`<button data-hp="action" data-action="device-catalog-show" data-value=${row.key} type="button" class="btn" @click=${() => this._setInboxHidden(row, false)}
                    title=${row.canShow ? '' : this.host._t('device_inbox.show_disabled')}
                    ?disabled=${!row.canShow}>${this.host._t('device_inbox.show')}</button>`
                : html`<button data-hp="action" data-action="device-catalog-add" data-value=${row.key} type="button" class="btn" @click=${() => this._openInboxMarker(row, true)}
                    ?disabled=${!row.canAdd}>${this.host._t(row.category === 'readd'
                      ? 'device_inbox.readd' : 'device_inbox.add')}</button>`;
            const status = row.status.kind === 'active' ? ''
              : this.host._t(`device_inbox.status_${row.status.kind}` as I18nKey);
            return html`<article data-hp="device-catalog-row" data-id=${row.kind === 'virtual' ? row.markerId : row.key} class=${batch.batchTab ? 'device-inbox-row has-select hpf-reading-block hpf-reading-padded' : 'device-inbox-row hpf-reading-block hpf-reading-padded'}
              data-key=${row.key} data-binding=${row.binding} data-category=${row.category} data-status=${row.kind === 'virtual' ? 'virtual' : row.status.kind}>
              ${renderInboxRowSelect(this.host, dialog, batch, row)}
              <ha-icon class="device-inbox-icon hpf-reading-avatar" .icon=${row.icon}></ha-icon>
              <div class="device-inbox-copy">
                <div class="device-inbox-name"><b>${row.name}</b>
                  ${row.isNew ? html`<span class="device-inbox-new hpf-tag">${this.host._t('device_inbox.new')}</span>` : nothing}
                </div>
                <div class="device-inbox-meta">
                  ${[row.model, row.integration, row.spaceName || inboxT(this.host, 'device_inbox.no_space'), row.areaName].filter(Boolean).join(' · ')}
                </div>
                <div class="device-inbox-reason">
                  ${row.kind === 'virtual' ? inboxT(this.host, 'device_inbox.reason_virtual')
                    : row.reason === 'excluded_integration' && row.integration
                    ? this.host._t('device_inbox.reason_excluded_integration',
                        { integration: row.integration })
                    : this.host._t(`device_inbox.reason_${row.reason}` as I18nKey)}
                  ${status ? html`<span class="device-inbox-status">${status}</span>` : nothing}
                </div>
                <code>${row.kind === 'virtual' ? row.key : row.binding}</code>
              </div>
              <div class="device-inbox-actions">
                ${primary}
                ${row.canEdit || row.canHide || row.category === 'available'
                    || row.category === 'hidden' || this.host._bindingHasHaPage(row.binding) ? html`
                  <div class="device-inbox-menu">
                    <button type="button" data-hp="action" data-action="device-catalog-menu" data-value=${row.key} class="btn ghost" aria-label=${this.host._t('device_inbox.more_actions')}
                      aria-haspopup="menu" aria-expanded=${String(this.catalogMenu.isOpen(row.key))} @click=${(event: MouseEvent) => this.catalogMenu.open(event, row)}
                      title=${this.host._t('device_inbox.more_actions')}>
                      <ha-icon icon="mdi:dots-vertical"></ha-icon>
                    </button>
                    ${this.catalogMenu.render(row.key)}
                  </div>` : nothing}
              </div>
            </article>`;
          }) : html`<div class="device-inbox-empty hpf-empty-state hpf-empty-state-list">${this.host._t(emptyKey)}</div>`}
        </div>
        ${filtered.length > visible.length ? html`<button data-hp="action" data-action="device-catalog-more" type="button" class="btn device-inbox-more"
          @click=${() => (this.host._deviceInbox = { ...dialog, limit: dialog.limit + 100 })}>
          ${this.host._t('device_inbox.show_more')} (${filtered.length - visible.length})
        </button>` : nothing}
      </div>
      <div slot="footer" class="row">
        <button type="button" class="btn ghost" data-hp="dialog-cancel" @click=${() => { this.catalogMenu.dispose(); this.host._deviceInbox = null; }}>
          ${this.host._t('btn.close')}</button>
      </div>
    </hp-dialog>`;
  }

public _markerValueBadgeFields(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>,
  ): Pick<Marker, 'value_badge'> | Record<string, never> {
    return valueBadgeWriteFields({
      touched: d.valueBadgeTouched,
      originalHas: d.originalHasValueBadge,
      original: d.originalValueBadge,
      enabled: d.valueBadgeEnabled,
      source: d.valueBadgeSource,
      position: d.valueBadgePosition,
    });
  }

public _markerValueSourceFields(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>,
  ): Pick<Marker, 'value_source'> | Record<string, never> {
    return valueSourceWriteFields({
      touched: d.valueSourceTouched,
      originalHas: d.originalHasValueSource,
      original: d.originalValueSource,
      source: d.valueSource,
    });
  }

public _markerDraft(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>): Marker | null {
    if (d.bindingMode === 'ha' && (!d.binding || d.binding === 'virtual')) return null;
    const roomRef = parseRoomRef(d.room);
    const id = markerIdForBinding(d.binding, d.devId, () => '__hp_device_preview__');
    const previous = this.host._markers.find((marker) => marker.id === id || marker.id === d.devId);
    const controls = persistedExternalControls(
      d.binding, d.controls, this.host._bindingEntities(d.binding),
    );
    const effectiveTapAction = this._effectiveStoredTapAction(d);
    const marker: Marker = {
      id,
      binding: d.binding,
      name: d.name.trim() || null,
      icon: d.icon || null,
      display: d.display !== 'badge' ? d.display : null,
      ripple_color: d.rippleColor || null,
      ...markerHeightFields(d, this.host._imperial, this._markerHeightLimit(d)),
      ripple_size: d.rippleSize !== 1.5 ? d.rippleSize : null,
      size: d.size !== 1 ? d.size : null,
      angle: d.angle || null,
      ...this._markerTapActionFields(d),
      ...this._markerToggleEntityFields(d),
      tap_target: effectiveTapAction === 'run' ? d.tapTarget || null : null,
      tap_confirm: d.tapConfirm ? true : null,
      controls: controls.length ? controls : null,
      ...this._markerLightFields(d),
      ...this._markerValueBadgeFields(d),
      ...this._markerValueSourceFields(d),
      ...markerStateSourceFields(d),
      ...markerMoreInfoFields(d),
      ...(d.alertSources === undefined ? {} : { alert_sources: d.alertSources }),
      use_climate_temp: d.useClimateTemp ? true : null,
      ...markerBatteryFields(d.hideBattery),
      ...markerSignalFields(d.hideSignal),
      glow_radius_cm: (() => {
        const value = strictNumber(d.glowRadius);
        if (value == null || value <= 0) return null;
        return Math.round(this.host._imperial ? value * 30.48 : value * 100);
      })(),
      model: d.model.trim() || null,
      link: d.link.trim() || null,
      description: d.description.trim() || null,
      pdfs: d.pdfs,
      hidden: d.hideFromPlan,
      vacuum: previous?.vacuum || null,
    };
    const previousExplicit = !!previous && (
      (typeof previous.area === 'string' && previous.area.length > 0)
      || (previous.area === null && !!previous.space && !!previous.room_id)
    );
    if (d.binding === 'virtual' || d.roomTouched) {
      marker.space = roomRef?.space || (d.binding === 'virtual' ? this.host._space : null);
      marker.area = roomRef?.area || null;
      marker.room_id = roomRef?.roomId || null;
    } else if (previousExplicit) {
      marker.space = previous!.space;
      marker.area = previous!.area;
      marker.room_id = previous!.room_id;
    }
    return marker;
  }

public _markerPreviewDevice(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>): DevItem | null {
    const marker = this._markerDraft(d);
    if (!marker) return null;
    const key = `${this.host._haRegistry.revision}\n${contentFingerprint(this.host._markers)}\n${JSON.stringify(marker)}`;
    if (this.host._markerPreviewMemo?.key === key) return this.host._markerPreviewMemo.device;
    const device = deviceFromMarkerDraft({
      hass: this.host.hass,
      registry: this.host._haRegistry,
      areaToSpace: Object.fromEntries(
        Object.entries(this.host._areaToSpace).map(([area, value]) => [area, value.space]),
      ),
      marker,
      siblingMarkers: this.host._markers,
      settings: this.host._settings,
      excluded: this.host._excluded,
      showAll: this.host._showAll,
      firstSpaceId: this.host._model[0]?.id || this.host._space,
      loc: (key) => this.host._t(key),
      iconRules: this.host._iconRules,
    });
    this.host._markerPreviewMemo = { key, device };
    return device;
  }

public _markerPreviewDevices(preview: DevItem): readonly DevItem[] {
    const memo = this.host._markerPreviewDevicesMemo;
    if (memo?.base === this.host._devices && memo.preview === preview) return memo.devices;
    const devices = [...this.host._devices.filter((item) => item.id !== preview.id), preview];
    this.host._markerPreviewDevicesMemo = { base: this.host._devices, preview, devices };
    return devices;
  }

public _toggleIntent(
    device: DevItem,
    devices: readonly DevItem[] = this.host._devices,
  ): ResolvedToggleIntent | null {
    // #357: the View card owns toggle resolution — a plain tap must work on a
    // cold tab that never loaded this runtime. Editor consumers delegate back.
    return this.host._toggleIntent(device, devices);
  }

public _toggleIntentForDialog(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>,
  ): ResolvedToggleIntent | null {
    const preview = this._markerPreviewDevice(d);
    if (!preview) return null;
    const devices = this._markerPreviewDevices(preview);
    return this._toggleIntent(preview, devices);
  }

public _toggleStateText(entityId: string, fallback: string): string {
    return this.host._toggleStateText(entityId, fallback);
  }

public _toggleConfirmationStateText(target: ResolvedToggleTarget): string {
    return this.host._toggleConfirmationStateText(target);
  }

public _toggleConfirmationLines(intent: ResolvedToggleIntent): string[] {
    return this.host._toggleConfirmationLines(intent);
  }

public _toggleHintLines(intent: ResolvedToggleIntent | null): string[] {
    if (!intent) return [];
    const effect = (value: ToggleNextEffect): string =>
      this.host._t(`marker.toggle_effect_${value.replace('-', '_')}` as I18nKey);
    const skipReason = (value: ToggleSkipReason): string =>
      this.host._t(`marker.toggle_skip_${value.replace('-', '_')}` as I18nKey);
    return formatToggleIntent(intent, {
      single: (target) => {
        if ('via' in target && target.via === 'virtual-light') {
          return this.host._t('marker.virtual_light_target', { name: target.name });
        }
        const entityId = target.entityId || ('ref' in target ? target.ref : '');
        const name = target.name || entityId;
        return this.host._t('marker.toggle_hint_single', { name, id: entityId });
      },
      group: (targets) => this.host._t('marker.toggle_hint_group', {
        count: targets.length,
        names: targets.map((target) => `${target.name} (${target.entityId})`).join(', '),
      }),
      currentNext: (target, next) => target.via === 'virtual-light'
        ? this.host._t('marker.virtual_light_current', {
          state: this.host._t(target.state === 'on'
            ? 'marker.virtual_light_state_on' : 'marker.virtual_light_state_off'),
          effect: effect(next),
        })
        : this.host._t('marker.toggle_hint_current', {
          state: this._toggleStateText(target.entityId, target.state),
          effect: effect(next),
        }),
      groupCurrentNext: (targets, next) => this.host._t('marker.toggle_hint_group_current', {
        on: targets.filter((target) => target.state === 'on').length,
        count: targets.length,
        effect: effect(next),
      }),
      skipped: (targets) => this.host._t('marker.toggle_hint_skipped', {
        count: targets.length,
        targets: targets.map((target) => {
          const id = target.entityId || target.ref;
          return `${target.name || id} (${id}: ${skipReason(target.reason)})`;
        }).join(', '),
      }),
      none: (reason: ToggleNoneReason) =>
        this.host._t(`marker.toggle_none_${reason.replaceAll('-', '_')}` as I18nKey),
    });
  }

public _effectiveStoredTapAction(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>, primaryDomain?: string,
  ): string {
    return d.tapActionTouched
      ? d.tapAction
      : projectedTapAction(
          d.originalHasTapAction ? d.originalTapAction : null,
          primaryDomain,
        );
  }

public _effectiveMarkerTapAction(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>,
    preview = this._markerPreviewDevice(d),
  ): string {
    return this._effectiveStoredTapAction(d, toggleDefaultDomain(preview ?? undefined));
  }

public _announceToggleDraft(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>,
  ): NonNullable<HouseplanEditorHostPort['_markerDialog']> {
    const preview = this._markerPreviewDevice(d);
    const next = !d.tapActionTouched
      ? { ...d, tapAction: this._effectiveMarkerTapAction(d, preview) }
      : d;
    const text = next.tapAction === 'toggle'
      ? this._toggleHintLines(this._toggleIntentForDialog(next)).join(' ')
      : '';
    return { ...next, tapHintAnnouncement: text };
  }

public _valueBadgeForBinding(
    d: NonNullable<HouseplanEditorHostPort['_markerDialog']>, binding: string,
  ): Pick<NonNullable<HouseplanEditorHostPort['_markerDialog']>,
    'valueBadgeEnabled' | 'valueBadgeSource' | 'valueBadgeTouched'> {
    const draft = {
      ...d, binding,
      valueBadgeEnabled: false, valueBadgeSource: null, valueBadgeTouched: true,
    };
    const device = this._markerPreviewDevice(draft);
    if (!device) return { valueBadgeEnabled: false, valueBadgeSource: null, valueBadgeTouched: true };
    const lightDevices = [...this.host._devices.filter((item) => item.id !== device.id), device];
    const candidates = valueBadgeCandidates(this.host._planHass, device, lightDevices);
    const source = recommendedValueBadgeSource(this.host._planHass, device, candidates);
    return {
      valueBadgeEnabled: d.valueBadgeEnabled && !!source,
      valueBadgeSource: source,
      valueBadgeTouched: true,
    };
  }

public _markerSpatialSource(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>) {
    const device = this._markerPreviewDevice(d);
    if (!device) return null;
    const preview = { ...device, hidden: false };
    return selectSpatialGlowSource(resolvedLightSources(this.host._planHass, [
      ...this.host._devices.filter((item) => item.id !== preview.id), preview,
    ], null, this.host._virtualLights).filter((source) => source.device.id === preview.id));
  }

public _markerAutoHasSpatialSource(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>): boolean {
    const autoDraft = { ...d, lightRole: 'auto' as const, lightRoleTouched: true };
    const device = this._markerPreviewDevice(autoDraft);
    return !!device && hasOwnSpatialSource(this.host._planHass, { ...device, hidden: false });
  }

public _setMarkerLightRole(role: 'auto' | 'always' | 'never'): void {
    const d = this.host._markerDialog;
    if (!d) return;
    this.host._markerDialog = { ...d, lightRole: role, lightRoleTouched: true };
  }

public _controlRefInfo(ref: string): { label: string; sub: string; icon: string; warning: boolean } {
    if (!ref.startsWith('marker:')) {
      const deviceId = this.host._fullRegistryHass.entities[ref]?.device_id;
      const registryDevice = deviceId ? this.host._fullRegistryHass.devices[deviceId] : null;
      const saved = this.host._markers.find(marker => marker.binding === `entity:${ref}`
        || !!deviceId && marker.binding === `device:${deviceId}`);
      return {
        label: saved?.name || registryDevice?.name_by_user || registryDevice?.name
          || this.host.planHost.environment.states[ref]?.attributes?.friendly_name || ref,
        sub: ref,
        icon: ref.startsWith('light.') ? 'mdi:lightbulb' : 'mdi:toggle-switch',
        warning: !this.host._planEntityAvailable(ref),
      };
    }
    const id = ref.slice('marker:'.length);
    const marker = this.host._markers.find((item) => item.id === id);
    const device = this.host._devices.find((item) => item.id === id);
    if (!marker || marker.removed || marker.is_light !== true) {
      return {
        label: this.host._t('marker.control_missing_label'),
        sub: `${this.host._t('marker.control_broken')} (${ref})`,
        icon: 'mdi:alert-outline', warning: true,
      };
    }
    const space = this.host._serverCfg?.spaces.find((item) => item.id === (device?.space || marker.space));
    const stateful = !!device && ownControllableEntities(device).length > 0;
    return {
      label: marker.name || device?.name || id,
      sub: [space?.title || device?.space || marker.space, marker.room_id || device?.area,
        stateful ? '' : this.host._t('marker.control_passive')].filter(Boolean).join(' · '),
      icon: marker.icon || device?.icon || 'mdi:lightbulb-outline',
      warning: marker.hidden === true || device?.hidden === true,
    };
  }

public _valueBadgeCandidateLabel(candidate: ValueBadgeCandidate): string {
    const source = candidate.source;
    if (source.kind === 'derived_lqi') return this.host._t('marker.value_badge_lqi');
    if (source.kind === 'derived_marker_state') {
      return this.host._t('marker.value_badge_marker_state', { name: candidate.label });
    }
    if (source.kind === 'entity_state') {
      return this.host._t('marker.value_badge_state', { name: candidate.label });
    }
    const entityName = this.host.planHost.environment.states[source.entity_id]?.attributes?.friendly_name
      || this.host._fullRegistryHass.entities[source.entity_id]?.name || source.entity_id;
    return this.host._t(`marker.value_badge_attr_${source.attribute}` as I18nKey, { name: entityName });
  }

public _controlCandidates(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>): {
    value: string; label: string; sub: string; icon: string;
  }[] {
    const currentId = this._markerDraft(d)?.id || d.devId || '';
    const plan: { value: string; label: string; sub: string; icon: string; search: string }[] = [];
    const coveredEntities = new Set<string>();
    for (const marker of this.host._markers) {
      if (marker.id === currentId || marker.removed || marker.hidden || marker.is_light !== true) continue;
      if (marker.binding !== 'virtual' && this.host._bindingStatus(marker.binding).kind !== 'active') continue;
      const device = this.host._devices.find((item) => item.id === marker.id);
      if (!device || device.hidden) continue;
      const info = this._controlRefInfo(`marker:${marker.id}`);
      for (const eid of ownControllableEntities(device)) coveredEntities.add(eid);
      plan.push({
        value: `marker:${marker.id}`, label: info.label, sub: info.sub, icon: info.icon,
        search: `${info.label} ${info.sub} ${marker.id} ${ownControllableEntities(device).join(' ')}`.toLowerCase(),
      });
    }
    const ha = Object.keys(this.host.planHost.environment.states || {})
      .filter((eid) => isControllable(eid) && !coveredEntities.has(eid)
        && effectiveMarkerControls(d.binding, [eid], this.host._bindingEntities(d.binding)).length > 0
        && this.host._planEntityAvailable(eid))
      .map((eid) => {
        const info = this._controlRefInfo(eid);
        return { value: eid, label: info.label, sub: eid, icon: info.icon,
          search: `${info.label} ${eid}`.toLowerCase() };
      });
    const q = d.controlsFilter.trim().toLowerCase();
    return [...plan, ...ha]
      .filter((item) => !d.controls.includes(item.value) && (!q || item.search.includes(q)))
      .slice(0, 12)
      .map(({ search: _search, ...item }) => item);
  }

public _addControlRef(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>, ref: string): void {
    if (ref.startsWith('marker:')) {
      const controllerId = this._markerDraft(d)?.id || d.devId || '';
      if (!controllerId) {
        this.host._showToast(this.host._t('toast.marker_binding_required'), 'toast.marker_binding_required');
        return;
      }
      const targetId = ref.slice('marker:'.length);
      const draft = this._markerDraft(d);
      const graph = draft
        ? [...this.host._markers.filter((marker) => marker.id !== controllerId), draft]
        : this.host._markers;
      if (markerControlWouldCycle(graph, controllerId, targetId)) {
        this.host._showToast(this.host._t('toast.marker_control_cycle'), 'toast.marker_control_cycle');
        return;
      }
    }
    this.host._markerDialog = this._announceToggleDraft({
      ...d, controls: [...d.controls, ref], controlsFilter: '',
    });
  }

public _setMarkerGlowMode(mode: 'auto' | 'color' | 'fixed'): void {
    const d = this.host._markerDialog;
    if (!d) return;
    if (mode === 'auto') {
      this.host._markerDialog = { ...d, glowMode: mode, glowTouched: true };
      return;
    }
    const source = this._markerSpatialSource(d);
    const values = resolveGlowValues(
      source ? this.host._planHass.states[source.eid] : undefined,
      null,
      this.host._fillColors.glow_light.c,
    );
    const needColor = !d.glowColorDrafted;
    const needBrightness = mode === 'fixed' && !d.glowBrightnessDrafted;
    this.host._markerDialog = {
      ...d,
      glowMode: mode,
      glowColor: needColor ? values.c : d.glowColor,
      glowBrightness: needBrightness ? Math.max(1, Math.round(values.bri * 100)) : d.glowBrightness,
      glowColorDrafted: true,
      glowBrightnessDrafted: d.glowBrightnessDrafted || mode === 'fixed',
      glowTouched: true,
    };
  }

public _renderRadarSection(d: NonNullable<HouseplanEditorHostPort['_markerDialog']>, device: DevItem | null, placement: 'main' | 'additional' = 'main'): TemplateResult {
    return renderRadarSection({
      dialog: d,
      device,
      registryHass: this.host._fullRegistryHass,
      planHass: this.host._planHass,
      hass: this.host.hass,
      spaceModelById: (id) => this.host._spaceModelById(id),
      currentSpace: () => this.host._spaceModel(),
      contentItems: (space) => this.host._contentItems(space),
      position: (item) => this.host._pos(item),
      updateDialog: (patch) => {
        const current = this.host._markerDialog;
        if (!current) return;
        if (patch.radarRemove && !current.radarRemove) rememberMarkerRadarRemoval(this.host, current);
        this.host._markerDialog = { ...current, ...patch };
      },
      dialogDeviceId: () => this.host._markerDialog?.devId,
      t: (key, vars) => this.host._t(key, vars),
      st: settingsCopy(this.host).st,
      toolsT: key => this._toolsT(key),
      help: (key) => this._help(key),
      boolInput: (value, change, fieldId) => this._boolInput(value, change, false, fieldId),
      toast: (message, id) => this.host._showToast(message, id),
      setup: this._radarSetup,
      configRev: this.host._cfgRev,
    }, placement);
  }

public _renderMarkerDialog(): TemplateResult { return renderMarkerDialog.call(this); }

public _renderSpaceDialog(): TemplateResult { return renderSpaceSettingsDialog.call(this); }

public _renderMergeDialog(): TemplateResult {
    const d = this.host._mergeDialog!;
    const rooms = this.host._spaceModel()?.rooms || [];
    const opt = (id: string, key: 'a' | 'b') => {
      const r = rooms.find((x) => x.id === id);
      const area = r?.area ? this.host.planHost.environment.registry.areas[r.area]?.name : null;
      return html`<label class="hpf-check hpf-check-wrap srcrow">
        <input data-hp="field" data-field="mergekeep" data-value=${key} type="radio" name="mergekeep" .checked=${d.pick === key}
          @change=${() => (this.host._mergeDialog = { ...d, pick: key })} />
        <span>${r?.name || ''} <span class="muted">· ${area || this.host._t('merge.no_area')}</span></span>
      </label>`;
    };
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this.host._presentation} data-kind="room" .title=${this.host._t('merge.header')} icon="mdi:vector-union"
      @hp-close=${() => (this.host._mergeDialog = null)}>
        <div class="body">
          <p class="muted">${this.host._t('merge.hint')}</p>
          <label>${this.host._t('merge.keep')}</label>
          ${opt(d.aId, 'a')}
          ${opt(d.bId, 'b')}
          ${d.removedOpenings.length ? html`
            <p>${this.host._t('merge.remove_openings')}</p>
            <ul data-hp="merge-removed-openings">
              ${d.removedOpenings.map(opening => html`<li>${this.host._t(
                'confirm.delete_partition_openings_item', {
                  type: this.host._t(`opening.${opening.type}` as I18nKey),
                  length: formatLength(renderLengthToCm(opening.length * NORM_W), this.host._imperial),
                },
              )}</li>`)}
            </ul>` : nothing}
        </div>
        <div class="row" slot="footer">
          <span class="spacer"></span>
          <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this.host._mergeDialog = null)}>${this.host._t('btn.cancel')}</button>
          <button class="btn on" data-hp="dialog-confirm" @click=${() => this._commitMerge()}>
            <ha-icon icon="mdi:check"></ha-icon>${this.host._t('btn.save')}
          </button>
        </div>
    </hp-dialog>`;
  }

public _renderRoomDialog(): TemplateResult { return renderRoomSettingsDialog.call(this); }
}
