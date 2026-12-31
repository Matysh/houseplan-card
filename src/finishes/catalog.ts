import { brickCm, brickPeriod } from './brick';
import { sampleFor } from './library';
import { finishCellDimensions, type SurfaceFinish } from '../surface-finish';

export type FinishRole = 'wall' | 'top' | 'end' | 'floor' | 'column' | 'frame' | 'leaf' | 'reveal' | 'sill';

export const FINISH_MATERIALS = {
  paint: { variants: ['smooth'], colors: ['#f5f0e5', '#d8caba', '#b3bdac', '#8ba0ac', '#547385', '#c26d55'] },
  plaster: { variants: ['fine', 'decorative'], colors: ['#dbd2c2', '#ebdcc7', '#c1bbb6', '#929f99'] },
  wallpaper: { variants: ['plain', 'stripe', 'pattern', 'linen'], colors: ['#d4c2a8', '#bbb9a6', '#aab4bb', '#b3928f', '#426064'] },
  tile: { variants: ['square', 'subway', 'hexagon'], colors: ['#dae6e5', '#f8f6f1', '#c4b397', '#6d988a', '#367182'] },
  wood: { variants: ['board', 'herringbone', 'laminate'], colors: ['#d8b688', '#f0d8b7', '#b18157', '#775341', '#503c33'] },
  brick: { variants: ['standard', 'facing', 'handmade', 'aged', 'smoked'], colors: ['#ad5641', '#c67750', '#a16c54', '#564540', '#eeeae2', '#8a827e'] },
  stone: { variants: ['marble', 'rough'], colors: ['#e8e5df', '#c8bcac', '#989c98', '#424247'] },
  concrete: { variants: ['smooth'], colors: ['#a4a39f', '#dddcd6', '#bebdbc', '#939393', '#69696a'] },
  metal: { variants: ['brushed'], colors: ['#a3adb5', '#c6a05d', '#292b2e'] },
  carpet: { variants: ['short-pile'], colors: ['#9c8979', '#cfb794', '#aea2a6', '#778997', '#586c60'] },
} as const;

export type BuiltInMaterial = keyof typeof FINISH_MATERIALS;
export type FinishMaterial = BuiltInMaterial | 'image';

const FIRST: Partial<Record<FinishRole, BuiltInMaterial[]>> = {
  floor: ['wood', 'tile', 'stone', 'carpet'],
  reveal: ['paint', 'plaster', 'tile', 'brick'],
  frame: ['paint', 'wood', 'metal'],
  leaf: ['paint', 'wood', 'metal'],
  sill: ['paint', 'wood', 'metal'],
};
const IMAGE_ROLES: FinishRole[] = ['wall', 'floor', 'leaf', 'column', 'sill', 'reveal'];

export function materialsFor(role: FinishRole): readonly FinishMaterial[] {
  const materials: FinishMaterial[] = [...new Set([...(FIRST[role] ?? ['paint', 'wallpaper', 'plaster']),
    ...Object.keys(FINISH_MATERIALS) as BuiltInMaterial[]])];
  if (IMAGE_ROLES.includes(role)) materials.push('image');
  return materials;
}

export const TILE_SIZES = [[10, 10], [20, 20], [30, 60], [60, 60], [60, 120]] as const;

// Apply on explicit pattern changes. Stored dimensions and bond take precedence on load.
export function tilePattern(variant: string): Pick<SurfaceFinish, 'cell_cm' | 'layout'> {
  return variant === 'subway'
    ? { cell_cm: [20, 10], layout: 'half' }
    : { cell_cm: [30, 30], layout: 'grid' };
}

const ACCEPTS_PREVIOUS_COLOR = new Set<FinishMaterial>(['paint', 'plaster', 'wallpaper', 'tile', 'metal', 'carpet']);
const ALWAYS_MATTE = new Set<FinishMaterial>(['brick', 'concrete', 'carpet']);

export function canSetGloss(finish: Pick<SurfaceFinish, 'material' | 'variant'>): boolean {
  return !ALWAYS_MATTE.has(finish.material as FinishMaterial)
    && !(finish.material === 'stone' && finish.variant === 'rough');
}

export function defaultFinish(material: FinishMaterial, previousColor?: string): SurfaceFinish {
  const entry = material === 'image' ? undefined : FINISH_MATERIALS[material];
  const gloss = material === 'stone' || material === 'tile' ? 'gloss'
    : material === 'wood' || material === 'metal' ? 'satin' : 'matte';
  const base: SurfaceFinish = { material, ...(entry && { variant: entry.variants[0] }),
    color: ACCEPTS_PREVIOUS_COLOR.has(material) && previousColor ? previousColor : entry?.colors[0] ?? '#e8e4de',
    gloss };
  if (material === 'tile') return { ...base, ...tilePattern('square'), joint: { mm: 2, color: '#d0d0cc' } };
  if (material === 'brick') return { ...base, cell_cm: [...brickCm], layout: 'half', joint: { mm: 9, color: '#d8cabc' } };
  if (material === 'image') return { ...base, cell_cm: [60, 60], layout: 'grid', joint: { mm: 0 } };
  return base;
}

export function resolveFinish(value?: SurfaceFinish): (SurfaceFinish & { material: FinishMaterial; color: string }) | undefined {
  if (!value) return undefined;
  const { material } = value;
  if (material === 'image') {
    if (!value.image) return undefined;
  } else {
    if (!Object.prototype.hasOwnProperty.call(FINISH_MATERIALS, material)) return undefined;
    const variants: readonly string[] = FINISH_MATERIALS[material as BuiltInMaterial].variants;
    if (value.variant && !variants.includes(value.variant)) return undefined;
  }
  const defaults = defaultFinish(material as FinishMaterial);
  if (material === 'tile' && value.variant === 'subway') Object.assign(defaults, tilePattern(value.variant));
  return { ...defaults, ...value, ...(material==='brick' ? {cell_cm:brickCm,layout:'half' as const} : {}), material: material as FinishMaterial, color: value.color ?? defaults.color! };
}

/** Repeating canvas tile dimensions in centimetres, shared by preview and rendering. */
export function finishRepeat(finish: SurfaceFinish): readonly [number, number] {
  if(finish.material==='brick'&&sampleFor(finish))return brickPeriod(finish);
  const dimensions = finishCellDimensions(finish);
  if (dimensions) {
    const [width, height] = dimensions;
    if (finish.variant === 'hexagon') return [width, Math.sqrt(3) * width];
    return [width * 2, height * 2];
  }
  const scale = finish.scale ?? 1;
  const period=sampleFor(finish)?.cm;
  if(period)return [period*scale,period*scale];
  switch (finish.material) {
    case 'wood': return finish.variant === 'herringbone' ? [100 * scale, 100 * scale] : [180 * scale, 80 * scale];
    case 'wallpaper': return [52 * scale, 52 * scale];
    case 'plaster': return [65 * scale, 65 * scale];
    case 'metal': return [60 * scale, 60 * scale];
    case 'carpet': return [45 * scale, 45 * scale];
    default: return [110 * scale, 110 * scale];
  }
}
