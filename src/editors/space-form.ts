/** Shared space form for editor and onboarding (#945).
 * Persistence remains in their existing writers. Optional navigation and north
 * controls are injected by the editor, keeping its graph out of onboarding. */
import { html, nothing, type TemplateResult } from 'lit';
import { planHostOf } from '../ha-plan-host';
import { permitsRoomFill } from '../plan-capabilities';

import { ensureCompactDialogStyles } from '../compact-dialog-styles';
import type { settingsNorth } from './settings-north';
import { deviceBatteryModeOf, type SpaceDeviceBatteryMode } from '../device-battery-settings';
import { roomCardPreview } from './room-card-preview';
import {
  callout, choiceCards, colorField, colorRow, colorTile, colorTiles, compass, ensureFormKitStyles, field,
  footerStatus, formCard, helpLabel, rangeLine, subsection,
  textLink, toggleRow, unitInput, selectControl, segmented, formSections, type FormSectionContent,
} from './form-kit';

import {
  DEFAULT_CUSTOM_FILL, SPACE_FILL_UI_MODES,
} from '../logic';
import { canSaveSpaceDialog, forgetSpaceDialogBaseline, spaceDialogDraftKey, spaceDialogDirty, spaceDialogProblems } from './space-form-state';
import {
  strictNumber, switchSpacePlanSource, touchSpaceDisplay, type SpaceDialogState,
} from '../space-dialog';
import { sunStateOf } from '../sun';
import { settingsBackgroundPreviews } from './settings-background-previews';
import { renderSunRayOriginSegment } from '../sun-settings-view';
import { moonStatusOf, moonStatusText } from './moon-status';
import { copySpaceBackground, copySpaceLighting } from './space-dialog-draft';
import { lightingSpaceOf } from '../space-lighting-settings';
import type { I18nKey } from '../i18n';
import type { SettingsI18nKey } from '../i18n/settings';
import type { HouseplanEditorHostPort } from '../houseplan-editor-runtime';
import { settingsCopy } from './settings-copy';
import { WALL_CUT_BOUNDS, sceneHeightInput, sceneHeightText, sceneHeightDraftInvalid } from './scene-height-input';
import { DEFAULT_ROOM_LABEL_HEIGHT_CM, ROOM_LABEL_HEIGHT_BOUNDS } from '../iso-projection';
import { OPENING_HEIGHT_DEFAULTS, type OpeningHeightDefaultKey } from '../opening-height-defaults';
import { globalSignalVisibleOf, type SignalVisibilityMode } from '../signal-visibility';
import { spaceDraftAppearanceOf } from '../room-appearance';
import { activeBackgroundSlots, type SpaceBackgroundChoice, type BackgroundSlot } from '../space-background';
import { adoptDecorAssets, DECOR_ASSETS_API_VERSION } from '../decor-assets';
import { BACKGROUND_FILE_ACCEPT, BACKGROUND_FILE_LIMIT, filePreview } from './space-background-upload';
import { captureToast } from '../toast-presentation';
import { captureWriteAuthority } from '../config-write-context';

/**
 * Что форме нужно от рантайма. Всё, что у двух рантаймов одинаково, берётся с
 * хоста напрямую; сюда попало только различающееся.
 */
export interface SpaceFormPort {
  host: HouseplanEditorHostPort;
  /** Префикс `id` контролов — два рантайма не должны выдавать одинаковые `id`. */
  idPrefix: string;
  help(key: Extract<I18nKey, `${string}.help`>): TemplateResult | typeof nothing;
  rangeInput(
    min: number, max: number, step: number, value: number,
    onInput: (v: number) => void, disabled?: boolean, ariaLabel?: string, fieldId?: string,
  ): TemplateResult;
  pickPlanFile(event: Event): void | Promise<void>;
  toggleServerPlans(): void | Promise<void>;
  renderServerPlans(d: SpaceDialogState): TemplateResult;
  save(): void | Promise<void>;
  skipImport(): void;
  /** Только редактор: онбординг создаёт, а не правит. `withDevices` — #819. */
  deleteSpace?(withDevices?: boolean): void | Promise<void>;
  copySpace?(): void;
  northControl?: typeof settingsNorth;
  openGeneral?(section: string): void;
  revealField?(field: HTMLElement): void;
}

const set = (port: SpaceFormPort, next: SpaceDialogState): void => { port.host._spaceDialog = next; };

const selectInitialTitle = {
  once: true,
  handleEvent(event: FocusEvent) { (event.currentTarget as HTMLInputElement).select(); },
};

/**
 * #819: «Удалить» ended blocked — the first time, again after the body was
 * scrolled away, or after the server's `space_in_use`. The warning is the last
 * thing in a long body, so bring it fully into view and put focus on it. One
 * helper for both runtimes; the scroll is instant, so nothing animates.
 */
export async function revealSpaceDeleteBlocker(
  host: Pick<HouseplanEditorHostPort, 'renderRoot' | 'updateComplete'>,
): Promise<void> {
  await host.updateComplete;
  // Either runtime's form may be on screen; only one space dialog ever is.
  const warning = (host.renderRoot as ParentNode).querySelector<HTMLElement>('[id$="-delete-blocked"]');
  warning?.scrollIntoView({ block: 'nearest' });
  warning?.focus({ preventScroll: true });
}

/**
 * Новые строки диалогов живут в ленивом словаре `i18n/settings` (приём
 * #423/#459), а не в основном каталоге: диалоги — инструмент администратора,
 * и их подписи не должны ехать в первый кадр (К8). Прежние ключи `space.*`
 * остаются в основном каталоге и читаются через `_t`, как раньше.
 */
/** Части формы: заголовок и бейдж оболочки, разделы настроек, футер, закрытие. */
export interface SpaceFormParts {
  title: string;
  badge: string;
  body: TemplateResult;
  sections: Array<{ id: string; title: string; body: TemplateResult }>;
  notices: TemplateResult | typeof nothing;
  footer: TemplateResult;
  /** Обработчик `@hp-close`: с изменениями спрашивает (К10), без — закрывает. */
  requestClose: (event: Event) => Promise<void>;
}

/**
 * Форма пространства без оболочки: тег hp-dialog с литеральным `data-kind`
 * рисует каждый рантайм сам — этого требует контракт #489.
 */
export function renderSpaceForm(port: SpaceFormPort): SpaceFormParts {
  ensureFormKitStyles(port.host);
  ensureCompactDialogStyles(port.host);
  const { host } = port;
  const d = host._spaceDialog!;
  const t = host._t.bind(host);
  const { st } = settingsCopy(host);
  const id = (name: string) => `${port.idPrefix}-${name}`;
  const problems = spaceDialogProblems(d, port.idPrefix, host._imperial);
  // Empty names always block saves, even while the new-space field is being edited.
  const visibleProblems = d.mode === 'create' && !d.titleErrorRevealed
    ? problems.filter(p => p.message !== 'space.error_title') : problems;
  const problemFor = (fieldId: string) => visibleProblems.find((p) => p.field === fieldId);
  const dirty = spaceDialogDirty(host, d);
  const canSave = canSaveSpaceDialog(d, dirty, problems.length > 0);
  const importing = host._importTotal > 0 && d.mode === 'create';
  const progress = importing
    ? t('import.progress', { i: host._importTotal - host._importQueue.length, n: host._importTotal })
    : '';
  const close = () => {
    forgetSpaceDialogBaseline(host);
    host._spaceDialog = null;
    host._importQueue = [];
    host._importTotal = 0;
  };
  /* К10: закрытие с несохранёнными изменениями спрашивает; без изменений
   * закрывает сразу. `rejectClose` возвращает оболочку в открытое состояние. */
  const requestClose = async (event: Event) => {
    if (!dirty || d.busy) { close(); return; }
    const dialog = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement & { rejectClose(): void }>('hp-dialog');
    const discard = await host._confirmDanger({
      key: 'discard-space-dialog', kind: 'warning',
      title: st('dialog.discard_title'), message: st('dialog.discard_message'),
      objectName: d.title.trim() || undefined,
      confirmLabel: st('dialog.discard_confirm'), cancelLabel: st('dialog.discard_keep'),
      icon: 'mdi:content-save-off-outline', confirmIcon: 'mdi:content-save-off-outline',
    });
    if (discard) close(); else dialog?.rejectClose?.();
  };
  const reviewFirst = () => {
    const first = visibleProblems[0];
    if (!first) return;
    const root = host.renderRoot as ParentNode;
    const node = root.querySelector<HTMLElement>(`#${first.field}`);
    if (node && port.revealField) port.revealField(node);
    else { node?.scrollIntoView({ block: 'center' }); node?.focus(); }
  };

  const sections = [
    { id: 'basics', title: st('space.section_plan'), body: renderBasics(port, d, id, problemFor) },
    { id: '3d', title: st('space.section_3d'), body: render3dSettings(port, d, id) },
    { id: 'appearance', title: st('space.section_rooms'), body: renderAppearance(port, d, id, problemFor) },
    { id: 'room-cards', title: st('space.section_metrics'), body: renderRoomCards(port, d, id) },
    { id: 'lighting', title: st('space.section_lighting'), body: renderLighting(port, d, id, problemFor) },
    { id: 'background', title: st('space.section_background'), body: renderBackground(port, d, id) },
  ];
  const notices = d.deleteBlockers
    ? callout({ kind:'warning', role:'alert', id:id('delete-blocked'), focusable:true,
        text:t('space.delete_blocked', {n:String(d.deleteBlockers)}),
        action:port.deleteSpace ? html`<button data-hp="action" data-action="space-delete-devices" class="btn danger" ?disabled=${d.busy} @click=${() => port.deleteSpace!(true)}>${st('space.delete_with_devices')}</button>` : nothing })
    : nothing;
  return {
    sections, notices,
    title: `${d.mode === 'create' ? t('space.new') : t('space.header')}${progress ? ` · ${progress}` : ''}`,
    badge: d.mode === 'edit' ? d.title.trim() : '',
    requestClose,
    body: html`<div class="body hpf-form">${sections.map(section => section.body)}${notices}</div>`,
    footer: html`<div class="row dialog-action-footer hpf-footer hpf-footer-space ${port.northControl ? 'hpf-footer-object' : ''}" slot="footer">
      ${footerStatus(visibleProblems.length
        ? { action: textLink(st('dialog.review_fields', { n: String(visibleProblems.length) }), reviewFirst, {action:'review-fields'}) }
        : port.northControl && (dirty || d.mode === 'edit')
          ? { text: st(dirty ? 'dialog.dirty' : 'dialog.saved') } : {})}
      ${d.mode === 'edit' && port.copySpace
        ? html`<div class="dialog-action-group dialog-action-copy">
            <button data-hp="action" data-action="space-copy" class="btn ghost hpf-mobile-icon" aria-label=${t('btn.copy')} title=${t('btn.copy')}
              @click=${() => port.copySpace!()} ?disabled=${d.busy}>
              <ha-icon icon="mdi:content-copy"></ha-icon><span class="hpf-action-label">${t('btn.copy')}</span>
            </button>
          </div>`
        : nothing}
      ${d.mode === 'edit' && port.deleteSpace
        ? html`<div class="dialog-action-group dialog-action-danger">
            <button data-hp="space-delete" class="btn danger hpf-mobile-icon" aria-label=${t('btn.delete')} title=${t('btn.delete')}
              @click=${() => port.deleteSpace!()} ?disabled=${d.busy}>
              <ha-icon icon="mdi:delete-outline"></ha-icon><span class="hpf-action-label">${t('btn.delete')}</span>
            </button>
          </div>`
        : nothing}
      <div class="dialog-action-group dialog-action-commit">
        ${importing
          ? html`<button data-hp="action" data-action="import-skip" class="btn ghost" ?disabled=${d.busy} @click=${() => port.skipImport()}>${t('btn.skip')}</button>`
          : nothing}
        <button class="btn ghost" data-hp="dialog-cancel" @click=${requestClose}>${t('btn.cancel')}</button>
        <button class="btn on" data-hp="dialog-confirm" @click=${() => port.save()} ?disabled=${!canSave}
          title=${visibleProblems[0] ? st(visibleProblems[0].message) : ''}>
          <ha-icon icon="mdi:check"></ha-icon><span class="hpf-save-label">${d.busy ? '…' : t('btn.save')}</span>
        </button>
      </div>
    </div>`,
  };
}

type ProblemFor = (fieldId: string) => { message: SettingsI18nKey } | undefined;

/** §4.2 карточка 1: Basics — имя, подложка. */
function renderBasics(port: SpaceFormPort, d: SpaceDialogState, id: (n: string) => string, problemFor: ProblemFor): TemplateResult {
  const { host } = port;
  const t = host._t.bind(host);
  const { st, shelp } = settingsCopy(host);
  const titleProblem = problemFor(id('title'));
  const titleAutofocus = d.mode === 'create' && !host._importTotal && d.title === t('space.new');
  const planProblem = problemFor(id('plan'));
  return formCard({
    id: 'basics',
    title: st('space.section_plan'),
    body: spaceFormSections(port, [
      d.mode === 'create' ? host._renderAgentFloorEntry?.() ?? nothing
        : d.spaceId && !d.busy ? host._renderAgentEditEntry?.(d.spaceId) ?? nothing : nothing,
        field({
          label: t('space.title_label'), htmlFor: id('title'),
          error: titleProblem ? st(titleProblem.message) : undefined,
          control: html`<input data-hp="field" data-field=${id('title')} id=${id('title')} class="hpf-input" type="text" maxlength="80"
            placeholder=${t('space.title_ph')} .value=${d.title}
            aria-invalid=${titleProblem ? 'true' : nothing}
            ?autofocus=${titleAutofocus} @focus=${titleAutofocus ? selectInitialTitle : nothing}
            @input=${(e: Event) => {
              const current = host._spaceDialog;
              if (!current) return;
              const title = (e.currentTarget as HTMLInputElement).value;
              set(port, current.mode === 'create'
                ? { ...current, title, titleErrorRevealed: false } : { ...current, title });
            }}
            @blur=${() => {
              const current = host._spaceDialog;
              if (current?.mode === 'create' && !current.title.trim() && !current.titleErrorRevealed)
                set(port, { ...current, titleErrorRevealed: true });
            }} />`,
        }),
          !planHostOf(host).capabilities.planImages ? nothing : port.northControl ? field({label:st('space.plan_source'),help:shelp('space.plan.help'),control:html`
        <div id=${id('plan')} tabindex="-1" aria-invalid=${planProblem ? 'true' : nothing}>
          ${selectControl({name:id('plan-source'),value:d.source,ariaLabel:st('space.plan_source'),
            options:[{value:'file',label:t('space.source_file')},{value:'draw',label:t('space.source_draw')}],
            onChange:v=>set(port,switchSpacePlanSource(d,v))})}
        </div>`}) : html`${subsection({ title: st('space.plan_source'), help: shelp('space.plan.help') })}
      <div id=${id('plan')} tabindex="-1" aria-invalid=${planProblem ? 'true' : nothing}>
        ${choiceCards('plansrc', d.source, [
          { value: 'draw', title: t('space.source_draw'), caption: st('space.source_draw_hint') },
          { value: 'file', title: t('space.source_file'), caption: st('space.source_file_hint') },
        ], (value) => set(port, switchSpacePlanSource(d, value)), st('space.plan_source'))}
      </div>`,
          planHostOf(host).capabilities.planImages && d.source === 'file' ? port.northControl
        ? field({label:st('space.image_label'),help:shelp('space.image.help'),control:renderPlanUpload(port,d)})
        : renderPlanUpload(port,d) : nothing,
          d.source === 'draw' && d.planUrl ? callout({ text: st('space.plan_kept') }) : nothing,
          planProblem ? html`<p class="hpf-error" role="alert">${st(planProblem.message)}</p>` : nothing,
          toggleRow({id:id('layer-decor'), title:st('space.layer_decor'), help:shelp('space.decor.help'),checked:!d.hideDecor, onChange:v => set(port,{...d,hideDecor:!v})}),
        ]),
  });
}

/** Панель загрузки подложки: существующий пикер файлов и серверный список. */
function renderPlanUpload(port: SpaceFormPort, d: SpaceDialogState): TemplateResult {
  const { host } = port;
  const t = host._t.bind(host);
  const {st} = settingsCopy(host);
  const image = d.planFile
        ? html`<span class="planname">${d.planFile.name}</span>`
        : d.planUrl
          ? html`<img class="planprev hpf-file-preview" src=${host._display(d.planUrl)} alt=${t('space.plan_alt')} />`
          : html`<span class="planname muted hpf-reading-label">${t('space.no_plan')}</span>`;
  const actions = html`
      <span class="fileupload">
        <button data-hp="action" data-action="backdrop-upload-open" class="btn filebtn" type="button" @click=${(e: Event) =>
          ((e.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement | null)?.click()}>
          <ha-icon icon="mdi:upload"></ha-icon>${d.planUrl || d.planFile ? port.northControl ? st('space.replace_image') : t('btn.replace') : t('btn.upload')}
        </button>
        <input data-hp="image-upload" data-kind="backdrop" type="file" hidden accept=".svg,.png,.jpg,.jpeg,.webp,image/svg+xml,image/png,image/jpeg,image/webp"
          @change=${(e: Event) => port.pickPlanFile(e)} />
      </span>
      <button data-hp="action" data-action="backdrop-server-plans" class="btn ghost" type="button" @click=${() => port.toggleServerPlans()}
        ?disabled=${!d.saved?.length || d.savedBusy}
        title=${t('space.pick_saved_hint')}>
        <ha-icon icon="mdi:folder-image"></ha-icon>${t('space.pick_saved')}
      </button>`;
  let filename = d.planFile?.name || d.planUrl?.split(/[?#]/)[0].split('/').pop() || t('space.no_plan');
  try { filename = decodeURIComponent(filename); } catch { /* Keep a readable legacy URL even with malformed escaping. */ }
  return html`${port.northControl
    ? html`<div class="hpf-plan-image hpf-reading-block hpf-reading-padded">${image}${!d.planFile && d.planUrl ? html`<span class="hpf-plan-filename">${filename}</span>` : nothing}</div>
        <div class="hpf-plan-actions">${actions}</div>`
    : html`<div class="planrow hpf-plan-upload">${image}${actions}</div>`}
    ${d.pickSaved ? port.renderServerPlans(d) : nothing}`;
}

function renderRoomColor(
  port: SpaceFormPort, d: SpaceDialogState, id: (name: string) => string,
  kind: 'border' | 'fill' | 'name' | 'wall-fill',
): TemplateResult {
  const { host } = port, t = host._t.bind(host), { st, shelp } = settingsCopy(host);
  const appearance = spaceDraftAppearanceOf(d, d.mode === 'edit' ? host._curSpaceCfg : undefined, host._settings);
  const value = kind === 'border' ? {c:d.roomColor,a:d.roomOpacity} : kind === 'name' ? appearance.nameColor
    : kind === 'wall-fill' ? appearance.wallFill : d.customFill || DEFAULT_CUSTOM_FILL;
  const label = kind === 'border' ? (port.northControl ? st('space.wall_hatch') : t('space.room_color')) : kind === 'name' ? st('space.name_color')
    : kind === 'wall-fill' ? st('space.wall_fill') : t('space.custom_fill');
  const fieldId = id(kind === 'wall-fill' ? 'wall-fill' : `${kind}-color`);
  return colorRow({label, help:shelp(kind === 'border' ? 'space.border_color.help' : kind === 'name' ? 'space.name_color.help'
    : kind === 'wall-fill' ? 'space.wall_fill.help' : 'space.fill_color.help'),picker:colorField({hex:value.c,
    opacity:value.a,
    picker:html`<hp-color-opacity data-hp="field" data-field=${fieldId} .label=${label} hide-label flat-swatch .opacityLabel=${t('space.opacity')}
      .pickerLabels=${host._colorPickerLabels} .color=${value.c}
      .opacity=${value.a}
      @hp-color-opacity-change=${(e: CustomEvent<{color:string;opacity:number}>) => set(port, kind === 'border'
        ? {...d,roomColor:e.detail.color,roomOpacity:e.detail.opacity}
        : {...d,[kind === 'name' ? 'nameColor' : kind === 'wall-fill' ? 'wallFill' : 'customFill']:
          {...value,c:e.detail.color,a:e.detail.opacity}})}></hp-color-opacity>`})});
}

function renderAppearance(port: SpaceFormPort, d: SpaceDialogState, id: (n: string) => string, problemFor: ProblemFor): TemplateResult {
  const { host } = port, t = host._t.bind(host), { st, shelp } = settingsCopy(host);
  const color = (kind: 'border' | 'fill' | 'wall-fill') => renderRoomColor(port, d, id, kind);
  const temperature = (side: 'min' | 'max') => {
    const fieldId = id(`temp-${side}`), problem = problemFor(fieldId);
    return field({label:st(side === 'min' ? 'space.range_from' : 'space.range_to'), htmlFor:fieldId,
      error:problem ? st(problem.message) : undefined,
      control:unitInput({id:fieldId,wide:true,step:0.5,unit:'°C', invalid:!!problem,
        value:side === 'min' ? d.tempMinInput ?? String(d.tempMin) : d.tempMaxInput ?? String(d.tempMax),
        onInput:raw => {
          const n = strictNumber(raw);
          set(port,side === 'min' ? {...d,tempMinInput:raw,...(n !== null ? {tempMin:n} : {})}
            : {...d,tempMaxInput:raw,...(n !== null ? {tempMax:n} : {})});
        }})});
  };
  return formCard({id:'appearance',title:st('space.section_rooms'),body:spaceFormSections(port, [
          toggleRow({id:id('show-borders'),title:st('space.borders_openings'),help:shelp('space.borders_openings_hint'),
      checked:d.showBorders,onChange:v => set(port,{...touchSpaceDisplay(d,'showBorders',v),hideOpenings:!v})}),
          field({label:st('space.virtual_walls'),help:port.help('space.zero_wall_style.help'),control:selectControl({
      name:id('zero-wall-style'),value:d.zeroWallStyle,ariaLabel:st('space.virtual_walls'),
      options:[{value:'dashed',label:st('space.virtual_dashed')},{value:'solid',label:st('space.virtual_solid')}],
      onChange:v => set(port,{...d,zeroWallStyle:v})})}),
          ...(port.northControl
            ? [html`<div class="hpf-space-pair">${color('border')}${color('wall-fill')}</div>`]
            : [color('border'), color('wall-fill')]),
          field({label:t('space.fill_label'),help:port.help('space.fill_mode.help'),control:selectControl({
      name:id('fill-mode'),value:d.fillMode === 'none' ? 'custom' : d.fillMode,ariaLabel:t('space.fill_label'),
      options:SPACE_FILL_UI_MODES.filter(value => permitsRoomFill(planHostOf(host).capabilities,value) || value === d.fillMode)
        .map(value => ({value,label:st(`space.fill_${value}`),disabled:!permitsRoomFill(planHostOf(host).capabilities,value)})),
      onChange:v => set(port,{...d,fillMode:v})})}),
          d.fillMode === 'custom' || d.fillMode === 'none' ? color('fill') : nothing,
          planHostOf(host).capabilities.devices && d.fillMode === 'temp' ? html`<div class="hpf-field">
      <span class="hpf-label hpf-labelrow">${st('space.temp_range')}${shelp('space.comfort.help')}</span>
      <div class="hpf-temperature-range">${temperature('min')}${temperature('max')}</div>
    </div>` : nothing,
          planHostOf(host).capabilities.devices ? renderLightPalette(port,d,id) : nothing,
          (d.fillMode === 'temp' && planHostOf(host).capabilities.devices) ||
            (d.fillMode === 'lqi' && planHostOf(host).capabilities.zigbee)
            ? generalLink(port,'fills',st('gs.section_fills')) : nothing,
        ])});
}

function render3dSettings(port: SpaceFormPort, d: SpaceDialogState, id: (n:string) => string): TemplateResult {
  const { host } = port, t = host._t.bind(host), { st, shelp } = settingsCopy(host);
  const labelHeight = d.roomLabelHeightInput;
  const labelHeightInvalid = sceneHeightDraftInvalid(labelHeight, false, ROOM_LABEL_HEIGHT_BOUNDS);
  const [labelHeightMin, labelHeightMax] = ROOM_LABEL_HEIGHT_BOUNDS;
  const labels = {
    doorHeightDefault: 'space.default_door_height',
    windowSillDefault: 'space.default_window_sill',
    windowHeightDefault: 'space.default_window_height',
  } as const;
  const defaults = (Object.keys(OPENING_HEIGHT_DEFAULTS) as OpeningHeightDefaultKey[]).map(key => {
    const spec = OPENING_HEIGHT_DEFAULTS[key], input = d.openingDefaultsInput?.[key];
    const bounds = [spec.min, 600] as const;
    const invalid = sceneHeightDraftInvalid(input, host._imperial, bounds);
    return field({ label:st(labels[key]), htmlFor:id(key), help:shelp('space.default_opening_height.help'),
      error:invalid ? st('scene.height.error') : undefined,
      control:unitInput({id:id(key), fieldId:key, value:input?.text ?? sceneHeightText(d[key], host._imperial),
        unit:t(host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
        min:Number(sceneHeightText(spec.min, host._imperial)), max:Number(sceneHeightText(600, host._imperial)),
        placeholder:sceneHeightText(spec.fallback, host._imperial), step:'any', invalid,
        preserveBadInput:input?.badInput,
        onInput:(raw, element) => {
          const parsed = sceneHeightInput(raw, host._imperial, bounds);
          set(port,{...d, openingDefaultsInput:{...d.openingDefaultsInput,[key]:{text:raw,badInput:element.validity.badInput}},
            ...(parsed.ok && !element.validity.badInput ? {[key]:parsed.value} : {})});
        }})});
  });
  const heights: (TemplateResult | typeof nothing)[] = [
    host._haSceneHeightsApi === 1 ? field({label:st('space.wall_section_height'),
      htmlFor:id('wall-section-height'),help:shelp('space.wall_section_height.help'),
      error:d.wallSectionHeightInvalid ? st('space.error_wall_section_height') : undefined,
      control:unitInput({id:id('wall-section-height'),fieldId:'wall-section-height',wide:!!port.northControl,
        value:d.wallSectionHeightInput ?? sceneHeightText(d.wallSectionHeight, host._imperial),
        unit:t(host._imperial ? 'wallthick.unit_in' : 'wallthick.unit_cm'),
        min:Number(sceneHeightText(WALL_CUT_BOUNDS[0], host._imperial)),
        max:Number(sceneHeightText(WALL_CUT_BOUNDS[1], host._imperial)),
        placeholder:sceneHeightText(140, host._imperial),step:'any',
        invalid:!!d.wallSectionHeightInvalid,preserveBadInput:d.wallSectionHeightInvalid && d.wallSectionHeightInput === '',
        onInput:(raw, input) => {
          const parsed = sceneHeightInput(raw, host._imperial, WALL_CUT_BOUNDS);
          const valid = parsed.ok && !input.validity.badInput;
          set(port,{...d,wallSectionHeightInput:raw,wallSectionHeightInvalid:!valid,
            ...(valid ? {wallSectionHeight:parsed.value} : {})});
        }})}) : nothing,
    field({label:st('space.room_label_height'), htmlFor:id('room-label-height'),
      help:shelp('space.room_label_height.help'), error:labelHeightInvalid ? st('scene.height.error') : undefined,
      control:unitInput({id:id('room-label-height'), fieldId:'room-label-height',wide:!!port.northControl,
        value:labelHeight?.text ?? sceneHeightText(d.roomLabelHeightCm, false), unit:t('wallthick.unit_cm'),
        min:labelHeightMin, max:labelHeightMax, placeholder:String(DEFAULT_ROOM_LABEL_HEIGHT_CM),
        step:'any', invalid:labelHeightInvalid, preserveBadInput:labelHeight?.badInput,
        onInput:(raw, input) => {
          const parsed = sceneHeightInput(raw, false, ROOM_LABEL_HEIGHT_BOUNDS);
          const badInput = input.validity.badInput;
          set(port,{...d, roomLabelHeightInput:{text:raw,badInput},
            ...(parsed.ok && !badInput ? {roomLabelHeightCm:parsed.value} : {})});
        }})}),
  ];
  const wallVisibility = field({label:st('space.lower_walls_3d'),help:shelp('space.lower_walls_3d.help'),
    control:selectControl<'off' | 'facade' | 'nearest'>({
      name:id('lower-walls-3d'),value:d.lowerWalls3d ?? 'off',ariaLabel:st('space.lower_walls_3d'),
      options:[{value:'off',label:st('space.lower_walls_3d.off')},
        {value:'facade',label:st('space.lower_walls_3d.facade')},
        {value:'nearest',label:st('space.lower_walls_3d.nearest')}],
      onChange:v => set(port,{...d,lowerWalls3d:v === 'off' ? undefined : v})})});
  const shadows = toggleRow({id:id('device-shadows-3d'), title:st('space.device_shadows_3d'),
    caption:st('space.device_shadows_3d.help'), checked:d.deviceShadows3d,
    onChange:v => set(port,{...d,deviceShadows3d:v})});
  const transparency = toggleRow({id:id('transparent-walls-3d'), title:st('space.transparent_walls_3d'),
    help:port.northControl ? shelp('space.transparent_walls_3d.help') : nothing,
    caption:port.northControl ? undefined : st('space.transparent_walls_3d.help'), checked:d.transparentWalls3d,
    onChange:v => set(port,{...d,transparentWalls3d:v})});
  const accent = colorRow({label:st('space.opening_accent_3d'),help:shelp('space.opening_accent_3d.help'),
    picker:colorField({hex:d.openingAccent3d?.c || '#ffffff',opacity:d.openingAccent3d?.a ?? 1,
      picker:html`<hp-color-opacity data-hp="field" data-field=${id('opening-accent-3d')}
        .label=${st('space.opening_accent_3d')} hide-label flat-swatch .opacityLabel=${t('space.opacity')}
        .pickerLabels=${host._colorPickerLabels} .color=${d.openingAccent3d?.c || '#ffffff'} .opacity=${d.openingAccent3d?.a ?? 1}
        @hp-color-opacity-change=${(e:CustomEvent<{color:string;opacity:number}>)=>set(port,{...d,openingAccent3d:{c:e.detail.color,a:e.detail.opacity}})}
      ></hp-color-opacity>`})});
  const openingHeights = host._haOpeningHeightDefaultsApi === 1 ? defaults : [];
  const rows: FormSectionContent[] = port.northControl ? [
    html`${subsection({title:st('space.visibility')})}${wallVisibility}
      ${shadows}${transparency}`,
    html`<div class="hpf-space-pair">${heights}</div>`,
    html`${subsection({title:st('space.openings_group')})}${accent}
      ${openingHeights.length ? html`<div class="hpf-opening-heights">${openingHeights}</div>` : nothing}`,
  ] : [...heights, wallVisibility, shadows, transparency, accent, ...openingHeights];
  return formCard({id:'3d',title:st('space.section_3d'),body:spaceFormSections(port,rows)});
}

function renderRoomCards(port: SpaceFormPort, d: SpaceDialogState, id: (n:string) => string): TemplateResult {
  const {host} = port, t = host._t.bind(host), {st,shelp} = settingsCopy(host);
  const c = planHostOf(host).capabilities;
  const sizes = (['cardNameScale','cardLabelScale'] as const).map((key,index) => {
    const label = st(index === 0 ? 'space.name_size' : 'space.metrics_size'), value = Math.round(d[key]*100);
    const change = (n:number) => set(port,{...d,[key]:n/100});
    return field({label,help:shelp(index === 0 ? 'space.name_size.help' : 'space.metrics_size.help'),htmlFor:id(index === 0 ? 'name-font' : 'label-font'),control:rangeLine({
      id:id(index === 0 ? 'name-font' : 'label-font'),min:50,max:300,step:5,value,unit:'%',ariaLabel:label,
      slider:port.rangeInput(50,300,5,value,change,false,label,id(index === 0 ? 'name-font-slider' : 'label-font-slider')),onInput:change})});
  });
  const tiles = ([
    ['labelTemp',t('space.label_temp'),'space.metric_temp.help'],['labelHum',t('space.label_hum'),'space.metric_hum.help'],
    ['labelCo2',st('space.metric_co2'),'space.metric_co2.help'],['labelLqi',st('space.metric_lqi'),'space.metric_lqi.help'],['labelLight',t('space.label_light'),'space.metric_light.help'],
  ] as const).map(([key,label,helpKey]) => ({id:id(`tile-${key}`),label,helpKey,checked:d[key],
    onChange:(v:boolean) => set(port,{...d,[key]:v})}));
  const inheritedBattery = deviceBatteryModeOf(host._settings);
  const batteryLabel = (mode: 'all'|'low'|'off') => st(`space.battery_${mode}`);
  const showLabels = toggleRow({id:id('show-names'),title:port.northControl ? st('space.show_labels') : t('space.show_names'),
    caption:port.northControl && !d.showNames ? st('space.hidden_labels') : undefined,help:shelp('space.names.help'),checked:d.showNames,
    onChange:v => set(port,touchSpaceDisplay(d,'showNames',v))});
  const labelOptions: FormSectionContent[] = [
    c.devices ? html`<div class="hpf-field">${subsection({title:st('space.room_metrics')})}
    <p class="hpf-hint">${st('space.metrics_source_hint')}</p>
    <div class="hpf-room-metrics">${tiles.filter(tile => !tile.id.endsWith('labelLqi') || c.zigbee).map(tile => toggleRow({id:tile.id,title:tile.label,help:shelp(tile.helpKey),checked:tile.checked,disabled:!d.showNames,onChange:tile.onChange}))}</div></div>` : nothing,
    renderRoomColor(port, d, id, 'name'),
    html`${subsection({title:st('space.font_sizes')})}${sizes}`,
    html`<div class="hpf-tint hpf-preview">${roomCardPreview(t,st('preview.room_name'),d.cardNameScale,1,1,
    d.labelCo2 ? 820 : undefined,d.cardLabelScale,{temp:d.labelTemp,hum:d.labelHum,lqi:d.labelLqi,light:d.labelLight,showName:d.showNames},
    spaceDraftAppearanceOf(d,d.mode === 'edit' ? host._curSpaceCfg : undefined,host._settings).nameColor)}</div>`,
  ];
  const signal = globalSignalVisibleOf(host._settings);
  const deviceOptions: FormSectionContent[] = [
    c.devices ? field({
      label: st('space.device_battery'),
      control: selectControl<SpaceDeviceBatteryMode>({
        name: id('battery-mode'), value: d.deviceBatteryMode, ariaLabel: st('space.device_battery'),
        options: [
          { value:'inherit', label:st('space.inherited_value',{v:batteryLabel(inheritedBattery)}) },
          ...(['all','low','off'] as const).map(value => ({ value, label:batteryLabel(value) })),
        ],
        onChange: deviceBatteryMode => set(port,{...d,deviceBatteryMode}),
      }),
    }) : nothing,
    c.zigbee ? field({
      label: t('space.show_lqi'), help: shelp('gs.signal_help'),
      control: selectControl<SignalVisibilityMode>({
        name: id('show-lqi'), value: d.showLqiMode, ariaLabel: t('space.show_lqi'),
        options: [
          {value:'inherit',label:st('space.inherited_value',{v:st(signal === 'low' ? 'space.lqi_low' : signal ? 'space.lqi_on' : 'space.lqi_off')})},
          {value:'on',label:st('space.lqi_on')},
          {value:'low',label:st('space.lqi_low')},
          {value:'off',label:st('space.lqi_off')},
        ],
        onChange: showLqiMode => set(port,{...d,showLqiMode}),
      }),
    }) : nothing,
  ];
  const hasIndicators = c.devices || c.zigbee;
  if (!port.northControl) {
    return formCard({ id:'room-cards', title:st('space.section_metrics'), body:spaceFormSections(port, [
      showLabels, ...(d.showNames ? labelOptions : []), hasIndicators ? subsection({title:st('space.device_metrics')}) : nothing,
      ...deviceOptions,
    ]) });
  }
  return html`
    ${formCard({ id:'room-cards', title:st('space.rooms_group'), body:formSections([
      showLabels,
      ...(d.showNames ? labelOptions : []),
    ]) })}
    ${hasIndicators ? formCard({ id:'device-indicators', title:st('space.device_metrics'), body:formSections([
      ...deviceOptions, generalLink(port,'display',st('gs.section_display')),
    ], {dividers:false}) }) : nothing}`;
}

function generalLink(port: SpaceFormPort, section: string, title: string): TemplateResult | typeof nothing {
  if (!port.openGeneral) return nothing;
  const {st} = settingsCopy(port.host);
  return html`<div class="hpf-context-links">${textLink(
    `${st('space.open_general')} · ${title}`, () => port.openGeneral!(section),
    {action:'open-general-settings',value:section},
  )}</div>`;
}

function renderLightPalette(port: SpaceFormPort, d: SpaceDialogState, id: (name:string) => string) {
  const { host } = port, t = host._t.bind(host), { st } = settingsCopy(host);
  return html`${subsection({title:st('space.light_palette')})}
    ${colorTiles((['light_on', 'light_off', 'light_none'] as const).map(key => {
      const label = t(`gs.${key}`), value = d.lightColors[key];
      return colorTile({
        label, heading:helpLabel(label,html`<hp-help instant .text=${st('gs.fill_palette_help')}
          .ariaLabel=${st('dialog.help_for',{name:label})}></hp-help>`),
        hex:value.c, opacity:value.a, opacityLabel:st('gs.opacity_of',{name:label}),
        picker:html`<hp-color-opacity data-hp="field" data-field=${id(key)} .label=${label} hide-label flat-swatch cover-swatch
          .opacityLabel=${t('space.opacity')} .pickerLabels=${host._colorPickerLabels} .color=${value.c} .opacity=${value.a}
          .showOpacity=${true} @hp-color-opacity-change=${(e: CustomEvent<{color:string;opacity:number}>) =>
            set(port,{...d,lightColors:{...d.lightColors,[key]:{c:e.detail.color,a:e.detail.opacity}}})}></hp-color-opacity>`,
      });
    }))}`;
}

/** Both sections apply a snapshot to the local draft. Saving remains explicit. */
function renderSpaceCopy(
  port: SpaceFormPort, d: SpaceDialogState, id: (name: string) => string,
  section: 'lighting' | 'background', hasLightingErrors = false,
): FormSectionContent {
  const { host } = port, { st } = settingsCopy(host);
  const spaces = (host._serverCfg?.spaces ?? []).filter(space => space.id !== d.spaceId);
  const from = section === 'background' ? d.backgroundCopyFrom : d.lightingCopyFrom;
  const source = spaces.find(space => space.id === from) ?? spaces[0];
  if (!source) return nothing;
  const label = st(`space.copy_${section}`);
  const result = section === 'background' ? d.backgroundCopyResult : d.lightingCopyResult;
  const name = id(`${section}-source`);
  const choose = (value: string) => set(port, section === 'background'
    ? { ...d, backgroundCopyFrom: value, backgroundCopyResult: undefined }
    : { ...d, lightingCopyFrom: value, lightingCopyResult: undefined });
  const apply = () => {
    if (d.busy) return;
    if (section === 'background') {
      const next = copySpaceBackground(d, source.settings ?? {}, host._serverCfg?.settings);
      const same = spaceDialogDraftKey(d) === spaceDialogDraftKey(next);
      set(port, { ...next, backgroundCopyResult: same ? 'same' : 'copied' });
      return;
    }
    const next = copySpaceLighting(d, lightingSpaceOf(source.settings, port.host._settings));
    const same = !hasLightingErrors && spaceDialogDraftKey(d) === spaceDialogDraftKey(next);
    set(port, { ...next, lightingCopyResult: same ? 'same' : 'copied' });
  };
  return field({ label, htmlFor: name,
    control: html`<div class="hpf-space-copy">
      ${selectControl({ name, value: source.id, ariaLabel: label, disabled: d.busy,
        options: spaces.map(space => ({ value: space.id, label: space.title || space.id })), onChange: choose })}
      <button type="button" class="btn ghost" data-hp="action" data-action=${`copy-${section}`} ?disabled=${d.busy} @click=${apply}>
        <ha-icon icon="mdi:import"></ha-icon>${st('space.apply_settings')}
      </button>
    </div>`,
    hint: result ? html`<span role="status">${st(`space.${section}_${result}`)}</span>` : nothing,
  });
}

function renderSpaceReset(port: SpaceFormPort, d: SpaceDialogState, section: 'lighting' | 'background') {
  const { st } = settingsCopy(port.host);
  const reset = () => set(port, section === 'lighting'
    ? { ...copySpaceLighting(d), lightingCopyResult: undefined }
    : { ...copySpaceBackground(d), backgroundCopyResult: undefined });
  return html`<div class="hpf-actions"><button type="button" class="btn ghost" data-hp="action"
    data-action=${`reset-${section}`} ?disabled=${d.busy} @click=${reset}>${st(`space.reset_${section}`)}</button></div>`;
}

function renderLighting(port: SpaceFormPort, d: SpaceDialogState, id:(n:string) => string, problemFor:ProblemFor): TemplateResult {
  const {host} = port, t = host._t.bind(host), {st,shelp} = settingsCopy(host);
  const update = (patch: Partial<SpaceDialogState>) => set(port,{...d,lightingCopyResult:undefined,...patch});
  const northProblem = problemFor(id('north-deg')), radiusProblem = problemFor(id('glow-radius'));
  const northInput = (raw:string,input:HTMLInputElement) => {
    const n = strictNumber(raw);
    update({northDegInput:raw,northBadInput:input.validity.badInput || undefined, ...(!raw.trim() ? {northDeg:null}
      : n !== null && Number.isInteger(n) && n >= 0 && n <= 359 ? {northDeg:n} : {})});
  };
  const northChange = (n:number) => update({northDeg:n,northDegInput:String(n),northBadInput:undefined});
  const moonStatus = moonStatusOf(host);
  const glow = d.lightColors.glow_light, cm = host._imperial ? 30.48 : 100;
  const group = (title: string, controls: FormSectionContent[]) =>
    html`${subsection({title})}${formSections(controls,{dividers:false})}`;
  return formCard({id:'lighting',title:st('space.section_lighting'),body:spaceFormSections(port,[
    group(st('space.natural_light'),[
      field({label:st('space.time_lighting_3d'),help:shelp('space.time_lighting_3d.help'),control:segmented({
        name:id('time-lighting-3d'),ariaLabel:st('space.time_lighting_3d'),
        value:d.timeLighting3d ? 'realistic' : 'constant',
        options:[{value:'constant',label:st('space.light_constant')},{value:'realistic',label:st('space.light_realistic')}],
        onChange:v => update({timeLighting3d:v === 'realistic'})})}),
      !d.timeLighting3d && field({label:st('space.constant_light_3d'),
        control:selectControl<SpaceDialogState['constantLight3d']>({
          name:id('constant-light-3d'),value:d.constantLight3d,ariaLabel:st('space.constant_light_3d'),
          options:[{value:'day',label:st('space.constant_light_3d.day')},
            {value:'night',label:st('space.constant_light_3d.night')},
            {value:'twilight',label:st('space.constant_light_3d.twilight')}],
          onChange:constantLight3d => update({constantLight3d})})}),
      toggleRow({id:id('sun-rays'),title:st('space.aperture_light'),icon:'mdi:weather-sunny',
        checked:d.sunRays,onChange:v => update({sunRays:v})}),
      field({label:t('space.north'),htmlFor:id('north-deg'),help:port.help('gs.north.help'),
        error:northProblem ? st(northProblem.message) : undefined,
        control:port.northControl
          ? port.northControl({id:id('north-deg'),value:d.northDeg,raw:d.northDegInput ?? '',label:t('space.north'),
            angleHint:st('gs.north_angle_hint'),invalid:!!northProblem,badInput:d.northBadInput,onInput:northInput,onChange:northChange})
          : html`${compass(d.northDeg ?? 0,t('space.north'))}${unitInput({id:id('north-deg'),value:d.northDegInput ?? '',
              unit:'°',min:0,max:359,step:1,onInput:northInput})}`}),
      d.sunRays && d.northDeg === null && !northProblem
        ? callout({kind:'warning', role:'status',text:st('space.need_north')}) : nothing,
      d.sunRays && !sunStateOf(host.hass)
        ? callout({kind:'warning',role:'status',text:st('space.no_sun')}) : nothing,
      d.sunRays ? renderSunRayOriginSegment(d.sunRayOrigin,
        key => key === 'gs.sun_ray_origin' ? st('space.ray_origin_2d') : t(key),
        sunRayOrigin => update({sunRayOrigin})) : nothing,
    ]),
    group(st('space.artificial_light'),[
      colorRow({label:st('gs.default_light'), help:shelp('gs.default_light_help'),picker:colorField({
        hex:glow.c,opacity:glow.a,opacityLabel:st('gs.light_intensity'),
        picker:html`<hp-color-opacity data-hp="field" data-field=${id('glow-color')} .label=${st('gs.default_light')}
          hide-label flat-swatch .opacityLabel=${st('gs.light_intensity')} .pickerLabels=${host._colorPickerLabels}
          .color=${glow.c} .opacity=${glow.a} .showOpacity=${true}
          @hp-color-opacity-change=${(e:CustomEvent<{color:string;opacity:number}>) =>
            update({lightColors:{...d.lightColors,glow_light:{c:e.detail.color,a:e.detail.opacity}}})}></hp-color-opacity>`,
      })}),
      field({label:st('gs.glow_radius'),htmlFor:id('glow-radius'),help:port.help('gs.glow_radius.help'),
        hint:st('gs.glow_radius_hint'),error:radiusProblem ? st(radiusProblem.message) : undefined,
        control:unitInput({id:id('glow-radius'),value:d.glowRadiusInput ?? String(Math.round(d.glowRadiusCm / cm * 100) / 100),
          wide:true,min:0,step:0.1,invalid:!!radiusProblem,unit:host._imperial ? t('gs.unit_ft') : t('gs.unit_m'),
          onInput:raw => {
            const n = Math.round((strictNumber(raw) ?? 0) * cm);
            update({glowRadiusInput:raw,...(Number.isFinite(n) && n >= 10 && n <= 10000 ? {glowRadiusCm:n} : {})});
          }})}),
    ]),
    group(st('space.moon_display'),[
      toggleRow({id:id('moon'),title:st('gs.moon'),icon:'mdi:moon-waning-crescent',
        caption:st('space.moon_separate'), describedBy:d.moon ? id('moon-status') : undefined,checked:d.moon,onChange:v => update({moon:v})}),
      d.moon ? callout({id:id('moon-status'), text:moonStatus ? html`<span data-moon-status=${moonStatus.reason}>${moonStatusText(moonStatus,st)}</span>` : st('gs.moon_hint')}) : nothing,
    ]),
    renderSpaceCopy(port, d, id, 'lighting', !!(northProblem || radiusProblem)),
    renderSpaceReset(port,d,'lighting'),
  ])});
}

function renderBackground(port: SpaceFormPort, d: SpaceDialogState, id:(n:string) => string): TemplateResult {
  const {host} = port, t = host._t.bind(host), {st,shelp} = settingsCopy(host);
  const allowImages = planHostOf(host).capabilities.decorAssets && host._haDecorAssetsApi === DECOR_ASSETS_API_VERSION;
  const imageMode = d.bgMode === 'single' || d.bgMode === 'phases';
  const label = st('space.background_label');
  const color = d.bgColor || (d.bgMode === 'static' ? host._stageBgHex() : '');
  return formCard({id:'background', title:st('space.section_background'), body:spaceFormSections(port,[
    field({label,htmlFor:id('bg-mode'),help:shelp('space.background_choice.help'),
      control:selectControl<SpaceBackgroundChoice>({
        name:id('bg-mode'),value:d.bgMode,ariaLabel:label,disabled:d.busy,
        options:[
          {value:'single',label:st('space.background_image_single'),disabled:!allowImages},
          {value:'static',label:t('gs.bg_static')},
          {value:'phases',label:st('space.background_image_phases'),disabled:!allowImages},
          {value:'daynight',label:t('gs.bg_daynight')},
        ],
        onChange:bgMode => set(port,{...d,bgMode,bgImageBase:undefined,backgroundPicker:undefined,backgroundCopyResult:undefined}),
      }),
    }),
    d.bgMode === 'static' ? colorRow({label:t('space.bg_color'),picker:colorField({hex:color,
      valueLabel:d.bgColor ? undefined : t('gs.bg_default'), disabled:d.busy,
      resetLabel:d.bgColor ? t('gs.bg_default') : undefined,
      onReset:() => set(port,{...d,bgColor:null,backgroundCopyResult:undefined}),
      picker:html`<hp-color-opacity data-hp="field" data-field="space-bg-color" .label=${t('space.bg_color')}
        hide-label flat-swatch .pickerLabels=${host._colorPickerLabels} .color=${color} .opacity=${1} .showOpacity=${false}
        @hp-color-opacity-change=${(e:CustomEvent<{color:string}>) => set(port,{...d,bgColor:e.detail.color,backgroundCopyResult:undefined})}></hp-color-opacity>`})}) : nothing,
    d.bgMode === 'daynight' ? settingsBackgroundPreviews(
      [st('gs.phase_dawn'),st('gs.phase_day'),st('gs.phase_dusk'),st('gs.phase_night')],
      [st('gs.daynight_source'),st('gs.daynight_rules'),st('gs.daynight_clock')], st('gs.phase_details')) : nothing,
    imageMode && allowImages ? renderBackgroundImages(port,d) : nothing,
    renderSpaceCopy(port, d, id, 'background'),
    renderSpaceReset(port,d,'background'),
  ])});
}

async function toggleBackgroundPicker(port: SpaceFormPort, slot: BackgroundSlot): Promise<void> {
  const { host } = port;
  const draft = host._spaceDialog;
  if (!draft || draft.busy) return;
  if (draft.backgroundPicker?.slot === slot) {
    set(port, { ...draft, backgroundPicker: undefined });
    return;
  }
  const pending = { slot };
  const authorized = captureWriteAuthority(host);
  set(port, { ...draft, backgroundPicker: pending });
  try {
    const response = await host.planHost.request({ type: 'houseplan/assets/list' });
    const current = host._spaceDialog;
    if (!authorized() || current?.backgroundPicker !== pending) return;
    const catalog = adoptDecorAssets(response);
    host._decorAssets = new Map([...host._decorAssets, ...catalog]);
    set(port, { ...current, backgroundPicker: { slot, assets: [...catalog.values()] } });
  } catch {
    const current = host._spaceDialog;
    if (authorized() && current?.backgroundPicker === pending) {
      set(port, { ...current, backgroundPicker: { slot, failed: true } });
    }
  }
}

function renderBackgroundPicker(port: SpaceFormPort, draft: SpaceDialogState, slot: BackgroundSlot): TemplateResult | typeof nothing {
  const picker = draft.backgroundPicker;
  if (picker?.slot !== slot) return nothing;
  const { host } = port;
  const t = host._t.bind(host);
  if (!picker.assets?.length) {
    const status = picker.failed ? 'backup.error.io_error' : picker.assets ? 'decor.image_none' : 'space.loading';
    return html`<div role="status" class="hpf-reading-empty">${t(status)}</div>`;
  }
  return html`<div class="hpf-background-gallery" role="group" aria-label=${t('space.pick_saved')}>
    ${picker.assets.map(asset => html`<button type="button" class="btn ghost" title=${asset.name}
      data-hp="action" data-action="background-image-select" data-value=${asset.asset_id} ?disabled=${draft.busy}
      @click=${() => {
        const current = host._spaceDialog;
        if (!current || current.busy || current.backgroundPicker !== picker) return;
        const backgroundImages = { ...current.backgroundImages, [slot]: asset.asset_id };
        const backgroundUploads = { ...current.backgroundUploads };
        delete backgroundUploads[slot];
        set(port, { ...current, backgroundImages, backgroundUploads, backgroundPicker: undefined, backgroundCopyResult: undefined });
      }}>
      <img class="hpf-file-thumbnail" src=${host._display(asset.url)} alt="" loading="lazy" decoding="async" />
      <span>${asset.name}</span>
    </button>`)}
  </div>`;
}

function renderBackgroundImages(port: SpaceFormPort, draft: SpaceDialogState): TemplateResult {
  const { host } = port, { st } = settingsCopy(host);
  const t = host._t.bind(host), background = draft.backgroundImages || {};
  const slots = activeBackgroundSlots(draft.bgMode);
  return html`<div class="hpf-background-slots">
    ${slots.map(slot => {
      const file = draft.backgroundUploads?.[slot];
      const asset = host._decorAssets.get(background[slot] || '');
      const label = st(`space.background_image_${slot}`);
      const hasImage = !!(file || background[slot]);
      const action = t(hasImage ? 'btn.replace' : 'btn.upload');
      const name = file?.name || asset?.name;
      const src = file ? filePreview(file) : asset && host._display(asset.url);
      return html`<div class="hpf-background-slot" role="group" aria-label=${label}>
        <div class="hpf-background-name">
          <span class="hpf-label">${label}</span>
          ${name ? html`<span class="hpf-background-filename" title=${name}>${name}</span>` : nothing}
        </div>
        <div class="hpf-background-actions">
          <span class="hpf-background-thumb" aria-hidden="true">
            ${src ? html`<img src=${src} alt="" decoding="async" />` : html`<ha-icon icon="mdi:image-outline"></ha-icon>`}
          </span>
          <button type="button" class="btn ghost" data-hp="action" data-action="background-image-pick"
            data-value=${slot} aria-label=${`${label}: ${action}`} ?disabled=${draft.busy}
            @click=${(event: Event) => ((event.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement).click()}>${action}</button>
          <input type="file" hidden accept=${BACKGROUND_FILE_ACCEPT} data-hp="image-upload" data-kind="space-background" data-slot=${slot}
            @change=${(event: Event) => {
              const input = event.currentTarget as HTMLInputElement;
              const next = input.files?.[0];
              input.value = '';
              const current = host._spaceDialog;
              if (!next || !current || current.busy || !activeBackgroundSlots(current.bgMode).includes(slot)) return;
              if (next.size > BACKGROUND_FILE_LIMIT) {
                captureToast(host)(t('space.background_image_too_large'), 'space.background_image_too_large');
                return;
              }
              set(port, {...current,backgroundUploads:{...current.backgroundUploads,[slot]: next},backgroundPicker:undefined,backgroundCopyResult:undefined});
            }} />
          <button type="button" class="btn ghost" data-hp="action" data-action="background-image-gallery"
            data-value=${slot} aria-label=${label + ': ' + t('space.pick_saved')}
            aria-expanded=${String(draft.backgroundPicker?.slot === slot)} ?disabled=${draft.busy}
            @click=${() => toggleBackgroundPicker(port, slot)}>
            <ha-icon aria-hidden="true" icon="mdi:image-multiple-outline"></ha-icon>
            <span>${st('space.background_gallery')}</span>
          </button>
          ${hasImage ? html`<button type="button" class="iconbtn" data-hp="action"
            data-action="background-image-remove" data-value=${slot} data-hp-tooltip=${st('space.background_image_remove')}
            aria-label=${`${label}: ${st('space.background_image_remove')}`} ?disabled=${draft.busy}
            @click=${() => {
              const backgroundImages = {...background}, backgroundUploads = {...draft.backgroundUploads};
              delete backgroundImages[slot];
              delete backgroundUploads[slot];
              set(port, {...draft,backgroundImages,backgroundUploads,backgroundPicker:undefined,backgroundCopyResult:undefined});
            }}><ha-icon icon="mdi:close"></ha-icon></button>` : nothing}
        </div>
        ${renderBackgroundPicker(port,draft,slot)}
      </div>`;
    })}
    ${draft.bgMode === 'phases' ? html`<p class="hpf-hint">${st(draft.bgImageBase === 'static'
      ? 'space.background_gap_static' : 'space.background_gap')}</p>` : nothing}
  </div>`;
}

/** Onboarding keeps its original unsectioned layout. */
function spaceFormSections(port: SpaceFormPort, rows: readonly FormSectionContent[]): TemplateResult {
  return port.northControl ? formSections(rows) : html`${rows}`;
}
