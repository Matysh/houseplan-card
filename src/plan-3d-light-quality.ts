/** Shared light-map budget. Geometry and centimetres, never the editor grid
 * pitch, determine detail. Camera motion reuses these bounded world maps. */
export const LIGHT_MASK_MAX_EDGE = 2048;
export const LIGHT_MASK_PAD = 2;
export const POINT_SHADOW_SOFTNESS_CM = 2;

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
