import type { PlanPoint } from './iso-projection';

type Ring = readonly PlanPoint[];
type Polygon = readonly Ring[];
type Bounds = readonly [left: number, top: number, right: number, bottom: number];

export function ringBounds(points: Ring): Bounds {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const [x, y] of points) {
    left = Math.min(left, x); top = Math.min(top, y);
    right = Math.max(right, x); bottom = Math.max(bottom, y);
  }
  return [left, top, right, bottom];
}

function overlaps(a: Bounds, b: Bounds): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

/** Bounding prefilter for exact clipping against normalized floor polygons.
 * A region outside a component's shell, or outside a hole, cannot interact
 * with that ring. Touching bounds are retained. The retained coordinates,
 * grouping and order do not change; the caller still runs the exact clip. */
export class Plan3dLocalPolygons {
  private readonly parts: { polygon: Polygon; rings: Bounds[] }[];
  private readonly bounds: Bounds;

  constructor(polygons: readonly Polygon[]) {
    this.parts = polygons.filter(polygon => polygon[0]?.length)
      .map(polygon => ({ polygon, rings: polygon.map(ringBounds) }));
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { rings: [[l, t, r, b]] } of this.parts) {
      left = Math.min(left, l); top = Math.min(top, t);
      right = Math.max(right, r); bottom = Math.max(bottom, b);
    }
    this.bounds = [left, top, right, bottom];
  }

  near(bounds: Bounds): Polygon[] {
    if (!overlaps(bounds, this.bounds)) return [];
    const result: Polygon[] = [];
    for (const { polygon, rings } of this.parts) {
      if (!overlaps(bounds, rings[0])) continue;
      const local = polygon.length > 1 ? polygon.filter((_ring, i) => i === 0 || overlaps(bounds, rings[i])) : polygon;
      result.push(local);
    }
    return result;
  }
}
