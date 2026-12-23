import { RENDER_UNITS_PER_CM, renderLengthFromCm } from './physical-coordinates';
import { renderStairSymbol, renderStairLayer } from './stairs-symbol';
import { html, nothing, svg, type TemplateResult } from 'lit';
import { scheduleHouseplanEditor } from './live-editor';
import { canonicalizeConfigGeometry } from './coordinate-canonicalization';
import {
  furnitureWallSurfacesFor, type FurnitureWallSurface, type FurnitureWallSurfaceSource,
} from './furniture-wall-surface';
import { strictNumber, type MarkupTool } from './card-runtime';
import type { EditorToolbarGroup } from './editor-secondary';
import type { I18nKey } from './i18n';
import { clampCanvasN, NORM_W } from './space-geometry';
import {
  draftLeadingHandle, draftStair, magnetStairMove, magnetStairResize, physicalStairSurfaces,
  resizeCursor, resizeStair, stairBox, stairFieldOf, stairHandles, stairMinN,
  stairRotateHandle, stairSizeFromField, STAIR_MAX_CM, STAIR_MIN_CM, type StairHandleSign,
} from './stairs-box';
import {
  convertStairKind, normalizeStairAngle, snapStairToStairs, stairTargetState,
} from './stairs-editor-model';
import {
  cachedStairMarkup, cachedStairRenderGeometry, MAX_STAIRS_PER_SPACE, stairList, stairStyleVars,
  stairVisualFields, stairVisualStyle, type Stair, type StairVisualStyle,
} from './stairs';
import type { SpaceModel } from './types';
import { helpLabel, unitInput } from './editors/form-kit';
import { sceneHeightInput, sceneHeightText } from './editors/scene-height-input';
import { isoDisplayWallHeight } from './iso-projection';
import { stairCut, STAIR_FINISHES } from './stairs';
import { isRailingSide, railingSides } from './stair-railing-options';
import { finishFields } from './editors/finish-fields';
import { langOf } from './i18n';
import type { ColorPickerLabels } from './hp-color-opacity';

type StairDialog = {
  materialColors?: Record<string, string>;
  id: string;
  kind: Stair['kind'];
  length: string;
  width: string;
  radius: string;
  angle: string;
  height: string;
  opening: string;
  openingBad?: boolean;
  openingEdited?: boolean;
  heightBadInput?: boolean;
  undercut: boolean;
  railing?: Stair['railing'];
  direction: Stair['direction'];
  descending: boolean;
  targetSpaceId: string;
  color: string;
  opacity: number;
  fillColor: string;
  fillOpacity: number;
  /** Field values at open time: an untouched field keeps the stored number bit for bit (#676 К7). */
  opened: { length: string; width: string; radius: string; angle: string; height: string };
};

type StairDrag = {
  pid: number;
  id: string;
  mode: 'move' | 'resize' | 'rotate';
  handle: StairHandleSign;
  start: number[];
  original: Stair;
  current: Stair;
  preview: boolean;
  before: unknown;
  moved: boolean;
  /** Wall faces are captured once; only the terminal write bumps the epoch. */
  surfaces: readonly FurnitureWallSurface[];
};

type StairDraft = {
  pid: number;
  kind: Stair['kind'];
  id: string;
  a: number[];
  b: number[];
  stair: Stair;
  surfaces: readonly FurnitureWallSurface[];
};

/** Narrow internal seam owned by HouseplanCard. The cast at construction keeps
 * these implementation details private to the card while this module keeps the
 * stairs feature out of the already size-limited card core. */
export interface StairEditorHostPort {
  _colorPickerLabels: ColorPickerLabels;
  hass: unknown;
  _mode: 'view' | 'plan' | 'devices' | 'decor';
  _tool: MarkupTool;
  _ledEditor?: { sel: string | null; select(id: string | null): void } | null;
  _curSpaceCfg: unknown;
  _cfgEpoch: number;
  _modelCache: unknown;
  _gridPitch: number;
  _imperial: boolean;
  _model: SpaceModel[];
  _space: string;
  _hasFixedFloor: boolean;
  _decorStyle: { color: string; opacity: number };
  _suppressClick: boolean;
  requestUpdate(): void;
  _showToast(message: string, id?: string): void;
  _t(key: I18nKey, vars?: Record<string, string | number>): string;
  _geometrySnapshot(): unknown;
  _recordGeometry(name: string, before: unknown): void;
  _saveConfigDebounced(): void;
  _svgPoint(event: MouseEvent): number[];
  _tabClick(spaceId: string): void;
  _activateMarkupTool(tool: MarkupTool): void;
}

const newStairId = (): string => `stair-${crypto.randomUUID?.()
  || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`;

export class StairEditorRuntime {
  private preset: Stair['kind'] = 'straight';
  private selectedId: string | null = null;
  private dialog: StairDialog | null = null;
  private drag: StairDrag | null = null;
  private draft: StairDraft | null = null;
  private cancelledPlacement: number | null = null;
  private hover: { space: string; point: number[]; epoch: number;
    pitch: number; color: string; opacity: number;
    stair: Stair; surfaces: readonly FurnitureWallSurface[] } | null = null;

  public constructor(private readonly owner: StairEditorHostPort, private readonly properties?: {
    select(id: string): boolean; beforeDialog(retry: () => void): boolean;
    preferLed?(event: MouseEvent, select: boolean): boolean;
  }) {}

  public get selected(): string | null { return this.selectedId; }
  public get dialogOpen(): boolean { return this.dialog !== null; }
  public get dragging(): boolean { return this.drag !== null || this.draft !== null; }
  /** Only a moving preview belongs to the live frame; selection/down keeps its host update. */
  public get live(): boolean { return !!this.drag?.preview || this.draft !== null || this.hoverStair !== null; }
  private get previewStairs(): Stair[] {
    return this.stairs.map(stair => this.drag?.id === stair.id ? this.drag.current : stair);
  }

  public select(id: string | null): void {
    if (id !== null && !this.stairs.some(stair => stair.id === id)) return;
    this.selectedId = id;
    this.owner.requestUpdate();
  }

  public openProperties(id: string): void {
    const stair = this.stairs.find(item => item.id === id);
    if (stair && this.owner._mode === 'plan') this.openDialog(stair);
  }

  public clearSelection(): void {
    this.clearPlacementPreview();
    this.selectedId = null;
    this.owner.requestUpdate();
  }

  public selectionKey(): string | null {
    return this.selectedId ? `selection:stair:${this.selectedId}` : null;
  }

  private get stairs(): Stair[] {
    return stairList((this.owner._curSpaceCfg as { stairs?: unknown } | null)?.stairs);
  }

  private get inputEnabled(): boolean {
    return this.owner._mode === 'plan'
      && (this.owner._tool === 'select' || this.owner._tool === 'stairs');
  }

  private get reach(): number { return renderLengthFromCm(6); }

  private get minUnits(): number { return stairMinN() * NORM_W; }

  private creationVisualStyle(): StairVisualStyle {
    return {
      color: this.owner._decorStyle.color,
      opacity: this.owner._decorStyle.opacity,
      fillColor: this.owner._decorStyle.color,
      fillOpacity: 0,
    };
  }

  /** Room faces from the furniture magnet plus physical bodies with an outward side (#676). */
  private surfaces(): readonly FurnitureWallSurface[] {
    const source = this.owner as unknown as FurnitureWallSurfaceSource;
    return [
      ...furnitureWallSurfacesFor(source).filter((surface) => surface.owner === 'room'),
      ...physicalStairSurfaces(source._rawPhysicalBodiesR()),
    ];
  }

  private write(stairs: Stair[]): void {
    const space = this.owner._curSpaceCfg as { stairs?: Stair[] } | null;
    if (!space) return;
    // Match the existing persisted scalar precision before the optimistic paint.
    // The canonical ACK then reuses this clean floor rather than rounding it cold.
    const canonical = canonicalizeConfigGeometry({ spaces: [{ stairs }] }).spaces[0].stairs;
    if (canonical.length) space.stairs = canonical;
    else delete space.stairs;
    // Only clean-floor areas consume stairs; the masonry key stays warm (#1098).
    this.owner._cfgEpoch++;
    this.owner._modelCache = null;
    this.owner.requestUpdate();
  }

  private replace(next: Stair): void {
    this.write(this.stairs.map((item) => item.id === next.id ? next : item));
  }

  /**
   * The synthesized `click` after any gesture on the stair or its handles
   * must never reach the plan tool underneath: under «Stairs» it would place
   * another stair, under «Select» it would drop the selection (#676 К6).
   */
  private swallowNextClick(): void {
    this.owner._suppressClick = true;
    setTimeout(() => { this.owner._suppressClick = false; }, 0);
  }

  private withMoveMagnet(stair: Stair, center: readonly number[], surfaces: readonly FurnitureWallSurface[]): Stair {
    const moved = { ...stair, x: center[0] / NORM_W, y: center[1] / NORM_W } as Stair;
    const snapped = magnetStairMove(moved, surfaces, this.reach);
    const [cx, cy] = snapStairToStairs(
      snapped, [snapped.x * NORM_W, snapped.y * NORM_W], this.stairs, this.reach,
    );
    return { ...snapped, x: clampCanvasN(cx / NORM_W), y: clampCanvasN(cy / NORM_W) } as Stair;
  }

  public activatePlacement(kind: Stair['kind']): void {
    this.clearPlacementPreview();
    this.preset = kind;
    this.selectedId = null;
    this.owner._activateMarkupTool('stairs');
  }

  private get placementEnabled(): boolean {
    return this.owner._mode === 'plan' && this.owner._tool === 'stairs'
      && !this.draft && !this.drag && !!this.owner._curSpaceCfg && !this.dialog
      && this.stairs.length < MAX_STAIRS_PER_SPACE;
  }

  /** Same zero-length draft and magnet as a click, without a persisted ID. */
  private placementAt(point: number[], id: string, surfaces: readonly FurnitureWallSurface[]): Stair {
    const stair = draftStair(this.preset, point, point, id,
      this.owner._gridPitch, NORM_W, this.creationVisualStyle());
    return this.withMoveMagnet(stair, [stair.x * NORM_W, stair.y * NORM_W], surfaces);
  }

  private get hoverStair(): Stair | null {
    const hover = this.hover;
    if (!hover) return null;
    if (!this.placementEnabled || hover.space !== this.owner._space) {
      this.hover = null; return null;
    }
    if (hover.epoch !== this.owner._cfgEpoch
      || hover.pitch !== this.owner._gridPitch || hover.color !== this.owner._decorStyle.color
      || hover.opacity !== this.owner._decorStyle.opacity) {
      hover.epoch = this.owner._cfgEpoch;
      hover.pitch = this.owner._gridPitch; hover.color = this.owner._decorStyle.color;
      hover.opacity = this.owner._decorStyle.opacity; hover.surfaces = this.surfaces();
      hover.stair = this.placementAt(hover.point, 'stair-placement-preview', hover.surfaces);
    }
    return hover.stair;
  }

  public clearPlacementPreview(): void {
    if (!this.hover) return;
    this.hover = null;
    this.owner.requestUpdate();
  }

  private hoverAt(event: PointerEvent): boolean {
    if (!this.placementEnabled || event.pointerType !== 'mouse' || event.buttons !== 0 || !event.isPrimary) {
      this.clearPlacementPreview(); return false;
    }
    const point = this.owner._svgPoint(event as unknown as MouseEvent);
    // Refresh surface caches only when the accepted geometry/context changes.
    const previous = this.hoverStair && this.hover;
    const surfaces = previous?.surfaces ?? this.surfaces();
    this.hover = { space: this.owner._space, point,
      epoch: this.owner._cfgEpoch, pitch: this.owner._gridPitch,
      color: this.owner._decorStyle.color, opacity: this.owner._decorStyle.opacity,
      stair: this.placementAt(point, 'stair-placement-preview', surfaces), surfaces };
    // Hover has its own bounded paint. It must not claim anonymous host
    // updates used by context menus, history controls and Properties.
    scheduleHouseplanEditor(this.owner);
    return true;
  }

  private placeStair(stair: Stair, before: unknown): void {
    this.write([...this.stairs, stair]);
    this.selectedId = stair.id;
    this.owner._recordGeometry(this.owner._t('history.stair_add'), before);
    this.owner._saveConfigDebounced();
  }

  /**
   * Drag-to-draw under the Stairs tool (#676 К1): the press starts a draft on
   * the stage, the release commits it. Returns false when the press is not a
   * placement (secondary button, second finger, no space, limit reached), so
   * the stage keeps its ordinary pan/pinch handling.
   */
  public stagePointerDown(event: PointerEvent): boolean {
    // A fresh contact owns a new gesture, even under another tool/button.
    this.cancelledPlacement = null;
    if (this.owner._mode !== 'plan' || this.owner._tool !== 'stairs') return false;
    this.clearPlacementPreview();
    if (this.draft) {
      // A second contact turns the gesture into navigation: the draft is gone.
      if (this.draft.pid !== event.pointerId) this.cancelDraft();
      return false;
    }
    if (this.drag || (event.pointerType === 'mouse' && event.button !== 0) || !event.isPrimary) return false;
    const space = this.owner._curSpaceCfg as { stairs?: Stair[] } | null;
    if (!space) return false;
    if (this.stairs.length >= MAX_STAIRS_PER_SPACE) {
      this.owner._showToast(this.owner._t('toast.physical_limit'), 'toast.physical_limit');
      return false;
    }
    event.preventDefault();
    this.hover = null;
    const point = this.owner._svgPoint(event as unknown as MouseEvent);
    const id = newStairId();
    this.draft = {
      pid: event.pointerId, kind: this.preset, id, a: point, b: point,
      stair: draftStair(
        this.preset, point, point, id, this.owner._gridPitch,
        NORM_W, this.creationVisualStyle(),
      ),
      surfaces: this.surfaces(),
    };
    this.selectedId = null;
    try { (event.currentTarget as Element).setPointerCapture(event.pointerId); }
    catch { /* synthetic event */ }
    this.owner.requestUpdate();
    return true;
  }

  private draftAt(draft: StairDraft, point: number[]): Stair {
    const drawn = draftStair(
      draft.kind, draft.a, point, draft.id, this.owner._gridPitch,
      NORM_W, stairVisualStyle(draft.stair, this.creationVisualStyle()),
    );
    const isClick = Math.max(Math.abs(point[0] - draft.a[0]), Math.abs(point[1] - draft.a[1])) < this.owner._gridPitch;
    if (isClick) return this.withMoveMagnet(drawn, [drawn.x * NORM_W, drawn.y * NORM_W], draft.surfaces);
    return magnetStairResize(
      drawn, draftLeadingHandle(drawn, draft.a, point), draft.surfaces, this.reach, this.minUnits,
    );
  }

  private cancelDraft(): void {
    if (!this.draft) return;
    this.cancelledPlacement = this.draft.pid;
    this.draft = null;
    this.owner.requestUpdate();
  }

  /** Programmatic placement kept for the harness and tests: a click at `point`. */
  public placeAt(point: number[]): void {
    const space = this.owner._curSpaceCfg as { stairs?: Stair[] } | null;
    if (!space || this.stairs.length >= MAX_STAIRS_PER_SPACE) {
      this.owner._showToast(this.owner._t('toast.physical_limit'), 'toast.physical_limit');
      return;
    }
    const before = this.owner._geometrySnapshot();
    const id = newStairId();
    const stair = this.placementAt(point, id, this.surfaces());
    this.placeStair(stair, before);
  }

  private openDialog(stair: Stair): void {
    if (this.properties && !this.properties.beforeDialog(() => {
      const current = this.stairs.find(item => item.id === stair.id); if (current) this.openDialog(current);
    })) return;

    const imperial = this.owner._imperial;
    const fields = {
      length: stairFieldOf(stair.kind === 'straight' ? stair.length : stair.radius * 2, imperial),
      width: stairFieldOf(stair.kind === 'straight' ? stair.width : stair.radius * 2, imperial),
      radius: stairFieldOf(stair.kind === 'spiral' ? stair.radius : Math.max(stair.length, stair.width) / 2, imperial),
      angle: String(stair.angle),
      height: sceneHeightText(stair.height_cm, imperial),
    };
    const visual = stairVisualStyle(stair, this.creationVisualStyle());
    this.dialog = {
      id: stair.id,
      kind: stair.kind,
      ...fields,
      opening: sceneHeightText(stair.opening_cm, imperial),
      direction: stair.direction,
      descending: stair.kind === 'spiral' ? stair.descending === true : stair.direction === 'backward',
      railing: stair.railing,
      undercut: stair.kind === 'straight' && stair.undercut === true,
      targetSpaceId: stair.target_space_id || '',
      materialColors: stair.material_colors,
      ...visual,
      opened: fields,
    };
    this.owner.requestUpdate();
  }

  private updateDialog(patch: Partial<StairDialog>): void {
    if (!this.dialog) return;
    this.dialog = { ...this.dialog, ...patch };
    this.owner.requestUpdate();
  }

  private saveDialog(): void {
    const dialog = this.dialog;
    const current = this.stairs.find((item) => item.id === dialog?.id);
    if (!dialog || !current) return;

    const imperial = this.owner._imperial;
    const angle = dialog.angle === dialog.opened.angle ? current.angle : strictNumber(dialog.angle);
    if (angle == null) return;
    const height = sceneHeightInput(dialog.height, imperial, [1, 10000]);
    if (dialog.heightBadInput || !height.ok) return;
    let next = convertStairKind(current, dialog.kind);
    if (next.kind === 'straight') {
      const length = stairSizeFromField(dialog.length, dialog.opened.length, next.length, imperial);
      const width = stairSizeFromField(dialog.width, dialog.opened.width, next.width, imperial);
      if (length == null || width == null) return;
      next = {
        ...next, length, width,
        direction: dialog.direction === 'backward' ? 'backward' : 'forward',
      };
      // Only a new edit changes the authored value; resizing or converting
      // the staircase can limit its effective length but must preserve it.
      if (next.direction === 'backward' && dialog.openingEdited) {
        if (!dialog.opening.trim()) delete next.opening_cm;
        else {
          const value = strictNumber(dialog.opening);
          if (value == null || dialog.openingBad) return;
          next.opening_cm = stairCut({ ...next, opening_cm: value * (imperial ? 2.54 : 1) }).length;
        }
      }
      if (dialog.undercut) next.undercut = true;
      else if (next.undercut === true) delete next.undercut;
    } else {
      const radius = stairSizeFromField(dialog.radius, dialog.opened.radius, next.radius, imperial);
      if (radius == null) return;
      next = {
        ...next, radius,
        direction: dialog.direction === 'counterclockwise' ? 'counterclockwise' : 'clockwise',
      };
      if (dialog.descending) next.descending = true;
      else delete next.descending;
    }
    next = {
      ...next,
      ...(dialog.railing ? { railing: dialog.railing } : {}),
      angle: normalizeStairAngle(angle),
      target_space_id: dialog.targetSpaceId || null,
      ...(dialog.materialColors ? { material_colors: dialog.materialColors } : {}),
      ...stairVisualFields(dialog),
    } as Stair;
    if (dialog.height !== dialog.opened.height) {
      if (height.value === undefined) delete next.height_cm;
      else next.height_cm = height.value;
    }
    this.dialog = null;
    const unchanged = JSON.stringify(next) === JSON.stringify({ ...current, target_space_id: current.target_space_id ?? null });
    if (unchanged) {
      this.owner.requestUpdate();
      return;
    }
    const before = this.owner._geometrySnapshot();
    this.replace(next);
    this.owner._recordGeometry(this.owner._t('history.stair_edit'), before);
    this.owner._saveConfigDebounced();
  }

  private delete(id: string): void {
    const before = this.owner._geometrySnapshot();
    this.write(this.stairs.filter((item) => item.id !== id));
    this.selectedId = null;
    this.dialog = null;
    this.owner._recordGeometry(this.owner._t('history.stair_delete'), before);
    this.owner._saveConfigDebounced();
  }

  public deleteSelected(): boolean {
    if (!this.selectedId) return false;
    this.delete(this.selectedId);
    return true;
  }

  public beginSelectedMove(event: PointerEvent, id: string, source: Element): void {
    const stair = this.stairs.find(item => item.id === id);
    if (stair) this.pointerDown(event, stair, 'move', undefined, source);
  }

  private pointerDown(
    event: PointerEvent,
    stair: Stair,
    mode: 'move' | 'resize' | 'rotate',
    handle: StairHandleSign = { sx: 0, sy: 0 },
    source = event.currentTarget as Element,
  ): void {
    if (!this.inputEnabled || this.draft) return;
    this.clearPlacementPreview();
    this.cancelledPlacement = null;
    event.preventDefault();
    event.stopPropagation();
    if (this.properties && !this.properties.select(stair.id)) return;
    if (this.owner._ledEditor?.sel) this.owner._ledEditor.select(null);
    this.selectedId = stair.id;
    this.drag = {
      pid: event.pointerId,
      id: stair.id,
      mode,
      handle,
      start: this.owner._svgPoint(event as unknown as MouseEvent),
      original: structuredClone(stair),
      current: structuredClone(stair),
      preview: false,
      before: this.owner._geometrySnapshot(),
      moved: false,
      surfaces: this.surfaces(),
    };
    try { source.setPointerCapture(event.pointerId); }
    catch { /* synthetic event */ }
    this.owner.requestUpdate();
  }

  public pointerMove(event: PointerEvent): boolean {
    if (this.draft?.pid === event.pointerId) {
      const point = this.owner._svgPoint(event as unknown as MouseEvent);
      this.draft.b = point;
      this.draft.stair = this.draftAt(this.draft, point);
      this.owner.requestUpdate();
      return true;
    }
    const drag = this.drag;
    if (!drag) return this.hoverAt(event);
    if (drag.pid !== event.pointerId) return false;
    const point = this.owner._svgPoint(event as unknown as MouseEvent);
    let next: Stair = { ...drag.original };
    if (drag.mode === 'move') {
      next = this.withMoveMagnet(next, [
        drag.original.x * NORM_W + point[0] - drag.start[0],
        drag.original.y * NORM_W + point[1] - drag.start[1],
      ], drag.surfaces);
    } else if (drag.mode === 'rotate') {
      next.angle = normalizeStairAngle(
        Math.atan2(point[1] - next.y * NORM_W, point[0] - next.x * NORM_W)
          * 180 / Math.PI + 90,
      );
      if (event.shiftKey) next.angle = normalizeStairAngle(Math.round(next.angle / 45) * 45);
    } else {
      next = magnetStairResize(
        resizeStair(next, drag.handle, point, { minUnits: this.minUnits, keepAspect: event.shiftKey }),
        drag.handle, drag.surfaces, this.reach, this.minUnits,
      );
    }
    drag.moved ||= Math.hypot(point[0] - drag.start[0], point[1] - drag.start[1]) > 0.5;
    drag.current = next;
    drag.preview = true;
    this.owner.requestUpdate();
    return true;
  }

  private endDrag(event: PointerEvent, cancelled: boolean): boolean {
    if (this.cancelledPlacement === event.pointerId) {
      this.cancelledPlacement = null; this.swallowNextClick(); return true;
    }
    if (cancelled) this.clearPlacementPreview();
    if (this.draft?.pid === event.pointerId) {
      const draft = this.draft;
      this.draft = null;
      this.swallowNextClick();
      if (cancelled) { this.owner.requestUpdate(); return true; }
      this.placeStair(this.draftAt(draft, draft.b), this.owner._geometrySnapshot());
      return true;
    }
    const drag = this.drag;
    if (!drag || drag.pid !== event.pointerId) return false;
    this.swallowNextClick();
    this.drag = null;
    if (!cancelled && drag.moved) {
      this.replace(drag.current);
      const label = drag.mode === 'resize' ? 'history.stair_resize'
        : drag.mode === 'rotate' ? 'history.stair_rotate' : 'history.stair_move';
      this.owner._recordGeometry(this.owner._t(label), drag.before);
      this.owner._saveConfigDebounced();
    }
    this.owner.requestUpdate();
    return true;
  }

  public pointerUp(event: PointerEvent): boolean {
    return this.endDrag(event, false);
  }

  public pointerCancel(event: PointerEvent): boolean {
    return this.endDrag(event, true);
  }

  public undoActiveDrag(): boolean {
    if (this.draft) { this.cancelDraft(); return true; }
    if (!this.drag) return false;
    this.drag = null;
    this.owner.requestUpdate();
    return true;
  }

  public escape(): boolean {
    if (this.undoActiveDrag()) return true;
    if (this.hover) {
      // Hover has no held pointer and therefore no late release to consume.
      this.clearPlacementPreview(); return true;
    }
    if (!this.selectedId) return false;
    this.selectedId = null;
    this.owner.requestUpdate();
    return true;
  }

  public beforeModeChange(mode: StairEditorHostPort['_mode']): void {
    if (mode !== this.owner._mode) { this.clearPlacementPreview(); this.undoActiveDrag(); }
  }

  public afterModeChange(): void {
    if (this.owner._mode !== 'plan') this.selectedId = null;
  }

  public clearGesture(): void {
    this.hover = null;
    this.cancelledPlacement = null;
    this.drag = null;
    this.draft = null;
    this.selectedId = null;
  }

  public toolbarGroup(): EditorToolbarGroup {
    return {
      id: 'stairs',
      label: this.owner._t('markup.stairs'),
      icon: 'mdi:stairs',
      activeItemId: this.owner._tool === 'stairs' ? this.preset : undefined,
      items: [{
        id: 'straight',
        label: this.owner._t('stairs.straight'),
        icon: 'mdi:stairs',
        role: 'tool',
        invoke: () => this.activatePlacement('straight'),
      }, {
        id: 'spiral',
        label: this.owner._t('stairs.spiral'),
        icon: 'mdi:rotate-orbit',
        role: 'tool',
        invoke: () => this.activatePlacement('spiral'),
      }],
    };
  }

  private renderStair(stair: Stair, spaceIds: ReadonlySet<string>, selected: boolean, draft: boolean, painted = stair): TemplateResult {
    const geometry = cachedStairRenderGeometry(painted);
    const markup = cachedStairMarkup(geometry);
    const targetState = stairTargetState(
      stair, this.owner._space, spaceIds, this.owner._hasFixedFloor,
    );
    const inputEnabled = this.inputEnabled && !draft;
    const select = (event: Event): void => {
      if (this.owner._mode === 'plan') {
        event.stopPropagation();
        if (event instanceof MouseEvent && !draft && this.properties?.preferLed?.(event, true)) return;
        if (this.properties && !this.properties.select(stair.id)) return;
        this.selectedId = stair.id;
        this.owner.requestUpdate();
      }
    };
    return renderStairSymbol({
      stair: painted, geometry, markup,
      classes: (selected ? 'selected' : '') + ' ' + (inputEnabled ? 'input-enabled' : '') + ' ' + (draft ? 'draft' : ''),
      targetState, style: stairStyleVars(painted, this.creationVisualStyle()),
      role: 'img', label: this.owner._t('markup.stairs'),
      down: event => {
        if (!draft && event.button === 0 && this.properties?.preferLed?.(event, false)) {
          event.stopPropagation();
          return;
        }
        this.pointerDown(event, stair, 'move');
      }, click: select,
      doubleClick: event => {
        event.stopPropagation();
        if (!draft && this.properties?.preferLed?.(event, false)) return;
        if (this.owner._mode === 'plan' && !draft) this.openDialog(stair);
      },
    });
  }

  public occludedOutlines(): TemplateResult[] {
    return this.stairs.map(stair => {
      const geometry = cachedStairRenderGeometry(stair);
      const d = 'M ' + geometry.outline.map(p => p.join(' ')).join(' L ') + ' Z';
      return svg`<path d=${d} vector-effect="non-scaling-stroke"></path>
        <path d=${d} vector-effect="non-scaling-stroke" stroke-dasharray="3 3"></path>
        <path d=${d} vector-effect="non-scaling-stroke" class="hp-covered-stair-hit"
          @pointerdown=${(event: PointerEvent) => this.pointerDown(event, stair, 'move')}
          @click=${(event: Event) => event.stopPropagation()}
          @dblclick=${(event: Event) => { event.stopPropagation(); this.openDialog(stair); }}></path>`;
    });
  }

  public renderLayer(projection?: Stair): TemplateResult {
    const spaceIds = new Set(this.owner._model.map((item) => item.id));
    const items = this.previewStairs.map((stair) => this.renderStair(
      stair, spaceIds, this.inputEnabled && this.selectedId === stair.id, false,
      projection?.id === stair.id ? projection : stair,
    ));
    const draft = this.draft ? this.renderStair(this.draft.stair, spaceIds, true, true) : nothing;
    const hover = this.hoverStair;
    const preview = hover ? svg`<g class="hp-stair-placement-preview" pointer-events="none">
      ${this.renderStair(hover, spaceIds, false, true)}</g>` : nothing;
    return renderStairLayer(items, draft, preview);
  }

  /**
   * The selection frame (#676 К2) lives in the card's top overlay, above wall
   * bodies, with the decor frame's chrome: finger-sized invisible hit circles,
   * quarter-size visible beads, cursors by the world bearing of each handle.
   */
  public renderFrame(view: { w: number; h: number }, preview?: Stair): TemplateResult | typeof nothing {
    if (!this.inputEnabled) return nothing;
    const source = this.draft?.stair ?? this.previewStairs.find((item) => item.id === this.selectedId);
    if (!source) return nothing;
    const stair = !this.draft && preview?.id === source.id ? preview : source;
    const hr = Math.max(view.w, view.h) * 0.018;
    const kr = hr / 4;
    const stem = stairRotateHandle(stair, hr * 2.2);
    const box = stairBox(stair);
    const geometry = cachedStairRenderGeometry(stair);
    const stop = (event: Event): void => { event.stopPropagation(); };
    const handles = stairHandles(stair).map((handle) => svg`<circle
        class="dthandle hp-stair-resize dt-${resizeCursor(handle.normalDeg)}"
        cx=${handle.point[0]} cy=${handle.point[1]} r=${hr.toFixed(1)}
        @pointerdown=${(event: PointerEvent) => this.pointerDown(event, source, 'resize', { sx: handle.sx, sy: handle.sy })}
        @click=${stop}></circle>
      <circle class="dtknob" cx=${handle.point[0]} cy=${handle.point[1]} r=${kr.toFixed(2)}></circle>`);
    const outline = stair.kind === 'spiral'
      ? svg`<circle class="dtbox" cx=${box.cx} cy=${box.cy} r=${box.w / 2}></circle>`
      : svg`<polygon class="dtbox" points=${geometry.outline.map((point) => point.join(',')).join(' ')}></polygon>`;
    // A draft has no handles yet: the pointer that draws it is the only gesture.
    return svg`<g class="dtframe hp-stair-frame" data-hp="stair-frame" data-id=${stair.id}>
      ${outline}
      ${this.draft ? nothing : svg`
        <line class="dtstem" x1=${stem.from[0]} y1=${stem.from[1]} x2=${stem.to[0]} y2=${stem.to[1]}></line>
        <circle class="dthandle dtrot hp-stair-rotate" cx=${stem.to[0]} cy=${stem.to[1]} r=${hr.toFixed(1)}
          @pointerdown=${(event: PointerEvent) => this.pointerDown(event, source, 'rotate')}
          @click=${stop}></circle>
        <circle class="dtknob" cx=${stem.to[0]} cy=${stem.to[1]} r=${kr.toFixed(2)}></circle>
        ${handles}`}
    </g>` as unknown as TemplateResult;
  }

  public renderDialog(): TemplateResult | typeof nothing {
    const dialog = this.dialog;
    const current = this.stairs.find((item) => item.id === dialog?.id);
    if (!dialog || !current) return nothing;
    const targetState = stairTargetState(
      { ...current, target_space_id: dialog.targetSpaceId || null } as Stair,
      this.owner._space, new Set(this.owner._model.map((item) => item.id)),
      this.owner._hasFixedFloor,
    );
    const directionOptions: ReadonlyArray<readonly [string, I18nKey]> = dialog.kind === 'straight'
      ? [['forward', 'stairs.up'], ['backward', 'stairs.down']] as const
      : [['clockwise', 'stairs.clockwise'], ['counterclockwise', 'stairs.counterclockwise']] as const;
    const imperial = this.owner._imperial;
    const bound = (cm: number): string => String(Math.round((imperial ? cm / 2.54 : cm) * 100) / 100);
    const heightLabel = this.owner._t(dialog.descending ? 'stairs.depth_3d' : 'stairs.height_3d');
    const cutLabel = this.owner._t('stairs.opening_length');
    const showCut = dialog.kind === 'straight' && dialog.descending;
    const currentCut = this.stairs.find(stair => stair.id === dialog.id);
    const storedCut = currentCut?.opening_cm;
    const authoredLength = currentCut?.kind === 'straight' ? currentCut.length : (currentCut?.radius ?? 0)*2;
    const baseLength = stairSizeFromField(dialog.length,dialog.opened.length,authoredLength,imperial);
    const cutBounds = baseLength != null && baseLength > 0
      ? stairCut({ kind:'straight', direction:'backward', length:baseLength,
        opening_cm:storedCut } as Stair) : null;
    const invalidCut = showCut && (dialog.openingBad || !!dialog.opening.trim() && strictNumber(dialog.opening) == null);
    const invalidHeight = !!dialog.heightBadInput || !sceneHeightInput(dialog.height, imperial, [1, 10000]).ok;
    const automaticHeight = isoDisplayWallHeight(this.owner._curSpaceCfg as Parameters<typeof isoDisplayWallHeight>[0])
      / isoDisplayWallHeight() * 140;
    const field = (key: 'length' | 'width' | 'radius', label: I18nKey) => html`
      <label>${this.owner._t(label)}</label>
      <div class="row"><input class="namein tempin" type="number"
        min=${bound(STAIR_MIN_CM)} max=${bound(STAIR_MAX_CM)} step="any"
        .value=${dialog[key]}
        @input=${(event: Event) => this.updateDialog({
          [key]: (event.target as HTMLInputElement).value,
        })}><span class="opl">${this.owner._t(
          imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm',
        )}</span></div>`;
    return html`<hp-dialog form-shell settings-layout compact class="ui-dialog" .hass=${this.owner.hass} data-kind="stairs" wide
      .title=${this.owner._t('stairs.properties')} icon="mdi:stairs"
      @hp-close=${() => this.closeDialog()}>
      <div class="body">
        <label for="stair-type">${this.owner._t('stairs.type')}</label>
        <hp-settings-select><select id="stair-type" data-hp="field" data-field="stair-type" class="areasel"
          @change=${(event: Event) => {
            const kind = (event.target as HTMLSelectElement).value as Stair['kind'];
            const converted = convertStairKind(current, kind);

            this.updateDialog({
              kind,
              length: stairFieldOf(converted.kind === 'straight' ? converted.length : converted.radius * 2, imperial),
              width: stairFieldOf(converted.kind === 'straight' ? converted.width : converted.radius * 2, imperial),
              radius: stairFieldOf(converted.kind === 'spiral' ? converted.radius : Math.max(converted.length, converted.width) / 2, imperial),
              direction: kind === 'straight' ? (dialog.descending ? 'backward' : 'forward') : converted.direction,
            });
          }}>
          <option value="straight" ?selected=${dialog.kind === 'straight'}>${this.owner._t('stairs.straight')}</option>
          <option value="spiral" ?selected=${dialog.kind === 'spiral'}>${this.owner._t('stairs.spiral')}</option>
        </select></hp-settings-select>
        ${dialog.kind === 'straight'
          ? html`${field('length', 'stairs.length')}${field('width', 'stairs.width')}`
          : field('radius', 'stairs.radius')}
        <label for="native-stair-rail">${this.owner._t(dialog.kind === 'spiral' && dialog.descending
          ? 'stairs.railing_down' : 'stairs.railing')}</label>
        <hp-settings-select><select id="native-stair-rail" data-hp="field" data-field="stair-railing" class="areasel"
          @change=${(event: Event) => {
            const railing = (event.target as HTMLSelectElement).value;
            if (isRailingSide(railing)) this.updateDialog({ railing });
          }}>
          ${railingSides.map(value =>
            html`<option value=${value} ?selected=${(dialog.railing ?? 'none') === value}>${this.owner._t(`stairs.rail_${value}`)}</option>`)}
        </select></hp-settings-select>
          <label for="stair-height-3d">${helpLabel(heightLabel, html`<hp-help instant
            .ariaLabel=${heightLabel} .text=${this.owner._t(dialog.descending ? 'stairs.depth_3d_hint' : 'stairs.height_3d_hint')}></hp-help>`)}</label>
          ${unitInput({id:'stair-height-3d',fieldId:'stair-height-3d',value:dialog.height,
            min:Number(sceneHeightText(1,imperial)),max:Number(sceneHeightText(10000,imperial)),step:'any',
            placeholder:sceneHeightText(automaticHeight,imperial),invalid:invalidHeight,preserveBadInput:dialog.heightBadInput,
            unit:this.owner._t(imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
            onInput:(height,input)=>this.updateDialog({height,heightBadInput:input.validity.badInput})})}
          ${invalidHeight ? html`<p class="hpf-error" role="alert">${this.owner._t('stairs.height_3d_error')}</p>` : nothing}
        ${showCut ? html`
          <label for="stair-cut">${helpLabel(cutLabel,html`<hp-help instant .ariaLabel=${cutLabel} .text=${this.owner._t('stairs.opening_length_hint')}></hp-help>`)}</label>
          ${unitInput({id:'stair-cut',fieldId:'stair-cut',value:dialog.openingEdited ? dialog.opening : sceneHeightText(storedCut == null ? undefined : cutBounds?.length ?? storedCut,imperial),
            placeholder:dialog.length,min:cutBounds ? Number(bound(cutBounds.min)) : 0,max:Number(dialog.length),step:'any',invalid:!!invalidCut,preserveBadInput:dialog.openingBad,
            unit:this.owner._t(imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
            onInput:(opening,input)=>this.updateDialog({opening,openingEdited:true,openingBad:input.validity.badInput})})}` : nothing}
        ${dialog.kind === 'straight' && !dialog.descending ? html`
          <label for="stair-underside">${this.owner._t('stairs.shape_3d')}</label>
          <hp-settings-select><select id="stair-underside" class="areasel" data-hp="stair-underside"
            aria-describedby="stair-underside-hint"
            @change=${(event: Event) => this.updateDialog({ undercut: (event.target as HTMLSelectElement).value === 'open' })}>
            <option value="solid" ?selected=${!dialog.undercut}>${this.owner._t('stairs.solid')}</option>
            <option value="open" ?selected=${dialog.undercut}>${this.owner._t('stairs.undercut')}</option>
          </select></hp-settings-select>
          <p id="stair-underside-hint" class="hpf-hint">${this.owner._t('stairs.undercut_hint')}</p>
        ` : nothing}
        <hp-color-opacity data-hp="field" data-field="stair-line-color" .label=${this.owner._t('stairs.line_color')}
          .color=${dialog.color} .opacity=${dialog.opacity}
          .opacityLabel=${this.owner._t('space.opacity')}
          @hp-color-opacity-change=${(event: CustomEvent<{ color: string; opacity: number }>) =>
            this.updateDialog({ color: event.detail.color, opacity: event.detail.opacity })}>
        </hp-color-opacity>
          ${finishFields(Object.entries(STAIR_FINISHES).map(([key,color])=>({key,color})),dialog.materialColors,
            langOf(this.owner.hass as {language?:string}),this.owner._colorPickerLabels,(key,color)=>
              this.updateDialog({materialColors:{...dialog.materialColors,[key]:color}}))}
          <hp-color-opacity data-hp="field" data-field="stair-fill-color" .label=${this.owner._t('stairs.fill_color')}
          .color=${dialog.fillColor} .opacity=${dialog.fillOpacity}
          .opacityLabel=${this.owner._t('space.opacity')}
          @hp-color-opacity-change=${(event: CustomEvent<{ color: string; opacity: number }>) =>
            this.updateDialog({ fillColor: event.detail.color, fillOpacity: event.detail.opacity })}>
        </hp-color-opacity>
        <label>${this.owner._t('stairs.rotation')}</label>
        <input class="namein tempin" type="number" step="any" .value=${dialog.angle}
          @input=${(event: Event) => this.updateDialog({
            angle: (event.target as HTMLInputElement).value,
          })}>
        ${dialog.kind === 'spiral' ? html`
          <label>${this.owner._t('stairs.travel')}</label>
          <div class="hpf-actions" role="group" aria-label=${this.owner._t('stairs.travel')}>
            ${[false, true].map(down => html`
              <button class="btn ${dialog.descending === down ? 'on' : ''}"
                aria-pressed=${String(dialog.descending === down)}
                @click=${() => this.updateDialog({ descending: down })}>
                ${this.owner._t(down ? 'stairs.down' : 'stairs.up')}
              </button>`)}
          </div>` : nothing}
        <label>${this.owner._t(dialog.kind === 'spiral' ? 'stairs.winding' : 'stairs.direction')}</label>
        <div class="hpf-actions" role="group" aria-label=${this.owner._t(dialog.kind === 'spiral' ? 'stairs.winding' : 'stairs.direction')}>${directionOptions.map(([value, key]) => html`
          <button class="btn ${dialog.direction === value ? 'on' : ''}"
            aria-pressed=${String(dialog.direction === value)}
            @click=${() => this.updateDialog({
              direction: value as Stair['direction'],
              ...(dialog.kind === 'straight' ? { descending: value === 'backward' } : {}),
            })}>${this.owner._t(key)}</button>`)}</div>
        <label for="stair-target">${this.owner._t('stairs.target')}</label>
        <hp-settings-select><select id="stair-target" data-hp="field" data-field="stair-target" class="areasel"
          @change=${(event: Event) => this.updateDialog({
            targetSpaceId: (event.target as HTMLSelectElement).value,
          })}>
          <option value="" ?selected=${dialog.targetSpaceId === ''}>${this.owner._t('stairs.no_target')}</option>
          ${this.owner._model.filter((item) => item.id !== this.owner._space).map((item) => html`
            <option value=${item.id} ?selected=${dialog.targetSpaceId === item.id}>${item.title}</option>`)}
        </select></hp-settings-select>
        ${targetState !== 'active' ? html`<p class="hpf-hint hpf-note-warning">${this.owner._t(
          targetState === 'fixed' ? 'stairs.fixed_floor' : 'stairs.target_warning',
        )}</p>` : nothing}
      </div>
      <div class="row dialog-action-footer" slot="footer">
        <button class="btn danger" data-hp="dialog-confirm" @click=${() => this.delete(dialog.id)}>
          <ha-icon icon="mdi:delete-outline"></ha-icon>${this.owner._t('btn.delete')}</button>
        <span class="spacer"></span>
        <button class="btn ghost" data-hp="dialog-cancel"
          @click=${() => this.closeDialog()}>${this.owner._t('btn.cancel')}</button>
        <button class="btn on" data-hp="dialog-confirm" ?disabled=${invalidHeight || invalidCut} @click=${() => this.saveDialog()}>
          <ha-icon icon="mdi:check"></ha-icon>${this.owner._t('btn.save')}</button>
      </div>
    </hp-dialog>`;
  }

  private closeDialog(): void {
    this.dialog = null;
    this.owner.requestUpdate();
  }
}
