import { DataTexture, DataUtils, HalfFloatType, RedFormat } from 'three';

// Photometric controls use the real material, lighting and texture sampler.
// Exact half intensity makes the grain multiplier one on every fragment.
export function neutralGrain() {
  const tile = new DataTexture(new Uint16Array([DataUtils.toHalfFloat(.5)]), 1, 1, RedFormat, HalfFloatType);
  tile.needsUpdate = true;
  return tile;
}
