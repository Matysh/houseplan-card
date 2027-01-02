import type { BufferGeometry, Material, Mesh, Object3D, Texture } from 'three';
import { DECOR_ASSET_ID_RE, DECOR_ASSET_RESOLVE_BATCH } from './decor-assets';
import type { DecorModel3d } from './editors/decor/types';
import type { PlanHost } from './plan-host';

const MIME = 'model/gltf-binary';
export const MODEL_WAIT_MS = 8_000;
const STOCK_WAIT_MS = 30_000;

type AssetFailure = 'missing' | 'timeout' | 'decode-error' | 'prepare-error';
type ModelStatus = 'pending' | 'visible' | 'over-budget' | AssetFailure;
export type ModelFailure = Exclude<ModelStatus, 'pending' | 'visible'> | 'preview-error';

class ModelLoadError extends Error {
  constructor(readonly reason: AssetFailure, readonly retryable = false) { super(reason); }
}

function loadFailure(error: unknown): ModelLoadError {
  return error instanceof ModelLoadError ? error : new ModelLoadError('prepare-error');
}

async function modelDeadline<T>(load: (signal: AbortSignal) => Promise<T>, delay = MODEL_WAIT_MS): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new ModelLoadError('timeout', true));
      controller.abort();
    }, delay);
  });
  try { return await Promise.race([timeout, load(controller.signal)]); }
  finally { clearTimeout(timer!); }
}
export const MAX_MODEL_BYTES = 10 * 1024 * 1024;
export const MODEL_ASSETS_API = 1;
type Extent = [number, number, number];

export interface ModelAssetRow {
  asset_id: string;
  name: string;
  url: string;
  bytes: number;
  contactShadows?: boolean;
  used_by?: { space_id: string; decor_id: string }[];
  model: { min: Extent; max: Extent; triangles: number; packets: number; texels: number };
}

export interface LoadedModelAsset {
  record: ModelAssetRow;
  scene: Object3D;
  size: Extent;
  /** Optional GPU-derived data, owned and released with this decoded asset. */
  disposePhysicalShadow?: () => void;
  disposeCatalogGeometry?: () => void;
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

interface FloorModels {
  authority: PlanHost['authorityKey'];
  revision: number;
  key: string;
  sequence: number;
  ready: boolean;
  stock?: boolean;
  statuses: Map<string, ModelStatus>;
  loaded: Map<string, LoadedModelAsset>;
  releases: Map<string, () => void>;
  cached: Map<string, { asset: LoadedModelAsset; release: () => void }>;
  resolve: Map<string, ModelAssetRow>;
  loading: Map<string, Promise<LoadedModelAsset>>;
  retryable: Set<string>;
  retryRequested: boolean;
  retryWhenSettled: boolean;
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
  asset.disposePhysicalShadow?.();
  asset.disposeCatalogGeometry?.();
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
  for (const [id, asset] of next) if (!state.releases.has(id)) {
    const cached = state.cached.get(id);
    state.cached.delete(id);
    state.releases.set(id, cached?.release ?? ownModelAsset(asset));
  }
  for (const [id, release] of state.releases) {
    if (next.has(id)) continue;
    state.releases.delete(id);
    state.cached.set(id, { asset: state.loaded.get(id)!, release });
  }
  state.loaded = next;
  trimModelCache(state);
}

function trimModelCache(state: FloorModels): void {
  // Keep recently decoded, content-addressed models across floor changes.
  // Bound inactive residency independently of the active floor's own budget.
  let bytes = 0, texels = 0, triangles = 0, count = 0;
  for (const [id, entry] of [...state.cached].reverse()) {
    const row = entry.asset.record;
    if (count >= (state.stock ? 64 : 16) || bytes + row.bytes > 32 * 1024 * 1024
        || texels + row.model.texels > 16_000_000 || triangles + row.model.triangles > (state.stock ? 500_000 : 250_000)) {
      state.cached.delete(id); entry.release();
    } else { count++; bytes += row.bytes; texels += row.model.texels; triangles += row.model.triangles; }
  }
}

function releaseFloorAssets(state: FloorModels): void {
  for (const release of state.releases.values()) release();
  for (const entry of state.cached.values()) entry.release();
  state.releases.clear(); state.cached.clear(); state.loaded.clear();
}

export function clearModelViews(host: ModelAssetHost): void {
  const state = floors.get(host);
  if (!state) return;
  releaseFloorAssets(state);
  floors.delete(host);
}


function floor(host: ModelAssetHost): FloorModels {
  const authority = host.planHost.authorityKey;
  let state = floors.get(host);
  if (!state || state.authority !== authority) {
    if (state) releaseFloorAssets(state);
    state = {
      authority, revision: (state?.revision ?? 0) + 1, key: '', sequence: 0,
      ready: true, statuses: new Map(), loaded: new Map(), releases: new Map(), cached: new Map(), resolve: new Map(), loading: new Map(),
      retryable: new Set(), retryRequested: false, retryWhenSettled: false,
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
export function modelViewsReady(host: ModelAssetHost, shapes: readonly DecorModel3d[], spaceId = ''): boolean {
  const current = floor(host);
  return !shapes.length || (current.key === modelKey(shapes, spaceId) && current.ready
    && !(current.retryRequested && host.planHost.environment.connected));
}

export function modelViewFailures(
  host: ModelAssetHost, shapes: readonly DecorModel3d[], spaceId: string, preview: boolean,
): Map<ModelFailure, string[]> {
  const state = floor(host);
  const failures = new Map<ModelFailure, string[]>();
  if (state.key !== modelKey(shapes, spaceId) || !state.ready) return failures;
  for (const shape of shapes) {
    const status = state.statuses.get(shape.id);
    if (!status || status === 'pending') continue;
    const failure = status === 'visible'
      ? preview && !state.loaded.get(shape.asset_id)?.topView ? 'preview-error' : null
      : status;
    if (!failure) continue;
    const name = shape.name || state.resolve.get(shape.asset_id)?.name || shape.asset_id;
    const names = failures.get(failure);
    if (names) names.push(name);
    else failures.set(failure, [name]);
  }
  return failures;
}
export function visibleModelShapes(host: ModelAssetHost, shapes: readonly DecorModel3d[]): DecorModel3d[] {
  return shapes.filter(shape => floor(host).statuses.get(shape.id) === 'visible');
}

const modelKey = (shapes: readonly DecorModel3d[], spaceId: string): string => JSON.stringify(
  [spaceId, shapes.map(({ id, asset_id }) => [id, asset_id])],
);

export function rememberModelAsset(host: ModelAssetHost, row: ModelAssetRow): void {
  const state = floor(host);
  state.resolve.set(row.asset_id, row);
  state.key = '';
}

async function fetchSignedAsset(host: ModelAssetHost, row: ModelAssetRow, signal: AbortSignal): Promise<Response> {
  const plan = host.planHost, authority = plan.authorityKey, revision = plan.writeAuthorityRevision;
  const session = () => plan.content.session ?? plan.environment.connectionRevision;
  const started = session();
  const assertCurrent = () => {
    if (signal.aborted || plan.environment.connected === false || plan.content.session === null
        || plan.authorityKey !== authority || plan.writeAuthorityRevision !== revision || session() !== started)
      throw new ModelLoadError('prepare-error', true);
  };
  let previous: string | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    assertCurrent();
    const content = await plan.content.resolve([row.url]).catch(() => {
      throw new ModelLoadError('prepare-error', true);
    });
    assertCurrent();
    const source = content[row.url];
    if (!source || source === previous) throw new ModelLoadError('missing');
    previous = source;
    const url = new URL(source, document.baseURI);
    if (url.protocol !== 'blob:' && url.origin !== location.origin) throw new ModelLoadError('missing');
    const response = await fetch(url, { credentials: 'same-origin', redirect: 'error', signal }).catch(() => {
      throw new ModelLoadError('missing', true);
    });
    if (response.status !== 401 && response.status !== 403) return response;
    await response.body?.cancel();
    if (response.status === 403) break;
  }
  throw new ModelLoadError('missing');
}

const hostRefused = (error: unknown, code: string): boolean =>
  error instanceof Error && 'code' in error && error.code === code;

async function fetchAsset(host: ModelAssetHost, row: ModelAssetRow, signal: AbortSignal): Promise<ArrayBuffer> {
  // Models are content-addressed. A stable authenticated URL lets the browser
  // reuse immutable bytes after a page reload; a signature changes every time.
  const stockPath = `/api/houseplan/content/furniture/_/${row.asset_id}.glb` as const;
  const uploadPath = `/api/houseplan/content/assets/_/${row.asset_id}.glb` as const;
  const path = row.url === stockPath ? stockPath : row.url === uploadPath && host.planHost.http ? uploadPath : undefined;
  const response = path
    ? await host.planHost.http.request(path, { redirect: 'error', signal }).catch(error => {
      // A host without direct content requests still signs uploaded models.
      if (path === uploadPath && hostRefused(error, 'not_ready')) return fetchSignedAsset(host, row, signal);
      // Rights or the connection may change while a model is loading.
      if (error instanceof TypeError || hostRefused(error, 'not_ready') || hostRefused(error, 'context-changed')) throw new ModelLoadError('prepare-error', true);
      throw error;
    })
    : await fetchSignedAsset(host, row, signal);
  if (!response.ok) throw new ModelLoadError('missing',
    [401, 403, 408, 429].includes(response.status) || response.status >= 500);
  if (!response.body) throw new ModelLoadError('decode-error');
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
        throw new ModelLoadError('decode-error');
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
  } catch (error) {
    if (error instanceof ModelLoadError) throw error;
    throw new ModelLoadError('prepare-error', true);
  } finally {
    reader.releaseLock();
  }
  if (offset !== row.bytes) throw new ModelLoadError('decode-error');
  return bytes.buffer;
}

export function loadModelAsset(host: ModelAssetHost, row: ModelAssetRow, previews = true): Promise<LoadedModelAsset> {
  const state = floor(host);
  const loaded = state.loaded.get(row.asset_id) ?? state.cached.get(row.asset_id)?.asset;
  if (loaded) return Promise.resolve(loaded);
  const pending = state.loading.get(row.asset_id);
  if (pending) return pending;
  const request = modelDeadline(async signal => {
    const bytes = await fetchAsset(host, row, signal);
    const { decodeModelAsset } = await import('./lab-models');
    if (signal.aborted || !ownsFloor(host, state)) throw Error('context-changed');
    const asset = await decodeModelAsset(row, bytes, false, previews, host.planHost.cacheScope).catch(() => {
      throw new ModelLoadError('decode-error');
    });
    if (signal.aborted || !ownsFloor(host, state)) {
      disposeModelAsset(asset);
      throw Error('context-changed');
    }
    state.cached.set(row.asset_id, { asset, release: ownModelAsset(asset) });
    trimModelCache(state);
    return asset;
  }, previews ? MODEL_WAIT_MS : STOCK_WAIT_MS);
  state.loading.set(row.asset_id, request);
  void request.finally(() => {
    if (state.loading.get(row.asset_id) === request) state.loading.delete(row.asset_id);
  }).catch(() => {});
  return request;
}

/** Preload bounded assets without replacing the active floor's visible records. */
export async function prepareFloorModels(host: ModelAssetHost, shapes: readonly DecorModel3d[], gate: () => Promise<void>,
  current: () => boolean, stock?: ReadonlyMap<string, ModelAssetRow>): Promise<{
    shapes: DecorModel3d[];
    assets: ReadonlyMap<string, LoadedModelAsset>;
    release(): void;
  }> {
  const state = floor(host);
  const ids = [...new Set(shapes.map(shape => shape.asset_id))];
  if (!stock) {
    for (let begin = 0; begin < ids.length; begin += DECOR_ASSET_RESOLVE_BATCH) {
      const missing = ids.slice(begin, begin + DECOR_ASSET_RESOLVE_BATCH).filter(id => !state.resolve.has(id));
      if (!missing.length) continue;
      await gate();
      const rows = readModelAssets(await host.planHost.content.resolveAssets(missing));
      if (!current() || !ownsFloor(host, state)) throw new DOMException('Floor retired', 'AbortError');
      for (const row of rows) state.resolve.set(row.asset_id, row);
    }
  }
  const records = stock ?? state.resolve;
  const budgets = modelBudget(shapes, records, stock ? STOCK_PACKET_LIMIT : 192);
  const selected = shapes.filter(shape => budgets.get(shape.id) === 'pending');
  const assets = new Map<string, LoadedModelAsset>();
  const owners: Array<() => void> = [];
  const release = () => { for (const drop of owners.splice(0)) drop(); };
  try {
    for (const id of new Set(selected.map(shape => shape.asset_id))) {
      await gate();
      // One broken model is left out, as in the visible floor.
      const asset = await loadModelAsset(host, records.get(id)!, !stock).catch(() => undefined);
      if (!current() || !ownsFloor(host, state)) throw new DOMException('Floor retired', 'AbortError');
      if (!asset) continue;
      owners.push(ownModelAsset(asset));
      assets.set(id, asset);
      if (stock) state.resolve.set(id, records.get(id)!);
    }
    return { shapes: selected.filter(shape => assets.has(shape.asset_id)), assets, release };
  } catch (error) { release(); throw error; }
}

export async function loadModelThumbnail(host: ModelAssetHost, row: ModelAssetRow): Promise<string | undefined> {
  const state = floor(host);
  const live = state.loaded.get(row.asset_id) ?? state.cached.get(row.asset_id)?.asset;
  if (live) return live.preview;
  return modelDeadline(async signal => {
    const bytes = await fetchAsset(host, row, signal);
    const { decodeModelAsset } = await import('./lab-models');
    if (signal.aborted || !ownsFloor(host, state)) return undefined;
    const asset = await decodeModelAsset(row, bytes, true);
    try { return !signal.aborted && ownsFloor(host, state) ? asset.preview : undefined; }
    finally { disposeModelAsset(asset); }
  });
}

export const STOCK_PACKET_LIMIT = 384;

export function modelBudget(
  shapes: readonly DecorModel3d[], resources: ReadonlyMap<string, ModelAssetRow>, packetLimit = 192,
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
    if (triangles + asset.triangles > 500_000 || packets + asset.packets > packetLimit || texels + newTexels > 24_000_000) {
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

/** Visibility or transport recovery can make an already admitted floor's
 * failed requests usable again. A normal render/tick must never retry them. */
export function resumeModelViews(host: ModelAssetHost): void {
  const state = floors.get(host), env = host.planHost.environment;
  if (!state?.key || state.authority !== host.planHost.authorityKey || !env.connected || !env.permissions.read) return;
  if (!state.ready) state.retryWhenSettled = true;
  else if (state.retryable.size && !state.retryRequested) {
    state.retryRequested = true;
    host.requestUpdate();
  }
}

export function ensureModelViews(host: ModelAssetHost, shapes: readonly DecorModel3d[], spaceId = '',
  stock?: ReadonlyMap<string, ModelAssetRow>): void {
  if (!host.planHost.environment.ready || !host.planHost.environment.permissions.read) return;
  const state = floor(host), key = modelKey(shapes, spaceId);
  state.stock = !!stock;
  if (stock) for (const shape of shapes) {
    const row = stock.get(shape.asset_id);
    if (row) state.resolve.set(shape.asset_id, row);
  }
  const retry = key === state.key ? state.retryable : undefined;
  if (retry && (!state.retryRequested || !host.planHost.environment.connected)) return;
  const previous = state.statuses;
  state.key = key;
  state.statuses = new Map(shapes.map(shape => [shape.id,
    retry && !retry.has(shape.asset_id) ? previous.get(shape.id)! : 'pending']));
  state.ready = !shapes.length;
  state.retryable = new Set();
  state.retryRequested = state.retryWhenSettled = false;
  const sequence = ++state.sequence;
  const live = () => ownsFloor(host, state) && sequence === state.sequence;
  if (!shapes.length) {
    retainFloorAssets(state, new Map());
    state.revision++;
    return;
  }
  // A warm floor is complete in this render, without a Promise/missing-model
  // frame between the tab change and the ordinary entrance animation.
  if (!retry && shapes.every(shape => state.resolve.has(shape.asset_id))) {
    const decisions = modelBudget(shapes, state.resolve, stock ? STOCK_PACKET_LIMIT : 192);
    const next = new Map<string, LoadedModelAsset>();
    let warm = true;
    for (const shape of shapes) {
      if (decisions.get(shape.id) !== 'pending') continue;
      const asset = state.loaded.get(shape.asset_id) ?? state.cached.get(shape.asset_id)?.asset;
      if (!asset) { warm = false; break; }
      next.set(shape.asset_id, asset); decisions.set(shape.id, 'visible');
    }
    if (warm) {
      state.statuses = decisions;
      retainFloorAssets(state, next);
      state.ready = true; state.revision++;
      return;
    }
  }
  const deadline = Date.now() + (stock ? STOCK_WAIT_MS : MODEL_WAIT_MS);
  const duringLoad = <T>(load: () => Promise<T>): Promise<T> => {
    const remaining = deadline - Date.now();
    return remaining > 0 ? modelDeadline(load, remaining) : Promise.reject(new ModelLoadError('timeout', true));
  };
  void (async () => {
    const owners: (() => void)[] = [];
    try {
      const catalogFailures = new Map<string, ModelLoadError>();
      const ids = [...new Set(shapes.map(shape => shape.asset_id))]
        .filter(id => !state.resolve.has(id) && (!retry || retry.has(id)));
      for (let begin = 0; begin < ids.length; begin += DECOR_ASSET_RESOLVE_BATCH) {
        const slice = ids.slice(begin, begin + DECOR_ASSET_RESOLVE_BATCH);
        try {
          const rows = readModelAssets(await duringLoad(() => host.planHost.content.resolveAssets(slice)));
          if (!live()) return;
          for (const row of rows) state.resolve.set(row.asset_id, row);
        } catch (error) {
          if (!live()) return;
          const failure = error instanceof ModelLoadError ? error : new ModelLoadError('prepare-error', true);
          for (const id of slice) catalogFailures.set(id, failure);
        }
      }
      const decisions = modelBudget(shapes, state.resolve, stock ? STOCK_PACKET_LIMIT : 192);
      const failures = new Map<string, ModelLoadError>();
      const complete = new Map<string, LoadedModelAsset>();
      const prepare = async (shape: DecorModel3d) => {
        const { id, asset_id: assetId } = shape;
        const catalogFailure = catalogFailures.get(assetId);
        if (catalogFailure) {
          decisions.set(id, catalogFailure.reason);
          if (catalogFailure.retryable) state.retryable.add(assetId);
        }
        if (retry && !retry.has(assetId) && previous.get(id) !== 'visible') {
          decisions.set(id, previous.get(id)!);
          return;
        }
        if (decisions.get(id) !== 'pending') return;
        if (!complete.has(assetId) && !failures.has(assetId)) {
          try {
            const cached = state.loaded.get(assetId) ?? state.cached.get(assetId)?.asset;
            const asset = cached ?? await duringLoad(() => loadModelAsset(host, state.resolve.get(assetId)!, !stock));
            if (!live()) return;
            owners.push(ownModelAsset(asset));
            complete.set(assetId, asset);
          } catch (error) {
            if (!live()) return;
            const failure = loadFailure(error);
            failures.set(assetId, failure);
            if (failure.retryable) state.retryable.add(assetId);
          }
        }
        decisions.set(id, failures.get(assetId)?.reason ?? 'visible');
      };
      if (stock) {
        const unique = [...new Map(shapes.map(shape => [shape.asset_id, shape])).values()];
        // Each group shares one fetch and decoder promise per asset. A whole
        // floor swaps in once after the bounded group jobs have settled.
        for (let begin = 0; begin < unique.length && live(); begin += 4) {
          const hashes = new Set(unique.slice(begin, begin + 4).map(shape => shape.asset_id));
          await Promise.all(shapes.filter(shape => hashes.has(shape.asset_id)).map(prepare));
        }
      } else {
        for (const shape of shapes) {
          if (!live()) return;
          await prepare(shape);
        }
      }
      if (!live()) return;
      state.statuses = decisions;
      retainFloorAssets(state, complete);
    } finally {
      for (const release of owners) release();
      if (live()) {
        state.ready = true;
        if (state.retryWhenSettled && state.retryable.size && host.planHost.environment.connected)
          state.retryRequested = true;
        state.retryWhenSettled = false;
        state.revision++;
        host.requestUpdate();
      }
    }
  })();
}
