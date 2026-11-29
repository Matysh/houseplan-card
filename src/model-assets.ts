import type { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three';
import { DECOR_ASSET_ID_RE, DECOR_ASSET_RESOLVE_BATCH } from './decor-assets';
import type { DecorModel3d } from './editors/decor/types';
import type { PlanHost } from './plan-host';

const MIME = 'model/gltf-binary';
export const MAX_MODEL_BYTES = 10 * 1024 * 1024;
export const MODEL_ASSETS_API = 1;
type Extent = [number, number, number];

export interface ModelAssetRow {
  asset_id: string;
  name: string;
  url: string;
  bytes: number;
  used_by?: { space_id: string; decor_id: string }[];
  model: { min: Extent; max: Extent; triangles: number; packets: number; texels: number };
}

export interface LoadedModelAsset {
  record: ModelAssetRow;
  scene: Object3D;
  size: Extent;
  min: Extent;
  preview?: string;
  topView?: string;
  shadowMask?: HTMLCanvasElement;
  contactMask?: HTMLCanvasElement;
}

export interface ModelAssetHost {
  readonly planHost: PlanHost;
  requestUpdate(): unknown;
}

type ModelStatus = 'pending' | 'visible' | 'missing' | 'over-budget' | 'decode-error';

interface FloorModels {
  authority: PlanHost['authorityKey'];
  revision: number;
  key: string;
  sequence: number;
  ready: boolean;
  statuses: Map<string, ModelStatus>;
  loaded: Map<string, LoadedModelAsset>;
  releases: Map<string, () => void>;
  resolve: Map<string, ModelAssetRow>;
  loading: Map<string, Promise<LoadedModelAsset>>;
}

const floors = new WeakMap<ModelAssetHost, FloorModels>();
const assetOwners = new WeakMap<LoadedModelAsset, number>();

/** Decoded content is shared by the active floor and any live renderer still
 * presenting an outgoing frame. Dispose the image and GPU resources together. */
export function ownModelAsset(asset: LoadedModelAsset): () => void {
  assetOwners.set(asset, (assetOwners.get(asset) ?? 0) + 1);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    const count = (assetOwners.get(asset) ?? 1) - 1;
    if (count) assetOwners.set(asset, count);
    else {
      assetOwners.delete(asset);
      disposeModelAsset(asset);
    }
  };
}

export function disposeModelAsset(asset: LoadedModelAsset): void {
  const geometries = new Set<BufferGeometry>(), materials = new Set<Material>();
  const textures = new Set<Texture>(), bitmaps = new Set<ImageBitmap>();
  asset.scene.traverse(object => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    geometries.add(mesh.geometry);
    for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      materials.add(material);
      for (const value of Object.values(material)) if (value?.isTexture) textures.add(value as Texture);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) {
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) bitmaps.add(texture.image);
    texture.dispose();
  }
  for (const bitmap of bitmaps) bitmap.close();
  for (const canvas of [asset.shadowMask, asset.contactMask]) if (canvas) canvas.width = canvas.height = 0;
}

function retainFloorAssets(state: FloorModels, next: Map<string, LoadedModelAsset>): void {
  for (const [id, asset] of next) if (!state.releases.has(id)) state.releases.set(id, ownModelAsset(asset));
  for (const [id, release] of state.releases) {
    if (next.has(id)) continue;
    state.releases.delete(id);
    release();
  }
  state.loaded = next;
}

export function clearModelViews(host: ModelAssetHost): void {
  const state = floors.get(host);
  if (!state) return;
  retainFloorAssets(state, new Map());
  floors.delete(host);
}


function floor(host: ModelAssetHost): FloorModels {
  const authority = host.planHost.authorityKey;
  let state = floors.get(host);
  if (!state || state.authority !== authority) {
    if (state) retainFloorAssets(state, new Map());
    state = {
      authority, revision: (state?.revision ?? 0) + 1, key: '', sequence: 0,
      ready: true, statuses: new Map(), loaded: new Map(), releases: new Map(), resolve: new Map(), loading: new Map(),
    };
    floors.set(host, state);
  }
  return state;
}

function ownsFloor(host: ModelAssetHost, state: FloorModels): boolean {
  return floors.get(host) === state && state.authority === host.planHost.authorityKey;
}

function extent(value: unknown): value is Extent {
  return Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
}

function boundedInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && min <= value && value <= max;
}

export function readModelAssets(value: unknown): ModelAssetRow[] {
  const rows = (value as { assets?: unknown } | null)?.assets;
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((raw: unknown) => {
    const row = raw as Partial<ModelAssetRow> & { mime?: unknown } | null;
    if (!row || row.mime !== MIME || typeof row.asset_id !== 'string' || !DECOR_ASSET_ID_RE.test(row.asset_id)
        || row.url !== '/api/houseplan/content/assets/_/' + row.asset_id + '.glb'
        || typeof row.name !== 'string' || !boundedInteger(row.bytes, 1, MAX_MODEL_BYTES)) return [];
    const metrics = row.model;
    if (!metrics || !extent(metrics.min) || !extent(metrics.max)
        || !metrics.max.every((max, i) => max > metrics.min[i] && Number.isFinite(max - metrics.min[i]))
        || !boundedInteger(metrics.triangles, 1, 100_000) || !boundedInteger(metrics.packets, 1, 128)
        || !boundedInteger(metrics.texels, 0, 8_000_000)) return [];
    return [row as ModelAssetRow];
  });
}

export function modelSize(row: ModelAssetRow): Extent {
  const { min, max } = row.model;
  return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
}

export function modelRevision(host: ModelAssetHost): number { return floor(host).revision; }
export function modelStatus(host: ModelAssetHost, instance: string): ModelStatus | undefined {
  return floor(host).statuses.get(instance);
}
export function modelTopView(host: ModelAssetHost, id: string): string | undefined {
  return floor(host).loaded.get(id)?.topView;
}
export function loadedModelAssets(host: ModelAssetHost): ReadonlyMap<string, LoadedModelAsset> {
  return floor(host).loaded;
}
export function modelViewsReady(host: ModelAssetHost, shapes: readonly DecorModel3d[]): boolean {
  const current = floor(host);
  return !shapes.length || (current.key === modelKey(shapes) && current.ready);
}
export function visibleModelShapes(host: ModelAssetHost, shapes: readonly DecorModel3d[]): DecorModel3d[] {
  return shapes.filter(shape => floor(host).statuses.get(shape.id) === 'visible');
}

const modelKey = (shapes: readonly DecorModel3d[]): string => JSON.stringify(
  shapes.map(({ id, asset_id }) => [id, asset_id]),
);

export function rememberModelAsset(host: ModelAssetHost, row: ModelAssetRow): void {
  const state = floor(host);
  state.resolve.set(row.asset_id, row);
  state.key = '';
}

async function fetchAsset(host: ModelAssetHost, row: ModelAssetRow): Promise<ArrayBuffer> {
  const content = await host.planHost.content.resolve([row.url]);
  const source = content[row.url];
  if (!source) throw Error('model_asset_unavailable');
  const url = new URL(source, document.baseURI);
  if (url.protocol !== 'blob:' && url.origin !== location.origin) throw Error('model_asset_unavailable');
  const response = await fetch(url, { credentials: 'same-origin', redirect: 'error' });
  if (!response.ok || !response.body) throw Error('model_asset_unavailable');
  // Do not let an obsolete endpoint guess a different content type or load
  // more data than the catalog says is stored for this exact hash.
  const reader = response.body.getReader();
  const bytes = new Uint8Array(row.bytes);
  let offset = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > bytes.byteLength) {
        await reader.cancel();
        throw Error('model_asset_unavailable');
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset !== row.bytes) throw Error('model_asset_unavailable');
  return bytes.buffer;
}

export function loadModelAsset(host: ModelAssetHost, row: ModelAssetRow): Promise<LoadedModelAsset> {
  const state = floor(host);
  const loaded = state.loaded.get(row.asset_id);
  if (loaded) return Promise.resolve(loaded);
  const pending = state.loading.get(row.asset_id);
  if (pending) return pending;
  const request = (async () => {
    const bytes = await fetchAsset(host, row);
    const { decodeModelAsset } = await import('./lab-models');
    if (!ownsFloor(host, state)) throw Error('context-changed');
    return decodeModelAsset(row, bytes);
  })();
  state.loading.set(row.asset_id, request);
  void request.finally(() => {
    if (state.loading.get(row.asset_id) === request) state.loading.delete(row.asset_id);
  }).catch(() => {});
  return request;
}

export async function loadModelThumbnail(host: ModelAssetHost, row: ModelAssetRow): Promise<string | undefined> {
  const state = floor(host);
  const live = state.loaded.get(row.asset_id);
  if (live) return live.preview;
  const bytes = await fetchAsset(host, row);
  const { decodeModelAsset } = await import('./lab-models');
  if (!ownsFloor(host, state)) return undefined;
  const asset = await decodeModelAsset(row, bytes, true);
  try { return ownsFloor(host, state) ? asset.preview : undefined; }
  finally { disposeModelAsset(asset); }
}

export function modelBudget(
  shapes: readonly DecorModel3d[], resources: ReadonlyMap<string, ModelAssetRow>,
): Map<string, ModelStatus> {
  const statuses = new Map<string, ModelStatus>();
  const resident = new Set<string>();
  let triangles = 0, packets = 0, texels = 0;
  for (const shape of shapes) {
    const record = resources.get(shape.asset_id);
    if (!record) {
      statuses.set(shape.id, 'missing');
      continue;
    }
    const asset = record.model, newTexels = resident.has(shape.asset_id) ? 0 : asset.texels;
    if (triangles + asset.triangles > 500_000 || packets + asset.packets > 192 || texels + newTexels > 24_000_000) {
      statuses.set(shape.id, 'over-budget');
      continue;
    }
    triangles += asset.triangles;
    packets += asset.packets;
    texels += newTexels;
    resident.add(shape.asset_id);
    statuses.set(shape.id, 'pending');
  }
  return statuses;
}

export function ensureModelViews(host: ModelAssetHost, shapes: readonly DecorModel3d[]): void {
  if (!host.planHost.environment.ready || !host.planHost.environment.permissions.read) return;
  const state = floor(host), key = modelKey(shapes);
  if (key === state.key) return;
  state.key = key;
  state.statuses = new Map(shapes.map(shape => [shape.id, 'pending']));
  state.ready = !shapes.length;
  const sequence = ++state.sequence;
  const live = () => ownsFloor(host, state) && sequence === state.sequence;
  if (!shapes.length) {
    retainFloorAssets(state, new Map());
    state.revision++;
    return;
  }
  void (async () => {
    try {
      const ids = [...new Set(shapes.map(shape => shape.asset_id))].filter(id => !state.resolve.has(id));
      for (let begin = 0; begin < ids.length; begin += DECOR_ASSET_RESOLVE_BATCH) {
        const rows = readModelAssets(await host.planHost.content.resolveAssets(ids.slice(begin, begin + DECOR_ASSET_RESOLVE_BATCH)));
        if (!live()) return;
        for (const row of rows) state.resolve.set(row.asset_id, row);
      }
      const decisions = modelBudget(shapes, state.resolve);
      const pending = new Map<string, LoadedModelAsset | null>();
      for (const shape of shapes) {
        if (decisions.get(shape.id) !== 'pending') continue;
        if (!pending.has(shape.asset_id)) {
          try {
            const asset = await loadModelAsset(host, state.resolve.get(shape.asset_id)!);
            if (!live()) return;
            pending.set(shape.asset_id, asset);
          } catch {
            pending.set(shape.asset_id, null);
          }
        }
        decisions.set(shape.id, pending.get(shape.asset_id) ? 'visible' : 'decode-error');
      }
      if (!live()) return;
      state.statuses = decisions;
      const complete = new Map<string, LoadedModelAsset>();
      for (const [id, asset] of pending) if (asset) complete.set(id, asset);
      retainFloorAssets(state, complete);
    } catch {
      if (live()) {
        state.statuses = new Map(shapes.map(shape => [shape.id, 'missing']));
        retainFloorAssets(state, new Map());
      }
    } finally {
      if (live()) {
        state.ready = true;
        state.revision++;
        host.requestUpdate();
      }
    }
  })();
}
