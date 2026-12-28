import { editSurface, type SurfaceMaps } from '../furniture-patterns';
import type { SurfaceFinish } from '../surface-finish';

export type PaintObjectCollection = 'decor' | 'stairs';

export function savedObjectColor(record: SurfaceMaps | undefined, part: string): SurfaceFinish | undefined {
  const color = record?.material_colors?.[part];
  return color && record?.material_modes?.[part] !== 'catalog' ? { material: 'paint', color } : undefined;
}

export function paintObjectColor<T extends SurfaceMaps>(record: T, collection: PaintObjectCollection,
  part: string, value: SurfaceFinish | undefined): T {
  const color = value?.color;
  if (color && collection === 'decor') return { ...record, ...editSurface(record, part, { kind: 'color', value: color }) };
  const { material_colors, material_modes, ...rest } = record;
  const colors = { ...material_colors };
  const modes = { ...material_modes };
  if (color) colors[part] = color;
  else {
    delete colors[part];
    if (modes[part] === 'color') delete modes[part];
  }
  return { ...rest, ...(Object.keys(colors).length ? { material_colors: colors } : {}),
    ...(Object.keys(modes).length ? { material_modes: modes } : {}) } as T;
}
