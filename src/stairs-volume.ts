/** Derived stair solids; authored dimensions and navigation stay native. */
import { stairCut, cachedStairRenderGeometry, type Stair } from './stairs';
import { NORM_W } from './canvas-constants';
import { renderLengthFromCm } from './physical-coordinates';
import { isoCameraDepth, isoDisplayWallHeight, projectPlanPoint, unprojectIsoAffine,
  type IsoCamera, type PlanPoint } from './iso-projection';
import type { FurnitureMesh, FurnitureMeshPart } from './iso-lab-furniture';

type Vertex = readonly [number,number,number];
export interface StairVolumeFace { name: string; vertices: readonly Vertex[]; cap: boolean; }
export interface PhysicalStairVolume {
  kind: Stair['kind'];
  openingRatio?: number;
  descending?: boolean;
  faces: readonly StairVolumeFace[];
  footprint: PlanPoint[];
  /** Floor cutout above the flight, excluding the entry landing. */
  opening?: PlanPoint[];
  height: number;
  steps: number;
  railing?: Stair['railing'];
  helix?: {cx:number;cy:number;radius:number;angle:number;sign:1|-1};
}
export interface StairVolume {
  mesh: FurnitureMesh; footprint: PlanPoint[]; height: number; hit: string; steps: number;
}
const cache=new WeakMap<PhysicalStairVolume,Map<IsoCamera,StairVolume>>();
const physicalCache = new WeakMap<object, { cut: number; height: number; undercut: boolean; volume: PhysicalStairVolume }>();
const path=(points:readonly PlanPoint[])=>`M ${points.map(p=>p.map(v=>+v.toFixed(5)).join(' ')).join(' L ')} Z`;

export function physicalStairVolume(stair: Stair, wallHeight = 5 * isoDisplayWallHeight()): PhysicalStairVolume | null {
  const descending = stair.kind === 'straight' ? stair.direction === 'backward' : stair.descending === true;
  const geometry=cachedStairRenderGeometry(stair);
  const explicit = typeof stair.height_cm === 'number' && Number.isFinite(stair.height_cm)
    && stair.height_cm >= 1 && stair.height_cm <= 10000;
  const height = explicit ? renderLengthFromCm(stair.height_cm!) : wallHeight;
  const previous = physicalCache.get(geometry);
  const undercut = stair.kind === 'straight' && !descending && stair.undercut === true;
  const cut = stairCut(stair).ratio;
  if (previous?.cut === cut && previous.height === height && previous.undercut === undercut && previous.volume.railing===stair.railing
    && !!previous.volume.descending === descending) return previous.volume;
  let footprint = geometry.outline.map(p => [p[0], p[1]] as PlanPoint);
  let opening: PlanPoint[] | undefined;
  const faces:StairVolumeFace[]=[];
  const angle=stair.angle*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
  const world=(x:number,y:number,z:number):Vertex=>[stair.x*NORM_W+x*c-y*s,stair.y*NORM_W+x*s+y*c,z];
  const add = (name: string, vertices: readonly Vertex[], cap = false) => faces.push({ name, vertices, cap });
  let steps:number;
  if(stair.kind==='straight'){
    steps=geometry.treads.length+1;
    // Both flights follow the 2D arrow. Below the floor the same stepped
    // profile forms the lining of the well, closed up to its rim at z = 0.
    const length=stair.length*NORM_W,width=stair.width*NORM_W,dx=length/steps;
    const rim = length*(cut-.5), lip = Math.min(height/steps*.85,height*.08);
    if (cut < 1) {
      opening = [[-length/2,-width/2],[rim,-width/2],[rim,width/2],[-length/2,width/2]]
        .map(([x,y]):PlanPoint => { const [u,v]=world(x,y,0); return [u,v]; });
      add('well-landing',[world(rim,-width/2,0),world(rim,width/2,0),world(rim,width/2,-lip),world(rim,-width/2,-lip)]);
    }
    const endHeight = descending ? -height : height, dz = endHeight / steps;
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
      if (cut < 1) profile.push(world(rim,y,0),world(rim,y,-lip),world(length/2,y,-lip));
      else profile.push(world(length / 2, y, bottom(steps - 1)));
      for (let i = steps - 1; i >= 0; i--) {
        const x = -length / 2 + i * dx, z = (i + 1) * dz;
        profile.push(world(x + dx, y, z), world(x, y, z));
      }
      add(side < 0 ? 'left-flank' : 'right-flank', side < 0 ? profile : profile.reverse());
    }
    const lastBottom = cut < 1 ? -lip : bottom(steps - 1);
    add(descending ? 'well-end' : 'upper-end', [world(length / 2, -width / 2, lastBottom), world(length / 2, width / 2, lastBottom),
      world(length / 2, width / 2, endHeight), world(length / 2, -width / 2, endHeight)]);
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
      const top = descending ? -(i+1) * height / (steps+1) : (i+1)*height/steps;
      prism(`tread-${i+1}`,ring,top - .2 * height / steps,top);
    }
    prism('centre-post',Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16)*radius*.18,Math.sin(i*Math.PI/16)*radius*.18]),
      descending ? -height : 0, descending ? height * .004 : height);
    if (descending) {
      // The 2D arrow sweeps three quarters of a turn. Keep the remaining
      // quarter as real room floor, meeting the first tread along its radius.
      // Below that thin landing the flight still needs the full circular well.
      const center: PlanPoint = [stair.x*NORM_W, stair.y*NORM_W];
      const segments = 128;
      footprint = Array.from({length:segments}, (_,i): PlanPoint => {
        const t = angle + i * Math.PI * 2 / segments;
        return [center[0]+radius*Math.cos(t), center[1]+radius*Math.sin(t)];
      });
      const start = sign > 0 ? 0 : segments / 4, end = start + segments * 3 / 4;
      opening = [center, ...[...footprint, footprint[0]].slice(start, end + 1)];
      const lip = Math.max(height * .08, height / (steps+1));
      for (const [a,b] of [[center, opening[1]], [opening[opening.length-1], center]]) {
        add('well-landing', [[...a,0], [...b,0], [...b,-lip], [...a,-lip]]);
      }
      for (let i = 0; i < footprint.length; i++) {
        const [x,y] = footprint[i], [u,v] = footprint[(i + 1) % footprint.length];
        // The covered arc ends at the underside of the landing. No edge
        // should intersect the continuous floor across that quarter.
        const rim = i >= start && i < end ? 0 : -lip;
        add('well-side', [[x,y,rim], [u,v,rim], [u,v,-height], [x,y,-height]]);
      }
      add('well-bottom', footprint.map(([x,y]) => [x,y,-height]));
    }
  }
  const result:PhysicalStairVolume = { kind: stair.kind, railing:stair.railing, faces, height, steps, ...(stair.kind==='spiral'?{helix:{cx:stair.x*NORM_W,cy:stair.y*NORM_W,radius:stair.radius*NORM_W,angle,sign:stair.direction==='clockwise'?1:-1}}:{}), footprint };
  if (descending) result.descending = true;
  if (opening) result.opening = opening;
  if (stair.kind === 'straight' && cut < 1) result.openingRatio = cut;
  physicalCache.set(geometry, { cut, height, undercut, volume: result });
  return result;
}

/** Clip visible faces at the opening and close the cut to the last visible tread. */
export function visibleStairFaces(volume: PhysicalStairVolume): readonly StairVolumeFace[] {
  if (volume.openingRatio == null || !volume.opening) return volume.faces;
  const [a, b, c] = volume.opening;
  const d = [b[0] - a[0], b[1] - a[1]], norm = Math.hypot(...d);
  const distance = (v: Vertex) => ((v[0] - b[0]) * d[0] + (v[1] - b[1]) * d[1]) / norm;
  const visible = volume.faces.flatMap(face => {
    const ds = face.vertices.map(distance);
    if (face.name.startsWith('riser-') && ds.every(t => Math.abs(t) <= 1e-7)) return [];
    if (ds.every(t => t <= 1e-7)) return [face];
    if (ds.every(t => t >= -1e-7)) return [];
    const ring: Vertex[] = [];
    for (let i = 0; i < ds.length; i++) {
      const j = (i + 1) % ds.length, v = face.vertices[i], w = face.vertices[j];
      if (ds[i] <= 0) ring.push(v);
      if ((ds[i] < 0 && ds[j] > 0) || (ds[i] > 0 && ds[j] < 0)) {
        const t = ds[i] / (ds[i] - ds[j]);
        ring.push([v[0] + (w[0] - v[0]) * t, v[1] + (w[1] - v[1]) * t, v[2] + (w[2] - v[2]) * t]);
      }
    }
    return ring.length >= 3 ? [{...face, vertices: ring}] : [];
  });
  const lip = volume.faces.find(face => face.name === 'well-landing')?.vertices[2][2] ?? 0;
  const treads = visibleStairTreadEdges(volume);
  const tread = treads[treads.length-1]?.vertices[0][2] ?? lip;
  // This is a visual section closure, not a physical wall under the floor.
  // Inward winding faces the viewer looking down the flight. Its shared
  // edge with the landing lip and tread prevents light from the void behind.
  if (tread < lip) visible.push({name:'well-section', cap:false, vertices:[
    [b[0],b[1],lip], [c[0],c[1],lip], [c[0],c[1],tread], [b[0],b[1],tread],
  ]});
  return visible;
}

export function visibleStairTreadEdges(volume: PhysicalStairVolume): StairVolumeFace[] {
  const exposed = (volume.openingRatio ?? 1) * volume.steps;
  return volume.faces.filter(face => face.cap && Number(face.name.slice(6)) <= Math.ceil(exposed - 1e-8));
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

export function stairVolume(stair:Stair,camera:IsoCamera,wallHeight = 5 * isoDisplayWallHeight()):StairVolume|null {
  const physical = physicalStairVolume(stair, wallHeight);
  if (!physical) return null;
  const previous = cache.get(physical)?.get(camera);
  if (previous) return previous;
  const { height, footprint, steps } = physical, parts: FurnitureMeshPart[] = [];
  for (const { name, vertices, cap } of visibleStairFaces(physical)) {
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
  const rim = physical.opening ?? footprint;
  const floor=camera.perspective ? rim.map(p=>unprojectIsoAffine(projectPlanPoint(p,0,camera),camera)) : rim;
  const points=physical.descending ? floor : [...floor,...footprint.map(p=>unprojectIsoAffine(projectPlanPoint(p,height,camera),camera))];
  const left=Math.min(...points.map(p=>p[0]))-1,top=Math.min(...points.map(p=>p[1]))-1;
  const lightBox=[left,top,Math.max(...points.map(p=>p[0]))-left+1,Math.max(...points.map(p=>p[1]))-top+1] as const;
  // The projected flight can extend behind the near edge of the floor.
  // Only the opening itself accepts clicks and arrival highlights.
  const result={mesh:{parts,shadow:physical.descending ? '' : path(footprint),lightBox},footprint,height,steps,
    hit:physical.descending ? path(floor) : parts.map(p=>p.top+' '+p.side).join(' ')};
  let cameras=cache.get(physical);if(!cameras){cameras=new Map();cache.set(physical,cameras);}cameras.set(camera,result);
  return result;
}
