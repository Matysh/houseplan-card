import { straightRailSign } from './stairs';
import type { PhysicalStairVolume } from './stairs-volume';
import type { Plan3dVertex as V } from './plan-3d-mesh';

/** A continuous rail on the exposed edge of the ascending flight. Coordinates
 * come from the treads after rotation, so its feet stay on the authored stair. */
export function stairRail(volume: PhysicalStairVolume, unit: number): [V[][], V[][]] {
  const posts: V[][] = [],
    rail: V[][] = [];
  if (!(unit > 0)) return [posts, rail];
  const mode = volume.railing ?? 'none';
  if (mode === 'none') return [posts, rail];
  if (mode === 'both') {
    for (const side of ['left', 'right'] as const) {
      const [p, r] = stairRail({ ...volume, railing: side }, unit);
      posts.push(...p);
      rail.push(...r);
    }
    return [posts, rail];
  }
  if (volume.helix) {
    const { cx, cy, radius, angle, sign } = volume.helix,
      steps = volume.steps;
    if (steps < 1 || !(radius > 0)) return [posts, rail];
    const outer = (mode === 'left') === sign > 0,
      R = outer ? radius - Math.min(4 * unit, 0.1 * radius) : radius * 0.18 + Math.min(4 * unit, 0.07 * radius),
      rise = volume.height / (steps + (volume.descending ? 1 : 0));
    const theta = (t: number) => angle + sign * t * 2 * Math.PI;
    const at = (t: number, r: number, z: number): V => [
      cx + r * Math.cos(theta(t)),
      cy + r * Math.sin(theta(t)),
      z,
    ];
    const h = (t: number) => (volume.descending ? -1 : 1) * rise * (steps * t + .5) + 85 * unit;
    const start = 0.12 / steps,
      end = 1 - 0.12 / steps,
      interval = end - start;
    const count = Math.max(2, Math.min(160, 1 + Math.ceil((2 * Math.PI * R * interval) / (13 * unit))));
    for (let i = 0; i < count; i++) {
      const t = start + (interval * i) / (count - 1),
        step = Math.min(steps - 1, Math.floor(t * steps)),
        f = (volume.descending ? -1 : 1) * (1 + step) * rise;
      const base = at(t, R, 0),
        a = theta(t),
        rr = Math.min(0.8 * unit, 0.025 * R);
      const ring = (z: number): V[] =>
        Array.from({ length: 4 }, (_, j) => [
          base[0] + rr * Math.SQRT2 * Math.cos(a + ((j + 0.5) * Math.PI) / 2),
          base[1] + rr * Math.SQRT2 * Math.sin(a + ((j + 0.5) * Math.PI) / 2),
          z,
        ]);
      const low = ring(f - Math.min(0.25 * unit, 0.08 * rise)),
        high = ring(h(t));
      posts.push([...low].reverse(), high);
      for (let j = 0; j < 4; j++) posts.push([low[j], low[(j + 1) % 4], high[(j + 1) % 4], high[j]]);
    }
    const half = Math.min(2.4 * unit, 0.06 * R);
    const section = (t: number) => [
      at(t, R + half, h(t) - 0.4 * unit),
      at(t, R - half, h(t) - 0.4 * unit),
      at(t, R - half, h(t) + 3.6 * unit),
      at(t, R + half, h(t) + 3.6 * unit),
    ];
    let prev = section(start);
    const segments = Math.min(192, Math.max(72, steps * 5));
    const add = (q: V[]) => rail.push(sign > 0 ? q : [...q].reverse());
    add([...prev].reverse());
    for (let j = 1; j <= segments; j++) {
      const cur = section(start + (interval * j) / segments);
      for (let n = 0; n < 4; n++) add([prev[n], prev[(n + 1) % 4], cur[(n + 1) % 4], cur[n]]);
      prev = cur;
    }
    add(prev);
    return [posts, rail];
  }
  if (volume.kind !== 'straight') return [posts, rail];
  const caps = volume.faces.filter((f) => f.cap && f.name.startsWith('tread-'));
  if (!caps.length || !(unit > 0)) return [posts, rail];
  const [a, b, , d] = caps[0].vertices;
  const run = Math.hypot(b[0] - a[0], b[1] - a[1]),
    width = Math.hypot(d[0] - a[0], d[1] - a[1]);
  if (!run || !width) return [posts, rail];
  const ux = (b[0] - a[0]) / run,
    uy = (b[1] - a[1]) / run,
    vx = (d[0] - a[0]) / width,
    vy = (d[1] - a[1]) / width;
  const pos = (x: number, y: number, z: number): V => [a[0] + x * ux + y * vx, a[1] + x * uy + y * vy, z];
  const inset = Math.min(width * 0.12, 4 * unit),
    edge = straightRailSign(mode, !!volume.descending) < 0 ? inset : width - inset,
    L = run * caps.length,
    margin = Math.min(run * 0.18, 5 * unit);
  const rise = (volume.descending ? -volume.height : volume.height) / caps.length;
  const top = (x: number) => rise * (0.5 + x / run) + 85 * unit;
  function beam(
    dst: V[][],
    x0: number,
    x1: number,
    y: number,
    r: number,
    b0: number,
    b1: number,
    t0: number,
    t1: number,
  ) {
    // Above-floor railing cannot continue into a shortened floor cutout.
    // Clip the beam itself (not just the post centres), so its width and end
    // cap cannot penetrate the covering floor.
    if (volume.openingRatio != null && x1 > L * volume.openingRatio) {
      const rim = L * volume.openingRatio;
      const t = Math.max(0, (rim - x0) / (x1 - x0));
      const cutTop = t0 + (t1 - t0) * t;
      if (Math.max(t1, cutTop) > 0) {
        if (x0 >= rim) return;
        b1 = b0 + (b1 - b0) * t;
        t1 = cutTop;
        x1 = rim;
      }
    }
    const vs = [
      pos(x0, y - r, b0),
      pos(x1, y - r, b1),
      pos(x1, y + r, b1),
      pos(x0, y + r, b0),
      pos(x0, y - r, t0),
      pos(x1, y - r, t1),
      pos(x1, y + r, t1),
      pos(x0, y + r, t0),
    ];
    for (const f of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ])
      dst.push(f.map((i) => vs[i]));
  }
  const span = L - 2 * margin,
    count = Math.max(2, Math.min(160, 1 + Math.ceil(span / (13 * unit))));
  for (let i = 0; i < count; i++) {
    const x = margin + (span * i) / (count - 1),
      lo = rise * (1 + Math.min(caps.length - 1, Math.floor(x / run))) - 0.3 * unit;
    beam(posts, x - 0.78 * unit, x + 0.78 * unit, edge, 0.78 * unit, lo, lo, top(x), top(x));
  }
  beam(
    rail,
    margin - 1.6 * unit,
    L - margin + 1.6 * unit,
    edge,
    2.4 * unit,
    top(margin) - 0.4 * unit,
    top(L - margin) - 0.4 * unit,
    top(margin) + 3.6 * unit,
    top(L - margin) + 3.6 * unit,
  );
  return [posts, rail];
}
