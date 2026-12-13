import { Box3, Float32BufferAttribute, Matrix4, Mesh, Vector3, type BufferGeometry } from 'three';
import type { LoadedModelAsset } from './model-assets';

type Preparation = 'plain' | 'physical' | 'lit' | 'contrast-alpha';
type Axis = 'x' | 'y' | 'z';
const axes: readonly Axis[] = ['x', 'y', 'z'];
const preparedByAsset = new WeakMap<LoadedModelAsset, Map<BufferGeometry, Map<Preparation, BufferGeometry>>>();
const stockOwned = new WeakSet<BufferGeometry>();
const ambiguousDepth = new WeakMap<LoadedModelAsset, Set<BufferGeometry>>();
const contactMargin = 1e-5;

interface Surface { bounds: Box3; normal: Vector3; points: [Vector3, Vector3, Vector3]; }
interface ModelPart {
  geometry: BufferGeometry;
  world: Matrix4;
  bounds: Box3;
  surfaces?: Surface[];
}

function partSurfaces(part: ModelPart): Surface[] {
  if (part.surfaces) return part.surfaces;
  const { geometry, world } = part;
  const position = geometry.getAttribute('position'), index = geometry.getIndex();
  const vertex = (i: number) => new Vector3().fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(world);
  const surfaces: Surface[] = [];
  for (let i = 0, count = index?.count ?? position.count; i + 2 < count; i += 3) {
    const points: Surface['points'] = [vertex(i), vertex(i + 1), vertex(i + 2)];
    const [a,b,c] = points;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    if (normal.lengthSq() > .5) surfaces.push({ bounds: new Box3().setFromPoints(points).expandByScalar(contactMargin),
      normal, points });
  }
  return part.surfaces = surfaces;
}

function couldTieAtDepth(a: ModelPart, b: ModelPart): boolean {
  const overlap = axes.map(axis =>
    Math.min(a.bounds.max[axis], b.bounds.max[axis]) - Math.max(a.bounds.min[axis], b.bounds.min[axis]));
  if (overlap.some(span => span < -contactMargin)) return false;
  // Closed contact (including thin walls, panels and decals) is always
  // ambiguous. Keep both pieces on their original ordered GPU transforms.
  if (overlap.some(span => span <= contactMargin)) return true;
  // Overlapping volume bounds alone do not prove coincident faces. For
  // oblique crossings there is no shared plane with an order-dependent fill.
  // Look for nearly parallel faces with intersecting bounds and a plane
  // that cannot separate them, conservatively including near-parallel cases.
  const axis = axes[overlap.indexOf(Math.max(...overlap))];
  const ordered = (part: ModelPart) => [...partSurfaces(part)].sort((P,Q) => P.bounds.min[axis] - Q.bounds.min[axis]);
  const first = ordered(a), second = ordered(b);
  const active = new Set<Surface>();
  const straddles = (P: Surface, Q: Surface) => {
    const d = P.normal.dot(P.points[0]);
    const [u,v,w] = Q.points.map(point => P.normal.dot(point) - d);
    return Math.min(u,v,w) <= contactMargin && Math.max(u,v,w) >= -contactMargin;
  };
  let next = 0, remainingChecks = 200_000;
  for (const A of first) {
    while (next < second.length && second[next].bounds.min[axis] <= A.bounds.max[axis]) active.add(second[next++]);
    for (const B of active) {
      if (B.bounds.max[axis] < A.bounds.min[axis]) { active.delete(B); continue; }
      if (--remainingChecks <= 0) return true;
      if (A.bounds.intersectsBox(B.bounds) && Math.abs(A.normal.dot(B.normal)) >= .995 &&
          straddles(A,B) && straddles(B,A)) return true;
    }
  }
  return false;
}

/** Leave any primitive with order-dependent faces in its source GLB out
 * of world-space batches. Classify once per decoded asset. */
export function stockPrimitiveSeparated(asset: LoadedModelAsset, source: BufferGeometry): boolean {
  let excluded = ambiguousDepth.get(asset);
  if (!excluded) {
    const parts: ModelPart[] = [];
    asset.scene.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const geometry: BufferGeometry = object.geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry.boundingBox) parts.push({
        geometry, world: object.matrixWorld, bounds: geometry.boundingBox.clone().applyMatrix4(object.matrixWorld),
      });
    });
    excluded = new Set();
    for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i], b = parts[j];
      if (excluded.has(a.geometry) && excluded.has(b.geometry)) continue;
      if (couldTieAtDepth(a,b)) {
        excluded.add(a.geometry);
        excluded.add(b.geometry);
      }
    }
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
  } else if (kind === 'lit' || kind === 'physical') {
    if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
    const normals = geometry.getAttribute('normal');
    const channels = previous?.itemSize === 4 ? 4 : 3;
    const colors = new Float32Array(normals.count * channels);
    for (let i = 0; i < normals.count; i++) {
      const shade = kind === 'physical' ? 1 : .76 + .20 * Math.max(0, normals.getY(i)) + .08 * normals.getX(i) - .08 * normals.getZ(i);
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
  stockAsset?: LoadedModelAsset, physical = false): BufferGeometry {
  const kind: Preparation = contrast ? source.getAttribute('color')?.itemSize === 4 ? 'contrast-alpha' : 'plain'
    : lit ? physical ? 'physical' : 'lit' : 'plain';
  // User GLBs keep independent prepared buffers.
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
