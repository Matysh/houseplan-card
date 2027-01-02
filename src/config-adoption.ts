import { planHostOf, type PlanHostProvider } from './ha-plan-host';
import { externalScreenOnlyCandidate } from './external-screens';
/**
 * Config/layout adoption boundary (#500).
 *
 * One owner for the structural identity of the card: the server config with
 * its revision and content fingerprint, and the device layout with its own
 * pair. Before #500 these six fields lived on the host and were assigned from
 * eight modules; every new path that received an authoritative response
 * re-implemented the pre-adoption gate (backdrop readiness → continuity
 * candidate) by hand, and one of them forgot it (#490 M1). Here the identity
 * changes in exactly three ways — adopting an authoritative response,
 * accepting the response to our own write, restoring the warm cache — and the
 * gated sequence exists once, in `adoptAuthoritativeGated`.
 *
 * The module owns identity and order, not the host subsystems touched when a
 * structure changes (geometry history, camera, gestures, virtual lights):
 * those stay on the host and are called through `ConfigAdoptionHostPort` in
 * the order the host used before the extraction.
 */
import type { DeviceLayout } from './device-position-history';
import { retireDeviceBaseline, type DeviceEditorHistoryState } from './device-position-history';
import type { ServerConfig } from './types';
import type { AuthoritativeConfigResponse } from './version-recovery-card';
import { contentFingerprint } from './visual-continuity';
import {
  adoptVirtualLightServerSnapshot,
  virtualLightFingerprint,
  type VirtualLightSnapshot,
  type VirtualLightWireSnapshot,
} from './virtual-light-state';
import { optimisticAttempt, type OptimisticAttempt } from './serialized-write-queue';

export interface LayoutResponse {
  readonly startup_floor_source?: unknown;
  readonly layout?: DeviceLayout | null;
  readonly rev?: number;
  readonly can_optimize_undo?: boolean;
  readonly undo_kind?: string | null;
}

/** Wire shape of the `LS_CFG` warm-start cache. Keys are a persisted contract. */
export interface CachedStructuralSnapshot {
  config: ServerConfig;
  rev: number;
  config_fingerprint: string;
  layout: DeviceLayout;
  layout_rev: number;
  layout_fingerprint: string;
  virtual_lights?: unknown;
}

const configOf = (cfgResp: AuthoritativeConfigResponse | undefined | null): ServerConfig | null => {
  const raw = cfgResp?.config;
  return raw && Array.isArray((raw as ServerConfig).spaces) ? raw as ServerConfig : null;
};

/** An immutable top-level settings/markers replacement cannot alter geometry
 * while it retains the exact spaces snapshot. Deserialised server responses
 * own a new array and deliberately fail this fast path. */
export function preservesSpaceGeometry(
  previous: ServerConfig | null | undefined,
  next: ServerConfig | null | undefined,
): boolean {
  return !!previous && !!next && previous.spaces === next.spaces;
}

const finiteRevision = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

/** Host field a body maps to — the name Lit sees in `changedProperties`. */
export type BodyField = '_serverCfg' | '_layout';

/**
 * Identity owner. Bodies are stored by reference: the editor mutates the config
 * in place and compares `host._serverCfg === cfg`, so cloning here would break
 * both (#500 I4). Every other module sees the `ConfigAdoption` type below, where
 * the six fields are `readonly`; only the methods of this class write them.
 *
 * Replacing a body reference is a reactive event for the host: before #500 it
 * went through Lit's `_serverCfg`/`_layout` accessors and `willUpdate` keyed
 * the geometry epoch and render-lifecycle invalidation on
 * `changed.has('_serverCfg')`. `onBodyReplaced` keeps that contract — the card
 * wires it to `requestUpdate(name, previous)`; identity-only changes (revision,
 * fingerprint) and echoes do not fire it, exactly as an unchanged reference
 * never did.
 */
export class MutableConfigAdoption {
  config: ServerConfig | null = null;
  configRev = 0;
  /** Fingerprint of the accepted/sent body; '' until anything was accepted. */
  configFingerprint = '';
  layout: DeviceLayout = {};
  layoutRev = 0;
  layoutFingerprint = '';
  /**
   * #843: moves whenever config identity changes by anything other than our own
   * accepted write (`acceptConfigWrite`). A node command may advance its expected
   * revision through own accepted writes only while this stays the same.
   */
  adoptionEpoch = 0;
  /** Last server-confirmed bodies, isolated from in-place editor drafts (#890). */
  private acceptedCache: CachedStructuralSnapshot | null = null;
  private optimisticAttempts = new WeakSet<OptimisticAttempt<ServerConfig>>();

  constructor(private readonly onBodyReplaced?: (field: BodyField, previous: unknown) => void) {}

  private setConfig(next: ServerConfig | null): void {
    const previous = this.config;
    if (next === previous) return;
    this.config = next;
    this.onBodyReplaced?.('_serverCfg', previous);
  }
  private setLayout(next: DeviceLayout): void {
    const previous = this.layout;
    if (next === previous) return;
    this.layout = next;
    this.onBodyReplaced?.('_layout', previous);
  }

  /** Accepted fingerprint, or the live body's when nothing was accepted yet. */
  currentConfigFingerprint(): string {
    return this.configFingerprint || contentFingerprint(this.config);
  }
  currentLayoutFingerprint(): string {
    return this.layoutFingerprint || contentFingerprint(this.layout);
  }

  // --- authoritative responses -------------------------------------------

  /**
   * Adopt an authoritative response pair. Equal content is an echo: the body
   * reference stays, only the revision moves (I3). Different content replaces
   * the body; the matching `onReplace` hook runs between the decision and the
   * replacement so the host can retire state bound to the old baseline. A
   * `layResp` of `undefined` leaves layout identity alone.
   */
  adoptResponses(
    cfgResp: AuthoritativeConfigResponse,
    layResp: LayoutResponse | null | undefined,
    onConfigReplace: () => void,
    onLayoutReplace: () => void,
  ): { configChanged: boolean; layoutChanged: boolean } {
    const next = configOf(cfgResp);
    const nextFingerprint = contentFingerprint(next);
    const configChanged = nextFingerprint !== this.currentConfigFingerprint();
    if (configChanged) {
      onConfigReplace();
      this.setConfig(next);
      this.configFingerprint = nextFingerprint;
    }
    const nextRev = cfgResp?.rev ?? this.configRev;
    if (configChanged || nextRev !== this.configRev) this.adoptionEpoch++;
    this.configRev = nextRev;
    let layoutChanged = false;
    if (layResp !== undefined) {
      const nextLayout = layResp?.layout ?? {};
      const nextLayoutFingerprint = contentFingerprint(nextLayout);
      layoutChanged = nextLayoutFingerprint !== this.currentLayoutFingerprint();
      if (layoutChanged) {
        onLayoutReplace();
        this.setLayout(nextLayout);
        this.layoutFingerprint = nextLayoutFingerprint;
      }
      this.layoutRev = layResp?.rev ?? this.layoutRev;
    }
    if (next) this.rememberAccepted(next, layResp !== undefined ? layResp?.layout ?? {} : this.acceptedCache?.layout ?? this.layout,
      layResp === undefined ? this.acceptedCache?.layout_rev ?? this.layoutRev : this.layoutRev);
    return { configChanged, layoutChanged };
  }

  /**
   * `layout/get` merged with positions this card still owns (`_reloadLayoutOnly`):
   * the merged body is what the card shows, the response revision is what the
   * server holds. Reference is kept when content is equal.
   */
  adoptMergedLayout(merged: DeviceLayout, layResp: LayoutResponse, onReplace?: () => void): boolean {
    const fingerprint = contentFingerprint(merged);
    const changed = fingerprint !== contentFingerprint(this.layout);
    if (changed) {
      onReplace?.();
      this.setLayout(merged);
    }
    this.layoutFingerprint = fingerprint;
    this.layoutRev = layResp?.rev ?? this.layoutRev;
    if (this.acceptedCache) {
      this.acceptedCache.layout = structuredClone(layResp.layout ?? merged);
      this.acceptedCache.layout_rev = this.layoutRev;
      this.acceptedCache.layout_fingerprint = contentFingerprint(this.acceptedCache.layout);
    }
    return changed;
  }

  // --- our own writes -----------------------------------------------------

  /**
   * Expose the canonical candidate the writer is about to send. The reactive
   * root is replaced only when canonicalization actually changed content
   * (#224 review H1); the accepted fingerprint becomes the candidate's.
   */
  stageConfigCandidate(candidate: ServerConfig): void {
    const fingerprint = contentFingerprint(candidate);
    if (fingerprint !== contentFingerprint(this.config)) this.setConfig(candidate);
    this.configFingerprint = fingerprint;
  }

  /**
   * The server answered our `config/set` for `candidate`. The revision is taken
   * together with the body it belongs to (I2). A reply without `rev` keeps the
   * historical `+1` guess — centralized here, see #500 §15 п.3.
   */
  acceptConfigWrite(candidate: ServerConfig, response: { rev?: unknown; config?: ServerConfig } | null | undefined): void {
    const accepted = response?.config ?? candidate;
    const candidateFingerprint = contentFingerprint(candidate);
    const fingerprint = accepted === candidate ? candidateFingerprint : contentFingerprint(accepted);
    // A graph migration is decided by the server. Its actual body owns the
    // accepted revision; a later optimistic edit must still keep its own draft.
    if (fingerprint !== candidateFingerprint && contentFingerprint(this.config) === candidateFingerprint)
      this.setConfig(accepted);
    this.configFingerprint = fingerprint;
    this.configRev = finiteRevision(response?.rev, this.configRev + 1);
    this.rememberAccepted(accepted, this.acceptedCache?.layout ?? this.layout,
      this.acceptedCache?.layout_rev ?? this.layoutRev, fingerprint);
  }

  /** Paired write (`plan/optimize`, copy, import): both bodies with both revisions. */
  acceptPairWrite(
    config: ServerConfig,
    layout: DeviceLayout,
    response: { config_rev?: unknown; layout_rev?: unknown; config?: ServerConfig; layout?: DeviceLayout } | null | undefined,
  ): void {
    config = response?.config ?? config;
    layout = response?.layout ?? layout;
    this.setConfig(config);
    this.configFingerprint = contentFingerprint(config);
    this.setLayout(layout);
    this.layoutFingerprint = contentFingerprint(layout);
    this.configRev = finiteRevision(response?.config_rev, this.configRev + 1);
    this.layoutRev = finiteRevision(response?.layout_rev, this.layoutRev + 1);
    this.adoptionEpoch++;
    this.rememberAccepted(config, layout);
  }

  /** Our own `layout/update` reply, or its event: revisions are monotonic. */
  noteLayoutRevision(rev: unknown): void {
    if (typeof rev === 'number' && rev > this.layoutRev) this.layoutRev = rev;
  }

  /** Accepted point-wise delta, not every other position still queued locally. */
  acceptLayoutPosition(id: string, position: DeviceLayout[string] | null, rev: unknown): void {
    this.noteLayoutRevision(rev);
    if (!this.acceptedCache) return;
    const layout = { ...this.acceptedCache.layout };
    if (position === null) delete layout[id];
    else layout[id] = structuredClone(position);
    this.acceptedCache.layout = layout;
    this.acceptedCache.layout_rev = Math.max(this.acceptedCache.layout_rev, finiteRevision(rev, this.layoutRev));
    this.acceptedCache.layout_fingerprint = contentFingerprint(layout);
  }

  // --- local staging (bodies only; identity untouched) --------------------

  /** Editor replaced the working config before a write; revision/fingerprint stay. */
  stageLocalConfig(config: ServerConfig | null): void { this.setConfig(config); }
  stageLocalLayout(layout: DeviceLayout): void { this.setLayout(layout); }

  /**
   * Browser-harness seam: smokes and capture scripts drive revisions and
   * fingerprints from outside the card (`card._cfgRev = rev`). Production code
   * never calls this — `test/config-adoption-ownership.test.mjs` pins the only
   * callers to the card's delegate setters.
   */
  seedIdentity(patch: Partial<Pick<MutableConfigAdoption,
    'configRev' | 'layoutRev' | 'configFingerprint' | 'layoutFingerprint'>>): void {
    Object.assign(this, patch);
    if ('configRev' in patch || 'configFingerprint' in patch) this.adoptionEpoch++;
  }

  /**
   * Re-pair fingerprints with the live bodies. Local edits mutate nested
   * config/layout before the debounced write; the cache and the rollback of a
   * rejected physical write need the identity to describe what is actually
   * held (`_cacheSnapshot`, `_rollbackRejectedPhysicalWrites`).
   */
  refreshConfigFingerprint(): void {
    this.configFingerprint = contentFingerprint(this.config);
  }
  refreshLayoutFingerprint(): void {
    this.layoutFingerprint = contentFingerprint(this.layout);
  }

  // --- optimistic writes (#314) -------------------------------------------

  beginOptimistic(previous: ServerConfig, attempted: ServerConfig): OptimisticAttempt<ServerConfig> {
    const attempt = optimisticAttempt(previous, attempted, this.configFingerprint, this.configRev, contentFingerprint);
    this.optimisticAttempts.add(attempt);
    return attempt;
  }

  /**
   * Roll back only the failed candidate this attempt describes. A conflict
   * reload or a newer edit owns a different revision/content and must win.
   */
  rollbackOptimistic(attempt: OptimisticAttempt<ServerConfig>): boolean {
    if (!this.optimisticAttempts.has(attempt)) return false;
    const current = this.config;
    if (!current || this.configRev !== attempt.revision
        || contentFingerprint(current) !== attempt.attemptedFingerprint) return false;
    this.setConfig(attempt.previous);
    this.configFingerprint = attempt.previousFingerprint;
    return true;
  }

  // --- warm cache -----------------------------------------------------------

  /** Restore from `LS_CFG`; a cache written before fingerprints recomputes them. */
  restoreCached(cached: Partial<CachedStructuralSnapshot> | null | undefined): boolean {
    if (this.config || this.acceptedCache) return false;
    const config = cached?.config;
    if (!config || !Array.isArray(config.spaces)) return false;
    this.setConfig(config);
    this.configRev = cached?.rev || 0;
    this.configFingerprint = cached?.config_fingerprint || contentFingerprint(config);
    this.setLayout(cached?.layout || {});
    this.layoutRev = cached?.layout_rev || 0;
    this.layoutFingerprint = cached?.layout_fingerprint || contentFingerprint(this.layout);
    this.adoptionEpoch++;
    return true;
  }

  /** Retire a foreign HA authority, never turn its revision into a cold hint. */
  resetContext(): void {
    this.acceptedCache = null;
    this.optimisticAttempts = new WeakSet();
    this.setConfig(null); this.setLayout({});
    this.configRev = this.layoutRev = 0;
    this.configFingerprint = this.layoutFingerprint = '';
    this.adoptionEpoch++;
  }

  // Only reuse a fresh hash from this synchronous acceptance. Other callers
  // retain recomputation after their body-replacement callbacks.
  private rememberAccepted(config: ServerConfig, layout: DeviceLayout, layoutRev = this.layoutRev,
    freshConfigFingerprint?: string): void {
    this.acceptedCache = {
      config: structuredClone(config), rev: this.configRev,
      config_fingerprint: freshConfigFingerprint ?? contentFingerprint(config),
      layout: structuredClone(layout), layout_rev: layoutRev,
      layout_fingerprint: contentFingerprint(layout),
    };
  }

  /** Only accepted documents enter LS_CFG; an optimistic draft is not a revision. */
  snapshot(virtualLights: unknown): CachedStructuralSnapshot | null {
    return this.acceptedCache ? { ...this.acceptedCache, virtual_lights: virtualLights } : null;
  }
}

/**
 * #842 K2: an editor write refused because preparing it would delete plan
 * objects (R). Nothing was sent and the live config is unchanged; the refusal
 * itself asks the K3 question, so callers show no generic error toast.
 */
export const GEOMETRY_CLEANUP_REFUSED = 'geometry-cleanup-required';
export const isGeometryCleanupRefusal = (error: unknown): boolean =>
  (error as { code?: unknown } | null)?.code === GEOMETRY_CLEANUP_REFUSED;

/** The card's deferred config write as the immediate writers see it. */
export interface DeferredConfigWrite { (): void; pending(): boolean; cancel(): void }

/**
 * #842 K4: an immediate write carries the content of a pending deferred write,
 * so it cancels that timer. Its restorer re-arms the deferred write once, and
 * only when the failed attempt was rolled back (`rollbackOptimistic` → true or
 * the writer's own rollback): after a conflict or a newer adoption the general
 * reload policy owns the config. When fired, it writes the live config of that
 * moment, never a candidate saved in advance (K5).
 */
export function supersedeDeferredWrite(write: DeferredConfigWrite): (rolledBack: boolean) => void {
  const wasPending = write.pending();
  if (wasPending) write.cancel();
  let restored = false;
  return (rolledBack) => {
    if (!wasPending || !rolledBack || restored) return;
    restored = true;
    write();
  };
}

/** What every other module holds: the owner with its identity fields read-only. */
export type ConfigAdoption = Readonly<MutableConfigAdoption>;
export const createConfigAdoption = (
  onBodyReplaced?: (field: BodyField, previous: unknown) => void,
): ConfigAdoption => new MutableConfigAdoption(onBodyReplaced);

// ---------------------------------------------------------------------------
// Host side effects and the single gated sequence.

interface Clearable { clear(): void }

export interface ConfigAdoptionHostPort extends PlanHostProvider {
  _adoption: ConfigAdoption;
  _space: string;
  _model: unknown[];
  _virtualLights: VirtualLightSnapshot;
  _capturedSnapshotVirtual: string;
  _geometryHistory: Clearable;
  _devicePositionHistory: Clearable & { removeWhere?: (predicate: (command: {
    before: DeviceEditorHistoryState; after: DeviceEditorHistoryState;
  }) => boolean) => number; readonly revalidateOnBaseline?: boolean; readonly baselinePinned?: boolean;
    commands?: () => readonly {before: DeviceEditorHistoryState; after: DeviceEditorHistoryState}[] };
  _pendingPhysicalWrites: Clearable;
  _canOptimizeUndo: boolean;
  _undoKind: 'optimize' | 'import' | 'space_delete' | null;
  _serverCanWrite: boolean | null;
  _regSignature: string;
  _continuity: {
    readonly hasCompleteFrame: boolean;
    readonly state: string;
    readonly awaitingAssetRecovery: boolean;
    note(event: string, detail?: Record<string, unknown>): void;
    assetUnavailable(path: string): void;
  };
  _signer: {
    prepareImage(hass: unknown, url: string): Promise<boolean>;
    imageRetryBlocked(hass: unknown, url: string): boolean;
    retryTemporaryLater(hass: unknown, url: string, retry: () => void): void;
  };
  _cancelDeviceDrag(): unknown;
  _clearRoomFocus(pointer?: boolean): void;
  _cancelCameraTransition(commitTarget?: boolean, keepPresented?: boolean): void;
  _clearGeometryGesture(): void;
  _seedDecorStyle(cfg: ServerConfig | null): void;
  _adoptConfigCapabilities(response: unknown): void;
  _adoptCoordinateEvidence?(response: AuthoritativeConfigResponse, layout: LayoutResponse | null | undefined): void;
  _candidateBackdrop(config: ServerConfig | null): string;
  _scheduleLoadRetry(force?: boolean): void;
  _beginContinuityCandidate(reason: string, dataReady: boolean): number;
  _syncDecorAssets(config: ServerConfig | null): Promise<void>;
  _adoptInitialSpace(models: unknown[], authoritative?: boolean): unknown;
  _resumePendingNavMode(): boolean;
  _cacheSnapshot(): void;
}

/**
 * Turn authoritative responses into host state — the former
 * `_adoptStructuralResponses`, side effects in the same order. Equal payloads
 * keep their object references and geometry epoch; equal revisions never hide
 * changed content (#73 §9.4).
 */
export function adoptStructuralResponses(
  host: ConfigAdoptionHostPort,
  cfgResp: AuthoritativeConfigResponse | null | undefined,
  layResp?: LayoutResponse | null,
  screenEvent = false,
): { configChanged: boolean; layoutChanged: boolean } {
  const adoption = host._adoption;
  const hadConfig = !!adoption.config;
  const { configChanged, layoutChanged } = adoption.adoptResponses(cfgResp ?? {}, layResp,
    () => {
      // A genuinely different baseline invalidates local geometry undo. A
      // reconnect echo with identical content deliberately does not.
      host._geometryHistory.clear();
      retireDeviceBaseline(host._devicePositionHistory);
      host._cancelDeviceDrag();
      host._pendingPhysicalWrites.clear();
      host._clearRoomFocus(true);
      // #82: a new structural baseline owns the viewport. Freeze the last
      // painted camera frame before replacing geometry so an obsolete target
      // cannot settle against the new content frame.
      host._cancelCameraTransition(false);
      if (hadConfig) host._clearGeometryGesture();
    },
    () => {
      host._cancelCameraTransition(false);
      retireDeviceBaseline(host._devicePositionHistory);
      host._cancelDeviceDrag();
    });
  if (configChanged) host._seedDecorStyle(adoption.config);
  if (cfgResp && ('virtual_lights' in cfgResp || 'config' in cfgResp)) {
    const nextVirtualLights = screenEvent ? { ...host._virtualLights, configRev: adoption.configRev } : adoptVirtualLightServerSnapshot(
      host._virtualLights,
      cfgResp.virtual_lights as VirtualLightWireSnapshot | null | undefined,
      adoption.configRev,
      'virtual_lights' in cfgResp,
    );
    if (virtualLightFingerprint(nextVirtualLights) !== virtualLightFingerprint(host._virtualLights)) {
      host._virtualLights = nextVirtualLights;
      host._capturedSnapshotVirtual = '';
    }
  }

  // A durable ordinary profile write invalidates the one-deep Optimize/Import undo.
  host._canOptimizeUndo = !!(cfgResp?.can_optimize_undo || layResp?.can_optimize_undo);
  if (!screenEvent) host._adoptConfigCapabilities(cfgResp);
  host._undoKind = (cfgResp?.undo_kind || layResp?.undo_kind || null) as 'optimize' | 'import' | 'space_delete' | null;
  if (typeof cfgResp?.can_write === 'boolean') host._serverCanWrite = cfgResp.can_write;
  if (cfgResp && !screenEvent) host._adoptCoordinateEvidence?.(cfgResp, layResp);
  if (configChanged) host._continuity.note('config-candidate', { configRev: adoption.configRev });
  if (layoutChanged) host._continuity.note('layout-candidate', { layoutRev: adoption.layoutRev });
  return { configChanged, layoutChanged };
}

export type AdoptionReason =
  | 'structural-response' | 'config-reload' | 'summary-recovery'
  | 'space-delete' | 'optimize-undo' | 'import-apply' | 'external-screens-event';

export interface GatedAdoptionInput {
  cfgResp?: AuthoritativeConfigResponse | null;
  layResp?: LayoutResponse | null;
  reason: AdoptionReason;
  /**
   * `reload` — the three re-read paths; after adoption the shared tail runs
   * (decor assets, initial space, pending nav mode, cache snapshot).
   * `post-write` — a path that just completed its own paired write and
   * re-reads; the sequence ends at adoption, the caller keeps its own tail.
   */
  profile: 'reload' | 'post-write' | 'screen-event';
  /** Runs once the gate passed, before adoption (connection flags of the initial load). */
  beforeAdopt?: () => void;
  /**
   * Runs synchronously at the end of the sequence, in the same task as the
   * adoption. Work that must reach the renderer together with the adopted
   * body belongs here and nowhere else: the caller resumes only after
   * `await`, and by then Lit has already flushed an update on the adopted
   * config, so the same work done there costs a second config epoch, a
   * second model build and a second paint of the whole plan (#520).
   */
  afterAdopt?: () => void;
  /**
   * Request-scoped ownership (#543). Callers that crossed an async transport
   * boundary provide a claim captured before that boundary. The common gate
   * checks it again around its own backdrop await so a superseded response can
   * never reach structural adoption or the reload tail.
   */
  isCurrent?: () => boolean;
  /** A covered 3D reload with no usable frame may adopt without optional ink. */
  canAdoptWithoutBackdrop?: () => boolean;
}

export type GatedAdoptionResult =
  | { status: 'asset-wait' }
  | { status: 'superseded' }
  | { status: 'adopted'; spaceChanged: boolean };

/**
 * The one adoption sequence (#500 §6.3): compare → backdrop readiness gate →
 * continuity candidate → adopt → profile tail → `afterAdopt`. On `asset-wait`
 * the accepted frame remains visible while a scheduled or manual retry is pending.
 *
 * Everything from the adoption to the end of this function runs in one task,
 * uninterrupted by a render: that atomicity is what keeps a cold start at one
 * model build for the adopted config (#520).
 */
export async function adoptAuthoritativeGated(
  host: ConfigAdoptionHostPort,
  input: GatedAdoptionInput,
): Promise<GatedAdoptionResult> {
  const isCurrent = input.isCurrent ?? (() => true);
  if (!isCurrent()) return { status: 'superseded' };
  const { cfgResp, layResp } = input;
  const adoption = host._adoption;
  const candidateConfig = configOf(cfgResp);
  const screenEvent = input.profile === 'screen-event';
  if (screenEvent && (layResp != null || cfgResp?.rev !== adoption.configRev + 1
    || input.reason !== 'external-screens-event'
    || !externalScreenOnlyCandidate(adoption.config, candidateConfig))) return { status: 'superseded' };
  const structuralChanged = (cfgResp != null
      && contentFingerprint(candidateConfig) !== adoption.currentConfigFingerprint())
    || (layResp != null && contentFingerprint(layResp.layout ?? {}) !== adoption.currentLayoutFingerprint());
  const recoveringBackdrop = cfgResp != null && host._continuity.awaitingAssetRecovery;
  let recoveredBackdrop = false;
  if (structuralChanged || recoveringBackdrop) {
    const firstView = input.profile === 'reload' && !adoption.config
      && !host._continuity.hasCompleteFrame && host._continuity.state === 'steady';
    const plan = planHostOf(host);
    const path = host._candidateBackdrop(candidateConfig);
    const backdrop = host._signer.prepareImage(plan, path);
    if (firstView) {
      // Cold startup can prepare its geometry while the optional backdrop
      // signs and decodes. The startup presentation owns the visual wait.
      void backdrop.catch(() => undefined);
    } else {
      const assetReady = await backdrop;
      if (!isCurrent()) return { status: 'superseded' };
      recoveredBackdrop = assetReady && recoveringBackdrop;
      if (!assetReady) {
        host._continuity.note('asset-failed');
        if (input.profile !== 'reload' || !input.canAdoptWithoutBackdrop?.()) {
          if (host._signer.imageRetryBlocked(plan, path)) {
            host._continuity.assetUnavailable(path);
            host._signer.retryTemporaryLater(plan, path, () => host._scheduleLoadRetry(true));
          } else host._scheduleLoadRetry(true);
          return { status: 'asset-wait' };
        }
      }
    }
  }
  // No await follows this check before `adoptStructuralResponses`; JavaScript's
  // run-to-completion makes the winning response and its synchronous tail one
  // atomic adoption task (#520, #543).
  if (!isCurrent()) return { status: 'superseded' };
  if (recoveredBackdrop
      || (structuralChanged && host._continuity.hasCompleteFrame && host._continuity.state === 'steady')) {
    host._beginContinuityCandidate(input.reason, true);
  }
  input.beforeAdopt?.();
  const visibleSpace = host._space;
  adoptStructuralResponses(host, cfgResp, layResp, screenEvent);
  if (input.profile === 'reload' || screenEvent) {
    void host._syncDecorAssets(candidateConfig).catch(() => undefined);
    host._adoptInitialSpace(host._model, true);
    host._resumePendingNavMode();
    host._cacheSnapshot();
  }
  input.afterAdopt?.();
  return { status: 'adopted', spaceChanged: host._space !== visibleSpace };
}
