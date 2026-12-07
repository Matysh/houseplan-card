import type { StairRailing } from './stairs';

export const railingSides = ['left', 'right', 'both', 'none'] as const;

export function isRailingSide(value: unknown): value is StairRailing {
  return railingSides.some((side) => side === value);
}

export function railSide(side: StairRailing, reflected: boolean): StairRailing {
  if (!reflected) return side;
  return side === 'left' ? 'right' : side === 'right' ? 'left' : side;
}
