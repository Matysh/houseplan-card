/** GLB decoding, previews and WebGL scene meshes. */
import { StockInstances } from './plan-3d-stock-instances';
import { stockShadowGeometry } from './stock-shadow-geometry';
import { prepareStockModelShadows } from './stock-model-shadow';
import { keepModelPreviews, readModelPreviews } from './model-preview-cache';
import { LabModelAmbient } from './lab-model-ambient';
import { resolveSurface } from './furniture-patterns';
import { patternTexture } from './furniture-pattern-texture';
import { cloneModelForPreview, withModelPreviewRenderer } from './model-preview-renderer';
import { disposePlacementGeometry, prepareModelGeometry, stockPrimitiveSeparated } from './model-stock-geometry';
import {LoadingManager, Matrix3, Vector3, Group, Mesh, Float32BufferAttribute, Uint32BufferAttribute, BufferGeometry, MeshBasicMaterial, Scene, OrthographicCamera, type WebGLRenderer, HemisphereLight, DirectionalLight, ACESFilmicToneMapping, EdgesGeometry, Plane, DoubleSide, LessEqualDepth, ShaderMaterial, Color, type Material, type MeshBasicMaterialParameters, MeshStandardMaterial, type Object3D} from 'three';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { DecorModel3d } from './editors/decor/types';
import { MAX_MODEL_BYTES, modelSize, ownModelAsset, type LoadedModelAsset, type ModelAssetRow } from './model-assets';

/** Scale per axis, signed by reflection. */
export interface PlacedModel { shape: DecorModel3d; asset: LoadedModelAsset; scale: readonly [number, number, number] }
export type LabModelFloorShadow={x:number;y:number;w:number;h:number;angle:number;elevation:number;unit:number;flip_h:boolean;flip_v:boolean;mask:HTMLCanvasElement;contact:HTMLCanvasElement};
function shadowMask(source: HTMLCanvasElement) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgb(28,32,38)';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}
function topViewEdges(model:Object3D){
  const meshes:Mesh[]=[],materials:Material[]=[],lines:LineSegments2[]=[];
  model.traverse(o=>{if(o instanceof Mesh)meshes.push(o);});
  for(const mesh of meshes){
    // Offset only the temporary face materials, so coplanar edge ink remains
    // clean while the depth buffer still hides legs and other covered parts.
    const face=(source:Material)=>{const m=source.clone();m.polygonOffset=true;m.polygonOffsetFactor=1;m.polygonOffsetUnits=1;materials.push(m);return m;};
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(face):face(mesh.material);
    const edges=new EdgesGeometry(mesh.geometry,25);
    const geometry=new LineSegmentsGeometry().fromEdgesGeometry(edges);edges.dispose();
    const material=new LineMaterial({color:0x343b40,transparent:true,opacity:.8,depthTest:true,depthWrite:false,toneMapped:false});
    // Eight pixels in the 1024px master stay a fine line at normal plan zoom.
    material.linewidth=8;
    const line=new LineSegments2(geometry,material);line.renderOrder=2;mesh.add(line);lines.push(line);
  }
  return ()=>{for(const line of lines){line.removeFromParent();line.geometry.dispose();line.material.dispose();}for(const m of materials)m.dispose();};
}
// Render the actual GLB including its materials/textures; the short-lived
// renderer is reused but the images are published only after a healthy draw.
function renderModelPreviews(asset: LoadedModelAsset, thumbnailOnly: boolean) {
  const images = withModelPreviewRenderer(renderer => {
    const previewModel = cloneModelForPreview(asset.scene);
    try {
      renderer.setClearColor(0,0);
      renderer.toneMapping=ACESFilmicToneMapping;
      const scene=new Scene(),center=new Vector3(...asset.min).addScaledVector(new Vector3(...asset.size),.5);
      const model=new Group();model.add(previewModel.model);model.position.copy(center).negate();scene.add(model);
      scene.add(new HemisphereLight(0xffffff,0xb4bfcc,2.6));
      const light=new DirectionalLight(0xffffff,3);light.position.set(-3,5,-4);scene.add(light);
      const radius=new Vector3(...asset.size).length()/2;
      const camera=new OrthographicCamera(-1,1,1,-1,radius*.01,radius*10);
      camera.position.set(radius*2,radius*1.5,-radius*2);camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
      // Fit all eight bounds corners in this view, including unusually wide GLBs.
      let halfWidth=0,halfHeight=0;
      for(const x of [-.5,.5])for(const y of [-.5,.5])for(const z of [-.5,.5]){
        const p=new Vector3(x*asset.size[0],y*asset.size[1],z*asset.size[2]).applyMatrix4(camera.matrixWorldInverse);
        halfWidth=Math.max(halfWidth,Math.abs(p.x));halfHeight=Math.max(halfHeight,Math.abs(p.y));
      }
      const extent=Math.max(halfHeight,halfWidth/1.2)*1.16;
      camera.left=-extent*1.2;camera.right=extent*1.2;camera.top=extent;camera.bottom=-extent;camera.updateProjectionMatrix();
      renderer.setSize(240,200,false);
      renderer.render(scene,camera);
      const preview=renderer.domElement.toDataURL('image/png');
      if (thumbnailOnly) return { preview };
      // Exact X/Z footprint, without catalog padding or perspective. Image +Y
      // points along world +Z, matching decor coordinates and its rotation.
      const top=new OrthographicCamera(-asset.size[0]/2,asset.size[0]/2,asset.size[2]/2,-asset.size[2]/2,radius*.01,radius*10);
      top.up.set(0,0,-1);top.position.set(0,radius*3,0);top.lookAt(0,0,0);
      const pixels=1024/Math.max(asset.size[0],asset.size[2]);
      renderer.setSize(Math.max(1,Math.round(asset.size[0]*pixels)),Math.max(1,Math.round(asset.size[2]*pixels)),false);
      renderer.render(scene,top);
      const mask=shadowMask(renderer.domElement);
      // Keep only the lowest 2.5% of the geometry: legs contact the floor
      // individually, while a cabinet gets a continuous halo around its base.
      const contactMaterial=new MeshBasicMaterial({color:0xffffff,side:DoubleSide});
      scene.overrideMaterial=contactMaterial;
      renderer.clippingPlanes=[new Plane(new Vector3(0,-1,0),-asset.size[1]/2+asset.size[1]*.025)];
      let contactMask: HTMLCanvasElement;
      try{renderer.render(scene,top);contactMask=shadowMask(renderer.domElement);}
      finally{renderer.clippingPlanes=[];scene.overrideMaterial=null;contactMaterial.dispose();}
      const disposeEdges=topViewEdges(model);
      try{
        renderer.render(scene,top);
        return { preview, topView: renderer.domElement.toDataURL('image/png'), shadowMask: mask, contactMask };
      }
      finally{disposeEdges();}
    } finally { previewModel.dispose(); }
  });
  Object.assign(asset, images);
}
function modelLoaderBytes(bytes: ArrayBuffer): ArrayBuffer {
  const view = new DataView(bytes);
  if (bytes.byteLength < 32 || bytes.byteLength > MAX_MODEL_BYTES || view.getUint32(0, true) !== 0x46546c67
      || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.byteLength) throw Error('invalid_model');
  const binOffset = 20 + view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || binOffset + 8 > bytes.byteLength) throw Error('invalid_model');
  const doc = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(20, binOffset)));
  if ([...(doc.buffers ?? []), ...(doc.images ?? [])].some(resource => 'uri' in resource))
    throw Error('external_model_resource');
  const legacy = 'KHR_materials_pbrSpecularGlossiness';
  const supported = ['KHR_materials_unlit', 'KHR_texture_transform', legacy];
  if ((doc.extensionsRequired ?? []).some((extension: string) => !supported.includes(extension)))
    throw Error('unsupported_model');

  let changed = false;
  if (doc.scenes?.length > 1) {
    doc.scenes = [doc.scenes[doc.scene ?? 0]];
    doc.scene = 0;
    changed = true;
  }
  // Cameras and optional punctual lights authored in a model do not control
  // House Plan's camera or produce light in the home.
  if (doc.cameras?.length || doc.extensions?.KHR_lights_punctual) {
    for (const node of doc.nodes ?? []) {
      delete node.camera;
      if (node.extensions) delete node.extensions.KHR_lights_punctual;
    }
    if (doc.extensions) delete doc.extensions.KHR_lights_punctual;
    delete doc.cameras;
    changed = true;
  }

  // Recent Three.js loaders let SketchUp's old diffuse extension through as
  // extra data. Move the supported diffuse base color and texture before load.
  for (const mat of doc.materials ?? []) {
    const source = mat.extensions?.[legacy];
    if (!source) continue;
    mat.pbrMetallicRoughness = {
      ...mat.pbrMetallicRoughness,
      ...(source.diffuseFactor ? { baseColorFactor: source.diffuseFactor } : {}),
      ...(source.diffuseTexture ? { baseColorTexture: source.diffuseTexture } : {}),
      metallicFactor: 0, roughnessFactor: 1,
    };
    delete mat.extensions[legacy];
    changed = true;
  }
  if (!changed) return bytes;
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    if (Array.isArray(doc[key])) {
      doc[key] = doc[key].filter((extension: string) => extension !== legacy && extension !== 'KHR_lights_punctual');
    }
  }
  const json = new TextEncoder().encode(JSON.stringify(doc));
  const length = Math.ceil(json.length / 4) * 4;
  const output = new Uint8Array(20 + length + bytes.byteLength - binOffset);
  output.set(new Uint8Array(bytes, 0, 20));
  const header = new DataView(output.buffer);
  header.setUint32(8, output.byteLength, true);
  header.setUint32(12, length, true);
  output.fill(32, 20, 20 + length);
  output.set(json, 20);
  output.set(new Uint8Array(bytes, binOffset), 20 + length);
  return output.buffer;
}

type PrimitiveDefinition = {
  mode?: number;
  material?: number;
  indices?: number;
  attributes: Record<string, number>;
};
const MERGEABLE_ATTRIBUTES = new Set([
  'POSITION', 'NORMAL', 'TANGENT', 'COLOR_0', 'TEXCOORD_0', 'TEXCOORD_1', 'TEXCOORD_2', 'TEXCOORD_3',
]);

/** Match the server's per-node calculation without altering BLEND draw order. */
async function batchModelGeometry({ scene, parser }: GLTF): Promise<number> {
  const nodes: { group: Object3D; source: number }[] = [];
  const { associations, json } = parser;
  scene.traverse(object => {
    const ref = associations.get(object);
    if (ref?.meshes !== undefined && ref.primitives === undefined)
      nodes.push({ group: object, source: ref.meshes });
  });
  for (const { group, source } of nodes) {
    const batches = new Map<string, Mesh[]>();
    for (const object of group.children) {
      const ref = associations.get(object);
      if (!(object instanceof Mesh) || object.children.length || Array.isArray(object.material)
          || ref?.meshes !== source || ref.primitives === undefined || ref.nodes !== undefined) continue;
      const primitive: PrimitiveDefinition = json.meshes[source].primitives[ref.primitives];
      const mode = primitive.mode ?? 4;
      if (mode !== 4 || object.material.transparent) continue;
      const attributes = Object.entries(primitive.attributes).sort(([a], [b]) => a.localeCompare(b));
      const signature = attributes.map(([name, index]) => {
        const accessor = json.accessors[index];
        return MERGEABLE_ATTRIBUTES.has(name) && accessor.componentType === 5126 && !accessor.normalized
          ? [name, accessor.type] : null;
      });
      if (signature.some(entry => entry === null)) continue;
      const key = JSON.stringify([primitive.material ?? null, primitive.indices !== undefined, signature]);
      const members = batches.get(key) ?? [];
      members.push(object);
      batches.set(key, members);
    }
    for (const members of batches.values()) {
      if (members.length < 2) continue;
      const { deinterleaveGeometry, mergeGeometries } = await import('three/addons/utils/BufferGeometryUtils.js');
      const fragments: BufferGeometry[] = members.map(mesh => mesh.geometry.clone());
      let merged: BufferGeometry | null = null;
      try {
        for (const geometry of fragments) deinterleaveGeometry(geometry);
        merged = mergeGeometries(fragments);
      } finally {
        for (const geometry of fragments) geometry.dispose();
      }
      if (!merged) continue;
      // The GLB node owns the transform. Its direct primitive meshes all have
      // the same identity transform and can share the first mesh's material.
      members[0].geometry = merged;
      for (const mesh of members.slice(1)) mesh.removeFromParent();
    }
  }
  let packets = 0;
  scene.traverse(object => {
    if (object instanceof Mesh) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials)
        packets += material.transparent && material.side === DoubleSide && !material.forceSinglePass ? 2 : 1;
    }
  });
  return packets;
}

export async function decodeModelAsset(record: ModelAssetRow, bytes: ArrayBuffer, thumbnailOnly = false,
  previews = true, cacheScope?: string): Promise<LoadedModelAsset> {
  const loaderBytes = modelLoaderBytes(bytes);
  const manager = new LoadingManager();
  // GLTFLoader makes object URLs for the buffer-view PNGs/JPEGs. It never gets
  // to issue a network request from anything embedded in a user model.
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:')) throw Error('external_model_resource');
    return url;
  });
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader(manager).parseAsync(loaderBytes, '');
  if (await batchModelGeometry(gltf) > record.model.packets) throw Error('model_packet_mismatch');
  const { scene } = gltf;
  scene.updateMatrixWorld(true);
  const asset: LoadedModelAsset = { record, scene, size: modelSize(record), min: record.model.min };
  try {
    if (previews) {
      const kept = !thumbnailOnly && cacheScope ? await readModelPreviews(cacheScope, asset) : undefined;
      if (kept) Object.assign(asset, kept);
      else {
        renderModelPreviews(asset, thumbnailOnly);
        if (!thumbnailOnly && cacheScope) keepModelPreviews(cacheScope, asset);
      }
    }
    else if (record.contactShadows) await prepareStockModelShadows(asset, cacheScope);
  } catch { /* The model remains available when the preview context is unavailable. */ }
  return asset;
}

type ModelMaterial = MeshBasicMaterial | MeshStandardMaterial;
type StockMesh = Mesh<BufferGeometry, ModelMaterial>;

// stockBatch retains positions, normals, RGBA and UV0. Keep surfaces with
// other inputs on their original geometry (including tangent handedness).
function physicalBatchKey(paint: ModelMaterial, key: number | string | undefined) {
  if (key === undefined || !(paint instanceof MeshStandardMaterial)) return key;
  if (paint.type !== 'MeshStandardMaterial' || paint.normalMap || paint.bumpMap ||
      paint.roughnessMap || paint.metalnessMap || paint.aoMap || paint.emissiveMap ||
      paint.displacementMap || paint.lightMap) return;
  return JSON.stringify([key, paint.roughness, paint.metalness, ...paint.emissive.toArray(),
    paint.emissiveIntensity, paint.flatShading]);
}

// Closed, opaque stock meshes can share one material after baking the existing
// vertex color and instance transform. BLEND still sorts as an individual mesh.
function stockBatch(meshes: readonly StockMesh[], material: ModelMaterial): StockMesh {
  const size = meshes.reduce((sum, mesh) => sum + mesh.geometry.getAttribute('position').count, 0);
  const elements = meshes.reduce((sum, mesh) =>
    sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count), 0);
  const positions = new Float32Array(size * 3);
  const channels = meshes.some(mesh => mesh.geometry.getAttribute('color').itemSize === 4) ? 4 : 3;
  const colors = new Float32Array(size * channels);
  const normals = new Float32Array(size * 3);
  const uvs = material.map ? new Float32Array(size * 2) : undefined;
  const normalMatrix = new Matrix3();
  const faces = new Uint32Array(elements);
  const point = new Vector3();
  let first = 0, cursor = 0;
  for (const mesh of meshes) {
    const { geometry, matrixWorld } = mesh;
    const position = geometry.getAttribute('position');
    const pigment = geometry.getAttribute('color');
    const normal = geometry.getAttribute('normal');
    const uv = uvs ? geometry.getAttribute('uv') : undefined;
    normalMatrix.getNormalMatrix(matrixWorld);
    const tint = mesh.material.color;
    for (let i = 0; i < position.count; i++) {
      const offset = (first + i) * 3;
      point.fromBufferAttribute(position, i).applyMatrix4(matrixWorld).toArray(positions, offset);
      point.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).toArray(normals, offset);
      // Textured batches keep the existing uniform tint and raw UV/vertex
      // variation instead of changing the fragment's multiplication order.
      const c = (first + i) * channels;
      colors[c] = pigment.getX(i) * (uvs ? 1 : tint.r);
      colors[c + 1] = pigment.getY(i) * (uvs ? 1 : tint.g);
      colors[c + 2] = pigment.getZ(i) * (uvs ? 1 : tint.b);
      if (channels === 4) colors[c + 3] = pigment.itemSize === 4 ? pigment.getW(i) : 1;
      if (uvs && uv) {
        uvs[2 * (first + i)] = uv.getX(i);
        uvs[2 * (first + i) + 1] = uv.getY(i);
      }
    }
    const mirrored = matrixWorld.determinant() < 0;
    for (let i = 0; i < (geometry.index?.count ?? position.count); i += 3) {
      const index = (j: number) => first + (geometry.index?.getX(i + j) ?? i + j);
      faces[cursor++] = index(0);
      faces[cursor++] = index(mirrored ? 2 : 1);
      faces[cursor++] = index(mirrored ? 1 : 2);
    }
    first += position.count;
  }
  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(positions, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setAttribute('color', new Float32BufferAttribute(colors, channels))
    .setIndex(new Uint32BufferAttribute(faces, 1));
  if (uvs) geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  const result = new Mesh(geometry, material);
  result.userData.hpLightTransparent = true;
  return result;
}

// An atlas has 768² depth and red texels. Bound the total independently
// of the geometry budget, including floors with many tiny imported meshes.
const MAX_MODEL_AMBIENT_ATLASES = 8;

/** Leave touching/overlapping placements on the former ordered textured path.
 * The expanded world-aligned extents are deliberately conservative for turns. */
function separatedPlacements(shapes: readonly DecorModel3d[], width: number, depth: number, unit: number): Set<string> {
  const boxes = shapes.map(shape => {
    const angle = (shape.angle ?? 0) * Math.PI / 180;
    const w = shape.w * width / 2, h = shape.h * depth / 2;
    const x = shape.x * width + w, z = shape.y * depth + h, y = shape.elevation_cm * unit;
    const a = Math.abs(Math.cos(angle)), b = Math.abs(Math.sin(angle));
    const dx = a * w + b * h, dz = b * w + a * h;
    return { id: shape.id, x: x - dx, X: x + dx, z: z - dz, Z: z + dz, y, Y: y + shape.height_cm * unit };
  });
  const margin = 1e-5;
  return new Set(boxes.filter(a => !boxes.some(b => b !== a &&
    a.x <= b.X + margin && b.x <= a.X + margin &&
    a.y <= b.Y + margin && b.y <= a.Y + margin &&
    a.z <= b.Z + margin && b.z <= a.Z + margin)).map(a => a.id));
}

function texturedBatchKey(mesh: StockMesh, paint: ModelMaterial): string | undefined {
  const { geometry } = mesh;
  const uv = geometry.getAttribute('uv');
  if (!paint.map || paint.map.channel !== 0 || !uv || uv.count !== geometry.getAttribute('position').count
      || paint.alphaMap || paint.alphaTest || paint.transparent || paint.opacity !== 1
      || !paint.depthWrite || !paint.depthTest || paint.depthFunc !== LessEqualDepth
      || paint.polygonOffset || geometry.drawRange.start || geometry.drawRange.count !== Infinity) return;
  return JSON.stringify([geometry.id, paint.map.id, paint.side, paint.color.r, paint.color.g, paint.color.b]);
}

function lampCoat(color: string, speed: number): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { color: { value: new Color(color) }, speed: { value: speed }, time: { value: 0 }, still: { value: 0 } },
    vertexShader: 'varying vec3 at;void main(){vec4 p=modelMatrix*vec4(position,1.);at=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `uniform vec3 color;uniform float speed,time,still;varying vec3 at;
      void main(){float beat=.5+.5*sin(time*speed*4.2);float band=pow(.5+.5*sin((at.y*.11+at.x*.045+at.z*.045)-time*speed*5.),6.);
        vec3 tone=mix(color,vec3(1.),band*.55*(1.-still));gl_FragColor=vec4(tone,mix(.34+.34*beat+.3*band,.68,still));
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

export class LabModelWorld {
  readonly group = new Group();
  readonly stockBatches = new Group();
  readonly instances = new StockInstances();
  readonly stockShadowCasters = new Group();
  /** #1778: exact picking geometry of lamps whose bodies are batched. */
  readonly fixturePicks = new Group();
  private readonly glow = new Map<string, MeshStandardMaterial[]>();
  /** #1778: a coat over the whole body. The body itself keeps its materials and batches. */
  readonly fixtureCoats = new Group();
  private readonly coats = { alarm: lampCoat('#ff2d1f', 1), unavailable: lampCoat('#8d97a3', .55) };
  setAlerts(alerts: ReadonlyMap<string, 'alarm' | 'unavailable'>, still: boolean): void {
    this.coating = false;
    for (const coat of this.fixtureCoats.children as Mesh[]) {
      const kind = alerts.get(coat.userData.hpFixture as string);
      coat.visible = !!kind;
      if (!kind) continue;
      coat.material = this.coats[kind];
      this.coating = !still;
    }
    for (const material of Object.values(this.coats)) material.uniforms.still.value = still ? 1 : 0;
  }
  private coating = false;
  tickAlerts(time: number): boolean {
    if (this.coating) for (const material of Object.values(this.coats)) material.uniforms.time.value = time / 1000;
    return this.coating;
  }
  /** Power, brightness and colour never rebuild or re-batch a model. The shades read the very
   * sources that light the room in this frame, so a fade cannot leave them a state behind. */
  setGlow(lights: readonly { owner?: string; color: unknown; intensity: number }[]): void {
    this.lit = lights;
    for (const [marker, materials] of this.glow) {
      const lamp = lights.find(light => light.owner === marker && light.intensity > 0);
      for (const material of materials) {
        // A lit shade must read brighter than an unlit one, whatever the colour of the lamp or the fabric.
        if (lamp) material.emissive.set(String(lamp.color)).lerp(new Color(0xffffff), .35).multiply(material.color); else material.emissive.set(0);
        material.emissiveIntensity = lamp ? Math.min(1, lamp.intensity * 6) * .35 + .65 * lamp.intensity : 0;
      }
    }
  }
  private lit: Parameters<LabModelWorld['setGlow']>[0] = [];
  private key = '';
  shadows:LabModelFloorShadow[]=[];
  /** Visible bodies with the exact scale they are drawn at, for the shadow outside the house. */
  placed: PlacedModel[] = [];
  private assetOwners: (() => void)[] = [];
  private ambient: LabModelAmbient[] = [];
  prepareAmbient(renderer: WebGLRenderer): void { for (const ao of this.ambient) ao.prepare(renderer); }
  invalidateAmbient(): void { for (const ao of this.ambient) ao.invalidate(); }
  get shadowKey(){return this.key;}
  private retry?: () => void;

  constructor(_changed?: () => void, private litMaterial?: (params: MeshBasicMaterialParameters) => MeshBasicMaterial,
    private physical?: (source: MeshStandardMaterial) => MeshStandardMaterial) {}

  useSimpleMaterials(): boolean {
    const rebuild = this.retry;
    if (!rebuild) return false;
    this.physical = undefined;
    this.key = '';
    rebuild();
    return true;
  }

  present(shapes: readonly DecorModel3d[], width: number, depth: number, unit: number,
    assets: ReadonlyMap<string, LoadedModelAsset> = new Map(), revision: number | string = 0, contrastInk?: string,
    individualPick = false) {
    const key = JSON.stringify([revision, shapes, width, depth, unit, contrastInk, individualPick]);
    if (key === this.key) return;
    const sources = new Set(shapes.flatMap(shape => {
      const asset = assets.get(shape.asset_id);
      return asset ? [asset] : [];
    }));
    const owners = [...sources].map(ownModelAsset);
    this.dispose();
    this.key = key;
    this.assetOwners = owners;
    const candidates: {part: Mesh; original: Material}[][] = [];
    const baked = new Map<Mesh, number>();
    const batches = new Map<number | string, StockMesh[]>();
    const texturedSources = new Map<string, { asset: LoadedModelAsset; geometry: BufferGeometry }>();
    const separated = shapes.some(shape => 'stock' in shape)
      ? separatedPlacements(shapes.filter(shape => assets.has(shape.asset_id)), width, depth, unit) : new Set<string>();
    for(const sh of shapes){const a=assets.get(sh.asset_id);if(!a)continue;const root=a.scene.clone(true),wrapper=new Group(),s=a.size,min=a.min;
      const stock = 'stock' in sh ? (sh as import('./editors/decor/types').StockFurnitureModel).stock : undefined;
      const ambientMaterials: ModelMaterial[] = [];
      const parts: {part: Mesh; original: Material}[] = [];
      const spiral = stock?.spiral;
      const fixture = 'fixture' in sh ? (sh as import('./editors/decor/types').StockFurnitureModel).fixture : undefined;
      let eligible = !individualPick && !!stock && !spiral && !fixture && !!this.physical && contrastInk === undefined && separated.has(sh.id);
      // Handrails extend above the landing. Fit the rise to the last tread,
      // not the bounding box of the complete GLB.
      let rise = s[1], treadCount = 0;
      if (spiral) root.traverse(part => {
        if (!(part instanceof Mesh) || part.material.name !== 'furn.tread') return;
        if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
        const top = part.geometry.boundingBox.max.y - min[1];
        if (top > 0) rise = top;
        const pos = part.geometry.getAttribute('position'), normal = part.geometry.getAttribute('normal');
        const levels = new Set<number>();
        for (let i = 0; i < pos.count; i++) {
          if (normal?.getY(i) > .99) levels.add(Math.round(pos.getY(i) * 1e5));
        }
        treadCount = levels.size;
      });
      // The room floor is an additional landing. Leave one rise down to
      // the first tread while keeping the foot at the configured depth.
      const span = spiral === 'down' && treadCount ? rise * (1 + 1 / treadCount) : rise;
      const diameter = spiral ? Math.max(s[0], s[2]) * (spiral === 'down' ? 1.002 : 1) : 0;
      const sx=sh.w*width/(diameter || s[0]),sy=sh.height_cm*unit/span,sz=sh.h*depth/(diameter || s[2]);
      if(spiral !== 'down' && a.shadowMask&&a.contactMask)this.shadows.push({x:(sh.x+sh.w/2)*width,y:(sh.y+sh.h/2)*depth,w:sh.w*width,h:sh.h*depth,
        angle:(sh.angle??0)*Math.PI/180,elevation:Math.max(0,sh.elevation_cm),unit,
        flip_h: !!sh.flip_h, flip_v: !!sh.flip_v, mask:a.shadowMask,contact:a.contactMask});
      const mx = sh.flip_h ? -sx : sx, mz = sh.flip_v ? -sz : sz;
      if (spiral !== 'down' && !(stock && stock.opacity <= 0)) this.placed.push({ shape: sh, asset: a, scale: [mx, sy, mz] });
      root.scale.set(mx, sy, mz);
      root.position.set(-(min[0] + s[0] / 2) * mx, -min[1] * sy, -(min[2] + s[2] / 2) * mz);
      root.traverse(object => {
        if (eligible && (!object.visible || object.renderOrder || object.layers.mask !== 1)) eligible = false;
        if (!(object instanceof Mesh)) return;
        if (spiral) object.userData.plan3dPick = { id: sh.id };
        // Only the flight starts a rise below the room. Finish the central
        // post just above the landing so its cap is whole at every angle.
        if (spiral === 'down' && object.material.name === 'furn.body')
          object.scale.y *= span / rise * 1.004;
        const source = object.material as ModelMaterial | ModelMaterial[];
        const glowing = fixture && !Array.isArray(source) && fixture.glow.includes(source.name);
        if (fixture) {
          object.userData.plan3dPick = { id: fixture.marker };
          const coat = new Mesh(object.geometry, this.coats.alarm);
          Object.assign(coat, { visible: false, matrixAutoUpdate: false, renderOrder: 3 });
          coat.userData = { hpFixture: fixture.marker, hpFixtureSource: object, plan3dPick: { occludes: false } };
          this.fixtureCoats.add(coat);
          if (!glowing) {
            const proxy = new Mesh(object.geometry, new MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
            proxy.userData.plan3dPick = object.userData.plan3dPick;
            proxy.userData.hpFixtureSource = object;
            proxy.layers.disableAll();
            this.fixturePicks.add(proxy);
          }
        }
        const materials = Array.isArray(source) ? source : [source];
        if (individualPick) {
          const spiralParts: Record<string, string> = { 'furn.body': 'stair.frame', 'furn.tread': 'stair.tread',
            'furn.hardware': 'stair.posts', 'furn.trim': 'stair.handrail' };
          object.userData.paintPick = { kind: 'object', id: sh.id,
            parts: materials.map(material => spiral ? spiralParts[material.name] : material.name).filter(Boolean) };
        }
        if (eligible) {
          if (Array.isArray(source) || object.type !== 'Mesh' || object.children.length) eligible = false;
          else parts.push({part: object, original: source});
        }
        const lit = materials.some(material => !(material instanceof MeshBasicMaterial));
        const sourceGeometry: BufferGeometry = object.geometry;
        const vertexColor = sourceGeometry.getAttribute('color');
        const contrastVertexAlpha = contrastInk !== undefined && vertexColor?.itemSize === 4;
        object.geometry = prepareModelGeometry(sourceGeometry, lit, contrastInk !== undefined, stock ? a : undefined, !!this.physical);
        const display = materials.map(material => {
          const tread = spiral && material.name === 'furn.tread' && contrastInk === undefined;
          const result = tread && this.litMaterial
            ? this.litMaterial({color: material.color, map: material.map, side: material.side})
            : this.displayMaterial(material, contrastInk, contrastVertexAlpha);
          if (tread && treadCount) {
            result.userData.hpSpiralStep = new Vector3(Math.PI * 2 / treadCount, treadCount / rise, min[1]);
            result.userData.hpSpiralFloor = stock?.spiralFloor;
          }
          if (spiral === 'down') result.userData.hpSpiralDepth = sh.height_cm * unit;
          if (result instanceof MeshStandardMaterial && !this.retry)
            this.retry = () => this.present(shapes, width, depth, unit, assets, revision, contrastInk, individualPick);
          if (stock && contrastInk === undefined) {
            const slot = stock.finishes?.find(finish => finish.key === material.name);
            const modified = slot && (sh.material_colors?.[slot.key] || sh.material_patterns?.[slot.key] || sh.material_modes?.[slot.key]);
            if (slot && modified) {
              const finish = resolveSurface(slot, sh);
              if (finish.mode !== 'catalog' || finish.preset.id !== 'original') {
                result.color.set(finish.applied.color);
                result.map = object.geometry.hasAttribute('uv') ? patternTexture(finish.applied.pattern) : null;
              }
            }
            if (stock.opacity < 1) {
              result.opacity *= stock.opacity;
              result.transparent = true;
              result.depthWrite = false;
              if (!material.transparent) result.forceSinglePass = true;
            }
          }
          return result;
        });
        if (!stock && this.litMaterial && contrastInk === undefined)
          display.forEach((material, i) => {
            if (!(materials[i] instanceof MeshBasicMaterial) && !materials[i].transparent &&
                !(material instanceof MeshStandardMaterial && material.aoMap)) ambientMaterials.push(material);
          });
        object.material = Array.isArray(source) ? display : display[0];
        const [paint] = display;
        if (glowing && paint instanceof MeshStandardMaterial)
          this.glow.set(fixture.marker, [...this.glow.get(fixture.marker) ?? [], paint]);
        if (!individualPick && stock && !spiral && !glowing && lit && contrastInk === undefined && !Array.isArray(source)) {
          const mesh = object as StockMesh;
          const key = physicalBatchKey(paint, paint.map ? (separated.has(sh.id) ? texturedBatchKey(mesh, paint) : undefined)
            : !paint.transparent && !paint.alphaMap && !paint.alphaTest ? paint.side : undefined);
          if (key !== undefined) {
            const bucket = batches.get(key) ?? [];
            bucket.push(mesh);
            batches.set(key, bucket);
            if (paint.map && typeof key === 'string' && !texturedSources.has(key))
              texturedSources.set(key, { asset: a, geometry: sourceGeometry });
          }
        }
        // GLTFLoader marks only BLEND as transparent. OPAQUE and MASK remain
        // shadow casters and the latter keeps its texture/vertex alpha cutoff.
        object.userData.hpLightTransparent = !!stock || materials.every(material => material.transparent);
      });
      if (eligible) candidates.push(parts);
      if (stock && stock.opacity > 0 && spiral !== 'down') {
        const shadowRoot = ((sh as import('./editors/decor/types').StockFurnitureModel).exactShadow ? a.scene : stockShadowGeometry(a)).clone(true), shadowWrapper = new Group();
        shadowRoot.scale.copy(root.scale); shadowRoot.position.copy(root.position);
        shadowWrapper.add(shadowRoot);
        shadowWrapper.rotation.y = -(sh.angle ?? 0) * Math.PI / 180;
        shadowWrapper.position.set((sh.x + sh.w / 2) * width, sh.elevation_cm * unit, (sh.y + sh.h / 2) * depth);
        if (fixture) shadowRoot.traverse(part => { part.userData.hpFixtureOwner = fixture.marker; });
        this.stockShadowCasters.add(shadowWrapper);
      }
      wrapper.add(root);wrapper.rotation.y=-(sh.angle??0)*Math.PI/180;wrapper.position.set((sh.x+sh.w/2)*width,sh.elevation_cm*unit,(sh.y+sh.h/2)*depth);this.group.add(wrapper);
      if (ambientMaterials.length && this.ambient.length < MAX_MODEL_AMBIENT_ATLASES) {
        const ao = new LabModelAmbient(wrapper);
        for (const material of ambientMaterials) ao.apply(material);
        this.ambient.push(ao);
      } else {
        for (const material of ambientMaterials) LabModelAmbient.baseLight(material);
      }
    }
    this.setGlow(this.lit);
    this.group.updateMatrixWorld(true);
    for (const proxy of [...this.fixturePicks.children, ...this.fixtureCoats.children]) {
      proxy.matrixAutoUpdate = false;
      proxy.matrix.copy((proxy.userData.hpFixtureSource as Mesh).matrixWorld);
      proxy.userData.hpFixtureSource = undefined;
    }
    this.fixturePicks.updateMatrixWorld(true);
    this.fixtureCoats.updateMatrixWorld(true);
    this.stockShadowCasters.updateMatrixWorld(true);
    for (const [key,meshes] of batches) {
      if (meshes.length < 2) continue;
      // Singletons keep their ordered draw, so classify face contact only
      // after finding a batch candidate.
      const source = typeof key === 'string' && texturedSources.get(key);
      if (source) {
        if (!stockPrimitiveSeparated(source.asset, source.geometry)) continue;
      }
      // Transfer ownership of the first placement material, including its
      // physical shader and uniforms. Untextured tints were baked by stockBatch.
      const paint = meshes[0].material;
      this.stockBatches.add(stockBatch(meshes, paint));
      if (!paint.map) paint.color.set(0xffffff);
      for (const mesh of meshes) {
        baked.set(mesh, paint.id);
        mesh.removeFromParent();
        disposePlacementGeometry(mesh.geometry);
        if (mesh.material !== paint) mesh.material.dispose();
      }
    }
    this.instances.build(candidates, baked, this.stockBatches);
  }

  private displayMaterial(source: ModelMaterial, contrastInk?: string, vertexAlpha = false): ModelMaterial {
    if (contrastInk !== undefined) {
      const material = new MeshBasicMaterial({
        color: contrastInk, map: source.map, alphaMap: source.alphaMap, vertexColors: vertexAlpha,
        transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest,
        side: source.side, depthWrite: source.depthWrite, toneMapped: false,
      });
      material.forceSinglePass = source.forceSinglePass;
      if (source.map) {
        material.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
            'diffuseColor.a *= texture2D(map, vMapUv).a;');
        };
        material.customProgramCacheKey = () => 'houseplan-model-contrast';
      }
      return material;
    }
    if (source instanceof MeshBasicMaterial) {
      // GLTFLoader uses MeshBasicMaterial for KHR_materials_unlit. Keep its
      // vertex channels and alpha untouched and bypass the scene light shader.
      const material = source.clone();
      material.toneMapped = false;
      return material;
    }
    if (this.physical) return this.physical(source);
    const params: MeshBasicMaterialParameters = {
      color: source.color, map: source.map, alphaMap: source.alphaMap, vertexColors: true,
      side: source.side, transparent: source.transparent, opacity: source.opacity,
      alphaTest: source.alphaTest, depthWrite: source.depthWrite, toneMapped: false,
    };
    const material = this.litMaterial?.(params) ?? new MeshBasicMaterial(params);
    material.forceSinglePass = source.forceSinglePass;
    return material;
  }

  dispose(): void {
    this.instances.clear();
    for (const child of this.stockBatches.children) if (child instanceof Mesh) {
      child.geometry.dispose();
      child.material.dispose();
    }
    this.retry = undefined;
    this.stockBatches.clear();
    this.stockShadowCasters.clear();
    for (const proxy of this.fixturePicks.children) ((proxy as Mesh).material as Material).dispose();
    this.fixturePicks.clear();
    this.fixtureCoats.clear();
    this.glow.clear();
    for (const ao of this.ambient) ao.dispose();
    this.ambient = [];
    this.group.traverse(object => {
      if (object instanceof Mesh) {
        disposePlacementGeometry(object.geometry);
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      }
    });
    this.group.clear();
    this.key = '';
    this.shadows = [];
    this.placed = [];
    for (const release of this.assetOwners) release();
    this.assetOwners = [];
  }
}
