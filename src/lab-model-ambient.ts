import { Box3, Color, DepthTexture, DoubleSide, Matrix4, Mesh, MeshBasicMaterial,
  NearestFilter, NoBlending, OrthographicCamera, RedFormat, Scene, UnsignedIntType,
  Vector3, Vector4, WebGLRenderTarget, type Group, type Material, type WebGLRenderer } from 'three';

const SAMPLES = 16;
const TILE = 192;
const GRID = 4;

/** Cached hemispherical visibility of the original model.
 * Only ambient light is attenuated; authored textures and geometry are untouched.
 * Capture directions live in model space, so camera motion cannot move the shading.
 */
export class LabModelAmbient {
  private scene = new Scene();
  private target?: WebGLRenderTarget;
  private dirty = true;
  private box = new Box3();
  private directions = Array.from({ length: SAMPLES }, (_, i) => {
    const y = 1 - 2 * (i + .5) / SAMPLES, a = i * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt(1 - y * y);
    return new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  });
  private uniforms = {
    uLabAoReady: { value: false },
    uLabAoDepth: { value: null as DepthTexture | null },
    uLabAoMatrices: { value: Array.from({ length: SAMPLES }, () => new Matrix4()) },
    uLabAoPlanes: { value: Array.from({ length: SAMPLES }, () => new Matrix4()) },
    uLabAoDirections: { value: this.directions },
    uLabAoRange: { value: 1 },
    uLabAoBias: { value: .001 },
    uLabAoDepthSpan: { value: 1 },
    uLabAoWorldToModel: { value: new Matrix4() },
  };

  constructor(root: Group) {
    root.updateWorldMatrix(true, true);
    const inverse = root.matrixWorld.clone().invert();
    this.uniforms.uLabAoWorldToModel.value.copy(inverse);
    root.traverseVisible(object => {
      if (!(object instanceof Mesh) || object.userData.hpLightTransparent) return;
      const make = (source: MeshBasicMaterial) => new MeshBasicMaterial({
        side: DoubleSide, map: source.alphaTest > 0 ? source.map : null,
        alphaMap: source.alphaMap, alphaTest: source.alphaTest, opacity: source.opacity,
        vertexColors: source.vertexColors, visible: source.visible && !source.transparent && source.opacity > 0,
        blending: NoBlending, toneMapped: false,
      });
      const source = object.material as MeshBasicMaterial | MeshBasicMaterial[];
      const copy = new Mesh(object.geometry, Array.isArray(source) ? source.map(make) : make(source));
      copy.matrixAutoUpdate = false;
      copy.matrix.multiplyMatrices(inverse, object.matrixWorld);
      copy.matrixWorldNeedsUpdate = true;
      this.scene.add(copy); this.box.expandByObject(copy);
    });
  }

  apply(material: Material): void {
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      Object.assign(shader.uniforms, this.uniforms);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        uniform bool uLabAoReady;
        uniform sampler2D uLabAoDepth;
        uniform mat4 uLabAoMatrices[${SAMPLES}];
        uniform mat4 uLabAoPlanes[${SAMPLES}];
        uniform mat4 uLabAoWorldToModel;
        uniform vec3 uLabAoDirections[${SAMPLES}];
        uniform float uLabAoRange, uLabAoBias, uLabAoDepthSpan;
        float labModelAmbient(vec3 world, vec3 worldNormal) {
          if (!uLabAoReady) return .88;
          vec3 p = (uLabAoWorldToModel * vec4(world, 1.0)).xyz;
          vec3 n = normalize(mat3(uLabAoWorldToModel) * worldNormal);
          p += n * uLabAoBias;
          float blocked = 0.0, total = 0.0;
          for (int i = 0; i < ${SAMPLES}; i++) {
            float weight = max(0.0, dot(n, uLabAoDirections[i]));
            if (weight < .001) continue;
            vec3 q = (uLabAoMatrices[i] * vec4(p, 1.0)).xyz * .5 + .5;
            if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) continue;
            vec2 tile = vec2(float(i % ${GRID}), float(i / ${GRID}));
            vec4 plane = uLabAoPlanes[i] * vec4(n, -dot(n, p));
            vec2 slope = -plane.xy / (abs(plane.z) > .00001 ? plane.z : .00001);
            float visibility = 0.0;
            // Wide, deterministic taps soften silhouettes without screen-space noise.
            for (int j = 0; j < 8; j++) {
              float angle = float(j) * 2.39996323;
              vec2 offset = vec2(cos(angle), sin(angle)) * sqrt((float(j) + .5) / 8.0) * 2.5 / ${TILE}.0;
              vec2 samplePoint = clamp(q.xy + offset, vec2(.5 / ${TILE}.0), vec2(1.0 - .5 / ${TILE}.0));
              vec2 uv = (tile + samplePoint) / ${GRID}.0;
              float receiverDepth = q.z + dot(slope, samplePoint - q.xy);
              float gap = (receiverDepth - texture2D(uLabAoDepth, uv).r) * uLabAoDepthSpan;
              float hit = smoothstep(uLabAoBias, uLabAoBias * 4.0, gap);
              hit *= 1.0 - smoothstep(uLabAoRange * .5, uLabAoRange * 2.0, gap);
              visibility += hit;
            }
            blocked += weight * visibility / 8.0;
            total += weight;
          }
          return .88 * (1.0 - .42 * blocked / max(total, .001));
        }
      `).replace('float hpOcclusion = 1.0;',
        'float hpOcclusion = labModelAmbient(vHpWorld, normalize(vHpNormal) * (gl_FrontFacing ? 1.0 : -1.0));')
        .replace('outgoingLight = hpLit(outgoingLight, 1.0);',
        'outgoingLight = hpLit(outgoingLight, labModelAmbient(vHpWorld, normalize(vHpNormal) * (gl_FrontFacing ? 1.0 : -1.0)));');
    };
    material.customProgramCacheKey = () => key() + ':lab-model-ambient-v1';
  }

  static baseLight(material: Material): void {
    const compile = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer);
      shader.fragmentShader = shader.fragmentShader.replace('float hpOcclusion = 1.0;', 'float hpOcclusion = .88;')
        .replace('outgoingLight = hpLit(outgoingLight, 1.0);',
        'outgoingLight = hpLit(outgoingLight, .88);');
    };
    material.customProgramCacheKey = () => key() + ':model-ambient-base';
  }

  invalidate(): void { this.dirty = true; this.uniforms.uLabAoReady.value = false; }

  prepare(renderer: WebGLRenderer): void {
    if (!this.dirty || this.box.isEmpty()) return;
    const center = this.box.getCenter(new Vector3()), size = this.box.getSize(new Vector3());
    const radius = Math.max(.001, size.length() * .55);
    const range = Math.max(size.x, size.y, size.z) * .38;
    const bias = radius * .0007;
    this.uniforms.uLabAoRange.value = range;
    this.uniforms.uLabAoBias.value = bias;
    this.uniforms.uLabAoDepthSpan.value = radius * 4;
    if (!this.target) {
      const edge = TILE * GRID;
      this.target = new WebGLRenderTarget(edge, edge, { format: RedFormat,
        minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true });
      this.target.depthTexture = new DepthTexture(edge, edge, UnsignedIntType);
    }
    const previous = renderer.getRenderTarget(), viewport = renderer.getViewport(new Vector4());
    const scissor = renderer.getScissor(new Vector4()), scissorTest = renderer.getScissorTest();
    const autoClear = renderer.autoClear, color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(this.target); renderer.autoClear = false;
      renderer.setScissorTest(false); renderer.setClearColor(0xffffff, 1); renderer.clear();
      renderer.setScissorTest(true);
      for (let i = 0; i < SAMPLES; i++) {
        const camera = new OrthographicCamera(-radius, radius, radius, -radius, 0, radius * 4);
        camera.position.copy(center).addScaledVector(this.directions[i], radius * 2);
        camera.lookAt(center); camera.updateMatrixWorld(true);
        this.uniforms.uLabAoMatrices.value[i].multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        this.uniforms.uLabAoPlanes.value[i].copy(this.uniforms.uLabAoMatrices.value[i]).invert().transpose();
        const x = (i % GRID) * TILE, y = Math.floor(i / GRID) * TILE;
        renderer.setViewport(x, y, TILE, TILE); renderer.setScissor(x, y, TILE, TILE);
        renderer.render(this.scene, camera);
      }
    } finally {
      renderer.setRenderTarget(previous); renderer.setViewport(viewport); renderer.setScissor(scissor);
      renderer.setScissorTest(scissorTest); renderer.setClearColor(color, alpha); renderer.autoClear = autoClear;
    }
    this.uniforms.uLabAoDepth.value = this.target.depthTexture;
    this.uniforms.uLabAoReady.value = true;
    this.dirty = false;
  }

  dispose(): void {
    for (const child of this.scene.children) if (child instanceof Mesh)
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.dispose();
    this.scene.clear(); this.target?.dispose();
  }
}
