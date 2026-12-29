import { sharedHeightPieces, type HeightNode, type HeightPiece } from './wall-height-joints';
import { geometryWork } from './geometry-work';
/** ADR #282 stage 4: accepted graph -> finite material domains -> one boundary.
 * No room-ring offsets, topology reconstruction by epsilon, or polygon booleans.
 */
import type { PlanGraph, GraphEdge } from './plan-graph';
import type { WallGraphSource } from './wall-graph-source';
import type { MultiWallNodeMap, MultiWallNode, WallBodiesGeometryResult } from './wall-thickness';
import type { PartitionOpeningCut } from './physical-geometry';
import * as Q from './plan-exact';
import * as R from './render-exact';
import * as A from './wall-arrangement';
import { compareCodePoints } from './codepoint-order';
import { graphOpeningRun, annotateGraphOpeningRuns } from './graph-opening-run';
interface Material {poly:A.Polygon;owners:string[];room:boolean}
interface Ray {d:Q.ExactPoint;u:[number,number];h:number;length:number;thickLength:number;owners:string[];left:number[];right:number[];materials:number[]}
interface Structure {heightNodes?:HeightNode[];materials:Material[];paper:A.Polygon[];paperMaterials:A.Polygon[];paperCoverage?:A.Polygon[];nodes:MultiWallNodeMap;depth:number;runs:Map<string,readonly string[]>;segments:Array<{kind:string;id:string;a:number[];b:number[]}>;roomGeom?:any;paperGeom?:any;geometryCache:Map<string,any>;componentCache:A.ComponentCache}
interface ExtraInput {columns:number[][][];partitionCuts:readonly PartitionOpeningCut[]}
export interface DirectOpening {x:number;y:number;angle:number;length:number;host?:{kind:string;id:string};hostIds?:readonly string[]}
const extras=new WeakMap<object,ExtraInput>();
const retained=new WeakMap<object,{structure:Structure;openings:DirectOpening[];extra:ExtraInput}>();
const cache=new WeakMap<PlanGraph,Map<string,Structure>>();
/** Lossless retained state for the derived cache/worker boundary (#1454).
 * ComponentCache is only an acceleration memo. Materials, exact coordinates,
 * run ownership and the relationship to roomGeom are not optional. */
export interface DirectGeometrySnapshot {
  structure: Omit<Structure, 'componentCache'>;
  openings: DirectOpening[];
  extra: ExtraInput;
}
export function captureDirectGeometry(roomGeom: object): DirectGeometrySnapshot | undefined {
  const value = retained.get(roomGeom);
  if (!value) return undefined;
  const { componentCache: _memo, ...structure } = value.structure;
  // This optional memo can contain an earlier current-state light recut.
  // Semantic materials/topology remain; memo entries must not reach disk.
  return { structure: { ...structure, geometryCache: new Map() }, openings: value.openings, extra: value.extra };
}
export function restoreDirectGeometry(roomGeom: object, value: DirectGeometrySnapshot,
  source?: WallGraphSource, unitsPerCm?: number): void {
  const structure: Structure = { ...value.structure, componentCache: new WeakMap() };
  retained.set(roomGeom, { structure, openings: value.openings, extra: value.extra });
  if (source && unitsPerCm !== undefined) {
    let entries = cache.get(source.graph);
    if (!entries) { entries = new Map(); cache.set(source.graph, entries); }
    entries.set([source.scale, unitsPerCm].join('|'), structure);
    while (entries.size > 4) entries.delete(entries.keys().next().value!);
  }
}
export const captureDirectParts = (bodies: object): ExtraInput | undefined => extras.get(bodies);
export function restoreDirectParts(bodies: object, value: ExtraInput): void { extras.set(bodies, value); }
const edgeKey=(e:{kind:string;id:string})=>e.kind+':'+e.id;
const xy=(p:Q.ExactPoint,scale:number):number[]=>p.map(q=>Q.toNumber(q)*scale);
const between=(t:Q.Exact)=>Q.cmp(t,Q.ZERO)>=0&&Q.cmp(t,Q.ONE)<=0;
const numericCross=(a:number[],b:number[])=>a[0]*b[1]-a[1]*b[0];
const dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1];
function unit(d:Q.ExactPoint):[number,number]{
  const ax=d[0].n<0n?R.neg(d[0]):d[0],ay=d[1].n<0n?R.neg(d[1]):d[1],magnitude=R.cmp(ax,ay)>0?ax:ay;
  const x=R.toNumber(R.div(d[0],magnitude)),y=R.toNumber(R.div(d[1],magnitude)),length=Math.hypot(x,y);
  return[x/length,y/length];
}
/** A nearly straight thickness step must not trim towards a remote intersection. */
export function directWallPairTrims(
  a: Pick<Ray, 'u' | 'h'>, b: Pick<Ray, 'u' | 'h'>,
  pA: number[], pB: number[], independentPair: boolean,
): boolean {
  const den=numericCross(a.u,b.u);
  if(den===0)return false;
  const delta=[pB[0]-pA[0],pB[1]-pA[1]],limit=4*Math.max(a.h,b.h),span=Math.abs(den);
  // Both distances: the answer must not depend on which wall comes first.
  return independentPair&&dot(a.u,b.u)>0||Math.abs(numericCross(delta,b.u))<=span*(limit+a.h)
    &&Math.abs(numericCross(delta,a.u))<=span*(limit+b.h);
}
/** The same offset-line intersection and bounds for the shell and its coatings. */
export function directWallSectorMitre(
  p: readonly number[], ea: number[], eb: number[],
  a: Pick<Ray, 'u' | 'h' | 'thickLength'>, b: Pick<Ray, 'u' | 'h' | 'thickLength'>,
  reflex: boolean, independentPair: boolean,
): [number, number] | undefined {
  const den=numericCross(a.u,b.u);
  if(den===0)return;
  const delta=[eb[0]-ea[0],eb[1]-ea[1]],ta=numericCross(delta,b.u)/den,tb=numericCross(delta,a.u)/den;
  const limit=4*Math.max(a.h,b.h);
  // Check bounded ray parameters before constructing a remote apex.
  if(Number.isFinite(ta)&&Number.isFinite(tb)&&(independentPair&&reflex||Math.abs(ta)<=limit+a.h&&Math.abs(tb)<=limit+b.h)
      &&(reflex?ta<=0&&tb<=0:ta>0&&ta<=a.thickLength&&tb<=b.thickLength)){
    const apex:[number,number]=[ea[0]+a.u[0]*ta,ea[1]+a.u[1]*ta],v=[apex[0]-p[0],apex[1]-p[1]];
    const inSector=reflex?numericCross(a.u,v)>=0||numericCross(v,b.u)>=0:numericCross(a.u,v)>=0&&numericCross(v,b.u)>=0;
    if(inSector&&(independentPair&&reflex||Math.hypot(...v)<=limit))return apex;
  }
}
/** On an obtuse step of unequal walls the thinner outer face runs straight on
 * into the trimmed side of the thicker wall: the two lines meet along that wall
 * and not behind its end. Returns the meeting point while the trim reaches it. */
export function directWallButtTip(
  ea: number[], eb: number[],
  a: Pick<Ray, 'u' | 'h' | 'thickLength'>, b: Pick<Ray, 'u' | 'h' | 'thickLength'>,
  independentPair: boolean,
): [number, number] | undefined {
  const den=numericCross(a.u,b.u);
  if(den===0||!directWallPairTrims(a,b,ea,eb,independentPair))return;
  const delta=[eb[0]-ea[0],eb[1]-ea[1]],ta=numericCross(delta,b.u)/den,tb=numericCross(delta,a.u)/den;
  if(!Number.isFinite(ta)||!Number.isFinite(tb)||ta>0===tb>0||ta>a.thickLength||tb>b.thickLength)return;
  return[ea[0]+a.u[0]*ta,ea[1]+a.u[1]*ta];
}
function chamfer(p:number[],ea:number[],apex:number[],eb:number[],limit:number):number[][] {
  const delta=[apex[0]-p[0],apex[1]-p[1]],length=Math.hypot(...delta);
  if(length<=limit)return[p,ea,apex,eb];
  const n=delta.map(x=>x/length),cut=(from:number[])=>{
    const f=dot([from[0]-p[0],from[1]-p[1]],n),t=(limit-f)/(length-f);
    return[from[0]+(apex[0]-from[0])*t,from[1]+(apex[1]-from[1])*t];
  };
  return[p,ea,cut(ea),cut(eb),eb];
}
/** #329/#339: an inherited degenerate room apex ends at the plan vertex.
 * Derive the addressed exterior half-planes from oriented room runs. Shared
 * internal half-edges never become a facade; splitting a straight run cannot
 * change its taper. These planes constrain only their own material owners.
 */
function facadeTapers(graph:PlanGraph,points:Map<string,Q.ExactPoint>,scale:number,unitsPerCm:number){
  const edges=new Map(graph.edges.map(e=>[edgeKey(e),e]));
  const owned=new Set(graph.rooms.flatMap(room=>room.edges.map(edgeKey)));
  const scaled=(p:Q.ExactPoint):A.Point=>[R.mul(p[0],A.binary64(scale)),R.mul(p[1],A.binary64(scale))];
  const segments=graph.edges.filter(e=>owned.has(edgeKey(e))).map(edge=>({edge,a:scaled(points.get(edge.from)!),b:scaled(points.get(edge.to)!)}));
  const index=A.tree(segments,s=>A.bounds([s.a,s.b]));
  const at=(p:A.Point)=>A.query(index,A.bounds([p])).filter(s=>!R.orientation(s.a,s.b,p).n
    &&R.pointCmp(p,R.pointCmp(s.a,s.b)<=0?s.a:s.b)>=0&&R.pointCmp(p,R.pointCmp(s.a,s.b)<=0?s.b:s.a)<=0);
  const centres=graph.rooms.map(room=>room.edges.map(ref=>{const e=edges.get(edgeKey(ref))!;return scaled(points.get(ref.reverse?e.to:e.from)!);}));
  // Trace the actual room-union facade, including holes, nested/overlapping
  // rooms and cross-room exterior corners. This is exact centre topology,
  // not a union/difference of offset polygons or a room-local wedge clip.
  const boundaries=A.arrangeExact(centres).flat();
  const planes:Array<{owners:Set<string>;a:A.Point;b:A.Point;inside:boolean}>=[];
  for(const vertices of boundaries){
    const n=vertices.length;
    const refs=vertices.map((p,i)=>at(R.pointAt(p,vertices[(i+1)%n],R.exact(1n,2n))).map(s=>edgeKey(s.edge)));
    const h=refs.map(ids=>Math.max(0,...ids.map(id=>edges.get(id)!.cm))*unitsPerCm/2);
    const kept=vertices.map((_,i)=>i).filter(i=>R.orientation(vertices[(i+n-1)%n],vertices[i],vertices[(i+1)%n]).n!==0n||h[(i+n-1)%n]!==h[i]);
    if(kept.length<3)continue;
    const runs=kept.map((start,i)=>{
      const end=kept[(i+1)%kept.length],owners:string[]=[];
      for(let j=start;j!==end;j=(j+1)%n)owners.push(...refs[j]);
      return{a:vertices[start],b:vertices[end],h:h[start],owners};
    });
    const orientation=1; // arrangement boundaries always keep room material left
    const corners=runs.map((next,i)=>{
      const previous=runs[(i+runs.length-1)%runs.length],p=A.pointNumbers(next.a);
      const da=R.pointSub(previous.b,previous.a),db=R.pointSub(next.b,next.a),ua=unit(da),ub=unit(db);
      const pa=[p[0]+orientation*ua[1]*previous.h,p[1]-orientation*ua[0]*previous.h];
      const pb=[p[0]+orientation*ub[1]*next.h,p[1]-orientation*ub[0]*next.h];
      const den=numericCross(ua,ub),limit=4*Math.max(previous.h,next.h);
      let hit:number[]|undefined;
      if(den!==0){const t=numericCross([pb[0]-pa[0],pb[1]-pa[1]],ub)/den;
        if(Number.isFinite(t)&&Math.abs(t)<=limit+previous.h){const q=[pa[0]+ua[0]*t,pa[1]+ua[1]*t];if(Math.hypot(q[0]-p[0],q[1]-p[1])<=limit)hit=q;}}
      if(hit)return{before:hit,after:hit,degenerate:false};
      const cos=-dot(ua,ub),sin=Math.abs(den),la=Math.hypot(...A.pointNumbers(da)),lb=Math.hypot(...A.pointNumbers(db));
      const alongA=(next.h+previous.h*cos)/sin,alongB=(previous.h+next.h*cos)/sin;
      const degenerate=previous.h>0&&next.h>0&&den*orientation>0&&cos>Math.cos(15*Math.PI/180)
        &&alongA>0&&alongB>0&&alongA<la&&alongB<lb;
      return degenerate?{before:p,after:p,degenerate:true}:{before:pa,after:pb,degenerate:false};
    });
    for(let i=0;i<runs.length;i++){
      const a=corners[i],b=corners[(i+1)%runs.length];if(!a.degenerate&&!b.degenerate)continue;
      const owners=new Set(runs[i].owners);
      if(a.degenerate)for(const s of at(runs[i].a))owners.add(edgeKey(s.edge));
      if(b.degenerate)for(const s of at(runs[i].b))owners.add(edgeKey(s.edge));
      planes.push({owners,a:A.numericPoint(a.after),b:A.numericPoint(b.before),inside:true});
    }
  }
  return planes;
}
function buildStructure(source:WallGraphSource,unitsPerCm:number):Structure {
  const graph=source.graph,points=new Map(graph.nodes.map(n=>[n.id,Q.decodePoint(n.p)]));
  const records=graph.edges.filter(e=>e.cm>0).map(edge=>({edge,a:points.get(edge.from)!,b:points.get(edge.to)!,cuts:new Map<string,Q.ExactPoint>()}));
  const edgeTree=A.tree(records,r=>A.bounds([r.a,r.b]));
  // Exact-coordinate contact groups and unsplit endpoint-on-edge T nodes.
  for(const record of records){record.cuts.set(A.pointKey(record.a),record.a);record.cuts.set(A.pointKey(record.b),record.b);}
  for(const point of points.values())for(const record of A.query(edgeTree,A.bounds([point]))){
    if(!Q.orientation(record.a,record.b,point).n&&between(Q.projectParameter(point,record.a,record.b)))record.cuts.set(A.pointKey(point),point);
  }
  const nodes=new Map<string,{point:Q.ExactPoint;rays:Ray[]}>(),materials:Material[]=[];
  const ownedWalls=new Set(graph.rooms.flatMap(r=>r.edges.map(edgeKey)));
  let depth=0;
  const ray=(p:Q.ExactPoint,q:Q.ExactPoint,edge:GraphEdge,material:number):Ray=>{
    const d=Q.pointSub(q,p),u=unit(d),h=edge.cm*unitsPerCm/2,length=Math.hypot(...xy(d,source.scale));
    const pos=xy(p,source.scale),normal=[-u[1]*h,u[0]*h];
    const key=A.pointKey(p),node=nodes.get(key)||{point:p,rays:[]};nodes.set(key,node);
    const old=node.rays.find(r=>!Q.cross(r.d,d).n&&Q.dot(r.d,d).n>0n);
    const left=[pos[0]+normal[0],pos[1]+normal[1]],right=[pos[0]-normal[0],pos[1]-normal[1]];
    const out={d,u,h,length,thickLength:length,owners:[edgeKey(edge)],left,right,materials:[material]};
    if(old){
      old.owners.push(...out.owners);old.materials.push(material);old.length=Math.max(old.length,length);
      if(h>old.h){old.h=h;old.thickLength=length;old.left=left;old.right=right;}
      else if(h===old.h)old.thickLength=Math.max(old.thickLength,length);
    }else node.rays.push(out);
    return out;
  };
  for(const record of records){
    const cuts=[...record.cuts.values()].sort((a,b)=>Q.cmp(Q.projectParameter(a,record.a,record.b),Q.projectParameter(b,record.a,record.b)));
    depth=Math.max(depth,record.edge.cm*unitsPerCm);
    for(let i=0;i+1<cuts.length;i++){
      const at=materials.length,a=ray(cuts[i],cuts[i+1],record.edge,at),b=ray(cuts[i+1],cuts[i],record.edge,at);
      materials.push({poly:A.polygon([a.left,b.right,b.left,a.right]),owners:[edgeKey(record.edge)],room:ownedWalls.has(edgeKey(record.edge))});
    }
  }
  const cutsByMaterial=new Map<number,A.Polygon[]>(),nodeMetadata:MultiWallNode[]=[],heightNodes:HeightNode[]=[];
  for(const node of nodes.values()){
    const rays=node.rays.sort((a,b)=>A.angleCompare(a.d,b.d)),p=xy(node.point,source.scale);
    if(rays.length<2)continue;
    heightNodes.push({p,arms:rays.map(({u,h,length,owners})=>({u,h,length,owners}))});
    if(rays.length>=3)nodeMetadata.push({point:p as[number,number],rays:rays.map(r=>({u:r.u,halfDepth:r.h,length:r.length,supports:[{halfDepth:r.h,length:r.thickLength}],continuations:[]})),halfDepth:Math.max(...rays.map(r=>r.h)),limit:4*Math.max(...rays.map(r=>r.h))});
    const independentPair=rays.length===2&&rays.every(r=>r.owners.every(id=>!ownedWalls.has(id)));
    // Degree-2 butt caps obey the partner's outside face, bounded to their own
    // real support. This is a local half-plane formula, not a boolean repair.
    if(rays.length===2){
      const[a,b]=rays,cross=numericCross(a.u,b.u);
      if(cross!==0){
        const sign=cross<0?1:-1,nA=[-a.u[1],a.u[0]],nB=[-b.u[1],b.u[0]];
        const pA=[p[0]+nA[0]*a.h*sign,p[1]+nA[1]*a.h*sign],pB=[p[0]-nB[0]*b.h*sign,p[1]-nB[1]*b.h*sign];
        if(directWallPairTrims(a,b,pA,pB,independentPair)){
        const tip=sign>0?directWallButtTip(pA,pB,a,b,independentPair):directWallButtTip(pB,pA,b,a,independentPair);
        for(const[self,face,normal]of [[a,pB,nB.map(x=>-sign*x)],[b,pA,nA.map(x=>sign*x)]] as const){
          const along=tip?dot([tip[0]-p[0],tip[1]-p[1]],self.u):0;
          const reach=Math.min(Math.max(2*self.h,along),self.thickLength),ex=[-self.u[1]*self.h,self.u[0]*self.h];
          const rect=A.polygon([[p[0]+ex[0],p[1]+ex[1]],[p[0]+self.u[0]*reach+ex[0],p[1]+self.u[1]*reach+ex[1]],[p[0]+self.u[0]*reach-ex[0],p[1]+self.u[1]*reach-ex[1]],[p[0]-ex[0],p[1]-ex[1]]]);
          const origin=A.numericPoint(face),line=Q.pointAdd(origin,[A.binary64(normal[1]),Q.neg(A.binary64(normal[0]))]);
          const wedge=A.clip(rect,origin,line,true);
          if(wedge.length)for(const id of self.materials){const list=cutsByMaterial.get(id)||[];list.push(wedge);cutsByMaterial.set(id,list);}
        }
        }
      }
    }
    for(let i=0;i<rays.length;i++){
      const a=rays[i],b=rays[(i+1)%rays.length],cross=Q.cross(a.d,b.d),reflex=cross.n<0n;
      if(!cross.n&&Q.dot(a.d,b.d).n>0n)continue;
      const ea=a.left,eb=b.right,maxH=Math.max(a.h,b.h),limit=4*maxH;
      const apex=directWallSectorMitre(p,ea,eb,a,b,reflex,independentPair);
      let fan=apex?(rays.length>=3?chamfer(p,ea,apex,eb,1.5*maxH):[p,ea,apex,eb]):null;
      if(!fan){
        // An obtuse, almost straight thickness step closes at the offset
        // origins. Forward bevel reaches would create a finite horn as the
        // exact angle tends to pi, and disappear discontinuously at pi.
        const tip=reflex&&rays.length===2?directWallButtTip(ea,eb,a,b,independentPair):undefined;
        if(tip)fan=dot([tip[0]-p[0],tip[1]-p[1]],a.u)>0?[p,tip,eb]:[p,ea,tip];
        else if(reflex||!cross.n||dot(a.u,b.u)<0)fan=[p,ea,eb];
        else{
          const reach=(r:Ray)=>Math.min(r.thickLength,Math.sqrt(Math.max(0,limit*limit-r.h*r.h)),2*maxH);
          const ra=reach(a),rb=reach(b);
          fan=[p,ea,[ea[0]+a.u[0]*ra,ea[1]+a.u[1]*ra],[eb[0]+b.u[0]*rb,eb[1]+b.u[1]*rb],eb];
        }
      }
      const poly=A.polygon(fan),owners=[...new Set([...a.owners,...b.owners])];
      if(poly.length)materials.push({poly,owners,room:owners.some(id=>ownedWalls.has(id))});
    }
  }
  const tapers=facadeTapers(graph,points,source.scale,unitsPerCm);
  const trimmed=materials.flatMap((m,i)=>{
    let pieces=[m.poly];for(const cut of cutsByMaterial.get(i)||[])pieces=pieces.flatMap(p=>A.subtractConvex(p,cut));
    for(const plane of tapers)if(m.owners.some(id=>plane.owners.has(id)))pieces=pieces.map(p=>A.clip(p,plane.a,plane.b,plane.inside)).filter(p=>p.length);
    return pieces.map(poly=>({...m,poly}));
  });
  const maxCoordinate=graph.nodes.reduce((maximum,n)=>Math.max(maximum,...xy(Q.decodePoint(n.p),1).map(Math.abs)),1);
  const epsilon=Math.max(1e-12,Number.EPSILON*64*Math.max(maxCoordinate,depth/(2*source.scale)))*source.scale;
  const index=new Map<string,MultiWallNode[]>();
  for(const node of nodeMetadata){const key=Math.floor(node.point[0]/epsilon)+','+Math.floor(node.point[1]/epsilon);const list=index.get(key)||[];list.push(node);index.set(key,list);}
  const byKey=new Map(graph.edges.map(e=>[edgeKey(e),e]));
  const paper=graph.rooms.map(room=>A.polygon(room.edges.map(ref=>{const edge=byKey.get(edgeKey(ref))!;return xy(points.get(ref.reverse?edge.to:edge.from)!,source.scale);}))).filter(p=>p.length);
  const carriers=graph.edges.map(e=>({id:e.id,a:xy(points.get(e.from)!,source.scale),b:xy(points.get(e.to)!,source.scale),cm:e.cm,kind:e.kind}));
  for(const kind of ['wall','partition'] as const)annotateGraphOpeningRuns(graph,carriers.filter(e=>e.kind===kind),kind,source.scale);
  const runs=new Map(carriers.map(e=>[edgeKey(e),graphOpeningRun(e)?.members||[e.id]]));
  // The slab belongs to room masonry. Independent rays may complete a shared
  // visual junction, but may never enlarge the slab perimeter (#302).
  const paperMaterials=records.some(r=>!ownedWalls.has(edgeKey(r.edge)))
    ? buildStructure({...source,graph:{...graph,edges:graph.edges.filter(e=>ownedWalls.has(edgeKey(e)))}},unitsPerCm).materials.map(m=>m.poly)
    : trimmed.filter(m=>m.room).map(m=>m.poly);
  // Independent incidence can chamfer visible room masonry differently from
  // its room-only facade. Keep the slab inside both domains: room-only paper
  // prevents a foreign ray enlarging it; actual coverage removes exposed tips.
  // Classify exact domains together, never round a boundary back into a boolean.
  const paperCoverage=records.some(r=>!ownedWalls.has(edgeKey(r.edge)))
    ? [...paper,...trimmed.filter(m=>m.room).map(m=>m.poly)] : undefined;
  return{heightNodes,materials:trimmed,paper,paperMaterials,paperCoverage,nodes:{epsilon,coordinateScale:source.scale,nodes:nodeMetadata,index},depth,runs,segments:carriers,geometryCache:new Map(),componentCache:new WeakMap()};
}
export function directStructure(source:WallGraphSource,unitsPerCm:number):Structure {
  let entries=cache.get(source.graph);if(!entries){entries=new Map();cache.set(source.graph,entries);}
  const key=[source.scale,unitsPerCm].join('|');let result=entries.get(key);
  if(!result){geometryWork('directStructure');result=buildStructure(source,unitsPerCm);entries.set(key,result);if(entries.size>4)entries.delete(entries.keys().next().value!);}
  return result;
}
function slot(a:number[],b:number[],pad:number):A.Polygon {
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);if(!len)return[];
  const n=[-dy/len*pad,dx/len*pad];
  return A.polygon([[a[0]+n[0],a[1]+n[1]],[b[0]+n[0],b[1]+n[1]],[b[0]-n[0],b[1]-n[1]],[a[0]-n[0],a[1]-n[1]]]);
}
function openingOwners(structure:Structure,opening:DirectOpening):string[]{
    if(opening.host)return (opening.hostIds||structure.runs.get(edgeKey(opening.host))||[opening.host.id]).map(id=>opening.host!.kind+':'+id);
    else{
      // Compatibility openings may be intentionally unbound. Associate only
      // this render cut to the nearest collinear wall; never write a host or
      // let a room opening punch an independent partition/column.
      const rad=opening.angle*Math.PI/180,u=[Math.cos(rad),Math.sin(rad)],tau=structure.nodes.epsilon;
      const candidates=structure.segments.filter(s=>s.kind==='wall').map(s=>{
        const dx=s.b[0]-s.a[0],dy=s.b[1]-s.a[1],length=Math.hypot(dx,dy),v=[dx/length,dy/length];
        const along=(opening.x-s.a[0])*v[0]+(opening.y-s.a[1])*v[1];
        return{s,distance:Math.abs((opening.x-s.a[0])*v[1]-(opening.y-s.a[1])*v[0]),parallel:Math.abs(numericCross(v,u))<=Number.EPSILON*64,overlap:along+opening.length/2>=0&&along-opening.length/2<=length};
      }).filter(c=>c.parallel&&c.overlap&&c.distance<=tau).sort((a,b)=>a.distance-b.distance||compareCodePoints(a.s.id,b.s.id));
      const host=candidates[0]?.s;
      if(host)return (structure.runs.get(edgeKey(host))||[host.id]).map(id=>'wall:'+id);
    }
  return [];
}
function cutMaterials(structure:Structure,openings:DirectOpening[],extra:ExtraInput,filter:(m:Material)=>boolean=()=>true):Material[]{
  const masks=new Map<string,A.Polygon[]>();
  const add=(id:string,poly:A.Polygon)=>{if(!poly.length)return;const list=masks.get(id)||[];list.push(poly);masks.set(id,list);};
  for(const opening of openings){
    if(!(opening.length>0))continue;
    const rad=opening.angle*Math.PI/180,dx=Math.cos(rad)*opening.length/2,dy=Math.sin(rad)*opening.length/2;
    const poly=slot([opening.x-dx,opening.y-dy],[opening.x+dx,opening.y+dy],Math.max(structure.depth,structure.nodes.epsilon)*1.25);
    for(const owner of openingOwners(structure,opening))add(owner,poly);
  }
  for(const cut of extra.partitionCuts){const run=graphOpeningRun(cut);for(const id of run?.kind==='partition'?run.members:[cut.hostId])add('partition:'+id,slot(cut.a,cut.b,Math.max(cut.depth,1e-12)*1.25));}
  return structure.materials.filter(filter).flatMap(m=>{
    let pieces=[m.poly];for(const cut of new Set(m.owners.flatMap(id=>masks.get(id)||[])))pieces=pieces.flatMap(p=>A.subtractConvex(p,cut));return pieces.map(poly=>({...m,poly}));
  });
}
function materialPieces(structure:Structure,openings:DirectOpening[],extra:ExtraInput,filter:(m:Material)=>boolean=()=>true):A.Polygon[]{
  return cutMaterials(structure,openings,extra,filter).map(m=>m.poly);
}
export function directIndependentParts(source:WallGraphSource,unitsPerCm:number,columns:number[][][],partitionCuts:readonly PartitionOpeningCut[],rawPartitions:number[][][]){
  const extra={columns,partitionCuts};
  if(!source.graph.edges.some(e=>e.kind==='partition'&&e.cm>0)){
    const all=columns.slice();extras.set(all,extra);
    return Object.defineProperty({partitions:[],columns,patches:[],all},'rawPatches',{value:[]});
  }
  const structure=directStructure(source,unitsPerCm);
  const partitionPolys=materialPieces(structure,[],extra,m=>m.owners.some(id=>id.startsWith('partition:')));
  const pieces=partitionPolys.map(p=>p.map(A.pointNumbers)),all=[...pieces,...columns];extras.set(all,extra);
  return Object.defineProperty({partitions:rawPartitions,columns,patches:[],all},'rawPatches',{value:[]});
}
/** Retain fixed host-owned domains and nearby foreign material once per drag.
 * Per-frame cuts visit only those host domains; no all-floor physical rebuild. */
export function directOpeningDrag(roomGeom:object,original:DirectOpening,current:DirectOpening,others:DirectOpening[],partitionCuts:readonly PartitionOpeningCut[],extraBodies:readonly number[][][],padding:number){
  const base=retained.get(roomGeom);if(!base)return null;
  const owners=new Set([...openingOwners(base.structure,original),...openingOwners(base.structure,current)]);
  const owns=(m:Material)=>m.owners.some(id=>owners.has(id));
  const dynamic=base.structure.materials.filter(owns);if(!dynamic.length)return null;
  const boxes=dynamic.map(m=>A.bounds(m.poly));
  const bounds:[number,number,number,number]=[Math.min(...boxes.map(b=>b[0]))-padding,Math.min(...boxes.map(b=>b[1]))-padding,Math.max(...boxes.map(b=>b[2]))+padding,Math.max(...boxes.map(b=>b[3]))+padding];
  const near=(poly:A.Polygon)=>{const b=A.bounds(poly);return b[0]<=bounds[2]+padding&&bounds[0]-padding<=b[2]&&b[1]<=bounds[3]+padding&&bounds[1]-padding<=b[3];};
  const fixedExtra={columns:(extras.get(extraBodies)||{columns:[...extraBodies]}).columns,partitionCuts};
  const fixed=materialPieces(base.structure,others,fixedExtra,m=>!owns(m)&&near(m.poly));
  fixed.push(...fixedExtra.columns.map(A.polygon).filter(near));
  const structure={...base.structure,materials:cutMaterials(base.structure,others,fixedExtra,owns)};
  return {bounds,render(openings:DirectOpening[],cuts:readonly PartitionOpeningCut[]){
    const result=A.arrangeComponents([...fixed,...materialPieces(structure,openings,{columns:[],partitionCuts:cuts})],base.structure.componentCache);
    return result.failures?null:result.geom;
  }};
}
export function directWallGeometry(source:WallGraphSource,unitsPerCm:number,openings:DirectOpening[],extraBodies:number[][][]):WallBodiesGeometryResult {
  const structure=directStructure(source,unitsPerCm),extra=extras.get(extraBodies)||{columns:extraBodies,partitionCuts:[]};
  const key=JSON.stringify([openings.map(o=>[o.x,o.y,o.angle,o.length,o.host,o.hostIds]),extra.columns,
    extra.partitionCuts.map(c=>[c.hostId,c.a,c.b,c.depth,graphOpeningRun(c)?.members])]);
  let failedExtras=0,failedComponents=0;
  const columns=extra.columns.flatMap(body=>{try{const p=A.polygon(body);if(p.length)return[p];}catch{}failedExtras++;return[];});
  let geom=structure.geometryCache.get(key);
  if(!geom){
    const arranged=A.arrangeComponents([...materialPieces(structure,openings,extra),...columns],structure.componentCache);
    geom=arranged.geom;failedComponents+=arranged.failures;
    if(!failedComponents&&!failedExtras)structure.geometryCache.set(key,geom);
    if(structure.geometryCache.size>8)structure.geometryCache.delete(structure.geometryCache.keys().next().value!);
  }
  const roomPolys=structure.materials.filter(m=>m.room).map(m=>m.poly);
  const roomResult=structure.roomGeom?{geom:structure.roomGeom,failures:0}:A.arrangeComponents(roomPolys,structure.componentCache);
  const paperResult=structure.paperGeom?{geom:structure.paperGeom,failures:0}:A.arrangeComponents([...structure.paper,...structure.paperMaterials],structure.componentCache,structure.paperCoverage);
  const roomGeom=roomResult.geom,paperGeom=paperResult.geom;
  if(!roomResult.failures)structure.roomGeom=roomGeom;if(!paperResult.failures)structure.paperGeom=paperGeom;
  failedComponents+=roomResult.failures+paperResult.failures;
  retained.set(roomGeom,{structure,openings,extra});
  const failures=failedExtras+failedComponents;
  return{status:failures?'degraded-extra':'ok',...(failures?{failurePhase:failedComponents?'direct-arrangement' as const:'direct-extra' as const}:{}),coordinateScale:source.scale,geom,components:geom.length?[{id:'primary',geom}]:[],roomGeom,roomComponents:roomGeom.length?[{id:'room-primary',geom:roomGeom}]:[],paperGeom,depthUnits:structure.depth,openingIndex:null,multiWallNodes:structure.nodes,degradedExtraCount:failures};
}
const heightPieces = new WeakMap<object,HeightPiece[]>();
function wallHeightPieces(roomGeom:object,base:NonNullable<ReturnType<typeof retained.get>>) {
  const cached=heightPieces.get(roomGeom);
  if(cached)return cached;
  const protectedIds=new Set(base.openings.flatMap(op=>openingOwners(base.structure,op)));
  for(const cut of base.extra.partitionCuts)protectedIds.add('partition:'+cut.hostId);
  const parts=sharedHeightPieces(cutMaterials(base.structure,base.openings,base.extra),base.structure.heightNodes??[],protectedIds);
  heightPieces.set(roomGeom,parts);
  return parts;
}

/** Same height cells for moving walls and authored heights. */
export function directCutawayParts(roomGeom: object) {
  const base = retained.get(roomGeom);
  if (!base) return [];
  const parts = wallHeightPieces(roomGeom,base).map(m => ({
    ring: m.poly.map(A.pointNumbers) as number[][], owners: m.owners,
  }));
  for (const ring of base.extra.columns) parts.push({ ring, owners: [] });
  return parts;
}

export function directWallHeightFootprints(
  roomGeom: object, heights: ReadonlyMap<string, number>, inherited: number,
): { height: number; geometry: number[][][][] }[] {
  const base = retained.get(roomGeom);
  if (!base || !heights.size) return [];
  const levels = [...new Set([inherited, ...heights.values()])].sort((a, b) => a - b);
  const level=(id:string)=>heights.get(id)??inherited;
  const materials = wallHeightPieces(roomGeom,base).map(material => ({
    ...material, height: Math.max(...material.owners.map(level)),
  }));
  const columns = base.extra.columns.map(A.polygon);
  return levels.flatMap(height => {
    const pieces = materials.filter(material => material.height >= height).map(material => material.poly);
    if (inherited >= height) pieces.push(...columns);
    if (!pieces.length) return [];
    const result = A.arrangeComponents(pieces, base.structure.componentCache);
    if (result.failures) throw new Error('wall height geometry failed');
    return [{ height, geometry: result.geom }];
  });
}

/** Inner floors use the same exact material domains as direct masonry. Feeding
 * their rounded boundary back into a floating boolean can invent intersections. */
export function directRoomFloor(source:WallGraphSource,unitsPerCm:number,room:readonly (readonly number[])[]):number[][][][] {
  const structure=directStructure(source,unitsPerCm);
  return A.arrange([A.polygon(room)],structure.materials.filter(m=>m.room).map(m=>m.poly));
}
export function directRecut(roomGeom:object,openings:DirectOpening[],extraBodies:number[][][]):{status:'ok'|'degraded-extra';geom:any;components:any[]}|null {
  geometryWork('directRecut');
  const base=retained.get(roomGeom);if(!base)return null;
  const extra=extras.get(extraBodies)||{columns:extraBodies,partitionCuts:[]};
  try{
    let invalid=0;
    const columns=extra.columns.flatMap(body=>{try{const p=A.polygon(body);if(p.length)return[p];}catch{}invalid++;return[];});
    const result=A.arrangeComponents([...materialPieces(base.structure,openings,extra),...columns],base.structure.componentCache);
    return{status:result.failures||invalid?'degraded-extra':'ok',geom:result.geom,components:result.geom.length?[{id:'primary',geom:result.geom}]:[]};
  }catch{return{status:'degraded-extra',geom:[],components:[]};}
}
