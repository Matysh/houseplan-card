import type { DecorTool } from '../../card-runtime';
import type { DecorStyle, DecorShape } from '../../editors/decor/types';
import type { DecorBox, SnapGeometry } from '../../editors/decor/geometry';
import { DEFAULT_DECOR_STYLE } from '../../editors/decor/geometry';
import type { SpaceGeometryState } from '../../geometry-history-state';
import type { DecorSelectionPress } from '../../editors/decor/group-press';
import type { PropertiesDecorMove } from '../../editors/properties/editor';
import type { DecorShapeDialog, FurniturePaletteSelection } from '../../decor-image-editor';
import type { DecorAsset } from '../../decor-assets';
import type { FurniturePlacementPress } from '../../furniture-placement-press';

/** State of the Background editor: tools, selection, furniture and image palettes. */
export class DecorEditorState {
  _decorTool: DecorTool = 'select';
  _decorStyle: DecorStyle = { ...DEFAULT_DECOR_STYLE };
  /** #377: the persisted default style seeds _decorStyle once, from the first
   * config that arrives (cache or server); later refreshes never overwrite a
   * live editing session. */
  _decorStyleSeeded = false;
  _decorDraft: { kind: 'line' | 'rect' | 'ellipse'; a: number[]; b: number[]; pid: number } | null = null;
  _decorMove: { id: string; start: number[]; screen: number[]; orig: DecorShape; pid: number; moved: boolean;
    before: SpaceGeometryState | null; selection?: DecorSelectionPress; draft?: PropertiesDecorMove } | null = null;
  _decorSel: string | null = null;
  /** Pending eraser-tool confirmation. Delete/Backspace remains the direct
   *  command for an explicitly selected object. */
  _decorEraseConfirm: { id: string; kind: DecorShape['kind'] } | null = null;
  /** The text dialog. Live references are part of `text`; `pickerEntity` is
   *  only transient UI state and is never persisted (docs/DECOR-EDITOR.md §5). */
  _decorTextDialog: {
    id?: string; x: number; y: number; text: string; color: string;
    opacity: number; angle: string; sizeCm: number;
    pickerEntity?: string;
    /** Keep an old link when inline syntax cannot represent its attr/unit losslessly. */
    preserveLegacy?: boolean;
  } | null = null;
  /** Style editor opened by double-clicking a non-text decor object. */
  _decorShapeDialog: DecorShapeDialog | null = null;
  _backdropDialog: { widthCm: number; heightCm: number; angle: string } | null = null;
  /** Last textarea selection survives moving focus to the HA pickers. */
  _decorTextSelection: { start: number; end: number } = { start: 0, end: 0 };
  /**
   * The furniture palette (docs/FURNITURE.md §3): which symbol is armed and at
   * what REAL size it will be placed. `w`/`h` are centimetres — the fields show
   * them in metres or feet, but the model stores physical dimensions and
   * a unit system is a display setting, never a stored one.
   */
  _furnPalette: FurniturePaletteSelection | null = null;
  _decorImagePalette: DecorAsset | null = null;
  _decorAssetBusy = false;
  /** Category currently open in the two-level furniture palette. */
  _furnCategory: string | null = null;
  /** Last fine-pointer location while one furniture stamp is armed. The final
   * geometry is deliberately resolved on render from the live palette so a
   * Width/Depth edit updates the ghost without another mouse move (#359). */
  _furnPreviewInput: { raw: [number, number]; free: boolean } | null = null;
  /** Touch/pen has no hover. Delay its one-shot stamp until a clean pointerup
   * so pointercancel or a second contact cannot save accidental geometry. */
  _furnTouchPending: FurniturePlacementPress | null = null;
  /** The selected shape's own unrotated frame (text is measured from SVG). */
  _dtBox: { id: string; x: number; y: number; w: number; h: number } | null = null;
  /**
   * One live transform gesture for every selected decor kind. Lines use two
   * endpoint handles; text uses one physical font size; box kinds use the
   * same oriented resize/rotate controller.
   */
  _dtDrag: {
    id: string; kind: 'scale' | 'rotate'; pid: number;
    pointerStart: number[];
    /** the pivot the block is scaled and rotated about (render units) */
    ax: number; ay: number;
    /** distance / bearing of the pointer at the start, and the stored values */
    r0: number; a0: number; textSizeCm0: number; angle0: number;
    /** box shapes: the dragged local edge signs and the oriented box at drag start */
    sgx?: number; sgy?: number;
    orig?: DecorBox;
    origShape: DecorShape;
    before: SpaceGeometryState | null;
    lineEnd?: 0 | 1;
    moved: boolean;
  } | null = null;
  _decorSnapCache: {
    epoch: number; space: string; height: number; exclude: string; geometry: SnapGeometry;
  } | null = null;
}

/** Fields whose change redraws the card. */
export const decorReactiveState = [
  '_decorTool', '_decorStyle', '_decorDraft', '_decorSel', '_decorEraseConfirm', '_decorTextDialog',
  '_decorShapeDialog', '_backdropDialog', '_furnPalette', '_decorImagePalette', '_decorAssetBusy',
  '_furnCategory', '_furnPreviewInput', '_dtBox', '_dtDrag',
] as const satisfies ReadonlyArray<keyof DecorEditorState>;
