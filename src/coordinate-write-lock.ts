import { html, nothing, type TemplateResult } from 'lit';
import type { ConfigAdoption, LayoutResponse } from './config-adoption';
import type { HaPlanHost } from './ha-plan-host';
import type { PlanHost } from './plan-host';
import { readAuthoritativeCardConfig, type AuthoritativeConfigResponse } from './version-recovery-card';
import { contentFingerprint } from './visual-continuity';

type ServerPair = [AuthoritativeConfigResponse, LayoutResponse];
interface PendingSave { (): void; cancel(): void; pending(): boolean }
interface PausedSaves { config: boolean; layout: boolean; attempts: number; ready: Promise<void>; release(): void }

/** Card members the lock reads and drives; HouseplanCard is the only owner. */
export interface CoordinateWriteLockHost {
  readonly isConnected: boolean;
  readonly ownerDocument: Document;
  readonly planHost: PlanHost;
  readonly _haPlanHost?: HaPlanHost;
  readonly _injectedPlanHost?: PlanHost;
  readonly _adoption: ConfigAdoption;
  readonly _read: { readonly pending: boolean; defer(): void };
  readonly _loadRetryTimer?: number;
  readonly _hasPlanWritePermission: boolean;
  readonly _kiosk: boolean;
  readonly _mode: string;
  readonly _modeTransitionBusy: boolean;
  readonly _cfgWriting: boolean;
  readonly _dirtyPos: ReadonlySet<string>;
  readonly _sentPos: ReadonlyMap<string, unknown>;
  readonly _markerDialog: unknown;
  readonly _settingsDialog: unknown;
  readonly _spaceDialog: unknown;
  readonly _importDialog: unknown;
  readonly _backupImportDialog: unknown;
  readonly _geometryHistory: { clear(): void };
  readonly _devicePositionHistory: { clear(): void };
  readonly _saveConfigDebounced: PendingSave;
  readonly _persistLayout: PendingSave;
  _serverCanWrite: boolean | null;
  _floorPendingMode: unknown;
  _editorModeRequest: number;
  requestUpdate(): void;
  _t(key: 'version_mismatch.coordinate_update' | 'version_mismatch.coordinate_data'
    | 'version_mismatch.coordinate_draft_discarded' | 'continuity.restore_plan' | 'title.close_editor'): string;
  _showToast(message: string, id?: string): void;
  _adoptConfigCapabilities(response: unknown): void;
  _loadFromServer(): Promise<void>;
  _onConnReady(pair?: ServerPair): void;
  _scheduleLoadRetry(force?: boolean, delay?: number): void;
  _cancelPendingWarmMode(): void;
  _cancelDeviceDrag(): unknown;
  _clearGeometryGesture(): void;
  _retireRouteDialogs(): void;
  _setMode(mode: 'view', animate?: boolean): void;
}

/** Keeps the HA plan read-only until the server proves its coordinate format (#1858). */
export class CoordinateWriteLock {
  private saves?: PausedSaves;
  private recheckTicket?: object;

  constructor(private readonly host: CoordinateWriteLockHost) {}

  get writesAllowed(): boolean {
    return !!this.host._injectedPlanHost || this.host._haPlanHost?.coordinatesWritable === true;
  }

  get incompatible(): boolean {
    const status = this.host._haPlanHost?.coordinateWriteStatus;
    return !this.host._injectedPlanHost && (status === 'update-integration' || status === 'incompatible-plan');
  }

  get revalidating(): boolean {
    return !this.host._injectedPlanHost && this.host._haPlanHost?.coordinateWriteStatus === 'revalidating';
  }

  get rechecking(): boolean { return !!this.recheckTicket; }
  get pausedSaves(): Readonly<PausedSaves> | undefined { return this.saves; }

  /** Remember a save requested during the pause; false means save as usual. */
  holdSave(kind: 'config' | 'layout'): boolean {
    if (!this.saves) return false;
    this.saves[kind] = true;
    return true;
  }

  observeEnvironment(wasConnected: boolean, authorityChanged: boolean): void {
    if (this.host._injectedPlanHost) return;
    if (authorityChanged && (wasConnected || this.saves)) {
      this.cancelRecheck();
      this.dropEditor();
    } else if (this.revalidating && !this.saves) this.pauseEditor();
  }

  adoptEvidence(response: AuthoritativeConfigResponse, layout: LayoutResponse | null | undefined): void {
    const h = this.host, host = h._haPlanHost;
    if (h._injectedPlanHost || !host) return;
    const paired = Number.isSafeInteger(response.rev) && Number.isSafeInteger(layout?.rev);
    if (host.acceptCoordinateEvidence(response, paired) && !host.coordinatesWritable)
      this.dropEditor();
    else if (!paired && host.coordinateWriteStatus !== 'compatible' && host.environment.connected) {
      h._read.defer();
      queueMicrotask(() => { if (h._read.pending) void h._loadFromServer(); });
    }
  }

  cancelRecheck(): void { this.recheckTicket = undefined; }

  private pauseEditor(): void {
    const h = this.host;
    let release!: () => void;
    const ready = new Promise<void>(resolve => { release = resolve; });
    this.saves = { config: h._saveConfigDebounced.pending(), layout: h._persistLayout.pending(),
      attempts: 0, ready, release };
    h._saveConfigDebounced.cancel();
    h._persistLayout.cancel();
    h._floorPendingMode = null;
    ++h._editorModeRequest;
  }

  /** Revalidate a same-owner socket with raw reads, independently of the
   * paused queue. Identical accepted bodies need no render-time adoption. */
  async recheck(): Promise<void> {
    const h = this.host, host = h._haPlanHost, paused = this.saves;
    if (!paused || this.recheckTicket || h._loadRetryTimer !== undefined || !host?.environment.connected
      || !this.revalidating || h.ownerDocument.visibilityState === 'hidden') return;
    const owner = host.authorityKey, connection = host.environment.connectionRevision;
    const ticket = this.recheckTicket = {};
    paused.attempts++;
    const current = () => h.isConnected && h.planHost === host && this.recheckTicket === ticket
      && host.authorityKey === owner && host.environment.connected && host.environment.connectionRevision === connection;
    let freshPair: ServerPair | undefined;
    try {
      const pair = await Promise.all([readAuthoritativeCardConfig(host),
        host.request<LayoutResponse>({ type: 'houseplan/layout/get' })]);
      const [config, layout] = pair;
      if (!current()) return;
      const saved = h._adoption.snapshot(null);
      const samePair = !!saved && saved.rev === config.rev && saved.layout_rev === layout.rev
        && saved.config_fingerprint === contentFingerprint(config.config)
        && saved.layout_fingerprint === contentFingerprint(layout.layout ?? {});
      if (samePair) {
        h._adoptConfigCapabilities(config);
        if (typeof config.can_write === 'boolean') h._serverCanWrite = config.can_write;
        host.acceptCoordinateEvidence(config, true);
      }
      const savedWrites = this.saves;
      const queued = !!(savedWrites?.config || savedWrites?.layout || h._cfgWriting || h._sentPos.size);
      if (!samePair || !host.coordinatesWritable) {
        this.dropEditor();
        host.invalidateCoordinateEvidence();
        freshPair = pair;
      } else if (!h._hasPlanWritePermission && (h._mode !== 'view' || queued)) {
        this.dropEditor();
        freshPair = pair;
      } else {
        this.saves = undefined;
        savedWrites?.release();
        if (savedWrites?.config) h._saveConfigDebounced();
        if (savedWrites?.layout) h._persistLayout();
        if (!queued) freshPair = pair;
      }
      h.requestUpdate();
    } catch {
      if (current()) {
        if (paused.attempts < 4) h._scheduleLoadRetry(true, 1000 * 2 ** (paused.attempts - 1));
        else this.leave();
      }
      return;
    } finally {
      if (this.recheckTicket === ticket) this.recheckTicket = undefined;
    }
    if (h.isConnected && h.planHost === host && host.environment.connected) h._onConnReady(freshPair);
  }

  readonly leave = (): void => {
    const h = this.host;
    if (!this.revalidating) return;
    this.dropEditor();
    h._haPlanHost?.invalidateCoordinateEvidence();
    const saved = h._adoption.snapshot(null);
    if (saved) {
      // If the server stays unavailable, View still needs the last confirmed
      // plan and positions, independent of the discarded optimistic bodies.
      h._adoption.refreshConfigFingerprint();
      h._adoption.refreshLayoutFingerprint();
      h._adoption.adoptResponses({ config: structuredClone(saved.config), rev: saved.rev },
        { layout: structuredClone(saved.layout), rev: saved.layout_rev }, () => {}, () => {});
    }
    this.cancelRecheck();
    h._scheduleLoadRetry(true);
  };

  leaveRoute(): void {
    if (!this.revalidating) return;
    this.cancelRecheck();
    this.dropEditor();
    this.host._haPlanHost?.invalidateCoordinateEvidence();
  }

  private dropEditor(): void {
    const h = this.host, paused = this.saves;
    const usingEditor = h._mode !== 'view' || h._modeTransitionBusy;
    const writing = !!(paused?.config || paused?.layout || h._saveConfigDebounced.pending()
      || h._persistLayout.pending() || h._cfgWriting || h._dirtyPos.size || h._sentPos.size);
    this.saves = undefined;
    paused?.release();
    h._floorPendingMode = null;
    h._cancelPendingWarmMode();
    h._saveConfigDebounced.cancel();
    h._persistLayout.cancel();
    if (usingEditor || writing || h._markerDialog || h._settingsDialog || h._spaceDialog
        || h._importDialog || h._backupImportDialog) {
      h._cancelDeviceDrag();
      h._clearGeometryGesture();
      h._geometryHistory.clear();
      h._devicePositionHistory.clear();
      h._retireRouteDialogs();
      h._setMode('view', false);
    }
    if (writing) h._showToast(h._t('version_mismatch.coordinate_draft_discarded'), 'version_mismatch.coordinate_draft_discarded');
    h.requestUpdate();
  }

  renderUpdateNotice(): TemplateResult | typeof nothing {
    const h = this.host, status = h._haPlanHost?.coordinateWriteStatus;
    if (!this.incompatible || h._kiosk || !h._hasPlanWritePermission || !h.planHost.environment.permissions.admin) return nothing;
    const key = status === 'update-integration' ? 'version_mismatch.coordinate_update' : 'version_mismatch.coordinate_data';
    return html`<aside class="hpf-notice" data-hp="coordinate-update-notice" role="status">
      <ha-icon class="hpf-notice-icon" icon="mdi:update" aria-hidden="true"></ha-icon>
      ${h._t(key)}
    </aside>`;
  }

  renderPauseNotice(): TemplateResult {
    return html`
        <aside class="hpf-notice">
          <span role="status">${this.host._t('continuity.restore_plan')}</span>
          <button type="button" class="btn" @click=${this.leave}>${this.host._t('title.close_editor')}</button>
        </aside>`;
  }
}
