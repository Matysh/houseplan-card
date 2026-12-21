import type { LedStripModel } from './types';
import { isClosedStrip, type Pt } from './led-strip-geometry';

/** When the existing drag operation closes a strip, both stored endpoint
 * entries now represent the first node. The server still rejects bad imports. */
export function withLedStripPoints(strip: LedStripModel, points: [number, number][]): LedStripModel {
  const heights = strip.heights_cm;
  if (!heights || !isClosedStrip(points) || heights[0] === heights[points.length - 1]) return { ...strip, points };
  const heights_cm = [...heights];
  heights_cm[points.length - 1] = heights_cm[0] ?? null;
  return { ...strip, points, heights_cm: heights_cm.some(h => h != null) ? heights_cm : undefined };
}

/** The repeated endpoint is the same editable node, not an independent height. */
export function setLedNodeHeight(strip: LedStripModel, index: number, height?: number): LedStripModel {
  const closed = isClosedStrip(strip.points.map(([x,y]): Pt => [x,y]));
  if (!Number.isInteger(index) || index < 0 || index >= strip.points.length - Number(closed)
    || height !== undefined && (!Number.isFinite(height) || height < -600 || height > 600)
    || (strip.heights_cm?.[index] ?? undefined) === height) return strip;
  const heights_cm=strip.points.map((_,i)=>i === index ? height ?? null : strip.heights_cm?.[i] ?? null);
  if (closed && index === 0) heights_cm[heights_cm.length-1]=heights_cm[0];
  const changed={...strip,heights_cm};
  if (heights_cm.every(h=>h==null)) return { ...strip, heights_cm: undefined };
  return changed;
}
