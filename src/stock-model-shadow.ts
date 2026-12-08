import { Mesh, Vector3 } from 'three';
import { cacheSha256 } from './floor-cache-key';
import type { LoadedModelAsset } from './model-assets';

type Point = readonly [number, number, number];
const CACHE_NAME = 'houseplan-stock-shadow-v1';
const CACHE_ENTRIES = 128;
const MASK_EDGE = 128;

async function lookupMasks(scope: string, asset: LoadedModelAsset, bytes: number) {
  const cache = await globalThis.caches?.open(CACHE_NAME);
  if (!cache) return undefined;
  const hash = cacheSha256([scope, asset.record.asset_id, asset.min, asset.size]);
  const key = new URL('/houseplan_files/.shadow-cache/' + hash, location.origin).href;
  const response = await cache.match(key);
  const blob = await response?.blob();
  return { cache, key, pixels: blob?.size === bytes ? new Uint8Array(await blob.arrayBuffer()) : undefined };
}

async function readMasks(scope: string, asset: LoadedModelAsset, bytes: number) {
  // A slow or unavailable browser cache must not hold any model open.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([lookupMasks(scope, asset, bytes), new Promise<undefined>(resolve => {
      timer = setTimeout(resolve, 120);
    })]);
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

async function writeMasks(cache: Cache, key: string, first: CanvasRenderingContext2D,
  second: CanvasRenderingContext2D, width: number, height: number): Promise<void> {
  const bytes = 4 * width * height;
  const data = new Uint8Array(2 * bytes);
  data.set(first.getImageData(0, 0, width, height).data);
  data.set(second.getImageData(0, 0, width, height).data, bytes);
  await cache.put(key, new Response(data));
  const keys = await cache.keys();
  for (const old of keys.slice(0, Math.max(0, keys.length - CACHE_ENTRIES))) await cache.delete(old);
}

function trace(path: Path2D, points: readonly Point[]): void {
  if (points.length < 3) return;
  const [a, b, c] = points;
  const clockwise = (b[0] - a[0]) * (c[2] - a[2]) > (c[0] - a[0]) * (b[2] - a[2]);
  path.moveTo(a[0], a[2]);
  for (let i = 1; i < points.length; i++) {
    const point = points[clockwise ? i : points.length - i];
    path.lineTo(point[0], point[2]);
  }
  path.closePath();
}

function below(points: readonly Point[], height: number): Point[] {
  const clipped: Point[] = [];
  let previous = points[points.length - 1];
  for (const point of points) {
    if ((point[1] <= height) !== (previous[1] <= height)) {
      const t = (height - previous[1]) / (point[1] - previous[1]);
      clipped.push([previous[0] + (point[0] - previous[0]) * t, height,
        previous[2] + (point[2] - previous[2]) * t]);
    }
    if (point[1] <= height) clipped.push(point);
    previous = point;
  }
  return clipped;
}

/** Project the loaded mesh once into two small CPU bitmaps. Clipping the
 * second projection near the bottom retains separate contacts under legs. */
export async function prepareStockModelShadows(asset: LoadedModelAsset, scope?: string): Promise<void> {
  const [x, y, z] = asset.min;
  const [w, h, d] = asset.size;
  if (!(w > 0 && h > 0 && d > 0)) return;
  const density = MASK_EDGE / Math.max(w, d);
  const width = Math.max(1, Math.round(w * density)), height = Math.max(1, Math.round(d * density));
  const pixelCount = 4 * width * height;
  const cached = scope ? await readMasks(scope, asset, 2 * pixelCount) : undefined;
  const startMask = () => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas.getContext('2d');
  };
  const shadow = startMask(), contact = startMask();
  if (!shadow || !contact) return;
  const pixels = cached?.pixels;
  if (pixels) {
    const restore = (target: CanvasRenderingContext2D, offset: number) => {
      const image = target.createImageData(width, height);
      image.data.set(pixels.subarray(offset, offset + pixelCount));
      target.putImageData(image, 0, 0);
    };
    restore(shadow, 0);
    restore(contact, pixelCount);
    asset.shadowMask = shadow.canvas;
    asset.contactMask = contact.canvas;
    return;
  }
  const silhouette = new Path2D(), contacts = new Path2D();
  const floor = y + h * .025;
  asset.scene.traverseVisible(object => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry;
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    const count = index?.count ?? position?.count ?? 0;
    if (!position || count < 3) return;
    const world = new Vector3();
    const points = Array.from({ length: position.count }, (_, i): Point => {
      world.fromBufferAttribute(position, i).applyMatrix4(object.matrixWorld);
      return [world.x, world.y, world.z];
    });
    for (let i = 0; i + 2 < count; i += 3) {
      const triangle = [points[index ? index.getX(i) : i],
        points[index ? index.getX(i + 1) : i + 1], points[index ? index.getX(i + 2) : i + 2]];
      trace(silhouette, triangle);
      if (triangle.some(point => point[1] <= floor)) trace(contacts, below(triangle, floor));
    }
  });
  const paint = (context: CanvasRenderingContext2D, path: Path2D) => {
    context.setTransform(width / w, 0, 0, height / d, -x * width / w, -z * height / d);
    context.fillStyle = 'rgb(28,32,38)';
    context.fill(path);
  };
  paint(shadow, silhouette);
  paint(contact, contacts);
  asset.shadowMask = shadow.canvas;
  asset.contactMask = contact.canvas;
  if (cached) void writeMasks(cached.cache, cached.key, shadow, contact, width, height).catch(() => {});
}
