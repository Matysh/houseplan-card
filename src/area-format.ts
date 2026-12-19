import { polygonArea } from './logic';
import { renderAreaToM2 } from './physical-coordinates';

/** View-safe area helpers kept separate from the lazy resize implementation. */
export function areaM2(poly: number[][]): number {
  return renderAreaToM2(polygonArea(poly));
}

export function formatArea(m2: number, imperial: boolean): string {
  if (imperial) return `${Math.round(m2 * 10.7639)} ft²`;
  return `${(Math.round(m2 * 10) / 10).toFixed(1)} m²`;
}
