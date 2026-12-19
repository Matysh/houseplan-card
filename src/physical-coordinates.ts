import { GRID_PITCH, NORM_W } from './canvas-constants';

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

/** Physical geometry uses the fixed projection pitch, never the displayed dot spacing. */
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
