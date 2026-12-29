import { roomTempRangeOf, type SpacePalette, type FillColorEntry, type RoomTempRange, type SpaceDisplay } from './logic';
import type { SpaceDeviceBatteryMode } from './device-battery-settings';
import type { ZeroWallStyle } from './types';
import type { SignalVisibilityMode } from './signal-visibility';
import { DEFAULT_NAME_COLOR, DEFAULT_WALL_FILL } from './room-appearance';
import type { OpeningHeightDefaultKey } from './opening-height-defaults';
import type { SceneHeightDraftInput } from './editors/scene-height-input';
import type { DecorAsset } from './decor-assets';
import type { BackgroundSlot, BackgroundImages, SpaceBackgroundChoice } from './space-background';

export type SpacePlanSource = 'file' | 'draw';

export interface SpaceCopyDraft {
  title: string;
  furniture: boolean;
  decor: boolean;
  devices: boolean;
  busy: boolean;
  token: number;
}

export interface SpaceDialogState {
  mode: 'edit' | 'create';
  spaceId?: string;
  title: string;
  /** Required-title message for a new space; never persisted. */
  titleErrorRevealed?: boolean;
  planUrl: string | null;
  planFile: { ext: string; blob: Blob; aspect: number; name: string } | null;
  /** Server-side plan picker state; asset files are never inferred garbage. */
  pickSaved?: boolean;
  saved?: Array<{
    name: string; url: string; size: number; modified: number; used_by: string[];
  }> | null;
  savedBusy?: boolean;
  savedAspect?: number;
  source: SpacePlanSource;
  showBorders: boolean;
  showNames: boolean;
  zeroWallStyle: ZeroWallStyle;
  displayTouched: boolean;
  hideDecor: boolean;
  hideOpenings: boolean;
  roomColor: string;
  roomOpacity: number;
  nameColor: FillColorEntry;
  wallFill: FillColorEntry;
  lowerWalls3d?: SpaceDisplay['lowerWalls3d'];
  transparentWalls3d: boolean;
  deviceShadows3d: boolean;
  timeLighting3d: boolean;
  constantLight3d: import('./plan-3d-sky').ConstantLight3d;
  wallSectionHeight?: number;
  wallSectionHeightInput?: string;
  wallSectionHeightInvalid?: boolean;
  roomLabelHeightCm?: number;
  roomLabelHeightInput?: SceneHeightDraftInput;
  doorHeightDefault?: number;
  windowSillDefault?: number;
  windowHeightDefault?: number;
  openingDefaultsInput?: Partial<Record<OpeningHeightDefaultKey, { text: string; badInput: boolean }>>;
  openingAccent3d?: FillColorEntry;
  bgColor: string | null;
  bgMode: SpaceBackgroundChoice;
  /** Older plans could choose the base behind images independently. */
  bgImageBase?: 'static' | 'daynight';
  backgroundCopyFrom?: string;
  backgroundCopyResult?: 'copied' | 'same';
  backgroundImages?: BackgroundImages;
  backgroundUploads?: Partial<Record<BackgroundSlot, File>>;
  backgroundPicker?: { slot: BackgroundSlot; assets?: DecorAsset[]; failed?: boolean };
  northDeg: number | null;
  /** Ephemeral text shown by the custom-north input; never persisted. */
  northDegInput?: string;
  northBadInput?: boolean;
  sunRays: boolean;
  sunRayOrigin: import('./sun').SunRayOrigin;
  moon: boolean;
  glowRadiusCm: number;
  glowRadiusInput?: string;
  lightingCopyFrom?: string;
  lightingCopyResult?: 'copied' | 'same';
  lightColors: SpacePalette;
  fillMode: 'none' | 'lqi' | 'light' | 'temp' | 'custom';
  customFill: FillColorEntry | null;
  glowEnabled: boolean;
  tempMin: number;
  tempMax: number;
  /** Ephemeral text shown by required temperature inputs; never persisted. */
  tempMinInput?: string;
  tempMaxInput?: string;
  showLqiMode: SignalVisibilityMode;
  cardFontScale: number;
  cardNameScale: number;
  cardLabelScale: number;
  deviceBatteryMode: SpaceDeviceBatteryMode;
  labelTemp: boolean;
  labelHum: boolean;
  labelCo2: boolean;
  labelLqi: boolean;
  labelLight: boolean;
  deleteBlockers?: number;
  copy?: SpaceCopyDraft;
  busy: boolean;
}

export interface SpaceDisplayDraft {
  source: SpacePlanSource;
  showBorders: boolean;
  showNames: boolean;
  /** Ephemeral create-dialog guard; never persisted in the House Plan config. */
  displayTouched: boolean;
}

/**
 * A current empty space is still a complete wall-model document.  In
 * particular, model v8+ forbids using an absent catalogue to mean "no walls":
 * absence means an outdated/partial writer, while an empty array is the
 * canonical empty catalogue.
 */
export function createEmptySpaceConfig(id: string, title: string, modelVersion = 10): Record<string, unknown> {
  return {
    id,
    title,
    coordinate_version: 1, cell_cm: 1,
    plan_url: null,
    view_box: [0, 0, 1, 1],
    rooms: [],
    wall_segments: [],
    ...(modelVersion >= 11 ? { plan_graph: { version: 1, nodes: [], edges: [], rooms: [], dependencies: [] },
      walls: [], partitions: [] } : {}),
    settings: { room_color: '#55606c', room_opacity: 0.55,
      name_color: { ...DEFAULT_NAME_COLOR }, wall_fill: { ...DEFAULT_WALL_FILL },
      fill_mode: 'custom', custom_fill: { c: '#607d8b', a: 0 } },
  };
}

/** Source-specific visible defaults for a fresh create/onboarding step. */
export function initialSpaceDisplayDraft(source: SpacePlanSource = 'file'): SpaceDisplayDraft {
  const visible = source === 'draw';
  return {
    source,
    showBorders: visible,
    showNames: visible,
    displayTouched: false,
  };
}

/**
 * Project source defaults only while the owner has not changed either display
 * switch. Once touched, the pair is one user choice and must survive switches.
 */
export function switchSpacePlanSource<T extends SpaceDisplayDraft>(
  draft: T,
  source: SpacePlanSource,
): T {
  if (draft.displayTouched) return { ...draft, source };
  const visible = source === 'draw';
  return { ...draft, source, showBorders: visible, showNames: visible };
}

/** Changing either switch protects the complete pair from source projection. */
export function touchSpaceDisplay<T extends SpaceDisplayDraft>(
  draft: T,
  field: 'showBorders' | 'showNames',
  value: boolean,
): T {
  return { ...draft, [field]: value, displayTouched: true };
}

/** Numeric dialog fields consume the complete value; decimal comma is valid. */
export function strictNumber(value: string): number | null {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
}

export interface RoomTempThresholdDraft {
  valid: boolean;
  min: number | null;
  max: number | null;
}

/** Parse room threshold inputs without conflating an empty field with zero. */
export function roomTempThresholdDraft(
  rawMin: string,
  rawMax: string,
): RoomTempThresholdDraft {
  const parse = (raw: string): { valid: boolean; value: number | null } => {
    if (String(raw ?? '').trim() === '') return { valid: true, value: null };
    const value = strictNumber(raw);
    return { valid: value !== null, value };
  };
  const lower = parse(rawMin);
  const upper = parse(rawMax);
  if (!lower.valid || !upper.valid) {
    return { valid: false, min: lower.value, max: upper.value };
  }
  if (lower.value !== null && upper.value !== null && lower.value > upper.value) {
    return { valid: true, min: upper.value, max: lower.value };
  }
  return { valid: true, min: lower.value, max: upper.value };
}

/** Resolve saved or pending room bounds through the same production inheritance rule. */
export function roomTempRangeFromDraft(
  spaceMin: number,
  spaceMax: number,
  room: { settings?: { temp_min?: unknown; temp_max?: unknown } | null },
  rawMin: string,
  rawMax: string,
  useDraft: boolean,
): RoomTempRange {
  const draft = roomTempThresholdDraft(rawMin, rawMax);
  const source = useDraft && draft.valid
    ? { settings: { ...(room.settings || {}), temp_min: draft.min, temp_max: draft.max } }
    : room;
  return roomTempRangeOf(spaceMin, spaceMax, source);
}

export function roomTempThresholdInputValues(
  settings: { temp_min?: unknown; temp_max?: unknown } | null | undefined,
): [string, string] {
  const value = (value: unknown): string =>
    typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
  return [value(settings?.temp_min), value(settings?.temp_max)];
}

/** Mutate a dialog-owned settings draft; false means the inputs must not be saved. */
export function applyRoomTempThresholdDraft(
  settings: Record<string, unknown>,
  rawMin: string,
  rawMax: string,
): boolean {
  const draft = roomTempThresholdDraft(rawMin, rawMax);
  if (!draft.valid) return false;
  if (draft.min === null) delete settings.temp_min;
  else settings.temp_min = draft.min;
  if (draft.max === null) delete settings.temp_max;
  else settings.temp_max = draft.max;
  return true;
}
