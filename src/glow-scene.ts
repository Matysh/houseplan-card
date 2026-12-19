/**
 * Canonical Glow transport, source projection and SVG field shared by the
 * full plan and the opt-in static space card (#374).
 *
 * This module deliberately knows neither card class. Callers own configuration
 * snapshots and structural caches; the algorithms below own the meaning of a
 * light opening, one spatial source and one painted pool.
 */
import { nothing, svg, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { physicalSpaceRecord, PHYSICAL_PRESENTATION_FIELDS } from './structural-space-record';
import { interiorWindowLightPassages } from './interior-window-light';
import { closedDoorLightGeometry } from './closed-door-light';
import type { OpeningLeafPresentation } from './opening-symbol-placement';
import { maskProvenWindowPassages, opticalOpeningPosition } from './opening-optics';
import { motionOpeningFeatures, openingSlideDirection, type OpeningInterval } from './opening-features';
import {
  lightPass, resolvedLightSources, selectSpatialGlowSource,
} from './devices';
import {
  glowAlpha, isInteriorLightOpeningType, openingLightApertureLength,
  openingLightStateSignature, openingLightAmount, outlineWithout, pointInPolygon,
  quantizeOpeningLightAmount, resolveGlowAppearance, roomPoly,
} from './logic';
import {
  geometryAllRings, intersectionPaths, pointInOpaquePlanBody,
  scalePartitionOpeningCut, type PartitionOpeningCut,
} from './physical-geometry';
import { partitionOpeningCut } from './partition-openings';
import {
  geometryRoomOpeningInputs, type GeometryOpeningProjection,
} from './plan-geometry-preflight';
import {
  type LightSegment, polygonSegments, splitAtIntersections, visibilityPolygon,
} from './light-visibility';
import {
  openingWallIndex, recutWallBodiesGeometry, wallBodiesGeometry,
  type WallBodiesGeometryResult, type WallEntry,
} from './wall-thickness';
import type { DevItem, RoomCfg, SpaceModel } from './types';
import type { VirtualLightSnapshot } from './virtual-light-state';
import { contentFingerprint } from './visual-continuity';
import { directWallHeightFootprints } from './direct-wall-geometry';
import { difference, type Geom } from 'polyclip-ts';

/** 96 steps keep an unobstructed arc below a tenth of a tablet pixel. */
export const GLOW_ARC_STEPS = 96;
/** The visible penumbra is one screen-space hair, not plan-space masonry. */
export const GLOW_EDGE_FEATHER_PX = 2;
/** One calibrated monotonic field per source. */
export const GLOW_FALLOFF: readonly (readonly [number, number])[] = [
  [0, 1], [45, 0.88], [70, 0.62], [86, 0.32], [100, 0],
];
export const GLOW_FADE_MS = 500;

export type GlowClipGeometry = { lit: string[]; transport: string[] };

interface GlowAppearance {
  c: string;
  alpha: number;
  /** WebGL receives the linear dimmer, before SVG gamma and minimum opacity. */
  intensity: number;
}

export interface GlowCandidate {
  key: string;
  sourceEid: string;
  pos: { x: number; y: number };
  radius: number;
  appearance: GlowAppearance | null;
}

export interface GlowSpot {
  key: string;
  sourceEid: string;
  domId: number;
  entering: boolean;
  leaving: boolean;
  pos: { x: number; y: number };
  c: string;
  alpha: number;
  geometry: GlowClipGeometry | null;
  r: number;
}

export interface LightRoomPolygon {
  room: RoomCfg;
  poly: number[][];
}

export interface LightBarrierRevision {
  closedDoorPlacement?: OpeningLeafPresentation;
  geometryFingerprint: string;
  fingerprint: string;
  polygons: LightRoomPolygon[];
  passageStates: Array<{ opening: GeometryOpeningProjection; amount: number; closedDoor?: true; mask?: readonly OpeningInterval[] }>;
}

export interface LightBarrierScene {
  occluders: LightSegment[];
  floor: number[][][];
  fingerprint: string;
  masonryGeometry: unknown;
  opaqueBodies: number[][][];
  /** 3D only: finite low masonry left to height-aware ray/depth tests. */
  lowWalls?: readonly LowLightWall[];
}

/** Bound the visibility sweep by receivers, independently of lamp power.
 * The extra margin keeps free-arc chords beyond the furthest corner, even
 * with the strip's coarser angular sampling. All coordinates are plan units. */
export type LightBounds = readonly [number, number, number, number];
const receiverBounds = new WeakMap<LightBarrierScene, LightBounds>();
export function lightReceiverBounds(scene: LightBarrierScene, polygons: readonly LightRoomPolygon[]): LightBounds {
  const prior = receiverBounds.get(scene);
  if (prior) return prior;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  function include(x: number, y: number) {
    left = Math.min(left,x); top = Math.min(top,y);
    right = Math.max(right,x); bottom = Math.max(bottom,y);
  }
  for (const { poly } of polygons) for (const [x,y] of poly) include(x,y);
  for (const ring of scene.floor) for (const [x,y] of ring) include(x,y);
  for (const [ax,ay,bx,by] of scene.occluders) { include(ax,ay); include(bx,by); }
  const bounds: LightBounds = right > left && bottom > top ? [left,top,right-left,bottom-top] : [0,0,1,1];
  receiverBounds.set(scene, bounds);
  return bounds;
}

export function lightSweepRadius([left,top,width,height]: LightBounds, x: number, y: number): number {
  return 1.1 * Math.hypot(Math.max(Math.abs(x-left), Math.abs(x-left-width)),
    Math.max(Math.abs(y-top), Math.abs(y-top-height)));
}

export interface LowLightWall { a: readonly number[]; b: readonly number[]; height: number }

/**
 * One synchronous render reads the same scene for ordinary Glow and LED.
 * Share that read, including its content fingerprint, only inside the render.
 * Handlers, subsequent renders and exception paths never retain the memo:
 * in-place edits and changed opening states must still rebuild the revision.
 * #850: the same memo serves the pass's plan light resolution (`lightPass`,
 * keyed by roster, never by a space), so its rooms resolve the graph once.
 */
export class LightBarrierPass {
  private scenes: Map<SpaceModel, LightBarrierScene> | null = null;

  run<T>(render: () => T): T {
    const previous = this.scenes;
    lightPass.map = this.scenes = new Map();
    try { return render(); }
    finally { this.scenes.clear(); lightPass.map = this.scenes = previous; }
  }

  invalidate(space: SpaceModel): void {
    this.scenes?.delete(space);
  }

  read(space: SpaceModel, build: () => LightBarrierScene): LightBarrierScene {
    const retained = this.scenes?.get(space);
    if (retained) return retained;
    const scene = build();
    this.scenes?.set(space, scene);
    return scene;
  }
}

export interface LightZeroWalls {
  contour: number[][];
  barriers: number[][];
  transmissive: number[][];
}

export interface GlowRuntimeHost {
  window: () => Window;
  isConnected: () => boolean;
  requestUpdate: () => void;
  reducedMotion: () => boolean;
}

type GlowEntryBatch = { keys: Set<string>; raf: number };
type GlowFade = { frame: number | null; timer: number | null };

export interface GlowRuntimeState {
  clipCache: Map<string, GlowClipGeometry | null>;
  geometryWarnings: Set<string>;
  featherUnits: number | null;
  renderedSources: Map<string, number>;
  lastAppearance: Map<string, GlowAppearance>;
  enteringSources: Set<string>;
  enterBatches: Set<GlowEntryBatch>;
  collectingEntryBatch: GlowEntryBatch | null;
  fadeTimers: Map<string, GlowFade>;
  featherSuspendUntil: number;
  featherResumeTimer: number;
  sourceSeq: number;
}

type GlowHass = Record<string, unknown> & { states: Record<string, unknown> };

type SharedWallGeometry = Pick<WallBodiesGeometryResult,
  'status' | 'roomGeom' | 'roomComponents' | 'openingIndex' | 'depthUnits'
    | 'openingPadUnits'> & { sourceFingerprint?: string };

export function createGlowRuntimeState(): GlowRuntimeState {
  return {
    clipCache: new Map(),
    geometryWarnings: new Set(),
    featherUnits: null,
    renderedSources: new Map(),
    lastAppearance: new Map(),
    enteringSources: new Set(),
    enterBatches: new Set(),
    collectingEntryBatch: null,
    fadeTimers: new Map(),
    featherSuspendUntil: 0,
    featherResumeTimer: 0,
    sourceSeq: 0,
  };
}

export function readGlowClip(
  state: GlowRuntimeState, key: string,
): { hit: boolean; value: GlowClipGeometry | null } {
  if (!state.clipCache.has(key)) return { hit: false, value: null };
  const value = state.clipCache.get(key) ?? null;
  state.clipCache.delete(key);
  state.clipCache.set(key, value);
  return { hit: true, value };
}

export function writeGlowClip(
  state: GlowRuntimeState, key: string, value: GlowClipGeometry | null,
  limit = 256,
): void {
  state.clipCache.delete(key);
  state.clipCache.set(key, value);
  while (state.clipCache.size > limit) {
    const oldest = state.clipCache.keys().next().value;
    if (oldest === undefined) break;
    state.clipCache.delete(oldest);
  }
}

/** The exact spatial-source decision shared by both public cards. */
export function resolveGlowCandidates(input: {
  hass: GlowHass;
  devices: readonly DevItem[];
  virtualLights?: VirtualLightSnapshot | null;
  spaceId: string;
  defaultColor: string;
  paletteAlpha: number;
  defaultRadiusUnits: number;
  cellCm: number;
  gridPitch: number;
  position: (device: DevItem) => { x: number; y: number };
}): GlowCandidate[] {
  // #375: pass the array as-is — RESOLVED_LIGHT_CACHE is keyed by the array's
  // identity, so a fresh spread would guarantee a miss on every render.
  const sources = resolvedLightSources(
    input.hass, input.devices, null, input.virtualLights,
  ).filter((source) => source.device.space === input.spaceId);
  const byDevice = new Map<string, typeof sources>();
  for (const source of sources) {
    if (!source.device.id) continue;
    const current = byDevice.get(source.device.id) || [];
    current.push(source);
    byDevice.set(source.device.id, current);
  }
  const result: GlowCandidate[] = [];
  for (const device of input.devices) {
    if (!device.id || device.space !== input.spaceId) continue;
    const source = selectSpatialGlowSource(byDevice.get(device.id) || []);
    if (!source) continue;
    const appearance = resolveGlowAppearance(
      source.passive
        ? { state: source.on ? 'on' : 'off', attributes: {} }
        : input.hass.states[source.eid],
      device.marker?.glow_color,
      input.defaultColor,
    );
    const ownCm = Number(device.marker?.glow_radius_cm);
    const radius = Number.isFinite(ownCm) && ownCm > 0
      ? (ownCm / input.cellCm) * input.gridPitch
      : input.defaultRadiusUnits;
    result.push({
      key: `${input.spaceId}|${device.id}`,
      sourceEid: source.eid,
      pos: input.position(device),
      radius,
      appearance: appearance
        ? { c: appearance.c, alpha: glowAlpha(appearance.bri, input.paletteAlpha),
          intensity: appearance.bri * input.paletteAlpha }
        : null,
    });
  }
  return result;
}

/** LED emitters and decor do not change masonry; keep shared-geometry tags aligned. */
export function lightGeometryFingerprint(
  rawSpaceConfig: unknown, unitsPerCm: number,
): string {
  const geometry = physicalSpaceRecord(rawSpaceConfig, ...PHYSICAL_PRESENTATION_FIELDS);
  return contentFingerprint([geometry, unitsPerCm]);
}

/**
 * Resolve the part of a barrier revision that changes with an architectural
 * opening. The fingerprint is intentionally available before structural work.
 */
export function resolveLightBarrierRevision(input: {
  closedDoorPlacement?: OpeningLeafPresentation;
  rawSpaceConfig: unknown;
  space: SpaceModel;
  openings: readonly GeometryOpeningProjection[];
  cellCm: number;
  gridPitch: number;
  openingAmount: (opening: GeometryOpeningProjection) => number;
  openingIntervals?: (opening: GeometryOpeningProjection) => readonly OpeningInterval[];
  /** #850: the architectural fingerprint the caller remembers for this raw config and scale. */
  geometryFingerprint?: string;
}): LightBarrierRevision {
  const geometryFingerprint = input.geometryFingerprint ?? lightGeometryFingerprint(
    input.rawSpaceConfig, input.space.viewBasis?.sceneUnitsPerCm ?? input.gridPitch / input.cellCm,
  );
  const polygons = input.space.rooms.flatMap((room) => {
    const poly = roomPoly(room);
    return poly ? [{ room, poly }] : [];
  });
  const probe = Math.max(
    (10 / input.cellCm) * input.gridPitch,
    input.gridPitch * 0.5,
  );
  const onFloor = (point: number[]): boolean =>
    polygons.some(({ poly }) => pointInPolygon(point, poly));
  const passageStates = input.openings.flatMap<LightBarrierRevision['passageStates'][number]>((opening) => {
    if (!isInteriorLightOpeningType(String(opening.type))) return [];
    // Glass state never changes transport. Host/partial floor coverage is
    // proven on the structural cache miss below, before making any cut.
    if (opening.type === 'window') return [{ opening, amount: 1,
      mask: input.openingIntervals?.(opening) ?? [[0, 1]] as const }];
    const rad = (opening.angle * Math.PI) / 180;
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);
    const positive = onFloor([opening.rx + nx * probe, opening.ry + ny * probe]);
    const negative = onFloor([opening.rx - nx * probe, opening.ry - ny * probe]);
    const opticalAmount = openingLightAmount(opening, input.openingAmount(opening));
    // Distinguish an actually closed leaf from a small partial aperture which
    // rounds to zero under the unchanged optical quantisation policy.
    const closedDoor = opening.type === 'door' && opticalAmount === 0;
    return (positive && negative || closedDoor && (positive || negative)) ? [{
      opening,
      amount: quantizeOpeningLightAmount(opticalAmount),
      ...(closedDoor ? { closedDoor: true as const } : {}),
    }] : [];
  });
  const openingStateSignature = openingLightStateSignature(
    passageStates.map(({ opening, amount }) => ({
      id: opening.id,
      type: opening.type,
      contact: opening.contact,
      amount,
    })),
  );
  return {
    closedDoorPlacement: input.closedDoorPlacement ?? 'flat',
    geometryFingerprint,
    fingerprint: contentFingerprint([geometryFingerprint, openingStateSignature,
      passageStates.filter(({ opening }) => opening.opening_features !== undefined)
        .map(({ opening, amount, mask }) => {
          const motion = motionOpeningFeatures(opening);
          return [opening.id, amount, mask, motion?.mechanism === 'slide' && amount > 0 && amount < 1
            ? openingSlideDirection(motion) : null];
        }).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      passageStates.filter(state => state.closedDoor).map(({ opening }) =>
        [opening.id, motionOpeningFeatures(opening)?.mechanism || 'swing', input.closedDoorPlacement ?? 'flat']).sort((a, b) => String(a[0]).localeCompare(String(b[0])))]),
    polygons,
    passageStates,
  };
}

/**
 * Build the one canonical light transport scene after a caller-owned cache
 * miss. Full and static cards may supply different cache owners, never a
 * different barrier algorithm.
 */
export function buildLightBarrierScene(input: {
  space: SpaceModel;
  revision: LightBarrierRevision;
  walls: readonly WallEntry[];
  zeroWalls: LightZeroWalls;
  wallKeyPitch: number;
  cellCm: number;
  gridPitch: number;
  coordScale: number;
  sharedWallGeometry?: SharedWallGeometry | null;
  physicalBodies: (partitionCuts: PartitionOpeningCut[], cacheKey: string) => number[][][];
  /** Actual heights below the 3D cut, in the same units as the plan. */
  overpass?: { heights: ReadonlyMap<string, number>; cut: number; axes: number[][] };
}): LightBarrierScene {
  const { revision } = input;
  const cacheKey = `${input.space.id}|${revision.fingerprint}`;
  const outlineCuts: number[][] = [...input.zeroWalls.transmissive];
  const hasWindows = revision.passageStates.some(({ opening }) => opening.type === 'window');
  const windowIndex = hasWindows || revision.passageStates.some(state => state.closedDoor)
    ? input.sharedWallGeometry?.openingIndex || openingWallIndex(
    input.space.rooms, [...input.walls], input.zeroWalls.contour,
    input.wallKeyPitch, (input.gridPitch / input.cellCm), input.coordScale,
  ) : null;
  const openStates = revision.passageStates
    .filter(({ amount }) => amount > 0)
    .flatMap(({ opening, amount, mask }) => opening.type === 'window'
      ? windowIndex ? maskProvenWindowPassages(opening,
          interiorWindowLightPassages(opening, input.space, windowIndex), mask || [[0, 1]])
        .map(slice => ({ opening: slice, amount: 1 })) : []
      : [{ opening: opticalOpeningPosition(opening, amount), amount }]);
  const closed = revision.passageStates.flatMap(({ opening, closedDoor }) => {
    const geometry = closedDoor && windowIndex ? closedDoorLightGeometry(opening, input.space, windowIndex, revision.closedDoorPlacement) : null;
    return geometry ? [{ opening, geometry }] : [];
  });
  const apertures = [...openStates, ...closed.map(({ opening }) => ({ opening, amount: 1 }))];
  const passages = apertures.map(({ opening, amount }) => ({
    ...opening, rlen: openingLightApertureLength(opening.rlen, amount),
  }));
  const roomPassages = geometryRoomOpeningInputs(
    passages,
    input.space,
    [...input.walls],
    input.zeroWalls.contour,
    input.wallKeyPitch,
    (input.gridPitch / input.cellCm),
    input.coordScale,
  );
  for (const opening of roomPassages) {
    const rad = (opening.angle * Math.PI) / 180;
    const dx = (Math.cos(rad) * opening.length) / 2;
    const dy = (Math.sin(rad) * opening.length) / 2;
    outlineCuts.push([
      opening.x - dx, opening.y - dy,
      opening.x + dx, opening.y + dy,
    ]);
  }
  const partitionCuts = apertures.flatMap(({ opening, amount }) => opening.partitionHost
    ? [scalePartitionOpeningCut(partitionOpeningCut(opening.partitionHost), amount)] : []);
  let opaqueBodies = input.physicalBodies(partitionCuts, cacheKey);
  const occluders: LightSegment[] = [];
  const sharedFingerprint = input.sharedWallGeometry?.sourceFingerprint;
  const shared = input.sharedWallGeometry;
  // Static drawing may have no permanent passage, hence no retained opening
  // index. Reuse the window proof index for its alternate light cuts too.
  const recutBase = shared && windowIndex && !shared.openingIndex ? {
    status: shared.status, roomGeom: shared.roomGeom, roomComponents: shared.roomComponents,
    openingIndex: windowIndex, depthUnits: shared.depthUnits, openingPadUnits: shared.openingPadUnits,
  } : shared;
  const recut = recutBase
    && sharedFingerprint === revision.geometryFingerprint
    ? recutWallBodiesGeometry(recutBase, roomPassages, opaqueBodies)
    : null;
  const masonry = recut || (input.walls.length || opaqueBodies.length
    ? wallBodiesGeometry(
        input.space.rooms,
        [...input.walls],
        input.zeroWalls.contour,
        roomPassages,
        input.wallKeyPitch,
        (input.gridPitch / input.cellCm),
        input.coordScale,
        opaqueBodies,
      )
    : null);
  let masonryGeometry = masonry?.components.flatMap(component => component.geom) ?? [];
  let lowWalls: LowLightWall[] | undefined;
  if (input.overpass && masonry?.status === 'ok' && 'roomGeom' in masonry && masonry.roomGeom) {
    const levels = directWallHeightFootprints(masonry.roomGeom, input.overpass.heights, input.overpass.cut);
    if (levels.length) {
      // Reuse the canonical finite material domains, including optical cuts,
      // columns and tallest-owner junctions. Never erase a taller neighbour.
      const edges: LowLightWall[] = [];
      for (let i = 0; i < levels.length; i++) {
        const level = levels[i];
        if (level.height >= input.overpass.cut) continue;
        const taller = levels[i + 1]?.geometry;
        const cap = taller?.length ? difference(level.geometry as Geom, taller as Geom) : level.geometry;
        for (const ring of geometryAllRings(cap)) for (let j = 0; j < ring.length; j++) {
          const a = ring[j], b = ring[(j + 1) % ring.length];
          if (a[0] !== b[0] || a[1] !== b[1]) edges.push({ a, b, height: level.height });
        }
      }
      masonryGeometry = levels.find(level => level.height >= input.overpass!.cut)?.geometry ?? [];
      lowWalls = edges;
      opaqueBodies = []; // All remaining bodies, including columns, are in the footprint.
      outlineCuts.push(...input.overpass.axes);
    }
  }
  if (masonry && (masonry.status === 'ok' || masonry.status === 'degraded-extra')) {
    for (const ring of geometryAllRings(masonryGeometry)) {
        occluders.push(...polygonSegments(ring));
    }
  } else {
    for (const body of opaqueBodies) occluders.push(...polygonSegments(body));
  }
  const eps = input.gridPitch * 0.02;
  for (const { poly } of revision.polygons) {
    const segments = outlineCuts.length
      ? outlineWithout(poly, outlineCuts, eps)
      : polygonSegments(poly);
    for (const segment of segments) occluders.push(segment as LightSegment);
  }
  for (const barrier of input.zeroWalls.barriers) {
    occluders.push(barrier as LightSegment);
  }
  for (const { geometry } of closed) occluders.push(geometry.barrier);
  return {
    occluders: splitAtIntersections(occluders),
    floor: [...revision.polygons.map(({ poly }) => poly), ...closed.flatMap(({ geometry }) => geometry.floor)],
    fingerprint: revision.fingerprint,
    masonryGeometry: masonry && (masonry.status === 'ok' || masonry.status === 'degraded-extra')
      ? masonryGeometry
      : [],
    opaqueBodies,
    ...(lowWalls ? { lowWalls } : {}),
  };
}

export function buildGlowClipGeometry(input: {
  spaceId: string;
  source: { x: number; y: number };
  radius: number;
  scene: LightBarrierScene;
  polygons: readonly LightRoomPolygon[];
  onBoundsFailure?: (roomId: string, phase: string) => void;
}): GlowClipGeometry {
  const seen = visibilityPolygon(
    [input.source.x, input.source.y], input.radius,
    input.scene.occluders, GLOW_ARC_STEPS,
  );
  return {
    transport: seen.length >= 3 ? ['M ' + seen.map(point => point.join(' ')).join(' L ') + ' Z'] : [],
    lit: seen.length >= 3
      ? intersectionPaths([seen], input.scene.floor, {
          onBoundsFailure: ({ boundIndex, phase }) => {
            const room = input.polygons[boundIndex]?.room;
            input.onBoundsFailure?.(room?.id || `#${boundIndex}`, phase);
          },
        })
      : [],
  };
}

export function glowSourceInOpaqueBody(
  source: { x: number; y: number }, scene: LightBarrierScene,
): boolean {
  return pointInOpaquePlanBody(
    [source.x, source.y], scene.masonryGeometry, scene.opaqueBodies,
  );
}

function suspendGlowFeather(
  state: GlowRuntimeState, host: GlowRuntimeHost,
): void {
  if (host.reducedMotion()) return;
  const win = host.window();
  state.featherSuspendUntil = Math.max(
    state.featherSuspendUntil, Date.now() + GLOW_FADE_MS,
  );
  win.clearTimeout(state.featherResumeTimer);
  const resume = () => {
    state.featherResumeTimer = 0;
    if (Date.now() < state.featherSuspendUntil) {
      state.featherResumeTimer = win.setTimeout(
        resume, state.featherSuspendUntil - Date.now() + 17,
      );
      return;
    }
    state.featherSuspendUntil = 0;
    if (host.isConnected()) host.requestUpdate();
  };
  const delay = Math.max(0, state.featherSuspendUntil - Date.now()) + 17;
  state.featherResumeTimer = win.setTimeout(resume, delay);
}

/** All sources discovered by one render enter in one frame, not N renders. */
function scheduleGlowEntry(state: GlowRuntimeState, host: GlowRuntimeHost, key: string): void {
  let batch = state.collectingEntryBatch;
  if (!batch) {
    const next: GlowEntryBatch = { keys: new Set(), raf: 0 };
    state.collectingEntryBatch = next;
    state.enterBatches.add(next);
    next.raf = host.window().requestAnimationFrame(() => {
      if (!state.enterBatches.delete(next)) return;
      if (state.collectingEntryBatch === next) state.collectingEntryBatch = null;
      for (const source of next.keys) state.enteringSources.delete(source);
      if (next.keys.size && host.isConnected()) host.requestUpdate();
    });
    // Seal this synchronous render before other rAF callbacks can discover
    // new sources: those need their own next frame, not this earlier batch.
    queueMicrotask(() => {
      if (state.collectingEntryBatch === next) state.collectingEntryBatch = null;
    });
    batch = next;
  }
  batch.keys.add(key);
}

function forgetGlowEntry(state: GlowRuntimeState, host: GlowRuntimeHost, key: string): void {
  state.enteringSources.delete(key);
  for (const batch of state.enterBatches) {
    batch.keys.delete(key);
    if (batch.keys.size) continue;
    host.window().cancelAnimationFrame(batch.raf);
    state.enterBatches.delete(batch);
    if (state.collectingEntryBatch === batch) state.collectingEntryBatch = null;
  }
}

function cancelGlowFade(state: GlowRuntimeState, host: GlowRuntimeHost, key: string): void {
  const fade = state.fadeTimers.get(key);
  if (!fade) return;
  const win = host.window();
  if (fade.frame != null) win.cancelAnimationFrame(fade.frame);
  if (fade.timer != null) win.clearTimeout(fade.timer);
  state.fadeTimers.delete(key);
}

/** The 2.5D compositor owns the crossfade of the complete scene. */
export function settledGlowSource(
  state: GlowRuntimeState, host: GlowRuntimeHost, key: string, active: boolean,
): { domId: number; entering: false; leaving: false } | null {
  if (!active) {
    forgetGlowSource(state, host, key);
    return null;
  }
  cancelGlowFade(state, host, key);
  forgetGlowEntry(state, host, key);
  const domId = state.renderedSources.get(key) ?? ++state.sourceSeq;
  state.renderedSources.set(key, domId);
  return { domId, entering: false, leaving: false };
}

export function transitionGlowSource(
  state: GlowRuntimeState,
  host: GlowRuntimeHost,
  key: string,
  active: boolean,
): { domId: number; entering: boolean; leaving: boolean } | null {
  const win = host.window();
  let domId = state.renderedSources.get(key);
  if (active) {
    cancelGlowFade(state, host, key);
    if (domId == null) {
      suspendGlowFeather(state, host);
      domId = ++state.sourceSeq;
      state.renderedSources.set(key, domId);
      state.enteringSources.add(key);
      scheduleGlowEntry(state, host, key);
    }
    return { domId, entering: state.enteringSources.has(key), leaving: false };
  }
  if (domId == null) return null;
  forgetGlowEntry(state, host, key);
  if (!state.fadeTimers.has(key)) {
    suspendGlowFeather(state, host);
    const fade: GlowFade = { frame: null, timer: null };
    state.fadeTimers.set(key, fade);
    const finish = () => {
      if (state.fadeTimers.get(key) !== fade) return;
      cancelGlowFade(state, host, key);
      state.renderedSources.delete(key);
      state.lastAppearance.delete(key);
      if (host.isConnected()) host.requestUpdate();
    };
    const arm = () => {
      if (state.fadeTimers.get(key) !== fade) return;
      fade.frame = null;
      fade.timer = win.setTimeout(() => {
        fade.timer = null;
        if (state.fadeTimers.get(key) !== fade) return;
        if (host.reducedMotion() || win.document?.hidden) { finish(); return; }
        // A delayed render can reach its final opacity on the same frame as
        // this deadline. Allow the browser to paint it and emit transitionend
        // while the node is still connected.
        fade.frame = win.requestAnimationFrame(() => {
          if (state.fadeTimers.get(key) === fade) fade.frame = win.requestAnimationFrame(finish);
        });
        // A visible tab can be hidden after arming the final frame.
        fade.timer = win.setTimeout(finish, 100);
      }, GLOW_FADE_MS + 34);
    };
    // Render precedes the CSS transition's first painted frame. Retain the
    // node for the full fade after that paint, rather than racing it with a
    // render-time deadline. Reduced motion has no transition to await.
    if (host.reducedMotion()) arm();
    else fade.frame = win.requestAnimationFrame(() => {
      if (state.fadeTimers.get(key) !== fade) return;
      fade.frame = win.requestAnimationFrame(arm);
    });
  }
  return { domId, entering: false, leaving: true };
}

export function forgetGlowSource(
  state: GlowRuntimeState, host: GlowRuntimeHost, key: string,
): void {
  cancelGlowFade(state, host, key);
  forgetGlowEntry(state, host, key);
  state.renderedSources.delete(key);
  state.lastAppearance.delete(key);
}

export function forgetGlowSpace(
  state: GlowRuntimeState, host: GlowRuntimeHost, spaceId: string,
): void {
  const prefix = `${spaceId}|`;
  for (const key of [...state.renderedSources.keys()]) {
    if (key.startsWith(prefix)) forgetGlowSource(state, host, key);
  }
}

export function pruneGlowSources(
  state: GlowRuntimeState,
  host: GlowRuntimeHost,
  spaceId: string,
  seen: ReadonlySet<string>,
): void {
  const prefix = `${spaceId}|`;
  for (const key of [...state.renderedSources.keys()]) {
    if (key.startsWith(prefix) && !seen.has(key)) forgetGlowSource(state, host, key);
  }
}

export function disposeGlowRuntime(
  state: GlowRuntimeState, host: GlowRuntimeHost,
): void {
  const win = host.window();
  for (const key of state.fadeTimers.keys()) cancelGlowFade(state, host, key);
  for (const batch of state.enterBatches) win.cancelAnimationFrame(batch.raf);
  win.clearTimeout(state.featherResumeTimer);
  state.clipCache.clear();
  state.geometryWarnings.clear();
  state.fadeTimers.clear();
  state.enterBatches.clear();
  state.collectingEntryBatch = null;
  state.enteringSources.clear();
  state.renderedSources.clear();
  state.lastAppearance.clear();
  state.featherUnits = null;
  state.featherSuspendUntil = 0;
  state.featherResumeTimer = 0;
  state.sourceSeq = 0;
}

export function warnGlowGeometryFallback(
  state: GlowRuntimeState,
  spaceId: string,
  fingerprint: string,
  roomId: string,
  phase: string,
): void {
  const key = `${spaceId}|${fingerprint}|${roomId}`;
  if (state.geometryWarnings.has(key)) return;
  if (state.geometryWarnings.size >= 128) {
    const oldest = state.geometryWarnings.values().next().value;
    if (oldest) state.geometryWarnings.delete(oldest);
  }
  state.geometryWarnings.add(key);
  console.warn(
    `HOUSEPLAN GLOW GEOMETRY FALLBACK: #218, space ${spaceId}, room ${roomId}, phase ${phase}`,
  );
}

export function resolveGlowFeather(
  state: GlowRuntimeState,
  perUnit: number,
  allowRefresh: boolean,
): { feather: number; enabled: boolean } {
  const next = GLOW_EDGE_FEATHER_PX / 2 / (perUnit > 0 ? perUnit : 1);
  const enabled = allowRefresh && Date.now() >= state.featherSuspendUntil;
  if (state.featherUnits == null || enabled) state.featherUnits = next;
  return { feather: state.featherUnits ?? next, enabled };
}

/** One shared SVG field: one circle and one clip per source, one layer blur. */
export function renderGlowPools(input: {
  spots: readonly GlowSpot[];
  enabledClip?: readonly string[] | null;
  feather: number;
  featherEnabled: boolean;
  screenBlend: boolean;
}): TemplateResult {
  if (!input.spots.length) return svg`` as unknown as TemplateResult;
  const pad = input.feather * 4;
  const featherBox = input.spots.reduce((box, spot) => ({
    x: Math.min(box.x, spot.pos.x - spot.r - pad),
    y: Math.min(box.y, spot.pos.y - spot.r - pad),
    maxX: Math.max(box.maxX, spot.pos.x + spot.r + pad),
    maxY: Math.max(box.maxY, spot.pos.y + spot.r + pad),
    w: 0,
    h: 0,
  }), { x: Infinity, y: Infinity, maxX: -Infinity, maxY: -Infinity, w: 0, h: 0 });
  featherBox.w = featherBox.maxX - featherBox.x;
  featherBox.h = featherBox.maxY - featherBox.y;
  const enabledClip = input.enabledClip?.length ? input.enabledClip : null;
  return svg`<defs>
      ${repeat(input.spots, (spot) => spot.key, (spot) => {
        const id = spot.domId;
        return svg`
          <radialGradient id="hp-glow-${id}" gradientUnits="userSpaceOnUse"
            cx="${spot.pos.x}" cy="${spot.pos.y}" r="${spot.r}">
            ${GLOW_FALLOFF.map(([offset, scale]) => svg`
              <stop offset="${offset}%" stop-color="${spot.c}"
                stop-opacity="${(spot.alpha * scale).toFixed(4)}"></stop>`)}
          </radialGradient>
          ${spot.geometry ? svg`
            <clipPath id="hp-glowclip-${id}">
              <path class="glow-lit" d="${spot.geometry.lit.join(' ')}"
                clip-rule="evenodd" fill-rule="evenodd"></path>
            </clipPath>` : nothing}`;
      })}
      ${enabledClip ? svg`<clipPath id="hp-glow-enabled">${enabledClip.map((d) => svg`
        <path d=${d} clip-rule="evenodd" fill-rule="evenodd"></path>`)}
      </clipPath>` : nothing}
      <filter id="hp-glowfeather" filterUnits="userSpaceOnUse"
        x="${featherBox.x}" y="${featherBox.y}"
        width="${featherBox.w}" height="${featherBox.h}"
        color-interpolation-filters="sRGB">
        <feGaussianBlur stdDeviation="${input.feather.toFixed(4)}" edgeMode="none"></feGaussianBlur>
      </filter>
    </defs>
    <g class="glowlayer glow-pools-frame" data-hp="glow-layer" pointer-events="none" aria-hidden="true"
      filter=${input.featherEnabled ? 'url(#hp-glowfeather)' : nothing}>
      <g id="hp-room-light-pools" class="glow-pools ${input.screenBlend ? 'blend-screen' : 'blend-normal'}"
        data-blend=${input.screenBlend ? 'screen' : 'normal'}
        data-feather-px="${GLOW_EDGE_FEATHER_PX}"
        clip-path=${enabledClip ? 'url(#hp-glow-enabled)' : nothing}>
        ${repeat(input.spots, (spot) => spot.key, (spot) => svg`
          <g data-hp="glow-pool" data-entity=${spot.sourceEid} class="glow-spot ${spot.entering ? 'is-entering' : ''} ${spot.leaving ? 'is-leaving' : ''}"
            data-glow-spot="${spot.domId}" data-glow-source="${spot.sourceEid}">
            <circle class="glow-pool"
              cx="${spot.pos.x}" cy="${spot.pos.y}" r="${spot.r}"
              data-lit-parts="${spot.geometry?.lit.length || 0}"
              data-feather-px="${GLOW_EDGE_FEATHER_PX}"
              fill="url(#hp-glow-${spot.domId})"
              clip-path=${spot.geometry ? `url(#hp-glowclip-${spot.domId})` : nothing}></circle>
          </g>`)}
      </g>
    </g>` as unknown as TemplateResult;
}
