import { Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Matrix4, Mesh, Vector3,
  type Camera, type MeshBasicMaterial } from 'three';
import { markPlan3dInk } from './plan-3d-motion-layers';

type Body = Mesh<BufferGeometry, MeshBasicMaterial[]>;
export type MarkerBatchBody = { body: Body; shape: string; moving?: true };
type Part = { body: Body; source: BufferAttribute; uv?: BufferAttribute; paint: MeshBasicMaterial;
  first: number; count: number };
type UploadedPart = Part & { start: number; color: string };
type Draw = { mesh: Mesh<BufferGeometry, MeshBasicMaterial>; parts: UploadedPart[]; colors: BufferAttribute };
type Coincident = { body: Body; mostOffset: number };

const FACE_LIMIT = 24;
const VERTEX_LIMIT = 220_000;
const SOURCE_LIMIT = 512;

/** Only identical, opaque prisms with a strict hardware depth bias may be
 * reordered when they occupy the same space. Two different contacting
 * surfaces have no such guarantee, even if their ranks happen to differ. */
function classifyBodyDepth(rows: readonly MarkerBatchBody[]) {
  const members = rows.map(({ body, shape, moving }) => {
    body.updateWorldMatrix(true, false);
    if (!body.geometry.boundingBox) body.geometry.computeBoundingBox();
    const box = body.geometry.boundingBox!.clone().applyMatrix4(body.matrixWorld);
    // Cover small gaps in the scale of the prism and rounding at distant
    // world coordinates, not only an absolute epsilon near the origin.
    const relative = (box.max.y - box.min.y) / 1024;
    for (const axis of ['x','y','z'] as const) {
      const magnitude = Math.max(Math.abs(box.min[axis]), Math.abs(box.max[axis]));
      const margin = Math.max(relative, magnitude * 2 ** -21);
      box.min[axis] -= margin;
      box.max[axis] += margin;
    }
    return { body, shape, box, moving, paint: body.material[0] };
  });
  const blocked = new Set<Body>(), shared = new Map<Body,number>();
  // The robot changes X/Z between full submissions. Keep its entire height
  // band on the ordered path: no layout rescan and no stale contact policy
  // when the robot passes another device or its dock.
  const mobile = members.filter(member => member.moving);
  const stationary = members.filter(member => {
    if (member.moving || mobile.some(({box}) => box.min.y <= member.box.max.y && box.max.y >= member.box.min.y))
      blocked.add(member.body);
    return !member.moving;
  });
  for (let i=0;i<stationary.length;i++) for (let j=i+1;j<stationary.length;j++) {
    const a=stationary[i], b=stationary[j];
    if (!a.box.intersectsBox(b.box)) continue;
    const unitsA=a.paint.polygonOffsetUnits, unitsB=b.paint.polygonOffsetUnits;
    if (!a.paint.transparent && !b.paint.transparent && unitsA !== unitsB &&
        a.shape === b.shape && a.body.matrixWorld.equals(b.body.matrixWorld)) {
      const offset=Math.max(Math.abs(unitsA),Math.abs(unitsB));
      shared.set(a.body,Math.max(offset,shared.get(a.body) ?? 0));
      shared.set(b.body,Math.max(offset,shared.get(b.body) ?? 0));
    } else {
      blocked.add(a.body);
      blocked.add(b.body);
    }
  }
  return { blocked, coincident:[...shared].filter(([body]) => !blocked.has(body)).map(([body,mostOffset]) => ({body,mostOffset})) };
}

function signature({ body, moving }: MarkerBatchBody): unknown[] {
  const {x,y,z} = body.position;
  return [body, moving, y, moving ? 0 : x, moving ? 0 : z, body.renderOrder, body.geometry.getAttribute('uv'),
    ...body.material.flatMap(p => [p.transparent, p.map, p.polygonOffset, p.polygonOffsetUnits])];
}

/** Own only the colour-pass substitutes. Original marker objects keep
 * their geometry, renderOrder and visibility for picking and Zigbee. */
export class Plan3dMarkerBatches {
  readonly group = new Group();
  private original = new Map<Body,number>();
  private keys: unknown[] = [];
  private draws = new Map<string,Draw>();
  private coincident: Coincident[] = [];
  private readonly viewCenter = new Vector3();

  present(rows: readonly MarkerBatchBody[]): void {
    // A very large plan has a cheap ordinary-path escape before contact analysis.
    if (rows.length > SOURCE_LIMIT) { this.clear(); return; }
    const count=rows.reduce((n,{body}) => n+body.geometry.getAttribute('position').count,0);
    if (count > VERTEX_LIMIT) { this.clear(); return; }
    const keys=rows.flatMap(signature);
    if (keys.length===this.keys.length && keys.every((key,i)=>this.keys[i]===key)) {
      for (const draw of this.draws.values()) this.updateColors(draw);
      return;
    }
    this.keys=keys;
    if (rows.length === 0) { this.clear(); return; }
    const { blocked,coincident }=classifyBodyDepth(rows);
    const byStyle=new Map<string,Part[]>(), claimed=new Set<Body>();
    for (const {body} of rows) {
      if (blocked.has(body) || body.material.some(p=>p.transparent)) continue;
      const source=body.geometry.getAttribute('position') as BufferAttribute;
      const uv=body.geometry.getAttribute('uv') as BufferAttribute | undefined;
      // Marker prisms have only these two consecutive, non-indexed ranges.
      if (body.geometry.groups.length !== 2 || body.geometry.index) continue;
      const parts=body.geometry.groups.flatMap(({start,count,materialIndex}) => {
        const paint=body.material[materialIndex!];
        return paint.map && !uv ? [] : [{body,source,uv:paint.map ? uv : undefined,paint,first:start,count}];
      });
      if (parts.length !== 2) continue;
      claimed.add(body);
      for (const part of parts) {
        const p=part.paint, key=[p.map?.id ?? 'solid',p.depthFunc,p.depthWrite,p.depthTest,p.side,
          p.polygonOffset,p.polygonOffsetFactor,p.polygonOffsetUnits].join('/');
        const list=byStyle.get(key) ?? [];
        list.push(part);
        byStyle.set(key,list);
      }
    }
    this.coincident=coincident.filter(({body})=>claimed.has(body));
    const previous=this.draws;
    this.draws=new Map();
    for (const [style,list] of byStyle) for(let start=0;start<list.length;start+=FACE_LIMIT) {
      const key=style+':'+start, parts=list.slice(start,start+FACE_LIMIT);
      const old=previous.get(key);
      if (old && parts.length===old.parts.length && parts.every((p,i)=>{
        const o=old.parts[i];
        return p.body===o.body && p.source===o.source && p.uv===o.uv && p.first===o.first && p.count===o.count;
      })) {
        previous.delete(key);
        this.updateColors(old);
        old.mesh.renderOrder=Math.min(...parts.map(p=>p.body.renderOrder));
        this.draws.set(key,old);
      } else {
        this.draws.set(key,this.addDraw(parts));
      }
    }
    for (const draw of previous.values()) this.retire(draw);
    for (const [body,mask] of this.original) if (!claimed.has(body)) {
      body.layers.mask=mask;
      this.original.delete(body);
    }
    for (const body of claimed) if (!this.original.has(body)) this.original.set(body,body.layers.mask);
  }

  prepare(camera: Camera): void {
    const clipped=this.coincident.some(({body,mostOffset})=>{
      if (camera.reversedDepth) return true;
      const geometry=body.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const {center,radius}=geometry.boundingSphere!;
      this.viewCenter.copy(center).applyMatrix4(body.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const z=this.viewCenter.z+radius, p=camera.projectionMatrix.elements;
      const depth=(z:number)=>(1+(p[10]*z+p[14])/(p[11]*z+p[15]))/2;
      if (this.viewCenter.z-radius < 0 && depth(this.viewCenter.z-radius) < 0) return false;
      // The originals preserve stable submission if offset could clamp at
      // the near plane, even with a 16-bit depth buffer.
      const d=depth(z);
      return z>=0 || !Number.isFinite(d) || d <= (mostOffset+2)/65535;
    });
    this.group.visible=!clipped;
    for (const [body,mask] of this.original) body.layers.mask=clipped ? mask : 0;
  }

  private addDraw(parts: readonly Part[]): Draw {
    const count=parts.reduce((sum,p)=>sum+p.count,0);
    const position=new Float32Array(count*3), slots=new Float32Array(count);
    const paint=new Float32Array(count*3), uv=parts[0].uv ? new Float32Array(count*2) : undefined;
    let offset=0;
    const uploaded=parts.map((p,slot)=>{
      const start=offset, end=p.first+p.count;
      position.set((p.source.array as Float32Array).subarray(p.first*3,end*3),start*3);
      if (uv && p.uv) uv.set((p.uv.array as Float32Array).subarray(p.first*2,end*2),start*2);
      slots.fill(slot,start,start+p.count);
      offset+=p.count;
      return {...p,start,color:''};
    });
    const colors=new BufferAttribute(paint,3).setUsage(DynamicDrawUsage);
    const geometry=new BufferGeometry()
      .setAttribute('position',new BufferAttribute(position,3))
      .setAttribute('hpMarkerSlot',new BufferAttribute(slots,1))
      .setAttribute('hpMarkerPaint',colors);
    if (uv) geometry.setAttribute('uv',new BufferAttribute(uv,2));
    const material=parts[0].paint.clone();
    const matrices=new Float32Array(parts.length*16), matrix=new Matrix4();
    material.onBeforeCompile=shader=>{
      shader.uniforms.hpMarkerModelView={value:matrices};
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\nattribute float hpMarkerSlot; uniform mat4 hpMarkerModelView['+FACE_LIMIT+']; attribute vec3 hpMarkerPaint; flat varying vec3 vHpMarkerPaint;')
        .replace('#include <project_vertex>',
          'vec4 mvPosition=hpMarkerModelView[int(hpMarkerSlot)]*vec4(transformed,1.0); gl_Position=projectionMatrix*mvPosition; vHpMarkerPaint=hpMarkerPaint;');
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>','#include <common>\nflat varying vec3 vHpMarkerPaint;')
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );','vec4 diffuseColor = vec4( vHpMarkerPaint, opacity );');
    };
    material.customProgramCacheKey=()=> 'houseplan-marker-batch';
    const mesh=new Mesh(geometry,material);
    mesh.renderOrder=Math.min(...parts.map(p=>p.body.renderOrder));
    mesh.frustumCulled=false;
    mesh.userData.plan3dPick={occludes:false};
    mesh.userData.plan3dDerivedPaint=true;
    markPlan3dInk(mesh);
    mesh.onBeforeRender=(_renderer,_scene,camera)=>{
      for (let slot=0;slot<parts.length;slot++)
        matrix.multiplyMatrices(camera.matrixWorldInverse,parts[slot].body.matrixWorld).toArray(matrices,slot*16);
    };
    const draw={mesh,parts:uploaded,colors};
    this.updateColors(draw);
    this.group.add(mesh);
    return draw;
  }

  private updateColors(draw: Draw): void {
    for (const part of draw.parts) {
      const {r,g,b}=part.paint.color, key=[r,g,b].join('/');
      if (key===part.color) continue;
      part.color=key;
      for(let i=part.start;i<part.start+part.count;i++) draw.colors.setXYZ(i,r,g,b);
      draw.colors.addUpdateRange(part.start*3,part.count*3);
      draw.colors.needsUpdate=true;
    }
  }

  private retire({mesh}:Draw): void {
    this.group.remove(mesh);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }

  clear(): void {
    for (const [body,mask] of this.original) body.layers.mask=mask;
    this.original.clear();
    for (const draw of this.draws.values()) this.retire(draw);
    this.draws.clear();
    this.keys=[];
    this.coincident=[];
  }
}
