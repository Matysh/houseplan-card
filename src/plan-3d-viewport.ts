import { Plan3dMotionLayers } from './plan-3d-motion-layers';
import { Plan3dMotionResolution } from './plan-3d-motion-resolution';
import { Camera, Color, Frustum, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoColorSpace, REVISION,
  Scene, SRGBColorSpace, WebGLRenderer, WebGLRenderTarget, type Material, type Object3D } from 'three';
import { startupWebpFromCanvas } from './startup-floor-wire';
import { Plan3dRestoreBudget } from './plan-3d-recovery-budget';
import { Plan3dFirstFrameShaders } from './plan-3d-first-frame-shaders';
import { rememberPlan3dGpu } from './plan-3d-gpu';
import { Plan3dShaderProbe } from './plan-3d-shader-probe';
import { Plan3dShadowReveal } from './plan-3d-shadow-reveal';
import { plan3dPointAtHeight } from './plan-3d-camera';
import { pulseArea, type PulseArea, type Plan3dPulseRing } from './plan-3d-pulse';
import { plan3dProbeShaderScene, plan3dSceneLight, plan3dStartupShaderScene, preparePlan3dColorScene, simplifyPlan3dModels } from './plan-3d-world';
import { assertPlan3dResources, plan3dFailurePhase, Plan3dRenderError,
  readPlan3dShaderDiagnostic, type Plan3dFailurePhase } from './plan-3d-failure';

export interface Plan3dFrame {
  scene: Scene;
  camera: Camera;
  motion?: boolean;
  /** A step of a continuous animation under a still camera. */
  animated?: boolean;
  /** Part of a gesture, its glide or a camera transition, also when the frame
   * itself refreshes more than the camera. */
  moving?: boolean;
  complete?: boolean;
  holdIncomplete?: boolean;
  stamp?: string;
  sectionHeight?: number;
}

export type Plan3dOutputEvent = 'webgl-lost' | 'webgl-restored' | 'canvas-lost' | 'canvas-restored' | 'display-geometry';
export interface Plan3dPickSurface {
  id?: string;
  occludes?: boolean;
  /** The material map is opaque paint on an actual cap, not a cutout. */
  geometryOnly?: boolean;
}

type Size = { width: number; height: number };
const PIXEL_LIMIT = 8_300_000;
const RESIDENT_PROGRAM_LIMIT = 96;
const sharedByDocument = new WeakMap<Document, Plan3dOutput>();

function outputFor(document: Document): Plan3dOutput {
  let output = sharedByDocument.get(document);
  if (!output) {
    output = new Plan3dOutput(document);
    sharedByDocument.set(document, output);
  }
  return output;
}

export function precompilePlan3dStartup(document: Document): () => void {
  return outputFor(document).prepareStartup();
}

type LinkedProgram = { isReady(): boolean };
const linkedPrograms = (renderer: WebGLRenderer) => (renderer.info.programs ?? []) as unknown as readonly LinkedProgram[];
function unfinishedLinks(renderer: WebGLRenderer, among = linkedPrograms(renderer)): readonly LinkedProgram[] {
  const live = linkedPrograms(renderer);
  return among.filter(program => live.includes(program) && !program.isReady());
}

class ModelShaderError extends Plan3dRenderError {}

/** The GPU canvas is detached. Each card keeps its last painted frame in a
 * separate display canvas, while the document shares one WebGL context. */
class Plan3dOutput {
  private renderer: WebGLRenderer | undefined;
  private layers?: Plan3dMotionLayers;
  private readonly pickTarget = new WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: false });
  private readonly pickCamera = new Camera();
  private readonly pickCrop = new Matrix4();
  private readonly pickFrustum = new Frustum();
  private readonly pixel = new Uint8Array(4);
  private readonly views = new Set<Plan3dViewport>();
  private readonly pending = new Set<Plan3dViewport>();
  private startupOwners = 0;
  private readonly startupScenes = new Set<() => void>();
  private probe?: Plan3dShaderProbe;
  private request = 0;
  private lost = false;
  private shaderFailure?: Plan3dFailurePhase;
  private hadShaderFailure = false;
  private readonly failedPrograms = new WeakMap<WebGLProgram, Plan3dFailurePhase>();
  private readonly residentPrograms = new Set<WebGLProgram>();
  private warmed = new WeakSet<Scene>();
  private readonly restoreBudget: Plan3dRestoreBudget;

  constructor(private readonly document: Document) {
    this.pickTarget.texture.colorSpace = NoColorSpace;
    this.restoreBudget = new Plan3dRestoreBudget({
      now: () => document.defaultView!.performance.now(),
      setTimeout: (callback, delay) => document.defaultView!.setTimeout(callback, delay),
      clearTimeout: (id) => document.defaultView!.clearTimeout(id),
    }, () => { for (const view of [...this.views]) view.fail('webgl-lost'); });
    document.addEventListener('visibilitychange', this.visibility);
  }

  private createRenderer({ width, height }: Size): WebGLRenderer {
    const canvas = this.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('webgl2', { alpha: true, antialias: false, stencil: true });
    if (!context) throw new Plan3dRenderError('context');
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: false, stencil: true });
    } catch (error) {
      context.getExtension('WEBGL_lose_context')?.loseContext();
      throw new Plan3dRenderError(plan3dFailurePhase(error, 'context'));
    }
    renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      if (gl.isContextLost()) return;
      const diagnostic = readPlan3dShaderDiagnostic(gl, program, vertex, fragment);
      const phase = diagnostic.vertex.compiled && diagnostic.fragment.compiled
        ? 'shader-link' : 'shader-compile';
      this.failedPrograms.set(program, phase);
      this.hadShaderFailure = true;
      this.shaderFailure = phase;
      console.warn('HOUSEPLAN 3D shader failure', { phase, ...diagnostic });
    };
    rememberPlan3dGpu(context);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.setClearColor(0, 0);
    canvas.addEventListener('webglcontextlost', this.contextLost);
    canvas.addEventListener('webglcontextrestored', this.contextRestored);
    return renderer;
  }

  private retireRenderer(renderer: WebGLRenderer): void {
    const canvas = renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.contextLost);
    canvas.removeEventListener('webglcontextrestored', this.contextRestored);
    this.pickTarget.dispose();
    const gl = renderer.getContext();
    if (!gl.isContextLost()) for (const program of this.residentPrograms) gl.deleteProgram(program);
    this.residentPrograms.clear();
    this.layers?.dispose();
    this.layers = undefined;
    renderer.dispose();
    if (!gl.isContextLost()) renderer.forceContextLoss();
    canvas.width = canvas.height = 0;
  }

  /** Three r187 only reuses a linked program while an owner holds it. Keep
   * one lifetime reference on the exact linked variants, not their scene
   * materials (which capture uniforms, textures and whole floors). The
   * renderer owns the internal key→program map and the output owns the GL
   * context; release the bounded cache as a unit by losing that context.
   * A restored context gets a new cache. */
  private retainPrograms(renderer: WebGLRenderer): void {
    if (REVISION !== '187' || this.unavailable || this.residentPrograms.size >= RESIDENT_PROGRAM_LIMIT) return;
    for (const entry of renderer.info.programs ?? []) {
      const program = entry.program as WebGLProgram | null;
      if (!program || this.failedPrograms.has(program) || this.residentPrograms.has(program)
        || !Number.isSafeInteger(entry.usedTimes) || entry.usedTimes < 1) continue;
      entry.usedTimes++;
      this.residentPrograms.add(program);
      if (this.residentPrograms.size === RESIDENT_PROGRAM_LIMIT) break;
    }
  }

  private rendererFor(size: Size): WebGLRenderer {
    return this.renderer ??= this.createRenderer(size);
  }

  prepareStartup(): () => void {
    this.startupOwners++;
    // At most one warmup on this output. No draw or paint readiness is
    // implied, and the first real frame never waits on the compile promise.
    if (!this.renderer && REVISION === '187') try {
      const renderer = this.rendererFor({ width: 1, height: 1 });
      if (renderer.extensions.has('KHR_parallel_shader_compile')) this.startProbe(renderer);
    } catch {
      // Speculative preparation must leave the ordinary paint/error path usable.
      this.releaseStartupScenes();
    }
    return () => {
      this.startupOwners--;
      this.retireIfUnused();
    };
  }

  private releaseStartupScenes(): void {
    for (const release of this.startupScenes) release();
  }

  private ownStartupScene(dispose: () => void): () => void {
    const release = () => { if (this.startupScenes.delete(release)) dispose(); };
    this.startupScenes.add(release);
    return release;
  }

  private startProbe(renderer: WebGLRenderer): Plan3dShaderProbe {
    const { scene, probe: receiver, dispose } = plan3dProbeShaderScene(this.document);
    const release = this.ownStartupScene(dispose);
    renderer.compile(receiver, this.pickCamera);
    const programs = linkedPrograms(renderer), exact = programs[programs.length - 1];
    const compiling = renderer.compileAsync(scene, this.pickCamera);
    this.retainPrograms(renderer);
    const probe = this.probe = this.watchLinks(renderer, exact ? [exact] : []);
    void Promise.all([compiling, probe.settled]).then(release, release);
    void probe.settled.then(cold => {
      if (cold && this.probe === probe && this.renderer === renderer && !this.unavailable) this.warmDirect(renderer);
    });
    return probe;
  }

  private watchLinks(renderer: WebGLRenderer, programs: readonly LinkedProgram[]): Plan3dShaderProbe {
    const window = this.document.defaultView!;
    let waiting = programs;
    return new Plan3dShaderProbe(() => {
      if (this.renderer !== renderer || this.unavailable) return 0;
      waiting = unfinishedLinks(renderer, waiting);
      return waiting.length;
    }, {
      now: () => window.performance.now(),
      setTimeout: (callback, delay) => window.setTimeout(callback, delay),
    });
  }

  /** The first cold frame draws without exact shadows. Link its usual
   * receivers while the floor is still being built. */
  private warmDirect(renderer: WebGLRenderer): void {
    try {
      const { scene, dispose } = plan3dStartupShaderScene(this.document);
      const release = this.ownStartupScene(dispose);
      try {
        const compiling = renderer.compileAsync(scene, this.pickCamera);
        this.retainPrograms(renderer);
        void compiling.then(release, release);
      } catch { release(); }
    } catch { /* Optional, like the probe. */ }
  }

  /** Undefined while the exact programs are not being held back. */
  heldLight(frame: Plan3dFrame) {
    const light = plan3dSceneLight(frame.scene);
    return light?.depthHeld ? light : undefined;
  }

  /** Link the exact receivers of a plan that is already on screen. */
  linkDepth(frame: Plan3dFrame): { ready(): boolean; release(): void } | undefined {
    const { renderer } = this, light = this.heldLight(frame);
    if (!renderer || !light || this.unavailable) return undefined;
    const release = light.linkDepth(renderer, frame.scene, frame.camera);
    let waiting = unfinishedLinks(renderer);
    return { release, ready: () => {
      waiting = unfinishedLinks(renderer, waiting);
      return !waiting.length;
    } };
  }

  /** The exact programs are linked: another view can start with them. */
  depthLinked(): void { if (this.probe) this.probe.cold = false; }

  private readonly contextLost = (event: Event) => {
    if (event.currentTarget !== this.renderer?.domElement) return;
    event.preventDefault();
    if (this.lost) return;
    this.lost = true;
    this.warmed = new WeakSet();
    this.probe = undefined;
    this.releaseStartupScenes();
    this.residentPrograms.clear();
    this.document.defaultView?.cancelAnimationFrame(this.request);
    this.request = 0;
    this.pending.clear();
    if (this.views.size) this.restoreBudget.begin(!this.document.hidden);
    for (const view of this.views) view.gpuLost();
  };

  private readonly contextRestored = (event: Event) => {
    const renderer = this.renderer;
    if (!renderer || event.currentTarget !== renderer.domElement || !this.lost) return;
    // Three's own listener was registered first; it has rebuilt the GL state.
    // Existing scenes own the CPU objects used to refill GPU resources.
    renderer.setClearColor(0, 0);
    this.lost = false;
    rememberPlan3dGpu(renderer.getContext() as WebGL2RenderingContext);
    for (const view of this.views) view.gpuRestored();
  };

  get unavailable(): boolean { return this.lost || !!this.renderer?.getContext().isContextLost(); }
  completePaint(): void { this.restoreBudget.finish(); }

  private readonly visibility = () => {
    this.restoreBudget.visibility(!this.document.hidden);
    for (const view of this.views) view.visibilityChanged();
    if (this.document.hidden) {
      this.document.defaultView?.cancelAnimationFrame(this.request);
      this.request = 0;
      return;
    }
    for (const view of this.views) view.resume();
  };

  attach(view: Plan3dViewport): void {
    this.views.add(view);
    if (this.unavailable) {
      if (this.lost) this.restoreBudget.begin(!this.document.hidden);
      view.gpuLost();
    }
  }

  queue(view: Plan3dViewport): void {
    if (this.unavailable || !this.views.has(view)) return;
    this.pending.add(view);
    if (!this.request && !this.document.hidden) {
      this.request = this.document.defaultView?.requestAnimationFrame(() => {
        this.request = 0;
        const batch = [...this.pending];
        this.pending.clear();
        for (const target of batch) if (this.views.has(target)) target.paint();
      }) ?? 0;
    }
  }

  unqueue(view: Plan3dViewport): void {
    this.pending.delete(view);
    if (!this.pending.size && this.request) {
      this.document.defaultView?.cancelAnimationFrame(this.request);
      this.request = 0;
    }
  }

  paintNow(view: Plan3dViewport): void {
    if (this.unavailable || !this.views.has(view)) return;
    this.unqueue(view);
    if (!this.document.hidden) view.paint();
  }

  private scheduleDepthWarmup(renderer: WebGLRenderer, frame: Plan3dFrame): void {
    const { scene, camera } = frame;
    if (frame.complete === false || frame.motion || this.warmed.has(scene)) return;
    this.layers?.link(renderer, frame.scene);
    const light = plan3dSceneLight(scene);
    if (!light) return;
    if (light.depthHeld) {
      // The view links the exact programs itself and then reveals them.
      if (light.depthWanted) return;
      light.releaseDepth();
    }
    this.warmed.add(scene);
    const win = this.document.defaultView;
    if (light.shadows.active || light.ledShadows.active || REVISION !== '187' || !win?.requestIdleCallback ||
        !renderer.extensions.has('KHR_parallel_shader_compile')) return;
    const generation = this.warmed;
    // An idle callback can outlive the floor or wait through a hidden tab.
    const pending = new WeakRef(scene), eye = new WeakRef(camera);
    win.requestIdleCallback(() => {
      const current = pending.deref(), view = eye.deref();
      if (!current || !view || this.renderer !== renderer || generation !== this.warmed ||
          this.unavailable || this.residentPrograms.size >= RESIDENT_PROGRAM_LIMIT) return;
      if (this.document.hidden) { generation.delete(current); return; }
      try {
        plan3dSceneLight(current)?.warmDepth(renderer, current, view, () => this.retainPrograms(renderer));
      } catch {
        // Speculative compilation is optional. Actual paints retain the
        // ordinary shader diagnostics, model fallback and recovery paths.
      }
    });
  }

  private renderColor(renderer: WebGLRenderer, frame: Plan3dFrame, scene?: Size): void {
    this.shaderFailure = undefined;
    if (!this.layers?.render(renderer, frame.scene, frame.camera, scene)) renderer.render(frame.scene, frame.camera);
    if (this.unavailable) return;

    if (this.hadShaderFailure) {
      let modelFailure: Plan3dFailurePhase | undefined;
      // Three reports compilation only once per program. Another card can
      // reuse it on this shared output; check only materials in this frame.
      frame.scene.traverseVisible(object => {
        if (!(object instanceof Mesh)) return;
        for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
          const { currentProgram } = renderer.properties.get(material) as
            { currentProgram?: { program: WebGLProgram } };
          const failed = currentProgram && this.failedPrograms.get(currentProgram.program);
          if (!failed) continue;
          if (!(material instanceof MeshStandardMaterial && material.userData.hpPhysicalGlb))
            throw new Plan3dRenderError(failed);
          modelFailure = failed;
        }
      });
      if (modelFailure) throw new ModelShaderError(modelFailure);
    }
    if (this.shaderFailure) throw new Plan3dRenderError(this.shaderFailure);
  }

  /** Link a background floor's material variants once the environment map
   * is bound. Never hold renderer state across an idle boundary. */
  async linkPreparedFloor(frame: Plan3dFrame, current: () => boolean, gate: () => Promise<void>): Promise<boolean> {
    const renderer = this.renderer;
    if (!renderer || this.unavailable || !current()) return false;
    if (REVISION !== '187' || !renderer.extensions.has('KHR_parallel_shader_compile')) return true;
    const valid = () => current() && this.renderer === renderer && !this.unavailable;
    preparePlan3dColorScene(frame.scene, frame.camera, renderer, true);
    renderer.compile(frame.scene, frame.camera);
    const deadline = performance.now() + 7500;
    let waiting = unfinishedLinks(renderer);
    while (waiting.length) {
      if (performance.now() >= deadline) return false;
      await gate();
      if (!valid()) return false;
      waiting = unfinishedLinks(renderer, waiting);
    }
    return valid();
  }

  compileFirstFrame(frame: Plan3dFrame, current: () => boolean): Promise<unknown> | undefined {
    if (REVISION !== '187') return undefined;
    const renderer = this.rendererFor({ width: 1, height: 1 });
    if (!renderer.extensions.has('KHR_parallel_shader_compile')) return undefined;
    const submit = (): Promise<unknown> => {
      // Camera-dependent color batches are created on demand. Submit their
      // programs with the rest of the scene, without running GPU depth passes.
      // Link the linear cube-target variants alongside the visible scene.
      // No depth reveal will request another paint on floors without shadows.
      const light = plan3dSceneLight(frame.scene);
      const linkProbes = frame.complete !== false && !frame.motion && !light?.depthWanted;
      if (linkProbes) light?.releaseDepth();
      preparePlan3dColorScene(frame.scene, frame.camera, renderer, linkProbes);
      // Do not call render or inspect link status on the main thread. The
      // viewport will take a new turn when Three's completion polls finish.
      return renderer.compileAsync(frame.scene, frame.camera);
    };
    try {
      const probe = this.probe ?? this.startProbe(renderer);
      const light = plan3dSceneLight(frame.scene);
      const choose = (cold: boolean): Promise<unknown> => {
        if (cold) light?.holdDepth();
        const links = submit();
        if (cold || !light?.depthExact) return links;
        // The cache can hold the probe and miss the rest: an interrupted first
        // open, an update of some materials, an evicted entry. Judge the
        // frame's own programs too. Their links go on and serve the shadows.
        return this.watchLinks(renderer, unfinishedLinks(renderer)).settled.then(missing => {
          if (!missing || this.renderer !== renderer || this.unavailable || !current()) return links;
          probe.cold = true;
          light.holdDepth();
          return submit();
        });
      };
      if (probe.cold !== undefined) return choose(probe.cold);
      return probe.settled.then(cold => {
        if (this.renderer === renderer && !this.unavailable && current()) return choose(cold);
      });
    } catch (error) {
      return Promise.reject(error);
    }
  }

  /** `scene` asks for a smaller raster of everything but the icons and captions. */
  draw(frame: Plan3dFrame, context: CanvasRenderingContext2D, size: Size, initial = false, area?: PulseArea, scene?: Size): boolean {
    if (this.unavailable || context.isContextLost?.()) return false;
    const previous = this.renderer;
    const renderer = this.rendererFor(size);
    // Without layers the whole picture takes the smaller size.
    if (!(this.layers ??= new Plan3dMotionLayers()).usable && scene) [size, scene] = [scene, undefined];
    const source = renderer.domElement;
    const resized = source.width !== size.width || source.height !== size.height;
    if (resized) renderer.setSize(size.width, size.height, false);
    if (area) {
      renderer.setScissor(area.x, size.height - area.y - area.height, area.width, area.height);
      renderer.setScissorTest(true);
    }
    try {
      this.renderColor(renderer, frame, scene);
      if (initial || resized || renderer !== previous) assertPlan3dResources(renderer.getContext());
    } catch (error) {
      // Retry once before copying any pixels to the visible canvas. Other
      // shader failures still go through the normal 3D recovery policy.
      if (!(error instanceof ModelShaderError) || this.unavailable || renderer.getContext().isContextLost()
          || !simplifyPlan3dModels(frame.scene)) throw error;
      this.renderColor(renderer, frame, scene);
      assertPlan3dResources(renderer.getContext());
    } finally { if (area) renderer.setScissorTest(false); }
    if (this.unavailable || context.isContextLost?.()) return false;
    this.retainPrograms(renderer);
    const target = context.canvas;
    if (target.width !== size.width) target.width = size.width;
    if (target.height !== size.height) target.height = size.height;
    // Replace even transparent pixels in the same operation; don't clear
    // a still-usable display while the detached GPU is being restored.
    context.save();
    try {
      context.globalCompositeOperation = 'copy';
      if (area) {
        // 'copy' clears the entire clip, even outside the image destination.
        const { x, y, width, height } = area;
        const clip = new Path2D();
        clip.rect(x, y, width, height);
        context.clip(clip);
        context.drawImage(source, x, y, width, height, x, y, width, height);
      } else context.drawImage(source, 0, 0);
    } finally { context.restore(); }
    this.scheduleDepthWarmup(renderer, frame);
    return !context.isContextLost?.();
  }

  pick(frame: Plan3dFrame, x: number, y: number, size: Size, depthLimit: number): string | null | undefined {
    if (depthLimit <= -1) return undefined;
    const renderer = this.rendererFor(size);
    // Crop the same projection to the device pixel under the pointer. Meshes
    // below reuse the visible scene's world matrices and geometry.
    const px = Math.floor(x * size.width), py = Math.floor(y * size.height);
    // Keep the near plane and map the requested NDC depth to the far plane.
    const depthScale = 2 / (1 + Math.min(depthLimit, 1));
    this.pickCrop.set(
      size.width, 0, 0, size.width - 2 * px - 1,
      0, size.height, 0, 2 * py + 1 - size.height,
      0, 0, depthScale, depthScale - 1,
      0, 0, 0, 1,
    );
    frame.camera.updateMatrixWorld(true);
    this.pickCamera.matrixAutoUpdate = false;
    this.pickCamera.matrix.copy(frame.camera.matrixWorld);
    this.pickCamera.updateMatrixWorld(true);
    this.pickCamera.projectionMatrix.multiplyMatrices(this.pickCrop, frame.camera.projectionMatrix);
    this.pickCamera.projectionMatrixInverse.copy(this.pickCamera.projectionMatrix).invert();
    this.pickFrustum.setFromProjectionMatrix(this.pickCrop.multiplyMatrices(
      this.pickCamera.projectionMatrix, this.pickCamera.matrixWorldInverse));
    frame.scene.updateMatrixWorld(true);

    const scene = new Scene();
    const ids = new Map<string, number>();
    // Zero is background. One is opaque model geometry with no action.
    const keys: (string | null)[] = ['', null];
    const materials = new Map<string, MeshBasicMaterial>();
    const opaqueModel = (paint: Material) => paint.visible && paint.depthWrite && !paint.transparent;
    const pickMaterial = (number: number, source: Material, policy: Plan3dPickSurface | undefined, model: boolean) => {
      const visible = model ? opaqueModel(source) : source.visible && source.opacity > 0 && (number !== 0
        || (policy?.occludes ?? (!source.transparent || source.opacity >= 1)));
      const textured = !policy?.geometryOnly && (source instanceof MeshBasicMaterial || source instanceof MeshStandardMaterial) && (!model || source.alphaTest > 0);
      const map = textured ? source.map : null;
      const alphaMap = model && textured ? source.alphaMap : null;
      const alphaTest = !model && map ? Math.max(.05, source.alphaTest) : source.alphaTest;
      const vertexColors = model && alphaTest > 0 && source.vertexColors;
      const opacity = model && alphaTest > 0 ? source.opacity : 1;
      const key = [number, visible, source.side, map?.id, alphaMap?.id, alphaTest, vertexColors, opacity,
        source.polygonOffset, source.polygonOffsetFactor, source.polygonOffsetUnits].join('/');
      let material = materials.get(key);
      if (material) return material;
      const color = new Color().setRGB((number & 255) / 255, ((number >> 8) & 255) / 255, ((number >> 16) & 255) / 255);
      material = new MeshBasicMaterial({ color, visible, side: source.side, map, alphaMap, alphaTest, vertexColors, opacity, toneMapped: false,
        polygonOffset: source.polygonOffset, polygonOffsetFactor: source.polygonOffsetFactor,
        polygonOffsetUnits: source.polygonOffsetUnits });
      if (map || vertexColors) {
        // Keep texture and vertex coverage while writing an untinted identifier.
        material.onBeforeCompile = shader => {
          shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
            '#ifdef USE_MAP\ndiffuseColor.a *= texture2D(map, vMapUv).a;\n#endif');
          if (vertexColors) shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
            '#ifdef USE_COLOR_ALPHA\ndiffuseColor.a *= vColor.a;\n#endif');
        };
        material.customProgramCacheKey = () => vertexColors ? 'houseplan-pick-vertex-alpha' : 'houseplan-pick-alpha';
      }
      materials.set(key, material);
      return material;
    };
    frame.scene.traverseVisible((object: Object3D) => {
      if (!(object instanceof Mesh)) return;
      if (object.frustumCulled && !this.pickFrustum.intersectsObject(object)) return;
      const policy = object.userData.plan3dPick as Plan3dPickSurface | undefined;
      if (!policy?.id && policy?.occludes === false) return;
      const model = object.userData.plan3dModel === true;
      const paints = Array.isArray(object.material) ? object.material : [object.material];
      if (model && !paints.some(opaqueModel)) return;
      const id = policy?.id;
      let number = id ? ids.get(id) ?? 0 : model ? 1 : 0;
      if (id && !number) {
        number = keys.push(id) - 1;
        ids.set(id, number);
      }
      const material = Array.isArray(object.material)
        ? object.material.map(source => pickMaterial(number, source, policy, model))
        : pickMaterial(number, object.material, policy, model);
      const mesh = new Mesh(object.geometry, material);
      mesh.renderOrder = object.renderOrder;
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(object.matrixWorld);
      scene.add(mesh);
    });

    const target = renderer.getRenderTarget();
    try {
      renderer.setRenderTarget(this.pickTarget);
      renderer.render(scene, this.pickCamera);
      renderer.readRenderTargetPixels(this.pickTarget, 0, 0, 1, 1, this.pixel);
      this.retainPrograms(renderer);
      const number = this.pixel[0] | (this.pixel[1] << 8) | (this.pixel[2] << 16);
      return number ? keys[number] : undefined;
    } finally {
      renderer.setRenderTarget(target);
      for (const material of materials.values()) material.dispose();
    }
  }

  detach(view: Plan3dViewport): void {
    this.views.delete(view);
    this.pending.delete(view);
    this.retireIfUnused();
  }

  private retireIfUnused(): void {
    if (this.views.size || this.startupOwners) return;
    this.document.defaultView?.cancelAnimationFrame(this.request);
    this.document.removeEventListener('visibilitychange', this.visibility);
    this.restoreBudget.finish();
    this.probe = undefined;
    this.releaseStartupScenes();
    if (this.renderer) this.retireRenderer(this.renderer);
    this.renderer = undefined;
    if (sharedByDocument.get(this.document) === this) sharedByDocument.delete(this.document);
  }
}

/** Visible waiting allowed before the first complete frame, and how much of the
 * page's own drawing is left out of it: a slow GPU can compile the first
 * programs for longer than the whole wait (#1973). */
const FIRST_FRAME_WAIT_MS = 12_000;
const FIRST_FRAME_WORK_MS = 30_000;
const REFINE_POLL_MS = 40;
const REFINE_START_MS = 100;
const MAX_REFINE_ROUNDS = 5;
/** Visible time only, like the first-frame allowance. */
const REFINE_LIMIT_MS = 30_000;
const STILL_WAIT_MS = 4_000;

export class Plan3dViewport {
  private readonly context: CanvasRenderingContext2D;
  private readonly output: Plan3dOutput;
  private readonly resize: ResizeObserver;
  private readonly intersection: IntersectionObserver | undefined;
  private frame: Plan3dFrame | undefined;
  private painted: Plan3dFrame | undefined;
  private pulseClip: PulseArea | undefined | null = null;
  private cssSize: Size = { width: 0, height: 0 };
  private visible = true;
  private disposed = false;
  private drawMs = 0;
  private readonly motionResolution = new Plan3dMotionResolution();
  /** UI Lab compares GPUs at a constant raster. No product control sets it. */
  fullMotion = false;
  /** Paints of a moving camera and of an animation under a still one. Only the
   * camera reduces its raster, so an animation must not replace its scale. A
   * series is one movement: the pause after it belongs to no frame rate. */
  private readonly moved = {
    camera: { series: 0, frames: 0, at: 0, width: 0, height: 0, scale: 1 },
    animation: { series: 0, frames: 0, at: 0, width: 0, height: 0, scale: 1 },
  };
  private cameraStill = true;
  private animationStill = true;
  private displayLost = false;
  private recoveryPending = false;
  private fullCopy = false;
  private readonly displayBudget: Plan3dRestoreBudget;
  private readonly initialBudget: Plan3dRestoreBudget;
  private initialComplete = false;
  private readonly firstFrameShaders = new Plan3dFirstFrameShaders<Plan3dFrame>();
  private readonly reveal: Plan3dShadowReveal;
  private refinement?: { links?: { ready(): boolean; release(): void }; timer: number; looked: number; waited: number;
    since?: number; rounds: number };
  /** One hidden frame has compiled the programs and filled the GPU. */
  private warmedUp = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly failure: (phase: Plan3dFailurePhase) => void,
    private readonly onPaint: (frame: Plan3dFrame) => void, private readonly onResume?: () => void,
    private readonly onOutput?: (event: Plan3dOutputEvent) => void,
    private readonly onRefine?: (pending: boolean) => void) {
    const document = canvas.ownerDocument;
    const window = document.defaultView;
    const context = canvas.getContext('2d');
    if (!window?.ResizeObserver || !context) throw new Plan3dRenderError('context');
    this.context = context;
    this.reveal = new Plan3dShadowReveal(canvas, context);
    const output = outputFor(document);
    this.output = output;
    const clock = {
      now: () => window.performance.now(),
      setTimeout: (callback: () => void, delay: number) => window.setTimeout(callback, delay),
      clearTimeout: (id: number) => window.clearTimeout(id),
    };
    this.displayBudget = new Plan3dRestoreBudget(clock, () => this.fail('canvas-lost'));
    this.initialBudget = new Plan3dRestoreBudget(clock, () => this.fail('first-frame'), FIRST_FRAME_WAIT_MS, FIRST_FRAME_WORK_MS);
    canvas.addEventListener('contextlost', this.canvasLost);
    canvas.addEventListener('contextrestored', this.canvasRestored);
    this.resize = new window.ResizeObserver(([entry]) => {
      if (!entry) return;
      const resized = entry.contentRect.width !== this.cssSize.width || entry.contentRect.height !== this.cssSize.height;
      this.cssSize = { width: entry.contentRect.width, height: entry.contentRect.height };
      if (resized && this.recoveryPending) this.onOutput?.('display-geometry');
      this.painted = undefined;
      if (resized) this.motionResolution.forget();
      if (!this.frame?.motion) this.onResume?.();
      this.output.queue(this);
    });
    this.resize.observe(canvas);
    if (window.IntersectionObserver) {
      this.intersection = new window.IntersectionObserver(([entry]) => {
        this.visible = entry?.isIntersecting === true;
        this.initialBudget.visibility(this.visible && !document.hidden);
        if (this.visible) this.output.queue(this);
      });
      this.intersection.observe(canvas);
    }
    output.attach(this);
  }

  get blocked(): boolean { return this.output.unavailable || this.displayLost || !!this.context.isContextLost?.(); }
  get keepsFullPixels(): boolean { return this.fullCopy && !this.displayLost && !this.context.isContextLost?.(); }

  get visibleForPreparation(): boolean { return this.visible && !this.canvas.ownerDocument.hidden; }
  get settledForPreparation(): boolean {
    return this.visibleForPreparation && this.keepsFullPixels && !this.blocked && !this.recoveryPending
      && !!this.painted?.complete && !this.painted.motion && !this.painted.moving && this.painted === this.frame
      && !this.refinement && !this.reveal.active;
  }

  hasCompleteCopyOf(scene: Scene): boolean {
    return this.keepsFullPixels && !this.blocked && !this.recoveryPending && this.painted?.scene === scene;
  }

  /** A new floor owes the same first frame as a new viewport: link its
   * programs off the main thread and let exact shadows follow. A parked floor
   * has them already. Retained pixels stay on the canvas in both cases. */
  enterScene(resident: boolean): void {
    this.firstFrameShaders.reset();
    this.initialBudget.finish();
    this.warmedUp = false;
    this.initialComplete = resident;
  }

  /** No complete frame of the current scene has been painted yet. Replacing
   * the pending one with a repaint of itself would restart its preparation. */
  get awaitsFirstFrame(): boolean { return !this.initialComplete; }

  /** Stop this viewport's own paints of a scene that is about to be replaced.
   * Returns whether a picture was still owed. */
  suspend(): boolean {
    const owed = !!this.refinement || this.reveal.active || this.frame !== this.painted;
    this.output.unqueue(this);
    this.pauseRefinement();
    // A floor left before its first frame must neither wake up nor run out of time.
    this.firstFrameShaders.reset();
    this.initialBudget.finish();
    return owed;
  }

  pauseRefinement(): void {
    this.stopRefinement();
    this.releaseLinks?.();
    this.releaseLinks = undefined;
  }

  /** Render into disposable pixels using the document's renderer. A parked
   * world does not register as a viewport, nor can it publish a visible frame. */
  async prepareFloor(frame: Plan3dFrame, gate: () => Promise<void>, current: () => boolean): Promise<boolean> {
    const valid = () => current() && !this.disposed && !this.blocked && !this.recoveryPending;
    const light = plan3dSceneLight(frame.scene);
    await gate();
    if (!valid()) return false;
    const depth = this.output.linkDepth(frame);
    try {
      for (let attempt = 0; depth && !depth.ready(); attempt++) {
        if (attempt === 80 || !valid()) return false;
        await gate();
      }
      light?.releaseDepth();
    } finally { depth?.release(); }
    await gate();
    if (!await this.output.linkPreparedFloor(frame, valid, gate)) return false;
    const canvas = this.canvas.ownerDocument.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return false;
    const size = this.layoutSize();
    const scale = Math.min(1, 512 / Math.max(1, size.width, size.height));
    const pixels = { width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
    try {
      for (let attempt = 0; attempt < 120; attempt++) {
        await gate();
        if (!valid() || !this.output.draw(frame, context, pixels)) return false;
        if (!light?.shadowsPending && !light?.reflections.pending) return true;
      }
      return false;
    } finally { canvas.width = canvas.height = 0; }
  }

  /** Motion uses ResizeObserver's CSS dimensions, not a layout read after
   * changing the previous frame's overlays. Only startup needs a fallback. */
  layoutSize(): Size {
    return this.cssSize.width > 0 && this.cssSize.height > 0 ? this.cssSize : this.canvas.getBoundingClientRect();
  }

  /** Exact shadows are linked after the plan is already on screen. */
  private refine(): void {
    if (this.refinement || !this.painted || !this.output.heldLight(this.painted)) return;
    const window = this.canvas.ownerDocument.defaultView;
    if (!window) return;
    // Let the browser show this frame before the GPU gets the heavy sources.
    this.refinement = { looked: window.performance.now(), waited: 0, rounds: 0,
      timer: window.setTimeout(() => this.pollRefinement(), REFINE_START_MS) };
    this.onRefine?.(true);
  }

  private stopRefinement(): void {
    const refinement = this.refinement;
    this.reveal.cancel();
    if (!refinement) return;
    this.refinement = undefined;
    this.canvas.ownerDocument.defaultView?.clearTimeout(refinement.timer);
    refinement.links?.release();
    this.onRefine?.(false);
  }

  private pollRefinement(): void {
    const refinement = this.refinement, { painted } = this;
    const window = this.canvas.ownerDocument.defaultView;
    if (!refinement || !window) return;
    const light = painted && this.output.heldLight(painted);
    if (painted && !light) { this.stopRefinement(); return; }
    const now = window.performance.now(), visible = this.visible && !this.canvas.ownerDocument.hidden;
    if (visible) refinement.waited += now - refinement.looked;
    refinement.looked = now;
    // A driver that never reports completion must not cost the shadows.
    const overdue = refinement.waited > REFINE_LIMIT_MS;
    try {
      if (painted && light && !this.blocked) {
        if (!refinement.links) refinement.links = this.output.linkDepth(painted);
        else if (visible && (overdue || refinement.links.ready() && !light.ledShadows.pending)) {
          refinement.since ??= now;
          // Fade over a still picture. Endless rotation must not wait forever.
          const still = !painted.motion && !painted.moving && this.painted === this.frame;
          if (still || now - refinement.since > STILL_WAIT_MS) {
            // Something may have joined the plan during the long link.
            const last = refinement.links;
            refinement.links = this.output.linkDepth(painted);
            last.release();
            if (overdue || refinement.links?.ready() || ++refinement.rounds > MAX_REFINE_ROUNDS) {
              this.revealShadows(painted, still);
              return;
            }
          }
        }
      }
    } catch {
      // The ordinary paint owns shader diagnostics and recovery.
      if (painted) this.revealShadows(painted, false);
      return;
    }
    refinement.timer = window.setTimeout(() => this.pollRefinement(), REFINE_POLL_MS);
  }

  private revealShadows(painted: Plan3dFrame, fade: boolean): void {
    const reduced = this.canvas.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const links = this.refinement?.links;
    if (this.refinement) this.refinement.links = undefined;
    this.stopRefinement();
    if (fade && !reduced) this.reveal.begin(painted.camera);
    this.output.heldLight(painted)?.releaseDepth();
    this.output.depthLinked();
    // The live materials take over these programs in the next paint.
    this.releaseLinks = links?.release;
    this.present({ ...this.frame ?? painted }, true);
  }
  private releaseLinks?: () => void;

  gpuLost(): void {
    this.stopRefinement();
    this.firstFrameShaders.reset();
    this.warmedUp = false;
    this.initialBudget.finish();
    this.recoveryPending = true;
    this.onOutput?.('webgl-lost');
  }

  gpuRestored(): void {
    this.painted = undefined;
    this.onOutput?.('webgl-restored');
    this.initialBudget.begin(this.visible && !this.canvas.ownerDocument.hidden);
    this.resume();
  }

  visibilityChanged(): void {
    const visible = !this.canvas.ownerDocument.hidden;
    this.displayBudget.visibility(visible);
    this.initialBudget.visibility(visible && this.visible);
  }

  private readonly canvasLost = () => {
    if (this.displayLost || this.disposed) return;
    this.displayLost = this.recoveryPending = true;
    this.firstFrameShaders.reset();
    this.initialBudget.finish();
    this.stopRefinement();
    this.fullCopy = false;
    this.painted = undefined;
    // Unlike WebGL, cancelling the Canvas2D event prevents its restoration.
    this.displayBudget.begin(!this.canvas.ownerDocument.hidden);
    this.onOutput?.('canvas-lost');
  };

  private readonly canvasRestored = () => {
    if (!this.displayLost || this.disposed) return;
    this.displayLost = false;
    this.onOutput?.('canvas-restored');
    this.initialBudget.begin(this.visible && !this.canvas.ownerDocument.hidden);
    this.resume();
  };

  present(frame: Plan3dFrame, immediate = false): void {
    if (this.disposed || this.frame === frame) return;
    this.frame = frame;
    if (!this.initialComplete && !this.recoveryPending)
      this.initialBudget.begin(this.visible && !this.canvas.ownerDocument.hidden);
    if (immediate) this.output.paintNow(this);
    else this.output.queue(this);
  }

  resume(): void {
    if (this.disposed) return;
    this.onResume?.();
    this.output.queue(this);
  }

  /** Size of the scene raster of the last painted frame. */
  get sceneSize(): Size { return this.sceneRaster ?? { width: this.canvas.width, height: this.canvas.height }; }
  private sceneRaster?: Size;

  pixelSize(motionScale = 1): Size {
    const width = this.cssSize.width || this.canvas.clientWidth;
    const height = this.cssSize.height || this.canvas.clientHeight;
    const dpr = this.canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const density = motionScale * Math.min(dpr, 2, Math.sqrt(PIXEL_LIMIT / width / height));
    return { width: Math.max(1, Math.floor(width * density)), height: Math.max(1, Math.floor(height * density)) };
  }

  /** The next animation step starts another movement. Its end is not marked:
   * the last step is still queued when the animation is already over. */
  beginAnimation(): void { this.animationStill = true; }

  /** Passive facts for support and UI Lab. Reading them never draws. */
  get facts() {
    return { width: this.canvas.width, height: this.canvas.height,
      pixelRatio: this.canvas.ownerDocument.defaultView?.devicePixelRatio || 1,
      motion: this.moved.camera.frames ? { ...this.moved.camera } : undefined,
      animation: this.moved.animation.frames ? { ...this.moved.animation } : undefined };
  }

  /** Reuse the settled camera, picking and overlays. A pending scene update
   * always wins, and the next full paint invalidates the projected bounds. */
  paintPulse(frame: Plan3dFrame, rings: readonly Plan3dPulseRing[]): void {
    if (this.disposed || !this.visible || this.blocked || this.recoveryPending ||
        !this.painted || this.frame !== this.painted) return;
    const size = this.pixelSize();
    if (!this.fullCopy || this.reveal.active || this.painted.motion || this.painted.moving || frame.camera !== this.painted.camera ||
        frame.scene !== this.painted.scene || size.width !== this.canvas.width || size.height !== this.canvas.height) {
      this.present({ ...frame }, true);
      return;
    }
    if (this.pulseClip === null) this.pulseClip = pulseArea(rings, frame.camera, size.width, size.height);
    const area = this.pulseClip;
    if (area && (!area.width || !area.height)) return;
    if (!this.output.draw(this.painted, this.context, size, false, area) && this.context.isContextLost?.()) this.canvasLost();
  }

  paint(): void {
    const frame = this.frame;
    const { width, height } = this.cssSize;
    if (!frame || frame === this.painted || !this.visible || width <= 0 || height <= 0 || this.disposed) return;
    if (this.context.isContextLost?.()) this.canvasLost();
    if (this.blocked || this.recoveryPending && frame.complete === false) return;
    const retained = frame.holdIncomplete && this.fullCopy && frame.complete === false;
    if (retained && this.initialComplete) return;
    // Nobody sees a frame before the first complete one. Drawing the scene
    // again for every texture and model that arrives only delays that one.
    if (!this.initialComplete && this.warmedUp && frame.complete === false) return;
    const window = this.canvas.ownerDocument.defaultView;
    const clock = this.canvas.ownerDocument.timeline.currentTime;
    const now = typeof clock === 'number' ? clock : window?.performance.now() ?? 0;
    if (frame.motion || frame.moving) this.motionResolution.move();
    else this.motionResolution.rest(now);
    // An animation can be painted between two steps of a moving camera.
    if (!frame.motion && !frame.animated) this.cameraStill = true;
    try {
      if (!this.initialComplete && this.firstFrameShaders.wait(frame, () => {
        const submission = window?.performance.now() ?? 0;
        // A newer view of the same floor waits for these links as well.
        const links = this.output.compileFirstFrame(frame,
          () => this.frame?.scene === frame.scene && !this.disposed);
        if (links) {
          this.initialBudget.worked((window?.performance.now() ?? 0) - submission);
          this.initialBudget.workInProgress(true);
        }
        return links;
      }, () => {
        this.initialBudget.workInProgress(false);
        this.output.queue(this);
      })) return;
      // The links of this frame are on their way; the previous floor stays.
      if (retained) return;
      const start = window?.performance.now() ?? 0;
      const scale = !this.fullMotion && (frame.motion || frame.moving) ? this.motionResolution.scale : 1;
      const size = this.pixelSize(), scene = scale < 1 ? this.pixelSize(scale) : undefined;
      if (!this.output.draw(frame, this.context, size, !this.initialComplete || this.recoveryPending, undefined, scene)) {
        if (this.context.isContextLost?.()) this.canvasLost();
        return;
      }
      this.drawMs = (window?.performance.now() ?? 0) - start;
      this.sceneRaster = scene;
      if (frame.motion || frame.animated) {
        if (frame.motion && !this.fullMotion) this.motionResolution.painted(now);
        // Two paints in one browser frame are one picture for the viewer.
        const moved = frame.motion ? this.moved.camera : this.moved.animation;
        if (frame.motion ? this.cameraStill : this.animationStill) moved.series++;
        if (frame.motion) this.cameraStill = false; else this.animationStill = false;
        if (now !== moved.at) moved.frames++;
        Object.assign(moved, scene ?? size, { at: now, scale });
      }
      this.releaseLinks?.();
      this.releaseLinks = undefined;
      this.reveal.painted(frame.camera);
      this.painted = frame;
      this.pulseClip = null;
      this.fullCopy = frame.complete !== false;
      if (this.fullCopy) {
        this.initialComplete = true;
        this.firstFrameShaders.reset();
        this.initialBudget.finish();
        this.recoveryPending = false;
        this.output.completePaint();
        this.displayBudget.finish();
      } else if (!this.initialComplete) {
        this.warmedUp = true;
        this.initialBudget.worked(this.drawMs);
      }
      this.onPaint(frame);
      if (this.fullCopy) this.refine();
    } catch (error) {
      this.fail(plan3dFailurePhase(error, this.initialComplete ? 'resource' : 'first-frame'));
    }
  }

  /** Coordinates are fractions of the visible canvas, from its top left. */
  interactiveFrame(x: number, y: number): Plan3dFrame | undefined {
    if (this.disposed || !this.visible || !this.painted || this.recoveryPending || this.blocked || this.canvas.ownerDocument.hidden
      || !(x >= 0 && x < 1 && y >= 0 && y < 1)) return undefined;
    return this.painted;
  }

  pointOnSection(x: number, y: number) {
    const frame = this.interactiveFrame(x, y);
    if (frame?.sectionHeight === undefined) return undefined;
    return plan3dPointAtHeight(frame.camera, x, y, frame.sectionHeight);
  }

  /** A null result is a covered pixel with no device action. */
  pick(x: number, y: number, depthLimit = 1): string | null | undefined {
    const frame = this.interactiveFrame(x, y);
    if (!frame) return undefined;
    try {
      return this.output.pick(frame, x, y, this.canvas, depthLimit);
    } catch {
      this.fail();
      return undefined;
    }
  }

  async snapshot(frame: Plan3dFrame, size: Size, signal?: AbortSignal): Promise<Blob | null> {
    const current = () => !this.disposed && !this.blocked && !this.recoveryPending && !signal?.aborted;
    if (!current()) return null;
    const canvas = this.canvas.ownerDocument.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) return Promise.resolve(null);
    const scale = Math.min(1, Math.sqrt(2_000_000 / size.width / size.height));
    if (!this.output.draw(frame, context, { width: Math.max(1, Math.floor(size.width * scale)),
      height: Math.max(1, Math.floor(size.height * scale)) })) return Promise.resolve(null);
    return new Promise<Blob | null>(resolve => canvas.toBlob(blob => {
      canvas.width = canvas.height = 0;
      resolve(blob);
    }, 'image/webp', .85)).then(startupWebpFromCanvas);
  }

  fail(phase: Plan3dFailurePhase = 'resource'): void {
    if (this.disposed) return;
    this.dispose();
    this.failure(phase);
  }

  dispose(): void {
    if (this.disposed) return;
    this.stopRefinement();
    this.releaseLinks?.();
    this.releaseLinks = undefined;
    this.disposed = true;
    this.firstFrameShaders.reset();
    this.displayBudget.finish();
    this.initialBudget.finish();
    this.canvas.removeEventListener('contextlost', this.canvasLost);
    this.canvas.removeEventListener('contextrestored', this.canvasRestored);
    this.resize.disconnect();
    this.intersection?.disconnect();
    this.frame = undefined;
    this.painted = undefined;
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.output.detach(this);
  }
}
