import { DEFAULT_DEVICE_BASE_SIZE } from './device-marker-geometry';
import { GRID_IMPERIAL_CELL_CM } from './grid-scale';
import { isoWallSectionHeightCm } from './iso-projection';
import { strictNumber } from './space-dialog';

export const ICON_DEPTH_RATIO = .24;
export const LED_DEPTH_RATIO = .075;
const REFERENCE_DIAMETER_CM = DEFAULT_DEVICE_BASE_SIZE / 100 * 1200;
export const MARKER_BODY_HEIGHT_CM = REFERENCE_DIAMETER_CM * ICON_DEPTH_RATIO;
export const LED_BODY_HEIGHT_CM = REFERENCE_DIAMETER_CM * LED_DEPTH_RATIO;

export interface MarkerHeightDraft {
  heightText?: string;
  originalHeightCm?: number | null;
  heightTouched?: boolean;
  heightBadInput?: boolean;
}

export function markerHeightLimitCm(strip = false, space?: { settings?: Record<string, unknown> }): number {
  const wallHeight = isoWallSectionHeightCm(space);
  return Math.max(0, wallHeight - (strip ? LED_BODY_HEIGHT_CM : MARKER_BODY_HEIGHT_CM));
}

function storedHeight(value: unknown, maxCm: number): number | null {
  const roundoff = Number.EPSILON * 8 * Math.max(1, maxCm);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= maxCm + roundoff ? value : null;
}

function enteredHeight(value: string, imperial: boolean, maxCm: number): number | null {
  const n = strictNumber(value);
  const cm = n == null ? null : storedHeight(n * (imperial ? GRID_IMPERIAL_CELL_CM : 1), maxCm);
  return cm == null ? null : Math.min(maxCm, cm);
}

export function markerHeightDraftText(draft: MarkerHeightDraft, imperial: boolean): string {
  if (draft.heightTouched) return draft.heightText ?? '';
  if (draft.originalHeightCm == null) return '';
  return String(draft.originalHeightCm / (imperial ? GRID_IMPERIAL_CELL_CM : 1));
}

export function markerHeightDraftValid(draft: MarkerHeightDraft, imperial: boolean, maxCm: number): boolean {
  if (!draft.heightTouched) return true;
  const raw = draft.heightText?.trim() ?? '';
  return !draft.heightBadInput && (!raw || enteredHeight(raw, imperial, maxCm) != null);
}

export function markerHeightFields(draft: MarkerHeightDraft, imperial: boolean, maxCm: number): { height_cm?: number } {
  const height = draft.heightTouched
    ? enteredHeight(draft.heightText ?? '', imperial, maxCm)
    : draft.originalHeightCm;
  return height == null ? {} : { height_cm: height };
}

// A point lamp's mounting height is measured from the floor. Auto follows
// the visible section, including a saved height above a temporarily lower cut.
export function lampEmissionHeight(value: unknown, sceneUnitsPerCm: number, sectionHeight: number): number {
  const marker = markerHeightGeometry(value, sceneUnitsPerCm, sectionHeight, 0);
  return marker.level === 'auto' ? sectionHeight : Math.max(0, marker.top - marker.thickness);
}

export function markerHeightGeometry(
  value: unknown, sceneUnitsPerCm: number, automaticTop: number, diameter: number, strip = false,
): { top: number; thickness: number; level: string } {
  const bodyHeight = Math.min(automaticTop / sceneUnitsPerCm, strip ? LED_BODY_HEIGHT_CM : MARKER_BODY_HEIGHT_CM);
  const height = storedHeight(value, Math.max(0, automaticTop / sceneUnitsPerCm - bodyHeight));
  if (height == null) {
    return { top: automaticTop, thickness: Math.min(automaticTop, diameter * (strip ? LED_DEPTH_RATIO : ICON_DEPTH_RATIO)), level: 'auto' };
  }
  return { top: (height + bodyHeight) * sceneUnitsPerCm, thickness: bodyHeight * sceneUnitsPerCm, level: String(height) };
}
