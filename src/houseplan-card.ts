import { Floor3dIdle } from './floor-3d-idle';
import { roofFits } from './roof-window-geometry';
import { capturePointer } from './capture-pointer';
import { stairFinishes, type Stair } from './stairs';
import { EditorSessions, samePlanCamera, type EditorSessionsHost, type PlanCameraBookmark } from './editor-session';
import { EDITORS, modeEditorOwnsMarkers } from './editor-registry';
import type { ModeEditor } from './editors/mode/mode-editor';
import { bindEditorState } from './editors/state/bind';
import { DecorEditorState, decorReactiveState } from './editors/state/decor';
import { DevicesEditorState, devicesReactiveState } from './editors/state/devices';
import { PlanEditorState, planReactiveState, type WallThickSource } from './editors/state/plan';
import { architectureFinishScene } from './finishes/scene';
import { finishAssetIds } from './surface-finish';
import { lightModelHidden, lightModelsByMarker, lightModelsPresent, lightRuntime, lightEditorModule } from './light-model-gate';
import { firstPlan, firstPlanStyles, loadFirstPlanExample } from './first-plan';
import { SnapPreference, snapOptions } from './snap-step';
import { RENDER_UNITS_PER_CM, renderLengthToCm, renderLengthFromCm, renderAreaToM2 } from './physical-coordinates';
import { AgentFloorController, type AgentFloorTranslate } from './agent-floor-controller';
import { renderAgentEditEntry, renderAgentEditReview, renderAgentFloorDialog,
  renderAgentFloorEmpty, renderAgentFloorEntry } from './agent-floor-dialog';
import { RoofWindowRuntime, type RoofWindowHost } from './roof-windows';
import { architecturalFloorTone } from './iso-architectural-tone';
import { clearModelViews, ensureModelViews, loadedModelAssets, modelRevision, modelStatus, modelTopView, modelViewFailures, modelViewsReady, resumeModelViews,
  prepareFloorModels, visibleModelShapes, MODEL_WAIT_MS } from './model-assets';
import { FurnitureCatalogClient } from './furniture-catalog';
import { furnitureCatalogAboutStyles, renderFurnitureCatalogAbout } from './furniture-catalog-about';
import { ReleaseNoticePlacement, releaseNoticeStyles, renderReleaseNotice, type NoticeAction } from './release-notice';
import { ReleaseNotice, type NoticeContext } from './release-notice-state';
import type { StockFurnitureModel } from './editors/decor/types';
import { HaPlanHost } from './ha-plan-host';
import { FloorCacheRuntime } from './floor-cache-runtime';
import { deferModePlanControlInk, modePlanControlSlices, type ModePlanControlInk,
  type ModePlanControlSlice } from './mode-plan-control-ink';
import { floorCacheKeys, cacheSha256, cacheSpaceCoordinates } from './floor-cache-key';
import { CANONICAL_VIEW_BASIS } from './view-coordinate-basis';
import { projectRadarViewFrames, ViewPlanProjection } from './view-source-coordinates';
import { captureFloorPreview, renderFloorPreview } from './floor-cache-preview';
import { StartupFloor, type StartupSelection } from './startup-floor';
import { serializeStartupFloor } from './startup-floor-svg';
import { decodeStartupGeometry, decodeStartupRaster, encodeStartupGeometry, encodeStartupRaster, isStartupSourceStamp, startupGeometryImage,
  startupRasterRect, startupWireAvailable, type StartupGeometry, type StartupVector } from './startup-floor-wire';
import { isoDeviceFitInputs, nominalDeviceCore } from './iso-overlay-fit-inputs';
import { prepareIsoWallBase, restoreFloorGeometrySemantics, type FloorGeometryFrame, type IsoWallBaseEntry } from './floor-geometry-frame';
import { cleanFloorFromData } from './clean-floor';
import { geometryWorkSnapshot } from './geometry-work';
import { haValueFormatters } from './ha-value-formatters';
import { haIntegrationMetadataSource, type IntegrationMetadataSource } from './integration-provider';
import { acquireButtonTabFocus } from './ui-button-tab-focus';
import type { PlanHost, HostEnvironment, HostPresentationContext } from './plan-host';
import { live } from 'lit/directives/live.js';
import { ref } from 'lit/directives/ref.js';
import { StartupStatusMotion } from './startup-status';
import { styleMap } from 'lit/directives/style-map.js';
import { renderModeSceneLayers, type ModeSceneLayer } from './mode-scene-layers';
import { guard } from 'lit/directives/guard.js';
import { ModeTransitionPresentation } from './mode-transition-presentation';
import { liveRuntimeCode } from './view-runtime-code';
import { callout, field, rangeLine, ensureFormKitStyles } from './editors/form-kit';
import { sendHouseplanWrite } from './large-write-transport';
import { resolvedOpeningAmount, resolveOpeningVisual, openingWindowHandleSides, openingTransmissionIntervals } from './opening-features';
import { offsetOpeningProjection } from './opening-optics';
import { annotateSpaceGraphOpeningRuns } from './graph-opening-run';
import { ensureCompactDialogStyles } from './compact-dialog-styles';
import { subscribeHouseplanEvent, type HouseplanEventName } from './houseplan-event-sync';
import { subscribeExternalScreenConfig, ExternalConfigStreamRecovery } from './external-screens-events';
import { renderDeviceIssues } from './device-issues-view';
import { DeviceSignalController, directSignalReadings } from './device-signal-runtime';
import { ExternalAlertsRuntime } from './external-alerts-runtime';
import { roomNameColorOf, spaceDraftAppearanceOf } from './room-appearance';
import { decorTextElementId } from './decor-text-element';
import { headerContentWidth, renderHeaderSpaceNavigation } from './header-space-select';
import { capabilityHost, hasMarkers } from './plan-capabilities';
import { PANEL_HEADER_COMPACT_SPACES_PHASE, SNAP_STEP_CONTROL_CLASS, PanelHeaderMemo, measurePanelHeader, applyPanelHeaderChoice, panelHeaderWidth,
  type PanelHeaderMeasurement, type PanelHeaderSpaces } from './panel-header-flow';
import { panelMenuKey, panelMenuState, renderPanelMenu } from './panel-header-menu';
import type { HeaderActionsMenu } from './header-actions-menu';
import { DeviceRosterStateKey } from './device-roster-state-key';
import { DemandSpaceModels } from './demand-space-models';
import { snapshotConsumerDemand, type SnapshotConsumerDemand } from './render-snapshot-consumers';
/**
 * House Plan Card — an interactive house plan as a native Lovelace card.
 * Configuration sources:
 *  1) SERVER (the houseplan integration, WS houseplan/config/get) — spaces, plans,
 *     rooms, device overrides, virtual devices. Coordinates are NORMALIZED (0..1).
 *  2) LEGACY fallback — baked-in country-house data (src/data/*), coordinates in a 1489×1053 canvas.
 * The icon layout is stored on the server (houseplan/layout/*), fallback — localStorage.
 */
import { ledAnchor, ledRelease, ledRuntime, ledStripsByMarker, ledVisible } from './led-strip-gate';
import { previewVacuumTrailStyle, vacuumTrailCss } from './vacuum-trail-style';
import { visibleIconMarkers } from './device-icon-roster';
import { roomCo2Text } from './room-co2';
import { sceneGestureFromPath } from './canvas-surface-gestures';
import { DeviceDragRetirement } from './device-drag-retirement';
import { BackupImportIntent, backupImportAllowed } from './backup-import-intent';
import { deviceBatteryModeOf, showDeviceBatteryOf } from './device-battery-settings';
import { effectiveShowLqi, signalVisibilityOverrideOf } from './signal-visibility';
import { ZoomScaleActivity } from './zoom-scale-activity';
import { ledEditorModule } from './led-strip-gate';
import { ledButton, ledEditorFor, ledHistory, ledImportNote, ledSection, ledWallsNote } from './led-strip-card';
import { LitElement, html, svg, render as renderDetached, nothing, noChange, TemplateResult, PropertyValues, type PropertyDeclaration } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { repeat } from 'lit/directives/repeat.js';
import './hp-dialog';
import { dialogPresence } from './dialog-presence';
import type { HpDialog } from './hp-dialog';
import {ToastPresentation, type ToastContext, type ToastCallback} from './toast-presentation';
import type { OptimizePlansDialogState } from './optimize-plans-dialog';
import './hp-confirm';
import {
  HpConfirmController,
  type HpConfirmDecision,
  type HpConfirmRequest,
  type HpConfirmState,
} from './danger-confirm';
import type { SupportDialogState } from './support-feedback';
import type { ColorPickerLabels } from './hp-color-opacity';
import { compileIconRules, iconFor, type CompiledIconRule } from './rules';
import {
  snapToGrid, samePoint, pointInPolygon, segmentCm, formatLength, roomEdges, roomPoly,
  paperRoomShapes, islandsOf, distToSegment, outlineWithout, segmentAngle, is45, isExact45Vector,
  beginSpaceSwipePointer, classifySpaceDrag, spaceSwipeTargetForOwner, clampScale,
  roomFillModeOf, roomGlowOf,
  fitView, declump, safeUrl, floorsOf, type FloorInfo, stateIcon, diffNewDevices,
  isControllable, spaceDisplayOf, resolveEffectiveRoomFill, fillColorsOf, customFillOf,
  roomCustomFillOf, DEFAULT_CUSTOM_FILL, type FillColors,
  type ResolvedRoomFill, runServiceFor, stageBgOf, showRoomTooltipOf, volumetricViewOf, type SpaceDisplay,
  referencedContentUrls, normalizeDeviceDisplay, isAlarmCapable, displayIsNeutral,
  type SpaceSwipePointerStart, liveText, hassValue,
  decorTextLines,
  foregroundCutMode,
} from './logic';
import { type SafeResizePlan, type SafeResizeResolution } from './resize';
import { formatArea } from './area-format';
import { type ResizeAreaPlacement } from './resize-labels';
import {
  computeSunRays, solarWindowOpenings, dayPhase, northDegOf, bgModeOf, sunRaysOn, sunRayOriginOf,
  sunStateOf, rayPeakAlpha, raysVisible, rayColor, RAY_FADE_MS, type SunRay,
  rayStops, resolveDayCycle, type DayCycleState,
  rayRimEdges, rimStops, rimPeakAlpha, RIM_COLOR, type SunRayOrigin,
} from './sun';
import { resolveSunAccess, sunBarrierLines } from './sun-access';
import { renderDayCycleEnvironment } from './day-cycle-render';
import type { BackgroundMedia } from './space-background-media';
import { backgroundAssetId, backgroundClock, hasActiveBackground, spaceBackgroundOf } from './space-background';
import { lightingSpaceOf } from './space-lighting-settings';
import { dayCycleClock, moonLayer, moonSkyState } from './moon-gate';
import { renderPaperShapes, type PaperShape } from './render/paper-scene';
import {
  furnitureGraphic, furnitureArtIsLazy,
  furniturePlanScreenScale, furnitureStrokePx,
  furnitureRenderTransform,
} from './furniture';
import {
  degradeWalls, cmToField, wallCmToUnits, wallEdgeBodies, wallBodiesGeometry, wallBodiesUnionPath,
  innerContourForRoom, roomWallProfile, outsetContour, openingInnerFaceOffsetFromIndex,
  openingTunnelGeometriesFromIndex, openingWallIndex as buildOpeningWallIndex, drawWallPreviewD,
  DRAW_WALL_DEFAULT_CM, normalizeWallIntervals, intervalCmAt, wallBodyNeedsSolid,
  wallHatchNeedsSolid, wallHatchSceneStep, HATCH_BASE_STEP_UNITS, type OpeningTunnelGeometry,
  type OpeningWallIndex, type WallEntry,
} from './wall-thickness';
import type { JunctionLimitViolation, JunctionSharedGeometry } from './junction-limits';
import { ContentSigner } from './signing';
import {
  resolveInitialSpace, settleBestEffort,
  type FixedFloorSelection, type InitialSpaceSelection,
} from './initial-load';
import { TouchGestureClickGuard } from './touch-gesture-click-guard';
import { KioskHoldGesture } from './kiosk-hold';
import { cardScreenRoute,
  NO_ROUTE_KIOSK, normalizeRouteKiosk, sameRouteKiosk, resolvePresentationFloor,
  presentationRouteOwner, type RouteKiosk,
} from './route-kiosk';
import { KioskCarousel } from './kiosk-carousel';
import { KioskSpaceNavigation, renderKioskSpaceNavigation } from './kiosk-space-navigation';
import { PlanHassProjection } from './plan-hass-projection';
import { acceptTapConfirmation, currentMarkerActionDevice, currentMarkerSettingsDevice, markerSettingsTargetKey, infoCardRowContextKey, openingActionTargetCurrent } from './view-action-context';
import { ViewHoldGesture } from './view-hold';
import { DeviceHitController, deviceLayerMutated, observeDeviceHitGeometryScroll } from './device-hit-owner';
import { selectActiveSpaceModel, selectSpaceModelById } from './space-model-selection';
import { spaceHasContent } from './space-content';
import { roomTempRangeFromDraft, type SpaceDialogState } from './space-dialog';
import { adoptEcovacsSources, projectEcovacsSources, ecovacsSourceAllowed } from './vacuum-ecovacs-client';
import {
  Affine, applyAffine, readVacTelemetry, isVacMoving, vacTrailMode,
  vacMapIdFromAttrs, vacMapIdWithFallback, parseVacSourceCandidate, resolveVacSource,
  normalizeVacPath,
  VAC_TELEPORT_GAP_MS, VAC_STALE_MS, FitParams, Pt as VacPt, type VacPath, type VacSourceCandidate,
  type VacSourceResolution, type VacSourceStatus,
} from './vacuum';
import {
  planVacuumOverlay, routeWarningKey, type VacuumRouteResolution,
} from './vacuum-routes';
import { resolveVacuumRuntimeSource, type VacuumRuntimeSource } from './vacuum-runtime-source';
import { syncVacuumTips } from './vacuum-view';
import { VacuumPathGeometryCache, VAC_RENDER_POINT_BUDGET } from './vacuum-path-geometry';
import { recordLocalVacuumPosition, type LocalVacuumPath } from './vacuum-local-trail';
import { recordVacuumLivePosition, type VacuumLivePending } from './vacuum-live-tail';
import { currentVacuumTrailFrame, endedRoborockRun, vacuumTrailMaterial, type VacuumServerBook } from './vacuum-trail-material';
import { vacuumTrailSvg, type VacuumSvgFrame } from './vacuum-trail-render';
import { VacuumHistory, type VacuumHistoryHost } from './vacuum-history';
import { renderVacuumHistoryBanner } from './vacuum-history-banner';
import { diagnoseVacuumTrail, type VacuumTrailDiagnostic } from './vacuum-trail-diagnostics';
import type { HouseplanEditorHostPort } from './houseplan-editor-runtime';
import {
  buildDevices, seedHiddenBindings, areaLqi, tempFor, climateTempFor, effectiveExcludedIntegrations,
  sourceValue, roomClimateKey, roomClimateMap, resolvedLightSources, resolvedLightState,
  resolvedLightStats, removedPlanBindings, isRemovedPlanEntity, autoIconForBinding, type AreaClimate,
} from './devices';
import type { DeviceInboxRow } from './device-inbox';
import type { CreatedAreaRoom } from './room-device-discovery';
import {
  formatToggleConfirmation, infoCardTapConfirmationRequired, projectedTapAction,
  resolveInfoRowToggleIntent, resolveToggleIntent, sameToggleOperationTargets,
  toggleDefaultDomain, toggleIntentName, toggleOperation, unavailableToggleTargetNames, type ResolvedToggleIntent,
  type ResolvedToggleTarget, type ToggleNextEffect,
} from './device-toggle';
import { resolveDeviceMoreInfoTarget } from './device-more-info';
import {
  applyVirtualLightEvent, reconcileVirtualLightSnapshot, virtualLightFingerprint,
  virtualLightSnapshot, virtualLightWire, type VirtualLightSnapshot,
} from './virtual-light-state';
import type { SpaceGeometryState } from './geometry-history-state';
import type {
  OpeningCfg, RoomCfg, SpaceModel,
  Marker, ServerConfig, DevItem, CardConfig,
} from './types';
import {
  adoptAuthoritativeGated, createConfigAdoption, preservesSpaceGeometry, isGeometryCleanupRefusal,
  type ConfigAdoption, type ConfigAdoptionHostPort, type GatedAdoptionInput, type GatedAdoptionResult,
} from './config-adoption';
import { recoverConfigWriteConflict } from './config-write-conflict';
import { ConfigWriteContext, configWriteErrorKey } from './config-write-context';
import { vacuumTrailRefresh } from './vacuum-trail-refresh';
import type { UndoHass } from './plan-optimize-undo';
import { acknowledgeNewDevice } from './new-device-ack';
import {
  beginConfigReload, configReloadClaimCurrent,
  configReloadContext,
  ConfigReloadAuthority,
  reloadConfigOnly,
  type ConfigReloadHostPort,
} from './config-reload-authority';
import { CardReadLifecycle } from './card-read-lifecycle';
import { CoordinateWriteLock, type CoordinateWriteLockHost } from './coordinate-write-lock';
import { LayoutWriteReload } from './layout-write-reload';
import type { StandaloneLayoutWrite, StandaloneLayoutWritePorts } from './standalone-layout-write';
import type { OptimisticAttempt } from './serialized-write-queue';
import {
  COLUMN_MAX_CM, directionalOccluders, floorMinusBodies, geometryOuterRings,
  polyclipPathD, physicalBodyParts, pointInPhysicalGeometry, type PartitionOpeningCut,
} from './physical-geometry';
import { partitionOpeningFace, resolvePartitionOpeningCompat } from './partition-openings';
import { openingSwingDepth, swingDoorPositionInBasis } from './opening-symbol-placement';
import {
  type PlanSnapCandidate, type PlanSnapEndpoint,
  type PlanSnapGeometry,
} from './plan-snap-overlay';
import {
  type WallGraphSourceSegment,
} from './wall-face-graph';
import { LightSegment } from './light-visibility';
import { cardStyles } from './styles';
import { type EditorSecondaryCopy, type EditorToolbarGroup } from './editor-secondary';
import {
  spaceModels, contentFrame, contentItems, decorBoxItem, spaceFrame, spaceCenter, planRect,
  iconUnit, iconCqw, itemOf, snapPt, MIN_ZOOM, PAN_SLACK, CANVAS_LIMIT, GRID_PITCH, GRID_STEP_N,
  clampCanvasR, clampCanvasN, type ContentItem, type Rect,
} from './space-geometry';
import { resolveZeroWalls, zeroWallStyleOf } from './zero-walls';
import {
  geometryOpenings, geometryPartitionOpeningCuts, geometryRoomOpeningInputs,
  type GeometryOpeningProjection, type OptimizeGeometryPreflightResult,
} from './plan-geometry-preflight';
import {
  canonicalizeConfigWrite, canonicalizeLayoutGeometry, canonicalizePosition,
} from './coordinate-canonicalization';
import { enqueueSerializedWrite } from './serialized-write-queue';
import { langOf, t, type I18nKey } from './i18n';
import { LANGUAGE_RUNTIME, subscribeLanguageLoadFailures } from './i18n/registry';
import {
  languageLoadingTemplate, languageRenderGate, type LanguageRenderGate,
} from './i18n/language-runtime';
import { CommandStack } from './command-stack';
import {
  applyDevicePlacement,
  devicePlacement,
  type DeviceLayout,
  type DevicePlacement,
  type DevicePositionState,
  type DeviceEditorHistoryState,
  retireDeviceBaseline,
  devicePositionHistoryMatches, historyTouchesDevice,
} from './device-position-history';
import {
  applyAreaRelocationResolution,
  markerAreaSnapshotOf,
  resolveAreaSnapshotCleanup,
  resolveDeviceAreaRelocations, writeAreaProvenance,
  type AreaRelocationResolution, type MarkerAreaBinding,
} from './device-area-relocation';
import { resolvedSvgScreenBlend, svgScreenBlendSupported } from './glow-blend';
import {
  buildGlowClipGeometry, buildLightBarrierScene, createGlowRuntimeState,
  type LightBarrierScene,
  disposeGlowRuntime, forgetGlowSource, forgetGlowSpace, glowSourceInOpaqueBody,
  lightReceiverBounds, lightSweepRadius, pruneGlowSources, readGlowClip, renderGlowPools, settledGlowSource, resolveGlowCandidates, resolveGlowFeather,
  LightBarrierPass, resolveLightBarrierRevision, transitionGlowSource,
  warnGlowGeometryFallback, writeGlowClip,
  type GlowRuntimeHost, type GlowRuntimeState, type GlowSpot,
} from './glow-scene';
import {
  CONTINUITY_LONG_HIDDEN_MS,
  VisualContinuityController,
  contentFingerprint,
  subscribePageVisibility,
  visualFrameFingerprint,
  type PageVisibilitySignal,
} from './visual-continuity';
import { cardInteractionIdleSnapshot, cardVersionReloadSafetySnapshot, createCardVersionRecovery, renderVersionBanner,
  adoptCardConfigCapabilities, getAuthoritativeCardConfig, readAuthoritativeCardConfig, runningBuild,
  type AuthoritativeConfigResponse, type BackendBuildIdentity, type ConfigCapabilitiesCardPort,
  type VersionRecoveryCardPort } from './version-recovery-card';
import { PointerModalityController } from './pointer-modality';
import { type DeviceVisualState, type EntityVisualSample } from './device-visual';
import {
  activitySourceSignature, deviceAccessibleLabel, deviceA11yState, presentationClasses,
  resolvePresentationSources, type ResolvedDevicePresentation,
} from './device-presentation';
import {
  ACTIVITY_WINDOW_MS, advanceFiniteActivity, createFiniteActivityRuntime,
  resetFiniteActivityRuntime, stampFiniteActivity, type FiniteActivityRuntime,
} from './activity-runtime';
import { valueBadgeTitle } from './device-value-badge';
import {
  presentationSnapshotKey, selectRenderDeviceSnapshot, type RenderDeviceSnapshot,
} from './render-device-snapshot';
import { captureRenderDeviceSnapshot, presentDevice } from './render-snapshot-capture';
import { RenderLifecycle, intakeHass } from './houseplan-render-lifecycle';
import { lightingWeatherChanged } from './summary-weather';
import { RadarLiveController } from './radar-live';
import { renderRadarLive } from './radar-render';
import { isMarkerRadarV1, radarHealthI18nKey, radarMarkerLiveInSpace } from './radar-model';
import type { HassRenderSnapshot } from './render-invalidation';
import {
  deviceFaceStyle, deviceThemeClass, renderDeviceFace, renderDeviceShadowFace,
} from './device-face';
import { effectiveDeviceBaseSize } from './device-marker-geometry'; import { renderZigbeeTopologyOverlay, type ZigbeeNativeOverlay } from './zigbee-topology-overlay-bridge';
import {
  ModeTransitionController, modeStageHeight,
  type HouseplanMode, type ModeTransitionState, type ModeVisualState, type ModeViewBox,
} from './mode-transition';
import {
  CameraTransitionController, sameCameraState, SPATIAL_CAMERA_TRANSITION_MS,
  type CameraState, type CameraTransitionReason, type CameraTransitionState,
} from './viewport-transition'; import { measuredCardHeaderHeight, settleSoftStageLayout } from './boot-soft-layout';
import {
  PlanTapGestureController, roomFitPlanTarget, roomFitClampFrame,
  roomFitPlanBounds, planGestureOwnerAtSection, planGestureOwnerFromPath, STAGE_TAP_DISTANCE_PX,
  type RoomFitGestureCandidate,
} from './room-fit';
import type { FreeCameraState } from './plan-3d-free-camera';
import type { Plan3dHost } from './plan-3d-host';
import { authoredHouseplanViewport, liveGridBounds, scheduleHouseplanViewport, commitHouseplanViewport, cancelHouseplanViewportPaint } from './live-viewport';
import { ENTRY_BUILD_FINGERPRINT, EditorRuntimeLoader, lazyLoadFailureMessage, safeRuntimeDiagnostic, type EditorRuntimeLoaderState } from './editor-runtime-loader';
import { FURNITURE_ART_RUNTIME, composeUnsub, ensureFurnitureArtFor, furnitureArtBootPending, subscribeFurnitureArtLoadFailures } from './furniture-art-runtime';
import type { BackdropGuardState } from './backdrop-pick';
import {
  expiredWarmViewport, lruRead, lruWrite, normalizeMarkupTool, strictNumber,
  warmBootKey, warmMatch, warmCameraUnchanged,
  type MarkupTool, type WarmDialog, type WarmDialogKind,
  type WarmEntry, type WarmViewport,
} from './card-runtime';
import { animateDialogExit, restoreWarmDialogBaseline, warmDialogBaseline } from './editors/dialog-baseline';
import { deviceEditorAllowed, roomAreaAffordance } from './device-editor-access';

// Chromium records a FAILED module in the page module map permanently — a
// retry of the same URL resolves from that map without touching the network.
// Each retry therefore needs a fresh query nonce to become a new module (#353).
let hpLazyRetrySeq = 0;
import {
  currentLabs, hashSpace, noteLabsRender, subscribeLabs, type LabsSnapshot,
} from './labs';
import { planObjectEndpoints, planObjectHash, planObjectMatches, readPlanObjectHash,
  type PlanObjectRef } from './plan-object-deeplink';
import {
  isoWallSectionHeightCm, sceneWallSectionHeight, isoCameraFor, directIsoRotation, isoViewTurn, isoFloorMatrix, isoFloorMatrixCss, isoFloorLinearCss, isoTileDepthStyles, isoReadingYaw, projectPlanPoint, unprojectFloorPoint,
  DEFAULT_ROOM_LABEL_HEIGHT_CM, roomLabelHeightOverrideCm,
} from './iso-projection';
import { renderIsoPerspectiveFloor } from './iso-perspective-floor';
import { ISO_LAB_FLOOR_MARKERS, ISO_LAB_FURNITURE } from './iso-lab-camera';
import type { Plan3dLight, PlanLightFieldSource } from './plan-3d-light-field';
import {acceptedViewFrame, canonicalPhysicalCamera, hasMeasuredViewSize, physicalViewCamera, presentedView, presentedViewPlane, shouldRebaseViewFrame, type ProjectionViewFrame, type ViewPlane} from './projection-view-camera';
import { FURNITURE_HEIGHT_SCALE, furnitureParts, tvCabinetSurfaceCm } from './iso-lab-furniture';
import { ceilingLampElevation, FURNITURE_NOMINAL_CM_SCALE } from './furniture-height';
import type { Plan3dFitPoint } from './iso-scene-geometry';
import { tvCabinet, tvOnCabinet } from './tv-mount';
import {desktopSurface, TOWER_BOX} from './iso-lab-workstation';
import { FURNITURE_VOLUME_RUNTIME } from './furniture-volume-runtime';
import { isoLockGlass } from './iso-marker-outline';
import { renderIsoMarkerGlass } from './iso-marker-glass';
import {
  PLAN_ROTATION_EVENT, PLAN_ROTATION_STORAGE, devicePlanRotation, stepPlanRotation, planRotationForProjection, flatPlanRotation, validFlatPlanRotation, validPlanRotation,
  turnPoint, turnSceneVector, turnRect, turnMatrix, inversePlanRotation, framePercent,
  presentationViewport, physicalPlanCamera, planZoomTarget, type FrameRect, type PlanRotation, type PlanProjection,
} from './view-frame';
import { renderHomeArrow, renderPlanRotationControls } from './view-frame-view';
import { PlanRotationMotion } from './plan-rotation-motion';
import { controlMotion } from './ui-motion';
import type { IsoDecorationLayers } from './iso-openings';
import type { IsoOverlayPlacement } from './iso-overlays';
import { CardPlan3d, type Plan3dRuntime } from './card-plan-3d';
import { takeDiscardedPanel } from './plan-3d-discard';
import type {
  IsoOverlayRenderScene, IsoRenderScene, IsoSceneCacheEntry,
  IsoStructuralSource,
} from './plan-3d-runtime';
import {
  acquireHaRegistries, cacheHaBindingStatuses,
  fullRegistryHass, haRegistryBuildSignature, haRegistryDiagnostics, haRegistrySnapshot,
  openingEntityAvailable, renderOpeningEntityAvailable,
  resolveHaBindingStatus,
  type HaBindingStatus, type HaRegistrySnapshot,
} from './ha-binding-status';
import type { DecorFurniture, DecorModel3d, DecorShape, DecorStyle } from './editors/decor/types';
import type { PropertiesPlanPreview } from './editors/properties/editor';
import { physicalStairItems, StairViewRuntime, type StairViewHostPort } from './stairs-view';
import { cleanFloorForRoom, type CleanFloorResult } from './clean-floor';
import {
  cleanFloorFingerprint, physicalFloorFingerprint, floorGeometryKeyReader, floorPoolEntry, openingWallIndexKey, physicalBodiesKey, sunGeometryKey, sunRoomSettingsKey, wallUnionKey,
  wallUnionPoolEntry, writeWallUnionPool, WALL_UNION_POOL_LIMIT, type FloorKeySource, type SunWindow,
} from './floor-geometry-key';
import {
  DECOR_ASSETS_API_VERSION, decorAssetIds, projectDecorImage,
  resolveDecorAssets, type DecorAsset,
} from './decor-assets';
import {
  DEFAULT_DECOR_STYLE, boxCorners, decorStrokeCm, decorStyleFromSettings, decorTextSizeCm,
  decorStyleOf, normalizeAngle, type DecorBox,
} from './editors/decor/geometry';
import { buildRoomFloorPaint, roomFloorGeometry, type RoomFloorPaint } from './room-floor-paint';
import {
  openingVisibleBounds, openingVisibleMetrics, renderOpeningVisibleGeometry,
  type OpeningFaceOffset, type OpeningVisibleSpec,
} from './render/opening-symbol';
import { openingLockFloorPlacement, OPENING_LOCK_DIAMETER_RATIO, OPENING_LOCK_OUTLINE_RATIO } from './opening-symbol-placement';
import {
  sameOpeningPlacementInput, type OpeningPlacementType,
} from './opening-placement';
import { currentOpeningContext, openingInfoEligible, openingBindingsEqual, openingInfoNames } from './opening-context';
import { WarmMarkerRestore } from './warm-marker-restore';
import { kioskPlacementKey, nonCarouselKiosk, saveKioskViewport, takeKioskViewport, type KioskViewport } from './kiosk-viewport-recovery';
import type {
  OpeningPlacementCandidate, OpMeasure, RenderOpening,
} from './interaction-types';
import { wallThickHoverHalfUnits } from './grid-scale';
import {backdropPaintBox} from './backdrop-paint';
import {
  applySpaceOrder, canStartTabDrag, markersNeedingPlacement, passedDragThreshold,
  reorderSpaceIds,
} from './space-order';
import { ViewRuntimes, type ViewRuntimeHost } from './view-runtimes';
import { renderHeaderActions, renderHiddenDevicesToggle } from './header-menu';
import { LazyChromeTooltips } from './chrome-tooltip-lazy';
import { HiddenDevicePreference, HiddenDeviceRoster, hiddenDevicePreferenceKey, hiddenDeviceStorage } from './hidden-device-visibility';
import { parseCssColor } from './iso-materials'; import { IsoFirstFrameState, isoPaperContext } from './iso-first-frame';
import {
  renderIsoLabelFloorShadow, renderIsoMarkerFloorShadow, type IsoFloorShadow,
} from './iso-floor-shadows';
import { displayVersion } from './card-version';
import { ConfigFingerprintPass } from './config-fingerprint-pass';
const CARD_VERSION = '2.3.0-beta.8';
const TOAST_DURATION_MS = 3500;
const EDITOR_RETRY_ASSET = '__HOUSEPLAN_EDITOR_RETRY_ASSET__';
const PDF_RETRY_ASSET = '__HOUSEPLAN_PDF_RETRY_ASSET__';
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
type ResizePreview = { space: string; sp: any; roomIds: readonly string[] };
type ResizeWallUnion = ReturnType<typeof wallBodiesUnionPath>;
type ResizeWallArtifact = ReturnType<typeof wallBodiesGeometry>;
/** Keeps every previously valid scale at the maximum 20 cm grid scale lossless. */
const DECOR_TEXT_CM_MAX = 2000;
/** HP-1552 boot-veil timing (AUD-1552-02). The veil holds for at least
 *  BOOT_MIN_MS; every stage-height change restarts a BOOT_QUIET_MS
 *  trailing-quiescence requirement (chrome still settling near the cap
 *  extends the wait); BOOT_MAX_MS lifts the veil unconditionally.
 *  BOOT_MIN_MS exceeds the old 600 ms window by a frame-latency margin: a
 *  panel applied right at the window's edge (~590 ms) only materializes in
 *  the stage height a couple of rAF/render frames later. */
const BOOT_MIN_MS = 700;
const BOOT_QUIET_MS = 250;
const BOOT_MAX_MS = 1200;
// A missing optional asset must not lock a measured and prepared live plan.
const STARTUP_ASSET_WAIT_MS = 1200;
// Backup if a replaced or detached zoom layer misses its 160ms animationend.
const STARTUP_FADE_FALLBACK_MS = 260;
/** AUD-1552-02: post-reveal grace during which late chrome shifts glide
 *  (CSS height transition on the stage) instead of snapping. */
const BOOT_SOFT_MS = 1500;
const CAMERA_DRAG_SLOP_PX = 4;
const CAMERA_BUTTON_MS = 180;
const CAMERA_WHEEL_MS = 160;
const CAMERA_ISO_WHEEL_SETTLE_MS = 230;
const CAMERA_FIT_MS = 220;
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
const warmBoot = new Map<string, WarmEntry[]>(); let warmGen = 0;
/** A dialog is revived only if the instance that owned it died THIS long ago.
 *  A Lovelace rebuild detaches and re-attaches within one task; a user who
 *  walked off to another dashboard view and came back later must not be met
 *  by a dialog they have long forgotten opening. */
let WARM_REVIVE_MS = 10000;
/** The memo gains a key on every window RESIZE and never loses one; the
 *  values used to be two numbers, and now they can hold a dialog draft (a
 *  plan pdf among it). Keep the last few viewports — a stale entry only
 *  costs the next card at that size a cold boot. */
const WARM_MAX_KEYS = 8;
/** How many placements of ONE key are remembered. More identical cards than
 *  this on one view and the oldest dead slot is dropped — it only costs that
 *  placement a cold boot. */
const WARM_MAX_SLOTS = 4;

/** Line spacing of a multi-line label, in font sizes. */
const DT_LINE = 1.2;
const LS_KEY = 'houseplan_card_layout_v1';
const LS_CFG = 'houseplan_card_cfg_v2'; // cache of the server config+layout for instant rendering
const LS_ZOOM = 'houseplan_card_zoom_v1';
const LS_NAV = 'houseplan_card_nav_v1'; // last space only; editor sessions never survive page navigation
import { ExternalScreenResolver, externalScreenEventCandidate, validPlanView, type ResolvedScreen } from './external-screens';
import { cardRotationPlacementSlot } from './summary-panel-identity';
import { CardViewportPreference } from './card-viewport-preference';
import { CardRotationPreference } from './card-rotation-preference';
import { screenCameraTarget, screenFreeArea, onScreenReference, screenZoomBadge, type ScreenCameraTarget } from './screen-camera';

const LS_KIOSK = 'houseplan_card_kiosk_v1'; // per-SCREEN size multipliers (each wall tablet differs)
const POINTER_HOVER_TARGET_SELECTOR = 'hp-dialog, hp-help, hp-color-opacity, hp-device-preview, hp-settings-select, hp-zigbee-topology-settings';
const NORM_W = 1000; // side of the render space — the canvas is square (v1.48.0)
/** Short semantic-event / direct-terminal-transition window. Event uses
    three sequential 1.1 s waves; motion cool-down itself never animates. */

type DoubleFitReturn =
  | { kind: 'viewport'; previous: CameraState; fitted: CameraState | null }
  | { kind: 'spatial'; host: Plan3dHost; previous: FreeCameraState; fitted: FreeCameraState };

/** Smallest rectangle holding both (docs/CANVAS.md §4). */
const unionRect = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** #313: one Thickness-tool hit — a room interval or independent masonry. */

type WallThickHit = {
  a: number[]; b: number[]; roomId: string; segs: number[][];
  open: boolean; cm: number; source: WallThickSource;
};

type RoomFillFrame = {
  byRoom: Map<RoomCfg, ResolvedRoomFill | null>;
  byId: Map<string, ResolvedRoomFill | null>;
}

function floorLightOverpass(space: SpaceModel, cut: number) {
  const heights = new Map<string, number>(), axes: number[][] = [];
  for (const [kind, segments] of [['wall', space.wall_segments], ['partition', space.partitions]] as const) {
    for (const segment of segments ?? []) {
      const height = (segment.height_cm ?? Infinity) * RENDER_UNITS_PER_CM;
      if (!(segment.cm > 0 && height >= 0 && height < cut)) continue;
      heights.set(kind + ':' + segment.id, height);
      axes.push([...segment.a, ...segment.b]);
    }
  }
  return heights.size ? { heights, axes, cut } : undefined;
}

function projectPlan3dRooms(space: SpaceModel, display: SpaceDisplay, fills: RoomFillFrame['byRoom'],
  geometryOf: (id: string, room: RoomCfg) => unknown,
  finishImage: import('./finishes/scene').FinishImageOf,
  finishOf?: (id: string, room: RoomCfg) => import('./surface-finish').SurfaceFinish | undefined): import('./plan-3d-world').Plan3dRoom[] {
  return space.rooms.flatMap((room, index) => {
    const color = fills.get(room), id = room.id || '#' + index;
    const finish = finishOf ? finishOf(id, room) : room.finish?.floor;
    if (!color && !finish && !finishOf) return [];
    const geometry = geometryOf(id, room);
    if (!geometry) return [];
    const custom = roomFillModeOf(display.fill, room) === 'custom';
    return [{ id, geometry,
      color: color ? architecturalFloorTone(color.color, display.wallFill.c, custom) : display.wallFill.c,
      opacity: color?.opacity ?? 0, ...(finish && { finish, finishImage: finishImage(finish), custom }) }];
  });
}

function projectPlan3dLights(space: SpaceModel, display: SpaceDisplay, devices: readonly DevItem[], section: number,
  sources: readonly PlanLightFieldSource[], fixture: (id: string) => ReturnType<typeof import('./light-model-runtime').plan3dFixtureLight> | undefined,
  emissionHeight: typeof import('./marker-height').lampEmissionHeight): Plan3dLight[] {
  const rooms = sources.length ? space.rooms.flatMap(room => {
    const poly = roomPoly(room);
    return poly ? [{ room, poly }] : [];
  }) : [];
  const wallClip = rooms.every(({ room }) => roomGlowOf(display.glow, room)) ? null : rooms.flatMap(entry =>
    roomGlowOf(display.glow, entry.room) ? [[entry.poly, ...islandsOf(entry.poly,
      rooms.filter(other => other !== entry).map(other => other.poly))]
      .map(points => 'M ' + points.map(point => point.join(' ')).join(' L ') + ' Z').join(' ')] : []);
  const heights = new Map<string, number>();
  if (sources.length) for (const device of devices) {
    if (device.space !== space.id || device.marker?.height_cm == null) continue;
    heights.set(`${space.id}|${device.id}`, emissionHeight(device.marker.height_cm, RENDER_UNITS_PER_CM, section));
  }
  return sources.map(({ ribbon, ...source }) => ({
    ...source, id: source.key, points: source.points.map(([x, y]) => [x, y]), wallClip,
    ribbon: !!ribbon, levels: ribbon?.levels, automaticRibbon: ribbon?.automatic,
    height: ribbon?.height ?? heights.get(source.key) ?? section,
    ...fixture(source.key.slice(space.id.length + 1)),
  } as Plan3dLight));
}

function projectPlan3dSun(source: import('./plan-3d-sky').WindowSource, beams: readonly import('./iso-sun').IsoSunLight[],
  fading: boolean): Plan3dLight[] {
  return beams.map(beam => ({
    id: `sun:${beam.openingId}:${beam.roomId}:${beam.interval}`, points: [beam.a, beam.b], height: 0,
    radius: Math.max(1, beam.top), color: source.color, intensity: fading ? 0 : source.intensity,
    haze: source.haze, fog: source.fog, lunar: source.lunar,
    visible: beam.receiverPaths,
    sun: { inward: beam.normal, direction: beam.direction, bottom: beam.bottom, top: beam.top },
  }));
}
;

const fireEvent = (node: EventTarget, type: string, detail?: unknown) => {
  const ev = new Event(type, { bubbles: true, composed: true }) as any;
  ev.detail = detail ?? {};
  node.dispatchEvent(ev);
};

const navigate = (path: string) => {
  history.pushState(null, '', path);
  fireEvent(window, 'location-changed', { replace: false });
};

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

const debounce = <T extends (...a: any[]) => void>(fn: T, ms: number): Debounced<T> => {
  let t: number | undefined;
  let last: Parameters<T> | null = null;
  const wrapped = ((...a: Parameters<T>) => {
    clearTimeout(t);
    last = a;
    t = window.setTimeout(() => {
      t = undefined;
      const args = last;
      last = null;
      if (args) fn(...args);
    }, ms);
  }) as Debounced<T>;
  wrapped.flush = () => {
    if (t === undefined) return;
    clearTimeout(t);
    t = undefined;
    const args = last;
    last = null;
    if (args) fn(...args);
  };
  wrapped.cancel = () => {
    clearTimeout(t);
    t = undefined;
    last = null;
  };
  wrapped.pending = () => t !== undefined;
  return wrapped;
};

type FixedFloorState = FixedFloorSelection | { kind: 'pending'; value: unknown };

interface FloorSwitchPresentation {
  floor: string;
  authority: PlanHost['authorityKey'];
  retained3d?: boolean;
  phase: 'leaving' | 'waiting' | 'entering';
  outgoing?: { node: HTMLElement; animation: Animation; wasInert: boolean };
  statusFrame?: number;
  showStatus?: boolean;
}

/**
 * #400: the paint order of the selection handles IS the hit priority, so it is
 * a named decision rather than a consequence of where the blocks happen to sit
 * in the template.
 *
 * Corner and edge handles carry the same hit radius (1.8 % of the view). On
 * furniture narrower than 4·hr — a 40 cm cabinet — their circles overlap, and
 * whichever is painted last takes the tap. The corner must be last: an edge
 * handle scales one axis, a corner scales both, and the object is small
 * exactly when proportional resize matters most.
 */
const HANDLE_PAINT_ORDER = ['edges', 'corners'] as const;

/** Fields of the editors live in their own state classes (#2049). */
export interface HouseplanCard extends PlanEditorState, DevicesEditorState, DecorEditorState {}
export class HouseplanCard extends LitElement {
  // First, so no later field initializer can reach a permission getter without it.
  private readonly _coordinateLock = new CoordinateWriteLock(this as unknown as CoordinateWriteLockHost);
  /** Editors opened over View; each keeps its own state in its session (#2049). */
  private readonly _editorSessions = new EditorSessions(this as unknown as EditorSessionsHost, EDITORS);
  private _roofWindows = new RoofWindowRuntime(this as unknown as RoofWindowHost);
  constructor() {
    super();
    new DeviceSignalController(this, () => this.hass, () => this._publishHaSignalEnvironment());
    new LazyChromeTooltips(this, () => this._mode === 'view' ? `view:${this._space}`
      : `${this._editorSecondaryContextId}:${JSON.stringify(this._editorRuntime?.properties.identity)}`);
  }
  private _hiddenRenderDeferred = false;
  private _hiddenRenderChanges = new Map<PropertyKey, unknown>();

  protected shouldUpdate(changed: PropertyValues): boolean {
    if (this.ownerDocument.visibilityState !== 'hidden' && !this._routeDepartureHandled) return true;
    this._hiddenRenderDeferred = true;
    for (const [name, previous] of changed) if (!this._hiddenRenderChanges.has(name))
      this._hiddenRenderChanges.set(name, previous);
    // Authority and transport intake are never contingent on a painted frame.
    this._consumePlanEnvironment(); this._alerts?.reconcile();
    return false;
  }

  public requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: PropertyDeclaration): void {
    if (name === 'hass') {
      // The HA bridge publishes the same signal as an injected host. No
      // second changed.has('hass') intake runs during the later Lit pass.
      this._haPlanHost ??= new HaPlanHost(undefined, true);
      this._haPlanHost.update(this.hass);
      if (!this._injectedPlanHost) { this._connectPlanHost(); this._intakePlanEnvironment(); }
      if (this.panelHost) {
        const key = panelMenuKey(this.hass, !!this.narrow, this._t('panel.sidebar_menu'));
        if (key !== this._panelMenuHassKey) {
          this._panelMenuHassKey = key;
          super.requestUpdate('panelMenu', oldValue);
        }
      }
      return;
    }
    // The projection also reads `narrow`, which HA assigns separately from
    // hass. Refresh it with the width change: otherwise the first unrelated
    // hass tick afterwards rewrites the header content key and retires a
    // compact actions menu opened in between (#1957). A repeated width value
    // does not schedule a Lit render; leave any changed HA policy for the
    // following hass assignment to publish in that case.
    if (name === 'narrow' && this.panelHost && oldValue !== this.narrow)
      this._panelMenuHassKey = panelMenuKey(this.hass, !!this.narrow, this._t('panel.sidebar_menu'));
    if (name === undefined && !this._modeScenePhaseRequest
        && (this._modeTransitionPreparing || this._modeSceneFinishPending || this._modeTransition?.active))
      this._modeSceneRefreshRequested = true;
    if ((this.ownerDocument.visibilityState === 'hidden' || this._routeDepartureHandled) && this._hiddenRenderChanges) {
      this._hiddenRenderDeferred = true;
      if (name !== undefined && !this._hiddenRenderChanges.has(name)) this._hiddenRenderChanges.set(name, oldValue);
      return;
    }
    if (name !== undefined) this._terminalFrame = 0;
    if (!(this.panelHost && (name === 'narrow' || name === 'panelSidebarOpen'))
        && this._editorRuntime?._routeLiveEditorUpdate(name, oldValue)) return;
    this._liveRt?.clear();
    super.requestUpdate(name, oldValue, options);
  }

  public _editorRuntime: import('./houseplan-editor-runtime').HouseplanEditorRuntime | null = null;
  private _liveRt: import('./live-interaction-runtime').LiveRuntime | null = null;
  private _alerts?: import('./marker-alert-view-runtime').MarkerAlertViewRuntime;
  private readonly _externalAlerts = new ExternalAlertsRuntime(this,
    () => this._injectedPlanHost ? undefined : this.hass,
    () => langOf(this._presentation, this._config?.language),
    () => { this._capturedSeq = -1; this.requestUpdate(); });
  public _onboardingRuntime: import('./houseplan-onboarding-runtime').HouseplanOnboardingRuntime | null = null;
  private _editorRuntimeLoadingVisible = false;
  /** #39: pending large-backdrop decision; set only by the lazy pick flow. */
  public _backdropGuard: BackdropGuardState | null = null;
  private _editorRuntimeLoadingTimer?: number;
  private _editorModeRequest = 0;
  private _warmModeRequest = 0;
  private _viewDeviceMenuRequest = 0;
  private _settingsDialogRequest = 0;
  private readonly _warmMarker = new WarmMarkerRestore<WarmDialog & { context: object }>({
    allowed: (d) => this.isConnected && d.space === this._space && d.mode === this._mode
      && this._loadOk && this._configWriteContext.owns(d.context)
      && deviceEditorAllowed(this._canEdit, this._kiosk) && !this._otherDialogsBlocked
      && (!d.data.devId || this._devices.some((device) => device.id === d.data.devId)),
    ensure: () => this._ensureEditorRuntime(),
    restore: (d) => {
      this._markerDialog = { ...d.data, busy: false };
      restoreWarmDialogBaseline(this, 'marker', d.baseline);
    },
    changed: () => this.requestUpdate(),
  });
  private readonly _editorRuntimeLoader = new EditorRuntimeLoader<
    import('./houseplan-editor-runtime').HouseplanEditorRuntime
  >({
    expectedFingerprint: ENTRY_BUILD_FINGERPRINT,
    load: async (attempt, fresh) => {
      const module = attempt === 0 && !fresh
        ? await import('./houseplan-editor-runtime')
        : await import(/* @vite-ignore */ (() => {
            const url = new URL(EDITOR_RETRY_ASSET, import.meta.url);
            url.searchParams.set('hp_retry', `${CARD_VERSION}-${++hpLazyRetrySeq}`);
            return url.href;
          })()) as typeof import('./houseplan-editor-runtime');
      return {
        fingerprint: module.EDITOR_RUNTIME_FINGERPRINT,
        prepare: (quiet = false) => Promise.all([
          quiet ? module.EDITOR_LANGUAGE_RUNTIME.preload?.(langOf(this._presentation, this._config?.language))
            : module.EDITOR_LANGUAGE_RUNTIME.ensure(langOf(this._presentation, this._config?.language)),
          liveRuntimeCode.ensure(),
          module.HouseplanEditorRuntime.prepareSceneCode(attempt === 1 || !!fresh,
            () => String(++hpLazyRetrySeq)),
        ]),
        create: () => new module.HouseplanEditorRuntime(
          this as unknown as import('./houseplan-editor-runtime').HouseplanEditorHostPort,
        ),
      };
    },
    install: (runtime) => {
      this._editorRuntime = runtime;
    },
    stateChanged: (state) => this._editorRuntimeStateChanged(state),
    failed: (error, info) => {
      console.error('[houseplan] unable to load editor runtime', error);
      // A terminal fingerprint failure asks for the same page reload as the
      // eager version notice. Keep network/non-terminal retry advice intact.
      if (!(info.terminal && this._versionRecovery.hasCurrentMismatchNotice)) {
        this._showToast(lazyLoadFailureMessage((key) => this._t(key), info), 'message', { owner: null });
      }
    },
  });

  private readonly _onboardingRuntimeLoader = new EditorRuntimeLoader<
    import('./houseplan-onboarding-runtime').HouseplanOnboardingRuntime
  >({
    expectedFingerprint: ENTRY_BUILD_FINGERPRINT,
    load: async (attempt) => {
      const module = attempt === 0
        ? await import('./houseplan-onboarding-runtime')
        : await import(/* @vite-ignore */ (() => {
            const url = new URL('__HOUSEPLAN_ONBOARDING_RETRY_ASSET__', import.meta.url);
            url.searchParams.set('hp_retry', `${CARD_VERSION}-${++hpLazyRetrySeq}`);
            return url.href;
          })()) as typeof import('./houseplan-onboarding-runtime');
      if (module.ONBOARDING_RUNTIME_FINGERPRINT === ENTRY_BUILD_FINGERPRINT) await module.ONBOARDING_LANGUAGE_RUNTIME.ensure(langOf(this._presentation, this._config?.language)); // #627
      return {
        fingerprint: module.ONBOARDING_RUNTIME_FINGERPRINT,
        create: () => new module.HouseplanOnboardingRuntime(
          this as unknown as import('./houseplan-editor-runtime').HouseplanEditorHostPort,
        ),
      };
    },
    install: (runtime) => {
      this._onboardingRuntime = runtime;
    },
    failed: (error, info) => {
      console.error('[houseplan] unable to load onboarding runtime', error);
      if (!(info.terminal && this._versionRecovery.hasCurrentMismatchNotice)) {
        this._showToast(lazyLoadFailureMessage((key) => this._t(key), info), 'message', { owner: null });
      }
    },
  });

  private readonly _spatial = new CardPlan3d({
    root: () => this.renderRoot,
    authority: () => this.planHost.authorityKey,
    pitch: () => this._gridPitch,
    switchPhase: () => this._floorSwitch?.phase,
    retainingFloorStage: () => this._floorHolding,
    floorKey: () => this._floorPaintKey(),
    floorPainted: () => this._syncFloorSwitch(),
    structureScope: () => this._plan3dStructureScope(),
    frameScope: () => this._plan3dFrameScope(),
    continuityToken: () => this._continuity.token,
    needsPaintProof: () => !this._continuity.hasCompleteFrame || this._continuity.state !== 'steady',
    currentPainted: () => this._modePresenter.reconcileProjectionInput(),
    // A layout-only refresh can settle the generic continuity flag while
    // the authoritative reconnect pair is still in flight.
    recoverySceneReady: () => this._loadOk && this.planHost.environment.connected
      && !this._loading && this._continuityDataReady && this._renderable3dRecovery(),
    cachedPanelSceneReady: () => !this._loadOk && this._usingCached3dPanel() && this._renderable3dRecovery(),
    recoveryAssetsReady: () => this._continuityAssetsReady(),
    protectScene: (hold) => {
      this._stageEl?.setAttribute('inert', '');
      this._stageEl?.toggleAttribute('data-hp-3d-recovery-waiting', !hold);
    },
    report: (event, spatialGeneration) => this._continuity.note(event, { spatialGeneration }),
    statusShown: () => this._startupStatusMotion.visible,
    reducedMotion: () => this._reducedMotion,
    appearanceKey: () => [this._presentation.themes, this._presentation.themes?.darkMode,
      this.getAttribute('style'), this._effectiveKioskScale.font, this._effectiveKioskScale.icon],
    contacts: () => this._deviceContacts,
    view: () => this._viewOr(this._baseVb()),
    redraw: () => this.requestUpdate(),
    connected: () => this.isConnected,
    space: () => this._space,
    setRetryNonce: (url) => url.searchParams.set('hp_retry', `${CARD_VERSION}-${++hpLazyRetrySeq}`),
    loading: () => this._isoFirstFrame.runtimeLoading(),
    install: (install) => {
      const from = this._effectiveProjection();
      this._isoFirstFrame.runtimeReady();
      install();
      this._floorPreparation?.rehydrate();
      this._isoProjectionSnapshot = null;
      this._convertProjectionView(from, this._effectiveProjection());
    },
    failedLoad: () => this._isoFirstFrame.runtimeFailure(),
    failedPaint: (phase) => {
      const key = this._renderIsoScene?.key ?? this._isoInvalidKey();
      this._latchIsoFallback(key, phase);
      if (this._space) this._spatial.failure = { key, space: this._space, phase };
      this._isoProjectionSnapshot = null;
    },
    retry: (key) => {
      this._isoFallback.delete(key);
      this._isoProjectionSnapshot = null;
    },
    reload: () => this.ownerDocument.defaultView?.location.reload(),
  });
  // Browser diagnostics and fault-injection smokes use these existing hooks.
  private get _isoSceneRuntimeLoader() { return this._spatial.loader; }
  private get _isoSceneRuntime(): Plan3dRuntime | null { return this._spatial.runtime; }
  private set _isoSceneRuntime(runtime: Plan3dRuntime | null) { this._spatial.runtime = runtime; }
  private get _plan3dHost() { return this._spatial.host; }
  private get _plan3dFailure() { return this._spatial.failure; }
  private get _plan3dPaintedFloor() { return this._spatial.paintedFloor; }
  private get _plan3dPresentation() { return this._spatial.presentation; }

  private _planContrastMedia?: MediaQueryList;
  private _planContrastColors?: { paper: string; ink: string };
  private readonly _onPlanContrastChange = (): void => {
    if (!this._planContrastMedia?.matches) this._planContrastColors = undefined;
    else {
      const probe = this.ownerDocument.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;forced-color-adjust:none;color:CanvasText;background-color:Canvas';
      this.renderRoot.append(probe);
      const style = this.ownerDocument.defaultView?.getComputedStyle(probe);
      this._planContrastColors = { paper: style?.backgroundColor || '#fff', ink: style?.color || '#000' };
      probe.remove();
    }
    this.requestUpdate();
  };
  private _flatExportScene: ((view: FrameRect, rotation: PlanRotation) => TemplateResult) | undefined;
  private _paintPlan3dViewport(view: FrameRect): void {
    if (this._renderProjection === 'iso') this._spatial.paintCamera(view);
  }

  /** #53: the PDF writer, font and print geometry never enter ordinary View. */
  private _pdfRuntime: import('./pdf/pdf-export').PdfExportRuntime | null = null;
  private readonly _pdfRuntimeLoader = new EditorRuntimeLoader<
    import('./pdf/pdf-export').PdfExportRuntime
  >({
    expectedFingerprint: ENTRY_BUILD_FINGERPRINT,
    load: async (attempt) => {
      const module = attempt === 0
        ? await import('./pdf/pdf-export')
        : await import(/* @vite-ignore */ (() => {
            const url = new URL(PDF_RETRY_ASSET, import.meta.url);
            url.searchParams.set('hp_retry', `${CARD_VERSION}-${++hpLazyRetrySeq}`);
            return url.href;
          })()) as typeof import('./pdf/pdf-export');
      return {
        fingerprint: module.PDF_EXPORT_FINGERPRINT,
        create: () => new module.PdfExportRuntime(),
      };
    },
    install: (runtime) => {
      this._pdfRuntime = runtime;
      if (this.isConnected) this.requestUpdate();
    },
    failed: (error, info) => {
      console.error('[houseplan] unable to load PDF export runtime', error);
      if (!(info.terminal && this._versionRecovery.hasCurrentMismatchNotice)) {
        const common = lazyLoadFailureMessage((key) => this._t(key), info);
        const generic = this._t('editor.load_failed');
        const advice = common.startsWith(generic) ? common.slice(generic.length).trim() : common;
        this._showToast(`${this._t('pdf.failed')} ${advice}`.trim(), 'message', { owner: null });
      }
    },
  });

  public _editorRuntimeOrThrow(): import('./houseplan-editor-runtime').HouseplanEditorRuntime {
    if (!this._editorRuntime) throw new Error('Houseplan editor runtime is not loaded');
    return this._editorRuntime;
  }

  public async _ensureEditorRuntime(prepareLayouts = true): Promise<boolean> {
    const installing = !this._editorRuntime;
    const [ready] = await Promise.all([this._editorRuntimeLoader.ensure(), this._viewRuntimes.live.ensure()]);
    if (ready && prepareLayouts) {
      if (installing) this.requestUpdate();
      await this.updateComplete;
      await this._editorRuntime?.prepareModeLayouts();
    }
    return ready;
  }

  public async _ensureOnboardingRuntime(): Promise<boolean> {
    return this._onboardingRuntimeLoader.ensure();
  }

  /** Test/performance hook; product callers trigger it only while alpha is active. */
  public async _ensureIsoSceneRuntime(): Promise<boolean> { return this._spatial.ensure(); }

  private readonly _preloadEditorIntent = (event: Event): void => {
    if (!this.isConnected || !this._canEdit || this._kiosk) return;
    const target = event.target instanceof Element ? event.target.closest(
      '[data-editor-navigation], [data-hp="empty-plan-edit"]',
    ) : null;
    if (!target || target.getAttribute('data-editor-navigation') === 'view') return;
    void this._editorRuntimeLoader.preload();
  };

  private _editorRuntimeStateChanged(state: EditorRuntimeLoaderState): void {
    clearTimeout(this._editorRuntimeLoadingTimer);
    this._editorRuntimeLoadingTimer = undefined;
    if (state === 'loading') {
      this._editorRuntimeLoadingTimer = window.setTimeout(() => {
        this._editorRuntimeLoadingVisible = true;
        this.requestUpdate();
      }, 150);
      return;
    }
    const loadingWasVisible = this._editorRuntimeLoadingVisible;
    this._editorRuntimeLoadingVisible = false;
    // An explicit mode intent paints the installed runtime with its target
    // mode. A separate View commit here would redraw the old scene first.
    if (state !== 'ready' || loadingWasVisible) this.requestUpdate();
  }

  /** `adopt`: `true` — a warm remount that may edit at once; `'resume'` — a
   * pending warm editor once write access is known (#756, src/warm-mode-adoption.ts). */
  public async _requestMode(
    mode: 'view' | 'plan' | 'devices' | 'decor',
    animate = true,
    adopt: boolean | 'resume' = false,
    onEntered?: () => void,
  ): Promise<void> {
    if (!adopt && !onEntered) this._retirePendingWarmObjectAddress(this._space);
    if (!adopt) this._cancelPendingWarmMode();
    if (mode !== 'view' && (!this._canEdit || this._kiosk)) return;
    const request = ++this._editorModeRequest;
    const owner = this.planHost.authorityKey;
    // Even changed geometry must wait for the restored editor's layout. The
    // camera equality decides what to preserve, not who owns the final refit.
    if (adopt) this._holdWarmRefit(request);
    // On explicit first entry the presenter can measure the requested
    // chrome in its preparation frame. The other modes can wait for idle.
    const ready = mode === 'view' || await this._ensureEditorRuntime(!!adopt);
    const current = ready && owner === this.planHost.authorityKey && request === this._editorModeRequest && this.isConnected
      && (mode === 'view' || this._canEdit && !this._kiosk);
    if (!current) {
      this._releaseWarmRefit(request);
      if (adopt && request === this._editorModeRequest && this.isConnected) this._warmReviveDialog(true, true);
      return;
    }
    const commit = () => {
      if (owner !== this.planHost.authorityKey || request !== this._editorModeRequest || !this.isConnected
        || mode !== 'view' && (!this._canEdit || this._kiosk)) {
        this._releaseWarmRefit(request); return;
      }
      if (adopt === 'resume') {
        this._editorRuntime!.resumeWarmMode(mode, animate);
      } else if (adopt) {
        this._adoptMode(mode);
        this._editorRuntime!.finishWarmModeAdoption(request);
      } else {
        this._editorRuntime?.properties.observe();
        this._setMode(mode, animate, false, onEntered && { request, run: () => {
          if (owner === this.planHost.authorityKey) onEntered();
        } });
      }
    };
    // Warm adoption restores tools/drafts synchronously around the actual
    // mode commit. Defer that entire transaction, not only its mode string.
    if (mode !== 'view' && (!this._ensureFloorPreparation() || !this._loadOk)) {
      this._floorPendingMode = { mode, animate, warm: !!adopt, resume: commit };
      if (!adopt) this._retryFloorPreparation();
      return;
    }
    commit();
  }
  /** Explicit navigation supersedes permission/runtime-delayed restoration. */
  private _cancelPendingWarmMode(): void {
    const hadPendingChrome = this._pendingNavMode !== null || this._warmRevivePending;
    this._warmMarker.cancel();
    this._pendingNavMode = null;
    this._releaseWarmRefit(this._warmModeRequest);
    ++this._editorModeRequest;
    if (this._warmRevivePending) this._warmReviveDialog(true, true);
    if (hadPendingChrome) this.requestUpdate();
  }
  /** A warm request owns the stage refit until its restored mode has settled (#756). */
  public _holdWarmRefit(request: number): void {
    this._warmModeRequest = request; this._pendingRefitSize = null;
    if (this._refitRaf) { cancelAnimationFrame(this._refitRaf); this._refitRaf = 0; }
  }
  /** Then the settled stage becomes the refit baseline; the camera stays. */
  public _releaseWarmRefit(request: number): void {
    if (!request || this._warmModeRequest !== request || request !== this._editorModeRequest) return;
    const stage = this._stageEl; this._pendingRefitSize = null; this._warmModeRequest = 0;
    this._lastValidStageSize = stage && stage.clientWidth > 0 && stage.clientHeight > 0
      ? [stage.clientWidth, stage.clientHeight] : null;
    const size = this._lastValidStageSize, view = this._view;
    // The placement may resize without changing the window-keyed warm slot.
    // Do not bless its new size with the old camera's aspect: SVG would
    // letterbox while stage input still maps linearly to that camera.
    if (size && view && view.w > 0 && view.h > 0
        && Math.abs(view.h - view.w * size[1] / size[0]) * size[0] / view.w >= 0.5) {
      this._applyView(this._zoom, view.x + view.w / 2, view.y + view.h / 2);
    }
    this.requestUpdate();
  }
  public hass?: any;
  private _haPlanHost?: HaPlanHost;
  private _injectedPlanHost?: PlanHost;
  private _planHostRelease?: () => void;
  private _driverHost?: PlanHost;
  private _driverRevision = -1;
  private _driverAuthority?: object;
  private _previousEnvironment?: HostEnvironment;
  private _pendingPlanEnvironment?: HostEnvironment;
  private _consumedPlanEnvironment?: HostEnvironment;
  /** Optional runtime injection. The normal HA/Lovelace setConfig API is unchanged. */
  public get planHost(): PlanHost {
    return this._injectedPlanHost ?? (this._haPlanHost ??= new HaPlanHost(this.hass, true));
  }
  public set planHost(value: PlanHost | undefined) {
    if (value) value = capabilityHost(value);
    if (this._injectedPlanHost === value) return;
    // There is no user-facing profile switch. Embedders retry after closing
    // other modal forms; never carry a General/PDF/child draft into a new host.
    if (this._driverHost && this._otherDialogsBlocked && !this._markerDialog && !this._roomDialog) return;
    if (this._driverHost && this._editorRuntime
        && !this._editorRuntime._guardDraftNavigation(() => { this.planHost = value; })) return;
    if (this.isConnected) this._viewRuntimes.disconnect();
    this._editorRuntime?._radarSetup.reset();
    this._editorRuntime?.externalScreens.close();
    this._editorRuntime?.markerAlerts.close();
    this._injectedPlanHost = value;
    this._connectPlanHost();
    this._intakePlanEnvironment();
    if (this.isConnected) this._viewRuntimes.connect();
    if (this._mode === 'devices' && !hasMarkers(this.planHost.capabilities)) this._setMode('plan');
  }
  public get _presentation(): HostPresentationContext { return this.planHost.environment.presentation; }
  /** HA-only provenance reader, separate from both portable presentation and _planHass. */
  public get _haIntegrationMetadata(): IntegrationMetadataSource | undefined {
    return !this._injectedPlanHost && this.planHost.capabilities.devices
      ? haIntegrationMetadataSource(this.hass) : undefined;
  }
  private get planEnvironmentRevision(): number { return this.planHost.environmentRevision; }

  private _environmentRenderSnapshot(value: HostEnvironment): HassRenderSnapshot {
    // inputKey owns operational intake, not painted content. Passing it to
    // the fail-open render classifier makes every HA tick structural.
    return { states: value.states, entities: value.registry.entities, devices: value.registry.devices,
      areas: value.registry.areas, themes: value.presentation.themes, config: value.units,
      language: value.presentation.language, locale: value.presentation.locale ? { ...value.presentation.locale } : undefined };
  }

  /** Visible model work follows same-turn config/layout mutations, as in Lit's
   * original ordering. Authority/read intent was already consumed synchronously. */
  private _consumePlanEnvironment(): void {
    const current = this._pendingPlanEnvironment;
    if (!current) return;
    this._pendingPlanEnvironment = undefined;
    const before = this._consumedPlanEnvironment;
    this._consumedPlanEnvironment = current;
    const snapshot = this._visibleDeviceSnapshot || this._candidateDeviceSnapshot;
    if (before?.inputKey && before.inputKey === current.inputKey
        && (before.registry.revision !== current.registry.revision
          || before.registry.devices !== current.registry.devices || before.registry.entities !== current.registry.entities
          || before.registry.areas !== current.registry.areas)) {
      this._ensureHaRegistryAuthority();
      this._hassSequence++;
      if (this.ownerDocument.visibilityState === 'hidden' || this._routeDepartureHandled)
        this._planHassProjection?.invalidate();
      else this._maybeRebuildDevices();
    }
    this._renderLife.observe(before && this._environmentRenderSnapshot(before),
      { ...this._environmentRenderSnapshot(current), inputKey: current.inputKey ?? current },
      snapshot ? { entityIds: snapshot.entityIds } : null, () => intakeHass(this));
  }

  private _connectPlanHost(): void {
    const host = this.planHost;
    if (this._driverHost === host && this._planHostRelease) return;
    this._planHostRelease?.(); this._planHostRelease = undefined;
    this._driverHost = host; this._driverRevision = -1;
    if (this.isConnected) this._planHostRelease = host.subscribeEnvironment(this._intakePlanEnvironment);
  }

  /** One operational driver, independent of Lit rendering/visibility. */
  private _intakePlanEnvironment = (): void => {
    if (!this._configWriteContext) return; // Lit may request an update during construction.
    const host = this.planHost, environment = host.environment;
    if (this._driverHost === host && this._driverRevision === host.environmentRevision) return;
    const previousRevision = this._driverRevision;
    this._driverRevision = host.environmentRevision;
    const before = this._previousEnvironment;
    this._previousEnvironment = environment;
    this._pendingPlanEnvironment = environment;
    const revoked = this._configWriteContext.observe(host);
    const authorityChanged = !!this._driverAuthority && this._driverAuthority !== host.authorityKey;
    if (before) this._coordinateLock.observeEnvironment(before.connected, authorityChanged);
    const readChanged = !!before && before.permissions.read !== environment.permissions.read;
    if (authorityChanged || readChanged) {
      this._planRecoveryRequired = false;
      this._catalogAboutOpen = false;
      if (before?.permissions.read && (this._loadOk || this._continuity.hasCompleteFrame))
        this._awaiting3dAuthority = true;
      this._scoped3dHintOwner = undefined;
    }
    if (authorityChanged || readChanged || before && (before.permissions.admin !== environment.permissions.admin
        || before.permissions.write !== environment.permissions.write && !this._usingCached3dPanel()))
      this._spatial?.invalidateHeldFrame();
    this._driverAuthority = host.authorityKey;
    if (revoked) {
      // Every revoked write generation owns fresh pending accounting, even
      // when the user/connection is unchanged and only permissions changed.
      // Old finally callbacks are fenced; an authoritative read reconciles
      // a possibly accepted send and drops any unsent optimistic successor.
      const reconcile = this._loadOk || this._cfgWriting || this._saveConfigDebounced.pending();
      this._saveConfigDebounced.cancel();
      this._writeChain = Promise.resolve(); this._writesPending = 0;
      this._persistLayout.cancel(); this._dirtyPos.clear(); this._sentPos.clear();
      this._standaloneLayoutWrite?.retire();
      this._layoutIO.retire(); this._devicePositionBusy = false;
      this._pendingPhysicalWrites.clear();
      if (reconcile) {
        // A queued edit can differ from the fingerprint of the held send.
        // Re-pair with live bodies so an equal-to-send server response still
        // replaces that revoked, never-dispatched optimistic successor.
        this._adoption.refreshConfigFingerprint(); this._adoption.refreshLayoutFingerprint();
        this._read.defer();
      }
      this._retireLiveSyncSubscriptions();
      this._backupImportIntent.cancel(false);
      this._editorRuntime?.backupTransfer.dispose();
      this._backupImportDialog = null; this._backupExportDialog = null;
    }
    if (authorityChanged) {
      this._floorPreparation?.invalidate();
      this._retireStartupFloor();
      this._floorPendingMode = null;
      this._decorAssetSyncToken++;
      this._renderLife.retireHass();
      this._haWallNodeAttachApi = null;
      this._haVacuumDockRestartApi = null; this._haVacuumHistoryApi = null; this._haDeviceHistoryApi = null;
      this._editorRuntime?.deviceStructure.retire();
      this._loadOk = false; this._serverCanWrite = null; this._loadTries = 0;
      this._spaceModels.clear(); this._modelCache = null;
      this._retireLiveSyncSubscriptions();
      this._adoption.resetContext();
      this._editorRuntime?.roomDeviceDiscovery.clear(); this._editorRuntime?.optimizationUndo.retire();
      this._geometryHistory.clear(); this._devicePositionHistory.clear();
      this._newSyncKey = ''; this._regSignature = '';
    }
    const context = configReloadContext(this);
    this._configReloadAuthority.observeContext(context);
    const waiting = this._read.busy || this._read.pending;
    if (this._read.observe(context)) { this._loading = false; if (waiting) this._read.defer(); }
    if (authorityChanged) this._read.defer();
    if (readChanged) {
      this._retireStartupFloor();
      this._floorPreparation?.invalidate(); this._floorPendingMode = null;
      this._loadOk = false;
      if (environment.permissions.read) this._read.defer();
    }
    this._restoreScopedFloorHint();
    if (before && before.permissions.admin !== environment.permissions.admin) this._read.defer();
    if (!this.isConnected) return;
    if (before?.connected && !environment.connected) {
      this._retireStartupFloor();
      // A transport gap retires reads, not the same owner's accepted writes.
      // A→missing→A in one turn must not revive an old read's claim.
      const pendingRead = this._read.busy || this._read.pending;
      this._floorPreparation?.invalidate(); this._floorPendingMode = null;
      this._configReloadAuthority.invalidateLifecycle();
      this._read.invalidate(); this._loading = false;
      if (pendingRead) this._read.defer();
      this._retireLiveSyncSubscriptions();
      this._coordinateLock.cancelRecheck();
      this._onConnLost();
    }
    else if (before && environment.connected && (!before.connected
        || before.connectionRevision !== environment.connectionRevision)) {
      this._coordinateLock.cancelRecheck();
      if (this._revalidatingCoordinates) {
        clearTimeout(this._loadRetryTimer);
        this._loadRetryTimer = undefined;
        this._configReloadAuthority.invalidateLifecycle();
        this._read.invalidate();
        this._loading = false;
      }
      this._onConnReady();
    }
    if (this.ownerDocument.visibilityState === 'hidden' || this._routeDepartureHandled) this._consumePlanEnvironment();
    if (revoked && this._loadOk && environment.connected) this._ensureLiveSyncSubscriptions();
    if (this._read.pending && environment.connected) void this._loadFromServer();
    if (!revoked && before && this._liveRt && before.timeZone === environment.timeZone
        && before.connected === environment.connected && before.smartHomeRevision === environment.smartHomeRevision) {
      const snapshot = this._visibleDeviceSnapshot || this._candidateDeviceSnapshot;
      const skyChanged = this._mode === 'view' && this._renderProjection === 'iso'
        && this._sunSpace().time_lighting_3d !== false && lightingWeatherChanged(
          this._settings?.summary_panel?.weather, before.states, environment.states);
      if (!this._liveRt.environment(this._environmentRenderSnapshot(before), this._environmentRenderSnapshot(environment),
        snapshot ? { entityIds: snapshot.entityIds } : null, () => this._consumePlanEnvironment())
          && !this._summary?.observeHassComposition() && !skyChanged) return;
    }
    super.requestUpdate('planEnvironmentRevision', previousRevision);
  };
  public panelSidebarOpen = false;
  public panelHost = false; public layout: string | null = null; public narrow: boolean | null = null;
  public preview = false; public editMode = false;
  /** Stable owner supplied by the HA shell, even while another route is active. */
  public panelRoutePrefix: string | null = null;
  private readonly _panelHeaderMemo = new PanelHeaderMemo();
  private _panelHeaderChoice: PanelHeaderMeasurement = { phase: 0, phone: false, height: 0 };
  private _panelHeaderObservedContent = '';
  private _panelMenuHassKey = '';
  private _headerLeaseCleanup?: () => void;
  private _headerFocusFrame?: number;

  private readonly _externalScreenResolver = new ExternalScreenResolver();
  private get _externalScreen(): ResolvedScreen {
    return this._externalScreenResolver.read(this._settings.external_screens, this._screenRoute, this._space);
  }
  private _cardScreen: RouteKiosk | null = null;
  /** The panel takes its profile from the URL, a card from its own configuration. */
  private get _screenRoute(): RouteKiosk | null { return this.panelHost ? this._routeKiosk : this._cardScreen; }
  /** The profile keeps its view: input still reaches devices and floors, never the camera. */
  private get _cameraLocked(): boolean {
    return this._mode === 'view' && this._hasScreenProfile && this._externalScreen.lock_camera === true;
  }
  private get _effectiveKioskScale() {
    const screen = this._externalScreen;
    return { icon: screen.icon_scale ?? this._kioskScale.icon, font: screen.font_scale ?? this._kioskScale.font };
  }
  private _routeKiosk: RouteKiosk = NO_ROUTE_KIOSK;
  private _routeKioskPending: RouteKiosk | null = null; private _routeKioskGeneration = 0;
  public get routeKiosk(): RouteKiosk { return this._routeKiosk; }
  public set routeKiosk(value: RouteKiosk) {
    const next = normalizeRouteKiosk(this.panelHost ? value : null);
    if (sameRouteKiosk(next, this._routeKioskPending ?? this._routeKiosk)) return;
    const generation = ++this._routeKioskGeneration;
    if (this._routeKioskPending) this._cancelDangerConfirm();
    this._routeKioskPending = next;
    const authority = this.planHost.authorityKey, revision = this.planHost.writeAuthorityRevision;
    const apply = () => {
      if (generation !== this._routeKioskGeneration
          || this.planHost.authorityKey !== authority || this.planHost.writeAuthorityRevision !== revision) return;
      const before = this._routeKiosk;
      this._routeKiosk = next;
      this._routeKioskPending = null;
      this._cancelPendingWarmMode();
      if (this._mode !== 'view') this._setMode('view', false);
      this._retireRouteDialogs();
      this._hashApplied = false; this._navApplied = false; this._warmVpArmed = false;
      const previousSpace = this._space;
      this._adoptInitialSpace(this._model, this._loadOk);
      if (previousSpace !== this._space || this._hasScreenProfile && (next.profile !== before.profile || !before.enabled)) this._restoreZoom();
      this.requestUpdate('routeKiosk', before);
      this.dispatchEvent(new CustomEvent('hp-route-kiosk-applied'));
    };
    const attempt = () => {
      if (generation !== this._routeKioskGeneration) return;
      if (this._editorRuntime) {
        if (!this._editorRuntime.properties.beforeIntent(attempt)) return;
        if (!this._editorRuntime._guardDraftNavigation(attempt, () => {
          if (generation === this._routeKioskGeneration) this._routeKioskPending = null;
        })) return;
        if (this._modeEditor?.finishDrawing?.(attempt) === false) return;
      }
      apply();
    };
    attempt();
  }
  private _config?: CardConfig;

  /** HA owns the vertical slot in sidebar panel and Sections grid layouts. */

  private get _headerNavigationSpaces(): readonly SpaceModel[] {
    const model = this._model, fixed = this._fixedFloorState(model), space = this._spaceModel();
    return fixed.kind === 'valid' && space ? [space] : model;
  }
  private _headerActionsMenu: HeaderActionsMenu | null = null;
  private _headerActionsLoad: Promise<typeof import('./header-actions-menu')> | null = null;
  private _headerActionsRequest = 0;
  private async _openHeaderActions(event: Event): Promise<void> {
    if (this._headerActionsMenu?.open) { this._headerActionsMenu.close(); return; }
    const trigger = event.currentTarget as HTMLButtonElement, head = trigger.parentElement;
    if (!head) return;
    const request = ++this._headerActionsRequest, config = this._config, space = this._space, mode = this._mode;
    const key = this._panelHeaderContentKey(head);
    const current = () => request === this._headerActionsRequest && this.isConnected && !this._kiosk
      && this._config === config && this._space === space && this._mode === mode
      && head.parentElement?.getAttribute('data-panel-flow') === '6'
      && trigger.isConnected && this._panelHeaderContentKey(head) === key;
    try {
      const module = await (this._headerActionsLoad ??= import('./header-actions-menu').catch(error => {
        this._headerActionsLoad = null; throw error;
      }));
      if (!current()) return;
      this._headerActionsMenu ??= new module.HeaderActionsMenu({
        renderRoot: this.renderRoot,
        getBoundingClientRect: () => this.getBoundingClientRect(),
        requestUpdate: () => this.requestUpdate('_headerActionsMenu', null),
      });
      this._headerActionsMenu.show(head, trigger, this._t('panel.actions'), current);
    } catch (error) { console.warn('[houseplan] header actions menu unavailable', error); }
  }
  private get _panelHeaderSpaces(): PanelHeaderSpaces {
    return { spaces: this._headerNavigationSpaces, current: this._space,
      configure: this._norm && this._canEdit,
      create: this._canEdit && !this._kiosk && !this._hasFixedFloor };
  }
  private _modeChromeEpoch = 0;
  private _modeHeaderTypography: { head: HTMLElement; revision: number; key: string[] } | null = null;
  private _panelHeaderContentKey(head: HTMLElement, mode: HouseplanMode = this._mode): string {
    let typography = this._modeHeaderTypography;
    if (!typography || typography.head !== head || typography.revision !== this._modeSceneRevision
        || (!this._modeTransitionBusy && !this._modeSceneFinishPending)) {
      const style = getComputedStyle(head);
      typography = this._modeHeaderTypography = { head, revision: this._modeSceneRevision,
        key: [style.fontFamily, style.fontSize, style.fontWeight, style.letterSpacing] };
    }
    return JSON.stringify([mode, this._editorSessions.id, this._space, this._canEdit, this._norm, this._hasFixedFloor, this.panelHost,
      langOf(this._presentation, this._config?.language), this._imperial, this.narrow, this._panelMenuHassKey,
      ...typography.key,
      this._panelHeaderSpaces.spaces.map(space => [space.id, space.title]),
      Array.from(head.querySelector('.header-actions')?.children || []).filter(node => !node.classList.contains('snap-step'))
        .map(node => [node.getAttribute('class'), node.childElementCount])]);
  }
  public _modeChromeKey(width:number):string {
    const head=this.renderRoot.querySelector<HTMLElement>('.hdr > .head');
    return JSON.stringify([width,this._modeChromeEpoch,this._cfgRev,this._cfgEpoch,this._adoption.currentConfigFingerprint(),
      head?this._panelHeaderContentKey(head,'view'):null,this._haDecorAssetsApi]);
  }
  public _modeChromeHeaderWidth():number {
    const head=this.renderRoot.querySelector<HTMLElement>('.hdr > .head');
    return head?panelHeaderWidth(head)+(head.hasAttribute('data-hp-properties-wide')?360:0):0;
  }
  public _measureModeHeader(mode:HouseplanMode,width:number):PanelHeaderMeasurement|null {
    const header=this.renderRoot.querySelector<HTMLElement>('.hdr'),head=header?.querySelector<HTMLElement>(':scope > .head');
    return header&&head&&width>0?this._panelHeaderMemo.resolve(this._roHdr??head,this._panelHeaderContentKey(head,mode),width,
      ()=>measurePanelHeader(header,head,width,this._panelHeaderSpaces,mode,(this._editorRuntime?.properties.reservedWidthForMode(mode)??0)>0,
        this._showSnapStep(mode))):null;
  }
  public async _prepareModeHeaderSelect(needed:boolean):Promise<void> {
    if(!needed||customElements.get('hp-settings-select'))return;
    this._spaceSelectLoad ||= import('./hp-settings-select').then(()=>{this.requestUpdate();});
    await this._spaceSelectLoad;
  }

  private _renderPanelMenu(): TemplateResult | typeof nothing {
    if (!this.panelHost) return nothing;
    return renderPanelMenu({ ...panelMenuState(this.hass, !!this.narrow, this._kiosk, this._t('panel.sidebar_menu')), open: this.panelSidebarOpen });
  }
  private _renderEmptyPanelHeader(): TemplateResult | typeof nothing {
    if (!this.panelHost || this._kiosk) return nothing;
    const menu = panelMenuState(this.hass, !!this.narrow, false, this._t('panel.sidebar_menu'));
    if (!menu.visible) return nothing;
    return html`<div class="hdr" data-panel-flow="0" data-panel-mode=${this._mode}>
      <div class="head hpf-chrome-group">${renderPanelMenu({ ...menu, open: this.panelSidebarOpen })}</div></div>`;
  }
  /** The loaded mode owner may measure View before Lit replaces the editor DOM. */
  public _panelHeaderNaturalHeight(mode: HouseplanMode): number | null {
    if (this._kiosk) return null;
    const header = this.renderRoot.querySelector('.hdr') as HTMLElement | null;
    const head = header?.querySelector(':scope > .head') as HTMLElement | null;
    if (!header || !head) return null;
    const width = this._modeChromeHeaderWidth() - (this._editorRuntime?.properties.reservedWidthForMode(mode)??0);
    return width > 0 ? this._panelHeaderMemo.resolve(this._roHdr ?? head,
      this._panelHeaderContentKey(head, mode), width,
      () => measurePanelHeader(header, head, width, this._panelHeaderSpaces, mode,(this._editorRuntime?.properties.reservedWidthForMode(mode)??0)>0,
        this._showSnapStep(mode))).height : null;
  }
  private async _settlePanelHeader(modePreparation = false): Promise<void> {
    if (this._kiosk) return;
    for (let pass = 0; pass < 3; pass++) {
      const before = JSON.stringify([this._panelHeaderChoice.phase, this._panelHeaderChoice.phone, this._compactSpaces]);
      if (modePreparation && this._measureHeaderNow) this._cfgPass.run(() => this._measureHeaderNow?.());
      else {
        this._onWinResize?.();
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      }
      if (this._spaceSelectLoad) await this._spaceSelectLoad;
      await this.updateComplete;
      if (before === JSON.stringify([this._panelHeaderChoice.phase, this._panelHeaderChoice.phone, this._compactSpaces])) return;
    }
  }
  private _retainPanelHeaderFocus(head: HTMLElement, active: Element | null, owns: () => boolean): void {
    if (!(active instanceof HTMLElement) || !head.contains(active)) return;
    const marker = active.closest('[data-hp]') as HTMLElement | null;
    const kind = marker?.dataset.hp;
    const mode = marker?.dataset.mode;
    const spaceFocus = kind === 'space-tab' || !!active.closest('[data-hp="space-select"]');
    void this.updateComplete.then(() => {
      if (!owns()) return;
      if (this._headerFocusFrame !== undefined) cancelAnimationFrame(this._headerFocusFrame);
      this._headerFocusFrame = requestAnimationFrame(() => {
        this._headerFocusFrame = undefined;
        if (!owns() || active.isConnected && active.getClientRects().length > 0) return;
        const outer = this.ownerDocument.activeElement;
        if (outer && outer !== this && outer !== this.ownerDocument.body) return;
        const visible = (selector: string): HTMLElement | null => {
          const nodes = head.querySelectorAll<HTMLElement>(selector);
          return Array.from(nodes).find(node => node.getClientRects().length > 0) || null;
        };
        let target: HTMLElement | null = null;
        if (spaceFocus) {
          const select = visible('[data-hp="space-select"]');
          target = select?.shadowRoot?.querySelector<HTMLElement>('[part="control"]')
            || visible('[data-hp="space-tab"][aria-current="page"]');
        } else if (kind === 'mode-tab' && mode) {
          target = visible('[data-hp="mode-tab"][data-mode="' + mode + '"]');
        } else if (kind?.startsWith('zoom-')) target = visible('[data-hp="rotate-right"]');
        (target || visible('[data-hp="header-actions-trigger"]') || visible('button'))?.focus();
      });
    });
  }

  private get _containerOwnedHeight(): boolean { return this.panelHost || this.layout === 'grid'; }

  private _space = 'f1';
  /**
   * #500: structural identity (config/layout with revision and fingerprint)
   * has one owner. The accessors below are read delegates; bodies may be
   * staged locally before a write (allowlisted in
   * test/config-adoption-ownership.test.mjs), revisions and fingerprints
   * change only through `_adoption`.
   */
  public readonly _adoption: ConfigAdoption = createConfigAdoption(
    // A replaced body is the reactive event `willUpdate` keys the geometry
    // epoch on (`changed.has('_serverCfg')`), exactly as the Lit accessor did.
    (field, previous) => this.requestUpdate(field, previous),
  );
  private get _layout(): DeviceLayout { return this._adoption.layout; }
  private set _layout(layout: DeviceLayout) { this._adoption.stageLocalLayout(layout); }
  // Setters below exist for the browser harness only (smokes seed revisions).
  private get _layoutRev(): number { return this._adoption.layoutRev; }
  private set _layoutRev(layoutRev: number) { this._adoption.seedIdentity({ layoutRev }); }
  private get _layoutContentFingerprint(): string { return this._adoption.layoutFingerprint; }
  private set _layoutContentFingerprint(layoutFingerprint: string) { this._adoption.seedIdentity({ layoutFingerprint }); }
  private _serverStorage = false;
  private _planRecoveryRequired = false;
  private _loadOk = false;
  /** null until config/get answers; then mirrors auth.may_write for this user. */
  private _serverCanWrite: boolean | null = null;
  private _loading = false;
  private _loadTries = 0;
  private get _serverCfg(): ServerConfig | null { return this._adoption.config; }
  private set _serverCfg(config: ServerConfig | null) { this._adoption.stageLocalConfig(config); }
  private get _cfgRev(): number { return this._adoption.configRev; }
  private set _cfgRev(configRev: number) { this._adoption.seedIdentity({ configRev }); }
  private get _cfgContentFingerprint(): string { return this._adoption.configFingerprint; }
  private set _cfgContentFingerprint(configFingerprint: string) { this._adoption.seedIdentity({ configFingerprint }); }
  private _unsubCfg: (() => void) | null = null;
  private _unsubLayout: (() => void) | null = null;
  private _unsubVirtual: (() => void) | null = null;
  private _liveSyncAttempt: Promise<void> | null = null;
  private _liveSyncGeneration = 0;
  private _liveSyncConnection: any = null;
  private readonly _liveSyncReceivers = new Map<string, (event: unknown) => void | Promise<void>>();
  private _liveSyncSubscriptionOwner = {};
  private _detachSubscriptionsTimer?: number;
  /** #543: only the newest live-context config read may cross adoption. */
  private readonly _configReloadAuthority = new ConfigReloadAuthority();
  private readonly _read = new CardReadLifecycle();
  private readonly _layoutIO = new LayoutWriteReload(pending => this._configWriteGuard(pending));
  private _standaloneLayoutWrite?: StandaloneLayoutWrite;
  private readonly _configWriteContext = new ConfigWriteContext();
  private _virtualLights: VirtualLightSnapshot = virtualLightSnapshot(null);
  /** One-deep server snapshot; invalidated by the first later plan edit. */
  private _canOptimizeUndo = false;
  private _undoKind: 'optimize' | 'import' | 'space_delete' | null = null;
  private _devices: DevItem[] = [];
  private _regSignature = '';
  private _deviceBuildKey = '';
  private readonly _deviceRosterState = new DeviceRosterStateKey();
  private _deviceBuildOwner: unknown;
  private _defPos: Record<string, { x: number; y: number }> = {};
  private _newSyncKey = '';
  /** Saved positions temporarily superseded by authoritative HA Area truth. */
  private _areaRelocationIds = new Set<string>();
  /** First authoritative absence is runtime evidence to re-check, never to delete. */
  private _areaSnapshotCleanupCandidates = new Map<MarkerAreaBinding, number>();
  private _areaRelocationSyncKey = '';
  private _areaRelocationWrite: Promise<void> = Promise.resolve();
  private _tip: {
    x: number;
    y: number;
    title: string;
    meta: string;
    lqi?: number | null;
    temp?: number | null;
    hum?: number | null;
    co2?: number | null;
    room?: boolean;
    source?: 'pointer' | 'focus'; deviceId?: string;
  } | null = null;
  /** Room whose physical perimeter is highlighted in View. The explicit
   *  overlay is needed because thick wall bodies paint above room shapes. */
  private _hoverRoom: { space: string; room: RoomCfg } | null = null;
  private readonly _pointerModality = new PointerModalityController(
    this,
    () => this._syncPointerHoverTargets(),
  );
  private _pointerHoverObserver?: MutationObserver;
  private _devicePressAnimations = new Map<string, Animation>();
  private _toast = '';
  private readonly _toastPresentation = new ToastPresentation();
  private _toastTimer?: number;
  private _deviceResizeNoticeTimer?: number;
  private _deviceResizeNoticeSpace: string | null = null;

  // --- room markup editor ---
  /** Interaction mode (docs/UX-MODES.md): view = display only, plan = geometry
   * editing, devices = marker placement/config. Never persisted — every load
   * starts in view. */
  private _mode: 'view' | 'plan' | 'devices' | 'decor' = 'view';
  /** Editor mode from a same-route warm remount while can_write is unknown. */
  private _pendingNavMode: 'plan' | 'devices' | 'decor' | null = null;

  private _seedDecorStyle(cfg: ServerConfig | null): void {
    ensureFurnitureArtFor(FURNITURE_ART_RUNTIME, cfg, furnitureArtIsLazy, this); // #474: plan intake starts the lazy artwork before the first frame
    if (this._decorStyleSeeded || !cfg) return;
    this._decorStyleSeeded = true;
    const raw = (cfg.settings as { decor_default_style?: unknown } | undefined)
      ?.decor_default_style;
    if (raw) this._decorStyle = decorStyleFromSettings(raw, DEFAULT_DECOR_STYLE);
  }
  private _decorAssetCatalog: DecorAsset[] = [];
  private _decorAssets = new Map<string, DecorAsset>();

  /** Edit tabs are offered to admins only (hass.user missing → assume admin). */
  /**
   * Editor chrome (Plan/Devices/Background tabs, space +/gear).
   * Driven by the server `can_write` flag from `houseplan/config/get` so the
   * UI matches `auth.may_write` / the `admin_only` option (audit P0-4).
   * Until the server answers, fail CLOSED: missing `hass.user` must never
   * open the editors (`=== true`, not `!== false`).
   */
  private get _coordinateWritesAllowed(): boolean {
    return this._coordinateLock.writesAllowed;
  }

  private get _hasPlanWritePermission(): boolean {
    // HA without a current can_write reply keeps its original admin-only
    // fallback. An injected host owns its explicit writer permission itself.
    if (this._serverCanWrite === null && !this._injectedPlanHost)
      return this.planHost.environment.permissions.admin;
    return this.planHost.environment.permissions.write && this._serverCanWrite !== false;
  }
  private get _canManageConfiguration(): boolean {
    return this._coordinateWritesAllowed && this._hasPlanWritePermission;
  }
  private get _canEdit(): boolean { return this._norm && this._canManageConfiguration; }

  public get _canImportBackup(): boolean {
    if (!this.planHost.capabilities.installationBackup && !this.planHost.capabilities.planTransfer) return false;
    return backupImportAllowed({ connected: this.isConnected, loaded: this._loadOk,
      server: this._serverStorage, writer: this._canManageConfiguration, kiosk: this._kiosk });
  }

  private get _canImportEmptyBackup(): boolean {
    return this._canImportBackup && !this._hasFixedFloor
      && this._serverCfg?.spaces?.length === 0 && this._model.length === 0;
  }

  /** Legacy alias: markup machinery is active exactly in plan mode. */
  private get _kiosk(): boolean {
    return !!this._config?.kiosk || this.panelHost && this._routeKiosk.enabled;
  }

  private get _kioskNavigationEnabled(): boolean {
    return this._kiosk && this._mode === 'view' && !this._hasFixedFloor
      && !this._externalScreen.space && this._model.length > 1;
  }

  private _renderKioskNavigation(): TemplateResult | typeof nothing {
    if (!this._kioskNavigationEnabled) return nothing;
    return renderKioskSpaceNavigation({ spaces: this._model, current: this._space,
      visible: this._kioskNavigation.visible, label: this._t('kiosk.spaces'),
      select: id => { this._tabClick(id); this._kioskNavigation.interact({ type: 'click' }); },
    });
  }

  /** Kiosk auto-carousel: advance to the next space every `cycle` seconds. */
  /** Which way the incoming plan moves when the active space changes. */
  private _slide: '' | 'left' | 'right' = '';
  private _slideTimer?: number;
  private _floorSwitch: FloorSwitchPresentation | null = null;
  private _presentedFloorAuthority?: PlanHost['authorityKey'];
  private _presentedFloorConnection = -1;
  private readonly _presentedFloors = new Map<string, string>();

  private _reducedMotion = false;
  private _motionMedia?: MediaQueryList;
  private _onMotionChange = (event: MediaQueryListEvent): void => {
    this._reducedMotion = event.matches;
    this._cancelDevicePressFeedback();
    if (event.matches) {
      this._cancelCameraTransition(true);
      if (this._floorSwitch?.phase === 'leaving') this._finishLeavingFloor(this._floorSwitch);
      else if (this._floorSwitch?.phase === 'entering') this._cancelFloorSwitch();
    }
    // A preference change to reduced motion is authoritative immediately: do
    // not leave a 220 ms camera/chrome tween running until its old deadline.
    if (event.matches && this._modeTransitionPreparing) {
      this._modeTransitionForceAtomic = true;
    } else if (event.matches && this._modeTransition.active) {
      this._cancelModeTransition(true);
    }
    this._syncVersionRecovery();
    this.requestUpdate();
  };
  /** Last editor kept in the collapsing chrome so leaving it can animate out. */
  private _editorChromeMode: 'plan' | 'devices' | 'decor' = 'plan';
  private _modeTransitionVisual: ModeVisualState | null = null;
  private get _modeSceneSize() { return this._modePresenter.rasterSize; }
  private _modeProjectionSource: 'flat' | 'iso' | null = null;
  private _modeProjectionCrossing = false;
  private _modeProjectionFitted = false;
  /** The last fit a mode or projection change put on the screen. */
  private _modeFit: { space: string; projection: PlanProjection; viewport: ModeVisualState['viewport'] } | null = null;
  /** Retain the actual live Lit children until the projection commit. This
   * never duplicates DOM or builds an outgoing scene in the incoming mode. */
  private _modeProjectionScene: TemplateResult | null = null;
  private readonly _modeEditorInk = new Map<string, TemplateResult>();
  /** Retain the editor scene for same-floor transitions after actual use. */
  private _editorSceneRetained = false;
  private _planSceneRetained = false;
  /** One explicit View -> Plan request on a floor whose editor data was
   * retired by navigation. No work starts just by viewing that floor. */
  private _modePlanColdFloor: string | null = null;
  private _modePlanControls: { request: number; floor: string; revision: number; epoch: number;
    frames: number; started: boolean; ready: boolean; ink: ModePlanControlInk; attachedWeight: number | null } | null = null;
  private _editorInk(key: string, active: boolean, render: () => TemplateResult): TemplateResult | typeof nothing {
    if (active) { const ink = render(); this._modeEditorInk.set(key, ink); return ink; }
    return this._modeTransitionBusy ? this._modeEditorInk.get(key) ?? nothing : nothing;
  }
  private _planControlInk(key: ModePlanControlSlice, active: boolean, render: () => TemplateResult) {
    const prep = this._modeTransitionBusy ? this._modePlanControls : null;
    const build = () => this._editorInk(key, active, render);
    return prep ? deferModePlanControlInk(prep.ink, key, this._modePlanOwns(prep), build) : build();
  }
  private readonly _modePresenter = this._createModePresenter();
  private _modeTransitionPreparing = false;
  /** A visibility/reduced-motion interruption during the measurement frame
   * must still publish the measured target atomically, without waiting for a
   * RAF that a hidden document may throttle. */
  private _modeTransitionForceAtomic = false;
  private _modeTransitionRequest = 0;
  private _modeTransitionTargetZoom = 1;
  private readonly _modeTransition = new ModeTransitionController({
    progress: (state, elapsed) => this._modePresenter.progress(state, elapsed),
    finalFrameReady: (state) => this._modePlanFinalFrameReady(state),
    frame: (state) => this._applyModeTransitionFrame(state),
    settled: (state) => this._modePresenter.settle(state),
  });
  /** #82: one camera-only transition inside a settled mode. It never owns
   * chrome/background coordinates — those remain exclusive to #101. */
  private _cameraTransitionFit: ModeViewBox | null = null;
  private readonly _zoomScaleActivity = new ZoomScaleActivity((active) => {
    if (active && this._renderProjection !== 'iso') this.setAttribute('data-led-zoom-quality', 'coarse');
    else this.removeAttribute('data-led-zoom-quality');
  });
  private readonly _cameraTransition = new CameraTransitionController({
    frame: (state) => this._applyCameraTransitionFrame(state),
    settled: (state) => this._settleCameraTransition(state),
  });
  /** Explicit second-level toolbar group. No current tools are grouped yet;
   *  the shared host/API prevents future editors from inventing dropdowns. */
  private declare _editorSecondary: import('./editor-secondary').EditorSecondaryController;
  private readonly _editorSecondaryCopy: EditorSecondaryCopy = {
    groupActive: (group, item) => this._t('editor.group_active', { group, item }),
    openGroup: (group) => this._t('editor.open_group', { group }),
    disabledAction: (action, reason) => this._t('editor.disabled_action', { action, reason }),
  };

  private get _modeTransitionBusy(): boolean {
    return this._modeTransitionPreparing || this._modeTransition.active;
  }

  /** Editor of the current mode; absent in View and until the editor chunk is loaded. */
  private get _modeEditor(): ModeEditor | undefined {
    return this._mode === 'view' ? undefined : this._editorRuntime?.modes[this._mode];
  }

  private get _doubleFitEnabled(): boolean {
    if (this._vacFit || this._modeTransitionBusy || this._touchSequenceMultitouch || this._cameraLocked
        || this._continuity.state !== 'steady' || this._continuity.overlayBlocksInteraction) return false;
    if (this._mode === 'view') return true;
    if (this._editorSecondaryDialogBlocked) return false;
    return !!this._modeEditor?.fitsOnDoubleTap;
  }

  private _cameraState(): CameraState {
    const view = this._cameraView(this._baseVb());
    return { zoom: this._zoom, viewBox: { ...view } };
  }

  private _normalizeCameraState(state: CameraState): CameraState {
    if (this._screenCameraTransition) return state;
    const fit = this._cameraTransitionFit || fitView(this._baseVb(), this._stageAspect());
    const zoom = this._boundedZoom(state.zoom);
    return { zoom, viewBox: this._clampView({ ...state.viewBox }, fit) };
  }

  private _applyCameraTransitionFrame(state: CameraTransitionState): void {
    const presented = this._normalizeCameraState(state.presented);
    this._zoomScaleActivity.change(this._cameraState().viewBox, presented.viewBox);
    // Retargeting must start from the camera that was actually painted, not
    // from an unclamped interpolation hidden inside the controller.
    state.presented = presented;
    this._zoom = presented.zoom;
    this._view = { ...presented.viewBox };
    // The exact Lit commit owns the last wheel pose. Keep the held 2.5D
    // frame until that commit can replace the scene and markers together.
    if (state.phase !== 'settling' || state.reason !== 'wheel' || this._renderProjection !== 'iso') this._liveVp(true);
  }

  private _settleCameraTransition(state: CameraTransitionState): void {
    const saveZoom = !this._screenCameraAutomatic;
    const target = this._normalizeCameraState(state.to);
    this._gestureStage = null;
    this._zoom = target.zoom;
    this._view = { ...target.viewBox };
    this._cameraTransitionFit = null;
    this._screenCameraTransition = false;
    this._screenCameraAutomatic = false;
    if (saveZoom && state.reason !== 'room') this._saveZoom();
    this.requestUpdate();
    this._resumeCameraHover();
  }

  /** Cancel a running camera transition.
   *
   *  #396: two cancellations look alike and mean opposite things. A STRUCTURAL
   *  one (space/mode change, adopt, resize, restore, disconnect) replaces the
   *  view wholesale — its stale target must not be written anywhere. A USER
   *  one (touching the plan on top of one's own zoom) freezes the presented
   *  frame and leaves it on screen: that frame IS the current intent, and
   *  before #82 the zoom commands persisted it synchronously. Keeping both on
   *  one branch is what lost the interrupted zoom. */
  private _cancelCameraTransition(commitTarget = false, keepPresented = false): void {
    const saveZoom = !this._screenCameraAutomatic;
    const reason = this._cameraTransition.state?.reason;
    const presentedZoom = keepPresented && this._cameraTransition.active
      ? this._cameraTransition.presented?.zoom
      : undefined;
    this._cameraTransition.cancel(commitTarget);
    if (!keepPresented) {
      this._gestureStage = null;
      this._gestureHover = null;
      this._zoomScaleActivity.reset();
    }
    this._cameraTransitionFit = null;
    this._screenCameraTransition = false;
    this._screenCameraAutomatic = false;
    if (saveZoom && presentedZoom !== undefined && reason !== 'room') this._saveZoom();
  }

  /** A discrete camera command may follow a rapid mode click. Finish that
   *  short structural transition first so two controllers never write `_view`
   *  in the same frame. */
  private _prepareCameraCommand(): void {
    this._editorRuntime?.interaction.cameraChanged();
    this._rotationMotion.cancel();
    ++this._viewDeviceMenuRequest;
    this._bootSoftCancel(); if (this._modeTransitionBusy) this._cancelModeTransition(true);
    this._instantProjectionFit = null;
    if (this._tool === 'opening') {
      this._cursorPt = null;
      this._clearOpeningPlacement(false);
    }
  }

  private _startCameraTransition(
    target: CameraState,
    fit: ModeViewBox,
    reason: CameraTransitionReason,
    duration: number,
  ): boolean {
    const current = this._cameraState();
    const runningTarget = this._cameraTransition.target;
    if (runningTarget && sameCameraState(runningTarget, target)) return false;
    if (sameCameraState(current, target)) {
      // A clamped/no-op command neither starts nor shortens the zoom lease.
      this._cameraTransition.cancel(false);
      this._cameraTransitionFit = null;
      return false;
    }
    this._activateSafeDayCycleOutline();
    if (!this._cameraTransition.active && this._mode === 'view') this._clearPointerHover();
    this._cameraTransitionFit = { ...fit };
    const minimumSettleMs = reason !== 'wheel' ? 0 : this._renderProjection === 'iso'
      ? CAMERA_ISO_WHEEL_SETTLE_MS : CAMERA_WHEEL_MS;
    const spatialFit = !!this._navigation3d && !this._kiosk && !this._screenCameraAutomatic
      && (reason === 'fit' || reason === 'home' || reason === 'double-tap');
    const motionMs = spatialFit ? SPATIAL_CAMERA_TRANSITION_MS : duration;
    this._cameraTransition.start(current, target, reason,
      this._reducedMotion ? 0 : motionMs, minimumSettleMs, spatialFit);
    return true;
  }
  private _cssColor(value: string | null | undefined, fallback: string): string {
    const text = String(value || '').trim();
    if (!text) return fallback;
    const probe = document.createElement('span');
    probe.style.cssText = `position:absolute;visibility:hidden;color:${text}`;
    this.renderRoot.append(probe);
    const resolved = getComputedStyle(probe).color || fallback;
    probe.remove();
    return resolved;
  }

  private _createModePresenter(): ModeTransitionPresentation {
    const card = this;
    return new ModeTransitionPresentation({
      owner: card,
      get mode() { return card._mode; },
      get stageEl() { return card._stageEl; },
      get containerOwnedHeight() { return card._containerOwnedHeight; },
      get decorTool() { return card._decorTool; },
      get hdrH() { return card._hdrH; },
      set hdrH(value) { card._hdrH = value; },
      get zoom() { return card._zoom; },
      set zoom(value) { card._zoom = value; },
      get cfgPass() { return card._cfgPass; },
      get modeEditorInk() { return card._modeEditorInk; },
      get modeTransition() { return card._modeTransition; },
      get modeTransitionBusy() { return card._modeTransitionBusy; },
      get modeTransitionVisual() { return card._modeTransitionVisual; },
      set modeTransitionVisual(value) { card._modeTransitionVisual = value; },
      get viewFrame() { return card._viewFrame; },
      get modeTransitionPreparing() { return card._modeTransitionPreparing; },
      set modeTransitionPreparing(value) { card._modeTransitionPreparing = value; },
      get isoProjectionSnapshot() { return card._isoProjectionSnapshot; },
      set isoProjectionSnapshot(value) { card._isoProjectionSnapshot = value; },
      get lastValidStageSize() { return card._lastValidStageSize; },
      set lastValidStageSize(value) { card._lastValidStageSize = value; },
      get liveRt() { return card._liveRt; },
      get modeProjectionCrossing() { return card._modeProjectionCrossing; },
      set modeProjectionCrossing(value) { card._modeProjectionCrossing = value; },
      get modeProjectionSource() { return card._modeProjectionSource; },
      set modeProjectionSource(value) { card._modeProjectionSource = value; },
      get modeSceneFinishPending() { return card._modeSceneFinishPending; },
      set modeSceneFinishPending(value) { card._modeSceneFinishPending = value; },
      get modeTransitionRequest() { return card._modeTransitionRequest; },
      get summary() { return card._summary; },
      get view() { return card._view; },
      set view(value) { card._view = value; },
      get compactSpaces() { return card._compactSpaces; },
      set compactSpaces(value) { card._compactSpaces = value; },
      get editorRuntime() { return card._editorRuntime; },
      get overlayEditor() { return card._editorSessions.opening || !!card._editorSessions.session; },
      get modeTransitionForceAtomic() { return card._modeTransitionForceAtomic; },
      set modeTransitionForceAtomic(value) { card._modeTransitionForceAtomic = value; },
      get modeTransitionTargetZoom() { return card._modeTransitionTargetZoom; },
      set modeTransitionTargetZoom(value) { card._modeTransitionTargetZoom = value; },
      get panelHeaderChoice() { return card._panelHeaderChoice; },
      set panelHeaderChoice(value) { card._panelHeaderChoice = value; },
      get reducedMotion() { return card._reducedMotion; },
      get renderProjection() { return card._renderProjection; },
      projectionPaintReady: () => !card._isoFirstFrame.pending(card._desiredProjection, !!card._isoSceneRuntime)
        && (card._renderProjection !== 'iso' || card._floorModelsReady() && card._spatial.hasCurrentPaint()),
      projectionFitViewport: (width, height, viewSwitch) => {
        if (viewSwitch && card._hasIndependentViewCamera()) {
          const projection = card._desiredProjection;
          if (projection === 'iso' && !card._renderIsoScene) {
            card._requestProjectionFit(projection);
          } else if (width > 0 && height > 0) {
            const camera = card._projectionOpeningCamera(projection, [width, height]);
            if (camera) {
              card._modeProjectionFitted = false;
              card._modeFit = null;
              return { ...physicalViewCamera(camera.viewBox, camera.zoom, { ...card._projectionViewFrame(), size: [width, height] }),
                viewBox: camera.viewBox };
            }
            card._modeProjectionFitted = true;
          }
        }
        if (!card._modeProjectionFitted) return null;
        // Without a fade nothing has waited for the 3D scene. Its fit is then
        // owed to the first frame that has one.
        if (!card._modeProjectionCrossing && card._desiredProjection === 'iso'
          && (card._effectiveProjection() !== 'iso' || !card._renderIsoScene)) return null;
        const chosen = card._takeSessionReturn();
        if (chosen) {
          card._modeProjectionFitted = false;
          card._modeFit = null;
          return chosen;
        }
        const viewport = card._fittedViewport(width, height);
        // An edit may have retired the previous floor before the worker has
        // prepared its replacement. Animate from the painted camera and
        // leave this fit owed to the first complete frame, not the shell.
        if (!viewport) return null;
        card._modeProjectionFitted = false;
        card._modeFit = { space: card._space, projection: card._effectiveProjection(), viewport };
        return viewport;
      },
      interruptProjectionFit: () => card._interruptProjectionFit(),
      wholePlanViewport: (width, height) => card._wholePlanViewport(width, height),
      get rotation() { return card._rotation; },
      get spaceSelectLoad() { return card._spaceSelectLoad; },
      get modeSceneRevision() { return card._modeSceneRevision; },
      get renderRoot() { return card.renderRoot; },
      get isConnected() { return card.isConnected; },
      get updateComplete() { return card.updateComplete; },
      baseVb: () => card._baseVb(),
      cameraView: (base) => card._cameraView(base),
      physicalCamera: (camera, width, height) => card._physicalCamera(camera, width, height),
      frameCamera: () => card._frameCamera(),
      projectionViewFrame: () => card._projectionViewFrame(),
      spaceModel: () => card._spaceModel(),
      spaceDisplayForRender: () => card._spaceDisplayForRender(),
      stageBg: (display) => card._stageBg(display),
      cssColor: (value, fallback) => card._cssColor(value, fallback),
      viewOr: (base) => card._viewOr(base),
      planControlsVisual: (visual) => card._modePlanControlsVisual(visual),
      requestModeSceneUpdate: () => card._requestModeSceneUpdate(),
      saveZoom: () => card._saveModeViewport(),
      warmPatch: (patch) => card._warmPatch(patch),
      requestUpdate: () => card.requestUpdate(),
      cancelModeTransition: (commitTarget) => card._cancelModeTransition(commitTarget),
      settlePanelHeader: (preparing) => card._settlePanelHeader(preparing),
    });
  }

  private _currentModeVisual(mode?: HouseplanMode): ModeVisualState | null {
    return this._modePresenter.current(mode);
  }

  public _captureModePresentationSource(_targetMode?: HouseplanMode): void {
    this._modePresenter.captureSource();
  }

  private _physicalCamera(camera: ModeVisualState['viewport'], width: number, height: number): CameraState {
    return canonicalPhysicalCamera(camera, {...this._projectionViewFrame(),
      size: [width, height]});
  }

  /** The whole plan is on the screen and nobody has moved or scaled it. Asked
   * of the frame that presented the camera: the projection may have changed. */
  private _cameraFitted(): boolean {
    const size = this._lastValidStageSize;
    if (!this._view || !size) return false;
    if (this._usesScreenCamera) return !!this._screenReference && !this._screenReferencePending
      && onScreenReference(this._cameraState(), this._screenReference);
    const fit = fitView(this._viewFrame?.base ?? this._baseVb(), size[0] / size[1]), pixel = fit.w / size[0];
    return Math.abs(this._zoom - 1) < 0.001
      && (['x', 'y', 'w', 'h'] as const).every(key => Math.abs(this._view![key] - fit[key]) <= pixel);
  }

  /** A mode change asks before it touches the camera: is this a whole plan that
   * nobody has moved? Another toolbar, the open Properties or a grown frame
   * change the fit, but not the camera an earlier change has fitted (#2008). */
  private _modeCameraFitted(visual: ModeVisualState): boolean {
    if (this._modeProjectionFitted || this._cameraFitted()) return true;
    return this._onModeFit(visual.viewport);
  }
  private _onModeFit(now: PlanCameraBookmark['viewport'] | null, projection = this._effectiveProjection()): boolean {
    const fit = this._modeFit;
    return !!fit && !!now && fit.space === this._space && fit.projection === projection
      && samePlanCamera(now, fit.viewport);
  }

  /** The fit for a new size of the stage, if the plan was whole on the old one. */
  private _wholePlanViewport(width: number, height: number): ModeVisualState['viewport'] | null {
    const whole = this._mode === 'view' ? this._cameraFitted()
      : !!this._modeFit && (this._cameraFitted() || this._onModeFit(this._physicalViewport()));
    const viewport = whole ? this._fittedViewport(width, height) : null;
    if (viewport && this._modeFit) this._modeFit = { ...this._modeFit, viewport };
    return viewport;
  }

  private _physicalViewport(): PlanCameraBookmark['viewport'] | null {
    const size = this._lastValidStageSize;
    return this._view && size ? physicalViewCamera(this._view, this._zoom,
      { ...(this._viewFrame ?? this._projectionViewFrame(this._viewPlane)), size }) : null;
  }

  private _heldCamera: PlanCameraBookmark['viewport'] | null = null;
  public _sessionReturn: PlanCameraBookmark | null = null;
  public _bookmarkCamera(): PlanCameraBookmark | null {
    // A session opened again before its return was drawn started from the same camera.
    if (this._sessionReturn?.space === this._space) return this._sessionReturn;
    const visual = this._currentModeVisual(this._mode);
    return visual && { space: this._space, whole: this._modeCameraFitted(visual), viewport: visual.viewport };
  }

  /** The chosen camera a session gives back to 2D. A whole plan takes the fit instead. */
  private _takeSessionReturn(): ModeVisualState['viewport'] | null {
    const back = this._sessionReturn;
    this._sessionReturn = null;
    return back && !back.whole && back.space === this._space
      ? { ...back.viewport, viewBox: this._cameraView(this._baseVb()) } : null;
  }

  /** The fit of the projection drawn now, as a physical camera (#1956). */
  private _fittedViewport(width: number, height: number): ModeVisualState['viewport'] | null {
    if (!(width > 0) || !(height > 0) || !this._ensureFloorPreparation()) return null;
    const vb = this._baseVb(), size: [number, number] = [width, height];
    const camera = this._usesScreenCamera
      ? screenCameraTarget(vb, this._displayBase(vb), this._sceneRotation, size, screenFreeArea(...size,
        this._centerSummary ? this._fitPanel(size) : null), 1, this._sceneDepthScale)?.camera
      : { zoom: 1, viewBox: fitView(vb, width / height) };
    return camera ? { ...physicalViewCamera(camera.viewBox, camera.zoom, {...this._projectionViewFrame(), size}),
      viewBox: { ...camera.viewBox } } : null;
  }

  /** Coming back from an editor, the summary is still sliding in and has no box
   * to trust. Fit beside the one it had, at the same distance from its edge;
   * the settled View measures it again. */
  private _fitPanel([width, height]: readonly [number, number]): Parameters<typeof screenFreeArea>[2] {
    const reference = this._screenReferencePending && this._screenReference, panel = this._screenPanel;
    if (!reference) return this._summary?.screenGeometry(false)?.panel ?? null;
    return panel && { ...panel, rect: { ...panel.rect,
      x: panel.rect.x + width - reference.size[0], y: panel.rect.y + height - reference.size[1] } };
  }

  /** Scene dimensions measured by the mode presenter or viewport owner. */
  private get _renderStageSize() { return this._modeSceneSize ?? this._lastValidStageSize; }

  /** Physical scale is already accepted by the camera owner during mode motion. */
  private _renderPixelsPerUnit(view: { w: number }): number {
    const visual = this._modeTransitionVisual;
    const width = this._renderStageSize?.[0];
    const scale = visual && this._modeTransitionBusy
      ? visual.viewport.pixelsPerUnit
      : width && view.w ? width / view.w : 1;
    return Math.round(scale * 1e6) / 1e6;
  }

  private get _modeSceneClip() { return this._modePresenter.clip; }
  private _modeSceneRevision = 0;
  private _modeSceneRefreshRequested = false;
  private _modeScenePhaseRequest = false;
  private _requestModeSceneUpdate(): void {
    this._modeScenePhaseRequest = true;
    try { this.requestUpdate(); } finally { this._modeScenePhaseRequest = false; }
  }
  private readonly _modeSceneBuilds: Record<string, number> = {};

  private _modeGlowInputs: readonly unknown[] | null = null;
  private _modeSceneFinishPending = false;

  private get _modePresentation() { return this._modePresenter.styles; }
  private _flatMarkerGeometryPending: {
    devices: readonly DevItem[]; view: ModeViewBox; draft?: PropertiesPlanPreview['device'];
  } | null = null;
  private readonly _flatMarkerPositions = new WeakMap<HTMLElement, {
    left: string; top: string; actualLeft: string; actualTop: string;
  }>();
  private _syncFlatMarkerGeometry(): void {
    const pending = this._flatMarkerGeometryPending;
    this._flatMarkerGeometryPending = null;
    if (!pending || this._renderProjection !== 'flat') return;
    const layer = this.renderRoot.querySelector('.devlayer');
    if (!layer) return;
    const nodes = new Map([...layer.querySelectorAll<HTMLElement>(':scope > [data-hp="device"]')]
      .map(node => [node.dataset.id, node]));
    const view = pending.view;
    for (const device of pending.devices) {
      const node = nodes.get(device.id);
      if (!node) continue;
      const point = this._markerPaintPosition(device, pending.draft);
      const [x, y] = this._framePercent([point.x, point.y], view);
      const left = x + '%', top = y + '%', prior = this._flatMarkerPositions.get(node);
      if (prior?.left !== left || prior.actualLeft !== node.style.left) node.style.left = left;
      if (prior?.top !== top || prior.actualTop !== node.style.top) node.style.top = top;
      this._flatMarkerPositions.set(node, { left, top, actualLeft: node.style.left, actualTop: node.style.top });
    }
  }
  private _modeMarkerInputState: readonly unknown[] | null = null;
  /** Devices are objects in View and in an editor that owns them; elsewhere they are landmarks. */
  private get _markersInteractive(): boolean { return this._mode === 'view' || modeEditorOwnsMarkers(this._mode); }

  private _syncModeMarkerInput(): void {
    if (this._modeTransitionBusy) return; // The stage owns effective inertness until the final commit.
    const markerInteractive = this._markersInteractive;
    const inputs = [markerInteractive, this._modeSceneRevision,
      this.renderRoot.querySelector('.devlayer')];
    if (this._modeMarkerInputState?.every((value,index)=>value===inputs[index])) return;
    this._modeMarkerInputState = inputs;
    // Interactivity belongs to the mode, independently of memoized marker ink.
    // The stage remains inert throughout the visual transition.
    for (const marker of this._modePresenter.nodes('.devlayer .dev:not(.iso-tile-shadow):not(.led-badge)')) {
      if ((marker as HTMLElement).inert !== !markerInteractive) (marker as HTMLElement).inert = !markerInteractive;
      if (markerInteractive) {
        if (marker.getAttribute('role') !== 'button') marker.setAttribute('role', 'button');
        if (marker.getAttribute('tabindex') !== '0') marker.setAttribute('tabindex', '0');
      } else {
        marker.removeAttribute('role'); marker.removeAttribute('tabindex');
      }
    }
  }
  private _modeRoomHookState: readonly unknown[] | null = null;
  private _syncModeRoomHooks(): void {
    const inputs = [this._mode, this._modeSceneRevision,
      this.renderRoot.querySelector('[data-hp-mode-layer="rooms"]'),
      this.renderRoot.querySelector('[data-hp-mode-layer="room-ink"]')];
    if (this._modeRoomHookState?.every((value, index) => value === inputs[index])) return;
    this._modeRoomHookState = inputs;
    for (const id of ['rooms', 'room-ink']) {
      const layer = this.renderRoot.querySelector('[data-hp-mode-layer="' + id + '"]');
      if (!layer) continue;
      const active = (this._mode === 'plan') === (id === 'room-ink');
      const transfer = (node: Element, canonical: string, passive: string): void => {
        node.classList.toggle(canonical, active);
        node.classList.toggle(passive, !active);
        const roomId = node.getAttribute('data-mode-room-id');
        if (active && roomId) node.setAttribute('data-id', roomId);
        else node.removeAttribute('data-id');
      };
      for (const node of layer.querySelectorAll<SVGElement>('.room,.hp-mode-room')) {
        transfer(node, 'room', 'hp-mode-room');
        if (active) {
          node.setAttribute('data-hp', 'room');
          const area = node.getAttribute('data-mode-room-area');
          if (area) node.setAttribute('data-area', area); else node.removeAttribute('data-area');
          if (node.hasAttribute('data-mode-room-paint')) node.style.setProperty('pointer-events', 'none');
          else node.style.removeProperty('pointer-events');
        } else {
          node.removeAttribute('data-hp'); node.removeAttribute('data-area');
          node.style.setProperty('pointer-events', 'none', 'important');
        }
      }
      for (const node of layer.querySelectorAll('.room-hit,.hp-mode-room-hit')) {
        transfer(node, 'room-hit', 'hp-mode-room-hit');
        node.toggleAttribute('data-hp-room-hit', active);
        node.setAttribute('pointer-events', active ? 'fill' : 'none');
      }
      for (const node of layer.querySelectorAll('.room-outline,.hp-mode-room-outline')) {
        node.classList.toggle('room-outline', active);
        node.classList.toggle('hp-mode-room-outline', !active);
      }
    }
  }
  // Keep the existing browser smoke and frame-timing instrumentation hooks.
  private get _headerMotion() { return this._modePresenter.headerMotion; }
  private _modePlanOwns(prep: NonNullable<HouseplanCard['_modePlanControls']>): boolean {
    return this._modePlanControls === prep && this._modeTransitionRequest === prep.request && this._space === prep.floor
      && this._cfgRev === prep.revision && this._cfgEpoch === prep.epoch && this._mode === 'plan'
      && this._canEdit && !this._kiosk && this.isConnected;
  }
  private _modePlanControlsVisual(visual: ModeVisualState): ModeVisualState {
    const prep = this._modePlanControls;
    if (!prep) return visual;
    const start = this._modePlanOwns(prep) ? prep.attachedWeight : null, weight = visual.planWeight ?? 0;
    const completeEndpoint = weight === 1 && this._modePlanOwns(prep)
      && prep.ink.mounted.size === modePlanControlSlices.length;
    return { ...visual, planControlsWeight: completeEndpoint ? 1 : start === null ? 0
      : Math.max(0, Math.min(1, (weight - start) / Math.max(Number.EPSILON, 1 - start))) };
  }
  private _publishModePlanControl(prep: NonNullable<HouseplanCard['_modePlanControls']>, slice: ModePlanControlSlice): boolean {
    if (prep.ink.mounted.has(slice)) return true;
    const publish = prep.ink.mount.get(slice);
    if (!publish || !this._cfgPass.run(publish)) return false;
    prep.ink.mounted.add(slice);
    return true;
  }
  private _modePlanFinalFrameReady(state: ModeTransitionState): boolean {
    const prep = this._modePlanControls;
    if (!prep || state.targetMode !== 'plan') return true;
    if (!this._modePlanOwns(prep)) return false;
    // At the deadline the canonical synchronous build is the fallback.
    // Finish it before painting the endpoint, not after its visible hold.
    // If a child part was retired, the controller commits the ordinary
    // Lit layout atomically instead of presenting a partial Plan.
    return modePlanControlSlices.every(slice => this._publishModePlanControl(prep, slice));
  }
  private _applyModeTransitionFrame(state: ModeTransitionState): void {
    this._modePresenter.apply(state);
    const prep = this._modePlanControls;
    if (!prep || !this._modePlanOwns(prep) || state.targetMode !== 'plan' || state.phase !== 'running'
      || (state.progress ?? 0) <= 0) return;
    const frame = ++prep.frames;
    const owns = () => this._modePlanOwns(prep) && this._modeTransition.state === state
      && state.phase === 'running' && performance.now() <= state.startedAt + state.duration - 60;
    if (prep.ready && prep.attachedWeight === null && owns()) {
      const slice = modePlanControlSlices.find(key => !prep.ink.mounted.has(key));
      if (slice && this._publishModePlanControl(prep, slice)) {
        if (prep.ink.mounted.size === modePlanControlSlices.length) prep.attachedWeight = state.presented.planWeight ?? 0;
      }
      return;
    }
    if (frame < 2 || prep.started || !owns()) return;
    const runtime = this._editorRuntime, floor = this._floorPreparation;
    if (!runtime || !floor?.canStartWallNodeTopology) return;
    // Wait for an idle slot without serializing the floor on each retry.
    // A real navigation or light request keeps its scheduler priority.
    prep.started = true;
    void runtime.prepareModeWallNodes((version, raw) => floor.wallNodeTopology(version, raw, owns), owns)
      .then(ready => { if (ready && owns()) prep.ready = true; },
        () => { /* ordinary Plan commit remains the authoritative fallback */ });
  }
  private _clearModePresentation(): void { this._modePresenter.clear(); }

  private _cancelModeTransition(commitTarget = true): void {
    this._cancelCameraTransition(false);
    const presented = this._modeTransition.presented || this._modeTransitionVisual;
    const retained = presented ? this._physicalCamera(presented.viewport, presented.stageWidth, presented.stageHeight) : null;
    const hadControllerState = !!this._modeTransition.state;
    this._modeTransitionRequest++;
    this._modePlanControls = null;
    this._modeTransitionPreparing = false;
    this._modeTransitionForceAtomic = false;
    this._interruptProjectionFit();
    this._modeProjectionSource = null; this._modeProjectionCrossing = false; this._modePresenter.projectionOpacity = 1; this._isoProjectionSnapshot = null;
    this._modeTransition.cancel(commitTarget);
    this._modePresenter.rasterSize = null;
    this._modePresenter.clip = null;
    this._modePresenter.headerMotion.cancel();
    this._clearModePresentation();
    if (!commitTarget && retained && presented) {
      this._view = retained.viewBox; this._zoom = retained.zoom;
      // A rapid retarget can render the same Lit style string again. Keep
      // these real dimensions until that render: clearing them under the
      // transition's inset:auto rule would expose a zero-width scene frame.
      const scene = this.renderRoot.querySelector<HTMLElement>('.zoomwrap');
      if (scene) { scene.style.width = `${presented.stageWidth}px`; scene.style.height = `${presented.stageHeight}px`; }
      if (this._stageEl) this._stageEl.style.width = `${presented.stageWidth}px`;
    }
    if (commitTarget && !hadControllerState && presented && this._mode === 'view')
      this._commitViewModeAtomic(presented, this._zoom);
    // A preparing transition has no controller state to settle. Its measured
    // callback is invalidated above, so always discard the retained frame;
    // otherwise a space switch/recovery during measurement can leave inline
    // height/background/camera coordinates attached indefinitely.
    if (!commitTarget || !hadControllerState) this._modeTransitionVisual = null;
  }

  /** Adopt a mode from configuration/recovery without leaving a measured
   * transition alive. User navigation continues to go through `_setMode()`. */
  private _adoptMode(mode: HouseplanMode): void {
    if (mode !== this._mode) {
      this._stairsView.clearArrival();
      this._clearRoomFocus(true);
      this._resetDeviceHitState();
    }
    this._cancelModeTransition(false);
    this._mode = mode; this._isoProjectionSnapshot = null;
    if (mode !== 'view') this._editorChromeMode = mode;
  }

  /** Route departure cannot wait for a decorative frame that will never be
   * shown. Publish the pending View camera directly before warm persistence. */
  private _commitViewModeAtomic(
    from: ModeVisualState | null,
    targetZoom: number,
  ): void {
    this._modeTransitionPreparing = false;
    this._modeTransitionVisual = null;
    this._modeTransitionForceAtomic = false;
    this._interruptProjectionFit();
    this._zoom = targetZoom;
    if (from) {
      const card = this.renderRoot.querySelector<HTMLElement>('ha-card');
      const properties = this.renderRoot.querySelector<HTMLElement>('.hp-properties');
      const targetStageWidth = card?.clientWidth
        ? card.clientWidth - ((this._editorSessions.opening || this._editorSessions.session ? this._editorSessions.wide : this._editorRuntime?.properties.wide) ? properties?.offsetWidth || 0 : 0)
        : this._stageEl?.clientWidth || from.stageWidth;
      const headerHeight = this._editorRuntime?._modeHeaderHeight('view') ?? from.headerHeight;
      const targetStageHeight = modeStageHeight(from, headerHeight);
      this._hdrH = Math.round(from.headerBudget + from.stageHeight - targetStageHeight);
      const camera = this._physicalCamera(from.viewport, targetStageWidth, targetStageHeight);
      this._view = camera.viewBox; this._zoom = camera.zoom;
      this._lastValidStageSize = [targetStageWidth, targetStageHeight];
      this._frameCamera();
    } else {
      this._view = null;
    }
    this._saveModeViewport();
    this.requestUpdate();
  }

  private _prepareModeTransition(request: number, from: ModeVisualState, targetMode: HouseplanMode): void {
    if (targetMode === 'plan' && from.presentedMode === 'view' && this._slideTimer !== undefined) {
      // The requested editor now owns the stage motion. Retire the floor
      // slide in the same preparing commit, not in an unrelated Lit update
      // from its late cleanup timer halfway through the editor transition.
      clearTimeout(this._slideTimer);
      this._slideTimer = undefined;
      this._slide = '';
    }
    if (targetMode === 'plan' && from.presentedMode === 'view' && this._modePlanColdFloor === this._space
      && !(from.planControlsWeight && from.planControlsWeight > 0)
      && this._floorPreparation && !this._modeProjectionCrossing && !this._reducedMotion && !this.ownerDocument.hidden) {
      this._modePlanControls = { request, floor: this._space, revision: this._cfgRev, epoch: this._cfgEpoch,
        frames: 0, started: false, ready: false, ink: { mount: new Map(), mounted: new Set() }, attachedWeight: null };
    }
    this._modePresenter.prepare(request, from, targetMode);
  }

  /** An own `floor` property is deliberate, including invalid/null YAML. */
  private get _hasFixedFloor(): boolean {
    return this._fixedFloorState().kind !== 'absent';
  }

  /**
   * Resolve fixed-floor authority against one model snapshot. Cache may safely
   * prove an exact stable id, but it may not reject a missing id or resolve a
   * positional index until the integration has answered authoritatively.
   */
  private _fixedFloorState(models = this._model, authoritative = this._loadOk): FixedFloorState {
    const route = this._screenRoute, ownFloor = !!this._config && Object.prototype.hasOwnProperty.call(this._config, 'floor');
    if (route?.enabled && route.position === null && (this.panelHost || !ownFloor)) {
      const screen = this._externalScreen;
      if (route.profile && !authoritative) return { kind: 'pending', value: route.profile };
      if (screen.space && models.some(model => model.id === screen.space)) return { kind: 'valid', id: screen.space, source: 'id' };
    }
    return resolvePresentationFloor(this.panelHost ? this._routeKiosk : null,
      models.map((space) => space.id), authoritative,
      ownFloor, this._config?.floor);
  }

  /** One boundary for every mutation of the active space. */
  private _canCommitSpace(id: string, authority = false): boolean {
    if (authority || !this._hasFixedFloor) return true;
    const fixed = this._fixedFloorState();
    return fixed.kind === 'valid' && fixed.id === id;
  }

  private _commitSpace(id: string, authority = false): boolean {
    if (!this._canCommitSpace(id, authority)) return false;
    const changedSpace = id !== this._space;
    if (changedSpace) {
      if (!authority) this._retirePendingWarmObjectAddress(id);
      // Do not let a late read/write survive a same-turn A → B → A even
      // when Lit coalesces the intermediate space out of the paint.
      this._retireStartupFloor();
      this._cardViewportCarouselSpace = undefined;
      this._floorPendingMode = null;
      this._sessionReturn = null;
      this._floorRestoreZoom = null;
      ++this._zoomRestoreSequence;
      if (!authority) { this._warmViewportPending = null; this._warmCameraAdopted = false; this._warmVp = null; }
      this._stairsView.clearArrival();
      this._modeEditorInk.clear();
      this._editorSceneRetained = this._planSceneRetained = false;
      this._modePlanColdFloor = this._editorRuntime && this._canEdit && !this._kiosk ? id : null;
      this._modeProjectionScene = null;
      ++this._viewDeviceMenuRequest;
      if (!authority) { this._read.invalidate(); this._loading = false;
        if (this._continuity.state !== 'steady') this._beginContinuityCandidate('space', true); }
      // Startup can show a default floor while the trusted warm viewport is
      // waiting for its own floor. Keep the dialog until that restore settles.
      const warmFloor = this._warmVp?.space;
      const restoringLinkedFloor = authority && warmFloor
        && (id === warmFloor || this._warmViewportPending === 'adopt')
        && this._matchesWarmObjectAddress(location.hash, warmFloor);
      if (!restoringLinkedFloor) this._cancelPendingWarmMode();
      this._viewHold.cancel();
      this._cancelDeviceDrag();
      this._clearRoomFocus(true);
      this._resetDeviceHitState();
      this._cancelDangerConfirm();
      this._closeInfoCard(); this._openingInfo = null; this._openingInfoSpace = null;
      this._tapConfirm = null;
      this._cancelCameraTransition(false);
      this._clearTransientHover(true);
      this._cancelDevicePressFeedback();
      this._editorRuntime?._clearFurniturePreview();
    }
    this._space = id; this._isoProjectionSnapshot = null;
    if (changedSpace && this._objectAcceptedHash) this._clearPlanObjectAddress();
    else if (changedSpace && this._objectFloorHash) this._writeObjectHash(planObjectHash(location.hash, id));
    return true;
  }

  /** Change the space with the usual sideways transition. */
  private _slideTo(id: string, dir: 'left' | 'right', carousel = false): boolean {
    this._editorRuntime?.invalidateEditorNavigation();
    if (id === this._space) return true;
    if (!this._canCommitSpace(id)) return false;
    const resume = () => { if (this._slideTo(id, dir, carousel)) this._saveNav(); };
    if (this._editorRuntime && !this._editorRuntime._guardDraftNavigation(resume)) return false;
    if (this._wallFaceBatch) this._roomDialogCancel();
    if (this._modeEditor?.finishDrawing?.(resume) === false) return false;
    this._cancelModeTransition(true);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const stage = this.renderRoot.querySelector('.stage');
    const outgoing = stage?.matches('.mode-view:not([data-hp-floor-cache]):not([data-hp-startup-pending]):not([data-hp-floor-switch-waiting])')
      && this._floorSwitch?.phase !== 'waiting' ? stage.querySelector<HTMLElement>('.zoomwrap') : null;
    const fadedOpacity = outgoing && this._floorSwitch && !reduce ? Number(getComputedStyle(outgoing).opacity) : 1;
    this._cancelFloorSwitch();
    this._commitSpace(id);
    this._navApplied = true;
    this._path = [];
    this._clearPlanSnapHover();
    this._clearOpeningPlacement(true);
    this._tool = 'draw';
    this._activeWallChainId = null;
    this._activeWallChainPartitionIds = [];
    this._wallChainSegmentCms = [];
    this._closingWallCm = null;
    this._selId = null;
    this._physicalSel = null;
    this._editorSecondary?.closeForNavigation();
    this._physicalDialog = null;
    this._editorRuntime?.physicalGesture.resetMove();
    // Restoring the camera also selects and starts preparation for this floor.
    this._restoreZoom(carousel);
    ensureModelViews(this, this._spaceDisplayForRender().hideDecor ? []
      : this._decorList.filter(item => item.kind === 'model3d'), this._space);
    if (this._mode === 'view' && (this._canRetainFloorCopy() || !this._floorHasPresentedFrame())) {
      this._slide = '';
      clearTimeout(this._slideTimer);
      this._slideTimer = undefined;
      this._startFloorSwitch(!reduce && fadedOpacity > .01 ? outgoing ?? null : null, fadedOpacity);
      return true;
    }
    if (reduce) return true;
    this._slide = dir;
    clearTimeout(this._slideTimer);
    this._slideTimer = window.setTimeout(() => {
      this._slideTimer = undefined;
      this._slide = '';
      this.requestUpdate();
    }, 190);
    this.requestUpdate();
    return true;
  }

  private _floorPaintKey(): string {
    return `${this._space}|${this._floorPreparation?.paintToken ?? ''}`;
  }

  private _plan3dStructureScope(): string | undefined {
    const { permissions } = this.planHost.environment;
    if (!permissions.read || this._desiredProjection !== 'iso' || this._routeDepartureHandled) return;
    // Transport authority and read rights fence visibility; write rights
    // change controls, not the geometry already copied to the canvas.
    return JSON.stringify([this._space, this._adoption.currentConfigFingerprint(), this._adoption.currentLayoutFingerprint()]);
  }

  private _plan3dFrameScope(): string | undefined {
    const structure = this._plan3dStructureScope();
    if (structure === undefined) return;
    const size = this._stageEl;
    const view = this._view;
    return JSON.stringify([
      structure, this._rotation, view?.x, view?.y, view?.w, view?.h,
      size?.clientWidth, size?.clientHeight, this.ownerDocument.defaultView?.devicePixelRatio,
      modelRevision(this), modelRevision(this._stockModelHost),
    ]);
  }

  private _syncPresentedFloorScope(): void {
    const { authorityKey, environment } = this.planHost;
    const connection = environment.connectionRevision || 0;
    if (this._presentedFloorAuthority === authorityKey && this._presentedFloorConnection === connection) return;
    this._presentedFloorAuthority = authorityKey;
    this._presentedFloorConnection = connection;
    this._presentedFloors.clear();
  }

  private _floorHasPresentedFrame(): boolean {
    if (this._floorPreparation?.pending || this._floorPreparation?.failed) return false;
    // Warm room/wall geometry does not keep decoded models resident. Returning
    // to that floor still owes a complete model frame before it can enter.
    if (!this._floorModelsReady()) return false;
    this._syncPresentedFloorScope();
    const key = this._floorPreparation?.preparedGeometryKey;
    return !key || this._presentedFloors.get(this._space) === key;
  }

  private _floorModelsReady(): boolean {
    return this._spaceDisplayForRender().hideDecor
      || modelViewsReady(this, this._decorList.filter(item => item.kind === 'model3d'), this._space);
  }

  private _canRetainFloorCopy(): boolean {
    return this._desiredProjection === 'iso' && this._plan3dHost?.keepsFullPixels === true
      && !this._plan3dHost.outputBlocked;
  }

  private _startFloorSwitch(node: HTMLElement | null, opacity: number): void {
    const retained3d = this._canRetainFloorCopy();
    const floor: FloorSwitchPresentation = { floor: this._space, authority: this.planHost.authorityKey,
      phase: 'waiting', retained3d };
    this._floorSwitch = floor;
    if (retained3d) {
      // The canvas still has the outgoing pixels. Hold them at full opacity
      // while the requested floor gets geometry, models and its first copy.
      const stage = this._stageEl;
      if (stage) stage.inert = true;
    } else if (node?.animate) {
      cancelHouseplanViewportPaint(this);
      const animation = node.animate([{ opacity }, { opacity: 0 }], { ...controlMotion.leave, fill: 'forwards' });
      floor.outgoing = { node, animation, wasInert: node.inert };
      floor.phase = 'leaving';
      node.inert = true;
      void animation.finished.then(() => this._finishLeavingFloor(floor), () => {});
    }
    this.requestUpdate();
  }

  private _finishLeavingFloor(floor: FloorSwitchPresentation): void {
    if (floor !== this._floorSwitch || floor.phase !== 'leaving') return;
    floor.phase = 'waiting';
    this.requestUpdate();
  }

  private _releaseLeavingFloor(floor: FloorSwitchPresentation): void {
    if (!floor.outgoing) return;
    const { node, animation, wasInert } = floor.outgoing;
    floor.outgoing = undefined;
    animation.cancel();
    node.inert = wasInert;
  }

  private _cancelFloorSwitch(): void {
    const floor = this._floorSwitch;
    if (!floor) return;
    this._floorSwitch = null;
    this._releaseLeavingFloor(floor);
    if (floor.statusFrame !== undefined) cancelAnimationFrame(floor.statusFrame);
  }

  private _floor3dIdle?: Floor3dIdle;
  private _floor3dIdleScope?: { host: NonNullable<HouseplanCard['_plan3dHost']>; authority: object };

  private _syncFloor3dPreparation(): void {
    const win = this.ownerDocument.defaultView, host = this._plan3dHost;
    const runtime = this._floorPreparation, iso = this._isoSceneRuntime, config = this._renderCfg;
    const env = this.planHost.environment;
    const allowed = () => this.isConnected && this._mode === 'view' && !this._kiosk && !this._hasFixedFloor
      && this._loadOk && this._renderProjection === 'iso' && this._desiredProjection === 'iso'
      && !this._spaceDialog && !this._editorSessions.session && !this._editorSessions.opening
      && this.planHost.environment.connected && this.planHost.environment.permissions.read;
    if (!win?.requestIdleCallback || !host || !runtime || !config || !iso || !allowed() || config.spaces.length < 2) {
      this._floor3dIdle?.cancel();
      return;
    }
    const floor = this._space, epoch = this._cfgEpoch, authority = this.planHost.authorityKey, connection = env.connectionRevision;
    const index = config.spaces.findIndex(raw => raw.id === floor);
    const target = config.spaces[index + 1] ?? config.spaces[index - 1];
    const space = this._spaceModelById(target?.id);
    if (index < 0 || !target || !space || !spaceDisplayOf(target, this._settings).showBorders) return;
    const key = JSON.stringify([epoch, connection, floor, target.id]);
    const current = () => allowed() && this._cfgEpoch === epoch && this._space === floor && this._renderCfg === config
      && this.planHost.authorityKey === authority && this.planHost.environment.connectionRevision === connection
      && host === this._plan3dHost && runtime === this._floorPreparation && !host.outputBlocked;
    if (this._floor3dIdleScope?.host !== host || this._floor3dIdleScope.authority !== authority) {
      this._floor3dIdle?.cancel();
      this._floor3dIdle = new Floor3dIdle(win);
      this._floor3dIdleScope = { host, authority };
    }
    this._floor3dIdle?.update(key, current,
      () => host.settledForPreparation && !this._floorSwitch && !this._modeTransitionBusy
        && !this._startupPending && !this._cameraGestureActive && !this._pointers.size && this._floorModelsReady(),
      () => !this.ownerDocument.hidden, async (gate, live) => {
        if (!host.canPrepareFloor(target.id)) return;
        annotateSpaceGraphOpeningRuns(target);
        let memo = this._floorPrepareMemo.get(target);
        if (!memo || memo.model !== target || memo.epoch !== epoch) {
          memo = { model: target, epoch, keys: floorCacheKeys(target, target) };
          this._floorPrepareMemo.set(target, memo);
        }
        const geometry = memo.keys.geometry + '|iso|' + memo.keys.iso;
        // The ordinary reader compares model and current records. The
        // destination's model is its own current record once selected.
        const input = { raw: target, projection: 'iso' as const,
          floorKey: target.id + '|' + physicalFloorFingerprint(target),
          cleanKey: target.id + '|' + cleanFloorFingerprint(target) };
        const frame = await runtime.warmGeometry(input, geometry, live);
        if (!frame?.iso) return;
        await gate();
        await this._prepareFloorWorld(host, runtime, iso, space, target, input, geometry, frame, gate, live);
      });
  }

  private async _prepareFloorWorld(host: NonNullable<HouseplanCard['_plan3dHost']>, runtime: FloorCacheRuntime,
    iso: NonNullable<HouseplanCard['_isoSceneRuntime']>, space: SpaceModel, raw: ServerConfig['spaces'][number],
    input: import('./floor-geometry-frame').FloorGeometryInput, geometry: string, frame: FloorGeometryFrame,
    gate: () => Promise<void>, current: () => boolean): Promise<void> {
    const saved = frame.iso!;
    const display = spaceDisplayOf(raw, this._settings);
    const lighting = lightingSpaceOf(raw.settings, this._settings), palette = fillColorsOf(this._settings, lighting);
    const openings = geometryOpenings(raw, space, RENDER_UNITS_PER_CM, NORM_W);
    const section = sceneWallSectionHeight(CANONICAL_VIEW_BASIS, raw);
    const authority = this.planHost.authorityKey, connection = this.planHost.environment.connectionRevision, epoch = this._cfgEpoch;
    const [x, y, w, h] = space.vb;
    const content = { x, y, w, h };
    const physical = saved.value.physical;
    const scene = iso.resolveIsoScene({
      cache: new Map([[saved.key, iso.restoreIsoCache(saved.value)]]),
      source: { key: saved.key, wallHeight: section, build: () => physical },
      liveFrame: content, rotation: 0,
    });
    const readOpening = (id: string) => this._renderOpeningEntityAvailable(id) ? this._renderPlanHass.states[id] : null;
    const transmission = (opening: RenderOpening) => openingTransmissionIntervals(opening, readOpening,
      opening.rlen / CANONICAL_VIEW_BASIS.sceneUnitsPerCm);
    const glowInput = resolveLightBarrierRevision({
      closedDoorPlacement: 'iso-volume', rawSpaceConfig: raw, space, openings,
      openingAmount: opening => this._openingAmt(opening), openingIntervals: transmission,
      geometryFingerprint: this._liveRt?.geometry(raw),
    });
    const overpass = floorLightOverpass(space, section);
    if (overpass) glowInput.fingerprint += '|3d-low:' + JSON.stringify([section, [...overpass.heights]]);
    const lightScene = await runtime.warmLight(input, geometry, glowInput, current, overpass);
    if (!lightScene) return;
    await gate();
    const decor = display.hideDecor ? [] : (raw.decor ?? []) as DecorShape[];
    const customShapes = decor.filter(shape => shape.kind === 'model3d');
    const custom = await prepareFloorModels(this, customShapes, gate, current);
    try {
      await gate();
      const sectionCm = isoWallSectionHeightCm(raw);
      const effectiveLamps = decor.some(shape => shape.kind === 'furniture' && shape.light);
      const lampModule = effectiveLamps ? await import('./light-model-runtime') : null;
      await gate();
      const lampInput = { space, decor, catalog: this._furnitureCatalog, decorHeight: this._decorH,
        unitsPerCm: this._lampUnit, sectionHeight: sectionCm };
      const lamps = lampModule?.plan3dLampScene({ ...lampInput, loaded: () => true }) ?? null;
      const stairs = physicalStairItems(raw, decorStyleFromSettings(raw, DEFAULT_DECOR_STYLE));
      const furniture: import('./plan-3d-world').Plan3dFurniture[] = [];
      const stock: StockFurnitureModel[] = [];
      const enabled = ISO_LAB_FURNITURE && !display.hideDecor;
      if (enabled) {
        this._projectFurniture3d(decor, decor, lamps, lamps?.fixtures ?? new Map(), furniture, stock, sectionCm);
      }
      this._projectSpiralModels(stairs, stock);
      const models = this._furnitureCatalog.pickModels(stock, custom.shapes, custom.assets);
      const catalog = await prepareFloorModels(this._stockModelHost, models, gate, current, this._furnitureCatalog.models());
      try {
        await gate();
        const stockIds = new Set(catalog.shapes.map(shape => shape.id));
        const latestLamps = lampModule?.plan3dLampScene({ ...lampInput, loaded: id => catalog.assets.has(id) });
        const { lights, ribbons, sky, aperturesEnabled } = await this._prepareFloorLights(
          iso, space, raw, openings, physical, display, lighting, palette, lightScene, latestLamps?.fixtures,
          lampModule?.plan3dFixtureLight, gate,
        );
        await gate();
        const fills = this._resolvedRoomFills(space, display, false, palette);
        const clean = new Map(frame.clean);
        const zero = resolveZeroWalls(raw, space, NORM_W, this._gridPitch * .02);
        const inner = new Map(frame.inner);
        const cutsKey = zero.contour.map(cut => cut.join(',')).join(';');
        const roomGeometry = (id: string) => {
          const prepared = frame.floorPaint.value.get(id)?.geometry;
          if (prepared) return prepared;
          const floor = clean.get(`${frame.cleanKey}|${id}`);
          return floor?.geom ?? (floor && [[floor.floor]]);
        };
        const rooms = projectPlan3dRooms(space, display, fills.byRoom, roomGeometry, this._finishImageSource);
        const wallBase = display.transparentWalls3d && (display.opacity > 0 || display.wallFill.a > 0)
          && (display.opacity < 1 || display.wallFill.a < 1) ? saved.wallBase.value : null;
        const windows = display.hideOpenings ? [] : ((raw.roof_windows ?? []) as import('./roof-window-geometry').RoofWindow[]).filter(window => {
          const room = space.rooms.find(room => window.room_id === room.id);
          return room && roofFits(window, inner.get(`${frame.floorKey}|${room.id}|${cutsKey}`) ?? roomPoly(room) ?? [], frame.bodies.all);
        });
        const pointShadowIds = this._externalScreen.reduced_shadows === true
          ? iso.reducedPointShadowIds(lights, space.rooms.flatMap(room => { const poly = roomPoly(room); return poly ? [poly] : []; }))
          : undefined;
        await host.prepareFloor({
          floorId: space.id, floorEpoch: epoch, floorAuthority: authority, floorConnection: connection, floorGeometry: geometry,
          preset: isoCameraFor(0), bounds: iso.isoWorldBounds(scene, content), content, sectionHeight: section,
          cameraHeight: scene.cameraHeight, lightScope: [authority, scene.key, space.id].join('|'), aperturesEnabled,
          world: {
            sky, physical, display, visualScale: 5 * CANONICAL_VIEW_BASIS.canonicalToScene,
            paper: this._isoFirstFrame.paperColor, contrastColors: this._planContrastColors,
            backdrop: space.bg ? { url: this._display(space.bg.href), x: space.bg.x, y: space.bg.y,
              w: space.bg.w, h: space.bg.h, angle: space.bg.angle ?? 0, opacity: space.bg.opacity ?? 1 } : undefined,
            wallBase: wallBase && { paths: wallBase.paths, bounds: content }, roofWindows: windows,
            panels: iso.resolveIsoOpeningPanels(iso.resolveIsoDecorationLayers(display), scene, openings, opening => this._openingAmt(opening),
              opening => resolveOpeningVisual(opening, readOpening, this._openingAmt(opening))),
            rooms, architectureFinish: architectureFinishScene(space, openings, this._finishImageSource),
            furniture: furniture.filter(item => !stockIds.has(item.record.id)),
            furnitureVolumeState: enabled && furniture.length ? FURNITURE_VOLUME_RUNTIME.state() : undefined,
            stairs: stairs.map(item => ({ ...item, catalog: !!item.volume.helix && stockIds.has('stair:' + item.id) })),
            decorWidth: NORM_W, decorHeight: this._decorH, modelShapes: [...custom.shapes, ...catalog.shapes],
            modelAssets: new Map([...custom.assets, ...catalog.assets]), ribbons, lights, pointShadowIds,
            lampStill: this._reducedMotion,
          },
        }, gate, current);
      } finally { catalog.release(); }
    } finally { custom.release(); }
  }

  private readonly _finishImageSource = (finish: import('./surface-finish').SurfaceFinish | undefined) => {
    const asset = finish?.image && this._decorAssets.get(finish.image.asset_id);
    const url = asset && this._display(asset.url);
    return asset && url ? { id: asset.asset_id, url, width: asset.width, height: asset.height } : undefined;
  };

  private async _prepareFloorLights(iso: NonNullable<HouseplanCard['_isoSceneRuntime']>, space: SpaceModel,
    raw: ServerConfig['spaces'][number], openings: RenderOpening[], physical: IsoRenderScene['physical'],
    display: SpaceDisplay, lighting: ReturnType<typeof lightingSpaceOf>, palette: FillColors, scene: LightBarrierScene,
    fixtures: ReadonlyMap<string, import('./light-model-runtime').Fixture> | undefined,
    fixtureLight: typeof import('./light-model-runtime').plan3dFixtureLight | undefined, gate: () => Promise<void>) {
    const hass = this._renderPlanHass, devices = this._renderDevices, virtualLights = this._virtualLights;
    const base = palette.glow_light, radius = Number(lighting.glow_radius_cm);
    const polygons = space.rooms.flatMap(room => { const poly = roomPoly(room); return poly ? [{ room, poly }] : []; });
    const enabled = polygons.filter(({ room }) => roomGlowOf(display.glow, room));
    const receivers = lightReceiverBounds(scene, polygons);
    const leds = ledStripsByMarker(space);
    const sources: PlanLightFieldSource[] = [];
    if (enabled.length) for (const candidate of resolveGlowCandidates({
      hass, devices, virtualLights, spaceId: space.id, defaultColor: base.c, paletteAlpha: base.a,
      defaultRadiusUnits: (Number.isFinite(radius) && radius > 0 ? radius : 300) * this._lampUnit,
      position: device => this._pos(device),
    })) {
      const { appearance, key, pos } = candidate;
      if (!appearance || leds.has(key.slice(space.id.length + 1)) || glowSourceInOpaqueBody(pos, scene)) continue;
      await gate();
      const clip = buildGlowClipGeometry({ spaceId: space.id, source: pos, scene, polygons,
        radius: lightSweepRadius(receivers, pos.x, pos.y) });
      sources.push({ key, radius: candidate.radius, color: appearance.c, intensity: appearance.intensity, receivers,
        points: [[pos.x, pos.y]], visible: clip?.lit ?? [], wallVisible: clip?.transport ?? [],
        lowWalls: scene.lowWalls, entering: false, leaving: false });
    }
    let ribbons: ReturnType<typeof import('./led-strip-runtime').plan3dLedRibbons> | undefined;
    if (space.led_strips?.length) {
      await gate();
      const led = await import('./led-strip-runtime');
      await led.prepareLedField(space.id);
      await gate();
      const port: import('./led-strip-runtime').LedProjectionHost = {
        _renderDevices: devices, _renderPlanHass: hass, _virtualLights: virtualLights, _fillColors: palette,
        _mode: 'view', _showAll: false, _curSpaceCfg: raw, _config: this._config,
        _lightBarriers: () => scene, _pointInRoom: (point, room) => this._pointInRoom(point, room), requestUpdate() {},
      };
      try {
        led.renderLedFieldFor(port, space, display.glow, source => sources.push(source));
        ribbons = led.plan3dLedRibbons(port, space, display.glow);
      } finally { led.releaseLed(port); }
    }
    await gate();
    const section = physical.wallHeight ?? sceneWallSectionHeight(CANONICAL_VIEW_BASIS, raw);
    const lights = projectPlan3dLights(space, display, devices, section, sources, id => {
      const fixture = fixtures?.get(id);
      return fixture && fixtureLight?.(fixture);
    }, iso.lampEmissionHeight);
    const sky = iso.planSky(hass, hass?.config, this._settings?.summary_panel?.weather, new Date(),
      lighting.time_lighting_3d !== false, lighting.constant_light_3d as import('./plan-3d-sky').ConstantLight3d | undefined, this._previousEnvironment?.states);
    const north = northDegOf({}, lighting), sun = sky.source;
    const aperturesEnabled = sunRaysOn({}, lighting) && north !== null;
    if (sun && north !== null && aperturesEnabled && raysVisible(sun.elevation)) {
      const windows = solarWindowOpenings(openings, opening => openingTransmissionIntervals(opening,
        id => this._renderOpeningEntityAvailable(id) ? hass.states[id] : null, opening.rlen / this._lampUnit));
      const zeroWalls = resolveZeroWalls(raw, space, NORM_W, this._gridPitch * .02);
      const beams = iso.computeIsoSunLights({
        rooms: this._sunRooms(space), windows, azimuth: sun.azimuth, elevation: sun.elevation, northDeg: north,
        wallHeight: section, zeroWalls,
        sillHeightByOpening: Object.fromEntries(physical.openings.map(o => [o.id, o.windowProfile?.glassBottom ?? 0])),
        aperturesByOpening: Object.fromEntries(physical.openings.filter(o => o.sections).map(o => [o.id, iso.isoOpeningSectionApertures(o)])),
        topHeightByOpening: Object.fromEntries(physical.openings.map(o => [o.id, o.hiddenByCut ? 0 : o.apertureTop])),
        wallDepthByOpening: Object.fromEntries(physical.openings.map(o => [o.id, o.face.depth])),
      });
      lights.push(...projectPlan3dSun(sun, beams, false));
    }
    return { lights, ribbons, sky: sky.ambient, aperturesEnabled };
  }

  private _syncFloorSwitch(): void {
    this._syncFloor3dPreparation();
    const floor = this._floorSwitch;
    if (floor?.phase === 'leaving' || (floor && this._floorHolding)) return;
    if (floor) this._releaseLeavingFloor(floor);
    this._syncPresentedFloorScope();
    const key = this._floorPreparation?.preparedGeometryKey;
    if (!floor && (!key || this._presentedFloors.get(this._space) === key)) return;

    // A reused 3D canvas can still contain the outgoing floor. Only a paint
    // reported for the current geometry selection can reveal the new scene.
    const ready = this._mode === 'view' && this._loadOk && !this._booting && !this._bootFading
      && this._floorCompleteSpace === this._space && this._floorCompleteAuthority === this.planHost.authorityKey
      && !this._floorPassive && !this._floorPreparation?.pending && !this._floorPreparation?.failed
      && !this._startupPending && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)
      && (!this._usesScreenCamera || !this._screenReferencePending)
      && this._continuity.state === 'steady' && this._continuityStageValid()
      && this._floorModelsReady()
      && (this._renderProjection !== 'iso' || this._plan3dPaintedFloor === this._floorPaintKey()
        && this._spatial.hasCurrentPaint());
    if (ready) {
      if (key) this._presentedFloors.set(this._space, key);
      if (floor?.phase !== 'waiting') return;
      if (floor.statusFrame !== undefined) cancelAnimationFrame(floor.statusFrame);
      floor.statusFrame = undefined;
      if (this._reducedMotion || floor.retained3d) this._cancelFloorSwitch();
      else floor.phase = 'entering';
      this.requestUpdate();
    } else if (floor?.phase === 'waiting' && !floor.showStatus && floor.statusFrame === undefined
      && !this._floorPreparation?.failed && !this._floorPassive) {
      // A complete frame rendered in this turn goes straight from leaving
      // to entering. Only an actual wait needs an announcement.
      floor.statusFrame = requestAnimationFrame(() => {
        floor.statusFrame = undefined;
        if (this._floorSwitch !== floor || floor.phase !== 'waiting') return;
        floor.showStatus = true;
        this.requestUpdate();
      });
    }
  }

  /** Direct space tabs use the same motion as swipe/carousel navigation. */
  // ---- reordering the space tabs (issue #220) ------------------------------
  //
  // Mouse only, editors only: the same tabs switch spaces in View, where touch
  // is a first-class citizen, so a gesture here would compete with that tap.
  // docs/specs/220-space-tab-reorder.md §4.1, "Touch editor: not exposed".

  private get _canReorderTabs(): boolean {
    return canStartTabDrag({
      canEdit: this._canEdit,
      kiosk: this._kiosk,
      mode: this._mode,
      pointerType: 'mouse',
      spaceCount: this._model.length,
      fixedFloor: this._hasFixedFloor,
    });
  }

  private _tabPointerDown(event: PointerEvent, id: string): void {
    if (!canStartTabDrag({
      canEdit: this._canEdit,
      kiosk: this._kiosk,
      mode: this._mode,
      pointerType: event.pointerType,
      spaceCount: this._model.length,
      fixedFloor: this._hasFixedFloor,
    })) return;
    // A mouse released past the edge of the panel fires neither pointerup nor
    // pointercancel on any tab, and the gesture would stay stuck mid-drag —
    // taking the next click with it, since _tabClick swallows clicks that
    // follow a drag (review CODE-REVIEW-220-r1, M1).
    //
    // Capture is the usual answer and this file uses it everywhere, but it is
    // not a guarantee: the browser grants it only for a live pointer, so a
    // gesture that starts any other way keeps no capture at all. The window
    // listener below is what actually closes the gesture; capture merely keeps
    // the moves flowing to the tab while the button is held.
    capturePointer(event);
    this._tabDragRelease = (release: PointerEvent) => this._tabPointerUp(release);
    window.addEventListener('pointerup', this._tabDragRelease);
    window.addEventListener('pointercancel', this._tabDragRelease);
    this._tabDrag = {
      id, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      moved: false, targetId: null, placement: null,
    };
  }

  /** Resolve a drop from screen coordinates, independent of captured event.target. */
  private _tabDropTargetAt(clientX: number, clientY: number, sourceId: string): {
    targetId: string; placement: 'before' | 'after';
  } | null {
    const ids = this._model.map((space) => space.id);
    const sourceIndex = ids.indexOf(sourceId);
    if (sourceIndex < 0) return null;
    const tabs = this.renderRoot.querySelectorAll<HTMLElement>('[data-hp="space-tab"]');
    for (const tab of tabs) {
      const targetId = tab.dataset.id || '';
      if (!targetId || targetId === sourceId) continue;
      const rect = tab.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right
          || clientY < rect.top || clientY > rect.bottom) continue;
      const targetIndex = ids.indexOf(targetId);
      if (targetIndex < 0) return null;
      return { targetId, placement: targetIndex < sourceIndex ? 'before' : 'after' };
    }
    return null;
  }

  private _tabPointerMove(event: PointerEvent): void {
    const drag = this._tabDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (!drag.moved
        && !passedDragThreshold(event.clientX - drag.x, event.clientY - drag.y)) return;
    // Past the threshold the gesture is a drag: the click that would otherwise
    // follow is suppressed in _tabClick, and the panel shows where it lands.
    const target = this._tabDropTargetAt(event.clientX, event.clientY, drag.id);
    if (drag.moved && drag.targetId === target?.targetId
        && drag.placement === target?.placement) return;
    this._tabDrag = {
      ...drag,
      moved: true,
      targetId: target?.targetId || null,
      placement: target?.placement || null,
    };
  }

  private _tabPointerUp(event: PointerEvent): void {
    const drag = this._tabDrag;
    if (drag && drag.pointerId !== event.pointerId) return;
    const target = event.type === 'pointerup' && drag?.moved
      ? this._tabDropTargetAt(event.clientX, event.clientY, drag.id)
      : null;
    if (event.type === 'pointerup' && drag?.moved) this._suppressNextTabClick();
    this._endTabDrag();
    if (!drag?.moved || !target) return;
    this._commitTabOrder(drag.id, target.targetId);
  }

  /** Drop the gesture and its window listeners, wherever the release happened. */
  private _endTabDrag(): void {
    this._tabDrag = null;
    if (!this._tabDragRelease) return;
    window.removeEventListener('pointerup', this._tabDragRelease);
    window.removeEventListener('pointercancel', this._tabDragRelease);
    this._tabDragRelease = null;
  }

  /** A click that followed a real drag must not also switch the space. */
  private _tabClick(id: string): void {
    if (this._tabSuppressClick) {
      this._tabSuppressClick = false;
      clearTimeout(this._tabSuppressClickTimer);
      this._tabSuppressClickTimer = undefined;
      return;
    }
    this._pickSpace(id);
  }

  /** Browser click follows pointerup in the same task; clear if none arrived. */
  private _suppressNextTabClick(): void {
    this._tabSuppressClick = true;
    clearTimeout(this._tabSuppressClickTimer);
    this._tabSuppressClickTimer = window.setTimeout(() => {
      this._tabSuppressClick = false;
      this._tabSuppressClickTimer = undefined;
    }, 0);
  }

  /**
   * Write the new order — and, in the same write, the placement that used to
   * depend on it.
   *
   * A marker with neither an explicit space nor an area that names one renders
   * in whatever space sits first. Reordering would silently hand it to another
   * space, so the answer it has right now is written down first. This is the
   * whole reason the two changes may not be split into two saves.
   */
  private _commitTabOrder(movedId: string, targetId: string): void {
    const cfg = this._serverCfg;
    if (!cfg || !this._canReorderTabs) return;
    const ids = this._model.map((space) => space.id);
    const order = reorderSpaceIds(ids, movedId, targetId);
    if (order === ids) return;
    // The area in force, not merely the one stored on the marker: a marker that
    // binds an HA device inherits its area from the registry, and such a marker
    // never depended on the order (review CODE-REVIEW-220-r1, H1).
    const areaById = new Map(
      this._devices.map((device) => [String(device.id), String(device.area || '')]),
    );
    const pinned = markersNeedingPlacement(
      cfg.markers || [],
      Object.fromEntries(
        Object.entries(this._areaToSpace).map(([area, value]) => [area, value.space]),
      ),
      ids[0] || '',
      (markerId) => areaById.get(markerId) || '',
    );
    if (pinned.length) {
      const byId = new Map(pinned.map((entry) => [entry.id, entry.space]));
      for (const marker of cfg.markers || []) {
        const space = byId.get(String((marker as any).id));
        if (space) (marker as any).space = space;
      }
    }
    cfg.spaces = applySpaceOrder(cfg.spaces || [], order);
    this._saveConfig();
    if (!this._tabOrderWarned) {
      this._tabOrderWarned = true;
      this._showToast(this._t('toast.space_order_changed'), 'toast.space_order_changed');
    }
  }

  private _pickSpace(id: string, sessionAsked = false): void {
    if (id !== this._space && !sessionAsked && this._editorSessions.deferSpace(() => this._pickSpace(id, true))) return;
    if (id !== this._space && this._editorRuntime && !this._editorRuntime.properties.beforeIntent(() => this._pickSpace(id))) return;
    this._endTabDrag();
    if (id === this._space) return;
    const ids = this._model.map((sp) => sp.id);
    const from = ids.indexOf(this._space);
    const to = ids.indexOf(id);
    this._navApplied = true;
    this._showFar = false; // the hint is per space (docs/CANVAS.md §4.1)
    this._frame = null;
    if (this._slideTo(id, from >= 0 && to < from ? 'right' : 'left')) this._saveNav();
  }

  private _cycleTick(): void {
    if (!this._kioskCarousel.canAdvance()) return;
    const ids = this._model.map((m) => m.id);
    const i = ids.indexOf(this._space);
    this._slideTo(ids[(i + 1) % ids.length], 'left', true);
  }

  private _syncCycleTimer(): void {
    this._kioskCarousel.sync();
  }

  /** Any edit mode is active (plan / devices / decor). */
  private get _editing(): boolean {
    return this._mode === 'plan' || this._mode === 'devices' || this._mode === 'decor';
  }

  private get _markup(): boolean {
    return this._mode === 'plan';
  }
  private _stairsView = new StairViewRuntime(this as unknown as StairViewHostPort);
  /** UX-04: one named, 50-step command history for every plan-geometry tool. */
  private _geometryHistory = new CommandStack<SpaceGeometryState>(50);
  /** #74: independent session-local history for manual device placements. */
  private _devicePositionHistory = new CommandStack<DeviceEditorHistoryState>(50, () => this._editorRuntime?.deviceStructure.prune(), true);
  /** Dropped, but its contact basis is not saved yet. */
  private _droppedDeviceId: string | null = null;
  private _wallUnionCacheValue: {
    key: string;
    value: ReturnType<typeof wallBodiesUnionPath>;
  } | null = null;
  /** A floor switch is presentation-only: retain the bounded structural union
   * for recently shown floors instead of rebuilding it on every tab click. */
  private _wallUnionPool = new Map<string, {
    key: string;
    value: ReturnType<typeof wallBodiesUnionPath>;
  }>();
  private _isoWallBasePool = new Map<string, IsoWallBaseEntry>();
  /** Keep the historical cache property observable by performance/smoke
   * contracts. Explicit test/product invalidation also clears the pool. */
  private get _wallUnionCache(): {
    key: string;
    value: ReturnType<typeof wallBodiesUnionPath>;
  } | null {
    return this._wallUnionCacheValue;
  }
  private set _wallUnionCache(value: {
    key: string;
    value: ReturnType<typeof wallBodiesUnionPath>;
  } | null) {
    this._wallUnionCacheValue = value;
    if (value === null) {
      this._wallUnionPool.clear();
      this._isoWallBasePool.clear();
    }
  }
  private _isoGeometryCache = new Map<string, IsoSceneCacheEntry>();
  private _renderIsoScene: IsoRenderScene | null = null;
  private _isoProjectionSnapshot: 'flat' | 'iso' | null = null;
  /** Observable Stage 4 performance seam: increments only for a real
   * structural LRU miss, never for HA/theme/hover/opening-state paint. */
  private _isoStructuralBuildCount = 0;
  /** #769: real builds of each floor-geometry cache, counted in the miss branch
   * only — never on a hit, a recency refresh, a resize re-key or alias, or a
   * clear. The #735 switch-cycle guard (demo/performance/switch-cycle-guard.mjs)
   * and the floor-cache smoke judge them; nothing in the product reads them.
   * #814: the sun wedges (Flat, 2.5D) count theirs for the floor-cache-reuse smoke. */
  private _floorCacheBuilds = {
    wallUnion: 0, isoWallBase: 0, innerContour: 0, cleanFloor: 0, openingWallIndex: 0, lightBarrier: 0,
    glowClip: 0, physicalBodies: 0, openingTunnel: 0, roomFloorPaint: 0, lightPhysicalBodies: 0, sunRays: 0, isoSun: 0,
  };
  private _isoFallback = new Set<string>();
  private _openingTunnelCache: {
    key: string;
    value: Array<OpeningTunnelGeometry | null>;
  } | null = null;
  /** #814: recently shown floors' tunnels and bodies stay warm (≤ 8, floor-geometry-key.ts). */
  private _roomFloorPaintCache: { key: string; value: Map<string, RoomFloorPaint> } | null = null;
  private _roomFloorPaintPool = new Map<string, NonNullable<HouseplanCard['_roomFloorPaintCache']>>();
  private _openingTunnelPool = new Map<string, NonNullable<HouseplanCard['_openingTunnelCache']>>();
  /** A few consumers use intentionally different open-cut projections in one
   * frame. Keep a tiny keyed pool so hit-testing cannot evict placement data
   * (and vice versa) on every pointer move. */
  private _openingWallIndexCache = new Map<string, OpeningWallIndex>();
  private _physicalBodiesEntry: {
    key: string; partitions: number[][][];
    columns: number[][][]; patches: number[][][]; all: number[][][]; readonly rawPatches?: number[][][];
  } | null = null;
  private _physicalBodiesPool = new Map<string, NonNullable<HouseplanCard['_physicalBodiesEntry']>>();
  /** The editor's current bodies (re-keyed by Resize); clearing it clears the pool. */
  private get _physicalBodiesCache() { return this._physicalBodiesEntry; }
  private set _physicalBodiesCache(value) {
    this._physicalBodiesEntry = value;
    if (!value) this._physicalBodiesPool.clear();
  }
  /** Light cuts are type/floor-specific and differ from drawn masonry, but HA
   * state ticks must not rebuild independent-wall topology. */
  private _lightPhysicalBodiesCache: { key: string; all: number[][][] } | null = null;
  private _cleanFloorCache = new Map<string, CleanFloorResult>();
  private _innerContourCache = new Map<string, number[][] | null>();
  private readonly _cleanFloorKey = floorGeometryKeyReader(this as unknown as FloorKeySource, cleanFloorFingerprint);
  private _sectionRooms?: { key: string; regions: { index: number; floor: CleanFloorResult; holes: number[][][] }[] };
  private _floorPreparation: FloorCacheRuntime | null = null;
  private readonly _floorPrepareMemo = new WeakMap<object, {
    model: unknown; epoch: number; keys: ReturnType<typeof floorCacheKeys>;
  }>();
  private readonly _floorFitMemo = new WeakMap<object, { signature: unknown[]; key: string }>();
  private readonly _floorLightMemo = new WeakMap<object, { signature: unknown[]; value: ReturnType<typeof resolveLightBarrierRevision> }>();
  private _floorPendingMode: { mode: 'plan' | 'devices' | 'decor'; animate: boolean; warm: boolean; resume?: () => void } | null = null;
  private _floorPublishing = false;
  private _floorPaintObserving = false;
  private _floorRestoreZoom: boolean | null = null;
  private _zoomRestoreSequence = 0;
  private _floorCompleteSpace = '';
  private _floorCompleteAuthority?: object;
  private _floorHolding = false;
  private _floorPassive = false;
  private _startupFloor?: StartupFloor;
  private _startupStyle?: { value: ReturnType<StartupFloor['observe']>; finishing: boolean };
  private _startupFadeTimer?: number;
  private _startupAssetWait?: number | null; // null means the wait expired
  private _startupSource?: (view: FrameRect) => TemplateResult[];
  private _startupPresentation?: { inputs: unknown[]; selection: StartupSelection | null };
  private _startupReadProbe?: ReturnType<typeof setTimeout>;
  private _startupSourceProof?: { authority: object; revision: string; source: readonly [string, string] };
  private _startupBackend?: object;
  private _startupProofRefresh?: { authority: object; revision: string };
  private _startupStreamRevision?: { authority: object; configRev: number };

  private _startupRevision(): string | null {
    const accepted = this._adoption.snapshot(null);
    if (!accepted || accepted.rev !== this._cfgRev || accepted.layout_rev !== this._layoutRev
      || this._adoption.currentConfigFingerprint() !== accepted.config_fingerprint
      || this._adoption.currentLayoutFingerprint() !== accepted.layout_fingerprint) return null;
    return cacheSha256([this._cfgRev, this._layoutRev, accepted.config_fingerprint, accepted.layout_fingerprint]);
  }

  private _rememberStartupSource(host: PlanHost, cfg: AuthoritativeConfigResponse,
    layout: import('./config-adoption').LayoutResponse): void {
    if (host.authorityKey !== this.planHost.authorityKey) return;
    const configStamp = cfg.startup_floor_source, layoutStamp = layout.startup_floor_source;
    if (!isStartupSourceStamp(configStamp) || !isStartupSourceStamp(layoutStamp)) return;
    this._startupBackend = host.authorityKey;
    const revision = this._startupRevision(), accepted = this._adoption.snapshot(null);
    if (revision && accepted && accepted.rev === cfg.rev && accepted.layout_rev === layout.rev
      && accepted.config_fingerprint === contentFingerprint(cfg.config)
      && accepted.layout_fingerprint === contentFingerprint(layout.layout)) {
      this._startupSourceProof = { authority: host.authorityKey, revision, source: [configStamp, layoutStamp] };
    }
  }

  /** Automatic marker enrichment and real edits can accept a different pair
   * from initial hydration. Renew optional proof only after a complete View. */
  private _refreshStartupSource(selection: StartupSelection): void {
    const host = this.planHost;
    if (this._startupBackend !== selection.authority || !startupWireAvailable()
      || (this._startupStreamRevision?.authority === selection.authority && this._startupStreamRevision.configRev === this._cfgRev)
      || this._startupSourceProof?.revision === selection.revision
      || this._startupProofRefresh?.authority === selection.authority && this._startupProofRefresh.revision === selection.revision)
      return;
    const owner = this._startupProofRefresh = { authority: selection.authority, revision: selection.revision };
    setTimeout(() => {
      const current = () => this._startupProofRefresh === owner && this.planHost.authorityKey === selection.authority
        && this._startupRevision() === selection.revision && this._floorSourceAccepted() && this.isConnected;
      if (!current()) { if (this._startupProofRefresh === owner) this._startupProofRefresh = undefined; return; }
      void Promise.all([
        readAuthoritativeCardConfig(host),
        host.request<import('./config-adoption').LayoutResponse>({ type: 'houseplan/layout/get' }),
      ]).then(([cfg, layout]) => {
        if (current()) { this._rememberStartupSource(host, cfg, layout); this.requestUpdate(); }
      }, () => { /* Optional proof transport never gates the live plan. */ });
    }, 250);
  }

  /** Only the same static layers and fit inputs can share portable paint.
   * Use exactly the numeric text/pulse observations consumed by 2.5D fit.
   * The stamp is opaque to the transport; no states or device roster travel. */
  private _startupRemoteVariant(floor: string, projection: 'flat' | 'iso', rotation: number): string | null {
    const raw = this._curSpaceCfg, disp = this._spaceDisplayForRender(), space = this._spaceModelById(floor);
    if (!raw || !space || this._desiredProjection !== projection || raw.bg
      || this._decorList.some(item => item.kind === 'image' || item.kind === 'model3d') || this._startupCameraBusy()) return null;
    // The contact solver adjusts geometry from its own scene. Until its
    // accepted basis is available, be conservative instead of projecting an
    // unproven adjusted pose. Radars/vacuum state are never part of this paint.
    if (Object.values(this._layout).some(p => p.s === floor && p.contact_basis)) return null;
    const devices = this._displayDevices.filter(d => d.space === floor && !d.hidden);
    const renderDevices = this._renderDevices.filter(d => d.space === floor && !d.hidden);
    if (devices.length !== renderDevices.length || devices.some((d, i) => d.id !== renderDevices[i].id)) return null;
    const lqi = effectiveShowLqi(this._settings, disp.showLqi, this._config?.show_signal);
    const cfgSize = this._config?.icon_size ?? 2.5, iconPct = cfgSize > 8 ? 2.5 : cfgSize;
    const roster = devices.map(d => {
      const raw = this._livePos(d), actual = this._pos(d);
      if (raw.x !== actual.x || raw.y !== actual.y) return null;
      const presentation = this._devicePresentation(d, lqi);
      const diameter = this._deviceContacts?.diameter(d.id, raw);
      const nominal = nominalDeviceCore(effectiveDeviceBaseSize(iconPct), iconUnit(space),
        presentation.scale, this._effectiveKioskScale.icon);
      if (diameter !== undefined && diameter !== nominal) return null;
      return [d.id, actual.x, actual.y, d.area, d.marker?.room_id, presentation.scale,
        nominal, isoDeviceFitInputs(presentation)];
    });
    if (roster.some(item => item === null)) return null;
    const locks = projection === 'iso' && disp.showBorders && Array.isArray(raw.openings)
      ? raw.openings.map((opening: {lock?: string}) => !opening.lock
        || (this._renderOpeningEntityAvailable(opening.lock) === this._openingEntityAvailable(opening.lock)
          ? this._renderOpeningEntityAvailable(opening.lock) : null)) : [];
    if (locks.includes(null)) return null;
    return cacheSha256([projection === 'iso' && disp.showBorders ? 3 : 1, ENTRY_BUILD_FINGERPRINT, projection, rotation, this._config, disp,
      this._showFar, this._showHidden, this._effectiveKioskScale, this._presentation.themes,
      this._presentation.language, roster, locks]);
  }

  private _startupSelection(): StartupSelection | null {
    const env = this.planHost.environment, scope = this.planHost.cacheScope, stage = this._stageEl;
    const size = stage?.clientWidth && stage.clientHeight
      ? [stage.clientWidth, stage.clientHeight] as const : this._lastValidStageSize;
    if (!this._loadOk || !scope || !env.connected || !env.permissions.read
      || !this.isConnected || this._mode !== 'view' || this._modeTransitionBusy || this._rotationMotion.running
      || this._settingsDialog || this._spaceDialog || this._recoveryViewport) return null;
    const floor = this._space, projection = this._desiredProjection, rotation = this._rotationForProjection(projection);
    if (!floor || !this._curSpaceCfg) return null;
    const envStyle = this._presentation.themes;
    const viewport = this._savedCardViewport(projection);
    // A preset screenshot cannot stand in for the restored free camera.
    if (viewport && (viewport.pose || viewport.showFar !== this._showFar)) return null;
    const centerHint = viewport?.center;
    const savedZoom = this._cardViewportCarouselSpace === floor ? 1 : Number(viewport?.zoom ?? this._zoomBySpace[floor]);
    const zoomHint = this._hasScreenProfile ? null : Number.isFinite(savedZoom) && savedZoom > 0 ? savedZoom
      : this._usesScreenCamera ? null : 1;
    const configFingerprint = this._adoption.currentConfigFingerprint();
    const accepted = this._adoption.snapshot(null);
    const looks = [projection, rotation, ...(centerHint ?? []), this.panelHost, this.panelSidebarOpen, this.narrow, this.layout, this._kiosk,
      this.panelHost ? null : cardRotationPlacementSlot(this), this._config, this._externalScreen, this._showFar,
      envStyle, this._presentation.language, window.innerWidth, window.innerHeight, window.devicePixelRatio,
      this._effectiveKioskScale.icon, this._effectiveKioskScale.font];
    const proof = this._startupSourceProof;
    const portable = this._viewPlanPair.config === this._serverCfg && proof && proof.authority === this.planHost.authorityKey && startupWireAvailable()
      && this._startupFloor?.wantsPortable(scope, floor, projection, rotation, proof.source) !== false;
    const dynamic = portable ? [proof, this._displayDevices, this._renderDeviceSnapshot, env.states,
      this._renderPlanHass.states, this._haRegistry, this._deviceContacts?.scene, this._showHidden, this._startupCameraBusy()] : [];
    const inputs = [this.planHost.authorityKey, env.connectionRevision, scope, floor, this._cfgRev,
      this._layoutRev, this._layout, this._cfgEpoch, configFingerprint, accepted?.config, accepted?.layout, size?.[0], size?.[1], zoomHint,
      this._cfgWriting, this._writesPending, this._dirtyPos.size, this._saveConfigDebounced.pending(),
      this._persistLayout.pending(), ...looks, ...dynamic];
    if (this._startupPresentation && inputs.length === this._startupPresentation.inputs.length
      && inputs.every((input, index) => input === this._startupPresentation!.inputs[index]))
      return this._startupPresentation.selection;
    // An unrelated acknowledgement can be pending during admin startup.
    // Read the saved SVG if the actual bodies still equal the accepted pair;
    // only publication needs the stronger no-writes-in-flight barrier.
    if (!accepted || accepted.rev !== this._cfgRev || accepted.layout_rev !== this._layoutRev
      || contentFingerprint(this._serverCfg) !== accepted.config_fingerprint
      || contentFingerprint(this._layout) !== accepted.layout_fingerprint) {
      this._startupPresentation = { inputs, selection: null }; return null;
    }
    const revision = cacheSha256([this._cfgRev, this._layoutRev, accepted.config_fingerprint, accepted.layout_fingerprint]);
    // Placement and viewport are known before the painted stage settles.
    // Read then; a byte hit remains private until its measured size also matches.
    const variant = cacheSha256([ENTRY_BUILD_FINGERPRINT, ...looks]);
    const selection: StartupSelection = { authority: this.planHost.authorityKey, connection: env.connectionRevision || 0,
      scope, floor, variant, revision, zoomHint, centerHint, size: size?.[0] && size[1] ? [size[0], size[1]] : null };
    if (portable && proof.revision === revision) {
      const seal = this._startupRemoteVariant(floor, projection, rotation);
      if (seal) selection.remote = { source: proof.source, variant: seal, projection, rotation };
    }
    if (!selection.remote && this._centerSummary && (!this._screenReference || this._screenReferencePending))
      return null;
    this._startupPresentation = { inputs, selection };
    return selection;
  }

  private get _startupPending(): boolean {
    return this._loadOk && this._mode === 'view' && this._startupFloor?.awaitsLive === true;
  }

  private _observeStartupFloor(): void {
    const env = this.planHost.environment;
    if (!this._startupFloor && env.permissions.read && (this.planHost.cacheScope || this._loadOk)) {
      this._startupFloor = new StartupFloor(() => this._startupSelection(), () => this.requestUpdate(), {
        read: (selection, signal) => this._readStartupGeometry(selection, signal),
        publish: async (selection, geometry, signal) => {
          const host = this.planHost, packet = await (geometry.version === 1
            ? encodeStartupGeometry(geometry, signal) : encodeStartupRaster(geometry, signal));
          if (signal.aborted || !this._coordinateWritesAllowed || host.authorityKey !== selection.authority
              || (host.environment.connectionRevision || 0) !== selection.connection) return false;
          const result = await host.request<{ stored?: boolean }>({
            type: 'houseplan/startup_floor/put', floor: selection.floor, ...selection.remote, packet,
          });
          return result?.stored === true;
        },
      });
      // The warm View already has a published frame and camera.
      if (!this._booting && this._continuity.hasCompleteFrame) this._startupFloor.skipImage();
    }
    const store = this._startupFloor;
    if (!store) return;
    // A scoped cached live frame can already be visible while HA confirms
    // its sources. Confirmation must never put that visible scene behind loading.
    if (store.awaitsLive && this._floorPreparation?.metrics.firstCachedFullFrame) store.skipImage();
    if (this._loadOk && env.connected && env.permissions.read && this.planHost.cacheScope) store.prepare();
    const selection = this._startupSelection();
    let value = store.observe(selection);
    const previous = this._startupStyle?.value;
    if (this._bootFading) {
      if (previous && (previous !== value || !this._startupAtPreviewCamera(previous))) this._finishStartupFade();
      return;
    }
    if (value && selection) {
      const camera = this._startupColdCamera(selection, value.fit.base, this._usesScreenCamera ? value.fit : undefined);
      if (!camera || !sameCameraState(camera, { zoom: value.zoom, viewBox: value.view })) value = undefined;
    }
    if (previous !== value) this._startupStyle = value ? { value, finishing: false } : undefined;
  }

  private _startupAtPreviewCamera(preview: NonNullable<ReturnType<StartupFloor['observe']>>): boolean {
    return !!this._view && sameCameraState(this._cameraState(), { zoom: preview.zoom, viewBox: preview.view });
  }

  private _finishStartupFade(): void {
    if (!this._bootFading) return;
    clearTimeout(this._startupFadeTimer);
    this._startupFadeTimer = undefined;
    this._startupFloor?.releasePreview();
    this._startupStyle = undefined;
    this.requestUpdate();
  }

  private _clearStartupAssetWait(): void {
    if (this._startupAssetWait != null) clearTimeout(this._startupAssetWait);
    this._startupAssetWait = undefined;
  }

  private _retireStartupFloor(): void {
    this._clearStartupAssetWait();
    this._startupFloor?.retire();
    this._finishStartupFade();
  }

  private _primeStartupFloorRead(): void {
    const owner = this._startupFloor;
    if (!owner?.awaitsLive || this._startupReadProbe) return;
    const end = performance.now() + 2_000;
    const check = () => {
      this._startupReadProbe = undefined;
      if (owner !== this._startupFloor || !owner.awaitsLive || !this.isConnected
        || !this.planHost.cacheScope || !this.planHost.environment.connected) return;
      const selection = this._startupSelection();
      if (selection) { owner.observe(selection); return; }
      // A startup write can settle without a Lit update while the old boot
      // veil is waiting for 2.5D. Probe eligibility only; do not render or
      // call storage until the current pair actually matches its ACK.
      if (performance.now() < end) this._startupReadProbe = setTimeout(check, 50);
    };
    check();
  }

  private _renderStartupFloor(waiting: boolean) {
    return html`${this._startupStyle?.value?.element ?? nothing}
      ${waiting || this._bootFading ? this._startupStatus() : nothing}`;
  }

  public houseplanStartupFloorDiagnostics() { return this._startupFloor ? { ...this._startupFloor.facts } : null; }

  private readonly _startupStatusMotion = new StartupStatusMotion();
  private _startupStatus() {
    return html`<div class="editorloading hpf-loading-pill hpf-motion floor-preparation-status" role="status" aria-live="polite"
      ${ref(this._startupStatusMotion.track)}>
      <ha-icon icon="mdi:loading"></ha-icon><span>${this._t('plan.updating')}</span></div>`;
  }

  private _startupColdCamera(selection: StartupSelection, base: number[],
    portable?: StartupGeometry['fit']): CameraState | null {
    const size = selection.size;
    if (!size) return null;
    if (this._usesScreenCamera) {
      if (portable) {
        const geometry = this._centerSummary ? this._summary?.screenGeometry(false) : { panel: null };
        if (!geometry || this._screenFitRequest || this._screenRecoveredCamera) return null;
        const plane = presentedViewPlane(portable, this._spaceDisplayForRender().showBorders, null);
        const turn = plane ? isoViewTurn(plane) : portable.rotation;
        const free = screenFreeArea(...size, this._centerSummary ? geometry.panel : null);
        const reference = screenCameraTarget(base, portable.display, turn, size, free,
          this._hasScreenProfile ? this._externalScreen.zoom ?? 1 : 1, plane?.floorScaleY ?? 1);
        if (!reference || selection.zoomHint === null) return reference?.camera ?? null;
        const target = screenCameraTarget(base, portable.display, turn, size, free,
          selection.zoomHint / reference.camera.zoom, plane?.floorScaleY ?? 1);
        return target ? this._centerSavedViewport(target.camera, target.fit, selection.centerHint) : null;
      }
      const reference = this._screenReference;
      if (!reference || this._screenReferencePending) return null;
      if (selection.zoomHint === null) return reference.camera;
      const panel = this._summary?.screenGeometry(false)?.panel ?? null;
      const target = screenCameraTarget(base, this._displayBase(base), this._sceneRotation, size,
        screenFreeArea(...size, panel), selection.zoomHint / reference.camera.zoom, this._sceneDepthScale);
      return target ? this._centerSavedViewport(target.camera, target.fit, selection.centerHint) : null;
    }
    const fit = fitView(base, size[0] / size[1]), zoom = this._boundedZoom(selection.zoomHint ?? 1);
    return this._centerSavedViewport({ zoom, viewBox: { x: fit.x + fit.w / 2 - fit.w / (2 * zoom),
      y: fit.y + fit.h / 2 - fit.h / (2 * zoom), w: fit.w / zoom, h: fit.h / zoom } }, fit, selection.centerHint);
  }

  private async _readStartupGeometry(selection: StartupSelection, signal: AbortSignal) {
    const address = selection.remote;
    if (!address) return null;
    const result = await this.planHost.request<{ packet?: string }>({
      type: 'houseplan/startup_floor/get', floor: selection.floor, ...address,
    });
    signal.throwIfAborted();
    const packet = address.projection === 'iso' && this._spaceDisplayForRender().showBorders
      ? await decodeStartupRaster(result?.packet, address, signal)
      : await decodeStartupGeometry(result?.packet, address, signal);
    if (!packet) return null;
    const fit = packet.fit, until = performance.now() + 2_000;
    let current = this._startupSelection(), size = current?.size;
    let camera: CameraState | null = null;
    // Fetch/decode overlaps header and summary measurement. It is still
    // impossible to publish a frame without the measured current camera.
    while (!signal.aborted && current?.remote?.variant === address.variant && performance.now() < until) {
      size = current.size;
      camera = size && this._startupColdCamera(current, fit.base, fit);
      if (camera) break;
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      current = this._startupSelection();
    }
    if (!size || !camera || signal.aborted) return null;
    if (packet.version === 2) {
      if (size[0] !== packet.size[0] || size[1] !== packet.size[1]
        || !sameCameraState(camera, { zoom: packet.zoom, viewBox: packet.view })) return null;
      return { image: packet.image, size, view: camera.viewBox, zoom: camera.zoom, zoomHint: selection.zoomHint, fit };
    }
    const plane = presentedViewPlane(fit, this._spaceDisplayForRender().showBorders, null);
    const presented = presentationViewport(camera.viewBox, fit.base, fit.display,
      plane ? isoViewTurn(plane) : fit.rotation, camera.zoom, size, null, plane?.floorScaleY ?? 1);
    if (packet.version === 3) {
      const placement = startupRasterRect(packet.rect, presented, size);
      return placement ? { image: packet.image, size, view: camera.viewBox, zoom: camera.zoom,
        zoomHint: selection.zoomHint, fit, placement } : null;
    }
    return { image: startupGeometryImage(packet, size, presented), size,
      view: camera.viewBox, zoom: camera.zoom, zoomHint: selection.zoomHint, fit };
  }

  private _startupCameraBusy(): boolean {
    return this._roomFocus !== null || this._cameraTransition.active || this._modeTransitionBusy
      || this._pointers.size > 0 || !!this._panStart || !!this._pinchStart || this._viewportGestureDirty;
  }

  private _updateStartupFloor(): void {
    const store = this._startupFloor, stage = this._stageEl;
    if (!store || !stage) return;
    const value = this._startupStyle?.value, shown = value?.element.parentElement === stage;
    if (shown) store.shown();
    if (!this._loadOk || this._floorPassive || this._floorHolding || this._floorPreparation?.pending
      || this._booting || this._bootFading || this._continuity.state !== 'steady'
      || this._usesScreenCamera && (!this._screenReference || this._screenReferencePending)
      || this._plan3dPresentation && !this._plan3dHost?.canvas.hasAttribute('data-hp-plan-3d-ready')
      || this._mode !== 'view' || this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)) return;
    const complete = this._continuity.hasCompleteFrame && this._continuityAssetsReady() && this._floorModelsReady();
    if (store.awaitsLive) {
      if (!this._continuityStageValid()) return;
      if (!complete && this._startupAssetWait !== null) {
        this._startupAssetWait ??= window.setTimeout(() => {
          this._startupAssetWait = null;
          this.requestUpdate();
        }, STARTUP_ASSET_WAIT_MS);
        return;
      }
      this._clearStartupAssetWait();
      // Retain a displayed, aligned image while the ready scene fades in.
      // End optional reads as soon as the live view can accept input.
      const fade = !this._reducedMotion && !this._spatial.recovering && !this._spatial.entering
        && (!shown || this._startupAtPreviewCamera(value));
      store.publishedLive(fade && shown);
      this._startupStyle = fade ? { value: shown ? value : undefined, finishing: true } : undefined;
      if (fade) this._startupFadeTimer = window.setTimeout(() => this._finishStartupFade(), STARTUP_FADE_FALLBACK_MS);
      this.requestUpdate();
    } else if (complete) store.publishedLive();
    // An incomplete backdrop can appear later, but must not seed a static image.
    if (!complete) return;
    const selection = this._startupSelection(), source = this._startupSource, source3d = this._spatial.startupSource;
    const size = selection?.size;
    if (this._bootFading || !selection || !size || (!source && !source3d) || this._renderProjection !== this._desiredProjection) return;
    this._refreshStartupSource(selection);
    const proof = this._startupSourceProof;
    if (!selection.remote && proof?.authority === selection.authority && proof.revision === selection.revision
      && !this._startupCameraBusy()) {
      const projection = this._desiredProjection;
      store.finishPortable(selection.scope, selection.floor, projection, this._rotationForProjection(projection), proof.source);
    }
    if (!store.canCapture(selection) || this._startupCameraBusy()) return;
    const base = [...this._baseVb()], cold = this._startupColdCamera(selection, base);
    const camera = { zoom: this._zoom, viewBox: { ...this._cameraView(base) } };
    // Pan, room focus and off-centre zoom are transient View intents, not
    // alternate snapshots. Only the normal fresh-opening pose may be stored.
    if (!cold || !sameCameraState(cold, camera)) return;
    const { zoom, viewBox: view } = camera, frame = this._frameOf(), hadCamera = !!this._view;
    const presented = this._presentationView(view, zoom, base);
    const fit = { base, frame: { rect: { ...frame.rect }, all: { ...frame.all }, outliers: frame.outliers,
      hasContent: frame.hasContent }, display: { ...this._displayBase(base) },
      projection: this._renderProjection, rotation: this._rotation };
    store.capture(selection, async (signal, portable) => {
      if (source3d) {
        const snapshot = await this._spatial.snapshot(source3d, presented, size, signal, portable);
        return { image: snapshot?.image ?? null, size, view, zoom, zoomHint: selection.zoomHint, fit,
          raster: snapshot?.full ? { version: 3, fit, ...snapshot.full } : undefined };
      }
      let geometry: StartupGeometry | undefined;
      const image = await this._captureStartupSvg(stage, () => source!(presented), presented, signal,
        portable ? nodes => { geometry = { version: 1, fit, nodes }; } : undefined);
      return { image, size, view, zoom, zoomHint: selection.zoomHint, fit, geometry };
    }, () => this._stageEl === stage && !!this._view === hadCamera && !this._startupCameraBusy()
      && sameCameraState(camera, { zoom: this._zoom, viewBox: this._view ?? view })
      && this._continuity.state === 'steady' && this._floorSourceAccepted());
  }

  private async _captureStartupSvg(stage: HTMLElement, source: () => TemplateResult[], view: FrameRect, signal: AbortSignal,
    portable?: (nodes: StartupVector[]) => void, floorTexture = false): Promise<Blob | null> {
    const container = this.ownerDocument.createElement('div'), shell = this.ownerDocument.createElement('div');
    // Resolve the same styles on a connected tree without publishing a second
    // .stage to card observers, native selectors, or the accessibility tree.
    const isolated = container.attachShadow({ mode: 'closed' });
    if (this.renderRoot instanceof ShadowRoot && 'adoptedStyleSheets' in isolated)
      isolated.adoptedStyleSheets = this.renderRoot.adoptedStyleSheets;
    for (const child of this.renderRoot.children)
      if (child.localName === 'style') isolated.appendChild(child.cloneNode(true));
    for (const attr of ['panel-host', 'layout'])
      if (this.hasAttribute(attr)) container.setAttribute(attr, this.getAttribute(attr)!);
    const wrap = this.ownerDocument.createElement('div'); wrap.className = 'zoomwrap';
    const scene = this.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'svg');
    shell.className = stage.className;
    shell.classList.remove('hpboot', 'hpsettle', 'hpiso-pending', 'mode-transition');
    shell.style.cssText = stage.style.cssText;
    const rect = stage.getBoundingClientRect();
    Object.assign(shell.style, { width: rect.width + 'px', height: rect.height + 'px' });
    Object.assign(container.style, { position: 'absolute', left: '-100000px', top: '0', width: '0', height: '0',
      overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none' });
    container.setAttribute('inert', ''); container.setAttribute('aria-hidden','true');
    const original = stage.querySelector<SVGSVGElement>('svg.plan-svg');
    if (!original) throw Error('unsupported-vector');
    scene.classList.add('plan-svg');
    scene.setAttribute('width', String(rect.width)); scene.setAttribute('height', String(rect.height));
    scene.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
    scene.setAttribute('preserveAspectRatio', floorTexture ? 'none' : original.getAttribute('preserveAspectRatio') || 'xMidYMid meet');
    if (stage.hasAttribute('data-hp-iso-floor-markers')) shell.setAttribute('data-hp-iso-floor-markers','true');
    wrap.append(scene); shell.append(wrap); isolated.append(shell); this.renderRoot.appendChild(container);
    try {
      for (const fragment of source()) {
        signal.throwIfAborted();
        const layer = this.ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'g');
        scene.append(layer);
        renderDetached(fragment, layer as unknown as HTMLElement);
        await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
      return await serializeStartupFloor(scene, async (url, abort) => {
        const target = new URL(url, this.ownerDocument.baseURI);
        const owned = target.origin === location.origin && target.pathname.startsWith('/api/houseplan/content/');
        if (!owned && target.protocol !== 'blob:' && target.protocol !== 'data:') return null;
        // A live 3D floor is the first consumer of an image: unlike a startup
        // snapshot it cannot assume that the browser has already cached it.
        // A cache miss previously rejected the entire texture, including the
        // unrelated downstairs symbol. Only owned same-origin assets may load.
        const resource = await fetch(target, owned ? { signal: abort, mode: 'same-origin',
          cache: floorTexture ? 'force-cache' : 'only-if-cached' } : { signal: abort });
        return resource.ok ? resource.blob() : null;
      }, signal, portable);
    } finally { container.remove(); }
  }
  private _floorPreparedRooms: { frame: FloorGeometryFrame; clean: Map<string, CleanFloorResult> } | null = null;
  private _floorPreviewDiagnostic: { shapes: number; invalid: string[] } | null = null;
  public houseplanFloorCacheDiagnostics() { return { cache: this._floorPreparation?.diagnostic, main: geometryWorkSnapshot(), preview: this._floorPreviewDiagnostic }; }
  public floorPreparationSupportFacts() { return this._floorPreparation?.supportFacts; }
  private _floorCacheSelection() {
    const env = this.planHost.environment;
    if (!this.isConnected || !env.ready || !env.connected || !env.permissions.read || this._mode !== 'view'
      || !this._serverCfg || this._fixedFloorState().kind === 'pending'
      || this._fixedFloorState().kind === 'invalid') return null;
    // A prepared offline scene already has a canonical model. Starting a
    // second candidate on transport ready would evict it before the paired read.
    if (!this._loadOk && this._usingCached3dPanel()) return null;
    const raw = this._curSpaceCfg, space = this._spaceModel();
    const model = this._renderCfg?.spaces.find(record => record.id === space?.id);
    if (!raw || !space || !model) return null;
    const pitch = this._gridPitch;
    let memo = this._floorPrepareMemo.get(raw);
    if (!memo || memo.model !== model || memo.epoch !== this._cfgEpoch) {
      memo = { model, epoch: this._cfgEpoch, keys: floorCacheKeys(model, raw) };
      this._floorPrepareMemo.set(raw, memo);
    }
    const projection = this._desiredProjection;
    const rotation = this._rotationForProjection(projection);
    const summaryFit = this._summary?.cacheFitInputs() ?? null;
    const signature = [memo.keys.geometry, this._cfgEpoch, this._layout, this._layoutRev, this._devices, this._deviceContacts?.scene,
      this._markers, this.planHost.capabilities, this._config, this._settings, this._externalScreen, rotation, this._showFar, this._effectiveKioskScale.icon, this._effectiveKioskScale.font, this._decorAssets.size,
      this._presentation.themes, this._presentation.language, summaryFit, this.ownerDocument.fonts?.status,
      window.innerWidth, window.innerHeight, window.devicePixelRatio];
    let fit = this._floorFitMemo.get(raw);
    if (!fit || signature.some((value, index) => value !== fit!.signature[index])) {
      fit = { signature, key: cacheSha256([memo.keys.geometry,
        // Fit depends on positions and metric profiles, never saved HA values.
        this._layout, this._displayDevices.filter(d => d.space === space.id).map(d => [d.id, d.hidden, this._pos(d), d.name]),
        cacheSpaceCoordinates(raw), this._markers, this._config, this._settings, rotation, this._showFar,
        this._effectiveKioskScale, [...this._decorAssets.keys()].sort(), this._externalScreen,
        this._presentation.themes, this._presentation.language, summaryFit, this.ownerDocument.fonts?.status,
        window.innerWidth, window.innerHeight, window.devicePixelRatio,
        ...(projection === 'iso' && directIsoRotation(rotation) ? ['direct-perspective'] : [])]) };
      this._floorFitMemo.set(raw, fit);
    }
    const lightSignature = [space, this._cfgEpoch, pitch, this._renderPlanHass.states, this._renderDeviceSnapshot,
      projection, this._spaceDisplayForRender().showBorders];
    let lightMemo = this._floorLightMemo.get(raw);
    if (!lightMemo || lightSignature.some((value, index) => value !== lightMemo!.signature[index])) {
      lightMemo = { signature: lightSignature, value: resolveLightBarrierRevision({ rawSpaceConfig: raw, space, openings: this._openingsR,
      closedDoorPlacement: projection === 'iso' && this._spaceDisplayForRender().showBorders ? 'iso-volume' : 'flat',
      openingAmount: opening => this._openingAmtForProjection(opening, projection),
      openingIntervals: opening => openingTransmissionIntervals(opening,
        eid => this._renderOpeningEntityAvailable(eid) ? this._renderPlanHass.states[eid] : null, opening.rlen / CANONICAL_VIEW_BASIS.sceneUnitsPerCm),
      geometryFingerprint: this._liveRt?.geometry(raw),
      }) };
      this._floorLightMemo.set(raw, lightMemo);
    }
    return { authority: this.planHost.authorityKey, connection: env.connectionRevision || 0,
      scope: this.planHost.cacheScope,
      input: { raw: model, floorKey: this._floorKey(space.id), cleanKey: this._cleanFloorKey(space.id), projection },
      persistentKey: `${memo.keys.geometry}|${projection}${projection === 'iso' ? '|' + memo.keys.iso : ''}`, fitKey: fit.key, light: lightMemo.value };
  }
  private _ensureFloorPreparation(): boolean {
    if (!this._floorPreparation) this._floorPreparation = new FloorCacheRuntime({
      selection: () => this._floorCacheSelection(),
      hydrate: (frame, light) => this._hydrateFloorGeometry(frame, light),
      contains: (frame, light) => this._floorGeometryPresent(frame)
        && (!light || this._lightBarrierCache?.value === light),
      preview: (fitKey, scope, key) => {
        const warm = this._warmSlot?.floorPreview;
        return warm && scope && warm.scope === scope && warm.floor === this._space
          && warm.key === key && warm.preview.fitKey === fitKey ? warm.preview : null;
      },
      changed: (kind) => {
        this._isoProjectionSnapshot = null;
        // A ready floor's live light tables are not a new spatial frame. Keep
        // the camera and input surface intact while repainting current HA UI.
        if (kind === 'light' || this._floorPreparation?.failed) {
          this.requestUpdate(); return;
        }
        if (!this._floorPreparation?.pending && this._warmViewportPending === 'projection') {
          this._floorRestoreZoom = null; // updated() owns the complete projection, not a passive/provisional base
        } else if (!this._floorPreparation?.pending && this._recoveryViewport) {
          this._floorRestoreZoom = null; // the measured stage will consume its exact camera
        } else if (!this._floorPreparation?.pending && this._floorRestoreZoom !== null) {
          const carousel = this._floorRestoreZoom; this._floorRestoreZoom = null; this._restoreZoom(carousel);
        } else if (!this._floorPreparation?.pending && !this._startupStyle?.value) this._refitView();
        this.requestUpdate();
      },
    });
    return this._floorPreparation.ensure();
  }
  private _retryFloorPreparation = (): void => {
    if (this._floorPreparation?.retry()) this.requestUpdate();
  };
  private _floorGeometryPresent(frame: FloorGeometryFrame): boolean {
    return this._floorPreparedRooms?.frame === frame
      && this._physicalBodiesPool.get(frame.bodies.key) === frame.bodies
      && this._wallUnionPool.get(frame.union.key) === frame.union
      && (!frame.iso || this._isoWallBasePool.get(frame.iso.wallBase.key) === frame.iso.wallBase)
      && this._openingWallIndexCache.get(frame.openingIndex.key) === frame.openingIndex.value
      && this._openingTunnelPool.get(frame.tunnels.key) === frame.tunnels
      && this._roomFloorPaintPool.get(frame.floorPaint.key) === frame.floorPaint
      && (!frame.iso || !this._isoSceneRuntime || this._isoGeometryCache.has(frame.iso.key));
  }
  private _hydrateFloorGeometry(frame: FloorGeometryFrame, light: unknown): void {
    const raw = this._curSpaceCfg, space = this._spaceModel();
    if (!raw || !space || space.id !== frame.id) return;
    // A light-only refresh must preserve the objects already used by scene
    // consumers (including lazy clean-floor and isometric projection maps).
    if (!this._floorGeometryPresent(frame)) {
      restoreFloorGeometrySemantics(frame, raw);
      lruWrite(this._physicalBodiesPool, frame.bodies.key, frame.bodies, 8); this._physicalBodiesCache = frame.bodies;
      writeWallUnionPool(this._wallUnionPool, frame.union); this._wallUnionCache = frame.union;
      if (frame.iso) lruWrite(this._isoWallBasePool, frame.iso.wallBase.key, frame.iso.wallBase, WALL_UNION_POOL_LIMIT);
      for (const [key, value] of frame.inner) lruWrite(this._innerContourCache, key, value, 600);
      const clean = new Map(frame.clean.map(([key, value]) => [key, cleanFloorFromData(value, space.stairs)]));
      this._floorPreparedRooms = { frame, clean };
      for (const [key, value] of clean) lruWrite(this._cleanFloorCache, key, value, 600);
      lruWrite(this._openingWallIndexCache, frame.openingIndex.key, frame.openingIndex.value, 4);
      lruWrite(this._openingTunnelPool, frame.tunnels.key, frame.tunnels, 8); this._openingTunnelCache = frame.tunnels;
      lruWrite(this._roomFloorPaintPool, frame.floorPaint.key, frame.floorPaint, 8); this._roomFloorPaintCache = frame.floorPaint;
      if (frame.iso && this._isoSceneRuntime && !this._isoGeometryCache.has(frame.iso.key)) {
        const entry = this._isoSceneRuntime.restoreIsoCache(frame.iso.value);
        lruWrite(this._isoGeometryCache, frame.iso.key, entry, 8);
      }
    }
    if (light && typeof light === 'object' && 'fingerprint' in light) {
      const entry = { key: `${space.id}|${light.fingerprint}`, value: light as NonNullable<typeof this._lightBarrierCache>['value'] };
      lruWrite(this._lightBarrierPool, entry.key, entry, 8); this._lightBarrierCache = entry;
    }
  }
  public _prepareSummaryFloorArea(raw: ServerConfig['spaces'][number], accepted: () => boolean) {
    const canonical = this._viewPlanPair.config?.spaces.find(space => space.id === raw.id);
    if (!canonical) return Promise.resolve(null);
    const key = floorCacheKeys(canonical, canonical).clean;
    return this._floorPreparation?.area(canonical, key, accepted) ?? Promise.resolve(undefined);
  }
  public _publishSummaryFloorAreas(values: Array<{ raw: ServerConfig['spaces'][number]; value: number | null }>, epoch: number): void {
    const owner = this.planHost.authorityKey, runtime = this._floorPreparation;
    if (!runtime) return;
    this.requestUpdate();
    void this.updateComplete.then(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      .then(() => {
        const accepted = () => this.isConnected && this.planHost.authorityKey === owner
          && this._cfgEpoch === epoch && this._floorSourceAccepted() && runtime === this._floorPreparation;
        if (!accepted()) return;
        for (const { raw, value } of values) if (this._serverCfg?.spaces.includes(raw)) {
          const canonical = this._viewPlanPair.config?.spaces.find(space => space.id === raw.id);
          if (!canonical) continue;
          const key = floorCacheKeys(canonical, canonical).clean;
          runtime.persistArea(canonical, key, value, accepted);
        }
      });
  }
  private readonly _floorKey = floorGeometryKeyReader(this as unknown as FloorKeySource); // #744: key of the four caches above
  private readonly _glowRuntimeState: GlowRuntimeState = createGlowRuntimeState();
  private readonly _lightBarrierPass = new LightBarrierPass();
  private readonly _glowRuntimeHost: GlowRuntimeHost = {
    window: () => this.ownerDocument.defaultView || window,
    isConnected: () => this.isConnected,
    requestUpdate: () => this.requestUpdate(),
    reducedMotion: () => this._reducedMotion,
  };
  /** Compatibility aliases keep the performance/smoke diagnostic contract. */
  private get _glowClipCache() { return this._glowRuntimeState.clipCache; }
  private get _glowGeometryWarnings() { return this._glowRuntimeState.geometryWarnings; }
  private _lightBarrierCache: {
    key: string;
    value: LightBarrierScene;
  } | null = null;
  /** Space switching is presentation-only. Keep recently resolved light
   * topology just like wall topology, rather than rebuilding both per tab. */
  private _lightBarrierPool = new Map<string, NonNullable<typeof this._lightBarrierCache>>();
  /** Active pools survive an off transition until their 500 ms fade completes. */
  private get _glowRenderedSources() { return this._glowRuntimeState.renderedSources; }
  private get _glowLastAppearance() { return this._glowRuntimeState.lastAppearance; }
  private get _glowFeatherSuspendUntil() { return this._glowRuntimeState.featherSuspendUntil; }
  private set _glowFeatherSuspendUntil(value: number) { this._glowRuntimeState.featherSuspendUntil = value; }
  /** Pending/false uses the exact historical normal-layer fallback. */
  private _glowScreenBlend = false;
  // Room Resize orchestration is isolated from this Lit/config composition shell (#264).
  private declare _resize: import('./resize-controller').ResizeController<
    ResizePreview, ResizeLiveLabel[], SpaceGeometryState, ResizeWallUnion, ResizeWallArtifact
  >;
  private _openingInfo: OpeningCfg | null = null;
  private _openingInfoSpace: string | null = null;
  // plan zoom/pan (zoom is saved per space, locally)
  private _zoom = 1;
  private _view: { x: number; y: number; w: number; h: number } | null = null; // current SVG viewBox (vb coordinates)
  private _zoomBySpace: Record<string, number> = {};
  /** Session-only View intent. It is deliberately absent from warm/LS/config state. */
  private _roomFocus: { spaceId: string; roomId: string } | null = null;
  /** Pointer owner captured from the actually painted event path. */
  private _roomPointer: RoomFitGestureCandidate | null = null;
  private _doubleFitReturn: DoubleFitReturn | null = null;
  private readonly _planTaps = new PlanTapGestureController({
    ownerOf: event => this._planGestureOwner(event),
    current: () => ({ spaceId: this._space, enabled: this._doubleFitEnabled }),
    fitAll: () => this._toggleDoubleFit(),
    fitRoom: (roomId) => this._fitRoom(roomId),
  });
  private readonly _deviceHits = new DeviceHitController((before, after) => {
    this._plan3dHost?.refreshMarkerFaces([before, after]);
  }, event => this._mode === 'devices' ? this._editorRuntime?.interaction.preferredDeviceId(event) ?? null : undefined); private _deviceHitScrollUnsub?: () => void;
  private _pointers = new Map<number, { x: number; y: number }>();
  private _panStart: { sx: number; sy: number; vx: number; vy: number } | null = null;
  private _freeDrag: {x:number;y:number;button:number}|null=null;
  private _freePinch: {x:number;y:number;dist:number;initial:number;zooming:boolean}|null=null;
  private _freeContextUntil=0;
  private _spatialPinchFrame = 0;
  private get _navigation3d() {
    return this._mode === 'view' && this._effectiveProjection() === 'iso' ? this._plan3dHost : undefined;
  }
  /**
   * What the current one-finger drag turned out to be, decided ONCE on the
   * first real movement and held until the finger lifts (see
   * `_stagePointerMove`). Only the kiosk has two candidates — an inward,
   * sufficiently horizontal drag that starts inside the active 48 px edge
   * strip is a floor swipe; every other drag pans.
   */
  private _panLock: 'pan' | 'swipe' | null = null;
  private _pinchStart: { dist: number; zoom: number } | null = null;
  private _safeDayCycleOutline = false;
  private _suppressClick = false;
  private _viewportGestureDirty = false; private _pinchZoomDirty = false;
  private _activateSafeDayCycleOutline(): void {
    if (this._renderProjection === 'iso' || this._safeDayCycleOutline) return;
    this._safeDayCycleOutline = true;
    this._stageEl?.classList.add('hp-safe-daycycle-outline');
  }
  /**
   * Pointer events from an interactive child may stop before the stage sees
   * them. Track touch contacts on the card in capture phase, so the second
   * finger always turns the whole sequence into navigation and can never leave
   * a synthetic tap on a device, room link, opening badge or editor control.
   */
  private _touchContacts = new Map<number, { x: number; y: number; inStage: boolean }>();
  private readonly _touchClickGuard = new TouchGestureClickGuard();
  // Once the editor yields to navigation, neither surviving finger can resume an edit.
  private _editorTouchNavigation = false;
  private get _touchSequenceMultitouch(): boolean {
    return this._touchClickGuard.sequenceMultitouch;
  }
  /** Route occupied by this live card. Persistent navigation remembers only
   *  the space; leaving this HA route ends the transient editor session. */
  private _connectedPath = '';
  private _routeDepartureHandled = false;
  private readonly _onLocationChanged = (): void => {
    if (this._connectedPath && !this._ownsCurrentRoute()) {
      this._leaveCardRoute();
    } else if (this._ownsCurrentRoute()) {
      // Some HA routers keep the old view connected but hidden. Returning to
      // it re-arms the guard so a later departure ends the next edit session.
      const returning = this._routeDepartureHandled;
      this._routeDepartureHandled = false;
      if (returning) {
        this._viewRuntimes.connect();
        if (this.ownerDocument.visibilityState !== 'hidden') this._pageVisibility({kind:'visible',token:0,at:Date.now(),hiddenFor:0,long:false});
        this.requestUpdate();
      }
    }
  };
  private _ownsCurrentRoute(): boolean {
    return presentationRouteOwner(location.pathname, this.panelHost)
      === presentationRouteOwner(this._connectedPath, this.panelHost);
  }
  private readonly _touchGestureGuard = {
    capture: true,
    handleEvent: (ev: Event): void => this._guardTouchGesture(ev),
  };
  // Mouse contextmenu can precede pointerup or follow it. Own that native
  // event until the next press, including the tail of a cancelled drag.
  private _drawingPanPointer: number | null = null;
  private _editorDrawingPan(ev: PointerEvent): boolean {
    if (ev.pointerType !== 'mouse' || ev.button !== 2 || !this._stageEl || this._pointers.size
        || this._modeTransitionBusy || this._editorSecondaryDialogBlocked || !this._canEdit) return false;
    if (!this._modeEditor?.pansWhileDrawing) return false;
    const path = ev.composedPath();
    return path.includes(this._stageEl) && sceneGestureFromPath(path)
      && !path.some(node => node instanceof Element && node.matches('button,.editor-tray,.hpf-context-menu'));
  }
  private readonly _editorContextInput = {
    capture: true,
    handleEvent: (ev: MouseEvent): void => {
      if (ev.type === 'pointerdown') this._drawingPanPointer = null;
      if (ev.type === 'contextmenu' && ev.button === 2 && this._drawingPanPointer !== null
          && ev.composedPath().includes(this._stageEl!)) {
        ev.preventDefault(); ev.stopPropagation(); return;
      }
      this._guardTouchGesture(ev);
      if (ev.type === 'contextmenu') this._editorRuntime?.interaction.context(ev);
      else if (!ev.defaultPrevented && ev instanceof PointerEvent) {
        if (this._editorRuntime?.properties.guardStagePress(ev)) {
          // Keep the focused field and its raw text. Capture at the stage
          // before any object can start a selection or geometry gesture.
          ev.preventDefault(); ev.stopImmediatePropagation();
          if (ev.button === 0 && !this._modeTransitionBusy && sceneGestureFromPath(ev.composedPath())
              && !ev.composedPath().some(node => node instanceof Element && node.matches('button,.hpf-context-menu'))) {
            this._stagePointerDown(ev, 'draft');
          } else this._editorRuntime.properties.fields.guard();
        } else if (this._editorDrawingPan(ev)) {
          ev.stopPropagation();
          this._stagePointerDown(ev, 'drawing');
        } else this._editorRuntime?.interaction.primary(ev);
      }
    },
  };
  private _roViewport?: ResizeObserver;
  private _roHdr?: ResizeObserver;
  private _resizeTargets?: { stage: HTMLElement | null; header: HTMLElement | null };
  private _compactSpaces = false;
  private _spaceSelectLoad: Promise<unknown> | null = null;
  private _onWinResize?: () => void;
  private _measureHeaderNow?: () => void;
  private _hdrH = 118; // measured px above the stage (see the observer in updated())
  /** HP-1552: first-open boot veil. In normal (non-kiosk) mode the stage is
   *  calc(100dvh - _hdrH), and _hdrH is measured from HA's chrome — which
   *  finishes loading AFTER the card's first paint, so every late panel
   *  nudged the height and the plan visibly jumped. The plan hides behind a
   *  pulsing-house veil for a full protective window (AUD-1552-02: the old
   *  early reveal on "two equal reads" let a panel landing at 400-600 ms
   *  jump on a VISIBLE plan); the whole lifecycle restarts from
   *  connectedCallback (AUD-1552-01: timers die on disconnect — a Lovelace
   *  DOM rebuild mid-boot used to leave the plan hidden forever).
   *  First open only; kiosk is 100dvh and never jumps. */
  private _booting = true;
  private get _bootFading(): boolean { return this._startupStyle?.finishing === true; }
  private _bootSettling = false;
  private _bootSettleRaf = 0;
  private _bootTimer?: number;
  private _bootLastH = -1;
  private _bootStart = 0;
  private _bootLastChange = 0; // when the stage height last moved (quiescence clock)
  private _bootSoft = false; // post-reveal grace: late chrome shifts glide, not jump
  private _bootSoftTimer?: number;
  /** The accidental-tap guard: pending confirmation for a toggle/run tap. */
  private _tapConfirm: {
    kind: 'toggle'; text: string; lines: string[];
    initialIntent: ResolvedToggleIntent; deviceId: string; exec: () => void;
  } | { kind: 'run'; text: string; exec: () => void } | null = null;
  /** One eager confirmation owner shared by View, onboarding and lazy editors. */
  private _dangerConfirm: HpConfirmState | null = null;
  private _dangerConfirmAnimateExit = true;
  /** Synchronize host/runtime language state and return the current branch. */
  private _syncDangerConfirmLocaleGate(): LanguageRenderGate {
    if (!this._config || !this.planHost.environment.ready) return 'ready';
    return languageRenderGate( // #627: + dictionaries of the surfaces loaded on THIS host
      this, this._editorRuntime?.languageRuntime ?? this._onboardingRuntime?.languageRuntime ?? LANGUAGE_RUNTIME,
      langOf(this._presentation, this._config.language),
    );
  }
  private readonly _dangerConfirmController = new HpConfirmController((state) => {
    this._dangerConfirm = state;
  });
  /**
   * The only post-initialisation branch whose body is literally `nothing`.
   * Onboarding and fixed-floor errors paint a card and can host hp-confirm;
   * a lost active space cannot.
   */
  private _dangerConfirmMissingSpace(): boolean {
    const model = this._model;
    if (!model.length) return false;
    const fixed = this._fixedFloorState(model);
    if (fixed.kind === 'pending' || fixed.kind === 'invalid') return false;
    return !this._spaceModel();
  }
  private _confirmDanger = (request: HpConfirmRequest): Promise<boolean> => {
    // #402/#417: a card that draws nothing cannot ask. Refusing outright is
    // the honest answer — the alternative is a promise nobody will ever
    // resolve. Keep the guards aligned with `_renderBody`'s two unrenderable
    // branches instead of registering a controller request with no DOM owner.
    if (!this._config || !this.planHost.environment.ready) return Promise.resolve(false);
    if (this._syncDangerConfirmLocaleGate() === 'warm') return Promise.resolve(false);
    if (this._dangerConfirmMissingSpace()) return Promise.resolve(false);
    this._dangerConfirmAnimateExit = true;
    return this._dangerConfirmController.confirm(request);
  };
  private _cancelDangerConfirm = (): void => {
    // Losing context/permission is not an accepted user dismissal. Retire
    // both authority and presentation immediately, including a prior exit.
    this._dangerConfirmAnimateExit = false;
    this._dangerConfirmController.cancel();
  };
  private _onDangerConfirmDecision = (event: CustomEvent<HpConfirmDecision>): void => {
    if (event.detail.token !== this._dangerConfirm?.token) return;
    // Release modal authority before the accepted decision resumes its owner
    // (which may focus a validation warning or open the next dialog).
    void (event.currentTarget as HTMLElement).querySelector<HpDialog>('hp-dialog')?.beginExit();
    this._dangerConfirmController.resolve(event.detail.token, event.detail.accepted);
  };
  private _startingPlan = false;

  private get _savingFirstDraw(): boolean {
    // The existing writer can stage the model before server acknowledgement.
    return this._startingPlan && this._spaceDialog?.busy === true;
  }

  private get _showStartChoices() {
    return this.isConnected && this._serverStorage && this._loadOk && this._canManageConfiguration
      && !this._kiosk && !this._hasFixedFloor
      && (this._savingFirstDraw || (this._serverCfg?.spaces.length === 0 && !this._model.length));
  }

  private get _canStartFirstPlanAction() {
    return this._showStartChoices && !this._startingPlan && !this._backupImportIntent.loading
      && !this._backupImportDialog && !this._importDialog && !this._spaceDialog && !this._agentFloor.dialog;
  }

  private async _runFirstPlanAction(action: (current: () => boolean) => Promise<void>) {
    if (!this._canStartFirstPlanAction) return;
    const host = this.planHost;
    const authority = host.authorityKey, revision = host.writeAuthorityRevision;
    const current = () => this._showStartChoices
      && authority === this.planHost.authorityKey && revision === this.planHost.writeAuthorityRevision;
    this._startingPlan = true;
    this.requestUpdate();
    try {
      await action(current);
    } finally {
      this._startingPlan = false;
      this.requestUpdate();
    }
  }

  private _firstSpace(source: 'file' | 'draw') {
    return this._runFirstPlanAction(async current => {
      if (!await this._ensureOnboardingRuntime() || !current()) return;
      if (source === 'file' && !this.planHost.capabilities.planImages) return;
      const runtime = this._spaceRuntimeOrThrow();
      runtime._openSpaceDialog('create', undefined, source);
      if (source === 'draw' && this._spaceDialog) await runtime._saveSpaceDialog();
    });
  }

  private async _openSample() {
    return this._runFirstPlanAction(async current => {
      if (!this._canImportEmptyBackup) return;
      try {
        const bundled = await loadFirstPlanExample();
        if (!current() || !this._canImportEmptyBackup) return;
        // The bundled showroom is also used unmodified by the furniture tests.
        // Localize a copy at the point of import, without altering geometry or IDs.
        const example = structuredClone(bundled);
        for (const space of example.payload.config.spaces) {
          space.title = this._t('first.sample_title');
          for (const room of space.rooms) room.name = this._t('first.sample_room');
        }
        const file = new File([JSON.stringify(example)], 'houseplan-space-furniture-showroom.json', { type: 'application/json' });
        await this._importEmptyFile(file, 'example-space', current);
      } catch {
        if (current()) this._showToast(this._t('first.sample_error'), 'first.sample_error');
      }
    });
  }

  private _chooseFirstHaFloors() {
    return this._runFirstPlanAction(async current => {
      if (!await this._ensureOnboardingRuntime() || !current() || !this.planHost.capabilities.haAreas) return;
      const floors = floorsOf(this.hass);
      if (floors.length) this._importDialog = { floors: floors.map(f => ({ ...f, checked: true })) };
    });
  }

  private _renderPlanRecoveryHint() {
    const [before, after] = this._t('empty.recovery_hint').split('{repairs}');
    const path = '/config/repairs';
    const openRepairs = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigate(path);
    };
    return html`<p class="muted">${before}<a class="hpf-link" href=${path}
      @click=${openRepairs}>${this._t('empty.repairs')}</a>${after}</p>`;
  }

  private _renderFirstPlan() {
    const floors = this.planHost.capabilities.haAreas ? floorsOf(this.hass) : [];
    return firstPlan(key => this._t(key), {
      busy: !this._canStartFirstPlanAction,
      hasFloors: !!floors.length,
      hasAgent: this.planHost.capabilities.haAreas && this._agentFloor.canDraw,
      canTrace: this.planHost.capabilities.planImages,
      canImport: this._canImportEmptyBackup,
      draw: () => void this._firstSpace('draw'),
      trace: () => void this._firstSpace('file'),
      agent: () => {
        if (!this._canStartFirstPlanAction || !this.planHost.capabilities.haAreas || !this._agentFloor.canDraw) return;
        this._agentFloor.openDraw();
        if (!this._agentFloor.enabled) this._agentFloor.openHelp();
      },
      sample: () => void this._openSample(),
      floors: () => void this._chooseFirstHaFloors(),
      file: e => void this._pickEmptyBackupImport(e),
    });
  }
  /** #295: integration version from houseplan/config/get; null on old backends. */
  private _haIntegrationVersion: string | null = null;
  /** #836: backend fingerprint and dev label from houseplan/config/get. */
  private _haBackendBuild: BackendBuildIdentity | null = null;
  /** #462: eager full-card recovery; the static space card never owns one. */
  private readonly _versionRecovery = createCardVersionRecovery(this as unknown as VersionRecoveryCardPort);
  private _syncVersionRecovery(): void {
    this._versionRecovery.update({
      frontendVersion: displayVersion(CARD_VERSION),
      backendVersion: this._haIntegrationVersion,
      frontendBuild: runningBuild(),
      backendBuild: this._haBackendBuild,
      kiosk: this._kiosk === true,
      reducedMotion: this._reducedMotion,
    });
  }
  /** #423: support protocol capability from config/get; never persisted. */
  private _haSupportApi: number | null = null;
  private _haSupportPackageVersions: readonly number[] = [];
  /** #51: custom-image protocol capability from config/get; fail closed. */
  private _haDecorAssetsApi: number | null = null;
  private _haModelAssetsApi: number | null = null;
  private _haCoordinateApi: number | null = null;
  public _haLightModelsApi: number | null = null;
  private _haPlanLightingApi: number | null = null;
  private _haSurfaceFinishApi: number | null = null;
  private _haSummaryPanelApi: number | null = null;
  private _haExternalScreensApi: number | null = null;
  private _haExternalScreensEventsApi: number | null = null;
  private readonly _externalConfigStreamRecovery = new ExternalConfigStreamRecovery();
  private _haRadarStage1Api: number | null = null;
  private _haWallNodeMoveApi: number | null = null;
  private _haWallNodeDeleteApi: number | null = null;
  private _haWallNodeMergeApi: number | null = null;
  private _haWallNodeAttachApi: number | null = null;
  private _haPlanGraphApi: number | null = null;
  private _haRoomLabelLayoutApi: number | null = null;
  private _haGraphChangeApi: number | null = null;
  private _haOpeningFeaturesApi: number | null = null;
  private _haSceneHeightsApi: number | null = null;
  private _haOpeningHeightDefaultsApi: number | null = null;
  private _haOpeningSpanHeightApi: number | null = null;
  private _haWallSegmentHeightApi: number | null = null;
  private _haHouseTransferApi: number | null = null;
  private readonly _agentFloor = this._createAgentFloor();
  private readonly _agentFloorT: AgentFloorTranslate = (key, vars) => this._t(key, vars);
  private _haFurnitureWorkstationApi: number | null = null;
  private _haVacuumDockRestartApi: number | null = null;
  private _haVacuumHistoryApi: number | null = null;
  private _haDeviceHistoryApi: number | null = null;
  private readonly _radarLive = new RadarLiveController(this);
  private _decorAssetSyncToken = 0;
  private _alignDialog: OptimizePlansDialogState | null = null;

  private _settingsDialog: {
    colors: FillColors;
    showRoomTooltip: boolean; showLqi: import('./signal-visibility').SignalVisibility; deviceBattery: import('./device-battery-settings').DeviceBatteryMode; zigbeeTopology: import('./zigbee-topology-settings').ZigbeeTopologySettings; radarShowLive: boolean; volumetricView: boolean; centerSummary: boolean; externalScreens?: unknown; busy: boolean;
  } | null = null;
  private _pdfDialog = false;
  private _supportDialog: SupportDialogState | null = null;
  private _catalogAboutOpen = false;
  private _backupExportDialog: import('./backup-archive-client').BackupExportState | null = null;
  public readonly _backupImportIntent = new BackupImportIntent();
  private _backupImportDialog: {
    filename: string; size: number; token: string; preview: any;
    expectedConfigRev: number; expectedLayoutRev: number;
    duplicatePolicy: 'skip' | 'virtual'; confirmMissing: boolean;
    busy: boolean; error: string; diagnostic?: import('./plan-object-deeplink').PlanGeometryDiagnostic;
  } | null = null;
  /** Wedge memo: recomputed only when (azimuth, elevation, north, cfg rev) change (docs/SUN.md). */
  private _sunRaysCache: { key: string; rays: SunRay[]; rims: number[][][][] } | null = null;
  private _isoSunCache: { key: string; openings: readonly import('./iso-openings').IsoOpeningBasis[];
    beams: import('./iso-sun').IsoSunLight[] } | null = null;
  /** Browser-local fallback lifecycle; real sun updates arrive through hass. */
  private _dayCycleTimer = 0;
  private _dayCycleClockKey = '';
  private _importDialog: { floors: (FloorInfo & { checked: boolean })[] } | null = null;
  private _importQueue: string[] = []; // floor titles still to create
  private _importTotal = 0;
  private _rulesCompiledSrc = '';
  private _rulesCompiled: CompiledIconRule[] | undefined;

  private _infoCard: DevItem | null = null;
  /** Native HA more-info last opened by this card, for disabled mid-dialog cleanup. */
  private _nativeMoreInfoEntity: string | null = null;
  private _spaceDialog: SpaceDialogState | null = null;
  private _keyHandler = (e: KeyboardEvent) => this._onKey(e);
  private _editorModifierHandler = (e: KeyboardEvent) => {
    this._editorRuntime?._deviceContactKey(e);
    this._editorRuntime?._decorRotationKey(e);
  };
  /** DEV-B703-03 warm re-mount: the dead instance's viewport, and the two
   *  flags that keep the restore from being undone (the server load's centred
   *  _restoreZoom) or applied twice (the dialog revival). */
  private _warmVp: WarmViewport | null = null;
  private _warmVpArmed = false;
  private _warmViewportPending: 'adopt' | 'projection' | null = null;
  private _warmCameraAdopted = false;
  private _recoveryViewport: (KioskViewport & { key: string }) | null = null;
  private _recoveryViewportTaken = false;
  private _warmLongReturn = false;
  private _warmRevivePending = false;
  private _warmReviveTimer?: number;
  /** AUD-159B1-01: this instance's identity in the memo — its generation, the
   *  key it settled under and the slot (card placement) it owns. */
  private _warmGen = ++warmGen;
  private _warmKey: string | null = null;
  private _warmSlot: WarmEntry | null = null;
  private _hashApplied = false;
  private _navApplied = false; // the saved space was restored (or the user navigated)
  private _labs: LabsSnapshot = { alpha: false, active: Object.freeze([]), space: '' };
  private _labsUnsub?: () => void;
  private _isoEnabledSeen = false; private _projectionShown: 'flat' | 'iso' | null = null; private _isoLightFloors: ReadonlySet<string> | null = null; private readonly _isoFirstFrame = new IsoFirstFrameState(); // #649/#654
  private _renderProjection: 'flat' | 'iso' = 'flat';
  // ---- kiosk (wall device) mode ----
  private _kioskScale: { icon: number; font: number } = { icon: 1, font: 1 }; private _kioskDialog = false;
  private _summary?: import('./summary-panel-runtime-loaded').LoadedSummaryPanelRuntime;
  private _screenReference: ScreenCameraTarget | null = null;
  private _screenReferenceKey = '';
  private _screenSummaryVisible = false;
  /** The panel the reference was taken beside. */
  private _screenPanel: Parameters<typeof screenFreeArea>[2] = null;
  private _screenReferencePending = false;
  private _screenFitRequest: 'fit' | 'home' | 'double-tap' | null = null;
  private _screenCameraTransition = false;
  /** Reference/layout changes are presentation, not a new saved user zoom. */
  private _screenCameraAutomatic = false;
  private _screenRecoveredCamera = false;
  private _screenRestoreZoom: number | null = null;
  private get _hasScreenProfile(): boolean { return this._kiosk && this._externalScreen.profile !== undefined; }
  /** Profiles own their explicit false as well as true. A bare kiosk keeps its
   * existing camera; the installation switch is only for ordinary View. */
  private get _centerSummary(): boolean {
    if (!this.planHost.capabilities.summary) return false;
    return this._hasScreenProfile ? this._externalScreen.center_summary === true
      : !this._kiosk && this._settings.center_summary === true;
  }
  private get _usesScreenCamera(): boolean {
    return this._mode === 'view' && (this._hasScreenProfile || this._centerSummary);
  }
  private get _screenAtReference(): boolean | undefined {
    if (!this._hasScreenProfile) return undefined;
    return !!this._view && !!this._screenReference && !this._screenReferencePending
      && onScreenReference({ zoom: this._zoom, viewBox: this._view }, this._screenReference,
        this._cameraTransition.active || this._pointers.size > 0 || !!this._pinchStart || !!this._panStart);
  }
  private get _zoomBadge(): { percent: number; hidden: boolean } {
    if(this._plan3dHost?.freeCamera)return {percent:100,hidden:true};
    // The fixed raster box is an implementation detail; show the physical
    // camera of the presented stage, including the retained frame(to).
    const visual = this._modeTransitionVisual;
    const camera = visual ? this._physicalCamera(visual.viewport, visual.stageWidth, visual.stageHeight) : this._cameraState();
    if (this._usesScreenCamera && this._screenReference) {
      return screenZoomBadge(camera, this._screenReference);
    }
    const percent = Math.round(camera.zoom * 100);
    return { percent, hidden: percent <= 100 };
  }
  private get _effectiveCycle(): number {
    return this._kiosk && !this._hasFixedFloor && this._model.length > 1
      ? Math.max(0, this._kioskCycle) : 0;
  }
  /** A URL profile leads the panel; in a card its own explicit option leads the profile. */
  private get _kioskCycle(): number {
    const own = this._config?.cycle, screen = this._externalScreen.cycle;
    return Number(this.panelHost ? screen ?? own : own ?? screen) || 0;
  }

  /** One reference owner. State values never enter the geometry key. */
  private _syncScreenCamera(): void {
    if (this._warmVp && (this._warmViewportPending || this._floorPassive || this._floorPreparation?.pending)) return;
    if (!this._usesScreenCamera) {
      // Editor handoff owns its world camera. Retain the View reference so
      // returning from an editor does not look like a fresh opening fit.
      if (this._mode !== 'view' && this._centerSummary) return;
      this._screenReference = null; this._screenReferenceKey = ''; this._screenReferencePending = false;
      this._screenSummaryVisible = false;
      this._screenFitRequest = null; this._screenRecoveredCamera = false; this._screenRestoreZoom = null; return;
    }
    const stage = this._stageEl;
    if (!stage?.clientWidth || !stage.clientHeight || this._modeTransitionBusy) return;
    if (!this._summary && !this._viewRuntimes.summary.unavailable) return;
    const explicit = this._screenFitRequest;
    const geometry = this._summary?.screenGeometry(this._screenReferencePending || !!explicit)
      ?? (this._viewRuntimes.summary.unavailable ? { key: 'unavailable', panel: null } : null);
    if (!geometry) return;
    const size: [number, number] = [stage.clientWidth, stage.clientHeight];
    const vb = this._baseVb(), display = this._displayBase(vb), screen = this._externalScreen;
    const key = JSON.stringify([screen, this._centerSummary, this._space, this._rotation, vb, display, size, geometry.key]);
    if (!explicit && !this._screenReferencePending && key === this._screenReferenceKey) return;
    const locked = this._cameraLocked;
    // The lock can arrive while someone is looking elsewhere: go back first.
    if (locked) {
      this._clearRoomFocus(true);
      if (this._plan3dHost?.freeCamera) this._plan3dHost.resetFree();
    }
    const previous = this._screenReference, current = this._cameraState();
    if (!previous && !this._view && !this._hasScreenProfile && this._screenRestoreZoom === null) {
      // Cached geometry may paint before config/get returns. Preserve HP-1551's
      // saved scalar on that first camera as well as on authoritative restore.
      const saved = Number(this._savedCardViewport()?.zoom ?? this._zoomBySpace[this._space]);
      if (Number.isFinite(saved) && saved > 0) this._screenRestoreZoom = saved;
    }
    const fullReference = !previous && !this._hasScreenProfile
      ? screenCameraTarget(vb, display, this._sceneRotation, size, screenFreeArea(...size, null), 1, this._sceneDepthScale) : null;
    // A rapid panel reversal still owns automatic centring. The visible
    // intermediate frame is not a manual pan away from the reference.
    const followingSummary = this._screenCameraTransition && this._screenCameraAutomatic
      && this._cameraTransition.active && this._pointers.size === 0 && !this._panStart && !this._pinchStart;
    const animateSummary = !!previous && this._centerSummary
      && this._screenSummaryVisible !== !!geometry.panel && !this._screenReferencePending
      && this._screenRestoreZoom === null;
    const follow = locked || !this._screenRecoveredCamera && (followingSummary || this._screenReferencePending
      || (!previous && (this._hasScreenProfile || !this._view || !!fullReference && onScreenReference(current, fullReference)))
      || !!previous && onScreenReference(current, previous,
      this._cameraTransition.active || this._pointers.size > 0));
    const free = screenFreeArea(...size, this._centerSummary ? geometry.panel : null);
    const reference = screenCameraTarget(vb, display, this._sceneRotation, size, free, this._hasScreenProfile ? screen.zoom ?? 1 : 1, this._sceneDepthScale);
    if (!reference) return;
    if (!explicit && key !== this._screenReferenceKey) this._doubleFitReturn = null;
    this._screenReference = reference; this._screenReferenceKey = key;
    this._screenSummaryVisible = !!geometry.panel; this._screenPanel = geometry.panel;
    this._screenRecoveredCamera = false;
    this._screenReferencePending = false; this._screenFitRequest = null;
    this._lastValidStageSize = size;
    if (follow || explicit) {
      // Fit all lands on the reference too: the profile's own scale, or 100% without one (#2125).
      const target = !explicit && this._screenRestoreZoom !== null
        ? screenCameraTarget(vb, display, this._sceneRotation, size, free,
          this._screenRestoreZoom / reference.camera.zoom * (this._hasScreenProfile ? screen.zoom ?? 1 : 1),
          this._sceneDepthScale)! : reference;
      if (explicit === 'double-tap' && this._doubleFitReturn?.kind === 'viewport') {
        const bookmark = this._doubleFitReturn;
        this._doubleFitReturn = sameCameraState(bookmark.previous, target.camera)
          ? null : { ...bookmark, fitted: target.camera };
      }
      this._cancelCameraTransition(false);
      this._screenCameraTransition = true;
      this._screenCameraAutomatic = !explicit || this._hasScreenProfile;
      const duration = explicit ? CAMERA_FIT_MS : animateSummary
        ? geometry.panel ? controlMotion.appear.duration : controlMotion.leave.duration : 0;
      const center = !explicit && this._screenRestoreZoom !== null ? this._savedCardViewport()?.center : undefined;
      if (!this._startCameraTransition(this._centerSavedViewport(target.camera, target.fit, center),
        target.fit, explicit ?? 'fit', duration)) {
        this._screenCameraTransition = false; this._screenCameraAutomatic = false;
        // At 100% the profile view equals the implicit default one. Own it, or
        // the card never counts as standing at its reference (floor swipe).
        if (this._hasScreenProfile && !this._view && !this._cameraTransition.active) this._view = { ...target.camera.viewBox };
        if (explicit && !this._hasScreenProfile && this._cardViewport.addressed && !this._cameraTransition.active) this._saveZoom();
      }
    } else if (previous) {
      // The reference can belong to the previous projection. Decode the
      // camera already adopted for this frame, never its old fit-width ratio.
      const frame = this._projectionViewFrame();
      const physical = physicalViewCamera(current.viewBox, current.zoom, this._viewFrame ?? frame);
      const camera = canonicalPhysicalCamera(physical, {...frame, size});
      this._cancelCameraTransition(false); this._zoom = camera.zoom; this._view = camera.viewBox;
    }
    this._screenRestoreZoom = null;
    this.requestUpdate();
  }

  private _resetProfileCamera(reason?: 'fit' | 'home' | 'double-tap'): void {
    this._navigation3d?.resetFree();
    if (this._profileViewport) this._cardViewport.clear(this._space, this._desiredProjection);
    this._restoreScreenReference();
    this._screenFitRequest = reason ?? null;
  }

  private _restoreScreenReference(): void {
    this._clearRoomFocus(true); this._cancelCameraTransition(false);
    this._showFar = true; this._frame = null; this._screenReferencePending = true;
    this._screenRecoveredCamera = false;
    this._screenRestoreZoom = null;
    this._screenFitRequest = null;
    // The first camera is part of startup; continuity protects an already
    // complete scene during later profile changes and explicit fits.
    if (this._continuity.hasCompleteFrame) this._beginContinuityCandidate('screen-reference', true);
    this.requestUpdate();
  }
  private readonly _viewRuntimes = new ViewRuntimes(this as unknown as ViewRuntimeHost);
  /**
   * Previous entity states + the short event/terminal-transition window for
   * every marker. The map lives outside Lit state: hass ticks update it, one
   * timer repaints when the 3.3 s window closes, and the generation bit forces
   * a CSS event animation to restart on a rapid retrigger.
   */
  private _activityRt = new Map<string, FiniteActivityRuntime>();
  /** live-vacuum runtime per marker: RAW robot coords (matrix applied at render) */
  private _vacRt = new Map<string, LocalVacuumPath & {
    lastKey: string; lastTs: number; moving: boolean; unavailable?: boolean; jump: boolean; gap: boolean;
    mapKey: string; endedTs: number; lastPos: VacPt | null; livePending?: VacuumLivePending }>();
  /** view signature of the previous vacuum render: a changed view (zoom, pan,
      space switch) or a tab return must TELEPORT the puck — animating left/top
      through a viewport change reads as «едет через весь план» (owner). */
  private _vacViewKey = '';
  private _vacRaf = 0;
  /** server-recorded runs per marker: {current, previous} in raw robot coords */
  private _vacSrvTrails: VacuumServerBook = {};
  private _vacTrailFormat = 1;
  private _vacGeometryCache = new VacuumPathGeometryCache();
  private readonly _vacHistory = new VacuumHistory(this as unknown as VacuumHistoryHost);
  private _unsubTrail?: () => void;
  private _vacJumpOnce = false;
  private _continuity = this._newContinuityController();
  private _continuityHistory: import('./visual-continuity').ContinuityTraceEvent[] = [];
  private _continuityUnsub?: () => void;
  private _languageFailureUnsub?: () => void;
  private _continuityEpoch = 0;
  private _continuityDataReady = true;
  private _continuityDisposed = false;
  private _renderSnapshotAt = Date.now();
  private _hassSequence = 0;
  private _visibleDeviceSnapshot: RenderDeviceSnapshot | null = null;
  private _candidateDeviceSnapshot: RenderDeviceSnapshot | null = null;
  /** Memo keys must follow the layout actually painted by a held snapshot,
   * rather than the newer adopted layout whose capture is still pending. */
  private readonly _snapshotLayouts = new WeakMap<RenderDeviceSnapshot, DeviceLayout>();
  private _stagedToken = -1;
  private _capturedSeq = -1;
  private _capturedSnapshotDemand = '';
  private _capturedSnapshotDevices: readonly DevItem[] | null = null;
  private _capturedSnapshotLayout: Record<string, { x: number; y: number; s?: string; k?: number }> | null = null;
  private _capturedSnapshotActivity = '';
  private _capturedSnapshotConfigEpoch = -1;
  private _capturedSnapshotVirtual = '';
  private _capturedSnapshotTrails: VacuumServerBook | null = null;
  private _capturedSnapshotTrailFormat = 0;
  private _lastValidStageSize: [number, number] | null = null;
  private _gestureStage: { rect: DOMRect; width: number; height: number } | null = null;
  private _gestureHover: PointerEvent | WheelEvent | null = null;
  private _nativeHoverPointer: PointerEvent | null = null;

  private get _cameraGestureActive(): boolean {
    return this._cameraTransition.active || this._panLock === 'pan' || !!this._pinchStart
      || this._navigation3d?.routeMotionActive === true;
  }

  private _deferCameraHover(event: PointerEvent): boolean {
    if (!this._cameraGestureActive) return false;
    if (event.pointerType === 'mouse') this._gestureHover = event;
    return true;
  }

  private _resumeCameraHover(): void {
    if (this._navigation3d?.routeMotionActive) return;
    const pointer = this._gestureHover;
    this._gestureHover = null;
    this._invalidateDeviceHitGeometry();
    if (!pointer || this._mode !== 'view') return;
    void this.updateComplete.then(() => {
      if (!this.isConnected || this._cameraGestureActive || this._mode !== 'view') return;
      const device = this._navigation3d ? this._nativeDeviceAt(pointer.clientX, pointer.clientY)
        : this._deviceHitOwnerAt(pointer.clientX, pointer.clientY);
      if (device) this._showDeviceTip(pointer, device);
      else if (this._navigation3d) this._clearPointerHover();
    });
  }
  private _pendingRefitSize: [number, number] | null = null;
  private _refitRaf = 0;

  private _newContinuityController(): VisualContinuityController {
    return new VisualContinuityController(() => {
      this._resumeSettling = this._continuity.state !== 'steady';
      this._continuityEpoch++;
      if (this.isConnected) this.requestUpdate();
    });
  }

  private _flushDepartingViewport(): void {
    if (!this._cardViewport.addressed || this._modeTransitionBusy) return;
    const navigation = this._navigation3d;
    const free = navigation?.freeCamera;
    navigation?.flushPendingPose();
    if (this._viewportGestureDirty && !free) this._saveZoom();
  }

  private _pageVisibility = (signal: PageVisibilitySignal): void => {
    if (this._routeDepartureHandled && signal.kind !== 'hidden') return;
    if (this._desiredProjection === 'iso' && signal.kind !== 'hidden')
      this._continuity.note(`3d-${signal.kind}`, { hiddenFor: signal.hiddenFor, persisted: signal.persisted });
    this._continuity.visibility(signal);
    this._viewRuntimes.visibility(signal.kind === 'hidden');
    this._dayCycleVisibility(signal); this._summary?.visibility(signal.kind);
    if (signal.kind === 'hidden') {
      this._flushDepartingViewport();
      for (const runtime of this._activityRt.values()) clearTimeout(runtime.timer);
      this._activityRt.clear();
      this._vacHistory.suspend();
      this._abandonViewInput();
      this._cancelDeviceDrag();
      if (this._vacRaf) { cancelAnimationFrame(this._vacRaf); this._vacRaf = 0; }
      this._radarLive.stop();
      this._editorRuntime?._cancelRadarSetup();
      this._clearRoomFocus(true);
      this._clearTransientHover(true);
      this._cancelDevicePressFeedback();
      this._cancelCameraTransition(true);
      if (this._modeTransitionPreparing) {
        // There is no measured controller endpoint to commit yet. Keep the
        // already queued measurement but force its synchronous atomic path;
        // cancelling here would expose target chrome with the old camera.
        this._modeTransitionForceAtomic = true;
      } else {
        this._cancelModeTransition(true);
      }
      if (this.panelHost && this._mode === 'view' && this._desiredProjection === 'iso') this._warmSnapshot();
      return;
    }
    if (this._revalidatingCoordinates) void this._coordinateLock.recheck();
    this._resumePlanModelViews();
    this._vacJumpOnce = true;
    if (this._hiddenRenderDeferred) {
      this._hiddenRenderDeferred = false;
      this._renderLife.retireHass();
      for (const [name, previous] of this._hiddenRenderChanges) super.requestUpdate(name, previous);
      this._hiddenRenderChanges.clear();
      this._driverRevision = -1; this._intakePlanEnvironment();
      super.requestUpdate('planEnvironmentRevision', undefined, { hasChanged: () => true });
    }
    if (!this._vacRaf && this.renderRoot.querySelector('.vactrail line.tip')) this._vacRafLoop();
    this._syncRadarLive();
    if (!signal.long) {
      const now = Date.now();
      let expired = false;
      for (const runtime of this._activityRt.values()) {
        if (!runtime.flashKind || (runtime.expiresAt || runtime.flashTs + ACTIVITY_WINDOW_MS) > now) continue;
        runtime.flashTs = 0;
        runtime.flashKind = null;
        runtime.expiresAt = 0;
        expired = true;
      }
      if (expired) this.requestUpdate();
      return; // preserve hover and the completed visual frame
    }
    // A long sleep may have frozen activity clocks. Recompute them as
    // one candidate without clearing the currently visible hover or frame,
    // and revalidate config+layout as one structural pair.
    if (Date.now() - this._renderSnapshotAt > 1000) this._continuity.note('device-snapshot-stale');
    this._continuityDataReady = false;
    this._resumeSettling = true;
    if (!this._loading) void this._loadFromServer();
    else this.requestUpdate();
  };
  private _resumeSettling = false;
  private _viewportInvalidAt = 0;
  private readonly _kioskNavigation = new KioskSpaceNavigation(() => this.requestUpdate());
  /** #813 F11: the empty-stage hold; firing ends the stage gesture, then opens the dialog. */
  private readonly _kioskHold = new KioskHoldGesture((pointerId) => {
    this._touchClickGuard.interruptForModal(pointerId);
    this._suppressClick = false; // transfer the old tail to the event-owned modal barrier (#831)
    this._interruptViewGesture(pointerId, this._stageEl);
    this._kioskDialog = true;
  });
  /** #813: a window that loses focus mid-press may never deliver its release. */
  private readonly _onWindowBlur = (event: Event): void => {
    if (event.type === 'pagehide') this._flushDepartingViewport();
    this._kioskNavigation.reset();
    ++this._viewDeviceMenuRequest;
    if (this._furnTouchPending) this._editorRuntime?._clearFurniturePreview();
    if (this._mode === 'view') {
      this._touchClickGuard.interrupt();
      this._interruptViewGesture();
      this._holdFired = false;
      return;
    }
    if (this._touchContacts.size) {
      this._editorRuntime?.cancelTouchLabelGestures();
      this._abandonViewInput();
    }
    if (this._cancelDeviceDrag()) return;
    if (this._pointers.size || this._kioskHold.pointerId !== null) this._interruptViewGesture();
  };
  private readonly _onViewPointerTerminal = (event: PointerEvent): void => {
    this._kioskNavigation.release(event.pointerId);
    this._viewHold.cancel(event.pointerId);
    // A mouse may release outside the marker, stage or this card. Inside-card
    // terminals keep their existing capture route and must be consumed once.
    if (!event.composedPath().includes(this) && this._touchClickGuard.hasPointer(event.pointerId)) {
      this._guardTouchGesture(event);
    }
    if (!event.composedPath().includes(this) && (this._navigation3d || this._drawingPanPointer === event.pointerId)
        && this._pointers.has(event.pointerId))
      this._stagePointerCancel(event);
  };
  private _cyclePausedUntil = 0;
  private readonly _kioskCarousel = new KioskCarousel({
    state: () => ({ connected: this.isConnected,
      intervalMs: this._effectiveCycle * 1000,
      idleMs: this._kiosk ? (this._externalScreen.idle ?? 0) * 1000 : 0,
      pausedUntil: this._cyclePausedUntil,
      ...cardInteractionIdleSnapshot(this as unknown as VersionRecoveryCardPort),
    }),
    pause: (until, interaction) => {
      this._cyclePausedUntil = until;
      const profile = this._profileViewport;
      if (!interaction || !profile?.enabled || !profile.idle || profile.space !== this._space) return;
      const saved = this._savedCardViewport();
      if (saved?.profile) this._cardViewport.set(this._space, this._desiredProjection,
        { ...saved, profile: { ...saved.profile, lastActivity: until - profile.idle } });
    },
    fitAll: () => {
      if (this._hasScreenProfile) this._resetProfileCamera();
      else { this._navigation3d?.resetFree(); this._fitAll(); }
    },
    advance: () => this._cycleTick(),
  });
  private _kioskInteraction = (event: Event): void => {
    // Hover is frequent and must not fingerprint the config or reveal controls.
    if (event.type === 'pointermove' && !this._kioskNavigation.ownsPointer((event as PointerEvent).pointerId)) return;
    if (this._kiosk && event.composedPath().some((node) => node instanceof Element
      && node.matches('.stage, hp-dialog, hp-confirm')) && event.type !== 'pointermove') this._kioskCarousel.interact();
    this._kioskNavigation.sync(this._kioskNavigationEnabled);
    if (event.composedPath().some(node => node instanceof Element && node.matches('.stage')))
      this._kioskNavigation.interact(event as PointerEvent);
  };
  private _swipeStart: SpaceSwipePointerStart | null = null;

  /** Live tab reorder: which tab is held, where it started, where it would land. */
  private _tabDrag: {
    id: string; pointerId: number; x: number; y: number; moved: boolean;
    targetId: string | null; placement: 'before' | 'after' | null;
  } | null = null;

  /** Window-level release handler while a tab is held; see _tabPointerDown. */
  private _tabDragRelease: ((event: PointerEvent) => void) | null = null;
  private _tabSuppressClick = false;
  private _tabSuppressClickTimer?: number;

  /** The positional-`floor` warning is worth saying once, not on every drop. */
  private _tabOrderWarned = false;
  private get _viewOverride(): 'flat' | 'iso' | undefined {
    const own = this.panelHost ? undefined : this._config?.view;
    const view = validPlanView(own) ? own : this._externalScreen.view;
    return validPlanView(view) ? view : undefined;
  }

  private get _isoEnabled(): boolean {
    if (this._editorSessions.session || this._editorSessions.opening) return true;
    const view = this._viewOverride;
    return view === undefined ? volumetricViewOf(this._settings) : view === 'iso';
  }

  private get _canToggle3dView(): boolean {
    return this._canEdit && !this._kiosk && !this._editorSessions.session && this._viewOverride === undefined;
  }

  private _view3dWriting = false;
  private async _toggle3dView(): Promise<void> {
    const cfg = this._serverCfg;
    if (!cfg || !this._canToggle3dView || this._view3dWriting || this._modeTransitionBusy) return;
    const settings = { ...cfg.settings };
    if (volumetricViewOf(settings)) delete settings.volumetric_view;
    else settings.volumetric_view = true;
    const next = { ...cfg, settings };
    const attempt = this._adoption.beginOptimistic(cfg, next);
    const showToast = this._captureToast();
    this._view3dWriting = true;
    this._adoption.stageLocalConfig(next);
    this._cfgEpoch++;
    this.requestUpdate();
    try { await this._writeConfig(attempt, showToast); }
    catch (error) {
      this._rollbackOptimistic(attempt);
      showToast(this._t('toast.error', { err:this._errText(error) }), 'toast.error');
    } finally { this._view3dWriting = false; this.requestUpdate(); }
  }

  private readonly _furnitureVolumeObserver = ((owner: HouseplanCard) => ({
    get isConnected() { return owner.isConnected; },
    requestUpdate() {
      owner._isoProjectionSnapshot = null;
      if (owner.isConnected) owner.requestUpdate();
    },
  }))(this);
  private get _needsFurnitureVolume(): boolean {
    if (this._mode !== 'view' || !this._isoEnabled) return false;
    const display = this._spaceDisplayForRender();
    return display.showBorders && this._shownDecor(display.hideDecor).some(item => item.kind === 'furniture');
  }
  private _furnitureVolumePending(): boolean {
    if (!this._needsFurnitureVolume) return false;
    void FURNITURE_VOLUME_RUNTIME.ensure(this._furnitureVolumeObserver);
    return FURNITURE_VOLUME_RUNTIME.state() === 'pending';
  }

  private get _desiredProjection(): 'flat' | 'iso' {
    return this._mode === 'view' && this._isoEnabled && this._spaceDisplayForRender().showBorders ? 'iso' : 'flat';
  }

  private _instantProjectionFit: { projection: 'flat' | 'iso'; space: string; authority: PlanHost['authorityKey'] } | null = null;

  private _viewPlane: ViewPlane = null;
  private _viewPlaneKnown = false;
  private _viewFrame: ProjectionViewFrame | null = null;
  private _viewFrameSpace = '';

  private get _presentedPreviewFit() {
    const startup = this._startupStyle?.value;
    return this._floorPassive ? (!startup?.remote ? startup?.fit : undefined) ?? this._floorPreparation?.preview?.fit ?? null : null;
  }

  private _presentedViewPlane(projection: 'flat'|'iso' = this._renderProjection): ViewPlane {
    return presentedViewPlane(this._presentedPreviewFit,this._spaceDisplayForRender().showBorders,
      projection === 'iso' ? this._renderIsoScene?.camera ?? null : null);
  }

  private _projectionViewFrame(plane?: ViewPlane): ProjectionViewFrame {
    const preview = this._presentedPreviewFit;
    const projection = preview?.projection ?? this._effectiveProjection();
    const base = preview ? [...preview.base] : this._baseVb();
    const activePlane = plane === undefined ? this._presentedViewPlane(projection) : plane;
    const rotation = preview ? planRotationForProjection(preview.rotation, preview.projection) : this._rotationForProjection(projection);
    const size = this._modeSceneSize ?? this._lastValidStageSize
      ?? [this._view?.w || 1, this._view?.h || 1] as const;
    return {base: [...base], display: {...(preview?.display ?? this._displayBase(base))}, rotation,
      plane: activePlane?.rotDeg === isoCameraFor(rotation).rotDeg ? activePlane : activePlane ? isoCameraFor(rotation) : null, size: [...size]};
  }

  /** The zero-quarter viewport and plan XY no longer share their centre. */
  private _logicalViewCenter(): { x: number; y: number } | null {
    if (!this._view) return null;
    const camera = physicalViewCamera(this._view, this._zoom,
      this._viewFrame ?? this._projectionViewFrame(this._viewPlane));
    return {x: camera.centerX, y: camera.centerY};
  }

  /** The camera was just encoded for this stage. The next change of plane must
   * decode it with the same size, not with the one painted before. */
  private _frameCamera(): void {
    // The first 3D frame holds the painted layout: the stage takes its size only after it.
    this._heldCamera = this._mode === 'view'
      && this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime) ? this._physicalViewport() : null;
    const frame = this._lastValidStageSize
      && acceptedViewFrame(this._view, this._projectionViewFrame(), this._lastValidStageSize);
    if (!frame) return;
    this._viewFrame = frame; this._viewFrameSpace = this._space;
    this._viewPlane = frame.plane; this._viewPlaneKnown = true;
  }

  private _adoptViewPlane(plane: ViewPlane): void {
    const pixels = this._modeSceneSize ?? this._lastValidStageSize
      ?? (this._viewPlaneKnown ? this._viewFrame?.size : null);
    const target = acceptedViewFrame(this._view,this._projectionViewFrame(plane),pixels);
    if (target && this._viewPlaneKnown && this._view && this._viewFrame
      && this._viewFrameSpace === this._space && shouldRebaseViewFrame(this._viewFrame, target)) {
      // A mode handoff already owns the physical camera. Do not reinterpret
      // its newly encoded destination as the outgoing projection a second time.
      const camera = this._modeTransitionVisual?.viewport
        ?? physicalViewCamera(this._view, this._zoom, this._viewFrame);
      const next = canonicalPhysicalCamera(camera, target);
      this._view = next.viewBox;
      // A passive cache preview can have a different fit reference for the
      // same painted rectangle. Keep the adopted warm zoom through that
      // handoff while the saved viewport still matches the displayed one.
      // Once the new floor is authoritative, the saved zoom is relative to
      // the old fit. Keeping it would shrink the view about the old centre
      // when the restored editor's measured stage reconciles its aspect.
      const warm = this._warmCameraAdopted ? this._warmVp : null;
      this._zoom = this._floorPassive && warm && warmCameraUnchanged(next.viewBox, warm)
        ? warm.zoom : next.zoom;
    }
    this._viewPlane = plane; this._viewPlaneKnown = !!target;
    this._viewFrame = target; this._viewFrameSpace = this._space;
  }

  private _restoreOpeningPerspective(scene: IsoRenderScene, size: readonly [number, number]): void {
    if (!scene.camera.perspective || this._warmCameraAdopted || this._usesScreenCamera || this._recoveryViewport
      || this._floorRestoreZoom === true || this._modeTransitionBusy
      || (this._viewFrameSpace === this._space && this._viewFrame?.plane?.perspective)
      || (this._loadOk && !this._booting && this._continuity.hasCompleteFrame)) return;
    const saved = this._savedCardViewport('iso');
    if (!saved || saved.pose) return;
    const fit = fitView(this._baseVb('iso', scene), size[0] / size[1]);
    const zoom = this._boundedZoom(saved.zoom);
    const camera = this._centerSavedViewport({
      zoom, viewBox: { x: fit.x, y: fit.y, w: fit.w / zoom, h: fit.h / zoom },
    }, fit, saved.center);
    // The persistent centre is already in this presentation. Never decode
    // it using a temporary Flat camera or a provisional fit packet.
    this._view = camera.viewBox; this._zoom = camera.zoom;
    this._viewPlaneKnown = false;
  }

  /** Re-read the normalized zoom after retaining screen width on a new plane. */
  private _rezoom(): void {
    const v = this._view;
    const z = v ? fitView(this._baseVb(), v.w / v.h).w / v.w : 0;
    if (Number.isFinite(z) && z > 0) this._zoom = z;
  }

  private _requestProjectionFit(projection: 'flat' | 'iso'): void {
    this._instantProjectionFit = { projection, space: this._space, authority: this.planHost.authorityKey };
  }

  /** An interrupted change between 2D and 3D still owes a whole plan its fit. */
  private _interruptProjectionFit(): void {
    if (this._modeProjectionFitted) this._requestProjectionFit(this._desiredProjection);
    this._modeProjectionFitted = false;
  }

  private _convertProjectionView(from: 'flat' | 'iso', to: 'flat' | 'iso'): void {
    if (this._recoveryViewport && this._restoreKioskViewport()) {
      // The one-shot memo is already encoded for the destination presentation,
      // not the temporary Flat shell used while its runtime was loading. Adopt
      // that trusted camera once; neither rebase it from Flat nor cold-fit it.
      this._viewPlaneKnown = false; this._viewFrame = null;
      this._adoptViewPlane(this._presentedViewPlane(to));
      this.requestUpdate();
      return;
    }
    const fitted = from !== to && this._projectionShown === from && (!!this._sessionReturn || this._cameraFitted());
    this._adoptViewPlane(this._presentedViewPlane(to));
    if (from === to) {
      // The session had no 3D to show, so there is no change of projection to take its return.
      // A change still under way takes it in its own middle.
      if (this._sessionReturn && this._lastValidStageSize && !this._modeProjectionFitted) {
        const back = this._takeSessionReturn() ?? this._fittedViewport(...this._lastValidStageSize);
        const camera = back && this._physicalCamera(back, ...this._lastValidStageSize);
        if (camera) { this._view = camera.viewBox; this._zoom = camera.zoom; }
      }
      return;
    }
    // Intake can discover the requested projection after a warm camera has
    // already been restored in that destination. It is not a second cold fit.
    if (this._warmCameraAdopted && this._view && this._projectionShown === to) return;
    this._clearRoomFocus(true);
    // A structural change: a running camera tween stops on its presented frame.
    this._cancelCameraTransition(false);
    if (this._hasIndependentViewCamera() && this._savedCardViewport(to)) {
      this._requestProjectionFit(to);
      this.requestUpdate();
      return;
    }
    // The requested projection may already be reported as effective while its
    // floor is being prepared. Never fit the temporary square in its place.
    const pending = fitted && (!this._ensureFloorPreparation() || (to === 'iso' && !this._renderIsoScene));
    if (pending) this._requestProjectionFit(to);
    // Only a camera that was on screen is kept; a cold 2.5D start opens home.
    const fit = fitted && !pending && this._lastValidStageSize
      ? this._takeSessionReturn() ?? this._fittedViewport(...this._lastValidStageSize) : null;
    if (fit) {
      const camera = this._physicalCamera(fit, ...this._lastValidStageSize!);
      this._view = camera.viewBox; this._zoom = camera.zoom;
    } else if (this._projectionShown === from) this._rezoom();
    else {
      // A missing stage or a measured-but-veiled Flat shell is not a user's
      // physical camera. Let the existing restore/refit owner take the first
      // real size and the saved per-space zoom, not square fallback bounds or
      // the interim plane's re-encoded scale (#1469).
      this._view = null;
      this._restoreZoom();
    }
    // The prepared frame will publish its own viewport. Do not retain an
    // intermediate camera against the temporary destination's basis.
    if (!pending) this._warmPatch({ vp: this._warmViewportState() });
    this.requestUpdate();
  }

  public _modeCarriesProjection(): void { this._syncVolumetricSetting(true); }

  /** #649: saving General settings (or a server push) flips the whole View without a reload. */
  private _syncVolumetricSetting(carried = false): void {
    const enabled = this._isoEnabled;
    if (enabled === this._isoEnabledSeen) return;
    this._isoEnabledSeen = enabled;
    if (this._instantProjectionFit?.projection !== this._desiredProjection)
      this._instantProjectionFit = null;
    const from = this._renderProjection;
    if (enabled) {
      void this._ensureIsoSceneRuntime();
      const retry = this._isoSceneKey();
      if (retry) this._isoFallback.delete(retry);
      this._isoFallback.delete(`${this._space}|no-borders`); this._clearIsoInvalidFallback();
    }
    this._isoProjectionSnapshot = null;
    if (carried) return;
    // The setting can change from either the header or General settings. Keep
    // the last complete scene while fading out, then let the shared handoff
    // wait for the destination's first paint before fading back in.
    // An overlay editor also changes the size of the stage. The mode presenter
    // measures the new one, with or without motion.
    const session = !!this._sessionReturn || !!this._editorSessions.session;
    if (this._mode === 'view' && from !== this._desiredProjection
      && this._projectionShown === from && this._modeProjectionScene
      && (!this._reducedMotion || session) && !document.hidden && !this._booting && this._loadOk
      && (!this._modeTransitionBusy || session) && !this._floorSwitch && !this._floorPassive
      && !this._floorPreparation?.pending && !this._spatial.recovering) {
      // An overlay editor opened or closed in the second half of the change it
      // interrupts: that change has drawn its projection, and a new one starts.
      const carried = this._modeTransitionBusy ? this._currentModeVisual('view') : null;
      const whole = !!carried && this._onModeFit(carried.viewport, from);
      if (carried) this._cancelModeTransition(false);
      this._cancelCameraTransition(false);
      // The source is declared first: whatever reads the projection from here
      // on, the fit included, must see the one still on the screen.
      this._modeProjectionSource = from;
      this._modeProjectionFitted = !!this._sessionReturn || whole || this._cameraFitted();
      const visual = carried ?? this._currentModeVisual('view');
      if (visual) {
        this._clearRoomFocus(true);
        this._clearTransientHover(true);
        this._cancelDevicePressFeedback();
        this._modeProjectionCrossing = !this._reducedMotion;
        if (this._reducedMotion) { this._modeProjectionSource = null; this._isoProjectionSnapshot = null; }
        this._modeTransitionPreparing = true;
        this._modeTransitionVisual = visual;
        this._modeTransitionTargetZoom = this._zoom;
        this._modePresenter.prepare(++this._modeTransitionRequest, visual, 'view', 360);
        return;
      }
      this._modeProjectionSource = null; this._modeProjectionFitted = false;
      this._isoProjectionSnapshot = null;
    }
    this._convertProjectionView(from, this._effectiveProjection());
  }

  private _onLabsSnapshot = (next: LabsSnapshot): void => { this._labs = next; this.requestUpdate(); };

  /** Deep-link: read `#space=<id>` from the URL (used by embedded houseplan-space-card). */
  private _hashSpace(): string {
    const hash = window.location.hash;
    return readPlanObjectHash(hash) ? '' : hashSpace(hash);
  }
  private _onHashChange = (): void => {
    if (this._agentFloor.onHashChange()) return;
    if (readPlanObjectHash(location.hash)) {
      if (this.panelHost && (this._loadOk || this._planRecoveryRequired)) this._readObjectLink();
      return;
    }
    this._objectAcceptedHash = null;
    this._objectFloorHash = false;
    ++this._objectNavigation;
    this._editorRuntime?.invalidateEditorNavigation();
    if (this._hasFixedFloor) return;
    const id = this._hashSpace();
    if (id && this._model.find((sp) => sp.id === id) && id !== this._space) {
      const requestedHash = location.hash;
      const restoreHash = `#space=${encodeURIComponent(this._space)}`;
      const resume = () => {
        if (location.hash !== restoreHash) return;
        history.replaceState(history.state, '', `${location.pathname}${location.search}${requestedHash}`);
        this._onHashChange();
      };
      // The hash changed before the confirmation. Keep URL and actual floor
      // coherent while waiting, and on Keep editing.
      history.replaceState(history.state, '', `${location.pathname}${location.search}${restoreHash}`);
      if (this._editorRuntime && !this._editorRuntime._guardDraftNavigation(resume)) return;
      if (this._wallFaceBatch) this._roomDialogCancel();
      if (this._modeEditor?.finishDrawing?.(resume) === false) return;
      history.replaceState(history.state, '', `${location.pathname}${location.search}${requestedHash}`);
      this._commitSpace(id);
      this._selId = null;
      this._path = [];
      this._clearPlanSnapHover();
      this._clearOpeningPlacement(true);
      this._tool = 'draw';
      this._activeWallChainId = null;
      this._activeWallChainPartitionIds = [];
      this._wallChainSegmentCms = [];
      this._closingWallCm = null;
      this._restoreZoom();
      this.requestUpdate();
    }
  };

  private _objectNavigation = 0;
  private _objectInitialHashRead = false;
  private _objectAcceptedHash: string | null = null;
  private _objectFloorHash = false;
  private _objectSearch: { input: string; query?: string } | null = null;

  private _matchesWarmObjectAddress(hash: string, space: string): boolean {
    const vp = this._warmVp;
    return vp?.mode === 'plan' && vp.objectAddress === hash && vp.space === space
      && this._warmSlot?.planAuthority === this.planHost.authorityKey;
  }

  private _retirePendingWarmObjectAddress(space: string): void {
    const remembered = this._warmVp?.space;
    if (this._objectInitialHashRead || !remembered || !this._matchesWarmObjectAddress(location.hash, remembered)) return;
    this._objectInitialHashRead = true;
    this._objectFloorHash = true;
    ++this._objectNavigation;
    this._writeObjectHash(planObjectHash(location.hash, space));
  }

  private _adoptWarmObjectAddress(ref: PlanObjectRef, hash: string): boolean {
    if (!this._matchesWarmObjectAddress(hash, ref.space)) return false;
    if (this._warmViewportPending === 'adopt' || this._warmModeRequest || this._floorPendingMode?.warm
      || this._pendingNavMode === 'plan' || this._warmRevivePending) return true;
    if (this._space !== ref.space || this._mode !== 'plan') return false;

    this._objectInitialHashRead = true;
    this._objectFloorHash = true;
    const properties = this._editorRuntime?.properties;
    const kind = ref.kind === 'wall' ? 'contour' : ref.kind;
    if (this._canEdit && !this._kiosk && this._tool === 'select'
      && planObjectMatches(this._serverCfg?.spaces ?? [], ref.id, ref).length === 1
      && properties?.select(kind, ref.id)) {
      this._objectAcceptedHash = hash;
      if (!this._editorSecondaryDialogBlocked) properties.openCompact(ref.id);
    } else {
      this._writeObjectHash(planObjectHash(hash, this._space));
    }
    return true;
  }

  private _readObjectLink(initial = false): void {
    const incoming = location.hash, ref = readPlanObjectHash(incoming);
    if (initial && ref && ref !== 'invalid' && this._adoptWarmObjectAddress(ref, incoming)) return;
    this._objectInitialHashRead = true;
    if (!ref) return;
    const prior = this._objectAcceptedHash ?? planObjectHash(incoming, this._space);
    this._writeObjectHash(prior);
    if (ref === 'invalid') this._showToast(this._t('object.bad_link'), 'object.bad_link');
    else this._openPlanObject(ref);
  }

  private _writeObjectHash(hash: string): void {
    if (this.panelHost && location.hash !== hash)
      history.replaceState(history.state, '', location.pathname + location.search + hash);
  }

  public _clearPlanObjectAddress(kind?: string, id?: string): void {
    const current = this._objectAcceptedHash && readPlanObjectHash(this._objectAcceptedHash);
    if (!current || current === 'invalid') return;
    if (current.space === this._space && (current.kind === 'wall' ? 'contour' : current.kind) === kind && current.id === id) return;
    this._objectAcceptedHash = null;
    this._writeObjectHash(planObjectHash(location.hash, this._space));
  }

  public _openPlanObject(ref: PlanObjectRef): void {
    const ticket = ++this._objectNavigation;
    const authority = this._configWriteGuard();
    const alive = () => this.isConnected && this._objectNavigation === ticket && authority() && this._canEdit && !this._kiosk;
    const say = (key: 'object.unavailable' | 'object.no_space' | 'object.not_found' | 'object.ambiguous' | 'object.finish_edit') =>
      this._showToast(this._t(key), key);
    if (!this._loadOk || this._planRecoveryRequired || this._hasFixedFloor || !alive()) { say('object.unavailable'); return; }
    if (!this._model.some(space => space.id === ref.space)) { say('object.no_space'); return; }
    const nav = () => {
      if (!alive()) return;
      if (this._path.length || this._activeWallChainId || this._wallFaceBatch || this._decorDraft || this._editorSecondaryDialogBlocked) {
        say('object.finish_edit'); return;
      }
      if (this._editorRuntime && !this._editorRuntime._guardPlanObjectProperties(nav, alive)) return;
      const changingSpace = this._space !== ref.space;
      if (!this._commitSpace(ref.space)) { say('object.no_space'); return; }
      if (changingSpace) this._restoreZoom();
      void this._requestMode('plan', false, false, () => {
        if (!alive() || this._space !== ref.space) return;
        this._editorRuntime?._activateMarkupTool('select');
        if (this._tool !== 'select') { say('object.finish_edit'); return; }
        this._objectFloorHash = true;
        const found = planObjectMatches(this._serverCfg?.spaces ?? [], ref.id, ref);
        const properties = this._editorRuntime?.properties, match = found[0];
        if (found.length !== 1 || !properties) {
          this._objectAcceptedHash = null;
          this._writeObjectHash(planObjectHash(location.hash, ref.space));
          say(found.length > 1 ? 'object.ambiguous' : 'object.not_found');
          this.requestUpdate();
          return;
        }
        if (!properties.select(ref.kind === 'wall' ? 'contour' : ref.kind, ref.id)) {
          say('object.finish_edit'); return;
        }
        properties.openCompact(ref.id);
        this._objectAcceptedHash = planObjectHash(location.hash, ref.space, ref);
        this._writeObjectHash(this._objectAcceptedHash);
        void this.updateComplete.then(() => {
          if (!alive() || this._space !== ref.space || this._mode !== 'plan' || this._tool !== 'select'
            || properties.identity?.objectId !== ref.id
          || properties.identity.kind !== (ref.kind === 'wall' ? 'contour' : ref.kind)) return;
          const [a, b] = planObjectEndpoints(match), view = this._viewOr(this._baseVb());
          const [[x0, y0], [x1, y1]] = [a, b].map(([x, y]) => turnPoint([x, y], this._rotation));
          const width = Math.abs(x0 - x1), height = Math.abs(y0 - y1);
          const fraction = Math.max(width / view.w, height / view.h);
          const zoom = fraction > .8 ? this._zoom * .8 / fraction : this._zoom;
          this._applyView(zoom, (x0 + x1) / 2, (y0 + y1) / 2);
          this.requestUpdate();
        });
        this.requestUpdate();
      });
    };
    if (this._editorRuntime && !this._editorRuntime._guardDraftNavigation(nav)) return;
    nav();
  }

  public _openPlanObjectSearch(): void {
    if (!this._canEdit || this._kiosk || this._mode !== 'plan' || this._hasFixedFloor) return;
    this._objectSearch = { input: '' };
    this.requestUpdate();
  }

  private _renderObjectSearch(): TemplateResult | typeof nothing {
    const search = this._objectSearch;
    if (!search || this._mode !== 'plan' || !this._canEdit || this._kiosk) return nothing;
    const matches = search.query ? planObjectMatches(this._serverCfg?.spaces ?? [], search.query) : [];
    const close = () => { this._objectSearch = null; this.requestUpdate(); };
    return html`<hp-dialog data-kind="plan-object-search" .hass=${this._presentation} .title=${this._t('object.search')} @hp-close=${close}>
      <form class="body" @submit=${(event: Event) => {
        event.preventDefault();
        if (!search.input.trim()) return;
        this._objectSearch = { ...search, query: search.input.trim() };
        this.requestUpdate();
      }}>
        <label for="plan-object-query">${this._t('object.id')}</label>
        <input id="plan-object-query" data-hp="field" data-field="plan-object-query" class="hpf-input" type="text" spellcheck="false" autofocus
          .value=${search.input} @input=${(event: Event) => { search.input = (event.target as HTMLInputElement).value; }}>
        <button type="submit" class="btn">${this._t('object.search')}</button>
        ${search.query && !matches.length ? html`<p role="status">${this._t('object.not_found')}</p>` : nothing}
        ${matches.length ? html`<ul>${matches.map(match => html`<li><button type="button" class="btn ghost"
          @click=${() => { close(); this._openPlanObject(match); }}>
          ${match.title}${match.room ? html` · ${match.room}` : nothing} · ${this._t(match.kind === 'wall' ? 'object.wall' : match.kind === 'partition' ? 'markup.partition' : 'markup.opening')} · ${match.id}
        </button></li>`)}</ul>` : nothing}
      </form>
    </hp-dialog>`;
  }

  private _drag: { id: string; sx: number; sy: number; ox: number; oy: number; moved: boolean; labelGesture?: object } | null = null;
  private get _deviceContacts() { return this._liveRt?.contacts; }
  private readonly _deviceDragRetirement = new DeviceDragRetirement();
  private readonly _viewHold = new ViewHoldGesture();
  private _holdFired = false;

  /**
   * #520: `_serverCfg` и `_layout` здесь НЕ объявляются, хотя они реактивны.
   *
   * С #500 их тела принадлежат `_adoption`, а карточка видит их через
   * собственные аксессоры прототипа. Объявление сделало бы вторым владельцем
   * реактивности сам Lit: он ставит такому свойству флаг `wrapped`
   * (`createProperty`) и на ПЕРВОМ обновлении принудительно кладёт его в
   * `changedProperties` со старым значением `undefined` — даже если никто
   * ничего не присваивал. Сегодня этот лишний вход в ветку `willUpdate`
   * безвреден ровно по совпадению: на первом обновлении и тело, и
   * `_cfgEpochPreservedConfig` равны `null`, поэтому `preserveGeometry`
   * истинно и эпоха не растёт. Совпадение — не контракт: любой ранний
   * приход конфига (тёплый кеш) превращает его в лишний бамп эпохи.
   *
   * Реактивность даёт `_adoption` через `onBodyReplaced` → `requestUpdate`:
   * `requestUpdate` не требует объявления, `getPropertyOptions` возвращает
   * умолчание, и `changed.has('_serverCfg')` работает как прежде.
   * `noAccessor: true` не помогает — `wrapped` ставится до его проверки.
   *
   * Регрессию первого кадра из #520 чинило не это, а атомарность усыновления
   * (`afterAdopt` в `_loadFromServer`); см. комментарий там.
   */
  static properties = {
    _tabDrag: { state: true },
    _hdrH: { state: true },
    _booting: { state: true },
    _bootSoft: { state: true },
    _continuityEpoch: { state: true },
    _editorRuntimeLoadingVisible: { state: true },
    _backdropGuard: { state: true },
    _tapConfirm: { state: true },
    _dangerConfirm: { state: true },
    hass: { attribute: false },
    panelHost: { type: Boolean, attribute: 'panel-host', reflect: true },
    preview: { attribute: false }, editMode: { attribute: false },
    panelSidebarOpen: { type: Boolean, attribute: false },
    layout: { type: String, reflect: true },
    narrow: { attribute: false },
    _config: { state: true },
    _space: { state: true },
    _devices: { state: true },
    _mode: { state: true },
    _openingInfo: { state: true },
    _decorAssetCatalog: { state: true },
    _kioskDialog: { state: true },
    _spaceDialog: { state: true },
    _infoCard: { state: true },
    _settingsDialog: { state: true },
    _pdfDialog: { state: true },
    _supportDialog: { state: true },
    _catalogAboutOpen: { state: true },
    _alignDialog: { state: true },
    _backupExportDialog: { state: true },
    _backupImportDialog: { state: true },
    _importDialog: { state: true },
  };

  public connectedCallback(): void {
    this._floorPreparation = null;
    const shortReturn = this._detachSubscriptionsTimer !== undefined;
    clearTimeout(this._detachSubscriptionsTimer); this._detachSubscriptionsTimer = undefined;
    if (shortReturn && this._loadOk && (!this._unsubCfg || !this._unsubLayout)) this._read.defer();
    this._planHassProjection?.invalidate(); this._planHassMemo = null;
    window.addEventListener(PLAN_ROTATION_EVENT, this._rotationChanged);
    window.addEventListener('storage', this._rotationChanged);
    this._connectedPath = location.pathname;
    this._routeDepartureHandled = false;
    this._configReloadAuthority.observeContext(configReloadContext(this));
    window.addEventListener('location-changed', this._onLocationChanged);
    window.addEventListener('popstate', this._onLocationChanged);
    if (this._continuityDisposed) {
      this._continuity = this._newContinuityController();
      this._continuityDisposed = false;
    }
    const resolvedBlend = resolvedSvgScreenBlend(this.ownerDocument);
    if (resolvedBlend !== undefined) this._glowScreenBlend = resolvedBlend;
    this._continuityUnsub?.();
    this._continuityUnsub = subscribePageVisibility(this.ownerDocument, this._pageVisibility);
    // #354: only the View card owns toast infrastructure, so it alone turns a
    // locale-load failure into a visible message; other runtime surfaces keep
    // the console warning from the shared LanguageRuntime.
    this._languageFailureUnsub?.();
    this._languageFailureUnsub = composeUnsub(subscribeLanguageLoadFailures(() => {
      this._showToast(this._t('toast.locale_load_failed'), 'toast.locale_load_failed', { owner: null });
    }), subscribeFurnitureArtLoadFailures(() => this._showToast(this._t('toast.furniture_art_load_failed'), 'toast.furniture_art_load_failed', { owner: null }))); // #474
    super.connectedCallback();
    if (this.panelHost && /^\d+\.\d+\.\d+$/.test(CARD_VERSION))
      this.ownerDocument.addEventListener('visibilitychange', this._syncReleaseNotice);
    this._buttonTabFocusRelease?.();
    this._buttonTabFocusRelease = acquireButtonTabFocus(this);
    for (const type of ['pointerenter', 'focus', 'pointerdown'])
      this.renderRoot.addEventListener(type, this._preloadEditorIntent, true);
    this._toastPresentation.connect(this.renderRoot as ShadowRoot);
    for (const type of ['pointerdown', 'pointermove', 'click', 'wheel', 'keydown']) this.addEventListener(
      type, this._kioskInteraction, { capture: true, passive: true },
    );
    this._viewRuntimes.connect();
    this._pointerModality.connect(this.ownerDocument.defaultView);
    this._deviceHitScrollUnsub?.();
    this._deviceHitScrollUnsub = observeDeviceHitGeometryScroll(this, () => {
      this._gestureStage = null;
      this._invalidateDeviceHitGeometry();
    });
    const PointerHoverObserver = this.ownerDocument.defaultView?.MutationObserver;
    if (PointerHoverObserver) {
      this._pointerHoverObserver = new PointerHoverObserver((records) => {
        const nodes = this._cameraGestureActive ? records.filter(record => {
          if (record.attributeName !== 'style') return true;
          const target = record.target as Element;
          return !target.hasAttribute('data-hp-live-layer') && !target.hasAttribute('data-hp-live-viewbox')
            && !target.hasAttribute('data-hp-live-scene') && !target.hasAttribute('data-hp-live-marker-surface')
            && !target.hasAttribute('data-hp-live-marker-clip');
        }) : records;
        if (deviceLayerMutated(nodes, (node) => this._syncPointerHoverSubtree(node))) {
          this._invalidateDeviceHitGeometry();
        }
      });
      this._pointerHoverObserver.observe(this.renderRoot, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'data-id'],
      });
    }
    this._motionMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this._reducedMotion = !!this._motionMedia?.matches;
    this._motionMedia?.addEventListener?.('change', this._onMotionChange);
    this._planContrastMedia = this.ownerDocument.defaultView?.matchMedia('(forced-colors: active)');
    this._planContrastMedia?.addEventListener('change', this._onPlanContrastChange);
    if (this._planContrastMedia?.matches) this._onPlanContrastChange();
    this._syncVersionRecovery();
    this._versionRecovery.connect();
    svgScreenBlendSupported(this.ownerDocument).then((supported) => {
      if (supported === this._glowScreenBlend) return;
      this._glowScreenBlend = supported;
      if (this.isConnected) this.requestUpdate();
    });
    this._connectPlanHost();
    this._intakePlanEnvironment();
    window.addEventListener('keydown', this._keyHandler);
    window.addEventListener('keydown', this._editorModifierHandler);
    window.addEventListener('keyup', this._editorModifierHandler);
    window.addEventListener('blur', this._onWindowBlur);
    window.addEventListener('pagehide', this._onWindowBlur);
    window.addEventListener('pointerup', this._onViewPointerTerminal, true);
    window.addEventListener('pointercancel', this._onViewPointerTerminal, true);
    window.addEventListener('lostpointercapture', this._onViewPointerTerminal, true);
    // signatures expire (24 h); refresh well before that on long-lived screens
    this._signer.start(() => this.planHost, () => this._referencedContentUrls());
    this._syncCycleTimer();
    window.addEventListener('hashchange', this._onHashChange);
    this._labsUnsub?.();
    this._labsUnsub = subscribeLabs(this._onLabsSnapshot);
    if (this._isoEnabled) void this._ensureIsoSceneRuntime();
    // Lovelace may detach the card during initial height measurement.
    if (this._booting) this._bootWatch();
    if (this._bootSoft) {
      clearTimeout(this._bootSoftTimer);
      this._bootSoftTimer = window.setTimeout(() => { this._bootSoft = false; }, BOOT_SOFT_MS);
    }
    // DEV-B703-02: a reattach mid-outage must keep revalidating — the retry
    // timer died in disconnectedCallback
    if (!this._loadOk && this._serverCfg && this.planHost.environment.connected) this._scheduleLoadRetry();
    // AUD-159B1-01: the placement is only knowable once we are IN the DOM.
    if (!this._warmSlot && this._config) this._warmAdopt();
    if (this._loadOk) this._ensureLiveSyncSubscriptions();
    // DEV-B703-03: one task later the element Lovelace replaced has detached
    // — only then is its open dialog ours to take over.
    if (this._warmVp && !this._warmRevivePending && this._warmReviveTimer === undefined) {
      this._warmRevivePending = true;
      this._warmReviveTimer = window.setTimeout(() => this._warmReviveDialog(), 0);
    }
    // If no card survived the document event, the placement tombstone still
    // carries its detach age and enters the same shared controller here.
    if (this._warmLongReturn && !this._usingCached3dPanel()) this._beginResumeSettle();
    this._warmLongReturn = false;
    // Transient navigation/resume fields are intentionally not reactive. A
    // same-element reconnect keeps Lit's previous DOM, so explicitly repaint
    // after clearing those fields in disconnectedCallback.
    if (this._read.pending) void this._loadFromServer();
    this.requestUpdate();
  }

  private _buttonTabFocusRelease: (() => void) | null = null;

  public disconnectedCallback(): void {
    this._floor3dIdle?.cancel();
    this._floor3dIdle = this._floor3dIdleScope = undefined;
    this._flushDepartingViewport();
    this._spatial.dispose();
    this._spatial.resetPresentation();
    clearModelViews(this);
    clearModelViews(this._stockModelHost);
    this._furnitureCatalog.release();
    this._floorPreparation?.dispose(); this._floorPreparation = null; this._floorPendingMode = null;
    this._startupFloor?.dispose(); this._startupFloor = undefined; this._startupStyle = undefined;
    clearTimeout(this._startupReadProbe); this._startupReadProbe = undefined;
    clearTimeout(this._startupFadeTimer); this._startupFadeTimer = undefined;
    this._clearStartupAssetWait();
    this._startupPresentation = this._startupSource = undefined;
    this._buttonTabFocusRelease?.();
    this._buttonTabFocusRelease = null;
    ++this._headerActionsRequest; this._headerActionsMenu?.dispose();
    for (const type of ['pointerenter', 'focus', 'pointerdown'])
      this.renderRoot.removeEventListener(type, this._preloadEditorIntent, true);
    this._stairsView.disconnect();
    this._kioskNavigation.reset(false);
    this._rotationMotion.cancel();
    this._planHassProjection?.invalidate(); this._planHassMemo = null;
    this._deviceRosterState.clear();
    window.removeEventListener(PLAN_ROTATION_EVENT, this._rotationChanged);
    window.removeEventListener('storage', this._rotationChanged);
    ++this._routeKioskGeneration; this._routeKioskPending = null;
    for (const runtime of this._vacRt.values()) {
      if (runtime.livePending) { runtime.gap = true; runtime.livePending.gap = true; }
    }
    this._kioskCarousel.dispose();
    for (const type of ['pointerdown', 'pointermove', 'click', 'wheel', 'keydown']) this.removeEventListener(
      type, this._kioskInteraction, true,
    );
    this._warmMarker.cancel();
    this._backupImportIntent.cancel(false);
    this._editorRuntime?.backupTransfer.dispose();
    this._editorRuntime?.deviceStructure.retire(true);
    this._backupImportDialog = null;
    // Stop the independent kiosk timer before any teardown flush can mutate
    // config/layout state or this detached instance can reload the document.
    this._versionRecovery.disconnect();
    // A same-element reconnect is a new lifecycle even when HA reuses the
    // Connection object and the route/user strings happen to match (#543).
    this._configReloadAuthority.invalidateLifecycle();
    // Retire transport claims, but retain an interrupted load's demand (#1054).
    const interruptedRead = this._read.pending || this._read.busy;
    this._read.invalidate();
    if (interruptedRead) this._read.defer();
    this._loading = false;
    this._standaloneLayoutWrite?.retire();
    this._layoutIO.retire(); this._devicePositionBusy = false;
    this._liveRt?.dispose();
    this._radarLive.stop();
    this._editorRuntime?._disposeLiveEditor();
    this._clearRoomFocus(true);
    this._cancelDangerConfirm();
    // HA normally changes the route before removing the old Lovelace tree.
    // The explicit event covers routers that keep that tree connected for a
    // beat; this fallback covers a direct remove after history navigation.
    if (this._connectedPath && !this._ownsCurrentRoute()) {
      this._leaveCardRoute();
    }
    window.removeEventListener('location-changed', this._onLocationChanged);
    window.removeEventListener('popstate', this._onLocationChanged);
    this._continuityUnsub?.();
    this._continuityUnsub = undefined;
    this._languageFailureUnsub?.();
    this._languageFailureUnsub = undefined;
    this._motionMedia?.removeEventListener?.('change', this._onMotionChange);
    this._motionMedia = undefined;
    this._planContrastMedia?.removeEventListener('change', this._onPlanContrastChange);
    this._planContrastMedia = undefined;
    this._planContrastColors = undefined;
    this._deviceHitScrollUnsub?.(); this._deviceHitScrollUnsub = undefined; this._pinchZoomDirty = false;
    if (this._vacRaf) { cancelAnimationFrame(this._vacRaf); this._vacRaf = 0; }
    if (this._refitRaf) { cancelAnimationFrame(this._refitRaf); this._refitRaf = 0; }
    this._warmModeRequest = 0; ++this._editorModeRequest; ++this._markerDialogRequest; ++this._settingsDialogRequest; ++this._viewDeviceMenuRequest;
    if (this._dayCycleTimer) { clearInterval(this._dayCycleTimer); this._dayCycleTimer = 0; } this._viewRuntimes.disconnect();
    this._dayCycleClockKey = '';
    if (this._bootSettleRaf) { cancelAnimationFrame(this._bootSettleRaf); this._bootSettleRaf = 0; }
    this._bootSettling = false;
    for (const rt of this._activityRt.values()) clearTimeout(rt.timer); // pending activity-window repaints
    window.removeEventListener('keydown', this._keyHandler);
    window.removeEventListener('keydown', this._editorModifierHandler);
    window.removeEventListener('keyup', this._editorModifierHandler);
    this._deviceContacts?.clear();
    this._resetDeviceResizeNotice();
    window.removeEventListener('blur', this._onWindowBlur);
    window.removeEventListener('pagehide', this._onWindowBlur);
    window.removeEventListener('pointerup', this._onViewPointerTerminal, true);
    window.removeEventListener('pointercancel', this._onViewPointerTerminal, true);
    window.removeEventListener('lostpointercapture', this._onViewPointerTerminal, true);
    // A tab drag holds window listeners for the length of the gesture. Losing
    // the card mid-drag — Lovelace rebuilding its tree, the user leaving the
    // view with the button still down — would leave them alive: the closure
    // keeps this instance (and its config) from being collected, and the next
    // pointerup anywhere on the page would make an invisible card write its
    // order (review CODE-REVIEW-220-r2/r3, F1).
    this._endTabDrag();
    clearTimeout(this._tabSuppressClickTimer);
    this._tabSuppressClickTimer = undefined;
    this._tabSuppressClick = false;
    // #813: a release that lands while detached never reaches the stage; a
    // pointer kept here would turn the next press after a reattach into a pinch.
    this._abandonViewInput();
    this._sunFadeReset();
    clearTimeout(this._reloadRetry);
    clearTimeout(this._loadRetryTimer);
    this._loadRetryTimer = undefined; // a cleared id must not block a reschedule
    this._planHostRelease?.(); this._planHostRelease = undefined;
    this._driverRevision = -1;
    this._signer.dispose();
    clearTimeout(this._toastTimer);
    this._toast = '';
    this._toastPresentation.disconnect();
    clearTimeout(this._slideTimer);
    this._cancelFloorSwitch();
    this._presentedFloors.clear();
    clearTimeout(this._editorRuntimeLoadingTimer);
    this._editorRuntimeLoadingTimer = undefined;
    this._editorRuntimeLoadingVisible = false;
    this._modeTransition.dispose();
    this._clearModePresentation(); this._modePresentation.dispose(); this._modePresenter.rasterSize = null;
    this._modeGlowInputs = null;
    this._interruptProjectionFit();
    this._modeProjectionSource = null; this._modeProjectionCrossing = false;
    this._modeEditorInk.clear();
    this._editorSceneRetained = this._planSceneRetained = false;
    this._modePlanControls = null; this._modePlanColdFloor = null;
    this._modeProjectionScene = null;
    this._modePresenter.headerMotion.cancel();
    this._cameraTransition.dispose();
    this._zoomScaleActivity.dispose();
    this._cameraTransitionFit = null;
    this._modeTransitionVisual = null;
    this._modeTransitionPreparing = false;
    this._modeTransitionForceAtomic = false;
    this._modeTransitionRequest++;
    this._slideTimer = undefined;
    // Navigation transitions are session-only and never survive a remount.
    this._slide = '';
    clearTimeout(this._bootTimer);
    this._bootTimer = undefined; // AUD-1552-01: a cleared id must not block the reconnect watcher
    clearTimeout(this._bootSoftTimer);
    this._saveConfigDebounced.flush(); // never leave an edit unsent on teardown
    this._cancelDeviceDrag();
    window.removeEventListener('hashchange', this._onHashChange);
    this._labsUnsub?.();
    this._labsUnsub = undefined;
    this._viewHold.cancel();
    this._roViewport?.disconnect();
    this._roViewport = undefined;
    this._roHdr?.disconnect();
    this._roHdr = undefined;
    this._headerLeaseCleanup?.(); this._headerLeaseCleanup = undefined;
    this._resizeTargets = undefined;
    if (this._onWinResize) {
      window.removeEventListener('resize', this._onWinResize);
      this._onWinResize = undefined;
    }
    // Retire callbacks immediately; keep only event coverage for a masonry move.
    // Events in the gap request a current paired read, never adopt detached data.
    this._liveSyncReceivers.clear();
    this._liveSyncGeneration++;
    this._liveSyncAttempt = null;
    clearTimeout(this._detachSubscriptionsTimer);
    this._detachSubscriptionsTimer = window.setTimeout(() => {
      this._detachSubscriptionsTimer = undefined;
      this._retireLiveSyncSubscriptions();
      if (this._loadOk) this._read.defer();
    }, 2000);
    clearTimeout(this._layoutSyncTimer);
    clearTimeout(this._duplicateColumnTimer);
    this._glowWarmJobs.clear();
    if (this._glowWarmIdle !== undefined) this.ownerDocument.defaultView?.cancelIdleCallback(this._glowWarmIdle);
    this._glowWarmIdle = undefined;
    disposeGlowRuntime(this._glowRuntimeState, this._glowRuntimeHost);
    // DEV-B703-03: the last thing this instance was showing, then the
    // tombstone that lets exactly one successor adopt the open dialog.
    // AUD-159B1-02: the snapshot runs while `_warmRevivePending` is still
    // TRUE. An instance that never got to consume its predecessor's dialog
    // has nothing of its own to record there, and the old order (clear the
    // flag, then snapshot) had it write `dlg: null` over somebody else's
    // unsaved draft — a second Lovelace rebuild inside one task destroyed
    // the draft before the first successor could restore it. Now the draft
    // simply travels down the chain until one of them lives long enough.
    this._warmSnapshot();
    this._warmRevivePending = false;
    clearTimeout(this._warmReviveTimer);
    this._warmReviveTimer = undefined;
    this._warmRelease();
    this._clearPlanSnapHover();
    this._clearOpeningPlacement(true);
    this._editorRuntime?._clearFurniturePreview();
    // #369(д) r2-H1: the Shift listeners hold the runtime (and the card) in
    // their closure — a disconnected card must not stay pinned to window.
    this._editorRuntime?._furnShiftDetach();
    this._touchContacts.clear(); this._editorTouchNavigation = false;
    this._touchClickGuard.abandon();
    this._resetDeviceHitState();
    this._clearTransientHover(true);
    this._cancelDevicePressFeedback();
    this._pointerHoverObserver?.disconnect();
    this._pointerHoverObserver = undefined;
    this._pointerModality.disconnect();
    this._editorSecondary?.reset();
    // R1: the rAF is the only normal owner that clears this flag. Reset only
    // after the disconnect snapshot (which must still skip unstable geometry),
    // so a same-element reattach can start fresh instead of keeping the veil.
    this._resumeSettling = false;
    this._continuityHistory = [...this._continuityHistory, ...this._continuity.trace].slice(-80);
    this._continuity.dispose();
    this._continuityDisposed = true;
    ledRelease(this); // #780 r1 M5: no retained LED cache after disconnect
    this.ownerDocument.removeEventListener('visibilitychange', this._syncReleaseNotice);
    this._releaseNotice.reset();
    this._releaseNoticePlacement.sync(null, null);
    super.disconnectedCallback();
    this._editorRuntime?.cancelModeLayouts();
  }

  private _onKey(e: KeyboardEvent): void {
    if (this._editorSessions.key(e, this, () => this._stageEl?.focus({ preventScroll: true }),
      () => this._dismissReleaseNoticeOnEscape(e))) return;
    if (e.key === 'Escape') this._editorRuntime?.interaction.dismissChoices();
    if (this._mode !== 'view' && this._revalidatingCoordinates) {
      if (e.key === 'Escape') this._coordinateLock.leave();
      return;
    }
    if (e.key === 'Escape' && this._vacFit) {
      if (this._vacFit.busy) return;
      this._vacFit = null;
      this._showToast(this._t('vac.cal_cancelled'), 'vac.cal_cancelled');
      e.stopPropagation();
      return;
    }
    if (e.key === 'Escape') {
      if (this._warmMarker.active) { this._warmMarker.cancel(); return; }
      if (this._tapConfirm) { this._tapConfirm = null; return; }
      if (this._vacCalConfirm) {
        if (!this._vacCalConfirm.busy) this._vacCalConfirm = null;
        return;
      }
      if (this._decorEraseConfirm) { this._decorEraseConfirm = null; return; }
      if (this._openingInfo) { this._openingInfo = null; return; }
      if (this._infoCard) { this._closeInfoCard(); return; }
      if (this._rulesDialog) { this._rulesDialog = null; return; }
      if (this._alignDialog) { this._alignDialog = null; return; }
      if (this._backupImportDialog) { this._editorRuntime?._closeBackupImport(); return; }
      if (this._backupExportDialog) { this._editorRuntime?._closeBackupExport(); return; }
      if (this._pdfDialog) { this._pdfDialog = false; return; }
      if (this._supportDialog) { void this._editorRuntime?._closeSupportDialog(); return; }
      if (this._settingsDialog) { this._settingsDialog = null; return; }
      if (this._summary?.closeDialogIfIdle()) return;
      if (this._markerDialog) { void this._editorRuntimeOrThrow()._requestMarkerDialogClose(); return; }
      if (this._deviceInbox) { this._deviceInbox = null; return; }
      if (this._openingDialog) { this._editorRuntime?._closeOpeningDialog(); return; }
      if (this._physicalDialog) { this._physicalDialog = null; return; }
      if (this._backdropDialog) { this._backdropDialog = null; return; }
      if (this._decorShapeDialog) { this._decorShapeDialog = null; return; }
      if (this._decorTextDialog) { this._decorTextDialog = null; return; }
      if (this._spaceDialog && !this._roomDialog) {
        // same semantics as the dialog's Cancel: an import queue is abandoned
        this._spaceDialog = null;
        this._importQueue = [];
        this._importTotal = 0;
        return;
      }
      if (this._modeEditor?.escapeGesture?.()) { e.preventDefault(); return; }
      if (this._editorSecondary?.hasOpenGroup) {
        e.preventDefault();
        this._editorSecondary?.closeGroup(true);
        return;
      }
    }
    // At the window listener `target` may be retargeted to the card host by
    // Shadow DOM. The composed path still contains the actual focused field.
    const eventPath = e.composedPath?.() || [e.target];
    const inField = eventPath.some((node: any) =>
      node?.matches?.('input, textarea, select, [contenteditable="true"]'),
    );
    // The secondary toolbar is a focusable control surface, not the canvas.
    // Delete/Backspace there must never fall through to the selected object.
    const inEditorSecondary = eventPath.some((node: any) =>
      node?.classList?.contains?.('editor-secondary') || node?.classList?.contains?.('hp-properties'));
    if (!inField && e.key === 'Escape' && this._modeEditor?.escapeDrawing?.(e)) { e.preventDefault(); return; }
    if (!inField && this._editorRuntime?.properties.escape(e)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    // A Latin `key` names the shortcut the user actually pressed (including
    // QWERTZ/AZERTY). For a non-Latin layout use the physical code fallback,
    // so Russian «я» at KeyZ still works without making QWERTZ Ctrl+Z both
    // Undo (`key=z`) and Redo (`code=KeyY`) at the same time.
    const latinLetter = /^[a-z]$/.test(key);
    const isZ = key === 'z' || (!latinLetter && e.code === 'KeyZ');
    const isY = key === 'y' || (!latinLetter && e.code === 'KeyY');
    const redo = mod && ((isZ && e.shiftKey) || isY);
    const undo = mod && isZ && !e.shiftKey;
    const screenArrow = e.key === 'ArrowLeft' ? [-this._snapPitch, 0]
      : e.key === 'ArrowRight' ? [this._snapPitch, 0]
        : e.key === 'ArrowUp' ? [0, -this._snapPitch]
          : e.key === 'ArrowDown' ? [0, this._snapPitch] : null;
    const arrow = screenArrow ? this._planScreenDelta(screenArrow[0], screenArrow[1]) : null;
    const fallbackEscape = !inField && e.key === 'Escape' ? () => this._dismissReleaseNoticeOnEscape(e) : undefined;
    if (this._modeEditor) this._modeEditor.key({ event: e, inField, inTray: inEditorSecondary, undo, redo, arrow, fallbackEscape });
    else fallbackEscape?.();
  }

  private _undoPoint(): void { this._editorRuntimeOrThrow().modes.plan.undoPoint(); }

  public static async getConfigElement() {
    await import('./editor');
    return document.createElement('houseplan-card-editor');
  }

  public static getStubConfig(): Partial<CardConfig> {
    return { type: 'custom:houseplan-card' };
  }

  /** Test hook (smokes): forget the warm re-mount memo — a cold page again.
   *  `ttl` retunes WARM_REVIVE_MS so a smoke can watch the TTL expire without
   *  standing still for ten seconds (AUD-159B1-03); omitted = back to 10 s. */
  public static _warmBootReset(ttl?: number): void {
    for (const list of warmBoot.values()) for (const s of list) clearTimeout(s.evict);
    warmBoot.clear();
    WARM_REVIVE_MS = ttl && ttl > 0 ? ttl : 10000;
  }

  /** Test hook (smokes): what the memo is holding — slots per key, and how
   *  many of them still keep a dialog payload alive. */
  public static _warmBootStats(): { keys: number; slots: number; dlgs: number; drafts: string[] } {
    let slots = 0, dlgs = 0;
    const drafts: string[] = [];
    for (const list of warmBoot.values()) {
      for (const s of list) {
        slots++;
        if (s.dlg) { dlgs++; drafts.push(s.dlg.kind); }
      }
    }
    return { keys: warmBoot.size, slots, dlgs, drafts };
  }

  public setConfig(config: CardConfig): void {
    const pendingConfigRead = this._read.pending || this._read.busy;
    this._read.invalidate(); this._loading = false;
    if (pendingConfigRead) this._read.defer();
    this._configReloadAuthority.invalidateLifecycle();
    const previousConfig = this._config;
    const previousFixed = !!previousConfig
      && Object.prototype.hasOwnProperty.call(previousConfig, 'floor');
    this._config = { icon_size: 2.5, show_temperature: true, live_states: true, show_signal: true, ...config };
    const previousScreen = this._cardScreen;
    this._cardScreen = this.panelHost ? null : cardScreenRoute(this._config);
    const screenChanged = previousScreen?.profile !== this._cardScreen?.profile;
    this._configureCardRotation();
    const fixedChanged = previousFixed !== this._hasFixedFloor
      || previousConfig?.floor !== this._config.floor || screenChanged;
    if (fixedChanged) {
      this._hashApplied = false;
      this._navApplied = false;
      this._warmVpArmed = false;
    }
    if (this._kiosk) this._booting = false; // kiosk: 100dvh, nothing to settle
    if (!this._hasFixedFloor && config.default_floor) this._commitSpace(config.default_floor, true);
    try {
      this._zoomBySpace = JSON.parse(localStorage.getItem(LS_ZOOM) || '{}') || {};
    } catch {
      this._zoomBySpace = {};
    }
    this._labs = currentLabs();
    if (!this._summary?.applyLocalScaleForCurrentIdentity()) try {
      const ks = JSON.parse(localStorage.getItem(LS_KIOSK) || 'null');
      this._kioskScale = { icon: clampScale(ks?.icon), font: clampScale(ks?.font) };
    } catch { /* defaults */ }
    // The global LS_CFG stays wire-compatible for the static card and rollback,
    // but only a proven user/installation-scoped hint may paint before fresh IO.
    this._restoreScopedFloorHint();
    this._adoptInitialSpace(this._model, this._loadOk);
    // HP-1551: the saved per-space zoom used to be applied only by
    // _restoreZoom()'s rAF after the server round-trip, so the cached config
    // painted its first frames at the default fit and the plan visibly
    // jumped to the saved zoom. The zoom store is already in hand here —
    // arm it BEFORE the first view computation, so the very first paint is
    // already at the user's zoom.
    if (this._mode === 'view' && !this._view)
      this._zoom = this._savedCardViewport()?.zoom ?? (this._zoomBySpace[this._space] || 1);
    // The dashboard editor changes the profile of a card that is already painted.
    else if (screenChanged && this._loadOk && this._mode === 'view') {
      this._navigation3d?.resetFree();
      this._restoreZoom();
    }
    // AUD-159B1-01: the memo is claimed by DOM slot, and Lovelace calls
    // setConfig BEFORE it inserts the element — so the claim waits for
    // connectedCallback (still before the first render, so nothing flashes).
    // A setConfig on a card that is already attached (the editor's live
    // preview) re-claims right here, because the config is part of the key.
    if (this.isConnected) {
      this._syncCycleTimer();
      this._warmAdopt();
      if (this._warmLongReturn) this._beginResumeSettle();
      this._warmLongReturn = false;
    }
    this._syncVersionRecovery();
    if (pendingConfigRead) queueMicrotask(() => {
      if (this.isConnected && this._read.pending) void this._loadFromServer();
    });
  }

  /**
   * DEV-B703-01/03 + AUD-159B1-01: find the memo of the card that used to sit
   * in THIS placement and step into it — the settled header height (no veil,
   * synchronous reveal in the final geometry) and, when the slot is provably
   * ours, the whole viewport. `_bootSoft` covers residual chrome drift with a
   * glide instead of a snap.
   */
  private _warmAdopt(): void {
    if (this._kiosk) return;
    const key = warmBootKey(this._config);
    if (this._warmKey === key && this._warmSlot) return; // already sitting in it
    if (this._warmSlot) this._warmRelease(); // the config (or the window) changed under us
    const place = this.parentNode;
    const idx = this._warmIdx(place);
    const list = warmBoot.get(key);
    if (!list || !list.length) return; // cold page — the full protective boot
    // the same element re-attached (Lovelace moves cards around): our own slot
    // is waiting for us, and our live state is newer than anything in it
    const mine = list.find((s) => s.owner === this._warmGen);
    if (mine) {
      this._warmLongReturn = !!mine.freed && Date.now() - mine.freed >= CONTINUITY_LONG_HIDDEN_MS;
      clearTimeout(mine.evict); mine.evict = 0; mine.freed = 0; mine.live = true;
      this._warmSlot = mine;
      this._warmKey = key;
      if (mine.frameFingerprint) this._continuity.adoptCompleteFrame(mine.frameFingerprint);
      if (!this._devices.length && mine.devices?.length) this._devices = [...mine.devices];
      return;
    }
    const { slot, sure } = warmMatch(list, this._warmGen, place, idx);
    if (!slot) return;
    this._warmLongReturn = !!slot.freed && Date.now() - slot.freed >= CONTINUITY_LONG_HIDDEN_MS;
    this._booting = false;
    this._hdrH = slot.hdrH;
    this._bootSoft = true; // timer armed in connectedCallback...
    if (this.isConnected) { // ...unless we are claiming while already attached
      clearTimeout(this._bootSoftTimer);
      this._bootSoftTimer = window.setTimeout(() => { this._bootSoft = false; }, BOOT_SOFT_MS);
    }
    this._warmKey = key;
    if (sure) {
      clearTimeout(slot.evict); // the dialog is ours now, not the TTL's
      slot.evict = 0;
      slot.owner = this._warmGen;
      slot.place = place ? new WeakRef(place) : null;
      slot.idx = idx;
      slot.live = true;
      this._warmSlot = slot;
      const remounted3d = this.panelHost && slot.vp?.mode === 'view' && slot.vp.projection === 'iso';
      const sameOwner = !remounted3d || slot.planAuthority === this.planHost.authorityKey;
      this._warmVp = sameOwner ? slot.vp : null; // adopted below, once the model is in hand
      // Remember the camera, not an imaginary copy in the new 3D canvas.
      if (!remounted3d && slot.frameFingerprint) this._continuity.adoptCompleteFrame(slot.frameFingerprint);
      if (sameOwner && !this._devices.length && slot.devices?.length) this._devices = [...slot.devices];
      this._warmAdoptViewport(this._config!);
    } else {
      // Two identical cards on one view and no way to tell which slot is ours:
      // the height is interchangeable (they settle at the same chrome), the
      // viewport and the dialog belong to somebody and must not be guessed.
      this._warmSlot = {
        owner: this._warmGen, path: location.pathname,
        place: place ? new WeakRef(place) : null, idx, live: true,
        hdrH: slot.hdrH, stageH: slot.stageH, vp: null,
        frameFingerprint: '', devices: null, dlg: null, freed: 0, evict: 0,
      };
      list.push(this._warmSlot);
      this._warmTrim(list);
    }
  }

  /** This element's position among its parent's children (-1 if unmounted). */
  private _warmIdx(place: Node | null): number {
    const kids = (place as Element | null)?.children;
    if (!kids) return -1;
    for (let i = 0; i < kids.length; i++) if (kids[i] === this) return i;
    return -1;
  }

  /** Let go of the slot: the placement is still there, this instance is not. */
  private _warmRelease(): void {
    const s = this._warmSlot;
    const key = this._warmKey;
    this._warmSlot = null;
    this._warmKey = null;
    if (!s || !key) return;
    s.freed = Date.now();
    if (s.owner === this._warmGen) s.live = false;
    this._warmScheduleEvict(s, key);
  }

  /** Drop the oldest slot that nobody is sitting in. */
  private _warmTrim(list: WarmEntry[]): void {
    while (list.length > WARM_MAX_SLOTS) {
      const i = list.findIndex((s) => !s.live);
      if (i < 0) break;
      clearTimeout(list[i].evict);
      list.splice(i, 1);
    }
  }

  /**
   * AUD-159B1-03: the TTL used to be a rule checked at revive time only, so a
   * draft nobody came back for stayed reachable from module scope until the
   * page reloaded — with the space dialog that means a whole plan file held as
   * base64 (8 MiB allowed by the backend). Free the payload the moment it
   * stops being revivable; the height and the viewport are bytes, they stay.
   */
  private _warmScheduleEvict(s: WarmEntry, key: string): void {
    clearTimeout(s.evict);
    if (!s.dlg && (!s.vp || s.vp.mode === 'view')) return;
    const freed = s.freed;
    const gen = s.owner;
    s.evict = window.setTimeout(() => {
      s.evict = 0;
      if (s.freed !== freed || s.owner !== gen) return; // a successor took over
      // the dialog is unrevivable now, whoever is sitting in the slot
      s.dlg = null;
      // Route events can arrive after Lovelace has detached the old tree. The
      // TTL is the order-independent backstop: a stale editor viewport is
      // never revived after the short technical-remount window.
      s.vp = expiredWarmViewport(s.vp);
      s.frameFingerprint = '';
      // a slot nobody re-claimed is also what makes the NEXT claim ambiguous
      const list = warmBoot.get(key);
      if (!s.live && list && list.length > 1) {
        const i = list.indexOf(s);
        if (i >= 0) list.splice(i, 1);
      }
    }, WARM_REVIVE_MS + 250);
  }

  /**
   * DEV-B703-03: put back the EXACT viewport of the instance Lovelace threw
   * away — same space, same editor, same zoom and the same pan rect, so the
   * re-mount is bit-for-bit the view that was on screen. Runs after the LS
   * snapshot has restored the model (the space must exist) and after the
   * LS_NAV/default_floor guesses, which it supersedes: the memo is the newer,
   * finer-grained record of the very same intent. A `#space=` deep link is an
   * EXPLICIT navigation and still wins.
   */
  private _warmAdoptViewport(config: CardConfig): void {
    const vp = this._warmVp;
    if (!vp || this._warmSlot?.path !== location.pathname) {
      this._warmVp = null; this._warmViewportPending = null; this._warmCameraAdopted = false;
      return;
    }
    const fixed = this._fixedFloorState();
    // connectedCallback can claim the slot before HA supplies its scoped
    // read authority. Absence of that model is not proof the floor was deleted.
    if ((!this._model.length || fixed.kind === 'pending') && !this._loadOk) {
      this._zoom = vp.zoom; this._view = vp.view ? { ...vp.view } : null;
      this._warmViewportPending = 'adopt'; return;
    }
    if (this._hashApplied || !this._model.find((sp) => sp.id === vp.space)
        || fixed.kind === 'valid' && fixed.id !== vp.space
        || this._hasFixedFloor && fixed.kind !== 'valid') {
      this._warmVp = null; this._warmViewportPending = null; this._warmCameraAdopted = false; // another space is on screen
      return;
    }
    this._commitSpace(vp.space, true);
    this._navApplied = true;
    // A remounted card owns a fresh lazy-runtime instance. Keep View committed
    // until that runtime has installed, then adopt the remembered editor
    // atomically without rebuilding its camera through a View -> editor
    // transition. A newer user command invalidates this request through the
    // shared request counter.
    const restoredMode = vp.mode !== 'view' && this._canEdit && !this._kiosk ? vp.mode : 'view';
    this._adoptMode('view');
    // AUD-159B6-04: the memo is the NEWER and MORE SPECIFIC record than the
    // global LS nav — a neighbour card writing `mode=devices` into localStorage
    // must not be replayed over this owner's viewport once can_write answers
    // (it also broke the draft revival, whose guard compares the mode). So the
    // pending intent is REPLACED here, never merely added to.
    this._pendingNavMode = vp.mode !== 'view' && !this._canEdit && !this._kiosk
      && this._serverCanWrite !== false && !this._incompatibleCoordinates ? vp.mode : null;
    this._zoom = vp.zoom;
    const projection = this._effectiveProjection();
    const sameProjection = projection === vp.projection && this._isoEnabled === vp.activeLabsIso;
    // Retain the memo's coordinate plane until the destination runtime is ready.
    this._view = vp.view ? { ...vp.view } : null;
    this._viewPlane = (vp.volumePlane ?? (vp.projection === 'iso' && vp.activeLabsIso
      && this._spaceDisplayForRender().showBorders)) ? isoCameraFor(0) : null;
    this._viewPlaneKnown = true;
    this._viewFrame = vp.frame ?? null; this._viewFrameSpace = vp.space;
    // Keep the trusted source plane until a real preview/full render adopts
    // its destination. Missing lazy geometry is not a Flat presentation.
    this._screenRecoveredCamera = !!this._view && this._usesScreenCamera;
    this._floorRestoreZoom = null;
    if (vp.freeCamera && this._warmSlot?.planAuthority === this.planHost.authorityKey)
      this._spatial.navigationFor(vp.space, this.planHost.authorityKey, false).pose = vp.freeCamera;
    this._warmCameraAdopted = true;
    // 3D was turned on or off on the way here, or was still being prepared.
    if (vp.mode === 'view' && (vp.fit === 'owed' || vp.fit && vp.projection !== this._desiredProjection))
      this._requestProjectionFit(this._desiredProjection);
    this._warmViewportPending = !sameProjection ? 'projection' : null;
    this._projectionShown = projection;
    this._tool = normalizeMarkupTool(vp.tool);
    this._decorTool = vp.decorTool;
    // Local display preference owns hidden visibility, not a stale warm viewport.
    if (this._showFar !== vp.showFar) { this._showFar = vp.showFar; this._frame = null; }
    this._selId = vp.selId;
    this._resize?.restoreSelection(vp.rszSel);
    this._decorSel = vp.decorSel;
    this._warmVpArmed = true; // _loadFromServer must not re-centre this
    if (restoredMode !== 'view') void this._requestMode(restoredMode, false, true);
  }

  /** Merge a patch into this card's warm entry. `create` is false everywhere
   *  but the boot settle: a memo may only be BORN from a settled geometry. */
  private _warmPatch(patch: Partial<WarmEntry>, create = false): void {
    if (this._kiosk) return;
    // Temporary View chrome while an editor is being revived must not replace
    // the very viewport/stage/header tuple that revival is still consuming.
    if (this._warmViewportPending || this._warmModeRequest || this._floorPendingMode?.warm) return;
    const k = warmBootKey(this._config);
    // The key carries the window size and the view path: once either changes
    // under a LIVE card, its slot describes a geometry that is no longer on
    // screen, and the next mount at the new size must boot cold (documented
    // in docs/WARM-REMOUNT.md §1) — so write nothing rather than lie.
    if (this._warmSlot && this._warmKey !== k) return;
    if (!this._warmSlot) {
      if (!create) return;
      const place = this.parentNode;
      this._warmKey = k;
      this._warmSlot = {
        owner: this._warmGen, path: location.pathname,
        place: place ? new WeakRef(place) : null, idx: this._warmIdx(place), live: true,
        hdrH: this._hdrH, stageH: 0, vp: null,
        frameFingerprint: '', devices: null, dlg: null, freed: 0, evict: 0,
      };
      const list = warmBoot.get(k) || [];
      list.push(this._warmSlot);
      warmBoot.set(k, list);
      this._warmTrim(list);
      while (warmBoot.size > WARM_MAX_KEYS) {
        const oldest = warmBoot.keys().next().value; // Map keeps insertion order
        if (oldest === undefined || oldest === k) break;
        for (const s of warmBoot.get(oldest) || []) clearTimeout(s.evict);
        warmBoot.delete(oldest);
      }
    }
    Object.assign(this._warmSlot, patch);
  }

  private _warmViewportState(): WarmViewport {
    const projection = this._effectiveProjection();
    return {
      space: this._space,
      mode: this._mode,
      objectAddress: this._objectAcceptedHash ?? undefined,
      projection,
      volumePlane: !!this._viewPlane,
      frame: this._viewFrame ? {...this._viewFrame, base: [...this._viewFrame.base],
        display: {...this._viewFrame.display}, size: [...this._viewFrame.size]} : undefined,
      freeCamera: this.panelHost && projection === 'iso' && this._mode === 'view'
        ? this._spatial.cameraPose(this._space, this.planHost.authorityKey) : undefined,
      activeLabsIso: this._isoEnabled,
      logicalCenter: this._logicalViewCenter(),
      zoom: this._zoom,
      view: this._view ? { ...this._view } : null,
      fit: this._instantProjectionFit || this._modeProjectionFitted ? 'owed' : this._cameraFitted() ? 'shown' : undefined,
      snap: null,
      tool: this._tool,
      decorTool: this._decorTool,
      showHidden: this._showHidden,
      showFar: this._showFar,
      selId: this._selId,
      rszSel: this._resize?.selectedRoomId,
      decorSel: this._decorSel,
    };
  }

  /**
   * The open dialog, or null. Deliberately null (docs/WARM-REMOUNT.md §4) for:
   *  • «Выровнять всё по сетке» and the room MERGE confirmation — a modal whose
   *    only content is "press OK to rewrite your plan". Resurrecting a
   *    confirmation next to a user who has just come back to the tab is how a
   *    destructive write gets a blind click; both are one click to reopen.
   *  • a tap confirmation — it carries a closure over the DEAD instance.
   *  • the floor-import wizard — `updated()` reopens it by itself while the
   *    config is still empty; reviving it too would double the queue.
   *  • ANY dialog with a save/upload in flight (`busy`) — the new instance
   *    cannot know whether the write landed, and offering Save again invites a
   *    second one. The config reload shows the truth instead.
   * Precedence follows the Esc stack: the topmost dialog is the one that is
   * "open" as far as the user is concerned.
   */
  private _warmDialogState(): WarmDialog | null {
    const at = (kind: WarmDialogKind, data: WarmDialog['data']): WarmDialog => ({
      kind, space: this._space, mode: this._mode, data, baseline: warmDialogBaseline(this, kind),
    });
    if (this._tapConfirm || this._alignDialog || this._mergeDialog || this._importDialog
        || this._backupExportDialog || this._backupImportDialog) return null;
    if (this._openingInfo) return at('openingInfo', (this._openingInfo as any).id);
    if (this._infoCard) return at('info', this._infoCard.id);
    for (const kind of ['rules', 'settings', 'marker'] as const) {
      const data = this[`_${kind}Dialog`];
      if (data) return data.busy ? null : at(kind, data);
    }
    for (const kind of ['opening', 'backdrop', 'decorShape', 'decorText'] as const) {
      const data = this[`_${kind}Dialog`];
      if (data) return at(kind, data);
    }
    if (this._roomDialog) return at('room', this._editorRuntimeOrThrow().warmRoomDraft());
    if (this._spaceDialog) return this._spaceDialog.busy ? null : at('space', this._spaceDialog);
    return null;
  }

  /** Mirror the live viewport (and the open dialog) into the memo. Called from
   *  every `updated()`: whatever the previous instance last PAINTED is what the
   *  next one must open at — and a dialog closed with Esc/Cancel/Save writes
   *  `dlg: null` here on the very next render, so it can never come back. */
  private _warmSnapshot(): void {
    // A candidate may already exist in fields while the DOM still presents the
    // previous complete frame. Never pair those fields with the old frame
    // fingerprint in the placement memo; the successful paint barrier writes
    // the coherent snapshot from its completion callback.
    if (this._booting || this._kiosk || this._continuity.state !== 'steady') return;
    const patch: Partial<WarmEntry> = {
      vp: this._warmViewportState(),
      frameFingerprint: this._continuity.frameFingerprint,
      devices: this._devices,
      planAuthority: this.planHost.environment.permissions.read && this._serverCfg ? this.planHost.authorityKey : undefined,
    };
    // do not overwrite the snapshot we are about to revive FROM
    if (!this._warmRevivePending) patch.dlg = this._warmDialogState();
    // AUD-159B1-01: the placement is re-measured from the live DOM, so a card
    // that was moved (a sibling added above it) still names its own slot.
    if (this.isConnected && this._warmSlot?.owner === this._warmGen) {
      const place = this.parentNode;
      patch.place = place ? new WeakRef(place) : null;
      patch.idx = this._warmIdx(place);
    }
    this._warmPatch(patch);
  }

  /**
   * Re-open the dialog the dead instance had open. Not done in setConfig:
   * Lovelace may still be holding the old element there, and a live owner's
   * dialog must not be stolen. One task later the previous instance has
   * detached (`freed`) and the snapshot is ours to consume — exactly once.
   */
  private _warmReviveDialog(settle = false, discard = false): void { // settle (#756): the editor is not coming — no more waiting
    const e = this._warmSlot; // AUD-159B1-01: OUR slot, never a neighbour's
    clearTimeout(this._warmReviveTimer); this._warmReviveTimer = undefined;
    if (!e || !e.dlg) {
      this._warmRevivePending = false;
      return;
    }
    const d = e.dlg;
    const freed = e.freed;
    if (!settle && !discard && d.kind === 'marker' && d.mode === 'view' && !this._loadOk) {
      this._warmRevivePending = true;
      return; // Validate identity and server write rights before loading its renderer.
    }
    if (!settle && d.mode !== this._mode && d.mode !== 'view' && this._warmVp?.mode === d.mode
        && !this._editorRuntime) {
      // The dialog belongs to the editor viewport that is waiting for its lazy
      // runtime or for write access. Do not consume it against the temporary
      // View; the warm tail (src/warm-mode-adoption.ts) revives it right after
      // the mode is committed — at once or from `_resumePendingNavMode`.
      this._warmRevivePending = true;
      return;
    }
    this._warmRevivePending = false;
    e.dlg = null; e.freed = 0; // consume-once: no zombie on the third mount
    clearTimeout(e.evict); e.evict = 0;
    if (discard || !freed || Date.now() - freed > WARM_REVIVE_MS) return; // owner alive, gone long ago, or newer user intent
    if (d.space !== this._space || d.mode !== this._mode) return;  // never in another space/editor
    switch (d.kind) {
      case 'space': this._spaceDialog = { ...d.data, busy: false, savedBusy: false }; this._reviveMoonStatus(); break;
      case 'marker':
        if (!deviceEditorAllowed(this._canEdit, this._kiosk)) return;
        if (d.data.devId && !this._devices.some((device) => device.id === d.data.devId)) return;
        if (!this._editorRuntime) { this._warmMarker.begin({ ...d, context: this._configWriteContext.claim() }); return; }
        this._markerDialog = { ...d.data, busy: false }; break;
      case 'settings': this._settingsDialog = { ...d.data, busy: false }; break;
      case 'rules': this._rulesDialog = { ...d.data, busy: false }; break;
      case 'opening': this._openingDialog = { ...d.data }; break;
      case 'backdrop': this._backdropDialog = { ...d.data }; break;
      case 'decorShape': this._decorShapeDialog = { ...d.data }; break;
      case 'decorText': {
        this._decorTextDialog = { ...d.data };
        const end = String(this._decorTextDialog?.text ?? '').length;
        this._decorTextSelection = { start: end, end };
        break;
      }
      case 'room': {
        const r = d.data;
        this._roomEditId = r.editId; this._roomFill = r.fill;
        this._roomCustomFill = r.customFill || null; this._roomNameColor = r.nameColor || null;
        this._roomTempMin = r.tempMin || '';
        this._roomTempMax = r.tempMax || ''; this._roomTempSrc = r.tempSrc;
        this._roomHumSrc = r.humSrc; this._roomCo2Src = r.co2Src || '';
        this._roomSunTransparent = r.sunTransparent === true;
        this._roomSrcOpen = r.srcOpen; this._roomSrcFilter = r.srcFilter;
        this._roomNameScale = r.nameScale; this._roomLabelScale = r.labelScale;
        this._areaSel = r.areaSel; this._nameSel = r.nameSel;
        this._pendingSplit = r.pendingSplit; this._wallFaceBatch = r.wallFaceBatch || null;
        this._path = r.path;
        if (this._wallFaceBatch) {
          this._activeWallChainId = `chain-${Date.now().toString(36)}`;
          this._activeWallChainPartitionIds = [...this._wallFaceBatch.activePartitionIds];
          this._wallChainSegmentCms = [...this._wallFaceBatch.activeCms];
        }
        this._roomDialog = true;
        break;
      }
      // info popups are re-resolved by id: the config may have been reloaded
      // under us, and a card rendered from a stale object is a lie
      case 'info': {
        const dev = this._devices.find((x) => x.id === d.data);
        if (dev) this._infoCard = dev;
        break;
      }
      case 'openingInfo': {
        const op = (this._curSpaceCfg?.openings || []).find((x: any) => x.id === d.data);
        if (op) { this._openingInfoSpace = d.space; this._openingInfo = op; }
        break;
      }
    }
    restoreWarmDialogBaseline(this, d.kind, d.baseline);
    this.requestUpdate();
  }

  /** Save a snapshot of the config+layout to localStorage for an instant start. */
  private _cacheSnapshot(): void {
    if (!this._serverCfg) return;
    try {
      this._virtualLights = reconcileVirtualLightSnapshot(
        this._virtualLights, this._serverCfg, this._cfgRev,
      );
      // Only server-confirmed bodies enter the cold display hint (#890).
      const snapshot = this._adoption.snapshot(virtualLightWire(this._virtualLights));
      if (snapshot) {
        localStorage.setItem(LS_CFG, JSON.stringify(snapshot));
        const scope = this.planHost.cacheScope;
        if (scope) localStorage.setItem(`houseplan_scoped_hint_v2:${cacheSha256(scope)}`,
          JSON.stringify({ version: 2, scope, snapshot }));
      }
    } catch {
      /* ignore */
    }
  }

  private _restoreScopedFloorHint(): void {
    const scope = this.planHost.cacheScope, environment = this.planHost.environment;
    if (!scope || !environment.ready || !environment.permissions.read || this._serverCfg) return;
    // A cold instance may show its own scoped hint before the first read.
    // A live instance changing owners must not re-seed the just-quarantined
    // model from disk before that new owner's config/layout pair arrives.
    if (this._floorCompleteAuthority && this._floorCompleteAuthority !== this.planHost.authorityKey) return;
    try {
      const text = localStorage.getItem(`houseplan_scoped_hint_v2:${cacheSha256(scope)}`);
      if (!text || text.length > 16 * 1024 ** 2) return;
      const hint = JSON.parse(text);
      if (hint?.version !== 2 || hint.scope !== scope || !this._adoption.restoreCached(hint.snapshot)) return;
      this._seedDecorStyle(this._serverCfg); this._cfgEpoch++;
      this._virtualLights = virtualLightSnapshot(hint.snapshot.virtual_lights, this._cfgRev);
      this._serverStorage = true;
      this._adoptInitialSpace(this._model, false);
      if (this.panelHost) {
        this._scoped3dHintOwner = this.planHost.authorityKey;
        const slot = this._warmSlot;
        // HA may deliver its first snapshot after the new card was attached.
        if (slot?.planAuthority === this._scoped3dHintOwner && !this._warmVp && slot.vp?.projection === 'iso') {
          this._warmVp = slot.vp;
          this._warmAdoptViewport(this._config!);
        }
      }
    } catch { /* missing/private/legacy unscoped data is a one-time miss */ }
  }

  /** In-place editor mutations can precede the deferred write by 500ms. The
   * adoption's remembered fingerprint alone does not prove the current body.
   * Only the publication barrier pays these hashes, never a render/pull read. */
  private _floorSourceAccepted(): boolean {
    const snapshot = this._adoption.snapshot(null);
    return this._loadOk && this._mode === 'view' && !this._cfgWriting && !this._writesPending
      && !this._saveConfigDebounced.pending() && !this._persistLayout.pending() && !!snapshot
      && contentFingerprint(this._serverCfg) === snapshot.config_fingerprint
      && contentFingerprint(this._layout) === snapshot.layout_fingerprint;
  }

  private _observeFloorPaint(): void {
    const runtime = this._floorPreparation;
    if (!this.isConnected || !runtime || runtime.pending || runtime.failed || this._floorPassive
        || this._floorSwitch?.phase === 'leaving' || this._floorPaintObserving || this._mode !== 'view') return;
    const token = runtime.paintToken, space = this._space, owner = this.planHost.authorityKey;
    this._floorPaintObserving = true;
    void this.updateComplete.then(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      .then(() => {
        if (this.isConnected && runtime === this._floorPreparation && token === runtime.paintToken && space === this._space
            && owner === this.planHost.authorityKey && this._mode === 'view' && !this._booting && !this._bootFading
            && this._continuity.state === 'steady' && this._continuity.hasCompleteFrame && this._continuityAssetsReady())
          runtime.markPaint(this._loadOk);
      }).finally(() => {
        this._floorPaintObserving = false;
        // The new floor may already have committed while the old observer
        // occupied the slot. Observe that paint without repeating its render.
        if (runtime === this._floorPreparation && token !== runtime.paintToken) this._observeFloorPaint();
      });
  }

  private _publishFloorCacheAfterPaint(): void {
    const runtime = this._floorPreparation;
    if (!this.isConnected || !runtime || runtime.pending || runtime.failed || this._floorPassive
      || this._floorSwitch?.phase === 'leaving' || this._floorPublishing || !this._loadOk || this._mode !== 'view'
      || !runtime.publicationNeeded && !this._floorPendingMode
      || this._booting || this._bootFading || this._modeTransitionBusy || this._continuity.state !== 'steady'
      || this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)
      || !this._continuity.hasCompleteFrame || !this._continuityAssetsReady()) return;
    const raw = this._curSpaceCfg, space = this._space, owner = this.planHost.authorityKey;
    const selection = this._floorCacheSelection(); if (!selection) return;
    const paintToken = runtime.paintToken;
    const current = () => {
      return this.isConnected && this.planHost.authorityKey === owner && this._space === space && this._mode === 'view'
        && runtime === this._floorPreparation && runtime.paintToken === paintToken
        && this._loadOk && !this._modeTransitionBusy
        && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)
        && !this._rotationMotion.running
        && !this._settingsDialog && !this._spaceDialog && !this._markerDialog && !this._roomDialog
        && this._curSpaceCfg === raw;
    };
    const accepted = () => current() && this._floorSourceAccepted();
    this._floorPublishing = true;
    void this.updateComplete.then(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      .then(() => {
        if (!current() || runtime !== this._floorPreparation || runtime.pending || runtime.failed) return;
        if (runtime.publicationNeeded && accepted()) {
          const base = this._baseVb();
          const fit = { frame: this._frameOf(), base, display: this._displayBase(base), projection: this._renderProjection, rotation: this._rotation };
          const projectedFloor = this._isoFloorCamera?.perspective ? this._renderIsoScene?.floor.footprintPath : undefined;
          const preview = captureFloorPreview(this.renderRoot, fit, selection.fitKey,
            diagnostic => { this._floorPreviewDiagnostic = diagnostic; }, projectedFloor);
          if (preview) {
            runtime.publish(preview, accepted);
            if (selection.scope) this._warmPatch({ floorPreview: {
              scope: selection.scope, floor: space, key: selection.persistentKey, preview,
            } });
          }
        }
        if (this._floorPendingMode) {
          const intent = this._floorPendingMode; this._floorPendingMode = null;
          if (intent.resume) intent.resume();
          else if (this._canEdit && !this._kiosk) this._setMode(intent.mode, intent.animate, intent.warm);
        }
      }).finally(() => { this._floorPublishing = false;
        if (this.isConnected && runtime === this._floorPreparation
          && (paintToken !== runtime.paintToken || raw !== this._curSpaceCfg))
          this._cfgPass.run(() => this._publishFloorCacheAfterPaint()); });
  }

  private _beginContinuityCandidate(
    reason: string,
    dataReady: boolean,
    recoveryReason: 'plan' | 'connection' | 'stage-size' | 'asset' = 'plan',
  ): number {
    // Cold boot remains under the existing boot veil; #73 governs a frame
    // that has already been complete at least once.
    if (this._booting && !this._continuity.hasCompleteFrame) return this._continuity.token;
    this._continuityDataReady = dataReady;
    this._stagedToken = -1;
    this._resumeSettling = true;
    return this._continuity.beginCandidate(reason, recoveryReason);
  }

  private _continuityStageValid(): boolean {
    const stage = this._stageEl;
    return !!stage && stage.clientWidth > 0 && stage.clientHeight > 0;
  }

  private _scoped3dHintOwner?: object;
  private _awaiting3dAuthority = false;

  private _usingCached3dPanel(): boolean {
    const owner = this._scoped3dHintOwner, vp = this._warmVp;
    return !!owner && this._warmSlot?.planAuthority === owner && owner === this.planHost.authorityKey
      && this.planHost.environment.permissions.read && !this._kiosk && !this._routeDepartureHandled
      && vp?.mode === 'view' && vp.projection === 'iso' && vp.space === this._space
      && this._mode === 'view' && this._desiredProjection === 'iso';
  }

  private _renderable3dRecovery(): boolean {
    return this._model.length > 0 && this._continuityStageValid() && this._floorModelsReady()
      && !this._floorPreparation?.pending && !this._floorPreparation?.failed && !this._floorPassive
      && (!this._usesScreenCamera || !this._screenReferencePending);
  }

  private _versionReloadSafetySnapshot() {
    return cardVersionReloadSafetySnapshot(this as unknown as VersionRecoveryCardPort);
  }

  private _continuityAssetsReady(): boolean {
    // An empty/transient model is not a complete plan frame. Returning true
    // here used to let the previous DOM be blessed while the replacement
    // config was still being projected.
    if (!this._model.length) return false;
    if (this._furnitureVolumePending()) return false;
    const space = this._model.length ? this._spaceModel() : null;
    return !space?.bg?.href || this._signer.isReady(this.planHost, space.bg.href);
  }

  private _continuityPaintReady(): boolean {
    if (this._usingCached3dPanel() && this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime))
      return false;
    return this._continuityAssetsReady()
      && (this._renderProjection !== 'iso' || this._spatial.hasCurrentPaint());
  }

  private _initialSpaceSelection(
    models: SpaceModel[], authoritative = this._loadOk,
  ): InitialSpaceSelection {
    const fixed = this._fixedFloorState(models, authoritative);
    if (authoritative && !this._recoveryViewportTaken && this.isConnected && this.hass && this._kiosk) {
      this._recoveryViewportTaken = true;
      try {
        const key = this._kioskRecoveryKey();
        const memo = takeKioskViewport(this.ownerDocument.defaultView?.sessionStorage ?? null, key);
        this._recoveryViewport = key && memo ? { ...memo, key } : null;
      } catch { /* storage unavailable */ }
    }
    if (fixed.kind === 'valid') return { id: fixed.id, source: 'fixed' };
    if (fixed.kind !== 'absent') return { id: null, source: 'none' };
    const recoverySpace = this._recoveryViewport?.space;
    const restoreRecovery = this._kiosk && this._recoveryViewport?.key === this._kioskRecoveryKey()
      && nonCarouselKiosk(this._kioskCycle, false, models.length)
      && !!recoverySpace && models.some((space) => space.id === recoverySpace);
    return resolveInitialSpace({
      spaceIds: models.map((space) => space.id),
      hashSpace: this._hashSpace(),
      acceptHash: !this._hashApplied,
      currentSpace: restoreRecovery ? recoverySpace : this._space,
      preserveCurrent: restoreRecovery || this._hashApplied || this._navApplied || this._warmVpArmed,
      savedSpace: this._savedNav()?.space,
      defaultSpace: this._config?.default_floor,
    });
  }

  /** Install one exact raw-space authority before any spatial candidate paints. */
  private _adoptInitialSpace(
    models: SpaceModel[], authoritative = this._loadOk,
  ): InitialSpaceSelection {
    const selection = this._initialSpaceSelection(models, authoritative);
    if (!selection.id) return selection;
    this._commitSpace(selection.id, true);
    if (selection.source === 'hash') this._hashApplied = true;
    // A card with a screen route (a dashboard profile or a panel kiosk) selects
    // again on every update. Once its config is loaded, whatever floor it shows,
    // one restored after a reload included, stays: another card's saved floor in
    // this browser must not move it. `#space=` and a fixed floor lead as before.
    if (selection.source === 'saved' || authoritative && this._screenRoute?.enabled
      && selection.source !== 'hash' && selection.source !== 'fixed') this._navApplied = true;
    return selection;
  }

  private _candidateBackdrop(config: ServerConfig | null, spaceId = this._space): string {
    const models = spaceModels(config);
    const fixed = this._fixedFloorState(models, true);
    if (fixed.kind !== 'absent' && fixed.kind !== 'valid') return '';
    const preferred = this._initialSpaceSelection(models, true).id
      || (models.some((space) => space.id === spaceId) ? spaceId : models[0]?.id);
    return models.find((space) => space.id === preferred)?.bg?.href || '';
  }

  private _visualFrameFingerprint(): string {
    const visual = this._modeTransitionVisual;
    const size = visual && (this._modeTransitionBusy || this._modeSceneFinishPending)
      ? [visual.stageWidth, visual.stageHeight] : this._renderStageSize ?? [0, 0];
    return visualFrameFingerprint([
      this._cfgRev,
      this._adoption.currentConfigFingerprint(),
      this._layoutRev,
      this._adoption.currentLayoutFingerprint(),
      this._space,
      this._mode,
      this._view,
      size,
      this._glowScreenBlend ? 'screen' : 'normal',
      this._presentation.themes?.darkMode ?? this._presentation.themes?.default_theme ?? '',
    ]);
  }

  /** Called from updated(): one token owns at most one paint barrier. */
  private _settleContinuityFrame(externalUpdate: boolean): void {
    if (this._usesScreenCamera && (this._screenReferencePending || !this._screenReference)) return;
    if (this._booting) return;
    // A complete steady frame has no candidate to settle. Reading its size
    // after Lit writes would force layout only to return below anyway.
    if (this._continuity.hasCompleteFrame && this._continuity.state === 'steady') return;
    if (!this._continuityStageValid()) return;
    if (!this._continuity.hasCompleteFrame && this._continuity.state === 'steady') {
      // Until its protected assets arrive the scene cannot be cached or
      // serve as the complete-frame fallback for a later recovery.
      if (this._continuityPaintReady()) {
        this._renderSnapshotAt = Date.now();
        this._continuity.markCompleteFrame(this._visualFrameFingerprint());
      }
      return;
    }
    if (!this._continuityDataReady) return;
    if (!['holding', 'offline-stale', 'overlay-pending', 'overlay-visible', 'candidate-ready']
      .includes(this._continuity.state)) return;
    const token = this._continuity.token;
    if (this._candidateDeviceSnapshot
        && this._candidateDeviceSnapshot !== this._visibleDeviceSnapshot
        && this._stagedToken !== token) {
      this._stagedToken = token;
      this.requestUpdate();
      return;
    }
    // Geometry workers, the native overlay and WebGL can settle in different
    // frames. Do not spend the generic DOM paint window before the current
    // 3D frame has actually been copied. The viewport reports that edge, and
    // still owns its separate bounded graphics-failure fallback.
    if (this._renderProjection === 'iso' && !this._spatial.hasCurrentPaint()) return;
    if (!this._continuity.canAttemptPaint(externalUpdate, this._continuityPaintReady())) return;
    if (!this._continuity.candidateReady(token)) return;
    void this._continuity.commitAfterPaint(token, {
      updateComplete: () => this.updateComplete,
      stageValid: () => this.isConnected && this._continuityStageValid(),
      assetsReady: () => this._continuityPaintReady(),
      frameFingerprint: () => this._visualFrameFingerprint(),
    }).then((committed) => {
      if (!committed || token !== this._continuity.token) {
        // Matching staged data belongs to the adopted geometry, even when
        // paint times out. No automatic retry or old-snapshot fallback (#824).
        return;
      }
      this._resumeSettling = false;
      this._renderSnapshotAt = Date.now();
      if (this._candidateDeviceSnapshot) this._visibleDeviceSnapshot = this._candidateDeviceSnapshot;
      this._candidateDeviceSnapshot = null;
      this._stagedToken = -1;
      this._warmSnapshot();
    });
  }

  private _onBackdropLoaded(raw: string, paintedUrl?: string): void {
    this._signer.markLoaded(this.planHost, raw, paintedUrl);
    this._continuity.note('asset-ready');
    this._continuity.resetPaint();
    if (this._continuity.state !== 'steady') this.requestUpdate();
  }

  private _retryContinuity = (): void => {
    this._continuityDataReady = false;
    this._continuity.retry(this._continuity.recoveryReason || 'plan');
    if (!this._loading) void this._loadFromServer();
  };

  /** Only authoritative, loaded content may offer the empty-plan entry. */
  private get _emptyViewSpaceId(): string | null {
    if (this._mode !== 'view' || !this._loadOk || this._loading
        || this._booting || this._bootFading || this._modeTransitionBusy
        || this._continuity.state !== 'steady') return null;
    const space = this._serverCfg?.spaces.find((item) => item.id === this._space);
    if (!space || !selectSpaceModelById(this._model, this._space)
        || spaceHasContent(space, this._devices, this._markers)) return null;
    return space.id;
  }

  private _createAgentFloor(): AgentFloorController {
    const card = this;
    return new AgentFloorController({
      get port() { return card.planHost; },
      get backupIntent() { return card._backupImportIntent; },
      get backupDialogOpen() { return !!card._backupImportDialog; },
      get spaceDialogOpen() { return !!card._spaceDialog; },
      get acceptsDraft() { return card._canImportBackup && !card._hasFixedFloor; },
      get panel() { return card.panelHost; },
      get kiosk() { return card._kiosk; },
      get readyInView() { return card._loadOk && !card._booting && card._mode === 'view'; },
      get modelVersion() { return card._serverCfg?.model_version; },
      prepareDraftImport: () => { card._spaceDialog = null; card._importDialog = null; },
      closeSpaceDialog: () => { card._spaceDialog = null; },
      importDraft: async (file, intent, owns) => {
        if (await card._ensureEditorRuntime() && owns()) await card._editorRuntimeOrThrow()._importBackupFile(file, intent);
      },
      showToast: key => card._showToast(card._t(key), key),
      changed: () => card.requestUpdate(),
      onEditSaved: revision => {
        if (typeof revision === 'number' && revision > card._cfgRev) void card._reloadConfigOnly(false, revision);
      },
    });
  }

  public _renderAgentFloorEntry() { return renderAgentFloorEntry(this._agentFloor, this._agentFloorT); }

  public _renderAgentEditEntry(spaceId: string) { return renderAgentEditEntry(this._agentFloor, spaceId, this._agentFloorT); }

  private _renderEmptyViewSpace(): TemplateResult | typeof nothing {
    const spaceId = this._emptyViewSpaceId;
    if (!spaceId) return nothing;
    return renderAgentFloorEmpty(this._agentFloor, this._canEdit && !this._kiosk ? () => {
      if (this._emptyViewSpaceId === spaceId && this._canEdit && !this._kiosk) this._setMode('plan');
    } : null, this._agentFloorT);
  }

  private _renderRecoveryOverlay(): TemplateResult | typeof nothing {
    if (!this._continuity.overlayVisible && this._continuity.state !== 'recovery-error') return nothing;
    const connection = this._continuity.recoveryReason === 'connection';
    return html`<div class="recoveryoverlay hpf-empty-state hpf-empty-state-overlay phase-${this._continuity.overlayPhase}"
      role="status" aria-live="polite" aria-atomic="true"
      @pointerdown=${(event: Event) => event.stopPropagation()}
      @click=${(event: Event) => event.stopPropagation()}
      @wheel=${(event: Event) => event.stopPropagation()}>
        <ha-icon icon="mdi:home-sync-outline"></ha-icon>
        <span>${this._t(connection ? 'continuity.restore_connection' : 'continuity.restore_plan')}</span>
        ${this._continuity.state === 'recovery-error'
          ? html`<button class="btn on" @click=${this._retryContinuity}>${this._t('continuity.retry')}</button>`
          : nothing}
      </div>`;
  }

  private _kioskRecoveryKey(): string | null {
    return kioskPlacementKey(this, location.pathname + location.search, contentFingerprint(this._config), this.hass?.user?.id || '');
  }
  private _restoreKioskViewport(): boolean {
    const memo = this._recoveryViewport;
    if (!memo || this._hasScreenProfile || memo.key !== this._kioskRecoveryKey() || !this._kiosk || this._mode !== 'view' || memo.space !== this._space
        || this._cameraLocked || !this._model.some((space) => space.id === memo.space)
        || !nonCarouselKiosk(this._kioskCycle, this._hasFixedFloor, this._model.length)) {
      this._recoveryViewport = null;
      return false;
    }
    this._floorRestoreZoom = null;
    this._zoom = memo.zoom; this._view = { ...memo.view };
    this._screenRecoveredCamera = this._hasScreenProfile;
    // Keep the exact camera until both the real stage and its destination
    // projection exist. Consuming the memo on a temporary Flat shell lets a
    // late ISO handoff mistake it for a cold fit and replace the promised view.
    const stage = this._stageEl;
    if (!this._loadOk || !this._floorCacheSelection() || !this._ensureFloorPreparation() || this._floorPassive
      || this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)
      || !stage) return true;
    const size = [stage.clientWidth, stage.clientHeight] as const;
    if (!hasMeasuredViewSize(size)) return true;
    this._recoveryViewport = null;
    this._applyView(memo.zoom, memo.view.x + memo.view.w / 2, memo.view.y + memo.view.h / 2, size);
    return true;
  }
  /** One patchable seam shared by trusted manual and guarded automatic reload. */
  private _reloadDocument(automatic = false): void {
    // Keep the selected floor on an in-place reload. A profiled screen
    // restores its camera from the validated viewport record, never this memo.
    if (this._kiosk && this._mode === 'view' && this._view
        && nonCarouselKiosk(this._kioskCycle, this._hasFixedFloor, this._model.length)) {
      let saved = false;
      try { saved = saveKioskViewport(this.ownerDocument.defaultView?.sessionStorage ?? null,
        this._kioskRecoveryKey(), { space: this._space, zoom: this._zoom, view: this._view }); } catch { /* storage unavailable */ }
      // Auto recovery must not silently throw away a camera it promised to keep.
      if (automatic && !saved) throw new Error('Kiosk camera recovery storage unavailable');
    }
    this.ownerDocument.defaultView?.location.reload();
  }

  private _renderVersionBanner() {
    return renderVersionBanner(this as unknown as VersionRecoveryCardPort, this._versionRecovery);
  }

  private _renderEditorRuntimeLoading(): TemplateResult | typeof nothing {
    if (!this._editorRuntimeLoadingVisible) return nothing;
    return html`<div class="editorloading hpf-loading-pill hpf-motion" role="status" aria-live="polite"
      aria-label=${this._t('editor.loading_aria')}>
        <ha-icon icon="mdi:loading"></ha-icon>
        <span>${this._t('editor.loading')}</span>
      </div>`;
  }

  /** Redacted lifecycle diagnostics used by the deterministic sampler. */
  public houseplanContinuityTrace(): readonly import('./visual-continuity').ContinuityTraceEvent[] {
    return [...this._continuityHistory, ...this._continuity.trace].slice(-80)
      .map((event) => ({ ...event, ...(event.stage ? { stage: [...event.stage] as [number, number] } : {}) }));
  }

  public getCardSize(): number {
    return 12;
  }

  public getGridOptions(): { columns: 'full'; rows: number; min_rows: number } { return { columns: 'full', rows: 10, min_rows: 6 }; }

  // ================= MODEL RESOLUTION (server configuration) =================

  /** Whether a server configuration with spaces exists (otherwise — onboarding). */
  private get _norm(): boolean {
    return !!(this._serverCfg && this._serverCfg.spaces.length);
  }

  /** Spaces in render units (NORM_W × NORM_W — the canvas is square). */
  /** Bumped by every structural config mutation — the model/geometry cache key (audit L1). */
  private _cfgEpoch = 0;
  /** Exact settings-only Area lifecycle replacement which may reuse geometry. */
  private _cfgEpochPreservedConfig: ServerConfig | null = null;
  private _terminalFrame: 0 | 1 | 2 = 0; // 1=restored cancel, 2=deferred HA
  private _modelCache: { key: string; model: SpaceModel[] } | null = null;
  private readonly _spaceModels = new DemandSpaceModels();
  private readonly _viewProjection = new ViewPlanProjection();
  private readonly _cfgPass = new ConfigFingerprintPass(); // #725: one fingerprint per willUpdate→render pass
  private _emptySpaceStateActive = false;

  /** Cheap structural fingerprint of the config (audit L1 cache key). */
  private _cfgFingerprint(): string {
    const sp = this._serverCfg?.spaces || [];
    let s = sp.length + ':';
    for (const x of sp as any[]) {
      s += (x.id || '') + ',' + (x.plan_aspect || '') + ',' + (x.plan_url || '').length + ','
        // the backdrop transform is geometry: without it in the key a drag of
        // the picture would leave the memoized model (and the content frame
        // built from it) showing the old rectangle (docs/DECOR-EDITOR.md §3.2)
        + (x.plan_x ?? '') + ',' + (x.plan_y ?? '') + ','
        + (x.plan_scale_x ?? '') + ',' + (x.plan_scale_y ?? '') + ',' + (x.plan_angle ?? '') + ',' + (x.plan_opacity ?? '') + ','
        + (x.rooms?.length || 0) + ',' + (x.openings?.length || 0) + ',' + (x.decor?.length || 0) + ';';
      for (const r of x.rooms || []) {
        // O(1) geometry roll-up per room: the count alone said nothing about
        // where the room actually is, so a moved rectangle or a dragged first/
        // last vertex looked identical (HP-1454-04). The epoch remains the
        // primary signal — this is the belt for a mutation that forgot to bump it.
        const p0 = r.poly?.[0], pn = r.poly?.[r.poly.length - 1];
        s += (r.poly?.length || 0) + '.' + (r.id || '') + '.' + (r.open_to || []).join('+') + '.'
          + (r.area || '') + '.' + JSON.stringify(r.settings || 0) + '.'
          + (r.x ?? '') + ',' + (r.y ?? '') + ',' + (r.w ?? '') + ',' + (r.h ?? '') + ','
          + (p0 ? p0[0] + '/' + p0[1] : '') + ',' + (pn ? pn[0] + '/' + pn[1] : '') + ';';
      }
    }
    return s;
  }

  private get _model(): SpaceModel[] {
    if (!this._serverCfg) return [];
    // In-place mutations mean the epoch can lag, so the key also carries the
    // config's structural fingerprint. #725: a pass remembers the whole key; a kept
    // fingerprint glued anew on every read measured slower in 2.5D than no memo.
    const projectedArchive = this._mode === 'view' && this._viewPlanPair.config !== this._serverCfg;
    const key = (projectedArchive ? 'archive|' : '')
      + this._cfgPass.read(this._cfgEpoch, this._serverCfg, () => this._cfgEpoch + '|' + this._cfgFingerprint());
    if (this._modelCache && this._modelCache.key === key) return this._modelCache.model;
    const built = this._buildModel();
    this._modelCache = { key, model: built };
    return built;
  }

  private _buildModel(): SpaceModel[] {
    if (!this._serverCfg) return [];
    // HP-1550-01: the model renders the preview overlay, not the raw config
    // ONE model builder for both cards. This used to be a hand-copied twin of
    // spaceModels(), and the twin missed the legacy-store fallbacks the shared
    // one gained (safeViewBox, normRect) — the same broken store rendered fine
    // in the static card and as viewBox="0 0 0 0" here (HP-1503-01). The only
    // difference this card needs is the url: raw on purpose, because the model
    // is memoized on the config fingerprint, so a signed url baked in here
    // would freeze BEFORE the signature arrives and the plan would never load
    // (bug found 2026-07-27). _display() is called at render time instead.
    const cfg = this._renderCfg!;
    return this._spaceModels.read(cfg);
  }

  private _spaceModel(): SpaceModel | undefined {
    return this._hasFixedFloor
      ? selectSpaceModelById(this._model, this._space)
      : selectActiveSpaceModel(this._model, this._space);
  }

  private _spaceModelById(id: string | null | undefined): SpaceModel | undefined {
    return selectSpaceModelById(this._model, id);
  }

  /** Abort every space-bound transaction once the authoritative plan is empty. */
  private _syncEmptySpaceState(): void {
    const empty = !!this._serverCfg && this._serverCfg.spaces.length === 0;
    if (!empty) {
      this._emptySpaceStateActive = false;
      return;
    }
    if (this._emptySpaceStateActive) return;
    this._emptySpaceStateActive = true;
    this._clearRoomFocus(true);

    for (const pointerId of this._pointers.keys()) {
      for (const node of this.renderRoot.querySelectorAll<HTMLElement>('*')) {
        try {
          if (node.hasPointerCapture?.(pointerId)) node.releasePointerCapture(pointerId);
        } catch {
          // A pointer may already have ended between the registry tick and cleanup.
        }
      }
    }
    this._pointers.clear();
    this._panStart = null;
    this._panLock = null;
    this._pinchStart = null;
    this._swipeStart = null;
    this._drag = null;
    this._deviceDrag = null;
    this._resetDeviceHitState();
    this._rlResize = null;
    this._vacFit = null;
    this._cancelModeTransition(false);
    this._mode = 'view';
    this._clearGeometryGesture();
    this._geometryHistory.clear();
    this._devicePositionHistory.clear();
    this._tip = null;
    this._hoverRoom = null;
    this._openingInfo = null;
    this._closeInfoCard();
    this._deviceInbox = null;
    this._deviceInboxReturn = null;
    this._markerDialog = null;
    this._physicalDialog = null;
    this._backdropDialog = null;
    this._decorShapeDialog = null;
    this._decorTextDialog = null;
    this._roomDialog = false;
    if (this._spaceDialog?.mode === 'edit') this._spaceDialog = null;
    this._editorSecondary?.closeForNavigation();
    this._saveConfigDebounced.cancel();
    this._frame = null;
    this._planSnapGeometryCache = null;
    this._hiddenWallDiagnosticCache = null;
    this._decorSnapCache = null;
    this._commitSpace('', true);
  }

  private get _areaToSpace(): Record<string, { space: string; room: RoomCfg }> {
    const map: Record<string, { space: string; room: RoomCfg }> = {};
    for (const s of this._model) for (const r of s.rooms) if (r.area) map[r.area] = { space: s.id, room: r };
    return map;
  }

  private get _settings(): ServerConfig['settings'] {
    return this._serverCfg?.settings || {};
  }

  /** Local display intent, independent of saved visibility and HA lifecycle. */
  private _showHidden = false;
  private readonly _hiddenDevicePreference = new HiddenDevicePreference();
  private readonly _hiddenDeviceRoster = new HiddenDeviceRoster<DevItem>();
  private get _displayDevices(): readonly DevItem[] {
    const devices = this._hiddenDeviceRoster.read(this._devices, this._showHidden, this._cfgEpoch);
    const c = this.planHost.capabilities;
    return c.devices && c.virtualDevices ? devices : devices.filter(device =>
      device.bindingKind === 'virtual' || device.marker?.binding === 'virtual' ? c.virtualDevices : c.devices);
  }

  private get _showAll(): boolean {
    return this._showHidden;
  }

  private _setShowHidden(shown: boolean, remember = true): void {
    if (remember && !cardInteractionIdleSnapshot(this as unknown as VersionRecoveryCardPort).gesturesIdle) return;
    if (remember) this._hiddenDevicePreference.set(shown, hiddenDeviceStorage());
    if (shown === this._showHidden) return;
    const view = (remember || this._continuity.hasCompleteFrame) && this._spaceModel()
      ? { ...this._cameraView(this._baseVb()) } : null;
    this._showHidden = shown;
    // Roster identity invalidates the frame while preserving editor-only growth.
    this._capturedSeq = -1; this._deviceInboxMemo = null;
    this._clearPointerHover(); this._tapConfirm = null; this._cancelDevicePressFeedback();
    if (this._infoCard && !this._displayDevices.some(d => d.id === this._infoCard!.id && !d.hidden)) this._closeInfoCard();
    if (view) {
      this._view = view;
      this._zoom = fitView(this._baseVb(), this._stageAspect()).w / view.w;
    }
    this._syncActivityRuntime(); this.requestUpdate();
  }

  /**
   * The seeder (docs/FILTERING.md): materialise the filter into explicit
   * hidden flags. Runs after every device rebuild on a client that may write;
   * idempotent — a device with ANY marker is never revisited, so an unticked
   * checkbox (a marker with hidden: false) is re-seed protection. Also
   * removes freshly hidden ids from the red-dot list: a dot on an invisible
   * device would wait forever.
   */
  private _seedHiddenDevices(): void {
    if (!this.planHost.capabilities.devices) return;
    // Cached config is paint-only until the authoritative config+layout pair
    // arrives. Seeding against that stale snapshot could overwrite newer
    // server filtering state during a slow cold start.
    if (!this._loadOk || !this._serverCfg || !this._norm || !this._canEdit) return;
    const cfg = this._serverCfg;
    const bindings = seedHiddenBindings({
      hass: this.hass,
      registry: this._haRegistry,
      areaToSpace: Object.fromEntries(
        Object.entries(this._areaToSpace).map(([a, v]) => [a, v.space]),
      ),
      markers: cfg.markers || [],
      settings: cfg.settings || {},
      excluded: this._excluded,
      firstSpaceId: this._model[0]?.id || '',
      iconRules: this._iconRules,
    });
    if (!bindings.length && cfg.settings?.filter_seeded) return;
    cfg.markers = cfg.markers || [];
    const hiddenIds: string[] = [];
    for (const b of bindings) {
      const id = 'h' + b.slice(b.indexOf(':') + 1);
      cfg.markers.push({ id, binding: b, hidden: true });
      hiddenIds.push(b.slice(b.indexOf(':') + 1));
    }
    const st = { ...(cfg.settings || {}), filter_seeded: true } as any;
    delete st.show_all; // the shared toggle retires with the runtime filter
    if (hiddenIds.length && Array.isArray(st.new_device_ids)) {
      st.new_device_ids = st.new_device_ids.filter((x: string) => !hiddenIds.includes(x));
    }
    cfg.settings = st;
    this._regSignature = '';
    this._maybeRebuildDevices();
    this._saveConfig();
    this.requestUpdate();
  }

  /** Compiled icon rules: instance settings override the built-in defaults. */
  private get _iconRules(): CompiledIconRule[] | undefined {
    const custom = this._settings.icon_rules;
    if (!custom || !Array.isArray(custom) || !custom.length) return undefined;
    const src = JSON.stringify(custom);
    if (src !== this._rulesCompiledSrc) {
      this._rulesCompiledSrc = src;
      this._rulesCompiled = compileIconRules(custom);
    }
    return this._rulesCompiled;
  }

  /** Room scales plus the active space’s lighting and light-status colours. */
  private get _fillColors(): FillColors {
    return fillColorsOf(this._settings, this._sunSpace());
  }

  private get _excluded(): ReadonlySet<string> {
    return effectiveExcludedIntegrations(this._settings); // #44: single resolver
  }

  /** Replace only Area lifecycle settings without invalidating room geometry. */
  private _setAreaLifecycleConfig(next: ServerConfig): void {
    this._cfgEpochPreservedConfig = next;
    this._serverCfg = next;
  }

  protected willUpdate(changed: PropertyValues): void {
    // A phase-only commit keeps common scene parts. Every ordinary update,
    // accepted HA/config/layout change, or floor change invalidates this reuse.
    if (this._modeSceneRefreshRequested || (!this._modeTransitionBusy && !this._modeSceneFinishPending)
      || ['planEnvironmentRevision', '_config', '_serverCfg', '_cfgRev', '_cfgEpoch', '_layoutRev', '_layout', '_space']
          .some(key => changed.has(key)))
      this._modeSceneRevision++;
    this._modeSceneRefreshRequested = false;
    this._configureCardRotation();
    if (!this._view && this._floorRestoreZoom !== true) {
      const viewport = this._savedCardViewport();
      if (viewport) { this._showFar = viewport.showFar; this._zoom = viewport.zoom; }
    }
    this._warmMarker.reconcile();
    if (changed.has('_serverCfg') || changed.has('_space') || changed.has('_openingInfo')) this._syncOpeningInfo();
    this._viewRuntimes.reconcile();
    this._cfgPass.begin(); this._isoProjectionSnapshot = null; this._isoFirstFrame.prepare(this._desiredProjection, isoPaperContext(this._space, this._mode, !!this._spaceModel()?.bg, this._presentation.themes)); this._syncVolumetricSetting(); this._summary?.willUpdate();
    // `_serverCfg` is the root of every geometry cache. Keep the epoch
    // invariant local to that reactive assignment so imports, reconnects and
    // demo harnesses cannot accidentally reuse an older config object's data.
    // #126's provenance/new-device write is one exact exception. A second safe
    // case is an immutable top-level settings/markers replacement that keeps
    // the SAME spaces array: no room, wall, opening or decor input can have
    // changed, so rebuilding every room and structural cache only to toggle
    // the installation-wide 2.5D setting is pure waste (#649 release gate).
    // A deserialised server response owns a new spaces array and stays conservative.
    if (changed.has('_serverCfg')) {
      const before = changed.get('_serverCfg') as ServerConfig | null | undefined;
      const preserveGeometry = this._cfgEpochPreservedConfig === this._serverCfg
        || preservesSpaceGeometry(before, this._serverCfg);
      this._cfgEpochPreservedConfig = null;
      if (!preserveGeometry) this._cfgEpoch++;
      this._renderLife.invalidate();
    }
    if (this._screenRoute?.enabled) this._adoptInitialSpace(this._model, this._loadOk);
    this._consumePlanEnvironment();
    this._syncEmptySpaceState();
    // #417: losing the only renderable space while a decision is pending must
    // settle it before render() clears hp-confirm with `nothing`.
    if (this._dangerConfirm && (
      this._dangerConfirmMissingSpace() || this._syncDangerConfirmLocaleGate() === 'warm'
    )) {
      this._cancelDangerConfirm();
    }
    if (changed.has('_space')) this._syncActivityRuntime();
    if (this._continuity.hasCompleteFrame && this._continuity.state === 'steady') {
      this._continuity.refreshCompleteFrame(this._visualFrameFingerprint());
    }
    const hiddenKey = hiddenDevicePreferenceKey(this);
    if (hiddenKey !== this._hiddenDevicePreference.address) {
      this._setShowHidden(this._hiddenDevicePreference.sync(hiddenKey, hiddenDeviceStorage()), false);
    }
    this._captureRenderDeviceSnapshot();
  }
  protected updated(changed: PropertyValues): void {
    this._agentFloor.updated();
    if (this._releaseNotice.visible) this._releaseNoticePlacement.sync(
      this.renderRoot.querySelector<HTMLElement>('.release-notice-layer'), this._stageEl);
    else this._releaseNoticePlacement.sync(null, null);
    if (this.panelHost && !this._objectInitialHashRead && (this._loadOk || this._planRecoveryRequired)) this._readObjectLink(true);
    if (this._objectAcceptedHash && (this._mode !== 'plan' || !this._canEdit || this._kiosk)) this._clearPlanObjectAddress();
    if (this._objectSearch && this._mode !== 'plan') this._objectSearch = null;
    if (this._spatial.holding || this._holdingUnchanged3dFrame) {
      this._spatial.updateStartupShaders();
      return;
    }
    this._cfgPass.run(() => this._updatedModeReadScope(changed));
    if (this._hoverRoom && this._mode === 'view' && this._plan3dPresentation && this._syncSpatialRoomHoverAccent())
      this.requestUpdate();
    // A held stage still contains the previous presentation. It cannot
    // certify the new structure while the floor worker is preparing it.
    if (!this._modeProjectionSource && !(this._floorHolding && this._spatial.recovering)) this._spatial.sync();
    this._modePresenter.reconcileProjectionInput();
    this._spatial.updateStartupShaders(this._stockShadersPending ? this.ownerDocument : undefined);
    this._syncFloorSwitch();
    this._releaseNotice.sync();
  }
  private _updatedModeReadScope(changed: PropertyValues): void {
    if (this._floorSwitch?.phase === 'leaving') return;
    if (this._floorPreparation?.failed) {
      this._syncPlanViewportObservers();
      this._stageEl?.removeAttribute('inert');
      if (this._tip || this._hoverRoom) this._clearTransientHover(true);
      return;
    }
    this._updateStartupFloor();
    if (this._floorPreparation?.pending || this._floorPassive) {
      this._syncPlanViewportObservers();
      this._summary?.updated();
      if (this._floorPreparation?.preview) {
        // The first observer delivery can precede L1. Reuse the ordinary
        // measured camera once the fit packet arrives; do not paint a square
        // provisional aspect on a narrow/quarter-turned stage.
        const size = this._lastValidStageSize;
        const stage = this._stageEl;
        if (!this._startupStyle?.value && !this._usesScreenCamera && stage && (!size
          || Math.abs(size[0] - stage.clientWidth) > .5 || Math.abs(size[1] - stage.clientHeight) > .5)) this._refitView();
        this._syncScreenCamera();
        const next = this._lastValidStageSize;
        if (next && (!size || next[0] !== size[0] || next[1] !== size[1])) this.requestUpdate();
      }
      this._syncFloorPreviewCamera();
      this._stageEl?.setAttribute('inert', '');
      if (this._tip || this._hoverRoom) this._clearTransientHover(true);
      const runtime = this._floorPreparation, token = runtime?.paintToken;
      if (this._floorPassive && runtime && token) void this.updateComplete.then(() =>
        new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
        .then(() => { if (this._floorPassive && runtime === this._floorPreparation
          && this.renderRoot.querySelector('[data-hp-cache-preview]')) runtime.markPreviewPaint(token); });
      return;
    }
    if (this._warmViewportPending === 'projection' && this._renderProjection === this._desiredProjection
      && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)) {
      this._warmViewportPending = null; this._floorRestoreZoom = null; this._rezoom();
    }
    if (this._renderProjection === this._desiredProjection
      && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)) this._warmCameraAdopted = false;
    this._observeFloorPaint();
    this._publishFloorCacheAfterPaint();
    this._modePresenter.adoptRenderedStyles();
    if (!this._modeProjectionSource) {
      this._syncModeRoomHooks();
      this._syncModeMarkerInput();
      // Prepare contacts in both directions while the destination is hidden.
      // The first native 3D submission needs raised outlines as well as faces;
      // retaining the flat contact plane would add those outlines after fade-in.
      // Ordinary mode motion still defers contact work to its terminal commit.
      if (this._modeProjectionCrossing)
        this._liveRt?.syncContacts();
      this._syncFlatMarkerGeometry();
      this._stairsView.updated();
    }
    this._toastPresentation.refresh();
    if (this._tip?.room && this._hoverRoom) this._tip.co2 = this._roomCo2(this._hoverRoom.room);
    this._syncCycleTimer();
    if (this._isoFirstFrame.sync(this._desiredProjection, isoPaperContext(this._space, this._mode, !!this._spaceModel()?.bg, this._presentation.themes), () => parseCssColor(this._cssColor('var(--ha-card-background, var(--card-background-color, #111))', 'rgb(17, 17, 17)')) ?? [17, 17, 17])) this.requestUpdate(); this._summary?.updated(); if (!this._modeProjectionSource && !this._modeTransitionPreparing) { if (this._liveRt) this._liveRt.commit(); else commitHouseplanViewport(this); }
    if (!this._modeTransitionBusy) this._editorRuntime?._commitLiveEditor();
    if (!this._modeTransitionBusy) {
      this._liveRt?.syncContacts();
      this._syncDeviceResizeNotice();
    }
    this._pruneDevicePressFeedback();
    this._syncDayCycleClock();
    this._syncRadarLive();
    // A bare kiosk has no boot veil. Its empty shell without a model is not a
    // presented camera that a later ISO runtime should physically re-encode.
    if (this._spaceModel() && !this._booting && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime))
      this._projectionShown = this._renderProjection;
    this._warmSnapshot(); // DEV-B703-03: the memo follows what is on screen
    // Decor selection cannot exist before the lazy editor runtime is ready.
    if (this._editorRuntime) this._dtMeasure();
    const stage = this._syncPlanViewportObservers();
    this._syncScreenCamera();
    if (!this._usesScreenCamera && stage && !this._view) this._refitView();
    this._editorSecondary?.afterRender();
    this._settleContinuityFrame(!changed.has('_continuityEpoch') || changed.size > 1);
    if (this._modeTransition.state && this._modeTransitionVisual)
      this._modePresenter.paint(this._modeTransitionVisual);
    this._modeSceneFinishPending = false;
    if (this._mode === 'plan' && !this._modeTransitionBusy) {
      this._modePlanControls = null;
      this._modePlanColdFloor = null;
    }
    if (this._editorSceneRetained) this._editorRuntime?.scheduleModeLayouts();
  }

  private _syncPlanViewportObservers(): HTMLElement | null {
    const stage = this._stageEl;
    const hdr = this.renderRoot.querySelector('.hdr') as HTMLElement | null;
    if (!this._floorPreparation?.pending && !this._floorPassive && this._recoveryViewport) this._restoreKioskViewport();
    // A mounted authority reload can replace the stage without disconnecting
    // the card. Retire the old element lease before binding the new surface.
    if (this._resizeTargets?.stage !== stage || this._resizeTargets?.header !== hdr) {
      this._roViewport?.disconnect(); this._roViewport = undefined;
      this._roHdr?.disconnect(); this._roHdr = undefined;
      this._headerLeaseCleanup?.(); this._headerLeaseCleanup = undefined;
      if (this._onWinResize) window.removeEventListener('resize', this._onWinResize);
      this._onWinResize = undefined;
      this._gestureStage = null;
      this._resizeTargets = { stage, header: hdr };
    }
    if (this._kiosk && this._roHdr) {
      this._roHdr.disconnect(); this._roHdr = undefined;
      this._headerLeaseCleanup?.(); this._headerLeaseCleanup = undefined;
      if (this._onWinResize) window.removeEventListener('resize', this._onWinResize);
      this._onWinResize = undefined;
    }
    if (stage && !this._roViewport) {
      const ownsViewport = () => this.isConnected && this._roViewport === observer && stage === this._stageEl;
      const observer = this._roViewport = new ResizeObserver(() => {
        if (!ownsViewport()) return;
        this._gestureStage = null;
        this._invalidateDeviceHitGeometry();
        this._refitView();
        if (this._startupStyle?.value) this.requestUpdate();
        requestAnimationFrame(() => { if (ownsViewport()) this._summary?.resized(); });
      });
      this._roViewport.observe(stage);
    }
    if (stage && this._booting && !this._bootTimer) this._bootWatch();
    // The stage fills the rest of the viewport. What sits above it inside the
    // CARD depends on the mode — the editor bars used to be billed against a
    // hard-coded 118px, so entering an editor pushed the plan down by the
    // difference. Measure our own chrome (stage top relative to the card) and
    // allow a BOUNDED amount for what the dashboard puts above us (HA's
    // toolbar). The first version used the absolute document coordinate here:
    // put anything tall before the card and the "header budget" swallowed the
    // whole viewport, leaving a 0px stage (HP-1500-02). Content above the card
    // is the dashboard's business — it scrolls; it is not header.
    if (hdr && stage && !this._roHdr && !this._kiosk) {
      let headerWidth = headerContentWidth(getComputedStyle(hdr));
      let frame = 0;
      const ownsHeader = () => this.isConnected && this._roHdr === observer && stage === this._stageEl;
      const measure = () => {
        if (!ownsHeader() || this._modeTransition.active) return;
        const head = hdr.querySelector(':scope > .head') as HTMLElement | null;
        let compact = this._compactSpaces;
        const wasCollapsed = this._panelHeaderChoice.phase === 6;
        if (head && headerWidth > 0) {
          const previous = this._panelHeaderChoice;
          const active = (this.renderRoot as ShadowRoot).activeElement;
          const available = panelHeaderWidth(head);
          const choice = this._panelHeaderMemo.resolve(observer, this._panelHeaderContentKey(head), available,
            () => measurePanelHeader(hdr, head, available, this._panelHeaderSpaces, this._mode, undefined,
              this._showSnapStep(this._mode)));
          this._panelHeaderChoice = choice;
          applyPanelHeaderChoice(hdr, choice);
          compact = choice.phase >= PANEL_HEADER_COMPACT_SPACES_PHASE;
          if (previous.phase !== choice.phase || previous.phone !== choice.phone || compact !== this._compactSpaces)
            this._retainPanelHeaderFocus(head, active, ownsHeader);
        }
        if (compact && !this._spaceSelectLoad && !customElements.get('hp-settings-select')) {
          this._spaceSelectLoad = import('./hp-settings-select').then(() => {
            if (ownsHeader()) { this.requestUpdate(); schedule(); }
          }).catch(() => { this._spaceSelectLoad = null; });
        }
        if (compact !== this._compactSpaces || wasCollapsed !== (this._panelHeaderChoice.phase === 6)) {
          this._compactSpaces = compact; this.requestUpdate();
          void this.updateComplete.then(() => {
            if (ownsHeader()) schedule();
          });
          return;
        }
        if (compact && !customElements.get('hp-settings-select')) return;
        const t = measuredCardHeaderHeight(this.renderRoot, stage, this._containerOwnedHeight); if (t === null) return;
        if (t >= 0 && t !== this._hdrH) this._hdrH = t;
        void this.updateComplete.then(() => requestAnimationFrame(() => {
          if (!ownsHeader() || this._booting || this._kiosk
              || this._modeTransitionBusy || this._modeTransitionPreparing
              || t !== this._hdrH || stage.clientWidth <= 0 || stage.clientHeight <= 0) return;
          const measured = measuredCardHeaderHeight(this.renderRoot, stage, this._containerOwnedHeight);
          if (measured === t) this._warmPatch({ hdrH: t, stageH: stage.clientHeight,
            ownHdrH: hdr.getBoundingClientRect().height });
        }));
      };
      const schedule = () => {
        if (!ownsHeader() || frame) return;
        frame = requestAnimationFrame(() => { frame = 0; measure(); });
      };
      const observer = this._roHdr = new ResizeObserver((entries) => {
        const entry = entries.find(value => value.target === hdr);
        if (entry) headerWidth = entry.contentRect.width;
        if (this._containerOwnedHeight || entry) schedule();
      });
      observer.observe(hdr); observer.observe(stage);
      this._measureHeaderNow = measure;
      this._onWinResize = schedule; window.addEventListener('resize', schedule);
      const fonts = hdr.ownerDocument.fonts;
      const fontsChanged = () => { if (ownsHeader()) { this._modeHeaderTypography = null; this._modeChromeEpoch++; this._panelHeaderMemo.invalidate(); schedule(); } };
      if (fonts) {
        fonts.addEventListener('loadingdone', fontsChanged);
        void fonts.ready.then(fontsChanged);
      }
      this._headerLeaseCleanup = () => {
        this._measureHeaderNow = undefined;
        this._modeHeaderTypography = null;
        if (frame) cancelAnimationFrame(frame);
        if (this._headerFocusFrame !== undefined) cancelAnimationFrame(this._headerFocusFrame);
        this._headerFocusFrame = undefined;
        fonts?.removeEventListener('loadingdone', fontsChanged);
        this._panelHeaderMemo.clear(); this._panelHeaderObservedContent = '';
      };
      measure();
    }
    if (!this._kiosk && hdr) {
      const head = hdr.querySelector(':scope > .head') as HTMLElement | null;
      if (head) {
        const content = this._panelHeaderContentKey(head);
        if (content !== this._panelHeaderObservedContent) {
          this._panelHeaderObservedContent = content; this._onWinResize?.();
        }
      }
    }
    return stage;
  }

  // ================= server: config + layout =================

  private _adoptConfigCapabilities(response: unknown): void {
    adoptCardConfigCapabilities(this as unknown as ConfigCapabilitiesCardPort, response);
    if (!this._injectedPlanHost && response && typeof response === 'object' && 'can_write' in response
        && typeof response.can_write === 'boolean') this._haPlanHost?.setServerWrite(response.can_write);
  }
  private _adoptCoordinateEvidence(response: AuthoritativeConfigResponse,
    layout: import('./config-adoption').LayoutResponse | null | undefined): void {
    this._coordinateLock.adoptEvidence(response, layout);
  }
  private get _incompatibleCoordinates(): boolean { return this._coordinateLock.incompatible; }
  private get _revalidatingCoordinates(): boolean { return this._coordinateLock.revalidating; }
  private get _recheckingCoordinates(): boolean { return this._coordinateLock.rechecking; }
  private get _pausedCoordinateSaves() { return this._coordinateLock.pausedSaves; }
  public _coordinateWriteBarrier(): Promise<void> | undefined { return this._pausedCoordinateSaves?.ready; }

  /** Live presence exists only in ordinary View and only when both display
   * switches and the freshly advertised backend protocol allow it. */
  private _syncRadarLive(): void {
    const settings = this._serverCfg?.settings?.radar;
    const configured = (this._serverCfg?.markers || [])
      .some((marker) => radarMarkerLiveInSpace(marker, this._space));
    this._radarLive.sync(this._space, this.planHost.capabilities.radar && this._haRadarStage1Api === 1
      && this._mode === 'view' && settings?.show_live !== false && configured
      && this.ownerDocument.visibilityState !== 'hidden');
  }

  private async _syncDecorAssets(cfg: ServerConfig | null): Promise<void> {
    const token = ++this._decorAssetSyncToken;
    if ((this.planHost.capabilities.decorAssets && this._haDecorAssetsApi !== DECOR_ASSETS_API_VERSION) || !this.planHost.environment.connected) {
      this._decorAssets = new Map();
      return;
    }
    const resolved = await resolveDecorAssets(this.planHost, [...new Set([...decorAssetIds(cfg), ...finishAssetIds(cfg)])], this._cfgRev);
    if (token !== this._decorAssetSyncToken) return;
    this._decorAssets = resolved;
    this._resign();
    this.requestUpdate();
  }

  /**
   * #500: the one adoption entry. Compare → backdrop readiness gate →
   * continuity candidate → adopt → profile tail; see `adoptAuthoritativeGated`.
   */
  public _adoptAuthoritative(input: GatedAdoptionInput): Promise<GatedAdoptionResult> {
    return adoptAuthoritativeGated(this as unknown as ConfigAdoptionHostPort, { ...input,
      canAdoptWithoutBackdrop: () => this.panelHost && this._mode === 'view'
        && this._desiredProjection === 'iso' && this.planHost.environment.permissions.read
        && this._spatial.recovering && !this._spatial.holding,
    });
  }

  /** #314 via #500: undo only the exact failed candidate, then repaint. */
  public _rollbackOptimistic(attempt: OptimisticAttempt<ServerConfig>): boolean {
    const rolledBack = this._adoption.rollbackOptimistic(attempt);
    if (rolledBack) this.requestUpdate();
    return rolledBack;
  }

  /** Resume only a same-route warm editor intent after permissions arrive.
   * Always enter through _setMode: it owns transition state, contextual tray
   * cleanup and navigation persistence. Direct assignment leaves those
   * surfaces in mutually inconsistent modes. The waiting draft follows (#756). */
  private _resumePendingNavMode(): boolean {
    if (this._pendingNavMode && (this._serverCanWrite === false || this._kiosk || this._incompatibleCoordinates)) {
      this._cancelPendingWarmMode(); return false;
    }
    if (!this._pendingNavMode || !this._canEdit || this._kiosk) return false;
    const pendingMode = this._pendingNavMode;
    this._pendingNavMode = null;
    // Loaded and delayed runtimes share the same request/permission checks.
    void this._requestMode(pendingMode, false, 'resume');
    return true;
  }

  private _getAuthoritativeConfig(input: UndoHass | PlanHost = this.planHost, isCurrent?: () => boolean): Promise<AuthoritativeConfigResponse> {
    return getAuthoritativeCardConfig(this as unknown as ConfigCapabilitiesCardPort, input, isCurrent);
  }

  private async _loadFromServer(reconnectPair?: [AuthoritativeConfigResponse, import('./config-adoption').LayoutResponse]): Promise<void> {
    if (!this.isConnected || this._recheckingCoordinates) return;
    if (!this.planHost.environment.connected) { this._read.defer(); return; }
    if (this._revalidatingCoordinates) { void this._coordinateLock.recheck(); return; }
    const loadClaim = this._read.begin(configReloadContext(this));
    if (!loadClaim) return;
    const portHost = this.planHost;
    const port = this as unknown as ConfigReloadHostPort;
    const claim = beginConfigReload(port);
    const isCurrent = () => this._read.isCurrent(loadClaim) && configReloadClaimCurrent(port, claim);
    this._loading = true;
    this._loadTries++;
    const visibleSpace = this._space;
    const hadViewport = !!this._view;
    // #520: whoever rebuilds the devices for this attempt does it exactly
    // once. On the adopted path that is `afterAdopt`, inside the adoption
    // task; the tail below only covers the attempts that never adopted.
    let devicesRebuilt = false;
    let repeatLayoutRead = false;
    const rebuildDevices = (): void => {
      devicesRebuilt = true;
      this._regSignature = '';
      this._maybeRebuildDevices();
    };
    try {
      // Dispatch listeners ahead of reads, without waiting for optional ACKs.
      // A cold panel first discovers its scoped stream API; its resync then
      // closes the gap without subscribing to HA's unscoped config bus.
      const prepareSubscriptions = this._loadOk || !this.panelHost;
      const ownConfigStream = this.panelHost && this._haExternalScreensEventsApi === 1;
      if (prepareSubscriptions) this._ensureLiveSyncSubscriptions();
      await Promise.resolve();
      if (!isCurrent()) return;
      const subscriptionGeneration = this._liveSyncGeneration;
      const adopted = await this._layoutIO.reconcile(async () => {
        if (reconnectPair) {
          const pair = reconnectPair;
          reconnectPair = undefined;
          return pair;
        }
        return Promise.all([this._getAuthoritativeConfig(portHost, isCurrent),
          portHost.request<import('./config-adoption').LayoutResponse>({ type: 'houseplan/layout/get' })]);
      }, ([cfgResp, layResp], pairCurrent) => this._adoptAuthoritative({
        cfgResp, layResp, reason: 'structural-response', profile: 'reload', isCurrent: pairCurrent,
        beforeAdopt: () => {
          this._connectionWasLost = false;
          this._serverStorage = true;
        },
        // #520: everything that touches the viewport, the readiness flag or
        // the devices belongs in the same task as the adoption. Seeding
        // devices writes the config back (new devices, hidden filter), and
        // after the `await` Lit has already painted the adopted body — the
        // writes then cost a second config epoch, a second model build and a
        // second paint of a 60-room house, ~550 ms of the first stable frame.
        afterAdopt: () => {
          // DEV-B703-03: a warm re-mount already holds the exact viewport of
          // the instance that was thrown away; the centred restore here IS
          // the reported jerk. Only a genuine navigation (the hash/nav landed
          // us on another space) still needs it.
          if (this._warmViewportPending === 'adopt') this._warmAdoptViewport(this._config!);
          if (this._restoreKioskViewport()) { /* one-shot document recovery owns this camera */ }
          else if (this._warmVpArmed && this._space === this._warmVp?.space) this._warmVpArmed = false;
          else if (!hadViewport || this._space !== visibleSpace) this._restoreZoom();
          // `_syncNewDevices` and `_syncAreaRelocations` refuse to write
          // before the authoritative snapshot is usable, and it is usable
          // exactly here — the bodies are adopted.
          const restoring = this._awaiting3dAuthority;
          this._awaiting3dAuthority = false;
          this._planRecoveryRequired = false;
          this._loadOk = true;
          // The replacement authority clears the old scene before this paired
          // read. Arm 3D recovery here when the new projection is known.
          if (restoring && this._desiredProjection === 'iso') this._spatial.startConnectionRecovery();
          else if (this._usingCached3dPanel()) this._spatial.coverChangedCandidate();
          rebuildDevices();
          // The optional browser presentation cache cannot fail the accepted
          // pair, device seed, or the enrichment that follows this adoption.
          try {
            if (typeof cfgResp?.startup_floor_source === 'string' && typeof layResp?.startup_floor_source === 'string')
              this._rememberStartupSource(portHost, cfgResp, layResp);
            this._observeStartupFloor();
            this._primeStartupFloorRead();
          } catch { this._startupFloor?.disablePreview(); }
          if (this._warmRevivePending && this._mode === 'view') this._warmReviveDialog();
        },
      }), isCurrent);
      repeatLayoutRead = adopted.status === 'layout-raced';
      if (adopted.status !== 'adopted') return;
      // Trails and event subscriptions enrich an already complete snapshot.
      // A read-only HA session may reject these; that must never roll the
      // accepted config back into the mandatory load catch.
      this._refreshHaVacuumTrails(() => this.isConnected && this._read.isCurrent(loadClaim));
      const streamChanged = ownConfigStream !== (this.panelHost && this._haExternalScreensEventsApi === 1);
      if (streamChanged) {
        // Retire a pending old-mode subscribe too, not just an adopted handle.
        this._retireLiveSyncSubscriptions();
      }
      if (!prepareSubscriptions || streamChanged || subscriptionGeneration !== this._liveSyncGeneration)
        this._ensureLiveSyncSubscriptions();
    } catch (e) {
      if (!isCurrent()) return;
      if ((e as { code?: string } | null)?.code === 'coordinate_recovery_required')
        this._planRecoveryRequired = true;
      if (this._serverCfg) {
        // DEV-B703-02: this instance already RENDERS a valid config (the LS
        // snapshot, or an earlier successful load). A failing socket is a
        // transient condition — nulling _serverCfg here blanked the plan on
        // every reconnect that took more than 8 hass ticks. Stale-while-
        // revalidate: the last valid config stays on screen until a
        // successful reload replaces it, and revalidation keeps running on
        // our own clock (willUpdate stops driving loads after 8 tries).
        this._scheduleLoadRetry(true);
      } else if (this._loadTries >= 8) {
        // nothing was ever shown — genuine no-backend: local-only fallback
        this._serverStorage = false;
        try {
          this._layout = JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {};
        } catch {
          this._layout = {};
        }
      }
      // fewer than 8 tries with nothing shown yet: silently wait for the
      // next hass update (WS warm-up)
    } finally {
      const ownsTail = devicesRebuilt || isCurrent();
      if (!this._read.finish(loadClaim)) return;
      this._loading = false;
      if (!ownsTail) {
        // A config-only refresh may supersede the paired bootstrap read. Its
        // success is not a completed config+layout handshake; retry that demand
        // without waiting for another HA state tick (#1392).
        if (!this._loadOk && this.isConnected && this.planHost.environment.connected) {
          this._read.defer(); this._scheduleLoadRetry(true);
        }
        return;
      }
      // Readiness belongs to the candidate attempt, including a bounded asset
      // failure. Leaving it false on an early return stranded the controller
      // before its own two-second barrier could ever start.
      this._continuityDataReady = true;
      if (!devicesRebuilt) rebuildDevices();
      this.requestUpdate();
      // A second *real* overlapping write re-arms one read after settlement.
      // The finished transport claim still fences authority/route/detach here.
      if (repeatLayoutRead || this._read.pending) queueMicrotask(() => {
        if (this.isConnected && this._read.isCurrent(loadClaim)) void this._loadFromServer();
      });
    }
  }

  private _retireLiveSyncSubscriptions(): void {
    this._unsubCfg?.(); this._unsubCfg = null;
    this._unsubLayout?.(); this._unsubLayout = null;
    this._unsubTrail?.(); this._unsubTrail = undefined;
    this._unsubVirtual?.(); this._unsubVirtual = null;
    this._liveSyncReceivers.clear(); this._liveSyncSubscriptionOwner = {};
    this._liveSyncGeneration++; this._liveSyncAttempt = null;
    this._liveSyncConnection = null;
  }

  /** Best-effort live sync starts only after the initial snapshot is usable. */
  private _ensureLiveSyncSubscriptions(): void {
    const host = this.planHost, connection = host.authorityKey;
    if (!host.environment.connected) return;
    if (this._externalConfigStreamRecovery.blocked && connection === this._liveSyncConnection) return;
    if (connection !== this._liveSyncConnection) {
      this._externalConfigStreamRecovery.reset();
      for (const runtime of this._vacRt.values()) {
        if (runtime.livePending) { delete runtime.livePending; runtime.gap = true; }
      }
      this._retireLiveSyncSubscriptions();
      this._liveSyncConnection = connection;
    }
    if (this._liveSyncAttempt) return;
    const generation = this._liveSyncGeneration;
    const context = this._configWriteContext.claim();
    const subscriptionOwner = this._liveSyncSubscriptionOwner;
    const ownsContext = () => generation === this._liveSyncGeneration && this.isConnected
      && this.planHost.authorityKey === connection && this._configWriteContext.current(context, this.planHost);
    const attempts: Array<() => Promise<void>> = [];
    const subscribe = (
      current: () => (() => void) | null | undefined,
      adopt: (unsubscribe: () => void) => void,
      event: HouseplanEventName,
      callback: (event: any) => void | Promise<void>,
    ): void => {
      this._liveSyncReceivers.set(event, ev => { if (ownsContext()) return callback(ev); });
      if (current()) return;
      attempts.push(async () => {
        const receive = (ev: unknown) => {
          if (subscriptionOwner !== this._liveSyncSubscriptionOwner
              || !this._configWriteContext.current(context, this.planHost)) return;
          if (!this.isConnected) {
            const data = ev && typeof ev === 'object' && 'data' in ev ? ev.data : null;
            if (data && typeof data === 'object' && 'kind' in data && data.kind === 'closed')
              this._retireLiveSyncSubscriptions();
            else if (data && typeof data === 'object' && 'rev' in data
                && ((event === 'houseplan_config_updated' && Number(data.rev) === this._cfgRev)
                  || (event === 'houseplan_layout_updated' && Number(data.rev) === this._layoutRev))) return;
            this._read.defer(); return;
          }
          return this._liveSyncReceivers.get(event)?.(ev);
        };
        const unsubscribe = event === 'houseplan_config_updated' || event === 'houseplan_layout_updated'
          ? await host.subscribe(event, receive, {
            externalScreens: { enabled: this.panelHost && this._haExternalScreensEventsApi === 1, baseRevision: this._cfgRev },
          })
          : await this._subscribeHaSmartHomeEvent(event, receive);
        const valid = ownsContext() && !current();
        if (valid) adopt(unsubscribe);
        else unsubscribe?.();
      });
    };

    subscribe(
      () => this._unsubCfg,
      (unsubscribe) => { this._unsubCfg = unsubscribe; },
      'houseplan_config_updated',
      (ev: any) => {
        // Flush a pending local edit BEFORE adopting a remote revision:
        // otherwise the debounced write reads a config that this reload has
        // already replaced, and the user's edit vanishes (audit L2).
        if (ev?.data?.kind === 'closed') {
          this._externalConfigStreamRecovery.closed(ev.data.reason, {
            retire: () => { this._liveSyncGeneration++; this._unsubCfg?.(); this._unsubCfg = null; },
            refresh: afterApplied => { void this._reloadConfigOnly(false, undefined, afterApplied); },
            canResume: () => this.isConnected && this.planHost.authorityKey === connection && this._haExternalScreensEventsApi === 1,
            resume: () => { this._liveSyncConnection = null; this._ensureLiveSyncSubscriptions(); },
          });
          return;
        }
        const observedRev = Number(ev?.data?.rev ?? -1);
        const previous = this._serverCfg;
        const candidate = this.panelHost && this._routeKiosk.enabled && this._loadOk
          && !this._cfgWriting && !this._saveConfigDebounced.pending()
          ? externalScreenEventCandidate(previous, this._cfgRev, ev?.data) : null;
        if (candidate) {
          const base = this._cfgRev;
          const current = () => ownsContext() && this._serverCfg === previous && this._cfgRev === base
            && !this._cfgWriting && !this._saveConfigDebounced.pending();
          const fallback = () => { if (ownsContext() && observedRev > this._cfgRev) void this._reloadConfigOnly(false, observedRev); };
          void this._adoptAuthoritative({
            cfgResp: candidate, reason: 'external-screens-event', profile: 'screen-event', isCurrent: current,
            afterAdopt: () => {
              // A proven profile delta must not cause another config/layout
              // read just to seed an optional startup preview.
              this._startupProofRefresh = undefined;
              this._startupStreamRevision = { authority: connection, configRev: candidate.rev };
            },
          })
            .then(result => { if (result.status !== 'adopted') fallback(); }, fallback);
          return;
        }
        if (observedRev !== this._cfgRev) void this._reloadConfigOnly(false, observedRev);
      },
    );
    subscribe(
      () => this._unsubLayout,
      (unsubscribe) => { this._unsubLayout = unsubscribe; },
      'houseplan_layout_updated',
      (ev: any) => this._onLayoutEvent(Number(ev?.data?.rev ?? -1)),
    );
    this._registerHaSmartHomeEvents(subscribe, ownsContext);

    if (!attempts.length) return;
    const task = settleBestEffort(attempts).then(() => undefined);
    this._liveSyncAttempt = task;
    void task.finally(() => {
      if (this._liveSyncAttempt === task) this._liveSyncAttempt = null;
    });
  }

  /**
   * Adopt the server config. Any pending local write is flushed first and, if a
   * write is still in flight, the reload is deferred — adopting a revision on
   * top of an unsent edit is exactly how edits disappeared (audit L2).
   * `force` skips the deferral (conflict path: the local edit already lost).
   */
  private async _reloadConfigOnly(force = false, observedRev?: number, afterApplied?: () => void, showToast?: ToastCallback): Promise<void> {
    return reloadConfigOnly(this as unknown as ConfigReloadHostPort, force, observedRev, afterApplied, showToast);
  }

  private _reloadRetry?: number;
  /** DEV-B703-02: self-driven revalidation once willUpdate's 8-try budget is
   *  spent — without it a card whose socket died at mount would show the
   *  cached plan forever and never revalidate (hass ticks stop driving loads
   *  after 8 tries). Exponential backoff capped at 8 s; single timer;
   *  cleared on disconnect and on a connection 'ready'. */
  private _loadRetryTimer?: number;
  private _scheduleLoadRetry(force = false,
    delay = Math.min(8000, 500 * 2 ** Math.min(4, Math.max(1, this._loadTries - 7)))): void {
    if (this._loadRetryTimer !== undefined) return;
    this._loadRetryTimer = window.setTimeout(() => {
      this._loadRetryTimer = undefined;
      if ((force || !this._loadOk) && !this._loading && this.planHost.environment.connected) this._loadFromServer();
    }, delay);
  }

  /** Revalidate after transport recovery. The host driver retires scoped
   * subscriptions on loss; paired load restores them before sampling, then
   * adopts current revisions without relying on replay of an old lease. */
  private _connectionWasLost = false;
  /** Shared, page-level full HA registry authority (one fetch/subscription per connection). */
  private _haRegistryConnection: any = null;
  private _haRegistryRev = -1;
  private _haBindingCacheKey = '';
  private _planHassMemo: { environment: unknown; sig: string; active: unknown; full: unknown } | null = null;
  private _planHassProjection?: PlanHassProjection;
  private _renderLife = new RenderLifecycle();
  private _liveEditorPaintCount = 0;

  private _liveVp(now = false, force = false): void {
    // The model may already hold the next floor's camera while the painted DOM
    // still belongs to the floor that is fading out.
    if (this._floorSwitch?.phase === 'leaving') return;
    const preview = this._startupStyle?.value;
    if (preview && this._bootFading && !this._startupAtPreviewCamera(preview)) this._finishStartupFade();
    this._liveRt ? this._liveRt.viewport(now, force) : this.requestUpdate();
  }
  private _syncLiveHover(): void { this._liveRt ? this._liveRt.hover() : this.requestUpdate(); }
  /** Bypass live routing so a gesture terminal publishes the last HA frame. */
  private _flushHa(): void { if (this._liveRt?.take()) { this._terminalFrame = 2; super.requestUpdate(); } }
  private _ensureHaRegistryAuthority(): void {
    const snapshot = this._haRegistry, key = this.planHost.authorityKey;
    if (key === this._haRegistryConnection && snapshot.revision === this._haRegistryRev) return;
    // A second authoritative roster revision confirms absence. Retiring its
    // candidates on every refresh prevents any orphan from ever confirming.
    if (key !== this._haRegistryConnection) this._areaSnapshotCleanupCandidates.clear();
    this._haRegistryConnection = key; this._haRegistryRev = snapshot.revision;
    this._haBindingCacheKey = ''; this._renderLife.invalidate();
    this._planHassMemo = null; this._regSignature = '';
  }

  private get _haRegistry(): HaRegistrySnapshot {
    return this.planHost.environment.registry;
  }

  /** Domain projection: states/metadata, never transport, auth or connection. */
  private get _planHass(): any {
    const environment = this.planHost.environment, snapshot = environment.registry;
    const sig = haRegistryBuildSignature(null, snapshot);
    const memo = this._planHassMemo;
    if (memo && memo.environment === environment && memo.sig === sig) return memo.active;
    const c = this.planHost.capabilities;
    const source = { ...environment.presentation, states: c.devices ? environment.states : {},
      devices: c.devices ? snapshot.devices : {}, entities: c.devices ? snapshot.entities : {}, areas: c.haAreas ? snapshot.areas : {},
      config: { time_zone: environment.timeZone, unit_system: environment.units } };
    const projected = (this._planHassProjection ??= new PlanHassProjection())
      .project(source, snapshot, this.planHost.authorityKey);
    const active = this._projectHaSmartHomeSources(projected);
    const full = fullRegistryHass(source, snapshot);
    this._planHassMemo = { environment, sig, active, full };
    return active;
  }

  /** HA-only enrichment, outside the portable plan boundary. */
  private _projectHaSmartHomeSources(projected: Parameters<typeof projectEcovacsSources>[1]): unknown {
    if (!this.hass) return projected;
    // Smart-home intent resolution still needs HA's service catalog and direct
    // radio readings and read-only value formatters. Lend no transport/auth to
    // the shared domain frame; the portable presentation bridge stays unchanged.
    return projectEcovacsSources(this, { ...projected, ...haValueFormatters(this.hass), services: this.hass.services,
      zigbeeLqi: directSignalReadings(this.hass), config: this.hass.config }, this.hass);
  }
  private _haSignalEnvironmentPending = false;
  private _publishHaSignalEnvironment(): void {
    // A radio cache can notify while retiring its old HA identity, before
    // publishing the replacement cache. Re-entering projection synchronously
    // would retire it again. Coalesce that notification after the cache settles.
    if (this._haSignalEnvironmentPending) return;
    this._haSignalEnvironmentPending = true;
    queueMicrotask(() => {
      this._haSignalEnvironmentPending = false;
      if (!this.isConnected) return;
      this._hassSequence++;
      if (!this._injectedPlanHost && this._haPlanHost) this._haPlanHost.invalidateData();
      this.requestUpdate();
    });
  }

  private _captureRenderDeviceSnapshot(): void {
    if (!this.planHost.environment.ready) return;
    const now = Date.now();
    const activity = [...this._activityRt.entries()]
      .map(([id, runtime]) => `${id}:${runtime.gen}:${runtime.flashTs}:`
        + `${runtime.flashKind
          && (runtime.expiresAt || runtime.flashTs + ACTIVITY_WINDOW_MS) > now ? 1 : 0}`)
      .join('|');
    const virtualFingerprint = virtualLightFingerprint(this._virtualLights);
    const demand = JSON.stringify([this._space, this._mode === 'devices' && this._showAll, [...this._summary?.entityIds() || []], this._snapshotConsumerDemand()]);
    if (this._capturedSeq === this._hassSequence
        && this._capturedSnapshotDemand === demand
        && this._capturedSnapshotDevices === this._displayDevices
        && this._capturedSnapshotLayout === this._layout
        && this._capturedSnapshotConfigEpoch === this._cfgEpoch
        && this._capturedSnapshotVirtual === virtualFingerprint
        && this._capturedSnapshotTrails === this._vacSrvTrails
        && this._capturedSnapshotTrailFormat === this._vacTrailFormat
        && this._capturedSnapshotActivity === activity) return;
    // #850: the live runtime lends its reuse window (render-snapshot-reuse.ts).
    const snapshot = captureRenderDeviceSnapshot(this as never, this._liveRt?.capture);
    this._capturedSeq = this._hassSequence;
    this._capturedSnapshotDemand = demand;
    this._capturedSnapshotDevices = this._displayDevices;
    this._capturedSnapshotLayout = this._layout;
    this._snapshotLayouts.set(snapshot, this._renderLayout);
    this._capturedSnapshotActivity = activity;
    this._capturedSnapshotConfigEpoch = this._cfgEpoch;
    this._capturedSnapshotVirtual = virtualFingerprint;
    this._capturedSnapshotTrails = this._vacSrvTrails;
    this._capturedSnapshotTrailFormat = this._vacTrailFormat;
    if (!this._visibleDeviceSnapshot || this._continuity.state === 'steady') {
      this._visibleDeviceSnapshot = snapshot;
      this._candidateDeviceSnapshot = null;
    } else {
      this._candidateDeviceSnapshot = snapshot;
    }
  }

  private get _renderDeviceSnapshot(): RenderDeviceSnapshot | null {
    // #813: the held projection is painted only with the geometry it was captured for.
    return selectRenderDeviceSnapshot(
      this._visibleDeviceSnapshot, this._candidateDeviceSnapshot,
      this._stagedToken === this._continuity.token, this._cfgEpoch,
    );
  }

  private get _renderPlanHass(): any {
    return this._renderDeviceSnapshot?.hass || this._planHass;
  }

  private get _renderDevices(): readonly DevItem[] {
    return this._renderDeviceSnapshot?.devices || this._displayDevices;
  }

  /** Normal frames reuse the vacuum-only subset captured with their facts. */
  private get _renderVacuumDevices(): readonly DevItem[] {
    return this._renderDeviceSnapshot?.vacuumDevices || this._displayDevices;
  }

  /**
   * Full registry metadata for diagnostics and action safety checks. Entity
   * states/services for actions always come from the active `_planHass`;
   * disabled rows are exposed here only so the resolver can reject/explain.
   */
  private get _fullRegistryHass(): any {
    void this._planHass;
    return this._planHassMemo?.full || this._planHass;
  }

  private _bindingStatus(binding: string): HaBindingStatus {
    return resolveHaBindingStatus(this._planHass, binding, this._haRegistry);
  }

  /** Redacted client-side support data; no states, names or marker metadata. */
  public houseplanDiagnostics(): {
    registry: ReturnType<typeof haRegistryDiagnostics> & { lastSuccessAgeMs: number | null };
    bindings: Record<HaBindingStatus['kind'], number>;
  } {
    const { registry, bindings } = this._renderLife.diagnostics(
      this._planHass, this._markers, (binding) => this._bindingStatus(binding), this._haRegistry,
    );
    return {
      registry: {
        ...registry,
        lastSuccessAgeMs: registry.lastSuccess
          ? Math.max(0, Date.now() - registry.lastSuccess) : null,
      },
      bindings,
    };
  }

  private _openBindingInHa(binding: string): void {
    const [kind, ref] = binding.split(':');
    if (!ref) return;
    if (kind === 'device') {
      navigate('/config/devices/device/' + encodeURIComponent(ref));
      return;
    }
    if (kind === 'entity') {
      const reg = this._fullRegistryHass.entities?.[ref];
      if (reg?.device_id) {
        navigate('/config/devices/device/' + encodeURIComponent(reg.device_id));
      }
    }
  }

  /** Only device-backed bindings have a stable HA configuration route. */
  private _bindingHasHaPage(binding: string): boolean {
    const [kind, ref] = binding.split(':');
    if (!ref) return false;
    return kind === 'device'
      || (kind === 'entity' && !!this._fullRegistryHass.entities?.[ref]?.device_id);
  }

  private _toggleMarkerDialogVisibility(): void {
    const d = this._markerDialog;
    if (!d) return;
    const status = d.bindingMode === 'ha' ? this._bindingStatus(d.binding) : null;
    const effectivelyHidden = d.hideFromPlan || status?.kind === 'ha_disabled';
    if (effectivelyHidden && status?.kind === 'ha_disabled') {
      this._showToast(this._t(status.reason === 'entity'
        ? 'toast.ha_disabled_show_entity' : 'toast.ha_disabled_show_device'), status.reason === 'entity'
        ? 'toast.ha_disabled_show_entity' : 'toast.ha_disabled_show_device');
      return;
    }
    if (effectivelyHidden && status?.kind === 'unverified') {
      this._showToast(this._t('toast.ha_binding_unverified'), 'toast.ha_binding_unverified');
      return;
    }
    this._markerDialog = { ...d, hideFromPlan: !effectivelyHidden };
  }
  private _onConnReady = (pair?: Parameters<HouseplanCard['_loadFromServer']>[0]): void => {
    if (!this.isConnected) {
      this._connectionWasLost = true; this._read.defer(); return;
    }
    if (this._revalidatingCoordinates) { void this._coordinateLock.recheck(); return; }
    if (this.ownerDocument.visibilityState !== 'hidden') this._resumePlanModelViews();
    if (this._desiredProjection === 'iso') this._continuity.note('3d-ha-reconnect');
    if (this._externalConfigStreamRecovery.blocked) {
      this._externalConfigStreamRecovery.reset(); this._liveSyncConnection = null; this._liveSyncGeneration++;
    }
    this._loadTries = 0;
    clearTimeout(this._loadRetryTimer);
    this._loadRetryTimer = undefined;
    if (this._saveConfigDebounced.pending()) this._saveConfigDebounced.flush();
    if (this._cfgWriting) {
      clearTimeout(this._reloadRetry);
      this._reloadRetry = window.setTimeout(this._onConnReady, 400);
      return;
    }
    if (!this._connectionWasLost && this._continuity.hasCompleteFrame) {
      this._beginContinuityCandidate('connection-ready', false, 'plan');
    } else {
      // A confirmed loss already owns the connection candidate/token.
      this._continuityDataReady = false;
    }
    if (this._loading) return;
    // Re-read config and layout as one mandatory candidate. Optional live-sync
    // subscriptions are then retried independently for whichever channels are
    // still missing; their rejection cannot invalidate this snapshot.
    // `_loadFromServer` adopts each side by revision+fingerprint and preserves
    // equal references.
    void this._loadFromServer(pair);
  };
  private _onConnLost = (): void => {
    if (!this.isConnected) { this._connectionWasLost = true; this._read.defer(); return; }
    this._connectionWasLost = true;
    this._continuityDataReady = false;
    if (this._desiredProjection === 'iso') {
      this._continuity.note('3d-ha-disconnect');
      if (!this._continuity.hasCompleteFrame || !this._spatial.canRetainFrame())
        this._spatial.startConnectionRecovery();
    }
    if (this._booting && !this._continuity.hasCompleteFrame) return;
    this._continuity.connectionLost();
  };
  private _hookConnection(): void { this._connectPlanHost(); }

  /** Optional HA vacuum enrichment does not participate in plan readiness. */
  private _refreshHaVacuumTrails(current: () => boolean): void {
    if (!this.hass || !this.planHost.capabilities.vacuum) return;
    const source = this.hass, key = this.planHost.authorityKey;
    void source.callWS({ type: 'houseplan/trail/get' })
      .then((result: unknown) => { if (current() && this.planHost.authorityKey === key) this._adoptVacuumTrails(result, source); })
      .catch(() => undefined);
  }

  /** Optional smart-home channels deliberately remain outside PlanHost's plan events. */
  private _subscribeHaSmartHomeEvent(event: HouseplanEventName, receive: (event: unknown) => void): Promise<() => void> {
    const connection = this.hass?.connection;
    return connection?.subscribeEvents ? subscribeHouseplanEvent(this.hass!, receive, event) : Promise.resolve(() => undefined);
  }
  /** Existing HA Zigbee presentation; not a portable plan transport. */
  private _renderHaZigbeeTopology(spaceId: string, view: Parameters<typeof renderZigbeeTopologyOverlay>[0]['viewKey']): TemplateResult | typeof nothing {
    if (!this.hass || !this.planHost.capabilities.zigbee) return nothing;
    return renderZigbeeTopologyOverlay({ hass: this.hass, settings: this._settings, devices: this._renderDevices,
      registry: this._haRegistry, currentSpace: spaceId, spaces: this._serverCfg?.spaces, viewKey: view,
      zoom: this._zoom, view: this._mode === 'view', kiosk: this._kiosk,
      native: this._plan3dPresentation ? this._zigbeeNative : undefined,
      ready: this._viewRuntimes.zigbee.state === 'ready', onLayout: () => this._liveRt?.hover() });
  }
  private readonly _zigbeeNative: ZigbeeNativeOverlay = {
    pick: (x, y) => {
      if (this._cameraGestureActive || this._mode !== 'view') return;
      const stage = this._stageEl;
      const target = (this.renderRoot as ShadowRoot).elementFromPoint(x, y);
      if (!stage || !target || !stage.contains(target)) return;
      const path: Element[] = [];
      for (let node: Element | null = target; node && node !== stage; node = node.parentElement) path.push(node);
      path.push(stage);
      if (!sceneGestureFromPath(path)
        || (planGestureOwnerFromPath(path).kind === 'interactive' && !path.some(node => this._nativeDeviceTarget(node)))) return;
      return this._plan3dHost?.pickPaintedDevice(x, y);
    },
    anchor: id => this._plan3dHost?.screenRouteAnchor(id),
    present: links => this._plan3dHost?.presentZigbeeRoutes(links),
  };
  private _registerHaSmartHomeEvents(subscribe: (
    current: () => (() => void) | null | undefined, adopt: (release: () => void) => void,
    event: HouseplanEventName, receive: (event: any) => void | Promise<void>,
  ) => void, ownsContext: () => boolean): void {
    const source = this.hass;
    if (!source) return;
    const capabilities = this.planHost.capabilities;
    const permitted = subscribe;
    subscribe = (current, adopt, event, receive) => {
      if (event === 'houseplan_trail_updated' && !capabilities.vacuum) return;
      if (event === 'houseplan_virtual_light_updated' && !capabilities.virtualDevices) return;
      if (event.includes('radar') && !capabilities.radar) return;
      permitted(current, adopt, event, receive);
    };
    subscribe(() => this._unsubTrail, release => { this._unsubTrail = release; }, 'houseplan_trail_updated',
      vacuumTrailRefresh(() => source.callWS({ type: 'houseplan/trail/get' }), ownsContext,
        result => this._adoptVacuumTrails(result, source)));
    subscribe(() => this._unsubVirtual, release => { this._unsubVirtual = release; }, 'houseplan_virtual_light_updated', ev => {
      const next = applyVirtualLightEvent(this._virtualLights, ev?.data);
      if (next === this._virtualLights) return;
      this._virtualLights = next; this._capturedSnapshotVirtual = '';
      this._cacheSnapshot(); this.requestUpdate();
    });
  }
  /**
   * Signed urls for the content endpoint (audit follow-up B1 regression).
   * A browser cannot authenticate an <image href> or an <a href>: HA takes a
   * Bearer header or an `authSig` signed path, and an element sends neither.
   * So the card asks the backend to sign what it is about to display.
   */
  public readonly _furnitureCatalog = new FurnitureCatalogClient(this);
  private readonly _stockModelHost = {
    get planHost() { return this.card.planHost; },
    requestUpdate() { return this.card.requestUpdate(); },
    card: this,
  };

  private _resumePlanModelViews(): void {
    resumeModelViews(this);
    resumeModelViews(this._stockModelHost);
  }

  private _signer = new ContentSigner(() => this.requestUpdate());

  /** Display url: a signature we hold and still trust, else nothing. */
  private _display(url: string | null | undefined): string {
    return this._signer.display(this.planHost, url);
  }

  private _referencedContentUrls(): Set<string> {
    const urls = referencedContentUrls(this._serverCfg);
    for (const asset of this._decorAssets.values()) urls.add(asset.url);
    for (const shape of this._decorList) {
      if (shape.kind !== 'furniture') continue;
      const preview = this._furnitureCatalog.preview(shape);
      if (preview) urls.add(preview);
      const mask = shape.color ? this._furnitureCatalog.mask(shape) : undefined;
      if (mask) urls.add(mask);
    }
    return urls;
  }

  /** Re-sign what the live config still references (wall tablets outlive one). */
  private _resign(): void {
    this._signer.resign(this.planHost, this._referencedContentUrls());
  }

  private _layoutSyncTimer?: number;

  /**
   * A layout revision appeared. It may well be ours: the event travels over the
   * same socket as the reply to our own write and can arrive first, so
   * reacting immediately means re-reading what we just sent — and, worse,
   * racing a drag that has not been flushed yet. Wait a beat; if our own reply
   * lands in the meantime, `_layoutRev` catches up and there is nothing to do.
   */
  private _onLayoutEvent(rev: number): void {
    if (rev <= this._layoutRev) return;
    clearTimeout(this._layoutSyncTimer);
    this._layoutSyncTimer = window.setTimeout(() => {
      if (rev <= this._layoutRev) return; // it was ours after all
      this._reloadLayoutOnly();
    }, 200);
  }

  /**
   * Remember a revision this card produced, so its own `layout_updated` event
   * is not mistaken for someone else's and does not trigger a pointless
   * re-read of what we just wrote.
   */
  private _noteLayoutRev(r: any): void {
    this._adoption.noteLayoutRevision(r?.rev);
  }

  /**
   * Adopt positions written elsewhere, without dropping our own (HP-1460-03).
   *
   * Only the layout is re-read — the config is untouched, so this cannot
   * disturb an edit in progress. Positions this card has moved but not yet
   * sent are flushed first and then kept on top of the server's answer: a fix
   * for a stale UI must not turn into a lost drag.
   */
  private async _reloadLayoutOnly(): Promise<void> {
    if (!this._serverStorage || !this.planHost.environment.connected) return;
    this._beginContinuityCandidate('layout-reload', false);
    if (this._standaloneLayoutWrite) {
      try { await this._reloadStandaloneLayout(); }
      catch { /* A failed refresh cannot acknowledge a write. */ }
      finally { this._continuityDataReady = true; this.requestUpdate(); }
      return;
    }
    // Snapshot BEFORE flushing. `flush()` runs the debounced writer
    // synchronously, and the first thing that does is empty `_dirtyPos` — so
    // reading the dirty set afterwards found nothing to protect and the server's
    // older position was painted over the drag the user had just made
    // (HP-1461-02). Positions are captured by value for the same reason.
    const mine = new Map<string, any>();
    for (const id of this._dirtyPos) if (this._layout[id]) mine.set(id, this._layout[id]);
    if (this._persistLayout.pending()) this._persistLayout.flush();
    // …and again after the flush: what was dirty is now in flight, and a write
    // sent before this reload was even scheduled is in there too. Until the
    // server acknowledges a position, this card is the authority on it.
    for (const [id, pos] of this._sentPos) mine.set(id, pos);
    try {
      const resp = await this.planHost.request<import('./config-adoption').LayoutResponse>({ type: 'houseplan/layout/get' });
      const remote = resp?.layout || {};
      const merged: Record<string, any> = { ...remote };
      for (const [id, pos] of mine) {
        if (pos === null) delete merged[id];
        else merged[id] = pos;
      }
      this._adoption.adoptMergedLayout(merged, resp, () => {
        this._cancelDeviceDrag();
        retireDeviceBaseline(this._devicePositionHistory);
      });
      this._canOptimizeUndo = !!resp?.can_optimize_undo;
      this._undoKind = (resp?.undo_kind || null) as any;
      this._cacheSnapshot();
      this.requestUpdate();
    } catch {
      /* a failed refresh just leaves the positions we already had */
    } finally {
      this._continuityDataReady = true;
      this.requestUpdate();
    }
  }

  private _dirtyPos = new Set<string>();
  /** Positions sent to the server and not acknowledged yet (HP-1461-02). */
  private _sentPos = new Map<string, DeviceLayout[string] | null>();

  /** Installed only by the verified standalone mount, never by the HA entry. */
  public enableStandaloneLayoutWrite(create: (ports: StandaloneLayoutWritePorts) => StandaloneLayoutWrite): StandaloneLayoutWrite {
    return this._standaloneLayoutWrite ??= create({
      guard: () => {
        const current = this._layoutIO.guard();
        return () => current() && this._loadOk && this.planHost.environment.permissions.write;
      },
      begin: () => this._layoutIO.begin(),
      base: id => this._adoption.snapshot(null)?.layout[id],
      send: command => this.planHost.request(command),
      accept: (id, position, rev) => {
        const saved = this._adoption.snapshot(null);
        const gap = rev > this._layoutRev + 1;
        if (saved && saved.layout_rev <= rev) {
          const extra = Object.entries(saved.layout[id] ?? {}).filter(([key]) => !['x', 'y', 's', 'k'].includes(key));
          this._adoption.acceptLayoutPosition(id, { ...Object.fromEntries(extra), ...position }, rev);
        } else {
          this._adoption.noteLayoutRevision(rev);
        }
        this._adoption.refreshLayoutFingerprint();
        this._cacheSnapshot();
        // An independent label may have committed first. Its event alone
        // cannot fill this gap after our receipt advances the revision.
        if (gap) void this._reloadStandaloneLayout().catch(() => undefined);
      },
      recover: id => {
        this._dirtyPos.delete(id);
        return this._reloadStandaloneLayout();
      },
      reportFailure: error => this._captureToast()(this._t('toast.pos_save_failed', { err: this._errText(error) }), 'toast.pos_save_failed'),
    });
  }

  /** Do not flush or overlay rejected drafts while reconciling the server. */
  private async _reloadStandaloneLayout(): Promise<boolean> {
    const current = this._layoutIO.guard();
    if (!current() || !this.planHost.environment.connected) return false;
    const resp = await this.planHost.request<import('./config-adoption').LayoutResponse>({ type: 'houseplan/layout/get' });
    if (!current() || !resp?.layout || !Number.isSafeInteger(resp.rev) || Number(resp.rev) < this._layoutRev) return false;
    const merged = { ...resp.layout };
    for (const id of this._standaloneLayoutWrite!.pendingKeys()) {
      const position = this._layout[id];
      if (position) merged[id] = position;
    }
    this._adoption.adoptMergedLayout(merged, resp);
    this._canOptimizeUndo = !!resp.can_optimize_undo;
    this._undoKind = (resp.undo_kind || null) as any;
    this._cacheSnapshot();
    this.requestUpdate();
    return true;
  }

  private _beginRoomLabelGesture(id: string): object | null | undefined {
    return this._standaloneLayoutWrite?.beginGesture(id);
  }

  private _endRoomLabelGesture(id: string, claim?: object): void {
    if (claim) this._standaloneLayoutWrite?.endGesture(id, claim);
  }

  private _retireStandaloneLayoutWrites(): void {
    this._standaloneLayoutWrite?.retire();
  }

  private _stageRoomLabelPosition(id: string, position: DeviceLayout[string], claim?: object): void {
    if (this._standaloneLayoutWrite) {
      const { k, ...rest } = position;
      position = canonicalizePosition({
        ...rest, ...(typeof k === 'number' && Number.isFinite(k) ? { k: Math.min(3, Math.max(.5, k)) } : {}),
      });
      if (!claim || !this._standaloneLayoutWrite.stage(id, position, claim)) return;
    }
    this._adoption.stageLocalLayout({ ...this._layout, [id]: position });
    this._dirtyPos.add(id);
  }

  private _persistLocalLayout(): void {
    this._layout = canonicalizeLayoutGeometry(this._layout);
    localStorage.setItem(LS_KEY, JSON.stringify(this._layout));
  }

  private _persistLayout = this._debounceToast((showToast) => {
    if (this._coordinateLock.holdSave('layout')) return;
    if (this._standaloneLayoutWrite) {
      for (const id of this._dirtyPos) {
        this._dirtyPos.delete(id);
        this._standaloneLayoutWrite.flush(id);
      }
      return;
    }
    if (this._serverStorage) {
      const isCurrent = this._layoutIO.guard();
      if (!isCurrent() || !this._loadOk) return;
      // point-wise updates: do not overwrite positions changed in other windows
      const ids = [...this._dirtyPos];
      this._dirtyPos.clear();
      for (const id of ids) {
        const pos = canonicalizePosition(this._layout[id]);
        if (!pos) continue;
        this._layout = { ...this._layout, [id]: pos };
        // Labels and markers share the exact point-write ACK/retirement owner.
        void this._persistDevicePlacement(id, pos)
          .catch((e: unknown) => { if (isCurrent()) showToast(this._t('toast.pos_save_failed', { err: this._errText(e) }), 'toast.pos_save_failed'); });
      }
      this._cacheSnapshot();
    } else {
      this._persistLocalLayout();
    }
  }, 600);

  // ================= devices from the registries =================

  private _maybeRebuildDevices(createdRooms?: readonly CreatedAreaRoom[]): void {
    if ((this.ownerDocument.visibilityState === 'hidden' || this._routeDepartureHandled) && !createdRooms?.length) {
      this._regSignature = '';
      return;
    }
    const h = this._planHass;
    const registry = this._haRegistry;
    const sig =
      haRegistryBuildSignature(h, registry) + ':' + Object.keys(h.areas).length + ':' +
      (this._norm ? 'n' : 'l') + ':' + langOf(h, this._config?.language);
    const sameStateMetadata = this._deviceRosterState.matches(h);
    if (sig === this._regSignature && this._devices.length && sameStateMetadata) return;
    this._regSignature = sig;
    // Writers may request a rebuild after any config ACK. Only roster inputs
    // can make it necessary; ordinary HA ticks still take the O(1) path above.
    const areaToSpace = this._norm && this._serverCfg
      ? Object.fromEntries(this._serverCfg.spaces.flatMap(space =>
        (space.rooms || []).filter((room: RoomCfg) => room.area).map((room: RoomCfg) => [room.area, space.id])))
      : Object.fromEntries(Object.entries(this._areaToSpace).map(([area, value]) => [area, value.space]));
    // View's only roster-related global scalar is the obsolete seeded
    // discovery flag. Other readers of _settings include automatic saves.
    const settings = this._mode === 'view' && this._norm
      ? this._viewPlanPair.config?.settings ?? {}
      : this._settings;
    const buildKey = JSON.stringify([sig, this._markers, areaToSpace, this._serverCfg?.spaces[0]?.id,
      settings.group_lights, settings.filter_seeded, settings.show_all, settings.exclude_integrations, settings.icon_rules]);
    const reuseRoster = sameStateMetadata && this._deviceBuildKey === buildKey && this._deviceBuildOwner === this.planHost.authorityKey && this._devices.length;
    this._deviceBuildKey = buildKey;
    this._deviceBuildOwner = this.planHost.authorityKey;
    const previousDevices = this._devices;
    const before = new Map(this._devices.map((d) => [d.id, d.bindingStatus?.kind || 'active']));
    if (!reuseRoster) this._devices = this._deviceRosterState.capture(h, observed => buildDevices({
      hass: observed,
      registry,
      areaToSpace,
      markers: this._markers,
      settings,
      excluded: this._excluded,
      showAll: !settings.filter_seeded && !!settings.show_all,
      firstSpaceId: this._model[0]?.id || '',
      loc: (k) => this._t(k),
      iconRules: this._iconRules,
    }));
    const savedBindings = this._markers
      .filter((marker) => !marker.removed && marker.binding !== 'virtual')
      .map((marker) => marker.binding).sort();
    const bindingCacheKey = registry.revision + ':' + savedBindings.map(binding =>
      binding + (binding.startsWith('entity:') ? ':' + !!h.states?.[binding.slice(7)] : '')).join('|');
    if (registry.authoritative && bindingCacheKey !== this._haBindingCacheKey) {
      const statuses = new Map<string, HaBindingStatus>();
      for (const binding of savedBindings) {
        statuses.set(binding, resolveHaBindingStatus(h, binding, registry));
      }
      cacheHaBindingStatuses(statuses);
      this._haBindingCacheKey = bindingCacheKey;
    }
    let areaRelocations: AreaRelocationResolution | null = null;
    if (registry.authoritative) {
      areaRelocations = this._resolveAreaRelocations(registry);
      this._areaRelocationIds = new Set(areaRelocations.relocateIds);
      if (this._areaRelocationIds.size) {
        this._cancelDeviceDrag();
        const relocating = this._areaRelocationIds;
        this._devicePositionHistory.removeWhere(({ before, after }) =>
          [before, after].some(state => historyTouchesDevice(state, id => relocating.has(id))));
        const dialog = this._markerDialog;
        // A rebind can rediscover the old HA device while its save is pending.
        // Do not replace that transaction's draft: completion owns its identity.
        if (dialog?.devId && !dialog.busy && !dialog.roomTouched && this._areaRelocationIds.has(dialog.devId)) {
          const current = this._devices.find((device) => device.id === dialog.devId);
          if (current) this._markerDialog = {
            ...dialog,
            room: current.marker?.room_id
              ? `${current.space}#@${current.marker.room_id}`
              : current.space && current.area ? `${current.space}#${current.area}` : '',
          };
        }
      }
    }
    this._defPos = this._defaultPositions();
    if (createdRooms && this._serverCfg && this._canEdit)
      this._editorRuntime?.roomDeviceDiscovery.capture(createdRooms, previousDevices, this._devices, this._serverCfg);
    this._syncNewDevices();
    this._seedHiddenDevices();
    if (areaRelocations) this._syncAreaRelocations(areaRelocations);
    // Rebuilds also happen without a hass update (marker save/rebind). Establish
    // new baselines and clear old flashes synchronously, before the next paint.
    this._syncActivityRuntime();
    const liveVac = new Set(this._displayDevices.filter((d) => !d.hidden).map((d) => d.id));
    for (const id of this._vacRt.keys()) if (!liveVac.has(id)) this._vacRt.delete(id);
    if (this._infoCard) {
      const current = this._devices.find((d) => d.id === this._infoCard!.id);
      this._infoCard = current && current.bindingStatus?.kind !== 'ha_disabled'
        ? current : null;
    }
    const disabledNow = this._devices.some(
      (d) => d.bindingStatus?.kind === 'ha_disabled' && before.get(d.id) !== 'ha_disabled',
    );
    if (disabledNow) {
      if (this._infoCard?.bindingStatus?.kind === 'ha_disabled'
          || this._devices.find((d) => d.id === this._infoCard?.id)?.bindingStatus?.kind === 'ha_disabled') {
        this._closeInfoCard();
      }
      if (this._deviceDrag
          && this._devices.find((d) => d.id === this._deviceDrag!.id)?.bindingStatus?.kind === 'ha_disabled') {
        this._cancelDeviceDrag();
        this._devicePositionHistory.clear();
      }
      this._viewHold.cancel();
      this._holdFired = false;
      this._tip = null;
      this._tapConfirm = null;
    }
    if (this._nativeMoreInfoEntity && !this._planEntityAvailable(this._nativeMoreInfoEntity)) {
      fireEvent(this, 'hass-more-info', { entityId: null });
      this._nativeMoreInfoEntity = null;
    }
  }

  /**
   * Join filtered placement decisions with fail-safe registry lifecycle
   * evidence. The two inputs deliberately stay separate: a device that cannot
   * be painted is not thereby absent from Home Assistant.
   */
  private _resolveAreaRelocations(registry = this._haRegistry): AreaRelocationResolution {
    const cleanup = resolveAreaSnapshotCleanup({
      snapshot: this._settings.marker_area_snapshot,
      authoritative: registry.authoritative,
      revision: registry.revision,
      registryDevices: registry.devices,
      registryEntities: registry.entities,
      liveStates: this.hass?.states,
      markers: this._markers,
      previousCandidates: this._areaSnapshotCleanupCandidates,
    });
    this._areaSnapshotCleanupCandidates = cleanup.candidates;
    if (cleanup.needsConfirmationRefresh && this._canEdit)
      void this.planHost.refreshRegistry?.(3000).catch(() => false);
    return resolveDeviceAreaRelocations({
      devices: this._devices,
      model: this._model,
      layout: this._renderLayout,
      snapshot: this._settings.marker_area_snapshot,
      authoritative: registry.authoritative,
      cleanupSnapshotIds: cleanup.removeIds,
      coordinateScale: NORM_W,
    });
  }

  /**
   * "New device" flag (server-side, shared by every client): an auto device
   * that appears after the known baseline was recorded gets a red dot until
   * someone opens its editor. The baseline is seeded silently on first run,
   * so an upgrade never floods the plan with dots.
   */
  private _syncNewDevices(): void {
    if (!this.planHost.capabilities.devices) return;
    if (!this._norm || !this._loadOk || !this._serverCfg || !this._canEdit) return;
    // only auto-appearing icons: area devices and light groups; markers are user-made
    const autoIds = this._devices.filter((d) => !d.marker && !d.virtual).map((d) => d.id).sort();
    const key = autoIds.join(',');
    if (key === this._newSyncKey) return; // same registry picture — nothing to do
    this._newSyncKey = key;
    const st: any = this._settings;
    const expected = this._editorRuntime?.roomDeviceDiscovery.pendingIds(this._serverCfg);
    const { fresh, known } = diffNewDevices(autoIds.filter(id => !expected?.has(id)), st.known_devices);
    if (!Array.isArray(st.known_devices) || fresh.length) {
      const newIds = [...new Set([...(st.new_device_ids || []), ...fresh])];
      this._serverCfg = {
        ...this._serverCfg,
        settings: { ...st, known_devices: known, new_device_ids: newIds },
      };
      this._saveConfig();
    }
  }

  /**
   * Persist authoritative registry-Area transitions without ever letting a
   * stale saved point win between registry paint and server acknowledgement.
   * Layout deletion is deliberately completed before provenance advances.
   */
  private _syncAreaRelocations(resolution: AreaRelocationResolution): void {
    if (!this.planHost.capabilities.devices || !this.planHost.capabilities.haAreas) return;
    const showToast = this._captureToast();
    // A continuity-cache frame is renderable before the authoritative config
    // and layout pair has finished loading. Never let that stale frame drive a
    // destructive lifecycle write: the cached Area snapshot can disagree with
    // the server layout and delete a valid saved point during cold start.
    if (!this._loadOk || !this._serverCfg || !this._norm
        || !this._canEdit || !this._haRegistry.authoritative) return;
    const actionable = resolution.decisions.filter(
      (decision) => decision.updateSnapshot || decision.removeSnapshot,
    );
    if (!actionable.length) return;
    const key = contentFingerprint({
      snapshot: markerAreaSnapshotOf(this._settings.marker_area_snapshot),
      decisions: actionable,
    });
    if (key === this._areaRelocationSyncKey) return;
    this._areaRelocationSyncKey = key;

    this._areaRelocationWrite = this._areaRelocationWrite.catch(() => undefined).then(async () => {
      if (!this._serverCfg || !this._haRegistry.authoritative) return;
      // The queue may have waited behind another registry/config mutation.
      // Re-resolve at execution time so an explicit room choice or rebind wins.
      const current = this._resolveAreaRelocations();
      this._areaRelocationIds = new Set(current.relocateIds);
      const committed = new Set<string>();
      const deletedPlacements = new Map<string, DevicePlacement>();
      let deleteFailed = false;
      for (const decision of current.decisions) {
        if (!decision.relocate) continue;
        const before = devicePlacement(this._layout, decision.id);
        try {
          await this._persistDevicePlacement(decision.id, null);
          committed.add(decision.id);
          if (before) deletedPlacements.set(decision.id, before);
          this._areaRelocationIds.delete(decision.id);
        } catch (error: unknown) {
          deleteFailed = true;
          this._layout = applyDevicePlacement(this._layout, decision.id, before);
          showToast(this._t('toast.pos_save_failed', { err: this._errText(error) }), 'toast.pos_save_failed');
        }
      }

      const st = this._settings;
      const nextSnapshot = applyAreaRelocationResolution(
        st.marker_area_snapshot, current, committed,
      );
      const nextAttention = [...new Set([
        ...(Array.isArray(st.new_device_ids) ? st.new_device_ids : []),
        ...committed,
      ])];
      const snapshotChanged = contentFingerprint(nextSnapshot)
        !== contentFingerprint(markerAreaSnapshotOf(st.marker_area_snapshot));
      const attentionChanged = contentFingerprint(nextAttention)
        !== contentFingerprint(Array.isArray(st.new_device_ids) ? st.new_device_ids : []);
      if (snapshotChanged || attentionChanged) {
        const failure = await writeAreaProvenance({
          settings: () => this._settings,
          stage: (settings) => this._setAreaLifecycleConfig({ ...this._serverCfg!, settings }),
          refreshFingerprint: () => this._adoption.refreshConfigFingerprint(),
          write: () => this._writeConfig(null, showToast),
          deferred: this._saveConfigDebounced,
        }, st, nextSnapshot, attentionChanged ? nextAttention : undefined);
        if (failure) {
          const { error } = failure;
          // Config and layout are separate stores, but this lifecycle change is
          // one user transaction. A rejected provenance write must put every
          // successfully deleted manual point back before the relocation may
          // retry. Keep the ids pending while restoring so the stale point
          // cannot win the render against the authoritative registry Area.
          for (const id of committed) this._areaRelocationIds.add(id);
          const restoreFailed = new Set<string>();
          for (const [id, placement] of deletedPlacements) {
            try {
              await this._persistDevicePlacement(id, placement);
            } catch (restoreError: unknown) {
              restoreFailed.add(id);
              showToast(this._t('toast.pos_save_failed', {
                err: this._errText(restoreError),
              }), 'toast.pos_save_failed');
            }
          }
          this._areaRelocationSyncKey = '';
          this._regSignature = '';
          const code = error && typeof error === 'object' && 'code' in error
            ? (error as { code?: unknown }).code : undefined;
          if (code === 'conflict') {
            showToast(this._t('toast.conflict'), 'toast.conflict');
            await this._reloadConfigOnly(true);
          } else if (!isGeometryCleanupRefusal(error)) {
            showToast(this._t('toast.cfg_save_failed', { err: this._errText(error) }), 'toast.cfg_save_failed');
          }
          if (restoreFailed.size && this._serverCfg) {
            const attentionSettings = this._settings;
            const attention = [...new Set([
              ...(Array.isArray(attentionSettings.new_device_ids)
                ? attentionSettings.new_device_ids : []),
              ...restoreFailed,
            ])];
            const attentionConfig: ServerConfig = {
              ...this._serverCfg,
              settings: { ...attentionSettings, new_device_ids: attention },
            };
            this._setAreaLifecycleConfig(attentionConfig);
            try {
              await this._writeConfig(null, showToast);
            } catch (attentionError: unknown) {
              showToast(this._t('toast.cfg_save_failed', {
                err: this._errText(attentionError),
              }), 'toast.cfg_save_failed');
            }
          }
        }
      }
      if (deleteFailed) this._areaRelocationSyncKey = '';
      this.requestUpdate();
    });
  }

  /** Ids currently flagged as new (drawn with the red dot). */
  private get _newIds(): Set<string> {
    const list = this._settings.new_device_ids;
    return new Set([...(Array.isArray(list) ? list : []), ...this._areaRelocationIds]);
  }

  /** First visit to the device's editor acknowledges its "new" flag. */
  private _ackNewDevice(id: string): void {
    if (!deviceEditorAllowed(this._canEdit, this._kiosk)) return;
    if (!this._newIds.has(id) || !this._serverCfg) return;
    void acknowledgeNewDevice(this as unknown as Parameters<typeof acknowledgeNewDevice>[0], id);
  }

  /** Filtering + light groups + overrides + virtual devices. */
  private get _markers(): Marker[] {
    return (this._mode === 'view' ? this._renderCfg : this._serverCfg)?.markers || [];
  }

  private _roomLqi(area: string | null): number | null {
    if (!area) return null;
    return areaLqi(this._renderPlanHass, this._renderDevices, area);
  }

  // ================= positions =================

  /** Bounding rectangle of a room (rect or polygon) in render units. */
  private _roomBounds(r: RoomCfg): { x: number; y: number; w: number; h: number } {
    if (r.poly && r.poly.length) {
      const xs = r.poly.map((p) => p[0]);
      const ys = r.poly.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    return { x: r.x ?? 0, y: r.y ?? 0, w: r.w ?? 0, h: r.h ?? 0 };
  }

  private _defaultPositions(spaceId = this._space): Record<string, { x: number; y: number }> {
    const map: Record<string, { x: number; y: number }> = {};
    const iconPct = this._config?.icon_size ?? 2.5;
    for (const s of this._model) {
      if (s.id !== spaceId) continue;
      // docs/CANVAS.md §6: the icon's RENDER-unit footprint follows the plan's
      // own size — NORM_W for anything inside the old square (identical to
      // before), proportionally more for a plan several canvases wide.
      const minDist = (iconPct / 100) * iconUnit(s) * 1.3;
      for (const r of s.rooms) {
        if (!r.area) continue;
        // HA-disabled saved markers stay in the roster: they render nowhere
        // outside the service ghost, but reserve their old auto-grid slot so
        // temporary deactivation cannot shuffle visible neighbours.
        // #780: read the stored strips (the model may lag one adoption behind).
        const leds = ledStripsByMarker(this._serverCfg?.spaces.find((x) => x.id === s.id) ?? s);
        const ds = this._devices.filter((d) => d.area === r.area && d.space === s.id && !leds.has(d.id));
        if (!ds.length) continue;
        const b = this._roomBounds(r);
        const pad = Math.min(b.w, b.h) * 0.1;
        const iw = b.w - pad * 2;
        const ih = b.h - pad * 2;
        const cols = Math.max(1, Math.round(Math.sqrt((ds.length * iw) / Math.max(ih, 1))));
        const rows = Math.ceil(ds.length / cols);
        const cw = iw / cols;
        const ch = ih / Math.max(rows, 1);
        const pts = ds.map((_, i) => ({
          x: b.x + pad + cw * ((i % cols) + 0.5),
          y: b.y + pad + ch * (Math.floor(i / cols) + 0.5),
        }));
        declump(pts, b, minDist, pad * 0.5);
        // an auto-placed icon lands on a node too (docs/CANVAS.md §9) — the
        // owner's "everything on the grid" covers what the card places itself
        ds.forEach((d, i) => (map[d.id] = snapPt(pts[i])));
      }
    }
    return map;
  }

  /** Device position in render units of the current space. */
  private _pos(d: DevItem, contacts = true): { x: number; y: number } {
    // The snapshot can predate the catalog, whose metadata decides where the lamp shines.
    const captured = this._fixture(d.id) ? undefined : this._renderDeviceSnapshot?.positions.get(d.id);
    const point=captured ? { x: captured.x, y: captured.y } : this._livePos(d);
    return !contacts || this._renderProjection==='iso' && !ISO_LAB_FLOOR_MARKERS ? point : this._deviceContacts?.position(d.id,point) ?? point;
  }

  /** Keep the flat DOM correction and the initial marker render on the same draft position. */
  private _markerPaintPosition(device: DevItem, draft?: PropertiesPlanPreview['device']): { x: number; y: number } {
    const saved = this._lampCorner(device) ?? this._pos(device);
    return draft?.id === device.id ? { x: draft.x ?? saved.x, y: draft.y ?? saved.y } : saved;
  }

  /** Flat View: the icon of a lamp is a small tag at the top right corner of the model, as seen on screen. */
  private _lampCorner(device: DevItem): { x: number; y: number } | undefined {
    if (this._mode !== 'view' || this._renderProjection === 'iso' || device.space !== this._space) return;
    const view = this._lampView(), item = view?.linked.get(device.id);
    return item && view!.corner(item, this._rotation, this._lampTagRadius);
  }
  private _lampTagRadius = 0;
  /** The size of a device icon that stands beside its model, relative to an ordinary icon. */
  private readonly _lampTagScale = .55;

  private get _isoFloorMarkerPlane(): readonly number[] | undefined {
    const camera = this._isoFloorCamera;
    return camera && ISO_LAB_FLOOR_MARKERS ? isoFloorMatrix(camera) : undefined;
  }

  /**
   * Lamps that stand for devices (#1778). The chunk comes with the first plan
   * that has one; until then, and on every other plan, the card knows nothing of them.
   */
  private _lampChunk: import('./light-model-runtime').LightModelView | null = null;
  private _lampView(needed = false): import('./light-model-runtime').LightModelView | null {
    if (this._lampChunk || !this.isConnected || !needed && !lightModelsPresent(this._decorList)) return this._lampChunk;
    const module = lightRuntime(this._space, () => { if (this.isConnected) this.requestUpdate(); });
    return module && (this._lampChunk = new module.LightModelView(this as never));
  }
  /** Lamp commands of the editors: the dialog block, the pickers, input on the model. */
  public _lightModels: import('./light-model-editor').LightModelEditor | null = null;
  public _lightEditor(entry: string): import('./light-model-editor').LightModelEditor | null {
    if (this._lightModels || !this._editorRuntime) return this._lightModels;
    const view = this._lampView(true);
    const module = lightEditorModule(entry, () => { if (this.isConnected) this.requestUpdate(); });
    return module && view && (this._lightModels = module.createLightModelEditor(this, view));
  }
  private _fixture(id: string) { return this._lampView()?.fixtures.get(id); }
  public _lampAssets() {
    const host = this._stockModelHost;
    return { has: (model: string) => loadedModelAssets(host).has(model), revision: modelRevision(host) };
  }
  public readonly _lampUnit = CANONICAL_VIEW_BASIS.sceneUnitsPerCm;
  public get _lampSectionHeightCm(): number { return isoWallSectionHeightCm(this._curSpaceCfg); }

  private _placed3dFurniture(item: DecorFurniture,
    lamps: Pick<import('./light-model-runtime').LightModelView, 'placed'> | null,
    sectionHeight = this._lampSectionHeightCm): DecorFurniture {
    if (lamps && (item.light || item.elevation_auto)) return lamps.placed(item);
    const entry = this._furnitureCatalog.variant(item);
    if (entry?.light?.mount !== 'ceiling') return item;
    const height = item.height_cm ?? entry.height;
    return { ...item, height_cm: height, elevation_cm: item.elevation_cm ?? ceilingLampElevation(sectionHeight, height) };
  }
  private _projectFurniture3d(shown: readonly DecorShape[], decor: DecorShape[],
    lamps: Pick<import('./light-model-runtime').LightModelView, 'placed' | 'carries'> | null,
    fixtures: ReadonlyMap<string, import('./light-model-runtime').Fixture>,
    furniture3d: import('./plan-3d-world').Plan3dFurniture[], stock: StockFurnitureModel[],
    sectionHeight: number, preview?: (item: DecorFurniture) => DecorFurniture): void {
    for (const source of shown) {
      // While the lamp chunk loads, a body without its device would take no input and shade its own icon.
      if (source.kind !== 'furniture' || source.light && !lamps && !preview) continue;
      const object = preview?.(source) ?? source;
      const item = this._placed3dFurniture(object, lamps, sectionHeight);
      const cabinet = item.tv_cabinet_id ? tvCabinet(decor, item) : undefined;
      const liftCm = cabinet ? tvCabinetSurfaceCm() : 0;
      const shape = cabinet ? tvOnCabinet(item, cabinet) : item;
      const style = this._decorResolvedStyle(item);
      const description = this._furnitureCatalog.variant(shape);
      const parts = this._furnitureCatalog.fallback(shape);
      const fallback = description && parts ? { parts, height: description.height, elevation: description.elevation } : undefined;
      const fallbackShape = (shape.symbol === 'tv' || shape.symbol === 'tv_wall')
        ? {...shape, height_cm: this._furnitureCatalog.renderedVerticalSize(shape, description).height} : shape;
      const waiting = fixtures.get(item.light?.marker ?? '');
      // Its icon stands in for the body. A box here would also swallow the light inside it.
      if (!waiting || waiting.shown || waiting.item.id !== item.id) furniture3d.push({ record: item, cabinet, shape: fallbackShape, liftCm, color: style.color, opacity: .65, fallback });
      if (description && style.opacity > 0) {
        const size = this._furnitureCatalog.renderedVerticalSize(shape, description);
        stock.push({ id: item.id, kind: 'model3d', asset_id: description.model, name: item.symbol,
          x: shape.x, y: shape.y, w: shape.w, h: shape.h, angle: shape.angle,
          flip_h: shape.flip_h, flip_v: shape.flip_v, height_cm: size.height,
          elevation_cm: size.elevation + (shape.elevation_cm == null ? liftCm * FURNITURE_NOMINAL_CM_SCALE : 0),
          material_colors: shape.material_colors, material_patterns: shape.material_patterns, material_modes: shape.material_modes,
          exactShadow: lamps?.carries(item.id) || undefined,
          fixture: fixtures.get(item.light?.marker ?? '')?.item.id === item.id
            ? { marker: item.light!.marker, glow: fixtures.get(item.light!.marker)!.light.glow } : undefined,
          stock: { opacity: style.opacity, finishes: description.finishes } });
      }
    }
  }

  private _projectSpiralModels(stairs3d: ReturnType<typeof physicalStairItems>, stock: StockFurnitureModel[]): void {
      for (const { id, volume, finishes } of stairs3d) {
        if (!volume.helix) continue;
        const { cx, cy, radius, angle, sign } = volume.helix;
        // The catalog GLB ascends counterclockwise from the positive X axis.
        // To descend, enter at its upper end, keeping the railing upright.
        const flip_v = (sign === 1) !== !!volume.descending;
        const railing = volume.railing ?? 'none';
        const description = this._furnitureCatalog.variant({ symbol: 'stairs_spiral', railing, flip_v: sign === 1 });
        if (!description) continue;
        const height = volume.height / CANONICAL_VIEW_BASIS.sceneUnitsPerCm;
        stock.push({ id: 'stair:' + id, kind: 'model3d', asset_id: description.model, name: 'stairs_spiral',
          x: (cx - radius) / NORM_W, y: (cy - radius) / this._decorH,
          w: 2 * radius / NORM_W, h: 2 * radius / this._decorH, angle: angle * 180 / Math.PI,
          flip_v, height_cm: height, elevation_cm: volume.descending ? -height : 0,
          material_colors: finishes ? { 'furn.body': finishes.frame, 'furn.tread': finishes.tread,
            'furn.hardware': finishes.posts, 'furn.trim': finishes.handrail } : undefined,
          stock: { opacity: 1, finishes: description.finishes, spiral: volume.descending ? 'down' : 'up' } });
      }
  }

  /** The lamp body under a 3D pointer. A chandelier is mostly gaps, so a near miss counts:
   * hover, tap and room zoom all ask here and cannot disagree. Another device always wins. */
  private _lampAt(event: { clientX: number; clientY: number }): DevItem | undefined {
    const host = this._plan3dHost, view = host && this._lampView(), fixtures = view?.fixtures;
    if (!host || !fixtures?.size) return;
    const lamp = (id: string | undefined) => id && fixtures.get(id)?.shown
      ? this._renderDevices.find(d => d.id === id && d.space === this._space && !d.hidden) : undefined;
    const { clientX: x, clientY: y } = event, exact = host.pick(x, y);
    if (exact) return lamp(exact);
    // Every probe paints the pick scene again, so there are none away from the lamps.
    const reaches = (event as PointerEvent).pointerType === 'touch' ? [6, 12] : [4];
    if (![...fixtures.values()].some(fixture => fixture.shown && host.nearBox(view!.bounds(fixture), x, y, reaches[reaches.length - 1]))) return;
    for (const reach of reaches)
      for (let i = 0; i < 8; i++) {
        const near = lamp(host.pickPaintedDevice(x + reach * Math.cos(i * Math.PI / 4), y + reach * Math.sin(i * Math.PI / 4)));
        if (near) return near;
      }
    return;
  }
  /** What is on the plan: never a form that is not chosen, nor the lamp of a hidden device.
   * "Hide decor" keeps the lamps, because they are devices. */
  private _shownDecor(hideDecor: boolean): DecorShape[] {
    if (!hideDecor && !this._decorList.some(item => item.kind === 'furniture' && item.light)) return this._decorList;
    const linked = lightModelsByMarker(this._spaceModel(), this._decorList);
    return this._decorList.filter(item => {
      const marker = item.kind === 'furniture' ? item.light?.marker : undefined;
      if (!marker) return !hideDecor;
      return linked.get(marker) === item && this._renderDevices.some(d => d.id === marker && d.space === this._space && !d.hidden);
    });
  }
  public _ledSectionConvert(devId: string): void {
    const space = this._space, mode = this._mode, request = this._editorModeRequest;
    const target = this._devices.find(device => device.id === devId && device.space === space);
    if (!target || (mode !== 'view' && mode !== 'devices')) return;
    const binding = markerSettingsTargetKey(target), authority = this._configWriteGuard();
    const navigation = this._editorRuntime?.navigationIntent, inbox = this._deviceInbox;
    const current = () => this.isConnected && this._loadOk && authority() && this._space === space
      && deviceEditorAllowed(this._canEdit, this._kiosk) && this._deviceInbox === inbox && !this._blockingDialogOpen(!!inbox)
      && this._devices.some(device => device.id === devId && markerSettingsTargetKey(device) === binding);
    const entry = `tool${Date.now()}`;
    const go = () => {
      if (!current() || this._mode !== mode || this._editorModeRequest !== request
        || this._editorRuntime?.navigationIntent !== navigation) return;
      const open = () => {
        if (!current() || this._mode !== 'devices') return;
        const editor = ledEditorFor(this as never, entry);
        if (!editor) return;
        // Closing device settings restores the catalog. Drawing needs the canvas.
        if (inbox) this._deviceInbox = null;
        editor.open(devId);
      };
      if (mode === 'view') void this._requestMode('devices', true, false, open);
      else open();
    };
    if (ledEditorModule(entry, go)) go();
  }

  private _livePos(d: DevItem): { x: number; y: number } {
    const s = this._spaceModelById(d.space);
    // #780: a marker shown as an LED strip is placed at the strip's anchor.
    const led = ledStripsByMarker(s).get(d.id);
    if (led) return ledAnchor(led.points, NORM_W);
    const emission = d.space === this._space ? this._fixture(d.id)?.emission.source : undefined;
    if (emission) return { x: emission[0], y: emission[2] };
    const saved = this._areaRelocationIds.has(d.id) ? undefined : this._renderLayout[d.id];
    if (saved) {
      if (this._norm) {
        if (saved.s === d.space) {
          return { x: saved.x * NORM_W, y: saved.y * NORM_W };
        }
      } else if (saved.s === undefined) {
        return { x: saved.x, y: saved.y };
      }
    }
    if (!this._defPos[d.id]) Object.assign(this._defPos, this._defaultPositions(d.space));
    if (this._defPos[d.id]) return this._defPos[d.id];
    if (!s) return { x: NORM_W / 2, y: NORM_W / 2 };
    // the middle of what IS drawn, not of a canvas that has no edges any more
    return snapPt(spaceCenter(s));
  }

  private _devicePlacementForCanvas(d: DevItem, x: number, y: number, exact = false): DevicePlacement {
    if (!this._norm) return { x: Math.round(x), y: Math.round(y) };
    // A proven contact or exact keyboard translation bypasses the lattice,
    // never canonicalization or the existing guarded writer.
    if (exact) return canonicalizePosition({ s: d.space, x: clampCanvasN(x / NORM_W), y: clampCanvasN(y / NORM_W) });
    const drag = this._deviceDrag;
    const origin = drag?.id === d.id ? drag : this._drag?.id === d.id ? this._drag : null;
    const ox = origin?.ox ?? 0, oy = origin?.oy ?? 0;
    const pitch = origin ? this._snapPitch : this._gridPitch;
    const gx = ox + snapToGrid(x - ox, pitch);
    const gy = oy + snapToGrid(y - oy, pitch);
    return canonicalizePosition({ s: d.space, x: clampCanvasN(gx / NORM_W), y: clampCanvasN(gy / NORM_W) });
  }

  private _previewDevicePlacement(deviceId: string, placement: DevicePlacement | null): void {
    this._layout = applyDevicePlacement(this._layout, deviceId, placement);
    this.requestUpdate();
  }

  /** Abort an uncommitted device preview. Returns true when a drag existed. */
  private _cancelDeviceDrag(): boolean {
    this._editorRuntime?.keyboardNudge.retire();
    const drag = this._deviceDrag;
    if (!drag) return false;
    this._editorRuntime?._cancelPointerMove('device');
    this._deviceDrag = null;
    this._deviceDragRetirement.retire(drag.pointerId);
    this._deviceHits.cancel(drag.pointerId);
    try {
      if (drag.source?.hasPointerCapture?.(drag.pointerId)) {
        drag.source.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // Pointer capture may already have ended before the cancellation signal.
    }
    this._previewDevicePlacement(drag.id, drag.before);
    this._editorRuntime?._commitLiveEditor(drag.id);
    return true;
  }

  /** One serial, point-wise position write used by drag commit and history. */
  private async _persistDevicePlacement(
    deviceId: string,
    placement: DevicePlacement | null,
    related?:DevicePositionState['related'],
    commandGuard?:import('./device-contact-write').PlacementCommandGuard,
  ): Promise<void> {
    const isCurrent = this._layoutIO.guard();
    if (this._serverStorage && (!isCurrent() || !this._loadOk)) throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
    this._layout = applyDevicePlacement(this._layout, deviceId, placement);
    if(related?.length || commandGuard) {
      const {persistContactPlacements}=await import('./device-contact-write');
      if(!isCurrent())throw new Error('contact write context changed');
      return persistContactPlacements(this,{deviceId,spaceId:placement?.s??this._space,placement,related},commandGuard);
    }
    if (this._serverStorage) {
      const settled = this._layoutIO.begin();
      const ownsPending = this._layoutIO.guard(true);
      let pending: DeviceLayout[string] | null = null;
      let registered = false;
      try {
        let response: unknown;
        if (placement === null) {
          pending = null;
          this._sentPos.set(deviceId, pending);
          registered = true;
          response = await this.planHost.request({
            type: 'houseplan/layout/delete', device_id: deviceId,
          });
        } else {
          // #397: keep locally exactly what goes on the wire, or the card's
          // own echo reads as a remote edit and wipes the undo stack.
          const pos = canonicalizePosition(this._layout[deviceId]);
          if (contentFingerprint(pos) !== contentFingerprint(this._layout[deviceId])) {
            this._layout = { ...this._layout, [deviceId]: pos };
          }
          pending = pos;
          this._sentPos.set(deviceId, pending);
          registered = true;
          const writeHass = this.planHost;
          response = await sendHouseplanWrite(writeHass, {
            type: 'houseplan/layout/update', device_id: deviceId, pos,
            ...(this._haCoordinateApi === 1 ? { coordinate_api: 1 } : {}),
          }, { isCurrent });
        }
        if (!isCurrent()) throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
        this._adoption.acceptLayoutPosition(deviceId, pending, (response as { rev?: unknown } | null)?.rev);
        this._adoption.refreshLayoutFingerprint();
        this._cacheSnapshot();
      } finally {
        if (ownsPending() && registered && this._sentPos.get(deviceId) === pending) this._sentPos.delete(deviceId);
        settled();
      }
      return;
    }
    this._persistLocalLayout();
  }

  private _devicePositionStateValid(state: DevicePositionState): boolean {
    const device = this._devices.find((candidate) => candidate.id === state.deviceId);
    return !!device
      && device.space === state.spaceId
      && device.bindingStatus?.kind !== 'ha_disabled'
      && !!this._spaceModelById(state.spaceId);
  }

  private async _runDevicePositionHistory(direction: 'undo' | 'redo'): Promise<void> {
    const properties = this._editorRuntime?.properties;
    if (properties && !properties.beforeIntent(() => { void this._runDevicePositionHistory(direction); })) return;
    return properties ? properties.command(() => this._applyDevicePositionHistory(direction)) : this._applyDevicePositionHistory(direction);
  }

  private async _applyDevicePositionHistory(direction: 'undo' | 'redo'): Promise<void> {
    const showToast = this._captureToast();
    if (this._cancelDeviceDrag() || this._devicePositionBusy) return;
    const isCurrent = this._layoutIO.guard();
    const ownsPending = this._layoutIO.guard(true);
    const next = direction === 'undo' ? this._devicePositionHistory.peekUndo() : this._devicePositionHistory.peekRedo();
    if (next && 'kind' in next.before && next.before.kind === 'structure')
      return this._editorRuntime?.deviceStructure.restore(direction, next);
    const position = next ? this._devicePositionHistory.positionOf(next) : null;
    const command = direction === 'undo'
      ? this._devicePositionHistory.undo()
      : this._devicePositionHistory.redo();
    if (!command) return;
    const target = direction === 'undo' ? command.before : command.after;
    if ('kind' in target) {
      if (target.kind === 'visual' && 'kind' in command.before && 'kind' in command.after
        && command.before.kind === 'visual' && command.after.kind === 'visual')
        return this._editorRuntime?.properties.restoreVisual(direction, command, position);
      if (target.kind === 'light-form') return this._lightModels?.history(direction, command as never);
      return ledHistory(this as never, direction, command); // #780
    }
    if (!this._devicePositionStateValid(target) || target.related?.some(s=>!this._devicePositionStateValid(s))) {
      this._devicePositionHistory.clear();
      showToast(this._t('history.device_stale'), 'history.device_stale');
      this.requestUpdate();
      return;
    }

    const from = direction === 'undo' ? command.after : command.before;
    if ('kind' in from || !devicePositionHistoryMatches(this._layout, from)) {
      this._devicePositionHistory.removeWhere(item => item === command);
      showToast(this._t('history.device_stale'), 'history.device_stale');
      this.requestUpdate();
      return;
    }

    const rollback = devicePlacement(this._layout, target.deviceId);
    const relatedRollback=target.related?.map(s=>({...s,placement:devicePlacement(this._layout,s.deviceId)}));
    if (target.spaceId !== this._space) {
      this._commitSpace(target.spaceId);
      this._restoreZoom();
    }
    this._devicePositionBusy = true;
    this._previewDevicePlacement(target.deviceId, target.placement);
    for(const s of target.related??[])this._previewDevicePlacement(s.deviceId,s.placement);
    try {
      await this._persistDevicePlacement(target.deviceId, target.placement,target.related);
      if (!isCurrent()) return;
      showToast(this._t(direction === 'undo' ? 'history.undone' : 'history.redone', {
        name: command.name,
      }), direction === 'undo' ? 'history.undone' : 'history.redone');
    } catch (error: unknown) {
      if (!isCurrent()) return;
      this._previewDevicePlacement(target.deviceId, rollback);
      for(const s of relatedRollback??[])this._previewDevicePlacement(s.deviceId,s.placement);
      if (direction === 'undo') this._devicePositionHistory.redo();
      else this._devicePositionHistory.undo();
      showToast(this._t('toast.pos_save_failed', { err: this._errText(error) }), 'toast.pos_save_failed');
    } finally {
      if (ownsPending()) { this._devicePositionBusy = false; this.requestUpdate(); }
    }
  }

  private _undoDevicePosition(): void {
    void this._runDevicePositionHistory('undo');
  }

  private _redoDevicePosition(): void {
    void this._runDevicePositionHistory('redo');
  }

  private _savePos(d: DevItem, x: number, y: number): void {
    if (!this._spaceModelById(d.space)) return;
    this._layout = applyDevicePlacement(
      this._layout, d.id, this._devicePlacementForCanvas(d, x, y),
    );
    this._dirtyPos.add(d.id);
    this._persistLayout();
  }

  // ================= live states =================

  /** One semantic projection consumed by the plan, preview and static card. */
  private _devicePresentation(
    d: DevItem, showLqi = effectiveShowLqi(this._settings, this._spaceDisplayForRender().showLqi, this._config?.show_signal),
  ): ResolvedDevicePresentation {
    // #850: the design preview resolves its own draft (marker-dialog.ts); no caller passed it here.
    return this._renderDeviceSnapshot?.presentations.get(presentationSnapshotKey(d.id, showLqi))
      ?? presentDevice(this as never, this._renderPlanHass, d, showLqi, {
        showBattery: showDeviceBatteryOf(this._settings, this._serverCfg?.spaces.find(space => space.id === d.space)?.settings)
          && !this._model.some((space) => ledStripsByMarker(space).has(d.id)),
        batteryLowOnly: deviceBatteryModeOf(this._settings, this._serverCfg?.spaces.find(space => space.id === d.space)?.settings) === 'low',
        lightDevices: this._renderDevices,
        registryHass: this._fullRegistryHass,
      });
  }

  /** One semantic result feeds the plate and every non-critical activity effect. */
  private _deviceVisual(d: DevItem): DeviceVisualState {
    return this._devicePresentation(d).visual;
  }

  /** CSS classes retained behind the old helper name for smoke/debug callers. */
  private _stateClass(d: DevItem, visual = this._deviceVisual(d)): string {
    const presentation = this._devicePresentation(d);
    if (presentation.effectiveHidden) return '';
    const activity = presentation.display === 'icon_ripple'
      && this._config?.live_states !== false && visual.status !== 'alarm'
      ? visual.activity : 'none';
    return presentationClasses({ ...presentation, visual, activity }).join(' ');
  }

  private _liveTemp(d: DevItem): number | null {
    if (!this._config?.show_temperature) return null;
    // Opt-in climate source (marker.use_climate_temp): the AC/thermostat's
    // current_temperature gets the same badge a thermometer has. No valid
    // reading (missing attribute, unavailable) -> no badge at all.
    if (d.marker?.use_climate_temp === true) {
      const t = climateTempFor(this._renderPlanHass, d.entities);
      if (t != null) return t;
    }
    if (d.icon !== 'mdi:thermometer' && d.icon !== 'mdi:air-filter') return null;
    return tempFor(this._renderPlanHass, d.entities);
  }

  /** Every HA entity owned by a dialog binding. */
  private _bindingEntities(binding: string): string[] {
    if (binding === 'virtual' || !binding) return [];
    const status = this._bindingStatus(binding);
    return status.kind === 'active' ? status.enabledEntityIds : status.allEntityIds;
  }

  /** Does the dialog's binding carry a climate entity? Gates the opt-in checkbox. */
  private _bindingHasClimate(binding: string): boolean {
    return this._bindingEntities(binding).some((eid) => eid.startsWith('climate.'));
  }

  /** Static display can deliberately hide this binding's alarm indication. */
  private _bindingHasAlarm(binding: string): boolean {
    return this._bindingEntities(binding).some((eid) => {
      const state = this._planHass?.states?.[eid] || this.hass?.states?.[eid];
      const registry = this._fullRegistryHass.entities[eid] || this.hass?.entities?.[eid];
      return isAlarmCapable(
        eid.split('.')[0],
        state?.attributes?.device_class
          || registry?.device_class
          || registry?.original_device_class,
      );
    });
  }

  // ================= interaction =================

  private _deviceBindingActive(d: DevItem, notify = true): boolean {
    if (d.virtual || d.bindingKind === 'virtual') return true;
    if (!d.bindingKind || !d.bindingRef) return false;
    const status = this._bindingStatus(`${d.bindingKind}:${d.bindingRef}`);
    if (status.kind === 'active') return true;
    if (notify) {
      this._showToast(this._t(status.kind === 'ha_disabled'
        ? 'toast.ha_disabled_action' : 'toast.ha_binding_unverified'), status.kind === 'ha_disabled'
        ? 'toast.ha_disabled_action' : 'toast.ha_binding_unverified');
    }
    return false;
  }

  private _openDeviceMoreInfo(device: DevItem): void {
    const current = this._devices.find(item => item.id === device.id);
    if (!current || current.bindingKind !== device.bindingKind || current.bindingRef !== device.bindingRef) {
      this._showToast(this._t('toast.tap_target_changed'), 'toast.tap_target_changed'); return;
    }
    if (!this._deviceBindingActive(current)) return;
    const target = resolveDeviceMoreInfoTarget(this.hass, this._fullRegistryHass, current);
    if (target.entityId) this._openMoreInfo(target.entityId);
    else if (target.explicit) this._showToast(this._t('toast.more_info_target_unavailable'), 'toast.more_info_target_unavailable');
    else this._infoCard = current;
  }

  private _openMoreInfo(entityId?: string): void {
    if (!entityId) {
      this._showToast(this._t('toast.no_entity'), 'toast.no_entity');
      return;
    }
    if (!this._planEntityAvailable(entityId)) {
      this._showToast(this._t('toast.ha_disabled_action'), 'toast.ha_disabled_action');
      return;
    }
    // The native HA dialog has no reliable close event for this card.  Its
    // stale entity field cannot be a reload guard, so every successful open —
    // including keyboard activation — extends the shared kiosk interaction
    // pause used by the carousel and #462 recovery controller.
    if (this._kiosk) {
      this._kioskCarousel.interact();
    }
    this._nativeMoreInfoEntity = entityId;
    fireEvent(this, 'hass-more-info', { entityId });
  }

  /**
   * A modal opened while a view pointer is still down interrupts the stage's
   * normal pointerup lifecycle. Drop every navigation anchor immediately and
   * release capture defensively, even though the current view path does not
   * normally request it. This is intentionally separate from editor geometry.
   */
  private _interruptViewGesture(pointerId?: number, source?: Element | null): void {
    this._plan3dHost?.stopCameraMotion();
    this._cancelSpatialPinchFrame();
    this._freeDrag=null;this._freePinch=null;
    this._viewHold.cancel();
    this._kioskHold.cancel();
    if (pointerId !== undefined) {
      for (const element of [source, this._stageEl]) {
        try {
          if (element?.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
        } catch {
          /* Pointer ownership may already have moved to the modal. */
        }
      }
    }
    this._pointers.clear();
    this._panStart = null;
    this._panLock = null;
    this._pinchStart = null;
    this._swipeStart = null;
    this._roomPointer = null;
    this._clearPlanTapSequence();
    this._deviceHits.clearPointers();
  }

  /** Close the device card and make stale long-press state non-observable. */
  private _closeInfoCard(): void {
    this._interruptViewGesture();
    this._holdFired = false;
    this._infoCard = null;
  }

  private _abandonViewInput(): void {
    ++this._viewDeviceMenuRequest;
    this._nativeHoverPointer = null;
    this._touchClickGuard.abandon();
    this._touchContacts.clear();
    this._editorTouchNavigation = false;
    this._interruptViewGesture();
    this._holdFired = false;
  }

  private _invalidateDeviceHitGeometry(): void {
    this._deviceHits.invalidate();
  }

  private _resetDeviceHitState(): void {
    this._deviceHits.reset(this.renderRoot);
  }

  /** Exposed only as a runtime diagnostic for the real-browser #564 witness. */
  private _deviceHitOwnerAt(clientX: number, clientY: number): DevItem | null {
    if (!this._markersInteractive) return null;
    return this._deviceHits.at(
      this.renderRoot, this._renderDevices, this._space, clientX, clientY,
    );
  }

  private _deviceForPointerEvent(ev: PointerEvent, fallback: DevItem): DevItem {
    if (this._cameraGestureActive && ev.type === 'pointerdown') this._invalidateDeviceHitGeometry();
    return this._deviceHits.pointer(
      this.renderRoot, this._renderDevices, this._space, ev, fallback,
    );
  }

  private _deviceForClickEvent(ev: Event, fallback: DevItem): DevItem {
    if (this._cameraGestureActive) this._invalidateDeviceHitGeometry();
    return this._deviceHits.click(
      this.renderRoot, this._renderDevices, this._space, ev, fallback,
    );
  }

  private _nativeDeviceTarget(target: EventTarget | null): boolean {
    return this._mode === 'view' && target instanceof Element
      && (target.hasAttribute('data-hp-3d-native') || !!(
        this._plan3dHost?.canvas.hasAttribute('data-hp-plan-3d-ready')
        && target.matches('.led-hit') && target.closest('.iso-scene-surface')
      ));
  }

  private _nativeDeviceForAction(ev: Event, fallback: DevItem): DevItem | undefined {
    if (!(ev instanceof MouseEvent) || ev.type === 'click' && ev.detail === 0
      || !this._nativeDeviceTarget(ev.currentTarget)) return fallback;
    return this._nativeDeviceAt(ev.clientX, ev.clientY, (ev as PointerEvent).pointerType === 'touch');
  }

  private _nativeDeviceAt(x: number, y: number, touch = false): DevItem | undefined {
    const id = this._plan3dHost?.pickRibbon(x, y, { touch }) ?? this._plan3dHost?.pick(x, y);
    return id ? this._renderDevices.find(device => device.id === id && device.space === this._space) : undefined;
  }

  private _showDeviceTip(ev: PointerEvent | WheelEvent, d: DevItem): void {
    // In live 3D the SVG strip proxy remains for keyboard and pointer press;
    // scene hover follows the painted tube instead of the flat SVG path.
    if (ev.currentTarget instanceof Element && ev.currentTarget.matches('.led-hit')
      && this._nativeDeviceTarget(ev.currentTarget)) return;
    if (this._liveRt) this._liveRt.devicePointerTip(ev, d);
    else this._viewRuntimes.withLive(runtime => runtime.devicePointerTip(ev, d));
  }

  private _showDeviceFocusTip(ev: FocusEvent, d: DevItem): void {
    const target = ev.currentTarget as HTMLElement | null;
    if (this._liveRt) this._liveRt.deviceFocusTip(target, d);
    else this._viewRuntimes.withLive(runtime => runtime.deviceFocusTip(target, d));
  }
  private _hideDeviceFocusTip(deviceId: string): void { this._liveRt?.deviceBlur(deviceId); }
  private _clearPointerHover(): void { this._liveRt ? this._liveRt.pointerLeave() : this._clearTransientHover(); }

  private _editorDeviceHits(x: number, y: number) {
    return this._deviceHits.editorAt(this.renderRoot, x, y);
  }

  /** View and Devices context menus keep the same screen-space hit owner. */
  private _ctxDevice(ev: MouseEvent, d: DevItem): void {
    const picked = this._nativeDeviceForAction(ev, d);
    if (!picked) return;
    d = this._nativeDeviceTarget(ev.currentTarget)
      ? picked : this._deviceForPointerEvent(ev as PointerEvent, picked);
    const markers = this._modeEditor?.markers;
    if (markers) { markers.deviceMenu(ev, d); return; }
    if (this._mode !== 'view') return;
    ev.preventDefault();
    ev.stopPropagation();
    if (this._kiosk) { this._openMarkerDialog(d, true); return; }
    this._openViewDeviceMenuAt(d, ev.currentTarget as Element | null, ev.clientX, ev.clientY);
  }

  private _openViewDeviceMenuAt(d: DevItem, target: Element | null, x: number, y: number): void {
    this._interruptViewGesture();
    const request = ++this._viewDeviceMenuRequest, cardConfig = this._config;
    const epoch = this._adoption.adoptionEpoch, cr = this._cfgRev, lr = this._layoutRev;
    const modeRequest = this._editorModeRequest, writer = this._canEdit, authority = this._configWriteGuard();
    const context = { spaceId: this._space, id: d.id }, binding = markerSettingsTargetKey(d);
    const current = () => request === this._viewDeviceMenuRequest && this.isConnected && this._mode === 'view'
      && !this._kiosk && this._canEdit === writer && this._loadOk && !this._connectionWasLost && authority()
      && cardConfig === this._config && modeRequest === this._editorModeRequest
      && epoch === this._adoption.adoptionEpoch && cr === this._cfgRev && lr === this._layoutRev
      ? currentMarkerSettingsDevice(this._displayDevices, this._space, context, binding) : null;
    this._viewRuntimes.openDeviceMenu({ current, target, x, y });
  }

  private _clickDevice(ev: Event, d: DevItem, pickedRibbon = false): void {
    const showToast = this._captureToast();
    // Devices are passive landmarks in Plan/Background. Guard before stopping
    // propagation so a Background tool still owns the same canvas point even
    // if a future CSS change accidentally makes a marker a hit target again.
    if (!this._markersInteractive) return;
    if (this._deviceDragRetirement.blocksClick(ev as PointerEvent)) return;
    const picked = this._nativeDeviceForAction(ev, d);
    if (!picked) return;
    ev.stopPropagation();
    d = pickedRibbon || this._nativeDeviceTarget(ev.currentTarget) ? picked : this._deviceForClickEvent(ev, picked);
    if (this._deviceDrag?.moved || this._suppressClick || this._holdFired) return;
    if (this._mode !== 'view') { this._modeEditor?.markers?.clickDevice(ev as MouseEvent, d); return; }
    // The renderer may deliberately keep an older, complete visual snapshot
    // on screen while a new HA/config frame is being committed (#73). Actions
    // must never inherit that visual staleness: resolve the current DevItem by
    // stable marker id before reading tap_action, controls or the binding.
    const actionDevice = this._displayDevices.find((item) => item.id === d.id && !item.hidden);
    if (!actionDevice || actionDevice.space !== this._space || d.space !== this._space) return;
    const actionAuthority = this.planHost.authorityKey, actionRevision = this.planHost.writeAuthorityRevision;
    const actionSpace = this._space;
    const currentActionDevice = (): DevItem | null => {
      if (this.planHost.authorityKey !== actionAuthority || this.planHost.writeAuthorityRevision !== actionRevision) return null;
      const current = currentMarkerActionDevice(this._displayDevices, this._space,
        { spaceId: actionSpace, id: actionDevice.id });
      if (current && !current.hidden) return current;
      this._tapConfirm = null; this._closeInfoCard();
      showToast(this._t('toast.tap_target_changed'), 'toast.tap_target_changed');
      return null;
    };
    const action = projectedTapAction(
      actionDevice.tapAction, toggleDefaultDomain(actionDevice),
    );
    // An explicit no-op still owns the click: propagation was stopped and the
    // current marker was resolved, but no capability, feedback or UI path runs.
    if (action === 'none') return;
    if (action === 'settings') { this._openMarkerDialog(actionDevice, true); return; }
    // the accidental-tap guard (owner's spec 2026-07-29): any state-changing
    // action — toggle or run — may ask first. The dialog is ours, not the
    // native browser prompts, so it works and looks right on a wall tablet.
    const guarded = (text: string, exec: () => void): void => {
      if (actionDevice.marker?.tap_confirm) this._tapConfirm = { kind: 'run', text, exec };
      else exec();
    };
    if (action === 'toggle') {
      const initial = this._toggleIntent(actionDevice);
      if (!initial) return;
      if (!toggleOperation(initial)) {
        if (initial.noneReason === 'choose-channel') {
          this._showToast(this._t('marker.toggle_none_choose_channel'), 'marker.toggle_none_choose_channel');
          return;
        }
        this._showUnavailableToggleTargets(initial);
        return; // other configured no-target outcomes remain intentional quiet no-ops
      }
      const execute = (intent: ResolvedToggleIntent): void => {
        if (!this.planHost.capabilities.deviceServices) return;
        const operation = toggleOperation(intent);
        if (!operation) return;
        if (operation.kind === 'virtual-light') {
          this._startDevicePressFeedback(actionDevice.id);
          this.planHost.request({
            type: 'houseplan/virtual_light/toggle',
            marker_id: operation.markerId,
          }).then((result: any) => {
            this._requestMarkerHaptic();
            const next = applyVirtualLightEvent(this._virtualLights, result);
            if (next === this._virtualLights) return;
            this._virtualLights = next;
            this._capturedSnapshotVirtual = '';
            this._cacheSnapshot();
            this.requestUpdate();
          }).catch((e: any) => showToast(this._t(
            'toast.virtual_light_toggle_failed', { err: this._errText(e) },
          ), 'toast.virtual_light_toggle_failed'));
          return;
        }
        const { command } = operation;
        this._startDevicePressFeedback(actionDevice.id);
        this.planHost.deviceServices?.call(command.domain, command.service, command.data)
          .then(() => this._requestMarkerHaptic())
          .catch((e: unknown) => showToast(this._t('toast.error', { err: this._errText(e) }), 'toast.error'));
      };
      const name = toggleIntentName(initial) || actionDevice.name;
      if (actionDevice.marker?.tap_confirm) {
        const lines = this._toggleConfirmationLines(initial);
        if (!lines.length) return;
        this._tapConfirm = {
          kind: 'toggle',
          text: this._t('confirm.tap_toggle', { name }),
          lines,
          initialIntent: initial,
          deviceId: actionDevice.id,
          exec: () => {
            const currentDevice = currentActionDevice();
            if (!currentDevice) return;
            const current = currentDevice ? this._toggleIntent(currentDevice) : null;
            if (current && !toggleOperation(current)
                && this._showUnavailableToggleTargets(current)) return;
            if (!current || !sameToggleOperationTargets(initial, current)) {
              showToast(this._t('toast.tap_target_changed'), 'toast.tap_target_changed');
              return;
            }
            execute(current); // current state decides the current direction
          },
        };
      } else execute(initial);
      return;
    }
    // The House Plan device card is a local informational surface built from
    // the DevItem that is already on screen. It does not call an HA service
    // and must not disappear behind a second, momentary registry-status check
    // (notably on compound cover/curtain devices). HA-backed actions below
    // keep the active-binding gate. Closing the stage gesture first also
    // prevents a pending pan/long-press lifecycle from swallowing the modal.
    if (action === 'info') {
      this._interruptViewGesture();
      this._infoCard = actionDevice;
      return;
    }
    if (!this._deviceBindingActive(actionDevice)) return;
    if (action === 'run') {
      if (!this.planHost.capabilities.deviceServices) return;
      const target = actionDevice.marker?.tap_target || '';
      const svc = runServiceFor(target);
      const st = this.hass.states[target];
      if (!svc || !st) {
        showToast(this._t('toast.run_target_missing'), 'toast.run_target_missing');
        return;
      }
      const name = st.attributes?.friendly_name || target;
      guarded(this._t('confirm.tap_run', { name }), () => {
        if (!this.planHost.capabilities.deviceServices) return;
        const current = currentActionDevice();
        if (!current) return;
        if (current.marker?.tap_target !== target) {
          this._tapConfirm = null; this._closeInfoCard();
          showToast(this._t('toast.tap_target_changed'), 'toast.tap_target_changed'); return;
        }
        if (!this._deviceBindingActive(current) || !this._planEntityAvailable(target)) return;
        this._startDevicePressFeedback(actionDevice.id);
        this.planHost.deviceServices
          ?.call(svc.domain, svc.service, { entity_id: target })
          .then(() => {
            this._requestMarkerHaptic();
            this._stampActivity(
              actionDevice.id, 'event', this._activitySourceKey(actionDevice),
            );
            this.requestUpdate();
            showToast(this._t('toast.run_started', { name }), 'toast.run_started');
          })
          .catch((e: unknown) => showToast(this._t('toast.error', { err: this._errText(e) }), 'toast.error'));
      });
      return;
    }
    if (action === 'more-info') {
      this._openDeviceMoreInfo(actionDevice);
      return;
    }
    this._infoCard = actionDevice;
  }

  private _requestMarkerHaptic(): void {
    this.dispatchEvent(new CustomEvent('haptic', { detail: 'light', bubbles: true, composed: true }));
  }

  /** Explain a safe controls no-op through the card's standard local toast. */
  private _showUnavailableToggleTargets(intent: ResolvedToggleIntent): boolean {
    const names = unavailableToggleTargetNames(intent);
    if (!names.length) return false;
    this._showToast(names.length === 1
      ? this._t('toast.toggle_target_unavailable', { name: names[0] })
      : this._t('toast.toggle_targets_unavailable', { names: names.join(', ') }), (names.length === 1) ? ('toast.toggle_target_unavailable') : ('toast.toggle_targets_unavailable'));
    return true;
  }

  /** A cancelled/replaced DOM confirmation never accepts a newer intent. */
  private _acceptTapConfirm(confirmation: { exec(): void } | null): void {
    acceptTapConfirmation(confirmation, this._tapConfirm, () => { this._tapConfirm = null; });
  }

  private _keyDevice(ev: KeyboardEvent, d: DevItem): void {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    if (!this._markersInteractive) return;
    ev.preventDefault();
    this._clickDevice(ev, d);
  }

  /** One retargetable visual acknowledgement owned by actual action dispatch. */
  private _startDevicePressFeedback(markerId: string): void {
    const marker = [...this.renderRoot.querySelectorAll<HTMLElement>('.dev[data-id]')]
      .find((candidate) => candidate.dataset.id === markerId);
    const body = marker?.querySelector<HTMLElement>('.device-shell');
    if (!body || typeof body.animate !== 'function') return;
    const paintedScale = Number.parseFloat(
      this.ownerDocument.defaultView?.getComputedStyle(body).scale || '',
    );
    const restartScale = Number.isFinite(paintedScale)
      ? Math.max(0.95, Math.min(1, paintedScale))
      : 1;
    this._devicePressAnimations.get(markerId)?.cancel();
    const frames: Keyframe[] = this._reducedMotion
      ? [
          { outlineColor: 'transparent', outlineStyle: 'solid', outlineWidth: '0px' },
          {
            outlineColor: 'var(--hp-accent, #3ea6ff)', outlineStyle: 'solid',
            outlineWidth: '2px', outlineOffset: '2px', offset: 0.5,
          },
          { outlineColor: 'transparent', outlineStyle: 'solid', outlineWidth: '0px' },
        ]
      : [
          { scale: String(restartScale) },
          { scale: '0.95', offset: 0.5 },
          { scale: '1' },
        ];
    const animation = body.animate(frames, {
      duration: 200,
      easing: 'cubic-bezier(.22,.61,.36,1)',
    });
    this._devicePressAnimations.set(markerId, animation);
    const clear = (): void => {
      if (this._devicePressAnimations.get(markerId) === animation) {
        this._devicePressAnimations.delete(markerId);
      }
    };
    animation.addEventListener('finish', clear, { once: true });
    animation.addEventListener('cancel', clear, { once: true });
  }

  private _cancelDevicePressFeedback(): void {
    for (const animation of this._devicePressAnimations.values()) animation.cancel();
    this._devicePressAnimations.clear();
  }

  private _pruneDevicePressFeedback(): void {
    if (!this._devicePressAnimations.size) return;
    const visible = new Set(
      [...this.renderRoot.querySelectorAll<HTMLElement>('.dev[data-id]')]
        .map((marker) => marker.dataset.id || ''),
    );
    for (const [markerId, animation] of this._devicePressAnimations) {
      if (visible.has(markerId)) continue;
      animation.cancel();
      this._devicePressAnimations.delete(markerId);
    }
  }

  /** Translate a key in the card's current language. */
  private _t(key: I18nKey, vars?: Record<string, string | number>): string {
    return t(langOf(this._presentation, this._config?.language), key, vars);
  }

  /** Per-card copy keeps presentation-only pickers independent across languages. */
  private get _colorPickerLabels(): ColorPickerLabels {
    return {
      title: this._t('color_picker.title'),
      hue: this._t('color_picker.hue'),
      saturation: this._t('color_picker.saturation'),
      value: this._t('color_picker.value'),
      hex: this._t('color_picker.hex'),
      invalidHex: this._t('color_picker.invalid_hex'), confirm: this._t('color_picker.confirm'),
    };
  }

  private get _stageEl(): HTMLElement | null {
    return this.renderRoot.querySelector('.stage') as HTMLElement | null;
  }

  /**
   * Everything of the current space that counts as CONTENT, one item per
   * object (docs/CANVAS.md §4): rooms and the backdrop image come from the
   * model, openings/decor/devices are added here because the model does not
   * carry them. Devices use their RESOLVED position, so a marker parked in
   * the far corner of the yard frames with the rest.
   *
   * HIDDEN devices are NOT content (DEV-2C947-01): the frame is presentation,
   * and a device the plan does not draw must not decide what the plan opens
   * on — hiding a marker that once wandered into the yard used to leave the
   * house a dot in the corner of an empty frame. They keep counting for room
   * LQI/climate and they keep their auto-grid cell (docs/FILTERING.md); only
   * the frame stops seeing them, including the ghosts of the device editor,
   * whose reach is the pan slack's job, not the opening view's.
   */
  private _contentItems(m: SpaceModel): ContentItem[] {
    const extra: ContentItem[] = [];
    for (const d of this._displayDevices) {
      if (d.space !== m.id || d.hidden) continue;
      const p = this._pos(d);
      extra.push({ minX: p.x, minY: p.y, maxX: p.x, maxY: p.y });
    }
    if (m.id === this._space) {
      const zeroWalls = this._zeroWalls();
      // These visible axes have no masonry bodies to contribute to the fit.
      for (const [x1, y1, x2, y2] of zeroWalls.lines) {
        const item = itemOf([[x1, y1], [x2, y2]]);
        if (item) extra.push(item);
      }
      const index = this._openingWallIndexFor(m, zeroWalls.contour).value;
      for (const o of this._openingsR) {
        if (!o.orphanReason && o.type !== 'passage') {
          const face = this._openingFace(o, index, o.type === 'gate' ? !o.flip_v : !!o.flip_v);
          const bounds = openingVisibleBounds({ type:o.type, length:o.rlen, angle:o.angle,
            amount:0, flipH:!!o.flip_h, flipV:!!o.flip_v, base:'', tone:'', face,
            swingDepth: openingSwingDepth(o, index),
            visual:resolveOpeningVisual(o, () => null, 0) }, [o.rx,o.ry]);
          if (bounds) { extra.push(bounds); continue; }
        }
        const rad = (Number(o.angle) * Math.PI) / 180;
        const dx = (Math.cos(rad) * o.rlen) / 2, dy = (Math.sin(rad) * o.rlen) / 2;
        const it = itemOf([[o.rx - dx, o.ry - dy], [o.rx + dx, o.ry + dy]]);
        if (it) extra.push(it);
      }
      const H = this._decorH;
      for (const x of this._decorList) {
        // Missing image assets are intentionally invisible in View. Their
        // geometry still participates while Background is open, where the
        // bounded repair placeholder is actually painted and selectable.
        if (x.kind === 'image' && !this._decorAssets.has(x.asset_id)
            && this._mode !== 'decor') continue;
        const pts = x.kind === 'line'
          ? [[x.x1 * NORM_W, x.y1 * H], [x.x2 * NORM_W, x.y2 * H]]
          : x.kind === 'text'
            ? [[x.x * NORM_W, x.y * H]]
            : boxCorners({ x: x.x * NORM_W, y: x.y * H, w: x.w * NORM_W,
                h: x.h * H, angle: x.angle });
        const it = itemOf(pts);
        if (it) extra.push(it);
      }
      // Independent physical geometry participates in content bounds even
      // outside room paper. Each body is one bounded object, never a vote made
      // only by its centre point.
      for (const body of this._physicalBodiesR(m)) {
        const it = itemOf(body);
        if (it) extra.push(it);
      }
    }
    return contentItems(m, extra);
  }

  /**
   * The content frame of the current space, memoised (docs/CANVAS.md §4).
   *
   * In VIEW mode it follows the config: adding a device out in the yard
   * widens what "fit" means. Inside an EDITOR it only ever GROWS — the frame
   * bounds pan and the meaning of zoom 1, and a frame that shrank the moment
   * you deleted a room would move the ground under a drag. It never bounds
   * where you may DRAW: §5 pan slack plus 3x zoom-out is far more room than
   * the old square ever gave (that is what HP-1490-03 needed).
   */
  private _frame:
    | { id: string; model: SpaceModel; layout: unknown; devs: unknown; far: boolean;
        grow: boolean; rect: Rect; all: Rect; outliers: number; hasContent: boolean }
    | null = null;
  /** The outlier hint's «Показать» is on: the frame takes in the far strays
   *  too, so zoom, pan and the fit button all agree about what "everything"
   *  is. Reset when the space changes (docs/CANVAS.md §4.1). */
  private _showFar = false;

  private _contentFrameMemo: { model: SpaceModel; layout: unknown; devs: unknown; missingDecor: boolean;
    value: ReturnType<typeof contentFrame> } | null = null;
  private _frameOf(): { rect: Rect; all: Rect; outliers: number; hasContent: boolean } {
    if (this._presentedPreviewFit) return this._presentedPreviewFit.frame;
    if (!this._ensureFloorPreparation()) {
      const fallback = { x: 0, y: 0, w: NORM_W, h: NORM_W };
      return this._floorPreparation?.fit?.frame || { rect: fallback, all: fallback, outliers: 0, hasContent: false };
    }
    const m = this._spaceModel();
    if (!m) {
      this._frame = null;
      const fallback = { x: 0, y: 0, w: NORM_W, h: NORM_W };
      return { rect: fallback, all: fallback, outliers: 0, hasContent: false };
    }
    // Memo by IDENTITY, not by an epoch counter: `_model`, `_layout` and
    // `_devices` are all replaced (never mutated in place) whenever their
    // content changes, so this catches a marker drag and a server push alike —
    // an epoch would have to be bumped at every one of those call sites.
    const f = this._frame;
    const snapshot = this._renderDeviceSnapshot;
    const layout = snapshot ? this._snapshotLayouts.get(snapshot) ?? this._renderLayout : this._renderLayout;
    // `grow` is part of the KEY, not just of the computation (DEV-2C947-02):
    // the union an editor accumulated is an editor's frame, and leaving for
    // View has to recompute rather than inherit it — otherwise a room moved
    // far away in the Plan editor kept View framing the empty ground it left
    // behind, until some unrelated model change happened to invalidate memo.
    const grow = this._mode !== 'view';
    // A LIVE BACKDROP GESTURE FREEZES THE FRAME (docs/DECOR-EDITOR.md §3.2). The
    // picture is a content item, so dragging it grows the frame — which
    // rescales the view, which changes how many plan units a screen pixel is
    // worth, mid-gesture: the picture then runs away from the finger and no
    // drag lands where it was aimed. The frame catches up on release.
    if (f && f.id === m.id && this._editorRuntime?.backdropGesture.active) return f;
    if (f && f.id === m.id && f.model === m && f.layout === layout
        && f.devs === this._displayDevices && f.far === this._showFar && f.grow === grow) return f;
    const missingDecor = this._mode === 'decor' && this._decorList.some(item => item.kind === 'image' && !this._decorAssets.has(item.asset_id));
    let source = this._contentFrameMemo;
    if (!f || !source || source.model !== m || source.layout !== layout || source.devs !== this._displayDevices
        || source.missingDecor !== missingDecor) {
      source = this._contentFrameMemo = { model: m, layout, devs: this._displayDevices, missingDecor,
        value: contentFrame(this._contentItems(m)) };
    }
    const cf = source.value;
    let all = cf.all || spaceFrame(m);
    let rect = this._showFar ? all : (cf.core || spaceFrame(m));
    if (f && f.id === m.id && grow && f.grow) {
      // Inside an editor the frame only GROWS: it bounds pan and defines what
      // zoom 1 means, and a frame that shrank the instant a room was deleted
      // would move the ground under the pointer mid-gesture. Only ever unions
      // with a frame the SAME editor session produced (f.grow).
      rect = unionRect(f.rect, rect);
      all = unionRect(f.all, all);
    }
    this._frame = {
      id: m.id, model: m, layout, devs: this._displayDevices,
      far: this._showFar, grow, rect, all, outliers: cf.outliers, hasContent: cf.all !== null,
    };
    if (f?.id === m.id && this._view && this._lastValidStageSize && !this._modeTransitionBusy && !this._viewPlane
        && (this._mode !== 'view' || !this._isoEnabled)
        && (f.rect.x !== rect.x || f.rect.y !== rect.y || f.rect.w !== rect.w || f.rect.h !== rect.h)) {
      const [width, height] = this._lastValidStageSize;
      const old = f.rect, previousBase = [old.x, old.y, old.w, old.h];
      const previous = presentationViewport(this._view, previousBase, turnRect(old, this._rotation),
        this._rotation, this._zoom, [width, height], null);
      const camera = physicalPlanCamera({ centerX: this._view.x + this._view.w / 2,
        centerY: this._view.y + this._view.h / 2, pixelsPerUnit: width / previous.w },
      [rect.x, rect.y, rect.w, rect.h], turnRect(rect, this._rotation), this._rotation, width, height);
      this._view = camera.viewBox; this._zoom = camera.zoom;
      // This Flat geometry owner has already rebased its camera. Publish the
      // matching basis so render adoption cannot reapply the same change.
      this._viewFrame = {base:[rect.x,rect.y,rect.w,rect.h],display:turnRect(rect,this._rotation),
        rotation:this._rotation,plane:null,size:[width,height]};
      this._viewFrameSpace = m.id;
      if (this._loadOk && !this._cardViewport.addressed) this._saveZoom();
    }
    return this._frame;
  }

  /** Presentation-only structural source; its expensive build runs on LRU miss. */
  private _isoSource(): IsoStructuralSource | null {
    const runtime = this._isoSceneRuntime;
    if (!runtime) return null;
    const space = this._spaceModel();
    if (!space) return null;
    const walls = this._spaceWalls;
    const openCuts = this._openCuts();
    const openings = this._openingsR;
    return runtime.createIsoStructuralSource({
      rawSpace:this._curSpaceCfg,
      space, walls, openCuts, openings,
      partitionCuts: () => this._partitionOpeningCuts(space),
      roomOpenings: () => this._roomWallOpeningInputs(openings, space),
      gridPitch: this._gridPitch,
      wallKeyPitch: this._wallKeyPitch, coordinateScale: NORM_W,
      onBuild: () => { this._isoStructuralBuildCount += 1; },
    });
  }

  private _isoSceneKey(): string | null {
    if (!this._isoEnabled || this._mode !== 'view') return null;
    try { return this._isoSource()?.key ?? null; } catch { return this._isoInvalidKey(); }
  }

  /** A malformed source is stable only for the current structural config revision. */
  private _isoInvalidKey(): string { return `${this._space}|invalid|${this._cfgEpoch}`; }

  private _clearIsoInvalidFallback(active?: string): void {
    const prefix = `${this._space}|invalid|`;
    for (const key of this._isoFallback)
      if (key.startsWith(prefix) && key !== active) this._isoFallback.delete(key);
  }

  private _decorFitPoints(frame: Rect): Plan3dFitPoint[] {
    const points: Plan3dFitPoint[] = [];
    const scale = RENDER_UNITS_PER_CM, lamps = this._lampView();
    for (const source of this._decorList) {
      if (lightModelHidden(source)) continue;
      const item = source.kind === 'furniture' ? this._placed3dFurniture(source, lamps) : source;
      let top: number, box: DecorBox;
      if (item.kind === 'model3d') {
        box = item;
        top = (item.elevation_cm + item.height_cm) * scale;
      } else if (item.kind === 'furniture' && (item.height_cm != null || item.elevation_cm != null)) {
        const cabinet = item.tv_cabinet_id ? tvCabinet(this._decorList, item) : undefined;
        const shape = cabinet ? tvOnCabinet(item, cabinet) : item;
        const { height, elevation } = this._furnitureCatalog.renderedVerticalSize(shape);
        const lift = cabinet && shape.elevation_cm == null
          ? tvCabinetSurfaceCm() * FURNITURE_HEIGHT_SCALE * 5 * CANONICAL_VIEW_BASIS.canonicalToScene : 0;
        box = shape;
        top = (height + elevation) * scale + lift;
      } else continue;
      if (!(top > 0 && Number.isFinite(top))) continue;
      const corners = boxCorners({ ...box, x: box.x * NORM_W, y: box.y * this._decorH, w: box.w * NORM_W, h: box.h * this._decorH });
      if (corners.every(([x]) => x < frame.x) || corners.every(([x]) => x > frame.x + frame.w)
          || corners.every(([, y]) => y < frame.y) || corners.every(([, y]) => y > frame.y + frame.h)) continue;
      for (const [x, y] of corners) points.push([x, y, top]);
    }
    return points;
  }

  private _isoScene(source: IsoStructuralSource | null = this._isoSource()): IsoRenderScene | null {
    const runtime = this._isoSceneRuntime;
    if (!runtime || !source) return null;
    const content = this._frameOf();
    let liveFrame = content.rect;
    const disp = this._spaceDisplayForRender();
    const space = this._spaceModel();
    if (space && disp.showNames) {
      for (const room of space.rooms) if (room.name) {
        const point = this._labelPos(room, space.id);
        liveFrame = unionRect(liveFrame, { x: point.x, y: point.y, w: 0, h: 0 }); }
    }
    const cfgSize = this._config?.icon_size ?? 2.5, iconPct = cfgSize > 8 ? 2.5 : cfgSize;
    return runtime.resolveIsoFitScene({
      source, cache: this._isoGeometryCache, liveFrame, contentFrame: content.all,
      fitPoints: disp.hideDecor ? [] : this._decorFitPoints(content.rect),
      rotation: this._rotationForProjection('iso'),
      overlays: space && disp.showBorders ? (scene) => this._isoOverlayScene(
        space, this._renderDevices.filter((device) => device.space === space.id && !device.hidden),
        disp, runtime.resolveIsoDecorationLayers(disp), scene, iconPct, effectiveDeviceBaseSize(iconPct),
        effectiveShowLqi(this._settings, disp.showLqi, this._config?.show_signal)) : undefined,
    });
  }
  private _latchIsoFallback(key: string, _ignored: unknown): void {
    this._spatial.abandonRecovery();
    if (this._isoFallback.has(key)) return;
    this._isoFallback.add(key);
    if (this._space) this._spatial.failure = { key, space: this._space };
    const fingerprint = key.includes('|invalid|') ? 'invalid' : key.split('|').pop() || 'invalid';
    console.warn('HOUSEPLAN ISO FALLBACK: #89/#160', safeRuntimeDiagnostic('structural', fingerprint, true));
  }
  private _effectiveProjection(): 'flat' | 'iso' {
    if (this._presentedPreviewFit) return this._presentedPreviewFit.projection;
    if (!this._ensureFloorPreparation()) return this._desiredProjection;
    if (this._isoProjectionSnapshot) return this._isoProjectionSnapshot;
    const finish = (value: 'flat' | 'iso') => this._isoProjectionSnapshot = value;
    const fallback = () => { if (this._renderProjection === 'iso') { this._cancelCameraTransition(false); this._view = null;  } return finish('flat'); };
    const requested = this._modeProjectionSource ?? this._desiredProjection;
    if (!this._modeProjectionSource && this._renderProjection !== requested && this._hasIndependentViewCamera()) {
      const viewport = this._savedCardViewport(requested);
      if (viewport && viewport.showFar !== this._showFar) {
        this._showFar = viewport.showFar;
        this._frame = null;
      }
    }
    this._renderIsoScene = null;
    if (requested !== 'iso' || !this._model.length || !this._isoSceneRuntime)
      return finish('flat');
    if (this._needsFurnitureVolume) {
      void FURNITURE_VOLUME_RUNTIME.ensure(this._furnitureVolumeObserver);
      if (FURNITURE_VOLUME_RUNTIME.state() === 'fallback') return fallback();
    }
    if (!this._spaceDisplayForRender().showBorders)
      return fallback();
    if (this._spatial.failure?.space === this._space && this._spatial.failure.phase) return fallback();
    let key = this._isoInvalidKey();
    this._clearIsoInvalidFallback(key);
    if (this._isoFallback.has(key)) return fallback();
    try {
      const source = this._isoSource();
      if (!source) return finish('flat');
      key = source.key;
      if (this._isoFallback.has(key)) return fallback();
      const scene = this._isoScene(source);
      if (!scene) return finish('flat');
      if (this._isoFallback.has(scene.key)) return fallback();
      this._renderIsoScene = scene;
      return finish('iso');
    } catch (error) {
      this._latchIsoFallback(key, error);
      return fallback();
    }
  }

  /** #713: the 2.5D floor is the Flat plane; the live viewport still asks. */
  private _floorView(view: { x: number; y: number; w: number; h: number }): { x: number; y: number; w: number; h: number } {
    return view;
  }
  /** Stage 4 keeps one immutable floor point and one runtime visual point per
   * raised item. This snapshot is presentation-only and never enters config. */
  private _isoOverlayScene(
    space: SpaceModel,
    devs: readonly DevItem[],
    disp: SpaceDisplay,
    layers: IsoDecorationLayers | null,
    structural: IsoRenderScene | null,
    iconPct: number,
    deviceBasePct: number,
    showLqi: import('./signal-visibility').SignalVisibility,
  ): IsoOverlayRenderScene | null {
    const runtime = this._isoSceneRuntime;
    if (!runtime || !layers?.structural || !structural) return null;
    return runtime.buildIsoOverlayRenderScene({
      rawSpace:this._curSpaceCfg,
      space, devices: devs, openings: this._openingsR, display: disp,
      structure: structural.geometry, camera: structural.camera,
      openingBases: structural.openings,
      floorAlignedMarkers: ISO_LAB_FLOOR_MARKERS,
      contactMasonry: ISO_LAB_FLOOR_MARKERS ? this._wallUnionGeometry()?.components.flatMap(c=>c.geom) : undefined,
      iconPct, deviceBasePct, showLqi,
      kioskIconScale: this._mode === 'view' ? this._effectiveKioskScale.icon : 1,
      kioskFontScale: this._mode === 'view' ? this._effectiveKioskScale.font : 1,
      positionOf: (device) => this._pos(device),
      effectiveDiameterOf: (device) => this._deviceContacts?.diameter(device.id, this._pos(device, false)),
      presentationOf: (device, withLqi) => this._devicePresentation(device, withLqi),
      labelPositionOf: (room, spaceId) => this._labelPos(room, spaceId),
      labelScaleOf: (room) => this._labelScale(room),
      openingEntityAvailable: (entityId) => this._renderOpeningEntityAvailable(entityId),
      openingWallIndex: () => this._openingWallIndexFor(space, this._openCuts()).value,
    });
  }
  private _baseVb(
    projection: 'flat' | 'iso' = this._effectiveProjection(),
    scene: IsoRenderScene | null = this._renderIsoScene,
  ): number[] {
    if (this._presentedPreviewFit) return this._presentedPreviewFit.base;
    if (!this._ensureFloorPreparation()) return this._floorPreparation?.fit?.base || [0, 0, NORM_W, NORM_W];
    if (projection === 'iso' && scene) {
      const frame = scene.canonicalFrame ?? scene.frame;
      return [frame.x, frame.y, frame.w, frame.h];
    }
    const r = this._frameOf().rect;
    return [r.x, r.y, r.w, r.h];
  }

  /** How many objects the opening view deliberately leaves out (§4.1). */
  private get _outliers(): number {
    return this._showFar ? 0 : this._frameOf().outliers;
  }

  /** The outlier hint's action: take the far objects into the frame, then fit. */
  private _fitFar(): void {
    this._clearRoomFocus();
    this._showFar = true;
    this._frame = null;
    // The camera command may be a no-op at the fitted target. The hint still
    // changed state and must disappear without waiting for another render.
    this.requestUpdate();
    this._resetZoom();
  }

  private _clearPlanTapSequence(): void {
    this._planTaps.clear();
  }

  private _clearRoomFocus(pointer = false): void {
    this._clearPlanTapSequence();
    this._doubleFitReturn = null;
    this._roomFocus = null;
    if (pointer) this._roomPointer = null;
  }

  /** Exact finite room geometry in the current camera coordinate system. */
  private _roomFitBounds(room: RoomCfg, space: SpaceModel, rotation: PlanRotation = 0,
    projection: 'flat'|'iso' = this._effectiveProjection()) {
    if (!room.id || !roomPoly(room)) return null;
    return roomFitPlanBounds({
      room, space, rawSpace: this._curSpaceCfg, walls: this._spaceWalls, openCuts: this._openCuts(),
      innerFloor: () => this._innerRoomContour(space, room.id!),
      wallNodes: this._wallUnionGeometry()?.multiWallNodes, borders: this._spaceDisplayForRender().showBorders,
      wallKeyPitch: this._wallKeyPitch,
      coordinateScale: NORM_W, projection, rotation,
      camera: rotation === this._rotation ? this._isoFloorCamera : undefined,
    });
  }

  /** Apply or retarget one room command without introducing a second RAF owner. */
  private _fitRoom(roomId: string, animate = true): boolean {
    if (this._mode !== 'view' || this._cameraLocked) return false;
    this._clearRoomFocus();
    const space = this._spaceModel();
    const room = space?.rooms.find((item) => item.id === roomId);
    if (!space || !room) {
      this._clearRoomFocus();
      return false;
    }
    if (this._effectiveProjection() === 'iso' && this._plan3dHost?.freeCamera) {
      // Free room focus fits world coordinates from the current live pose.
      // The fixed preset keeps its existing projected crop and saved zoom.
      const worldBounds=this._roomFitBounds(room,space,0,'flat');
      if(worldBounds) {
        this._cancelCameraTransition(false);
        if(this._plan3dHost.fitRoom(worldBounds,animate,this._spatialFitViewport())) {
          this._roomFocus={spaceId:space.id,roomId};return true;
        }
      }
    }
    const canonicalBounds = this._roomFitBounds(room, space);
    let bounds = this._rotation ? this._roomFitBounds(room, space, this._rotation) : canonicalBounds;
    if (!bounds) {
      this._clearRoomFocus();
      return false;
    }
    this._roomFocus = { spaceId: space.id, roomId };
    const stage = this._stageEl;
    if (!stage || stage.clientWidth <= 0 || stage.clientHeight <= 0) return true;
    const base = this._baseVb();
    const baseFit = fitView(base, stage.clientWidth / stage.clientHeight);
    const displayBase = this._displayBase(base);
    const displayFit = this._rotation ? fitView([displayBase.x, displayBase.y, displayBase.w, displayBase.h], stage.clientWidth / stage.clientHeight) : baseFit;
    const targetOf = (fitBounds: NonNullable<typeof bounds>) => roomFitPlanTarget({
      bounds: fitBounds,
      baseFit: displayFit,
      stageWidth: stage.clientWidth,
      stageHeight: stage.clientHeight,
      minZoom: HouseplanCard.ZOOM_MIN,
      maxZoom: HouseplanCard.ZOOM_MAX,
      canonicalBase: { x: base[0], y: base[1], w: base[2], h: base[3] },
      displayBase, rotation: this._rotation, canonicalFit: baseFit, floorScaleY: this._sceneDepthScale, plane: this._isoFloorCamera,
    });
    let target = targetOf(bounds);
    const runtime = this._isoSceneRuntime, entries = this._renderIsoScene?.overlayFitEntries;
    if (target && this._effectiveProjection() === 'iso' && runtime && entries?.length) {
      const envelope = runtime.resolveIsoOverlayFitEnvelope({
        baseBounds: bounds, entries, ownerId: room.id,
        targetView: (fitBounds) => targetOf(fitBounds)?.viewBox ?? null });
      if (envelope) { bounds = envelope.bounds; target = targetOf(bounds); }
    }
    if (!target) {
      this._clearRoomFocus();
      return false;
    }
    const current = this._cameraState();
    const clamp = roomFitClampFrame(baseFit, current.viewBox, target.viewBox, canonicalBounds || bounds);
    target.viewBox = this._clampView(target.viewBox, clamp);
    if (animate) {
      this._prepareCameraCommand();
      this._startCameraTransition(target, clamp, 'room', CAMERA_FIT_MS);
      return true;
    }
    this._cancelCameraTransition(false);
    if (!sameCameraState(current, target)) {
      this._zoom = target.zoom;
      this._view = { ...target.viewBox };
      this.requestUpdate();
    }
    return true;
  }

  /** Only a successful fit from this gesture supplies a camera to return to. */
  private _toggleDoubleFit(): void {
    if (this._kiosk) return this._fitAll('double-tap');
    const bookmark = this._doubleFitReturn;
    const host = this._navigation3d;
    const pose = host?.freeCameraPose;
    if (host && pose) {
      if (bookmark?.kind === 'spatial' && bookmark.host === host && host.matchesFreeCameraTarget(bookmark.fitted)) {
        this._clearRoomFocus();
        host.restoreFreeCameraPose(bookmark.previous);
        return;
      }
      this._fitAll('double-tap');
      const fitted = host.freeCameraTarget;
      if (fitted && !host.matchesFreeCameraTarget(pose))
        this._doubleFitReturn = { kind: 'spatial', host, previous: pose, fitted };
      return;
    }
    const current = this._cameraState();
    if (bookmark?.kind === 'viewport' && bookmark.fitted && sameCameraState(bookmark.fitted, current)) {
      this._clearRoomFocus();
      this._prepareCameraCommand();
      const bounds = unionRect(fitView(this._baseVb(), this._stageAspect()), bookmark.previous.viewBox);
      this._startCameraTransition(bookmark.previous, bounds, 'double-tap', CAMERA_FIT_MS);
      return;
    }
    if (bookmark?.kind === 'viewport' && !bookmark.fitted && this._screenFitRequest === 'double-tap') return;

    this._fitAll('double-tap');
    const fitted = this._screenFitRequest === 'double-tap' ? null
      : this._cameraTransition.target ?? this._cameraState();
    if (!fitted || !sameCameraState(current, fitted))
      this._doubleFitReturn = { kind: 'viewport', previous: current, fitted };
  }

  /** «Вписать всё» (docs/CANVAS.md §8) — the toolbar button and the "home is
   *  that way" arrow share it. It fits whatever the frame currently means:
   *  the main mass, or everything once the far-objects hint has been used. */
  private _fitAll(reason: 'fit' | 'home' | 'double-tap' = 'fit'): void {
    if (this._cameraLocked) return;
    this._clearRoomFocus();
    this._showFar = true;
    this._frame = null;
    this.requestUpdate();
    this._resetZoom(reason);
  }

  /** Unobtrusive inline hint: some objects stand an order of magnitude away
   *  from the plan and are deliberately outside the opening view. No modal —
   *  a chip with one action (docs/CANVAS.md §4.1). */
  private _renderFarHint(): TemplateResult | typeof nothing {
    if (this._kiosk || this._mode !== 'view' || this._booting || !this._outliers) return nothing;
    return html`<div class="farhint hpf-floating-badge">
      <ha-icon icon="mdi:map-marker-alert-outline"></ha-icon>
      <span>${this._t('canvas.far_objects', { n: this._outliers })}</span>
      <button class="btn ghost" @click=${() => this._fitFar()}>${this._t('canvas.show_far')}</button>
    </div>`;
  }

  private _renderHomeArrow(base = this._baseVb()): TemplateResult | typeof nothing {
    if (this._cameraLocked) return nothing;
    const frame = this._frameOf();
    return renderHomeArrow(base, this._booting ? null : this._view, this._sceneRotation,
      this._t('canvas.home_tip'), () => this._fitAll('home'),
      frame.hasContent && this._frame?.id === this._space, this._sceneDepthScale);
  }

  private _measureGestureStage() {
    if (this._gestureStage) return this._gestureStage;
    const stage = this._stageEl;
    if (!stage) return null;
    const width = stage.clientWidth, height = stage.clientHeight;
    if (width <= 0 || height <= 0) return null;
    return this._gestureStage = { width, height, rect: stage.getBoundingClientRect() };
  }

  /** Aspect ratio of the scene (width/height, px). */
  private _stageAspect(vb = this._baseVb(), size: readonly [number, number] | null = this._renderStageSize): number {
    const gesture = this._gestureStage;
    if (gesture) return gesture.width / gesture.height;
    return hasMeasuredViewSize(size) ? size[0] / size[1] : vb[2] / vb[3];
  }

  /** Saved camera numbers always use the unrotated frame. */
  private _cameraView(vb: number[]): FrameRect {
    return this._view && this._view.w ? this._view : fitView(vb, this._stageAspect(vb));
  }

  private readonly _cardViewport = new CardViewportPreference(() => this.ownerDocument.defaultView?.localStorage);
  private _cardViewportCarouselSpace?: string;
  private readonly _cardRotation = new CardRotationPreference(() => this.ownerDocument.defaultView?.localStorage);
  private readonly _viewRotation = {
    flat: new CardRotationPreference(() => this.ownerDocument.defaultView?.localStorage),
    iso: new CardRotationPreference(() => this.ownerDocument.defaultView?.localStorage),
  };
  private _profileViewport?: { key: string; scope: string; basis: string; enabled: boolean; idle: number; space: string };
  private _configureProfileViewport(address: string[] | null): void {
    const screen = this._externalScreen;
    const space = this._space;
    if (!address || !space || !this._loadOk) {
      this._profileViewport = undefined;
      this._cardViewport.configure(null);
      return;
    }
    const projection = this._desiredProjection;
    const basis = JSON.stringify([screen.zoom, screen.rotation, screen.view, screen.center_summary,
      screen.summary, this._viewOverride, this._requestedPlanRotation]);
    const enabled = !this._cameraLocked && !this._effectiveCycle;
    const idle = (screen.idle ?? 0) * 1000;
    const scope = JSON.stringify([address, space, projection]);
    const key = JSON.stringify([scope, basis, enabled, idle]);
    if (this._profileViewport?.key === key) return;
    // At the existing reference let the summary enter or leave through its
    // normal animation. A new context or an obsolete manual camera must fit.
    const needsFit = this._profileViewport?.scope !== scope || !this._screenAtReference;
    this._profileViewport = { key, scope, basis, enabled, idle, space };
    this._cardViewport.configure(address);
    this._cardViewportCarouselSpace = undefined;
    if (!enabled) for (const floor of this._model) {
      this._cardViewport.clear(floor.id, 'flat');
      this._cardViewport.clear(floor.id, 'iso');
    }
    const saved = enabled ? this._cardViewport.openProfile(space, projection, basis, idle, enabled) : null;
    this._screenReferencePending ||= needsFit;
    this._screenRecoveredCamera = false;
    this._screenRestoreZoom = saved?.zoom ?? null;
    this._screenFitRequest = null;
    if (!this._effectiveCycle) {
      const until = idle ? (saved?.profile?.lastActivity ?? Date.now()) + idle : 0;
      this._kioskCarousel.resume(until);
    }
  }

  private _configureViewRotation(address: string[] | null): void {
    const authored = [this._config?.view, this._config?.plan_rotation, this._config?.rotation];
    for (const projection of ['flat', 'iso'] as const) {
      this._viewRotation[projection].configure(
        this.planHost.authorityKey, address && [...address, projection], authored,
      );
    }
  }

  private _configureCardRotation(): void {
    if (!this._config) return;
    const scope = this.planHost.cacheScope;
    const profile = this._hasScreenProfile ? this._externalScreen.profile : undefined;
    if (profile === undefined) this._profileViewport = undefined;
    // The main panel has one stable placement per installation and user.
    // Its camera must not be shared with a dashboard slot or an external screen.
    if (this.panelHost) {
      const main = scope ? [scope, this._kiosk ? 'main-kiosk' : 'main-panel'] : null;
      this._configureViewRotation(this._kiosk ? null : main);
      if (profile !== undefined) this._configureProfileViewport(scope ? [scope, 'screen', String(profile)] : null);
      else this._cardViewport.configure(main);
      return;
    }
    const slot = scope && this.isConnected ? cardRotationPlacementSlot(this) : null;
    const pathname = this.ownerDocument.location?.pathname;
    const address = scope && pathname && slot ? [scope, pathname, slot] : null;
    this._cardRotation.configure(this.planHost.authorityKey, address,
      [this._config.view, this._config.plan_rotation, this._config.rotation]);
    this._configureViewRotation(this._kiosk ? null : address);
    if (profile !== undefined) this._configureProfileViewport(address && [...address, 'screen', String(profile)]);
    else this._cardViewport.configure(address);
  }

  private _savedCardViewport(projection = this._desiredProjection) {
    if (this._hasScreenProfile && (!this._profileViewport?.enabled || this._profileViewport.space !== this._space)) return null;
    return this._mode === 'view' && this._cardViewportCarouselSpace !== this._space
      ? this._cardViewport.get(this._space, projection) : null;
  }

  private _hasIndependentViewCamera(): boolean {
    return this._mode === 'view' && !this._kiosk && this._cardViewport.addressed
      && !this._editorSessions.opening && !this._editorSessions.session && !this._sessionReturn;
  }

  private _projectionOpeningCamera(projection: PlanProjection, size: readonly [number, number]): CameraState | null {
    if (!this._hasIndependentViewCamera()) return null;
    const saved = this._savedCardViewport(projection);
    if (!saved) return null;
    const fit = fitView(this._baseVb(projection), size[0] / size[1]);
    const zoom = this._boundedZoom(saved.zoom);
    return this._centerSavedViewport({ zoom, viewBox: { ...fit, w: fit.w / zoom, h: fit.h / zoom } }, fit, saved.center);
  }

  private _centerSavedViewport(camera: CameraState, fit: FrameRect, center?: readonly [number, number]): CameraState {
    if (!center) return camera;
    const {w,h} = camera.viewBox;
    return {zoom:camera.zoom, viewBox:this._clampView({ x:center[0] - w / 2, y:center[1] - h / 2, w, h },fit,null)};
  }

  private get _requestedPlanRotation(): PlanRotation {
    const legacyAngle = this._config?.rotation;
    if (this.panelHost) return this._externalScreen.rotation ?? devicePlanRotation.get(this._space, legacyAngle);
    const authored = this._config?.plan_rotation;
    if (this._hasScreenProfile) {
      const rotation = validPlanRotation(authored) ? authored : this._externalScreen.rotation;
      if (rotation !== undefined) return rotation;
    }
    return this._cardRotation.get(this._space)
      ?? (validPlanRotation(authored) ? authored : devicePlanRotation.get(this._space, legacyAngle, this._kiosk));
  }
  private _rotationForProjection(projection: PlanProjection): PlanRotation {
    const alternate = projection === 'flat' ? 'iso' : 'flat';
    // Until the target view has a manual angle, keep the current orientation
    // across projection and editor handoffs as before.
    const remembered = this._kiosk ? undefined
      : this._viewRotation[projection].get(this._space) ?? this._viewRotation[alternate].get(this._space);
    const rotation = remembered ?? this._requestedPlanRotation;
    if (validFlatPlanRotation(rotation)) return rotation;
    return projection === 'iso' && this._spaceDisplayForRender().showBorders ? rotation : flatPlanRotation(rotation);
  }
  private get _rotation(): PlanRotation {
    const preview = this._presentedPreviewFit;
    return preview ? planRotationForProjection(preview.rotation, preview.projection) : this._rotationForProjection(this._renderProjection);
  }
  private get _sceneRotation(): number {
    const camera = this._isoFloorCamera;
    return camera ? isoViewTurn(camera) : this._rotation;
  }
  private _rememberPlanRotation(rotation: PlanRotation): void {
    if (!this._kiosk && this._cardViewport.addressed) {
      this._configureCardRotation();
      this._viewRotation[this._renderProjection].set(this._space, rotation);
      this._isoProjectionSnapshot = null;
      this.requestUpdate();
    } else if (!this.panelHost) {
      this._configureCardRotation();
      this._cardRotation.set(this._space, rotation);
      this._isoProjectionSnapshot = null;
      this.requestUpdate();
    }
    if (this.panelHost) {
      devicePlanRotation.set(this._space, rotation);
      window.dispatchEvent(new Event(PLAN_ROTATION_EVENT));
    }
  }
  private readonly _rotationMotion = new PlanRotationMotion({
    current: () => {
      const owner = this._configWriteContext.claim(), space = this._space, mode = this._mode;
      const iso = !!this._isoFloorCamera;
      return () => this.isConnected && !this._kiosk && space === this._space && mode === this._mode
        && iso === !!this._isoFloorCamera && this._configWriteContext.current(owner, this.planHost);
    },
    stage: () => this.renderRoot.querySelector<HTMLElement>('.stage'),
    changed: direction => {
      this._cancelCameraTransition(false); this._clearRoomFocus(true);
      const iso = !!this._isoFloorCamera, before = this._rotation;
      const next = stepPlanRotation(before, direction, iso ? 'iso' : 'flat');
      this._rememberPlanRotation(next);
      if (!iso) return direction * 90;
      return (isoCameraFor(next).rotDeg - isoCameraFor(before).rotDeg + 540) % 360 - 180;
    },
    updated: () => this.updateComplete,
    reduced: () => this.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches === true,
    blocked: () => this._modeTransitionBusy,
    settled: () => this.requestUpdate(),
    requestFrame: callback => requestAnimationFrame(callback), cancelFrame: id => cancelAnimationFrame(id), now: () => performance.now(),
  });
  private readonly _rotationChanged = (event: Event): void => {
    if (event instanceof StorageEvent) {
      if (event.key !== PLAN_ROTATION_STORAGE && event.key !== null) return;
      this._rotationMotion.cancel();
      devicePlanRotation.reload();
    }
    this._isoProjectionSnapshot = null;
    this.requestUpdate();
  };
  private _rotatePlan(direction: -1 | 1): void {
    ++this._viewDeviceMenuRequest;
    if (this._kiosk || !this._space) return;
    this._editorRuntime?.interaction.cameraChanged();
    const host=this._isoFloorCamera ? this._plan3dHost : undefined;
    if(host) {
      const yaw=host.freeAzimuth;
      const next=yaw===undefined ? stepPlanRotation(this._rotation,direction,'iso')
        : ([0,45,90,135,180,225,270,315] as PlanRotation[]).map(rotation=>{
        const azimuth=isoCameraFor(rotation).rotDeg;
        const delta=direction===1 ? (azimuth-yaw+360)%360 : (yaw-azimuth+360)%360;
        return {rotation,delta:Math.min(delta,360-delta)<.1?0:delta};
      }).sort((a,b)=>a.delta-b.delta)[0].rotation;
      this._rotationMotion.cancel();
      this._cancelCameraTransition(false);this._clearRoomFocus(true);
      host.returnToPreset(()=>this.requestUpdate());
      this._rememberPlanRotation(next);
      this.requestUpdate();return;
    }
    this._rotationMotion.rotate(direction);
  }
  private _displayBase(vb = this._baseVb()): FrameRect {
    if (this._presentedPreviewFit) return this._presentedPreviewFit.display;
    if (this._effectiveProjection() === 'iso' && this._renderIsoScene) return this._renderIsoScene.frame;
    return turnRect({ x: vb[0], y: vb[1], w: vb[2], h: vb[3] }, this._rotationForProjection('flat'));
  }
  private _presentationView(view: FrameRect, zoom = this._zoom, vb = this._baseVb()): FrameRect {
    const turn = this._sceneRotation;
    if (this._modeSceneSize) return presentationViewport(view, vb, this._displayBase(vb), turn, zoom,
      this._modeSceneSize, null, this._sceneDepthScale);
    return !turn ? view : presentationViewport(view, vb, this._displayBase(vb), turn, zoom,
      this._lastValidStageSize, this._modeTransitionVisual, this._sceneDepthScale);
  }
  // With hidden borders, 2.5D uses Flat's quarter turn for both paint and input.
  private get _isoFloorCamera() {
    return this._presentedViewPlane() ?? undefined;
  }
  private get _floorTransform() {
    const camera = this._isoFloorCamera;
    return camera ? isoFloorMatrixCss(camera) : this._rotation ? turnMatrix(this._rotation) : nothing;
  }
  private get _sceneDepthScale(): number {
    return this._isoFloorCamera?.floorScaleY ?? 1;
  }
  private _viewOr(vb: number[]): FrameRect { return this._presentationView(this._cameraView(vb), this._zoom, vb); }
  private _liveViewportTarget(): FrameRect | undefined {
    const motion = this._cameraTransition.state;
    if (motion?.reason === 'wheel') return this._presentationView(motion.to.viewBox, motion.to.zoom);
    return undefined;
  }
  private _liveViewportLimits() {
    const size = this._lastValidStageSize;
    const pixelArea = size ? size[0] * size[1] * (this.ownerDocument.defaultView?.devicePixelRatio || 1) ** 2 : undefined;
    if (this._mode !== 'view') return { pixelArea };
    const frame = this._displayBase();
    // Structural fit includes the floor and raised edges. Allow room labels,
    // marker shells and shadows to extend beyond the building outline.
    const pad = Math.max(frame.w, frame.h) * .12;
    return { pixelArea, content: { x: frame.x - pad, y: frame.y - pad, w: frame.w + pad * 2, h: frame.h + pad * 2 } };
  }
  private _authoredView(view: FrameRect, projection: string): FrameRect {
    const size = this._lastValidStageSize;
    const key = [this.planHost.authorityKey, this._space, this._mode, this._rotation, projection, size?.[0], size?.[1]].join('|');
    const active = !this._modeTransitionBusy && (this._cameraTransition.active || this._panLock === 'pan' || !!this._pinchStart);
    return authoredHouseplanViewport(this, view, key, active);
  }
  private _framePercent(point: readonly number[], view: FrameRect, projected = false): [number, number] {
    const camera = this._isoFloorCamera;
    if (!projected && camera) {
      return framePercent(projectPlanPoint([point[0], point[1]], 0, camera), view);
    }
    return framePercent([point[0], point[1]], view, projected ? 0 : this._rotation);
  }
  private _frameStyle(point: readonly number[], view: FrameRect): string {
    const [left, top] = this._framePercent(point, view);
    return `left:${left.toFixed(2)}%;top:${top.toFixed(2)}%`;
  }
  private _planScreenDelta(dx: number, dy: number): [number, number] {
    return turnSceneVector([dx, dy], -this._sceneRotation, this._sceneDepthScale);
  }
  private _planVisibleRect(view: FrameRect): FrameRect {
    const camera = this._isoFloorCamera;
    if (!camera) return turnRect(view, inversePlanRotation(this._rotation));
    const points = [[view.x, view.y], [view.x + view.w, view.y],
      [view.x + view.w, view.y + view.h], [view.x, view.y + view.h]]
      .map(point => unprojectFloorPoint([point[0], point[1]], camera));
    const xs = points.map(point => point[0]), ys = points.map(point => point[1]);
    return { x: Math.min(...xs), y: Math.min(...ys),
      w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  }

  /** Screen (sx,sy relative to the scene, px) → vb coordinates per the current view. */
  private _screenToVb(sx: number, sy: number): number[] {
    const s = this._stageEl;
    const v = this._viewOr(this._baseVb());
    const w = s?.clientWidth || 1, h = s?.clientHeight || 1;
    const camera = this._isoFloorCamera;
    if (camera) {
      return [...unprojectFloorPoint([v.x + (sx / w) * v.w, v.y + (sy / h) * v.h], camera)];
    }
    return turnPoint([v.x + (sx / w) * v.w, v.y + (sy / h) * v.h], inversePlanRotation(this._rotation));
  }

  /** Zoom limits (docs/CANVAS.md §5): 8x in as before, 3x out — beyond that
   *  the screen is empty plane, which is not information. */
  private static readonly ZOOM_MAX = 8;
  private static readonly ZOOM_MIN = MIN_ZOOM;

  /** Automatic rebasing may carry a camera outside the ordinary fit bounds.
   * Each explicit step can move back continuously; no command snaps it home. */
  private _boundedZoom(zoom: number): number {
    const current = Number.isFinite(this._zoom) && this._zoom > 0 ? this._zoom : 1;
    const requested = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
    return Math.min(Math.max(HouseplanCard.ZOOM_MAX, current),
      Math.max(Math.min(HouseplanCard.ZOOM_MIN, current), requested));
  }

  /**
   * Keep the view within reach of the content (docs/CANVAS.md §5).
   *
   * There is no edge any more, so this is NOT "the content must cover the
   * scene" — that was the rule that made it impossible to draw or place
   * anything past the plan. Panning may walk a whole screen off the content
   * in every direction (PAN_SLACK), which is what an editor needs to extend a
   * plan outwards; further than that you would only be lost, and the "home is
   * that way" arrow already covers the walk back.
   */
  private _clampView(
    v: { x: number; y: number; w: number; h: number },
    fit: { x: number; y: number; w: number; h: number },
    current = this._view,
  ): { x: number; y: number; w: number; h: number } {
    const axis = (vp: number, vs: number, fp: number, fs: number, current?: number): number => {
      const slack = Math.max(vs, fs) * PAN_SLACK;
      const a = fp - slack, b = fp + fs - vs + slack;
      const retained = current == null ? a : current - vs / 2;
      return Math.max(Math.min(a, b, retained), Math.min(Math.max(a, b, retained), vp));
    };
    return { w: v.w, h: v.h,
      x: axis(v.x, v.w, fit.x, fit.w, current ? current.x + current.w / 2 : undefined),
      y: axis(v.y, v.h, fit.y, fit.h, current ? current.y + current.h / 2 : undefined) };
  }

  /** Set the zoom (centered on vb point cx,cy, or on the center of the current view). */
  private _applyView(zoom: number, cx?: number, cy?: number, size?: readonly [number, number], restored = false): boolean {
    this._cancelCameraTransition(false);
    const previousZoom = this._zoom;
    const vb = this._baseVb();
    const fit = fitView(vb, this._stageAspect(vb, size));
    const z = this._boundedZoom(zoom === previousZoom ? this._zoom : zoom);
    const w = fit.w / z, h = fit.h / z;
    const cur = this._view?.w ? this._view : fit;
    const ccx = cx ?? cur.x + cur.w / 2;
    const ccy = cy ?? cur.y + cur.h / 2;
    const next = this._clampView({ x: ccx - w / 2, y: ccy - h / 2, w, h }, fit, restored ? null : this._view);
    const same = this._view
      && Math.abs(this._zoom - z) < 1e-9
      && Math.abs(this._view.x - next.x) < 1e-6
      && Math.abs(this._view.y - next.y) < 1e-6
      && Math.abs(this._view.w - next.w) < 1e-6
      && Math.abs(this._view.h - next.h) < 1e-6;
    if (same) return false;
    if (this._tool === 'opening') {
      this._cursorPt = null;
      this._clearOpeningPlacement(false);
    }
    this._zoom = z;
    this._view = next;
    this._liveVp();
    return true;
  }

  /**
   * HP-1552: hold the boot veil until the stage height settles. AUD-1552-02:
   * the old "two equal reads at a 200 ms cadence" revealed the plan at
   * ~400 ms, so an HA panel landing right after (450+ ms is realistic on a
   * slow device) still jumped on a VISIBLE plan. The veil now holds for the
   * full protective window (BOOT_MIN_MS); the height is sampled every 100 ms
   * and any change restarts a trailing-quiescence requirement
   * (BOOT_QUIET_MS), so chrome still settling near the cap extends the wait.
   * BOOT_MAX_MS lifts the veil unconditionally — it can never get stuck.
   */
  private _bootWatch(): void {
    clearTimeout(this._bootTimer); // never two concurrent watchers (connect + updated)
    this._bootStart = Date.now();
    this._bootLastH = -1; // the first read only arms the comparison
    this._bootLastChange = this._bootStart;
    const tick = () => {
      if (!this._booting) return;
      const now = Date.now();
      const h = this._stageEl ? this._stageEl.clientHeight : 0;
      if (h !== this._bootLastH) { this._bootLastH = h; this._bootLastChange = now; }
      const elapsed = now - this._bootStart;
      if (elapsed >= BOOT_MAX_MS || (elapsed >= BOOT_MIN_MS && h > 0 && now - this._bootLastChange >= BOOT_QUIET_MS && !furnitureArtBootPending(FURNITURE_ART_RUNTIME, this._serverCfg, furnitureArtIsLazy) && !this._furnitureVolumePending())) {
        this._bootSettled();
        return;
      }
      this._bootTimer = window.setTimeout(tick, 100);
    };
    this._bootTimer = window.setTimeout(tick, 100);
  }

  private _bootSettled(): void {
    if (!this._booting || this._bootSettling) return;
    this._bootSettling = true;
    this._refitView(); // calculate the final geometry while still covered
    this._bootSettleRaf = requestAnimationFrame(() => {
      this._bootSettleRaf = 0;
      this._finishBootSettled();
    });
  }

  private _finishBootSettled(): void {
    if (!this._booting) return;
    // Refit once more before removing the veil. This prevents a default-view reveal.
    this._refitView();
    this._booting = false;
    this._bootSettling = false;
    // DEV-B703-01: the page has settled once — the next instance with the
    // same config at the same viewport opens warm (no veil, no wait).
    const settledH = this._stageEl?.clientHeight ?? 0;
    if (!this._kiosk && settledH > 0) {
      this._warmPatch({ hdrH: this._hdrH, stageH: settledH, vp: this._warmViewportState(),
        ownHdrH: this.renderRoot.querySelector('.hdr')?.getBoundingClientRect().height }, true);
    }
    clearTimeout(this._bootTimer);
    this._bootTimer = undefined;
    // AUD-1552-02: chrome that lands after the cap (device slower than
    // BOOT_MAX_MS) must not snap — for a short grace the stage height
    // transitions and the viewport ResizeObserver refits the plan each frame.
    this._bootSoft = true;
    clearTimeout(this._bootSoftTimer);
    this._bootSoftTimer = window.setTimeout(() => { this._bootSoft = false; }, BOOT_SOFT_MS);
  }

  /** The soft grace only covers PASSIVE late chrome. A user action must
   *  consume the final layout instantly — the plan may neither drift under
   *  the pointer nor derive a camera target from an intermediate height. */
  private _bootSoftCancel(): void {
    if (!this._bootSoft) return;
    clearTimeout(this._bootSoftTimer);
    this._bootSoft = false;
    const settled = settleSoftStageLayout(this.renderRoot, this._stageEl, this._containerOwnedHeight, this._kiosk);
    if (!settled) return; if (settled.headerHeight !== null) this._hdrH = settled.headerHeight;
    if (this._refitRaf) { cancelAnimationFrame(this._refitRaf); this._refitRaf = 0; }
    this._pendingRefitSize = null; this._lastValidStageSize = settled.size; const current = this._view;
    if (current) this._applyView(this._zoom, current.x + current.w / 2, current.y + current.h / 2);
  }

  /** Hold the last complete frame after a long sleep; never hide the scene. */
  private _beginResumeSettle(): void {
    if (this._booting || this._resumeSettling) return;
    if (this._modeTransitionPreparing) this._modeTransitionForceAtomic = true;
    else this._cancelModeTransition(true);
    this._viewportInvalidAt = 0;
    this._beginContinuityCandidate('warm-resume', false);
    // A card can be detached for the whole visibility event and reattached as
    // the same already-loaded instance. In that case `willUpdate()` has no
    // reason to reload, so the warm tombstone must start its own revalidation
    // instead of immediately blessing the stale frame as current.
    if (!this._loading) void this._loadFromServer();
    else this.requestUpdate();
  }

  private _applyOpeningViewport(size: readonly [number, number]): void {
    // A pending carousel arrival intentionally does not restore a last pose.
    const saved = this._floorRestoreZoom === true ? null : this._savedCardViewport();
    this._applyView(saved?.zoom ?? this._zoom, saved?.center[0], saved?.center[1], size, !!saved);
  }

  /** Recompute the view for a new scene size, preserving zoom and center. */
  private _refitView(): void {
    if (this._recoveryViewport || this._warmViewportPending) return;
    if (this._floorPreparation?.pending && !this._floorPreparation.fit) return;
    if (this._modeTransitionBusy || this._warmModeRequest) return;
    if (this._usesScreenCamera) { this._summary?.resized(); this.requestUpdate(); return; }
    const stage = this._stageEl;
    // ResizeObserver may deliver a zero/transitional box while a browser tab
    // is frozen or while Lovelace replaces the card. Mutating `_view` from
    // that box is the scale jump observed on return.
    if (!stage || document.visibilityState !== 'visible' || stage.clientWidth <= 0 || stage.clientHeight <= 0) {
      this._cancelCameraTransition(false);
      if (!this._viewportInvalidAt) this._viewportInvalidAt = Date.now();
      return;
    }
    const size: [number, number] = [stage.clientWidth, stage.clientHeight]; if (this._bootSoft && this._warmVp) { this._lastValidStageSize = size; this._pendingRefitSize = null; return; }
    const previous = this._lastValidStageSize;
    const sameSize = !!previous
      && Math.abs(previous[0] - size[0]) <= 0.5
      && Math.abs(previous[1] - size[1]) <= 0.5;
    const invalidFor = this._viewportInvalidAt ? Date.now() - this._viewportInvalidAt : 0;
    this._viewportInvalidAt = 0;
    // A no-op delivery must not cancel a camera command just started by input.
    if (sameSize) {
      this._pendingRefitSize = null;
      // A hidden-stage restore can deliberately leave no camera. The size is
      // familiar, but its first valid delivery still has to finish that restore.
      const view = this._view;
      if (!view) this._applyOpeningViewport(size);
      // During cold startup a header reflow can publish the stage size before
      // a camera fitted to its old height is adopted. The recorded size is
      // then correct but the camera is not; SVG letterboxes while HTML does not.
      else if (!this._cameraTransition.active && view.w > 0 && view.h > 0
          && Math.abs(view.h - view.w * size[1] / size[0]) * size[0] / view.w >= 0.5) {
        if (this._applyView(this._zoom, view.x + view.w / 2, view.y + view.h / 2, size)) this.requestUpdate();
      }
      return;
    }
    // A real resize is structural and owns the new stage geometry.
    this._cancelCameraTransition(false);
    if (!previous) {
      this._lastValidStageSize = size;
      if (this._roomFocus?.spaceId === this._space) {
        this._fitRoom(this._roomFocus.roomId, false);
      } else if (!this._view) this._applyOpeningViewport(size);
      return;
    }
    this._pendingRefitSize = size;
    if (this._refitRaf) return;
    this._refitRaf = requestAnimationFrame(() => {
      this._refitRaf = 0;
      const target = this._pendingRefitSize;
      this._pendingRefitSize = null;
      const live = this._stageEl;
      if (!target || !live || live.clientWidth <= 0 || live.clientHeight <= 0) return;
      if (Math.abs(live.clientWidth - target[0]) > 0.5
          || Math.abs(live.clientHeight - target[1]) > 0.5) {
        this._refitView();
        return;
      }
      const old = this._lastValidStageSize;
      if (old && Math.abs(old[0] - target[0]) <= 0.5 && Math.abs(old[1] - target[1]) <= 0.5) return;
      const before = this._physicalViewport(), held = this._heldCamera;
      const wholeBefore = this._mode !== 'view' && this._onModeFit(before);
      this._heldCamera = null;
      this._lastValidStageSize = target;
      const cur = this._view;
      if (invalidFor >= CONTINUITY_LONG_HIDDEN_MS) {
        this._beginContinuityCandidate('stage-size-restored', true, 'stage-size');
      } else if (this._continuity.hasCompleteFrame) {
        this._beginContinuityCandidate('stage-resize', true, 'stage-size');
      }
      if (this._roomFocus?.spaceId === this._space) {
        this._fitRoom(this._roomFocus.roomId, false);
        return;
      }
      const whole = this._mode === 'view' ? null : wholeBefore && this._fittedViewport(...target);
      if (whole) {
        const camera = this._physicalCamera(whole, ...target);
        this._view = camera.viewBox; this._zoom = camera.zoom;
        this._modeFit = { ...this._modeFit!, viewport: whole };
        this.requestUpdate();
        return;
      }
      if (held && before && samePlanCamera(held, before) && !this._cameraFitted()) {
        const camera = this._physicalCamera({ ...held, viewBox: this._cameraView(this._baseVb()) }, ...target);
        this._view = camera.viewBox; this._zoom = camera.zoom;
        this.requestUpdate();
        return;
      }
      this._applyView(
        this._zoom,
        cur ? cur.x + cur.w / 2 : undefined,
        cur ? cur.y + cur.h / 2 : undefined,
      );
    });
  }

  private _cameraTargetAt(
    sx: number,
    sy: number,
    newZoom: number,
    animated = false,
  ): { target: CameraState; fit: ModeViewBox } | null {
    const stage = this._measureGestureStage();
    if (!stage) return null;
    const vb = this._baseVb();
    const z = this._boundedZoom(newZoom);
    // #396 AC3: the world point under the pointer is read from the SAME state
    // the zoom is accumulated from — the running target. Reading it from the
    // lagging presented frame made a fast trackpad series walk the anchor
    // 14-16 CSS px away, while spec #82 §10 promises it stays put.
    const anchorFrom = (animated && this._cameraTransition.target)
      || this._cameraState();
    return planZoomTarget(anchorFrom, z, vb, this._displayBase(vb), this._sceneRotation,
      stage.width, stage.height, sx, sy, (view, fit) => this._clampView(view, fit), this._sceneDepthScale);
  }

  /** Immediate path for direct pinch: keep the point under the fingers. */
  private _zoomAt(sx: number, sy: number, newZoom: number): void {
    ++this._viewDeviceMenuRequest;
    this._clearRoomFocus();
    if (this._cameraTransition.active) this._cancelCameraTransition(false);
    const result = this._cameraTargetAt(sx, sy, newZoom);
    if (!result) return;
    this._zoomScaleActivity.change(this._cameraState().viewBox, result.target.viewBox);
    if (this._tool === 'opening') {
      this._cursorPt = null;
      this._clearOpeningPlacement(false);
    }
    this._zoom = result.target.zoom;
    this._view = { ...result.target.viewBox };
    this._liveVp();
  }

  private _onWheel(ev: WheelEvent): void {
    this._floor3dIdle?.input();
    if (!sceneGestureFromPath(ev.composedPath())) return;
    if (this._cameraLocked) {
      // A trackpad pinch must not zoom the browser page instead; a wheel may scroll the dashboard.
      if (ev.ctrlKey) ev.preventDefault();
      return;
    }
    const host = this._navigation3d;
    if (host) {
      ev.preventDefault();this._clearRoomFocus();this._clearPointerHover();this._cancelCameraTransition(false);
      const amount=-Math.sign(ev.deltaY)*Math.min(3,Math.abs(ev.deltaY)/(ev.deltaMode===0?100:3));
      host.wheel(amount, ev.clientX, ev.clientY);
      return;
    }
    this._clearRoomFocus();
    this._prepareCameraCommand();
    if (this._cameraTransition.state?.reason !== 'wheel') this._gestureStage = null;
    const stage = this._measureGestureStage();
    if (!stage) return;
    ev.preventDefault();
    const r = stage.rect;
    const factor = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
    const baseZoom = this._cameraTransition.target?.zoom ?? this._zoom;
    const result = this._cameraTargetAt(
      ev.clientX - r.left, ev.clientY - r.top, baseZoom * factor, true,
    );
    if (result && this._startCameraTransition(result.target, result.fit, 'wheel', CAMERA_WHEEL_MS)
        && this._pointerModality.hoverEnabled) this._gestureHover = ev;
  }

  private _stepZoom(delta: number): void {
    if (this._navigation3d) {
      this._clearRoomFocus();this._navigation3d.navigate('dolly',delta>0?1:-1);return;
    }
    this._clearRoomFocus();
    this._prepareCameraCommand();
    this._gestureStage = null;
    const stage = this._measureGestureStage();
    if (!stage) return;
    const baseZoom = this._cameraTransition.target?.zoom ?? this._zoom;
    const result = this._cameraTargetAt(
      stage.width / 2,
      stage.height / 2,
      baseZoom * (delta > 0 ? 1.4 : 1 / 1.4),
      true,
    );
    if (result) this._startCameraTransition(
      result.target, result.fit, 'button', CAMERA_BUTTON_MS,
    );
  }

  /** «Вписать всё» (docs/CANVAS.md §8) — the toolbar's middle button and the
   *  old "reset zoom" in one: frame the content at zoom 1, centred. With
   *  `all` it also takes in the far strays the opening view leaves out. */
  private _resetZoom(reason: 'fit' | 'home' | 'double-tap' = 'fit'): void {
    if (this._hasScreenProfile) { this._resetProfileCamera(reason); return; }
    if (this._navigation3d?.freeCamera) {
      if (this._kiosk) {
        this._navigation3d.resetFree();
      } else if (this._plan3dPresentation
        && this._navigation3d.fitFree(this._plan3dPresentation.content, this._spatialFitViewport())) return;
    }
    this._clearRoomFocus();
    this._prepareCameraCommand();
    if (this._usesScreenCamera) { this._screenFitRequest = reason; this._screenRestoreZoom = null; this.requestUpdate(); return; }
    const vb = this._baseVb();
    const fit = fitView(vb, this._stageAspect());
    const moved = this._startCameraTransition({ zoom: 1, viewBox: { ...fit } }, fit, reason, CAMERA_FIT_MS);
    if (!moved && this._cardViewport.addressed && !this._cameraTransition.active) this._saveZoom();
  }

  private _editorCameraChangedFor?: string;

  private _saveModeViewport(): void {
    if (this._mode !== 'view') return;
    const manual = this._editorCameraChangedFor === this._space;
    this._editorCameraChangedFor = undefined;
    if (manual || !this._cardViewport.addressed) this._saveZoom();
  }

  /** Save only settled View input, never a placeholder or editor frame. */
  private _saveZoom(): void {
    if(this._plan3dHost?.freeCamera)return;
    // An editor gesture can be carried back into View, but the act of
    // changing modes is not itself a manual camera change.
    if (this._mode !== 'view') {
      this._editorCameraChangedFor = this._space;
      return;
    }
    if (this._hasScreenProfile && !this._profileViewport?.enabled) return;
    // While a floor is being prepared the zoom is relative to a temporary
    // square, not to the plan. That number is nobody's preference.
    if (this._floorPreparation?.pending && !this._floorPreparation.fit) return;
    // The camera of an interrupted change is replaced by a fit on the next frame.
    if (this._instantProjectionFit) return;
    if (this._cardViewport.addressed) {
      this._writeCardViewport(this._desiredProjection);
      return;
    }
    this._zoomBySpace = { ...this._zoomBySpace, [this._space]: this._zoom };
    try {
      localStorage.setItem(LS_ZOOM, JSON.stringify(this._zoomBySpace));
    } catch {
      /* ignore */
    }
  }

  private _writeCardViewport(projection: PlanProjection, pose?: import('./plan-3d-free-camera').FreeCameraState): void {
    const profile = this._profileViewport;
    if (this._hasScreenProfile && (!profile?.enabled || profile.space !== this._space
        || this._screenReferencePending || this._screenFitRequest || this._modeTransitionBusy)) return;
    if (this._mode !== 'view' || !this._cardViewport.addressed
        || this._editorSessions.session || this._editorSessions.opening
        || !this._loadOk || !this._curSpaceCfg || this._floorPassive
        || this._floorPreparation?.pending || this._floorSwitch?.phase === 'waiting'
        || projection !== this._renderProjection || projection !== this._desiredProjection) return;
    // Free navigation can start directly from the preset with no explicit
    // crop. Use the same implicit fit as the renderer for its base frame.
    const view = this._view ?? (projection === 'iso' ? this._cameraView(this._baseVb()) : null);
    if (!view) return;
    this._cardViewportCarouselSpace = undefined;
    if (profile && !pose && this._screenReference && onScreenReference(this._cameraState(), this._screenReference)) {
      this._cardViewport.clear(this._space, projection);
      return;
    }
    if (profile?.idle) this._kioskCarousel.interact();
    // A manually chosen crop owns its angle, even if the user only panned
    // or zoomed. A later rotation in the other projection cannot change it.
    if (!this._kiosk && this._viewRotation[projection].get(this._space) === undefined)
      this._viewRotation[projection].set(this._space, this._rotationForProjection(projection));
    this._cardViewport.set(this._space, projection, {
      ...(profile && { profile: { basis: profile.basis, lastActivity: Date.now() } }),
      zoom: this._zoom, center: [view.x + view.w / 2, view.y + view.h / 2], showFar: this._showFar, pose,
    });
  }

  private _markPinchZoomDirty(): void { this._pinchZoomDirty = true; }

  private _spatialFitViewport(): FrameRect | undefined {
    const stage = this._stageEl;
    const panel = this._centerSummary ? this._summary?.screenGeometry(false)?.panel : null;
    if (!stage || !panel || stage.clientWidth < 1 || stage.clientHeight < 1) return;
    const width = stage.clientWidth, height = stage.clientHeight;
    const free = screenFreeArea(width, height, panel);
    if (free.w >= 1 && free.h >= 1) return { x: free.x / width, y: free.y / height, w: free.w / width, h: free.h / height };
  }
  private _rebaseSpatialPinch(a: { x: number; y: number }, b: { x: number; y: number }): void {
    const host = this._navigation3d;
    if (!host) return;
    if (this._freeDrag?.button === 0) host.stopCameraMotion();
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    this._freePinch = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
      dist, initial: dist, zooming: this._freePinch?.zooming ?? false };
    this._freeDrag = null;
  }

  private _cancelSpatialPinchFrame(): void {
    if (!this._spatialPinchFrame) return;
    this.ownerDocument.defaultView?.cancelAnimationFrame(this._spatialPinchFrame);
    this._spatialPinchFrame = 0;
  }

  private _flushSpatialPinch(): void {
    this._cancelSpatialPinchFrame();
    const [a, b] = this._touchContacts.values(), rect = this._measureGestureStage()?.rect;
    if (a && b && rect) this._moveSpatialPinch((a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(a.x - b.x, a.y - b.y), rect);
  }

  /** Capture owns multi-touch even when a child consumes the stage event. */
  private _moveSpatialPinch(x: number, y: number, dist: number, rect: DOMRect): boolean {
    const host = this._navigation3d, state = this._freePinch;
    if (!host || !state) return false;
    const dx = x - state.x, dy = y - state.y;
    // Keep slight drift during a pan inert. Once recognized, include the
    // entire spread, even when the browser coalesced the first few samples.
    const previous = state.zooming ? state.dist : state.initial;
    state.zooming ||= Math.abs(dist - state.initial) >= Math.max(3, state.initial * .03);
    if (dx || dy) {
      if (host.freeCamera) host.navigate('pan', dx, dy);
      else {
        const vb = this._baseVb(), current = this._cameraView(vb);
        const display = this._presentationView(current);
        const [px, py] = this._planScreenDelta(dx / rect.width * display.w, dy / rect.height * display.h);
        this._view = this._clampView({ ...current, x: current.x - px, y: current.y - py }, fitView(vb, this._stageAspect()));
        this._liveVp();
      }
    }
    // Overlapping contacts must not divide by zero or send the camera to infinity.
    const scale = Math.max(30, dist) / Math.max(30, previous);
    if (state.zooming && scale !== 1) host.navigate('pinch', scale, 0,
      (x - rect.left) / rect.width, (y - rect.top) / rect.height);
    state.x = x; state.y = y; state.dist = dist;
    this._viewportGestureDirty = true; this._suppressClick = true;
    return true;
  }

  /** Both capture and stage see terminal events; clearing first makes this idempotent. */
  private _finishViewportGesture(): void {
    this._navigation3d?.settleGesture();
    this._gestureStage = null;
    const saveZoom = this._pinchZoomDirty; this._pinchZoomDirty = false;
    if (saveZoom || this._viewportGestureDirty && this._cardViewport.addressed) this._saveZoom();
    if (!this._viewportGestureDirty) return;
    this._viewportGestureDirty = false;
    this.requestUpdate();
    this._resumeCameraHover();
  }

  /** Restore the saved viewport or use the saved zoom with a centered frame. */
  private _restoreZoom(carousel = false): void {
    const sequence = ++this._zoomRestoreSequence;
    if (carousel && this._cardViewport.addressed) this._cardViewportCarouselSpace = this._space;
    const viewport = carousel ? null : this._savedCardViewport();
    const saved = Number(viewport?.zoom ?? this._zoomBySpace[this._space]);
    const z = carousel || !Number.isFinite(saved) || saved <= 0 ? 1 : saved;
    if (viewport && viewport.showFar !== this._showFar) {
      this._showFar = viewport.showFar;
      this._frame = null;
    }
    if (!this._ensureFloorPreparation()) {
      this._floorRestoreZoom = carousel;
      this._zoom = z; this._view = null; this.requestUpdate(); return;
    }
    if (this._hasScreenProfile) {
      this._restoreScreenReference();
      this._screenRestoreZoom = viewport?.zoom ?? null;
      return;
    }
    this._clearRoomFocus(true);
    this._cancelCameraTransition(false);
    if (carousel) { this._showFar = true; this._frame = null; }
    this._zoom = z;
    if (this._usesScreenCamera) {
      this._screenReferencePending = true; this._screenRecoveredCamera = false;
      this._screenFitRequest = null;
      // Ordinary preferences store canonical zoom, not a profile multiplier.
      this._screenRestoreZoom = carousel || !Number.isFinite(saved) || saved <= 0 ? null : saved;
      this.requestUpdate(); return;
    }
    if (carousel && !this._cardViewport.addressed) this._saveZoom();
    const stage = this._stageEl;
    const size = stage ? [stage.clientWidth, stage.clientHeight] as const : null;
    if (hasMeasuredViewSize(size)) {
      // HP-1551: the stage is already measured — apply the view NOW, before
      // the next paint. The unconditional rAF here used to let one frame
      // (or a whole server round-trip worth of frames, via the updated()
      // refit running with the stale zoom before this method was called at
      // all) paint at the default fit — the visible "flash" on opening.
      const vb = this._baseVb();
      this._applyView(z, viewport?.center[0] ?? vb[0] + vb[2] / 2,
        viewport?.center[1] ?? vb[1] + vb[3] / 2, size, !!viewport);
      this.requestUpdate();
      return;
    }
    // stage not measurable yet: let updated() fit it with the (already
    // correct) _zoom on the first layout, then center on the plan
    this._view = null;
    requestAnimationFrame(() => {
      if (sequence !== this._zoomRestoreSequence || !this.isConnected
          || this._warmViewportPending || this._recoveryViewport) return;
      const stage = this._stageEl;
      const size = stage ? [stage.clientWidth, stage.clientHeight] as const : null;
      if (!hasMeasuredViewSize(size)) return;
      // Measuring the shell does not certify the floor: its render can have
      // started geometry preparation since the restore was scheduled. Retry
      // through the same gate, without adopting the empty fallback as a camera.
      this._restoreZoom(carousel);
    });
  }

  private _stagePointerDown(ev: PointerEvent, cameraOnly?: 'drawing' | 'draft'): void {
    this._floor3dIdle?.input();
    if (!sceneGestureFromPath(ev.composedPath())) return;
    if (this._navigation3d && ev.pointerType === 'mouse' && ev.button === 1) return;
    this._editorRuntime?._clearRoomFaceHover();
    if (!cameraOnly && this._modeEditor?.rightPressIsMenu && ev.button === 2) return;
    this._editorSessions.pointerDown(ev);
    this._bootSoftCancel();
    const sessionOpen = !!this._editorSessions.session;
    const press = !sessionOpen && ev.isPrimary && ev.button === 0 && this._mode === 'view' && !(ev.target as Element).closest?.('.dev');
    if (press) this._holdFired = false;
    const lamp = press && this._lampAt(ev);
    if (lamp) this._viewHold.arm(ev.pointerId, () => {
      // The body has no page element of its own; the hold ends the same gestures as on an icon.
      this._touchClickGuard.interrupt(ev.pointerId);
      this._holdFired = true;
      this._interruptViewGesture(ev.pointerId, null);
      this._infoCard = lamp;
    });
    const nativeVacuum = !sessionOpen && ev.isPrimary && ev.button === 0 && this._mode === 'view'
      && this._spatial.vacuumAt(ev.clientX, ev.clientY);
    if (!sessionOpen && ev.isPrimary && ev.button === 0 && this._nativeStairAt(ev)) this._stairsView.pointerDown(ev);
    const owner = !sessionOpen && this._mode === 'view' ? this._planGestureOwner(ev) : null;
    const roomId = !nativeVacuum && ev.isPrimary && ev.button === 0 && owner?.kind === 'room' ? owner.roomId : null;
    this._roomPointer = roomId
      ? { pointerId: ev.pointerId, spaceId: this._space, roomId }
      : null;
    this._planTaps.pointerDown(ev, this._space, !cameraOnly && !nativeVacuum && this._doubleFitEnabled);
    // The gesture that starts here freezes the animated frame and keeps it on
    // screen — so the shown zoom becomes the saved one (#396 AC1). A locked
    // camera has no gesture that could leave such a frame: it goes to its target.
    this._cancelCameraTransition(this._cameraLocked, true);
    if (!this._pointers.size) this._gestureStage = null;
    if (this._vacFit) return; // no pan/swipe while fitting the robot map
    // The shared secondary controller owns palette dismissal in window
    // capture, including the matching synthetic click. Do not duplicate that
    // lifecycle here: the former fallback left `_suppressClick` stuck when a
    // pointerup was lost or a pointercancel followed the dismiss press.
    if (this._kiosk) {
      if (this._pointers.size === 0) {
        const rect = this._stageEl?.getBoundingClientRect();
        this._swipeStart = rect && (!this._navigation3d || ev.pointerType === 'touch') ? beginSpaceSwipePointer(
          this._swipeZone, ev.clientX, ev.clientY, ev.pointerId, rect.left, rect.width,
          this._model.map((space) => space.id), this._space,
        ) : null;
        // long-press on EMPTY stage opens the per-screen size popover
        if (!nativeVacuum && !lamp && !(ev.target as HTMLElement).closest?.('.dev, .roomlabel, .oplock')) {
          this._kioskHold.arm(ev.pointerId);
        }
      } else {
        this._swipeStart = null; // second finger = pinch, not a swipe
        this._kioskHold.cancel();
      }
    }
    // do not interfere with icon and label dragging
    if (this._drag || this._deviceDrag) return;
    if (cameraOnly) {
      if (cameraOnly === 'drawing') this._drawingPanPointer = ev.pointerId;
      this._editorRuntime?.interaction.cameraChanged();
      this._editorRuntime?._cancelPointerMove('markup-hover');
      if (ev.isTrusted) this._stageEl?.setPointerCapture(ev.pointerId);
    } else if (this._modeEditor?.press(ev)) {
      // Drawing is CLICK-based, so gestures coexist with it: a finger that
      // MOVES pans, two fingers pinch, and _suppressClick keeps the release
      // from feeding the active tool. The editor used to opt out of gestures
      // entirely, which left a phone with no way to zoom or pan the plan
      // (owner's report). Pointers that begin on an object the editor owns
      // still stay out — it runs its own drag.
      return;
    }
    this._measureGestureStage();
    this._pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    const v = this._cameraView(this._baseVb());
    if (this._pointers.size === 1) {
      ++this._viewDeviceMenuRequest;
      this._panStart = { sx: ev.clientX, sy: ev.clientY, vx: v.x, vy: v.y };
      this._freeDrag = this._navigation3d ? { x: ev.clientX, y: ev.clientY, button: ev.button } : null;
      this._freePinch = null;
      if (ev.button === 0) this._navigation3d?.beginOrbit(ev.clientX, ev.clientY, ev.timeStamp);
      this._panLock = null; // undecided until the finger moves
      this._suppressClick = false;
    } else if (this._pointers.size === 2) {
      this._clearRoomFocus(true);
      // A second pointer turns the gesture into navigation. A placement hover
      // must never survive underneath that pinch.
      this._modeEditor?.cameraTook();
      const pts = [...this._pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this._pinchStart = { dist, zoom: this._zoom };
      if (ev.pointerType !== 'touch') this._rebaseSpatialPinch(pts[0], pts[1]);
      this._panStart = null;
      this._panLock = null;
    }
  }

  /**
   * Is a horizontal drag reserved for the floor swipe right now? Only on a
   * kiosk screen, only at the zoom `swipeTarget` accepts, and only when there
   * is more than one space to swipe between — everywhere else nothing
   * competes with panning.
   */
  private get _swipeZone(): boolean {
    return !this._hasFixedFloor && this._kiosk
      && (this._navigation3d?.freeCamera || (this._screenAtReference ?? this._zoom <= 1.001))
      && this._model.length > 1;
  }

  private _ribbonHover = false;
  private _leaveRibbon(): void {
    if (!this._ribbonHover) return;
    this._ribbonHover = false;
    this._stageEl?.removeAttribute('data-ribbon-hover');
    this._clearPointerHover();
  }

  private _stagePointerMove(ev: PointerEvent): void {
    this._floor3dIdle?.input();
    this._roofWindows.hover(ev);
    const path = ev.composedPath();
    const sceneInput = sceneGestureFromPath(path);
    this._nativeHoverPointer = this._navigation3d && ev.pointerType === 'mouse'
      && (sceneInput && planGestureOwnerFromPath(path).kind !== 'interactive' || this._pointers.has(ev.pointerId))
      ? ev : null;
    if (this._navigation3d && !this._nativeHoverPointer) this._gestureHover = null;
    if (this._mode === 'view' && this._plan3dPresentation && !this._pointers.has(ev.pointerId)) {
      const stripId = sceneInput && ev.pointerType === 'mouse' && !this._cameraGestureActive
        && this._plan3dHost?.pickRibbon(ev.clientX, ev.clientY, { hover: true });
      const strip = stripId && this._renderDevices.find(d => d.id === stripId && d.space === this._space && !d.hidden);
      if (strip) {
        this._clearSpatialRoomHover();
        this._ribbonHover = true;
        this._stageEl?.setAttribute('data-ribbon-hover', '');
        this._showDeviceTip(ev, strip);
        return;
      }
      const lamp = sceneInput && ev.pointerType === 'mouse' && !this._cameraGestureActive && this._lampAt(ev);
      if (lamp) {
        this._clearSpatialRoomHover();
        this._ribbonHover = true;
        this._stageEl?.setAttribute('data-ribbon-hover', '');
        this._showDeviceTip(ev, lamp);
        return;
      }
      this._leaveRibbon();
      if (sceneInput && planGestureOwnerFromPath(path).kind !== 'interactive') this._moveSpatialRoomHover(ev);
      else this._clearSpatialRoomHover();
    }
    if (!this._pointers.has(ev.pointerId) && !sceneInput) {
      this._modeEditor?.offScene?.(); return;
    }
    if (this._modeEditor?.move(ev)) return;
    if (!this._pointers.has(ev.pointerId)) {
      this._modeEditor?.hover(ev);
      return;
    }
    this._pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ev.pointerType === 'touch' && this._touchSequenceMultitouch && this._navigation3d) return;
    // the tool preview (snap dot, measure label) keeps following the finger
    if (this._pointers.size === 1 && this._drawingPanPointer !== ev.pointerId) this._modeEditor?.hover(ev);
    if (this._pinchStart && this._pointers.size >= 2) {
      if (this._cameraLocked) { this._suppressClick = true; return; }
      this._activateSafeDayCycleOutline(); this._clearRoomFocus(true);
      this._modeEditor?.cameraTook();
      const pts = [...this._pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const scale = dist / (this._pinchStart.dist || 1);
      const r = this._measureGestureStage()?.rect;
      if (!r) return;
      const cx = (pts[0].x + pts[1].x) / 2 - r.left;
      const cy = (pts[0].y + pts[1].y) / 2 - r.top;
      if (this._moveSpatialPinch(cx + r.left, cy + r.top, dist, r)) return;
      this._zoomAt(cx, cy, this._pinchStart.zoom * scale);
      this._viewportGestureDirty = true;
      this._markPinchZoomDirty();
      this._suppressClick = true;
    } else if (this._panStart) {
      const ddx = ev.clientX - this._panStart.sx;
      const ddy = ev.clientY - this._panStart.sy;
      if (Math.abs(ddx) + Math.abs(ddy) > CAMERA_DRAG_SLOP_PX) {
        if(this._freeDrag?.button===2&&this._plan3dHost)this._freeContextUntil=performance.now()+500;
        this._roomPointer = null;
        this._clearPlanTapSequence();
        this._suppressClick = true;
        this._viewHold.cancel();
        if (ev.pointerType === 'touch') this._touchClickGuard.interrupt(ev.pointerId);
        this._modeEditor?.cameraTook();
      }
      // Which gesture is this? Decided once, on the first movement worth the
      // name, and kept for the rest of the drag so the plan cannot flip-flop
      // under the finger. Panning is NOT gated on the zoom any more (owner,
      // 2026-08-04: «таскать план при любом масштабе»): on an infinite canvas
      // there is no "the content already covers the scene" state that would
      // make a drag meaningless — `_clampView` alone decides how far you may
      // walk, at 400% and at 33% alike.
      const threshold = this._drawingPanPointer === ev.pointerId ? CAMERA_DRAG_SLOP_PX : STAGE_TAP_DISTANCE_PX;
      if (this._panLock === null && Math.abs(ddx) + Math.abs(ddy) > threshold) {
        const edge = this._swipeStart?.id === ev.pointerId ? this._swipeStart.edge : null;
        const owner = classifySpaceDrag(edge, ddx, ddy, threshold);
        this._panLock = owner === 'swipe' ? 'swipe' : 'pan';
        if (this._navigation3d && ev.isTrusted && ev.pointerType === 'mouse') {
          const stage = this._stageEl;
          if (stage?.isConnected && !stage.hasPointerCapture(ev.pointerId)) stage.setPointerCapture(ev.pointerId);
        }
        if (this._kioskHold.pointerId === ev.pointerId) this._kioskHold.cancel();
        if (this._panLock === 'pan') {
          this._activateSafeDayCycleOutline();
          this._clearRoomFocus();
          if (this._mode === 'view') this._clearPointerHover();
        }
      }
      const stage = this._panLock === 'pan' && !this._cameraLocked ? this._measureGestureStage() : null;
      if (stage) {
        this._deferCameraHover(ev);
        const host = this._navigation3d;
        if (host && this._freeDrag && (this._freeDrag.button === 0 || this._freeDrag.button === 2 && host.freeCamera)) {
          const drag=this._freeDrag;
          if (drag.button === 0) host.sampleOrbit(ev.clientX,ev.clientY,ev.timeStamp);
          host.navigate(drag.button===2?'pan':'orbit',ev.clientX-drag.x,ev.clientY-drag.y);
          drag.x=ev.clientX;drag.y=ev.clientY;
          if(drag.button===2)this._freeContextUntil=performance.now()+500;
          this._viewportGestureDirty=true;return;
        }
        const vb = this._baseVb();
        const v = this._cameraView(vb), displayed = this._presentationView(v);
        const [dx, dy] = this._planScreenDelta(
          ddx / stage.width * displayed.w, ddy / stage.height * displayed.h);
        const fit = fitView(vb, this._stageAspect());
        this._view = this._clampView(
          {
            x: this._panStart.vx - dx,
            y: this._panStart.vy - dy,
            w: v.w,
            h: v.h,
          },
          fit,
        );
        this._viewportGestureDirty = true;
        this._liveVp();
        if (this._furnTouchPending?.mouse) this._editorRuntime?._furnPointerMove(ev, this._pointerModality.hoverEnabled);
      }
    }
  }

  private _stagePointerLeave(ev: PointerEvent): void {
    // Outside the stage its release would be lost and the plan would go on
    // following the cursor (#2083).
    if (ev.isTrusted && ev.buttons && this._pointers.has(ev.pointerId)) this._stageEl?.setPointerCapture(ev.pointerId);
    this._leaveRibbon();
    this._roofWindows.leave();
    this._gestureHover = null;
    this._nativeHoverPointer = null;
    if (this._plan3dPresentation) this._clearSpatialRoomHover();
    this._editorRuntime?._cancelPointerMove('markup-hover');
    this._editorRuntime?._clearRoomFaceHover();
    this._modeEditor?.leave(ev);
  }

  private _stagePointerUp(ev: PointerEvent): void {
    this._viewHold.cancel(ev.pointerId);
    this._modeEditor?.releasing?.(ev);
    this._deviceHits.release(ev.pointerId);
    this._flushHa();
    this._editorRuntime?._cancelPointerMove('markup-hover');
    const blockedRoomTap = this._suppressClick || !!this._pinchStart || this._panLock !== null
      || this._holdFired || this._touchSequenceMultitouch;
    const sessionTouch = this._editorSessions.releaseTouch(ev.pointerId);
    const sessionTap = sessionTouch && this._pointers.size === 1 && this._pointers.has(ev.pointerId)
      && !blockedRoomTap && !this._touchClickGuard.clickBlocked && !this._plan3dFailure;
    const acceptedRoom = this._planTaps.pointerUp(
      ev, this._roomPointer, this._space, this._doubleFitEnabled, blockedRoomTap,
    );
    if (this._roomPointer?.pointerId === ev.pointerId) this._roomPointer = null;
    this._modeEditor?.released?.(ev, !blockedRoomTap);
    if (this._kiosk) {
      this._kioskHold.cancel();
      const ss = this._swipeStart;
      this._swipeStart = null;
      if (!acceptedRoom && ss && ss.id === ev.pointerId) {
        const dx = ev.clientX - ss.x;
        const dy = ev.clientY - ss.y;
        // Release obeys the first-movement owner: a curved pan never becomes a
        // floor change merely because its final vector looks horizontal.
        const target = spaceSwipeTargetForOwner(
          this._panLock, dx, dy, this._zoom, this._model.map((m) => m.id), this._space,
          this._hasScreenProfile || this._navigation3d?.freeCamera ? this._panLock === 'swipe' : undefined,
        );
        if (target) {
          // the plan follows the finger: swiping left brings the next one in
          // from the right, so the current one leaves to the left
          if (this._slideTo(target, dx < 0 ? 'left' : 'right')) {
            this._saveNav();
            this._suppressClick = true;
            setTimeout(() => (this._suppressClick = false), 0);
          }
        }
      }
    }
    this._stairsView.pointerUp(ev);
    if (this._modeEditor?.release(ev)) return;
    const drawingPress = this._drawingPanPointer === ev.pointerId && this._pointers.has(ev.pointerId);
    const drawMenu = drawingPress && ev.button === 2 && !this._suppressClick && !this._pinchStart
      && this._panLock === null && !!this._panStart
      && Math.abs(ev.clientX - this._panStart.sx) + Math.abs(ev.clientY - this._panStart.sy) <= CAMERA_DRAG_SLOP_PX;
    const rightClick = this._navigation3d && ev.button === 2 && this._freeDrag?.button === 2
      && this._pointers.has(ev.pointerId);
    const menuDevice = rightClick && !this._kiosk && !this._suppressClick && this._panLock === null
      ? this._nativeDeviceAt(ev.clientX, ev.clientY) ?? this._lampAt(ev) : undefined;
    if (rightClick) this._freeContextUntil = performance.now() + 500;
    if(this._mode==='view'&&this._pointers.size===1&&this._pointers.has(ev.pointerId)
      &&this._panLock==='pan'&&this._freeDrag?.button===0&&!this._pinchStart&&!this._touchSequenceMultitouch)
      this._plan3dHost?.releaseOrbit(ev.timeStamp);
    this._pointers.delete(ev.pointerId);
    if (this._pointers.size < 2) this._pinchStart = null;
    if (this._pointers.size === 0) {
      this._panStart = null;
      this._freeDrag=null;this._freePinch=null;
      this._panLock = null;
      // reset click suppression on the next tick (so that a click right after a pan does not fire)
      if (this._suppressClick) setTimeout(() => (this._suppressClick = false), 0);
    }
    if (this._pointers.size === 0 && !acceptedRoom) this._finishViewportGesture();
    if (sessionTap && sessionTouch.session === this._editorSessions.session) {
      // Consume the synthetic click for the tap handled here.
      this._touchClickGuard.interrupt();
      this._stageEl?.focus({ preventScroll: true });
      sessionTouch.session.pick(sessionTouch.target);
    }
    if (drawingPress) {
      // Decide on release even on platforms that send contextmenu on down.
      if (drawMenu) this._editorRuntime?.interaction.context(ev);
      else {
        const rect = this._stageEl?.getBoundingClientRect();
        if (rect && ev.clientX >= rect.left && ev.clientX < rect.right && ev.clientY >= rect.top && ev.clientY < rect.bottom) {
          this._modeEditor?.drawingMoved(ev);
        }
      }
    }
    if (menuDevice) {
      const target = this.renderRoot.querySelector(`.dev[data-id="${CSS.escape(menuDevice.id)}"]`);
      this._openViewDeviceMenuAt(menuDevice, target, ev.clientX, ev.clientY);
    }
  }

  private _clickRoom(r: RoomCfg): void {
    if (this._suppressClick || !r.area || !roomAreaAffordance({
      admin: this.hass?.user?.is_admin === true, writer: this._canEdit,
      kiosk: this._kiosk, plan: this._markup, view: this._mode === 'view',
    }).interactive) return;
    navigate('/config/areas/area/' + r.area);
  }

  private _roomLabelKey(ev: KeyboardEvent, roomId: string): void {
    if (this._mode !== 'view' || (ev.key !== 'Enter' && ev.key !== ' ')) return;
    ev.preventDefault();
    ev.stopPropagation();
    this._fitRoom(roomId);
  }

  private _pointerDown(ev: PointerEvent, d: DevItem): void {
    // Only View and the Devices editor own device input. In Background the
    // event must keep bubbling to the active decor tool; do not prevent it,
    // capture it or create a layout drag.
    if (!this._markersInteractive) return;
    if (ev.button !== 0) return; // context-menu input must not arm a drag or hold
    const picked = this._nativeDeviceForAction(ev, d);
    if (!picked) { ev.preventDefault(); return; }
    this._deviceDragRetirement.begin(ev.pointerId);
    if (this._mode === 'view' && ev.pointerType === 'touch' && this._touchSequenceMultitouch) return;
    d = this._nativeDeviceTarget(ev.currentTarget) ? picked : this._deviceHits.begin(
      this.renderRoot, this._renderDevices, this._space, ev, picked,
    );
    const markers = this._modeEditor?.markers;
    if (markers && !markers.selectDevice(d)) {
      this._deviceHits.cancel(ev.pointerId);
      ev.preventDefault(); ev.stopPropagation(); return;
    }
    if (this._mode === 'view') {
      // view: no drag, no capture — panning may start on an icon; only the
      // long-press timer runs (cancelled by stage movement)
      this._holdFired = false;
      const pointerId = ev.pointerId;
      const source = ev.currentTarget as Element | null;
      this._viewHold.arm(pointerId, () => {
        this._touchClickGuard.interrupt(pointerId);
        this._holdFired = true;
        this._interruptViewGesture(pointerId, source);
        this._infoCard = d;
      });
      return;
    }
    markers?.pressDevice(ev, d);
  }

  private _pointerMove(ev: PointerEvent, d: DevItem): DevItem | null {
    if (!this._markersInteractive) return null;
    d = this._deviceForPointerEvent(ev, d);
    this._modeEditor?.markers?.moveDevice(ev, d);
    return d;
  }

  private _pointerUp(ev: PointerEvent, d: DevItem): void {
    d = this._deviceForPointerEvent(ev, d);
    this._deviceHits.release(ev.pointerId);
    this._viewHold.cancel(ev.pointerId);
    this._modeEditor?.markers?.releaseDevice(ev, d);
  }

  private _pointerCancel(ev: PointerEvent, d: DevItem): void {
    this._viewHold.cancel(ev.pointerId);
    d = this._deviceForPointerEvent(ev, d);
    this._deviceHits.cancel(ev.pointerId);
    if (this._deviceDrag?.id !== d.id || this._deviceDrag.pointerId !== ev.pointerId) return;
    this._cancelDeviceDrag();
  }

  public _captureToast(): ToastCallback {
    const context = this._toastPresentation.captureContext();
    return (message, id) => this._showToast(message, id, context);
  }

  /** A deferred write belongs to its scheduling action, not the later flush. */
  private _debounceToast(work: (showToast: ToastCallback) => void, ms: number): Debounced<() => void> {
    const pending = debounce(work, ms);
    return Object.assign(() => pending(this._captureToast()), {
      flush: () => pending.flush(), cancel: () => pending.cancel(), pending: () => pending.pending(),
    });
  }

  private _showToast(msg: string, id = 'message', context?: ToastContext): void {
    if (!this.isConnected) return;
    context ??= this._toastPresentation.captureContext();
    // A toast supersedes transient explanatory surfaces in this card only.
    // Dialogs own their portal/overlay registry, so another card stays intact.
    (this._toastPresentation.resolveOwner(context)?.host as HpDialog | undefined)?.closeTransientOverlays('toast');
    this._toast = msg;
    this._toastPresentation.show(this._toast, id, 'message', context);
    clearTimeout(this._toastTimer);
    this._toastTimer = window.setTimeout(() => {
      this._toast = '';
      this._toastPresentation.clearMessage();
    }, TOAST_DURATION_MS);
  }

  private _renderDeviceResizeNotice(): TemplateResult | typeof nothing {
    if (this._mode !== 'view') return nothing;
    const status = this._deviceContacts?.resizeStatus;
    const label = status === 'baseline-lost' ? 'device.resize_baseline_lost'
      : status === 'limited' && this._deviceResizeNoticeSpace === this._space
        && this._deviceResizeNoticeTimer !== undefined ? 'device.resize_limited' : null;
    return label ? html`<div class="device-resize-status" data-hp="device-resize-status" role="status">
      ${this._t(label)}
    </div>` : nothing;
  }

  private _resetDeviceResizeNotice(): void {
    clearTimeout(this._deviceResizeNoticeTimer);
    this._deviceResizeNoticeTimer = undefined;
    this._deviceResizeNoticeSpace = null;
  }

  private _syncDeviceResizeNotice(): void {
    const space = this._deviceContacts?.resizeStatus === 'limited' ? this._space : null;
    if (space === this._deviceResizeNoticeSpace || (space !== null && this._mode !== 'view')) return;

    this._resetDeviceResizeNotice();
    if (space !== null) {
      // Keep the last notified space after expiry so ordinary updates don't restart the timer.
      this._deviceResizeNoticeSpace = space;
      this._deviceResizeNoticeTimer = window.setTimeout(() => {
        this._deviceResizeNoticeTimer = undefined;
        this.requestUpdate();
      }, TOAST_DURATION_MS);
      this.requestUpdate();
    }
  }

  /** Publish the instance-local input authority to nested shared controls. */
  private _syncPointerHoverTargets(): void {
    const enabled = this._pointerModality.hoverEnabled;
    for (const target of this.renderRoot.querySelectorAll<HTMLElement>(
      POINTER_HOVER_TARGET_SELECTOR,
    )) {
      target.toggleAttribute('data-pointer-hover', enabled);
    }
  }

  private _syncPointerHoverSubtree(node: Node): void {
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    const enabled = this._pointerModality.hoverEnabled;
    if (element.matches(POINTER_HOVER_TARGET_SELECTOR)) {
      element.toggleAttribute('data-pointer-hover', enabled);
    }
    for (const target of element.querySelectorAll<HTMLElement>(
      POINTER_HOVER_TARGET_SELECTOR,
    )) {
      target.toggleAttribute('data-pointer-hover', enabled);
    }
  }

  /** Remove visual state that can only be owned by a live mouse hover. */
  private _clearTransientHover(suspend = false): void {
    if (suspend) this._pointerModality.suspend();
    this._editorRuntime?._clearRoomFaceHover();
    this._liveRt?.clearDeviceFocus();
    this._deviceHits.hover(this.renderRoot, null);
    if (this._tip) this._tip = null;
    if (this._hoverRoom) this._hoverRoom = null;
    this._syncLiveHover();
  }

  /** The latest real pointer event, not a page-global first-touch latch, owns hover. */
  private _notePointer(ev: PointerEvent): void {
    const previous = this._pointerModality.modality;
    const modality = this._pointerModality.note(ev);
    if ((modality === 'touch' || modality === 'pen')
        && (previous !== modality || !!this._tip || !!this._hoverRoom)) {
      this._clearTransientHover();
    }
  }

  /**
   * Capture-phase guard for browser activations synthesized after touch gestures.
   *
   * `_suppressClick` covers a pan/pinch that the stage itself observed. The
   * contact set closes the other path: an interactive child is allowed to stop
   * pointer propagation, but it is not allowed to hide/navigate/toggle from one
   * finger of a two-finger gesture. The event-owned post-gesture barrier also
   * covers a delayed `click` or touch `contextmenu` after the final pointerup;
   * only a new pointerdown/keyboard event proves a new deliberate sequence.
   */
  private _guardTouchGesture(ev: Event): void {
    if(ev.type==='pointerdown'||ev.type==='keydown')this._plan3dHost?.stopCameraMotion(false);
    if((ev.type==='pointercancel'||ev.type==='lostpointercapture')&&this._pointers.has((ev as PointerEvent).pointerId))
      this._plan3dHost?.stopCameraMotion();
    if (this._viewRuntimes.deviceMenu.state === 'loading' && (ev.type === 'pointerdown' || ev.type === 'keydown')) ++this._viewDeviceMenuRequest;
    if (ev.type === 'keydown') this._deviceDragRetirement.key((ev as KeyboardEvent).key);
    if (this._editorSecondary?.handleOutsideDismiss(ev)) return;
    const rightMouseDown = ev.type === 'pointerdown' && (ev as PointerEvent).pointerType === 'mouse'
      && (ev as PointerEvent).button === 2;
    // A node consumes this down before pan, but it is still fresh physical
    // evidence that retires the previous touch compatibility tail.
    if (rightMouseDown) this._touchClickGuard.pointerDown((ev as PointerEvent).pointerId, 'mouse');
    if (ev.type === 'contextmenu' && this._navigation3d && (ev as MouseEvent).button === 2
      && sceneGestureFromPath(ev.composedPath())
      && (this._suppressClick || performance.now() < this._freeContextUntil || this._freeDrag?.button === 2)) {
      ev.preventDefault();ev.stopImmediatePropagation();return;
    }
    // Touch owns pinch compatibility before any node-menu activation.
    if (ev.type === 'contextmenu') {
      this._touchClickGuard.handleActivation(ev, this._suppressClick);
      if (ev.defaultPrevented) return;
    }
    const draftPress = ev.type === 'pointerdown' && this._editorRuntime?.properties.fields.draft;
    const pointer = ev as PointerEvent;
    const touch = pointer.pointerType === 'touch' &&
      (ev.type.startsWith('pointer') || ev.type === 'lostpointercapture');
    if (!touch && !draftPress && this._editorRuntime?.nodeMove?.guardEvent(ev)) return;
    if (ev.type === 'contextmenu' || this._touchClickGuard.handleActivation(ev, this._suppressClick)) return;
    this._notePointer(pointer);
    if (ev.type === 'pointercancel' || ev.type === 'lostpointercapture') {
      // Implicit capture loss AFTER an accepted up is not a cancelled tap.
      if (this._touchClickGuard.hasPointer(pointer.pointerId)) {
        this._clearPlanTapSequence();
        this._touchClickGuard.interrupt(pointer.pointerId);
      }
      this._viewHold.cancel(pointer.pointerId);
      // #813: a hold whose pointer lost its capture is no longer a hold.
      if (this._kioskHold.pointerId === pointer.pointerId) this._kioskHold.cancel();
    } else if (ev.type === 'pointerdown') this._planTaps.clearNonPlan(pointer);
    if (ev.type === 'pointerdown' && !rightMouseDown) this._touchClickGuard.pointerDown(
      pointer.pointerId, pointer.pointerType,
    );
    const wasMultitouch = ev.type === 'pointerup' || ev.type === 'pointercancel'
      || ev.type === 'lostpointercapture'
      ? this._touchClickGuard.pointerTerminal(pointer.pointerId, pointer.pointerType, ev.type) : false;
    if (pointer.pointerType !== 'touch') return;
    if (ev.type === 'pointerdown') {
      this._touchContacts.set(pointer.pointerId, {
        x: pointer.clientX,
        y: pointer.clientY,
        inStage: sceneGestureFromPath(pointer.composedPath())
          && !!(pointer.target as Element | null)?.closest?.('.stage'),
      });
      if (this._touchContacts.size >= 2) {
        const contacts = [...this._touchContacts.values()];
        const editor = this._editorRuntime;
        if (this._mode !== 'view' && editor && !this._vacFit && contacts.some(contact => contact.inStage)
            && !this._editorTouchNavigation) {
          // A child (including a wall node) may have captured the first press
          // and painted a preview. Roll it back before claiming either press.
          this._editorTouchNavigation = true;
          this._clearPlanTapSequence();
          this._roomPointer = null;
          this._bootSoftCancel();
          this._cancelCameraTransition(false, true);
          editor.cancelTouchPreviews();
          this._roofWindows.cancelTouchPreview();
          this._ledEditor?.cancelTouchPreview();
          if (this._deviceDrag) this._cancelDeviceDrag();
        }
        this._deviceHits.clearPointers();
        this._clearRoomFocus(true);
        this._clearTransientHover();
        this._viewHold.cancel();
        this._kioskHold.cancel();
        this._swipeStart = null;
        // Seed the same pinch in View and editors, including after child capture.
        if ((this._mode === 'view' || this._editorTouchNavigation) && !this._vacFit
            && contacts.every((contact) => contact.inStage)) {
          this._gestureStage = null;
          this._pointers = new Map([...this._touchContacts].map(([id, contact]) => [
            id, { x: contact.x, y: contact.y },
          ]));
          const [a, b] = contacts;
          this._pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this._zoom };
          this._rebaseSpatialPinch(a, b);
          this._panStart = null;
          this._panLock = null;
        } else if (this._vacFit) {
          this._pointers.clear();
          this._pinchStart = null;
          this._panStart = null;
          this._panLock = null;
        }
      }
      if (this._editorTouchNavigation && this._touchContacts.get(pointer.pointerId)?.inStage) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      } else if (!draftPress) {
        this._editorRuntime?.nodeMove?.guardEvent(ev);
      }
      return;
    }
    if (ev.type === 'pointermove') {
      const contact = this._touchContacts.get(pointer.pointerId);
      if (!contact) return;
      const next = { ...contact, x: pointer.clientX, y: pointer.clientY };
      this._touchContacts.set(pointer.pointerId, next);
      if (this._editorTouchNavigation && contact.inStage) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      } else if (this._editorRuntime?.nodeMove?.guardEvent(ev)) {
        return;
      }
      if (this._touchSequenceMultitouch && (this._mode === 'view' || this._editorTouchNavigation) && !this._vacFit && this._pinchStart
          && [...this._touchContacts.values()].every((item) => item.inStage)) {
        this._activateSafeDayCycleOutline(); this._pointers.set(pointer.pointerId, { x: pointer.clientX, y: pointer.clientY });
        const contacts = [...this._touchContacts.values()];
        const rect = contacts.length >= 2 && !this._cameraLocked ? this._measureGestureStage()?.rect : null;
        if (rect) {
          const [a, b] = contacts;
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (this._navigation3d && this._freePinch) {
            // A single native touch sample can deliver one pointermove per
            // finger. A partial sample turns a normal pan into a false pinch.
            if (!this._spatialPinchFrame) this._spatialPinchFrame =
              this.ownerDocument.defaultView?.requestAnimationFrame(() => this._flushSpatialPinch()) ?? 0;
            return;
          }
          const scale = dist / (this._pinchStart.dist || 1);
          this._zoomAt((a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top,
            this._pinchStart.zoom * scale);
          this._viewportGestureDirty = true;
          this._markPinchZoomDirty();
        }
      }
      return;
    }
    if (ev.type !== 'pointerup' && ev.type !== 'pointercancel'
        && ev.type !== 'lostpointercapture') return;
    const contact = this._touchContacts.get(pointer.pointerId);
    if (this._editorTouchNavigation && contact?.inStage) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      // Releasing a child's capture during the handoff does not lift the finger.
      if (ev.type === 'lostpointercapture') return;
    } else if (touch && this._editorRuntime?.nodeMove?.guardEvent(ev)) {
      if (ev.type !== 'lostpointercapture') this._touchContacts.delete(pointer.pointerId);
      return;
    }
    if (ev.type === 'pointerup' && this._spatialPinchFrame) this._flushSpatialPinch();
    else this._cancelSpatialPinchFrame();
    this._clearTransientHover();
    // Capture is routing, not a physical release (F84). Keep this contact so a
    // second finger cannot become a clean marker tap while the first is down.
    if (ev.type !== 'lostpointercapture') this._touchContacts.delete(pointer.pointerId);
    if (!this._touchContacts.size) this._editorTouchNavigation = false;
    if (wasMultitouch) {
      this._pointers.delete(pointer.pointerId);
      if (!this._vacFit && this._pointers.size >= 2) {
        const [a, b] = [...this._pointers.values()];
        this._pinchStart = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: this._zoom };
        this._rebaseSpatialPinch(a, b);
      } else {
        this._pinchStart = null;
      }
      if (this._pointers.size === 0) {
        this._freePinch = null;
        this._panStart = null;
        this._panLock = null;
        this._finishViewportGesture();
      }
    }
  }

  private _showTip(
    ev: PointerEvent,
    title: string,
    meta: string,
    lqi?: number | null,
    temp?: number | null,
    hum?: number | null,
    room = false,
    co2?: number | null,
  ): void {
    if (this._deferCameraHover(ev)) return;
    this._notePointer(ev);
    if (!this._pointerModality.hoverEnabled) return;
    if (this._drag || this._deviceDrag) return;
    if (room && this._liveRt?.deviceFocusActive()) return;
    this._tip = { x: ev.clientX, y: ev.clientY, title, meta, lqi, temp, hum, co2, room, source: 'pointer' };
    this._syncLiveHover();
  }

  /** Room pointer preflight stays authoritative even when its tooltip is off. */
  private _roomTipEnabledForPointer(ev: PointerEvent): boolean {
    if (this._mode !== 'view') return false;
    this._notePointer(ev);
    if (showRoomTooltipOf(this._settings)) return true;
    if (this._tip?.room) { this._tip = null; this._syncLiveHover(); }
    return false;
  }

  private _showRoomPointerTip(
    event: PointerEvent, room: RoomCfg, showLqi: ReturnType<typeof effectiveShowLqi>, area: () => string | null,
  ): void {
    if (!this._roomTipEnabledForPointer(event)) return;
    const size = area();
    this._showTip(event, room.name || this._t('room.unnamed'),
      size ? this._t('tip.area', { value: size }) : '', showLqi ? this._roomLqi(room.area) : null,
      this._roomTemp(room), this._roomHum(room), true, this._roomCo2(room));
  }

  private _setRoomHover(space: SpaceModel, room: RoomCfg): void {
    if (this._hoverRoom?.room === room && this._hoverRoom.space === space.id) return;
    this._hoverRoom = { space: space.id, room };
    this._syncLiveHover();
  }

  private _clearSpatialRoomHover(): void {
    if (!this._hoverRoom && !this._tip?.room) return;
    this._hoverRoom = null;
    if (this._tip?.room) this._tip = null;
    this._syncLiveHover();
  }

  private _moveSpatialRoomHover(event: PointerEvent): void {
    if (this._deferCameraHover(event)) return;
    this._notePointer(event);
    if (!this._pointerModality.hoverEnabled) return;
    const point = this._plan3dHost?.pointOnSection(event.clientX, event.clientY);
    const space = point && this._spaceModel();
    const room = point && space && this._roomInSection(space, [...point]);
    if (!room || !space) { this._clearSpatialRoomHover(); return; }
    this._setRoomHover(space, room);
    const showLqi = effectiveShowLqi(this._settings, this._spaceDisplayForRender().showLqi, this._config?.show_signal);
    this._showRoomPointerTip(event, room, showLqi, () => this._roomArea(room));
  }

  private _nativeStairAt(event: { clientX: number; clientY: number }): string | undefined {
    if (this._mode !== 'view' || !this._plan3dPresentation?.world.stairs?.length) return;
    const hit = this._plan3dHost?.pickPaintedDevice(event.clientX, event.clientY);
    return hit?.startsWith('stair:') ? hit.slice(6) : undefined;
  }

  private _planGestureOwner(event: {
    clientX: number; clientY: number; pointerType: string; composedPath(): readonly unknown[];
  }) {
    const path = event.composedPath();
    if (this._mode !== 'view') {
      if (!sceneGestureFromPath(path)) return { kind: 'interactive' } as const;
      const owner = planGestureOwnerFromPath(path, true);
      if (owner.kind !== 'background' && owner.kind !== 'room') return owner;
      if (this._mode === 'plan' && this._doubleFitEnabled && this._editorRuntime?.planSelectionOwnsPoint(event))
        return { kind: 'interactive' } as const;
      return { kind: 'background' } as const;
    }
    if (!this._plan3dPresentation) return planGestureOwnerFromPath(path);
    if (this._nativeStairAt(event)) return { kind: 'interactive' } as const;
    // Native lamps and the expanded ribbon target can sit over a room without a DOM control.
    if (sceneGestureFromPath(path) && (this._lampAt(event) || this._nativeRibbonDeviceAt(event)))
      return { kind: 'interactive' } as const;
    return planGestureOwnerAtSection(path, () => {
      const point = this._plan3dHost?.pointOnSection(event.clientX, event.clientY);
      const space = point && this._spaceModel();
      if (!point || !space) return undefined;
      return this._roomInSection(space, [...point])?.id || null;
    }, () => {
      const picked = this._plan3dHost?.pick(event.clientX, event.clientY);
      return !!picked && (this._spatial.isEmbeddedControlPick(picked)
        || this._renderDevices.some(device => device.id === picked && device.space === this._space));
    });
  }

  private _spatialRoomHoverAccent = '#039be5';
  private _spatialRoomHoverAccentInputs: readonly unknown[] | null = null;

  /** Sample computed color during hover input or after the card commits. */
  private _syncSpatialRoomHoverAccent(): boolean {
    const inputs = [this.ownerDocument, this._stageEl, this._presentation.themes, this.hass?.selectedTheme,
      this.getAttribute('style'), this.className];
    const previous = this._spatialRoomHoverAccentInputs;
    if (previous && inputs.every((input, index) => input === previous[index])) return false;
    this._spatialRoomHoverAccentInputs = inputs;
    const accent = this._cssColor('var(--hp-accent, var(--primary-color, #039be5))', '#039be5');
    if (this._spatialRoomHoverAccent === accent) return false;
    this._spatialRoomHoverAccent = accent;
    return true;
  }

  private _spatialRoomHoverPaint(paths: { fillD: string; outlineD: string } | null, bounds: FrameRect) {
    return paths ? { ...paths, bounds, accent: this._spatialRoomHoverAccent } : undefined;
  }

  private _presentSpatialRoomHover(paths: { fillD: string; outlineD: string } | null): void {
    const scene = this._plan3dPresentation;
    if (!paths) this._spatialRoomHoverAccentInputs = null;
    if (!scene || this._mode !== 'view') return;
    if (paths) this._syncSpatialRoomHoverAccent();
    this._plan3dHost?.presentRoomHover(this._spatialRoomHoverPaint(paths, scene.content));
  }

  // ================= ROOM MARKUP EDITOR =================

  private readonly _snapPreference = new SnapPreference(() => this.ownerDocument.defaultView?.localStorage);

  private get _snapCm(): number {
    return this._snapPreference.read(this.planHost.environment.userId ?? '', this._imperial);
  }

  private get _snapPitch(): number {
    return this._snapCm * RENDER_UNITS_PER_CM;
  }

  private _showSnapStep(mode: HouseplanMode): boolean {
    return mode !== 'view' && !this._kiosk && this._canEdit;
  }

  private _renderSnapStep() {
    if (!this._showSnapStep(this._mode)) return nothing;
    const options = snapOptions(this._imperial, {
      mm: this._t('snap.mm'), cm: this._t('wallthick.unit_cm'), m: this._t('snap.m'),
    });
    const label = this._t('title.snap_step');
    const cm = this._snapCm;
    return html`<hp-settings-select class=${SNAP_STEP_CONTROL_CLASS} variant="header" fit-options label-tooltip>
      <select data-hp="field" data-field="snap-step" aria-label=${label} .value=${String(cm)}
        @change=${(e: Event) => {
          this._snapPreference.set(this.planHost.environment.userId ?? '', this._imperial,
            Number((e.currentTarget as HTMLSelectElement).value));
          this._clearPlanSnapHover();
          this.requestUpdate();
        }}>
        ${options.map(o => html`<option value=${String(o.cm)} ?selected=${o.cm === cm}>${o.label}</option>`)}
      </select>
    </hp-settings-select>`;
  }

  private get _gridPitch(): number {
    // NORM_W / GRID_N and nothing else. The infinite canvas did NOT touch this
    // (docs/CANVAS.md §9): the step is the same for every plan, at every zoom,
    // whatever the content frame happens to be — so no existing plan's nodes
    // ever moved out from under it.
    return GRID_PITCH;
  }

  /** Human-readable length of a segment (render units) using the HA unit system. */
  private _fmtLen(a: number[], b: number[]): string {
    const cm = segmentCm(a, b);
    return formatLength(cm, this.planHost.environment.units.length === 'mi');
  }

  private get _viewPlanPair() {
    return this._viewProjection.read(this._serverCfg, this._layout, this._cfgEpoch);
  }

  private get _renderLayout(): DeviceLayout {
    return this._mode === 'view' && this._norm ? this._viewPlanPair.layout : this._layout;
  }

  private get _curSpaceCfg(): any {
    // HP-1550-01: while a resize drag is live, every render-path reader sees
    // the preview overlay; _writeConfig deliberately reads _serverCfg instead,
    // so a queued write can never pick the preview up.
    const pv = this._resize?.preview;
    const space = pv && pv.space === this._space ? pv.sp
      : this._renderCfg?.spaces.find((s: any) => s.id === this._space);
    return space ? annotateSpaceGraphOpeningRuns(space) : space;
  }

  /** The config AS RENDERED: _serverCfg with the live resize preview substituted in. */
  private get _renderCfg(): ServerConfig | null {
    if (this._mode === 'view' && this._norm) return this._viewPlanPair.config;
    const pv = this._resize?.preview;
    if (!pv || !this._serverCfg) return this._serverCfg;
    return {
      ...this._serverCfg,
      spaces: this._serverCfg.spaces.map((s: any) => (s.id === pv.space ? pv.sp : s)),
    };
  }

  private get _spaceH(): number {
    return NORM_W; // square canvas
  }

  /**
   * Walls of the current space in render units — DERIVED from the room outlines.
   * There is no standalone "line" entity: every wall belongs to a closed room, and a
   * wall shared with a neighbour survives deleting either room (the other still yields it).
   */
  private get _segments(): number[][] {
    const sp = this._curSpaceCfg;
    const H = this._spaceH;
    return roomEdges(sp?.rooms || []).map((s) => [s[0] * NORM_W, s[1] * H, s[2] * NORM_W, s[3] * H]);
  }

  private _savedNav(): { space?: string } | null {
    if (this._hasFixedFloor) return null;
    try {
      return JSON.parse(localStorage.getItem(LS_NAV) || 'null');
    } catch {
      return null;
    }
  }

  private _saveNav(): void {
    if (this._hasFixedFloor) return;
    try {
      // Writing on every mode/space change also migrates legacy
      // `{ space, mode }` records by dropping their obsolete editor field.
      localStorage.setItem(LS_NAV, JSON.stringify({ space: this._space }));
    } catch {
      /* private mode etc. */
    }
  }

  /** Retire presentation-owned UI without invalidating authoritative data. */
  private _retireRouteDialogs(): void {
    this._cancelDangerConfirm();
    this._tapConfirm = null; this._openingInfo = null; this._openingInfoSpace = null;
    this._closeInfoCard(); this._kioskDialog = false; this._pdfDialog = false;
    this._spaceDialog = null; this._importDialog = null;
    this._objectSearch = null;
    ++this._objectNavigation;
    this._editorRuntime?._retireRouteDialogs();
  }

  /**
   * A route change is a real departure from the card, unlike a same-route
   * Lovelace remount. End the editing session before its old warm slot can be
   * adopted on return. Space remains persisted; editor mode, selections,
   * dialogs and editor viewport do not.
   */
  private _leaveCardRoute(): void {
    if (this._routeDepartureHandled) return;
    this._routeDepartureHandled = true;
    this._coordinateLock.leaveRoute();
    this._viewRuntimes.disconnect();
    this._pageVisibility({kind:'hidden',token:0,at:Date.now(),hiddenFor:0,long:false});
    this._cancelPendingWarmMode();
    this._configReloadAuthority.invalidateLifecycle();
    this._read.invalidate(); this._loading = false;
    this._summary?.leaveRoute();
    this._clearRoomFocus(true); this._cancelDangerConfirm();
    // The destination page cannot display this decorative transition and may
    // disconnect us before its first measured frame. Commit View atomically so
    // the warm tombstone never records an editor camera under `mode: view`.
    if (this._mode !== 'view') this._setMode('view', false);
    this._pendingNavMode = null; this._warmRevivePending = false; // the slot is sealed below
    this._geometryHistory.clear();
    this._activeWallChainId = null;
    this._wallChainSegmentCms = [];
    this._closingWallCm = null;
    this._drawWallField = null;
    // Route departure does not reset the browser-local display preference.

    this._retireRouteDialogs();

    // `_warmPatch()` intentionally refuses to write under a different path,
    // because warmBootKey already belongs to the route we just left. Seal the
    // owned slot directly with the safe return state and discard its painted
    // editor fingerprint; a later instance may still reuse settled dimensions
    // and device metadata, but never the editor or its draft.
    const slot = this._warmSlot;
    if (slot?.owner === this._warmGen) {
      slot.vp = this._warmViewportState();
      slot.dlg = null;
      slot.frameFingerprint = '';
      clearTimeout(slot.evict);
      slot.evict = 0;
    }
    this._saveNav();
  }

  private _setMode(mode: 'view' | 'plan' | 'devices' | 'decor', animate = true, warm = false,
    onEntered?: { request: number; run: () => void }): void {
    if (onEntered && onEntered.request !== this._editorModeRequest) return;
    if (this._editorSessions.deferMode(() => this._setMode(mode, animate, warm, onEntered))) return;
    if (!warm && !onEntered) this._retirePendingWarmObjectAddress(this._space);
    if (!warm) this._cancelPendingWarmMode();
    if (mode !== 'view' && (!this._canEdit || this._kiosk)) return;
    if (mode !== 'view' && (!this._ensureFloorPreparation() || !this._loadOk)) {
      const pending = onEntered && { ...onEntered, request: this._editorModeRequest };
      this._floorPendingMode = { mode, animate, warm,
        ...(pending && { resume: () => this._setMode(mode, animate, warm, pending) }) };
      if (!warm) this._retryFloorPreparation();
      return;
    }
    this._floorPendingMode = null;
    if (mode === 'devices' && !hasMarkers(this.planHost.capabilities)) return;
    if (!this._editorRuntime) {
      if (mode !== 'view') void this._requestMode(mode, animate);
      return;
    }
    if (mode !== this._mode) {
      this._rotationMotion.cancel();
      this._stairsView.clearArrival();
      ++this._viewDeviceMenuRequest;
      this._clearRoomFocus(true);
      this._cancelDangerConfirm();
      this._resetDeviceHitState();
      this._clearTransientHover(true);
    }
    this._editorRuntime.stairs.beforeModeChange(mode); this._editorRuntime._setMode(mode, animate);
    this._editorRuntime.stairs.afterModeChange(); this._stairsView.clearGesture();
    if (this._mode === mode) onEntered?.run();
  }

  /** Prime the Draw thickness field to 15 cm once per Plan session. */
  private _primeDrawWallField(): void {
    return this._editorRuntimeOrThrow()._primeDrawWallField();
  }

  private get _drawWallFieldValue(): string {
    if (this._drawWallField === null) {
      return cmToField(DRAW_WALL_DEFAULT_CM, this._imperial);
    }
    return this._drawWallField;
  }

  private get _drawWallCm(): number | null {
    const raw = strictNumber(this._drawWallFieldValue);
    if (raw == null || raw < 0) return null;
    const cm = this._imperial ? raw * 2.54 : raw;
    const max = this._tool === 'column' ? COLUMN_MAX_CM : 100;
    const min = this._tool === 'column' ? 1 : 0;
    return cm >= min && cm <= max ? cm : null;
  }

  private get _drawWallMaxCm(): number {
    return this._tool === 'column' ? COLUMN_MAX_CM : 100;
  }

  /**
   * Finish the active Walls chain because the user changed tool/mode/space.
   * Every finished segment is already an ordinary selectable partition;
   * finishing only clears the session-only chain state.
   */

  private _finishWallChain(): boolean {
    return this._editorRuntimeOrThrow()._finishWallChain();
  }

  /** One transition gate for Plan toolbar tools. */
  private _activateMarkupTool(tool: MarkupTool): void {
    return this._editorRuntimeOrThrow()._activateMarkupTool(tool);
  }

  private _svgPoint(ev: MouseEvent): number[] {
    return this._editorRuntimeOrThrow()._svgPoint(ev);
  }

  /**
   * THE snap (docs/CANVAS.md §9). Every editor gesture that produces a plan
   * coordinate goes through here, so "strictly on the grid" is one function
   * and not a habit. No modifier bypasses it. The canvas clamp rides along: there are no edges
   * to bump into any more, only the ±5000 the backend refuses to store.
   */
  private _snap(p: number[]): number[] {
    return this._editorRuntimeOrThrow()._snap(p);
  }

  /** Static presentation axes shared by the overlay and its hit resolver. */
  private _planSnapGeometrySnapshot(): { key: string; value: PlanSnapGeometry } {
    return this._editorRuntimeOrThrow()._planSnapGeometrySnapshot();
  }

  /**
   * Room-face topology deliberately ignores door/window/gate/passage slots:
   * an opening cuts masonry but does not remove the owning wall from a room
   * contour (#185). A zero-thickness wall also remains topology (#306).
   * Keeping this snapshot separate preserves the established face contract.
   */
  private _planStructuralGeometrySnapshot(): { key: string; value: PlanSnapGeometry } {
    return this._editorRuntimeOrThrow()._planStructuralGeometrySnapshot();
  }

  private _planSnapContextKey(geometryKey: string): string {
    return this._editorRuntimeOrThrow()._planSnapContextKey(geometryKey);
  }

  private _resolvePlanDrawPoint(
    raw: number[], lock45: boolean,
  ): {
    point: number[]; candidate: PlanSnapCandidate | null;
    conflicts: PlanSnapEndpoint[]; ambiguous: boolean; contextKey: string;
  } {
    return this._editorRuntimeOrThrow()._resolvePlanDrawPoint(raw, lock45);
  }

  private get _activePlanSnapCandidate(): PlanSnapCandidate | null {
    if (!this._markup || this._tool !== 'draw') return null;
    const hover = this._planSnapHover;
    if (!hover) return null;
    const snapshot = this._planSnapGeometrySnapshot();
    return hover.contextKey === this._planSnapContextKey(snapshot.key) ? hover.candidate : null;
  }

  private get _activePlanSnapConflicts(): PlanSnapEndpoint[] {
    if (!this._markup || this._tool !== 'draw') return [];
    const hover = this._planSnapHover;
    if (!hover) return [];
    const snapshot = this._planSnapGeometrySnapshot();
    return hover.contextKey === this._planSnapContextKey(snapshot.key) ? hover.conflicts : [];
  }

  private _clearPlanSnapHover(clearCursor = true): void {
    if (!this._editorRuntime) {
      this._planSnapHover = null;
      if (clearCursor) this._cursorPt = null;
      return;
    }
    return this._editorRuntimeOrThrow()._clearPlanSnapHover(clearCursor);
  }

  private _samePt(a: readonly number[], b: readonly number[]): boolean {
    return samePoint(a, b);
  }

  /**
   * Room-boundary walls are derived from rooms, so the legacy per-space
   * `segments` array is dead weight. Independent walls live in the typed
   * `partitions` collection and must never be confused with that legacy field.
   */
  /**
   * Config writes are serialized (HP-1454-03).
   *
   * The debounce only spaced out the *starts*. If a write took longer than
   * 500 ms — a busy instance, a slow link — the next edit went out with the
   * same `expected_rev`, the server accepted the first and rejected the second
   * as a conflict, and the conflict handler reloaded the server copy over the
   * local one. The user's second edit was gone, with a toast that blamed
   * another window when there was none.
   *
   * One chain, one write in flight. A write always reads `_serverCfg` at the
   * moment it runs, so edits made while another write was out are carried by
   * the next one, with the revision that write returned.
   */
  private _writesPending = 0;
  private _writeChain: Promise<void> = Promise.resolve();

  /** Revalidate the synchronous rollback after every write already queued. */
  private async _reloadRejectedPhysicalWrite(showToast = this._captureToast()): Promise<void> {
    return this._editorRuntimeOrThrow()._reloadRejectedPhysicalWrite(showToast);
  }

  /** A config write is in flight — the card must not adopt a server revision. */
  private get _cfgWriting(): boolean {
    return this._writesPending > 0;
  }

  /**
   * The sole frontend config transport.  Keeping the final canonicalization at
   * this boundary makes View-owned metadata writes and strict editor writes
   * converge on the same payload contract without making View load the editor.
   */
  private async _sendConfigCandidate(candidate: ServerConfig, contactLayout?:DeviceLayout, acknowledgementCurrent?:()=>boolean,
    roomLabels?: Record<string, DeviceLayout[string] | null>): Promise<void> {
    if (Number(candidate.model_version || 0) >= 11 && this._haPlanGraphApi !== 1)
      throw Object.assign(new Error('wall_model_client_outdated'), { code: 'wall_model_client_outdated' });
    if (roomLabels && this._haRoomLabelLayoutApi !== 1)
      throw Object.assign(new Error('wall_model_client_outdated'), { code: 'wall_model_client_outdated' });
    const isCurrent = this._configWriteGuard();
    if (!isCurrent() || !this._loadOk) throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
    const canonicalCandidate = canonicalizeConfigWrite(candidate);
    const expectedRev = this._cfgRev;
    const accepted = this._adoption.snapshot(null)?.config;
    const graph_change = Number(canonicalCandidate.model_version) === 11 && Number(accepted?.model_version || 0) < 11
      ? (await import('./graph-write-change')).legacyGraphWriteChange(accepted, canonicalCandidate, this._haGraphChangeApi===2?2:1) : undefined;
    const recheck = this._pausedCoordinateSaves?.ready;
    if (recheck) await recheck;
    if (!isCurrent()) throw Object.assign(new Error('config authority changed'), {code:'context-changed'});
    const finish=contactLayout || roomLabels ? this._layoutIO.begin():()=>undefined;
    const layoutBeforeSend = structuredClone(this._layout);
    try {
      const writeHass = this.planHost;
      const response = await sendHouseplanWrite<any>(writeHass, {
        type: 'houseplan/config/set', config: canonicalCandidate, expected_rev: expectedRev,
        ...(this._haOpeningFeaturesApi ? { opening_features_api: this._haOpeningFeaturesApi } : {}),
        ...(this._haSceneHeightsApi === 1
          ? { scene_heights_api: this._haOpeningSpanHeightApi === 1 ? 3 : this._haOpeningHeightDefaultsApi === 1 ? 2 : 1 } : {}),
        ...(this._haModelAssetsApi === 1 ? { model_assets_api: 1 } : {}),
        ...(this._haCoordinateApi === 1 ? { coordinate_api: 1 } : {}),
        ...(this._haPlanLightingApi === 1 ? { plan_lighting_api: 1 } : {}),
        ...(this._haSurfaceFinishApi === 1 ? { surface_finish_api: 1 } : {}),
        ...(this._haFurnitureWorkstationApi ? { furniture_workstation_api: this._haFurnitureWorkstationApi } : {}),
        ...(graph_change ? {graph_change} : {}),
        ...(contactLayout?{contact_layout:contactLayout}:{}),
        ...(roomLabels?{room_label_layout:roomLabels}:{}),
        ...(contactLayout || roomLabels ? {expected_layout_rev:this._layoutRev}:{}),
      }, { isCurrent: () => isCurrent()
        && (!acknowledgementCurrent || acknowledgementCurrent()) });
      if (!isCurrent() || acknowledgementCurrent && !acknowledgementCurrent()) throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
      this._adoption.acceptConfigWrite(canonicalCandidate, response);
      for (const [id, position] of Object.entries((response as {layout_changes?:Record<string,DeviceLayout[string]|null>})?.layout_changes || {})) {
        // A later local edit owns its fresh draft, while the accepted cache still
        // records the exact position/deletion confirmed by this older response.
        if (contentFingerprint(this._layout[id] ?? null) === contentFingerprint(layoutBeforeSend[id] ?? null)) {
          const next = { ...this._layout };
          if (position === null) delete next[id]; else next[id] = structuredClone(position);
          this._layout = next;
        }
        this._adoption.acceptLayoutPosition(id, position, response?.layout_rev);
      }
      if(contactLayout)for(const [id,pos] of Object.entries((response as {contact_layout?:DeviceLayout})?.contact_layout??{})) {
        this._previewDevicePlacement(id,pos);
        this._adoption.acceptLayoutPosition(id,pos,(response as {layout_rev?:number}).layout_rev);
      }
      if(contactLayout || response?.layout_changes)this._adoption.refreshLayoutFingerprint();
      this._cacheSnapshot();
      // The server settled a lamp link this write got wrong; its plan is the truth.
      if ((response as { light_models?: { changed?: number } })?.light_models?.changed) void this._reloadConfigOnly(true);
    } finally {finish();}
  }

  public _configWriteGuard(pendingOnly = false): () => boolean {
    const claim = this._configWriteContext.claim();
    const coordinates = this._coordinateWritesAllowed;
    return () => pendingOnly ? this._configWriteContext.owns(claim)
      : coordinates && this._coordinateWritesAllowed && this._configWriteContext.current(claim, this.planHost);
  }

  private _writeConfig(attempt: OptimisticAttempt<ServerConfig> | null = null, showToast = this._captureToast()): Promise<void> {
    if (this._editorRuntime) return this._editorRuntime._writeConfig(attempt, undefined, undefined, showToast);
    // Registry discovery may update shared metadata while the card is still
    // display-only. Persist that small View-owned mutation without pulling in
    // the editor runtime; strict physical-write validation is impossible here
    // because such writes can only be created by an installed editor.
    this._writesPending++;
    const isCurrent = this._configWriteGuard();
    const ownsPending = this._configWriteGuard(true);
    this._writeChain = enqueueSerializedWrite(this._writeChain, async () => {
      const recheck = this._coordinateWriteBarrier();
      if (recheck) await recheck;
      if (!isCurrent()) throw Object.assign(new Error('config authority changed'), { code: 'context-changed' });
      if (!this._serverCfg) return;
      const candidate = canonicalizeConfigWrite(this._serverCfg);
      if (attempt && contentFingerprint(this._serverCfg) === attempt.attemptedFingerprint)
        Object.assign(attempt, { revision: this._cfgRev, attempted: candidate, attemptedFingerprint: contentFingerprint(candidate) });
      this._adoption.stageConfigCandidate(candidate);
      await this._sendConfigCandidate(candidate);
    });
    const mine = this._writeChain.finally(() => { if (ownsPending()) this._writesPending--; });
    return mine;
  }

  /**
   * Every mutation path ends here, so this is the one place that can invalidate
   * the geometry caches synchronously. The WRITE stays debounced; the epoch bump
   * must not be (audit L1: a bump inside the debounce arrives 500 ms after the
   * render that needed it, and the plan renders stale geometry).
   */
  private _saveConfig(): void {
    if (this._coordinateLock.holdSave('config')) {
      this._cfgEpoch++;
      return;
    }
    if (!this._coordinateWritesAllowed) return;
    this._cfgEpoch++;
    this._saveConfigDebounced();
  }

  /** Deep, immutable geometry state from the real config (never Resize preview). */
  private _geometrySnapshotFromConfig(config: any, spaceId: string): SpaceGeometryState | null {
    return this._editorRuntimeOrThrow()._geometrySnapshotFromConfig(config, spaceId);
  }

  private _geometrySnapshot(spaceId = this._space): SpaceGeometryState | null {
    return this._editorRuntimeOrThrow()._geometrySnapshot(spaceId);
  }

  /** Finish one geometry transaction and invalidate the redo branch. */
  private _recordGeometry(name: string, before: SpaceGeometryState | null): void {
    return this._editorRuntimeOrThrow()._recordGeometry(name, before);
  }

  /** #329 П1-П5 over one space. Pure input, no side effects. */
  private _junctionLimitViolations(config: unknown, spaceId: string,
    sharedGeometry?: JunctionSharedGeometry | null,
    roomIds?: ReadonlySet<string>): JunctionLimitViolation[] {
    return this._editorRuntimeOrThrow()._junctionLimitViolations(config, spaceId, sharedGeometry, roomIds);
  }

  /** #329: violations this write would ADD; inherited ones stay untouched. */
  private _junctionLimitsIntroduced(
    candidate: ServerConfig, previousConfig: ServerConfig, spaceId: string,
  ): JunctionLimitViolation[] {
    return this._editorRuntimeOrThrow()._junctionLimitsIntroduced(candidate, previousConfig, spaceId);
  }

  private _commitPhysicalGeometry(
    name: string,
    before: SpaceGeometryState | null,
    additionalAuthoredPoints: readonly (readonly number[])[] = [],
  ): boolean {
    return this._editorRuntimeOrThrow()._commitPhysicalGeometry(name, before, additionalAuthoredPoints);
  }

  /** Drop every transient gesture before replacing committed geometry. */
  private _clearGeometryGesture(): void {
    if (!this._editorRuntime) {
      // Empty-install onboarding is intentionally independent from the editor
      // chunk.  Before that chunk exists there can be no live editor gesture,
      // but warm state may still carry inert draft fields: clear them eagerly
      // so the empty-state reset never pulls editor code into View.
      this._path = [];
      this._planSnapHover = null;
      this._cursorPt = null;
      this._openingHoverCandidate = null;
      this._openingJambBlockCm = null;
      this._openingPreset = null;
      this._openingRebindId = null;
      this._mergeSel = null;
      this._mergeDialog = null;
      this._splitSel = null;
      this._pendingSplit = null;
      this._wallFaceBatch = null;
      this._wallRepairDiagnostic = null;
      this._roomDeleteDialog = null;
      this._wallDialog = null;
      this._physicalDialog = null;
      this._physicalSel = null;
      this._activeWallChainId = null;
      this._wallChainSegmentCms = [];
      this._closingWallCm = null;
      this._openingDialog = null;
      this._resize?.reset();
      this._decorDraft = null;
      this._decorMove = null;
      this._dtDrag = null;
      this._stairsView.clearGesture();
      return;
    }
    this._editorRuntime.stairs.clearGesture();
    return this._editorRuntimeOrThrow()._clearGeometryGesture();
  }

  /** Browser/OS cancellation is an aborted transaction, never a commit. */
  private _stagePointerCancel(ev: PointerEvent): void {
    this._editorSessions.pointerCancel(ev.pointerId);
    if (this._pointers.has(ev.pointerId)) this._navigation3d?.stopCameraMotion();
    this._freeDrag = null;
    if (this._pointers.size < 2) this._freePinch = null;
    this._kioskHold.cancel(); // #813: the cold kiosk has no editor runtime to clear it
    this._deviceHits.cancel(ev.pointerId);
    this._flushHa();
    this._editorRuntime?._cancelPointerMove('markup-hover');
    if (this._roomPointer?.pointerId === ev.pointerId) this._roomPointer = null;
    this._clearPlanTapSequence();
    this._stairsView.pointerCancel(ev);
    if (this._editorRuntime?.stairs.pointerCancel(ev)) return;
    if (this._editorRuntime) return this._editorRuntime._stagePointerCancel(ev);
    this._pointers.delete(ev.pointerId);
    if (this._pointers.size < 2) this._pinchStart = null;
    if (this._pointers.size === 0) {
      this._panStart = null;
      this._panLock = null;
      this._swipeStart = null;
      // Keep the compatibility click from this cancelled pointer blocked, but
      // do not poison the next deliberate gesture indefinitely.
      if (this._suppressClick) setTimeout(() => (this._suppressClick = false), 0);
    }
    if (this._pointers.size === 0) this._finishViewportGesture();
  }

  private _saveConfigDebounced = this._debounceToast((showToast) => {
    if (this._coordinateLock.holdSave('config')) return;
    if (!this._serverCfg || !this._coordinateWritesAllowed) return;
    this._writeConfig(null, showToast).catch((e: any) => {
      const physicalRollback = e?.physicalGeometryRolledBack === true;
      if (e?.code === 'geometry-unsafe' || isGeometryCleanupRefusal(e)) {
        return; // already answered: the unsafe-geometry toast, or the #842 K3 question
      } else if (e?.code === 'wall_model_client_outdated') {
        showToast(this._t('toast.wall_model_client_outdated'), 'toast.wall_model_client_outdated');
      } else if (e?.code === 'conflict') {
        // a real one now: another window wrote between our read and our write
        showToast(this._t('toast.conflict'), 'toast.conflict');
        if (!physicalRollback) {
          recoverConfigWriteConflict(this._editorRuntime, () => this._reloadConfigOnly(true));
        }
      } else {
        showToast(this._t('toast.cfg_save_failed', { err: this._errText(e) }), 'toast.cfg_save_failed');
      }
      if (physicalRollback) void this._reloadRejectedPhysicalWrite(showToast);
    });
  }, 500);

  /**
   * The room that strictly contains p. Being ON a wall does not count: neighbouring
   * rooms share walls, so new vertices legitimately land on existing outlines.
   */
  private _roomAt(p: number[]): RoomCfg | undefined {
    return this._editorRuntimeOrThrow()._roomAt(p);
  }

  /** The first existing room the outline would overlap (rooms must not overlap). */
  private _overlapRoom(verts: number[][]): RoomCfg | undefined {
    return this._editorRuntimeOrThrow()._overlapRoom(verts);
  }

  private _pointInRoom(p: number[], r: RoomCfg): boolean {
    if (r.poly) return pointInPolygon(p, r.poly);
    return r.x != null && p[0] >= r.x && p[0] <= r.x + r.w!
      && p[1] >= r.y! && p[1] <= r.y! + r.h!;
  }

  private _markupClick(ev: MouseEvent): void {
    if (!sceneGestureFromPath(ev.composedPath())) return;
    const session = this._editorSessions.session;
    if (session) {
      if (this._suppressClick || !this._editorSessions.acceptsInput) return;
      this._stageEl?.focus({ preventScroll: true });
      session.pick(session.hit(ev));
      return;
    }
    if (!this._editorRuntime) return;
    // A stationary press still hits the unsaved-changes guard. A pan never
    // attempts to select, place, or clear an object on release.
    const fields = this._editorRuntime.properties.fields;
    if (fields.draft) {
      // Only a camera press captures to the stage. A click bubbling from
      // the selected decor after a draft move belongs to that object.
      if (!this._suppressClick && ev.target === ev.currentTarget && fields.guard()) this.requestUpdate();
      return;
    }
    if (this._roofWindows.click(ev)) return;
    return this._editorRuntime._markupClick(ev);
  }

  /** Detect click-induced faces and open a mutation-free decision queue. */
  private _offerWallFaces(
    beforePath: number[][],
    addedSegmentIndex = this._path.length - 2,
    beforeGraphSources?: WallGraphSourceSegment[],
  ): void {
    return this._editorRuntimeOrThrow()._offerWallFaces(beforePath, addedSegmentIndex, beforeGraphSources);
  }

  /** Offer the smallest unoccupied exact face under an idle Walls click. */
  private _offerExistingWallFace(raw: number[]): boolean {
    return this._editorRuntimeOrThrow()._offerExistingWallFace(raw);
  }

  private _columnClick(raw: number[]): void {
    return this._editorRuntimeOrThrow()._columnClick(raw);
  }

  private _openPhysicalDialog(
    kind: 'partition' | 'column', id: string,
  ): void {
    return this._editorRuntimeOrThrow()._openPhysicalDialog(kind, id);
  }

  private _confirmPartitionDelete = (): void => {
    return this._editorRuntimeOrThrow()._confirmPartitionDelete();
  }

  // ================= room resize tool (docs/RESIZE.md) =================

  /** Rooms of the current space as render-unit polygons (legacy rects converted). */
  private _rszRooms(): { id: string; poly: number[][]; wall_ids?: string[] }[] {
    return this._editorRuntimeOrThrow()._rszRooms();
  }

  private _rszResolution(
    roomId: string, edge: number, renderSnapshot?: string,
  ): SafeResizeResolution {
    return this._editorRuntimeOrThrow()._rszResolution(roomId, edge, renderSnapshot);
  }

  private _rszSnapshot(): string {
    return this._editorRuntimeOrThrow()._rszSnapshot();
  }

  /** Publish one controller-accepted preview and retain its validated masonry pass. */
  private _rszAcceptPreview(
    preview: ResizePreview | null, wallGeometry: ResizeWallArtifact | null,
  ): void {
    return this._editorRuntimeOrThrow()._rszAcceptPreview(preview, wallGeometry);
  }

  private _rszEdgeDown(ev: PointerEvent, roomId: string, edge: number): void {
    return this._editorRuntimeOrThrow()._rszEdgeDown(ev, roomId, edge);
  }

  private _rszMove(ev: PointerEvent): void {
    return this._editorRuntimeOrThrow()._rszMove(ev);
  }

  private _rszUp(ev: PointerEvent): void {
    return this._editorRuntimeOrThrow()._rszUp(ev);
  }

  private _rszEdgeLabels(
    res: { polys: Record<string, number[][]> }, plan: SafeResizePlan,
    sourceRooms: readonly { id: string; poly: number[][] }[] | null = this._resize?.rooms,
  ): ResizeLiveLabel[] {
    return this._editorRuntimeOrThrow()._rszEdgeLabels(res, plan, sourceRooms);
  }

  /** Pointer-inert measurement ink above masonry and below openings/handles. */
  private _renderResizeMeasurements(): TemplateResult | typeof nothing {
    return this._editorRuntimeOrThrow()._renderResizeMeasurements();
  }

  /** Fixed-topology wall handles. Disabled geometry remains visible and
   * explains why it cannot start a gesture; the old corner scale is gone. */
  private _renderResizeLayer(view: { x: number; y: number; w: number; h: number },
    roomIds?: readonly string[]): TemplateResult {
    return this._editorRuntimeOrThrow()._renderResizeLayer(view, roomIds);
  }

  /** Openings of the current space in render units. */
  private get _openingsR(): RenderOpening[] {
    const sp = this._curSpaceCfg;
    const H = this._spaceH;
    const space = this._spaceModel();
    if (!space) return [];
    return (sp?.openings || []).flatMap((saved: OpeningCfg) => {
      const openingDrag = this._opDrag;
      const o = openingDrag?.preview && openingDrag.spaceId === space.id && openingDrag.epoch === this._cfgEpoch && openingDrag.source === saved
        ? openingDrag.preview : saved;
      const fallback: RenderOpening = {
        ...o, rx: o.x * NORM_W, ry: o.y * H, rlen: o.length * NORM_W,
      };
      // Contour-wall hosts are identity metadata; their materialised x/y/angle
      // stay the legacy render input until the Stage 4 graph renderer.
      if (sp?.plan_graph && !o.host) {
        return this._mode === 'plan' ? [{ ...fallback, orphanReason: 'invalid-host' }] : [];
      }
      if (!o.host || o.host.kind === 'wall') return [fallback];
      const resolution = resolvePartitionOpeningCompat(
        o, space.partitions, NORM_W, RENDER_UNITS_PER_CM,
      );
      if (!resolution.resolved) {
        return this._mode === 'plan'
          ? [{ ...fallback, orphanReason: resolution.reason || 'invalid-host' }]
          : [];
      }
      let [rx, ry] = resolution.resolved.center;
      const drag = this._editorRuntime?.physicalGesture.drag;
      if (drag?.moved && drag.kind === 'partition' && drag.id === o.host.id) {
        rx += drag.delta[0];
        ry += drag.delta[1];
      }
      return [{
        ...o,
        rx, ry,
        rlen: resolution.resolved.length,
        angle: resolution.resolved.angle,
        ...(o.swing_position !== undefined ? { swing_position: swingDoorPositionInBasis(
          o.swing_position, o.angle, resolution.resolved.angle) } : {}),
        partitionHost: resolution.resolved,
      }];
    });
  }

  private _partitionOpeningCuts(
    space: SpaceModel | undefined = this._spaceModel(),
    accept: (opening: OpeningCfg) => boolean = () => true,
  ): PartitionOpeningCut[] {
    if (!space) return [];
    const config = this._curSpaceCfg?.id === space.id ? this._curSpaceCfg : null;
    return geometryPartitionOpeningCuts(
      geometryOpenings(config, space, RENDER_UNITS_PER_CM, NORM_W),
      accept,
    );
  }

  /**
   * Room masonry may be cut by a hosted opening only for an exact collinear
   * composite. Nearby/crossing walls never inherit the partition's cut.
   */
  private _roomWallOpeningInputs(
    openings: readonly RenderOpening[] = this._openingsR,
    space: SpaceModel | undefined = this._spaceModel(),
  ): Array<{ x: number; y: number; angle: number; length: number }> {
    if (!space) return [];
    const openCuts = this._openCuts();
    return geometryRoomOpeningInputs(
      openings as readonly GeometryOpeningProjection[],
      space, this._spaceWalls, openCuts,
      this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    );
  }

  private _openingFace(
    opening: RenderOpening, index: OpeningWallIndex, flipV: boolean,
  ): OpeningFaceOffset {
    return opening.partitionHost
      ? partitionOpeningFace(opening.partitionHost, flipV)
      : openingInnerFaceOffsetFromIndex(index, {
          x: opening.rx, y: opening.ry,
          angle: opening.angle, length: opening.rlen, flip_v: flipV,
        });
  }

  /** cm → scene units, independent of the authoring step. */
  private _cmToUnits(cm: number): number {
    return cm * RENDER_UNITS_PER_CM;
  }

  // ================= decor (background) layer =================

  private get _decorList(): DecorShape[] {
    const sp = this._curSpaceCfg;
    return (Array.isArray(sp?.decor) ? sp.decor : []) as DecorShape[];
  }

  private get _decorH(): number {
    return NORM_W;
  }

  private _decorResolvedStyle(shape?: DecorShape | null): DecorStyle {
    return decorStyleOf(shape, DEFAULT_DECOR_STYLE);
  }

  private _decorWidthUnits(shape?: DecorShape | null): number {
    return decorStrokeCm(shape) * RENDER_UNITS_PER_CM;
  }

  private _decorTextSizeCm(shape?: DecorShape | null): number {
    return decorTextSizeCm(shape);
  }

  private _decorTextUnits(shape: DecorShape): number {
    return this._decorTextSizeCm(shape) * RENDER_UNITS_PER_CM;
  }

  /** Small physical fields are centimetres in metric plans and inches in imperial plans. */
  private _decorSmallField(cm: number): number {
    return Math.round((this._imperial ? cm / 2.54 : cm) * 100) / 100;
  }

  private _decorSmallCm(value: number): number {
    const cm = this._imperial ? value * 2.54 : value;
    return Number.isFinite(cm) ? Math.max(0.1, Math.min(100, cm)) : 0.1;
  }

  private _decorTextCm(value: number): number {
    const cm = this._imperial ? value * 2.54 : value;
    return Number.isFinite(cm) ? Math.max(0.1, Math.min(DECOR_TEXT_CM_MAX, cm)) : 0.1;
  }

  private _decorLargeField(cm: number): number {
    return Math.round((this._imperial ? cm / 30.48 : cm / 100) * 100) / 100;
  }

  private _decorLargeCm(value: number): number {
    const cm = this._imperial ? value * 30.48 : value * 100;
    return Number.isFinite(cm) ? Math.max(0.1, Math.min(CANVAS_LIMIT, cm)) : 0.1;
  }

  /** Keep full geometry precision while presenting human-sized angle fields. */
  private _angleField(value: unknown): string {
    const angle = Number(value);
    return Number.isFinite(angle) ? String(Number(angle.toFixed(3))) : '0';
  }

  private _decorBoxOf(shape: DecorShape): DecorBox | null {
    if (shape.kind !== 'rect' && shape.kind !== 'ellipse'
        && shape.kind !== 'furniture' && shape.kind !== 'image' && shape.kind !== 'model3d') return null;
    return {
      x: shape.x * NORM_W, y: shape.y * this._decorH,
      w: shape.w * NORM_W, h: shape.h * this._decorH,
      angle: normalizeAngle(shape.angle) || undefined,
    };
  }

  private _replaceDecor(id: string, patch: Partial<DecorShape>): void {
    return this._editorRuntimeOrThrow()._replaceDecor(id, patch);
  }

  /** Select tool: pointerdown on a shape starts moving it. */
  private _decorShapeDown(ev: PointerEvent, shape: DecorShape): void {
    // #358: decor shapes render in View too; CSS pointer-events alone must
    // not be what keeps a cold tab from throwing (its twin _decorShapeDbl
    // got this guard in #337 already).
    if (!this._editorRuntime) return;
    return this._editorRuntime._decorShapeDown(ev, shape);
  }

  /** Select tool: every decor object has a double-click properties dialog. */
  private _decorShapeDbl(ev: MouseEvent, shape: DecorShape): void {
    if (!this._editorRuntime) return;
    return this._editorRuntime._decorShapeDbl(ev, shape);
  }

  /** One properties entry point shared by double click and the context tray. */
  private _openDecorProperties(shape: DecorShape): void {
    return this._editorRuntimeOrThrow()._openDecorProperties(shape);
  }

  /** Open the editor of an existing label (double click, or the text tool). */
  private _decorOpenText(shape: DecorShape): void {
    return this._editorRuntimeOrThrow()._decorOpenText(shape);
  }

  /** Insert a complete reference without ever truncating it into broken text. */
  private _decorInsertLiveVariable(attr: string | null): void {
    return this._editorRuntimeOrThrow()._decorInsertLiveVariable(attr);
  }

  private _decorSaveText(): void {
    return this._editorRuntimeOrThrow()._decorSaveText();
  }

  private _decorSaveShape(): void {
    return this._editorRuntimeOrThrow()._decorSaveShape();
  }

  // ---- common decor transform controller ----
  // The mechanics are the backdrop frame's (docs/DECOR-EDITOR.md §3), reused
  // rather than reinvented: chrome that never takes a pointer, finger-sized
  // handles that always do, the gesture written live into the config and
  // PERSISTED only if something actually moved. What differs is the pivot —
  // a label has an anchor (its x/y), not a box, so both gestures are about
  // that anchor and the text never walks away from the point it was placed at.

  /** The selected shape under Select. Every decor kind uses this controller. */
  private get _dtSel(): DecorShape | null {
    if (this._mode !== 'decor' || this._decorTool !== 'select' || !this._decorSel) return null;
    return this._decorList.find((x) => x.id === this._decorSel) || null;
  }

  /**
   * What the object turns about. A label has an ANCHOR (its x/y is the point it
   * was placed at, and it must never walk away from it); boxes and lines use
   * their geometric centres.
   */
  private _dtPivot(sh: DecorShape): number[] {
    return this._editorRuntimeOrThrow()._dtPivot(sh);
  }

  private _dtStart(
    ev: PointerEvent, kind: 'scale' | 'rotate', corner?: number[], lineEnd?: 0 | 1,
  ): void {
    return this._editorRuntimeOrThrow()._dtStart(ev, kind, corner, lineEnd);
  }

  /**
   * Measure the selected label's own box. SVG can only tell us how big a text
   * actually came out once it is in the DOM, so the frame is one render
   * behind — and it is re-measured whenever the text, its scale or the
   * selection changes. Guarded against the render→measure→render loop by
   * comparing the numbers before asking for another update.
   */
  private _dtMeasure(): void {
    return this._editorRuntimeOrThrow()._dtMeasure();
  }

  private _confirmDecorErase(): void {
    return this._editorRuntimeOrThrow()._confirmDecorErase();
  }

  private _openBackdropDialog(ev?: Event): void {
    if (!this._editorRuntime) return;
    return this._editorRuntime._openBackdropDialog(ev);
  }

  /**
   * The common selected-object frame: line endpoints, or a dashed outline,
   * four corner handles and one rotation handle. Same
   * mechanics and same handle size as the backdrop frame (docs/DECOR-EDITOR.md §3
   * §2) — finger-sized in SCREEN terms, so it stays grabbable at any zoom —
   * and it rides the block's own rotation, so the corners stay at the corners.
   */
  private _renderTextFrame(view: { x: number; y: number; w: number; h: number },
    projection: PropertiesPlanPreview['decor'] = this._decorMove?.draft?.decor): TemplateResult | typeof nothing {
    const selected = this._dtSel;
    if (!selected) return nothing;
    const sh = projection?.get(selected.id) ?? selected;
    const isText = sh.kind === 'text';
    if (isText && this._dtBox?.id !== sh.id) return nothing;
    const b = isText ? this._dtBox : this._decorBoxOf(sh);
    if (sh.kind !== 'line' && !b) return nothing;
    // Two radii, one gesture (owner 2026-08-05: «уменьшить в 4 раза»). `hr`
    // is the HIT radius — unchanged, still 1.8 % of the visible view, still
    // finger-sized at any zoom — carried by an invisible circle. `kr` is what
    // you SEE: a quarter of it, a bead instead of a button, so the frame stops
    // covering the very words it is framing. Same split the wall-resize
    // handles use (.rszhandle + .rszicon, docs/RESIZE.md).
    const hr = Math.max(view.w, view.h) * 0.018;
    const kr = hr / 4;
    if (sh.kind === 'line') {
      const a = [sh.x1 * NORM_W, sh.y1 * this._decorH];
      const c = [sh.x2 * NORM_W, sh.y2 * this._decorH];
      return svg`<g class="dtframe dtlineframe">
        <line class="dtbox" x1="${a[0]}" y1="${a[1]}" x2="${c[0]}" y2="${c[1]}"></line>
        ${[a, c].map((p, i) => svg`<circle class="dthandle dtendpoint" cx="${p[0]}" cy="${p[1]}"
          r="${hr.toFixed(1)}" @pointerdown=${(e: PointerEvent) => this._dtStart(e, 'scale', undefined, i as 0 | 1)}></circle>
          <circle class="dtknob" cx="${p[0]}" cy="${p[1]}" r="${kr.toFixed(2)}"></circle>`)}
      </g>` as unknown as TemplateResult;
    }
    if (!b) return nothing;
    const [ax, ay] = this._dtPivot(sh);
    const ang = Number(sh.angle) || 0;
    const corners: [number, number, string][] = [
      [-1, -1, 'nwse'], [1, -1, 'nesw'], [1, 1, 'nwse'], [-1, 1, 'nesw'],
    ];
    const px = Math.max(1e-6, this._renderPixelsPerUnit(view));
    const hitRadius = isText ? hr : (this._pointerModality.hoverEnabled ? 10 : 20) / px;
    // Objects with side handles need disjoint hit areas along each edge.
    const resizeRadius = isText ? hr : Math.min(hitRadius, b.w * .22, b.h * .22);
    const rotationKnobRadius = isText ? kr : 4 / px;
    const knobRadius = isText ? kr : Math.min(rotationKnobRadius, resizeRadius * .65);
    const textArm = this._editorRuntime?.properties.wide
      ? 24 * view.w / (this._renderStageSize?.[0] || 1) : hr * 2.2;
    const arm = isText ? textArm : Math.max(32 / px, hitRadius + resizeRadius + 6 / px);
    const furniture = sh.kind === 'furniture' || sh.kind === 'image' || sh.kind === 'model3d';
    const sides: [number, number, string][] = isText ? [] : [
      [0, -1, 'ns'], [1, 0, 'ew'], [0, 1, 'ns'], [-1, 0, 'ew'],
    ];
    const cursor = (sx: number, sy: number) => {
      const bearing = ang + Math.atan2(sy, sx) * 180 / Math.PI;
      const sector = ((Math.round(bearing / 45) % 4) + 4) % 4;
      return ['ew', 'nwse', 'ns', 'nesw'][sector];
    };
    return svg`<g class="dtframe${furniture ? ' dtfurnitureframe' : ''}" transform=${ang ? `rotate(${ang} ${ax} ${ay})` : nothing}>
      <rect class="dtbox" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"></rect>
      <line class="dtstem" x1="${b.x + b.w / 2}" y1="${b.y}" x2="${b.x + b.w / 2}" y2="${b.y - arm}"></line>
      <circle class="dthandle dtrot" data-hp-tooltip=${this._t('markup.shift_45')} cx="${b.x + b.w / 2}" cy="${b.y - arm}" r="${hitRadius.toFixed(2)}"
        @pointerdown=${(e: PointerEvent) => this._dtStart(e, 'rotate')}></circle>
      <circle class="dtknob" cx="${b.x + b.w / 2}" cy="${b.y - arm}" r="${rotationKnobRadius.toFixed(2)}"></circle>
      ${HANDLE_PAINT_ORDER.map((role) => (role === 'edges'
        ? sides.map(([sx, sy]) => {
          const x = sx < 0 ? b.x : sx > 0 ? b.x + b.w : b.x + b.w / 2;
          const y = sy < 0 ? b.y : sy > 0 ? b.y + b.h : b.y + b.h / 2;
          return svg`<circle class="dthandle dtedge dt-${cursor(sx, sy)}" cx="${x}" cy="${y}"
            r="${resizeRadius.toFixed(2)}" @pointerdown=${(e: PointerEvent) =>
              this._dtStart(e, 'scale', [sx, sy])}></circle>
            <circle class="dtknob dtedgeknob" cx="${x}" cy="${y}" r="${knobRadius.toFixed(2)}"></circle>`;
        })
        : corners.map(([sx, sy]) => svg`<circle class="dthandle dt-${cursor(sx, sy)}"
          cx="${sx < 0 ? b.x : b.x + b.w}" cy="${sy < 0 ? b.y : b.y + b.h}" r="${resizeRadius.toFixed(2)}"
          @pointerdown=${(e: PointerEvent) => this._dtStart(e, 'scale', [sx, sy])}></circle><circle class="dtknob"
          cx="${sx < 0 ? b.x : b.x + b.w}" cy="${sy < 0 ? b.y : b.y + b.h}" r="${knobRadius.toFixed(2)}"></circle>`)))}
    </g>` as unknown as TemplateResult;
  }

  private _renderDecorLayer(
    onlyId?: string | readonly string[] | null,
    planView = this._viewOr(this._baseVb()),
    paint: 'all' | 'floor' | 'flat-floor' = 'all',
    staticOnly = false,
    projection: PropertiesPlanPreview['decor'] = this._decorMove?.draft?.decor,
  ): TemplateResult {
    const W = NORM_W, H = this._decorH;
    const editing = this._mode === 'decor';
    const erasing = editing && this._decorTool === 'erase';
    const preparedSelect = editing && !!this._editorRuntime && this._canEdit && !this._kiosk;
    // One measured outer viewBox scale for the whole layer. Furniture paths
    // keep `non-scaling-stroke` only to reject their own independent width /
    // depth transform; multiplying by this factor restores the same physical
    // camera zoom ordinary decor gets from the plan SVG (#361).
    const stageSize = this._renderStageSize;
    const modeScale = this._modeTransitionBusy || this._modeSceneFinishPending
      ? this._renderPixelsPerUnit(planView) : null;
    // #361/#649: one camera rule in both views — stroke px = width × screen
    // scale of the plan. The 2.5D floor matrix only foreshortens y by cos 20°,
    // as it does for every other decor stroke; the former iso constant 1 made
    // furniture several times thicker there (#649 3a).
    const furnitureScreenScale = furniturePlanScreenScale(
      modeScale === null ? stageSize?.[0] : modeScale * planView.w,
      modeScale === null ? stageSize?.[1] : modeScale * planView.h, planView.w, planView.h,
    );
    const onlyIds = Array.isArray(onlyId) ? new Set(onlyId) : null;
    let decorShapes = (editing ? this._decorList : this._shownDecor(false)).flatMap(record => {
      if (paint !== 'all' && record.kind === 'model3d' && modelStatus(this, record.id) === 'visible') return [];
      if (lightModelHidden(record)) return [];
      // The lamp layer draws the shown ones above the walls, with the state and the input of the device.
      if (record.kind === 'furniture' && record.light && !editing && (this._mode === 'devices' || this._lampView()?.drawn)) return [];
      const cabinet = record.kind === 'furniture' && record.tv_cabinet_id
        ? tvCabinet(this._decorList, record) : undefined;
      const owner = cabinet ?? record;
      if (!(onlyIds ? onlyIds.has(owner.id) : onlyId === undefined || owner.id === onlyId)) return [];
      // Only artwork sees the draft. Pointer events still use the real owner/record.
      const painted = projection?.get(record.id) ?? record;
      const mount = cabinet && (projection?.get(cabinet.id) ?? cabinet);
      const shape = mount?.kind === 'furniture' && painted.kind === 'furniture' ? tvOnCabinet(painted, mount) : painted;
      return [{ record, shape, owner, cabinet }];
    });
    if (paint !== 'all' && decorShapes.some(({shape})=>shape.kind==='furniture')) void FURNITURE_VOLUME_RUNTIME.ensure(this);
    // Tilted Lab furniture sits above floor light. Keep flat/unsupported decor
    // in its original slot; each object is painted exactly once.
    if (paint === 'floor') decorShapes = decorShapes.filter(({ shape }) => shape.kind !== 'furniture'
      || (!furnitureParts(shape.symbol) && !this._furnitureCatalog.variant(shape)));
    const shapes = decorShapes.map(({record, shape: sh, owner, cabinet}) => {
      const signedPreview = sh.kind === 'furniture' && paint === 'all' && !staticOnly
        ? this._display(this._furnitureCatalog.preview(sh)) : '';
      const preview = this._furnitureCatalog.previewAvailable(signedPreview) ? signedPreview : '';
      const mask = preview && sh.kind === 'furniture' && sh.color ? this._display(this._furnitureCatalog.mask(sh)) : '';
      return guard([preview, mask, this._furnitureCatalog.revision, this._modeSceneRevision, modelRevision(this), FURNITURE_VOLUME_RUNTIME.state(), record, sh, cabinet, furnitureScreenScale, onlyId, paint, this._rotation, this._renderProjection, RENDER_UNITS_PER_CM,
      editing && this._decorSel === owner.id, erasing, preparedSelect,
      sh.kind === 'image' && !this._decorAssets.has(sh.asset_id) && editing], () => {
      const cls = 'dshape' + (editing && this._decorSel === owner.id ? ' dsel' : '');
      const style = this._decorResolvedStyle(sh);
      const strokeWidth = this._decorWidthUnits(sh);
      const down = (e: PointerEvent) => this._decorShapeDown(e, erasing ? record : owner);
      const dbl = (e: MouseEvent) => this._decorShapeDbl(e, owner);
      // docs/STYLING-HOOKS.md §3: every shape carries its kind and its id
      if (sh.kind === 'line')
        // round caps: line ends read as circles of the stroke width, so two
        // lines meeting at an angle join without the notch (owner's screenshot)
        return svg`<line class="${cls}" data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
          x1="${sh.x1 * W}" y1="${sh.y1 * H}" x2="${sh.x2 * W}" y2="${sh.y2 * H}"
          stroke="${style.color}" stroke-opacity="${style.opacity}" stroke-width="${strokeWidth}"
          stroke-dasharray=${sh.line_style === 'dashed' ? `${strokeWidth * 4} ${strokeWidth * 3}` : nothing}
          stroke-linecap="round" stroke-linejoin="round"
          @pointerdown=${down} @dblclick=${dbl}></line>
          ${preparedSelect ? svg`<line class="dshape dselecthit"
            data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
            x1="${sh.x1 * W}" y1="${sh.y1 * H}" x2="${sh.x2 * W}" y2="${sh.y2 * H}"
            @pointerdown=${down} @dblclick=${dbl}></line>` : nothing}
          ${erasing ? svg`<line class="dshape derasehit" data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
            x1="${sh.x1 * W}" y1="${sh.y1 * H}" x2="${sh.x2 * W}" y2="${sh.y2 * H}"
            @pointerdown=${down}></line>` : nothing}`;
      if (sh.kind === 'rect') {
        const cx = (sh.x + sh.w / 2) * W, cy = (sh.y + sh.h / 2) * H;
        const ang = normalizeAngle(sh.angle);
        return svg`<rect class="${cls}" data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
          x="${sh.x * W}" y="${sh.y * H}" width="${sh.w * W}" height="${sh.h * H}"
          stroke="${style.color}" stroke-opacity="${style.opacity}" stroke-width="${strokeWidth}"
          fill="${style.fill ? style.fillColor : 'none'}" fill-opacity="${style.fill ? style.fillOpacity : 0}"
          transform=${ang ? `rotate(${ang} ${cx} ${cy})` : nothing}
          @pointerdown=${down} @dblclick=${dbl}></rect>
          ${erasing ? svg`<rect class="dshape derasehit" data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
            x="${sh.x * W}" y="${sh.y * H}" width="${sh.w * W}" height="${sh.h * H}"
            transform=${ang ? `rotate(${ang} ${cx} ${cy})` : nothing} @pointerdown=${down}></rect>` : nothing}`;
      }
      if (sh.kind === 'ellipse') {
        const cx = (sh.x + sh.w / 2) * W, cy = (sh.y + sh.h / 2) * H;
        const ang = normalizeAngle(sh.angle);
        return svg`<ellipse class="${cls}" data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
          cx="${cx}" cy="${cy}"
          rx="${(sh.w / 2) * W}" ry="${(sh.h / 2) * H}" stroke="${style.color}" stroke-opacity="${style.opacity}" stroke-width="${strokeWidth}"
          fill="${style.fill ? style.fillColor : 'none'}" fill-opacity="${style.fill ? style.fillOpacity : 0}"
          transform=${ang ? `rotate(${ang} ${cx} ${cy})` : nothing}
          @pointerdown=${down} @dblclick=${dbl}></ellipse>
          ${erasing ? svg`<ellipse class="dshape derasehit" data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
            cx="${cx}" cy="${cy}" rx="${(sh.w / 2) * W}" ry="${(sh.h / 2) * H}"
            transform=${ang ? `rotate(${ang} ${cx} ${cy})` : nothing} @pointerdown=${down}></ellipse>` : nothing}`;
      }
      if (sh.kind === 'model3d') {
        const projection = projectDecorImage({ ...sh, opacity: style.opacity }, W, H);
        if (!projection) return nothing;
        const [x, y, w, h, opacity, transform] = projection;
        const status = modelStatus(this, sh.id);
        const href = status === 'visible' ? modelTopView(this, sh.asset_id) : undefined;
        return svg`<g class="${cls}" data-hp="decor" data-id=${sh.id} data-kind="model3d"
          data-model-state=${status ?? 'pending'} transform=${transform} @pointerdown=${down} @dblclick=${dbl}>
          ${href ? svg`<image data-model-view="top" href=${href} x=${x} y=${y} width=${w} height=${h}
            opacity=${opacity} preserveAspectRatio="none"></image>`
          : svg`<rect x=${x} y=${y} width=${w} height=${h} fill=${style.color} fill-opacity=".12"
            stroke=${style.color} stroke-dasharray=${editing ? '4 3' : nothing}></rect>`}
          ${editing ? svg`<rect x=${x} y=${y} width=${w} height=${h} fill="transparent"
            class=${erasing ? 'derasehit' : 'dselecthit'}></rect>` : nothing}
        </g>`;
      }
      if (sh.kind === 'image') {
        const projection = projectDecorImage({ ...sh, opacity: style.opacity }, W, H);
        if (!projection) return nothing;
        const [x, y, w, h, opacity, transform] = projection;
        const asset = this._decorAssets.get(sh.asset_id);
        if (!asset) return editing && this._editorRuntime
          ? this._editorRuntime._renderMissingDecorImage(sh, cls, transform, x, y, w, h, down, dbl)
          : nothing;
        const href = this._display(asset.url);
        if (!href) return nothing;
        return svg`<image class="${cls} dimage" data-hp="decor" data-id=${sh.id}
          data-kind="image" href=${href} x=${x} y=${y} width=${w} height=${h}
          opacity=${opacity} preserveAspectRatio="none" transform=${transform}
          @load=${() => this._signer.markLoaded(this.planHost, asset.url, href)}
          @pointerdown=${down} @dblclick=${dbl}></image>
          ${erasing ? svg`<rect class="dshape derasehit" data-hp="decor" data-id=${sh.id}
            data-kind="image" x=${x} y=${y} width=${w} height=${h} transform=${transform}
            @pointerdown=${down}></rect>` : nothing}`;
      }
      if (sh.kind === 'furniture') {
        // One path per piece. Designer art keeps its native viewBox and is
        // scaled to the user's stored box; vector-effect rejects that local
        // non-uniform transform while furnitureScreenScale restores the outer
        // physical plan zoom.
        // Catalog additions need editor hit paths independent of their signed
        // colour preview. Older/unknown symbols retain the box fallback.
        const original = furnitureGraphic(sh.symbol, this);
        const footprint = !original && (preparedSelect || erasing)
          ? this._editorRuntime?._catalogFootprint(sh.symbol) : undefined;
        const art = original ?? { d: footprint ?? 'M0 0 H100 V100 H0 Z', viewW: 100, viewH: 100 };
        const tower = sh.symbol === 'computer' && sh.workstation === 'tower';
        const tr = furnitureRenderTransform(sh, W, H, tower ? TOWER_BOX.width : art.viewW,
          tower ? TOWER_BOX.height : art.viewH);
        const visibleStrokePx = furnitureStrokePx(strokeWidth, furnitureScreenScale);
        const selectStrokePx = furnitureStrokePx(
          strokeWidth + renderLengthFromCm(20),
          furnitureScreenScale,
        );
        const selectSilhouette = original && preparedSelect
          ? this._editorRuntime?._furnitureSelectSilhouette(sh.symbol) : footprint;
        const draw = (d: string, transform: string | typeof nothing, hitD?: string) => svg`<path class="${cls} dfurn" data-hp="decor" data-id="${sh.id}"
          data-kind="${sh.kind}" data-editor-owner=${owner.id} data-symbol="${sh.symbol}" d="${d}" transform=${transform}
          data-hp-startup-stroke=${staticOnly ? strokeWidth : nothing}
          stroke="${style.color}" stroke-opacity="${style.opacity}"
          stroke-width="${visibleStrokePx}" fill="none"
          stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"
          @pointerdown=${down} @dblclick=${dbl}></path>
          ${preparedSelect ? svg`<path
            class="dshape dfurniturehit" data-hp="decor" data-id="${owner.id}"
            data-kind="${sh.kind}" data-editor-owner=${owner.id} data-symbol="${sh.symbol}" d="${d}" transform=${transform}
            stroke-width="${selectStrokePx}" fill="none" stroke-linecap="round"
            stroke-linejoin="round" vector-effect="non-scaling-stroke"
            @pointerdown=${down} @dblclick=${dbl}></path>
            ${hitD ? svg`<path class="dshape dfurniturehit dfurniturefill" data-hp="decor" data-id="${owner.id}"
              data-kind="${sh.kind}" data-symbol="${sh.symbol}" d="${hitD}" transform=${transform}
              @pointerdown=${down} @dblclick=${dbl}></path>` : nothing}` : nothing}
          ${erasing ? svg`<path class="dshape derasehit" data-hp="decor" data-id="${record.id}"
            data-kind="${sh.kind}" data-editor-owner=${owner.id} data-symbol="${sh.symbol}" d="${d}" transform=${transform}
            vector-effect="non-scaling-stroke"
            @pointerdown=${down}></path>` : nothing}`;
        const outline = () => {
          // Use the same crop of the original computer drawing as the volume model.
          if (tower && original) return svg`<g transform=${tr}><svg width=${TOWER_BOX.width} height=${TOWER_BOX.height}
            viewBox=${`${TOWER_BOX.x} 0 ${TOWER_BOX.width} ${TOWER_BOX.height}`} overflow="hidden">${draw(art.d,nothing,selectSilhouette)}</svg></g>`;
          const surface = desktopSurface(sh.symbol);
          const pc = surface && sh.workstation === 'mounted' && furnitureGraphic('computer',this);
          if (pc && surface) return svg`<g transform=${tr}>${draw(art.d,nothing,selectSilhouette)}<svg x=${surface.x} y=${surface.y}
            width=${80*surface.scale} height=${60*surface.scale} viewBox="0 0 80 60"
            overflow="hidden">${draw(pc.d,nothing,preparedSelect ? this._editorRuntime?._furnitureSelectSilhouette('computer') : undefined)}</svg></g>`;
          return draw(art.d,tr,selectSilhouette);
        };
        if (preview) {
          const tint = sh.color ? style.color : undefined;
          const tintId = 'hp-furniture-tint-' + sh.id;
          const factors = tint && [1, 3, 5].map(i => .78 + .22 * parseInt(tint.slice(i, i + 2), 16) / 255);
          const width = tower ? TOWER_BOX.width : art.viewW;
          const height = tower ? TOWER_BOX.height : art.viewH;
          return svg`${factors ? svg`<defs><filter id=${tintId} color-interpolation-filters="sRGB" primitiveUnits="objectBoundingBox">
            <feComponentTransfer in="SourceGraphic" result="tinted"><feFuncR type="linear" slope=${factors[0]}></feFuncR>
            <feFuncG type="linear" slope=${factors[1]}></feFuncG>
            <feFuncB type="linear" slope=${factors[2]}></feFuncB></feComponentTransfer>
            ${mask ? svg`<feImage href=${mask} x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="coverage"></feImage>
              <feComposite in="tinted" in2="coverage" operator="in" result="foreground"></feComposite>
              <feComposite in="SourceGraphic" in2="coverage" operator="out" result="background"></feComposite>
              <feComposite in="foreground" in2="background" operator="arithmetic" k2="1" k3="1"></feComposite>` : nothing}
            </filter></defs>` : nothing}
            <g class="dfurn-preview">
              <image data-hp="decor" data-id=${sh.id} pointer-events="none"
                data-kind="furniture" data-symbol=${sh.symbol} data-furniture-preview="catalog"
                href=${preview} width=${width} height=${height} preserveAspectRatio="none"
                transform=${tr} opacity=${style.opacity} filter=${factors ? 'url(#' + tintId + ')' : nothing}
                @error=${() => this._furnitureCatalog.failedPreview(preview)}></image>
            </g>
            ${preparedSelect || erasing ? svg`<g opacity="0" pointer-events="none">${outline()}</g>` : nothing}`;
        }
        return outline();
      }
      if (sh.kind === 'text') {
        // The label is painted from the LIVE value on every render — the same
        // `hass` the rest of the card reads, no polling of its own. Without an
        // entity `liveText` gives the stored text back byte-for-byte, so a
        // plain label is the plain label it always was (docs/DECOR-EDITOR.md §5).
        const fs = this._decorTextUnits(sh);
        const frozenText = staticOnly ? undefined : this._renderDeviceSnapshot?.facts.get(`decor:${this._space}:${sh.id}`);
        const lines = decorTextLines(typeof frozenText === 'string' ? frozenText : liveText(
          sh.text, sh, staticOnly ? null : this._renderPlanHass, (eid) => !staticOnly && this._renderEntityAvailable(eid),
        ));
        const ax = sh.x * W, ay = sh.y * H;
        const ang = Number(sh.angle) || 0;
        // the block is centred on its anchor, horizontally (the layer's
        // text-anchor) and vertically — so adding a second line grows the
        // label in both directions instead of pushing the first one up
        const y0 = ay - ((lines.length - 1) * fs * DT_LINE) / 2;
        return svg`<text id=${onlyId === undefined ? decorTextElementId(sh.id) : nothing} class="${cls} dtext" data-hp="decor" data-id="${sh.id}" data-kind="${sh.kind}"
          x="${ax}" y="${ay}" fill="${style.color}" fill-opacity="${style.opacity}"
          font-size="${fs}" transform=${ang ? `rotate(${ang} ${ax} ${ay})` : nothing}
          @pointerdown=${down} @dblclick=${dbl}>${lines.map(
            (ln, i) => svg`<tspan x="${ax}" y="${y0 + i * fs * DT_LINE}">${ln}</tspan>`,
          )}</text>`;
      }
      return nothing;
    });
    });
    // живое превью рисуемой фигуры
    let draft: unknown = nothing;
    const d = staticOnly ? null : this._decorDraft;
    if (d) {
      const st = this._decorStyle;
      const sw = renderLengthFromCm(st.widthCm);
      if (d.kind === 'line')
        draft = svg`<line class="ddraft" x1="${d.a[0]}" y1="${d.a[1]}" x2="${d.b[0]}" y2="${d.b[1]}"
          stroke="${st.color}" stroke-opacity="${st.opacity}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"></line>`;
      else {
        const x = Math.min(d.a[0], d.b[0]), y = Math.min(d.a[1], d.b[1]);
        const w = Math.abs(d.b[0] - d.a[0]), h = Math.abs(d.b[1] - d.a[1]);
        draft = d.kind === 'rect'
          ? svg`<rect class="ddraft" x="${x}" y="${y}" width="${w}" height="${h}" stroke="${st.color}"
              stroke-opacity="${st.opacity}" stroke-width="${sw}" fill="${st.fill ? st.fillColor : 'none'}" fill-opacity="${st.fill ? st.fillOpacity : 0}"></rect>`
          : svg`<ellipse class="ddraft" cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}"
              stroke="${st.color}" stroke-opacity="${st.opacity}" stroke-width="${sw}" fill="${st.fill ? st.fillColor : 'none'}" fill-opacity="${st.fill ? st.fillOpacity : 0}"></ellipse>`;
      }
    }
    return svg`<g class="decorlayer">${shapes}${draft}${staticOnly ? nothing : this._editorRuntime?._renderFurniturePlacementPreview(furnitureScreenScale) ?? nothing}${staticOnly ? nothing : this._editorRuntime?._renderDecorImagePlacementPreview() ?? nothing}</g>` as unknown as TemplateResult;
  }

  // ================= shared editor secondary surface =================

  private get _editorToolbarGroups(): readonly EditorToolbarGroup[] { return this._modeEditor?.toolbarGroups() ?? []; }

  /** Stable target identity + current config epoch + operation revision. */
  private get _editorSecondaryContextId(): string {
    const base = `editor:${this._mode}:${this._space}:${this._cfgEpoch}`;
    const group = this._editorSecondary?.activeGroup(this._editorToolbarGroups);
    if (group) return `${base}:group:${group.id}:${this._editorSecondary?.groupGeneration}`;
    return this._modeEditor?.contextId(base) ?? `${base}:none`;
  }

  private _runEditorContext<T>(contextId: string, action: () => T): T | undefined {
    return this._editorRuntimeOrThrow()._runEditorContext(contextId, action);
  }

  private get _editorSecondaryDialogBlocked(): boolean {
    return this._warmMarker.active || this._otherDialogsBlocked;
  }
  private get _otherDialogsBlocked(): boolean { return this._blockingDialogOpen(); }
  private _blockingDialogOpen(ignoreInbox = false): boolean {
    return !!(this._dangerConfirm || this._tapConfirm || this._vacCalConfirm
      || this._roomDialog || this._mergeDialog
      || this._openingDialog || this._physicalDialog || this._openingInfo
      || this._decorTextDialog || this._decorShapeDialog || this._backdropDialog
      || this._decorEraseConfirm || this._spaceDialog || this._markerDialog || !ignoreInbox && this._deviceInbox
      || this._infoCard || this._rulesDialog || this._settingsDialog || this._supportDialog
      || this._alignDialog || this._importDialog || this._kioskDialog || this._summary?.blocksOtherDialogs()
      || this._backupExportDialog || this._backupImportDialog
      || this._wallDialog || this._editorRuntime?.stairs.dialogOpen);
  }

  private _renderEditorSecondary(): TemplateResult | typeof nothing | typeof noChange {
    return this._editorRuntimeOrThrow()._renderEditorSecondary();
  }

  private _renderDecorEraseConfirm(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderDecorEraseConfirm();
  }

  private _renderDecorTextDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderDecorTextDialog();
  }

  private _renderDecorShapeDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderDecorShapeDialog();
  }

  private _renderBackdropDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderBackdropDialog();
  }

  /** Zero-thickness walls. Their paint and light policy share one resolver. */
  private _renderZeroWalls(disp?: SpaceDisplay): TemplateResult {
    if (disp && !disp.showBorders && !this._editing) return svg`` as unknown as TemplateResult;
    const zero = this._zeroWalls();
    if (!zero.lines.length) return svg`` as unknown as TemplateResult;
    const stroke = disp?.color || 'var(--hp-muted)';
    return svg`<g class="zero-walls ${zero.style}"
      data-zero-wall-style=${zero.style} style="--zero-wall-stroke:${stroke}">
      ${zero.lines.map((sg) => svg`<line class="zero-wall"
        x1="${sg[0]}" y1="${sg[1]}" x2="${sg[2]}" y2="${sg[3]}"></line>`)}
    </g>` as unknown as TemplateResult;
  }

  private _zeroWalls() {
    const space = this._spaceModel();
    return space
      ? resolveZeroWalls(
          this._curSpaceCfg, space, NORM_W, this._gridPitch * 0.02,
        )
      : { style: zeroWallStyleOf(this._curSpaceCfg), lines: [], contour: [], barriers: [], transmissive: [] };
  }

  /** Every contour atom without a body is a cut in physical wall geometry. */
  private _openCuts(): number[][] {
    return this._zeroWalls().contour;
  }

  /** Delete tool: defer all wall consequences to one explicit accessible choice. */
  private _deleteRoomClick(raw: number[]): void {
    return this._editorRuntimeOrThrow()._deleteRoomClick(raw);
  }

  private _confirmRoomDelete = (keepWalls: boolean): void => {
    return this._editorRuntimeOrThrow()._confirmRoomDelete(keepWalls);
  }

  // ================= WALL THICKNESS (docs/WALL-THICKNESS.md) =================

  /** Keys are always stored in normalised space (GRID_STEP_N). */
  private get _wallKeyPitch(): number {
    return GRID_STEP_N;
  }

  private get _spaceWalls(): WallEntry[] {
    const w = this._curSpaceCfg?.walls;
    return Array.isArray(w) ? (w as WallEntry[]) : [];
  }

  /** Thickness of the atomic stretch under a segment (docs/WALL-THICKNESS.md). */
  private _intervalCm(seg: number[]): number {
    const space = this._spaceModel();
    if (!space) return 0;
    return intervalCmAt(
      space.rooms, this._spaceWalls, this._openCuts(), seg,
      this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    );
  }

  /** Rewrite thickness keys onto the current atomic intervals and drop dead ones. */
  private _normalizeWalls(walls: WallEntry[] | null | undefined, cuts: number[][]): WallEntry[] {
    const space = this._spaceModel();
    if (!space) return [];
    const next = normalizeWallIntervals(
      space.rooms, walls, cuts,
      this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    );
    return degradeWalls(next, this._curSpaceCfg?.rooms || [], GRID_STEP_N, 1,
      cuts.map((c) => [c[0] / NORM_W, c[1] / NORM_W, c[2] / NORM_W, c[3] / NORM_W]));
  }

  /** Paper under rooms, grown by shared-wall half-thickness when set. */
  private _paperShapes(rooms: RoomCfg[]): PaperShape[] {
    const walls = this._spaceWalls;
    if (!walls.length) return paperRoomShapes(rooms);
    const united = this._wallUnionGeometry();
    return united?.paperD ? [{ path: united.paperD }] : paperRoomShapes(rooms);
  }

  private _renderLiveResizePaper(): TemplateResult | typeof nothing {
    const space = this._spaceModel();
    return space ? renderPaperShapes(this._paperShapes(space.rooms), 'hp-paper-live-resize') : nothing;
  }

  /** Canonical paper + masonry geometry, cached by the floor's content key (#744). */
  private _wallUnionGeometry(): ReturnType<typeof wallBodiesUnionPath> {
    const space = this._spaceModel();
    if (!space) return null;
    const walls = this._spaceWalls;
    const extras = this._physicalBodiesR();
    if (!walls.length && !extras.length) return null;
    const unionKey = wallUnionKey(this._floorKey(space.id), space.rooms.length);
    if (!this._wallUnionCache || this._wallUnionCache.key !== unionKey) {
      const cached = lruRead(this._wallUnionPool, unionKey);
      if (cached.hit) this._wallUnionCache = cached.value;
      else {
        // Opening association and physical-body extraction are structural
        // work. Do them only for a real cache miss; this method is intentionally
        // called by many room consumers in one render.
        const openCuts = this._openCuts();
        const openings = this._roomWallOpeningInputs();
        this._floorCacheBuilds.wallUnion++;
        const value = wallBodiesUnionPath(
          space.rooms, walls, openCuts, openings,
          this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W, extras,
        );
        this._wallUnionCache = writeWallUnionPool(this._wallUnionPool, wallUnionPoolEntry(
          unionKey, value, this._curSpaceCfg, RENDER_UNITS_PER_CM,
        ));
      }
    }
    return this._wallUnionCache.value;
  }

  /** Ground-level masonry keeps the full window sill footprint. Doorways and
   * passages still cut the base; use the same union and paint as the 2D plan. */
  private _isoWallBaseGeometry(): IsoWallBaseEntry['value'] {
    const space = this._spaceModel();
    if (!space) return null;
    const key = wallUnionKey(this._floorKey(space.id), space.rooms.length);
    const cached = lruRead(this._isoWallBasePool, key);
    if (cached.hit) return cached.value.value;
    // A canonical View has already hydrated this entry from the worker.
    // Count any synchronous miss, even if it only projects the flat union.
    this._floorCacheBuilds.isoWallBase++;
    const value = prepareIsoWallBase({
      space, walls: this._spaceWalls, openCuts: this._openCuts(),
      openings: this._openingsR as readonly GeometryOpeningProjection[],
      wallKeyPitch: this._wallKeyPitch, gridPitch: this._gridPitch,
      flatUnion: () => this._wallUnionGeometry(), flatBodies: () => this._physicalBodiesR(),
    });
    lruWrite(this._isoWallBasePool, key, { key, value }, WALL_UNION_POOL_LIMIT);
    return value;
  }

  /** Thick-wall spans in render units — suppress centreline stroke under bodies. */
  private _thickWallCutsMemo: { key: string; value: number[][] } | null = null;
  private _thickWallCuts(): number[][] {
    const space = this._spaceModel();
    if (!space) return [];
    const walls = this._spaceWalls;
    if (!walls.length) return [];
    const openCuts = this._openCuts();
    const key = `${this._floorKey(space.id)}|${this._wallKeyPitch}|${RENDER_UNITS_PER_CM}|${openCuts.map(cut => cut.join(',')).join(';')}`;
    if (this._thickWallCutsMemo?.key === key) return this._thickWallCutsMemo.value;
    const value = wallEdgeBodies(
      space.rooms, walls, openCuts,
      this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
    ).map((b) => [b.a[0], b.a[1], b.b[0], b.b[1]]);
    this._thickWallCutsMemo = { key, value };
    return value;
  }

  /** Structural room face shared by every fill surface in the same frame. */
  private _innerRoomContour(
    space: SpaceModel,
    roomId: string,
    openCuts: number[][] = this._openCuts(),
    roomWalls: ReturnType<typeof wallBodiesGeometry>['roomGeom'] = this._wallUnionGeometry()?.roomGeom,
    multiWallNodes = this._wallUnionGeometry()?.multiWallNodes,
  ): number[][] | null {
    const cutsKey = openCuts.map((cut) => cut.join(',')).join(';');
    const key = `${this._floorKey(space.id)}|${roomId}|${cutsKey}`;
    if (this._mode === 'view' && this._floorPreparedRooms?.frame.floorKey === this._floorKey(space.id)) {
      const prepared = this._floorPreparedRooms.frame.inner.find(([candidate]) => candidate === key);
      if (prepared) return prepared[1];
    }
    // #744: one answer per floor content (a resize preview is its own record).
    const cached = lruRead(this._innerContourCache, key);
    if (cached.hit) return cached.value;
    this._floorCacheBuilds.innerContour++;
    const value = innerContourForRoom(
      space.rooms, roomId, this._spaceWalls, openCuts,
      this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
      roomWalls,
      multiWallNodes,
    );
    lruWrite(this._innerContourCache, key, value, 600);
    return value;
  }

  /**
   * The ATOMIC wall stretch under the cursor for the wall-thickness tool.
   *
   * AUD-159B6-01: it used to return the whole polygon edge (only preferring a
   * shared overlap), so a click on the outer remainder of a partially shared
   * wall wrote a key that the renderer then spread over the shared part as
   * well. The unit of the tool is now the same interval the renderer draws.
   */
  private _wallThickHit(raw: number[]): WallThickHit | null {
    return this._editorRuntimeOrThrow()._wallThickHit(raw);
  }

  private get _wallThickHover(): { segs: number[][]; open: boolean; d: string } | null {
    if (!this._markup || this._tool !== 'wallthick' || !this._cursorPt || this._wallDialog) return null;
    const hit = this._wallThickHit(this._cursorPt);
    if (!hit) return null;
    // The visible strip follows the physical wall body. Only a zero-thickness
    // centreline receives a scale-independent visual minimum; hit testing keeps
    // its deliberately generous and separate radius in _wallThickHit().
    const half = wallThickHoverHalfUnits(hit.cm);
    let d = '';
    for (const sg of hit.segs) {
      d += (d ? ' ' : '') + drawWallPreviewD(
        [[sg[0], sg[1]], [sg[2], sg[3]]], half, false,
      );
    }
    return { segs: hit.segs, open: hit.open, d };
  }

  private _wallThickClick(raw: number[]): void {
    return this._editorRuntimeOrThrow()._wallThickClick(raw);
  }

  private _wallThickApply(allRoom: boolean): void {
    return this._editorRuntimeOrThrow()._wallThickApply(allRoom);
  }

  /**
   * One authoritative room-fill projection per render frame. Room polygons and
   * thick-wall opening tunnels consume the same object, so a live HA tick can
   * never update one without the other or drift in palette semantics.
   */
  private _resolvedRoomFills(space: SpaceModel, disp: SpaceDisplay, staticOnly = false, palette = this._fillColors): RoomFillFrame {
    const byRoom = new Map<RoomCfg, ResolvedRoomFill | null>();
    const byId = new Map<string, ResolvedRoomFill | null>();
    for (const room of space.rooms) {
      // The dimmed plan behind the room dialog is a real preview, not a second
      // renderer. Feed its pending selection through this same frame resolver.
      const persistedMode = this._roomDialog && room.id === this._roomEditId
        ? (this._roomFill || disp.fill)
        : roomFillModeOf(disp.fill, room);
      const mode = this._editorSessions.scene?.plainRooms && persistedMode !== 'custom' ? 'none' : persistedMode;
      // #581: the draft obeys the stored-settings rule — only the room's own `custom` mode carries its colour
      const customFill = roomCustomFillOf(disp.customFill, this._roomDialog && room.id === this._roomEditId
        ? { settings: { fill_mode: this._roomFill, custom_fill: this._roomCustomFill } } : room);
      const tempRange = roomTempRangeFromDraft(disp.tempMin, disp.tempMax, room,
        this._roomTempMin, this._roomTempMax, this._roomDialog && room.id === this._roomEditId);
      const resolved = resolveEffectiveRoomFill(
        mode,
        !staticOnly && mode === 'lqi' && room.area ? this._roomLqi(room.area) : null,
        !staticOnly && mode === 'light'
          ? resolvedLightState(resolvedLightSources(
            this._renderPlanHass, this._renderDevices, room, this._virtualLights,
          ))
          : 'none',
        !staticOnly && mode === 'temp' ? this._roomTemp(room) : null,
        tempRange.min,
        tempRange.max,
        palette,
        customFill,
      );
      byRoom.set(room, resolved);
      if (room.id) byId.set(room.id, resolved);
    }
    return { byRoom, byId };
  }

  /** Use the painted draft and current mode to retain only demanded HA rows. */
  private _snapshotConsumerDemand(): SnapshotConsumerDemand {
    return snapshotConsumerDemand({
      spaceId: this._space, rooms: this._curSpaceCfg?.rooms || this._spaceModel()?.rooms || [], markers: this._markers,
      display: this._spaceDisplayForRender(), mode: this._mode, markup: this._markup,
      tooltip: showRoomTooltipOf(this._settings),
      roomPreview: this._roomDialog ? { id: this._roomEditId, fill: this._roomFill } : undefined,
    });
  }

  /** Pending space-dialog values projected through the production resolver. */
  private _spaceDisplayForRender(): SpaceDisplay {
    const current = spaceDisplayOf(this._curSpaceCfg, this._settings);
    const session = this._editorSessions.scene;
    if (session) return { ...current, ...session.display };
    const dialog = this._spaceDialog;
    if (!dialog || dialog.mode !== 'edit' || dialog.spaceId !== this._space) return current;
    return {
      ...current,
      showBorders: dialog.showBorders,
      showNames: dialog.showNames,
      hideDecor: dialog.hideDecor,
      hideOpenings: !dialog.showBorders,
      color: dialog.roomColor,
      opacity: dialog.roomOpacity,
      ...spaceDraftAppearanceOf(dialog,this._curSpaceCfg,this._settings),
      openingAccent3d: dialog.openingAccent3d,
      fill: dialog.fillMode,
      customFill: dialog.customFill ? customFillOf(dialog.customFill) : DEFAULT_CUSTOM_FILL,
      glow: dialog.glowEnabled,
      tempMin: dialog.tempMin,
      tempMax: dialog.tempMax,
      showLqi: signalVisibilityOverrideOf(dialog.showLqiMode),
      cardFontScale: dialog.cardFontScale,
      cardNameScale: dialog.cardNameScale, cardLabelScale: dialog.cardLabelScale,
      labelTemp: dialog.labelTemp,
      labelHum: dialog.labelHum,
      labelCo2: dialog.labelCo2,
      labelLqi: dialog.labelLqi,
      labelLight: dialog.labelLight,
    };
  }

  /** Atomic wall association shared by symbols, wall cuts and tunnel geometry. */
  private _openingWallIndexFor(space: SpaceModel, openCuts: number[][]): {
    key: string; value: OpeningWallIndex;
  } {
    const key = openingWallIndexKey(space.id, space.rooms, this._spaceWalls, openCuts,
      [this._wallKeyPitch, RENDER_UNITS_PER_CM]);
    let value = this._openingWallIndexCache.get(key);
    if (value) {
      // Refresh recency on hit; the pool is intentionally tiny because each
      // entry retains derived wall/tunnel geometry.
      lruWrite(this._openingWallIndexCache, key, value, 4);
    } else {
      this._floorCacheBuilds.openingWallIndex++;
      value = buildOpeningWallIndex(
        space.rooms, this._spaceWalls, openCuts,
        this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
      );
      lruWrite(this._openingWallIndexCache, key, value, 4);
    }
    return { key, value };
  }

  /** Paint geometry extends the existing room floor, not a second colored layer. */
  private _roomFloorPaintFor(space: SpaceModel, viewEndpoint = false, visibleUnderMasonry = false): Map<string, RoomFloorPaint> {
    const hasTunnels = !!this._spaceWalls.length && !!this._openingsR.length;
    if ((!viewEndpoint && this._markup && !this._modeTransitionBusy) || (!hasTunnels && !visibleUnderMasonry))
      return new Map();
    const openCuts = this._openCuts();
    const geometryInputs = this._openingsR.filter(opening => !opening.orphanReason).map(opening => ({
      x: opening.rx, y: opening.ry, angle: opening.angle, length: opening.rlen,
    }));
    const geometryFingerprint = geometryInputs.map(o => `${o.x},${o.y},${o.angle},${o.length}`).join(';');
    const wallIndex = hasTunnels ? this._openingWallIndexFor(space, openCuts) : null;
    const cacheKey = wallIndex ? `${wallIndex.key}|${geometryFingerprint}` : '';
    const tunnels = wallIndex ? (this._openingTunnelCache = floorPoolEntry(this._openingTunnelPool, this._openingTunnelCache,
      cacheKey, () => {
        this._floorCacheBuilds.openingTunnel++;
        return { key: cacheKey, value: openingTunnelGeometriesFromIndex(wallIndex.value, geometryInputs) };
      })).value : [];
    const key = `${this._cleanFloorKey(space.id)}|${cacheKey}${visibleUnderMasonry ? '|translucent-masonry' : ''}`;
    const frame = this._roomFloorPaintCache = floorPoolEntry(this._roomFloorPaintPool, this._roomFloorPaintCache, key, () => {
      this._floorCacheBuilds.roomFloorPaint++;
      const united = this._wallUnionGeometry();
      if (!united) return { key, value: new Map<string, RoomFloorPaint>() };
      const polys = space.rooms.map(roomPoly);
      try {
        const seeds = space.rooms.flatMap((room, index) => {
          const poly = polys[index]; if (!poly) return [];
          const floor = !visibleUnderMasonry && room.id
            ? this._innerRoomContour(space, room.id, openCuts, united.roomGeom) || poly : poly;
          const clean = visibleUnderMasonry ? null : this._cleanFloor(room, floor, space).geom;
          const holes = islandsOf(floor, polys.filter((p, i) => i !== index && !!p) as number[][][]);
          return [{ id: room.id || '#' + index, geom: roomFloorGeometry(floor, holes, clean) }];
        });
        return { key, value: buildRoomFloorPaint(seeds, this._openingsR, tunnels,
          visibleUnderMasonry ? [] : united.components.map(component => component.geom).filter(geom => geom?.length)) };
      } catch {
        // An unprovable extension never paints through masonry or replaces the
        // established clean floor; cache this fallback for the same geometry.
        return { key, value: new Map<string, RoomFloorPaint>() };
      }
    });
    return frame.value;
  }

  private _renderWallBodies(disp: SpaceDisplay, canonical = false): TemplateResult {
    if (!canonical && this._opDrag?.preview && this._editorRuntime)
      return this._editorRuntime._renderOpeningDragBodies(disp, true);
    if (disp && !disp.showBorders && (this._mode === 'view' || this._mode === 'devices'))
      return svg`` as unknown as TemplateResult;
    // With both masonry surfaces explicitly invisible, keep the floor
    // continuous through the wall footprint. A translucent wall still has
    // a full base; openings and the physical model are unchanged in both cases.
    if (this._renderProjection === 'iso' && disp.transparentWalls3d && disp.wallFill.a === 0 && disp.opacity === 0)
      return svg`` as unknown as TemplateResult;
    const united = this._renderProjection === 'iso'
      ? this._isoWallBaseGeometry() : this._wallUnionGeometry();
    if (!united) return svg`` as unknown as TemplateResult;
    const v = this._viewOr(this._baseVb());
    const px = this._renderPixelsPerUnit(v);
    const stroke = disp?.color || '#607d8b';
    // Two independent ways for hatching to become noise: a body too thin to
    // hold stripes, and stripes too close to tell apart (#230 §8.4).
    const solid = wallBodyNeedsSolid(united.depthUnits, px)
      || wallHatchNeedsSolid(wallHatchSceneStep(CANONICAL_VIEW_BASIS.canonicalToScene), px);
    const wf = disp.wallFill;
    // Fill colour UNDER the hatch (owner 2026-08-05): both, never one instead
    // of the other. When the body is thinner than ~3px on screen the hatch
    // collapses into noise — keep the solid fill alone.
    return svg`<g class="wallbodies" style="--room-stroke:${stroke};--wall-fill:${wf.c};--wall-fill-op:${wf.a}">
      ${united.paths.map((component) => svg`
        ${this._renderProjection === 'iso' ? svg`
          <path class="iso-wall-base-paper" data-component=${component.id} d=${component.d}
            fill="#ffffff" fill-rule=${component.fillRule} stroke="none" pointer-events="none"></path>` : nothing}
        <path class="wallbody-fill" data-component=${component.id} d="${component.d}"
          fill="${wf.c}" fill-opacity="${wf.a}" fill-rule=${component.fillRule}
          stroke="none" pointer-events="none"></path>
        <path class="wallbody ${solid ? 'solid' : ''}"
          data-hp="wall" data-id="union" data-kind="union" data-component=${component.id}
          data-hp-startup-wall-depth=${canonical ? united.depthUnits : nothing}
          data-hp-startup-hatch-step=${canonical ? wallHatchSceneStep(CANONICAL_VIEW_BASIS.canonicalToScene) : nothing}
          d="${component.d}" fill="${solid ? 'none' : 'url(#hp-wall-hatch)'}"
          fill-rule=${component.fillRule}
          stroke="${stroke}" stroke-width="${(3 * CANONICAL_VIEW_BASIS.canonicalToScene)}"
          pointer-events="none"></path>`)}
    </g>` as unknown as TemplateResult;
  }

  /**
   * View-only clean-floor perimeter above real wall bodies.
   *
   * The hover follows the same inner face that defines the displayed room
   * area. A nested room is a hole in the hovered room, so its boundary uses the
   * opposite (outward) wall face. Open spans stay dashed in their own layer;
   * doors, windows and gates remain gaps instead of being bridged by a solid accent.
   */
  private _roomHoverContours(space: SpaceModel, room: RoomCfg, poly: number[][], cuts: number[][]) {
    // A parent room also owns the floor-facing side of walls around rooms
    // nested inside it. Keep the room together with its cached polygon so a
    // hole can use the OUTER face of that nested room's wall.
    const others = space.rooms
      .filter((r) => r !== room)
      .map((r) => ({ room: r, poly: roomPoly(r) }))
      .filter((v): v is { room: RoomCfg; poly: number[][] } => !!v.poly);
    const islandPolys = islandsOf(poly, others.map((v) => v.poly));
    const walls = this._spaceWalls;
    const roomWalls = this._wallUnionGeometry()?.roomGeom;
    const floor = walls.length && room.id
      ? (this._innerRoomContour(space, room.id, cuts, roomWalls) || poly)
      : poly;
    const contours: { axis: number[][]; face: number[][] }[] = [{ axis: poly, face: floor }];
    for (const island of islandPolys) {
      const owner = others.find((v) => v.poly === island)?.room;
      let face = island;
      if (walls.length && owner?.id) {
        const profile = roomWallProfile(
          space.rooms, owner.id, walls, cuts,
          this._wallKeyPitch, RENDER_UNITS_PER_CM, NORM_W,
        );
        if (profile) face = outsetContour(profile.poly, profile.offsets) || island;
      }
      contours.push({ axis: island, face });
    }
    return contours;
  }

  private _roomInSection(space: SpaceModel, point: number[]): RoomCfg | undefined {
    const key = `${this._cleanFloorKey(space.id)}|${RENDER_UNITS_PER_CM}`;
    if (this._sectionRooms?.key !== key) {
      const cuts = this._openCuts();
      const regions = space.rooms.flatMap((room, index) => {
        const poly = roomPoly(room);
        if (!poly) return [];
        const [boundary, ...islands] = this._roomHoverContours(space, room, poly, cuts);
        return [{ index, floor: this._cleanFloor(room, boundary.face, space), holes: islands.map(island => island.face) }];
      });
      // Match the plan's paint order if old room records overlap.
      this._sectionRooms = { key, regions: regions.reverse() };
    }
    const region = this._sectionRooms.regions.find(({ floor, holes }) =>
      (floor.geom ? pointInPhysicalGeometry(point, floor.geom) : pointInPolygon(point, floor.floor))
      && !holes.some(hole => pointInPolygon(point, hole)));
    return region && space.rooms[region.index];
  }

  private _roomHoverPaths(space: SpaceModel): { fillD: string; outlineD: string } | null {
    if (this._mode === 'plan') return this._editorRuntime?.roomFaceHoverPaths || null;
    const hover = this._hoverRoom;
    if (this._mode !== 'view' || !hover || hover.space !== space.id) return null;
    const room = space.rooms.find((r) => r === hover.room || (!!r.id && r.id === hover.room.id));
    const poly = room && roomPoly(room);
    if (!room || !poly) return null;
    const allOpenCuts = this._openCuts();
    const [boundary, ...islands] = this._roomHoverContours(space, room, poly, allOpenCuts);
    const floor = boundary.face;
    const eps = this._gridPitch * 0.02;
    const openCuts = allOpenCuts.filter((cut) => {
      const midpoint = [(cut[0] + cut[2]) / 2, (cut[1] + cut[3]) / 2];
      return poly.some((point, index) => distToSegment(
        midpoint, [point[0], point[1], ...poly[(index + 1) % poly.length]],
      ) <= eps * 4);
    });
    // Flat hover cuts every physical opening, including hidden symbols. In
    // 3D the outline is at the wall section: masonry above a low opening is
    // continuous. Reuse the actual opening basis, including sill and cut height.
    const section = this._renderProjection === 'iso' ? this._renderIsoScene?.physical : null;
    // From data, not from the lazily presented world (#1777).
    const atFloor = !!foregroundCutMode(section, this._spaceDisplayForRender().lowerWalls3d);
    const sectionOpenings = section && new Map(section.openings.map(o => [o.id, o]));
    const openings = this._openingsR.flatMap(opening => {
      const basis = sectionOpenings?.get(opening.id);
      if (!basis) return [opening];
      // At floor level the contour continues under sills and breaks at thresholds.
      const reachesCut = ({ hiddenByCut, apertureTop, wallHeight, windowProfile }: typeof basis) =>
        atFloor ? (windowProfile?.frameBottom ?? 0) <= 1e-6 : !hiddenByCut && apertureTop >= wallHeight - 1e-6;
      if (!basis.sections) return reachesCut(basis) ? [opening] : [];
      return basis.sections.filter(reachesCut).map(({ interval: [start, end] }) => offsetOpeningProjection(opening,
        ((start + end) / 2 - .5) * opening.rlen, (end - start) * opening.rlen));
    });
    const openingCuts = this._roomWallOpeningInputs(openings, space).map((o) => {
      const rad = (o.angle * Math.PI) / 180;
      const dx = (Math.cos(rad) * o.length) / 2;
      const dy = (Math.sin(rad) * o.length) / 2;
      return [o.x - dx, o.y - dy, o.x + dx, o.y + dy];
    });
    // Cuts are stored on wall centrelines. Project each relevant cut onto the
    // clean-floor face before trimming; otherwise a door on a thick wall would
    // no longer intersect the inset hover contour.
    const cutOnFace = (cut: number[], axis: number[][], face: number[][]): number[] | null => {
      const cx = cut[2] - cut[0], cy = cut[3] - cut[1];
      const cLen = Math.hypot(cx, cy);
      if (cLen < eps) return null;
      const cux = cx / cLen, cuy = cy / cLen;
      const mx = (cut[0] + cut[2]) / 2, my = (cut[1] + cut[3]) / 2;
      let belongs = false;
      for (let i = 0; i < axis.length; i++) {
        const a = axis[i], b = axis[(i + 1) % axis.length];
        const ex = b[0] - a[0], ey = b[1] - a[1];
        const eLen = Math.hypot(ex, ey);
        if (eLen < eps || Math.abs(cux * (ey / eLen) - cuy * (ex / eLen)) > 0.05) continue;
        if (distToSegment([mx, my], [a[0], a[1], b[0], b[1]]) <= eps * 4) {
          belongs = true;
          break;
        }
      }
      if (!belongs) return null;

      let best: { a: number[]; b: number[]; d: number } | null = null;
      for (let i = 0; i < face.length; i++) {
        const a = face[i], b = face[(i + 1) % face.length];
        const ex = b[0] - a[0], ey = b[1] - a[1];
        const eLen = Math.hypot(ex, ey);
        if (eLen < eps || Math.abs(cux * (ey / eLen) - cuy * (ex / eLen)) > 0.05) continue;
        const d = distToSegment([mx, my], [a[0], a[1], b[0], b[1]]);
        if (!best || d < best.d) best = { a, b, d };
      }
      if (!best) return null;
      const fx = best.b[0] - best.a[0], fy = best.b[1] - best.a[1];
      const fLen = Math.hypot(fx, fy) || 1;
      const nx = -fy / fLen, ny = fx / fLen;
      const shift = (best.a[0] - mx) * nx + (best.a[1] - my) * ny;
      return [
        cut[0] + nx * shift, cut[1] + ny * shift,
        cut[2] + nx * shift, cut[3] + ny * shift,
      ];
    };

    const rawCuts = openCuts.concat(openingCuts);
    const d = [boundary, ...islands].map(({ axis, face }) => {
      const cuts = rawCuts
        .map((cut) => cutOnFace(cut, axis, face))
        .filter((cut): cut is number[] => !!cut);
      if (!cuts.length) {
        return `M ${face.map((p) => `${p[0]} ${p[1]}`).join(' L ')} Z`;
      }
      return outlineWithout(face, cuts, eps)
        .map((sg) => `M ${sg[0]} ${sg[1]} L ${sg[2]} ${sg[3]}`)
        .join(' ');
    }).filter(Boolean).join(' ');
    if (!d) return null;
    const pathOf = (points: number[][]) =>
      `M ${points.map((p) => `${p[0]} ${p[1]}`).join(' L ')} Z`;
    const cleanFloor = this._cleanFloor(room, floor, space).path || pathOf(floor);
    const fillD = [cleanFloor, ...islands.map(island => pathOf(island.axis))].join(' ');
    return { fillD, outlineD: d };
  }

  private _renderRoomHoverFill(
    paths: { fillD: string; outlineD: string } | null,
  ): TemplateResult {
    return svg`<g class="room-hover room-hover-fill-layer" pointer-events="none">
      <path class="room-hover-fill" data-hp-live-room-hover="fill"
        d="${paths?.fillD || ''}" ?hidden=${!paths} fill-rule="evenodd"></path>
    </g>` as unknown as TemplateResult;
  }

  private _renderRoomHoverOutline(
    paths: { fillD: string; outlineD: string } | null,
  ): TemplateResult {
    return svg`<g class="room-hover room-hover-outline-layer" pointer-events="none">
      <path class="room-hover-halo" data-hp-live-room-hover="halo"
        d="${paths?.outlineD || ''}" ?hidden=${!paths}></path>
      <path class="room-hover-outline" data-hp-live-room-hover="outline"
        d="${paths?.outlineD || ''}" ?hidden=${!paths}></path>
    </g>` as unknown as TemplateResult;
  }

  /** Hover highlight for the wall-thickness tool (SVG). */
  private _renderWallThickUi(): TemplateResult {
    if (!this._editorRuntime) return svg`` as unknown as TemplateResult;
    return this._editorRuntimeOrThrow()._renderWallThickUi();
  }

  /** Thickness input popover, anchored in stage % like measure labels. */
  private _renderWallThickDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderWallThickDialog();
  }

  private _openingAt(raw: readonly number[]): RenderOpening | null {
    return this._editorRuntimeOrThrow()._openingAt(raw);
  }

  private _resolveOpeningPlacement(raw: readonly number[]): OpeningPlacementCandidate | null {
    return this._editorRuntimeOrThrow()._resolveOpeningPlacement(raw);
  }

  private _activateOpeningPlacement(type: OpeningPlacementType): void {
    return this._editorRuntimeOrThrow()._activateOpeningPlacement(type);
  }

  private _clearOpeningPlacement(clearPreset: boolean): void {
    if (!this._editorRuntime) {
      this._openingHoverCandidate = null;
      this._openingJambBlockCm = null;
      if (clearPreset) {
        this._openingPreset = null;
        this._openingRebindId = null;
      }
      return;
    }
    return this._editorRuntimeOrThrow()._clearOpeningPlacement(clearPreset);
  }

  /** Opening tool: click an existing opening to edit it, or a wall to place one. */
  private _openingClick(raw: number[]): void {
    return this._editorRuntimeOrThrow()._openingClick(raw);
  }

  /** Open the properties dialog for an existing opening. */
  private _editOpening(o: RenderOpening): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._editOpening(o);
  }

  /** Drag an opening along the walls (view mode): it re-snaps continuously. */
  private _opPointerDown(ev: PointerEvent, o: OpeningCfg): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._opPointerDown(ev, o);
  }

  private _opPointerMove(ev: PointerEvent, o: OpeningCfg): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._opPointerMove(ev, o);
  }

  private _opPointerUp(ev: PointerEvent, o: OpeningCfg): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._opPointerUp(ev, o);
  }

  /** Click: the status card (delayed so a double click can cancel it). */
  private _opClick(ev: MouseEvent, o: RenderOpening): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._opClick(ev, o);
  }

  private _saveOpening(): void {
    return this._editorRuntimeOrThrow()._saveOpening();
  }

  private _rebindPartitionOpening = (): void => {
    return this._editorRuntimeOrThrow()._rebindPartitionOpening();
  }

  /** Contact-sensor candidates: door/window/gate-like classes first, then the rest. */
  private _contactCandidates(): { value: string; label: string }[] {
    return this._editorRuntimeOrThrow()._contactCandidates();
  }

  private _lockCandidates(): { value: string; label: string }[] {
    return this._editorRuntimeOrThrow()._lockCandidates();
  }

  /** Merge: first click picks a room, second picks the room to merge it with. */
  private _mergeClick(raw: number[]): void {
    return this._editorRuntimeOrThrow()._mergeClick(raw);
  }

  private _commitMerge(): void {
    return this._editorRuntimeOrThrow()._commitMerge();
  }

  /** Split: click the room, then two points on its walls. */
  private _splitClick(raw: number[]): void {
    return this._editorRuntimeOrThrow()._splitClick(raw);
  }

  private get _contourClosed(): boolean {
    // Legacy/split dialog closure appends a render-only edge and records its
    // thickness separately. #173 graph closure persists the terminal segment
    // in the draft, so it must stay editable after Cancel.
    return this._path.length >= 4
      && this._samePt(this._path[0], this._path[this._path.length - 1])
      && (this._closingWallCm != null || !this._activeWallChainId);
  }

  /** One resolved architectural candidate shared by hover and click. */
  private get _openingPreview(): OpeningPlacementCandidate | null {
    const preset = this._openingPreset;
    if (this._tool !== 'opening' || !preset || !this._cursorPt) return null;
    const raw = this._cursorPt;
    const cached = this._openingHoverCandidate;
    if (cached && sameOpeningPlacementInput(
      cached, [raw[0], raw[1]], preset.revision, this._cfgEpoch,
    )) return cached;
    // an existing opening under the cursor will be edited, not added — no preview
    if (this._openingAt(raw)) {
      this._openingHoverCandidate = null;
      return null;
    }
    const resolved = this._resolveOpeningPlacement(raw);
    this._openingHoverCandidate = resolved;
    return resolved;
  }

  /** The rulers to draw right now: from the DRAG of an existing opening, or
   *  from the PLACEMENT preview of a new one — identical badges either way. */
  private get _opMeasureView(): OpMeasure | null {
    return this._opMeasure || this._openingPreview?.measure || null;
  }

  /** Save a room with an optional HA-area binding.
   *  An area supplies the fallback name; a room without one needs a name. */
  private _saveRoom(): void {
    return this._editorRuntimeOrThrow()._saveRoom();
  }

  /** Revalidate and apply every queued answer as one geometry transaction. */
  private _applyWallFaceBatch(): void {
    return this._editorRuntimeOrThrow()._applyWallFaceBatch();
  }

  private _commitRoom(): void {
    return this._editorRuntimeOrThrow()._commitRoom();
  }

  private _cancelPath(): void {
    return this._editorRuntimeOrThrow()._cancelPath();
  }

  /** Cancel a room flow without applying geometry; graph batches keep their terminal draft. */
  private _roomDialogCancel(): void {
    return this._editorRuntimeOrThrow()._roomDialogCancel();
  }

  /** HA areas not yet assigned to any room in the config. */
  private get _freeAreas(): any[] {
    const used = new Set<string>();
    for (const sp of this._serverCfg?.spaces || [])
      for (const r of sp.rooms || []) if (r.area) used.add(r.area);
    for (const decision of this._wallFaceBatch?.decisions || [])
      if (decision.create && decision.area) used.add(decision.area);
    return Object.values<any>(this.planHost.environment.registry.areas)
      .filter((a) => !used.has(a.area_id))
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }

  // ================= DEVICE EDITOR (markers) =================

  private _openDeviceInbox(): void {
    return this._editorRuntimeOrThrow()._openDeviceInbox();
  }

  private _closeMarkerDialog(): void {
    return this._editorRuntimeOrThrow()._closeMarkerDialog();
  }

  private _deviceInboxRows(): DeviceInboxRow[] {
    return this._editorRuntimeOrThrow()._deviceInboxRows();
  }

  private _openInboxMarker(row: DeviceInboxRow, add = false): void {
    return this._editorRuntimeOrThrow()._openInboxMarker(row, add);
  }

  private _findInboxDevice(row: DeviceInboxRow): void {
    return this._editorRuntimeOrThrow()._findInboxDevice(row);
  }

  private _openMarkerDialog(d?: DevItem, viewSettings = false, externalCurrent?: () => boolean): void {
    this._warmMarker.cancel();
    const request = ++this._markerDialogRequest;
    if (!deviceEditorAllowed(this._canEdit, this._kiosk) || viewSettings && !this._loadOk) {
      if (viewSettings) this._showToast(this._t('toast.device_settings_unavailable'), 'toast.device_settings_unavailable');
      return;
    }
    if (viewSettings) { this._interruptViewGesture(); this._closeInfoCard(); }
    const modeRequest = this._editorModeRequest, navigation = this._editorRuntime?.navigationIntent;
    const cardConfig = this._config;
    const epoch = this._adoption.adoptionEpoch, layoutRev = this._layoutRev, authorityCurrent = this._configWriteGuard();
    const context = { spaceId: this._space, id: d?.id ?? '' }, bindingKey = d ? markerSettingsTargetKey(d) : '';
    const current = (): DevItem | null => (!externalCurrent || externalCurrent()) && request === this._markerDialogRequest && this.isConnected
      && this._mode === 'view' && modeRequest === this._editorModeRequest
      && (navigation === undefined || navigation === this._editorRuntime?.navigationIntent)
      && this._loadOk && authorityCurrent() && deviceEditorAllowed(this._canEdit, this._kiosk)
      && cardConfig === this._config
      && epoch === this._adoption.adoptionEpoch && layoutRev === this._layoutRev && !this._otherDialogsBlocked
      ? currentMarkerSettingsDevice(this._displayDevices, this._space, context, bindingKey) : null;
    const open = (): void => {
      if (viewSettings) { const target = current(); if (target) this._editorRuntime?._openMarkerDialog(target, current); }
      else this._editorRuntime?._openMarkerDialog(d);
    };
    if (viewSettings && !current()) return;
    if (!this._editorRuntime) {
      void this._ensureEditorRuntime().then((ready) => {
        if (ready && request === this._markerDialogRequest && this.isConnected
            && deviceEditorAllowed(this._canEdit, this._kiosk)) open();
      });
      return;
    }
    open();
  }

  /** Binding candidates: HA devices + group/helper entities, minus the ones already placed. */
  private _bindingCandidates(): { value: string; label: string; sub: string }[] {
    return this._editorRuntimeOrThrow()._bindingCandidates();
  }

  /** A closed outline may intentionally remain a set of independent walls. */
  private _keepClosedAsPartitions = (): void => {
    return this._editorRuntimeOrThrow()._keepClosedAsPartitions();
  }

  /** All independent physical bodies in render units. Physics intentionally
   * does not depend on show_borders. */
  private _physicalBodiesR(space: SpaceModel | undefined = this._spaceModel()): number[][][] {
    if (!space) return [];
    const key = physicalBodiesKey(this._floorKey(space.id), RENDER_UNITS_PER_CM);
    return (this._physicalBodiesCache = floorPoolEntry(this._physicalBodiesPool, this._physicalBodiesCache, key, () => {
      this._floorCacheBuilds.physicalBodies++;
      const parts = physicalBodyParts(
        space, RENDER_UNITS_PER_CM, this._gridPitch * 0.0002,
        this._partitionOpeningCuts(space),
      );
      return { key, ...parts, rawPatches: parts.rawPatches };
    })).all;
  }

  /** Per-record bodies remain the editor/furniture identity surface. */
  private _rawPhysicalBodiesR(space: SpaceModel | undefined = this._spaceModel()): number[][][] {
    if (!space) return [];
    this._physicalBodiesR(space);
    const frame = this._physicalBodiesCache;
    return frame ? [...frame.partitions, ...frame.columns] : [];
  }

  /** Cached clean floor. A cheap bbox pass is the spatial index needed for
   * rooms which touch only a small subset of independent bodies. */
  private _cleanFloor(
    room: RoomCfg, floor: number[][], space: SpaceModel | undefined = this._spaceModel(),
  ): CleanFloorResult {
    if (this._mode === 'view' && space && this._floorPreparedRooms?.frame.cleanKey === this._cleanFloorKey(space.id)) {
      const key = `${this._floorPreparedRooms.frame.cleanKey}|${room.id || '#' + space.rooms.indexOf(room)}`;
      const prepared = this._floorPreparedRooms.clean.get(key);
      if (prepared) return prepared;
    }
    return cleanFloorForRoom({
      room, floor, space, floorKey: this._cleanFloorKey,
      resizePreview: !!this._resize?.preview,
      cache: this._cleanFloorCache,
      physicalBodies: (model) => this._physicalBodiesR(model),
      onBuild: () => { this._floorCacheBuilds.cleanFloor++; },
    });
  }

  /** Effective auto icon for a binding selected but not saved yet. */
  private _autoIconForBinding(binding: string): string {
    return autoIconForBinding(
      this._fullRegistryHass, binding, () => this._bindingStatus(binding),
      this._iconRules, this.planHost.environment.states,
    );
  }

  /** List of rooms across all spaces for a virtual device. */
  private _allRoomsFlat(): { value: string; label: string }[] {
    const res: { value: string; label: string }[] = [];
    for (const sp of this._serverCfg?.spaces || []) {
      for (const r of sp.rooms || []) {
        if (r.area) {
          res.push({ value: sp.id + '#' + r.area, label: (sp.title || sp.id) + ' · ' + r.name });
        } else if (r.id) {
          // sub-area room (no HA area): manual placement by room id — issue #3
          res.push({
            value: sp.id + '#@' + r.id,
            label: (sp.title || sp.id) + ' · ' + r.name + ' · ' + this._t('marker.subarea'),
          });
        }
      }
    }
    return res;
  }

  /** Readable error text (never “[object Object]”). */
  private _errText(e: any): string {
    if (!e) return this._t('err.unknown');
    if (typeof e === 'string') return e;
    const configErrorKey = configWriteErrorKey(e);
    if (configErrorKey) return this._t(configErrorKey);
    if (e.code === 'invalid_passage_fields') {
      // #42: structured JSON details first; the legacy "space=..;.." format
      // stays accepted for one beta (deprecated 2026-08-30, remove with the
      // next stable) while old backends are still around.
      const raw = String(e.message || e.error || '');
      let spaceId = '', fieldList: string[] = [];
      try {
        const details = JSON.parse(raw);
        spaceId = String(details.space ?? '');
        fieldList = Array.isArray(details.fields) ? details.fields.map(String) : [];
      } catch {
        const match = raw.match(/space=([^;]*);\s*opening=([^;]*);\s*fields=([^;]*)/);
        if (match) { spaceId = match[1]; fieldList = match[3].split(',').filter(Boolean); }
      }
      if (spaceId || fieldList.length) {
        const space = this._serverCfg?.spaces
          ?.find((item: { id?: unknown }) => String(item.id) === spaceId);
        const labels: Record<string, I18nKey> = {
          contact: 'opening.contact_label', lock: 'opening.lock_label', invert: 'opening.invert',
          flip_h: 'opening.flip_h', flip_v: 'opening.flip_v',
        };
        const fields = fieldList
          .map((field) => labels[field] ? this._t(labels[field]) : field).join(', ');
        return this._t('opening.invalid_passage_fields', {
          room: space?.title || spaceId, fields,
        });
      }
    }
    if (e.code === 'invalid_partition_opening_jamb_margin') {
      const raw = String(e.message || e.error || '');
      let marginCm = NaN;
      try {
        marginCm = Number(JSON.parse(raw).margin_cm);
      } catch {
        const match = raw.match(/margin_cm=([^;}"]*)/); // legacy format, one beta
        marginCm = match ? Number(match[1]) : NaN;
      }
      if (Number.isFinite(marginCm)) {
        return this._t('opening.partition_jamb_margin', {
          distance: formatLength(marginCm, this._imperial),
        });
      }
    }
    // #42 code-first: a backend code always renders a localized message —
    // the raw English e.message goes to the console for debugging, never
    // into the DOM. Errors WITHOUT a code (plain JS failures) keep showing
    // their message: there is nothing better to show.
    if (e.code != null) {
      const key = `backup.error.${e.code}` as I18nKey;
      const localized = this._t(key);
      if (e.message) console.warn('[houseplan] backend error', e.code, e.message);
      return localized !== key ? localized : this._t('err.code', { code: e.code });
    }
    if (e.message) return e.message;
    if (e.error) return e.error;
    try {
      return JSON.stringify(e);
    } catch {
      return String(e);
    }
  }

  /** Persist only deliberate role/appearance edits; untouched legacy absence stays absent. */
  private _markerLightFields(d: NonNullable<HouseplanCard['_markerDialog']>): Partial<Marker> {
    return this._editorRuntimeOrThrow()._markerLightFields(d);
  }

  /** Preserve absent/default and legacy cover until the user edits the select. */
  private _markerTapActionFields(
    d: NonNullable<HouseplanCard['_markerDialog']>,
  ): Pick<Marker, 'tap_action'> | Record<string, never> {
    return this._editorRuntimeOrThrow()._markerTapActionFields(d);
  }

  /** Preserve absence and stale/future literals until this exact selector is edited. */
  private _markerToggleEntityFields(
    d: NonNullable<HouseplanCard['_markerDialog']>,
  ): Pick<Marker, 'toggle_entity'> | Record<string, never> {
    return this._editorRuntimeOrThrow()._markerToggleEntityFields(d);
  }

  private async _saveMarker(): Promise<void> {
    return this._editorRuntimeOrThrow()._saveMarker();
  }

  private async _deleteMarker(): Promise<void> {
    return this._editorRuntimeOrThrow()._deleteMarker();
  }

  private _normPos(space: string, x: number, y: number): { s: string; x: number; y: number } {
    return { s: space, x: x / NORM_W, y: y / NORM_W };
  }

  // ================= SPACE MANAGEMENT =================

  private _spaceDialogUsesOnboardingRuntime(mode: 'edit' | 'create'): boolean {
    return mode === 'create' && !this._editorRuntime && (
      !!this._onboardingRuntime
      ||
      (this._serverCfg?.spaces.length || 0) === 0
      || this._importTotal > 0
      || this._importQueue.length > 0
    );
  }

  private _spaceRuntimeOrThrow(): import('./houseplan-onboarding-runtime').HouseplanOnboardingRuntime {
    if (!this._onboardingRuntime) throw new Error('Houseplan onboarding runtime is not loaded');
    return this._onboardingRuntime;
  }

  private _openSpaceDialog(mode: 'edit' | 'create', spaceId?: string, sessionAsked = false): void {
    if (this._kiosk || mode === 'create' && this._model.length === 0 && (this._backupImportIntent.loading || this._backupImportDialog)) return;
    // A new floor closes the open editor: its unsaved changes are settled first.
    if (mode === 'create' && !sessionAsked && this._editorSessions.deferSpace(() => this._openSpaceDialog(mode, spaceId, true))) return;
    if (this._spaceDialogUsesOnboardingRuntime(mode)) {
      if (this._onboardingRuntime) {
        this._onboardingRuntime._openSpaceDialog(mode, spaceId);
        return;
      }
      void this._ensureOnboardingRuntime().then((ready) => {
        if (ready && !this._kiosk && !(mode === 'create' && this._model.length === 0 && (this._backupImportIntent.loading || this._backupImportDialog))) {
          this._spaceRuntimeOrThrow()._openSpaceDialog(mode, spaceId);
        }
      });
      return;
    }
    if (!this._editorRuntime) {
      void this._ensureEditorRuntime().then((ready) => {
        if (ready) this._openSpaceDialog(mode, spaceId);
      });
      return;
    }
    return this._editorRuntime._openSpaceDialog(mode, spaceId);
  }

  /** Background file selection: stage the file (limit, #39 guard) and read its aspect ratio. */
  private async _pickPlanFile(ev: Event): Promise<void> {
    if (this._onboardingRuntime && this._spaceDialogUsesOnboardingRuntime('create')) {
      return this._onboardingRuntime._pickPlanFile(ev);
    }
    return this._editorRuntimeOrThrow()._pickPlanFile(ev);
  }

  /**
   * Plans that are on the server but not attached anywhere are not garbage —
   * the component never deletes them (docs/SCOPE.md), which only makes sense if
   * they can be found again. This is that: detach a plan, come back later, pick
   * it out of the list. It is also the only way one is ever deleted.
   */
  private _toggleServerPlans = async (): Promise<void> => {
    if (this._onboardingRuntime && this._spaceDialogUsesOnboardingRuntime('create')) {
      return this._onboardingRuntime._toggleServerPlans();
    }
    return this._editorRuntimeOrThrow()._toggleServerPlans();
  }

  /** The in-flight proportions read for the last picked saved plan. Save
   *  awaits it rather than shipping whatever was there before (HP-1490-04). */
  private _aspectJob: Promise<number> | null = null;

  private _useServerPlan(url: string): void {
    if (this._onboardingRuntime && this._spaceDialogUsesOnboardingRuntime('create')) {
      return this._onboardingRuntime._useServerPlan(url);
    }
    return this._editorRuntimeOrThrow()._useServerPlan(url);
  }

  private async _deleteServerPlan(name: string): Promise<void> {
    if (this._onboardingRuntime && this._spaceDialogUsesOnboardingRuntime('create')) {
      return this._onboardingRuntime._deleteServerPlan(name);
    }
    return this._editorRuntimeOrThrow()._deleteServerPlan(name);
  }

  private async _saveSpaceDialog(): Promise<void> {
    if (this._onboardingRuntime && this._spaceDialogUsesOnboardingRuntime('create')) {
      return this._onboardingRuntime._saveSpaceDialog();
    }
    return this._editorRuntimeOrThrow()._saveSpaceDialog();
  }

  private async _deleteSpace(): Promise<void> {
    return this._editorRuntimeOrThrow()._deleteSpace();
  }

  /** Immediate config save with a revision bump (no debounce).

  On a rev conflict the local copy is refreshed before rethrowing, so the
  user's retry starts from the fresh config instead of hitting the same
  conflict again. */
  private async _saveConfigNow(): Promise<void> {
    return this._editorRuntimeOrThrow()._saveConfigNow();
  }

  // ================= FLOORS IMPORT WIZARD =================

  /** Open the space dialog for the next queued floor (title prefilled, plan required). */
  private _openNextImport(): void {
    if (this._onboardingRuntime) return this._onboardingRuntime._openNextImport();
    return this._editorRuntimeOrThrow()._openNextImport();
  }

  /** Skip the current floor of the wizard without creating a space. */
  private _skipImport(): void {
    if (this._onboardingRuntime) return this._onboardingRuntime._skipImport();
    return this._editorRuntimeOrThrow()._skipImport();
  }

  private _renderImportDialog(): TemplateResult {
    if (this._onboardingRuntime) return this._onboardingRuntime._renderImportDialog();
    return this._editorRuntimeOrThrow()._renderImportDialog();
  }

  // ================= SUN ON THE PLAN (docs/SUN.md) =================

  /** Preview lighting edits only. The plan keeps the saved background until Save. */
  private _sunSpace(): any {
    const sd = this._spaceDialog;
    const saved = lightingSpaceOf(this._curSpaceCfg?.settings, this._settings);
    if (!sd || sd.mode !== 'edit' || sd.spaceId !== this._space) return saved;
    return {
      ...saved,
      north_deg: sd.northDeg ?? undefined,
      sun_rays: sd.sunRays,
      moon: sd.moon, sun_ray_origin: sd.sunRayOrigin, glow_radius_cm: sd.glowRadiusCm,
      fill_colors: sd.lightColors,
      time_lighting_3d: sd.timeLighting3d,
      constant_light_3d: sd.constantLight3d,
    };
  }

  /** Effective compass; null = the whole sun feature is inert (docs/SUN.md). */
  private _effNorth(): number | null {
    return northDegOf({}, this._sunSpace());
  }

  private _effBgMode(): 'static' | 'daynight' {
    return bgModeOf(this._settings, this._sunSpace());
  }

  /** Current four-phase environment. Editors stay static; #101 supplies viewWeight. */
  private _dayCycleState(now: Date | number = new Date()): DayCycleState | null {
    const viewWeight = Math.max(this._modeTransitionVisual?.viewWeight ?? 0, this._mode === 'view' ? 1 : 0);
    if (viewWeight <= 0 || this._effBgMode() !== 'daynight') return null;
    return resolveDayCycle(this._renderPlanHass, now);
  }

  /** #718 K1/K5: the moon's phase without an environment (static background, moon on, View). */
  private _moonSkyState(): DayCycleState | null {
    return moonSkyState(this._sunSpace(), this._effBgMode() === 'daynight',
      Math.max(this._modeTransitionVisual?.viewWeight ?? 0, this._mode === 'view' ? 1 : 0), this._renderPlanHass);
  }

  private _dayCycleTick = (): void => {
    if (!this.isConnected || this.ownerDocument.visibilityState === 'hidden') return;
    const [state, key] = this._environmentClock();
    if (!state) {
      if (this._dayCycleTimer) { clearInterval(this._dayCycleTimer); this._dayCycleTimer = 0; }
      this._dayCycleClockKey = '';
      return;
    }
    if (key === this._dayCycleClockKey) return;
    this._dayCycleClockKey = key;
    this.requestUpdate();
  };

  /** While visible, keep the clock fallback and moving lunar light up to date. */
  private _syncDayCycleClock(): void {
    const [state, key] = this._environmentClock();
    this._dayCycleClockKey = key;
    const needsTimer = (state?.source === 'clock' || (state && state.phase !== 'day'
      && this._renderProjection === 'iso' && this._needsSkyClock()))
      && this.ownerDocument.visibilityState !== 'hidden' && this.isConnected;
    if (needsTimer && !this._dayCycleTimer) {
      this._dayCycleTimer = window.setInterval(this._dayCycleTick, 30_000);
    } else if (!needsTimer && this._dayCycleTimer) {
      clearInterval(this._dayCycleTimer);
      this._dayCycleTimer = 0;
    }
  }

  private _needsSkyClock(): boolean {
    return this._sunSpace().time_lighting_3d !== false || (this._effSunRays() && this._effNorth() !== null);
  }

  private _environmentClock(now: Date | number = new Date()): [DayCycleState | null, string] {
    const base = dayCycleClock(this._dayCycleState(now), this._moonSkyState());
    if ((this._modeTransitionVisual?.viewWeight ?? (this._mode === 'view' ? 1 : 0)) <= 0) return base;
    const clock = backgroundClock(base, spaceBackgroundOf(this._sunSpace().background_images), this._renderPlanHass, now);
    if (this._renderProjection !== 'iso') return clock;
    // A static canvas still has a day cycle. The Moon also moves between HA updates.
    const sky = clock[0] ?? resolveDayCycle(this._renderPlanHass, now);
    const minute = this._needsSkyClock() && (sky.phase !== 'day' || sky.source === 'clock')
      && now instanceof Date ? Math.floor(now.getTime() / 60000) : '';
    return [sky, clock[1] + '|' + sky.phase + '|' + minute];
  }

  private _dayCycleVisibility(signal: PageVisibilitySignal): void {
    if (signal.kind === 'hidden') {
      if (this._dayCycleTimer) { clearInterval(this._dayCycleTimer); this._dayCycleTimer = 0; }
      return;
    }
    this._dayCycleTick();
    this._syncDayCycleClock();
  }

  private _effSunRays(): boolean {
    return sunRaysOn({}, this._sunSpace());
  }

  private _effSunRayOrigin(): SunRayOrigin { return sunRayOriginOf(this._sunSpace()); }

  /**
   * Window light wedges (docs/SUN.md): view/kiosk only. Geometry recomputes
   * ONLY when the memo key changes — sun attributes tick every ~30-120 s and
   * everything else in `hass` must not trigger the polygon clipping.
   */
  private _sunRooms(space: SpaceModel) {
    return space.rooms
      .map(r => ({ id: r.id || '', poly: roomPoly(r), sunTransparent: r.settings?.sun_transparent === true }))
      .filter((r): r is { id: string; poly: number[][]; sunTransparent: boolean } => !!r.id && !!r.poly);
  }

  private _sunInputs(space: SpaceModel, zeroWalls: ReturnType<HouseplanCard['_zeroWalls']>, windows: SunWindow[]) {
    const rooms = this._sunRooms(space);
    const access = resolveSunAccess(rooms);
    const walls = this._spaceWalls;
    const openCuts = zeroWalls.contour;
    const openingWallIndex = this._openingWallIndexFor(space, openCuts).value;
    const innerByRoom: Record<string, number[][]> = {};
    const wallDepthByOpening: Record<string, number> = {};
    const roomWalls = this._wallUnionGeometry()?.roomGeom;
    if (walls.length) {
      for (const r of rooms) {
        const inn = this._innerRoomContour(space, r.id, openCuts, roomWalls);
        if (inn) innerByRoom[r.id] = inn;
      }
      for (const o of windows) {
        const face = openingInnerFaceOffsetFromIndex(
          openingWallIndex, { x: o.x, y: o.y, angle: o.angle, length: o.length },
        );
        if (face.cm > 0) {
          wallDepthByOpening[o.id] = wallCmToUnits(face.cm, RENDER_UNITS_PER_CM);
        }
      }
    }
    // A two-point body has zero area at rest, but its extrusion along the
    // sun direction is a real shadow polygon. This is the exact-line
    // counterpart of Glow's visibility barrier and never affects floor area.
    const occluders = [
      ...this._physicalBodiesR(space),
      ...sunBarrierLines(rooms, access, zeroWalls.barriers, zeroWalls.contour)
        .map((line) => [[line[0], line[1]], [line[2], line[3]]]),
    ];
    return {
      rooms, windows, occluders, access,
      innerByRoom: walls.length ? innerByRoom : undefined,
      wallDepthByOpening: walls.length ? wallDepthByOpening : undefined,
    };
  }

  private _renderSunRays(space: SpaceModel, capture3d?: {
    physical: { wallHeight?: number; openings: readonly import('./iso-openings').IsoOpeningBasis[] };
    source?: import('./plan-3d-sky').WindowSource;
    accept: (beams: readonly import('./iso-sun').IsoSunLight[]) => void;
  }): TemplateResult {
    const empty = svg`` as unknown as TemplateResult;
    // An explicit switch off (or leaving View) is a hard gate. A natural 3D
    // horizon change is blended separately by the WebGL light-motion layer.
    // Logical mode changes at transition start. Keep the outgoing view-only
    // layer alive until #101's `viewWeight` reaches zero instead of dropping
    // the rays in frame zero.
    const transitionViewWeight = this._modeTransitionVisual?.viewWeight ?? 0;
    if ((this._editing && transitionViewWeight <= 0) || !this._effSunRays()) {
      this._sunFadeReset();
      return empty;
    }
    const north = this._effNorth();
    const sun = north !== null ? (capture3d ? capture3d.source : sunStateOf(this._renderPlanHass)) : null;
    if (!sun || sun.elevation <= 0) { this._sunFadeReset(); return empty; }
    const alpha = rayPeakAlpha();
    // The ONE thing that fades (owner 2026-08-03): the 3° threshold. Above it
    // the layer is there at full strength, below it gone — with a 2 s CSS
    // fade either way. The keep-alive below is what lets the fade-OUT play at
    // all: without it the layer would leave the DOM in the same frame.
    if (raysVisible(sun.elevation)) {
      if (this._sunOutTimer) { clearTimeout(this._sunOutTimer); this._sunOutTimer = 0; }
      this._sunOut = false;
      this._sunShown = true;
    } else {
      if (!this._sunShown) return empty; // never lit: nothing to dissolve
      if (!this._sunOut) {
        this._sunOut = true;
        this._sunOutTimer = window.setTimeout(() => {
          this._sunOutTimer = 0;
          this._sunShown = false;
          this._sunOut = false;
          this.requestUpdate();
        }, RAY_FADE_MS);
      }
    }
    // DEV-B701-01: the key is the geometry itself, never _cfgRev (it moves only
    // after the debounced WS ack). #814: nor the global _cfgEpoch — every input
    // is read on each frame (floor-geometry-key.ts), so an own edit, in place
    // too, moves it synchronously, and another floor's edit does not.
    const zeroWalls = this._zeroWalls();
    const origin = this._effSunRayOrigin();
    // A contour-wall host is stable identity metadata, not a different physical
    // carrier. Only an independent partition window is excluded from exterior
    // sunlight (#132, ADR 282 Stage 1).
    const windows = solarWindowOpenings(this._openingsR, opening => openingTransmissionIntervals(opening,
      eid => this._renderOpeningEntityAvailable(eid) ? this._renderPlanHass.states[eid] : null, opening.rlen / CANONICAL_VIEW_BASIS.sceneUnitsPerCm));
    const key = sunGeometryKey(this._openingWallIndexFor(space, zeroWalls.contour).key,
      physicalBodiesKey(this._floorKey(space.id), RENDER_UNITS_PER_CM), windows,
      [sun.azimuth, sun.elevation, north, origin, sunRoomSettingsKey(space.rooms)], zeroWalls);
    if (this._renderProjection === 'iso') {
      const isoRuntime = this._isoSceneRuntime;
      if (!isoRuntime || !capture3d) return empty;
      const { openings, wallHeight = sceneWallSectionHeight(CANONICAL_VIEW_BASIS, this._curSpaceCfg) } = capture3d.physical;
      if (this._isoSunCache?.key !== key || this._isoSunCache.openings !== openings) {
        const rooms = this._sunRooms(space);
        this._floorCacheBuilds.isoSun++;
        this._isoSunCache = { key, openings, beams: isoRuntime.computeIsoSunLights({
          rooms, windows, azimuth: sun.azimuth, elevation: sun.elevation, northDeg: north!, wallHeight, zeroWalls,
          sillHeightByOpening: Object.fromEntries(openings.map(o => [o.id, o.windowProfile?.glassBottom ?? 0])),
          aperturesByOpening: Object.fromEntries(openings.filter(o => o.sections)
            .map(o => [o.id, isoRuntime.isoOpeningSectionApertures(o)])),
          topHeightByOpening: Object.fromEntries(openings.map(o => [o.id, o.hiddenByCut ? 0 : o.apertureTop])),
          wallDepthByOpening: Object.fromEntries(openings.map(o => [o.id, o.face.depth])),
        }) };
      }
      capture3d.accept(this._isoSunCache.beams);
      return empty;
    }
    if (!this._sunRaysCache || this._sunRaysCache.key !== key) {
      this._floorCacheBuilds.sunRays++;
      const { rooms, innerByRoom, wallDepthByOpening, occluders: sunOccluders, access } = this._sunInputs(space, zeroWalls, windows);
      let rays = computeSunRays(
        rooms, windows, sun.azimuth, sun.elevation, north!, innerByRoom, wallDepthByOpening, origin, access,
      );
      if (sunOccluders.length) {
        rays = rays.map((ray) => {
          const shadows = directionalOccluders(sunOccluders, ray.dir, ray.len);
          const clipped = ray.polys.map((poly) => floorMinusBodies(poly, shadows));
          return {
            ...ray,
            paths: clipped.map(polyclipPathD).filter(Boolean),
            polys: clipped.flatMap(geometryOuterRings),
          };
        }).filter((ray) => ray.paths?.length || ray.polys.length);
      }
      // the rim is pure geometry off the same wedges — memoised on the same key
      this._sunRaysCache = { key, rays, rims: rays.map((r) => rayRimEdges(r)) };
    }
    const rays = this._sunRaysCache.rays;
    const rims = this._sunRaysCache.rims;
    if (!rays.length) return empty;
    const color = rayColor(dayPhase(sun.elevation).warmth);
    const stops = rayStops();
    const rimAlpha = rimPeakAlpha();
    const rimStopList = rimStops();
    // NO filter here, and none in <defs>. Owner 2026-08-04: «не надо размывать
    // их боковые грани» — the shaft keeps the crisp sides real light has, and
    // the only falloff is the gradient. The tip needs no blur either:
    // `rayStops()` is already at zero from RAY_FADE_END on, and the wedge's far
    // edge IS the gradient's last iso-alpha line, so it has nothing left to
    // draw. The polygons come out of `computeSunRays()` already intersected
    // with the room, so no clip-path is needed to keep the light off the far
    // side of a wall.
    //
    // DEV-EB173-01: the axis runs along the wall's INWARD NORMAL, from the
    // selected opening face inward, and is `r.depth` = `len·cos` long — NOT
    // along the ray. For parallel rays, distance from the source span is an
    // affine function of the point, so its iso-alpha lines are parallel to the
    // wall; with this axis every point `source + dir·u` lands at offset
    // `u/len`. Whole selected opening at peak alpha, identical fade distance along every
    // ray, and the parallelogram's far edge exactly on the gradient's end.
    //
    // THE RIM (owner 2026-08-04, docs/SUN.md «The rim»): a 1 px black hairline
    // along the two SIDE edges only, so the shaft stays legible on white paper
    // where added luminance cannot read. It gets a gradient of its own —
    // `hp-sunrim-i` — deliberately built on the SAME x1/y1/x2/y2 and the same
    // `rayStops()` curve as `hp-sun-i`, only black and with its own peak: the
    // line must die on the very stop the fill dies on, never outlive it.
    // `non-scaling-stroke` keeps it one screen pixel at any zoom, and the
    // segments come out of the ALREADY clipped polygons, so a wall still stops
    // the light by geometry alone and no clip-path enters this layer.
    return svg`<defs>
        ${rays.map((r, i) => {
          const mx = (r.a[0] + r.b[0]) / 2;
          const my = (r.a[1] + r.b[1]) / 2;
          const ax = mx + r.normal[0] * r.depth;
          const ay = my + r.normal[1] * r.depth;
          return svg`<linearGradient id="hp-sun-${i}" gradientUnits="userSpaceOnUse"
            x1="${mx}" y1="${my}" x2="${ax}" y2="${ay}">
            ${stops.map(([off, k]) => svg`<stop offset="${(off * 100).toFixed(1)}%"
              stop-color="${color}" stop-opacity="${(alpha * k).toFixed(4)}"></stop>`)}
          </linearGradient>
          <linearGradient id="hp-sunrim-${i}" gradientUnits="userSpaceOnUse"
            x1="${mx}" y1="${my}" x2="${ax}" y2="${ay}">
            ${rimStopList.map(([off, k]) => svg`<stop offset="${(off * 100).toFixed(1)}%"
              stop-color="${RIM_COLOR}" stop-opacity="${(rimAlpha * k).toFixed(4)}"></stop>`)}
          </linearGradient>`;
        })}
      </defs>
      <g class="sunlayer hp-view-only-layer ${this._sunOut ? 'out' : ''}"
        opacity="${this._modeTransitionVisual?.viewWeight ?? 1}">
        ${rays.map((r, i) => r.paths?.length
          ? r.paths.map((d) => svg`<path d=${d} fill-rule="evenodd" fill="url(#hp-sun-${i})"></path>`)
          : r.polys.map((p) => svg`<polygon
              points="${p.map((q) => q[0] + ',' + q[1]).join(' ')}" fill="url(#hp-sun-${i})"></polygon>`))}
        ${rays.map((r, i) => (rims[i] || []).map((e) => svg`<line class="sunrim"
          x1="${e[0][0]}" y1="${e[0][1]}" x2="${e[1][0]}" y2="${e[1][1]}"
          stroke="url(#hp-sunrim-${i})" stroke-width="1"
          vector-effect="non-scaling-stroke"></line>`))}
      </g>` as unknown as TemplateResult;
  }

  /** Sun-ray layer keep-alive: `shown` = in the DOM, `out` = playing the
   *  2 s dissolve before it leaves (plain fields — the timer requests the
   *  update, render just reads them). */
  private _sunShown = false;
  private _sunOut = false;
  private _sunOutTimer = 0;

  /** Drop the layer at once: used by every gate that is NOT the 3° threshold. */
  private _sunFadeReset(): void {
    if (this._sunOutTimer) { clearTimeout(this._sunOutTimer); this._sunOutTimer = 0; }
    this._sunShown = false;
    this._sunOut = false;
  }

  private _stageBg(disp: SpaceDisplay): string {
    return stageBgOf(this._sunSpace(), disp);
  }

  /** Resolve the theme even while the stage still shows the previously saved custom colour. */
  private _stageBgHex(): string {
    const rgb = parseCssColor(this._cssColor('var(--ha-card-background, var(--card-background-color, #111))', '#111'));
    return rgb ? '#' + rgb.map(c => Math.round(c).toString(16).padStart(2, '0')).join('') : '#111111';
  }

  // ================= GENERAL SETTINGS =================

  private _openSettingsDialog = (): void => {
    const request = ++this._settingsDialogRequest;
    if (!this.isConnected || !this._canEdit || this._kiosk) return;
    if (!this._editorRuntime) {
      const epoch = this._adoption.adoptionEpoch;
      void this._ensureEditorRuntime().then((ready) => {
        if (ready && request === this._settingsDialogRequest && this.isConnected
            && epoch === this._adoption.adoptionEpoch && this._canEdit && !this._kiosk)
          this._editorRuntime?._openSettingsDialog();
      });
      return;
    }
    return this._editorRuntime._openSettingsDialog();
  }

  /** #731: a warm revive is an opening too (#718 K7) — its own status, asked once the lazy runtime is here. */
  private _reviveMoonStatus(dialog = this._spaceDialog): void {
    if (!this._editorRuntime) {
      void this._ensureEditorRuntime().then((ready) => { if (ready) this._reviveMoonStatus(dialog); });
      return;
    }
    if (dialog && this._spaceDialog === dialog) this._editorRuntime._openMoonStatus();
  }

  private _syncReleaseNotice = (): void => this._releaseNotice.sync();
  private readonly _releaseNotice = new ReleaseNotice(() => this._releaseNoticeContext(), () => this.requestUpdate());
  private readonly _releaseNoticePlacement = new ReleaseNoticePlacement();

  private _dismissReleaseNoticeOnEscape(event: KeyboardEvent): boolean {
    if (event.key !== 'Escape' || event.defaultPrevented || this._headerActionsMenu?.open
        || this._blockingDialogOpen() || !this._releaseNotice.visible) return false;
    event.preventDefault();
    return this._releaseNotice.dismiss();
  }

  private _releaseNoticeContext(): NoticeContext | null {
    if (!/^\d+\.\d+\.\d+$/.test(CARD_VERSION) || !this.isConnected || !this.panelHost
        || this.panelRoutePrefix !== '/houseplan' || !/^\/houseplan\/?$/.test(this.ownerDocument.location?.pathname ?? '')
        || this._routeDepartureHandled || this._kiosk || this._routeKioskPending?.enabled || this._hasFixedFloor) return null;
    const source = this.hass, { authorityKey: authority, environment } = this.planHost;
    // The host retains its identity when HA temporarily withdraws the snapshot.
    // An explicit permission change, unlike an offline transport, ends the notice.
    if (!environment.permissions.admin || !environment.permissions.read
        || (source?.user && source.user.is_admin !== true)) return null;
    const connected = this._loadOk && environment.connected && source?.user?.is_admin === true && typeof source.callWS === 'function';
    const wait = !this._loadOk || this._startupPending || this._booting || this._bootFading || this._floorSwitch
      || this._modeTransitionBusy || this._spatial.recovering || this._blockingDialogOpen() || this._headerActionsMenu?.open;
    const stage = this._stageEl;
    return {
      version: CARD_VERSION, authority, canEdit: this._canEdit,
      mode: this._editorSessions.id ?? this._mode,
      autoReady: connected && this._mode === 'view' && !this._editorSessions.session && !this._editorSessions.opening
        && !wait && !!stage && !stage.inert && this._floorCompleteSpace === this._space
        && this._floorCompleteAuthority === authority
        && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)
        && this.ownerDocument.visibilityState === 'visible',
      request: connected ? operation => source.callWS({ type: 'houseplan/release_notice', version: CARD_VERSION, operation }) : undefined,
    };
  }

  public get _releaseNoticeAvailable(): boolean { return this._releaseNotice.available; }

  public _openReleaseNotice = async (): Promise<void> => {
    await this._editorRuntime?._closeSupportDialog();
    if (this._supportDialog) return;
    this._catalogAboutOpen = false;
    if (this._releaseNotice.open()) {
      await this.updateComplete;
      this.renderRoot.querySelector<HTMLElement>('.release-notice-close')?.focus({ preventScroll: true });
    }
  };

  private _releaseNoticeActionLabel(action: NoticeAction): string | null {
    if (!this._canEdit || this._kiosk || !this._space) return null;
    if (action === 'settings-3d') return this._t('release_notice.settings_3d');
    if (action === 'furniture-catalog') return this._t('release_notice.catalog');
    const entry = this._editorSessions.entries({ markers: hasMarkers(this.planHost.capabilities) })
      .find(entry => action === 'editor:' + entry.id);
    return entry ? this._t(entry.label) : null;
  }

  private _runReleaseNoticeAction = async (action: NoticeAction): Promise<void> => {
    if (!this._releaseNotice.visible || !this._releaseNoticeActionLabel(action)) return;
    this._releaseNotice.dismiss();
    if (action === 'settings-3d') {
      const floor = this._space, authority = this.planHost.authorityKey;
      if (await this._ensureEditorRuntime() && this._releaseNoticeContext()?.authority === authority
          && this._space === floor && this._canEdit && !this._blockingDialogOpen())
        this._editorRuntime?._openSpaceDialog('edit', floor, '3d');
    } else if (action === 'furniture-catalog') {
      await this._requestMode('decor', true, false, () => {
        if (this._decorTool !== 'furniture') this._editorRuntime?._activateDecorTool('furniture');
      });
    } else {
      const entry = this._editorSessions.entries({ markers: hasMarkers(this.planHost.capabilities) })
        .find(entry => action === 'editor:' + entry.id);
      if (entry?.surface === 'mode') await this._requestMode(entry.id);
      else if (entry && this._editorSessions.id !== entry.id) await this._editorSessions.toggle(entry);
    }
  };

  private _renderReleaseNotice() {
    const notice = this._releaseNotice.visible;
    return notice ? renderReleaseNotice(notice, langOf(this._presentation, this._config?.language), key => this._t(key),
      () => this._releaseNotice.dismiss(), action => this._releaseNoticeActionLabel(action), this._runReleaseNoticeAction) : nothing;
  }

  private _openSupportDialog = (): void => {
    if (!this.planHost.environment.permissions.read || this._kiosk || !this._norm) return;
    if (!this._canEdit) {
      if (this._editing) return;
      this._catalogAboutOpen = true;
      this._furnitureCatalog.readStatus();
      return;
    }
    this._catalogAboutOpen = false;
    if (!this._editorRuntime) {
      void this._ensureEditorRuntime().then((ready) => {
        if (ready) this._openSupportDialog();
      });
      return;
    }
    this._editorRuntime._openSupportDialog();
  };

  private _openPdfDialog = (): void => {
    if (!this.planHost.capabilities.printing) return;
    const owner = this.planHost;
    void this._pdfRuntimeLoader.ensure().then((ready) => {
      if (ready && this.planHost === owner) {
        this._pdfDialog = true;
        this.requestUpdate();
      }
    });
  };

  private _renderPdfDialog(): TemplateResult | typeof nothing {
    const runtime = this._pdfRuntime;
    const space = this._spaceModel();
    const rawSpace = this._curSpaceCfg;
    if (!runtime || !space || !rawSpace || !this._serverCfg) return nothing;
    const decorAssets = new Map<string, { url: string; mime: string }>();
    for (const [id, asset] of this._decorAssets) {
      decorAssets.set(id, { url: this._display(asset.url), mime: asset.mime });
    }
    const sharedWallGeometry = this._wallUnionGeometry();
    const openCuts = this._openCuts();
    const roomsById = new Map(space.rooms.flatMap((room) => room.id ? [[room.id, room]] : []));
    return runtime.render({
      showDevices: hasMarkers(this.planHost.capabilities),
      rotation: this._rotation,
      config: this._renderCfg!,
      rawSpace,
      space,
      layout: this._renderLayout,
      imperial: this._imperial,
      cardTitle: this._config?.title || this._t('card.title'),
      version: displayVersion(CARD_VERSION),
      hass: this._presentation,
      backdropUrl: space.bg ? this._display(space.bg.href) : '',
      decorAssets,
      svgFlatFrom3d: !!this._plan3dPresentation,
      svgSource: async () => {
        const stage = this._stageEl;
        if (!stage || this._mode !== 'view') throw new Error('svg.view_required');
        if (this._booting || this._bootFading || this._modeTransitionBusy
          || this._continuity.overlayBlocksInteraction || stage.classList.contains('hpiso-pending')) throw new Error('svg.not_ready');
        const config = this._serverCfg, authority = this.planHost.authorityKey;
        const isCurrent = () => this.isConnected && this._canEdit && this._norm
          && this._mode === 'view' && this._space === space.id && this._serverCfg === config && stage.isConnected
          && this.planHost.authorityKey === authority;
        if (!this._plan3dPresentation) return { stage, isCurrent };
        const draw = this._flatExportScene, frame = this._viewFrame;
        if (!draw || !frame?.plane) throw Error('svg.not_ready');
        const rotation = flatPlanRotation(this._rotation);
        const base = this._baseVb('flat', null);
        const display = this._displayBase(base);
        const flatFrame: ProjectionViewFrame = { ...frame, base, display, plane: null, rotation };
        const flat = canonicalPhysicalCamera(physicalViewCamera(this._cameraView(this._baseVb()), this._zoom, frame), flatFrame);
        return runtime.prepareFlatStage(stage, draw(presentedView(flat.viewBox, flat.zoom, flatFrame), rotation), isCurrent);
      },
      sharedWallGeometry,
      resolveInnerContour: (roomId) => this._innerRoomContour(
        space, roomId, openCuts, sharedWallGeometry?.roomGeom, sharedWallGeometry?.multiWallNodes,
      ),
      resolveRoomArea: (roomId, contour) => {
        const room = roomsById.get(roomId);
        return room ? this._cleanFloor(room, contour, space).area : undefined;
      },
      t: (key, vars) => this._t(key as I18nKey, vars),
      toast: (message, id) => this._showToast(message, id),
      captureToast: () => this._captureToast(),
      close: () => { this._pdfDialog = false; this.requestUpdate(); },
    });
  }

  private _checkOptimizeGeometry(config: ServerConfig): OptimizeGeometryPreflightResult {
    return this._editorRuntimeOrThrow()._checkOptimizeGeometryImpl(config);
  }

  /** One strict production source shared by editor commits and stale rechecks. */
  private _checkSpacePhysicalGeometry(
    config: ServerConfig,
    spaceId: string,
    captureWallGeometry?: (
      geometry: ReturnType<typeof wallBodiesGeometry>,
    ) => void,
  ) {
    return this._editorRuntimeOrThrow()._checkSpacePhysicalGeometryImpl(config, spaceId, captureWallGeometry);
  }

  /** Prevent a double click from sending two restores of the same snapshot. */
  private _optimizeUndoBusy = false;

  /** Restore the one-deep snapshot, provided no later plan edit exists. */
  private async _undoPlanOptimization(): Promise<void> {
    return this._editorRuntimeOrThrow()._undoPlanOptimization();
  }

  private _openBackupExport = (): void => {
    return this._editorRuntimeOrThrow()._openBackupExport();
  }

  private async _pickEmptyBackupImport(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file && this._canStartFirstPlanAction) await this._importEmptyFile(file);
  }

  private async _importEmptyFile(
    file: File,
    trigger: 'import-backup' | 'example-space' = 'import-backup',
    current: () => boolean = () => true,
  ): Promise<void> {
    if (!this._canImportEmptyBackup) return;
    const intent = this._backupImportIntent.begin(() => {
      void this.updateComplete.then(() => {
        const restore = () => {
          if (!this._canImportEmptyBackup || !this._canStartFirstPlanAction) return false;
          const control = this.renderRoot.querySelector<HTMLButtonElement>(`[data-hp="${trigger}"]`);
          control?.focus({ preventScroll: true });
          return !!control?.matches(':focus');
        };
        // Home Assistant's modal unregisters focus trapping after the card update.
        // The native fallback can return focus immediately; HA gets one deferred try.
        if (!restore()) requestAnimationFrame(() => requestAnimationFrame(() => {
          if (!(this.renderRoot as ShadowRoot).activeElement) restore();
        }));
      });
    });
    this._spaceDialog = null;
    this._importDialog = null;
    this.requestUpdate();
    const ready = await this._ensureEditorRuntime();
    if (!this._backupImportIntent.owns(intent)) return;
    if (!ready || !current() || !this._canImportEmptyBackup) {
      this._backupImportIntent.cancel();
      this.requestUpdate();
      return;
    }
    await this._editorRuntimeOrThrow()._importBackupFile(file, intent);
  }

  private async _runBackupExport(): Promise<void> {
    return this._editorRuntimeOrThrow()._runBackupExport();
  }

  private async _applyBackupImport(): Promise<void> {
    return this._editorRuntimeOrThrow()._applyBackupImport();
  }

  private _renderBackupExportDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderBackupExportDialog();
  }

  private _renderBackupImportDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderBackupImportDialog();
  }

  private _setFillColor(key: keyof FillColors, patch: Partial<{ c: string; a: number }>): void {
    return this._editorRuntimeOrThrow()._setFillColor(key, patch);
  }

  private async _saveSettingsDialog(): Promise<boolean> {
    return this._editorRuntimeOrThrow()._saveSettingsDialog();
  }

  /** Glow radius: stored in cm (space.settings.glow_radius_cm), default 3 m. */
  private get _glowRadiusCm(): number {
    const v = Number(this._sunSpace().glow_radius_cm);
    return Number.isFinite(v) && v > 0 ? v : 300;
  }

  private get _imperial(): boolean {
    return this.planHost.environment.units.length === 'mi';
  }

  private get _glowRadiusPlaceholder(): string {
    const cm = this._glowRadiusCm;
    return this._imperial ? String(Math.round((cm / 30.48) * 10) / 10) : String(cm / 100);
  }

  /**
   * Keep a source node alive while CSS fades it out. A new `on` state cancels
   * the pending removal, so rapid toggles reverse the same transition instead
   * of destroying and recreating the SVG/filter stack.
   */
  private _glowTransition(
    key: string,
    active: boolean,
  ): { domId: number; entering: boolean; leaving: boolean } | null {
    return transitionGlowSource(
      this._glowRuntimeState, this._glowRuntimeHost, key, active,
    );
  }

  private _forgetGlowSource(key: string): void {
    forgetGlowSource(this._glowRuntimeState, this._glowRuntimeHost, key);
  }

  private _forgetGlowSpace(spaceId: string): void {
    forgetGlowSpace(this._glowRuntimeState, this._glowRuntimeHost, spaceId);
  }

  private _warnGlowGeometryFallback(
    spaceId: string, fingerprint: string, roomId: string, phase: string,
  ): void {
    warnGlowGeometryFallback(
      this._glowRuntimeState, spaceId, fingerprint, roomId, phase,
    );
  }

  /**
   * Everything in a space that stops light, and the floor light may land on.
   *
   * Opaque: the wall bodies exactly as the plan draws them — with their real
   * thickness — plus every independent body (partition, column, room draft),
   * plus the bare outline of any edge that carries no thickness at all.
   * Transparent: doorways and gates, cut out of the masonry so the
   * opening is a real gap between two jamb faces; and virtual (open)
   * boundaries, which are not walls to begin with. A window stays solid: an
   * indoor lamp must not wash the street, so the light's masonry is cut by
   * passages only and differs on purpose from the drawn one.
   *
   * The result depends on the plan plus the small signature of bound interior
   * door/gate states, so it is shared by every lamp and unrelated HA updates.
   */
  private _lightBarriers(
    space: SpaceModel, polys: { r: RoomCfg; poly: number[][] }[],
  ): LightBarrierScene {
    return this._lightBarrierPass.read(space, () => this._resolveLightBarriers(space));
  }

  private _resolveLightBarriers(space: SpaceModel) {
    const raw = this._curSpaceCfg;
    const cut = sceneWallSectionHeight(CANONICAL_VIEW_BASIS, raw);
    const overpass = this._renderProjection === 'iso' && this._renderIsoScene ? floorLightOverpass(space, cut) : undefined;
    const revision = resolveLightBarrierRevision({
      closedDoorPlacement: this._renderProjection === 'iso' && !!this._renderIsoScene
        && this._spaceDisplayForRender().showBorders ? 'iso-volume' : 'flat',
      rawSpaceConfig: raw,
      space,
      openings: this._openingsR,
      openingAmount: opening => this._openingAmtForProjection(opening, this._renderProjection),
      openingIntervals: opening => openingTransmissionIntervals(opening,
        eid => this._renderOpeningEntityAvailable(eid) ? this._renderPlanHass.states[eid] : null, opening.rlen / CANONICAL_VIEW_BASIS.sceneUnitsPerCm),
      geometryFingerprint: this._liveRt?.geometry(raw), // #850: once per record, epoch and scale
    });
    if (overpass) revision.fingerprint += '|3d-low:' + JSON.stringify([cut, [...overpass.heights]]);
    const cacheKey = `${space.id}|${revision.fingerprint}`;
    const pooled = lruRead(this._lightBarrierPool, cacheKey);
    if (pooled.hit) {
      this._lightBarrierCache = pooled.value;
      return pooled.value.value;
    }
    // The accepted structural frame remains interactive during a coalesced
    // worker recut. Use its last light result briefly instead of rebuilding
    // synchronously or freezing the current door/device presentation.
    const retained = this._mode === 'view' ? this._floorPreparation?.retainedLight : undefined;
    if (retained && typeof retained === 'object' && 'fingerprint' in retained)
      return retained as NonNullable<typeof this._lightBarrierCache>['value'];
    this._floorCacheBuilds.lightBarrier++;
    const value = buildLightBarrierScene({
      space,
      revision,
      walls: this._spaceWalls,
      zeroWalls: this._zeroWalls(),
      wallKeyPitch: this._wallKeyPitch,
      coordScale: NORM_W,
      sharedWallGeometry: overpass ? undefined : this._wallUnionGeometry(),
      overpass,
      physicalBodies: (partitionCuts, lightPhysicalKey) => {
        if (this._lightPhysicalBodiesCache?.key !== lightPhysicalKey) {
          this._floorCacheBuilds.lightPhysicalBodies++;
          this._lightPhysicalBodiesCache = {
            key: lightPhysicalKey,
            all: physicalBodyParts(
              space, RENDER_UNITS_PER_CM, this._gridPitch * 0.0002,
              partitionCuts,
            ).all,
          };
        }
        return this._lightPhysicalBodiesCache.all;
      },
    });
    const entry = { key: cacheKey, value };
    lruWrite(this._lightBarrierPool, cacheKey, entry, 8);
    this._lightBarrierCache = entry;
    return value;
  }

  // Warm only the CPU visibility cache. Never create an emitter or request
  // a render for a switched-off light. Refresh pending work on each capture.
  private readonly _glowWarmJobs = new Map<string, () => void>();
  private _glowWarmIdle?: number;
  private _glowWarmSpace?: string;
  private _scheduleGlowWarmup(): void {
    const win = this.ownerDocument.defaultView;
    if (!win?.requestIdleCallback || !this._glowWarmJobs.size || this._glowWarmIdle !== undefined) return;
    this._glowWarmIdle = win.requestIdleCallback(deadline => {
      this._glowWarmIdle = undefined;
      if (!this.isConnected || this._mode !== 'view' || this._renderProjection !== 'iso'
        || this._floorPassive || this.ownerDocument.hidden || this._space !== this._glowWarmSpace) {
        this._glowWarmJobs.clear();
        return;
      }
      // Never batch the whole floor into one long task. A click can always
      // resolve a cache miss synchronously, including on browsers without idle callbacks.
      if (deadline.timeRemaining() >= 6) {
        const job = this._glowWarmJobs.entries().next().value;
        if (job) {
          this._glowWarmJobs.delete(job[0]);
          if (!this._glowClipCache.has(job[0])) job[1]();
        }
      }
      this._scheduleGlowWarmup();
    });
  }

  /** Light pools of the current space: dark house, glowing sources. */
  private _renderGlowLayer(
    space: SpaceModel, disp: SpaceDisplay,
    view = this._viewOr(this._baseVb()),
    capture?: (sources: readonly PlanLightFieldSource[]) => void,
  ): TemplateResult {
    if (capture) this._glowWarmJobs.clear();
    let warmBudget = capture && !this._floorPassive && this._mode === 'view'
      && typeof this.ownerDocument.defaultView?.requestIdleCallback === 'function' ? 32 : 0;
    const colors = this._fillColors;
    const defaultR = this._glowRadiusCm * CANONICAL_VIEW_BASIS.sceneUnitsPerCm;
    const polys = space.rooms
      .map((r) => ({ r, poly: roomPoly(r) }))
      .filter((x): x is { r: RoomCfg; poly: number[][] } => !!x.poly);
    const enabled = polys.filter(({ r }) => roomGlowOf(disp.glow, r));
    if (!enabled.length) {
      this._forgetGlowSpace(space.id);
      return svg`` as unknown as TemplateResult;
    }
    const scene = this._lightBarriers(space, polys);
    const candidates = resolveGlowCandidates({
      hass: this._renderPlanHass,
      devices: this._renderDevices,
      virtualLights: this._virtualLights,
      spaceId: space.id,
      defaultColor: colors.glow_light.c,
      paletteAlpha: colors.glow_light.a,
      defaultRadiusUnits: defaultR,
      position: (device) => this._pos(device),
    });
    const polygons = polys.map(({ r, poly }) => ({ room: r, poly }));
    const receivers = capture && lightReceiverBounds(scene, polygons);
    const spots: Array<GlowSpot & { intensity: number }> = [];
    const seenSourceKeys = new Set<string>();
    // #780: a marker shown as an LED strip has a linear field, not a pool.
    const leds = ledStripsByMarker(space);
    for (const candidate of candidates) {
      const { key, pos } = candidate;
      if (leds.has(key.slice(space.id.length + 1))) continue;
      seenSourceKeys.add(key);
      // Invalid placement inside any opaque body must remain dark. The
      // masonry geometry already contains the exact passage cuts, so a valid
      // interior doorway remains transparent while a source embedded in the
      // surrounding wall cannot light one side of its tunnel. The visibility
      // sweep separately rejects a source that lies exactly on an opaque edge.
      // Exterior opening tunnels deliberately remain in `masonryGeometry`,
      // so placing the source there suppresses the entire pool rather than
      // lighting only the indoor half of the tunnel.
      if (glowSourceInOpaqueBody(pos, scene)) {
        // This placement cannot produce a valid previous-frame fade: the old
        // clip belongs to a different position. Remove its transition state as
        // well, rather than leaving a timer for a DOM node no longer rendered.
        this._forgetGlowSource(key);
        continue;
      }
      const transition = capture
        ? settledGlowSource(this._glowRuntimeState, this._glowRuntimeHost, key, !!candidate.appearance)
        : this._glowTransition(key, !!candidate.appearance);
      if (!transition && !warmBudget) continue;
      const reach = receivers ? lightSweepRadius(receivers, pos.x, pos.y) : candidate.radius;
      const clipKey =
        `${space.id}|${scene.fingerprint}|${pos.x.toFixed(4)},${pos.y.toFixed(4)}|${reach.toFixed(4)}`;
      if (!transition) {
        warmBudget--;
        if (this._glowClipCache.has(clipKey)) continue;
      }
      const buildClip = () => {
        this._floorCacheBuilds.glowClip++;
        // The entire light model, in two lines: what can this lamp see, and
        // where is there floor to light. Doorways, gates and dashed zero walls are
        // simply missing from `occluders`, so light crosses them without any
        // notion of a "spill", a "sector", a "tunnel" or an "open zone" — and
        // a wall corner two rooms away casts its shadow for exactly the same
        // reason a column does.
        const geometry = buildGlowClipGeometry({
          spaceId: space.id,
          source: pos,
          radius: reach,
          scene,
          polygons,
          onBoundsFailure: (roomId, phase) => this._warnGlowGeometryFallback(
            space.id, scene.fingerprint, roomId, phase,
          ),
        });
        writeGlowClip(this._glowRuntimeState, clipKey, geometry);
        return geometry;
      };
      if (!transition) {
        this._glowWarmJobs.set(clipKey, buildClip);
        continue;
      }
      if (candidate.appearance) this._glowLastAppearance.set(key, candidate.appearance);
      const appearance = this._glowLastAppearance.get(key);
      if (!appearance) continue;
      const cachedClip = readGlowClip(this._glowRuntimeState, clipKey);
      const geometry = cachedClip.hit ? cachedClip.value : buildClip();
      spots.push({
        key,
        sourceEid: candidate.sourceEid,
        domId: transition.domId,
        entering: transition.entering,
        leaving: transition.leaving,
        pos,
        c: appearance.c,
        alpha: appearance.alpha,
        intensity: appearance.intensity,
        geometry,
        r: candidate.radius,
      });
    }
    if (capture && this._glowWarmJobs.size) {
      this._glowWarmSpace = space.id;
      this._scheduleGlowWarmup();
    }
    pruneGlowSources(
      this._glowRuntimeState, this._glowRuntimeHost, space.id, seenSourceKeys,
    );
    if (!spots.length) return svg`` as unknown as TemplateResult;
    // Per-room Glow overrides are visual clips only. The transport calculation
    // above still crosses a disabled room, but no base/pool pixels are painted
    // there. For the common all-enabled case this extra clip is omitted.
    const walls = this._spaceWalls;
    const openCuts = enabled.length === polys.length ? [] : this._openCuts();
    const roomWalls = this._wallUnionGeometry()?.roomGeom;
    const enabledClip = enabled.length === polys.length ? null : enabled.map(({ r, poly }) => {
      const floorPoly = walls.length && r.id
        ? (this._innerRoomContour(space, r.id, openCuts, roomWalls) || poly)
        : poly;
      const clean = this._cleanFloor(r, floorPoly, space).path;
      const holes = islandsOf(
        floorPoly,
        polys.filter((other) => other.r !== r).map((other) => other.poly),
      );
      const path = (points: number[][]) =>
        'M ' + points.map((point) => point[0] + ' ' + point[1]).join(' L ') + ' Z';
      return [clean || path(floorPoly), ...holes.map(path)].join(' ');
    });
    capture?.(spots.map(spot => ({ key: spot.key, color: spot.c, intensity: spot.intensity, receivers,
      radius: spot.r, points: [[spot.pos.x, spot.pos.y]], visible: spot.geometry?.lit ?? [],
      wallVisible: spot.geometry?.transport ?? [],
      lowWalls: scene.lowWalls,
      floorClip: enabledClip, entering: spot.entering, leaving: spot.leaving })));
    if (capture) return svg`` as unknown as TemplateResult;
    // A hair on SCREEN, so an edge stays a hairline at any zoom instead of
    // turning into a smear when the plan is enlarged.
    const perUnit = this._renderPixelsPerUnit(view);
    // #396: the freeze must key on "the camera is moving", not on the two
    // gesture flags. An animated transition sets neither, so every tween frame
    // rebuilt the blur region — the very cost this gate was added to avoid.
    const cameraStill = !this._pinchStart && !this._panStart
      && !this._cameraTransition.active;
    const feather = resolveGlowFeather(
      this._glowRuntimeState, perUnit, cameraStill,
    );
    return renderGlowPools({
      spots,
      enabledClip,
      feather: feather.feather,
      featherEnabled: feather.enabled,
      screenBlend: this._glowScreenBlend,
    });
  }

  /** #780: the lazy LED chunk when the space shows a strip (ТЗ §13.1). */
  private _ledRt(space: SpaceModel) {
    // A disconnected card never applies the chunk (a late import, r1 M5).
    if (!this.isConnected || !ledVisible(space, this._renderDevices, this._mode === 'devices' && this._showAll,
        this._serverCfg?.markers, this._mode === 'view')) {
      // The next space may have no strips, so no field render can prune the
      // previous owner's entry frames, fade timers or cached geometry.
      ledRelease(this);
      return null;
    }
    return ledRuntime(space.id, () => this.isConnected && this.requestUpdate());
  }
  private _ledEd(entry: string) { return ledEditorFor(this as never, entry); }
  public _planLedAtStair(event: MouseEvent) {
    if (!hasMarkers(this.planHost.capabilities) || this._mode !== 'plan' || this._tool !== 'select' || this._suppressClick) return null;
    const space = this._spaceModel();
    if (!space || !this._ledEditor) return null;
    const [x,y] = this._svgPoint(event);
    const a = this._screenToVb(0,0), b = this._screenToVb(8,0);
    return this._ledRt(space)?.pickPlanLed(this as never, [x,y], Math.hypot(b[0]-a[0],b[1]-a[1])) ?? null;
  }
  public _ledButton() { return ledButton(this as never); }
  public _ledSection(devId?: string) {
    return devId ? ledSection(this as never, devId) : nothing;
  }
  public _ledNote(preview?: { unbound_led_strips?: number }) { return preview ? ledImportNote(this as never, preview.unbound_led_strips) : ledWallsNote(this as never); }

  private _renderSettingsDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderSettingsDialog();
  }

  private _renderSupportDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderSupportDialog();
  }

  // ================= ICON RULES EDITOR =================

  private _openRulesDialog = (): void => {
    return this._editorRuntimeOrThrow()._openRulesDialog();
  }

  private async _saveRules(): Promise<void> {
    return this._editorRuntimeOrThrow()._saveRules();
  }

  private _renderRulesDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderRulesDialog();
  }

  private _saveKioskScale(patch: Partial<{ icon: number; font: number }>): void {
    this._summary?.saveScale({ ...(this._externalScreen.icon_scale === undefined && patch.icon !== undefined ? { icon: patch.icon } : {}),
      ...(this._externalScreen.font_scale === undefined && patch.font !== undefined ? { font: patch.font } : {}) });
  }

  /** Per-SCREEN size settings (wall tablets differ) — stored locally. */
  private _renderKioskDialog(): TemplateResult {
    ensureFormKitStyles(this);
    const k = this._effectiveKioskScale;
    const locked = { icon: this._externalScreen.icon_scale !== undefined, font: this._externalScreen.font_scale !== undefined };
    const row = (key: 'icon' | 'font', label: string) => {
      const value = Math.round(k[key] * 100);
      const input = (event: Event) => {
        const next = Number((event.target as HTMLInputElement).value);
        if (Number.isFinite(next)) this._saveKioskScale({ [key]: next / 100 });
      };
      return field({ label, htmlFor:`kiosk-scale-${key}`,
        hint:locked[key] ? this._t('kiosk.profile_locked') : nothing,
        control:rangeLine({ min:50, max:300, step:5, value, unit:'%', ariaLabel:label,
          disabled:locked[key], readOnlyValue:true, onInput:next => this._saveKioskScale({ [key]:next / 100 }),
          slider:html`<input id=${`kiosk-scale-${key}`} type="range" min="50" max="300" step="5"
            .value=${String(value)} @input=${input} aria-label=${label} ?disabled=${locked[key]} />` }) });
    };
    return html`<hp-dialog .hass=${this._presentation} data-kind="kiosk" class="ui-dialog" compact settings-layout .title=${this._t('kiosk.title')} icon="mdi:tablet"
      dismiss-on-scrim @hp-close=${() => (this._kioskDialog = false)}>
        <div class="body hpf-form">
          ${callout({ text:this._t('kiosk.hint') })}
          ${row('icon', this._t('kiosk.icon_scale'))}
          ${row('font', this._t('kiosk.font_scale'))}
        </div>
        <div class="row" slot="footer">
          <button class="btn ghost" ?disabled=${locked.icon && locked.font} @click=${() => this._saveKioskScale({ icon: 1, font: 1 })}>${this._t('gs.reset')}</button>
          <span class="spacer"></span>
          <button class="btn on" data-hp="dialog-cancel" @click=${() => (this._kioskDialog = false)}>${this._t('btn.close')}</button>
        </div>
    </hp-dialog>`;
  }

  // ================= render =================

  private _fixedFloorValue(value: unknown): string {
    if (typeof value === 'string') return value || "''";
    try {
      const encoded = JSON.stringify(value);
      return (encoded === undefined ? String(value) : encoded).slice(0, 160);
    } catch {
      return String(value).slice(0, 160);
    }
  }

  /** The dangerous-action confirmation, rendered outside the body's branches.
   *
   *  #402: it used to sit at the end of `_renderBody`, i.e. inside the last
   *  branch of a chain of early returns — so in onboarding («no spaces yet»),
   *  in the fixed-floor states and without a space it did not exist at all.
   *  The controller was fine; the decision simply had no source, because the
   *  element that dispatches it was not in the DOM: the promise hung forever
   *  and the trash button next to a saved plan was dead. An open dialog also
   *  vanished when the card slipped into any of those branches.
   *
   *  Placing it beside the body rather than inside it fixes the class, not the
   *  instance: a branch added later cannot lose the confirmation again. */
  private _renderDangerConfirm(): TemplateResult | typeof nothing {
    if (!this._dangerConfirm) return nothing;
    ensureFormKitStyles(this); // Shared footer composition also owns a cold View confirmation.
    return html`<hp-confirm .hass=${this._presentation}
        .request=${this._dangerConfirm.request}
        .token=${this._dangerConfirm.token}
        @hp-confirm-decision=${this._onDangerConfirmDecision}>
      </hp-confirm>`;
  }

  /** One stable Lit template site lets a nested `noChange` retain the body
   * while the independent confirmation child is removed during a warm gate. */
  private _renderRoot(body: TemplateResult | typeof noChange): TemplateResult {
    if (this._tapConfirm || this._kioskDialog || this._backdropGuard) ensureCompactDialogStyles(this);
    const waitingForSwitch = this._floorSwitch?.phase === 'waiting' && this._floorSwitch.showStatus
      && !this._floorPreparation?.failed;
    return html`${body}${this._renderReleaseNotice()}${this._floorHolding || waitingForSwitch ? html`<div class="floor-status-over-retained" style=${styleMap({top: this._kiosk ? '0px' : `${this._hdrH}px`})}>
      ${this._startupStatus()}</div>` : nothing}
      ${this._viewRuntimes.render()}${this._viewRuntimes.renderDeviceMenu()}${this._renderVersionBanner()}${dialogPresence(this._renderDangerConfirm(), this._dangerConfirmAnimateExit)}`;
  }

  private _stockShadersPending = false;
  protected render(): TemplateResult | typeof nothing | typeof noChange {
    this._stockShadersPending = false;
    this._flatMarkerGeometryPending = null;
    this._kioskNavigation.sync(this._kioskNavigationEnabled);
    return this._renderLightPass();
  }

  protected update(changed: PropertyValues): void {
    // guard() evaluates its deferred SVG callbacks inside Lit commit, after
    // render() returns. Glow and LED must share this complete synchronous pass.
    try { this._lightBarrierPass.run(() => super.update(changed)); }
    finally { this._cfgPass.end(); }
  }

  private _renderLightPass(): TemplateResult | typeof nothing | typeof noChange {
    {
      const body = this._renderBody();
      // `nothing` is the only root that has no decision surface. `noChange` is
      // deliberately nested: it preserves the committed body while allowing the
      // sibling hp-confirm to settle/cancel on a ready -> warm transition.
      if (body === nothing) return body;
      return this._renderRoot(body);
    } // The fingerprint pass includes lazy Lit directives, and ends before updated().
  }

  /** One chrome template for passive preparation and the complete scene. */
  private _renderPlanHeader(): TemplateResult {
    const navigationSpaces = this._headerNavigationSpaces;
    const compactSpaces = this._compactSpaces && !this._kiosk && !!customElements.get('hp-settings-select');
    const modeVisual = this._modeTransitionVisual;
    const editorChromeMode = this._mode === 'view' ? this._editorChromeMode : this._mode;
    const warmHeaderHeight = (this._pendingNavMode || this._warmModeRequest)
      && warmCameraUnchanged(this._view, this._warmVp) && this._warmSlot?.ownHdrH;
    const hasEditor = this._mode !== 'view' || !!this._editorSessions.session;
    const editorClose = html`<span class="editor-close-slot" aria-hidden=${hasEditor ? nothing : 'true'}>${hasEditor ? html`<button
          class="closex" data-hp-tooltip=${this._t('title.close_editor')} aria-label=${this._t('title.close_editor')} data-hp="editor-close" data-editor-navigation="view"
          @click=${(e: Event) => { e.stopPropagation(); this._setMode('view'); }}><ha-icon icon="mdi:close"></ha-icon></button>`
      : nothing}</span>`;
    return html`
        <div class="hdr ${this._kiosk ? 'kioskhide' : ''}"
          data-panel-flow=${this._panelHeaderChoice.phase}
          ?data-panel-phone=${this._panelHeaderChoice.phone}
          data-panel-mode=${this._mode} style=${warmHeaderHeight ? `min-height:${warmHeaderHeight}px` : nothing}>
        <div class="head hpf-chrome-group" data-overlay-editor=${this._editorSessions.id ?? nothing} ?data-hp-properties-wide=${this._editorSessions.session ? this._editorSessions.wide : this._editorRuntime?.properties.wide} style=${modeVisual ? `height:${modeVisual.headerHeight}px;overflow:hidden` : nothing}>
          ${this._renderPanelMenu()}
          <button type="button" class="btn hpf-icon-action header-actions-trigger" data-hp="header-actions-trigger"
            aria-haspopup="menu" aria-expanded=${this._headerActionsMenu?.open ? 'true' : 'false'}
            @click=${this._openHeaderActions} aria-label=${this._t('panel.actions')} data-hp-tooltip=${this._t('panel.actions')}>
            <ha-icon icon="mdi:dots-vertical"></ha-icon>
          </button>
          ${renderHeaderSpaceNavigation({
            spaces: navigationSpaces, current: this._space, mode: this._mode, compact: compactSpaces, collapsed: this._panelHeaderChoice.phase === 6,
            labels: { spaces: this._t('nav.spaces'), configure: this._t('title.configure_space'), add: this._t('title.add_space') },
            reorderable: this._canReorderTabs && navigationSpaces.length > 1 && this._mode !== 'view', drag: this._tabDrag,
            pick: id => this._pickSpace(id), tabClick: id => this._tabClick(id),
            pointerMove: event => this._tabPointerMove(event), pointerDown: (event, id) => this._tabPointerDown(event, id),
            pointerUp: event => this._tabPointerUp(event), cancelDrag: () => this._endTabDrag(),
            configure: this._norm && this._canEdit ? id => this._openSpaceDialog('edit', id) : null,
            // Add-space remains navigation in every mode; kiosk and fixed-floor omit it.
            create: this._canEdit && !this._kiosk && !this._hasFixedFloor ? () => this._openSpaceDialog('create') : null,
          })}
          ${this._canEdit
            ? html`<div class="modes hpf-navigation hpf-nav-modes">
                ${this._editorSessions.entries({ markers: hasMarkers(this.planHost.capabilities) }).map(entry => {
                  const active = entry.surface === 'mode' ? this._mode === entry.id : this._editorSessions.id === entry.id;
                  return html`<button class="modetab hpf-nav-item ${active ? 'active' : ''}"
                    data-hp="mode-tab" data-mode=${entry.id} data-editor-navigation=${entry.id}
                    data-hp-tooltip=${this._t(entry.tip)}
                    aria-label=${this._t(entry.label)}
                    @click=${() => void this._editorSessions.toggle(entry)}>
                    <ha-icon class="panel-mode-compact" icon=${entry.icon}></ha-icon>
                    <ha-icon class="panel-mode-full" icon=${entry.icon} aria-hidden="true"></ha-icon>
                    <span class="panel-mode-full">${this._t(entry.shortLabel)}</span>
                  </button>${active ? editorClose : nothing}`;
                })}
                ${!hasEditor ? editorClose : nothing}
              </div>`
            : nothing}
          <span class="spacer"></span>
          <div class="header-actions" ?inert=${!!(this._floorPreparation?.pending || this._floorPreparation?.failed || this._startupPending)}>
          ${this._renderSnapStep()}
          <div class="zoomctl hpf-icon-group hpf-camera-group">
            ${this._kiosk ? nothing : renderPlanRotationControls(key => this._t(key), direction => this._rotatePlan(direction))}
            <button class="btn zb hpf-icon-action" data-hp="zoom-out" @click=${() => this._stepZoom(-1)} data-hp-tooltip=${this._t('title.zoom_out')} aria-label=${this._t('title.zoom_out')}><ha-icon icon="mdi:minus"></ha-icon></button>
            ${''/* docs/CANVAS.md §8: this IS «вписать всё» — the old "reset
                   zoom" renamed rather than duplicated. No longer disabled at
                   zoom 1: at zoom 1 panned off to the side it still has work. */}
            <button class="btn zb hpf-icon-action" data-hp="zoom-fit" @click=${() => this._fitAll()}
              data-hp-tooltip=${this._t('title.zoom_fit')} aria-label=${this._t('title.zoom_fit')}><ha-icon icon="mdi:fit-to-page-outline"></ha-icon></button>
            <button class="btn zb hpf-icon-action" data-hp="zoom-in" @click=${() => this._stepZoom(1)} data-hp-tooltip=${this._t('title.zoom_in')} aria-label=${this._t('title.zoom_in')}><ha-icon icon="mdi:plus"></ha-icon></button>
          </div>
          ${this._canToggle3dView ? html`<button type="button"
            class="btn hpf-icon-action header-action view-3d-button ${volumetricViewOf(this._settings) ? 'on' : ''}"
            data-hp="view-3d" aria-pressed=${String(volumetricViewOf(this._settings))}
            aria-label=${this._t('gs.volumetric_view')} data-hp-tooltip=${this._t('gs.volumetric_view')}
            ?disabled=${this._view3dWriting || this._modeTransitionBusy} @click=${() => this._toggle3dView()}>
            <ha-icon icon="mdi:cube-outline"></ha-icon></button>` : nothing}
          ${this._kiosk || !hasMarkers(this.planHost.capabilities) ? nothing : renderHiddenDevicesToggle((k) => this._t(k), this._showHidden, () => this._setShowHidden(!this._showHidden))}
          ${this._norm && !this._kiosk && this.planHost.environment.permissions.read
            ? renderHeaderActions((k) => this._t(k), {
                settings: this._canEdit ? this._openSettingsDialog : undefined,
                pdf: this._canEdit && this.planHost.capabilities.printing ? this._openPdfDialog : undefined,
                support: this._openSupportDialog,
              }) : nothing}
          ${!this._kiosk && this.planHost.capabilities.summary ? this._summary?.renderControls() : nothing}
          </div>
        </div>
        ${this._canEdit && !this._kiosk
          ? html`<div class="editorchrome ${this._editing || this._modeTransitionBusy ? 'open' : ''}${this._modeTransitionBusy ? ' transitioning' : ''}"
              style=${modeVisual ? `height:${modeVisual.editorChromeHeight}px;opacity:${modeVisual.editorWeight}` : nothing}
              aria-hidden=${this._editing ? 'false' : 'true'}
              ?inert=${!this._editing}>
              <div class="editorchrome-inner"
                style=${modeVisual ? `opacity:${modeVisual.toolbarContentOpacity}` : nothing}>
                ${this._editorRuntime
                  ? this._editorRuntime.modes[editorChromeMode]?.toolbar() ?? nothing
                  : nothing}
              </div>
            </div>`
          : nothing}
        </div>`;
  }

  private _syncFloorPreviewCamera(): void {
    const svg = this.renderRoot.querySelector<SVGSVGElement>('[data-hp-cache-preview]');
    if (!svg || this._presentedPreviewFit?.projection !== 'flat') return;
    // Warm viewport adoption can follow Lit's template evaluation. Update
    // the visible 2D preview without refitting or touching any live layers.
    this._adoptViewPlane(null);
    const view = this._viewOr(this._baseVb());
    const value = `${view.x} ${view.y} ${view.w} ${view.h}`;
    if (svg.getAttribute('viewBox') !== value) svg.setAttribute('viewBox', value);
  }
  /** No ordinary scene/pull producer runs behind this passive preparation
   * surface. Navigation remains live; old marker DOM is not retained below it. */
  private _renderStageEnvironment(dayCycle: DayCycleState | null, weight = 1, liveBackground = false): TemplateResult {
    let media: BackgroundMedia | undefined;
    let separateSun = false;
    if (liveBackground && weight > 0) {
      const background = spaceBackgroundOf(this._sunSpace().background_images);
      separateSun = hasActiveBackground(background);
      const phase = background.mode === 'phases' ? (dayCycle || resolveDayCycle(this._renderPlanHass)).phase : undefined;
      const id = backgroundAssetId(background, phase);
      const source = id && this._decorAssets.get(id)?.url;
      if (id && source) media = { id, authority: this.planHost.authorityKey, displayUrl: () => this._display(source) };
    }
    return html`${renderDayCycleEnvironment(dayCycle, weight, moonLayer(this, this._sunSpace(), dayCycle), media, separateSun)}
      ${moonLayer(this, this._sunSpace(), this._moonSkyState(), weight)}`;
  }
  private _floorStageHeight(): string {
    if (this._containerOwnedHeight) return 'auto';
    if (this._kiosk) return '100dvh';
    if (this._bootSoft && this._warmVp && this._warmSlot?.stageH) return `${this._warmSlot.stageH}px`;
    if (this._editorSessions.session && !this._editorSessions.wide) return `max(120px, calc(100dvh - ${this._hdrH}px - clamp(180px, 42dvh, 360px)))`;
    return `calc(100dvh - ${this._hdrH}px)`;
  }

  private _renderModelViewWarning(models: readonly DecorModel3d[], spaceId: string, preview: boolean) {
    if (this._mode !== 'view' || !models.length) return nothing;
    const failures = modelViewFailures(this, models, spaceId, preview);
    if (!failures.size) return nothing;
    const count = [...failures.values()].reduce((total, names) => total + names.length, 0);
    return keyed(spaceId, html`<div class="model-view-notice-anchor">
      <details class="hpf-notice model-view-notice" data-hp="model-view-notice">
        <summary><span role="status">${this._t('plan.model_omitted', { count })}</span></summary>
        <ul>${[...failures].map(([reason, names]) => html`<li data-model-failure=${reason}>
          <strong>${this._t(`plan.model_failure_${reason}`)}</strong>
          <ul>${names.map(name => html`<li>${name}</li>`)}</ul>
        </li>`)}</ul>
      </details>
    </div>`);
  }

  private _renderPendingFloor(): TemplateResult {
    const failed = !!this._floorPreparation?.failed;
    this._floorPassive = !failed;
    if (!failed && this._floorSwitch?.phase === 'waiting') this._floorSwitch.showStatus = true;
    // Keep the canvas (and its resident scenes) mounted until the new floor is ready.
    if (!failed && this._floorSwitch?.phase === 'waiting' && this._floorSwitch.retained3d
        && this._canRetainFloorCopy() && this._loadOk && this.planHost.environment.permissions.read
        && this._floorSwitch.authority === this.planHost.authorityKey) {
      this._floorHolding = true;
      return this._renderPreparedFloorFrame(noChange);
    }
    const preview = this._floorPreparation?.preview || null;
    const base = preview?.fit.base || [0, 0, NORM_W, NORM_W];
    // A warm memo can be re-encoded for the fit packet because it carries
    // its source frame. A cold saved 3D camera has no measured source frame.
    if (preview && (preview.fit.projection === 'flat' || this._warmCameraAdopted))
      this._adoptViewPlane(this._presentedViewPlane(preview.fit.projection));
    const view = this._viewOr(base);
    const disp = this._spaceDisplayForRender();
    const dayCycle = this._dayCycleState();
    const visiblePreview = !failed && !this._floorSwitch && !this._startupFloor?.awaitsLive && this._desiredProjection === 'flat'
      && preview?.fit.projection === 'flat' ? preview : null;
    return this._renderPreparedFloorFrame(html`
      <div class="stage mode-view${this._spaceModel()?.bg ? '' : ' noplan'}${dayCycle ? ` daycycle phase-${dayCycle.phase}` : ''}"
        data-hp-floor-cache=${failed ? 'error' : visiblePreview ? 'preview' : 'preparing'}
        style=${styleMap({ height: this._floorStageHeight(), background: this._stageBg(disp) || undefined, '--wall-fill': disp.wallFill.c })}>
        ${this._renderStageEnvironment(dayCycle)}
        ${failed || this._floorSwitch ? nothing
          : this._spatial.recovering ? this._spatial.statusVisible ? this._startupStatus() : nothing
          : this._renderStartupFloor(true)}
        ${visiblePreview ? html`<div class="zoomwrap" inert style="pointer-events:none">
          <svg class="plan-svg" data-hp-cache-preview data-hp-live-viewbox="camera" aria-hidden="true" viewBox="${view.x} ${view.y} ${view.w} ${view.h}">
            ${renderFloorPreview(visiblePreview)}
          </svg>
        </div>` : nothing}
        ${failed ? html`<div class="recoveryoverlay hpf-empty-state hpf-empty-state-overlay floor-preparation-error">
          <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
          <span role="status">${this._t('plan.prepare_failed')}</span>
          <button type="button" class="btn on" @click=${this._retryFloorPreparation}>${this._t('continuity.retry')}</button>
          ${this._norm && this._canEdit && !this._kiosk ? html`<button type="button" class="btn"
            data-hp="floor-error-support" @click=${this._openSupportDialog}>${this._t('support.title')}</button>` : nothing}
        </div>` : nothing}
        ${this.planHost.capabilities.summary ? this._summary?.renderMeasure() : nothing}
        ${!failed && this.planHost.capabilities.summary ? this._summary?.renderPanel() : nothing}
      </div>
    `);
  }
  private _discardedPanel?: boolean;
  private _holdingUnchanged3dFrame = false;

  private _renderBody(): TemplateResult | typeof nothing | typeof noChange {
    this._floorHolding = false; this._floorPassive = false;
    this._holdingUnchanged3dFrame = false;
    if (this._discardedPanel === undefined && this.panelHost && this.panelRoutePrefix)
      this._discardedPanel = takeDiscardedPanel(this.ownerDocument, this.panelRoutePrefix);
    if (this._discardedPanel && this._desiredProjection === 'iso') {
      this._discardedPanel = false;
      this._spatial.startDiscard();
    } else if (this._discardedPanel && this._loadOk) this._discardedPanel = false;
    if (!this._floorSwitch && this._continuity.state !== 'steady' && this._continuityDataReady)
      this._spatial.coverChangedCandidate();
    if (this._spatial.holding) return this._renderPreparedFloorFrame(noChange);
    if (this._floorSwitch && (this._floorSwitch.floor !== this._space || this._mode !== 'view'
      || this._floorSwitch.authority !== this.planHost.authorityKey || !this.planHost.environment.permissions.read))
      this._cancelFloorSwitch();
    this._startupSource = undefined;
    this._observeStartupFloor();
    const environment = this.planHost.environment;
    if (!this._config || !environment.ready) {
      const suspended3d = this._config && (this._loadOk || this._usingCached3dPanel())
        && environment.permissions.read && this._desiredProjection === 'iso';
      if (suspended3d && !this._spatial.recovering && this._continuity.hasCompleteFrame && this._spatial.canRetainFrame()) {
        // A withdrawn HA snapshot can still belong to the owner of the canvas.
        // Keep the matching DOM as well as its pixels until HA can drive it again.
        this._holdingUnchanged3dFrame = true;
        this._stageEl?.setAttribute('inert', '');
        return noChange;
      }
      this._floorPreparation?.invalidate(); this._floorPendingMode = null;
      if (!suspended3d) return nothing;
      this._spatial.startConnectionRecovery();
      return this._renderPendingFloor();
    }
    if (!this.planHost.environment.permissions.read) this._floorPreparation?.invalidate();
    this._floorPreparation?.ensure();
    const terminalFrame = this._terminalFrame;
    this._terminalFrame = 0;
    if (terminalFrame === 1) return noChange;
    const localeGate = this._syncDangerConfirmLocaleGate();
    if (localeGate === 'cold') return languageLoadingTemplate();
    if (localeGate === 'warm') return noChange;
    const onboardingRuntimeRequested = !!this._importDialog
      || !!(this._spaceDialog && this._spaceDialogUsesOnboardingRuntime(this._spaceDialog.mode));
    const editorRuntimeRequested = this._mode !== 'view'
      || !!(this._roomDialog || this._mergeDialog || this._openingDialog
        || this._physicalDialog || this._partitionDeleteDialog || this._roomDeleteDialog
        || this._decorTextDialog || this._decorShapeDialog || this._backdropDialog
        || this._decorEraseConfirm
        || (this._spaceDialog && !this._spaceDialogUsesOnboardingRuntime(this._spaceDialog.mode))
        || this._deviceInbox
        || this._markerDialog || this._rulesDialog || this._settingsDialog || this._supportDialog
        || this._alignDialog || this._backupExportDialog || this._backupImportDialog
        // #763: no `_kioskDialog` — the core draws the kiosk scale dialog and the summary runtime saves it
        || this._vacFit || this._vacCalConfirm);
    if (onboardingRuntimeRequested && !this._onboardingRuntime) { // a render reconciles; it is not an intent (#757)
      void this._onboardingRuntimeLoader.ensure('reconcile');
    }
    if (editorRuntimeRequested && !this._editorRuntime) {
      void this._editorRuntimeLoader.ensure('reconcile').then(ready => {
        if (ready && this.isConnected) this.requestUpdate();
      });
    }
    const model = this._model;
    const diagnostics = this._renderLife.diagnostics(
      this._planHass, this._markers, (binding) => this._bindingStatus(binding), this._haRegistry,
    );
    const fixed = this._fixedFloorState(model);
    if (fixed.kind === 'pending') {
      return html`<ha-card data-fixed-floor-state="pending" data-hp-state=${this._booting ? 'booting' : 'ready'} data-hp-mode=${this._mode}>
        ${this.panelHost ? this._renderEmptyPanelHeader() : html`<div class="head hpf-chrome-group">
          <div class="title hpf-heading hpf-heading-inline"><ha-icon icon="mdi:home-city"></ha-icon>${this._config.title || this._t('card.title')}</div>
        </div>`}
        <div class="empty hpf-empty-state" data-hp="empty" role="status" aria-live="polite">
          <ha-icon icon="mdi:loading" class="big fixedfloor-loading hpf-spinner"></ha-icon>
          <p>${this._t('fixed_floor.loading')}</p>
        </div>
      </ha-card>`;
    }
    if (fixed.kind === 'invalid') {
      return html`<ha-card
        data-hp-state=${this._booting ? 'booting' : 'ready'} data-hp-mode=${this._mode}
        data-fixed-floor-state="invalid"
        data-fixed-floor-reason=${fixed.reason}>
        ${this.panelHost ? this._renderEmptyPanelHeader() : html`<div class="head hpf-chrome-group">
          <div class="title hpf-heading hpf-heading-inline"><ha-icon icon="mdi:home-city"></ha-icon>${this._config.title || this._t('card.title')}</div>
        </div>`}
        <div class="empty hpf-empty-state fixedfloor-error" data-hp="empty" role="alert" aria-live="assertive">
          <ha-icon icon="mdi:alert-circle-outline" class="big"></ha-icon>
          <p><b>${this._t('fixed_floor.invalid_title')}</b></p>
          <p>${this._t('fixed_floor.invalid_body', { value: this._fixedFloorValue(fixed.value) })}</p>
        </div>
      </ha-card>`;
    }
    if (!model.length || (this._savingFirstDraw && this._showStartChoices)) {
      return html`<ha-card
        data-hp-state=${this._booting ? 'booting' : 'ready'} data-hp-mode=${this._mode}
        data-continuity-state=${this._continuity.state}
        data-continuity-token=${this._continuity.token}
        data-frame-fingerprint=${this._continuity.frameFingerprint || nothing}
        data-recovery-reason=${(this._continuity.overlayVisible || this._continuity.state === 'recovery-error')
          ? this._continuity.recoveryReason || nothing : nothing}
        data-ha-registry-access=${diagnostics.registry.access}
        data-ha-disabled-bindings=${diagnostics.bindings.ha_disabled}
        data-ha-unverified-bindings=${diagnostics.bindings.unverified}>
        ${this.panelHost ? this._renderEmptyPanelHeader() : html`<div class="head hpf-chrome-group">
          <div class="title hpf-heading hpf-heading-inline"><ha-icon icon="mdi:home-city"></ha-icon>${this._config.title || this._t('card.title')}</div>
        </div>`}
        ${this._coordinateLock.renderUpdateNotice()}
        ${this._planRecoveryRequired ? html`
          <div class="empty hpf-empty-state" data-hp="empty" role="alert">
            <ha-icon icon="mdi:alert-circle-outline" class="big"></ha-icon>
            <p>${this._t('empty.recovery_title')}</p>
            ${this._renderPlanRecoveryHint()}
          </div>` : this._showStartChoices ? this._renderFirstPlan() : html`
          <div class="empty hpf-empty-state" data-hp="empty">
            <ha-icon icon="mdi:floor-plan" class="big"></ha-icon>
            <p>${this._t('empty.no_spaces')}</p>
            ${!this._serverStorage || this._loadOk
              ? html`<p class="muted">${this._t(this._serverStorage ? 'empty.read_only' : 'empty.install')}</p>`
              : nothing}
            <hp-plan-converter-info placement="empty" .language=${langOf(this._presentation, this._config?.language)}></hp-plan-converter-info>
          </div>`}
        ${dialogPresence(this._spaceDialog && !this._startingPlan && !this._agentFloor.dialog
          ? (this._onboardingRuntime || this._editorRuntime) ? this._renderSpaceDialog() : nothing
          : nothing, animateDialogExit(this, 'space'))}
        ${dialogPresence(this._importDialog ? this._onboardingRuntime ? this._renderImportDialog() : nothing : nothing)}
        ${dialogPresence(renderAgentFloorDialog(this._agentFloor, this._presentation, this._agentFloorT))}
        ${dialogPresence(renderAgentEditReview(this._agentFloor, this._presentation, this._agentFloorT))}
        ${dialogPresence(this._backupImportDialog && this._editorRuntime ? this._renderBackupImportDialog() : nothing)}
        ${dialogPresence(this._backdropGuard
          ? (this._editorRuntime
            ? this._editorRuntime._renderBackdropGuard()
            : this._onboardingRuntime?._renderBackdropGuard() ?? nothing)
          : nothing)}
        <div data-hp="toast-portal"></div>
      </ha-card>`;
    }
    if (!this.planHost.environment.permissions.read) return nothing;
    const space = this._spaceModel();
    if (!space) return nothing;
    if (this._floorSwitch?.phase === 'leaving') return this._renderPreparedFloorFrame(noChange, diagnostics);
    const wantsStockModels = this._desiredProjection === 'iso' && ISO_LAB_FURNITURE
      && this._shownDecor(this._spaceDisplayForRender().hideDecor).some(item => item.kind === 'furniture');
    // A native spiral is already a complete, navigable flight. Its catalog
    // upgrade must not hold the first frame hostage on a slow connection.
    const wantsCatalog = wantsStockModels || (this._desiredProjection === 'iso' && this._stairsView.hasSpiral());
    if (wantsCatalog) this._furnitureCatalog.update(true);
    const cached3d = this._usingCached3dPanel();
    if (!this._ensureFloorPreparation()) {
      if (this._floorPreparation?.failed) {
        this._spatial.abandonRecovery();
        this._startupFloor?.disablePreview();
        this._clearStartupAssetWait();
        this._finishStartupFade();
        this._startupStyle = undefined;
        return this._renderPendingFloor();
      }
      if (cached3d && this._spatial.canRetainFrame()) {
        // Hydrate the now-authoritative model in the background. This canvas
        // and its DOM belong to the same floor, structure, camera and reader.
        this._holdingUnchanged3dFrame = true;
        return noChange;
      }
      if (this._floorCompleteSpace === space.id && this._floorCompleteAuthority === this.planHost.authorityKey
        && this._loadOk && this._mode === 'view' && this.renderRoot.querySelector('.stage:not([data-hp-floor-cache])')) {
        this._floorHolding = true; return this._renderPreparedFloorFrame(noChange, diagnostics);
      }
      return this._renderPendingFloor();
    }
    // L1 stays visible until the existing boot window can reveal the complete
    // frame; swapping it for hpboot-hidden live DOM would introduce a blank gap.
    if (this._booting && this._floorPreparation?.preview) return this._renderPendingFloor();
    this._floorCompleteSpace = space.id; this._floorCompleteAuthority = this.planHost.authorityKey;
    this._editorRuntime?._beginResizeBaseFrame();
    const vb = space.vb;
    let projection = this._effectiveProjection();
    // A pending lazy import/theme still owes a 3D frame. A resolved flat
    // plan owes no such frame and the ordinary flat retry must stay usable.
    if (projection === 'flat' && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime))
      this._spatial.abandonRecovery();
    if (this._startupPending && this._isoFirstFrame.readiness(this._desiredProjection, projection, !!this._isoSceneRuntime) === 'fallback') {
      this._startupFloor?.disablePreview();
      this._startupStyle = undefined;
    }
    this._renderProjection = projection;
    if (this._labs.active.length) noteLabsRender();
    let iso = projection === 'iso';
    if (cached3d) {
      // This mount's native-copy barrier owns the first reveal, not a second
      // startup image transition when the server pair finally arrives.
      this._startupFloor?.skipImage();
      if (iso) this._spatial.startCachedPanelFrame();
      if (this._loadOk) this._scoped3dHintOwner = undefined;
    }
    this._editorSessions.frame(iso, !!this._plan3dFailure);
    const sessionScene = this._editorSessions.scene;
    const isoRuntime = iso ? this._isoSceneRuntime : null;
    // Active user-hidden devices are ordinary projected rows. Only disabled
    // service ghosts remain exclusive to the Devices editor.
    const showGhosts = this._mode === 'devices' && this._showAll;
    const leds = ledStripsByMarker(space);
    const allDevs = sessionScene ? [] : visibleIconMarkers(this._renderDevices, space.id, leds, showGhosts);
    const lamps = sessionScene ? null : this._lampView();
    const lampById: ReadonlyMap<string, import('./light-model-runtime').Fixture> = lamps?.fixtures ?? new Map();
    // A hidden or disabled device takes its light away; the body has no icon, state or input either.
    const fixtures = new Map(allDevs.flatMap(d => { const found = lampById.get(d.id); return found ? [[d.id, found] as const] : []; }));
    const lampEditor = this._mode === 'devices' || this._mode === 'decor' && this._canEdit && this._haLightModelsApi === 1
      && this._decorList.some(item => item.kind === 'furniture' && (item.light || this._furnitureCatalog.variant(item)?.light))
      ? this._mode === 'decor' || lamps?.linked.size ? this._lightEditor(space.id) : this._lightModels : null;
    const lampInput = this._mode === 'devices' ? lampEditor ?? undefined : undefined;
    // The editors work with the models themselves. In View the icon is a small tag beside the
    // top view, and in 3D it returns by itself whenever the body is not on screen.
    const devs = allDevs.filter(d => this._mode !== 'view' ? !lamps?.linked.has(d.id) : !iso || !fixtures.get(d.id)?.shown);
    const lampAlerts = Object.fromEntries(allDevs.flatMap(d => {
      const kind = fixtures.get(d.id)?.shown && lamps!.alert(d);
      return kind ? [[d.id, kind] as const] : [];
    }));
    // #780 r1 M1: a strip keeps its value badge at the anchor; no icon, pulse or slot.
    const ledDevs = !sessionScene && leds.size ? this._renderDevices.filter((d) => d.space === space.id && !d.hidden && leds.has(d.id)) : [];
    const disp = this._spaceDisplayForRender();
    if (!wantsCatalog) this._furnitureCatalog.update(iso && this._mode === 'view');
    const models = disp.hideDecor ? [] : this._decorList.filter(item => item.kind === 'model3d');
    // The warm panel snapshot contains placements, not decoded meshes. An
    // offline resolve would settle as a failure and expose a partial scene.
    if (cached3d && !environment.connected && (models.length || wantsStockModels)
        && this._spatial.waitForCachedModelConnection(MODEL_WAIT_MS)) return this._renderPendingFloor();
    ensureModelViews(this, models, space.id);
    if (iso && this._loadOk && !this._floorSwitch && !this._modeTransitionBusy) {
      // A reduced-motion return has no fade to hide the destination until its
      // native copy exists. The same mask also covers a cold floor with models.
      if (models.length && !this._floorModelsReady()) this._spatial.waitForInitialFrame('3d-model-frame');
      else if (this._reducedMotion && this._continuity.hasCompleteFrame)
        this._spatial.waitForInitialFrame('3d-reduced-motion');
    }
    const roomFills = this._resolvedRoomFills(space, disp, !!sessionScene);
    this._isoLightFloors = iso ? this._isoFirstFrame.lightFloors(roomFills.byId) : null;
    const showLqi = effectiveShowLqi(this._settings, disp.showLqi, this._config.show_signal);
    const cfgSize = this._config.icon_size ?? 2.5;
    const iconPct = cfgSize > 8 ? 2.5 : cfgSize;
    const deviceBasePct = effectiveDeviceBaseSize(iconPct);
    const contactBaseDiameter = deviceBasePct * iconUnit(space) / 100
      * (this._mode === 'view' ? this._effectiveKioskScale.icon : 1);
    this._lampTagRadius = contactBaseDiameter * this._lampTagScale / 2;
    let isoScene = iso ? this._renderIsoScene : null;
    const pendingFit = this._instantProjectionFit, stageSize = this._lastValidStageSize;
    if (isoScene && !pendingFit && stageSize) this._restoreOpeningPerspective(isoScene, stageSize);
    this._adoptViewPlane(isoScene?.camera ?? null);
    if (pendingFit) {
      if (pendingFit.space !== space.id || pendingFit.authority !== this.planHost.authorityKey
          || pendingFit.projection !== this._desiredProjection
          || projection === 'flat' && pendingFit.projection === 'iso'
            && !this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime)) {
        this._instantProjectionFit = null;
      } else if (pendingFit.projection === projection && stageSize && (!iso || isoScene)) {
        const saved = this._projectionOpeningCamera(projection, stageSize);
        const fit = saved ? null : this._takeSessionReturn() ?? this._fittedViewport(...stageSize);
        const camera = saved ?? (fit && this._physicalCamera(fit, ...stageSize));
        if (camera) {
          this._instantProjectionFit = null;
          this._view = camera.viewBox; this._zoom = camera.zoom;
        }
      }
    }
    let view = this._authoredView(this._viewOr(this._baseVb(projection, isoScene)), projection);
    let isoFrame: ReturnType<typeof import('./plan-3d-runtime').preparePlan3dFrame> | null = null;
    const currentWallLights: PlanLightFieldSource[] = [];
    if (this._mode === 'plan' && this._tool === 'select' && hasMarkers(this.planHost.capabilities)
      && space.led_strips?.some(strip => strip.marker && strip.active !== false)) this._ledEd(space.id);
    this._spatial.resetPresentation();
    this._flatExportScene = undefined;
    const viewBasis = CANONICAL_VIEW_BASIS;
    const scale = 5 * viewBasis.canonicalToScene;
    let useFurnitureVolume = iso && disp.showBorders && ISO_LAB_FURNITURE && this._mode === 'view';
    let stairVolumes: ReturnType<StairViewRuntime['volumeItems']> | undefined;
    const furniture3d: import('./plan-3d-world').Plan3dFurniture[] = [];
    const stock: StockFurnitureModel[] = [];
    try {
      if (isoScene && isoRuntime) {
        if (!sessionScene) {
          this._renderGlowLayer(space, disp, view, sources => currentWallLights.push(...sources));
          this._ledRt(space)?.renderLedFieldFor(this as never, space, disp.glow, source => currentWallLights.push(source));
        }
        if (useFurnitureVolume) {
          this._projectFurniture3d(this._shownDecor(disp.hideDecor), this._decorList, lamps, fixtures,
            furniture3d, stock, this._lampSectionHeightCm, sessionScene && (item => sessionScene.object(item, 'decor')));
        }
        stairVolumes = this._stairsView.volumeItems(isoScene.camera);
        isoFrame = isoRuntime.preparePlan3dFrame({
          display: disp, scene: isoScene, openings: this._openingsR,
          amountOf: opening => this._openingAmtForProjection(opening, projection),
          visualOf: opening => resolveOpeningVisual(opening,
            eid => this._renderOpeningEntityAvailable(eid) ? this._renderPlanHass.states[eid] : null,
            this._openingAmt(opening)),
          overlays: layers => this._isoOverlayScene(space, devs, disp, layers, isoScene, iconPct, deviceBasePct, showLqi),
        });
      }
    } catch (error) {
      this._latchIsoFallback(isoScene?.key || this._isoInvalidKey(), error);
      this._cancelCameraTransition(false); projection = 'flat'; iso = false; isoScene = null; isoFrame = null;
      this._renderProjection = 'flat'; this._renderIsoScene = null;
      this._isoProjectionSnapshot = 'flat'; this._view = null;
      this._viewPlane = null; this._viewPlaneKnown = true;
      // The same Lit pass rendered raised opening barriers before the failure.
      this._lightBarrierPass.invalidate(space);
      useFurnitureVolume = false;
      stairVolumes = undefined;
      view = this._authoredView(this._viewOr(this._baseVb('flat', null)), 'flat');
    }
    const spatial = isoFrame?.layers.structural === true;
    const drafts = sessionScene && (this._curSpaceCfg?.stairs as Stair[] | undefined);
    const stairs3d = spatial ? this._stairsView.physicalItems().map(item => {
      const source = drafts && drafts.find(stair => stair.id === item.id);
      if (!source || !sessionScene) return item;
      const preview = sessionScene.object(source, 'stairs');
      return preview === source ? item : { ...item, finishes: stairFinishes(preview) };
    }) : [];
    this._projectSpiralModels(stairs3d, stock);
    const customAssets = loadedModelAssets(this);
    const customShapes = visibleModelShapes(this, models);
    const stockSelection = spatial && (!models.length || this._floorModelsReady())
      ? this._furnitureCatalog.pickModels(stock, customShapes, customAssets) : [];
    const stockViewKey = space.id + ':' + this._furnitureCatalog.revision;
    ensureModelViews(this._stockModelHost, stockSelection, stockViewKey, this._furnitureCatalog.models());
    // Keep the startup surface until the destination can be submitted with its models.
    // Submitting the temporary scene would also compile and upload it on the critical path.
    if (spatial && wantsStockModels && (!this._spatial.host || this._spatial.recovering || this._floorSwitch?.phase === 'waiting')
        && (this._furnitureCatalog.awaitingInitialRead
          || !this._floorModelsReady() || !modelViewsReady(this._stockModelHost, stockSelection, stockViewKey))) {
      this._stockShadersPending = !this._floorSwitch && stockSelection.length > 0;
      return this._renderPendingFloor();
    }
    const stockShapes = visibleModelShapes(this._stockModelHost, stockSelection);
    const stockIds = new Set(stockShapes.map(shape => shape.id));
    const roomHover = this._roomHoverPaths(space);
    let sun3d: readonly import('./iso-sun').IsoSunLight[] = [];
    const skySettings = isoScene ? this._sunSpace() : undefined;
    const sky3d = sessionScene ? { ambient: [1, 1, 1] as [number, number, number] } : isoScene && isoRuntime ? isoRuntime.planSky(this._renderPlanHass, this._renderPlanHass?.config,
      this._settings?.summary_panel?.weather, new Date(), skySettings.time_lighting_3d !== false,
      skySettings.constant_light_3d, this._previousEnvironment?.states) : undefined;
    const windowSource = sky3d && 'source' in sky3d ? sky3d.source : undefined;
    if (isoScene && !sessionScene) this._renderSunRays(space, { physical: isoScene.physical, source: windowSource, accept: beams => { sun3d = beams; } });
    // Eager pattern for the flat wall layer (#689).
    const hatchStep = wallHatchSceneStep(CANONICAL_VIEW_BASIS.canonicalToScene);
    const stripe = 2 * (hatchStep / HATCH_BASE_STEP_UNITS);
    const wallHatch = svg`<defs><pattern id="hp-wall-hatch" patternUnits="userSpaceOnUse"
        width="${hatchStep}" height="${hatchStep}" patternTransform="rotate(45)"><path d="M0 0 L0 ${hatchStep}" stroke="${disp.color || '#607d8b'}" stroke-width="${stripe}"></path></pattern></defs>`;
    if (isoScene && isoFrame?.layers.structural && isoRuntime) {
      this._spatial.devices = isoFrame.overlays?.devices;
      this._spatial.locks = isoFrame.overlays?.locks;
      const content = this._frameOf();
      // Ground-level masonry is shared with the 2D plan. It includes window
      // aprons but not door thresholds. Only translucent 3D exposes this ink.
      const wallBase = disp.transparentWalls3d && (disp.opacity > 0 || disp.wallFill.a > 0)
        && (disp.opacity < 1 || disp.wallFill.a < 1) ? this._isoWallBaseGeometry() : null;
      const floorInk = (neutral: boolean): import('./plan-3d-world').Plan3dFloorInk | undefined => {
        const bounds = content.all, decor = this._decorList;
        const volumeCatalog = useFurnitureVolume && !disp.hideDecor && decor.some(shape => shape.kind === 'furniture');
        const catalogueState = volumeCatalog ? FURNITURE_VOLUME_RUNTIME.state() : undefined;
        const strokes = !disp.hideDecor && decor.some(shape => shape.kind === 'model3d'
          ? modelStatus(this, shape.id) !== 'visible'
          : shape.kind !== 'furniture' || !useFurnitureVolume
            || (!furnitureParts(shape.symbol) && !this._furnitureCatalog.variant(shape)));
        const zeroWalls = this._zeroWalls();
        const stairs = this._curSpaceCfg?.stairs;
        if (!strokes && !zeroWalls.lines.length && !stairs?.length) return;
        const authority = this.planHost.authorityKey;
        const scope = space.id;
        // The resolver creates fresh arrays on every call, including a no-op
        // redraw. Key the captured ink by value so a frame-settle update
        // cannot repeatedly cancel the same in-flight decode.
        const key = [scope, neutral, bounds.x, bounds.y, bounds.w, bounds.h, RENDER_UNITS_PER_CM, decor, disp.hideDecor,
          ...decor.flatMap(shape => shape.kind === 'model3d' ? [shape.id, modelStatus(this, shape.id), customAssets.get(shape.asset_id)?.topView] : []),
          useFurnitureVolume, catalogueState, this._furnitureCatalog.revision, disp.color, disp.showBorders, zeroWalls.style, contentFingerprint(zeroWalls.lines), stairs,
          ...decor.flatMap(shape => shape.kind === 'text' && !neutral ? [this._renderDeviceSnapshot?.facts.get(`decor:${space.id}:${shape.id}`)]
            : shape.kind === 'image' ? [this._display(this._decorAssets.get(shape.asset_id)?.url)] : [])];
        // All flat ink needs projected detail, including floor shapes
        // and text in spaces without an imported image.
        const detail = !neutral;
        const imageBounds = detail && strokes ? () => decor.flatMap(shape => {
          if (shape.kind !== 'image' || shape.opacity === 0 || !this._decorAssets.has(shape.asset_id)) return [];
          const item = decorBoxItem(shape);
          return item ? [item] : [];
        }) : undefined;
        return { scope, key, bounds, detail, imageBounds, capture: async signal => {
          // Wait briefly so the first frame uses the volume catalogue when
          // it can. Its state is in the key: late volumes replace the
          // temporary floor ink instead of leaving duplicate furniture.
          if (catalogueState === 'pending')
            await FURNITURE_VOLUME_RUNTIME.waitForFirstFrame(this._furnitureVolumeObserver);
          const stage = this._stageEl;
          if (!stage || signal.aborted || this.planHost.authorityKey !== authority || this._space !== scope) return null;
          return this._captureStartupSvg(stage, () => [
            svg`${this._renderZeroWalls(disp)}${this._stairsView.renderLayer(stairVolumes)}`,
            strokes ? this._renderDecorLayer(undefined, bounds, useFurnitureVolume ? 'floor' : 'flat-floor', neutral) : svg``,
          ], bounds, signal, undefined, true);
        } };
      };
      const cuts = this._openCuts(), union = this._wallUnionGeometry()?.roomGeom;
      const roomFloorPaint = this._roomFloorPaintFor(space, true);
      const architectureFinish = architectureFinishScene(space, this._openingsR, this._finishImageSource, sessionScene);
      const rooms3d = (fills: RoomFillFrame) => projectPlan3dRooms(space, disp, fills.byRoom, (id, room) => {
        const prepared = roomFloorPaint.get(id)?.geometry;
        if (prepared) return prepared;
        const polygon = (room.id ? this._innerRoomContour(space, room.id, cuts, union) : null) ?? roomPoly(room);
        if (!polygon) return;
        const floor = this._cleanFloor(room, polygon, space);
        return floor.geom ?? [[floor.floor]];
      }, this._finishImageSource, sessionScene ? (id, room) => sessionScene.finish({ kind: 'floor', id }, room.finish?.floor) : undefined);
      const paintedRoomInputs = rooms3d(roomFills);
      sessionScene?.roomsRendered(paintedRoomInputs);
      const sectionHeight = sceneWallSectionHeight(CANONICAL_VIEW_BASIS, this._curSpaceCfg);
      const authority = this.planHost.authorityKey;
      const profile = this._profileViewport;
      const navigation = this._spatial.navigationFor(space.id, authority, this._kiosk,
        this._cardViewport.addressed && (!this._hasScreenProfile || profile?.enabled) ? {
          pose: this._savedCardViewport('iso')?.pose,
          settled: pose => {
            if (profile !== this._profileViewport || profile && !pose) return;
            if (this._space === space.id && this.planHost.authorityKey === authority) this._writeCardViewport('iso', pose);
          },
        } : undefined, profile);
      if (this._cameraLocked) delete navigation.pose;
      const lights = projectPlan3dLights(space, disp, this._renderDevices, sectionHeight,
        currentWallLights, id => {
          const fixture = fixtures.get(id);
          return fixture && lamps?.light(fixture);
        }, isoRuntime.lampEmissionHeight);
      if (windowSource) lights.push(...projectPlan3dSun(windowSource, sun3d, this._sunOut));
      const pointShadowIds = this._mode === 'view' && this._externalScreen.reduced_shadows === true
        ? isoRuntime.reducedPointShadowIds(lights, currentWallLights.length
          ? space.rooms.flatMap(room => { const poly = roomPoly(room); return poly ? [poly] : []; }) : [])
        : undefined;
      this._spatial.presentation = {
        floorId: space.id, floorEpoch: this._cfgEpoch, floorAuthority: authority, floorConnection: environment.connectionRevision,
        floorGeometry: this._floorPreparation?.preparedGeometryKey, retainPreviousFrame: this._floorSwitch?.retained3d, navigation,
        preset: isoCameraFor(this._rotationForProjection('iso')),
        bounds: isoRuntime.isoWorldBounds(isoScene, content.rect), content: content.all,
        sectionHeight, cameraHeight: isoScene.cameraHeight,
        lightScope: [this.planHost.authorityKey, isoScene.key, this._space].join('|'),
        aperturesEnabled: !sessionScene && this._effSunRays() && this._effNorth() !== null,
        animateLights: !this._reducedMotion && !this._modeTransitionBusy && !this._floorPassive,
        labelShadows: disp.showNames ? space.rooms.flatMap((room): import('./plan-3d-world').Plan3dContactShadow[] => {
          const placement = isoFrame?.overlays?.rooms.get(room);
          if (!room.name || !placement) return [];
          const opacity = roomNameColorOf(disp.nameColor, room).a;
          const font = 10 * scale * this._labelScale(room) * disp.cardNameScale
            * this._effectiveKioskScale.font * clampScale(room.settings?.name_scale);
          return [[...placement.floorAnchor, font * (1 + Math.min(32, [...room.name].length) * .57), font * 1.6, opacity * .16]];
        }) : [],
        world: {
          sky: sky3d?.ambient,
          physical: isoScene.physical, display: disp, visualScale: scale,
          paper: this._isoFirstFrame.paperColor,
          contrastColors: this._planContrastColors,
          backdrop: space.bg ? { url: this._display(space.bg.href), x: space.bg.x, y: space.bg.y,
            w: space.bg.w, h: space.bg.h, angle: space.bg.angle ?? 0, opacity: space.bg.opacity ?? 1 } : undefined,
          floorInk: floorInk(false),
          wallBase: wallBase && { paths: wallBase.paths, bounds: content.all },
          roomHover: this._spatialRoomHoverPaint(roomHover, content.all),
          panels: isoFrame.panels, roofWindows: disp.hideOpenings ? [] : this._roofWindows.visibleItems,
          rooms: paintedRoomInputs, architectureFinish, ...sessionScene?.world(space, this._reducedMotion),
          furniture: furniture3d.filter(item => !stockIds.has(item.record.id)),
          furnitureVolumeState: useFurnitureVolume && furniture3d.length ? FURNITURE_VOLUME_RUNTIME.state() : undefined,
          stairs: stairs3d.map(item => ({ ...item, catalog: !!item.volume.helix && stockIds.has('stair:' + item.id) })),
          modelShapes: [...customShapes, ...stockShapes],
          modelAssets: new Map([...customAssets, ...loadedModelAssets(this._stockModelHost)]),
          modelAssetRevision: [modelRevision(this), modelRevision(this._stockModelHost)].join(':'),
          ribbons: sessionScene ? undefined : this._ledRt(space)?.plan3dLedRibbons(this as never, space, disp.glow),
          lampAlerts, lampStill: this._reducedMotion,
          decorWidth: NORM_W, decorHeight: this._decorH,
          lights, pointShadowIds,
        },
      };
      if (this._mode === 'view' && projection === this._desiredProjection && !this._modeTransitionBusy && !this._plan3dHost?.freeCamera) {
        const { layers } = isoFrame, scene = isoScene;
        this._spatial.prepareStartupPreview({
          floorInk: () => floorInk(true),
          rooms: () => rooms3d(this._resolvedRoomFills(space, disp, true)),
          panels: () => isoRuntime.resolveIsoOpeningPanels(layers, scene, this._openingsR, opening => resolvedOpeningAmount(opening, () => null),
            opening => resolveOpeningVisual(opening, () => null, resolvedOpeningAmount(opening, () => null))),
        });
      }
    }
    const floorCamera = this._isoFloorCamera;
    const markerCamera = ISO_LAB_FLOOR_MARKERS && floorCamera;
    // Opposite views share the same lettering. In a direct view the
    // horizontal plan axis determines the reading direction.
    const roomLabelCamera = markerCamera ? { ...markerCamera,
      rotDeg: isoReadingYaw(markerCamera.rotDeg) } : null;
    const roomLabelDepth = roomLabelCamera ? isoTileDepthStyles(roomLabelCamera) : null;
    const isoLayers = isoFrame?.layers ?? null;
    const isoOverlays = isoFrame?.overlays ?? null;
    const raiseRoomLabels = ISO_LAB_FLOOR_MARKERS && isoLayers?.structural && !!isoScene && disp.showNames;
    const floorView = this._planVisibleRect(view);
    // Background around the plan (view/kiosk; editors keep their own canvas).
    // Both settings dialogs preview their pending value live.
    const stageBg = this._editing ? '' : this._stageBg(disp);
    // opening rulers: the drag of an existing one OR the placement preview
    const opMeasure = this._opMeasureView;
    const backdropHref = space.bg ? this._display(space.bg.href) : '';
    const calibration = this._mode === 'decor' ? this._editorRuntime?.backdropGesture.calibration : null;
    const propertiesPreview = !iso && !calibration ? this._editorRuntime?.properties.planPreview() : undefined;
    const backdropDraft = propertiesPreview?.backdrop;
    const previewBox = calibration ? this._editorRuntime?.backdropGesture.preview : backdropDraft ? planRect(backdropDraft) : null;
    const backdropPaint = space.bg ? backdropPaintBox(previewBox ?? space.bg, viewBasis) : null;

    const modeVisual = this._modeTransitionVisual;
    const dayCycle = this._dayCycleState();
    const dayCycleWeight = modeVisual?.viewWeight ?? (this._mode === 'view' ? 1 : 0);
    const paperShapes = this._paperShapes(space.rooms); const isoFirstFramePending = !this._modeProjectionCrossing && this._isoFirstFrame.pending(this._desiredProjection, !!this._isoSceneRuntime);
    const transitionStageBg = modeVisual?.stageColor || stageBg;
    const transitionBrightness = modeVisual?.sceneBrightness ?? 1;
    const sceneSpace = space;
    const renderRooms = (roomMode: HouseplanMode, canonical = true, fills = roomFills, flat = !iso): TemplateResult => {
      const planRoom = roomMode === 'plan';
      const roomPick = planRoom ? this._editorRuntime?.properties.roomSelection : null;
      const floorHover = flat || roomMode !== 'view';

              // audit L1: hoisted out of the per-room map — these depend on the
              // config, not on entity state, and were recomputed per room.
              const allZeroCuts = this._openCuts();
              const allThickCuts = this._thickWallCuts();
              const roomWallGeometry = this._wallUnionGeometry()?.roomGeom;
              const floorPaint = planRoom ? new Map<string, RoomFloorPaint>() : this._roomFloorPaintFor(sceneSpace, true);
              // Continue the existing room colour below translucent structure.
              // Hit testing and light still use the physical clean floor.
              const visibleFloor = !planRoom && iso && isoLayers?.structural && disp.transparentWalls3d
                ? this._roomFloorPaintFor(sceneSpace, true, true) : null;
              const polyCache = new Map<any, number[][] | null>();
              const polyOf = (rr: any) => {
                if (!polyCache.has(rr)) polyCache.set(rr, roomPoly(rr));
                return polyCache.get(rr)!;
              };
              const otherPolys = (rr: any) =>
                sceneSpace.rooms.filter((o) => o !== rr).map(polyOf).filter(Boolean) as number[][][];
              const shownRooms = sceneSpace.rooms.filter((r) => r.area || roomMode === 'view' || planRoom || disp.showBorders);
              // #742: keyed like openings and markers (plan.styles.ts, #525/#534/#742): a bare map() handed the
              // previous floor's room node to the new floor, and `.room`'s transition drew its fill in from white.
              return svg`<g class=${floorPaint.size ? 'room-floor-paint-layer' : nothing}>${keyed(sceneSpace.id, repeat(shownRooms, (r, index) => r.id || index, (r) => {
              let cls = (canonical ? 'room ' : 'hp-mode-room ') + (sceneSpace.bg ? 'overlay' : 'yard') + (planRoom ? ' outlined' : '');
              const isPicked = planRoom && (r.id === this._mergeSel || r.id === this._splitSel?.roomId
                || (!!r.id && r.id === roomPick?.id && !roomPick.label));
              if (isPicked)
                cls += ' picked';
              let style = '';
              const effFill = roomFillModeOf(disp.fill, r);
              if (!planRoom && (disp.showBorders || effFill !== 'none')) {
                cls += ' styled';
                const st: string[] = [];
                // keep the stroke colour even when borders are hidden, so hover can reveal it
                st.push(`--room-stroke:${disp.color}`, `--room-stroke-op:${disp.showBorders ? disp.opacity : 0}`);
                // One frame-local resolver drives both this room and every
                // thick-wall opening tunnel that continues its floor colour.
                const fillC = fills.byRoom.get(r) || null;
                if (fillC) {
                  cls += ' filled';
                  st.push(`--room-fill:${flat ? fillC.color : architecturalFloorTone(fillC.color, disp.wallFill.c, effFill === 'custom')}`, `--room-fill-op:${fillC.opacity}`);
                } else st.push('--room-fill:transparent', '--room-fill-op:0');
                style = st.join(';');
              }
              if (!canonical) style += ';pointer-events:none!important';
              let areaText: string | null | undefined;
              const tip = (e: PointerEvent) => {
                if (this._deferCameraHover(e)) return;
                enterRoom(e);
                this._showRoomPointerTip(e, r, showLqi, () => {
                  if (areaText === undefined) areaText = this._roomArea(r);
                  return areaText;
                });
              };
              const enterRoom = (event: PointerEvent) => {
                if (this._deferCameraHover(event)) return;
                this._notePointer(event);
                if (this._pointerModality.hoverEnabled) this._setRoomHover(sceneSpace, r);
              };
              const leaveRoom = floorHover ? () => this._clearPointerHover() : nothing;
              const myPoly = polyOf(r);
              // A room's ordinary solid stroke must not run beneath its zero
              // wall overlay — suppress it and draw a trimmed outline. This
              // includes exterior zero atoms, not only shared room boundaries.
              // Applies in the Plan editor too (picked rooms keep their full
              // amber highlight — the merge/split selection must stay visible).
              const zeroCuts = myPoly && !isPicked
                ? allZeroCuts.filter((cut) => {
                    const midpoint = [(cut[0] + cut[2]) / 2, (cut[1] + cut[3]) / 2];
                    return myPoly.some((point, index) => distToSegment(
                      midpoint,
                      [point[0], point[1], ...myPoly[(index + 1) % myPoly.length]],
                    ) <= this._gridPitch * 0.08);
                  })
                : [];
              const thickCuts = !isPicked ? allThickCuts : [];
              const edgeCuts = zeroCuts.concat(thickCuts);
              if (edgeCuts.length) cls += ' noedge';
              // island rooms punch holes in their parent's fill (evenodd)
              const walls = this._spaceWalls;
              const fillPoly = (walls.length && r.id && myPoly)
                ? (this._innerRoomContour(sceneSpace, r.id, allZeroCuts, roomWallGeometry) || myPoly)
                : myPoly;
              const holes = fillPoly ? islandsOf(fillPoly, otherPolys(r)) : [];
              const pathD = (pts: number[][]) =>
                'M ' + pts.map((p) => p[0] + ' ' + p[1]).join(' L ') + ' Z';
              const obstaclePath = fillPoly ? this._cleanFloor(r, fillPoly, sceneSpace).path : '';
              const roomId = r.id || '#' + sceneSpace.rooms.indexOf(r);
              const paint = floorPaint.get(roomId);
              const visiblePaint = fills.byRoom.has(r) ? visibleFloor?.get(roomId)?.path : undefined;
              const paintedPath = visiblePaint || paint?.path;
              // docs/STYLING-HOOKS.md §3 — the same three hooks whichever SVG
              // element this room happens to be drawn as today
              const hpId = r.id || nothing;
              const hpArea = r.area || nothing;
              const shape = paintedPath !== undefined
                ? svg`<path data-mode-room-paint class="${cls}" style="${style};pointer-events:none" fill-rule="evenodd"
                    data-hp=${canonical ? 'room' : nothing} data-id=${hpId} data-area=${hpArea} data-mode-room-id=${r.id || nothing} data-mode-room-area=${r.area || nothing} d=${paintedPath}></path>`
                : obstaclePath && fillPoly
                ? svg`<path class="${cls}" style="${style}" fill-rule="evenodd"
                    data-hp=${canonical ? 'room' : nothing} data-id=${hpId} data-area=${hpArea} data-mode-room-id=${r.id || nothing} data-mode-room-area=${r.area || nothing}
                    d="${[obstaclePath, ...holes.map(pathD)].join(' ')}"
                    @pointerenter=${floorHover ? enterRoom : nothing}
                    @pointermove=${floorHover ? tip : nothing}
                    @pointerleave=${leaveRoom}></path>`
                : holes.length && fillPoly
                ? svg`<path class="${cls}" style="${style}" fill-rule="evenodd"
                    data-hp=${canonical ? 'room' : nothing} data-id=${hpId} data-area=${hpArea} data-mode-room-id=${r.id || nothing} data-mode-room-area=${r.area || nothing}
                    d="${[fillPoly, ...holes].map(pathD).join(' ')}"
                    @pointerenter=${floorHover ? enterRoom : nothing}
                    @pointermove=${floorHover ? tip : nothing}
                    @pointerleave=${leaveRoom}></path>`
                 : fillPoly && fillPoly !== myPoly
                 ? svg`<polygon class="${cls}" style="${style}" points="${fillPoly.map((p) => p.join(',')).join(' ')}"
                     data-hp=${canonical ? 'room' : nothing} data-id=${hpId} data-area=${hpArea} data-mode-room-id=${r.id || nothing} data-mode-room-area=${r.area || nothing}
                    @pointerenter=${floorHover ? enterRoom : nothing}
                    @pointermove=${floorHover ? tip : nothing}
                    @pointerleave=${leaveRoom}></polygon>`
                 : r.poly
                 ? svg`<polygon class="${cls}" style="${style}" points="${r.poly.map((p) => p.join(',')).join(' ')}"
                     data-hp=${canonical ? 'room' : nothing} data-id=${hpId} data-area=${hpArea} data-mode-room-id=${r.id || nothing} data-mode-room-area=${r.area || nothing}
                    @pointerenter=${floorHover ? enterRoom : nothing}
                    @pointermove=${floorHover ? tip : nothing}
                    @pointerleave=${leaveRoom}></polygon>`
                 : svg`<rect class="${cls}" style="${style}"
                     data-hp=${canonical ? 'room' : nothing} data-id=${hpId} data-area=${hpArea} data-mode-room-id=${r.id || nothing} data-mode-room-area=${r.area || nothing}
                     x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${Math.min(r.w!, r.h!) * 0.03}"
                    @pointerenter=${floorHover ? enterRoom : nothing}
                    @pointermove=${floorHover ? tip : nothing}
                    @pointerleave=${leaveRoom}></rect>`;
              const trimmed = edgeCuts.length && myPoly
                ? outlineWithout(myPoly, edgeCuts, this._gridPitch * 0.02)
                : null;
              const outline = trimmed
                ? svg`<path class="${canonical ? 'room-outline' : 'hp-mode-room-outline'} ${planRoom ? 'outlined' : ''}"
                    d="${trimmed.map((sg) => `M ${sg[0]} ${sg[1]} L ${sg[2]} ${sg[3]}`).join(' ')}"
                    style=${planRoom ? nothing : `stroke:${disp.color};stroke-opacity:${disp.showBorders ? disp.opacity : 0}`}></path>`
                : nothing;
              const hitPath = paint?.basePath ?? (visiblePaint && fillPoly
                ? [obstaclePath || pathD(fillPoly),...holes.map(pathD)].join(' ') : undefined);
              const hit = hitPath !== undefined ? svg`<path class=${canonical ? 'room-hit' : 'hp-mode-room-hit'} ?data-hp-room-hit=${canonical} data-id=${hpId} data-mode-room-id=${r.id || nothing} d=${hitPath} fill="transparent"
                fill-rule="evenodd" stroke="none" pointer-events=${canonical ? 'fill' : 'none'}
                @pointerenter=${floorHover ? enterRoom : nothing} @pointermove=${floorHover ? tip : nothing}
                @pointerleave=${leaveRoom}></path>` : nothing;
              return svg`${shape}${hit}${outline}`;
              }))}</g>`;
                };
    if (!iso && !this._modeProjectionSource)
      this._flatMarkerGeometryPending = { devices: this._renderDevices, view: { ...view }, draft: propertiesPreview?.device };
    const sceneInputs = [this._modeSceneRevision, this._editorSessions.version, this._space, this._cfgRev, this._layoutRev, this._cfgEpoch, contentFingerprint(disp), this._renderProjection, this._rotation];
    const activeGlow = this._mode === 'view' || this._mode === 'devices' || (modeVisual?.glowWeight ?? modeVisual?.viewWeight ?? 0) > 0;
    const glowInputs = activeGlow ? sceneInputs : this._modeGlowInputs;
    if (!iso && activeGlow) this._modeGlowInputs = sceneInputs;
    const editorAvailable = !!this._editorRuntime && this._canEdit && !this._kiosk;
    if (!editorAvailable) this._editorSceneRetained = this._planSceneRetained = false;
    else if (!iso && this._editing) {
      this._editorSceneRetained = true;
      if (this._markup) this._planSceneRetained = true;
    }
    // The writer's shared surfaces keep their DOM when the editor installs.
    // Editor-only content stays empty until the corresponding surface is used.
    const splitModeScene = this._canEdit && !this._kiosk;
    const editorInk = this._editorSceneRetained;
    const planInk = this._planSceneRetained;
    const planControls = this._modeTransitionBusy ? this._modePlanControls : null;
    const sceneSize = this._renderStageSize;
    const roofStageWidth = sceneSize?.[0] || 1000;
    const modeLayers: ModeSceneLayer[] = [
      { id: "paper", inputs: [...sceneInputs, ...[]], render: () => svg`${''/* THE PAPER IS THE ROOMS (docs/DECOR-EDITOR.md §3.3, owner
                   2026-08-04). Opaque shapes stop the scene background —
                   bg_color or the day-cycle environment — from bleeding through the
                   plan. They follow the ROOM CONTOURS and nothing else: one
                   shape per room in exactly the room's own geometry, so an
                   L-shaped house or a pair of detached buildings never grows a
                   white bounding rectangle, and an empty space has no paper at
                   all. A backdrop image no longer makes paper of its own — it
                   is drawn ON this sheet, one layer below the geometry, so a
                   picture with transparency and no rooms under it shows the
                   scene through, which is the deliberate consequence.
                   `space` comes from _renderCfg, so a live resize preview
                   controller preview moves the paper together with the rooms.
                   One <g> keeps the visible sheet and filtered silhouette free of room seams. */}
            ${wallHatch}${renderPaperShapes(paperShapes)}` },
      { id:'paper-ink', inputs:[editorInk, ...sceneInputs], render:()=>editorInk ? svg`
        ${renderPaperShapes(paperShapes, 'hp-paper-editor-ink')}<g data-hp-live-resize-paper></g>` : nothing },
      { id: "grid", inputs: [...sceneInputs, this._editing, this._modeTransitionBusy,
          ...(this._editing ? [this._snapPitch, this._imperial, this._renderPixelsPerUnit(view)] : [])],
        render: () => svg`${this._editing ? this._renderMarkupDefs(vb) : nothing}
            ${''/* the grid is a property of the plane, not of a box: it follows
                   the VIEW so it is there wherever you pan (docs/CANVAS.md §7) */}
            ${this._editing && !this._markup && this._gridLevels()
              ? svg`<rect data-hp-live-grid x="${liveGridBounds(floorView).x}" y="${liveGridBounds(floorView).y}" width="${liveGridBounds(floorView).w}" height="${liveGridBounds(floorView).h}" fill="url(#hp-grid-major)" pointer-events="none"></rect>`
              : nothing}` },
      { id: "backdrop", inputs: [...sceneInputs, backdropHref, calibration], render: () => svg`${space.bg && backdropHref
              ? svg`<image class="hp-backdrop" data-hp="backdrop" href="${backdropHref}" x="${backdropPaint!.x}" y="${backdropPaint!.y}" width="${backdropPaint!.w}" height="${backdropPaint!.h}"
                  opacity="${backdropDraft?.plan_opacity ?? space.bg.opacity ?? 1}"
                  @load=${() => this._onBackdropLoaded(space.bg!.href, backdropHref)}
                  transform=${backdropPaint!.transform ?? nothing}
                  @dblclick=${(e: Event) => this._openBackdropDialog(e)}
                  preserveAspectRatio="none" />`
              : nothing}` },
      { id: "rooms", inputs: [...sceneInputs, disp.showBorders ? 'normal' : this._modeTransitionBusy || this._mode === 'view' || this._mode === 'plan' ? 'view' : 'editor'], render: () => svg`${renderRooms(this._mode === 'plan' || this._modeTransitionBusy ? 'view' : this._mode, this._mode !== 'plan')}` },
      { id:'room-ink', inputs:[...sceneInputs, planInk, this._mergeSel, this._splitSel, this._editorRuntime?.properties.roomSelection], render:()=>planInk ? renderRooms('plan', this._markup) : nothing },
      { id: "decor", inputs: [modelRevision(this), ...sceneInputs, ...[this._mode === 'decor', disp.hideDecor, !!this._decorSel, this._decorList.some(item => this._mode === 'decor' && item.kind === 'image' && !this._decorAssets.has(item.asset_id)), this._decorSel, this._decorTool, this._renderPixelsPerUnit(view)]], render: () => svg`${this._renderRoomHoverFill(roomHover)}
            ${''/* Decor is one composition layer above every floor treatment
                   (room fill/hover and opening tunnels) and below
                   live lighting, physical plan geometry and devices. Keep
                   hide_decor visual-only: the decor editor must always paint
                   stored shapes so they remain editable. */}
            ${disp.hideDecor && this._mode !== 'decor' ? this._mode === 'devices' ? nothing : this._renderDecorLayer(this._shownDecor(true).map(item => item.id), view) : this._renderDecorLayer(undefined, view, 'all', false, propertiesPreview?.decor)}` },
      { id: "stairs", inputs: [...sceneInputs, ...[this._mode === 'plan', this._mode === 'view']], render: () => svg`${this._mode === 'plan' && this._editorRuntime
              ? this._editorRuntime.stairs.renderLayer(propertiesPreview?.stair) : this._stairsView.renderLayer(stairVolumes)}
            ${this._mode === 'plan' ? svg`<g data-hp-live-stairs></g>` : nothing}` },
      { id: "glow", inputs: [...(glowInputs ?? []), this._effSunRays() && activeGlow], render: () => svg`${guard([...(glowInputs ?? [])], () => glowInputs ? svg`${this._renderGlowLayer(space, disp, view)}
            ${this._ledRt(space)?.renderLedFieldFor(this as never, space, disp.glow) ?? nothing}` : nothing)}
            ${this._renderSunRays(space)}` },
      { id: "editor-guides", inputs: [...sceneInputs, ...[this._editing, this._markup, this._markup || this._modeTransitionBusy, this._tool, this._mergeSel, this._splitSel]], render: () => svg`${this._editorInk('guides', this._editing, () => svg`<g class="hp-editor-only-layer">${this._renderAlignGuides()}</g>`)}` },
      { id: "plan-base", inputs: [...sceneInputs, planInk, planControls, ...[this._editing, this._markup, this._markup || this._modeTransitionBusy, this._tool, this._mergeSel, this._splitSel]], render: () => svg`${this._planControlInk('markup', planInk, () => svg`<g class="hp-plan-only-layer">${this._renderMarkupLayer(vb)}</g>`)}
            ${''/* «Скрыть проёмы» (space.hide_openings) — same deal: the plan
                   editor keeps drawing doors, windows and gates so they stay
                   editable, and only the symbols are hidden elsewhere. What
                   an opening MEANS is untouched: light still spills through
                   it, the sun still comes in at its window, and the contact
                   sensor still opens it. */}
            ${''/* View: zero-thickness geometry still meets thick walls on their
                   centreline, but paints BELOW the physical wall body. The
                   hatch therefore masks the visually awkward half-dashes
                   inside thick jambs without changing the stored span. */}` },
      { id: "zero-view", inputs: [...sceneInputs, ...[this._editing, this._modeTransitionBusy]], render: () => svg`${!this._editing || this._modeTransitionBusy ? this._renderZeroWalls(disp) : nothing}` },
      { id: "walls", inputs: [...sceneInputs, ...[disp.showBorders || this._mode === 'plan' || this._mode === 'decor', this._renderPixelsPerUnit(view), this._opDrag?.preview]], render: () => svg`${this._renderWallBodies(disp)}` },
      { id: "room-hover", inputs: [...sceneInputs, ...[roomHover, this._markup, this._tool]], render: () => svg`${this._markup && this._tool === 'resize' ? this._renderResizeMeasurements() : nothing}
            ${this._renderRoomHoverOutline(roomHover)}
            ${''/* Editors: saved zero-thickness walls deliberately paint AFTER
                   thick wall bodies. Their
                   full centreline geometry remains visible for editing. */}` },
      { id: "zero-editor", inputs: [...sceneInputs, ...[this._editing, this._modeTransitionBusy]], render: () => svg`${this._editing || this._modeTransitionBusy ? this._renderZeroWalls(disp) : nothing}` },
      { id: "plan-ink", inputs: [...sceneInputs, planInk, planControls, ...[this._editing, this._markup, this._markup || this._modeTransitionBusy, this._tool, this._mergeSel, this._splitSel]], render: () => svg`${this._planControlInk('hidden-walls', planInk, () => svg`<g class="hp-plan-only-layer">${this._renderHiddenWallDiagnosticOverlay(true)}</g>`)}
            ${this._editorInk('opening-preview', this._markup, () => svg`<g class="hp-plan-only-layer">${this._renderOpeningPlacementPreview()}</g>`)}
            ${opMeasure?.guide ? this._renderOpeningCenterTick(opMeasure.guide) : nothing}
            ${''/* Static architectural axes and endpoints are a Plan-editor
                   invariant. Tool-specific hover/snap state is resolved inside
                   the overlay and remains exclusive to Walls. */}
            ${''/* Active chain ink paints above the wall bodies: persisted
                   draft segments already own opaque masonry, which would
                   otherwise cover the chain axis and nodes (#307). It stays
                   below the snap overlay so snap highlights keep priority. */}
            ${this._editorInk('chain', this._markup, () => svg`<g class="hp-plan-only-layer">${this._renderActiveChainInk()}</g>`)}
            ${this._planControlInk('nodes', planInk, () => svg`<g class="hp-plan-only-layer hp-plan-snap-layer">${this._renderPlanSnapOverlay(true)}</g>`)}` },
      { id: "openings", inputs: [...sceneInputs, this._selectedPlanOpeningId, disp.hideOpenings && this._markup,
          disp.hideOpenings, this._markup && this._openingsR.some(opening => !!opening.orphanReason)], render: () => svg`${disp.hideOpenings && !this._markup
              ? nothing
              : isoLayers && !isoLayers.floorSymbols
                ? nothing
                : this._renderOpenings(disp)}` },
      { id: "led", inputs: [...sceneInputs, this._mode, this._tool, this._ledEditor, this._ledEditor?.sel, this._ledEditor?.nodeIndex, ...lamps?.key(lampInput) ?? []], render: () => svg`${lamps?.layer(lampInput) ?? nothing}${this._ledRt(space)?.renderLedLayerFor(this as never, space, disp.glow, view) ?? nothing}
            ${this._mode === 'devices' && (this._ledEditor || space.led_strips?.some((s) => s.active !== false))
              ? this._ledEd(space.id)?.layer(space) : nothing}` },
      { id: "editor-top", inputs: [calibration, this._roofWindows.version, ...sceneInputs, ...[this._mode, this._tool, view.x, view.y, view.w, view.h, roofStageWidth]], render: () => svg`${this._roofWindows.render(view, roofStageWidth, disp.hideOpenings, disp.color)}
            ${this._renderWallThickUi()}
            ${this._markup && this._tool === 'resize' ? this._renderResizeLayer(view) : nothing}
            ${''/* editor chrome, not plan content: the backdrop frame sits on
                   top of everything the plan draws so its handles stay
                   grabbable (docs/DECOR-EDITOR.md §3.2). It exists only in the
                   backdrop editor, where rooms and devices are pointer-inert. */}
            ${this._editorRuntime?.backdropGesture.renderFrame(view, previewBox)}
            ${this._renderTextFrame(view, propertiesPreview?.decor)}
            ${calibration ? nothing : this._editorRuntime?.properties.selection(propertiesPreview)}
            ${this._mode === 'plan' && this._editorRuntime ? this._editorRuntime.stairs.renderFrame(view, propertiesPreview?.stair) : nothing}
            <g data-hp-live-editor></g>` }
    ];
    const sourceRadarFrames = [...this._radarLive.frames.values()].filter((frame) => {
      const marker = this._markers.find((item) => item.id === frame.marker_id);
      return !!marker && radarMarkerLiveInSpace(marker, this._space);
    });
    const radarFrames = this._mode === 'view' && this._norm
      ? projectRadarViewFrames(this._serverCfg, this._space, sourceRadarFrames)
      : sourceRadarFrames;
    const perspectiveSize = sceneSize ?? [view.w, view.h] as const;
    if (this._plan3dPresentation && floorCamera)
      this._spatial.vacuumFrame = { view, camera: floorCamera, diameter: contactBaseDiameter * .8 };
    if (this._plan3dPresentation) {
      this._flatExportScene = (flatView, rotation) => {
        const keep = (id: string, render: ModeSceneLayer['render']): ModeSceneLayer => ({ id, inputs: [], render });
        const layers: ModeSceneLayer[] = [
          ...modeLayers.filter(layer => layer.id === 'paper'),
          keep('backdrop', () => space.bg && backdropHref && backdropPaint
            ? svg`<image class="hp-backdrop" data-hp="backdrop" href=${backdropHref}
                x=${backdropPaint.x} y=${backdropPaint.y} width=${backdropPaint.w} height=${backdropPaint.h}
                opacity=${space.bg.opacity ?? 1} transform=${backdropPaint.transform ?? nothing} preserveAspectRatio="none"></image>`
            : nothing),
          keep('rooms', () => renderRooms('view', true, roomFills, true)),
          keep('decor', () => disp.hideDecor ? nothing : this._renderDecorLayer(undefined, flatView)),
          keep('stairs', () => this._stairsView.renderLayer()),
          ...modeLayers.filter(layer => layer.id === 'zero-view'),
          keep('walls', () => this._renderWallBodies(disp, true)),
          keep('openings', () => disp.hideOpenings ? nothing : this._renderOpenings(disp, undefined, false)),
          keep('led', () => this._ledRt(space)?.renderLedLayerFor(this as never, space, disp.glow, flatView, 'all', true)),
        ];
        const icon = iconCqw(iconPct, space, flatView.w, this._effectiveKioskScale.icon).toFixed(3);
        const baseIcon = iconCqw(deviceBasePct, space, flatView.w, this._effectiveKioskScale.icon).toFixed(3);
        return html`${this._renderStageEnvironment(dayCycle, 1)}<div class="zoomwrap">
          ${renderModeSceneLayers(layers, flatView, rotation ? turnMatrix(rotation) : undefined,
            this._gridPitch, 'view', undefined, false, rotation)}
          <div class="devlayer" style="--icon-size:${icon}cqw;--device-base-size:${baseIcon}cqw;--rl-icon-size:${icon}cqw;--rl-font:${this._effectiveKioskScale.font}">
            ${renderRadarLive(radarFrames, flatView, point => turnPoint(point, rotation))}
            ${devs.map(device => this._renderDevice(device, flatView, contactBaseDiameter, showLqi, undefined, rotation))}
            ${ledDevs.map(device => this._ledBadge(device, flatView, undefined, rotation))}
            ${this._renderVacuums(this._renderVacuumDevices, flatView, space.id, perspectiveSize, rotation)}
            ${this._renderOpeningLocks(flatView, undefined, undefined, rotation)}
            ${disp.showNames ? space.rooms.map(room => this._renderRoomLabel(room, space, flatView, disp, undefined, undefined, rotation)) : nothing}
          </div></div>`;
      };
    }
    // During the outgoing fade, the retained 2.5D scene keeps View styling
    // until the projection swap. The header already represents the edit mode.
    const stageMode = iso ? 'view' : this._mode;
    if (!spatial && this._mode === 'view' && projection === this._desiredProjection && !isoFirstFramePending && !this._modeTransitionBusy) {
      const transform = this._floorTransform;
      const floorLayer = (content: unknown) => svg`<g class=${iso ? 'iso-floor-scene' : nothing} transform=${transform}>${content}</g>`;
      this._startupSource = previewView => {
        const fragments: TemplateResult[] = [floorLayer(svg`${wallHatch}${renderPaperShapes(paperShapes)}`)];
        if (space.bg) {
          if (!backdropHref || !backdropPaint) throw Error('asset-unavailable');
          fragments.push(floorLayer(svg`<image class="hp-backdrop" href=${backdropHref}
            x=${backdropPaint.x} y=${backdropPaint.y} width=${backdropPaint.w} height=${backdropPaint.h}
            opacity=${space.bg.opacity ?? 1} transform=${backdropPaint.transform ?? nothing} preserveAspectRatio="none"></image>`));
        }
        fragments.push(floorLayer(renderRooms('view', true, this._resolvedRoomFills(space, disp, true))));
        if (!disp.hideDecor) {
          if (this._decorList.some(item => item.kind === 'image' && !this._display(this._decorAssets.get(item.asset_id)?.url)))
            throw Error('asset-unavailable');
          fragments.push(floorLayer(this._renderDecorLayer(undefined, previewView, 'all', true)));
        }
        fragments.push(floorLayer(this._stairsView.renderLayer()),
          floorLayer(svg`${this._renderZeroWalls(disp)}${this._renderWallBodies(disp, true)}`));
        if (!disp.hideOpenings) fragments.push(floorLayer(this._renderOpenings(disp, undefined, false, true)));
        return fragments;
      };
    }
    const stageClass = `stage ${iso ? `projection-iso ${deviceThemeClass(this._renderPlanHass)}` : ''} ${stageMode === 'plan' ? 'markup tool-' + this._tool + (this._tool === 'split' && !this._splitSel ? ' pickstage' : '') + (this._tool === 'wallthick' && this._wallThickHover ? ' wallhot' : '') : ''} ${stageMode === 'decor' ? 'dtool-' + this._decorTool : ''} ${space.bg ? '' : 'noplan'} mode-${stageMode}${this._editorRuntime?.backdropGesture.movable ? ' bdgrab' : ''}${this._editorRuntime?.backdropGesture.active ? ' bdgrabbing' : ''}${dayCycle ? ` daycycle phase-${dayCycle.phase}${this._safeDayCycleOutline ? ' hp-safe-daycycle-outline' : ''}` : ''}${this._booting ? ' hpboot' : ''}${isoFirstFramePending ? ' hpiso-pending' : ''}${this._bootSoft ? ' hpsettle' : ''}` + (this._modeTransition.active ? ' mode-transition' : '');
    this._modePresenter.preparedStageClass = stageClass;
    const ledTargets = (markerIds?: ReadonlySet<string>) => svg`<g transform=${this._floorTransform} opacity="0">
      ${this._ledRt(space)?.renderLedLayerFor(this as never, space, disp.glow, view, 'body', false, markerIds) ?? nothing}</g>`;
    const ledPlanes = new Map<number, Set<string>>();
    for (const ribbon of this._plan3dPresentation?.world.ribbons ?? []) {
      if (!ribbon.owner) continue;
      const height = ribbon.height ?? this._plan3dPresentation!.sectionHeight;
      const owners = ledPlanes.get(height) ?? new Set<string>();
      owners.add(ribbon.owner);
      ledPlanes.set(height, owners);
    }
    const floorTargets = () => svg`<g class="iso-floor-scene" transform=${this._floorTransform} opacity="0">
      ${space.bg && backdropHref && backdropPaint ? svg`<image data-hp="backdrop" href=${backdropHref}
        x=${backdropPaint.x} y=${backdropPaint.y} width=${backdropPaint.w} height=${backdropPaint.h}
        transform=${backdropPaint.transform ?? nothing}
        @load=${() => this._onBackdropLoaded(space.bg!.href, backdropHref)}></image>` : nothing}
      ${sessionScene ? nothing : renderRooms('view')}
      ${sessionScene ? nothing : this._stairsView.renderLayer(stairVolumes)}</g>`;
    const stage = html`

        <div class=${this._modeProjectionSource && this._modePresenter.sourceStageClass
          ? this._modePresenter.sourceStageClass + ' mode-transition'
          : this._modeTransitionPreparing && this._modePresenter.preparingStageClass ? this._modePresenter.preparingStageClass : stageClass}
          data-hp-plan-rotation=${this._rotation}
          data-hp-iso-floor-markers=${markerCamera ? 'true' : nothing}
          data-hp-iso-stage=${iso ? '4' : nothing} data-hp-iso-structural-builds=${iso ? this._isoStructuralBuildCount : nothing}
          data-hp-iso-readiness=${this._isoFirstFrame.readiness(this._desiredProjection, projection, !!this._isoSceneRuntime) ?? nothing}
          tabindex=${sessionScene ? '-1' : nothing}
          ?inert=${live(this._rotationMotion.blocksInput || this._modeTransition.active || this._startupPending
            || this._modePresenter.blocksProjectionInput
            || this._floorSwitch?.phase === 'waiting' || this._spatial.recovering
            || iso && cached3d && (!this._loadOk || !environment.connected))}
          ?data-hp-3d-recovery-waiting=${live(this._spatial.recovering)}
          ?data-hp-3d-recovery-entering=${this._spatial.entering}
          ?data-hp-startup-pending=${this._startupPending}
          ?data-hp-floor-switch-waiting=${this._floorSwitch?.phase === 'waiting'}
          ?data-hp-floor-switch-retained=${this._floorSwitch?.retained3d && this._floorSwitch?.phase === 'waiting'}
          ?data-hp-floor-switch-entering=${this._floorSwitch?.phase === 'entering'}
          ?data-hp-startup-finish=${this._bootFading}
          style=${styleMap({
            height: modeVisual && !this._modeTransitionPreparing ? `${modeVisual.stageHeight}px` : this._floorStageHeight(),
            width: modeVisual && !this._modeTransitionPreparing ? `${modeVisual.stageWidth}px` : undefined,
            background: transitionStageBg || undefined,
            '--hp-cell-visual-scale': String(viewBasis.backdropRasterToScene),
            '--hp-vector-coordinate-ratio': String(viewBasis.canonicalToScene),
            '--hp-iso-marker-plane': markerCamera ? isoFloorLinearCss(markerCamera) : undefined,
            '--hp-iso-marker-hit-plane': markerCamera ? isoFloorLinearCss(markerCamera, true) : undefined,
            '--hp-iso-room-plane': roomLabelCamera ? isoFloorLinearCss(roomLabelCamera) : undefined,
            '--hp-iso-content-turn': roomLabelCamera && markerCamera
              ? `${((roomLabelCamera.rotDeg - markerCamera.rotDeg) % 360 + 360) % 360}deg` : undefined,
            '--hp-iso-room-hit-plane': roomLabelCamera ? isoFloorLinearCss(roomLabelCamera, true) : undefined,
            '--hp-iso-room-edge-x': roomLabelDepth?.['--hp-iso-edge-unit-x'],
            '--hp-iso-room-edge-y': roomLabelDepth?.['--hp-iso-edge-unit-y'],
            ...(markerCamera ? isoTileDepthStyles(markerCamera) : {}),
            '--wall-fill': disp.wallFill.c, '--wall-fill-op': String(disp.wallFill.a),
            '--iso-wall-side-op': iso ? String(disp.wallFill.a) : undefined,
            '--hp-slide-opacity': iso && disp.transparentWalls3d && (disp.opacity < 1 || disp.wallFill.a < 1) ? '1' : undefined,
          })}
          @click=${(e: MouseEvent) => this._markupClick(e)}
          @hp-3d-route-frame=${(event: CustomEvent) => {
            if (event.detail !== 'settled' || this._cameraGestureActive || !this._pointerModality.hoverEnabled) return;
            this._gestureHover ??= this._nativeHoverPointer;
            if (this._gestureHover) this._resumeCameraHover();
          }}
          @wheel=${(e: WheelEvent) => this._onWheel(e)}
          @contextmenu=${this._plan3dPresentation ? (e: MouseEvent) => { if (e.button === 2) e.preventDefault(); } : nothing}
          @touchstart=${this._mode === 'decor' && this._editorRuntime?.properties.fields.draft
            ? (e: TouchEvent) => {
              // Only the captured object owns this touch. A native fling after a fast drag
              // would otherwise consume the next tap on Save or Cancel in Chromium.
              if (this._decorMove?.draft && e.touches.length === 1 && e.cancelable) e.preventDefault();
            } : nothing}
          @pointerdown=${(e: PointerEvent) => { this._notePointer(e); this._stagePointerDown(e); }}
          @pointermove=${(e: PointerEvent) => {
            if (!this._editorSessions.hover(e)) this._editorRuntime?.interaction.hover(e);
            this._stagePointerMove(e);
          }}
          @pointerleave=${(e: PointerEvent) => { this._editorSessions.hover(); this._editorRuntime?.interaction.leave(); this._editorRuntime?.properties.clearPlanHover(); this._stagePointerLeave(e); }}
          @pointerup=${(e: PointerEvent) => this._stagePointerUp(e)}
          @lostpointercapture=${(e: PointerEvent) => {
            if (this._pointers.has(e.pointerId) && (this._drawingPanPointer === e.pointerId
                || this._editorRuntime?.properties.fields.draft)) this._stagePointerCancel(e);
            if (this._decorDraft?.pid === e.pointerId) this._stagePointerCancel(e);
            if (this._decorMove?.draft && this._decorMove.pid === e.pointerId) this._stagePointerCancel(e);
            if (this._editorRuntime?.backdropGesture.owns(e.pointerId)) this._stagePointerCancel(e);
            if (this._editorRuntime?.decorLine.owns(e.pointerId)) this._stagePointerCancel(e);
            if (this._furnTouchPending?.mouse && this._furnTouchPending.pid === e.pointerId) this._stagePointerCancel(e);
          }}
          @pointercancel=${(e: PointerEvent) => this._stagePointerCancel(e)}>
          ${this._renderStageEnvironment(dayCycle, dayCycleWeight, !this._startupPending && !this._floorPassive)}
          ${this._floorSwitch ? nothing
            : this._spatial.recovering ? this._spatial.statusVisible ? this._startupStatus() : nothing
            : this._renderStartupFloor(this._startupPending)}
          ${iso && this._spatial.refining && !this._floorSwitch && !this._spatial.recovering && !this._startupPending && !this._bootFading
            ? this._startupStatus() : nothing}
          ${this._spatial.failure?.space === this._space && this._desiredProjection === 'iso' && !iso && !this._startupPending
            ? html`<div class="plan-3d-fallback hpf-loading-pill" role="status"
                data-hp-3d-failure=${this._spatial.failure.phase ?? nothing}>
                <span>${this._t('plan.3d_fallback')}
                  ${this._spatial.failure.phase ? this._t(`plan.3d_reason_${this._spatial.failure.phase}`) : nothing}</span>
                <button type="button" class="btn" @click=${this._spatial.retry}>${this._t(
                  this._spatial.failure.load === 'reload' ? 'view.runtime_reload'
                    : this._spatial.failure.phase ? 'plan.3d_retry' : 'continuity.retry')}</button>
              </div>` : nothing}
          ${this._editorRuntime ? this._renderEditorSecondary() : nothing}
          ${this._ledEditor?.chrome() ?? nothing}
          ${deviceEditorAllowed(this._canEdit, this._kiosk) && this._mode !== 'plan' ? this._lightModels?.chrome() ?? nothing : nothing}
          <div class="zoomwrap ${this._slide ? 'slide-' + this._slide : ''}"
            ?inert=${this._continuity.overlayBlocksInteraction}
            @click=${{ capture: true, handleEvent: (event: MouseEvent) => this._clickNativePlanMarker(event) }}
            @animationend=${(event: AnimationEvent) => {
              if (event.target !== event.currentTarget) return;
              if (event.animationName === 'hp-startup-live-in') this._finishStartupFade();
              if (event.animationName === 'hp-floor-switch-in' && this._spatial.entering) {
                this._spatial.finishEntrance();
                this.requestUpdate();
              }
              if (event.animationName === 'hp-floor-switch-in' && this._floorSwitch?.phase === 'entering') {
                this._cancelFloorSwitch();
                this.requestUpdate();
              }
            }}
            style="${transitionBrightness !== 1 ? `filter:brightness(${transitionBrightness.toFixed(3)})` : ''}${this._modeProjectionCrossing ? `;opacity:${this._modePresenter.projectionOpacity}` : ''}${modeVisual && !this._modeTransitionPreparing ? `;width:${this._modeSceneSize?.[0] ?? modeVisual.stageWidth}px;height:${this._modeSceneSize?.[1] ?? modeVisual.stageHeight}px` : ''}">
          ${this._modeProjectionSource && this._modeProjectionScene ? this._modeProjectionScene : this._modeProjectionScene = html`
          ${iso ? html`<div class="iso-scene-surface" data-hp-live-scene="camera">
          ${floorCamera?.perspective ? renderIsoPerspectiveFloor(floorCamera, floorTargets(), view, perspectiveSize) : nothing}
          <svg class="plan-svg" data-hp="stage" data-grid-step=${this._gridPitch} data-hp-layer="plan"
            data-projection="iso" data-yaw=${isoScene?.camera.rotDeg ?? this._rotation}
            data-rotation=${this._rotation} data-floor-scale-y=${isoScene?.camera.floorScaleY ?? 1} data-hp-live-viewbox="camera"
            viewBox="${view.x} ${view.y} ${view.w} ${view.h}"
            preserveAspectRatio=${floorCamera?.perspective ? 'none' : 'xMidYMid meet'}
            style=${floorCamera?.perspective ? 'pointer-events:none' : nothing}>
            ${floorCamera?.perspective ? nothing : floorTargets()}
            ${stairVolumes?.size && floorCamera ? svg`<g transform=${isoFloorMatrixCss(floorCamera)}>
              ${this._stairsView.renderLayer(stairVolumes, 'volume')}</g>` : nothing}
            ${floorCamera?.perspective ? nothing : ledTargets()}
          </svg>
          ${floorCamera?.perspective ? Array.from(ledPlanes, ([height, owners]) =>
            renderIsoPerspectiveFloor(floorCamera, ledTargets(owners), view, perspectiveSize, height, 'led')) : nothing}</div>` : renderModeSceneLayers(modeLayers, view, this._rotation ? turnMatrix(this._rotation) : undefined, this._gridPitch, this._mode, id => { this._modeSceneBuilds[id] = (this._modeSceneBuilds[id] || 0) + 1; }, splitModeScene, this._rotation)}
          ${this._plan3dPresentation ? html`<canvas data-hp-plan-3d aria-hidden="true"></canvas>` : nothing}
          ${''/* docs/CANVAS.md §6: an icon is a percentage of the PLAN and
                 scales with it when you zoom — the behaviour the card always
                 had, restored by the owner. `iconCqw` is `iconPct * iconUnit
                 / view.w`: the old expression with the stored `vb.w` replaced
                 by the plan's own base unit, which is the same NORM_W for an
                 ordinary plan (pixel-identical) but grows with a plan drawn
                 past the old square, where a fixed 1000 would have shrunk
                 every marker to a dot. Same expression as the static
                 space-card, so the two renderers agree. The compatibility
                 base is resolved before `iconCqw`; only the per-device and
                 kiosk multipliers still feed --dev-size. */}
          <div data-hp-live-marker-clip><div data-hp-live-marker-surface><div class="devlayer" data-hp-live-layer="camera" style="--icon-size:${iconCqw(iconPct, space, view.w, this._mode === 'view' ? this._effectiveKioskScale.icon : 1).toFixed(3)}cqw;--device-base-size:${iconCqw(deviceBasePct, space, view.w, this._mode === 'view' ? this._effectiveKioskScale.icon : 1).toFixed(3)}cqw;--rl-icon-size:${iconCqw(iconPct, space, view.w, this._mode === 'view' ? this._effectiveKioskScale.icon : 1).toFixed(3)}cqw;--rl-font:${this._mode === 'view' ? this._effectiveKioskScale.font : 1}">
            ${renderRadarLive(
              radarFrames,
              view,
              (point) => floorCamera ? projectPlanPoint(point, 0, floorCamera) : turnPoint(point, this._rotation),
            )}
            ${keyed(space.id, repeat(isoOverlays ? [...devs].sort((a,b) =>
              (isoOverlays.devices.get(a.id)?.floorScene[1] ?? 0) - (isoOverlays.devices.get(b.id)?.floorScene[1] ?? 0)
                || a.id.localeCompare(b.id)) : devs, (d) => d.id, (d) => this._renderDevice(
              d, view, contactBaseDiameter, showLqi, isoOverlays?.devices.get(d.id), undefined,
              propertiesPreview?.device?.id === d.id ? propertiesPreview.device : undefined,
            )))}
            ${ledDevs.map((d) => this._ledBadge(d, view, isoOverlays?.devices.get(d.id)))}
            ${iso && this._mode === 'view' ? allDevs.filter(d => fixtures.get(d.id)?.shown).map(d => html`${
              lamps!.target(d, fixtures.get(d.id)!, this._deviceLabel(d, this._devicePresentation(d, showLqi)), deviceThemeClass(this._renderPlanHass))}${
              lampAlerts[d.id] ? lamps!.state(d, fixtures.get(d.id)!, lampAlerts[d.id], deviceThemeClass(this._renderPlanHass)) : nothing}`) : nothing}
            ${this._renderVacuums(this._renderVacuumDevices, view, space.id, perspectiveSize)}
            ${this._renderVacFit(view)}
            ${this._renderOpeningLocks(view, isoOverlays?.locks)}
            ${raiseRoomLabels
              ? html`<div class="iso-room-label-plane">${space.rooms.map(r =>
                  this._renderRoomLabel(r, space, view, disp, isoOverlays?.rooms.get(r)))}</div>`
              : disp.showNames || this._markup
                ? space.rooms.map(r => this._renderRoomLabel(r, space, view, disp, isoOverlays?.rooms.get(r)))
                : nothing}
            ${planInk && this._tool !== 'skylight' ? this._editorRuntime?._renderRoomGears(space, view) : nothing}
            ${this._renderHaZigbeeTopology(space.id, view)}
          </div></div></div>
          ${this._roofWindows.renderView(view, disp.hideOpenings, disp.color)}
          <div data-hp-live-editor-html></div>
          `}
          </div>
          ${renderVacuumHistoryBanner(this._vacHistory, this._t.bind(this))}
          ${this._renderDeviceResizeNotice()}
          ${dialogPresence(this._wallDialog ? this._renderWallThickDialog() : nothing)}
          <div class="zoombadge hpf-floating-badge hpf-floating-badge-scale" data-hp-live-zoom ?hidden=${this._zoomBadge.hidden}><span data-hp-live-zoom-value .textContent=${`${this._zoomBadge.percent}%`}></span></div>
          ${this._renderFarHint()}
          ${this._renderHomeArrow(this._baseVb(projection, isoScene))}
          ${this._plan3dPresentation ? html`<button hidden data-hp-3d-home class="homearrow hpf-icon-action hpf-icon-navigation"
            aria-label=${this._t('canvas.home_tip')} data-hp-tooltip=${this._t('canvas.home_tip')}
            @click=${(event: Event) => { event.stopPropagation(); this._fitAll('home'); }}>
            <ha-icon icon="mdi:arrow-right-thick"></ha-icon>
          </button>` : nothing}
          ${this._renderEditorRuntimeLoading()}
          ${this._renderRecoveryOverlay()}
          ${this._renderEmptyViewSpace()}
          ${this.planHost.capabilities.summary ? this._summary?.renderMeasure() : nothing}
          ${this.planHost.capabilities.summary ? this._summary?.renderPanel() : nothing}
          ${this._renderKioskNavigation()}
        </div>`;
    return this._renderPreparedFloorFrame(stage, diagnostics, this._renderModelViewWarning(models, space.id, !iso));
  }

  private _renderPreparedFloorFrame(stage: TemplateResult | typeof noChange,
    diagnostics = this._renderLife.diagnostics(
      this._planHass, this._markers, (binding) => this._bindingStatus(binding), this._haRegistry,
    ), modelWarning: ReturnType<HouseplanCard['_renderModelViewWarning']> = nothing): TemplateResult {
    const pending = !!this._floorPreparation?.pending || this._floorPassive || this._startupPending
      || this._floorSwitch?.phase === 'waiting' || this._floorSwitch?.phase === 'leaving';
    const failed = !!this._floorPreparation?.failed;
    const deviceSnapshot = this._renderDeviceSnapshot;
    const props = this._editorRuntime?.properties;
    const session = this._editorSessions.session;
    const panel = session ? session.panel(!this._editorSessions.wide)
      : this._roofWindows.panelVisible && (props?.wide || this._roofWindows.compactOpen)
      ? this._roofWindows.panel(!props?.wide) : props?.render();
    const properties = this._editorSecondary?.renderProperties(panel, this._editing && !props?.wide);
    const recoveryReason = (this._continuity.overlayVisible || this._continuity.state === 'recovery-error')
      ? this._continuity.recoveryReason : null;
    return html`
      ${this._mode !== 'view' && this._revalidatingCoordinates ? this._coordinateLock.renderPauseNotice() : nothing}
      <ha-card
        ?data-hp-properties-wide=${this._editorSessions.session ? this._editorSessions.wide : this._editorRuntime?.properties.wide}
        ?data-hp-session-compact=${!!session && !this._editorSessions.wide}
        ?data-hp-compact-properties=${properties?.compact === true}
        ?inert=${this._mode !== 'view' && this._revalidatingCoordinates}
        data-hp-state=${failed ? 'error' : this._booting || pending ? 'booting' : 'ready'}
        data-hp-floor-cache=${failed ? 'error' : pending ? 'pending' : nothing} data-hp-mode=${this._mode}
        data-continuity-state=${this._continuity.state}
        data-continuity-token=${this._continuity.token}
        data-frame-fingerprint=${this._continuity.frameFingerprint || nothing}
        data-device-snapshot-sequence=${pending || failed ? nothing : deviceSnapshot?.sourceSequence ?? nothing}
        data-recovery-reason=${recoveryReason || nothing}
        data-ha-registry-access=${diagnostics.registry.access}
        data-ha-disabled-bindings=${diagnostics.bindings.ha_disabled}
        data-ha-unverified-bindings=${diagnostics.bindings.unverified}
        @pointerover=${(event: PointerEvent) => this._notePointer(event)}
        @pointerdown=${this._editorContextInput}
        @pointermove=${this._touchGestureGuard}
        @pointerup=${this._touchGestureGuard}
        @pointercancel=${this._touchGestureGuard}
        @lostpointercapture=${this._touchGestureGuard}
        @keydown=${this._touchGestureGuard}
        @contextmenu=${this._editorContextInput}
        @click=${this._touchGestureGuard}>
        ${this._renderPlanHeader()}
        ${this._coordinateLock.renderUpdateNotice()}
        ${pending || failed ? nothing : modelWarning}
        ${stage}

        ${this._headerActionsMenu?.render() ?? nothing}
        ${properties ? properties.content : panel}
        ${dialogPresence(session?.dialog?.())}
        ${dialogPresence(this._editorRuntime?.deviceCopy.render())}
        ${this._editorRuntime?.decorOrder.render()}
        ${this._editorRuntime?.roomMenu.render()}
        ${this._editorRuntime?.openingMenu.render()}
        ${this._editorRuntime?.interaction.render()}
        ${this._editorRuntime?.nodeMove?.renderMenu()}
        ${dialogPresence(this._roomDialog ? this._editorRuntime ? this._renderRoomDialog() : nothing : nothing, animateDialogExit(this, 'room'))}
        ${dialogPresence(this._mergeDialog ? this._editorRuntime ? this._renderMergeDialog() : nothing : nothing)}
        ${dialogPresence(this._openingDialog ? this._editorRuntime ? this._renderOpeningDialog() : nothing : nothing)}
        ${dialogPresence(this._physicalDialog ? this._editorRuntime ? this._renderPhysicalDialog() : nothing : nothing)}
        ${dialogPresence(this._partitionDeleteDialog ? this._editorRuntime ? this._renderPartitionDeleteDialog() : nothing : nothing)}
        ${dialogPresence(this._roomDeleteDialog ? this._editorRuntime ? this._renderRoomDeleteDialog() : nothing : nothing)}
        ${dialogPresence(this._openingInfo ? this._renderOpeningInfoCard() : nothing)}
        ${dialogPresence(this._decorTextDialog ? this._editorRuntime ? this._renderDecorTextDialog() : nothing : nothing)}
        ${dialogPresence(this._decorShapeDialog ? this._editorRuntime ? this._renderDecorShapeDialog() : nothing : nothing)}
        ${dialogPresence(this._backdropDialog ? this._editorRuntime ? this._renderBackdropDialog() : nothing : nothing)}
        ${dialogPresence(this._decorEraseConfirm ? this._editorRuntime ? this._renderDecorEraseConfirm() : nothing : nothing)}
        ${dialogPresence(this._editorRuntime?.stairs.dialogOpen ? this._editorRuntime.stairs.renderDialog() : nothing)}
        ${dialogPresence(this._spaceDialog && !this._agentFloor.dialog
          ? (this._onboardingRuntime || this._editorRuntime) ? this._renderSpaceDialog() : nothing
          : nothing, animateDialogExit(this, 'space'))}
        ${dialogPresence(this._deviceInbox ? this._editorRuntime ? this._renderDeviceInbox() : nothing : nothing)}
        ${dialogPresence(this._warmMarker.render((key) => this._t(key)))}
        ${dialogPresence(this._renderObjectSearch())}
        ${dialogPresence(this._markerDialog && (this._mode !== 'view' || deviceEditorAllowed(this._canEdit, this._kiosk))
          ? this._editorRuntime ? this._renderMarkerDialog() : nothing : nothing,
          this._mode !== 'view' || deviceEditorAllowed(this._canEdit, this._kiosk))}
        ${dialogPresence(this._backdropGuard
          ? (this._editorRuntime
            ? this._editorRuntime._renderBackdropGuard()
            : this._onboardingRuntime?._renderBackdropGuard() ?? nothing)
          : nothing)}
        ${dialogPresence(this._vacCalConfirm ? this._editorRuntime ? html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this._presentation} data-kind="vacuum"
          .title=${this._t('vac.residual_title')} icon="mdi:map-marker-alert-outline"
          dismiss-on-scrim aria-busy=${String(!!this._vacCalConfirm.busy)}
          @hp-close=${() => { if (!this._vacCalConfirm?.busy) this._vacCalConfirm = null; }}>
            <div class="body">
              <p>${this._t('vac.residual_message', { error: this._vacCalConfirm.error })}</p>
            </div>
            <div class="row" slot="footer">
              <button class="btn ghost" data-hp="dialog-cancel" ?disabled=${this._vacCalConfirm.busy}
                @click=${() => (this._vacCalConfirm = null)}>${this._t('btn.cancel')}</button>
              <span class="spacer"></span>
              <button class="btn ghost" data-hp="dialog-confirm" ?disabled=${this._vacCalConfirm.busy}
                @click=${() => this._vacApplyCalibrationProposal(true)}>${this._t('vac.fit')}</button>
              <button class="btn on" data-hp="dialog-confirm" ?disabled=${this._vacCalConfirm.busy}
                @click=${() => this._vacApplyCalibrationProposal(false)}>
                <ha-icon icon="mdi:check"></ha-icon>${this._t('vac.apply_proposal')}
              </button>
            </div>
        </hp-dialog>` : nothing : nothing)}
        ${dialogPresence(this._infoCard ? this._renderInfoCard() : nothing)}
        ${dialogPresence(this._rulesDialog ? this._editorRuntime ? this._renderRulesDialog() : nothing : nothing)}
        ${dialogPresence(this._settingsDialog ? this._editorRuntime ? this._renderSettingsDialog() : nothing : nothing, animateDialogExit(this, 'settings'))}
        ${dialogPresence(this._supportDialog && this._canEdit && this._editorRuntime ? this._renderSupportDialog()
          : this._catalogAboutOpen && !this._editing && !this._kiosk && this.planHost.environment.permissions.read
          ? html`<hp-dialog id="support-dialog" class="ui-dialog" data-kind="support" compact settings-layout
              .hass=${this._presentation} .title=${this._t('support.title')} icon="mdi:help-circle-outline" dismiss-on-scrim
              @hp-close=${() => { this._catalogAboutOpen = false; }}>
            <div class="body">
              <div>${this._t('gs.about_version', { v: displayVersion(CARD_VERSION) })}</div>
              ${this._releaseNoticeAvailable ? html`<button type="button" class="btn ghost" data-hp="action" data-action="release-notice-open" @click=${this._openReleaseNotice}>
                ${this._t('release_notice.title')}</button>` : nothing}
              ${renderFurnitureCatalogAbout(this._furnitureCatalog, (key, vars) => this._t(key, vars),
                this.planHost.environment.permissions.admin)}
            </div>
          </hp-dialog>` : nothing)}
        ${dialogPresence(this._pdfDialog ? this._renderPdfDialog() : nothing)}
        ${dialogPresence(this._alignDialog && this._editorRuntime ? this._editorRuntime.optimizePlans.render() : nothing)}
        ${dialogPresence(this._backupExportDialog ? this._editorRuntime ? this._renderBackupExportDialog() : nothing : nothing)}
        ${dialogPresence(renderAgentFloorDialog(this._agentFloor, this._presentation, this._agentFloorT))}
        ${dialogPresence(renderAgentEditReview(this._agentFloor, this._presentation, this._agentFloorT))}
        ${dialogPresence(this._backupImportDialog ? this._editorRuntime ? this._renderBackupImportDialog() : nothing : nothing)}
        ${dialogPresence(this._importDialog ? this._onboardingRuntime ? this._renderImportDialog() : nothing : nothing)}
        <div class="tip" data-hp="live-tooltip" data-hp-live-tip hidden></div>
        ${dialogPresence(this._kioskDialog ? this._renderKioskDialog() : nothing)}
        ${dialogPresence(this.planHost.capabilities.summary && this._summary?.dialogOpen ? this._summary.renderDialog() : nothing)}
        ${dialogPresence(this._tapConfirm
          ? html`<hp-dialog .hass=${this._presentation} data-kind="confirm" class="ui-dialog" compact settings-layout
              .title=${this._tapConfirm.kind === 'toggle' ? this._tapConfirm.text : this._t('btn.run')}
              icon="mdi:alert-outline"
              dismiss-on-scrim @hp-close=${() => (this._tapConfirm = null)}>
                <div class="body hpf-reading-copy ${this._tapConfirm.kind === 'toggle' ? 'tapconfirm-body' : ''}">
                  ${this._tapConfirm.kind === 'run'
                    ? html`<p>${this._tapConfirm.text}</p>`
                    : this._tapConfirm.lines.map((line, index) => html`
                        <p class="tapconfirm-line hpf-reading-label" data-line=${index}>${line}</p>`)}
                </div>
                <div class="row" slot="footer">
                  <span class="spacer"></span>
                  <button class="btn ghost" data-hp="dialog-cancel" @click=${() => (this._tapConfirm = null)}>${this._t('btn.cancel')}</button>
                  <button class="btn on" data-hp="dialog-confirm" @click=${this._acceptTapConfirm.bind(this, this._tapConfirm)}>
                    <ha-icon icon="mdi:check"></ha-icon>${this._t('btn.run')}
                  </button>
                </div>
            </hp-dialog>`
          : nothing)}
        <div data-hp="toast-portal"></div>
      </ha-card>
    `;
  }

  // ---------------- live robot vacuums (docs/VACUUM.md) ----------------

  private _adoptVacuumTrails(packet: unknown, context: Parameters<typeof adoptEcovacsSources>[2]): void {
    const response = packet as { trails?: unknown; trail_format?: number } | null;
    this._vacSrvTrails = vacuumTrailMaterial(response?.trails);
    this._vacTrailFormat = response?.trail_format === 2 ? 2 : 1;
    this._vacHistory.adoptEpochs(packet);
    adoptEcovacsSources(this, packet, context);
    this._planHassMemo = null;
    this._vacTick();
    this.requestUpdate();
  }

  private _vacCandidateStatus(
    entityId: string, candidate: VacSourceCandidate | null, planHass = this._planHass,
  ): VacSourceStatus {
    const binding = this._bindingStatus('entity:' + entityId);
    if (binding.kind === 'ha_disabled') return 'disabled';
    if (binding.kind === 'orphaned') return 'missing';
    if (binding.kind === 'unverified') return 'unverified';
    const state = planHass?.states?.[entityId];
    if (state?.state === 'unavailable') return 'unavailable';
    return candidate?.hasPosition ? 'ok' : 'unsupported';
  }

  /** Snapshot the expensive global camera classification once per opening. */
  private _vacOpenAllCameras(d: DevItem): void {
    const registry = this._haRegistry.entities || {};
    const candidates: VacSourceCandidate[] = [];
    for (const [entityId, state] of Object.entries<{ attributes?: Record<string, unknown> }>(this._planHass?.states || {})) {
      if (!entityId.startsWith('camera.')
        && !(entityId.startsWith('image.') && ['ecovacs', 'roborock'].includes(registry[entityId]?.platform || '')
          && ecovacsSourceAllowed(this._planHass, entityId, this._vacEntity(d)))) continue;
      const candidate = parseVacSourceCandidate(entityId, state, registry[entityId]);
      if (candidate) candidates.push(candidate);
    }
    this._vacAllCameraCache = { devId: d.id, candidates };
    this._vacAllCamerasFor = d.id;
  }

  /** One sticky, order-independent source resolver for render/dialog/fit. */
  private _vacSourceResolution(
    d: DevItem, includeAllCameras = false, planHass = this._planHass, includeRobotMaps = false,
  ): VacSourceResolution {
    const vacuum = d.marker?.vacuum;
    const pinned = typeof vacuum?.source === 'string' && !!vacuum.source;
    const sameDevice = new Set(d.entities || []);
    const ids = new Set<string>(sameDevice);
    if (pinned) ids.add(vacuum!.source!);
    const registry = planHass?.entities || {};
    // Entity-bound markers may contain only vacuum.*. Expand the picker only,
    // keeping the live resolver free of registry scans or new automatic pins.
    const robot = includeRobotMaps && this._vacEntity(d);
    if (robot && registry[robot]?.platform === 'roborock') {
      for (const id of Object.keys(registry)) {
        if (id.startsWith('image.') && registry[id]?.platform === 'roborock'
          && ecovacsSourceAllowed(planHass, id, robot)) ids.add(id);
      }
    }
    const candidates: VacSourceCandidate[] = [];
    for (const entityId of ids) {
      const state = planHass?.states?.[entityId];
      const candidate = parseVacSourceCandidate(entityId, state, registry[entityId]);
      if (candidate) candidates.push(candidate);
      else if (pinned && entityId === vacuum!.source) {
        candidates.push({
          entityId,
          name: String(state?.attributes?.friendly_name || entityId),
          platform: registry[entityId]?.platform ? String(registry[entityId].platform) : null,
          category: entityId.startsWith('camera.') ? 'camera' : 'partial',
          hasPosition: false, hasRooms: false, hasPath: false, hasMapId: false, score: 0,
        });
      }
    }
    if (includeAllCameras && this._vacAllCameraCache?.devId === d.id) {
      const existing = new Set(candidates.map((candidate) => candidate.entityId));
      for (const candidate of this._vacAllCameraCache.candidates) {
        if (!existing.has(candidate.entityId)) candidates.push(candidate);
      }
    }
    const statuses: Record<string, VacSourceStatus> = {};
    for (const candidate of candidates) {
      statuses[candidate.entityId] = this._vacCandidateStatus(candidate.entityId, candidate, planHass);
    }
    return resolveVacSource(vacuum?.source, sameDevice, candidates, statuses);
  }

  /** The sticky/automatic live-position source entity, or null. */
  private _vacSource(d: DevItem, planHass = this._planHass): string | null {
    if (d.marker?.vacuum?.live === false) return null;
    const resolution = this._vacSourceResolution(d, false, planHass);
    if (resolution.entityId && !ecovacsSourceAllowed(planHass, resolution.entityId, this._vacEntity(d))) return null;
    // A disabled/unavailable/unverified source must never leak stale HA
    // attributes into plan overlays. `unsupported` remains usable because it
    // may still provide rooms/path for calibration and trail rendering.
    return resolution.status === 'ok' || resolution.status === 'unsupported'
      ? resolution.entityId : null;
  }

  /** One exact route source for tick, immutable frame, View and diagnostics. */
  public _vacRuntimeSource(d: DevItem, planHass = this._planHass): VacuumRuntimeSource {
    return resolveVacuumRuntimeSource({ markerId: d.id, marker: d.marker?.vacuum, dockSpace: d.space,
      rootSource: this._vacSource(d, planHass), spaceIds: new Set(this._model.map((space) => space.id)),
      read: (source) => {
        const mapId = d.marker?.vacuum?.live === false ? undefined : this._vacObservedMapId(d, source, planHass);
        return mapId === undefined ? undefined
          : { mapId, telemetry: readVacTelemetry(planHass?.states?.[source]?.attributes) };
      } });
  }

  private _vacEntity(d: DevItem): string | null {
    if (d.primary?.startsWith('vacuum.')) return d.primary;
    return (d.entities || []).find((e) => e.startsWith('vacuum.')) || null;
  }

  private _isVacDev(d: DevItem): boolean {
    return !!this._vacEntity(d);
  }

  /** Start/restart a short semantic event or direct-terminal transition. */
  private _activitySourceKey(d: DevItem): string {
    return this._activitySnapshot(d).sourceKey;
  }

  private _activitySnapshot(
    d: DevItem,
    planLightSources = resolvedLightSources(
      this._planHass, this._displayDevices, null, this._virtualLights,
    ),
  ): { samples: EntityVisualSample[]; sourceKey: string } {
    const sources = resolvePresentationSources(
      this._planHass, d, this._displayDevices, planLightSources, this._fullRegistryHass,
    );
    return {
      samples: sources.samples,
      sourceKey: activitySourceSignature(this._planHass, d, sources),
    };
  }

  private _stampActivity(id: string, kind: 'event' | 'transition', sources?: string): void {
    if (this.ownerDocument.visibilityState === 'hidden') return;
    let rt = this._activityRt.get(id);
    if (!rt) {
      rt = createFiniteActivityRuntime(sources || '', []);
      this._activityRt.set(id, rt);
    }
    if (sources != null) rt.sources = sources;
    stampFiniteActivity(
      rt, kind, Date.now(), window.clearTimeout.bind(window),
      (delay) => window.setTimeout(() => this.requestUpdate(), delay),
    );
  }

  /**
   * Bring activity runtime in sync with the marker/source graph without
   * classifying an edge. Called after every device rebuild as well as before a
   * hass tick: new sources get a baseline, rebound sources lose the old flash,
   * and removed markers cannot leave timers behind.
   */
  private _syncActivityRuntime(): Map<string, { samples: EntityVisualSample[]; sourceKey: string }> {
    const snapshots = new Map<string, { samples: EntityVisualSample[]; sourceKey: string }>();
    if (!this.hass || this.ownerDocument.visibilityState === 'hidden' || this._routeDepartureHandled) return snapshots;
    if (this._config?.live_states === false) {
      for (const runtime of this._activityRt.values()) clearTimeout(runtime.timer);
      this._activityRt.clear();
      return snapshots;
    }
    const live = new Set<string>();
    const hasDemand = this._displayDevices.some((d) => !d.hidden && d.space === this._space
      && normalizeDeviceDisplay(d.marker?.display) === 'icon_ripple');
    const planLightSources = hasDemand ? resolvedLightSources(
      this._planHass, this._displayDevices, null, this._virtualLights,
    ) : undefined;
    for (const d of this._displayDevices) {
      if (d.hidden || d.space !== this._space) continue;
      // Alarm/continuous semantics are resolved from the current samples and
      // need no finite history. Keep that history only while its display mode
      // can actually show it, so a later mode change cannot replay old edges.
      if (normalizeDeviceDisplay(d.marker?.display) !== 'icon_ripple') continue;
      live.add(d.id);
      const snapshot = this._activitySnapshot(d, planLightSources);
      snapshots.set(d.id, snapshot);
      const { samples, sourceKey } = snapshot;
      let rt = this._activityRt.get(d.id);
      if (!rt) {
        rt = createFiniteActivityRuntime(sourceKey, samples);
        this._activityRt.set(d.id, rt);
        continue;
      }
      if (rt.sources === sourceKey) continue;
      // A brief unknown/unavailable state can change the effective role graph.
      // Resetting here prevents recovery from becoming a false fresh event.
      resetFiniteActivityRuntime(rt, sourceKey, samples, window.clearTimeout.bind(window));
    }
    for (const [id, rt] of this._activityRt) {
      if (live.has(id)) continue;
      clearTimeout(rt.timer);
      this._activityRt.delete(id);
    }
    return snapshots;
  }

  /**
   * One pass per hass tick records every effective source. Only a witnessed,
   * meaningful edge starts a short effect: first load and recovery from
   * unknown/unavailable establish a baseline and never fake a detection.
   */
  private _activityTick(): void {
    if (!this.hass || this.ownerDocument.visibilityState === 'hidden' || this._routeDepartureHandled) return;
    const snapshots = this._syncActivityRuntime();
    for (const d of this._displayDevices) {
      if (d.hidden || d.space !== this._space) continue;
      if (normalizeDeviceDisplay(d.marker?.display) !== 'icon_ripple') continue;
      const snapshot = snapshots.get(d.id) || this._activitySnapshot(d);
      const { samples, sourceKey } = snapshot;
      const rt = this._activityRt.get(d.id);
      if (!rt || rt.sources !== sourceKey) continue;
      const edge = advanceFiniteActivity(rt, samples, window.clearTimeout.bind(window));
      // A direct closed↔open fallback is only a substitute for integrations
      // that omit opening/closing. Once a real travelling state is observed,
      // it owns the ring and the old 3.3 s fallback is discarded.
      if (edge) this._stampActivity(d.id, edge, sourceKey);
    }
  }

  /**
   * Trail buffers live OUTSIDE render: every hass tick appends the raw robot
   * position, so the trail survives view switches and zoom without ever being
   * part of reactive state (600 points re-rendering the world would hurt).
   */
  private _vacTick(robots?: ReadonlySet<string>): void {
    if (!this.hass) return;
    for (const d of this._displayDevices) {
      if (d.hidden || !this._isVacDev(d)) {
        const pending = this._vacRt.get(d.id)?.livePending;
        if (pending) pending.gap = true;
        continue;
      }
      if (robots && !robots.has(this._vacEntity(d) || '')) continue;
      if (displayIsNeutral(d.marker?.display)) {
        this._vacRt.delete(d.id);
        continue;
      }
      const selected = this._vacRuntimeSource(d), src = selected.source;
      const vacEnt = this._vacEntity(d);
      const vacuumState = this.hass.states[vacEnt || '']?.state;
      const moving = isVacMoving(vacuumState);
      const tele = selected.telemetry;
      let rt = this._vacRt.get(d.id);
      if (!rt) {
        rt = { trail: [], paths: [], material: [], version: 0, lastKey: '', lastTs: 0,
          moving: false, jump: false, gap: false, mapKey: '', endedTs: 0, lastPos: null };
        this._vacRt.set(d.id, rt);
      }
      // Availability retires the active puck, not the last known cleanup or its history.
      rt.unavailable = !vacuumState || vacuumState === 'unknown' || vacuumState === 'unavailable';
      if (rt.unavailable) {
        rt.gap = true;
        if (rt.livePending) rt.livePending.gap = true;
        continue;
      }
      if (!src) {
        rt.gap = true;
        if (rt.livePending) rt.livePending.gap = true;
        if (!moving && rt.moving) rt.endedTs = Date.now();
        rt.moving = moving;
        continue;
      }
      const mapKey = src + '|' + selected.mapId;
      if (mapKey !== rt.mapKey || (moving && !rt.moving
        && (Date.now() - rt.endedTs < 0 || Date.now() - rt.endedTs > 30 * 60_000))) {
        rt.trail = []; rt.paths = []; rt.material = []; rt.lastPos = null; rt.lastKey = '';
        rt.version = -1; rt.sampleCm = undefined; rt.sampleAt = undefined;
        rt.lastTs = 0; rt.jump = true;
      }
      rt.mapKey = mapKey;
      const wantTrail = this._vacTrailFormat < 2 && vacTrailMode(d.marker?.vacuum) !== 'never';
      if (moving && !rt.moving) rt.gap = true;
      if (!moving && rt.moving) {
        rt.endedTs = Date.now();
        // the run is over: the puck has arrived everywhere it was going
        if (wantTrail) recordLocalVacuumPosition(rt, null, Date.now());
        rt.lastPos = null;
      }
      rt.moving = moving;
      const pos = tele?.pos;
      const liveGap = rt.gap;
      if (moving && pos) {
        const key = pos.x + ':' + pos.y;
        if (key !== rt.lastKey) {
          const now = Date.now();
          // a long silence then a far point = sparse cloud data: teleport, no glide
          rt.jump = rt.lastTs === 0 || now - rt.lastTs > VAC_TELEPORT_GAP_MS;
          rt.lastKey = key;
          rt.lastTs = now;
          // the trail lags ONE point behind: when a new target arrives the puck
          // has just (visually) reached the previous one — a segment must never
          // outrun the icon (owner report 2026-07-31)
          rt.gap ||= rt.jump;
          const route = selected.resolution.kind === 'ready' ? selected.resolution.route.calibration : null;
          const physical = route?.every(Number.isFinite) && Math.abs(route[0] * route[4] - route[1] * route[3]) > 1e-12
            ? applyAffine(route, pos.x, pos.y).map(renderLengthToCm) as VacPt : undefined;
          if (wantTrail) recordLocalVacuumPosition(rt, [pos.x, pos.y], now, physical);
          rt.gap = false;
          rt.lastPos = [pos.x, pos.y];
        }
      }
      const live = this._vacSrvTrails[d.id]?.current?.live_tail;
      const route = selected.resolution.kind === 'ready' ? selected.resolution.route : null;
      const matrix = route?.calibration;
      const physical = pos && matrix && matrix.every(Number.isFinite)
        ? applyAffine(matrix, pos.x, pos.y).map(renderLengthToCm) as VacPt : undefined;
      const owner = JSON.stringify([src, vacEnt, selected.mapId, route?.id, matrix,
        this._liveSyncGeneration, this.hass.user?.id]);
      rt.livePending = recordVacuumLivePosition(rt.livePending, live, owner,
        moving && pos ? [pos.x, pos.y] : null, Date.parse(this.hass.states[src]?.last_updated ?? ''),
        // Animation snaps after sparse telemetry are not evidence of a route gap.
        // The live recorder separately checks physical jumps, context and availability.
        liveGap, physical);
    }
  }

  /**
   * HP-1540-01: an auto-discovered vacuum has NO config marker until the first
   * general Save of its dialog, yet the «Живая позиция» section is already
   * interactive. Every vacuum handler used to `cfg.markers.find(...)` and
   * silently no-op without one — auto-calibration even toasted success while
   * saving nothing. Materialise a minimal marker (same id/binding the dialog
   * Save would produce — see _saveMarker/markerIdForBinding) before any
   * vacuum write, so the write has somewhere real to land.
   */
  private _vacEnsureMarker(d: DevItem): Marker | null {
    const cfg = this._serverCfg;
    if (!cfg) return null;
    cfg.markers = cfg.markers || [];
    const existing = cfg.markers.find((x: Marker) => x.id === d.id);
    if (existing) return existing;
    if ((d.bindingKind !== 'device' && d.bindingKind !== 'entity') || !d.bindingRef) return null;
    const m: Marker = {
      id: d.id,
      binding: d.bindingKind + ':' + d.bindingRef,
      space: d.space || null,
      area: d.area || null,
      // explicit like _saveMarker: a marker of any kind tells the seeder
      // "the user decided" (docs/FILTERING.md)
      hidden: d.hidden ? true : false,
    };
    cfg.markers.push(m);
    return m;
  }

  /**
   * The active-map id. The camera rarely names its map; Dreame keeps the
   * human-readable one on the vacuum entity (selected_map, verified against a
   * live X50 Master) — without this both floors would share one matrix.
   */
  /**
   * #358: map-id resolution belongs to the eager View card — it runs inside
   * willUpdate for every vacuum with telemetry, and the #337 stub killed the
   * whole Lit update cycle on a cold tab. Same move as #357: the card owns
   * the implementation, the editor runtime delegates back.
   */
  public _vacMapId(d: DevItem, tele: { mapId: string }, planHass = this._planHass): string {
    // HP-1541-01: nullish, not truthy — selected_map: 0 is a real map id and
    // must equal what trails.py resolve_map_id stores server-side.
    const ve = this._vacEntity(d);
    const sel = ve ? planHass?.states?.[ve]?.attributes?.selected_map : null;
    return vacMapIdWithFallback(tele.mapId, sel);
  }

  /** The map id an exact source reports right now, or undefined if silent. */
  public _vacObservedMapId(d: DevItem, source: string, planHass = this._planHass): string | undefined {
    if (!ecovacsSourceAllowed(planHass, source, this._vacEntity(d))) return undefined;
    const state = planHass?.states?.[source], status = this._vacCandidateStatus(source, null, planHass);
    if (!state || state.state === 'unknown' || state.state === 'unavailable'
      || (status !== 'ok' && status !== 'unsupported')) return undefined;
    return this._vacMapId(d, { mapId: vacMapIdFromAttrs(state.attributes || {}) }, planHass);
  }

  /** «Настроить автоматически»: robot rooms ↔ plan rooms by name. */
  private _vacAutoCalibrate(d: DevItem): Promise<void> {
    return this._editorRuntimeOrThrow()._vacAutoCalibrate(d);
  }

  private _vacApplyCalibrationProposal(manual: boolean): Promise<void> {
    return this._editorRuntimeOrThrow()._vacApplyCalibrationProposal(manual);
  }

  /** «Подогнать вручную»: open the fit overlay and leave the dialog. */
  private _vacStartFit(d: DevItem): Promise<void> {
    return this._editorRuntimeOrThrow()._vacStartFit(d);
  }

  private _vacFitSave(): Promise<void> {
    return this._editorRuntimeOrThrow()._vacFitSave();
  }

  /** Rotate/mirror around the ghost centre so the map does not fly away. */
  private _vacFitTurn(patch: Partial<FitParams>): void {
    return this._editorRuntimeOrThrow()._vacFitTurn(patch);
  }

  /** The translucent robot map over the plan while fitting. */
  private _renderVacFit(view: { x: number; y: number; w: number; h: number }): TemplateResult | typeof nothing {
    if (!this._editorRuntime) return nothing;
    return this._editorRuntimeOrThrow()._renderVacFit(view);
  }

  private _nativeRibbonDeviceAt(event: {
    clientX: number; clientY: number; pointerType: string;
  }): DevItem | undefined {
    if (!this._plan3dPresentation?.world.ribbons?.length) return;
    const touch = event.pointerType === 'touch';
    const id = this._plan3dHost?.pickRibbon(event.clientX, event.clientY, { touch });
    return id ? this._renderDevices.find(d => d.id === id && d.space === this._space && !d.hidden) : undefined;
  }

  private _clickNativePlanMarker(event: MouseEvent): void {
    if (this._editorSessions.session || this._mode !== 'view' || !event.detail || this._suppressClick || this._holdFired
      || !this.planHost.environment.permissions.read) return;
    const control = event.composedPath().find((node): node is Element => node instanceof Element
      && node.matches('button,input,select,textarea,a[href]'));
    // The projected room link has a larger invisible hit area. A visible
    // stair beneath that margin still belongs to the linked flight.
    if (control && !control.matches('[data-hp="room-area-link"]')) return;
    const strip = this._nativeRibbonDeviceAt(event as PointerEvent);
    if (strip) {
      this._clickDevice(event, strip, true);
      return;
    }
    const lamp = !control && this._lampAt(event);
    if (lamp) { this._clickDevice(event, lamp, true); return; }
    // In free orbit the fixed SVG proxies are hidden. Use the actual visible
    // stair surface and retain the same target and touch guards as in 2D.
    const stairId = this._nativeStairAt(event);
    if (stairId && !this._editorSessions.session && this._stairsView.navigate(stairId)) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (control || stairId) return;
    const openingId = this._spatial.openingLockAt(event.clientX, event.clientY);
    const opening = openingId && this._openingsR.find(item => item.id === openingId
      && !item.orphanReason && item.lock && this._renderOpeningEntityAvailable(item.lock));
    if (opening) {
      event.preventDefault();
      event.stopPropagation();
      this._openOpeningInfo(opening);
      return;
    }
    const entity = this._spatial.vacuumAt(event.clientX, event.clientY);
    if (!entity) return;
    event.preventDefault();
    event.stopPropagation();
    this._openMoreInfo(entity);
  }

  /** Use the same physical floor anchor for the growing tip and the native puck. */
  private _vacRafLoop(): void {
    this._vacRaf = requestAnimationFrame(() => {
      this._vacRaf = 0;
      if (!this.isConnected || this.ownerDocument.visibilityState === 'hidden') return;
      const moving3d = this._spatial.followVacuumPucks();
      if (syncVacuumTips(this.renderRoot) || moving3d) this._vacRafLoop();
    });
  }

  /** One bounded current/previous trail serializer for flat and Iso surfaces. */
  private _vacTrailDiagnostics(device: DevItem): VacuumTrailDiagnostic {
    return diagnoseVacuumTrail(this as unknown as HouseplanEditorHostPort, device);
  }

  private _vacTrailPathD(path: VacPath, matrix: Affine, budget: number): VacuumSvgFrame {
    return vacuumTrailSvg(this._vacGeometryCache, path, matrix, renderLengthToCm(1), budget);
  }

  /** Puck + trail for every live vacuum of the space. */
  /**
   * Live overlays for every robot whose ACTIVE map routes into this space.
   *
   * The device list is deliberately not the space-filtered one: the dock keeps
   * living in `marker.space`, but the puck and the trails belong to the space
   * of the active route, which is the whole point of #162.
   */
  private _renderVacuums(devs: readonly DevItem[], view: FrameRect, spaceId: string,
    perspectiveSize: readonly [number, number], flatRotation?: PlanRotation): TemplateResult | typeof nothing {
    if (this._markup || this._mode === 'decor') return nothing;
    const exportFrame = flatRotation !== undefined;
    const nativeFrame = exportFrame ? undefined : this._spatial.vacuumFrame;
    const viewKey = this._space + '|' + view.x + '|' + view.y + '|' + view.w + '|' + view.h;
    const jumpAll = this._vacJumpOnce || viewKey !== this._vacViewKey;
    if (!exportFrame) {
      this._vacViewKey = viewKey;
      this._vacJumpOnce = false;
    }
    const pucks: TemplateResult[] = [];
    const trails: TemplateResult[] = [];
    const previousRuns: Array<{ path: VacPath; matrix: Affine; id: string; entity: string | null; style: string }> = [];
    let trailBudget = VAC_RENDER_POINT_BUDGET;
    let hasTips = false;
    for (const d of devs) {
      if (d.hidden || !this._isVacDev(d)) continue;
      const trailStyle = vacuumTrailCss(previewVacuumTrailStyle(d.id, d.marker?.vacuum, this._markerDialog));
      if (displayIsNeutral(d.marker?.display)) continue;
      const fact = this._renderDeviceSnapshot?.facts.get(`vacuum:${d.id}`) as any;
      const selected = fact ?? this._vacRuntimeSource(d, this._renderPlanHass);
      const { telemetry: tele, routes, resolution } = selected;
      if (d.marker?.vacuum?.live === false) continue;
      const srv0 = fact?.server ?? this._vacSrvTrails[d.id];
      const plan = planVacuumOverlay({
        resolution, routes, renderSpace: spaceId,
        rootSource: d.marker?.vacuum?.source ?? null,
        serverCurrent: srv0?.current ?? null,
        serverPrevious: srv0?.previous ?? null,
        explicitRoutes: Array.isArray(d.marker?.vacuum?.map_routes),
      });
      const history = this._vacHistory.markerId === d.id && this._vacHistory.applicable ? this._vacHistory.shown : null;
      if (history?.route.calibration) {
        const frame = this._vacTrailPathD(history.paths, history.route.calibration, trailBudget);
        trailBudget -= frame.count;
        this._vacHistory.paint(history, !!frame.d, frame.limited);
        if (frame.d) trails.push(svg`<path data-hp="vacuum-trail-segment" data-entity=${this._vacEntity(d)} data-kind="history" data-vacuum-owner=${d.id} style=${trailStyle} class="core" d=${frame.d}></path>`);
      }
      if (!plan.live && !plan.previous) continue;
      const matrix = plan.live;
      const rt = fact?.runtime ?? this._vacRt.get(d.id);
      const moving = rt?.moving ?? false;
      const active = moving && !rt?.unavailable;
      const tmode = vacTrailMode(d.marker?.vacuum);
      // owner 2026-07-31: hide when the cleanup is over (default), unless the
      // mode says always; the previous run only ever shows in 'always'
      const showCur = tmode === 'always' || (tmode === 'cleaning' && moving
        && !endedRoborockRun(selected.source, this._renderPlanHass.entities?.[selected.source]?.platform, srv0?.current));
      const srv = srv0;
      const srvCur = plan.currentRunMatches ? srv?.current ?? null : null;
      const srvPrev = plan.previous ? srv?.previous ?? null : null;
      // the PREVIOUS run stays visible even at rest: users compare where the
      // robot has been against where it has not (owner call 2026-07-31)
      if (!history && tmode === 'always' && srvPrev && plan.previous) {
        previousRuns.push({ path: normalizeVacPath(srvPrev.path_format === 2 ? srvPrev.paths : srvPrev.points), matrix: plan.previous, id: d.id, entity: this._vacEntity(d), style: trailStyle });
      }
      // One arbitration authority: integration multi-subpath → server run →
      // local runtime. Only drawable segments participate.
      if (!history && showCur && matrix) {
        const { current, path: raw, frame } = currentVacuumTrailFrame({ telemetry: tele, server: srvCur,
          local: rt?.material ?? rt?.trail ?? [], serverFormat: this._vacTrailFormat, moving: active, matrix,
          livePending: rt?.livePending,
          cache: this._vacGeometryCache, cmPerUnit: renderLengthToCm(1), budget: trailBudget });
        if (raw.length) {
          trailBudget -= frame.count;
          const pathD = frame.d;
          // A single SVG path with several M commands keeps gaps literal.
          const pieces: unknown[] = [];
          if (pathD) pieces.push(svg`<path data-hp="vacuum-trail-segment" data-entity=${this._vacEntity(d)} data-kind="current" data-vacuum-owner=${d.id} style=${trailStyle} class="core" d="${pathD}"></path>`);
          const last = raw[raw.length - 1];
          if (!exportFrame && active && current.allowTip && (!current.native || current.hybrid) && (!frame.limited || current.hybrid) && last?.length >= (current.hybrid ? 1 : 2)) {
            hasTips = true;
            const anchor = last[last.length - 1];
            const [ax, ay] = applyAffine(matrix, anchor[0], anchor[1]);
            const point = [ax, ay];
            const a1 = point[0].toFixed(1), a2 = point[1].toFixed(1);
            pieces.push(svg`<line data-hp="vacuum-trail-segment" data-entity=${this._vacEntity(d)} data-kind="tip" data-vacuum-owner=${d.id} style=${trailStyle} class="core tip" data-mid="${d.id}" x1="${a1}" y1="${a2}" x2="${a1}" y2="${a2}"></line>`);
          }
          trails.push(current.hybrid ? svg`<g class="hybrid" style=${trailStyle}>${pieces}</g>` : svg`${pieces}`);
        }
      }
      if (!active || !tele?.pos || !matrix) continue;
      const [cx, cy] = applyAffine(matrix, tele.pos.x, tele.pos.y);
      const point = [cx, cy];
      const [left, top] = flatRotation === undefined ? this._framePercent(point, view)
        : this._framePercent(turnPoint([cx, cy], flatRotation), view, true);
      const stale = rt && rt.lastTs > 0 && Date.now() - rt.lastTs > VAC_STALE_MS;
      const icon = d.marker?.icon || d.icon || 'mdi:robot-vacuum';
      pucks.push(html`<div
        data-hp="vacuum-puck" data-entity=${this._vacEntity(d)} data-mid="${d.id}"
        ?data-hp-3d-vacuum=${!!nativeFrame}
        class="vacpuck ${deviceThemeClass(this._renderPlanHass)} ${rt?.jump || jumpAll ? 'jump' : ''} ${stale ? 'stale' : ''}"
        style="left:${left}%;top:${top}%"
        title=${d.name}
        @click=${(e: Event) => { e.stopPropagation(); const ve = this._vacEntity(d); if (ve) this._openMoreInfo(ve); }}>
        <ha-icon .icon=${icon}></ha-icon>
      </div>`);
    }
    for (const previous of previousRuns) {
      const frame = this._vacTrailPathD(previous.path, previous.matrix, trailBudget);
      trailBudget -= frame.count;
      if (frame.d) trails.unshift(svg`<g class="prev" data-hp="vacuum-trail-segment" data-entity=${previous.entity} data-kind="previous" data-vacuum-owner=${previous.id} style=${previous.style}><path class="core" d="${frame.d}"></path></g>`);
    }
    if (!exportFrame) {
      if (pucks.length && (hasTips || nativeFrame) && this.isConnected && this.ownerDocument.visibilityState !== 'hidden') {
        if (!this._vacRaf) this._vacRafLoop();
      } else if (this._vacRaf) {
        cancelAnimationFrame(this._vacRaf); this._vacRaf = 0;
      }
    }
    if (!pucks.length && !trails.length) return nothing;
    const floor = exportFrame ? null : this._isoFloorCamera;
    const transform = exportFrame ? flatRotation ? turnMatrix(flatRotation) : nothing : this._floorTransform;
    const trailInk = svg`<g data-hp-plan-rotation-frame transform=${transform}>${trails}</g>`;
    return html`
      ${trails.length ? floor?.perspective ? renderIsoPerspectiveFloor(floor,trailInk,view,
        perspectiveSize,0,'vacuum') : svg`<svg class="vactrail" data-hp="vacuum-trail"
        data-hp-live-inherited-scene="camera" viewBox="${view.x} ${view.y} ${view.w} ${view.h}" preserveAspectRatio="none">${trailInk}</svg>` : nothing}
      ${pucks}`;
  }

  /** Name, state and value of a device for a screen reader. */
  private _deviceLabel(d: DevItem, presentation: ReturnType<HouseplanCard['_devicePresentation']>, name = d.name): string {
    return deviceAccessibleLabel([
      name,
      !presentation.haDisabled
        ? this._t((`marker.state_a11y_${deviceA11yState(presentation)}`) as I18nKey) : '',
      presentation.pulse.kind !== 'none'
        ? this._t((`marker.pulse_a11y_${presentation.pulse.reason}`) as I18nKey) : '',
      presentation.maintenance ? this._t('device.issues.maintenance_a11y') : '',
      presentation.attention || '',
      presentation.valueFullText || presentation.valueText || '',
      valueBadgeTitle(presentation.valueBadge),
      presentation.lqiText != null && presentation.lqiBand
        ? this._t((`marker.lqi_a11y_${presentation.lqiBand}`) as I18nKey, {
            value: presentation.lqiText,
          }) : '',
    ]);
  }

  private _renderDevice(
    d: DevItem,
    view: { x: number; y: number; w: number; h: number },
    contactBaseDiameter: number,
    showLqi: import('./signal-visibility').SignalVisibility = true,
    isoPlacement?: IsoOverlayPlacement,
    flatRotation?: PlanRotation,
    draft?: PropertiesPlanPreview['device'],
  ): TemplateResult {
    const saved = this._devicePresentation(d, showLqi);
    const lampTag = !isoPlacement && !!this._lampCorner(d);
    const resolved = lampTag ? { ...saved, scale: this._lampTagScale }
      : draft ? { ...saved, scale: draft.size ?? saved.scale, angle: draft.angle ?? saved.angle } : saved;
    const effectiveDiameter = lampTag ? undefined : draft?.size === undefined ? this._deviceContacts?.diameter(d.id, this._pos(d, false)) : undefined;
    const requestedDiameter = contactBaseDiameter * resolved.scale;
    const limitedSize = effectiveDiameter !== undefined && Math.abs(effectiveDiameter - requestedDiameter) > 1e-6
      ? (effectiveDiameter / view.w * 100).toFixed(3) : null;
    return html`${guard([this._modeSceneRevision, resolved, limitedSize,
      d.id, d.name, d.primary, d.area, d.virtual, d.hidden, d.userHidden, d.bindingStatus?.kind,
      ...(isoPlacement ? [view.x, view.y, view.w, view.h] : []),
      lampTag, this._mode, showLqi, isoPlacement, isoPlacement?.wallMask, this._rotation, flatRotation, this._selId,
      this._mode === 'devices' && this._selId === d.id], () => {
    this._modeSceneBuilds['device-shells'] = (this._modeSceneBuilds['device-shells'] || 0) + 1;
    const pos = this._markerPaintPosition(d, draft);
    const point = isoPlacement
      ? isoPlacement.visualScene
      : [pos.x, pos.y];
    const [left, top] = flatRotation === undefined ? this._framePercent(point, view, !!isoPlacement)
      : framePercent([point[0], point[1]], view, flatRotation);
    const rotation = flatRotation ?? this._rotation;
    const presentation = rotation && (flatRotation !== undefined || !(this._isoFloorCamera && ISO_LAB_FLOOR_MARKERS))
      && typeof (draft?.angle ?? d.marker?.angle) === 'number' ? { ...resolved, angle: resolved.angle + rotation } : resolved;
    const st = [`left:${left}%`, `top:${top}%`, ...deviceFaceStyle(presentation)];
    if (isoPlacement?.localPlaneStyles) st.push(isoPlacement.localPlaneStyles);
    if (limitedSize !== null) st.push(`--dev-size:${limitedSize}cqw`);
    const wallMask = isoPlacement?.wallMask;
    // A warm remount can paint the same ids at a different size. Reference
    // this renderer's definitions so Chromium cannot reuse detached SVG masks.
    const wallMaskId = this._deviceContacts?.wallMaskId(d.id);
    if (wallMask && wallMaskId) st.push(`--hp-device-wall-mask:url(#${wallMaskId})`);
    const floorLight = this._isoLightFloors?.has(isoPlacement?.owner?.id ?? (this._isoLightFloors.size ? this._spaceModel()?.rooms.find((r) => this._pointInRoom([pos.x, pos.y], r))?.id : '') ?? '') ? 'iso-floor-light' : '';
    const disabledReason = presentation.disabledReason;
    const ghostLabel = presentation.haDisabled
      ? this._t((`marker.ha_disabled_${disabledReason}`) as any)
      : d.hidden && d.userHidden ? this._t('marker.hidden_ghost') : d.name;
    const a11yState = deviceA11yState(presentation);
    const deviceAriaLabel = this._deviceLabel(d, presentation, ghostLabel);
    /* css-uses {"owner":"HouseplanCard._renderDevice","kind":"class","values":["static-icon","alarm","unavail","power-off","on","open","lock-locked","lock-unlocked","activity-event","activity-presence","activity-transition","activity-running","pulse-gen2","activity-gen2"],"reason":"presentationClasses emits this finite semantic state vocabulary"} */
    return html`<div
      ${''/* docs/STYLING-HOOKS.md §3: the styling contract. `nothing` on an
             attribute binding REMOVES the attribute, so a virtual marker has
             no data-entity at all rather than "undefined". */}
      data-hp="device"
      data-hp-3d-device=${isoPlacement?.plane === 'raised' ? presentation.angle : nothing}
      .hpIsoWallMask=${wallMask}
      data-selected=${String(this._mode === 'devices' && this._selId === d.id)}
      data-id="${d.id}"
      data-entity=${d.primary || nothing}
      data-area=${d.area || nothing}
      data-binding-status=${presentation.haDisabled ? 'ha-disabled' : d.bindingStatus?.kind || 'active'}
      data-disabled-reason=${disabledReason ? disabledReason.replace('_', '-') : nothing}
      data-state=${a11yState}
      data-lqi-band=${presentation.lqiText != null ? presentation.lqiBand || nothing : nothing}
      data-hp-iso-overlay-kind=${isoPlacement?.plane === 'raised' ? 'device' : nothing}
      data-hp-iso-raised=${isoPlacement?.plane === 'raised' ? 'true' : nothing}
      data-hp-iso-nudged=${isoPlacement?.plane === 'raised' ? 'false' : nothing}
      data-hp-iso-occluded=${isoPlacement?.occluded ? 'true' : nothing}
      data-hp-iso-floor=${isoPlacement ? `${isoPlacement.floorScene[0]},${isoPlacement.floorScene[1]}` : nothing}
      data-hp-world=${isoPlacement ? `${isoPlacement.floorAnchor[0]},${isoPlacement.floorAnchor[1]},${isoPlacement.deviceHeight??this._plan3dPresentation?.sectionHeight??0}` : nothing}
      data-hp-iso-visual=${isoPlacement ? `${point[0]},${point[1]}` : nothing}
      aria-label=${deviceAriaLabel}
      class="dev ${deviceThemeClass(this._renderPlanHass)} ${presentation.classes.join(' ')} ${this._selId === d.id ? 'sel' : ''} ${d.virtual ? 'virtual' : ''} ${d.hidden ? 'ghost' : ''} ${presentation.haDisabled ? 'ha-disabled' : ''} ${presentation.valueText != null ? 'valonly' : ''} ${floorLight}"
      style="${st.join(';')}"
      @click=${(e: MouseEvent) => this._clickDevice(e, d)}
      @keydown=${(e: KeyboardEvent) => this._keyDevice(e, d)}
      @focus=${(e: FocusEvent) => this._showDeviceFocusTip(e, d)}
      @focusout=${() => this._hideDeviceFocusTip(d.id)}
      @contextmenu=${(e: MouseEvent) => this._ctxDevice(e, d)}
      @pointerover=${(e: PointerEvent) => {
        if (!this._markersInteractive) return;
        if (!this._deferCameraHover(e)) this._showDeviceTip(e, this._deviceForPointerEvent(e, d));
      }}
      @pointerleave=${() => { if (!this._cameraGestureActive) this._clearPointerHover(); }}
      @pointerdown=${(e: PointerEvent) => this._pointerDown(e, d)}
      @pointermove=${(e: PointerEvent) => {
        if (!this._markersInteractive) return;
        if (this._mode === 'view' && this._deferCameraHover(e)) return;
        const owner = this._pointerMove(e, d);
        if (owner) this._showDeviceTip(e, owner);
      }}
      @pointerup=${(e: PointerEvent) => this._pointerUp(e, d)}
      @pointercancel=${(e: PointerEvent) => this._pointerCancel(e, d)}
      @lostpointercapture=${(e: PointerEvent) => this._pointerCancel(e, d)}
    >
      ${wallMask ? svg`<svg data-hp-wall-mask-slot width="0" height="0" aria-hidden="true"
        style="position:absolute;pointer-events:none"></svg>` : nothing}
      <span class="device-contact-ink" aria-hidden="true"></span>
      ${guard([presentation, !!isoPlacement, this._newIds.has(d.id), d.userHidden, d.marker?.hidden, ghostLabel, this._config?.language], () => { this._modeSceneBuilds['device-faces'] = (this._modeSceneBuilds['device-faces'] || 0) + 1; return renderDeviceFace(presentation, {
        surface: 'interactive-plan',
        occlusionBody: !!isoPlacement,
        contactInk: false,
        newDevice: this._newIds.has(d.id),
        hiddenDevice: d.userHidden ?? d.marker?.hidden === true,
        newDeviceTitle: this._t('device.new'),
        disabledTitle: presentation.haDisabled ? ghostLabel : '',
      }); })}
      ${this._vacRouteBadge(d)}
    </div>`;
    })}`;
  }
  /** #780 r1 M1: the value badge of a strip, passive, at its anchor (`_pos`). */
  private _ledBadge(d: DevItem, view: { x: number; y: number; w: number; h: number }, iso?: IsoOverlayPlacement,
    flatRotation?: PlanRotation) {
    const presentation = this._devicePresentation(d, false);
    const face = presentation.haDisabled ? nothing : renderDeviceShadowFace(presentation);
    if (face === nothing) return nothing;
    const pos = this._pos(d), point = iso?.visualScene ?? [pos.x, pos.y];
    const [left, top] = flatRotation === undefined ? this._framePercent(point, view, !!iso)
      : framePercent([point[0], point[1]], view, flatRotation);
    return html`<div class="dev led-badge ${presentation.offline ? 'unavail' : ''} ${deviceThemeClass(this._renderPlanHass)}" data-led-badge=${d.id} aria-hidden="true"
      style="left:${left}%;top:${top}%">${face}</div>`;
  }

  /**
   * The dock says out loud that the moving robot is drawn nowhere (#162).
   *
   * Silence would be the worse failure: a plan with no robot on it reads as
   * "the robot is not cleaning", and the user has no way to learn that a map
   * simply has no floor assigned.
   */
  private _vacRouteBadge(d: DevItem): TemplateResult | typeof nothing {
    if (!this._isVacDev(d) || d.hidden) return nothing;
    if (displayIsNeutral(d.marker?.display)) return nothing;
    const fact = this._renderDeviceSnapshot?.facts.get(`vacuum:${d.id}`) as
      { resolution?: VacuumRouteResolution } | undefined;
    const reason = routeWarningKey(fact?.resolution, this._vacRt.get(d.id)?.moving ?? false);
    if (!reason) return nothing;
    const text = this._t(`vac.route_warn_${reason}` as I18nKey);
    return html`<span class="vacwarn" role="img" aria-label=${text} title=${text}>
      <ha-icon icon="mdi:alert-outline"></ha-icon></span>`;
  }

  /** Clean-floor area shown in the room tooltip (same rule as resize labels). */
  private _roomArea(r: RoomCfg): string | null {
    const poly = roomPoly(r);
    if (!poly) return null;
    const space = this._spaceModel();
    if (!space) return null;
    const walls = this._spaceWalls;
    const floor = walls.length && r.id
      ? (this._innerRoomContour(space, r.id) || poly)
      : poly;
    const clean = this._cleanFloor(r, floor);
    return formatArea(
      renderAreaToM2(clean.area),
      this._renderPlanHass?.config?.unit_system?.length === 'mi',
    );
  }

  /** Room climate value honouring the tier-3 source override. */
  private _roomTemp(r: RoomCfg): number | null {
    const src = r.settings?.temp_source, key = roomClimateKey(this._spaceModel()?.id, r);
    return src ? sourceValue(this._renderPlanHass, src, 'temp', this._markers)
      : key ? this._climate().get(key)?.temp ?? null : null;
  }
  private _roomHum(r: RoomCfg): number | null {
    const src = r.settings?.hum_source, key = roomClimateKey(this._spaceModel()?.id, r);
    return src ? sourceValue(this._renderPlanHass, src, 'hum', this._markers)
      : key ? this._climate().get(key)?.hum ?? null : null;
  }
  private _roomCo2(r: RoomCfg, draft = false): number | null {
    const source = r.settings?.co2_source, key = roomClimateKey(this._spaceModel()?.id, r);
    // An unsaved picker choice is not a dependency of the painted plan yet.
    // Preview against the same active registry without changing the held frame.
    return source ? sourceValue(draft ? this._planHass : this._renderPlanHass, source, 'co2', this._markers)
      : key ? this._climate().get(key)?.co2 ?? null : null;
  }

  // Ключи сравниваются только по ссылке (`===`), значение не читается ни разу.
  // Поэтому `unknown` для hass точнее любого структурного типа: он и запрещает
  // случайно воспользоваться содержимым, и не врёт про форму объекта, которую
  // HA нам не обещает. Правила и маркеры при этом типизированы по-настоящему.
  private _climateCache: {
    h: unknown;
    r: CompiledIconRule[] | undefined;
    mk: Marker[] | undefined;
    ex: string[] | undefined;
    m: Map<string, AreaClimate>;
  } | null = null;

  /**
   * Climate for every HA Area and explicitly placed local room, computed ONCE
   * per hass snapshot (review R2-3, issue #317).
   * Home Assistant hands out a new `hass` object on every state change, so
   * identity is exactly the right cache key: fresh states always recompute,
   * and the 60 rooms of one render share a single registry pass instead of
   * triggering one each (two, with humidity on).
   */
  private _climate(): Map<string, AreaClimate> {
    // markers are part of the key: ticking "use the device's temperature
    // sensor" replaces the markers array, so the average recomputes at once
    const mk = this._serverCfg?.markers;
    const planHass = this._renderPlanHass;
    const c = this._climateCache;
    // #44 r1-M1: the exclusion list is part of the key — saving new Discovery
    // filters replaces the settings object, and room climate must follow the
    // new exclusions immediately, not on the next unrelated hass tick. The
    // STORED array reference is the key (stable across renders); _excluded
    // itself builds a fresh Set per call when a list is present.
    const ex = this._settings.exclude_integrations;
    if (c && c.h === planHass && c.r === this._iconRules && c.mk === mk && c.ex === ex) return c.m;
    const m = roomClimateMap(planHass, this._iconRules, mk, this._excluded);
    this._climateCache = { h: planHass, r: this._iconRules, mk, ex, m };
    return m;
  }

  private _resetRoomDialogFields(): void {
    return this._editorRuntimeOrThrow()._resetRoomDialogFields();
  }

  /** Open the room dialog for an EXISTING room (the gear on its card). */
  private _openRoomEdit(r: RoomCfg): void {
    return this._editorRuntimeOrThrow()._openRoomEdit(r);
  }

  /** Collect the room settings object from the dialog state (null = all inherited). */
  private _roomSettingsFromDialog(): RoomCfg['settings'] {
    return this._editorRuntimeOrThrow()._roomSettingsFromDialog();
  }

  /** Save the room edited via the gear (name, area, tier-3 settings). */
  private _saveRoomEdit(): Promise<void> {
    return this._editorRuntimeOrThrow()._saveRoomEdit();
  }

  /** Saved label position (layout key rl_<roomId>) or the room center. */
  private _labelPos(r: RoomCfg, spaceId: string): { x: number; y: number } {
    const saved = this._renderLayout['rl_' + (r.id || '')];
    if (saved && saved.s === spaceId) return { x: saved.x * NORM_W, y: saved.y * NORM_W };
    const center = this._roomCenter(r);
    const grid = this._gridPitch;
    return {
      x: clampCanvasR(snapToGrid(center[0], grid)),
      y: clampCanvasR(snapToGrid(center[1], grid)),
    };
  }

  /** Room-name labels are dragged exactly like device icons (same layout store). */
  private _labelDown(ev: PointerEvent, r: RoomCfg, spaceId: string): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._labelDown(ev, r, spaceId);
  }

  private _labelMove(ev: PointerEvent, r: RoomCfg, spaceId: string): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._labelMove(ev, r, spaceId);
  }

  private _labelUp(r: RoomCfg, ev?: PointerEvent): void {
    if (!this._editorRuntime) return;
    return this._editorRuntimeOrThrow()._labelUp(r, ev);
  }

  /** Saved room-card scale (layout key rl_<roomId>, field k), clamped 0.5..3. */
  private _labelScale(r: RoomCfg): number {
    const scale = (this._layout['rl_' + (r.id || '')] as any)?.k;
    return typeof scale === 'number' && Number.isFinite(scale)
      ? Math.min(3, Math.max(0.5, scale)) : 1;
  }

  private _rlResizeDown(ev: PointerEvent, r: RoomCfg, spaceId: string): void {
    return this._editorRuntimeOrThrow()._rlResizeDown(ev, r, spaceId);
  }

  private _rlResizeMove(ev: PointerEvent): void {
    return this._editorRuntimeOrThrow()._rlResizeMove(ev);
  }

  private _rlResizeUp(ev?: PointerEvent): void {
    return this._editorRuntimeOrThrow()._rlResizeUp(ev);
  }

  /** The room-settings button: detached from the (movable) label, always at
   *  the geometric CENTRE of the room, sized at 70% of a device icon and
   *  therefore zooming with the plan (owner's spec, 2026-07-29). */
  private _gearPtCache = new WeakMap<number[][], number[]>();

  private _renderRoomLabel(
    r: RoomCfg,
    space: SpaceModel,
    view: { x: number; y: number; w: number; h: number },
    disp: SpaceDisplay,
    isoPlacement?: IsoOverlayPlacement,
    shadow?: IsoFloorShadow,
    flatRotation?: PlanRotation,
  ): TemplateResult | typeof nothing {
    // audit/feedback: rooms without a name still need their gear in the Plan
    // editor — that is where you name them (field report, 2026-07-27)
    if (!r.name && !this._markup) return nothing;
    const p = this._labelPos(r, space.id);
    const point = isoPlacement ? isoPlacement.visualScene : [p.x, p.y];
    const [left, top] = flatRotation === undefined ? this._framePercent(point, view, !!isoPlacement)
      : framePercent([point[0], point[1]], view, flatRotation);
    const nameColor = this._roomDialog && this._roomEditId === r.id
      ? roomNameColorOf(disp.nameColor, { settings: { name_color: this._roomNameColor } })
      : roomNameColorOf(disp.nameColor, r);
    const op = nameColor.a;
    const k = this._labelScale(r);
    // Optional metrics row. Temperature/humidity and light sources may use an
    // explicit room_id even when this room has no HA Area. LQI remains area-only.
    const rows: TemplateResult[] = [];
    const shadowMetrics: string[] = [];
    const addMetric = (value: string, paint: TemplateResult) => {
      if (shadow) shadowMetrics.push(value);
      else rows.push(paint);
    };
    if (disp.labelTemp || disp.labelHum || disp.labelCo2 || (disp.labelLqi && r.area) || disp.labelLight) {
      if (disp.labelTemp) {
        const t = this._roomTemp(r);
        if (t != null) addMetric(`${t}°`, html`<span class="rlm"><ha-icon icon="mdi:thermometer"></ha-icon>${t}°</span>`);
      }
      if (disp.labelHum) {
        const hm = this._roomHum(r);
        if (hm != null) addMetric(`${hm}%`, html`<span class="rlm"><ha-icon icon="mdi:water-percent"></ha-icon>${hm}%</span>`);
      }
      if (disp.labelCo2) {
        const co2 = this._roomCo2(r);
        if (co2 !== null) addMetric(roomCo2Text(co2), html`<span class="rlm"
          aria-label=${this._t('roomcard.co2_label', { value: co2 })}
          ><ha-icon icon="mdi:molecule-co2"></ha-icon>${roomCo2Text(co2)}</span>`);
      }
      if (disp.labelLqi && r.area) {
        const l = this._roomLqi(r.area);
        if (l != null) addMetric(String(l), html`<span class="rlm"><ha-icon icon="mdi:zigbee"></ha-icon>${l}</span>`);
      }
      if (disp.labelLight) {
        const ls = resolvedLightStats(resolvedLightSources(
          this._renderPlanHass, this._renderDevices, r, this._virtualLights,
        ));
        if (ls) {
          const txt = ls.on === 0
            ? this._t('roomcard.light_off')
            : ls.on === ls.total
              ? this._t('roomcard.light_on')
              : this._t('roomcard.light_partial', { on: ls.on, total: ls.total });
          addMetric(txt, html`<span class="rlm ${ls.on ? 'lit' : ''}"><ha-icon icon=${ls.on ? 'mdi:lightbulb-on' : 'mdi:lightbulb-outline'}></ha-icon>${txt}</span>`);
        }
      }
    }
    // Plan keeps the same name-row geometry as the other modes, but the Area
    // icon remains part of the draggable label instead of becoming a link.
    const areaAffordance = roomAreaAffordance({ admin: this.hass?.user?.is_admin === true,
      writer: this._canEdit, kiosk: this._kiosk, plan: this._markup, view: this._mode === 'view' });
    const showAreaLink = this.planHost.capabilities.haAreas && !!r.area && areaAffordance.visible;
    const areaLinkInteractive = areaAffordance.interactive;
    const separateAreaAction = showAreaLink && areaLinkInteractive;
    const areaName = r.area && this.hass?.areas?.[r.area]?.name || r.name || r.area || '';
    const labelGeometry = `left:${left}%;top:${top}%;--rl-scale:${k};--rl-space:${disp.cardNameScale};--rl-name:${clampScale(r.settings?.name_scale)};--rl-meta:${clampScale(r.settings?.label_scale) * disp.cardLabelScale / disp.cardNameScale}`;
    if (shadow) {
      if (!r.name) return nothing;
      const font = shadow.diameter * k * this._effectiveKioskScale.font;
      const anchor = isoPlacement || { floorScene: turnPoint([p.x, p.y], this._rotation) };
      return renderIsoLabelFloorShadow(r.id || r.name, anchor, shadow.camera, r.name, shadowMetrics,
        font * disp.cardNameScale * clampScale(r.settings?.name_scale),
        font * .75 * disp.cardLabelScale * clampScale(r.settings?.label_scale), op);
    }
    let worldAnchor: string | typeof nothing = nothing;
    if (isoPlacement) {
      const dialog = this._spaceDialog;
      const override = dialog?.mode === 'edit' && dialog.spaceId === space.id
        ? dialog.roomLabelHeightCm : roomLabelHeightOverrideCm(this._curSpaceCfg?.settings);
      const height = (override ?? DEFAULT_ROOM_LABEL_HEIGHT_CM) * CANONICAL_VIEW_BASIS.sceneUnitsPerCm;
      worldAnchor = `${p.x},${p.y},${height}`;
    }
    return html`<div class="roomlabel ${rows.length ? 'card' : ''}"
      ?data-room-picked=${!!r.id && this._editorRuntime?.properties.roomSelection?.label && this._editorRuntime.properties.roomSelection?.id === r.id}
      data-hp="room-label" data-id=${r.id || nothing} data-area=${r.area || nothing}
      data-hp-iso-overlay-kind=${isoPlacement?.plane === 'raised' ? 'room-label' : nothing}
      data-hp-iso-raised=${isoPlacement?.plane === 'raised' ? 'true' : nothing}
      data-hp-iso-nudged=${isoPlacement?.plane === 'raised' ? 'false' : nothing}
      data-hp-iso-floor=${isoPlacement ? `${isoPlacement.floorScene[0]},${isoPlacement.floorScene[1]}` : nothing}
      data-hp-world=${worldAnchor}
      data-hp-iso-visual=${isoPlacement ? `${point[0]},${point[1]}` : nothing}
      role=${this._mode === 'view' && !separateAreaAction ? 'button' : nothing}
      tabindex=${this._mode === 'view' && !separateAreaAction ? '0' : nothing}
      aria-label=${this._mode === 'view' && !separateAreaAction ? this._t('room.fit_action', { name: r.name || '' }) : nothing}
      style="${labelGeometry};color:${nameColor.c};opacity:${op};${isoPlacement?.localPlaneStyles ?? ''}"
      @keydown=${this._mode === 'view' && !separateAreaAction && r.id
        ? (e: KeyboardEvent) => this._roomLabelKey(e, r.id!) : nothing}
      @pointerdown=${this._markup
        ? (e: PointerEvent) => this._labelDown(e, r, space.id) : nothing}
      @pointermove=${this._markup
        ? (e: PointerEvent) => this._labelMove(e, r, space.id) : nothing}
      @pointerup=${this._markup ? (e: PointerEvent) => this._labelUp(r, e) : nothing}
      @pointercancel=${this._markup ? (e: PointerEvent) => this._labelUp(r, e) : nothing}
      @lostpointercapture=${this._markup ? (e: PointerEvent) => this._labelUp(r, e) : nothing}
    ><span class="rlname"><span class="rlfit"
        data-id=${separateAreaAction && r.id ? r.id : nothing}
        role=${separateAreaAction ? 'button' : nothing}
        tabindex=${separateAreaAction ? '0' : nothing}
        aria-label=${separateAreaAction ? this._t('room.fit_action', { name: r.name || '' }) : nothing}
        @keydown=${separateAreaAction && r.id ? (e: KeyboardEvent) => this._roomLabelKey(e, r.id!) : nothing}
      >${r.name || (this._markup ? this._t('room.unnamed') : '')}</span>${showAreaLink
        ? separateAreaAction
          ? html`<button type="button" class="rlgo rlarea" data-hp="room-area-link"
              aria-label=${this._t('room.open_area_named', { name: areaName })}
              title=${this._t('room.open_area')}
              @click=${(e: Event) => { e.stopPropagation(); this._clickRoom(r); }}
              @keydown=${(e: KeyboardEvent) => e.stopPropagation()}
              @keyup=${(e: KeyboardEvent) => e.stopPropagation()}
              @dblclick=${(e: Event) => e.stopPropagation()}
              @pointerdown=${(e: Event) => e.stopPropagation()}
            ><ha-icon icon="mdi:open-in-new"></ha-icon></button>`
          : html`<ha-icon class="rlgo" icon="mdi:open-in-new"></ha-icon>`
        : nothing}</span>
      ${rows.length ? html`<span class="rlmetrics">${rows}</span>` : nothing}
      ${this._planSceneRetained && this._canEdit && !this._kiosk
        ? ['tl', 'tr', 'bl', 'br'].map(
            (c) => html`<span class="rlhandle ${c}"
              @pointerdown=${(e: PointerEvent) => this._rlResizeDown(e, r, space.id)}
              @pointermove=${(e: PointerEvent) => this._rlResizeMove(e)}
              @pointerup=${(e: PointerEvent) => this._rlResizeUp(e)}
              @pointercancel=${(e: PointerEvent) => this._rlResizeUp(e)}
              @lostpointercapture=${(e: PointerEvent) => this._rlResizeUp(e)}></span>`,
          )
        : nothing}
    </div>`;
  }
  /** Pointer-owned HTML painted by the live child renderer, outside the host Lit tree. */
  public _renderLiveEditorMeasurements(value: unknown): TemplateResult | typeof nothing {
    const view = value as { x: number; y: number; w: number; h: number };
    const decorMeasure = this._decorMeasure, bdLive = this._editorRuntime?.backdropGesture.live,
      furnLive = this._editorRuntime?._furnLive() ?? null;
    return html`
      ${this._editorRuntime?.wallDimensions.render(view)??nothing}
      ${this._measureAnchor
        ? html`<div class="measurelayer" data-hp-live-layer="camera">${this._renderMeasureLabel(view)}</div>`
        : nothing}
      ${this._resize?.liveLabels
        ? html`<div class="measurelayer" data-hp-live-layer="camera">${this._resize.liveLabels.map((l) => html`<div
            class="measurelabel ${l.kind === 'area' ? 'rszarea' : 'rszlength'}"
            data-hp=${l.kind === 'area' ? 'resize-area-label' : 'resize-length-label'} data-room=${l.kind === 'area' ? l.roomId : nothing} data-side=${l.kind === 'area' ? l.placement.side : nothing}
            style="${this._frameStyle([l.x, l.y], view)};${l.kind === 'area'
              ? `--rsz-label-x:${l.placement.offsetXPx.toFixed(2)}px;--rsz-label-y:${l.placement.offsetYPx.toFixed(2)}px;--rsz-label-tangent:${l.placement.tangentOffsetPx.toFixed(2)}px`
              : ''}">${l.text}</div>`)}</div>`
        : nothing}
      ${decorMeasure
        ? html`<div class="measurelayer" data-hp-live-layer="camera"><div class="measurelabel dmeasure ${decorMeasure.on45 ? 'on45' : ''}"
            style="${this._frameStyle([decorMeasure.x, decorMeasure.y], view)}">${decorMeasure.text}</div></div>`
        : nothing}
      ${furnLive
        ? html`<div class="measurelayer" data-hp-live-layer="camera">${furnLive.map((l) => html`<div class="measurelabel furnmeasure"
            style="${this._frameStyle([l.x, l.y], view)}">${l.text}</div>`)}</div>`
        : nothing}
      ${bdLive
        ? html`<div class="measurelayer" data-hp-live-layer="camera"><div class="measurelabel bdmeasure"
            style="${this._frameStyle([bdLive.x, bdLive.y], view)}">${bdLive.text}</div></div>`
        : nothing}
    `;
  }

  /** Where the live measurement starts: the last outline point, or the first split point. */
  private get _measureAnchor(): number[] | null {
    if (!this._markup || !this._cursorPt) return null;
    if (this._tool === 'draw' && this._path.length && !this._contourClosed)
      return this._path[this._path.length - 1];
    if (this._tool === 'split' && this._splitSel?.pts?.length)
      return this._splitSel.pts[this._splitSel.pts.length - 1];
    return null;
  }

  /** Length badge that follows the cursor while drawing a segment or a cut. */
  private _renderMeasureLabel(view: { x: number; y: number; w: number; h: number }): TemplateResult {
    const a = this._measureAnchor!;
    const b = this._cursorPt!;
    const [left, top] = this._framePercent(b, view);
    // angle badge: length · angle, both green when the angle is a 45° multiple
    const deg = segmentAngle(a, b);
    const shown = Math.round(deg * 10) / 10;
    const on45 = isExact45Vector(a, b, this._gridPitch * 0.0002);
    return html`<div class="measurelabel ${on45 ? 'on45' : ''}" style="left:${left}%;top:${top}%">
      ${this._tool==='draw'?'':`${this._fmtLen(a,b)} · `}${shown}°</div>`;
  }

  /**
   * Live size badge for the shape being drawn in the BACKGROUND (decor)
   * editor — owner 2026-08-04: «в редакторе подложки у линий писать длину,
   * как при рисовании комнат в редакторе плана».
   *
   * Lines retain only the native angle/45° badge here; their physical length
   * is painted by the shared screen-space dimension layer (#1398). The
   * only difference is WHERE it sits: a wall badge follows the cursor
   * because the cursor is the wall's free end, while a decor line is pulled
   * out by both ends at once, so its angle badge rides the MIDDLE of the segment
   * (owner: «плашка на середине линии»).
   *
   * Rectangles report «W × H» plus area; ellipses report one radius for a
   * circle or both radii otherwise. A draft that has not moved yet (the
   * pointerdown before the drag) shows nothing — a «0» badge under the cursor
   * is noise, not a measurement.
   */
  private get _decorMeasure(): { x: number; y: number; text: string; on45: boolean } | null {
    const d = this._decorDraft;
    if (!d || this._mode !== 'decor') return null;
    const [ax, ay] = d.a;
    const [bx, by] = d.b;
    if (Math.abs(ax - bx) < 1e-6 && Math.abs(ay - by) < 1e-6) return null;
    const x = (ax + bx) / 2;
    const y = (ay + by) / 2;
    if (d.kind === 'line') {
      const deg = segmentAngle(d.a, d.b);
      return { x, y, on45: is45(deg),
        text: `${Math.round(deg * 10) / 10}°` };
    }
    const wText = this._fmtLen([ax, ay], [bx, ay]);
    const hText = this._fmtLen([bx, ay], [bx, by]);
    if (d.kind === 'ellipse') {
      const rx = this._fmtLen([0, 0], [Math.abs(bx - ax) / 2, 0]);
      const ry = this._fmtLen([0, 0], [0, Math.abs(by - ay) / 2]);
      const circle = Math.abs(Math.abs(bx - ax) - Math.abs(by - ay)) < 1e-6;
      return { x, y, on45: false, text: circle ? `R ${rx}` : `Rx ${rx} × Ry ${ry}` };
    }
    const area = renderAreaToM2(Math.abs((bx - ax) * (by - ay)));
    return { x, y, on45: false,
      text: `${wText} × ${hText} · ${formatArea(area, this._imperial)}` };
  }

  // ================= alignment guides (smart guides) =================

  /** The point being drawn/dragged right now, or null (per editor context). */
  private get _alignPoint(): number[] | null {
    return this._modeEditor?.alignPoint ?? null;
  }

  /** Alignment candidates for the current context (owner's matrix). */
  private _alignCandidates(): number[][] {
    return this._editorRuntimeOrThrow()._alignCandidates();
  }

  // #521: soft, because the live gesture painter calls this too — an exception
  // inside a `requestAnimationFrame` paint would take the gesture with it.
  private _renderAlignGuides(): TemplateResult | typeof nothing {
    return this._editorRuntime?._renderAlignGuides() ?? nothing;
  }

  /** Perpendicular dashed tick through the wall's center while a dragged opening
   * sits exactly in the middle — same look as the alignment guides. Length is
   * about the wall stroke (2.5) × 6 to each side. */
  private _renderOpeningCenterTick(gd: { x: number; y: number; angle: number }): TemplateResult {
    return this._editorRuntimeOrThrow()._renderOpeningCenterTick(gd);
  }

  private _roomCenter(r: RoomCfg): number[] {
    if (r.poly) {
      const n = r.poly.length;
      return [r.poly.reduce((a, p) => a + p[0], 0) / n, r.poly.reduce((a, p) => a + p[1], 0) / n];
    }
    return [r.x! + r.w! / 2, r.y! + Math.min(r.w!, r.h!) * 0.1];
  }

  /** Live state of an opening's contact, 0..1 drawn amount. */
  private _openingAmt(o: OpeningCfg): number {
    return resolvedOpeningAmount(o, eid => this._renderOpeningEntityAvailable(eid)
      ? this._renderPlanHass.states[eid] : null);
  }

  /** Drawn leaves and optical barriers consume the same authoritative state. */
  private _openingAmtForProjection(opening: OpeningCfg, _projection: 'iso' | 'flat'): number {
    return this._openingAmt(opening);
  }

  /** Deleted bindings are unavailable to every plan-level consumer. */
  private _planEntityAvailable(eid: string | null | undefined): boolean {
    if (!eid) return false;
    if (isRemovedPlanEntity(this._fullRegistryHass, eid, removedPlanBindings(this._markers))) return false;
    return this._bindingStatus('entity:' + eid).kind === 'active';
  }

  /** Availability from the same immutable projection as the painted frame. */
  private _renderEntityAvailable(eid: string | null | undefined): boolean {
    if (!eid) return false;
    if (isRemovedPlanEntity(this._renderPlanHass, eid, removedPlanBindings(this._markers))) return false;
    return !!this._renderPlanHass.entities?.[eid] && !!this._renderPlanHass.states?.[eid];
  }

  /** Exact opening references ignore marker tombstones but keep HA status. */
  private _openingEntityAvailable(eid: string | null | undefined): boolean {
    return openingEntityAvailable(this._planHass, eid, this._haRegistry);
  }

  /** Opening availability from the same immutable projection as the frame. */
  private _renderOpeningEntityAvailable(eid: string | null | undefined): boolean {
    return renderOpeningEntityAvailable(this._renderPlanHass, eid);
  }

  /**
   * Architectural openings, drawn in plan (SVG) coordinates so they scale and
   * pan with the plan. A passage deliberately contributes no visible symbol;
   * its editor hitbox is still supplied by the shared metrics below.
   */
  private _renderOpeningPlacementPreview(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderOpeningPlacementPreview();
  }

  private get _selectedPlanOpeningId(): string | undefined {
    return this._markup && this._tool === 'select' ? this._editorRuntime?.properties.selectedOpening?.id : undefined;
  }

  private _renderOpenings(disp: SpaceDisplay, onlyIds?: readonly string[], interactive = true, staticOnly = false): TemplateResult {
    const selectedId = interactive ? this._selectedPlanOpeningId : undefined;
    const items = this._openingsR.filter(item => (!onlyIds || onlyIds.includes(item.id)) && (!staticOnly || !item.orphanReason));
    if (!items.length) return svg``;
    const space = this._spaceModel();
    if (!space) return svg``;
    const base = disp.color;
    const walls = this._spaceWalls;
    const openCuts = this._openCuts();
    const openingWallIndex = this._openingWallIndexFor(space, openCuts).value;
    return svg`<g class="openinglayer">${keyed(space.id, repeat(items, (o) => o.id, (o) => {
      if (o.orphanReason) return svg`<g class="opening orphan" data-hp="opening-orphan"
        data-id=${o.id} role="button" tabindex="0"
        aria-label=${this._t(!o.host ? 'opening.wall_orphan' : 'opening.partition_orphan')}
        transform="translate(${o.rx} ${o.ry})"
        @click=${(event: MouseEvent) => { event.stopPropagation();
          const properties = this._editorRuntime?.properties;
          if (this._mode === 'plan' && this._tool === 'select' && properties) {
            if (properties.select('opening', o.id) && event.detail >= 2) this._editOpening(o);
          } else this._editOpening(o);
        }}>
        <circle r=${this._gridPitch * 2.75 * CANONICAL_VIEW_BASIS.canonicalToScene}></circle>
        <text text-anchor="middle" dominant-baseline="central">!</text>
      </g>`;
      const amt = staticOnly ? resolvedOpeningAmount(o, () => null) : this._openingAmt(o);
      const active = !staticOnly && amt > 0 && !!o.contact && this._renderOpeningEntityAvailable(o.contact);
      const tone = active ? 'var(--hp-open)' : base;
      // A normal door/window uses the selected room-side face. A gate's
      // architectural symbol sits and opens on the opposite (exterior) face;
      // flip_v still lets the user reverse that side where a shared wall makes
      // "outside" inherently ambiguous.
      const faceFlipV = o.type === 'gate' ? !o.flip_v : o.flip_v;
      // Resolve the side even with zero-thickness walls for gates, while
      // preserving the cheap classic path for ordinary line-plan openings.
      const face = o.partitionHost || walls.length || o.type === 'gate'
        ? this._openingFace(o, openingWallIndex, !!faceFlipV)
        : { ox: 0, oy: 0, cm: 0, side: -1 as -1 | 1 };
      const visibleSpec: OpeningVisibleSpec = {
        type: o.type,
        visual: resolveOpeningVisual(o, eid => !staticOnly && this._renderOpeningEntityAvailable(eid)
          ? this._renderPlanHass.states[eid] : null, amt),
        handleSides: openingWindowHandleSides(o, space.rooms, face.cm),
        length: o.rlen,
        angle: o.angle,
        amount: amt,
        flipH: !!o.flip_h,
        flipV: !!o.flip_v,
        base,
        tone,
        sensorActive: active,
        sensorDriven: !staticOnly && !!o.contact,
        swingDepth: openingSwingDepth(o, openingWallIndex),
        face,
      };
      const { half, outlineHalf, hitHalf } = openingVisibleMetrics(visibleSpec);
      const outlinePad = 50;
      const hitPad = 60;
      return svg`<g class="opening" data-hp="opening" data-id="${o.id}" data-kind="${o.type}"
        ?data-opening-selected=${o.id === selectedId}
        transform="translate(${o.rx} ${o.ry}) rotate(${o.angle})">
        ${renderOpeningVisibleGeometry(visibleSpec)}
        <rect class="op-outline" x="${-half - outlinePad}" y="${-outlineHalf}"
          width="${o.rlen + outlinePad * 2}" height="${outlineHalf * 2}"
          rx="${30}"></rect>
        ${interactive ? svg`<rect class="op-hit" x="${-half - hitPad}" y="${-hitHalf}"
          width="${o.rlen + hitPad * 2}" height="${hitHalf * 2}"
          @click=${(e: MouseEvent) => this._opClick(e, o)}
          @pointerdown=${(e: PointerEvent) => this._opPointerDown(e, o)}
          @pointermove=${(e: PointerEvent) => this._opPointerMove(e, o)}
          @pointerup=${(e: PointerEvent) => this._opPointerUp(e, o)}
          @pointercancel=${(e: PointerEvent) => this._opPointerUp(e, o)}></rect>` : nothing}
      </g>`;
    }))}</g>`;
  }

  /** Padlock badges for door-like openings with a lock entity. */
  private _renderOpeningLocks(
    view: { x: number; y: number; w: number; h: number },
    isoPlacements?: ReadonlyMap<string, IsoOverlayPlacement>,
    shadow?: IsoFloorShadow,
    flatRotation?: PlanRotation,
  ): TemplateResult {
    if (this._editorSessions.scene) return html``;
    const items = this._openingsR.filter(
      (o) => !o.orphanReason && (o.type === 'door' || o.type === 'gate')
        && o.lock && this._renderOpeningEntityAvailable(o.lock),
    );
    if (!items.length) return html``;
    const space = this._spaceModel();
    if (!space) return html``;
    const openCuts = this._openCuts();
    const openingWallIndex = this._openingWallIndexFor(space, openCuts).value;
    return html`${items.map((o) => {
      const st = this._renderPlanHass.states[o.lock!]?.state;
      const locked = st === 'locked';
      const known = locked || ['unlocked', 'open', 'opening', 'unlocking', 'locking'].includes(String(st));
      const gateFace = o.type === 'gate'
        ? this._openingFace(o, openingWallIndex, !o.flip_v)
        : null;
      const floorAnchor = openingLockFloorPlacement({
        x: o.rx,
        y: o.ry,
        angle: o.angle,
        flipV: !!o.flip_v,
        gateFace,
      })[0];
      const isoPlacement = isoPlacements?.get(String(o.id));
      const point = isoPlacement
        ? isoPlacement.visualScene
        : floorAnchor;
      const [left, top] = flatRotation === undefined ? this._framePercent(point, view, !!isoPlacement)
        : framePercent([point[0], point[1]], view, flatRotation);
      const lockState = `${locked ? 'locked' : known ? 'unlocked' : 'unknown'} ${this._isoLightFloors?.has(isoPlacement?.owner?.id ?? '') ? 'iso-floor-light' : ''}`;
      const nativeSize = isoPlacement?.deviceSize === undefined ? ''
        : `;--oplock-core-size:calc(var(--device-base-size, 2.25cqw) * ${OPENING_LOCK_DIAMETER_RATIO});--oplock-size:calc(var(--oplock-core-size) * ${OPENING_LOCK_OUTLINE_RATIO})`;
      if (shadow) return isoPlacement?.occluded ? nothing : renderIsoMarkerFloorShadow(
        String(o.id), 'opening-lock', isoPlacement || { floorScene: turnPoint(floorAnchor, this._rotation) }, shadow,
      );
      return html`<div class="oplock ${deviceThemeClass(this._renderPlanHass)} ${lockState}"
        data-opening-id=${o.id}
        role=${this._mode === 'view' ? 'button' : nothing}
        tabindex=${this._mode === 'view' ? '0' : nothing}
        aria-label=${this._mode === 'view' ? this._t('opening.lock_info_label') : nothing}
        data-hp-iso-occluded=${isoPlacement?.occluded ? 'true' : nothing}
        data-hp-iso-overlay-kind=${isoPlacement?.plane === 'raised' ? 'opening-lock' : nothing}
        data-hp-iso-raised=${isoPlacement?.plane === 'raised' ? 'true' : nothing}
        data-hp-iso-nudged=${isoPlacement?.plane === 'raised' ? 'false' : nothing}
        data-hp-iso-floor=${isoPlacement ? `${isoPlacement.floorScene[0]},${isoPlacement.floorScene[1]}` : nothing}
        data-hp-world=${isoPlacement ? `${isoPlacement.floorAnchor[0]},${isoPlacement.floorAnchor[1]},${this._plan3dPresentation?.sectionHeight??0}` : nothing}
        data-hp-iso-visual=${isoPlacement ? `${point[0]},${point[1]}` : nothing}
        style="left:${left}%;top:${top}%;${isoPlacement?.localPlaneStyles ?? ''}${nativeSize}"
        @click=${(e: MouseEvent) => {
          if (this._mode !== 'view') return;
          e.stopPropagation();
          // Native pointer hits are resolved against the painted 3D frame.
          // Keep the DOM action for accessibility and the flat/fallback badge.
          if ((e.detail && (e.currentTarget as Element).hasAttribute('data-hp-3d-native')) || this._suppressClick) return;
          this._openOpeningInfo(o);
        }}
        @keydown=${(e: KeyboardEvent) => {
          if (this._mode !== 'view' || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault(); e.stopPropagation();
          this._openOpeningInfo(o);
        }}>
        ${ISO_LAB_FLOOR_MARKERS && isoPlacement ? renderIsoMarkerGlass(
          isoLockGlass(isoFloorMatrix(isoCameraFor(this._rotation))),'-50.75 -50.75 101.5 101.5') : nothing}
        <span class="oplock-shell" aria-hidden="true">
          <span class="oplock-core">
            <ha-icon icon="${locked ? 'mdi:lock' : known ? 'mdi:lock-open-variant' : 'mdi:lock-question'}"></ha-icon>
          </span>
        </span>
      </div>`;
    })}`;
  }

  private _openOpeningInfo(opening: RenderOpening): void {
    this._openingInfoSpace = this._space;
    this._openingInfo = opening;
  }

  /**
   * Explicit lock/unlock from the opening info card. This does NOT violate the
   * "locks never toggle from the plan" rule: that rule guards against ACCIDENTAL
   * taps on plan icons; here the user has opened the info card and pressed a
   * clearly labeled action button — same interaction contract as HA's more-info.
   */
  private _syncOpeningInfo(): void {
    const before = this._openingInfo;
    const current = before && this._openingInfoSpace ? currentOpeningContext(this._curSpaceCfg, {
      spaceId: this._openingInfoSpace, openingId: before.id,
    }) : null;
    const eligible = current && openingInfoEligible(current) ? current : null;
    if ((!before || !eligible || !openingBindingsEqual(before, eligible)) && this._dangerConfirm?.request.key === 'unlock') this._cancelDangerConfirm();
    this._openingInfo = eligible;
    if (!eligible) this._openingInfoSpace = null;
  }

  private async _lockAction(entityId: string, action: 'lock' | 'unlock'): Promise<void> {
    if (!this.planHost.capabilities.deviceServices) return;
    const authority = this.planHost.authorityKey, revision = this.planHost.writeAuthorityRevision;
    // THE ONLY sanctioned lock actuation surface (review CR-1, 2026-07-27).
    // The invariant is "no lock or alarm panel is ever actuated by a TAP on the
    // plan" — icons, badges, controls[] and the device card all refuse. This
    // button is a deliberate, labeled control inside an opened card, the same
    // contract as Home Assistant's own more-info dialog. Unlocking additionally
    // asks for confirmation; locking does not (locking is never destructive).
    const context = this._openingInfo && this._openingInfoSpace
      ? { spaceId: this._openingInfoSpace, id: this._openingInfo.id } : null;
    const currentTarget = (): boolean => {
      if (this.planHost.authorityKey !== authority || this.planHost.writeAuthorityRevision !== revision) return false;
      if (openingActionTargetCurrent(this._curSpaceCfg, this._space, context,
        this._openingInfo?.id, entityId)) return true;
      this._openingInfo = null; this._openingInfoSpace = null;
      this._cancelDangerConfirm(); this._showToast(this._t('toast.tap_target_changed'), 'toast.tap_target_changed');
      return false;
    };
    if (!currentTarget() || !this._openingEntityAvailable(entityId)) return;
    if (action === 'unlock') {
      const name = this.hass?.states?.[entityId]?.attributes?.friendly_name || entityId;
      const accepted = await this._confirmDanger({
        key: 'unlock',
        kind: 'warning',
        title: this._t('confirm.unlock_title'),
        message: this._t('confirm.unlock_body'),
        objectName: name,
        confirmLabel: this._t('opening.unlock_action'),
        cancelLabel: this._t('btn.cancel'),
      });
      if (!accepted || !this.planHost.capabilities.deviceServices || !currentTarget() || !this._openingEntityAvailable(entityId)
        || this.hass?.states?.[entityId]?.state !== 'locked') return;
    }
    try { await this.planHost.deviceServices?.call('lock', action, { entity_id: entityId }); }
    catch (error) {
      if (this.planHost.authorityKey === authority && this.planHost.writeAuthorityRevision === revision)
        this._showToast(this._t('toast.error', { err: this._errText(error) }), 'toast.error');
    }
  }

  private _renderOpeningInfoCard(): TemplateResult {
    ensureFormKitStyles(this);
    ensureCompactDialogStyles(this);
    const o = this._openingInfo!;
    // A legacy/future writer may have left door bindings on a passage. They
    // remain readable for lossless round-trip, but are inert on every surface.
    const contact = o.type !== 'passage' && o.contact
      && this._openingEntityAvailable(o.contact) ? o.contact : null;
    const lock = (o.type === 'door' || o.type === 'gate') && o.lock
      && this._openingEntityAvailable(o.lock) ? o.lock : null;
    const cSt = contact ? this.planHost.environment.states[contact]?.state : null;
    const amt = this._openingAmt(o);
    const lSt = lock ? this.planHost.environment.states[lock]?.state : null;
    const titleKey = o.type === 'door' ? 'opening.door'
      : o.type === 'gate' ? 'opening.gate'
        : o.type === 'passage' ? 'opening.passage' : 'opening.window';
    const names = openingInfoNames(o, this.hass?.states, this._curSpaceCfg?.title);
    const distinctNames = names.contactName && names.lockName && names.contactName !== names.lockName;
    const title = names.name ? this._t('opening.info_named', { kind: this._t(titleKey), name: names.name }) : this._t(titleKey);
    const openingIcon = o.type === 'door' ? 'mdi:door'
      : o.type === 'gate' ? 'mdi:gate'
        : o.type === 'passage' ? 'mdi:arch' : 'mdi:window-closed-variant';
    const contactIcon = o.type === 'gate'
      ? (amt > 0 ? 'mdi:gate-open' : 'mdi:gate')
      : (amt > 0 ? 'mdi:door-open' : 'mdi:door-closed');
    const row = (icon: string, label: string, value: string, cls = '') =>
      html`<div class="oprow hpf-reading-row"><ha-icon icon=${icon}></ha-icon><span class="hpf-reading-label">${label}</span><b class="hpf-reading-value hpf-state-${cls}">${value}</b></div>`;
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" .hass=${this._presentation} data-kind="opening"
      .title=${title} icon=${openingIcon} dismiss-on-scrim
      @hp-close=${() => (this._openingInfo = null)}>
        <div class="body">
          ${contact
            ? row(contactIcon,
                distinctNames ? this._t('opening.contact_named', { name: names.contactName! }) : this._t('opening.contact_label'),
                cSt === 'unavailable' || cSt == null
                  ? this._t('opening.state_unknown')
                  : this._t(amt > 0 ? 'opening.open' : 'opening.closed'),
                amt > 0 ? 'warn' : 'ok')
            : nothing}
          ${lock
            ? row(lSt === 'locked' ? 'mdi:lock' : 'mdi:lock-open-variant',
                distinctNames ? this._t('opening.lock_named', { name: names.lockName! }) : this._t('opening.lock_label'),
                lSt === 'locked' ? this._t('opening.locked')
                  : ['unlocked', 'open'].includes(String(lSt)) ? this._t('opening.unlocked')
                  : this._t('opening.state_unknown'),
                lSt === 'locked' ? 'ok' : 'warn')
            : nothing}
          ${this.planHost.capabilities.deviceServices && lock && (lSt === 'locked' || ['unlocked', 'open'].includes(String(lSt)))
            ? html`<button
                class="btn hpf-action-fill lockact ${lSt === 'locked' ? 'danger' : ''}"
                @click=${() => this._lockAction(lock, lSt === 'locked' ? 'unlock' : 'lock')}>
                <ha-icon icon=${lSt === 'locked' ? 'mdi:lock-open-variant' : 'mdi:lock'}></ha-icon>
                ${this._t(lSt === 'locked' ? 'opening.unlock_action' : 'opening.lock_action')}
              </button>`
            : this.planHost.capabilities.deviceServices && lock && ['locking', 'unlocking'].includes(String(lSt))
              ? html`<button class="btn hpf-action-fill lockact" disabled>
                  <ha-icon icon="mdi:timer-sand"></ha-icon>${this._t('opening.lock_pending')}
                </button>`
              : nothing}
          ${!contact && !lock ? html`<p class="muted">${this._t('opening.no_entities')}</p>` : nothing}
          ${names.diagnostic ? html`<p class="muted">${names.diagnostic}</p>` : nothing}
        </div>
        <div class="row" slot="footer">
          <span class="spacer"></span>
          <button class="btn ghost" data-hp="dialog-cancel"
            @click=${() => (this._openingInfo = null)}>${this._t('btn.close')}</button>
        </div>
    </hp-dialog>`;
  }

  private _renderOpeningDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderOpeningDialog();
  }

  /** Adaptive grid density for the current view (docs/CANVAS.md §7):
   *  which multiple of the drawing pitch is still legible on screen, and
   *  which coarser one carries the accent dots. */
  private _gridLevels(): { fine: number; coarse: number } | null {
    return this._editorRuntimeOrThrow()._gridLevels();
  }

  private _renderMarkupDefs(_vb: number[]): TemplateResult {
    return this._editorRuntimeOrThrow()._renderMarkupDefs(_vb);
  }

  private _renderHiddenWallDiagnosticOverlay(warm = false): TemplateResult {
    return this._editorRuntimeOrThrow()._renderHiddenWallDiagnosticOverlay(warm);
  }

  private _renderPlanSnapOverlay(warm = false): TemplateResult {
    return this._editorRuntimeOrThrow()._renderPlanSnapOverlay(warm);
  }

  private _renderMarkupLayer(vb: number[]): TemplateResult {
    return this._editorRuntimeOrThrow()._renderMarkupLayer(vb);
  }

  /**
   * Axis and node ink of the active wall/room chain. Every click persists the
   * segment into `partitions`, whose opaque masonry paints ABOVE the markup
   * layer, so drawing this ink inside `_renderMarkupLayer` left already-placed
   * segments looking like bare walls (#307). The chain ink therefore paints in
   * its own layer after the wall bodies and before the snap overlay: yellow
   * "work in progress" styling stays distinct from finished walls, and the
   * snap geometry keeps excluding the active draft (no self-snapping).
   */
  private _renderActiveChainInk(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderActiveChainInk();
  }

  private _renderPartitionDeleteDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderPartitionDeleteDialog();
  }

  private _renderRoomDeleteDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderRoomDeleteDialog();
  }

  private _renderPhysicalDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderPhysicalDialog();
  }

  private _renderDeviceInbox(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderDeviceInbox();
  }

  /** Entities of a device worth CONTROLLING or reading, in a sensible order. */
  private _cardEntities(d: DevItem): { eid: string; kind: 'toggle' | 'value' | 'open' }[] {
    const h = this._planHass;
    const out: { eid: string; kind: 'toggle' | 'value' | 'open' }[] = [];
    const seen = new Set<string>();
    const push = (eid: string) => {
      if (!eid || seen.has(eid) || !h.states[eid]) return;
      const reg = h.entities[eid];
      if (reg?.entity_category === 'config' || reg?.entity_category === 'diagnostic') return;
      seen.add(eid);
      const dom = eid.split('.')[0];
      if (['light', 'switch', 'fan', 'humidifier', 'siren', 'input_boolean'].includes(dom))
        out.push({ eid, kind: 'toggle' });
      else if (['cover', 'valve', 'lock', 'climate', 'media_player', 'vacuum', 'water_heater'].includes(dom))
        out.push({ eid, kind: 'open' }); // needs the full more-info UI
      else if (['sensor', 'binary_sensor', 'number', 'select'].includes(dom))
        out.push({ eid, kind: 'value' });
    };
    for (const source of resolvedLightSources(h, this._displayDevices, null, this._virtualLights)) {
      if (source.device.id !== d.id) continue;
      for (const eid of [...source.serviceEids, ...source.stateEids]) push(eid);
    }
    if (d.primary) push(d.primary);
    for (const e of d.entities) push(e);
    return out.slice(0, 12);
  }

  /** The same safe action authority as a marker, with only the selected row as target. */
  private _cardToggle(eid: string): void {
    if (!this.planHost.capabilities.deviceServices) return;
    const showToast = this._captureToast();
    if (this._mode !== 'view' || !this._infoCard) return;
    const context = { spaceId: this._space, id: this._infoCard.id };
    const device = currentMarkerActionDevice(this._devices, this._space, context);
    if (!device || !this._cardEntities(device).some((row) => row.eid === eid && row.kind === 'toggle')) return;
    const authority = this._configWriteContext.claim();
    const key = infoCardRowContextKey(device, this._cardEntities(device));
    const initial = resolveInfoRowToggleIntent(this._planHass, this._fullRegistryHass, eid);
    if (!initial.command) return;
    const execute = (): void => {
      const current = currentMarkerActionDevice(this._devices, this._space, context);
      if (this._mode !== 'view' || !this.isConnected || !this._configWriteContext.current(authority, this.planHost)
          || !current || this._infoCard?.id !== context.id
          || infoCardRowContextKey(current, this._cardEntities(current)) !== key) {
        showToast(this._t('toast.tap_target_changed'), 'toast.tap_target_changed'); return;
      }
      const intent = resolveInfoRowToggleIntent(this._planHass, this._fullRegistryHass, eid);
      if (!intent.command || !sameToggleOperationTargets(initial, intent)) return;
      this._startDevicePressFeedback(current.id);
      if (!this.planHost.capabilities.deviceServices) return;
      this.planHost.deviceServices?.call(intent.command.domain, intent.command.service, intent.command.data)
        .catch((error: unknown) => showToast(this._t('toast.error', { err: this._errText(error) }), 'toast.error'));
    };
    if (infoCardTapConfirmationRequired(device)) {
      this._tapConfirm = {
        kind: 'toggle', text: this._t('confirm.tap_toggle', { name: toggleIntentName(initial) }),
        lines: this._toggleConfirmationLines(initial), initialIntent: initial,
        deviceId: device.id, exec: execute,
      };
    } else execute();
  }

  private _renderInfoCard(): TemplateResult {
    const d = this._infoCard!;
    const acceptedDevice = this._renderDevices.find(device => device.id === d.id) || d;
    const face = this._devicePresentation(acceptedDevice);
    // A static marker keeps its cheap neutral face; its open card resolves
    // details lazily against the same accepted state and registry snapshot.
    const presentation = face.display === 'static_icon'
      ? presentDevice(this as never, this._renderPlanHass, acceptedDevice, false, {
          sourceDetails: true, registryHass: this._renderPlanHass,
        }) : face;
    const st = d.primary ? this.hass.states[d.primary] : undefined;
    const stateTxt = st ? hassValue(this.hass, d.primary)?.text ?? st.state : null;
    const radar = isMarkerRadarV1(d.marker?.radar) ? d.marker.radar : null;
    const radarFrame = radar ? this._radarLive.frames.get(d.marker?.id || d.id) : null;
    const radarHealthKey = radar ? radarHealthI18nKey(radar, radarFrame?.health) : null;
    const controls = (d.controls ?? d.marker?.controls ?? [])
      .filter(isControllable).filter((eid) => this._planEntityAvailable(eid));
    return html`<hp-dialog .hass=${this._presentation} data-kind="info" class="ui-dialog" form-shell settings-layout compact
      .title=${d.name} .subtitle=${this._t('device.card_subtitle')} .icon=${d.icon} wide
      dismiss-on-scrim @hp-close=${this._closeInfoCard}>
        <div class="body hpf-form">
          ${renderDeviceIssues(presentation, key => this._t(key), eid => this._openMoreInfo(eid))}
          ${(() => {
            // Field feedback: on a wall tablet this card is for CONTROLLING the
            // home; model/links/manuals are reference material and belong below.
            const ents = this._cardEntities(d);
            if (!ents.length) return nothing;
            return html`<div class="entlist">
              ${ents.map(({ eid, kind }) => {
                const est = this.hass.states[eid];
                const name = this.hass.entities[eid]?.name
                  || est?.attributes?.friendly_name || eid;
                const val = est ? hassValue(this.hass, eid)?.text ?? est.state : '';
                const on = est?.state === 'on' || ['open', 'unlocked', 'playing', 'cleaning'].includes(est?.state);
                return html`<div class="entrow hpf-reading-entry hpf-reading-row ${on ? 'on' : ''}">
                  <ha-icon icon=${stateIcon(
                    iconFor(name, '', this._iconRules), eid.split('.')[0],
                    est?.attributes?.device_class, est?.state, false,
                  )}></ha-icon>
                  <span class="en hpf-reading-label">${name}</span>
                  ${kind === 'toggle' && this.planHost.capabilities.deviceServices
                    ? html`<button class="btn hpf-action-wide entbtn ${on ? 'on' : 'ghost'}"
                        @click=${() => this._cardToggle(eid)}>${val}</button>`
                    : kind === 'open'
                      ? html`<button class="btn hpf-action-wide entbtn ghost"
                          @click=${() => { this._closeInfoCard(); this._openMoreInfo(eid); }}>${val}</button>`
                      : html`<span class="ev hpf-reading-value">${val}</span>`}
                </div>`;
              })}
            </div>`;
          })()}
          ${d.model ? html`<div class="inforow hpf-row"><span class="k hpf-label">${this._t('info.model')}</span><span>${d.model}</span></div>` : nothing}
          ${stateTxt && !this._cardEntities(d).length
            ? html`<div class="inforow hpf-row"><span class="k hpf-label">${this._t('info.state')}</span><span>${stateTxt}</span></div>` : nothing}
          ${radarHealthKey
            ? html`<div class="inforow hpf-row"><span class="k hpf-label">${this._t('radar.health')}</span>
                <span>${this._t(radarHealthKey)}</span></div>`
            : nothing}
          ${safeUrl(d.link)
            ? html`<div class="inforow hpf-row"><span class="k hpf-label">${this._t('info.link')}</span>
                <a class="hpf-link" href="${safeUrl(d.link)}" target="_blank" rel="noreferrer noopener">${d.link}</a></div>`
            : nothing}
          ${d.description ? html`<div class="infodesc hpf-note">${d.description}</div>` : nothing}
          ${d.pdfs && d.pdfs.length
            ? html`<div class="inforow hpf-row"><span class="k hpf-label">${this._t('info.manuals')}</span><span class="pdflist">
                ${d.pdfs.map(
                  (p) => html`<a class="pdf hpf-link" href="${safeUrl(this._display(p.url)) || '#'}" target="_blank" rel="noreferrer noopener">
                    <ha-icon icon="mdi:file-pdf-box"></ha-icon>${p.name}</a>`,
                )}</span></div>`
            : nothing}
          ${controls.length
            ? html`<div class="inforow hpf-row"><span class="k hpf-label">${this._t('info.controls')}</span>
                <span class="ctrlstates">
                  ${controls.map((eid) => {
                    const cs = this.hass.states[eid];
                    const on = cs?.state === 'on';
                    return html`<span class="ctrlstate hpf-state-chip ${on ? 'on' : ''}">
                      <ha-icon icon=${on ? 'mdi:lightbulb-on' : 'mdi:lightbulb-outline'}></ha-icon>
                      ${cs?.attributes?.friendly_name || eid}</span>`;
                  })}
                </span></div>`
            : nothing}
          ${!d.model && !stateTxt && !radarHealthKey && !d.link && !d.description && !(d.pdfs && d.pdfs.length) && !controls.length
            ? html`<div class="infodesc hpf-note muted">${this._t('info.none')}</div>`
            : nothing}
        </div>
        <div class="row infofooter hpf-footer" slot="footer">
          ${deviceEditorAllowed(this._canEdit, this._kiosk) ? html`<button class="btn" @click=${() => { const dd = d; this._closeInfoCard(); this._openMarkerDialog(dd); }}>
            <ha-icon icon="mdi:pencil"></ha-icon>${this._t('btn.edit')}
          </button>` : nothing}
          ${d.primary || d.marker?.more_info_entity
            ? html`<button class="btn" @click=${() => { this._closeInfoCard(); this._openDeviceMoreInfo(d); }}>
                <ha-icon icon="mdi:open-in-new"></ha-icon>${this._t('btn.open_in_ha')}
              </button>`
            : nothing}
          <button class="btn ghost infofooter-close" data-hp="dialog-cancel"
            @click=${this._closeInfoCard}>${this._t('btn.close')}</button>
        </div>
    </hp-dialog>`;
  }

  /** Runtime device for the unsaved marker, built by the production pipeline. */
  private _markerPreviewDevice(d: NonNullable<HouseplanCard['_markerDialog']>): DevItem | null {
    return this._editorRuntimeOrThrow()._markerPreviewDevice(d);
  }

  /**
   * #357: toggle resolution belongs to the eager View card. The lazy split
   * #337 left these four methods delegating into the editor runtime, so a
   * plain tap on a cold tab (kiosk, fresh page) threw synchronously inside
   * the click handler until someone opened any editor surface. The resolver
   * chain is a pure eager module (device-toggle.ts) over card-owned state —
   * the editor runtime now delegates back here, not the other way round.
   */
  public _toggleIntent(
    device: DevItem,
    devices: readonly DevItem[] = this._displayDevices,
  ): ResolvedToggleIntent | null {
    return resolveToggleIntent({
      hass: this._planHass,
      registryHass: this._fullRegistryHass,
      devices,
      device,
      virtualLights: this._virtualLights,
    });
  }

  public _toggleStateText(entityId: string, fallback: string): string {
    const state = this._planHass?.states?.[entityId] || this.hass?.states?.[entityId];
    try {
      return state && typeof this.hass?.formatEntityState === 'function'
        ? this.hass.formatEntityState(state) : fallback;
    } catch {
      return fallback;
    }
  }

  /** Current-state copy is localized without teaching the dialog command semantics. */
  public _toggleConfirmationStateText(target: ResolvedToggleTarget): string {
    const raw = String(target.state || 'unknown');
    const formatted = target.entityId ? this._toggleStateText(target.entityId, raw) : raw;
    // Both sides are HA state tokens when HA has no translation: no locale rules.
    if (formatted.trim().toLowerCase() !== raw.trim().toLowerCase()) return formatted;
    const known: Partial<Record<string, I18nKey>> = {
      on: 'confirm.state_on',
      off: 'confirm.state_off',
      open: 'confirm.state_open',
      closed: 'confirm.state_closed',
      opening: 'confirm.state_opening',
      closing: 'confirm.state_closing',
      unknown: 'confirm.state_unknown',
    };
    const key = known[raw];
    if (key) return this._t(key);
    // A future integration-specific token stays honest and readable even in a
    // harness without HA's formatter; underscores are never exposed as UI.
    return raw.replaceAll('_', ' ').replaceAll('-', ' ');
  }

  /** Snapshot lines shown by Toggle confirmation; execution still re-resolves later. */
  public _toggleConfirmationLines(intent: ResolvedToggleIntent): string[] {
    const effectKeys: Record<Exclude<ToggleNextEffect, 'toggle'>, I18nKey> = {
      'turn-on': 'confirm.state_on',
      'turn-off': 'confirm.state_off',
      open: 'confirm.state_open',
      close: 'confirm.state_closed',
      stop: 'confirm.state_stopped',
    };
    return formatToggleConfirmation(intent, {
      state: (target) => this._toggleConfirmationStateText(target),
      current: (state) => this._t('confirm.current_state', { state }),
      expected: (state) => this._t('confirm.expected_state', { state }),
      groupCurrent: (on, total) => this._t('confirm.group_current', { on, total }),
      groupAllOn: () => this._t('confirm.group_all_on'),
      groupAllOff: () => this._t('confirm.group_all_off'),
      unavailable: (count) => this._t('confirm.unavailable_targets', { count }),
      effect: (effect) => this._t(effectKeys[effect]),
      expectedByHa: () => this._t('confirm.expected_by_ha'),
    });
  }

  private _effectiveMarkerTapAction(
    d: NonNullable<HouseplanCard['_markerDialog']>,
    preview = this._markerPreviewDevice(d),
  ): string {
    return this._editorRuntimeOrThrow()._effectiveMarkerTapAction(d, preview);
  }

  private _markerSpatialSource(d: NonNullable<HouseplanCard['_markerDialog']>) {
    return this._editorRuntimeOrThrow()._markerSpatialSource(d);
  }

  private _setMarkerLightRole(role: 'auto' | 'always' | 'never'): void {
    return this._editorRuntimeOrThrow()._setMarkerLightRole(role);
  }

  private _controlCandidates(d: NonNullable<HouseplanCard['_markerDialog']>): {
    value: string; label: string; sub: string; icon: string;
  }[] {
    return this._editorRuntimeOrThrow()._controlCandidates(d);
  }

  private _addControlRef(d: NonNullable<HouseplanCard['_markerDialog']>, ref: string): void {
    return this._editorRuntimeOrThrow()._addControlRef(d, ref);
  }

  /** Switch modes without losing manual drafts; entering a manual mode snapshots live values once. */
  private _setMarkerGlowMode(mode: 'auto' | 'color' | 'fixed'): void {
    return this._editorRuntimeOrThrow()._setMarkerGlowMode(mode);
  }

  private _renderMarkerDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderMarkerDialog();
  }

  private _renderSpaceDialog(): TemplateResult {
    if (this._onboardingRuntime && this._spaceDialog
        && this._spaceDialogUsesOnboardingRuntime(this._spaceDialog.mode)) {
      return this._onboardingRuntime._renderSpaceDialog();
    }
    return this._editorRuntimeOrThrow()._renderSpaceDialog();
  }

  private _renderMergeDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderMergeDialog();
  }

  private _renderRoomDialog(): TemplateResult {
    return this._editorRuntimeOrThrow()._renderRoomDialog();
  }

  static styles = [cardStyles, furnitureCatalogAboutStyles, firstPlanStyles, releaseNoticeStyles]; // #805: editor-only sheets come with the editor runtime (src/editor-style-adoption.ts)
}

bindEditorState(HouseplanCard, PlanEditorState, planReactiveState);
bindEditorState(HouseplanCard, DevicesEditorState, devicesReactiveState);
bindEditorState(HouseplanCard, DecorEditorState, decorReactiveState);

// The implementation has no entry registration/picker/banner side effects.
// HA and the isolated standalone composition root own their explicit entries.
export { CARD_VERSION };
