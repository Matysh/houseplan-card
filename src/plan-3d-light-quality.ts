import { pointInPolygon, polygonArea } from './logic';
import { renderLengthToCm } from './physical-coordinates';
import type { Plan3dLight } from './plan-3d-light-field';

/** Shared light-map budget. Geometry and centimetres, never the editor grid
 * pitch, determine detail. Camera motion reuses these bounded world maps. */
export const LIGHT_MASK_MAX_EDGE = 2048;
export const LIGHT_MASK_PAD = 2;
export const POINT_SHADOW_SOFTNESS_CM = 2;
const REDUCED_POINT_SHADOW_LIMIT = 5;

export function reducedPointShadowIds(sources: readonly Plan3dLight[],
  roomContours: readonly number[][][]): readonly string[] {
  const lamps = sources.flatMap(source => source.id && !source.sun && !source.ribbon
    && source.radius > 0 && source.intensity > 0 && source.points.length
    ? [{ id: source.id, power: source.intensity * relativeLightPower(renderLengthToCm(source.radius)), point: source.points[0] }]
    : []);
  lamps.sort((a, b) => b.power - a.power || a.id.localeCompare(b.id));
  // The innermost contour owns lamps in nested rooms, regardless of room order.
  const rooms = roomContours.filter(poly => poly.length >= 3)
    .map(poly => ({ poly, area: polygonArea(poly) })).sort((a, b) => a.area - b.area);
  const chosen = new Set<string>();
  const covered = new Set<number>();
  for (const lamp of lamps) {
    if (chosen.size === REDUCED_POINT_SHADOW_LIMIT) break;
    const point = [...lamp.point];
    const room = rooms.findIndex(({ poly }) => pointInPolygon(point, poly));
    if (room < 0 || covered.has(room)) continue;
    covered.add(room);
    chosen.add(lamp.id);
  }
  for (const lamp of lamps) {
    if (chosen.size === REDUCED_POINT_SHADOW_LIMIT) break;
    chosen.add(lamp.id);
  }
  return [...chosen];
}

/** Relative power. The stored 3 m default is 1, the 30 cm LED default is 2/11. */
export function relativeLightPower(radiusCm: number): number {
  return 2 * radiusCm / (radiusCm + 300);
}

export function lightMaskTileSize(extents: readonly number[], unitsPerCm: number, sources: number): number {
  const dimension = Math.max(1, Math.ceil(Math.sqrt(sources)));
  const budget = 2 ** Math.floor(Math.log2(LIGHT_MASK_MAX_EDGE / dimension));
  const longestCm = Math.max(1, ...extents) / Math.max(unitsPerCm, .000001);
  // About one centimetre per texel, up to 512 per source. The shader handles
  // the remaining sub-texel footprint instead of exposing the raster grid.
  const wanted = 2 ** Math.ceil(Math.log2(longestCm + 2 * LIGHT_MASK_PAD));
  return Math.max(8, Math.min(512, budget, Math.max(128, wanted)));
}
