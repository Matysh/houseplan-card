const moved = ['bg_mode', 'bg_color', 'north_deg', 'sun_rays', 'sun_ray_origin', 'moon', 'glow_radius_cm'] as const;
const palette = ['glow_light', 'light_on', 'light_off', 'light_none'] as const;

const settingsObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

/** View can be opened before migration succeeds, or in a host without HA storage.
 * A migrated space never inherits retired installation overrides, including
 * when a user made a deliberate reset to an omitted value. */
export function lightingSpaceOf(local: unknown, general?: unknown): Record<string, unknown> {
  const space = settingsObject(local);
  if (space.plan_lighting_version === 1) return space;
  const inherited = settingsObject(general);
  const result = { ...space };
  for (const key of moved) if (result[key] == null) result[key] = inherited[key];
  const colors = { ...settingsObject(space.fill_colors) };
  const fallback = settingsObject(inherited.fill_colors);
  for (const key of palette) if (colors[key] == null && fallback[key] != null) colors[key] = fallback[key];
  result.fill_colors = colors;
  result.bg_mode ??= 'static';
  return result;
}

/** New spaces use the chosen product defaults; an old space with an omitted
 * key is read through the compatibility path instead. */
export const NEW_SPACE_LIGHTING = { plan_lighting_version: 1, bg_mode: 'daynight', moon: true } as const;
