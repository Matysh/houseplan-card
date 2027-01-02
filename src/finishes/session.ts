import type { EditorScene, EditorSession, EditorSessionControls } from '../editor-session';
import { saveEditorSpace } from '../editor-space-save';
import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from '../houseplan-editor-runtime';
import { langOf } from '../i18n';
import { sceneWallSectionHeight } from '../iso-projection';
import { visibleFloorColor } from '../iso-materials';
import { RENDER_UNITS_PER_CM } from '../physical-coordinates';
import { STAIR_FINISHES, type Stair } from '../stairs';
import { CANONICAL_VIEW_BASIS } from '../view-coordinate-basis';
import { updateFinishes } from './draft';
import { PaintEditor, type PaintTarget } from './editor';
import { resolveSurfaceSelection, type PaintWorldHit, type SurfaceSelection } from './picking';
import { paintObjectTarget, paintTarget } from './targets';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_SIDE = 2048;

/** Card members Paint needs besides the common editor port. */
export interface PaintSessionHost extends HouseplanEditorHostPort {
  readonly _editorRuntime: HouseplanEditorRuntime | null;
  readonly _haSurfaceFinishApi: number | null;
  readonly _haFinishAppearanceRecovery: boolean;
  readonly _plan3dFailure?: { space: string } | null;
  readonly _plan3dHost?: { paintPick(x: number, y: number): PaintWorldHit | undefined | null } | null;
}

class PaintSession implements EditorSession {
  readonly editor: PaintEditor;
  readonly scene: EditorScene;
  /** Room outlines of the presented scene: a floor is picked by them. */
  rooms: Parameters<EditorScene['roomsRendered']>[0] = [];
  private paper = '';

  constructor(private readonly host: PaintSessionHost, controls: EditorSessionControls) {
    const runtime = host._editorRuntime!;
    const editor = this.editor = new PaintEditor({
      language: () => this.language,
      units: () => ({ factor: host._imperial ? 2.54 : 1, label: host._imperial ? 'in' : 'cm' }),
      baseline: () => {
        const scope = host._space;
        const space = host._serverCfg?.spaces.find(item => item.id === scope);
        return space && { scope, space: structuredClone(space), revision: host._cfgRev };
      },
      enabled: () => this.interactive,
      recovering: () => host._haFinishAppearanceRecovery,
      floorColor: id => {
        const room = this.rooms.find(room => room.id === id);
        return visibleFloorColor(room?.color, room?.opacity ?? 0, this.paper);
      },
      failure: () => host._plan3dFailure?.space === host._space ? 'WebGL' : undefined,
      selectTarget: selection => this.target(selection),
      save: (scope, revision, edits) => saveEditorSpace(host, runtime, {
        scope, revision, historyName: host._t('mode.paint'),
        owns: () => controls.current(scope) && this.interactive,
        change: space => ({ ...updateFinishes(space, edits), finish_appearance_version: 1 }),
      }),
      reload: () => host._reloadConfigOnly(true),
      images: () => host._decorAssetCatalog.map(image => ({ id: image.asset_id, label: image.name,
        url: host._display(image.url), width: image.width, height: image.height,
        allowed: image.bytes <= MAX_IMAGE_BYTES && Math.max(image.width, image.height) <= MAX_IMAGE_SIDE })),
      upload: file => runtime.uploadFinishImage(file),
      close: controls.close,
      undo: runtime._undoGeometry,
      redo: runtime._redoGeometry,
      history: () => ({ undo: host._geometryHistory.undoName ?? undefined, redo: host._geometryHistory.redoName ?? undefined }),
      changed: controls.changed,
    });
    this.scene = {
      display: { showBorders: true, showNames: false, hideDecor: false, hideOpenings: false,
        wallTransparency3d: 0, lowerWalls3d: undefined, glow: false },
      plainRooms: true,
      finish: (address, saved) => editor.visual(address, saved),
      opening: record => editor.openingVisual(record),
      object: (record, collection) => editor.objectVisual(record, collection),
      world: (space, reducedMotion) => ({
        paintPick: true,
        paintSources: {
          walls: [...(space.wall_segments ?? []).map(wall => ({ ...wall, finishKind: 'wall' as const })),
            ...space.partitions.map(wall => ({ ...wall, finishKind: 'partition' as const }))],
          columns: space.wall_columns ?? [], graph: space.plan_graph,
        },
        paintSelection: editor.outline(reducedMotion),
      }),
      roomsRendered: (rooms, paper) => { this.rooms = rooms; this.paper = paper; },
    };
  }

  get interactive(): boolean { return this.host._haSurfaceFinishApi === 2; }

  private get language() { return langOf(this.host._presentation, this.host._config?.language); }

  private target(selection: SurfaceSelection): PaintTarget {
    const host = this.host;
    if (selection.kind === 'object') {
      if (selection.id.startsWith('stair:')) {
        const id = selection.id.slice('stair:'.length);
        const stair = (host._curSpaceCfg?.stairs as Stair[] | undefined)?.find(item => item.id === id);
        if (stair) return paintObjectTarget(selection, 'stairs', id, Object.entries(STAIR_FINISHES)
          .filter(([key]) => (stair.kind !== 'spiral' || key !== 'stair.riser') &&
            ((stair.railing && stair.railing !== 'none') || key !== 'stair.posts' && key !== 'stair.handrail'))
          .map(([key, color]) => ({ key, color })));
      }
      const shape = host._decorList.find(item => item.id === selection.id);
      if (shape?.kind === 'furniture') {
        const item = host._furnitureCatalog.variant(shape);
        return paintObjectTarget(selection, 'decor', selection.id, item?.finishes ?? [],
          item?.name?.[this.language === 'ru' ? 'ru' : 'en']);
      }
    }
    const space = host._spaceModel();
    return space ? paintTarget(space, host._openingsR, selection, RENDER_UNITS_PER_CM) : { selection, sections: [] };
  }

  opened(): void {
    if (this.host.planHost.capabilities.decorAssets) void this.host._editorRuntime?.loadFinishImages();
  }

  hit(event: MouseEvent): SurfaceSelection | undefined {
    const hit = this.host._plan3dHost?.paintPick(event.clientX, event.clientY), space = this.host._spaceModel();
    if (!hit || !space) return undefined;
    // Column tops, lintels and joined corners all belong to the same horizontal cut.
    if (hit.kind === 'wall' && Math.abs(hit.normal[1]) > .9)
      return { kind: 'wallCut', id: 'all' };
    const sectionHeight = sceneWallSectionHeight(CANONICAL_VIEW_BASIS, this.host._curSpaceCfg);
    return resolveSurfaceSelection(hit, space, this.rooms, RENDER_UNITS_PER_CM, this.host._openingsR, sectionHeight);
  }

  beforeLeave(next: () => void): void { this.editor.beforeLeave(next); }
  reset(): void { this.editor.abandon(); }
  panel(compact: boolean) { return this.editor.render(compact); }
  ownsEscape(): boolean { return this.editor.ownsEscape(); }

  dialog() { return this.editor.surfaceDialog(this.host._presentation); }
  escape(): void { this.editor.escape(); }
  history(direction: 'undo' | 'redo'): void { this.editor.stepHistory(direction); }
  hover(target?: unknown): void { this.editor.hover(target as SurfaceSelection | undefined); }
  pick(target: unknown): void { this.editor.pick(target as SurfaceSelection | undefined); }
}

export function create(host: PaintSessionHost, controls: EditorSessionControls): EditorSession {
  return new PaintSession(host, controls);
}
