import { AlwaysStencilFunc, BackSide, Camera, DepthTexture, DoubleSide, EqualStencilFunc, FrontSide, GLSL3, Group,
  KeepStencilOp, LinearFilter, Mesh, MeshBasicMaterial, NoBlending, PlaneGeometry, ReplaceStencilOp, REVISION, Scene,
  ShaderMaterial, SRGBColorSpace, UnsignedIntType, Vector2, WebGLRenderTarget, type Material, type Object3D,
  type RenderTargetOptions, type WebGLRenderer } from 'three';

/** A large multisampled buffer should not outlive a finished gesture for long. */
const IDLE_RELEASE_MS = 30_000;
/** Above this many pixels (2560x1600) smoothing the whole moving picture costs an
 * integrated GPU more than the smaller scene saves, and a stepped rim of an
 * icon is too fine to notice. Its glyph is a texture and stays the same. */
const SMOOTH_PIXELS = 4_200_000;

type Size = { width: number; height: number };
type Item = { object: Object3D; material: Material; renderOrder: number };
type Lists = { opaque: Item[]; transmissive: Item[]; transparent: Item[];
  sort(opaque: unknown, transparent: unknown): void };

/** Depth of the reduced scene that hides the icons; `hpScene` is its size, or
 * zero while the picture is painted whole. */
const veil = { hpVeil: { value: null as DepthTexture | null }, hpScene: { value: new Vector2() }, hpCanvas: { value: new Vector2(1, 1) } };
// Depth is affine on screen over a plane, so its interpolation is exact there.
// The resolved sample can lie half a texel aside: allow for the slope, taking
// the gentler side where two surfaces meet.
const VEIL = `
  uniform highp sampler2D hpVeil; uniform vec2 hpScene, hpCanvas;
  float hpDepth(ivec2 p) { return texelFetch(hpVeil, clamp(p, ivec2(0), ivec2(hpScene) - 1), 0).r; }
  bool hpVeiled() {
    vec2 at = gl_FragCoord.xy / hpCanvas * hpScene, p = at - .5, f = fract(p);
    ivec2 i = ivec2(floor(p)), n = ivec2(floor(at));
    float a = hpDepth(i), b = hpDepth(i + ivec2(1, 0)), c = hpDepth(i + ivec2(0, 1)), d = hpDepth(i + ivec2(1, 1)), here = hpDepth(n);
    float slope = min(abs(hpDepth(n - ivec2(1, 0)) - here), abs(hpDepth(n + ivec2(1, 0)) - here))
      + min(abs(hpDepth(n - ivec2(0, 1)) - here), abs(hpDepth(n + ivec2(0, 1)) - here));
    return gl_FragCoord.z > mix(mix(a, b, f.x), mix(c, d, f.x), f.y) + .5 * slope + 2e-7;
  }
`;

function veiled(material: Material): void {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(material, shader, renderer);
    Object.assign(shader.uniforms, veil);
    shader.fragmentShader = VEIL + shader.fragmentShader.replace('void main() {', 'void main() { if (hpScene.x > 0.0 && hpVeiled()) discard;');
  };
  material.customProgramCacheKey = () => key.call(material) + ':veil';
}

/** Device icons, readings and room captions keep the full raster in motion.
 * Call it once their materials are complete. */
export function markPlan3dInk(mesh: Mesh): void {
  mesh.userData.plan3dInk = true;
  for (const material of new Set([mesh.material].flat())) veiled(material);
}

/** Walls carry icons almost in their own plane. The stretched depth is too
 * coarse there, so the sharp pass writes their exact depth again. */
export function markPlan3dWalls(...groups: Object3D[]): void { for (const group of groups) group.userData.plan3dWalls = true; }

function wall({ object, material }: Item): boolean {
  if (material.transparent || !material.depthWrite || !material.colorWrite || material.polygonOffset) return false;
  for (let node: Object3D | null = object; node; node = node.parent) if (node.userData.plan3dWalls) return true;
  return false;
}

const ink = ({ object }: Item): boolean => object.userData.plan3dInk === true;

/** A window or a translucent wall in front of an icon tints it once more at
 * full size, on the pixels of the icon alone. */
function tint({ object, material, renderOrder }: Item): boolean {
  return material.transparent && renderOrder >= 0 && !(object as { isLine?: boolean }).isLine;
}

function keep(items: Item[], accept: (item: Item) => boolean): void {
  let count = 0;
  for (const item of items) if (accept(item)) items[count++] = item;
  items.length = count;
}

/** Paints a moving scene into a smaller buffer, stretches it over the canvas and
 * adds the icons and captions at full size. Work at full size is limited to
 * the pixels of the icons: an integrated GPU pays for every other one (#2170). */
export class Plan3dMotionLayers {
  private target?: WebGLRenderTarget;
  private linked = false;
  private stage?: WebGLRenderTarget;
  private idle?: ReturnType<typeof setTimeout>;
  private failed = REVISION !== '187';
  private readonly wallDepth = [FrontSide, BackSide, DoubleSide].map(side => new MeshBasicMaterial({ colorWrite: false, side }));
  private readonly camera = new Camera();
  private readonly cover = new Scene();
  private readonly material = new ShaderMaterial({
    glslVersion: GLSL3, blending: NoBlending, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { paint: { value: null } },
    vertexShader: 'out vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D paint; in vec2 at; out vec4 color; void main() { color = texture(paint, at); }',
  });

  constructor() {
    const mesh = new Mesh(new PlaneGeometry(2, 2), this.material);
    mesh.frustumCulled = false;
    this.cover.add(mesh);
  }

  get usable(): boolean { return !this.failed; }

  /** Submit the extra programs before the first gesture needs it. */
  link(renderer: WebGLRenderer, scene: Scene): void {
    if (!this.usable || this.linked) return;
    this.linked = true;
    renderer.compile(this.cover, this.camera);
    const { geometry } = this.cover.children[0] as Mesh;
    const walls = new Group().add(...this.wallDepth.map(material => new Mesh(geometry, material)));
    renderer.compile(walls, this.camera, scene);
  }

  /** Largest picture whose icons are multisampled in motion. */
  smoothPixels = SMOOTH_PIXELS;

  /** Paints the frame through a multisampled buffer of our own, so that the
   * canvas itself can stay single-sampled (#2170). `size` asks for a smaller
   * scene, which is always multisampled. False leaves the canvas to an
   * ordinary single pass. */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, size?: Size): boolean {
    if (!this.usable) return false;
    try {
      const { x, y } = renderer.getDrawingBufferSize(veil.hpCanvas.value);
      if (size && x * y > this.smoothPixels && this.layered(renderer, null, scene, camera, size)) return true;
      const stage = this.stageFor(renderer, x, y);
      if (!stage) return false;
      renderer.getScissor(stage.scissor);
      stage.scissorTest = renderer.getScissorTest();
      if (!size || !this.layered(renderer, stage, scene, camera, size)) {
        renderer.setRenderTarget(stage);
        renderer.render(scene, camera);
      }
      this.copy(renderer, stage, null);
    } finally { renderer.setRenderTarget(null); }
    return true;
  }

  private copy(renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget | null): void {
    this.material.uniforms.paint.value = from.texture;
    renderer.setRenderTarget(to);
    renderer.render(this.cover, this.camera);
  }

  private layered(renderer: WebGLRenderer, output: WebGLRenderTarget | null, scene: Scene, camera: Camera, size: Size): boolean {
    const target = this.targetFor(renderer, size);
    if (!target) return false;
    clearTimeout(this.idle);
    this.idle = setTimeout(() => this.release(), IDLE_RELEASE_MS);
    const list = (renderer.renderLists as unknown as { get(scene: Scene, depth: number): Lists }).get(scene, 0);
    const { sort } = list, prepare = scene.onBeforeRender, { autoClear } = renderer;
    const updates = scene.matrixWorldAutoUpdate, paint = renderer.renderBufferDirect, { stencil } = renderer.state.buffers;
    let sharpPass = false, armed = false;
    // The list belongs to this scene. Shadow passes that run while the scene
    // is being prepared must still see all of it.
    list.sort = (opaque, transparent) => {
      if (armed) {
        keep(list.opaque, item => ink(item) === sharpPass || sharpPass && this.wall(item));
        keep(list.transparent, item => ink(item) === sharpPass || sharpPass && tint(item));
        if (sharpPass) list.transmissive.length = 0;
      }
      sort(opaque, transparent);
    };
    try {
      scene.onBeforeRender = (...input) => { prepare.apply(scene, input); armed = true; };
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      this.copy(renderer, target, output);
      sharpPass = true;
      scene.onBeforeRender = () => {};
      scene.matrixWorldAutoUpdate = false;
      renderer.autoClear = false;
      veil.hpVeil.value = target.depthTexture;
      veil.hpScene.value.set(size.width, size.height);
      stencil.setTest(true); stencil.setLocked(true); stencil.setMask(255);
      renderer.renderBufferDirect = (...input) => {
        const marked = input[4].userData.plan3dInk === true;
        stencil.setFunc(marked ? AlwaysStencilFunc : EqualStencilFunc, 1, 255);
        stencil.setOp(KeepStencilOp, KeepStencilOp, marked ? ReplaceStencilOp : KeepStencilOp);
        // Walls only write depth and have to reach every pixel.
        if ((input[3] as Material).colorWrite === false) stencil.setFunc(AlwaysStencilFunc, 1, 255);
        paint.apply(renderer, input);
      };
      renderer.render(scene, camera);
    } finally {
      renderer.renderBufferDirect = paint;
      stencil.setLocked(false); stencil.setTest(false);
      veil.hpVeil.value = null;
      veil.hpScene.value.set(0, 0);
      renderer.autoClear = autoClear;
      scene.matrixWorldAutoUpdate = updates;
      scene.onBeforeRender = prepare;
      list.sort = sort;
    }
    return true;
  }

  /** Three fills a list item again for every render, so it can be changed. */
  private wall(item: Item): boolean {
    if (!wall(item)) return false;
    item.material = this.wallDepth.find(({ side }) => side === item.material.side)!;
    item.renderOrder = -Infinity;
    return true;
  }

  private targetFor(renderer: WebGLRenderer, { width, height }: Size): WebGLRenderTarget | undefined {
    if (this.target?.width === width && this.target.height === height) return this.target;
    this.release();
    return this.target = this.allocate(renderer, width, height, {
      depthTexture: new DepthTexture(width, height, UnsignedIntType) });
  }

  private stageFor(renderer: WebGLRenderer, width: number, height: number): WebGLRenderTarget | undefined {
    if (this.stage?.width === width && this.stage.height === height) return this.stage;
    this.stage?.dispose();
    return this.stage = this.allocate(renderer, width, height, {
      stencilBuffer: true, resolveDepthBuffer: false, resolveStencilBuffer: false });
  }

  private allocate(renderer: WebGLRenderer, width: number, height: number, options: RenderTargetOptions): WebGLRenderTarget | undefined {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const target = new WebGLRenderTarget(width, height, {
      samples: Math.min(4, renderer.capabilities.maxSamples || 0), generateMipmaps: false, colorSpace: SRGBColorSpace,
      minFilter: LinearFilter, magFilter: LinearFilter, ...options,
    });
    // The same encoded bytes, blending and shader programs as on the canvas.
    // A linear target would link every material again at the first gesture.
    target.texture.internalFormat = 'RGBA8';
    (target as WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    // Errors of earlier calls stay queued until somebody reads them.
    for (let i = 0; i < 8 && gl.getError() !== gl.NO_ERROR; i++);
    renderer.initRenderTarget(target);
    renderer.setRenderTarget(target);
    const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE && gl.getError() === gl.NO_ERROR;
    renderer.setRenderTarget(null);
    if (ready) return target;
    target.depthTexture?.dispose(); target.dispose();
    // A lost context is not a verdict on the next one.
    this.failed = !gl.isContextLost();
    return undefined;
  }

  /** The buffer of the last moving frame, for diagnostics and checks. */
  get size(): Size | undefined { return this.target && { width: this.target.width, height: this.target.height }; }

  release(): void {
    clearTimeout(this.idle);
    this.target?.depthTexture?.dispose();
    this.target?.dispose();
    this.target = undefined;
  }

  dispose(): void {
    this.release();
    this.stage?.dispose();
    this.stage = undefined;
    this.material.dispose();
    for (const material of this.wallDepth) material.dispose();
    for (const mesh of this.cover.children) (mesh as Mesh).geometry.dispose();
  }
}
