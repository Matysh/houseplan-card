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

export type WallFace = 'left' | 'right' | 'top' | 'start' | 'end';
export type OpeningPart = 'frame' | 'sill' | 'leaf_a' | 'leaf_b' | 'reveal';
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
    const graph = space.plan_graph as { edges?: unknown } | undefined;
    for (const edge of records(graph?.edges)) addParts((edge.props as { finish?: unknown } | undefined)?.finish);
    for (const room of records(space.rooms)) addParts(room.finish);
    for (const opening of records(space.openings)) addParts(opening.finish);
    for (const column of records(space.wall_columns)) add(column.finish);
  }
  return [...ids];
}
