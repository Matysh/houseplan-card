import {
  DataTexture,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  LinearFilter,
  LinearMipmapLinearFilter,
} from 'three';
import { tileData, tileSize, type FurniturePattern } from './furniture-patterns';
const textures = new Map<FurniturePattern, DataTexture>();
export function patternTexture(key: FurniturePattern) {
  if (key === 'solid') return null;
  let t = textures.get(key);
  if (!t) {
    const data = tileData(key)!,
      rgba = new Uint8Array(data.length * 4);
    for (let i = 0; i < data.length; i++) {
      rgba.fill(data[i], 4 * i, 4 * i + 3);
      rgba[4 * i + 3] = 255;
    }
    t = new DataTexture(rgba, tileSize, tileSize, RGBAFormat);
    t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.flipY = false;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.needsUpdate = true;
    textures.set(key, t);
  }
  return t;
}
