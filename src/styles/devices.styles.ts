/** Device markers, shells, pulses and vacuum presentation (#266, split from styles.ts). */
import { css } from 'lit';

export const devicesStyles = css`
    /* Unified device activity: alarm, short event and continuous state all
       share this one renderer. No static rings are allowed. */
    .dev ha-icon {
      position: relative;
      z-index: 1;
    }
    .device-pulse {
      position: absolute;
      /* Measure travel from the face. The shell's padding is already
         included in the requested diameter, even at thumbnail scale. */
      inset: 0;
      border-radius: var(--hp-pulse-radius, 9999px);
      --wave-stroke: min(2px, var(--dev-size) * .08);
      --wave-radius: var(--hp-pulse-radius, calc(var(--dev-size) / 2));
      --wave-ease: cubic-bezier(.333333, 0, .666667, 1);
      --wave-reach: calc(var(--dev-size) * (var(--ripple-scale, 1.5) - 1) / 2);
      --wave-end: calc(var(--wave-stroke) / 2 - var(--wave-reach));
      --wave-start: max(var(--wave-end), var(--wave-stroke) / -2);
      /* A joined edge stops in the gap. The other edges keep travelling.
         Animate between constrained endpoints so the contour never gets cut. */
      --left-stop: calc(var(--wave-stroke) / 2 - var(--dev-size) * var(--hp-wave-left, 8));
      --right-stop: calc(var(--wave-stroke) / 2 - var(--dev-size) * var(--hp-wave-right, 8));
      --top-stop: calc(var(--wave-stroke) / 2 - var(--dev-size) * var(--hp-wave-top, 8));
      --bottom-stop: calc(var(--wave-stroke) / 2 - var(--dev-size) * var(--hp-wave-bottom, 8));
      --x0: max(var(--wave-start), var(--left-stop));
      --x1: max(var(--wave-end), var(--left-stop));
      --y0: max(var(--wave-start), var(--top-stop));
      --y1: max(var(--wave-end), var(--top-stop));
      pointer-events: none;
      z-index: 0;
    }
    /* At 1x the rim fits just inside the face. */
    .device-pulse.at-face { z-index: 3; }
    .device-pulse i {
      position: absolute;
      inset: 0;
      color: var(--ripple-color, var(--hp-accent));
      border-color: currentColor;
      opacity: 0;
    }
    .device-pulse svg {
      display: block; width: 100%; height: 100%; overflow: visible;
      fill: none; stroke: currentColor; stroke-width: var(--wave-stroke);
      animation-duration: inherit; animation-delay: inherit; animation-iteration-count: inherit;
    }
    .stage.projection-iso.mode-view[data-hp-3d-captions] .device-pulse svg { display: none; }
    /* A new activity or a retrigger replaces just the waves, keeping the
       fade and the geometry on the same timeline across ordinary updates. */
    .device-pulse rect {
      animation-duration: inherit; animation-delay: inherit; animation-iteration-count: inherit;
      animation-name: hp-wave-expand;
      animation-timing-function: linear;
    }
    /* Travel is independent of badge width and never scales the text. */
    @keyframes hp-wave-expand {
      from {
        x: var(--x0); y: var(--y0);
        width: calc(100% - var(--x0) - max(var(--wave-start), var(--right-stop)));
        height: calc(100% - var(--y0) - max(var(--wave-start), var(--bottom-stop)));
        rx: calc(var(--wave-radius) - var(--wave-start));
      }
      to {
        x: var(--x1); y: var(--y1);
        width: calc(100% - var(--x1) - max(var(--wave-end), var(--right-stop)));
        height: calc(100% - var(--y1) - max(var(--wave-end), var(--bottom-stop)));
        rx: calc(var(--wave-radius) - var(--wave-end));
      }
    }
    /* Fade out completely before each contour returns to the shell. */
    /* Match the 3D event envelope. The third beat must be visible at
       2.3 s even when a rapid retrigger lands between display frames. */
    @keyframes hp-pulse-short { 0%, 100% {opacity:0;} 32%, 64% {opacity:.72;} }
    @keyframes hp-pulse-short-b { 0%, 100% {opacity:0;} 32%, 64% {opacity:.72;} }
    @keyframes hp-pulse-continuous { 0%, 100% {opacity:0;} 50% {opacity:.72;} }
    @keyframes hp-pulse-alarm {
      0%, 100% { opacity: 0; }
      14% { opacity: .94; }
      40% { opacity: .68; }
      76% { opacity: .14; }
    }
    @keyframes hp-alarm-taper {
      from { stroke-width: var(--wave-stroke); }
      to { stroke-width: calc(var(--wave-stroke) * .4); }
    }
    /* Concentric corners: value badge radius (.39375d) plus shell inset. */
    .device-shell.with-values:is(.pos-top,.pos-bottom) {
      --hp-pulse-radius: calc(var(--dev-size) * .39375);
    }
    /* A witnessed edge: exactly three waves over the 3.3 s runtime window. */
    .device-pulse.short i {
      animation: hp-pulse-short 1.1s var(--wave-ease) 1 forwards;
    }
    .device-pulse.short i:nth-child(2) { animation-delay: 1.1s; }
    .device-pulse.short i:nth-child(3) { animation-delay: 2.2s; }
    .device-pulse.short.gen2 i { animation-name: hp-pulse-short-b; }
    .device-pulse.continuous i:first-child {
      animation: hp-pulse-continuous 3.6s var(--wave-ease) infinite;
    }
    /* Two staggered strokes, one beat every 1.2 s in a 2.4 s cycle. */
    .device-pulse.alarm {
      --wave-stroke: min(5px, var(--dev-size) * .105);
      --wave-start: calc(var(--wave-stroke) / -2);
    }
    .device-pulse.alarm i {
      color: #F0410C;
      animation: hp-pulse-alarm 2.4s var(--wave-ease) infinite;
    }
    .device-pulse.alarm i:nth-child(2) { animation-delay: 1.2s; }
    .device-pulse.alarm rect { animation-timing-function: cubic-bezier(.22, .55, .42, 1); }
    .device-pulse.alarm svg {
      animation-name: hp-alarm-taper;
      animation-timing-function: linear;
    }
    .activity-dot {
      position: absolute;
      right: 8%;
      bottom: 8%;
      width: 18%;
      height: 18%;
      min-width: 4px;
      min-height: 4px;
      border-radius: 50%;
      background: var(--ripple-color, var(--hp-accent));
      border: 1px solid color-mix(in srgb, var(--hp-bg) 82%, transparent);
      pointer-events: none;
      z-index: 3;
    }
    .dev.valonly {
      /* Saved coordinates remain the centre of a Text shell. The shell may
         expand, while the invisible anchor stays one core diameter wide. */
      width: var(--dev-size, var(--icon-size, 2.5cqw));
    }
    .dev.valonly .device-core {
      width: max-content;
      min-width: var(--dev-size, var(--icon-size, 2.5cqw));
      padding-inline: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.16);
      border-radius: calc(var(--dev-size, var(--icon-size, 2.5cqw)) / 2);
    }
    .dev .valtext {
      overflow: visible;
      font-size: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * var(--value-font-scale, .45));
      font-weight: 600;
      white-space: nowrap;
    }
    @media (prefers-reduced-motion: reduce) {
      .device-pulse { display: none; }
    }
    .dev .newdot {
      position: absolute;
      top: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * -0.12);
      right: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * -0.12);
      width: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.34);
      height: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.34);
      border-radius: 50%;
      background: #f0301f;
      border: 2px solid var(--card-background-color, var(--hp-bg));
      pointer-events: none;
      z-index: 3;
    }
    .dev .newdot.hiddendot { background: #9e9e9e; }
    .dev {
      position: absolute;
      /* The surface resolves compatibility icon_size units once. The shared
         face receives an effective base and only applies the per-device size. */
      --dev-size: calc(var(--device-base-size, 2.25cqw) * var(--dev-scale, 1));
      /* 101.5/80 is the package shell/core ratio, including its stroke. */
      --device-shell-size: calc(var(--dev-size) * 1.26875);
      --device-shell-inset: calc(var(--dev-size) * 0.134375);
      --device-shell-stroke-ratio: 0.01875;
      --device-shell-border-width: max(1px, calc(var(--dev-size) * var(--device-shell-stroke-ratio)));
      --device-core-bg: var(--card-background-color, #fff);
      --device-core-fg: var(--primary-text-color, #252525);
      --device-core-bg: light-dark(#fff, #252525);
      --device-core-fg: light-dark(#252525, #fff);
      --device-face-bg: var(--device-core-bg);
      --device-face-fg: var(--device-core-fg);
      --device-shell-base-stroke: light-dark(#BCBCBC, rgb(37 37 37 / 75%));
      --device-shell-stroke: var(--device-shell-base-stroke);
      --device-shell-shadow:
        0 calc(var(--dev-size) * .025) calc(var(--dev-size) * .05) rgb(37 40 45 / 12%),
        0 calc(var(--dev-size) * .1) calc(var(--dev-size) * .175)
          calc(var(--dev-size) * -.025) rgb(37 40 45 / 18%);
      --device-core-inset-shadow: 0 0 0 0 transparent;
      --device-ring-color: transparent;
      --device-ring-width: 0px;
      /* The saved point is the exact centre of the icon core. */
      width: var(--dev-size);
      height: var(--dev-size);
      margin: calc(var(--dev-size) / -2) 0 0 calc(var(--dev-size) / -2);
      border: 0;
      background: transparent;
      display: block;
      color: var(--device-core-fg);
      cursor: pointer;
      /* The visible shell and the 44px floor opt in separately. Keeping the
         transparent root inert lets painted faces from every marker stack
         above every invisible floor instead of inheriting DOM order (#564). */
      pointer-events: none;
      transition: opacity 0.2s;
      box-shadow: none;
      outline: none;
      z-index: auto;
    }
    .dev.theme-light {
      --device-core-bg: #fff;
      --device-core-fg: #000;
      --device-shell-base-stroke: #BCBCBC;
      --device-shell-stroke: var(--device-shell-base-stroke);
      --device-shell-shadow:
        0 calc(var(--dev-size) * .025) calc(var(--dev-size) * .05) rgb(37 40 45 / 12%),
        0 calc(var(--dev-size) * .1) calc(var(--dev-size) * .175)
          calc(var(--dev-size) * -.025) rgb(37 40 45 / 18%);
      --device-core-inset-shadow: 0 0 0 0 transparent;
    }
    .dev.theme-dark {
      --device-core-bg: #252525;
      --device-core-fg: #fff;
      --device-shell-base-stroke: rgb(37 37 37 / 75%);
      --device-shell-stroke: var(--device-shell-base-stroke);
      --device-shell-shadow:
        0 calc(var(--dev-size) * .025) calc(var(--dev-size) * .0375) rgb(37 40 45 / 12%),
        0 calc(var(--dev-size) * .1) calc(var(--dev-size) * .175)
          calc(var(--dev-size) * -.025) rgb(37 40 45 / 18%);
    }
    .dev::before {
      content: '';
      position: absolute;
      left: 50%;
      top: 50%;
      width: max(44px, var(--device-shell-size));
      height: max(44px, var(--device-shell-size));
      transform: translate(-50%, -50%);
      border-radius: 50%;
      pointer-events: auto;
      z-index: 1;
    }
    .device-shell {
      position: absolute;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      gap: calc(var(--dev-size) * 0.1);
      padding: 0;
      min-width: var(--dev-size);
      min-height: var(--dev-size);
      border: 0;
      background: transparent;
      box-shadow: none;
      transition: opacity .2s;
      pointer-events: none;
      /* All painted faces share one layer above all core-centred floors. */
      z-index: 2;
    }
    .device-shell-frame {
      position: absolute;
      z-index: 0;
      box-sizing: border-box;
      inset: calc(var(--device-shell-inset) / -1);
      border: var(--device-shell-border-width) solid var(--device-shell-stroke);
      /* A saturating radius is resolved from the final border box. Using a
         second fractional length here lets border-box and radius quantise on
         different sides of a device pixel at some zoom/DPR combinations. */
      border-radius: 9999px;
      background: transparent;
      box-shadow: var(--device-shell-shadow);
      /* no box-shadow here: cqw-sized, restarts on every container resize (#524) */
      /* these two are why the marker list keeps a per-item key under the
         space-level one (#525, #534): ghosts and live config sync shift
         positions inside one space — see plan.styles.ts for the full note */
      transition: border-color .15s, opacity .2s;
      pointer-events: auto;
      /* Normative production fallback: never add a per-marker backdrop blur. */
      backdrop-filter: none;
    }
    .device-shell:not(.with-values) {
      left: 0;
      top: 0;
    }
    /* #792: HA supplies the MDI glyph; the designer frame stays out of flow
       and never becomes a hit target or changes the core/badge geometry.
       These continuous segments pass through D32/56/96 -> 19/33/56, gap2/4/7. */
    .device-battery {
      --battery-frame: min(calc(var(--device-shell-size) * .59375),
        calc(var(--device-shell-size) * .583333333333 + .333333333333px),
        calc(var(--device-shell-size) * .575 + .8px));
      --battery-gap: max(calc(var(--device-shell-size) * .0625),
        min(calc(var(--device-shell-size) * .083333333333 - .666666666667px),
          calc(var(--device-shell-size) * .075 - .2px)));
      position: absolute;
      left: calc(100% + var(--device-shell-inset) + var(--battery-gap));
      top: 50%;
      transform: translateY(-50%);
      width: var(--battery-frame);
      height: var(--battery-frame);
      overflow: visible;
      pointer-events: none;
    }
    .device-maintenance, .device-attention {
      position:absolute; right:calc(100% + var(--device-shell-inset) + var(--device-shell-size) * .12);
      top:50%; transform:translateY(-50%); width:calc(var(--device-shell-size) * .55);
      height:calc(var(--device-shell-size) * .55); color:#F0A00C; pointer-events:none;
      filter:drop-shadow(0 1px 1px rgb(0 0 0 / 65%));
    }
    .device-attention[data-with-maintenance="yes"] { right:calc(100% + var(--device-shell-inset) + var(--device-shell-size) * .79); }
    .device-maintenance > ha-icon, .device-attention > ha-icon { --mdc-icon-size:calc(var(--device-shell-size) * .55);
      width:100%; height:100%; line-height:0; pointer-events:none; }
    .device-battery[data-state="normal"] { color: #1DC21D; }
    .device-battery[data-state="warning"] { color: #F0A00C; }
    .device-battery[data-state="low"] { color: #F0410C; }
    .device-battery[data-state="unknown"] { color: #707781; }
    .device-battery > ha-icon.device-battery-icon {
      /* Override the main device glyph's .55 sizing, not its geometry. */
      --mdc-icon-size: var(--battery-frame);
      --battery-shadow-x: calc(var(--battery-frame) * .024324324324 + .237837837844px);
      --battery-shadow-y: calc(var(--battery-frame) * .048648648649 + .875675675669px);
      --battery-shadow-blur: calc(var(--battery-frame) * .051351351351 + .324324324331px);
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 0;
      overflow: visible;
      pointer-events: none;
      filter: drop-shadow(var(--battery-shadow-x) var(--battery-shadow-y)
        var(--battery-shadow-blur) rgb(0 0 0 / 75%));
    }
    .device-shell:not(.with-values):not(.text-shell) .device-shell-frame {
      border-radius: 50%;
    }
    .device-shell.with-values.pos-right {
      left: 0;
      top: 50%;
      transform: translateY(-50%);
    }
    .device-shell.with-values.pos-left {
      right: 0;
      top: 50%;
      transform: translateY(-50%);
      flex-direction: row-reverse;
    }
    .device-shell.with-values.pos-bottom {
      left: 50%;
      top: 0;
      transform: translateX(-50%);
      flex-direction: column;
    }
    .device-shell.with-values.pos-top {
      left: 50%;
      bottom: 0;
      transform: translateX(-50%);
      flex-direction: column-reverse;
    }
    .dev.led-badge { pointer-events: none; }
    .dev.led-badge .device-core { visibility: hidden; }
    .device-core {
      position: relative;
      z-index: 1;
      box-sizing: border-box;
      flex: 0 0 auto;
      width: var(--dev-size);
      height: var(--dev-size);
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      background: var(--device-face-bg);
      color: var(--device-face-fg);
      box-shadow:
        var(--device-core-inset-shadow),
        0 0 0 var(--device-ring-width) var(--device-ring-color);
      line-height: 0;
      /* same rule as the shell: the ring is cqw-sized, so it applies at once (#524) */
      transition: background .15s, color .15s, opacity .2s;
      pointer-events: none;
    }
    .device-sections {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      justify-content: center;
      gap: calc(var(--dev-size) * .08);
      min-width: 0;
      pointer-events: none;
    }
    .device-shell.pos-top .device-sections,
    .device-shell.pos-bottom .device-sections {
      flex-direction: row;
    }
    .dev ha-icon {
      /* from --dev-size, NOT --icon-size: the per-device size multiplier must
         scale the GLYPH with its badge. Pinned to the base size, "make this
         icon bigger" grew an empty box around a default-size glyph (user
         report via the owner, 2026-07-29). */
      --mdc-icon-size: calc(var(--dev-size, var(--device-base-size, 2.25cqw)) * 0.55);
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 0;
    }
    .dev.on {
      --device-face-bg: #F0A00C;
      --device-face-fg: light-dark(#fff, #252525);
      --device-shell-stroke: #F0A00C;
    }
    .dev.theme-light.on { --device-face-fg: #fff; }
    .dev.theme-dark.on {
      --device-face-fg: #252525;
      --device-shell-stroke-ratio: .0375;
    }
    .dev.open {
      --device-face-bg: var(--hp-open);
      --device-face-fg: light-dark(#fff, #252525);
    }
    .dev.theme-light.open { --device-face-fg: #fff; }
    .dev.theme-dark.open { --device-face-fg: #252525; }
    .dev.lock-locked {
      --device-face-bg: #66D17A;
      --device-face-fg: light-dark(#fff, #252525);
      --device-shell-stroke: #66D17A;
    }
    .dev.theme-light.lock-locked { --device-face-fg: #fff; }
    .dev.theme-dark.lock-locked {
      --device-face-fg: #252525;
      --device-shell-stroke-ratio: .025;
    }
    .dev.lock-unlocked {
      --device-face-bg: #F0410C;
      --device-face-fg: light-dark(#fff, #252525);
      --device-shell-stroke: #F0410C;
    }
    .dev.theme-light.lock-unlocked { --device-face-fg: #fff; }
    .dev.theme-dark.lock-unlocked {
      --device-face-fg: #252525;
      --device-shell-stroke-ratio: .025;
    }
    /* Interaction wins ordinary state colours. Alarm keeps priority through
       the more-specific rule below. Unavailable has no visual hover. */
    :host([data-pointer-hover]) .dev:not(.unavail)[data-hp-device-hover],
    .stage.mode-devices .dev.sel:not(.unavail):not(.alarm):not(.ghost) {
      --device-face-bg: #0C82F0;
      --device-face-fg: light-dark(#fff, #252525);
      --device-shell-stroke: var(--device-shell-base-stroke);
    }
    :host([data-pointer-hover]) .dev.theme-light:not(.unavail)[data-hp-device-hover],
    .stage.mode-devices .dev.sel.theme-light:not(.unavail):not(.alarm):not(.ghost) { --device-face-fg: #fff; }
    :host([data-pointer-hover]) .dev.theme-dark:not(.unavail)[data-hp-device-hover],
    .stage.mode-devices .dev.sel.theme-dark:not(.unavail):not(.alarm):not(.ghost) { --device-face-fg: #252525; }
    :host([data-pointer-hover]) .dev[data-hp-device-hover],
    .dev:focus-visible { z-index: 5; }
    /* #813: the 2.5D View lays every marker on z-index 2 with a (0,4,0)
       selector (plan.styles.ts), which beat the (0,2,0) focus layer above and
       left a keyboard-focused marker under its neighbours. Focus repeats its
       layer at (0,5,0) for that View; the endpoint rules below have the same
       weight and come later, so a focused Zigbee endpoint stays on 8. */
    .stage.projection-iso.mode-view .dev:focus-visible { z-index: 5; }
    /* #464: only markers that terminate a currently rendered local Zigbee
       link rise above the topology overlay. The namespaced attribute is
       transient and owned by hp-zigbee-topology-overlay. */
    .dev[data-hp-zigbee-topology-endpoint] { z-index: 8; }
    /* A real CSS hover is more specific than the base endpoint selector.
       Repeat the endpoint contract at a still-higher specificity so the
       hovered source cannot fall back below the topology overlay. */
    :host([data-pointer-hover]) .dev[data-hp-zigbee-topology-endpoint][data-hp-device-hover] { z-index: 8; }
    /* #809: the 2.5D View puts every marker on z-index 2 with a (0,4,0)
       selector (plan.styles.ts), which beats the base endpoint rule and left
       the unhovered neighbour endpoint under the routes. Repeat the endpoint
       contract at (0,5,0) for that View. Narrowing the 2.5D rule with
       :not([data-hp-zigbee-topology-endpoint]) instead would raise it to
       (0,5,0) and beat the hovered non-endpoint's z-index 5. */
    .stage.projection-iso.mode-view .dev[data-hp-zigbee-topology-endpoint] {
      z-index: 8;
    }
    .dev.unavail:not(.led-badge) { --hp-device-offline-opacity: 0.35; opacity:var(--hp-device-offline-opacity); }
    .dev.led-badge.unavail .device-core > ha-icon,
    .dev.led-badge.unavail .device-core > .valtext,
    .dev.led-badge.unavail .value-badge-content {
      opacity: 0.35;
    }
    .dev.virtual .device-shell-frame {
      border-style: dashed;
    }
    /* "hide from plan" flag, shown only in the device editor with the
       "show hidden devices" toggle on (docs/FILTERING.md). BLUE, so a hidden
       device cannot be mistaken for an unavailable one (translucent dark) —
       and no live-state paint at all: a ghost is configuration, not status
       (owner's request). */
    .dev.ghost {
      opacity: 0.6;
      color: var(--hp-accent);
    }
    .dev.ghost .device-shell-frame {
      border-style: dashed;
      border-color: var(--hp-accent);
      box-shadow: none;
    }
    .dev.ghost .device-core {
      background: rgba(62, 166, 255, 0.22); /* fallback for old WebViews */
      background: color-mix(in srgb, var(--hp-accent) 30%, var(--card-background-color, #1c2530));
      color: var(--hp-accent);
    }
    /* HA-disabled is not a user hide: neutral grey + a power-off badge keeps
       the two ghosts distinguishable without relying on colour alone. */
    .dev.ghost.ha-disabled {
      opacity: 0.62;
      color: var(--secondary-text-color, #9aa0aa);
    }
    .dev.ghost.ha-disabled .device-shell-frame {
      border-color: var(--secondary-text-color, #9aa0aa);
    }
    .dev.ghost.ha-disabled .device-core {
      background: rgba(120, 124, 134, 0.2);
      background: color-mix(in srgb, var(--secondary-text-color, #9aa0aa) 24%, var(--card-background-color, #1c2530));
      color: var(--secondary-text-color, #9aa0aa);
    }
    .dev .habadge {
      position: absolute;
      right: -18%;
      bottom: -18%;
      display: grid;
      place-items: center;
      width: 46%;
      height: 46%;
      min-width: 12px;
      min-height: 12px;
      border-radius: 50%;
      background: var(--card-background-color, #242832);
      border: 1px solid currentColor;
    }
    .dev .habadge ha-icon { width: 72%; height: 72%; }
    .dev:focus-visible {
      --device-ring-color: #0C82F0;
      --device-ring-width: calc(var(--dev-size) * 0.0375);
    }
    .stage.mode-devices .dev.sel { --device-ring-width: 0px; }
    .dev:not(.on):not(.open):not(.alarm):not(.lock-locked):not(.lock-unlocked):not(.unavail):focus-visible:not(.mode-devices .sel) {
      --device-face-fg: #0C82F0;
    }
    /* Alert stays above focus, selection, hover and ordinary semantic paint. */
    .dev.alarm,
    :host([data-pointer-hover]) .dev.alarm[data-hp-device-hover],
    .dev.alarm:focus-visible {
      --device-face-bg: #F0410C;
      --device-face-fg: light-dark(#fff, #252525);
      --device-shell-stroke: #F0410C;
    }
    .dev.theme-light.alarm { --device-face-fg: #fff; }
    .dev.theme-dark.alarm {
      --device-face-fg: #252525;
      --device-shell-stroke-ratio: .025;
    }
    .dev .value-badge {
      position: relative;
      z-index: 2;
      box-sizing: border-box;
      width: max-content;
      min-width: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * .7875);
      height: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * .7875);
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: visible;
      background: var(--device-core-bg);
      border: 0;
      border-radius: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.39375);
      padding: 0 calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.14);
      font-size: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * var(--value-font-scale, .45));
      font-weight: 600;
      line-height: 1;
      color: var(--device-core-fg);
      white-space: nowrap;
      pointer-events: none;
    }
    .dev:not(.unavail) .value-badge.unavailable > .value-badge-content,
    .dev:not(.unavail) .value-badge.missing > .value-badge-content { opacity: 0.66; }
    /* LQI must escape the marker's opacity/transform context above room text.
       Existing hover and topology selectors keep their higher layers. */
    .dev:where(:has(.lqi)) { z-index: 2; }
    .dev .lqi {
      z-index: 3;
      position: absolute;
      top: calc(50% + var(--device-shell-size) / 2 + var(--dev-size) * .05);
      left: 50%;
      transform: translateX(-50%);
      margin-top: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.05);
      font-size: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.38);
      font-weight: 600;
      line-height: 1;
      text-shadow: 0 0 3px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.9);
      white-space: nowrap;
      pointer-events: none;
    }
    .dev .lqi.below-value-badge {
      margin-top: calc(var(--dev-size, var(--icon-size, 2.5cqw)) * 0.8875);
    }
    /* #162: the dock says the moving robot is drawn nowhere. Amber is not the
       only signal — the alert glyph carries the same meaning without colour,
       and the accessible name carries the exact reason. */
    .vacwarn {
      position: absolute;
      top: -12%;
      right: -12%;
      width: calc(var(--device-base-size, 2.25cqw) * 0.42);
      height: calc(var(--device-base-size, 2.25cqw) * 0.42);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      background: light-dark(#fff, #252525);
      border: 1px solid #E5A100;
      color: #E5A100;
      z-index: 7;
      pointer-events: none;
    }
    .vacwarn ha-icon {
      --mdc-icon-size: calc(var(--device-base-size, 2.25cqw) * 0.32);
      color: inherit;
    }
    /* live vacuum: a round puck, no badge plate, soft pulse (docs/VACUUM.md) */
    .vacpuck {
      position: absolute;
      /* the base badge, but round and 20% smaller — the owner's wording:
         «иконка похожа на иконку базы, только круглая и чуть меньше» */
      --puck-size: calc(var(--device-base-size, 2.25cqw) * 0.8);
      width: var(--puck-size);
      height: var(--puck-size);
      border-radius: 50%;
      transform: translate(-50%, -50%);
      --vac-core-bg: light-dark(#fff, #252525);
      --vac-core-fg: light-dark(#252525, #fff);
      background: var(--vac-core-bg);
      border: 1px solid #BCBCBC;
      box-shadow:
        0 1px 2px rgb(37 40 45 / 12%),
        0 4px 8px -1.07px rgb(37 40 45 / 18%);
      color: var(--vac-core-fg);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      z-index: 6;
      /* glide between sparse position updates; .jump disables it so the robot
         never appears to drive through walls after a data gap */
      transition: left 1.2s linear, top 1.2s linear;
      animation: vacpulse 2.2s ease-out infinite;
    }
    .vacpuck.theme-light { --vac-core-bg: #fff; --vac-core-fg: #252525; }
    .vacpuck.theme-dark { --vac-core-bg: #252525; --vac-core-fg: #fff; }
    .vacpuck.jump { transition: none; }
    .vacpuck.stale { opacity: 0.45; animation: none; }
    /* Keep the animated floor anchor for the SVG tip; WebGL owns ink and hit. */
    .vacpuck[data-hp-3d-native] { opacity: 0; animation: none; pointer-events: none; }
    .vacpuck ha-icon {
      --mdc-icon-size: calc(var(--puck-size) * 0.68);
      color: var(--vac-core-fg);
      /* same centering recipe as .dev ha-icon: without flex + line-height 0
         the glyph sits on its text baseline and appears to float around the
         circle (owner report 2026-07-31) */
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 0;
      width: var(--mdc-icon-size);
      height: var(--mdc-icon-size);
    }
    @keyframes vacpulse {
      0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--hp-accent) 45%, transparent); }
      70% { box-shadow: 0 0 0 12px transparent; }
      100% { box-shadow: 0 0 0 0 transparent; }
    }
    @media (prefers-reduced-motion: reduce) {
      .vacpuck { animation: none; }
    }
    .vactrail {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 5;
      overflow: visible;
    }
    .vactrail polyline,
    .vactrail line,
    .vactrail path {
      fill: none;
      stroke-linejoin: round;
      stroke-linecap: round;
      vector-effect: non-scaling-stroke;
    }
    .vactrail g.prev { opacity: 0.4; }
    .vactrail .core {
      stroke: var(--hp-vacuum-trail-color);
      stroke-opacity: var(--hp-vacuum-trail-opacity);
      stroke-width: 0.9;
    }
    .vactrail g.hybrid { opacity: var(--hp-vacuum-trail-opacity); }
    .vactrail g.hybrid .core { stroke-opacity: 1; }
    .vacuum-history-banner {
      position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:8;
      display:flex;align-items:center;gap:10px;max-width:calc(100% - 32px);box-sizing:border-box;
      padding:8px 12px;border:1px solid var(--divider-color);border-radius:10px;
      background:var(--card-background-color);color:var(--primary-text-color);font-size:13px;box-shadow:0 4px 18px #0003;
    }
    .vacuum-history-banner > ha-icon {--mdc-icon-size:20px;flex:none;color:var(--primary-color);}
    .vacuum-history-banner > span {min-width:0;overflow-wrap:anywhere;}
    .vacuum-history-banner > button {
      font:inherit;color:var(--primary-color);border:0;border-radius:6px;padding:6px 8px;
      background:transparent;cursor:pointer;transition:background 160ms;
    }
    :host([data-pointer-hover]) .vacuum-history-banner > button:hover {background:color-mix(in srgb,var(--primary-color) 12%,transparent);}
    .devicepreview-empty { margin:4px 0 14px; }
`;
