import type { LedStripModel } from './types';
import { isClosedStrip, type Pt } from './led-strip-geometry';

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
