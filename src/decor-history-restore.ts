import type { RoomCfg } from './types';
/** A presentation-only history step cannot rewrite or retire physical carriers. */
import type { SpaceGeometryState } from './geometry-history-state';
import type { ServerConfig } from './types';
import { contentFingerprint } from './visual-continuity';
import { WALL_SEGMENT_MODEL_VERSION } from './wall-segment-model';
import { canonicalizeConfigWrite } from './coordinate-canonicalization';

const withoutDecor = ({ decor: _decor, decorLineSession: _session, ...physical }: SpaceGeometryState) => physical;
const withoutPlan = ({ plan_transform: _plan, ...unchanged }: SpaceGeometryState) => unchanged;
const withoutStairs = ({ stairs: _stairs, ...unchanged }: SpaceGeometryState) => unchanged;
const withoutRoofs = ({ roof_windows: _roofs, ...unchanged }: SpaceGeometryState) => unchanged;
const guarded = (state: SpaceGeometryState) => state.nodeMove || state.wallChainSeedIds || state.roomReferences;
const withoutPresentation = ({ decor: _decor, decorLineSession: _session,
  stairs: _stairs, roof_windows: _roofs, plan_transform: _plan, ...physical }: SpaceGeometryState) => physical;
const planKeys = ['plan_x', 'plan_y', 'plan_scale', 'plan_scale_x', 'plan_scale_y', 'plan_angle', 'plan_opacity'] as const;

/** Presentation history owns no migration: its unchanged source may still be legacy. */
function restorableSpace(config: ServerConfig, before: SpaceGeometryState, target: SpaceGeometryState,
  legacyPresentation = false) {
  if (guarded(before) || guarded(target)) return;
  const version = config.model_version === undefined ? 0 : config.model_version;
  if (version !== WALL_SEGMENT_MODEL_VERSION && (!legacyPresentation || !Number.isInteger(version)
      || version < 0 || version > WALL_SEGMENT_MODEL_VERSION)) return;
  const space = config.spaces.find(item => item.id === target.spaceId);
  if (!space) return;
  // A mixed graph/legacy document is not a proven legacy presentation carrier.
  if (version < WALL_SEGMENT_MODEL_VERSION) {
    if (config.spaces.some(item => item.plan_graph)) return;
    return space;
  }
  if (config.spaces.some(item => !Array.isArray(item.wall_segments)
      || 'room_drafts' in item || 'open_spans' in item
      || item.rooms.some((room: RoomCfg) => 'open_to' in room || !Array.isArray(room.wall_ids)))) return;
  return space;
}

/** A first deferred save can round opening and column coordinates after recording a copy or reorder.
 * Only rebase a decor-only step when the complete live snapshot matches its exact written source. */
export function writtenDecorTarget(config: ServerConfig, live: SpaceGeometryState, source: SpaceGeometryState,
  target: SpaceGeometryState): SpaceGeometryState {
  if (!Array.isArray(source.decor) || !Array.isArray(target.decor) || guarded(source) || guarded(target)
      || source.decorLineSession || target.decorLineSession || source.spaceId !== live.spaceId
      || contentFingerprint(withoutDecor(source)) !== contentFingerprint(withoutDecor(target))
      || !restorableSpace(config, live, target)) return target;
  const normalize = (state: SpaceGeometryState) =>
    canonicalizeConfigWrite({ model_version: config.model_version, spaces: [state] }).spaces[0];
  if (contentFingerprint(normalize(source)) !== contentFingerprint(live)) return target;
  return { ...live, decor: normalize(target).decor };
}

/** False leaves the entire candidate untouched and selects the existing strict lane. */
export function restoreDecorOnlyHistory(config: ServerConfig, before: SpaceGeometryState, target: SpaceGeometryState): boolean {
  if (contentFingerprint(withoutDecor(before)) !== contentFingerprint(withoutDecor(target))) return false;
  const space = restorableSpace(config, before, target, true);
  if (!space) return false;
  if (Object.prototype.hasOwnProperty.call(target, 'decor') && !Array.isArray(target.decor)) return false;
  if (Object.prototype.hasOwnProperty.call(target, 'decor')) space.decor = structuredClone(target.decor);
  else delete space.decor;
  return true;
}

/** Nonphysical history retains physical record identities, including foreign floors. */
export function restoreNonPhysicalHistory(config: ServerConfig, before: SpaceGeometryState, target: SpaceGeometryState): boolean {
  if (contentFingerprint(withoutPresentation(before)) !== contentFingerprint(withoutPresentation(target))) return false;
  // #1269: like decor-only history, a strictly stairs-only step owns no wall
  // migration. Mixed presentation/physical steps retain the current-only lane.
  const stairsOnly = contentFingerprint(withoutStairs(before)) === contentFingerprint(withoutStairs(target));
  const roofOnly = contentFingerprint(withoutRoofs(before)) === contentFingerprint(withoutRoofs(target));
  // Backdrop-only Undo must preserve the wall model version; otherwise
  // Redo would have to replace the upgraded graph with an older snapshot.
  const planOnly = contentFingerprint(withoutPlan(before)) === contentFingerprint(withoutPlan(target));
  const space = restorableSpace(config, before, target, stairsOnly || roofOnly || planOnly);
  const collections = ['decor', 'stairs', 'roof_windows'] as const;
  if (!space || collections.some(key => Object.prototype.hasOwnProperty.call(target, key)
      && !Array.isArray(target[key]))) return false;
  const plan = target.plan_transform || {};
  if (typeof plan !== 'object' || Array.isArray(plan) || Object.keys(plan).some(key => !planKeys.some(known => known === key))) return false;
  if (Object.prototype.hasOwnProperty.call(target, 'decor')) space.decor = structuredClone(target.decor);
  else delete space.decor;
  if (Object.prototype.hasOwnProperty.call(target, 'stairs')) space.stairs = structuredClone(target.stairs);
  else delete space.stairs;
  if (target.roof_windows) space.roof_windows = structuredClone(target.roof_windows);
  // Older writers can omit the key, so a history deletion sends an explicit empty list.
  else if (space.roof_windows?.length) space.roof_windows = [];
  for (const key of planKeys) delete space[key];
  Object.assign(space, structuredClone(plan));
  return true;
}
