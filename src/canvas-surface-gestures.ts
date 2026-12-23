/** Screen surfaces and native fields own input before any scene gesture path. */
const SURFACE_OWNER = [
  '[data-scene-surface]', 'hp-dialog', '.editor-secondary', '.summary-overlay',
  '.summary-control', '.recoveryoverlay',
  'input', 'textarea', 'select', '[contenteditable]:not([contenteditable="false"])',
].join(',');

export function sceneGestureFromPath(path: readonly unknown[]): boolean {
  return !path.some((entry) => {
    const node = entry as { matches?: (selector: string) => boolean } | null;
    return typeof node?.matches === 'function' && node.matches(SURFACE_OWNER);
  });
}

export type SurfacePoint = { x: number; y: number };

type SurfaceRect = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>;

/** Reflect the tray between equal stage insets; prefer the bottom on a tie. */
export function selectionTraySide(
  stage: SurfaceRect, tray: SurfaceRect, selected: SurfaceRect, current: 'top' | 'bottom',
): 'top' | 'bottom' {
  const gap = 4;
  const left = Math.max(stage.left, selected.left - gap);
  const right = Math.min(stage.right, selected.right + gap);
  const top = Math.max(stage.top, selected.top - gap);
  const bottom = Math.min(stage.bottom, selected.bottom + gap);
  if (right <= tray.left || left >= tray.right || top >= bottom) return 'bottom';
  const opposite = { top: stage.top + stage.bottom - tray.bottom, bottom: stage.top + stage.bottom - tray.top };
  const overlap = (bounds: Pick<SurfaceRect, 'top' | 'bottom'>) =>
    Math.max(0, Math.min(bottom, bounds.bottom) - Math.max(top, bounds.top));
  const upper = current === 'top' ? tray : opposite;
  const lower = current === 'bottom' ? tray : opposite;
  return overlap(upper) < overlap(lower) ? 'top' : 'bottom';
}

/** Coordinates are CSS pixels relative to the stage's padding box. */
export function clampSurfacePosition(
  position: SurfacePoint, surface: { width: number; height: number },
  stage: { width: number; height: number },
): SurfacePoint {
  const inset = 8;
  return {
    x: Math.max(inset, Math.min(position.x, stage.width - surface.width - inset)),
    y: Math.max(inset, Math.min(position.y, stage.height - surface.height - inset)),
  };
}
