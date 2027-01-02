/**
 * The editor seam (#2049). An editor is one registry entry plus a lazily
 * loaded session. The card knows only these contracts, never a concrete editor.
 */
import type { TemplateResult } from 'lit';
import type { FinishAddress } from './finishes/draft';
import type { PaintObjectCollection } from './finishes/object-color';
import type { SurfaceMaps } from './furniture-patterns';
import type { I18nKey } from './i18n';
import type { SpaceDisplay } from './logic';
import type { Plan3dWorldInput } from './plan-3d-world';
import type { PlanHost } from './plan-host';
import type { SurfaceFinish } from './surface-finish';
import type { OpeningCfg, SpaceModel } from './types';

/** Changes a session makes to the ordinary View scene while it is open. */
export interface EditorScene {
  /** Values that replace the saved display of the space. */
  readonly display: Partial<SpaceDisplay>;
  /** Automatic room fills are left out; the user's own colours stay. */
  readonly plainRooms: boolean;
  /** Draft value of one architectural surface. */
  finish(address: FinishAddress, saved?: SurfaceFinish): SurfaceFinish | undefined;
  /** Opening fallbacks may be cleared by a paint draft. */
  opening?(record: OpeningCfg): OpeningCfg;
  /** Draft colours of a decor item or stair. */
  object<T extends SurfaceMaps & { id: string }>(record: T, collection: PaintObjectCollection): T;
  /** Extra inputs of the 3D world, such as the selection outline. */
  world(space: SpaceModel, reducedMotion: boolean): Partial<Plan3dWorldInput>;
  /** Room outlines actually sent to the 3D scene in this frame. */
  roomsRendered(rooms: ReadonlyArray<{ id: string; geometry: unknown; color: string; opacity: number }>, paper: string): void;
}

/** One open editor. All its state lives here and ends with `dispose`. */
export interface EditorSession {
  readonly scene: EditorScene;
  /** False while the server or the scene cannot take input. */
  readonly interactive: boolean;
  /** Runs `next` now, or after the user resolves unsaved changes. */
  beforeLeave(next: () => void): void;
  /** Drops the selection and draft, but keeps the editor open. */
  reset(): void;
  dispose?(): void;
  opened?(): void;
  /** The panel is one `.hp-properties` element; `data-compact` on it follows `compact`. */
  panel(compact: boolean): TemplateResult;
  dialog?(): TemplateResult | undefined;
  escape(): void;
  ownsEscape?(): boolean;
  history(direction: 'undo' | 'redo'): void;
  /** Target under the pointer, opaque to the card. */
  hit(event: MouseEvent): unknown;
  hover(target?: unknown): void;
  pick(target: unknown): void;
}

export interface EditorSessionModule {
  create(host: never, controls: EditorSessionControls): EditorSession;
}

/** What a session may ask of its controller. */
export interface EditorSessionControls {
  close(): void;
  changed(): void;
  /** Still the open session of the same space. */
  current(scope?: string): boolean;
}

export interface EditorAccess {
  readonly markers: boolean;
}

interface EditorEntryBase {
  readonly id: string;
  readonly icon: string;
  readonly label: I18nKey;
  readonly shortLabel: I18nKey;
  readonly tip: I18nKey;
  available?(access: EditorAccess): boolean;
}

/** An editor with a mode of its own and the animated mode transition. */
export interface ModeEditorEntry extends EditorEntryBase {
  readonly id: 'plan' | 'devices' | 'decor';
  readonly surface: 'mode';
  /** Device icons are selected and moved here; in other modes they are landmarks.
   *  Known before the editor code loads; true exactly when its `ModeEditor` has `markers`. */
  readonly ownsMarkers?: boolean;
}

/** An editor working on top of the 3D View. */
export interface OverlayEditorEntry extends EditorEntryBase {
  readonly surface: 'view-3d';
  load(): Promise<EditorSessionModule>;
}

export type EditorEntry = ModeEditorEntry | OverlayEditorEntry;

/** A camera on the plan itself, independent of the projection and the size of the stage. */
export interface PlanCameraBookmark {
  readonly space: string;
  /** The whole plan was on the screen, and nobody had moved it. */
  readonly whole: boolean;
  readonly viewport: { centerX: number; centerY: number; pixelsPerUnit: number };
}

/** The same place at the same scale, to one pixel. */
export const samePlanCamera = (a: PlanCameraBookmark['viewport'], b: PlanCameraBookmark['viewport']): boolean =>
  Math.abs(a.pixelsPerUnit / b.pixelsPerUnit - 1) < 0.001
  && (['centerX', 'centerY'] as const).every(key => Math.abs(a[key] - b[key]) * a.pixelsPerUnit <= 1);

export interface EditorSessionsHost {
  readonly isConnected: boolean;
  readonly clientWidth: number;
  readonly planHost: Pick<PlanHost, 'authorityKey'>;
  readonly _canEdit: boolean;
  readonly _kiosk: boolean;
  readonly _loadOk: boolean;
  readonly _space: string;
  readonly _cfgRev: number;
  readonly _mode: string;
  readonly _isoEnabled: boolean;
  readonly _spatial: { failure: { key: string; space: string } | null | undefined };
  /** The camera 2D had before the session, for the change of projection that ends it. */
  _sessionReturn: PlanCameraBookmark | null;
  _bookmarkCamera(): PlanCameraBookmark | null;
  /** The mode change under way also carries the camera between 2D and 3D. */
  _modeCarriesProjection(): void;
  _isoProjectionSnapshot: unknown;
  _modeSceneRevision: number;
  _ensureEditorRuntime(): Promise<boolean>;
  _ensureIsoSceneRuntime(): Promise<boolean>;
  _setMode(mode: 'view' | 'plan' | 'devices' | 'decor', animate?: boolean): void;
  _clearTransientHover(suspend?: boolean): void;
  _clearRoomFocus(immediate?: boolean): void;
  _resetDeviceHitState(): void;
  requestUpdate(): void;
}

export interface EditorSessionTouch {
  readonly pointerId: number;
  readonly space: string;
  readonly revision: number;
  readonly session: EditorSession;
  readonly target: unknown;
}

const WIDE_PANEL_PX = 1024;

/** Owns entry, exit and the shared input rules of editors opened over View. */
export class EditorSessions {
  private active?: { id: string; session: EditorSession };
  private request = 0;
  private ready = false;
  /** Set only when the session was opened over 2D. */
  private viewBefore: PlanCameraBookmark | null = null;
  /** An overlay editor needs 3D before its session exists. */
  opening = false;
  private leaving = false;
  private touch?: EditorSessionTouch;
  /** Part of the scene key: a draft change redraws the retained layers. */
  version = 0;

  constructor(private readonly host: EditorSessionsHost, readonly registry: EditorEntry[]) {}

  /** Editors offered in the header. */
  entries(access: EditorAccess): readonly EditorEntry[] {
    return this.registry.filter(entry => entry.available?.(access) ?? true);
  }

  get session(): EditorSession | undefined { return this.active?.session; }
  get id(): string | undefined { return this.active?.id; }
  get scene(): EditorScene | undefined { return this.active?.session.scene; }
  get wide(): boolean { return this.host.clientWidth >= WIDE_PANEL_PX; }
  get acceptsInput(): boolean { return this.ready && !!this.active?.session.interactive; }

  /** The header button opens a session or replaces another one. */
  async toggle(entry: EditorEntry): Promise<void> {
    if (entry.surface === 'mode') { this.host._setMode(entry.id); return; }
    const h = this.host;
    if (!h._canEdit || h._kiosk || !h._loadOk) return;
    const open = this.active;
    if (open?.id === entry.id) return;
    if (open) {
      open.session.beforeLeave(() => {
        this.exit();
        void this.enter(entry);
      });
      return;
    }
    await this.enter(entry);
  }

  private async enter(entry: OverlayEditorEntry): Promise<void> {
    const h = this.host;
    const request = ++this.request;
    const floor = h._space, authority = h.planHost.authorityKey, mode = h._mode;
    const [module, runtimeReady] = await Promise.all([entry.load(), h._ensureEditorRuntime()]);
    if (request !== this.request || !h.isConnected || h._space !== floor || h._mode !== mode
        || h.planHost.authorityKey !== authority || !h._canEdit || h._kiosk) return;
    if (!runtimeReady) return;
    const before = h._isoEnabled ? null : h._bookmarkCamera();
    if (h._mode !== 'view') {
      // One ordinary change of mode takes the camera from the editor to 3D.
      this.opening = true;
      try { h._setMode('view'); } finally { this.opening = false; }
      if ((h._mode as string) !== 'view') return;
    }
    h._clearTransientHover(true);
    h._clearRoomFocus(true);
    h._resetDeviceHitState();
    this.viewBefore = before;
    this.ready = false;
    const session: EditorSession = module.create(h as never, {
      close: () => this.exit(),
      changed: () => { this.version++; h.requestUpdate(); },
      current: scope => this.active?.session === session && (scope === undefined || h._space === scope),
    });
    this.active = { id: entry.id, session };
    if (mode !== 'view') h._modeCarriesProjection();
    this.redrawScene();
    const available = await h._ensureIsoSceneRuntime();
    if (this.active?.session === session) {
      if (!available && h._space === floor) h._spatial.failure ??= { space: floor, key: 'editor-webgl' };
      session.opened?.();
    }
    h.requestUpdate();
  }

  exit(): void {
    this.cancelEntry();
    this.active?.session.dispose?.();
    this.active = undefined;
    this.touch = undefined;
    // 3D may have been turned on elsewhere meanwhile: then no change to 2D would take it.
    if (this.host._mode === 'view') { if (!this.host._isoEnabled) this.offerReturn(); }
    else this.host._modeCarriesProjection();
    this.viewBefore = null;
    this.redrawScene();
  }

  private offerReturn(): void {
    if (this.viewBefore?.space === this.host._space) this.host._sessionReturn = this.viewBefore;
  }

  /** A newer navigation makes an entry still being loaded obsolete. */
  cancelEntry(): void { ++this.request; }

  private redrawScene(): void {
    this.host._isoProjectionSnapshot = null;
    this.host._modeSceneRevision++;
    this.host.requestUpdate();
  }

  /** Holds a mode change until the open session agrees to close. */
  deferMode(next: () => void): boolean {
    if (this.leaving) return false;
    if (!this.active) { this.cancelEntry(); return false; }
    this.active.session.beforeLeave(() => {
      // The next mode starts from the 3D scene on the screen, like any change from View.
      this.leaving = true;
      this.offerReturn();
      try { next(); } finally { this.leaving = false; }
      this.exit();
    });
    return true;
  }

  /** Holds a space change; the session stays open on the new space. */
  deferSpace(next: () => void): boolean {
    const session = this.active?.session;
    if (!session) return false;
    session.beforeLeave(() => { session.reset(); next(); });
    return true;
  }

  /** Called once per scene render, before the session scene is read. */
  frame(ready: boolean, failed: boolean): void {
    if (!this.active) return;
    if (!this.host._canEdit || this.host._kiosk) { this.exit(); return; }
    if (!ready && failed && this.ready) this.active.session.reset();
    this.ready = ready && !failed;
  }

  pointerDown(event: PointerEvent): void {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    // Navigation may replace its displayed frame as soon as the press starts.
    // Keep the hit from the frame that was visible under the finger.
    this.touch = this.active && this.acceptsInput
      ? { pointerId: event.pointerId, space: this.host._space, revision: this.host._cfgRev,
          session: this.active.session, target: this.active.session.hit(event) }
      : undefined;
  }

  pointerCancel(pointerId: number): void {
    if (this.touch?.pointerId === pointerId) this.touch = undefined;
  }

  /** The touch that ends now, if the space and saved plan are still the same. */
  releaseTouch(pointerId: number): EditorSessionTouch | undefined {
    const touch = this.touch?.pointerId === pointerId ? this.touch : undefined;
    if (!touch) return undefined;
    this.touch = undefined;
    return touch.session.interactive && touch.revision === this.host._cfgRev
      && touch.space === this.host._space ? touch : undefined;
  }

  hover(event?: PointerEvent): boolean {
    const session = this.active?.session;
    if (!session) return false;
    session.hover(event && !event.buttons && event.pointerType === 'mouse' ? session.hit(event) : undefined);
    return true;
  }

  /** True when the open session, and not View, owns the key. */
  key(event: KeyboardEvent, owner: EventTarget, focusStage: () => void, fallbackEscape?: () => boolean): boolean {
    const session = this.active?.session;
    if (!session || event.defaultPrevented) return false;
    const path = event.composedPath();
    if (!path.includes(owner) || path.some(node =>
      node instanceof Element && node.matches('dialog,[role="dialog"],[aria-modal="true"]'))) return false;
    if (event.key === 'Escape') {
      if (session.ownsEscape?.() === false && fallbackEscape?.()) return true;
      event.preventDefault();
      // Keep the command in this card when resetting removes the focused field.
      focusStage();
      session.escape();
      return true;
    }
    const key = event.key.toLowerCase();
    if (!(event.ctrlKey || event.metaKey) || event.altKey || key !== 'z' && key !== 'y'
        || path.some(node => node instanceof Element && node.matches('input,textarea,[contenteditable=true]'))) return false;
    event.preventDefault();
    session.history(event.shiftKey || key === 'y' ? 'redo' : 'undo');
    return true;
  }
}
