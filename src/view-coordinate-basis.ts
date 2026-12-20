import { RENDER_UNITS_PER_CM } from './physical-coordinates';

/**
 * Plan marks use physical render units. Explicit output projections can
 * adjust raster or scene units without changing the saved plan coordinates.
 */
export interface ViewCoordinateBasis {
  readonly canonicalToScene: number;
  readonly sceneUnitsPerCm: number;
  /** SVG image local coordinates are independent of the visible world box. */
  readonly backdropRasterToScene: number;
}

export const CANONICAL_VIEW_BASIS: ViewCoordinateBasis = Object.freeze({
  canonicalToScene: 1,
  sceneUnitsPerCm: RENDER_UNITS_PER_CM,
  backdropRasterToScene: 5,
});
export const PLAN_FLOOR_EDGE_RENDER = 50;
export const PLAN_RAISED_OVERLAY_RENDER = 20;

/** Output polygons may be in an older read-only scene; the label is always physical. */
export function sceneAreaToM2(area: number, unitsPerCm: number): number {
  return area / (unitsPerCm ** 2 * 10_000);
}
