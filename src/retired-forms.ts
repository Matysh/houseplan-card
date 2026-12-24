/** Readers of retired config spellings (#1015, #1865).
 *
 * A current server converts these forms before the plan is served, and View
 * projects an older server's plan at its single read boundary. Only that
 * projection and the explicit Optimize command may import this module: working
 * code reads the current field and its default. The matching durable decoder is
 * core/historical/config_migrations.py; both accept the ranges of the schema. */
import { isVacTrailMode, type VacTrailMode } from './vacuum-input';

export const RETIRED_RANGES = Object.freeze({
  planScale: [0.001, 100_000],
  width: [0.1, 30], widthCm: [0.0024, 7200],
  textScale: [0.15, 20], textSizeCm: [0.072, 96_000],
} as const);

/** Decode only the known old token. Other data is still for the caller to validate. */
export function currentDisplayToken<T>(value: T): T | 'icon_ripple' {
  return value === 'ripple' ? 'icon_ripple' : value;
}

/** Explicit current mode wins, old false means never. */
export function currentTrailMode(input: { trail?: unknown; trail_mode?: unknown }): VacTrailMode {
  const mode = input.trail_mode;
  return isVacTrailMode(mode) ? mode : input.trail === false ? 'never' : 'cleaning';
}

/** The old Glow fill token enabled the separate override; it was never a data fill. */
export function isGlowFill(fill: unknown): boolean {
  return fill === 'glow';
}

/**
 * The font multiplier of a label stored before `size_cm`. `size` is the
 * multiplier it used to render at (14/20/30 px against the base 20); an
 * explicit `scale` wins. Neither means the medium label it has always been.
 */
export function retiredTextScale(shape: { scale?: unknown; size?: unknown } | null | undefined): number {
  const [min, max] = RETIRED_RANGES.textScale;
  const scale = Number(shape?.scale);
  if (Number.isFinite(scale) && scale > 0) return Math.min(max, Math.max(min, scale));
  const sizes: Record<string, number> = { s: 0.7, m: 1, l: 1.5 };
  return sizes[String(shape?.size ?? '')] ?? 1;
}
