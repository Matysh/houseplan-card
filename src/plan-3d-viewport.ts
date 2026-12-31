import { Camera, Color, Frustum, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoColorSpace, REVISION,
  Scene, SRGBColorSpace, WebGLRenderer, WebGLRenderTarget, type Material, type Object3D } from 'three';
import { startupWebpFromCanvas } from './startup-floor-wire';
import { Plan3dRestoreBudget } from './plan-3d-recovery-budget';
import { Plan3dFirstFrameShaders } from './plan-3d-first-frame-shaders';
import { plan3dPointAtHeight } from './plan-3d-camera';
import { pulseArea, type PulseArea, type Plan3dPulseRing } from './plan-3d-pulse';
import { plan3dSceneLight, plan3dStartupShaderScene, preparePlan3dColorScene, simplifyPlan3dModels } from './plan-3d-world';
import { assertPlan3dResources, plan3dFailurePhase, Plan3dRenderError,
  readPlan3dShaderDiagnostic, type Plan3dFailurePhase } from './plan-3d-failure';

export interface Plan3dFrame {
  scene: Scene;
  camera: Camera;
  motion?: boolean;
  complete?: boolean;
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

class ModelShaderError extends Plan3dRenderError {}

/** The GPU canvas is detached. Each card keeps its last painted frame in a
 * separate display canvas, while the document shares one WebGL context. */
class Plan3dOutput {
  private renderer: WebGLRenderer | undefined;
  private readonly pickTarget = new WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: false });
  private readonly pickCamera = new Camera();
  private readonly pickCrop = new Matrix4();
  private readonly pickFrustum = new Frustum();
  private readonly pixel = new Uint8Array(4);
  private readonly views = new Set<Plan3dViewport>();
  private readonly pending = new Set<Plan3dViewport>();
  private startupOwners = 0;
  private disposeStartupScene?: () => void;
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
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true });
    if (!context) throw new Plan3dRenderError('context');
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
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
      if (renderer.extensions.has('KHR_parallel_shader_compile')) {
        const { scene, dispose } = plan3dStartupShaderScene(this.document);
        const release = () => {
          if (this.disposeStartupScene !== release) return;
          this.disposeStartupScene = undefined;
          dispose();
        };
        this.disposeStartupScene = release;
        const compiling = renderer.compileAsync(scene, this.pickCamera);
        this.retainPrograms(renderer);
        void compiling.then(release, release);
      }
    } catch {
      // Speculative preparation must leave the ordinary paint/error path usable.
      this.disposeStartupScene?.();
    }
    return () => {
      this.startupOwners--;
      this.retireIfUnused();
    };
  }

  private readonly contextLost = (event: Event) => {
    if (event.currentTarget !== this.renderer?.domElement) return;
    event.preventDefault();
    if (this.lost) return;
    this.lost = true;
    this.warmed = new WeakSet();
    this.disposeStartupScene?.();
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

  paintNow(view: Plan3dViewport): void {
    if (this.unavailable || !this.views.has(view)) return;
    this.pending.delete(view);
    if (!this.pending.size && this.request) {
      this.document.defaultView?.cancelAnimationFrame(this.request);
      this.request = 0;
    }
    if (!this.document.hidden) view.paint();
  }

  private scheduleDepthWarmup(renderer: WebGLRenderer, frame: Plan3dFrame): void {
    const { scene, camera } = frame;
    if (frame.complete === false || frame.motion || this.warmed.has(scene)) return;
    const light = plan3dSceneLight(scene);
    if (!light) return;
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

  private renderColor(renderer: WebGLRenderer, frame: Plan3dFrame): void {
    this.shaderFailure = undefined;
    renderer.render(frame.scene, frame.camera);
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

  compileFirstFrame(frame: Plan3dFrame): Promise<unknown> | undefined {
    if (REVISION !== '187') return undefined;
    const renderer = this.rendererFor({ width: 1, height: 1 });
    if (!renderer.extensions.has('KHR_parallel_shader_compile')) return undefined;
    try {
      // Camera-dependent color batches are created on demand. Submit their
      // programs with the rest of the scene, without running GPU depth passes.
      preparePlan3dColorScene(frame.scene, frame.camera, renderer);
      // Do not call render or inspect link status on the main thread. The
      // viewport will take a new turn when Three's completion polls finish.
      return renderer.compileAsync(frame.scene, frame.camera);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  draw(frame: Plan3dFrame, context: CanvasRenderingContext2D, size: Size, initial = false, area?: PulseArea): boolean {
    if (this.unavailable || context.isContextLost?.()) return false;
    const previous = this.renderer;
    const renderer = this.rendererFor(size);
    const source = renderer.domElement;
    const resized = source.width !== size.width || source.height !== size.height;
    if (resized) renderer.setSize(size.width, size.height, false);
    if (area) {
      renderer.setScissor(area.x, size.height - area.y - area.height, area.width, area.height);
      renderer.setScissorTest(true);
    }
    try {
      this.renderColor(renderer, frame);
      if (initial || resized || renderer !== previous) assertPlan3dResources(renderer.getContext());
    } catch (error) {
      // Retry once before copying any pixels to the visible canvas. Other
      // shader failures still go through the normal 3D recovery policy.
      if (!(error instanceof ModelShaderError) || this.unavailable || renderer.getContext().isContextLost()
          || !simplifyPlan3dModels(frame.scene)) throw error;
      this.renderColor(renderer, frame);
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
    this.disposeStartupScene?.();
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
  private motionScale = 1;
  private displayLost = false;
  private recoveryPending = false;
  private fullCopy = false;
  private readonly displayBudget: Plan3dRestoreBudget;
  private readonly initialBudget: Plan3dRestoreBudget;
  private initialComplete = false;
  private readonly firstFrameShaders = new Plan3dFirstFrameShaders<Plan3dFrame>();
  /** One hidden frame has compiled the programs and filled the GPU. */
  private warmedUp = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly failure: (phase: Plan3dFailurePhase) => void,
    private readonly onPaint: (frame: Plan3dFrame) => void, private readonly onResume?: () => void,
    private readonly onOutput?: (event: Plan3dOutputEvent) => void) {
    const document = canvas.ownerDocument;
    const window = document.defaultView;
    const context = canvas.getContext('2d');
    if (!window?.ResizeObserver || !context) throw new Plan3dRenderError('context');
    this.context = context;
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

  /** Motion uses ResizeObserver's CSS dimensions, not a layout read after
   * changing the previous frame's overlays. Only startup needs a fallback. */
  layoutSize(): Size {
    return this.cssSize.width > 0 && this.cssSize.height > 0 ? this.cssSize : this.canvas.getBoundingClientRect();
  }

  gpuLost(): void {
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

  pixelSize(motionScale = 1): Size {
    const width = this.cssSize.width || this.canvas.clientWidth;
    const height = this.cssSize.height || this.canvas.clientHeight;
    const dpr = this.canvas.ownerDocument.defaultView?.devicePixelRatio || 1;
    const density = motionScale * Math.min(dpr, 2, Math.sqrt(PIXEL_LIMIT / width / height));
    return { width: Math.max(1, Math.floor(width * density)), height: Math.max(1, Math.floor(height * density)) };
  }

  /** Reuse the settled camera, picking and overlays. A pending scene update
   * always wins, and the next full paint invalidates the projected bounds. */
  paintPulse(frame: Plan3dFrame, rings: readonly Plan3dPulseRing[]): void {
    if (this.disposed || !this.visible || this.blocked || this.recoveryPending ||
        !this.painted || this.frame !== this.painted) return;
    const size = this.pixelSize();
    if (!this.fullCopy || this.painted.motion || frame.camera !== this.painted.camera ||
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
    // Nobody sees a frame before the first complete one. Drawing the scene
    // again for every texture and model that arrives only delays that one.
    if (!this.initialComplete && this.warmedUp && frame.complete === false) return;
    const window = this.canvas.ownerDocument.defaultView;
    // Copying the shared WebGL backing store is synchronous. On a slow
    // device reduce only raster resolution during motion, never the camera.
    // Latch until the exact frame so adjacent samples don't resize the GPU
    // surface back and forth. A fast view keeps the ordinary raster.
    if (!frame.motion) this.motionScale = 1;
    else if (this.drawMs > 36) this.motionScale = .5;
    try {
      if (!this.initialComplete && this.firstFrameShaders.wait(frame, () => {
        const submission = window?.performance.now() ?? 0;
        const links = this.output.compileFirstFrame(frame);
        if (links) {
          this.initialBudget.worked((window?.performance.now() ?? 0) - submission);
          this.initialBudget.workInProgress(true);
        }
        return links;
      }, () => {
        this.initialBudget.workInProgress(false);
        this.output.queue(this);
      })) return;
      const start = window?.performance.now() ?? 0;
      if (!this.output.draw(frame, this.context, this.pixelSize(this.motionScale), !this.initialComplete || this.recoveryPending)) {
        if (this.context.isContextLost?.()) this.canvasLost();
        return;
      }
      this.drawMs = (window?.performance.now() ?? 0) - start;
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

  snapshot(frame: Plan3dFrame, size: Size): Promise<Blob | null> {
    if (this.disposed || this.blocked || this.recoveryPending) return Promise.resolve(null);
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
