/** Dialog rules that only the lazy editor runtime renders (#805).
 *
 * Moved out of the eager `dialogs.styles.ts` by the selection rule of #805:
 * every selector carries a class that appears in the editor runtime graph and
 * in no source of the View graph (`houseplan-card.ts`, `space-card.ts` and
 * their static imports) or of any other lazy graph (onboarding, backdrop-pick,
 * panel, summary, PDF, 2.5D, LED, moon, Zigbee, live-interaction). A cold View
 * therefore neither downloads nor matches these rules.
 *
 * The editor runtime adopts this sheet into the card's shadow root right after
 * the eager `dialogs` sheet (`src/editor-style-adoption.ts`), so every rule keeps
 * its place relative to all other sheets. Within the former single `dialogs`
 * sheet these rules now follow every eager rule: a declaration that an equally
 * weighted later eager rule always overrode is dropped here instead of winning.
 *
 * Ownership, the reverse ratchet (no editor-only rule back in `dialogs`) and
 * the absence of duplicate selectors: `test/editor-dialog-styles.test.mjs`.
 */
import { css, unsafeCSS } from 'lit';
import { floatingSurfaceCss } from './floating-surface.styles';
import { editorImagePreviewCss } from './form-kit-editor.styles';
import { readingSeparatorCss, readingTextCss } from './reading-kit.styles';

export const editorDialogsStyles = unsafeCSS(css`
    .colorrow { display:flex; align-items:center; gap:var(--sp-4); }
    .colorrow input[type='range'] { flex:1; }
    .colorrow ha-slider { flex:1; min-width:0; }
    hp-dialog .dfill {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-3);
      cursor: pointer;
    }
    .wallthick-dlg {
      position: absolute;
      z-index: 80;
      min-width: 200px;
      transform: translate(-50%, 8px);
      display: flex;
      flex-direction: column;
      gap: 8px;
      pointer-events: auto;
      cursor: grab;
      touch-action: none;
    }
    .wallthick-dlg.dragging { cursor: grabbing; }
    .wallthick-dlg .row {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .habindingbanner {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-3) var(--sp-4);
      margin-bottom: var(--sp-4);
      border: 1px solid var(--warning-color, #ff9800);
      border-radius: var(--rad-m);
      background: color-mix(in srgb, var(--warning-color, #ff9800) 12%, transparent);
      color: var(--primary-text-color, #f1f3f6);
    }
    .habindingbanner > span { flex: 1; min-width: 0; }
    .habindingbanner > ha-icon { color: var(--warning-color, #ff9800); flex: 0 0 auto; }

    .dispsection {
      margin-top: var(--sp-5) !important;
      padding-top: var(--sp-4);
    }
    .colorrow .tempin { width: 70px; flex: none; }
    hp-dialog .body .colorrow .tempin { width: 72px; flex: none; }

    /* native HA controls (rendered only when the HA frontend defines them;
       old HA and the smoke env keep the plain inputs). ha-switch is taller
       than a checkbox - cap its footprint so .srcrow keeps its rhythm. */
    .srcrow ha-switch { flex: none; }
    .srcrow > span:first-of-type { white-space: nowrap; }
    .colorrow .opl { color: var(--hp-muted); font-size: var(--fs-s); }
    .markerlightgroup {
      border-radius: var(--rad-m);
    }
    .markerlightgroup legend {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--sp-1);
      color: var(--hp-txt);
      font-weight: 600;
    }
    .markerlightgroup[disabled] > :not(legend) { opacity: .62; }
    .radargroup {
      gap: var(--sp-2);
    }
    .radaradditional { display: grid; gap: var(--sp-3); }
    .radargroup > p { margin: 0; }
    .radarcoordinates {
      align-items: flex-end;
    }
    .radarcoordinates > label {
      display: grid;
      gap: var(--sp-1);
    }
    hp-dialog .body .radarcoordinates .tempin {
      box-sizing: border-box;
      width: 100%;
    }
    .radarinspection {
      display: grid;
      gap: 6px;
      padding: 10px 12px;
      border-radius: 10px;
      background: color-mix(in srgb, var(--primary-color) 7%, transparent);
    }
    .radarinspection code { overflow-wrap: anywhere; font-size: 12px; }
    .radarsetup {
      display: grid;
      gap: 10px;
      margin-top: 10px;
      padding: 12px;
      border: 1px solid var(--hp-accent);
      border-radius: var(--rad-m);
      background: color-mix(in srgb, var(--secondary-background-color) 88%, transparent);
    }
    .radarsetup-head { display: flex; gap: 8px; }
    .radarsetup-head strong { flex: 1; }
    .radarsetup > svg {
      width: min(100%, 460px);
      aspect-ratio: 1;
      justify-self: center;
      border-radius: var(--rad-m);
      background: var(--primary-background-color);
      touch-action: none;
      cursor: crosshair;
    }
    .radarsetup .room {
      fill: color-mix(in srgb, var(--hp-accent) 8%, transparent);
      stroke: var(--divider-color);
      stroke-width: 3;
      vector-effect: non-scaling-stroke;
    }
    .radarsetup .heading {
      stroke: var(--hp-accent);
      stroke-width: 4;
      vector-effect: non-scaling-stroke;
    }
    .radarsetup .trail {
      fill: none;
      stroke: var(--success-color, #43a047);
      stroke-width: 3;
      stroke-linecap: round;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;
      opacity: .55;
    }
    .radarsetup g circle {
      fill: var(--hp-bg);
      stroke: var(--hp-accent);
      stroke-width: 3;
      vector-effect: non-scaling-stroke;
    }
    .radarsetup g.pending circle { stroke-dasharray: 5 4; }
    .radarsetup g text {
      fill: var(--hp-txt);
      font-size: 22px;
      font-weight: 700;
      text-anchor: middle;
      dominant-baseline: middle;
      pointer-events: none;
    }
    .vacbox .vacbtns { display: flex; gap: var(--sp-4); margin: var(--sp-3) 0; flex-wrap: wrap; }
    .vacdiag { display: grid; gap: 4px; margin-bottom: var(--sp-3); }
    .vacdiag > div { display: flex; justify-content: space-between; gap: var(--sp-5); }
    .vacdiag > div > span { color: var(--secondary-text-color); }
    .vacdiag > div > b { text-align: right; overflow-wrap: anywhere; }
    .vacroute-missing-group {
      margin-top: var(--sp-4);
      padding-top: var(--sp-4);
      border-top: 1px solid var(--hp-line);
    }
    .vacroute-group-title {
      margin: 0 0 var(--sp-3);
      color: var(--secondary-text-color);
      font-size: var(--fs-m);
      font-weight: 600;
    }
    .vacroute-missing-group .vacroute-list { margin-top: 0; }
    .vacpicker { margin: var(--sp-3) 0; }
    .vacsource-warning { display: grid; gap: 8px; }
    .vacsource-warning button { justify-self: start; }
    .vacsource-list { display: grid; gap: 6px; margin-top: 8px; }
    .vacsource-list details { padding: 6px 0 0; }
    .vacsource-list details > summary { cursor: pointer; font-weight: 600; }
    .vacsource > span:first-child { min-width: 0; display: grid; gap: 2px; }
    .vacsource small { color: var(--secondary-text-color); overflow-wrap: anywhere; }
    .vacsource-meta { text-align: right; }
    .vacxcme pre { margin: 8px 0 0; white-space: pre-wrap; user-select: text; }
    .vacfit {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 12;
      overflow: visible;
      touch-action: none;
      cursor: grab;
      /* the devlayer is pointer-events: none and every child opts back in —
         without this line real clicks flew straight through the overlay
         (owner: «уголки не кликабельны»; synthetic smoke events bypass
         hit-testing, which is why they lied) */
      pointer-events: auto;
    }
    .vacfit:active { cursor: grabbing; }
    .vacfit polygon {
      fill: color-mix(in srgb, var(--hp-accent) 16%, transparent);
      stroke: var(--hp-accent);
      stroke-width: 2;
      vector-effect: non-scaling-stroke;
      stroke-dasharray: 6 4;
    }
    .vacfit text {
      fill: var(--hp-accent);
      font-size: 26px;
      text-anchor: middle;
      dominant-baseline: middle;
      pointer-events: none;
      user-select: none;
    }
    /* ---- the furniture palette (docs/FURNITURE.md §3) ------------------- */
    .furnpalette {
      display: flex;
      flex-direction: column;
      max-height: 38vh;
    }
    .furnhd {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
    }
    .furnhd .spacer { flex: 1; }
    .furnlibrary {
      container: furnlib / inline-size;
      --lib-p:8px; --lib-gap:8px; --lib-row:36px;
      --lib-muted:var(--hpf-muted);
      --lib-divider:color-mix(in srgb,var(--primary-text-color) 11%,var(--hpf-surface));
      --lib-hover:var(--ha-color-fill-neutral-quiet-hover,color-mix(in srgb,var(--primary-text-color) 8%,var(--hpf-surface)));
      background:var(--hpf-surface); color:var(--primary-text-color);
      font-family:inherit;
    }
    .furnlibrary :is(.furnfilters,.furnhd) :is(button,input) {
      margin:0; border:0; box-shadow:none; background:none; padding:0; color:inherit;
      text-align:start; font:inherit; letter-spacing:inherit; min-width:0; box-sizing:border-box;
    }
    .furnlibrary button { cursor:pointer; touch-action:manipulation; }
    .furnlibrary button:focus-visible, .furnlibrary .furnbody:focus-visible {
      outline:2px solid var(--hpf-accent); outline-offset:-3px;
    }
    .furnlibrary ha-icon { flex:none; }
    /* Match hp-dialog and the settings pane. Use the editor's inherited typeface. */
    .furnlibrary .furnhd {
      flex:none; justify-content:space-between; min-height:44px;
      padding:0 2px 0 12px; color:var(--primary-text-color); font-weight:600;
      font-size:18px; line-height:1.25; letter-spacing:normal; box-sizing:border-box;
    }
    .furnlibrary .furntitle, .furnlibrary .furnhd .furnresume {
      display:flex; align-items:center; gap:8px; --mdc-icon-size:24px; min-height:44px;
    }
    .furnlibrary .furnhd .furnclose, .furnlibrary .furnsearch button {
      flex:none; display:grid; place-items:center; height:44px; width:44px; border-radius:10px; --mdc-icon-size:20px;
    }
    .furnlibrary .furnbrowse {
      position:relative; flex:1; min-height:0; display:flex; flex-direction:column; container: furnbrowse / size;
      overflow:auto; overscroll-behavior:contain;
    }
    .furnlibrary .furnfilters {
      display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:var(--lib-gap);
      padding:var(--lib-p); border-block:1px solid var(--lib-divider); flex:none;
      font-size:13px; font-weight:400; line-height:20px;
    }
    .furnlibrary .furnfilter { min-width:0; }
    .furnlibrary .furnfilter .furnfield, .furnlibrary .furnsearch {
      display:flex; align-items:center; height:var(--lib-row); width:100%; min-width:0;
      background:var(--hpf-canvas); padding:0 10px 0 12px; box-sizing:border-box;
      border-radius:10px; gap:8px; --mdc-icon-size:18px;
    }
    .furnfield span { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .furnlibrary .furnfield ha-icon,.furnlibrary .furnfilters small { color:var(--lib-muted); }
    .furnlibrary .furnfilters small { font-size:12px; font-variant-numeric:tabular-nums; }
    .furnlibrary .furnfilter .furnfield[aria-expanded=true], .furnlibrary .furnsearch:focus-within { background:var(--lib-hover); }
    .furnfield[aria-expanded=true] ha-icon { transform:rotate(180deg); }
    .furnlibrary .furnfield[aria-expanded=true] ha-icon, .furnlibrary .furnsearch:focus-within > ha-icon { color:var(--hpf-accent); }
    .furnlibrary .furnfield[aria-expanded=false] + .furnoptions { display:none; }
    .furnlibrary .furnoptions {
      --menu-y:calc(6px + var(--lib-p) + var(--lib-row) + var(--filter-offset, 0px));
      position:absolute; z-index:3; top:var(--menu-y); inset-inline-start:var(--lib-p);
      width:calc(50% - var(--lib-p) - var(--lib-gap) / 2);
      max-height:min(350px,calc(100% - var(--menu-y) - 6px)); overflow-y:auto;
      overscroll-behavior:contain; scrollbar-width:thin; box-sizing:border-box;
      padding:5px; border:1px solid var(--lib-divider); border-radius:12px;
      background:var(--hpf-surface); box-shadow:0 12px 26px #0004,0 2px 6px #0002;
    }
    .furnfilter + .furnfilter .furnoptions { inset-inline:auto var(--lib-p); }
    .furnlibrary .furnoptions button {
      display:flex; align-items:center; gap:8px; width:100%; min-height:var(--lib-row); padding:6px 9px;
      border-radius:7px; font-size:12px; line-height:1.35; --mdc-icon-size:18px;
    }
    .furnlibrary .furnoptions button span { flex:1; min-width:0; overflow-wrap:anywhere; }
    .furnlibrary .furnoptions button[aria-selected=true] { background:var(--hpf-tint); color:var(--hpf-accent); font-weight:600; }
    .furnlibrary .furnoptions button ha-icon { color:var(--hpf-accent); }
    .furnoptions button[aria-selected=false] ha-icon { visibility:hidden; }
    .furnoptions .furnprev { width:24px; height:24px; flex:none; }
    .furnlibrary .furnsearch { grid-column:1/-1; color:var(--lib-muted); padding-inline:11px 0; }
    .furnlibrary .furnsearch button { height:var(--lib-row); width:var(--lib-row); }
    .furnlibrary .furnsearch input {
      flex:1; height:100%; background:none; color:var(--primary-text-color);
      caret-color:var(--hpf-accent); appearance:none; outline:none;
    }
    .furnsearch input::placeholder { color:var(--lib-muted); opacity:1; }
    .furnsearch input::-webkit-search-cancel-button { display:none; }
    .furnlibrary .furnbody {
      flex:1; min-height:0; overflow:auto; overscroll-behavior:contain; overflow-anchor:none;
      margin:3px 2px 4px 0; padding:0 6px 4px var(--lib-p); scroll-padding-block-start:33px;
      scrollbar-width:thin; scrollbar-color:color-mix(in srgb,var(--hpf-muted) 68%,var(--hpf-surface)) transparent;
    }
    .furnlibrary section + section { margin-top:10px; }
    .furnlibrary .furngroup {
      display:flex; justify-content:space-between; gap:10px; position:sticky; z-index:1; top:0;
      margin:0; padding:3px 4px 6px; font-size:16px; line-height:1.45; font-weight:600;
      color:var(--primary-text-color);
      background:var(--hpf-surface); text-transform:none; letter-spacing:normal;
    }
    .furnlibrary .furngroup span:last-child { color:var(--lib-muted); font-size:12px; font-weight:400; align-self:center; font-variant-numeric:tabular-nums; }
    .furnlibrary .furnrow { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:var(--lib-gap); }
    .editor-secondary .furnlibrary .furnitem {
      display:grid; grid-template-rows:56px 1fr auto;
      width:100%; min-width:0; min-height:128px; align-items:end; justify-items:start; justify-content:stretch;
      padding:6px 10px 8px; gap:3px; border:0; text-align:start; letter-spacing:normal;
      background:var(--hpf-canvas); color:var(--primary-text-color); box-shadow:none; border-radius:10px;
    }
    .editor-secondary .furnlibrary .furnitem > .furnprev {
      place-self:center; display:block; width:72px; height:100%; max-width:100%;
      color:var(--primary-text-color); overflow:visible;
    }
    .editor-secondary .furnlibrary .furnitem > span {
      min-width:0; font-size:13px; line-height:1.35; font-weight:600;
      white-space:normal; overflow-wrap:anywhere; text-transform:none;
    }
    .editor-secondary .furnlibrary .furnitem > small {
      min-width:0; font-size:12px; font-weight:400; color:var(--lib-muted); line-height:1.45;
      white-space:normal; overflow-wrap:anywhere;
    }
    @media (hover:hover) {
      .editor-secondary .furnlibrary .furnitem:hover, .furnlibrary .furnfilter .furnfield:hover,
      .furnlibrary .furnoptions button[aria-selected=false]:hover,.furnlibrary .furnhd .furnclose:hover { background:var(--lib-hover); }
      .furnlibrary .furnsearch button:hover { color:var(--primary-text-color); }
    }
    .furnlibrary.placing .furnbrowse { display:none; }
    .furnlibrary.placing .furnhd { padding-inline-start:8px; }
    .furnlibrary .furnhd .furnresume { --mdc-icon-size:21px; font-size:16px; overflow-wrap:anywhere; }
    .furnlibrary.placing { overflow:auto; scrollbar-width:thin; }
    .furnlibrary .furnsize { padding:8px 12px; gap:8px; }
    .furnlibrary .furnsize label { color:var(--primary-text-color); font-size:13px; font-weight:600; }
    .furnlibrary .furnsize .namein { width:84px; min-width:0; }
    .furnlibrary .furnhint { flex:1 1 270px; }
    .furnstatus { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
    .furnsimilar { font-size:12px; line-height:1.45; padding:6px 4px; color:var(--lib-muted); }
    .furnempty {
      display:flex; flex-direction:column; gap:10px; align-items:center; justify-content:center;
      padding:clamp(12px,6cqh,65px) 10px; text-align:center; font-size:12px; color:var(--lib-muted);
    }
    .furnempty strong { color:var(--primary-text-color); font-size:14px; font-weight:600; }
    @container furnlib (max-width:680px) {
      .furnlibrary .furnrow { grid-template-columns:repeat(3,minmax(0,1fr)); }
    }
    @media (pointer:coarse), (max-width:550px) {
      .furnlibrary .furnbrowse { --lib-row:44px; }
    }
    @media (max-width:550px) {
      .furnlibrary .furnfilters { font-size:16px; }
    }
    @container furnlib (max-width:560px) {
      .furnlibrary .furnfilters { grid-template-columns:minmax(0,1fr); }
      .furnfilter + .furnfilter { --filter-offset:calc(var(--lib-row) + var(--lib-gap)); }
      .furnlibrary .furnoptions { width:calc(100% - var(--lib-p) * 2); }
      .furnlibrary .furnrow { grid-template-columns:repeat(2,minmax(0,1fr)); }
      .furnlibrary .furnsize { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); }
      .furnlibrary .furnsize .namein { width:100%; }
      .furnlibrary .furnsize > :not(label):not(.namein) { grid-column:1/-1; }
    }
    @container furnlib (max-width:360px) {
      .furnlibrary .furnbrowse { --lib-gap:6px; }
      .editor-secondary .furnlibrary .furnitem { padding-inline:8px; }
      .furnlibrary .furnoptions button { gap:6px; padding-inline:7px; }
    }
    @media (pointer:coarse) and (max-width:960px) and (max-height:500px) {
      .furnlibrary .furnfilters { grid-template-columns:minmax(0,1fr); }
      .furnfilter + .furnfilter { --filter-offset:calc(var(--lib-row) + var(--lib-gap)); }
      .furnlibrary .furnoptions { width:calc(100% - var(--lib-p) * 2); }
    }
    /* In short editor trays the toolbar has already used up half the screen. */
    @container furnbrowse (max-height:310px) and (min-width:500px) {
      .furnlibrary .furnfilters {
        position:absolute; inset-block:0; inset-inline-start:0; width:clamp(244px,43%,348px);
        align-content:start; box-sizing:border-box; border-block-end:none; overflow:auto;
        --lib-p:6px; --lib-row:38px; --lib-gap:6px;
      }
      .furnlibrary .furnfilter .furnfield { gap:4px; padding-inline:8px; }
      .furnlibrary .furnfilter .furnoptions {
        inset:4px; width:auto; max-height:none; height:auto;
      }
      .furnlibrary .furnoptions button { min-height:36px; padding:4px; gap:5px; }
      .furnlibrary .furnbody {
        margin-block:0 3px; margin-inline-start:clamp(244px,43%,348px);
        padding-inline:5px; border-block-start:1px solid var(--lib-divider); scroll-padding-block-start:27px;
      }
      .furnlibrary .furngroup { font-size:14px; line-height:18px; padding-block:4px; }
      .furnlibrary .furnrow { grid-template-columns:repeat(auto-fill,minmax(118px,1fr)); gap:6px; }
      .editor-secondary .furnlibrary .furnitem {
        padding:4px 7px 6px; grid-template-rows:45px 1fr auto; min-height:108px; gap:3px;
        border-radius:9px;
      }
      .editor-secondary .furnlibrary .furnitem > .furnprev { width:52px; height:44px; }
    }
    @container furnbrowse (max-height:310px) and (max-width:499px) {
      .furnlibrary .furnfilter .furnoptions { inset:4px; width:auto; max-height:none; }
    }
    .furnbody {
      overflow: auto;
      padding: 0 8px 6px;
    }
    .furngroup { margin:6px 0 3px; }
    .furnrow {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
    }
    .furnsize {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      padding: 6px 8px;
    }
    .furnsize label {
      display: flex;
      align-items: baseline;
      gap: 3px;
    }
    .imageupload {
      display: inline-flex;
      margin: 4px 0 8px;
    }
    .imageupload.disabled { pointer-events:none; }
    .imageupload input { display: none; }
    .imageassets { align-items: stretch; }
    .imageasset { position: relative; }
    .imageasset .furnitem span {
      max-width: 96px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .imageassetdelete { position:absolute; top:0; right:0; }
    .imagepropertypreview {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
    }
    .imagepropertypreview span { overflow-wrap: anywhere; }
    .vacfitdot { fill: var(--hp-accent); pointer-events: none; }
    /* hit target: invisible and finger-sized; .vacfitknob is the visible bead */
    .vacfithandle {
      fill: transparent;
      stroke: none;
      cursor: nwse-resize;
    }
    .vacfitknob {
      fill: var(--hp-bg);
      stroke: var(--hp-accent);
      stroke-width: 2;
      vector-effect: non-scaling-stroke;
      pointer-events: none;
    }
    .opening-section-preview { margin:0 0 18px; padding:12px 16px; background:var(--secondary-background-color); border-radius:var(--hp-radius,8px); }
    .opening-section-drawing { position:relative; width:100%; max-width:468px; margin-inline:auto; }
    .opening-section-preview svg { display:block; width:100%; height:auto; }
    .opening-preview-drag { position:absolute; top:0; height:100%; margin:0; padding:0; border:0!important;
      background:transparent!important; border-radius:0!important; box-shadow:none!important; cursor:grab; }
    .opening-preview-drag:disabled { cursor:default; }
    .opening-preview-drag:active { cursor:grabbing; }
    .opening-preview-drag:focus-visible { outline:2px solid var(--hp-accent); outline-offset:2px; }
    .opening-preview-insertion { position:absolute; top:0; bottom:0; width:3px; transform:translateX(-50%);
      background:var(--hp-accent); pointer-events:none; border-radius:2px; }
    .opening-preview-insertion[hidden] { display:none; }
    .opening-leaf-row { position:relative; }
    .opening-leaf-row.leaf-drop-before::before, .opening-leaf-row.leaf-drop-after::after {
      content:''; position:absolute; left:0; right:0; height:3px; background:var(--hp-accent); border-radius:2px; pointer-events:none; }
    .opening-leaf-row.leaf-drop-before::before { top:-6px; }
    .opening-leaf-row.leaf-drop-after::after { bottom:-6px; }
    .leaf-drag-source { opacity:.4; }
    .opening-section-preview figcaption { text-align:center; font-size:12px; color:var(--secondary-text-color); margin-top:4px; }
    .opening-leaf-drag { cursor:grab!important; padding:4px!important; flex:none; }
    .opening-leaf-drag > ha-icon { pointer-events:none; }
    .opening-preview-drag:not(:disabled), .opening-leaf-drag:not(:disabled) { touch-action:none; }
    .opening-leaf-drag:active { cursor:grabbing!important; }
    .opening-width-error { color:var(--error-color,#db4437)!important; margin-bottom:12px; }
    .opening-auto-reset { margin-bottom:12px; }
    .opening-leaf-list-section { margin-top:24px; border-top:1px solid var(--divider-color); padding-top:20px; }
    .opening-leaf-heading { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:12px; }
    .opening-leaf-list { display:grid; gap:10px; }
    .opening-leaf-row { display:flex; align-items:center; gap:8px; min-width:0; }
    .opening-leaf-row .opening-leaf-open { display:flex!important; flex-direction:row; align-items:center; gap:12px; flex:1; min-width:0;
      text-align:start; justify-content:flex-start; padding:12px; min-height:64px; }
    .opening-leaf-copy { display:flex; flex-direction:column; align-items:flex-start; gap:4px; min-width:0; flex:1; }
    .opening-leaf-copy strong { font-size:14px; }
    .opening-leaf-copy small { font-size:12px; color:var(--secondary-text-color); font-weight:400; white-space:normal; line-height:1.4; }
    .opening-leaf-row ha-icon { flex:none; --mdc-icon-size:20px; }
    .opening-window-preview { margin:0; padding:12px; display:grid; gap:8px; justify-items:center;
      background:var(--secondary-background-color); border-radius:var(--ha-card-border-radius,12px); }
    .opening-window-preview svg { display:block; width:100%; height:130px; max-width:360px; overflow:visible; pointer-events:none; }
    .opening-window-preview figcaption { font-size:12px; line-height:1.4; color:var(--secondary-text-color); }
    .opening-leaf-form { display:flex; flex-direction:column; gap:20px; }
    .opening-leaf-group { display:flex; flex-direction:column; gap:16px; min-width:0; }
    .opening-leaf-group + .opening-leaf-group { border-top:1px solid var(--divider-color); padding-top:20px; }
    .opening-leaf-form .hpf-check, .opening-leaf-form .rhint { margin:0; }
    .opening-leaf-field { display:grid; gap:8px; min-width:0; }
    .opening-leaf-field > label { display:block; margin:0!important; }
    .opening-leaf-heading strong { font-size:16px; }
    .opening-leaf-status { display:flex; align-items:center; gap:8px; color:var(--secondary-text-color); font-size:13px; }
    .opening-leaf-limit { font-size:12px; margin-top:10px; }
    .rtest {
      display: flex;
      align-items: center;
    }
    .rtest ha-icon { color: var(--hp-accent); }

    .rrow {
      align-items: center;
    }
    .rrow .rpat { flex: 2; }
    .rrow .ricon { flex: 1.4; }

    .rrow .rprev { min-width:18px; }

    .optimize-live {
      display: grid;
      justify-items: start;
      gap: var(--sp-2);
      margin-bottom: var(--sp-3);
    }
    .optimize-live .alignmsg, .optimize-live .rhint { margin-bottom: 0; }
    .optimize-cleanup { min-height: 44px; }
    .optimize-selected { color: var(--hp-txt); }
    .optimize-unverified {
      display: grid;
      gap: var(--sp-2);
      margin-bottom: var(--sp-3);
      overflow-wrap: anywhere;
    }
    .optimize-unverified p, .optimize-unverified ul { margin: 0; }
    .optimize-unverified ul { padding-inline-start: 22px; font-size: 13px; }
    .optimize-actions { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
    .optimize-status { overflow-wrap: anywhere; min-width: 0; }
    .optimize-status .preflight-diagnostics { white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
    .optimize-action { min-height: 44px; }
    .optimize-details {
      margin-top: var(--sp-3);
      color: var(--hp-muted);
      font-size: var(--fs-s);
      overflow-wrap: anywhere;
    }
    .optimize-details > summary {
      width: fit-content;
      color: var(--hp-txt);
      cursor: pointer;
      font-weight: 600;
    }
    .optimize-details > summary:focus-visible {
      outline: 2px solid var(--hp-accent);
      outline-offset: 3px;
      border-radius: var(--rad-s);
    }
    .optimize-details ul { margin: var(--sp-3) 0; padding-inline-start: 22px; }
    .optimize-details li + li { margin-top: var(--sp-1); }
    .backupupload { display: inline-flex; min-width: 0; }
    .backupupload > button { width: 100%; justify-content: center; }
    .backupupload input { display: none; }
    .backupbody { min-width: 0; }
    /* #813: the eager sheet kept these only because a dead .backupactions
       shared the 520 px rule; with it gone they are editor-only (#805). */
    .backupcounts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-2) var(--sp-4);
    }
    @media (max-width: 520px) {
      .backupcounts { grid-template-columns: 1fr; }
    }
    .backupplanonly { margin-inline-start: var(--sp-4) !important; align-items: flex-start !important; }
    .backuphouse { align-items: flex-start !important; }
    .backupplanonly > span:first-of-type, .backuphouse > span:first-of-type { display: grid; gap: 2px; white-space: normal; min-width: 0; }

    .backupfile, .backupsummary, .backupcontent {
      display: flex;
      flex-direction: column;
      min-width: 0;
      gap: var(--sp-1);
    }
    .backupfile b, .backupcontent span {
      overflow-wrap: anywhere;
    }

    .backupdetails code { overflow-wrap:anywhere; }
    .backupdetailrows { display:grid; gap:var(--sp-1); }
    .backupdetailrows p { margin:0; }
    .backupchoices {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      min-width: 0;
    }

    .backupconfirm { align-items: flex-start !important; }
    .backupconfirm > span:first-of-type {
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    /* Support's common paint belongs to settings-dialogs; keep subject layout here. */
    .aboutlink {
      display: flex;
      align-items: center;
      width: fit-content;
    }
    .aboutlink ha-icon { --mdc-icon-size: 18px; line-height: 1; }
    /* #836: the dev build SHA is a link inside the version line. */
    .aboutver .aboutlink { display: inline; }
    .supportsection {
      display: grid;
      min-width: 0;
    }

    .supportlinks, .supportactions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      min-width: 0;
    }
    .supportmessage, .supportraw { width:100%; }
    .supportraw {
      margin-top: var(--sp-2);
    }
    .supportattach {
      min-width: 0;
    }
    .supportattach > span:first-of-type {
      min-width: 0;
      white-space: normal;
      overflow-wrap: anywhere;
    }
    .supportpreview, .supportmanual, .supportcopy {
      display: grid;
      min-width: 0; gap:12px;
    }

    .supporthash {
      display: grid;
      min-width: 0;
      gap: var(--sp-1);
    }
    .supporthash code { overflow-wrap: anywhere; }
    .supportpreview details { min-width: 0; }

    .supportprivacy { margin: 0 !important; }

    .device-inbox {
      display: flex;
      flex-direction: column;
    }
    .device-inbox-head {
      display: grid;
      grid-template-columns: minmax(180px, 1fr) auto;
      align-items: center;
      gap: var(--sp-4);
    }
    .device-inbox-search {
      width: 100%;
    }
    .device-inbox-tabs {
      display: flex;
      overflow-x: auto;
      scrollbar-width: thin;
    }
    .device-inbox-tabs button {
      flex: 0 0 auto;
    }
    .device-inbox-tabs button span { color: var(--hp-muted); margin-inline-start: 4px; }
    /* #44: discovery-filters section on the Available tab */
    .device-inbox-discovery {
      margin: 8px 0;
    }

    .device-inbox-discovery .srcrow { margin:8px 0; }
    .device-inbox-excluded { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .device-inbox-excluded > span { font-weight: 500; }
    .device-inbox-chips { display: flex; flex-wrap: wrap; gap: 4px; }

    .device-inbox-excluded input[type="text"] {
      flex: 1 1 140px;
    }
    .device-inbox-preview { margin:8px 0 4px; }
    .device-inbox-filters {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-4) var(--sp-6);
    }
    .device-inbox-filters label {
      display: inline-flex;
      align-items: center;
      cursor: pointer;
    }
    .device-inbox-space-filter { min-width: 0; max-width: 100%; flex-wrap: wrap; }
    .device-inbox-space-filter hp-settings-select { width:240px; max-width:100%; font:inherit; }
    /* #618: batch selection lives outside .device-inbox-filters. */
    .device-inbox-batch {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2) var(--sp-4);
      min-width: 0;
    }
    .device-inbox-select-all,
    .device-inbox-select {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
      cursor: pointer;
    }
    .device-inbox-batch-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      min-width: 0;
    }
    .device-inbox-selected { color: var(--hp-muted); }
    .device-inbox-results { display: grid; gap: var(--sp-3); min-width: 0; }
    .device-inbox-row {
      display: grid;
      grid-template-columns: 42px minmax(180px, 1fr) minmax(180px, auto);
      align-items: center;
      min-width: 0;
    }
    .device-inbox-row.has-select {
      grid-template-columns: 24px 42px minmax(180px, 1fr) minmax(180px, auto);
    }
    .device-inbox-select { justify-self: center; }
    .device-inbox-icon { justify-self:center; }
    .device-inbox-copy { min-width: 0; }
    .device-inbox-name { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-2); }

    .device-inbox-meta,
    .device-inbox-reason,
    .device-inbox-copy code {
      display: block;
      overflow-wrap: anywhere;
      white-space: normal;
    }
    .device-inbox-status { margin-inline-start: var(--sp-2); }
    .device-inbox-actions {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      flex-wrap: wrap;
    }
    .device-inbox-menu { position: relative; }

    .device-inbox-more { align-self: center; }
    @media (max-width: 680px) {
      .device-inbox-head { grid-template-columns: minmax(0, 1fr); }
      .device-inbox-head > button { justify-self: stretch; }
      .device-inbox-tabs {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        overflow-x: visible;
      }
      .device-inbox-tabs button {
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .device-inbox-row { grid-template-columns: 36px minmax(0, 1fr); }
      .device-inbox-row.has-select { grid-template-columns: 24px 36px minmax(0, 1fr); }
      .device-inbox-actions { grid-column: 1 / -1; justify-content: flex-start; }
    }
`.cssText + floatingSurfaceCss('.wallthick-dlg', '10px 12px')
  + editorImagePreviewCss('.imagepropertypreview img', 'property')
  + readingTextCss('hp-dialog.ui-dialog .dispsection', 'form-label', 'primary')
  + readingSeparatorCss('.dispsection'));
