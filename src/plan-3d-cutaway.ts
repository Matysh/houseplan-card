import type { HeightPiece } from './wall-height-joints';
import { BufferAttribute, Camera, Mesh, Vector3 } from 'three';
import { isoOpeningMasonryBands, type IsoOpeningBasis } from './iso-openings';

type XY = readonly number[];
type Ownership = Pick<HeightPiece,'owners'>;
type Segment = { id: string; a: XY; b: XY; half: number; full: number };
export interface CutawaySource {
  cm: number;
  full: number;
  parts: (Ownership & { ring: number[][] })[];
  segments: Segment[];
  rooms: XY[][];
  hosts: Record<string, string>;
}
type Wall = Segment & {
  dx: number; dy: number; length: number; outside: number;
  low: boolean; current: number; start: number; goal: number;
  apertures: { low:number; high:number; sill:number; head:number }[];
};

function inside(ring: XY[], x:number, y:number) {
  let yes=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b]=ring[i], [c,d]=ring[j];
    if((b>y)!==(d>y) && x < (c-a)*(y-b)/(d-b)+a) yes=!yes;
  }
  return yes;
}
const along = (w:Wall,p:XY) => (p[0]-w.a[0])*w.dx+(p[1]-w.a[1])*w.dy;
const across = (w:Wall,p:XY) => (p[1]-w.a[1])*w.dx-(p[0]-w.a[0])*w.dy;
const bounded = (x:number) => Math.min(1,Math.max(0,x));

// Retain the original faces and clip only crossed triangles. The rendered
// vertices are also the geometry used by picking. No per-frame mesh creation.
function clipFaces(mesh:Mesh) {
  const geo=mesh.geometry, pos=geo.getAttribute('position'), normals=geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  const box=geo.boundingBox!;
  let dest:BufferAttribute | undefined, norm:BufferAttribute, mapped: BufferAttribute | undefined;
  let previous=Infinity;
  return (h:number) => {
    if(h===previous)return;
    previous=h;
    mesh.visible=h>box.min.y+1e-5;
    if(!mesh.visible){ geo.setDrawRange(0,0);return; }
    if(h>=box.max.y-1e-5) {
      geo.setAttribute('position',pos);geo.setAttribute('normal',normals);
      if (uv) geo.setAttribute('uv', uv);
      geo.setDrawRange(0,pos.count);return;
    }
    if(!dest) {
      dest=new BufferAttribute(new Float32Array(pos.count*6),3);
      norm=new BufferAttribute(new Float32Array(pos.count*6),3);
      if (uv) mapped = new BufferAttribute(new Float32Array(pos.count * 4), 2);
    }
    let count=0;
    const poly=new Float64Array(12);
    const texture = uv && new Float32Array(8);
    for(let i=0;i<pos.count;i+=3) {
      let n=0;
      for(let j=0;j<3;j++) {
        const a=i+j,b=i+(j+1)%3,ya=pos.getY(a),yb=pos.getY(b);
        if (ya <= h) {
          if (texture) { texture[n / 3 * 2] = uv.getX(a); texture[n / 3 * 2 + 1] = uv.getY(a); }
          poly[n++]=pos.getX(a);poly[n++]=ya;poly[n++]=pos.getZ(a);
        }
        if((ya<=h)!==(yb<=h)){
          const t=(h-ya)/(yb-ya);
          if (texture) {
            texture[n / 3 * 2] = uv.getX(a) + (uv.getX(b) - uv.getX(a)) * t;
            texture[n / 3 * 2 + 1] = uv.getY(a) + (uv.getY(b) - uv.getY(a)) * t;
          }
          poly[n++]=pos.getX(a)+(pos.getX(b)-pos.getX(a))*t;
          poly[n++]=h;
          poly[n++]=pos.getZ(a)+(pos.getZ(b)-pos.getZ(a))*t;
        }
      }
      for(let j=6;j<n;j+=3)for(const k of [0,j-3,j]){
        dest.setXYZ(count,poly[k],poly[k+1],poly[k+2]);
        if (texture && mapped) mapped.setXY(count, texture[k / 3 * 2], texture[k / 3 * 2 + 1]);
        norm.setXYZ(count++,normals.getX(i),normals.getY(i),normals.getZ(i));
      }
    }
    if (mapped) {
      mapped.needsUpdate = true;
      geo.setAttribute('uv', mapped);
    }
    dest.needsUpdate=norm.needsUpdate=true;
    geo.setAttribute('position',dest);geo.setAttribute('normal',norm);geo.setDrawRange(0,count);
  };
}

export class ForegroundCut {
  onPose?:(done:boolean)=>void;
  updateOutlines?:()=>void;
  readonly walls = new Map<string,Wall>();
  readonly openings = new Map<string,Wall>();
  readonly bands:(Ownership & {ring:readonly XY[];bottom:number;top:number})[]=[];
  readonly runs: (()=>void)[]=[];
  panels:(()=>void)[]=[];
  private samples:number[][]=[];
  private signature='';
  private since?:number;
  private first=true;
  private readonly stub:number;
  private suspended=false;

  constructor(readonly source:CutawaySource,bases:readonly IsoOpeningBasis[],readonly mode:'facade'|'nearest'){
    const {cm,segments,rooms,parts,hosts}=source;
    this.stub=cm*15; // The 15 cm remainder keeps each room boundary readable.
    for(const s of segments){
      const vx=s.b[0]-s.a[0],vy=s.b[1]-s.a[1],length=Math.hypot(vx,vy);
      if(length<1e-5)continue;
      const dx=vx/length,dy=vy/length;
      const inRoom=(d:number)=>rooms.some(r=>inside(r,s.a[0]+vx*.5-dy*d,s.a[1]+vy*.5+dx*d));
      const outside=Number(inRoom(-cm))-Number(inRoom(cm));
      this.walls.set(s.id,{...s,dx,dy,length,outside,low:false,current:s.full,start:s.full,goal:s.full,apertures:[]});
    }
    for(const p of parts) {
      const owners=p.owners.map(id=>this.walls.get(id)).filter((w):w is Wall=>!!w);
      this.bands.push({...p,bottom:0,top:owners.length?Math.max(...owners.map(w=>w.full)):source.full});
    }
    for(const b of bases) {
      const {center,tangent,start,end}=b.axis;
      let wall=this.walls.get(hosts[b.id]);
      if(!wall){
        let distance=Infinity;
        for(const w of this.walls.values()){
          if(Math.abs(w.dx*tangent[0]+w.dy*tangent[1])<.98)continue;
          const alongAxis=along(w,center), d=Math.hypot(across(w,center),Math.max(-alongAxis,alongAxis-w.length,0));
          if(d<distance){wall=w;distance=d;}
        }
      }
      if(!wall)continue;
      this.openings.set(b.id,wall);
      const masonry=isoOpeningMasonryBands(b);
      for(const band of masonry)this.bands.push({...band,owners:[wall.id]});
      const a=along(wall,start), c=along(wall,end);
      wall.apertures.push({low:Math.min(a,c),high:Math.max(a,c),sill:masonry.find(m=>m.bottom===0)?.top??0,head:b.apertureTop});
    }
    // A bounded regular grid in plan coordinates, independent of screen DPI.
    if(mode === 'facade')return;
    for(const r of rooms){
      const xs=r.map(p=>p[0]),ys=r.map(p=>p[1]);
      const left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;
      const nx=Math.min(32,Math.ceil(width/(cm*26))),ny=Math.min(32,Math.ceil(height/(cm*26)));
      for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
        const x=left+(i+.5)*width/nx,z=top+(j+.5)*height/ny;
        if(inside(r,x,z)) this.samples.push([x,z]);
      }
    }
  }

  partHeight({owners}:Ownership, intact = false) {
    const height = (id: string) => {
      const wall = this.walls.get(id);
      return (intact ? wall?.full : wall?.current) ?? this.source.full;
    };
    if(!owners.length)return this.source.full;
    let top=height(owners[0]);
    for(let i=1;i<owners.length;i++)top=Math.max(top,height(owners[i]));
    return top;
  }

  private leafHeight(w:Wall) {
    return w.current>=w.full ? Infinity : w.full*bounded((w.current-this.stub)/(w.full-this.stub));
  }

  // The door is a separate caster from the wall. Only a visibility change
  // invalidates the depth atlas, never each intermediate height or camera tick.
  onDoorShadowChange?:()=>void;
  bindDoorShadow(id:string,meshes:Mesh[],callbacks=this.runs) {
    const wall=this.openings.get(id);
    if(wall && meshes.length){
      const sync=()=>{
        const visible=this.leafHeight(wall)>1e-5;
        if(meshes[0].visible===visible)return;
        for(const mesh of meshes)mesh.visible=visible;
        this.onDoorShadowChange?.();
      };
      callbacks.push(sync);sync();
    }
    return meshes;
  }

  openingCutHeight(id: string): number {
    const wall = this.openings.get(id);
    return wall && wall.current < wall.full ? wall.current : Infinity;
  }

  bindOpening(id:string,meshes:Mesh[],callbacks=this.runs,leaf=false) {
    const w=this.openings.get(id);
    if(w)for(const mesh of meshes){
      const clip=clipFaces(mesh);
      const step=()=>clip(leaf?this.leafHeight(w):this.openingCutHeight(id));
      callbacks.push(step);step();
    }
    return meshes;
  }

  // A short return between two longer runs should not leave a lone tower
  // or notch. Resolve longer neighbours first, independently of graph order.
  private joinShortRuns(walls:Wall[], chosen:Set<Wall>) {
    const epsilon=this.source.cm*1e-5;
    const eligible=(w:Wall)=>w.full>this.stub&&(this.mode!=='facade'||w.outside!==0);
    const byLength=walls.filter(eligible).sort((a,b)=>b.length-a.length||a.id.localeCompare(b.id));
    const distance=(a:XY,b:XY)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    for(const w of byLength){
      if(w.apertures.length || w.length>Math.min(w.full,8*w.half)+epsilon)continue;
      const tiny=w.length<=4*w.half+epsilon;
      const adjacent=(end:XY)=>{
        // Step across a buried offset (the two axes of unequal thickness
        // typically differ by just a few cm). Do not jump a physical gap.
        const ends=[end];
        for(const link of walls){
          if(link===w || link.apertures.length || link.length>link.half+epsilon)continue;
          if(distance(link.a,end)<epsilon)ends.push(link.b);
          if(distance(link.b,end)<epsilon)ends.push(link.a);
        }
        const peers=byLength.filter(r=>r!==w && r.length>w.length+epsilon &&
          ends.some(p=>distance(p,r.a)<epsilon || distance(p,r.b)<epsilon));
        // Prefer continuation of this facade over a spur entering a room.
        return peers.find(r=>!!r.outside===!!w.outside && Math.abs(r.dx*w.dx+r.dy*w.dy)>.9999)
          ?? peers.find(r=>!!r.outside===!!w.outside) ?? peers[0];
      };
      const a=adjacent(w.a), b=adjacent(w.b);
      let leader=a??b;
      if(a&&b){
        if(!tiny && Math.abs(a.dx*b.dx+a.dy*b.dy)<.9999)continue;
        if(chosen.has(a)!==chosen.has(b)){
          if(!tiny)continue;
          const straight=(r:Wall)=>Math.abs(r.dx*w.dx+r.dy*w.dy)>.9999;
          if(straight(a)===straight(b))continue;
          leader=straight(a)?a:b;
        }
      } else if(!tiny)continue;
      if(!leader)continue;
      if(chosen.has(leader))chosen.add(w);
      else chosen.delete(w);
    }
  }

  private select(camera:Camera) {
    const chosen=new Set<Wall>(), {cm}=this.source;
    const eye=camera.position, dir=camera.getWorldDirection(new Vector3());
    if(-dir.y>.9995)return chosen;
    const walls=[...this.walls.values()];
    const scores=new Map<Wall,number>();
    const point=new Vector3();
    const perspective=(camera as Camera & {isPerspectiveCamera?:boolean}).isPerspectiveCamera;
    for(const [x,z] of this.samples) for(const height of [3*cm,65*cm]) {
      point.set(x,height,z).project(camera);
      if(Math.abs(point.x)>1 || Math.abs(point.y)>1 || Math.abs(point.z)>1) continue;
      const dx=perspective?eye.x-x:-dir.x*1e6,dz=perspective?eye.z-z:-dir.z*1e6,dy=perspective?eye.y-height:-dir.y*1e6;
      let nearest:Wall|undefined, best=0;
      for(const w of walls){
        const cross=w.dx*dz-w.dy*dx;
        if(Math.abs(cross)<1e-6)continue;
        const t=((w.a[1]-z)*w.dx-(w.a[0]-x)*w.dy)/cross;
        if(t<=best || t>=1)continue;
        const h=height+t*dy;
        if(h<=this.stub || h>=w.full)continue;
        const u=(x+t*dx-w.a[0])*w.dx+(z+t*dz-w.a[1])*w.dy;
        if(u<0 || u>w.length)continue;
        if(w.apertures.some(a=>u>a.low&&u<a.high&&h>a.sill&&h<a.head))continue;
        nearest=w;best=t;
      }
      if(nearest)scores.set(nearest,(scores.get(nearest)??0)+(height<cm*10?1:.6));
    }
    for(const w of walls){
      if(w.full<=this.stub)continue;
      const vx=perspective?eye.x-(w.a[0]+w.b[0])*.5:-dir.x;
      const vz=perspective?eye.z-(w.a[1]+w.b[1])*.5:-dir.z;
      const facing=w.outside*(w.dx*vz-w.dy*vx)/(Math.hypot(vx,vz)||1);
      const external=w.outside!==0;
      if(external && facing<(w.low?.065:.13))continue;
      if(this.mode==='facade'){
        if(external)chosen.add(w);
        continue;
      }
      const threshold=(external?1.1:4.2)*Math.max(1,w.length/(cm*100))*(w.low?.58:1);
      if((scores.get(w)??0)>=threshold)chosen.add(w);
    }
    // A narrow pier between two apertures may contain no grid sample at all.
    for(const w of walls) if(!chosen.has(w)&&w.full>this.stub&&(w.length<100*cm||w.apertures.length)){
      for(const c of chosen){
        if(!!c.outside!==!!w.outside || Math.abs(c.dx*w.dx+c.dy*w.dy)<.99995)continue;
        if(Math.abs(across(c,w.a))>cm)continue;
        const a=along(c,w.a),b=along(c,w.b);
        if(Math.min(a,b)<=c.length+cm&&Math.max(a,b)>=-cm){chosen.add(w);break;}
      }
    }
    this.joinShortRuns(walls,chosen);
    return chosen;
  }

  pose(camera:Camera,moving:boolean,reduced:boolean,now:number) {
    if(moving&&!this.first){this.pause();return;}
    camera.updateMatrixWorld();
    const key=[...camera.matrixWorld.elements,...camera.projectionMatrix.elements.slice(0,10)].join(',');
    if(key===this.signature&&!this.suspended)return;
    const target=key===this.signature?undefined:this.select(camera);
    this.suspended=false;
    this.signature=key;
    let changed=false;
    for(const w of this.walls.values()){
      if(target)w.low=target.has(w);
      w.start=w.current;
      w.goal=w.low?Math.min(this.stub,w.full):w.full;
      changed||=w.current!==w.goal;
    }
    this.since=changed?now:undefined;
    if(changed&&(reduced||this.first))this.tick(now+300);
    if(!changed&&this.first)this.onPose?.(true);
    this.first=false;
  }
  pause(){this.suspended=true;this.since=undefined;}
  get active(){return this.since!==undefined;}
  tick(t:number){
    if(this.since===undefined)return false;
    const p=bounded((t-this.since)/270),k=p*p*(3-2*p);
    for(const w of this.walls.values())w.current=p===1?w.goal:w.start+(w.goal-w.start)*k;
    for(const run of this.runs)run();
    for(const run of this.panels)run();
    this.onPose?.(p===1);
    this.updateOutlines?.();
    if(p===1)this.since=undefined;
    return p<1;
  }
}
