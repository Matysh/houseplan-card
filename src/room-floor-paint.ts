/** Presentation floor only. Clean area, light geometry and storage stay separate. */
import { difference, union, type Geom } from 'polyclip-ts';
import { BOOLEAN_COORD_QUANTUM, polyclipPathD } from './physical-geometry';
import type { OpeningTunnelGeometry } from './wall-thickness';
import { subtractLocalWallGeometry } from './wall-local-boolean';

export interface RoomFloorSeed { id: string; geom: Geom }
export interface RoomFloorPaint {
  /** The same rings used by the SVG path, retained for native triangulation. */
  geometry: ReturnType<typeof union>;
  path: string;
  basePath: string;
  bounds: [number, number, number, number];
  extended: boolean;
}
const polygon = (points: number[][]): Geom => [[[
  ...points.map(p => [p[0], p[1]] as [number, number]), [points[0][0], points[0][1]],
]]];
export function roomFloorGeometry(poly: number[][], holes: number[][][], clean?: Geom | null): Geom {
  const base = clean || polygon(poly);
  return holes.length ? difference(base, ...holes.map(polygon)) : base;
}

type Multi = ReturnType<typeof union>;

/** Match both sides of a coincident boundary in the same integer space.
 * Applied only when the ordinary sweep cannot close a ring: source geometry
 * and successful exact paint are unchanged. */
function paintCoordinates(geom: Geom, coordinate: (n: number) => number): Multi {
  const multi = geom.length && typeof geom[0][0][0] === 'number' ? [geom] as Multi : geom as Multi;
  return multi.map(part => part.map(ring => ring.map(([x, y]) => [coordinate(x), coordinate(y)])));
}

/** One geometry-only build per physical epoch. Faces are already associated,
 * de-duplicated and split at the wall axis by the canonical opening index.
 * Subtract their whole domain before assigning it: a nested room must not
 * double-paint the exterior half owned by its child. Foreign masonry stays
 * opaque even where another host's opening occupies the same coordinates.
 */
export function buildRoomFloorPaint(seeds: readonly RoomFloorSeed[],
  openings: readonly { rx: number; ry: number; angle: number }[],
  tunnels: readonly (OpeningTunnelGeometry | null)[], blockers: readonly Geom[] = [],
): Map<string, RoomFloorPaint> {
  const owned = new Map<string, Geom[]>(), all: Geom[] = [];
  for (let i = 0; i < openings.length; i++) {
    const opening = openings[i], angle = opening.angle * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    for (const face of tunnels[i]?.faces || []) for (const contour of face.contours) {
      if (contour.length < 3) continue;
      const geom = polygon(contour.map(([x, y]) => [opening.rx + cos * x - sin * y, opening.ry + sin * x + cos * y]));
      all.push(geom); const list = owned.get(face.roomId) || []; list.push(geom); owned.set(face.roomId, list);
    }
  }
  const out = new Map<string, RoomFloorPaint>();
  const makeDomain = (faces: readonly Geom[]) => faces.length ? union(faces[0], ...faces.slice(1)) : [];
  const normalize = (geom: Geom) => paintCoordinates(geom, n => {
    const ticks = Math.round(n / BOOLEAN_COORD_QUANTUM);
    if (!Number.isSafeInteger(ticks)) throw new RangeError('Floor paint coordinate outside the finite precision range');
    return ticks;
  });
  let exactDomain: Multi | null;
  try { exactDomain = makeDomain(all); }
  catch { exactDomain = null; }
  const masonry = blockers.flatMap<Multi[number]>(geom =>
    geom.length && typeof geom[0][0][0] === 'number' ? [geom as Multi[number]] : geom as Multi);
  let normalizedDomain: Multi | undefined, normalizedMasonry: Multi | undefined;
  const paint = (base: Geom, domain: Multi, faces: Geom[], obstacles: Multi): Multi => {
    // Distant disconnected rings cannot affect the local difference.
    let geom = domain.length ? subtractLocalWallGeometry(base, domain) : base;
    if (faces.length) {
      geom = union(geom, ...faces);
      if (obstacles.length) geom = subtractLocalWallGeometry(geom, obstacles);
    }
    return geom as Multi;
  };
  for (const seed of seeds) {
    const faces = owned.get(seed.id) || [];
    let geometry: Multi | undefined;
    if (exactDomain) {
      try { geometry = paint(seed.geom, exactDomain, faces, masonry); }
      catch { /* Retry only the failed render, from all of its unmodified inputs. */ }
    }
    if (!geometry) {
      normalizedDomain ??= makeDomain(all.map(normalize));
      normalizedMasonry ??= normalize(masonry);
      geometry = paintCoordinates(paint(normalize(seed.geom), normalizedDomain, faces.map(normalize), normalizedMasonry),
        ticks => ticks * BOOLEAN_COORD_QUANTUM);
    }
    const points = geometry.flat(2);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of points) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    out.set(seed.id, { geometry, path: polyclipPathD(geometry), basePath: polyclipPathD(seed.geom), extended: !!faces.length,
      bounds: points.length ? [x0 - 1, y0 - 1, x1 - x0 + 2, y1 - y0 + 2] : [0, 0, 1, 1] });
  }
  return out;
}
