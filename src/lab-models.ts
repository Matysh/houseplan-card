/** Lazy GLB decoding, previews and placement controls. */
import {html, nothing} from 'lit';
import { ref } from 'lit/directives/ref.js';
import {LoadingManager, Vector3, Group, Mesh, Float32BufferAttribute, type BufferGeometry, MeshBasicMaterial, Scene, OrthographicCamera, WebGLRenderer, HemisphereLight, DirectionalLight, ACESFilmicToneMapping, EdgesGeometry, Plane, DoubleSide, type Material, type MeshBasicMaterialParameters, type MeshStandardMaterial, type Object3D} from 'three';
import {LineSegments2} from 'three/addons/lines/LineSegments2.js';
import {LineSegmentsGeometry} from 'three/addons/lines/LineSegmentsGeometry.js';
import {LineMaterial} from 'three/addons/lines/LineMaterial.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import {CANVAS_LIMIT, GRID_PITCH} from './canvas-constants';
import {ensureSettingsDialogStyles} from './editors/settings-styles';
import {dialogPresence} from './dialog-presence';

import { captureWriteAuthority } from './config-write-context';
import { langOf } from './i18n';
import type { DecorModel3d } from './editors/decor/types';
import { cmPerNorm, patchDecorProperties } from './editors/properties/transforms';
import { FURNITURE_ELEVATION_BOUNDS, FURNITURE_HEIGHT_BOUNDS, sceneHeightContains,
  sceneHeightInput, sceneHeightText, type SceneHeightBounds } from './editors/scene-height-input';
import { loadModelAsset, loadModelThumbnail, ownModelAsset, modelSize, modelStatus, readModelAssets, rememberModelAsset, MAX_MODEL_BYTES,
  type LoadedModelAsset, type ModelAssetRow } from './model-assets';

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
const thumbnail='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><rect x="3" y="3" width="94" height="94" rx="2" stroke="#03a9f4" stroke-width="2" fill="#03a9f4" fill-opacity=".12"/><path d="M30 38L50 27L70 38V62L50 73L30 62ZM30 38L50 50L70 38M50 50V73" fill="none" stroke="#03a9f4" stroke-width="2"/></svg>');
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

export async function decodeModelAsset(record: ModelAssetRow, bytes: ArrayBuffer, thumbnailOnly = false): Promise<LoadedModelAsset> {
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
  try { renderModelPreviews(asset, thumbnailOnly); } catch { /* Bounds remain available when the preview context is unavailable. */ }
  return asset;
}

const words = {
  en: ['3D models', 'Upload GLB', 'Loading…', 'Export a self-contained GLB. Up to 10 MiB per model.',
    'Delete file', 'Remove existing placements first.', 'Close', 'Place', 'Placement dimensions',
    'Length', 'Width', 'Height', 'Height above floor', 'Check units of the export. A dimension is below 1 cm or above 10 m.',
    'Cancel', 'Save', 'Rotation', 'Plan dimensions', 'Replace model file', 'Model file unavailable',
    'Model exceeds the 3D floor budget', 'Enter valid positive dimensions and a non-negative height above floor.',
    'Edit 3D model', 'triangles', 'files', 'placements', 'Changing height keeps the lower edge in place.',
    'Height from floor to the lower edge.', 'Choose a valid self-contained GLB 2.0 file.',
    'The GLB exceeds 10 MiB.', 'The shared decor library is full.', 'The 3D model operation failed.'],
  ru: ['3D-модели', 'Загрузить GLB', 'Загрузка…', 'Экспортируйте самодостаточный GLB. До 10 МиБ на модель.',
    'Удалить файл', 'Сначала удалите экземпляры с плана.', 'Закрыть', 'Разместить', 'Размеры при размещении',
    'Длина', 'Ширина', 'Высота', 'Высота над полом', 'Проверьте единицы экспорта. Один из размеров меньше 1 см или больше 10 м.',
    'Отмена', 'Сохранить', 'Поворот', 'Размеры на плане', 'Заменить файл', 'Файл модели недоступен',
    'Модель превышает бюджет 3D для этажа', 'Введите положительные размеры и неотрицательную высоту над полом.',
    'Изменение 3D-модели', 'треугольников', 'файлов', 'на плане', 'Изменение высоты сохраняет положение нижней грани.',
    'Расстояние от пола до нижней грани модели.', 'Выберите исправный самодостаточный GLB 2.0.',
    'Размер файла превышает 10 МиБ.', 'Хранилище декора заполнено.', 'Операция с 3D-моделью не выполнена.'],
  de: ['3D-Modelle', 'GLB hochladen', 'Wird geladen …', 'Eigenständige GLB-Datei bis 10 MiB exportieren.',
    'Datei löschen', 'Zuerst die Platzierungen entfernen.', 'Schließen', 'Platzieren', 'Platzierungsmaße',
    'Länge', 'Breite', 'Höhe', 'Höhe über dem Boden', 'Exporteinheiten prüfen. Ein Maß liegt unter 1 cm oder über 10 m.',
    'Abbrechen', 'Speichern', 'Drehung', 'Planmaße', 'Modelldatei ersetzen', 'Modelldatei nicht verfügbar',
    'Das Modell überschreitet das 3D-Budget der Etage', 'Positive Maße und eine nichtnegative Höhe eingeben.',
    '3D-Modell bearbeiten', 'Dreiecke', 'Dateien', 'Platzierungen', 'Die Unterkante bleibt an ihrer Position.',
    'Abstand vom Boden zur Unterkante des Modells.', 'Eine gültige eigenständige GLB-2.0-Datei auswählen.',
    'Die GLB-Datei überschreitet 10 MiB.', 'Der gemeinsame Dekorspeicher ist voll.', 'Die 3D-Modellaktion ist fehlgeschlagen.'],
  fr: ['Modèles 3D', 'Importer un GLB', 'Chargement…', 'Exportez un GLB autonome de 10 Mio maximum.',
    'Supprimer le fichier', 'Retirez d’abord les placements.', 'Fermer', 'Placer', 'Dimensions du placement',
    'Longueur', 'Largeur', 'Hauteur', 'Hauteur au-dessus du sol', 'Vérifiez les unités. Une dimension est inférieure à 1 cm ou dépasse 10 m.',
    'Annuler', 'Enregistrer', 'Rotation', 'Dimensions sur le plan', 'Remplacer le fichier', 'Fichier du modèle indisponible',
    'Le modèle dépasse le budget 3D de l’étage', 'Saisissez des dimensions positives et une hauteur au sol non négative.',
    'Modifier le modèle 3D', 'triangles', 'fichiers', 'placements', 'La hauteur du bord inférieur reste inchangée.',
    'Distance du sol au bord inférieur du modèle.', 'Choisissez un fichier GLB 2.0 autonome valide.',
    'Le fichier GLB dépasse 10 Mio.', 'La bibliothèque de décoration est pleine.', 'L’opération sur le modèle 3D a échoué.'],
};
const keys = ['title', 'upload', 'loading', 'intro', 'remove', 'inUse', 'close', 'place', 'dimensions',
  'length', 'width', 'height', 'elevation', 'units', 'cancel', 'save', 'rotation', 'properties', 'replace',
  'missing', 'budget', 'invalidNumber', 'changed', 'triangles', 'files', 'placements', 'heightHelp',
  'elevationHelp', 'invalidModel', 'tooLarge', 'capacity', 'error'] as const;
type Label = typeof keys[number];
const strings = (host: any) => {
  const locale = langOf(host._presentation, host._config?.language);
  const dictionary = words[locale as keyof typeof words] ?? words.en;
  return (key: Label) => dictionary[keys.indexOf(key)];
};

type ModelMeasure = 'length' | 'width' | 'height' | 'elevation';
type MeasureInputs = Partial<Record<ModelMeasure, string>>;

interface EditorState {
  authority: object;
  open: boolean;
  space?: string;
  busy: boolean;
  selected: string;
  assets: ModelAssetRow[];
  art: Map<string, string>;
  visible: Map<Element, ModelAssetRow>;
  observer?: IntersectionObserver;
  previewQueue: Map<string, ModelAssetRow>;
  previewing: Set<string>;
  error: string;
  total: number;
  count: number;
  size: { w: number; d: number; h: number };
  sizeInputs: MeasureInputs;
  dialog?: { space: string; draft: DecorModel3d; inputs: MeasureInputs };
}
const editors = new WeakMap<object, EditorState>();
function editor(host: any): EditorState {
  const authority = host.planHost.authorityKey;
  let state = editors.get(host);
  if (!state || state.authority !== authority) {
    state?.observer?.disconnect();
    state = { authority, open: false, busy: false, selected: '', assets: [], art: new Map(), visible: new Map(), previewQueue: new Map(), previewing: new Set(),
      error: '', total: 0, count: 0, size: { w: 0, d: 0, h: 0 }, sizeInputs: {} };
    editors.set(host, state);
  }
  return state;
}
function select(state: EditorState, row: ModelAssetRow) {
  const [w, h, d] = modelSize(row);
  state.selected = row.asset_id;
  state.size = { w: w * 100, h: h * 100, d: d * 100 };
  state.sizeInputs = {};
}
export function openLabModelProperties(runtime: any, shape: DecorModel3d) {
  const host = runtime.host;
  const state = editor(host);
  state.dialog = { space: host._space, draft: { ...shape }, inputs: {} };
  state.error = '';
  ensureSettingsDialogStyles(host);
  host.requestUpdate();
}
function queuePreview(host: any, state: EditorState, row: ModelAssetRow): void {
  if (!state.open || state.art.has(row.asset_id) || state.previewing.has(row.asset_id)) return;
  state.previewQueue.set(row.asset_id, row);
  if (state.previewing.size >= 2) return;
  const next = state.previewQueue.values().next().value;
  if (!next) return;
  state.previewQueue.delete(next.asset_id);
  state.previewing.add(next.asset_id);
  const live = captureWriteAuthority(host);
  void loadModelThumbnail(host, next).then(src => {
    if (src && live() && state.open) { state.art.set(next.asset_id, src); host.requestUpdate(); }
  }).catch(() => {}).finally(() => {
    state.previewing.delete(next.asset_id);
    const queued = state.previewQueue.values().next().value;
    if (queued && live()) queuePreview(host, state, queued);
  });
}

function observePreview(host: any, state: EditorState, row: ModelAssetRow, element?: Element) {
  if (!element || state.art.has(row.asset_id) || !state.open) return;
  state.observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const candidate = state.visible.get(entry.target);
      state.observer?.unobserve(entry.target);
      state.visible.delete(entry.target);
      if (candidate) queuePreview(host, state, candidate);
    }
  });
  state.visible.set(element, row);
  state.observer.observe(element);
}

export function renderLabModelButton(runtime: any) {
  const host = runtime.host, label = strings(host);
  if (!host._canEdit || host._haModelAssetsApi !== 1 || !host.planHost.capabilities.decorAssets) return nothing;
  const open = async () => {
    const state = editor(host), live = captureWriteAuthority(host);
    ensureSettingsDialogStyles(host);
    state.open = true;
    state.space = host._space;
    state.busy = true;
    state.error = '';
    host.requestUpdate();
    try {
      const response = await host.planHost.request({ type: 'houseplan/assets/list' }) as { assets?: unknown[] };
      if (!live() || !state.open) return;
      state.assets = readModelAssets(response);
      state.count = response.assets?.length ?? 0;
      state.total = (response.assets ?? []).reduce<number>((sum, row) => {
        const value = Number((row as { bytes?: unknown } | null)?.bytes);
        return sum + (Number.isFinite(value) && value > 0 ? value : 0);
      }, 0);
      if (state.assets.length && !state.assets.some(row => row.asset_id === state.selected)) select(state, state.assets[0]);
      state.busy = false;
      host.requestUpdate();
    } catch {
      if (live()) state.error = label('error');
    } finally {
      if (live()) { state.busy = false; host.requestUpdate(); }
    }
  };
  return html`<button class="btn dtool" data-hp="tool" data-tool="model3d" data-editor-palette="model3d" @click=${open}>
    <ha-icon icon="mdi:cube-outline"></ha-icon><span class="ml">${label('title')}</span></button>`;
}

export function renderLabModels(runtime: any) {
  const host = runtime.host, state = editor(host), label = strings(host);
  if (state.open && (state.space !== host._space || host._mode !== 'decor' || !host._canEdit)) {
    state.open = false;
    state.observer?.disconnect();
    state.visible.clear();
    state.previewQueue.clear();
  }
  const active = state.dialog?.space === host._space && host._canEdit && host._mode === 'decor'
    ? state.dialog : undefined;
  const dialog = active?.draft;
  const close = () => {
    state.open = false;
    state.observer?.disconnect();
    state.visible.clear();
    state.previewQueue.clear();
    host.requestUpdate();
  };
  const closeProperties = () => { state.dialog = undefined; host.requestUpdate(); };
  const imperial = Boolean(host._imperial), unit = imperial ? 'in' : 'cm';
  const cellCm = host._cellCm, factor = cmPerNorm(cellCm);
  const planBounds: SceneHeightBounds = [.1, CANVAS_LIMIT * cellCm];
  const display = (value: number) => sceneHeightText(Number(value.toFixed(2)), imperial);
  const measure = (inputs: MeasureInputs, name: ModelMeasure, value: number, bounds: SceneHeightBounds) => {
    const raw = inputs[name];
    if (raw === undefined) return sceneHeightContains(value, bounds) ? value : undefined;
    const parsed = sceneHeightInput(raw, imperial, bounds);
    return parsed.ok ? parsed.value : undefined;
  };
  const input = (inputs: MeasureInputs, name: ModelMeasure, value: number, bounds: SceneHeightBounds, help?: Label) =>
    html`<div class="hpf-field"><label class="hpf-label">${label(name)}${help ?
      html`<hp-help .text=${label(help)}></hp-help>` : nothing}</label><div class="colorrow">
      <input class="hpf-input namein" data-model-field=${name} type="number"
        min=${sceneHeightText(bounds[0], imperial)} max=${sceneHeightText(bounds[1], imperial)} step="any"
        .value=${inputs[name] ?? display(value)}
        @input=${(event: Event) => { inputs[name] = (event.target as HTMLInputElement).value; host.requestUpdate(); }}/>
      <span>${unit}</span>
    </div></div>`;
  const used = (row: ModelAssetRow) => row.used_by?.length ?? 0;
  const upload = async (event: Event, replace: boolean) => {
    const control = event.target as HTMLInputElement, file = control.files?.[0];
    if (!file) return;
    control.value = '';
    const live = captureWriteAuthority(host);
    const space = host._space;
    state.error = '';
    if (!/\.glb$/i.test(file.name) || !file.size || file.size > MAX_MODEL_BYTES) {
      state.error = label(file.size > MAX_MODEL_BYTES ? 'tooLarge' : 'invalidModel');
      host.requestUpdate();
      return;
    }
    state.busy = true;
    host.requestUpdate();
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      const response = await host.planHost.http.request('/api/houseplan/assets/upload', { method: 'POST', body: form });
      const data = await response.json();
      if (!live() || space !== host._space || (replace ? state.dialog?.draft !== dialog : !state.open)) return;
      const row = readModelAssets({ assets: [data.asset] })[0];
      if (!response.ok || !row) {
        const reason = data.error === 'capacity_exceeded' ? 'capacity' : data.error === 'too_large' ? 'tooLarge' : 'invalidModel';
        throw Error(label(reason) + (typeof data.message === 'string' ? ' ' + data.message : ''));
      }
      rememberModelAsset(host, row);
      if (replace && state.dialog && dialog) {
        state.dialog.draft = { ...dialog, name: row.name, asset_id: row.asset_id };
      } else {
        state.assets = [row, ...state.assets.filter(value => value.asset_id !== row.asset_id)];
        if (!data.reused) { state.count++; state.total += row.bytes; }
        select(state, row);
      }
      if (!replace) queuePreview(host, state, row);
    } catch (error) {
      if (live()) state.error = error instanceof Error ? error.message : label('error');
    } finally {
      state.busy = false;
      if (live()) host.requestUpdate();
    }
  };
  const remove = async (row: ModelAssetRow) => {
    const live = captureWriteAuthority(host);
    try {
      await host.planHost.request({ type: 'houseplan/assets/delete', asset_id: row.asset_id });
      if (!live() || !state.open) return;
      state.assets = state.assets.filter(value => value.asset_id !== row.asset_id);
      state.art.delete(row.asset_id);
      state.count--;
      state.total -= row.bytes;
      if (state.selected === row.asset_id) state.selected = '';
    } catch {
      if (live()) state.error = used(row) ? label('inUse') : label('error');
    } finally {
      if (live()) host.requestUpdate();
    }
  };
  const placementSize = {
    w: measure(state.sizeInputs, 'length', state.size.w, planBounds),
    d: measure(state.sizeInputs, 'width', state.size.d, planBounds),
    h: measure(state.sizeInputs, 'height', state.size.h, FURNITURE_HEIGHT_BOUNDS),
  };
  const save = () => {
    if (!active || !dialog || !host._curSpaceCfg || !host._canEdit) return;
    const w = measure(active.inputs, 'length', dialog.w * factor, planBounds);
    const h = measure(active.inputs, 'width', dialog.h * factor, planBounds);
    const height = measure(active.inputs, 'height', dialog.height_cm, FURNITURE_HEIGHT_BOUNDS);
    const elevation = measure(active.inputs, 'elevation', dialog.elevation_cm, FURNITURE_ELEVATION_BOUNDS);
    const angle = dialog.angle ?? 0;
    const wide = w === undefined || active.inputs.length === undefined
      ? dialog : patchDecorProperties(dialog, 'w', w, cellCm);
    const sized = !wide || h === undefined || active.inputs.width === undefined
      ? wide : patchDecorProperties(wide, 'h', h, cellCm);
    if (w === undefined || h === undefined || height === undefined || elevation === undefined
        || !sized || sized.kind !== 'model3d' || !sceneHeightContains(angle, [-360, 360])) {
      state.error = label('invalidNumber');
      host.requestUpdate();
      return;
    }
    const changed = { ...sized, height_cm: height, elevation_cm: elevation };
    const before = runtime._geometrySnapshot();
    host._curSpaceCfg.decor = host._decorList.map((shape: DecorModel3d) => shape.id === dialog.id ? changed : shape);
    closeProperties();
    runtime._recordGeometry(label('changed'), before);
    runtime._saveConfig();
  };
  const place = async () => {
    const row = state.assets.find(asset => asset.asset_id === state.selected);
    const { w, d, h } = placementSize;
    if (!row || !host._canEdit || w === undefined || d === undefined || h === undefined) return;
    const live = captureWriteAuthority(host), space = host._space;
    state.busy = true;
    host.requestUpdate();
    try {
      const asset = await loadModelAsset(host, row).catch(() => null);
      if (!live() || !state.open || host._space !== space || host._mode !== 'decor') return;
      host._decorImagePalette = { asset_id: row.asset_id, name: row.name, width: 0, height: 0, bytes: row.bytes,
        mime: 'image/png', url: asset?.topView ?? thumbnail,
        modelPlacement: { widthCm: w, depthCm: d, heightCm: h } };
      host._decorTool = 'image';
      close();
    } catch {
      if (live() && state.open) state.error = label('missing');
    } finally {
      state.busy = false;
      if (live()) host.requestUpdate();
    }
  };
  const uploadControl = (replace: boolean) => html`<label class="btn imageupload"><ha-icon icon="mdi:upload"></ha-icon>
    ${label(state.busy ? 'loading' : replace ? 'replace' : 'upload')}
    <input type="file" accept=".glb,model/gltf-binary" ?disabled=${state.busy} @change=${(event: Event) => upload(event, replace)}/></label>`;
  const error = state.error ? html`<div role="alert" class="habindingbanner">${state.error}</div>` : nothing;
  return html`
    ${dialogPresence(state.open ? html`<hp-dialog form-shell settings-layout class="ui-dialog" wide data-model-dialog="catalog" .hass=${host._presentation}
      .title=${label('title')} icon="mdi:cube-outline" @hp-close=${close}>
      <div class="body hpf-form" style="display:grid;gap:16px;padding:20px">
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">${uploadControl(false)}
          <span style="font-size:12px;color:var(--secondary-text-color)">${state.count} / 200 ${label('files')} ·
            ${(state.total / 1048576).toFixed(2)} / 256 MiB</span></div>
        <p class="rhint">${label('intro')}</p>${error}
        <div style="display:grid;gap:8px">${state.assets.map(row => {
          const [w, h, d] = modelSize(row);
          return html`<div style="display:flex;gap:8px;align-items:stretch">
            <button class="btn" aria-pressed=${state.selected === row.asset_id}
              style="flex:1;justify-content:flex-start;text-align:left;min-height:96px;gap:14px"
              @click=${() => { select(state, row); host.requestUpdate(); }}>
              <img src=${state.art.get(row.asset_id) ?? thumbnail} alt="" width="96" height="80"
                ${ref(element => observePreview(host, state, row, element))}
                style="display:block;flex:0 0 96px;object-fit:contain;background:var(--secondary-background-color,#f5f5f5)"/>
              <span style="display:grid;gap:4px"><strong>${row.name}</strong>
              <small>${[w, d, h].map(v => display(v * 100)).join(' × ')} ${unit} ·
                ${row.model.triangles} ${label('triangles')} ${used(row) ? `· ${used(row)} ${label('placements')}` : ''}</small></span></button>
            <button class="btn ghost" aria-label=${label('remove')} data-hp-tooltip=${label(used(row) ? 'inUse' : 'remove')}
              ?disabled=${!!used(row)} @click=${() => remove(row)}><ha-icon icon="mdi:delete-outline"></ha-icon></button>
          </div>`;
        })}</div>
        ${state.selected ? html`<div class="hpf-section-title">${label('dimensions')}</div>
          <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px">
            ${input(state.sizeInputs, 'length', state.size.w, planBounds)}
            ${input(state.sizeInputs, 'width', state.size.d, planBounds)}
            ${input(state.sizeInputs, 'height', state.size.h, FURNITURE_HEIGHT_BOUNDS)}
          </div>
          ${Object.values(placementSize).some(v => v !== undefined && (v < 1 || v > 1000)) ?
            html`<p class="habindingbanner">${label('units')}</p>` : nothing}` : nothing}
      </div><div class="row" slot="footer"><button class="btn ghost" @click=${close}>${label('close')}</button>
        <span class="spacer"></span><button class="btn on" ?disabled=${!state.selected || state.busy || Object.values(placementSize).some(v => v === undefined)}
          data-model-action="place" @click=${place}><ha-icon icon="mdi:cursor-default-click-outline"></ha-icon>${label('place')}</button></div>
    </hp-dialog>` : nothing)}
    ${dialogPresence(dialog && active ? html`<hp-dialog form-shell settings-layout compact wide class="ui-dialog" data-model-dialog="properties" .hass=${host._presentation}
      .title=${dialog.name} icon="mdi:cube-outline" @hp-close=${closeProperties}>
      <div class="body hpf-form" style="padding:20px;display:grid;gap:16px">
        <div class="hpf-section-title">${label('properties')}</div>
        ${input(active.inputs, 'length', dialog.w * factor, planBounds)}
        ${input(active.inputs, 'width', dialog.h * factor, planBounds)}
        <div class="hpf-field"><label>${label('rotation')}</label><div class="colorrow">
          <input class="hpf-input" data-model-field="rotation" type="number" min="-360" max="360" .value=${String(dialog.angle ?? 0)}
            @input=${(event: Event) => dialog.angle = (event.target as HTMLInputElement).valueAsNumber}/><span>°</span></div></div>
        <div class="hpf-section-title">3D</div>
        ${input(active.inputs, 'height', dialog.height_cm, FURNITURE_HEIGHT_BOUNDS, 'heightHelp')}
        ${input(active.inputs, 'elevation', dialog.elevation_cm, FURNITURE_ELEVATION_BOUNDS, 'elevationHelp')}
        ${modelStatus(host, dialog.id) === 'over-budget' ? html`<p class="rhint">${label('budget')}</p>` : nothing}
        ${['missing', 'decode-error'].includes(modelStatus(host, dialog.id) ?? '') ?
          html`<p class="rhint">${label('missing')}</p>${uploadControl(true)}` : nothing}
        ${error}
      </div><div class="row" slot="footer"><button class="btn ghost" @click=${closeProperties}>${label('cancel')}</button>
        <span class="spacer"></span><button class="btn on" data-model-action="save" @click=${save}>${label('save')}</button></div>
    </hp-dialog>` : nothing)}`;
}

type ModelMaterial = MeshBasicMaterial | MeshStandardMaterial;

export class LabModelWorld {
  readonly group = new Group();
  private key = '';
  shadows:LabModelFloorShadow[]=[];
  private assetOwners: (() => void)[] = [];
  get shadowKey(){return this.key;}
  constructor(_changed?: () => void, private litMaterial?: (params: MeshBasicMaterialParameters) => MeshBasicMaterial) {}
  present(shapes: readonly DecorModel3d[], width: number, depth: number, cellCm: number,
    assets: ReadonlyMap<string, LoadedModelAsset> = new Map(), revision = 0, contrastInk?: string) {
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
    for(const sh of shapes){const a=assets.get(sh.asset_id);if(!a)continue;const root=a.scene.clone(true),wrapper=new Group(),s=a.size,min=a.min;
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
        const display = materials.map(material => this.displayMaterial(material, contrastInk, contrastVertexAlpha));
        object.material = Array.isArray(source) ? display : display[0];
        // GLTFLoader marks only BLEND as transparent. OPAQUE and MASK remain
        // shadow casters and the latter keeps its texture/vertex alpha cutoff.
        object.userData.hpLightTransparent = materials.every(material => material.transparent);
      });
      wrapper.add(root);wrapper.rotation.y=-(sh.angle??0)*Math.PI/180;wrapper.position.set((sh.x+sh.w/2)*width,sh.elevation_cm*unit,(sh.y+sh.h/2)*depth);this.group.add(wrapper);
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
