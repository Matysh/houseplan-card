/** #934 owner-requested local design prototype. No HA schema contract yet. */
import { html, svg, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { roomPoly } from './logic';
import { turnPoint } from './view-frame';
import { gridVisualUnits } from './grid-scale';
import { roofFits, type RoofWindow } from './roof-window-geometry';
export type { RoofWindow } from './roof-window-geometry';
import type { MarkupTool } from './card-runtime';
import type { SpaceModel, RoomCfg } from './types';
import type { SpaceGeometryState } from './geometry-history-state';

export interface RoofWindowHost {
  _space: string; _rotation: 0|45|90|135|180|225|270|315; _mode: string; _tool: MarkupTool; _suppressClick: boolean;
  _curSpaceCfg: { roof_windows?: RoofWindow[] } | null;
  _cfgEpoch: number; _modelCache: unknown; _gridPitch: number; _cellCm: number;
  _renderProjection: string; _renderPlanHass: unknown;
  hass: { themes?: { darkMode?: boolean } };
  _spaceModel(): SpaceModel | undefined;
  _innerRoomContour(space: SpaceModel, id: string): number[][] | null;
  _cleanFloor(room: RoomCfg, floor: number[][], space: SpaceModel): { path: string };
  _rawPhysicalBodiesR(space?: SpaceModel): number[][][];
  _effNorth(): number | null; _effSunRays(): boolean;
  _svgPoint(event: MouseEvent): number[];
  _geometrySnapshot(): SpaceGeometryState | null;
  _recordGeometry(label: string, before: SpaceGeometryState | null): void;
  _saveConfigDebounced(): void; _showToast(text: string): void;
  _activateMarkupTool(tool: MarkupTool): void; requestUpdate(): void;
}

const normAngle = (a: number): number => ((a % 360) + 360) % 360;

export class RoofWindowRuntime {
  private selectedId: string | null = null;
  private selectionSpace = '';
  private preview: RoofWindow | null = null;
  private message = '';
  private drag: { id: string; space: string; pid: number; mode: 'move'|'resize'|'rotate'; start: number[];
    original: RoofWindow; next: RoofWindow; before: SpaceGeometryState | null; moved: boolean } | null = null;
  public constructor(private readonly host: RoofWindowHost) {}
  private get items(): RoofWindow[] { return this.host._curSpaceCfg?.roof_windows ?? []; }
  private get scale(): number { return this.host._gridPitch / this.host._cellCm; }
  public get selected(): RoofWindow | undefined {
    return this.selectionSpace === this.host._space && ['select','skylight'].includes(this.host._tool)
      ? this.items.find(w => w.id === this.selectedId) : undefined;
  }
  public get panelVisible(): boolean { return this.host._mode === 'plan' && (!!this.selected || this.host._tool === 'skylight'); }
  private floor(room: RoomCfg, space: SpaceModel): number[][] {
    return this.host._innerRoomContour(space, room.id || '') ?? roomPoly(room) ?? [];
  }
  private owner(w: RoofWindow): RoomCfg | undefined {
    const space = this.host._spaceModel();
    return space?.rooms.find(r => r.id && roofFits(w, this.floor(r, space), this.host._rawPhysicalBodiesR(space)));
  }
  private valid(w: RoofWindow): boolean { return this.owner(w)?.id === w.room_id; }
  private defaultAt(point: number[]): RoofWindow {
    return { id: 'preview', room_id: '', x: point[0]/1000, y: point[1]/1000,
      width: 78*this.scale/1000, height: 118*this.scale/1000, angle: 0, appearance: 'outline', light: false };
  }
  public version = 0;
  public clear(): void {
    this.drag = null; this.selectedId = null; this.preview = null; this.message = ''; this.version++; this.host.requestUpdate();
  }
  public activate(): void {
    this.host._activateMarkupTool('skylight'); this.clear();
  }
  public hover(event: PointerEvent): void {
    if (this.host._mode !== 'plan' || this.host._tool !== 'skylight' || this.drag || event.buttons) return;
    this.preview = this.defaultAt(this.host._svgPoint(event));
    this.preview.room_id = this.owner(this.preview)?.id || '';
    this.version++; this.host.requestUpdate();
  }
  public leave(): void { if (this.preview) { this.preview = null; this.version++; this.host.requestUpdate(); } }
  public click(event: MouseEvent): boolean {
    if (this.host._mode !== 'plan' || this.host._suppressClick) return false;
    if (this.host._tool !== 'skylight') { if (this.selected) this.clear(); return false; }
    const w = this.defaultAt(this.host._svgPoint(event)), owner = this.owner(w);
    if (!owner?.id) { this.host._showToast('Разместите окно целиком внутри комнаты'); return true; }
    w.id = `roof-${crypto.randomUUID()}`; w.room_id = owner.id;
    this.commit([...this.items, w], 'Добавить мансардное окно');
    this.host._activateMarkupTool('select'); this.selectedId = w.id; this.selectionSpace = this.host._space;
    this.preview = null; this.version++; this.host.requestUpdate(); return true;
  }
  private commit(items: RoofWindow[], label: string, before = this.host._geometrySnapshot()): void {
    if (!this.host._curSpaceCfg) return;
    if (items.length) this.host._curSpaceCfg.roof_windows = items;
    else delete this.host._curSpaceCfg.roof_windows;
    this.host._cfgEpoch++; this.host._modelCache = null;
    this.host._recordGeometry(label, before); this.host._saveConfigDebounced(); this.version++; this.host.requestUpdate();
  }
  private replace(w: RoofWindow, label: string): void { this.commit(this.items.map(i => i.id === w.id ? w : i), label); }
  public remove(): boolean {
    const w = this.selected;
    if (!w || this.host._mode !== 'plan') return false;
    this.commit(this.items.filter(i => i.id !== w.id), 'Удалить мансардное окно'); this.clear(); return true;
  }
  public escape(): boolean {
    if (this.host._mode !== 'plan' || (!this.selected && !this.drag && this.host._tool !== 'skylight')) return false;
    if (this.drag) { this.drag = null; this.version++; this.host.requestUpdate(); return true; }
    this.clear(); if (this.host._tool === 'skylight') this.host._activateMarkupTool('select'); return true;
  }
  private down(event: PointerEvent, w: RoofWindow, mode: 'move'|'resize'|'rotate'): void {
    if (this.host._mode !== 'plan' || !['select','skylight'].includes(this.host._tool) || event.button !== 0) return;
    event.stopPropagation(); event.preventDefault();
    this.host._activateMarkupTool('select'); this.selectedId = w.id; this.selectionSpace = this.host._space; this.message = '';
    this.drag = { id: w.id, space: this.host._space, pid: event.pointerId, mode, start: this.host._svgPoint(event),
      original: {...w}, next: {...w}, before: this.host._geometrySnapshot(), moved: false };
    (event.currentTarget as Element).setPointerCapture(event.pointerId); this.version++; this.host.requestUpdate();
  }
  private move(event: PointerEvent): void {
    const d = this.drag;
    if (!d || d.pid !== event.pointerId) return;
    event.stopPropagation(); const p = this.host._svgPoint(event), w = {...d.original};
    if (Math.hypot(p[0]-d.start[0],p[1]-d.start[1]) < .5) return;
    d.moved = true;
    if (d.mode === 'move') { w.x += (p[0]-d.start[0])/1000; w.y += (p[1]-d.start[1])/1000; }
    else if (d.mode === 'rotate') {
      const a = (Math.atan2(p[1]-w.y*1000,p[0]-w.x*1000)+Math.PI/2)*180/Math.PI;
      w.angle = normAngle(Math.round(a/(event.shiftKey ? 15 : 1))*(event.shiftKey ? 15 : 1));
    } else {
      const a = w.angle*Math.PI/180, dx = p[0]-w.x*1000, dy=p[1]-w.y*1000;
      w.width = Math.max(30*this.scale, 2*Math.abs(dx*Math.cos(a)+dy*Math.sin(a)))/1000;
      w.height = Math.max(30*this.scale, 2*Math.abs(-dx*Math.sin(a)+dy*Math.cos(a)))/1000;
      w.width = Math.min(w.width,300*this.scale/1000); w.height=Math.min(w.height,300*this.scale/1000);
    }
    w.room_id = this.owner(w)?.id || ''; d.next = w; this.version++; this.host.requestUpdate();
  }
  private up(event: PointerEvent, cancel = false): void {
    const d = this.drag;
    if (!d || d.pid !== event.pointerId) return;
    event.stopPropagation(); this.drag = null;
    if (!cancel && d.moved && d.space === this.host._space) {
      if (d.next.room_id) this.commit(this.items.map(i => i.id === d.id ? d.next : i), 'Изменить мансардное окно', d.before);
      else this.host._showToast('Окно должно целиком помещаться в комнате');
    }
    this.version++; this.host.requestUpdate();
  }
  private symbol(w: RoofWindow, selected: boolean, preview: boolean, screenScale: number): TemplateResult {
    const width=w.width*1000, height=w.height*1000;
    const orphan = !preview && !this.valid(w), invalid = orphan || (preview && !w.room_id);
    const editing = this.host._mode === 'plan', input = editing && ['select','skylight'].includes(this.host._tool);
    const color = invalid ? '#d77d26' : selected || preview ? 'var(--primary-color, #039be5)' : 'var(--hp-roof-ink, #6c858e)';
    // Match the ordinary window leaf's 3 grid-visual units, including zoom.
    const sw = gridVisualUnits(3, this.host._cellCm), pad=6/screenScale, handle=3.5/screenScale;
    const rails=`M ${-width/2} ${-height/2} H ${width/2} M ${-width/2} ${height/2} H ${width/2}`;
    const events = (mode: 'move'|'resize'|'rotate') => (e: PointerEvent) => this.down(e,w,mode);
    // Legacy appearance values remain readable; the local prototype now uses
    // one overhead-plan notation for both. Its footprint also anchors the light.
    return svg`<g data-hp="roof-window" data-id=${w.id} data-room=${w.room_id} data-appearance="blue-rails"
      data-orphan=${String(orphan)} transform="translate(${w.x*1000} ${w.y*1000}) rotate(${w.angle})"
      opacity=${preview ? .58 : 1} style="pointer-events:${input && !preview ? 'all' : 'none'};cursor:${input ? 'move' : 'default'}"
      @click=${(e: Event)=>e.stopPropagation()} @dblclick=${(e: Event)=>e.stopPropagation()}>
      <rect data-hp="roof-aperture" x=${-width/2} y=${-height/2} width=${width} height=${height}
        fill="#58a9d6" fill-opacity="0.18" stroke="none"
        @pointerdown=${events('move')} @pointermove=${(e: PointerEvent)=>this.move(e)}
        @pointerup=${(e: PointerEvent)=>this.up(e)} @pointercancel=${(e: PointerEvent)=>this.up(e,true)}></rect>
      <path data-hp="roof-rails" d=${rails} fill="none" stroke=${color}
        stroke-width=${sw} stroke-linecap="butt" pointer-events="none"></path>
      ${selected ? svg`<rect x=${-width/2-pad} y=${-height/2-pad} width=${width+2*pad} height=${height+2*pad}
        fill="none" stroke=${color} stroke-dasharray="3 3" stroke-width="1" vector-effect="non-scaling-stroke" pointer-events="none"></rect>
        <line x1="0" y1=${-height/2-pad} x2="0" y2=${-height/2-26/screenScale} stroke=${color} vector-effect="non-scaling-stroke" pointer-events="none"></line>
        <circle data-hp="roof-rotate" cx="0" cy=${-height/2-26/screenScale} r=${handle*1.35} fill="white" stroke=${color}
          vector-effect="non-scaling-stroke" style="cursor:grab" @pointerdown=${events('rotate')}
          @pointermove=${(e: PointerEvent)=>this.move(e)} @pointerup=${(e: PointerEvent)=>this.up(e)} @pointercancel=${(e: PointerEvent)=>this.up(e,true)}></circle>
        ${[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>svg`<rect data-hp="roof-resize" x=${x*(width/2+pad)-handle} y=${y*(height/2+pad)-handle}
          width=${handle*2} height=${handle*2} rx=${1/screenScale} fill="white" stroke=${color} vector-effect="non-scaling-stroke"
          style="cursor:nwse-resize" @pointerdown=${events('resize')} @pointermove=${(e: PointerEvent)=>this.move(e)}
          @pointerup=${(e: PointerEvent)=>this.up(e)} @pointercancel=${(e: PointerEvent)=>this.up(e,true)}></rect>`)}` : nothing}
    </g>`;
  }
  public render(view: {w: number}, stageWidth: number, hidden: boolean, ink: string): TemplateResult | typeof nothing {
    if (this.host._mode === 'view') return nothing;
    if (hidden && this.host._mode !== 'plan') return nothing;
    const scale = Math.max(.15, stageWidth/view.w), editing = this.host._mode==='plan';
    return svg`<g class="roof-windows" style="--hp-roof-ink:${ink}">
      ${repeat(this.items.filter(w => editing || this.valid(w)), w=>w.id, w=>this.symbol(this.drag?.id===w.id ? this.drag.next : w,
        editing && this.selected?.id===w.id, false, scale))}
      ${editing && this.host._tool==='skylight' && this.preview ? this.symbol(this.preview,false,true,scale) : nothing}</g>`;
  }
  public renderView(view: {x: number; y: number; w: number; h: number}, hidden: boolean, ink: string): TemplateResult | typeof nothing {
    if (this.host._mode !== 'view' || this.host._renderProjection === 'iso' || hidden) return nothing;
    const items = this.items.filter(w => this.valid(w));
    if (!items.length) return nothing;
    // A shared HTML camera keeps glazing aligned during live pan/zoom. Its
    // backdrop includes both SVG furniture and HTML devices, without cloning
    // their content or intercepting their actions. Editor hit targets stay SVG.
    const rail = gridVisualUnits(3, this.host._cellCm) / view.w * 100;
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
  private field(key: 'width'|'height'|'angle', label: string, w: RoofWindow): TemplateResult {
    const value=key==='angle' ? w.angle : w[key]*1000/this.scale;
    const apply=(event: Event) => {
      const input=event.target as HTMLInputElement, n=Number(input.value);
      if (!input.value.trim() || !Number.isFinite(n) || (key!=='angle' && (n<30 || n>300))) { this.message='Введите размер от 30 до 300 см'; this.version++; this.host.requestUpdate(); return; }
      const next={...w,[key]:key==='angle'?normAngle(n):n*this.scale/1000};
      const owner=this.owner(next);
      if (!owner?.id) { this.message='При таком размере окно выходит за границы комнаты'; this.version++; this.host.requestUpdate(); return; }
      next.room_id=owner.id; this.message=''; this.replace(next,'Изменить мансардное окно');
    };
    return html`<div class="hp-prop-field"><label for=${'roof-'+key}>${label}</label><div class="hp-prop-control">
      <input id=${'roof-'+key} aria-label=${label} type="number" min=${key==='angle'?0:30} max=${key==='angle'?359:300} step="1"
        .value=${String(Math.round(value*10)/10)} style="width:100%;min-width:0;background:transparent;border:0;outline:0;color:inherit"
        @change=${apply} @keydown=${(e:KeyboardEvent)=>{e.stopPropagation();if(e.key==='Enter'){(e.target as HTMLInputElement).blur();}if(e.key==='Escape'){(e.target as HTMLInputElement).value=String(value);(e.target as HTMLInputElement).blur();}}}>
      <span class="hp-prop-unit">${key==='angle'?'°':'см'}</span></div></div>`;
  }
  public panel(): TemplateResult | typeof nothing {
    if (!this.panelVisible) return nothing;
    const w=this.selected, room=this.host._spaceModel()?.rooms.find(r=>r.id===w?.room_id);
    return html`<aside class="hp-properties" data-hp="roof-properties" data-theme=${this.host.hass?.themes?.darkMode?'dark':'light'} aria-label="Свойства мансардного окна"
      @pointerdown=${(e:Event)=>e.stopPropagation()} @click=${(e:Event)=>e.stopPropagation()} @wheel=${(e:Event)=>e.stopPropagation()}>
      <header class="hp-prop-head"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px"><div class="hp-prop-title">Мансардное окно</div><button class="btn ghost barclose" aria-label="Закрыть свойства" data-hp-tooltip="Закрыть свойства" @click=${()=>{this.clear();this.host._activateMarkupTool('select');}}><ha-icon icon="mdi:close"></ha-icon></button></div><div class="hp-prop-meta">${w ? room?.name || 'Комната не найдена' : 'Размещение внутри комнаты'}</div></header>
      <div class="hp-prop-scroll">${w ? html`
        <section class="hp-prop-group"><div class="hp-prop-group-title">Геометрия</div><div class="hp-prop-fields">
          ${this.field('width','Ширина',w)}${this.field('height','Длина на плане',w)}${this.field('angle','Поворот',w)}</div>
          <p class="hp-prop-hint">Перетащите окно или используйте угловые ручки. Поворот с Shift — шаг 15°.</p>
          ${this.message ? html`<p class="hp-prop-error" role="alert">${this.message}</p>` : nothing}
          ${!this.valid(w) ? html`<p class="hp-prop-error">Окно потеряло комнату. Переместите его внутрь подходящей комнаты.</p>`:nothing}</section>
        <section class="hp-prop-group"><div class="hp-prop-group-title">Отображение</div>
          <p class="hp-prop-hint">Две линии обозначают края окна. Через полупрозрачное голубое стекло виден план. Ручки размера и поворота видны только при выборе.</p></section>
` : html`
        <section class="hp-prop-group"><p>Нажмите внутри комнаты, чтобы разместить окно.</p><p class="hp-prop-hint">Размер по умолчанию — 78 × 118 см. После размещения его можно изменить.</p></section>`}</div>
      <footer class="hp-prop-foot">${w ? html`<button class="hp-prop-action delete danger" style="width:100%" @click=${()=>this.remove()}><ha-icon icon="mdi:delete-outline"></ha-icon>Удалить окно</button>` : nothing}
        <div class="hp-prop-help"><div><kbd>Esc</kbd>Отменить</div><div><kbd>Ctrl Z</kbd>Вернуть</div></div></footer>
    </aside>`;
  }
}
