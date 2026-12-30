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
  :host {
    --hp-editor-tray-bottom: max(10px, env(safe-area-inset-bottom));
    --hp-editor-tray-inline: max(8px, env(safe-area-inset-left), env(safe-area-inset-right));
  }
  .editor-secondary-host {
    position: absolute;
    inset: auto var(--hp-editor-tray-inline) var(--hp-editor-tray-bottom);
    max-height: calc(100% - var(--hp-editor-tray-bottom) - 6px);
    z-index: 70;
    display: flex;
    justify-content: center;
    pointer-events: none;
  }
  /* Menus belong to the toolbar. On phones the launcher can be several
     rows above the plan, so use the top left of the stage as their origin. */
  .editor-secondary-host[data-submenu] {
    inset: var(--sp-2) var(--hp-editor-tray-inline) auto;
    justify-content: flex-start;
  }
  @container (min-width: 600px) {
    /* Only the gap can shrink when labels and icons finish loading. */
    .editor-secondary-host[data-submenu]::before {
      content:''; flex:0 1 var(--menu-left, 0px);
    }
    .editor-secondary[data-layout=menu] { flex-shrink:0; }
  }
  /* The first row owns the readout. Rows centred within the remaining width
     move back by half its width, with the same timing as the readout. */
  .editor-secondary { --row-offset:0px; }
  .editor-secondary:has(> .editor-zoom[aria-hidden=false]) { --row-offset:calc(var(--zoom-slot) / -2); }
  .editor-secondary > .editor-zoom { align-self:flex-start; margin-block-start:8px; }
  .editor-secondary-content > .editor-zoom { margin-inline-end:-6px; }
  .editor-secondary .editor-secondary-body {
    flex:auto; min-width:0; display:flex; align-items:center; gap:6px;
  }
  .editor-secondary {
    box-sizing: border-box;
    min-width: 0;
    min-height: 0;
    pointer-events: none;
    max-width: 100%;
    display: flex;
    align-items: center;
    gap: 0;
    opacity: 0;
    visibility: hidden;
    touch-action: auto;
  }
  .editor-secondary-host.open .editor-secondary {
    pointer-events: auto;
    opacity: 1;
    visibility: visible;
    transition: opacity var(--hpf-appear-duration,180ms) var(--hpf-appear-easing,ease-out);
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
  .editor-secondary[data-layout=actions] .editor-secondary-body {
    display:grid; grid-template-columns:minmax(0,1fr); gap:12px;
  }
  .editor-secondary[data-layout=actions] .editor-context-label {
    display:block; max-width:none; padding:0; border:0;
  }
  .editor-secondary[data-layout=actions] .editor-secondary-content { display:block; overflow:visible; width:100%; }
  .editor-secondary-content > .decor-selection-actions { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; width:100%; min-width:0; }
  :where(.editor-secondary) .decor-selection-actions > * { grid-column:1 / -1; }
  .editor-secondary[data-layout=actions]:has(.editor-quick) {
    width: fit-content;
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
    .editor-secondary:has(.editor-quick[data-selection=room]) .editor-secondary-body { width:374px; }
    :where(.editor-secondary) .editor-quick[data-selection=room] { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)) 44px; }
    :where(.editor-secondary) .editor-quick[data-selection=room] .danger { grid-column:3; grid-row:1; }
    @media (min-height:501px) {
      /* Half of the last column (44px) and its gap (6px). */
      .editor-secondary .editor-quick[data-selection=room] :is([data-action=room-split],[data-action=room-merge]) {
        translate:calc(25px + var(--row-offset)) 0;
      }
    }
    .editor-secondary .editor-quick .btn[data-action] { gap:4px; padding:4px 5px; }
  }
  @container (max-width: 379px) {
    .editor-secondary .editor-quick .btn[data-action] { font-size:12px; }
  }
  @media (max-height: 500px) {
    .editor-secondary[data-layout=actions]:has(.editor-quick) .editor-secondary-body { width:auto; }
    .editor-secondary[data-layout=actions] .editor-quick { display:flex; }
    .editor-secondary .editor-quick .btn[data-action] {
      flex:none; width:44px; min-height:44px; gap:0; font-size:0; padding:0;
    }
    .editor-secondary .editor-quick .btn span { display:none; }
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
  .editor-secondary .editor-quick[data-selection=led] { display:flex; flex-wrap:wrap; justify-content:center; }
  @container (max-width: 979px) {
    .editor-secondary .editor-quick[data-selection=led] .btn[data-action] {
      flex:none; width:44px; padding:0; gap:0;
    }
    .editor-secondary .editor-quick[data-selection=led] .btn span { display:none; }
  }

  @container (max-width: 599px) {
    .editor-secondary .decor-selection-actions:has(> .led-node-height) {
      flex-direction:column; flex-wrap:nowrap;
    }
    .editor-secondary .editor-quick[data-selection=led] { order:-1; gap:4px; }
    .editor-secondary .led-node-height { translate:var(--row-offset) 0; transition:translate var(--zoom-motion); }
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
  @container (max-width: 858px) {
    .editor-secondary .editor-quick:has(.wall-scope input:checked):has(hp-settings-select) { grid-template-columns:repeat(3,max-content); }
    :where(.editor-secondary) .wall-scope:has(input:checked):has(hp-settings-select) {
      grid-row:2; grid-column:1 / -1; contain:inline-size;
      translate:var(--row-offset) 0; transition:translate var(--zoom-motion);
      display:grid; grid-template-columns:minmax(0,1fr) 49%; gap:8px;
    }
    .editor-secondary .wall-scope hp-settings-select { width:100%; }
    :where(.editor-secondary) .wall-scope label { line-height:1.28; }
    :where(.editor-secondary) .wall-scope input { flex:none; }
  }
  @container (max-width: 677px) {
    .editor-secondary .editor-quick:has(.wall-scope) { grid-template-columns:repeat(3,max-content); }
    :where(.editor-secondary) .wall-scope {
      grid-row:2; grid-column:1 / -1; translate:var(--row-offset) 0; transition:translate var(--zoom-motion);
    }
  }
  @container (max-width: 529px) {
    .editor-secondary .editor-quick:has(.wall-inline) { column-gap:6px; }
    .editor-secondary .editor-quick[data-selection=partition] .btn.ghost { width:44px; padding:0; }
    :where(.editor-secondary) .editor-quick[data-selection=partition] .btn.ghost span { display:none; }
  }
  @container (max-width: 437px) {
    .editor-secondary .editor-quick[data-selection=contour] .btn.ghost { width:44px; padding:0; }
    :where(.editor-secondary) .editor-quick[data-selection=contour] .btn.ghost span { display:none; }
  }
  @container (max-width: 389px) {
    .editor-secondary .editor-quick[data-selection=partition] { column-gap:4px; }
    .editor-secondary .editor-quick[data-selection=partition] .wall-value { gap:5px; }
    .editor-secondary .editor-quick[data-selection=partition] .hpf-unit { width:80px; }
  }
  @container (max-width: 359px) {
    .editor-secondary .editor-quick[data-selection=contour] .hpf-unit { width:80px; }
    :where(.editor-secondary) .editor-quick[data-selection=partition] .wall-value > span:first-child { display:none; }
  }
  .editor-secondary.kind-palette {
    width: min(760px, 100%);
    align-items: stretch;
    overflow: hidden;
  }
  .editor-secondary.kind-palette .editor-secondary-body,
  .editor-secondary.kind-palette .editor-secondary-content,
  .editor-secondary.kind-palette .furnpalette {
    width: 100%;
  }
  .editor-secondary.kind-palette .furnpalette {
    max-height: 38vh;
    border: 0;
    background: transparent;
  }
  .editor-secondary.kind-palette:has(.furnlibrary) :is(.editor-secondary-content,.editor-secondary-body),
  .editor-secondary.kind-palette .furnlibrary {
    align-self: stretch;
    min-height: 0;
  }
  .editor-secondary.kind-palette:has(.furnlibrary) {
    border-radius: 14px;
  }
  .editor-secondary.kind-palette .furnlibrary {
    height: min(590px, calc(100dvh - 116px));
    max-height: 100%;
  }
  .editor-secondary.kind-palette .furnlibrary.placing {
    height: auto;
    max-height: min(100%, 50dvh);
  }
  @media (max-height: 540px) {
    .editor-secondary.kind-palette .furnlibrary { height: calc(100dvh - 84px); }
  }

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
  @container (max-width: 638px) {
    .editor-secondary .editor-quick.wall-drawing {
      grid-template-columns:minmax(0,1fr) auto; gap:7px; max-width:380px;
    }
    .editor-secondary .wall-drawing .drawwall { grid-template-columns:minmax(0,1fr) auto; white-space:normal; }
    .editor-secondary .wall-drawing .hint, .editor-secondary .wall-drawing .hint:last-child {
      grid-column:1 / -1; grid-row:2; padding:0 5px 2px; text-align:center;
      translate:var(--row-offset) 0; transition:translate var(--zoom-motion);
    }
  }
  .editor-secondary hp-color-opacity { flex:0 0 auto; }
  .editor-secondary .drawwall { display:inline-flex; align-items:center; gap:var(--sp-3); white-space:nowrap; }
  .editor-secondary:not([data-layout=actions]):not(.kind-palette) .editor-secondary-body,
  .editor-secondary:not([data-layout=actions]):not(.kind-palette) .editor-secondary-content,
  .editor-group-items {
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
  }
  .editor-group-items, .editor-secondary-content { max-width: 100%; }
  /* Keep controls in place during the zoom transition. The stage is the
     sizing container. Subtract the margins and 2 × (7px padding + 1px border). */
  .editor-secondary:not(.kind-palette):not([data-layout=menu]) .editor-secondary-body {
    max-width:calc(100cqw - 2 * var(--hp-editor-tray-inline) - 16px - var(--zoom-slot));
  }
  .editor-secondary .editor-secondary-body:has(.editor-secondary-content > .editor-zoom) {
    max-width:calc(100cqw - 2 * var(--hp-editor-tray-inline) - 16px);
  }
  .editor-secondary-content:has(> .editor-zoom) {
    text-align:center;
  }
  .editor-secondary .editor-secondary-content > .editor-zoom + :is(.drawwall,.hint,.bdhint,[data-led-hint],[role=status]),
  .editor-secondary .vaccalbar > .hint {
    max-width:min(390px, calc(100cqw - 2 * var(--hp-editor-tray-inline) - 16px - var(--zoom-slot)));
  }
  .editor-secondary .vaccalbar { display: contents; }
  .editor-secondary .drawwall .rangehint { font-size:12px; }
  .editor-secondary.kind-palette .furnhd .btn,
  .editor-secondary.kind-palette .furnbody .btn:not(.imageassetdelete) { min-height:44px; min-width:44px; }
  .editor-secondary:not([data-layout=actions]) :is(.hint,.bdhint,[data-led-hint],[role=status]) {
    white-space: normal;
    overflow-wrap: anywhere;
    max-width: min(390px,100%);
    padding-inline: 5px;
    box-sizing: border-box;
    font-size: 12px;
    line-height: 1.35;
  }
  .editor-secondary:not([data-layout=actions]) .drawwall {
    max-width: 100%;
    flex-wrap: wrap;
    justify-content: center;
    white-space: normal;
  }
  .editor-secondary:not([data-layout=actions]) .hpf-unit { min-height:44px; box-sizing:border-box; }
  .editor-secondary:not(.kind-palette):not([data-layout=actions]) .btn {
    max-width: 100%; min-width: 44px; font-size:13px;
    padding-inline: 10px; white-space:normal; overflow-wrap:anywhere;
  }
  @container (max-width: 599px) {
    .editor-context-label { display:none; }
    .editor-secondary:not([data-layout=actions]) .drawwall .rangehint { flex-basis:100%; text-align:center; }
  }
  @media (max-height: 500px) {
    .editor-secondary:not(.kind-palette) { align-items:safe center; overflow:auto; scrollbar-width:thin; }
    .editor-secondary .editor-context-label { display:none; }
  }
  @container (max-width: 759px) {
    .editor-secondary.kind-group:has(.editor-group-item:nth-child(4)) .editor-context-label { display:none; }
    .editor-secondary .editor-group-items:has(> :nth-child(4)) .btn.editor-group-item {
      padding-inline:5px; font-size:12px; gap:4px;
    }
  }
  @container (max-width: 599px) {
    .editor-secondary .editor-group-items:has(> :nth-child(3)) {
      display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); width:340px;
    }
    .editor-secondary .editor-group-items:has(> :nth-child(3)) .btn.editor-group-item {
      font-size:12px; padding-inline:4px; gap:4px; line-height:1.2;
    }
    .editor-secondary .editor-group-item[data-group-item=delroom] { grid-column:2; grid-row:1; }
    .editor-secondary .editor-group-item:nth-child(odd):last-child { grid-column:1 / -1; }
  }
  @media (min-height:501px) {
    @container (max-width: 439px) {
      .editor-secondary .editor-quick:is([data-selection=room],.count-3:not([data-selection=led])) .btn:not(.danger) ha-icon { display:none; }
    }
  }
  @container (max-width: 365px) {
    .editor-secondary .editor-secondary-content:has(> .decor-default-color) .drawwall {
      font-size:12px; gap:4px;
    }
    .editor-secondary .decor-default-color + .drawwall .hpf-unit { width:72px; }
  }
  @media (prefers-reduced-motion:no-preference) {
    /* Keep the kit's colour transitions alongside the grid offset. */
    .editor-secondary .editor-quick[data-selection=room] .btn[data-action] {
      --action-paint:var(--hpf-paint-duration,160ms) var(--hpf-paint-easing,ease);
      transition:background var(--action-paint), color var(--action-paint), border-color var(--action-paint),
                 box-shadow var(--action-paint), translate var(--zoom-motion);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .editor-secondary { transition:none; }
  }
`;

export const editorSecondaryStyles = unsafeCSS(editorSecondaryBase.cssText + editorFormKitCss
  + floatingSurfaceCss('.editor-secondary', '7px')
  + floatingSurfaceCss('.editor-secondary.kind-palette', '0')
  + editorTilesCss('.furnitem')
  + editorTilesCss('.furnitem.furncategory', 'category')
  + editorTilesCss('.imageasset .furnitem', 'asset')
  + settingsActionsCss('.editor-secondary:not(.kind-palette) .btn'));
