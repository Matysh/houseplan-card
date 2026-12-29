/** Saved finishes, with an open editor's draft on top, as input of the 3D scene. */
import type { EditorScene } from '../editor-session';
import type { Plan3dWorldInput } from '../plan-3d-world';
import { columnFinishOf, type OpeningPart, type SurfaceFinish, type WallFace } from '../surface-finish';
import type { OpeningCfg, PartitionCfg, SpaceModel, WallSegmentEntry } from '../types';

type FinishImage = { id: string; url: string; width: number; height: number };
export type FinishImageOf = (finish: SurfaceFinish | undefined) => FinishImage | undefined;

const FACES: readonly WallFace[] = ['left', 'right', 'top', 'start', 'end'];
const PARTS: readonly OpeningPart[] = ['frame', 'reveal', 'sill', 'leaf_a', 'leaf_b'];

const draftParts = <K extends string>(keys: readonly K[], value: (key: K) => SurfaceFinish | undefined) => {
  const result = keys.flatMap(key => {
    const finish = value(key);
    return finish ? [[key, finish] as const] : [];
  });
  return result.length ? Object.fromEntries(result) : undefined;
};

export function architectureFinishScene(space: SpaceModel, openings: readonly OpeningCfg[], imageOf: FinishImageOf,
  draft?: EditorScene): Plan3dWorldInput['architectureFinish'] {
  const wallFinish = <T extends WallSegmentEntry | PartitionCfg>(wall: T, kind: 'wall' | 'partition') => ({
    ...wall, finishKind: kind,
    ...(draft && { finish: draftParts(FACES, face =>
      draft.finish({ kind: 'wall', edge: { kind, id: wall.id }, face }, wall.finish?.[face])) }),
  });
  const allWalls = [...(space.wall_segments ?? []).map(wall => wallFinish(wall, 'wall')),
    ...(space.partitions ?? []).map(wall => wallFinish(wall, 'partition'))];
  const walls = allWalls.filter(wall => !!wall.finish);
  const columns = (space.wall_columns ?? []).flatMap(column => {
    const saved = columnFinishOf(column.finish);
    const finish = draft ? draft.finish({ kind: 'column', id: column.id }, saved) : saved;
    return finish ? [finish === column.finish ? column : { ...column, finish }] : [];
  });
  const coated = openings.map(opening => draft ? { ...opening, finish: draftParts(PARTS, part =>
    draft.finish({ kind: 'opening', id: opening.id, part }, opening.finish?.[part])) } : opening)
    .filter(opening => !!opening.finish);
  if (!walls.length && !columns.length && !coated.length) return undefined;

  const images = new Map<string, FinishImage>();
  const addImage = (finish: SurfaceFinish | undefined) => {
    const image = imageOf(finish);
    if (image) images.set(image.id, image);
  };
  for (const owner of [...walls, ...coated]) Object.values(owner.finish ?? {}).forEach(addImage);
  for (const column of columns) addImage(columnFinishOf(column.finish));
  const fitted = walls.some(wall => Object.values(wall.finish ?? {}).some(style =>
    style.image?.fit && style.image.fit !== 'tile'));
  return { scope: space.id, walls, columns, openings: coated, images: [...images.values()],
    ...(walls.length && { allWalls }), ...(fitted && { graph: space.plan_graph }) };
}
