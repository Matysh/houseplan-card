import { captureToast } from './toast-presentation';
import { lazyPreview } from './editors/lazy-preview';
import { captureWriteAuthority } from './config-write-context';
import { html, nothing, svg, type TemplateResult } from 'lit';
import { guard } from 'lit/directives/guard.js';

import { classifyPlanFile } from './backdrop-pick';
import {
  adoptDecorAssets, initialDecorImageCm, type DecorAsset,
} from './decor-assets';
import {
  FURNITURE_GROUPS, furnitureOfGroup, type FurnitureSymbol,
  furnitureSignedFieldCm, furnitureSignedFieldValue, type FurnitureGroup, type FurnitureGraphic,
} from './furniture';
import { GENERATED_FURNITURE_MENU } from './furniture-menu-art.generated';
import { CATALOG_FURNITURE_MENU } from './furniture-catalog-menu';
import { furniturePaletteGraphic } from './furniture-palette-art';
import { createFurnitureLibrary, furnitureRoom, libraryText, type LibraryRoom, type LibraryItem } from './furniture-library';
import { librarySelect } from './furniture-library-select';
import { catalogSections } from './furniture-catalog-outlines';
import { canonicalFurnitureId } from './furniture-id';
import type { HouseplanEditorHostPort } from './houseplan-editor-runtime';
import { langOf, type I18nKey } from './i18n';
import { toolsT, type ToolsI18nKey } from './i18n/tools';
import { CANVAS_LIMIT, NORM_W, clampCanvasN } from './space-geometry';
import type { DecorShape } from './editors/decor/types';
import { renderLengthFromCm } from './physical-coordinates';
import { ensureSettingsDialogStyles } from './editors/settings-styles';
import { toggleRow, helpLabel, unitInput } from './editors/form-kit';
import { settingsCopy } from './editors/settings-copy';
import { furnitureHeightBounds, furnitureHeightDraftInvalid, sceneHeightDraftInvalid, sceneHeightInput, sceneHeightText, type FurnitureHeightDraft } from './editors/scene-height-input';
import { ceilingLampElevation, furnitureVerticalSize } from './furniture-height';
import { isoWallSectionHeightCm } from './iso-projection';
import { propertiesT } from './editors/properties/strings';
import { isTelevision, TV_DIAGONALS, tvDiagonalChoices, tvHeightCm, tvWidthCm } from './tv-size';
import { finishFields } from './editors/finish-fields';
import { isRailingSide, railingSides } from './stair-railing-options';
import type { StairRailing } from './stairs';

export interface FurniturePaletteSelection {
  symbol: string;
  w: number;
  h: number;
  railing?: StairRailing;
  flip_h?: boolean;
}

export interface DecorShapeDialog {
  id: string;
  kind: 'line' | 'rect' | 'ellipse' | 'furniture' | 'image';
  color: string;
  opacity: number;
  widthCm: number;
  lineStyle?: 'solid' | 'dashed';
  fill?: boolean;
  fillColor?: string;
  fillOpacity?: number;
  lengthCm?: number;
  sizeWCm?: number;
  sizeHCm?: number;
  angle: string;
  symbol?: string;
  railing?: StairRailing;
  materialColors?: Record<string, string>;
  materialPatterns?: Record<string, string>;
  materialModes?: Record<string, string>;
  furnitureHeightCm?: number;
  furnitureElevationCm?: number;
  furnitureHeightInput?: FurnitureHeightDraft;
  assetId?: string;
  sizeWField?: string;
  sizeHField?: string;
  flipH?: boolean;
  flipV?: boolean;
}

interface DecorImageEditorHooks<Snapshot> {
  decorSnap: (raw: number[], pointerType?: string) => number[];
  raiseOnSupport: (shape: DecorShape) => DecorShape;
  geometrySnapshot: () => Snapshot;
  clearFurniturePreview: () => void;
  recordGeometry: (name: string, before: Snapshot) => void;
  saveConfig: () => void;
  saveShape: () => void;
  setGuardReplace: (replace: boolean | null) => void;
  furnShiftDetach: () => void;
  furnPick: (symbol: string) => void;
  furnFieldValue: (cm: number) => number;
  furnFieldToCm: (value: number) => number;
}

/**
 * Asset lifecycle and the two large decor palettes live outside the editor
 * runtime core. The runtime owns orchestration; this controller owns the
 * self-contained image/furniture UI introduced by #51.
 */
export class DecorImageEditor<Snapshot> {
  public constructor(
    private readonly host: HouseplanEditorHostPort,
    private readonly hooks: DecorImageEditorHooks<Snapshot>,
  ) {}

  /** #780: furniture names live in the lazy `tools` dictionary. */
  private _tool(key: ToolsI18nKey, vars?: Record<string, string | number>): string {
    return toolsT(langOf(this.host._presentation, this.host._config?.language), key, vars);
  }

  public place(raw: number[], pointerType = 'mouse'): void {
    const asset = this.host._decorImagePalette;
    const sp = this.host._curSpaceCfg;
    if (!asset || !sp || !this.host._canEdit) return;
    const at = this.hooks.decorSnap(raw, pointerType);
    const model = asset.modelPlacement;
    const size = model ? { w: model.widthCm, h: model.depthCm } : initialDecorImageCm(asset.width, asset.height);
    const w = renderLengthFromCm(size.w) / NORM_W;
    const h = renderLengthFromCm(size.h)
      / this.host._decorH;
    const id = 'di' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const before = this.hooks.geometrySnapshot();
    const box = {
      id, asset_id: asset.asset_id,
      x: clampCanvasN(at[0] / NORM_W - w / 2),
      y: clampCanvasN(at[1] / this.host._decorH - h / 2),
      w, h,
    };
    sp.decor = [...this.host._decorList, model
      ? this.hooks.raiseOnSupport({ ...box, kind: 'model3d', name: asset.name, height_cm: model.heightCm, elevation_cm: 0 })
      : { ...box, kind: 'image', opacity: 1 }];
    this.host._decorSel = id;
    this.host._decorTool = 'select';
    this.host._decorImagePalette = null;
    this.hooks.clearFurniturePreview();
    this.hooks.recordGeometry(this.host._t('history.decor_add'), before);
    this.hooks.saveConfig();
    this.host.requestUpdate();
  }

  public renderPlacementPreview(): TemplateResult | typeof nothing {
    const input = this.host._furnPreviewInput;
    const asset = this.host._decorImagePalette;
    if (!input || !asset || this.host._mode !== 'decor'
        || this.host._decorTool !== 'image' || !this.host._pointerModality.hoverEnabled) {
      return nothing;
    }
    const at = this.hooks.decorSnap(input.raw, 'mouse');
    const model = asset.modelPlacement;
    const cm = model ? { w: model.widthCm, h: model.depthCm } : initialDecorImageCm(asset.width, asset.height);
    const w = renderLengthFromCm(cm.w) / NORM_W;
    const h = renderLengthFromCm(cm.h)
      / this.host._decorH;
    const preview = this.host._signer.previewImage(this.host.planHost, asset.url);
    return svg`<image class="decor-image-placement-preview" href=${lazyPreview(preview, false)}
      x=${at[0] - w * NORM_W / 2} y=${at[1] - h * this.host._decorH / 2}
      width=${w * NORM_W} height=${h * this.host._decorH}
      opacity="0.65" preserveAspectRatio="none" pointer-events="none"></image>`;
  }

  public renderMissing(
    shape: Extract<DecorShape, { kind: 'image' }>, cls: string, transform: string,
    x: number, y: number, w: number, h: number,
    down: (event: PointerEvent) => void, dbl: (event: MouseEvent) => void,
  ): TemplateResult {
    const cx = x + w / 2;
    const cy = y + h / 2;
    return svg`<g class="${cls} dimage-missing"
      data-hp="decor" data-id=${shape.id} data-kind="image" transform=${transform}
      @pointerdown=${down} @dblclick=${dbl}>
      <title>${this.host._t('decor.image_unavailable')}</title>
      <rect x=${x} y=${y} width=${w} height=${h}></rect>
      <path d=${`M${x} ${y}L${x + w} ${y + h}M${x + w} ${y}L${x} ${y + h}`}></path>
      <text class="dimage-missing-label" x=${cx} y=${cy}
        fill="var(--primary-text-color, #333)" stroke="var(--card-background-color, #fff)"
        stroke-width="2" paint-order="stroke" pointer-events="none"
        font-size=${Math.min(18, h * 0.25)} text-anchor="middle" dominant-baseline="middle"
        textLength=${Math.max(1, Math.min(w * 0.8, 160))}
        lengthAdjust="spacingAndGlyphs">${this.host._t('decor.image_unavailable')}</text>
    </g>`;
  }

  public async uploadFromInput(ev: Event, replaceSelection = false): Promise<void> {
    if (!this.host.planHost.capabilities.decorAssets) return;
    const showToast = captureToast(this.host);
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.host._decorAssetBusy) return;
    let classified: Awaited<ReturnType<typeof classifyPlanFile>>;
    try {
      classified = await classifyPlanFile(file, 2 * 1024 * 1024);
    } catch {
      showToast(this.host._t('backup.error.invalid_image'), 'backup.error.invalid_image');
      return;
    }
    if (classified.kind === 'reject') {
      showToast(this.host._t('toast.plan_formats'), 'toast.plan_formats');
      return;
    }
    if (classified.kind === 'guard') {
      this.hooks.setGuardReplace(replaceSelection);
      this.host._backdropGuard = classified.state;
      return;
    }
    await this.upload(file, file.name, replaceSelection);
  }

  public async upload(file: Blob, name: string, replaceSelection: boolean, galleryOnly = false): Promise<DecorAsset | undefined> {
    if (!this.host.planHost.capabilities.decorAssets) return;
    const showToast = captureToast(this.host);
    const current = captureWriteAuthority(this.host);
    if (this.host._decorAssetBusy) return;
    this.host._decorAssetBusy = true;
    try {
      const body = new FormData();
      body.append('file', file, name);
      const response = await this.host.planHost.http.request('/api/houseplan/assets/upload', { method: 'POST', body });
      const data = await response.json().catch(() => ({}));
      if (!current()) return;
      if (!response.ok || data.error || !data.asset) {
        const messages: Record<string, I18nKey> = {
          invalid_format: 'backup.error.invalid_image',
          invalid_image: 'backup.error.invalid_image',
          unsupported_image: 'backup.error.unsupported_image',
          too_large: 'backdrop.too_large_title',
          capacity_exceeded: 'decor.image_error_capacity',
        };
        throw new Error(this.host._t(messages[String(data.error)] || 'backup.error.io_error'));
      }
      const asset = adoptDecorAssets({ assets: [data.asset] }).values().next().value as
        DecorAsset | undefined;
      if (!asset) throw new Error(this.host._t('backup.error.io_error'));
      this.host._decorAssets = new Map(this.host._decorAssets).set(asset.asset_id, asset);
      this.host._decorAssetCatalog = [
        asset, ...this.host._decorAssetCatalog.filter((item) => item.asset_id !== asset.asset_id),
      ];
      if (replaceSelection && this.host._decorShapeDialog?.kind === 'image') {
        this.host._decorShapeDialog = { ...this.host._decorShapeDialog, assetId: asset.asset_id };
      } else if (!galleryOnly) {
        this.host._decorImagePalette = asset;
      }
      this.host.requestUpdate();
      return asset;
    } catch (error) {
      if (!current()) return;
      if (galleryOnly) throw error;
      showToast(this.host._t('decor.image_upload_failed', {
        err: this.host._errText(error),
      }), 'decor.image_upload_failed');
    } finally {
      this.host._decorAssetBusy = false;
    }
  }

  public async delete(asset: DecorAsset): Promise<void> {
    if (!this.host.planHost.capabilities.decorAssets) return;
    const showToast = captureToast(this.host);
    const current = captureWriteAuthority(this.host);
    if (asset.used_by?.length) {
      showToast(this.host._t('decor.image_in_use'), 'decor.image_in_use');
      return;
    }
    const accepted = await this.host._confirmDanger({
      key: `delete-decor-asset:${asset.asset_id}`,
      kind: 'destructive',
      title: this.host._t('decor.image_delete_title'),
      message: this.host._t('decor.image_delete_message', { name: asset.name }),
      confirmLabel: this.host._t('btn.delete'),
      cancelLabel: this.host._t('btn.cancel'),
    });
    if (!accepted || !current()) return;
    try {
      await this.host.planHost.request({ type: 'houseplan/assets/delete', asset_id: asset.asset_id });
      if (!current()) return;
      this.host._decorAssetCatalog = this.host._decorAssetCatalog.filter(
        (item) => item.asset_id !== asset.asset_id,
      );
      this.host._decorAssets.delete(asset.asset_id);
      if (this.host._decorImagePalette?.asset_id === asset.asset_id) {
        this.host._decorImagePalette = null;
      }
      this.host.requestUpdate();
    } catch (error) {
      if (!current()) return;
      showToast((error as { code?: string })?.code === 'in_use'
        ? this.host._t('decor.image_in_use') : this.host._t('backup.error.io_error'), ((error as { code?: string })?.code === 'in_use') ? ('decor.image_in_use') : ('backup.error.io_error'));
    }
  }

  public async loadCatalog(): Promise<void> {
    if (!this.host.planHost.capabilities.decorAssets) return;
    const showToast = captureToast(this.host);
    const current = captureWriteAuthority(this.host);
    try {
      const response = await this.host.planHost.request({ type: 'houseplan/assets/list' });
      if (!current()) return;
      const catalog = adoptDecorAssets(response);
      this.host._decorAssetCatalog = [...catalog.values()];
      this.host._decorAssets = new Map([...this.host._decorAssets, ...catalog]);
      this.host.requestUpdate();
    } catch {
      if (!current()) return;
      showToast(this.host._t('backup.error.io_error'), 'backup.error.io_error');
    }
  }

  public renderImagePalette(): TemplateResult {
    const armed = this.host._decorImagePalette;
    if (armed?.modelPlacement) return html`<div style="padding:10px 16px;display:flex;align-items:center;gap:16px;flex-wrap:wrap"><strong>${armed!.name}</strong><p style="margin:0;font-size:12px;color:var(--secondary-text-color)">${this.host._t('decor.model_placement_hint')}</p></div>`;
    return html`<div class="furnpalette imagepalette" role="dialog"
      aria-label=${this.host._t('decor.image_title')}
      @pointerdown=${(event: Event) => event.stopPropagation()}>
      <div class="furnhd"><ha-icon icon="mdi:image-plus-outline"></ha-icon>${this.host._t('decor.image_title')}
        <span class="spacer"></span>
        <button data-hp="action" data-action="image-palette-close" class="btn furnclose" title=${this.host._t('btn.close')} @click=${() => {
          this.host._decorImagePalette = null;
          this.hooks.clearFurniturePreview();
          this.host._decorTool = 'select';
        }}><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      <div class="furnbody">
        <label class="btn on imageupload ${this.host._decorAssetBusy ? 'disabled' : ''}" aria-disabled=${String(this.host._decorAssetBusy)}>
          <ha-icon icon="mdi:upload"></ha-icon>${this.host._t(
            this.host._decorAssetBusy ? 'decor.image_uploading' : 'decor.image_upload',
          )}
          <input data-hp="image-upload" data-kind="decor" type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
            ?disabled=${this.host._decorAssetBusy}
            @change=${(event: Event) => this.uploadFromInput(event)} />
        </label>
        <div class="furnrow imageassets">
          ${this.host._decorAssetCatalog.length ? nothing
            : html`<span class="furnhint imageempty hpf-reading-empty">${this.host._t('decor.image_none')}</span>`}
          ${this.host._decorAssetCatalog.map((asset) => html`<div class="imageasset">
            <button data-hp="action" data-action="image-palette-select" data-value=${asset.asset_id} class="furnitem ${armed?.asset_id === asset.asset_id ? 'on' : ''}"
              title=${asset.name} @click=${() => {
                this.host._decorImagePalette = asset;
                this.host.requestUpdate();
              }}>
              <img class="hpf-tile-image" src=${lazyPreview(this.host._signer.previewImage(this.host.planHost, asset.url))}
                alt="" loading="lazy" decoding="async" /><span>${asset.name}</span>
              ${asset.used_by?.length ? html`<small>${this.host._t(
                'decor.image_used', { n: asset.used_by.length },
              )}</small>` : nothing}
            </button>
            <button data-hp="action" data-action="image-palette-delete" data-value=${asset.asset_id} class="btn ghost imageassetdelete" title=${this.host._t('btn.delete')}
              ?disabled=${!!asset.used_by?.length}
              @click=${() => this.delete(asset)}><ha-icon icon="mdi:delete-outline"></ha-icon></button>
          </div>`)}
        </div>
      </div>
      <div class="furnsize"><span class="furnhint">${this.host._t(
        armed ? 'decor.image_place_hint' : 'decor.image_pick_hint',
      )}</span></div>
    </div>`;
  }

  private furnitureSymbols(): FurnitureSymbol[] {
    const published = this.host._furnitureCatalog?.symbols();
    const merged = new Map(FURNITURE_GROUPS.flatMap(group => furnitureOfGroup(group)).map(item => [item.id, item]));
    for (const id of merged.keys()) if (this.host._furnitureCatalog?.item(id)?.hidden) merged.delete(id);
    for (const [id, item] of published ?? []) {
      merged.set(id, { id, group: item.group, category: item.category, w: item.width, h: item.depth });
    }
    return [...merged.values()];
  }

  private furnitureName(id: string): string {
    if (id === 'computer_desktop') return this._tool('furn.sym_computer_desktop');
    if (id === 'desk_mounted' || id === 'desk_corner_mounted' || id === 'computer_tower') {
      const ru = langOf(this.host._presentation, this.host._config?.language) === 'ru';
      if (id === 'computer_tower') return ru ? 'Системный блок' : 'Computer tower';
      if (id === 'desk_corner_mounted') return ru ? 'Угловой стол с ПК' : 'Corner desk with PC';
      return ru ? 'Прямой стол с ПК' : 'Straight desk with PC';
    }
    const item = this.host._furnitureCatalog?.item(id);
    return item ? item.name[langOf(this.host._presentation, this.host._config?.language) === 'ru' ? 'ru' : 'en']
      : this._tool(('furn.sym_' + id) as ToolsI18nKey);
  }

  private furnitureCategories(symbols: readonly FurnitureSymbol[]) {
    const categories = new Map<string, { id: string; group: FurnitureGroup; art?: FurnitureGraphic; cover: string }>();
    for (const symbol of symbols) {
      if (categories.has(symbol.category)) continue;
      const item = GENERATED_FURNITURE_MENU.find(category => category.id === symbol.category)
        ?? CATALOG_FURNITURE_MENU.find(category => category.id === symbol.category);
      const outline = Object.prototype.hasOwnProperty.call(catalogSections, symbol.category) ? catalogSections[symbol.category] : undefined;
      const art = item?.art ?? (outline ? { viewW: 110, viewH: 110, d: outline.d } : undefined);
      categories.set(symbol.category, { id: symbol.category, group: symbol.group, art, cover: symbol.id });
    }
    const order: readonly string[] = [...GENERATED_FURNITURE_MENU, ...CATALOG_FURNITURE_MENU].map(item => item.id);
    return [...categories.values()].sort((a, b) => {
      const first = order.indexOf(a.id), second = order.indexOf(b.id);
      return (first < 0 ? order.length : first) - (second < 0 ? order.length : second);
    });
  }

  private categoryName(item: ReturnType<DecorImageEditor<Snapshot>['furnitureCategories']>[number]): string {
    const section = Object.prototype.hasOwnProperty.call(catalogSections, item.id) ? catalogSections[item.id] : undefined;
    if (section) return section[langOf(this.host._presentation, this.host._config?.language) === 'ru' ? 'ru' : 'en'];
    if (item.id === 'holiday') return this._tool('furn.cat_holiday');
    return item.art ? this._tool(('furn.cat_' + item.id) as ToolsI18nKey) : this.furnitureName(item.cover);
  }

  /** Catalog names exist only in ru/en: name their language, or CSS uppercases
   *  an English "Lighting" by Turkish rules (LİGHTİNG). */
  private categoryLang(item: ReturnType<DecorImageEditor<Snapshot>['furnitureCategories']>[number]): string {
    const language = langOf(this.host._presentation, this.host._config?.language);
    const translated = !Object.prototype.hasOwnProperty.call(catalogSections, item.id) && (item.art || item.id === 'holiday');
    return translated || language === 'ru' ? language : 'en';
  }

  private railingSelect(id: string, value: StairRailing, onChange: (side: StairRailing) => void): TemplateResult {
    return html`<label for=${id}>${this.host._t('stairs.railing')}</label>
      <hp-settings-select>
        <select id=${id} data-hp="field" data-field=${id} @change=${(event: Event) => {
          const side = (event.target as HTMLSelectElement).value;
          if (isRailingSide(side)) onChange(side);
        }}>
          ${railingSides.map(side => html`<option value=${side} ?selected=${side === value}>
            ${this.host._t(`stairs.rail_${side}`)}
          </option>`)}
        </select>
      </hp-settings-select>`;
  }

  private furnitureQuery = '';
  private furnitureScroll: readonly [number, number] = [0, 0];
  private roomFilter: LibraryRoom | null = null;
  private furnitureIndex?: { key: string; data: ReturnType<DecorImageEditor<Snapshot>['buildLibrary']> };

  public resetFurnitureSearch(): void {
    this.furnitureQuery = '';
    this.roomFilter = null;
    this.furnitureScroll = [0, 0];
  }

  private roomName(room: LibraryRoom): string {
    return this._tool(room === 'other' ? 'furn.group_other' : `furn.room_${room}`);
  }

  private buildLibrary(language: string) {
    const symbols = this.furnitureSymbols();
    const categories = new Map(this.furnitureCategories(symbols).map(c => [c.id, {
      name: this.categoryName(c), lang: this.categoryLang(c), group: this._tool(`furn.group_${c.id.startsWith('yard_') ? 'garden' : c.group}`),
    }]));
    const imperial = this.host._imperial;
    const format = new Intl.NumberFormat(language, { maximumFractionDigits: imperial ? 2 : 1 });
    const unit = this.host._t(imperial ? 'gs.unit_ft' : 'wallthick.unit_cm');
    const library = createFurnitureLibrary(symbols.map(({ id, category, w, h }) => {
      const item = this.host._furnitureCatalog?.item(id);
      const section = categories.get(category)!;
      const room = furnitureRoom(id, category);
      const dims = item ? [item.width, item.depth, item.height] : [w, h];
      return {
        id, category, room, name: this.furnitureName(id), categoryName: section.name,
        otherNames: [section.group, this.roomName(room), ...(item ? [item.name.en, item.name.ru] : [])],
        size: dims.map(cm => format.format(imperial ? cm / 30.48 : cm)).join(' × ') + ' ' + unit,
      };
    }), language);
    return { ...library, categoryMeta: categories };
  }

  private libraryArt(id: string, category: string, mini = false): TemplateResult {
    const art = furniturePaletteGraphic(id, category);
    const pad = art.padding ?? 0;
    const box = [-art.viewW*pad, -art.viewH*pad, art.viewW*(1+2*pad), art.viewH*(1+2*pad)];
    return svg`<svg class="furnprev" viewBox=${box.join(' ')} aria-hidden="true">
      <path d=${art.d} fill="none" stroke="currentColor" stroke-width=${mini ? 1.22 : 1.7}
        vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round"></path>
    </svg>` as unknown as TemplateResult;
  }

  private libraryContents(data: ReturnType<DecorImageEditor<Snapshot>['buildLibrary']>, room: LibraryRoom | null, category: string | null) {
    const current = data.filter(this.furnitureQuery.trim(), room, category);
    const navigate = (event: Event, text: string, nextRoom: LibraryRoom | null, nextCategory: string | null) => {
      const root = (event.currentTarget as HTMLElement).closest('.furnlibrary')!;
      root.querySelector('.furnbody')!.scrollTop = 0;
      root.querySelector('.furnbrowse')!.scrollTop = 0;
      this.furnitureScroll = [0, 0];
      this.hooks.clearFurniturePreview();
      this.host._furnPalette = null;
      this.hooks.furnShiftDetach();
      this.host._furnCategory = nextCategory;
      this.furnitureQuery = text;
      this.roomFilter = nextRoom;
      this.host.requestUpdate();
    };
    const clear = (event: Event) => {
      const root = (event.currentTarget as HTMLElement).closest('.furnlibrary')!;
      navigate(event, '', room, category);
      root.querySelector<HTMLInputElement>('.furnsearch input')?.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing) { event.stopPropagation(); return; }
      if (event.key === 'Escape' && this.furnitureQuery) {
        event.preventDefault();
        event.stopPropagation();
        clear(event);
      } else if ((event.target as HTMLElement).matches('.furnsearch input') && event.key !== 'Escape') {
        event.stopPropagation();
        if (event.key === 'Enter' || event.key === 'ArrowDown') {
          event.preventDefault();
          const first = (event.currentTarget as HTMLElement).querySelector<HTMLButtonElement>('.furnitem');
          if (event.key === 'ArrowDown') first?.focus();
          else if (this.furnitureQuery.trim()) first?.click();
        }
      }
    };
    const variant = (item: LibraryItem) => html`<button type="button" class="furnitem"
      data-hp="furniture-item" data-id=${item.id} data-symbol=${item.id}
      title=${item.name + ' · ' + item.size}
      @click=${(e: Event) => {
        const root = (e.currentTarget as HTMLElement).closest('.furnlibrary')!;
        this.furnitureScroll = [root.querySelector('.furnbody')!.scrollTop, root.querySelector('.furnbrowse')!.scrollTop];
        this.hooks.furnPick(item.id);
        void this.host.updateComplete.then(() =>
          root.querySelector<HTMLButtonElement>('.furnresume')?.focus({preventScroll: true}));
      }}>
      ${this.libraryArt(item.id, item.category)}
      <span>${libraryText(item.name)}</span><small>${libraryText(item.size)}</small>
    </button>`;
    const covers = new Map<string, LibraryItem>();
    for (const item of data.symbols.values()) {
      if ((!room || room === item.room) && !covers.has(item.category)) covers.set(item.category, item);
    }
    return html`<div class="furnbrowse" @keydown=${onKey}>
      <div class="furnfilters" role="group" aria-label=${this._tool('furn.sections')}>
        ${librarySelect<LibraryRoom>('room', [
          { value: null, label: this._tool('furn.all_rooms'), count: current.all },
          ...data.rooms.map(value => ({
            value, label: libraryText(this.roomName(value)), count: current.roomCounts.get(value) ?? 0,
          })),
        ], room, (e, value) => navigate(e, this.furnitureQuery, value, null), current.total)}
        ${librarySelect<string>('category', [
          { value: null, label: this._tool('furn.back_to_categories'), count: current.roomTotal },
          ...current.categories.map(([value, label]) => ({
            value, label: libraryText(label), count: current.categoryCounts.get(value) ?? 0,
            icon: this.libraryArt(covers.get(value)!.id, value, true), lang: data.categoryMeta.get(value)?.lang,
          })),
        ], category, (e, value) => navigate(e, this.furnitureQuery, room, value))}
        <div class="furnsearch">
          <ha-icon icon="mdi:magnify" aria-hidden="true"></ha-icon>
          <input type="search" data-hp="field" data-field="furniture-search" autocomplete="off"
            spellcheck="false" maxlength="96" enterkeyhint="search"
            aria-label=${this._tool('furn.search')} placeholder=${this._tool('furn.search')}
            .value=${this.furnitureQuery}
            @input=${(e: Event) => navigate(e, (e.target as HTMLInputElement).value, room, category)} />
          ${this.furnitureQuery ? html`<button type="button" data-hp="action" data-action="furniture-search-clear"
            title=${this._tool('furn.clear')} aria-label=${this._tool('furn.clear')} @click=${clear}>
            <ha-icon icon="mdi:close-circle"></ha-icon>
          </button>` : nothing}
        </div>
      </div>
      <div class="furnbody" tabindex="0">
        ${current.total ? html`
          <div role="status" class=${current.approximate ? 'furnsimilar' : 'furnstatus'}>
            ${this._tool(current.approximate ? 'furn.similar' : 'furn.results', {n: current.total})}
          </div>
          ${current.sections.map(({ id, items, byType }) => html`<section>
            <div class="furngroup" data-group=${id} lang=${byType ? data.categoryMeta.get(id)?.lang : nothing}>
              <span>${libraryText(byType ? items[0].categoryName : this.roomName(items[0].room))}</span>
              <span>${items.length}</span>
            </div>
            <div class="furnrow furnvariants">${items.map(variant)}</div>
          </section>`)}
        ` : html`<div class="furnempty" role="status">
          <strong>${libraryText(this._tool('furn.empty'))}</strong>
          ${current.all ? html`<button data-hp="action" data-action="furniture-search-all" class="btn ghost"
            @click=${(e: Event) => navigate(e, this.furnitureQuery, null, null)}>
            ${libraryText(this._tool('furn.show_all', {n: current.all}))}
          </button>` : html`<span>${libraryText(this._tool('furn.retry'))}</span>
            <button type="button" data-hp="action" data-action="furniture-search-clear" class="btn ghost" @click=${clear}>${this._tool('furn.clear')}</button>`}
        </div>`}
      </div>
    </div>`;
  }

  public renderFurniturePalette(): TemplateResult {
    const pal = this.host._furnPalette;
    const language = langOf(this.host._presentation, this.host._config?.language);
    const key = [language, this._tool('furn.library'), this.host._furnitureCatalog?.revision, this.host._imperial].join(':');
    if (this.furnitureIndex?.key !== key) this.furnitureIndex = { key, data: this.buildLibrary(language) };
    const data = this.furnitureIndex.data;
    const room = this.roomFilter && data.rooms.includes(this.roomFilter) ? this.roomFilter : null;
    const category = this.host._furnCategory && data.categoryMeta.has(this.host._furnCategory) ? this.host._furnCategory : null;
    const unit = this.host._t(this.host._imperial ? 'gs.unit_ft' : 'gs.unit_m');
    const disarm = () => {
      this.hooks.clearFurniturePreview();
      this.host._furnPalette = null;
      this.hooks.furnShiftDetach();
    };
    const resume = (e: Event) => {
      const root = (e.currentTarget as HTMLElement).closest('.furnlibrary')!;
      disarm();
      this.host.requestUpdate();
      void this.host.updateComplete.then(() => {
        if (!root.isConnected) return;
        root.querySelector('.furnbody')!.scrollTop = this.furnitureScroll[0];
        root.querySelector('.furnbrowse')!.scrollTop = this.furnitureScroll[1];
        const button = [...root.querySelectorAll<HTMLButtonElement>('.furnitem')].find(t => t.dataset.symbol === pal?.symbol);
        button?.focus({preventScroll: true});
      });
    };
    return html`<div class="furnpalette furnlibrary ${pal ? 'placing' : ''}" role="dialog"
      aria-label=${this._tool('furn.title')} @pointerdown=${(event: Event) => event.stopPropagation()}>
      <div class="furnhd">
        ${pal ? html`<button type="button" data-hp="action" data-action="furniture-palette-back" class="furnresume"
          title=${this._tool('furn.library')} aria-label=${this._tool('furn.library')} @click=${resume}>
          <ha-icon icon="mdi:arrow-left"></ha-icon>${libraryText(this.furnitureName(pal.symbol))}
        </button>` : html`<span class="furntitle">
          <ha-icon icon="mdi:sofa-outline" aria-hidden="true"></ha-icon>${this._tool('furn.library')}
        </span>`}
        <button type="button" data-hp="action" data-action="furniture-palette-close" class="furnclose"
          title=${this.host._t('btn.close')} aria-label=${this.host._t('btn.close')}
          @click=${() => {
            disarm();
            this.host._furnCategory = null;
            this.host._decorTool = 'select';
          }}>
          <ha-icon icon="mdi:close"></ha-icon>
        </button>
      </div>
      ${guard([data, this.furnitureQuery, room, category], () => this.libraryContents(data, room, category))}
      ${pal ? html`<div class="furnsize">
        <label>${this._tool('furn.width')}<span class="furnunit">${unit}</span></label>
        <input data-hp="field" data-field="furniture-width" class="namein furnw" type="number" min="0.01" step="0.05"
          .value=${String(this.hooks.furnFieldValue(pal.w))}
          @input=${(event: Event) => (this.host._furnPalette = {
            ...pal,
            w: this.hooks.furnFieldToCm(Number((event.target as HTMLInputElement).value)),
          })} />
        <label>${this._tool('furn.depth')}<span class="furnunit">${unit}</span></label>
        <input data-hp="field" data-field="furniture-height" class="namein furnh" type="number" min="0.01" step="0.05"
          .value=${String(this.hooks.furnFieldValue(pal.h))}
          @input=${(event: Event) => (this.host._furnPalette = {
            ...pal,
            h: this.hooks.furnFieldToCm(Number((event.target as HTMLInputElement).value)),
          })} />
        ${this.host._furnitureCatalog?.item(pal.symbol)?.stair_variants ? html`
          ${this.railingSelect('furniture-placement-railing', pal.railing ?? 'left',
            railing => { this.host._furnPalette = { ...pal, railing }; })}
          ${toggleRow({
            id: 'furniture-placement-mirror', title: this.host._t('decor.flip_h'), checked: !!pal.flip_h,
            onChange: flip_h => { this.host._furnPalette = { ...pal, flip_h }; },
          })}
        ` : nothing}
        <span class="furnhint">${libraryText(this._tool('furn.place_hint'))}</span>
      </div>` : nothing}
    </div>`;
  }

  private furnitureSizeInput(axis: 'w' | 'h', raw: string): void {
    const dialog = this.host._decorShapeDialog;
    if (!dialog || (dialog.kind !== 'furniture' && dialog.kind !== 'image')) return;
    const cm = furnitureSignedFieldCm(
      raw, this.host._imperial, CANVAS_LIMIT,
    );
    const field = axis === 'w' ? 'sizeWField' : 'sizeHField';
    const size = axis === 'w' ? 'sizeWCm' : 'sizeHCm';
    const flip = axis === 'w' ? 'flipH' : 'flipV';
    this.host._decorShapeDialog = {
      ...dialog,
      [field]: raw,
      ...(cm === null ? {} : { [size]: Math.abs(cm), [flip]: cm < 0 }),
    };
  }

  private furnitureFlip(axis: 'w' | 'h', checked: boolean): void {
    const dialog = this.host._decorShapeDialog;
    if (!dialog || (dialog.kind !== 'furniture' && dialog.kind !== 'image')) return;
    const raw = axis === 'w' ? dialog.sizeWField : dialog.sizeHField;
    const parsed = furnitureSignedFieldCm(
      raw, this.host._imperial, CANVAS_LIMIT,
    );
    const fallback = axis === 'w' ? dialog.sizeWCm : dialog.sizeHCm;
    const cm = Math.abs(parsed ?? fallback ?? 0.1);
    const field = axis === 'w' ? 'sizeWField' : 'sizeHField';
    const flip = axis === 'w' ? 'flipH' : 'flipV';
    this.host._decorShapeDialog = {
      ...dialog,
      [field]: furnitureSignedFieldValue(cm, checked, this.host._imperial),
      [flip]: checked,
    };
  }

  public renderShapeDialog(): TemplateResult {
    const dialog = this.host._decorShapeDialog!;
    const kit = dialog.kind === 'furniture';
    const furniture = this.host._decorList.find(item => item.id === dialog.id);
    const displayedFurniture = furniture?.kind === 'furniture'
      ? { symbol: dialog.symbol ?? furniture.symbol, workstation: furniture.workstation }
      : null;
    const model = displayedFurniture ? this.host._furnitureCatalog?.baseVariant(displayedFurniture) : undefined;
    const vertical = displayedFurniture && this.host._haSceneHeightsApi === 1
      ? furnitureVerticalSize(displayedFurniture, model)
      : null;
    const ceiling = model?.light?.mount === 'ceiling' ? model : undefined;
    const heightPlaceholder = ceiling?.height ?? vertical?.height;
    const elevationPlaceholder = ceiling
      ? ceilingLampElevation(isoWallSectionHeightCm(this.host._curSpaceCfg), dialog.furnitureHeightCm ?? ceiling.height)
      : vertical?.elevation;
    const invalidVertical = !!vertical && furnitureHeightDraftInvalid(dialog.furnitureHeightInput, this.host._imperial);
    const { st } = settingsCopy(this.host);
    ensureSettingsDialogStyles(this.host);
    const inputClass = 'namein hpf-input';
    const canFill = dialog.kind === 'rect' || dialog.kind === 'ellipse';
    const kindLabel = this.host._t(`decor.${dialog.kind}` as I18nKey);
    const unit = this.host._t(this.host._imperial ? 'gs.unit_ft' : 'gs.unit_m');
    const furnitureWcm = dialog.kind === 'furniture' || dialog.kind === 'image'
      ? furnitureSignedFieldCm(
          dialog.sizeWField, this.host._imperial, CANVAS_LIMIT,
        ) : null;
    const furnitureHcm = dialog.kind === 'furniture' || dialog.kind === 'image'
      ? furnitureSignedFieldCm(
          dialog.sizeHField, this.host._imperial, CANVAS_LIMIT,
        ) : null;
    const language = langOf(this.host._presentation, this.host._config?.language);
    const signedSizeInput = (axis: 'w' | 'h', id: string, value: string | undefined, cm: number | null) => html`
      <input id=${id} data-hp="field" data-field=${id} class=${inputClass} type="number" step="any"
        aria-invalid=${cm === null ? 'true' : 'false'} .value=${value || ''}
        @input=${(event: Event) => this.furnitureSizeInput(axis, (event.target as HTMLInputElement).value)} />`;
    const television = !!(vertical && displayedFurniture && isTelevision(displayedFurniture) && furnitureWcm !== null);
    const diagonal = television
      ? tvDiagonalChoices(Math.abs(furnitureWcm!), value => propertiesT(language, 'tv_current', { value })) : null;
    if (vertical && television) vertical.height = tvHeightCm(displayedFurniture!.symbol, Math.abs(furnitureWcm!));
    const invalidFurnitureSize = (dialog.kind === 'furniture' || dialog.kind === 'image')
      && (furnitureWcm === null || furnitureHcm === null);
    const selectedImage = dialog.kind === 'image'
      ? this.host._decorAssetCatalog.find((asset) => asset.asset_id === dialog.assetId)
        || this.host._decorAssets.get(dialog.assetId || '')
      : null;
    return html`<hp-dialog .hass=${this.host._presentation} data-kind="decor" class="ui-dialog ${kit ? 'decor-properties-dialog' : ''}"
      form-shell settings-layout compact wide
      .title=${this.host._t('decor.object_title', { kind: kindLabel })} icon="mdi:pencil-outline"
      dismiss-on-scrim @hp-close=${() => (this.host._decorShapeDialog = null)}>
        <div class="body hpf-form">
          ${dialog.kind === 'furniture' ? html`
            <label>${this._tool('furn.symbol')}</label>
            <hp-settings-select><select data-hp="field" data-field="decor-symbol" class=${inputClass} aria-label=${this._tool('furn.symbol')}
              @change=${(event: Event) => (this.host._decorShapeDialog = {
                ...dialog,
                symbol: (event.target as HTMLSelectElement).value,
                railing: undefined,
                materialColors: undefined,
                materialPatterns: undefined,
                materialModes: undefined,
              })}>
              ${this.furnitureCategories(this.furnitureSymbols()).map(category => ({
                category,
                symbols: this.furnitureSymbols().filter(symbol => symbol.category === category.id),
              })).map(({ category, symbols }) => html`
                <optgroup label=${`${this._tool(`furn.group_${category.group}` as ToolsI18nKey)} · ${this.categoryName(category)}`}>
                ${symbols.map((symbol) => html`<option value=${symbol.id}
                  ?selected=${symbol.id === canonicalFurnitureId(dialog.symbol || '')}>
                  ${this.furnitureName(symbol.id)}
                </option>`)}
              </optgroup>`)}
            </select></hp-settings-select>` : dialog.kind === 'image' && this.host.planHost.capabilities.decorAssets ? html`
            <label>${this.host._t('decor.image_asset')}</label>
            <hp-settings-select><select data-hp="field" data-field="decor-asset" class=${inputClass} .value=${dialog.assetId || ''}
              @change=${(event: Event) => (this.host._decorShapeDialog = {
                ...dialog, assetId: (event.target as HTMLSelectElement).value,
              })}>
              ${this.host._decorAssetCatalog.map((asset) => html`<option value=${asset.asset_id}
                ?selected=${asset.asset_id === dialog.assetId}>${asset.name}</option>`)}
            </select></hp-settings-select>
            ${selectedImage ? html`<div class="imagepropertypreview">
              <img src=${lazyPreview(this.host._signer.previewImage(this.host.planHost, selectedImage.url), false)}
                alt=${selectedImage.name} />
              <span>${selectedImage.name}</span>
            </div>` : nothing}
            <label class="btn ghost imageupload">
              <ha-icon icon="mdi:image-refresh-outline"></ha-icon>${this.host._t('decor.image_replace')}
              <input data-hp="image-upload" data-kind="decor" type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/png,image/jpeg,image/webp,image/svg+xml"
                ?disabled=${this.host._decorAssetBusy}
                @change=${(event: Event) => this.uploadFromInput(event, true)} />
            </label>` : nothing}
          ${dialog.kind === 'furniture' && this.host._furnitureCatalog?.item(dialog.symbol ?? '')?.stair_variants
            ? this.railingSelect('decor-furniture-railing', dialog.railing ?? 'left',
              railing => { this.host._decorShapeDialog = { ...dialog, railing }; })
            : nothing}
          ${model?.finishes?.length ? finishFields(model.finishes,dialog.materialColors,langOf(this.host._presentation, this.host._config?.language),this.host._colorPickerLabels,
            (key,color)=>{this.host._decorShapeDialog={...dialog,materialColors:{...dialog.materialColors,[key]:color}};},dialog.materialPatterns,patch=>{this.host._decorShapeDialog={...dialog,
              materialColors:patch.material_colors??dialog.materialColors,materialPatterns:patch.material_patterns??dialog.materialPatterns,
              materialModes:patch.material_modes??dialog.materialModes};},dialog.materialModes)
            : dialog.kind === 'image' ? html`
            <label>${this.host._t('space.opacity')}</label>
            <input data-hp="field" data-field="decor-opacity" class=${inputClass} type="range" min="0" max="1" step="0.01"
              .value=${String(dialog.opacity)}
              @input=${(event: Event) => (this.host._decorShapeDialog = {
                ...dialog, opacity: Number((event.target as HTMLInputElement).value),
              })} />` : html`<hp-color-opacity data-hp="field" data-field="decor-color" .label=${kit ? this._tool('decor.color_caption') : this.host._t('decor.color')}
            .nativeTooltip=${!kit} .readout=${kit ? `${dialog.color.toUpperCase()} · ${this._tool('decor.transparency_summary', { n: Math.round((1 - dialog.opacity) * 100) })}` : ''}
            .color=${dialog.color} .opacity=${dialog.opacity}
            .opacityLabel=${this.host._t('space.opacity')}
            .pickerLabels=${this.host._colorPickerLabels}
            @hp-color-opacity-change=${(event: CustomEvent<{ color: string; opacity: number }>) =>
              (this.host._decorShapeDialog = { ...dialog, ...event.detail })}></hp-color-opacity>`}
          ${dialog.kind !== 'image' && !model?.finishes?.length ? html`<label>${this.host._t('decor.width')}</label>
          <div class="colorrow"><input data-hp="field" data-field="decor-stroke-width" class=${inputClass} type="number"
            min=${this.host._decorSmallField(0.1)} max=${this.host._decorSmallField(100)} step="0.1"
            .value=${String(this.host._decorSmallField(dialog.widthCm))}
            @input=${(event: Event) => (this.host._decorShapeDialog = {
              ...dialog,
              widthCm: this.host._decorSmallCm(Number((event.target as HTMLInputElement).value)),
            })} /><span class="opl">${this.host._t(
              this.host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm',
            )}</span></div>` : nothing}
          ${dialog.kind === 'line' ? html`
            <label>${this.host._t('decor.line_style')}</label>
            <div role="radiogroup" aria-label=${this.host._t('decor.line_style')}>
              <label class="hpf-check hpf-check-wrap srcrow"><input data-hp="field" data-field="decor-line-style" data-value="solid" type="radio" name="decor-line-style"
                .checked=${dialog.lineStyle !== 'dashed'}
                @change=${() => (this.host._decorShapeDialog = {
                  ...dialog, lineStyle: 'solid',
                })} />
                <span>${this.host._t('decor.line_style_solid')}</span></label>
              <label class="hpf-check hpf-check-wrap srcrow"><input data-hp="field" data-field="decor-line-style" data-value="dashed" type="radio" name="decor-line-style"
                .checked=${dialog.lineStyle === 'dashed'}
                @change=${() => (this.host._decorShapeDialog = {
                  ...dialog, lineStyle: 'dashed',
                })} />
                <span>${this.host._t('decor.line_style_dashed')}</span></label>
            </div>
            <label>${this.host._t('decor.length')}</label>
            <div class="colorrow"><input data-hp="field" data-field="decor-length" class=${inputClass} type="number" min="0.01" step="0.01"
              .value=${String(this.host._decorLargeField(dialog.lengthCm || 0))}
              @input=${(event: Event) => (this.host._decorShapeDialog = {
                ...dialog,
                lengthCm: this.host._decorLargeCm(Number((event.target as HTMLInputElement).value)),
              })} />
              <span class="opl">${unit}</span></div>`
            : dialog.kind === 'furniture' || dialog.kind === 'image' ? html`
            ${diagonal ? html`<label for="decor-tv-diagonal">${propertiesT(language, 'tv_diagonal')}</label>
              <hp-settings-select><select id="decor-tv-diagonal" data-hp="field" data-field="decor-tv-diagonal"
                @change=${(event: Event) => {
                  const preset = TV_DIAGONALS.find(size => String(size) === (event.target as HTMLSelectElement).value);
                  if (preset !== undefined) this.furnitureSizeInput('w',
                    furnitureSignedFieldValue(tvWidthCm(preset), !!dialog.flipH, this.host._imperial));
                }}>${diagonal.options.map(option => html`<option value=${option.value}
                  ?selected=${option.value === diagonal.value}>${option.label}</option>`)}</select></hp-settings-select>` : nothing}
            ${dialog.kind === 'furniture' ? ([
              ['w', 'decor-width', 'model_width', dialog.sizeWField, furnitureWcm],
              ['h', 'decor-height', 'model_depth', dialog.sizeHField, furnitureHcm],
            ] as const).map(([axis, id, label, value, cm]) => html`
              <label for=${id}>${propertiesT(language, label)}</label>
              <div class="colorrow">${signedSizeInput(axis, id, value, cm)}<span class="opl">${unit}</span></div>`)
              : html`<label>${this.host._t('decor.size')}</label>
                <div class="colorrow">${signedSizeInput('w', 'decor-width', dialog.sizeWField, furnitureWcm)}
                  <span>×</span>${signedSizeInput('h', 'decor-height', dialog.sizeHField, furnitureHcm)}
                  <span class="opl">${unit}</span></div>`}
            ${kit ? toggleRow({id:'decor-flip-horizontal',title:this.host._t('decor.flip_h'),checked:!!dialog.flipH,
              onChange:value => this.furnitureFlip('w',value)}) : html`<label class="dfill"><input data-hp="field" data-field="decor-flip-horizontal" type="checkbox" .checked=${!!dialog.flipH}
              @change=${(event: Event) => this.furnitureFlip(
                'w', (event.target as HTMLInputElement).checked,
              )} />${this.host._t('decor.flip_h')}</label>`}
            ${kit ? toggleRow({id:'decor-flip-vertical',title:this.host._t('decor.flip_v'),checked:!!dialog.flipV,
              onChange:value => this.furnitureFlip('h',value)}) : html`<label class="dfill"><input data-hp="field" data-field="decor-flip-vertical" type="checkbox" .checked=${!!dialog.flipV}
              @change=${(event: Event) => this.furnitureFlip(
                'h', (event.target as HTMLInputElement).checked,
              )} />${this.host._t('decor.flip_v')}</label>`}` : html`
            <label>${this.host._t('decor.size')}</label>
            <div class="colorrow"><input data-hp="field" data-field="decor-size-width" class=${inputClass} type="number" min="0.01" step="0.01"
              .value=${String(this.host._decorLargeField(dialog.sizeWCm || 0))}
              @input=${(event: Event) => (this.host._decorShapeDialog = {
                ...dialog,
                sizeWCm: this.host._decorLargeCm(Number((event.target as HTMLInputElement).value)),
              })} />
              <span>×</span><input data-hp="field" data-field="decor-size-height" class=${inputClass} type="number" min="0.01" step="0.01"
              .value=${String(this.host._decorLargeField(dialog.sizeHCm || 0))}
              @input=${(event: Event) => (this.host._decorShapeDialog = {
                ...dialog,
                sizeHCm: this.host._decorLargeCm(Number((event.target as HTMLInputElement).value)),
              })} />
              <span class="opl">${unit}</span></div>`}
          <label>${this.host._t('decor.angle')}</label>
          <input data-hp="field" data-field="decor-angle" class=${inputClass} type="number" min="-180" max="180" step="1"
            .value=${dialog.angle}
            @input=${(event: Event) => (this.host._decorShapeDialog = {
              ...dialog, angle: (event.target as HTMLInputElement).value,
            })} />
          ${vertical ? html`<div class="hpf-section-title">3D</div>
            ${([['furnitureHeightCm', 'decor.height_3d', 'decor.height_3d.help', heightPlaceholder],
              ['furnitureElevationCm', 'decor.elevation_3d',
                ceiling ? 'decor.elevation_3d.help_ceiling' : 'decor.elevation_3d.help', elevationPlaceholder]] as const).map(([key, labelKey, hintKey, fallback]) => {
              const id = `decor-${key}`, imperial = this.host._imperial, bounds = furnitureHeightBounds(key);
              const label = st(labelKey), input = dialog.furnitureHeightInput?.[key];
              const invalid = sceneHeightDraftInvalid(input, imperial, bounds);
              return html`<label for=${id}>${helpLabel(label, html`<hp-help instant
                .ariaLabel=${label} .text=${st(hintKey)}></hp-help>`)}</label>
                ${unitInput({id,fieldId:id, unit:this.host._t(imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
                  min:Number(sceneHeightText(bounds[0],imperial)),max:Number(sceneHeightText(bounds[1],imperial)),step:'any',
                  value:input?.text ?? sceneHeightText(dialog[key],imperial),placeholder:sceneHeightText(fallback,imperial),
                  invalid,preserveBadInput:input?.badInput,
                  onInput:(text, el) => {
                    const parsed = sceneHeightInput(text,imperial,bounds), badInput = el.validity.badInput;
                    this.host._decorShapeDialog = {...dialog,furnitureHeightInput:{...dialog.furnitureHeightInput,[key]:{text,badInput}},
                      ...(parsed.ok && !badInput ? {[key]:parsed.value} : {})};
                  }})}
                ${invalid ? html`<p class="hpf-error" role="alert">${st('scene.height.error')}</p>` : nothing}`;
            })}` : nothing}
          ${canFill ? html`<label class="dfill"><input data-hp="field" data-field="decor-fill" type="checkbox" .checked=${!!dialog.fill}
            @change=${(event: Event) => (this.host._decorShapeDialog = {
              ...dialog, fill: (event.target as HTMLInputElement).checked,
            })} />${this.host._t('decor.fill')}</label>
            <hp-color-opacity data-hp="field" data-field="decor-fill-color" .label=${this.host._t('decor.fill_color')}
              .color=${dialog.fillColor || dialog.color} .opacity=${dialog.fillOpacity ?? 0.25}
              .opacityLabel=${this.host._t('space.opacity')}
              .pickerLabels=${this.host._colorPickerLabels} .disabled=${!dialog.fill}
              @hp-color-opacity-change=${(event: CustomEvent<{ color: string; opacity: number }>) =>
                (this.host._decorShapeDialog = {
                  ...dialog, fillColor: event.detail.color, fillOpacity: event.detail.opacity,
                })}></hp-color-opacity>` : nothing}
        </div>
        <div class="row" slot="footer">
          <span class="spacer"></span>
          <button class="btn ghost" data-hp="dialog-cancel"
            @click=${() => (this.host._decorShapeDialog = null)}>${this.host._t('btn.cancel')}</button>
          <button class=${kit ? 'btn on' : 'btn on'} data-hp="dialog-confirm" ?disabled=${invalidFurnitureSize || invalidVertical}
            @click=${this.hooks.saveShape}>${this.host._t('btn.save')}</button>
        </div>
    </hp-dialog>`;
  }
}
