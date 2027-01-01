import { splitThresholds, type FloorPart, type Threshold } from './reflection-zones';
import type { ProbeTransition } from './room-probes';
import { pendingScans, textureSize } from './library';
import { BufferAttribute, CanvasTexture, ClampToEdgeWrapping, Group, Mesh,
  RepeatWrapping, SRGBColorSpace, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Plan3dLightField } from '../plan-3d-light-field';
import { finishCellDimensions, type SurfaceFinish } from '../surface-finish';
import { physicalFinish, reflects } from './physical';
import { resolveFinish } from './catalog';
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
  private readonly images = new Map<string, { url: string; decoded?: HTMLImageElement; ready?: Promise<void> }>();
  private inputs: readonly RoomFinishInput[] = [];
  private scale = 1;
  private strips = new Map<string,{geometry:unknown; thresholds:Threshold[]; parts:FloorPart[]}>();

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
      const pending: { url: string; decoded?: HTMLImageElement; ready?: Promise<void> } = { url: source.url };
      this.images.set(id, pending);
      image.src = source.url;
      pending.ready = image.decode().then(() => {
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
    const reflective=new Set(this.inputs.filter(input=>reflects(input.finish)).map(input=>input.id));
    const thresholds=(this.light.reflections.thresholds ?? []).filter(t=>reflective.has(t.left)&&reflective.has(t.right));
    const liveStrips=new Set<string>();
    this.covered.clear();
    for (const input of this.inputs) {
      const finish = resolveFinish(input.finish);
      if (!finish) continue;
      const image = input.image && this.images.get(input.image.id)?.decoded;
      if (finish.material === 'image' && !image) continue;
      this.covered.add(input.id);
      const portals=thresholds.filter(t=>t.left===input.id||t.right===input.id);
      let parts:FloorPart[]=[{geometry:input.geometry}];
      if (portals.length) {
        liveStrips.add(input.id);
        const old=this.strips.get(input.id);
        if (old && old.geometry===input.geometry && old.thresholds.length===portals.length &&
            portals.every((t,i)=>t===old.thresholds[i])) parts=old.parts;
        else {
          parts=splitThresholds(input.geometry,portals);
          this.strips.set(input.id,{geometry:input.geometry,thresholds:portals,parts});
        }
      }
      for (const {geometry,threshold} of parts) {
        const transition=threshold && this.light.reflections.transition(threshold);
        const key=JSON.stringify([input.id,threshold?.opening.id]);
        liveRooms.add(key);
        this.addFloor(key,{...input,geometry}, finish, image, liveTextures,transition,input.geometry);
      }
    }
    for (const id of this.strips.keys()) if (!liveStrips.has(id)) this.strips.delete(id);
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

  private addFloor(key:string, input: RoomFinishInput, finish: NonNullable<ReturnType<typeof resolveFinish>>,
    image: HTMLImageElement | undefined, liveTextures: Set<string>, transition: ProbeTransition | undefined, fullGeometry: unknown): void {
    const signature = JSON.stringify([finish, input.image?.id, this.scale, this.light.reflections.layoutRevision]);
    const old = this.floors.get(key);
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
    if (planar && input.geometry!==fullGeometry) {
      // A fitted bitmap keeps its original frame across every cut.
      for (const [x,z] of (fullGeometry as [number,number][][][]).flat(2)) {
        const u=x*c+z*s, v=z*c-x*s;
        minX=Math.min(minX,u); maxX=Math.max(maxX,u); minY=Math.min(minY,v); maxY=Math.max(maxY,v);
      }
    }
    const spanX = maxX - minX, spanZ = maxY - minY;
    if (!Number.isFinite(spanX) || !Number.isFinite(spanZ) || !(spanX > 0) || !(spanZ > 0)) {
      geometry.dispose();
      this.floors.delete(key);
      return;
    }
    const textureKey = finish.material === 'paint' ? undefined : JSON.stringify([
      finish.material, finish.color, finish.variant, finish.layout, finish.joint, finishCellDimensions(finish),
      input.image?.id, this.scale, ...(planar ? [fit, spanX / spanZ] : []),
    ]);
    let map = textureKey && this.textures.get(textureKey);
    if (textureKey && !map) {
      let canvas;
      const side = image ? Math.max(1, Math.floor(Math.max(image.naturalWidth, image.naturalHeight) * this.scale)) : textureSize(finish);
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
    const probe = reflects(finish) ? transition?.from ?? this.light.reflections.floor(input.id) : undefined;
    const material = physicalFinish(this.light, finish, parameters, probe, false, true, transition);
    material.userData.finishTextureKey = textureKey;
    material.userData.floorBatchKey = JSON.stringify([textureKey, parameters.color, finish.material, finish.gloss, probe?.id, transition?.to.id, transition?.plane.toArray()]);
    const mesh = new Mesh(geometry, material);
    mesh.renderOrder = -2.5;
    mesh.userData.plan3dPick = { occludes: false };
    this.reshape = true;
    this.floors.set(key, { input, key: signature, mesh });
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

  async ready(): Promise<void> {
    await Promise.all([...this.images.values()].map(({ ready }) => ready));
    await Promise.all([...this.textures.values()].map(texture => pendingScans.get(texture.image)));
  }

  dispose(): void {
    this.update([]);
  }
}
