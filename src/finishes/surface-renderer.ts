import { BufferAttribute, CanvasTexture, ClampToEdgeWrapping, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace,
  type BufferGeometry, type Material, type MeshBasicMaterialParameters, type Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Plan3dLightField } from '../plan-3d-light-field';
import { planFaceMesh } from '../plan-3d-mesh';
import { finishCellDimensions, type SurfaceFinish } from '../surface-finish';
import { canSetGloss, resolveFinish } from './catalog';
import type { FinishImageSource } from './floor-renderer';
import { finishTileUv, fittedImageRect, imageBudgetScale } from './projection';
import { drawFinishTile } from './texture';
import type { FinishProjection } from './wall-faces';

type DecodedImage = { source: FinishImageSource; image?: HTMLImageElement };

export class ArchitecturalFinishMaterials {
  private readonly tessellations = new WeakMap<FinishProjection['faces'], BufferGeometry>();
  private readonly images = new Map<string, DecodedImage>();
  private readonly textures = new Map<string, CanvasTexture>();
  private readonly paints = new Map<string, Material>();
  private readonly ownedPaints = new Set<Material>();
  private imageScale = 1;

  constructor(private readonly document: Document, private readonly light: Plan3dLightField,
    private readonly unitsPerCm: number, private readonly changed: () => void) {}

  updateImages(sources: readonly FinishImageSource[], imageUses: ReadonlyMap<string, number>): Promise<void>[] {
    const pending: Promise<void>[] = [];
    const wanted = new Set(sources.map(source => source.id));
    for (const id of this.images.keys()) {
      if (!wanted.has(id)) this.images.delete(id);
    }
    const estimates = sources.map(source => ({
      width: Math.max(source.width, source.height), height: Math.max(source.width, source.height) * (imageUses.get(source.id) ?? 1),
    }));
    this.imageScale = imageBudgetScale(estimates, 12_000_000);
    for (const source of sources) {
      if (this.images.get(source.id)?.source.url === source.url) continue;
      const decoded: DecodedImage = { source };
      this.images.set(source.id, decoded);
      const image = this.document.createElement('img');
      image.src = source.url;
      pending.push(image.decode().then(() => {
        if (this.images.get(source.id) !== decoded) return;
        decoded.image = image;
        this.changed();
      }, () => {}));
    }
    return pending;
  }

  private texture(finish: SurfaceFinish, image: HTMLImageElement | undefined, width: number, height: number): CanvasTexture | undefined {
    if (finish.material === 'paint') return;
    const fit = finish.image?.fit ?? 'tile';
    const ratio = width / height;
    const key = JSON.stringify([finish.material, finish.color, finish.variant, finish.layout, finish.joint, finishCellDimensions(finish),
      finish.image && [finish.image.asset_id, this.images.get(finish.image.asset_id)?.source.url, this.imageScale, fit,
        fit === 'tile' ? 1 : ratio]]);
    const cached = this.textures.get(key);
    if (cached) return cached;
    const side = image ? Math.max(1, Math.floor(Math.max(image.naturalWidth, image.naturalHeight) * this.imageScale)) : 256;
    let canvas;
    if (image && fit !== 'tile') {
      canvas = this.document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(side * Math.min(1, ratio)));
      canvas.height = Math.max(1, Math.round(side * Math.min(1, 1 / ratio)));
      const context = canvas.getContext('2d');
      if (context) {
        context.fillStyle = finish.color!;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, ...fittedImageRect([canvas.width, canvas.height], [image.naturalWidth, image.naturalHeight], fit));
      }
    } else {
      canvas = drawFinishTile(this.document, finish as NonNullable<ReturnType<typeof resolveFinish>>, image, side);
    }
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = fit === 'tile' ? RepeatWrapping : ClampToEdgeWrapping;
    this.textures.set(key, texture);
    return texture;
  }

  mesh(projection: FinishProjection, paint: MeshBasicMaterialParameters, shadeSides: boolean): Mesh | undefined {
    const finish = resolveFinish(projection.finish);
    if (!finish) return;
    const image = finish.image && this.images.get(finish.image.asset_id)?.image;
    if (finish.material === 'image' && !image) return;
    let template = this.tessellations.get(projection.faces);
    if (!template) {
      template = planFaceMesh(projection.faces);
      this.tessellations.set(projection.faces, template);
    }
    const geometry = template.clone();
    const position = geometry.getAttribute('position');
    if (!position.count) {
      geometry.dispose();
      return;
    }
    const basis = projection.basis;
    const xAt = (index: number) => basis === 'flat' ? position.getX(index)
      : position.getX(index) * basis.tangent[0] + position.getZ(index) * basis.tangent[1] - basis.start;
    const yAt = (index: number) => basis === 'flat' ? position.getZ(index) : -position.getY(index);
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let index = 0; index < position.count; index++) {
      const x = xAt(index), y = yAt(index);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    if (basis !== 'flat' && basis.frame) [minX, minY, maxX, maxY] = basis.frame;
    const width = Math.max(.001, maxX - minX), height = Math.max(.001, maxY - minY);
    const map = this.texture(finish, image, width, height);
    if (map) {
      const planar = !!image && finish.image?.fit !== 'tile';
      const uv = new BufferAttribute(new Float32Array(position.count * 2), 2);
      const update = (index: number) => {
        const x = xAt(index), y = yAt(index);
        const point = planar ? [(x - minX) / width, 1 - (y - minY) / height]
          : finishTileUv(x / this.unitsPerCm, y / this.unitsPerCm, finish);
        uv.setXY(index, point[0], point[1]);
      };
      for (let index = 0; index < position.count; index++) update(index);
      geometry.setAttribute('uv', uv);
      if (basis !== 'flat') geometry.userData.updateFinishUv = (indices: readonly number[]) => {
        for (const index of indices) update(index);
        uv.needsUpdate = true;
      };
    }
    const options = { ...paint, color: map ? '#ffffff' : finish.color, map };
    const physical = canSetGloss(finish) && (finish.gloss !== 'matte' || finish.material === 'metal');
    const materialKey = JSON.stringify([options.color, paint, map?.uuid, physical ? finish.gloss : null,
      finish.material === 'metal', shadeSides]);
    const cached = this.paints.get(materialKey);
    if (cached) return new Mesh(geometry, cached);
    let material: Material;
    if (physical) {
      const model = new MeshStandardMaterial({ ...options, roughness: finish.gloss === 'gloss' ? .26 : .56,
        metalness: finish.material === 'metal' ? .7 : 0 });
      const lit = this.light.physicalMaterial(model, shadeSides ? 'wall-finish' : 'finish');
      model.dispose();
      lit.vertexColors = false;
      material = lit;
    } else {
      material = this.light.material(options, shadeSides);
    }
    if (material.transparent) material.userData.plan3dSurfaceKey = materialKey;
    material.userData.finishMap = map;
    this.paints.set(materialKey, material);
    this.ownedPaints.add(material);
    return new Mesh(geometry, material);
  }

  batch(meshes: readonly Mesh[]): Mesh[] {
    const groups = new Map<Material, Mesh[]>();
    const individual: Mesh[] = [];
    for (const mesh of meshes) {
      const material = mesh.material as Material;
      if (material.transparent) individual.push(mesh);
      else {
        const batch = groups.get(material) ?? [];
        batch.push(mesh);
        groups.set(material, batch);
      }
    }
    for (const [material, group] of groups) {
      const geometry = group.length > 1 ? mergeGeometries(group.map(mesh => mesh.geometry)) : null;
      if (!geometry) individual.push(...group);
      else {
        individual.push(new Mesh(geometry, material));
        for (const mesh of group) mesh.geometry.dispose();
      }
    }
    return individual;
  }

  owns(material: Material): boolean { return this.ownedPaints.has(material); }

  retain(active: ReadonlySet<Material>): void {
    const textureSet = new Set<Texture>();
    for (const [key, material] of this.paints) {
      if (active.has(material)) {
        const map = material.userData.finishMap as Texture | undefined;
        if (map) textureSet.add(map);
      } else {
        material.dispose();
        this.ownedPaints.delete(material);
        this.paints.delete(key);
      }
    }
    for (const [key, texture] of this.textures) if (!textureSet.has(texture)) {
      texture.dispose();
      this.textures.delete(key);
    }
  }

  dispose(): void {
    this.images.clear();
    this.retain(new Set());
  }
}
