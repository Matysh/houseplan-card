/** Continuous paint inputs are compared with the last produced texture,
 * not the previous event: a sequence of small edits cannot drift forever. */
export type Plan3dContactShadow = readonly [x: number, y: number, w: number, h: number, alpha: number, angle?: number];

export function sameContactShadows(
  painted: readonly Plan3dContactShadow[], next: readonly Plan3dContactShadow[], texelX: number, texelY: number,
): boolean {
  return painted.length === next.length && painted.every(([x, y, w, h, alpha, angle = 0], i) => {
    const [nx, ny, nw, nh, na, rotation = 0] = next[i];
    if (x !== nx || y !== ny || alpha !== na || angle !== rotation) return false;
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const dw = Math.abs(w - nw), dh = Math.abs(h - nh);
    // Measure both axes on the floor texture, including rotated spots.
    return c * dw + s * dh < texelX / 2 && s * dw + c * dh < texelY / 2;
  });
}
