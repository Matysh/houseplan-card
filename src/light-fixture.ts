/** #1795 research prototype: a catalog lamp as an appearance of a device. */
import type { DecorFurniture, DecorShape } from './editors/decor/types';
import { furnitureStackSize, supportTopFor } from './furniture-stacking';
import type { LightSurface } from './plan-3d-light-field';
import type { SpaceModel } from './types';

export type ModelPoint = readonly [x: number, y: number, z: number];
/** Optional manifest field. Metres in the space of the GLB. */
export interface CatalogLight {
  mount: { at: 'ceiling' | 'wall' | 'floor' | 'table' | 'desk'; point: ModelPoint };
  source: ModelPoint;
  emitters?: readonly { center: ModelPoint; half_u?: ModelPoint; half_v?: ModelPoint }[];
  axis?: ModelPoint;
  beam_deg?: number;
  glow: readonly string[];
}
export interface FixtureLink { marker: string; active: boolean }
export interface FixtureBox {
  x: number; y: number; w: number; h: number; angle?: number; flip_h?: boolean; flip_v?: boolean;
  height_cm: number; elevation_cm: number;
}
export interface ModelBounds { min: readonly number[]; size: readonly number[] }

/** The same transform as LabModelWorld.present, for one point or a free vector. */
export function modelToPlan(box: FixtureBox, bounds: ModelBounds, width: number, depth: number, unit: number) {
  const { min, size } = bounds, turn = (box.angle ?? 0) * Math.PI / 180;
  const cos = Math.cos(turn), sin = Math.sin(turn);
  const sx = box.w * width / size[0] * (box.flip_h ? -1 : 1), sz = box.h * depth / size[2] * (box.flip_v ? -1 : 1);
  const sy = box.height_cm * unit / size[1];
  const cx = (box.x + box.w / 2) * width, cz = (box.y + box.h / 2) * depth;
  const vector = ([x, y, z]: ModelPoint): [number, number, number] =>
    [x * sx * cos - z * sz * sin, y * sy, x * sx * sin + z * sz * cos];
  const point = ([x, y, z]: ModelPoint): [number, number, number] => {
    const [px, py, pz] = vector([x - min[0] - size[0] / 2, y - min[1], z - min[2] - size[2] / 2]);
    return [cx + px, box.elevation_cm * unit + py, cz + pz];
  };
  return { point, vector };
}

const NONE: ModelPoint = [0, 0, 0];
export function fixtureEmission(light: CatalogLight, place: ReturnType<typeof modelToPlan>) {
  const surfaces: LightSurface[] = (light.emitters?.length ? light.emitters : [{ center: light.source }])
    .map((part: { center: ModelPoint; half_u?: ModelPoint; half_v?: ModelPoint }) => ({ center: place.point(part.center),
      halfU: place.vector(part.half_u ?? NONE), halfV: place.vector(part.half_v ?? NONE) }));
  const axis = light.axis && place.vector(light.axis), length = axis ? Math.hypot(...axis) : 0;
  return { source: place.point(light.source), surfaces,
    beam: axis && length ? { axis: axis.map(v => v / length) as [number, number, number], degrees: light.beam_deg ?? 90 } : undefined };
}

/** Active, bound models of a space by marker id: the counterpart of ledStripsByMarker. */
export function fixturesByMarker(space: SpaceModel | null | undefined, decor: readonly { kind: string }[] | undefined): Map<string, DecorFurniture> {
  const out = new Map<string, DecorFurniture>();
  const strips = new Set((space?.led_strips ?? []).flatMap(s => s.active !== false && s.marker ? [s.marker] : []));
  for (const item of decor ?? []) {
    const link = (item as DecorFurniture).light;
    // One reader for every surface. A damaged pair keeps what older clients show.
    if (item.kind === 'furniture' && link?.active && !strips.has(link.marker) && !out.has(link.marker))
      out.set(link.marker, item as DecorFurniture);
  }
  return out;
}

interface LightItem { width: number; depth: number; height: number; elevation: number; model: string; light?: CatalogLight; surface_cm?: number }
interface LightCatalog {
  variant(shape: DecorFurniture): LightItem | undefined;
  renderedVerticalSize(shape: DecorFurniture): { height: number; elevation: number };
}
export interface LinkedSize { height: number; elevation: number; from: 'user' | 'own' | 'support' | 'floor'; support?: string }

/**
 * Rule 3.4 and 3.5 of #1778: real catalogue centimetres; the user's height, then the
 * model's own height, then whatever is underneath it.
 */
export function linkedSize(shape: DecorFurniture, items: readonly DecorShape[], catalog: LightCatalog,
  width: number, depth: number): LinkedSize | undefined {
  const entry = catalog.variant(shape);
  if (!entry) return;
  const height = shape.height_cm ?? entry.height;
  if (shape.elevation_cm != null) return { height, elevation: shape.elevation_cm, from: 'user' };
  if (entry.elevation > 0) return { height, elevation: entry.elevation, from: 'own' };
  // A lamp never carries another lamp, and a hidden form carries nothing.
  const support = supportTopFor(shape, items.filter(item => item.kind !== 'furniture' || !item.light), width, depth, candidate => {
    const size = furnitureStackSize(candidate, item => catalog.renderedVerticalSize(item));
    const seat = catalog.variant(candidate);
    if (!size || !seat) return size;
    if (seat.surface_cm) return { ...size, surfaceTop: size.elevation + seat.surface_cm * size.height / seat.height };
    return /^(chair|armchair|sofa|bench|pouf)/.test(candidate.symbol) ? null : size;
  });
  return support ? { height, elevation: support.top, from: 'support', support: support.id } : { height, elevation: 0, from: 'floor' };
}

export type LampAlert = 'alarm' | 'unavailable';
export type AlertLook = 'shimmer' | 'badge' | 'both';
/** Choices the UI Lab puts in front of the owner. Not product settings. */
export interface LightLab { alert: AlertLook; icon2d: boolean; alarms: string[]; still: boolean }
export const lightLab = (): LightLab =>
  ({ alert: 'both', icon2d: true, alarms: [], still: false, ...(globalThis as { __hpLightLab?: Partial<LightLab> }).__hpLightLab });
export const stillMotion = (): boolean => lightLab().still || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
