import { renderLengthFromCm } from './physical-coordinates';

/** Centimetres per inch for physical height controls. */
export const GRID_IMPERIAL_CELL_CM = 2.54;

/** Visible wall node, shared by existing endpoints and a proposed junction.
 * Picking also covers this paint while retaining a screen-space minimum. */
export function wallNodeRadius(): number {
  return renderLengthFromCm(5);
}

/** Node handle/picker radius in SVG units. The 2 CSS px allowance covers its
 * non-scaling stroke and integer contextmenu coordinates (both axes truncate).
 * The full painted edge must remain actionable for either mouse event (#1259). */
export function wallNodeHitRadius(unitsPerCssPx: number): number {
  return Math.max(12 * unitsPerCssPx, wallNodeRadius() + 2 * unitsPerCssPx);
}

/** Half-width of the Plan-editor wall-thickness hover strip, in plan units. */
export function wallThickHoverHalfUnits(cm: number): number {
  return renderLengthFromCm(Number.isFinite(cm) && cm > 0 ? cm / 2 : 7.5);
}
