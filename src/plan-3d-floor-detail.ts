import { Frustum, Matrix4, Vector3, type Camera } from 'three';
import type { ViewRect } from './iso-projection';
import type { ContentItem } from './space-geometry';

export interface FloorDetail extends ViewRect { width: number; height: number }
export const FLOOR_DETAIL_DELAY_MS = 160;
const MAX_EDGE = 2048;
const DETAIL_GAIN = 1.4;

function visibleImageArea(visible: ViewRect, images: readonly ContentItem[]): ViewRect | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const image of images) {
    const x = Math.max(image.minX, visible.x), y = Math.max(image.minY, visible.y);
    const r = Math.min(image.maxX, visible.x + visible.w), b = Math.min(image.maxY, visible.y + visible.h);
    if (r <= x || b <= y) continue;
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, r); bottom = Math.max(bottom, b);
  }
  if (right <= left || bottom <= top) return null;
  const padX = (right - left) * .08, padY = (bottom - top) * .08;
  const x = Math.max(visible.x, left - padX), y = Math.max(visible.y, top - padY);
  return { x, y, w: Math.min(visible.x + visible.w, right + padX) - x,
    h: Math.min(visible.y + visible.h, bottom + padY) - y };
}

/** One bounded tile in world coordinates. The quiet camera is the only consumer. */
export function plan3dFloorDetail(camera: Camera, bounds: ViewRect,
  pixels: { width: number; height: number }, base: { x: number; y: number },
  images: readonly ContentItem[]): FloorDetail | null {
  // Clip the authored floor against the actual camera frustum. At a low free
  // angle the upper screen rays miss the floor; that must not disable detail
  // for the floor which is still visible in the lower part of the screen.
  const frustum = new Frustum().setFromProjectionMatrix(
    new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let corners = [new Vector3(bounds.x, 0, bounds.y), new Vector3(bounds.x + bounds.w, 0, bounds.y),
    new Vector3(bounds.x + bounds.w, 0, bounds.y + bounds.h), new Vector3(bounds.x, 0, bounds.y + bounds.h)];
  for (const plane of frustum.planes) {
    const clipped: Vector3[] = [];
    for (let i = 0; i < corners.length; i++) {
      const a = corners[i], b = corners[(i + 1) % corners.length];
      const da = plane.distanceToPoint(a), db = plane.distanceToPoint(b);
      if (da >= 0) clipped.push(a);
      if ((da >= 0) !== (db >= 0)) clipped.push(a.clone().lerp(b, da / (da - db)));
    }
    corners = clipped;
    if (corners.length < 3) return null;
  }
  const left = Math.min(...corners.map(p => p.x)), right = Math.max(...corners.map(p => p.x));
  const top = Math.min(...corners.map(p => p.z)), bottom = Math.max(...corners.map(p => p.z));
  const padX = (right - left) * .08, padY = (bottom - top) * .08;
  const x = Math.max(bounds.x, left - padX), y = Math.max(bounds.y, top - padY);
  const w = Math.min(bounds.x + bounds.w, right + padX) - x;
  const h = Math.min(bounds.y + bounds.h, bottom + padY) - y;
  if (!(w > 0 && h > 0)) return null;
  // Measure the closest perspective corners rather than assuming the average
  // floor density. Keep one texture even on large or high-DPI screens.
  let densityX = 0, densityY = 0;
  for (const a of corners) {
    const screen = a.clone().project(camera);
    const sx = a.clone().add(new Vector3(1, 0, 0)).project(camera);
    const sy = a.clone().add(new Vector3(0, 0, 1)).project(camera);
    densityX = Math.max(densityX, Math.hypot((screen.x - sx.x) * pixels.width / 2, (screen.y - sx.y) * pixels.height / 2));
    densityY = Math.max(densityY, Math.hypot((screen.x - sy.x) * pixels.width / 2, (screen.y - sy.y) * pixels.height / 2));
  }
  const density = Math.max(densityX, densityY) * 1.25, baseDensity = Math.max(base.x, base.y);
  if (!Number.isFinite(density)) return null;
  let area = { x, y, w, h };
  let scale = Math.min(MAX_EDGE / Math.max(w, h), density);
  if (scale <= DETAIL_GAIN * baseDensity) {
    // At intermediate zoom the whole viewport can exceed the texture limit
    // even while its images are already visibly upscaled along one axis.
    if (Math.max(densityX / base.x, densityY / base.y) <= DETAIL_GAIN) return null;
    const focus = visibleImageArea(area, images);
    if (!focus) return null;
    area = focus;
    scale = Math.min(MAX_EDGE / Math.max(area.w, area.h), Math.max(baseDensity, density));
    if (scale < baseDensity) return null;
  }
  return { ...area, width: Math.max(1, Math.floor(area.w * scale)), height: Math.max(1, Math.floor(area.h * scale)) };
}

/** Keep the full-plan image outside the high-resolution rectangle. No pixels
 * are drawn twice, so transparent and overlapping decor keeps its opacity. */
export function floorOutsideDetail(bounds: ViewRect, tile: ViewRect): ViewRect[] {
  const right = tile.x + tile.w, bottom = tile.y + tile.h;
  return [
    { x: bounds.x, y: bounds.y, w: bounds.w, h: tile.y - bounds.y },
    { x: bounds.x, y: bottom, w: bounds.w, h: bounds.y + bounds.h - bottom },
    { x: bounds.x, y: tile.y, w: tile.x - bounds.x, h: tile.h },
    { x: right, y: tile.y, w: bounds.x + bounds.w - right, h: tile.h },
  ].filter(rect => rect.w > 0 && rect.h > 0);
}

/** The base is the sanitizer's own SVG. Retarget just its root viewport;
 * reuse the exact composited nodes and embedded image bytes without extra I/O. */
export async function floorDetailSvg(source: Blob, tile: FloorDetail): Promise<Blob | null> {
  if (source.type !== 'image/svg+xml' || ![tile.x, tile.y, tile.w, tile.h, tile.width, tile.height].every(Number.isFinite))
    return null;
  const prefix = await source.slice(0, 4096).text();
  const end = prefix.indexOf('>');
  if (!/^<svg(?:\s|>)/.test(prefix) || end < 0) return null;
  const head = prefix.slice(0, end).replace(/ (?:width|height|viewBox|preserveAspectRatio)="[^"]*"/g, '');
  const skip = new TextEncoder().encode(prefix.slice(0, end + 1)).byteLength;
  const box = `${tile.x} ${tile.y} ${tile.w} ${tile.h}`;
  return new Blob([`${head} width="${tile.width}" height="${tile.height}" viewBox="${box}" preserveAspectRatio="none">`,
    source.slice(skip)], { type: source.type });
}
