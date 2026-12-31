import { Frustum, Group, InstancedMesh, LessEqualDepth, Matrix4, Mesh, MeshStandardMaterial,
  type Camera, type Material } from 'three';

type Candidate = { part: Mesh; original: Material };
type Batch = { mesh: InstancedMesh; sources: Mesh[]; slots: Mesh[] };

// Three transforms instance normals assuming orthogonal axes and a positive
// determinant. Leave mirrors, degenerate transforms and shear on the old path.
function supported(matrix: Matrix4): boolean {
  const e = matrix.elements;
  const length = (i: number) => Math.hypot(e[i], e[i + 1], e[i + 2]);
  return matrix.determinant() > .999999 * length(0) * length(4) * length(8);
}

/** Only combine complete sets of the remaining opaque parts. Keep the
 * relative order of each part and any previously baked siblings, including
 * panels which touch at a seam. No cross-placement depth ties are allowed. */
export class StockInstances {
  private readonly batches: Batch[] = [];
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();

  build(placements: Candidate[][], baked: Map<Mesh, number>, output: Group): void {
    const groups = new Map<string, Mesh[][]>();
    for (const parts of placements) {
      const remaining: Mesh[] = [];
      const signature = [];
      let valid = true;
      for (const {part, original} of parts) {
        const merged = baked.get(part);
        if (merged !== undefined) {
          signature.push({ order: merged, key: merged });
          continue;
        }
        const paint = part.material;
        if (Array.isArray(paint)) { valid = false; break; }
        if (paint.transparent) continue;
        if (!(paint instanceof MeshStandardMaterial) || !paint.visible || paint.opacity !== 1 ||
            paint.alphaMap || paint.alphaTest || !paint.depthWrite || !paint.depthTest ||
            paint.depthFunc !== LessEqualDepth || paint.polygonOffset || part.renderOrder ||
            part.morphTargetInfluences || !supported(part.matrixWorld)) {
          valid = false;
          break;
        }
        // Clones of the same authored material share all PBR inputs. A finish
        // can replace only the tint and base map. Keep both in the key.
        signature.push({ order: paint.id, key: [remaining.length, part.geometry.id,
          original.id, paint.map?.id, ...paint.color.toArray()] });
        remaining.push(part);
      }
      if (!valid || !remaining.length) continue;
      const key = JSON.stringify(signature.sort((a,b) => a.order - b.order).map(s => s.key));
      const rows = groups.get(key) ?? [];
      rows.push(remaining);
      groups.set(key, rows);
    }
    for (const rows of groups.values()) {
      if (rows.length < 2) continue;
      rows[0].forEach((first, column) => {
        const sources = rows.map(row => row[column]);
        const mesh = new InstancedMesh(first.geometry, first.material, sources.length);
        mesh.userData.plan3dPick = { occludes: false };
        mesh.userData.hpLightTransparent = true;
        mesh.frustumCulled = false; // culled per original mesh below
        for (const [i, source] of sources.entries()) {
          source.layers.disableAll(); // retain the exact picking geometry
          mesh.setMatrixAt(i, source.matrixWorld);
        }
        this.batches.push({ mesh, sources, slots: sources.slice() });
        output.add(mesh);
      });
    }
  }

  prepare(camera?: Camera): void {
    if (!this.batches.length) return;
    // A room capture uses six cameras. Include every source for that pass,
    // then the normal preparation applies the viewport's frustum again.
    if (camera) this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const {mesh, sources, slots} of this.batches) {
      let count = 0, changed = false;
      for (const source of sources) {
        if (camera && !this.frustum.intersectsObject(source)) continue;
        if (slots[count] !== source) {
          slots[count] = source;
          mesh.setMatrixAt(count, source.matrixWorld);
          changed = true;
        }
        count++;
      }
      mesh.count = count;
      mesh.visible = count > 0;
      if (changed) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  clear(): void {
    // The catalog owns geometry and the original meshes own materials.
    for (const {mesh} of this.batches) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    this.batches.length = 0;
  }
}
