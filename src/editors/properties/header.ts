import { html, nothing, type TemplateResult } from 'lit';
import { editorZoom } from '../../editor-zoom';

export function propertiesHeader(title: string, meta: string | null | undefined, compact: boolean,
  tools: TemplateResult | typeof nothing): TemplateResult {
  return html`<header class="hp-prop-head">
    ${compact ? editorZoom : nothing}
    <div class="hp-prop-name">
      <div class="hp-prop-title" title=${title}>${title}</div>
      ${meta ? html`<div class="hp-prop-meta" title=${meta}>${meta}</div>` : nothing}
    </div>
    ${tools === nothing ? nothing : html`<div class="hp-prop-tools">${tools}</div>`}
  </header>`;
}

export function propertiesHint(text: string, extra?: unknown): TemplateResult {
  return html`<div class="hp-prop-group"><p class="hp-prop-hint">${text}</p>${extra}</div>`;
}
