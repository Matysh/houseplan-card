/** Shared icon/value/badge/activity DOM for every device surface. */
import { html, nothing, type TemplateResult } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import type { ResolvedDevicePresentation } from './device-presentation';
import type { ResolvedValueBadge } from './device-value-badge';
import { safeRenderColor } from './color';
import { valueBadgeTitle } from './device-value-badge';

const DEVICE_BATTERY_ICONS = {
  normal: 'mdi:battery',
  warning: 'mdi:battery-30',
  low: 'mdi:battery-outline',
  unknown: 'mdi:battery-unknown',
} as const;

export interface DeviceFaceOptions {
  surface: 'interactive-plan' | 'preview' | 'static-card';
  /** Keep shared contact glass outside this marker's core-sized wall mask. */
  occlusionBody?: boolean;
  /** The full card retains its ink node across Flat/ISO face replacement. */
  contactInk?: boolean;
  newDevice?: boolean;
  newDeviceTitle?: string;
  hiddenDevice?: boolean;
  disabledTitle?: string;
}

export interface LegacySupplementalMetric {
  kind: 'temperature' | 'humidity';
  text: string;
  suffix: string;
}

/** HA theme state is authoritative when available; CSS color-scheme remains the fallback. */
export function deviceThemeClass(hass: any): string {
  return typeof hass?.themes?.darkMode === 'boolean'
    ? hass.themes.darkMode ? 'theme-dark' : 'theme-light'
    : '';
}

/**
 * Issue #90 replaced the automatic temperature/humidity satellites with one
 * configurable value badge. Untouched legacy markers, however, could show
 * both readings at once. Keep only the second legacy metric here: the primary
 * one is already represented by `valueBadge`, while explicitly configured
 * badges remain exactly single-valued as the new UI promises.
 */
export function legacySupplementalMetrics(
  presentation: ResolvedDevicePresentation,
): LegacySupplementalMetric[] {
  const badge = presentation.valueBadge;
  if (!badge || badge.configured !== false) return [];
  const out: LegacySupplementalMetric[] = [];
  if (presentation.tempText != null && badge.tone !== 'temperature') {
    out.push({ kind: 'temperature', text: presentation.tempText, suffix: '°' });
  }
  if (presentation.humText != null && badge.tone !== 'humidity') {
    out.push({ kind: 'humidity', text: presentation.humText, suffix: '%' });
  }
  return out;
}

/** CSS variables owned by the face, independent of its coordinates/wrapper. */
export function deviceFaceStyle(presentation: ResolvedDevicePresentation): string[] {
  const out: string[] = [];
  if (presentation.scale !== 1) out.push(`--dev-scale:${presentation.scale}`);
  if (presentation.pulse.kind !== 'none') {
    out.push(`--ripple-scale:${presentation.pulse.diameterScale}`);
    const rippleColor = safeRenderColor(presentation.pulse.color, null);
    if (rippleColor) out.push(`--ripple-color:${rippleColor}`);
  }
  return out;
}

/** Stable DOM classes shared by the plan, static card and dialog preview. */
export function valueBadgeClassName(badge: ResolvedValueBadge): string {
  return `value-badge pos-${badge.position} ${badge.availability} tone-${badge.tone}`;
}

/** A bottom value badge owns the first satellite row; LQI moves below it. */
export function lqiClassName(badge: ResolvedValueBadge | null | undefined): string {
  return `lqi${badge?.position === 'bottom' ? ' below-value-badge' : ''}`;
}

/** Deterministic fit without DOM measurement or a per-marker ResizeObserver. */
export function deviceTextScale(text: string): number {
  const units = [...String(text)].reduce((sum, char) => {
    if (/\s/.test(char)) return sum + 0.35;
    return sum + (char.codePointAt(0)! > 0xff ? 1 : 0.62);
  }, 0);
  if (units <= 8) return 0.45;
  return Math.max(0.25, Math.round((0.45 * 8 / units) * 1000) / 1000);
}

/**
 * Render only the face contents. The owning surface keeps coordinates,
 * pointer handlers, tooltip and selection semantics; this fragment is shared.
 */
export function renderDeviceFace(
  presentation: ResolvedDevicePresentation,
  options: DeviceFaceOptions,
): TemplateResult {
  const pulse = presentation.pulse;
  const occlusionBody = options.surface === 'interactive-plan' && options.occlusionBody === true;
  const gen2 = pulse.generation % 2 === 0;
  const legacyMetrics = legacySupplementalMetrics(presentation);
  const badge = presentation.valueBadge;
  const shellPosition = badge?.position || 'right';
  const hasSections = !!badge || legacyMetrics.length > 0;
  const shellClasses = [
    'device-shell',
    presentation.valueText != null ? 'text-shell' : '',
    hasSections ? `with-values pos-${shellPosition}` : '',
    legacyMetrics.length ? 'with-legacy' : '',
  ].filter(Boolean).join(' ');
  // LQI is a caption, outside the wall mask for the extruded device sides.
  const signal = presentation.lqiText != null
    ? html`<span class="${lqiClassName(presentation.valueBadge)}${presentation.lqiBand ? ` band-${presentation.lqiBand}` : ''}"
        style=${presentation.lqiColor ? `color:${presentation.lqiColor}` : nothing}
        aria-hidden=${occlusionBody ? 'true' : nothing}>${presentation.lqiText}</span>`
    : nothing;
  // Keep the template local: the floor worker also imports pure face helpers
  // and must never initialise Lit (which reads document) at module scope.
  const pulseWave = pulse.kind !== 'none' && pulse.reducedMotionIndicator !== 'dot'
    ? html`<i><svg focusable="false"><rect /></svg></i>` : nothing;
  const content = html`
    ${pulse.reducedMotionIndicator === 'dot'
      ? html`<span class="activity-dot" aria-hidden="true"></span>`
      : nothing}
    ${options.newDevice || options.hiddenDevice
      ? html`<span class=${options.hiddenDevice ? 'newdot hiddendot' : 'newdot'} title=${options.hiddenDevice ? '' : options.newDeviceTitle || ''} aria-hidden="true"></span>`
      : nothing}
    ${presentation.haDisabled
      ? html`<span class="habadge" title=${options.disabledTitle || ''} aria-hidden="true"><ha-icon icon="mdi:power-plug-off-outline"></ha-icon></span>`
      : nothing}
    ${options.surface !== 'preview' && !occlusionBody && options.contactInk !== false ? html`<span class="device-contact-ink" aria-hidden="true"></span>` : nothing}
    <span class=${shellClasses} aria-hidden="true">
    ${pulseWave !== nothing
      ? html`<span class="device-pulse activity-ring ${pulse.kind} ${pulse.reason} reason-${pulse.reason} ${gen2 ? 'gen2' : ''} ${pulse.diameterScale === 1 ? 'at-face' : ''}"
          aria-hidden="true">${keyed(pulse.kind === 'short' ? pulse.generation : pulse.kind,
            pulse.kind === 'short' ? html`${pulseWave}${pulseWave}${pulseWave}`
              : pulse.kind === 'alarm' ? html`${pulseWave}${pulseWave}` : pulseWave)}
        </span>`
      : nothing}

      <span class="device-shell-frame"></span>
      <span class="device-core">
        ${presentation.valueText != null
          ? html`<span class="valtext" title=${presentation.valueFullText || presentation.valueText}
              style=${`--value-font-scale:${deviceTextScale(presentation.valueFullText || presentation.valueText)}`}
            >${presentation.valueText}</span>`
          : html`<ha-icon icon=${presentation.icon}
              style=${presentation.angle ? `transform:rotate(${presentation.angle}deg)` : nothing}></ha-icon>`}
      </span>
      ${hasSections ? html`<span class="device-sections">
        ${badge
          ? html`<span
              class=${valueBadgeClassName(badge)}
              title=${valueBadgeTitle(badge)}
              style=${`--value-font-scale:${deviceTextScale(badge.fullText || badge.text)}`}
            ><span class="value-badge-content">${badge.text}</span></span>`
          : nothing}
        ${legacyMetrics.map((metric) => html`<span
          class="value-badge legacy-secondary available tone-${metric.kind}"
          title=${metric.text + metric.suffix}
          style=${`--value-font-scale:${deviceTextScale(metric.text + metric.suffix)}`}
        ><span class="value-badge-content">${metric.text}${metric.suffix}</span></span>`)}
      </span>` : nothing}
      ${presentation.battery ? html`<span class="device-battery"
        data-state=${presentation.battery.state} aria-hidden="true">
        <ha-icon class="device-battery-icon"
          icon=${DEVICE_BATTERY_ICONS[presentation.battery.state]}></ha-icon>
      </span>` : nothing}
      ${presentation.maintenance ? html`<span class="device-maintenance" aria-hidden="true">
        <ha-icon icon="mdi:wrench-outline"></ha-icon>
      </span>` : nothing}
      ${presentation.attention ? html`<span class="device-attention" data-with-maintenance=${presentation.maintenance ? 'yes' : 'no'} aria-hidden="true">
        <ha-icon icon="mdi:alert-outline"></ha-icon>
      </span>` : nothing}
    </span>
    ${occlusionBody ? nothing : signal}
  `;
  return occlusionBody ? html`
    ${options.contactInk !== false ? html`<span class="device-contact-ink" aria-hidden="true"></span>` : nothing}
    <span class="device-occlusion-body" aria-hidden="true">${content}</span>
    ${signal}
  ` : content;
}

/**
 * Geometry-only twin used by the common 2.5D floor-shadow layer.
 *
 * The shadow needs the same core/badge boxes and text measurements as the
 * visible face, but none of its custom elements, activity indicators,
 * accessibility decorations or satellites. Rendering the complete face for
 * every twin doubled the expensive marker subtree on large plans even though
 * CSS immediately hid those nodes (#649 pre-release performance gate).
 */
export function renderDeviceShadowFace(
  presentation: ResolvedDevicePresentation,
  includeCore = false,
): TemplateResult | typeof nothing {
  const legacyMetrics = legacySupplementalMetrics(presentation);
  const badge = presentation.valueBadge;
  // The shadow root itself owns the core-sized shadow. Most markers therefore
  // need no descendant DOM at all; only a badge/legacy section needs the flex
  // geometry below to place its additional shadow beside the core (#649).
  // The floor-aligned lab opts into a measured core too: text capsules need
  // their actual width, without duplicating HA icons or interactive content.
  const hasSections = !!badge || legacyMetrics.length > 0;
  if (!includeCore && !hasSections) return nothing;
  const shellPosition = badge?.position || 'right';
  const shellClasses = [
    'device-shell',
    presentation.valueText != null ? 'text-shell' : '',
    hasSections ? `with-values pos-${shellPosition}` : '',
    legacyMetrics.length ? 'with-legacy' : '',
  ].filter(Boolean).join(' ');
  return html`
    <span class=${shellClasses} aria-hidden="true">
      <span class="device-core">${includeCore && presentation.valueText != null
        ? html`<span class="valtext" style=${`--value-font-scale:${deviceTextScale(presentation.valueFullText || presentation.valueText)}`}>${presentation.valueText}</span>`
        : nothing}</span>
      ${hasSections ? html`<span class="device-sections">
        ${badge
          ? html`<span
              class=${valueBadgeClassName(badge)}
              style=${`--value-font-scale:${deviceTextScale(badge.fullText || badge.text)}`}
            ><span class="value-badge-content">${badge.text}</span></span>`
          : nothing}
        ${legacyMetrics.map((metric) => html`<span
          class="value-badge legacy-secondary available tone-${metric.kind}"
          style=${`--value-font-scale:${deviceTextScale(metric.text + metric.suffix)}`}
        ><span class="value-badge-content">${metric.text}${metric.suffix}</span></span>`)}
      </span>` : nothing}
    </span>
  `;
}
