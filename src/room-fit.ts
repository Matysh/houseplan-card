import { projectPlanPoint, isoCameraFor, isoViewTurn, sceneWallSectionHeight, type PlanPoint, type IsoCamera } from './iso-projection';
import type { CameraState, CameraViewBox } from './viewport-transition';
import type { RoomCfg, SpaceModel, WallEntry } from './types';
import { roomPoly } from './logic';
import { roomWallProfile, outsetContour, type MultiWallNodeMap } from './wall-thickness';
import { legacyViewCoordinateBasis, PLAN_FLOOR_EDGE_RENDER } from './view-coordinate-basis';
import { canonicalView, turnRect, type PlanRotation } from './view-frame';

export function roomFitPlanBounds(input: {
  room: RoomCfg; space: SpaceModel; walls: WallEntry[]; openCuts: number[][];
  rawSpace?: { settings?: Record<string, unknown> };
  innerFloor(): number[][] | null; wallNodes?: MultiWallNodeMap | null;
  borders: boolean; wallKeyPitch: number; cellCm: number; gridPitch: number;
  coordinateScale: number; projection: 'flat' | 'iso'; rotation: PlanRotation; camera?: IsoCamera;
}) {
  const { room, space, walls, openCuts, borders, cellCm, rotation } = input;
  const basis = space.viewBasis ?? legacyViewCoordinateBasis(cellCm);
  const projection = borders ? input.projection : 'flat';
  const own = roomPoly(room);
  if (!own || !room.id) return null;
  const floor = walls.length ? input.innerFloor() || own : own;
  let wall: number[][] = [];
  if (borders && walls.length) {
    const profile = roomWallProfile(space.rooms, room.id, walls, openCuts,
      input.wallKeyPitch, (input.gridPitch / cellCm), input.coordinateScale);
    if (profile) wall = outsetContour(profile.poly, profile.offsets, input.wallNodes) || profile.poly;
  }
  const bounds = roomFitGeometryBounds({
    camera: input.camera ?? isoCameraFor(rotation), floor, wall, projection,
    wallHeight: projection === 'iso' && borders ? sceneWallSectionHeight(basis, input.rawSpace) : 0,
    floorDepth: projection === 'iso' && borders ? PLAN_FLOOR_EDGE_RENDER * basis.canonicalToScene : 0,
    padding: borders ? 6.25 * basis.canonicalToScene : 0,
  });
  return bounds && projection === 'flat' && rotation ? turnRect(bounds, rotation) : bounds;
}

export function roomFitPlanTarget(input: RoomFitTargetInput & {
  canonicalBase: CameraViewBox; displayBase: CameraViewBox; rotation: PlanRotation; canonicalFit: CameraViewBox; floorScaleY?: number; plane?: Readonly<IsoCamera>;
}) {
  const target = roomFitCameraTarget(input);
  if (target) target.viewBox = canonicalView(target.viewBox, input.canonicalBase,
    input.displayBase, input.plane ? isoViewTurn(input.plane) : input.rotation, target.zoom, input.canonicalFit, input.floorScaleY);
  return target;
}

export interface RoomFitBounds extends CameraViewBox {}

export interface RoomFitGeometry {
  camera?: Readonly<IsoCamera>;
  floor: readonly (readonly number[])[];
  wall?: readonly (readonly number[])[];
  projection: 'flat' | 'iso';
  wallHeight?: number;
  floorDepth?: number;
  padding?: number;
}

export interface RoomFitTargetInput {
  bounds: RoomFitBounds;
  baseFit: CameraViewBox;
  stageWidth: number;
  stageHeight: number;
  minZoom: number;
  maxZoom: number;
  safeFraction?: number;
}

export interface RoomFitGestureCandidate {
  pointerId: number;
  spaceId: string;
  roomId: string;
}

export type DoubleFitPointerModality = 'mouse' | 'touch' | 'pen';

export interface DoubleFitPointerCandidate {
  pointerId: number;
  spaceId: string;
  modality: DoubleFitPointerModality;
  x: number;
  y: number;
  roomId?: string;
}

export interface DoubleFitTapSequence {
  at: number;
  spaceId: string;
  modality: DoubleFitPointerModality;
}

export type PlanGestureOwner =
  | { kind: 'background' }
  | { kind: 'room'; roomId: string }
  | { kind: 'interactive' }
  | { kind: 'outside' };

export interface DoubleFitPointerDownInput {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  button: number;
  spaceId: string;
  mode: string;
  owner: PlanGestureOwner;
  blocked: boolean;
  x: number;
  y: number;
}

export interface DoubleFitPointerUpInput {
  pointerId: number;
  spaceId: string;
  mode: string;
  owner: PlanGestureOwner;
  blocked: boolean;
  x: number;
  y: number;
  now: number;
}

export interface DoubleFitResult {
  sequence: DoubleFitTapSequence | null;
  trigger: boolean;
  roomId?: string;
}

interface DoubleFitPointerEventLike {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  button: number;
  clientX: number;
  clientY: number;
  composedPath: () => readonly unknown[];
}

interface RoomFitPathNode {
  matches?: (selector: string) => boolean;
  getAttribute?: (name: string) => string | null;
}

const ROOM_FIT_INTERACTIVE_OWNER = [
  '.dev', '.vacpuck', '.oplock', '.op-hit', '.opening', '.rlgo',
  'a', 'button', 'input', 'select', 'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  '[data-room-fit-block]', '[role="link"]', '[role="button"]',
].join(',');

const EDITOR_FIT_INTERACTIVE_OWNER = [
  '.roomlabel', '.rlhandle', '.rszhandle', '.physical-hit', '.dshape', '.dthandle',
  '[data-hp="stair"]', '[data-hp="stair-frame"]', '[data-hp="wall-node"]',
  '[data-led-select]', '[data-led-handle]',
].join(',');

export const DOUBLE_FIT_WINDOW_MS = 350;
/** Existing kiosk clean-tap / stage pan-lock boundary. */
export const STAGE_TAP_DISTANCE_PX = 8;

const pathMatches = (node: RoomFitPathNode, selector: string): boolean => {
  try {
    return typeof node?.matches === 'function' && node.matches(selector);
  } catch {
    return false;
  }
};

/**
 * One browser-path authority for room fit and the plan-surface shortcut.
 * The first independently interactive owner wins; otherwise a room surface or
 * the stage background may contribute one clean tap.
 */
export function planGestureOwnerFromPath(path: readonly unknown[], editor = false): PlanGestureOwner {
  for (const raw of path) {
    const node = raw as RoomFitPathNode;
    if (editor && pathMatches(node, EDITOR_FIT_INTERACTIVE_OWNER)) return { kind: 'interactive' };
    if (pathMatches(node, '.roomlabel[data-id], .rlfit[data-id]')) {
      const roomId = node.getAttribute?.('data-id');
      return roomId ? { kind: 'room', roomId } : { kind: 'interactive' };
    }
    if (pathMatches(node, ROOM_FIT_INTERACTIVE_OWNER)) return { kind: 'interactive' };
    if (pathMatches(node, '[data-hp="room"][data-id], [data-hp-room-hit][data-id]')) {
      const roomId = node.getAttribute?.('data-id');
      return roomId ? { kind: 'room', roomId } : { kind: 'interactive' };
    }
    if (pathMatches(node, '.stage')) return { kind: 'background' };
  }
  return { kind: 'outside' };
}

/**
 * Resolve the browser-painted room owner. The first independently interactive
 * node in the composed path wins; the room label itself is the one deliberate
 * role=button exception because it maps back to the same room command.
 */
export function roomFitOwnerFromPath(path: readonly unknown[]): string | null {
  const owner = planGestureOwnerFromPath(path);
  return owner.kind === 'room' ? owner.roomId : null;
}

/** 3D room input follows the visible section contour, not the hidden floor
 * proxy. Labels and real controls still own their actions. A native marker's
 * rectangular DOM proxy only blocks a room when its painted geometry is hit. */
export function planGestureOwnerAtSection(
  path: readonly unknown[], roomAt: () => string | null | undefined,
  nativeDeviceHit: () => boolean,
): PlanGestureOwner {
  const owner = planGestureOwnerFromPath(path);
  if (owner.kind === 'outside') return owner;
  if (owner.kind === 'interactive') {
    const native = path.some(node => pathMatches(node as RoomFitPathNode, '[data-hp-3d-native]'));
    if (!native || nativeDeviceHit()) return owner;
  }
  if (path.some(node => pathMatches(node as RoomFitPathNode, '.roomlabel[data-id], .rlfit[data-id]')))
    return owner;
  const roomId = roomAt();
  return roomId === undefined ? owner : roomId ? { kind: 'room', roomId } : { kind: 'background' };
}

const eventPlanOwner = (event: DoubleFitPointerEventLike): PlanGestureOwner => {
  try { return planGestureOwnerFromPath(event.composedPath()); } catch { return { kind: 'outside' }; }
};

const pointerModality = (value: string): DoubleFitPointerModality | null =>
  value === 'mouse' || value === 'touch' || value === 'pen' ? value : null;

export function beginDoubleFitPointer(
  input: DoubleFitPointerDownInput,
): DoubleFitPointerCandidate | null {
  const modality = pointerModality(input.pointerType);
  if (!modality || input.mode !== 'view'
      || (input.owner.kind !== 'background' && input.owner.kind !== 'room')
      || input.blocked || !input.isPrimary || input.button !== 0
      || !Number.isFinite(input.x) || !Number.isFinite(input.y)) return null;
  return {
    pointerId: input.pointerId,
    spaceId: input.spaceId,
    modality,
    x: input.x,
    y: input.y,
    ...(input.owner.kind === 'room' ? { roomId: input.owner.roomId } : {}),
  };
}

/** Pure release arbitration. Invalid input always disarms the previous tap. */
export function completeDoubleFitPointer(
  sequence: DoubleFitTapSequence | null,
  candidate: DoubleFitPointerCandidate | null,
  input: DoubleFitPointerUpInput,
): DoubleFitResult {
  const sameOwner = !!candidate && (candidate.roomId
    ? input.owner.kind === 'room' && input.owner.roomId === candidate.roomId
    : input.owner.kind === 'background');
  if (!candidate || input.mode !== 'view' || !sameOwner
      || input.blocked || candidate.pointerId !== input.pointerId
      || candidate.spaceId !== input.spaceId
      || !Number.isFinite(input.x) || !Number.isFinite(input.y)
      || !Number.isFinite(input.now)
      || Math.abs(input.x - candidate.x) + Math.abs(input.y - candidate.y)
        >= STAGE_TAP_DISTANCE_PX) {
    return { sequence: null, trigger: false };
  }

  const elapsed = sequence ? input.now - sequence.at : Number.POSITIVE_INFINITY;
  if (sequence && sequence.spaceId === input.spaceId
      && sequence.modality === candidate.modality
      && elapsed >= 0 && elapsed <= DOUBLE_FIT_WINDOW_MS) {
    return { sequence: null, trigger: true };
  }
  return {
    sequence: { at: input.now, spaceId: input.spaceId, modality: candidate.modality },
    trigger: false,
    ...(candidate.roomId ? { roomId: candidate.roomId } : {}),
  };
}

/** Per-card owner of the two transient halves; no timers, renders or writes. */
export class DoubleFitGestureRecognizer {
  private pointer: DoubleFitPointerCandidate | null = null;
  private sequence: DoubleFitTapSequence | null = null;

  constructor(private readonly ownerOf = eventPlanOwner) {}

  clear(): void {
    this.pointer = null;
    this.sequence = null;
  }

  clearNonPlan(event: DoubleFitPointerEventLike): boolean {
    const owner = this.ownerOf(event);
    if (owner.kind !== 'background' && owner.kind !== 'room') {
      this.clear();
      return true;
    }
    return false;
  }

  pointerDown(event: DoubleFitPointerEventLike, spaceId: string, enabled: boolean): void {
    const owner = this.ownerOf(event);
    this.pointer = beginDoubleFitPointer({
      pointerId: event.pointerId, pointerType: event.pointerType,
      isPrimary: event.isPrimary, button: event.button, spaceId,
      mode: enabled ? 'view' : 'blocked', owner, blocked: !enabled,
      x: event.clientX, y: event.clientY,
    });
    if (!this.pointer) this.sequence = null;
  }

  pointerUp(
    event: DoubleFitPointerEventLike,
    spaceId: string,
    enabled: boolean,
    blocked: boolean,
    now = Date.now(),
  ): DoubleFitResult {
    const owner = this.ownerOf(event);
    const result = completeDoubleFitPointer(this.sequence, this.pointer, {
      pointerId: event.pointerId, spaceId, mode: enabled ? 'view' : 'blocked', owner,
      blocked: blocked || !enabled, x: event.clientX, y: event.clientY, now,
    });
    this.pointer = null;
    this.sequence = result.sequence;
    return result;
  }
}

export interface PlanTapTimerPort {
  set(callback: () => void, delayMs: number): unknown;
  clear(handle: unknown): void;
}

export interface PlanTapGestureActions {
  current(): { spaceId: string; enabled: boolean };
  ownerOf?(event: DoubleFitPointerEventLike): PlanGestureOwner;
  fitAll(): void;
  fitRoom(roomId: string): void;
}

const browserPlanTapTimers: PlanTapTimerPort = {
  set: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  clear: (handle) => globalThis.clearTimeout(handle as number),
};

/** One owner for the double-fit recognizer and its sole delayed room command. */
export class PlanTapGestureController {
  private readonly recognizer: DoubleFitGestureRecognizer;
  private pending: { spaceId: string; roomId: string } | null = null;
  private timer: unknown;

  constructor(
    private readonly actions: PlanTapGestureActions,
    private readonly timers: PlanTapTimerPort = browserPlanTapTimers,
  ) { this.recognizer = new DoubleFitGestureRecognizer(actions.ownerOf); }

  cancelPending(): void {
    if (this.timer !== undefined) this.timers.clear(this.timer);
    this.timer = undefined;
    this.pending = null;
  }

  clear(): void {
    this.cancelPending();
    this.recognizer.clear();
  }

  clearNonPlan(event: DoubleFitPointerEventLike): boolean {
    if (!this.recognizer.clearNonPlan(event)) return false;
    this.cancelPending();
    return true;
  }

  pointerDown(event: DoubleFitPointerEventLike, spaceId: string, enabled: boolean): void {
    this.cancelPending();
    this.recognizer.pointerDown(event, spaceId, enabled);
  }

  pointerUp(
    event: DoubleFitPointerEventLike,
    roomCandidate: RoomFitGestureCandidate | null,
    spaceId: string,
    enabled: boolean,
    blocked: boolean,
    now = Date.now(),
  ): string | null {
    const owner = (this.actions.ownerOf ?? eventPlanOwner)(event);
    const acceptedRoom = acceptedRoomFitGesture(
      roomCandidate, event.pointerId, spaceId,
      roomCandidate && enabled && owner.kind === 'room' ? owner.roomId : null,
      blocked,
    );
    const result = this.recognizer.pointerUp(event, spaceId, enabled, blocked, now);
    if (result.trigger) this.actions.fitAll();
    else if (result.roomId && acceptedRoom === result.roomId) {
      this.schedule(spaceId, result.roomId);
    } else if (acceptedRoom) this.actions.fitRoom(acceptedRoom);
    return acceptedRoom;
  }

  private schedule(spaceId: string, roomId: string): void {
    this.cancelPending();
    const pending = { spaceId, roomId };
    this.pending = pending;
    this.timer = this.timers.set(() => {
      this.timer = undefined;
      if (this.pending !== pending) return;
      this.pending = null;
      const current = this.actions.current();
      if (current.spaceId !== pending.spaceId || !current.enabled) {
        this.recognizer.clear();
        return;
      }
      this.actions.fitRoom(pending.roomId);
    }, DOUBLE_FIT_WINDOW_MS);
  }
}

export function acceptedRoomFitGesture(
  candidate: RoomFitGestureCandidate | null,
  pointerId: number,
  spaceId: string,
  upRoomId: string | null,
  blocked: boolean,
): string | null {
  if (!candidate || blocked || candidate.pointerId !== pointerId
      || candidate.spaceId !== spaceId || candidate.roomId !== upRoomId) return null;
  return candidate.roomId;
}

const finitePoint = (point: readonly number[]): point is readonly [number, number] =>
  point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]);

export function validRoomFitBounds(value: RoomFitBounds | null | undefined): value is RoomFitBounds {
  return !!value && Number.isFinite(value.x) && Number.isFinite(value.y)
    && Number.isFinite(value.w) && value.w > 0
    && Number.isFinite(value.h) && value.h > 0;
}

/** Finite AABB of exact render vertices. Invalid vertices fail the whole input. */
export function roomFitPointBounds(
  points: readonly (readonly number[])[], padding = 0,
): RoomFitBounds | null {
  if (!points.length || !Number.isFinite(padding) || padding < 0
      || !points.every(finitePoint)) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point[0]);
    minY = Math.min(minY, point[1]);
    maxX = Math.max(maxX, point[0]);
    maxY = Math.max(maxY, point[1]);
  }
  const width = maxX - minX;
  const height = maxY - minY;
  if (!(width > 0) || !(height > 0)) return null;
  return {
    x: minX - padding,
    y: minY - padding,
    w: width + padding * 2,
    h: height + padding * 2,
  };
}

/**
 * Bounds of the same floor/wall vertices the renderer consumes. Isometric
 * bounds are built after projecting every exact vertex, never by projecting a
 * plan-space rectangle around them.
 */
export function roomFitGeometryBounds(input: RoomFitGeometry): RoomFitBounds | null {
  const floor = input.floor;
  const wall = input.wall || [];
  const padding = input.padding ?? 0;
  if (!floor.length || !floor.every(finitePoint) || !wall.every(finitePoint)
      || !Number.isFinite(padding) || padding < 0) return null;
  if (input.projection === 'flat') {
    return roomFitPointBounds([...floor, ...wall], padding);
  }

  const wallHeight = input.wallHeight ?? 0;
  const floorDepth = input.floorDepth ?? 0;
  if (!Number.isFinite(wallHeight) || wallHeight < 0
      || !Number.isFinite(floorDepth) || floorDepth < 0) return null;
  try {
    const points: PlanPoint[] = [];
    for (const point of floor) {
      const plan: PlanPoint = [point[0], point[1]];
      points.push(projectPlanPoint(plan, 0, input.camera));
      if (floorDepth > 0) points.push(projectPlanPoint(plan, -floorDepth, input.camera));
    }
    for (const point of wall) {
      const plan: PlanPoint = [point[0], point[1]];
      points.push(projectPlanPoint(plan, 0, input.camera));
      if (wallHeight > 0) points.push(projectPlanPoint(plan, wallHeight, input.camera));
    }
    return roomFitPointBounds(points, padding);
  } catch {
    return null;
  }
}

/** Exact 10%-safe camera target expressed in the card's existing zoom model. */
export function roomFitCameraTarget(input: RoomFitTargetInput): CameraState | null {
  const safe = input.safeFraction ?? 0.8;
  const { bounds, baseFit, stageWidth, stageHeight, minZoom, maxZoom } = input;
  if (!validRoomFitBounds(bounds) || !validRoomFitBounds(baseFit)
      || !Number.isFinite(stageWidth) || stageWidth <= 0
      || !Number.isFinite(stageHeight) || stageHeight <= 0
      || !Number.isFinite(minZoom) || minZoom <= 0
      || !Number.isFinite(maxZoom) || maxZoom < minZoom
      || !Number.isFinite(safe) || safe <= 0 || safe > 1) return null;
  const aspect = stageWidth / stageHeight;
  const requiredWidth = Math.max(bounds.w / safe, (bounds.h / safe) * aspect);
  if (!Number.isFinite(requiredWidth) || requiredWidth <= 0) return null;
  const zoom = Math.min(maxZoom, Math.max(minZoom, baseFit.w / requiredWidth));
  const width = baseFit.w / zoom;
  const height = width / aspect;
  const centerX = bounds.x + bounds.w / 2;
  const centerY = bounds.y + bounds.h / 2;
  return {
    zoom,
    viewBox: {
      x: centerX - width / 2,
      y: centerY - height / 2,
      w: width,
      h: height,
    },
  };
}

/** A clamp frame covering both the painted and target cameras without moving either. */
export function roomFitClampFrame(
  baseFit: CameraViewBox,
  current: CameraViewBox,
  target: CameraViewBox,
  bounds: RoomFitBounds,
): CameraViewBox {
  const rects = [baseFit, current, target, bounds];
  const x = Math.min(...rects.map((rect) => rect.x));
  const y = Math.min(...rects.map((rect) => rect.y));
  const right = Math.max(...rects.map((rect) => rect.x + rect.w));
  const bottom = Math.max(...rects.map((rect) => rect.y + rect.h));
  return { x, y, w: right - x, h: bottom - y };
}
