import { renderLengthFromCm } from './physical-coordinates';
import { renderStairSymbol, renderStairLayer } from './stairs-symbol';
import { nothing, svg, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { controlMotion } from './ui-motion';
import {
  cachedStairMarkup, cachedStairRenderGeometry, stairList, stairStyleVars, stairVisualStyle, stairFinishes, type Stair,
} from './stairs';
import { stairTargetState } from './stairs-editor-model';
import type { SpaceModel } from './types';
import { physicalStairVolume, stairVolume, type StairVolume } from './stairs-volume';
import { isoWallSectionHeightCm, type IsoCamera } from './iso-projection';

export interface StairViewHostPort {
  _mode: 'view' | 'plan' | 'devices' | 'decor';
  _curSpaceCfg: unknown;
  _model: SpaceModel[];
  _space: string;
  _hasFixedFloor: boolean;
  _suppressClick: boolean;
  _decorStyle: { color: string; opacity: number };
  _tabClick(spaceId: string): void;
  _t(key: 'markup.stairs' | 'stairs.tooltip_navigate', vars?: Record<string, string | number>): string;
  /** The card's pointer tooltip: shown only for a hover-capable pointer. */
  _showTip(event: PointerEvent, title: string, meta: string): void;
  _clearPointerHover(): void;
  requestUpdate(): unknown;
}

type ViewPress = { pid: number; startedAt: number };
interface ArrivalClock {
  setTimeout(callback: () => void, delay: number): ReturnType<typeof setTimeout>;
  clearTimeout(timer: ReturnType<typeof setTimeout>): void;
}
const arrivalClock: ArrivalClock = {
  setTimeout: (callback, delay) => setTimeout(callback, delay),
  clearTimeout: timer => clearTimeout(timer),
};

export function physicalStairItems(config: Parameters<typeof isoWallSectionHeightCm>[0] & { stairs?: unknown } | null,
  style: { color: string; opacity: number }) {
  const section = renderLengthFromCm(isoWallSectionHeightCm(config ?? undefined));
  return stairList(config?.stairs).flatMap(stair => {
    const volume = physicalStairVolume(stair, section);
    const paint = stairVisualStyle(stair, style);
    return volume ? [{ id: stair.id, volume, color: paint.color, finishes: stairFinishes(stair) }] : [];
  });
}

/** Eager, read-only stair surface. All editing stays in the lazy editor graph. */
export class StairViewRuntime {
  private press: ViewPress | null = null;
  private suppressClick = false;
  private arrival: { from: string; space: string; token: number; rendered: boolean;
    timer: ReturnType<typeof setTimeout> | null } | null = null;
  private arrivalToken = 0;

  public constructor(private readonly owner: StairViewHostPort, private readonly clock: ArrivalClock = arrivalClock) {}

  public clearArrival(): void {
    const arrival = this.arrival;
    if (!arrival) return;
    this.arrival = null;
    if (arrival.timer !== null) this.clock.clearTimeout(arrival.timer);
    this.owner.requestUpdate();
  }

  public disconnect(): void { this.clearGesture(); this.clearArrival(); }

  /** Start the lifetime after Lit has committed the incoming stair layer. */
  public updated(): void {
    const arrival = this.arrival;
    if (!arrival) return;
    if (this.owner._mode !== 'view' || this.owner._space !== arrival.space) { this.clearArrival(); return; }
    if (arrival.rendered && arrival.timer === null) arrival.timer = this.clock.setTimeout(() => {
      if (this.arrival === arrival) this.clearArrival();
    }, controlMotion.arrival.duration);
  }

  private arrive(from: string, space: string): void {
    this.clearArrival();
    if (!this.stairs.some(stair => stair.target_space_id === from)) return;
    this.arrival = { from, space, token: ++this.arrivalToken, rendered: false, timer: null };
    this.owner.requestUpdate();
  }

  private get stairs(): Stair[] {
    return stairList((this.owner._curSpaceCfg as { stairs?: unknown } | null)?.stairs);
  }

  public hasSpiral(): boolean { return this.stairs.some(stair => stair.kind === 'spiral'); }

  public pointerDown(event: PointerEvent): void {
    this.suppressClick = false;
    if (event.pointerType === 'touch') {
      this.press = { pid: event.pointerId, startedAt: performance.now() };
    }
  }

  public pointerUp(event: PointerEvent): void {
    const press = this.press;
    if (!press || press.pid !== event.pointerId) return;
    this.press = null;
    if (performance.now() - press.startedAt >= 600) this.suppressClick = true;
  }

  public pointerCancel(event: PointerEvent): void {
    if (this.press?.pid !== event.pointerId) return;
    this.press = null;
    this.suppressClick = true;
  }

  public clearGesture(): void {
    this.press = null;
    this.suppressClick = false;
  }

  public navigate(id: string, renderedSpace = this.owner._space): boolean {
    if (this.owner._suppressClick || this.suppressClick || this.owner._mode !== 'view'
        || this.owner._space !== renderedSpace) return false;
    // Validate the live target for keyboard, SVG and 3D picks alike.
    const current = this.stairs.find(item => item.id === id);
    if (!current || stairTargetState(current, renderedSpace,
      new Set(this.owner._model.map(item => item.id)), this.owner._hasFixedFloor) !== 'active') return false;
    const target = current.target_space_id!;
    this.owner._tabClick(target);
    if (this.owner._mode === 'view' && this.owner._space === target && target !== renderedSpace) this.arrive(renderedSpace, target);
    return true;
  }

  public volumeItems(camera:IsoCamera):Map<string,StairVolume> {
    const height = renderLengthFromCm(isoWallSectionHeightCm(this.owner._curSpaceCfg as Parameters<typeof isoWallSectionHeightCm>[0]));
    return new Map(this.stairs.flatMap(stair=>{const volume=stairVolume(stair,camera,height);return volume?[[stair.id,volume] as const]:[];}));
  }

  public physicalItems() {
    return physicalStairItems(this.owner._curSpaceCfg as Parameters<typeof physicalStairItems>[0], this.owner._decorStyle);
  }

  public renderLayer(volumes?: ReadonlyMap<string, StairVolume>, part: 'flat' | 'volume' = 'flat'): TemplateResult {
    // #694: the card's `_model` getter fingerprints the whole config on every
    // read; read it once per layer, not once more per navigable stair.
    const model = this.owner._model;
    const spaceIds = new Set(model.map((item) => item.id));
    const interactive = this.owner._mode === 'view';
    const renderedSpace = this.owner._space;
    const arrival = interactive && this.arrival?.space === renderedSpace ? this.arrival : null;
    const items = this.stairs.filter(stair=>part==='volume'?volumes?.has(stair.id):!volumes?.has(stair.id)).map((stair) => {
      const geometry = cachedStairRenderGeometry(stair);
      const markup = cachedStairMarkup(geometry);
      const targetState = stairTargetState(
        stair, this.owner._space, spaceIds, this.owner._hasFixedFloor,
      );
      const active = interactive && targetState === 'active';
      // #676 К8: the tooltip has exactly the link's condition — `active` — so a
      // missing, self, deleted or fixed-floor target never announces a floor.
      const targetTitle = active
        ? model.find((item) => item.id === stair.target_space_id)?.title ?? ''
        : '';
      const tip = (event: PointerEvent): void => {
        if (!active) return;
        this.owner._showTip(event, this.owner._t('stairs.tooltip_navigate', { title: targetTitle }), '');
      };
      const navigate = (event: Event): void => {
        // The SVG proxy also covers pieces hidden by the floor or walls.
        // Real pointer clicks in 3D belong only to the depth-tested capture
        // handler. Keep this focus target for keyboard and assistive clicks.
        if (volume && event.type === 'click' && (event as MouseEvent).detail) return;
        event.stopPropagation();
        if (event.type === 'keydown') this.suppressClick = false;
        if (active && stair.target_space_id) this.navigate(stair.id, renderedSpace);
      };
      const highlight = arrival && stair.target_space_id === arrival.from;
      const volume = volumes?.get(stair.id);
      if (highlight) arrival.rendered = true;
      return renderStairSymbol({
        stair, geometry, markup,
        volume: volume ? {height:volume.height,steps:volume.steps,hit:volume.hit} : undefined,
        classes: 'hp-stair-view ' + (active ? 'navigable' : '') + ' ' + (interactive ? 'input-enabled' : ''),
        targetState, style: stairStyleVars(stair, this.owner._decorStyle),
        role: active ? 'link' : 'img', focusable: active, label: this.owner._t('markup.stairs'),
        down: event => this.pointerDown(event), click: navigate, enter: tip, move: tip,
        leave: () => { if (active) this.owner._clearPointerHover(); },
        key: event => {
          if (active && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); navigate(event); }
        },
        extra: highlight ? keyed(arrival.token, volume
          ? svg`<path class="hpf-arrival-highlight hpf-motion" data-hp="stair-arrival" d=${volume.hit} aria-hidden="true"></path>`
          : svg`<polygon class="hpf-arrival-highlight hpf-motion"
          data-hp="stair-arrival" points=${markup.outline} aria-hidden="true"></polygon>`) : nothing,
      });
    });
    return renderStairLayer(items);
  }
}
