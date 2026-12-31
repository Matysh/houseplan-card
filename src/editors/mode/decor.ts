import type { TemplateResult } from 'lit';
import { CANVAS_LIMIT, clampCanvasR, NORM_W } from '../../space-geometry';
import { nudgeDecorShape } from '../decor/geometry';
import type { EditorToolbarGroup } from '../../editor-secondary';
import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from '../../houseplan-editor-runtime';
import type { EditorKeyPress, ModeEditor } from './mode-editor';

/** Background: drawing, transform and keyboard of decor, furniture and the backdrop image. */
export class DecorModeEditor implements ModeEditor {
  readonly pansWhileDrawing = false;
  readonly rightPressIsMenu = true;

  constructor(
    private readonly host: HouseplanEditorHostPort,
    private readonly runtime: HouseplanEditorRuntime,
  ) {}

  get fitsOnDoubleTap(): boolean { return this.host._decorTool === 'select'; }

  get alignPoint(): number[] | null {
    if (this.host._decorDraft) return this.host._decorDraft.b;
    const move = this.host._decorMove;
    if (!move) return null;
    const shape = move.draft?.decor.get(move.id) ?? this.host._decorList.find(item => item.id === move.id);
    if (!shape) return null;
    const height = this.host._decorH;
    if (shape.kind === 'line') return [shape.x1 * NORM_W, shape.y1 * height];
    return [shape.x * NORM_W, shape.y * height];
  }

  contextId(base: string): string {
    const { _decorTool: tool, _decorSel: selected } = this.host;
    if (tool === 'furniture') return `${base}:palette:furniture:${this.host._furnPalette?.symbol || 'none'}`;
    if (tool === 'image') return `${base}:palette:image:${this.host._decorImagePalette?.asset_id || 'none'}`;
    if (tool === 'select' && selected) return `${base}:selection:decor:${selected}`;
    const ids = this.runtime.properties.decorSelectionIds;
    if (ids && ids.length > 1) return `${base}:group:${JSON.stringify(ids)}`;
    const backdrop = this.runtime.backdropGesture;
    return `${base}:tool:${tool}:${backdrop.transformed ? 1 : 0}:${backdrop.active ? 1 : 0}`;
  }

  toolbar(): TemplateResult { return this.runtime._renderDecorBar(); }

  toolbarGroups(): readonly EditorToolbarGroup[] { return [this.runtime._shapesToolbarGroup()]; }

  escapeDrawing(): boolean {
    if (!this.runtime.decorLine.active) return false;
    this.runtime.decorLine.reset();
    return true;
  }

  key({ event: e, inField, inTray, undo, redo, arrow, fallbackEscape }: EditorKeyPress): void {
    const host = this.host;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    const latinLetter = /^[a-z]$/.test(key);
    const selectAll = key === 'a' || (!latinLetter && e.code === 'KeyA');
    const selectFurniture = key === 'm' || (!latinLetter && e.code === 'KeyM');
    if (mod && !e.altKey && !e.shiftKey && (selectAll || selectFurniture) && !inField && !inTray
        && !host._editorSecondaryDialogBlocked && !this.runtime.properties.colorPickerOpen
        && host._canEdit && !host._kiosk) {
      e.preventDefault(); this.runtime._selectDecorShortcut(selectFurniture); return;
    }
    if ((undo || redo) && inField) return;
    if (redo) { e.preventDefault(); this.runtime._redoGeometry(); return; }
    if (undo) {
      e.preventDefault();
      if (host._decorDraft && !this.runtime.decorLine.active) { host._decorDraft = null; return; }
      if (this.transforming) { this.runtime._cancelDecorGesture(); return; }
      this.runtime._undoGeometry();
      return;
    }
    const single = !!host._decorSel && (this.runtime.properties.decorSelectionCount ?? 0) <= 1;
    if ((e.key === 'Delete' || e.key === 'Backspace') && single && !inField && !inTray) {
      e.preventDefault();
      this.runtime._decorDeleteSel();
      return;
    }
    if (arrow && !e.defaultPrevented && !mod && !e.altKey && host._decorTool === 'select' && single
        && host._decorList.some(shape => shape.id === host._decorSel)
        && !host._decorDraft && !this.transforming
        && !inField && !inTray && !host._editorSecondaryDialogBlocked) {
      e.preventDefault();
      this.nudge(arrow[0], arrow[1]);
      return;
    }
    if (e.key !== 'Escape') return;
    if (this.runtime.backdropGesture.calibration) this.runtime.backdropGesture.cancelDistance();
    else if (host._decorDraft) host._decorDraft = null;
    else if (this.transforming) this.runtime._cancelDecorGesture();
    else if (host._decorTool === 'furniture') {
      this.runtime._clearFurniturePreview();
      this.runtime._furnShiftDetach(); // #369(д) r2-H1
      host._furnPalette = null;
      host._furnCategory = null;
      host._decorTool = 'select';
    } else if (host._decorSel) host._decorSel = null;
    else if (host._decorTool !== 'select') host._decorTool = 'select';
    else if (!fallbackEscape?.()) host._setMode('view');
    e.preventDefault();
  }

  private get transforming(): boolean {
    return !!(this.host._decorMove || this.host._dtDrag || this.runtime.backdropGesture.active);
  }

  private nudge(renderDx: number, renderDy: number): void {
    const host = this.host;
    const selected = host._decorList.find(shape => shape.id === host._decorSel);
    const sp = host._curSpaceCfg;
    if (!selected || !sp) return;
    const properties = this.runtime.properties;
    const draft = properties.beginDraftMove(selected);
    if (properties.fields.draft && !draft) return;
    const start = draft?.decor.get(selected.id) ?? selected;
    const moved = nudgeDecorShape(start, renderDx, renderDy, NORM_W, host._decorH, CANVAS_LIMIT);
    if (!moved) return;
    if (draft) { properties.finishDraftMove(draft, start, moved); return; }
    const before = this.runtime._geometrySnapshot();
    sp.decor = host._decorList.map(shape => shape.id === selected.id ? moved : shape);
    this.runtime._recordGeometry(host._t('history.decor_move'), before);
    this.runtime._saveConfig();
    host.requestUpdate();
  }

  press(event: PointerEvent): boolean { return this.runtime._decorPointerDown(event); }

  move(ev: PointerEvent): boolean {
    const host = this.host;
    this.runtime.decorLine.pointerMove(ev);
    if (host._dtDrag?.pid === ev.pointerId) {
      this.runtime._queuePointerMove('decor-transform', () => this.runtime._dtMove(ev));
      return true;
    }
    if (this.runtime.backdropGesture.owns(ev.pointerId)) {
      this.runtime.backdropGesture.move(ev);
      return true;
    }
    const draft = host._decorDraft;
    if (draft?.pid === ev.pointerId) {
      let b = this.runtime._decorSnap(this.runtime._svgPoint(ev), ev.pointerType);
      if (ev.shiftKey && (draft.kind === 'rect' || draft.kind === 'ellipse')) {
        const dx = b[0] - draft.a[0], dy = b[1] - draft.a[1];
        const side = Math.max(Math.abs(dx), Math.abs(dy));
        b = [
          clampCanvasR(draft.a[0] + (dx < 0 ? -side : side)),
          clampCanvasR(draft.a[1] + (dy < 0 ? -side : side)),
        ];
      }
      host._decorDraft = { ...draft, b };
      return true;
    }
    if (host._decorMove?.pid === ev.pointerId) {
      this.runtime._queuePointerMove('decor-move', () => this.runtime._decorMoveUpdate(ev));
      return true;
    }
    if (host._decorTool !== 'furniture' && host._decorTool !== 'image') return false;
    host._notePointer(ev);
    return this.runtime._furnPointerMove(ev, host._pointerModality.hoverEnabled);
  }

  hover(): void {}

  releasing(event: PointerEvent): void { this.runtime.decorLine.pointerUp(event); }

  released(event: PointerEvent, cleanTap: boolean): void { this.runtime.decorEmptyRelease(event, cleanTap); }

  release(ev: PointerEvent): boolean {
    const host = this.host;
    if (host._dtDrag?.pid === ev.pointerId) {
      this.runtime._flushPointerMove('decor-transform');
      this.runtime._dtUp();
      return true;
    }
    if (this.runtime.backdropGesture.owns(ev.pointerId)) { this.runtime.backdropGesture.end(); return true; }
    if (host._decorDraft?.pid === ev.pointerId) { this.runtime._decorCommitDraft(); return true; }
    if (host._decorMove?.pid === ev.pointerId) { this.runtime._dmUp(); return true; }
    return this.runtime._furnPointerUp(ev);
  }

  leave(event: PointerEvent): void { this.runtime._furnPointerLeave(event); }

  cameraTook(): void {}

  drawingMoved(): void {}
}
