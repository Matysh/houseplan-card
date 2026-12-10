import { Box3, Float32BufferAttribute, Mesh, type BufferGeometry } from 'three';
import type { LoadedModelAsset } from './model-assets';

type Preparation = 'plain' | 'lit' | 'contrast-alpha';
const preparedByAsset = new WeakMap<LoadedModelAsset, Map<BufferGeometry, Map<Preparation, BufferGeometry>>>();
const stockOwned = new WeakSet<BufferGeometry>();
const ambiguousDepth = new WeakMap<LoadedModelAsset, Set<BufferGeometry>>();

/** A textured primitive that interpenetrates another part of its source GLB
 * keeps the original draw order. Precompute this from decoded local bounds
 * once, and conservatively exclude a geometry shared by any such part. */
export function stockPrimitiveSeparated(asset: LoadedModelAsset, source: BufferGeometry): boolean {
  let excluded = ambiguousDepth.get(asset);
  if (!excluded) {
    const parts: { geometry: BufferGeometry; bounds: Box3 }[] = [];
    asset.scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const geometry: BufferGeometry = object.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry.boundingBox) parts.push({
        geometry, bounds: geometry.boundingBox.clone().applyMatrix4(object.matrixWorld),
      });
    });
    const overlaps = (a: Box3, b: Box3) => {
      const epsilon = 1e-5;
      const axes = ['x', 'y', 'z'] as const;
      const overlap = axes.map(axis => Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]));
      if (overlap.some(span => span < -epsilon)) return false;
      const broadAxes = overlap.filter(span => span > epsilon).length;
      // Coplanar decals or single-sided panels can have no AABB thickness.
      // A shared face with a flat part still has area and can tie in depth.
      return broadAxes === 3 || broadAxes === 2 && axes.some((axis, i) => overlap[i] <= epsilon &&
        (a.max[axis] - a.min[axis] <= epsilon || b.max[axis] - b.min[axis] <= epsilon));
    };
    excluded = new Set(parts.filter(a => parts.some(b => a !== b && overlaps(a.bounds, b.bounds)))
      .map(part => part.geometry));
    ambiguousDepth.set(asset, excluded);
  }
  return !excluded.has(source);
}

function prepare(source: BufferGeometry, kind: Preparation): BufferGeometry {
  const geometry = source.clone();
  const previous = geometry.getAttribute('color');
  if (kind === 'contrast-alpha') {
    const rgba = new Float32BufferAttribute(new Float32Array(previous.count * 4).fill(1), 4);
    for (let i = 0; i < previous.count; i++) rgba.setW(i, previous.getW(i));
    geometry.setAttribute('color', rgba);
  } else if (kind === 'lit') {
    if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    const channels = previous?.itemSize === 4 ? 4 : 3;
    const colors = new Float32Array(normals.count * channels);
    for (let i = 0; i < normals.count; i++) {
      const shade = .76 + .20 * Math.max(0, normals.getY(i)) + .08 * normals.getX(i) - .08 * normals.getZ(i);
      colors[i * channels] = (previous?.getX(i) ?? 1) * shade;
      colors[i * channels + 1] = (previous?.getY(i) ?? 1) * shade;
      colors[i * channels + 2] = (previous?.getZ(i) ?? 1) * shade;
      if (channels === 4) colors[i * channels + 3] = previous.getW(i);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, channels));
  }
  return geometry;
}

export function prepareModelGeometry(source: BufferGeometry, lit: boolean, contrast: boolean,
  stockAsset?: LoadedModelAsset): BufferGeometry {
  const kind: Preparation = contrast ? source.getAttribute('color')?.itemSize === 4 ? 'contrast-alpha' : 'plain'
    : lit ? 'lit' : 'plain';
  // User GLBs keep the existing independent prepared buffers and shading path.
  if (!stockAsset) return prepare(source, kind);
  if (kind === 'plain') {
    stockOwned.add(source);
    return source;
  }
  let bySource = preparedByAsset.get(stockAsset);
  if (!bySource) {
    preparedByAsset.set(stockAsset, bySource = new Map());
    stockAsset.disposeCatalogGeometry = () => disposePreparedStockGeometry(stockAsset);
  }
  let variants = bySource.get(source);
  if (!variants) bySource.set(source, variants = new Map());
  let geometry = variants.get(kind);
  if (!geometry) {
    geometry = prepare(source, kind);
    variants.set(kind, geometry);
    stockOwned.add(geometry);
  }
  return geometry;
}

export function disposePlacementGeometry(geometry: BufferGeometry): void {
  if (!stockOwned.has(geometry)) geometry.dispose();
}

function disposePreparedStockGeometry(asset: LoadedModelAsset): void {
  const prepared = preparedByAsset.get(asset);
  preparedByAsset.delete(asset);
  if (prepared) for (const variants of prepared.values()) {
    for (const geometry of variants.values()) geometry.dispose();
  }
}
