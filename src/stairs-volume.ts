/** UI Lab: derived stair solids; authored dimensions and navigation stay native. */
import { cachedStairRenderGeometry, type Stair } from './stairs';
import { NORM_W } from './canvas-constants';
import { gridVisualUnits } from './grid-scale';
import { isoCameraDepth, isoDisplayWallHeight, projectPlanPoint, unprojectIsoAffine,
  type IsoCamera, type PlanPoint } from './iso-projection';
import type { FurnitureMesh, FurnitureMeshPart } from './iso-lab-furniture';

type Vertex = readonly [number,number,number];
export interface StairVolumeFace { name: string; vertices: readonly Vertex[]; cap: boolean; }
export interface PhysicalStairVolume {
  kind: Stair['kind'];
  faces: readonly StairVolumeFace[];
  footprint: PlanPoint[];
  height: number;
  steps: number;
  railing?: Stair['railing'];
  helix?: {cx:number;cy:number;radius:number;angle:number;sign:1|-1};
}
export interface StairVolume {
  mesh: FurnitureMesh; footprint: PlanPoint[]; height: number; hit: string; steps: number;
}
const cache=new WeakMap<PhysicalStairVolume,Map<IsoCamera,StairVolume>>();
const physicalCache = new WeakMap<object, { height: number; undercut: boolean; volume: PhysicalStairVolume }>();
const path=(points:readonly PlanPoint[])=>`M ${points.map(p=>p.map(v=>+v.toFixed(5)).join(' ')).join(' L ')} Z`;

export function physicalStairVolume(stair: Stair, cellCm: number, wallHeight = isoDisplayWallHeight()): PhysicalStairVolume | null {
  if(stair.kind==='straight'&&stair.direction!=='forward')return null;
  const geometry=cachedStairRenderGeometry(stair,cellCm);
  const explicit = typeof stair.height_cm === 'number' && Number.isFinite(stair.height_cm)
    && stair.height_cm >= 1 && stair.height_cm <= 10000;
  const height = gridVisualUnits(explicit ? isoDisplayWallHeight() * stair.height_cm! / 140 : wallHeight, cellCm);
  const previous = physicalCache.get(geometry);
  const undercut = stair.kind === 'straight' && stair.undercut === true;
  if (previous?.height === height && previous.undercut === undercut && previous.volume.railing===stair.railing) return previous.volume;
  const faces:StairVolumeFace[]=[];
  const angle=stair.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const world=(x:number,y:number,z:number):Vertex=>[stair.x*NORM_W+x*c-y*s,stair.y*NORM_W+x*s+y*c,z];
  const add = (name: string, vertices: readonly Vertex[], cap = false) => faces.push({ name, vertices, cap });
  let steps:number;
  if(stair.kind==='straight'){
    steps=geometry.treads.length+1;
    const length=stair.length*NORM_W,width=stair.width*NORM_W,dx=length/steps,dz=height/steps;
    // Keep an overlap at every riser so the stepped lower profile is connected.
    const slab = Math.max(dz * 1.5, height * .08);
    const bottom = (i: number) => undercut ? Math.max(0, (i + 1) * dz - slab) : 0;
    for (let i = 0; i < steps; i++) {
      const x = -length / 2 + i * dx, next = x + dx, z = (i + 1) * dz;
      add(`tread-${i + 1}`, [world(x, -width / 2, z), world(next, -width / 2, z), world(next, width / 2, z), world(x, width / 2, z)], true);
      add(`riser-${i + 1}`, [world(x, width / 2, i * dz), world(x, -width / 2, i * dz), world(x, -width / 2, z), world(x, width / 2, z)]);
      const lower = bottom(i), previousLower = bottom(i - 1);
      // The floor already closes the grounded part. A second face there
      // competes with the floor depth as the camera moves.
      if (lower > 0) {
        add(`underside-${i + 1}`, [world(x, width / 2, lower), world(next, width / 2, lower),
          world(next, -width / 2, lower), world(x, -width / 2, lower)]);
        add(`underside-riser-${i + 1}`, [world(x, -width / 2, previousLower), world(x, width / 2, previousLower),
          world(x, width / 2, lower), world(x, -width / 2, lower)]);
      }
    }
    // Each flank is a single stepped face, without internal seams.
    for (const side of [-1, 1]) {
      const y = side * width / 2;
      const profile: Vertex[] = [world(-length / 2, y, 0)];
      for (let i = 0; i < steps; i++) {
        const lower = bottom(i);
        if (lower > 0) {
          const x = -length / 2 + i * dx;
          profile.push(world(x, y, bottom(i - 1)), world(x, y, lower));
        }
      }
      profile.push(world(length / 2, y, bottom(steps - 1)));
      for (let i = steps - 1; i >= 0; i--) {
        const x = -length / 2 + i * dx, z = (i + 1) * dz;
        profile.push(world(x + dx, y, z), world(x, y, z));
      }
      add(side < 0 ? 'left-flank' : 'right-flank', side < 0 ? profile : profile.reverse());
    }
    const lastBottom = bottom(steps - 1);
    add('upper-end', [world(length / 2, -width / 2, lastBottom), world(length / 2, width / 2, lastBottom),
      world(length / 2, width / 2, height), world(length / 2, -width / 2, height)]);
  } else {
    steps=geometry.treads.length;
    const radius=stair.radius*NORM_W,sign=stair.direction==='clockwise'?1:-1;
    const prism=(name:string,raw:PlanPoint[],bottom:number,top:number)=>{
      const area=raw.reduce((sum,p,i)=>{const q=raw[(i+1)%raw.length];return sum+p[0]*q[1]-q[0]*p[1];},0);
      const ring=area>0?raw:[...raw].reverse();
      add(name,ring.map(([x,y])=>world(x,y,top)),true);
      for(let j=0;j<ring.length;j++){const p=ring[j],q=ring[(j+1)%ring.length];
        add(`${name}-side-${j}`,[world(...p,bottom),world(...q,bottom),world(...q,top),world(...p,top)]);}
    };
    for(let i=0;i<steps;i++){
      const point=(k:number,r:number):PlanPoint=>{const a=(i+k)*2*Math.PI/steps*sign;return [Math.cos(a)*r,Math.sin(a)*r];};
      const ring=[...Array.from({length:9},(_,j)=>point(j/8,radius)),...Array.from({length:9},(_,j)=>point(1-j/8,radius*.18))];
      prism(`tread-${i+1}`,ring,Math.max(0,(i+.8)*height/steps),(i+1)*height/steps);
    }
    prism('centre-post',Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16)*radius*.18,Math.sin(i*Math.PI/16)*radius*.18]),0,height);
  }
  const result:PhysicalStairVolume = { kind: stair.kind, railing:stair.railing, faces, height, steps, ...(stair.kind==='spiral'?{helix:{cx:stair.x*NORM_W,cy:stair.y*NORM_W,radius:stair.radius*NORM_W,angle,sign:stair.direction==='clockwise'?1:-1}}:{}), footprint: geometry.outline.map(p => [p[0], p[1]] as PlanPoint) };
  physicalCache.set(geometry, { height, undercut, volume: result });
  return result;
}

/** Physical boundaries before triangulation. A straight flank is a single
 * concave profile: triangle adjacency is not a reliable source of its ink.
 * Preserve the cross-stair tread/riser edges, but emit each shared edge once. */
export function straightStairInk(faces: readonly StairVolumeFace[]): number[] {
  const result: number[] = [], edges = new Set<string>();
  // Independently generated faces can differ by arithmetic roundoff.
  const vertexKey = (vertex: Vertex) => vertex.map(value => Math.round(value * 1e7)).join(',');
  for (const { vertices } of faces) {
    const keys = vertices.map(vertexKey);
    for (const [index, [x, y, z]] of vertices.entries()) {
      const end = (index + 1) % vertices.length;
      const a = keys[index], b = keys[end];
      if (a === b) continue;
      const key = a < b ? a + ':' + b : b + ':' + a;
      if (edges.has(key)) continue;
      edges.add(key);
      const [xx, yy, zz] = vertices[end];
      result.push(x, z, y, xx, zz, yy);
    }
  }
  return result;
}

export function stairVolume(stair:Stair,cellCm:number,camera:IsoCamera,wallHeight = isoDisplayWallHeight()):StairVolume|null {
  const physical = physicalStairVolume(stair, cellCm, wallHeight);
  if (!physical) return null;
  const previous = cache.get(physical)?.get(camera);
  if (previous) return previous;
  const { height, footprint, steps } = physical, parts: FurnitureMeshPart[] = [];
  for (const { name, vertices, cap } of physical.faces) {
    const screen=vertices.map(([x,y,z])=>projectPlanPoint([x,y],z,camera));
    const area=screen.reduce((sum,p,i)=>{const q=screen[(i+1)%screen.length];return sum+p[0]*q[1]-q[0]*p[1];},0);
    if(area<=1e-8)continue;
    const ink=path(screen.map(p=>unprojectIsoAffine(p,camera)));
    const center = (axis: 0 | 1) => vertices.reduce((sum, p) => sum + p[axis], 0) / vertices.length;
    parts.push({name,top:cap?ink:'',side:cap?'':ink,
      depth:vertices.reduce((sum,[x,y,z])=>sum+isoCameraDepth([x,y],z,camera),0)/vertices.length,
      lightPoint: [center(0), center(1)]});
  }
  parts.sort((a,b)=>a.depth-b.depth);
  const floor=camera.perspective ? footprint.map(p=>unprojectIsoAffine(projectPlanPoint(p,0,camera),camera)) : footprint;
  const points=[...floor,...footprint.map(p=>unprojectIsoAffine(projectPlanPoint(p,height,camera),camera))];
  const left=Math.min(...points.map(p=>p[0]))-1,top=Math.min(...points.map(p=>p[1]))-1;
  const lightBox=[left,top,Math.max(...points.map(p=>p[0]))-left+1,Math.max(...points.map(p=>p[1]))-top+1] as const;
  const result={mesh:{parts,shadow:path(footprint),lightBox},footprint,height,steps,hit:parts.map(p=>p.top+' '+p.side).join(' ')};
  let cameras=cache.get(physical);if(!cameras){cameras=new Map();cache.set(physical,cameras);}cameras.set(camera,result);
  return result;
}
