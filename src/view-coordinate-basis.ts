import { RENDER_UNITS_PER_CM, legacyCellCentimetres } from './physical-coordinates';

/**
 * Plan marks are specified in canonical render units. Only a View connected
 * to an older source needs to project those marks into its raw scene.
 * CSS-pixel metrics and viewport transforms never use this ratio.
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

const olderViewBases = new Map<number, ViewCoordinateBasis>();

export function legacyViewCoordinateBasis(cellCm: unknown): ViewCoordinateBasis {
  const cm = legacyCellCentimetres(cellCm);
  if (cm === 1) return CANONICAL_VIEW_BASIS;
  let basis = olderViewBases.get(cm);
  if (!basis) {
    const canonicalToScene = 1 / cm;
    basis = Object.freeze({
      canonicalToScene, sceneUnitsPerCm: RENDER_UNITS_PER_CM / cm,
      backdropRasterToScene: 5 / cm,
    });
    if (olderViewBases.size >= 16) olderViewBases.delete(olderViewBases.keys().next().value!);
    olderViewBases.set(cm, basis);
  }
  return basis;
}

export function viewCoordinateBasis(space: unknown): ViewCoordinateBasis {
  const record = space as { coordinate_version?: unknown; cell_cm?: unknown } | null;
  return record?.coordinate_version === 1
    ? CANONICAL_VIEW_BASIS
    : legacyViewCoordinateBasis(record?.cell_cm);
}
