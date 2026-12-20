/** Use the rendered opening's own SVG coordinate system. The stage also
 * contains transition/decoration SVGs with unrelated viewBoxes. */
export async function openingHitPoint(locator) {
  return locator.evaluate(hit => {
    const root = hit.getRootNode();
    const transform = hit.getScreenCTM();
    const { x, y, width, height } = hit.getBBox();
    for (const column of [.5, .25, .75]) for (const row of [.5, .25, .75]) {
      const p = new DOMPoint(x + width * column, y + height * row).matrixTransform(transform);
      if (root.elementFromPoint(p.x, p.y) === hit) return { x: p.x, y: p.y };
    }
    const r = hit.getBoundingClientRect();
    const target = root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    throw new Error('No visible pointer target on ' + hit.closest('[data-hp="opening"]')?.dataset.id
      + ': ' + JSON.stringify({ bounds: r.toJSON(), pointerEvents: getComputedStyle(hit).pointerEvents,
        inert: !!hit.closest('[inert]'), target: target?.tagName + ':' + target?.getAttribute('class') }));
  });
}
