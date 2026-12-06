import type { DecorFurniture, DecorModel3d } from './editors/decor/types';
import { canonicalFurnitureId } from './furniture-id';
import type { FurniturePart } from './furniture-volume-types';
import { modelBudget, type LoadedModelAsset, type ModelAssetHost, type ModelAssetRow } from './model-assets';

const URL = '/api/houseplan/furniture/catalog';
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
  model: string;
  preview: string;
  mask?: string;
  fallback: Omit<FurniturePart, 'name'>[];
}
interface CatalogManifest {
  format: 1;
  version: string;
  items: Record<string, CatalogItem>;
  objects: Record<string, { bytes: number; kind: 'glb' | 'png' | 'webp'; model?: ModelAssetRow['model'] }>;
  aliases?: Record<string, string>;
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
}
const INITIAL: CatalogState = { automatic: true, loading: false, error: null, reference: null, manifest: null };

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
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
  return { ...value, historical } as unknown as CatalogState;
}

export class FurnitureCatalogClient {
  state: CatalogState = INITIAL;
  private authority?: object;
  private pending = false;
  private epoch = 0;
  private waiting = false;
  private lastView: '2d' | '3d' | undefined;
  private nextRead = 0;
  private poll?: ReturnType<typeof setTimeout>;
  available = false;
  private modelRows = new Map<string, ModelAssetRow>();
  private items = new Map<string, CatalogItem>();
  private aliases = new Map<string, string>();
  private readonly parts = new WeakMap<CatalogItem, FurniturePart[]>();
  private readonly failedImages = new Set<string>();

  constructor(private readonly host: ModelAssetHost) {}

  get revision(): string {
    return [this.state.reference?.sha256, ...(this.state.historical ?? []).map(pack => pack.reference.sha256)].join(':');
  }

  private accept(state: CatalogState): void {
    const previous = this.revision;
    this.state = state;
    this.available = true;
    if (previous !== this.revision) {
      this.modelRows.clear();
      this.items.clear();
      this.aliases.clear();
      this.failedImages.clear();
      const manifests = [...(state.historical ?? []).map(pack => pack.manifest), state.manifest];
      for (const manifest of manifests) {
        if (!manifest) continue;
        for (const [id, item] of Object.entries(manifest.items)) this.items.set(id, item);
        for (const [id, target] of Object.entries(manifest.aliases ?? {})) this.aliases.set(id, target);
        for (const [id, object] of Object.entries(manifest.objects)) {
          if (!HASH.test(id) || object.kind !== 'glb' || !object.model) continue;
          this.modelRows.set(id, { asset_id: id, name: id, bytes: object.bytes,
            url: `/api/houseplan/content/furniture/_/${id}.glb`, model: object.model });
        }
      }
    }
    this.host.requestUpdate();
  }

  update(spatial: boolean): void {
    const host = this.host.planHost;
    if (this.authority !== host.authorityKey) {
      this.release();
      this.authority = host.authorityKey;
    }
    if (!host.environment.connected || !host.environment.permissions.read) return;
    const view = spatial ? '3d' : '2d';
    if (view === '3d' && this.lastView !== '3d') this.nextRead = 0;
    this.lastView = view;
    if (this.pending || this.poll || Date.now() < this.nextRead) return;
    this.waiting = false;
    this.pending = true;
    const epoch = this.epoch;
    void host.http.request(spatial ? `${URL}?view=3d` : URL).then(async response => {
      if (!response.ok) return;
      const state = decodeState(await response.json());
      if (epoch !== this.epoch) return;
      this.accept(state);
      this.waiting = state.loading;
    }).catch(() => {}).finally(() => {
      if (epoch !== this.epoch) return;
      this.pending = false;
      if (view === '2d' && this.lastView === '3d') {
        this.nextRead = 0;
        this.update(true);
        return;
      }
      this.nextRead = Date.now() + 30_000;
      if (this.waiting) this.poll = setTimeout(() => {
        this.poll = undefined;
        this.nextRead = 0;
        this.update(this.lastView === '3d');
      }, 1200);
    });
  }

  release(): void {
    this.epoch++;
    this.authority = undefined;
    this.pending = false;
    this.waiting = false;
    this.lastView = undefined;
    this.nextRead = 0;
    clearTimeout(this.poll);
    this.poll = undefined;
    this.state = INITIAL;
    this.available = false;
    this.modelRows.clear();
    this.items.clear();
    this.aliases.clear();
    this.failedImages.clear();
  }

  async change(value: boolean | File): Promise<void> {
    const host = this.host.planHost, authority = host.authorityKey;
    const binary = typeof value !== 'boolean';
    const response = await host.http.request(URL, { method: 'POST',
      headers: { 'Content-Type': binary ? 'application/zip' : 'application/json' },
      body: binary ? value : JSON.stringify({ automatic: value }) });
    if (!response.ok) {
      this.accept({ ...this.state, error: 'invalid_package' });
      return;
    }
    const state = decodeState(await response.json());
    if (this.host.planHost.authorityKey === authority) {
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

  variant(shape: Pick<DecorFurniture, 'symbol' | 'workstation'>): CatalogItem | undefined {
    if (shape.symbol === 'computer' && shape.workstation === 'tower')
      return this.item('computer_tower') ?? this.item(shape.symbol);
    if ((shape.symbol === 'desk' || shape.symbol === 'desk_corner') && shape.workstation === 'mounted')
      return this.item(`${shape.symbol}_mounted`) ?? this.item(shape.symbol);
    return this.item(shape.symbol);
  }

  preview(value: string | DecorFurniture): string | undefined {
    const item = typeof value === 'string' ? this.item(value) : this.variant(value);
    if (!item) return undefined;
    return `/api/houseplan/content/furniture/_/${item.preview}.webp`;
  }

  mask(shape: DecorFurniture): string | undefined {
    const hash = this.variant(shape)?.mask;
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
    const decisions = modelBudget([...custom, ...stock], resources);
    return stock.filter(item => decisions.get(item.id) === 'pending');
  }

  models(): ReadonlyMap<string, ModelAssetRow> { return this.modelRows; }
}
