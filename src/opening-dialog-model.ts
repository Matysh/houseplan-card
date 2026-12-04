/** Detached opening dialog; nested Done never writes the parent configuration. */
import type { OpeningCfg, OpeningFeatures, OpeningHost, OpeningLeaf, WindowOpeningFeatures } from './types';
import { materializeWindowFeatures, usesWindowSections, windowOpeningFeatures } from './opening-features';
import { isSectionWidth, windowLeafLayout } from './window-leaf-layout';
import { spaceOpeningHeightDefault } from './opening-height-defaults';
import { OPENING_HEIGHT_BOUNDS, OPENING_SILL_BOUNDS, sceneHeightDraftInvalid, type SceneHeightDraftInput } from './editors/scene-height-input';

export type OpeningVerticalField = 'height_cm' | 'sill_height_cm';
export const openingVerticalFields = (type: OpeningCfg['type']): readonly OpeningVerticalField[] =>
  type === 'window' ? ['height_cm', 'sill_height_cm'] : type === 'door' ? ['height_cm'] : [];
export const hasOpeningSpanHeight = (type: OpeningCfg['type']): boolean =>
  type === 'passage' || type === 'gate';

export function openingDialogVerticalFields(
  type: OpeningCfg['type'], supportsSpanHeight: boolean,
): readonly OpeningVerticalField[] {
  return supportsSpanHeight && hasOpeningSpanHeight(type) ? ['height_cm'] : openingVerticalFields(type);
}

export const openingHeightBounds = (field: OpeningVerticalField) => field === 'sill_height_cm' ? OPENING_SILL_BOUNDS : OPENING_HEIGHT_BOUNDS;
export const openingHeightDefault = spaceOpeningHeightDefault;

export interface OpeningDialogDraft {
  id?: string;
  type: OpeningCfg['type'];
  lengthCm: number;
  height_cm?: number;
  sill_height_cm?: number;
  fixedSpanHeight?: boolean;
  heightInput?: Partial<Record<OpeningVerticalField, SceneHeightDraftInput>>;
  lengthTouched?: boolean;
  contact: string;
  lock: string;
  contactOpen?: boolean;
  contactFilter?: string;
  lockOpen?: boolean;
  lockFilter?: string;
  invert: boolean;
  lightTransparent?: boolean;
  swingPosition?: OpeningCfg['swing_position'];
  flipH: boolean;
  flipV: boolean;
  host?: OpeningHost;
  x: number; y: number; angle: number;
  openingFeatures?: OpeningFeatures;
  featuresTouched?: boolean;
  editingLeaf?: { id: string; value: OpeningLeaf; dirty: boolean; widthBadInput?: boolean };
}

export function openingHeightDraftInvalid(draft: OpeningDialogDraft, field: OpeningVerticalField, imperial: boolean): boolean {
  if (hasOpeningSpanHeight(draft.type)) {
    if (!draft.fixedSpanHeight) return false;
    if (draft.height_cm === undefined) return true;
  }
  return sceneHeightDraftInvalid(draft.heightInput?.[field], imperial, openingHeightBounds(field));
}

export function openingDraftObject(draft: OpeningDialogDraft): OpeningCfg {
  const explicitWindow = draft.type === 'window' && draft.openingFeatures && 'leaves' in draft.openingFeatures;
  return { id: draft.id || 'preview', type: draft.type, x: draft.x, y: draft.y, angle: draft.angle,
    length: draft.lengthCm,
    ...(draft.openingFeatures ? { opening_features: structuredClone(draft.openingFeatures) } : {}),
    ...(!explicitWindow ? { contact: draft.contact || null, invert: draft.invert,
      flip_h: draft.flipH, flip_v: draft.flipV } : {}),
  };
}

export function draftWindowFeatures(draft: OpeningDialogDraft): WindowOpeningFeatures {
  const opening = openingDraftObject(draft);
  let serial = 0;
  const current = windowOpeningFeatures(opening);
  return structuredClone(current || materializeWindowFeatures(opening, () => `initial-${serial++}`).opening_features) as WindowOpeningFeatures;
}

export function acceptOpeningLeafDraft(draft: OpeningDialogDraft): OpeningDialogDraft {
  const editing = draft.editingLeaf;
  const result = { ...draft, editingLeaf: undefined };
  if (!editing?.dirty) return result;
  const features = draftWindowFeatures(draft);
  const index = features.leaves.findIndex(leaf => leaf.id === editing.id);
  if (index < 0) return result; // Retired draft cannot resurrect a removed leaf.
  features.leaves[index] = structuredClone(editing.value);
  if (usesWindowSections(editing.value)) features.version = 2;
  return { ...result, openingFeatures: features, featuresTouched: true };
}

export function openingLeafDraftInvalid(d: OpeningDialogDraft): boolean {
  const editing = d.editingLeaf;
  return !!editing && (!!editing.widthBadInput
    || editing.value.width_cm !== undefined && !isSectionWidth(editing.value.width_cm)
    || !!editing.value.door && editing.value.hinge !== 'start' && editing.value.hinge !== 'end');
}
export function openingWidthDraftInvalid(d: OpeningDialogDraft): boolean {
  if (d.type !== 'window') return false;
  const existing = windowOpeningFeatures(openingDraftObject(d));
  if (d.openingFeatures && !existing) return true;
  return !windowLeafLayout((existing ?? draftWindowFeatures(d)).leaves, d.lengthCm).valid;
}
