/**
 * #1778 UI Lab prototype (#1803, #1804). A device can look like an icon, an LED
 * strip or a catalogue lamp. This module owns the lamp: the dialog block, the
 * catalogue picker, linking from the background editor and the Devices-editor layer.
 *
 * It is written to be looked at and judged. The copy is Russian and English only,
 * and the backend does not know these fields.
 */
import { html, nothing, svg, type TemplateResult } from 'lit';
import { dialogPresence } from './dialog-presence';
import { segmented, callout } from './editors/form-kit';
import type { DecorFurniture, DecorShape } from './editors/decor/types';
import { patchPropertiesTarget } from './editors/properties/patch';
import { snapFurnitureToWall, WALL_SNAP_REACH_CM } from './furniture-placement';
import { furnitureWallSurfacesFor } from './furniture-wall-surface';
import { RENDER_UNITS_PER_CM, planLengthFromCm } from './physical-coordinates';
import { NORM_W, clampCanvasN } from './space-geometry';
import { markerHeightLimitCm } from './marker-height';
import { supersedeDeferredWrite } from './config-adoption';
import { ledT } from './i18n/led';
import { langOf } from './i18n';
import { fixturesByMarker, lightLab, linkedSize, stillMotion, type CatalogLight, type LampAlert } from './light-fixture';
import type { DevItem, LedStripModel, ServerConfig, SpaceModel } from './types';

type View = 'icon' | 'strip' | 'model';
type Space = { id: string; decor?: DecorShape[]; led_strips?: LedStripModel[] };
type LampItem = { id: string; name: { ru: string; en: string }; width: number; depth: number; height: number; elevation: number;
  model: string; light?: CatalogLight; finishes?: { key: string }[] };
/** Undo restores both forms and the marker in one step. */
export interface LightFormHistory { kind: 'light-form'; spaceId: string; rows: Record<string, unknown> }

const clone = <T>(value: T): T => structuredClone(value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const TOUCH = 44, DRAG_PX = 4;

/** The device icon beside a lamp in flat View, relative to an ordinary device icon. */
export const LAMP_TAG_SCALE = .55;

export class LightModelEditor {
  private picker: { devId?: string; itemId?: string } | null = null;
  private linking: string | null = null;
  private drag: { id: string; dev: string; pid: number; mode: 'move' | 'turn'; from: number[]; orig: DecorFurniture; next: DecorFurniture; moved: boolean } | null = null;
  private busy = false;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a prototype reads the card structurally
  constructor(private readonly host: any) {}

  private get ru() { return langOf(this.host.hass, this.host._config?.language) === 'ru'; }
  private s(ru: string, en: string) { return this.ru ? ru : en; }
  private get rt() { return this.host._editorRuntime; }
  private get spaces(): Space[] { return this.host._serverCfg?.spaces ?? []; }
  private space(id = this.host._space): Space | undefined { return this.spaces.find(space => space.id === id); }
  private device(id: string | null | undefined): DevItem | undefined { return this.host._devices.find((d: DevItem) => d.id === id); }
  private lampOf(shape: DecorFurniture): LampItem | undefined { return this.host._furnitureCatalog.variant(shape); }
  private nameOf(shape: DecorFurniture) { const name = this.lampOf(shape)?.name; return (this.ru ? name?.ru : name?.en) ?? shape.symbol; }
  private img(symbol: string | DecorFurniture) { return this.host._display(this.host._furnitureCatalog.preview(symbol)); }
  private get per(): number {
    const a = this.host._screenToVb(0, 0), b = this.host._screenToVb(100, 0);
    return 100 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 100);
  }
  get dragging() { return !!this.drag; }

  /** The lamp of a device in any space, shown or hidden. */
  owned(devId: string): { space: Space; item: DecorFurniture } | null {
    for (const space of this.spaces) for (const item of space.decor ?? [])
      if (item.kind === 'furniture' && item.light?.marker === devId) return { space, item };
    return null;
  }
  private strip(devId: string) {
    for (const space of this.spaces) for (const strip of space.led_strips ?? []) if (strip.marker === devId) return { space, strip };
    return null;
  }
  shown(devId: string): DecorFurniture | undefined {
    const found = this.owned(devId);
    return found?.item.light?.active && !(this.strip(devId)?.strip.active !== false && this.strip(devId)) ? found.item : undefined;
  }
  viewOf(devId: string): View {
    const strip = this.strip(devId)?.strip;
    return strip && strip.active !== false ? 'strip' : this.shown(devId) ? 'model' : 'icon';
  }
  isLight(device: DevItem | undefined): boolean {
    if (!device || device.marker?.is_light === false) return false;
    return device.marker?.is_light === true || device.entities.some(id => id.startsWith('light.'));
  }
  size(item: DecorFurniture) {
    return linkedSize(item, this.host._decorList, this.host._furnitureCatalog, NORM_W, this.host._decorH);
  }
  alertOf(device: DevItem): LampAlert | undefined {
    if (lightLab().alarms.includes(device.id)) return 'alarm';
    const classes: string[] = this.host._devicePresentation(device, false).classes;
    return classes.includes('alarm') ? 'alarm' : classes.includes('unavail') ? 'unavailable' : undefined;
  }

  // ---------------------------------------------------------------- one command, one undo step

  private rows(config: ServerConfig, spaceId: string): Record<string, unknown> {
    const space = (config.spaces as Space[]).find(item => item.id === spaceId), out: Record<string, unknown> = {};
    for (const item of space?.decor ?? []) if (item.kind === 'furniture') out['decor:' + item.id] = item;
    for (const strip of space?.led_strips ?? []) out['strip:' + strip.id] = strip;
    for (const marker of config.markers ?? []) out['marker:' + marker.id] = marker;
    return out;
  }
  private put(config: ServerConfig, spaceId: string, rows: Record<string, unknown>) {
    const space = (config.spaces as Space[]).find(item => item.id === spaceId)!;
    const lists: Record<string, [Record<string, unknown>, string]> = {
      decor: [space as never, 'decor'], strip: [space as never, 'led_strips'], marker: [config as never, 'markers'] };
    for (const [key, value] of Object.entries(rows)) {
      const at = key.indexOf(':'), id = key.slice(at + 1), [owner, field] = lists[key.slice(0, at)];
      const list = [...(owner[field] as { id: string }[] | undefined ?? [])], index = list.findIndex(item => item.id === id);
      if (value == null) { if (index >= 0) list.splice(index, 1); }
      else if (index >= 0) list[index] = clone(value) as never;
      else list.push(clone(value) as never);
      owner[field] = list;
    }
  }
  private async write(name: string, spaceId: string, change: (space: Space, config: ServerConfig) => void, record = true): Promise<boolean> {
    const host = this.host, config: ServerConfig = host._serverCfg;
    if (!config || this.busy) return false;
    let candidate = clone(config);
    change((candidate.spaces as Space[]).find(item => item.id === spaceId)!, candidate);
    candidate = this.rt._prepareConfigCandidate(candidate);
    const old = this.rows(config, spaceId), now = this.rows(candidate, spaceId);
    const keys = [...new Set([...Object.keys(old), ...Object.keys(now)])].filter(key => !same(old[key], now[key]));
    if (!keys.length) return true;
    const attempt = host._adoption.beginOptimistic(config, candidate);
    host._adoption.stageLocalConfig(candidate);
    const restore = supersedeDeferredWrite(host._saveConfigDebounced);
    const rebuild = () => { host._regSignature = ''; host._cfgEpoch++; host._maybeRebuildDevices(); host.requestUpdate(); };
    rebuild();
    this.busy = true;
    try {
      await this.rt._saveConfigNow(attempt);
      const pick = (from: Record<string, unknown>) => Object.fromEntries(keys.map(key => [key, clone(from[key] ?? null)]));
      if (record) host._devicePositionHistory.push({ name,
        before: { kind: 'light-form', spaceId, rows: pick(old) } satisfies LightFormHistory,
        after: { kind: 'light-form', spaceId, rows: pick(now) } satisfies LightFormHistory });
      return true;
    } catch (error) {
      restore(host._rollbackOptimistic(attempt));
      host._showToast(this.s('Не удалось сохранить: ', 'Could not save: ') + host._errText(error));
      return false;
    } finally { this.busy = false; rebuild(); }
  }
  async history(direction: 'undo' | 'redo', command: { name: string; before: LightFormHistory; after: LightFormHistory }): Promise<void> {
    const [target, from] = direction === 'undo' ? [command.before, command.after] : [command.after, command.before];
    const live = this.rows(this.host._serverCfg, target.spaceId);
    if (Object.entries(from.rows).some(([key, value]) => !same(live[key] ?? null, value))) {
      this.host._devicePositionHistory.clear();
      this.host._showToast(this.host._t('history.device_stale'), 'history.device_stale');
      return;
    }
    if (await this.write('', target.spaceId, (_space, config) => this.put(config, target.spaceId, target.rows), false))
      this.host._showToast(this.host._t(direction === 'undo' ? 'history.undone' : 'history.redone', { name: command.name }));
  }

  // ---------------------------------------------------------------- the forms of a device

  /** Any of the three views, from any of the three. Hidden forms keep everything. */
  async show(devId: string, view: View): Promise<void> {
    const strip = this.strip(devId), model = this.owned(devId), device = this.device(devId);
    if (view === this.viewOf(devId)) return;
    if (view === 'strip' && !strip) {
      // The lamp is hidden by the save of the strip, so a cancelled drawing changes nothing.
      await this.host._ledSectionConvert(devId);
      return;
    }
    if (view === 'model' && !model) { this.picker = { devId }; this.host.requestUpdate(); return; }
    if (view === 'icon' && !this.iconFits(device)) return;
    await this.setForms(devId, view);
    this.select(devId);
  }
  private iconFits(device: DevItem | undefined): boolean {
    const height = device?.marker?.height_cm, space = this.space(device?.space);
    if (height == null || height <= markerHeightLimitCm(false, space as never)) return true;
    this.host._showToast(ledT(langOf(this.host.hass, this.host._config?.language), 'led.icon_height_conflict'), 'led.icon_height_conflict');
    return false;
  }
  private setForms(devId: string, view: View): Promise<boolean> {
    const home = this.owned(devId)?.space ?? this.strip(devId)?.space;
    if (!home) return Promise.resolve(true);
    return this.write(this.s('Представление на плане', 'View on the plan'), home.id, space => this.activate(space, devId, view));
  }
  private activate(space: Space, devId: string, view: View) {
    for (const strip of space.led_strips ?? []) if (strip.marker === devId) strip.active = view === 'strip';
    for (const item of space.decor ?? []) if (item.kind === 'furniture' && item.light?.marker === devId) item.light = { marker: devId, active: view === 'model' };
  }
  private select(devId: string) {
    const device = this.device(devId);
    if (device && this.host._mode === 'devices') this.rt?.properties?.selectDevice(device);
  }

  /** 3.1: the lamp appears at the icon, at its own height or on what is underneath. */
  private async choose(symbol: string): Promise<void> {
    const picker = this.picker;
    this.picker = null;
    this.host.requestUpdate();
    if (!picker) return;
    const lamp: LampItem = this.host._furnitureCatalog.item(symbol);
    const w = planLengthFromCm(lamp.width), h = planLengthFromCm(lamp.depth);
    if (picker.itemId) {
      const spaceId = this.owned(picker.devId!)!.space.id;
      await this.write(this.s('Смена модели', 'Change model'), spaceId, space => {
        space.decor = space.decor!.map(item => {
          if (item.id !== picker.itemId || item.kind !== 'furniture') return item;
          const kept = new Set((lamp.finishes ?? []).map(finish => finish.key));
          const keep = <T,>(map?: Record<string, T>) => map && Object.fromEntries(Object.entries(map).filter(([key]) => kept.has(key)));
          // A wall lamp keeps its back on the wall: only the side facing the room moves with the depth.
          const back = lamp.light?.mount.at === 'wall' && this.lampOf(item)?.light?.mount.at === 'wall' ? (item.h - h) / 2 : 0;
          const turn = (item.angle ?? 0) * Math.PI / 180;
          return { ...item, symbol, w, h, x: item.x + (item.w - w) / 2 + back * Math.sin(turn), y: item.y + (item.h - h) / 2 - back * Math.cos(turn), height_cm: lamp.height,
            ...(item.material_colors ? { material_colors: keep(item.material_colors) } : {}),
            ...(item.material_patterns ? { material_patterns: keep(item.material_patterns) } : {}),
            ...(item.material_modes ? { material_modes: keep(item.material_modes) } : {}) } as DecorFurniture;
        });
      });
      return;
    }
    const devId = picker.devId!, device = this.device(devId)!;
    const saved = this.host._layout[devId];
    const at = saved && Number.isFinite(saved.x) ? [saved.x * NORM_W, saved.y * NORM_W] : [this.host._livePos(device).x, this.host._livePos(device).y];
    const H = this.host._decorH;
    const snap = lamp.light?.mount.at !== 'wall' ? null : snapFurnitureToWall(at[0], at[1], h * H, furnitureWallSurfacesFor(this.host), WALL_SNAP_REACH_CM * RENDER_UNITS_PER_CM, 0);
    const [cx, cy] = snap ? [snap.cx, snap.cy] : at;
    const item: DecorFurniture = { id: 'lamp' + Date.now().toString(36), kind: 'furniture', symbol, x: cx / NORM_W - w / 2, y: cy / H - h / 2, w, h,
      ...(snap?.angle ? { angle: snap.angle } : {}), height_cm: lamp.height,
      ...(device.marker?.height_cm != null ? { elevation_cm: device.marker.height_cm } : {}), light: { marker: devId, active: true } } as DecorFurniture;
    if (await this.write(this.s('3D-модель светильника', '3D lamp model'), device.space, space => {
      space.decor = [...space.decor ?? [], item];
      this.activate(space, devId, 'model');
    })) this.select(devId);
  }

  /** 3.9: the lamp stays where it is as decor, the device is an icon again. */
  async unlink(devId: string): Promise<void> {
    const found = this.owned(devId);
    if (!found || !this.iconFits(this.device(devId))) return;
    const elevation = this.size(found.item)?.elevation;
    if (await this.write(this.s('Отвязка модели', 'Unlink model'), found.space.id, space => {
      space.decor = space.decor!.map(item => {
        if (item.id !== found.item.id) return item;
        const { light: _light, ...rest } = item as DecorFurniture;
        return { ...rest, ...(elevation != null ? { elevation_cm: elevation } : {}) } as DecorFurniture;
      });
    })) this.host._showToast(this.s('Модель осталась на плане обычным предметом', 'The model stays on the plan as an ordinary item'));
  }
  async removeModel(devId: string): Promise<void> {
    const found = this.owned(devId);
    if (found) await this.write(this.s('Удаление модели', 'Delete model'), found.space.id, space => {
      space.decor = space.decor!.filter(item => item.id !== found.item.id);
    });
  }
  private async removeStrip(devId: string, unlinkOnly: boolean): Promise<void> {
    const found = this.strip(devId);
    if (found) await this.write(this.s('LED-лента', 'LED strip'), found.space.id, space => {
      if (unlinkOnly) space.led_strips = space.led_strips!.map(strip => strip.id === found.strip.id ? { ...strip, marker: null, active: true } : strip);
      else space.led_strips = space.led_strips!.filter(strip => strip.id !== found.strip.id);
    });
  }
  private async link(itemId: string, devId: string): Promise<void> {
    this.linking = null;
    const item = this.host._decorList.find((shape: DecorShape) => shape.id === itemId) as DecorFurniture;
    const lamp = this.lampOf(item)!;
    await this.write(this.s('Связь с устройством', 'Link to device'), this.host._space, space => {
      this.activate(space, devId, 'model');
      space.decor = space.decor!.map(shape => shape.id === itemId
        ? { ...shape, height_cm: item.height_cm ?? lamp.height, light: { marker: devId, active: true } } as DecorFurniture : shape);
    });
    this.host.requestUpdate();
  }

  /** 3.8: a lamp belongs to its space, like a strip. */
  moveBlocked(devId: string | undefined, spaceId: string): boolean {
    const found = devId ? this.owned(devId) : null;
    if (!found || found.space.id === spaceId) return false;
    this.host._showToast(this.s('Устройство связано с моделью на этом пространстве. Сначала отвяжите её.', 'The device is linked to a model in this space. Unlink it first.'));
    return true;
  }
  /** The dialog height belongs to the lamp while the device is a lamp. */
  onMarkerSave(candidate: ServerConfig, oldId: string | undefined, id: string): void {
    const marker = candidate.markers.find(item => item.id === id), lamp = this.shown(oldId ?? id);
    if (marker && lamp) for (const space of candidate.spaces as Space[]) for (const item of space.decor ?? [])
      if (item.id === lamp.id && item.kind === 'furniture') {
        if (marker.height_cm != null) item.elevation_cm = marker.height_cm; else delete item.elevation_cm;
        // The icon keeps its own height for the way back.
        const icon = this.device(oldId ?? id)?.marker?.height_cm;
        if (icon != null) marker.height_cm = icon; else delete marker.height_cm;
      }
    for (const space of candidate.spaces as Space[]) for (const item of space.decor ?? []) {
      if (item.kind !== 'furniture' || !item.light || item.light.marker !== (oldId ?? id)) continue;
      item.light = { ...item.light, marker: id };
    }
  }
  onMarkersDeleted(candidate: ServerConfig, removed: ReadonlySet<string>): void {
    for (const space of candidate.spaces as Space[]) for (const item of space.decor ?? [])
      if (item.kind === 'furniture' && item.light && removed.has(item.light.marker)) {
        const elevation = this.size(item)?.elevation;
        if (elevation != null) item.elevation_cm = elevation;
        delete item.light;
      }
  }

  /** Properties of a selected device edit its lamp through the background editor's own patches. */
  async commitFields(devId: string, changes: readonly { field: string; value: unknown }[]): Promise<boolean> {
    const found = this.owned(devId);
    if (!found) return false;
    let valid = true;
    const done = await this.write(this.s('Свойства светильника', 'Lamp properties'), found.space.id, space => {
      for (const { field, value } of changes) {
        const value0 = space.decor!.find(item => item.id === found.item.id)!;
        valid = patchPropertiesTarget(space as never, { kind: 'decor', value: value0 }, field, value, { ratio: null, openingReference: null }) && valid;
      }
    });
    return done && valid;
  }

  // ---------------------------------------------------------------- the device dialog

  private async leaveDialog(): Promise<boolean> {
    const tick = () => new Promise(resolve => setTimeout(resolve, 30));
    this.host.renderRoot.querySelector('#marker-dialog')?.dispatchEvent(new CustomEvent('hp-close'));
    await tick();
    while (this.host._dangerConfirm) await tick();
    await tick();
    return !this.host._markerDialog;
  }
  private then(action: () => unknown) { return async () => { if (await this.leaveDialog()) await action(); else this.host.requestUpdate(); }; }
  private button(name: string, icon: string, text: string, run: () => unknown, cls = 'ghost') {
    return html`<button type="button" class="btn ${cls}" data-light-action=${name} ?disabled=${this.busy} @click=${this.then(run)}>
      <ha-icon icon=${icon}></ha-icon>${text}</button>`;
  }
  section(devId: string): TemplateResult {
    const view = this.viewOf(devId), model = this.owned(devId), strip = this.strip(devId)?.strip;
    const hidden = (icon: string, name: string, unlink: () => unknown, remove: () => unknown) => html`<div class="lm-hidden">
      <ha-icon icon=${icon}></ha-icon><span>${name}<small>${this.s('скрыта, форма сохранена', 'hidden, shape kept')}</small></span>
      ${this.button('unlink-hidden', 'mdi:link-variant-off', this.s('Отвязать', 'Unlink'), unlink)}
      ${this.button('delete-hidden', 'mdi:delete-outline', this.s('Удалить', 'Delete'), remove, 'danger')}</div>`;
    const size = model && this.size(model.item);
    return html`<div class="hpf-group light-representation" data-light-view=${view}>
      <label class="hpf-label">${this.s('Представление на плане', 'View on the plan')}</label>
      ${segmented<View>({ name: 'light-view', value: view, ariaLabel: this.s('Представление на плане', 'View on the plan'),
        options: [{ value: 'icon', label: this.s('Значок', 'Icon'), icon: 'mdi:lightbulb-outline' },
          { value: 'strip', label: this.s('LED-лента', 'LED strip'), icon: 'mdi:led-strip-variant' },
          { value: 'model', label: this.s('3D-модель', '3D model'), icon: 'mdi:ceiling-light' }] as never,
        onChange: next => void this.then(() => this.show(devId, next))() })}
      ${view === 'model' && model ? html`<div class="lm-card">
        <img src=${this.img(model.item)} alt="" />
        <div class="lm-text"><b>${this.nameOf(model.item)}</b><span>${this.heightText(size)}</span></div>
        <div class="lm-actions">
          ${this.button('change', 'mdi:swap-horizontal', this.s('Сменить модель', 'Change model'), () => { this.picker = { devId, itemId: model.item.id }; this.host.requestUpdate(); })}
          ${this.button('locate', 'mdi:crosshairs-gps', this.s('Показать на плане', 'Show on the plan'), () => this.select(devId))}
          ${this.button('unlink', 'mdi:link-variant-off', this.s('Отвязать', 'Unlink'), () => this.unlink(devId))}
        </div></div>` : nothing}
      ${model && view !== 'model' ? hidden('mdi:ceiling-light', this.nameOf(model.item), () => this.unlink(devId), () => this.removeModel(devId)) : nothing}
      ${strip && view !== 'strip' ? hidden('mdi:led-strip-variant', this.s('LED-лента', 'LED strip'), () => this.removeStrip(devId, true), () => this.removeStrip(devId, false)) : nothing}
    </div>`;
  }
  heightText(size: ReturnType<typeof linkedSize> | null): string {
    if (!size) return '';
    const cm = Math.round(size.elevation), under = size.support && this.host._decorList.find((item: DecorShape) => item.id === size.support);
    const on = under?.kind === 'furniture' ? this.nameOf(under).split(',')[0].toLowerCase() : '';
    return size.from === 'user' ? this.s(`высота задана: ${cm} см`, `height set: ${cm} cm`)
      : size.from === 'own' ? this.s(`своя высота: ${cm} см`, `own height: ${cm} cm`)
        : size.from === 'floor' ? this.s('стоит на полу', 'on the floor') : this.s(`стоит: ${on}, ${cm} см`, `on: ${on}, ${cm} cm`);
  }

  // ---------------------------------------------------------------- background editor

  decorRow(shape: DecorFurniture): { linked?: DevItem; can: boolean } {
    return { can: !!this.lampOf(shape)?.light, linked: this.device(shape.light?.marker) };
  }
  async decorAction(key: string, shape: DecorFurniture): Promise<void> {
    if (key === 'light-link') this.linking = shape.id;
    else if (key === 'light-unlink') await this.unlink(shape.light!.marker);
    else if (key === 'light-device') { const device = this.device(shape.light?.marker); if (device) this.rt._openMarkerDialog(device); }
    else if (key === 'light-change') this.picker = { devId: shape.light!.marker, itemId: shape.id };
    this.host.requestUpdate();
  }

  // ---------------------------------------------------------------- dialogs

  chrome(): TemplateResult { return html`${dialogPresence(this.pickerDialog())}${dialogPresence(this.linkDialog())}`; }
  private stop = (event: Event) => event.stopPropagation();
  private pickerDialog(): TemplateResult | typeof nothing {
    const picker = this.picker;
    if (!picker) return nothing;
    const close = () => { this.picker = null; this.host.requestUpdate(); };
    const lamps: [string, LampItem][] = this.host._furnitureCatalog.symbols().filter(([, item]: [string, LampItem]) => item.light);
    const current = picker.itemId ? this.owned(picker.devId!)?.item.symbol : '';
    const kinds: [string, string[]][] = [[this.s('На потолке', 'Ceiling'), ['ceiling']], [this.s('На стене', 'Wall'), ['wall']],
      [this.s('На полу и на столе', 'Floor and table'), ['floor', 'table', 'desk']]];
    return html`<hp-dialog form-shell settings-layout wide class="ui-dialog" data-kind="lamp-picker" .hass=${this.host.hass} flex-content icon="mdi:ceiling-light"
      .title=${this.s('Светильники', 'Lamps')} @wheel=${this.stop} @pointerdown=${this.stop} @pointermove=${this.stop} @pointerup=${this.stop} @click=${this.stop} @hp-close=${close}>
      <div class="body lm-picker">
        ${lamps.length ? kinds.map(([title, at]) => html`<h4>${title}</h4><div class="lm-grid">
          ${lamps.filter(([, item]) => at.includes(item.light!.mount.at)).map(([symbol, item]) => html`<button type="button" data-lamp=${symbol}
            class="lm-tile ${symbol === current ? 'on' : ''}" aria-pressed=${String(symbol === current)} @click=${() => void this.choose(symbol)}>
            <img src=${this.img(symbol)} alt="" /><b>${this.ru ? item.name.ru : item.name.en}</b>
            <span>${item.width}×${item.depth}×${item.height} ${this.s('см', 'cm')}</span></button>`)}</div>`)
          : callout({ kind: 'warning', body: html`${this.s('Обновите каталог мебели, чтобы выбрать модель светильника.', 'Update the furniture catalogue to choose a lamp model.')}` })}
      </div></hp-dialog>`;
  }
  private linkDialog(): TemplateResult | typeof nothing {
    const itemId = this.linking;
    if (!itemId) return nothing;
    const close = () => { this.linking = null; this.host.requestUpdate(); };
    const lights: DevItem[] = this.host._devices.filter((d: DevItem) => d.space === this.host._space && !d.marker?.removed && this.isLight(d))
      .sort((a: DevItem, b: DevItem) => a.name.localeCompare(b.name));
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" data-kind="lamp-link" .hass=${this.host.hass} flex-content icon="mdi:link-variant"
      .title=${this.s('Связать с устройством', 'Link to a device')} @wheel=${this.stop} @pointerdown=${this.stop} @pointermove=${this.stop} @pointerup=${this.stop} @click=${this.stop} @hp-close=${close}>
      <div class="body lm-list">${lights.map(device => {
        const taken = !!this.owned(device.id), strip = this.viewOf(device.id) === 'strip';
        return html`<button type="button" class="btn ghost" data-lamp-device=${device.id} ?disabled=${taken || this.busy} @click=${async () => {
          if (strip && !await this.host._confirmDanger({ key: 'lamp-over-strip', kind: 'warning', title: this.s('Заменить LED-ленту моделью?', 'Replace the LED strip?'),
            message: this.s('LED-лента будет скрыта. Её форма сохранится.', 'The LED strip will be hidden. Its shape is kept.'), objectName: device.name,
            confirmLabel: this.s('Связать', 'Link'), cancelLabel: this.host._t('btn.cancel') })) return;
          await this.link(itemId, device.id);
        }}><ha-icon icon=${device.icon || 'mdi:lightbulb'}></ha-icon><span>${device.name}
          ${taken ? html`<small>${this.s('уже связано с моделью', 'already linked to a model')}</small>` : strip ? html`<small>${this.s('сейчас LED-лента', 'now an LED strip')}</small>` : nothing}</span></button>`;
      })}</div></hp-dialog>`;
  }

  // ---------------------------------------------------------------- the plan: Devices editor and flat View

  key(): unknown[] {
    const lab = lightLab();
    return [this.drag?.next, this.host._selId, this.host._mode, lab.alert, lab.icon2d, lab.still, lab.alarms.join(), this.host._furnitureCatalog.revision,
      this.host._devices, this.host._renderPlanHass?.states, this.per];
  }
  layer(space: SpaceModel): TemplateResult | typeof nothing {
    const editing = this.host._mode === 'devices', view = this.host._mode === 'view';
    const lab = lightLab();
    if (!editing && !(view && this.host._renderProjection !== 'iso')) return nothing;
    const lamps = [...fixturesByMarker(space, this.host._decorList)].flatMap(([id, item]) => {
      const device = this.device(id);
      return device && !device.hidden ? [{ device, item: this.drag?.id === item.id ? this.drag.next : item }] : [];
    });
    const chosen = editing && lamps.find(lamp => lamp.device.id === this.host._selId);
    return svg`<g class="lamp-layer" data-hp-lamp-layer>
      ${lamps.map(({ device, item }) => this.lamp(device, item, editing))}
      ${chosen ? this.frame(chosen.device, chosen.item) : nothing}
    </g>` as unknown as TemplateResult;
  }
  private box(item: DecorFurniture) {
    const W = NORM_W, H = this.host._decorH, w = item.w * W, h = item.h * H;
    return { cx: item.x * W + w / 2, cy: item.y * H + h / 2, w, h, angle: Number(item.angle) || 0 };
  }
  /** Centre of the small device icon: it only touches the corner, so the model stays visible. */
  corner(item: DecorFurniture, rotation: number, radius: number) {
    const { cx, cy, w, h, angle } = this.box(item), a = (angle + rotation) * Math.PI / 180, back = -rotation * Math.PI / 180;
    const dx = Math.abs(w * Math.cos(a)) / 2 + Math.abs(h * Math.sin(a)) / 2 + radius * .4;
    const dy = -(Math.abs(w * Math.sin(a)) / 2 + Math.abs(h * Math.cos(a)) / 2 + radius * .4);
    return { x: cx + dx * Math.cos(back) - dy * Math.sin(back), y: cy + dx * Math.sin(back) + dy * Math.cos(back) };
  }
  private lamp(device: DevItem, item: DecorFurniture, editing: boolean) {
    const { cx, cy, w, h, angle } = this.box(item), per = this.per, look = lightLab().alert, alert = this.alertOf(device);
    const href = this.img(item), hit = { w: Math.max(w, TOUCH / per), h: Math.max(h, TOUCH / per) };
    const place = `translate(${cx} ${cy}) rotate(${angle}) scale(${item.flip_h ? -1 : 1} ${item.flip_v ? -1 : 1})`;
    const tint = alert === 'alarm' ? '#ff2d1f' : '#7d8894', fid = 'lamp-tint-' + item.id;
    return svg`<g data-hp="lamp-model" data-id=${device.id} data-alert=${alert ?? nothing}>
      <image href=${href} x=${-w / 2} y=${-h / 2} width=${w} height=${h} preserveAspectRatio="none" transform=${place} pointer-events="none"></image>
      ${alert && look !== 'badge' ? svg`<filter id=${fid} color-interpolation-filters="sRGB"><feFlood flood-color=${tint}></feFlood><feComposite in2="SourceAlpha" operator="in"></feComposite></filter>
        <image class="lamp-shimmer ${alert} ${stillMotion() ? 'still' : ''}" href=${href} x=${-w / 2} y=${-h / 2} width=${w} height=${h} preserveAspectRatio="none"
          transform=${place} filter=${`url(#${fid})`} pointer-events="none"></image>` : nothing}
      <rect x=${-hit.w / 2} y=${-hit.h / 2} width=${hit.w} height=${hit.h} transform=${`translate(${cx} ${cy}) rotate(${angle})`} fill="transparent"
        data-hp="lamp-hit" data-id=${device.id} style=${`cursor:${editing && this.host._selId === device.id ? 'move' : 'pointer'}`}
        @pointerdown=${(e: PointerEvent) => editing && this.down(e, 'move')} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.cancel}
        @click=${(e: MouseEvent) => this.click(e, device)}
        @contextmenu=${(e: MouseEvent) => editing && this.rt?.deviceCopy?.open(e, device)}><title>${device.name}</title></rect>
      ${alert && look !== 'shimmer' && (editing || !lightLab().icon2d) ? this.badge2d(cx, cy, w, h, angle, alert, per) : nothing}
    </g>`;
  }
  private badge2d(cx: number, cy: number, w: number, h: number, angle: number, alert: LampAlert, per: number) {
    const a = angle * Math.PI / 180, ex = Math.abs(w * Math.cos(a)) / 2 + Math.abs(h * Math.sin(a)) / 2, ey = Math.abs(w * Math.sin(a)) / 2 + Math.abs(h * Math.cos(a)) / 2;
    const r = 10 / per;
    return svg`<g transform=${`translate(${cx + ex + r * .6} ${cy - ey - r * .6}) scale(${1 / per})`} pointer-events="none">
      <circle r="10" fill=${alert === 'alarm' ? '#e02d20' : '#5f6b77'} stroke="#fff" stroke-width="1.5"></circle>
      ${alert === 'alarm' ? svg`<path d="M0-5v6M0 4v.6" stroke="#fff" stroke-width="2.4" stroke-linecap="round"></path>`
        : svg`<path d="M-4-4 4 4M4-4-4 4" stroke="#fff" stroke-width="2.2" stroke-linecap="round"></path>`}</g>`;
  }
  private frame(device: DevItem, item: DecorFurniture) {
    const { cx, cy, w, h, angle } = this.box(item), per = this.per, pad = 5 / per, fw = Math.max(w, 14 / per) + 2 * pad, fh = Math.max(h, 14 / per) + 2 * pad;
    const text = this.heightText(this.size(item)), arm = 26 / per, wide = (text.length * 6.6 + 18) / per;
    const a = angle * Math.PI / 180, low = Math.abs(fw * Math.sin(a)) / 2 + Math.abs(fh * Math.cos(a)) / 2;
    return svg`<g class="lamp-frame">
      <g transform=${`translate(${cx} ${cy}) rotate(${angle})`}>
        <rect x=${-fw / 2} y=${-fh / 2} width=${fw} height=${fh} rx=${4 / per} fill="none" stroke="var(--primary-color,#03a9f4)" stroke-width=${2 / per} pointer-events="none"></rect>
        <line x1="0" y1=${-fh / 2} x2="0" y2=${-fh / 2 - arm} stroke="var(--primary-color,#03a9f4)" stroke-width=${1.5 / per}></line>
        <circle cx="0" cy=${-fh / 2 - arm} r=${7 / per} fill="#fff" stroke="var(--primary-color,#03a9f4)" stroke-width=${2 / per} pointer-events="none"></circle>
        <circle data-hp="lamp-turn" cx="0" cy=${-fh / 2 - arm} r=${TOUCH / 2 / per} fill="transparent" style="cursor:grab;touch-action:none"
          @pointerdown=${(e: PointerEvent) => this.down(e, 'turn', device.id)} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.cancel} @click=${this.stop}></circle>
      </g>
      ${text ? svg`<g transform=${`translate(${cx} ${cy + low + 16 / per})`} pointer-events="none">
        <rect x=${-wide / 2} y=${-10 / per} width=${wide} height=${20 / per} rx=${10 / per} fill="var(--card-background-color,#1c1d21)" fill-opacity=".92" stroke="var(--primary-color,#03a9f4)" stroke-width=${1 / per}></rect>
        <text class="lamp-height" text-anchor="middle" y=${4 / per} font-size=${12 / per} fill="var(--primary-text-color,#eee)">${text}</text></g>` : nothing}
    </g>`;
  }

  /** Of the overlapping 44 px targets the nearest lamp wins, so neighbouring spots stay separate. */
  private nearest(e: MouseEvent): { device: DevItem; item: DecorFurniture } | undefined {
    // View never loads the editor runtime, so the layer's own matrix gives the plan point there.
    const matrix = this.rt ? undefined : ((e.currentTarget as Element | null)?.closest?.('[data-hp-lamp-layer]') as SVGGraphicsElement | null)?.getScreenCTM?.();
    const at = matrix && new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const p = this.rt ? this.rt._svgPoint(e) : at ? [at.x, at.y] : undefined;
    if (!p) return undefined;
    let best: { device: DevItem; item: DecorFurniture; d: number } | undefined;
    for (const [id, item] of fixturesByMarker(this.host._spaceModel(), this.host._decorList)) {
      const { cx, cy, w, h, angle } = this.box(item), a = -angle * Math.PI / 180, dx = p[0] - cx, dy = p[1] - cy;
      const x = Math.abs(dx * Math.cos(a) - dy * Math.sin(a)), y = Math.abs(dx * Math.sin(a) + dy * Math.cos(a));
      const d = Math.hypot(Math.max(0, x - w / 2), Math.max(0, y - h / 2)) + Math.hypot(dx, dy) * 1e-3, device = this.device(id);
      if (device && x <= Math.max(w / 2, TOUCH / 2 / this.per) && y <= Math.max(h / 2, TOUCH / 2 / this.per) && (!best || d < best.d)) best = { device, item, d };
    }
    return best;
  }
  private click(e: MouseEvent, fallback: DevItem) {
    if (this.host._suppressClick) return;
    this.host._clickDevice(e, this.nearest(e)?.device ?? fallback, true);
    e.stopPropagation();
  }
  private down(e: PointerEvent, mode: 'move' | 'turn', dev?: string) {
    if (e.button || this.busy) { if (e.button === 2) e.stopPropagation(); return; }
    const found = dev ? { device: this.device(dev)!, item: this.shown(dev)! } : this.nearest(e);
    if (!found) return;
    // A finger on an unselected lamp still pans the plan; the tap selects it.
    if (e.pointerType === 'touch' && this.host._selId !== found.device.id) return;
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    if (this.host._selId !== found.device.id && this.rt?.properties?.selectDevice(found.device) === false) return;
    this.drag = { id: found.item.id, dev: found.device.id, pid: e.pointerId, mode, from: this.rt._svgPoint(e), orig: found.item, next: found.item, moved: false };
  }
  private move = (e: PointerEvent) => {
    const drag = this.drag;
    if (!drag || drag.pid !== e.pointerId) return;
    e.stopPropagation();
    const p = this.rt._svgPoint(e), W = NORM_W, H = this.host._decorH, { cx, cy, h, angle } = this.box(drag.orig);
    if (!drag.moved && Math.hypot(p[0] - drag.from[0], p[1] - drag.from[1]) * this.per < DRAG_PX) return;
    drag.moved = true;
    if (drag.mode === 'turn') {
      const raw = Math.atan2(p[1] - cy, p[0] - cx) * 180 / Math.PI + 90, turn = ((Math.round(raw / (e.shiftKey ? 1 : 15)) * (e.shiftKey ? 1 : 15)) % 360 + 360) % 360;
      drag.next = { ...drag.orig, angle: turn } as DecorFurniture;
    } else {
      const x = cx + p[0] - drag.from[0], y = cy + p[1] - drag.from[1], a = angle * Math.PI / 180;
      const snap = e.shiftKey || this.lampOf(drag.orig)?.light?.mount.at !== 'wall' ? null : snapFurnitureToWall(x, y, h, furnitureWallSurfacesFor(this.host), WALL_SNAP_REACH_CM * RENDER_UNITS_PER_CM, 0,
        [x, y], [-Math.sin(a), Math.cos(a)], [cx, cy]);
      drag.next = { ...drag.orig, x: clampCanvasN((snap?.cx ?? x) / W - drag.orig.w / 2), y: clampCanvasN((snap?.cy ?? y) / H - drag.orig.h / 2),
        ...(snap ? { angle: snap.angle } : {}) } as DecorFurniture;
    }
    this.host.requestUpdate();
  };
  private up = async (e: PointerEvent) => {
    const drag = this.drag;
    if (!drag || drag.pid !== e.pointerId) return;
    e.stopPropagation();
    if (drag.moved) await this.write(this.s('Перемещение светильника', 'Move lamp'), this.host._space, space => {
      space.decor = space.decor!.map(item => item.id === drag.id ? { ...item, x: drag.next.x, y: drag.next.y, angle: drag.next.angle ?? 0 } as DecorFurniture : item);
    });
    this.drag = null;
    this.host.requestUpdate();
  };
  private cancel = () => { this.drag = null; this.host.requestUpdate(); };

  /** The corner badge of the 3D view. The host keeps it on the silhouette. */
  badge3d(device: DevItem, item: DecorFurniture, alert: LampAlert) {
    const { cx, cy, w, h, angle } = this.box(item), size = this.size(item), unit = this.host._fixtureUnit;
    if (!size) return nothing;
    const a = angle * Math.PI / 180, ex = Math.abs(w * Math.cos(a)) / 2 + Math.abs(h * Math.sin(a)) / 2, ey = Math.abs(w * Math.sin(a)) / 2 + Math.abs(h * Math.cos(a)) / 2;
    const low = size.elevation * unit, high = low + size.height * unit;
    return html`<div class="lamp-alert ${alert}" data-lamp-alert=${device.id} data-hp-world="${cx},${cy},${high}"
      data-hp-lamp-box="${cx - ex},${cx + ex},${low},${high},${cy - ey},${cy + ey}" role="img"
      aria-label="${device.name}: ${alert === 'alarm' ? this.s('тревога', 'alarm') : this.s('недоступно', 'unavailable')}">
      <ha-icon icon=${alert === 'alarm' ? 'mdi:exclamation-thick' : 'mdi:close-thick'}></ha-icon></div>`;
  }
}
