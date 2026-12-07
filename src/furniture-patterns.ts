import presets from './furniture-palettes.json' with { type: 'json' };
import { encodedTiles, tilePng, tileSize } from './furniture-pattern-data';
export { tileSize, tilePng };
export type FurniturePattern = 'solid' | 'linen' | 'felt' | 'ticking' | 'oak_fine';
export type SurfaceSlot = {
  key: string;
  color: string;
  pattern?: string;
  authored?: boolean;
  surface?: 'fabric' | 'hard';
};
export type SurfaceMaps = {
  material_colors?: Record<string, string>;
  material_patterns?: Record<string, string>;
  material_modes?: Record<string, string>;
};
export type Choice = { id: string; color: string; pattern: FurniturePattern; ru: string; en: string };
export type SurfaceEdit = { kind: 'color' | 'mode' | 'preset'; value: string };
export const validPattern = (v: unknown): v is FurniturePattern =>
  v === 'solid' || v === 'linen' || v === 'felt' || v === 'ticking' || v === 'oak_fine';
const validColor = (v: unknown): v is string => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v);
const decoded = new Map<string, Uint8Array>();
export function tileData(k: FurniturePattern) {
  if (k === 'solid') return;
  let data = decoded.get(k);
  if (!data) {
    data = Uint8Array.from(atob(encodedTiles[k]), (c) => c.charCodeAt(0));
    decoded.set(k, data);
  }
  return data;
}
export const isFabric = (s: SurfaceSlot) => s.surface === 'fabric';
export function catalogChoices(s: SurfaceSlot): Choice[] {
  const fabric = isFabric(s),
    top = s.key.endsWith('.top') && s.pattern === 'oak_fine',
    base = (fabric || top) && validPattern(s.pattern) ? s.pattern : 'solid';
  return [
    { id: 'original', color: s.color, pattern: base, ru: 'Исходный', en: 'Original' },
    ...Object.entries(presets)
      .filter(([, p]) => (p.pattern === 'oak_fine' ? top : (p.pattern !== 'solid') === fabric))
      .map(([id, p]) => ({ ...p, id, pattern: p.pattern as FurniturePattern })),
  ];
}
export function resolveSurface(s: SurfaceSlot, m: SurfaceMaps = {}) {
  const key = s.key,
    saved = m.material_patterns?.[key],
    choices = catalogChoices(s),
    chosen = choices.find((p) => p.id === saved) ?? choices[0];
  const custom = m.material_colors?.[key],
    color = validColor(custom) ? custom.toLowerCase() : s.color;
  const explicit = m.material_modes?.[key],
    mode =
      explicit === 'catalog' || explicit === 'color'
        ? explicit
        : validColor(custom) || saved === 'solid' || saved === 'stone' || saved === 'oak'
          ? 'color'
          : s.authored || isFabric(s) || (s.key.endsWith('.top') && s.pattern === 'oak_fine')
            ? 'catalog'
            : 'color';
  return {
    mode,
    color,
    preset: chosen,
    applied: mode === 'color' ? { color, pattern: 'solid' as FurniturePattern } : chosen,
  };
}
export function parseSurfaceEdit(raw: unknown): SurfaceEdit | undefined {
  if (typeof raw !== 'string') return;
  const [kind, value, ...rest] = raw.split('/');
  if (rest.length) return;
  if (
    (kind === 'mode' && (value === 'color' || value === 'catalog')) ||
    (kind === 'color' && validColor(value)) ||
    (kind === 'preset' && (value === 'original' || Object.prototype.hasOwnProperty.call(presets, value)))
  )
    return { kind: kind as SurfaceEdit['kind'], value };
}
export function editSurface(m: SurfaceMaps, key: string, e: SurfaceEdit): SurfaceMaps {
  const material_modes = {
    ...m.material_modes,
    [key]: e.kind === 'mode' ? e.value : e.kind === 'color' ? 'color' : 'catalog',
  };
  if (e.kind === 'color')
    return { material_modes, material_colors: { ...m.material_colors, [key]: e.value.toLowerCase() } };
  if (e.kind === 'preset')
    return { material_modes, material_patterns: { ...m.material_patterns, [key]: e.value } };
  return { material_modes };
}
