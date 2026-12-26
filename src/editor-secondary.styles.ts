import { css, unsafeCSS } from 'lit';
import { settingsActionsCss } from './styles/settings-action.styles';
import { floatingSurfaceCss } from './styles/floating-surface.styles';
import { editorFormKitCss, editorTilesCss } from './styles/form-kit-editor.styles';

/** Styles owned by the contextual editor surface.
 *
 * Kept separate from the card chrome so future submenu work does not grow the
 * global stylesheet again. Selectors intentionally target the existing light
 * DOM: extracting the styles must not alter layout or smoke-test hooks.
 */
const editorSecondaryBase = css`
  /* Contextual editor controls float over the stage. Their appearance must
     never alter stage height, viewport fitting or the pinned close action. */
  .editor-secondary-host {
    position: absolute;
    inset: var(--sp-2) var(--sp-4) auto;
    z-index: 70;
    display: flex;
    justify-content: flex-end;
    pointer-events: none;
  }
  .editor-secondary-host.kind-palette,
  .editor-secondary-host.kind-group {
    justify-content: flex-start;
  }
  .editor-secondary {
    pointer-events: none;
    max-width: 100%;
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    opacity: 0;
    visibility: hidden;
    transition:
      opacity var(--hpf-leave-duration,140ms) var(--hpf-leave-easing,ease),
      visibility 0s linear var(--hpf-leave-duration,140ms);
    touch-action: auto;
  }
  .editor-secondary-host.open .editor-secondary {
    pointer-events: auto;
    opacity: 1;
    visibility: visible;
    transition-duration: var(--hpf-appear-duration,180ms), 0s;
    transition-delay: 0s;
  }
  .editor-secondary-host.blocked .editor-secondary { pointer-events: none; }
  .editor-secondary-content,
  .editor-group-items {
    display: flex;
    align-items: center;
    gap: var(--sp-3);
    min-width: 0;
  }
  .editor-context-label {
    max-width: 14rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding-inline-end: var(--sp-4);
  }
  .editor-secondary[data-layout=actions] {
    display:grid; align-items:stretch; gap:12px; width:352px; max-width:100%;
    box-sizing:border-box;
  }
  .editor-secondary[data-layout=actions] .editor-context-label {
    display:block; max-width:none; padding:0; border:0;
  }
  .editor-secondary[data-layout=actions] .editor-secondary-content { display:block; overflow:visible; width:100%; }
  .editor-secondary-content > .decor-selection-actions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; width:100%; min-width:0; }
  :where(.editor-secondary) .decor-selection-actions > * { grid-column:1 / -1; }
  /* The selection bar floats inside the stage, keeping the camera and tools stationary. */
  .editor-secondary-host:has(.decor-quick,.editor-quick) {
    --quick-action-inset: max(10px,env(safe-area-inset-top),env(safe-area-inset-bottom));
    inset: auto max(8px,env(safe-area-inset-right)) var(--quick-action-inset) max(8px,env(safe-area-inset-left));
    justify-content: center;
  }
  .editor-secondary-host[data-selection-above]:has(.decor-quick,.editor-quick) {
    top: var(--quick-action-inset);
    bottom: auto;
  }
  .editor-secondary[data-layout=actions]:has(.decor-quick) {
    width: min(100%, 642px);
    padding: 7px;
    --hpf-kit-action-padding-inline: 5px;
  }
  :where(.editor-secondary) .decor-quick, :where(.editor-secondary) .decor-order { display: grid; gap: 6px; min-width: 0; }
  :where(.editor-secondary) .decor-quick { grid-template-columns: minmax(0,1fr) minmax(0,1.15fr) minmax(0,2.65fr) 44px; }
  :where(.editor-secondary) .decor-order { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .editor-secondary .decor-quick .btn[data-action] { min-width: 0; gap: 5px; padding-block: 4px; font-size: 13px; }
  .editor-secondary .decor-quick .btn .hp-prop-icon { width: 17px; height: 17px; }
  @container (min-width: 600px) and (max-width: 673px) {
    .editor-secondary .decor-quick .btn[data-action] { font-size: 12px; gap: 3px; }
    .editor-secondary .decor-order .btn .hp-prop-icon { display: none; }
  }
  @container (max-width: 599px) {
    .editor-secondary[data-layout=actions]:has(.decor-quick) { width: min(100%,390px); }
    :where(.editor-secondary) .decor-quick { grid-template-columns: minmax(0,1fr) minmax(0,1.2fr) 44px; }
    :where(.editor-secondary) .decor-order { grid-column: 1 / -1; grid-row: 2; }
  }
  @container (max-width: 355px) {
    .editor-secondary .decor-quick .btn[data-action] { gap: 3px; font-size: 12px; }
    .editor-secondary .decor-order .btn .hp-prop-icon { display: none; }
  }
  .editor-secondary[data-layout=actions]:has(.editor-quick) {
    width: fit-content;
    padding: 7px;
    --hpf-kit-action-padding-inline: 12px;
  }
  :where(.editor-secondary) .editor-quick { display:flex; gap:6px; min-width:0; }
  .editor-secondary .editor-quick .btn[data-action] {
    min-width:44px; min-height:44px; max-width:100%; gap:6px; font-size:13px;
  }
  .editor-secondary .editor-quick .btn[data-action] span {
    min-width:0; white-space: normal; text-align:center; line-height:1.18; overflow-wrap:break-word;
  }
  .editor-secondary .editor-quick .btn.danger[data-action] { width:44px; padding:0; flex:none; }
  :where(.editor-secondary) .editor-quick .danger span { display:none; }
  :where(.editor-secondary) .editor-quick .btn ha-icon { flex:none; --mdc-icon-size:18px; }

  @container (max-width: 700px) {
    .editor-secondary[data-layout=actions]:has(.editor-quick) { --hpf-kit-action-padding-inline: 7px; }
  }
  @container (max-width: 599px) {
    .editor-secondary[data-layout=actions]:has(.editor-quick:is(.count-4,.count-5)) { width:min(100%,390px); }
    :where(.editor-secondary) .editor-quick:is(.count-4,.count-5) { display:grid; grid-template-columns: repeat(2,minmax(0,1fr)); }
    :where(.editor-secondary) .editor-quick.count-5 { grid-template-columns: repeat(2,minmax(0,1fr)) 44px; }
    :where(.editor-secondary) .editor-quick.count-5 .danger { grid-column:3; grid-row:1 / 3; align-self:center; }
    .editor-secondary .editor-quick.count-4 .btn.danger[data-action] { width:100%; }
    :where(.editor-secondary) .editor-quick.count-4 .danger span { display:inline; }
    .editor-secondary .editor-quick .btn[data-action] { gap:4px; padding:4px 5px; }
  }
  @container (max-width: 379px) {
    .editor-secondary .editor-quick .btn[data-action] { font-size:12px; }
    :where(.editor-secondary) .editor-quick.count-3 .btn:last-child:not(.danger) span { display:none; }
  }
  @media (max-height: 500px) {
    .editor-secondary[data-layout=actions]:has(.decor-quick,.editor-quick) { width:fit-content; }
    .editor-secondary[data-layout=actions] :is(.decor-quick,.editor-quick) { display:flex; }
    .editor-secondary :is(.decor-quick,.editor-quick) .btn[data-action] {
      flex:none; width:44px; min-height:44px; gap:0; font-size:0; padding:0;
    }
    .editor-secondary .editor-quick.count-4 .btn.danger[data-action] { width:44px; }
    .editor-secondary .editor-quick .btn span { display:none; }
    .editor-secondary .decor-quick .decor-order .btn .hp-prop-icon { display:block; }
  }
  /* The active node and the actions share one floating tray. Keep the buttons together. */
  .editor-secondary[data-layout=actions]:has(.editor-quick[data-selection=led]) { width:fit-content; }
  :where(.editor-secondary) .decor-selection-actions:has(> .led-node-height) {
    display:flex; flex-wrap:wrap; align-items:center; justify-content:center; gap:6px 12px;
  }
  :where(.editor-secondary) .led-node-height {
    display:flex; flex-wrap:wrap; justify-content:center; align-items:center; gap:4px 8px;
    min-width:0; max-width:100%;
  }
  .editor-secondary .led-node-height label { font-size:13px; white-space:nowrap; cursor:text; }
  :where(.editor-secondary) .led-node-height .hpf-label-tail hp-help { vertical-align:middle; --hp-settings-help-size:24px; }
  :where(.editor-secondary) .led-node-height-input { width:108px; }
  .editor-secondary .led-node-height-input .hpf-unit { width:100%; height:44px; }
  :where(.editor-secondary) .led-node-height .hpf-error { flex-basis:100%; margin:0; font-size:12px; text-align:center; }
  .editor-secondary .editor-quick[data-selection=led] { display:flex; justify-content:center; }
  @container (max-width: 835px) {
    .editor-secondary .editor-quick[data-selection=led] .btn[data-action] {
      flex:none; width:44px; padding:0; gap:0;
    }
    .editor-secondary .editor-quick[data-selection=led] .btn span { display:none; }
  }

  /* Keep the field and the confirmation on one line even with a phone keyboard open. */
  .editor-secondary .editor-quick:has(.wall-inline) {
    display:grid; grid-auto-flow:column; grid-auto-columns:max-content;
    align-items:center; justify-content:center; gap:4px 10px;
  }
  :where(.editor-secondary) .wall-inline { display:contents; }
  .editor-secondary .editor-quick .wall-inline .btn[data-action] { width:44px; padding:0; }
  .editor-secondary .wall-value, .editor-secondary .wall-scope label {
    display:flex; align-items:center; gap:8px; cursor:pointer; font-size:13px;
  }
  .editor-secondary .wall-value { cursor:text; }
  .editor-secondary .wall-value .hpf-unit { width:92px; height:44px; box-sizing:border-box; }
  :where(.editor-secondary) .wall-scope { display:flex; align-items:center; justify-content:center; gap:8px; }
  :where(.editor-secondary) .wall-scope label { min-height:40px; }
  :where(.editor-secondary) .wall-scope hp-settings-select { width:155px; font-size:13px; }
  :where(.editor-secondary) .wall-scope:not(:has(input:checked)) hp-settings-select { display:none; }
  :where(.editor-secondary) .wall-scope select { max-width:100%; }
  :where(.editor-secondary) .wall-scope hp-settings-select::part(control) { padding-inline:9px; gap:5px; font-size:13px; }
  :where(.editor-secondary) .wall-scope hp-settings-select::part(label) { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  @container (max-width: 800px) {
    .editor-secondary .editor-quick:has(.wall-scope input:checked):has(hp-settings-select) { grid-template-columns:repeat(3,max-content); }
    :where(.editor-secondary) .wall-scope:has(input:checked):has(hp-settings-select) {
      grid-row:2; grid-column:1 / -1; contain:inline-size;
      display:grid; grid-template-columns:minmax(0,1fr) 49%; gap:8px;
    }
    .editor-secondary .wall-scope hp-settings-select { width:100%; }
    :where(.editor-secondary) .wall-scope label { line-height:1.28; }
    :where(.editor-secondary) .wall-scope input { flex:none; }
  }
  @container (max-width: 619px) {
    .editor-secondary .editor-quick:has(.wall-scope) { grid-template-columns:repeat(3,max-content); }
    :where(.editor-secondary) .wall-scope { grid-row:2; grid-column:1 / -1; }
  }
  @container (max-width: 469px) {
    .editor-secondary .editor-quick:has(.wall-inline) { column-gap:6px; }
    .editor-secondary .editor-quick[data-selection=partition] .btn.ghost { width:44px; padding:0; }
    :where(.editor-secondary) .editor-quick[data-selection=partition] .btn.ghost span { display:none; }
  }
  @container (max-width: 379px) {
    .editor-secondary .editor-quick[data-selection=contour] .btn.ghost { width:44px; padding:0; }
    :where(.editor-secondary) .editor-quick[data-selection=contour] .btn.ghost span { display:none; }
  }
  @container (max-width: 349px) {
    .editor-secondary .editor-quick[data-selection=partition] { column-gap:4px; }
    .editor-secondary .editor-quick[data-selection=partition] .wall-value { gap:5px; }
    .editor-secondary .editor-quick[data-selection=partition] .hpf-unit { width:80px; }
  }
  @container (max-width: 315px) {
    :where(.editor-secondary) .editor-quick[data-selection=partition] .wall-value > span:first-child { display:none; }
  }
  @container (max-width:700px) {
    .editor-secondary-host:has(.wall-inline) ~ .zoombadge { bottom:calc(78px + env(safe-area-inset-bottom)); }
  }
  @container (max-width:619px) {
    .editor-secondary-host:has(.wall-scope) ~ .zoombadge { bottom:calc(126px + env(safe-area-inset-bottom)); }
  }
  .editor-secondary.kind-palette {
    width: min(760px, 100%);
    align-items: stretch;
    overflow: hidden;
  }
  .editor-secondary.kind-palette .editor-secondary-content,
  .editor-secondary.kind-palette .furnpalette {
    width: 100%;
  }
  .editor-secondary.kind-palette .furnpalette {
    max-height: 38vh;
    border: 0;
    background: transparent;
  }

  .editor-secondary .bdhint { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .editor-secondary .dfill { display:inline-flex; align-items:center; gap:var(--sp-2); }
  .editor-secondary .editor-quick.wall-drawing {
    display:grid; grid-template-columns:auto minmax(0,1fr) auto; align-items:center;
    max-width:660px; gap:0 12px; font-size:13px;
  }
  .editor-secondary .wall-drawing .drawwall {
    display:grid; grid-template-columns:auto auto; gap:9px;
    align-items:center; padding-inline-start:5px;
  }
  .editor-secondary .wall-drawing .hpf-unit { min-height:44px; box-sizing:border-box; }
  .editor-secondary .editor-quick.wall-drawing .btn[data-action] { font-size:13px; width:auto; padding-inline:10px; }
  .editor-secondary .wall-drawing .hint {
    display:grid; align-items:center; max-width:364px; white-space:normal; overflow-wrap:anywhere;
    font-size:12px; line-height:1.35; color:var(--secondary-text-color);
  }
  /* Keep the field stationary when the correction replaces the instruction. */
  .editor-secondary .wall-drawing .hint > span { grid-area:1 / 1; }
  .editor-secondary .wall-drawing .hint > [aria-hidden=true] { visibility:hidden; }
  .editor-secondary .wall-drawing .rangehint { color:var(--error-color, #db4437); }
  .editor-secondary .wall-drawing .hint:last-child { grid-column:2 / -1; padding-inline-end:4px; }
  @container (max-width: 580px) {
    .editor-secondary .editor-quick.wall-drawing {
      grid-template-columns:minmax(0,1fr) auto; gap:7px; max-width:380px;
    }
    .editor-secondary .wall-drawing .drawwall { grid-template-columns:minmax(0,1fr) auto; white-space:normal; }
    .editor-secondary .wall-drawing .hint, .editor-secondary .wall-drawing .hint:last-child {
      grid-column:1 / -1; grid-row:2; padding:0 5px 2px;
    }
  }
  /* The zoom badge sits in the corner; lift it only where the bar can reach it. */
  @container (max-width: 800px) {
    .editor-secondary-host:has(.wall-drawing) ~ .zoombadge { bottom:calc(92px + env(safe-area-inset-bottom)); }
  }
  @container (max-width: 580px) {
    .editor-secondary-host:has(.wall-drawing) ~ .zoombadge { bottom:calc(140px + env(safe-area-inset-bottom)); }
  }
  .editor-secondary hp-color-opacity { flex:0 0 auto; }
  .editor-secondary .drawwall { display:inline-flex; align-items:center; gap:var(--sp-3); white-space:nowrap; }
  @container (min-width: 560px) and (max-width: 899px) {
    .editor-secondary-content,
    .editor-group-items {
      flex-wrap: wrap;
      justify-content: flex-end;
    }
  }
  @container (max-width: 559px) {
    .editor-secondary-host { inset-inline: var(--sp-4); }
    .editor-secondary { max-width: 100%; }
    .editor-secondary-content,
    .editor-group-items {
      overflow-x: auto;
      scrollbar-width: thin;
    }
    .editor-secondary-content > *,
    .editor-group-items > * { flex: none; }
    .editor-secondary-content:has([data-action="distance-cancel"]) {
      flex-wrap: wrap;
      justify-content: flex-end;
    }
    .editor-secondary-content:has([data-action="distance-cancel"]) > [role="status"] {
      flex: 1 1 7rem;
      white-space: normal;
      overflow-wrap: anywhere;
      font-size: 13px;
    }
    .editor-context-label { display: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .editor-secondary { transition: none; }
  }
`;

export const editorSecondaryStyles = unsafeCSS(editorSecondaryBase.cssText + editorFormKitCss
  + floatingSurfaceCss('.editor-secondary', '6px 8px')
  + floatingSurfaceCss('.editor-secondary[data-layout=actions]', '16px')
  + floatingSurfaceCss('.editor-secondary.kind-palette', '0')
  + editorTilesCss('.furnitem')
  + editorTilesCss('.furnitem.furncategory', 'category')
  + editorTilesCss('.imageasset .furnitem', 'asset')
  + settingsActionsCss('.editor-secondary .decor-selection-actions .btn'));
