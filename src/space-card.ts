import { planHostOf } from './ha-plan-host';
import type { DecorShape } from './editors/decor/types';
import { FurnitureCatalogClient } from './furniture-catalog';
import { clearModelViews, ensureModelViews, modelTopView, modelStatus } from './model-assets';
import { unsafeCSS } from 'lit';
import { settingsActionsCss } from './styles/settings-action.styles';
import { acquireButtonTabFocus } from './ui-button-tab-focus';
/**
 * houseplan-space-card — a READ-ONLY, static schematic of a single houseplan space,
 * embeddable on any dashboard. Renders exactly what is configured (plan + configured
 * room borders/names + live device markers at their saved positions) with NO marker interactivity
 * (no clicks/hover/tooltips/drag/more-info). A footer button opens
 * the space in the full component via a deep-link (`#space=<id>`).
 */
import { LitElement, html, nothing, noChange, css, type TemplateResult, type PropertyValues, type PropertyDeclaration } from 'lit';
import { cardStyles } from './styles';
import type { DeviceContactFrame } from './device-contact-render';
import type { LiveRuntime } from './live-interaction-runtime';
import { liveRuntimeCode } from './view-runtime-code';
import { ViewRuntimeBoundary } from './view-runtime-boundary';
import { buildSpaceDevices, renderSpaceStatic, spaceModels } from './space-render';
import { ViewPlanProjection } from './view-source-coordinates';
import { resolveDeviceAreaRelocations } from './device-area-relocation';
import { resolveSpaceCardFit, type SpaceCardFit } from './space-geometry';
import { getConfig, onConfigChange, cachedSnapshot, type HpConfigSnapshot } from './config-store';
import { CardReadLifecycle } from './card-read-lifecycle';
import { configReloadContext } from './config-reload-authority';
import { t, langOf, type Lang } from './i18n';
import { registerPickerCard } from './card-picker-registration';
import { LANGUAGE_RUNTIME } from './i18n/registry';
import { languageLoadingTemplate, languageRenderGate } from './i18n/language-runtime';
import { ContentSigner } from './signing';
import { normalizeDeviceDisplay, openingEntityReferences, referencedContentUrls } from './logic';
import { acquireHaRegistries, activeRegistryHass, fullRegistryHass, haRegistrySnapshot } from './ha-binding-status';
import { createDeviceBatteryContext } from './device-battery';
import { createDeviceSignalContext } from './device-signal';
import { DeviceSignalController } from './device-signal-runtime';
import { deviceBatteryModeOf } from './device-battery-settings';
import { lowSignalProjectionNeeded } from './signal-visibility';
import { resolvedLightSources } from './devices';
import { ledRelease, ledStripsByMarker } from './led-strip-gate';
import {
  activitySourceSignature, resolveDevicePresentation, resolvePresentationSources,
} from './device-presentation';
import { ExternalAlertsRuntime } from './external-alerts-runtime';
import { PresentationLightFrame } from './presentation-light-frame';
import {
  advanceFiniteActivity, createFiniteActivityRuntime,
  stampFiniteActivity, type FiniteActivityRuntime,
} from './activity-runtime';
import {
  createRenderDeviceSnapshot, presentationSnapshotKey, selectRenderDeviceSnapshot,
  type RenderDeviceSnapshot,
} from './render-device-snapshot';
import type { DevItem, ServerConfig } from './types';
import {
  VisualContinuityController,
  contentFingerprint,
  subscribePageVisibility,
  visualFrameFingerprint,
  type PageVisibilitySignal,
} from './visual-continuity';
import {
  bgModeOf, resolveDayCycle, type DayCycleState,
} from './sun';
import { backgroundClock, spaceBackgroundOf } from './space-background';
import { lightingSpaceOf } from './space-lighting-settings';
import { dayCycleClock, moonSkyState } from './moon-gate';
import { PointerModalityController } from './pointer-modality';
import { PLAN_ROTATION_EVENT, PLAN_ROTATION_STORAGE, devicePlanRotation, flatPlanRotation } from './view-frame';
import { resolvedSvgScreenBlend, svgScreenBlendSupported } from './glow-blend';
import {
  createGlowRuntimeState, disposeGlowRuntime,
  type GlowRuntimeHost, type GlowRuntimeState,
} from './glow-scene';
import {
  DECOR_ASSETS_API_VERSION, decorAssetIds, resolveDecorAssets, type DecorAsset,
} from './decor-assets';

const fireEvent = (node: EventTarget, type: string, detail?: unknown) => {
  const ev = new Event(type, { bubbles: true, composed: true }) as any;
  ev.detail = detail ?? {};
  node.dispatchEvent(ev);
};
const navigate = (path: string) => {
  history.pushState(null, '', path);
  fireEvent(window, 'location-changed', { replace: false });
};

interface SpaceCardConfig {
  rotation?: number;
  type: string;
  space: string;
  fit?: SpaceCardFit;
  title?: string;
  show_button?: boolean;
  button_label?: string;
  button_target?: string;
  icon_size?: number;
  show_temperature?: boolean;
  live_states?: boolean;
  show_signal?: boolean;
  light_pools?: boolean;
  language?: string;
}

class HouseplanSpaceCard extends LitElement {
  private readonly _rotationChanged = (event: Event): void => {
    if (event instanceof StorageEvent) {
      if (event.key !== PLAN_ROTATION_STORAGE && event.key !== null) return;
      devicePlanRotation.reload();
    }
    this.requestUpdate();
  };
  constructor() {
    super();
    new DeviceSignalController(this, () => this.hass, () => { this._hassSequence++; });
  }
  private _contactRuntime: LiveRuntime | null = null;
  private readonly _contactBoundary = new ViewRuntimeBoundary(this, liveRuntimeCode, {
    owner: () => this, current: (owner) => owner === this && this.isConnected,
    install: (runtime) => { this._contactRuntime = runtime; }, changed: () => this.requestUpdate(),
  });
  private get _deviceContacts() { return this._contactRuntime?.contacts; }
  private _deviceContactFrame: DeviceContactFrame | null = null;
  public requestUpdate(name?: PropertyKey, oldValue?: unknown, options?: PropertyDeclaration): void {
    // Observe intermediate HA authorities before Lit coalesces their renders.
    if (name === 'hass' && this._backgroundAssetAuthority && !this._backgroundAssetsCurrent) {
      this._backgroundAssetAuthority = undefined;
      this.removeAttribute('data-hp-static-background-current');
    }
    if (name === 'hass' && this._read.observe(configReloadContext(this))) {
      this._loading = false; this._attachReload = true;
    }
    super.requestUpdate(name, oldValue, options);
  }
  public hass?: any;
  private _config?: SpaceCardConfig;
  private _snap: HpConfigSnapshot | null = null;
  private _loading = false;
  private readonly _read = new CardReadLifecycle();
  private _attachReload = false;
  private _reloadQueued = false;
  private _forceReloadQueued = false;
  private _reloadRetryTimer = 0;
  private _dayCycleTimer = 0;
  private _dayCycleClockKey = '';
  private _unsub?: () => void;
  private _stageWidth = 0;
  private _pendingStageWidth = 0;
  private _stageWidthRaf = 0;
  private _stageObserver?: ResizeObserver;
  private _observedStage?: HTMLElement;
  private _haRegistryRelease?: () => void;
  private _haRegistryConnection: any = null;
  private _haRegistryUser?: string;
  private _haRegistryRevision = -1;
  private _devices: DevItem[] = [];
  private _areaRelocationIds = new Set<string>();
  private _decorAssets = new Map<string, DecorAsset>();
  private _backgroundAssetAuthority?: object;
  private get _backgroundAssetsCurrent(): boolean {
    return !!this._backgroundAssetAuthority && this._backgroundAssetAuthority === planHostOf(this).authorityKey;
  }
  private _continuity = this._newContinuityController();
  private _continuityHistory: import('./visual-continuity').ContinuityTraceEvent[] = [];
  private _continuityUnsub?: () => void;
  private _continuityEpoch = 0;
  private _continuityDataReady = true;
  private _continuityDisposed = false;
  private _renderSnapshotAt = Date.now();
  private _hassSequence = 0;
  private _connHooked: any = null;
  private _connectionWasLost = false;
  private _visibleDeviceSnapshot: RenderDeviceSnapshot | null = null;
  private _candidateDeviceSnapshot: RenderDeviceSnapshot | null = null;
  private _stagedToken = -1;
  private _capturedSeq = -1;
  private _capturedBatteryMode = '';
  private _capturedLowSignal = false;
  private _capturedSnapshotDevices: DevItem[] | null = null;
  private _capturedSnapshotActivity = '';
  private _capturedSnapshotVirtual = '';
  private readonly _externalAlerts = new ExternalAlertsRuntime(this, () => this.hass,
    () => this._lang, () => { this._capturedSeq = -1; this.requestUpdate(); });
  private _activityRuntime = new Map<string, FiniteActivityRuntime>();
  private readonly _glowRuntimeState: GlowRuntimeState = createGlowRuntimeState();
  private readonly _glowRuntimeHost: GlowRuntimeHost = {
    window: () => this.ownerDocument.defaultView || window,
    isConnected: () => this.isConnected,
    requestUpdate: () => this.requestUpdate(),
    reducedMotion: () => this._reducedMotion,
  };
  /** Pending/false is the exact historical normal-layer fallback. */
  private _glowScreenBlend = false;
  private _reducedMotion = false;
  private readonly _pointerModality = new PointerModalityController(this);
  private _motionMedia?: MediaQueryList;
  private _onMotionChange = (event: MediaQueryListEvent): void => {
    this._reducedMotion = event.matches;
    this._capturedSeq = -1;
    this.requestUpdate();
  };
  private _onHaRegistryUpdate = () => {
    const revision = haRegistrySnapshot(this.hass).revision;
    if (revision === this._haRegistryRevision) return;
    this._haRegistryRevision = revision;
    this._refreshDevices();
    this._capturedSeq = -1;
    this.requestUpdate();
  };

  private _ensureHaRegistryAuthority(): void {
    const connection = this.hass?.connection || null;
    const user = this.hass?.user?.id;
    if (!connection || (connection === this._haRegistryConnection && user === this._haRegistryUser)) return;
    this._haRegistryRelease?.();
    this._haRegistryConnection = connection;
    this._haRegistryUser = user;
    this._haRegistryRevision = -1;
    this._haRegistryRelease = acquireHaRegistries(this.hass, this._onHaRegistryUpdate);
    this._onHaRegistryUpdate();
  }

  static properties = {
    hass: { attribute: false },
    _config: { state: true },
    _snap: { state: true },
    _continuityEpoch: { state: true },
  };

  private static readonly emptyLayout = Object.freeze({});
  private readonly _viewProjection = new ViewPlanProjection();
  private get _viewPlanPair() {
    return this._viewProjection.read((this._snap?.config ?? null) as ServerConfig | null, this._snap?.layout ?? HouseplanSpaceCard.emptyLayout);
  }

  private _newContinuityController(): VisualContinuityController {
    return new VisualContinuityController(() => {
      this._continuityEpoch++;
      if (this.isConnected) this.requestUpdate();
    });
  }

  /**
   * The clock ticker's sample: the environment over "Follow the Sun", else the
   * moon's sky over a static background — compared by its phase only (#718 K5).
   */
  private _dayCycleClock(now: Date | number = new Date()): [DayCycleState | null, string] {
    const cfg = this._snap?.config;
    if (!cfg || !this._config) return [null, ''];
    const spaceSettings = lightingSpaceOf(cfg.spaces?.find((space: any) => space.id === this._config?.space)?.settings, cfg.settings);
    const daynight = bgModeOf(cfg.settings, spaceSettings) === 'daynight';
    const hass = this._renderDeviceSnapshot?.hass || this.hass;
    return backgroundClock(dayCycleClock(daynight ? resolveDayCycle(hass, now) : null,
      moonSkyState(spaceSettings, daynight, 1, hass, now)),
    spaceBackgroundOf(spaceSettings.background_images), hass, now);
  }

  private _dayCycleTick = (): void => {
    if (!this.isConnected || this.ownerDocument.visibilityState === 'hidden') return;
    const [state, key] = this._dayCycleClock();
    if (!state) {
      if (this._dayCycleTimer) { window.clearInterval(this._dayCycleTimer); this._dayCycleTimer = 0; }
      this._dayCycleClockKey = '';
      return;
    }
    if (key === this._dayCycleClockKey) return;
    this._dayCycleClockKey = key;
    this.requestUpdate();
  };

  private _syncDayCycleClock(): void {
    const [state, key] = this._dayCycleClock();
    this._dayCycleClockKey = key;
    const needsTimer = state?.source === 'clock'
      && this.ownerDocument.visibilityState !== 'hidden' && this.isConnected;
    if (needsTimer && !this._dayCycleTimer) {
      this._dayCycleTimer = window.setInterval(this._dayCycleTick, 30_000);
    } else if (!needsTimer && this._dayCycleTimer) {
      window.clearInterval(this._dayCycleTimer);
      this._dayCycleTimer = 0;
    }
  }

  private _dayCycleVisibility(signal: PageVisibilitySignal): void {
    if (signal.kind === 'hidden') {
      if (this._dayCycleTimer) { window.clearInterval(this._dayCycleTimer); this._dayCycleTimer = 0; }
      return;
    }
    this._dayCycleTick();
    this._syncDayCycleClock();
  }

  private _pageVisibility = (signal: PageVisibilitySignal): void => {
    this._continuity.visibility(signal);
    this._dayCycleVisibility(signal);
    if (signal.kind === 'hidden') {
      this._pointerModality.suspend();
      return;
    }
    if (!signal.long) {
      const now = Date.now();
      let expired = false;
      for (const runtime of this._activityRuntime.values()) {
        if (!runtime.flashKind || (runtime.expiresAt || runtime.flashTs + 3300) > now) continue;
        runtime.flashTs = 0;
        runtime.flashKind = null;
        runtime.expiresAt = 0;
        expired = true;
      }
      if (expired) {
        this._capturedSeq = -1;
        this.requestUpdate();
      }
      return;
    }
    if (Date.now() - this._renderSnapshotAt > 1000) this._continuity.note('device-snapshot-stale');
    this._continuityDataReady = false;
    void this._load(true);
  };

  private _syncContentSession = (): void => {
    queueMicrotask(() => { if (this.isConnected) this._signer.connectionChanged(this.hass); });
  };

  private _onConnLost = (): void => {
    this._syncContentSession();
    this._connectionWasLost = true;
    this._continuityDataReady = false;
    this._continuity.connectionLost();
  };

  private _onConnReady = (): void => {
    this._syncContentSession();
    // `ready` also fires for a healthy initial connection. Only a preceding
    // confirmed loss is allowed to put the card into offline-stale semantics.
    if (!this._connectionWasLost && this._continuity.hasCompleteFrame) {
      this._beginContinuityCandidate('connection-ready', false, 'plan');
    } else {
      this._continuityDataReady = false;
    }
    void this._load(true);
  };

  private _hookConnection(): void {
    const connection = this.hass?.connection;
    if (!connection || connection === this._connHooked) return;
    this._connHooked?.removeEventListener?.('ready', this._onConnReady);
    this._connHooked?.removeEventListener?.('disconnected', this._onConnLost);
    this._connHooked?.removeEventListener?.('reconnect-error', this._onConnLost);
    connection.addEventListener?.('ready', this._onConnReady);
    connection.addEventListener?.('disconnected', this._onConnLost);
    connection.addEventListener?.('reconnect-error', this._onConnLost);
    this._connHooked = connection;
  }

  /** The Lovelace GUI editor is a lazy chunk, as for `houseplan-card` (#744):
   *  only the dashboard editor asks for it, never the first View frame. */
  public static async getConfigElement() {
    await import('./space-editor');
    return document.createElement('houseplan-space-card-editor');
  }

  public static getStubConfig(hass: any): Partial<SpaceCardConfig> {
    const snap = cachedSnapshot();
    const first = spaceModels(snap?.config || null)[0]?.id || '';
    return {
      type: 'custom:houseplan-space-card', space: first, show_button: true,
      fit: 'content',
      live_states: true, show_temperature: true, show_signal: true,
      light_pools: false,
    };
  }

  public setConfig(config: SpaceCardConfig): void {
    if (!config || !config.space) {
      throw new Error('houseplan-space-card: "space" is required');
    }
    if (this._config?.space !== config.space) {
      this._read.invalidate(); this._loading = false;
      this._attachReload = true;
      if (this._continuity.hasCompleteFrame) this._beginContinuityCandidate('space', this._loadedOnce);
      disposeGlowRuntime(this._glowRuntimeState, this._glowRuntimeHost);
      ledRelease(this._glowRuntimeState);
    }
    this._config = {
      show_button: true, button_target: '/plan-doma',
      live_states: true, show_temperature: true, show_signal: true,
      light_pools: false,
      ...config,
      fit: resolveSpaceCardFit(config.fit),
    };
    // #376(е): the render gate is strict `=== true`; keep the dispose gate the
    // exact mirror so `light_pools: 1` neither draws pools nor keeps a runtime
    // and a blend probe alive.
    if (this._config.light_pools !== true) {
      disposeGlowRuntime(this._glowRuntimeState, this._glowRuntimeHost);
      ledRelease(this._glowRuntimeState);
    } else if (this.isConnected) {
      this._resolveGlowBlend();
    }
    // instant paint from the full card's localStorage snapshot, refresh in the background
    this._snap = this._snap || cachedSnapshot();
  }

  private _buttonTabFocusRelease: (() => void) | null = null;

  public connectedCallback(): void {
    window.addEventListener(PLAN_ROTATION_EVENT, this._rotationChanged);
    window.addEventListener('storage', this._rotationChanged);
    if (this._continuityDisposed) {
      this._continuity = this._newContinuityController();
      this._continuityDisposed = false;
    }
    super.connectedCallback();
    this._buttonTabFocusRelease?.();
    this._buttonTabFocusRelease = acquireButtonTabFocus(this);
    this._contactBoundary.connect();
    this._attachReload = true;
    this._pointerModality.connect(this.ownerDocument.defaultView);
    this._motionMedia = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this._reducedMotion = !!this._motionMedia?.matches;
    this._motionMedia?.addEventListener?.('change', this._onMotionChange);
    this._resolveGlowBlend();
    if (this.hass) this._ensureHaRegistryAuthority();
    this._continuityUnsub?.();
    this._continuityUnsub = subscribePageVisibility(this.ownerDocument, this._pageVisibility);
    this._unsub = onConfigChange(() => {
      this._read.invalidate(); this._loading = false;
      this._beginContinuityCandidate('config-event', false);
      void this._load();
    });
    // a dashboard on a wall tablet outlives a 24 h signature
    this._signer.start(() => this.hass, () => this._referenced());
    if (this.hass?.callWS) void this._load(true);
  }

  public disconnectedCallback(): void {
    clearModelViews(this._modelHost);
    this._furnitureCatalog.release();
    this._buttonTabFocusRelease?.();
    this._buttonTabFocusRelease = null;
    window.removeEventListener(PLAN_ROTATION_EVENT, this._rotationChanged);
    window.removeEventListener('storage', this._rotationChanged);
    this._contactBoundary.disconnect(); this._deviceContacts?.clear();
    this._read.invalidate(); this._loading = false;
    this._attachReload = false;
    this._reloadQueued = false; this._forceReloadQueued = false;
    this._pointerModality.disconnect();
    this._continuityUnsub?.();
    this._continuityUnsub = undefined;
    this._motionMedia?.removeEventListener?.('change', this._onMotionChange);
    this._motionMedia = undefined;
    this._unsub?.();
    this._unsub = undefined;
    window.clearTimeout(this._reloadRetryTimer);
    this._reloadRetryTimer = 0;
    if (this._dayCycleTimer) { window.clearInterval(this._dayCycleTimer); this._dayCycleTimer = 0; }
    this._dayCycleClockKey = '';
    this._stageObserver?.disconnect();
    this._stageObserver = undefined;
    this._observedStage = undefined;
    if (this._stageWidthRaf) cancelAnimationFrame(this._stageWidthRaf);
    this._stageWidthRaf = 0;
    this._pendingStageWidth = 0;
    this._signer.dispose();
    this._haRegistryRelease?.();
    this._haRegistryRelease = undefined;
    this._haRegistryConnection = null;
    this._haRegistryUser = undefined;
    this._connHooked?.removeEventListener?.('ready', this._onConnReady);
    this._connHooked?.removeEventListener?.('disconnected', this._onConnLost);
    this._connHooked?.removeEventListener?.('reconnect-error', this._onConnLost);
    this._connHooked = null;
    for (const runtime of this._activityRuntime.values()) window.clearTimeout(runtime.timer);
    this._activityRuntime.clear();
    disposeGlowRuntime(this._glowRuntimeState, this._glowRuntimeHost);
    ledRelease(this._glowRuntimeState);
    this._continuityHistory = [...this._continuityHistory, ...this._continuity.trace].slice(-80);
    this._continuity.dispose();
    this._continuityDisposed = true;
    super.disconnectedCallback();
  }

  private _resolveGlowBlend(): void {
    if (!this._config?.light_pools) return;
    const resolved = resolvedSvgScreenBlend(this.ownerDocument);
    if (resolved !== undefined) this._glowScreenBlend = resolved;
    void svgScreenBlendSupported(this.ownerDocument).then((supported) => {
      if (supported === this._glowScreenBlend) return;
      this._glowScreenBlend = supported;
      if (this.isConnected) this.requestUpdate();
    });
  }

  protected willUpdate(changed: PropertyValues): void {
    if (changed.has('hass') && this.hass) {
      this._hassSequence++;
      this._renderSnapshotAt = Date.now();
      this._continuity.note('hass-snapshot');
      this._ensureHaRegistryAuthority();
      this._hookConnection();
    }
    const initialHaUpdate = !this._loadedOnce && changed.has('hass')
      && !this._reloadRetryTimer && !this._continuity.awaitingAssetRecovery;
    if (this.isConnected && this.hass?.callWS && !this._loading
        && (this._attachReload || initialHaUpdate)) {
      void this._load(this._attachReload);
    }
    if (changed.has('hass') || changed.has('_snap') || changed.has('_config') || !this._devices.length) {
      this._refreshDevices();
    }
    this._captureRenderDeviceSnapshot();
    if (this._continuity.hasCompleteFrame && this._continuity.state === 'steady') {
      this._continuity.refreshCompleteFrame(this._frameFingerprint());
    }
  }

  private _stampActivity(runtime: FiniteActivityRuntime, kind: 'event' | 'transition'): void {
    stampFiniteActivity(
      runtime, kind, Date.now(), window.clearTimeout.bind(window),
      (delay) => window.setTimeout(() => this.requestUpdate(), delay),
    );
  }

  /** Track witnessed edges for the read-only card without inventing activity on first load. */
  private _syncActivity(devices: DevItem[], planHass: any, registryHass = this.hass): void {
    if (this._config?.live_states === false) {
      for (const runtime of this._activityRuntime.values()) window.clearTimeout(runtime.timer);
      this._activityRuntime.clear();
      return;
    }
    const live = new Set<string>();
    const planLightSources = resolvedLightSources(
      planHass, devices, null, this._snap?.virtualLights,
    );
    for (const device of devices) {
      if (device.hidden) continue;
      // Finite edge history belongs only to the one mode that can present it.
      // Otherwise badge/value/static -> icon_ripple can resurrect a short
      // event that happened while no pulse was visible (#98 edge contract).
      if (normalizeDeviceDisplay(device.marker?.display) !== 'icon_ripple') continue;
      live.add(device.id);
      const sources = resolvePresentationSources(
        planHass, device, devices, planLightSources, registryHass,
      );
      const samples = sources.samples;
      const signature = activitySourceSignature(planHass, device, sources);
      let runtime = this._activityRuntime.get(device.id);
      if (!runtime || runtime.sources !== signature) {
        if (runtime) window.clearTimeout(runtime.timer);
        runtime = createFiniteActivityRuntime(signature, samples);
        this._activityRuntime.set(device.id, runtime);
        continue;
      }
      const edge = advanceFiniteActivity(runtime, samples, window.clearTimeout.bind(window));
      if (edge) this._stampActivity(runtime, edge);
    }
    for (const [id, runtime] of this._activityRuntime) {
      if (live.has(id)) continue;
      window.clearTimeout(runtime.timer);
      this._activityRuntime.delete(id);
    }
  }

  private _refreshDevices(): void {
    if (!this.hass || !this._snap?.config || !this._config) return;
    const registry = haRegistrySnapshot(this.hass);
    const devices = buildSpaceDevices({
      hass: this.hass,
      registry,
      cfg: this._viewPlanPair.config!,
      lang: this._lang,
    });
    if (registry.authoritative) {
      this._areaRelocationIds = resolveDeviceAreaRelocations({
        devices,
        model: spaceModels(this._viewPlanPair.config),
        layout: this._viewPlanPair.layout,
        snapshot: this._snap.config.settings?.marker_area_snapshot,
        authoritative: true,
      }).relocateIds;
    }
    this._syncActivity(devices, activeRegistryHass(this.hass, registry), this.hass);
    this._devices = devices;
  }

  private _captureRenderDeviceSnapshot(): void {
    if (!this.hass) return;
    const now = Date.now();
    const activity = [...this._activityRuntime.entries()]
      .map(([id, runtime]) => `${id}:${runtime.gen}:${runtime.flashTs}:`
        + `${runtime.flashKind && (runtime.expiresAt || runtime.flashTs + 3300) > now ? 1 : 0}`)
      .join('|');
    const virtualFingerprint = this._snap?.virtualLights
      ? `${this._snap.virtualLights.configRev}:${this._snap.virtualLights.rev}` : '';
    const selectedSettings = this._snap?.config?.spaces?.find((space: {id:string}) => space.id === this._config?.space)?.settings;
    const batteryMode = deviceBatteryModeOf(this._snap?.config?.settings,selectedSettings);
    const lowSignal = lowSignalProjectionNeeded(this._snap?.config?.settings, selectedSettings);
    if (this._capturedLowSignal === lowSignal && this._capturedBatteryMode === batteryMode && this._capturedSeq === this._hassSequence
        && this._capturedSnapshotDevices === this._devices
        && this._capturedSnapshotActivity === activity
        && this._capturedSnapshotVirtual === virtualFingerprint) return;
    const planHass = activeRegistryHass(this.hass, haRegistrySnapshot(this.hass));
    const registryHass = fullRegistryHass(this.hass, haRegistrySnapshot(this.hass));
    const showBattery = batteryMode !== 'off';
    const batteryLowOnly = batteryMode === 'low';
    const batteryContext = showBattery ? createDeviceBatteryContext(planHass, registryHass) : undefined;
    const signalContext = createDeviceSignalContext(planHass, registryHass);
    const presentations = new Map<string, ReturnType<typeof resolveDevicePresentation>>();
    const entityIds = new Set<string>(['sun.sun']);
    const deviceIds = new Set<string>();
    const areaIds = new Set<string>();
    const addSource = (source: string | null | undefined): void => {
      if (!source) return;
      const separator = source.indexOf(':');
      if (separator < 0) { entityIds.add(source); return; }
      const kind = source.slice(0, separator), reference = source.slice(separator + 1);
      if (kind === 'device') deviceIds.add(reference);
      else if (kind === 'entity') entityIds.add(reference);
    };
    const selectedSpace = spaceModels(this._viewPlanPair.config)
      .find((space) => space.id === this._config?.space);
    const leds = showBattery ? ledStripsByMarker(selectedSpace) : new Map();
    for (const room of selectedSpace?.rooms || []) {
      if (room.area) areaIds.add(room.area);
      addSource(room.settings?.temp_source);
      addSource(room.settings?.hum_source);
    }
    const rawSpace = this._snap?.config?.spaces?.find((space: any) => space.id === this._config?.space);
    for (const opening of rawSpace?.openings || []) {
      for (const entityId of openingEntityReferences(opening)) entityIds.add(entityId);
    }
    const planLightSources = resolvedLightSources(
      planHass, this._devices, null, this._snap?.virtualLights,
    );
    const lightFrame = new PresentationLightFrame(planLightSources);
    for (const device of this._devices) {
      for (const showLqi of lowSignal ? [false, true, 'low'] as const : [false, true] as const) {
        presentations.set(presentationSnapshotKey(device.id, showLqi), resolveDevicePresentation(
          planHass, device, {
            liveStates: this._config?.live_states !== false,
            showTemperature: this._config?.show_temperature !== false,
            showSignal: showLqi,
            showBattery: showBattery && !leds.has(device.id),
            batteryLowOnly,
            batteryContext,
            signalContext,
            activityRuntime: this._activityRuntime.get(device.id),
            alertIssues: this._externalAlerts.issues(device),
            sourceDetails: false,
            lightDevices: this._devices,
            lightSources: planLightSources,
            lightFrame,
            registryHass,
            reducedMotion: this._reducedMotion,
          },
        ));
      }
    }
    const snapshot = createRenderDeviceSnapshot({
      sourceSequence: this._hassSequence, hass: planHass,
      devices: this._devices, presentations, entityIds, deviceIds, areaIds, showBattery, batteryContext, signalContext,
      geometry: this._snapshotGeometry(),
    });
    this._capturedBatteryMode = batteryMode;
    this._capturedLowSignal = lowSignal;
    this._capturedSeq = this._hassSequence;
    this._capturedSnapshotDevices = this._devices;
    this._capturedSnapshotActivity = activity;
    this._capturedSnapshotVirtual = virtualFingerprint;
    if (!this._visibleDeviceSnapshot || this._continuity.state === 'steady') {
      this._visibleDeviceSnapshot = snapshot;
      this._candidateDeviceSnapshot = null;
    } else {
      this._candidateDeviceSnapshot = snapshot;
    }
  }

  /** The drawn plan whose openings and rooms chose the projected rows (#813). */
  private _snapshotGeometry(): string {
    return `${this._snap?.configFingerprint ?? ''}|${this._config?.space ?? ''}`;
  }

  private get _renderDeviceSnapshot(): RenderDeviceSnapshot | null {
    return selectRenderDeviceSnapshot(
      this._visibleDeviceSnapshot, this._candidateDeviceSnapshot,
      this._stagedToken === this._continuity.token, this._snapshotGeometry(),
    );
  }

  private _beginContinuityCandidate(
    reason: string,
    dataReady: boolean,
    recoveryReason: 'plan' | 'connection' | 'stage-size' | 'asset' = 'plan',
  ): number {
    this._continuityDataReady = dataReady;
    this._stagedToken = -1;
    return this._continuity.beginCandidate(reason, recoveryReason);
  }

  private _backdropRaw(): string {
    if (!this._snap?.config || !this._config) return '';
    return spaceModels(this._viewPlanPair.config).find((space) => space.id === this._config!.space)?.bg?.href || '';
  }

  private _candidateBackdrop(config: any): string {
    if (!config || !this._config) return '';
    return spaceModels(config).find((space) => space.id === this._config!.space)?.bg?.href || '';
  }

  private _assetsReady(): boolean {
    const raw = this._backdropRaw();
    return !raw || this._signer.isReady(this.hass, raw);
  }

  private _frameFingerprint(): string {
    const snap = this._snap;
    return visualFrameFingerprint([
      snap?.rev || 0,
      snap?.configFingerprint || contentFingerprint(snap?.config),
      snap?.layoutRev || 0,
      snap?.layoutFingerprint || contentFingerprint(snap?.layout),
      snap?.virtualLights ? `${snap.virtualLights.configRev}:${snap.virtualLights.rev}` : '',
      this._config?.space || '',
      this._config?.light_pools === true,
      this._stageWidth,
      this.hass?.themes?.darkMode ?? this.hass?.themes?.default_theme ?? '',
    ]);
  }

  private _stageValid(): boolean {
    const stage = this._observedStage;
    return !!stage && stage.clientWidth > 0 && stage.clientHeight > 0;
  }

  private _settleContinuityFrame(externalUpdate: boolean): void {
    if (!this._stageValid()) return;
    if (!this._continuity.hasCompleteFrame && this._continuity.state === 'steady') {
      if (!this._assetsReady()) this._beginContinuityCandidate('asset-wait', true, 'asset');
      else {
      this._renderSnapshotAt = Date.now();
      this._continuity.markCompleteFrame(this._frameFingerprint());
      return;
      }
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
    if (!this._continuity.canAttemptPaint(externalUpdate, this._assetsReady())) return;
    if (!this._continuity.candidateReady(token)) return;
    void this._continuity.commitAfterPaint(token, {
      updateComplete: () => this.updateComplete,
      stageValid: () => this.isConnected && this._stageValid(),
      assetsReady: () => this._assetsReady(),
      frameFingerprint: () => this._frameFingerprint(),
    }).then((committed) => {
      if (!committed || token !== this._continuity.token) {
        // #824: keep the matching staged pair, without a self-driven retry.
        return;
      }
      this._renderSnapshotAt = Date.now();
      if (this._candidateDeviceSnapshot) this._visibleDeviceSnapshot = this._candidateDeviceSnapshot;
      this._candidateDeviceSnapshot = null;
      this._stagedToken = -1;
    });
  }

  private _onAssetLoaded = (raw: string, paintedUrl: string): void => {
    this._signer.markLoaded(this.hass, raw, paintedUrl);
    this._continuity.note('asset-ready');
    this._continuity.resetPaint();
    if (this._continuity.state !== 'steady') this.requestUpdate();
  };

  protected updated(changed: PropertyValues): void {
    const wasReflowed=this._deviceContacts?.reflowed;
    if (this._deviceContactFrame && this._deviceContacts?.sync(this.renderRoot, {
      ...this._deviceContactFrame,invalidate:()=>this.requestUpdate(),
    }) && (wasReflowed||this._deviceContacts.reflowed)) this.requestUpdate();
    const stage = this.renderRoot.querySelector<HTMLElement>('.hp-static-stage') || undefined;
    if (stage !== this._observedStage) {
      this._stageObserver?.disconnect();
      this._observedStage = stage;
      if (!stage) {
        this._stageObserver = undefined;
      } else {
        const measure = () => {
          const width = stage.clientWidth;
          if (width <= 0 || Math.abs(width - this._stageWidth) <= 0.5) return;
          if (this._stageWidth <= 0) {
            this._stageWidth = width;
            this.requestUpdate();
            return;
          }
          this._pendingStageWidth = width;
          if (this._stageWidthRaf) return;
          this._stageWidthRaf = requestAnimationFrame(() => {
            this._stageWidthRaf = 0;
            const target = this._pendingStageWidth;
            this._pendingStageWidth = 0;
            if (!target || !this._observedStage || this._observedStage.clientWidth <= 0) return;
            if (Math.abs(this._observedStage.clientWidth - target) > 0.5) {
              measure();
              return;
            }
            if (Math.abs(target - this._stageWidth) <= 0.5) return;
            if (this._continuity.hasCompleteFrame) {
              this._beginContinuityCandidate('stage-resize', true, 'stage-size');
            }
            this._stageWidth = target;
            this.requestUpdate();
          });
        };
        this._stageObserver = new ResizeObserver(measure);
        this._stageObserver.observe(stage);
        measure();
      }
    }
    this.toggleAttribute('data-hp-static-background-current', this._backgroundAssetsCurrent);
    this._syncDayCycleClock();
    this._settleContinuityFrame(!changed.has('_continuityEpoch') || changed.size > 1);
  }

  private _loadedOnce = false;
  private _scheduleConfigRetry(): void {
    window.clearTimeout(this._reloadRetryTimer);
    this._reloadRetryTimer = window.setTimeout(() => {
      this._reloadRetryTimer = 0;
      void this._load(true);
    }, 1000);
  }

  private async _load(force = false): Promise<void> {
    if (!this.isConnected || typeof this.hass?.callWS !== 'function') return;
    if (this._loading) {
      this._reloadQueued = true;
      this._forceReloadQueued ||= force;
      return;
    }
    const loadClaim = this._read.begin(configReloadContext(this));
    if (!loadClaim) return;
    const hass = this.hass;
    const isCurrent = () => this.isConnected && this._read.isCurrent(loadClaim)
      && !this._read.observe(configReloadContext(this));
    this._attachReload = false;
    this._loading = true;
    this._reloadQueued = false;
    try {
      const snap = await getConfig(hass, force);
      if (!isCurrent()) return;
      const configChanged = !this._snap
        || this._snap.configFingerprint !== snap.configFingerprint;
      const layoutChanged = !this._snap
        || this._snap.layoutFingerprint !== snap.layoutFingerprint;
      const virtualLightsChanged = !this._snap
        || this._snap.virtualLights !== snap.virtualLights;
      const decorAssetsCapabilityChanged = !this._snap
        || this._snap.decorAssetsApi !== snap.decorAssetsApi;
      if (snap.decorAssetsApi !== DECOR_ASSETS_API_VERSION) {
        // Runtime capability is authoritative even when another asset needed
        // by the incoming visual candidate cannot yet be prepared.
        this._decorAssets = new Map();
        this._backgroundAssetAuthority = undefined;
      }
      const backdrop = this._candidateBackdrop(snap.config);
      const assetReady = !configChanged || await this._signer.prepareImage(hass, backdrop);
      if (!isCurrent()) return;
      if (!assetReady) {
        this._continuity.note('asset-failed');
        window.clearTimeout(this._reloadRetryTimer);
        this._reloadRetryTimer = 0;
        if (this._signer.imageRetryBlocked(hass, backdrop)) {
          this._continuity.assetUnavailable(backdrop);
          this._signer.retryTemporaryLater(hass, backdrop, () => void this._load(true));
        } else this._scheduleConfigRetry();
        return;
      }
      window.clearTimeout(this._reloadRetryTimer);
      this._reloadRetryTimer = 0;
      if (this._continuity.awaitingAssetRecovery || ((configChanged || layoutChanged)
          && this._continuity.hasCompleteFrame && this._continuity.state === 'steady')) {
        this._beginContinuityCandidate('structural-response', true);
      }
      if (configChanged || layoutChanged || virtualLightsChanged || decorAssetsCapabilityChanged) {
        this._snap = snap;
      } else if (this._snap) {
        // Revision-only echoes are metadata, not a new visual candidate.
        this._snap.rev = snap.rev;
        this._snap.layoutRev = snap.layoutRev;
      }
      if (configChanged) this._continuity.note('config-candidate', { configRev: snap.rev });
      if (snap.decorAssetsApi === DECOR_ASSETS_API_VERSION) {
        try {
          const assets = await resolveDecorAssets(hass, decorAssetIds(snap.config), snap.rev);
          if (!isCurrent()) return;
          this._decorAssets = assets;
          this._backgroundAssetAuthority = planHostOf(this).authorityKey;
        } catch { /* retain the last complete frame; failed sets are not cached and retry next load */ }
      }
      if (!isCurrent()) return;
      if (layoutChanged) this._continuity.note('layout-candidate', { layoutRev: snap.layoutRev });
      if (virtualLightsChanged) this._capturedSeq = -1;
      this._loadedOnce = true;
      this._connectionWasLost = false;
      this._continuityDataReady = true;
      this._refreshDevices();
    } catch {
      // The first socket response can fail before Home Assistant finishes
      // loading the integration. Retry without depending on another HA tick.
      if (isCurrent() && !this._loadedOnce && !this._reloadRetryTimer && !this._continuity.awaitingAssetRecovery)
        this._scheduleConfigRetry();
    } finally {
      if (!this._read.finish(loadClaim)) return;
      this._loading = false;
      // A failed signing/decode attempt is still a completed candidate attempt;
      // the paint barrier decides whether to keep the stale frame or show the
      // bounded fallback. Never leave the state machine waiting without a timer.
      this._continuityDataReady = true;
      this.requestUpdate();
      if (this._reloadQueued) {
        const forceAgain = this._forceReloadQueued;
        this._reloadQueued = false;
        this._forceReloadQueued = false;
        void this._load(forceAgain);
      }
    }
  }

  private get _lang(): Lang {
    return langOf(this.hass, this._config?.language);
  }

  public getCardSize(): number {
    const models = spaceModels(this._viewPlanPair.config);
    const sp = models.find((s) => s.id === this._config?.space);
    if (sp) {
      const ratio = sp.vb[3] / sp.vb[2]; // h/w
      return Math.max(3, Math.round(ratio * 8)) + (this._config?.show_button === false ? 0 : 1);
    }
    return 6;
  }

  private _errorCard(msg: string, retry = false): TemplateResult {
    return html`<ha-card
      data-continuity-state=${this._continuity.state}
      data-continuity-token=${this._continuity.token}
      data-frame-fingerprint=${this._continuity.frameFingerprint || nothing}
      data-recovery-reason=${(this._continuity.overlayVisible || this._continuity.state === 'recovery-error')
        ? this._continuity.recoveryReason || nothing : nothing}>
        <div class="hp-static-error hpf-empty-state hpf-empty-state-error" role="status">${msg}
          ${retry ? html`<button type="button" class="hp-static-btn on"
            @click=${this._retryContinuity}>${t(this._lang, 'continuity.retry')}</button>` : nothing}</div>
      </ha-card>`;
  }

  /**
   * Same signer as the main card (review R3-2). The previous copy here signed
   * the url and then threw it away: `getCardSize()` mutated a throwaway model
   * while `render()` rebuilt its own from the config, so the <image> kept
   * asking for the raw protected path and got a 401 on every render.
   */
  private readonly _modelHost = (() => {
    const thisCard = this;
    return {
      get planHost() { return planHostOf(thisCard); },
      get isConnected() { return thisCard.isConnected; },
      requestUpdate: () => this.requestUpdate(),
    };
  })();
  private readonly _furnitureCatalog = new FurnitureCatalogClient(this._modelHost);
  private _signer = new ContentSigner(() => this.requestUpdate());

  private _referenced(): Set<string> {
    const urls = referencedContentUrls(this._snap?.config);
    if (this._backgroundAssetsCurrent) {
      for (const asset of this._decorAssets.values()) urls.add(asset.url);
    } else {
      // The continuity frame may outlive its HA identity; do not renew
      // background-only signatures using that unrelated connection.
      for (const id of decorAssetIds(this._snap?.config, false)) {
        const url = this._decorAssets.get(id)?.url;
        if (url) urls.add(url);
      }
    }
    for (const shape of (this._snap?.config as ServerConfig | undefined)?.spaces.find(space => space.id === this._config?.space)?.decor ?? []) {
      if (shape.kind !== 'furniture') continue;
      const preview = this._furnitureCatalog.preview(shape);
      if (preview) urls.add(preview);
    }
    return urls;
  }

  private _retryContinuity = (): void => {
    this._signer.retryImages(this.hass, this._continuity.refusedBackdrop);
    this._continuityDataReady = false;
    this._continuity.retry(this._continuity.recoveryReason || 'plan');
    void this._load(true);
  };

  private _renderRecoveryOverlay(): TemplateResult | typeof nothing {
    if (this._continuity.assetRetryVisible) return html`<div class="hpf-asset-recovery"
      role="status" @pointerdown=${(event: Event) => event.stopPropagation()}
      @click=${(event: Event) => event.stopPropagation()}>
      <span>${t(this._lang, 'continuity.background_unavailable')}</span>
      <button type="button" class="btn ghost" @click=${this._retryContinuity}>${t(this._lang, 'continuity.retry')}</button>
    </div>`;
    if (!this._continuity.overlayVisible && this._continuity.state !== 'recovery-error') return nothing;
    const connection = this._continuity.recoveryReason === 'connection';
    return html`<div class="recoveryoverlay hpf-empty-state hpf-empty-state-overlay phase-${this._continuity.overlayPhase}"
      role="status" aria-live="polite" aria-atomic="true">
        <ha-icon icon="mdi:home-sync-outline"></ha-icon>
        <span>${t(this._lang, connection
          ? 'continuity.restore_connection' : 'continuity.restore_plan')}</span>
        ${this._continuity.state === 'recovery-error'
          ? html`<button class="btn on" @click=${this._retryContinuity}>${t(this._lang, 'continuity.retry')}</button>`
          : nothing}
      </div>`;
  }

  /** Redacted lifecycle diagnostics shared with the full card's sampler. */
  public houseplanContinuityTrace(): readonly import('./visual-continuity').ContinuityTraceEvent[] {
    return [...this._continuityHistory, ...this._continuity.trace].slice(-80)
      .map((event) => ({ ...event, ...(event.stage ? { stage: [...event.stage] as [number, number] } : {}) }));
  }

  protected render(): TemplateResult | typeof nothing | typeof noChange {
    if (!this._config || !this.hass) return nothing;
    const localeGate = languageRenderGate(
      this, LANGUAGE_RUNTIME, langOf(this.hass, this._config.language),
    );
    if (localeGate === 'cold') return languageLoadingTemplate();
    if (localeGate === 'warm') return noChange;
    const cfg = this._viewPlanPair.config;
    if (!cfg) {
      if (this._continuity.awaitingAssetRecovery)
        return this._errorCard(t(this._lang, 'continuity.background_unavailable'), true);
      return this._errorCard(t(this._lang, 'space_card.loading'));
    }
    const spaceId = this._config.space;
    const sp = spaceModels(cfg).find((s) => s.id === spaceId);
    const title = this._config.title !== undefined ? this._config.title : sp?.title || '';
    const deviceSnapshot = this._renderDeviceSnapshot;
    const decor: readonly DecorShape[] = cfg.spaces.find(space => space.id === spaceId)?.decor ?? [];
    const models = decor.filter(shape => shape.kind === 'model3d');
    ensureModelViews(this._modelHost, models, spaceId);
    this._furnitureCatalog.update(false);
    const stage = renderSpaceStatic({
      contactFrame: (frame) => { this._deviceContactFrame = frame; },
      contactPosition: (id,point)=>this._deviceContacts?.position(id,point)??point,
      hass: deviceSnapshot?.hass || this.hass,
      cfg,
      layout: this._viewPlanPair.layout,
      spaceId,
      rotation: flatPlanRotation(devicePlanRotation.get(spaceId, this._config.rotation)),
      iconSize: this._config.icon_size,
      fit: this._config.fit,
      // #376(а): YAML `title:` with no value parses as null — the owner decided
      // null means the same "no header, compact frame" as the explicit ''.
      compactTopFrame: this._config.title === '' || this._config.title === null,
      stageWidth: this._stageWidth,
      lang: this._lang,
      // resolved at render time: a url baked in earlier would be the unsigned one
      displayUrl: (raw) => this._signer.displayImage(this.hass, raw),
      furniturePreview: shape => {
        const href = this._signer.displayImage(this.hass, this._furnitureCatalog.preview(shape));
        return this._furnitureCatalog.previewAvailable(href) ? href : '';
      },
      furniturePreviewFailed: href => this._furnitureCatalog.failedPreview(href),
      decorAssetUrl: (assetId) => this._decorAssets.get(assetId)?.url || '',
      backgroundAuthority: this._backgroundAssetAuthority,
      backgroundAssetUrl: (assetId) => this._backgroundAssetsCurrent ? this._decorAssets.get(assetId)?.url || '' : '',
      decorModelTopView: (assetId, instanceId) => modelStatus(this._modelHost, instanceId) === 'visible'
        ? modelTopView(this._modelHost, assetId) : undefined,
      assetLoaded: this._onAssetLoaded,
      registry: deviceSnapshot
        ? {
          revision: deviceSnapshot.sourceSequence,
          authoritative: false,
          access: 'limited' as const,
          entities: { ...deviceSnapshot.hass.entities },
          devices: { ...deviceSnapshot.hass.devices },
          lastSuccess: deviceSnapshot.capturedAt,
        }
        : haRegistrySnapshot(this.hass),
      devices: [...(deviceSnapshot?.devices || this._devices)],
      areaRelocationIds: this._areaRelocationIds,
      presentations: deviceSnapshot?.presentations,
      activityRuntime: this._activityRuntime,
      reducedMotion: this._reducedMotion,
      virtualLights: this._snap?.virtualLights,
      lightPools: this._config.light_pools === true,
      glowRuntime: {
        state: this._glowRuntimeState,
        host: this._glowRuntimeHost,
        screenBlend: this._glowScreenBlend,
      },
      liveStates: this._config.live_states !== false,
      showTemperature: this._config.show_temperature !== false,
      showSignal: this._config.show_signal !== false,
      inert: this._continuity.overlayBlocksInteraction,
      moonHost: this,
    });
    if (!stage) {
      return this._errorCard(t(this._lang, 'space_card.not_found', { id: spaceId }));
    }
    const showButton = this._config.show_button !== false;
    const label = this._config.button_label || t(this._lang, 'space_card.button');
    const recoveryReason = (this._continuity.overlayVisible || this._continuity.state === 'recovery-error')
      ? this._continuity.recoveryReason : null;
    return html`
      <ha-card
        data-continuity-state=${this._continuity.state}
        data-continuity-token=${this._continuity.token}
        data-frame-fingerprint=${this._continuity.frameFingerprint || nothing}
        data-device-snapshot-sequence=${deviceSnapshot?.sourceSequence ?? nothing}
        data-recovery-reason=${recoveryReason || nothing}
        @pointerover=${(event: PointerEvent) => this._pointerModality.note(event)}
        @pointerdown=${(event: PointerEvent) => this._pointerModality.note(event)}
        @pointermove=${(event: PointerEvent) => this._pointerModality.note(event)}>
        ${title ? html`<div class="hp-static-title hpf-heading hpf-heading-banner">${title}</div>` : nothing}
        ${this._contactBoundary.unavailable ? html`<div class="hp-static-foot" role="status">
          ${t(this._lang, 'view.runtime_failed')}
          ${this._contactBoundary.canRetry ? html`<button class="hp-static-btn" @click=${(e: Event) => {
            if (e.isTrusted) void this._contactBoundary.retry();
          }}>${t(this._lang, 'view.runtime_retry')}</button>` : t(this._lang, 'editor.refresh_advice')}
        </div>` : nothing}
        <div class="hp-static-body">
          ${stage}
          ${this._renderRecoveryOverlay()}
        </div>
        ${showButton
          ? html`<div class="hp-static-foot">
              <button class="hp-static-btn on" @click=${this._goToSpace}>${label}</button>
            </div>`
          : nothing}
      </ha-card>
    `;
  }

  private _goToSpace = (): void => {
    const base = (this._config?.button_target || '/plan-doma').replace(/#.*$/, '');
    navigate(`${base}#space=${encodeURIComponent(this._config!.space)}`);
  };

  static styles = [
    cardStyles,
    unsafeCSS(settingsActionsCss('button.hp-static-btn')),
    css`
      .hp-static-body {
        position: relative;
      }
      .hp-static-stage {
        position: relative;
        width: 100%;
        container-type: inline-size;
        overflow: hidden;
        pointer-events: none; /* kill ALL interaction on the schematic (§4) */
        background: var(--ha-card-background, var(--card-background-color, #111));
      }
      :host(:not([data-hp-static-background-current])) .hp-space-background-image { visibility: hidden; }
      /* #664: pointer-events is not an inherited ban — a descendant with its
         own 'pointer-events: auto' becomes a hit target again. The shared
         marker styles opt the 44 px floor (.dev::before) and the painted
         capsule (.device-shell-frame) back in for the interactive plan
         (#564), and this card imports them whole: the schematic then showed a
         pointer cursor over every marker and swallowed clicks that do nothing.
         Close every opt-in for the whole subtree, pseudo-elements included. */
      .hp-static-stage *,
      .hp-static-stage *::before,
      .hp-static-stage *::after {
        pointer-events: none;
      }
      .hp-static-stage > svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
        z-index: 1;
      }
      /* Opaque plan paper — the scene bg_color/day-cycle environment shows only AROUND
         the plan (owner 2026-08-03). The static card keeps its historical
         canvas colour: the theme card background. Drawn plans paper the room
         contours (per-room shapes, fill only, no stroke) — same contract as
         the full card. */
      .hp-paper {
        fill: var(--ha-card-background, var(--card-background-color, #111));
        stroke: none;
      }
      .wallbody-fill {
        fill: var(--wall-fill, #ffffff);
        fill-opacity: var(--wall-fill-op, 1);
        fill-rule: evenodd;
        stroke: none;
        pointer-events: none;
      }
      .wallbody {
        fill: url(#hp-wall-hatch);
        fill-rule: evenodd;
        stroke: var(--room-stroke, var(--hp-muted, #607d8b));
        stroke-width: calc(3px * var(--hp-vector-coordinate-ratio, 1));
        pointer-events: none;
      }
      .wallbody.solid {
        fill: none;
      }
      .hp-static-stage .devlayer {
        position: absolute;
        inset: 0;
        z-index: 2;
      }
      .hp-static-foot {
        padding: 8px 12px 12px;
        pointer-events: auto; /* the button stays clickable */
      }
      .hp-static-btn { width:100%; }
    `,
  ];
}

if (!customElements.get('houseplan-space-card')) {
  customElements.define('houseplan-space-card', HouseplanSpaceCard);
}

registerPickerCard('houseplan-space-card', {
  preview: false,
  documentation: 'https://github.com/Matysh/houseplan-card',
});

export { HouseplanSpaceCard };
