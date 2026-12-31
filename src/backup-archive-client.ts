import { captureToast } from './toast-presentation';
/** Editor-only portable transfer: opaque server candidates, never client-side import parsing. */
import { callout, disclosure } from './editors/form-kit';
import { html, nothing, type TemplateResult } from 'lit';
import type { I18nKey } from './i18n';
import type { ToolsI18nKey } from './i18n/tools';
import { planHostOf, type PlanHostProvider } from './ha-plan-host';
import type { PlanHost, HouseplanHttpPath } from './plan-host';
import { readPlanGeometryDiagnostic, type PlanGeometryDiagnostic } from './plan-object-reference';
import { readHousePrefix } from './house-transfer-prefix';
import type { DevItem } from './types';

export type RecoveryKind = 'radar' | 'vacuum' | 'controls' | 'value';
export interface RecoveryReport {
  version: number; total: number; remaining: number;
  counts: Partial<Record<RecoveryKind, number>>;
  examples: Array<{ kind: RecoveryKind; marker_id: string; name: string; count: number }>;
}
export interface ArchiveSummary {
  transfer_kind?: 'house';
  complete: boolean;
  images: number;
  missing: Array<{ name: string; reason: string; kind: string; owner_id: string }>;
  snapshot: Array<{ obtained_at: number }>;
  snapshot_ignored_off?: boolean;
  recovery?: RecoveryReport;
}
export interface ArchiveExport extends ArchiveSummary { archive: true; token: string; filename: string }
export interface BackupExportState {
  kind: 'full' | 'space' | 'house'; planOnly: boolean; busy: boolean; error: string; archive?: ArchiveExport;
  preparedJson?: LegacyExport;
  diagnostic?: PlanGeometryDiagnostic;
}
interface TransferHost extends PlanHostProvider {
  isConnected: boolean;
  _space: string;
  readonly _devices?: readonly DevItem[];
  readonly _haHouseTransferApi?: number | null;
  _backupExportDialog: BackupExportState | null;
  _showToast(message: string, id?: string): void;
  _t(key: I18nKey, values?: Record<string, string>): string;
}
interface LegacyExport { archive?: false; document: unknown; filename: string; recovery?: RecoveryReport }
interface PreviewReply {
  token: string; preview: Record<string, unknown>; expected_config_rev: number; expected_layout_rev: number;
}
interface TransferOwner { port: PlanHost; key: object; revision: number; house?: boolean }

/** Add appearance hints to a saved space, not overrides to live markers. */
export function withSpaceExportIcons(document: unknown, icons: ReadonlyMap<string, string>): unknown {
  const space = document as {
    kind?: string; transfer?: { plan_only?: boolean };
    payload?: { config?: { markers?: Array<{ id?: string }> }; layout?: Record<string, unknown> };
  } | null;
  if (space?.kind !== 'space' || space.transfer?.plan_only || !icons.size) return document;
  const ids = new Set([
    ...Object.keys(space.payload?.layout || {}),
    ...(space.payload?.config?.markers || []).flatMap(marker => marker.id ? [marker.id] : []),
  ]);
  const entries = [...icons].filter(([id, icon]) => ids.has(id) && /^mdi:[a-z0-9-]{1,124}$/.test(icon));
  return entries.length ? { ...space, static_device_icons: Object.fromEntries(entries) } : document;
}

function transferError(code: string, response?: unknown): Error & { code: string } {
  return Object.assign(new Error(code), { code, geometry_object: readPlanGeometryDiagnostic(response) });
}

export class BackupArchiveClient {
  private exportEpoch = 0;
  private exportAbort?: AbortController;
  private importAbort?: AbortController;
  private exportToken?: string;
  private importToken?: string;
  private importOperation?: string;
  private pendingImportCancels = new Map<string, TransferOwner>();
  private exportOwner?: TransferOwner;
  private importOwner?: TransferOwner;
  private cleanup: Promise<void> = Promise.resolve();

  public constructor(private readonly host: TransferHost) {}

  private owner(): TransferOwner {
    const port = planHostOf(this.host);
    return { port, key: port.authorityKey, revision: port.writeAuthorityRevision };
  }
  private current(owner: TransferOwner, cleanup = false): boolean {
    const port = planHostOf(this.host);
    return port.authorityKey === owner.key && (cleanup || port.writeAuthorityRevision === owner.revision);
  }

  public discard(token: string, owner = this.owner(), house = owner.house): void {
    if (token) this.cleanup = this.cleanup.then(async () => {
      if (this.current(owner, true)) await owner.port.request({ type: 'houseplan/backup/cancel', token,
        ...(house ? { transfer_kind: 'house' } : {}) });
    }).catch(() => undefined);
  }

  public cancelExport(): void {
    this.exportEpoch++;
    this.exportAbort?.abort();
    if (this.exportToken) this.discard(this.exportToken, this.exportOwner);
    this.exportToken = undefined;
  }

  public cancelImport(): void {
    this.importAbort?.abort();
    if (this.importOperation) this.discardImport(this.importOperation);
    else if (this.importToken) this.discard(this.importToken, this.importOwner);
    this.importToken = undefined;
    this.importOperation = undefined;
  }

  private discardImport(operation: string, owner = this.importOwner ?? this.owner()): void {
    this.pendingImportCancels.set(operation, owner);
    this.cleanup = this.cleanup.then(() => this.flushImportCancels()).catch(() => undefined);
  }

  private async flushImportCancels(): Promise<void> {
    for (const [operation_id, owner] of this.pendingImportCancels) {
      if (this.current(owner, true)) await owner.port.request({ type: 'houseplan/backup/cancel', operation_id,
        ...(owner.house ? { transfer_kind: 'house' } : {}) });
      this.pendingImportCancels.delete(operation_id);
    }
  }

  public dispose(): void { this.cancelExport(); this.cancelImport(); }

  public selectKind(kind: 'full' | 'space' | 'house'): void {
    const state = this.host._backupExportDialog;
    const c = planHostOf(this.host).capabilities;
    if (kind === 'full' ? !c.installationBackup : !c.planTransfer) return;
    if (kind === 'house' && this.host._haHouseTransferApi !== 1) return;
    if (!state || state.busy) return;
    this.cancelExport();
    this.host._backupExportDialog = { ...state, kind, planOnly: !c.installationBackup, archive: undefined, preparedJson: undefined, diagnostic: undefined, error: '' };
  }

  private async fetch(path: HouseplanHttpPath, init: RequestInit, owner: TransferOwner): Promise<Response> {
    if (!this.current(owner)) throw transferError('context-changed');
    const response = await owner.port.http.request(path, init);
    if (!this.current(owner)) throw transferError('context-changed');
    return response;
  }

  public async preview(file: File): Promise<PreviewReply> {
    this.cancelImport();
    const controller = new AbortController();
    this.importAbort = controller;
    const owner = this.owner(); this.importOwner = owner;
    await this.cleanup;
    if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const prefix = await readHousePrefix(file);
    if (prefix.kind === 'unsupported') throw transferError('unsupported-transfer');
    const house = prefix.kind === 'house';
    owner.house = house;
    if (house && (!owner.port.capabilities.planTransfer || this.host._haHouseTransferApi !== 1)) {
      throw transferError('house_transfer_update_required'); // no upload to an old backend
    }
    const zip = prefix.zip || file.name.toLowerCase().endsWith('.zip');
    if (zip && !house && !owner.port.capabilities.installationBackup) throw transferError('invalid_format');
    if (zip && !house && !owner.port.environment.permissions.admin) throw transferError('zip_admin_only');
    if (zip) await this.flushImportCancels();
    if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    const operation = zip ? Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('') : undefined;
    this.importOperation = operation;
    try {
      const response = await this.fetch(house ? '/api/houseplan/transfer/import/preview' : zip ? '/api/houseplan/backup/import/preview'
        : '/api/houseplan/import/preview?duplicate_policy=skip', {
        method: 'POST', body: file, signal: controller.signal,
        headers: { 'content-type': zip ? 'application/zip' : 'application/json',
          ...(operation ? { 'x-houseplan-operation': operation } : {}) },
      }, owner);
      const fallback = response.status === 413 ? 'zip_limit' : zip ? 'zip_invalid' : 'invalid_format';
      const data = await response.json().catch(() => { throw transferError(fallback); }) as PreviewReply & { error?: string };
      if (!this.current(owner)) throw transferError('context-changed');
      if (!response.ok || data.error) throw transferError(data.error || fallback, data);
      if ((house && data.preview.kind !== 'house') || (!house && data.preview.kind === 'house')
        || (data.preview.kind === 'space' || data.preview.kind === 'house' ? !owner.port.capabilities.planTransfer : !owner.port.capabilities.installationBackup)) {
        this.discard(data.token, owner);
        throw transferError('invalid_format');
      }
      if (controller.signal.aborted) {
        if (zip) this.discard(data.token, owner);
        throw new DOMException('Cancelled', 'AbortError');
      }
      if (zip) this.importToken = data.token;
      return data;
    } catch (error: unknown) {
      if (operation) this.discardImport(operation, owner);
      if (this.importOperation === operation) this.importOperation = undefined;
      throw error;
    }
  }

  public async export(metadata: { card_version: string }, errorText: (error: unknown) => string): Promise<void> {
    const showToast = captureToast(this.host);
    const host = this.host, state = host._backupExportDialog, owner = this.owner();
    if (!state || state.busy || !owner.port.environment.ready) return;
    owner.house = state.kind === 'house';
    if (owner.house && (host._haHouseTransferApi !== 1 || !owner.port.capabilities.planTransfer)) return;
    this.exportOwner = owner;
    const epoch = ++this.exportEpoch;
    this.exportAbort?.abort();
    const controller = new AbortController();
    this.exportAbort = controller;
    const owns = () => this.exportEpoch === epoch && host.isConnected && !!host._backupExportDialog && this.current(owner);
    host._backupExportDialog = { ...state, busy: true, diagnostic: undefined, error: '' };
    try {
      await this.cleanup;
      if (!owns()) return;
      const spaceId = host._space;
      const icons = new Map(state.kind === 'space' && !state.planOnly && owner.port.capabilities.installationBackup
        ? (host._devices || []).filter(device => device.space === spaceId).map(device => [device.id, device.icon]) : []);
      const result = state.archive || state.preparedJson || await owner.port.request<ArchiveExport | LegacyExport>({
        type: 'houseplan/export/create', kind: state.kind,
        ...(state.kind === 'space' ? { space_id: spaceId, plan_only: !owner.port.capabilities.installationBackup || state.planOnly } : {}),
        ...(state.kind === 'house' ? { plan_only: true } : {}),
        ...(state.kind === 'full' && owner.port.environment.permissions.admin ? { archive: true } : {}),
        card_version: metadata.card_version,
      });
      if (!owns()) {
        if (result.archive === true) this.discard(result.token, owner);
        return;
      }
      let blob: Blob;
      if (result.archive === true) {
        this.exportToken = result.token;
        if ((!result.complete || result.recovery?.total) && !state.archive) {
          host._backupExportDialog = { ...state, archive: result, busy: false, error: '' };
          return; // A second, distinctly labelled action is the consent.
        }
        const house = result.transfer_kind === 'house';
        if (house !== !!owner.house) throw transferError('invalid_format');
        const response = await this.fetch(house
          ? `/api/houseplan/transfer/export/${encodeURIComponent(result.token)}?confirm_missing_content=${result.complete ? '0' : '1'}`
          : `/api/houseplan/backup/export/${encodeURIComponent(result.token)}`, {
          method: house ? 'GET' : 'POST', signal: controller.signal,
          ...(!house ? { headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ confirm_missing_content: !result.complete }) } : {}),
        }, owner);
        if (!response.ok) {
          const error = await response.json().catch(() => ({})) as { error?: string };
          throw transferError(error.error || (response.status === 413 ? 'zip_limit' : 'zip_invalid'), error);
        }
        if (response.headers.get('content-type')?.split(';')[0] !== 'application/zip') throw transferError('zip_invalid');
        blob = await response.blob();
        if (this.exportEpoch === epoch) this.exportToken = undefined;
      } else {
        const document = state.preparedJson ? result.document : withSpaceExportIcons(result.document, icons);
        if (result.recovery?.total && !state.preparedJson) {
          host._backupExportDialog = { ...state, preparedJson: { ...result, document }, busy: false, error: '' };
          return;
        }
        blob = new Blob([JSON.stringify(document, null, 2) + '\n'], { type: 'application/json;charset=utf-8' });
      }
      if (!owns()) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = result.filename;
      anchor.style.display = 'none'; document.body.append(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
      host._backupExportDialog = null;
      showToast(host._t('backup.export_done'), 'backup.export_done');
    } catch (error: unknown) {
      if (owns()) {
        if (this.exportToken) this.discard(this.exportToken, owner);
        this.exportToken = undefined;
        host._backupExportDialog = { ...state, archive: undefined, preparedJson: undefined, busy: false, diagnostic: readPlanGeometryDiagnostic(error), error: errorText(error) };
      }
    }
  }
}

export function renderRecoveryReport(t: (key: ToolsI18nKey, values?: Record<string, string>) => string,
  report?: RecoveryReport, exporting = false): TemplateResult | typeof nothing {
  if (!report?.total) return nothing;
  const reasons: Record<RecoveryKind, ToolsI18nKey> = {
    radar: 'backup.recovery.reason.radar', vacuum: 'backup.recovery.reason.vacuum',
    controls: 'backup.recovery.reason.controls', value: 'backup.recovery.reason.value',
  };
  return html`${callout({ className:'backupwarn', kind:'warning', role:'status', hook:'backup-recovery', body:html`<div class="backupdetailrows">
    <b>${t(exporting ? 'backup.recovery.export_title' : 'backup.recovery.import_title')}</b>
    <p>${t(exporting ? 'backup.recovery.export_hint' : 'backup.recovery.import_hint')}</p>
    <ul>${(Object.entries(report.counts) as Array<[RecoveryKind, number]>).map(([kind, count]) =>
      html`<li>${t(reasons[kind])}: ${count}</li>`)}</ul>
    ${disclosure({ title:t('backup.recovery.details'), content:html`<ul>
      ${report.examples.slice(0, 24).map(row => html`<li>${row.name || row.marker_id} — ${t(reasons[row.kind])}</li>`)}
    </ul>${report.remaining ? html`<p>${t('backup.recovery.more', { n: String(report.remaining) })}</p>` : nothing}` })}
  </div>` })}`;
}

export function renderArchiveSummary(t: (key: ToolsI18nKey, values?: Record<string, string>) => string,
  summary?: ArchiveSummary, restoring = false): TemplateResult | typeof nothing {
  if (!summary) return nothing;
  const reasons: Record<string, ToolsI18nKey> = { missing: 'backup.zip_reason.missing', external: 'backup.zip_reason.external',
    invalid: 'backup.zip_reason.invalid', changed: 'backup.zip_reason.changed' };
  const dates = summary.snapshot.map(item => {
    const date = new Date(item.obtained_at);
    return Number.isFinite(date.getTime()) ? date.toLocaleString() : '—';
  }).join('; ');
  return html`<div class="backupcontent hpf-reading-block hpf-reading-padded" data-hp="archive-summary">
    <b>${t('backup.zip_images_summary', { n: String(summary.images) })}</b>
    ${summary.transfer_kind === 'house' ? nothing : html`<span>${summary.snapshot.length ? t('backup.zip_snapshot_summary', { date: dates }) : t('backup.zip_snapshot_absent')}</span>`}
    ${restoring ? html`<span>${t('backup.zip_snapshot_replace_notice')}</span>` : nothing}
    ${summary.snapshot_ignored_off ? html`${callout({ className:'backupwarn', kind:'warning', role:'note', body:html`<div class="backupdetailrows">${t('backup.zip_snapshot_ignored_off')}</div>` })}` : nothing}
    ${!summary.complete ? html`${callout({ className:'backupwarn', kind:'warning', role:'alert', body:html`<div class="backupdetailrows"><b>${t('backup.zip_incomplete_title')}</b>
      <p>${t('backup.zip_incomplete_hint')}</p>
      ${disclosure({ title:t('backup.zip_missing_count', { n: String(summary.missing.length) }), content:html`
        <ul>${summary.missing.map(row => html`<li>${row.name || row.owner_id} — ${t(reasons[row.reason] || 'backup.zip_reason.invalid')}</li>`)}</ul>
      ` })}</div>` })}` : nothing}
  </div>`;
}
