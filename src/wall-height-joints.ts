import * as A from './wall-arrangement';
import * as Q from './render-exact';

export interface HeightNode {
  p: number[];
  arms: { u: number[]; h: number; length: number; owners: string[] }[];
}
type Arm = HeightNode['arms'][number] & { p: number[] };
type Joint = { p: number[]; arms: Arm[]; links: Set<string> };
export type HeightPiece = {
  poly: A.Polygon;
  owners: string[];
};

const dot = (a: number[], b: number[]) => a[0]*b[0]+a[1]*b[1];
const sub = (a: number[], b: number[]) => [a[0]-b[0], a[1]-b[1]];
const perpendicular = (u: number[]) => [-u[1],u[0]];

// Use incidence from the exact graph, including unsplit endpoint-on-edge
// contacts. A link buried entirely in the joint is not a fourth wall.
function joints(nodes: HeightNode[], protectedIds: Set<string>) {
  const groups = nodes.map(({p,arms}): Joint => ({
    p, arms: arms.map(arm=>({...arm,p})), links: new Set<string>(),
  }));
  const byId = new Map<string, Joint[]>();
  for (const node of groups) for (const arm of node.arms) for (const id of arm.owners) {
    const list=byId.get(id) ?? [];
    list.push(node);
    byId.set(id,list);
  }
  for (const [id,pair] of byId) {
    if(pair.length!==2 || protectedIds.has(id))continue;
    const [a,b]=pair;
    if(a===b || a.links.size || b.links.size || a.arms.length+b.arms.length<5)continue;
    const ab=a.arms.find(r=>r.owners.includes(id))!, ba=b.arms.find(r=>r.owners.includes(id))!;
    const span=sub(b.p,a.p), length=Math.hypot(...span);
    if(ab.owners.length!==1 || ba.owners.length!==1 || length>ab.h ||
       Math.abs(length-ab.length)>1e-6 || dot(ab.u,ba.u)>-.999999)continue;
    const arms=[...a.arms,...b.arms].filter(r=>r!==ab&&r!==ba);
    if(arms.some((r,i)=>arms.slice(i+1).some(t=>dot(t.u,r.u)>.999999)))continue;
    a.arms=arms;
    a.links.add(id);
    b.links.add(id);
    b.arms=[];
  }
  return groups.filter(n=>n.arms.length>=2);
}

type Plane = [A.Point,A.Point];
function plane(p:number[],normal:number[]):Plane {
  const a=A.numericPoint(p);
  return [a,Q.pointAdd(a,A.numericPoint([normal[1],-normal[0]]))];
}

// Keep the full width of every arm across the common footprint. The two
// faces of each strip delimit where it can contribute its current height.
function strip(arm:Arm) {
  const n=perpendicular(arm.u);
  const faces=[n,n.map(v=>-v)].map(normal=>
    plane(arm.p.map((v,k)=>v+normal[k]*arm.h),normal));
  return {arm,faces};
}

const hair=(poly:A.Polygon)=>{
  if(!poly.length)return true;
  const points=poly.map(A.pointNumbers), [x,y,X,Y]=A.bounds(poly);
  const area=points.reduce((sum,a,i)=>{ const b=points[(i+1)%points.length]; return sum+(a[0]-x)*(b[1]-y)-(a[1]-y)*(b[0]-x); },0)/2;
  return Math.abs(area)<=1e-7*Math.max(X-x,Y-y);
};

type Cell = { poly:A.Polygon; covering:Arm[] };
const crosses=(a:Arm,b:Arm)=>Math.abs(dot(a.u,b.u))<.999999;

function splitOverlap(piece:HeightPiece, strips:ReturnType<typeof strip>[], links:Set<string>):HeightPiece[] {
  if(hair(piece.poly))return [piece];
  let cells:Cell[]=[{poly:piece.poly,covering:[]}];
  for(const {arm,faces} of strips){
    const next:Cell[]=[];
    for(const cell of cells){
      let poly=cell.poly;
      for(const face of faces){
        const inside=A.clip(poly,...face,false);
        if(inside===poly)continue;
        const outside=A.clip(poly,...face,true);
        // An edge along the strip differs from it only by rounding. The hair
        // cut off there would rise as a separate fin beside the joint.
        if(hair(outside))continue;
        if(hair(inside)){ next.push({poly,covering:cell.covering}); poly=[]; break; }
        next.push({poly:outside,covering:cell.covering});
        poly=inside;
      }
      if(poly.length)next.push({poly,covering:[...cell.covering,arm]});
    }
    cells=next;
  }
  // Opposite arms alone are a continuation, not a shared area. Preserve
  // their original extent on either side of the crossing.
  // A buried link can also own part of the fan outside the joint.
  // Leave that part with the adjoining wall, never with the link itself.
  const original=links.size ? piece.owners.filter(id=>!links.has(id)) : piece.owners;
  let shared=original.length!==piece.owners.length;
  const parts=cells.map(({poly,covering})=>{
    if(!covering.some(arm=>crosses(arm,covering[0]))){
      // A fan part inside one wall's strip alone is that wall's own body.
      const own=covering.flatMap(arm=>arm.owners).filter(id=>original.includes(id));
      if(own.length && own.length<original.length){
        shared=true;
        return {poly,owners:own};
      }
      const owners=original.length ? original : covering.flatMap(arm=>arm.owners);
      return {poly,owners:owners.length ? owners : piece.owners};
    }
    shared=true;
    return {poly,owners:[...new Set(covering.flatMap(arm=>arm.owners))]};
  });
  return shared ? parts : [piece];
}

/** Split existing masonry once, after openings have been subtracted.
 * Static and moving walls both use the maximum height of each cell's owners. */
export function sharedHeightPieces(materials:HeightPiece[],nodes:HeightNode[],protectedIds:Set<string>){
  let pieces=materials;
  for(const {arms,p,links} of joints(nodes,protectedIds)){
    const ids=new Set([...links,...arms.flatMap(r=>r.owners)]);
    if(ids.size<2 || !arms.some(a=>crosses(a,arms[0])))continue;
    const radius=4*Math.max(...arms.map(r=>r.h));
    const strips=arms.map(strip);
    pieces=pieces.flatMap(piece=>{
      if(!piece.owners.every(id=>ids.has(id)))return [piece];
      const [x,y,X,Y]=A.bounds(piece.poly);
      if(x>p[0]+radius||X<p[0]-radius||y>p[1]+radius||Y<p[1]-radius)return [piece];
      return splitOverlap(piece,strips,links);
    });
  }
  return pieces;
}
