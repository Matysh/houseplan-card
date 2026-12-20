import { NORM_W } from './canvas-constants';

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

/** Decode validated input metadata without rounding the original source factor. */
export function hasCurrentCoordinateMetadata(source: { coordinate_version?: unknown; cell_cm?: unknown }): boolean {
  return source.coordinate_version === 1
    && (!Object.prototype.hasOwnProperty.call(source, 'cell_cm') || source.cell_cm === 1);
}

export function validatedSourceCoordinateFactor(source: { coordinate_version?: unknown; cell_cm?: unknown }): number {
  const versioned = Object.prototype.hasOwnProperty.call(source, 'coordinate_version');
  if (versioned && source.coordinate_version !== 1) throw new RangeError('unsupported coordinate version');
  if (!Object.prototype.hasOwnProperty.call(source, 'cell_cm')) return versioned ? 1 : LEGACY_CELL_CM;
  const cell = source.cell_cm;
  if (typeof cell !== 'number' || !Number.isFinite(cell) || cell < 0.1 || cell > 1000)
    throw new RangeError('invalid legacy cell size');
  if (versioned && cell !== 1) throw new RangeError('inconsistent coordinate version');
  return cell;
}

/** Physical span after validating raw metadata, for direct source verification. */
export function validatedSourcePlanSpanCm(source: { coordinate_version?: unknown; cell_cm?: unknown }): number {
  return CM_PER_PLAN_UNIT * validatedSourceCoordinateFactor(source);
}

/** Project source centimetres into the full 1000-unit plan frame, independently of View. */
export function sourceRenderUnitsPerCm(space: unknown): number {
  return NORM_W / sourcePlanSpanCm(space);
}
