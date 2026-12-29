import { css } from 'lit';

export const panelHeaderStyles = css`
/* #1184: one intrinsic header for panel and Lovelace. */
.hdr[data-panel-flow] .header-actions > .snap-step {
  flex:none; width:72px; height:44px; font-variant-numeric:tabular-nums;
}
/* Standalone field, unlike the space selector joined to its settings button. */
.hdr[data-panel-flow] .header-actions > .snap-step::part(control) { border-radius:7px; gap:4px; padding-inline:7px; }
.panel-header-metrics .panel-icon-metric { display:inline-flex; flex:none; }
.hdr[data-panel-flow] > .head {
  display:flex; flex-wrap:nowrap; gap:10px; padding:10px 12px;
  height:auto; overflow:visible;
}
.hdr[data-panel-flow] .head > * { flex-shrink:0; }
.hdr[data-panel-flow] .head > .tabs {
  display:flex; flex:none; width:auto; min-width:0; max-width:none; overflow:visible; flex-wrap:nowrap;
}
.hdr[data-panel-flow] .head > .tabs .tab {
  display:inline-flex; flex:none; white-space:nowrap; max-width:none;
}
.hdr[data-panel-flow] .tabs .tabedit { display:inline-flex; }
.hdr[data-panel-flow] .compact-space-select {
  display:block; flex:0 0 180px; width:180px; min-width:180px; max-width:180px;
}
.hdr[data-panel-flow] .head > .modes {
  display:inline-flex; align-items:center; flex:none; width:auto; padding:0; gap:0;
}
.hdr[data-panel-flow] .head .modetab { display:inline-flex; }
.hdr[data-panel-flow] .editor-close-slot ha-icon { display:inline-flex; }
.hdr[data-panel-flow] .panel-mode-full { display:none; }
.hdr[data-panel-flow] .panel-mode-compact { display:inline-flex; }
.hdr[data-panel-flow='0'] .panel-mode-full { display:inline-flex; }
.hdr[data-panel-flow='0'] .panel-mode-compact { display:none; }
.hdr[data-panel-flow] .head > .spacer { display:block; flex:1 0 30px; margin:0; }
.hdr[data-panel-flow] .head > .header-actions {
  display:inline-flex; flex:none; gap:10px; margin:0; max-width:none; justify-content:flex-start;
}
.hdr[data-panel-flow] .header-actions > .header-action,
.hdr[data-panel-flow] .header-actions > .summary-control { display:inline-flex; }
.hdr[data-panel-flow] .zoomctl [data-hp='zoom-out'],
.hdr[data-panel-flow] .zoomctl [data-hp='zoom-fit'],
.hdr[data-panel-flow] .zoomctl [data-hp='zoom-in'] { display:inline-flex; }
.hdr:is([data-panel-flow='2'],[data-panel-flow='3'],[data-panel-flow='4'],[data-panel-flow='5'])
  .zoomctl :is([data-hp='zoom-out'],[data-hp='zoom-fit'],[data-hp='zoom-in']) { display:none; }
.hdr:is([data-panel-flow='3'],[data-panel-flow='4'],[data-panel-flow='5']) .header-actions > .view-3d-button { display:none; }
/* Cancel the spacer's second gap so the physical minimum is one10px gap. */
.hdr[data-panel-flow='4'] .compact-space-select {
  flex-basis:148px; width:148px; min-width:148px; max-width:148px;
}
.hdr[data-panel-flow='4'] .head > .spacer {
  flex:1 0 0; margin-inline-start:-10px;
}
.hdr[data-panel-flow='5'] > .head { flex-wrap:wrap; }
.hdr[data-panel-flow='5'] .head > .spacer { display:none; }
.hdr[data-panel-flow='5'] .head > .header-actions { flex:1 0 100%; }
/* The wrapped candidate is measured before selecting the single-row menu. */
.hdr[data-panel-flow='5'] .head > .modes { min-width:0; max-width:100%; flex-wrap:wrap; }
.hdr[data-panel-flow='5'] .head > .tabs { max-width:100%; flex-shrink:1; }
.hdr[data-panel-flow='5'] .compact-space-select { flex:1 1 180px; min-width:44px; }
.hdr[data-panel-flow='5'] .head > .header-actions { min-width:0; max-width:100%; flex-wrap:wrap; }
/* This existing intrinsic signal selects row ordering, not a viewport breakpoint. */
.hdr[data-panel-flow='5'][data-panel-phone] .head > .header-actions { display:contents; }
.hdr[data-panel-flow='5'][data-panel-phone] .head > .modes,
.hdr[data-panel-flow='5'][data-panel-phone] .header-actions > .zoomctl { order:1; flex:0 0 auto; }
.hdr[data-panel-flow='5'][data-panel-phone] > .head::after { content:''; order:2; flex:0 0 100%; height:0; margin-block:-5px; pointer-events:none; }
.hdr[data-panel-flow='5'][data-panel-phone] .header-actions > .header-action,
.hdr[data-panel-flow='5'][data-panel-phone] .header-actions > .summary-control { order:3; flex:0 0 auto; }
/* Fixed bounds also apply in the max-content metrics tree. */
.hdr[data-panel-flow] .head > .title { display:flex; flex:0 1 auto; min-width:0; max-width:180px; }
.hdr[data-panel-flow] .head > .title > ha-icon { flex:none; }
.hdr[data-panel-flow] .head > .title > span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hdr[data-panel-flow='5'] .head > .title { flex:1 0 100%; max-width:100%; }
.panel-menu { flex:0 0 44px; }
.hdr[data-panel-flow] .head > .header-actions-trigger { display:none; }
.hdr[data-panel-flow] .head > button.header-actions-trigger[aria-expanded='true'] {
  background:transparent; color:var(--primary-text-color); border-color:var(--primary-color); box-shadow:none; outline:none; filter:none;
}
.hdr[data-panel-flow] .head > button.header-actions-trigger[aria-expanded='false'] {
  background:transparent; color:var(--primary-text-color); border-color:var(--divider-color); box-shadow:none; outline:none; filter:none;
}
:host([data-pointer-hover]) .hdr[data-panel-flow] .head > button.header-actions-trigger:not(:disabled):hover {
  background:var(--hpf-tint,color-mix(in srgb,var(--primary-color,#03a9f4) 10%,transparent));
  color:var(--hpf-accent,var(--primary-color,#03a9f4)); border-color:var(--hpf-accent,var(--primary-color,#03a9f4));
  box-shadow:none; filter:brightness(1.08); outline:none;
}
.hdr[data-panel-flow] .head > button.header-actions-trigger.hpf-tab-focus:focus { border-color:var(--primary-color); }
.hdr[data-panel-flow] .head > button.panel-menu { position:relative; transition:background var(--hpf-paint-duration) var(--hpf-paint-easing); }
:host([data-pointer-hover]) .hdr[data-panel-flow] .head > button.panel-menu:not(:disabled):hover,
.hdr[data-panel-flow] .head > button.panel-menu:not(:disabled):is(:active,.hpf-tab-focus:focus) {
  background:var(--ha-color-fill-neutral-quiet-hover,color-mix(in srgb,var(--primary-text-color) 10%,transparent));
  color:var(--primary-text-color); border-color:var(--primary-color); box-shadow:none; outline:none; filter:none;
}
.hdr[data-panel-flow] .head > button.panel-menu > ha-icon { opacity:1; transition:opacity var(--hpf-paint-duration) var(--hpf-paint-easing); pointer-events:none; }
.hdr[data-panel-flow] .head > button.panel-menu > .panel-menu-open {
  position:absolute; left:50%; top:50%; transform:translate(-50%,-50%); width:24px; height:24px; opacity:0;
}
.hdr[data-panel-flow] .head > button.panel-menu[data-sidebar-open] > ha-icon { opacity:0; }
.hdr[data-panel-flow] .head > button.panel-menu[data-sidebar-open] > .panel-menu-open { opacity:1; }
@media(prefers-reduced-motion:reduce) {
  .hdr[data-panel-flow] .head > button.panel-menu,.hdr[data-panel-flow] .head > button.panel-menu > ha-icon { transition:none; }
}
.hdr[data-panel-flow='6'] > .head { flex-direction:row; align-items:center; flex-wrap:nowrap; }
.hdr[data-panel-flow='6'] .head > :is(.panel-menu,.modes,.spacer,.header-actions,.title) { display:none; }
/* The compact overflow menu carries buttons, not native inputs. Keep the
   editor's step selector on the same row as the space and menu trigger. */
.hdr[data-panel-flow='6'] .head > .header-actions:has(> .snap-step) { display:contents; }
.hdr[data-panel-flow='6'] .head > .header-actions > :not(.snap-step) { display:none; }
.hdr[data-panel-flow='6'] > .head > button.panel-menu { display:inline-flex; order:-1; flex:0 0 44px; width:44px; height:44px; }
.hdr[data-panel-flow='6'] .editbar-end { flex-direction:column; align-items:center; justify-content:flex-start; gap:4px; padding:10px 8px; }
.hdr[data-panel-flow='6'] .editbar-end > .btn { flex:0 0 40px; width:40px; min-width:40px; height:40px; min-height:40px; padding:0; }
.hdr[data-panel-flow='6'] .editbar-end > .barclose { order:-1; }
.hdr[data-panel-flow='6'] .head > .tabs { display:flex; flex:1 1 0; width:0; min-width:0; max-width:none; }
.hdr[data-panel-flow='6'] .head > .tabs > :not(.compact-space-select):not(.compact-space-title) { display:none; }
.hdr[data-panel-flow='6'] .compact-space-select { flex:1 1 0; width:0; min-width:44px; max-width:100%; }
.hdr[data-panel-flow='6'] .compact-space-select::part(control) { border-radius:7px; }
.hdr[data-panel-flow='6'] .compact-space-title { display:flex; align-items:center; flex:1 1 0; min-width:0; height:44px; padding:0 12px; box-sizing:border-box; font-size:13px; font-weight:600; line-height:20px; }
.hdr[data-panel-flow='6'] .compact-space-title > span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.hdr[data-panel-flow='6'] .head > .header-actions-trigger {
  display:inline-flex; flex:0 0 44px; order:1; width:44px; min-width:44px; height:44px; padding:0; margin:0;
}
`;
