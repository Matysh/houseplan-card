import { rotationBasis, validPlanRotation, type PlanRotation } from './view-frame';
import { ISO_LAB_CAMERA, ISO_VIEW_PROFILE } from './iso-lab-camera';
import { GRID_PITCH, GRID_VISUAL_REFERENCE_CELL_CM } from './canvas-constants';
import type { ViewCoordinateBasis } from './view-coordinate-basis';
export type PlanPoint = readonly [number, number];
export type ScenePoint = readonly [number, number];
export type IsoAffineMatrix = readonly [number, number, number, number, number, number];

export interface IsoCamera {
  rotDeg: number;
  tiltDeg: number;
  xyScale: number;
  zScale: number;
  origin: PlanPoint;
  /** Orthographic floor depth scale; omitted means an unsqueezed test camera. */
  floorScaleY?: number;
  perspective?: Readonly<{ center: ScenePoint; rate: number; heightDepth?: number }>;
}

export interface ViewRect { x: number; y: number; w: number; h: number; }

export interface IsoFrameInput {
  rect: ViewRect;
  wallHeight: number;
  openingHeight?: number;
  floorDepth?: number;
  raisedHeight?: number;
}

export const ISO_CAMERA: Readonly<IsoCamera> = Object.freeze({
  rotDeg: ISO_LAB_CAMERA.yaw,
  tiltDeg: ISO_LAB_CAMERA.tiltDeg,
  xyScale: 1,
  zScale: 1,
  origin: Object.freeze([500, 500]) as PlanPoint,
  ...(ISO_LAB_CAMERA.floorScaleY !== 1 ? { floorScaleY: ISO_LAB_CAMERA.floorScaleY } : {}),
});

const cameras = new Map<PlanRotation, Readonly<IsoCamera>>([[0, ISO_CAMERA]]);
export function isoCameraFor(rotation: PlanRotation): Readonly<IsoCamera> {
  if (!validPlanRotation(rotation)) throw new Error('invalid plan rotation');
  let camera = cameras.get(rotation);
  if (!camera) {
    // Alternate the accepted diagonal cameras with a direct view of each side.
    const dir = rotation % 90 === 0 ? ISO_CAMERA.rotDeg + rotation : (rotation + 45) % 360;
    camera = Object.freeze({ ...ISO_CAMERA, rotDeg: dir });
    cameras.set(rotation, camera);
  }
  return camera;
}
// UI Lab: one tilted perspective lens for all eight views. A fixed world
// diameter gets smaller with distance, including the device's height.
const PERSPECTIVE_WIDTH_RATIO = 1.25;

export function isoPerspectiveCamera(camera: Readonly<IsoCamera>, frame: ViewRect,
  content = frame, structureHeight = ISO_WALL_HEIGHT): Readonly<IsoCamera> {
  const center = applyIsoMatrix([frame.x + frame.w / 2, frame.y + frame.h / 2], isoFloorMatrix(camera));
  const projection = isoFloorMatrix(camera);
  const corners = (rect: ViewRect) => ([[rect.x,rect.y],[rect.x+rect.w,rect.y],
    [rect.x+rect.w,rect.y+rect.h],[rect.x,rect.y+rect.h]] as PlanPoint[]).map(p => applyIsoMatrix(p, projection)[1]);
  const floor = corners(frame);
  const depth = Math.max(...floor) - Math.min(...floor);
  if (!(depth > 0) || !Number.isFinite(depth)) return camera;
  const rate = 2 * (PERSPECTIVE_WIDTH_RATIO - 1) / ((PERSPECTIVE_WIDTH_RATIO + 1) * depth);
  const extent = Math.max(...corners(content).map(y => Math.abs(y-center[1])));
  const heightDepth = ((camera.floorScaleY ?? 1) / Math.sin(camera.tiltDeg * Math.PI / 180)) ** 2;
  // The plan can contain a detached object well beyond its tight fit. Keep
  // the entire committed domain in front of the lens, including Show Far.
  // The lens must also look down onto the highest cut plane. On a very
  // shallow plan floor bounds alone let the lens cross that plane.
  return { ...camera, perspective: { center, heightDepth,
    rate: Math.min(rate, .5 / (extent + heightDepth * isoHeightLift(camera, structureHeight))) } };
}

export function isoRotationBasis(camera: IsoCamera): readonly [number, number] {
  return rotationBasis(camera.rotDeg);
}

/** Physical turn from the camera-plane origin used by the stored viewport. */
export function isoViewTurn(camera: Readonly<IsoCamera>): number {
  return camera.rotDeg - ISO_CAMERA.rotDeg;
}


export const ISO_WALL_HEIGHT = 84;
// The cutaway represents half of a 280 cm wall. Callers apply gridVisualUnits
// to these reference-scale units for the current space's centimetres per cell.
const ISO_SECTION_WALL_HEIGHT = ISO_VIEW_PROFILE.sectionHeightCm * GRID_PITCH / GRID_VISUAL_REFERENCE_CELL_CM;
/** Physical section height, independent of the furniture recipe reference. */
export function isoWallSectionHeightCm(space?: {settings?: Record<string, unknown>}): number {
  const cm = Number(space?.settings?.wall_section_height_cm);
  return cm >= 1 && cm <= 600 ? cm : ISO_VIEW_PROFILE.sectionHeightCm;
}

export function isoDisplayWallHeight(space?: {settings?: Record<string, unknown>}): number {
  return isoWallSectionHeightCm(space) / ISO_VIEW_PROFILE.sectionHeightCm * ISO_SECTION_WALL_HEIGHT;
}

/** Physical cut height in the currently projected scene, not its screen size. */
export function sceneWallSectionHeight(basis: ViewCoordinateBasis, space?: {settings?: Record<string, unknown>}): number {
  return isoWallSectionHeightCm(space) * basis.sceneUnitsPerCm;
}
export const ISO_FLOOR_EDGE_HEIGHT = 10;
export const DEFAULT_ROOM_LABEL_HEIGHT_CM = 30;
export const ROOM_LABEL_HEIGHT_BOUNDS = [0, 600] as const;

export function roomLabelHeightOverrideCm(settings?: Record<string, unknown>): number | undefined {
  const value = settings?.room_label_height_cm;
  const [min, max] = ROOM_LABEL_HEIGHT_BOUNDS;
  return typeof value === 'number' && value >= min && value <= max ? value : undefined;
}

/** Low visual lift above the floor; callers scale it with the same grid policy. */
export const ISO_OVERLAY_VISUAL_OFFSET = 4;
export const ISO_RAISED_OVERLAY_HEIGHT = ISO_OVERLAY_VISUAL_OFFSET;

export function directIsoRotation(rotation: PlanRotation): boolean {
  return rotation % 90 === 45;
}

export function isoHeightLift(camera: IsoCamera, height: number): number {
  return height * camera.zScale * Math.sin(camera.tiltDeg * Math.PI / 180);
}

function finiteCamera(camera: IsoCamera): boolean {
  return [camera.rotDeg, camera.tiltDeg, camera.xyScale, camera.zScale,
    camera.origin[0], camera.origin[1]].every(Number.isFinite)
    && Math.abs(camera.xyScale) > 1e-12
    && Number.isFinite(camera.floorScaleY ?? 1) && (camera.floorScaleY ?? 1) > 1e-12;
}

export function projectPlanPoint(
  point: PlanPoint, zUnits: number, camera: IsoCamera = ISO_CAMERA,
): ScenePoint {
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1]))
    throw new Error('invalid isometric projection input');
  const lens = camera.perspective;
  if (!lens) return applyIsoMatrix(point, isoPlaneMatrix(zUnits, camera));
  if (!Number.isFinite(zUnits)) throw new Error('invalid isometric height');
  const [x, floorY] = applyIsoMatrix(point, isoFloorMatrix(camera));
  const [cx, cy] = lens.center;
  const divisor = Math.min(4, Math.max(.25, 1 - lens.rate * (floorY - cy + (lens.heightDepth ?? 0) * isoHeightLift(camera,zUnits))));
  return [cx + (x - cx) / divisor, cy + (floorY - cy - isoHeightLift(camera, zUnits)) / divisor];
}

/** Perspective-correct height at a projected vertex. Along the same camera
 * ray this increases toward the viewer. On a planar face it is affine in
 * screen coordinates, so comparing two faces yields a straight cut. */
export function isoProjectedDepth(point: ScenePoint, height: number, camera: IsoCamera): number {
  const lens = camera.perspective;
  if (!lens) return height;
  const inverseDivisor = (1 + lens.rate * (point[1] - lens.center[1]))
    / (1 - lens.rate * (1 + (lens.heightDepth ?? 0)) * isoHeightLift(camera, height));
  return height * inverseDivisor;
}

export function unprojectFloorPoint(
  point: ScenePoint, camera: IsoCamera = ISO_CAMERA,
): PlanPoint {
  const lens = camera.perspective;
  if (!lens) return unprojectIsoAffine(point, camera);
  const [cx, cy] = lens.center;
  // Outside the plan, bounded affine extensions keep arbitrary pan/zoom
  // and pointer coordinates away from the projective horizon.
  const d = 1 / Math.min(4, Math.max(.25, 1 + lens.rate * (point[1] - cy)));
  return unprojectIsoAffine([cx + (point[0] - cx) * d, cy + (point[1] - cy) * d], camera);
}

/** Inverse of the SVG affine embedding used for already projected meshes. */
export function unprojectIsoAffine(point: ScenePoint, camera: IsoCamera = ISO_CAMERA): PlanPoint {
  if (!finiteCamera(camera) || !Number.isFinite(point[0]) || !Number.isFinite(point[1]))
    throw new Error('invalid isometric projection input');
  const [cos, sin] = isoRotationBasis(camera);
  const rx = (point[0] - camera.origin[0]) / camera.xyScale;
  const ry = (point[1] - camera.origin[1]) / camera.xyScale / (camera.floorScaleY ?? 1);
  return [
    camera.origin[0] + rx * cos + ry * sin,
    camera.origin[1] - rx * sin + ry * cos,
  ];
}

/**
 * Canonical plan-plane affine matrix at one logical height. Floor SVG, raised
 * plates and individual point projection all use this exact transform.
 *
 * The accepted orthographic camera compresses floor depth by sin(elevation).
 * Height rises straight up by z × cos(elevation), represented as sin(tilt).
 * Flat/editor/no-borders use their own exact quarter-turn matrix instead.
 */
export function isoPlaneMatrix(
  zUnits = 0, camera: IsoCamera = ISO_CAMERA,
): IsoAffineMatrix {
  if (!finiteCamera(camera) || !Number.isFinite(zUnits))
    throw new Error('invalid isometric camera');
  const [cos, sin] = isoRotationBasis(camera);
  const tilt = camera.tiltDeg * Math.PI / 180;
  const a = camera.xyScale * cos;
  const c = -camera.xyScale * sin;
  const b = camera.xyScale * sin * (camera.floorScaleY ?? 1);
  const d = camera.xyScale * cos * (camera.floorScaleY ?? 1);
  const e = camera.origin[0] - a * camera.origin[0] - c * camera.origin[1];
  const f = camera.origin[1] - b * camera.origin[0] - d * camera.origin[1]
    - zUnits * camera.zScale * Math.sin(tilt);
  return [a, b, c, d, e, f];
}

export function isoFloorMatrix(camera: IsoCamera = ISO_CAMERA): IsoAffineMatrix {
  return isoPlaneMatrix(0, camera);
}

/** Depth along the projector's null direction. Screen Y is
 * xyScale·floorScaleY·rotatedY − zScale·sin(tilt)·z; the perpendicular
 * coefficient pair orders two points which project to the same screen point. */
export function isoCameraDepth(point: PlanPoint, zUnits: number, camera: IsoCamera = ISO_CAMERA): number {
  if (!finiteCamera(camera) || !Number.isFinite(point[0]) || !Number.isFinite(point[1])
      || !Number.isFinite(zUnits)) throw new Error('invalid isometric depth input');
  const [cos, sin] = isoRotationBasis(camera);
  return (point[0] * sin + point[1] * cos) * camera.zScale * Math.sin(camera.tiltDeg * Math.PI / 180)
    + zUnits * camera.xyScale * (camera.floorScaleY ?? 1);
}

export function applyIsoMatrix(point: PlanPoint, matrix: IsoAffineMatrix): ScenePoint {
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])
      || !matrix.every(Number.isFinite)) throw new Error('invalid isometric affine input');
  const [a, b, c, d, e, f] = matrix;
  return [a * point[0] + c * point[1] + e, b * point[0] + d * point[1] + f];
}

export function isoPlaneMatrixCss(zUnits = 0, camera: IsoCamera = ISO_CAMERA): string {
  return `matrix(${isoPlaneMatrix(zUnits, camera)
    .map((value) => Number(value.toFixed(12))).join(' ')})`;
}

export function isoFloorMatrixCss(camera: IsoCamera = ISO_CAMERA): string {
  return isoPlaneMatrixCss(0, camera);
}

/** Captions, whole value capsules and room labels use the same reading axes. */
export function isoReadingYaw(yaw: number): number {
  return yaw % 90 === 0 ? 0 : ((yaw + 90) % 180 + 180) % 180 - 90;
}

/** Marker-local vectors use the floor basis, without translating its origin.
 * The inverse keeps the invisible minimum hit area screen-facing. */
export function isoFloorLinearCss(camera: IsoCamera = ISO_CAMERA, inverse = false): string {
  const [a, b, c, d] = isoFloorMatrix(camera);
  const det = a * d - b * c;
  const linear = inverse ? [d / det, -b / det, -c / det, a / det] : [a, b, c, d];
  return `matrix(${[...linear, 0, 0].join(',')})`;
}

/** Local screen basis for HTML captions and hit targets beside native 3D caps. */
export function isoLocalPlaneCss(point: PlanPoint, height: number, camera: IsoCamera,
  inverse = false, reading = false): string {
  let [a,b,c,d] = isoFloorMatrix(camera);
  const lens = camera.perspective;
  if (lens) {
    const [x,y] = applyIsoMatrix(point,isoFloorMatrix(camera));
    const lift = isoHeightLift(camera,height), u = x-lens.center[0], v = y-lens.center[1]-lift;
    const divisor = 1-lens.rate*(y-lens.center[1]+(lens.heightDepth ?? 0)*lift);
    const q = lens.rate/(divisor*divisor);
    [a,b,c,d] = [a/divisor+u*q*b,b/divisor+v*q*b,c/divisor+u*q*d,d/divisor+v*q*d];
  }
  if (reading) {
    const angle = (isoReadingYaw(camera.rotDeg)-camera.rotDeg)*Math.PI/180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    [a,b,c,d] = [a*cos+c*sin,b*cos+d*sin,-a*sin+c*cos,-b*sin+d*cos];
  }
  const det = a*d-b*c;
  return `matrix(${[...(inverse ? [d/det,-b/det,-c/det,a/det] : [a,b,c,d]),0,0].join(',')})`;
}

/** Tile extrusion and relative paint layers on the same raised camera plane. */
export function isoTileDepthStyles(camera: IsoCamera): Record<string,string> {
  const [a,b,c,d]=isoFloorMatrix(camera),det=a*d-b*c;
  // On a shared height, increasing projected Y is nearer. A badge is
  // translated along one local axis from the core, so its side determines
  // the sign. Keep layer 1 for the core and preserve the old tie order.
  const badgeLayer = (delta: number) => delta < -1e-12 ? '0' : '2';
  return {'--hp-iso-edge-unit-x':String(-c/det*.22),
    '--hp-iso-edge-unit-y':String(a/det*.22),
    '--hp-iso-badge-right-layer':badgeLayer(b),
    '--hp-iso-badge-left-layer':badgeLayer(-b),
    '--hp-iso-badge-bottom-layer':badgeLayer(d),
    '--hp-iso-badge-top-layer':badgeLayer(-d)};
}

export function isoOverlayVisualHeight(visualOffset: number): number {
  if (!Number.isFinite(visualOffset) || visualOffset < 0)
    throw new Error('invalid isometric overlay height');
  return visualOffset;
}

export function clientToScenePoint(
  client: PlanPoint,
  stageRect: Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>,
  view: ViewRect,
): ScenePoint {
  if (!(stageRect.width > 0) || !(stageRect.height > 0) || !(view.w > 0) || !(view.h > 0))
    throw new Error('invalid client/scene frame');
  return [
    view.x + ((client[0] - stageRect.left) / stageRect.width) * view.w,
    view.y + ((client[1] - stageRect.top) / stageRect.height) * view.h,
  ];
}

export function projectedFrame(
  input: IsoFrameInput, camera: IsoCamera = ISO_CAMERA,
): ViewRect {
  const { rect, wallHeight } = input;
  const openingHeight = input.openingHeight ?? wallHeight;
  const floorDepth = input.floorDepth ?? 0;
  const raisedHeight = input.raisedHeight ?? wallHeight;
  if (!(rect.w >= 0) || !(rect.h >= 0) || !Number.isFinite(wallHeight)
      || !Number.isFinite(openingHeight) || !Number.isFinite(floorDepth)
      || !Number.isFinite(raisedHeight) || wallHeight < 0 || openingHeight < 0
      || floorDepth < 0 || raisedHeight < 0)
    throw new Error('invalid isometric frame');
  const corners: PlanPoint[] = [
    [rect.x, rect.y], [rect.x + rect.w, rect.y],
    [rect.x + rect.w, rect.y + rect.h], [rect.x, rect.y + rect.h],
  ];
  const top = Math.max(wallHeight, openingHeight, raisedHeight);
  const points = corners.flatMap((point) => [
    projectPlanPoint(point, -floorDepth, camera), projectPlanPoint(point, top, camera),
  ]);
  const xs = points.map((point) => point[0]), ys = points.map((point) => point[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
