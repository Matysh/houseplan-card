import type { DecorFurniture, DecorShape } from './editors/decor/types';
import { canonicalFurnitureId } from './furniture-id';
import { FURNITURE_NOMINAL_CM_SCALE, furnitureVerticalSize } from './furniture-height';
import { furnitureParts, tvCabinetSurfaceCm } from './iso-lab-furniture';
import { tvCabinet, tvOnCabinet } from './tv-mount';

type Vertical = { height: number; elevation: number };
type StackSize = Vertical & { nominalElevation: number; surfaceTop?: number; lightFixture?: boolean };
type Candidate = Extract<DecorShape, { kind: 'model3d' | 'furniture' }>;
type Point = readonly [number, number];
type Box = { x: number; y: number; w: number; h: number; cos: number; sin: number; u: number; v: number };
type Dimensions = (shape: DecorFurniture) => StackSize | null;
type RenderedSize = (shape: DecorFurniture) => Vertical | null;
const SEATS = new Set(['armchair', 'armchair_office', 'bench_upholstered', 'pouf_round', 'chair', 'chair_bar',
  'sofa', 'sofa_corner_right', 'sofa_three_seat', 'winter_candy_bench']);
const EPS = .001;
// Feet and plinths can lift floor furniture slightly. Wall shelves are
// deliberately mountable surfaces when placing ordinary decor.
const HANGS_CM = 10;
const WALL_SHELVES = new Set(['shelf_wall']);
type SupportUse = 'placement' | 'lamp' | 'former';
export const isSeat = (symbol: string): boolean => SEATS.has(canonicalFurnitureId(symbol));

const isCandidate = (s: DecorShape): s is Candidate => s.kind === 'furniture' || s.kind === 'model3d';
const valid = (value: number, min: number) => Number.isFinite(value) && value >= min && value <= 10000;
const isCompositeComputer = (symbol: string) => canonicalFurnitureId(symbol) === 'computer';

/** Project the base tabletop through the actual equipped model's vertical scale. */
export function furnitureStackSize(shape: DecorFurniture, rendered: RenderedSize, catalogLight = false): StackSize | null {
  const actual = rendered(shape);
  const natural = rendered({ ...shape, height_cm: undefined, elevation_cm: undefined });
  if (!actual || !natural) return null;
  const symbol = canonicalFurnitureId(shape.symbol);
  const result: StackSize = { ...actual, nominalElevation: natural.elevation };
  if (shape.light || catalogLight) result.lightFixture = true;
  if (symbol === 'desk' || symbol === 'desk_corner') {
    const bare = rendered({ ...shape, workstation: undefined, height_cm: undefined, elevation_cm: undefined });
    if (!bare || !valid(natural.height, .1)) return null;
    result.surfaceTop = actual.elevation + (bare.elevation + bare.height - natural.elevation) * actual.height / natural.height;
  }
  return result;
}

function defaultDimensions(shape: DecorFurniture): StackSize | null {
  if (!furnitureParts(shape.symbol)?.length) return null;
  return furnitureStackSize(shape, item => furnitureVerticalSize(item));
}

function sizeOf(item: Candidate, dimensions: Dimensions): StackSize | null {
  return item.kind === 'model3d'
    ? { height: item.height_cm, elevation: item.elevation_cm, nominalElevation: 0 }
    : dimensions(item);
}

function frame(shape: Candidate, width: number, depth: number): Box | null {
  if (![shape.x, shape.y, shape.w, shape.h, shape.angle ?? 0].every(Number.isFinite) || shape.w <= 0 || shape.h <= 0)
    return null;
  const angle = (shape.angle ?? 0) * Math.PI / 180;
  return {
    x: (shape.x + shape.w / 2) * width, y: (shape.y + shape.h / 2) * depth,
    w: shape.w * width, h: shape.h * depth, cos: Math.cos(angle), sin: Math.sin(angle),
    u: shape.flip_h ? -1 : 1, v: shape.flip_v ? -1 : 1,
  };
}

const absolute = (box: Box, u: number, v: number): Point =>
  [box.x + u * box.w * box.cos - v * box.h * box.sin, box.y + u * box.w * box.sin + v * box.h * box.cos];
function local(box: Box, [x, y]: Point): Point {
  const dx = x - box.x, dy = y - box.y;
  return [.5 + box.u * (dx * box.cos + dy * box.sin) / box.w,
    .5 + box.v * (-dx * box.sin + dy * box.cos) / box.h];
}

function clip(points: readonly Point[], axis: 0 | 1, edge: number, direction: -1 | 1): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const da = (a[axis] - edge) * direction, db = (b[axis] - edge) * direction;
    if (da >= 0) result.push(a);
    if ((da >= 0) !== (db >= 0)) {
      const progress = da / (da - db);
      result.push([a[0] + (b[0] - a[0]) * progress, a[1] + (b[1] - a[1]) * progress]);
    }
  }
  return result;
}
const area = (points: readonly Point[]) => Math.abs(points.reduce((sum, p, i) => {
  const next = points[(i + 1) % points.length];
  return sum + p[0] * next[1] - next[0] * p[1];
}, 0)) / 2;

function covers(item: Box, support: Box, cutout: boolean): boolean {
  if (item.w * item.h > support.w * support.h) return false;
  const [u, v] = local(support, [item.x, item.y]);
  if (u < 0 || u > 1 || v < 0 || v > 1 || cutout && u > .43 && v > .41) return false;
  const polygon = [[-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([u, v]) =>
    local(support, absolute(item, u, v)));
  const contact = clip(clip(clip(clip(polygon, 0, 0, 1), 0, 1, -1), 1, 0, 1), 1, 1, -1);
  const covered = area(contact) - (cutout ? area(clip(clip(contact, 0, .43, 1), 1, .41, 1)) : 0);
  return covered >= .9 * area(polygon);
}

type Support = { id: string; top: number };
function supportFor(item: Candidate, items: readonly DecorShape[], width: number, depth: number,
  dimensions: Dimensions, floor: number, use: SupportUse): Support | undefined {
  const footprint = frame(item, width, depth);
  if (!footprint) return;
  let best: Support | undefined;
  for (const support of items) {
    if (support.id === item.id || !isCandidate(support)) continue;
    if (support.kind === 'furniture' && isCompositeComputer(support.symbol) && support.workstation !== 'tower') continue;
    const cabinet = support.kind === 'furniture' ? tvCabinet(items, support) : undefined;
    const base = cabinet && support.kind === 'furniture' ? tvOnCabinet(support, cabinet) : support;
    const outline = frame(base, width, depth);
    if (!outline || !covers(footprint, outline, base.kind === 'furniture' && base.symbol === 'desk_corner')) continue;
    const size = sizeOf(base, dimensions);
    if (!size) continue;
    const shelf = base.kind === 'furniture' && WALL_SHELVES.has(canonicalFurnitureId(base.symbol));
    const excluded = size.lightFixture || size.nominalElevation > HANGS_CM && (use === 'lamp' || !shelf);
    if (use === 'former' ? !excluded : excluded) continue;
    const lift = cabinet && base.kind === 'furniture' && base.elevation_cm == null
      ? tvCabinetSurfaceCm() * FURNITURE_NOMINAL_CM_SCALE : 0;
    const top = Math.round(((size.surfaceTop ?? size.elevation + size.height) + lift) * 1000) / 1000;
    if (use === 'former' && Math.abs(top - (item.elevation_cm ?? 0)) > EPS) continue;
    if (valid(top, 0) && top > floor + EPS && (!best || top > best.top)) best = { id: support.id, top };
  }
  return best;
}

/** #1778: the live support of a lamp with an automatic height. Recomputed on every read, never stored. */
export function supportTopFor(item: DecorFurniture, items: readonly DecorShape[], width: number, depth: number,
  dimensions: Dimensions): Support | undefined {
  return supportFor(item, items, width, depth, dimensions, 0, 'lamp');
}

/** One placement edit. No persistent support relation or movement on subsequent renders. */
export function raiseDecorOntoSupport<T extends DecorShape>(item: T, previous: DecorShape | undefined,
  items: readonly DecorShape[], width: number, depth: number, dimensions = defaultDimensions): T {
  if (!isCandidate(item) || !Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0) return item;
  if (item.kind === 'furniture') {
    // Such a lamp follows its support by itself; a stored height would pin it (#1778).
    if (item.elevation_auto) return item;
    const symbol = canonicalFurnitureId(item.symbol);
    if (isCompositeComputer(symbol) || symbol === 'computer_tower' || SEATS.has(symbol)
      || item.workstation || item.tv_cabinet_id) return item;
  }
  const size = sizeOf(item, dimensions);
  if (!size || !valid(size.elevation, 0) || size.nominalElevation > EPS) return item;
  // A move directly between supports uses the destination height even when
  // it is lower. Picking up an already airborne item from empty space still
  // won't snap it down to a surface underneath its current elevation.
  const previousItem = previous && isCandidate(previous) ? previous : undefined;
  const source = previousItem && supportFor(previousItem, items, width, depth, dimensions, 0, 'placement');
  // A plan made before suspended furniture was excluded can still store its
  // top as the item's height. Recognize it only as a past placement.
  const former = previousItem?.elevation_cm != null
    && supportFor(previousItem, items, width, depth, dimensions, 0, 'former');
  const liftedByFormer = former && (!source || former.top > source.top + EPS);
  const support = supportFor(item, items, width, depth, dimensions, source || liftedByFormer ? 0 : size.elevation, 'placement');
  if (!support || support.top === item.elevation_cm
    || !liftedByFormer && previous?.kind === item.kind && previous.elevation_cm != null && source?.id === support.id) return item;
  return { ...item, elevation_cm: support.top };
}
