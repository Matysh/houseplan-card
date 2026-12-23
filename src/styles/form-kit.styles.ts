import { floatingSurfaceCss } from './floating-surface.styles';
import { formKitErrorCss, formKitTextareaCss } from './form-input.styles';
import { settingsTextLinkCss } from './settings-action.styles';
import { controlReducedMotionCss } from './ui-motion.styles';
import { selectionListCss } from './selection-list.styles';
import { staticReadingCss } from './reading-kit.styles';
import { formKitValue, formKitRecipeCss, type FormKitRecipe } from './form-kit-parameters';
/**
 * Общий набор контролов формы (#594, шаг 1 эпика #591).
 *
 * Правила ряда-переключателя, карточки-группы, фокуса и выключенного состояния
 * взяты из редактора боковой панели (`summary-panel-editor-style.ts`): он сделан
 * по макетам дизайнера и уже живёт в продукте. Чтобы «общий» не оказался общим
 * на словах, набор параметризован именами — контейнер формы, префикс классов,
 * карточки, футер и токены цвета, — и обязан воспроизводить текст панели
 * дословно (проверяется замороженной фикстурой в `test/form-kit.test.mjs`).
 *
 * Возвращается строка, а не тег `css`: лист панели вклеивается в ленивый sheet
 * строкой, а карточка вносит тот же текст через `unsafeCSS`. Один источник —
 * два потребителя.
 */

export interface FormKitCssOptions {
  /** Opt into shared parameter slots; historical default recipes stay frozen. */
  parameterized?: boolean;
  /** Класс контейнера формы: `.summary-editor` у панели, `.hpf-form` у диалогов. */
  form: string;
  /** Префикс частей: `summary` даёт `.summary-switch`, `hpf` — `.hpf-switch`. */
  prefix: string;
  /** Селекторы карточек-групп: у панели их два, у диалогов один. */
  cards: readonly string[];
  /** Класс футера — его кнопки получают ту же обводку фокуса. */
  footer: string;
  /** Имена переменных темы: поверхность, линия, акцент, а для диалогов ещё
   *  канва, приглушённый текст, тинт активного состояния и опасность. */
  tokens: {
    surface: string; line: string; accent: string;
    canvas: string; muted: string; tint: string; tintLine: string; danger: string;
  };
}

/** Параметры панели: с ними генератор обязан вернуть её нынешние правила. */
export const SUMMARY_PANEL_FORM_KIT: FormKitCssOptions = {
  form: '.summary-editor',
  prefix: 'summary',
  cards: ['.summary-general', '.summary-blocks-card'],
  footer: '.summary-editor-footer',
  tokens: {
    surface: '--summary-editor-surface',
    line: '--summary-editor-line',
    accent: '--summary-editor-accent',
    // Панель дополнительных токенов не использует: её лист собирается из общих
    // фрагментов, а extras она не получает. Имена стоят, чтобы тип был полным.
    canvas: '--summary-editor-surface',
    muted: '--secondary-text-color',
    tint: '--summary-editor-surface',
    tintLine: '--summary-editor-line',
    danger: '--error-color',
  },
};

/** Параметры диалогов карточки. */
export const CARD_DIALOG_FORM_KIT: FormKitCssOptions = {
  // `hp-dialog .hpf-form`, а не `.hpf-form`: generic-правила диалогов
  // (`hp-dialog .body { display: flex }`, `hp-dialog .body label { … }`) имеют
  // ту же специфичность, и без тега набор проигрывал бы им на display и подписях.
  form: 'hp-dialog .hpf-form',
  prefix: 'hpf',
  cards: ['.hpf-card'],
  footer: '.hpf-footer',
  tokens: {
    surface: '--hpf-surface',
    line: '--hpf-line',
    accent: '--hpf-accent',
    canvas: '--hpf-canvas',
    muted: '--hpf-muted',
    tint: '--hpf-tint',
    tintLine: '--hpf-tint-line',
    danger: '--hpf-danger',
  },
};

/**
 * Правила, общие с панелью, — по одному фрагменту на правило (#597).
 *
 * Разрезано не ради красоты: в листе панели эти правила НЕ идут подряд, между
 * ними стоят её собственные (`button { font: inherit }`, `svg { … }`). Пока
 * генератор отдавал их одним куском, переезд панели на общий источник требовал
 * бы переставить её объявления — то есть переписать каскад под инструмент.
 * Отдельные фрагменты позволяют подставить каждый ровно туда, где он стоит
 * сейчас, и собранный лист совпадает с прежним побайтово.
 */
export function formKitCardsCss(options: FormKitCssOptions): string {
  const { cards, tokens } = options;
  return `  ${cards.join(',\n  ')} {
    min-width: 0;
    padding: 14px;
    border: ${formKitValue(options, 'card-border', `1px solid var(${tokens.line})`)};
    border-radius: ${formKitValue(options, 'card-radius', '11px')};
    background: ${formKitValue(options, 'card-background', `var(${tokens.surface})`)};
  }`;
}

/** Обводка фокуса формы и её футера. */
export function formKitFocusCss({ form, footer, tokens, parameterized }: FormKitCssOptions): string {
  if (parameterized) return `  ${form} input:focus-visible,
  ${form} select:focus-visible {
    outline: 2px solid var(${tokens.accent});
    outline-offset: 2px;
  }
  ${form} button, ${footer} button { outline:none; box-shadow:none; }
  ${form} button.hpf-tab-focus:focus:not(.danger):not(:disabled), ${footer} button.hpf-tab-focus:focus:not(.danger):not(:disabled) {
    border-color:var(${tokens.accent});
  }`;
  return `  ${form} input:focus-visible,
  ${form} select:focus-visible,
  ${form} button:focus-visible,
  ${footer} button:focus-visible {
    outline: 2px solid var(${tokens.accent});
    outline-offset: 2px;
  }`;
}

/** Выключенные контролы. */
export function formKitDisabledCss(options: FormKitCssOptions): string {
  const { form } = options;
  return `  ${form} button:disabled,
  ${form} input:disabled,
  ${form} select:disabled { opacity: .4; cursor: ${options.parameterized ? 'not-allowed' : 'default'}; }`;
}

/** Ряд-переключатель: подпись слева, переключатель справа. */
export function formKitSwitchRowCss({ form, prefix }: FormKitCssOptions): string {
  return `  ${form} .${prefix}-switch {
    display: flex;
    min-width: 0;
    min-height: 54px;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin: 0;
    color: var(--primary-text-color);
    cursor: pointer;
  }`;
}

/** Подпись ряда-переключателя: заголовок и пояснение мелким шрифтом. */
export function formKitSwitchCaptionCss({ prefix }: FormKitCssOptions): string {
  return `  .${prefix}-switch-caption { display: grid; min-width: 0; gap: 3px; }
  .${prefix}-switch-caption strong { font-size: .875rem; font-weight: 600; overflow-wrap: anywhere; }
  .${prefix}-switch-caption small { font-size: .8125rem; color: var(--secondary-text-color); overflow-wrap: anywhere; }`;
}

/** Все общие правила подряд — так их берут диалоги карточки. */
function sharedCss(options: FormKitCssOptions, withSwitch: boolean): string {
  const switchRules = !withSwitch ? '' : `\n${formKitSwitchRowCss(options)}\n${formKitSwitchCaptionCss(options)}`;
  return `${formKitCardsCss(options)}\n${formKitFocusCss(options)}\n${formKitDisabledCss(options)}${switchRules}`;
}

/**
 * Контролы, которых у панели нет (#594, расширено в #600 по референсу
 * `docs/design/600-settings-dialogs/reference/styles.css` — с #681 только в
 * истории git, см. README той папки).
 *
 * Числа — из §3.1 `SPEC.md` референса; цвета — через переменные темы HA, а не
 * hex прототипа: тёмная тема обязательна. Всё здесь видит только ленивый
 * редакторский граф — панель эти правила не получает (#597 К9).
 *
 * Сегмент (`-seg`): подпись варианта не рвётся посреди слова (ревью #600 r1,
 * M1 — «Temperatur/e» в пяти колонках). Колонка не сжимается ниже самого
 * длинного слова (`min-width: fit-content`; браузер без него берёт `0`
 * строкой выше), слова переносятся только по пробелам (`overflow-wrap:
 * normal`), а если варианты не помещаются в ряд — сегмент переносится на
 * вторую строку целыми кнопками (`flex-wrap`), а не ломает текст.
 */
/** Shared field paint; legacy output remains compatible with the frozen API. */
export type FieldDensity = 'standard' | 'property' | 'editor';
export function textFieldsCss(options: FormKitCssOptions, selectors: string, density: FieldDensity = 'standard', inlineSize?: '74px' | '4.2em' | '5.5em'): string {
  const { tokens } = options;
  const guard = density === 'standard' ? '' : ':not([aria-disabled=true]):not(:has(:disabled))';
  const compact = density !== 'standard';
  return `  ${selectors} {
    box-sizing: border-box;
    width: ${inlineSize ?? '100%'};
    min-width: 0;
    min-height: ${compact ? '36px' : '44px'};${compact ? '\n    height: 36px;' : ''}
    padding: ${compact ? '0 10px' : options.parameterized ? '10px 12px' : '8px 10px'};
    border: 1px solid var(${tokens.line});
    border-radius: ${compact ? '5px' : '7px'};
    background: var(${compact ? tokens.canvas : tokens.surface});
    color: var(--primary-text-color);
    font: inherit;
    font-size: ${compact ? '14px' : options.parameterized ? '13px' : '.875rem'};
    line-height: ${options.parameterized && !compact ? '22px' : '1.4'};${compact ? '\n    font-variant-numeric:tabular-nums;' : ''}
  }${options.parameterized || compact ? `
  :is(${selectors}):not(select):not(button):not(:disabled)${guard} { cursor:text; }
  :is(${selectors}):not(:disabled)${guard}:hover { border-color:var(${tokens.accent}); }
  :is(${selectors}):not(:disabled)${guard}:focus { outline:none; border-color:var(${tokens.accent}); box-shadow:inset 0 0 0 1px var(${tokens.accent}); }
  :is(${selectors})[aria-invalid=true], :is(${selectors}).bad { border-color:var(${tokens.danger}); }
` : ''}${compact ? `
  :is(${selectors}):is(div) { display:flex; align-items:center; gap:7px; }
  :is(${selectors}):is(:disabled,[aria-disabled=true]) { opacity:.5; cursor:not-allowed; }
` : ''}
`;
}

/** Native fields and composite units share a finite compact density. */
export function unitFieldsCss(options: FormKitCssOptions, selector?: string, density: FieldDensity = 'standard'): string {
  const { form, prefix: p, tokens } = options;
  if (density !== 'standard') {
    const unit = selector ?? `.${p}-unit`;
    return textFieldsCss(options, unit, density) + `
  ${unit} { display:flex; align-items:center; gap:7px; flex-wrap:nowrap; font-variant-numeric:tabular-nums; }
  ${unit} > input { box-sizing:border-box; width:100%; min-width:0; height:34px; padding:0; border:0; border-radius:0; background:none; color:inherit; font:inherit; font-size:14px; appearance:textfield; outline:none; box-shadow:none; }
  ${unit} > input:is(:focus,:focus-visible) { border:0; outline:none; box-shadow:none; }
  ${unit} > input::-webkit-inner-spin-button, ${unit} > input::-webkit-outer-spin-button { appearance:none; margin:0; }
  ${unit} > span, .${p}-unit-label { color:var(${tokens.muted}); margin-left:auto; font-size:11px; padding:0; white-space:nowrap; }
  ${unit}:focus-within { border-color:var(${tokens.accent}); ${options.parameterized
    ? `outline:none; box-shadow:inset 0 0 0 1px var(${tokens.accent});`
    : `outline:1px solid var(${tokens.accent}); outline-offset:-1px;`} }
  ${unit}:has(> input[readonly]) { background:var(${tokens.surface}); color:var(${tokens.muted}); }
  ${unit}:has(> input:disabled) { opacity:.5; cursor:not-allowed; }
  ${unit}:has(> input[aria-invalid=true]) { border-color:var(${tokens.danger}); }
`;
  }
  return `  .${p}-unit { ${options.parameterized ? 'box-sizing:border-box; ' : ''}display: inline-flex; align-items: center; height: 44px; border: 1px solid var(${tokens.line}); border-radius: 7px; background: var(${tokens.surface}); }
  .${p}-unit > input { box-sizing: border-box; width: 5.5em; min-width: 5.5em; height: 100%; padding: 8px 9px; border: 0; border-radius: 7px; background: none; color: var(--primary-text-color); font: inherit; font-size: .875rem; font-variant-numeric: tabular-nums; }
${options.parameterized ? `  .${p}-unit > input:is(:focus,:focus-visible), ${form} .${p}-unit > input:is(:focus,:focus-visible) { border:0; outline:none; box-shadow:none; }`
    : `  ${form} .${p}-unit > input:focus { outline: 0; }`}
  .${p}-unit > span { padding: 0 11px 0 3px; white-space: nowrap; color: var(${tokens.muted}); font-size: .875rem; }
${options.parameterized ? `  .${p}-unit:not(:has(> input:disabled)):hover { border-color:var(${tokens.accent}); }
  .${p}-unit:focus-within { border-color:var(${tokens.accent}); outline:none; box-shadow:inset 0 0 0 1px var(${tokens.accent}); }`
    : `  .${p}-unit:focus-within { outline: 2px solid var(${tokens.accent}); outline-offset: 2px; }`}
  .${p}-unit.${p}-unit-wide, .${p}-unit.${p}-unit-wide > input { width: 100%; min-width: 0; }
  .${p}-field > .${p}-unit:not(.${p}-unit-wide) { justify-self: start; }
`;
}

/** Colour/alpha composite: ordinary settings and compact editor fields have one owner. */
export function colorFieldsCss(options: FormKitCssOptions, selector?: string, density: FieldDensity = 'standard'): string {
  const { prefix: p, tokens } = options;
  if (density !== 'standard') {
    const field = selector ?? `.${p}-colorfield`;
    return textFieldsCss(options, field, density) + `
  ${field} { display:flex; align-items:center; flex-wrap:nowrap; gap:5px; padding:0 8px; font-size:12px; }
  ${field} hp-color-opacity { width:15px; height:15px; flex:0 0 15px; }
  ${field} .${p}-empty-swatch { width:15px; height:15px; flex:0 0 15px; border:1px solid var(${tokens.line}); border-radius:3px; background:linear-gradient(135deg,transparent 45%,var(${tokens.line}) 46%,var(${tokens.line}) 53%,transparent 54%); }
  ${field} .${p}-hex { color:var(--primary-text-color); font:inherit; font-size:12px; padding:0; font-variant-numeric:tabular-nums; }
  ${field} .${p}-opacity { font-size:11px; color:var(${tokens.muted}); margin-left:auto; }
  ${field}:has(.${p}-inline-hex) { display:grid; grid-template-columns:24px minmax(56px,1fr) 28px 8px; gap:2px; padding-inline:4px; cursor:default; }
  ${field}:has(.${p}-inline-hex):has(.${p}-inline-alpha:placeholder-shown) { grid-template-columns:24px minmax(56px,1fr) minmax(0,1fr) 8px; }
  ${field} > .${p}-opacity.${p}-inline-opacity, ${field} .${p}-inline-opacity > .${p}-unit { display:contents; }
  ${field} .${p}-inline-hex, ${field} .${p}-inline-opacity .${p}-unit > input {
    box-sizing:border-box; min-width:0; width:100%; height:28px; margin:0; padding:3px 2px;
    border:0; border-radius:4px; background:transparent; color:var(--primary-text-color);
    font:inherit; font-size:12px; line-height:20px; font-variant-numeric:tabular-nums; cursor:text; outline:0;
  }
  ${field} .${p}-inline-alpha { text-align:right; appearance:textfield; }
  ${field} .${p}-inline-alpha::-webkit-inner-spin-button { appearance:none; }
  ${field} .${p}-inline-opacity .${p}-unit > span { margin:0; font-size:12px; color:var(${tokens.muted}); }
  ${field}:focus-within { border-color:var(${tokens.accent}); }
  ${field} .${p}-inline-hex:hover, ${field} .${p}-inline-alpha:hover { background:color-mix(in srgb,var(${tokens.accent}) 8%,transparent); }
  ${field} input[aria-invalid=true] { box-shadow:inset 0 -2px var(${tokens.danger}); }
`;
  }
  return `  .${p}-colorfield {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    width: fit-content;
    max-width: 100%;
    min-height: 44px;
    padding: 3px 10px 3px 3px;
    border: 1px solid var(${tokens.line});
    border-radius: 9px;
    background: ${formKitValue(options, 'colorfield-background', `var(${tokens.canvas})`)};
  }
${options.parameterized ? `  .${p}-colorfield { cursor:pointer; transition:border-color 160ms ease; }
  .${p}-colorfield:hover { border-color:var(${tokens.accent}); }
` : ''}  .${p}-colorfield > hp-color-opacity { flex: 0 0 auto; }
  .${p}-hex { font-size: .875rem; color: var(${tokens.muted}); font-variant-numeric: tabular-nums; }
  .${p}-colorfield > .${p}-opacity { display: flex; align-items: center; gap: 8px; font-size: .875rem; color: var(${tokens.muted}); }
  .${p}-colorfield > .${p}-opacity > .${p}-unit { height: 38px; }
  .${p}-colorfield > .${p}-opacity > .${p}-unit > input { width: 4.8em; min-width: 4.8em; }
`;
}

/** Shared native checkbox/radio label, including existing labelled filter controls. */
export function checkLabelsCss(options: FormKitCssOptions, selector?: string, wrapping: 'inline' | 'wrap' = 'inline'): string {
  const { prefix:p, tokens } = options;
  const label = selector ? `:is(${selector})` : `.${p}-check`;
  return `  ${label} { display: inline-flex; align-items: center; gap: 7px; min-height: 44px; font-size: .875rem; color: var(${tokens.muted}); cursor: pointer; white-space: ${wrapping === 'wrap' ? 'normal' : 'nowrap'}; }
  ${label} > input { width: 18px; height: 18px; margin: 0; accent-color: var(${tokens.accent}); cursor: pointer; }${wrapping === 'wrap' ? `\n  ${label} > input { flex:none; }` : ''}
  ${label}:has(input:disabled), ${label}:has(input:disabled) * { cursor:not-allowed; }
${options.parameterized ? `  ${label}:has(ha-switch[disabled]), ${label}:has(ha-switch[disabled]) * { cursor:not-allowed; }\n` : ''}`;
}

/** Shared callout surface. Compact informational copy keeps the same theme/motion owners. */
export function calloutSurfaceCss(options: FormKitCssOptions, selector: string, density: 'standard' | 'compact' = 'standard'): string {
  const { tokens } = options;
  const compact = density === 'compact';
  return `  ${selector} {
    display: ${compact ? 'block' : 'flex'};
    gap: 8px;
    margin: 0;
    padding: ${compact ? '8px 10px' : formKitValue(options, 'callout-padding', `11px 12px`)};
    border-radius: ${compact ? '0' : formKitValue(options, 'callout-radius', `8px`)};
    background: ${compact ? 'color-mix(in srgb,var(--info-color,var(--hpf-accent)) 10%,var(--hpf-surface))' : formKitValue(options, 'callout-background', `var(${tokens.tint})`)};
    color: var(${compact ? '--secondary-text-color' : '--primary-text-color'});
    font-size: ${compact ? '12px' : formKitValue(options, 'callout-font-size', `.875rem`)};
    line-height: ${compact ? '1.5' : formKitValue(options, 'callout-line-height', `1.6`)};${compact ? '\n    border-inline-start:3px solid var(--info-color,var(--hpf-accent));' : options.parameterized ? `\n    border-inline-start: ${formKitValue(options, 'callout-border', `0`)};` : ''}
  }
`;
}

// Candidate button padding reserves its 1px border inside the two historical
// FormKit densities; non-button listbox rows retain their own focus/geometry.
function extrasCss(options: FormKitCssOptions): string {
  const { form, prefix, tokens } = options;
  const p = prefix;
  return `  ${form} { display: ${formKitValue(options, 'form-display', 'grid')}; gap: 16px; }
  ${form} label { margin: 0; font-size: inherit; color: inherit; }
  ${form} .${p}-card { padding: 0; overflow: ${formKitValue(options, 'card-overflow', 'hidden')}; }${options.parameterized ? `\n  ${form} .${p}-card.${p}-card-padded { padding:14px; }` : ''}
  .${p}-head {
    display: flex;
    min-width: 0;
    align-items: center;
    gap: 4px;
    margin: ${formKitValue(options, 'head-margin', '0')};
    padding: ${formKitValue(options, 'head-padding', '16px 16px 12px')};${options.parameterized ? `\n    border-bottom: ${formKitValue(options, 'head-border-bottom', '0')};` : ''}
  }
  .${p}-head h3 { margin: 0; font-size: ${formKitValue(options, 'heading-font-size', '1.25rem')}; line-height: ${formKitValue(options, 'heading-line-height', '1.3')}; font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
  .${p}-body { display: grid; gap: ${formKitValue(options, 'body-gap', '15px')}; padding: ${formKitValue(options, 'body-padding', '0 16px 16px')}; }
  .${p}-body:first-child { padding-top: ${formKitValue(options, 'body-first-padding-top', '16px')}; }
  .${p}-sub { display: flex; align-items: center; gap: 4px; min-height: ${formKitValue(options, 'sub-min-height', '28px')}; margin: 7px 0 -3px; }
  .${p}-sub h4 { margin: 0; font-size: ${formKitValue(options, 'subheading-font-size', '1rem')}; line-height: 1.4; font-weight: 600; }
  .${p}-field { display: grid; gap: 7px; min-width: 0; }
  .${p}-field > .${p}-label,
  .${p}-labelrow { display: flex; align-items: center; gap: 4px; min-height: ${formKitValue(options, 'label-min-height', '32px')}; font-size: ${formKitValue(options, 'label-font-size', '.875rem')}; font-weight: ${formKitValue(options, 'label-font-weight', '600')}; color: ${formKitValue(options, 'label-color', `var(${tokens.muted})`)}; }
  ${staticReadingCss(`.${p}-labelrow > label, .${p}-head h3, .${p}-sub h4, .${p}-section-heading, .${p}-hint, .${p}-note`)}
  .${p}-section-heading { margin:0 0 var(--sp-6,24px); font-size:var(--fs-l,14px); font-weight:600; }
  .${p}-hint { margin: 0; font-size: ${formKitValue(options, 'hint-font-size', '.875rem')}; line-height: ${formKitValue(options, 'hint-line-height', '1.5')}; color: var(${tokens.muted}); }
${formKitErrorCss(`.${p}-error`, tokens.danger)}
  .${p}-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .${p}-grid.${p}-grid-narrow { grid-template-columns: minmax(0, 1fr) 175px; }
${textFieldsCss(options, `${form} .${p}-input,\n  ${form} .${p}-select` + (options.parameterized ? ',\n  hp-dialog.ui-dialog :is(input[type=text],input[type=search],.supportmessage,.supportraw,.namein,.areasel,.tempin)' : ''))}  ${form} .${p}-select {
    appearance: none;
    padding-right: 32px;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='7' viewBox='0 0 12 7'%3E%3Cpath d='M1 1l5 5 5-5' fill='none' stroke='%23888' stroke-width='1.7' stroke-linecap='round'/%3E%3C/svg%3E");
    background-position: right 10px center;
    background-repeat: no-repeat;
    background-size: 12px 7px;
    cursor: pointer;
  }
  ${form} .${p}-input:hover, ${form} .${p}-select:hover { border-color: var(${tokens.muted}); }
  ${form} .${p}-input:focus, ${form} .${p}-select:focus { border-color: var(${tokens.accent}); outline: none; }
  ${form} [aria-invalid="true"] { border-color: var(${tokens.danger}) !important; }
${unitFieldsCss(options)}  .${p}-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; }
  .${p}-actions > input[type="file"] { display: none; }
  .${p}-row {
    display: flex;
    min-width: 0;
    min-height: 44px;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .${p}-row > .${p}-label { min-width: 0; overflow-wrap: anywhere; }
  .${p}-toggle {
    display: grid;
    grid-template-columns: ${formKitValue(options, 'toggle-columns', `28px minmax(0, 1fr) 44px`)};
    grid-template-rows: auto auto;
    align-items: center;
    column-gap: 10px;
    row-gap: 4px;
    min-height: ${formKitValue(options, 'toggle-min-height', `58px`)};
    margin: ${formKitValue(options, 'toggle-margin', '0')};
    padding: ${formKitValue(options, 'toggle-padding', `11px 0`)};
    color: var(--primary-text-color);
    cursor: pointer;
  }
  .${p}-toggle.${p}-noicon { grid-template-columns: minmax(0, 1fr) 44px; }
  .${p}-toggle > .${p}-toggle-icon { grid-column: 1; grid-row: 1; display: ${formKitValue(options, 'toggle-icon-display', `flex`)}; align-items: center; justify-content: center; width: 28px; color: var(${tokens.muted}); --mdc-icon-size: 19px; }
  .${p}-toggle > .${p}-toggle-title { grid-row: 1; display: ${formKitValue(options, 'toggle-title-display', `flex`)}; align-items: center; gap: 4px; min-width: 0; min-height: ${formKitValue(options, 'toggle-title-min-height', `28px`)}; font-size: ${formKitValue(options, 'toggle-title-font-size', `.875rem`)}; font-weight: ${formKitValue(options, 'toggle-title-font-weight', '600')}; line-height: ${formKitValue(options, 'toggle-title-line-height', `1.4`)}; }
  .${p}-toggle > .${p}-toggle-title > span { min-width: 0; overflow-wrap: ${formKitValue(options, 'toggle-title-wrap', `anywhere`)};${options.parameterized ? 'word-break:normal;' : ''} }
  .${p}-toggle > .${p}-toggle-caption { grid-row: 2; margin: 0; font-size: ${formKitValue(options, 'hint-font-size', '.875rem')}; line-height: ${formKitValue(options, 'hint-line-height', '1.5')}; color: var(${tokens.muted}); overflow-wrap: anywhere; }
  .${p}-toggle:not(.${p}-noicon) > .${p}-toggle-title, .${p}-toggle:not(.${p}-noicon) > .${p}-toggle-caption { grid-column: ${formKitValue(options, 'toggle-text-column', `2`)}; }
  .${p}-toggle.${p}-noicon > .${p}-toggle-title, .${p}-toggle.${p}-noicon > .${p}-toggle-caption { grid-column: ${formKitValue(options, 'toggle-text-column', `1`)}; }
  .${p}-toggle > input { grid-column: ${formKitValue(options, 'toggle-input-column', `-2`)}; grid-row: ${formKitValue(options, 'toggle-input-row', `1 / 3`)}; align-self: center; }
  .${p}-toggle.${p}-compact { grid-template-rows: auto; min-height: ${formKitValue(options, 'toggle-min-height', `40px`)}; padding: ${formKitValue(options, 'toggle-padding', `2px 0`)}; }
  .${p}-toggle.${p}-compact > .${p}-toggle-title { font-weight: 500; min-height: ${formKitValue(options, 'toggle-title-min-height', `24px`)}; }
  .${p}-toggle.${p}-compact > .${p}-toggle-icon { --mdc-icon-size: 18px; }
  .${p}-toggle:has(input:disabled) { cursor: default; }
  .${p}-toggle:has(input:disabled) > .${p}-toggle-title, .${p}-toggle:has(input:disabled) > .${p}-toggle-caption { opacity: .65; }
  .${p}-compact-list { display: grid; gap: 2px; }
  .${p}-toggle > input {
    appearance: none;
    position: relative;
    width: 44px;
    height: 44px;
    flex: 0 0 44px;
    margin: 0;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
  }
  .${p}-toggle > input::before {
    content: '';
    position: absolute;
    box-sizing: border-box;
    width: 36px;
    height: 22px;
    inset: 11px 4px;
    border: 1px solid var(${tokens.line});
    border-radius: 12px;
    background: color-mix(in srgb, var(${tokens.surface}) 65%, var(${tokens.muted}));
  }
  .${p}-toggle > input::after {
    content: '';
    position: absolute;
    width: 16px;
    height: 16px;
    top: 50%;
    left: 7px;
    border-radius: 50%;
    background: var(--text-primary-color, #fff);
    box-shadow: 0 1px 2px rgb(0 0 0 / 20%);
    transform: translateY(-50%);
    transition: left var(--hpf-paint-duration,160ms) var(--hpf-paint-easing,ease);
  }
  .${p}-toggle > input:checked::before { background: var(${tokens.accent}); border-color: var(${tokens.accent}); }
  .${p}-toggle > input:checked::after { left: 21px; }
  .${p}-toggle.${p}-compact > input { grid-row: 1; }
  .${p}-toggle > input:disabled { cursor: default; }
  .${p}-toggle > input:disabled::before { opacity: .4; }
  .${p}-seg {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(${tokens.line});
    border-radius: 7px;
    background: var(${tokens.canvas});
  }
  .${p}-seg label {
    position: relative;
    display: flex;
    min-width: 0;
    min-width: fit-content;
    min-height: 38px;
    flex: 1 1 0;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 4px 5px;
    border: 1px solid transparent;
    border-radius: 5px;
    color: var(${tokens.muted});
    font-size: .875rem;
    font-weight: 500;
    cursor: pointer;
    text-align: center;
    overflow-wrap: normal;
  }
  .${p}-seg input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; pointer-events: none; }
  .${p}-seg label:has(input:checked) {
    background: var(${tokens.tint});
    border-color: var(${tokens.tintLine});
    color: var(${tokens.accent});
  }
  .${p}-seg label:has(input:focus-visible) {
    outline: 2px solid var(${tokens.accent});
    outline-offset: 1px;
  }
  .${p}-seg[aria-disabled="true"] { opacity: .5; }
  .${p}-seg .${p}-line { width: 25px; border-top: 2px solid currentColor; }
  .${p}-seg .${p}-line-dashed { border-top-style: dashed; }
  .${p}-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .${p}-tile {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 72px;
    padding: 10px 6px 9px;
    border: 1px solid var(${tokens.line});
    border-radius: 8px;
    background: var(${tokens.surface});
    color: var(${tokens.muted});
    cursor: pointer;
    text-align: center;
    user-select: none;
    --mdc-icon-size: 22px;
  }
  .${p}-tile input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
  .${p}-tile > span { font-size: .875rem; font-weight: 500; line-height: 1.25; }
  .${p}-tile:has(input:checked) { background: var(${tokens.tint}); border-color: var(${tokens.tintLine}); color: var(${tokens.accent}); }
  .${p}-tile:has(input:focus-visible) { outline: 2px solid var(${tokens.accent}); outline-offset: 2px; }
  .${p}-tile:has(input:disabled) { opacity: .45; cursor: default; }
  .${p}-tile:has(input:disabled) input { cursor: default; }
  .${p}-colortiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .${p}-colortile { display: grid; gap: 6px; min-width: 0; padding: 6px 6px 7px; border: 1px solid var(${tokens.line}); border-radius: 8px; background: var(${tokens.surface}); }
  .${p}-colortile > .${p}-colortile-swatch { position: relative; min-height: 48px; border: 1px solid var(${tokens.line}); border-radius: 6px; font-size: .875rem; font-weight: 500; line-height: 1.25; }
  .${p}-colortile > .${p}-colortile-swatch > span { position: absolute; z-index: 1; inset: 0; display: flex; align-items: center; padding: 5px 10px; min-width: 0; overflow-wrap: anywhere; pointer-events: none; }
  .${p}-colortile > .${p}-colortile-swatch > hp-color-opacity { position: absolute; inset: 0; }
  .${p}-colortile-meta { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
  .${p}-colortile-meta .${p}-hex { font-size: .8125rem; }
${colorFieldsCss(options)}  .${p}-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-start; gap: 8px; min-width: 0; }
  .${p}-actions .btn { box-sizing: border-box; min-height: 44px; max-width: 100%; white-space: normal; text-align: left; }
  .${p}-actions .backupupload { max-width: 100%; }
  .${p}-colorrow { display: grid; grid-template-columns: ${formKitValue(options, 'colorrow-columns', 'minmax(0, 1fr) auto')}; align-items: ${formKitValue(options, 'colorrow-align', 'center')}; gap: 8px 16px; min-height: ${formKitValue(options, 'colorrow-min-height', '56px')}; }
  .${p}-colorrow > .${p}-colorfield { justify-self: end; }
  .${p}-colorrow > .${p}-labelrow { min-height: 0; }
  .${p}-link:not(.btn) { padding: 5px 0; border: 0 none transparent; background: transparent; box-shadow:none; color: var(${tokens.accent}); font: inherit; font-size: .875rem; font-weight: 500; cursor: pointer; }
  ${settingsTextLinkCss(`:is(a[href]:not(.btn):not([role=button]),.${p}-link:not(.btn))`, `var(${tokens.accent})`, 'var(--primary-text-color)', !!options.parameterized)}
  .${p}-link:disabled { opacity: .5; cursor: default; }
  .${p}-inline { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  .${p}-inline > .${p}-labelrow { flex: 1 1 auto; }
  .${p}-inline > .${p}-select { width: auto; flex: 0 0 auto; min-width: 200px; }
  .${p}-inline.${p}-wrap { flex-wrap: wrap; row-gap: 6px; }
  .${p}-radios { display: flex; flex-wrap: wrap; gap: 4px 18px; margin-left: auto; }
  .${p}-radios label { display: inline-flex; align-items: center; gap: 7px; min-height: 28px; font-size: .875rem; cursor: pointer; white-space: nowrap; }
  .${p}-radios input { width: 16px; height: 16px; margin: 0; accent-color: var(${tokens.accent}); cursor: pointer; }
  .${p}-radios label:has(input:checked) { color: var(${tokens.accent}); }
${calloutSurfaceCss(options, `.${p}-callout`)}  .${p}-callout > ha-icon { ${options.parameterized ? `display:${formKitValue(options, 'callout-icon-display', `inline-flex`)};` : ''}flex: none; margin-top: 2px; --mdc-icon-size: 16px; color: var(${tokens.accent}); }
  .${p}-callout > p, .${p}-callout > span { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  .${p}-callout.${p}-warning { background: ${formKitValue(options, 'callout-background', `color-mix(in srgb, var(--warning-color, #ff9800) 14%, var(${tokens.surface}))`)}; }
  .${p}-callout.${p}-warning > ha-icon { color: var(--warning-color, #ff9800); }
  .${p}-callout .${p}-link { padding: 0; font-weight: 600; }
  .${p}-callout > .${p}-callout-body { min-width:0; flex:1; }
  .${p}-callout-body > p { margin:8px 0 0; }
  .${p}-callout.${p}-danger { background:${formKitValue(options, 'callout-background', `color-mix(in srgb,var(${tokens.danger}) 14%,var(${tokens.surface}))`)}; }
  .${p}-callout.${p}-danger > ha-icon { color:var(${tokens.danger}); }
${options.parameterized ? `  .${p}-callout.${p}-success { background:color-mix(in srgb,var(--success-color,#43a047) 14%,var(${tokens.surface})); }
  .${p}-callout.${p}-success > ha-icon { color:var(--success-color,#43a047); }
` : ''}  .${p}-range > .${p}-range-output { display:flex; align-items:center; justify-content:center; box-sizing:border-box; min-width:70px; min-height:44px; padding:8px 10px; border:1px solid var(${tokens.line}); border-radius:7px; color:var(--primary-text-color); font-size:14px; font-variant-numeric:tabular-nums; }
  .${p}-range { --hpf-range-value-width: 84px; display: grid; grid-template-columns: minmax(0, 1fr) var(--hpf-range-value-width); align-items: center; gap: 15px; }
  .${p}-range > input[type="range"], .${p}-range > ha-slider { box-sizing: border-box; width: 100%; min-width: 0; margin-inline: 0; accent-color: var(${tokens.accent}); }
  .${p}-range > .${p}-unit { box-sizing: border-box; width: var(--hpf-range-value-width); min-width: 0; }
  .${p}-range > .${p}-unit > input { width: 100%; min-width: 0; padding-right: 3px; }
  .${p}-range-ends { display: grid; grid-template-columns: minmax(0, 1fr) 84px; gap: 15px; margin-top: -4px; font-size: .875rem; line-height: 1.2; color: var(${tokens.muted}); }
  .${p}-range-ends-track { display: flex; grid-column: 1; align-items: center; justify-content: space-between; min-width: 0; }
  .${p}-compass { grid-area: 2 / 2; box-sizing: border-box; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; border: 1px solid var(${tokens.line}); border-radius: 50%; background: var(${tokens.canvas}); color: var(${tokens.accent}); }
  .${p}-compass svg { width: 24px; height: 24px; transform-origin: 50% 50%; transform-box: view-box; }
  .${p}-compass.${p}-unset { color: var(${tokens.muted}); }
  .${p}-tint { padding: 14px; border: 1px solid var(${tokens.tintLine}); border-radius: 9px; background: var(${tokens.tint}); }
  .${p}-tint-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
  .${p}-tint-head h4 { margin: 0; font-size: 1rem; font-weight: 600; }
  .${p}-tag { padding: 3px 10px; border-radius: 12px; background: color-mix(in srgb, var(${tokens.accent}) 18%, var(${tokens.surface})); color: var(${tokens.muted}); font-size: .8125rem; }
  .${p}-chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .${p}-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 4px 0 10px; border: 1px solid var(${tokens.tintLine}); border-radius: 18px; background: var(${tokens.tint}); color: var(${tokens.accent}); font-size: .875rem; font-weight: 500; }
  .${p}-chip > ha-icon { --mdc-icon-size: 16px; }
  .${p}-chip > button { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: ${options.parameterized ? '1px solid transparent; box-sizing:border-box' : '0'}; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; --mdc-icon-size: 14px; }
  .${p}-chip > button:hover { background: color-mix(in srgb, var(${tokens.accent}) 15%, transparent);${options.parameterized ? ` border-color:var(${tokens.accent});` : ''} }
  .${p}-choices { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .${p}-choice { position: relative; display: flex; flex-direction: column; justify-content: center; gap: 5px; min-width: 0; min-height: 80px; padding: 13px 35px 13px 12px; border: 1px solid var(${tokens.line}); border-radius: 8px; cursor: pointer; }
  .${p}-choice input { position: absolute; right: 12px; top: 16px; width: 16px; height: 16px; margin: 0; accent-color: var(${tokens.accent}); }
  .${p}-choice:has(input:checked) { background: var(${tokens.tint}); border-color: var(${tokens.tintLine}); }
  .${p}-choice strong { font-size: .875rem; font-weight: 600; }
  .${p}-choice small { font-size: .875rem; line-height: 1.5; color: var(${tokens.muted}); }
  .${p}-status { display: flex; align-items: center; gap: 6px; min-width: 0; margin-left: 8px; font-size: .875rem; color: var(${tokens.muted}); }
  .${p}-status > .${p}-link { color: var(--warning-color, #b87940); }
  .${p}-divider { border: 0; border-top: 1px solid var(${tokens.line}); margin: 4px 0; }
  .${p}-picker { display: grid; grid-template-columns: minmax(0, 1fr); width: 100%; min-width: 0; gap: 7px; }
  ${form} .${p}-pick { position: relative; box-sizing: border-box; display: flex; align-items: center; gap: 8px; text-align: start;
    width: 100%; min-width: 0; min-height: 44px; padding: 10px 46px 10px 14px;
    border: 1px solid var(${tokens.line}); border-radius: 8px; background: var(--hpf-control-surface, var(${tokens.surface})); background-image: none;
    color: var(--primary-text-color); font: inherit; line-height: 22px; cursor: pointer; transition: background var(--hpf-paint-duration,160ms) var(--hpf-paint-easing,ease), border-color var(--hpf-paint-duration,160ms) var(--hpf-paint-easing,ease); }
  ${form} .${p}-pick > b { font: inherit; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
${options.parameterized ? `  ${form} .${p}-pick.${p}-pick-detailed { display:grid; grid-template-columns:20px minmax(0,1fr); grid-template-rows:auto auto; column-gap:12px; row-gap:3px; min-height:62px; padding-right:32px; }
  .${p}-pick-detailed > :is(svg,ha-icon) { grid-column:1; grid-row:1 / 3; width:20px; height:20px; color:var(${tokens.accent}); }
  .${p}-pick-detailed > b { grid-column:2; grid-row:1; font-size:14px; line-height:1.4; }
  .${p}-pick-detailed > .${p}-pick-ref { grid-column:2; grid-row:2; font-size:12px; line-height:1.4; }
  .${p}-pick-detailed > .${p}-pick-ph { grid-column:2; grid-row:1 / 3; }
` : ''}  .${p}-pick::after { content: ''; position: absolute; right: 14px; top: calc(50% - 9px); width: 18px; height: 18px;
    background: currentColor; clip-path: polygon(29.1667% 41.6667%, 50% 62.5%, 70.8333% 41.6667%); transition: transform var(--hpf-paint-duration,160ms) var(--hpf-paint-easing,ease); pointer-events: none; }
  .${p}-pick[aria-expanded=true]::after { transform: rotate(180deg); }
  ${form} .${p}-pick:not(:disabled):hover { border-color: var(${tokens.accent}); background: var(${tokens.tint}); }
  .${p}-pick-ref { min-width: 0; font-size: .8125rem; color: var(${tokens.muted}); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .${p}-pick-ph { color: var(${tokens.muted}); }
${options.parameterized ? floatingSurfaceCss(`.${p}-panel`, '5px') + `  .${p}-panel { min-width:0; max-width:100%; }` : `  .${p}-panel { box-sizing: border-box; min-width: 0; max-width: 100%; padding: 5px; border: 1px solid var(${tokens.line}); border-radius: 10px; background: var(${tokens.surface}); box-shadow: 0 8px 28px #0003; }`}
  .${p}-panel .${p}-toolbar { min-width: 0; padding: 5px 5px 8px; }
  .${p}-panel .${p}-toolbar .${p}-input { width: 100%; min-width: 0; border-radius: 8px; }
  .${p}-list { display: flex; flex-direction: column; gap: 0; min-width: 0; max-height: 220px; margin-top: 0; overflow: auto; overflow-x: hidden; }
  .${p}-cand { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; min-height: 44px; padding: 8px 10px; border: 0; border-radius: 7px; background: none; color: var(--primary-text-color); font: inherit; font-size: .875rem; text-align: left; cursor: pointer; }
  .${p}-cand > small { font-size: .8125rem; color: var(${tokens.muted}); }
  .${p}-panel .${p}-cand { box-sizing: border-box; min-width: 0; max-width: 100%; padding: 10px 12px; border-radius: 6px; font: inherit; line-height: 20px; overflow-wrap: anywhere; white-space: normal; transition: background-color var(--hpf-paint-duration,160ms) var(--hpf-paint-easing,ease), color var(--hpf-paint-duration,160ms) var(--hpf-paint-easing,ease); }
  .${p}-panel .${p}-cand > :is(span, small) { min-width: 0; max-width: 100%; overflow-wrap: anywhere; white-space: normal; }
  ${selectionListCss(`.${p}-cand`, '.sel', undefined, { accent: `var(${tokens.accent})`, tint: `var(${tokens.tint})` })}
  .${p}-panel .${p}-cand { position:relative; padding-inline-end:36px; }
  .${p}-cand > .${p}-choice-check { position:absolute; inset-inline-end:12px; top:50%; translate:0 -50%; pointer-events:none; }
  .${p}-cand:is(button) { padding:7px 9px; }
  .${p}-panel .${p}-cand:is(button) { padding:9px 35px 9px 11px; }
  .${p}-panel .${p}-cand:is(button) > .${p}-choice-check { inset-inline-end:11px; }
  .${p}-block { display: grid; gap: 15px; }
  .${p}-block.${p}-disabled > :not(.${p}-sub):not(.${p}-callout) { opacity: .45; }
  .${p}-block.${p}-disabled .${p}-seg label, .${p}-block.${p}-disabled .${p}-colorfield, .${p}-block.${p}-disabled .${p}-range { pointer-events: none; }
  .${p}-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
  .${p}-toolbar > .${p}-input { flex: 1 1 200px; width: auto; }
${checkLabelsCss(options)}${options.parameterized ? checkLabelsCss(options, `.${p}-check.${p}-check-wrap`, 'wrap') : ''}  .${p}-iconfield { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .${p}-iconfield-control { box-sizing: border-box; display: flex; align-items: center; flex: 1 1 auto; min-width: 0; min-height: 44px; border: 1px solid var(${tokens.line}); border-radius: 7px; background: var(${tokens.canvas}); }
  .${p}-iconfield-control:has(> ha-icon-picker) { border: 0; background: transparent; }
  .${p}-iconfield-control:focus-within:not(:has(> ha-icon-picker)) { outline: 2px solid var(${tokens.accent}); outline-offset: 2px; }
  .${p}-iconfield-control > .${p}-input, .${p}-iconfield-control > ha-icon-picker { flex: 1 1 auto; min-width: 0; width: 100%; }
  ${form} .${p}-iconfield-control > .${p}-input { min-height: 42px; height: 42px; border: 0; background: transparent; }
  ${form} .${p}-iconfield-control > .${p}-input:focus { outline: 0; }
  .${p}-iconfield-control > ha-icon-picker { display: block; min-height: 42px; --mdc-text-field-fill-color: transparent; --mdc-text-field-idle-line-color: transparent; --mdc-text-field-hover-line-color: transparent; --mdc-text-field-height: 42px; --mdc-shape-small: 7px; --ha-color-form-background: var(${tokens.canvas}); --ha-color-border-neutral-loud: var(${tokens.line}); --md-list-item-one-line-container-height: 42px; --md-list-item-two-line-container-height: 42px; }
  .${p}-iconpreview { display: inline-flex; align-items: center; justify-content: center; flex: 0 0 42px; width: 42px; height: 42px; color: var(${tokens.muted}); }
  .${p}-mono { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: .8125rem; }
  .${p}-hint > .${p}-link { padding: 0; }
  .${p}-hint ha-icon { --mdc-icon-size: 16px; display: inline-flex; vertical-align: -3px; }
  .${p}-note { display: flex; align-items: flex-start; gap: 6px; }
  .${p}-note > ha-icon { --mdc-icon-size: 16px; flex: 0 0 auto; margin-top: 2px; }
  .${p}-note-warning { color: var(--warning-color, #b87940); }
  .${p}-hint-line { display: block; }
  .${p}-chip-warning { border-color: var(--warning-color, #b87940); color: var(--warning-color, #b87940); }
${formKitTextareaCss(`${form} textarea.${p}-input` + (options.parameterized ? ', hp-dialog.ui-dialog textarea.namein' : ''))}
  .${p}-preview { display: flex; justify-content: center; }
  @media (max-width: 480px) {
    .${p}-body { padding: 0 14px 14px; }
    .${p}-head { padding: 14px 14px 12px; }
    .${p}-grid, .${p}-grid.${p}-grid-narrow, .${p}-choices { grid-template-columns: minmax(0, 1fr); }
    .${p}-tiles, .${p}-colortiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .${p}-colorrow { grid-template-columns: minmax(0, 1fr); }
    .${p}-colorrow > .${p}-colorfield { justify-self: start; }
    .${p}-inline { flex-direction: column; align-items: stretch; gap: 7px; }
    .${p}-inline > .${p}-select { width: 100%; }
    .${p}-radios { margin-left: 0; }
    .${p}-seg { flex-wrap: wrap; }
    .${p}-seg label { flex-basis: 42%; }
  }
  ${controlReducedMotionCss(`.${p}-toggle > input::after, .${p}-pick, .${p}-pick::after, .${p}-panel .${p}-cand`)}
  @media (max-width: 550px) {
    ${form} .${p}-pick { font-size: 16px; }${options.parameterized ? `
    .${p}-settings-form :is(input,select,textarea) { font-size:var(--hpf-kit-mobile-field-font-size,16px)!important; }
` : ''}
  }
${options.parameterized ? `  ${form} input[type=range]:not(:disabled) { cursor:pointer; }\n` : ''}  @media (forced-colors: active) {
    ${form} .${p}-select { appearance: auto; background-image: none; padding-right: 10px; }
  }`;
}

/**
 * Лист набора для заданных имён.
 *
 * `withSwitch` выключается там, где рядов-переключателей ещё нет: диалог комнаты
 * их не содержит, а мёртвые правила в синхронном графе стоят байтов. Панель
 * получает их всегда — её ряд и есть образец, с которым сверяется фикстура.
 */
export function formKitCss(
  options: FormKitCssOptions, { withSwitch = true, recipes }: { withSwitch?: boolean; recipes?: readonly FormKitRecipe[] } = {},
): string {
  if (recipes) return recipes.map(recipe => formKitRecipeCss(recipe)).join('\n');
  return `${sharedCss(options, withSwitch)}\n${extrasCss(options)}\n`;
}

export { cardDialogFormKitTokens } from './form-kit-tokens';
