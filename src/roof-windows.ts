import { touchEditorHints } from './editor-touch-hints';
import { editorZoom } from './editor-zoom';
/** Free roof windows are attached to rooms without creating wall openings. */
import { planLengthFromCm, planLengthToCm, RENDER_UNITS_PER_CM, renderLengthToCm } from './physical-coordinates';
import { html, svg, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { roomPoly } from './logic';
import { contentFingerprint } from './visual-continuity';
import { turnPoint } from './view-frame';
import { CANONICAL_VIEW_BASIS } from './view-coordinate-basis';
import { columnBody, partitionBody } from './physical-geometry';
import type { I18nKey } from './i18n';
import type { PlanHost } from './plan-host';
import { roofFits, type RoofWindow } from './roof-window-geometry';
export type { RoofWindow } from './roof-window-geometry';
import type { MarkupTool } from './card-runtime';
import type { SpaceModel, RoomCfg } from './types';
import type { SpaceGeometryState } from './geometry-history-state';

export interface RoofWindowHost {
  _editorRuntime?: { properties: { wide: boolean; retireSelection(): void } } | null;
  _space: string; _rotation: 0|45|90|135|180|225|270|315; _mode: string; _tool: MarkupTool; _suppressClick: boolean;
  _curSpaceCfg: { roof_windows?: RoofWindow[] } | null;
  readonly _canEdit: boolean;
  readonly _kiosk: boolean;
  readonly isConnected: boolean;
  readonly renderRoot: ParentNode;
  readonly planHost: PlanHost;
  _cfgEpoch: number; _modelCache: unknown;
  _renderProjection: string;
  hass: { themes?: { darkMode?: boolean } };
  _spaceModel(): SpaceModel | undefined;
  _innerRoomContour(space: SpaceModel, id: string): number[][] | null;
  _svgPoint(event: MouseEvent): number[];
  _geometrySnapshot(): SpaceGeometryState | null;
  _recordGeometry(label: string, before: SpaceGeometryState | null): void;
  _saveConfigDebounced(): void; _showToast(text: string, id?: I18nKey): void;
  _t(key: I18nKey): string;
  _activateMarkupTool(tool: MarkupTool): void; requestUpdate(): void;
}

const MAX_WINDOWS = 250;
const MIN_SIZE_CM = 30;
const MAX_SIZE_CM = 300;
const EMPTY_WINDOWS: RoofWindow[] = [];
type WindowField = 'width' | 'height' | 'angle';
type DragMode = 'move' | 'resize' | 'rotate';

const normAngle = (a: number): number => ((a % 360) + 360) % 360;

export class RoofWindowRuntime {
  private selectedId: string | null = null;
  private roomGearActivation: EventTarget | null = null;
  private selectionSpace = '';
  private preview: { space: string; window: RoofWindow } | null = null;
  private message: I18nKey | null = null;
  private drag: { window: RoofWindow; space: string; pointerId: number; mode: DragMode;
    target: Element; start: number[]; next: RoofWindow; rotation: RoofWindowHost['_rotation'];
    authority: PlanHost['authorityKey']; writeRevision: number; moved: boolean } | null = null;
  private visible: { space: SpaceModel; items: RoofWindow[]; epoch: number; windows: RoofWindow[] } | null = null;
  private masonry: { space: SpaceModel; bodies: number[][][] } | null = null;
  public version = 0;

  public constructor(private readonly host: RoofWindowHost) {}

  private get items(): RoofWindow[] { return this.host._curSpaceCfg?.roof_windows ?? EMPTY_WINDOWS; }
  private get canEdit(): boolean {
    return this.host.isConnected && this.host._mode === 'plan' && this.host._canEdit && !this.host._kiosk;
  }
  private get canSelect(): boolean { return this.canEdit && ['select', 'skylight'].includes(this.host._tool); }
  public get selected(): RoofWindow | undefined {
    return this.canSelect && this.selectionSpace === this.host._space
      ? this.items.find(window => window.id === this.selectedId) : undefined;
  }
  public get panelVisible(): boolean {
    return this.canEdit && (!!this.selected || this.host._tool === 'skylight');
  }

  private floor(room: RoomCfg, space: SpaceModel): number[][] {
    return this.host._innerRoomContour(space, room.id || '') ?? roomPoly(room) ?? [];
  }
  private masonryBodies(space: SpaceModel): number[][][] {
    if (this.masonry?.space === space)
      return this.masonry.bodies;
    // An ordinary opening in a wall is not a skylight placement surface.
    const bodies = space.wall_columns.map(column => columnBody(column, RENDER_UNITS_PER_CM));
    for (const wall of [...space.wall_segments, ...space.partitions]) {
      if (wall.cm <= 0) continue;
      const body = partitionBody(wall.a, wall.b, wall.cm, RENDER_UNITS_PER_CM);
      if (body) bodies.push(body);
    }
    this.masonry = { space, bodies };
    return bodies;
  }
  private owner(window: RoofWindow): RoomCfg | undefined {
    const space = this.host._spaceModel();
    if (!space) return;
    const bodies = this.masonryBodies(space);
    const fits = (room: RoomCfg) => !!room.id && roofFits(window, this.floor(room, space), bodies);
    const current = space.rooms.find(room => room.id === window.room_id);
    return current && fits(current) ? current : space.rooms.find(fits);
  }
  private valid(window: RoofWindow, space = this.host._spaceModel(), bodies?: number[][][]): boolean {
    const room = space?.rooms.find(candidate => candidate.id === window.room_id);
    return !!space && !!room && roofFits(window, this.floor(room, space), bodies ?? this.masonryBodies(space));
  }

  /** Missing rooms keep the editable record. Only attached windows are drawn in View. */
  public get visibleItems(): RoofWindow[] {
    const items = this.items;
    const space = items.length ? this.host._spaceModel() : undefined;
    if (!space) return EMPTY_WINDOWS;
    const epoch = this.host._cfgEpoch;
    if (this.visible?.space === space && this.visible.items === items && this.visible.epoch === epoch)
      return this.visible.windows;
    const bodies = this.masonryBodies(space);
    const windows = items.filter(window => this.valid(window, space, bodies));
    this.visible = { space, items, epoch, windows };
    return windows;
  }

  /** History can put back a removed pane only if the ordinary writer can
   * validate it as a new placement in the currently authored floor. */
  public canRestoreHistory(before: SpaceGeometryState, target: SpaceGeometryState, space?: SpaceModel): boolean {
    if (!target.roof_windows?.length) return true;
    const previous = new Map(before.roof_windows?.map(window => [window.id, window]));
    const changed = target.roof_windows.filter(window =>
      contentFingerprint(window) !== contentFingerprint(previous.get(window.id)));
    if (!changed.length) return true;
    if (!space) return false;
    const masonry = this.masonryBodies(space);
    const allowedSize = (span: number) => {
      const cm = planLengthToCm(span);
      return cm >= MIN_SIZE_CM - 1e-9 && cm <= MAX_SIZE_CM + 1e-9;
    };
    return changed.every(window => {
      const room = space.rooms.find(room => room.id === window.room_id);
      const contour = room && roomPoly(room);
      return !!contour && allowedSize(window.width) && allowedSize(window.height) && roofFits(window, contour, masonry);
    });
  }

  private defaultAt([x, y]: number[]): RoofWindow {
    return { id: 'preview', room_id: '', x: x / 1000, y: y / 1000,
      width: planLengthFromCm(78), height: planLengthFromCm(118), angle: 0,
      appearance: 'outline', light: false };
  }
  private changed(): void {
    this.version++;
    this.host.requestUpdate();
  }
  private cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    if (drag.target.hasPointerCapture(drag.pointerId)) drag.target.releasePointerCapture(drag.pointerId);
  }
  public cancelTouchPreview(): void {
    if (!this.drag && !this.preview) return;
    this.cancelDrag();
    this.preview = null;
    this.changed();
  }
  public compactOpen = false;
  public openCompact(): void {
    if (!this.selected) return;
    this.compactOpen = true;
    this.changed();
  }
  public clear(): void {
    this.compactOpen = false;
    this.cancelDrag();
    this.selectedId = null;
    this.preview = null;
    this.message = null;
    this.changed();
  }
  public select(id: string): boolean {
    if (!this.canEdit || !this.items.some(window => window.id === id)) return false;
    if (!this.canSelect) this.host._activateMarkupTool('select');
    if (!this.canSelect) return false;
    this.host._editorRuntime?.properties.retireSelection();
    this.compactOpen = false;
    this.selectedId = id;
    this.selectionSpace = this.host._space;
    this.preview = null;
    this.message = null;
    this.changed();
    return true;
  }
  public focusEditorField(key: WindowField): void {
    if (!this.selected) return;
    if (!this.host._editorRuntime?.properties.wide) this.openCompact();
    requestAnimationFrame(() => this.host.renderRoot.querySelector<HTMLElement>('#roof-' + key)?.focus());
  }
  public activate(): void {
    if (!this.canEdit) return;
    this.host._activateMarkupTool('skylight');
    this.clear();
  }
  public hover(event: PointerEvent): void {
    if (!this.canEdit || this.host._tool !== 'skylight' || this.drag || event.buttons) return;
    const window = this.defaultAt(this.host._svgPoint(event));
    window.room_id = this.owner(window)?.id ?? '';
    this.preview = { space: this.host._space, window };
    this.changed();
  }
  public leave(): void {
    if (!this.preview) return;
    this.preview = null;
    this.changed();
  }
  public click(event: MouseEvent): boolean {
    if (!this.canEdit || this.host._suppressClick) return false;
    if (this.host._tool !== 'skylight') {
      if (this.selected) this.clear();
      return false;
    }
    if (this.items.length >= MAX_WINDOWS) {
      this.host._showToast(this.host._t('roof.limit'), 'roof.limit');
      return true;
    }
    const window = this.defaultAt(this.host._svgPoint(event));
    const owner = this.owner(window);
    if (!owner?.id) {
      this.host._showToast(this.host._t('roof.fit'), 'roof.fit');
      return true;
    }
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    window.id = 'roof-' + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    window.room_id = owner.id;
    this.commit([...this.items, window], 'roof.add');
    this.host._activateMarkupTool('select');
    this.selectedId = window.id;
    this.selectionSpace = this.host._space;
    this.preview = null;
    this.changed();
    return true;
  }
  private commit(items: RoofWindow[], label: I18nKey): void {
    const space = this.host._curSpaceCfg;
    if (!this.canEdit || !space) return;
    const before = this.host._geometrySnapshot();
    // An explicit empty list distinguishes deleting the final window from
    // an older client omitting a field it does not understand.
    space.roof_windows = items;
    this.host._cfgEpoch++;
    this.host._modelCache = null;
    this.host._recordGeometry(this.host._t(label), before);
    this.host._saveConfigDebounced();
    this.changed();
  }
  private replace(original: RoofWindow, next: RoofWindow): void {
    this.commit(this.items.map(window => window === original ? next : window), 'roof.edit');
  }
  public remove(): boolean {
    const window = this.selected;
    if (!window) return false;
    this.commit(this.items.filter(candidate => candidate.id !== window.id), 'roof.delete');
    this.clear();
    return true;
  }
  public escape(): boolean {
    if (!this.canEdit || (!this.selected && !this.drag && this.host._tool !== 'skylight')) return false;
    if (this.drag) {
      this.cancelDrag();
      this.changed();
      return true;
    }
    if (this.compactOpen) { this.compactOpen = false; this.changed(); return true; }
    this.clear();
    if (this.host._tool === 'skylight') this.host._activateMarkupTool('select');
    return true;
  }
  /** The room gear is rendered above the plan. Let the actual pane capture
   * a pointer over its footprint while preserving the rest of the gear. */
  public captureRoomGearPointer(event: PointerEvent): boolean {
    this.roomGearActivation = null;
    if (!this.canSelect || this.drag || event.button !== 0 || !this.items.length) return false;
    const point = this.host._svgPoint(event);
    const window = [...this.items].reverse().find(item => {
      const x = point[0] - item.x * 1000, y = point[1] - item.y * 1000;
      const angle = item.angle * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
      return Math.abs(x * cos + y * sin) <= item.width * 500
        && Math.abs(y * cos - x * sin) <= item.height * 500;
    });
    if (!window) return false;
    const pane = this.host.renderRoot.querySelector('.stage .roof-windows [data-id="'
      + CSS.escape(window.id) + '"] [data-hp="roof-aperture"]');
    if (!pane) return false;
    this.roomGearActivation = event.currentTarget;
    this.down(event, window, 'move', pane);
    return true;
  }

  public consumeRoomGearClick(event: MouseEvent): boolean {
    if (!event.detail || this.roomGearActivation !== event.currentTarget) return false;
    this.roomGearActivation = null;
    event.stopPropagation();
    return true;
  }

  public beginSelectedMove(event: PointerEvent, id: string, source: Element): void {
    const window = this.items.find(item => item.id === id);
    const pane = source.querySelector('[data-hp="roof-aperture"]');
    if (window && pane) this.down(event, window, 'move', pane);
  }

  private down(event: PointerEvent, window: RoofWindow, mode: DragMode, target = event.currentTarget as Element): void {
    if (!this.canSelect || this.drag || event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    this.host._activateMarkupTool('select');
    if (this.selectedId !== window.id) this.compactOpen = false;
    this.selectedId = window.id;
    this.selectionSpace = this.host._space;
    this.message = null;
    this.drag = { window, space: this.host._space, pointerId: event.pointerId, mode, target,
      start: this.host._svgPoint(event), next: { ...window }, rotation: this.host._rotation,
      authority: this.host.planHost.authorityKey, writeRevision: this.host.planHost.writeAuthorityRevision, moved: false };
    target.setPointerCapture(event.pointerId);
    this.changed();
  }
  private get currentDrag(): typeof this.drag {
    const drag = this.drag;
    return drag && this.canSelect && drag.space === this.host._space && drag.rotation === this.host._rotation
      && drag.authority === this.host.planHost.authorityKey && drag.writeRevision === this.host.planHost.writeAuthorityRevision
      && this.items.includes(drag.window) ? drag : null;
  }
  private move(event: PointerEvent): void {
    const drag = this.currentDrag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.stopPropagation();
    const [x, y] = this.host._svgPoint(event);
    const [startX, startY] = drag.start;
    if (!drag.moved && Math.hypot(x - startX, y - startY) < .5) return;
    const next = { ...drag.window };
    drag.moved = true;
    if (drag.mode === 'move') {
      next.x += (x - startX) / 1000;
      next.y += (y - startY) / 1000;
    } else {
      const dx = x - next.x * 1000, dy = y - next.y * 1000;
      if (drag.mode === 'rotate') {
        const step = event.shiftKey ? 15 : 1;
        const angle = (Math.atan2(dy, dx) + Math.PI / 2) * 180 / Math.PI;
        next.angle = normAngle(Math.round(angle / step) * step);
      } else {
        const angle = next.angle * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
        const size = (distance: number) => planLengthFromCm(Math.min(MAX_SIZE_CM,
          Math.max(MIN_SIZE_CM, renderLengthToCm(2 * Math.abs(distance)))));
        next.width = size(dx * cos + dy * sin);
        next.height = size(-dx * sin + dy * cos);
      }
    }
    next.room_id = this.owner(next)?.id ?? '';
    drag.next = next;
    this.changed();
  }
  private up(event: PointerEvent, cancel = false): void {
    if (!this.drag || this.drag.pointerId !== event.pointerId) return;
    const drag = this.currentDrag;
    event.stopPropagation();
    this.cancelDrag();
    if (!cancel && drag?.moved) {
      const owner = this.owner(drag.next);
      if (owner?.id) this.replace(drag.window, { ...drag.next, room_id: owner.id });
      else this.host._showToast(this.host._t('roof.fit'), 'roof.fit');
    }
    this.changed();
  }
  private symbol(w: RoofWindow, selected: boolean, preview: boolean, screenScale: number): TemplateResult {
    const width=w.width*1000, height=w.height*1000;
    const orphan = !preview && !this.valid(w), invalid = orphan || (preview && !w.room_id);
    const input = this.canSelect;
    const color = invalid ? '#d77d26' : selected || preview ? 'var(--primary-color, #039be5)' : 'var(--hp-roof-ink, #6c858e)';
    // Match the ordinary window leaf's 3 grid-visual units, including zoom.
    const sw = (15 * CANONICAL_VIEW_BASIS.canonicalToScene), pad=6/screenScale, handle=3.5/screenScale;
    const rails=`M ${-width/2} ${-height/2} H ${width/2} M ${-width/2} ${height/2} H ${width/2}`;
    const events = (mode: DragMode) => (e: PointerEvent) => this.down(e,w,mode);
    return svg`<g data-hp="roof-window" data-id=${w.id} data-room=${w.room_id} data-appearance="blue-rails"
      data-orphan=${String(orphan)} transform="translate(${w.x*1000} ${w.y*1000}) rotate(${w.angle})"
      opacity=${preview ? .58 : 1} style="pointer-events:${input && !preview ? 'all' : 'none'};cursor:${input ? 'move' : 'default'}"
      @click=${(e: Event)=>e.stopPropagation()} @dblclick=${(e: Event)=>e.stopPropagation()}>
      <rect data-hp="roof-aperture" x=${-width/2} y=${-height/2} width=${width} height=${height}
        fill="#58a9d6" fill-opacity="0.18" stroke="none"
        @pointerdown=${events('move')} @pointermove=${(e: PointerEvent)=>this.move(e)}
        @pointerup=${(e: PointerEvent)=>this.up(e)} @pointercancel=${(e: PointerEvent)=>this.up(e,true)} @lostpointercapture=${(e: PointerEvent)=>this.up(e,true)}></rect>
      <path data-hp="roof-rails" d=${rails} fill="none" stroke=${color}
        stroke-width=${sw} stroke-linecap="butt" pointer-events="none"></path>
      ${selected ? svg`<rect x=${-width/2-pad} y=${-height/2-pad} width=${width+2*pad} height=${height+2*pad}
        fill="none" stroke=${color} stroke-dasharray="3 3" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"></rect>
        <line x1="0" y1=${-height/2-pad} x2="0" y2=${-height/2-26/screenScale} stroke=${color} vector-effect="non-scaling-stroke" pointer-events="none"></line>
        <circle data-hp="roof-rotate" cx="0" cy=${-height/2-26/screenScale} r=${handle*1.35} fill="white" stroke=${color}
          vector-effect="non-scaling-stroke" style="cursor:grab" @pointerdown=${events('rotate')}
          @pointermove=${(e: PointerEvent)=>this.move(e)} @pointerup=${(e: PointerEvent)=>this.up(e)} @pointercancel=${(e: PointerEvent)=>this.up(e,true)} @lostpointercapture=${(e: PointerEvent)=>this.up(e,true)}></circle>
        ${[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>svg`<rect data-hp="roof-resize" x=${x*(width/2+pad)-handle} y=${y*(height/2+pad)-handle}
          width=${handle*2} height=${handle*2} rx=${1/screenScale} fill="white" stroke=${color} vector-effect="non-scaling-stroke"
          style="cursor:nwse-resize" @pointerdown=${events('resize')} @pointermove=${(e: PointerEvent)=>this.move(e)}
          @pointerup=${(e: PointerEvent)=>this.up(e)} @pointercancel=${(e: PointerEvent)=>this.up(e,true)} @lostpointercapture=${(e: PointerEvent)=>this.up(e,true)}></rect>`)}` : nothing}
    </g>`;
  }
  public render(view: {w: number}, stageWidth: number, hidden: boolean, ink: string): TemplateResult | typeof nothing {
    if (this.host._mode === 'view') return nothing;
    if (hidden && this.host._mode !== 'plan') return nothing;
    const scale = Math.max(.15, stageWidth / view.w);
    const drag = this.currentDrag;
    const preview = this.preview?.space === this.host._space ? this.preview.window : null;
    return svg`<g class="roof-windows" style="--hp-roof-ink:${ink}">
      ${repeat(this.canEdit ? this.items : this.visibleItems, window => window.id, window => this.symbol(
        drag?.window === window ? drag.next : window, this.selected === window, false, scale))}
      ${this.canEdit && this.host._tool === 'skylight' && preview ? this.symbol(preview, false, true, scale) : nothing}
    </g>`;
  }
  public renderView(view: {x: number; y: number; w: number; h: number}, hidden: boolean, ink: string): TemplateResult | typeof nothing {
    if (this.host._mode !== 'view' || this.host._renderProjection === 'iso' || hidden) return nothing;
    const items = this.visibleItems;
    if (!items.length) return nothing;
    // A shared HTML camera keeps glazing aligned during live pan/zoom. Its
    // backdrop includes both SVG furniture and HTML devices, without cloning
    // their content or intercepting their actions. Editor hit targets stay SVG.
    const rail = (15 * CANONICAL_VIEW_BASIS.canonicalToScene) / view.w * 100;
    const center = (w: RoofWindow) => turnPoint([w.x*1000,w.y*1000], this.host._rotation);
    return html`<div class="roof-glazing-layer" data-hp-live-layer="camera" aria-hidden="true"
      style="--hp-roof-ink:${ink};--hp-roof-rail:${rail}cqw">
      ${repeat(items, w => w.id, w => html`<div class="roof-glazing" data-hp="roof-window" data-id=${w.id}
        data-room=${w.room_id} data-appearance="frosted-blue-rails"
        style="left:${(center(w)[0]-view.x)/view.w*100}%;top:${(center(w)[1]-view.y)/view.h*100}%;width:${w.width*1000/view.w*100}%;height:${w.height*1000/view.h*100}%;transform:translate(-50%,-50%) rotate(${w.angle+this.host._rotation}deg)">
        <div class="roof-glazing-pane" data-hp="roof-aperture"></div>
        <div class="roof-glazing-rail roof-glazing-rail-top" data-hp="roof-rail"></div>
        <div class="roof-glazing-rail roof-glazing-rail-bottom" data-hp="roof-rail"></div>
      </div>`)}
    </div>`;
  }
  private field(key: WindowField, labelKey: I18nKey, window: RoofWindow): TemplateResult {
    const label = this.host._t(labelKey);
    const angular = key === 'angle';
    const value = angular ? window.angle : planLengthToCm(window[key]);
    const apply = (event: Event) => {
      if (this.selected !== window) return;
      const input = event.target as HTMLInputElement;
      const value = input.valueAsNumber;
      if (!Number.isFinite(value) || (!angular && (value < MIN_SIZE_CM || value > MAX_SIZE_CM))) {
        this.message = angular ? 'roof.invalid_angle' : 'roof.invalid_size';
        this.changed();
        return;
      }
      const next = { ...window, [key]: angular ? normAngle(value) : planLengthFromCm(value) };
      const owner = this.owner(next);
      if (!owner?.id) {
        this.message = 'roof.fit';
        this.changed();
        return;
      }
      this.message = null;
      this.replace(window, { ...next, room_id: owner.id });
    };
    return html`<div class="hp-prop-field"><label for=${'roof-' + key}>${label}</label><div class="hp-prop-control">
      <input id=${'roof-' + key} aria-label=${label} type="number" min=${angular ? 0 : MIN_SIZE_CM}
        max=${angular ? 359 : MAX_SIZE_CM} step="any"
        .value=${String(Math.round(value * 10) / 10)} style="width:100%;min-width:0;background:transparent;border:0;outline:0;color:inherit"
        @change=${apply} @keydown=${(event: KeyboardEvent) => {
          event.stopPropagation();
          const input = event.target as HTMLInputElement;
          if (event.key === 'Enter') input.blur();
          if (event.key === 'Escape') { input.value = String(value); input.blur(); }
        }}>
      <span class="hp-prop-unit">${angular ? '°' : this.host._t('roof.cm')}</span></div></div>`;
  }

  public panel(compact = false): TemplateResult | typeof nothing {
    if (!this.panelVisible) return nothing;
    const text = (key: I18nKey) => this.host._t(key);
    const window = this.selected;
    const room = this.host._spaceModel()?.rooms.find(candidate => candidate.id === window?.room_id);
    const close = () => {
      if (compact) { this.compactOpen = false; this.changed(); return; }
      this.clear(); this.host._activateMarkupTool('select');
    };
    return html`<aside class="hp-properties" data-hp="roof-properties" data-compact=${compact ? 'bottom' : nothing} data-theme=${this.host.hass?.themes?.darkMode ? 'dark' : 'light'}
      aria-label=${text('roof.title')} @pointerdown=${(e: Event) => e.stopPropagation()}
      @click=${(e: Event) => e.stopPropagation()} @wheel=${(e: Event) => e.stopPropagation()}>
      <header class="hp-prop-head">
        ${compact ? editorZoom : nothing}
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <div class="hp-prop-title">${text('roof.title')}</div>
          <button class="btn ghost barclose" aria-label=${text('roof.close')} data-hp-tooltip=${text('roof.close')} @click=${close}>
            <ha-icon icon="mdi:close"></ha-icon></button>
        </div>
        <div class="hp-prop-meta">${window ? room?.name || text('roof.no_room') : text('roof.inside')}</div>
      </header>
      <div class="hp-prop-scroll">${window ? html`
        <section class="hp-prop-group">
          <div class="hp-prop-group-title">${text('roof.geometry')}</div>
          <div class="hp-prop-fields">
            ${this.field('width', 'roof.width', window)}${this.field('height', 'roof.length', window)}
            ${this.field('angle', 'roof.angle', window)}
          </div>
          <p class="hp-prop-hint">${text('roof.gesture')}</p>
          ${this.message ? html`<p class="hp-prop-error" role="alert">${text(this.message)}</p>` : nothing}
          ${this.visibleItems.includes(window) ? nothing : html`<p class="hp-prop-error">${text('roof.orphan')}</p>`}
        </section>
        <section class="hp-prop-group">
          <div class="hp-prop-group-title">${text('roof.display')}</div>
          <p class="hp-prop-hint">${text('roof.symbol_help')}</p>
        </section>` : html`<section class="hp-prop-group">
          <p>${text('roof.place')}</p><p class="hp-prop-hint">${text('roof.default_size')}</p>
        </section>`}</div>
      <footer class="hp-prop-foot">
        ${window ? html`<button class="hp-prop-action delete danger" style="width:100%" @click=${() => this.remove()}>
          <ha-icon icon="mdi:delete-outline"></ha-icon>${text('roof.delete')}</button>` : nothing}
        ${touchEditorHints() ? nothing : html`<div class="hp-prop-help"><div><kbd>Esc</kbd>${text('roof.cancel')}</div><div><kbd>Ctrl Z</kbd>${text('roof.undo')}</div></div>`}
      </footer>
    </aside>`;
  }
}
