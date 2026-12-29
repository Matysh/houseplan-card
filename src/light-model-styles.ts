/** Lamps in the plan, the lamp block of the device dialog and the lamp pickers (#1778). */
import { css } from 'lit';
export const lightModelStyles = css`
  .light-representation { display:flex; flex-direction:column; gap:10px; }
  .light-representation .hpf-seg { width:100%; }
  .lm-card { display:grid; grid-template-columns:76px 1fr; gap:10px 14px; align-items:center; padding:12px; border-radius:12px;
    border:1px solid var(--divider-color); background:var(--secondary-background-color); }
  .lm-card img { width:76px; height:76px; object-fit:contain; border-radius:8px; background:#e9ebee; }
  .lm-text { display:flex; flex-direction:column; gap:4px; min-width:0; }
  .lm-text span, .lm-hidden small, .lm-list small { color:var(--secondary-text-color); font-size:12px; }
  .lm-actions { grid-column:1/-1; display:flex; flex-wrap:wrap; gap:6px; }
  .lm-hidden { display:flex; flex-wrap:wrap; align-items:center; gap:6px 8px; padding:4px 0; }
  .lm-hidden > span { flex:1 1 140px; display:flex; flex-direction:column; }
  .lm-hidden > ha-icon { color:var(--secondary-text-color); }
  .lm-picker { overflow-y:auto; max-height:min(72dvh,640px); overscroll-behavior:contain; }
  .lm-picker h4 { margin:14px 0 8px; font-weight:500; color:var(--secondary-text-color); }
  .lm-picker h4:first-child { margin-top:0; }
  .lm-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(132px,1fr)); gap:10px; }
  .lm-tile { display:flex; flex-direction:column; gap:4px; padding:10px; text-align:left; font:inherit; color:var(--primary-text-color);
    background:var(--secondary-background-color); border:1px solid var(--divider-color); border-radius:12px; cursor:pointer; }
  .lm-tile:is(:hover,:focus-visible,.on) { border-color:var(--primary-color); }
  .lm-tile.on { box-shadow:inset 0 0 0 1px var(--primary-color); }
  .lm-tile img { width:100%; height:84px; object-fit:contain; border-radius:8px; background:#e9ebee; }
  .lm-tile b { font-size:13px; font-weight:500; line-height:1.25; }
  .lm-tile span { font-size:11px; color:var(--secondary-text-color); }
  .lm-list { display:flex; flex-direction:column; gap:4px; overflow-y:auto; max-height:min(60dvh,520px); }
  .lm-list .btn { justify-content:flex-start; min-height:44px; text-align:left; }
  .lm-list .btn span { display:flex; flex-direction:column; }
  .lamp-shimmer { animation:lamp-beat 1.5s ease-in-out infinite; }
  .lamp-shimmer.unavailable { animation-duration:2.8s; }
  @keyframes lamp-beat { 0%,100% { opacity:.28; } 50% { opacity:.85; } }
  @media (prefers-reduced-motion: reduce) { .lamp-shimmer { animation:none; opacity:.7; } }
  [data-hp="lamp-model"].ghost { opacity:.45; }
  .lamp-frame-ink { fill:none; stroke:var(--primary-color,#03a9f4); }
  .lamp-frame-ink.knob { fill:#fff; }
  .lamp-height-plate { fill:var(--card-background-color,#1c1d21); fill-opacity:.92; stroke:var(--primary-color,#03a9f4); }
  .lamp-height { fill:var(--primary-text-color,#eee); }
  .dev.lamp-target { pointer-events:none; background:none; border:0; box-shadow:none; }
  .dev.lamp-target:focus-visible { outline:3px solid var(--primary-color,#03a9f4); outline-offset:3px; border-radius:50%; }
  .lamp-alert { position:absolute; z-index:3; display:grid; left:var(--hp-free-x,-50px); top:var(--hp-free-y,-50px); transform:translate(10%,-90%); place-items:center; width:22px; height:22px; border-radius:50%; pointer-events:none;
    color:#fff; border:1.5px solid #fff; box-shadow:0 1px 5px #0008; box-sizing:border-box; }
  .lamp-alert ha-icon { --mdc-icon-size:14px; width:14px; height:14px; display:flex; }
  .lamp-alert.alarm { background:#e02d20; }
  .lamp-alert.unavailable { background:#5f6b77; }
  .stage.projection-iso.mode-view[data-hp-free-camera] .lamp-alert[data-hp-world] { transform:translate(10%,-90%)!important; }
`;
