/** getCTM stops at the SVG viewport. Reapply the HTML lens explicitly
 * because getScreenCTM drops the projective term of the ancestor transform. */
export function readIsoPerspectiveSvg(node: SVGGraphicsElement) {
  const svg = node.ownerSVGElement, layer = svg?.parentElement;
  const lens = layer?.getAttribute('data-lens');
  const reference = layer?.parentElement?.querySelector<SVGSVGElement>(
    ':scope > svg[data-hp-perspective-reference], :scope > svg.plan-svg');
  if (!svg || !layer || !lens || !reference) return null;
  // The affine reference shares the lens's viewport and includes ancestor
  // rotation and live zoom. Its CTM does not pass through the HTML lens.
  const screen = reference.getScreenCTM(), svgMatrix = svg.getCTM(), nodeMatrix = node.getCTM();
  if (!screen || !svgMatrix || !nodeMatrix) return null;
  const toScene = svgMatrix.inverse().multiply(nodeMatrix), toLocal = toScene.inverse();
  if (layer.hasAttribute('data-hp-3d-led-plane')) {
    const stage = layer.closest('.stage[data-hp-free-camera]');
    const canvas = stage?.querySelector('canvas[data-hp-plan-3d-ready]');
    const projection = layer.style.getPropertyValue('--hp-plan-3d-svg-plane');
    if (canvas && projection) {
      const box = canvas.getBoundingClientRect(), view = svg.viewBox.baseVal;
      const toViewport = new DOMMatrix().scaleSelf(box.width / view.width, box.height / view.height)
        .translateSelf(-view.x, -view.y).multiply(toScene);
      const project = new DOMMatrix(projection).multiplySelf(toViewport), unproject = project.inverse();
      return {
        toScreen(x: number, y: number): [number,number] {
          const point = new DOMPoint(x, y).matrixTransform(project);
          return point.w > 0 ? [box.left + point.x / point.w, box.top + point.y / point.w] : [NaN, NaN];
        },
        fromScreen(x: number, y: number): [number,number] | null {
          const point = new DOMPoint(x - box.left, y - box.top).matrixTransform(unproject);
          return point.w > 0 ? [point.x / point.w, point.y / point.w] : null;
        },
      };
    }
  }
  const fromScreen = screen.inverse();
  const [cx, cy, rate, lift, heightDepth = 0] = lens.split(' ').map(Number);
  const heightBase = 1 - rate * heightDepth * lift;
  return {
    toScreen(x: number, y: number): [number,number] {
      const p = new DOMPoint(x, y).matrixTransform(toScene);
      const w = heightBase - rate * (p.y - cy);
      const q = new DOMPoint(cx + (p.x - cx) / w, cy + (p.y - cy - lift) / w).matrixTransform(screen);
      return [q.x, q.y];
    },
    fromScreen(x: number, y: number): [number,number] | null {
      const q = new DOMPoint(x, y).matrixTransform(fromScreen);
      const px = q.x - cx, py = q.y - cy;
      const dy = (heightBase * py + lift) / (1 + rate * py);
      const w = heightBase - rate * dy;
      const p = new DOMPoint(cx + px * w, cy + dy).matrixTransform(toLocal);
      return Number.isFinite(p.x) && Number.isFinite(p.y) && w > 0 ? [p.x, p.y] : null;
    },
  };
}
