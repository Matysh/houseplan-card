import { css, html, nothing } from 'lit';
import type { I18nKey } from './i18n';
import { PLAN_CONVERTER } from './plan-converter';
import { viewRuntimeRetryUrl } from './view-runtime-retry';

let retrySample = false;
export async function loadFirstPlanExample() {
  try {
    const module = retrySample
      ? await import(/* @vite-ignore */ viewRuntimeRetryUrl('__HOUSEPLAN_FIRST_PLAN_EXAMPLE_RETRY_ASSET__', import.meta.url))
      : await import('./first-plan-example');
    return (module as typeof import('./first-plan-example')).example;
  } catch (error) {
    retrySample = true;
    throw error;
  }
}

interface StartOptions {
  busy: boolean;
  canImport: boolean;
  hasAgent: boolean;
  hasFloors: boolean;
  canTrace: boolean;
  draw(): void;
  trace(): void;
  agent(): void;
  sample(): void;
  floors(): void;
  file(event: Event): void;
}

export function firstPlan(t: (key: I18nKey) => string, options: StartOptions) {
  const row = (icon: string, title: I18nKey, note: string, external = false) => html`
    <ha-icon class="start-symbol" icon=${icon} aria-hidden="true"></ha-icon>
    <span class="start-label"><strong>${t(title)}</strong><span>${note}</span></span>
    <ha-icon class="start-arrow" aria-hidden="true"
      icon=${external ? 'mdi:open-in-new' : 'mdi:chevron-right'}></ha-icon>`;
  // Keep modal triggers focusable while loading so both dialog shells
  // remember the opener. The card guards current write authority on activation.
  const open = (action: () => void) => () => { if (!options.busy) action(); };
  const modalBusy = options.busy ? 'true' : nothing;
  return html`<section class="empty first-plan" data-hp="empty" aria-labelledby="first-plan-title">
    <div class="start-inner">
      <h2 id="first-plan-title">${t('first.title')}</h2>
      <div class="start-methods">
        <button type="button" class="btn start-choice" data-hp="create-space" ?disabled=${options.busy} @click=${options.draw}>
          ${row('mdi:pencil-ruler', 'first.draw', t('first.draw_note'))}</button>
        ${options.canTrace ? html`<button type="button" class="btn start-choice" data-hp="trace-space"
          aria-disabled=${modalBusy} @click=${open(options.trace)}>
          ${row('mdi:image-outline', 'first.image', t('first.image_note'))}</button>` : nothing}
        <a class="btn start-choice" data-hp="convert-space" href=${PLAN_CONVERTER.url} target="_blank" rel="noopener noreferrer">
          ${row('mdi:file-swap-outline', 'first.convert', 'Sweet Home 3D, Easy Floorplan, IFC, Picture Elements', true)}</a>
        ${options.hasAgent ? html`<button type="button" class="btn start-choice" data-hp="agent-floor-open"
          aria-disabled=${modalBusy} @click=${open(options.agent)}>
          ${row('mdi:creation-outline', 'first.agent', t('first.agent_note'))}</button>` : nothing}
        ${options.canImport ? html`<button type="button" class="btn start-choice" data-hp="example-space"
          aria-disabled=${modalBusy} @click=${open(options.sample)}>
          ${row('mdi:floor-plan', 'first.sample', t('first.sample_note'))}</button>` : nothing}
      </div>
      <div class="start-extras empty-actions">
        ${options.hasFloors ? html`<button class="btn ghost" type="button" data-hp="import-floors"
          aria-disabled=${modalBusy} @click=${open(options.floors)}>
          <ha-icon icon="mdi:layers-triple-outline" aria-hidden="true"></ha-icon>${t('first.floors')}</button>` : nothing}
        ${options.canImport ? html`<button class="btn ghost" type="button" data-hp="import-backup"
          ?disabled=${options.busy} @click=${(e: Event) => ((e.currentTarget as HTMLElement).nextElementSibling as HTMLInputElement).click()}>
          <ha-icon icon="mdi:upload" aria-hidden="true"></ha-icon>${t('empty.import_backup')}</button>
          <input type="file" accept="application/json,.json,application/zip,.zip" hidden @change=${options.file} />` : nothing}
      </div>
    </div>
  </section>`;
}

export const firstPlanStyles = css`
  .first-plan {
    display:flex; container-type:inline-size; align-items:flex-start; box-sizing:border-box;
    background:var(--card-background-color); color:var(--primary-text-color); border-radius:0 0 var(--ha-card-border-radius,12px) var(--ha-card-border-radius,12px);
  }
  .start-inner { width:min(100%,600px); padding:28px 20px; box-sizing:border-box; margin:auto; }
  .first-plan h2 { font-size:22px; line-height:1.28; font-weight:600; margin:0 0 20px; text-align:start; }
  .start-methods { display:grid; gap:9px; }
  .first-plan .btn.start-choice {
    width:100%; min-width:0; height:auto; padding:14px 16px; border-radius:12px;
    display:grid; grid-template-columns:38px minmax(0,1fr) 20px; gap:14px; align-items:center;
    text-align:start; text-decoration:none; white-space:normal; font-family:inherit;
    color:var(--primary-text-color); box-sizing:border-box;
    border:1px solid color-mix(in srgb,var(--primary-text-color) 15%,transparent);
    background-color:color-mix(in srgb,var(--primary-text-color) 2%,transparent);
    transition:background-color .15s ease,border-color .15s ease;
  }
  .start-choice .start-symbol {
    display:grid; place-items:center; width:38px; height:38px; border-radius:10px;
    background:color-mix(in srgb,var(--primary-color) 11%,transparent);
    color:var(--primary-color); --mdc-icon-size:22px;
  }
  .start-choice .start-arrow { --mdc-icon-size:19px; color:var(--secondary-text-color); }
  .start-label { display:grid; gap:3px; overflow-wrap:anywhere; }
  .start-label strong { font-size:15px; font-weight:600; line-height:1.35; }
  .start-label > span { font-size:13px; font-weight:400; line-height:1.42; color:color-mix(in srgb,var(--secondary-text-color) 82%,var(--primary-text-color)); }
  .first-plan .btn.start-choice:is(:hover,:focus-visible) {
    background-color:color-mix(in srgb,var(--primary-color) 6%,transparent);
    border-color:var(--primary-color);
  }
  .first-plan .btn:focus-visible { outline:2px solid var(--primary-color); outline-offset:2px; }
  .first-plan .start-extras { margin-top:14px; gap:4px 12px; }
  .first-plan .start-extras .btn { font-size:13px; min-height:44px; padding-inline:10px; white-space:normal; --mdc-icon-size:18px; }
  @media (prefers-reduced-motion: reduce) {
    .first-plan .btn.start-choice { transition:none; }
  }
  @container (max-width: 500px) {
    .start-inner { padding:18px 12px; }
    .first-plan h2 { font-size:19px; margin-bottom:14px; }
    .first-plan .btn.start-choice { grid-template-columns:30px minmax(0,1fr) 16px; padding:11px 10px; gap:10px; }
    .start-choice .start-symbol { width:30px; height:30px; --mdc-icon-size:19px; border-radius:8px; }
    .start-label strong { font-size:14px; }
    .start-label > span { font-size:12px; }
    .first-plan .start-extras {
      display:grid; grid-template-columns:1fr; gap:8px; margin-top:14px;
    }
    .first-plan .start-extras .btn { width:100%; justify-content:flex-start; padding-inline:15px; }
  }
`;
