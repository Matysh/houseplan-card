/** Shared data projection: adding a room metric cannot diverge between the
 * editor, first-run onboarding and queued plan imports. These factories stay lazy. */
import { DEFAULT_CUSTOM_FILL, DEFAULT_ROOM_COLOR, DEFAULT_ROOM_OPACITY,
  DEFAULT_TEMP_MIN, DEFAULT_TEMP_MAX, customFillOf, spaceDisplayOf, stageBgOf, fillColorsOf } from '../logic';
import { initialSpaceDisplayDraft, type SpaceDialogState } from '../space-dialog';
import { spaceDeviceBatteryModeOf, writeSpaceDeviceBatterySetting } from '../device-battery-settings';
import { bgModeOf, northDegOf, sunRayOriginOf } from '../sun';
import { signalVisibilityModeOf, writeSpaceSignalVisibility, type SignalSpaceSettings } from '../signal-visibility';
import { zeroWallStyleOf } from '../zero-walls';
import { DEFAULT_NAME_COLOR, DEFAULT_WALL_FILL, spaceDraftAppearanceOf } from '../room-appearance';
import { OPENING_HEIGHT_DEFAULTS, type OpeningHeightDefaultKey } from '../opening-height-defaults';
import { roomLabelHeightOverrideCm } from '../iso-projection';
import { BACKGROUND_SLOTS, backgroundSettings, spaceBackgroundOf } from '../space-background';
import { lightingSpaceOf, NEW_SPACE_LIGHTING } from '../space-lighting-settings';

interface SavedSpace {
  id: string; title: string; plan_url?: string | null;
  settings?: Record<string, unknown>;
}

/** Read only the background, including legacy defaults. The copied IDs refer to
 * existing images, never to the source space or its unsaved file inputs. */
export function spaceBackgroundDraft(settings?: Record<string, unknown>, general?: unknown) {
  settings = lightingSpaceOf(settings ?? NEW_SPACE_LIGHTING, general);
  const { mode, ...backgroundImages } = spaceBackgroundOf(settings?.background_images);
  const localColor = stageBgOf(settings, { bgColor: null });
  const base = bgModeOf({}, settings);
  return {
    bgMode: mode === 'off' ? base : mode,
    // Keep an old explicit combination on unrelated saves and when copying a floor.
    bgImageBase: mode !== 'off' && base !== backgroundSettings(mode, backgroundImages).bg_mode ? base : undefined,
    bgColor: localColor || null,
    backgroundImages,
  };
}

export function copySpaceBackground(draft: SpaceDialogState, settings?: Record<string, unknown>, general?: unknown): SpaceDialogState {
  return {
    ...draft, ...spaceBackgroundDraft(settings, general),
    backgroundUploads: undefined, backgroundPicker: undefined,
  };
}

export function spaceLightingDraft(settings?: Record<string, unknown>) {
  settings ??= NEW_SPACE_LIGHTING;
  const north = northDegOf({}, settings);
  const preset = settings?.constant_light_3d;
  const constantLight3d: SpaceDialogState['constantLight3d'] =
    preset === 'night' || preset === 'twilight' ? preset : 'day';
  const radius = Number(settings?.glow_radius_cm);
  const { glow_light, light_on, light_off, light_none } = fillColorsOf({}, settings);
  return {
    northDeg: north, northDegInput: north === null ? '' : String(north),
    sunRays: settings?.sun_rays === true,
    sunRayOrigin: sunRayOriginOf(settings),
    moon: settings?.moon === true,
    timeLighting3d: settings?.time_lighting_3d !== false,
    constantLight3d,
    glowRadiusCm: Number.isFinite(radius) && radius > 0 ? radius : 300,
    lightColors: { glow_light, light_on, light_off, light_none },
  };
}

/** With no source this resets just lighting. Room fill colours belong to Appearance. */
export function copySpaceLighting(draft: SpaceDialogState, settings?: Record<string, unknown>): SpaceDialogState {
  const { lightColors, ...light } = spaceLightingDraft(settings);
  return {
    ...draft, ...light, northBadInput: undefined, glowRadiusInput: undefined,
    lightColors: { ...draft.lightColors, glow_light: lightColors.glow_light },
  };
}

export function newSpaceDialogDraft(title: string): SpaceDialogState {
  return {
    mode: 'create', title, planUrl: null, planFile: null,
    ...initialSpaceDisplayDraft('draw'), hideDecor: false, hideOpenings: false, zeroWallStyle: 'dashed',
    roomColor: DEFAULT_ROOM_COLOR, roomOpacity: DEFAULT_ROOM_OPACITY, fillMode: 'custom',
    nameColor: { ...DEFAULT_NAME_COLOR }, wallFill: { ...DEFAULT_WALL_FILL }, transparentWalls3d: false, deviceShadows3d: true, ...spaceLightingDraft(),
    customFill: { ...DEFAULT_CUSTOM_FILL, a: 0 }, glowEnabled: true, ...spaceBackgroundDraft(),
    tempMin: DEFAULT_TEMP_MIN, tempMax: DEFAULT_TEMP_MAX,
    tempMinInput: String(DEFAULT_TEMP_MIN), tempMaxInput: String(DEFAULT_TEMP_MAX),
    showLqiMode: 'inherit', cardFontScale: 1, cardNameScale: 1, cardLabelScale: 1, deviceBatteryMode: 'inherit',
    labelTemp: false, labelHum: false, labelCo2: false, labelLqi: false, labelLight: false,
    busy: false,
  };
}

export function savedSpaceDialogDraft(sp: SavedSpace, globalMode?: unknown, general?: unknown): SpaceDialogState {
  const disp = spaceDisplayOf(sp, general);
  const storedCustom = sp.settings?.custom_fill && typeof sp.settings.custom_fill === 'object'
    ? customFillOf(sp.settings.custom_fill) : null;
  return {
    mode: 'edit', spaceId: sp.id, title: sp.title, planUrl: sp.plan_url || null, planFile: null,
    source: sp.plan_url ? 'file' : 'draw', showBorders: disp.showBorders, showNames: disp.showNames,
    zeroWallStyle: zeroWallStyleOf(sp), displayTouched: true,
    hideDecor: disp.hideDecor, hideOpenings: disp.hideOpenings, roomColor: disp.color, roomOpacity: disp.opacity,
    nameColor: disp.nameColor, wallFill: disp.wallFill, transparentWalls3d: disp.transparentWalls3d, deviceShadows3d: disp.deviceShadows3d, lowerWalls3d: disp.lowerWalls3d,
    openingAccent3d: disp.openingAccent3d,
    ...spaceLightingDraft(lightingSpaceOf(sp.settings, general)),
    wallSectionHeight: typeof sp.settings?.wall_section_height_cm === 'number' ? sp.settings.wall_section_height_cm : undefined,
    roomLabelHeightCm: roomLabelHeightOverrideCm(sp.settings),
    ...Object.fromEntries(Object.entries(OPENING_HEIGHT_DEFAULTS).map(([key, spec]) =>
      [key, typeof sp.settings?.[spec.setting] === 'number' ? sp.settings[spec.setting] : undefined])),
    fillMode: disp.fill === 'none' ? 'custom' : disp.fill,
    customFill: disp.fill === 'none' ? { ...(storedCustom || DEFAULT_CUSTOM_FILL), a: 0 } : storedCustom,
    glowEnabled: disp.glow,
    ...spaceBackgroundDraft(sp.settings ?? {}, general ?? { bg_mode: globalMode }),
    tempMin: disp.tempMin, tempMax: disp.tempMax, tempMinInput: String(disp.tempMin), tempMaxInput: String(disp.tempMax),
    showLqiMode: signalVisibilityModeOf(sp.settings), cardFontScale: disp.cardFontScale,
    cardNameScale: disp.cardNameScale, cardLabelScale: disp.cardLabelScale, deviceBatteryMode: spaceDeviceBatteryModeOf(sp.settings),
    labelTemp: disp.labelTemp, labelHum: disp.labelHum, labelCo2: disp.labelCo2,
    labelLqi: disp.labelLqi, labelLight: disp.labelLight,
    busy: false,
  };
}

/** Preserve unknown saved fields; both space writers materialise the same flags. */
export function spaceDialogSettings(d: SpaceDialogState, previous?: Record<string, unknown>, general?: unknown): Record<string, unknown> {
  const appearance = spaceDraftAppearanceOf(d,{settings:previous},general);
  const background = backgroundSettings(d.bgMode, d.backgroundImages);
  const settings: Record<string, unknown> & SignalSpaceSettings & { show_device_battery_mode?: unknown } = {
    ...previous,
    plan_lighting_version: 1,
    show_borders: d.showBorders,
    show_names: d.showNames,
    hide_decor: d.hideDecor || undefined, hide_openings: !d.showBorders || undefined,
    room_color: d.roomColor, room_opacity: d.roomOpacity, bg_color: d.bgColor || undefined,
    name_color: { ...((previous?.name_color as Record<string, unknown> | undefined) || {}), ...appearance.nameColor },
    wall_fill: { ...((previous?.wall_fill as Record<string, unknown> | undefined) || {}), ...appearance.wallFill },
    ...(d.openingAccent3d ? { opening_accent_3d: {
      ...(previous?.opening_accent_3d as Record<string, unknown> | undefined),
      ...d.openingAccent3d,
    } } : {}),
    bg_mode: background.background_images.mode === 'off' ? background.bg_mode : d.bgImageBase ?? background.bg_mode,
    north_deg: d.northDeg ?? undefined, sun_rays: d.sunRays,
    sun_ray_origin: d.sunRayOrigin, moon: d.moon, glow_radius_cm: d.glowRadiusCm,
    fill_colors: { ...((previous?.fill_colors as object) || {}), ...d.lightColors },
    fill_mode: d.fillMode, custom_fill: d.customFill || undefined, glow_enabled: d.glowEnabled,
    temp_min: Number.isFinite(d.tempMin) ? Math.min(d.tempMin, d.tempMax) : DEFAULT_TEMP_MIN,
    temp_max: Number.isFinite(d.tempMax) ? Math.max(d.tempMin, d.tempMax) : DEFAULT_TEMP_MAX,
    card_name_scale: d.cardNameScale, card_label_scale: d.cardLabelScale,
    label_temp: d.labelTemp, label_hum: d.labelHum, label_co2: d.labelCo2,
    label_lqi: d.labelLqi, label_light: d.labelLight,
  };
  if (background.background_images.mode !== 'off' || BACKGROUND_SLOTS.some(slot => background.background_images[slot])) {
    settings.background_images = background.background_images;
  } else delete settings.background_images;
  if (d.wallSectionHeight !== undefined) settings.wall_section_height_cm = d.wallSectionHeight;
  else delete settings.wall_section_height_cm;
  if (d.roomLabelHeightCm !== undefined) settings.room_label_height_cm = d.roomLabelHeightCm;
  else delete settings.room_label_height_cm;
  for (const [key, spec] of Object.entries(OPENING_HEIGHT_DEFAULTS)) {
    const value = d[key as OpeningHeightDefaultKey];
    if (value !== undefined) settings[spec.setting] = value;
    else delete settings[spec.setting];
  }
  if (d.lowerWalls3d) settings.lower_walls_3d = d.lowerWalls3d;
  else delete settings.lower_walls_3d;
  if (d.timeLighting3d === false) settings.time_lighting_3d = false;
  else delete settings.time_lighting_3d;
  if (d.constantLight3d === 'night' || d.constantLight3d === 'twilight') settings.constant_light_3d = d.constantLight3d;
  else delete settings.constant_light_3d;
  if (d.transparentWalls3d) settings.transparent_walls_3d = true;
  else delete settings.transparent_walls_3d;
  if (d.deviceShadows3d === false) settings.device_shadows_3d = false;
  else delete settings.device_shadows_3d;
  writeSpaceDeviceBatterySetting(settings, d.deviceBatteryMode);
  return writeSpaceSignalVisibility(settings, d.showLqiMode);
}
