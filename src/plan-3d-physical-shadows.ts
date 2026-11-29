import { Box3, Camera, Color, DataTexture, DepthTexture, DoubleSide, FloatType, Matrix4, Mesh,
  MeshBasicMaterial, NearestFilter, NoBlending, OrthographicCamera, PerspectiveCamera, RGBAFormat,
  Scene, UnsignedIntType, Vector3, Vector4, WebGLRenderTarget, type Group, type WebGLRenderer } from 'three';
import type { Plan3dLight } from './plan-3d-light-field';

const WIDTH = 1024;
const AXES = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
const UPS = [[0,-1,0],[0,-1,0],[0,0,1],[0,0,-1],[0,-1,0],[0,-1,0]];
type Shot = { camera: Camera; sun?: boolean };

/** UI Lab: one geometry-based shadow test for point and parallel emitters.
 * Depth maps are world data; moving the view never rerenders them. */
export class Plan3dPhysicalShadows {
  private scene = new Scene();
  private box = new Box3();
  private geometryKey = '';
  private sourceKey = '';
  private dirty = true;
  private sources: readonly Plan3dLight[] = [];
  private target?: WebGLRenderTarget;
  private data?: DataTexture;
  readonly uniforms = {
    uHpShadowAtlas: { value: null as DepthTexture | null },
    uHpShadowData: { value: null as DataTexture | null },
    uHpShadowTexel: { value: 1 },
    uHpShadowBias: { value: .01 },
    uHpShadowsReady: { value: false },
  };

  setSources(sources: readonly Plan3dLight[]): void {
    const key = JSON.stringify(sources.map(s => [s.points,s.height,s.radius,s.sun?.direction,
      s.sun?.bottom,s.sun?.top,s.intensity > .001,!!s.ribbon]));
    this.sources = sources;
    if (key !== this.sourceKey) { this.sourceKey = key; this.dirty = true; }
  }

  setGeometry(groups: readonly Group[]): void {
    const meshes: Mesh[] = [];
    for (const group of groups) {
      group.updateWorldMatrix(true, true);
      group.traverse(o => { if (o instanceof Mesh && o.visible && !o.userData.hpLightTransparent) meshes.push(o); });
    }
    const key = meshes.map(o => `${o.uuid}:${o.geometry.uuid}:${o.matrixWorld.elements.join(',')}`).join('|');
    if (key === this.geometryKey) return;
    this.geometryKey = key;
    this.clearCasters(); this.box.makeEmpty();
    for (const mesh of meshes) {
      const toDepth = (m: any) => new MeshBasicMaterial({ color: 0xffffff, side: DoubleSide,
        map: m.alphaTest > 0 ? m.map : null, alphaMap: m.alphaMap, alphaTest: m.alphaTest,
        depthTest: true, depthWrite: true, blending: NoBlending, toneMapped: false });
      const copy = new Mesh(mesh.geometry, Array.isArray(mesh.material) ? mesh.material.map(toDepth) : toDepth(mesh.material));
      copy.matrixAutoUpdate = false; copy.matrix.copy(mesh.matrixWorld);
      this.scene.add(copy); this.box.expandByObject(copy);
    }
    this.dirty = true;
  }

  private clearCasters(): void {
    for (const child of this.scene.children) if (child instanceof Mesh)
      for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.dispose();
    this.scene.clear();
  }

  prepare(renderer: WebGLRenderer): void {
    if (!this.dirty || this.box.isEmpty()) return;
    const center = this.box.getCenter(new Vector3()), extent = this.box.getSize(new Vector3());
    const diagonal = Math.max(1, extent.length());
    const shots: Shot[] = [], starts: Array<[number,number]> = [], suns = new Map<string,number>();
    for (const source of this.sources) {
      if (source.intensity <= .001 || source.ribbon) { starts.push([-1,0]); continue; }
      if (source.sun?.direction) {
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
          camera.lookAt(center); camera.updateMatrixWorld(true);
          const corners: Vector3[] = [];
          for (const [x,z] of source.points) for (const y of [source.sun.bottom ?? 0,source.sun.top ?? source.radius])
            corners.push(new Vector3(x,y,z).applyMatrix4(camera.matrixWorldInverse));
          const width=Math.max(...corners.map(p=>p.x))-Math.min(...corners.map(p=>p.x));
          const height=Math.max(...corners.map(p=>p.y))-Math.min(...corners.map(p=>p.y));
          const pad = Math.max(4,Math.max(width,height)*.035);
          camera.left = Math.min(...corners.map(p=>p.x))-pad; camera.right = Math.max(...corners.map(p=>p.x))+pad;
          camera.bottom = Math.min(...corners.map(p=>p.y))-pad; camera.top = Math.max(...corners.map(p=>p.y))+pad;
          camera.updateProjectionMatrix(); shots.push({camera,sun:true});
        }
        starts.push([first,1]);
      } else {
        starts.push([shots.length,6]);
        const [x,z] = source.points[0], position = new Vector3(x,source.height,z);
        for (let i=0;i<6;i++) {
          const camera = new PerspectiveCamera(90,1,Math.max(.01,diagonal*.0005),diagonal*3+position.distanceTo(center));
          camera.position.copy(position); camera.up.fromArray(UPS[i]);
          camera.lookAt(position.clone().add(new Vector3().fromArray(AXES[i]))); camera.updateMatrixWorld(true);
          shots.push({camera});
        }
      }
    }
    // Aperture tiles spend resolution on the rays that enter the building,
    // not empty space around the house. Keep the shared atlas bounded.
    const area = shots.reduce((n,shot)=>n+(shot.sun?16:1),0);
    let dim = Math.max(shots.some(shot=>shot.sun)?4:1,Math.ceil(Math.sqrt(area)));
    let placements: Array<[number,number,number]> = [];
    for (;;) {
      const used = new Set<number>(); placements=[];
      let fit=true;
      for (const i of shots.map((_,i)=>i).sort((a,b)=>Number(!!shots[b].sun)-Number(!!shots[a].sun))) {
        const span=shots[i].sun?4:1; let found=false;
        for (let y=0;y<=dim-span && !found;y++) for (let x=0;x<=dim-span && !found;x++) {
          const cells:number[]=[];
          for (let v=0;v<span;v++) for (let u=0;u<span;u++) cells.push((y+v)*dim+x+u);
          if (cells.some(cell=>used.has(cell))) continue;
          cells.forEach(cell=>used.add(cell)); placements[i]=[x,y,span];found=true;
        }
        if (!found) {fit=false;break;}
      }
      if (fit) break; dim++;
    }
    const max = Math.min(4096,renderer.capabilities.maxTextureSize);
    const tile = Math.min(512,2**Math.floor(Math.log2(max/dim))), edge = dim*tile;
    if (!this.target || this.target.width !== edge) {
      this.target?.dispose();
      this.target = new WebGLRenderTarget(edge,edge,{minFilter:NearestFilter,magFilter:NearestFilter,depthBuffer:true});
      this.target.depthTexture = new DepthTexture(edge,edge,UnsignedIntType);
      this.target.depthTexture.minFilter = this.target.depthTexture.magFilter = NearestFilter;
    }
    const values: number[] = [];
    for (const [first,count] of starts) values.push(first < 0 ? -1 : starts.length+first*9,count,0,0);
    for (const [i,{camera}] of shots.entries()) {
      const projection=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const [x,y,span]=placements[i];
      values.push(...projection.elements,x/dim,y/dim,span/dim,span/dim,
        ...projection.clone().invert().transpose().elements);
    }
    const pixels = new Float32Array(WIDTH*Math.max(1,Math.ceil(values.length/(WIDTH*4)))*4); pixels.set(values);
    this.data?.dispose(); this.data = new DataTexture(pixels,WIDTH,pixels.length/(WIDTH*4),RGBAFormat,FloatType);
    this.data.minFilter=this.data.magFilter=NearestFilter; this.data.needsUpdate=true;
    const previous = renderer.getRenderTarget(), viewport = renderer.getViewport(new Vector4()), scissor = renderer.getScissor(new Vector4());
    const scissorTest=renderer.getScissorTest(), autoClear=renderer.autoClear;
    const clearColor=renderer.getClearColor(new Color()), clearAlpha=renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(this.target); renderer.autoClear=false; renderer.setScissorTest(false);
      renderer.setClearColor(0xffffff,1); renderer.clear(true,true,true); renderer.setScissorTest(true);
      for (const [i,{camera}] of shots.entries()) {
        const [column,row,span]=placements[i],x=column*tile,y=row*tile,size=span*tile;
        renderer.setViewport(x,y,size,size); renderer.setScissor(x,y,size,size);
        renderer.render(this.scene,camera);
      }
    } finally {
      renderer.setRenderTarget(previous); renderer.setViewport(viewport); renderer.setScissor(scissor);
      renderer.setScissorTest(scissorTest); renderer.setClearColor(clearColor,clearAlpha); renderer.autoClear=autoClear;
    }
    this.uniforms.uHpShadowAtlas.value=this.target.depthTexture;
    this.uniforms.uHpShadowData.value=this.data; this.uniforms.uHpShadowTexel.value=1/edge;
    this.uniforms.uHpShadowBias.value=diagonal*.0001;
    this.uniforms.uHpShadowsReady.value=true; this.dirty=false;
  }

  dispose(): void { this.clearCasters(); this.target?.dispose(); this.data?.dispose(); }
}

// Fixed disk samples keep the penumbra stable while the view moves. Bilinear
// depth comparisons at each sample retain the fine aperture-map resolution.
const SOLAR_FILTER = Array.from({length:32},(_,i)=>{
  const angle=i*2.399963229728653, radius=Math.sqrt((i+.5)/32);
  return `vec2(${(Math.cos(angle)*radius).toFixed(8)},${(Math.sin(angle)*radius).toFixed(8)})`;
}).join(',');

export const PHYSICAL_SHADOW_GLSL = `
  uniform sampler2D uHpShadowAtlas;
  uniform sampler2D uHpShadowData;
  uniform float uHpShadowTexel;
  uniform float uHpShadowBias;
  uniform bool uHpShadowsReady;
  vec4 hpShadowData(int i) { return texelFetch(uHpShadowData, ivec2(i % ${WIDTH}, i / ${WIDTH}),0); }
  const vec2 hpSolarFilter[32]=vec2[32](${SOLAR_FILTER});
  float hpPhysicalVisibility(int light, vec3 position, vec3 normal, vec3 emitter, float softness) {
    if (!uHpShadowsReady) return 1.0;
    vec4 meta=hpShadowData(light); if (meta.x < 0.0) return 1.0;
    int face=0;
    if (meta.y > 1.0) {
      vec3 v=position-emitter, a=abs(v);
      if (a.x >= a.y && a.x >= a.z) face=v.x>=0.0?0:1;
      else if (a.y >= a.z) face=v.y>=0.0?2:3;
      else face=v.z>=0.0?4:5;
    }
    int first=int(meta.x)+face*9;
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
    vec2 slope=abs(plane.z)>.0000001 ? -plane.xy/plane.z : vec2(0.0);
    slope=clamp(slope,vec2(-10.0),vec2(10.0));
    float bias=(meta.y>1.0 ? .000004 : .00002)
      +dot(abs(slope),vec2(uHpShadowTexel)/tile.zw)*.5;
    float result=0.0;
    if (meta.y < 1.5) {
      // Softness is a physical distance, independent of atlas resolution.
      // Sharpening the aperture map must not also sharpen the light edge.
      vec2 worldScale=.5*vec2(length(vec3(projection[0].x,projection[1].x,projection[2].x)),
        length(vec3(projection[0].y,projection[1].y,projection[2].y)));
      vec2 radius=max(worldScale*softness*tile.zw,vec2(uHpShadowTexel));
      for (int sampleIndex=0;sampleIndex<32;sampleIndex++) {
        vec2 pixel=(uv+hpSolarFilter[sampleIndex]*radius)/uHpShadowTexel-.5;
        vec2 origin=floor(pixel), fraction=fract(pixel);
        for (int y=0;y<2;y++) for (int x=0;x<2;x++) {
          vec2 offset=vec2(float(x),float(y));
          vec2 weights=mix(1.0-fraction,fraction,offset);
          vec2 tap=clamp((origin+offset+.5)*uHpShadowTexel,
            tile.xy+uHpShadowTexel*.5,tile.xy+tile.zw-uHpShadowTexel*.5);
          float depth=q.z+dot(slope,(tap-uv)/tile.zw);
          result+=weights.x*weights.y*step(depth-bias,texture2D(uHpShadowAtlas,tap).r);
        }
      }
      return result/32.0;
    }
    for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) {
      vec2 tap=clamp(uv+vec2(float(x),float(y))*uHpShadowTexel,
        tile.xy+uHpShadowTexel*.5,tile.xy+tile.zw-uHpShadowTexel*.5);
      tap=(floor(tap/uHpShadowTexel)+.5)*uHpShadowTexel;
      float stored=texture2D(uHpShadowAtlas,tap).r;
      float depth=q.z+dot(slope,(tap-uv)/tile.zw);
      result+=step(depth-bias,stored);
    }
    return result/9.0;
  }
`;
