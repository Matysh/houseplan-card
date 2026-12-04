/**
 * #649 п.2 (docs/SUN.md «2.5D», docs/ISOMETRIC.md Stage 6): soft window light
 * along the real sun. The 3D light field uses the resulting world-space footprint.
 *
 * Numbers are the designer lab (sketch 07, `lightMode: 'sun'`, slider 72 %)
 * converted from its SVG units into H, the 2.5D wall height (lab H = 218.8).
 * The same exterior windows, wall faces, room contours and occluders as the
 * Flat rays feed it, so both views agree on WHERE light can fall.
 */
import { sunDirOnPlan, windowLit, windowWallInfo, type SunRoom, type SunWindow } from './sun';
import { directionalOccluders, floorMinusBodies, geometryOuterRings, polyclipPathD } from './physical-geometry';
import { intersection } from 'polyclip-ts';
import { resolveSunAccess, sunBarrierLines, type SunAccess } from './sun-access';
import type { ZeroWallResolution } from './zero-walls';

/** Lab `min(910, max(215, 408·(0.55 + 1.4·(1 − e/90)^1.6)))` in wall heights. */
export const ISO_SUN_LENGTH = Object.freeze({ base: 408 / 218.8, min: 215 / 218.8, max: 910 / 218.8 });
/** Depth of the light along the inward window normal, in plan units. */
export function isoSunDepth(elevation: number, wallHeight: number): number {
  const e = Math.min(90, Math.max(0, elevation));
  const k = ISO_SUN_LENGTH.base * (0.55 + 1.4 * Math.pow(1 - e / 90, 1.6));
  return wallHeight * Math.min(ISO_SUN_LENGTH.max, Math.max(ISO_SUN_LENGTH.min, k));
}

export interface IsoSunBeam {
  openingId: string;
  roomId: string;
  lightFloor: boolean;
  /** Inner-face corners of the opening. */
  a: [number, number];
  b: [number, number];
  /** Parallelogram offset: `a + shift` is the far corner (along the sun). */
  shift: [number, number];
  /** Inward normal and depth L: the gradient axis. */
  normal: [number, number];
  depth: number;
  clip: number[][];
  clipPolys?: number[][][];
  polys: number[][][];
}

export interface IsoSunInput {
  access?: SunAccess;
  rooms: SunRoom[];
  windows: SunWindow[];
  azimuth: number;
  elevation: number;
  northDeg: number;
  wallHeight: number;
  innerByRoom?: Record<string, number[][]>;
  wallDepthByOpening?: Record<string, number>;
  occluders?: number[][][];
  lightFloorRooms?: ReadonlySet<string>;
}

export interface IsoSunLight {
  openingId: string; roomId: string; interval: number;
  a: [number, number]; b: [number, number]; normal: [number, number];
  direction: [number, number, number]; bottom: number; top: number;
  receiverPaths: readonly string[];
}

/** A finite glass aperture illuminated by one infinitely distant sun.
 * Receivers and geometry, rather than a floor decal, determine the lit area. */
export type IsoSunLightInput = Pick<IsoSunInput, 'rooms' | 'windows' | 'access' | 'azimuth' | 'elevation'
  | 'northDeg' | 'wallHeight' | 'wallDepthByOpening'> & {
    aperturesByOpening?: Readonly<Record<string, readonly {
      start: number; end: number; bottom: number; top: number;
    }[] | undefined>>;
    sillHeightByOpening: Readonly<Record<string, number>>;
    topHeightByOpening: Readonly<Record<string, number>>;
    zeroWalls?: Pick<ZeroWallResolution, 'barriers' | 'contour'>;
  };

type SolarHost = {
  center: readonly [number, number];
  normal: readonly [number, number];
  tangent: readonly [number, number];
  halfDepth: number;
  halfLength: number;
};

/** These two-dimensional domains apply at every height. A ray between the
 * aperture and an indoor receiver cannot pass over a bodyless wall of the
 * same cut height as the aperture. Real masonry and furniture use GPU depth. */
function solarReceivers(room: SunRoom, host: SolarHost, barriers: readonly number[][],
  direction: readonly [number, number, number], top: number): string[] {
  const { center: [x, y], normal: [nx, ny], tangent: [ux, uy], halfDepth, halfLength } = host;
  const domains = [room.poly];
  if (halfDepth > 0) {
    let leftX = x, rightX = x, topY = y, bottomY = y;
    for (const [roomX, roomY] of room.poly) {
      leftX = Math.min(leftX, roomX); rightX = Math.max(rightX, roomX);
      topY = Math.min(topY, roomY); bottomY = Math.max(bottomY, roomY);
    }
    // Reserve about four mask texels along the opening tangent, bounded
    // to the adjacent jamb. A minimum of three units or half the wall
    // depth also covers thick reveals in small rooms. Only the receiver
    // mask widens; the exact aperture, room contour and reveal depth stay.
    const tileFeather = Math.hypot((rightX - leftX) * ux, (bottomY - topY) * uy) / 30;
    const reach = halfLength + Math.max(3, halfDepth, Math.min(halfLength, tileFeather));
    const left = [x - ux * reach, y - uy * reach];
    const right = [x + ux * reach, y + uy * reach];
    domains.push([left, right, [right[0] + nx * 2 * halfDepth, right[1] + ny * 2 * halfDepth],
      [left[0] + nx * 2 * halfDepth, left[1] + ny * 2 * halfDepth]]);
  }
  const blockers = barriers.flatMap(([ax, ay, bx, by]) => {
    const a = (ax - x) * nx + (ay - y) * ny, b = (bx - x) * nx + (by - y) * ny;
    // A barrier behind the emitting plane cannot shadow the aperture itself.
    if (Math.max(a, b) <= 1e-7) return [];
    if (Math.min(a, b) >= 0) return [[[ax, ay], [bx, by]]];
    const t = a / (a - b), intersection = [ax + (bx - ax) * t, ay + (by - ay) * t];
    return [a < 0 ? [intersection, [bx, by]] : [[ax, ay], intersection]];
  });
  const shadows = blockers.length
    ? directionalOccluders(blockers, [-direction[0], -direction[2]], top / direction[1]) : [];
  return domains.map(domain => polyclipPathD(floorMinusBodies(domain, shadows))).filter(Boolean);
}

export function computeIsoSunLights(input: IsoSunLightInput): IsoSunLight[] {
  if (!(input.elevation > 0) || !(input.wallHeight > 0)) return [];
  const toward = sunDirOnPlan(input.azimuth,input.northDeg);
  const elevation = Math.min(90,input.elevation)*Math.PI/180;
  const direction: [number,number,number] = [toward[0]*Math.cos(elevation),Math.sin(elevation),toward[1]*Math.cos(elevation)];
  const access = input.access ?? resolveSunAccess(input.rooms);
  const walls = input.zeroWalls;
  const barriers = walls ? sunBarrierLines(input.rooms, access, walls.barriers, walls.contour) : [];
  const roomsById = new Map(input.rooms.map(room => [room.id, room]));
  return input.windows.flatMap(w => {
    const info=windowWallInfo(w,input.rooms,6,access);
    const room = info && roomsById.get(info.roomId);
    if (!room || !info || !windowLit(info.normal,toward,input.elevation) || !(w.length>0)) return [];
    const normal: [number,number]=[-info.normal[0],-info.normal[1]];
    const apertures = input.aperturesByOpening?.[w.id] ?? [{
      start: 0, end: 1, bottom: Math.max(0, input.sillHeightByOpening[w.id] ?? 0),
      top: Math.min(input.wallHeight, input.topHeightByOpening[w.id] ?? 0),
    }];
    const spans = (w.mask ?? [[0, 1]]).flatMap(([lo, hi]) => apertures
      .map(section => ({ lo: Math.max(lo, section.start), hi: Math.min(hi, section.end),
        bottom: section.bottom, top: section.top }))
      .filter(section => section.hi > section.lo && section.top > section.bottom));
    if (!spans.length) return [];
    const rad=w.angle*Math.PI/180, ux=Math.cos(rad),uy=Math.sin(rad);
    const halfDepth=Math.max(0,input.wallDepthByOpening?.[w.id]??0)/2;
    // Start on the outside of the host so the whole transparent-door tunnel
    // is a receiver. Actual frames, sills and jambs are shadow casters.
    const x=w.x-normal[0]*halfDepth,y=w.y-normal[1]*halfDepth;
    const receiverPaths = solarReceivers(room, {
      center: [x, y], normal, tangent: [ux, uy], halfDepth, halfLength: w.length / 2,
    }, barriers, direction, Math.max(...spans.map(span => span.top)));
    if (!receiverPaths.length) return [];
    return spans.flatMap(({lo,hi,bottom,top},interval) => {
      if (![lo,hi].every(Number.isFinite)||lo<0||hi>1||!(hi>lo)) return [];
      const a: [number,number]=[x+ux*w.length*(lo-.5),y+uy*w.length*(lo-.5)];
      const b: [number,number]=[x+ux*w.length*(hi-.5),y+uy*w.length*(hi-.5)];
      return [{openingId:w.id,roomId:info.roomId,interval,a,b,normal,direction,bottom,top,receiverPaths}];
    });
  });
}

function intersectRings(a: number[][], b: number[][]): number[][][] {
  try {
    const close = (ring: number[][]) => [[...ring.map((p): [number, number] => [p[0], p[1]]), [ring[0][0], ring[0][1]] as [number, number]]];
    return intersection(close(a), close(b))
      .map((poly) => poly[0])
      .filter((ring) => Array.isArray(ring) && ring.length >= 4)
      .map((ring) => ring.slice(0, -1).map((p) => [p[0], p[1]]));
  } catch {
    return [];
  }
}

/** Pure geometry of every lit window's soft beam (ТЗ #649 п.2). */
export function computeIsoSunBeams(input: IsoSunInput): IsoSunBeam[] {
  if (!(input.elevation > 0) || !(input.wallHeight > 0)) return [];
  const toSun = sunDirOnPlan(input.azimuth, input.northDeg);
  const away: [number, number] = [-toSun[0], -toSun[1]];
  const depth = isoSunDepth(input.elevation, input.wallHeight);
  const out: IsoSunBeam[] = [];
  const access = input.access ?? resolveSunAccess(input.rooms);
  for (const w of input.windows) {
    if (!(w.length > 0)) continue;
    const info = windowWallInfo(w, input.rooms, 6, access);
    if (!info || !windowLit(info.normal, toSun, input.elevation)) continue;
    const room = input.rooms.find((r) => r.id === info.roomId);
    if (!room) continue;
    const clip = input.innerByRoom?.[info.roomId] || room.poly;
    const normal: [number, number] = [-info.normal[0], -info.normal[1]];
    const cos = away[0] * normal[0] + away[1] * normal[1];
    if (!(cos > 0)) continue;
    const rad = (w.angle * Math.PI) / 180;
    const hx = Math.cos(rad) * w.length / 2;
    const hy = Math.sin(rad) * w.length / 2;
    const d = Math.max(0, input.wallDepthByOpening?.[w.id] || 0) / 2;
    const cx = w.x + normal[0] * d;
    const cy = w.y + normal[1] * d;
    const a: [number, number] = [cx - hx, cy - hy];
    const b: [number, number] = [cx + hx, cy + hy];
    // Travel along the sun until the light is `depth` deep under the wall.
    const travel = depth / cos;
    const shift: [number, number] = [away[0] * travel, away[1] * travel];
    const intervals = w.mask ?? [[0, 1]];
    const masked = !(intervals.length === 1 && intervals[0][0] === 0 && intervals[0][1] === 1);
    // Keep the parent eligibility, gradient, depth and outer streak anchors.
    // Only its permitted aperture shares create illuminated geometry.
    let polys = intervals.flatMap(([lo, hi]) => {
      if (![lo, hi].every(Number.isFinite) || lo < 0 || hi > 1 || !(hi > lo)) return [];
      const start = lo === 0 ? a : [a[0] + 2 * hx * lo, a[1] + 2 * hy * lo];
      const end = hi === 1 ? b : [a[0] + 2 * hx * hi, a[1] + 2 * hy * hi];
      return intersectRings([start, end, [end[0] + shift[0], end[1] + shift[1]],
        [start[0] + shift[0], start[1] + shift[1]]], clip);
    });
    if (polys.length && input.occluders?.length) {
      const shadows = directionalOccluders(input.occluders, away, travel);
      polys = polys.flatMap((poly) => geometryOuterRings(floorMinusBodies(poly, shadows)));
    }
    if (!polys.length) continue;
    out.push({
      openingId: w.id, roomId: info.roomId, lightFloor: !!input.lightFloorRooms?.has(info.roomId),
      a, b, shift, normal, depth, clip, polys,
      // Clip sill glow/blur and original outer streaks too; no new streaks
      // are invented at an internal shade boundary.
      ...(masked ? { clipPolys: polys } : {}),
    });

  }
  return out;
}
