/**
 * Structural geometry and projected bounds shared by the 3D scene,
 * the geometry worker and the interactive controls.
 */
import { markerHeightGeometry } from './marker-height';
import { spaceOpeningHeightDefault } from './opening-height-defaults';
import { directCutawayParts, directWallHeightFootprints } from './direct-wall-geometry';
import { buildOpeningDimensionContext, resolveOpeningDimensions } from './opening-dimensions';
import { geometryPartitionOpeningCuts, geometryRoomOpeningInputs } from './plan-geometry-preflight';
import { ISO_ICON_SCALE } from './iso-tiles';
import { ISO_LAB_OPENINGS } from './iso-lab-camera';
import { isoMarkerOccluded } from './iso-marker-context';
import type { ContactMasonry } from './device-contact-walls';
import { openingWindowHandleSides, type ResolvedOpeningVisual } from './opening-features';
import { clampScale, fitView, formatPlanDimension, islandsOf, roomPoly, type SpaceDisplay } from './logic';
import {
  ISO_CAMERA,
  sceneWallSectionHeight,
  projectedFrame, projectPlanPoint, isoCameraFor, isoPerspectiveCamera, isoFloorMatrix, isoLocalPlaneCss, type PlanPoint, type ScenePoint, type IsoCamera,
} from './iso-projection';
import { planRotation, type PlanRotation } from './view-frame';
import {
  buildIsoFloorGeometry, buildIsoWallGeometry, isoGeometryFingerprint,
  type IsoFloorGeometry, type IsoWallGeometry,
} from './iso-walls';
import {
  ISO_OPENING_GEOMETRY_POLICY, buildIsoOpeningBasis, isoOpeningBounds, projectIsoOpening,
  projectIsoOpeningStructure, isoOpeningMasonry, isoOpeningMasonryBands, resolveIsoDecoration,
  type IsoDecorationLayers, type IsoOpeningBasis, type IsoOpeningPanel,
  type IsoOpeningGeometryPolicy, type IsoOpeningSurface,
} from './iso-openings';
import {
  resolveIsoOverlayOwner, resolveIsoOverlayPlacement,
  type IsoOverlayPlacement, type IsoOverlayRoom, type IsoRaisedOverlayKind,
} from './iso-overlays';
import {
  floorFootprintGeometry, openingInnerFaceOffsetFromIndex,
  openingWallIndex as buildOpeningWallIndex, resolveOpeningWallAssociation,
  wallBodiesGeometry, openingWallFaceHalfDepth,
  type OpeningWallIndex, type WallEntry,
} from './wall-thickness';
import { effectiveSwingDoorPosition, openingSwingDepth, OPENING_LOCK_DIAMETER_RATIO, OPENING_LOCK_OUTLINE_RATIO } from './opening-symbol-placement';
import { partitionOpeningFace } from './partition-openings';
import { openingLockFloorPlacement } from './opening-symbol-placement';
import { physicalBodyParts, type PartitionOpeningCut } from './physical-geometry';
import { legacyViewCoordinateBasis, PLAN_FLOOR_EDGE_RENDER, PLAN_RAISED_OVERLAY_RENDER } from './view-coordinate-basis';
import { iconUnit, type Rect } from './space-geometry';
import { lruRead, lruWrite } from './card-runtime';
import type { ResolvedDevicePresentation } from './device-presentation';
import { conservativeTextAdvance, ISO_TEXT_ADVANCE, isoDeviceFitInputs, nominalDeviceCore } from './iso-overlay-fit-inputs';
import type { RenderOpening } from './interaction-types';
import type { DevItem, RoomCfg, SpaceModel, OpeningFeatures } from './types';

export type IsoOpeningRenderSurface = IsoOpeningSurface & {
  id: string;
  sourceIndex: number;
  type: string;
  leaf?: number;
};

export type IsoOverlayRenderEntry = {
  id: string;
  kind: IsoRaisedOverlayKind;
  placement: IsoOverlayPlacement;
  /** Screen-facing HTML footprint around visualScene, in scene units. */
  screenHalfSize: PlanPoint;
  /**
   * #711: the footprint the layout sees. For a device it is the state-free tile —
   * value text and badges change with HA state, and the owner's rule is that a
   * device never moves because its state changed. Absent means screenHalfSize.
   */
  layoutHalfSize?: PlanPoint;
};

const layoutHalfSizeOf = (entry: IsoOverlayRenderEntry): PlanPoint =>
  entry.layoutHalfSize ?? entry.screenHalfSize;

/** #711: the tile of a device without anything its HA state writes on it. */
const stateFreePresentation = (
  presentation: ResolvedDevicePresentation,
): ResolvedDevicePresentation => ({
  ...presentation,
  valueText: null, valueFullText: null, valueBadge: null, tempText: null, humText: null,
});

export type IsoOverlayRenderScene = {
  devices: ReadonlyMap<string, IsoOverlayPlacement>;
  rooms: ReadonlyMap<RoomCfg, IsoOverlayPlacement>;
  locks: ReadonlyMap<string, IsoOverlayPlacement>;
  entries: readonly IsoOverlayRenderEntry[];
  /** Internal memo key for the complete raised-overlay layout. */
  layoutSignature: string;
};

/**
 * CSS-derived, deliberately conservative footprint constants. The invisible
 * footprint has no DOM measurement loop, so every value is an upper bound in
 * multiples of the device core / room base-font rather than a sampled pixel
 * size. Keep these in one place beside the pure footprint resolver whenever
 * the shared face/room-label CSS changes.
 */
export const ISO_RAISED_FOOTPRINT = Object.freeze({
  ...ISO_TEXT_ADVANCE,
  deviceShellInset: 0.134375,
  deviceShellGap: 0.1,
  deviceSectionGap: 0.08,
  deviceBadgeMinWidth: 0.7875,
  deviceBadgeHeight: 0.7875,
  deviceBadgeInlinePadding: 0.28,
  deviceValueInlinePadding: 0.32,
  deviceAuxiliaryExtent: 0.7,
  deviceLqiFontSize: 0.38,
  deviceLqiTop: 0.734375,
  deviceLqiBelowBottomBadgeTop: 1.571875,
  devicePadding: 0.08,
  roomNameLineHeight: 1.25,
  roomAreaLinkWidth: 1.1,
  roomMetricsTopGap: 0.15,
  roomMetricFontSize: 0.75,
  roomMetricLineHeight: 1.25,
  roomMetricIconWidth: 1.05,
  roomMetricInnerGap: 0.12,
  roomMetricRowGap: 0.55,
  roomMetricMinWidth: 11,
  roomPadding: 0.4,
  openingLockHalfSize: 0.62,
  roomMetricTextCharacters: Object.freeze({
    temperature: 10,
    humidity: 8,
    // Longest finite JS number (23 characters) plus the explicit " ppm".
    co2: 27,
    lqi: 6,
    light: 24,
  }),
});

type IsoRaisedFootprintInput =
  | { kind: 'device'; core: number; presentation: ResolvedDevicePresentation }
  | {
      kind: 'room-label';
      font: number;
      room: RoomCfg;
      display: Pick<SpaceDisplay, 'labelTemp' | 'labelHum' | 'labelCo2' | 'labelLqi' | 'labelLight'> & Partial<Pick<SpaceDisplay, 'cardNameScale' | 'cardLabelScale' | 'cardFontScale'>>;
    }
  | { kind: 'opening-lock'; size: number };

type RelativeBounds = { left: number; right: number; top: number; bottom: number };

function halfSizeOf(bounds: RelativeBounds, padding: number): PlanPoint {
  return [
    Math.max(Math.abs(bounds.left), Math.abs(bounds.right)) + padding,
    Math.max(Math.abs(bounds.top), Math.abs(bounds.bottom)) + padding,
  ];
}

/** Conservative invisible footprint for every supported raised HTML overlay. */
export function isoRaisedOverlayHalfSize(input: IsoRaisedFootprintInput): PlanPoint {
  if (input.kind === 'opening-lock') {
    const size = Number.isFinite(input.size) && input.size > 0 ? input.size : 0;
    const half = size * ISO_RAISED_FOOTPRINT.openingLockHalfSize;
    return [half, half];
  }
  if (input.kind === 'room-label') {
    const font = Number.isFinite(input.font) && input.font > 0 ? input.font : 0;
    const nameScale = clampScale(input.room.settings?.name_scale);
    const metricScale = clampScale(input.room.settings?.label_scale)
      * (input.display.cardLabelScale ?? input.display.cardFontScale ?? 1) / (input.display.cardNameScale ?? input.display.cardFontScale ?? 1);
    const nameWidth = (conservativeTextAdvance(input.room.name || '')
      + (input.room.area ? ISO_RAISED_FOOTPRINT.roomAreaLinkWidth : 0)) * nameScale;
    const nameHeight = ISO_RAISED_FOOTPRINT.roomNameLineHeight * nameScale;
    const metricSlots = [
      input.display.labelTemp ? ISO_RAISED_FOOTPRINT.roomMetricTextCharacters.temperature : 0,
      input.display.labelHum ? ISO_RAISED_FOOTPRINT.roomMetricTextCharacters.humidity : 0,
      input.display.labelCo2 ? ISO_RAISED_FOOTPRINT.roomMetricTextCharacters.co2 : 0,
      input.display.labelLqi && input.room.area
        ? ISO_RAISED_FOOTPRINT.roomMetricTextCharacters.lqi : 0,
      input.display.labelLight ? ISO_RAISED_FOOTPRINT.roomMetricTextCharacters.light : 0,
    ].filter((characters) => characters > 0);
    const metricFont = ISO_RAISED_FOOTPRINT.roomMetricFontSize * metricScale;
    const metricsWidth = metricSlots.length
      ? Math.max(ISO_RAISED_FOOTPRINT.roomMetricMinWidth,
          metricSlots.reduce((sum, characters) => sum
            + ISO_RAISED_FOOTPRINT.roomMetricIconWidth
            + ISO_RAISED_FOOTPRINT.roomMetricInnerGap
            + characters * ISO_RAISED_FOOTPRINT.textLatinAdvance
              * ISO_RAISED_FOOTPRINT.textWidthSafety, 0)
          + (metricSlots.length - 1) * ISO_RAISED_FOOTPRINT.roomMetricRowGap) * metricFont
      : 0;
    const metricsHeight = metricSlots.length
      ? metricFont * ISO_RAISED_FOOTPRINT.roomMetricLineHeight : 0;
    const bounds: RelativeBounds = {
      left: -Math.max(nameWidth, metricsWidth) / 2,
      right: Math.max(nameWidth, metricsWidth) / 2,
      top: -nameHeight / 2,
      bottom: metricSlots.length
        ? nameHeight / 2 + ISO_RAISED_FOOTPRINT.roomMetricsTopGap + metricsHeight
        : nameHeight / 2,
    };
    const half = halfSizeOf(bounds, ISO_RAISED_FOOTPRINT.roomPadding);
    return [half[0] * font, half[1] * font];
  }

  const core = Number.isFinite(input.core) && input.core > 0 ? input.core : 0;
  const { value, sections, position, pulse, lqi } = isoDeviceFitInputs(input.presentation);
  const coreWidth = value === null ? 1 : Math.max(1, value + ISO_RAISED_FOOTPRINT.deviceValueInlinePadding);
  const sectionWidths = sections.map(width => Math.max(ISO_RAISED_FOOTPRINT.deviceBadgeMinWidth,
    width + ISO_RAISED_FOOTPRINT.deviceBadgeInlinePadding));
  let bounds: RelativeBounds;
  if (sectionWidths.length && (position === 'left' || position === 'right')) {
    const sectionWidth = Math.max(...sectionWidths);
    const sectionHeight = sectionWidths.length * ISO_RAISED_FOOTPRINT.deviceBadgeHeight
      + (sectionWidths.length - 1) * ISO_RAISED_FOOTPRINT.deviceSectionGap;
    const contentWidth = coreWidth + ISO_RAISED_FOOTPRINT.deviceShellGap + sectionWidth;
    const contentHeight = Math.max(1, sectionHeight);
    bounds = position === 'right' ? {
      left: -0.5 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      right: -0.5 + contentWidth + ISO_RAISED_FOOTPRINT.deviceShellInset,
      top: -contentHeight / 2 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      bottom: contentHeight / 2 + ISO_RAISED_FOOTPRINT.deviceShellInset,
    } : {
      left: 0.5 - contentWidth - ISO_RAISED_FOOTPRINT.deviceShellInset,
      right: 0.5 + ISO_RAISED_FOOTPRINT.deviceShellInset,
      top: -contentHeight / 2 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      bottom: contentHeight / 2 + ISO_RAISED_FOOTPRINT.deviceShellInset,
    };
  } else if (sectionWidths.length) {
    const sectionWidth = sectionWidths.reduce((sum, width) => sum + width, 0)
      + (sectionWidths.length - 1) * ISO_RAISED_FOOTPRINT.deviceSectionGap;
    const contentWidth = Math.max(coreWidth, sectionWidth);
    const contentHeight = 1 + ISO_RAISED_FOOTPRINT.deviceShellGap
      + ISO_RAISED_FOOTPRINT.deviceBadgeHeight;
    bounds = position === 'bottom' ? {
      left: -contentWidth / 2 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      right: contentWidth / 2 + ISO_RAISED_FOOTPRINT.deviceShellInset,
      top: -0.5 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      bottom: -0.5 + contentHeight + ISO_RAISED_FOOTPRINT.deviceShellInset,
    } : {
      left: -contentWidth / 2 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      right: contentWidth / 2 + ISO_RAISED_FOOTPRINT.deviceShellInset,
      top: 0.5 - contentHeight - ISO_RAISED_FOOTPRINT.deviceShellInset,
      bottom: 0.5 + ISO_RAISED_FOOTPRINT.deviceShellInset,
    };
  } else {
    bounds = {
      left: -0.5 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      right: -0.5 + coreWidth + ISO_RAISED_FOOTPRINT.deviceShellInset,
      top: -0.5 - ISO_RAISED_FOOTPRINT.deviceShellInset,
      bottom: 0.5 + ISO_RAISED_FOOTPRINT.deviceShellInset,
    };
  }
  const auxiliary = ISO_RAISED_FOOTPRINT.deviceAuxiliaryExtent;
  bounds.left = Math.min(bounds.left, -auxiliary);
  bounds.right = Math.max(bounds.right, auxiliary);
  bounds.top = Math.min(bounds.top, -auxiliary);
  bounds.bottom = Math.max(bounds.bottom, auxiliary);
  if (pulse !== null) {
    const pulseRadius = pulse;
    bounds.left = Math.min(bounds.left, -pulseRadius);
    bounds.right = Math.max(bounds.right, pulseRadius);
    bounds.top = Math.min(bounds.top, -pulseRadius);
    bounds.bottom = Math.max(bounds.bottom, pulseRadius);
  }
  if (lqi !== null) {
    const lqiTop = position === 'bottom'
      ? ISO_RAISED_FOOTPRINT.deviceLqiBelowBottomBadgeTop
      : ISO_RAISED_FOOTPRINT.deviceLqiTop;
    const lqiHalfWidth = lqi * ISO_RAISED_FOOTPRINT.deviceLqiFontSize / 2;
    bounds.left = Math.min(bounds.left, -lqiHalfWidth);
    bounds.right = Math.max(bounds.right, lqiHalfWidth);
    bounds.bottom = Math.max(bounds.bottom,
      lqiTop + ISO_RAISED_FOOTPRINT.deviceLqiFontSize);
  }
  const half = halfSizeOf(bounds, ISO_RAISED_FOOTPRINT.devicePadding);
  return [half[0] * core, half[1] * core];
}

export type IsoSceneCacheEntry = {
  camera?: Readonly<IsoCamera>;
  geometry: IsoWallGeometry;
  floor: IsoFloorGeometry;
  openings: readonly IsoOpeningBasis[];
  openingSurfaces: readonly IsoOpeningRenderSurface[];
};

export type IsoRenderScene = IsoSceneCacheEntry & {
  key: string;
  frame: Rect;
  camera: Readonly<IsoCamera>;
  /** Optical extent above the wall cut, when visible decor reaches higher. */
  cameraHeight?: number;
  /** Camera-independent source for consumers of world-space geometry. */
  physical: IsoPhysicalScene;
  canonicalFrame?: Rect;
  /** Presentation-only metadata; never stored in the structural LRU. */
  overlayFitEntries?: readonly IsoOverlayRenderEntry[];
};

export type IsoStructuralSource = {
  key: string;
  wallHeight?: number;
  build: () => {
    wallHeight?: number;
    cutaway?: import('./plan-3d-cutaway').CutawaySource;
    wallHeightFootprints?: ReturnType<typeof directWallHeightFootprints>;
    walls: unknown;
    roundColumnRings?: number[][][];
    floor: unknown;
    openings: readonly IsoOpeningBasis[];
    openingSurfaces: readonly IsoOpeningRenderSurface[];
  };
};

// Physical booleans and opening bases belong to the floor, not its viewing
// side. Each projected viewpoint shares this one immutable physical build.
type IsoPhysicalScene = ReturnType<IsoStructuralSource['build']>;
const isoPhysicalScenes = new WeakMap<IsoSceneCacheEntry, IsoPhysicalScene>();
const isoPhysicalBounds = new WeakMap<IsoPhysicalScene, Rect | null>();
function lensBounds(physical: IsoPhysicalScene): Rect | null {
  if (isoPhysicalBounds.has(physical)) return isoPhysicalBounds.get(physical) ?? null;
  const bounds = (geometry: unknown) => {
    const limits = [Infinity, Infinity, -Infinity, -Infinity];
    if (Array.isArray(geometry)) for (const polygon of geometry) {
      if (!Array.isArray(polygon)) continue;
      for (const ring of polygon) {
        if (!Array.isArray(ring)) continue;
        for (const point of ring) {
          if (!Array.isArray(point) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
          limits[0] = Math.min(limits[0], point[0]);
          limits[1] = Math.min(limits[1], point[1]);
          limits[2] = Math.max(limits[2], point[0]);
          limits[3] = Math.max(limits[3], point[1]);
        }
      }
    }
    const [x, y, right, bottom] = limits;
    return right > x && bottom > y ? {x, y, w: right - x, h: bottom - y} : null;
  };
  const result = bounds(physical.floor) ?? bounds(physical.walls);
  isoPhysicalBounds.set(physical, result);
  return result;
}
export function isoWorldBounds(scene: IsoRenderScene, fallback: Rect): Rect {
  return lensBounds(scene.physical) ?? fallback;
}
const isoProjectedScenes = new WeakMap<IsoSceneCacheEntry, Map<number, IsoSceneCacheEntry>>();
export interface IsoCacheSnapshot {
  entry: IsoSceneCacheEntry;
  physical: IsoPhysicalScene;
  projections: Map<number, IsoSceneCacheEntry>;
}
/** #1454: a projected SVG value alone cannot resolve the next quarter turn. */
export function captureIsoCache(entry: IsoSceneCacheEntry): IsoCacheSnapshot | undefined {
  const physical = isoPhysicalScenes.get(entry);
  return physical ? { entry, physical, projections: isoProjectedScenes.get(entry) || new Map() } : undefined;
}
export function restoreIsoCache(snapshot: IsoCacheSnapshot): IsoSceneCacheEntry {
  isoPhysicalScenes.set(snapshot.entry, snapshot.physical);
  isoProjectedScenes.set(snapshot.entry, snapshot.projections);
  return snapshot.entry;
}

export type IsoSourceOpening = {
  id: string;
  sourceIndex: number;
  type: RenderOpening['type'];
  x: number;
  y: number;
  angle: number;
  length: number;
  flipH: boolean;
  flipV: boolean;
  opening_features?: OpeningFeatures;
  swingPosition?: RenderOpening['swing_position'];
  height_cm?: number; sill_height_cm?: number;
};

export function isoSourceOpenings(
  openings: readonly RenderOpening[], coordinateScale: number, settings?: Record<string, unknown>,
): IsoSourceOpening[] {
  return openings.flatMap((opening, sourceIndex) => opening.orphanReason ? [] : [{
    id: String(opening.id || sourceIndex),
    sourceIndex,
    type: opening.type,
    height_cm: opening.height_cm ?? (opening.type === 'window' || opening.type === 'door'
      ? spaceOpeningHeightDefault(opening.type, 'height_cm', settings) : undefined),
    sill_height_cm: opening.sill_height_cm ?? (opening.type === 'window'
      ? spaceOpeningHeightDefault(opening.type, 'sill_height_cm', settings) : undefined),
    x: opening.rx,
    y: opening.ry,
    angle: Number(opening.angle) || 0,
    length: opening.rlen > 0 ? opening.rlen : 0.9 * coordinateScale,
    flipH: !!opening.flip_h,
    flipV: !!opening.flip_v,
    swingPosition: effectiveSwingDoorPosition(opening),
    ...(opening.opening_features ? { opening_features: opening.opening_features } : {}),
  }]);
}

/** Geometry-only room snapshot used by the structural cache fingerprint. */
export function isoStructuralRoomGeometry(room: RoomCfg): Pick<
RoomCfg, 'id' | 'x' | 'y' | 'w' | 'h' | 'poly' | 'wall_ids'
> {
  return {
    id: room.id,
    x: room.x,
    y: room.y,
    w: room.w,
    h: room.h,
    poly: room.poly,
    wall_ids: room.wall_ids,
  };
}

export type IsoStructuralOpeningHost = {
  sourceIndex: number;
  hostId: string;
  t: number;
  depth: number;
  face: { ox: number; oy: number; cm: number; side: -1 | 1 };
};

/** Exact canonical partition-host inputs consumed by the opening-volume build. */
export function isoStructuralOpeningHost(
  rendered: RenderOpening | undefined,
  opening: IsoSourceOpening,
): IsoStructuralOpeningHost | null {
  const resolved = rendered?.partitionHost;
  if (!resolved) return null;
  const faceFlipV = opening.type === 'gate' ? !opening.flipV : opening.flipV;
  return {
    sourceIndex: opening.sourceIndex,
    hostId: resolved.host.id,
    t: resolved.t,
    depth: resolved.depth,
    face: partitionOpeningFace(resolved, faceFlipV),
  };
}

export interface IsoStructuralSourceInput {
  rawSpace?: {settings?: Record<string, unknown>};
  space: SpaceModel;
  walls: WallEntry[];
  openCuts: number[][];
  openings: readonly RenderOpening[];
  partitionCuts(): readonly PartitionOpeningCut[];
  roomOpenings(): Array<{ x: number; y: number; angle: number; length: number }>;
  cellCm: number;
  gridPitch: number;
  wallKeyPitch: number;
  coordinateScale: number;
  onBuild(): void;
}

/** Use the same physical reference and metric precision as the editor's ruler.
 * The cut and lintel share the adjusted endpoints in the 3D scene. */
function flushPassages(
  input: IsoStructuralSourceInput,
  roomOpenings: ReturnType<IsoStructuralSourceInput['roomOpenings']>,
  partitionCuts: ReturnType<IsoStructuralSourceInput['partitionCuts']>,
): readonly RenderOpening[] {
  const { space, cellCm, gridPitch, walls, openCuts, coordinateScale, wallKeyPitch } = input;
  const passages = input.openings.filter(opening => opening.type === 'passage' && opening.host && !opening.orphanReason);
  if (!passages.length) return input.openings;
  const junctionEpsilon = 1e-6;
  const context = buildOpeningDimensionContext({
    rooms: space.rooms, walls, openCuts, partitions: space.partitions,
    roomOpenings, partitionCuts, pitch: wallKeyPitch, cellCm, gridPitch, coordScale: coordinateScale,
    // Measure the exact end before applying the editor's visible rounding.
    epsilon: junctionEpsilon,
  });
  const adjusted = new Map<RenderOpening, RenderOpening>();
  const zero = formatPlanDimension(0, false);
  for (const opening of passages) {
    const host = opening.host;
    const target = host?.kind === 'partition' ? opening.partitionHost?.axis
      : space.wall_segments?.find(wall => wall.id === host?.id);
    if (!target) continue;
    const dimensions = resolveOpeningDimensions({
      x: opening.rx, y: opening.ry, angle: opening.angle, renderedLength: opening.rlen, host, target,
    }, context);
    let start = 0, end = 0;
    for (const { from, to, axis, distance, source } of dimensions) {
      if (source === 'host-end' || distance <= junctionEpsilon
          || formatPlanDimension(distance * cellCm / gridPitch, false) !== zero) continue;
      const along = (to[0] - from[0]) * axis[0] + (to[1] - from[1]) * axis[1];
      if (along < 0) start = Math.max(start, distance);
      else end = Math.max(end, distance);
    }
    if (!start && !end) continue;
    const angle = opening.angle * Math.PI / 180;
    const shift = (end - start) / 2;
    const rx = opening.rx + Math.cos(angle) * shift;
    const ry = opening.ry + Math.sin(angle) * shift;
    const rlen = opening.rlen + start + end;
    const partitionHost = opening.partitionHost;
    adjusted.set(opening, {
      ...opening, rx, ry, rlen,
      ...(partitionHost && { partitionHost: { ...partitionHost, center: [rx, ry], length: rlen } }),
    });
  }
  return adjusted.size ? input.openings.map(opening => adjusted.get(opening) ?? opening) : input.openings;
}

/** Build the structural key eagerly and the expensive booleans only on miss. */
export function createIsoStructuralSource(
  input: IsoStructuralSourceInput,
  openingGeometryPolicy: Readonly<IsoOpeningGeometryPolicy> = ISO_OPENING_GEOMETRY_POLICY,
): IsoStructuralSource {
  const openings = isoSourceOpenings(input.openings, input.coordinateScale, input.rawSpace?.settings);
  const openingHosts = openings.map((opening) =>
    isoStructuralOpeningHost(input.openings[opening.sourceIndex], opening));
  const basis = input.space.viewBasis ?? legacyViewCoordinateBasis(input.cellCm);
  const wallHeight = sceneWallSectionHeight(basis, input.rawSpace);
  const referenceHeight = 420 * basis.canonicalToScene;
  const segmentHeights = new Map<string, number>();
  for (const [kind, segments] of [['wall', input.space.wall_segments], ['partition', input.space.partitions]] as const) {
    for (const segment of segments ?? []) {
      if (segment.cm > 0 && segment.height_cm !== undefined) {
        const height = segment.height_cm * input.gridPitch / input.cellCm;
        if (height !== wallHeight) segmentHeights.set(kind + ':' + segment.id, height);
      }
    }
  }
  const floorEdgeHeight = PLAN_FLOOR_EDGE_RENDER * basis.canonicalToScene;
  const raisedHeight = PLAN_RAISED_OVERLAY_RENDER * basis.canonicalToScene;
  const key = `${input.space.id}|${isoGeometryFingerprint({
    rooms: input.space.rooms.map(isoStructuralRoomGeometry),
    walls: input.walls,
    openCuts: input.openCuts,
    openings,
    openingHosts,
    ...(segmentHeights.size ? { segmentHeights: [...segmentHeights] } : {}),
    ...(segmentHeights.size || openings.some(opening => opening.type === 'passage') ? {
      openingCarriers: openings.map(opening => {
        const host = input.openings[opening.sourceIndex].host;
        return host ? [host.kind, host.id] : null;
      }),
    } : {}),
    openingGeometryPolicy,
    ...(ISO_LAB_OPENINGS ? { openingMasonryRevision: 5 } : {}), // #1669: common masonry for mixed sections
    partitions: input.space.partitions,
    columns: input.space.wall_columns,
    cellCm: input.cellCm,
    gridPitch: input.gridPitch,
    wallKeyPitch: input.wallKeyPitch,
    camera: ISO_CAMERA,
    wallHeight,
    raisedHeight,
    floorEdgeHeight,
    algorithm: 12, // #1777: flush T joints in both height directions
  })}`;
  return {
    key, wallHeight,
    build: () => {
      input.onBuild();
      const roomInputs = input.roomOpenings();
      const partitionCuts = input.partitionCuts();
      const renderOpenings = flushPassages(input, roomInputs, partitionCuts);
      const adjusted = renderOpenings !== input.openings;
      const bodies = physicalBodyParts(
        input.space, (input.gridPitch / input.cellCm), input.gridPitch * 0.0002,
        adjusted ? geometryPartitionOpeningCuts(renderOpenings) : partitionCuts,
      );
      const extras = bodies.all;
      const roundColumnRings = bodies.columns.filter((_, index) =>
        input.space.wall_columns?.[index]?.shape === 'circle');
      const roomOpenings = adjusted ? geometryRoomOpeningInputs(renderOpenings, input.space, input.walls,
        input.openCuts, input.wallKeyPitch, (input.gridPitch / input.cellCm), input.coordinateScale) : roomInputs;
      const united = input.walls.length || extras.length
        ? wallBodiesGeometry(
            input.space.rooms, input.walls, input.openCuts, roomOpenings,
            input.wallKeyPitch, (input.gridPitch / input.cellCm), input.coordinateScale, extras,
          )
        : null;
      if (united && (united.status === 'failed-core' || united.status === 'not-applicable'))
        throw new Error('wall boolean geometry failed');
      const floor = united?.paperGeom ?? floorFootprintGeometry(
        input.space.rooms, input.walls, input.openCuts,
        input.wallKeyPitch, (input.gridPitch / input.cellCm), input.coordinateScale,
      );
      if (!floor) throw new Error('floor boolean geometry failed');
      const openingIndex = united?.openingIndex || buildOpeningWallIndex(
        input.space.rooms, input.walls, input.openCuts,
        input.wallKeyPitch, input.gridPitch / input.cellCm, input.coordinateScale,
      );
      const openingBases = openings.map((opening, index) => {
        const host = openingHosts[index];
        const source = renderOpenings[opening.sourceIndex];
        const { rx: x, ry: y, rlen } = source;
        const length = rlen > 0 ? rlen : opening.length;
        const faceFlipV = opening.type === 'gate' ? !opening.flipV : opening.flipV;
        const face = host
          ? host.face
          : input.walls.length || opening.type === 'gate'
            ? openingInnerFaceOffsetFromIndex(openingIndex, {
                x,
                y,
                angle: opening.angle,
                length,
                flip_v: faceFlipV,
              })
            : { ox: 0, oy: 0, cm: 0, side: -1 as -1 | 1 };
        const handleSides = opening.type === 'window' ? openingWindowHandleSides(
          input.openings[opening.sourceIndex], input.space.rooms, face.cm, input.cellCm, input.gridPitch) : undefined;
        const swingDepth = openingSwingDepth(source, openingIndex);
        const carrierHeight = source.host && segmentHeights.get(source.host.kind + ':' + source.host.id);
        return buildIsoOpeningBasis({ ...opening, x, y, length, face, handleSides, swingDepth,
          topShift: 20 / input.cellCm * input.gridPitch }, carrierHeight ?? wallHeight, openingGeometryPolicy, referenceHeight);
      });
      const frozenBases = Object.freeze(openingBases);
      const wallHeightFootprints = united?.roomGeom && segmentHeights.size
        ? directWallHeightFootprints(united.roomGeom, segmentHeights, wallHeight) : [];
      return {
        wallHeight,
        cutaway: united?.roomGeom ? {
          cm: input.gridPitch / input.cellCm, full: wallHeight,
          parts: directCutawayParts(united.roomGeom),
          rooms: input.space.rooms.flatMap(room => room.poly?.length ? [room.poly] : []),
          segments: ([['wall',input.space.wall_segments],['partition',input.space.partitions]] as const).flatMap(([kind,list]) =>
            (list ?? []).filter(s => s.cm > 0).map(s => {
              const id = kind + ':' + s.id;
              return { id, a:s.a, b:s.b, half:s.cm*input.gridPitch/input.cellCm/2, full:segmentHeights.get(id) ?? wallHeight };
            })),
          hosts: Object.fromEntries(openingBases.map(b => {
            const h = input.openings[b.sourceIndex].host;
            return [b.id, h ? h.kind + ':' + h.id : ''];
          })),
        } : undefined,
        ...(wallHeightFootprints.length ? { wallHeightFootprints } : {}),
        walls: united?.components.flatMap((component) => component.geom) || [],
        roundColumnRings,
        floor,
        openings: frozenBases,
        openingSurfaces: Object.freeze(frozenBases.flatMap((basis) =>
          projectIsoOpeningStructure(basis, ISO_CAMERA, ISO_LAB_OPENINGS).map((surface) => Object.freeze({
            ...surface,
            id: basis.id,
            sourceIndex: basis.sourceIndex,
            type: basis.type,
          })))),
      };
    },
  };
}

/** A point in plan X/Y at its render height above that plane. */
export type Plan3dFitPoint = readonly [x: number, y: number, height: number];

export interface ResolveIsoSceneInput {
  source: IsoStructuralSource;
  cache: Map<string, IsoSceneCacheEntry>;
  cellCm: number;
  liveFrame: Rect;
  contentFrame?: Rect;
  fitPoints?: readonly Plan3dFitPoint[];
  /** Fixed production cameras only; arbitrary projection parameters are not a cache input. */
  rotation?: PlanRotation;
}

export function resolveIsoScene(input: ResolveIsoSceneInput): IsoRenderScene {
  const rotation = planRotation(input.rotation);
  const basis = legacyViewCoordinateBasis(input.cellCm);
  const wallHeight = input.source.wallHeight ?? sceneWallSectionHeight(basis);
  const floorEdgeHeight = PLAN_FLOOR_EDGE_RENDER * basis.canonicalToScene;
  const raisedHeight = PLAN_RAISED_OVERLAY_RENDER * basis.canonicalToScene;
  const cached = lruRead(input.cache, input.source.key);
  let value = cached.hit ? cached.value : undefined;
  let structural = value && isoPhysicalScenes.get(value);
  if (!value || !structural) {
    structural = input.source.build();
    value = {
      geometry: buildIsoWallGeometry(structural.walls, ISO_CAMERA, wallHeight, structural.roundColumnRings),
      floor: buildIsoFloorGeometry(structural.floor, floorEdgeHeight),
      openings: structural.openings,
      openingSurfaces: structural.openingSurfaces,
    };
    isoPhysicalScenes.set(value, structural);
    lruWrite(input.cache, input.source.key, value, 8);
  }
  const fitPoints = input.fitPoints?.filter(point => point.every(Number.isFinite) && point[2] >= 0);
  const footprints = structural.wallHeightFootprints;
  const structureHeight = footprints?.[footprints.length - 1]?.height ?? wallHeight;
  const cameraHeight = fitPoints?.reduce((height, point) => Math.max(height, point[2]), structureHeight) ?? structureHeight;
  const nextCamera = isoPerspectiveCamera(isoCameraFor(rotation), lensBounds(structural) ?? input.liveFrame,
    input.contentFrame, cameraHeight);
  // Carry the camera with the worker projection, then reuse that same object
  // while the lens is unchanged. Furniture and device ink cache by identity.
  // Older entries still supply the physical floor for an exact reprojection.
  let projections = isoProjectedScenes.get(value);
  if (!projections) { projections = new Map(); isoProjectedScenes.set(value, projections); }
  let projected = projections.get(rotation);
  if (!projected?.camera || JSON.stringify(projected.camera) !== JSON.stringify(nextCamera)) {
    const physical = structural;
    projected = {
      camera: nextCamera,
      geometry: buildIsoWallGeometry(physical.walls, nextCamera, wallHeight, physical.roundColumnRings),
      floor: buildIsoFloorGeometry(physical.floor, floorEdgeHeight, nextCamera),
      openings: physical.openings,
      openingSurfaces: Object.freeze(physical.openings.flatMap(basis =>
        projectIsoOpeningStructure(basis, nextCamera, ISO_LAB_OPENINGS).map(surface => Object.freeze({
          ...surface, id: basis.id, sourceIndex: basis.sourceIndex, type: basis.type,
        })))),
    };
    projections.set(rotation, projected);
  }
  const camera = projected.camera ?? nextCamera;
  value = projected;
  const openingFrame = isoOpeningBounds(value.openings, ISO_LAB_OPENINGS);
  const structuralFrame = openingFrame ? unionRect(input.liveFrame, openingFrame) : input.liveFrame;
  const frame = projectedFrame({
    rect: structuralFrame,
    wallHeight,
    openingHeight: wallHeight,
    floorDepth: floorEdgeHeight,
    raisedHeight,
  }, camera);
  const fitBounds = fitPoints && rectFromPoints(fitPoints.map(([x, y, z]) => projectPlanPoint([x, y], z, camera)));
  return { key: input.source.key, ...value, frame: fitBounds ? unionRect(frame, fitBounds) : frame, camera,
    ...(cameraHeight > wallHeight ? { cameraHeight } : {}), physical: structural };
}

/** Lazy orchestration of canonical/active fit; the eager card supplies only its frame inputs. */
export function resolveIsoFitScene(input: ResolveIsoSceneInput & {
  overlays?: (scene: IsoRenderScene) => IsoOverlayRenderScene | null;
}): IsoRenderScene {
  const canonical = resolveIsoScene({ ...input, rotation: 0 });
  const active = input.rotation ? resolveIsoScene(input) : canonical;
  const fitScene = (scene: IsoRenderScene): IsoRenderScene => {
    const aspect = scene.frame.w / scene.frame.h, overlays = input.overlays?.(scene);
    const envelope = overlays && resolveIsoOverlayFitEnvelope({
      baseBounds: scene.frame, entries: overlays.entries,
      targetView: bounds => fitView([bounds.x,bounds.y,bounds.w,bounds.h], aspect),
    });
    return envelope ? { ...scene, frame: envelope.bounds, overlayFitEntries: overlays.entries } : scene;
  };
  const base = fitScene(canonical);
  return active === canonical ? base : { ...fitScene(active), canonicalFrame: base.frame };
}

const unionRect = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return {
    x,
    y,
    w: Math.max(a.x + a.w, b.x + b.w) - x,
    h: Math.max(a.y + a.h, b.y + b.h) - y,
  };
};

const rectFromPoints = (points: readonly ScenePoint[]): Rect | null => {
  if (!points.length || !points.every((point) =>
    Number.isFinite(point[0]) && Number.isFinite(point[1]))) return null;
  const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

const overlayEntryPoints = (entry: IsoOverlayRenderEntry): ScenePoint[] => {
  const placement = entry.placement;
  const center = placement.visualScene;
  const [halfX, halfY] = entry.screenHalfSize;
  return [
    placement.floorScene,
    ...placement.footprint,
    [center[0] - halfX, center[1] - halfY],
    [center[0] + halfX, center[1] - halfY],
    [center[0] + halfX, center[1] + halfY],
    [center[0] - halfX, center[1] + halfY],
  ];
};

const selectedOverlayEntries = (
  entries: readonly IsoOverlayRenderEntry[], ownerId?: string,
): readonly IsoOverlayRenderEntry[] => ownerId === undefined ? entries
  : entries.filter((entry) => entry.placement.owner?.id === ownerId);

/** Exact AABB of the final screen-facing roots and their invisible footprints. */
export function isoOverlaySceneBounds(
  scene: IsoOverlayRenderScene | null, ownerId?: string,
): Rect | null {
  return scene ? rectFromPoints(selectedOverlayEntries(scene.entries, ownerId)
    .flatMap(overlayEntryPoints)) : null;
}

export interface IsoOverlayFitEnvelopeInput {
  baseBounds: Rect;
  entries: readonly IsoOverlayRenderEntry[];
  targetView(bounds: Rect): Rect | null;
  ownerId?: string;
}

/**
 * Stable fit envelope for screen-facing content: the structure plus the tiles'
 * own visual extent. Since #713 nothing moves at runtime, so no nudge budget is
 * reserved and current zoom can never feed back into the canonical home frame.
 */
export function resolveIsoOverlayFitEnvelope(
  input: IsoOverlayFitEnvelopeInput,
): { bounds: Rect; view: Rect } | null {
  const entries = selectedOverlayEntries(input.entries, input.ownerId);
  const overlay = rectFromPoints(entries.flatMap(overlayEntryPoints));
  const base = overlay ? unionRect(input.baseBounds, overlay) : input.baseBounds;
  // #713: markers no longer move at runtime, so fit reserves no nudge budget:
  // the frame is the structure plus the markers' own visual extent.
  const view = input.targetView(base);
  return view && view.w > 0 && view.h > 0
    && [view.x, view.y, view.w, view.h].every(Number.isFinite) ? { bounds: base, view } : null;
}

export interface IsoOverlaySceneInput {
  rawSpace?: {settings?: Record<string, unknown>};
  camera?: Readonly<IsoCamera>;
  /** Local UI Lab opt-in: project tile faces onto the floor at their saved point. */
  floorAlignedMarkers?: boolean;
  contactMasonry?: ContactMasonry;
  openingBases?: readonly IsoOpeningBasis[];
  space: SpaceModel;
  devices: readonly DevItem[];
  openings: readonly RenderOpening[];
  display: SpaceDisplay;
  /**
   * The wall geometry of the structural scene the overlays stand in (#724). The
   * overlay caches are keyed by its identity: the structural LRU hands out the
   * same object while only zoom, stage size or HA state change, and a new one
   * after any wall, room or opening edit — so an edit never serves a placement,
   * and with it an owner room, of a plan that is gone.
   */
  structure: IsoWallGeometry;
  iconPct: number;
  deviceBasePct: number;
  showLqi: import('./signal-visibility').SignalVisibility;
  cellCm: number;
  kioskIconScale: number;
  kioskFontScale: number;
  positionOf(device: DevItem): { x: number; y: number };
  effectiveDiameterOf?(device: DevItem): number | undefined;
  presentationOf(device: DevItem, showLqi: import('./signal-visibility').SignalVisibility): ResolvedDevicePresentation;
  labelPositionOf(room: RoomCfg, spaceId: string): { x: number; y: number };
  labelScaleOf(room: RoomCfg): number;
  openingEntityAvailable(entityId: string): boolean;
  openingWallIndex(): OpeningWallIndex;
}

type IsoOverlayRoomRow = { room: RoomCfg; overlayRoom: IsoOverlayRoom };
const isoOverlayRoomCache = new WeakMap<readonly RoomCfg[], readonly IsoOverlayRoomRow[]>();
type IsoOverlayPlacementCacheEntry = { signature: string; placement: IsoOverlayPlacement };
type IsoOverlayOwnerCacheEntry = { signature: string; owner: IsoOverlayPlacement['owner'] };
export const ISO_OVERLAY_PLACEMENT_CACHE_LIMIT = 2048;
const isoOverlayPlacementCache = new WeakMap<
  IsoWallGeometry, Map<string, IsoOverlayPlacementCacheEntry>
>();
const isoOverlayOwnerCache = new WeakMap<
  readonly IsoOverlayRoomRow[], Map<string, IsoOverlayOwnerCacheEntry>
>();
/** One snapshot per structure: fit and the live frame share it (#724). */
const isoOverlayRenderSceneCache = new WeakMap<IsoWallGeometry, IsoOverlayRenderScene>();

function samePlacementMap<K>(
  previous: ReadonlyMap<K, IsoOverlayPlacement>, next: ReadonlyMap<K, IsoOverlayPlacement>,
): boolean {
  if (previous.size !== next.size) return false;
  for (const [key, placement] of next) if (previous.get(key) !== placement) return false;
  return true;
}

function sameOverlayEntries(
  previous: readonly IsoOverlayRenderEntry[], next: readonly IsoOverlayRenderEntry[],
): boolean {
  return previous.length === next.length && next.every((entry, index) => {
    const before = previous[index];
    return before.id === entry.id && before.kind === entry.kind
      && before.placement === entry.placement
      && before.screenHalfSize[0] === entry.screenHalfSize[0]
      && before.screenHalfSize[1] === entry.screenHalfSize[1];
  });
}

/** Build legal island-room holes once per immutable room snapshot. */
export function isoOverlayRooms(space: SpaceModel): readonly IsoOverlayRoomRow[] {
  const cached = isoOverlayRoomCache.get(space.rooms);
  if (cached) return cached;
  const rows = space.rooms.flatMap((room, index) => {
    const poly = roomPoly(room);
    return poly && poly.length >= 3 ? [{ room, index, poly }] : [];
  });
  const result = Object.freeze(rows.map(({ room, index, poly }) => {
    const holes = islandsOf(poly, rows.filter((row) => row.index !== index).map((row) => row.poly));
    const base: IsoOverlayRoom = {
      id: room.id || `room-index-${index}`,
      outer: poly.map((point) => [point[0], point[1]] as PlanPoint),
      holes: holes.map((ring) => ring.map((point) => [point[0], point[1]] as PlanPoint)),
    };
    return { room, overlayRoom: base };
  }));
  isoOverlayRoomCache.set(space.rooms, result);
  return result;
}

/** Build the one-frame mapping from immutable floor anchors to raised visuals. */
export function buildIsoOverlayRenderScene(input: IsoOverlaySceneInput): IsoOverlayRenderScene {
  const cameraSignature = JSON.stringify(input.camera || ISO_CAMERA);
  const roomRows = isoOverlayRooms(input.space);
  const rooms = roomRows.map((row) => row.overlayRoom);
  const basis = input.space.viewBasis ?? legacyViewCoordinateBasis(input.cellCm);
  const wallHeight = sceneWallSectionHeight(basis, input.rawSpace);
  const markerHalfSize = (size: PlanPoint): PlanPoint => {
    if (!input.floorAlignedMarkers) return size;
    const [a, b, c, d] = isoFloorMatrix(input.camera);
    return [Math.abs(a) * size[0] + Math.abs(c) * size[1],
      Math.abs(b) * size[0] + Math.abs(d) * size[1]];
  };
  const masonry = input.contactMasonry ?? [];
  const openingMasonry = ISO_LAB_OPENINGS
    ? (input.openingBases ?? []).flatMap(opening => opening.sections ? isoOpeningMasonryBands(opening)
      : [isoOpeningMasonry(opening)].filter(volume => volume !== null)) : [];
  const devices = new Map<string, IsoOverlayPlacement>();
  const roomPlacements = new Map<RoomCfg, IsoOverlayPlacement>();
  const locks = new Map<string, IsoOverlayPlacement>();
  const entries: IsoOverlayRenderEntry[] = [];
  let placements = isoOverlayPlacementCache.get(input.structure);
  if (!placements) {
    placements = new Map();
    isoOverlayPlacementCache.set(input.structure, placements);
  }
  let owners = isoOverlayOwnerCache.get(roomRows);
  if (!owners) {
    owners = new Map();
    isoOverlayOwnerCache.set(roomRows, owners);
  }
  const baseIconUnits = input.iconPct * iconUnit(input.space) * input.kioskIconScale / 100;
  const baseDeviceUnits = input.deviceBasePct * iconUnit(input.space) * input.kioskIconScale / 100;
  const place = (
    kind: IsoRaisedOverlayKind,
    id: string,
    floorAnchor: PlanPoint,
    footprintHalfSize: PlanPoint,
    preferredRoomId?: string | null,
    core?: number,
    signal?: {text: string; belowBadge: boolean},
    height?: ReturnType<typeof markerHeightGeometry>,
  ): IsoOverlayPlacement => {
    // UI Lab: devices, room labels and door locks share the wall-cut plane.
    const visualOffset = height?.top ?? wallHeight;
    const cacheKey = `${kind}\u0000${id}`;
    // Nothing here depends on zoom or stage size, so a pinch, wheel or resize
    // reuses the immutable placement and Lit keeps the raised SVG subtree.
    const signature = [floorAnchor[0], floorAnchor[1],
      footprintHalfSize[0], footprintHalfSize[1],
      preferredRoomId || '', wallHeight, visualOffset, cameraSignature,
      height?.thickness ?? '', height?.level ?? '', core ?? '', signal?.text ?? '', !!signal?.belowBadge, !!input.floorAlignedMarkers,
    ].join('|');
    const cached = lruRead(placements!, cacheKey);
    if (cached.hit && cached.value.signature === signature) return cached.value.placement;
    const ownerSignature = [floorAnchor[0], floorAnchor[1], preferredRoomId || ''].join('|');
    const cachedOwner = lruRead(owners!, cacheKey);
    const owner = cachedOwner.hit && cachedOwner.value.signature === ownerSignature
      ? cachedOwner.value.owner
      : resolveIsoOverlayOwner({
        kind, floorAnchor, rooms, roomsValidated: true, preferredRoomId,
      });
    if (!cachedOwner.hit || cachedOwner.value.signature !== ownerSignature) {
      lruWrite(owners!, cacheKey, { signature: ownerSignature, owner },
        ISO_OVERLAY_PLACEMENT_CACHE_LIMIT);
    }
    const placement = resolveIsoOverlayPlacement({
      kind,
      floorAnchor,
      rooms, roomsValidated: true,
      preferredRoomId,
      ownerAlreadyResolved: true,
      resolvedOwner: owner,
      showBorders: true,
      footprintHalfSize,
      visualOffset,
      camera: input.camera,
    });
    if (input.floorAlignedMarkers && input.camera?.perspective) {
      const camera = input.camera;
      placement.localPlaneStyles = [
        `--hp-iso-marker-plane:${isoLocalPlaneCss(floorAnchor,visualOffset,camera)}`,
        `--hp-iso-marker-hit-plane:${isoLocalPlaneCss(floorAnchor,visualOffset,camera,true)}`,
        `--hp-iso-room-plane:${isoLocalPlaneCss(floorAnchor,visualOffset,camera,false,true)}`,
        `--hp-iso-room-hit-plane:${isoLocalPlaneCss(floorAnchor,visualOffset,camera,true,true)}`,
      ].join(';');
    }
    if (kind === 'device' || kind === 'opening-lock') {
      placement.deviceSize = core; placement.deviceHeight = visualOffset;
      placement.deviceThickness = height?.thickness; placement.deviceHeightLevel = height?.level;
    }
    if(input.floorAlignedMarkers && kind === 'opening-lock') {
      const occlusionHalfSize: PlanPoint = core ? [core/2,core/2] : footprintHalfSize;
      const camera = input.camera ?? ISO_CAMERA;
      const behindWall = (center: PlanPoint, half: PlanPoint) =>
        isoMarkerOccluded(center, half, masonry, Math.max(0, wallHeight - visualOffset), camera)
        || openingMasonry.some(volume => isoMarkerOccluded(center, half,
          [[volume.ring.map(point => [point[0], point[1]])]], Math.max(0, volume.top - visualOffset), camera,
          Math.max(0, volume.bottom - visualOffset)));
      placement.occluded = behindWall(floorAnchor, occlusionHalfSize);
      if (!placement.occluded && core && signal) {
        const font = core * ISO_RAISED_FOOTPRINT.deviceLqiFontSize;
        const top = core * (signal.belowBadge ? ISO_RAISED_FOOTPRINT.deviceLqiBelowBottomBadgeTop
          : ISO_RAISED_FOOTPRINT.deviceLqiTop);
        placement.occluded = behindWall([floorAnchor[0], floorAnchor[1] + top + font / 2],
          [conservativeTextAdvance(signal.text) * font / 2, font / 2]);
      }
    }
    lruWrite(placements!, cacheKey, { signature, placement }, ISO_OVERLAY_PLACEMENT_CACHE_LIMIT);
    return placement;
  };

  for (const device of input.devices) {
    const pos = input.positionOf(device);
    const presentation = input.presentationOf(device, input.showLqi);
    // #649: the 2.5D tile is ICON_SCALE larger; layout and fit see that size.
    const core = (input.floorAlignedMarkers ? input.effectiveDiameterOf?.(device) : undefined)
      ?? (input.floorAlignedMarkers
        ? nominalDeviceCore(input.deviceBasePct, iconUnit(input.space), presentation.scale, input.kioskIconScale)
        : baseDeviceUnits * presentation.scale * ISO_ICON_SCALE);
    const halfSize = isoRaisedOverlayHalfSize({ kind: 'device', core, presentation });
    const layoutHalfSize = isoRaisedOverlayHalfSize({
      kind: 'device', core, presentation: stateFreePresentation(presentation),
    });
    const preferredRoomId = device.marker?.room_id
      || roomRows.find((row) => !!device.area && row.room.area === device.area)?.overlayRoom.id
      || null;
    const placement = place(
      'device', device.id, [pos.x, pos.y],
      layoutHalfSize,
      preferredRoomId,
      core,
      presentation.lqiText != null ? {text: String(presentation.lqiText), belowBadge: presentation.valueBadge?.position === 'bottom'} : undefined,
      markerHeightGeometry(device.marker?.height_cm, basis.sceneUnitsPerCm, wallHeight, core),
    );
    devices.set(device.id, placement);
    entries.push({
      id: device.id,
      kind: 'device',
      placement,
      screenHalfSize: markerHalfSize(halfSize),
      layoutHalfSize: markerHalfSize(layoutHalfSize),
    });
  }

  for (const { room, overlayRoom } of roomRows) {
    if (!input.display.showNames || !room.name) continue;
    const pos = input.labelPositionOf(room, input.space.id);
    const scale = input.labelScaleOf(room) * input.kioskFontScale * (input.display.cardNameScale ?? input.display.cardFontScale ?? 1);
    const font = baseIconUnits * 0.5 * scale;
    const halfSize = isoRaisedOverlayHalfSize({
      kind: 'room-label', font, room, display: input.display,
    });
    const placement = place(
      'room-label', overlayRoom.id, [pos.x, pos.y],
      halfSize, overlayRoom.id,
    );
    roomPlacements.set(room, placement);
    entries.push({
      id: overlayRoom.id,
      kind: 'room-label',
      placement,
      screenHalfSize: halfSize,
    });
  }

  const lockItems = input.openings.filter((opening): opening is RenderOpening & { lock: string } =>
    !opening.orphanReason && (opening.type === 'door' || opening.type === 'gate')
      && typeof opening.lock === 'string' && !!opening.lock
      && input.openingEntityAvailable(opening.lock));
  if (lockItems.length) {
    const openingWallIndex = input.openingWallIndex();
    for (const opening of lockItems) {
      const diameter = input.floorAlignedMarkers ? baseDeviceUnits * OPENING_LOCK_DIAMETER_RATIO : undefined;
      const shellDiameter = diameter ? diameter * OPENING_LOCK_OUTLINE_RATIO : undefined;
      const lockPlacement = isoOpeningLockPlacement(opening, openingWallIndex, input.cellCm, shellDiameter);
      const floorAnchor = lockPlacement.floorAnchor;
      const halfSize: PlanPoint = shellDiameter ? [shellDiameter / 2, shellDiameter / 2]
        : isoRaisedOverlayHalfSize({ kind: 'opening-lock', size: baseIconUnits * OPENING_LOCK_DIAMETER_RATIO * ISO_ICON_SCALE });
      const placement = place(
        'opening-lock', String(opening.id), floorAnchor,
        halfSize, lockPlacement.preferredRoomId, diameter, undefined,
        diameter ? markerHeightGeometry(undefined, basis.sceneUnitsPerCm, wallHeight, diameter) : undefined,
      );
      locks.set(String(opening.id), placement);
      entries.push({
        id: String(opening.id),
        kind: 'opening-lock',
        placement,
        screenHalfSize: markerHalfSize(halfSize),
      });
    }
  }
  const previous = isoOverlayRenderSceneCache.get(input.structure);
  const layoutSignature = entries.map((entry) => {
    const placement = entry.placement;
    return [entry.kind, entry.id, placement.floorAnchor[0], placement.floorAnchor[1],
      placement.visualScene[0], placement.visualScene[1], placement.owner?.id || '', !!placement.occluded,
      layoutHalfSizeOf(entry)[0], layoutHalfSizeOf(entry)[1]].join('|');
  }).sort().join('\u0001');
  if (previous?.layoutSignature === layoutSignature
      && samePlacementMap(previous.rooms, roomPlacements)) {
    // #711: an HA-only change keeps the layout; only the visual extent that
    // scene bounds read is refreshed.
    const visual = new Map(entries.map((entry) => [
      `${entry.kind}\u0000${entry.id}`, entry.screenHalfSize,
    ]));
    const changed = previous.entries.some((entry) => {
      const next = visual.get(`${entry.kind}\u0000${entry.id}`);
      return !!next && (next[0] !== entry.screenHalfSize[0] || next[1] !== entry.screenHalfSize[1]);
    });
    if (!changed) return previous;
    const refreshed: IsoOverlayRenderScene = {
      ...previous,
      entries: Object.freeze(previous.entries.map((entry) => {
        const next = visual.get(`${entry.kind}\u0000${entry.id}`);
        return next && (next[0] !== entry.screenHalfSize[0] || next[1] !== entry.screenHalfSize[1])
          ? { ...entry, screenHalfSize: next } : entry;
      })),
    };
    isoOverlayRenderSceneCache.set(input.structure, refreshed);
    return refreshed;
  }

  // #713: no placement search, so the placed entries are final.
  const resolvedEntries = Object.freeze(entries);
  const resolvedDevices = new Map<string, IsoOverlayPlacement>();
  const resolvedLocks = new Map<string, IsoOverlayPlacement>();
  for (const entry of resolvedEntries) {
    if (entry.kind === 'device') resolvedDevices.set(entry.id, entry.placement);
    else if (entry.kind === 'opening-lock') resolvedLocks.set(entry.id, entry.placement);
  }
  const scene: IsoOverlayRenderScene = {
    devices: resolvedDevices,
    rooms: roomPlacements,
    locks: resolvedLocks,
    entries: resolvedEntries,
    layoutSignature,
  };
  if (previous && sameOverlayEntries(previous.entries, scene.entries)
      && samePlacementMap(previous.devices, scene.devices)
      && samePlacementMap(previous.rooms, scene.rooms)
      && samePlacementMap(previous.locks, scene.locks)) return previous;
  isoOverlayRenderSceneCache.set(input.structure, scene);
  return scene;
}

export function isoOpeningLockAnchor(
  opening: RenderOpening,
  openingWallIndex: OpeningWallIndex,
  cellCm: number,
): PlanPoint {
  return isoOpeningLockPlacement(opening, openingWallIndex, cellCm).floorAnchor;
}

export function isoOpeningLockPlacement(
  opening: RenderOpening,
  openingWallIndex: OpeningWallIndex,
  cellCm: number,
  outlineDiameter?: number,
): { floorAnchor: PlanPoint; preferredRoomId: string | null } {
  if (outlineDiameter !== undefined) {
    const axis = { x: opening.rx, y: opening.ry, angle: opening.angle, length: opening.rlen };
    const association = resolveOpeningWallAssociation(openingWallIndex, axis, true);
    // An exterior opening always keeps its lock inside. Between two rooms,
    // place it opposite the leaf's opening direction, independent of hinges.
    const negative = !!association.negative, positive = !!association.positive;
    const side: -1 | 1 = negative !== positive ? (negative ? -1 : 1) : opening.flip_v ? -1 : 1;
    const halfWall = opening.partitionHost
      ? opening.partitionHost.depth / 2 : openingWallFaceHalfDepth(openingWallIndex, axis, side);
    // Half a diameter of clear floor between the wall face and the rim.
    const distance = halfWall + outlineDiameter;
    const normal = (opening.angle + 90) * Math.PI / 180;
    return {
      floorAnchor: [opening.rx + Math.cos(normal) * side * distance,
        opening.ry + Math.sin(normal) * side * distance],
      preferredRoomId: association[side < 0 ? 'negative' : 'positive']?.roomId ?? null,
    };
  }
  const faceFlipV = !opening.flip_v;
  const gateFace = opening.type === 'gate'
    ? opening.partitionHost
      ? partitionOpeningFace(opening.partitionHost, faceFlipV)
      : openingInnerFaceOffsetFromIndex(openingWallIndex, {
          x: opening.rx,
          y: opening.ry,
          angle: opening.angle,
          length: opening.rlen,
          flip_v: faceFlipV,
        })
    : null;
  const [floorAnchor, negativeSide] = openingLockFloorPlacement({
    x: opening.rx,
    y: opening.ry,
    angle: opening.angle,
    flipV: !!opening.flip_v,
    gateFace,
  }, cellCm);
  if (opening.partitionHost) return { floorAnchor, preferredRoomId: null };
  const association = resolveOpeningWallAssociation(openingWallIndex, {
    x: opening.rx,
    y: opening.ry,
    angle: opening.angle,
    length: opening.rlen,
  }, true);
  const side = negativeSide ? 'negative' : 'positive';
  return { floorAnchor, preferredRoomId: association[side]?.roomId || null };
}

export function resolveIsoDecorationLayers(display: SpaceDisplay): IsoDecorationLayers {
  // Capability probes are presentation-only and must never enter the
  // structural Flat fallback. Unknown/throwing filter support degrades to the
  // same solid path as an explicitly unsupported filter.
  let filtersSupported = false;
  try {
    filtersSupported = typeof CSS !== 'undefined'
      && typeof CSS.supports === 'function'
      && CSS.supports('filter', 'blur(1px)');
  } catch { filtersSupported = false; }
  let forcedColors = false;
  try {
    forcedColors = typeof matchMedia === 'function'
      && matchMedia('(forced-colors: active)').matches;
  } catch { forcedColors = true; }
  return resolveIsoDecoration({
    showBorders: display.showBorders,
    hideOpenings: display.hideOpenings,
    filtersSupported,
    forcedColors,
  });
}

export function resolveIsoOpeningPanels(
  layers: IsoDecorationLayers,
  scene: IsoRenderScene | null,
  openings: readonly RenderOpening[],
  amountOf: (opening: RenderOpening) => number,
  visualOf?: (opening: RenderOpening) => ResolvedOpeningVisual,
): IsoOpeningPanel[] {
  if (!layers.panels || !scene) return [];
  const panels = scene.openings.flatMap((basis) => {
    const opening = openings[basis.sourceIndex];
    const visual = opening && visualOf?.(opening);
    return opening && !visual?.unsupported
      ? projectIsoOpening(basis, visual?.leaves?.map(leaf => leaf.amount) || amountOf(opening),
          scene.camera, ISO_LAB_OPENINGS, opening.light_transparent === true,
          visual?.leaves?.map(leaf => leaf.shade?.amount)) : [];
  });
  return panels.sort((a, b) => a.depth - b.depth
    || a.sourceIndex - b.sourceIndex || a.leaf - b.leaf);
}
