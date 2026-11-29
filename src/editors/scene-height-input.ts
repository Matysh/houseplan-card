import { GRID_IMPERIAL_CELL_CM } from '../grid-scale';
import { strictNumber } from '../space-dialog';

export type SceneHeightBounds = readonly [number, number];

export const WALL_CUT_BOUNDS = [1, 600] as const;
export const OPENING_HEIGHT_BOUNDS = [1, 600] as const;
export const OPENING_SILL_BOUNDS = [0, 600] as const;
export const FURNITURE_HEIGHT_BOUNDS = [.1, 10000] as const;
export const FURNITURE_ELEVATION_BOUNDS = [0, 10000] as const;

export function sceneHeightContains(value: unknown, [min, max]: SceneHeightBounds): value is number {
  return typeof value === 'number' && value >= min && value <= max;
}

export function sceneHeightText(value: number | undefined, imperial: boolean): string {
  if (value == null) return '';
  return String(imperial ? Number((value / GRID_IMPERIAL_CELL_CM).toFixed(8)) : value);
}

export function sceneHeightInput(
  raw: string, imperial: boolean, bounds: SceneHeightBounds,
): { ok: true; value: number | undefined } | { ok: false } {
  if (!raw.trim()) return { ok: true, value: undefined };
  const n = strictNumber(raw);
  if (n === null) return { ok: false };
  const scale = imperial ? GRID_IMPERIAL_CELL_CM : 1;
  const cm = n * scale;
  if (!Number.isFinite(cm)) return { ok: false };
  // Tolerate only the rounding used to display exact imperial endpoints.
  const tolerance = imperial ? scale * 0.5e-8 + Number.EPSILON * Math.abs(cm) : 0;
  const [min, max] = bounds;
  return cm + tolerance >= min && cm - tolerance <= max
    ? { ok: true, value: Math.min(max, Math.max(min, cm)) } : { ok: false };
}
