import type { SurfaceFinish } from '../surface-finish';
import { finishRepeat } from './catalog';

export type FinishFit = 'cover' | 'contain' | 'stretch';
type Point = readonly [number, number];

export function finishTileUv(x: number, y: number, finish: SurfaceFinish): Point {
  const [offsetX, offsetY] = finish.offset_cm ?? [0, 0];
  const angle = (finish.angle ?? 0) * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const a = x - offsetX, b = y - offsetY;
  const [width, height] = finishRepeat(finish);
  return [(a * cos + b * sin) / width, 1 - (b * cos - a * sin) / height];
}

export function fittedImageRect(target: Point, image: Point, fit: FinishFit): readonly [number, number, number, number] {
  const [w, h] = target;
  if (fit === 'stretch') return [0, 0, w, h];
  const [imageWidth, imageHeight] = image;
  const factor = fit === 'cover' ? Math.max(w / imageWidth, h / imageHeight) : Math.min(w / imageWidth, h / imageHeight);
  const width = imageWidth * factor, height = imageHeight * factor;
  return [(w - width) / 2, (h - height) / 2, width, height];
}

export function imageBudgetScale(images: readonly { width: number; height: number }[], texels = 24_000_000): number {
  const total = images.reduce((sum, image) => sum + image.width * image.height, 0);
  return total > texels ? Math.sqrt(texels / total) : 1;
}
