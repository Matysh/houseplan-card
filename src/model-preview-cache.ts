import { cacheSha256 } from './floor-cache-key';
import type { LoadedModelAsset } from './model-assets';

/** Change the version whenever renderModelPreviews draws something else. */
const CACHE_NAME = 'houseplan-model-preview-v1';
const CACHE_ENTRIES = 32;
const READ_LIMIT_MS = 250;

type Images = Pick<LoadedModelAsset, 'preview' | 'topView' | 'shadowMask' | 'contactMask'>;
type Stored = { preview: string; topView: string; shadowMask: string; contactMask: string };

const keyOf = (scope: string, asset: LoadedModelAsset) => new URL('/houseplan_files/.preview-cache/'
  + cacheSha256([scope, asset.record.asset_id, asset.min, asset.size]), location.origin).href;
const isImage = (value: unknown): value is string => typeof value === 'string' && value.startsWith('data:image/png;base64,');

async function mask(url: string): Promise<HTMLCanvasElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d')!.drawImage(image, 0, 0);
  return canvas;
}

async function lookup(scope: string, asset: LoadedModelAsset): Promise<Images | undefined> {
  const cache = await globalThis.caches?.open(CACHE_NAME);
  const response = await cache?.match(keyOf(scope, asset));
  if (!response) return undefined;
  const stored = await response.json() as Partial<Stored>;
  const { preview, topView, shadowMask, contactMask } = stored;
  if (!isImage(preview) || !isImage(topView) || !isImage(shadowMask) || !isImage(contactMask)) return undefined;
  const [shadow, contact] = await Promise.all([mask(shadowMask), mask(contactMask)]);
  return { preview, topView, shadowMask: shadow, contactMask: contact };
}

/** The pictures of an uploaded model never change, so one browser draws them
 * once. A slow or unavailable cache must not hold the model. */
export async function readModelPreviews(scope: string, asset: LoadedModelAsset): Promise<Images | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([lookup(scope, asset), new Promise<undefined>(resolve => {
      timer = setTimeout(resolve, READ_LIMIT_MS);
    })]);
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

/** Encode when the page is calm: the plan is usually opening right now. */
export function keepModelPreviews(scope: string, asset: LoadedModelAsset): void {
  if (!globalThis.caches) return;
  const write = async () => {
    const { preview, topView, shadowMask, contactMask } = asset;
    // A model removed meanwhile has released its canvases.
    if (!preview || !topView || !shadowMask?.width || !contactMask?.width) return;
    const stored: Stored = { preview, topView,
      shadowMask: shadowMask.toDataURL('image/png'), contactMask: contactMask.toDataURL('image/png') };
    const cache = await caches.open(CACHE_NAME);
    await cache.put(keyOf(scope, asset), new Response(JSON.stringify(stored)));
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - CACHE_ENTRIES))) await cache.delete(old);
  };
  const run = () => void write().catch(() => {});
  setTimeout(() => typeof requestIdleCallback === 'function' ? requestIdleCallback(run) : run(), 5_000);
}
