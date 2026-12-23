import { css, html, nothing, type TemplateResult } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';

export interface InspectorSample {
  id: string;
  name: string;
  color: string;
  texture?: string;
}

/** Only inspector fields opt into this surface. All edits still belong to the form. */
export interface InspectorPalette {
  owner: string;
  language?: string;
  colors(): readonly string[];
  selectionBounds?(): DOMRect | undefined;
  material?: {
    current: InspectorSample | null;
    choices: InspectorSample[];
    select(id: string): void;
  };
}

interface PaletteView {
  label: string;
  color: string;
  mixed: string;
  alphaOnly: boolean;
  catalog: boolean;
  hex: TemplateResult;
  fine: TemplateResult;
  opacity: TemplateResult;
  tab(catalog: boolean): void;
  pick(value: string): void;
  close(): void;
}

const basic = ['#ffffff','#e0e0e0','#b0bec5','#78909c','#546e7a','#455a64','#303038','#15161b',
  '#e57373','#f49c56','#e5bf61','#91b889','#55afa9','#5595cc','#8277ba','#c27f9c'];

const check = html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>`;
const sampleStyle = (sample: InspectorSample) => styleMap({
  backgroundColor: sample.color,
  backgroundImage: sample.texture ? `url("${sample.texture}")` : 'none',
});

export function renderInspectorPalette(palette: InspectorPalette, view: PaletteView): TemplateResult {
  const ru = palette.language === 'ru', material = palette.material;
  const applied = view.catalog ? material?.current : null;
  const color = (applied?.color ?? view.color).toUpperCase();
  const swatches = (label: string, colors: readonly string[]) => !colors.length ? nothing : html`
    <div class="palette-group">
      <div class="palette-note">${label}</div>
      <div class="palette-colors" role="group" aria-label=${label}>
        ${colors.map(value => {
          const selected = !view.mixed && !applied && value.toUpperCase() === color;
          return html`<button type="button" class="tone" aria-label=${value.toUpperCase()} title=${value.toUpperCase()}
            data-tone=${value} aria-pressed=${String(selected)} style=${styleMap({backgroundColor:value})}
            @click=${() => view.pick(value)}>${selected ? check : nothing}</button>`;
        })}
      </div>
    </div>`;
  return html`
    <div class="palette-heading">
      ${view.alphaOnly ? nothing : html`<span class="palette-preview" style=${applied ? sampleStyle(applied) : styleMap({backgroundColor:color})}></span>`}
      <div class="palette-title"><strong>${view.label}</strong>
        <span class="palette-note">${view.mixed || (applied ? applied.name + ' · ' + color : color)}</span>
      </div>
      <button type="button" class="palette-close" aria-label=${ru ? 'Закрыть' : 'Close'} @click=${view.close}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg>
      </button>
    </div>
    ${material ? html`<div class="palette-tabs" role="group" aria-label=${view.label}>
      <button type="button" data-mode="catalog" aria-pressed=${String(view.catalog)} @click=${() => view.tab(true)}>${ru ? 'Каталог' : 'Catalog'}</button>
      <button type="button" data-mode="color" aria-pressed=${String(!view.catalog)} @click=${() => view.tab(false)}>${ru ? 'Цвет' : 'Color'}</button>
    </div>` : nothing}
    ${view.catalog && material ? html`
      <div class="palette-tiles" ?data-three=${material.choices.length > 8} role="group" aria-label=${ru ? 'Материалы' : 'Materials'}>
        ${material.choices.map(sample => html`<button type="button" class="palette-tile" data-preset=${sample.id}
          aria-label=${sample.name} aria-pressed=${String(sample.id === applied?.id)}
          @click=${() => material.select(sample.id)}>
          <span class="palette-sample" style=${sampleStyle(sample)}>${sample.id === applied?.id ? check : nothing}</span>
          <span class="palette-caption">${sample.name}</span>
        </button>`)}
      </div>`
      : view.alphaOnly ? nothing : html`${view.hex}${swatches(ru ? 'Основные цвета' : 'Colors', basic)}`}
    ${view.alphaOnly ? nothing : swatches(ru ? 'Палитра проекта' : 'Project palette', palette.colors())}
    ${view.catalog ? nothing : html`
      ${view.opacity}
      ${view.alphaOnly ? nothing : html`<details class="palette-fine">
        <summary>${ru ? 'Точная настройка' : 'Fine adjustment'}</summary>
        <div>${view.fine}</div>
      </details>`}
    `}
  `;
}

export const inspectorPaletteStyles = css`
  .picker.inspector {
    --palette-line:var(--divider-color,#8884);
    --palette-accent:var(--primary-color,#ed9b12);
    --palette-muted:var(--secondary-text-color,#90929d);
    --palette-inset:var(--secondary-background-color,#8882);
    width: min(332px, calc(100vw - 20px));
    padding: 14px 16px 16px; gap: 14px;
    color:var(--primary-text-color,#ddd);
    background:var(--card-background-color,#24252c);
    border:1px solid var(--palette-line); border-radius:12px;
    font:14px/1.35 'Segoe UI',Arial,sans-serif;
    overscroll-behavior:contain; scrollbar-width:thin;
    box-shadow:0 10px 32px rgb(0 0 0 / 23%),0 2px 6px rgb(0 0 0 / 12%);
  }
  .inspector * { box-sizing:border-box; }
  .inspector button { cursor:pointer; padding:0; border:0; background:none; color:inherit; font:inherit; }
  .inspector :is(button,summary):focus-visible { outline:2px solid var(--palette-accent); outline-offset:3px; }
  .inspector svg { display:block; width:19px; height:19px; fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; }
  .palette-heading {
    position:sticky; top:-14px; z-index:2; margin:-14px -16px 0; padding:14px 16px 13px;
    background:var(--card-background-color,#24252c); display:flex; gap:11px; align-items:center; border-bottom:1px solid var(--palette-line); }
  .palette-title { display:grid; gap:2px; min-width:0; flex:1; }
  .palette-title strong { font-size:15px; font-weight:600; }
  .palette-note { font-size:12px; color:var(--palette-muted); font-variant-numeric:tabular-nums; }
  .palette-preview,.palette-sample,.tone { background-blend-mode:multiply; background-size:64px; box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--primary-text-color,#fff) 15%,transparent); }
  .palette-preview { display:block; width:42px; height:42px; border-radius:8px; flex:none; }
  .inspector .palette-close { width:32px; height:32px; display:grid; place-items:center; border-radius:6px; color:var(--palette-muted); }
  .inspector .palette-close:hover { background:var(--palette-inset); color:inherit; }
  .palette-tabs { display:flex; gap:3px; background:var(--palette-inset); border-radius:7px; padding:3px; }
  .palette-tabs button { flex:1; border-radius:5px; font-size:13px; font-weight:600; height:32px; color:var(--palette-muted); border:1px solid transparent; }
  .palette-tabs button:hover { color:inherit; }
  .palette-tabs [aria-pressed=true] { color:inherit; background:var(--card-background-color,#8883); border-color:var(--palette-line); }
  .palette-tiles { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:11px 9px; }
  .palette-tiles[data-three] { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .inspector .palette-tile { text-align:left; align-self:start; border-radius:6px; }
  .palette-sample { display:block; width:100%; height:46px; border-radius:6px; position:relative; }
  .palette-caption { display:block; margin-top:5px; line-height:1.25; color:var(--palette-muted); font-size:12px; text-wrap:balance; overflow-wrap:break-word; }
  .palette-tile:is(:hover,[aria-pressed=true]) .palette-caption { color:inherit; }
  .palette-group { display:grid; gap:9px; }
  .palette-colors { display:grid; grid-template-columns:repeat(8,minmax(0,1fr)); gap:8px; }
  .inspector .tone { aspect-ratio:1; border-radius:50%; position:relative; }
  .palette-tile:is(:hover,[aria-pressed=true]) .palette-sample,.tone:is(:hover,[aria-pressed=true]) {
    outline:2px solid var(--palette-accent); outline-offset:2px;
  }
  .palette-sample svg,.tone svg { position:absolute; color:white; background:#1b1c22cc; width:17px; height:17px; stroke-width:2.4; padding:1px; border-radius:50%; }
  .palette-sample svg { bottom:4px; right:4px; }
  .tone svg { inset:0; margin:auto; }
  .inspector > .control { grid-template-columns:auto minmax(0,1fr); align-items:center; gap:6px 12px; }
  .inspector > .control .error { grid-column:1/-1; }
  .inspector input[type=text] { text-transform:uppercase; }
  .inspector input:is([type=text],[type=number]) { min-height:34px; height:34px; border-radius:6px; font-size:14px; }
  .palette-fine { border-top:1px solid var(--palette-line); padding-top:11px; }
  .palette-fine summary { display:flex; align-items:center; gap:8px; min-height:24px; cursor:pointer; font-size:13px; font-weight:600; }
  .palette-fine summary::-webkit-details-marker { display:none; }
  .palette-fine summary::after { content:''; margin:0 5px 3px auto; width:6px; height:6px; border:solid var(--palette-muted); border-width:0 1.5px 1.5px 0; transform:rotate(45deg); }
  .palette-fine[open] summary::after { transform:rotate(225deg); margin-top:5px; }
  .palette-fine > div { display:grid; gap:7px; margin-top:9px; }
  .palette-fine .sv-field { height:110px; }
  .palette-fine input.hsv-range { height:28px; min-height:28px; }
`;
