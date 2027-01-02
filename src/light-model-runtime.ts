/**
 * Catalog lamps that stand for devices, as shown in View and in the Devices
 * editor (#1778): their size, their light, the flat drawing and the parts of
 * the 3D view that need a page element. A lazy chunk behind `light-model-gate`.
 */
import { html, nothing, svg, type TemplateResult } from 'lit';
import { renderDeviceShadowFace } from './device-face';
import type { ResolvedDevicePresentation } from './device-presentation';
import type { DecorFurniture, DecorShape } from './editors/decor/types';
import { FURNITURE_VOLUME_RUNTIME } from './furniture-volume-runtime';
import { fixtureEmission, lampSize, modelToPlan, type CatalogLight, type FixtureEmission, type LampAlert, type LampSize,
  type LightCatalog, type LightItem } from './light-fixture';
import { lightModelsByMarker } from './light-model-gate';
import { lightModelStyles } from './light-model-styles';
import { NORM_W } from './space-geometry';
import type { DevItem, SpaceModel } from './types';
import type { PlanHost } from './plan-host';
import type { ContentSigner, ImagePreview } from './signing';

export const LIGHT_RUNTIME_FINGERPRINT = '__HOUSEPLAN_SOURCE_FINGERPRINT__';

/** The smallest side of a touch target, screen pixels. */
export const LAMP_TOUCH = 44;

export interface Fixture {
  item: DecorFurniture;
  light: CatalogLight;
  /** The GLB is decoded; until then the icon stands at the point of light. */
  shown: boolean;
  size: LampSize;
  emission: FixtureEmission;
}

/** What the lamps read from the card. */
export interface LightModelHost {
  isConnected: boolean;
  hass: unknown;
  _mode: string;
  _space: string;
  _selId: string | null;
  _suppressClick: boolean;
  _showAll: boolean;
  _renderProjection: string;
  _decorH: number;
  _decorList: DecorShape[];
  _renderDevices: DevItem[];
  _lampAssets(): { has(model: string): boolean; revision: number };
  _lampUnit: number;
  _lampSectionHeightCm: number;
  _furnitureCatalog: LightCatalog & {
    revision: string;
    models(): ReadonlyMap<string, { model?: { min: readonly number[]; max: readonly number[] } }>;
    preview(value: string | DecorFurniture): string | undefined;
  };
  renderRoot: ParentNode;
  _spaceModel(): SpaceModel | undefined;
  readonly planHost: PlanHost;
  readonly _signer: ContentSigner;
  _display(url: string | undefined): string;
  _screenToVb(x: number, y: number): number[];
  _devicePresentation(device: DevItem, showLqi: boolean): ResolvedDevicePresentation;
  _clickDevice(event: Event, device: DevItem, picked?: boolean): void;
  _keyDevice(event: KeyboardEvent, device: DevItem): void;
  _ctxDevice(event: MouseEvent, device: DevItem): void;
  _pointerDown(event: PointerEvent, device: DevItem): void;
  _pointerMove(event: PointerEvent, device: DevItem): DevItem | null | undefined;
  _pointerUp(event: PointerEvent, device: DevItem): void;
  _pointerCancel(event: PointerEvent, device: DevItem): void;
  _showDeviceTip(event: PointerEvent, device: DevItem): void;
  _clearPointerHover(): void;
  _showDeviceFocusTip(event: FocusEvent, device: DevItem): void;
  _hideDeviceFocusTip(id: string): void;
  requestUpdate(): void;
}

/** What the Devices editor adds to a drawn lamp. */
export interface LampInput {
  draft(item: DecorFurniture): DecorFurniture;
  down(event: PointerEvent): void;
  move(event: PointerEvent): void;
  up(event: PointerEvent): void;
  cancel(event: PointerEvent): void;
  menu(event: MouseEvent, device: DevItem): void;
  frame(device: DevItem, item: DecorFurniture): unknown;
  key(): unknown[];
}

export const reducedMotion = (): boolean => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function plan3dLampScene(input: {
  space: SpaceModel | undefined;
  decor: DecorShape[];
  catalog: LightModelHost['_furnitureCatalog'];
  loaded(model: string): boolean;
  decorHeight: number;
  unitsPerCm: number;
  sectionHeight: number;
}) {
  const { space, decor, catalog, decorHeight, sectionHeight } = input;
  const linked = lightModelsByMarker(space, decor);
  const fixtures = new Map<string, Fixture>();
  const carriers = new Set<string>();
  const sizeOf = (item: DecorFurniture) => lampSize(item, decor, catalog, NORM_W, decorHeight, sectionHeight);
  for (const [marker, item] of linked) {
    const entry = catalog.variant(item), size = entry?.light && sizeOf(item);
    const bounds = entry && catalog.models().get(entry.model)?.model;
    const place = size && bounds && modelToPlan({ ...item, height_cm: size.height, elevation_cm: size.elevation },
      { min: bounds.min, size: bounds.max.map((value, axis) => value - bounds.min[axis]) }, NORM_W, decorHeight, input.unitsPerCm);
    if (!entry?.light || !size || !place) continue;
    if (size.support) carriers.add(size.support);
    fixtures.set(marker, { item, light: entry.light, size, shown: input.loaded(entry.model), emission: fixtureEmission(entry.light, place) });
  }
  return { linked, fixtures, carriers,
    carries: (id: string) => carriers.has(id),
    placed: (item: DecorFurniture) => {
      const size = (item.elevation_auto || item.light) && sizeOf(item);
      return size ? { ...item, height_cm: size.height, elevation_cm: size.elevation } : item;
    },
  };
}

export function plan3dFixtureLight(fixture: Fixture) {
  const { surfaces, source, beam } = fixture.emission;
  return { surfaces, height: source[1], beam, owner: fixture.item.light!.marker };
}

export class LightModelView {
  private cache: { key: unknown[]; linked: Map<string, DecorFurniture>; fixtures: Map<string, Fixture>; carriers: Set<string> } | null = null;

  constructor(private readonly host: LightModelHost) { adoptStyles(host.renderRoot); }

  /** One pass over the plan per change of the plan, the catalog or the decoded models. */
  private get scene() {
    const { host } = this, assets = host._lampAssets(), space = host._spaceModel(), decor = host._decorList;
    const key = [space, decor, host._furnitureCatalog.revision, assets.revision, host._space, host._lampSectionHeightCm, FURNITURE_VOLUME_RUNTIME.state()];
    if (this.cache && key.every((value, i) => value === this.cache!.key[i])) return this.cache;
    if (lightModelsByMarker(space, decor).size) void FURNITURE_VOLUME_RUNTIME.ensure(host);
    const result = plan3dLampScene({ space, decor, catalog: host._furnitureCatalog, loaded: assets.has,
      decorHeight: host._decorH, unitsPerCm: host._lampUnit, sectionHeight: host._lampSectionHeightCm });
    return this.cache = { key, ...result };
  }
  /** Lamps with catalog light. A linked model without it is drawn, but its icon keeps the light and the input. */
  get fixtures(): ReadonlyMap<string, Fixture> { return this.scene.fixtures; }
  get linked(): ReadonlyMap<string, DecorFurniture> { return this.scene.linked; }
  /** The coarse shadow of a table may rise above its top and black out the lamp on it. */
  carries(id: string): boolean { return this.scene.carriers.has(id); }

  item(shape: DecorFurniture): LightItem | undefined { return this.host._furnitureCatalog.variant(shape); }
  size(item: DecorFurniture, sectionHeightCm = this.host._lampSectionHeightCm): LampSize | undefined {
    return lampSize(item, this.host._decorList, this.host._furnitureCatalog, NORM_W, this.host._decorH, sectionHeightCm);
  }
  /** The item with the height it stands at now. Ordinary furniture is returned as it is. */
  placed(item: DecorFurniture): DecorFurniture {
    const size = (item.elevation_auto || item.light) && this.size(item);
    return size ? { ...item, height_cm: size.height, elevation_cm: size.elevation } : item;
  }
  private place(item: DecorFurniture, size: LampSize) {
    const { host } = this, bounds = host._furnitureCatalog.models().get(this.item(item)?.model ?? '')?.model;
    return bounds && modelToPlan({ ...item, height_cm: size.height, elevation_cm: size.elevation },
      { min: bounds.min, size: bounds.max.map((value, axis) => value - bounds.min[axis]) }, NORM_W, host._decorH, host._lampUnit);
  }
  /** Where an item shines from in the plan, whether it is linked or not yet. */
  sourceOf(item: DecorFurniture): readonly [number, number] {
    const light = this.item(item)?.light, size = this.size(item), place = light && size && this.place(item, size);
    if (place) { const point = place.point(light.source); return [point[0], point[2]]; }
    const { cx, cy } = this.box(item);
    return [cx, cy];
  }
  image(value: string | DecorFurniture): string { return this.host._display(this.host._furnitureCatalog.preview(value)); }
  preview(value: string | DecorFurniture): ImagePreview {
    return this.host._signer.previewImage(this.host.planHost, this.host._furnitureCatalog.preview(value));
  }
  alert(device: DevItem): LampAlert | undefined {
    const { classes } = this.host._devicePresentation(device, false);
    return classes.includes('alarm') ? 'alarm' : classes.includes('unavail') ? 'unavailable' : undefined;
  }

  /** Screen pixels per plan unit. */
  get perUnit(): number {
    const a = this.host._screenToVb(0, 0), b = this.host._screenToVb(100, 0);
    return 100 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 100);
  }
  box(item: DecorFurniture) {
    const H = this.host._decorH, w = item.w * NORM_W, h = item.h * H, angle = Number(item.angle) || 0;
    return { cx: item.x * NORM_W + w / 2, cy: item.y * H + h / 2, w, h, angle, ...extent(w, h, angle) };
  }

  // ---------------------------------------------------------------- flat plan

  /** Centre of the small device icon. It touches the top right corner as seen on screen and covers nothing. */
  corner(item: DecorFurniture, rotation: number, radius: number): { x: number; y: number } {
    const { cx, cy, w, h, angle } = this.box(item), seen = extent(w, h, angle + rotation), back = -rotation * Math.PI / 180;
    const dx = seen.ex + radius * .4, dy = -(seen.ey + radius * .4);
    return { x: cx + dx * Math.cos(back) - dy * Math.sin(back), y: cy + dx * Math.sin(back) + dy * Math.cos(back) };
  }

  private lamps(input?: LampInput) {
    return [...this.scene.linked].flatMap(([id, item]) => {
      const device = this.host._renderDevices.find(row => row.id === id && row.space === this.host._space);
      return device && (!device.hidden || this.host._mode === 'devices' && this.host._showAll) ? [{ device, item: input?.draft(item) ?? item }] : [];
    });
  }
  /** Flat View and the Devices editor draw lamps here instead of the background layer. */
  get drawn(): boolean {
    return this.host._mode === 'devices' || this.host._mode === 'view' && this.host._renderProjection !== 'iso';
  }
  /** What the layer paints, for the scene cache of the card. */
  key(input?: LampInput): unknown[] {
    return this.drawn ? [...input?.key() ?? [], this.perUnit, this.host._selId, ...this.lamps(input).flatMap(({ device, item }) =>
      [device.id, device.name, device.hidden, item, this.image(item), this.alert(device)])] : [];
  }
  layer(input?: LampInput): TemplateResult | typeof nothing {
    if (!this.drawn) return nothing;
    const lamps = this.lamps(input);
    if (!lamps.length) return nothing;
    const chosen = input && lamps.find(lamp => lamp.device.id === this.host._selId);
    return svg`<g class="lamp-layer" data-hp-lamp-layer>
      ${lamps.map(({ device, item }) => this.lamp(device, item, input))}
      ${chosen ? input.frame(chosen.device, chosen.item) : nothing}
    </g>` as unknown as TemplateResult;
  }

  private lamp(device: DevItem, item: DecorFurniture, input?: LampInput) {
    const { host } = this, { cx, cy, w, h, angle } = this.box(item), per = this.perUnit, alert = this.alert(device), href = this.image(item);
    const hit = { w: Math.max(w, LAMP_TOUCH / per), h: Math.max(h, LAMP_TOUCH / per) };
    const place = `translate(${cx} ${cy}) rotate(${angle}) scale(${item.flip_h ? -1 : 1} ${item.flip_v ? -1 : 1})`;
    const filter = 'lamp-tint-' + item.id;
    const picture = (cls: string, tint?: string) => svg`<image class=${cls} href=${href} x=${-w / 2} y=${-h / 2} width=${w} height=${h}
      preserveAspectRatio="none" transform=${place} filter=${tint ? `url(#${tint})` : nothing} pointer-events="none"></image>`;
    const owner = (event: MouseEvent) => this.nearest(event) ?? device;
    // The small icon next to the model is the keyboard and screen-reader control of the same device.
    return svg`<g data-hp="lamp-model" class=${device.hidden ? 'ghost' : nothing} data-id=${device.id} data-alert=${alert ?? nothing}>
      ${href ? picture('lamp-top') : nothing}
      ${href && alert ? svg`<filter id=${filter} color-interpolation-filters="sRGB"><feFlood flood-color=${alert === 'alarm' ? '#ff2d1f' : '#7d8894'}></feFlood>
        <feComposite in2="SourceAlpha" operator="in"></feComposite></filter>${picture(`lamp-shimmer ${alert}`, filter)}` : nothing}
      ${input ? svg`<rect x=${-hit.w / 2} y=${-hit.h / 2} width=${hit.w} height=${hit.h} transform=${`translate(${cx} ${cy}) rotate(${angle})`} fill="transparent"
          data-hp="lamp-hit" data-id=${device.id} style=${`cursor:${host._selId === device.id ? 'move' : 'pointer'}`}
          @pointerdown=${input.down} @pointermove=${input.move} @pointerup=${input.up} @pointercancel=${input.cancel} @lostpointercapture=${input.cancel}
          @click=${(event: MouseEvent) => { if (!host._suppressClick) host._clickDevice(event, owner(event), true); event.stopPropagation(); }}
          @contextmenu=${(event: MouseEvent) => input.menu(event, owner(event))}><title>${device.name}</title></rect>
        ${alert ? this.badge(item, alert, per) : nothing}`
      : svg`<rect x=${-hit.w / 2} y=${-hit.h / 2} width=${hit.w} height=${hit.h} transform=${`translate(${cx} ${cy}) rotate(${angle})`} fill="transparent"
          data-hp="lamp-hit" data-id=${device.id} style="cursor:pointer" aria-hidden="true"
          @click=${(event: MouseEvent) => host._clickDevice(event, owner(event), true)}
          @contextmenu=${(event: MouseEvent) => host._ctxDevice(event, owner(event))}
          @pointerdown=${(event: PointerEvent) => host._pointerDown(event, owner(event))}
          @pointermove=${(event: PointerEvent) => { const seen = host._pointerMove(event, owner(event)); if (seen) host._showDeviceTip(event, seen); }}
          @pointerup=${(event: PointerEvent) => host._pointerUp(event, owner(event))}
          @pointercancel=${(event: PointerEvent) => host._pointerCancel(event, device)}
          @lostpointercapture=${(event: PointerEvent) => host._pointerCancel(event, device)}
          @pointerover=${(event: PointerEvent) => host._showDeviceTip(event, owner(event))}
          @pointerleave=${() => host._clearPointerHover()}></rect>`}
    </g>`;
  }
  /** Devices editor only: in View the small device icon itself takes the look of the state. */
  private badge(item: DecorFurniture, alert: LampAlert, per: number) {
    const { cx, cy, ex, ey } = this.box(item), r = 10 / per;
    return svg`<g transform=${`translate(${cx + ex + r * .6} ${cy - ey - r * .6}) scale(${1 / per})`} pointer-events="none">
      <circle r="10" fill=${alert === 'alarm' ? '#e02d20' : '#5f6b77'} stroke="#fff" stroke-width="1.5"></circle>
      ${alert === 'alarm' ? svg`<path d="M0-5v6M0 4v.6" stroke="#fff" stroke-width="2.4" stroke-linecap="round"></path>`
        : svg`<path d="M-4-4 4 4M4-4-4 4" stroke="#fff" stroke-width="2.2" stroke-linecap="round"></path>`}</g>`;
  }

  /** Of the overlapping 44 px targets the nearest lamp wins, so neighbouring spots stay separate. */
  nearest(event: MouseEvent): DevItem | undefined {
    const matrix = ((event.currentTarget as Element | null)?.closest?.('[data-hp-lamp-layer]') as SVGGraphicsElement | null)?.getScreenCTM?.();
    if (!matrix) return;
    const at = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()), per = this.perUnit;
    let best: { device: DevItem; distance: number } | undefined;
    for (const { device, item } of this.lamps()) {
      const { cx, cy, w, h, angle } = this.box(item), turn = -angle * Math.PI / 180, dx = at.x - cx, dy = at.y - cy;
      const x = Math.abs(dx * Math.cos(turn) - dy * Math.sin(turn)), y = Math.abs(dx * Math.sin(turn) + dy * Math.cos(turn));
      if (x > Math.max(w / 2, LAMP_TOUCH / 2 / per) || y > Math.max(h / 2, LAMP_TOUCH / 2 / per)) continue;
      const distance = Math.hypot(Math.max(0, x - w / 2), Math.max(0, y - h / 2)) + Math.hypot(dx, dy) * 1e-3;
      if (!best || distance < best.distance) best = { device, distance };
    }
    return best?.device;
  }

  // ---------------------------------------------------------------- 3D view

  /**
   * The body is painted by WebGL, so the page keeps one element at the point of
   * light: the keyboard control with its visible focus and the value badge. A
   * pointer passes through it to the painted body.
   */
  target(device: DevItem, fixture: Fixture, label: string, theme: string): TemplateResult {
    const { host } = this, [x, height, z] = fixture.emission.source, presentation = host._devicePresentation(device, false);
    return html`<div class="dev lamp-target ${theme}" data-hp="device" data-id=${device.id} data-hp-world="${x},${z},${height}"
      role="button" tabindex="0" aria-label=${label}
      @click=${(event: MouseEvent) => host._clickDevice(event, device, true)}
      @keydown=${(event: KeyboardEvent) => host._keyDevice(event, device)}
      @focus=${(event: FocusEvent) => host._showDeviceFocusTip(event, device)}
      @focusout=${() => host._hideDeviceFocusTip(device.id)}>${presentation.valueBadge ? renderDeviceShadowFace(presentation) : nothing}</div>`;
  }
  /** The small icon of a state. The 3D host keeps it at the corner of the silhouette. */
  state(device: DevItem, fixture: Fixture, alert: LampAlert, theme: string): TemplateResult {
    const bounds = this.bounds(fixture), { cx, cy } = this.box(fixture.item);
    return html`<div class="lamp-alert ${alert} ${theme}" data-lamp-alert=${device.id} data-hp-world="${cx},${cy},${bounds[3]}"
      data-hp-lamp-box="${bounds.join()}" aria-hidden="true">
      <ha-icon icon=${alert === 'alarm' ? 'mdi:exclamation-thick' : 'mdi:close-thick'}></ha-icon></div>`;
  }
  /** Plan bounds of a drawn body: x, height and depth, low and high. */
  bounds({ item, size }: Fixture): number[] {
    const { cx, cy, ex, ey } = this.box(item), unit = this.host._lampUnit, low = size.elevation * unit;
    return [cx - ex, cx + ex, low, low + size.height * unit, cy - ey, cy + ey];
  }
  /** Lighting follows the choice, not the download: the icon that waits for a GLB keeps the same source. */
  light(fixture: Fixture) {
    return plan3dFixtureLight(fixture);
  }
}

function extent(w: number, h: number, angle: number) {
  const turn = angle * Math.PI / 180, cos = Math.abs(Math.cos(turn)), sin = Math.abs(Math.sin(turn));
  return { ex: (w * cos + h * sin) / 2, ey: (w * sin + h * cos) / 2 };
}

const sheets = new WeakMap<Document, CSSStyleSheet>();
/** The styles travel with the chunk, so a plan without lamps does not carry them. */
function adoptStyles(node: ParentNode): void {
  const root = node as ShadowRoot, doc = root.ownerDocument, Sheet = doc?.defaultView?.CSSStyleSheet;
  if (!doc) return;
  if (Sheet && root.adoptedStyleSheets) {
    let sheet = sheets.get(doc);
    if (!sheet) { sheets.set(doc, sheet = new Sheet()); sheet.replaceSync(lightModelStyles.cssText); }
    if (!root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
  } else {
    const style = doc.createElement('style');
    style.textContent = lightModelStyles.cssText;
    root.append(style);
  }
}
