import { CM_PER_PLAN_UNIT } from './physical-coordinates';
/** Model catalog and properties are loaded only with the editor. */
import { html, nothing } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { CANVAS_LIMIT } from './canvas-constants';
import { captureWriteAuthority } from './config-write-context';
import { dialogPresence } from './dialog-presence';
import { ensureSettingsDialogStyles } from './editors/settings-styles';
import type { DecorModel3d } from './editors/decor/types';
import { propertiesT } from './editors/properties/strings';
import { patchDecorProperties } from './editors/properties/transforms';
import { FURNITURE_ELEVATION_BOUNDS, FURNITURE_HEIGHT_BOUNDS, sceneHeightContains,
  sceneHeightInput, sceneHeightText, type SceneHeightBounds } from './editors/scene-height-input';
import { langOf } from './i18n';
import { lazyPropertiesCopy, type StaticCopyLang } from './i18n/properties';
import { loadModelAsset, loadModelThumbnail, modelSize, modelStatus, readModelAssets, rememberModelAsset,
  MAX_MODEL_BYTES, type ModelAssetRow } from './model-assets';
import { modelUploadFailure, modelUploadMessage, type ModelUploadFailure } from './model-upload-errors';

const thumbnail='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect x="3" y="3" width="94" height="94" rx="2" stroke="#03a9f4" stroke-width="2" fill="#03a9f4" fill-opacity=".12"/><path d="M30 38L50 27L70 38V62L50 73L30 62ZM30 38L50 50L70 38M50 50V73" fill="none" stroke="#03a9f4" stroke-width="2"/></svg>');

const words: Record<StaticCopyLang, readonly string[]> = {
  en: ['3D models', 'Upload GLB', 'Loading…', 'Export a self-contained GLB. Up to 10 MiB per model.',
    'Delete file', 'Remove existing placements first.', 'Close', 'Place', 'Placement dimensions',
    'Height above floor', 'Check units of the export. A dimension is below 1 cm or above 10 m.',
    'Cancel', 'Save', 'Rotation', 'Plan dimensions', 'Replace model file', 'Model file unavailable',
    'Model exceeds the 3D floor budget', 'Enter valid positive dimensions and a non-negative height above floor.',
    'Edit 3D model', 'triangles', 'files', 'placements', 'Changing height keeps the lower edge in place.',
    'Height from floor to the lower edge.', 'The 3D model operation failed.'],
  ru: ['3D-модели', 'Загрузить GLB', 'Загрузка…', 'Экспортируйте самодостаточный GLB. До 10 МиБ на модель.',
    'Удалить файл', 'Сначала удалите экземпляры с плана.', 'Закрыть', 'Разместить', 'Размеры при размещении',
    'Высота над полом', 'Проверьте единицы экспорта. Один из размеров меньше 1 см или больше 10 м.',
    'Отмена', 'Сохранить', 'Поворот', 'Размеры на плане', 'Заменить файл', 'Файл модели недоступен',
    'Модель превышает бюджет 3D для этажа', 'Введите положительные размеры и неотрицательную высоту над полом.',
    'Изменение 3D-модели', 'треугольников', 'файлов', 'на плане', 'Изменение высоты сохраняет положение нижней грани.',
    'Расстояние от пола до нижней грани модели.', 'Операция с 3D-моделью не выполнена.'],
  de: ['3D-Modelle', 'GLB hochladen', 'Wird geladen …', 'Eigenständige GLB-Datei bis 10 MiB exportieren.',
    'Datei löschen', 'Zuerst die Platzierungen entfernen.', 'Schließen', 'Platzieren', 'Platzierungsmaße',
    'Höhe über dem Boden', 'Exporteinheiten prüfen. Ein Maß liegt unter 1 cm oder über 10 m.',
    'Abbrechen', 'Speichern', 'Drehung', 'Planmaße', 'Modelldatei ersetzen', 'Modelldatei nicht verfügbar',
    'Das Modell überschreitet das 3D-Budget der Etage', 'Positive Maße und eine nichtnegative Höhe eingeben.',
    '3D-Modell bearbeiten', 'Dreiecke', 'Dateien', 'Platzierungen', 'Die Unterkante bleibt an ihrer Position.',
    'Abstand vom Boden zur Unterkante des Modells.', 'Die 3D-Modellaktion ist fehlgeschlagen.'],
  fr: ['Modèles 3D', 'Importer un GLB', 'Chargement…', 'Exportez un GLB autonome de 10 Mio maximum.',
    'Supprimer le fichier', 'Retirez d’abord les placements.', 'Fermer', 'Placer', 'Dimensions du placement',
    'Hauteur au-dessus du sol', 'Vérifiez les unités. Une dimension est inférieure à 1 cm ou dépasse 10 m.',
    'Annuler', 'Enregistrer', 'Rotation', 'Dimensions sur le plan', 'Remplacer le fichier', 'Fichier du modèle indisponible',
    'Le modèle dépasse le budget 3D de l’étage', 'Saisissez des dimensions positives et une hauteur au sol non négative.',
    'Modifier le modèle 3D', 'triangles', 'fichiers', 'placements', 'La hauteur du bord inférieur reste inchangée.',
    'Distance du sol au bord inférieur du modèle.', 'L’opération sur le modèle 3D a échoué.'],
};
const keys = ['title', 'upload', 'loading', 'intro', 'remove', 'inUse', 'close', 'place', 'dimensions',
  'elevation', 'units', 'cancel', 'save', 'rotation', 'properties', 'replace',
  'missing', 'budget', 'invalidNumber', 'changed', 'triangles', 'files', 'placements', 'heightHelp',
  'elevationHelp', 'error'] as const;
export type ModelLabel = typeof keys[number];
const dimensionLabels = { length: 'model_width', width: 'model_depth', height: 'model_height' } as const;
const strings = (host: any) => {
  const locale = langOf(host._presentation, host._config?.language);
  return (key: ModelLabel | keyof typeof dimensionLabels) => {
    if (key === 'length' || key === 'width' || key === 'height') return propertiesT(locale, dimensionLabels[key]);
    return words[locale as StaticCopyLang]?.[keys.indexOf(key)]
      ?? lazyPropertiesCopy(locale, `model.${key}`) ?? words.en[keys.indexOf(key)];
  };
};

type ModelMeasure = 'length' | 'width' | 'height' | 'elevation';
type MeasureInputs = Partial<Record<ModelMeasure, string>>;
type UploadAttempt = { replace: boolean; pending?: boolean; error?: string };

interface EditorState {
  authority: object;
  open: boolean;
  space?: string;
  busy: boolean;
  upload?: UploadAttempt;
  selected: string;
  assets: ModelAssetRow[];
  art: Map<string, string>;
  visible: Map<Element, ModelAssetRow>;
  observer?: IntersectionObserver;
  previewQueue: Map<string, ModelAssetRow>;
  previewing: Set<string>;
  error: string;
  total: number;
  count: number;
  size: { w: number; d: number; h: number };
  sizeInputs: MeasureInputs;
  dialog?: { space: string; draft: DecorModel3d; inputs: MeasureInputs };
}
const editors = new WeakMap<object, EditorState>();
function editor(host: any): EditorState {
  const authority = host.planHost.authorityKey;
  let state = editors.get(host);
  if (!state || state.authority !== authority) {
    state?.observer?.disconnect();
    state = { authority, open: false, busy: false, selected: '', assets: [], art: new Map(), visible: new Map(), previewQueue: new Map(), previewing: new Set(),
      error: '', total: 0, count: 0, size: { w: 0, d: 0, h: 0 }, sizeInputs: {} };
    editors.set(host, state);
  }
  return state;
}
function select(state: EditorState, row: ModelAssetRow) {
  const [w, h, d] = modelSize(row);
  state.selected = row.asset_id;
  state.size = { w: w * 100, h: h * 100, d: d * 100 };
  state.sizeInputs = {};
}
export function openLabModelProperties(runtime: any, shape: DecorModel3d) {
  const host = runtime.host;
  const state = editor(host);
  state.dialog = { space: host._space, draft: { ...shape }, inputs: {} };
  if (state.upload?.replace) state.upload = undefined;
  state.error = '';
  ensureSettingsDialogStyles(host);
  host.requestUpdate();
}
function queuePreview(host: any, state: EditorState, row: ModelAssetRow): void {
  if (!state.open || state.art.has(row.asset_id) || state.previewing.has(row.asset_id)) return;
  state.previewQueue.set(row.asset_id, row);
  if (state.previewing.size >= 2) return;
  const next = state.previewQueue.values().next().value;
  if (!next) return;
  state.previewQueue.delete(next.asset_id);
  state.previewing.add(next.asset_id);
  const live = captureWriteAuthority(host);
  void loadModelThumbnail(host, next).then(src => {
    if (src && live() && state.open) { state.art.set(next.asset_id, src); host.requestUpdate(); }
  }).catch(() => {}).finally(() => {
    state.previewing.delete(next.asset_id);
    const queued = state.previewQueue.values().next().value;
    if (queued && live()) queuePreview(host, state, queued);
  });
}

function observePreview(host: any, state: EditorState, row: ModelAssetRow, element?: Element) {
  if (!element || state.art.has(row.asset_id) || !state.open) return;
  state.observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const candidate = state.visible.get(entry.target);
      state.observer?.unobserve(entry.target);
      state.visible.delete(entry.target);
      if (candidate) queuePreview(host, state, candidate);
    }
  });
  state.visible.set(element, row);
  state.observer.observe(element);
}

export function renderLabModelButton(runtime: any) {
  const host = runtime.host, label = strings(host);
  if (!host._canEdit || host._haModelAssetsApi !== 1 || !host.planHost.capabilities.decorAssets) return nothing;
  const open = async () => {
    const state = editor(host), live = captureWriteAuthority(host);
    ensureSettingsDialogStyles(host);
    state.open = true;
    state.space = host._space;
    state.busy = true;
    state.error = '';
    host.requestUpdate();
    try {
      const response = await host.planHost.request({ type: 'houseplan/assets/list' }) as { assets?: unknown[] };
      if (!live() || !state.open) return;
      state.assets = readModelAssets(response);
      state.count = response.assets?.length ?? 0;
      state.total = (response.assets ?? []).reduce<number>((sum, row) => {
        const value = Number((row as { bytes?: unknown } | null)?.bytes);
        return sum + (Number.isFinite(value) && value > 0 ? value : 0);
      }, 0);
      if (state.assets.length && !state.assets.some(row => row.asset_id === state.selected)) select(state, state.assets[0]);
      state.busy = false;
      host.requestUpdate();
    } catch {
      if (live()) state.error = label('error');
    } finally {
      if (live()) { state.busy = false; host.requestUpdate(); }
    }
  };
  return html`<button class="btn dtool" data-hp="tool" data-tool="model3d" data-editor-palette="model3d"
    aria-label=${label('title')} data-hp-tooltip=${label('title')} @click=${open}>
    <ha-icon icon="mdi:cube-outline"></ha-icon><span class="ml">${label('title')}</span></button>`;
}

export function renderLabModels(runtime: any) {
  const host = runtime.host, state = editor(host), label = strings(host);
  if (state.open && (state.space !== host._space || host._mode !== 'decor' || !host._canEdit)) {
    state.open = false;
    state.observer?.disconnect();
    state.visible.clear();
    state.previewQueue.clear();
  }
  const active = state.dialog?.space === host._space && host._canEdit && host._mode === 'decor'
    ? state.dialog : undefined;
  if (state.upload && !(state.upload.replace ? active : state.open)) state.upload = undefined;
  const dialog = active?.draft;
  const close = () => {
    state.open = false;
    if (state.upload?.replace === false) state.upload = undefined;
    state.observer?.disconnect();
    state.visible.clear();
    state.previewQueue.clear();
    host.requestUpdate();
  };
  const closeProperties = () => {
    state.dialog = undefined;
    if (state.upload?.replace) state.upload = undefined;
    host.requestUpdate();
  };
  const imperial = Boolean(host._imperial), unit = imperial ? 'in' : 'cm';
  const factor = CM_PER_PLAN_UNIT;
  const planBounds: SceneHeightBounds = [.1, CANVAS_LIMIT];
  const display = (value: number) => sceneHeightText(Number(value.toFixed(2)), imperial);
  const measure = (inputs: MeasureInputs, name: ModelMeasure, value: number, bounds: SceneHeightBounds) => {
    const raw = inputs[name];
    if (raw === undefined) return sceneHeightContains(value, bounds) ? value : undefined;
    const parsed = sceneHeightInput(raw, imperial, bounds);
    return parsed.ok ? parsed.value : undefined;
  };
  const input = (inputs: MeasureInputs, name: ModelMeasure, value: number, bounds: SceneHeightBounds, help?: ModelLabel) =>
    html`<div class="hpf-field"><label class="hpf-label">${label(name)}${help ?
      html`<hp-help .text=${label(help)}></hp-help>` : nothing}</label><div class="colorrow">
      <input class="hpf-input namein" data-model-field=${name} type="number"
        min=${sceneHeightText(bounds[0], imperial)} max=${sceneHeightText(bounds[1], imperial)} step="any"
        .value=${inputs[name] ?? display(value)}
        @input=${(event: Event) => { inputs[name] = (event.target as HTMLInputElement).value; host.requestUpdate(); }}/>
      <span>${unit}</span>
    </div></div>`;
  const used = (row: ModelAssetRow) => row.used_by?.length ?? 0;
  const upload = async (event: Event, replace: boolean) => {
    const control = event.target as HTMLInputElement, file = control.files?.[0];
    if (!file || state.busy || state.upload?.pending) return;
    control.value = '';
    const live = captureWriteAuthority(host);
    const space = host._space;
    const attempt: UploadAttempt = { replace };
    state.upload = attempt;
    const current = () => live() && state.upload === attempt && space === host._space
      && host._mode === 'decor' && host._canEdit && (replace ? state.dialog === active : state.open);
    const explain = (failure: ModelUploadFailure) => {
      attempt.error = modelUploadMessage(langOf(host._presentation, host._config?.language), failure);
    };
    state.error = '';
    if (!/\.glb$/i.test(file.name) || !file.size || file.size > MAX_MODEL_BYTES) {
      explain(!/\.glb$/i.test(file.name) ? { kind: 'fileType' }
        : file.size === 0 ? { kind: 'emptyFile' } : { kind: 'fileBytes', limit: MAX_MODEL_BYTES });
      host.requestUpdate();
      return;
    }
    attempt.pending = true;
    host.requestUpdate();
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const response = await host.planHost.http.request('/api/houseplan/assets/upload', { method: 'POST', body: form });
      const data = await response.json().catch(() => undefined);
      if (!current()) return;
      const row = readModelAssets({ assets: [data?.asset] })[0];
      if (!response.ok || !row) {
        explain(modelUploadFailure(response.status, data));
        return;
      }
      rememberModelAsset(host, row);
      if (replace && state.dialog && dialog) {
        state.dialog.draft = { ...dialog, name: row.name, asset_id: row.asset_id };
      } else {
        state.assets = [row, ...state.assets.filter(value => value.asset_id !== row.asset_id)];
        if (!data.reused) { state.count++; state.total += row.bytes; }
        select(state, row);
      }
      if (!replace) queuePreview(host, state, row);
    } catch {
      if (current()) explain({ kind: 'connection' });
    } finally {
      attempt.pending = false;
      if (current()) host.requestUpdate();
    }
  };
  const remove = async (row: ModelAssetRow) => {
    const live = captureWriteAuthority(host);
    try {
      await host.planHost.request({ type: 'houseplan/assets/delete', asset_id: row.asset_id });
      if (!live() || !state.open) return;
      state.assets = state.assets.filter(value => value.asset_id !== row.asset_id);
      state.art.delete(row.asset_id);
      state.count--;
      state.total -= row.bytes;
      if (state.selected === row.asset_id) state.selected = '';
    } catch {
      if (live()) state.error = used(row) ? label('inUse') : label('error');
    } finally {
      if (live()) host.requestUpdate();
    }
  };
  const placementSize = {
    w: measure(state.sizeInputs, 'length', state.size.w, planBounds),
    d: measure(state.sizeInputs, 'width', state.size.d, planBounds),
    h: measure(state.sizeInputs, 'height', state.size.h, FURNITURE_HEIGHT_BOUNDS),
  };
  const save = () => {
    if (!active || !dialog || !host._curSpaceCfg || !host._canEdit) return;
    const w = measure(active.inputs, 'length', dialog.w * factor, planBounds);
    const h = measure(active.inputs, 'width', dialog.h * factor, planBounds);
    const height = measure(active.inputs, 'height', dialog.height_cm, FURNITURE_HEIGHT_BOUNDS);
    const elevation = measure(active.inputs, 'elevation', dialog.elevation_cm, FURNITURE_ELEVATION_BOUNDS);
    const angle = dialog.angle ?? 0;
    const wide = w === undefined || active.inputs.length === undefined
      ? dialog : patchDecorProperties(dialog, 'w', w);
    const sized = !wide || h === undefined || active.inputs.width === undefined
      ? wide : patchDecorProperties(wide, 'h', h);
    if (w === undefined || h === undefined || height === undefined || elevation === undefined
        || !sized || sized.kind !== 'model3d' || !sceneHeightContains(angle, [-360, 360])) {
      state.error = label('invalidNumber');
      host.requestUpdate();
      return;
    }
    const changed = { ...sized, height_cm: height, elevation_cm: elevation };
    const before = runtime._geometrySnapshot();
    host._curSpaceCfg.decor = host._decorList.map((shape: DecorModel3d) => shape.id === dialog.id ? changed : shape);
    closeProperties();
    runtime._recordGeometry(label('changed'), before);
    runtime._saveConfig();
  };
  const place = async () => {
    const row = state.assets.find(asset => asset.asset_id === state.selected);
    const { w, d, h } = placementSize;
    if (!row || !host._canEdit || w === undefined || d === undefined || h === undefined) return;
    const live = captureWriteAuthority(host), space = host._space;
    state.busy = true;
    host.requestUpdate();
    try {
      const asset = await loadModelAsset(host, row).catch(() => null);
      if (!live() || !state.open || host._space !== space || host._mode !== 'decor') return;
      host._decorImagePalette = { asset_id: row.asset_id, name: row.name, width: 0, height: 0, bytes: row.bytes,
        mime: 'image/png', url: asset?.topView ?? thumbnail,
        modelPlacement: { widthCm: w, depthCm: d, heightCm: h } };
      host._decorTool = 'image';
      close();
    } catch {
      if (live() && state.open) state.error = label('missing');
    } finally {
      state.busy = false;
      if (live()) host.requestUpdate();
    }
  };
  const busy = state.busy || !!state.upload?.pending;
  const uploadControl = (replace: boolean) => html`<label class="btn imageupload"><ha-icon icon="mdi:upload"></ha-icon>
    ${label(busy ? 'loading' : replace ? 'replace' : 'upload')}
    <input type="file" accept=".glb,model/gltf-binary" ?disabled=${busy} @change=${(event: Event) => upload(event, replace)}/></label>`;
  const error = (replace: boolean) => {
    const message = (state.upload?.replace === replace ? state.upload.error : undefined) ?? state.error;
    return message ? html`<div role="alert" class="habindingbanner">${message}</div>` : nothing;
  };
  return html`
    ${dialogPresence(state.open ? html`<hp-dialog form-shell settings-layout class="ui-dialog" wide data-kind="model" data-model-dialog="catalog" .hass=${host._presentation}
      .title=${label('title')} icon="mdi:cube-outline" @hp-close=${close}>
      <div class="body hpf-form" style="display:grid;gap:16px;padding:20px">
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">${uploadControl(false)}
          <span style="font-size:12px;color:var(--secondary-text-color)">${state.count} / 200 ${label('files')} ·
            ${(state.total / 1048576).toFixed(2)} / 256 MiB</span></div>
        <p class="rhint">${label('intro')}</p>${error(false)}
        <div style="display:grid;gap:8px">${state.assets.map(row => {
          const [w, h, d] = modelSize(row);
          return html`<div style="display:flex;gap:8px;align-items:stretch">
            <button class="btn" aria-pressed=${state.selected === row.asset_id}
              style="flex:1;justify-content:flex-start;text-align:left;min-height:96px;gap:14px"
              @click=${() => { select(state, row); host.requestUpdate(); }}>
              <img src=${state.art.get(row.asset_id) ?? thumbnail} alt="" width="96" height="80"
                ${ref(element => observePreview(host, state, row, element))}
                style="display:block;flex:0 0 96px;object-fit:contain;background:var(--secondary-background-color,#f5f5f5)"/>
              <span style="display:grid;gap:4px"><strong>${row.name}</strong>
              <small>${[w, d, h].map(v => display(v * 100)).join(' × ')} ${unit} ·
                ${row.model.triangles} ${label('triangles')} ${used(row) ? `· ${used(row)} ${label('placements')}` : ''}</small></span></button>
            <button class="btn ghost" aria-label=${label('remove')} data-hp-tooltip=${label(used(row) ? 'inUse' : 'remove')}
              ?disabled=${!!used(row)} @click=${() => remove(row)}><ha-icon icon="mdi:delete-outline"></ha-icon></button>
          </div>`;
        })}</div>
        ${state.selected ? html`<div class="hpf-section-title">${label('dimensions')}</div>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px">
            ${input(state.sizeInputs, 'length', state.size.w, planBounds)}
            ${input(state.sizeInputs, 'width', state.size.d, planBounds)}
            ${input(state.sizeInputs, 'height', state.size.h, FURNITURE_HEIGHT_BOUNDS)}
          </div>
          ${Object.values(placementSize).some(v => v !== undefined && (v < 1 || v > 1000)) ?
            html`<p class="habindingbanner">${label('units')}</p>` : nothing}` : nothing}
      </div><div class="row" slot="footer"><button class="btn ghost" @click=${close}>${label('close')}</button>
        <span class="spacer"></span><button class="btn on" ?disabled=${!state.selected || busy || Object.values(placementSize).some(v => v === undefined)}
          data-model-action="place" @click=${place}><ha-icon icon="mdi:cursor-default-click-outline"></ha-icon>${label('place')}</button></div>
    </hp-dialog>` : nothing)}
    ${dialogPresence(dialog && active ? html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" data-kind="model" data-model-dialog="properties" .hass=${host._presentation}
      .title=${dialog.name} icon="mdi:cube-outline" @hp-close=${closeProperties}>
      <div class="body hpf-form" style="padding:20px;display:grid;gap:16px">
        <div class="hpf-section-title">${label('properties')}</div>
        ${input(active.inputs, 'length', dialog.w * factor, planBounds)}
        ${input(active.inputs, 'width', dialog.h * factor, planBounds)}
        <div class="hpf-field"><label>${label('rotation')}</label><div class="colorrow">
          <input class="hpf-input" data-model-field="rotation" type="number" min="-360" max="360" .value=${String(dialog.angle ?? 0)}
            @input=${(event: Event) => dialog.angle = (event.target as HTMLInputElement).valueAsNumber}/><span>°</span></div></div>
        <div class="hpf-section-title">3D</div>
        ${input(active.inputs, 'height', dialog.height_cm, FURNITURE_HEIGHT_BOUNDS, 'heightHelp')}
        ${input(active.inputs, 'elevation', dialog.elevation_cm, FURNITURE_ELEVATION_BOUNDS, 'elevationHelp')}
        ${modelStatus(host, dialog.id) === 'over-budget' ? html`<p class="rhint">${label('budget')}</p>` : nothing}
        ${['missing', 'decode-error', 'timeout', 'prepare-error'].includes(modelStatus(host, dialog.id) ?? '') ?
          html`<p class="rhint">${label('missing')}</p>${uploadControl(true)}` : nothing}
        ${error(true)}
      </div><div class="row" slot="footer"><button class="btn ghost" @click=${closeProperties}>${label('cancel')}</button>
        <span class="spacer"></span><button class="btn on" ?disabled=${!!state.upload?.pending} data-model-action="save" @click=${save}>${label('save')}</button></div>
    </hp-dialog>` : nothing)}`;
}
