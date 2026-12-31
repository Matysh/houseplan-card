/** #1778: where a catalog lamp stands and shines. Pure geometry; loaded with the lazy lamp chunks. */
import { ceilingLampElevation } from './furniture-height';
import type { DecorFurniture, DecorShape } from './editors/decor/types';
import { canonicalFurnitureId } from './furniture-id';
import { furnitureStackSize, isSeat, supportTopFor } from './furniture-stacking';
import type { LightSurface } from './plan-3d-light-field';

export type ModelPoint = readonly [x: number, y: number, z: number];
/** Optional manifest field. Metres in the space of the GLB: Y up, front +Z, origin under the base. */
export interface CatalogLight {
  mount: 'ceiling' | 'wall' | 'floor' | 'table';
  source: ModelPoint;
  /** At most one stretched surface: a device is one light source however many shades it has. */
  emitters?: readonly { center: ModelPoint; half_u: ModelPoint; half_v: ModelPoint }[];
  axis?: ModelPoint;
  beam_deg?: number;
  glow: readonly string[];
}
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
export interface FixtureEmission {
  source: [number, number, number];
  surfaces: LightSurface[];
  beam?: { axis: [number, number, number]; degrees: number };
}
export function fixtureEmission(light: CatalogLight, place: ReturnType<typeof modelToPlan>): FixtureEmission {
  const part = light.emitters?.[0] ?? { center: light.source, half_u: NONE, half_v: NONE };
  const axis = light.axis && place.vector(light.axis), length = axis ? Math.hypot(...axis) : 0;
  return { source: place.point(light.source),
    surfaces: [{ center: place.point(part.center), halfU: place.vector(part.half_u), halfV: place.vector(part.half_v) }],
    ...(axis && length ? { beam: { axis: axis.map(v => v / length) as [number, number, number], degrees: light.beam_deg! } } : {}) };
}

export interface LightItem {
  category: string; width: number; depth: number; height: number; elevation: number; model: string;
  light?: CatalogLight; surface_cm?: number;
}
export interface LightCatalog {
  variant(shape: DecorFurniture): LightItem | undefined;
  renderedVerticalSize(shape: DecorFurniture): { height: number; elevation: number };
}
export interface LampSize { height: number; elevation: number; from: 'user' | 'ceiling' | 'own' | 'support' | 'floor'; support?: string }

const SEAT_CATEGORIES = new Set(['chair', 'armchair', 'sofa', 'bench']);
/** Its `surface_cm` is the bench, but a lamp stands on the table between the benches. */
const TABLES_WITH_SEATS = new Set(['yard_picnic']);
/** Feet and plinths of floor furniture are lower than this; what hangs starts above it. */
const HANGS_CM = 10;

/** What a lamp without its own height stands on: never something that hangs, and never another lamp. */
function supportUnder(shape: DecorFurniture, items: readonly DecorShape[], catalog: LightCatalog, width: number, depth: number) {
  return supportTopFor(shape, items, width, depth, candidate => {
    const entry = catalog.variant(candidate);
    if (entry?.light || candidate.light) return null;
    const size = furnitureStackSize(candidate, item => catalog.renderedVerticalSize(item));
    if (!size || size.nominalElevation > HANGS_CM) return null;
    if (TABLES_WITH_SEATS.has(canonicalFurnitureId(candidate.symbol))) return size;
    // Garden seats have their own menu sections: the cushion height marks a seat in any category.
    if (!entry?.surface_cm && !isSeat(candidate.symbol) && !SEAT_CATEGORIES.has(entry?.category ?? '')) return size;
    // The full height of a seat is its back. An older catalog does not know the seat, so the lamp stays on the floor.
    return entry?.surface_cm ? { ...size, surfaceTop: size.elevation + entry.surface_cm * size.height / entry.height } : null;
  });
}

/**
 * Real catalog centimetres. Ceiling fixtures hang from the authored section.
 * Other fixtures keep their mounting height or follow the furniture beneath them.
 */
export function lampSize(shape: DecorFurniture, items: readonly DecorShape[], catalog: LightCatalog,
  width: number, depth: number, sectionHeightCm: number): LampSize | undefined {
  const entry = catalog.variant(shape);
  if (!entry) return;
  const height = shape.height_cm ?? entry.height;
  if (shape.elevation_cm != null) return { height, elevation: shape.elevation_cm, from: 'user' };
  if (entry.light?.mount === 'ceiling') return { height, elevation: ceilingLampElevation(sectionHeightCm, height), from: 'ceiling' };
  if (entry.elevation > 0) return { height, elevation: entry.elevation, from: 'own' };
  const support = supportUnder(shape, items, catalog, width, depth);
  return support ? { height, elevation: support.top, from: 'support', support: support.id } : { height, elevation: 0, from: 'floor' };
}

/**
 * The first link of an item that already stands on the plan. Only a height the
 * background editor wrote for its support goes: the lamp follows that support by itself.
 */
export function adoptLamp(shape: DecorFurniture, items: readonly DecorShape[], catalog: LightCatalog,
  width: number, depth: number): DecorFurniture {
  const entry = catalog.variant(shape);
  const next: DecorFurniture = { ...shape, elevation_auto: true, ...(shape.height_cm == null && entry ? { height_cm: entry.height } : {}) };
  if (shape.elevation_auto || shape.elevation_cm == null || !entry || entry.light?.mount === 'ceiling' || entry.elevation > 0) return next;
  const support = supportUnder(shape, items, catalog, width, depth);
  if (support && Math.abs(support.top - shape.elevation_cm) < .01) delete next.elevation_cm;
  return next;
}

export type LampAlert = 'alarm' | 'unavailable';
