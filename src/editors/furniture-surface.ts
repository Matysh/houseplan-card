import { LitElement, css, html, nothing } from 'lit';
import { styleMap } from 'lit/directives/style-map.js';
import type { ColorPickerLabels, HpColorOpacity } from '../hp-color-opacity';
import type { InspectorPalette, InspectorSample } from '../inspector-palette';
import {
  catalogChoices,
  resolveSurface,
  tilePng,
  type SurfaceSlot,
  type SurfaceMaps,
  type FurniturePattern,
} from '../furniture-patterns';

/** One material row shared by the inspector and both furniture dialogs. */
export class HpFurnitureSurface extends LitElement {
  static properties = {
    inspector: { attribute: false },
    finishSlot: { attribute: false },
    maps: { attribute: false },
    label: { type: String },
    lang: { type: String },
    pickerLabels: { attribute: false },
    disabled: { type: Boolean },
    expanded: { state: true },
  };
  declare inspector?: InspectorPalette;
  declare finishSlot: SurfaceSlot;
  declare maps: SurfaceMaps;
  declare label: string;
  declare lang: string;
  declare pickerLabels: ColorPickerLabels;
  declare disabled: boolean;
  declare expanded: boolean;
  constructor() {
    super();
    this.maps = {};
    this.expanded = false;
  }
  static styles = css`
    :host {
      display: block;
      width: 100%;
      font: inherit;
      color: inherit;
      --edge: var(--divider-color, #8884);
      --ink2: var(--secondary-text-color, #90929d);
      --accent: var(--primary-color, #ce943c);
    }
    * {
      box-sizing: border-box;
    }
    button {
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    button:disabled {
      opacity: 0.55;
      cursor: default;
    }
    .row {
      display: flex;
      width: 100%;
      align-items: center;
      gap: 12px;
      padding: 10px 12px;
      border: 1px solid var(--edge);
      border-radius: 9px;
      background: var(--secondary-background-color, transparent);
      text-align: left;
      min-height: 48px;
    }
    .row[aria-expanded='true'] {
      border-radius: 9px 9px 0 0;
    }
    .part {
      font-weight: 600;
      flex: 1;
      min-width: 0;
    }
    .read {
      font-size: 0.87em;
      color: var(--ink2);
      max-width: 49%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .chevron {
      width: 7px;
      height: 7px;
      border: solid var(--ink2);
      border-width: 0 1.5px 1.5px 0;
      transform: rotate(45deg);
      margin: 0 3px 4px 2px;
    }
    .row[aria-expanded='true'] .chevron {
      transform: rotate(225deg);
      margin-top: 5px;
    }
    .chip {
      flex: none;
      width: 26px;
      height: 26px;
      border-radius: 6px;
      box-shadow: inset 0 0 0 1px #0002;
      background-blend-mode: multiply;
      background-size: 48px;
    }
    :host([compact]) .row {
      min-height: 36px;
      padding: 5px 10px;
      gap: 9px;
      border-radius: 6px;
    }
    @media (max-height: 835px) {
      :host([compact]) .row { min-height: var(--hp-material-row-height,32px); padding-block: 3px; }
    }
    :host([compact]) .row:hover { border-color:var(--ink2); }
    :host([compact]) .row[aria-expanded='true'] { border-color:var(--accent); border-radius:6px; }
    :host([compact]) .row[aria-expanded='true'] .chevron { border-color:var(--accent); transform:rotate(135deg); margin:0 1px 0 4px; }
    :host([compact]) .part { font-size: 13px; font-weight: 500; }
    :host([compact]) .read { font-variant-numeric: tabular-nums; }
    :host([compact]) .chip { width: 20px; height: 20px; border-radius: 5px; }
    .panel {
      padding: 10px 12px 12px;
      border: 1px solid var(--edge);
      border-top: 0;
      border-radius: 0 0 9px 9px;
    }
    .modes {
      display: flex;
      border-radius: 7px;
      background: var(--secondary-background-color, #8882);
      padding: 3px;
      margin-bottom: 12px;
      gap: 3px;
    }
    .modes button {
      flex: 1;
      min-height: 32px;
      background: transparent;
      border: 1px solid transparent;
      border-radius: 5px;
      color: var(--ink2);
      font-weight: 600;
    }
    .modes [aria-pressed='true'] {
      color: inherit;
      background: var(--card-background-color, #8883);
      border-color: var(--edge);
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(55px, 1fr));
      gap: 7px;
    }
    .tile {
      background: none;
      border: 0;
      padding: 0;
      min-width: 0;
      text-align: left;
    }
    .sample {
      display: block;
      height: 35px;
      border-radius: 6px;
      background-blend-mode: multiply;
      background-size: 48px;
      box-shadow: inset 0 0 0 1px #0002;
      position: relative;
    }
    .tile[aria-pressed='true'] .sample {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }
    .tick {
      position: absolute;
      right: 4px;
      bottom: 4px;
      background: #202523;
      color: white;
      border: 1px solid #fff9;
      border-radius: 50%;
      width: 17px;
      height: 17px;
      display: grid;
      place-items: center;
      font-size: 12px;
      line-height: 1;
    }
    .caption {
      font-size: 11px;
      line-height: 1.2;
      display: block;
      margin: 6px 0 0;
      color: var(--ink2);
      overflow-wrap: anywhere;
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    hp-color-opacity {
      display: block;
    }
  `;
  private send(raw: string) {
    if (!this.disabled)
      this.dispatchEvent(new CustomEvent('hp-surface-edit', { detail: raw, bubbles: true, composed: true }));
  }
  private paint(p: { color: string; pattern: FurniturePattern }) {
    return styleMap({
      backgroundColor: p.color,
      backgroundImage: p.pattern === 'solid' ? 'none' : `url("${tilePng[p.pattern]}")`,
    });
  }
  get picker(): HpColorOpacity | null {
    return this.inspector ? this.renderRoot.querySelector<HpColorOpacity>('hp-color-opacity') : null;
  }
  private toggle() {
    if (this.inspector) {
      void this.picker?.togglePicker();
      return;
    }
    if (!this.expanded)
      (this.getRootNode() as ShadowRoot)
        .querySelectorAll<HpFurnitureSurface>('hp-furniture-surface')
        .forEach((el) => {
          if (el !== this) el.expanded = false;
        });
    this.expanded = !this.expanded;
  }
  render() {
    if (!this.finishSlot) return nothing;
    const s = resolveSurface(this.finishSlot, this.maps),
      ru = this.lang === 'ru',
      name = (p: { ru: string; en: string }) => (ru ? p.ru : p.en);
    const mode = s.mode,
      title = mode === 'color' ? s.color.toUpperCase() : name(s.preset);
    const trigger = html`<button
        type="button"
        class="row"
        data-part=${this.finishSlot.key}
        ?disabled=${this.disabled}
        aria-expanded=${this.expanded}
        aria-haspopup=${this.inspector ? 'dialog' : nothing}
        aria-controls=${this.inspector ? nothing : 'surface-editor'}
        @click=${() => this.toggle()}
      >
        <span class="chip" style=${this.paint(s.applied)}></span><span class="part">${this.label}</span
        ><span class="read">${title}</span><span class="chevron" aria-hidden="true"></span>
      </button>`;
    if (this.inspector) {
      const choices = catalogChoices(this.finishSlot).map((item): InspectorSample => ({
        id: item.id, name: name(item), color: item.color,
        texture: item.pattern === 'solid' ? undefined : tilePng[item.pattern],
      }));
      const inspector: InspectorPalette = {
        ...this.inspector,
        material: {
          choices,
          current: mode === 'catalog' ? choices.find(item => item.id === s.preset.id) ?? null : null,
          select: id => this.send('preset/' + id),
        },
      };
      return html`<hp-color-opacity .inspector=${inspector} .label=${this.label}
        .showOpacity=${false} .color=${s.applied.color} .disabled=${this.disabled} .pickerLabels=${this.pickerLabels}
        @hp-color-opacity-open=${() => { this.expanded = true; this.toggleAttribute('data-palette-open', true); }}
        @hp-color-opacity-close=${() => { this.expanded = false; this.removeAttribute('data-palette-open'); }}
        @hp-color-opacity-change=${(event: CustomEvent<{color: string}>) => this.send('color/' + event.detail.color)}
        >${trigger}</hp-color-opacity>`;
    }
    return html`${trigger}
      ${!this.expanded
        ? nothing
        : html`<div
            class="panel"
            id="surface-editor"
            @keydown=${(e: KeyboardEvent) => {
              if (
                e.key === 'Escape' &&
                !this.shadowRoot?.querySelector('hp-color-opacity')?.matches(':focus-within')
              ) {
                e.stopPropagation();
                this.expanded = false;
                this.shadowRoot?.querySelector<HTMLButtonElement>('.row')?.focus();
              }
            }}
          >
            <div class="modes" role="group" aria-label=${this.label}>
              ${(['color', 'catalog'] as const).map(
                (m) =>
                  html`<button
                    type="button"
                    data-mode=${m}
                    aria-pressed=${mode === m}
                    ?disabled=${this.disabled}
                    @click=${() => this.send('mode/' + m)}
                  >
                    ${m === 'color' ? (ru ? 'Цвет' : 'Color') : ru ? 'Каталог' : 'Catalog'}
                  </button>`,
              )}
            </div>
            ${mode === 'color'
              ? html`<hp-color-opacity
                  data-model-finish=${this.finishSlot.key}
                  hide-label
                  flat-swatch
                  .label=${this.label}
                  .triggerLabel=${this.label}
                  .showOpacity=${false}
                  .pickerLabels=${this.pickerLabels}
                  .color=${s.color}
                  .readout=${s.color.toUpperCase()}
                  .disabled=${this.disabled}
                  @hp-color-opacity-commit=${(e: CustomEvent<{ color: string }>) =>
                    this.send('color/' + e.detail.color)}
                ></hp-color-opacity>`
              : html`<div class="tiles" role="group" aria-label=${ru ? 'Образцы' : 'Swatches'}>
                  ${catalogChoices(this.finishSlot).map(
                    (p) =>
                      html`<button
                        type="button"
                        class="tile"
                        data-preset=${p.id}
                        aria-label=${name(p)}
                        title=${name(p)}
                        aria-pressed=${s.preset.id === p.id}
                        ?disabled=${this.disabled}
                        @click=${() => this.send('preset/' + p.id)}
                      >
                        <span class="sample" style=${this.paint(p)}
                          >${s.preset.id === p.id
                            ? html`<span aria-hidden="true" class="tick">✓</span>`
                            : nothing}</span
                        ><span class="caption">${name(p).split(' · ').pop()}</span>
                      </button>`,
                  )}
                </div>`}
          </div>`}`;
  }
}
if (!customElements.get('hp-furniture-surface'))
  customElements.define('hp-furniture-surface', HpFurnitureSurface);
