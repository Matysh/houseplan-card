import { GRID_N } from './canvas-constants';
import type { DecorFurniture } from './editors/decor/types';

export const TV_DIAGONALS = [24, 27, 32, 40, 43, 48, 50, 55, 60, 65, 75, 77, 83, 85, 98, 100] as const;
export const isTelevision = (shape: {symbol: string}) => shape.symbol === 'tv' || shape.symbol === 'tv_wall';
// Authored stock TV: 120 cm body, 119.175 cm display, 0.4 cm top/bottom bezel.
// The freestanding version adds 12 cm below the panel for its support.
const BODY_WIDTH = 120, SCREEN_WIDTH = 119.1752553, SCREEN_HEIGHT = 68.2;
export function tvHeightCm(symbol: string, widthCm: number): number {
  return widthCm * SCREEN_WIDTH / BODY_WIDTH * 9 / 16 * (symbol === 'tv' ? 81 : 69) / SCREEN_HEIGHT;
}
export function tvDiagonalInches(widthCm: number): number {
  return widthCm * SCREEN_WIDTH / BODY_WIDTH * Math.hypot(16, 9) / 16 / 2.54;
}
export const tvWidthCm = (inches: number): number =>
  inches * 2.54 * 16 / Math.hypot(16, 9) * BODY_WIDTH / SCREEN_WIDTH;
export function tvDiagonalChoices(widthCm: number, current: (inches: number) => string) {
  const inches = tvDiagonalInches(widthCm);
  const preset = TV_DIAGONALS.find(size => Math.abs(size - inches) < .05);
  return {
    value: preset === undefined ? 'current' : String(preset),
    options: [...(preset === undefined ? [{ value: 'current', label: current(Math.round(inches * 10) / 10) }] : []),
      ...TV_DIAGONALS.map(size => ({ value: String(size), label: `${size}″` }))],
  };
}
export function resizeTv(shape: DecorFurniture, diagonal: number, cellCm: number): DecorFurniture | null {
  if (!isTelevision(shape) || !Number.isFinite(diagonal) || diagonal < 10 || diagonal > 150
      || !Number.isFinite(cellCm) || cellCm <= 0) return null;
  const widthCm = tvWidthCm(diagonal);
  const w = widthCm / (GRID_N * cellCm);
  // Keep the plan centre (also the centre of rotation/mirroring) and mount depth.
  return {...shape, x: shape.x + (shape.w - w) / 2, w};
}
