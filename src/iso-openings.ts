import {
  ISO_CAMERA, ISO_WALL_HEIGHT, projectPlanPoint, isoRotationBasis, isoCameraDepth,
  type IsoCamera, type PlanPoint, type ScenePoint,
} from './iso-projection';
import { openingLeafOriginOffset } from './opening-symbol-placement';
import type { OpeningFeatures } from './types';
import { windowLeafLayout } from './window-leaf-layout';
import { openingSlideDirection, windowOpeningFeatures } from './opening-features';

export type IsoOpeningType = 'door' | 'window' | 'gate' | 'passage';

export interface IsoOpeningFace {
  ox: number;
  oy: number;
  /** Physical thickness metadata from the resolved host, in centimetres. */
  cm?: number;
  side: -1 | 1;
}

export interface IsoOpeningInput {
  height_cm?: number; sill_height_cm?: number;
  id: string;
  sourceIndex: number;
  type: IsoOpeningType;
  x: number;
  y: number;
  angle: number;
  length: number;
  flipH: boolean;
  flipV: boolean;
  face: IsoOpeningFace;
  swingDepth?: number;
  handleSides?: readonly [boolean, boolean];
  opening_features?: OpeningFeatures;
  /** Physical 20cm converted with this space's grid, not a visual constant. */
  topShift?: number;
}

export interface IsoOpeningLeafBasis {
  leaf: number;
  fixed?: boolean;
  /** Side of the blind along the local pane normal when there is no hinge turn. */
  fixedShadeSide?: number;
  door?: boolean;
  opaque?: boolean;
  hinge: PlanPoint;
  closedVector: PlanPoint;
  quarterVector: PlanPoint;
  turnDeg: number;
  bottom: number;
  top: number;
  translation?: PlanPoint;
  lifts?: boolean;
  /** Local detailed view only; the ordinary dev/Flat contract stays intact. */
  detailedTurnDeg?: number;
  tiltSash?: { readonly outward: PlanPoint; readonly turnDeg: number };
}

export interface IsoOpeningAxisBasis {
  center: PlanPoint;
  tangent: PlanPoint;
  normal: PlanPoint;
  start: PlanPoint;
  end: PlanPoint;
}

export interface IsoOpeningFaceBasis {
  side: -1 | 1;
  cm: number;
  /** Full physical wall depth in plan-render units. */
  depth: number;
  /** Centreline-to-selected-face vector returned by the canonical host resolver. */
  offset: PlanPoint;
  selectedStart: PlanPoint;
  selectedEnd: PlanPoint;
  oppositeStart: PlanPoint;
  oppositeEnd: PlanPoint;
}

export interface IsoOpeningRevealBasis {
  jamb: 0 | 1;
  center: PlanPoint;
  selected: PlanPoint;
  opposite: PlanPoint;
}

/**
 * Versioned authority for every fixed Stage 4 opening dimension. It is part of
 * the structural fingerprint, so a policy change cannot reuse stale cached
 * opening volumes from an older algorithm.
 */
export interface IsoOpeningGeometryPolicy {
  revision: number;
  leafThicknessRatio: number;
  frameThicknessRatio: number;
  doorTurnDeg: number;
  windowTurnDeg: number;
  gateTurnDeg: number;
  detailedGateTurnDeg: number;
  detailedTopWindowTurnDeg: number;
  gateTopRatio: number;
  windowFrameBottomRatio: number;
  windowFrameTopRatio: number;
  windowSashBottomRatio: number;
  windowSashTopRatio: number;
  windowGlassBottomRatio: number;
  windowGlassTopRatio: number;
  doorTopRatio: number;
}

export const ISO_OPENING_GEOMETRY_POLICY: Readonly<IsoOpeningGeometryPolicy> = Object.freeze({
  revision: 4,
  leafThicknessRatio: 0.04,
  frameThicknessRatio: 0.05,
  doorTurnDeg: 50,
  windowTurnDeg: 65,
  gateTurnDeg: 10,
  detailedGateTurnDeg: 90,
  detailedTopWindowTurnDeg: 30,
  gateTopRatio: 0.88,
  windowFrameBottomRatio: 0.38,
  windowFrameTopRatio: 1,
  windowSashBottomRatio: 0.40,
  windowSashTopRatio: 0.98,
  windowGlassBottomRatio: 0.45,
  windowGlassTopRatio: 0.93,
  doorTopRatio: 0.92,
});

export const ISO_OPENING_LEAF_THICKNESS_RATIO =
  ISO_OPENING_GEOMETRY_POLICY.leafThicknessRatio;
export const ISO_OPENING_FRAME_THICKNESS_RATIO =
  ISO_OPENING_GEOMETRY_POLICY.frameThicknessRatio;

export interface IsoWindowProfile {
  handleSides: readonly [boolean, boolean];
  frameBottom: number;
  frameTop: number;
  sashBottom: number;
  sashTop: number;
  glassBottom: number;
  glassTop: number;
  member: number;
}

/** Immutable jamb/axis topology stored in the structural Iso LRU. */
export interface IsoOpeningBasis {
  id: string;
  sourceIndex: number;
  type: IsoOpeningType;
  wallHeight: number;
  /** Clear head height for door/passages; kept in the immutable physical basis. */
  apertureTop: number;
  hiddenByCut?: boolean;
  actualTop?: number;
  leafThickness: number;
  frameThickness: number;
  windowProfile: IsoWindowProfile | null;
  axis: IsoOpeningAxisBasis;
  face: IsoOpeningFaceBasis;
  reveals: readonly IsoOpeningRevealBasis[];
  leaves: readonly IsoOpeningLeafBasis[];
  sections?: readonly IsoOpeningSectionBasis[];
}

export interface IsoOpeningSectionBasis extends IsoOpeningBasis {
  /** Exact fractions of the parent aperture produced by the shared width solver. */
  interval: readonly [start: number, end: number];
  doorSection: boolean;
}

export function isoOpeningSectionApertures(basis: IsoOpeningBasis) {
  return basis.sections?.flatMap(section => section.hiddenByCut ? [] : [{
    start: section.interval[0], end: section.interval[1],
    bottom: section.windowProfile?.glassBottom ?? 0, top: section.apertureTop,
  }]);
}

export type IsoOpeningSurfaceKind =
  | 'jamb-reveal'
  | 'leaf-front'
  | 'leaf-back'
  | 'leaf-edge'
  | 'leaf-top'
  | 'window-insert'
  | 'window-sash-side'
  | 'window-sash-bottom'
  | 'window-sash-top'
  | 'window-glass'
  | 'window-glass-covered'
  | 'window-glass-top'
  | 'window-frame-side'
  | 'window-frame-top'
  | 'window-mullion'
  | 'window-handle'
  | 'window-blind'
  | 'window-blind-hem'
  | 'window-sill'
  | 'window-sill-side'
  | 'window-apron-side'
  | 'window-apron-top'
  | 'opening-lintel-side'
  | 'opening-lintel-top'
  | 'opening-lintel-underside'
  | 'door-frame'
  | 'door-stile'
  | 'door-rail'
  | 'door-glass'
  | 'door-handle'
  | 'door-hinge'
  | 'gate-rail';

export type IsoOpeningMaterial =
  | 'reveal'
  | 'matte-leaf'
  | 'light-window'
  | 'glass-side'
  | 'glass-over-fabric'
  | 'glass-top'
  | 'light-frame'
  | 'blind-fabric'
  | 'blind-hem'
  | 'light-sill'
  | 'wall-side'
  | 'wall-top'
  | 'hardware'
  | 'gate-panel'
  | 'gate-metal';

export interface IsoOpeningSurface {
  kind: IsoOpeningSurfaceKind;
  material: IsoOpeningMaterial;
  d: string;
  /** Camera depth of the face centre along the projector, used for local occlusion. */
  cameraDepth: number;
  /** Render-only vertices for exact visibility; never written to the plan. */
  points?: readonly IsoSpatialPoint[];
  depth: number;
  jamb?: 0 | 1;
  edge?: 'hinge' | 'tip';
  /** Host-interior or back-facing surface retained by the opaque renderer. */
  hiddenInTranslucentMasonry?: boolean;
  /** Camera-independent side policy for translucent world-space masonry. */
  masonrySide?: 'outward' | 'reverse' | 'join';
}

export interface IsoOpeningPanel {
  id: string;
  sourceIndex: number;
  type: IsoOpeningType;
  leaf: number;
  d: string;
  shadowD: string;
  depth: number;
  material: 'matte-leaf' | 'light-window' | 'glass-side';
  thickness: number;
  finishPose?: { front: 'leaf_a' | 'leaf_b'; hinge: PlanPoint; tangent: PlanPoint;
    length: number; bottom: number; top: number };
  /** Stage 4 prism/frame faces. The legacy d remains the centre face for compatibility. */
  surfaces: readonly IsoOpeningSurface[];
  lift?: {
    readonly amount: number;
    readonly surfacesAt: (amount: number) => readonly IsoOpeningSurface[];
  };
}

export interface IsoOpeningBounds { x: number; y: number; w: number; h: number; }

const finite = (values: readonly number[]): boolean => values.every(Number.isFinite);

function frozenPoint(x: number, y: number): PlanPoint {
  return Object.freeze([
    Object.is(x, -0) ? 0 : x,
    Object.is(y, -0) ? 0 : y,
  ]) as PlanPoint;
}

function add(a: PlanPoint, b: PlanPoint): PlanPoint {
  return [a[0] + b[0], a[1] + b[1]];
}

function subtract(a: PlanPoint, b: PlanPoint): PlanPoint {
  return [a[0] - b[0], a[1] - b[1]];
}

function scaled(a: PlanPoint, factor: number): PlanPoint {
  return [a[0] * factor, a[1] * factor];
}

function transformVector(
  point: PlanPoint, angleDeg: number, sx: number, sy: number,
): PlanPoint {
  const x = point[0] * sx, y = point[1] * sy;
  const angle = angleDeg * Math.PI / 180;
  return [x * Math.cos(angle) - y * Math.sin(angle),
    x * Math.sin(angle) + y * Math.cos(angle)];
}

function leafBasis(
  input: IsoOpeningInput,
  leaf: number,
  localHinge: PlanPoint,
  localVector: PlanPoint,
  turnDeg: number,
  bottom: number,
  top: number,
  swingDepth?: number,
): IsoOpeningLeafBasis {
  const sx = input.flipH ? -1 : 1;
  // Gate flip_v is represented by its resolved face.side/turnDeg. Mirroring
  // the structural basis as well would cancel that direction on shared and
  // partition hosts, just like a nested scaleY in the flat renderer.
  const sy = input.type === 'gate' ? 1 : input.flipV ? -1 : 1;
  const offset = openingLeafOriginOffset(input.type, input.face, 'iso-volume');
  const translation = swingDepth === undefined ? [offset.ox, offset.oy]
    : transformVector([0, swingDepth], input.angle, 1, 1);
  const origin: PlanPoint = [input.x + translation[0], input.y + translation[1]];
  const hinge = add(origin, transformVector(localHinge, input.angle, sx, sy));
  const closedVector = transformVector(localVector, input.angle, sx, sy);
  const quarterVector = transformVector(
    [-localVector[1], localVector[0]], input.angle, sx, sy,
  );
  return { leaf, hinge, closedVector, quarterVector, turnDeg, bottom, top };
}

/**
 * Build only stable opening topology. The transform is algebraically the same
 * as the floor symbol's translate/rotate/flip nesting, including the gate's
 * 0..10 degree exterior-face convention.
 */
export function buildIsoOpeningBasis(
  input: IsoOpeningInput,
  wallHeight = ISO_WALL_HEIGHT,
  policy: Readonly<IsoOpeningGeometryPolicy> = ISO_OPENING_GEOMETRY_POLICY,
  profileReferenceHeight = wallHeight,
): IsoOpeningBasis {
  return buildBasis(input, wallHeight, policy, profileReferenceHeight, true);
}

function buildBasis(
  input: IsoOpeningInput, wallHeight: number, policy: Readonly<IsoOpeningGeometryPolicy>,
  profileReferenceHeight: number, splitSections: boolean, commonTop?: number,
): IsoOpeningBasis {
  const faceCm = input.face.cm ?? 0;
  if (!finite([
    input.x, input.y, input.angle, input.length,
    input.face.ox, input.face.oy, faceCm, wallHeight, profileReferenceHeight, input.swingDepth ?? 0,
  ]) || !(input.length > 0) || !(wallHeight > 0) || !(profileReferenceHeight > 0)
      || (input.face.side !== -1 && input.face.side !== 1) || faceCm < 0) {
    throw new Error('invalid isometric opening input');
  }
  const unit=(input.topShift ?? 20)/20;
  const bottom=input.type==='window' ? (input.sill_height_cm ?? 53.2)*unit : 0;
  const heightCm = input.height_cm ?? (input.type === 'window' ? 86.8
    : input.type === 'door' ? 128.8 : undefined);
  const actualTop = commonTop ?? (heightCm === undefined ? wallHeight : bottom + heightCm * unit);
  // The cut and opening use different centimetre-to-plan conversions. Snap
  // rounding noise at their shared height before it creates a zero-height lintel.
  const atCut = Math.abs(actualTop - wallHeight)
    <= Number.EPSILON * 8 * Math.max(wallHeight, actualTop);
  const visibleTop = atCut ? wallHeight : Math.min(wallHeight, actualTop);
  const hiddenByCut=visibleTop<=bottom;
  const profileHeight=Math.max(.001,visibleTop-bottom);
  const half = input.length / 2;
  const angle = input.angle * Math.PI / 180;
  const tangent = frozenPoint(Math.cos(angle), Math.sin(angle));
  const normal = frozenPoint(-Math.sin(angle), Math.cos(angle));
  const center = frozenPoint(input.x, input.y);
  const start = frozenPoint(input.x - tangent[0] * half, input.y - tangent[1] * half);
  const end = frozenPoint(input.x + tangent[0] * half, input.y + tangent[1] * half);
  const offset = frozenPoint(input.face.ox, input.face.oy);
  const selectedStart = frozenPoint(start[0] + offset[0], start[1] + offset[1]);
  const selectedEnd = frozenPoint(end[0] + offset[0], end[1] + offset[1]);
  const oppositeStart = frozenPoint(start[0] - offset[0], start[1] - offset[1]);
  const oppositeEnd = frozenPoint(end[0] - offset[0], end[1] - offset[1]);
  const axis = Object.freeze({ center, tangent, normal, start, end });
  const face = Object.freeze({
    side: input.face.side,
    cm: faceCm,
    depth: Math.hypot(input.face.ox, input.face.oy) * 2,
    offset,
    selectedStart,
    selectedEnd,
    oppositeStart,
    oppositeEnd,
  });
  const reveals = input.type === 'passage' ? [] : [
    Object.freeze({
      jamb: 0 as const,
      center: start,
      selected: selectedStart,
      opposite: oppositeStart,
    }),
    Object.freeze({
      jamb: 1 as const,
      center: end,
      selected: selectedEnd,
      opposite: oppositeEnd,
    }),
  ];
  let leaves: IsoOpeningLeafBasis[];
  const features = input.opening_features;
  const explicitWindow = windowOpeningFeatures(input);
  const layout = explicitWindow && windowLeafLayout(explicitWindow.leaves, input.length / unit).sections;
  const motion = (input.type === 'door' || input.type === 'gate') && features?.version === 1 && !('leaves' in features) ? features : null;
  if (input.type === 'passage') {
    leaves = [];
  } else if (explicitWindow && layout) {
    const side = explicitWindow.side === 'negative' ? 1 : -1;
    const neutral = { ...input, flipH: false, flipV: false };
    // Keep the published v1 transform bit-for-bit: converting equal
    // fractions back to units can introduce roundoff at the last leaf.
    const equal = explicitWindow.version === 1 ? input.length / explicitWindow.leaves.length : null;
    leaves = explicitWindow.leaves.map((leaf, index) => {
      const section = layout[index], width = equal ?? (section.end - section.start) * input.length;
      const fromStart = equal === null ? section.start * input.length : index * equal;
      const end = leaf.hinge === 'end', top = leaf.hinge === 'top';
      const basis = leafBasis(neutral, index, [-half + fromStart + (end ? width : 0), 0],
        [end ? -width : width, 0], top ? 0 : (end ? 1 : -1) * side * policy.windowTurnDeg,
        wallHeight * policy.windowSashBottomRatio, wallHeight * policy.windowSashTopRatio);
      basis.fixed=leaf.hinge==='fixed'; basis.door=leaf.door; basis.opaque=leaf.door && leaf.opaque;
      if (basis.fixed) {
        basis.turnDeg = 0;
        // A fixed pane follows the window axis, so its local normal is the window normal.
        basis.fixedShadeSide = -side;
      }
      if (top) {
        basis.translation = transformVector([0, -side * (input.topShift ?? 20)], input.angle, 1, 1);
        basis.tiltSash = Object.freeze({
          outward: frozenPoint(normal[0] * -side, normal[1] * -side),
          turnDeg: policy.detailedTopWindowTurnDeg,
        });
      }
      return basis;
    });
  } else if (motion?.mechanism === 'slide') {
    const basis = leafBasis({ ...input, flipH: false, flipV: false }, 0,
      [-half, 0], [input.length, 0], 0, 0,
      wallHeight * (input.type === 'gate' ? policy.gateTopRatio : policy.doorTopRatio));
    const direction = openingSlideDirection(motion);
    if (input.type === 'gate' && direction === 'up') basis.lifts = true;
    else basis.translation = transformVector([input.length * (direction === 'end' ? 1 : -1), 0], input.angle, 1, 1);
    leaves = [basis];
  } else if (input.type === 'gate') {
    const turn = input.face.side * policy.gateTurnDeg;
    leaves = [
      leafBasis(input, 0, [-half, 0], [half, 0], turn, 0,
        wallHeight * policy.gateTopRatio),
      leafBasis(input, 1, [half, 0], [-half, 0], -turn, 0,
        wallHeight * policy.gateTopRatio),
    ].map((leaf,index)=>({...leaf,
      detailedTurnDeg: input.face.side * (index === 0 ? 1 : -1) * policy.detailedGateTurnDeg}));
  } else if (input.type === 'window') {
    leaves = [
      leafBasis(input, 0, [-half, 0], [half, 0], -policy.windowTurnDeg,
        wallHeight * policy.windowSashBottomRatio,
        wallHeight * policy.windowSashTopRatio),
      leafBasis(input, 1, [half, 0], [-half, 0], policy.windowTurnDeg,
        wallHeight * policy.windowSashBottomRatio,
        wallHeight * policy.windowSashTopRatio),
    ];
  } else {
    const depth = input.swingDepth ?? (input.flipV ? 1 : -1) * Math.hypot(input.face.ox, input.face.oy);
    leaves = [leafBasis(input, 0, [-half, 0], [input.length, 0], -policy.doorTurnDeg, 0,
      wallHeight * policy.doorTopRatio, depth)];
  }
  leaves = leaves.filter(leaf=>visibleTop>(leaf.door?0:bottom)).map(leaf=>({...leaf,
    bottom:input.type==='window'&&!leaf.door?bottom:0, top:visibleTop}));
  const windowProfile = input.type === 'window' ? Object.freeze({
    handleSides: Object.freeze([...(input.handleSides ?? [false,false])]) as readonly [boolean, boolean],
    frameBottom: Math.min(bottom,wallHeight),
    frameTop: visibleTop,
    sashBottom: Math.min(bottom,wallHeight),
    sashTop: visibleTop,
    glassBottom: Math.min(bottom,wallHeight),
    glassTop: visibleTop,
    member: profileReferenceHeight * policy.frameThicknessRatio,
  }) : null;
  const sections = splitSections && explicitWindow && layout && explicitWindow.leaves.some(
    leaf => leaf.door || leaf.width_cm !== undefined,
  ) ? Object.freeze(layout.map(({ start, end }, index): IsoOpeningSectionBasis => {
    const config = explicitWindow.leaves[index];
    const delta = (-.5 + (start + end) / 2) * input.length;
    const child = buildBasis({ ...input, x: input.x + tangent[0] * delta, y: input.y + tangent[1] * delta,
      length: (end - start) * input.length,
      sill_height_cm: config.door ? 0 : input.sill_height_cm,
      ...(config.door ? { handleSides: [true, true] as const } : {}),
      opening_features: { ...explicitWindow, leaves: [{ ...config, width_cm: undefined }] },
    }, wallHeight, policy, profileReferenceHeight, false, actualTop);
    return Object.freeze({ ...child, interval: Object.freeze([start, end] as const), doorSection: !!config.door,
      leaves: Object.freeze(child.leaves.map(leaf => Object.freeze({ ...leaf, leaf: index }))),
      reveals: Object.freeze(child.reveals.filter(reveal =>
        reveal.jamb === 0 ? index === 0 : index === explicitWindow.leaves.length - 1)),
    });
  })) : undefined;
  return Object.freeze({
    ...(sections?{sections}:{}),
    id: input.id,
    sourceIndex: input.sourceIndex,
    type: input.type,
    wallHeight,
    apertureTop: visibleTop, hiddenByCut: sections ? sections.every(s=>s.hiddenByCut) : hiddenByCut, actualTop,
    leafThickness: profileReferenceHeight * policy.leafThicknessRatio,
    frameThickness: Math.min(profileReferenceHeight * policy.frameThicknessRatio,profileHeight/4),
    windowProfile,
    axis,
    face,
    reveals: Object.freeze(reveals),
    leaves: sections ? Object.freeze(sections.flatMap(section => section.leaves)) : Object.freeze(leaves.map((leaf) => Object.freeze({
      ...leaf,
      hinge: frozenPoint(leaf.hinge[0], leaf.hinge[1]),
      closedVector: frozenPoint(leaf.closedVector[0], leaf.closedVector[1]),
      quarterVector: frozenPoint(leaf.quarterVector[0], leaf.quarterVector[1]),
    }))),
  });
}

const pointText = (point: ScenePoint): string =>
  `${Number(point[0].toFixed(4))} ${Number(point[1].toFixed(4))}`;

type IsoOpeningSurfaceMetadata = Pick<IsoOpeningSurface, 'jamb' | 'edge' | 'hiddenInTranslucentMasonry' | 'masonrySide'>;

export interface IsoSpatialPoint {
  point: PlanPoint;
  z: number;
}

function projectedSurface(
  kind: IsoOpeningSurfaceKind,
  material: IsoOpeningMaterial,
  points: readonly IsoSpatialPoint[],
  camera: IsoCamera,
  metadata: IsoOpeningSurfaceMetadata = {},
): IsoOpeningSurface {
  const projected = points.map((value) => projectPlanPoint(value.point, value.z, camera));
  const cameraDepth = points.reduce((sum, value) => sum
    + isoCameraDepth(value.point, value.z, camera), 0) / points.length;
  return Object.freeze({
    kind,
    material,
    points,
    d: `M ${projected.map(pointText).join(' L ')} Z`,
    cameraDepth,
    depth: Math.max(...projected.map((point) => point[1])),
    ...metadata,
  });
}

function verticalSurface(
  kind: IsoOpeningSurfaceKind,
  material: IsoOpeningMaterial,
  a: PlanPoint,
  b: PlanPoint,
  bottom: number,
  top: number,
  camera: IsoCamera,
  metadata: IsoOpeningSurfaceMetadata = {},
): IsoOpeningSurface {
  return projectedSurface(kind, material, [
    { point: a, z: bottom },
    { point: b, z: bottom },
    { point: b, z: top },
    { point: a, z: top },
  ], camera, metadata);
}

function liveTip(leaf: IsoOpeningLeafBasis, amount: number): PlanPoint {
  const angle = leaf.turnDeg * amount * Math.PI / 180;
  return [
    leaf.hinge[0] + leaf.closedVector[0] * Math.cos(angle)
      + leaf.quarterVector[0] * Math.sin(angle),
    leaf.hinge[1] + leaf.closedVector[1] * Math.cos(angle)
      + leaf.quarterVector[1] * Math.sin(angle),
  ];
}

function leafPrismSurfaces(
  leaf: IsoOpeningLeafBasis,
  tip: PlanPoint,
  thickness: number,
  camera: IsoCamera,
  bevelJambs = false,
): readonly IsoOpeningSurface[] {
  const vector = subtract(tip, leaf.hinge);
  const length = Math.hypot(vector[0], vector[1]);
  if (!(length > 1e-9) || !(thickness > 0)) return Object.freeze([]);
  const halfNormal = frozenPoint(
    -vector[1] * thickness / (2 * length),
    vector[0] * thickness / (2 * length),
  );
  const bevel = bevelJambs ? scaled(vector, Math.min(thickness * .12 / length, .08)) : [0, 0] as const;
  const hingeRim = add(leaf.hinge, bevel), tipRim = subtract(tip, bevel);
  const frontHinge = add(hingeRim, halfNormal);
  const frontTip = add(tipRim, halfNormal);
  const backHinge = subtract(hingeRim, halfNormal);
  const backTip = subtract(tipRim, halfNormal);
  const endFaces = (a: PlanPoint, b: PlanPoint, point: PlanPoint, edge: 'hinge' | 'tip') =>
    (bevelJambs ? [[a, point], [point, b]] : [[a, b]]).map(([start, end]) =>
      verticalSurface('leaf-edge', 'matte-leaf', start, end, leaf.bottom, leaf.top, camera, { edge }));
  const surfaces = [
    verticalSurface(
      'leaf-back', 'matte-leaf', backTip, backHinge,
      leaf.bottom, leaf.top, camera,
    ),
    verticalSurface(
      'leaf-front', 'matte-leaf', frontHinge, frontTip,
      leaf.bottom, leaf.top, camera,
    ),
    ...endFaces(backHinge, frontHinge, leaf.hinge, 'hinge'),
    ...endFaces(frontTip, backTip, tip, 'tip'),
    projectedSurface('leaf-top', 'matte-leaf', (bevelJambs
      ? [frontHinge, leaf.hinge, backHinge, backTip, tip, frontTip]
      : [frontHinge, backHinge, backTip, frontTip]).map(point => ({ point, z: leaf.top })), camera),
  ];
  return Object.freeze(surfaces.sort((a, b) => a.depth - b.depth
    || a.kind.localeCompare(b.kind) || String(a.edge || '').localeCompare(String(b.edge || ''))));
}

/** Closed prism using the canonical physical wall faces. All vertices stay in
 * plan coordinates until the shared projection; no screen-space gap patches. */
function openingPrism(
  ring: readonly PlanPoint[], bottom: number, top: number,
  sideKind: IsoOpeningSurfaceKind, topKind: IsoOpeningSurfaceKind,
  sideMaterial: IsoOpeningMaterial, topMaterial: IsoOpeningMaterial,
  camera: IsoCamera, undersideKind?: IsoOpeningSurfaceKind,
  visibleSides?: readonly boolean[],
  exposedJambs?: readonly [start: boolean, end: boolean],
): IsoOpeningSurface[] {
  if (!(top > bottom)) return [];
  const winding = visibleSides ? ring.reduce((area, [x, y], i) => {
    const [bx, by] = ring[(i + 1) % ring.length];
    return area + x * by - bx * y;
  }, 0) : 0;
  const result = ring.map((a, i) => {
    const join = i === 1 ? !exposedJambs?.[1] : i === 3 ? !exposedJambs?.[0] : false;
    return verticalSurface(sideKind, sideMaterial, a, ring[(i + 1) % ring.length], bottom, top, camera,
      visibleSides ? { ...(!visibleSides[i] ? { hiddenInTranslucentMasonry: true } : {}),
        masonrySide: join ? 'join' : winding > 0 ? 'outward' : 'reverse' } : undefined);
  });
  result.push(projectedSurface(topKind, topMaterial, ring.map(point=>({point,z:top})), camera));
  if (undersideKind) result.push(projectedSurface(undersideKind, sideMaterial,
    [...ring].reverse().map(point=>({point,z:bottom})), camera,
    { hiddenInTranslucentMasonry:true }));
  return result;
}

/** Extrude the complete door frame profile when the cut passes through its head.
 * A continuous rail caps both jambs without overlapping or exposed joins. */
function cutDoorFrame(
  [before, start, end, after]: readonly [PlanPoint, PlanPoint, PlanPoint, PlanPoint],
  lip: PlanPoint,
  top: number,
  member: number,
  camera: IsoCamera,
): IsoOpeningSurface[] {
  const underRail = top - member;
  const profile: IsoSpatialPoint[] = [
    { point: before, z: 0 }, { point: start, z: 0 },
    { point: start, z: underRail }, { point: end, z: underRail },
    { point: end, z: 0 }, { point: after, z: 0 },
    { point: after, z: top }, { point: before, z: top },
  ];
  const tangent = subtract(end, start);
  if (tangent[0] * lip[1] - tangent[1] * lip[0] < 0) profile.reverse();
  const outer = profile.map(({ point, z }) => ({ point: add(point, lip), z }));
  const surface = (points: readonly IsoSpatialPoint[]) => projectedSurface('door-frame', 'light-frame', points, camera);
  return [
    surface(profile),
    surface([...outer].reverse()),
    ...profile.map((vertex, i) => {
      const next = (i + 1) % profile.length;
      return surface([profile[next], vertex, outer[i], outer[next]]);
    }),
  ];
}

/** Local #1451: real masonry below a window / above a door or passage.
 * Gates and zero-depth hosts deliberately never acquire a floating lintel. */
const openingFaceRing = (first: IsoOpeningBasis, last = first): readonly PlanPoint[] =>
  [first.face.selectedStart, last.face.selectedEnd, last.face.oppositeEnd, first.face.oppositeStart];

export function isoOpeningMasonry(basis: IsoOpeningBasis) {
  if (!(basis.face.depth > 1e-9)
      || (basis.type !== 'window' && basis.apertureTop >= basis.wallHeight)) return null;
  return Object.freeze({
    ring: Object.freeze(openingFaceRing(basis)),
    bottom: basis.type === 'window' ? 0 : basis.apertureTop,
    top: basis.windowProfile ? (basis.hiddenByCut ? basis.wallHeight : Math.max(0,basis.windowProfile.frameBottom - basis.frameThickness * .4)) : basis.wallHeight,
  });
}

function windowSillRuns(sections: readonly IsoOpeningSectionBasis[]) {
  const runs: { first: IsoOpeningSectionBasis; last: IsoOpeningSectionBasis }[] = [];
  let active: (typeof runs)[number] | undefined;
  for (const section of sections) {
    if (section.doorSection) active = undefined;
    else if (active) active.last = section;
    else runs.push(active = { first: section, last: section });
  }
  return runs;
}

interface IsoOpeningMasonryBand {
  ring: readonly PlanPoint[];
  bottom: number;
  top: number;
  exposedJambs?: readonly [start: boolean, end: boolean];
}

export function isoOpeningMasonryBands(basis: IsoOpeningBasis): IsoOpeningMasonryBand[] {
  const body = isoOpeningMasonry(basis);
  if (!body) return [];
  if (basis.sections) {
    // Keep the entire lintel under one owner. Adjacent window sills form
    // one run; only door sections cut down to the floor.
    const bands: IsoOpeningMasonryBand[] = windowSillRuns(basis.sections).flatMap(({ first, last }) => {
      const sill = isoOpeningMasonry(first);
      return sill ? [{ ...sill, ring: openingFaceRing(first, last),
        exposedJambs: [first.interval[0] > 0, last.interval[1] < 1] as const }] : [];
    });
    if (basis.apertureTop < basis.wallHeight)
      bands.push({ ring: body.ring, bottom: basis.apertureTop, top: basis.wallHeight });
    return bands;
  }
  const bands = [body];
  if (basis.type === 'window' && !basis.hiddenByCut && basis.apertureTop < basis.wallHeight)
    bands.push({ ...body, bottom: basis.apertureTop, top: basis.wallHeight });
  return bands;
}

export function projectIsoOpeningMasonry(
  basis: IsoOpeningBasis, camera: IsoCamera = ISO_CAMERA,
  joins?: readonly [start: number, end: number],
): readonly IsoOpeningSurface[] {
  if (basis.sections) {
    const [cos, sin] = isoRotationBasis(camera);
    const facing = basis.face.offset[0] * sin + basis.face.offset[1] * cos;
    const along = basis.axis.tangent[0] * sin + basis.axis.tangent[1] * cos;
    const visibleSides = [facing > 1e-9, false, facing < -1e-9, false];
    return isoOpeningMasonryBands(basis).flatMap(({ ring, bottom, top, exposedJambs }) => bottom > 0
      ? openingPrism(ring, bottom, top, 'opening-lintel-side', 'opening-lintel-top', 'wall-side', 'wall-top',
        camera, 'opening-lintel-underside', visibleSides)
      : openingPrism(ring, bottom, top, 'window-apron-side', 'window-apron-top', 'wall-side', 'wall-top',
        camera, undefined, [visibleSides[0], !!exposedJambs?.[1] && along > 1e-9,
          visibleSides[2], !!exposedJambs?.[0] && along < -1e-9], exposedJambs));
  }
  const volume = isoOpeningMasonry(basis);
  if (!volume) return [];
  const {bottom, top} = volume;
  const ring = joins ? volume.ring.map((point,index) =>
    add(point,scaled(basis.axis.tangent,joins[index === 0 || index === 3 ? 0 : 1]))) : volume.ring;
  // Both end faces meet the host wall. Only its camera-facing exterior
  // continues through the opening apron or lintel as exposed masonry.
  const [cos,sin] = isoRotationBasis(camera);
  const [ox,oy] = basis.face.offset;
  const facing = ox*sin + oy*cos;
  const visibleSides = [facing > 1e-9, false, facing < -1e-9, false];
  return Object.freeze(basis.type === 'window'
    ? openingPrism(ring, bottom, top,
      'window-apron-side','window-apron-top','wall-side','wall-top',camera,undefined,visibleSides)
    : openingPrism(ring, bottom, top,
      'opening-lintel-side','opening-lintel-top','wall-side','wall-top',camera,'opening-lintel-underside',visibleSides));
}

function projectWindowSill(first: IsoOpeningBasis, last: IsoOpeningBasis, camera: IsoCamera,
  masonry: boolean, bottom: number, member: number): IsoOpeningSurface[] {
  if (!(first.face.depth > 1e-9 && bottom > 1e-9)) return [];
  if (!masonry) return [projectedSurface('window-sill', 'light-sill',
    openingFaceRing(first, last).map(point => ({ point, z: bottom })), camera)];
  const overhang = scaled(first.face.offset, 1 + Math.min(member * .4, first.face.depth * .2) / (first.face.depth / 2));
  return openingPrism([add(first.axis.start, overhang), add(last.axis.end, overhang),
    subtract(last.axis.end, overhang), subtract(first.axis.start, overhang)],
    bottom - first.frameThickness * .4, bottom, 'window-sill-side', 'window-sill',
    'light-sill', 'light-sill', camera);
}

/**
 * Project state-independent Stage 4 jamb/reveal and window frame/sill surfaces.
 * Passage deliberately has no decorative volume. This function consumes only
 * the immutable structural basis and is safe to cache with that basis.
 */
export function projectIsoOpeningStructure(
  basis: IsoOpeningBasis,
  camera: IsoCamera = ISO_CAMERA,
  masonry = false,
): readonly IsoOpeningSurface[] {
  if (basis.sections) {
    const surfaces = masonry ? [...projectIsoOpeningMasonry(basis, camera)] : [];
    for (const section of basis.sections) surfaces.push(...projectOpeningStructure(section, camera, masonry, false));
    for (const { first, last } of windowSillRuns(basis.sections)) {
      const profile = first.windowProfile!;
      if (first.hiddenByCut) continue;
      const member = Math.min(first.frameThickness, Math.hypot(...subtract(last.axis.end, first.axis.start)) / 4,
        (profile.frameTop - profile.frameBottom) / 4);
      surfaces.push(...projectWindowSill(first, last, camera, masonry, profile.frameBottom, member));
    }
    return surfaces;
  }
  return projectOpeningStructure(basis, camera, masonry, true);
}

function projectOpeningStructure(basis: IsoOpeningBasis, camera: IsoCamera, masonry: boolean,
  ownMasonry: boolean): readonly IsoOpeningSurface[] {
  if (basis.type === 'passage' && !masonry) return Object.freeze([]);
  const surfaces: IsoOpeningSurface[] = ownMasonry && masonry ? [...projectIsoOpeningMasonry(basis, camera)] : [];
  if (basis.hiddenByCut) return surfaces;
  if (ownMasonry && masonry && basis.type === 'window' && basis.apertureTop < basis.wallHeight && basis.face.depth > 1e-9) {
    const ring=[basis.face.selectedStart,basis.face.selectedEnd,basis.face.oppositeEnd,basis.face.oppositeStart];
    surfaces.push(...openingPrism(ring,basis.apertureTop,basis.wallHeight,'opening-lintel-side','opening-lintel-top','wall-side','wall-top',camera,'opening-lintel-underside'));
  }
  const lower = masonry && basis.windowProfile ? basis.windowProfile.frameBottom : 0;
  const upper = basis.apertureTop;
  if (basis.face.depth > 1e-9) {
    const reveals = basis.type === 'passage' ? [
      {jamb:0 as const,selected:basis.face.selectedStart,opposite:basis.face.oppositeStart},
      {jamb:1 as const,selected:basis.face.selectedEnd,opposite:basis.face.oppositeEnd},
    ] : basis.reveals;
    const [cos,sin] = isoRotationBasis(camera);
    const [tx,ty] = basis.axis.tangent;
    const along = tx*sin + ty*cos;
    for (const reveal of reveals) {
      // Each jamb faces into the aperture, in opposite directions along the wall.
      const direction = reveal.jamb === 0 ? 1 : -1;
      const facing = direction * along;
      const dx = reveal.opposite[0] - reveal.selected[0], dy = reveal.opposite[1] - reveal.selected[1];
      const outward = direction * (dy * tx - dx * ty) > 0;
      surfaces.push(verticalSurface(
        'jamb-reveal', 'reveal', reveal.selected, reveal.opposite,
        lower, upper, camera, { jamb: reveal.jamb, hiddenInTranslucentMasonry: facing <= 1e-9,
          masonrySide: outward ? 'outward' : 'reverse' },
      ));
    }
  }
  if (masonry && basis.type === 'door' && basis.face.depth > 1e-9) {
    const atCut = upper === basis.wallHeight;
    const member = atCut ? basis.frameThickness * .6
      : Math.min(basis.frameThickness * .6, basis.wallHeight - upper);
    for (const sign of [-1,1]) {
      const faceOffset = scaled(basis.face.offset,sign);
      const lip = scaled(faceOffset, Math.min(member*.35,basis.face.depth*.1)/(basis.face.depth/2));
      const start=add(basis.axis.start,faceOffset), end=add(basis.axis.end,faceOffset);
      const before=subtract(start,scaled(basis.axis.tangent,member));
      const after=add(end,scaled(basis.axis.tangent,member));
      if (atCut) {
        surfaces.push(...cutDoorFrame([before, start, end, after], lip, upper, member, camera));
        continue;
      }
      for (const [a,b,bottom,top] of [
        [before,start,0,upper+member], [end,after,0,upper+member],
        [start,end,upper,upper+member],
      ] as const) surfaces.push(...openingPrism([a,b,add(b,lip),add(a,lip)],bottom,top,
        'door-frame','door-frame','light-frame','light-frame',camera));
    }
  }
  if (basis.type !== 'window' || !basis.leaves.length) {
    return Object.freeze(surfaces.sort((a, b) => a.depth - b.depth
      || a.kind.localeCompare(b.kind) || (a.jamb ?? 0) - (b.jamb ?? 0)));
  }

  const profile = basis.windowProfile;
  if (!profile) throw new Error('missing isometric window profile');
  const bottom = profile.frameBottom;
  const top = profile.frameTop;
  const member = Math.min(basis.frameThickness, Math.hypot(
    basis.axis.end[0] - basis.axis.start[0],
    basis.axis.end[1] - basis.axis.start[1],
  ) / 4, (top - bottom) / 4);
  if (masonry && basis.leaves.length > 1 && basis.face.depth > 0) {
    // Only an interior side hinge needs a fixed support. Meeting free edges
    // and sill-hinged sashes leave the opening clear when they swing away.
    const {start, end, tangent, normal} = basis.axis;
    const bay = Math.hypot(...subtract(end, start)) / basis.leaves.length;
    const supported = new Set<number>();
    for (const leaf of basis.leaves) {
      if (leaf.tiltSash || !leaf.turnDeg) continue;
      const offset = subtract(leaf.hinge, start);
      const joint = Math.round((offset[0] * tangent[0] + offset[1] * tangent[1]) / bay);
      if (joint <= 0 || joint >= basis.leaves.length || supported.has(joint)) continue;
      supported.add(joint);
      const swing = (leaf.quarterVector[0] * normal[0] + leaf.quarterVector[1] * normal[1]) * leaf.turnDeg;
      const back = scaled(normal, -Math.sign(swing));
      const halfWidth = Math.min(member * .45, bay * .06);
      const near = basis.face.depth * .20, far = Math.min(basis.face.depth / 2, near + member);
      const corner = (across: number, depth: number) =>
        add(start, add(scaled(tangent, joint * bay + across), scaled(back, depth)));
      surfaces.push(...openingPrism([corner(-halfWidth, near), corner(halfWidth, near),
        corner(halfWidth, far), corner(-halfWidth, far)], bottom, top,
        'window-mullion', 'window-mullion', 'light-frame', 'light-frame', camera));
    }
  }
  const innerStart = add(basis.axis.start, scaled(basis.axis.tangent, member));
  const innerEnd = subtract(basis.axis.end, scaled(basis.axis.tangent, member));
  const offsets: readonly PlanPoint[] = basis.face.depth > 1e-9
    ? [basis.face.offset, frozenPoint(-basis.face.offset[0], -basis.face.offset[1])]
    : [basis.face.offset];
  for (const offset of offsets) {
    if (masonry) continue; // one sash frame, no duplicated front/rear trim rails
    const outerStart = add(basis.axis.start, offset);
    const outerEnd = add(basis.axis.end, offset);
    const innerFaceStart = add(innerStart, offset);
    const innerFaceEnd = add(innerEnd, offset);
    surfaces.push(
      verticalSurface(
        'window-frame-side', 'light-frame', outerStart, innerFaceStart,
        bottom, top, camera, { jamb: 0 },
      ),
      verticalSurface(
        'window-frame-side', 'light-frame', innerFaceEnd, outerEnd,
        bottom, top, camera, { jamb: 1 },
      ),
      verticalSurface(
        'window-frame-top', 'light-frame', innerFaceStart, innerFaceEnd,
        Math.max(bottom, top - member), top, camera,
      ),
    );
  }
  if (ownMasonry) surfaces.push(...projectWindowSill(basis, basis, camera, masonry, bottom, member));
  return Object.freeze(surfaces.sort((a, b) => a.depth - b.depth
    || a.kind.localeCompare(b.kind) || (a.jamb ?? 0) - (b.jamb ?? 0)));
}

/** Live sash frame and glass, all derived from the same immutable window basis. */
function windowSashSurfaces(
  basis: IsoOpeningBasis,
  leaf: IsoOpeningLeafBasis,
  tip: PlanPoint,
  camera: IsoCamera,
  simple = false,
  shadeAmount?: number | null,
): readonly IsoOpeningSurface[] {
  const profile = basis.windowProfile;
  if (!profile) throw new Error('missing isometric window profile');
  const vector = subtract(tip, leaf.hinge);
  const length = Math.hypot(vector[0], vector[1]);
  if (!(length > 1e-9)) return Object.freeze([]);
  const unit = frozenPoint(vector[0] / length, vector[1] / length);
  const member = Math.min(profile.member, length / 4,
    (profile.sashTop - profile.sashBottom) / 4);
  if (simple) {
    const bottom = profile.frameBottom, top = profile.frameTop;
    const rail = Math.min(member * .65, length * .12);
    const tilt = leaf.tiltSash;
    // At adjacent fixed sashes, bevel the seam too; otherwise the two
    // full-depth closing faces coincide even when neither sash moves.
    const slope = leaf.fixed ? .12 : Math.tan(Math.abs(tilt?.turnDeg ?? leaf.turnDeg) * Math.PI / 180);
    const halfDepth = Math.min(basis.frameThickness * .35, length * .025,
      basis.face.depth > 0 ? basis.face.depth * .16 : Infinity, rail / (1 + slope));
    const normal: PlanPoint = [-unit[1], unit[0]];
    const vertex = (x: number, z: number, depth: number): IsoSpatialPoint =>
      ({ point: add(leaf.hinge, add(scaled(unit, x), scaled(normal, depth))), z });
    const ring = (x0: number, x1: number, z0: number, z1: number, depth: number) =>
      [vertex(x0,z0,depth), vertex(x1,z0,depth), vertex(x1,z1,depth), vertex(x0,z1,depth)];
    // Keep the centreline tight against the jamb/sill. Bevel the two faces
    // on the moving axis so the frame thickness clears the neighbouring bay
    // for every intermediate angle, with the original hinge and leaf span.
    const bevel = halfDepth * slope;
    const insetX = tilt ? 0 : bevel, insetZ = tilt ? bevel : 0;
    const outer = ring(0,length,bottom,top,0);
    const kinds = ['window-sash-bottom','window-sash-side','window-sash-top','window-sash-side'] as const;
    const result: IsoOpeningSurface[] = [];
    const inner = (depth: number) => ring(rail,length-rail,bottom+rail,top-rail,depth);
    const rear = inner(-halfDepth), front = inner(halfDepth);
    for (const depth of [-halfDepth,halfDepth]) {
      const rim = ring(insetX,length-insetX,bottom+insetZ,top-insetZ,depth);
      const opening = depth < 0 ? rear : front;
      kinds.forEach((kind,i) => {
        const j = (i + 1) % 4;
        result.push(projectedSurface(kind,'light-frame',[rim[i],rim[j],opening[j],opening[i]],camera),
          projectedSurface(kind,'light-frame',[outer[i],outer[j],rim[j],rim[i]],camera));
        if (depth > 0) result.push(projectedSurface(kind,'light-frame',[rear[i],rear[j],front[j],front[i]],camera));
      });
    }
    // A sash-mounted roller blind uses the same local plane and hinge as the pane.
    // Its bottom rail ends at the reported cover position, inside the white frame.
    const [vx, vy] = leaf.closedVector, [qx, qy] = leaf.quarterVector;
    if (typeof shadeAmount === 'number' && shadeAmount >= 0 && shadeAmount < 1) {
      const shadeSide = leaf.fixedShadeSide ?? Math.sign(tilt
        ? tilt.outward[0] * normal[0] + tilt.outward[1] * normal[1] : (vx * qy - vy * qx) * leaf.turnDeg);
      const shadeTop = top - rail, shadeBottom = bottom + rail + (shadeTop - bottom - rail) * shadeAmount;
      const hemTop = Math.min(shadeTop, shadeBottom + Math.min(rail * .75, (shadeTop - bottom - rail) * .035));
      const depth = (shadeSide || 1) * halfDepth * .8;
      // Behind fabric only the glass reflection is visible. Keep the normal
      // blue transmission on the exposed part of the pane.
      if (shadeAmount > 0) result.push(projectedSurface('window-glass', 'glass-side',
        ring(rail,length-rail,bottom+rail,shadeBottom,0),camera));
      result.push(projectedSurface('window-glass-covered', 'glass-over-fabric',
        ring(rail,length-rail,shadeBottom,shadeTop,0),camera));
      if (hemTop < shadeTop) result.push(projectedSurface('window-blind', 'blind-fabric',
        ring(rail,length-rail,hemTop,shadeTop,depth),camera));
      result.push(projectedSurface('window-blind-hem', 'blind-hem',
        ring(rail,length-rail,shadeBottom,hemTop,depth),camera));
    } else result.push(projectedSurface('window-glass','glass-side',inner(0),camera));
    // Map each occupied side of the closed opening into the moving sash's
    // local normal. A right-hand hinge reverses that normal.
    if (!leaf.fixed && length >= profile.member * 5 && top - bottom >= profile.member * 5) {
      const x = tilt ? length / 2 : length - (rail + insetX) / 2;
      const z = tilt ? top - (rail + insetZ) / 2 : (bottom + top) / 2;
      const grip = Math.min(profile.member * 1.65, length * .22, (top - bottom) * .22);
      const halfWidth = tilt ? grip / 2 : (rail - insetX) * .35;
      const halfHeight = tilt ? (rail - insetZ) * .35 : grip / 2;
      const hingeDirection = Math.sign(vx * basis.axis.tangent[0] + vy * basis.axis.tangent[1]);
      const corner = (along: number, depth: number) => vertex(along, z, depth).point;
      profile.handleSides.forEach((occupied,index) => {
        if (!occupied) return;
        const mount = (index === 0 ? -1 : 1) * hingeDirection;
        const frontDepth = mount * halfDepth;
        const gripDepth = frontDepth + mount * Math.min(rail * .55, basis.face.depth * .12);
        if (gripDepth !== frontDepth) result.push(...openingPrism([
          corner(x-halfWidth, frontDepth), corner(x+halfWidth, frontDepth),
          corner(x+halfWidth, gripDepth), corner(x-halfWidth, gripDepth),
        ], z-halfHeight, z+halfHeight, 'window-handle', 'window-handle', 'hardware', 'hardware', camera, 'window-handle'));
      });
    }
    return Object.freeze(result);
  }
  const innerHinge = add(leaf.hinge, scaled(unit, member));
  const innerTip = subtract(tip, scaled(unit, member));
  const paneThickness = Math.min(basis.frameThickness * 0.35, length * 0.02);
  const paneHalfNormal = frozenPoint(
    -unit[1] * paneThickness / 2,
    unit[0] * paneThickness / 2,
  );
  const glassFrontHinge = add(innerHinge, paneHalfNormal);
  const glassFrontTip = add(innerTip, paneHalfNormal);
  const glassBackHinge = subtract(innerHinge, paneHalfNormal);
  const glassBackTip = subtract(innerTip, paneHalfNormal);
  const surfaces: IsoOpeningSurface[] = [
    verticalSurface('window-sash-side', 'light-frame', leaf.hinge, innerHinge,
      profile.sashBottom, profile.sashTop, camera, { edge: 'hinge' }),
    verticalSurface('window-sash-side', 'light-frame', innerTip, tip,
      profile.sashBottom, profile.sashTop, camera, { edge: 'tip' }),
    verticalSurface('window-sash-bottom', 'light-frame', leaf.hinge, tip,
      profile.sashBottom, profile.sashBottom + member, camera),
    verticalSurface('window-sash-top', 'light-frame', leaf.hinge, tip,
      profile.sashTop - member, profile.sashTop, camera),
    verticalSurface('window-glass', 'glass-side', glassFrontHinge, glassFrontTip,
      profile.glassBottom, profile.glassTop, camera),
    verticalSurface('window-glass', 'glass-side', glassBackTip, glassBackHinge,
      profile.glassBottom, profile.glassTop, camera),
    projectedSurface('window-glass-top', 'glass-top', [
      { point: glassFrontHinge, z: profile.glassTop },
      { point: glassFrontTip, z: profile.glassTop },
      { point: glassBackTip, z: profile.glassTop },
      { point: glassBackHinge, z: profile.glassTop },
    ], camera),
  ];
  return Object.freeze(surfaces.sort((a, b) => a.depth - b.depth
    || a.kind.localeCompare(b.kind) || String(a.edge || '').localeCompare(String(b.edge || ''))));
}

/** Four solid frame members and a single pane, all in the moving leaf's coordinates. */
function glazedDoorSurfaces(
  basis: IsoOpeningBasis, leaf: IsoOpeningLeafBasis, tip: PlanPoint,
  camera: IsoCamera, rail: number,
): IsoOpeningSurface[] {
  const vector = subtract(tip, leaf.hinge);
  const length = Math.hypot(...vector);
  const u = scaled(vector, 1 / length);
  const normal = scaled([-u[1], u[0]], basis.leafThickness / 2);
  const at = (x: number) => add(leaf.hinge, scaled(u, x));
  const frame = (x0: number, x1: number, z0: number, z1: number, kind: 'door-stile' | 'door-rail') =>
    openingPrism([subtract(at(x0), normal), subtract(at(x1), normal),
      add(at(x1), normal), add(at(x0), normal)], z0, z1, kind, kind, 'light-frame', 'light-frame', camera);
  const {bottom, top} = leaf;
  return [
    ...frame(0, rail, bottom, top, 'door-stile'),
    ...frame(length - rail, length, bottom, top, 'door-stile'),
    ...frame(rail, length - rail, bottom, bottom + rail, 'door-rail'),
    ...frame(rail, length - rail, top - rail, top, 'door-rail'),
    verticalSurface('door-glass', 'glass-side', at(rail), at(length - rail), bottom + rail, top - rail, camera),
  ];
}

/** Hardware follows the resolved leaf on both faces, including slide/mirror.
 * Width and motion are untouched; only render-only details are added. */
function openingHardware(basis:IsoOpeningBasis,leaf:IsoOpeningLeafBasis,tip:PlanPoint,camera:IsoCamera,stileWidth=0):IsoOpeningSurface[] {
  const vector=subtract(tip,leaf.hinge),length=Math.hypot(...vector);
  if(length<1e-9)return [];
  const u=scaled(vector,1/length),n:PlanPoint=[-u[1],u[0]],h=leaf.top-leaf.bottom,t=basis.leafThickness;
  const point=(x:number,y:number)=>add(leaf.hinge,add(scaled(u,x),scaled(n,y)));
  const box=(x0:number,x1:number,y0:number,y1:number,z0:number,z1:number,kind:IsoOpeningSurfaceKind,mat:IsoOpeningMaterial)=>
    openingPrism([point(x0,y0),point(x1,y0),point(x1,y1),point(x0,y1)],z0,z1,kind,kind,mat,mat,camera);
  const out:IsoOpeningSurface[]=[];
  const door = basis.type === 'door' || leaf.door;
  if (door && !leaf.translation) {
    // Both pins share the actual pivot, independent of the opening angle.
    const radius = Math.min(t * .65, h * .025, length * .023);
    const ring = Array.from({length:8}, (_,i):PlanPoint => {
      const a = i * Math.PI / 4;
      return [leaf.hinge[0] + radius * Math.cos(a), leaf.hinge[1] + radius * Math.sin(a)];
    });
    for (const position of [.18,.82]) {
      const z = leaf.bottom + position * h;
      out.push(...openingPrism(ring,z - h * .033,z + h * .033,'door-hinge','door-hinge',
        'hardware','hardware',camera,'door-hinge'));
    }
  }
  // Lift gates carry the pull across the bottom panel, halfway between
  // its lower edge and the first rail. The lift moves both faces together.
  const x = leaf.lifts ? length / 2 : stileWidth ? length - stileWidth / 2 : length * .84;
  const z = leaf.bottom + h * (leaf.lifts ? .09 : .47);
  const halfGrip = Math.min(h * .05, length / 4);
  const plateWidth = leaf.lifts ? halfGrip * .8 : stileWidth ? Math.min(h * .012, stileWidth * .25) : h * .012;
  const plateHeight = leaf.lifts ? h * .012 : h * .04;
  for(const side of [-1,1]) {
    const face=side*t*.5,outer=face+side*t*.35;
    out.push(...box(x-plateWidth,x+plateWidth,face,outer,z-plateHeight,z+plateHeight,'door-handle','hardware'));
    if(door) out.push(...box(x-Math.min(length*.12,h*.1),x+plateWidth,outer,outer+side*t*.35,
      z-h*.009,z+h*.009,'door-handle','hardware'));
    else {
      const dx = leaf.lifts ? halfGrip : h * .012, dz = leaf.lifts ? h * .012 : h * .05;
      out.push(...box(x-dx,x+dx,outer,outer+side*t*.4,z-dz,z+dz,'door-handle','hardware'));
      for(const ratio of [.18,.38,.62,.82]) out.push(...box(0,length,face,face+side*t*.08,
        leaf.bottom+h*ratio-h*.006,leaf.bottom+h*ratio+h*.006,'gate-rail','gate-metal'));
    }
  }
  return out;
}

/** Move the closed assembly up and clip it to the same cut as the aperture. */
function liftedGateSurfaces(surfaces: readonly IsoOpeningSurface[], camera: IsoCamera,
  bottom: number, top: number, amount: number): readonly IsoOpeningSurface[] {
  if (amount <= 0) return surfaces;
  if (amount >= 1) return [];
  const lift = (top - bottom) * amount;
  return surfaces.flatMap(surface => {
    const points = surface.points?.map(({ point, z }) => ({ point, z: z + lift }));
    if (!points?.length) return [];
    if (surface.kind === 'leaf-top') {
      return [projectedSurface(surface.kind, surface.material, points.map(({ point }) => ({ point, z: top })), camera)];
    }
    const clipped: IsoSpatialPoint[] = [];
    for (let i = 0; i < points.length; i++) {
      const current = points[i], next = points[(i + 1) % points.length];
      if (current.z <= top) clipped.push(current);
      if ((current.z < top && next.z > top) || (current.z > top && next.z < top)) {
        const part = (top - current.z) / (next.z - current.z);
        clipped.push({ point: add(current.point, scaled(subtract(next.point, current.point), part)), z: top });
      }
    }
    return clipped.length < 3 ? [] : [projectedSurface(surface.kind, surface.material, clipped, camera,
      { ...(surface.edge ? { edge: surface.edge } : {}) })];
  });
}

/** Apply live state after the structural cache: O(leaves), no topology work. */
export function projectIsoOpening(
  basis: IsoOpeningBasis,
  amount: number | readonly number[],
  camera: IsoCamera = ISO_CAMERA,
  detailed = false,
  lightTransparent = false,
  shadeAmounts?: readonly (number | null | undefined)[],
): IsoOpeningPanel[] {
  if (basis.sections) return basis.sections.flatMap(section =>
    projectIsoOpening(section, amount, camera, detailed, lightTransparent, shadeAmounts));
  return basis.leaves.map((storedLeaf) => {
    const sourceAmount = storedLeaf.fixed ? 0 : typeof amount === 'number' ? amount : amount[storedLeaf.leaf] ?? 0;
    const liveAmount = Math.max(0, Math.min(1, Number.isFinite(sourceAmount) ? sourceAmount : 0));
    const tilted = detailed && !!storedLeaf.tiltSash && !!basis.windowProfile;
    const leaf = { ...storedLeaf,
      turnDeg: detailed ? storedLeaf.detailedTurnDeg ?? storedLeaf.turnDeg : storedLeaf.turnDeg,
      hinge: storedLeaf.translation && !tilted
        ? add(storedLeaf.hinge, scaled(storedLeaf.translation, liveAmount)) : storedLeaf.hinge,
    };
    const tip = liveTip(leaf, liveAmount);
    // The detailed lab preview uses a sill-hinged tilt for the symbolic
    // vertical-opening mode. Rotate both the frame thickness and the glass.
    const pose = (vertex: IsoSpatialPoint): IsoSpatialPoint => {
      if (!tilted || liveAmount === 0) return vertex;
      const n = storedLeaf.tiltSash!.outward;
      const theta = storedLeaf.tiltSash!.turnDeg * liveAmount * Math.PI / 180;
      const c = Math.cos(theta), s = Math.sin(theta), pivot = basis.windowProfile!.frameBottom;
      const offset = subtract(vertex.point, storedLeaf.hinge);
      const normalDistance = offset[0] * n[0] + offset[1] * n[1];
      const aboveSill = vertex.z - pivot;
      return {point:add(vertex.point,scaled(n,normalDistance * (c-1) + aboveSill*s)),
        z:pivot - normalDistance*s + aboveSill*c};
    };
    const bottom = tilted ? basis.windowProfile!.frameBottom : leaf.bottom;
    const top = tilted ? basis.windowProfile!.frameTop : leaf.top;
    const visibleBottom = storedLeaf.lifts ? bottom + (top - bottom) * liveAmount : bottom;
    const bottomHinge = pose({point:leaf.hinge,z:visibleBottom}), bottomTip = pose({point:tip,z:visibleBottom});
    const project = (vertex:IsoSpatialPoint)=>projectPlanPoint(vertex.point,vertex.z,camera);
    const floorHinge = project(bottomHinge), floorTip = project(bottomTip);
    const topTip = project(pose({point:tip,z:top}));
    const topHinge = project(pose({point:leaf.hinge,z:top}));
    const glazed = detailed && basis.type === 'door' && lightTransparent;
    const stileWidth = glazed ? Math.min(Math.hypot(...leaf.closedVector) * .09, (top - bottom) * .065) : 0;
    const material = storedLeaf.opaque ? 'matte-leaf' : basis.type === 'window' ? 'light-window'
      : glazed ? 'glass-side' : 'matte-leaf';
    let surfaces = storedLeaf.opaque ? leafPrismSurfaces(leaf, tip, basis.leafThickness, camera, true) : basis.type === 'window'
      ? windowSashSurfaces(basis, leaf, tip, camera, detailed, shadeAmounts?.[storedLeaf.leaf])
      : glazed ? glazedDoorSurfaces(basis, leaf, tip, camera, stileWidth)
      : leafPrismSurfaces(leaf, tip, basis.leafThickness, camera);
    if (tilted && liveAmount !== 0) surfaces = surfaces.map(surface=>projectedSurface(
      surface.kind,surface.material,surface.points!.map(pose),camera,
      { ...(surface.edge ? {edge:surface.edge} : {}), ...(surface.jamb !== undefined ? {jamb:surface.jamb} : {}) },
    ));
    if (detailed && !storedLeaf.fixed && (basis.type==='door'||basis.type==='gate'||storedLeaf.opaque)) {
      surfaces = [...surfaces,...openingHardware(basis,leaf,tip,camera,stileWidth)];
      if(basis.type==='gate') surfaces=surfaces.map(surface=>surface.material==='matte-leaf'
        ? {...surface,material:surface.kind==='leaf-front'||surface.kind==='leaf-back'?'gate-panel' as const:'gate-metal' as const}:surface);
    }
    const swung = subtract(tip, leaf.hinge);
    const length = Math.hypot(...swung);
    const finishPose: IsoOpeningPanel['finishPose'] = length > 0 && (storedLeaf.opaque || basis.type !== 'window') ? {
      front: storedLeaf.closedVector[0] * basis.axis.tangent[0] + storedLeaf.closedVector[1] * basis.axis.tangent[1] < 0
        ? 'leaf_a' : 'leaf_b',
      hinge: leaf.hinge, tangent: scaled(swung, 1 / length), length, bottom, top,
    } : undefined;
    const lift = storedLeaf.lifts ? {
      amount: liveAmount,
      surfacesAt: (value: number) => liftedGateSurfaces(surfaces, camera, bottom, top, value),
    } : undefined;
    return Object.freeze({
      id: basis.id,
      sourceIndex: basis.sourceIndex,
      type: basis.type,
      leaf: leaf.leaf,
      d: `M ${pointText(floorHinge)} L ${pointText(floorTip)} L ${pointText(topTip)} L ${pointText(topHinge)} Z`,
      shadowD: `M ${pointText(projectPlanPoint(bottomHinge.point, 0, camera))} L ${pointText(projectPlanPoint(bottomTip.point, 0, camera))}`,
      depth: Math.max(floorHinge[1], floorTip[1]),
      material,
      thickness: basis.type === 'window' && !storedLeaf.opaque ? 0 : basis.leafThickness,
      surfaces: lift ? lift.surfacesAt(liveAmount) : surfaces,
      ...(finishPose ? { finishPose } : {}),
      ...(lift ? { lift } : {}),
    });
  });
}

/** State-independent plan envelope for fit/home; blur is intentionally absent. */
export function isoOpeningBounds(
  bases: readonly IsoOpeningBasis[],
  detailed = false,
): IsoOpeningBounds | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const include = (point: PlanPoint, radius = 0): void => {
    minX = Math.min(minX, point[0] - radius);
    minY = Math.min(minY, point[1] - radius);
    maxX = Math.max(maxX, point[0] + radius);
    maxY = Math.max(maxY, point[1] + radius);
  };
  for (const basis of bases) {
    if (basis.type === 'passage') continue;
    include(basis.axis.start);
    include(basis.axis.end);
    include(basis.face.selectedStart);
    include(basis.face.selectedEnd);
    include(basis.face.oppositeStart);
    include(basis.face.oppositeEnd);
    for (const leaf of basis.leaves) {
      if (leaf.fixed) {
        include(leaf.hinge, basis.leafThickness / 2);
        include(add(leaf.hinge, leaf.closedVector), basis.leafThickness / 2);
        continue;
      }
      const radius = Math.hypot(leaf.closedVector[0], leaf.closedVector[1])
        + basis.leafThickness / 2;
      include(leaf.hinge, radius);
      if (leaf.translation) include(add(leaf.hinge, leaf.translation), radius);
      if (detailed && leaf.tiltSash && basis.windowProfile) {
        const reach = (basis.windowProfile.frameTop-basis.windowProfile.frameBottom)
          * Math.sin(leaf.tiltSash.turnDeg * Math.PI / 180);
        // For tall, narrow leaves the top edge can travel farther than their width.
        include(add(leaf.hinge,scaled(leaf.tiltSash.outward,reach)),radius+basis.frameThickness);
      }
    }
  }
  return finite([minX, minY, maxX, maxY])
    ? { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
    : null;
}

export interface IsoDecorationInput {
  showBorders: boolean;
  hideOpenings: boolean;
  filtersSupported: boolean;
  forcedColors: boolean;
}

export interface IsoDecorationLayers {
  structural: boolean;
  panels: boolean;
  shadows: boolean;
  materialNuance: boolean;
  floorSymbols: boolean;
}

/** Display/capability policy is pure so decoration can never trigger Flat fallback. */
export function resolveIsoDecoration(input: IsoDecorationInput): IsoDecorationLayers {
  const structural = !!input.showBorders;
  return {
    structural,
    panels: structural && !input.hideOpenings,
    shadows: structural && input.filtersSupported && !input.forcedColors,
    materialNuance: structural && input.filtersSupported && !input.forcedColors,
    floorSymbols: !input.hideOpenings && !structural,
  };
}
