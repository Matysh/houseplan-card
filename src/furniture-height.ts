import type { DecorFurniture, DecorShape } from './editors/decor/types';
import { GRID_PITCH, GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';
import { FURNITURE_HEIGHT_SCALE, furnitureParts } from './iso-lab-furniture';
import { workstationParts } from './iso-lab-workstation';

const legacyCm = FURNITURE_HEIGHT_SCALE * GRID_VISUAL_REFERENCE_CELL_CM / GRID_PITCH;
const valid = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= 10000;

/** The defaults describe the existing rendered volume, including hanging furniture. */
export function furnitureVerticalSize(shape: Pick<DecorFurniture, 'symbol' | 'workstation' | 'height_cm' | 'elevation_cm'>) {
  const base = furnitureParts(shape.symbol) ?? [];
  const parts = shape.workstation ? workstationParts(shape, base, furnitureParts('computer') ?? []) : base;
  const bottom = parts.length ? Math.min(...parts.map(p => p.bottom)) : 0;
  const top = parts.length ? Math.max(...parts.map(p => p.top)) : 100;
  return {
    bottom, top,
    height: valid(shape.height_cm, .1) ? shape.height_cm : (top - bottom) * legacyCm,
    elevation: valid(shape.elevation_cm, 0) ? shape.elevation_cm : bottom * legacyCm,
  };
}

export function decorVerticalSize(shape: DecorShape) {
  if (shape.labModel) return { height: shape.labModel.height_cm, elevation: shape.labModel.elevation_cm };
  return shape.kind === 'furniture' ? furnitureVerticalSize(shape) : null;
}

/** An explicit one-shot height assignment; it creates no dependency on the support. */
export function placeDecorOnSupport(shape: DecorShape, support: DecorShape): DecorShape {
  const size = decorVerticalSize(support);
  if (!size || shape.id === support.id) return shape;
  const elevation = Math.round((size.elevation + size.height) * 1000) / 1000;
  if (!valid(elevation, 0)) return shape;
  if (shape.labModel) return { ...shape, labModel: { ...shape.labModel, elevation_cm: elevation } };
  if (shape.kind === 'furniture') {
    const next = { ...shape, elevation_cm: elevation };
    delete next.tv_cabinet_id;
    return next;
  }
  return shape;
}

/** Offer objects underneath the selected centre, respecting the support's rotation. */
export function decorSupports(items: readonly DecorShape[], selected: DecorShape, width: number, depth: number) {
  if (!decorVerticalSize(selected) || !('w' in selected)) return [];
  const cx = (selected.x + selected.w / 2) * width, cy = (selected.y + selected.h / 2) * depth;
  return items.filter(item => {
    if (item.id === selected.id || !decorVerticalSize(item) || !('w' in item)) return false;
    const angle = -(item.angle ?? 0) * Math.PI / 180;
    const dx = cx - (item.x + item.w / 2) * width, dy = cy - (item.y + item.h / 2) * depth;
    const x = .5 + (dx * Math.cos(angle) - dy * Math.sin(angle)) / (item.w * width);
    const y = .5 + (dx * Math.sin(angle) + dy * Math.cos(angle)) / (item.h * depth);
    if (x < 0 || x > 1 || y < 0 || y > 1) return false;
    // The missing quadrant of an L-shaped desk is not a support surface.
    if (item.kind === 'furniture' && item.symbol === 'desk_corner'
      && (item.flip_v ? 1 - y : y) > .41 && (item.flip_h ? 1 - x : x) > .43) return false;
    return true;
  });
}
