/** Shared four-phase environment templates for full and static cards (#146). */
import { html, nothing, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import {
  DAY_CYCLE_PALETTES, type DayCyclePhase, type DayCycleState,
} from './sun';

const PHASES: readonly DayCyclePhase[] = ['dawn', 'day', 'dusk', 'night'];

function renderBackgroundImage(url: string, weight: number): TemplateResult {
  return html`<img class="hp-space-background-image" src=${url} style=${`opacity:${weight}`}
    alt="" aria-hidden="true" draggable="false" decoding="async"
    @error=${(event: Event) => { (event.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }} />`;
}

/**
 * Four constant layers make gradient changes genuinely cross-fade in CSS. The
 * moon (#661) comes last: above the gradients and the sun glow, still inside
 * the environment and therefore below the plan paper and everything else.
 */
export function renderDayCycleEnvironment(
  state: DayCycleState | null,
  viewWeight = 1,
  moon: TemplateResult | typeof nothing = nothing,
  backgroundUrl = '',
  separateSun = !!backgroundUrl,
): TemplateResult | typeof nothing {
  const weight = Math.min(1, Math.max(0, viewWeight));
  const image = (opacity: number) => backgroundUrl
    ? keyed(backgroundUrl, renderBackgroundImage(backgroundUrl, opacity)) : nothing;
  if (!state) return weight > 0 && backgroundUrl ? html`${image(weight)}` : nothing;
  const position = [
    `--hp-day-cycle-sun-x:${state.sunX.toFixed(2)}%`,
    `--hp-day-cycle-sun-y:${state.sunY.toFixed(2)}%`,
    `--hp-day-cycle-sun-opacity:${state.sunOpacity.toFixed(3)}`,
    `opacity:${weight.toFixed(4)}`,
  ].join(';');
  return html`<div class="hp-day-cycle-env" aria-hidden="true"
      data-day-cycle-phase=${state.phase} data-day-cycle-source=${state.source}
      style=${position}>
    ${PHASES.map((phase) => {
      const palette = DAY_CYCLE_PALETTES[phase];
      const background = `background:radial-gradient(ellipse at 50% 88%, ${palette.horizon} 0%, transparent 54%),linear-gradient(180deg, ${palette.top} 0%, ${palette.bottom} 100%);box-shadow:inset 0 0 90px ${palette.vignette}`;
      return html`<div class="hp-day-cycle-bg phase-${phase} ${phase === state.phase ? 'active' : ''}"
          data-day-cycle-layer=${phase} style=${background}>
        ${!separateSun ? html`<div class="hp-day-cycle-sun" style="background:radial-gradient(circle, ${palette.sun} 0%, transparent 67%)"></div>` : nothing}
      </div>`;
    })}${image(1)}
    ${separateSun ? PHASES.map(phase => html`<div class="hp-day-cycle-bg ${phase === state.phase ? 'active' : ''}">
        <div class="hp-day-cycle-sun" style="background:radial-gradient(circle, ${DAY_CYCLE_PALETTES[phase].sun} 0%, transparent 67%)"></div>
      </div>`) : nothing}
    ${moon}
  </div>`;
}
