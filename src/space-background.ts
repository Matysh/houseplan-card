import { DECOR_ASSET_ID_RE } from './content-asset-id';
import { resolveDayCycle, type DayCyclePhase, type DayCycleState } from './sun';

export const BACKGROUND_PHASES = ['day', 'dusk', 'night', 'dawn'] as const;
export const BACKGROUND_SLOTS = ['all', ...BACKGROUND_PHASES] as const;
export type BackgroundSlot = typeof BACKGROUND_SLOTS[number];
export type BackgroundMode = 'off' | 'single' | 'phases';
export type SpaceBackground = { mode: BackgroundMode } & Partial<Record<BackgroundSlot, string>>;

export function spaceBackgroundOf(value: unknown): SpaceBackground {
  const raw = value as Partial<SpaceBackground> | undefined;
  const result: SpaceBackground = { mode: raw?.mode === 'phases' || raw?.mode === 'single' ? raw.mode : 'off' };
  for (const slot of BACKGROUND_SLOTS) {
    const id = raw?.[slot];
    if (typeof id === 'string' && DECOR_ASSET_ID_RE.test(id)) result[slot] = id;
  }
  return result;
}

export function backgroundAssetId(background: SpaceBackground, phase: DayCyclePhase | undefined): string | undefined {
  if (background.mode === 'single') return background.all;
  if (background.mode === 'phases' && phase) return background[phase];
  return undefined;
}

/** Keep the same sun layers while a configured day scrolls through blank slots. */
export function hasActiveBackground(background: SpaceBackground): boolean {
  return background.mode === 'single' ? !!background.all
    : background.mode === 'phases' && BACKGROUND_PHASES.some(phase => !!background[phase]);
}

export function backgroundClock(
  existing: [DayCycleState | null, string], background: SpaceBackground,
  hass: Parameters<typeof resolveDayCycle>[0], now: Date | number,
): [DayCycleState | null, string] {
  if (existing[0] || background.mode !== 'phases') return existing;
  const state = resolveDayCycle(hass, now);
  return [state, 'background:' + state.phase];
}
