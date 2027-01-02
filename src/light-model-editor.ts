/**
 * The catalog lamp of a device in the editors (#1778): the "Appearance on the
 * plan" block of the device dialog, the lamp and device pickers, and the
 * Devices-editor input on the model itself. A lazy chunk; every command is one
 * optimistic plan write and one undo step.
 */
import { html, nothing, svg, type TemplateResult } from 'lit';
import { supersedeDeferredWrite, type DeferredConfigWrite, isGeometryCleanupRefusal } from './config-adoption';
import type { ConfigWriteContext } from './config-write-context';
import type { HpConfirmRequest } from './danger-confirm';
import { isLightDevice } from './devices';
import { dialogPresence } from './dialog-presence';
import { callout, segmented } from './editors/form-kit';
import { dialogSession } from './editors/dialog-baseline';
import type { DecorFurniture } from './editors/decor/types';
import { patchPropertiesTarget } from './editors/properties/patch';
import { snapFurnitureToWall, WALL_SNAP_REACH_CM } from './furniture-placement';
import { furnitureWallSurfacesFor } from './furniture-wall-surface';
import { planHostOf } from './ha-plan-host';
import { langOf } from './i18n';
import { LED_LANGUAGE_RUNTIME, ledT, type LedI18nKey } from './i18n/led';
import { isoWallSectionHeightCm } from './iso-projection';
import { markerSettingsTargetKey } from './view-action-context';
import { adoptLamp, type LampSize, type LightItem } from './light-fixture';
import { lightFormChange, lightFormCurrent, lightModelOf, pinDeviceMarker, restoreLightForm, showLightForm, type LightFormHistory } from './light-model-links';
import type { LampInput, LightModelHost, LightModelView } from './light-model-runtime';
import { lazyPreview } from './editors/lazy-preview';
import { markerHeightLimitCm } from './marker-height';
import { planLengthFromCm, RENDER_UNITS_PER_CM } from './physical-coordinates';
import type { OptimisticAttempt } from './serialized-write-queue';
import { SPACE_COPY_LIMITS } from './space-copy';
import { clampCanvasN, NORM_W } from './space-geometry';
import { captureToast } from './toast-presentation';
import type { DevItem, LedStripModel, ServerConfig } from './types';

export const LIGHT_EDITOR_FINGERPRINT = '__HOUSEPLAN_SOURCE_FINGERPRINT__';

type Form = 'icon' | 'strip' | 'model';
type Space = { id: string; settings?: Record<string, unknown>; decor?: import('./editors/decor/types').DecorShape[]; led_strips?: LedStripModel[] };
type CatalogLamp = LightItem & { name: Record<string, string>; finishes?: readonly { key: string }[] };
export interface LightFormCommand { name: string; before: LightFormHistory; after: LightFormHistory }

/** What the lamp commands read from the card, besides what the view reads. */
export interface LightEditorHost extends LightModelHost {
  _config?: { language?: string } | null;
  _serverCfg: ServerConfig | null;
  _configWriteContext?: ConfigWriteContext;
  _imperial?: boolean;
  _canEdit: boolean;
  _haLightModelsApi?: number | null;
  _devices: DevItem[];
  _layout: Record<string, { x: number; y: number; s?: string }>;
  _cfgEpoch: number;
  _regSignature: string;
  _rotation: number;
  _markerDialog: unknown;
  _dangerConfirm: unknown;
  _devicePositionBusy: boolean;
  _devicePositionHistory: { push(command: LightFormCommand): void; undo(): unknown; redo(): unknown; clear(): void };
  _adoption: {
    beginOptimistic(base: ServerConfig, candidate: ServerConfig): OptimisticAttempt<ServerConfig>;
    stageLocalConfig(config: ServerConfig): void;
  };
  _saveConfigDebounced: DeferredConfigWrite;
  _furnitureCatalog: LightModelHost['_furnitureCatalog'] & { symbols(): [string, CatalogLamp][]; item(symbol: string): CatalogLamp | undefined };
  _editorRuntime: {
    navigationIntent?: number;
    properties?: { selectDevice(device: DevItem): boolean };
    deviceCopy?: { open(event: MouseEvent, device: DevItem): void };
    _visualCommand<T>(command: () => Promise<T>): Promise<T>;
    _svgPoint(event: MouseEvent): number[];
    _prepareConfigCandidate(config: ServerConfig): ServerConfig;
    _saveConfigNow(attempt?: OptimisticAttempt<ServerConfig> | null): Promise<void>;
    _requestMarkerDialogClose(): Promise<boolean>;
    _openMarkerDialog(device?: DevItem, currentTarget?: () => DevItem | null, initial?: { originalHeightCm?: number }): void;
  } | null;
  _livePos(device: DevItem): { x: number; y: number };
  _zoom: number;
  _applyView(zoom: number, cx?: number, cy?: number): boolean;
  _ledSectionConvert(id: string): void;
  _confirmDanger(request: HpConfirmRequest): Promise<boolean>;
  _rollbackOptimistic(attempt: OptimisticAttempt<ServerConfig>): boolean;
  _maybeRebuildDevices(): void;
  _showToast(message: string, id?: string): void;
  _errText(error: unknown): string;
  _t(key: string, vars?: Record<string, string | number>): string;
}

const clone = <T>(value: T): T => structuredClone(value);
const newId = (kind: string) => `${kind}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DRAG_PX = 4, TOUCH = 44;
const GROUPS = [['light.at_ceiling', ['ceiling']], ['light.at_wall', ['wall']], ['light.at_floor', ['floor', 'table']]] as const;

interface Drag { id: string; device: string; pointer: number; mode: 'move' | 'turn'; from: number[]; orig: DecorFurniture; next: DecorFurniture; moved: boolean; saving?: boolean }

export class LightModelEditor implements LampInput {
  private picker: { device: string; item?: string; current?: () => boolean } | null = null;
  private linking: string | null = null;
  /** An item that waits for "New device…": bound in the write of that dialog. */
  private pending: { item: string; spaceId: string; session: unknown } | null = null;
  private drag: Drag | null = null;
  private busy = false;

  constructor(private readonly host: LightEditorHost, private readonly view: LightModelView) {
    void LED_LANGUAGE_RUNTIME.ensure(this.lang).then(() => host.requestUpdate());
  }

  private get lang() { return langOf(this.host.hass as never, this.host._config?.language); }
  private t(key: LedI18nKey, vars?: Record<string, string | number>) { return ledT(this.lang, key, vars); }
  private toast(key: LedI18nKey) { this.host._showToast(this.t(key), key); }
  private length(cm: number) {
    return this.t(this.host._imperial ? 'light.in' : 'light.cm', { n: Math.round(this.host._imperial ? cm / 2.54 : cm) });
  }
  /** The editor runtime may be remounted under the same card. */
  private get rt() { return this.host._editorRuntime!; }
  private get spaces(): Space[] { return (this.host._serverCfg?.spaces ?? []) as Space[]; }
  private device(id: string | null | undefined) { return id ? this.host._devices.find(device => device.id === id) : undefined; }
  private lampOf(item: DecorFurniture) { return this.host._furnitureCatalog.variant(item) as CatalogLamp | undefined; }
  private nameOf(item: DecorFurniture) { return this.title(this.lampOf(item)) || item.symbol; }
  private title(lamp: CatalogLamp | undefined) { return lamp?.name[this.lang] ?? lamp?.name.en ?? ''; }

  get dragging() { return !!this.drag; }
  /** The lamp of a device in any space, shown or hidden. */
  private owned(id: string) { return lightModelOf<Space, DecorFurniture>(this.host._serverCfg, id); }
  private strip(id: string) {
    for (const space of this.spaces) for (const strip of space.led_strips ?? []) if (strip.marker === id) return { space, strip };
    return null;
  }
  shown(id: string): DecorFurniture | undefined { return this.view.linked.get(id); }
  size(item: DecorFurniture) { return this.view.size(item); }
  private form(id: string): Form {
    const strip = this.strip(id)?.strip;
    return strip && strip.active !== false ? 'strip' : this.owned(id)?.item.light?.active ? 'model' : 'icon';
  }
  private get supported() { return this.host._haLightModelsApi === 1; }
  private get lamps() { return this.host._furnitureCatalog.symbols().filter(([, item]) => item.light); }

  // ---------------------------------------------------------------- one command, one write, one undo step

  private write(name: string, spaceId: string, change: (space: Space, config: ServerConfig) => void): Promise<boolean> {
    const context = this.host._configWriteContext, claim = context?.claim();
    return this.rt._visualCommand(() => context && !context.current(claim!, planHostOf(this.host as never))
      ? Promise.resolve(false) : this.writeNow(name, spaceId, change));
  }
  private async writeNow(name: string | null, spaceId: string, change: (space: Space, config: ServerConfig) => void): Promise<boolean> {
    const { host } = this, config = host._serverCfg, showToast = captureToast(host as never);
    if (!config || this.busy) return false;
    let candidate = clone(config);
    const space = (candidate.spaces as Space[]).find(item => item.id === spaceId);
    if (!space) return false;
    change(space, candidate);
    candidate = this.rt._prepareConfigCandidate(candidate);
    const step = lightFormChange(config, candidate, spaceId);
    if (!step) return true;
    const attempt = host._adoption.beginOptimistic(config, candidate);
    host._adoption.stageLocalConfig(candidate);
    const restoreDeferred = supersedeDeferredWrite(host._saveConfigDebounced);
    const rebuild = () => { host._regSignature = ''; host._cfgEpoch++; host._maybeRebuildDevices(); host.requestUpdate(); };
    this.busy = true;
    rebuild();
    try {
      await this.rt._saveConfigNow(attempt);
      if (name !== null) host._devicePositionHistory.push({ name, ...step });
      return true;
    } catch (error) {
      restoreDeferred(host._rollbackOptimistic(attempt));
      if (!isGeometryCleanupRefusal(error)) showToast(this.t('light.save_failed', { err: host._errText(error) }), 'light.save_failed');
      return false;
    } finally { this.busy = false; rebuild(); }
  }

  async history(direction: 'undo' | 'redo', command: LightFormCommand): Promise<void> {
    const { host } = this, showToast = captureToast(host as never);
    const [target, from] = direction === 'undo' ? [command.before, command.after] : [command.after, command.before];
    if (!lightFormCurrent(host._serverCfg, from)) {
      host._devicePositionHistory.clear();
      showToast(host._t('history.device_stale'), 'history.device_stale');
      host.requestUpdate();
      return;
    }
    host._devicePositionBusy = true;
    const done = await this.writeNow(null, target.spaceId, (_space, config) => restoreLightForm(config, target));
    host._devicePositionBusy = false;
    const key = direction === 'undo' ? 'history.undone' : 'history.redone';
    if (done) showToast(host._t(key, { name: command.name }), key);
    else if (direction === 'undo') host._devicePositionHistory.redo();
    else host._devicePositionHistory.undo();
    host.requestUpdate();
  }

  // ---------------------------------------------------------------- the forms of a device

  /** Any of the three appearances from any of the three. A hidden form keeps everything. */
  private async show(id: string, form: Form): Promise<void> {
    const from = this.form(id), strip = this.strip(id), model = this.owned(id);
    if (form === from) return;
    // The strip hides the lamp in its own write, so a cancelled drawing changes nothing.
    if (form === 'strip' && !strip) { this.host._ledSectionConvert(id); return; }
    if (form === 'model' && !model) { this.openPicker(id); return; }
    if (from === 'strip' && form === 'icon') {
      const height = this.device(id)?.marker?.height_cm;
      if (height != null && height > markerHeightLimitCm(false, strip!.space as never)) { this.toast('led.icon_height_conflict'); return; }
    }
    const home = (form === 'model' ? model : form === 'strip' ? strip : model?.item.light?.active ? model : strip)!.space.id;
    if (await this.write(this.t('led.history_view'), home, space => showLightForm(space, id, form))) this.select(id);
  }
  /** What an empty height field means for the device while it is shown as a lamp. */
  automaticSize(id: string | undefined): LampSize | undefined {
    if (!id) {
      const { waiting } = this, item = waiting ? this.itemOf(waiting.spaceId, waiting.item) : undefined;
      return item && this.size({ ...item, elevation_cm: undefined, elevation_auto: true });
    }
    const found = this.owned(id);
    return found?.item.light?.active ? this.view.size({ ...found.item, elevation_cm: undefined }, isoWallSectionHeightCm(found.space)) : undefined;
  }
  /** Bring the lamp to the middle of the screen at the current scale. */
  private locate(id: string) {
    const found = this.owned(id);
    if (found && found.space.id === this.host._space) {
      const [x, y] = this.view.sourceOf(found.item);
      this.host._applyView(this.host._zoom, x, y);
    }
    this.select(id);
  }
  private select(id: string) {
    const device = this.device(id);
    if (device && this.host._mode === 'devices') this.rt.properties?.selectDevice(device);
  }
  /** The magnet of wall furniture; other lamps never turn to a wall. */
  private atWall(lamp: CatalogLamp, x: number, y: number, depth: number) {
    return lamp.light?.mount !== 'wall' ? null
      : snapFurnitureToWall(x, y, depth, furnitureWallSurfacesFor(this.host as never), WALL_SNAP_REACH_CM * RENDER_UNITS_PER_CM, 0);
  }

  private openPicker(id: string, item?: string): void {
    const { host } = this, device = this.device(id);
    if (!device || !host._canEdit) return;
    const space = host._space, mode = host._mode, binding = markerSettingsTargetKey(device);
    const context = host._configWriteContext, claim = context?.claim();
    const runtime = host._editorRuntime, navigation = runtime?.navigationIntent;
    this.picker = { device: id, item, current: () => {
      const current = this.device(id);
      return host.isConnected && host._canEdit && host._space === space && host._mode === mode
        && host._editorRuntime === runtime && runtime?.navigationIntent === navigation && !!current && markerSettingsTargetKey(current) === binding
        && (!context || context.current(claim!, planHostOf(host as never)));
    } };
    host.requestUpdate();
  }

  private async choose(symbol: string): Promise<void> {
    const picker = this.picker, lamp = this.host._furnitureCatalog.item(symbol);
    this.picker = null;
    this.host.requestUpdate();
    if (!picker || !lamp || picker.current && !picker.current()) return;
    if (picker.item) await this.replace(picker.device, picker.item, symbol, lamp);
    else await this.create(picker.device, symbol, lamp);
  }
  private async create(id: string, symbol: string, lamp: CatalogLamp): Promise<void> {
    const { host } = this, device = this.device(id);
    if (!device) return;
    if (this.owned(id)) { this.toast('light.taken'); return; }
    if ((this.spaces.find(space => space.id === device.space)?.decor?.length ?? 0) >= SPACE_COPY_LIMITS.decor) {
      host._showToast(host._t('decor.copy_limit'), 'decor.copy_limit'); return;
    }
    const w = planLengthFromCm(lamp.width), h = planLengthFromCm(lamp.depth), H = host._decorH;
    // The place of the icon, also while a strip is shown.
    const saved = host._layout[id], icon = saved && (saved.s === undefined || saved.s === device.space)
      ? { x: saved.x * NORM_W, y: saved.y * NORM_W } : host._livePos(device);
    const wall = this.atWall(lamp, icon.x, icon.y, h * H);
    const item: DecorFurniture = { id: newId('lamp'), kind: 'furniture', symbol,
      x: (wall?.cx ?? icon.x) / NORM_W - w / 2, y: (wall?.cy ?? icon.y) / H - h / 2, w, h, ...(wall?.angle ? { angle: wall.angle } : {}),
      height_cm: lamp.height, elevation_auto: true, light: { marker: id, active: true } } as DecorFurniture;
    if (await this.write(this.t('led.history_view'), device.space, (space, config) => {
      space.decor = [...space.decor ?? [], item];
      showLightForm(space, id, 'model');
      pinDeviceMarker(config, device, id, space.id);
    })) this.select(id);
  }
  /** Same item, link, place, turn and given height. A wall lamp keeps its back on the wall. */
  private async replace(id: string, itemId: string, symbol: string, lamp: CatalogLamp): Promise<void> {
    const home = this.owned(id)?.space.id;
    if (!home) return;
    const w = planLengthFromCm(lamp.width), h = planLengthFromCm(lamp.depth), H = this.host._decorH;
    const kept = new Set((lamp.finishes ?? []).map(finish => finish.key));
    const keep = (map?: Record<string, string>) => map && Object.fromEntries(Object.entries(map).filter(([key]) => kept.has(key)));
    await this.write(this.t('light.change'), home, space => {
      space.decor = space.decor!.map(item => {
        if (item.id !== itemId || item.kind !== 'furniture') return item;
        const wasWall = this.lampOf(item)?.light?.mount === 'wall', turn = (item.angle ?? 0) * Math.PI / 180;
        const back = lamp.light?.mount === 'wall' && wasWall ? (item.h - h) / 2 * (item.flip_v ? -1 : 1) : 0;
        const cx = item.x + item.w / 2 + back * Math.sin(turn), cy = item.y + item.h / 2 - back * Math.cos(turn);
        const wall = wasWall ? null : this.atWall(lamp, cx * NORM_W, cy * H, h * H);
        return { ...item, symbol, w, h, height_cm: lamp.height,
          x: (wall ? wall.cx / NORM_W : cx) - w / 2, y: (wall ? wall.cy / H : cy) - h / 2, ...(wall ? { angle: wall.angle } : {}),
          ...(item.material_colors ? { material_colors: keep(item.material_colors) } : {}),
          ...(item.material_patterns ? { material_patterns: keep(item.material_patterns) } : {}),
          ...(item.material_modes ? { material_modes: keep(item.material_modes) } : {}) } as DecorFurniture;
      });
    });
  }

  /** The lamp stays where it is as an ordinary item, the device is an icon again. */
  private async unlink(id: string): Promise<void> {
    const found = this.owned(id);
    if (found && await this.write(this.t('light.unlink'), found.space.id, space => {
      for (const item of space.decor!) if (item.id === found.item.id && item.kind === 'furniture') delete item.light;
    })) this.toast('light.unlinked');
  }
  private async removeModel(id: string): Promise<void> {
    const found = this.owned(id);
    if (found) await this.write(this.t('light.delete'), found.space.id, space => { space.decor = space.decor!.filter(item => item.id !== found.item.id); });
  }
  private async dropStrip(id: string, unlink: boolean): Promise<void> {
    const found = this.strip(id);
    if (found) await this.write(this.t(unlink ? 'led.unbind' : 'led.delete'), found.space.id, space => {
      space.led_strips = unlink ? space.led_strips!.map(strip => strip.id === found.strip.id ? { ...strip, marker: null, active: true } : strip)
        : space.led_strips!.filter(strip => strip.id !== found.strip.id);
    });
  }

  // ---------------------------------------------------------------- from the model

  private itemOf(spaceId: string, id: string): DecorFurniture | undefined {
    const item = this.spaces.find(space => space.id === spaceId)?.decor?.find(shape => shape.id === id);
    return item?.kind === 'furniture' ? item : undefined;
  }
  private adopted(item: DecorFurniture, space: Space) { return adoptLamp(item, space.decor!, this.host._furnitureCatalog, NORM_W, this.host._decorH); }
  private adopt(space: Space, itemId: string, marker: string) {
    space.decor = space.decor!.map(item => item.id === itemId && item.kind === 'furniture'
      ? { ...this.adopted(item, space), light: { marker, active: true } } : item);
    showLightForm(space, marker, 'model');
  }
  private async link(itemId: string, device: DevItem): Promise<void> {
    if (this.owned(device.id)) { this.toast('light.taken'); return; }
    if (this.form(device.id) === 'strip' && !await this.host._confirmDanger({ key: 'light-over-strip', kind: 'warning',
      title: this.t('light.link'), message: this.t('light.strip_hidden'), objectName: device.name,
      confirmLabel: this.t('light.link'), cancelLabel: this.t('led.cancel') })) return;
    this.linking = null;
    await this.write(this.t('light.link'), this.host._space, (space, config) => {
      this.adopt(space, itemId, device.id);
      pinDeviceMarker(config, device, device.id, space.id);
    });
    this.host.requestUpdate();
  }
  private newDevice(item: string) {
    this.linking = null;
    // The dialog owns the height of the lamp from here on, so it starts with the one the link keeps.
    const shape = this.itemOf(this.host._space, item);
    this.rt._openMarkerDialog(undefined, undefined,
      { originalHeightCm: shape && this.adopted(shape, this.spaces.find(space => space.id === this.host._space)!).elevation_cm });
    this.pending = { item, spaceId: this.host._space, session: dialogSession(this.host as never, 'marker') };
    this.host.requestUpdate();
  }
  /** The open dialog creates the device of a lamp that already stands on the plan. */
  private get waiting() {
    return this.pending && this.host._markerDialog && dialogSession(this.host as never, 'marker') === this.pending.session ? this.pending : null;
  }
  get pendingSpace(): string | undefined { return this.waiting?.spaceId; }
  /**
   * The save of that dialog, on its candidate. The new icon is stored at the
   * point of light, ready for a return to it. The lamp waits as long as the
   * dialog is open: a refused write is saved again. A write whose answer was
   * lost has linked it already.
   */
  linkPending(candidate: ServerConfig, id: string): { s: string; x: number; y: number } | null {
    const pending = this.waiting;
    const space = pending && (candidate.spaces as Space[]).find(item => item.id === pending.spaceId);
    const item = space?.decor?.find(shape => shape.id === pending!.item);
    if (!space || item?.kind !== 'furniture' || (item.light ? item.light.marker !== id : lightModelOf(candidate, id))) return null;
    this.adopt(space, item.id, id);
    pinDeviceMarker(candidate, undefined, id, space.id);
    const point = this.view.sourceOf(space.decor!.find(shape => shape.id === item.id) as DecorFurniture);
    return { s: space.id, x: point[0] / NORM_W, y: point[1] / NORM_W };
  }

  /** The inspector of a selected device edits its lamp with the patches of the background editor. */
  async commitFields(id: string, changes: readonly { field: string; value: unknown }[]): Promise<boolean> {
    const found = this.owned(id);
    if (!found) return false;
    let valid = true;
    // The properties lane already owns the write queue.
    const done = await this.writeNow(this.t('light.history_properties'), found.space.id, space => {
      for (const { field, value } of changes) {
        const item = space.decor!.find(shape => shape.id === found.item.id)!;
        valid = patchPropertiesTarget(space as never, { kind: 'decor', value: item }, field, value as never, { ratio: null, openingReference: null }) && valid;
      }
    });
    return done && valid;
  }
  /** Arrow keys move the model itself, one grid step at a time. */
  nudge(id: string, dx: number, dy: number): void {
    const found = this.owned(id);
    if (found) void this.write(this.t('light.history_move'), found.space.id, space => {
      for (const item of space.decor!) if (item.id === found.item.id && item.kind === 'furniture') {
        item.x = clampCanvasN(item.x + dx / NORM_W); item.y = clampCanvasN(item.y + dy / this.host._decorH);
      }
    });
  }

  // ---------------------------------------------------------------- the device dialog

  private button(name: string, icon: string, text: string, run: () => unknown, cls = 'ghost') {
    return html`<button type="button" class="btn ${cls}" data-hp="action" data-action=${`light-${name}`} ?disabled=${this.busy}
      @click=${() => this.leave(run)}><ha-icon icon=${icon}></ha-icon>${text}</button>`;
  }
  /** Unsaved changes go through the question of the dialog; staying there cancels the action. */
  private async leave(run: () => unknown): Promise<void> {
    if (!this.host._markerDialog || await this.rt._requestMarkerDialogClose()) await run();
    else this.host.requestUpdate();
  }
  section(id: string): TemplateResult {
    const form = this.form(id), model = this.owned(id), strip = this.strip(id), lights = isLightDevice(this.host.hass, this.device(id));
    const reason = !this.supported ? this.t('light.update_integration') : this.lamps.length ? '' : this.t('light.update_catalog');
    const offered = lights || !!model;
    const stripOnAnotherSpace = !strip && this.device(id)?.space !== this.host._space;
    const hidden = (kind: string, icon: string, name: string, unlink: () => unknown, remove: () => unknown) => html`<div class="lm-hidden" data-light-hidden=${kind}>
      <ha-icon icon=${icon}></ha-icon><span>${name}<small>${this.t('light.kept')}</small></span>
      ${this.button(`${kind}-unlink`, 'mdi:link-variant-off', this.t('light.unlink'), unlink)}
      ${this.button(`${kind}-delete`, 'mdi:delete-outline', this.t('light.delete'), remove, 'danger')}</div>`;
    return html`<div class="hpf-group light-representation" data-light-form=${form}>
      <span class="hpf-label">${this.t('light.view')}${form === 'strip' ? html` <hp-help instant .text=${this.t('led.type_note')}
        .ariaLabel=${this.t('led.type_note')}></hp-help>` : nothing}</span>
      ${segmented<Form>({ name: 'light-form', value: form, ariaLabel: this.t('light.view'), disabled: this.busy,
        options: [{ value: 'icon', label: this.t('light.icon'), icon: 'mdi:lightbulb-outline' },
          { value: 'strip', label: this.t('led.tool'), icon: 'mdi:led-strip-variant',
            disabled: stripOnAnotherSpace, describedBy: stripOnAnotherSpace ? 'light-form-strip-reason' : undefined },
          ...(offered ? [{ value: 'model' as const, label: this.t('light.model'), icon: 'mdi:ceiling-light',
            disabled: !model && !!reason, describedBy: !model && reason ? 'light-form-reason' : undefined }] : [])],
        onChange: next => void this.leave(() => this.show(id, next)) })}
      ${stripOnAnotherSpace ? html`<div id="light-form-strip-reason" class="hpf-hint">${this.t('led.draw_device_space')}</div>` : nothing}
      ${offered && !model && reason ? html`<div id="light-form-reason" class="hpf-hint">${reason}</div>` : nothing}
      ${form === 'model' && model ? html`<div class="lm-card">
        <img src=${lazyPreview(this.view.preview(model.item), false)} alt="" />
        <div class="lm-text"><b>${this.nameOf(model.item)}</b><span>${this.heightText(model.item)}</span></div>
        <div class="lm-actions">
          ${this.lamps.length ? this.button('change', 'mdi:swap-horizontal', this.t('light.change'), () => this.openPicker(id, model.item.id)) : nothing}
          ${this.button('locate', 'mdi:crosshairs-gps', this.t('light.locate'), () => this.locate(id))}
          ${this.button('unlink', 'mdi:link-variant-off', this.t('light.unlink'), () => this.unlink(id))}
        </div></div>` : nothing}
      ${model && form !== 'model' ? hidden('model', 'mdi:ceiling-light', this.nameOf(model.item), () => this.unlink(id), () => this.removeModel(id)) : nothing}
      ${strip && form !== 'strip' ? hidden('strip', 'mdi:led-strip-variant', this.t('led.tool'), () => this.dropStrip(id, true), () => this.dropStrip(id, false)) : nothing}
    </div>`;
  }
  heightText(item: DecorFurniture, size: LampSize | undefined = this.size(item)): string {
    if (!size) return '';
    const h = this.length(size.elevation), under = size.from === 'support' && this.host._decorList.find(shape => shape.id === size.support);
    return under && under.kind === 'furniture' ? this.t('light.height_support', { name: this.nameOf(under), h })
      : size.from === 'floor' ? this.t('light.height_floor') : this.t(size.from === 'user' ? 'light.height_user' : 'light.height_own', { h });
  }

  // ---------------------------------------------------------------- background editor

  /** The device row of an item: only for lamps the catalog describes, or while a link exists. */
  decorRow(item: DecorFurniture): { name?: string; settings: boolean } | undefined {
    const marker = item.light?.marker, device = this.device(marker);
    if (marker) return { name: device?.name ?? marker, settings: !!device };
    return this.supported && this.lampOf(item)?.light ? { settings: false } : undefined;
  }
  async decorAction(key: string, item: DecorFurniture): Promise<void> {
    const marker = item.light?.marker;
    if (key === 'light-link') this.linking = item.id;
    else if (key === 'light-unlink' && marker) await this.unlink(marker);
    else if (key === 'light-change' && marker) this.openPicker(marker, item.id);
    else if (key === 'light-device') { const device = this.device(marker); if (device) this.rt._openMarkerDialog(device); }
    this.host.requestUpdate();
  }

  // ---------------------------------------------------------------- pickers

  chrome(): TemplateResult { return html`${dialogPresence(this.lampPicker())}${dialogPresence(this.devicePicker())}`; }
  private stop = (event: Event) => event.stopPropagation();
  private lampPicker(): TemplateResult | typeof nothing {
    const picker = this.picker;
    if (!picker || picker.current && !picker.current()) return nothing;
    const { lamps } = this, current = picker.item ? this.owned(picker.device)?.item.symbol : '';
    return html`<hp-dialog form-shell settings-layout wide class="ui-dialog" data-kind="light-picker" .hass=${this.host.hass} flex-content icon="mdi:ceiling-light"
      .title=${this.t(picker.item ? 'light.change' : 'light.choose')} @wheel=${this.stop} @pointerdown=${this.stop} @pointermove=${this.stop} @pointerup=${this.stop}
      @pointercancel=${this.stop} @click=${this.stop} @dblclick=${this.stop} @hp-close=${() => { this.picker = null; this.host.requestUpdate(); }}>
      <div class="body lm-picker">
        ${lamps.length ? GROUPS.map(([title, mounts]) => {
          const group = lamps.filter(([, item]) => (mounts as readonly string[]).includes(item.light!.mount));
          return group.length ? html`<h4>${this.t(title)}</h4><div class="lm-grid">
            ${group.map(([symbol, item]) => html`<button type="button" data-hp="field-option" data-field="light-model" data-value=${symbol}
              class="lm-tile ${symbol === current ? 'on' : ''}" aria-pressed=${String(symbol === current)} @click=${() => void this.choose(symbol)}>
              <img src=${lazyPreview(this.view.preview(symbol))} alt="" loading="lazy" /><b>${this.title(item)}</b>
              <span>${[item.width, item.depth].map(cm => Math.round(this.host._imperial ? cm / 2.54 : cm)).join(' × ')} × ${this.length(item.height)}</span></button>`)}</div>` : nothing;
        }) : callout({ kind: 'warning', body: html`${this.t('light.update_catalog')}` })}
      </div></hp-dialog>`;
  }
  /** The lights of this space; a taken one says why. */
  private devicePicker(): TemplateResult | typeof nothing {
    const itemId = this.linking;
    if (!itemId) return nothing;
    const close = () => { this.linking = null; this.host.requestUpdate(); };
    const devices = this.host._devices.filter(device => device.space === this.host._space && !device.marker?.removed && isLightDevice(this.host.hass, device))
      .sort((a, b) => a.name.localeCompare(b.name));
    return html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" data-kind="light-device-picker" .hass=${this.host.hass} flex-content icon="mdi:link-variant"
      .title=${this.t('light.link')} @wheel=${this.stop} @pointerdown=${this.stop} @pointermove=${this.stop} @pointerup=${this.stop}
      @pointercancel=${this.stop} @click=${this.stop} @dblclick=${this.stop} @hp-close=${close}>
      <div class="body lm-list">${devices.length ? devices.map(device => {
        const taken = !!this.owned(device.id);
        return html`<button type="button" class="btn ghost" data-hp="field-option" data-field="light-device" data-value=${device.id}
          ?disabled=${taken || this.busy} @click=${() => void this.link(itemId, device)}>
          <ha-icon icon=${device.icon || 'mdi:lightbulb'}></ha-icon><span>${device.name}${taken ? html`<small>${this.t('light.taken')}</small>` : nothing}</span></button>`;
      }) : html`<div class="hpf-hint">${this.t('led.pick_empty')}</div>`}</div>
      <div class="row" slot="footer">
        <button type="button" class="btn" data-hp="action" data-action="light-new-device" @click=${() => this.newDevice(itemId)}>
          <ha-icon icon="mdi:plus-box-outline"></ha-icon>${this.t('led.pick_new')}</button>
        <span class="spacer"></span>
        <button type="button" class="btn ghost" data-hp="action" data-action="light-cancel" @click=${close}>${this.t('led.cancel')}</button>
      </div></hp-dialog>`;
  }

  // ---------------------------------------------------------------- Devices editor: the model is the handle

  draft(item: DecorFurniture): DecorFurniture { return this.drag?.id === item.id ? this.drag.next : item; }
  menu(event: MouseEvent, device: DevItem) { this.rt.deviceCopy?.open(event, device); }
  frame(device: DevItem, item: DecorFurniture) {
    const { cx, cy, w, h, angle } = this.view.box(item), per = this.view.perUnit, pad = 5 / per;
    const fw = Math.max(w, 14 / per) + 2 * pad, fh = Math.max(h, 14 / per) + 2 * pad, arm = 26 / per;
    const text = this.heightText(item), wide = (text.length * 6.6 + 18) / per;
    const turn = angle * Math.PI / 180, low = Math.abs(fw * Math.sin(turn)) / 2 + Math.abs(fh * Math.cos(turn)) / 2;
    return svg`<g class="lamp-frame">
      <g transform=${`translate(${cx} ${cy}) rotate(${angle})`}>
        <rect class="lamp-frame-ink" x=${-fw / 2} y=${-fh / 2} width=${fw} height=${fh} rx=${4 / per} stroke-width=${2 / per} pointer-events="none"></rect>
        <line class="lamp-frame-ink" x1="0" y1=${-fh / 2} x2="0" y2=${-fh / 2 - arm} stroke-width=${1.5 / per}></line>
        <circle class="lamp-frame-ink knob" cx="0" cy=${-fh / 2 - arm} r=${7 / per} stroke-width=${2 / per} pointer-events="none"></circle>
        <circle data-hp="lamp-turn" cx="0" cy=${-fh / 2 - arm} r=${TOUCH / 2 / per} fill="transparent" style="cursor:grab;touch-action:none"
          @pointerdown=${(event: PointerEvent) => this.start(event, 'turn', device)} @pointermove=${this.move} @pointerup=${this.up}
          @pointercancel=${this.cancel} @lostpointercapture=${this.cancel} @click=${this.stop}></circle>
      </g>
      ${text ? svg`<g transform=${`translate(${cx} ${cy}) rotate(${-this.host._rotation}) translate(0 ${low + 16 / per})`} pointer-events="none">
        <rect class="lamp-height-plate" x=${-wide / 2} y=${-10 / per} width=${wide} height=${20 / per} rx=${10 / per} stroke-width=${1 / per}></rect>
        <text class="lamp-height" text-anchor="middle" y=${4 / per} font-size=${12 / per}>${text}</text></g>` : nothing}
    </g>`;
  }
  down = (event: PointerEvent) => {
    const device = this.view.nearest(event);
    if (device) this.start(event, 'move', device);
  };
  private start(event: PointerEvent, mode: Drag['mode'], device: DevItem) {
    if (event.button === 2) { event.stopPropagation(); return; } // the context-menu press is not a pan
    const item = this.shown(device.id);
    if (event.button || this.busy || this.drag || !item) return;
    // A finger on an unselected lamp still pans the plan; the tap selects it.
    if (event.pointerType === 'touch' && this.host._selId !== device.id) return;
    event.stopPropagation();
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    if (this.host._selId !== device.id && this.rt.properties?.selectDevice(device) === false) return;
    this.drag = { id: item.id, device: device.id, pointer: event.pointerId, mode, from: this.rt._svgPoint(event), orig: item, next: item, moved: false };
  }
  move = (event: PointerEvent) => {
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId || drag.saving) return;
    event.stopPropagation();
    const [px, py] = this.rt._svgPoint(event), { cx, cy, h, angle } = this.view.box(drag.orig);
    if (!drag.moved && Math.hypot(px - drag.from[0], py - drag.from[1]) * this.view.perUnit < DRAG_PX) return;
    drag.moved = true;
    if (drag.mode === 'turn') {
      const step = event.shiftKey ? 1 : 15, raw = Math.atan2(py - cy, px - cx) * 180 / Math.PI + 90;
      drag.next = { ...drag.orig, angle: (Math.round(raw / step) * step % 360 + 360) % 360 };
    } else {
      const x = cx + px - drag.from[0], y = cy + py - drag.from[1], turn = angle * Math.PI / 180;
      const wall = event.shiftKey || this.lampOf(drag.orig)?.light?.mount !== 'wall' ? null
        : snapFurnitureToWall(x, y, h, furnitureWallSurfacesFor(this.host as never), WALL_SNAP_REACH_CM * RENDER_UNITS_PER_CM, 0,
          [x, y], [-Math.sin(turn), Math.cos(turn)], [cx, cy]);
      drag.next = { ...drag.orig, x: clampCanvasN((wall?.cx ?? x) / NORM_W - drag.orig.w / 2),
        y: clampCanvasN((wall?.cy ?? y) / this.host._decorH - drag.orig.h / 2), ...(wall ? { angle: wall.angle } : {}) };
    }
    this.host.requestUpdate();
  };
  up = async (event: PointerEvent) => {
    const { drag } = this;
    if (!drag || drag.pointer !== event.pointerId || drag.saving) return;
    event.stopPropagation();
    drag.saving = true;
    const { x, y, angle } = drag.next;
    if (drag.moved) await this.write(this.t('light.history_move'), this.host._space, space => {
      for (const item of space.decor!) if (item.id === drag.id && item.kind === 'furniture') {
        item.x = x; item.y = y;
        if (angle) item.angle = angle; else delete item.angle;
      }
    });
    if (this.drag === drag) this.drag = null;
    this.host.requestUpdate();
  };
  cancel = (event?: PointerEvent) => {
    if (!this.drag || this.drag.saving || event && this.drag.pointer !== event.pointerId) return;
    this.drag = null;
    this.host.requestUpdate();
  };
  key(): unknown[] { return [this.drag?.next, this.busy]; }
}

export const createLightModelEditor = (host: unknown, view: LightModelView) => new LightModelEditor(host as LightEditorHost, view);
