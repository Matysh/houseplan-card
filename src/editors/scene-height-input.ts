import { GRID_IMPERIAL_CELL_CM } from '../grid-scale';
import { strictNumber } from '../space-dialog';

export type SceneHeightBounds = readonly [number, number];
export type SceneHeightDraftInput = { text: string; badInput: boolean };
export type FurnitureHeightField = 'furnitureHeightCm' | 'furnitureElevationCm';
export type FurnitureHeightDraft = Partial<Record<FurnitureHeightField, SceneHeightDraftInput>>;

export const WALL_CUT_BOUNDS = [1, 600] as const;
export const OPENING_HEIGHT_BOUNDS = [1, 600] as const;
export const OPENING_SILL_BOUNDS = [0, 600] as const;
export const FURNITURE_HEIGHT_BOUNDS = [.1, 10000] as const;
export const FURNITURE_ELEVATION_BOUNDS = [0, 10000] as const;

export const furnitureHeightBounds = (field: FurnitureHeightField) =>
  field === 'furnitureHeightCm' ? FURNITURE_HEIGHT_BOUNDS : FURNITURE_ELEVATION_BOUNDS;

export function sceneHeightDraftInvalid(input: SceneHeightDraftInput | undefined,
  imperial: boolean, bounds: SceneHeightBounds): boolean {
  return !!input && (input.badInput || !sceneHeightInput(input.text, imperial, bounds).ok);
}

export function furnitureHeightDraftInvalid(draft: FurnitureHeightDraft | undefined, imperial: boolean): boolean {
  return sceneHeightDraftInvalid(draft?.furnitureHeightCm, imperial, FURNITURE_HEIGHT_BOUNDS)
    || sceneHeightDraftInvalid(draft?.furnitureElevationCm, imperial, FURNITURE_ELEVATION_BOUNDS);
}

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
