import { controlMotion } from './ui-motion';

export type HeaderPosition = { x: number; y: number };
type Position = HeaderPosition;
export function headerControls(head: ParentNode | null): Array<[string, HTMLElement]> {
  const counts = new Map<string, number>();
  return Array.from(head?.querySelectorAll<HTMLElement>(
    'button, hp-settings-select, span.compact-space-select[data-hp="space-select"], span.snap-step',
  ) ?? []).map(element => {
    const identity = element.dataset.editorNavigation || element.dataset.hp
      || element.getAttribute('aria-label') || element.className;
    const index = counts.get(identity) ?? 0;
    counts.set(identity, index + 1);
    return [`${identity}:${index}`, element];
  });
}
/** A control hidden by a responsive phase has no FLIP endpoint. Its empty
 * DOMRect is not a position at the viewport origin. */
export function visibleHeaderPositions(head: ParentNode | null, origin: Position = { x: 0, y: 0 }): Map<string, Position> {
  const positions = new Map<string, Position>();
  for (const [key, element] of headerControls(head)) {
    const rect = element.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) positions.set(key, { x: rect.x - origin.x, y: rect.y - origin.y });
  }
  return positions;
}
/** FLIP translations of the real controls; text and icons are never scaled.
 * Responsive choice is already final before start, and is not recomputed here. */
export class HeaderMotion {
  private animations: Animation[] = [];
  private origin: Position = { x: 0, y: 0 };
  capture(head: ParentNode | null): Map<string, Position> {
    const bounds = (head as HTMLElement | null)?.getBoundingClientRect?.();
    if (bounds) this.origin = { x: bounds.x, y: bounds.y };
    return visibleHeaderPositions(head);
  }
  start(head: ParentNode | null, before: Map<string, Position>, reduced: boolean, positions?: ReadonlyMap<string, HeaderPosition>): void {
    this.cancel();
    if (reduced) return;
    // Measure all controls before any animation writes invalidate style.
    const controls = headerControls(head).flatMap(([key, element]) => {
      const point = positions?.get(key);
      const end = positions
        ? point ? { x: this.origin.x + point.x, y: this.origin.y + point.y, width: 1, height: 1 } : null
        : element.getBoundingClientRect();
      if (!end?.width || !end.height) return [];
      const source = before.get(key);
      return [{ element, shift: source ? { x: source.x - end.x, y: source.y - end.y } : null }];
    });
    const play = (element: HTMLElement, { x, y }: Position): void => {
      if ((Math.abs(x) < .5 && Math.abs(y) < .5) || typeof element.animate !== 'function') return;
      const animation = element.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], controlMotion.mode);
      this.animations.push(animation);
      void animation.finished.catch(() => undefined);
    };
    // The camera buttons are already one visual group. If every shared
    // button has the same displacement, one transform yields exactly the
    // same coordinates without starting a compositor effect per button.
    const grouped = new Set<HTMLElement>();
    const camera = head?.querySelector<HTMLElement>('.zoomctl');
    if (camera && typeof camera.animate === 'function') {
      const buttons = controls.filter(({ element }) => camera.contains(element));
      const shift = buttons[0]?.shift;
      if (buttons.length > 1 && shift && buttons.every(button => button.shift?.x === shift.x && button.shift.y === shift.y)) {
        play(camera, shift);
        for (const { element } of buttons) grouped.add(element);
      }
    }
    for (const { element, shift } of controls) {
      if (shift && !grouped.has(element)) play(element, shift);
    }
  }
  cancel(): void { for (const animation of this.animations) animation.cancel(); this.animations = []; }
}
