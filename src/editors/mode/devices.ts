import type { TemplateResult } from 'lit';
import { clampCanvasR, NORM_W } from '../../space-geometry';
import { captureToast } from '../../toast-presentation';
import { capturePointer } from '../../capture-pointer';
import { devicePlacement, sameDevicePlacement, type DevicePositionState } from '../../device-position-history';
import type { EditorToolbarGroup } from '../../editor-secondary';
import type { HouseplanEditorHostPort, HouseplanEditorRuntime } from '../../houseplan-editor-runtime';
import type { DevItem } from '../../types';
import type { EditorKeyPress, MarkerInput, ModeEditor } from './mode-editor';

/** Devices: selection, drag and keyboard of the markers, plus the LED tool. */
export class DevicesModeEditor implements ModeEditor, MarkerInput {
  readonly rightPressIsMenu = false;
  readonly markers = this;

  constructor(
    private readonly host: HouseplanEditorHostPort,
    private readonly runtime: HouseplanEditorRuntime,
  ) {}

  get fitsOnDoubleTap(): boolean {
    return !this.host._ledEditor?.tool && !this.host._ledEditor?.dragging;
  }

  get pansWhileDrawing(): boolean { return !!this.host._ledEditor?.tool; }

  get alignPoint(): number[] | null {
    const drag = this.host._deviceDrag;
    if (!drag?.moved) return null;
    const device = this.host._devices.find(item => item.id === drag.id);
    if (!device) return null;
    // #521: live, not `_pos` — during a gesture `_pos` answers from the last
    // settled snapshot, i.e. where the marker stood before the drag began.
    const p = this.host._livePos(device);
    return [p.x, p.y];
  }

  contextId(base: string): string {
    if (this.host._ledEditor?.sel) return `${base}:led:${this.host._ledEditor.sel}`;
    if (this.host._selId) return `${base}:device:${this.host._selId}`;
    return `${base}:none`;
  }

  toolbar(): TemplateResult { return this.runtime._renderDevicesBar(); }

  toolbarGroups(): readonly EditorToolbarGroup[] { return []; }

  // A selected device can remain behind the LED drawing tool during conversion.
  // Finish the active tool before Escape can clear the underlying selection.
  escapeDrawing(event: KeyboardEvent): boolean {
    return !!this.host._ledEditor?.tool && this.host._ledEditor.key(event, false);
  }

  key({ event, inField, undo, redo, arrow, fallbackEscape }: EditorKeyPress): void {
    if (arrow && this.runtime.keyboardNudge.handle(event, arrow[0], arrow[1])) { event.preventDefault(); return; }
    if ((undo || redo) && inField) return;
    if (this.host._ledEditor?.key(event, undo)) { event.preventDefault(); return; }
    if (undo || redo) {
      event.preventDefault();
      if (redo) this.host._redoDevicePosition();
      else this.host._undoDevicePosition();
      return;
    }
    if (event.key !== 'Escape') return;
    if (this.host._deviceDrag) this.host._cancelDeviceDrag();
    else if (!fallbackEscape?.()) this.host._setMode('view');
    event.preventDefault();
  }

  /** A press on a marker belongs to the marker, not to the stage. */
  press(event: PointerEvent): boolean { return !!(event.target as HTMLElement).closest('.dev'); }

  move(): boolean { return false; }

  hover(): void {}

  release(): boolean { return false; }

  leave(): void {}

  cameraTook(): void {}

  drawingMoved(event: PointerEvent): void {
    if (this.host._ledEditor?.tool) this.host._ledEditor.previewAt(event);
  }

  selectDevice(device: DevItem): boolean { return this.runtime.properties.selectDevice(device); }

  clickDevice(event: MouseEvent, device: DevItem): void {
    if (this.selectDevice(device) && event.detail >= 2) this.runtime._openMarkerDialog(device);
  }

  deviceMenu(event: MouseEvent, device: DevItem): void { this.runtime.deviceCopy.open(event, device); }

  pressDevice(ev: PointerEvent, d: DevItem): void {
    // A disabled ghost is a service entry point, not a movable plan object.
    // Leave the click intact so the settings dialog still opens.
    if (d.bindingStatus?.kind === 'ha_disabled' || this.host._devicePositionBusy) return;
    if (this.host._deviceDrag) {
      if (this.host._deviceDrag.pointerId !== ev.pointerId) this.host._cancelDeviceDrag();
      return;
    }
    ev.preventDefault();
    // Preventing the drag default also suppresses the browser's focus transfer.
    // The selected canvas marker must own subsequent keys, not an old toolbar control.
    const source = ev.currentTarget as HTMLElement | null;
    const owner = source?.dataset.id === d.id ? source : this.host.renderRoot.querySelector<HTMLElement>(
      '.dev[data-id=' + CSS.escape(d.id) + ']');
    owner?.focus({ preventScroll: true });
    const p = this.host._pos(d);
    this.host._deviceDrag = {
      id: d.id,
      spaceId: d.space,
      displayName: d.name,
      pointerId: ev.pointerId,
      source: ev.currentTarget as Element | null,
      sx: ev.clientX,
      sy: ev.clientY,
      ox: p.x,
      oy: p.y,
      moved: false,
      before: devicePlacement(this.host._layout, d.id),
      contactMembers: this.host._deviceContacts?.scene?.component(d.id),
      start: this.host._devicePlacementForCanvas(d, p.x, p.y, true),
      spacing: this.runtime._deviceSpacing(d, (x, y) => this.host._devicePlacementForCanvas(d, x, y)) ?? null, // #873
      contact: this.runtime._deviceContact(d, (x, y) => {
        const saved = this.host._devicePlacementForCanvas(d, x, y, true), k = this.host._norm ? NORM_W : 1;
        return { x: saved.x * k, y: saved.y * k };
      }) ?? null,
    };
    capturePointer(ev);
    this.host._tip = null;
    this.host._syncLiveHover();
  }

  moveDevice(event: PointerEvent, device: DevItem): void {
    const drag = this.host._deviceDrag;
    if (!drag || drag.id !== device.id || drag.pointerId !== event.pointerId) return;
    this.runtime._queuePointerMove('device', () => this.dragDevice(event, device));
  }

  dragDevice(ev: PointerEvent, d: DevItem): void {
    if (this.host._mode !== 'devices') return;
    const drag = this.host._deviceDrag;
    if (!drag || drag.id !== d.id || drag.pointerId !== ev.pointerId) return;
    drag.lastPointer = { clientX: ev.clientX, clientY: ev.clientY, altKey: ev.altKey };
    const stage = this.host.renderRoot.querySelector('.stage') as HTMLElement;
    if (!stage) return;
    const vb = this.host._baseVb();
    const rect = stage.getBoundingClientRect();
    const v = this.host._viewOr(vb);
    const [dx, dy] = this.host._planScreenDelta(
      ((ev.clientX - drag.sx) / rect.width) * v.w, ((ev.clientY - drag.sy) / rect.height) * v.h);
    if (Math.abs(ev.clientX - drag.sx) + Math.abs(ev.clientY - drag.sy) > 3) {
      drag.moved = true;
      this.host._viewHold.cancel();
    }
    if (!drag.moved) return;
    if (!dx && !dy) {
      if (drag.spacing) drag.spacing.hint = [];
      if (drag.contact) drag.contact.hint = null;
      this.host._previewDevicePlacement(d.id, drag.start);
      return;
    }
    // DEV-B58-01. This used to be clamped into `vb` — the CONTENT FRAME — with
    // a 0.8 % margin, which is exactly the "old canvas border" the owner ran
    // into: a marker could never be dragged past the outline of whatever was
    // already drawn, so a plan could not be extended by moving a device out to
    // where the new room was going to be. The plan has no edges any more
    // (docs/CANVAS.md §9); the only bound is the garbage limit the backend
    // enforces, and it is the SAME ±5000 on both sides of the wire.
    const nx = clampCanvasR(drag.ox + dx);
    const ny = clampCanvasR(drag.oy + dy);
    const px = rect.width / v.w, py = rect.height / v.h;
    const fallback = drag.spacing?.resolve(nx, ny, px, py) ?? this.host._devicePlacementForCanvas(d, nx, ny);
    const contact = drag.contact?.resolve(nx, ny, px, py, this.host._deviceMagnets && !ev.altKey);
    if (contact && drag.spacing) drag.spacing.hint = drag.spacing.hint.filter((t) => Math.hypot(t.x - contact.x, t.y - contact.y) <= 2e-6);
    this.host._previewDevicePlacement(d.id, contact ? this.host._devicePlacementForCanvas(d, contact.x, contact.y, true) : fallback);
  }

  releaseDevice(ev: PointerEvent, d: DevItem): void {
    const drag = this.host._deviceDrag;
    if (!drag || drag.id !== d.id || drag.pointerId !== ev.pointerId) return;
    const showToast = captureToast(this.host);
    this.runtime._flushPointerMove('device');
    // Revalidate at the released pointer's actual coordinates and modifiers.
    if(drag.moved&&Number.isFinite(ev.clientX)&&Number.isFinite(ev.clientY))this.dragDevice(ev, d);
    this.host._deviceDrag = null;
    const after = devicePlacement(this.host._layout, d.id);
    if (!drag.moved || after === null || sameDevicePlacement(after, drag.start)) {
      this.host._previewDevicePlacement(d.id, drag.before);
      return;
    }

    this.host._selId = d.id;
    this.host._suppressClick = true;
    window.setTimeout(() => { this.host._suppressClick = false; }, 0);
    this.host._devicePositionBusy = true;
    this.host._droppedDeviceId = d.id;
    this.host.requestUpdate();
    const isCurrent = this.host._layoutIO.guard();
    const ownsPending = this.host._layoutIO.guard(true);
    void this.runtime._visualCommand(async () => {
      if (!isCurrent() || !ownsPending()) return;
      let movement:{before:DevicePositionState;after:DevicePositionState}={
        before:{deviceId:drag.id,spaceId:drag.spaceId,placement:drag.before},
        after:{deviceId:drag.id,spaceId:drag.spaceId,placement:after},
      };
      try {
        if(this.host._deviceContacts?.scene?.shapes.has(d.id)) {
          const {prepareContactMove}=await import('../../device-contact-write');
          if(!isCurrent()||!ownsPending())return;
          movement=prepareContactMove(this.host,drag,after);
        }
        for(const s of [movement.after,...movement.after.related??[]])this.host._previewDevicePlacement(s.deviceId,s.placement);
        await this.host._persistDevicePlacement(d.id, movement.after.placement,movement.after.related);
        if (!isCurrent()) return;
        const name = this.host._t('history.device_move', { name: drag.displayName });
        this.host._devicePositionHistory.push({
          name,
          before:movement.before,after:movement.after,
        });
      } catch (error: unknown) {
        if (!isCurrent()) return;
        for(const s of [movement.before,...movement.before.related??[]])this.host._previewDevicePlacement(s.deviceId,s.placement);
        showToast(this.host._t('toast.pos_save_failed', { err: this.host._errText(error) }), 'toast.pos_save_failed');
      } finally {
        if (ownsPending()) { this.host._devicePositionBusy = false; this.host._droppedDeviceId = null; this.host.requestUpdate(); }
      }
    });
  }
}
