export type VacTrailMode = 'never' | 'cleaning' | 'always';

export function isVacTrailMode(value: unknown): value is VacTrailMode {
  return value === 'never' || value === 'cleaning' || value === 'always';
}

/** The stored mode, or the default for an omitted or unknown one. */
export function vacTrailMode(input: { trail_mode?: unknown } | null | undefined): VacTrailMode {
  const mode = input?.trail_mode;
  return isVacTrailMode(mode) ? mode : 'cleaning';
}
