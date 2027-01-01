import type { OpeningCfg } from './types';

/** Stored appearance of an architectural surface. Sizes and offsets use centimetres. */
export interface SurfaceFinish {
  material: string;
  variant?: string;
  color?: string;
  gloss?: 'matte' | 'satin' | 'gloss';
  cell_cm?: [number, number];
  scale?: number;
  layout?: 'grid' | 'half';
  joint?: { mm?: number; color?: string };
  angle?: number;
  offset_cm?: [number, number];
  image?: { asset_id: string; fit?: 'tile' | 'cover' | 'contain' | 'stretch' };
}

/** Width and height of a material repeat, in physical centimetres. */
export function finishCellDimensions(finish?: SurfaceFinish): [number, number] | undefined {
  return finish?.cell_cm;
}

/** Imported columns could carry a text finish before Paint used this field. */
export function columnFinishOf(value?: SurfaceFinish | string): SurfaceFinish | undefined {
  return typeof value === 'string' ? undefined : value;
}

export type WallFace = 'left' | 'right' | 'top' | 'start' | 'end';
export type OpeningPart = 'frame' | 'sill' | 'leaf_a' | 'leaf_b' | 'leaf_edge' | 'reveal';
export type WallFinish = Partial<Record<WallFace, SurfaceFinish>>;
export type OpeningFinish = Partial<Record<OpeningPart, SurfaceFinish>>;

export function reverseOpeningFinish(finish: OpeningFinish): OpeningFinish {
  const { leaf_a, leaf_b, ...parts } = finish;
  return { ...parts, ...(leaf_b ? { leaf_a: leaf_b } : {}), ...(leaf_a ? { leaf_b: leaf_a } : {}) };
}

/** Traverse only canonical finish owners so projected walls never duplicate image requests. */
export function finishAssetIds(config: { spaces?: readonly Record<string, unknown>[] } | null): string[] {
  const ids = new Set<string>();
  const records = (value: unknown): readonly Record<string, unknown>[] =>
    Array.isArray(value) ? value.filter(row => row && typeof row === 'object') : [];
  const add = (value: unknown) => {
    const finish = value as SurfaceFinish | undefined;
    if (finish?.image && /^[a-f0-9]{64}$/.test(finish.image.asset_id)) ids.add(finish.image.asset_id);
  };
  const addParts = (value: unknown) => {
    if (value && typeof value === 'object') Object.values(value).forEach(add);
  };
  for (const space of config?.spaces ?? []) {
    add(space.wall_cut_finish);
    const graph = space.plan_graph as { edges?: unknown } | undefined;
    for (const edge of records(graph?.edges)) addParts((edge.props as { finish?: unknown } | undefined)?.finish);
    for (const room of records(space.rooms)) addParts(room.finish);
    for (const opening of records(space.openings)) {
      addParts(opening.finish);
      addParts(opening.legacy_leaf_edge_3d);
    }
    for (const column of records(space.wall_columns)) add(column.finish);
  }
  return [...ids];
}

export function retainOpeningFinish(opening: OpeningCfg): void {
  if (opening.type !== 'door' || !opening.light_transparent) delete opening.legacy_leaf_edge_3d;
  if (opening.type === 'passage') delete opening.legacy_tint_3d;
  if (!opening.finish) return;
  const { frame, sill, leaf_a, leaf_b, leaf_edge, reveal } = opening.finish;
  const window = opening.type === 'window';
  const leaves = opening.opening_features && 'leaves' in opening.opening_features ? opening.opening_features.leaves : [];
  const hasLeaf = opening.type === 'door' || opening.type === 'gate' || window && leaves.some(leaf => leaf.door);
  const finish: OpeningFinish = {
    ...(reveal ? { reveal } : {}),
    ...(opening.type !== 'passage' && frame ? { frame } : {}),
    ...(window && sill ? { sill } : {}),
    ...(hasLeaf && leaf_a ? { leaf_a } : {}),
    ...(hasLeaf && leaf_b ? { leaf_b } : {}),
    ...(hasLeaf && leaf_edge ? { leaf_edge } : {}),
  };
  if (Object.keys(finish).length) opening.finish = finish;
  else delete opening.finish;
}
