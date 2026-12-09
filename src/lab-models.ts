/** GLB decoding, previews and WebGL scene meshes. */
import { stockShadowGeometry } from './stock-shadow-geometry';
import { prepareStockModelShadows } from './stock-model-shadow';
import { LabModelAmbient } from './lab-model-ambient';
import { resolveSurface } from './furniture-patterns';
import { patternTexture } from './furniture-pattern-texture';
import {Color, LoadingManager, Matrix3, Vector3, Group, Mesh, Float32BufferAttribute, Uint32BufferAttribute, BufferGeometry, MeshBasicMaterial, Scene, OrthographicCamera, WebGLRenderer, HemisphereLight, DirectionalLight, ACESFilmicToneMapping, EdgesGeometry, Plane, DoubleSide, type Material, type MeshBasicMaterialParameters, type MeshStandardMaterial, type Object3D} from 'three';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {GRID_PITCH} from './canvas-constants';
import type { DecorModel3d } from './editors/decor/types';
import { MAX_MODEL_BYTES, modelSize, ownModelAsset, type LoadedModelAsset, type ModelAssetRow } from './model-assets';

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
// Render the actual GLB once, including its materials/textures. Reopening the
// catalog only displays cached images, without keeping another WebGL context.
function renderModelPreviews(asset: LoadedModelAsset, thumbnailOnly: boolean) {
  const renderer=new WebGLRenderer({alpha:true,antialias:true});
  try{
    renderer.setClearColor(0,0);
    renderer.toneMapping=ACESFilmicToneMapping;
      const scene=new Scene(),center=new Vector3(...asset.min).addScaledVector(new Vector3(...asset.size),.5);
      const model=new Group();model.add(asset.scene.clone(true));model.position.copy(center).negate();scene.add(model);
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
      asset.preview=renderer.domElement.toDataURL('image/png');
      if (thumbnailOnly) return;
      // Exact X/Z footprint, without catalog padding or perspective. Image +Y
      // points along world +Z, matching decor coordinates and its rotation.
      const top=new OrthographicCamera(-asset.size[0]/2,asset.size[0]/2,asset.size[2]/2,-asset.size[2]/2,radius*.01,radius*10);
      top.up.set(0,0,-1);top.position.set(0,radius*3,0);top.lookAt(0,0,0);
      const pixels=1024/Math.max(asset.size[0],asset.size[2]);
      renderer.setSize(Math.max(1,Math.round(asset.size[0]*pixels)),Math.max(1,Math.round(asset.size[2]*pixels)),false);
      renderer.render(scene,top);asset.shadowMask=shadowMask(renderer.domElement);
      // Keep only the lowest 2.5% of the geometry: legs contact the floor
      // individually, while a cabinet gets a continuous halo around its base.
      const contactMaterial=new MeshBasicMaterial({color:0xffffff,side:DoubleSide});
      scene.overrideMaterial=contactMaterial;
      renderer.clippingPlanes=[new Plane(new Vector3(0,-1,0),-asset.size[1]/2+asset.size[1]*.025)];
      try{renderer.render(scene,top);asset.contactMask=shadowMask(renderer.domElement);}
      finally{renderer.clippingPlanes=[];scene.overrideMaterial=null;contactMaterial.dispose();}
      const disposeEdges=topViewEdges(model);
      try{renderer.render(scene,top);asset.topView=renderer.domElement.toDataURL('image/png');}
      finally{disposeEdges();}
  } finally { renderer.dispose(); renderer.forceContextLoss(); }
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
  previews = true, stockCacheScope?: string): Promise<LoadedModelAsset> {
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
    if (previews) renderModelPreviews(asset, thumbnailOnly);
    else if (record.contactShadows) await prepareStockModelShadows(asset, stockCacheScope);
  } catch { /* The model remains available when the preview context is unavailable. */ }
  return asset;
}

type ModelMaterial = MeshBasicMaterial | MeshStandardMaterial;
type StockMesh = Mesh<BufferGeometry, MeshBasicMaterial>;

// Closed, opaque stock meshes can share one material after baking the existing
// vertex color and instance transform. BLEND still sorts as an individual mesh.
function stockBatch(meshes: readonly StockMesh[], material: MeshBasicMaterial): StockMesh {
  const size = meshes.reduce((sum, mesh) => sum + mesh.geometry.getAttribute('position').count, 0);
  const elements = meshes.reduce((sum, mesh) =>
    sum + (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count), 0);
  const positions = new Float32Array(size * 3);
  const colors = new Float32Array(size * 3);
  const normals = new Float32Array(size * 3);
  const normalMatrix = new Matrix3();
  const faces = new Uint32Array(elements);
  const point = new Vector3();
  let first = 0, cursor = 0;
  for (const mesh of meshes) {
    const { geometry, matrixWorld } = mesh;
    const position = geometry.getAttribute('position');
    const pigment = geometry.getAttribute('color');
    const normal = geometry.getAttribute('normal');
    normalMatrix.getNormalMatrix(matrixWorld);
    const tint = mesh.material.color;
    for (let i = 0; i < position.count; i++) {
      const offset = (first + i) * 3;
      point.fromBufferAttribute(position, i).applyMatrix4(matrixWorld).toArray(positions, offset);
      point.fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).toArray(normals, offset);
      colors[offset] = pigment.getX(i) * tint.r;
      colors[offset + 1] = pigment.getY(i) * tint.g;
      colors[offset + 2] = pigment.getZ(i) * tint.b;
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
    .setAttribute('color', new Float32BufferAttribute(colors, 3))
    .setIndex(new Uint32BufferAttribute(faces, 1));
  const result = new Mesh(geometry, material);
  result.userData.hpLightTransparent = true;
  return result;
}

// An atlas has 768² depth and red texels. Bound the total independently
// of the geometry budget, including floors with many tiny imported meshes.
const MAX_MODEL_AMBIENT_ATLASES = 8;

export class LabModelWorld {
  readonly group = new Group();
  readonly stockBatches = new Group();
  readonly stockShadowCasters = new Group();
  private key = '';
  shadows:LabModelFloorShadow[]=[];
  private assetOwners: (() => void)[] = [];
  private ambient: LabModelAmbient[] = [];
  prepareAmbient(renderer: WebGLRenderer): void { for (const ao of this.ambient) ao.prepare(renderer); }
  invalidateAmbient(): void { for (const ao of this.ambient) ao.invalidate(); }
  get shadowKey(){return this.key;}
  constructor(_changed?: () => void, private litMaterial?: (params: MeshBasicMaterialParameters) => MeshBasicMaterial) {}
  present(shapes: readonly DecorModel3d[], width: number, depth: number, cellCm: number,
    assets: ReadonlyMap<string, LoadedModelAsset> = new Map(), revision: number | string = 0, contrastInk?: string) {
    const key = JSON.stringify([revision, shapes, width, depth, cellCm, contrastInk]);
    if (key === this.key) return;
    const sources = new Set(shapes.flatMap(shape => {
      const asset = assets.get(shape.asset_id);
      return asset ? [asset] : [];
    }));
    const owners = [...sources].map(ownModelAsset);
    this.dispose();
    this.key = key;
    this.assetOwners = owners;
    const unit = GRID_PITCH / cellCm;
    const batches = new Map<number, StockMesh[]>();
    for(const sh of shapes){const a=assets.get(sh.asset_id);if(!a)continue;const root=a.scene.clone(true),wrapper=new Group(),s=a.size,min=a.min;
      const stock = 'stock' in sh ? (sh as import('./editors/decor/types').StockFurnitureModel).stock : undefined;
      const ambientMaterials: MeshBasicMaterial[] = [];
      const sx=sh.w*width/s[0],sy=sh.height_cm*unit/s[1],sz=sh.h*depth/s[2];
      if(a.shadowMask&&a.contactMask)this.shadows.push({x:(sh.x+sh.w/2)*width,y:(sh.y+sh.h/2)*depth,w:sh.w*width,h:sh.h*depth,
        angle:(sh.angle??0)*Math.PI/180,elevation:Math.max(0,sh.elevation_cm),unit,
        flip_h: !!sh.flip_h, flip_v: !!sh.flip_v, mask:a.shadowMask,contact:a.contactMask});
      const mx = sh.flip_h ? -sx : sx, mz = sh.flip_v ? -sz : sz;
      root.scale.set(mx, sy, mz);
      root.position.set(-(min[0] + s[0] / 2) * mx, -min[1] * sy, -(min[2] + s[2] / 2) * mz);
      root.traverse(object => {
        if (!(object instanceof Mesh)) return;
        const source = object.material as ModelMaterial | ModelMaterial[];
        const materials = Array.isArray(source) ? source : [source];
        const lit = materials.some(material => !(material instanceof MeshBasicMaterial));
        object.geometry = object.geometry.clone();
        const vertexColor = object.geometry.getAttribute('color');
        const contrastVertexAlpha = contrastInk !== undefined && vertexColor?.itemSize === 4;
        if (contrastVertexAlpha) {
          const rgba = new Float32BufferAttribute(new Float32Array(vertexColor.count * 4).fill(1), 4);
          for (let i = 0; i < vertexColor.count; i++) rgba.setW(i, vertexColor.getW(i));
          object.geometry.setAttribute('color', rgba);
        }
        if (lit && contrastInk === undefined) {
          if (!object.geometry.hasAttribute('normal')) object.geometry.computeVertexNormals();
          const normals = object.geometry.getAttribute('normal');
          const previous = object.geometry.getAttribute('color');
          const channels = previous?.itemSize === 4 ? 4 : 3;
          const colors = new Float32Array(normals.count * channels);
          for (let i = 0; i < normals.count; i++) {
            const shade = .76 + .20 * Math.max(0, normals.getY(i)) + .08 * normals.getX(i) - .08 * normals.getZ(i);
            colors[i * channels] = (previous?.getX(i) ?? 1) * shade;
            colors[i * channels + 1] = (previous?.getY(i) ?? 1) * shade;
            colors[i * channels + 2] = (previous?.getZ(i) ?? 1) * shade;
            if (channels === 4) colors[i * channels + 3] = previous.getW(i);
          }
          object.geometry.setAttribute('color', new Float32BufferAttribute(colors, channels));
        }
        const display = materials.map(material => {
          const result = this.displayMaterial(material, contrastInk, contrastVertexAlpha);
          if (stock && contrastInk === undefined) {
            const slot = stock.finishes?.find(finish => finish.key === material.name);
            const modified = slot && (sh.material_colors?.[slot.key] || sh.material_patterns?.[slot.key] || sh.material_modes?.[slot.key]);
            if (slot && modified) {
              const finish = resolveSurface(slot, sh);
              if (finish.mode !== 'catalog' || finish.preset.id !== 'original') {
                result.color.set(finish.applied.color);
                result.map = object.geometry.hasAttribute('uv') ? patternTexture(finish.applied.pattern) : null;
              }
            } else if (stock.tint) result.color.lerp(new Color(stock.tint), .22);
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
          display.forEach((material, i) => { if (!(materials[i] instanceof MeshBasicMaterial) && !materials[i].transparent) ambientMaterials.push(material); });
        object.material = Array.isArray(source) ? display : display[0];
        const [paint] = display;
        if (stock && lit && contrastInk === undefined && !Array.isArray(source) && !paint.transparent
            && !paint.map && !paint.alphaMap && !paint.alphaTest) {
          const bucket = batches.get(paint.side) ?? [];
          bucket.push(object as StockMesh);
          batches.set(paint.side, bucket);
        }
        // GLTFLoader marks only BLEND as transparent. OPAQUE and MASK remain
        // shadow casters and the latter keeps its texture/vertex alpha cutoff.
        object.userData.hpLightTransparent = !!stock || materials.every(material => material.transparent);
      });
      if (stock && stock.opacity > 0) {
        const shadowRoot = stockShadowGeometry(a).clone(true), shadowWrapper = new Group();
        shadowRoot.scale.copy(root.scale); shadowRoot.position.copy(root.position);
        shadowWrapper.add(shadowRoot);
        shadowWrapper.rotation.y = -(sh.angle ?? 0) * Math.PI / 180;
        shadowWrapper.position.set((sh.x + sh.w / 2) * width, sh.elevation_cm * unit, (sh.y + sh.h / 2) * depth);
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
    this.group.updateMatrixWorld(true);
    this.stockShadowCasters.updateMatrixWorld(true);
    for (const meshes of batches.values()) {
      if (meshes.length < 2) continue;
      const params = { vertexColors: true, side: meshes[0].material.side, toneMapped: false };
      this.stockBatches.add(stockBatch(meshes, this.litMaterial?.(params) ?? new MeshBasicMaterial(params)));
      for (const mesh of meshes) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
    }
  }

  private displayMaterial(source: ModelMaterial, contrastInk?: string, vertexAlpha = false): MeshBasicMaterial {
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
    for (const child of this.stockBatches.children) if (child instanceof Mesh) {
      child.geometry.dispose();
      child.material.dispose();
    }
    this.stockBatches.clear();
    this.stockShadowCasters.clear();
    for (const ao of this.ambient) ao.dispose();
    this.ambient = [];
    this.group.traverse(object => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.dispose();
      }
    });
    this.group.clear();
    this.key = '';
    this.shadows = [];
    for (const release of this.assetOwners) release();
    this.assetOwners = [];
  }
}
