import { html, nothing, svg, type TemplateResult } from 'lit';
import type { HouseplanMode } from '../../mode-transition';

// The agreed UI Lab drawings (#1947): one cutaway room, a subject per editor.

// A partition with an open door, its swing on the floor and dimension lines.
const plan = svg`
  <g fill="var(--hp-sketch-paper)">
    <path d="M91 120V62l8-4 124 62v58l-8 4-47-23.5v-47l-42-21v47z"/>
    <path d="M91 62l124 62 8-4m-8 4v58M126 90.5v47l8-4v-39"/>
    <path d="M126 137.5l-39 19.5V111l39-19.5zM87 111l-3-1.5 39-19.5 3 1.5M84 109.5v46l3 1.5"/>
    <path d="M92 133l6-3m-6 1v4"/>
  </g>
  <g stroke="var(--primary-color)" stroke-width="1.9">
    <path d="M87 157a58 29 0 0 0 81 1.5" stroke-dasharray="3 4"/>
    <path d="M91 62l124 62"/>
    <g fill="var(--hp-sketch-paper)">
      <circle cx="91" cy="62" r="4"/><circle cx="215" cy="124" r="4"/>
    </g>
  </g>
  <g stroke-width="1.15">
    <path d="M28 163l-18 9m150 57-18 9M160 229l18 9m114-75 18 9"/>
    <path d="M14 170l132 66m28 0 132-66"/>
    <path d="M14 165v10m132 56v10m28-10v10m132-76v10"/>
  </g>`;

// A pendant light, a thermostat and a motion sensor with their links.
const devices = svg`
  <g transform="matrix(1 -.5 0 1 54 88)" fill="var(--hp-sketch-paper)">
    <rect width="43" height="42" rx="5"/>
    <rect x="4" y="6" width="43" height="42" rx="5"/>
    <rect x="10" y="12" width="31" height="19" rx="2"/>
    <path d="M16 19v-2h6v4h-6v5h6m4-8 2-1v9M14 39h6m10 0h6m-3-3v6" stroke-width="1.8"/>
    <circle cx="34" cy="18" r="1.6"/>
  </g>
  <g transform="matrix(1 .5 0 1 212 63)" fill="var(--hp-sketch-paper)">
    <rect x="5" y="-4" width="30" height="34" rx="7"/>
    <rect width="30" height="34" rx="7"/>
    <circle cx="15" cy="15" r="9"/><path d="M10 15a5 5 0 0 1 5-5m-2 17h4"/>
  </g>
  <g stroke="var(--primary-color)" stroke-width="1.8">
    <path stroke-dasharray="3 5" d="M78 124v25l82 41 69-34.5V126M160 190v-21"/>
    <ellipse cx="160" cy="149" rx="41" ry="20.5" fill="var(--primary-color)" fill-opacity=".12" stroke-dasharray="4 5"/>
    <path d="M202 106q10 10 24 11m-31-3q13 13 30 14m-15-30q7 7 15 8"/>
    <circle cx="160" cy="190" r="4" fill="var(--hp-sketch-paper)"/>
  </g>
  <g fill="var(--hp-sketch-paper)">
    <path d="M149 27v5a11 4 0 0 0 22 0v-5M160 36v27"/>
    <ellipse cx="160" cy="27" rx="11" ry="4"/>
    <path d="M154 71v-8a6 2 0 0 1 12 0v8"/>
    <path d="M126 98c3-17 17-30 34-30s31 13 34 30"/>
    <ellipse cx="160" cy="98" rx="34" ry="10"/>
    <path d="M137 86q5-8 13-11" opacity=".55"/>
    <path d="M150 98q0-2 10-2t10 2a10 10 0 0 1-20 0z" stroke="var(--primary-color)" stroke-width="2"/>
  </g>
  <path d="M160 116v12m-14-15-6 10m34-10 6 10m-47-14-8 6m62-6 8 6" stroke="var(--primary-color)" stroke-width="2.2"/>`;

// A sofa in a selection frame, a table and a plant by the window.
const decor = svg`
  <g transform="matrix(1 -.5 0 1 57 88)">
    <path d="M0 0h72v35H0zM4 3h64v29H4zM34 3v29M38 3v29M-3 35h78v3H-3z"/>
    <path opacity=".5" d="M11 19l9-10m-6 15 6-7m29 7 11-13"/>
  </g>
  <g stroke="var(--primary-color)" stroke-width="1.85">
    <path d="M98 147l68-34 102 51-68 34z" stroke-dasharray="4 5"/>
    <path d="M94 143h8v8h-8zM264 160h8v8h-8zM196 194h8v8h-8z" fill="var(--hp-sketch-paper)"/>
  </g>
  <g fill="var(--hp-sketch-paper)">
    <path d="M147 113v-21l14-7 99 49.5v21l-33 16.5-80-40z"/>
    <path d="M147 92l99 49.5 14-7M246 141.5v20M196 117v18"/>
    <path d="M126 124l30-15 87 43.5-30 15v11L126 135z"/>
    <path d="M126 124l87 43.5m-44-22 30-15M169 145.5v11"/>
    <path d="M123 119v15l10 5 31-15v-15l-10-5zM123 119l10 5 31-15m-31 15v15"/>
    <path d="M210 162.5v15l10 5 40-20v-15l-10-5zM210 162.5l10 5 40-20m-40 20v15"/>
    <path d="M118 158v12m33-7v12m9-16v11"/>
    <ellipse cx="139" cy="155" rx="23" ry="11.5"/>
    <path d="M67 143l3 15q10 6 20 0l3-15"/>
    <ellipse cx="80" cy="143" rx="13" ry="5"/>
    <path d="M80 143q0-22-17-24 0 14 17 20m0 4q0-21 19-25-3 17-19 21m0-7q-10-17 1-27 10 13-1 27"/>
  </g>`;

// Fresh paint on the wall, a roller, a paint can and a fan of swatches.
const paint = svg`
  <g transform="matrix(1 -.5 0 1 35 88.5)">
    <path d="M0 0h89v31H48v28H0z" fill="var(--primary-color)" fill-opacity=".29" stroke="none"/>
    <path d="M48 59V31h41" stroke="var(--primary-color)" stroke-width="1.85"/>
    <g fill="var(--hp-sketch-paper)">
      <path d="M92 30h7v17L71 53v12" fill="none" stroke-width="2"/>
      <rect x="47" y="22" width="46" height="16" rx="4" stroke="var(--primary-color)" stroke-width="2"/>
      <path d="M51 23v14m37-14v14M67 64h8v24a4 4 0 0 1-8 0z"/>
      <path d="M71 83v3"/>
    </g>
  </g>
  <g fill="var(--hp-sketch-paper)" transform="translate(-6 3)">
    <path d="M129 124v36a25 11 0 0 0 50 0v-36"/>
    <ellipse cx="154" cy="124" rx="25" ry="11"/>
    <ellipse cx="154" cy="124" rx="20" ry="7.5" fill="var(--primary-color)" fill-opacity=".32" stroke="var(--primary-color)"/>
    <path d="M129 134a25 20 0 0 0 50 0" fill="none"/>
    <path d="M147 135v8a3 3 0 0 0 6 0v-8m3 0v4" stroke="var(--primary-color)" stroke-width="2"/>
    <g transform="matrix(1 .5 -1 .5 253 135)">
      <g transform="rotate(-52 10 54)"><rect width="20" height="64" rx="2"/><path d="M0 17h20M0 34h20"/></g>
      <g transform="rotate(-26 10 54)"><rect width="20" height="64" rx="2"/><path d="M0 17h20M0 34h20"/></g>
      <rect width="20" height="64" rx="2"/>
      <path d="M0 0h20v17H0z" fill="var(--primary-color)" fill-opacity=".38" stroke="var(--primary-color)"/>
      <path d="M0 34h20M0 48h20"/><circle cx="10" cy="56" r="2.5"/>
    </g>
  </g>`;

const scenes = { plan, devices, decor, paint };

/** Purely decorative: hidden from assistive technology and transparent to the pointer. */
export function emptySketch(mode: HouseplanMode | 'paint'): TemplateResult | typeof nothing {
  if (mode === 'view') return nothing;
  return html`<div class="hp-prop-sketch" aria-hidden="true" data-editor=${mode}>
    <svg focusable="false" viewBox="0 0 320 268" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linejoin="round" stroke-linecap="round">
      <g opacity=".36" stroke-width=".85">
        <path d="M8 143l172 86m-172-64 148 74M30 132l172 86M52 121l172 86M74 110l172 86M96 99l172 86M118 88l172 86M140 77l172 86
          M8 165l172-86M30 176l172-86M52 187l172-86M74 198l172-86M96 209l172-86M118 220l172-86M140 231l172-86M162 242l150-75"/>
        <path stroke-dasharray="3 5" d="M160 4v77M12 86l148-74 148 74M28 66v110m264-110v110M160 222v38"/>
      </g>
      <path d="M28 151V85l132-66 132 66v66L160 85z" fill="var(--hp-sketch-paper)" stroke="none"/>
      <path d="M28 151V85l132-66 132 66v66l-132 66z" fill="currentColor" fill-opacity=".034"/>
      <path d="M28 151l132-66 132 66M160 19v66M28 85l7 3.5L160 26l125 62.5 7-3.5M35 88.5v59M285 88.5v59M28 151v7l132 66 132-66v-7M160 217v7"/>
      ${scenes[mode]}
      <path d="M201 200l26 11-11 3-4 12z" fill="var(--hp-sketch-paper)" stroke="var(--primary-color)" stroke-width="2"/>
    </svg>
  </div>`;
}
