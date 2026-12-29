/**
 * The catalog lamps' only foothold in the initial View graph (#1778): which
 * devices a space shows as a model and one page-wide load of two lazy chunks.
 * Heights, light, drawing and input live there. A plan with no lamp that was
 * ever linked loads neither.
 */
import { lazyChunk, ledStripsByMarker, type LazySlot } from './led-strip-gate';
import type { DecorFurniture, DecorShape } from './editors/decor/types';
import type { SpaceModel } from './types';

type LightRuntime = typeof import('./light-model-runtime');
type LightEditorModule = typeof import('./light-model-editor');

const runtimeSlot: LazySlot<LightRuntime> = { module: null, loading: null };
const editorSlot: LazySlot<LightEditorModule> = { module: null, loading: null };

/** Active models of a space by marker id. A damaged pair of active forms keeps the strip, as older cards do. */
export function lightModelsByMarker(space: SpaceModel | null | undefined, decor: readonly DecorShape[] | null | undefined): Map<string, DecorFurniture> {
  const out = new Map<string, DecorFurniture>();
  let strips: ReturnType<typeof ledStripsByMarker> | undefined;
  for (const item of decor ?? []) {
    if (item.kind !== 'furniture' || !item.light?.active || out.has(item.light.marker)) continue;
    strips ??= ledStripsByMarker(space);
    if (!strips.has(item.light.marker)) out.set(item.light.marker, item);
  }
  return out;
}

/** Devices without an icon of their own to align with, space out or push away: strips and lamps. */
export function shapedMarkers(space: SpaceModel | null | undefined, decor: readonly DecorShape[] | null | undefined): { has(id: string): boolean } {
  const strips = ledStripsByMarker(space), lamps = lightModelsByMarker(space, decor);
  return { has: id => strips.has(id) || lamps.has(id) };
}

/** A form that is not chosen is not on the plan at all. */
export const lightModelHidden = (item: DecorShape): boolean => item.kind === 'furniture' && item.light?.active === false;

/** Linked now or before: only these lamps follow the height rules of the chunk. */
export const lightModelsPresent = (decor: readonly DecorShape[] | null | undefined): boolean =>
  !!decor?.some(item => item.kind === 'furniture' && (item.light || item.elevation_auto));

export function lightRuntime(entry: string, ready: () => void): LightRuntime | null {
  return lazyChunk(runtimeSlot, entry, ready, () => import('./light-model-runtime'),
    '__HOUSEPLAN_LIGHT_RETRY_ASSET__', module => module.LIGHT_RUNTIME_FINGERPRINT);
}

/** Dialog block, pickers and Devices-editor input: only on an explicit entry of an editor. */
export function lightEditorModule(entry: string, ready: () => void): LightEditorModule | null {
  return lazyChunk(editorSlot, entry, ready, () => import('./light-model-editor'),
    '__HOUSEPLAN_LIGHT_EDITOR_RETRY_ASSET__', module => module.LIGHT_EDITOR_FINGERPRINT);
}
