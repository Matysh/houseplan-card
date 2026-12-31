import type { DevItem } from './types';
import type { ProjectionViewFrame } from './projection-view-camera';
import { normalizeUnifiedWallTool } from './wall-tool-compat';

export const strictNumber = (value: string): number | null => {
  const text = String(value ?? '').trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
};

export type LruRead<V> = { hit: true; value: V } | { hit: false };
export const lruRead = <K, V>(cache: Map<K, V>, key: K): LruRead<V> => {
  if (!cache.has(key)) return { hit: false };
  const value = cache.get(key)!;
  cache.delete(key);
  cache.set(key, value);
  return { hit: true, value };
};
export const lruWrite = <K, V>(cache: Map<K, V>, key: K, value: V, limit: number): void => {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > limit) {
    const oldest = cache.keys().next().value as K | undefined;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
};

export type MarkupTool = 'select' | 'draw' | 'column' | 'merge' | 'split' | 'resize'
  | 'opening' | 'skylight' | 'stairs' | 'wallthick' | 'delroom';
export type DecorTool = 'select' | 'backdrop' | 'line' | 'rect' | 'ellipse' | 'text'
  | 'furniture' | 'image' | 'erase';

const MARKUP_TOOLS = new Set<MarkupTool>([
  'select', 'draw', 'column', 'merge', 'split', 'resize',
  'opening', 'skylight', 'stairs', 'wallthick', 'delroom',
]);

/** Warm viewport may contain a tool token written by an older bundle. */
export const normalizeMarkupTool = (value: unknown): MarkupTool => {
  value = normalizeUnifiedWallTool(value);
  // Opening placement also needs a session-only preset, which warm state omits.
  if (value === 'opening') return 'draw';
  return typeof value === 'string' && MARKUP_TOOLS.has(value as MarkupTool)
    ? value as MarkupTool : 'draw';
};

export type WarmViewport = {
  space: string;
  mode: 'view' | 'plan' | 'devices' | 'decor';
  objectAddress?: string;
  projection: 'flat' | 'iso';
  /** Volumetric floor versus hidden-borders Flat, even when projection is iso. */
  volumePlane?: boolean;
  /** Exact source bounds/basis of the locally remembered painted viewport. */
  frame?: ProjectionViewFrame;
  freeCamera?: import('./plan-3d-free-camera').FreeCameraState;
  activeLabsIso: boolean;
  logicalCenter: { x: number; y: number } | null;
  /** The whole plan is on screen, or a change of projection still owes it a fit. */
  fit?: 'shown' | 'owed';
  zoom: number;
  view: { x: number; y: number; w: number; h: number } | null;
  snap: { space: string; zoom: number; cx?: number; cy?: number } | null;
  tool: MarkupTool;
  decorTool: DecorTool;
  showHidden: boolean;
  showFar: boolean;
  selId: string | null;
  rszSel: string | null;
  decorSel: string | null;
};

export const expiredWarmViewport = (vp: WarmViewport | null): WarmViewport | null => {
  if (!vp || vp.mode === 'view') return vp;
  return {
    ...vp,
    mode: 'view',
    objectAddress: undefined,
    zoom: vp.snap?.space === vp.space ? vp.snap.zoom : vp.zoom,
    view: null,
    snap: null,
    tool: 'draw',
    decorTool: 'select',
    showHidden: false,
    selId: null,
    rszSel: null,
    decorSel: null,
  };
};

export type WarmDialogKind = 'space' | 'marker' | 'settings' | 'opening' | 'decorText'
  | 'decorShape' | 'backdrop' | 'rules' | 'room' | 'info' | 'openingInfo';
export type WarmDialog = {
  kind: WarmDialogKind;
  space: string;
  mode: string;
  data: any; // any-ok: pre-existing heterogeneous in-memory dialog drafts intentionally retain their runtime shapes
  /** Original dirty baseline for baseline-aware dialogs; never persisted outside this page. */
  baseline?: string;
};
export type WarmEntry = {
  /** Card header box height; hdrH also includes bounded HA chrome. */
  ownHdrH?: number;
  owner: number;
  path: string;
  place: WeakRef<Node> | null;
  idx: number;
  live: boolean;
  hdrH: number;
  stageH: number;
  vp: WarmViewport | null;
  frameFingerprint: string;
  /** Scope of the main HA panel's remembered 3D viewport, not of its next canvas. */
  planAuthority?: object;
  floorPreview?: { scope: string; floor: string; key: string; preview: import('./floor-cache-preview').FloorPreview };
  devices: readonly DevItem[] | null;
  dlg: WarmDialog | null;
  freed: number;
  evict: number;
};

export function warmCameraUnchanged(a: WarmViewport['view'], warm: Pick<WarmViewport, 'view'> | null): boolean {
  const b = warm?.view;
  return !!(a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);
}

export const warmBootKey = (config: unknown): string =>
  `${window.innerWidth}x${window.innerHeight}|${location.pathname}|${JSON.stringify(config ?? {})}`;

/** Select the warm slot most likely to represent the same DOM placement. */
export const warmMatch = (
  list: WarmEntry[], gen: number, place: Node | null, idx: number,
): { slot: WarmEntry | null; sure: boolean } => {
  const score = (slot: WarmEntry): number => {
    const same = !!place && slot.place?.deref() === place;
    if (same && slot.idx === idx) return 4;
    if (slot.live) return 0;
    return same ? 3 : 2;
  };
  let best: WarmEntry | null = null;
  let bestScore = 0;
  let ties = 0;
  let newest: WarmEntry | null = null;
  for (const slot of list) {
    if (slot.owner === gen) continue;
    newest = slot;
    const rank = score(slot);
    if (rank <= 0) continue;
    if (rank > bestScore) { best = slot; bestScore = rank; ties = 1; }
    else if (rank === bestScore) ties++;
  }
  if (!best || ties > 1) return { slot: best || newest, sure: false };
  return { slot: best, sure: true };
};
