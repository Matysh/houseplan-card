import { GRID_PITCH, NORM_W } from './canvas-constants';

/** The persisted plan span in centimetres. These conversions never snap. */
export const CM_PER_PLAN_UNIT = 240;
export const PLAN_UNITS_PER_CM = 1 / CM_PER_PLAN_UNIT;
export const RENDER_UNITS_PER_CM = NORM_W / CM_PER_PLAN_UNIT;

export function planLengthFromCm(cm: number): number {
  return cm / CM_PER_PLAN_UNIT;
}

export function planLengthToCm(distance: number): number {
  return distance * CM_PER_PLAN_UNIT;
}

export function renderLengthFromCm(cm: number): number {
  return cm * RENDER_UNITS_PER_CM;
}

export function renderLengthToCm(distance: number): number {
  return distance / RENDER_UNITS_PER_CM;
}

export function renderAreaToM2(area: number): number {
  return area / (RENDER_UNITS_PER_CM * RENDER_UNITS_PER_CM * 10_000);
}

export const LEGACY_CELL_CM = 5;

/** Only unversioned documents interpret a legacy cell size. */
export function legacyCellCentimetres(value: unknown, fallback = LEGACY_CELL_CM): number {
  const cm = Number(value);
  return Number.isFinite(cm) && cm > 0 ? cm : fallback;
}

/** Physical scale at the storage boundary. Neither units nor snap are inputs. */
export function centimetresPerCell(space: unknown, legacyDefault = LEGACY_CELL_CM): number {
  if (!space || typeof space !== 'object') return legacyDefault;
  const source = space as { coordinate_version?: unknown; cell_cm?: unknown };
  return source.coordinate_version === 1 ? 1 : legacyCellCentimetres(source.cell_cm, legacyDefault);
}

/** Physical span of raw input. A current record never reads its legacy shadow. */
export function sourcePlanSpanCm(space: unknown): number {
  return CM_PER_PLAN_UNIT * centimetresPerCell(space);
}

/** Project source centimetres into the full 1000-unit plan frame, independently of View. */
export function sourceRenderUnitsPerCm(space: unknown): number {
  return NORM_W / sourcePlanSpanCm(space);
}

/** Compatibility projection for old read-only scenes and external/legacy formats. */
export function centimetresToRender(cm: number, cellCm: number, pitch = GRID_PITCH): number {
  return cm / cellCm * pitch;
}

export function renderToCentimetres(distance: number, cellCm: number, pitch = GRID_PITCH): number {
  return distance / pitch * cellCm;
}

export function centimetresToNormalized(cm: number, cellCm: number, pitch = GRID_PITCH, side = NORM_W): number {
  return centimetresToRender(cm, cellCm, pitch) / side;
}

export function normalizedToCentimetres(distance: number, cellCm: number, pitch = GRID_PITCH, side = NORM_W): number {
  return renderToCentimetres(distance * side, cellCm, pitch);
}
