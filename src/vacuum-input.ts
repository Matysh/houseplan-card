export type VacTrailMode = 'never' | 'cleaning' | 'always';

export function isVacTrailMode(value: unknown): value is VacTrailMode {
  return value === 'never' || value === 'cleaning' || value === 'always';
}

/** Read a stored vacuum mode. Explicit current mode wins, old false means never. */
export function vacTrailMode(input: { trail?: unknown; trail_mode?: unknown } | null | undefined): VacTrailMode {
  const mode = input?.trail_mode;
  return isVacTrailMode(mode) ? mode : input?.trail === false ? 'never' : 'cleaning';
}
