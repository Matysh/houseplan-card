import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Frustum, Group, Matrix4, Mesh, Sphere, Vector3, Vector4,
  WebGLCoordinateSystem, type Camera, type Line, type Material, type MeshBasicMaterial, type Object3D,
  type Points, type Scene, type Sprite } from 'three';

type Surface = Mesh<BufferGeometry, MeshBasicMaterial>;
type Sortable = Mesh | Line | Points | Sprite;
type Stream = 'furniture' | 'outline';
type Source = { mesh: Surface; start: number; count: number; layers: number; stream: Stream };
type Item = { object: Sortable; depth: number; center: Vector3; source?: Source };

// Bound the extra CPU/GPU geometry independently of the size of the floor.
const MAX_VERTICES = 220_000;
const MAX_BATCHES = 128;
const IDENTITY = new Matrix4();

function isSortable(object: Object3D): object is Sortable {
  return (object as Mesh).isMesh || (object as Line).isLine
    || (object as Points).isPoints || (object as Sprite).isSprite;
}

function blends(material: Material | undefined) {
  return !!material?.visible && material.transparent
    && ((material as Material & { transmission?: number }).transmission ?? 0) <= 0;
}

export function installFurnitureBatchPaint(material: MeshBasicMaterial): MeshBasicMaterial {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer);
    // Every vertex of an authored triangle has the original material
    // values. A flat varying avoids changing those values by interpolation.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 hpFurniturePaint; flat varying vec4 vHpFurniturePaint;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvHpFurniturePaint = hpFurniturePaint;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying vec4 vHpFurniturePaint;')
      .replace('#include <color_fragment>', 'diffuseColor = vHpFurniturePaint;\n#include <color_fragment>');
  };
  material.customProgramCacheKey = () => key.call(material) + ':furniture-paint';
  return material;
}

/** Reproduce renderer ordering without joining across another transparent
 * object or paint state. Pick and the architectural BSP keep the originals. */
export class Plan3dFurnitureBatches {
  readonly group = new Group();
  private readonly sources = new Map<Object3D, Source>();
  private readonly hidden = new Set<Source>();
  private readonly batches: Surface[] = [];
  private readonly projection = new Matrix4();
  private readonly frustum = new Frustum();
  private readonly projected = new Vector4();
  private readonly anchor = new Vector3();
  private readonly items: Item[] = [];
  private readonly itemsByObject = new WeakMap<Sortable, Item>();
  private position?: BufferAttribute;
  private normal?: BufferAttribute;
  private paint?: BufferAttribute;
  private order?: BufferAttribute;
  private usedIndices = 0;
  private readonly materials = new Map<Stream,MeshBasicMaterial>();
  private lastSources: readonly Surface[] = [];
  private lastOutlines: readonly Surface[] = [];

  constructor(private readonly makeMaterial: () => MeshBasicMaterial,
    private readonly makeOutline?: () => MeshBasicMaterial) {
    this.group.name = 'houseplan:furniture-batches';
  }

  setSources(meshes: readonly Surface[], outlines: readonly Surface[] = []): void {
    const same = (a: readonly Surface[], b: readonly Surface[]) => a.length===b.length && a.every((mesh,i)=>mesh===b[i]);
    if (same(meshes,this.lastSources) && same(outlines,this.lastOutlines)) return;
    this.clear();
    this.lastSources = meshes;
    this.lastOutlines = outlines;
    const live: {mesh:Surface;stream:Stream}[] = [];
    let count = 0;
    const take = (parts: readonly Surface[], stream: Stream, stride: number) => {
      for (let i = 0; i < parts.length && count < MAX_VERTICES; i += stride) {
        const unit = parts.slice(i, i + stride).filter(mesh => mesh.material.visible);
        let size = 0;
        for (const { geometry } of unit) {
          const pos = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
          if (!(pos instanceof BufferAttribute) || !(normal instanceof BufferAttribute)
            || pos.itemSize !== 3 || normal.itemSize !== 3 || normal.count !== pos.count
            || geometry.index || geometry.drawRange.start || geometry.drawRange.count !== Infinity) {
            size = Infinity;
            break;
          }
          size += pos.count;
        }
        // Skipped originals stay in the depth sort as barriers between runs.
        if (count + size > MAX_VERTICES) continue;
        count += size;
        for (const mesh of unit) if (mesh.geometry.getAttribute('position').count) live.push({ mesh, stream });
      }
    };
    take(meshes, 'furniture', 1);
    // presentOutlines adds/removes the side and rim together, in that order.
    if (this.makeOutline) take(outlines, 'outline', 2);
    if (live.length < 2) return;
    const positions = new Float32Array(count * 3);
    const normals = new Float32Array(count * 3);
    const rgba = new Float32Array(count * 4);
    let start = 0;
    for (const {mesh,stream} of live) {
      const { geometry, material } = mesh;
      const pos = geometry.getAttribute('position');
      const normal = geometry.getAttribute('normal');
      positions.set(pos.array, start * 3);
      normals.set(normal.array, start * 3);
      const { r, g, b } = material.color;
      for (let i = start * 4, end = (start + pos.count) * 4; i < end; i += 4) {
        rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = material.opacity;
      }
      this.sources.set(mesh, { mesh, start, count: pos.count, layers: mesh.layers.mask, stream });
      start += pos.count;
    }
    this.position = new BufferAttribute(positions, 3);
    this.normal = new BufferAttribute(normals, 3);
    this.paint = new BufferAttribute(rgba, 4);
    this.order = new BufferAttribute(new Uint32Array(count), 1).setUsage(DynamicDrawUsage);
  }

  prepare(scene: Scene, camera: Camera): void {
    const index = this.order;
    if (!index) return;
    this.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection, WebGLCoordinateSystem, camera.reversedDepth);
    const reverse = camera.reversedDepth ? -1 : 1;
    const items = this.items;
    items.length = 0;
    const inspect = (object: Object3D, order: number) => {
      if (!object.visible || object === this.group) return;
      const original = this.sources.get(object);
      const visible = ((original?.layers ?? object.layers.mask) & camera.layers.mask) !== 0;
      if (visible && (object as Group).isGroup) order = object.renderOrder;
      if (visible && order === 0 && object.renderOrder === 0 && isSortable(object)
        && (Array.isArray(object.material)
          ? object.geometry.groups.some(group => blends((object.material as Material[])[group.materialIndex!]))
          : blends(object.material))
        && (!object.frustumCulled || object.intersectsFrustum(this.frustum))) {
        let item = this.itemsByObject.get(object);
        if (!item) {
          item = { object, depth: 0, center: new Vector3() };
          this.itemsByObject.set(object, item);
        }
        const { center } = item;
        if ((object as Sprite).isSprite) center.setFromMatrixPosition(object.matrixWorld);
        else {
          // Instanced and skinned meshes may supply a sphere of their own.
          const subject = object as typeof object & { boundingSphere?: Sphere | null; computeBoundingSphere?(): void };
          if (subject.boundingSphere === null) subject.computeBoundingSphere?.();
          if (!object.geometry.boundingSphere) object.geometry.computeBoundingSphere();
          center.copy((subject.boundingSphere ?? object.geometry.boundingSphere)!.center).applyMatrix4(object.matrixWorld);
        }
        item.depth = this.depth(center) * reverse;
        item.source = original && object.matrixWorld.equals(IDENTITY) ? original : undefined;
        if (Number.isFinite(item.depth)) items.push(item);
      }
      for (const child of object.children) inspect(child, order);
    };
    inspect(scene, 0);
    items.sort((a, b) => b.depth - a.depth || a.object.id - b.object.id);
    const added = new Set<Source>();
    let active = 0, cursor = 0, dirty = false;
    for (let i = 0; i < items.length;) {
      const stream=items[i].source?.stream;
      if (!stream) { i++; continue; }
      const start = i;
      do { i++; } while (items[i]?.source?.stream===stream);
      const count = i - start;
      if (count < 2 || active === MAX_BATCHES) continue;
      const after = items[i]?.depth ?? -Infinity, before = items[start - 1]?.depth ?? Infinity;
      // Join only if a real sort key fits between the surrounding objects.
      // When depths tie at a foreign surface, do not depend on the new id
      // of the generated mesh to break the tie.
      this.anchor.copy(items[start].center).lerp(items[i - 1].center, .5);
      const depth = this.depth(this.anchor) * reverse;
      if (!(depth < before && depth > after)) continue;
      const batch = this.batches[active] ?? this.addBatch(stream);
      batch.material=this.materialFor(stream);
      batch.userData.plan3dBatchKind=stream;
      active++;
      const begin = cursor;
      for (let j = start; j < i; j++) {
        const source = items[j].source!;
        added.add(source);
        // The previous live prefix consists of whole, disjoint ranges.
        // A matching first vertex identifies the entire unchanged range.
        // Never trust the stale tail after a shorter frame (or initial zeros).
        if (cursor >= this.usedIndices || index.getX(cursor) !== source.start) {
          for (let k = 0; k < source.count; k++) index.setX(cursor + k, source.start + k);
          dirty = true;
        }
        cursor += source.count;
      }
      batch.geometry.setDrawRange(begin, cursor - begin);
      batch.geometry.boundingSphere!.center.copy(this.anchor);
      batch.visible = true;
    }
    this.usedIndices = cursor;
    if (dirty) index.needsUpdate = true;
    for (let i = active; i < this.batches.length; i++) this.batches[i].visible = false;
    for (const source of this.hidden) if (!added.has(source)) source.mesh.layers.mask = source.layers;
    this.hidden.clear();
    for (const source of added) {
      source.mesh.layers.mask = 0;
      this.hidden.add(source);
    }
    // The sort cache is weak; do not keep removed foreign surfaces alive.
    items.length = 0;
  }

  private depth(center: Vector3): number {
    // Three sorts by clip-space z (before the perspective divide).
    return this.projected.set(center.x, center.y, center.z, 1).applyMatrix4(this.projection).z;
  }

  private addBatch(stream: Stream): Surface {
    const geometry = new BufferGeometry()
      .setAttribute('position', this.position!)
      .setAttribute('normal', this.normal!)
      .setAttribute('hpFurniturePaint', this.paint!)
      .setIndex(this.order!);
    geometry.boundingSphere = new Sphere();
    const batch = new Mesh(geometry, this.materialFor(stream));
    batch.frustumCulled = false;
    batch.userData.plan3dPick = { occludes: false };
    batch.userData.plan3dDerivedPaint = true;
    this.group.add(batch);
    this.batches.push(batch);
    return batch;
  }

  private materialFor(stream: Stream): MeshBasicMaterial {
    let material=this.materials.get(stream);
    if (!material) {
      material=stream==='outline' ? this.makeOutline!() : this.makeMaterial();
      this.materials.set(stream,material);
    }
    return material;
  }

  /** Let a room capture draw the source meshes instead of the current view's batches. */
  suspend(): (() => void) | undefined {
    if (!this.hidden.size) return;
    const visible = this.group.visible;
    this.group.visible = false;
    for (const source of this.hidden) source.mesh.layers.mask = source.layers;
    return () => {
      for (const source of this.hidden) source.mesh.layers.mask = 0;
      this.group.visible = visible;
    };
  }

  clear(): void {
    for (const source of this.hidden) source.mesh.layers.mask = source.layers;
    this.hidden.clear();
    this.sources.clear();
    for (const batch of this.batches) batch.geometry.dispose();
    this.batches.length = 0;
    this.group.clear();
    this.position = this.normal = this.paint = this.order = undefined;
    this.usedIndices = 0;
    this.lastSources = [];
    this.lastOutlines = [];
  }

  dispose(): void {
    this.clear();
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
  }
}
