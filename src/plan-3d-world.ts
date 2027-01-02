import { samePlan3dValues } from './plan-3d-dom-changes';
import { resolveFinish } from './finishes/catalog';
import type { PaintVisualSelection, PaintVisualTarget } from './finishes/editor';
import type { PaintOutline } from './finishes/outline';
import type { FinishImageSource, RoomFinishLayer } from './finishes/floor-renderer';
import type { ArchitecturalFinishMaterials } from './finishes/surface-renderer';
import type { FinishFaceParts, FinishProjection, MasonryFinishFaces, PaintedWall } from './finishes/wall-faces';
import type { OpeningCfg, PartitionCfg, WallColumnCfg } from './types';
import { columnFinishOf, type OpeningFinish, type OpeningPart, type SurfaceFinish } from './surface-finish';
import { ForegroundCut } from './plan-3d-cutaway';
import { RoofWindowWorld } from './roof-window-world';
import { LabModelWorld } from './lab-models';
import { houseBodies, outdoorModels, paintGroundShadow, type ExteriorLight } from './plan-3d-ground-shadow';
import type { LoadedModelAsset } from './model-assets';
import { ICON_DEPTH_RATIO } from './marker-height';
import { type Box3, BoxGeometry, BufferGeometry, CanvasTexture, Color, CustomBlending, DoubleSide, EdgesGeometry, Float32BufferAttribute,
  FrontSide, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, Quaternion, Vector3, Scene, SRGBColorSpace, SrcAlphaFactor, Texture, type Camera, type Material, type Object3D, type WebGLRenderer } from 'three';
import { difference, intersection, union, type Geom } from 'polyclip-ts';
import { geometryArea } from './physical-geometry';
import { CANONICAL_VIEW_BASIS } from './view-coordinate-basis';
import type { IsoWallBaseEntry } from './floor-geometry-frame';
import { colorLuma, isoOpeningMaterialVars, isoWallMaterial, parseCssColor } from './iso-materials';
import { FURNITURE_HEIGHT_SCALE, furnitureParts, furniturePlanPoint, furnitureVolumeFaces } from './iso-lab-furniture';
import { FURNITURE_VOLUME_RUNTIME } from './furniture-volume-runtime';
import { furnitureVerticalSize } from './furniture-height';
import { GRID_PITCH, GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';
import { RENDER_UNITS_PER_CM } from './physical-coordinates';
import { workstationParts } from './iso-lab-workstation';
import { sceneWallSectionHeight, type PlanPoint, type ViewRect } from './iso-projection';
import type { IsoOpeningPanel, IsoOpeningSurface } from './iso-openings';
import type { IsoOpeningRenderSurface, IsoRenderScene } from './iso-scene-geometry';
import type { DecorFurniture, DecorModel3d, StockFurnitureModel } from './editors/decor/types';
import { foregroundCutMode, type SpaceDisplay } from './logic';
import { stairRail } from './stair-rail';
import type { stairFinishes } from './stairs';
import { visibleStairFaces, visibleStairTreadEdges, straightStairInk, type PhysicalStairVolume } from './stairs-volume';
import type { grainTexture, SurfaceGrain } from './plan-3d-surface-grain';
import { Plan3dLightField, type Plan3dLight } from './plan-3d-light-field';
import { planFaceMesh, planPrismMesh, type Plan3dVertex } from './plan-3d-mesh';
import { Plan3dLocalPolygons, ringBounds } from './plan-3d-local-polygons';
import { plan3dCladWallSides, plan3dOpeningSurfaces, plan3dWallCaps, plan3dWallInk, plan3dWallShell, plan3dWallSideFaces, plan3dSplitCutWallSides,
  WALL_CUT_TICKS } from './plan-3d-wall-shell';
import { Plan3dTransparency } from './plan-3d-transparency';
import { installFurnitureBatchPaint, Plan3dFurnitureBatches } from './plan-3d-furniture-batches';
import { Plan3dMarkerLayer, type MarkerRaster, type Plan3dMarker } from './plan-3d-markers';
import { markPlan3dWalls } from './plan-3d-motion-layers';
import { markerContactChains } from './iso-marker-outline';
import { PAINT_BARRIER_MAX_MS } from './visual-continuity';
import { floorDetailSvg, floorOutsideDetail, plan3dFloorDetail, FLOOR_DETAIL_DELAY_MS, type FloorDetail } from './plan-3d-floor-detail';
import { sameContactShadows, type Plan3dContactShadow } from './plan-3d-contact-shadow';
import type { ContentItem } from './space-geometry';

type Polygon = readonly (readonly PlanPoint[])[];
type Paint = Readonly<{ color: string; grain?: SurfaceGrain; opacity: number; lit?: boolean; shadeSides?: boolean; floorPaint?: boolean; front?: boolean; glass?: boolean }>;

// All paint at floor height belongs behind model surfaces, including models
// at zero elevation. Reserve a constant gap for the overlays between the
// unshifted scene and the floor base. A negative slope bias can pull a whole
// room tint through a low solid as the perspective and raster resolution vary.
// Leave space for the independently tessellated floor polygons and overlays.
const FLOOR_BASE_DEPTH = { polygonOffset: true, polygonOffsetUnits: 80 } as const;
const FLOOR_OVERLAY_DEPTH = { polygonOffset: true, polygonOffsetUnits: 32 } as const;
type Face = readonly (readonly Plan3dVertex[])[];
type DrawObject = Mesh | LineSegments;

export interface Plan3dFurniture {
  record: DecorFurniture;
  shape: DecorFurniture;
  cabinet?: DecorFurniture;
  liftCm: number;
  color: string;
  opacity: number;
  fallback?: { parts: import('./furniture-volume-types').FurniturePart[]; height: number; elevation: number };
}

export interface Plan3dRoom {
  id: string;
  geometry: unknown;
  color: string;
  opacity: number;
  finish?: SurfaceFinish;
  finishImage?: FinishImageSource;
  custom?: boolean;
}

export interface Plan3dImage {
  url: string;
  x: number; y: number; w: number; h: number;
  angle: number;
  opacity: number;
}

export interface Plan3dLedRibbon {
  levels?: number[];
  anchors?: number[][];
  height?: number;
  id: string;
  owner?: string;
  path: { points: readonly PlanPoint[]; closed: boolean };
  width: number;
  depth: number;
  outline: string;
  color: string;
  opacity: number;
}

export interface Plan3dFloorInk {
  scope: string;
  key: readonly unknown[];
  bounds: ViewRect;
  detail?: boolean;
  imageBounds?(): ContentItem[];
  capture(signal: AbortSignal): Promise<Blob | null>;
}

type WallBase = {
  paths: NonNullable<IsoWallBaseEntry['value']>['paths'];
  bounds: ViewRect;
};

export interface Plan3dRoomHover {
  bounds: ViewRect;
  fillD: string;
  outlineD: string;
  accent: string;
}

export type { Plan3dContactShadow };

export interface Plan3dOutline {
  outlineAtCut?: (cut:ForegroundCut)=>string;
  height?: number;
  thickness?: number;
  id: string;
  members: readonly string[];
  outline: string;
  diameter: number;
  virtual: boolean;
  opacity?: number;
}

export interface Plan3dArchitectureFinish {
  wallCut?: SurfaceFinish;
  legacy?: boolean;
  scope: string;
  walls: readonly PaintedWall[];
  graph?: import('./plan-graph').PlanGraph;
  allWalls?: readonly PaintedWall[];
  columns: readonly WallColumnCfg[];
  openings: readonly OpeningCfg[];
  images: readonly FinishImageSource[];
}

export interface Plan3dWorldInput {
  architectureFinish?: Plan3dArchitectureFinish;
  paintPick?: boolean;
  paintSelection?: PaintVisualSelection;
  paintSources?: Omit<Plan3dArchitectureFinish, 'openings' | 'images' | 'scope'>;
  sky?: import('./plan-3d-sky').SkyRGB;
  exterior?: ExteriorLight;
  cameraCut?: SpaceDisplay['lowerWalls3d'];
  physical: IsoRenderScene['physical'];
  display: SpaceDisplay;
  paper: string;
  contrastColors?: { paper: string; ink: string };
  backdrop?: Plan3dImage;
  floorInk?: Plan3dFloorInk;
  wallBase?: WallBase | null;
  roomHover?: Plan3dRoomHover;
  openingTints?: readonly (readonly [string, { c: string; a: number }])[];
  panels: readonly IsoOpeningPanel[];
  rooms: readonly Plan3dRoom[];
  furniture: readonly Plan3dFurniture[];
  furnitureVolumeState?: ReturnType<typeof FURNITURE_VOLUME_RUNTIME.state>;
  modelShapes?: readonly DecorModel3d[];
  modelAssets?: ReadonlyMap<string, LoadedModelAsset>;
  modelAssetRevision?: string | number;
  roofWindows?: import('./roof-window-geometry').RoofWindow[];
  stairs?: readonly { id: string; volume: PhysicalStairVolume; color: string; finishes?: ReturnType<typeof stairFinishes>; catalog?: boolean }[];
  ribbons?: readonly Plan3dLedRibbon[];
  visualScale: number;
  decorWidth: number;
  decorHeight: number;
  lights: readonly Plan3dLight[];
  pointShadowIds?: readonly string[];
  /** #1778: how a linked lamp says that something is wrong. */
  lampAlerts?: Record<string, 'alarm' | 'unavailable'>;
  lampStill?: boolean;
}

function polygons(value: unknown): readonly Polygon[] {
  if (!Array.isArray(value) || value.some(polygon => !Array.isArray(polygon)
    || polygon.some(ring => !Array.isArray(ring)
      || ring.some(point => !Array.isArray(point) || point.length !== 2 || !point.every(Number.isFinite))))) {
    throw new Error('Invalid world geometry');
  }
  return value;
}

/** A single plan-space aperture for the depth surface, room fills, contacts
 * and mapped floor layers. No camera-dependent masks or extra pick planes. */
class StairWells {
  private readonly holes: Geom[];
  private readonly cuts = new WeakMap<object, readonly Polygon[]>();
  // The strong keys below live only until present() replaces StairWells
  // on the next change of opening outlines.
  private readonly overlaps = new WeakMap<object, Map<PlanPoint[], number>>();
  private readonly roomShapes = new WeakMap<object, Plan3dLocalPolygons>();

  constructor(readonly outlines: readonly PlanPoint[][] = []) {
    this.holes = outlines.map(ring => [ring] as Geom);
  }

  // Use the uncut floors. A flight straddling a doorway belongs to the
  // room containing most of its footprint, even if its centre is in a wall.
  floorColor(outline: PlanPoint[], rooms: readonly Plan3dRoom[], paper: string): string {
    let owner: Plan3dRoom | undefined, largest = 0;
    const bounds = ringBounds(outline);
    for (const room of rooms) {
      const shape = room.geometry as object;
      let areas = this.overlaps.get(shape);
      if (!areas) this.overlaps.set(shape, areas = new Map());
      let area = areas.get(outline);
      if (area === undefined) {
        let indexed = this.roomShapes.get(shape);
        if (!indexed) this.roomShapes.set(shape, indexed = new Plan3dLocalPolygons(polygons(shape)));
        const floor = indexed.near(bounds);
        area = floor.length ? geometryArea(intersection(floor as Geom, [outline] as Geom)) : 0;
        areas.set(outline, area);
      }
      if (area > largest) { largest = area; owner = room; }
    }
    if (!owner || owner.opacity <= 0) return paper;
    if (owner.opacity >= 1) return owner.color;
    // Bake the translucent room tint over its base so steps stay solid.
    return colorString(new Color(paper).convertLinearToSRGB()
      .lerp(new Color(owner.color).convertLinearToSRGB(), owner.opacity).convertSRGBToLinear());
  }

  cut(source: unknown): readonly Polygon[] {
    if (!this.holes.length) return polygons(source);
    const cached = this.cuts.get(source as object);
    if (cached) return cached;
    const shape = polygons(source);
    const result = shape.length ? difference(shape as Geom, ...this.holes) : shape;
    this.cuts.set(shape, result);
    return result;
  }

  /** Map the cut pieces back into the original rotated image, keeping the
   * texels on either side of the opening exactly where they were. */
  plane({ x, y, w, h }: ViewRect, angle: number): BufferGeometry {
    const cx = x + w / 2, cy = y + h / 2;
    const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const rect = [[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]]
      .map(([u, v]) => [cx + c*u - s*v, cy + s*u + c*v]);
    const geo = planFaceMesh(this.cut([[rect]]).map(polygon => horizontal(polygon, 0)));
    const pos = geo.getAttribute('position'), uv = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - cx, dy = pos.getZ(i) - cy;
      uv[2*i] = .5 + (dx*c + dy*s) / w;
      uv[2*i+1] = .5 - (dy*c - dx*s) / h;
    }
    return geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  }
}

/** Straight apertures have four orthogonal edges. Give their colour-only
 * backing a narrow overlap on both sides of the actual cut, without moving
 * that cut or supplying a second depth/picking surface. */
function straightRimBand([a, b, c, d]: readonly PlanPoint[]): [number, number][][][] {
  const u = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const v = Math.hypot(d[0] - a[0], d[1] - a[1]);
  if (!(u > 0 && v > 0)) return [];
  const lap = Math.min(2 * GRID_PITCH, u / 4, v / 4);
  const center: PlanPoint = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
  const rectangle = (amount: number) => {
    const along = (u / 2 + amount) / u;
    const across = (v / 2 + amount) / v;
    return [[-along, -across], [along, -across], [along, across], [-along, across]]
      .map(([s, t]): [number, number] => [
        center[0] + s * (b[0] - a[0]) + t * (d[0] - a[0]),
        center[1] + s * (b[1] - a[1]) + t * (d[1] - a[1]),
      ]);
  };
  return [[rectangle(lap), rectangle(-lap).reverse()]];
}

// Keep a narrow overlap along every cut, including holes and door tunnels.
// Independently triangulated edges can otherwise miss an MSAA sample when
// viewed obliquely. Intersection with the original never expands coverage.
function solidInterior(geometry: unknown): Geom {
  const shape = polygons(geometry);
  const shift = (dx: number, dy: number): Geom => shape.map(poly => poly.map(ring =>
    ring.map(([x, y]): [number, number] => [x + dx, y + dy])));
  const margin = GRID_PITCH / 16;
  return intersection(shape as Geom, shift(-margin, 0), shift(margin, 0), shift(0, -margin), shift(0, margin));
}

type OpeningPalettes = ReadonlyMap<string, Record<string, string>>;
const defaultOpeningPalette = isoOpeningMaterialVars(undefined);

function openingPaint(surface: IsoOpeningSurface, palette: Record<string, string>, top: Paint, side: Paint): Paint {
  const paint = (name: string, color: string, opacity = 1): Paint => ({ color: palette['--iso-opening-' + name] ?? color, opacity, lit: true });
  if (surface.kind === 'door-frame') return paint('door-frame', '#e9ece8');
  if (surface.kind === 'window-sill') return paint('sill-top', '#fffefa');
  if (surface.kind === 'opening-lintel-underside') return paint('reveal', '#8b8d8c', side.opacity);
  if (surface.kind === 'leaf-edge' || surface.kind === 'leaf-top') return paint('edge', '#bec5c5');
  switch (surface.material) {
    case 'wall-top': return top;
    case 'wall-side': return side;
    case 'reveal': return paint('reveal', '#8b8d8c', side.opacity);
    case 'matte-leaf': return paint('leaf', '#f1f2ef');
    case 'light-frame': return paint(surface.kind.startsWith('window-') ? 'window-frame' : 'frame', '#c2cfd2');
    case 'light-sill': return paint('sill-side', '#e6e8e3');
    case 'glass-side': return { ...paint('glass', '#b5d9e8', .48), glass: true };
    case 'glass-over-fabric': return paint('glass', '#cde4ee', .16);
    case 'glass-top': return { ...paint('sill-top', '#e3f2fa', .96), glass: true };
    case 'light-window': return { ...paint('glass', '#c9e4f3', .68), glass: true };
    case 'blind-fabric': return paint('fabric', '#c8bdb0');
    case 'blind-hem': return paint('hem', '#958b7e');
    case 'hardware': return paint('hardware', '#657078');
    case 'gate-panel': return paint('gate', '#aab6b9');
    case 'gate-metal': return paint('metal', '#858b8d');
  }
}

const colorString = (color: Color) => '#' + color.getHexString();
const same = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const signedArea = (ring: readonly PlanPoint[]) => ring.reduce((area, [x, y], index) => {
  const [nextX, nextY] = ring[(index + 1) % ring.length];
  return area + x * nextY - nextX * y;
}, 0);
const horizontal = (polygon: Polygon, height: number): Face => polygon.map((ring, index) =>
  ((signedArea(ring) > 0) === (index === 0) ? ring : [...ring].reverse()).map(([x, y]): Plan3dVertex => [x, y, height]));

const edgeTone = (color: string) => colorLuma(parseCssColor(color) ?? [255, 255, 255]) < .5 ? '#e8f0f2' : '#536770';

function lineInk(geometry: BufferGeometry, color: string, opacity: number): LineSegments<BufferGeometry, LineBasicMaterial> {
  const material = new LineBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false });
  // Keep the stroke visible on its own face without lifting it off the
  // world-space edge or letting it cross surfaces materially in front.
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\ngl_Position.z -= 0.000001 * gl_Position.w;');
  };
  const mesh = new LineSegments(geometry, material);
  mesh.renderOrder = 2;
  return mesh;
}

/** One exact receiver plus the unlit ink. Its link tells whether this browser
 * already has the plan's programs. */
export function plan3dProbeShaderScene(document: Document): { scene: Scene; probe: Scene; dispose(): void } {
  const scene = new Scene(), probe = new Scene();
  const light = new Plan3dLightField(document, 0);
  light.assumeLitVariants(true);
  const plate = new PlaneGeometry(1, 1);
  const map = new Texture();
  const solid = { side: DoubleSide, forceSinglePass: true, toneMapped: false };
  const receiver = light.material({ side: DoubleSide, forceSinglePass: true }, true, false, false, 'wall');
  const materials = [
    new MeshBasicMaterial(solid),
    new MeshBasicMaterial({ ...solid, transparent: true, depthWrite: false }),
    new MeshBasicMaterial({ toneMapped: false }),
    new MeshBasicMaterial({ map, toneMapped: false }),
    new MeshBasicMaterial({ map, transparent: true, toneMapped: false }),
  ];
  for (const material of materials) scene.add(new Mesh(plate, material));
  probe.add(new Mesh(plate, receiver));
  const edge = lineInk(plate, '#000', .3);
  scene.add(edge);
  return { scene, probe, dispose() {
    for (const material of [...materials, receiver, edge.material]) material.dispose();
    plate.dispose();
    map.dispose();
    light.dispose();
  } };
}

/** Direct-light variants of the first cold frame: masonry, floor paint,
 * furniture and device ink. Three generates the programs from the ordinary
 * material factories, so the real scene picks them up from its renderer. */
export function plan3dStartupShaderScene(document: Document): { scene: Scene; dispose(): void } {
  const scene = new Scene();
  const light = new Plan3dLightField(document, 0);
  light.assumeLitVariants(false);
  const plate = new PlaneGeometry(1, 1);
  const colored = plate.clone().setAttribute('color', new Float32BufferAttribute(Array(12).fill(1), 3));
  const alpha = plate.clone().setAttribute('color', new Float32BufferAttribute(Array(16).fill(1), 4));
  const map = new Texture();
  const solid = { side: DoubleSide, forceSinglePass: true };
  const transparent = { ...solid, transparent: true, depthWrite: false };
  const materials: [MeshBasicMaterial, BufferGeometry][] = [
    [light.material(solid), plate],
    [light.material(solid, true), plate], // Low wall caps still use the flat architectural receiver.
    [light.material(solid, true, false, false, 'wall'), plate],
    [light.material(solid, false, true, false, 'floor'), plate],
    [light.material(transparent, false, true, false, 'floor'), plate],
    [light.material({ map, transparent: true, depthWrite: false }, false, true), plate],
    [light.material({ ...solid, vertexColors: true }), colored],
    [light.material({ ...solid, map, vertexColors: true }), alpha],
  ];
  for (const [material, geometry] of materials) scene.add(new Mesh(geometry, material));
  return { scene, dispose() {
    for (const [material] of materials) material.dispose();
    plate.dispose();
    colored.dispose();
    alpha.dispose();
    map.dispose();
    light.dispose();
  } };
}

function faceInk(faces: readonly Face[], color: string, opacity: number): LineSegments {
  const topology = planFaceMesh(faces);
  const edges = new EdgesGeometry(topology, 19);
  topology.dispose();
  return lineInk(edges, color, opacity);
}

function wallInk(shell: ReturnType<typeof plan3dWallShell>, top: Paint, side: Paint, wells: StairWells,
  caps?: ReturnType<typeof plan3dWallCaps>): LineSegments[] {
  const positions = (points: number[]) => new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3));
  const { cap, base, vertical } = plan3dWallInk(shell.bands, shell.varied, wells.outlines, caps);
  const inks: LineSegments[] = [];
  if (top.opacity > 0 && cap.length) inks.push(lineInk(positions(cap), edgeTone(top.color), .54 * top.opacity));
  if (side.opacity > 0 && (base.length || vertical.length))
    inks.push(lineInk(positions([...base, ...vertical]), edgeTone(side.color), .4 * side.opacity));
  return inks;
}

function revealInk(surfaces: readonly IsoOpeningSurface[], side: Paint): LineSegments[] {
  if (side.opacity <= 0) return [];
  const faces: Face[] = surfaces
    .filter(surface => surface.kind === 'jamb-reveal' || surface.kind === 'opening-lintel-underside')
    .filter(surface => surface.points?.length)
    .map(surface => [surface.points!.map(({ point: [x, y], z }): Plan3dVertex => [x, y, z])]);
  // Extract the joined planes together: keep the physical corners and borders,
  // without drawing triangulation diagonals or doubling their shared edges.
  return faces.length ? [faceInk(faces, edgeTone(side.color), .4 * side.opacity)] : [];
}

/** The same deduplicated centreline owns tube paint and spatial anchors. */
export function plan3dLedTubeAxis(ribbon: Plan3dLedRibbon, top: number): Vector3[] {
  const { anchors, levels, path, width, depth } = ribbon;
  const radius = width / 2;
  const source = levels && anchors ? anchors : path.points;
  const nodes: Vector3[] = [];
  for (let i = 0; i < source.length; i++) {
    const [x, z] = source[i];
    const y = levels?.[i] ?? (top - depth + radius);
    const p = new Vector3(x, y, z);
    if (!nodes.length || p.distanceToSquared(nodes[nodes.length - 1]) > 1e-12) nodes.push(p);
  }
  if (path.closed && nodes.length > 1 && nodes[0].distanceToSquared(nodes[nodes.length - 1]) < 1e-12) nodes.pop();
  return nodes;
}

/** A continuous LED tube. Cut each section on the joint bisector so both
 * cylinders meet at the same ellipse, including changes in elevation. */
function ledTube(ribbon: Plan3dLedRibbon, top: number): BufferGeometry {
  const nodes = plan3dLedTubeAxis(ribbon, top);
  const radius = ribbon.width / 2, sides = 32;
  const count = nodes.length, closed = ribbon.path.closed && count > 2;
  const geometry = new BufferGeometry();
  if (count < 2) return geometry;
  const axes = nodes.slice(0, closed ? count : count - 1).map((p, i) =>
    nodes[(i + 1) % count].clone().sub(p).normalize());
  const positions: number[] = [], colors: number[] = [], triangles: number[] = [];
  function vertex(p: Vector3, shade: number) {
    positions.push(p.x, p.y, p.z);
    colors.push(shade, shade, shade);
    return positions.length / 3 - 1;
  }
  const up = new Vector3(0, 1, 0);
  const light = new Vector3(-.25, .92, .3).normalize();
  const frame = Math.abs(axes[0].y) < .99 ? up.clone() : new Vector3(1, 0, 0);
  frame.projectOnPlane(axes[0]).normalize();
  const turn = new Quaternion();
  const radial = new Vector3();
  for (let i = 0; i < count; i++) {
    const incoming = axes[(i + axes.length - 1) % axes.length];
    const outgoing = axes[i % axes.length];
    const end = !closed && (i === 0 || i === count - 1);
    const axis = end && i > 0 ? incoming : outgoing;
    if (i > 0) frame.applyQuaternion(turn.setFromUnitVectors(incoming, axis));
    const across = axis.clone().cross(frame).normalize();
    const plane = end ? axis : incoming.clone().add(outgoing).normalize();
    const cosine = Math.max(.25, plane.dot(axis));
    for (let k = 0; k < sides; k++) {
      const angle = k * 2 * Math.PI / sides;
      radial.copy(frame).multiplyScalar(Math.cos(angle)).addScaledVector(across, Math.sin(angle));
      const p = nodes[i].clone().addScaledVector(radial, radius)
        .addScaledVector(axis, -radius * radial.dot(plane) / cosine);
      const diffuse = Math.max(0, radial.dot(light));
      vertex(p, .32 + .55 * diffuse + .24 * diffuse ** 10);
    }
  }
  // With a non-planar loop the transported frame can return rotated.
  let seam = 0;
  if (closed) {
    frame.applyQuaternion(turn.setFromUnitVectors(axes[axes.length - 1], axes[0]));
    let best = -Infinity;
    for (let k = 0; k < sides; k++) {
      const dot = radial.fromArray(positions, k * 3).sub(nodes[0]).dot(frame);
      if (dot > best) { best = dot; seam = k; }
    }
  }
  for (let i = 0; i < axes.length; i++) {
    const next = (i + 1) % count, shift = next ? 0 : seam;
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = i * sides + (k + 1) % sides;
      const c = next * sides + (k + shift) % sides, d = next * sides + (k + shift + 1) % sides;
      triangles.push(a, b, c, b, d, c);
    }
  }
  // Flat circular cuts, with a thin casing around the luminous diffuser.
  if (!closed) for (const i of [0, count - 1]) {
    const center = vertex(nodes[i], .94);
    const ring = center + 1;
    for (let k = 0; k < sides; k++) {
      const edge = radial.fromArray(positions, (i * sides + k) * 3);
      vertex(edge, .17);
      edge.lerp(nodes[i], .13);
      vertex(edge, .17);
      vertex(edge, .82);
    }
    for (let k = 0; k < sides; k++) {
      const a = ring + k * 3, b = ring + (k + 1) % sides * 3;
      if (i) triangles.push(a, b, b + 1, a, b + 1, a + 1, center, a + 2, b + 2);
      else triangles.push(a, b + 1, b, a, a + 1, b + 1, center, b + 2, a + 2);
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return geometry;
}

function dashedRim(points: readonly PlanPoint[], diameter: number): PlanPoint[][] {
  // Device outlines use the same 6:5 rhythm at every device size. Carry the
  // phase through the little segments of a rounded corner and across joins.
  const unit = Math.max(diameter / 45, .0001);
  const dash = 6 * unit, gap = 5 * unit;
  const pieces: PlanPoint[][] = [];
  let piece: PlanPoint[] | undefined, ink = true, remaining = dash;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i];
    const length = Math.hypot(bx - ax, by - ay);
    const at = (along: number): PlanPoint => [ax + (bx - ax) * along / length, ay + (by - ay) * along / length];
    let position = 0;
    while (position < length) {
      const step = Math.min(remaining, length - position);
      if (ink) {
        if (!piece) { piece = [at(position)]; pieces.push(piece); }
        piece.push(at(position + step));
      }
      position += step;
      remaining -= step;
      if (remaining <= 0) {
        ink = !ink;
        remaining = ink ? dash : gap;
        piece = undefined;
      }
    }
  }
  return pieces;
}

/** Extrude the rim from the boundary itself. Adjacent quads share the same
 * joins, so thin, rounded contours do not need a polygon union per device. */
function rimFaces(source: readonly PlanPoint[], width: number, top: number, low: number): Face[] {
  const points = source.filter((point, i) => !i || Math.hypot(point[0] - source[i - 1][0], point[1] - source[i - 1][1]) > 1e-7);
  const first = points[0], last = points[points.length - 1];
  if (!first || !last || points.length < 2) return [];
  const closed = points.length > 2 && Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-7;
  if (closed) points.pop();
  const count = points.length, edges = count - (closed ? 0 : 1);
  const normals = Array.from({ length: edges }, (_, i): PlanPoint => {
    const [ax, ay] = points[i], [bx, by] = points[(i + 1) % count];
    const length = Math.hypot(bx - ax, by - ay);
    return [(by - ay) / length, (ax - bx) / length];
  });
  const offsets = points.map(([x, y], i): readonly [PlanPoint, PlanPoint] => {
    const before = normals[i - 1] ?? (closed ? normals[edges - 1] : normals[0]);
    const after = normals[i] ?? normals[edges - 1];
    const scale = width / (2 * Math.max(.5, 1 + before[0] * after[0] + before[1] * after[1]));
    const dx = (before[0] + after[0]) * scale, dy = (before[1] + after[1]) * scale;
    return [[x + dx, y + dy], [x - dx, y - dy]];
  });
  return normals.flatMap((_normal, i) => {
    const [a, b] = offsets[i], [c, d] = offsets[(i + 1) % count];
    const polygon = [[a, c, d, b]];
    return [horizontal(polygon, top), horizontal(polygon, low)];
  });
}

// Only the detached color output can detect driver program failures.
const lightFields = new WeakMap<Scene, Plan3dLightField>();
export function plan3dSceneLight(scene: Scene): Plan3dLightField | undefined {
  return lightFields.get(scene);
}

const colorPreparers = new WeakMap<Scene, (camera: Camera, renderer: WebGLRenderer, linkProbes: boolean) => void>();

export function preparePlan3dColorScene(scene: Scene, camera: Camera, renderer: WebGLRenderer, linkProbes = false): void {
  const prepare = colorPreparers.get(scene);
  if (!prepare) return;
  // Three updates the transforms before calling onBeforeRender, but its
  // compile traversal does neither. Use the same view to assemble the batches.
  if (scene.matrixWorldAutoUpdate) scene.updateMatrixWorld();
  if (!camera.parent && camera.matrixWorldAutoUpdate) camera.updateMatrixWorld();
  prepare(camera, renderer, linkProbes);
}

const modelFallbacks = new WeakMap<Scene, () => boolean>();
export function simplifyPlan3dModels(scene: Scene): boolean {
  return modelFallbacks.get(scene)?.() ?? false;
}

/** Owns resident physical meshes and material state for one plan. Only the
 * changed group is replaced on a topology, opening or furniture update. */
export class Plan3dWorld {
  readonly scene = new Scene();
  private readonly markers: Plan3dMarkerLayer;
  private readonly structure = new Group();
  private readonly architecture = new Group();
  readonly ground = new Group();
  private groundTexture?: CanvasTexture;
  private groundKey: readonly unknown[] = [];
  private readonly contacts = new Group();
  private contactTexture?: CanvasTexture;
  private contactKey: readonly unknown[] = [];
  private paintedContactShadows: readonly Plan3dContactShadow[] = [];
  private readonly openings = new Group();
  readonly gateLifts = new Group();
  private readonly liftingGates = new Map<string, {
    group: Group;
    key: string;
    lift: NonNullable<IsoOpeningPanel['lift']>;
    from: number;
    start: number;
    shown?: number;
    palette: OpeningPalettes;
    top: Paint;
    side: Paint;
    finishPose?: IsoOpeningPanel['finishPose'];
  }>();
  private readonly furniture = new Group();
  private labModels:LabModelWorld;
  private roofWindows = new RoofWindowWorld();
  private readonly stairs = new Group();
  private readonly ribbons = new Group();
  private readonly markerGlass = new Group();
  private readonly viewOverlays = new Group();
  private readonly glassMeshes = new Map<string, { key: string; meshes: Mesh[] }>();
  private readonly rooms = new Group();
  private floorFinishes?: RoomFinishLayer;
  private architecturalFinishes?: {
    classes: typeof import('./finishes/wall-faces');
    materials: ArchitecturalFinishMaterials;
    scope?: string;
    key?: string;
    wallCut?: SurfaceFinish;
    masonry?: MasonryFinishFaces;
    topology?: string;
    outline: PaintOutline;
    openings?: Map<string, { finish?: OpeningFinish; legacy_leaf_edge_3d?: Pick<OpeningFinish, 'leaf_a' | 'leaf_b'> }>;
  };
  private architectureFinishReady?: Promise<void>;
  private finishInput?: Plan3dWorldInput;
  private paintPick = false;
  private paintSelectionKey: readonly unknown[] = [];
  private paintLastFlash?: number;
  private paintGeometry?: { caps: Face[]; sides: Face[] };
  private preparedMasonry?: {
    physical: IsoRenderScene['physical'];
    hidden: boolean;
    coating: MasonryFinishFaces;
    cap: FinishFaceParts;
    low: FinishFaceParts;
    upright: FinishFaceParts;
  };
  private finishImageReady: readonly Promise<void>[] = [];
  private floorFinishReady?: Promise<void>;
  private floorFinishRooms: readonly Plan3dRoom[] = [];
  private floorFinishDisposed = false;
  private readonly exposedFloor = new Group();
  private readonly stairRimBacking = new Group();
  private stairRimBackingKey: readonly unknown[] = [];
  private stairRimMasonry: readonly Polygon[] = [];
  private floorKey: readonly unknown[] = [];
  private wells = new StairWells();
  private readonly roomMeshes = new Map<string, { geometry: unknown; color: string; opacity: number;
    mesh: Mesh<BufferGeometry, MeshBasicMaterial> }>();
  private readonly backdrop = new Group();
  private readonly floorInk = new Group();
  private readonly wallBase = new Group();
  private readonly wallBasePaints: { key: readonly unknown[]; texture: CanvasTexture }[] = [];
  private wallBaseKey: readonly unknown[] = [];
  private readonly roomHover = new Group();
  private roomHoverKey: readonly unknown[] = [];
  private roomHoverTextures: CanvasTexture[] = [];
  private backdropKey: string | undefined;
  private backdropTexture: Texture | undefined;
  private backdropReady: Promise<void> | undefined;
  private endBackdropWait: (() => void) | undefined;
  private backdropFailed = false;
  private backdropLoading = false;
  private imageGeneration = 0;
  private floorInkKey: readonly unknown[] = [];
  private floorInkScope?: string;
  private floorInkTexture?: Texture;
  private floorInkLoading = false;
  floorInkDiagnostic: Record<string, unknown> = {};
  private floorInkWork?: { controller: AbortController; ready: Promise<boolean> };
  private floorDetailSource?: {
    svg: Blob;
    bounds: ViewRect;
    density: { x: number; y: number };
    imageBounds: readonly ContentItem[];
  };
  private floorDetail?: { area: FloorDetail; texture: Texture };
  private floorDetailKey?: string;
  private floorDetailTimer?: ReturnType<typeof setTimeout>;
  private floorDetailWork?: AbortController;
  private readonly light: Plan3dLightField;
  private pointShadowIds?: readonly string[];
  private readonly transparency = new Plan3dTransparency();
  private readonly furnitureBatches: Plan3dFurnitureBatches;
  private transparencyEnabled = false;
  private transparencyDirty = true;
  // #1777: during the 270 ms wall transition the lowered geometry changes on
  // every frame. Draw it with ordinary sorting, then rebuild the compositor
  // from the resting walls (the BSP partition is view-independent).
  private cutMoving = false;
  private snapshot = false;
  private gatesMoving = false;
  /** Reach of the shadow on the background, which extends past the house. */
  get groundBounds(): Box3 | undefined {
    const geometry = (this.ground.children[0] as Mesh | undefined)?.geometry;
    if (geometry && !geometry.boundingBox) geometry.computeBoundingBox();
    return geometry?.boundingBox ?? undefined;
  }
  get hasModels(): boolean { return this.labModels.group.children.length !== 0; }
  private modelGlass: Mesh<BufferGeometry, MeshBasicMaterial | MeshStandardMaterial>[] = [];
  private structureKey: readonly unknown[] = [];
  private openingKey: readonly unknown[] = [];
  private furnitureKey: readonly unknown[] = [];
  private furnitureLoading = false;
  private renderedBy?: WebGLRenderer;
  private shadowRepaint = false;
  private stairKey: readonly unknown[] = [];
  private readonly ledStairCasters = new Group();
  private readonly ribbonMeshes = new Map<string, { geometry: readonly unknown[]; body: Mesh<BufferGeometry, MeshBasicMaterial> }>();

  constructor(private readonly document: Document, normalOffset: number, private readonly changed?: () => void,
    createGrain?: typeof grainTexture) {
    this.light = new Plan3dLightField(document, normalOffset, createGrain);
    this.light.finishReady = changed;
    const batchedGlass = { transparent: true, depthWrite: false, forceSinglePass: true };
    this.furnitureBatches = new Plan3dFurnitureBatches(
      () => installFurnitureBatchPaint(this.light.material({ ...batchedGlass, side: FrontSide })),
      () => installFurnitureBatchPaint(new MeshBasicMaterial({ ...batchedGlass, side: DoubleSide, toneMapped: false })),
    );
    this.labModels = new LabModelWorld(changed, params => this.light.material(params),
      source => this.light.physicalMaterial(source, 'model'));
    this.scene.add(this.labModels.group, this.labModels.stockBatches, this.roofWindows.group);
    this.scene.add(this.viewOverlays);
    lightFields.set(this.scene, this.light);
    modelFallbacks.set(this.scene, () => {
      if (!this.labModels.useSimpleMaterials()) return false;
      this.light.invalidateModels();
      this.registerModels();
      this.updateShadowGeometry();
      return true;
    });
    this.markers = new Plan3dMarkerLayer(document);
    markPlan3dWalls(this.joinedCut, this.structure, this.openings, this.gateLifts);
    this.addViewOverlay(this.labModels.fixturePicks, this.labModels.fixtureCoats,
      this.contacts, this.roomHover, this.markers.group, this.markerGlass);
    this.scene.add(this.ground, this.joinedCut, this.structure, this.architecture, this.backdrop, this.openings, this.gateLifts, this.furniture, this.stairs, this.rooms, this.exposedFloor,
      this.stairRimBacking, this.floorInk, this.wallBase, this.ribbons, this.furnitureBatches.group);
    colorPreparers.set(this.scene, (camera, renderer, linkProbes) => {
      // The environment map selects another program. Assign it before the
      // links are submitted, or the first draw waits for them (#2136).
      this.prepareModelMaterials(renderer);
      if (linkProbes) this.prepareReflections(renderer, true);
      this.prepareColorScene(camera);
    });
    this.scene.onBeforeRender = (_renderer, _scene, camera) => {
      if (this.light.reflections.capturing) return;
      this.prepareModelMaterials(_renderer);
      // A geometry-only bootstrap frame would allocate a depth atlas and
      // immediately replace its contents when the furniture catalogue arrives.
      if (!this.furnitureLoading) {
        this.light.shadows.prepare(_renderer);
        this.light.ledShadows.prepare(_renderer);
        if (this.light.shadowsPending && this.changed && !this.shadowRepaint) {
          this.shadowRepaint = true;
          // draw() already queues one animation frame. A second RAF here
          // would leave alternating frames idle during a shadow refresh.
          queueMicrotask(() => {
            this.shadowRepaint = false;
            if (this.light.shadowsPending) this.changed?.();
          });
        }
      }
      this.labModels.prepareAmbient(_renderer);
      if (!this.snapshot && !this.paintPick && !this.furnitureLoading && !this.cutMoving && !this.gatesMoving
          && !this.light.depthHeld) {
        this.prepareReflections(_renderer);
      }
      this.prepareColorScene(camera);
    };
  }

  cameraMoving = false;

  private prepareReflections(renderer: WebGLRenderer, linkOnly = false): void {
    if (this.cameraMoving || this.snapshot || this.paintPick || this.furnitureLoading) return;
    this.light.reflections.render(renderer, this.scene,
      [this.viewOverlays, this.ground, this.architecture], this.changed, () => {
        this.labModels.instances.prepare();
        // The main-view batches can carry copies of the device outlines.
        // Draw the physical originals from the probe's own viewpoint.
        const restoreFurniture = this.furnitureBatches.suspend();
        const restoreTransparency = this.transparency.suspend();
        return () => {
          restoreTransparency?.();
          restoreFurniture?.();
        };
      }, linkOnly);
  }

  /** Information and editing ink paint in View but are absent from room captures. */
  addViewOverlay(...objects: Object3D[]): void { this.viewOverlays.add(...objects); }

  createSnapshotWorld(): Plan3dWorld {
    const snapshot = new Plan3dWorld(this.document, 0);
    snapshot.snapshot = true;
    snapshot.light.inheritProgramVariants(this.light);
    return snapshot;
  }

  private prepareModelMaterials(renderer: WebGLRenderer): void {
    // Reconfiguring the shared context keeps CPU scenes and presentation
    // canvases, but a new renderer has none of their GPU-generated maps.
    if (this.renderedBy && this.renderedBy !== renderer) this.invalidatePhysicalShadows();
    if (this.hasModels && !renderer.extensions.has('EXT_color_buffer_float') &&
        !renderer.extensions.has('EXT_color_buffer_half_float')) simplifyPlan3dModels(this.scene);
    this.renderedBy = renderer;
    this.light.prepareModels(renderer);
  }

  private prepareColorScene(camera: Camera): void {
    this.labModels.instances.prepare(camera);
    this.markers.prepare(camera);
    this.syncTransparency();
    this.transparency.prepare(camera);
    if (!this.transparencyEnabled || this.cutMoving) this.furnitureBatches.prepare(this.scene, camera);
  }

  invalidatePhysicalShadows(): void { this.light.shadows.invalidate(); this.light.ledShadows.invalidate(); this.light.invalidateModels(); this.labModels.invalidateAmbient(); }

  presentMarkers(markers: readonly Plan3dMarker[], density: number, raster?: MarkerRaster): void {
    this.markers.present(markers, density, raster);
  }

  moveVacuumCore(id: string, center: PlanPoint): void { this.markers.moveCore(id, center); }

  screenCoreSilhouettes(ids: ReadonlySet<string>, camera: Camera, box: DOMRectReadOnly) {
    return this.markers.screenCoreSilhouettes(ids, camera, box);
  }

  /** Furniture and room labels share one bounded floor texture. */
  presentContacts(floor: unknown, box: ViewRect, dots: readonly Plan3dContactShadow[]): void {
    const { x, y, w, h } = box;
    const modelShadows=this.labModels.shadows;
    const key = [floor, this.wells, x, y, w, h, this.labModels.shadowKey];
    const density = Math.min(2, 1024 / Math.max(w, h));
    const width = Math.ceil(w * density), height = Math.ceil(h * density);
    if (same(key, this.contactKey) && sameContactShadows(this.paintedContactShadows, dots, w / width, h / height)) return;
    this.contactKey = key;
    this.paintedContactShadows = dots;
    this.replace(this.contacts, []);
    this.contactTexture?.dispose();
    this.contactTexture = undefined;
    if ((!dots.length&&!modelShadows.length) || !(w > 0 && h > 0 && Number.isFinite(w + h))) return;
    const canvas = this.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return;
    const clip = new Path2D();
    for (const poly of polygons(floor)) for (const ring of poly) {
      ring.forEach(([px, py], i) => i ? clip.lineTo(px, py) : clip.moveTo(px, py));
      clip.closePath();
    }
    context.setTransform(canvas.width / w, 0, 0, canvas.height / h, -x * canvas.width / w, -y * canvas.height / h);
    context.clip(clip, 'evenodd');
    for(const sh of modelShadows){
      context.save();
      context.translate(sh.x, sh.y);
      context.rotate(sh.angle);
      context.scale(sh.flip_h ? -1 : 1, sh.flip_v ? -1 : 1);
      const paint=(mask:HTMLCanvasElement,blurCm:number,alpha:number)=>{
        context.filter=`blur(${Math.max(.75,blurCm*sh.unit*density)}px)`;context.globalAlpha=alpha;
        context.drawImage(mask,-sh.w/2,-sh.h/2,sh.w,sh.h);
      };
      // Same floor/depth stratum as room-label shadows. There is
      // no screen-space displacement, so panning/turning cannot detach it.
      const lift=Math.min(1,sh.elevation/15);
      paint(sh.mask,4+Math.min(sh.elevation,240)*.055,.14+.12*lift);
      if(lift<1)paint(sh.contact,1.8+sh.elevation*.12,.42*(1-lift));
      context.restore();
    }
    // Overlapping casters share one soft silhouette, rather than repeatedly
    // darkening the same floor pixel. Raster work is bounded by each brush
    // and runs only when world positions change, never on zoom or rotation.
    const mask = this.document.createElement('canvas');
    mask.width = canvas.width; mask.height = canvas.height;
    const maskContext = mask.getContext('2d')!;
    const pixels = maskContext.createImageData(mask.width, mask.height);
    const sx = mask.width / w, sy = mask.height / h;
    for (const [px, py, width, height, opacity, angle = 0] of dots) {
      if (!(width > 0 && height > 0 && opacity > 0) || !Number.isFinite(px + py + width + height + opacity)) continue;
      const c = Math.cos(angle), s = Math.sin(angle), rx = width / 2, ry = height / 2;
      const ex = Math.hypot(rx * c, ry * s), ey = Math.hypot(rx * s, ry * c);
      const left = Math.max(0, Math.floor((px - ex - x) * sx));
      const right = Math.min(mask.width, Math.ceil((px + ex - x) * sx));
      const top = Math.max(0, Math.floor((py - ey - y) * sy));
      const bottom = Math.min(mask.height, Math.ceil((py + ey - y) * sy));
      for (let iy = top; iy < bottom; iy++) for (let ix = left; ix < right; ix++) {
        const dx = x + (ix + .5) / sx - px, dy = y + (iy + .5) / sy - py;
        const r = Math.hypot((c * dx + s * dy) / rx, (-s * dx + c * dy) / ry);
        if (r >= 1) continue;
        const strength = r < .43 ? 1 - r / .43 * .17
          : r < .71 ? .83 - (r - .43) / .28 * .5 : (1 - r) / .29 * .33;
        const at = (iy * mask.width + ix) * 4;
        pixels.data[at] = 28; pixels.data[at + 1] = 32; pixels.data[at + 2] = 38;
        pixels.data[at + 3] = Math.max(pixels.data[at + 3], Math.round(strength * opacity * 255));
      }
    }
    maskContext.putImageData(pixels, 0, 0);
    context.save(); context.resetTransform(); context.drawImage(mask, 0, 0); context.restore();
    this.contactTexture = new CanvasTexture(canvas);
    this.contactTexture.colorSpace = SRGBColorSpace;
    // Reuse the floor's exact triangles, rather than a large coplanar quad
    // whose interpolated depth can fight the floor at close zoom.
    const geometry = planFaceMesh(this.wells.cut(floor).map(polygon => horizontal(polygon, 0)));
    const positions = geometry.getAttribute('position');
    const uv = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i++) {
      uv[i * 2] = (positions.getX(i) - x) / w;
      uv[i * 2 + 1] = 1 - (positions.getZ(i) - y) / h;
    }
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ map: this.contactTexture, transparent: true, depthWrite: false,
      ...FLOOR_OVERLAY_DEPTH, toneMapped: false }));
    mesh.renderOrder = -.5;
    mesh.userData.plan3dPick = { occludes: false };
    this.replace(this.contacts, [mesh]);
  }

  presentOutlines(outlines: readonly Plan3dOutline[], height: number): void {
    const cut=this.cut;
    if(!cut){ this.paintOutlines(outlines,height);return; }
    const current=outlines.map(item=>({...item}));
    const dynamic=current.filter(item=>item.outlineAtCut);
    const sync=()=>{
      let changed=false;
      for(const item of dynamic){
        const d=item.outlineAtCut!(cut);
        if(d!==item.outline){item.outline=d;changed=true;}
      }
      return changed;
    };
    cut.updateOutlines=dynamic.length?()=>{if(sync())this.paintOutlines(current,height);}:undefined;
    sync();
    this.paintOutlines(current,height);
  }

  private paintOutlines(outlines: readonly Plan3dOutline[], height: number): void {
    const live = new Set<string>();
    for (const { id, outline, diameter, virtual, opacity = 1, height: ownHeight = height, thickness = diameter * ICON_DEPTH_RATIO } of outlines) {
      if (!outline || !Number.isFinite(diameter) || diameter <= 0) continue;
      const key = [ownHeight, thickness, diameter, virtual, opacity, outline].join('|');
      live.add(id);
      const previous = this.glassMeshes.get(id);
      if (previous?.key === key) continue;
      if (previous) this.disposeGlass(previous.meshes);
      // The wall top owns its depth exactly where a rim touches the cut.
      const top = ownHeight - diameter * .0001, low = Math.max(0, top - thickness);
      const chains = markerContactChains(outline);
      const faces: Face[] = [], rims: Face[] = [];
      for (const chain of chains) {
        for (let i = 1; i < chain.length; i++) {
          const [a, b] = [chain[i - 1], chain[i]];
          faces.push([[[...a, low], [...a, top], [...b, top], [...b, low]]]);
        }
        const strokes = virtual ? dashedRim(chain, diameter) : [chain];
        for (const points of strokes) rims.push(...rimFaces(points, diameter * (virtual ? .021 : .016), top, low));
      }
      const meshes = [this.mesh(planFaceMesh(faces), [{ color: '#f5fbff', opacity: .14 * opacity }]),
        this.mesh(planFaceMesh(rims), [{ color: virtual ? '#92a9b7' : '#e6edf1', opacity: (virtual ? .72 : .52) * opacity }])];
      for (const mesh of meshes) mesh.userData.plan3dPick = { occludes: false };
      this.markerGlass.add(...meshes);
      this.transparencyDirty = true;
      this.glassMeshes.set(id, { key, meshes });
    }
    for (const [id, entry] of this.glassMeshes) if (!live.has(id)) {
      this.disposeGlass(entry.meshes);
      this.glassMeshes.delete(id);
    }
  }

  private disposeGlass(meshes: readonly Mesh[]): void {
    this.transparencyDirty = true;
    for (const mesh of meshes) {
      this.markerGlass.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as MeshBasicMaterial).dispose();
    }
  }

  setLightingTransition(active: boolean): void {
    this.light.reflections.setLightingTransition(active);
  }

  presentLights(lights: readonly Plan3dLight[], sky?: import('./plan-3d-sky').SkyRGB): void {
    this.light.setSky(sky);
    this.light.set(lights, undefined, this.pointShadowIds);
    this.labModels.setGlow(lights);
  }

  get effectsPending(): boolean { return this.light.reflections.pending || this.light.shadowsPending; }

  get loading(): boolean { return this.backdropLoading || this.floorInkLoading || this.furnitureLoading; }

  private material(paint: Paint): MeshBasicMaterial {
    // Separate models that share the floor's plane. A slope-dependent offset
    // can push the floor behind the ground shadow and tint the whole room.
    const floorDepth = paint.floorPaint ? FLOOR_BASE_DEPTH : {};
    const options = { color: paint.color, opacity: paint.opacity, transparent: paint.opacity < 1,
      depthWrite: paint.opacity >= 1, side: paint.front ? FrontSide : DoubleSide,
      forceSinglePass: true, toneMapped: false, visible: paint.opacity > 0, ...floorDepth };
    const material = paint.lit ? this.light.material(options, paint.shadeSides, paint.floorPaint, paint.glass, paint.grain) : new MeshBasicMaterial(options);
    if (material.transparent) material.userData.plan3dSurfaceKey = JSON.stringify(paint);
    return material;
  }

  private mesh(geometry: BufferGeometry, paints: readonly Paint[]): Mesh {
    const materials = paints.map(paint => this.material(paint));
    const mesh = new Mesh(geometry, materials.length === 1 ? materials[0] : materials);
    return mesh;
  }

  private replace(target: Group, meshes: DrawObject[]): void {
    if (target === this.structure || target === this.openings || target === this.furniture || target === this.stairs)
      this.transparencyDirty = true;
    for (const child of [...target.children]) {
      if (!(child instanceof Mesh) && !(child instanceof LineSegments)) continue;
      child.geometry.dispose();
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      for (const material of materials) {
        if (!this.architecturalFinishes?.materials.owns(material)) material.dispose();
      }
    }
    target.clear();
    if (meshes.length) target.add(...meshes);
  }

  // A hidden floor can wait for its finish modules before building the walls once.
  async primeFinishes(input: Plan3dWorldInput): Promise<void> {
    if (this.architecturalFinishes || input.contrastColors || !input.architectureFinish) return;
    if (!this.architectureFinishReady) this.updateArchitectureFinishes(input, 0, true);
    await this.architectureFinishReady;
  }

  private updateArchitectureFinishes(input: Plan3dWorldInput, height: number, prepareOnly = false): void {
    this.finishInput = input;
    const finishes = input.contrastColors ? undefined : input.architectureFinish;
    const runtime = this.architecturalFinishes;
    if (!runtime) {
      if ((!finishes && !input.paintSelection) || this.architectureFinishReady) return;
      this.architectureFinishReady = Promise.all([import('./finishes/wall-faces'), import('./finishes/surface-renderer'), import('./finishes/outline')])
        .then(([classes, { ArchitecturalFinishMaterials }, { PaintOutline }]) => {
          if (this.floorFinishDisposed || !this.finishInput) return;
          const repaint = () => {
            if (!this.finishInput || this.floorFinishDisposed) return;
            if (this.assembling) { this.refreshFinishes = true; return; }
            this.structureKey = [];
            this.present(this.finishInput);
            this.changed?.();
          };
          const materials = new ArchitecturalFinishMaterials(this.document, this.light,
            CANONICAL_VIEW_BASIS.sceneUnitsPerCm, repaint);
          const outline = new PaintOutline();
          this.addViewOverlay(outline.group);
          this.architecturalFinishes = { classes, materials, outline };
          if (!prepareOnly) repaint();
        }, () => { this.architectureFinishReady = undefined; });
      return;
    }
    const key = finishes ? JSON.stringify([height, this.light.reflections.layoutRevision, finishes]) : undefined;
    if (runtime.key === key) return;
    if (runtime.scope !== finishes?.scope) runtime.materials.dispose();
    runtime.key = key;
    runtime.scope = finishes?.scope;
    runtime.wallCut = finishes?.wallCut;
    const topology = finishes && JSON.stringify([height, finishes.legacy,
      finishes.walls.map(({ id, a, b, cm, height_cm, finishKind, finish }) =>
        [id, a, b, cm, height_cm, finishKind, Object.entries(finish ?? {}).map(([face, style]) => [face, style.image?.fit])]),
      finishes.columns.map(({ finish, ...column }) => column),
      finishes.allWalls?.map(({ id, a, b, cm, height_cm, finishKind }) => [id, a, b, cm, height_cm, finishKind]),
      finishes.graph && [finishes.graph.nodes, finishes.graph.rooms, finishes.graph.edges.map(({ from, to }) => [from, to])]]);
    if (runtime.topology !== topology || !runtime.masonry) {
      runtime.topology = topology;
      this.preparedMasonry = undefined;
      runtime.masonry = finishes && new runtime.classes.MasonryFinishFaces(finishes.walls, finishes.columns,
        CANONICAL_VIEW_BASIS.sceneUnitsPerCm, height, finishes.graph, finishes.allWalls, finishes.legacy);
    } else if (finishes) runtime.masonry.restyle(finishes.walls, finishes.columns);
    runtime.openings = new Map((finishes?.openings ?? []).flatMap(opening =>
      opening.id ? [[opening.id, opening] as const] : []));
    const images = new Map<string, number>();
    const count = (finish: SurfaceFinish | undefined) => {
      const id = finish?.image?.asset_id;
      if (id) images.set(id, (images.get(id) ?? 0) + 1);
    };
    count(finishes?.wallCut);
    for (const owner of [...(finishes?.walls ?? []), ...(finishes?.openings ?? [])]) {
      Object.values(owner.finish ?? {}).forEach(count);
    }
    for (const opening of finishes?.openings ?? []) Object.values(opening.legacy_leaf_edge_3d ?? {}).forEach(count);
    for (const column of finishes?.columns ?? []) count(columnFinishOf(column.finish));
    this.finishImageReady = runtime.materials.updateImages(finishes?.images ?? [], images);
  }

  private paintedMesh(projection: FinishProjection, paint: Paint): Mesh | undefined {
    return this.architecturalFinishes?.materials.mesh(projection, {
      opacity: paint.opacity, transparent: paint.opacity < 1, depthWrite: paint.opacity >= 1,
      side: paint.front ? FrontSide : DoubleSide, forceSinglePass: true, toneMapped: false,
      visible: paint.opacity > 0,
    }, !!paint.shadeSides);
  }

  private presentPaintOutline(input: Plan3dWorldInput, rooms: readonly Plan3dRoom[], height: number): void {
    const runtime = this.architecturalFinishes;
    if (!runtime) return;
    const selection = input.paintSelection;
    if (!selection || !input.paintSources) {
      this.paintSelectionKey = [];
      this.paintLastFlash = undefined;
      runtime.outline.clear();
      return;
    }
    const key = [JSON.stringify(selection), this.structureKey, this.openingKey, this.furnitureKey, this.stairKey, this.labModels.shadowKey, input.modelAssetRevision];
    if (same(this.paintSelectionKey, key)) return;
    this.paintSelectionKey = key;
    const geometries = this.paintOutlineTargets(selection, input.paintSources, rooms, height);
    const hover = selection.hover && this.paintOutlineTargets(selection.hover, input.paintSources, rooms, height);
    const flash = selection.flash !== undefined && selection.flash !== this.paintLastFlash;
    if (flash) this.paintLastFlash = selection.flash;
    runtime.outline.update(geometries.faces, geometries.objects, selection.pulse, flash, hover);
  }

  private paintOutlineTargets(selection: PaintVisualTarget, owners: NonNullable<Plan3dWorldInput['paintSources']>,
    rooms: readonly Plan3dRoom[], height: number) {
    const runtime = this.architecturalFinishes!;
    const target = { material: 'paint' };
    const floors = new Set(selection.addresses.flatMap(row => row.kind === 'floor' ? [row.id] : []));
    const columns = new Set(selection.addresses.flatMap(row => row.kind === 'column' ? [row.id] : []));
    const parts = new Map<string, NonNullable<PartitionCfg['finish']>>();
    for (const address of selection.addresses) {
      if (address.kind !== 'wall') continue;
      const wall = address.edge.id;
      const data = parts.get(wall) ?? {};
      data[address.face] = target;
      parts.set(wall, data);
    }
    const projections: FinishProjection[] = rooms.filter(row => floors.has(row.id)).map(row => ({
      finish: target, basis: 'flat', faces: polygons(row.geometry).map(polygon => horizontal(polygon, 0)),
    }));
    if (this.paintGeometry && selection.addresses.some(row => row.kind === 'wallCut')) {
      projections.push({ finish: target, basis: 'flat', faces: this.paintGeometry.caps });
    }
    if (this.paintGeometry && (parts.size || columns.size)) {
      const wall = new runtime.classes.MasonryFinishFaces(
        owners.walls.filter(item => parts.has(item.id)).map(item => ({ ...item, finish: parts.get(item.id) })),
        owners.columns.filter(item => columns.has(item.id)).map(item => ({ ...item, finish: target })),
        CANONICAL_VIEW_BASIS.sceneUnitsPerCm, height, owners.graph, owners.walls);
      projections.push(...wall.splitSides(this.paintGeometry.sides).painted);
    }
    const openingParts = new Map(selection.addresses.flatMap(row =>
      row.kind === 'opening' ? [[row.id, row.part] as const] : []));
    const opening = selection.opening;
    const object = selection.object;
    const wholeObject: Mesh[] = [];
    const objects = this.paintPickMeshes().filter(mesh => {
      const pick = mesh.userData.paintPick ?? { kind: 'object', ...mesh.userData.plan3dPick };
      if (pick.kind === 'object') {
        if (!object || pick.id !== object.id) return false;
        wholeObject.push(mesh);
        return !object.part || pick.part === object.part || pick.parts?.includes(object.part);
      }
      if (pick.kind !== 'opening' || pick.id !== opening?.id && !openingParts.has(pick.id)) return false;
      const part = !opening?.part ? undefined : pick.id === opening.id ? opening.part : openingParts.get(pick.id);
      return !part || pick.part === part;
    });
    return { faces: projections, objects: objects.length ? objects : wholeObject };
  }

  animateLampAlerts(time: number): boolean { return this.labModels.tickAlerts(time); }
  animatePaintOutline(time: number): boolean { return this.architecturalFinishes?.outline.tick(time) ?? false; }

  paintPickMeshes(): Mesh[] {
    if (!this.paintPick) return [];
    const meshes: Mesh[] = [];
    for (const group of [this.structure, this.openings, this.gateLifts, this.stairs, this.furniture, this.labModels.group]) {
      group.traverseVisible(object => {
        if (object instanceof Mesh && (object.userData.paintPick ?? object.userData.plan3dPick?.id)) meshes.push(object);
      });
    }
    return meshes;
  }

  private openingMeshes(surfaces: readonly (IsoOpeningSurface & { id?: string })[], palette: OpeningPalettes,
    top: Paint, side: Paint, panel?: Pick<IsoOpeningPanel, 'id' | 'finishPose'>): Mesh[] {
    const batches = new Map<string, { paint: Paint; faces: Face[]; id?: string; part?: OpeningPart }>();
    const translucent: Mesh[] = [];
    const mark = (mesh: Mesh, id: string | undefined, part?: OpeningPart) => {
      if (id) mesh.userData.paintPick = { kind: 'opening', id, part };
      return mesh;
    };
    const translucentMasonry = top.opacity < 1 || side.opacity < 1;
    const coatings = this.architecturalFinishes;
    const panelFinish = panel && coatings?.openings?.get(panel.id);
    const coated: Mesh[] = [];
    for (const surface of surfaces) {
      if (!surface.points?.length) continue;
      // Reveals are exposed aperture planes, visible through translucent walls
      // from either side. They must not inherit the wall body's back-face cull.
      const reveal = surface.kind === 'jamb-reveal' || surface.kind === 'opening-lintel-underside';
      const useFacing = translucentMasonry && !reveal && surface.masonrySide !== undefined;
      if (translucentMasonry && (surface.masonrySide === 'join'
        || (!reveal && !useFacing && surface.hiddenInTranslucentMasonry))) continue;
      const color = openingPaint(surface, palette.get(panel?.id ?? surface.id ?? "") ?? defaultOpeningPalette, top, side);
      const paint = useFacing ? { ...color, front: true } : color;
      const points = surface.points.map(({ point: [x, y], z }): Plan3dVertex => [x, y, z]);
      const face: Face = [useFacing && surface.masonrySide === 'reverse' ? points.reverse() : points];
      const id = this.paintPick && !['window-apron-side', 'window-apron-top', 'opening-lintel-side', 'opening-lintel-top'].includes(surface.kind)
        ? panel?.id ?? surface.id : undefined;
      const part = id && coatings?.classes.paintableOpeningPart(surface, face[0], panel?.finishPose) || undefined;
      const finish = panel ? panelFinish : surface.id && coatings?.openings?.get(surface.id);
      if (finish && coatings) {
        const projection = coatings.classes.openingFinishProjection(
          surface, face, finish.finish ?? {}, panel?.finishPose, finish.legacy_leaf_edge_3d);
        const mesh = projection && this.paintedMesh(projection, paint);
        if (mesh) {
          coated.push(mark(mesh, id, part));
          continue;
        }
      }
      // A glass or fabric face has its own sortable location. Batching all
      // translucent panes under one material loses their relative order.
      if (paint.opacity < 1) {
        if (paint.opacity > 0) {
          const mesh=this.mesh(planFaceMesh([face]), [paint]);
          mesh.userData.hpLightTransparent = surface.material === 'glass-side' || surface.material === 'glass-top'
            || surface.material === 'glass-over-fabric' || surface.material === 'light-window';
          translucent.push(mark(mesh, id, part));
        }
        continue;
      }
      const key = JSON.stringify(id ? [id, part, paint] : paint);
      let batch = batches.get(key);
      if (!batch) batches.set(key, batch = { paint, faces: [], id, part });
      batch.faces.push(face);
    }
    // A single leaf shares its cut plane. Batch its opaque finish faces before
    // clipping, keeping panes sortable and individual paint targets intact.
    const finishes = panel && !this.paintPick && coatings && coated.length > 1
      ? coatings.materials.batch(coated) : coated;
    return [...batches.values()].map(({ paint, faces, id, part }) =>
      mark(this.mesh(planFaceMesh(faces), [paint]), id, part)).concat(translucent, finishes);
  }

  private wallMeshes(walls: readonly Polygon[], shell: ReturnType<typeof plan3dWallShell>, height: number,
    surfaces: readonly IsoOpeningSurface[], top: Paint, side: Paint, lowWallHeights: ReadonlySet<number>,
    caps?: ReturnType<typeof plan3dWallCaps>, authority?: { physical: IsoRenderScene['physical']; hidden: boolean },
    intactSides?: ReturnType<typeof plan3dWallSideFaces>): Mesh[] {
    // Do not split plain opaque walls into separate cap and side batches.
    // A gate has no joined masonry but still needs the shared jamb clipping.
    const masonry = this.architecturalFinishes?.masonry;
    if (!masonry && top.opacity >= 1 && side.opacity >= 1 && !shell.joined && !shell.varied
      && !surfaces.some(surface => surface.kind === 'jamb-reveal')) {
      return [this.mesh(planPrismMesh(walls, 0, height), [top, side, side])];
    }
    const meshes: Mesh[] = [], coated: Mesh[] = [];
    const append = (faces: Face[], paint: Paint) => {
      if (!faces.length || paint.opacity <= 0) return;
      if (paint.opacity >= 1) meshes.push(this.mesh(planFaceMesh(faces), [paint]));
      else for (const face of faces) meshes.push(this.mesh(planFaceMesh([face]), [paint]));
    };
    // The highest masonry band already includes every lintel at the cut.
    // Triangulate it once: separate host/lintel caps expose their internal
    // antialiased boundary when seen from above, especially with translucency.
    const sectionCaps: Face[] = [], lowCaps: Face[] = [];
    for (const cap of caps ?? plan3dWallCaps(shell.bands, shell.varied)) {
      // Only authored low walls expose a real upper face. The section cut,
      // including joined door lintels, keeps the ordinary unlit cut material.
      const faces = lowWallHeights.has(cap.high) ? lowCaps : sectionCaps;
      for (const wall of cap.polygons) faces.push(horizontal(wall, cap.high));
    }
    let prepared = authority && this.preparedMasonry?.physical === authority.physical &&
      this.preparedMasonry.hidden === authority.hidden && this.preparedMasonry.coating === masonry ? this.preparedMasonry : undefined;
    const wallFaces = prepared ? [] : plan3dCladWallSides(shell.bands, surfaces);
    const cutSides = intactSides && plan3dSplitCutWallSides(wallFaces, intactSides);
    const section = { ...top, front: side.front };
    const wallCut = this.architecturalFinishes?.wallCut;
    const project = (projection: FinishProjection, paint: Paint) => {
      const mesh = this.paintedMesh(projection, paint);
      if (mesh) coated.push(mesh);
      else append(projection.faces, paint);
    };
    const clad = (faces: Face[], paint: Paint, cutFaces?: FinishFaceParts, cap = false) => {
      const plain = cutFaces?.plain ?? faces;
      if (cap && wallCut && plain.length) project({ finish: wallCut, basis: 'flat', faces: plain }, paint);
      else append(plain, paint);
      for (const projection of cutFaces?.painted ?? []) project(projection, paint);
    };
    const upright = (cutSides?.sides ?? wallFaces).map(face => [face]);
    if (authority && masonry && !prepared) {
      prepared = this.preparedMasonry = { ...authority, coating: masonry,
        cap: masonry.splitCaps(sectionCaps), low: masonry.splitCaps(lowCaps), upright: masonry.splitSides(upright) };
    }
    clad(sectionCaps, top, prepared?.cap ?? masonry?.splitCaps(sectionCaps), true);
    clad(lowCaps, side.lit ? { ...top, lit: true, shadeSides: true } : top, prepared?.low ?? masonry?.splitCaps(lowCaps), true);
    clad(upright, side, prepared?.upright ?? masonry?.splitSides(upright));
    if (cutSides?.sections.length) {
      // Only faces newly exposed by lowering a wall are section cuts.
      // Keep ordinary wall finishes intact. Fixed world coordinates let the
      // material track changes in exposed height without stretching.
      if (!wallCut) append(cutSides.sections.map(face => [face]), section);
      else for (const ring of cutSides.sections) {
        const [x, y] = ring[0];
        const point = ring.find(([a, b]) => Math.hypot(a - x, b - y) > 1e-6);
        if (!point) continue;
        const dx = point[0] - x, dy = point[1] - y, length = Math.hypot(dx, dy);
        project({ finish: wallCut, faces: [[ring]], basis: { tangent: [dx / length, dy / length], start: 0 } }, section);
      }
    }
    if (coated.length) meshes.push(...(caps ? coated : this.architecturalFinishes!.materials.batch(coated)));
    return meshes;
  }

  /** Painted again only when the outline, the models or the sunlight change, never by the camera. */
  private groundShadow(input: Plan3dWorldInput, wallHeight: number): void {
    const { physical, visualScale: scale } = input;
    const light = input.contrastColors ? undefined : input.exterior, sun = light?.sun;
    // An image of the plan lies on the same ground and would cover a shadow painted below it.
    const overImage = !!light && !!input.backdrop && input.backdrop.opacity > 0;
    const key = [physical, scale, wallHeight, overImage, !!light, light && this.labModels.shadowKey,
      ...(sun ? [...sun.direction, sun.elevation, sun.power, sun.haze] : [])];
    if (same(this.groundKey, key)) return;
    this.groundKey = key;
    this.replace(this.ground, []);
    this.groundTexture?.dispose();
    this.groundTexture = undefined;
    const floor = polygons(physical.floor);
    if (!floor.length) return;
    const painted = paintGroundShadow(this.document, { floor, scale, light, outside: overImage,
      house: light?.sun ? houseBodies(physical, wallHeight) : [],
      models: light ? outdoorModels(this.labModels.placed, floor, input.decorWidth, input.decorHeight) : [] });
    if (!painted) return;
    const { canvas, bounds: { x, y, w, h } } = painted;
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    const geometry = new PlaneGeometry(w, h);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(x + w / 2, overImage ? 0 : -scale * .3, y + h / 2);
    // Blend in the opaque draw list before the floor, without writing depth.
    // An underlay must not depend on the separation of two almost-flat depths.
    // Over an image it joins the floor overlays instead, and is empty inside the outline.
    const mesh = new Mesh(geometry, new MeshBasicMaterial(overImage
      ? { map: texture, transparent: true, depthWrite: false, toneMapped: false, ...FLOOR_OVERLAY_DEPTH }
      : { map: texture, depthWrite: false, toneMapped: false,
      blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor }));
    mesh.userData.plan3dPick = { occludes: false };
    mesh.renderOrder = overImage ? -2.5 : -4;
    this.groundTexture = texture;
    this.replace(this.ground, [mesh]);
  }

  private furnitureMeshes(item: Plan3dFurniture, width: number, depth: number, visualScale: number): Mesh[] {
    const { shape, liftCm, color, opacity } = item;
    const base = furnitureParts(shape.symbol);
    const parts = base ? (shape.workstation ? workstationParts(shape, base, furnitureParts('computer') ?? []) : base)
      : item.fallback?.parts;
    if (!parts?.length) return [];
    const heightScale = FURNITURE_HEIGHT_SCALE * visualScale;
    const size = furnitureVerticalSize(shape, item.fallback);
    const unit = GRID_PITCH / GRID_VISUAL_REFERENCE_CELL_CM * visualScale;
    const bottomOfMesh = Math.min(...parts.map(part => part.bottom));
    const topOfMesh = Math.max(...parts.map(part => part.top));
    const verticalScale = size.height * unit / (topOfMesh - bottomOfMesh);
    const bottom = size.elevation * unit + (shape.elevation_cm == null ? liftCm * heightScale : 0);
    const mirrored = Boolean(shape.flip_h) !== Boolean(shape.flip_v);
    const pigment = new Color(color);
    const top = colorString(new Color('#f7fbfc').lerp(pigment, .12));
    const side = colorString(new Color('#e4edf0').lerp(pigment, .16));
    const map = ([x, y, z]: Plan3dVertex): Plan3dVertex => {
      const [tx, ty] = furniturePlanPoint(shape, [x, y], width, depth);
      return [tx, ty, (z - bottomOfMesh) * verticalScale + bottom];
    };
    return parts.flatMap(part => {
      const faces = furnitureVolumeFaces(part, shape.w * width, shape.h * depth, verticalScale);
      const split = (cap: boolean) => faces.filter(face => face.cap === cap).map(face =>
        face.loops.map(loop => mirrored ? loop.map(map).reverse() : loop.map(map)));
      // Treat the recipes as closed volumes, as the 2.5D visible-face pass
      // does. Back-facing surfaces and a late wireframe would turn these
      // intentionally light materials into x-rays (including through walls).
      const painted = [this.mesh(planFaceMesh(split(true)), [{ color: top, opacity: opacity * .72, lit: true, front: true }]),
        this.mesh(planFaceMesh(split(false)), [{ color: side, opacity: opacity * .52, lit: true, front: true }])];
      for (const mesh of painted) {
        mesh.name = `furniture:${item.record.id}:${part.name}`;
        mesh.userData.plan3dPick = { occludes: false };
      }
      return painted;
    });
  }

  private updateStairs(stairs: NonNullable<Plan3dWorldInput['stairs']>, unit: number,
    rooms: readonly Plan3dRoom[], floor: Paint, wall: Paint): void {
    const key: unknown[] = [this.paintPick, ...stairs.flatMap(({ id, volume, color, finishes, catalog }) =>
      [id, volume, color, finishes?.tread, finishes?.riser, finishes?.frame, finishes?.posts, finishes?.handrail, catalog, unit])];
    const treads = stairs.map(({ volume }) => volume.descending
      ? this.wells.floorColor(volume.footprint, rooms, floor.color) : undefined);
    if (this.wells.outlines.length) key.push(wall.color, wall.lit, floor.grain, ...treads);
    if (same(key, this.stairKey)) return;
    const ledCasters: Mesh[] = [];
    const meshes = stairs.flatMap(({ id, volume, color, finishes, catalog }, flight) => {
      if (catalog && !volume.descending) return [];
      if (volume.descending) {
        // The visual section at the rim is not a wall. Use the complete
        // physical stair rather than the visible slice, but never its mask.
        const geometry = planFaceMesh(volume.faces.map(face => [face.vertices]));
        const caster = new Mesh(geometry,new MeshBasicMaterial());
        caster.userData.hpStripCaster = true;
        caster.userData.hpLightTransparent = true;
        ledCasters.push(caster);
      }
      const pigment = new Color(color);
      const top = colorString(new Color('#f7fbfc').lerp(pigment, .12));
      const side = colorString(new Color('#e4edf0').lerp(pigment, .16));
      const visibleFaces = visibleStairFaces(volume);
      const faces = [true, false].map(cap => visibleFaces.filter(face => face.cap === cap).map(face => [face.vertices]));
      const finishedFaces = catalog ? [[], [], visibleFaces.filter(face => face.name.startsWith('well-')).map(face => [face.vertices])]
        : finishes || volume.descending || this.paintPick ? [visibleFaces.filter(face => face.name.startsWith('tread-') && face.cap),
        visibleFaces.filter(face => face.name.startsWith('riser-') || face.name.startsWith('tread-') && !face.cap),
        visibleFaces.filter(face => !face.name.startsWith('riser-') && !face.name.startsWith('tread-'))]
        .map(group => group.map(face => [face.vertices])) : faces;
      const solid: Mesh[] = finishedFaces.flatMap((surfaces, index) => {
        if (!surfaces.length) return [];
        const material = volume.descending ? [treads[flight]!, finishes?.riser ?? '#88949b', wall.color][index]
          : finishes ? [finishes.tread, finishes.riser, finishes.frame][index] : index ? side : top;
        const lining = volume.descending && index === 2;
        const geometry = planFaceMesh(surfaces);
        const mesh = this.mesh(geometry, [{ color: material, opacity: finishes || volume.descending ? 1 : index ? .34 : .47,
          lit: lining ? wall.lit : true, shadeSides: lining, front: volume.descending,
          grain: lining ? wall.grain : volume.descending && index === 0 ? floor.grain : undefined }]);
        if (volume.descending) {
          // Less ambient light reaches the lower steps. Continuous vertex
          // shading on the lining keeps the well seamless from either end.
          const positions = geometry.getAttribute('position');
          const colors = new Float32Array(positions.count * 3);
          for (let i = 0; i < positions.count; i++) {
            const depth = Math.min(1, Math.max(0, -positions.getY(i) / volume.height));
            colors.fill(1 - .88 * depth, i * 3, i * 3 + 3);
          }
          geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
          const paint = mesh.material as MeshBasicMaterial;
          paint.vertexColors = true;
          if (lining && volume.opening) {
            // At grazing incidence MSAA can extrapolate a vertical facet's
            // depth through the landing. Bias by half a pixel of depth slope,
            // without moving the lip, pick geometry or outer occlusion mask.
            paint.polygonOffset = true;
            paint.polygonOffsetFactor = .5;
          }
          mesh.userData.hpLightTransparent = true;
        }
        mesh.userData.plan3dPick = { id: `stair:${id}`, part: ['stair.tread', 'stair.riser', 'stair.frame'][index] };
        return mesh;
      });
      if (volume.descending) {
        // A cutaway has no basement to hide the flight beyond the building
        // silhouette. Only rays entering through the open top may see it.
        // Outward faces also mask picking from outside, without casting light.
        // Mirror the actual well on the outside. A full-height cylinder
        // would still write a hairline of depth through the landing.
        let shell: BufferGeometry;
        if (volume.opening && volume.kind === 'spiral') {
          shell = planFaceMesh(volume.faces
            .filter(face => face.name === 'well-side' || face.name === 'well-bottom')
            .map(face => [[...face.vertices].reverse()]));
        } else {
          shell = planPrismMesh([[volume.opening ?? volume.footprint]], -volume.height, 0);
          const top = shell.groups[0].count;
          shell.setDrawRange(top, shell.getAttribute('position').count - top);
        }
        const mask = new Mesh(shell, new MeshBasicMaterial({ colorWrite: false, side: FrontSide }));
        mask.renderOrder = -.5;
        mask.userData.hpLightTransparent = true;
        solid.unshift(mask);
      }
      if (catalog) return solid;
      const ink = volume.kind === 'straight'
        ? lineInk(new BufferGeometry().setAttribute('position',
          new Float32BufferAttribute(volume.descending ? visibleStairTreadEdges(volume).flatMap(({ vertices }) =>
            [vertices[0], vertices[3]].flatMap(([x,y,z]) => [x,z,y])) : straightStairInk(volume.faces), 3)), color, .3)
        : faceInk(volume.faces.filter(face => !face.name.startsWith('well-')).map(face => [face.vertices]), color, .3);
      const rails = stairRail(volume, unit).flatMap((surfaces, index) => {
        if (!surfaces.length) return [];
        const color = index ? finishes?.handrail ?? '#ae9273' : finishes?.posts ?? '#494b49';
        const mesh = this.mesh(planFaceMesh(surfaces.map(face => [face])), [{ color, opacity: 1, lit: true }]);
        mesh.userData.plan3dPick = { id: 'stair:' + id, part: index ? 'stair.handrail' : 'stair.posts' };
        mesh.name = 'stair:' + id + (index ? ':handrail' : ':posts');
        return [mesh];
      });
      return [...solid, ...rails, ink];
    });
    const stairContentChanged = this.stairs.children.length > 0 || meshes.length > 0;
    this.replace(this.stairs, meshes);
    this.replace(this.ledStairCasters,ledCasters);
    if (stairContentChanged) this.light.reflections.mark();
    this.stairKey = key;
  }

  private updateRibbons(ribbons: readonly Plan3dLedRibbon[], height: number): void {
    const live = new Set<string>();
    for (const ribbon of ribbons) {
      const { id, owner, path, width, depth, color, opacity, height: top = height } = ribbon;
      live.add(id);
      const key = [owner, path, width, top, depth, ribbon.levels?.join(',')];
      let paint = this.ribbonMeshes.get(id);
      if (!paint || !same(paint.geometry, key)) {
        if (paint) this.disposeRibbon(paint);
        const body = new Mesh(ledTube(ribbon, top), new MeshBasicMaterial({
          vertexColors: true, toneMapped: false,
        }));
        body.userData.plan3dPick = owner ? { id: owner } : { occludes: false };
        this.ribbons.add(body);
        this.ribbonMeshes.set(id, paint = { geometry: key, body });
      }
      paint.body.material.color.set(color).multiplyScalar(opacity);
    }
    for (const [id, paint] of this.ribbonMeshes) if (!live.has(id)) {
      this.disposeRibbon(paint);
      this.ribbonMeshes.delete(id);
    }
  }

  private disposeRibbon({ body }: { body: Mesh<BufferGeometry, MeshBasicMaterial> }): void {
    this.ribbons.remove(body);
    body.geometry.dispose();
    body.material.dispose();
  }

  private updateStairRimBacking(stairs: NonNullable<Plan3dWorldInput['stairs']>,
    footprint: unknown, masonry: unknown, floor: Paint, wall: Paint, rooms: readonly Plan3dRoom[]): void {
    const flights = stairs.filter(({ volume }) => volume.kind === 'straight' && volume.descending);
    const solid = flights.length ? rooms.filter(room => room.opacity === 1) : [];
    const rims = flights.map(({ volume }) => volume.opening ?? volume.footprint);
    const key = rims.length ? [footprint, masonry, wall.lit, wall.color, wall.opacity, floor.color, floor.grain,
      rims.length, ...rims, ...solid.flatMap(room => [room.geometry, room.color])] : [];
    if (same(key, this.stairRimBackingKey)) return;
    this.stairRimBackingKey = key;
    this.replace(this.stairRimBacking, []);
    if (!rims.length) return;

    const shell = new Plan3dLocalPolygons(polygons(footprint));
    const walls = new Plan3dLocalPolygons(polygons(masonry));
    const coatings = solid.filter(room => room.color !== floor.color).map(room =>
      ({ color: room.color, shape: new Plan3dLocalPolygons(polygons(room.geometry)) }));
    const paperFaces: Face[] = [];
    const roomFaces = new Map<string, Face[]>();
    const masonryFaces: Face[] = [];
    for (const rim of rims) {
      if (rim.length !== 4) continue;
      try {
        const border = straightRimBand(rim);
        if (!border.length) continue;
        const area = ringBounds(border[0][0]);
        const floorNearRim = shell.near(area);
        if (!floorNearRim.length) continue;
        const band = intersection(floorNearRim as Geom, border);
        if (!band.length) continue;
        const wallsNearRim = wall.opacity === 1 || coatings.length ? walls.near(area) : [];
        const joins = wallsNearRim.length ? intersection(band, wallsNearRim as Geom) : [];
        const walkable = joins.length && coatings.length ? difference(band, joins) : band;
        // Keep the continuous base colour under the whole rim so there is
        // no alpha gap between the separately tessellated colour patches.
        for (const polygon of band) paperFaces.push(horizontal(polygon, 0));
        if (wall.opacity === 1)
          for (const polygon of joins) masonryFaces.push(horizontal(polygon, 0));
        if (!walkable.length || !coatings.length) continue;
        for (const room of coatings) {
          const roomNearRim = room.shape.near(area);
          if (!roomNearRim.length) continue;
          const fill = intersection(walkable, roomNearRim as Geom);
          if (!fill.length) continue;
          let faces = roomFaces.get(room.color);
          if (!faces) roomFaces.set(room.color, faces = []);
          for (const polygon of fill) faces.push(horizontal(polygon, 0));
        }
      } catch {
        // This is only a colour backing; let a degenerate imported ring
        // keep the original floor and stairs rather than fail the frame.
      }
    }
    // A pixel can miss the separately tessellated floor and lining samples,
    // even with coincident edges. Cover that narrow region behind both
    // surfaces with their own pigment: floor on the free rim, masonry where
    // opaque walls cover it. This is colour only and cannot fill the hole in
    // depth, cast a shadow, or become the hit target of the stairs.
    const add = (faces: readonly Face[], paint: Paint, order: number) => {
      if (!faces.length) return;
      const mesh = this.mesh(planFaceMesh(faces), [paint]);
      (mesh.material as MeshBasicMaterial).depthWrite = false;
      mesh.renderOrder = order;
      mesh.userData.plan3dPick = { occludes: false };
      this.stairRimBacking.add(mesh);
    };
    add(paperFaces, floor, -1.9);
    for (const [color, faces] of roomFaces) add(faces, { ...floor, color }, -1.85);
    add(masonryFaces, { color: wall.color, lit: wall.lit, grain: wall.grain,
      opacity: 1 }, -1.8);
  }

  private updateFloor(base: Mesh, floor: unknown, paint: Paint, rooms: readonly Plan3dRoom[]): void {
    // Only cut under a top-facing fill. updateRooms uses horizontal() to
    // orient every outer ring upward, even for reversed input contours.
    // Use the room before the stair cut for the overlap: eroding a hole
    // in the room would leave a bright strip of bare base floor along the
    // rim. The shared aperture is already applied to the floor itself.
    const solid = rooms.filter(room => room.opacity === 1).map(room => room.geometry);
    const key = [base, ...solid];
    if (same(this.floorKey, key)) return;
    this.floorKey = key;
    this.replace(this.exposedFloor, []);
    // Retain the original depth triangles and offset, even under opaque paint.
    // Moving that depth through the gap between base and overlays cuts into
    // translucent furniture, the foot of a door and contact shadows.
    let exposed;
    if (solid.length && Array.isArray(floor) && floor.length) {
      try {
        const covered = solid.map(solidInterior).filter(shape => shape.length);
        if (covered.length) exposed = difference(floor as Geom, ...covered);
      } catch {
        // If a degenerate cut fails, paint the entire base as usual.
      }
    }
    const original = base.material as MeshBasicMaterial;
    if (!exposed) {
      if (!original.colorWrite) {
        original.dispose();
        base.material = this.material(paint);
      }
      return;
    }
    if (original.colorWrite) {
      original.dispose();
      base.material = new MeshBasicMaterial({ colorWrite: false, side: DoubleSide, ...FLOOR_BASE_DEPTH });
    }
    if (exposed.length) {
      // Draw colour after the ground shadow (-4), then write the uncut base
      // depth before walls and doors (0). Leave room blending and picking alone.
      const color = this.mesh(planFaceMesh(exposed.map(poly => horizontal(poly, 0))), [paint]);
      (color.material as MeshBasicMaterial).depthWrite = false;
      color.renderOrder = -2;
      color.userData.plan3dPick = { occludes: false };
      this.exposedFloor.add(color);
    }
  }

  private updateRoomFinishes(rooms: readonly Plan3dRoom[]): void {
    this.floorFinishRooms = rooms;
    const inputs = rooms.flatMap(({ id, geometry, finish, finishImage }) =>
      finish ? [{ id, geometry, finish, image: finishImage }] : []);
    if (this.floorFinishes) {
      this.floorFinishes.update(inputs);
      return;
    }
    if (!inputs.length || this.floorFinishReady) return;
    this.floorFinishReady = import('./finishes/floor-renderer').then(({ RoomFinishLayer }) => {
      if (this.floorFinishDisposed) return;
      this.floorFinishes = new RoomFinishLayer(this.document, this.light, CANONICAL_VIEW_BASIS.sceneUnitsPerCm,
        geometry => planFaceMesh(polygons(geometry).map(polygon => horizontal(polygon, 0))), () => {
          this.updateRooms(this.floorFinishRooms);
          this.changed?.();
        });
      this.scene.add(this.floorFinishes.group);
      this.updateRoomFinishes(this.floorFinishRooms);
      this.updateRooms(this.floorFinishRooms);
      this.changed?.();
    }, () => {
      this.floorFinishReady = undefined;
    });
  }

  private updateRooms(rooms: readonly Plan3dRoom[]): void {
    let changed = false;
    const live = new Set<string>();
    for (const { id, geometry, color, opacity: stateOpacity, custom } of rooms) {
      const opacity = custom && this.floorFinishes?.covered.has(id) ? 0 : stateOpacity;
      const previous = this.roomMeshes.get(id);
      live.add(id);
      changed ||= !previous || previous.color !== color || previous.opacity !== opacity;
      if (previous && previous.geometry === geometry) {
        const material = previous.mesh.material;
        material.color.set(color);
        material.opacity = opacity;
        material.visible = opacity > 0;
        previous.color = color;
        previous.opacity = opacity;
        continue;
      }
      if (previous) this.disposeRoom(previous.mesh);
      const faces = polygons(geometry).map(polygon => horizontal(polygon, 0));
      const material = this.light.material({ color, opacity, visible: opacity > 0, transparent: true, depthWrite: false,
        ...FLOOR_OVERLAY_DEPTH }, false, true, false, 'floor');
      const mesh = new Mesh(planFaceMesh(faces), material);
      mesh.renderOrder = -2;
      mesh.userData.plan3dPick = { occludes: false };
      this.roomMeshes.set(id, { geometry, color, opacity, mesh });
      this.rooms.add(mesh);
    }
    for (const [id, { mesh }] of this.roomMeshes) {
      if (live.has(id)) continue;
      this.roomMeshes.delete(id);
      this.disposeRoom(mesh);
      changed = true;
    }
    if (changed) this.light.reflections.mark();
  }

  private disposeRoom(mesh: Mesh<BufferGeometry, MeshBasicMaterial>): void {
    this.rooms.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }

  private updateBackdrop(input: Plan3dImage | undefined): void {
    const key = input && JSON.stringify([input.url, input.x, input.y, input.w, input.h, input.angle, input.opacity]);
    if (this.backdropKey === key) return;
    this.backdropKey = key;
    const generation = ++this.imageGeneration;
    this.endBackdropWait?.();
    this.endBackdropWait = undefined;
    const hadBackdrop = this.backdrop.children.length > 0;
    this.replace(this.backdrop, []);
    if (hadBackdrop) this.light.reflections.mark();
    this.backdropTexture?.dispose();
    this.backdropTexture = this.backdropReady = undefined;
    this.backdropFailed = false;
    this.backdropLoading = false;
    if (!input || !(input.w > 0 && input.h > 0 && input.opacity > 0)) return;
    if (!input.url) {
      this.backdropFailed = true;
      return;
    }
    const image = this.document.createElement('img');
    image.src = input.url;
    this.backdropLoading = true;
    const deadline = new Promise<void>(resolve => {
      const timer = setTimeout(resolve, PAINT_BARRIER_MAX_MS);
      this.endBackdropWait = () => { clearTimeout(timer); resolve(); };
    });
    const load = image.decode().then(() => {
      if (this.imageGeneration !== generation) return;
      const texture = new Texture(image);
      texture.colorSpace = SRGBColorSpace;
      texture.needsUpdate = true;
      this.backdropTexture = texture;
      this.backdropFailed = false;
      this.replace(this.backdrop, [this.planarInk(texture, input, input.angle, input.opacity, -3)]);
      this.light.reflections.mark();
    }, () => {
      if (this.imageGeneration === generation) this.backdropFailed = true;
    }).finally(() => {
      if (this.imageGeneration === generation) {
        const wasLoading = this.backdropLoading;
        this.endBackdropWait?.();
        if (!wasLoading) this.changed?.(); // A late image can still enter the current scene.
      }
    });
    this.backdropReady = Promise.race([load, deadline]).then(() => {
      if (this.imageGeneration !== generation) return;
      this.endBackdropWait = undefined;
      this.backdropFailed = !this.backdropTexture;
      this.backdropLoading = false;
      this.changed?.();
    });
  }

  private planarInk(texture: Texture, { x, y, w, h }: ViewRect, angle: number, opacity: number, order: number, lit = true, elevation = 0): Mesh {
    const geometry = elevation === 0 && this.wells.outlines.length
      ? this.wells.plane({ x, y, w, h }, angle)
      : new PlaneGeometry(w, h).rotateX(-Math.PI / 2).rotateY(-angle * Math.PI / 180).translate(x + w / 2, 0, y + h / 2);
    const depth = elevation === 0 ? FLOOR_OVERLAY_DEPTH
      : { polygonOffset: true, polygonOffsetFactor: -(order + 4), polygonOffsetUnits: -(order + 4) };
    const options = { map: texture, opacity, transparent: true, depthWrite: false, ...depth };
    const material = lit ? this.light.material(options, false, true) : new MeshBasicMaterial({ ...options, toneMapped: false });
    const mesh = new Mesh(geometry, material);
    mesh.position.y = elevation;
    mesh.renderOrder = order;
    mesh.userData.plan3dPick = { occludes: false };
    return mesh;
  }

  presentRoomHover(input: Plan3dRoomHover | undefined, scale: number, sectionHeight: number): boolean {
    // The entire contour stays on one plane, even while individual walls move.
    const outlineHeight = this.cut ? 0 : sectionHeight;
    const key = input ? [this.wells, input.fillD, input.outlineD, input.accent, scale, outlineHeight,
      input.bounds.x, input.bounds.y, input.bounds.w, input.bounds.h] : [];
    if (same(key, this.roomHoverKey)) return false;
    this.roomHoverKey = key;
    this.replace(this.roomHover, []);
    for (const texture of this.roomHoverTextures) texture.dispose();
    this.roomHoverTextures = [];
    if (!input) return true;
    const { bounds } = input;
    const { x, y, w, h } = bounds;
    if (!(w > 0 && h > 0 && scale > 0) || ![x, y, w, h, scale, sectionHeight].every(Number.isFinite)) return true;
    const density = Math.min(2, 1024 / Math.max(w, h));
    const layer = (name: string, height: number, order: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
      const paint = this.document.createElement('canvas');
      paint.width = Math.ceil(w * density);
      paint.height = Math.ceil(h * density);
      const ctx = paint.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(paint.width / w, 0, 0, paint.height / h, -x * paint.width / w, -y * paint.height / h);
      draw(ctx);
      const texture = new CanvasTexture(paint);
      texture.colorSpace = SRGBColorSpace;
      this.roomHoverTextures.push(texture);
      const mesh = this.planarInk(texture, bounds, 0, 1, order, false, height);
      mesh.name = name;
      this.roomHover.add(mesh);
    };
    layer('room-hover-floor', 0, -1.5, ctx => {
      ctx.fillStyle = 'rgba(0,0,0,.22)';
      ctx.fill(new Path2D(input.fillD), 'evenodd');
    });
    layer('room-hover-outline', outlineHeight, 3, ctx => {
      const outline = new Path2D(input.outlineD);
      ctx.strokeStyle = input.accent;
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.globalAlpha = .28;
      ctx.lineWidth = 8 * scale;
      ctx.stroke(outline);
      ctx.globalAlpha = 1;
      ctx.lineWidth = 3 * scale;
      ctx.stroke(outline);
    });
    return true;
  }

  private updateWallBase(input: WallBase | null | undefined, display: SpaceDisplay): void {
    const bounds = input?.bounds;
    const key = input && bounds ? [this.wells, input.paths, bounds.x, bounds.y, bounds.w, bounds.h,
      display.wallTransparency3d, display.legacyWallAppearance?.transparent ? display.wallFill.a : undefined] : [];
    if (same(key, this.wallBaseKey)) return;
    this.wallBaseKey = key;
    if (!input || !bounds || !(bounds.w > 0 && bounds.h > 0)) {
      const hadWallBase = this.wallBase.children.length > 0;
      this.replace(this.wallBase, []);
      if (hadWallBase) this.light.reflections.mark();
      return;
    }

    // Geometry is already prepared. A wall base must be in the first frame,
    // even on a cache miss or while an unrelated decor image is decoding.
    const index = this.wallBasePaints.findIndex(paint => same(paint.key, key));
    let paint = index < 0 ? undefined : this.wallBasePaints.splice(index, 1)[0];
    if (!paint) {
      const canvas = this.document.createElement('canvas');
      const density = Math.min(2, 1536 / Math.max(bounds.w, bounds.h));
      canvas.width = Math.max(1, Math.ceil(bounds.w * density));
      canvas.height = Math.max(1, Math.ceil(bounds.h * density));
      const ctx = canvas.getContext('2d')!;
      ctx.scale(canvas.width / bounds.w, canvas.height / bounds.h);
      ctx.translate(-bounds.x, -bounds.y);

      for (const { d, fillRule } of input.paths) {
        const path = new Path2D(d);
        ctx.fillStyle = '#fff';
        ctx.fill(path, fillRule);
      }
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      paint = { key, texture };
    }
    this.wallBasePaints.push(paint);
    // Bound resident raster memory per card, including after material edits.
    if (this.wallBasePaints.length > 2) this.wallBasePaints.shift()!.texture.dispose();
    this.replace(this.wallBase, [this.planarInk(paint.texture, bounds, 0, display.legacyWallAppearance?.transparent ? display.wallFill.a : 1 - (display.wallTransparency3d ?? 0) / 100, -.75)]);
    this.light.reflections.mark();
  }

  private cancelFloorDetail(): void {
    clearTimeout(this.floorDetailTimer);
    this.floorDetailTimer = undefined;
    this.floorDetailWork?.abort();
    this.floorDetailWork = undefined;
    this.floorDetailKey = undefined;
    this.floorDetailSource = undefined;
  }

  private renderFloorInk(bounds: ViewRect): void {
    const base = this.floorInkTexture;
    if (!base) return;
    const detail = this.floorDetail;
    const meshes = (detail ? floorOutsideDetail(bounds, detail.area) : [bounds]).map(part => {
      const mesh = this.planarInk(base, part, 0, 1, -1);
      if (part !== bounds) {
        const uv = mesh.geometry.getAttribute('uv');
        const u = (part.x - bounds.x) / bounds.w, v = 1 - (part.y + part.h - bounds.y) / bounds.h;
        for (let i = 0; i < uv.count; i++)
          uv.setXY(i, u + uv.getX(i) * part.w / bounds.w, v + uv.getY(i) * part.h / bounds.h);
      }
      return mesh;
    });
    if (detail) meshes.push(this.planarInk(detail.texture, detail.area, 0, 1, -1));
    this.replace(this.floorInk, meshes);
  }

  scheduleFloorDetail(camera: Camera, pixels: { width: number; height: number }, key: string): void {
    const source = this.floorDetailSource;
    if (!source || this.floorDetailKey === key) return;
    this.floorDetailKey = key;
    clearTimeout(this.floorDetailTimer);
    this.floorDetailWork?.abort();
    this.floorDetailWork = undefined;
    this.floorDetailTimer = setTimeout(() => {
      this.floorDetailTimer = undefined;
      if (this.floorDetailSource !== source || this.document.hidden) {
        this.floorDetailKey = undefined;
        return;
      }
      const tile = plan3dFloorDetail(camera, source.bounds, pixels, source.density, source.imageBounds);
      this.floorInkDiagnostic.detail = tile;
      if (!tile) {
        if (this.floorDetail) {
          this.floorDetail.texture.dispose();
          this.floorDetail = undefined;
          this.renderFloorInk(source.bounds);
          this.changed?.();
        }
        return;
      }
      const old = this.floorDetail?.area;
      if (old && old.width === tile.width && old.height === tile.height
        && same([old.x, old.y, old.w, old.h], [tile.x, tile.y, tile.w, tile.h])) return;
      const controller = this.floorDetailWork = new AbortController();
      const { signal } = controller;
      // Optional sharpening never participates in first-frame/recovery readiness.
      void floorDetailSvg(source.svg, tile).then(async blob => {
        if (!blob || signal.aborted) return;
        const image = this.document.createElement('img'), url = URL.createObjectURL(blob);
        const revoke = () => URL.revokeObjectURL(url);
        signal.addEventListener('abort', revoke, { once: true });
        try {
          image.src = url;
          await image.decode();
          if (signal.aborted || this.floorDetailSource !== source) return;
          const texture = new Texture(image);
          texture.colorSpace = SRGBColorSpace;
          texture.anisotropy = 8;
          texture.needsUpdate = true;
          this.floorDetail?.texture.dispose();
          this.floorDetail = { area: tile, texture };
          this.renderFloorInk(source.bounds);
          this.changed?.();
        } finally { signal.removeEventListener('abort', revoke); revoke(); }
      }).catch(() => { /* Keep the already-painted base if sharpening is unavailable. */ })
        .finally(() => { if (this.floorDetailWork === controller) this.floorDetailWork = undefined; });
    }, FLOOR_DETAIL_DELAY_MS);
  }

  private updateFloorInk(input: Plan3dFloorInk | undefined): void {
    const key = input ? [this.wells, ...input.key] : [];
    if (same(key, this.floorInkKey)) return;
    if (this.floorInkTexture && key[0] === this.floorInkKey[0] && samePlan3dValues(key, this.floorInkKey)) {
      this.floorInkKey = key;
      return;
    }
    this.floorInkKey = key;
    this.cancelFloorDetail();
    this.floorInkWork?.controller.abort();
    this.floorInkWork = undefined;
    this.floorInkLoading = false;
    if (!input || input.scope !== this.floorInkScope) {
      const hadFloorInk = this.floorInk.children.length > 0;
      this.replace(this.floorInk, []);
      if (hadFloorInk) this.light.reflections.mark();
      this.floorInkTexture?.dispose();
      this.floorInkTexture = undefined;
      this.floorDetail?.texture.dispose();
      this.floorDetail = undefined;
    }
    this.floorInkScope = input?.scope;
    if (!input) return;
    this.floorInkDiagnostic = { state: 'capture', bounds: input.bounds };
    const controller = new AbortController(), { signal } = controller;
    this.floorInkLoading = true;
    const ready = input.capture(signal).then(async blob => {
      if (!blob || signal.aborted) {
        if(!signal.aborted)this.floorInkDiagnostic.state='empty';
        return false;
      }
      this.floorInkDiagnostic.state='decode';
      this.floorInkDiagnostic.bytes=blob.size;
      const image = this.document.createElement('img'), url = URL.createObjectURL(blob);
      try {
        image.src = url;
        await image.decode();
        if (signal.aborted) return false;
        const probe=this.document.createElement('canvas');probe.width=probe.height=128;
        const probeContext=probe.getContext('2d',{willReadFrequently:true})!;
        probeContext.drawImage(image,0,0,128,128);
        const rgba=probeContext.getImageData(0,0,128,128).data;
        let painted=0;for(let i=3;i<rgba.length;i+=4)if(rgba[i])painted++;
        this.floorInkDiagnostic={...this.floorInkDiagnostic,state:'ready',size:[image.naturalWidth,image.naturalHeight],painted};
        const texture = new Texture(image);
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 8;
        texture.needsUpdate = true;
        this.floorInkTexture?.dispose();
        this.floorInkTexture = texture;
        this.floorDetail?.texture.dispose();
        this.floorDetail = undefined;
        if (input.detail) this.floorDetailSource = { svg: blob, bounds: input.bounds,
          density: { x: image.naturalWidth / input.bounds.w, y: image.naturalHeight / input.bounds.h },
          imageBounds: input.imageBounds?.() ?? [] };
        this.renderFloorInk(input.bounds);
        this.light.reflections.mark();
        return true;
      } finally { URL.revokeObjectURL(url); }
    }).catch(error => {
      if(!signal.aborted)this.floorInkDiagnostic={...this.floorInkDiagnostic,state:'failed',error:String(error)};
      return false;
    }).finally(() => {
      if (!signal.aborted) {
        this.floorInkLoading = false;
        this.changed?.();
      }
    });
    this.floorInkWork = { controller, ready };
  }

  async ready(): Promise<boolean> {
    await Promise.all([this.architectureFinishReady, this.floorFinishReady]);
    await Promise.all(this.finishImageReady);
    await Promise.all([this.floorFinishes?.ready(), this.architecturalFinishes?.materials.ready()]);
    const [, floor] = await Promise.all([this.backdropReady, this.floorInkWork?.ready]);
    return !this.backdropFailed && !this.furnitureLoading && floor !== false;
  }

  private gatePosition(gate: { from: number; lift: { amount: number }; start: number }, time: number): number {
    const target = gate.lift.amount;
    const distance = Math.abs(target - gate.from);
    const progress = Math.min(1, Math.max(0, time - gate.start) / (320 * distance || 1));
    return progress === 1 ? target : gate.from + (target - gate.from) * progress;
  }

  private prepareGateLifts(panels: readonly IsoOpeningPanel[], palette: OpeningPalettes,
    top: Paint, side: Paint, time: number, animate: boolean): void {
    const ids = new Set<string>();
    for (const { id, lift, finishPose } of panels) {
      if (!lift) continue;
      ids.add(id);
      const key = JSON.stringify([top, side, palette.get(id),
        lift.surfacesAt(0).map(surface => [surface.kind, surface.points])]);
      const previous = this.liftingGates.get(id);
      if (previous?.key === key && animate) {
        if (previous.lift.amount !== lift.amount) {
          previous.from = this.gatePosition(previous, time);
          previous.start = time;
          previous.lift = lift;
        }
        continue;
      }
      const group = previous?.group ?? new Group();
      if (!previous) this.gateLifts.add(group);
      this.liftingGates.set(id, { group, key, lift, from: lift.amount, start: time, palette, top, side, finishPose,
        shown: previous?.key === key ? previous.shown : undefined });
    }
    for (const [id, gate] of this.liftingGates) {
      if (ids.has(id)) continue;
      this.replace(gate.group, []);
      gate.group.removeFromParent();
      this.liftingGates.delete(id);
      this.gateSteps.delete(id);
      this.light.reflections.mark();
    }
    this.drawGateLifts(time);
  }

  drawGateLifts(time: number): boolean {
    let active = false;
    let changed = false;
    for (const [id,gate] of this.liftingGates) {
      const amount = this.gatePosition(gate, time);
      active ||= amount !== gate.lift.amount;
      if (amount === gate.shown) continue;
      changed = true;
      gate.shown = amount;
      const meshes=this.openingMeshes(gate.lift.surfacesAt(amount), gate.palette, gate.top, gate.side, { id, finishPose: gate.finishPose });
      if(this.cut){ const steps:(()=>void)[]=[]; this.cut.bindOpening(id,meshes,steps,true); this.gateSteps.set(id,steps); }
      this.replace(gate.group,meshes);
    }
    this.gatesMoving = active;
    if (changed) {
      this.gateLifts.updateWorldMatrix(true, true);
      // Let both caches capture the final geometry once the operation settles.
      if (!active) {
        this.shadowGateMeshes();
        this.updateShadowGeometry();
        this.light.reflections.mark();
      }
    }
    return active;
  }

  private registerModels(): void {
    const glass: typeof this.modelGlass = [];
    const registerModel = (object: import('three').Object3D) => {
      if (!(object instanceof Mesh)) return;
      object.userData.plan3dModel = true;
      if (object.renderOrder === 0 && object.geometry instanceof BufferGeometry
          && (object.material instanceof MeshBasicMaterial || object.material instanceof MeshStandardMaterial)
          && object.material.visible && object.material.transparent)
        glass.push(object);
    };
    this.labModels.group.traverseVisible(registerModel);
    this.labModels.stockBatches.traverseVisible(registerModel);
    this.modelGlass = glass;
    this.transparencyDirty = true;
  }

  // The uncut geometry remains the sole physical light blocker. Only
  // the camera copy changes, with one shared cap at each exposed level.
  readonly joinedCut=new Group();
  private readonly shadowBody = new Group();
  private readonly shadowPanels = new Group();
  private readonly shadowGates = new Group();
  private readonly gateSteps = new Map<string,(()=>void)[]>();
  cut?: ForegroundCut;

  // A junction is one solid throughout the motion. Change its topology only
  // when a moving cut crosses another cut, a sill, a lintel or a jamb.
  private joinCut(cut:ForegroundCut, surfaces:readonly IsoOpeningRenderSurface[],
      top:Paint, side:Paint, lowHeights:ReadonlySet<number>) {
    const snap=(n:number)=>Math.round(n*WALL_CUT_TICKS)/WALL_CUT_TICKS;
    // Clip the wall and its finish on the same lattice. Even half a grid
    // step exceeds the coplanarity tolerance and leaves two depth writers.
    // Only the boolean input is rounded; actual opening meshes stay intact.
    const jambs = surfaces.flatMap(surface => {
      if (surface.kind !== 'jamb-reveal' || surface.points?.length !== 4) return [];
      const points = surface.points.map(({point:[x,y],z}) => ({ point: [snap(x),snap(y)] as PlanPoint, z }));
      const levels = points.map(({ z }) => z);
      return [{ surface: { ...surface, points }, bottom: Math.min(...levels), top: Math.max(...levels) }];
    });
    const bodies=cut.bands.filter(b=>b.ring.length>=3&&b.top>b.bottom).map(b=>({
      part:b, bottom:b.bottom, top:b.top,
      ring:b.ring.map(([x,y]):[number,number]=>[snap(x),snap(y)])
    }));
    const intactHeights = bodies.map(b => Math.min(b.top, cut.partHeight(b.part, true)));
    const fixed=[...new Set([0,...lowHeights,...intactHeights,...bodies.flatMap(b=>[b.bottom,b.top]),
      ...jambs.flatMap(({ surface }) => surface.points.map(({ z }) => z))])];
    // Coincident cuts, including opposing motions at their midpoint, must
    // share one level at GPU precision. Retain the authored heights for jambs.
    const authored=new Map(fixed.map(h=>[Math.fround(h),h]));
    const cutLevel = (height: number) => {
      const rounded = Math.fround(height);
      return authored.get(rounded) ?? rounded;
    };
    const footprints=new Map<string,Polygon[]>(), caps=new Map<string,readonly Polygon[]>();
    const bandsAt = (heights: readonly number[]) => {
      // Each distinct floor plan slice needs one planar union. Several
      // slices usually survive a change of height order unchanged.
      const limits=[...new Set([0,...bodies.flatMap((b,i)=>heights[i]>b.bottom+1e-6?[b.bottom,heights[i]]:[])])].sort((a,b)=>a-b);
      return limits.slice(1).map((high,i)=>{
        const low=limits[i];
        const ids=bodies.flatMap((b,j)=>b.bottom<=low&&heights[j]>=high?[j]:[]);
        const id=ids.join(',');
        let polygons=footprints.get(id);
        if(!polygons){
          const rings=ids.map(j=>[bodies[j].ring]);
          try{ polygons=rings.length?union(rings):[]; }
          catch{ polygons=rings; } // Preserve usable pieces of a malformed import.
          if(footprints.size>=64)footprints.clear();
          footprints.set(id,polygons);
        }
        return {id,low,high,polygons};
      });
    };
    let intactSides: ReturnType<typeof plan3dWallSideFaces> | undefined;
    let topology='', move:((levels:number[])=>void)[]=[];
    const settle=(done:boolean)=>{
      if(done||!this.cutMoving)this.transparencyDirty=true;
      this.cutMoving=!done;
    };
    cut.onPose=done=>{
      const heights = bodies.map(b => cutLevel(Math.min(b.top, cut.partHeight(b.part))));
      // A jamb can mask masonry owned by a different, still-standing wall.
      // Its visible height must track the opening's host even when no band
      // ends at that height. Reuse the same vertical ranks during animation.
      const jambHeights = jambs.map(({ surface, bottom, top }) =>
        cutLevel(Math.max(bottom, Math.min(top, cut.openingCutHeight(surface.id)))));
      const sampled = [...fixed,...heights,...jambHeights];
      const levels=[...new Set(sampled)].sort((a,b)=>a-b);
      const index=new Map(levels.map((h,i)=>[h,i]));
      const key=sampled.map(h=>index.get(h)).join(',');
      if(key===topology){
        for(const update of move)update(levels);
        settle(done);
        return;
      }

      const bands = bandsAt(heights);
      const shortened = heights.some((height, i) => height < intactHeights[i]);
      if (shortened) intactSides ??= plan3dWallSideFaces(bandsAt(intactHeights));
      const shell={bands,joined:true,varied:true};
      const exposed=bands.map((band,i)=>{
        const next=bands[i+1];
        if(!next?.polygons.length||!band.polygons.length)return band;
        const id=band.id+'|'+next.id;
        let polygons=caps.get(id);
        if(!polygons){
          polygons=plan3dWallCaps([band,next],true).find(cap=>cap.high===band.high)?.polygons??[];
          if(caps.size>=64)caps.clear();
          caps.set(id,polygons);
        }
        return {...band,polygons};
      });
      const clipSurfaces = jambs.flatMap(({ surface, bottom, top }, i) => {
        const height = jambHeights[i];
        if (height <= bottom) return [];
        if (height >= top) return [surface];
        return [{ ...surface, points: surface.points.map(({ point, z }) => ({ point, z: Math.min(z,height) })) }];
      });
      const objects=[
        ...this.wallMeshes([],shell,cut.source.full,clipSurfaces,top,{...side,front:side.opacity<1},lowHeights,exposed,undefined,shortened ? intactSides : undefined),
        ...wallInk(shell,top,side,this.wells,exposed)
      ];
      this.replace(this.joinedCut,objects);
      topology=key;

      // All planes stay horizontal or vertical while the order is stable.
      // Move only their changing vertices, sharing heights with the edge ink.
      const moving=new Map(levels.map((h,i)=>[Math.fround(h),i]));
      for(const h of fixed)moving.delete(Math.fround(h));
      move=[];
      for(const {geometry} of objects){
        const position=geometry.getAttribute('position');
        const vertices:number[]=[],ranks:number[]=[];
        for(let i=0;i<position.count;i++){
          const rank=moving.get(position.getY(i));
          if(rank!==undefined){vertices.push(i);ranks.push(rank);}
        }
        if(!vertices.length)continue;
        move.push(values=>{
          for(let i=0;i<vertices.length;i++)position.setY(vertices[i],values[ranks[i]]);
          position.needsUpdate=true;
          geometry.userData.updateFinishUv?.(vertices);
          geometry.boundingBox=null;
          geometry.boundingSphere=null;
        });
      }
      settle(done);
    };
  }

  private shadowGateMeshes() {
    this.replace(this.shadowGates,this.cut?[...this.liftingGates].flatMap(([id,g])=>
      this.openingMeshes(g.lift.surfacesAt(g.shown??g.lift.amount),g.palette,g.top,g.side, { id, finishPose: g.finishPose })):[]);
  }

  tickCut(t:number) {
    if(!this.cut?.active)return false;
    const active=this.cut.tick(t);
    for(const steps of this.gateSteps.values())for(const step of steps)step();
    return active;
  }

  private updateShadowGeometry(): void {
    const groups = [...(this.cut?[this.shadowBody,this.shadowPanels,this.shadowGates]:[this.structure,this.openings,this.gateLifts]),this.furniture,this.stairs,this.labModels.group,this.labModels.stockShadowCasters];
    this.light.shadows.setGeometry(groups);
    this.light.ledShadows.setGeometry([...groups,this.ledStairCasters], this.structure.children[0] as Mesh | undefined);
  }

  present(input: Plan3dWorldInput, time = 0, animateGates = false): void {
    // Visible worlds are committed synchronously, with no intermediate paints.
    for (const _stage of this.assemble(input, time, animateGates, false)) { /* drain */ }
  }

  private assembling = false;
  private refreshFinishes = false;

  *assembleHidden(input: Plan3dWorldInput, time = 0, animateGates = false): Generator<void> {
    this.assembling = true;
    try {
      do {
        this.refreshFinishes = false;
        yield* this.assemble(input, time, animateGates, true);
        if (this.refreshFinishes) { this.structureKey = []; yield; }
      } while (this.refreshFinishes);
    } finally { this.assembling = false; }
  }

  private *assemble(input: Plan3dWorldInput, time: number, animateGates: boolean, split: boolean): Generator<void> {
    const { physical, display, panels, furniture, contrastColors, visualScale, decorWidth, decorHeight } = input;
    const basis = CANONICAL_VIEW_BASIS;
    const sectionHeight = physical.wallHeight ?? sceneWallSectionHeight(basis);
    if (!this.paintPick && input.paintPick) this.light.reflections.invalidate();
    this.paintPick = input.paintPick === true;
    if (!this.snapshot) this.light.reflections.configure(input.rooms, physical.floor, sectionHeight, physical.openings);
    this.updateArchitectureFinishes(input, sectionHeight);
    if (this.roofWindows.present(input.roofWindows ?? [], sectionHeight, display.color)) this.light.reflections.mark();
    const paper = contrastColors?.paper ?? input.paper;
    // The mask feather uses authored visual units, while light travel,
    // receiver UVs and heights use centimetres projected to the scene.
    const authoredScale = 5 * basis.canonicalToScene;
    this.light.setUnitsPerCm(authoredScale, basis.sceneUnitsPerCm);
    this.light.setSky(input.sky);
    this.pointShadowIds = input.pointShadowIds;
    this.light.set(input.lights, physical.openings, this.pointShadowIds);
    const outlines = (input.stairs ?? []).filter(({ volume }) => volume.descending).map(({ volume }) => volume.opening ?? volume.footprint);
    if (!same(this.wells.outlines, outlines)) {
      this.wells = new StairWells(outlines);
      if (input.backdrop) this.backdropKey = undefined;
    }
    if (split) yield;
    const previousModels = this.labModels.shadowKey;
    const models = input.modelShapes ?? [];
    const spirals = (input.stairs ?? []).filter(({ catalog, volume }) => catalog && volume.descending);
    const placements = !spirals.length ? models : models.map(shape => {
      const stair = spirals.find(item => shape.id === 'stair:' + item.id);
      if (!stair || !('stock' in shape)) return shape;
      const tread = this.wells.floorColor(stair.volume.footprint, input.rooms, paper);
      return { ...shape, stock: { ...(shape as StockFurnitureModel).stock, spiralFloor: tread } };
    });
    this.labModels.present(placements, decorWidth, decorHeight, RENDER_UNITS_PER_CM,
      input.modelAssets, input.modelAssetRevision, contrastColors?.ink, this.paintPick);
    if (this.labModels.shadowKey !== previousModels) {
      this.registerModels();
      this.light.reflections.mark();
    }
    this.labModels.setAlerts(new Map(Object.entries(input.lampAlerts ?? {})), !!input.lampStill);
    if (split) yield;
    this.updateBackdrop(input.backdrop);
    this.updateFloorInk(input.floorInk);
    this.updateWallBase(input.wallBase, display);
    const rooms = contrastColors ? [] : outlines.length
      ? input.rooms.map(room => ({ ...room, geometry: this.wells.cut(room.geometry) })) : input.rooms;
    this.updateRoomFinishes(rooms);
    if (split) yield;
    this.updateRooms(rooms);
    this.updateRibbons(input.ribbons ?? [], sectionHeight);
    const opacity = 1 - (display.wallTransparency3d ?? 0) / 100;
    const legacy = display.legacyWallAppearance;
    const top: Paint = { color: legacy
      ? legacy.transparent ? display.color : isoWallMaterial(display.color, display.wallFill.c, display.opacity).topHi
      : resolveFinish(this.architecturalFinishes?.wallCut)?.color ?? '#a2a8ae',
    opacity: legacy ? legacy.transparent ? display.opacity : 1 : opacity };
    const side: Paint = { color: legacy
      ? legacy.transparent ? display.wallFill.c : colorString(new Color('#fff').lerp(new Color(display.wallFill.c), display.wallFill.a))
      : '#ffffff',
    opacity: legacy ? legacy.transparent ? display.wallFill.a : 1 : opacity, lit: true, shadeSides: true, grain: 'wall' };
    if (contrastColors) {
      // CSS forced colours cannot recolour WebGL pixels. Use the resolved
      // system ink and paper, including a light edge on a dark wall (or the
      // reverse) rather than relying on near-identical custom pigments.
      Object.assign(top, { color: contrastColors.ink, opacity: 1 });
      Object.assign(side, { color: contrastColors.ink, opacity: 1, lit: false });
    }
    const tints = input.openingTints ?? [];
    const tintKey = tints.length ? JSON.stringify(tints) : '';
    const palette = new Map(tints.map(([id, color]) => [id, isoOpeningMaterialVars(color.c, color.a)] as const));
    const mode = foregroundCutMode(physical, input.cameraCut);
    const styleKey = [mode, authoredScale, top.color, side.color, top.opacity, side.opacity, display.hideOpenings,
      tintKey];
    const structureKey = [physical, this.wells, paper, !!contrastColors, this.paintPick, this.architecturalFinishes?.key, ...styleKey];
    const floor: Paint = { color: paper, opacity: 1, lit: true, floorPaint: true, grain: contrastColors ? undefined : 'floor' };
    this.updateStairs(input.stairs ?? [], authoredScale, contrastColors ? [] : input.rooms, floor, side);
    this.groundShadow(input, sectionHeight);
    if (!same(this.structureKey, structureKey)) {
      const wallHeight = sectionHeight;
      const base = this.wells.cut(physical.floor);
      const walls = polygons(physical.walls);
      const authoredMasonry = new Set(physical.openingSurfaces.filter(surface =>
        surface.kind === 'window-apron-top' || surface.kind === 'opening-lintel-top').map(surface => surface.id));
      const footprints = physical.wallHeightFootprints?.map(footprint => ({ ...footprint, polygons: polygons(footprint.geometry) }));
      const lowWallHeights = new Set(footprints?.map(({ height }) => height).filter(height => height < wallHeight));
      const shell = plan3dWallShell(walls, physical.openings.filter(opening => authoredMasonry.has(opening.id)), wallHeight, footprints);
      // Use the masonry at the floor, not the uncut footprints at a
      // threshold or a gate. The undercoat must not colour the doorway.
      this.stairRimMasonry = shell.bands.find(band => band.low === 0)?.polygons ?? [];
      const surfaces = plan3dOpeningSurfaces(shell.bands, physical.openingSurfaces.filter(surface =>
        !(shell.joined && (surface.kind === 'window-apron-side' || surface.kind === 'opening-lintel-side'
          || (shell.varied ? surface.kind === 'window-apron-top' || surface.kind === 'opening-lintel-top'
            : surface.material === 'wall-top' && surface.points?.every(({ z }) => Math.abs(z-wallHeight)<1e-8))))
        && (!display.hideOpenings || surface.material === 'wall-top'
          || surface.material === 'wall-side' || surface.material === 'reveal')));
      const isDoorFrame=(s:typeof surfaces[number])=>mode && s.type==='door' && s.kind==='door-frame';
      this.paintGeometry = this.paintPick ? {
        caps: plan3dWallCaps(shell.bands, shell.varied).flatMap(cap => cap.polygons.map(wall => horizontal(wall, cap.high))),
        sides: plan3dCladWallSides(shell.bands, surfaces).map(side => [side]),
      } : undefined;
      if (split) yield;
      const masonry = this.wallMeshes(walls, shell, wallHeight, surfaces, top, { ...side, front: side.opacity < 1 },
        lowWallHeights, undefined, { physical, hidden: display.hideOpenings });
      const meshes = [
        this.mesh(planFaceMesh(base.map(polygon => horizontal(polygon, 0))), [floor]),
        ...masonry,
        ...this.openingMeshes(mode?surfaces.filter(s=>!isDoorFrame(s)):surfaces, palette, top, side),
      ];
      if (this.paintPick) {
        meshes[0].userData.paintPick = { kind: 'floor' };
        for (const mesh of masonry) mesh.userData.paintPick = { kind: 'wall' };
      }
      // The floor receives light; it cannot occlude an above-floor source.
      meshes[0].userData.hpLightTransparent = true;
      // Preserve floor-before-walls order even if switching opacity replaces its material.
      meshes[0].renderOrder = -1;
      const edges:LineSegments[]=[];
      this.cut=mode && physical.cutaway ? new ForegroundCut(physical.cutaway,physical.openings,mode) : undefined;
      this.cutMoving=false;
      this.gateSteps.clear();
      this.replace(this.joinedCut,[]);
      if(this.cut){
        const cut=this.cut;
        cut.onDoorShadowChange=()=>this.updateShadowGeometry();
        const frames=physical.openings.filter(b=>b.type==='door').flatMap(b=>cut.bindDoorShadow(b.id,
          this.openingMeshes(surfaces.filter(s=>s.id===b.id&&isDoorFrame(s)),palette,top,side)));
        this.replace(this.shadowBody,[...meshes.slice(1),...frames]);
        this.joinCut(cut,surfaces,top,side,lowWallHeights);
        const detail=physical.openings.flatMap(b=>cut.bindOpening(b.id,this.openingMeshes(surfaces.filter(s=>
          s.id===b.id && !['window-apron-side','window-apron-top','opening-lintel-side','opening-lintel-top'].includes(s.kind)),palette,top,side)));
        this.replace(this.structure,[meshes[0],...detail]);
      }else{
        this.replace(this.shadowBody,[]);
        this.replace(this.structure,meshes);
        edges.push(...wallInk(shell, top, side, this.wells), ...revealInk(surfaces, side));
      }
      this.openingKey=[];
      for(const gate of this.liftingGates.values())gate.shown=undefined;
      if (contrastColors) for (const edge of edges) {
        const material = edge.material as LineBasicMaterial;
        material.color.set(paper); material.opacity = 1;
      }
      this.replace(this.architecture, edges);
      this.structureKey = structureKey;
    }
    if (split) yield;
    this.updateFloor(this.structure.children[0] as Mesh, this.wells.cut(physical.floor), floor, contrastColors ? [] : input.rooms);
    this.updateStairRimBacking(input.stairs ?? [], physical.floor, this.stairRimMasonry, floor, side,
      contrastColors ? [] : input.rooms);

    if (split) yield;
    const staticPanels = this.liftingGates.size || panels.some(panel => panel.lift)
      ? panels.filter(panel => !panel.lift) : panels;
    const panelKey = (panel: IsoOpeningPanel) => JSON.stringify(
      [panel.id, panel.type, panel.leaf, panel.surfaces.map(surface => [surface.kind, surface.material, surface.points])]);
    const staticKeys = staticPanels.map(panelKey);
    const openingKey = [physical, ...styleKey, ...staticKeys];
    if (!this.snapshot && !this.paintPick) {
      // The visible cut can rebuild an opening's meshes as the camera turns.
      // Only changes to the underlying room contents invalidate its capture.
      this.light.reflections.sceneChanged([sectionHeight, physical.walls, physical.wallHeightFootprints,
        physical.floor, physical.openings, this.wells.outlines, paper, top.color, side.color, top.opacity, side.opacity,
        display.hideOpenings, tintKey,
        this.architecturalFinishes?.key, input.modelAssetRevision], staticPanels === panels ? staticKeys : panels.map(panelKey));
    }
    if (!same(this.openingKey, openingKey)) {
      const cut=this.cut;
      const shown=display.hideOpenings ? [] : staticPanels;
      const panelsFor = (items: readonly IsoOpeningPanel[]) => {
        if (!palette.size && !this.paintPick && !this.architecturalFinishes?.openings?.size)
          return this.openingMeshes(items.flatMap(panel => panel.surfaces), palette, top, side);
        const plain: IsoOpeningSurface[] = [], coated: Mesh[] = [];
        for (const panel of items) {
          if (this.paintPick || palette.has(panel.id) || this.architecturalFinishes?.openings?.has(panel.id))
            coated.push(...this.openingMeshes(panel.surfaces, palette, top, side, panel));
          else plain.push(...panel.surfaces);
        }
        return [...this.openingMeshes(plain, palette, top, side), ...coated];
      };
      if(cut){
        cut.panels=[];
        const isDoor=(p:IsoOpeningPanel)=>p.type==='door'||physical.openings.find(b=>b.id===p.id)?.sections?.[p.leaf]?.doorSection;
        const permanent=panelsFor(shown.filter(p=>!isDoor(p)));
        const doors=shown.filter(isDoor).flatMap(p=>cut.bindDoorShadow(p.id,panelsFor([p]),cut.panels));
        this.replace(this.shadowPanels,[...permanent,...doors]);
        this.replace(this.openings,shown.flatMap(p=>cut.bindOpening(p.id,panelsFor([p]),cut.panels,true)));
      }else{
        this.replace(this.shadowPanels,[]);
        this.replace(this.openings,panelsFor(shown));
      }
      this.openingKey = openingKey;
    }
    if (split) yield;
    this.furnitureLoading = furniture.some(item => !item.fallback)
      && (input.furnitureVolumeState ?? FURNITURE_VOLUME_RUNTIME.state()) === 'pending';
    const furnitureKey = [decorWidth, decorHeight, visualScale, input.furnitureVolumeState,
      ...furniture.flatMap(item => [item.record, item.cabinet, item.liftCm, item.color, item.opacity,
        item.fallback?.parts, furnitureParts(item.shape.symbol), item.shape.workstation ? furnitureParts('computer') : null])];
    if (!same(this.furnitureKey, furnitureKey)) {
      this.replace(this.furniture, furniture.flatMap(item => {
        const meshes = this.furnitureMeshes(item, decorWidth, decorHeight, visualScale);
        for (const mesh of meshes) mesh.userData.paintPick = { kind: 'object', id: item.record.id };
        return meshes;
      }));
      this.furnitureKey = furnitureKey;
      this.light.reflections.mark();
    }
    this.presentPaintOutline(input, rooms, sectionHeight);
    const coatingMaterials = this.architecturalFinishes?.materials;
    if (coatingMaterials) {
      const active = new Set<Material>();
      for (const node of [this.structure, this.openings, this.joinedCut, this.shadowBody, this.shadowPanels, this.shadowGates, this.gateLifts]) {
        node.traverse(object => {
          if (!(object instanceof Mesh)) return;
          const values = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of values) if (coatingMaterials.owns(material)) active.add(material);
        });
      }
      coatingMaterials.retain(active);
    }
    this.prepareGateLifts(display.hideOpenings ? [] : panels, palette, top, side, time, animateGates);
    if(!this.liftingGates.size||!this.cut)this.replace(this.shadowGates,[]);
    this.updateShadowGeometry();
    const enabled = ((top.opacity > 0 && top.opacity < 1) || (side.opacity > 0 && side.opacity < 1))
      && Array.isArray(physical.walls) && physical.walls.length > 0
      && (this.furniture.children.length > 0 || this.modelGlass.length > 0);
    if (enabled !== this.transparencyEnabled) {
      this.transparencyEnabled = enabled;
      this.transparencyDirty = true;
    }
  }

  private syncTransparency(): void {
    if (!this.transparencyDirty) return;
    this.transparencyDirty = false;
    if (!this.transparencyEnabled || this.cutMoving) {
      this.transparency.clear();
      const blended = (object: Object3D): object is Mesh<BufferGeometry, MeshBasicMaterial> =>
        object instanceof Mesh && object.material instanceof MeshBasicMaterial && object.material.transparent;
      this.furnitureBatches.setSources(this.furniture.children.filter(blended), this.markerGlass.children.filter(blended));
      return;
    }
    this.furnitureBatches.clear();
    const transparentMeshes = (groups: Group[]) => groups.flatMap(group => group.children.filter(
      (object): object is Mesh<BufferGeometry, MeshBasicMaterial> => object instanceof Mesh && object.visible && object.renderOrder === 0
        && object.material instanceof MeshBasicMaterial && object.material.transparent && object.material.visible
        && !object.material.map && !object.material.alphaMap,
    ));
    // A cut edits its meshes in place, so identical sources are not a cache hit.
    if (this.cut) this.transparency.clear();
    const shell = transparentMeshes([...(this.cut ? [this.joinedCut] : []), this.structure, this.openings]);
    // These are physical surfaces at the same priority as the masonry.
    // Floor paint/shadows and explicit late edge ink have their own strata.
    const content = [...transparentMeshes([this.furniture, this.stairs, this.markerGlass, this.ribbons]), ...this.modelGlass];
    const blended = this.transparency.setSources([...shell, ...content], shell.length);
    if (blended && !blended.parent) this.scene.add(blended);
  }

  dispose(): void {
    this.replace(this.ledStairCasters,[]);
    this.renderedBy = undefined;
    this.furnitureBatches.dispose();
    this.transparency.clear();
    this.presentRoomHover(undefined, 1, 0);
    this.replace(this.structure, []);
    this.replace(this.joinedCut,[]);
    this.replace(this.shadowBody,[]);this.replace(this.shadowPanels,[]);this.replace(this.shadowGates,[]);
    this.cut=undefined;this.gateSteps.clear();
    this.replace(this.exposedFloor, []);
    this.replace(this.stairRimBacking, []);
    this.floorKey = [];
    this.replace(this.architecture, []);
    this.replace(this.ground, []);
    this.groundTexture?.dispose();
    this.replace(this.contacts, []);
    this.contactTexture?.dispose();
    this.replace(this.openings, []);
    for (const gate of this.liftingGates.values()) this.replace(gate.group, []);
    this.liftingGates.clear();
    this.gateLifts.clear();
    this.roofWindows.dispose();
    lightFields.delete(this.scene);
    modelFallbacks.delete(this.scene);
    this.labModels.dispose();
    this.modelGlass = [];
    this.replace(this.furniture, []);
    this.replace(this.stairs, []);
    this.updateRibbons([], 0);
    this.floorFinishDisposed = true;
    this.finishInput = undefined;
    this.architecturalFinishes?.materials.dispose();
    this.architecturalFinishes?.outline.dispose();
    this.floorFinishRooms = [];
    this.floorFinishes?.dispose();
    this.updateRooms([]);
    this.updateBackdrop(undefined);
    this.updateFloorInk(undefined);
    this.replace(this.wallBase, []);
    for (const { texture } of this.wallBasePaints) texture.dispose();
    this.wallBasePaints.length = 0;
    this.markers.dispose();
    this.presentOutlines([], 0);
    this.light.dispose();
  }
}
