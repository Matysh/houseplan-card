import type { DecorBoxBase, DecorFurniture, DecorShape } from './editors/decor/types';
import { GRID_PITCH, GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';
import { FURNITURE_HEIGHT_SCALE, furnitureParts, tvCabinetSurfaceCm } from './iso-lab-furniture';
import { workstationParts } from './iso-lab-workstation';
import { tvCabinet, tvOnCabinet } from './tv-mount';

export const FURNITURE_NOMINAL_CM_SCALE = FURNITURE_HEIGHT_SCALE * GRID_VISUAL_REFERENCE_CELL_CM / GRID_PITCH;
const valid = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= 10000;

/** The defaults describe the existing rendered volume, including hanging furniture. */
export function furnitureVerticalSize(
  shape: Pick<DecorFurniture, 'symbol' | 'workstation' | 'height_cm' | 'elevation_cm'>,
  nominal?: { height: number; elevation: number },
) {
  const base = furnitureParts(shape.symbol) ?? [];
  const parts = shape.workstation ? workstationParts(shape, base, furnitureParts('computer') ?? []) : base;
  const bottom = parts.length ? Math.min(...parts.map(p => p.bottom)) : 0;
  const top = parts.length ? Math.max(...parts.map(p => p.top)) : 100;
  return {
    bottom, top,
    height: valid(shape.height_cm, .1) ? shape.height_cm : (nominal?.height ?? top - bottom) * FURNITURE_NOMINAL_CM_SCALE,
    elevation: valid(shape.elevation_cm, 0) ? shape.elevation_cm : (nominal?.elevation ?? bottom) * FURNITURE_NOMINAL_CM_SCALE,
  };
}

type RenderedFurnitureSize = (shape: DecorFurniture) => { height: number; elevation: number } | undefined;

export function decorVerticalSize(shape: DecorShape, dimensions?: RenderedFurnitureSize) {
  if (shape.kind === 'model3d') return { height: shape.height_cm, elevation: shape.elevation_cm };
  return shape.kind === 'furniture' ? dimensions?.(shape) ?? furnitureVerticalSize(shape) : null;
}

function supportTop(shape: DecorShape, items: readonly DecorShape[], dimensions?: RenderedFurnitureSize): number | undefined {
  const size = decorVerticalSize(shape, dimensions);
  if (!size) return;
  const lift = shape.kind === 'furniture' && shape.elevation_cm == null && tvCabinet(items, shape)
    ? tvCabinetSurfaceCm() * FURNITURE_NOMINAL_CM_SCALE : 0;
  const top = Math.round((size.elevation + size.height + lift) * 1000) / 1000;
  if (valid(top, 0)) return top;
}

/** An explicit one-shot height assignment; it creates no dependency on the support. */
export function placeDecorOnSupport(
  shape: DecorShape, support: DecorShape, items: readonly DecorShape[] = [], dimensions?: RenderedFurnitureSize,
): DecorShape {
  if (shape.id === support.id) return shape;
  const elevation = supportTop(support, items, dimensions);
  if (elevation === undefined) return shape;
  if (shape.kind === 'model3d' && shape.elevation_cm !== elevation) {
    return { ...shape, elevation_cm: elevation };
  }
  if (shape.kind === 'furniture' && shape.elevation_cm !== elevation) {
    return { ...shape, elevation_cm: elevation };
  }
  return shape;
}

function supportBox(shape: DecorShape, items: readonly DecorShape[]): DecorBoxBase | undefined {
  const cabinet = shape.kind === 'furniture' ? tvCabinet(items, shape) : undefined;
  const box = cabinet && shape.kind === 'furniture' ? tvOnCabinet(shape, cabinet) : shape;
  if (!('w' in box) || ![box.x, box.y, box.w, box.h, box.angle ?? 0].every(Number.isFinite)
      || box.w <= 0 || box.h <= 0) return;
  return box;
}

/** Offer objects underneath the selected centre, respecting the support's rotation. */
export function decorSupports(
  items: readonly DecorShape[], selected: DecorShape, width: number, depth: number, dimensions?: RenderedFurnitureSize,
) {
  if (!Number.isFinite(width) || !Number.isFinite(depth) || width <= 0 || depth <= 0
      || !decorVerticalSize(selected, dimensions)) return [];
  const selection = supportBox(selected, items);
  if (!selection) return [];
  const cx = (selection.x + selection.w / 2) * width, cy = (selection.y + selection.h / 2) * depth;
  return items.filter(item => {
    if (item.id === selected.id || supportTop(item, items, dimensions) === undefined) return false;
    const box = supportBox(item, items);
    if (!box) return false;
    const angle = -(box.angle ?? 0) * Math.PI / 180;
    const dx = cx - (box.x + box.w / 2) * width, dy = cy - (box.y + box.h / 2) * depth;
    const x = .5 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / (box.w * width);
    const y = .5 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / (box.h * depth);
    if (x < 0 || x > 1 || y < 0 || y > 1) return false;
    // The missing quadrant of an L-shaped desk is not a support surface.
    if (item.kind === 'furniture' && item.symbol === 'desk_corner'
      && (item.flip_v ? 1 - y : y) > .41 && (item.flip_h ? 1 - x : x) > .43) return false;
    return true;
  });
}
