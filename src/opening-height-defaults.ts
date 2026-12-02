/** Space defaults apply only when an opening has no individual height. */
export const OPENING_HEIGHT_DEFAULTS = {
  doorHeightDefault: { setting: 'door_height_default_cm', fallback: 128.8, min: 1 },
  windowSillDefault: { setting: 'window_sill_default_cm', fallback: 53.2, min: 0 },
  windowHeightDefault: { setting: 'window_height_default_cm', fallback: 86.8, min: 1 },
} as const;
export type OpeningHeightDefaultKey = keyof typeof OPENING_HEIGHT_DEFAULTS;

export function spaceOpeningHeightDefault(type: string, field: 'height_cm' | 'sill_height_cm', settings?: Record<string, unknown>): number {
  const key = field === 'sill_height_cm' ? 'windowSillDefault'
    : type === 'window' ? 'windowHeightDefault' : 'doorHeightDefault';
  const spec = OPENING_HEIGHT_DEFAULTS[key];
  const value = settings?.[spec.setting];
  return typeof value === 'number' && value >= spec.min && value <= 600 ? value : spec.fallback;
}
