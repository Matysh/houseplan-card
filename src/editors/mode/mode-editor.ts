import type { TemplateResult } from 'lit';
import type { EditorToolbarGroup } from '../../editor-secondary';
import type { DevItem } from '../../types';

/** One key press with the questions every editor asks about it. */
export interface EditorKeyPress {
  readonly event: KeyboardEvent;
  /** Give a nonmodal surface Escape after cancelling any active editor action. */
  readonly fallbackEscape?: () => boolean;
  /** Focus is in a text field: native editing keys stay with the field. */
  readonly inField: boolean;
  /** Focus is in the tool tray or the Properties panel. */
  readonly inTray: boolean;
  readonly undo: boolean;
  readonly redo: boolean;
  /** Plan displacement of an arrow key, already turned with the view. */
  readonly arrow: readonly number[] | null;
}

/** An editor whose device icons are its own objects; elsewhere they are scenery. */
export interface MarkerInput {
  /** `false`: the selection has to stay where it is. */
  selectDevice(device: DevItem): boolean;
  clickDevice(event: MouseEvent, device: DevItem): void;
  deviceMenu(event: MouseEvent, device: DevItem): void;
  pressDevice(event: PointerEvent, device: DevItem): void;
  moveDevice(event: PointerEvent, device: DevItem): void;
  releaseDevice(event: PointerEvent, device: DevItem): void;
}

/**
 * The part of an editor the stage talks to (#2049). The card finds the editor
 * of the current mode and never asks which one it is. A member that returns
 * `true` has consumed the event.
 */
export interface ModeEditor {
  /** A double tap on empty canvas fits the plan. */
  readonly fitsOnDoubleTap: boolean;
  /** A right-button drag moves the plan under an unfinished drawing. */
  readonly pansWhileDrawing: boolean;
  /** The right button opens the editor's own menu instead of moving the plan. */
  readonly rightPressIsMenu: boolean;
  readonly markers?: MarkerInput;
  /** Point the alignment guides follow. */
  readonly alignPoint: number[] | null;
  /** Identity of the tool or selection shown in the tray and in Properties. */
  contextId(base: string): string;
  /** The tool row under the header. */
  toolbar(): TemplateResult;
  toolbarGroups(): readonly EditorToolbarGroup[];
  /** Called before the floor changes. `false`: the user has to answer first, then `resume` runs. */
  finishDrawing?(resume: () => void): boolean;
  key(press: EditorKeyPress): void;
  /** Escape ends an object being dragged before it closes the tool tray. */
  escapeGesture?(): boolean;
  /** Escape ends an unfinished drawing before it clears the selection. */
  escapeDrawing?(event: KeyboardEvent): boolean;
  press(event: PointerEvent): boolean;
  move(event: PointerEvent): boolean;
  /** Pointer move that no gesture owns. */
  hover(event: PointerEvent): void;
  release(event: PointerEvent): boolean;
  /** First look at a release, before the camera or a tap can use it. */
  releasing?(event: PointerEvent): void;
  /** The tap decision is known, the gesture has not ended yet. */
  released?(event: PointerEvent, cleanTap: boolean): void;
  leave(event: PointerEvent): void;
  /** The pointer left the plan for a control drawn above it. */
  offScene?(): void;
  /** The camera has taken the gesture: previews at the old point are stale. */
  cameraTook(): void;
  /** Repaints the drawing preview after a pan that kept the tool. */
  drawingMoved(event: PointerEvent): void;
}
