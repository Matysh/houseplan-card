import { Box3, BufferAttribute, BufferGeometry, Camera, Color, DataTexture, DepthTexture, DoubleSide,
  FloatType, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, NoBlending, OrthographicCamera, PerspectiveCamera,
  RedFormat, RGBAFormat, Scene, Texture, UnsignedIntType, Vector3, Vector4, WebGLRenderTarget,
  type Group, type Material, type WebGLRenderer } from 'three';
import { renderLengthFromCm, renderLengthToCm } from './physical-coordinates';
import type { Plan3dLight } from './plan-3d-light-field';
import { assertPlan3dFramebuffer, Plan3dRenderError } from './plan-3d-failure';
import { relativeLightPower } from './plan-3d-light-quality';
import { ShadowAtlas, type ShadowCaster, type ShadowRegion, type ShadowResident } from './plan-3d-shadow-atlas';

const WIDTH = 1024;
export const LED_SHADOW_PROBE_TEXELS = 7; // Emitter position and six cube face tiles.
const AXES = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const UPS = [[0,-1,0],[0,-1,0],[0,0,1],[0,0,-1],[0,-1,0],[0,-1,0]];
const IDENTITY = new Matrix4();
const SOLAR_FLOOR_MAX_Y = Math.sin(20 * Math.PI / 180);
const SOLAR_FLOOR_ALIGNMENT_END_Y = Math.sin(24 * Math.PI / 180);
type ShadowTile = readonly [column: number, row: number, span: number];
type Reservation = { edge: number; tiles: readonly ShadowRegion[]; update: readonly boolean[];
  residents: readonly ShadowResident[]; format: string };
type Shot = { key: string; camera: Camera; sun?: boolean; owner?: string };

// Keep the original eight-decimal GLSL samples, then round to the float32
// values the shader sees. Uploading the shared kernel as a uniform avoids
// array constructors in the generated GLSL (rejected by some Mali drivers).
const SHADOW_FILTER_SIZE = 32;
const SHADOW_FILTER = new Float32Array(SHADOW_FILTER_SIZE * 2);
for (let i = 0; i < SHADOW_FILTER_SIZE; i++) {
  const angle = i * 2.399963229728653, radius = Math.sqrt((i + .5) / SHADOW_FILTER_SIZE);
  SHADOW_FILTER[i * 2] = Number((Math.cos(angle) * radius).toFixed(8));
  SHADOW_FILTER[i * 2 + 1] = Number((Math.sin(angle) * radius).toFixed(8));
}

// Equal arc-length strata in 3D. A small fixed offset breaks up aliasing
// against regularly spaced posts without introducing camera-dependent noise.
export function stripShadowOrigins(source: Plan3dLight, budget: number): number[][] {
  const path = source.points.map(([x,z],i) => new Vector3(x,source.levels?.[i] ?? source.height,z));
  const lengths = [0];
  for (let i=1;i<path.length;i++) lengths.push(lengths[i-1]+path[i].distanceTo(path[i-1]));
  const total = lengths[lengths.length-1];
  if (!total) return [path[0].toArray()];
  const count = Math.min(budget, Math.max(2,Math.ceil(total / renderLengthFromCm(7.5))));
  let end = 1;
  return Array.from({length: count}, (_,i) => {
    const jitter = ((i * .61803398875 + .5) % 1 - .5) * .55;
    const at = total * (i + .5 + jitter) / count;
    while (end < path.length - 1 && lengths[end] <= at) end++;
    return path[end-1].clone().lerp(path[end],(at-lengths[end-1])/(lengths[end]-lengths[end-1])).toArray();
  });
}

export const LED_SHADOW_MAX_PROBES = 32;
export const LED_SHADOW_MAX_PROBES_PER_STRIP = 8;
export const LED_SHADOW_REDUCED_PROBES_PER_STRIP = 4;
export const LED_SHADOW_FACES_PER_FRAME = 16;

/** Give each active strip one probe before increasing density. Stable plan
 * data, not the camera or list order, decides who receives extra probes. */
export function ledShadowBudget(sources: readonly Plan3dLight[], maxPerStrip = LED_SHADOW_MAX_PROBES_PER_STRIP): Map<number, number> {
  const strips = sources.flatMap((source,index) => {
    if (!activeCaster(source,true) || source.points.length < 2) return [];
    const length = source.points.reduce((sum,p,i) => {
      if (!i) return sum;
      const prev = source.points[i - 1];
      return sum + Math.hypot(p[0] - prev[0], p[1] - prev[1],
        (source.levels?.[i] ?? source.height) - (source.levels?.[i-1] ?? source.height));
    },0);
    if (!(length > 1e-8)) return [];
    return [{index,length,id:source.id ?? '',
      limit:Math.min(maxPerStrip,Math.max(1,Math.ceil(length / renderLengthFromCm(7.5))))}];
  }).sort((a,b) => Math.round(b.length * 1e6)-Math.round(a.length * 1e6) || a.id.localeCompare(b.id) || a.index-b.index).slice(0, LED_SHADOW_MAX_PROBES);
  const budget = new Map(strips.map(strip => [strip.index,1]));
  for (let remaining = LED_SHADOW_MAX_PROBES - strips.length; remaining > 0; remaining--) {
    let best: typeof strips[number] | undefined;
    for (const strip of strips) {
      const count = budget.get(strip.index)!;
      if (count < strip.limit && (!best || strip.length / count > best.length / budget.get(best.index)!)) best = strip;
    }
    if (!best) break;
    budget.set(best.index,budget.get(best.index)! + 1);
  }
  return budget;
}

function activeCaster(source: Plan3dLight, stripsOnly: boolean): boolean {
  // Only an authored 3D axis can replace the planar transport mask.
  // Older/direct light adapters can still supply an explicitly clipped 2D
  // Ribbon with one scalar height and no physical axis; it keeps its mask.
  return (stripsOnly ? !!source.ribbon && source.levels?.length === source.points.length : !source.ribbon && (!source.sun || source.intensity > .001))
    && (!!source.surfaces?.length || source.points.length > 0);
}

function cutoutTexture(source: Material, key: 'map' | 'alphaMap'): Texture | null {
  const texture = (source as MeshBasicMaterial)[key];
  return source.alphaTest > 0 && texture instanceof Texture ? texture : null;
}

function depthMaterial(source?: Material): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: 0xffffff, side: DoubleSide, map: source ? cutoutTexture(source, 'map') : null,
    alphaMap: source ? cutoutTexture(source, 'alphaMap') : null, alphaTest: source?.alphaTest ?? 0,
    opacity: source?.opacity ?? 1, vertexColors: source?.vertexColors ?? false,
    visible: !source || source.visible && source.opacity > 0,
    depthTest: true, depthWrite: true, blending: NoBlending, toneMapped: false,
  });
}

/** Only triangle lists with identical depth semantics can share a draw.
 * Procedural plan surfaces already have final world coordinates. Leave
 * transformed, indexed, multi-material and alpha-tested objects to Three's
 * original individual draw so group ranges and cutout UVs stay intact. */
function batchPosition(mesh: Mesh): BufferAttribute | undefined {
  const { material, geometry } = mesh;
  if (mesh.type !== 'Mesh' || Array.isArray(material) || !material.visible || !(material.opacity > 0)
    || material.alphaTest !== 0 || material.vertexColors || !mesh.matrixWorld.equals(IDENTITY)
    || geometry.index || geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity
    || geometry.morphAttributes.position?.length) return;
  const position = geometry.getAttribute('position');
  if (position instanceof BufferAttribute && position.array instanceof Float32Array
    && position.itemSize === 3 && position.count > 0 && position.count % 3 === 0) return position;
}

/** Geometry-based shadows for point and parallel emitters. Camera gestures reuse their depth maps. */
export class Plan3dPhysicalShadows {
  private scene = new Scene();
  private box = new Box3();
  private groups: readonly Group[] = [];
  private floor?: Mesh;
  private geometryRequested = true;
  private geometryKey = '';
  private sourceKey = '';
  private dirty = true;
  private sources: readonly Plan3dLight[] = [];
  private casterSlots: readonly boolean[] = [];
  private stripBudget = new Map<number,number>();
  private readonly ownedGeometry = new Set<BufferGeometry>();
  private target?: WebGLRenderTarget;
  private data?: DataTexture;
  private format?: string;
  /** LED probes: only the tiles referenced by current metadata stay resident. */
  private renderedSlots = new Map<string, ShadowTile>();
  /** Lamps and sunlight: every light owns its regions across toggles. */
  private atlas?: ShadowAtlas;
  /** Lights that share the atlas with fewer others now can be sharper. */
  refining = false;
  readonly uniforms = {
    uHpShadowAtlas: { value: null as DepthTexture | null },
    uHpShadowData: { value: null as DataTexture | null },
    uHpShadowTexel: { value: 0 },
    uHpShadowBias: { value: .01 },
    uHpPointDepthBias: { value: .000004 },
    uHpShadowSoftness: { value: 2 },
    uHpShadowsReady: { value: false },
    uHpShadowFilter: { value: SHADOW_FILTER },
  };

  constructor(private readonly stripsOnly = false) {}
  get pending(): boolean { return this.active && this.dirty; }
  lastFaceCount = 0;

  get active(): boolean { return this.sourceKey !== ''; }

  setSources(sources: readonly Plan3dLight[], pointShadowIds?: readonly string[], maxStripProbes?: number): void {
    // Metadata is indexed by the light shader's source order. Other emitters
    // reserve a slot, but changes to their optical state don't affect depth.
    const allocation = this.stripsOnly && (this.active || sources.some(source => source.ribbon && source.intensity > 0)) ? ledShadowBudget(sources, maxStripProbes) : new Map<number,number>();
    const recipes = sources.map((s,i) => activeCaster(s,this.stripsOnly)
      && (this.stripsOnly ? allocation.has(i) : !pointShadowIds || s.sun || s.id && pointShadowIds.includes(s.id)) ?
      [s.points, s.height, allocation.get(i), s.levels, s.surfaces?.map(part => part.center), s.owner, s.sun?.direction, s.sun?.bottom, s.sun?.top] : null);
    const key = recipes.some(Boolean) ? JSON.stringify(recipes) : '';
    if (key === this.sourceKey) {
      // Brightness decides who gives way in the atlas, not what is drawn.
      if (key) this.sources = sources;
      return;
    }
    this.sourceKey = key;
    this.stripBudget = allocation;
    if (this.stripsOnly && this.sources.some(s=>s.ribbon) !== sources.some(s=>s.ribbon)) this.geometryRequested = true;
    this.sources = key ? sources : [];
    this.casterSlots = key ? recipes.map(Boolean) : [];
    if (!key) {
      this.clearCasters();
      this.clearAtlas();
      this.geometryRequested = true;
    } else {
      this.dirty = true;
    }
  }

  setGeometry(groups: readonly Group[], floor?: Mesh): void {
    this.floor = floor;
    // Keep references only. The first active source sees the latest world
    // matrices even when all preceding scene updates had no physical light.
    this.groups = groups;
    this.geometryRequested = true;
  }

  private prepareGeometry(): void {
    this.geometryRequested = false;
    const includeStripCasters = this.stripsOnly && this.sources.some(s=>s.ribbon);
    const meshes: Mesh[] = [];
    for (const group of this.groups) {
      group.updateWorldMatrix(true, true);
      group.traverseVisible(object => {
        if (object instanceof Mesh && (!object.userData.hpLightTransparent || (includeStripCasters && object.userData.hpStripCaster))) meshes.push(object);
      });
    }
    // The full floor mesh already has the actual stairwell opening cut out.
    if (includeStripCasters && this.floor) {
      this.floor.updateWorldMatrix(true,false);
      meshes.push(this.floor);
    }
    const key = meshes.map(({ uuid, geometry, material, matrixWorld }) => {
      const paint = (source: Material) => {
        const map = cutoutTexture(source, 'map'), alphaMap = cutoutTexture(source, 'alphaMap');
        return [source.visible, source.opacity, source.alphaTest, source.vertexColors,
          map?.id, map?.version, alphaMap?.id, alphaMap?.version].join(',');
      };
      const position = geometry.getAttribute('position');
      return [uuid, geometry.uuid, position instanceof BufferAttribute ? position.version : position?.data.version,
        geometry.index?.version, geometry.drawRange.start, geometry.drawRange.count,
        ...matrixWorld.elements, ...(Array.isArray(material) ? material.map(paint) : [paint(material)])].join(':');
    }).join('|');
    if (key === this.geometryKey) return;
    this.clearCasters();
    this.geometryKey = key;
    const transformed = new Box3();
    for (const { geometry, matrixWorld } of meshes) {
      if (geometry.boundingBox === null) geometry.computeBoundingBox();
      if (geometry.boundingBox) this.box.union(transformed.copy(geometry.boundingBox).applyMatrix4(matrixWorld));
    }
    // Keep similar nearby objects together. A single house-wide batch would
    // submit out-of-frustum furniture to every cube face or aperture.
    const extent = this.box.getSize(new Vector3());
    const cell = Math.max(extent.x, extent.z) / 8;
    const buckets = new Map<string, { mesh: Mesh; position: BufferAttribute }[]>();
    const individual = (mesh: Mesh) => {
      const copy = new Mesh(mesh.geometry, Array.isArray(mesh.material)
        ? mesh.material.map(depthMaterial) : depthMaterial(mesh.material));
      if (mesh === this.floor || mesh.userData.hpStripCaster) copy.layers.set(1);
      copy.matrixAutoUpdate = false;
      copy.matrix.copy(mesh.matrixWorld);
      copy.userData.owner = mesh.userData.hpFixtureOwner;
      this.scene.add(copy);
    };
    for (const mesh of meshes) {
      const position = cell > 0 && mesh !== this.floor && !mesh.userData.hpStripCaster ? batchPosition(mesh) : undefined;
      const bounds = mesh.geometry.boundingBox;
      if (!position || !bounds || bounds.isEmpty()
        || bounds.max.x - bounds.min.x > cell || bounds.max.z - bounds.min.z > cell) {
        individual(mesh);
        continue;
      }
      const x = Math.floor(((bounds.max.x + bounds.min.x) / 2 - this.box.min.x) / cell);
      const z = Math.floor(((bounds.max.z + bounds.min.z) / 2 - this.box.min.z) / cell);
      const id = `${x}:${z}`;
      const bucket = buckets.get(id);
      if (bucket) bucket.push({ mesh, position });
      else buckets.set(id, [{ mesh, position }]);
    }
    for (const bucket of buckets.values()) {
      if (bucket.length < 2) {
        individual(bucket[0].mesh);
        continue;
      }
      const values = new Float32Array(bucket.reduce((size, { position }) => size + position.array.length, 0));
      let offset = 0;
      for (const { position } of bucket) {
        values.set(position.array, offset);
        offset += position.array.length;
      }
      const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(values, 3));
      this.ownedGeometry.add(geometry);
      const batch = new Mesh(geometry, depthMaterial());
      batch.matrixAutoUpdate = false;
      this.scene.add(batch);
    }
    this.dirty = true;
  }

  private clearCasters(): void {
    for (const child of this.scene.children) if (child instanceof Mesh)
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.dispose();
    for (const geometry of this.ownedGeometry) geometry.dispose();
    this.ownedGeometry.clear();
    this.scene.clear();
    this.box.makeEmpty();
    this.geometryKey = '';
    this.renderedSlots.clear();
    this.atlas?.invalidate();
  }

  invalidate(): void {
    this.renderedSlots.clear();
    this.atlas?.invalidate();
    this.dirty = true;
    this.uniforms.uHpShadowsReady.value = false;
  }

  private clearAtlas(): void {
    this.target?.dispose();
    this.data?.dispose();
    this.target = undefined;
    this.data = undefined;
    this.format = undefined;
    this.renderedSlots.clear();
    this.atlas = undefined;
    this.refining = false;
    this.uniforms.uHpShadowAtlas.value = null;
    this.uniforms.uHpShadowData.value = null;
    this.uniforms.uHpShadowTexel.value = 0;
    this.uniforms.uHpShadowsReady.value = false;
    this.dirty = false;
  }

  prepare(renderer: WebGLRenderer): void {
    this.lastFaceCount = 0;
    if (!this.active) return;
    if (this.geometryRequested) this.prepareGeometry();
    if (!this.dirty) {
      // One light per frame regains detail after others went out.
      if (!this.refining) return;
      this.refining = this.atlas?.improve() ?? false;
      if (!this.refining) return;
    }
    if (this.box.isEmpty()) { this.clearAtlas(); return; }
    const center = this.box.getCenter(new Vector3()), extent = this.box.getSize(new Vector3());
    const diagonal = Math.max(1, extent.length());
    const shots: Shot[] = [], casters: (ShadowCaster & { first: number })[] = [], starts: Array<[number,number]> = [], suns = new Map<string,number>();
    const pointCopies = new Map<string, number>();
    const stripData = new Map<number, readonly (readonly number[])[]>();
    for (const [index,source] of this.sources.entries()) {
      const probeCount = this.stripBudget.get(index);
      if (!this.casterSlots[index]) { starts.push([-1, 0]); continue; }
      if (source.sun) {
        // A house-wide map makes a narrow window only a handful of texels.
        // Parallel rays preserve their light-space XY through the aperture:
        // crop to that aperture while retaining the whole scene's depth range.
        const key = JSON.stringify([source.sun.direction,source.points,source.sun.bottom,source.sun.top]);
        let first = suns.get(key);
        if (first === undefined) {
          first = shots.length; suns.set(key, first);
          const direction = new Vector3(...source.sun.direction).normalize();
          const camera = new OrthographicCamera(-diagonal,diagonal,diagonal,-diagonal,.01,diagonal*4);
          camera.position.copy(center).addScaledVector(direction, diagonal*2);
          if (Math.abs(direction.y) > .99) camera.up.set(0,0,1);
          if (source.sun.bottom === 0 && direction.y < SOLAR_FLOOR_ALIGNMENT_END_Y && source.points.length >= 2) {
            // Oblique, low sunlight stretches a diagonal depth-texel
            // staircase across the floor. Align the map's rows to the
            // threshold/rail of this floor-level aperture. A camera roll
            // changes sampling only, not the parallel rays or the casters.
            const [a,b] = source.points;
            const axis = new Vector3(b[0]-a[0],0,b[1]-a[1]);
            const alignedUp = direction.clone().cross(axis);
            if (alignedUp.lengthSq() > 1e-10) {
              alignedUp.normalize();
              if (alignedUp.dot(camera.up) < 0) alignedUp.negate();
              // Keep exact rows throughout the row filter's range and
              // relax the roll only once the disk filter is in use again.
              const tilt = Math.max(0,
                (direction.y-SOLAR_FLOOR_MAX_Y)/(SOLAR_FLOOR_ALIGNMENT_END_Y-SOLAR_FLOOR_MAX_Y));
              camera.up.lerp(alignedUp, 1-tilt*tilt*(3-2*tilt));
            }
          }
          camera.lookAt(center); camera.updateMatrixWorld(true);
          const corners: Vector3[] = [];
          for (const [x,z] of source.points) for (const y of [source.sun.bottom, source.sun.top])
            corners.push(new Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse));
          const width=Math.max(...corners.map(p=>p.x))-Math.min(...corners.map(p=>p.x));
          const height=Math.max(...corners.map(p=>p.y))-Math.min(...corners.map(p=>p.y));
          // Include the direct solar penumbra even as the weather changes.
          const pad = Math.max(4,Math.max(width,height)*.115);
          camera.left = Math.min(...corners.map(p=>p.x))-pad; camera.right = Math.max(...corners.map(p=>p.x))+pad;
          camera.bottom = Math.min(...corners.map(p=>p.y))-pad; camera.top = Math.max(...corners.map(p=>p.y))+pad;
          camera.updateProjectionMatrix(); shots.push({key: 'sun:' + key,camera,sun:true});
          casters.push({key: 'sun:' + key, first, faces: 1, power: source.intensity, sun: true});
        }
        starts.push([first,1]);
      } else {
        starts.push([shots.length,6]);
        // Six contiguous depth faces for each strip sample or shade centre.
        const origins = source.ribbon ? stripShadowOrigins(source,probeCount!)
          : source.surfaces?.length ? source.surfaces.map(part => part.center)
          : [[source.points[0][0], source.height, source.points[0][1]]];
        if (source.ribbon) stripData.set(starts.length-1, origins);
        const own: string[] = [];
        for (const origin of origins) {
          const position = new Vector3().fromArray(origin);
          const recipe = (source.ribbon ? 'strip:' : '') + JSON.stringify(origin);
          const copy = pointCopies.get(recipe) ?? 0;
          pointCopies.set(recipe, copy + 1);
          own.push(`${recipe}:${copy}`);
          for (let i=0;i<6;i++) {
            const camera = new PerspectiveCamera(90,1,Math.max(.01,diagonal*.0005),diagonal*3+position.distanceTo(center));
            if (source.ribbon) camera.layers.enable(1);
            camera.position.copy(position); camera.up.fromArray(UPS[i]);
            camera.lookAt(position.clone().add(new Vector3().fromArray(AXES[i]))); camera.updateMatrixWorld(true);
            shots.push({key: `${recipe}:${copy}:${i}`, camera, owner: source.owner});
          }
        }
        casters.push({key: own.join('|'), first: starts[starts.length-1][0], faces: origins.length * 6,
          power: source.intensity * relativeLightPower(renderLengthToCm(source.radius))});
      }
    }
    if (!shots.length) { this.clearAtlas(); return; }

    // Aperture tiles spend resolution on the rays that enter the building,
    // not empty space around the house. Keep the shared atlas bounded.
    // Depth32 + the unused R8 color attachment stay within 20 MiB per view.
    const { edge, tiles, update, residents, format } = this.stripsOnly
      ? this.reserveProbes(shots, renderer.capabilities.maxTextureSize)
      : this.reserveLights(shots, casters, renderer.capabilities.maxTextureSize);
    const newAtlas = this.target?.width !== edge;
    if (!this.target || this.target.width !== edge) {
      this.target?.dispose();
      this.target = new WebGLRenderTarget(edge, edge, {
        format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: true,
      });
      this.target.depthTexture = new DepthTexture(edge,edge,UnsignedIntType);
      this.target.depthTexture.minFilter = this.target.depthTexture.magFilter = NearestFilter;
    }
    const values: number[] = [];
    for (const [first,count] of starts) values.push(first < 0 ? -1 : starts.length+first*9,count,0,0);
    if (this.stripsOnly) {
      // The fixed 90° LED cube faces need no camera matrices in the shader.
      // Keep each probe with its tile coordinates and depth terms in texels.
      for (const [light, origins] of stripData) {
        values[light*4+2] = values.length/4;
        values[light*4+3] = origins.length;
        origins.forEach((origin,j) => {
          const first = starts[light][0]+j*6;
          const {near,far} = shots[first].camera as PerspectiveCamera;
          const A = far/(far-near), B = near*A;
          values.push(...origin,A);
          for (let face = 0; face < 6; face++) {
            const [column,row,size] = tiles[first+face];
            values.push(column,row,B,size);
          }
        });
      }
    } else {
      for (const [i,{camera}] of shots.entries()) {
        const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
        const [x,y,size] = tiles[i];
        values.push(...projection.elements, x / edge, y / edge, size / edge, size / edge,
          ...projection.clone().invert().transpose().elements);
      }
    }
    const rows = Math.max(1,Math.ceil(values.length/(WIDTH*4)));
    if (this.data?.image.height !== rows) {
      this.data?.dispose();
      this.data = new DataTexture(new Float32Array(WIDTH*rows*4),WIDTH,rows,RGBAFormat,FloatType);
      this.data.minFilter=this.data.magFilter=NearestFilter;
    }
    // Keep planned slots stable while filling a generation incrementally.
    // A strip can use completed depth while a different one is still filling.
    const rendered = new Map(shots.flatMap(({key},i) => update[i] ? [] : [[key,tiles[i]] as const]));
    let pending = false;
    if (update.some(Boolean)) {
      const previous = renderer.getRenderTarget(), viewport = renderer.getViewport(new Vector4()), scissor = renderer.getScissor(new Vector4());
      const scissorTest=renderer.getScissorTest(), autoClear=renderer.autoClear;
      const clearColor=renderer.getClearColor(new Color()), clearAlpha=renderer.getClearAlpha();
      try {
        renderer.setRenderTarget(this.target);
        assertPlan3dFramebuffer(renderer.getContext());
        if (newAtlas) {
          // Read the bound atlas, not the canvas. A perpendicular receiver
          // has zero slope bias: half a D16 step can hide a whole cube face.
          const gl = renderer.getContext();
          const bits = gl.getParameter(gl.DEPTH_BITS);
          this.uniforms.uHpPointDepthBias.value = bits === 16 ? .5 / 65535 + 5e-7 : .000004;
        }
        renderer.autoClear=false; renderer.setScissorTest(true);
        renderer.setClearColor(0xffffff,1);
        for (const [i,{camera,owner}] of shots.entries()) {
          if (!update[i]) continue;
          if (this.stripsOnly && this.lastFaceCount >= LED_SHADOW_FACES_PER_FRAME) {
            pending = true;
            continue;
          }
          const [x, y, size] = tiles[i];
          renderer.setViewport(x,y,size,size); renderer.setScissor(x,y,size,size);
          // A reused physical slot must start with an empty depth buffer.
          // Clearing the whole target would discard still-current neighbours.
          renderer.clear(true,true,true);
          const own = owner ? this.scene.children.filter(child => child.userData.owner === owner) : [];
          for (const child of own) child.visible = false;
          renderer.render(this.scene,camera);
          for (const child of own) child.visible = true;
          this.lastFaceCount++;
          rendered.set(shots[i].key,tiles[i]);
        }
      } finally {
        renderer.setRenderTarget(previous); renderer.setViewport(viewport); renderer.setScissor(scissor);
        renderer.setScissorTest(scissorTest); renderer.setClearColor(clearColor,clearAlpha); renderer.autoClear=autoClear;
      }
    }
    for (const [light, origins] of stripData) {
      const first = starts[light][0];
      for (let i = first; i < first + origins.length * 6; i++) {
        if (!rendered.has(shots[i].key)) { values[light * 4 + 3] = 0; break; }
      }
    }
    (this.data.image.data as Float32Array).set(values);
    this.data.needsUpdate=true;
    this.format = format;
    this.renderedSlots = rendered;
    for (const resident of residents) resident.drawn = true;
    this.refining = !!this.atlas?.improvable;
    this.uniforms.uHpShadowAtlas.value=this.target.depthTexture;
    this.uniforms.uHpShadowData.value=this.data; this.uniforms.uHpShadowTexel.value=1/edge;
    this.uniforms.uHpShadowBias.value=diagonal*.0001;
    this.uniforms.uHpShadowsReady.value=!pending; this.dirty=pending;
  }

  /** Strips reserve an even grid: they hold their probes while unlit. */
  private reserveProbes(shots: readonly Shot[], maxTextureSize: number): Reservation {
    const { dimension, tiles: packed } = packShadowAtlas(shots.map(shot => !!shot.sun));
    const maximumEdge = Math.min(1536, maxTextureSize);
    if (dimension > maximumEdge) throw new Plan3dRenderError('resource');
    const tile = Math.min(512, 2 ** Math.floor(Math.log2(maximumEdge / dimension)));
    const format = `${dimension}:${tile}`;
    const previous = this.format === format ? this.renderedSlots : new Map<string, ShadowTile>();
    const scaled = new Map([...previous].map(([key, [x, y, size]]) => [key, [x / tile, y / tile, size / tile] as const]));
    const tiles = retainShadowTiles(shots.map(shot => shot.key), packed, dimension, scaled)
      .map(([x, y, span]) => [x * tile, y * tile, span * tile] as const);
    const update = shots.map(({ key }, i) => {
      const before = previous.get(key), after = tiles[i];
      return !before || before[0] !== after[0] || before[1] !== after[1] || before[2] !== after[2];
    });
    return { edge: dimension * tile, tiles, update, residents: [], format };
  }

  private reserveLights(shots: readonly Shot[], casters: readonly (ShadowCaster & { first: number })[],
    maxTextureSize: number): Reservation {
    const edge = 2 ** Math.floor(Math.log2(Math.min(2048, maxTextureSize)));
    if (this.atlas?.edge !== edge) this.atlas = new ShadowAtlas(edge);
    let residents: readonly ShadowResident[];
    try { residents = this.atlas.update(casters); } catch { throw new Plan3dRenderError('resource'); }
    const tiles: ShadowRegion[] = Array(shots.length), update: boolean[] = Array(shots.length).fill(false);
    for (const [i, { first }] of casters.entries()) residents[i].regions.forEach((region, face) => {
      tiles[first + face] = region;
      update[first + face] = !residents[i].drawn;
    });
    return { edge, tiles, update, residents, format: `${edge}` };
  }

  dispose(): void { this.clearCasters(); this.clearAtlas(); }
}

/** Place aperture tiles in a regular grid, then fill free cells with cube faces. */
export function packShadowAtlas(solar: readonly boolean[]) {
  const solarCount = solar.filter(Boolean).length;
  const span = 4;
  let dimension = Math.max(1, Math.ceil(Math.sqrt(solar.length + (span ** 2 - 1) * solarCount)));
  while (Math.floor(dimension / span) ** 2 < solarCount) dimension++;
  const apertureColumns = Math.floor(dimension / span);
  const filled = new Uint8Array(dimension ** 2);
  const tiles: ShadowTile[] = [];
  let aperture = 0;
  for (const [index, sun] of solar.entries()) {
    if (!sun) continue;
    const x = (aperture % apertureColumns) * span;
    const y = Math.floor(aperture / apertureColumns) * span;
    tiles[index] = [x, y, span];
    aperture++;
    for (let row = y; row < y + span; row++) filled.fill(1, row * dimension + x, row * dimension + x + span);
  }
  let cell = 0;
  for (const [index, sun] of solar.entries()) {
    if (sun) continue;
    while (filled[cell]) cell++;
    tiles[index] = [cell % dimension, Math.floor(cell / dimension), 1];
    cell++;
  }
  return { dimension, tiles };
}

/** Within a fixed format point faces can stay at their physical locations
 * while metadata follows source order. Solar tiles must retain the canonical
 * grid: their floor filter staggers its samples using the absolute atlas row. */
export function retainShadowTiles(keys: readonly string[], packed: readonly ShadowTile[], dimension: number,
  previous: ReadonlyMap<string, ShadowTile>): readonly ShadowTile[] {
  if (!previous.size) return packed;
  const occupied = new Uint8Array(dimension ** 2);
  const result: Array<ShadowTile | undefined> = [];
  const mark = ([x, y, span]: ShadowTile) => {
    for (let row = y; row < y + span; row++) occupied.fill(1, row * dimension + x, row * dimension + x + span);
  };
  for (const [index, tile] of packed.entries()) if (tile[2] > 1) {
    result[index] = tile;
    mark(tile);
  }
  for (const [index, key] of keys.entries()) {
    if (result[index]) continue;
    const tile = previous.get(key);
    if (!tile || occupied[tile[1] * dimension + tile[0]]) continue;
    result[index] = tile;
    mark(tile);
  }
  let cell = 0;
  return keys.map((_, index) => {
    const retained = result[index];
    if (retained) return retained;
    while (occupied[cell]) cell++;
    const tile: ShadowTile = [cell % dimension, Math.floor(cell / dimension), 1];
    cell++;
    return tile;
  });
}

export const PHYSICAL_SHADOW_GLSL = `
  uniform sampler2D uHpShadowAtlas;
  uniform sampler2D uHpShadowData;
  uniform float uHpShadowTexel;
  uniform float uHpShadowBias;
  uniform float uHpPointDepthBias;
  uniform float uHpShadowSoftness;
  uniform bool uHpShadowsReady;
  uniform vec2 uHpShadowFilter[${SHADOW_FILTER_SIZE}];
  vec4 hpShadowData(int i) { return texelFetch(uHpShadowData, ivec2(i % ${WIDTH}, i / ${WIDTH}),0); }
  float hpBilinearShadow(vec2 atlasOffset, vec4 tile, vec2 uv, vec2 offset, vec2 slope, float depth, float bias) {
    vec2 pixel=(uv+offset)/uHpShadowTexel-.5;
    vec2 origin=floor(pixel), fraction=fract(pixel);
    float result=0.0;
    for (int y=0;y<2;y++) for (int x=0;x<2;x++) {
      vec2 corner=vec2(float(x),float(y));
      vec2 weights=mix(1.0-fraction,fraction,corner);
      vec2 tap=clamp((origin+corner+.5)*uHpShadowTexel,
        tile.xy+uHpShadowTexel*.5,tile.xy+tile.zw-uHpShadowTexel*.5);
      float receiverDepth=depth+dot(slope,(tap-uv)/tile.zw);
      result+=weights.x*weights.y*step(receiverDepth-bias,texture2D(uHpShadowAtlas,atlasOffset+tap).r);
    }
    return result;
  }
  // Evaluate the four point-light PCF comparisons together. Opposite
  // corners share a clamped coordinate and the corresponding depth slope.
  // Keep the solar path unchanged, including its grazing-angle filter.
  float hpPointTap(vec2 atlasOffset, vec2 extent, vec2 uv, vec2 offset, vec2 slope, float depth, float bias) {
    vec2 pixel=(uv+offset)/uHpShadowTexel-.5;
    vec2 fraction=fract(pixel);
    vec4 corners=clamp((floor(pixel).xyxy+vec4(.5,.5,1.5,1.5))*uHpShadowTexel,
      vec4(uHpShadowTexel*.5),extent.xyxy-uHpShadowTexel*.5);
    vec4 gradient=slope.xyxy*((corners-uv.xyxy)/extent.xyxy);
    vec4 receiver=depth+(gradient.xzxz+gradient.yyww)-bias;
    corners+=atlasOffset.xyxy;
    vec4 stored=vec4(texture2D(uHpShadowAtlas,corners.xy).r,texture2D(uHpShadowAtlas,corners.zy).r,
      texture2D(uHpShadowAtlas,corners.xw).r,texture2D(uHpShadowAtlas,corners.zw).r);
    vec4 lit=step(receiver,stored);
    vec2 rows=mix(lit.xz,lit.yw,fraction.x);
    return mix(rows.x,rows.y,fraction.y);
  }
  // Match the six fixed AXES/UPS cameras directly. A strip takes one
  // bilinear PCF footprint per stratum; the penumbra comes from integrating
  // the emitter itself. Avoid loading nine matrix texels for every ray.
  uniform sampler2D uHpLedAtlas;
  uniform sampler2D uHpLedData;
  uniform float uHpLedTexel;
  uniform float uHpLedBias;
  uniform float uHpLedPointBias;
  vec4 hpLedData(int i) { return texelFetch(uHpLedData, ivec2(i % ${WIDTH}, i / ${WIDTH}),0); }
  float hpStripTap(int base, vec3 ray, vec3 normal, float depthA) {
    vec3 a=abs(ray);
    int face;
    vec3 local, n;
    if (a.x>=a.y && a.x>=a.z) {
      face=ray.x>=0.0?0:1;
      local=vec3(-sign(ray.x)*ray.z,-ray.y,a.x);
      n=vec3(-sign(ray.x)*normal.z,-normal.y,sign(ray.x)*normal.x);
    } else if (a.y>=a.z) {
      face=ray.y>=0.0?2:3;
      local=vec3(ray.x,sign(ray.y)*ray.z,a.y);
      n=vec3(normal.x,sign(ray.y)*normal.z,sign(ray.y)*normal.y);
    } else {
      face=ray.z>=0.0?4:5;
      local=vec3(sign(ray.z)*ray.x,-ray.y,a.z);
      n=vec3(sign(ray.z)*normal.x,-normal.y,sign(ray.z)*normal.z);
    }
    vec4 tile=hpLedData(base+face);
    float depthB=tile.z, side=tile.w;
    if (local.z*depthA<=depthB) return 1.0;
    float invZ=1.0/max(local.z,1.e-6);
    float depth=depthA-depthB*invZ;
    float plane=dot(n,local);
    vec2 grad=(-2.0*depthB*sign(plane)/max(abs(plane),1.e-6))*n.xy/side;
    float bias=uHpLedPointBias+.5*(abs(grad.x)+abs(grad.y));
    vec2 pixel=(.5+.5*local.xy*invZ)*side-.5;
    vec2 cell=floor(pixel), f=fract(pixel);
    ivec2 p=ivec2(tile.xy), lo=ivec2(clamp(cell,0.0,side-1.0)),
      hi=ivec2(clamp(cell+1.0,0.0,side-1.0));
    vec4 stored=vec4(texelFetch(uHpLedAtlas,p+lo,0).r,texelFetch(uHpLedAtlas,p+ivec2(hi.x,lo.y),0).r,
      texelFetch(uHpLedAtlas,p+ivec2(lo.x,hi.y),0).r,texelFetch(uHpLedAtlas,p+hi,0).r);
    vec4 test=vec4(depth-bias-dot(f,grad))+vec4(0.0,grad.x,grad.y,grad.x+grad.y);
    vec4 hit=step(test,stored);
    return mix(mix(hit.x,hit.y,f.x),mix(hit.z,hit.w,f.x),f.y);
  }
  // ±2 texels plus both bilinear corners fit in 6 x 6. Keep the patch
  // inside the face and clamp taps to its edge, never into another slot.
  // Three rows fit in 18 bits. No dynamically indexed local arrays (#1670).
  float hpPointWindow(vec2 atlasOffset, vec2 extent, vec2 uv, vec2 radius, vec2 slope, float depth, float bias) {
    vec2 first=clamp(floor(uv/uHpShadowTexel-.5)-2.0,vec2(0.0),floor(extent/uHpShadowTexel+.5)-6.0);
    ivec2 origin=ivec2(floor(atlasOffset/uHpShadowTexel+.5)+first);
    vec4 x=(first.x+vec4(.5,1.5,2.5,3.5))*uHpShadowTexel;
    vec2 endX=min((first.x+vec2(4.5,5.5))*uHpShadowTexel,vec2(extent.x-.5*uHpShadowTexel));
    vec4 dx=slope.x*((x-uv.x)/extent.x);
    vec2 endDx=slope.x*((endX-uv.x)/extent.x);
    highp uvec2 bits=uvec2(0u);
    for (int y=0;y<6;y++) {
      float v=min((first.y+float(y)+.5)*uHpShadowTexel,extent.y-.5*uHpShadowTexel);
      float dy=slope.y*((v-uv.y)/extent.y);
      ivec2 p=origin+ivec2(0,y);
      vec4 a=vec4(texelFetch(uHpShadowAtlas,p,0).r,texelFetch(uHpShadowAtlas,p+ivec2(1,0),0).r,
                  texelFetch(uHpShadowAtlas,p+ivec2(2,0),0).r,texelFetch(uHpShadowAtlas,p+ivec2(3,0),0).r);
      vec2 b=vec2(texelFetch(uHpShadowAtlas,p+ivec2(4,0),0).r,texelFetch(uHpShadowAtlas,p+ivec2(5,0),0).r);
      highp uint row=uint(dot(step(depth+(dx+dy)-bias,a),vec4(1.,2.,4.,8.))
                         +dot(step(depth+(endDx+dy)-bias,b),vec2(16.,32.)));
      bits.x=(bits.x>>6)|((bits.y&63u)<<12);
      bits.y=(bits.y>>6)|(row<<12);
    }
    // A constant patch has the same result for every one of the 32 taps.
    if (all(equal(bits,uvec2(0u)))) return 0.0;
    if (all(equal(bits,uvec2((1u<<18)-1u)))) return 1.0;
    bits.x|=(bits.y&63u)<<18; // adjacent row for taps spanning both words
    float sum=0.0;
    for (int j=0;j<${SHADOW_FILTER_SIZE};j++) {
      vec2 pixel=(uv+uHpShadowFilter[j]*radius)/uHpShadowTexel-.5;
      vec2 local=clamp(pixel-first,vec2(0.0),vec2(5.0));
      ivec2 cell=min(ivec2(local),ivec2(4));
      highp uint pair=cell.y<3 ? bits.x : bits.y;
      pair>>=cell.x+6*(cell.y<3 ? cell.y : cell.y-3);
      vec4 lit=vec4((uvec4(pair)>>uvec4(0,1,6,7))&1u);
      vec2 fraction=local-vec2(cell);
      vec2 rows=mix(lit.xz,lit.yw,fraction.x);
      sum+=mix(rows.x,rows.y,fraction.y);
    }
    return sum/${SHADOW_FILTER_SIZE}.0;
  }
  float hpPointFilter(vec2 atlasOffset, vec2 extent, vec2 uv, vec2 radius, vec2 slope, float depth, float bias) {
    #ifdef HP_REDUCED_MODEL_POINT_SHADOWS
      const int samples = 8;
      // The first eight points rescaled to the full disk form an eight-tap
      // Vogel kernel. Subsampling every fourth angle makes it directional.
      const float kernelScale = 2.0;
    #else
      const int samples = ${SHADOW_FILTER_SIZE};
      const float kernelScale = 1.0;
      if (all(greaterThanEqual(extent,vec2(6.0*uHpShadowTexel))) && all(lessThanEqual(radius,vec2(2.0*uHpShadowTexel))))
        return hpPointWindow(atlasOffset,extent,uv,radius,slope,depth,bias);
    #endif
    float sum=0.0;
    for (int j=0;j<samples;j++) {
      sum+=hpPointTap(atlasOffset,extent,uv,uHpShadowFilter[j]*radius*kernelScale,slope,depth,bias);
    }
    return sum/float(samples);
  }
  float hpDiskRowCdf(float y) {
    float t=clamp(.5+.5*y,0.0,1.0);
    return t*t*(3.0-2.0*t);
  }
  float hpSolarFloorShadow(vec4 tile, vec2 uv, vec2 radius, vec2 slope, float depth, float bias) {
    vec2 pixel=uv/uHpShadowTexel-.5;
    vec2 reach=radius/uHpShadowTexel;
    float stride=max(1.0, (reach.y+.5)/15.0);
    float halfStep=.5*stride/reach.y;
    float result=0.0, total=0.0;
    for (int row=0; row<${SHADOW_FILTER_SIZE}; row++) {
      float y=floor(pixel.y)+float(row-15)*stride;
      float offset=(y-pixel.y)/reach.y;
      // Integrate the soft footprint over the depth-texel row, rather
      // than jumping between individual point samples of the penumbra.
      float weight=hpDiskRowCdf(offset+halfStep)-hpDiskRowCdf(offset-halfStep);
      if (weight<=0.0) continue;
      total+=weight;
      float halfChord=sqrt(max(0.0,1.0-offset*offset))*reach.x;
      // Stagger the horizontal taps by depth row. The wider coverage
      // keeps the lateral penumbra soft without undoing row integration.
      float spread=fract(floor(y)*.61803398875);
      for (int side=0; side<2; side++) {
        float x=pixel.x+(2.0*float(side)-1.0)*spread*halfChord;
        float start=floor(x), fraction=x-start;
        for (int col=0; col<2; col++) {
          vec2 tap=clamp((vec2(start+float(col),floor(y))+.5)*uHpShadowTexel,
            tile.xy+uHpShadowTexel*.5,tile.xy+tile.zw-uHpShadowTexel*.5);
          float receiverDepth=depth+dot(slope,(tap-uv)/tile.zw);
          result+=.5*weight*mix(1.0-fraction,fraction,float(col))*step(receiverDepth-bias,texture2D(uHpShadowAtlas,tap).r);
        }
      }
    }
    return total>0.0 ? result/total : 1.0;
  }
  float hpPhysicalVisibility(int light, int part, vec3 position, vec3 normal, vec3 emitter, float softness, float receiverPixel,
    float floorSunY) {
    if (!uHpShadowsReady) return 1.0;
    vec4 meta=hpShadowData(light); if (meta.x < 0.0) return 1.0;
    int face=0;
    if (meta.y > 1.0) {
      vec3 v=position-emitter, a=abs(v);
      if (a.x >= a.y && a.x >= a.z) face=v.x>=0.0?0:1;
      else if (a.y >= a.z) face=v.y>=0.0?2:3;
      else face=v.z>=0.0?4:5;
    }
    int first=int(meta.x)+(6*part+face)*9;
    mat4 projection=mat4(hpShadowData(first),hpShadowData(first+1),hpShadowData(first+2),hpShadowData(first+3));
    vec3 receiver=position+normal*uHpShadowBias;
    vec4 clip=projection*vec4(receiver,1.0);
    vec3 q=clip.xyz/clip.w*.5+.5;
    if (clip.w<=0.0 || any(lessThan(q,vec3(0.0))) || any(greaterThan(q,vec3(1.0)))) return 1.0;
    vec4 tile=hpShadowData(first+4); vec2 uv=tile.xy+q.xy*tile.zw;
    // Compare against the receiver's depth at each sampled texel, not its
    // centre depth. This removes diagonal acne without a floating shadow.
    mat4 planeTransform=mat4(hpShadowData(first+5),hpShadowData(first+6),hpShadowData(first+7),hpShadowData(first+8));
    vec4 plane=planeTransform*vec4(normal,-dot(normal,receiver));
    vec2 projectedScale=.5*vec2(length(vec3(projection[0].x,projection[1].x,projection[2].x)),
      length(vec3(projection[0].y,projection[1].y,projection[2].y)));
    // Cover at least the depth texel footprint, even at high zoom.
    float worldRadius=max(meta.y < 1.5 ? softness : uHpShadowSoftness,receiverPixel);
    vec2 radius=max(projectedScale*(worldRadius/clip.w)*tile.zw,vec2(uHpShadowTexel*1.75));
    // When the kernel touches the horizon on a side face, some taps
    // see under the floor and its projected depth gradient is singular.
    // Keep horizontal filtering on the last row at or above the ray.
    bool grazingFloor=meta.y>1.0 && face!=2 && face!=3 && position.y==0.0 && normal.y>.999
      && (q.y-.5)*tile.w <= radius.y + uHpShadowTexel;
    vec2 slope=!grazingFloor && abs(plane.z)>.0000001 ? -plane.xy/plane.z : vec2(0.0);
    slope=clamp(slope,vec2(-10.0),vec2(10.0));
    float bias=(meta.y>1.0 ? uHpPointDepthBias : .00002)
      +dot(abs(slope),vec2(uHpShadowTexel)/tile.zw)*.5;
    // At low elevations sparse disk taps become widely separated along
    // a floor. This replacement still has at most 128 depth comparisons.
    if (floorSunY<${SOLAR_FLOOR_MAX_Y}) return hpSolarFloorShadow(tile,uv,radius,slope,q.z,bias);
    // Point lights move between atlas slots on toggles. Keep their bilinear
    // weights in tile-local coordinates to avoid slot-dependent rounding.
    vec2 atlasOffset = vec2(0.0);
    if (meta.y > 1.0) {
      atlasOffset = tile.xy;
      tile.xy = vec2(0.0);
      uv = q.xy*tile.zw;
      if (grazingFloor) {
        uv.y = (floor(uv.y/uHpShadowTexel-.5)+.5)*uHpShadowTexel;
        radius.y = 0.0;
      }
      return hpPointFilter(atlasOffset,tile.zw,uv,radius,slope,q.z,bias);
    }
    float result=0.0;
    for (int sampleIndex=0;sampleIndex<${SHADOW_FILTER_SIZE};sampleIndex++) {
      result+=hpBilinearShadow(atlasOffset,tile,uv,uHpShadowFilter[sampleIndex]*radius,slope,q.z,bias);
    }
    return result/${SHADOW_FILTER_SIZE}.0;
  }
`;
