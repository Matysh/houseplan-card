import type { TemplateResult } from 'lit';
import type { EditorToolbarGroup } from '../../editor-secondary';
import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from '../../houseplan-editor-runtime';
import type { EditorKeyPress, ModeEditor } from './mode-editor';

/** Plan: rooms, walls, openings, stairs and physical bodies. */
export class PlanModeEditor implements ModeEditor {
  readonly rightPressIsMenu = true;

  constructor(
    private readonly host: HouseplanEditorHostPort,
    private readonly runtime: HouseplanEditorRuntime,
  ) {}

  get fitsOnDoubleTap(): boolean { return this.host._tool === 'select'; }

  get pansWhileDrawing(): boolean { return this.host._tool === 'draw'; }

  get alignPoint(): number[] | null {
    const host = this.host;
    if (host._tool === 'draw' && host._path.length && !host._contourClosed && host._cursorPt) return host._cursorPt;
    if (host._tool === 'split' && host._splitSel?.pts?.length && host._cursorPt) return host._cursorPt;
    if (!host._drag?.id.startsWith('rl_') || !host._drag.moved) return null;
    const roomId = host._drag.id.slice(3);
    const room = host._spaceModel()?.rooms.find(item => item.id === roomId);
    if (!room) return null;
    const p = host._labelPos(room, host._space);
    return [p.x, p.y];
  }

  contextId(base: string): string {
    const props = this.runtime.properties;
    const room = props.roomSelection;
    if (room) return `${base}:room:${room.id}:${room.label}`;
    if (this.host._tool === 'resize') return `${base}:resize:${this.host._resize.selectedRoomId}`;
    if (this.host._roofWindows.selected) return `${base}:roof:${this.host._roofWindows.selected.id}`;
    if (this.host._ledEditor?.sel) return `${base}:led:${this.host._ledEditor.sel}`;
    if (props.identity?.kind === 'contour') return `${base}:contour:${props.identity.objectId}`;
    const opening = this.runtime.properties.selectedOpening;
    if (opening) return `${base}:selection:opening:${opening.id}`;
    const sel = this.host._physicalSel;
    if (sel) return `${base}:selection:${sel.kind}:${sel.id}`;
    const stairKey = this.runtime.stairs.selectionKey();
    if (stairKey) return `${base}:${stairKey}`;
    return `${base}:tool:${this.host._tool}:${this.host._path.length}`;
  }

  toolbar(): TemplateResult { return this.runtime._renderMarkupBar(); }

  toolbarGroups(): readonly EditorToolbarGroup[] {
    return [this.runtime._roomsToolbarGroup(), {
      id: 'opening',
      label: this.host._t('markup.opening'),
      icon: 'mdi:door',
      activeItemId: this.host._tool === 'skylight' ? 'skylight' : this.host._tool === 'opening' ? this.host._openingPreset?.type : undefined,
      items: [
        {
          id: 'window', label: this.host._t('opening.window'), icon: 'mdi:window-closed-variant',
          role: 'tool', invoke: () => this.runtime._activateOpeningPlacement('window'),
        },
        {
          id: 'skylight', label: this.host._t('roof.title'), icon: 'mdi:window-closed',
          role: 'tool', invoke: () => this.host._roofWindows.activate(),
        },
        {
          id: 'door', label: this.host._t('opening.door'), icon: 'mdi:door-open',
          role: 'tool', invoke: () => this.runtime._activateOpeningPlacement('door'),
        },
        {
          id: 'passage', label: this.host._t('opening.passage'), icon: 'mdi:arch',
          role: 'tool', invoke: () => this.runtime._activateOpeningPlacement('passage'),
        },
        {
          id: 'gate', label: this.host._t('opening.gate'), icon: 'mdi:gate',
          role: 'tool', invoke: () => this.runtime._activateOpeningPlacement('gate'),
        },
      ],
    }, this.runtime.stairs.toolbarGroup()];
  }

  finishDrawing(resume: () => void): boolean {
    return this.host._tool !== 'draw' || this.runtime._finishWallChainForNavigation(resume);
  }

  // A stair placement/transform owns Escape before its open tool tray or
  // Properties selection; otherwise the later pointerup would still save.
  escapeGesture(): boolean {
    return !!(this.runtime.stairs.dragging || this.runtime.stairs.live) && this.runtime.stairs.escape();
  }

  key({ event: e, inField, inTray, undo, redo, arrow, fallbackEscape }: EditorKeyPress): void {
    if (arrow && this.runtime.keyboardNudge.handle(e, arrow[0], arrow[1])) { e.preventDefault(); return; }
    if ((undo || redo) && inField) return; // keep native text-field history
    if ((e.key === 'Delete' || e.key === 'Backspace')
        && !inField && !inTray && (this.host._roofWindows.remove() || this.runtime.stairs.deleteSelected())) {
      e.preventDefault(); return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.host._physicalSel
        && !inField && !inTray) {
      e.preventDefault();
      this.runtime._deletePhysicalSelection();
      return;
    }
    if (redo) {
      e.preventDefault();
      this.runtime._redoGeometry();
      return;
    }
    if (undo) {
      e.preventDefault();
      if (this.runtime.stairs.undoActiveDrag()) return;
      if (this.host._resize?.dragging) {
        this.runtime._rszCancelDrag();
        return;
      }
      if (this.host._wallFaceBatch) {
        // The queue has not committed anything. Restore its terminal draft,
        // then make Ctrl/Cmd+Z visibly remove that last accepted point.
        this.runtime._roomDialogCancel();
        if (this.host._activeWallChainId && this.host._path.length > 1) this.undoWallPoint();
        else this.undoPoint();
        return;
      }
      // A crash-safe segment is a real geometry command, but Undo keeps the
      // surviving draft active so the visible contract remains “one point back”.
      if (this.host._tool === 'draw' && this.host._path.length) {
        if (this.host._activeWallChainId && this.host._path.length > 1) this.undoWallPoint();
        else this.undoPoint();
        return;
      }
      if (this.host._tool === 'split' && this.host._splitSel?.pts?.length) {
        this.host._splitSel = { ...this.host._splitSel, pts: this.host._splitSel.pts.slice(0, -1) };
        if (!this.host._splitSel.pts.length) this.host._cursorPt = null;
        return;
      }
      this.runtime._undoGeometry();
      return;
    }
    if (e.key !== 'Escape') return;
    if (this.host._roofWindows.escape()) { e.preventDefault(); return; }
    if (this.runtime._cancelOpeningDrag()) { e.preventDefault(); return; }
    if (this.runtime.nodeMove?.cancel()) { e.preventDefault(); return; }
    if (this.runtime.stairs.escape()) { e.preventDefault(); return; }
    if (this.runtime.physicalGesture.drag || this.runtime.physicalGesture.rotation) {
      e.preventDefault();
      this.runtime.physicalGesture.cancel();
      return;
    }
    if (this.host._roomDialog) {
      e.preventDefault();
      void this.runtime._requestRoomDialogClose();
      return;
    }
    if (this.host._tool === 'draw' && this.host._path.length) {
      e.preventDefault();
      // Escape releases the active wall chain without making it destructive:
      // Ctrl/Cmd+Z remains the one-point undo path (#294).  Reuse the exact
      // finish transaction used by a tool change, but keep `draw` selected.
      this.runtime._finishWallChainForNavigation(() => this.runtime._activateMarkupTool('select'));
      return;
    }
    if (this.host._physicalSel) {
      e.preventDefault();
      this.host._physicalSel = null;
      return;
    }
    if (this.host._tool === 'resize') {
      e.preventDefault();
      if (this.host._resize?.dragging) {
        // Esc mid-drag: the immutable preview is simply discarded
        this.runtime._rszCancelDrag();
        return;
      }
      if (this.host._resize?.escapeIdle() === 'exit-tool') this.host._tool = 'draw';
      this.host.requestUpdate();
      return;
    }
    // Esc walks back out of merge/split: point by point, then the room pick,
    // then the tool itself (back to the neutral draw tool)
    if (this.host._tool === 'split') {
      e.preventDefault();
      if (this.host._splitSel?.pts?.length) {
        this.host._splitSel = { ...this.host._splitSel, pts: this.host._splitSel.pts.slice(0, -1) };
        if (!this.host._splitSel.pts.length) this.host._cursorPt = null;
      } else if (this.host._splitSel) {
        this.host._splitSel = null;
      } else {
        this.host._tool = 'draw';
      }
      return;
    }
    if (this.host._tool === 'merge') {
      e.preventDefault();
      if (this.host._mergeSel) this.host._mergeSel = null;
      else this.host._tool = 'draw';
      return;
    }
    if (this.host._wallDialog) {
      e.preventDefault();
      this.host._wallDialog = null;
      return;
    }
    if (this.host._tool === 'opening' || this.host._tool === 'wallthick' || this.host._tool === 'delroom'
        || this.host._tool === 'column') {
      e.preventDefault();
      if (this.host._tool === 'opening') this.runtime._clearOpeningPlacement(true);
      this.host._tool = 'draw';
      return;
    }
    if (fallbackEscape?.()) return;
    e.preventDefault();
    this.host._setMode('view');
  }

  /** Remove the last transient point or undo the terminal persisted wall. */
  undoPoint(): void {
    if (!this.host._path.length) return;
    if (this.host._contourClosed) {
      this.host._path = this.host._path.slice(0, -1);
      this.host._closingWallCm = null;
      return;
    }
    if (this.host._activeWallChainPartitionIds.length && this.host._path.length > 1) {
      this.undoWallPoint();
      return;
    }
    this.host._path = this.host._path.slice(0, -1);
  }

  /** Undo one persisted wall while keeping the session-only chain coherent. */
  private undoWallPoint(): void {
    const chainId = this.host._activeWallChainId;
    const ids = [...this.host._activeWallChainPartitionIds];
    const terminalId = ids[ids.length - 1];
    const terminal = this.host._spaceModel()?.partitions.find((item) => item.id === terminalId);
    const terminalPoint = this.host._path[this.host._path.length - 1]?.slice();
    const terminalCm = this.host._wallChainSegmentCms[ids.length - 1];
    const start = this.host._path[0] ? [...this.host._path[0]] : null;
    const nextPath = this.host._path.slice(0, -1).map((point) => [...point]);
    const nextCms = this.host._wallChainSegmentCms.slice(0, -1);
    const outcome = this.runtime._stepGeometryHistory('undo');
    if (outcome === null) {
      this.host._activeWallChainPartitionIds = [];
      this.host._wallChainSegmentCms = [];
      this.host._wallChainRedo = [];
      this.host._path = start ? [start] : [];
      return;
    }
    // #883: a temporary refusal keeps this ledger; an unfit step has already ended the chain.
    if (outcome !== true) return;
    this.host._activeWallChainId = chainId || `chain-${Date.now().toString(36)}`;
    this.host._activeWallChainPartitionIds = ids.slice(0, -1);
    this.host._path = nextPath.length ? nextPath : start ? [start] : [];
    this.host._wallChainSegmentCms = nextCms;
    if (terminal && terminalPoint) this.host._wallChainRedo.push({
      id: terminal.id, point: terminalPoint, cm: terminalCm ?? terminal.cm,
    });
    this.runtime._clearPlanSnapHover();
  }

  /** The press belongs to an object that runs its own drag, or to a stair being drawn (#676). */
  press(event: PointerEvent): boolean {
    return !!(event.target as HTMLElement)
      .closest?.('.roomlabel, .rlhandle, .rszhandle, .dev, .oplock, .op-hit, button')
      || this.runtime.stairs.stagePointerDown(event);
  }

  move(event: PointerEvent): boolean {
    if (this.runtime.stairs.pointerMove(event)) return true;
    const body = this.runtime.physicalGesture;
    if (body.rotation?.pid === event.pointerId) { body.rotateMove(event); return true; }
    if (body.drag?.pid === event.pointerId) { body.move(event); return true; }
    return false;
  }

  hover(event: PointerEvent): void {
    // DOM clears composedPath after dispatch; retain the object owner until rAF.
    const path = event.composedPath();
    this.runtime._queuePointerMove('markup-hover', () => this.runtime._markupMove(event, path));
  }

  release(event: PointerEvent): boolean {
    if (this.runtime.stairs.pointerUp(event)) return true;
    const body = this.runtime.physicalGesture;
    if (body.drag?.pid === event.pointerId) { body.end(event); return true; }
    if (body.rotation?.pid === event.pointerId) { body.rotateEnd(event); return true; }
    return false;
  }

  leave(): void { this.offScene(); this.cameraTook(); }

  offScene(): void { this.runtime.stairs.clearPlacementPreview(); }

  // The selected preset stays: lifting the fingers returns to the same
  // placement, just without a stale preview at the old coordinate.
  cameraTook(): void {
    if (this.host._tool === 'opening') {
      this.host._cursorPt = null;
      this.runtime._clearOpeningPlacement(false);
    } else if (this.host._tool === 'draw') this.runtime._clearPlanSnapHover();
  }

  drawingMoved(event: PointerEvent): void { if (this.host._tool === 'draw') this.hover(event); }
}
