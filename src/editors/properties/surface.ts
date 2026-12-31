import { touchEditorHints } from '../../editor-touch-hints';
import { editorZoom } from '../../editor-zoom';
import '../furniture-surface';
import type { HouseplanMode } from '../../mode-transition';
import { emptySketch } from './empty-sketch';
import { editSurface, parseSurfaceEdit, type SurfaceSlot, type SurfaceMaps } from '../../furniture-patterns';
import { html, nothing, svg, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { unitInput, colorField } from '../form-kit';
import type { ColorPickerLabels } from '../../hp-color-opacity';
import type { InspectorPalette } from '../../inspector-palette';
import { roundedInput, type PropertiesFieldController } from './controller';
import type { PropertiesString } from './strings';
import { propertiesColorDraft, editPropertiesColor } from './color-draft';
import { groupColorDraft, readGroupColorDraft, editGroupColor, pickerGroupColor, parseGroupColor } from './group-color-draft';
import type { DecorGroupColorState } from '../decor/group-edit';

export interface PropertiesField {
  key: string; label: PropertiesString;
  value: number | string | boolean | { color: string; opacity: number; noFill?: boolean } | DecorGroupColorState | null;
  mode?: 'readonly' | 'disabled'; unit?: 'cm' | '%' | '°' | '';
  min?: number; max?: number; step?: number; placeholder?: number; allowToCeiling?: boolean;
  material?:{slot:SurfaceSlot;maps:SurfaceMaps};
  control?: 'material' | 'color' | 'finish' | 'group-color' | 'select' | 'text' | 'toggle' | 'action' | 'choices';
  wide?: boolean; action?: string; icon?: string;
  options?: { value: string; label: string }[];
  reason?: PropertiesString;
  section?: PropertiesString;
}
export interface PropertiesGroup {
  key: string; title?: PropertiesString; icon?: string; fields: PropertiesField[]; hint?: PropertiesString;
  initiallyCollapsed?: boolean;
}
export interface PropertiesAction {
  key: string; label: PropertiesString | { text: string }; icon: string; disabled?: PropertiesString; busy?: boolean;
  wide?: boolean;
}
export interface PropertiesSurface {
  title: string; meta: string; groups: PropertiesGroup[]; actions: PropertiesAction[];
}
export interface PropertiesSurfacePort {
  objectFooter?: TemplateResult | typeof nothing;
  mode: HouseplanMode;
  compact?: { side: 'bottom'; close(): void };
  t(key: PropertiesString, vars?: Record<string, string | number>): string;
  imperial: boolean; language?:string; dark?: boolean; inlineColors: boolean; controller: PropertiesFieldController; pickerLabels: ColorPickerLabels;
  inspector: InspectorPalette;
  geometryHint?(key?:PropertiesString):unknown;
  action(key: string): void;
  edit(field: PropertiesField, raw: string): void;
  number(field: PropertiesField, value: number): string;
  textSelection(input: HTMLTextAreaElement): void;
  insertVariable(): void;
  mayFinish(): boolean;
}

/** Small outline icons follow the approved panel artwork, not the device icon theme. */
const paths: Record<string, string> = {
  position: 'M5 3v16h16M5 3 2 6M5 3l3 3m13 13-3-3m3 3-3 3',
  geometry: 'M3 3h6M3 3v6m18 12h-6m6 0v-6M3 3l7 7m11 11-7-7',
  appearance: 'M21 12h-5a3 3 0 0 0-3 3v6',
  close: 'm6 6 12 12M6 18 18 6', lock: 'M8 10V7a4 4 0 1 1 8 0v3',
  copy: 'M16 8V3H3v13h5', delete: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  settings: 'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2',
  reset: 'M3 8h11a7 7 0 0 1 0 14M3 8l5-5M3 8l5 5',
  unlink: 'M3 3l18 18M10 15l-3 3a4 4 0 0 1-6-6l3-3m10 0 3-3a4 4 0 0 1 6 6l-3 3M8 16l2-2m4-4 2-2',
  link: 'm8 15-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m5 3 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0M8 16l8-8',
  image: 'M3 18l6-6 4 4 3-4 5 5', variable: 'M8 3H6a2 2 0 0 0-2 2v4l-2 3 2 3v4a2 2 0 0 0 2 2h2M16 3h2a2 2 0 0 1 2 2v4l2 3-2 3v4a2 2 0 0 1-2 2h-2M10 9l4 6m0-6-4 6',
  swap: 'M4 7h15l-4-4m4 4-4 4M20 17H5l4-4m-4 4 4 4',
  plus: 'M12 4v16M4 12h16', temperature: 'M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0ZM12 8v10',
  text: 'M4 5V3h16v2M12 3v18M8 21h8', door: 'M5 21V3h14v18M8 21V6l8-2v17ZM13 13h.1',
  flip_h: 'M12 2v20M3 6v12l6-6Zm18 0v12l-6-6Z', flip_v: 'M2 12h20M6 3h12l-6 6Zm0 18h12l-6-6Z',
  front: 'M4 3h16M12 21V7m-6 6 6-6 6 6', back: 'M4 21h16M12 3v14m-6-6 6 6 6-6',
  chevron: 'm6 9 6 6 6-6', check: 'm4 12 5 5L20 6',
};
export function propertiesIcon(kind: string): TemplateResult {
  return svg`<svg class="hp-prop-icon" viewBox="0 0 24 24" aria-hidden="true"><path d=${paths[kind] ?? paths.geometry}></path>
    ${kind === 'lock' ? svg`<rect x="5" y="10" width="14" height="11" rx="2"></rect>` : nothing}
    ${kind === 'copy' ? svg`<rect x="8" y="8" width="13" height="13" rx="2"></rect>` : nothing}
    ${kind === 'appearance' ? svg`<circle cx="12" cy="12" r="9"></circle><circle cx="8" cy="8" r="1"></circle><circle cx="15" cy="7" r="1"></circle><circle cx="7" cy="14" r="1"></circle>` : nothing}
    ${kind === 'settings' ? svg`<circle cx="12" cy="12" r="4"></circle>` : nothing}
    ${kind === 'model_3d' ? svg`<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/>` : nothing}
    ${kind === 'image' ? svg`<rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8" cy="8" r="1.5"></circle>` : nothing}
  </svg>`;
}

function fieldView(field: PropertiesField, port: PropertiesSurfacePort): TemplateResult {
  const { controller, t } = port;
  const draft = controller.get(field.key);
  const label = t(field.label), id = `hp-property-${field.key}`;
  const disabled = field.mode === 'disabled', readonly = field.mode === 'readonly';
  const pending = !!controller.draft?.pending;
  const blur = (event: FocusEvent) => {
    const control = event.currentTarget as HTMLElement;
    if (!port.mayFinish() || control.contains(event.relatedTarget as Node | null)) return;
    const active = controller.get(field.key);
    if (!active || active.pending) return;
    if (!field.control) {
      const rounded = roundedInput(active.raw);
      if (rounded !== active.raw) port.edit(field, rounded);
    }
    controller.validate(field.key, true);
  };
  const value = draft?.raw ?? (typeof field.value === 'number' ? port.number(field, field.value) : String(field.value ?? ''));
  const hint = field.placeholder === undefined ? undefined : port.number(field, field.placeholder);
  const toCeiling = field.allowToCeiling && (draft ? draft.raw === 'ceiling' : field.value == null);
  const placeholder = toCeiling ? '—' : port.language === 'ru' ? hint?.replace('.', ',') : hint;
  let control: TemplateResult;
  if (field.key === 'wall_scope' && field.options?.length) {
    const rooms = field.options;
    return html`<div class="hp-prop-field wide" data-property="wall_scope">
      <label class="hp-wall-scope"><input data-hp="field" data-field="properties-wall-scope" type="checkbox"
        .checked=${!!value} ?disabled=${disabled || readonly || pending}
        @change=${(e: Event) => port.edit(field, (e.target as HTMLInputElement).checked ? rooms[0].value : '')} />${label}</label>
      ${value && rooms.length > 1 ? html`<hp-settings-select><select data-hp="field" data-field="properties-wall-room"
        aria-label=${label} ?disabled=${disabled || readonly || pending}
        @change=${(e: Event) => port.edit(field, (e.target as HTMLSelectElement).value)}>
        ${rooms.map(room => html`<option value=${room.value} .selected=${room.value === value}>${room.label}</option>`)}
      </select></hp-settings-select>` : nothing}
      ${draft?.error ? html`<div class="hp-prop-error" role="alert">${t(draft.error.key as PropertiesString, draft.error.values)}</div>` : nothing}
    </div>`;
  }
  if(field.control==='material' && field.material){
    const { slot, maps } = field.material;
    const edit = parseSurfaceEdit(draft?.raw);
    return html`<div class="hp-prop-field wide" data-property=${field.key} ?data-edited=${!!draft && !draft.error}>
      <hp-furniture-surface compact .inspector=${port.inspector} data-material=${slot.key} .finishSlot=${slot}
        .maps=${edit ? { ...maps, ...editSurface(maps, slot.key, edit) } : maps} .label=${label} .lang=${port.language}
        .pickerLabels=${port.pickerLabels} .disabled=${disabled||readonly||pending}
        @hp-surface-edit=${(e:CustomEvent<string>)=>port.edit(field,e.detail)}></hp-furniture-surface>
      ${draft?.error ? html`<div class="hp-prop-error" role="alert">${t(draft.error.key as PropertiesString, draft.error.values)}</div>` : nothing}
    </div>`;
  }
  if (field.control === 'finish') {
    control = html`<div class="hp-prop-control"><hp-color-opacity .inspector=${port.inspector} id=${id} data-hp="field" data-field=${`properties-${field.key}`}
      .label=${label} .triggerLabel=${label} .color=${value} .showOpacity=${false}
      .pickerLabels=${port.pickerLabels} .readout=${value.toUpperCase()} hide-label flat-swatch
      .disabled=${disabled || readonly || pending}
      @hp-color-opacity-change=${(e:CustomEvent<{color:string}>) => port.edit(field,e.detail.color)}>
      </hp-color-opacity></div>`;
  } else if (field.control === 'group-color') {
    const initial = field.value as DecorGroupColorState;
    const state = readGroupColorDraft(draft?.raw ?? '') ?? groupColorDraft(initial);
    const color = state.touchedColor ? state.hex : initial.color;
    const opacity = state.touchedOpacity ? Number(state.alpha) / 100 : initial.opacity;
    const parsed = parseGroupColor(JSON.stringify(state), field.key === 'fill' ? 'fill' : 'stroke');
    control = colorField({ hex: state.hex, opacity: opacity ?? 1, opacityLabel: t('opacity'), alphaOnly: initial.alphaOnly,
      disabled: pending, inputs: { name: field.key, hex: state.hex, opacity: state.alpha,
        hexLabel: `${label}: ${port.pickerLabels.hex}`, placeholder: t('mixed_values'),
        hexInvalid: state.touchedColor && !parsed.ok, opacityInvalid: state.touchedOpacity && !parsed.ok,
        onHex: raw => port.edit(field, editGroupColor(state, 'hex', raw)),
        onOpacity: raw => port.edit(field, editGroupColor(state, 'opacity', raw)) },
      picker: html`<hp-color-opacity .inspector=${port.inspector} data-hp="field" data-field=${`properties-${field.key}`}
        .label=${label} .color=${color ?? ''} .opacity=${opacity ?? 1} .opacityLabel=${t('opacity')} .mixedColor=${color === null} .mixedOpacity=${opacity === null}
        .mixedLabel=${t('mixed_values')} .alphaOnly=${initial.alphaOnly} .reportTouched=${true}
        .pickerLabels=${port.pickerLabels} .disabled=${pending} hide-label flat-swatch compact-swatch
        @hp-color-opacity-change=${(e: CustomEvent) => port.edit(field, pickerGroupColor(state, e.detail))}></hp-color-opacity>` });
  } else if (field.control === 'color') {
    const state = propertiesColorDraft(draft?.raw ?? JSON.stringify(field.value));
    const color = state?.value;
    control = disabled || !color ? html`<div class="hp-prop-control hp-prop-color hpf-colorfield" aria-disabled="true"><span class="hp-prop-swatch hp-prop-swatch-empty hpf-empty-swatch"></span><span>—</span></div>`
      : colorField({ hex: color.color.toUpperCase(), valueLabel: color.noFill ? t('no_fill') : undefined, opacity: color.opacity,
        opacityLabel: t('opacity'), disabled: pending,
        inputs: port.inlineColors && state ? { name: field.key, hex: state.hex, opacity: state.opacity,
          hexLabel: `${label}: ${port.pickerLabels.hex}`, hexInvalid: state.hexInvalid, opacityInvalid: state.opacityInvalid,
          onHex: raw => port.edit(field, editPropertiesColor(state, 'hex', raw)),
          onOpacity: raw => port.edit(field, editPropertiesColor(state, 'opacity', raw)) } : undefined,
        picker: html`<hp-color-opacity .inspector=${port.inspector} data-hp="field" data-field=${`properties-${field.key}`} .label=${label} .color=${color.color} .opacity=${color.opacity} .opacityLabel=${t('opacity')}
          .allowNoFill=${color.noFill !== undefined} .noFill=${color.noFill ?? false} .noFillLabel=${t('no_fill')}
          .pickerLabels=${port.pickerLabels} .disabled=${pending} hide-label flat-swatch compact-swatch
          @hp-color-opacity-change=${(e: CustomEvent) => port.edit(field, JSON.stringify(e.detail))}></hp-color-opacity>` });
  } else if (field.control === 'action') control = html`<button data-hp="field" data-field=${`properties-${field.key}`} id=${id} type="button" class="hp-prop-settings" ?disabled=${disabled || pending}
      @click=${() => port.action(field.action ?? field.key)}>${propertiesIcon(field.icon ?? 'settings')}${label}</button>`;
  else if (field.control === 'choices') control = html`<div class="hp-prop-choices" role="group" aria-label=${label}>
      ${field.options?.map(option => html`<button data-hp="field" data-field=${`properties-${field.key}`} data-value=${option.value} type="button" class="hp-prop-choice ${value === option.value ? 'active' : ''}"
        aria-pressed=${String(value === option.value)} ?disabled=${disabled || readonly || pending}
        @click=${() => port.edit(field, option.value)}>${option.label}</button>`)}</div>`;
  else if (field.control === 'select') control = html`<select data-hp="field" data-field=${`properties-${field.key}`} id=${id} class="hp-prop-control" aria-label=${label} ?disabled=${disabled || readonly || pending}
      .value=${value} @change=${(e: Event) => port.edit(field, (e.target as HTMLSelectElement).value)}>
      ${field.options?.map(option => html`<option value=${option.value} ?selected=${value===option.value}>${option.label}</option>`)}</select>`;
  else if (field.control === 'toggle') control = html`<button data-hp="field" data-field=${`properties-${field.key}`} id=${id} type="button" class="hp-prop-choice ${value === 'true' ? 'active' : ''}"
      aria-label=${label} aria-pressed=${String(value === 'true')} ?disabled=${disabled || readonly || pending}
      data-hp-tooltip=${field.icon ? label : nothing}
      @click=${() => port.edit(field, String(value !== 'true'))}>${field.icon ? propertiesIcon(field.icon) : nothing}<span>${label}</span></button>`;
  else if (field.control === 'text') control = html`<textarea data-hp="field" data-field=${`properties-${field.key}`} id=${id} class="hp-prop-text" rows="2" maxlength="200" aria-label=${label} ?disabled=${pending || disabled || readonly}
      .value=${value} @input=${(e: Event) => port.edit(field, (e.target as HTMLTextAreaElement).value)}
      @select=${(e: Event) => port.textSelection(e.target as HTMLTextAreaElement)}
      @keyup=${(e: Event) => port.textSelection(e.target as HTMLTextAreaElement)}
      @click=${(e: Event) => port.textSelection(e.target as HTMLTextAreaElement)}></textarea>`;
  else control = disabled || (field.value === null && field.placeholder === undefined) ? html`<div class="hp-prop-control" aria-disabled="true"><span>—</span><span class="hp-prop-unit hpf-unit-label">${field.unit === 'cm' ? t(port.imperial ? 'inch' : 'cm') : field.unit}</span></div>`
    : unitInput({ id, fieldId: `properties-${field.key}`, value: toCeiling ? '' : value,
      placeholder, unit: field.unit === 'cm' ? t(port.imperial ? 'inch' : 'cm') : field.unit ?? '',
      min: field.min === undefined ? undefined : field.min / (port.imperial && field.unit === 'cm' ? 2.54 : 1),
      max: field.max === undefined ? undefined : field.max / (port.imperial && field.unit === 'cm' ? 2.54 : 1),
      step: field.step === undefined ? 'any' : field.step / (port.imperial && field.unit === 'cm' ? 2.54 : 1), ariaLabel: label,
      readonly, invalid: !!draft?.error, disabled: pending || toCeiling, preserveBadInput: value === '#invalid',
      onInput: (raw, input) => port.edit(field, input.validity.badInput ? '#invalid' : raw) });
  return html`${field.section ? html`<div class="hp-prop-feature-label">${t(field.section)}</div>` : nothing}<div class="hp-prop-field ${field.mode ?? ''} ${field.control === 'text' || field.wide ? 'wide' : ''} ${field.control === 'group-color' ? 'hp-prop-group-color' : ''}" data-property=${field.key} ?data-edited=${!!draft && !draft.error}
      @focusout=${blur} title=${field.reason ? t(field.reason) : nothing}>
    ${field.control === 'text' || field.control === 'toggle' || field.control === 'action' ? nothing : html`<label for=${id}>${label}${readonly ? propertiesIcon('lock') : nothing}</label>`}
    ${control}
    ${field.allowToCeiling ? html`<label class="hp-wall-scope">
      <input type="checkbox" data-hp="field" data-field="properties-to-ceiling" .checked=${!!toCeiling}
        ?disabled=${disabled || readonly || pending}
        @change=${(event: Event) => port.edit(field, (event.target as HTMLInputElement).checked ? 'ceiling'
          : port.number(field, typeof field.value === 'number' ? field.value : field.placeholder!))} />${t('to_ceiling')}
    </label>` : nothing}
    ${field.control === 'text' ? html`<button data-hp="action" data-action="properties-insert-variable" type="button" class="hp-prop-variable" ?disabled=${disabled || readonly || pending} @pointerdown=${(e: Event) => e.preventDefault()}
      @click=${() => port.insertVariable()}>${propertiesIcon('variable')}${t('insert_variable')}</button>` : nothing}
    ${draft?.error ? html`<div class="hp-prop-error" role="alert">${t(draft.error.key as PropertiesString, draft.error.values)}</div>` : nothing}
  </div>`;
}

/** Use the same catalog and writers as the full editor. Only regroup their controls. */
function panelGroups(model: PropertiesSurface): PropertiesGroup[] {
  const relevant = (field: PropertiesField) => field.mode !== 'disabled' || !!field.reason;
  const groups = model.groups.map(group => ({ ...group, fields: group.fields.filter(relevant) }));
  const geometry = groups.find(group => group.key === 'geometry');
  const features = groups.find(group => group.key === 'features');
  const appearance = groups.find(group => group.key === 'appearance');
  if (geometry && features) {
    const vertical = features.fields.filter(field => /^(furniture|model)_(height|elevation)$/.test(field.key));
    const reflection = features.fields.filter(field => field.icon === 'flip_h' || field.icon === 'flip_v');
    if (vertical.length === 2) {
      const index = geometry.fields.findIndex(field => field.key === 'angle');
      geometry.fields.splice(index < 0 ? geometry.fields.length : index, 0, ...vertical.map(field => ({ ...field, wide: false })));
    }
    if (reflection.length === 2) geometry.fields.push(...reflection);
    features.fields = features.fields.filter(field => !(vertical.length === 2 && vertical.includes(field))
      && !(reflection.length === 2 && reflection.includes(field)));
  }
  if (appearance) {
    const materials = appearance.fields.filter(field => field.control === 'material');
    if (materials.length) {
      appearance.fields = appearance.fields.filter(field => field.control !== 'material');
      groups.splice(groups.indexOf(appearance), 0, { key: 'materials', title: 'materials', icon: 'model_3d', fields: materials });
    }
  }
  return groups.filter(group => group.fields.length || group.hint && group.hint !== 'center_hint');
}

function groupFields(group: PropertiesGroup, port: PropertiesSurfacePort, buttons?: TemplateResult[]): TemplateResult {
  const reflection = group.key === 'geometry' ? group.fields.filter(field => field.icon === 'flip_h' || field.icon === 'flip_v') : [];
  return html`<div class="hp-prop-fields">
    ${repeat(group.fields.filter(field => !reflection.includes(field)), field => field.key, field => fieldView(field, port))}
    ${reflection.length ? html`<div class="hp-prop-field hp-prop-reflection">
      <label>${port.t('reflection')}</label>
      <div class="hp-prop-choices">${reflection.map(field => fieldView({ ...field, section: undefined }, port))}</div>
    </div>` : nothing}
    ${buttons}
  </div>`;
}

export function renderPropertiesSurface(model: PropertiesSurface, port: PropertiesSurfacePort, inert: boolean): TemplateResult {
  const { t, controller } = port;
  const groups = panelGroups(model);
  const empty = model.title === t('empty') && !model.meta;
  const pending = !!controller.draft?.pending;
  const editable = groups.some(group => group.fields.some(field => !field.mode && field.control !== 'action'));
  const tools: PropertiesAction[] = [], order: PropertiesAction[] = [], actions: PropertiesAction[] = [];
  for (const action of model.actions) {
    if (action.key === 'decor-copy' || action.key === 'delete') tools.push(action);
    else if (action.key === 'decor-front' || action.key === 'decor-back') order.push(action);
    else actions.push(action);
  }
  const actionButton = (action: PropertiesAction, compact = false) => {
    const label = typeof action.label === 'string' ? t(action.label) : action.label.text;
    return html`
    <button data-hp="action" data-action=${`properties-${action.key}`} type="button"
      class="hp-prop-action ${action.key} ${action.key === 'delete' ? 'danger' : ''}"
      aria-label=${label} aria-disabled=${String(inert || pending || !!action.busy || !!action.disabled)} ?disabled=${inert || pending || action.busy}
      data-hp-tooltip=${action.disabled ? t(action.disabled) : compact ? label : nothing}
      @click=${() => { if (!action.disabled) port.action(action.key); }}>
      ${propertiesIcon(action.icon)}${compact ? nothing : html`<span>${label}</span>`}</button>`;
  };
  const keydown = (event: KeyboardEvent) => {
    if (!port.mayFinish() || event.defaultPrevented || event.isComposing) return;
    const target = event.target as HTMLElement;
    if (event.key === 'Escape' && controller.draft) {
      event.preventDefault(); event.stopPropagation(); controller.cancel();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault(); event.stopPropagation(); void controller.finish();
    } else if (target.matches('input,textarea,select')) {
      event.stopPropagation();
      if (event.key === 'Enter' && target.matches('input')) { event.preventDefault(); target.blur(); }
    }
  };
  /* css-uses {"owner":"renderPropertiesSurface","kind":"class","values":["position","geometry","appearance","materials","features","copy","delete","replace","display_device","decor-front","decor-back","decor-copy"],"reason":"Finite group and action keys emitted by the Properties catalog"} */
  return html`<aside class="hp-properties" data-compact=${port.compact?.side ?? nothing} ?data-draft=${!!controller.draft}
    data-theme=${port.dark == null ? 'auto' : port.dark ? 'dark' : 'light'} data-hp="properties-panel" aria-label=${t('title')} ?inert=${inert}
    aria-busy=${String(pending)} @keydown=${keydown} @pointerdown=${(e: Event) => e.stopPropagation()}
    @click=${(e: Event) => e.stopPropagation()} @wheel=${(e: Event) => e.stopPropagation()}>
    <header class="hp-prop-head">
      ${port.compact ? editorZoom : nothing}
      <div class="hp-prop-name"><div class="hp-prop-title" title=${model.title}>${model.title}</div>
        ${model.meta ? html`<div class="hp-prop-meta" title=${model.meta}>${model.meta}</div>` : nothing}
      </div>
      ${empty ? nothing : html`<div class="hp-prop-tools">
        ${tools.map(action => actionButton(action, true))}
        ${port.compact ? html`<button data-hp="action" data-action="properties-close" type="button" class="hp-prop-action"
          ?disabled=${inert || pending} aria-label=${t('close')} data-hp-tooltip=${t('close')}
          @click=${port.compact.close}>${propertiesIcon('close')}</button>` : nothing}
      </div>`}
    </header>
    <div class="hp-prop-scroll" ?data-empty=${empty}>
      ${empty ? html`<div class="hp-prop-group"><p class="hp-prop-hint">${t('empty_hint')}</p>
        ${port.geometryHint?.()}</div>${emptySketch(port.mode)}` : repeat(groups, group => group.key, group => html`<details ?open=${!group.initiallyCollapsed} class="hp-prop-group ${group.key}">
        <summary class="hp-prop-group-title">${propertiesIcon(group.icon ?? group.key)}${t(group.title ?? 'title')}${propertiesIcon('chevron')}</summary>
        ${groupFields(group, port, group.key === 'position' ? order.map(action => actionButton(action)) : undefined)}
        ${group.key === 'geometry' && port.geometryHint ? port.geometryHint(group.hint)
          : group.hint && group.hint !== 'center_hint' ? html`<p class="hp-prop-hint">${t(group.hint)}</p>` : nothing}
      </details>`)}
      ${port.objectFooter ?? nothing}
    </div>
    ${!empty && (editable || actions.length) ? html`<footer class="hp-prop-foot">
      ${actions.length ? html`<div class="hp-prop-actions ${actions.length === 1 ? 'solo' : ''}">
        ${actions.map(action => html`<div class="hp-prop-action-wrap ${action.wide ? 'wide' : ''}">${actionButton(action)}</div>`)}
      </div>` : nothing}
      ${controller.blocked ? html`<div class="hp-prop-pending" role="status">${t('unsaved')}</div>` : nothing}
      ${editable ? html`<div class="hp-prop-save-row">
        <button data-hp="action" data-action="properties-cancel" class="hp-prop-action" type="button"
          ?disabled=${!controller.draft || pending} aria-keyshortcuts="Escape" data-hp-tooltip=${touchEditorHints() ? t('cancel') : t('cancel') + ' · Esc'}
          @click=${() => { if (port.mayFinish()) controller.cancel(); }}>${t('cancel')}</button>
        <button data-hp="action" data-action="properties-save" class="hp-prop-action on" type="button"
          ?disabled=${!controller.draft || pending} aria-keyshortcuts="Control+Enter Meta+Enter" data-hp-tooltip=${touchEditorHints() ? t('save') : t('save') + ' · Ctrl + Enter'}
          @click=${() => { if (port.mayFinish()) void controller.finish(); }}>
          ${propertiesIcon('check')}${pending ? t('pending') : t('save')}</button>
      </div>` : nothing}
    </footer>` : nothing}
  </aside>`;
}
