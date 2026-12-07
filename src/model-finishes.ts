import { resolveSurface, validPattern, tileSize, tileData } from './furniture-patterns';
/** Baked ortho lighting and a compact material-id pass share the model's X/Z bounds. */
export interface ModelFinish {
  key: string;
  color: string;
  pattern?: string;
  authored?: boolean;
  surface?: 'fabric' | 'hard';
}
export interface ModelPlanViews {
  base: string;
  mask: string;
  neutral?: string;
  widthM?: number;
  depthM?: number;
  slots: ModelFinish[];
}
export type FinishColors = Record<string, string>;
export const validFinishColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export const validFinishKey = (key: string) => /^[a-z][a-z0-9_]{0,20}\.[a-z][a-z0-9_]{0,20}$/.test(key);
export function validPlanViews(view?: ModelPlanViews): view is ModelPlanViews {
  return (
    !!view &&
    /^[a-f0-9]{64}\.webp$/.test(view.base) &&
    /^[a-f0-9]{64}\.png$/.test(view.mask) &&
    (!view.neutral || /^[a-f0-9]{64}\.webp$/.test(view.neutral)) &&
    Array.isArray(view.slots) &&
    view.slots.length > 0 &&
    view.slots.length <= 10 &&
    view.slots.every((s) => s && validFinishKey(s.key) && validFinishColor(s.color))
  );
}

async function loadRaster(name: string, load: (name: string) => Promise<ImageBitmap>) {
  const image = await load(name);
  try {
    if (image.width > 512 || image.height > 512) throw Error('Oversize model preview');
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d')!.drawImage(image, 0, 0);
    return canvas;
  } finally {
    image.close();
  }
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export async function loadPlanViews(
  view: ModelPlanViews,
  load: (name: string) => Promise<ImageBitmap>,
  baseUrl: string,
) {
  if (!validPlanViews(view)) throw Error('Invalid model finish metadata');
  const [canvas, mask] = await Promise.all([loadRaster(view.base, load), loadRaster(view.mask, load)]);
  const { width, height } = canvas;
  if (mask.width !== width || mask.height !== height) throw Error('Model mask size mismatch');
  const context = canvas.getContext('2d')!;
  const base = context.getImageData(0, 0, width, height);
  const ids = mask.getContext('2d')!.getImageData(0, 0, width, height).data;
  const neutralCanvas = view.neutral ? await loadRaster(view.neutral, load) : undefined;
  if (neutralCanvas && (neutralCanvas.width !== width || neutralCanvas.height !== height))
    throw Error('Mismatched neutral view');
  const neutral = neutralCanvas?.getContext('2d')?.getImageData(0, 0, width, height).data;
  const original = baseUrl + view.base;
  const cache = new Map<string, string>();
  const top = (colors?: FinishColors, patterns?: FinishColors, modes?: FinishColors): string => {
    const choices = view.slots.map((slot) =>
      resolveSurface(slot, { material_colors: colors, material_patterns: patterns, material_modes: modes }),
    );
    const resolved = choices.map((c) => c.applied),
      painted = choices.map(
        (c, i) => !!view.slots[i].authored && (c.mode !== 'catalog' || c.preset.id !== 'original'),
      );
    const palette = resolved.map((p) => p.color),
      styles = resolved.map((p) => p.pattern);
    if (
      !painted.some(Boolean) &&
      styles.every((s, i) => s === (view.slots[i].pattern ?? 'solid')) &&
      palette.every((c, i) => c === view.slots[i].color)
    )
      return original;
    const key = palette.join('') + styles.join(',') + painted.join(',');
    const previous = cache.get(key);
    if (previous) return previous;
    const channels = palette.map((c, i) => {
      const source = rgb(view.slots[i].color);
      return rgb(c).map((v, n) => v / Math.max(1, source[n]));
    });
    const result = new ImageData(new Uint8ClampedArray(base.data), width, height);
    const surface = styles.map((s, i) => {
      const prev = view.slots[i].pattern;
      return s === prev || !validPattern(s)
        ? undefined
        : { a: validPattern(prev) ? tileData(prev) : undefined, b: tileData(s) };
    });
    const coords = (n: number, meters: number) =>
      Array.from(
        { length: n },
        (_, i) =>
          ((Math.floor(((((i + 0.5) / n - 0.5) * meters) / 0.32) * tileSize) % tileSize) + tileSize) % tileSize,
      );
    const u = coords(width, view.widthM ?? 1),
      v = coords(height, view.depthM ?? 1);
    for (let i = 0; i < ids.length; i += 4) {
      const slot = Math.round(ids[i] / 24) - 1,
        factor = channels[slot],
        change = surface[slot];
      let brightness = 1;
      if (change) {
        const p = i / 4,
          offset = v[Math.floor(p / width)] * tileSize + u[p % width];
        brightness = (change.b?.[offset] ?? 255) / (change.a?.[offset] ?? 255);
      }
      if (factor && ids[i + 3])
        for (let n = 0; n < 3; n++)
          result.data[i + n] =
            (painted[slot] && neutral ? neutral[i + n] : base.data[i + n]) * factor[n] * brightness;
    }
    context.putImageData(result, 0, 0);
    const url = canvas.toDataURL('image/png');
    if (cache.size >= 6) cache.delete(cache.keys().next().value!);
    cache.set(key, url);
    return url;
  };
  return { canvas, top };
}
