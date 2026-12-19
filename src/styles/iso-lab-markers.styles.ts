/** #1451: solid Flat markers inside a translucent shell with a floor shadow. */
import { css } from 'lit';

export const isoLabMarkersStyles = css`
  .stage.projection-iso.mode-view:is([data-hp-free-camera],[data-hp-measure-captions]) [data-hp-world] {
    left:var(--hp-free-x)!important;top:var(--hp-free-y)!important;
    transform:translate(-50%,-50%) scale(var(--hp-free-scale,1))!important;
    --hp-iso-marker-plane:matrix(1,0,0,1,0,0);--hp-iso-room-plane:matrix(1,0,0,1,0,0);
    --hp-iso-content-turn:0deg;--hp-iso-marker-hit-plane:matrix(1,0,0,1,0,0);
    --hp-iso-room-hit-plane:matrix(1,0,0,1,0,0);
  }
  .stage.projection-iso.mode-view[data-hp-free-camera] [data-hp-free-hidden]:not(.roomlabel) {visibility:hidden!important;pointer-events:none!important;}
  .stage.projection-iso.mode-view[data-hp-3d-captions] [data-hp-caption-ink],
  .stage.projection-iso.mode-view[data-hp-3d-captions] .device-pulse {opacity:0!important;}
  /* Keep the activity clock for caption refreshes without laying out hidden
     2D ripples underneath the WebGL view. */
  @keyframes hp-3d-clock { from {opacity:0;} to {opacity:0;} }
  @keyframes hp-3d-event-clock { from {opacity:0;} to {opacity:0;} }
  @keyframes hp-3d-event-clock-b { from {opacity:0;} to {opacity:0;} }
  .stage.projection-iso.mode-view[data-hp-3d-captions] .device-pulse i:first-child {animation-name:hp-3d-clock;}
  .stage.projection-iso.mode-view[data-hp-3d-captions] .device-pulse.short i:first-child {animation:hp-3d-event-clock 3.3s linear forwards;}
  .stage.projection-iso.mode-view[data-hp-3d-captions] .device-pulse.short.gen2 i:first-child {animation-name:hp-3d-event-clock-b;}
  .stage.projection-iso.mode-view[data-hp-3d-captions] .device-pulse i:nth-child(n+2) {animation:none;}
  .stage.projection-iso.mode-view[data-hp-3d-room-captions] .roomlabel[data-hp-world] {
    left:var(--hp-free-x)!important;top:var(--hp-free-y)!important;
    transform:translate(-50%,-50%) var(--hp-room-world-plane)!important;
  }
  .stage.projection-iso.mode-view[data-hp-3d-room-captions] .roomlabel[data-hp-world]::before {
    transform:translate(-50%,-50%) var(--hp-room-world-hit-plane, matrix(1,0,0,1,0,0));
  }
  .stage.projection-iso.mode-view[data-hp-3d-room-captions] .roomlabel [data-hp-caption-ink] {opacity:0!important;}
  /* The keyboard can still fit a room whose name is behind a wall. Disable
     both independent child actions and the pseudo-element touch target. */
  .stage.projection-iso.mode-view[data-hp-3d-room-captions] .roomlabel[data-hp-free-hidden],
  .stage.projection-iso.mode-view[data-hp-3d-room-captions] .roomlabel[data-hp-free-hidden]::before,
  .stage.projection-iso.mode-view[data-hp-3d-room-captions] .roomlabel[data-hp-free-hidden] * {pointer-events:none!important;}
  /* The painted section continues to own room hits during camera motion.
     The room's transparent DOM targets are refreshed on the settle frame. */
  .stage.projection-iso.mode-view[data-hp-3d-overlay-motion] .roomlabel:not(:focus-within),
  .stage.projection-iso.mode-view[data-hp-3d-overlay-motion] .roomlabel:not(:focus-within)::before,
  .stage.projection-iso.mode-view[data-hp-3d-overlay-motion] .roomlabel:not(:focus-within) * {pointer-events:none!important;}
  .stage.projection-iso.mode-view[data-hp-free-camera] :is(.vactrail[data-hp-iso-perspective-floor],[data-hp-3d-led-plane]) {
    transform:var(--hp-plan-3d-svg-plane, none)!important;
    transform-origin:0 0!important;
  }
  .stage.projection-iso.mode-view[data-hp-free-camera] .vactrail[data-hp-iso-perspective-floor] {
    clip-path:var(--hp-plan-3d-vacuum-clip, inset(50%));
  }
  .stage.projection-iso.mode-view[data-hp-free-camera] [data-hp-3d-led-plane] {visibility:visible;}
  .stage.projection-iso.mode-view[data-hp-free-camera] .zoombadge,
  .stage.projection-iso.mode-view[data-hp-free-camera] .iso-scene-surface,
  .stage.projection-iso.mode-view[data-hp-3d-captions] .oplock .iso-marker-glass {visibility:hidden;pointer-events:none;}
  .stage.projection-iso.mode-view[data-hp-free-camera] .homearrow:not([data-hp-3d-home]) {display:none;}
  .stage.projection-iso.mode-view [data-hp-3d-home][hidden] {display:none;}
  .stage.projection-iso.mode-view[data-hp-3d-captions] .roomlabel *,
  .stage.projection-iso.mode-view[data-hp-3d-captions] .dev .lqi,
  .stage.projection-iso.mode-view[data-hp-3d-captions] .dev .device-battery-icon {text-shadow:none!important;filter:none!important;rotate:0deg!important;}
  /* Keep the name centred on its saved anchor. Its metrics and Area action
     share the same scene plane; the invisible touch floor stays screen-sized. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel {
    transform: translate(-50%, -50%) var(--hp-iso-room-plane);
    transform-origin: 50% 50%;
    --hp-iso-edge-unit-x: var(--hp-iso-room-edge-x);
    --hp-iso-edge-unit-y: var(--hp-iso-room-edge-y);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel::before {
    transform: translate(-50%, -50%) var(--hp-iso-room-hit-plane);
  }
  /* Raised labels share the live camera with their floor shadows.
     Their text and Area link stay readable above masonry. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-room-label-plane {
    position: absolute; inset: 0; pointer-events: none; z-index: 0;
  }
  /* A shallow glyph edge in the inverse camera direction. Text paints its
     slices directly so the browser need not composite a filter per caption. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel .rlname,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel .rlmetrics,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .lqi,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-battery-icon {
    --hp-glyph-depth: .15em;
    --hp-glyph-x: calc(var(--hp-glyph-depth) * var(--hp-iso-edge-unit-x) / .22);
    --hp-glyph-y: calc(var(--hp-glyph-depth) * var(--hp-iso-edge-unit-y) / .22);
    --hp-glyph-side: #808080;
    text-shadow:
      calc(var(--hp-glyph-x) * .125) calc(var(--hp-glyph-y) * .125) var(--hp-glyph-side),
      calc(var(--hp-glyph-x) * .25) calc(var(--hp-glyph-y) * .25) var(--hp-glyph-side),
      calc(var(--hp-glyph-x) * .375) calc(var(--hp-glyph-y) * .375) var(--hp-glyph-side),
      calc(var(--hp-glyph-x) * .5) calc(var(--hp-glyph-y) * .5) var(--hp-glyph-side),
      calc(var(--hp-glyph-x) * .625) calc(var(--hp-glyph-y) * .625) var(--hp-glyph-side),
      calc(var(--hp-glyph-x) * .75) calc(var(--hp-glyph-y) * .75) var(--hp-glyph-side),
      calc(var(--hp-glyph-x) * .875) calc(var(--hp-glyph-y) * .875) var(--hp-glyph-side),
      var(--hp-glyph-x) var(--hp-glyph-y) var(--hp-glyph-side);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel ha-icon,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-battery-icon {
    filter: drop-shadow(var(--hp-glyph-x) var(--hp-glyph-y) 0 var(--hp-glyph-side));
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .lqi,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-battery-icon {
    --hp-glyph-side: color-mix(in srgb, currentColor 65%, #30343a);
    --hp-iso-edge-unit-x: var(--hp-iso-room-edge-x);
    --hp-iso-edge-unit-y: var(--hp-iso-room-edge-y);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-battery-icon {
    --hp-glyph-depth: calc(var(--battery-frame) * .15);
  }
  /* Read glyphs along the same axes as room labels.
     Value capsules below turn with their content.
     Independent rotate also preserves a device icon's configured angle. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-core > ha-icon,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-battery-icon,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock-core > ha-icon {
    rotate: var(--hp-iso-content-turn);
  }
  /* The value and its solid capsule share one reading plane. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-core:has(> .valtext),
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .value-badge {
    rotate: var(--hp-iso-content-turn);
    transform-origin: center;
    --hp-iso-rim-x: calc(var(--hp-iso-d) * var(--hp-iso-room-edge-x) * 1.090909091);
    --hp-iso-rim-y: calc(var(--hp-iso-d) * var(--hp-iso-room-edge-y) * 1.090909091);
    --hp-iso-edge-unit-x: var(--hp-iso-room-edge-x);
    --hp-iso-edge-unit-y: var(--hp-iso-room-edge-y);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-shell {
    translate: calc(var(--dev-size) * var(--hp-value-shift-x, 0)) calc(var(--dev-size) * var(--hp-value-shift-y, 0));
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .lqi {
    /* Keep the centring translation outside the glyph's local rotation. */
    transform: translateX(-50%) rotate(var(--hp-iso-content-turn));
  }
  :host([data-pointer-hover]) .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-room-label-plane:hover,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-room-label-plane:focus-within {
    mask-image: none;
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock {
    margin: 0;
    transform: translate(-50%, -50%) var(--hp-iso-marker-plane);
    transform-origin: 50% 50%;
    --hp-iso-d: var(--dev-size, var(--oplock-core-size));
    --hp-iso-edge-x: calc(var(--hp-iso-d) * var(--hp-iso-edge-unit-x));
    --hp-iso-edge-y: calc(var(--hp-iso-d) * var(--hp-iso-edge-unit-y));
    --hp-iso-rim-x: calc(var(--hp-iso-edge-x) * 1.090909091);
    --hp-iso-rim-y: calc(var(--hp-iso-edge-y) * 1.090909091);
    --hp-iso-side: #808080;
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev::before,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock::before {
    transform: translate(-50%, -50%) var(--hp-iso-marker-hit-plane);
  }
  /* Preserve the Flat face's local anchor: the shared contact contour uses
     those same metrics. Separately centring a text pill offsets its glass. */
  /* The 0.24 D body straddles the saved anchor. A solid top and one continuous
     side convey thickness without a gradient or a second disc underneath. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .device-core,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .value-badge,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock-core {
    translate: calc(var(--hp-iso-rim-x) * -.5) calc(var(--hp-iso-rim-y) * -.5);
    background-image: none;
    box-shadow:
      var(--device-core-inset-shadow, var(--oplock-core-shadow, 0 0 0 transparent)),
      0 0 0 var(--device-ring-width, 0px) var(--device-ring-color, transparent),
      calc(var(--hp-iso-rim-x) * .1) calc(var(--hp-iso-rim-y) * .1) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .2) calc(var(--hp-iso-rim-y) * .2) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .3) calc(var(--hp-iso-rim-y) * .3) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .4) calc(var(--hp-iso-rim-y) * .4) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .5) calc(var(--hp-iso-rim-y) * .5) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .6) calc(var(--hp-iso-rim-y) * .6) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .7) calc(var(--hp-iso-rim-y) * .7) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .8) calc(var(--hp-iso-rim-y) * .8) 0 var(--hp-iso-side),
      calc(var(--hp-iso-rim-x) * .9) calc(var(--hp-iso-rim-y) * .9) 0 var(--hp-iso-side),
      var(--hp-iso-rim-x) var(--hp-iso-rim-y) 0 var(--hp-iso-side);
    filter: none;
  }
  /* UI Lab: the root is the device's top plane, aligned with the wall cut. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-core,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .value-badge,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock-core {
    translate: none;
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock {
    --hp-iso-d: var(--oplock-core-size);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .value-badge {
    --hp-iso-side: #808080;
  }
  /* Order the whole badge (cap and side) against its own core, without
     changing their anchors or the shared glass's rear/front layers. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .pos-right .value-badge {
    z-index: var(--hp-iso-badge-right-layer, 2);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .pos-left .value-badge {
    z-index: var(--hp-iso-badge-left-layer, 2);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .pos-top .value-badge {
    z-index: var(--hp-iso-badge-top-layer, 2);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .pos-bottom .value-badge {
    z-index: var(--hp-iso-badge-bottom-layer, 2);
  }
  /* The native contact renderer paints the envelope of the entire body.
     Hide only the old flat ring, not its canonical measurement or hit area. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev[data-hp="device"][data-hp-iso-body-outline] .device-shell-frame {
    opacity: 0;
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock-shell {
    border-color: transparent; z-index: 2;
  }
  /* The upper glass rim shares the cap's plane; the near side veils its edge. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .device-contact-ink { z-index: auto; }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-marker-glass {
    position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible;
    fill: none; stroke: none;
    pointer-events: none;
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-marker-glass * { pointer-events: none; }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-marker-glass.rear { z-index: 0; }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-marker-glass.front { z-index: 3; }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-back { fill: rgb(239 249 253 / 12%); }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-front { fill: rgb(245 251 255 / 30%); }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-rim {
    fill: none; stroke-width: var(--device-shell-border-width, var(--oplock-stroke-width));
    stroke-linecap: butt; stroke-linejoin: round; vector-effect: non-scaling-stroke;
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-rim.upper {
    stroke: color-mix(in srgb, var(--device-shell-stroke, var(--oplock-shell-stroke)) 52%, rgb(255 255 255 / 65%));
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-rim.lower {
    stroke: color-mix(in srgb, var(--device-shell-stroke, var(--oplock-shell-stroke)) 28%, transparent);
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-marker-glass.virtual .glass-rim {
    stroke: color-mix(in srgb, var(--device-shell-stroke) 50%, rgb(90 112 126 / 72%));
    stroke-width: calc(var(--device-shell-border-width) * 1.3);
    stroke-linecap: butt;
  }
  /* Flat's near-surface shadows otherwise double up with the new floor shadow,
     especially at wall contacts. Keep their outlines, remove only the shadow. */
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .device-shell-frame,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock-shell { box-shadow: none; }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .device-contact-contour { filter: none; }
  /* The group glass owns its own surface/depth masks. A core-sized body mask
     on .dev would crop every shared contour painted outside that core. */
  .stage.projection-iso.mode-view .device-occlusion-body {
    position: absolute; inset: 0;
  }
  .stage.projection-iso.mode-view .dev[data-hp-device-occlusion] .device-occlusion-body {
    mask: var(--hp-device-wall-mask); mask-clip: no-clip;
  }
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] [data-hp-iso-occluded] {
    opacity: .3;
  }
  :host([data-pointer-hover]) .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev:not(.unavail)[data-hp-device-hover],
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev:not(.unavail):focus-visible,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock:focus-visible {
    opacity: 1;
    z-index: 5;
  }
  :host([data-pointer-hover]) .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev[data-hp-zigbee-topology-endpoint][data-hp-device-hover],
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev[data-hp-zigbee-topology-endpoint]:focus-visible,
  .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev[data-hp-zigbee-topology-endpoint] {
    z-index: 8;
  }
  @media (forced-colors: active) {
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel .rlname,
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel .rlmetrics,
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .lqi,
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .roomlabel ha-icon,
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .dev .device-battery-icon { filter: none; text-shadow: none; }
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .iso-floor-shadow-plane { display: none; }
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .device-core,
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .value-badge,
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .oplock-core { box-shadow: none; background-image: none; translate: none; }
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-front,
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-back { fill: none; }
    .stage.projection-iso.mode-view[data-hp-iso-floor-markers] .glass-rim { stroke: CanvasText; }
  }
`;
