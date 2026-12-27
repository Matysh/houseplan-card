import { css } from 'lit';

export const editorZoomStyles = css`
  /* Only bottom panels absorb the stage readout. Keep the compact Properties
     selector out of View and on direct children: a descendant search here
     restyles the large plan SVG while a floor is being mounted (#2024). */
  .editor-secondary-host.open:not([data-submenu]) ~ .zoombadge,
  ha-card:not([data-hp-mode="view"]):has(> .hp-properties[data-compact]) > .stage > .zoombadge { display:none; }
  @keyframes hp-editor-badge-enter {
    from { opacity:0; translate:0 6px; }
  }
  @media (prefers-reduced-motion: no-preference) {
    .editor-secondary-host:is(.closed,[data-submenu]) ~ .zoombadge:not([hidden]) {
      animation:hp-editor-badge-enter var(--hpf-appear-duration,180ms) var(--hpf-appear-easing,ease-out);
    }
  }
  .editor-secondary, .hp-prop-head {
    --zoom-slot:58px;
    --zoom-motion:var(--hpf-disclosure-duration,220ms) var(--hpf-disclosure-easing,cubic-bezier(.2,0,.2,1));
  }
  .editor-zoom {
    flex: none;
    width: 0;
    height: 28px;
    position: relative;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
    white-space: nowrap;
    color: var(--primary-text-color);
    font-size: 13px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    line-height: 28px;
    text-align: center;
    text-indent: -8px;
    transition: width var(--zoom-motion),
                opacity var(--hpf-leave-duration,140ms) ease;
  }
  .editor-zoom::after {
    content: '';
    position: absolute;
    inset: 2px 6px 2px auto;
    width: 1px;
    background: var(--divider-color);
  }
  .editor-zoom[aria-hidden=false] { width:var(--zoom-slot); opacity:1; }
  .hp-prop-head .editor-zoom { margin-inline-end:-6px; }
  .hp-properties[data-hp=roof-properties][data-compact] .hp-prop-head {
    display:grid; grid-template-columns:auto minmax(0,1fr); gap:2px 6px;
  }
  .hp-properties[data-hp=roof-properties] .editor-zoom { grid-row:1 / 3; }
  @container (max-width: 380px) {
    .editor-secondary, .hp-prop-head { --zoom-slot:50px; }
    .editor-zoom { font-size:12px; }
  }
  @container (max-width: 349px) {
    .editor-secondary, .hp-prop-head { --zoom-slot:44px; }
    .editor-zoom { font-size:11px; text-indent:-5px; }
    .editor-zoom::after { right:4px; }
  }
  @media (prefers-reduced-motion: reduce) {
    .editor-secondary, .hp-prop-head { --zoom-motion:0s; }
    .editor-zoom { transition:none; }
  }
`;
