import type { DecorImage, DecorShape } from './editors/decor/types';
import { clamp01, normalizeAngle } from './editors/decor/geometry';
import { planHostFrom } from './ha-plan-host';
import { DECOR_ASSET_ID_RE } from './content-asset-id';
import { BACKGROUND_SLOTS, spaceBackgroundOf } from './space-background';

export const DECOR_ASSETS_API_VERSION = 1;
export { DECOR_ASSET_ID_RE } from './content-asset-id';
export const DECOR_ASSET_RESOLVE_BATCH = 200;

export interface DecorAsset {
  asset_id: string;
  name: string;
  mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/svg+xml';
  width: number;
  height: number;
  bytes: number;
  url: string;
  modelPlacement?: { widthCm: number; depthCm: number; heightCm: number };
  used_by?: ({ space_id: string; decor_id: string } | { space_id: string; background_slot: typeof BACKGROUND_SLOTS[number] }
    | { space_id: string; surface_finish_field: string })[];
}

export type DecorImageProjection = readonly [
  x: number, y: number, w: number, h: number, opacity: number, transform: string,
];

const resolveCache = new WeakMap<object, [string, Map<string, DecorAsset>]>();

type DecorAssetConfig = {
  spaces?: readonly {
    decor?: readonly { kind?: unknown; asset_id?: string }[];
    settings?: Record<string, unknown> | null;
  }[];
};

export function decorAssetIds(config: DecorAssetConfig | null | undefined, includeBackground = true): string[] {
  const ids = new Set<string>();
  for (const space of config?.spaces || []) {
    if (includeBackground) {
      const background = spaceBackgroundOf(space?.settings?.background_images);
      for (const slot of BACKGROUND_SLOTS) {
        const id = background[slot];
        if (id) ids.add(id);
      }
    }
    for (const shape of space?.decor || []) {
      if (shape?.kind === 'image' && DECOR_ASSET_ID_RE.test(shape.asset_id!)) ids.add(shape.asset_id!);
    }
  }
  return [...ids];
}

/** One projection contract shared by the full and static renderers. */
export function projectDecorImage(
  shape: Pick<DecorImage, 'x' | 'y' | 'w' | 'h' | 'angle' | 'opacity' | 'flip_h' | 'flip_v'>,
  canvasWidth: number,
  canvasHeight: number,
): DecorImageProjection | null {
  const x = Number(shape.x) * canvasWidth;
  const y = Number(shape.y) * canvasHeight;
  const w = Number(shape.w) * canvasWidth;
  const h = Number(shape.h) * canvasHeight;
  if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
  const cx = x + w / 2;
  const cy = y + h / 2;
  const angle = normalizeAngle(shape.angle);
  const opacity = clamp01(shape.opacity, 1);
  const transform = `translate(${cx} ${cy}) rotate(${angle}) scale(${shape.flip_h ? -1 : 1} ${shape.flip_v ? -1 : 1}) translate(${-cx} ${-cy})`;
  return [x, y, w, h, opacity, transform];
}

export function adoptDecorAssets(value: unknown): Map<string, DecorAsset> {
  const out = new Map<string, DecorAsset>();
  const rows = (value as { assets?: unknown })?.assets;
  if (!Array.isArray(rows)) return out;
  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const row = raw as Partial<DecorAsset>;
    const extension = row.mime === 'image/png' ? 'png'
      : row.mime === 'image/jpeg' ? 'jpg'
        : row.mime === 'image/webp' ? 'webp'
          : row.mime === 'image/svg+xml' ? 'svg' : '';
    const expectedUrl = `/api/houseplan/content/assets/_/${row.asset_id}.${extension}`;
    if (!extension || !DECOR_ASSET_ID_RE.test(String(row.asset_id || '')) || row.url !== expectedUrl
        || typeof row.name !== 'string' || !Number.isFinite(row.bytes) || Number(row.bytes) < 1
        || !Number.isFinite(row.width) || !Number.isFinite(row.height)
        || Number(row.width) <= 0 || Number(row.height) <= 0) continue;
    out.set(row.asset_id!, row as DecorAsset);
  }
  return out;
}

/** Resolve every unique id without ever exceeding the backend message cap. */
export async function resolveDecorAssets(
  input: unknown,
  assetIds: readonly string[],
  configEpoch: number | string,
): Promise<Map<string, DecorAsset>> {
  const unique = [...new Set(assetIds.filter((id) => DECOR_ASSET_ID_RE.test(id)))].sort();
  const host = planHostFrom(input), owner = host.authorityKey;
  const key = JSON.stringify([configEpoch, unique]);
  const cached = resolveCache.get(owner);
  if (cached?.[0] === key) return cached[1];
  const out = new Map<string, DecorAsset>();
  for (let offset = 0; offset < unique.length; offset += DECOR_ASSET_RESOLVE_BATCH) {
    const response = await host.content.resolveAssets(unique.slice(offset, offset + DECOR_ASSET_RESOLVE_BATCH));
    for (const [id, asset] of adoptDecorAssets(response)) out.set(id, asset);
  }
  resolveCache.set(owner, [key, out]);
  return out;
}

/** 100 cm wide, aspect preserving, with a 200 cm height cap. */
export function initialDecorImageCm(widthPx: number, heightPx: number): { w: number; h: number } {
  const ratio = Number.isFinite(widthPx) && Number.isFinite(heightPx) && widthPx > 0 && heightPx > 0
    ? widthPx / heightPx : 1;
  let w = 100;
  let h = w / ratio;
  if (h > 200) {
    h = 200;
    w = h * ratio;
  }
  return { w, h };
}

export function isDecorImage(shape: DecorShape): shape is Extract<DecorShape, { kind: 'image' }> {
  return shape.kind === 'image';
}
