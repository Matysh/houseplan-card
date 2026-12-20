import { CONVERTER_LIMITS, canonicalizeNumber, planLengthFromCm, planLengthToCm } from './geometry-runtime.generated.mjs';

const CENTRE = 0.5;
const MIN_VIEW_MARGIN = 0.02;
const { CANVAS_LIMIT } = CONVERTER_LIMITS;

export class SourceFrameError extends Error {
  constructor() {
    super('Plan bounds are outside the supported coordinate range');
    this.code = 'output_invalid_geometry';
  }
}

function bounds(points) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new SourceFrameError();
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX)) throw new SourceFrameError();
  return [minX, minY, maxX, maxY];
}

function createFrame(sourcePoints, toPlan, fromPlan) {
  const [minX, minY, maxX, maxY] = bounds(sourcePoints);
  const cx = minX / 2 + maxX / 2, cy = minY / 2 + maxY / 2;
  const point = ([x, y]) => [canonicalizeNumber(CENTRE + toPlan(x - cx)), canonicalizeNumber(CENTRE + toPlan(y - cy))];
  const size = value => canonicalizeNumber(toPlan(value));
  const inverse = ([x, y]) => [cx + fromPlan(x - CENTRE), cy + fromPlan(y - CENTRE)];
  function viewBox(points = sourcePoints) {
    const [x0, y0, x1, y1] = bounds(points);
    const [left, top] = point([x0, y0]), [right, bottom] = point([x1, y1]);
    const margin = Math.max(MIN_VIEW_MARGIN, 0.02 * Math.max(right - left, bottom - top));
    const box = [left - margin, top - margin, right - left + 2 * margin, bottom - top + 2 * margin];
    if (![...box, right + margin, bottom + margin].every(value =>
      Number.isFinite(value) && Math.abs(value) <= CANVAS_LIMIT)) throw new SourceFrameError();
    return box.map(canonicalizeNumber);
  }
  return { point, size, inverse, viewBox, scale: toPlan(1) };
}

/** Source adapters supply centimetres per source unit, not an editable grid. */
export function physicalFrame(points, cmPerSourceUnit) {
  if (!(Number.isFinite(cmPerSourceUnit) && cmPerSourceUnit > 0)) throw new SourceFrameError();
  return createFrame(points, value => planLengthFromCm(value * cmPerSourceUnit),
    value => planLengthToCm(value) / cmPerSourceUnit);
}

/** A visual unit square, not the physical size of the pictured building. */
export function imageFrame(width, height, longSideCm) {
  const visualSpan = Math.max(width, height);
  if (!(Number.isFinite(visualSpan) && width > 0 && height > 0)) throw new SourceFrameError();
  if (longSideCm !== undefined) return physicalFrame([[0, 0], [width, height]], longSideCm / visualSpan);
  return createFrame([[0, 0], [width, height]], value => value / visualSpan, value => value * visualSpan);
}
