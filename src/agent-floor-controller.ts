import type { FloorEditPreview } from './agent-floor-preview';
import type { BackupImportIntent } from './backup-import-intent';
import type { I18nKey } from './i18n';
import type { PlanHost } from './plan-host';

export type AgentFloorTranslate = (key: I18nKey, vars?: Record<string, string | number>) => string;

interface AgentFloorHost {
  readonly port: Pick<PlanHost, 'http' | 'authorityKey' | 'writeAuthorityRevision'>;
  readonly backupIntent: BackupImportIntent;
  readonly backupDialogOpen: boolean;
  readonly spaceDialogOpen: boolean;
  readonly acceptsDraft: boolean;
  readonly panel: boolean;
  readonly kiosk: boolean;
  readonly readyInView: boolean;
  readonly modelVersion: number | undefined;
  prepareDraftImport(): void;
  closeSpaceDialog(): void;
  importDraft(file: File, intent: number, owns: () => boolean): Promise<void>;
  showToast(key: I18nKey): void;
  changed(): void;
  onEditSaved(revision: unknown): void;
}

interface EditReview {
  preview?: FloorEditPreview;
  render?: typeof import('./agent-floor-preview').renderDraftGeometry;
  owns: () => boolean;
  applying?: boolean;
  error?: I18nKey;
  retry?: boolean;
}

function editError(code: unknown): I18nKey {
  if (code === 'conflict') return 'agent_edit.conflict';
  if (code === 'agent_floor_disabled') return 'agent_floor.disabled';
  if (code === 'preview_expired' || code === 'unauthorized') return 'agent_floor.preview_unavailable';
  return 'agent_edit.save_failed';
}

/** Owns AI draft UI state and link/HTTP flows; the host retains shared backup
 * ownership, editor loading, access checks and authoritative config refresh. */
export class AgentFloorController {
  private api = false;
  private editApi = false;
  private optIn = false;
  private mode: 'request' | 'help' | null = null;
  private message = '';
  private pending: { kind: 'draft' | 'edit'; code: string } | null = null;
  private editSpaceId: string | null = null;
  private editReview: EditReview | null = null;

  constructor(private readonly host: AgentFloorHost) {}

  setCapabilities(api: boolean, editApi: boolean, optIn: boolean): void {
    this.api = api;
    this.editApi = editApi;
    this.optIn = optIn;
  }

  get canDraw(): boolean { return this.api && this.host.acceptsDraft; }
  private get canReviewEdit(): boolean {
    return this.host.panel && this.editApi && this.canDraw && !this.host.kiosk;
  }
  get showEditEntry(): boolean { return this.canReviewEdit && this.host.modelVersion === 11; }
  get dialog(): 'request' | 'help' | null { return this.mode; }
  get notice(): string { return this.message; }
  get enabled(): boolean { return this.optIn; }
  get isEdit(): boolean { return !!this.editSpaceId; }
  get review(): Readonly<EditReview> | null { return this.editReview?.owns() ? this.editReview : null; }

  private setDialog(mode: AgentFloorController['mode']): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.host.changed();
  }
  private setNotice(message: string): void {
    if (this.message === message) return;
    this.message = message;
    this.host.changed();
  }
  private setReview(review: EditReview | null): void {
    if (this.editReview === review) return;
    this.editReview = review;
    this.host.changed();
  }

  private captureLink(): boolean {
    if (!this.host.panel || this.host.kiosk || location.pathname !== '/houseplan') return false;
    const match = /^#hp-(draft|edit)=([A-Za-z0-9_-]{32})$/.exec(location.hash);
    if (!match) return false;
    this.pending = { kind: match[1] === 'edit' ? 'edit' : 'draft', code: match[2] };
    history.replaceState(history.state, '', location.pathname + location.search);
    return true;
  }

  onHashChange(): boolean {
    if (!this.captureLink()) return false;
    this.openPending();
    return true;
  }

  updated(): void {
    if (this.editReview && !this.editReview.owns()) this.setReview(null);
    this.captureLink();
    this.openPending();
  }

  private openPending(): void {
    if (!this.pending || !this.host.readyInView) return;
    const pending = this.pending;
    this.pending = null;
    if (this.editReview || (pending.kind === 'edit' && this.host.backupDialogOpen)) {
      this.host.showToast('agent_edit.finish_preview');
    } else if (pending.kind === 'edit') {
      if (this.canReviewEdit) void this.loadEditPreview(pending.code);
      else this.host.showToast('agent_floor.preview_unavailable');
    } else if (this.canDraw) void this.importFloor(pending.code);
    else this.host.showToast('agent_floor.preview_unavailable');
  }

  async importFloor(source: string | File): Promise<void> {
    const { backupIntent } = this.host;
    if (!this.canDraw || backupIntent.loading || this.host.backupDialogOpen) return;
    const port = this.host.port, authority = port.authorityKey, revision = port.writeAuthorityRevision;
    const intent = backupIntent.begin();
    const owns = () => backupIntent.owns(intent) && this.canDraw
      && this.host.port.authorityKey === authority && this.host.port.writeAuthorityRevision === revision;
    this.setDialog(null);
    this.host.prepareDraftImport();
    this.host.changed();
    try {
      let file: File;
      if (typeof source === 'string') {
        const response = await port.http.request('/api/houseplan/agent-floor/resolve', {
          method: 'POST', body: source, headers: { 'content-type': 'text/plain' },
        });
        if (!owns()) return;
        if (!response.ok) throw new Error('preview unavailable');
        file = new File([await response.blob()], 'House Plan.json', { type: 'application/json' });
      } else file = source;
      if (owns()) await this.host.importDraft(file, intent, owns);
    } catch {
      if (owns()) this.host.showToast('agent_floor.preview_unavailable');
    } finally {
      if (backupIntent.owns(intent) && !this.host.backupDialogOpen) backupIntent.cancel(false);
      this.host.changed();
    }
  }

  openDraw(): void {
    if (!this.canDraw) return;
    this.setNotice('');
    this.editSpaceId = null;
    this.setDialog('request');
  }

  openEdit(spaceId: string): void {
    if (!this.canReviewEdit) return;
    this.editSpaceId = spaceId;
    this.setNotice('');
    this.setDialog('request');
  }

  openHelp(): void { this.setNotice(''); this.setDialog('help'); }
  closeDialog(): void { this.setDialog(null); }

  prompt(t: AgentFloorTranslate): string {
    return this.editSpaceId
      ? t('agent_edit.prompt', { id: this.editSpaceId })
      : t('agent_floor.prompt');
  }

  async copyPrompt(t: AgentFloorTranslate): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.prompt(t));
      this.setNotice(t('agent_floor.copied'));
    } catch {
      this.setNotice(t('agent_floor.copy_manually'));
    }
  }

  async downloadSkill(t: AgentFloorTranslate): Promise<void> {
    if (!this.canDraw) return;
    try {
      const response = await this.host.port.http.request('/api/houseplan/agent-floor/skill', { method: 'GET' });
      if (!response.ok) throw new Error('skill unavailable');
      const url = URL.createObjectURL(await response.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'SKILL.md';
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      this.setNotice(t('agent_floor.skill_unavailable'));
    }
  }

  private async loadEditPreview(code: string): Promise<void> {
    if (this.host.spaceDialogOpen && !this.mode || this.host.backupIntent.loading) {
      this.host.showToast('agent_edit.finish_preview');
      return;
    }
    const port = this.host.port, authority = port.authorityKey, revision = port.writeAuthorityRevision;
    const review: EditReview = {
      owns: () => this.editReview === review && this.canReviewEdit
        && this.host.port.authorityKey === authority && this.host.port.writeAuthorityRevision === revision,
    };
    this.setDialog(null);
    this.editSpaceId = null;
    this.host.closeSpaceDialog();
    this.setReview(review);
    try {
      const [response, module] = await Promise.all([
        port.http.request('/api/houseplan/agent-floor/edit-preview', {
          method: 'POST', body: code, headers: { 'content-type': 'text/plain' },
        }),
        import('./agent-floor-preview'),
      ]);
      const reply: FloorEditPreview & { error?: unknown } = await response.json();
      if (!review.owns()) return;
      if (response.ok) {
        review.preview = reply;
        review.render = module.renderDraftGeometry;
      } else {
        review.error = editError(reply.error);
      }
    } catch {
      if (review.owns()) review.error = 'agent_floor.preview_unavailable';
    } finally {
      this.host.changed();
    }
  }

  async applyEdit(): Promise<void> {
    const review = this.editReview;
    if (!review?.preview || !review.owns() || review.applying || review.error && !review.retry) return;
    const port = this.host.port;
    review.applying = true;
    review.error = undefined;
    review.retry = false;
    this.host.changed();
    try {
      const response = await port.http.request('/api/houseplan/agent-floor/edit-apply', {
        method: 'POST', body: review.preview.apply_code, headers: { 'content-type': 'text/plain' },
      });
      const reply: { ok?: unknown; rev?: unknown; error?: unknown } = await response.json();
      if (!review.owns()) return;
      if (response.ok && reply.ok === true) {
        this.setReview(null);
        this.host.showToast('agent_edit.saved');
        this.host.onEditSaved(reply.rev);
      } else {
        review.error = editError(reply.error);
        review.retry = reply.error === 'commit_failed';
      }
    } catch {
      if (review.owns()) review.error = 'agent_edit.save_failed';
    } finally {
      review.applying = false;
      this.host.changed();
    }
  }

  closeReview(): void { if (!this.editReview?.applying) this.setReview(null); }
}
