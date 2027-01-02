import { ENTRY_BUILD_FINGERPRINT, EditorRuntimeLoader, safeRuntimeDiagnostic } from './editor-runtime-loader';
import type { IsoOverlayPlacement } from './iso-overlays';
import type { LiveRuntime } from './live-interaction-runtime';
import type { PlanHost } from './plan-host';
import type { Plan3dHost, Plan3dPresentation } from './plan-3d-host';
import type { Plan3dMarker } from './plan-3d-markers';
import { unprojectFloorPoint, type IsoCamera, type PlanPoint } from './iso-projection';
import { markerHeightGeometry, ICON_DEPTH_RATIO } from './marker-height';
import { CANONICAL_VIEW_BASIS } from './view-coordinate-basis';
import type { FrameRect } from './view-frame';
import { PAINT_BARRIER_MAX_MS, RECOVERY_OVERLAY_DELAY_MS } from './visual-continuity';
import type { Plan3dOutputEvent } from './plan-3d-viewport';
import { plan3dFailurePhase, type Plan3dFailurePhase } from './plan-3d-failure';
import { beginPlan3dStartup } from './plan-3d-startup-guard';
import { Plan3dDomChanges, samePlan3dValues } from './plan-3d-dom-changes';
import type { Plan3dOutline } from './plan-3d-world';
import type { ForegroundCut } from './plan-3d-cutaway';
import { plan3dCutContact, plan3dWallContactOverlaps } from './plan-3d-wall-contact';
import { OPENING_LOCK_OUTLINE_RATIO } from './opening-symbol-placement';

export type Plan3dRuntime = typeof import('./plan-3d-runtime');
const ISO_RETRY_ASSET = '__HOUSEPLAN_ISO_RETRY_ASSET__';

// The raw retry URL bypasses Rollup's dynamic-import namespace wrapper. A
// shared chunk can export that namespace under a short name instead.
function unwrapPlan3dRetry(module: Record<string, unknown>): Plan3dRuntime {
  const isRuntime = (value: unknown): value is Plan3dRuntime => {
    if (!value || typeof value !== 'object') return false;
    const candidate = value as Partial<Plan3dRuntime>;
    return typeof candidate.ISO_SCENE_RUNTIME_FINGERPRINT === 'string'
      && typeof candidate.Plan3dHost === 'function'
      && typeof candidate.preparePlan3dFrame === 'function';
  };
  if (isRuntime(module)) return module;
  const runtimes = Object.values(module).filter(isRuntime);
  if (runtimes.length !== 1) throw new Error('Invalid 3D retry module exports');
  return runtimes[0];
}
const vacuumSelector = '.vacpuck[data-hp-3d-vacuum]';
// Internal pick IDs must not resolve to the placed dock or any other device.
const vacuumPickPrefix = '\0vacuum:';
const vacuumPickId = (mid: string) => vacuumPickPrefix + mid;
const lockSelector = '.oplock[data-hp-world]';
const lockPickPrefix = '\0lock:';
const lockPickId = (id: string) => lockPickPrefix + id;
const lockFace = [{ left: -.5, top: -.5, right: .5, bottom: .5, rx: .5, ry: .5 }];

interface Plan3dVacuumFrame {
  camera: IsoCamera;
  view: FrameRect;
  diameter: number;
}

interface CardPlan3dPort {
  root(): ParentNode;
  authority(): PlanHost['authorityKey'];
  pitch(): number;
  switchPhase(): 'leaving' | 'waiting' | 'entering' | undefined;
  retainingFloorStage?(): boolean;
  floorKey(): string;
  floorPainted(): void;
  structureScope(): string | undefined;
  frameScope(): string | undefined;
  continuityToken(): number;
  needsPaintProof(): boolean;
  currentPainted?(): void;
  recoverySceneReady(): boolean;
  cachedPanelSceneReady(): boolean;
  recoveryAssetsReady(): boolean;
  protectScene(hold: boolean): void;
  report(event: string, generation: number): void;
  /** The loading status is already on screen when a recovery begins. */
  statusShown?(): boolean;
  reducedMotion(): boolean;
  appearanceKey?(): readonly unknown[];
  contacts(): LiveRuntime['contacts'] | undefined;
  view(): FrameRect;
  redraw(): void;
  connected(): boolean;
  space(): string;
  setRetryNonce(url: URL): void;
  loading(): void;
  install(installRuntime: () => void): void;
  failedLoad(): void;
  failedPaint(phase: Plan3dFailurePhase): void;
  retry(key: string): void;
  reload(): void;
}

type PreviewWorld = Pick<Plan3dPresentation['world'], 'floorInk' | 'rooms' | 'panels'>;
type PreviewSources = { [K in keyof PreviewWorld]-?: () => PreviewWorld[K] };
type Recovery = {
  retained?: string; cachedPanel?: boolean; showStatus: boolean; timer?: number;
  assetsTimer?: number; assetsTimedOut?: boolean;
  offlineTimer?: number; offlineExpired?: boolean;
};
type MarkerMeasurement = {
  geometry: Parameters<Plan3dRuntime['readPlan3dMarkerFaces']>[1];
  placement: readonly unknown[];
  marker?: Plan3dMarker;
};

function samePresentation(a: Plan3dPresentation | undefined, b: Plan3dPresentation): boolean {
  if (!a || a.navigation !== b.navigation) return false;
  const { world: oldWorld, navigation: _oldNavigation, ...oldPresentation } = a;
  const { world, navigation: _navigation, ...presentation } = b;
  const { floorInk: oldInk, modelAssets: _oldAssets, ...oldData } = oldWorld;
  const { floorInk, modelAssets: _assets, ...data } = world;
  // Capture closures and decoded assets are owned by floor ink and the model
  // revision respectively, not by a render pass's freshly allocated closure.
  return samePlan3dValues(oldPresentation, presentation) && samePlan3dValues(oldData, data)
    && samePlan3dValues(oldInk && [oldInk.scope, oldInk.key, oldInk.bounds, oldInk.detail],
      floorInk && [floorInk.scope, floorInk.key, floorInk.bounds, floorInk.detail]);
}

/** Owns the optional renderer and its canvas. Imports of the renderer are
 * deferred until the card asks for an isometric View. */
export class CardPlan3d {
  private readonly navigation = new Map<string, import('./plan-3d-free-camera').Plan3dNavigation>();
  private navigationAuthority: unknown;
  private kioskNavigationFloor?: string;
  private navigationProfile?: object;
  navigationFor(floor: string, authority: unknown, kiosk: boolean,
    seed?: import('./plan-3d-free-camera').Plan3dNavigation, profile?: object): import('./plan-3d-free-camera').Plan3dNavigation {
    if (authority !== this.navigationAuthority || profile !== this.navigationProfile
        || kiosk && this.kioskNavigationFloor !== floor) this.navigation.clear();
    this.navigationProfile = profile;
    this.navigationAuthority = authority;
    this.kioskNavigationFloor = kiosk ? floor : undefined;
    let value = this.navigation.get(floor);
    if (!value) this.navigation.set(floor, value = { pose: seed?.pose });
    value.settled = seed?.settled;
    return value;
  }
  cameraPose(floor: string, authority: unknown) {
    return authority === this.navigationAuthority ? this.navigation.get(floor)?.pose : undefined;
  }
  runtime: Plan3dRuntime | null = null;
  host?: Plan3dHost;
  paintedFloor = '';
  presentation?: Plan3dPresentation;
  failure?: { key: string; space: string; load?: 'retry' | 'reload'; phase?: Plan3dFailurePhase };
  private startupLease?: { finish(): void };
  private shaderStartup?: { document: Document; space: string; authority: PlanHost['authorityKey']; release(): void };
  private retrySpace?: string;
  devices?: ReadonlyMap<string, IsoOverlayPlacement>;
  locks?: ReadonlyMap<string, IsoOverlayPlacement>;
  vacuumFrame?: Plan3dVacuumFrame;
  startupSource?: () => Plan3dPresentation;
  private authority?: PlanHost['authorityKey'];
  private submitted?: { stamp: string; scope: string; structure: string; floor: string };
  private lastScope?: string;
  private lastStructure?: string;
  private paintedStamp?: string;
  private authored?: Plan3dDomChanges;
  private measured = new Map<HTMLElement, MarkerMeasurement>();
  private measuredVacuum: readonly Plan3dMarker[] = [];
  private lastSync?: { presentation: Plan3dPresentation; stamp?: string; view: FrameRect; appearance: readonly unknown[]; vacuum?: Plan3dVacuumFrame };
  private readonly fontsChanged = () => {
    this.lastSync = undefined;
    if (this.host && this.port.connected()) this.sync();
  };
  private generation = 0;
  private recovery?: Recovery;
  entering = false;
  /** The plan is on screen and its exact shadows are still being prepared. */
  refining = false;

  private fullMotion = false;

  constructor(private readonly port: CardPlan3dPort) {}

  /** #2171: the GPU named by the browser, empty before 3D starts, and the
   * current output. Observation only: reading it never starts or draws 3D. */
  get diagnostics() {
    return { gpu: this.runtime?.plan3dGpu() ?? '', output: this.host?.outputFacts };
  }

  setFullMotion(on: boolean): void {
    this.fullMotion = on;
    if (this.host) this.host.fullMotion = on;
  }

  get recovering(): boolean { return !!this.recovery; }
  get holding(): boolean {
    return this.matchesRetainedFrame(this.recovery?.retained);
  }
  canRetainFrame(): boolean {
    return this.matchesRetainedFrame(this.lastScope);
  }
  private matchesRetainedFrame(scope: string | undefined): boolean {
    return !!scope && scope === this.port.frameScope() && this.authority === this.port.authority()
      && !!this.host?.keepsFullPixels;
  }
  get statusVisible(): boolean { return !!this.recovery?.showStatus && !this.holding; }

  hasCurrentPaint(): boolean {
    return !!this.paintedStamp && this.authority === this.port.authority()
      && !this.host?.outputBlocked && !!this.host?.keepsFullPixels && this.paintedStamp === this.stamp();
  }

  private stamp(scope = this.port.frameScope()): string | undefined {
    return scope === undefined ? undefined : JSON.stringify([scope, this.port.floorKey(), this.port.continuityToken(), this.generation]);
  }

  private startRecovery(event: string, retained?: string, cachedPanel = false): void {
    this.entering = false;
    if (!this.recovery) {
      this.generation++;
      const recovery: Recovery = this.recovery = { retained, cachedPanel,
        showStatus: this.port.statusShown?.() ?? false };
      recovery.timer = window.setTimeout(() => {
        if (this.recovery !== recovery) return;
        recovery.showStatus = true;
        if (!this.holding && this.port.connected()) this.port.redraw();
      }, RECOVERY_OVERLAY_DELAY_MS);
    } else if (!retained) this.recovery.retained = undefined;
    this.paintedStamp = undefined;
    this.port.report(event, this.generation);
    this.port.protectScene(this.holding);
    if (this.port.connected()) this.port.redraw();
  }

  startDiscard(): void {
    if (!this.recovery) this.startRecovery('3d-discard');
  }

  waitForInitialFrame(reason: '3d-model-frame' | '3d-reduced-motion'): void {
    if (!this.recovery && !this.lastScope) this.startRecovery(reason);
  }

  startCachedPanelFrame(): void {
    if (!this.recovery && !this.lastScope) this.startRecovery('3d-cached-panel-frame', undefined, true);
  }

  /** A cached panel can open before HA reconnects. Bound only that offline
   * interval; live loads have their own deadlines and settle independently. */
  waitForCachedModelConnection(limit: number): boolean {
    const recovery = this.recovery;
    if (!recovery?.cachedPanel || recovery.offlineExpired) return false;
    recovery.offlineTimer ??= window.setTimeout(() => {
      if (this.recovery !== recovery) return;
      recovery.offlineExpired = true;
      if (this.port.connected()) this.port.redraw();
    }, limit);
    return true;
  }

  startConnectionRecovery(): void {
    if (!this.recovery) this.startRecovery('3d-ha-await-frame');
  }

  coverChangedCandidate(): void {
    const scope = this.port.structureScope();
    if (!this.recovery && this.lastStructure && scope && scope !== this.lastStructure)
      this.startRecovery('3d-structure-candidate');
  }

  invalidateHeldFrame(): void {
    if (!this.recovery && !this.lastScope) return;
    if (this.recovery) this.recovery.retained = undefined;
    this.lastScope = this.paintedStamp = undefined;
    this.port.protectScene(false);
  }

  finishEntrance(): void { this.entering = false; }

  /** A settled flat/fallback scene must not wait for an impossible GPU copy. */
  abandonRecovery(): void {
    this.finishRecovery(false);
    this.finishEntrance();
  }

  private finishRecovery(reveal: boolean): void {
    const recovery = this.recovery;
    if (!recovery) return;
    this.entering = reveal && !this.holding && !this.port.reducedMotion();
    window.clearTimeout(recovery.timer);
    window.clearTimeout(recovery.assetsTimer);
    window.clearTimeout(recovery.offlineTimer);
    this.recovery = undefined;
  }

  private revealRecovery(): boolean {
    const recovery = this.recovery;
    if (!recovery || !this.hasCurrentPaint()) return false;
    if (!this.holding) {
      if (!this.port.recoverySceneReady() && !(recovery.cachedPanel && this.port.cachedPanelSceneReady())) return false;
      if (!this.port.recoveryAssetsReady()) {
        if (!recovery.assetsTimedOut) {
          // Only optional assets get a deadline, after the current geometry
          // has actually been copied. Never reveal an old or blocked canvas.
          recovery.assetsTimer ??= window.setTimeout(() => {
            if (this.recovery !== recovery) return;
            recovery.assetsTimedOut = true;
            if (this.port.connected() && this.revealRecovery()) this.port.redraw();
          }, PAINT_BARRIER_MAX_MS);
          return false;
        }
        this.port.report('3d-recovery-assets-timeout', this.generation);
      }
    }
    this.port.report('3d-recovery-complete', this.generation);
    this.finishRecovery(true);
    return true;
  }

  private prepareScope(): CardPlan3d['submitted'] {
    const structure = this.port.structureScope(), scope = this.port.frameScope(), stamp = this.stamp(scope);
    return structure !== undefined && scope !== undefined && stamp !== undefined
      ? { stamp, scope, structure, floor: this.port.floorKey() } : undefined;
  }

  private onOutput(event: Plan3dOutputEvent): void {
    if (event === 'display-geometry') {
      if (this.recovery && !this.holding) {
        this.invalidateHeldFrame();
        this.port.redraw();
      }
      return;
    }
    if (event === 'webgl-lost' || event === 'canvas-lost') {
      this.startRecovery(event, event === 'webgl-lost' && this.host?.keepsFullPixels ? this.lastScope : undefined);
      return;
    }
    this.port.report(event, this.generation);
    if (this.holding && this.host) {
      // The matching DOM has not been replaced. Wait for a real new copy
      // of that scene before allowing ordinary Lit/HA submissions again.
      this.submitted = this.prepareScope();
      if (this.submitted) this.host.retagRetained(this.submitted.stamp);
    } else if (this.port.connected()) this.port.redraw();
  }

  readonly loader = new EditorRuntimeLoader<Plan3dRuntime>({
    expectedFingerprint: ENTRY_BUILD_FINGERPRINT,
    load: async (attempt) => {
      const module = attempt === 0
        ? await import('./plan-3d-runtime')
        : unwrapPlan3dRetry(await import(/* @vite-ignore */ (() => {
            const url = new URL(ISO_RETRY_ASSET, import.meta.url);
            this.port.setRetryNonce(url);
            return url.href;
          })()));
      return { fingerprint: module.ISO_SCENE_RUNTIME_FINGERPRINT, create: () => module };
    },
    install: (runtime) => {
      this.port.install(() => {
        this.runtime = runtime;
        if (this.failure?.load) this.failure = undefined;
      });
      if (this.port.connected()) this.port.redraw();
    },
    failed: (_ignored, info) => {
      this.port.failedLoad();
      this.abandonRecovery();
      console.warn('[houseplan] hidden isometric runtime diagnostic',
        safeRuntimeDiagnostic('runtime-load', 'unverified', info.terminal));
      const space = this.port.space();
      if (space) this.failure = { key: 'load', space, load: info.terminal ? 'reload' : 'retry' };
      if (this.port.connected()) this.port.redraw();
    },
  });

  ensure(): Promise<boolean> {
    if (this.loader.state === 'idle') {
      this.port.loading();
      this.port.redraw();
    }
    return this.loader.ensure();
  }

  readonly retry = (): void => {
    const failed = this.failure;
    if (!failed || failed.space !== this.port.space()) return;
    if (failed.load === 'reload') { this.port.reload(); return; }
    if (failed.phase) this.retrySpace = failed.space;
    this.failure = undefined;
    this.port.retry(failed.key);
    if (failed.load === 'retry') void this.ensure();
    this.port.redraw();
  };

  resetPresentation(): void {
    this.presentation = undefined;
    this.startupSource = undefined;
    this.devices = undefined;
    this.locks = undefined;
    this.vacuumFrame = undefined;
  }

  prepareStartupPreview(sources: PreviewSources): void {
    const live = this.presentation;
    if (!live) return;
    // A kept picture outlives its hour, so like the lamps the sun stays out of it.
    this.startupSource = () => ({ ...live, world: {
      ...live.world, contrastColors: undefined, lights: [], ribbons: [], roomHover: undefined,
      exterior: live.world.exterior && {},
      floorInk: sources.floorInk(), rooms: sources.rooms(), panels: sources.panels(),
    } });
  }

  snapshot(source: () => Plan3dPresentation, view: FrameRect, size: readonly [number, number], signal: AbortSignal, portable: boolean) {
    if(this.host?.freeCamera)return Promise.resolve({image:null,full:undefined});
    return this.host?.snapshot(source(), view, size, signal, portable);
  }

  dispose(): void {
    this.abandonRecovery();
    this.disposeHost();
    this.updateStartupShaders();
  }

  updateStartupShaders(document?: Document): void {
    const space = this.port.space(), authority = this.port.authority();
    const current = this.shaderStartup;
    if (current && current.document === document && current.space === space && current.authority === authority) return;
    current?.release();
    this.shaderStartup = undefined;
    const window = document?.defaultView;
    const runtime = this.runtime;
    if (!document || !window || document.hidden || !runtime || this.host || !this.port.connected()) return;
    const guard = beginPlan3dStartup(window, ENTRY_BUILD_FINGERPRINT, space, this.retrySpace === space);
    if (guard === 'interrupted') return;
    try {
      const release = runtime.precompilePlan3dStartup(document);
      this.shaderStartup = { document, space, authority, release() { release(); guard.finish(); } };
    } catch {
      guard.finish();
    }
  }

  private disposeHost(): void {
    this.refining = false;
    this.finishStartup();
    this.host?.canvas.ownerDocument.fonts?.removeEventListener('loadingdone', this.fontsChanged);
    this.authored?.dispose();
    this.authored = undefined;
    this.lastSync = undefined;
    this.measured.clear();
    this.measuredVacuum = [];
    if (this.host) for (const marker of this.port.root().querySelectorAll('[data-hp-3d-native],[data-hp-3d-native-outline]')) {
      marker.removeAttribute('data-hp-3d-native');
      marker.removeAttribute('data-hp-3d-native-outline');
    }
    this.host?.canvas.removeAttribute('data-hp-plan-3d-ready');
    this.host?.dispose();
    this.host = undefined;
    this.authority = undefined;
    this.paintedFloor = '';
    this.submitted = undefined;
    this.lastScope = this.lastStructure = this.paintedStamp = undefined;
  }

  private finishStartup(): void {
    this.startupLease?.finish();
    this.startupLease = undefined;
  }

  private vacuumCenter(puck: HTMLElement, frame: Plan3dVacuumFrame): PlanPoint | undefined {
    const layer = puck.offsetParent, win = puck.ownerDocument.defaultView;
    if (!(layer instanceof HTMLElement) || !win || !layer.clientWidth || !layer.clientHeight) return;
    const { left, top } = win.getComputedStyle(puck), x = parseFloat(left), y = parseFloat(top);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    // Read the existing CSS transition in its authored camera plane, not a
    // raised pixel or the temporary screen transform of a pan/zoom gesture.
    const { view, camera } = frame;
    return unprojectFloorPoint([view.x + x / layer.clientWidth * view.w, view.y + y / layer.clientHeight * view.h], camera);
  }

  private vacuumMarkers(root: ParentNode, presentation: Plan3dPresentation): Plan3dMarker[] {
    const frame = this.vacuumFrame;
    if (!frame || !this.runtime) return [];
    const { diameter } = frame;
    const height = markerHeightGeometry(0, CANONICAL_VIEW_BASIS.sceneUnitsPerCm, presentation.sectionHeight, diameter);
    return Array.from(root.querySelectorAll<HTMLElement>(vacuumSelector)).flatMap(puck => {
      const id = puck.dataset.mid, center = this.vacuumCenter(puck, frame);
      const face = this.runtime?.readPlan3dVacuumFace(puck, presentation.preset.rotDeg);
      return id && center && face ? [{ id: vacuumPickId(id), center, diameter, height: height.top,
        thickness: height.thickness, opacity: puck.classList.contains('stale') ? .45 : 1,
        moving: true, faces: [face] }] : [];
    });
  }

  /** The card stopped following the pucks, perhaps in the middle of a movement. */
  stopVacuumPucks(): void { this.host?.stopVacuumPucks(); }

  /** The old floor anchor still owns interpolation and the SVG trail tip. */
  followVacuumPucks(): boolean {
    const frame = this.vacuumFrame;
    if (!frame || !this.host || this.recovering || this.port.switchPhase() === 'leaving') {
      this.host?.stopVacuumPucks();
      return false;
    }
    const centers = new Map<string, PlanPoint>();
    let transitioning = false;
    for (const puck of this.port.root().querySelectorAll<HTMLElement>(vacuumSelector)) {
      const mid = puck.dataset.mid;
      const center = mid && this.vacuumCenter(puck, frame);
      if (!mid || !center) continue;
      centers.set(vacuumPickId(mid), center);
      transitioning ||= puck.getAnimations().some(animation =>
        'transitionProperty' in animation && (animation.pending || animation.playState === 'running'));
    }
    this.host.moveVacuumPucks(centers, transitioning);
    return transitioning;
  }

  vacuumAt(x: number, y: number): string | undefined {
    if (!this.vacuumFrame || !this.host || this.recovering) return;
    const entities = new Map<string, string>();
    for (const puck of this.port.root().querySelectorAll<HTMLElement>(vacuumSelector + '[data-hp-3d-native]')) {
      const { mid, entity } = puck.dataset;
      if (mid && entity) entities.set(vacuumPickId(mid), entity);
    }
    if (!entities.size) return;
    // Most presses are on the plan or other controls. Only a possible
    // puck hit needs the depth-tested GPU pick.
    const near = this.host.screenCoreSilhouettes(new Set(entities.keys())).some(hull => {
      const xs = hull.map(point => point[0]), ys = hull.map(point => point[1]);
      return x >= Math.min(...xs) && x <= Math.max(...xs)
        && y >= Math.min(...ys) && y <= Math.max(...ys);
    });
    return near ? entities.get(this.host.pick(x, y) ?? '') : undefined;
  }

  openingLockAt(x: number, y: number): string | undefined {
    if (!this.locks?.size || !this.host?.canvas.hasAttribute('data-hp-plan-3d-ready') || this.recovering) return;
    return this.openingLockForPick(this.host.pick(x, y));
  }

  private openingLockForPick(picked: string | undefined): string | undefined {
    if (!picked?.startsWith(lockPickPrefix)) return;
    const openingId = picked.slice(lockPickPrefix.length);
    return this.locks?.has(openingId) ? openingId : undefined;
  }

  /** Scene IDs also identify decorative geometry; only native controls own gestures. */
  isEmbeddedControlPick(picked: string): boolean {
    return !this.recovering && (!!this.openingLockForPick(picked)
      || (!!this.vacuumFrame && picked.startsWith(vacuumPickPrefix)));
  }

  sync(): void {
    if (this.holding || this.port.switchPhase() === 'leaving') return;
    // The retained stage still shows the last complete frame of this floor.
    // Wait for its prepared bounds even if the save has already closed Paint.
    if (this.port.retainingFloorStage?.()) return;
    const { runtime, presentation } = this;
    const authority = this.port.authority();
    const root = this.port.root();
    const canvas = root.querySelector<HTMLCanvasElement>('canvas[data-hp-plan-3d]');
    const view = root.querySelector<SVGSVGElement>('svg[data-hp="stage"]');
    if (!presentation || !runtime || !canvas || !view) {
      if (this.port.frameScope() === undefined) this.abandonRecovery();
      this.disposeHost();
      return;
    }
    const fail = (phase: Plan3dFailurePhase) => {
      this.port.report('3d-failed-' + phase, this.generation);
      this.port.failedPaint(phase);
      this.dispose();
      if (this.port.connected()) this.port.redraw();
    };
    try {
      if (this.host?.canvas !== canvas || this.host?.view !== view || this.authority !== authority) {
        this.disposeHost();
        this.authority = authority;
        const window = canvas.ownerDocument.defaultView;
        const space = this.port.space();
        const startup = window && beginPlan3dStartup(window, ENTRY_BUILD_FINGERPRINT, space, this.retrySpace === space);
        this.retrySpace = undefined;
        if (startup === 'interrupted') { fail('interrupted-start'); return; }
        this.startupLease = startup ?? undefined;
        let host: Plan3dHost | undefined;
        let openingEvent: Plan3dOutputEvent | undefined;
        let paintedMarkers: ReadonlySet<string> | undefined;
        host = new runtime.Plan3dHost(canvas, view, this.port.pitch() * .002, fail, (nativeMarkers, outlines, complete, stamp) => {
          if (this.host !== host || this.authority !== this.port.authority()) return;
          const submitted = this.submitted;
          const booting = !canvas.hasAttribute('data-hp-plan-3d-ready');
          if (booting && !complete) return;
          if (complete) this.finishStartup();
          if (booting) canvas.setAttribute('data-hp-plan-3d-ready', '');
          // Canvas readiness proves a complete GPU copy. Floor admission and
          // HA recovery additionally require the current presentation stamp.
          if (complete && stamp && submitted?.stamp === stamp && stamp === this.stamp()) {
            const frameChanged = this.paintedStamp !== stamp;
            this.paintedFloor = submitted.floor;
            this.lastScope = submitted.scope;
            this.lastStructure = submitted.structure;
            this.paintedStamp = stamp;
            const reveal = this.revealRecovery();
            // A full copy can become current again without changing its stamp.
            // Let the waiting floor commit from the copy rather than depend on
            // another render waking it up.
            if (this.port.switchPhase() === 'waiting') this.port.floorPainted();
            if (reveal || frameChanged && this.port.needsPaintProof()) this.port.redraw();
            // A complete copy may settle a projection handoff with the same
            // stamp: e.g. its terminal size differs only while layout is measured.
            // Notify the one-shot input gate even when no redraw is needed.
            this.port.currentPainted?.();
          }
          if (booting) this.port.redraw();
          if (paintedMarkers === nativeMarkers) return;
          paintedMarkers = nativeMarkers;
          for (const element of this.port.root().querySelectorAll<HTMLElement>(
            '.dev[data-hp-3d-device],.dev[data-hp-3d-native],.dev[data-hp-3d-native-outline]'
          )) {
            const id = element.dataset.id ?? '';
            const raised = element.hasAttribute('data-hp-3d-device');
            element.toggleAttribute('data-hp-3d-native', raised && nativeMarkers.has(id));
            element.toggleAttribute('data-hp-3d-native-outline', raised && outlines.has(id));
          }
          for (const puck of this.port.root().querySelectorAll<HTMLElement>(vacuumSelector))
            puck.toggleAttribute('data-hp-3d-native', !!puck.dataset.mid && nativeMarkers.has(vacuumPickId(puck.dataset.mid)));
          for (const lock of this.port.root().querySelectorAll<HTMLElement>(lockSelector))
            lock.toggleAttribute('data-hp-3d-native', nativeMarkers.has(lockPickId(lock.dataset.openingId ?? '')));
        }, (event) => {
          if (!host) openingEvent = event;
          else if (this.host === host) this.onOutput(event);
        }, (pending) => {
          if (this.host !== host || this.refining === pending) return;
          this.refining = pending;
          if (this.port.connected()) this.port.redraw();
        });
        this.host = host;
        host.fullMotion = this.fullMotion;
        const stage = canvas.closest('.stage');
        if (stage) this.authored = new Plan3dDomChanges(stage, () => {
          if (this.host === host && this.port.connected()) this.sync();
        });
        canvas.ownerDocument.fonts?.addEventListener('loadingdone', this.fontsChanged);
        if (openingEvent) this.onOutput(openingEvent);
      }
      if (!this.host) return;
      const contacts = this.port.contacts();
      const stamp = this.stamp(), nextView = this.port.view();
      const size = this.host.layoutSize();
      const appearance = [...this.port.appearanceKey?.() ?? [], size.width, size.height, canvas.ownerDocument.defaultView?.devicePixelRatio,
        presentation.world.visualScale, presentation.preset.rotDeg];
      const previous = this.lastSync;
      const viewChanged = !previous || !samePlan3dValues(previous.view, nextView);
      const sceneChanged = !samePresentation(previous?.presentation, presentation);
      const observed = this.authored?.take() ?? true;
      const dirty = observed === true ? undefined : observed;
      const all = !previous || !dirty || !appearance.every((value, i) => Object.is(value, previous.appearance[i])) || viewChanged;
      const vacuumFrameChanged = !samePlan3dValues(previous?.vacuum, this.vacuumFrame);
      if (!all && !sceneChanged && !vacuumFrameChanged && !dirty.size
        && previous.stamp === stamp && this.host.keepsFullPixels && !this.host.outputBlocked
        // A return to the same preset can have the same backing values,
        // but the host must still receive the destination for interpolation.
        && !this.host.needsCameraSubmission && this.port.switchPhase() !== 'waiting' && !this.recovering) return;
      const nativeSelector = '.dev[data-hp-3d-device],' + lockSelector;
      const targets = all || sceneChanged ? [...root.querySelectorAll<HTMLElement>(nativeSelector)]
        : [...new Set([...this.measured.keys(), ...dirty])].filter(element => element.matches(nativeSelector) && root.contains(element));
      if (all) {
        const owners = new Set(root.querySelectorAll<HTMLElement>('[data-hp-world],' + vacuumSelector));
        this.authored?.reconcileGlyphs(owners);
        for (const owner of owners) this.authored?.observeGlyphs(owner);
      } else {
        for (const owner of dirty) this.authored?.observeGlyphs(owner);
      }
      const measurements = new Map<HTMLElement, MarkerMeasurement>();
      const markers = targets.flatMap(element => {
        const openingId = element.dataset.openingId;
        const id = openingId === undefined ? element.dataset.id ?? '' : lockPickId(openingId);
        const placement = openingId === undefined ? this.devices?.get(id) : this.locks?.get(openingId);
        const geometry = openingId === undefined ? contacts?.volumeFaces(id) : lockFace;
        const diameter = placement?.deviceSize;
        if (!placement || !diameter || !geometry) return [];
        const height = placement.deviceHeight ?? presentation.sectionHeight, thickness = placement.deviceThickness;
        const position = [id, placement.floorAnchor, diameter, height, thickness];
        let measurement = this.measured.get(element);
        if (all || dirty?.has(element) || !measurement || !samePlan3dValues(measurement.geometry, geometry)
          || !samePlan3dValues(measurement.placement, position)) {
          const faces = runtime.readPlan3dMarkerFaces(element, geometry, presentation.preset.rotDeg);
          const opacity = element.matches('.unavail:not(.led-badge)')
            ? Number.parseFloat(element.ownerDocument.defaultView?.getComputedStyle(element)
              .getPropertyValue('--hp-device-offline-opacity') ?? '') || 1 : 1;
          measurement = { geometry, placement: position,
            marker: faces?.length ? { id, center: placement.floorAnchor, diameter, height, thickness, faces, opacity } : undefined };
        }
        measurements.set(element, measurement);
        return measurement.marker ? [measurement.marker] : [];
      });
      this.measured = measurements;
      const vacuumChanged = all || vacuumFrameChanged || [...dirty].some(node => node.matches(vacuumSelector));
      if (vacuumChanged) this.measuredVacuum = this.vacuumMarkers(root, presentation);
      const opacityByMarker = new Map(markers.map(marker => [marker.id, marker.opacity]));
      const levels=new Map(markers.map(marker=>[marker.id,this.devices?.get(marker.id)?.deviceHeightLevel??'auto']));
      const source=presentation.world.display.lowerWalls3d ? presentation.world.physical.cutaway : undefined;
      const probes=new Map<string,Map<string,(cut:ForegroundCut)=>boolean>>();
      const outlines:Plan3dOutline[] = contacts?.volumeOutlines(new Set(opacityByMarker.keys()),levels,
        (shape,wall) => {
          const placement = this.devices?.get(shape.marker.id);
          const top = placement?.deviceHeight ?? presentation.sectionHeight;
          const thickness = placement?.deviceThickness ?? shape.marker.diameter*ICON_DEPTH_RATIO;
          const allowed=plan3dWallContactOverlaps(shape,wall,{top,thickness},presentation.sectionHeight,
            presentation.world.physical.wallHeightFootprints);
          if(source && allowed){
            let found=probes.get(shape.marker.id);
            if(!found)probes.set(shape.marker.id,found=new Map());
            found.set(wall.id,plan3dCutContact(shape,wall,top-thickness,source));
          }
          return allowed;
        }).map(group => {
          const tests=group.members.flatMap(id=>[...(probes.get(id)?.values()??[])]);
          const members=new Set(group.members);
          const variants=new Map<string,string>();
          const outlineAtCut=tests.length?(cut:ForegroundCut)=>{
            const key=tests.map(test=>test(cut)?'1':'0').join('');
            if(!key.includes('0'))return group.outline;
            const cached=variants.get(key);
            if(cached!==undefined)return cached;
            // Keep the 2D contact scene intact. Rebuild only this connected
            // component and only when its set of touching faces changes.
            const outline=contacts.volumeOutlines(members,levels,(shape,wall)=>
              probes.get(shape.marker.id)?.get(wall.id)?.(cut)??false)[0]?.outline??group.outline;
            variants.set(key,outline);
            return outline;
          }:undefined;
          return {
            ...group, outlineAtCut, height: this.devices?.get(group.members[0])?.deviceHeight,
            thickness: this.devices?.get(group.members[0])?.deviceHeightLevel === 'auto' ? undefined : this.devices?.get(group.members[0])?.deviceThickness,
            opacity: Math.max(...group.members.map(id => opacityByMarker.get(id) ?? 1)),
          };
        }) ?? [];
      for (const marker of markers) {
        if (!marker.id.startsWith(lockPickPrefix)) continue;
        const [x, y] = marker.center, r = marker.diameter * OPENING_LOCK_OUTLINE_RATIO / 2;
        outlines.push({ id: marker.id, members: [marker.id], diameter: marker.diameter,
          height: marker.height, thickness: marker.thickness, opacity: 1, virtual: false,
          outline: `M${x-r},${y}a${r},${r} 0 1,0 ${2*r},0a${r},${r} 0 1,0 ${-2*r},0Z` });
      }
      this.submitted = this.prepareScope();
      this.lastSync = { presentation, stamp, view: { ...nextView }, appearance, vacuum: this.vacuumFrame };
      this.host.present(presentation, nextView, [...markers, ...this.measuredVacuum], outlines, this.submitted?.stamp,
        all ? true : dirty, sceneChanged || viewChanged);
    } catch (error) {
      fail(plan3dFailurePhase(error, 'context'));
    }
  }

  paintCamera(view: FrameRect): void {
    if (this.presentation) this.host?.paintCamera(view);
  }
}
