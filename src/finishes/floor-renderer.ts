import { BufferAttribute, CanvasTexture, ClampToEdgeWrapping, Group, Mesh, MeshStandardMaterial,
  RepeatWrapping, SRGBColorSpace, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Plan3dLightField } from '../plan-3d-light-field';
import { finishCellDimensions, type SurfaceFinish } from '../surface-finish';
import { canSetGloss, resolveFinish } from './catalog';
import { finishTileUv, fittedImageRect, imageBudgetScale } from './projection';
import { drawFinishTile } from './texture';

export interface FinishImageSource {
  id: string;
  url: string;
  width: number;
  height: number;
}

export interface RoomFinishInput {
  id: string;
  geometry: unknown;
  finish: SurfaceFinish;
  image?: FinishImageSource;
}

interface DrawnFloor {
  input: RoomFinishInput;
  key: string;
  mesh: Mesh<BufferGeometry, Material>;
}

const FLOOR_OFFSET = { polygonOffset: true, polygonOffsetUnits: 32 } as const;

export class RoomFinishLayer {
  readonly group = new Group();
  readonly covered = new Set<string>();
  private readonly floors = new Map<string, DrawnFloor>();
  private readonly batches: Mesh<BufferGeometry, Material>[] = [];
  private reshape = false;
  private readonly textures = new Map<string, CanvasTexture>();
  private readonly images = new Map<string, { url: string; decoded?: HTMLImageElement }>();
  private inputs: readonly RoomFinishInput[] = [];
  private scale = 1;

  constructor(private readonly document: Document, private readonly light: Plan3dLightField,
    private readonly unitsPerCm: number, private readonly makeMesh: (geometry: unknown) => BufferGeometry,
    private readonly changed: () => void) {}

  update(inputs: readonly RoomFinishInput[]): void {
    this.inputs = inputs;
    const wantedImages = new Map(inputs.flatMap(({ image }) => image ? [[image.id, image] as const] : []));
    // Each distinct planar fit can allocate a square texture. Reserve the
    // other half of the 24 Mtexel pool for wall, column and opening textures.
    this.scale = imageBudgetScale(inputs.flatMap(({ image }) => {
      if (!image) return [];
      const side = Math.max(image.width, image.height);
      return [{ width: side, height: side }];
    }), 12_000_000);
    for (const id of this.images.keys()) {
      if (!wantedImages.has(id)) this.images.delete(id);
    }
    for (const [id, source] of wantedImages) {
      const current = this.images.get(id);
      if (current?.decoded || current?.url === source.url) continue;
      const image = this.document.createElement('img');
      const pending: { url: string; decoded?: HTMLImageElement } = { url: source.url };
      this.images.set(id, pending);
      image.src = source.url;
      void image.decode().then(() => {
        if (this.images.get(id) !== pending) return;
        pending.decoded = image;
        this.paint();
        this.changed();
      }, () => {});
    }
    this.paint();
  }

  private paint(): void {
    const liveTextures = new Set<string>();
    const liveRooms = new Set<string>();
    this.covered.clear();
    for (const input of this.inputs) {
      const finish = resolveFinish(input.finish);
      if (!finish) continue;
      const image = input.image && this.images.get(input.image.id)?.decoded;
      if (finish.material === 'image' && !image) continue;
      liveRooms.add(input.id);
      this.covered.add(input.id);
      this.addFloor(input, finish, image, liveTextures);
    }
    for (const [id, floor] of this.floors) {
      if (liveRooms.has(id)) continue;
      this.remove(floor);
      this.floors.delete(id);
    }
    if (this.reshape) this.renderBatches();
    for (const [key, texture] of this.textures) {
      if (liveTextures.has(key)) continue;
      texture.dispose();
      this.textures.delete(key);
    }
  }

  private addFloor(input: RoomFinishInput, finish: NonNullable<ReturnType<typeof resolveFinish>>,
    image: HTMLImageElement | undefined, liveTextures: Set<string>): void {
    const signature = JSON.stringify([finish, input.image?.id, this.scale]);
    const old = this.floors.get(input.id);
    if (old && old.input.geometry === input.geometry && old.key === signature) {
      const texture = old.mesh.material.userData.finishTextureKey;
      if (typeof texture === 'string') liveTextures.add(texture);
      return;
    }
    if (old) this.remove(old);
    const geometry = this.makeMesh(input.geometry);
    const fit = finish.image?.fit ?? 'tile';
    const planar = !!image && fit !== 'tile';
    const position = geometry.getAttribute('position');
    const angle = planar ? (finish.angle ?? 0) * Math.PI / 180 : 0;
    const c = Math.cos(angle), s = Math.sin(angle);
    const planarX = (index: number) => position.getX(index) * c + position.getZ(index) * s;
    const planarY = (index: number) => position.getZ(index) * c - position.getX(index) * s;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let index = 0; index < position.count; index++) {
      const x = planarX(index), y = planarY(index);
      minX = Math.min(minX, x); minY = Math.min(minY, y);
      maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    }
    const spanX = maxX - minX, spanZ = maxY - minY;
    if (!Number.isFinite(spanX) || !Number.isFinite(spanZ) || !(spanX > 0) || !(spanZ > 0)) {
      geometry.dispose();
      this.floors.delete(input.id);
      return;
    }
    const textureKey = finish.material === 'paint' ? undefined : JSON.stringify([
      finish.material, finish.color, finish.variant, finish.layout, finish.joint, finishCellDimensions(finish),
      input.image?.id, this.scale, ...(planar ? [fit, spanX / spanZ] : []),
    ]);
    let map = textureKey && this.textures.get(textureKey);
    if (textureKey && !map) {
      let canvas;
      const side = image ? Math.max(1, Math.floor(Math.max(image.naturalWidth, image.naturalHeight) * this.scale)) : 256;
      if (image && fit !== 'tile') {
        canvas = this.document.createElement('canvas');
        const ratio = spanX / spanZ;
        canvas.width = Math.max(1, Math.round(side * Math.min(1, ratio)));
        canvas.height = Math.max(1, Math.round(side * Math.min(1, 1 / ratio)));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = finish.color;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(image, ...fittedImageRect([canvas.width, canvas.height], [image.naturalWidth, image.naturalHeight], fit));
        }
      } else {
        canvas = drawFinishTile(this.document, finish, image, side);
      }
      map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.wrapS = map.wrapT = planar ? ClampToEdgeWrapping : RepeatWrapping;
      this.textures.set(textureKey, map);
    }
    if (textureKey) liveTextures.add(textureKey);
    const uv = new Float32Array(position.count * 2);
    for (let index = 0; index < position.count; index++) {
      const x = position.getX(index), z = position.getZ(index);
      const point = planar ? [(planarX(index) - minX) / spanX, 1 - (planarY(index) - minY) / spanZ]
        : finishTileUv(x / this.unitsPerCm, z / this.unitsPerCm, finish);
      uv.set(point, index * 2);
    }
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    const parameters = { color: map ? '#ffffff' : finish.color, map: map || null, transparent: true,
      depthWrite: false, ...FLOOR_OFFSET };
    const physical = canSetGloss(finish) && (finish.gloss !== 'matte' || finish.material === 'metal');
    let material: Material;
    if (physical) {
      const model = new MeshStandardMaterial({ ...parameters, roughness: finish.gloss === 'gloss' ? .26 : .56,
        metalness: finish.material === 'metal' ? .7 : 0 });
      const lit = this.light.physicalMaterial(model, 'finish');
      model.dispose();
      lit.vertexColors = false;
      material = lit;
    } else {
      material = this.light.material(parameters, false, true);
    }
    material.userData.finishTextureKey = textureKey;
    material.userData.floorBatchKey = JSON.stringify([textureKey, parameters.color, physical ? finish.gloss : null,
      finish.material === 'metal']);
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = -2.5;
    mesh.userData.plan3dPick = { occludes: false };
    this.reshape = true;
    this.floors.set(input.id, { input, key: signature, mesh });
  }

  private renderBatches(): void {
    this.reshape = false;
    this.group.clear();
    for (const batch of this.batches) batch.geometry.dispose();
    this.batches.length = 0;
    const groups = new Map<string, DrawnFloor[]>();
    for (const surface of this.floors.values()) {
      const key = surface.mesh.material.userData.floorBatchKey as string;
      const group = groups.get(key) ?? [];
      group.push(surface);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      const geometry = group.length > 1 ? mergeGeometries(group.map(surface => surface.mesh.geometry)) : null;
      if (!geometry) this.group.add(...group.map(surface => surface.mesh));
      else {
        const batch = new Mesh(geometry, group[0].mesh.material);
        batch.renderOrder = -2.5;
        batch.userData.plan3dPick = { occludes: false };
        this.batches.push(batch);
        this.group.add(batch);
      }
    }
  }

  private remove(floor: DrawnFloor): void {
    this.reshape = true;
    floor.mesh.geometry.dispose();
    floor.mesh.material.dispose();
  }

  dispose(): void {
    this.update([]);
  }
}
