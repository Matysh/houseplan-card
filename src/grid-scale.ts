import { wallCmToUnits } from './wall-thickness';
import { GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';
export { GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';

/** Centimetres per inch for physical height controls. */
export const GRID_IMPERIAL_CELL_CM = 2.54;

/** Legacy reference transform for old fixtures and integrations. Working
 * rendering uses canonical marks and a view-coordinate basis instead. */
export function gridVisualScale(cellCm: unknown): number {
  const value = typeof cellCm === 'number' ? cellCm : NaN;
  if (!Number.isFinite(value) || value <= 0) return 1;
  if (value === GRID_VISUAL_REFERENCE_CELL_CM) return 1;
  return GRID_VISUAL_REFERENCE_CELL_CM / value;
}

export function gridVisualUnits(baseUnits: number, cellCm: unknown): number {
  return baseUnits * gridVisualScale(cellCm);
}

/** Visible wall node, shared by existing endpoints and a proposed junction.
 * Picking also covers this paint while retaining a screen-space minimum. */
export function wallNodeRadius(cellCm: number, gridPitch: number): number {
  return wallCmToUnits(5, (gridPitch / cellCm));
}

/** Node handle/picker radius in SVG units. The 2 CSS px allowance covers its
 * non-scaling stroke and integer contextmenu coordinates (both axes truncate).
 * The full painted edge must remain actionable for either mouse event (#1259). */
export function wallNodeHitRadius(cellCm: number, gridPitch: number, unitsPerCssPx: number): number {
  return Math.max(12 * unitsPerCssPx, wallNodeRadius(cellCm, gridPitch) + 2 * unitsPerCssPx);
}

/** Half-width of the Plan-editor wall-thickness hover strip, in plan units. */
export function wallThickHoverHalfUnits(
  cm: number, cellCm: number, gridPitch: number,
): number {
  const thicknessCm = Number.isFinite(cm) && cm > 0 ? cm : 0;
  const normalizedCellCm = Number.isFinite(cellCm) && cellCm > 0
    ? cellCm
    : GRID_VISUAL_REFERENCE_CELL_CM;
  const normalizedPitch = Number.isFinite(gridPitch) && gridPitch > 0 ? gridPitch : 0;
  return thicknessCm > 0
    ? wallCmToUnits(thicknessCm, (normalizedPitch / normalizedCellCm)) / 2
    : normalizedPitch * (7.5 / normalizedCellCm);
}
