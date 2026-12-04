import type { OpeningLeaf } from './types';
import { GRID_N } from './canvas-constants';

export const WINDOW_SECTION_EPSILON_CM = 0.000001;
export const openingLengthCm = (length: number, cellCm: number): number => length * GRID_N * cellCm;
export const isSectionWidth = (width: unknown): width is number =>
  typeof width === 'number' && Number.isFinite(width) && width > 0
    && Math.abs(width - Math.round(width * 10) / 10) <= WINDOW_SECTION_EPSILON_CM;

/** One physical partition for the dialog, plan, volume and optical intervals. */
export function windowLeafLayout(leaves: readonly Pick<OpeningLeaf, 'door' | 'width_cm'>[], totalCm: number) {
  const explicit = leaves.some(leaf => leaf.door || leaf.width_cm !== undefined);
  const minimums = leaves.map(leaf => explicit ? leaf.door ? 60 : 20 : 0);
  const widths = leaves.map(leaf => leaf.width_cm ?? 0);
  const maximums = leaves.map((_, i) => totalCm - widths.reduce((sum, width, j) =>
    sum + (i === j ? 0 : leaves[j].width_cm === undefined ? minimums[j] : width), 0));
  let auto = leaves.flatMap((leaf, i) => leaf.width_cm === undefined ? [i] : []);
  let remaining = totalCm - widths.reduce((a, b) => a + b, 0);
  const fixedInvalid = leaves.some((leaf, i) => leaf.width_cm !== undefined
    && (!isSectionWidth(leaf.width_cm) || leaf.width_cm < minimums[i]));
  const required = widths.reduce((a, b) => a + b, 0) + auto.reduce((sum, i) => sum + minimums[i], 0);
  while (auto.length) {
    const share = remaining / auto.length;
    const pinned = auto.filter(i => minimums[i] > share);
    if (!pinned.length) { for (const i of auto) widths[i] = share; break; }
    for (const i of pinned) { widths[i] = minimums[i]; remaining -= widths[i]; }
    auto = auto.filter(i => !pinned.includes(i));
  }
  const deficit = Math.max(0, required - totalCm);
  const remainder = leaves.every(leaf => leaf.width_cm !== undefined)
    ? Math.max(0, totalCm - widths.reduce((a, b) => a + b, 0)) : 0;
  const valid = Number.isFinite(totalCm) && totalCm > 0 && leaves.length >= 1 && leaves.length <= 4
    && !fixedInvalid && deficit <= WINDOW_SECTION_EPSILON_CM && remainder <= WINDOW_SECTION_EPSILON_CM;
  // An invalid draft still has a bounded preview; its exact deficit remains visible.
  const display = widths.map(w => Number.isFinite(w) ? Math.max(.001, w) : 1);
  const sum = display.reduce((a, b) => a + b, 0);
  let cursor = 0;
  const sections = widths.map((widthCm, i) => {
    const start = cursor; cursor += display[i] / sum;
    return { widthCm: widths.length === 1 ? totalCm : widthCm, start, end: i === widths.length - 1 ? 1 : cursor,
      minimumCm: minimums[i], maximumCm: maximums[i] };
  });
  return { sections, valid, deficit, remainder, fixedInvalid };
}
