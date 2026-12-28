import { html, nothing, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import '../hp-color-opacity';
import { propertiesT, type PropertiesString } from '../editors/properties/strings';
import type { langOf } from '../i18n';
import { emptySketch } from '../editors/properties/empty-sketch';
import { jsonValueEqual } from '../json-value-equal';
import type { OpeningPart, SurfaceFinish } from '../surface-finish';
import { canSetGloss, defaultFinish, FINISH_MATERIALS, materialsFor, resolveFinish, TILE_SIZES,
  type BuiltInMaterial, type FinishMaterial, type FinishRole } from './catalog';
import { findFinish, SurfaceFinishDraft, type FinishAddress, type FinishChange, type FinishSpace } from './draft';
import type { SurfaceSelection } from './picking';
import type { SurfaceMaps } from '../furniture-patterns';
import { paintObjectColor, type PaintObjectCollection } from './object-color';
import { drawFinishTile } from './texture';

const materials = ['paint', 'plaster', 'wallpaper', 'tile', 'wood', 'brick', 'stone', 'concrete', 'metal', 'carpet', 'image'] as const;
const en = {
  title: 'Paint', help: 'Select a surface or object on the plan.', unavailable: '3D is unavailable.',
  incompatible: 'Update the Houseplan integration to edit finishes.', inherit: 'Use space settings',
  color: 'Color', pattern: 'Pattern', gloss: 'Sheen', matte: 'Matte', satin: 'Satin', shiny: 'Gloss',
  angle: 'Rotation', offsetX: 'Horizontal offset', offsetY: 'Vertical offset', width: 'Width', height: 'Height',
  scale: 'Scale', joint: 'Joint width (mm)', jointColor: 'Joint color', layout: 'Layout',
  grid: 'Straight', half: 'Staggered', image: 'Image', fit: 'Fit', tile: 'Tile', cover: 'Fill', contain: 'Fit', stretch: 'Stretch',
  missing: 'Image unavailable', unsupportedImage: 'Image exceeds the gallery limit', upload: 'Upload image',
  leave: 'Save the changes to this surface?', discard: 'Discard changes', stay: 'Keep editing', close: 'Close editor',
  save: 'Save', cancel: 'Cancel', error: 'Could not save the finish.', conflict: 'The plan changed in another session.',
  reload: 'Discard draft and reload plan', unpaintable: 'This model has no editable colors.',
  floor: 'Floor', wall: 'Wall', column: 'Column', opening: 'Opening', object: 'Object', frame: 'Frame',
  leaf_a: 'Leaf, side A', leaf_b: 'Leaf, side B', sill: 'Sill', reveal: 'Reveals',
  facade: 'Paint the whole facade', wholeRoom: 'Paint all walls in this room', matchingOpenings: 'Apply to matching openings',
  mixed: 'Mixed finishes', replacements: 'Existing finishes to replace',
  materialNames: ['Paint', 'Plaster', 'Wallpaper', 'Tile', 'Wood', 'Brick', 'Stone', 'Concrete', 'Metal', 'Carpet', 'Custom image'],
} as const;
type Copy = { [K in keyof typeof en]: K extends 'materialNames' ? readonly string[] : string };
const ru: Copy = {
  title: 'Покраска', help: 'Выберите поверхность или предмет на плане.', unavailable: '3D недоступно.',
  incompatible: 'Обновите интеграцию Houseplan, чтобы редактировать отделку.', inherit: 'Как в настройках пространства',
  color: 'Цвет', pattern: 'Рисунок', gloss: 'Блеск', matte: 'Матовый', satin: 'Полуматовый', shiny: 'Глянцевый',
  angle: 'Поворот', offsetX: 'Сдвиг по горизонтали', offsetY: 'Сдвиг по вертикали', width: 'Ширина', height: 'Высота',
  scale: 'Масштаб', joint: 'Ширина шва (мм)', jointColor: 'Цвет шва', layout: 'Раскладка',
  grid: 'Ровная', half: 'Со смещением', image: 'Изображение', fit: 'Размещение', tile: 'Замостить',
  cover: 'Заполнить', contain: 'Вписать', stretch: 'Растянуть', missing: 'Изображение недоступно',
  unsupportedImage: 'Изображение превышает лимит галереи', upload: 'Загрузить изображение',
  leave: 'Сохранить правки этой поверхности?', discard: 'Не сохранять', stay: 'Остаться', close: 'Закрыть редактор',
  save: 'Сохранить', cancel: 'Отмена', error: 'Не удалось сохранить отделку.', conflict: 'План изменился в другом сеансе.',
  reload: 'Отбросить черновик и загрузить план', unpaintable: 'У этой модели нельзя поменять цвет.',
  floor: 'Пол', wall: 'Стена', column: 'Колонна', opening: 'Проём', object: 'Предмет', frame: 'Рама или коробка',
  leaf_a: 'Полотно, сторона А', leaf_b: 'Полотно, сторона Б', sill: 'Подоконник', reveal: 'Откосы',
  facade: 'Покрасить весь фасад', wholeRoom: 'Покрасить все стены в комнате', matchingOpenings: 'Применить к таким же проёмам',
  mixed: 'Разная отделка', replacements: 'Будет заменена отделка',
  materialNames: ['Краска', 'Штукатурка', 'Обои', 'Плитка', 'Дерево', 'Кирпич', 'Камень', 'Бетон', 'Металл', 'Ковролин', 'Своё изображение'],
};

const locales: Record<string, Copy> = { en, ru };
export function paintCopy(language: string): Copy { return locales[language] ?? en; }

export interface PaintSection {
  address: FinishAddress;
  label?: OpeningPart;
  colorOnly?: { label: PropertiesString; original: string };
  role: FinishRole;
  same: readonly FinishAddress[];
  group?: readonly FinishAddress[];
}
export interface PaintTarget {
  selection: SurfaceSelection;
  sections: readonly PaintSection[];
  groupLabel?: 'facade' | 'wholeRoom' | 'matchingOpenings';
  title?: string;
}
export interface PaintEditorPort {
  language(): string;
  units(): { factor: number; label: string };
  baseline(): { space: FinishSpace; revision: number; scope: string } | undefined;
  save(scope: string, revision: number, edits: readonly FinishChange[]): Promise<void>;
  reload(): Promise<void>;
  selectTarget(selection: SurfaceSelection): PaintTarget;
  images(): readonly { id: string; label: string; url: string; allowed: boolean }[];
  upload(file: File): Promise<string>;
  enabled(): boolean;
  failure(): string | undefined;
  close(): void;
  undo(): void;
  redo(): void;
  history(): { undo?: string; redo?: string };
  changed(): void;
}

const addressKey = (address: FinishAddress) => address.kind === 'wall'
  ? JSON.stringify([address.kind, address.edge.kind, address.edge.id, address.face])
  : address.kind === 'object' ? JSON.stringify([address.kind, address.id, address.collection, address.part])
  : JSON.stringify([address.kind, address.id, address.kind === 'opening' ? address.part : '']);

export class PaintEditor {
  private target?: PaintTarget;
  private baseline?: ReturnType<PaintEditorPort['baseline']>;
  private draft?: SurfaceFinishDraft;
  private readonly alternates = new Map<string, SurfaceFinish>();
  private group = false;
  private section = 0;
  private pending?: () => void;
  private saving = false;
  private conflict = false;
  private error = '';
  private galleryPart?: PaintSection;
  private readonly previews = new Map<BuiltInMaterial, string>();
  private preview = new Map<string, FinishChange>();

  constructor(private readonly host: PaintEditorPort) {}

  get busy() { return this.saving; }
  get dirty() { return !!this.draft?.dirty; }

  private related(address: FinishAddress): readonly FinishAddress[] {
    const section = this.target?.sections.find(item => addressKey(item.address) === addressKey(address));
    return section ? [...section.same, ...(this.group ? section.group ?? [] : [])] : [];
  }

  stepHistory(direction: 'undo' | 'redo'): void {
    this.beforeLeave(() => {
      this.abandon();
      this.host[direction]();
    });
  }

  private edits(): FinishChange[] { return this.draft?.edits(address => this.related(address)) ?? []; }

  private change(): void {
    this.preview = new Map(this.edits().map(row => [addressKey(row.address), row]));
    this.host.changed();
  }

  visual(address: FinishAddress, saved?: SurfaceFinish): SurfaceFinish | undefined {
    const edit = this.preview.get(addressKey(address));
    return edit ? edit.after : saved;
  }

  objectVisual<T extends SurfaceMaps & { id: string }>(record: T, collection: PaintObjectCollection): T {
    let candidate = record;
    for (const change of this.preview.values()) {
      const address = change.address;
      if (address.kind === 'object' && address.collection === collection && address.id === record.id)
        candidate = paintObjectColor(candidate, collection, address.part, change.after);
    }
    return candidate;
  }

  private open(selection?: SurfaceSelection): void {
    this.target = selection && this.host.selectTarget(selection);
    this.baseline = this.host.baseline();
    this.draft = this.target && this.baseline && new SurfaceFinishDraft(this.baseline.space);
    this.group = false;
    this.section = 0;
    this.error = '';
    this.conflict = false;
    this.galleryPart = undefined;
    this.alternates.clear();
    this.change();
  }

  pick(selection?: SurfaceSelection): void {
    const same = jsonValueEqual(selection ?? null, this.target?.selection ?? null);
    this.beforeLeave(() => this.open(same ? undefined : selection));
  }

  beforeLeave(action: () => void): void {
    if (this.saving) return;
    if (this.draft?.dirty) {
      this.pending = action;
      this.host.changed();
      return;
    }
    action();
  }

  cancel(): void {
    this.pending = undefined;
    this.open(this.target?.selection);
  }

  abandon(): void {
    this.pending = undefined;
    this.open();
  }

  private set(section: PaintSection, finish?: SurfaceFinish): void {
    if (!this.host.enabled() || this.host.failure()) return;
    const mixed = this.baseline && this.related(section.address).some(peer =>
      !jsonValueEqual(findFinish(this.baseline!.space, peer) ?? null, finish ?? null));
    this.draft?.set(section.address, finish, !!mixed);
    if (!this.conflict) this.error = '';
    this.change();
  }

  private async commit(): Promise<void> {
    const edits = this.edits(), baseline = this.baseline;
    if (!edits.length || !baseline || this.saving || this.conflict || !this.host.enabled() || this.host.failure()) return;
    this.saving = true;
    this.host.changed();
    try {
      await this.host.save(baseline.scope, baseline.revision, edits);
      const next = this.pending;
      this.pending = undefined;
      this.open(this.target?.selection);
      next?.();
    } catch (error) {
      this.conflict = (error as { code?: string })?.code === 'conflict';
      this.pending = undefined;
      this.error = this.conflict ? '' : error instanceof Error ? error.message : '';
    } finally {
      this.saving = false;
      this.change();
    }
  }

  private async reload(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    try {
      await this.host.reload();
      this.open();
    } catch (error) {
      this.error = error instanceof Error ? error.message : '';
    } finally {
      this.saving = false;
      this.host.changed();
    }
  }

  private setMaterial(section: PaintSection, material?: FinishMaterial): void {
    const current = this.draft?.get(section.address);
    const key = addressKey(section.address);
    if (current) this.alternates.set(JSON.stringify([key, current.material]), current);
    if (material === 'image') {
      this.galleryPart = section;
      this.host.changed();
      return;
    }
    this.galleryPart = undefined;
    const former = material && this.alternates.get(JSON.stringify([key, material]));
    this.set(section, former || (material ? defaultFinish(material, current?.color) : undefined));
  }

  private previewOf(material: BuiltInMaterial): string {
    const found = this.previews.get(material);
    if (found) return found;
    const tile = drawFinishTile(document, resolveFinish(defaultFinish(material))!, undefined, 64).toDataURL();
    this.previews.set(material, tile);
    return tile;
  }

  private color(label: string, value: string, update: (value: string) => void): TemplateResult {
    return html`<hp-color-opacity .label=${label} .color=${value} .opacity=${1} .showOpacity=${false}
      @hp-color-opacity-change=${(event: CustomEvent<{ color: string }>) => update(event.detail.color)}></hp-color-opacity>`;
  }

  private number(label: string, value: number, minimum: number, maximum: number, update: (value: number) => void,
    step = 1): TemplateResult {
    return html`<label class="hp-prop-field">${label}<input type="number" .value=${String(Number(value.toFixed(2)))}
      min=${minimum} max=${maximum} step=${step} @change=${(event: Event) => {
        const input = event.target as HTMLInputElement;
        if (input.value && Number.isFinite(input.valueAsNumber)) update(Math.max(minimum, Math.min(maximum, input.valueAsNumber)));
      }}></label>`;
  }

  private fields(section: PaintSection, text: Copy): TemplateResult {
    const raw = this.draft?.get(section.address);
    if (section.colorOnly) return html`
      ${this.color(text.color, raw?.color ?? section.colorOnly.original, color => this.set(section, { material: 'paint', color }))}
      <button type="button" class="btn ghost" @click=${() => this.set(section)}>
        ${this.host.language() === 'ru' ? 'Вернуть исходный' : 'Restore original'}
      </button>`;
    const finish = resolveFinish(raw);
    const image = finish?.image;
    const key = finish?.material;
    const count = this.host.units();
    const update = (patch: Partial<SurfaceFinish>) => this.set(section, { ...(finish ?? defaultFinish('paint')), ...patch });
    const dimensions = finish?.cell_cm ?? [60, 60];
    const shift = finish?.offset_cm ?? [0, 0];
    const layout = finish?.layout ?? 'grid';
    const choices = key && key !== 'image' ? FINISH_MATERIALS[key] : undefined;
    const customImage = (id: string) => {
      const current = this.draft?.get(section.address);
      const source = current?.material === 'image' ? current : defaultFinish('image');
      this.galleryPart = undefined;
      this.set(section, { ...source, image: { asset_id: id, fit: source.image?.fit ?? 'tile' } });
    };
    return html`
      <div class="hp-prop-fields">
        <button type="button" class="btn ghost" aria-pressed=${!raw} @click=${() => this.setMaterial(section)}>${text.inherit}</button>
        ${materialsFor(section.role).map(material => html`
          <button type="button" class="btn ghost" aria-pressed=${key === material} data-hp-material=${material}
            @click=${() => this.setMaterial(section, material)}>
            ${material !== 'image' ? html`<span aria-hidden="true" style=${styleMap({
              display: 'block', height: '30px', backgroundImage: "url('" + this.previewOf(material) + "')",
            })}></span>` : nothing}
            ${text.materialNames[materials.indexOf(material)]}
          </button>`)}
      </div>
      ${this.galleryPart === section ? html`
        <div class="hp-prop-fields">
          ${this.host.images().map(item => html`<button type="button" class="btn ghost" ?disabled=${!item.allowed}
            title=${item.allowed ? item.label : text.unsupportedImage} @click=${() => customImage(item.id)}>
            <img alt="" src=${item.url} width="50" height="34" loading="lazy"> ${item.label}</button>`)}
          <label class="hp-prop-field wide">${text.upload}<input type="file" accept="image/*" @change=${async (event: Event) => {
            const file = (event.target as HTMLInputElement).files?.[0];
            if (!file) return;
            try {
              const id = await this.host.upload(file);
              if (this.galleryPart === section) customImage(id);
            } catch (error) {
              this.error = error instanceof Error ? error.message : text.unsupportedImage;
              this.host.changed();
            }
          }}></label>
        </div>` : nothing}
      ${!image ? html`
        ${this.color(text.color, finish?.color ?? '#e8e4de', color => update({ color }))}
        ${choices?.colors.map(color => html`<button type="button" class="btn ghost" aria-label=${color}
          style=${styleMap({ background: color, minWidth: '26px', minHeight: '26px' })}
          @click=${() => update({ color })}></button>`)}
      ` : nothing}
      ${image && !this.host.images().some(item => item.id === image.asset_id) ? html`<p>${text.missing}</p>` : nothing}
      <div class="hp-prop-fields">
        ${choices && choices.variants.length > 1 ? html`<label class="hp-prop-field">${text.pattern}
          <select .value=${finish?.variant ?? ''} @change=${(event: Event) => update({ variant: (event.target as HTMLSelectElement).value })}>
            ${choices.variants.map(item => html`<option value=${item}>${item}</option>`)}
          </select></label>` : nothing}
        ${finish && canSetGloss(finish) ? html`<label class="hp-prop-field">${text.gloss}
          <select .value=${finish.gloss ?? 'matte'} @change=${(event: Event) =>
            update({ gloss: (event.target as HTMLSelectElement).value as SurfaceFinish['gloss'] })}>
            <option value="matte">${text.matte}</option><option value="satin">${text.satin}</option><option value="gloss">${text.shiny}</option>
          </select></label>` : nothing}
        ${image && ['wall', 'floor', 'leaf'].includes(section.role) ? html`<label class="hp-prop-field">${text.fit}
          <select .value=${image.fit ?? 'tile'} @change=${(event: Event) =>
            update({ image: { ...image, fit: (event.target as HTMLSelectElement).value as NonNullable<SurfaceFinish['image']>['fit'] } })}>
            ${(['cover', 'contain', 'stretch', 'tile'] as const).map(fit => html`<option value=${fit}>${text[fit]}</option>`)}
          </select></label>` : nothing}
        ${finish && key !== 'paint' && (!image || image.fit === 'tile') ? html`
          ${this.number(text.angle + ' (°)', finish.angle ?? 0, 0, 359, angle => update({ angle }))}
          ${this.number(text.offsetX + ' (' + count.label + ')', shift[0] / count.factor,
            -2400 / count.factor, 2400 / count.factor, value => update({ offset_cm: [value * count.factor, shift[1]] }), .1)}
          ${this.number(text.offsetY + ' (' + count.label + ')', shift[1] / count.factor,
            -2400 / count.factor, 2400 / count.factor, value => update({ offset_cm: [shift[0], value * count.factor] }), .1)}
          ${key === 'brick' || key === 'tile' || key === 'image' ? html`
            ${this.number(text.width + ' (' + count.label + ')', dimensions[0] / count.factor,
              1 / count.factor, 600 / count.factor, value => update({ cell_cm: [value * count.factor, dimensions[1]] }), .1)}
            ${finish.variant !== 'hexagon' ? this.number(text.height + ' (' + count.label + ')', dimensions[1] / count.factor,
              1 / count.factor, 600 / count.factor, value => update({ cell_cm: [dimensions[0], value * count.factor] }), .1) : nothing}
          ` : this.number(text.scale + ' (%)', (finish.scale ?? 1) * 100, 25, 400, value => update({ scale: value / 100 }))}
          ${key === 'tile' ? html`<div class="hp-prop-field wide">${TILE_SIZES.map(size =>
            html`<button type="button" class="btn ghost" @click=${() => update({ cell_cm: [...size] })}>${size
              .map(cm => Number((cm / count.factor).toFixed(2))).join(' × ')}</button>`)}</div>
            <label class="hp-prop-field">${text.layout}<select .value=${layout} @change=${(event: Event) =>
              update({ layout: (event.target as HTMLSelectElement).value as 'grid' | 'half' })}>
              <option value="grid">${text.grid}</option><option value="half">${text.half}</option>
            </select></label>` : nothing}
          ${key === 'tile' || key === 'brick' ? html`
            ${this.number(text.joint, finish.joint?.mm ?? 2, 0, 50, mm => update({ joint: { ...finish.joint, mm } }), .1)}
            ${this.color(text.jointColor, finish.joint?.color ?? '#d0d0cc', color => update({ joint: { ...finish.joint, color } }))}`
            : nothing}
        ` : nothing}
      </div>`;
  }

  render(compact: boolean): TemplateResult {
    const text = paintCopy(this.host.language());
    const sections = this.target?.sections ?? [];
    const inaccessible = !this.host.enabled() || this.host.failure();
    const hasDraft = this.dirty;
    const history = this.host.history();
    const edits = this.edits();
    const replacements = [...new Set(edits.filter(row => row.before).map(row => addressKey(row.address)))].length;
    return html`<aside class="hp-properties" data-hp="paint-panel" ?data-compact=${compact} aria-label=${text.title}>
      <header class="hp-prop-head">
        <div class="hp-prop-name"><div class="hp-prop-title">${this.target?.title ?? (this.target ? text[this.target.selection.kind] : text.title)}</div></div>
        <button type="button" class="btn ghost hp-prop-action" aria-label=${history.undo || 'Undo'} ?disabled=${!history.undo || this.saving}
          @click=${() => this.stepHistory('undo')}><ha-icon icon="mdi:undo-variant"></ha-icon></button>
        <button type="button" class="btn ghost hp-prop-action" aria-label=${history.redo || 'Redo'} ?disabled=${!history.redo || this.saving}
          @click=${() => this.stepHistory('redo')}><ha-icon icon="mdi:redo-variant"></ha-icon></button>
        <button type="button" class="btn ghost hp-prop-action" aria-label=${text.close}
          @click=${() => this.beforeLeave(() => this.host.close())}><ha-icon icon="mdi:close"></ha-icon></button>
      </header>
      <div class="hp-prop-scroll" ?data-empty=${!this.target || !!inaccessible} ?inert=${this.saving}>
        ${inaccessible ? html`<p class="hp-prop-group" role="status">${this.host.enabled() ? text.unavailable + ' ' + this.host.failure() : text.incompatible}</p>`
          : !this.target ? html`<p class="hp-prop-group">${text.help}</p>${emptySketch('paint')}`
          : !sections.length ? html`<p class="hp-prop-group">${text.unpaintable}</p>`
          : sections.map((section, index) => {
            const label = section.colorOnly ? propertiesT(this.host.language() as ReturnType<typeof langOf>, section.colorOnly.label)
              : section.label && text[section.label];
            const active = !label || index === this.section;
            const mixed = this.baseline && section.same.some(address =>
              !jsonValueEqual(findFinish(this.baseline!.space, address) ?? null, findFinish(this.baseline!.space, section.address) ?? null));
            return html`<section class="hp-prop-group">
              ${label ? html`<button type="button" class="hp-prop-group-title" aria-expanded=${active}
                @click=${() => { this.section = index; this.host.changed(); }}>${label}</button>` : nothing}
              ${mixed && active ? html`<p>${text.mixed}</p>` : nothing}
              ${active ? this.fields(section, text) : nothing}
            </section>`;
          })}
      </div>
      ${hasDraft && !inaccessible ? html`<footer class="hp-prop-foot">
        ${this.target?.groupLabel ? html`<label><input type="checkbox" .checked=${this.group}
          @change=${(event: Event) => { this.group = (event.target as HTMLInputElement).checked; this.change(); }}>
          ${text[this.target.groupLabel]}</label>${this.group && replacements ? html`<p>${text.replacements} ${replacements}</p>` : nothing}` : nothing}
        ${this.pending ? html`<p role="status">${text.leave}</p>` : nothing}
        ${this.conflict ? html`<p role="alert">${text.conflict}</p>
          <button type="button" class="btn ghost" @click=${() => void this.reload()}>${text.reload}</button>`
          : this.error ? html`<p role="alert">${text.error} ${this.error}</p>` : nothing}
        <button type="button" class="btn on" ?disabled=${this.saving || this.conflict} @click=${() => void this.commit()}>${text.save}</button>
        ${this.pending ? html`<button type="button" class="btn ghost" @click=${() => {
          const then = this.pending;
          this.abandon();
          then?.();
        }}>${text.discard}</button><button type="button" class="btn ghost" @click=${() => {
          this.pending = undefined;
          this.host.changed();
        }}>${text.stay}</button>`
          : html`<button type="button" class="btn ghost" ?disabled=${this.saving} @click=${() => this.cancel()}>${text.cancel}</button>`}
      </footer>` : nothing}
    </aside>`;
  }
}
