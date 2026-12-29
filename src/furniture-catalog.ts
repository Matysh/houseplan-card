import { planLengthToCm } from './physical-coordinates';
import type { DecorFurniture, DecorModel3d } from './editors/decor/types';
import { canonicalFurnitureId } from './furniture-id';
import { furnitureVerticalSize } from './furniture-height';
import { isTelevision, tvHeightCm } from './tv-size';
import type { loadPlanViews, ModelFinish } from './model-finishes';
import type { StairRailing } from './stairs';
import { railSide } from './stair-railing-options';
import type { FurniturePart } from './furniture-volume-types';
import { modelBudget, STOCK_PACKET_LIMIT, type LoadedModelAsset, type ModelAssetHost, type ModelAssetRow } from './model-assets';

const URL = '/api/houseplan/furniture/catalog';
const CATALOG_WAIT_MS = 8_000;
const HASH = /^[a-f0-9]{64}$/;
const ID = /^[a-z0-9_]{1,32}$/;
const GROUPS = ['furniture', 'appliance', 'sanitary', 'other'] as const;

export interface CatalogItem {
  name: { ru: string; en: string };
  group: typeof GROUPS[number];
  category: string;
  width: number;
  depth: number;
  height: number;
  elevation: number;
  hidden?: boolean;
  /** #1778: this item can represent a light device. */
  light?: import('./light-fixture').CatalogLight;
  /** #1778: height of the seat inside the full height of the model. */
  surface_cm?: number;
  model: string;
  preview: string;
  mask?: string;
  neutral?: string;
  finishes?: ModelFinish[];
  stair_variants?: Record<StairRailing, string>;
  fallback: Omit<FurniturePart, 'name'>[];
}
interface CatalogManifest {
  format: 1;
  version: string;
  items: Record<string, CatalogItem>;
  objects: Record<string, { bytes: number; kind: 'glb' | 'png' | 'webp'; model?: ModelAssetRow['model'] }>;
  aliases?: Record<string, string>;
  features?: readonly string[];
}
interface CatalogPack {
  reference: { format: 1; version: string; sha256: string };
  manifest: CatalogManifest;
}
interface CatalogState {
  automatic: boolean;
  loading: boolean;
  error: string | null;
  reference: { format: 1; version: string; sha256: string } | null;
  manifest: CatalogManifest | null;
  historical?: CatalogPack[];
  status?: CatalogStatus;
}
export interface CatalogStatus {
  recommended: CatalogPack['reference'] | null;
  archiveUrl?: string | null;
  recommendationState: 'missing' | 'outdated' | 'current' | 'unknown' | 'unavailable';
  managedBy: 'host' | 'integration';
  refreshing: boolean;
  result: 'updated' | 'unchanged' | 'failed' | null;
  latestError: boolean;
}
const INITIAL: CatalogState = { automatic: true, loading: false, error: null, reference: null, manifest: null };
type UploadError = 'older' | 'invalid' | 'integrity' | 'unsupported' | 'too_large' | 'failed';
type UploadResult = 'uploading' | 'installed' | 'historical' | UploadError;

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function archiveUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new globalThis.URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash
      && /\/packages\/[a-f0-9]{64}\.zip$/.test(url.pathname)) return url.href;
  } catch { /* Older integrations do not report an archive. */ }
  return null;
}

function uploadError(status: number, reply: unknown): UploadError {
  if (status === 413) return 'too_large';
  if (status !== 400) return 'failed';
  const reason = record(reply) ? reply.error : undefined;
  if (reason === 'catalog_older') return 'older';
  if (reason === 'unsupported_format') return 'unsupported';
  if (reason === 'pack_size') return 'too_large';
  if (reason === 'object_integrity' || reason === 'manifest_integrity' || reason === 'image_integrity')
    return 'integrity';
  return 'invalid';
}

function catalogStatus(value: unknown): CatalogStatus | undefined {
  if (!record(value) || !['missing', 'outdated', 'current', 'unknown', 'unavailable'].includes(String(value.recommendationState))
    || (value.managedBy !== 'host' && value.managedBy !== 'integration')
    || typeof value.refreshing !== 'boolean' || typeof value.latestError !== 'boolean'
    || (value.result !== null && !['updated', 'unchanged', 'failed'].includes(String(value.result)))) return undefined;
  const ref = value.recommended;
  if (ref !== null && (!record(ref) || ref.format !== 1 || typeof ref.version !== 'string'
    || typeof ref.sha256 !== 'string' || !HASH.test(ref.sha256))) return undefined;
  return { ...value, archiveUrl: ref ? archiveUrl(value.archiveUrl) : null } as unknown as CatalogStatus;
}

function decodeState(value: unknown): CatalogState {
  if (!record(value) || typeof value.automatic !== 'boolean' || typeof value.loading !== 'boolean')
    throw Error('catalog_invalid');
  if (value.manifest != null) {
    const data = value.manifest;
    if (!record(data) || data.format !== 1 || typeof data.version !== 'string'
      || !record(data.items) || !record(data.objects) || !record(value.reference)
      || typeof value.reference.sha256 !== 'string' || !HASH.test(value.reference.sha256))
      throw Error('catalog_invalid');
    for (const [id, item] of Object.entries(data.items)) {
      if (!ID.test(id) || !record(item) || !record(item.name)
        || typeof item.name.en !== 'string' || typeof item.name.ru !== 'string'
        || typeof item.category !== 'string' || !ID.test(item.category)
        || !GROUPS.includes(item.group as CatalogItem['group'])
        || ![item.width, item.depth, item.height, item.elevation].every(Number.isFinite)
        || !Array.isArray(item.fallback) || typeof item.preview !== 'string' || !HASH.test(item.preview)
        || typeof item.model !== 'string' || !HASH.test(item.model))
        throw Error('catalog_invalid');
    }
  }
  const historical = Array.isArray(value.historical) ? value.historical.map(pack => {
    if (!record(pack) || !pack.reference || !pack.manifest) throw Error('catalog_invalid');
    const decoded = decodeState({ automatic: true, loading: false, reference: pack.reference, manifest: pack.manifest });
    return { reference: decoded.reference!, manifest: decoded.manifest! };
  }) : [];
  return { ...value, historical, status: catalogStatus(value.status) } as unknown as CatalogState;
}

export class FurnitureCatalogClient {
  state: CatalogState = INITIAL;
  private authority?: object;
  private pending = false;
  private epoch = 0;
  private waiting = false;
  private statusQueued = false;
  private needsSpatialRead = false;
  private refreshOwner?: object;
  private uploadOwner?: object;
  private lastView: '2d' | '3d' | undefined;
  private nextRead = 0;
  private poll?: ReturnType<typeof setTimeout>;
  available = false;
  readFailed = false;
  refreshPending = false;
  refreshFailed = false;
  uploadResult: UploadResult | null = null;
  private modelRows = new Map<string, ModelAssetRow>();
  private items = new Map<string, CatalogItem>();
  private aliases = new Map<string, string>();
  private readonly parts = new WeakMap<CatalogItem, FurniturePart[]>();
  private readonly failedImages = new Set<string>();
  private readonly planViews = new Map<CatalogItem, Awaited<ReturnType<typeof loadPlanViews>> | null>();

  constructor(private readonly host: ModelAssetHost & { readonly isConnected: boolean }) {}

  get revision(): string {
    return [this.state.reference?.sha256, ...(this.state.historical ?? []).map(pack => pack.reference.sha256)].join(':');
  }

  get awaitingInitialRead(): boolean { return this.pending && !this.available; }

  private accept(state: CatalogState): void {
    const previous = this.revision;
    this.state = state;
    this.available = true;
    if (previous !== this.revision) {
      this.modelRows.clear();
      this.items.clear();
      this.aliases.clear();
      this.failedImages.clear();
      this.planViews.clear();
      const manifests = [...(state.historical ?? []).map(pack => pack.manifest), state.manifest];
      for (const manifest of manifests) {
        if (!manifest) continue;
        for (const [id, item] of Object.entries(manifest.items)) this.items.set(id, item);
        for (const [id, target] of Object.entries(manifest.aliases ?? {})) this.aliases.set(id, target);
        const contactShadows = manifest.features?.includes('material-finishes') ?? false;
        for (const [id, object] of Object.entries(manifest.objects)) {
          if (!HASH.test(id) || object.kind !== 'glb' || !object.model) continue;
          this.modelRows.set(id, { asset_id: id, name: id, bytes: object.bytes, contactShadows,
            url: `/api/houseplan/content/furniture/_/${id}.glb`, model: object.model });
        }
      }
    }
    this.host.requestUpdate();
  }

  readStatus(): void { this.update(false, true); }

  update(spatial: boolean, localStatus = false): void {
    // Lit can still drain a queued render after the owner released its resources.
    if (!this.host.isConnected) return;
    const host = this.host.planHost;
    if (this.authority !== host.authorityKey) {
      this.release();
      this.authority = host.authorityKey;
    }
    if (!host.environment.connected || !host.environment.permissions.read) return;
    const view = spatial ? '3d' : '2d';
    if (localStatus) {
      if (this.pending || this.uploadOwner) { this.statusQueued = true; return; }
      clearTimeout(this.poll);
      this.poll = undefined;
      this.nextRead = 0;
    } else {
      if (view === '3d' && this.lastView !== '3d') {
        this.needsSpatialRead = true;
        this.nextRead = 0;
      }
      if (view === '2d') this.needsSpatialRead = false;
      this.lastView = view;
    }
    if (this.refreshPending || this.uploadOwner || this.pending || this.poll || Date.now() < this.nextRead) return;
    if (localStatus) this.readFailed = false;
    else if (spatial) this.needsSpatialRead = false;
    this.waiting = false;
    this.pending = true;
    const epoch = this.epoch;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), CATALOG_WAIT_MS);
    let received = false;
    const url = localStatus ? `${URL}?status=1` : spatial ? `${URL}?view=3d` : URL;
    void host.http.request(url, { signal: abort.signal }).then(async response => {
      if (!response.ok) return;
      const state = decodeState(await response.json());
      if (epoch !== this.epoch) return;
      received = true;
      this.readFailed = false;
      this.accept(state);
      this.waiting = state.loading;
    }).catch(() => {}).finally(() => {
      clearTimeout(timeout);
      if (epoch !== this.epoch) return;
      this.pending = false;
      this.readFailed = !received;
      if (this.statusQueued) {
        this.statusQueued = false;
        this.readStatus();
        return;
      }
      if (this.needsSpatialRead) {
        this.nextRead = 0;
        this.update(true);
        return;
      }
      this.nextRead = Date.now() + 30_000;
      if (!received) this.host.requestUpdate();
      if (this.waiting) this.poll = setTimeout(() => {
        this.poll = undefined;
        this.nextRead = 0;
        this.update(this.lastView === '3d', localStatus || !!this.state.status?.refreshing);
      }, 1200);
    });
  }

  /** One admin request; the canonical GET keeps the renderer and all About views in sync. */
  async refresh(): Promise<void> {
    const host = this.host.planHost;
    if (!this.host.isConnected || !host.environment.connected || !host.environment.permissions.admin
      || this.state.status?.managedBy !== 'integration' || this.refreshPending || this.state.status.refreshing
      || this.uploadOwner) return;
    this.refreshPending = true;
    this.refreshFailed = false;
    this.host.requestUpdate();
    const owner = {};
    this.refreshOwner = owner;
    const current = () => this.refreshOwner === owner && this.host.isConnected
      && this.host.planHost.authorityKey === host.authorityKey;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), CATALOG_WAIT_MS);
    try {
      const response = await host.http.request(URL, { method: 'POST', signal: abort.signal,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: true }) });
      if (!response.ok) throw Error('catalog_unavailable');
      const state = decodeState(await response.json());
      if (!current()) return;
      if (!state.status) throw Error('catalog_invalid');
      this.accept(state);
    } catch {
      if (current()) this.refreshFailed = true;
    } finally {
      clearTimeout(timeout);
      if (current()) {
        this.refreshOwner = undefined;
        this.epoch++;
        this.pending = false;
        this.statusQueued = false;
        this.refreshPending = false;
        this.host.requestUpdate();
        this.readStatus();
      }
    }
  }

  release(): void {
    this.epoch++;
    this.authority = undefined;
    this.pending = false;
    this.waiting = false;
    this.statusQueued = false;
    this.needsSpatialRead = false;
    this.refreshOwner = undefined;
    this.uploadOwner = undefined;
    this.lastView = undefined;
    this.nextRead = 0;
    clearTimeout(this.poll);
    this.poll = undefined;
    this.state = INITIAL;
    this.available = false;
    this.readFailed = false;
    this.refreshPending = false;
    this.refreshFailed = false;
    this.uploadResult = null;
    this.modelRows.clear();
    this.items.clear();
    this.aliases.clear();
    this.failedImages.clear();
    this.planViews.clear();
  }

  /** Shared ZIP action for About and General settings; never requests an online refresh. */
  async install(file: File): Promise<void> {
    const host = this.host.planHost;
    if (!this.host.isConnected || !host.environment.connected || !host.environment.permissions.admin
      || this.uploadOwner || this.refreshPending || this.state.status?.refreshing) return;
    if (this.authority !== host.authorityKey) {
      this.release();
      this.authority = host.authorityKey;
    }
    const owner = {};
    this.uploadOwner = owner;
    this.uploadResult = 'uploading';
    const current = () => this.uploadOwner === owner && this.host.isConnected
      && this.host.planHost.authorityKey === host.authorityKey;
    // A read started before the upload must not replace its newer snapshot.
    this.epoch++;
    this.pending = this.waiting = this.statusQueued = this.needsSpatialRead = false;
    clearTimeout(this.poll);
    this.poll = undefined;
    this.host.requestUpdate();
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 180_000);
    let result: UploadResult = 'failed';
    try {
      const response = await host.http.request(URL, { method: 'POST', signal: abort.signal,
        headers: { 'Content-Type': 'application/zip' }, body: file });
      if (!current()) return;
      if (!response.ok) {
        result = uploadError(response.status, await response.json().catch(() => undefined));
        return;
      }
      const reply: unknown = await response.json();
      const state = decodeState(reply);
      if (!current()) return;
      if (!state.reference || !state.manifest) throw Error('catalog_invalid');
      result = record(reply) && reply.installResult === 'historical' ? 'historical' : 'installed';
      this.readFailed = this.refreshFailed = false;
      this.accept(state);
    } catch { /* Keep the last working snapshot and report the failure below. */ }
    finally {
      clearTimeout(timeout);
      if (current()) {
        this.uploadOwner = undefined;
        this.uploadResult = result;
        this.nextRead = Date.now() + 30_000;
        if (result !== 'installed' && result !== 'historical') {
          this.state = { ...this.state, error: result === 'failed' ? 'catalog_unavailable' : 'invalid_package' };
        }
        this.host.requestUpdate();
        if (this.state.loading || this.statusQueued) {
          this.statusQueued = false;
          this.readStatus();
        }
      }
    }
  }

  async change(value: boolean | File): Promise<void> {
    if (typeof value !== 'boolean') return this.install(value);
    const host = this.host.planHost, authority = host.authorityKey, epoch = this.epoch;
    if (this.uploadOwner) return;
    const response = await host.http.request(URL, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ automatic: value }) });
    if (this.host.planHost.authorityKey !== authority || epoch !== this.epoch) return;
    if (!response.ok) {
      this.accept({ ...this.state, error: 'invalid_package' });
      return;
    }
    const state = decodeState(await response.json());
    if (this.host.planHost.authorityKey === authority && epoch === this.epoch) {
      this.epoch++;
      this.pending = false;
      this.nextRead = 0;
      this.accept(state);
    }
  }

  item(id: string): CatalogItem | undefined {
    return this.items.get(this.aliases.get(id) ?? canonicalFurnitureId(id));
  }

  symbols(): [string, CatalogItem][] {
    return [...this.items.entries()].filter(([, item]) => !item.hidden);
  }

  baseVariant(shape: Pick<DecorFurniture, 'symbol' | 'workstation'>): CatalogItem | undefined {
    if (shape.symbol === 'computer' && shape.workstation === 'tower')
      return this.item('computer_tower') ?? this.item(shape.symbol);
    if ((shape.symbol === 'desk' || shape.symbol === 'desk_corner') && shape.workstation === 'mounted')
      return this.item(`${shape.symbol}_mounted`) ?? this.item(shape.symbol);
    return this.item(shape.symbol);
  }

  variant(shape: Pick<DecorFurniture, 'symbol' | 'workstation' | 'railing' | 'flip_h' | 'flip_v'>): CatalogItem | undefined {
    const base = this.baseVariant(shape);
    if (!base?.stair_variants) return base;
    const side = railSide(shape.railing ?? 'left', !!shape.flip_h !== !!shape.flip_v);
    return this.item(base.stair_variants[side]) ?? base;
  }

  renderedVerticalSize(shape: DecorFurniture, item = this.variant(shape)) {
    const base = this.baseVariant(shape) ?? item;
    const size = furnitureVerticalSize(shape, base);
    if (isTelevision(shape) && shape.height_cm == null) size.height = tvHeightCm(shape.symbol, planLengthToCm(shape.w));
    if (!base || !item || item === base) return size;
    // The model's bounds include handrails. Scale by the base item so the
    // same tread rise remains visible even when the bounds change.
    return { ...size, height: size.height * item.height / base.height };
  }

  private art(item: CatalogItem, shape: Pick<DecorFurniture, 'material_colors' | 'material_patterns' | 'material_modes'>): string | undefined {
    if (!item.mask || !item.finishes?.length ||
        (!shape.material_colors && !shape.material_patterns && !shape.material_modes)) return undefined;
    const prepared = this.planViews.get(item);
    if (prepared) return prepared.top(shape.material_colors, shape.material_patterns, shape.material_modes);
    if (this.planViews.has(item)) return undefined;
    this.planViews.set(item, null);
    const epoch = this.epoch, planViews = this.planViews;
    const load = async (name: string) => {
      const response = await this.host.planHost.http.request(`/api/houseplan/content/furniture/_/${name}`);
      if (!response.ok) throw Error('catalog preview unavailable');
      return createImageBitmap(await response.blob());
    };
    const views = { base: item.preview + '.webp', mask: item.mask + '.png',
      neutral: item.neutral ? item.neutral + '.webp' : undefined,
      widthM: item.width / 100, depthM: item.depth / 100, slots: item.finishes };
    void import('./model-finishes').then(({ loadPlanViews }) =>
      loadPlanViews(views, load, '/api/houseplan/content/furniture/_/')).then(prepared => {
      if (epoch !== this.epoch || !planViews.has(item)) return;
      planViews.set(item, prepared);
      this.host.requestUpdate();
    }).catch(() => { /* Keep the baked preview if a finish mask is unavailable. */ });
    return undefined;
  }

  preview(value: string | Pick<DecorFurniture, 'symbol' | 'workstation' | 'railing' | 'flip_h' | 'flip_v'
    | 'material_colors' | 'material_patterns' | 'material_modes'>): string | undefined {
    const item = typeof value === 'string' ? this.item(value) : this.variant(value);
    if (!item) return undefined;
    return (typeof value !== 'string' ? this.art(item, value) : undefined)
      ?? '/api/houseplan/content/furniture/_/' + item.preview + '.webp';
  }

  mask(shape: DecorFurniture): string | undefined {
    const item = this.variant(shape);
    if (item?.finishes?.length && (shape.material_colors || shape.material_patterns || shape.material_modes)) return undefined;
    const hash = item?.mask;
    return hash && HASH.test(hash) ? '/api/houseplan/content/furniture/_/' + hash + '.png' : undefined;
  }

  previewAvailable(url: string): boolean { return !!url && !this.failedImages.has(url); }

  failedPreview(url: string): void {
    if (!this.failedImages.has(url)) {
      this.failedImages.add(url);
      this.host.requestUpdate();
    }
  }

  fallback(shape: DecorFurniture): FurniturePart[] | undefined {
    const item = this.variant(shape);
    if (!item) return undefined;
    let parts = this.parts.get(item);
    if (!parts) {
      parts = item.fallback.map(({ x, y, w, h, radius, bottom, top }, index) => ({
        name: String(index), x, y, w, h, radius, bottom, top,
      }));
      this.parts.set(item, parts);
    }
    return parts;
  }

  pickModels(stock: readonly DecorModel3d[], custom: readonly DecorModel3d[],
    customAssets: ReadonlyMap<string, LoadedModelAsset>): DecorModel3d[] {
    const resources = new Map(this.modelRows);
    for (const [id, asset] of customAssets) resources.set(id, asset.record);
    const decisions = modelBudget([...custom, ...stock], resources, STOCK_PACKET_LIMIT);
    return stock.filter(item => decisions.get(item.id) === 'pending');
  }

  models(): ReadonlyMap<string, ModelAssetRow> { return this.modelRows; }
}
