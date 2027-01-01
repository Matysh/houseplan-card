import type { IsoOpeningBasis } from '../iso-openings';
import { reflectionZones, type Threshold } from './reflection-zones';
import { CubeCamera, Group, InstancedMesh, LinearMipmapLinearFilter, Mesh, Plane, Vector3, Vector4, WebGLCubeRenderTarget,
  type Material, type Object3D, type Scene, type WebGLRenderer, type BufferGeometry, type MeshStandardMaterial, type PerspectiveCamera } from 'three';

type Ring = [number,number][];
type ReflectionRoom = { id: string; geometry: unknown };
function inside(ring:Ring,x:number,z:number){
  let hit=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j];
    if((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) hit=!hit;
  }
  return hit;
}
function crosses([ax,az]:number[],[bx,bz]:number[],x0:number,x1:number,z0:number,z1:number){
  let from=0,to=1;
  for(const [start,delta,low,high] of [[ax,bx-ax,x0,x1],[az,bz-az,z0,z1]]){
    if(!delta){if(start<=low||start>=high)return false;continue;}
    const a=(low-start)/delta,b=(high-start)/delta;
    from=Math.max(from,Math.min(a,b));to=Math.min(to,Math.max(a,b));
  }
  return from<to;
}
/** Vertex lines keep right-angled rooms exact, even ones serve slanted walls. */
function gridLines(low:number,high:number,corners:number[]){
  const gap=(high-low)*1e-4;
  const even=Array.from({length:17},(_,i)=>low+(high-low)*i/16);
  return [...even,...(corners.length>48?[]:corners)].sort((a,b)=>a-b).filter((v,i,all)=>!i||v-all[i-1]>gap);
}

export class RoomProbe {
  readonly low = new Vector3(Infinity,0,Infinity);
  readonly high = new Vector3(-Infinity,0,-Infinity);
  readonly center = new Vector3();
  /** Center and half size, in plan x and z, of the largest clear rectangle. */
  readonly clear = new Vector4();
  readonly map:{value: WebGLCubeRenderTarget['texture']|null}={value:null};
  readonly enabled={value:0};
  readonly boundsPlanes = [
    new Plane(new Vector3(1, 0, 0)), new Plane(new Vector3(-1, 0, 0)),
    new Plane(new Vector3(0, 0, 1)), new Plane(new Vector3(0, 0, -1)),
  ];
  target?:WebGLCubeRenderTarget;
  stamp=-1;
  constructor(readonly id:string, public polygons:Ring[][], height:number){
    this.high.y=height;
    for(const [ring] of polygons) for(const [x,z] of ring) {
      this.low.x=Math.min(this.low.x,x);this.high.x=Math.max(this.high.x,x);
      this.low.z=Math.min(this.low.z,z);this.high.z=Math.max(this.high.z,z);
    }
    this.updatePlanes();
    this.center.addVectors(this.low,this.high).multiplyScalar(.5);
    this.center.y=.55*height;
    if(this.measureClear()){this.center.x=this.clear.x;this.center.z=this.clear.y;return;}
    // A sliver thinner than the grid: keep the eye inside it, with a tiny glow.
    if(!this.contains(this.center.x,this.center.z)){
      let best=Infinity;
      for(let i=1;i<16;i++)for(let j=1;j<16;j++){
        const d=(i-8)**2+(j-8)**2;
        const x=this.low.x+(this.high.x-this.low.x)*i/16,z=this.low.z+(this.high.z-this.low.z)*j/16;
        if(d<best && this.contains(x,z)){this.center.x=x;this.center.z=z;best=d;}
      }
    }
    this.clear.set(this.center.x,this.center.z,1e-3,1e-3);
  }
  /** No wall stands inside this rectangle, so a glow that fades at its sides
   * has faded at every wall: outer, inner, slanted, free-standing or around a
   * courtyard. Seen from its center no corner hides a part of the glow, so the
   * capture eye belongs there too. False when nothing fits the grid. */
  private measureClear(): boolean {
    const rings=this.polygons.flat(), points=rings.flat();
    const xs=gridLines(this.low.x,this.high.x,points.map(p=>p[0])), zs=gridLines(this.low.z,this.high.z,points.map(p=>p[1]));
    const edges=rings.flatMap(ring=>ring.map((a,i)=>[a,ring[(i+1)%ring.length]]));
    const run=new Array<number>(xs.length-1).fill(0);
    let best=0;
    for(let j=0;j<zs.length-1;j++){
      for(let i=0;i<run.length;i++){
        const x0=xs[i],x1=xs[i+1],z0=zs[j],z1=zs[j+1],ex=(x1-x0)*1e-3,ez=(z1-z0)*1e-3;
        const open=this.contains((x0+x1)/2,(z0+z1)/2)
          && !edges.some(([a,b])=>crosses(a,b,x0+ex,x1-ex,z0+ez,z1-ez));
        run[i]=open?run[i]+1:0;
      }
      for(let i=0;i<run.length;i++)for(let k=i,rows=run[i];k<run.length&&(rows=Math.min(rows,run[k]));k++){
        const width=xs[k+1]-xs[i],depth=zs[j+1]-zs[j+1-rows];
        if(width*depth>best*(1+1e-9)){
          best=width*depth;
          this.clear.set(xs[i]+width/2,zs[j+1]-depth/2,width/2,depth/2);
        }
      }
    }
    return best>0;
  }
  updatePlanes(): void {
    // Include the inside face of the room's boundary walls and their reveals.
    const inset = Math.min(this.high.y * .04, (this.high.x - this.low.x) * .1, (this.high.z - this.low.z) * .1);
    this.boundsPlanes[0].constant = -this.low.x + inset;
    this.boundsPlanes[1].constant = this.high.x + inset;
    this.boundsPlanes[2].constant = -this.low.z + inset;
    this.boundsPlanes[3].constant = this.high.z + inset;
  }
  contains(x:number,z:number){return this.polygons.some(([r,...holes])=>inside(r,x,z)&&!holes.some(h=>inside(h,x,z)));}
  release(){this.target?.dispose();this.target=undefined;this.map.value=null;this.enabled.value=0;this.stamp=-1;}
}
export interface ProbeTransition {from:RoomProbe;to:RoomProbe;plane:Vector4}
const bindings=new WeakMap<Material,RoomProbe[] >();
export function linkProbe(material:Material,probe:RoomProbe,other?:RoomProbe){bindings.set(material,other?[probe,other]:[probe]);}
export function bindReflection(shader:Parameters<MeshStandardMaterial['onBeforeCompile']>[0],p:RoomProbe, transition?:ProbeTransition){
  Object.assign(shader.uniforms,{hpRoomCube:p.map,hpRoomWeight:p.enabled,hpRoomEye:{value:p.center},
    hpRoomMin:{value:p.low},hpRoomMax:{value:p.high},hpRoomClear:{value:p.clear}});
  if (transition) {
    const q=transition.to;
    Object.assign(shader.uniforms,{hpNextCube:q.map,hpNextWeight:q.enabled,hpNextEye:{value:q.center},
      hpNextMin:{value:q.low},hpNextMax:{value:q.high},hpNextClear:{value:q.clear},hpThreshold:{value:transition.plane}});
  }
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>',`#include <common>
      uniform samplerCube hpRoomCube;
      uniform float hpRoomWeight;
      uniform vec3 hpRoomMin,hpRoomMax,hpRoomEye;
      uniform vec4 hpRoomClear;
      ${transition?`
      uniform samplerCube hpNextCube;
      uniform float hpNextWeight;
      uniform vec3 hpNextMin,hpNextMax,hpNextEye;
      uniform vec4 hpNextClear,hpThreshold;`:''}
      vec3 hpRoomSample(samplerCube probeCube, vec3 probeMin, vec3 probeMax, vec3 probeEye,
                        vec4 probeClear, vec3 world, vec3 ray, float rough) {
        vec3 side=step(vec3(0.),ray);
        vec3 origin=clamp(world,probeMin+.01,probeMax-.01);
        vec3 t=(mix(probeMin,probeMax,side)-origin)/((2.*side-1.)*max(abs(ray),vec3(.00001)));
        vec3 lookup=origin+ray*min(t.x,min(t.y,t.z))-probeEye;
        float blur=clamp(rough*10.-.25,0.,6.);
        // Four texels across a face: a picture or a door cannot tint the whole glow.
        float far=log2(float(textureSize(probeCube,0).x)*.25);
        vec4 walls=textureLod(probeCube,vec3(1.,0.,0.),far)+textureLod(probeCube,vec3(-1.,0.,0.),far)
          +textureLod(probeCube,vec3(0.,0.,1.),far)+textureLod(probeCube,vec3(0.,0.,-1.),far);
        vec3 fill=walls.rgb/max(walls.a,.01);
        // The plan is open from above. A ceiling lit like the walls gives a floor
        // seen from above a soft glow there.
        if(ray.y>0. && t.y<=min(t.x,t.z)){
          vec2 away=(lookup.xz+probeEye.xz-probeClear.xy)/probeClear.zw;
          float glow=3.2*exp(-3.*dot(away,away));
          // Pale walls are bright already. Keep the floor color under their glow.
          float peak=max(fill.r,max(fill.g,fill.b));
          fill*=1.+glow/(1.+6.*pow(peak,4.));
        }
        // The capture is transparent wherever it met no surface.
        vec4 seen=textureLod(probeCube,lookup,blur);
        vec3 room=seen.rgb+fill*(1.-min(seen.a,1.));
        return room;
      }`)
    .replace('#include <opaque_fragment>',`
      if(${transition?'max(hpRoomWeight,hpNextWeight)':'hpRoomWeight'}>0.0 && roughnessFactor<.72){
        vec3 ray=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
        vec3 room=hpRoomSample(hpRoomCube,hpRoomMin,hpRoomMax,hpRoomEye,hpRoomClear,vHpWorld,ray,roughnessFactor);
        float weight=hpRoomWeight;
        ${transition?`
        // Both half-thresholds use the same signed distance and probe order,
        // even while the two captures become ready on different frames.
        float distanceToAxis=dot(vHpWorld.xz,hpThreshold.xy)+hpThreshold.z;
        float blend=smoothstep(-hpThreshold.w,hpThreshold.w,distanceToAxis);
        vec3 adjacent=hpRoomSample(hpNextCube,hpNextMin,hpNextMax,hpNextEye,hpNextClear,vHpWorld,ray,roughnessFactor);
        weight=mix(hpRoomWeight,hpNextWeight,blend);
        room=mix(room*hpRoomWeight,adjacent*hpNextWeight,blend)/max(weight,.00001);`:''}
        float grazing=pow(1.-saturate(dot(geometryViewDir,geometryNormal)),4.);
        float sheen=(1.-smoothstep(.07,.67,roughnessFactor));
        // Outside facades must never show the contents of the room behind them.
        vec3 facing=normalize(vHpNormal)*(gl_FrontFacing?1.:-1.);
        float insideRoom=step(-.01,dot(hpRoomEye-vHpWorld,facing));
        float mirror=min(.78,mix(.2+.5*grazing,.65+.3*grazing,metalnessFactor)*insideRoom*sheen)*weight;
        // Metal shows the room itself. Other finishes keep their color under the reflection.
        outgoingLight=mix(outgoingLight*(1.-.5*mirror)+room*mirror,mix(outgoingLight,room,mirror),metalnessFactor);
      }
      #include <opaque_fragment>`);
}

const LINK_POLL_MS = 40;
/** A driver that never reports completion must not cost the reflections. */
const LINK_LIMIT_MS = 15_000;

type LinkedProgram = { isReady(): boolean };
const programsOf = (renderer: WebGLRenderer) => (renderer.info.programs ?? []) as unknown as readonly LinkedProgram[];

/** Captures render into a linear target with extra clipping planes, so every
 * visible material needs another program. Link those in the background and
 * keep painting the room without new reflections until they are ready.
 * Drivers without parallel linking get one program per turn instead. */
class CapturePrograms {
  private linked = [new WeakMap<Material, number>(), new WeakMap<Material, number>()];
  private waiting: LinkedProgram[] = [];
  private yielding = false;
  private deadline = 0;
  private timer?: ReturnType<typeof setTimeout>;

  /** Bind the capture state before calling: Three keys programs by it. */
  submit(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    const fresh: { object: Object3D; done: () => void }[] = [];
    const seen = [new Set<Material>(), new Set<Material>()];
    scene.traverseVisible(object => {
      if (!(object instanceof Mesh)) return;
      const kind = object instanceof InstancedMesh ? 1 : 0, linked = this.linked[kind];
      const materials = (Array.isArray(object.material) ? object.material : [object.material] as Material[])
        .filter(material => material.visible && !seen[kind].has(material) && linked.get(material) !== material.version);
      if (!materials.length) return;
      materials.forEach(material => seen[kind].add(material));
      fresh.push({ object, done: () => materials.forEach(material => linked.set(material, material.version)) });
    });
    if (!fresh.length) return;
    this.deadline = performance.now() + LINK_LIMIT_MS;
    if (renderer.extensions.has('KHR_parallel_shader_compile')) {
      this.compile(renderer, scene, camera, fresh.map(({ object }) => object));
      fresh.forEach(({ done }) => done());
      return;
    }
    const before = programsOf(renderer).length;
    for (const { object, done } of fresh) {
      this.compile(renderer, scene, camera, [object]);
      done();
      if (programsOf(renderer).length === before) continue;
      this.yielding = true;
      return;
    }
  }

  private compile(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, objects: Object3D[]): void {
    // compile() also visits hidden objects. Offer it only the new visible ones.
    const batch = new Group();
    batch.traverse = visit => objects.forEach(visit);
    renderer.compile(batch, camera, scene);
    // Two-sided glass adds two programs for one material, and another card on
    // this renderer may have submitted the same program a moment ago.
    this.waiting = programsOf(renderer).filter(program => !program.isReady());
  }

  /** True while links are outstanding; wakes the caller once when they finish. */
  pending(renderer: WebGLRenderer, wake: () => void): boolean {
    if (this.timer !== undefined) return true;
    if (!this.yielding && this.settled(renderer)) return false;
    this.yielding = false;
    const poll = () => {
      this.timer = undefined;
      if (this.settled(renderer)) wake();
      else this.timer = setTimeout(poll, LINK_POLL_MS);
    };
    this.timer = setTimeout(poll, LINK_POLL_MS);
    return true;
  }

  private settled(renderer: WebGLRenderer): boolean {
    // A restored context or a disposed material drops its programs for good.
    const live = programsOf(renderer);
    this.waiting = performance.now() > this.deadline ? []
      : this.waiting.filter(program => live.includes(program) && !program.isReady());
    return !this.waiting.length;
  }

  /** Submit everything again. Links that are still running stay awaited. */
  reset(): void {
    this.linked = [new WeakMap(), new WeakMap()];
    clearTimeout(this.timer);
    this.timer = undefined;
    this.yielding = false;
  }
}

export class RoomReflections {
  private readonly programs = new CapturePrograms();
  private rooms:RoomProbe[]=[];
  private layout='';
  private sources: readonly ReflectionRoom[] = [];
  private height = -1;
  private openings?: readonly IsoOpeningBasis[];
  private owner = new Map<string,string>();
  thresholds: readonly Threshold[] = [];
  layoutRevision = 0;
  private sceneInputs: readonly unknown[] = [];
  private sceneKey = "";
  private skyKey='';
  sky(rgb:readonly number[]){
    const key=rgb.map(c=>Math.round(c*32)).join(',');
    if(key===this.skyKey)return;
    this.skyKey=key;
    this.mark();
  }
  private revision=0;
  private dirty=false;
  get pending(): boolean { return this.dirty || this.capturing; }
  private lightingTransition = false;
  capturing=false;
  configure(rooms: readonly ReflectionRoom[], floor:unknown, height:number, openings?: readonly IsoOpeningBasis[]){
    const shapes=rooms.length?rooms:[{id:'floor',geometry:floor}];
    if (this.openings === openings && this.height === height && this.sources.length === shapes.length && shapes.every((room, index) =>
      room.id === this.sources[index].id && room.geometry === this.sources[index].geometry)) return;
    this.height = height;
    this.sources = shapes;
    this.openings = openings;
    const layout=JSON.stringify([height,shapes.map(r=>[r.id,r.geometry]),openings?.map(o=>[o.id,o.type,o.axis,o.face])]);
    if(this.layout===layout)return;
    this.layout=layout;
    this.invalidate();
    const previous=this.rooms;
    this.rooms=[];
    const valid=shapes.filter(room=>(room.geometry as Ring[][])?.[0]?.[0]?.length);
    const groups=openings && reflectionZones(valid,openings);
    this.owner=groups?.owner ?? new Map();
    this.thresholds=groups?.thresholds ?? [];
    this.layoutRevision++;
    for(const room of groups?.zones ?? valid){
      const shape=room.geometry as Ring[][];
      if(!shape?.[0]?.[0]?.length)continue;
      const next=new RoomProbe(room.id,shape,height);
      const old=previous.find(r=>r.id===room.id);
      if(old){
        old.low.copy(next.low);old.high.copy(next.high);old.center.copy(next.center);old.clear.copy(next.clear);
        old.polygons=shape;
        old.updatePlanes();
      }
      this.rooms.push(old??next);
    }
  }
  wall(geometry:BufferGeometry){
    const normal=geometry.getAttribute('normal');
    if (!this.rooms.length || !normal?.count) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    if (!geometry.boundingBox || geometry.boundingBox.isEmpty()) return;
    const point=geometry.boundingBox.getCenter(new Vector3());
    // Look just inside either face. A shared party wall can border two rooms.
    const delta=this.rooms[0].high.y*.027;
    for(const d of [delta,0,-delta]){
      const x=point.x+d*normal.getX(0),z=point.z+d*normal.getZ(0);
      const owner=this.rooms.find(room=>room.contains(x,z));
      if(owner)return owner;
    }
    return undefined;
  }
  floor(id:string){
    const zone=this.owner.get(id) ?? id;
    return this.rooms.find(room=>room.id===zone);
  }
  transition(t:Threshold): ProbeTransition | undefined {
    const a=this.floor(t.left), b=this.floor(t.right);
    if (!a || !b || a===b) return;
    const {axis:{center:[x,z],normal:[nx,nz]},face:{depth}}=t.opening;
    const positive=a.contains(x+nx*depth*.25,z+nz*depth*.25);
    return {from:positive?b:a,to:positive?a:b,plane:new Vector4(nx,nz,-x*nx-z*nz,depth*.5)};
  }
  sceneChanged(structure: readonly unknown[], openings: readonly string[]): void {
    // Openings are sorted for drawing in the current view. Capture identity
    // uses their world-space geometry regardless of that draw order.
    const input = [...structure, ...[...openings].sort()];
    if (this.sceneInputs.length === input.length && this.sceneInputs.every((value, index) => value === input[index])) return;
    this.sceneInputs = input;
    const key = JSON.stringify(input);
    if (this.sceneKey === key) return;
    this.sceneKey = key;
    this.mark();
  }
  setLightingTransition(active: boolean): void {
    this.lightingTransition = active;
  }
  mark(){this.revision++;this.dirty=true;}
  invalidate(){this.programs.reset();this.rooms.forEach(r=>r.release());this.mark();}
  render(renderer: WebGLRenderer, scene: Scene, omit: (Object3D | undefined)[],
    repaint?: () => void, prepareCapture?: () => (() => void) | void, linkOnly = false): void {
    if (!this.dirty || this.capturing || this.lightingTransition) return;
    if (!linkOnly) this.dirty=false;
    const active=new Set<RoomProbe>();
    scene.traverseVisible(obj=>{
      if(!(obj instanceof Mesh))return;
      for(const m of Array.isArray(obj.material)?obj.material:[obj.material]){
        const probe=bindings.get(m);
        if(probe&&m.visible)for(const p of probe)active.add(p);
      }
    });
    for(const r of this.rooms)if(!active.has(r)&&r.target)r.release();
    const todo=[...active].filter(r=>r.stamp!==this.revision);
    if(!todo.length)return;
    const background=scene.background, hidden=omit.filter((o):o is Object3D=>!!o?.visible);
    const target=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const auto = renderer.autoClear, clip = renderer.clippingPlanes, xr = renderer.xr.enabled;
    if (!linkOnly && repaint && this.programs.pending(renderer, repaint)) {
      this.dirty = true;
      return;
    }
    let waiting = false;
    this.capturing=true;
    let restoreCapture: (() => void) | void = undefined;
    try{
      restoreCapture = prepareCapture?.();
      // One probe per frame. Unbind every sampled cube to avoid feedback during capture.
      for(const r of active){r.map.value=null;r.enabled.value=0;}
      for(const object of hidden)object.visible=false;
      renderer.autoClear=true;
      scene.background=null;
      for(const r of repaint?todo.slice(0,1):todo){
        r.target ??= new WebGLCubeRenderTarget(active.size <= 2 ? 256 : active.size <= 12 ? 128 : 64,
          { generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
        renderer.clippingPlanes = [...clip, ...r.boundsPlanes];
        const camera = new CubeCamera(.5, Math.max(1, r.low.distanceTo(r.high) * 2), r.target);
        camera.position.copy(r.center);
        if (repaint || linkOnly) {
          renderer.setRenderTarget(r.target);
          this.programs.submit(renderer, scene, camera.children[0] as PerspectiveCamera);
          // Never capture or stamp a probe during the shader-only pass.
          if (linkOnly || !repaint) return;
          waiting = this.programs.pending(renderer, repaint);
          if (waiting) break;
        }
        camera.update(renderer,scene);
        r.stamp=this.revision;
      }
    }finally{
      scene.background=background;
      for(const object of hidden)object.visible=true;
      restoreCapture?.();
      for(const r of active){const ready=r.target&&r.stamp>=0;r.map.value=ready?r.target!.texture:null;r.enabled.value=ready?1:0;}
      this.capturing=false;
      renderer.autoClear=auto;
      renderer.clippingPlanes = clip;
      renderer.xr.enabled = xr;
      renderer.setRenderTarget(target,face,mip);
    }
    if(waiting)this.dirty=true;
    else if(repaint&&todo.length>1){this.dirty=true;queueMicrotask(repaint);}
  }
}
