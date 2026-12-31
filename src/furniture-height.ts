import type { DecorFurniture } from './editors/decor/types';
import { GRID_PITCH, GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';
import { FURNITURE_HEIGHT_SCALE, furnitureParts } from './iso-lab-furniture';
import { workstationParts } from './iso-lab-workstation';

export const FURNITURE_NOMINAL_CM_SCALE = FURNITURE_HEIGHT_SCALE * GRID_VISUAL_REFERENCE_CELL_CM / GRID_PITCH;
const valid = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= 10000;

export const ceilingLampElevation = (sectionHeightCm: number, heightCm: number): number =>
  Math.max(0, sectionHeightCm - heightCm);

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
