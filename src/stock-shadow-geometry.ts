/** Cached, bounded surface proxies for physical (lamp and sun) shadows.
 * The visible GLB and the separate contact/floor masks are never modified. */
import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh,
  MeshBasicMaterial, Triangle, Vector3, type Material } from 'three';
import type { LoadedModelAsset } from './model-assets';

const RESOLUTION = 24;
const cache = new WeakMap<LoadedModelAsset, Group>();

export function disposeStockShadowGeometry(asset: LoadedModelAsset): void {
  const proxy = cache.get(asset);
  if (!proxy) return;
  proxy.traverse(object => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      // Cutout meshes borrow the asset material; the asset owns its lifetime.
      if (object.userData.stockShadowSolid) (object.material as Material).dispose();
    }
  });
  cache.delete(asset);
  asset.disposePhysicalShadow = undefined;
}

export function stockShadowGeometry(asset: LoadedModelAsset): Group {
  const previous = cache.get(asset);
  if (previous) return previous;
  const group = new Group();
  const n = RESOLUTION, length = n ** 3, occupied = new Uint8Array(length);
  const index = (x: number, y: number, z: number) => x + n * (y + n * z);
  const exact: number[] = [];
  const triangle = new Triangle(), bounds = new Box3(), cell = new Box3();
  const size = new Vector3(...asset.size), min = new Vector3(...asset.min);
  const grid = new Vector3(n / size.x, n / size.y, n / size.z);
  asset.scene.updateMatrixWorld(true);
  asset.scene.traverseVisible(object => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry, positions = geometry.getAttribute('position');
    if (!positions) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const count = geometry.index?.count ?? positions.count;
    const ranges = Array.isArray(object.material) && geometry.groups.length ? geometry.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const range of ranges) {
      const material = materials[range.materialIndex ?? 0] as MeshBasicMaterial;
      if (!material?.visible || material.opacity === 0 || (material.transparent && !material.alphaTest)) continue;
      const start = Math.max(range.start, geometry.drawRange.start);
      const end = Math.min(range.start + range.count, geometry.drawRange.start + geometry.drawRange.count, count);
      if (material.alphaTest > 0) {
        // A voxel cannot encode a texture/vertex-alpha hole. Keep this range
        // exact, including UVs, colors and the source cutoff, in the depth pass.
        const cutout = geometry.clone(); cutout.clearGroups(); cutout.setDrawRange(start, end - start);
        const mesh = new Mesh(cutout, material);
        mesh.matrixAutoUpdate = false; mesh.matrix.copy(object.matrixWorld);
        group.add(mesh);
        continue;
      }
      for (let i = start; i + 2 < end; i += 3) {
        for (const [j, point] of [triangle.a, triangle.b, triangle.c].entries()) {
          point.fromBufferAttribute(positions, geometry.index ? geometry.index.getX(i + j) : i + j)
            .applyMatrix4(object.matrixWorld);
          exact.push(point.x, point.y, point.z);
          point.sub(min).multiply(grid);
        }
        bounds.setFromPoints([triangle.a, triangle.b, triangle.c]);
        const lo = bounds.min, hi = bounds.max;
        for (let z = Math.min(n - 1, Math.max(0, Math.floor(lo.z))); z <= Math.min(n - 1, Math.floor(hi.z)); z++)
          for (let y = Math.min(n - 1, Math.max(0, Math.floor(lo.y))); y <= Math.min(n - 1, Math.floor(hi.y)); y++)
            for (let x = Math.min(n - 1, Math.max(0, Math.floor(lo.x))); x <= Math.min(n - 1, Math.floor(hi.x)); x++) {
              const k = index(x, y, z);
              if (occupied[k]) continue;
              cell.min.set(x, y, z); cell.max.set(x + 1, y + 1, z + 1);
              if (cell.intersectsTriangle(triangle)) occupied[k] = 1;
            }
      }
    }
  });
  // Fill enclosed solid interiors, while preserving all exterior-connected
  // gaps (under tables, beside a headboard, between chair legs).
  const exterior = new Uint8Array(length), queue: number[] = [];
  const visit = (x: number, y: number, z: number) => {
    const k = index(x, y, z);
    if (!occupied[k] && !exterior[k]) { exterior[k] = 1; queue.push(k); }
  };
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    visit(0, a, b); visit(n - 1, a, b); visit(a, 0, b); visit(a, n - 1, b); visit(a, b, 0); visit(a, b, n - 1);
  }
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i], x = k % n, y = Math.floor(k / n) % n, z = Math.floor(k / (n * n));
    if (x) visit(x - 1, y, z); if (x < n - 1) visit(x + 1, y, z);
    if (y) visit(x, y - 1, z); if (y < n - 1) visit(x, y + 1, z);
    if (z) visit(x, y, z - 1); if (z < n - 1) visit(x, y, z + 1);
  }
  for (let k = 0; k < length; k++) if (!exterior[k]) occupied[k] = 1;
  const vertices: number[] = [];
  // Greedy face rectangles: a box still costs only twelve triangles. Internal
  // faces disappear; preprocessing and geometry are shared by all instances.
  for (let d = 0; d < 3; d++) for (const sign of [-1, 1]) for (let plane = 0; plane <= n; plane++) {
    const u = (d + 1) % 3, v = (d + 2) % 3, mask = new Uint8Array(n * n);
    const at = (depth: number, a: number, b: number) => {
      if (depth < 0 || depth >= n) return 0;
      const p = [0, 0, 0]; p[d] = depth; p[u] = a; p[v] = b;
      return occupied[index(p[0], p[1], p[2])];
    };
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++)
      mask[a + n * b] = at(plane - (sign === 1 ? 1 : 0), a, b) && !at(plane - (sign === 1 ? 0 : 1), a, b) ? 1 : 0;
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
      if (!mask[a + n * b]) continue;
      let w = 1, h = 1;
      while (a + w < n && mask[a + w + n * b]) w++;
      outer: while (b + h < n) {
        for (let j = 0; j < w; j++) if (!mask[a + j + n * (b + h)]) break outer;
        h++;
      }
      for (let y = 0; y < h; y++) mask.fill(0, a + n * (b + y), a + w + n * (b + y));
      const corners = [[a, b], [a + w, b], [a + w, b + h], [a, b + h]];
      for (const corner of sign === 1 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) {
        const p = [0, 0, 0]; p[d] = plane; p[u] = corners[corner][0]; p[v] = corners[corner][1];
        vertices.push(...p.map((value, axis) => asset.min[axis] + value / n * asset.size[axis]));
      }
    }
  }
  // Never inflate a small/slanted source into a more expensive voxel surface.
  if (vertices.length) {
    const geometry = new BufferGeometry(); geometry.setAttribute('position', new Float32BufferAttribute(vertices.length <= exact.length ? vertices : exact, 3));
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
    mesh.userData.stockShadowSolid = true; group.add(mesh);
  }
  cache.set(asset, group);
  asset.disposePhysicalShadow = () => disposeStockShadowGeometry(asset);
  return group;
}
