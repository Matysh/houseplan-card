import { samePlan3dValues } from './plan-3d-dom-changes';
import type { PaintWorldHit } from './finishes/picking';
import { Box3, Frustum, Matrix4, Mesh, Raycaster, Vector2, Vector3, type Camera, type Object3D, type Scene } from 'three';
import { plan3dCamera, plan3dFloorFrustum, plan3dPaintBounds, plan3dPointAtHeight } from './plan-3d-camera';
import { Plan3dFreeCamera, type FreeCameraState, type Plan3dNavigation } from './plan-3d-free-camera';
import { glideShare, orbitCoastStep, orbitReleaseVelocity, PLAN_3D_GLIDE, type OrbitSample, type OrbitVelocity, type Plan3dGlide } from './plan-3d-inertia';
import { RENDER_UNITS_PER_CM } from './physical-coordinates';
import { LED_HIT_MIN_CSS_PX } from './led-strip-geometry';
import { plan3dLedTubeAxis, Plan3dWorld, type Plan3dContactShadow, type Plan3dOutline, type Plan3dRoomHover, type Plan3dWorldInput } from './plan-3d-world';
import { Plan3dViewport, type Plan3dFrame, type Plan3dOutputEvent } from './plan-3d-viewport';
import { Plan3dStartupGeometry } from './plan-3d-startup-geometry';
import { readPlan3dMarkerFaces, type Plan3dMarker } from './plan-3d-markers';
import { Plan3dLightMotion } from './plan-3d-light-motion';
import { Plan3dCaptionLayer } from './plan-3d-captions';
import { plan3dLabelPlane } from './plan-3d-label-plane';
import type { IsoCamera, PlanPoint, ViewRect } from './iso-projection';
import { plan3dFailurePhase, type Plan3dFailurePhase } from './plan-3d-failure';
import { Plan3dZigbeeRoutes, type ZigbeeWorldAnchor } from './plan-3d-zigbee';
import type { ZigbeeNativeLink } from './zigbee-topology-overlay-bridge';
import { spatialCameraTimeline, SPATIAL_CAMERA_TRANSITION_MS } from './viewport-transition';

/** #1777: a zoom pause this long is a camera stop for the foreground walls. */
export const ZOOM_REST_MS = 400;

// Long stair lists build physical meshes and rim paint in addition to the
// normal plan DOM. Small cold starts and all later paints stay immediate.
const COLD_STAIR_DEFER_COUNT = 24;

export interface Plan3dPresentation {
  floorId?: string;
  retainPreviousFrame?: boolean;
  floorEpoch?: number;
  floorGeometry?: string;
  floorAuthority?: object;
  floorConnection?: number;
  world: Plan3dWorldInput;
  preset: Readonly<IsoCamera>;
  bounds: ViewRect;
  content: ViewRect;
  sectionHeight: number;
  cameraHeight?: number;
  lightScope?: string;
  aperturesEnabled?: boolean;
  animateLights?: boolean;
  labelShadows?: readonly Plan3dContactShadow[];
  navigation?: Plan3dNavigation;
}

function* snapshotBoxes(scene: Scene, transient?: Object3D, underlay?: Object3D): Iterable<Box3> {
  scene.updateMatrixWorld(true);
  const children: Mesh[] = [];
  scene.traverseVisible(object => {
    // Draw-only batches may store local vertices for several poses. The
    // original meshes, still visible to traversal, own physical bounds.
    if (object instanceof Mesh && !object.userData.plan3dDerivedPaint && (!underlay || object.parent !== underlay) &&
        (!transient || object.parent?.parent !== transient)) children.push(object);
  });
  const box = new Box3();
  for (const mesh of children) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (bounds) yield box.copy(bounds).applyMatrix4(mesh.matrixWorld);
  }
}

/** The screen rectangle of a plan box, in percent of the canvas. */
function projectBox(box: readonly number[], camera: Camera) {
  const point = new Vector3(), out = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity, behind: false };
  for (let i = 0; i < 8; i++) {
    point.set(box[i & 1 ? 1 : 0], box[i & 2 ? 3 : 2], box[i & 4 ? 5 : 4]).project(camera);
    const x = (point.x + 1) * 50, y = (1 - point.y) * 50;
    out.behind ||= point.z > 1;
    out.left = Math.min(out.left, x); out.right = Math.max(out.right, x);
    out.top = Math.min(out.top, y); out.bottom = Math.max(out.bottom, y);
  }
  return out;
}

const assetIds = new WeakMap<object, number>();
let assetSerial = 0;
/** Joins the 3D camera to the viewport already used by House Plan gestures.
 * Updating viewBox only changes the crop. Existing geometry stays resident. */
export class Plan3dHost {
  private world: Plan3dWorld;
  private readonly parked = new Map<string, Plan3dWorld>();
  private readonly inputs = new WeakMap<Plan3dWorld, Plan3dPresentation>();
  private readonly redrawWorld = () => { if (!this.disposed) this.draw(); };

  private outgoing = false;
  private missedRedraw = false;

  /** While another floor is being prepared, this one is a still picture.
   * Painting it again only takes the main thread and GPU from the new floor. */
  holdOutgoing(hold: boolean): void {
    if (this.disposed || this.outgoing === hold) return;
    this.outgoing = hold;
    if (hold) {
      const owed = this.viewport.suspend();
      this.missedRedraw = owed || !!(this.animate || this.animationTimer || this.navigationFrame);
      this.cancelAnimation();
      this.cancelCameraDraw();
    } else if (this.missedRedraw) this.draw();
  }

  private allocateWorld(): Plan3dWorld {
    const world: Plan3dWorld = new Plan3dWorld(this.canvas.ownerDocument, this.normalOffset, () => {
      if (this.world === world) this.redrawWorld();
    });
    return world;
  }

  private clearParked(): void {
    for (const world of this.parked.values()) world.dispose();
    this.parked.clear();
  }

  private keepParked(id: string, world: Plan3dWorld): void {
    this.parked.get(id)?.dispose();
    this.parked.delete(id);
    this.parked.set(id, world);
    while (this.parked.size > this.parkedLimit) {
      const oldest = this.parked.keys().next().value!;
      this.parked.get(oldest)?.dispose();
      this.parked.delete(oldest);
    }
  }

  private get parkedLimit(): number {
    const navigator = this.canvas.ownerDocument.defaultView?.navigator as (Navigator & { deviceMemory?: number }) | undefined;
    return (navigator?.deviceMemory ?? 4) <= 4 ? 1 : 3;
  }

  canPrepareFloor(id: string): boolean {
    return !this.disposed && !this.outputBlocked && id !== this.presentation?.floorId
      && !this.parked.has(id) && this.parked.size < this.parkedLimit;
  }
  get settledForPreparation(): boolean {
    return !this.disposed && !this.routesMoving && !this.world.loading
      && !this.world.effectsPending
      && this.viewport.settledForPreparation;
  }

  /** A prospective floor uses the same scene builder, shaders and renderer as View. */
  async prepareFloor(input: Plan3dPresentation, gate: () => Promise<void>, current: () => boolean): Promise<boolean> {
    const id = input.floorId;
    if (!id || !this.canPrepareFloor(id) || !current()) return false;
    const world = this.allocateWorld();
    let retained = false;
    try {
      await gate();
      input = this.residentInput(input, world);
      await world.primeFinishes(input.world);
      await gate();
      for (const _ of world.assembleHidden({ ...input.world, cameraCut: input.world.display.lowerWalls3d }, this.now())) await gate();
      if (!await world.ready()) return false;
      const camera = plan3dCamera(input.preset, input.bounds, input.content, input.cameraHeight ?? input.sectionHeight, input.bounds);
      if (!await this.viewport.prepareFloor({ scene: world.scene, camera, complete: true }, gate, current)) return false;
      if (!current() || !this.canPrepareFloor(id)) return false;
      this.inputs.set(world, input);
      this.keepParked(id, world);
      retained = true;
      return true;
    } catch { return false; }
    finally { if (!retained) world.dispose(); }
  }

  private sameFloorAuthority(left: Plan3dPresentation, right: Plan3dPresentation): boolean {
    return left.floorEpoch === right.floorEpoch
      && left.floorAuthority === right.floorAuthority && left.floorConnection === right.floorConnection;
  }

  private switchWorld(next: Plan3dPresentation): boolean {
    const prev = this.presentation;
    if (!prev) return false;
    const valid = this.sameFloorAuthority(prev, next);
    if (!valid) this.clearParked();
    if (prev.floorId === next.floorId) return false;

    this.cancelAnimation();
    this.cancelCameraDraw();
    this.cancelReturn();
    const win = this.canvas.ownerDocument.defaultView;
    this.clearSettle();
    win?.clearTimeout(this.zoomRest);
    this.zooming = this.saveFreePose = false;
    this.wheelRect = this.frame = this.lastExactPick = this.paintedMarkers = undefined;
    this.markerFrame = '';
    this.depthBounds.makeEmpty();
    this.captionsDirty = this.dirtyProjection = true;
    this.zigbeeRoutes?.hide();
    this.captions.group.removeFromParent();
    this.zigbeeRoutes?.group.removeFromParent();

    const old = this.world;
    this.viewport.pauseRefinement();
    const resident = next.floorId ? this.parked.get(next.floorId) : undefined;
    const cached = resident && this.inputs.get(resident);
    if (next.floorId) this.parked.delete(next.floorId);
    if (cached && cached.floorGeometry && cached.floorGeometry === next.floorGeometry && this.sameFloorAuthority(cached, next)) {
      this.world = resident!;
    } else {
      resident?.dispose();
      this.world = this.allocateWorld();
    }
    this.viewport.enterScene(this.world === resident);
    this.world.addViewOverlay(this.captions.group);
    if (this.zigbeeRoutes) this.world.addViewOverlay(this.zigbeeRoutes.group);
    if (valid && prev.floorId && prev.floorGeometry && next.floorId && prev.floorId !== next.floorId
        && this.viewport.hasCompleteCopyOf(old.scene) && !old.loading) {
      this.keepParked(prev.floorId, old);
    } else old.dispose();
    return true;
  }

  // Restored geometry packets get fresh JS identities. Preserve static mesh keys
  // while still feeding live device, door, lighting and finish inputs every time.
  private residentInput(next: Plan3dPresentation, world = this.world): Plan3dPresentation {
    if (!next.floorId) return next;
    const prev = this.inputs.get(world);
    const input = { ...next.world };
    if (prev && this.sameFloorAuthority(prev, next) && prev.floorGeometry && prev.floorGeometry === next.floorGeometry
        && prev.lightScope && prev.lightScope === next.lightScope) {
      const prior = prev.world;
      input.physical = prior.physical;
      if (samePlan3dValues(prior.stairs, input.stairs)) input.stairs = prior.stairs;
      if (prior.rooms !== input.rooms && prior.rooms.length === input.rooms.length) {
        input.rooms = input.rooms.map((room, i) => {
          const geometry = prior.rooms[i].geometry;
          return room.geometry !== geometry && JSON.stringify(room.geometry) === JSON.stringify(geometry)
            ? { ...room, geometry } : room;
        });
      }
    }
    if (input.modelAssets) {
      input.modelAssetRevision = JSON.stringify(Array.from(input.modelAssets, ([key, asset]) => {
        if (!assetIds.has(asset)) assetIds.set(asset, ++assetSerial);
        return [key, assetIds.get(asset)];
      }).sort(([a],[b]) => String(a).localeCompare(String(b))));
    }
    const current = { ...next, world: input };
    this.inputs.set(world, current);
    return current;
  }
  private readonly viewport: Plan3dViewport;
  private readonly captions: Plan3dCaptionLayer;
  private captionsDirty: true | ReadonlySet<HTMLElement> | undefined = true;
  private dirtyProjection: true | ReadonlySet<HTMLElement> = true;
  private readonly cameraFrameTimes: number[] = [];
  private presentation: Plan3dPresentation | undefined;
  private startupGeometry?: Plan3dStartupGeometry;
  private crop: ViewRect | undefined;
  private markers: readonly Plan3dMarker[] = [];
  private markerIds: ReadonlySet<string> = new Set();
  private outlineMembers: ReadonlySet<string> = new Set();
  private readonly light = new Plan3dLightMotion();
  private animate = 0;
  private animationTimer = 0;
  private deferredStartupAnimation: boolean | undefined;
  private lastRingPaint = -Infinity;
  private paintedRing = false;
  private frame?: Plan3dFrame;
  private markerFrame = '';
  private paintedMarkers?: readonly Plan3dMarker[];
  private disposed = false;
  private stamp?: string;
  private free?: Plan3dFreeCamera;
  private freeNavigation?: Plan3dNavigation;
  private saveFreePose = false;
  private settle = 0;
  private dollied = 0;
  private wheelRect?: DOMRect;
  private navigationFrame = 0;
  private navigationOnly = true;
  private returnFrame = 0;
  private returnPending?: () => void;
  private returning?: { from: FreeCameraState; to: FreeCameraState; done: () => void; preset: boolean };
  private orbitSamples: OrbitSample[] = [];
  private coasting?: OrbitVelocity & { since: number };
  /** Where navigation has brought the camera; `free` follows it on screen. */
  private goal?: Plan3dFreeCamera;
  private glideFrame = 0;
  private glideAt?: number;
  private glideBy: 'orbit' | 'pan' | 'pinch' | 'dolly' = 'orbit';
  glide: Plan3dGlide = { ...PLAN_3D_GLIDE };
  private readonly ray = new Raycaster();
  private occluders: Mesh[] = [];
  private readonly depthBounds = new Box3();
  private readonly wallCutDirection = new Vector3();
  private readonly cameraFrustum = new Frustum();
  private readonly viewProjection = new Matrix4();
  private readonly roomHitProjection = new Matrix4();
  private readonly vacuumRasterClips = new WeakMap<HTMLElement, {
    left: number; top: number; right: number; bottom: number; width: number; height: number;
  }>();
  private orbiting = false;
  // #1777: a pan or pinch whose pointers are still down, and a series of
  // wheel or button zoom steps. The 160 ms quality timer is not a camera stop.
  private held = false;
  private zooming = false;
  private zoomRest = 0;
  private routesMoving = false;
  private readonly animated = { light: false, vacuum: false };
  private readonly routeView = new Matrix4();
  private readonly routeLens = new Matrix4();
  private routeSceneDirty = false;
  private zigbeeRoutes?: Plan3dZigbeeRoutes;
  private lastExactPick?: { frame: Plan3dFrame; x: number; y: number; id: string | null | undefined };

  private readonly viewportMoved = () => { this.wheelRect = undefined; };
  private readonly visibilityChanged = () => {
    this.startupGeometry?.visibilityChanged();
    if (!this.canvas.ownerDocument.hidden) return;
    this.flushPendingPose();
    this.cancelCameraDraw();
    this.cancelAnimation();
    this.zigbeeRoutes?.hide();
    this.viewportMoved();
  };

  get freeCamera(): boolean { return !!this.free; }
  get freeCameraPose(): FreeCameraState | undefined { return (this.goal ?? this.free)?.state(); }
  get freeCameraTarget(): FreeCameraState | undefined { return this.returning?.to ?? this.freeCameraPose; }

  matchesFreeCameraTarget(pose: FreeCameraState): boolean {
    const current = this.freeCameraTarget;
    const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
    return !!current && near(current.yaw, pose.yaw) && near(current.elevation, pose.elevation)
      && near(current.wallCutElevation ?? current.elevation, pose.wallCutElevation ?? pose.elevation)
      && near(current.aspect, pose.aspect) && near(current.minimum, pose.minimum)
      && current.position.every((value, i) => near(value, pose.position[i]))
      && current.focus.every((value, i) => near(value, pose.focus[i]))
      && current.lens.every((value, i) => near(value, pose.lens[i]));
  }

  restoreFreeCameraPose(pose: FreeCameraState): void {
    this.cancelReturn();
    this.saveFreePose = true;
    this.animateFreeTo(pose, () => {});
  }

  get freeAzimuth(): number | undefined { return (this.goal ?? this.free)?.azimuth; }
  get routeMotionActive(): boolean { return this.routesMoving; }
  get needsCameraSubmission(): boolean { return !!this.returnPending; }

  private holdRoutes(): void {
    if (this.routesMoving) return;
    this.routesMoving = true;
    this.zigbeeRoutes?.hide();
    const stage = this.canvas.closest('.stage');
    stage?.setAttribute('data-hp-3d-routes-moving', '');
    stage?.dispatchEvent(new CustomEvent('hp-3d-route-frame', { detail: 'moving' }));
  }

  private routesPainted(camera: Camera): void {
    if (this.orbiting || this.goal || this.returning || this.returnPending) return;
    const ended = this.routesMoving;
    if (!ended && !this.routeSceneDirty && this.routeCameraMatches(camera)) return;
    this.routeSceneDirty = false;
    this.routeView.copy(camera.matrixWorldInverse);
    this.routeLens.copy(camera.projectionMatrix);
    this.routesMoving = false;
    const stage = this.canvas.closest('.stage');
    if (ended) stage?.removeAttribute('data-hp-3d-routes-moving');
    stage?.dispatchEvent(new CustomEvent('hp-3d-route-frame', { detail: ended ? 'settled' : 'paint' }));
  }

  private routeCameraMatches(camera: Camera): boolean {
    return this.routeView.equals(camera.matrixWorldInverse) && this.routeLens.equals(camera.projectionMatrix);
  }

  stopCameraMotion(interruptTransition = true): void {
    this.orbitSamples=[];
    this.held=false;
    if (!interruptTransition && !this.coasting) return;
    const active=!!this.returnFrame || this.orbiting || !!this.goal || !!this.navigationFrame;
    this.orbiting=false;
    const gliding=!!this.goal;
    this.cancelReturn();
    if(gliding)this.rememberPose();
    if(active)this.queueCameraDraw(false);
  }

  beginOrbit(x:number,y:number,at:number): void {
    // A new touch takes the camera where it is on screen.
    this.stopCameraMotion(!!this.goal);this.sampleOrbit(x,y,at);
  }

  sampleOrbit(x:number,y:number,at:number): void {
    const box=this.viewport.layoutSize();
    this.orbitSamples.push({x:x/Math.max(1,box.width)*Math.PI*2,y:y/Math.max(1,box.height)*Math.PI,at});
    while(this.orbitSamples.length>2 && (this.orbitSamples.length>16 || at-this.orbitSamples[1].at>120))
      this.orbitSamples.shift();
  }

  releaseOrbit(at:number): void {
    const orbiting=this.orbiting;
    this.orbiting=false;
    const velocity=orbitReleaseVelocity(this.orbitSamples,at);
    this.orbitSamples=[];
    this.clearSettle();
    if(!this.free||!velocity||!(this.glide.coast>0)||this.reducedMotion) {
      if(orbiting&&!this.goal)this.queueCameraDraw(false);
      return;
    }
    this.cancelCameraDraw();
    this.cancelReturn(true);
    this.coasting={...velocity,since:this.now()};
    this.holdRoutes();
    this.follow('orbit');
  }

  private get reducedMotion(): boolean {
    return this.canvas.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches===true;
  }

  private clearSettle(): void {
    this.canvas.ownerDocument.defaultView?.clearTimeout(this.settle);
    this.settle=0;
  }

  /** The camera that navigation moves: the goal of a glide, or the visible
   * camera itself when motion is reduced. */
  private navigated(): Plan3dFreeCamera | undefined {
    const free=this.startFree();
    if(!free||!this.presentation)return free;
    if(this.reducedMotion) { this.stopGlide();return free; }
    const {width,height}=this.viewport.layoutSize();
    return this.goal??=new Plan3dFreeCamera(free.camera,RENDER_UNITS_PER_CM,this.presentation.content,width/height,free.state());
  }

  /** One loop for the gesture, the rest of its way and the coast after it. */
  private follow(by:Plan3dHost['glideBy']): void {
    const goal=this.navigated(),win=this.canvas.ownerDocument.defaultView;
    if(!goal||goal===this.free||!win)return;
    this.glideBy=by;
    if(this.glideFrame)return;
    this.glideAt=undefined;
    const tick=(now:number)=>{
      this.glideFrame=0;
      const {goal,free}=this;
      if(!goal||!free||this.disposed)return;
      const box=this.viewport.layoutSize();
      // The first frame answers the input at once, as one frame of 60 Hz.
      const passed=this.glideAt===undefined?1000/60:Math.max(0,now-this.glideAt);
      this.glideAt=now;
      const {coasting}=this;
      if(this.canvas.ownerDocument.hidden||this.viewport.blocked||coasting&&(passed>500||now-coasting.since>3000)) {
        this.finishGlide();return;
      }
      if(coasting) {
        const step=orbitCoastStep(coasting,passed/1000,this.glide.coast);
        goal.orbit(step.x*box.width/(Math.PI*2),step.y*box.height/Math.PI,box.width,box.height);
        Object.assign(coasting,step.velocity);
        if(goal.altitude<=0&&coasting.y<0 || goal.altitude>=90&&coasting.y>0)coasting.y=0;
        this.rememberPose();
        if(Math.hypot(coasting.x,coasting.y)<.02)this.coasting=undefined;
      }
      const left=free.approach(goal,glideShare(passed/1000,this.glide[this.glideBy]),box.height);
      if(left<.25&&!this.coasting) { this.finishGlide();return; }
      this.draw(true,true);
      this.glideFrame=win.requestAnimationFrame(tick);
    };
    this.glideFrame=win.requestAnimationFrame(tick);
  }

  private rememberPose(): void {
    const camera=this.goal??this.free;
    if(this.freeNavigation&&camera)this.freeNavigation.pose=camera.state();
  }

  /** Arrive exactly. The quality timer still decides about full quality while
   * more input may follow. */
  private finishGlide(): void {
    const {goal,free}=this;
    this.stopGlide();
    if(!goal||!free)return;
    free.approach(goal,1,1);
    this.draw(true,this.orbiting||!!this.settle);
  }

  /** Leave the camera where it is on screen. */
  private stopGlide(): void {
    this.canvas.ownerDocument.defaultView?.cancelAnimationFrame(this.glideFrame);
    this.glideFrame=0;
    this.goal=this.coasting=undefined;
  }

  private startFree(): Plan3dFreeCamera | undefined {
    if (!this.free && this.frame && this.presentation) {
      const box=this.viewport.layoutSize();
      this.free=new Plan3dFreeCamera(this.frame.camera,RENDER_UNITS_PER_CM,
        this.presentation.content,box.width/box.height);
      this.freeNavigation=this.presentation.navigation;
    }
    return this.free;
  }

  navigate(kind:'orbit'|'pan'|'dolly'|'pinch',a:number,b:number=0,x=.5,y=.5): boolean {
    this.cancelReturn(true);
    this.coasting=undefined;
    if(kind!=='orbit')this.orbitSamples=[];
    const box=this.viewport.layoutSize();
    // A wheel turned back takes over from the visible camera. Finishing the
    // previous steps first would answer it in the wrong direction.
    if(kind==='dolly'&&this.goal&&a*this.dollied<0)this.stopGlide();
    this.dollied=kind==='dolly'?a:0;
    const free=this.navigated();if(!free)return false;
    // The goal is not painted: give the next step its current matrices.
    if(this.goal)free.update(box.width/box.height,this.depthBounds);
    // A changed pose invalidates the pick cache on every frame. Defer hover
    // and Zigbee GPU reads until the full-quality pose has been painted.
    this.holdRoutes();
    if(kind==='orbit') { this.orbiting=true; free.orbit(a,b,box.width,box.height); }
    else if(kind==='pan') { this.held=true; free.pan(a,b,box.width,box.height); }
    else if(kind==='pinch') { this.held=true; free.pinch(a,x,y); }
    else free.dolly(a,x,y);
    this.rememberPose();
    this.saveFreePose = true;
    if(this.goal)this.follow(kind);
    else this.queueCameraDraw(true);
    const win=this.canvas.ownerDocument.defaultView;
    this.clearSettle();
    if(kind==='dolly'){
      // Wheel ticks and zoom buttons have no release event. Wait for a
      // pause longer than the interval between steps of one zoom.
      this.zooming=true;
      win?.clearTimeout(this.zoomRest);
      this.zoomRest=win?.setTimeout(()=>{
        this.zooming=false;
        if(!this.goal&&(this.world.cut||this.frame?.moving))this.queueCameraDraw(false);
      },ZOOM_REST_MS)??0;
    }
    // This timer only restores full rendering quality. An idle interval
    // while the pointer is still held does not end a manual orbit.
    this.settle=win?.setTimeout(()=>{
      this.settle=0;
      this.viewportMoved();
      if(!this.goal)this.queueCameraDraw(this.orbiting);
    },160)??0;
    return true;
  }

  wheel(amount: number, x: number, y: number): void {
    if (!amount) return;
    const size = this.viewport.layoutSize();
    if (!this.wheelRect || size.width !== this.wheelRect.width || size.height !== this.wheelRect.height)
      this.wheelRect = this.canvas.getBoundingClientRect();
    const box = this.wheelRect;
    if (box.width && box.height) this.navigate('dolly', amount, 0, (x - box.left) / box.width, (y - box.top) / box.height);
  }

  flushPendingPose(): void {
    if (this.returnPending || this.returning?.preset) {
      // The selected angle is already stored. Clear the obsolete free pose
      // before a new card can restore it over that preset.
      this.cancelReturn();
      if (this.freeNavigation) delete this.freeNavigation.pose;
      this.free = undefined;
      this.saveFreePose = false;
      this.freeNavigation?.settled?.();
      return;
    }
    const free = this.free;
    if (!this.saveFreePose || !free) return;
    const motion = this.returning;
    const pose = motion?.to ?? (this.goal ?? free).state();
    if (this.goal) free.approach(this.goal, 1, 1);
    this.cancelReturn();
    if (motion) free.interpolate(motion.from, motion.to, 1, pose.aspect);
    if (this.freeNavigation) this.freeNavigation.pose = pose;
    this.saveFreePose = false;
    this.freeNavigation?.settled?.(pose);
  }

  settleGesture(): void {
    const held = this.held;
    this.held = false;
    if (!this.free || this.orbiting || this.returning || this.returnPending) return;
    // The rest of the glide ends with the full-quality frame by itself.
    if (this.goal) { this.clearSettle(); return; }
    // The quality timer may already have refreshed the held pose. The
    // released gesture still needs its first stopped frame.
    if (!this.frame?.motion) { if (held && (this.world.cut || this.frame?.moving)) this.queueCameraDraw(false); return; }
    const painted = this.viewport.interactiveFrame(.5, .5);
    // Restore the hit plane for the already visible camera immediately,
    // without an extra WebGL draw inside pointerup. The scheduled settle
    // additionally restores full raster/marker density and the latest pose.
    if (painted) this.projectOverlays(painted.camera);
    this.clearSettle();
    this.viewportMoved();
    this.queueCameraDraw(false);
  }

  private queueCameraDraw(cameraOnly: boolean): void {
    const win = this.canvas.ownerDocument.defaultView;
    if (!win || this.disposed || this.canvas.ownerDocument.hidden || this.viewport.blocked) return;
    this.navigationOnly &&= cameraOnly;
    if (this.navigationFrame) return;
    this.navigationFrame = win.requestAnimationFrame(() => {
      const only = this.navigationOnly;
      this.navigationFrame = 0;
      this.navigationOnly = true;
      this.draw(true, only);
    });
  }

  private cancelCameraDraw(): void {
    if (this.navigationFrame) this.canvas.ownerDocument.defaultView?.cancelAnimationFrame(this.navigationFrame);
    this.navigationFrame = 0;
    this.navigationOnly = true;
  }

  resetFree(): void {
    this.cancelReturn();
    this.orbiting=false;
    this.held=false;
    const hadFree = !!this.free;
    if(this.freeNavigation)delete this.freeNavigation.pose;
    this.free=undefined;this.saveFreePose=false;this.draw(true);
    if (hadFree) this.freeNavigation?.settled?.();
  }

  /** Keep the live pose until the next render supplies the destination preset
   * and its final crop. Never flash the old fixed camera before that render. */
  returnToPreset(done: () => void): void {
    this.cancelReturn();
    // Fixed-to-fixed turns use the same physical camera animation. A CSS
    // rotation of the canvas also distorts DOM measurements of 3D captions.
    if(this.startFree()) { this.holdRoutes(); this.returnPending=done; }
  }

  private cancelReturn(keepGlide = false): void {
    if(!keepGlide)this.stopGlide();
    this.canvas.ownerDocument.defaultView?.cancelAnimationFrame(this.returnFrame);
    this.returnFrame=0;
    this.returnPending=undefined;
    this.returning=undefined;
  }

  private beginReturn(): void {
    const {free,presentation,crop,returnPending:done}=this;
    if(!free||!presentation||!crop||!done)return;
    this.returnPending=undefined;
    const box=this.viewport.layoutSize();
    const target=plan3dCamera(presentation.preset,presentation.bounds,presentation.content,
      presentation.cameraHeight??presentation.sectionHeight,crop);
    const destination=new Plan3dFreeCamera(target,RENDER_UNITS_PER_CM,
      presentation.content,box.width/box.height);
    this.animateFreeTo(destination.state(),()=>{this.resetFree();done();},true,true);
  }

  /** One interruptible pose animation for fit commands and camera restoration. */
  private animateFreeTo(to:FreeCameraState,done:()=>void,animate=true,preset=false): void {
    const free=this.free;if(!free)return;
    const win=this.canvas.ownerDocument.defaultView;
    this.clearSettle();
    const motion=this.returning={from:free.state(),to,done,preset};
    const paint=(progress:number)=>{
      const size=this.viewport.layoutSize();
      free.interpolate(motion.from,motion.to,progress,size.width/size.height);
      if(this.freeNavigation)this.freeNavigation.pose=free.state();
      this.draw(true,progress<1);
    };
    if(!animate||!win||win.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.returning=undefined;paint(1);done();return;
    }
    this.holdRoutes();
    const elapsed = spatialCameraTimeline(() => this.now());
    const tick=(now:number)=>{
      this.returnFrame=0;
      if(this.disposed||this.returning!==motion||!this.free)return;
      const progress=Math.min(1,elapsed(now)/SPATIAL_CAMERA_TRANSITION_MS);
      if(progress>=1) {
        this.returning=undefined;paint(1);motion.done();return;
      }
      const eased=progress*progress*(3-2*progress);
      paint(eased);
      this.returnFrame=win.requestAnimationFrame(tick);
    };
    this.returnFrame=win.requestAnimationFrame(tick);
  }

  fitRoom(bounds:ViewRect,animate=true,viewport?:ViewRect): boolean {
    if(!this.presentation)return false;
    this.cancelReturn();
    this.saveFreePose = false;
    const free=this.startFree();if(!free)return false;
    const box=this.canvas.getBoundingClientRect(),aspect=box.width/box.height;
    const destination=new Plan3dFreeCamera(free.camera,RENDER_UNITS_PER_CM,
      this.presentation.content,aspect,free.state());
    destination.fit(bounds,this.presentation.sectionHeight,true,aspect,viewport);
    this.animateFreeTo(destination.state(),()=>{},animate);
    return true;
  }

  fitFree(bounds:ViewRect,viewport?:ViewRect): boolean {
    const { free, presentation } = this;
    if (!free || !presentation) return false;
    this.cancelReturn();
    const from = free.state();
    const fitted = new Plan3dFreeCamera(free.camera, RENDER_UNITS_PER_CM,
      presentation.content, from.aspect, from);
    fitted.fit(bounds, presentation.sectionHeight, false, undefined, viewport);
    const target = fitted.state();
    this.saveFreePose = true;
    if (this.matchesFreeCameraTarget(target)) this.draw(true);
    else this.animateFreeTo(target, () => {});
    return true;
  }

  constructor(readonly canvas: HTMLCanvasElement, readonly view: SVGSVGElement,
    private readonly normalOffset: number, private readonly onFailure: (phase: Plan3dFailurePhase) => void,
    onPaint: (markers: ReadonlySet<string>, outlines: ReadonlySet<string>, complete: boolean, stamp?: string) => void,
    onOutput?: (event: Plan3dOutputEvent) => void, onRefine?: (pending: boolean) => void) {
    const document = canvas.ownerDocument;
    this.world = this.allocateWorld();
    this.captions = new Plan3dCaptionLayer(document);
    this.world.addViewOverlay(this.captions.group);
    try {
      this.viewport = new Plan3dViewport(canvas, phase => this.fail(phase), (frame) => {
        if (canvas.hasAttribute('data-hp-plan-3d-ready') || frame.complete)
          onPaint(this.markerIds, this.outlineMembers, !!frame.complete, frame.stamp);
        if (!frame.motion && canvas.hasAttribute('data-hp-plan-3d-ready')) this.routesPainted(frame.camera);
        if (frame.complete && !frame.motion && this.saveFreePose && this.free
            && !this.held && !this.orbiting && !this.goal && !this.returning && !this.returnPending) {
          this.saveFreePose = false;
          this.freeNavigation?.settled?.(this.free.state());
        }
        if (frame.complete && this.deferredStartupAnimation !== undefined) {
          const live = this.deferredStartupAnimation;
          this.deferredStartupAnimation = undefined;
          this.scheduleAnimation(live, this.now());
        }
      }, () => {
        this.captionsDirty = true;
        this.dirtyProjection = true;
        // A new size or a visible tab needs the picture even during a switch.
        this.outgoing = false;
        this.draw();
      }, (event) => {
        if (event === 'webgl-lost') this.world.invalidatePhysicalShadows();
        if (event === 'webgl-lost' || event === 'canvas-lost') {
          this.clearParked();
          this.zigbeeRoutes?.hide();
          this.routeSceneDirty = true;
          this.cancelAnimation();
          this.cancelCameraDraw();
        }
        onOutput?.(event);
      }, onRefine);
    } catch (error) {
      this.captions.dispose();
      this.world.dispose();
      throw error;
    }
    document.addEventListener('visibilitychange', this.visibilityChanged);
    document.defaultView?.addEventListener('scroll', this.viewportMoved, true);
  }

  get keepsFullPixels(): boolean { return this.viewport.keepsFullPixels; }
  get outputBlocked(): boolean { return this.viewport.blocked; }
  get outputFacts() { return this.viewport.facts; }
  set fullMotion(on: boolean) { this.viewport.fullMotion = on; }
  layoutSize() { return this.viewport.layoutSize(); }

  /** Replaying an unchanged, retained DOM scene can prove the new recovery
   * generation after an actual copy, without replacing the on-screen DOM. */
  retagRetained(stamp: string): void { this.stamp = stamp; }

  present(presentation: Plan3dPresentation, crop: ViewRect, markers: readonly Plan3dMarker[] = [],
    outlines: readonly Plan3dOutline[] = [], stamp?: string,
    changed: true | ReadonlySet<HTMLElement> = true, sceneChanged = true): void {
    if (this.disposed) return;
    const doc = this.canvas.ownerDocument;
    const win = doc.defaultView;
    if (!this.presentation && win && (this.startupGeometry || (presentation.world.stairs?.length ?? 0) >= COLD_STAIR_DEFER_COUNT)) {
      this.crop = crop;
      this.startupGeometry ??= new Plan3dStartupGeometry(win, () => doc.hidden);
      this.startupGeometry.submit(() => {
        this.startupGeometry = undefined;
        // A camera-only update can replace the crop while the plan is held.
        this.presentNow(presentation, this.crop ?? crop, markers, outlines, stamp, true, true, true);
      });
      return;
    }
    this.presentNow(presentation, crop, markers, outlines, stamp, changed, sceneChanged);
  }

  private presentNow(presentation: Plan3dPresentation, crop: ViewRect, markers: readonly Plan3dMarker[],
    outlines: readonly Plan3dOutline[], stamp: string | undefined, changed: true | ReadonlySet<HTMLElement>,
    sceneChanged: boolean, deferDraw = false): void {
    this.outgoing = this.missedRedraw = false;
    try {
      if (this.switchWorld(presentation)) sceneChanged = changed = true;
      if (sceneChanged || !this.presentation) {
        presentation = this.residentInput(presentation);
        const now = this.now();
        this.light.set(presentation.world.lights, presentation.lightScope ?? '', now,
          presentation.animateLights === true, presentation.world.sky, presentation.aperturesEnabled);
        const animateGates = !!this.presentation && this.presentation.navigation === presentation.navigation
          && presentation.animateLights !== false
          && !this.canvas.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const cameraCut = presentation.world.display.lowerWalls3d;
        const lighting = this.light.frame(now);
        this.world.setLightingTransition(lighting.active);
        const input = { ...presentation.world, cameraCut, lights: lighting.sources, sky: this.light.skyAt(now) };
        this.world.present(input, now, animateGates);
        this.world.presentRoomHover(presentation.world.roomHover, presentation.world.visualScale, presentation.sectionHeight);
      }
      this.world.presentOutlines(outlines, presentation.sectionHeight);
      const contrast = !!presentation.world.contrastColors;
      this.world.presentContacts(presentation.world.physical.floor, presentation.bounds,
        contrast ? [] : presentation.labelShadows ?? []);
      this.outlineMembers = new Set(outlines.filter(outline => outline.outline).flatMap(outline => outline.members));
      this.presentation = presentation;
      if (this.captionsDirty !== true) this.captionsDirty = changed === true ? true
        : new Set([...(this.captionsDirty ?? []), ...changed]);
      this.dirtyProjection = sceneChanged || this.frame?.motion || this.navigationFrame || this.orbiting || this.goal
        || this.returning || this.returnPending ? true : changed;
      if(this.freeNavigation!==presentation.navigation) {
        this.cancelReturn();
        this.freeNavigation=presentation.navigation;this.free=undefined;this.saveFreePose=false;
        if(presentation.navigation?.pose) {
          const box=this.viewport.layoutSize();
          this.free=new Plan3dFreeCamera(plan3dCamera(presentation.preset,presentation.bounds,presentation.content,
            presentation.cameraHeight??presentation.sectionHeight,crop),RENDER_UNITS_PER_CM,
            presentation.content,box.width/box.height,presentation.navigation.pose);
        }
      }
      if (sceneChanged) {
        this.occluders=[];
        this.world.scene.traverseVisible(object=>{
          // Model coverage comes from GPU picking, including texture cutouts.
          if(object instanceof Mesh && object.parent!==this.world.joinedCut && !object.userData.plan3dModel && object.parent?.parent !== this.world.gateLifts && !object.userData.plan3dPick?.id && object.userData.plan3dPick?.occludes !== false) {
            const materials=Array.isArray(object.material)?object.material:[object.material];
            if(materials.some(material=>material.visible&&(!material.transparent||material.opacity>=1)))this.occluders.push(object);
          }
        });
      }
      this.routeSceneDirty ||= sceneChanged || this.markers !== markers;
      if (this.routeSceneDirty) this.zigbeeRoutes?.hide();
      this.markers = markers;
      this.markerIds = new Set(markers.map(marker => marker.id));
      this.crop = crop;
      this.stamp = stamp;
      this.beginReturn();
      // The first complete paint still goes through the normal viewport
      // and shader gate, after committing geometry for the latest request.
      if (deferDraw) this.queueCameraDraw(false);
      else this.draw(true);
    } catch (error) {
      this.fail(plan3dFailurePhase(error, 'resource'));
    }
  }

  paintCamera(crop: ViewRect): void {
    const previous = this.crop;
    if (previous && crop.x === previous.x && crop.y === previous.y && crop.w === previous.w && crop.h === previous.h) return;
    this.crop = crop;
    this.queueCameraDraw(true);
  }

  /** Nobody follows the vacuums now: their next movement is another one. */
  stopVacuumPucks(): void { this.animated.vacuum = false; }

  /** Move existing prisms (and their pick geometry), without rebuilding the atlas or the floor. */
  moveVacuumPucks(centers: ReadonlyMap<string, PlanPoint>, moving = false): void {
    if (!this.frame || this.disposed || this.viewport.blocked) { this.animated.vacuum = false; return; }
    if (this.outgoing) { this.animated.vacuum = false; this.missedRedraw = true; return; }
    let moved = false;
    for (const marker of this.markers) {
      const center = centers.get(marker.id);
      if (!center || Math.hypot(center[0] - marker.center[0], center[1] - marker.center[1]) < .01) continue;
      // Keep the next full draw in sync without invalidating the marker-list identity.
      marker.center = center;
      this.world.moveVacuumCore(marker.id, center);
      moved = true;
    }
    this.animating('vacuum', moving, moving || moved);
    // The pending first frame of this floor draws the moved core itself.
    if (moved && !this.viewport.awaitsFirstFrame) this.viewport.present({ ...this.frame, animated: true }, true);
  }

  /** DOM hit ownership is live, not a Lit update. Refresh only the two
   * faces whose CSS hover state actually changed, using the current crop. */
  refreshMarkerFaces(elements: readonly (Element | null)[]): void {
    const preset = this.presentation?.preset;
    if (!preset || this.disposed) return;
    let changed = false;
    const markers = this.markers.map(marker => {
      const element = elements.find((node): node is HTMLElement =>
        node instanceof HTMLElement && node.hasAttribute('data-hp-3d-native') && node.dataset.id === marker.id);
      if (!element) return marker;
      const faces = readPlan3dMarkerFaces(element, marker.faces, preset.rotDeg);
      if (!faces) return marker;
      changed = true;
      marker.faces = faces;
      return marker;
    });
    if (!changed) return;
    this.markers = markers;
    this.draw();
  }

  private draw(immediate = false, cameraOnly = false): void {
    const started=this.now();
    const { presentation, crop } = this;
    if (this.disposed || !presentation || !crop) return;
    if (this.outgoing) { this.missedRedraw = true; return; }
    // Hover and asynchronous asset callbacks can arrive between input and
    // the queued camera paint. They must not move visible fallback/SVG
    // ink to the future pose while the canvas still shows the old one.
    if (!immediate && this.free) {
      this.queueCameraDraw(cameraOnly);
      return;
    }
    if (immediate) this.cancelCameraDraw();
    try {
      if (!(crop.w > 0 && crop.h > 0)) return;
      const { bounds, content, preset, sectionHeight, cameraHeight = sectionHeight } = presentation;
      const box=this.viewport.layoutSize();
      const projection = this.dirtyProjection;
      this.dirtyProjection = true;
      if(!cameraOnly && projection === true) {
        // Geometry bounds are retained through navigation; only eight box
        // corners are transformed per camera frame, never the model vertices.
        this.depthBounds.makeEmpty();
        // The shadow on the background is not part of the house: it must not hold
        // back the home arrow or the near plane.
        for(const bounds of snapshotBoxes(this.world.scene, this.zigbeeRoutes?.group, this.world.ground))this.depthBounds.union(bounds);
        // Keep the full height in the frustum, even on the first frame
        // before the camera has chosen the visible part of each wall.
        if(this.world.cut)for(const w of this.world.cut.walls.values()){
          this.depthBounds.max.y=Math.max(this.depthBounds.max.y,w.full);
        }
      }
      const camera = this.free?.update(box.width/box.height,this.depthBounds,this.world.groundBounds) ?? plan3dCamera(preset, bounds, content, cameraHeight, crop);
      const moving=cameraOnly||this.orbiting||this.held||this.zooming||!!this.goal||!!this.returning||!!this.returnPending;
      if(this.world.cut){
        const reduced=this.canvas.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches??false;
        this.world.cut.pose(camera,moving,reduced,this.now(),this.free?.wallCutDirection(this.wallCutDirection));
      }
      // The next camera cannot carry the previous frame's hover into its first copy.
      if (!this.routeCameraMatches(camera)) this.zigbeeRoutes?.hide();
      if (presentation.world.floorInk?.detail && !this.viewport.blocked) {
        const pixels = this.viewport.pixelSize();
        this.world.scheduleFloorDetail(camera, pixels, [pixels.width, pixels.height,
          ...camera.projectionMatrix.elements, ...camera.matrixWorldInverse.elements].join('|'));
      }
      // Reconcile projected glyph density after motion settles, not on every
      // gesture tick. Free-camera pose is independent of the authored crop.
      const raster = cameraOnly ? undefined : { camera, ...this.viewport.pixelSize() };
      let rasterMoved = false;
      if (raster) {
        const { width, height } = raster;
        const markerFrame = [width, height, ...camera.projectionMatrix.elements, ...camera.matrixWorldInverse.elements].join('|');
        rasterMoved = markerFrame !== this.markerFrame;
        if (rasterMoved || this.markers !== this.paintedMarkers) {
          this.markerFrame = markerFrame;
          this.paintedMarkers = this.markers;
          this.world.presentMarkers(this.markers, width / crop.w, raster);
        }
      }
      const stage=this.canvas.closest('.stage');
      // One caption owner in presets, during animation and in free orbit.
      // Switching back to DOM ink at a preset boundary caused LQI flashes.
      stage?.setAttribute('data-hp-3d-captions','');
      this.projectOverlays(camera, cameraOnly, projection);
      this.positionHomeArrow(stage, camera);
      stage?.setAttribute('data-hp-floor-ink',JSON.stringify(this.world.floorInkDiagnostic));
      this.captions.group.visible=true;
      if(stage) {
        if(this.captionsDirty) {
          this.captions.present(stage, box.width/crop.w, this.now(), this.captionsDirty, this.markers, raster);
          this.captionsDirty=undefined;
        } else if (raster && rasterMoved) this.captions.refine(stage, raster);
        this.captions.update(box.height,box.width/crop.w,this.now());
      }
      stage?.setAttribute('data-hp-3d-room-captions','');
      if (!cameraOnly) {
        const now = this.now();
        this.paintedRing = this.captions.animated(now);
        this.scheduleAnimation(this.updateLights(now), now);
      }
      this.frame = {
        scene: this.world.scene, camera, motion: cameraOnly, moving, sectionHeight: this.free && camera.position.y<sectionHeight ? 0 : sectionHeight,
        complete: !this.world.loading, holdIncomplete: presentation.retainPreviousFrame,
        stamp: cameraOnly ? undefined : this.stamp,
      };
      this.world.cameraMoving = cameraOnly;
      this.viewport.present(this.frame, immediate);
      if(cameraOnly&&immediate&&this.free) {
        this.cameraFrameTimes.push(Math.round((this.now()-started)*10)/10);
        if(this.cameraFrameTimes.length>60)this.cameraFrameTimes.shift();
        stage?.setAttribute('data-hp-camera-frame-ms',JSON.stringify(this.cameraFrameTimes));
      }
    } catch (error) {
      this.fail(plan3dFailurePhase(error, 'first-frame'));
    }
  }

  private projectOverlays(camera:Camera,cameraOnly=false, changed: true | ReadonlySet<HTMLElement> = true): void {
    const stage=this.canvas.closest('.stage');
    stage?.toggleAttribute('data-hp-free-camera',!!this.free);
    if(!this.presentation||!this.crop)return;
    const box=this.viewport.layoutSize(),point=new Vector3(),target=new Vector3();
    if (this.free && stage) {
      for (const plane of stage.querySelectorAll<HTMLElement>('.vactrail[data-hp-iso-perspective-floor],[data-hp-3d-led-plane]')) {
        this.projectPlanSvg(plane, camera, box.width, box.height, Number(plane.getAttribute('data-hp-3d-led-plane')));
      }
    }
    const unit=box.width/this.crop.w;
    const moving = cameraOnly && !!this.free;
    stage?.toggleAttribute('data-hp-3d-overlay-motion', moving);
    const elements = changed === true ? stage?.querySelectorAll<HTMLElement>('[data-hp-world]') ?? []
      : [...changed].filter(element => element.hasAttribute('data-hp-world') && stage?.contains(element));
    for(const element of elements) {
      const room=element.classList.contains('roomlabel');
      // These hit targets have no moving DOM ink. Their pixels and pointer
      // ownership come from the painted camera; only keyboard focus needs
      // the DOM position while moving. Settle reprojects every target.
      if (moving && (room || element.hasAttribute('data-hp-3d-native') || (element.classList.contains('lamp-target') && !element.childElementCount)) && !element.matches(':focus-within')) continue;
      const lampBox = element.dataset.hpLampBox?.split(',').map(Number);
      if (lampBox) {
        // #1778: the badge sits on the corner of the painted silhouette, never over the body.
        const { right, top, behind } = projectBox(lampBox, camera);
        element.toggleAttribute('data-hp-free-hidden', behind || right < -2 || right > 102 || top < -2 || top > 102);
        // Half way out from the axis: beside the rod of a pendant and beside a shade alike.
        point.set((lampBox[0] + lampBox[1]) / 2, lampBox[3], (lampBox[4] + lampBox[5]) / 2).project(camera);
        element.style.setProperty('--hp-free-x', `${((point.x + 1) * 50 + right) / 2}%`);
        element.style.setProperty('--hp-free-y', `${top}%`);
        continue;
      }
      const [x,z,worldHeight]=element.dataset.hpWorld!.split(',').map(Number);
      if(!Number.isFinite(x+z+worldHeight))continue;
      target.set(x,worldHeight,z);point.copy(target).project(camera);
      const depth=target.clone().applyMatrix4(camera.matrixWorldInverse).z;
      let visible=depth < 0 && point.z>=-1 && point.z<=1 && Math.abs(point.x)<1.2 && Math.abs(point.y)<1.2;
      // Only settle the invisible DOM hit targets. Visible caption fragments
      // use the GPU depth buffer, including partial occlusion below the anchor.
      if(visible && !cameraOnly && !element.classList.contains('dev')) {
        const direction=target.clone().sub(camera.position),distance=direction.length();
        this.ray.set(camera.position,direction.normalize());this.ray.far=Math.max(0,distance-.5);
        visible = !this.ray.intersectObjects(this.occluders, false).some(hit=>hit.object.visible)
          && !this.ray.intersectObject(this.world.gateLifts, true).length
          // #1777: the camera copy of the walls, at its current height.
          && !(this.world.joinedCut.visible && this.ray.intersectObject(this.world.joinedCut, true).some(({object})=>
            object instanceof Mesh && object.visible && (Array.isArray(object.material) ? object.material : [object.material])
              .some(material=>material.visible && (!material.transparent || material.opacity >= 1))));
      }
      element.toggleAttribute('data-hp-free-hidden',!visible);
      element.style.setProperty('--hp-free-x',`${(point.x+1)*50}%`);
      element.style.setProperty('--hp-free-y',`${(1-point.y)*50}%`);
      const scale=Math.max(.05,Math.min(1.5,box.height*camera.projectionMatrix.elements[5]/(-2*depth)/unit));
      element.style.setProperty('--hp-free-scale',String(scale));
      if (room) {
        const plane = plan3dLabelPlane(camera, [x, worldHeight, z], unit, box.width, box.height);
        element.style.setProperty('--hp-room-world-plane', `matrix3d(${plane.join(',')})`);
        // Cancel the label plane on its invisible hit floor. The label and
        // its actions stay on the physical plane, but the touch floor does not shrink.
        const hit = this.roomHitProjection.fromArray(plane);
        if (Math.abs(hit.determinant()) > 1e-8) {
          element.style.setProperty('--hp-room-world-hit-plane', `matrix3d(${hit.invert().elements.join(',')})`);
        } else {
          element.style.removeProperty('--hp-room-world-hit-plane');
        }
      }
    }
  }

  private projectPlanSvg(plane: HTMLElement, camera: Camera, width: number, height: number, elevation: number): void {
    const svg = plane.querySelector<SVGSVGElement>('svg');
    const transforms = svg?.querySelector<SVGGElement>(':scope > g')?.transform.baseVal;
    if (!svg || !transforms?.numberOfItems || width <= 0 || height <= 0) return;
    const view = svg.viewBox.baseVal;
    if (!(view.width > 0 && view.height > 0)) return;

    // The existing SVG keeps the preset's affine floor coordinates, which
    // also drive the live trail tip and SVG inputs. Replace the outer lens,
    // undoing the affine step before applying the physical camera.
    const transform = transforms.getItem(0).matrix;
    const { a, b, c, d, e, f } = transform.inverse();
    const sx = view.width / width, sy = view.height / height;
    const localToWorld = new Matrix4().set(
      a * sx, c * sy, 0, a * view.x + c * view.y + e,
      0, 0, 1, elevation,
      b * sx, d * sy, 0, b * view.x + d * view.y + f,
      0, 0, 0, 1,
    );
    const m = this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(localToWorld).elements;
    const normal = Math.max(1, Math.abs(m[15]), Math.abs(m[3] * width), Math.abs(m[7] * height));
    const column = (i: number) => [(m[i] + m[i + 3]) * width / (2 * normal),
      (m[i + 3] - m[i + 1]) * height / (2 * normal), 0, m[i + 3] / normal];
    const css = [...column(0), ...column(4), 0, 0, 1, 0, ...column(12)];
    plane.style.setProperty('--hp-plan-3d-svg-plane', 'matrix3d(' + css.join(',') + ')');
    if (!plane.classList.contains('vactrail')) return;
    // The stage's screen-space clip is too late to bound the raster tiles of
    // a projectively transformed trail. Work in the untransformed SVG instead.
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const [x, y] of plan3dFloorFrustum(camera, elevation, 8 / width, 8 / height)) {
      const lx = (transform.a * x + transform.c * y + transform.e - view.x) / sx;
      const ly = (transform.b * x + transform.d * y + transform.f - view.y) / sy;
      if (!Number.isFinite(lx) || !Number.isFinite(ly)) continue;
      left = Math.min(left, lx); right = Math.max(right, lx);
      top = Math.min(top, ly); bottom = Math.max(bottom, ly);
    }
    const clipProperty = '--hp-plan-3d-vacuum-clip';
    const spanX = right - left, spanY = bottom - top;
    if (!(spanX > 0 && spanY > 0)) {
      if (plane.style.getPropertyValue(clipProperty) !== 'inset(50%)') plane.style.setProperty(clipProperty, 'inset(50%)');
      this.vacuumRasterClips.delete(plane);
      return;
    }
    // Keep limited overscan so camera-only paints do not invalidate the SVG
    // mask each frame. Shrink an old oversized raster when the camera zooms in.
    const padX = Math.min(width, Math.max(32, spanX / 3));
    const padY = Math.min(height, Math.max(32, spanY / 3));
    const previous = this.vacuumRasterClips.get(plane);
    if (previous?.width === width && previous.height === height
      && left >= previous.left && top >= previous.top && right <= previous.right && bottom <= previous.bottom
      && previous.right - previous.left <= 2 * spanX + 2 * padX
      && previous.bottom - previous.top <= 2 * spanY + 2 * padY
      && plane.style.getPropertyValue(clipProperty)) return;
    left = Math.floor(left - padX); right = Math.ceil(right + padX);
    top = Math.floor(top - padY); bottom = Math.ceil(bottom + padY);
    this.vacuumRasterClips.set(plane, { left, top, right, bottom, width, height });
    plane.style.setProperty(clipProperty, `inset(${top}px ${width - right}px ${height - bottom}px ${left}px)`);
  }

  private positionHomeArrow(stage: Element | null, camera: Camera): void {
    const arrow = stage?.querySelector<HTMLButtonElement>('[data-hp-3d-home]');
    if (!arrow) return;
    if (!this.free || this.depthBounds.isEmpty()) { arrow.hidden = true; return; }
    this.cameraFrustum.setFromProjectionMatrix(this.viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    arrow.hidden = this.cameraFrustum.intersectsBox(this.depthBounds);
    if (arrow.hidden) return;
    const eye = this.depthBounds.getCenter(new Vector3()).applyMatrix4(camera.matrixWorldInverse);
    const x = eye.x * camera.projectionMatrix.elements[0], y = -eye.y * camera.projectionMatrix.elements[5];
    const scale = 45 / Math.max(Math.abs(x), Math.abs(y), 1e-8);
    arrow.style.left = `${50 + (x || y ? x * scale : -45)}%`;
    arrow.style.top = `${50 + y * scale}%`;
    const icon = arrow.firstElementChild as HTMLElement | null;
    if (icon) icon.style.transform = `rotate(${(x || y ? Math.atan2(y, x) : Math.PI) * 180 / Math.PI}deg)`;
  }

  private now(): number { return this.canvas.ownerDocument.defaultView?.performance.now() ?? 0; }

  private updateLights(now = this.now()): boolean {
    const state = this.light.frame(now);
    this.world.setLightingTransition(state.active);
    this.world.presentLights(state.sources, this.light.skyAt(now));
    if(this.world.cut?.active)this.lastExactPick=undefined;
    const movingWalls=this.world.tickCut(now);
    const alerts = this.world.animateLampAlerts(now);
    const paint = this.world.animatePaintOutline(now) || alerts;
    const live = this.world.drawGateLifts(now) || movingWalls || state.active || paint;
    return live;
  }

  private cancelAnimation(): void {
    const win = this.canvas.ownerDocument.defaultView;
    win?.cancelAnimationFrame(this.animate);
    win?.clearTimeout(this.animationTimer);
    this.animate = this.animationTimer = 0;
  }

  /** Lights and vacuums share one animation rate: a series starts when the first of them moves. */
  private animating(source: 'light' | 'vacuum', live: boolean, paints = live): void {
    if (paints && !this.animated.light && !this.animated.vacuum) this.viewport.beginAnimation();
    this.animated[source] = live;
  }

  private scheduleAnimation(live: boolean, now: number): void {
    const document = this.canvas.ownerDocument, win = document.defaultView;
    const ring = this.captions.animated(now) || this.paintedRing;
    this.animating('light', live);
    if ((!live && !ring) || !win || document.hidden || this.viewport.blocked || this.disposed) {
      this.deferredStartupAnimation = undefined;
      this.cancelAnimation();
      return;
    }
    if (this.viewport.awaitsFirstFrame) {
      // Do not supersede each pending startup frame with an invisible animation tick.
      // A real scene/asset update can still replace the candidate.
      this.deferredStartupAnimation = live;
      return;
    }
    // Lighting, lifting gates and camera continue at their ordinary cadence.
    // Only the idle ring is bounded; its shader still uses actual time.
    if (live && this.animationTimer) {
      win.clearTimeout(this.animationTimer);
      this.animationTimer = 0;
    }
    if (this.animate || this.animationTimer) return;
    const wait = live ? 0 : this.lastRingPaint + 50 - now;
    if (wait > 0) {
      this.animationTimer = win.setTimeout(() => {
        this.animationTimer = 0;
        this.scheduleAnimation(false, this.now());
      }, wait);
      return;
    }
    this.animate = win.requestAnimationFrame(() => {
      this.animate = 0;
      if (this.disposed || !this.frame || document.hidden || this.viewport.blocked) return;
      const time = this.now(), { width, height } = this.viewport.layoutSize();
      try {
        this.captions.update(height, width / (this.crop?.w ?? 1), time);
        const lighting = this.updateLights(time);
        this.animating('light', lighting || live);
        if (lighting || live) this.viewport.present({ ...this.frame, animated: true });
        else if (!this.frame.motion && !this.navigationFrame && time - this.lastRingPaint >= 50) {
          this.lastRingPaint = time;
          // Present in this animation callback, rather than queueing a
          // second RAF whose interval could differ from the tracked time.
          this.viewport.paintPulse(this.frame, this.captions.pulseRings);
        }
        this.paintedRing = this.captions.animated(time);
        this.scheduleAnimation(lighting, time);
      } catch { this.fail(); }
    });
  }

  /** Project the same sloping centre line as the mesh and check its visibility. */
  pickRibbon(clientX: number, clientY: number, { touch = false, hover = false } = {}): string | undefined {
    const ribbons = this.presentation?.world.ribbons;
    if (!ribbons?.length || !this.canvas.hasAttribute('data-hp-plan-3d-ready')) return;
    const box = this.canvas.getBoundingClientRect();
    const x = clientX - box.left, y = clientY - box.top;
    const u = x / box.width, v = y / box.height;
    const frame = this.viewport.interactiveFrame(u, v);
    if (!frame) return;
    const exact = hover ? undefined : this.exactPick(u, v);
    if (exact && !exact.startsWith('stair:')) return ribbons.some(r => r.owner === exact) ? exact : undefined;
    const margin = touch ? LED_HIT_MIN_CSS_PX : 16;
    let best = margin * margin;
    let nearest: { id: string; u: number; v: number; depth: number } | undefined;
    for (const r of ribbons) {
      if (!r.owner) continue;
      const points = r.levels && r.anchors ? r.anchors : r.path.points;
      const axis = (r.height ?? frame.sectionHeight ?? 0) - r.depth + r.width / 2;
      const project = (i: number) => {
        const p = new Vector3(points[i][0], r.levels?.[i] ?? axis, points[i][1]).project(frame.camera);
        if (p.z < -1 || p.z > 1) return;
        return { x: (1 + p.x) * box.width / 2, y: (1 - p.y) * box.height / 2, depth: p.z };
      };
      if (points.length < 2) continue;
      let a = project(0);
      for (let i = 1; i < points.length + Number(r.path.closed); i++) {
        const b = project(i % points.length);
        if (a && b) {
          const dx = b.x - a.x, dy = b.y - a.y;
          const t = Math.max(0, Math.min(1, ((x-a.x)*dx + (y-a.y)*dy) / (dx*dx + dy*dy || 1)));
          const px = a.x + dx*t, py = a.y + dy*t;
          const d = (x-px)**2 + (y-py)**2;
          if (d <= best) {
            best = d;
            nearest = { id: r.owner, u: px / box.width, v: py / box.height, depth: a.depth + (b.depth - a.depth) * t };
          }
        }
        a = b;
      }
    }
    if (!nearest) return;
    const hit = hover ? this.exactPick(u, v) : exact;
    if (hit && !hit.startsWith('stair:')) return ribbons.some(r => r.owner === hit) ? hit : undefined;
    if (this.viewport.pick(nearest.u, nearest.v) !== nearest.id) return;
    // A solid pixel shrinks the hit area only if its geometry is in front of the strip.
    if (hit === null && this.viewport.pick(u, v, nearest.depth) === null) return;
    return nearest.id;
  }

  pick(clientX: number, clientY: number): string | undefined {
    const box = this.canvas.getBoundingClientRect();
    const x = (clientX - box.left) / box.width, y = (clientY - box.top) / box.height;
    const exact = this.exactPick(x, y);
    const frame = this.viewport.interactiveFrame(x, y);
    if (typeof exact === 'string' || !frame) return exact ?? undefined;
    // Keep an accessible fallback around tiny bodies, only after the actual
    // visible output had no other target. Do not extend hits through masonry.
    const { camera } = frame;
    const candidates = this.markers.flatMap(marker => {
      const top = marker.height;
      const p = new Vector3(marker.center[0], top, marker.center[1]).project(camera);
      if (p.z < -1 || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return [];
      const u = (p.x + 1) / 2, v = (1 - p.y) / 2;
      const dx = (u - x) * box.width, dy = (v - y) * box.height;
      return Math.abs(dx) <= 22 && Math.abs(dy) <= 22 ? [{ id: marker.id, top, u, v, distance: dx * dx + dy * dy }] : [];
    }).sort((a, b) => a.distance - b.distance);
    for (const candidate of candidates) {
      const at = plan3dPointAtHeight(camera, x, y, candidate.top);
      if (!at) continue;
      const target = new Vector3(at[0], candidate.top, at[1]);
      if (this.occludedAt(camera, target) || this.viewport.pick(candidate.u, candidate.v) !== candidate.id) continue;
      // Furniture behind a visible device must not shrink its touch target.
      if (exact === null && this.viewport.pick(x, y, target.project(camera).z) === null) continue;
      return candidate.id;
    }
    return undefined;
  }

  /** Topology only follows a hit on the copied pixels. Keep the larger click
   * target in pick() for accessibility and ordinary device actions. */
  pickPaintedDevice(clientX: number, clientY: number): string | undefined {
    if (!this.canvas.hasAttribute('data-hp-plan-3d-ready')) return;
    const box = this.canvas.getBoundingClientRect();
    return this.exactPick((clientX - box.left) / box.width, (clientY - box.top) / box.height) ?? undefined;
  }

  /** Whether a pointer is within `reach` pixels of the painted rectangle of a box: x, height and depth, low and high. */
  nearBox(bounds: readonly number[], clientX: number, clientY: number, reach: number): boolean {
    const box = this.canvas.getBoundingClientRect();
    const frame = this.viewport.interactiveFrame((clientX - box.left) / box.width, (clientY - box.top) / box.height);
    if (!frame) return false;
    const seen = projectBox(bounds, frame.camera), dx = reach / box.width * 100, dy = reach / box.height * 100;
    const x = (clientX - box.left) / box.width * 100, y = (clientY - box.top) / box.height * 100;
    // A corner behind the camera has no place on the screen; the exact probes decide then.
    return seen.behind || x >= seen.left - dx && x <= seen.right + dx && y >= seen.top - dy && y <= seen.bottom + dy;
  }

  private exactPick(x: number, y: number): string | null | undefined {
    const frame = this.viewport.interactiveFrame(x, y);
    if (!frame) return;
    const last = this.lastExactPick;
    if (last?.frame === frame && last.x === x && last.y === y) return last.id;
    const id = this.viewport.pick(x, y);
    this.lastExactPick = { frame, x, y, id };
    return id;
  }

  paintPick(clientX: number, clientY: number): PaintWorldHit | undefined {
    if (!this.canvas.hasAttribute('data-hp-plan-3d-ready')) return;
    const box = this.canvas.getBoundingClientRect();
    const x = (clientX - box.left) / box.width, y = (clientY - box.top) / box.height;
    const frame = this.viewport.interactiveFrame(x, y);
    if (!frame) return;
    this.ray.far = Infinity;
    this.ray.setFromCamera(new Vector2(x * 2 - 1, 1 - y * 2), frame.camera);
    const hits = this.ray.intersectObjects(this.world.paintPickMeshes(), false);
    for (const hit of hits) {
      if (!hit.face) continue;
      const mesh = hit.object as Mesh;
      const paints = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      if (!paints[hit.face.materialIndex]?.visible) continue;
      const normal = hit.face.normal.clone().transformDirection(mesh.matrixWorld).toArray();
      const point = hit.point.toArray();
      const picked = mesh.userData.paintPick;
      if (picked?.kind === 'floor' || picked?.kind === 'wall') return { kind: picked.kind, point, normal };
      if (picked?.kind === 'opening' || picked?.kind === 'object') return { kind: picked.kind, id: picked.id, point, normal,
        approach: this.ray.ray.direction.clone().negate().toArray() };
      const id = mesh.userData.plan3dPick?.id;
      if (id) return { kind: 'object', id, point, normal };
    }
  }

  pointOnSection(clientX: number, clientY: number): PlanPoint | undefined {
    if (!this.canvas.hasAttribute('data-hp-plan-3d-ready')) return undefined;
    const box = this.canvas.getBoundingClientRect();
    const x = (clientX - box.left) / box.width, y = (clientY - box.top) / box.height;
    if (!this.free && !this.world.cut) return this.viewport.pointOnSection(x, y);
    const frame = this.viewport.interactiveFrame(x, y);
    if (!frame) return undefined;
    const { camera, sectionHeight } = frame;
    if(this.world.cut){
      const p=plan3dPointAtHeight(camera,x,y,0);
      if(p&&!this.occludedAt(camera,new Vector3(p[0],0,p[1])))return p;
    }
    if (sectionHeight && camera.position.y > sectionHeight) {
      const top = plan3dPointAtHeight(camera, x, y, sectionHeight);
      if (top) return top;
    }
    const floor = plan3dPointAtHeight(camera, x, y, 0);
    if (!floor) return undefined;
    return this.occludedAt(camera, new Vector3(floor[0], 0, floor[1])) ? undefined : floor;
  }

  private occludedAt(camera: Camera, target: Vector3): boolean {
    const delta = target.clone().sub(camera.position);
    this.ray.far = Math.max(0, delta.length() - .5);
    this.ray.set(camera.position, delta.normalize());
    const intersections = this.ray.intersectObjects(this.occluders, false);
    if(this.world.joinedCut.visible)this.ray.intersectObject(this.world.joinedCut,true,intersections);
    this.ray.intersectObject(this.world.gateLifts, true, intersections);
    return intersections.some(hit => {
      const mesh = hit.object as Mesh;
      if(!mesh.visible)return false;
      const material = Array.isArray(mesh.material) ? mesh.material[hit.face?.materialIndex ?? 0] : mesh.material;
      return material?.visible && (!material.transparent || material.opacity >= 1);
    });
  }

  presentRoomHover(input: Plan3dRoomHover | undefined): void {
    const frame = this.frame, presentation = this.presentation;
    if (!frame || !presentation || this.disposed || this.viewport.blocked) return;
    if (this.world.presentRoomHover(input, presentation.world.visualScale, presentation.sectionHeight))
      this.viewport.present({ ...frame });
  }

  screenCoreSilhouettes(ids: ReadonlySet<string>): readonly (readonly (readonly [number, number])[])[] {
    const camera = this.viewport.interactiveFrame(.5, .5)?.camera;
    if (!camera || !this.canvas.hasAttribute('data-hp-plan-3d-ready')) return [];
    return this.world.screenCoreSilhouettes(ids, camera, this.canvas.getBoundingClientRect());
  }

  private zigbeeAnchor(id: string, ribbonTop = true): ZigbeeWorldAnchor | undefined {
    const presentation = this.presentation;
    if (!presentation) return;
    const ribbon = presentation.world.ribbons?.find(item => item.owner === id);
    if (ribbon) {
      const axis = plan3dLedTubeAxis(ribbon, ribbon.height ?? presentation.sectionHeight);
      if (axis.length < 2) return;
      const closed = ribbon.path.closed && axis.length > 2;
      const segments = axis.slice(0, closed ? axis.length : -1).map((a, index) => {
        const b = axis[(index + 1) % axis.length];
        return { a, b, length: a.distanceTo(b) };
      });
      let half = segments.reduce((sum, segment) => sum + segment.length, 0) / 2;
      for (const { a, b, length } of segments) {
        if (length > 0 && half <= length) {
          const point = a.clone().lerp(b, half / length);
          // Arrow ink lifts off the tube, but the projected hit/tooltip
          // anchor stays on its centreline, never on a grazing edge.
          if (ribbonTop) point.y += ribbon.width / 2;
          return { point, clearance: 0 };
        }
        half -= length;
      }
      return;
    }
    const marker = this.paintedMarkers?.find(item => item.id === id);
    const face = marker?.faces[0];
    if (!marker || !face) return;
    return {
      point: new Vector3(marker.center[0] + (face.left + face.right) * marker.diameter / 2, marker.height,
        marker.center[1] + (face.top + face.bottom) * marker.diameter / 2),
      clearance: Math.max(face.right - face.left, face.bottom - face.top) * marker.diameter / 2,
    };
  }

  screenRouteAnchor(id: string): PlanPoint | undefined {
    const camera = this.viewport.interactiveFrame(.5, .5)?.camera;
    if (!camera || !this.canvas.hasAttribute('data-hp-plan-3d-ready')) return;
    const point = this.zigbeeAnchor(id, false)?.point.project(camera);
    if (!point || ![point.x, point.y, point.z].every(Number.isFinite) || point.z < -1 || point.z > 1) return;
    const box = this.canvas.getBoundingClientRect();
    return [box.left + (point.x + 1) * box.width / 2, box.top + (1 - point.y) * box.height / 2];
  }

  presentZigbeeRoutes(links: readonly ZigbeeNativeLink[]): void {
    if (this.disposed || !this.frame) return;
    const painted = this.viewport.interactiveFrame(.5, .5);
    const world = this.presentation?.world;
    if (!links.length || !world || this.routesMoving || this.routeSceneDirty || !painted || !this.routeCameraMatches(this.frame.camera)) {
      if (this.zigbeeRoutes?.clear()) this.viewport.present({ ...this.frame });
      return;
    }
    if (!this.zigbeeRoutes) {
      this.zigbeeRoutes = new Plan3dZigbeeRoutes();
      this.world.addViewOverlay(this.zigbeeRoutes.group);
    }
    const box = this.canvas.getBoundingClientRect();
    if (this.zigbeeRoutes.present(links, id => this.zigbeeAnchor(id), painted.camera, box,
      world.visualScale, world.contrastColors?.ink)) this.viewport.present({ ...this.frame });
  }

  async snapshot(presentation: Plan3dPresentation, view: ViewRect, size: readonly [number, number],
    signal: AbortSignal, portable: boolean): Promise<{ image: Blob | null; full?: { image: Blob; rect: ViewRect } }> {
    if (this.disposed || signal.aborted) return { image: null };
    const world = this.world.createSnapshotWorld();
    try {
      world.present(presentation.world);
      if (!await world.ready() || this.disposed || signal.aborted) return { image: null };
      const { bounds, content, preset, cameraHeight = presentation.sectionHeight } = presentation;
      const camera = plan3dCamera(preset, bounds, content, cameraHeight, view);
      const image = await this.viewport.snapshot({ scene: world.scene, camera }, { width: size[0], height: size[1] }, signal);
      if (signal.aborted || this.disposed) return { image: null };
      if (!portable) return { image };
      const rect = plan3dPaintBounds(camera, view, snapshotBoxes(world.scene));
      if (!rect) return { image };
      // Bounded independently of the source device's screen. The target
      // repositions and clips this image without a second GPU pass.
      const scale = 1500 / Math.max(rect.w, rect.h);
      const full = await this.viewport.snapshot({
        scene: world.scene, camera: plan3dCamera(preset, bounds, content, cameraHeight, rect),
      }, { width: Math.max(1, Math.round(rect.w * scale)), height: Math.max(1, Math.round(rect.h * scale)) }, signal);
      if (signal.aborted || this.disposed) return { image: null };
      return { image, full: full ? { image: full, rect } : undefined };
    } finally {
      world.dispose();
    }
  }

  private fail(phase: Plan3dFailurePhase = 'resource'): void {
    if (this.disposed) return;
    this.dispose();
    this.onFailure(phase);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.startupGeometry?.cancel();
    this.startupGeometry = undefined;
    this.cancelReturn();
    this.cancelCameraDraw();
    this.cancelAnimation();
    this.canvas.ownerDocument.defaultView?.clearTimeout(this.settle);
    this.canvas.ownerDocument.defaultView?.clearTimeout(this.zoomRest);
    this.canvas.ownerDocument.removeEventListener('visibilitychange', this.visibilityChanged);
    this.canvas.ownerDocument.defaultView?.removeEventListener('scroll', this.viewportMoved, true);
    this.canvas.closest('.stage')?.removeAttribute('data-hp-free-camera');
    this.canvas.closest('.stage')?.removeAttribute('data-hp-3d-captions');
    this.canvas.closest('.stage')?.removeAttribute('data-hp-3d-room-captions');
    this.canvas.closest('.stage')?.removeAttribute('data-hp-3d-routes-moving');
    this.canvas.closest('.stage')?.removeAttribute('data-hp-3d-overlay-motion');
    this.clearParked();
    this.viewport.dispose();
    this.zigbeeRoutes?.dispose();
    this.captions.dispose();
    this.world.dispose();
    this.presentation = undefined;
    this.crop = undefined;
    this.markers = [];
    this.paintedMarkers = this.frame = undefined;
  }
}
