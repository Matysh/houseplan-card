import { css, unsafeCSS } from 'lit';
import { editorZoomStyles } from '../../editor-zoom.styles';
import { floatingSurfaceCss } from '../../styles/floating-surface.styles';
import { settingsActionsCss } from '../../styles/settings-action.styles';
import { CARD_DIALOG_FORM_KIT, textFieldsCss, unitFieldsCss, colorFieldsCss } from '../../styles/form-kit.styles';
import { formKitTextareaCss } from '../../styles/form-input.styles';
import { readingTextCss, readingSidePanelCss, readingSeparatorCss, readingGlyphCss } from '../../styles/reading-kit.styles';

/** Local placement from #931/#963; fields, actions and reading paint belong to UI Kit. */
export const propertiesStyles = unsafeCSS(css`
  ha-card[data-hp-properties-wide], ha-card:has(> .hp-properties[data-compact]) { position: relative; }
  ha-card[data-hp-properties-wide] > .stage,
  ha-card[data-hp-properties-wide] .editorchrome { width: calc(100% - 360px); }
  .hdr > .head[data-hp-properties-wide] { width: calc(100% - 360px); box-sizing: border-box; }
  /* The canvas toolbar floats over the same corner as the inspector palette. */
  ha-card:has(.hp-properties [data-palette-open]) .editor-secondary-host.kind-selection {
    display: none;
  }
  .hp-properties {
    color-scheme: light dark;
    position: absolute; right: 0; top: 0; bottom: 0;
    width: min(360px,100%); min-height: 0; display: flex; flex-direction: column;
    z-index: 21;
    opacity: 1;
    transform: none;
  }
  /* View unmounts the idle surface; ModePresentation owns the outgoing fade. */
  .hp-properties[data-theme='light'] { color-scheme: light; }
  .hp-properties[data-theme='dark'] { color-scheme: dark; }
  .hp-properties[data-compact] {
    z-index:75; inset:auto var(--hp-editor-tray-inline) var(--hp-editor-tray-bottom);
    margin-inline:auto; width:min(440px,calc(100% - 2 * var(--hp-editor-tray-inline)));
    height:clamp(244px,48%,460px);
    max-height:calc(var(--hp-editor-stage-height,100%) - var(--hp-editor-tray-bottom) - 6px);
    container:hp-compact-properties / size;
    overflow:hidden auto;
    overscroll-behavior:contain;
    scrollbar-width:thin;
  }
  /* In a short landscape viewport the fixed header and footer can leave
     less than a field of scrollable space. Scroll the whole sheet together. */
  @container hp-compact-properties (max-height: 220px) {
    .hp-properties[data-compact] .hp-prop-scroll { flex:none; overflow:visible; }
  }
  /* Panel of any editor opened over View (EditorSession.panel). */
  ha-card[data-hp-session-compact] { --hp-session-tray-height: clamp(180px, 42dvh, 360px); }
  ha-card[data-hp-session-compact] > .hp-properties[data-compact] {
    position: relative; inset: auto; margin: 0; width: 100%; height: var(--hp-session-tray-height); max-height: none;
  }
  .hp-paint-caption { color:var(--secondary-text-color); font-size:12px; margin-top:10px; }
  .hp-paint-colors { display:flex; flex-wrap:wrap; align-items:center; gap:7px; margin:7px 0 12px; color:var(--secondary-text-color); }
  .hp-properties .hp-paint-colors > .hp-paint-color { width:28px; height:28px; min-width:0; min-height:0;
    padding:0; border-radius:6px; border:1px solid var(--divider-color); background-size:cover; }
  .hp-properties .hp-paint-colors > .hp-paint-sample { width:38px; }
  .hp-properties .hp-paint-colors > .hp-paint-color:is(:hover,[aria-pressed=true]) { outline:2px solid var(--primary-color); outline-offset:1px; }
  [data-hp='paint-panel'] .hp-prop-foot > label { display:flex; gap:8px; align-items:center; cursor:pointer; font-size:13px; line-height:1.35; }
  [data-hp='paint-panel'] .hp-prop-foot > label input { flex:none; margin:0; }
  .hp-paint-materials { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-bottom:12px; }
  .hp-properties .hp-paint-materials > .hp-paint-material { display:grid; grid-template-columns:minmax(0,1fr);
    grid-template-rows:34px minmax(22px,auto); min-width:0; min-height:64px; height:auto; gap:4px;
    align-content:start; text-align:center; white-space:normal; overflow-wrap:anywhere; padding:4px; }
  .hp-paint-swatch { display:grid; place-items:center; width:100%; min-width:0; border-radius:4px;
    background-size:cover; background-position:center; background-color:var(--secondary-background-color); }
  canvas.hp-paint-swatch { display:block; height:34px; object-fit:cover; }
  .hp-paint-section-title { width:100%; justify-content:space-between; gap:12px; padding-block:6px; }
  .hp-paint-section-title > :first-child { min-width:0; overflow-wrap:anywhere; }
  .hp-paint-section-value { display:inline-flex; align-items:center; gap:5px; flex:0 0 auto; max-width:46%; overflow-wrap:normal; font-size:12px; text-align:end; }
  .hp-paint-section-chip { inline-size:14px; block-size:14px; flex:none; border-radius:3px; border:1px solid var(--divider-color); }
  [data-hp='paint-panel'] hp-settings-select { display:block; min-width:0; }
  /* A tool group temporarily takes the same slot. Preserve the mounted draft. */
  ha-card:has(.editor-secondary-host.open) > .hp-properties[data-compact] { display:none; }
  .hp-properties[data-compact] .hp-prop-head { padding: 8px 12px; }
  .hp-properties[data-compact] .hp-prop-group, .hp-properties[data-compact] .hp-prop-foot { padding-inline: 12px; }
  .hp-properties[data-compact] .hp-prop-tools .hp-prop-action { width: 36px; min-height: 36px; }
  .hp-properties[data-compact] .hp-prop-tools [data-action="properties-close"] { margin-left: 4px; border-color: transparent; }
  .hp-properties[data-compact] .hp-prop-foot { padding-block: 8px; }
  .hp-properties[data-compact] .hp-prop-group.position .hp-prop-action { min-height: 38px; }
  .hp-properties[data-compact] .hp-prop-title { font-size: 15px; }
  @container hp-compact-properties (max-width: 325px) {
    .hp-properties[data-compact] .hp-prop-group.position .hp-prop-action { font-size: 12px; }
    .hp-properties .hp-prop-group.position .hp-prop-action .hp-prop-icon { display: none; }
    .hp-properties[data-compact] .hp-prop-head { gap: 5px; }
    .hp-properties[data-compact] .hp-prop-tools { gap: 4px; }
    .hp-properties[data-compact] .hp-prop-tools [data-action="properties-close"] { margin-left: 0; }
  }
  .hp-properties *, .hp-properties *::before, .hp-properties *::after { box-sizing: border-box; }
  .hp-prop-icon { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .hp-prop-head { flex: 0 0 auto; padding: 12px 16px; display:flex; align-items:center; gap:10px; }
  .hp-prop-name { flex:1; min-width:0; }
  .hp-prop-tools { display:flex; flex:none; gap:6px; align-items:center; }
  .hp-prop-tools ha-icon { --mdc-icon-size:16px; }
  /* Keep the same title baseline when actions occupy the header padding. */
  .hp-properties:not([data-compact]) .hp-prop-head:has(+ .hp-prop-scroll[data-empty]) .hp-prop-tools { margin-block:-5px; }
  .hp-properties .hp-prop-tools .hp-prop-action { width:32px; min-height:32px; padding:0; }
  .hp-prop-tools .hp-prop-action .hp-prop-icon { width:16px; height:16px; }
  .hp-prop-title { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hp-prop-meta { margin-top:2px; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
  .hp-prop-scroll { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  /* The empty panel gives its decorative sketch only the room left below the hint. */
  .hp-prop-scroll[data-empty] { display: flex; flex-direction: column; }
  .hp-prop-scroll[data-empty] > .hp-prop-group { flex: none; }
  .hp-prop-sketch {
    flex: 1 1 0; min-height: 0; display: grid; place-items: center; padding-inline: 16px;
    pointer-events: none; user-select: none; color: var(--primary-text-color); opacity: .24;
    --hp-sketch-paper: var(--card-background-color,var(--primary-background-color));
  }
  .hp-properties[data-theme='dark'] .hp-prop-sketch { opacity: .21; }
  .hp-prop-sketch svg { width: 100%; height: 100%; min-height: 0; max-height: 285px; }
  .hp-prop-group { position: relative; padding: 0 16px 12px; }
  [data-hp='paint-panel'] .hp-prop-scroll:not([data-empty]) > .hp-prop-group:first-child,
  [data-hp='paint-panel'] .hp-prop-scroll > [data-hp='paint-common'] ~ .hp-prop-group {
    padding-block-start: var(--hp-prop-leading-space, 8px);
  }
  .hp-prop-group { min-height: 0; height: auto; }
  details.hp-prop-group:not([open]) { padding-bottom: 0; }
  .hp-prop-group-title::-webkit-details-marker { display:none; }
  .hp-prop-group-title .hp-prop-icon:last-child { margin-left:auto; transition:transform .16s ease; }
  .hp-prop-group:not([open]) .hp-prop-group-title .hp-prop-icon:last-child { transform:rotate(-90deg); }
  .hp-prop-group summary:focus-visible { outline:2px solid var(--primary-color); outline-offset:-2px; }
  .hp-prop-group summary:hover .hp-prop-icon { color:var(--primary-color); }
  .hp-prop-group-title { display: flex; align-items: center; gap: 7px; margin:0; padding:0; min-height:39px; list-style:none; user-select:none; cursor:pointer; border: 0; background: none; text-align: left; }
  .hp-prop-fields { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); column-gap: 10px; row-gap: 8px; }
  .hp-prop-field { min-width: 0; }
  .hp-properties .hp-prop-group:has(> .hp-prop-object-id) { border-block-start:0; }
  .hp-prop-object-id { display:grid; grid-template-columns:max-content minmax(0,1fr) auto; gap:8px; align-items:center; }
  .hp-properties .hp-prop-object-id > label { margin:0; white-space:nowrap; }
  .hp-properties .hp-prop-object-id .hp-prop-control { min-width:0; width:100%; text-overflow:ellipsis; }
  .hp-properties .hp-prop-object-id .hp-prop-action { align-self:stretch; aspect-ratio:1; padding:0; min-width:0; }
  .hp-properties .hp-prop-field > label.hp-wall-scope { min-height:36px; gap:8px; font-size:13px; cursor:pointer; }
  .hp-properties [data-property=wall_scope] hp-settings-select { display:block; width:100%; }
  .hp-prop-field.wide { grid-column: 1 / -1; }
  .hp-properties .hp-prop-group.position .hp-prop-action { font-size: 13px; gap: 5px; padding-inline: 4px; }
  .hp-prop-field > label { display: flex; align-items: center; gap: 5px; margin-bottom: 3px; min-height: 16px; overflow-wrap:anywhere; }
  .hp-prop-field[data-edited] > label::after { content:''; width:5px; height:5px; border-radius:50%; background:var(--primary-color); }
  .hp-properties .hp-prop-field .hpf-unit > input::placeholder { color:var(--secondary-text-color); opacity:1; }
  .hp-prop-field > label .hp-prop-icon { margin-left:auto; }
  .hp-prop-group > .hp-prop-hint { position: static; margin: 6px 0 0; padding: 0; overflow-wrap: anywhere; }
  .hp-properties .hp-prop-group-color .hpf-colorfield { display:grid; grid-template-columns:24px minmax(100px,1fr) minmax(100px,1fr) 8px; }
  .hp-properties .hp-prop-group-color .hpf-colorfield:not(:has(.hpf-inline-hex)) { grid-template-columns:24px minmax(100px,1fr) 8px; }

.hp-prop-feature-label { grid-column: 1 / -1; margin-bottom: -4px; }
  .hp-prop-group.features .hp-prop-fields { row-gap: 8px; column-gap:8px; }
  .hp-prop-group.materials .hp-prop-fields { row-gap:5px; }
  .hp-prop-field.hp-prop-reflection .hp-prop-choices { gap:6px; }
  .hp-prop-reflection .hp-prop-field { flex:1; }
  .hp-prop-reflection button span { display:none; }
  .hp-properties .hp-prop-reflection .hp-prop-choice { width:100%; min-height:36px; }
  .hp-prop-reflection .hp-prop-choice .hp-prop-icon { width:17px; height:17px; }
  .hp-prop-choices { display: flex; gap: 8px; }
  .hp-prop-choices > button { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .hp-prop-group.features .hp-prop-hint { text-align: left; }
  .hp-prop-variable { margin-top:9px; }
  .hp-prop-foot { flex: 0 0 auto; padding: 12px 16px; display:grid; gap:8px; }
  .hp-prop-save-row { display:grid; grid-template-columns: minmax(0,2fr) minmax(0,3fr); gap:8px; }
  .hp-properties .hp-prop-save-row .hp-prop-action { font-size:14px; min-height:38px; }
  .hp-properties .hp-prop-save-row .hp-prop-action.on { font-weight:600; }
  .hp-prop-pending { text-align:center;  }
  .hp-prop-actions { display: grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap: 8px; }
  .hp-prop-actions.solo { grid-template-columns: 1fr; }
  .hp-prop-action-wrap.wide { grid-column: 1 / -1; }
  .hp-prop-action-wrap { position: relative; min-width: 0; }
  .hp-prop-action.display_device span { white-space:pre-line; }
  .hp-prop-error { padding-top:5px; }
  .hp-prop-selection { stroke: #078a9e; fill: none; pointer-events: none; vector-effect: non-scaling-stroke; stroke-width: 1.7px; }
  .hp-prop-selection * { pointer-events: none; vector-effect: non-scaling-stroke; }
  .hp-prop-selection .hp-prop-wall-band { vector-effect: none; }
  /* A touch near the centre of a small object can be retargeted to a nearby
     resize handle. These handles cannot commit during a form draft. */
  ha-card:has(> .hp-properties[data-draft]) .stage.mode-decor.dtool-select .dtframe .dthandle { pointer-events: none; }
  @media(max-height:835px) {
    .hp-prop-head { padding-block:7px; }
    .hp-prop-foot { padding-block:8px; }
    .hp-prop-group { padding-bottom:8px; }
    .hp-prop-group-title { min-height:32px; }
    .hp-prop-field > label { margin-bottom:2px; }
    .hp-prop-fields { row-gap:5px; }
    .hp-prop-group.materials .hp-prop-fields { row-gap:3px; }
    .hp-properties .hp-prop-field :is(.hp-prop-control,.hpf-unit,.hpf-colorfield,.hp-prop-choice) { height:auto; min-height:32px; }
    .hp-properties .hp-prop-field .hpf-unit { height:32px; }
    .hp-properties .hp-prop-field .hpf-unit > input { height:30px; }
    .hp-properties .hp-prop-field .hpf-colorfield { height:32px; }
    .hp-properties .hp-prop-reflection .hp-prop-choice { min-height:32px; }
    .hp-properties .hp-prop-group.position .hp-prop-action { min-height:32px; }
  }
  @media(max-height:754px) {
    .hp-properties:not([data-compact]) .hp-prop-head { padding-block: 5px; }
    .hp-properties:not([data-compact]) .hp-prop-foot { padding-block: 6px; }
    .hp-properties:not([data-compact]) .hp-prop-group { padding-bottom: 4px; }
    .hp-properties:not([data-compact]) .hp-prop-group-title { min-height: 29px; }
    .hp-properties:not([data-compact]) .hp-prop-group > .hp-prop-hint { margin-top: 3px; }
    .hp-properties:not([data-compact]) .hp-prop-group.materials { --hp-material-row-height: 30px; }
  }
  @media(prefers-reduced-motion:reduce) { .hp-properties button,.hp-properties .hp-prop-group-title .hp-prop-icon { transition:none; } }
  ha-card[data-hp-properties-wide] .dtframe:not(.hp-stair-frame):not(.hp-column-frame) .dtbox,
  ha-card[data-hp-properties-wide] .dtframe:not(.hp-stair-frame):not(.hp-column-frame) .dtstem,
  ha-card[data-hp-properties-wide] .dtframe:not(.hp-stair-frame):not(.hp-column-frame) .dtknob,
  ha-card[data-hp-properties-wide] .bdframe .bdbox,
  ha-card[data-hp-properties-wide] .bdframe .dtstem,
  ha-card[data-hp-properties-wide] .bdframe .bdknob { opacity: 0; }
  ha-card[data-hp-properties-wide] .physical-hit.selected,
  ha-card .physical-hit.selected[data-hp="partition"] { fill:rgb(7 138 158 / .16); }
  ha-card[data-hp-properties-wide] .hp-stair.selected .hp-stair-outline { stroke:#078a9e; }
  ha-card[data-hp-properties-wide] .hp-stair-frame { --hp-accent:#078a9e; }
  .hp-properties-variable { --hp-dialog-wide-width:560px; }
  hp-dialog.hp-properties-variable .hp-prop-variable-body { display: block; padding: 22px 24px; margin: 0; }
  hp-dialog.hp-properties-variable .hp-prop-variable-label { display: block; margin: 0 0 6px; }
  .hp-prop-variable-body .hpf-picker { margin-bottom: 18px; }
  .hp-prop-variable-body select { width: 100%; font: inherit; }
  .hp-prop-preview { margin-top:20px; }
  .hp-prop-preview > div { margin-bottom:6px; }

`.cssText + editorZoomStyles.cssText
  + readingGlyphCss('.hp-prop-icon')
  + readingGlyphCss('.hp-prop-group-title .hp-prop-icon', 'section')
  + readingGlyphCss('.hp-prop-field > label .hp-prop-icon', 'lock')
  + readingSidePanelCss('.hp-properties')
  + floatingSurfaceCss('.hp-properties[data-compact]', '0')
  + readingSeparatorCss('.hp-prop-group,.hp-prop-foot')
  + readingTextCss('.hp-prop-title', 'title', 'primary')
  + readingTextCss('.hp-prop-meta,.hp-prop-variable-label,.hp-prop-preview > div')
  + readingTextCss('.hp-prop-group-title', 'heading', 'primary')
  + readingTextCss('.hp-prop-field > label', 'label')
  + readingTextCss('.hp-prop-feature-label', 'feature')
  + readingTextCss('.hp-prop-hint,.hp-prop-pending', 'note')
  + readingTextCss('.hp-prop-error', 'note', 'error')
  + textFieldsCss({ ...CARD_DIALOG_FORM_KIT, parameterized:true }, '.hp-properties .hp-prop-control,.hp-properties .hp-prop-text', 'property')
  + formKitTextareaCss('.hp-properties .hp-prop-text', 'property')
  + unitFieldsCss(CARD_DIALOG_FORM_KIT, '.hp-properties .hpf-unit', 'property')
  + colorFieldsCss(CARD_DIALOG_FORM_KIT, '.hp-properties .hpf-colorfield', 'property')
  + settingsActionsCss('.hp-properties .hp-prop-action', '.on', { density:'property' })
  + settingsActionsCss('.hp-properties .hp-prop-choice', '.active', { density:'property-choice', variant:'choice' })
  + settingsActionsCss('.hp-properties .hp-prop-settings', '', { density:'property-settings', variant:'choice' })
  + settingsActionsCss('.hp-properties .hp-prop-variable', '.on', { density:'property-variable' }));
