export type RectLike = Pick<DOMRectReadOnly, 'left' | 'top' | 'right' | 'bottom' | 'width' | 'height'>;

export type FloatingViewport = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type FloatingPlacement = {
  left: number;
  top: number;
  side: 'top' | 'bottom';
  maxWidth: number;
  maxHeight: number;
};

/** Viewport used by fixed-position UI, including pinch-zoom/virtual-keyboard offsets. */
export function floatingViewport(win: Window): FloatingViewport {
  const visual = win.visualViewport;
  if (visual && Number.isFinite(visual.width) && Number.isFinite(visual.height)) {
    return {
      left: Number(visual.offsetLeft) || 0,
      top: Number(visual.offsetTop) || 0,
      width: Math.max(0, Number(visual.width) || 0),
      height: Math.max(0, Number(visual.height) || 0),
    };
  }
  return { left: 0, top: 0, width: win.innerWidth, height: win.innerHeight };
}

/**
 * Pure flip/shift calculation shared by every small dialog-owned surface.
 * Oversized surfaces are constrained to the safe viewport and pinned to its edge.
 */
export function placeFloatingSurface(
  anchor: RectLike,
  surface: RectLike,
  viewport: FloatingViewport,
  gap = 7,
  edge = 8,
): FloatingPlacement {
  const safeLeft = viewport.left + edge;
  const safeTop = viewport.top + edge;
  const safeRight = Math.max(safeLeft, viewport.left + viewport.width - edge);
  const safeBottom = Math.max(safeTop, viewport.top + viewport.height - edge);
  const maxWidth = Math.max(0, safeRight - safeLeft);
  const maxHeight = Math.max(0, safeBottom - safeTop);
  const width = Math.min(Math.max(0, surface.width), maxWidth);
  const height = Math.min(Math.max(0, surface.height), maxHeight);

  let left = anchor.left;
  if (left + width > safeRight) left = anchor.right - width;
  left = Math.min(Math.max(safeLeft, left), Math.max(safeLeft, safeRight - width));

  const below = anchor.bottom + gap;
  const above = anchor.top - gap - height;
  let side: 'top' | 'bottom' = 'bottom';
  let top = below;
  if (below + height > safeBottom && above >= safeTop) {
    side = 'top';
    // The trigger itself may be below the visual viewport while its dialog is
    // scrolled.  "Above the trigger" is then still off-screen, so shift the
    // surface back inside the same safe bounds used by the bottom branch.
    top = Math.min(Math.max(safeTop, above), Math.max(safeTop, safeBottom - height));
  } else {
    top = Math.min(Math.max(safeTop, below), Math.max(safeTop, safeBottom - height));
  }

  return {
    left: Math.round(left),
    top: Math.round(top),
    side,
    maxWidth: Math.round(maxWidth),
    maxHeight: Math.round(maxHeight),
  };
}

export function popoverSupported(win: Window): boolean {
  const prototype = (win as any).HTMLElement?.prototype;
  return typeof prototype?.showPopover === 'function'
    && typeof prototype?.hidePopover === 'function';
}

/** Keep the property rows clear, even if the picked field is in the second column. */
export function placeInspectorSurface(
  panel: RectLike, trigger: RectLike, popup: RectLike, viewport: FloatingViewport, selection?: RectLike,
): { left: number; top: number; side: 'left' | 'right' | 'over'; maxHeight?: number } {
  const edge = 10, gap = 12;
  const minX = viewport.left + edge, minY = viewport.top + edge;
  const maxX = Math.max(minX, viewport.left + viewport.width - popup.width - edge);
  const maxY = Math.max(minY, viewport.top + viewport.height - popup.height - edge);
  const before = panel.left - popup.width - gap, after = panel.right + gap;
  const side = before >= minX ? 'left' : after <= maxX ? 'right' : 'over';
  const preferred = side === 'left' ? before : side === 'right' ? after : (panel.left + panel.right - popup.width) / 2;
  // Align the header swatch with the active row and slide up at the bottom edge.
  const y = trigger.top + trigger.height / 2 - 36;
  const left = Math.round(Math.max(minX, Math.min(preferred, maxX)));
  const top = Math.round(Math.max(minY, Math.min(y, maxY)));
  // If the palette would hide the live result, keep its horizontal anchor
  // and use the larger clear area. Leave room for the header and controls.
  if (selection && selection.right > left && selection.left < left + popup.width
    && selection.bottom > top && selection.top < top + popup.height) {
    const above = Math.floor(selection.top - gap - minY);
    const below = Math.floor(viewport.top + viewport.height - edge - selection.bottom - gap);
    const room = Math.max(above, below);
    if (room >= Math.min(300, popup.height)) {
      const height = Math.min(room, popup.height);
      return { left, side, top: above >= below ? Math.floor(selection.top - gap - height) : Math.ceil(selection.bottom + gap),
        ...(height < popup.height ? { maxHeight: height } : {}) };
    }
  }
  return { left, top, side };
}
