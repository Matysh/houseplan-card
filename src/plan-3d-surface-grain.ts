import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from 'three';
import { GRID_PITCH, GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';

export type SurfaceGrain = 'floor' | 'wall';

// Neutral, periodic relief in one channel. Build the two small tiles once,
// independently of scene size, room tints, lights and camera position.
const pixels: Partial<Record<SurfaceGrain, Uint8Array>> = {};

function tile(kind: SurfaceGrain, size: number): Uint8Array {
  let seed = 1792;
  const noise = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  const data = new Uint8Array(size * size);
  const clamp = (x: number) => Math.min(255, Math.max(0, Math.round(x)));
  if (kind === 'wall') {
    // Mineral stipple with a softer, coarser layer underneath.
    const coarse = Float32Array.from({ length: 64 * 64 }, noise);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const row = (y >> 2) * 64, next = (row + 64) % coarse.length;
      const col = x >> 2, right = (col + 1) % 64;
      const u = (x % 4) / 4, v = (y % 4) / 4;
      const a = coarse[row + col] * (1 - u) + coarse[row + right] * u;
      const b = coarse[next + col] * (1 - u) + coarse[next + right] * u;
      data[y * size + x] = clamp(128 + 80 * noise() + 42 * (a + (b - a) * v));
    }
    return data;
  }

  // Sixteen courses of 20 cm boards. Stagger the end joints and bend
  // fibres with a periodic profile so both axes wrap without a tile seam.
  const length = size / 2, width = size / 16;
  for (let row = 0; row < 16; row++) {
    const shift = Math.round(row * length * .382);
    for (let board = 0; board < 2; board++) {
      const tone = 128 + 30 * noise(), phase = 3 * noise();
      const fibres = Float32Array.from({ length: 128 }, noise);
      for (let i = 0; i < length; i++) {
        const x = (shift + board * length + i) % size;
        const t = i / length * 2 * Math.PI;
        const bend = 1.8 * Math.sin(t + phase) + .55 * Math.cos(3 * t) + .16 * Math.sin(8 * t + phase);
        for (let j = 0; j < width; j++) {
          const y = row * width + j;
          const p = 24 + 2.4 * (j + bend * (1 + .6 * Math.sin(j * .17 + phase)));
          const k = Math.floor(p);
          const fibre = fibres[k] + (fibres[k + 1] - fibres[k]) * (p - k);
          const grain = 24 * fibre + 14 * Math.sin(p * .9) + 8 * noise();
          const joint = j === 0 || i === 0 ? -86 : j === 1 || i === 1 ? 12 : 0;
          data[y * size + x] = clamp(tone + grain + joint);
        }
      }
    }
  }
  return data;
}

export function grainTexture(kind: SurfaceGrain): DataTexture {
  const size = kind === 'floor' ? 512 : 256;
  const texture = new DataTexture(pixels[kind] ??= tile(kind, size), size, size, RedFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// uHpCentimeter is measured in reference-grid visual units. Geometry uses
// GRID_PITCH plan units per cell. Anchor UVs in plan space, never in
// screen space. A wall's tangent is constant across its triangulated face.
export function grainShader(kind: SurfaceGrain): string {
  const floor = kind === 'floor';
  const period = (floor ? 320 : 64) * GRID_PITCH / GRID_VISUAL_REFERENCE_CELL_CM;
  return `
    ${floor ? 'vec2 hpSurface = vHpWorld.xz;' : `
      vec2 hpTangent = vec2(-vHpNormal.z, vHpNormal.x);
      vec2 hpSurface = vec2(dot(vHpWorld.xz, hpTangent / max(length(hpTangent), .00001)), vHpWorld.y);
    `}
    // Modulate the lit result so even direct sunlight retains the grain.
    float hpGrain = texture2D(uHpGrain, hpSurface / (uHpCentimeter * ${period.toFixed(7)})).r;
    ${floor ? '' : 'if (abs(vHpNormal.y) < .01) '}outgoingLight *= 1.0 + (hpGrain - 0.5) * ${floor ? '0.61' : '0.36'};
  `;
}
