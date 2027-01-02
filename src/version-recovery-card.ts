import { planHostFrom, planHostOf, type PlanHostProvider } from './ha-plan-host';
/** Full-card adapter for the pure runtime-version controller (#462). */
import { html, nothing, type TemplateResult } from 'lit';
import type { AgentFloorController } from './agent-floor-controller';
import type { I18nKey } from './i18n';
import type { ServerConfig } from './types';
import {
  fetchAuthoritativeConfig,
  normalizeRuntimeVersion,
  VersionRecoveryController,
  type RuntimeBuildFacts,
  type VersionBannerNotice,
  type VersionReloadSafetySnapshot,
  type VersionRecoveryStorage,
} from './version-recovery';
import { DECOR_ASSETS_API_VERSION } from './decor-assets';
import { SUMMARY_PANEL_API_VERSION } from './summary-panel-api';
import {
  devBuildLabel,
  entryBuildLabel,
  knownFingerprint,
  type DevBuildLabel,
} from './build-identity';
import { ENTRY_BUILD_FINGERPRINT } from './editor-runtime-loader';
import { nonCarouselKiosk } from './kiosk-viewport-recovery';

interface PendingCollection { readonly size: number }
interface PendingDebounce { pending(): boolean }
interface VersionRecoveryContinuity {
  readonly hasCompleteFrame: boolean;
  readonly state: string;
  readonly overlayBlocksInteraction: boolean;
}

/** #836: the backend build as reported by config/get; null fields are unknown. */
export interface BackendBuildIdentity {
  readonly fingerprint: string | null;
  readonly build: DevBuildLabel | null;
}

export interface ConfigCapabilitiesCardPort extends PlanHostProvider {
  _haIntegrationVersion: string | null;
  _haBackendBuild?: BackendBuildIdentity | null;
  _haSupportApi: number | null;
  _haSupportPackageVersions?: readonly number[];
  _haDecorAssetsApi: number | null;
  _haSummaryPanelApi: number | null;
  _haExternalScreensApi?: number | null;
  _haExternalScreensEventsApi?: number | null;
  _haRadarStage1Api: number | null;
  _haWallNodeMoveApi?: number | null;
  _haWallNodeDeleteApi?: number | null;
  _haWallNodeMergeApi?: number | null;
  _haWallNodeAttachApi?: number | null;
  _haPlanGraphApi?: number | null;
  _haRoomLabelLayoutApi?: number | null;
  _haGraphChangeApi?: number | null;
  _haOpeningFeaturesApi?: number | null;
  _haSceneHeightsApi?: number | null;
  _haOpeningHeightDefaultsApi?: number | null;
  _haOpeningSpanHeightApi?: number | null;
  _haWallSegmentHeightApi?: number | null;
  _haHouseTransferApi?: number | null;
  readonly _agentFloor?: Pick<AgentFloorController, 'setCapabilities'>;
  _haFurnitureWorkstationApi?: number | null;
  _haCoordinateApi?: number | null;
  _haPlanLightingApi?: number | null;
  _haSurfaceFinishApi?: number | null;
  _haFinishAppearanceRecovery?: boolean;
  _haModelAssetsApi?: number | null;
  _haLightModelsApi?: number | null;
  _haVacuumDockRestartApi?: number | null;
  _haVacuumHistoryApi?: number | null;
  _haDeviceHistoryApi?: number | null;
  _syncVersionRecovery(): void;
}

/** Fields returned by houseplan/config/get and consumed by full-card flows. */
export interface AuthoritativeConfigResponse {
  readonly startup_floor_source?: unknown;
  readonly config?: ServerConfig | null;
  readonly rev?: number;
  readonly can_write?: boolean;
  readonly can_optimize_undo?: boolean;
  readonly undo_kind?: string | null;
  readonly integration_version?: unknown;
  readonly frontend_fingerprint?: unknown;
  readonly build?: unknown;
  readonly support_api?: unknown;
  readonly support_package_versions?: unknown;
  readonly decor_assets_api?: unknown;
  readonly coordinate_api?: unknown;
  readonly plan_lighting_api?: unknown;
  readonly surface_finish_api?: unknown;
  readonly finish_appearance_recovery?: unknown;
  readonly model_assets_api?: unknown;
  readonly light_models_api?: unknown;
  readonly summary_panel_api?: unknown;
  readonly external_screens_api?: unknown;
  readonly external_screens_events_api?: unknown;
  readonly radar_stage1_api?: unknown;
  readonly wall_node_move_api?: unknown;
  readonly wall_node_delete_api?: unknown;
  readonly wall_node_merge_api?: unknown;
  readonly wall_node_attach_api?: unknown;
  readonly plan_graph_api?: unknown;
  readonly room_label_layout_api?: unknown;
  readonly graph_change_api?: unknown;
  readonly opening_features_api?: unknown;
  readonly window_sections_api?: unknown;
  readonly scene_heights_api?: unknown;
  readonly opening_height_defaults_api?: unknown;
  readonly opening_span_height_api?: unknown;
  readonly wall_segment_height_api?: unknown;
  readonly house_transfer_api?: unknown;
  readonly furniture_workstation_api?: unknown;
  readonly furniture_tv_mount_api?: unknown;
  readonly vacuum_dock_restart_api?: unknown;
  readonly vacuum_history_api?: unknown;
  readonly device_history_api?: unknown;
  readonly virtual_lights?: unknown;
}

export function adoptCardConfigCapabilities(
  host: ConfigCapabilitiesCardPort,
  response: unknown,
): void {
  const capabilities = response && typeof response === 'object'
    ? response as Partial<Record<
        'integration_version' | 'frontend_fingerprint' | 'build' | 'support_api' | 'decor_assets_api' | 'model_assets_api' | 'light_models_api' | 'coordinate_api' | 'plan_lighting_api' | 'surface_finish_api' | 'finish_appearance_recovery'
        | 'summary_panel_api' | 'external_screens_api' | 'external_screens_events_api' | 'radar_stage1_api' | 'wall_node_move_api' | 'wall_node_delete_api' | 'wall_node_merge_api' | 'wall_node_attach_api' | 'plan_graph_api' | 'room_label_layout_api' | 'graph_change_api' | 'opening_features_api' | 'window_sections_api' | 'scene_heights_api' | 'opening_height_defaults_api' | 'opening_span_height_api' | 'wall_segment_height_api' | 'agent_floor_api' | 'agent_floor_edit_api' | 'agent_floor_enabled' | 'house_transfer_api' | 'furniture_workstation_api' | 'furniture_tv_mount_api' | 'vacuum_dock_restart_api' | 'vacuum_history_api' | 'device_history_api' | 'support_package_versions', unknown
      >> : {};
  host._haIntegrationVersion = normalizeRuntimeVersion(capabilities.integration_version);
  host._haBackendBuild = {
    fingerprint: knownFingerprint(capabilities.frontend_fingerprint),
    build: devBuildLabel(capabilities.build),
  };
  const supportApi = capabilities.support_api;
  host._haSupportApi = typeof supportApi === 'number' && Number.isSafeInteger(supportApi)
    ? supportApi : null;
  const packages = capabilities.support_package_versions;
  host._haSupportPackageVersions = Array.isArray(packages) && packages.length <= 8
    && packages.every(value => typeof value === 'number' && Number.isSafeInteger(value) && value > 0)
    ? [...packages] : [];
  host._haDecorAssetsApi = capabilities.decor_assets_api === DECOR_ASSETS_API_VERSION
    ? DECOR_ASSETS_API_VERSION : null;
  host._haSummaryPanelApi = capabilities.summary_panel_api === SUMMARY_PANEL_API_VERSION
    ? SUMMARY_PANEL_API_VERSION : null;
  host._haExternalScreensApi = capabilities.external_screens_api === 1 || capabilities.external_screens_api === 2
    || capabilities.external_screens_api === 3 ? capabilities.external_screens_api : null;
  host._haExternalScreensEventsApi = capabilities.external_screens_events_api === 1 ? 1 : null;
  host._haRadarStage1Api = capabilities.radar_stage1_api === 1 ? 1 : null;
  host._haWallNodeMoveApi = capabilities.wall_node_move_api === 1 ? 1 : null;
  host._haWallNodeDeleteApi = capabilities.wall_node_delete_api === 1 ? 1 : null;
  host._haWallNodeMergeApi = capabilities.wall_node_merge_api === 1 ? 1 : null;
  host._haWallNodeAttachApi = capabilities.wall_node_attach_api === 1 ? 1 : null;
  host._haPlanGraphApi = capabilities.plan_graph_api === 1 ? 1 : null;
  host._haRoomLabelLayoutApi = capabilities.room_label_layout_api === 1 ? 1 : null;
  host._haGraphChangeApi = capabilities.graph_change_api === 2 ? 2 : null;
  host._haOpeningFeaturesApi = capabilities.opening_features_api === 1
    ? capabilities.window_sections_api === 2 ? 2 : 1 : null;
  host._haSceneHeightsApi = capabilities.scene_heights_api === 1 ? 1 : null;
  host._haOpeningHeightDefaultsApi = host._haSceneHeightsApi === 1
    && capabilities.opening_height_defaults_api === 1 ? 1 : null;
  host._haOpeningSpanHeightApi = host._haOpeningHeightDefaultsApi === 1
    && capabilities.opening_span_height_api === 1 ? 1 : null;
  host._haWallSegmentHeightApi = capabilities.wall_segment_height_api === 1 ? 1 : null;
  host._agentFloor?.setCapabilities(capabilities.agent_floor_api === 1,
    capabilities.agent_floor_edit_api === 1, capabilities.agent_floor_enabled === true);
  host._haHouseTransferApi = capabilities.house_transfer_api === 1 ? 1 : null;
  host._haFurnitureWorkstationApi = capabilities.furniture_workstation_api !== 1
    ? null : capabilities.furniture_tv_mount_api === 1 ? 2 : 1;
  host._haCoordinateApi = capabilities.coordinate_api === 1 ? 1 : null;
  host._haPlanLightingApi = capabilities.plan_lighting_api === 1 ? 1 : null;
  host._haSurfaceFinishApi = capabilities.surface_finish_api === 1 || capabilities.surface_finish_api === 2
    ? capabilities.surface_finish_api : null;
  host._haFinishAppearanceRecovery = capabilities.finish_appearance_recovery === true;
  host._haModelAssetsApi = capabilities.model_assets_api === 1 ? 1 : null;
  host._haLightModelsApi = capabilities.light_models_api === 1 ? 1 : null;
  host._haVacuumDockRestartApi = capabilities.vacuum_dock_restart_api === 1 ? 1 : null;
  host._haVacuumHistoryApi = capabilities.vacuum_history_api === 1 ? 1 : null;
  host._haDeviceHistoryApi = capabilities.device_history_api === 1 ? 1 : null;
  host._syncVersionRecovery();
}

/**
 * #836: the build this document runs — the fingerprint it was built with and
 * the `dev=` of its entry URL. The backend side is the last config/get.
 */
export const runningBuild = (): RuntimeBuildFacts => ({
  fingerprint: ENTRY_BUILD_FINGERPRINT,
  build: entryBuildLabel(),
});

/** The port shared by authoritative adoption and optional matching reads. */
export function readAuthoritativeCardConfig(input: unknown): Promise<AuthoritativeConfigResponse> {
  return planHostFrom(input).request<AuthoritativeConfigResponse>({ type: 'houseplan/config/get' });
}

export function getAuthoritativeCardConfig(
  host: ConfigCapabilitiesCardPort,
  input: unknown = planHostOf(host),
  isCurrent: () => boolean = () => true,
): Promise<AuthoritativeConfigResponse> {
  return fetchAuthoritativeConfig(
    () => readAuthoritativeCardConfig(input),
    (response) => { if (isCurrent()) adoptCardConfigCapabilities(host, response); },
  );
}

/** Runtime-shaped port: types stay here instead of growing the card core. */
export interface VersionRecoveryCardPort {
  readonly ownerDocument: Document;
  readonly isConnected: boolean;
  readonly _config: { cycle?: number } | null;
  readonly _kiosk: boolean;
  readonly _hasFixedFloor: boolean;
  readonly _model: readonly { readonly id: string }[];
  readonly _mode: string;
  readonly _editing: boolean;
  readonly _loadOk: boolean;
  readonly _loading: boolean;
  readonly _continuityDataReady: boolean;
  readonly _resumeSettling: boolean;
  readonly _connectionWasLost: boolean;
  readonly _booting: boolean;
  readonly _bootFading: boolean;
  readonly _bootSettling: boolean;
  readonly _bootSoft: boolean;
  readonly _continuity: VersionRecoveryContinuity;
  readonly _stageEl: { readonly clientWidth: number; readonly clientHeight: number } | null;
  readonly _pointers: PendingCollection;
  readonly _touchContacts: PendingCollection;
  readonly _touchSequenceMultitouch: boolean;
  readonly _roomPointer: unknown;
  readonly _panStart: unknown;
  readonly _panLock: unknown;
  readonly _pinchStart: unknown;
  readonly _swipeStart: unknown;
  readonly _tabDrag: unknown;
  readonly _tabDragRelease: unknown;
  readonly _drag: unknown;
  readonly _deviceDrag: unknown;
  readonly _rlResize: unknown;
  readonly _resize: { readonly dragging?: boolean } | null;
  readonly _editorRuntime?: {
    readonly physicalGesture?: { readonly active: boolean };
    readonly backdropGesture?: { readonly active: boolean };
  } | null;
  readonly _opDrag: unknown;
  readonly _decorDraft: unknown;
  readonly _decorMove: unknown;
  readonly _dtDrag: unknown;
  readonly _furnTouchPending: unknown;
  readonly _compassDrag: unknown;
  readonly _viewportGestureDirty: boolean;
  readonly _devicePositionBusy: boolean;
  readonly _modeTransitionBusy: boolean;
  readonly _cameraTransition: { readonly active: boolean };
  readonly _screenReferencePending?: boolean;
  readonly _screenFitRequest?: unknown;
  readonly _slide: string;
  readonly _warmModeRequest: number;
  readonly _writesPending: number;
  readonly _saveConfigDebounced: PendingDebounce;
  readonly _pendingPhysicalWrites: PendingCollection;
  readonly _persistLayout: PendingDebounce;
  readonly _dirtyPos: PendingCollection;
  readonly _sentPos: PendingCollection;
  readonly _cyclePausedUntil: number;
  readonly _zoom: number;
  readonly _screenAtReference?: boolean;
  readonly _effectiveCycle?: number;
  readonly _editorSecondaryDialogBlocked: boolean;
  readonly _partitionDeleteDialog: unknown;
  readonly _roomDeleteDialog: unknown;
  readonly _backdropGuard: unknown;
  readonly _vacFit: unknown;
  readonly _editorSecondary: { readonly hasOpenGroup?: boolean } | null;
  readonly _furnPalette: unknown;
  readonly _decorImagePalette: unknown;
  _reloadDocument(automatic?: boolean): void;
  requestUpdate(): unknown;
  _t(key: I18nKey): string;
}

export function createCardVersionRecovery(host: VersionRecoveryCardPort): VersionRecoveryController {
  return new VersionRecoveryController({
    clock: {
      setTimeout: (callback, delayMs) => window.setTimeout(callback, delayMs),
      clearTimeout: (handle) => window.clearTimeout(handle),
    },
    storage: (): VersionRecoveryStorage | null => host.ownerDocument.defaultView?.sessionStorage ?? null,
    safety: () => cardVersionReloadSafetySnapshot(host),
    reload: () => host._reloadDocument(true),
    changed: () => { host.requestUpdate(); },
  });
}

export function cardVersionReloadSafetySnapshot(
  host: VersionRecoveryCardPort,
): VersionReloadSafetySnapshot {
  const stage = host._stageEl;
  const initialFrameSettled = host._loadOk && !host._loading
    && host._continuityDataReady && !host._resumeSettling && !host._connectionWasLost
    && !host._booting && !host._bootFading && !host._bootSettling && !host._bootSoft
    && host._continuity.hasCompleteFrame && host._continuity.state === 'steady'
    && !host._continuity.overlayBlocksInteraction
    && !!stage && stage.clientWidth > 0 && stage.clientHeight > 0;
  const { gesturesIdle, surfacesIdle } = cardInteractionIdleSnapshot(host);
  return {
    connected: host.isConnected,
    initialFrameSettled,
    viewOnly: host._kiosk && host._mode === 'view' && !host._editing,
    surfacesIdle,
    configWritesIdle: host._writesPending === 0 && !host._saveConfigDebounced.pending(),
    physicalWritesIdle: host._pendingPhysicalWrites.size === 0,
    layoutWritesIdle: !host._persistLayout.pending() && host._dirtyPos.size === 0
      && host._sentPos.size === 0 && !host._devicePositionBusy,
    gesturesIdle,
    interactionPauseElapsed: Date.now() >= host._cyclePausedUntil,
    baseZoom: (host._screenAtReference ?? host._zoom <= 1.001) || host._kiosk
      && nonCarouselKiosk(host._effectiveCycle ?? host._config?.cycle, host._hasFixedFloor, host._model.length),
  };
}

/** Shared carousel/reload hold truth, without layout reads or geometry work. */
export function cardInteractionIdleSnapshot(host: VersionRecoveryCardPort): {
  gesturesIdle: boolean; surfacesIdle: boolean;
} {
  const gesturesIdle = host._pointers.size === 0 && host._touchContacts.size === 0
    && !host._touchSequenceMultitouch && !host._roomPointer && !host._panStart && !host._panLock
    && !host._pinchStart && !host._swipeStart && !host._tabDrag && !host._tabDragRelease
    && !host._drag && !host._deviceDrag && !host._rlResize && !host._resize?.dragging
    && !host._editorRuntime?.physicalGesture?.active && !host._opDrag && !host._decorDraft
    && !host._decorMove && !host._dtDrag && !host._editorRuntime?.backdropGesture?.active && !host._furnTouchPending
    && !host._compassDrag && !host._viewportGestureDirty && !host._devicePositionBusy
    && !host._modeTransitionBusy && !host._cameraTransition.active && !host._screenReferencePending && !host._screenFitRequest && !host._slide
    && host._warmModeRequest === 0;
  const surfacesIdle = !host._editorSecondaryDialogBlocked && !host._partitionDeleteDialog
    && !host._roomDeleteDialog && !host._backdropGuard && !host._vacFit
    && !host._editorSecondary?.hasOpenGroup && !host._furnPalette && !host._decorImagePalette;
  return { gesturesIdle, surfacesIdle };
}

export function renderVersionBanner(
  host: VersionRecoveryCardPort,
  controller: VersionRecoveryController,
  notice: VersionBannerNotice | null = controller.banner,
): TemplateResult | typeof nothing {
  if (!notice) return nothing;
  const leaving = notice.phase === 'leaving';
  const reload = (event: MouseEvent) => {
    event.stopPropagation();
    if (event.isTrusted && controller.hasCurrentMismatchNotice) host._reloadDocument();
  };
  const finish = (event: AnimationEvent) => {
    if (event.target === event.currentTarget && event.animationName === 'hp-ui-leave') {
      controller.finishBannerExit(notice.token);
    }
  };
  return html`<div class="version-recovery hpf-motion phase-${notice.phase}"
      data-version-recovery-target=${notice.target} role="status"
      aria-live="polite" aria-atomic="true" aria-hidden=${leaving ? 'true' : nothing}
      ?inert=${leaving} @animationend=${finish}>
    <div class="version-recovery-card hpf-notice">
      <ha-icon class="hpf-notice-icon" icon="mdi:update" aria-hidden="true"></ha-icon>
      <div class="version-recovery-copy hpf-notice-copy">
        <strong>${host._t('version_mismatch.title')}</strong>
        <span class="hpf-notice-muted">${host._t('version_mismatch.body')}</span>
        <span class="version-recovery-versions hpf-notice-muted">
          <span>${host._t('version_mismatch.frontend')}: <b>${notice.frontend}</b></span>
          <span>${host._t('version_mismatch.backend')}: <b>${notice.backend}</b></span>
        </span>
      </div>
      <button class="btn on version-recovery-reload" type="button" @click=${reload}>
        ${host._t('version_mismatch.reload')}
      </button>
    </div>
  </div>`;
}
