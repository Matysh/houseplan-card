/**
 * Shared STATIC renderer for a single houseplan space — used by the read-only
 * `houseplan-space-card`. Draws exactly what is CONFIGURED (plan background,
 * configured room borders/names, device markers at their saved positions), with NO interactivity
 * (pointer-events:none). The owning card supplies current HA states and witnessed activity;
 * device faces and room fills use the same semantic projection as the full plan.
 * Geometry/model math lives in space-geometry.ts (pure, unit-tested).
 */
import { html, svg, nothing, type TemplateResult } from 'lit';
import { roomNameColorOf } from './room-appearance';
import { resolvedOpeningAmount, resolveOpeningVisual, openingWindowHandleSides, openingTransmissionIntervals } from './opening-features';
import { keyed } from 'lit/directives/keyed.js';
import { repeat } from 'lit/directives/repeat.js';
import {
  buildDevices, areaLqi, effectiveExcludedIntegrations, roomClimateKey, roomClimateMap, sourceValue,
  resolvedLightSources, resolvedLightState,
} from './devices';
import {
  spaceDisplayOf, fillColorsOf, roomFillModeOf, roomGlowOf,
  roomCustomFillOf, roomTempRangeOf, resolveEffectiveRoomFill, stageBgOf, paperRoomShapes,
  roomPoly, outlineWithout, islandsOf, pointInPolygon,
  type ResolvedRoomFill,
} from './logic';
import {
  openingTunnelGeometriesFromIndex, wallBodiesUnionPath, wallBodyNeedsSolid, wallHatchNeedsSolid,
  wallHatchSceneStep, innerContourForRoom, HATCH_BASE_STEP_UNITS,
  openingWallIndex, openingInnerFaceOffsetFromIndex,
  wallEdgeBodies, type OpeningWallIndex, type WallEntry,
} from './wall-thickness';
import { DEFAULT_ICON_RULES, compileIconRules } from './rules';
import { t, type Lang } from './i18n';
import { bgModeOf, resolveDayCycle } from './sun';
import { moonLayer, moonSkyState, type MoonHost } from './moon-gate';
import { renderDayCycleEnvironment } from './day-cycle-render';
import { backgroundAssetId, hasActiveBackground, spaceBackgroundOf } from './space-background';
import type { DevItem, ServerConfig } from './types';
import { floorMinusBodies, physicalBodyParts, polyclipPathD } from './physical-geometry';
import { partitionOpeningFace } from './partition-openings';
import { openingSwingDepth } from './opening-symbol-placement';
import {
  openingVisibleBounds, renderOpeningVisibleGeometry, type OpeningVisibleSpec,
} from './render/opening-symbol';
import {
  activeRegistryHass, fullRegistryHass, renderOpeningEntityAvailable, type HaRegistrySnapshot,
} from './ha-binding-status';
import {
  deviceAccessibleLabel, deviceA11yState, resolveDevicePresentation,
  type PresentationActivityRuntime, type ResolvedDevicePresentation,
} from './device-presentation';
import { PresentationLightFrame } from './presentation-light-frame';
import { presentationSnapshotKey } from './render-device-snapshot';
import { deviceFaceStyle, deviceThemeClass, renderDeviceFace, renderDeviceShadowFace } from './device-face';
import { turnRect, turnMatrix, framePercent, type PlanRotation } from './view-frame';
import { effectiveDeviceBaseSize } from './device-marker-geometry';
import type { DeviceContactFrame } from './device-contact-render';
import { valueBadgeTitle } from './device-value-badge';
import { contentFingerprint } from './visual-continuity';
import type { VirtualLightSnapshot } from './virtual-light-state';
import { buildRoomFloorPaint, roomFloorGeometry, type RoomFloorPaint } from './room-floor-paint';
import { cleanFloorFingerprint } from './floor-geometry-key';
import { renderPaperShapes, type PaperShape } from './render/paper-scene';
import { viewCoordinateBasis } from './view-coordinate-basis';
import {backdropPaintBox} from './backdrop-paint';
import {
  spaceModels, defaultPositions, markerPos, labelPos, spaceFrame, iconCqw, iconUnit, NORM_W,
  GRID_STEP_N, GRID_PITCH,
  decorBoxItem, expandItem, itemOfGeometry, roomItem, structuralFrame, resolveSpaceCardFit,
  type Layout, type ContentItem, type SpaceCardFit,
} from './space-geometry';
import { resolveZeroWalls } from './zero-walls';
import { ledAnchor, ledRelease, ledRuntime, ledStripsByMarker, ledVisible } from './led-strip-gate';
import { createDeviceBatteryContext } from './device-battery';
import { deviceBatteryModeOf, showDeviceBatteryOf } from './device-battery-settings';
import { effectiveShowLqi } from './signal-visibility';
import {
  geometryOpenings, geometryPartitionOpeningCuts, geometryRoomOpeningInputs,
  type GeometryOpeningProjection,
} from './plan-geometry-preflight';
import { resolveDeviceAreaRelocations } from './device-area-relocation';
import { projectDecorImage } from './decor-assets';
import type { DecorShape } from './editors/decor/types';
import { cachedStairRenderGeometry, stairOutline, stairStyleVars } from './stairs';
import {
  buildGlowClipGeometry, buildLightBarrierScene, disposeGlowRuntime, forgetGlowSource, forgetGlowSpace,
  glowSourceInOpaqueBody, pruneGlowSources, readGlowClip, renderGlowPools,
  resolveGlowCandidates, resolveGlowFeather, lightGeometryFingerprint,
  resolveLightBarrierRevision, transitionGlowSource, warnGlowGeometryFallback, writeGlowClip,
  type GlowRuntimeHost, type GlowRuntimeState, type GlowSpot, type LightBarrierScene,
} from './glow-scene';

export { spaceModels } from './space-geometry';

type StaticWallGeometry = ReturnType<typeof wallBodiesUnionPath>;
type StaticWallGeometryEntry = { fingerprint: string; value: StaticWallGeometry };
const staticFloorFingerprintMemo = new WeakMap<object, string>();
const staticRoomFloorPaintCache = new Map<string, { paint: Map<string, RoomFloorPaint>; cuts: number[][] }>();
const staticWallGeometryCache = new WeakMap<object, Map<string, StaticWallGeometryEntry>>();
type StaticPhysicalBodiesEntry = { fingerprint: string; value: number[][][] };
const staticPhysicalBodiesCache = new WeakMap<object, Map<string, StaticPhysicalBodiesEntry>>();
const staticOpeningIndexCache = new WeakMap<object, Map<string, {
  fingerprint: string; value: OpeningWallIndex;
}>>();
// #375: the scene cache is an LRU of 8 per space — parity with the full
// card's _lightBarrierPool. A single-entry cache made a door flipping
// open<->close rebuild the scene on every state change (fingerprint ping-pong).
const STATIC_LIGHT_BARRIER_LRU = 8;
const staticLightBarrierCache = new WeakMap<object, Map<string, Map<string, LightBarrierScene>>>();
// #375: enabledClip is rebuilt only when the geometry or the set of
// glow-disabled rooms changes; the full card keeps the analogous clean-floor
// LRU (600) — static cards need far fewer entries.
const STATIC_ENABLED_CLIP_LRU = 8;
const staticEnabledClipCache = new WeakMap<object, Map<string, Map<string, string[]>>>();

function lruGet<V>(cache: Map<string, V>, key: string): V | undefined {
  const value = cache.get(key);
  if (value !== undefined) { cache.delete(key); cache.set(key, value); }
  return value;
}

function lruSet<V>(cache: Map<string, V>, key: string, value: V, limit: number): void {
  cache.delete(key);
  cache.set(key, value);
  while (cache.size > limit) cache.delete(cache.keys().next().value as string);
}

/** Static cards receive the same immutable server-config object on HA ticks. */
export function cachedStaticWallGeometry(
  cfg: ServerConfig,
  spaceId: string,
  fingerprint: string,
  build: () => StaticWallGeometry,
): StaticWallGeometry {
  let spaces = staticWallGeometryCache.get(cfg as object);
  if (!spaces) {
    spaces = new Map<string, StaticWallGeometryEntry>();
    staticWallGeometryCache.set(cfg as object, spaces);
  }
  const cached = spaces.get(spaceId);
  if (cached?.fingerprint === fingerprint) return cached.value;
  const value = build();
  spaces.set(spaceId, { fingerprint, value });
  return value;
}

/** One wall-face index per retained geometry, never per contact-state tick. */
function cachedStaticOpeningIndex(
  cfg: ServerConfig, spaceId: string, fingerprint: string,
  build: () => OpeningWallIndex,
): OpeningWallIndex {
  let spaces = staticOpeningIndexCache.get(cfg);
  if (!spaces) { spaces = new Map(); staticOpeningIndexCache.set(cfg, spaces); }
  const cached = spaces.get(spaceId);
  if (cached?.fingerprint === fingerprint) return cached.value;
  const value = build();
  spaces.set(spaceId, { fingerprint, value });
  return value;
}

/** Pure presentation boundary shared by Static's painted symbol and frame. */
export function staticOpeningFace(
  opening: GeometryOpeningProjection, index: OpeningWallIndex | null,
  hasWalls: boolean,
): OpeningVisibleSpec['face'] {
  const flipV = opening.type === 'gate' ? !opening.flip_v : !!opening.flip_v;
  return opening.partitionHost
    ? partitionOpeningFace(opening.partitionHost, flipV)
    : index && (hasWalls || opening.type === 'gate') ? openingInnerFaceOffsetFromIndex(index, {
        x: opening.rx, y: opening.ry, angle: opening.angle,
        length: opening.rlen, flip_v: flipV,
      }) : { ox: 0, oy: 0, cm: 0, side: -1 };
}

function cachedStaticPhysicalBodies(
  cfg: ServerConfig,
  spaceId: string,
  fingerprint: string,
  build: () => number[][][],
): number[][][] {
  let spaces = staticPhysicalBodiesCache.get(cfg as object);
  if (!spaces) {
    spaces = new Map<string, StaticPhysicalBodiesEntry>();
    staticPhysicalBodiesCache.set(cfg as object, spaces);
  }
  const cached = spaces.get(spaceId);
  if (cached?.fingerprint === fingerprint) return cached.value;
  const value = build();
  spaces.set(spaceId, { fingerprint, value });
  return value;
}

/** Exported for tests only (#375): the LRU behaviour is the contract. */
export function cachedStaticLightBarriers(
  cfg: ServerConfig,
  spaceId: string,
  fingerprint: string,
  build: () => LightBarrierScene,
): LightBarrierScene {
  let spaces = staticLightBarrierCache.get(cfg as object);
  if (!spaces) {
    spaces = new Map<string, Map<string, LightBarrierScene>>();
    staticLightBarrierCache.set(cfg as object, spaces);
  }
  let scenes = spaces.get(spaceId);
  if (!scenes) {
    scenes = new Map<string, LightBarrierScene>();
    spaces.set(spaceId, scenes);
  }
  const cached = lruGet(scenes, fingerprint);
  if (cached) return cached;
  const value = build();
  lruSet(scenes, fingerprint, value, STATIC_LIGHT_BARRIER_LRU);
  return value;
}

/** Exported for tests only (#375): reuse-by-identity is the contract. */
export function cachedStaticEnabledClip(
  cfg: ServerConfig,
  spaceId: string,
  key: string,
  build: () => string[],
): string[] {
  let spaces = staticEnabledClipCache.get(cfg as object);
  if (!spaces) {
    spaces = new Map<string, Map<string, string[]>>();
    staticEnabledClipCache.set(cfg as object, spaces);
  }
  let clips = spaces.get(spaceId);
  if (!clips) {
    clips = new Map<string, string[]>();
    spaces.set(spaceId, clips);
  }
  const cached = lruGet(clips, key);
  if (cached) return cached;
  const value = build();
  lruSet(clips, key, value, STATIC_ENABLED_CLIP_LRU);
  return value;
}

export interface StaticGlowRuntime {
  state: GlowRuntimeState;
  host: GlowRuntimeHost;
  screenBlend: boolean;
}

export interface StaticRenderOpts {
  rotation?: PlanRotation;
  contactFrame?: (frame: DeviceContactFrame) => void;
  contactPosition?: (id:string,point:{x:number;y:number})=>{x:number;y:number};
  hass: any;
  registry?: HaRegistrySnapshot;
  cfg: ServerConfig;
  layout: Layout;
  spaceId: string;
  iconSize?: number;
  /** Static-card-only frame policy; unknown values fail closed to content. */
  fit?: SpaceCardFit | string;
  /** Keep the normal side/bottom frame but let content meet the top edge. */
  compactTopFrame?: boolean;
  /** Measured CSS width of the static stage, used for screen-depth policies. */
  stageWidth?: number;
  lang: Lang;
  /** Optional roster prepared by the card so its activity runtime sees the same instances. */
  devices?: DevItem[];
  /** Registry relocations resolved by the card outside its render path. */
  areaRelocationIds?: ReadonlySet<string>;
  activityRuntime?: ReadonlyMap<string, PresentationActivityRuntime>;
  presentations?: ReadonlyMap<string, ResolvedDevicePresentation>;
  liveStates?: boolean;
  showTemperature?: boolean;
  showSignal?: boolean;
  reducedMotion?: boolean;
  /** Full radial Glow is opt-in; omitted/false preserves the cheap static path. */
  lightPools?: boolean;
  glowRuntime?: StaticGlowRuntime;
  /** Deterministic clock injection for unit/smoke fixtures; production omits it. */
  dayCycleNow?: Date | number;
  /** #661: the card that shows the moon (re-rendered when its runtime arrives or it moves). */
  moonHost?: MoonHost;
  virtualLights?: VirtualLightSnapshot | null;
  /**
   * Resolve a stored content url to what the DOM may actually request — the
   * plan lives behind `requires_auth`, so it needs an `authSig` signature.
   * Returning '' means "not signed yet": the caller must render no <image>
   * rather than an unsigned one, which would 401 (review R3-2).
   */
  displayUrl?: (raw: string) => string;
  /** Resolve a persisted decor image id to its authenticated content path. */
  decorAssetUrl?: (assetId: string) => string;
  backgroundAssetUrl?: (assetId: string) => string;
  backgroundAuthority?: object;
  furniturePreview?: (shape: Extract<DecorShape, { kind: 'furniture' }>) => string;
  furniturePreviewFailed?: (href: string) => void;
  decorModelTopView?: (assetId: string, instanceId: string) => string | undefined;
  /** Marks a protected backdrop as loaded/paintable for continuity barriers. */
  assetLoaded?: (raw: string, paintedUrl: string) => void;
  /** Recovery overlay owns input while an atomic candidate is being painted. */
  inert?: boolean;
}

export interface StaticDeviceBuildOpts {
  hass: any;
  registry?: HaRegistrySnapshot;
  cfg: ServerConfig;
  lang: Lang;
}

/** Build the static card roster through the exact production device pipeline. */
export function buildSpaceDevices(o: StaticDeviceBuildOpts): DevItem[] {
  const models = spaceModels(o.cfg);
  const areaToSpace: Record<string, string> = {};
  for (const space of o.cfg.spaces || []) {
    for (const room of (space as any).rooms || []) {
      if (room.area) areaToSpace[room.area] = (space as any).id;
    }
  }
  const excluded = effectiveExcludedIntegrations(o.cfg.settings);
  const iconRules = compileIconRules(
    o.cfg.settings?.icon_rules?.length ? o.cfg.settings.icon_rules : DEFAULT_ICON_RULES,
  );
  return buildDevices({
    hass: o.hass,
    registry: o.registry,
    areaToSpace,
    markers: o.cfg.markers || [],
    settings: o.cfg.settings || {},
    excluded,
    showAll: !!o.cfg.settings?.show_all,
    firstSpaceId: models[0]?.id || '',
    loc: (key) => t(o.lang, key),
    iconRules,
  });
}

/**
 * Static schematic of one space. Returns the inner stage template (svg + marker
 * layer) or null when the space id is unknown (the caller renders an error card).
 */
export function renderSpaceStatic(o: StaticRenderOpts): TemplateResult | null {
  const models = spaceModels(o.cfg);
  const space = models.find((s) => s.id === o.spaceId);
  if (!space) {
    if (o.glowRuntime) {
      disposeGlowRuntime(o.glowRuntime.state, o.glowRuntime.host);
      ledRelease(o.glowRuntime.state);
    }
    return null;
  }
  const disp = spaceDisplayOf(o.cfg.spaces.find(s => s.id === o.spaceId), o.cfg.settings);
  const colors = fillColorsOf(o.cfg.settings);
  const storedDecor = (o.cfg.settings as { decor_default_style?: Record<string, unknown> })
    ?.decor_default_style;
  const stairFallback = {
    color: typeof storedDecor?.color === 'string' ? storedDecor.color : '#607d8b',
    opacity: Number.isFinite(Number(storedDecor?.opacity)) ? Number(storedDecor?.opacity) : 1,
  };
  const cfgSize = o.iconSize ?? 2.5;
  const iconPct = cfgSize > 8 ? 2.5 : cfgSize;
  const deviceBasePct = effectiveDeviceBaseSize(iconPct);

  const planHass = o.registry ? activeRegistryHass(o.hass, o.registry) : o.hass;
  const registryHass = o.registry ? fullRegistryHass(o.hass, o.registry) : o.hass;
  const all = o.devices || buildSpaceDevices(o);
  const areaRelocationIds = o.areaRelocationIds || resolveDeviceAreaRelocations({
    devices: all, model: models, layout: o.layout,
    snapshot: o.cfg.settings?.marker_area_snapshot,
    authoritative: o.registry?.authoritative === true, coordinateScale: NORM_W,
  }).relocateIds;
  // Two lists, two jobs (HP-1510-01): AGGREGATION sees every device of the
  // space — hidden ones still count toward room LQI, same as the full card —
  // while RENDERING sees only the visible ones (there is no editor here, so
  // hidden devices are never drawn). Filtering one list for both jobs made
  // the same room show different Zigbee health on the two cards.
  const spaceDevs = all.filter((d) => d.space === o.spaceId);
  const devs = spaceDevs.filter((d) => !d.hidden);
  const showLed = ledVisible(space, devs, false, o.cfg.markers);
  const ledConnected = o.glowRuntime?.host.isConnected ?? (() => false);
  const ledReady = () => { if (ledConnected()) o.moonHost?.requestUpdate(); };
  if (!showLed && o.glowRuntime) ledRelease(o.glowRuntime.state);
  // #780: a marker shown as an LED strip draws no icon here and takes no slot.
  const leds = ledStripsByMarker(space);
  const iconDevs = leds.size ? devs.filter((d) => !leds.has(d.id)) : devs;
  // The auto grid is computed over the FULL roster, hidden included — the
  // full card reserves grid cells for hidden devices (their ghosts keep a
  // place in the device editor), so the static card must too, or the same
  // visible marker with no saved position lands in different spots on the
  // two cards (HP-1511-01). Rendering still draws `devs` only.
  const defPos = defaultPositions(spaceDevs.filter((d) => !leds.has(d.id)), space, iconPct);

  // Hosted Static uses the same room-aware automatic aggregate as the full
  // card. Build it once for the whole render: room labels/fills must never
  // rescan the registry or fall back to visible markers only (#317).
  const iconRules = compileIconRules(
    o.cfg.settings?.icon_rules?.length ? o.cfg.settings.icon_rules : DEFAULT_ICON_RULES,
  );
  const roomClimate = roomClimateMap(
    planHass, iconRules, o.cfg.markers || [], effectiveExcludedIntegrations(o.cfg.settings),
  );
  const roomTemperature = (room: typeof space.rooms[number]): number | null => {
    const source = room.settings?.temp_source;
    if (source) return sourceValue(planHass, source, 'temp', o.cfg.markers || []);
    const key = roomClimateKey(space.id, room);
    return key ? roomClimate.get(key)?.temp ?? null : null;
  };

  // docs/CANVAS.md §4: the static card frames the CONTENT, exactly like the
  // full one — `space.vb` is only the stored hint now, and on a plan drawn
  // past the old unit square it framed empty canvas with the house off-screen.
  // Markers placed outside every room count too (a gate sensor by the fence)
  // — but only the ones this card DRAWS: a hidden device is never painted
  // here, so it must not stretch the frame either (DEV-2C947-01). It keeps
  // its grid cell above; the frame is presentation, the roster is not.
  const placed: ContentItem[] = [];
  for (const strip of leds.values()) for (const p of strip.points) {
    placed.push({ minX: p[0] * NORM_W, minY: p[1] * NORM_W, maxX: p[0] * NORM_W, maxY: p[1] * NORM_W });
  }
  for (const d of iconDevs) {
    const sv = o.layout[d.id];
    if (sv && sv.s === o.spaceId) {
      const x = sv.x * NORM_W, y = sv.y * NORM_W;
      placed.push({ minX: x, minY: y, maxX: x, maxY: y });
    }
  }
  const spCfg = o.cfg.spaces.find((space) => space.id === o.spaceId) || {};
  if (!disp.hideDecor) for (const shape of spCfg.decor || []) {
    if (shape?.kind !== 'model3d' && (shape?.kind !== 'image' || !o.decorAssetUrl?.(String(shape.asset_id || '')))) continue;
    const item = decorBoxItem(shape);
    if (item) placed.push(item);
  }
  const walls: WallEntry[] = Array.isArray(spCfg.walls) ? spCfg.walls : [];
  const basis = viewCoordinateBasis(spCfg);
  const cellCm = GRID_PITCH / basis.sceneUnitsPerCm; // Legacy symbol inputs.
  const zeroWalls = resolveZeroWalls(spCfg, space, NORM_W, GRID_PITCH * 0.02);
  const projectedOpenings = geometryOpenings(spCfg, space, basis.sceneUnitsPerCm, NORM_W);
  const partitionCuts = geometryPartitionOpeningCuts(projectedOpenings);
  const physicalFingerprint = contentFingerprint({
    partitions: space.partitions,
    columns: space.wall_columns,
    unitsPerCm: basis.sceneUnitsPerCm,
    partitionCuts,
  });
  const extras = cachedStaticPhysicalBodies(
    o.cfg, space.id, physicalFingerprint,
    () => physicalBodyParts(
      space, basis.sceneUnitsPerCm, GRID_PITCH * 0.0002,
      partitionCuts,
    ).all,
  );
  for (const body of extras) {
    const xs = body.map((p) => p[0]), ys = body.map((p) => p[1]);
    if (xs.length) placed.push({
      minX: Math.min(...xs), minY: Math.min(...ys),
      maxX: Math.max(...xs), maxY: Math.max(...ys),
    });
  }
  for (const line of zeroWalls.lines) placed.push({
    minX: Math.min(line[0], line[2]), minY: Math.min(line[1], line[3]),
    maxX: Math.max(line[0], line[2]), maxY: Math.max(line[1], line[3]),
  });
  for (const stair of space.stairs) {
    const outline = stairOutline(stair);
    const xs = outline.map((point) => point[0]), ys = outline.map((point) => point[1]);
    if (xs.length) placed.push({
      minX: Math.min(...xs), minY: Math.min(...ys),
      maxX: Math.max(...xs), maxY: Math.max(...ys),
    });
  }

  // Resolve architectural opening hosts before framing: tight house mode must
  // include their maximum painted envelope without consulting live state.
  const roomOpenings = geometryRoomOpeningInputs(
    projectedOpenings, space, walls, zeroWalls.contour,
    GRID_STEP_N, basis.sceneUnitsPerCm, NORM_W,
  );
  const structureFingerprint = contentFingerprint({
    rooms: space.rooms, walls, unitsPerCm: basis.sceneUnitsPerCm, zero: zeroWalls.contour,
  });
  const openingIndex = projectedOpenings.some(
    (opening) => walls.length || (!opening.partitionHost && opening.type === 'gate'),
  ) ? cachedStaticOpeningIndex(o.cfg, space.id, structureFingerprint, () => openingWallIndex(
      space.rooms, walls, zeroWalls.contour, GRID_STEP_N, basis.sceneUnitsPerCm, NORM_W,
    )) : null;
  const visibleSpec = (
    opening: GeometryOpeningProjection, amount: number, base = '', tone = '',
  ): OpeningVisibleSpec => {
    const face = staticOpeningFace(opening, openingIndex, walls.length > 0);
    return { type: opening.type, length: opening.rlen, angle: opening.angle,
      visual: resolveOpeningVisual(opening, eid => renderOpeningEntityAvailable(planHass, eid)
        ? planHass.states?.[eid] : null, amount),
      handleSides: openingWindowHandleSides(opening, space.rooms, face.cm, cellCm, GRID_PITCH),
      sensorDriven: !!opening.contact,
      amount, flipH: !!opening.flip_h, flipV: !!opening.flip_v,
      base, tone, cellCm, gridPitch: GRID_PITCH, face,
      swingDepth: openingSwingDepth(opening, openingIndex) };
  };
  const openingBounds = disp.hideOpenings ? [] : projectedOpenings.flatMap((opening) => {
    const bounds = openingVisibleBounds(visibleSpec(opening, 0), [opening.rx, opening.ry]);
    return bounds ? [bounds] : [];
  });
  placed.push(...openingBounds);
  const fit = resolveSpaceCardFit(o.fit);
  const needsCanonicalWallGeometry = !!(
    walls.length || (extras.length && disp.showBorders)
  );
  const wallGeometryFingerprint = needsCanonicalWallGeometry
    ? contentFingerprint({ structureFingerprint, extras, openings: roomOpenings })
    : '';
  const canonicalWallGeometry = needsCanonicalWallGeometry
    ? cachedStaticWallGeometry(o.cfg, space.id, wallGeometryFingerprint, () => {
      const built = wallBodiesUnionPath(
        space.rooms, walls, zeroWalls.contour, roomOpenings,
        GRID_STEP_N, basis.sceneUnitsPerCm, NORM_W, extras,
      );
      // #375: keep the full-card fingerprint on the geometry even though #373
      // needs to build it before choosing the static card frame.
      if (built) Object.defineProperty(built, 'sourceFingerprint', {
        value: lightGeometryFingerprint(spCfg, basis.sceneUnitsPerCm),
        enumerable: false,
      });
      return built;
    })
    : null;

  const contentFrame = (): ReturnType<typeof spaceFrame> => spaceFrame(
    space, placed, o.compactTopFrame
      ? { top: 0, right: 0.05, bottom: 0.05, left: 0.05 }
      : 0.05,
  );
  let fr = contentFrame();
  if (fit === 'house') {
    const structure: ContentItem[] = [];
    const roomStrokeHalf = (12.5 * basis.canonicalToScene) / 2;
    const wallStrokeHalf = (3 * basis.canonicalToScene) / 2;
    for (const room of space.rooms) {
      const item = roomItem(room);
      if (item) structure.push(expandItem(item, roomStrokeHalf));
    }
    // #384: hidden architecture must not vote in the tight frame. Wall
    // bodies, extras and zero walls all render only under show_borders
    // (see the wallUnion/zero-wall gates below) — the frame follows the
    // same visibility, mirroring the hideOpenings guard for symbols.
    if (disp.showBorders) for (const component of canonicalWallGeometry?.components || []) {
      const item = itemOfGeometry(component.geom);
      if (item) structure.push(expandItem(item, wallStrokeHalf));
    }
    // Keep degraded/isolated bodies reachable even if a boolean union elected
    // to render them as separate components or failed one merge.
    if (disp.showBorders) for (const body of extras) {
      const item = itemOfGeometry(body);
      if (item) structure.push(expandItem(item, wallStrokeHalf));
    }
    if (disp.showBorders) for (const line of zeroWalls.lines) {
      const item: ContentItem = {
        minX: Math.min(line[0], line[2]), minY: Math.min(line[1], line[3]),
        maxX: Math.max(line[0], line[2]), maxY: Math.max(line[1], line[3]),
      };
      structure.push(expandItem(item, roomStrokeHalf));
    }
    structure.push(...openingBounds);
    fr = structuralFrame(structure) || fr;
  }
  const rotation = o.rotation || 0;
  fr = turnRect(fr, rotation);
  const vb = [fr.x, fr.y, fr.w, fr.h];

  // Missing/transparent data stays empty; light pools never add a uniform base.
  const resolvedRoomFills = new Map(space.rooms.map((room) => {
    const fill = roomFillModeOf(disp.fill, room);
    const tempRange = roomTempRangeOf(disp.tempMin, disp.tempMax, room);
    return [room, resolveEffectiveRoomFill(
      fill,
      fill === 'lqi' && room.area ? areaLqi(planHass, spaceDevs, room.area) : null,
      fill === 'light'
        ? resolvedLightState(resolvedLightSources(planHass, spaceDevs, room, o.virtualLights))
        : 'none',
      fill === 'temp' ? roomTemperature(room) : null,
      tempRange.min,
      tempRange.max,
      colors,
      roomCustomFillOf(disp.customFill, room),
    )] as const;
  }));
  // Server records are immutable; HA ticks retain this exact object.
  let floorFingerprint = staticFloorFingerprintMemo.get(spCfg);
  if (!floorFingerprint) {
    floorFingerprint = cleanFloorFingerprint(spCfg);
    staticFloorFingerprintMemo.set(spCfg, floorFingerprint);
  }
  const paintKey = `${space.id}|${floorFingerprint}`;
  let floorEntry = walls.length && projectedOpenings.length ? lruGet(staticRoomFloorPaintCache, paintKey) : undefined;
  if (!floorEntry && walls.length && projectedOpenings.length) {
    const cuts = wallEdgeBodies(space.rooms, walls, zeroWalls.contour,
      GRID_STEP_N, basis.sceneUnitsPerCm, NORM_W).map(b => [b.a[0], b.a[1], b.b[0], b.b[1]]);
    let paint = new Map<string, RoomFloorPaint>();
    try {
      const tunnels = openingIndex ? openingTunnelGeometriesFromIndex(openingIndex,
        projectedOpenings.map(o => ({ x: o.rx, y: o.ry, angle: o.angle, length: o.rlen }))) : [];
      const polys = space.rooms.map(roomPoly);
      const seeds = space.rooms.flatMap((room, index) => {
        const poly = polys[index]; if (!poly) return [];
        const floor = room.id ? innerContourForRoom(space.rooms, room.id, walls, zeroWalls.contour,
          GRID_STEP_N, basis.sceneUnitsPerCm, NORM_W, canonicalWallGeometry?.roomGeom,
          canonicalWallGeometry?.multiWallNodes) || poly : poly;
        const clean = extras.length ? floorMinusBodies(floor, extras) : null;
        const holes = islandsOf(floor, polys.filter((p, i) => i !== index && !!p) as number[][][]);
        return [{ id: room.id || '#' + index, geom: roomFloorGeometry(floor, holes, clean) }];
      });
      if (canonicalWallGeometry) paint = buildRoomFloorPaint(seeds, projectedOpenings, tunnels,
        canonicalWallGeometry.components.map(component => component.geom).filter(geom => geom?.length));
    } catch { /* Same conservative fallback as full View: retain the existing floor. */ }
    floorEntry = { paint, cuts }; lruSet(staticRoomFloorPaintCache, paintKey, floorEntry, 8);
  }
  const shownRooms = space.rooms
    .filter((r) => r.area || disp.showBorders || roomFillModeOf(disp.fill, r) !== 'none');
  // #745: keyed like the full card's rooms (plan.styles.ts, #525/#534/#742/#745): a bare map() handed a
  // room node to a stranger on a new `space` or a config event, and `.room`'s transition drew its fill in.
  const roomShapes = keyed(space.id, repeat(shownRooms, (r, index) => r.id || index, (r) => {
      let cls = 'room ' + (space.bg ? 'overlay' : 'yard');
      let style = '';
      // tier 3 wins over the space, exactly as on the full card (HP-1454-07)
      const fill = roomFillModeOf(disp.fill, r);
      if (disp.showBorders || fill !== 'none') {
        cls += ' styled';
        const parts = [`--room-stroke:${disp.color}`, `--room-stroke-op:${
          disp.showBorders && !zeroWalls.contour.length ? disp.opacity : 0}`];
        // fill rendered exactly as configured on the full card (snapshot of current states)
        const fillC = resolvedRoomFills.get(r) || null;
        if (fillC) {
          cls += ' filled';
          parts.push(`--room-fill:${fillC.color}`, `--room-fill-op:${fillC.opacity.toFixed(3)}`);
        } else {
          parts.push('--room-fill:transparent', '--room-fill-op:0');
        }
        style = parts.join(';');
      }
      // docs/STYLING-HOOKS.md §3/§5: the static card carries the same hooks for
      // the objects it draws — a card-mod rule written for the plan reads here
      // too (in its own block: this is a different card, with its own root).
      const hpId = r.id || nothing;
      const hpArea = r.area || nothing;
      const paint = floorEntry?.paint.get(r.id || '#' + space.rooms.indexOf(r));
      const poly = roomPoly(r);
      if (paint) cls += ' noedge';
      const shape = paint
        ? svg`<path class="${cls}" style="${style}" data-hp="room" data-id=${hpId} data-area=${hpArea}
            fill-rule="evenodd" d=${paint.path}></path>`
        : r.poly
        ? svg`<polygon class="${cls}" style="${style}" data-hp="room" data-id=${hpId} data-area=${hpArea}
            points="${r.poly.map((p) => p.join(',')).join(' ')}"></polygon>`
        : svg`<rect class="${cls}" style="${style}" data-hp="room" data-id=${hpId} data-area=${hpArea}
            x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${Math.min(r.w!, r.h!) * 0.03}"></rect>`;
      const outline = paint && poly && disp.showBorders && !zeroWalls.contour.length
        ? svg`<path class="room-outline" fill="none" stroke=${disp.color} stroke-opacity=${disp.opacity}
            stroke-width=${(12.5 * basis.canonicalToScene)}
            d=${outlineWithout(poly, zeroWalls.contour.concat(floorEntry?.cuts || []), GRID_PITCH * 0.02)
              .map(line => `M ${line[0]} ${line[1]} L ${line[2]} ${line[3]}`).join(' ')}></path>` : nothing;
      return svg`${shape}${outline}`;
    }));

  // Opt-in radial pools share the full plan's independent room-level Glow gates.
  const glowEnabledRooms = space.rooms.filter((room) => roomGlowOf(disp.glow, room));
  const planLightSources = resolvedLightSources(planHass, devs, null, o.virtualLights);
  let lightFrame: PresentationLightFrame | undefined;
  const showLqi = effectiveShowLqi(o.cfg.settings, disp.showLqi, o.showSignal);
  const showBattery = showDeviceBatteryOf(o.cfg.settings, spCfg.settings);
  const batteryLowOnly = deviceBatteryModeOf(o.cfg.settings, spCfg.settings) === 'low';
  let batteryContext: ReturnType<typeof createDeviceBatteryContext> | undefined;
  const presentationOf = (d: DevItem) => {
    const captured = o.presentations?.get(presentationSnapshotKey(d.id, showLqi));
    if (captured) return captured;
    const showDeviceBattery = showBattery && !leds.has(d.id);
    return resolveDevicePresentation(planHass, d, {
      liveStates: o.liveStates !== false,
      showTemperature: o.showTemperature !== false,
      showSignal: showLqi,
      showBattery: showDeviceBattery,
      batteryLowOnly,
      batteryContext: showDeviceBattery
        ? batteryContext ??= createDeviceBatteryContext(planHass, registryHass) : undefined,
      activityRuntime: o.activityRuntime?.get(d.id),
      sourceDetails: false,
      lightDevices: devs,
      lightSources: planLightSources,
      lightFrame: lightFrame ??= new PresentationLightFrame(planLightSources),
      registryHass,
      reducedMotion: o.reducedMotion,
    });
  };
  // #780 r1 M1: a strip keeps its value badge at the half-length anchor, passive.
  const ledBadges = leds.size ? devs.filter((d) => leds.has(d.id)).map((d) => {
    const presentation = presentationOf(d), face = renderDeviceShadowFace(presentation);
    const a = ledAnchor(leds.get(d.id)!.points, NORM_W);
    const [left, top] = framePercent([a.x, a.y], fr, rotation);
    return face === nothing ? nothing : html`<div class="dev led-badge ${presentation.offline ? 'unavail' : ''} ${deviceThemeClass(planHass)}" data-led-badge=${d.id} aria-hidden="true"
      style="left:${left}%;top:${top}%">${face}</div>`;
  }) : nothing;
  // #764: markers and opening symbols are keyed like the rooms above (#745): `.device-core`
  // and `.op-leaf`/`.op-arc` transition, and a positional node animated a stranger's state.
  // Paint and contact safety share the same canonical physical opening inputs.
  o.contactFrame?.({ key: `${space.id}|${contentFingerprint(spCfg)}|${disp.showBorders}`, enabled: true,
    space:space.id,layout:o.layout,rotation,
    floor: disp.showBorders ? { config: spCfg, model: space } : undefined,
    markers: iconDevs.filter((d) => d.bindingStatus?.kind !== 'ha_disabled').map((d) => ({
      id: d.id, ...markerPos(d, o.layout, o.cfg, defPos, space, areaRelocationIds),
      virtual:d.virtual===true||d.bindingKind==='virtual',
      diameter: deviceBasePct / 100 * iconUnit(space) * presentationOf(d).scale,
    })) });
  const markers = keyed(space.id, repeat(iconDevs, (d) => d.id, (d) => {
    const authored = markerPos(d, o.layout, o.cfg, defPos, space, areaRelocationIds);
    const p=o.contactPosition?.(d.id,authored)??authored;
    const [left, top] = framePercent([p.x, p.y], fr, rotation);
    const resolved = presentationOf(d);
    const presentation = rotation && typeof d.marker?.angle === 'number'
      ? { ...resolved, angle: resolved.angle + rotation } : resolved;
    const st = [`left:${left}%`, `top:${top}%`, ...deviceFaceStyle(presentation)];
    const a11yState = deviceA11yState(presentation);
    const deviceAriaLabel = deviceAccessibleLabel([
      d.name,
      t(o.lang, (`marker.state_a11y_${a11yState}`) as any),
      presentation.pulse.kind !== 'none'
        ? t(o.lang, (`marker.pulse_a11y_${presentation.pulse.reason}`) as any) : '',
      presentation.maintenance ? t(o.lang, 'device.issues.maintenance_a11y') : '',
      presentation.attention || '',
      presentation.valueFullText || presentation.valueText || '',
      valueBadgeTitle(presentation.valueBadge),
      presentation.lqiText != null && presentation.lqiBand
        ? t(o.lang, (`marker.lqi_a11y_${presentation.lqiBand}`) as any, {
            value: presentation.lqiText,
          }) : '',
    ]);
    /* css-uses {"owner":"renderSpaceStatic","kind":"class","values":["static-icon","alarm","unavail","power-off","on","open","lock-locked","lock-unlocked","activity-event","activity-presence","activity-transition","activity-running","pulse-gen2","activity-gen2"],"reason":"The static face consumes the same finite presentationClasses vocabulary as the full card"} */
    return html`<div class="dev ${deviceThemeClass(planHass)} ${presentation.classes.join(' ')} ${d.virtual ? 'virtual' : ''} ${presentation.valueText != null ? 'valonly' : ''}"
      data-hp="device" data-id="${d.id}" data-entity=${d.primary || nothing} data-area=${d.area || nothing}
      role="img" aria-label=${deviceAriaLabel}
      data-state=${a11yState}
      data-lqi-band=${presentation.lqiText != null ? presentation.lqiBand || nothing : nothing}
      data-binding-status=${d.bindingStatus?.kind === 'ha_disabled' ? 'ha-disabled' : d.bindingStatus?.kind || 'active'}
      data-disabled-reason=${presentation.disabledReason ? presentation.disabledReason.replace('_', '-') : nothing}
      style="${st.join(';')}">
      ${renderDeviceFace(presentation, {
        surface: 'static-card',
        newDevice: areaRelocationIds.has(d.id)
          || !!o.cfg.settings?.new_device_ids?.includes(d.id),
        newDeviceTitle: t(o.lang, 'device.new'),
      })}
    </div>`;
  }));

  const labels = disp.showNames
    ? space.rooms
        .filter((r) => r.name)
        .map((r) => {
          const p = labelPos(r, space.id, o.layout, o.cfg);
          const [left, top] = framePercent([p.x, p.y], fr, rotation);
          const nameColor = roomNameColorOf(disp.nameColor, r);
          const op = nameColor.a;
          return html`<div class="roomlabel"
            data-hp="room-label" data-id=${r.id || nothing} data-area=${r.area || nothing}
            style="left:${left}%;top:${top}%;color:${nameColor.c};opacity:${op}">${r.name}</div>`;
        })
    : [];

  const bgHref = space.bg ? (o.displayUrl ? o.displayUrl(space.bg.href) : space.bg.href) : '';
  const backdropPaint = space.bg ? backdropPaintBox(space.bg,basis) : null;
  const decorImages = (spCfg.decor || []).flatMap((shape: DecorShape) => {
    if (disp.hideDecor || (shape?.kind !== 'image' && shape?.kind !== 'model3d' && shape?.kind !== 'furniture')) return [];
    const projection = projectDecorImage(shape, NORM_W, NORM_W);
    if (!projection) return [];
    const [x, y, w, h, opacity, transform] = projection;
    const raw = shape.kind === 'image' ? o.decorAssetUrl?.(shape.asset_id) ?? '' : '';
    const href = shape.kind === 'model3d' ? o.decorModelTopView?.(shape.asset_id, shape.id)
      : shape.kind === 'furniture' ? o.furniturePreview?.(shape)
      : raw && o.displayUrl ? o.displayUrl(raw) : raw;
    if (!href) return shape.kind === 'model3d' ? [
      svg`<rect class="dmodel-contour" data-hp="decor" data-id=${shape.id} data-kind="model3d"
        x=${x} y=${y} width=${w} height=${h} transform=${transform}
        fill="none" stroke="var(--secondary-text-color)" stroke-dasharray="4 3"
        vector-effect="non-scaling-stroke" pointer-events="none"><title>${shape.name}</title></rect>`,
    ] : [];
    return [svg`<image class="dimage" data-hp="decor" data-id=${shape.id} data-kind=${shape.kind}
      href=${href} x=${x} y=${y} width=${w} height=${h}
      opacity=${opacity}
      @load=${raw ? () => o.assetLoaded?.(raw, href) : nothing}
      @error=${shape.kind === 'furniture' ? () => o.furniturePreviewFailed?.(href) : nothing}
      preserveAspectRatio="none" transform=${transform} pointer-events="none"></image>`];
  });
  // The static card paints the same four-phase environment as full View.
  // Wedges stay full-card-only; the decorative background is independent.
  // #718: a static background gets the moon in its own sky layer instead.
  const spaceSettings = (o.cfg.spaces.find((sp: any) => sp.id === o.spaceId) as any)?.settings || {};
  const daynight = bgModeOf(o.cfg?.settings, spaceSettings) === 'daynight';
  const dayCycleNow = o.dayCycleNow ?? new Date();
  const dayCycle = daynight ? resolveDayCycle(planHass, dayCycleNow) : null;
  const moonSky = moonSkyState(o.cfg?.settings, daynight, 1, planHass, dayCycleNow);
  const background = spaceBackgroundOf(spaceSettings.background_images);
  const phase = background.mode === 'phases'
    ? (dayCycle ?? moonSky ?? resolveDayCycle(planHass, dayCycleNow)).phase : undefined;
  const backgroundId = backgroundAssetId(background, phase);
  const rawBackgroundUrl = backgroundId ? o.backgroundAssetUrl?.(backgroundId) || '' : '';
  const backgroundMedia = backgroundId && rawBackgroundUrl && o.backgroundAuthority
    ? { id: backgroundId, authority: o.backgroundAuthority, displayUrl: () => o.displayUrl ? o.displayUrl(rawBackgroundUrl) : rawBackgroundUrl }
    : undefined;
  const stageBg = stageBgOf(o.cfg?.settings, disp);

  // Opaque plan paper, same contract as the full card (docs/DECOR-EDITOR.md §3.3):
  // the paper is ALWAYS the ROOM CONTOURS and only them — never their bounding
  // box, and (since v1.58.0) never the backdrop image rect either. The scene
  // colour therefore reaches the exterior walls of an L-shaped house, fills the
  // gaps between detached buildings, and an empty space has no paper at all,
  // image or no image. The picture is drawn ON the paper, one layer above.

  const paperShapes: PaperShape[] = walls.length && canonicalWallGeometry?.paperD
    ? [{ path: canonicalWallGeometry.paperD }]
    : paperRoomShapes(space.rooms);
  const wallUnion = disp.showBorders ? canonicalWallGeometry : null;
  const pxPerUnit = o.stageWidth && vb[2] ? o.stageWidth / vb[2] : 1;
  // Same rule as the interactive card, from the same function: the two used to
  // drift apart at any zoom other than 1 (#230 §3).
  const hatchStep = wallHatchSceneStep(basis.canonicalToScene);
  const solidWall = !!wallUnion && (wallBodyNeedsSolid(wallUnion.depthUnits, pxPerUnit)
    || wallHatchNeedsSolid(hatchStep, pxPerUnit));
  const wallStroke = disp.color || '#607d8b';
  let glowPools: TemplateResult | typeof nothing = nothing;
  let lightScene: LightBarrierScene | null = null;
  const glowRuntime = o.glowRuntime;
  if (!o.lightPools || !glowRuntime || !glowEnabledRooms.length) {
    if (glowRuntime) forgetGlowSpace(glowRuntime.state, glowRuntime.host, space.id);
  } else {
    const lightOpenings = projectedOpenings;
    const revision = resolveLightBarrierRevision({
      rawSpaceConfig: spCfg,
      space,
      openings: lightOpenings,
      cellCm,
      gridPitch: GRID_PITCH,
      openingAmount: (opening) => {
        return resolvedOpeningAmount(opening, eid => renderOpeningEntityAvailable(planHass, eid)
          ? planHass.states?.[eid] : null);
      },
      openingIntervals: opening => openingTransmissionIntervals(opening,
        eid => renderOpeningEntityAvailable(planHass, eid) ? planHass.states?.[eid] : null, opening.rlen / GRID_PITCH * cellCm),
    });
    const scene = cachedStaticLightBarriers(
      o.cfg,
      space.id,
      revision.fingerprint,
      () => buildLightBarrierScene({
        space,
        revision,
        walls,
        zeroWalls,
        wallKeyPitch: GRID_STEP_N,
        cellCm,
        gridPitch: GRID_PITCH,
        coordScale: NORM_W,
        sharedWallGeometry: canonicalWallGeometry,
        physicalBodies: (partitionCuts) => physicalBodyParts(
          space, basis.sceneUnitsPerCm, GRID_PITCH * 0.0002, partitionCuts,
        ).all,
      }),
    );
    const configuredRadius = Number(
      (o.cfg.settings as { glow_radius_cm?: unknown }).glow_radius_cm,
    );
    const defaultRadiusCm = Number.isFinite(configuredRadius) && configuredRadius > 0
      ? configuredRadius : 300;
    const candidates = resolveGlowCandidates({
      hass: planHass,
      devices: devs,
      virtualLights: o.virtualLights,
      spaceId: space.id,
      defaultColor: colors.glow_light.c,
      paletteAlpha: colors.glow_light.a,
      defaultRadiusUnits: (defaultRadiusCm / cellCm) * GRID_PITCH,
      cellCm,
      gridPitch: GRID_PITCH,
      position: (device) => {
        const authored=markerPos(device,o.layout,o.cfg,defPos,space,areaRelocationIds);
        return o.contactPosition?.(device.id,authored)??authored;
      },
    });
    const seen = new Set<string>();
    const spots: GlowSpot[] = [];
    lightScene = scene;
    for (const candidate of candidates) {
      seen.add(candidate.key);
      if (leds.has(candidate.key.slice(space.id.length + 1))) continue;
      if (glowSourceInOpaqueBody(candidate.pos, scene)) {
        forgetGlowSource(glowRuntime.state, glowRuntime.host, candidate.key);
        continue;
      }
      const transition = transitionGlowSource(
        glowRuntime.state, glowRuntime.host,
        candidate.key, !!candidate.appearance,
      );
      if (!transition) continue;
      if (candidate.appearance) {
        glowRuntime.state.lastAppearance.set(candidate.key, candidate.appearance);
      }
      const appearance = glowRuntime.state.lastAppearance.get(candidate.key);
      if (!appearance) continue;
      const clipKey = `${space.id}|${scene.fingerprint}|${candidate.pos.x.toFixed(4)},${candidate.pos.y.toFixed(4)}|${candidate.radius.toFixed(4)}`;
      const cachedClip = readGlowClip(glowRuntime.state, clipKey);
      const geometry = cachedClip.hit ? cachedClip.value : buildGlowClipGeometry({
        spaceId: space.id,
        source: candidate.pos,
        radius: candidate.radius,
        scene,
        polygons: revision.polygons,
        onBoundsFailure: (roomId, phase) => warnGlowGeometryFallback(
          glowRuntime.state, space.id, scene.fingerprint, roomId, phase,
        ),
      });
      if (!cachedClip.hit) writeGlowClip(glowRuntime.state, clipKey, geometry);
      spots.push({
        key: candidate.key,
        sourceEid: candidate.sourceEid,
        domId: transition.domId,
        entering: transition.entering,
        leaving: transition.leaving,
        pos: candidate.pos,
        c: appearance.c,
        alpha: appearance.alpha,
        geometry,
        r: candidate.radius,
      });
    }
    pruneGlowSources(glowRuntime.state, glowRuntime.host, space.id, seen);
    if (spots.length) {
      const allEnabled = glowEnabledRooms.length === revision.polygons.length;
      // #375: the clip depends only on the geometry (revision.geometryFingerprint
      // covers spCfg) and on WHICH rooms have glow disabled — not on entity
      // states. Cache it instead of recomputing boolean geometry every hass tick.
      const enabledClipKey = `${revision.geometryFingerprint}|${
        space.rooms.filter((room) => !glowEnabledRooms.includes(room))
          .map((room) => room.id || `#${space.rooms.indexOf(room)}`).sort().join(',')}`;
      const enabledClip = allEnabled ? null : cachedStaticEnabledClip(
        o.cfg, space.id, enabledClipKey, () => glowEnabledRooms.flatMap((room) => {
          const poly = roomPoly(room);
          if (!poly) return [];
          const floorPoly = walls.length && room.id
            ? (innerContourForRoom(
                space.rooms, room.id, walls, zeroWalls.contour,
                GRID_STEP_N, basis.sceneUnitsPerCm, NORM_W,
                canonicalWallGeometry?.roomGeom,
                canonicalWallGeometry?.multiWallNodes,
              ) || poly)
            : poly;
          // #375: bbox prefilter, same as the full card's clean-floor cache —
          // bodies entirely outside the room's bounding box cannot cut it.
          const xs = floorPoly.map((point: number[]) => point[0]);
          const ys = floorPoly.map((point: number[]) => point[1]);
          const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
          const bodies = extras.filter((body) => {
            const bx = body.map((point: number[]) => point[0]);
            const by = body.map((point: number[]) => point[1]);
            return Math.max(...bx) >= box[0] && Math.min(...bx) <= box[2]
              && Math.max(...by) >= box[1] && Math.min(...by) <= box[3];
          });
          const cleanGeometry = bodies.length ? floorMinusBodies(floorPoly, bodies) : null;
          const clean = cleanGeometry ? polyclipPathD(cleanGeometry) : '';
          const holes = islandsOf(
            floorPoly,
            revision.polygons
              .filter(({ room: other }) => other !== room)
              .map(({ poly: other }) => other),
          );
          const path = (points: number[][]) =>
            `M ${points.map((point) => `${point[0]} ${point[1]}`).join(' L ')} Z`;
          return [[clean || path(floorPoly), ...holes.map(path)].join(' ')];
        }),
      );
      const feather = resolveGlowFeather(
        glowRuntime.state,
        o.stageWidth && vb[2] ? o.stageWidth / vb[2] : 1,
        true,
      );
      glowPools = renderGlowPools({
        spots,
        enabledClip,
        feather: feather.feather,
        featherEnabled: feather.enabled,
        screenBlend: glowRuntime.screenBlend,
      });
    }
  }
  const openingSymbols = disp.hideOpenings ? [] : keyed(space.id, repeat<GeometryOpeningProjection>(
    projectedOpenings.filter((opening) => opening.type !== 'passage'),
    (opening, index) => opening.id || index, (opening) => {
    const available = renderOpeningEntityAvailable(planHass, opening.contact);
    const amount = resolvedOpeningAmount(opening, eid => renderOpeningEntityAvailable(planHass, eid)
      ? planHass.states?.[eid] : null);
    const active = amount > 0 && !!opening.contact && available;
    const spec = visibleSpec(opening, amount, wallStroke, active ? 'var(--hp-open)' : wallStroke);
    spec.sensorActive = active;
    return svg`<g class="opening static-opening" data-hp="opening"
      data-id=${opening.id} data-kind=${opening.type} pointer-events="none"
      transform="translate(${opening.rx} ${opening.ry}) rotate(${opening.angle})">
      ${renderOpeningVisibleGeometry(spec)}
    </g>`;
  }));
  const stairShapes = space.stairs.map((stair) => {
    const geometry = cachedStairRenderGeometry(stair, cellCm);
    return svg`<g class="hp-stair" data-hp="stair" data-id=${stair.id} data-kind=${stair.kind}
      data-target-state="fixed"
      style=${stairStyleVars(stair, cellCm, GRID_PITCH, stairFallback)}
      aria-hidden="true" pointer-events="none">
      <polygon class="hp-stair-outline" points=${geometry.outline.map((point) => point.join(',')).join(' ')}></polygon>
      ${geometry.trapezoid.map((line) => svg`<line class="hp-stair-trapezoid"
        x1=${line.a[0]} y1=${line.a[1]} x2=${line.b[0]} y2=${line.b[1]}></line>`)}
      ${geometry.treads.map((line) => svg`<line class="hp-stair-tread"
        x1=${line.a[0]} y1=${line.a[1]} x2=${line.b[0]} y2=${line.b[1]}></line>`)}
      <path class="hp-stair-arrow" d=${geometry.arrowPath}></path>
    </g>`;
  });

  return html`
    <div class="hp-static-stage${dayCycle ? ` daycycle phase-${dayCycle.phase}` : ''}"
      data-hp-plan-rotation=${rotation}
      ?inert=${!!o.inert}
      style="aspect-ratio:${vb[2]}/${vb[3]}${stageBg ? ';background:' + stageBg : ''};--hp-cell-visual-scale:${basis.backdropRasterToScene};--hp-vector-coordinate-ratio:${basis.canonicalToScene};--wall-fill:${disp.wallFill.c};--wall-fill-op:${disp.wallFill.a}">
      ${renderDayCycleEnvironment(dayCycle, 1, moonLayer(o.moonHost, o.cfg?.settings, dayCycle), backgroundMedia,
        hasActiveBackground(background))}
      ${moonLayer(o.moonHost, o.cfg?.settings, moonSky, 1)}
      <svg class="hp-static-plan-svg" viewBox="${vb[0]} ${vb[1]} ${vb[2]} ${vb[3]}" preserveAspectRatio="xMidYMid meet">
        <g transform=${rotation ? turnMatrix(rotation) : nothing}>
        ${wallUnion ? svg`<defs>
          <pattern id="hp-wall-hatch" patternUnits="userSpaceOnUse"
            width="${hatchStep}" height="${hatchStep}" patternTransform="rotate(45)">
            <path d="M0 0 L0 ${hatchStep}" stroke="${wallStroke}"
              stroke-width="${2 * (hatchStep / HATCH_BASE_STEP_UNITS)}"></path>
          </pattern>
        </defs>` : nothing}
        ${renderPaperShapes(paperShapes)}
        ${bgHref
          ? svg`<image href="${bgHref}" x="${backdropPaint!.x}" y="${backdropPaint!.y}" width="${backdropPaint!.w}" height="${backdropPaint!.h}"
              opacity=${space.bg!.opacity ?? 1}
              @load=${() => o.assetLoaded?.(space.bg!.href, bgHref)}
              transform=${backdropPaint!.transform ?? nothing}
              preserveAspectRatio="none" />`
          : nothing}
        <g class=${floorEntry?.paint.size ? 'room-floor-paint-layer' : nothing}>${roomShapes}</g>
        ${disp.showBorders && zeroWalls.contour.length
          ? svg`<g class="room-outlines" aria-hidden="true" pointer-events="none">
              ${space.rooms.map((room) => {
                const poly = roomPoly(room);
                if (!poly) return nothing;
                const segments = outlineWithout(poly, zeroWalls.contour, GRID_PITCH * 0.02);
                return svg`<path class="room-outline" fill="none" stroke=${disp.color}
                  stroke-opacity=${disp.opacity}
                  stroke-width=${(12.5 * basis.canonicalToScene)}
                  d=${segments.map((line) => `M ${line[0]} ${line[1]} L ${line[2]} ${line[3]}`).join(' ')}></path>`;
              })}
            </g>`
          : nothing}
        <g class="decorlayer" pointer-events="none">${decorImages}</g>
        <g class="hp-stairs-layer" pointer-events="none">${stairShapes}</g>
        ${glowPools}
        ${showLed ? ledRuntime(space.id, ledReady)?.renderStaticLed({
          space, devices: spaceDevs, hass: planHass, virtualLights: o.virtualLights,
          defaultColor: colors.glow_light.c, paletteAlpha: colors.glow_light.a, cellCm,
          gridPitch: GRID_PITCH, iconPct, glowFor: (room) => !!o.lightPools && roomGlowOf(disp.glow, room),
          inRoom: (point, room) => pointInPolygon(point, roomPoly(room) || []), live: o.liveStates !== false,
          scene: lightScene, perUnit: pxPerUnit, owner: o.glowRuntime?.state || space,
          ready: ledReady,
          isConnected: ledConnected,
          bodies: { masonryGeometry: canonicalWallGeometry?.components.flatMap((c) => c.geom) || [], opaqueBodies: extras },
        }) ?? nothing : nothing}
        ${wallUnion
          ? svg`<g class="wallbodies" style="--room-stroke:${wallStroke}">
              ${wallUnion.paths.map((component) => svg`
                <path class="wallbody-fill" data-component=${component.id} d="${component.d}"
                  fill="${disp.wallFill.c}" fill-opacity="${disp.wallFill.a}"
                  fill-rule=${component.fillRule} stroke="none" pointer-events="none"></path>
                <path class="wallbody ${solidWall ? 'solid' : ''}"
                  data-hp="wall" data-id="union" data-kind="union" data-component=${component.id}
                  d="${component.d}" fill="${solidWall ? 'none' : 'url(#hp-wall-hatch)'}"
                  fill-rule=${component.fillRule} stroke="${wallStroke}"
                  stroke-width="${(3 * basis.canonicalToScene)}" pointer-events="none"></path>`)}
            </g>`
          : nothing}
        ${disp.showBorders && zeroWalls.lines.length
          ? svg`<g class="zero-walls ${zeroWalls.style}"
              data-zero-wall-style=${zeroWalls.style} aria-hidden="true" pointer-events="none">
              ${zeroWalls.lines.map((line) => svg`<line class="zero-wall"
                x1=${line[0]} y1=${line[1]} x2=${line[2]} y2=${line[3]}
                stroke=${wallStroke} stroke-width=${(12.5 * basis.canonicalToScene)}
                stroke-dasharray=${zeroWalls.style === 'dashed'
                  ? `${(35 * basis.canonicalToScene)} ${(35 * basis.canonicalToScene)}` : nothing}></line>`)}
            </g>`
          : nothing}
        ${openingSymbols}
        </g>
      </svg>
      ${''/* docs/CANVAS.md §6: the same expression as the full card. The
             static card has no zoom, but its frame is the CONTENT now, so a
             bare `iconPct` would make markers shrink relative to the plan the
             tighter the frame got. `iconCqw` keeps the resolved device base
             proportional to the plan's base unit, as it was when the frame
             was the stored view_box. */}
      <div class="devlayer" style="--icon-size:${iconCqw(iconPct, space, vb[2]).toFixed(3)}cqw;--device-base-size:${iconCqw(deviceBasePct, space, vb[2]).toFixed(3)}cqw">${markers}${ledBadges}${labels}</div>
    </div>
  `;
}
