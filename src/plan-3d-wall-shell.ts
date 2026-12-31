import { difference, union, type Geom } from 'polyclip-ts';
import { isoOpeningMasonryBands, type IsoOpeningBasis, type IsoOpeningSurface } from './iso-openings';
import type { Plan3dVertex } from './plan-3d-mesh';
import { ringBounds } from './plan-3d-local-polygons';
import type { IsoOpeningRenderSurface } from './iso-scene-geometry';
import type { PlanPoint } from './iso-projection';

type WallFace = readonly (readonly Plan3dVertex[])[];
type Polygon = readonly (readonly PlanPoint[])[];
type Band = Readonly<{ polygons: readonly Polygon[]; low: number; high: number }>;
type Side = { a: PlanPoint; b: PlanPoint; low: number; high: number };
const SIDE_TOLERANCE = 1e-6;
export const WALL_CUT_TICKS = 100_000;
// Sample inside the masonry, past roundoff in both the shell and the finish.
const CAP_SAMPLE_INSET = 100 / WALL_CUT_TICKS;
const signedArea = (ring: readonly PlanPoint[]) => ring.reduce((area, [x, y], i) => {
  const [bx, by] = ring[(i + 1) % ring.length];
  return area + x * by - bx * y;
}, 0);

/** Wall cuts and opening bands compute the same junction via different floating
 * point expressions. Share those vertices before union: otherwise an invisible
 * crack becomes a full-height internal face in translucent masonry. This is
 * limited to arithmetic roundoff in the derived 3D mesh, not a plan/grid snap. */
function masonryJunctions(points: readonly PlanPoint[]) {
  const magnitude = points.reduce((m, [x, y]) => Math.max(m, Math.abs(x), Math.abs(y)), 1);
  const tolerance = magnitude * Number.EPSILON * 64;
  const buckets = new Map<string, PlanPoint[]>();
  const point = (p: PlanPoint): PlanPoint => {
    const ix = Math.floor(p[0] / tolerance), iy = Math.floor(p[1] / tolerance);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const found = buckets.get(`${ix + dx},${iy + dy}`)?.find(q =>
        Math.hypot(p[0] - q[0], p[1] - q[1]) <= tolerance);
      if (found) return found;
    }
    const key = `${ix},${iy}`, bucket = buckets.get(key) ?? [];
    bucket.push(p); buckets.set(key, bucket);
    return p;
  };
  return { point, tolerance };
}

function cleanRing(raw: readonly PlanPoint[], tolerance: number): PlanPoint[] {
  const ring = raw.filter((p, i) => !i || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > tolerance);
  if (ring.length > 1 && Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]) <= tolerance) ring.pop();
  // Boolean intersections can introduce another roundoff-sized step on an
  // otherwise straight face. It must not be interpreted as a vertical corner.
  for (let i = 0; ring.length >= 3 && i < ring.length; i++) {
    const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
    const dx = c[0] - a[0], dy = c[1] - a[1], length = Math.hypot(dx, dy);
    const along = (b[0] - a[0]) * dx + (b[1] - a[1]) * dy;
    if (length > tolerance && along >= 0 && along <= length * length
        && Math.abs((b[0] - a[0]) * dy - (b[1] - a[1]) * dx) <= tolerance * length) {
      ring.splice(i, 1); i = Math.max(-1, i - 2);
    }
  }
  return ring.length >= 3 ? [...ring, ring[0]] : [];
}

/** A slab sees only the masonry present at its height. Its boundary never
 * contains the hidden interface where an opening's apron or header meets
 * the rest of the wall. No camera-dependent geometry or pixels enter here. */
export function plan3dWallShell(
  walls: readonly Polygon[], openings: readonly IsoOpeningBasis[], height: number,
  heightFootprints?: readonly { height: number; polygons: readonly Polygon[] }[],
) {
  const masonry = openings.flatMap(opening => {
    return isoOpeningMasonryBands(opening).filter(body=>body.top>body.bottom);
  });
  const varied = !!heightFootprints?.length;
  const footprints = varied ? heightFootprints : [{ polygons: walls, height }];
  const junctions = masonryJunctions([...footprints.flatMap(footprint => footprint.polygons.flat(2)),
    ...masonry.flatMap(body => body.ring)]);
  const bodies = masonry.map(body => ({ ...body, ring: body.ring.map(junctions.point) }));
  const base: Band = { polygons: walls, low: 0, high: height };
  const levels = [...new Set([0, ...footprints.map(footprint => footprint.height),
    ...masonry.flatMap(body => [body.bottom, body.top])])].sort((a, b) => a - b);
  const bands: Band[] = [];
  try {
    for (let i = 1; i < levels.length; i++) {
      const low = levels[i - 1], high = levels[i];
      const cores = bodies.filter(body => body.bottom <= low && body.top >= high)
        .map(body => [[...body.ring, body.ring[0]]] as Geom);
      const footprint = footprints.find(item => item.height >= high)?.polygons ?? [];
      const joinedWalls = cores.length ? footprint.map(polygon => polygon.map(ring => ring.map(junctions.point))) : [];
      const merged = cores.length ? union(cores[0], ...cores.slice(1), ...joinedWalls as unknown as readonly Geom[]) : footprint;
      const geometry = merged.flatMap(polygon => {
        const [outer, ...holes] = polygon.map(ring => cleanRing(ring, junctions.tolerance));
        return outer?.length ? [[outer, ...holes.filter(ring => ring.length)]] : [];
      });
      bands.push({ polygons: geometry, low, high });
    }
    return { bands, joined: masonry.length > 0, varied };
  } catch {
    // Keep the original host and separate opening solids on unusual invalid
    // geometry; this is not a reason to fail the 3D view.
    const fallback = varied ? footprints.map(({ polygons, height }, index) =>
      ({ polygons, low: footprints[index - 1]?.height ?? 0, high: height })) : [base];
    return { bands: fallback, joined: false, varied };
  }
}

function rings(polygons: readonly Polygon[]) {
  return polygons.flatMap(polygon => polygon.flatMap((raw, i) => {
    const ring = raw.filter((point, j) => !j || point.some((n, k) => n !== raw[j - 1][k]));
    if (ring.length > 1 && ring[0].every((n, k) => n === ring[ring.length - 1][k])) ring.pop();
    if (ring.length < 3) return [];
    // Always keep material on the left of the directed exterior/inner edge.
    if ((signedArea(ring) > 0) !== (i === 0)) ring.reverse();
    return [ring];
  }));
}

export function plan3dWallSideFaces(bands: readonly Band[]): Plan3dVertex[][] {
  const runs = new Map<string, Side>();
  const faces: Plan3dVertex[][] = [];
  const push = ({ a: [ax, ay], b: [bx, by], low, high }: Side) =>
    faces.push([[ax, ay, low], [bx, by, low], [bx, by, high], [ax, ay, high]]);
  for (const { polygons, low, high } of bands) for (const ring of rings(polygons)) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const key = a + '>' + b;
      const last = runs.get(key);
      if (last?.high === low) last.high = high;
      else {
        if (last) push(last);
        runs.set(key, { a, b, low, high });
      }
    }
  }
  for (const run of runs.values()) push(run);
  return faces;
}

/** An open passage has no finish on a neighbouring wall that continues
 * beyond the cut. Only the exposed ends of its host own jamb material. */
export function plan3dOpeningSurfaces(
  bands: readonly Band[], surfaces: readonly IsoOpeningRenderSurface[],
): readonly IsoOpeningRenderSurface[] {
  const isPassageJamb = (surface: IsoOpeningRenderSurface) =>
    surface.type === 'passage' && surface.kind === 'jamb-reveal' && surface.points?.length === 4;
  if (!surfaces.some(isPassageJamb)) return surfaces;
  const sides = plan3dWallSideFaces(bands);
  return surfaces.flatMap(surface => {
    if (!isPassageJamb(surface)) return [surface];
    const [{ point: [ax, ay], z: bottom }, { point: [bx, by] }, { z: top }] = surface.points!;
    const width = Math.hypot(bx - ax, by - ay);
    if (width <= SIDE_TOLERANCE) return [];
    const dx = (bx - ax) / width, dy = (by - ay) / width;
    const pointAt = (distance: number, z: number) => ({
      point: [ax + distance * dx, ay + distance * dy] as PlanPoint, z,
    });
    return sides.flatMap(([a, b, [, , high]]) => {
      if ([a, b].some(([x, y]) => Math.abs((x - ax) * dy - (y - ay) * dx) > SIDE_TOLERANCE)) return [];
      const along = ([x, y]: Plan3dVertex) => (x - ax) * dx + (y - ay) * dy;
      const start = Math.min(along(a), along(b)), end = Math.max(along(a), along(b));
      const low = Math.max(bottom, a[2]), cut = Math.min(top, high);
      if (start < -SIDE_TOLERANCE || end > width + SIDE_TOLERANCE
          || end - start <= SIDE_TOLERANCE || cut - low <= SIDE_TOLERANCE) return [];
      if (start <= SIDE_TOLERANCE && end >= width - SIDE_TOLERANCE && low === bottom && cut === top)
        return [surface];
      const left = Math.max(0, start), right = Math.min(width, end);
      return [{ ...surface, points: [pointAt(left, low), pointAt(right, low), pointAt(right, cut), pointAt(left, cut)] }];
    });
  });
}

type SideRegion = [left: number, right: number, bottom: number, top: number];

/** Split on the face plane, leaving one owner for every pixel of masonry. */
function splitWallSide(face: Plan3dVertex[], masks: readonly Plan3dVertex[][], directed = false) {
  const [[ax, ay, low], [bx, by], [, , high]] = face;
  const length = Math.hypot(bx - ax, by - ay);
  if (length <= SIDE_TOLERANCE) return { covered: [], exposed: [face] };
  const dx = (bx - ax) / length, dy = (by - ay) / length;
  const between = (min: number, max: number, value: number) => Math.max(min, Math.min(max, value));
  const nonempty = ([l, r, b, t]: SideRegion) => r - l > SIDE_TOLERANCE && t - b > SIDE_TOLERANCE;
  let pieces: SideRegion[] = [[0, length, low, high]];
  const covered: SideRegion[] = [];
  for (const [a, b, c, d] of masks) {
    const bottom = Math.min(a[2], b[2], c[2], d[2]), top = Math.max(a[2], b[2], c[2], d[2]);
    if (bottom >= high || top <= low) continue;
    if (directed && (b[0] - a[0]) * dx + (b[1] - a[1]) * dy <= 0) continue;
    if ([a, b, c, d].some(([x, y]) => Math.abs((x - ax) * dy - (y - ay) * dx) > SIDE_TOLERANCE)) continue;
    const along = ([x, y]: Plan3dVertex) => (x - ax) * dx + (y - ay) * dy;
    const distances = [a, b, c, d].map(along);
    const left = Math.min(...distances), right = Math.max(...distances);
    pieces = pieces.flatMap(piece => {
      const [l, r, b, t] = piece;
      const x0 = between(l, r, left), x1 = between(l, r, right);
      const z0 = between(b, t, bottom), z1 = between(b, t, top);
      if (!nonempty([x0, x1, z0, z1])) return [piece];
      covered.push([x0, x1, z0, z1]);
      return ([[l, x0, b, t], [x1, r, b, t], [x0, x1, b, z0], [x0, x1, z1, t]] satisfies SideRegion[]).filter(nonempty);
    });
    if (!pieces.length) break;
  }
  if (!covered.length) return { covered: [], exposed: [face] };
  const at = (d: number, z: number): Plan3dVertex => d === 0 ? [ax, ay, z]
    : d === length ? [bx, by, z] : [ax + d * dx, ay + d * dy, z];
  const quad = ([l, r, b, t]: SideRegion) => [at(l, b), at(r, b), at(r, t), at(l, t)];
  return { covered: covered.map(quad), exposed: pieces.map(quad) };
}

/** Opening reveals own their coplanar area on the masonry side. */
export function plan3dCladWallSides(
  bands: readonly Band[], surfaces: readonly IsoOpeningSurface[],
): Plan3dVertex[][] {
  const jambs = surfaces.flatMap(surface => surface.kind === 'jamb-reveal' && surface.points?.length === 4
    ? [surface.points.map(({ point: [x,y], z }): Plan3dVertex => [x,y,z])] : []);
  const faces = plan3dWallSideFaces(bands);
  return jambs.length ? faces.flatMap(face => splitWallSide(face, jambs).exposed) : faces;
}

/** A standing face is ordinary only where the intact shell exposed the same
 * outward face. A camera cut can reveal part of a quad at an authored step or
 * beside a jamb, so classify the overlap in distance and height. */
export function plan3dSplitCutWallSides(faces: readonly Plan3dVertex[][], intact: readonly Plan3dVertex[][]) {
  const sides: Plan3dVertex[][] = [], sections: Plan3dVertex[][] = [];
  for (const face of faces) {
    const { covered, exposed } = splitWallSide(face, intact, true);
    sides.push(...covered);
    sections.push(...exposed);
  }
  return { sides, sections };
}

type Span = [start: number, end: number];

/** Project a polygon onto a line, keeping holes through the even–odd rule. */
function lineSpans(loops: readonly (readonly (readonly number[])[])[],
  project: (point: readonly number[]) => { t: number; n: number }, includeBoundary = false): Span[] {
  const crossings: number[] = [];
  const spans: Span[] = [];
  for (const ring of loops) {
    if (ring.length < 3) continue;
    let a = project(ring[ring.length - 1]);
    for (const point of ring) {
      const b = project(point);
      if (includeBoundary && a.n === 0 && b.n === 0) spans.push([a.t, b.t]);
      // Half-open vertex rule: touching a corner alone consumes no span.
      else if ((a.n > 0) !== (b.n > 0)) crossings.push(a.t + (b.t - a.t) * a.n / (a.n - b.n));
      a = b;
    }
  }
  crossings.sort((a, b) => a - b);
  for (let i = 1; i < crossings.length; i += 2) spans.push([crossings[i - 1], crossings[i]]);
  return spans;
}

/** Find the nearest upper surface just inside each stretch of the cut.
 * A jamb may split the side below that surface. Its own height is no limit
 * on where to look for the cap, and rounded outer edges need not coincide. */
export function plan3dMatchCutWallCaps<Paint>(sections: readonly Plan3dVertex[][],
  caps: ReadonlyMap<Paint, readonly WallFace[]>) {
  const capsByHeight = new Map<number, { paint: Paint; face: WallFace; bounds: ReturnType<typeof ringBounds> }[]>();
  for (const [paint, faces] of caps) for (const face of faces) {
    const height = face[0][0][2];
    const level = capsByHeight.get(height) ?? [];
    level.push({ paint, face, bounds: ringBounds(face[0].map(([x, y]) => [x, y])) });
    capsByHeight.set(height, level);
  }
  const levels = [...capsByHeight].sort(([a], [b]) => a - b);
  const matched = new Map<Paint, Plan3dVertex[][]>();
  const plain: Plan3dVertex[][] = [];
  for (const section of sections) {
    const [[ax, ay, low], [bx, by], [, , high]] = section;
    const length = Math.hypot(bx - ax, by - ay);
    if (length <= SIDE_TOLERANCE) {
      plain.push(section);
      continue;
    }
    const dx = (bx - ax) / length, dy = (by - ay) / length;
    const left = Math.min(ax, bx) - dy * CAP_SAMPLE_INSET, right = Math.max(ax, bx) - dy * CAP_SAMPLE_INSET;
    const top = Math.min(ay, by) + dx * CAP_SAMPLE_INSET, bottom = Math.max(ay, by) + dx * CAP_SAMPLE_INSET;
    const project = ([x, y]: readonly number[]) => ({
      t: (x - ax) * dx + (y - ay) * dy,
      // In an oriented wall ring, the masonry is on the left.
      n: (y - ay) * dx - (x - ax) * dy - CAP_SAMPLE_INSET,
    });
    const at = (t: number, z: number): Plan3dVertex => t === 0 ? [ax, ay, z]
      : t === length ? [bx, by, z] : [ax + t * dx, ay + t * dy, z];
    const quad = (l: number, r: number) => [at(l, low), at(r, low), at(r, high), at(l, high)];
    let remaining: Span[] = [[0, length]];
    for (const [height, level] of levels) {
      if (!remaining.length) break;
      if (height < high) continue;
      for (const { paint, face, bounds: [l,t,r,b] } of level) {
        if (!remaining.length) break;
        if (l > right || r < left || t > bottom || b < top) continue;
        for (const [start, end] of lineSpans(face, project)) {
          remaining = remaining.flatMap(([l, r]): Span[] => {
            const from = Math.max(start, l), to = Math.min(end, r);
            if (to - from <= SIDE_TOLERANCE) return [[l, r]];
            const owned = matched.get(paint) ?? [];
            owned.push(quad(from, to));
            matched.set(paint, owned);
            const rest: Span[] = [];
            if (from - l > SIDE_TOLERANCE) rest.push([l, from]);
            if (r - to > SIDE_TOLERANCE) rest.push([to, r]);
            return rest;
          });
        }
      }
    }
    plain.push(...remaining.map(([l, r]) => quad(l, r)));
  }
  return { plain, matched };
}

/** The higher slab owns any area still covered at the height step. */
export function plan3dWallCaps(bands: readonly Band[], varied = false): Band[] {
  const top = bands[bands.length - 1];
  if (!top) return [];
  if (!varied) return [top];
  return bands.flatMap((band, index) => {
    const higher = bands[index + 1];
    if (!higher?.polygons.length || !band.polygons.length) return [band];
    const [base, ...rest] = band.polygons;
    try {
      const area = rest.length ? union(base as Geom, ...rest as unknown as readonly Geom[]) : base;
      return [{ ...band, polygons: difference(area as Geom, ...higher.polygons as unknown as readonly Geom[]) }];
    } catch {
      return [];
    }
  });
}

// The wall continues below floor level beside a stairwell. Only the part
// of the base that still meets the floor should have an outline.
// The camera-cut wall union rounds each plan coordinate to 1e-5 scene units.
// Allow that roundoff, not a physical gap between the wall and the stair.
const WELL_CONTACT_ROUNDOFF = 1e-5;

interface WellBounds {
  ring: readonly PlanPoint[];
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function floorEdge([x, y]: PlanPoint, [bx, by]: PlanPoint, wells: readonly WellBounds[]): number[] {
  const length = Math.hypot(bx - x, by - y);
  if (length <= SIDE_TOLERANCE) return [];
  const dx = (bx - x) / length, dy = (by - y) / length;
  const cuts: [number, number][] = [];
  const cut = (a: number, b: number) => {
    const start = Math.max(0, Math.min(a, b)), end = Math.min(length, Math.max(a, b));
    if (end - start > SIDE_TOLERANCE) cuts.push([start, end]);
  };
  for (const { ring, left, right, top, bottom } of wells) {
    if (left > Math.max(x, bx) || right < Math.min(x, bx)
        || top > Math.max(y, by) || bottom < Math.min(y, by)) continue;
    const spans = lineSpans([ring], ([u, v]) => {
      const across = (u - x) * dy - (v - y) * dx;
      return { t: (u - x) * dx + (v - y) * dy,
        n: Math.abs(across) <= WELL_CONTACT_ROUNDOFF ? 0 : across };
    }, true);
    for (const [start, end] of spans) cut(start, end);
  }
  if (!cuts.length) return [x, 0, y, bx, 0, by];
  const ink: number[] = [];
  let cursor = 0;
  for (const [start, end] of cuts.sort((a, b) => a[0] - b[0])) {
    if (start - cursor > SIDE_TOLERANCE)
      ink.push(x + cursor * dx, 0, y + cursor * dy, x + start * dx, 0, y + start * dy);
    cursor = Math.max(cursor, end);
  }
  if (length - cursor > SIDE_TOLERANCE) ink.push(x + cursor * dx, 0, y + cursor * dy, bx, 0, by);
  return ink;
}

export function plan3dWallInk(bands: readonly Band[], varied = false, wells: readonly (readonly PlanPoint[])[] = [],
  caps = plan3dWallCaps(bands, varied)) {
  const bounds = wells.map(ring => {
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const [x, y] of ring) {
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
    const margin = WELL_CONTACT_ROUNDOFF;
    return { ring, left: left - margin, right: right + margin, top: top - margin, bottom: bottom + margin };
  });
  const contour = (band: Band | undefined, height: number): number[] => band ? rings(band.polygons).flatMap(ring =>
    ring.flatMap(([x, y], i) => {
      const [bx, by] = ring[(i + 1) % ring.length];
      if (height === 0 && bounds.length) return floorEdge([x, y], [bx, by], bounds);
      return [x, height, y, bx, height, by];
    })) : [];
  const vertical: number[] = [];
  const corners = new Map<string, { x: number; y: number; low: number; high: number }>();
  const push = ({ x, y, low, high }: { x: number; y: number; low: number; high: number }) =>
    vertical.push(x, low, y, x, high, y);
  for (const { polygons, low, high } of bands) for (const ring of rings(polygons)) {
    ring.forEach(([x, y], i) => {
      const [ax, ay] = ring[(i + ring.length - 1) % ring.length], [bx, by] = ring[(i + 1) % ring.length];
      const ux = x - ax, uy = y - ay, vx = bx - x, vy = by - y;
      const length = Math.hypot(ux, uy) * Math.hypot(vx, vy);
      if (!(length > 0) || (ux * vx + uy * vy) / length >= .95) return;
      const key = x + ',' + y, run = corners.get(key);
      if (run?.high === low) run.high = high;
      else {
        if (run) push(run);
        corners.set(key, { x, y, low, high });
      }
    });
  }
  for (const run of corners.values()) push(run);
  return { cap: caps.flatMap(band => contour(band, band.high)),
    base: contour(bands[0], 0), vertical };
}
