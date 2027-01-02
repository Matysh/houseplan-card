import { Box3, PerspectiveCamera, Vector3, WebGLCoordinateSystem, type Camera } from 'three';
import type { ViewRect } from './iso-projection';

/** Camera navigation state. Never serialized into the plan or preset zoom. */
export interface FreeCameraState {
  position: number[]; focus: number[]; yaw: number; elevation: number;
  lens: number[]; aspect: number; minimum: number;
  wallCutElevation?: number;
}
export interface Plan3dNavigation {
  pose?: FreeCameraState;
  settled?: (pose?: FreeCameraState) => void;
}

/** Reserve depth precision for the visible scene. A centimetre near plane is
 * useful inside a room, but loses thin surfaces when the eye is above a house. */
export function freeCameraClipRange(camera:Camera,bounds:Box3,cm:number,focusDistance=Infinity,underlay?:Box3): {near:number;far:number} | undefined {
  if(bounds.isEmpty())return;
  const point=new Vector3();let closest=Infinity,farthest=-Infinity;
  for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])
    for(const z of [bounds.min.z,bounds.max.z]) {
      const depth=-point.set(x,y,z).applyMatrix4(camera.matrixWorldInverse).z;
      closest=Math.min(closest,depth);farthest=Math.max(farthest,depth);
    }
  if(!Number.isFinite(closest+farthest))return;
  // Keep the near cut inside both the clear approach to the architecture and
  // the current optical focus budget. Inside the scene retain the 1 cm cut.
  const near=Math.max(cm,Math.min(closest*.5,focusDistance/16));
  // A ground shadow reaches past the house. It may only push the far plane away:
  // a nearer near plane would cost the walls their depth precision.
  if(underlay)for(const x of [underlay.min.x,underlay.max.x])for(const z of [underlay.min.z,underlay.max.z])
    farthest=Math.max(farthest,-point.set(x,underlay.min.y,z).applyMatrix4(camera.matrixWorldInverse).z);
  return {near,far:Math.max(near*2,farthest+cm*50)};
}

export class Plan3dFreeCamera {
  readonly camera = new PerspectiveCamera();
  private readonly focus = new Vector3();
  private yaw = 0;
  private elevation = 0;
  private wallCutElevation = 0;
  private lens: number[] = [];
  private aspect = 1;
  private minimum = 0;
  private clipBounds?: Box3;
  private underlay?: Box3;

  constructor(seed: Camera, private readonly cm: number, private readonly bounds: ViewRect,
    aspect: number, pose?: FreeCameraState) {
    this.camera.position.copy(seed.position);
    const forward = seed.getWorldDirection(new Vector3());
    const distance = Math.max(cm * 25, forward.y < -.0001 ? -seed.position.y / forward.y : Math.hypot(bounds.w,bounds.h));
    this.focus.copy(seed.position).addScaledVector(forward,distance);
    this.yaw = Math.atan2(-forward.x,-forward.z);
    this.elevation = Math.asin(Math.max(0,Math.min(1,-forward.y)));
    this.minimum = Math.min(cm * 120,Math.max(cm,seed.position.y));
    this.wallCutElevation = this.elevation;
    this.lens = Array.from(seed.projectionMatrix.elements);
    this.aspect = aspect;
    if (pose) {
      this.camera.position.fromArray(pose.position); this.focus.fromArray(pose.focus);
      this.yaw=pose.yaw; this.elevation=pose.elevation; this.lens=pose.lens; this.aspect=pose.aspect; this.minimum=pose.minimum;
      this.wallCutElevation = pose.wallCutElevation ?? pose.elevation;
    }
    this.update(aspect);
  }

  state(): FreeCameraState {
    return { position:this.camera.position.toArray(),focus:this.focus.toArray(),yaw:this.yaw,elevation:this.elevation,
      lens:this.lens,aspect:this.aspect,minimum:this.minimum,
      ...(this.wallCutElevation !== this.elevation && { wallCutElevation: this.wallCutElevation }) };
  }

  /** Dolly and pinch may level the optical camera near the floor. Keep the
   * selected inclination for the wall cut until the user turns the camera. */
  wallCutDirection(target: Vector3): Vector3 {
    const horizontal = Math.cos(this.wallCutElevation);
    return target.set(-Math.sin(this.yaw) * horizontal, -Math.sin(this.wallCutElevation), -Math.cos(this.yaw) * horizontal);
  }

  get azimuth(): number { return (this.yaw * 180/Math.PI + 360) % 360; }
  get altitude(): number { return this.elevation * 180/Math.PI; }

  /** Blend the physical pose and off-axis lens, so the last animated frame
   * projects exactly like the restored preset (including its saved crop). */
  interpolate(from: FreeCameraState, to: FreeCameraState, progress: number, aspect: number): void {
    const t=Math.max(0,Math.min(1,progress));
    const mix=(a:number,b:number)=>a+(b-a)*t;
    this.camera.position.fromArray(from.position).lerp(new Vector3().fromArray(to.position),t);
    const turn=Math.atan2(Math.sin(to.yaw-from.yaw),Math.cos(to.yaw-from.yaw));
    this.yaw=from.yaw+turn*t;
    this.elevation=mix(from.elevation,to.elevation);
    this.wallCutElevation = mix(from.wallCutElevation ?? from.elevation, to.wallCutElevation ?? to.elevation);
    const distance=(pose:FreeCameraState)=>new Vector3().fromArray(pose.position).distanceTo(new Vector3().fromArray(pose.focus));
    const radius=mix(distance(from),distance(to));
    this.focus.set(this.camera.position.x-Math.sin(this.yaw)*Math.cos(this.elevation)*radius,
      this.camera.position.y-Math.sin(this.elevation)*radius,
      this.camera.position.z-Math.cos(this.yaw)*Math.cos(this.elevation)*radius);
    this.lens=from.lens.map((value,index)=>mix(value,to.lens[index]));
    this.lens[0]=mix(from.lens[0]*from.aspect/aspect,to.lens[0]*to.aspect/aspect);
    this.aspect=aspect;
    this.minimum=mix(from.minimum,to.minimum);
  }

  /** Move towards a goal that navigation has changed. Focus, distance and
   * angles all cover the same share, so an orbit stays on its arc and a zoom
   * stays on the ray of the pointer. Returns what is left, in pixels. */
  approach(goal: Plan3dFreeCamera, share: number, height: number): number {
    const last = share >= 1;
    const mix = (from: number, to: number) => last ? to : from + (to - from) * share;
    const distance = mix(this.camera.position.distanceTo(this.focus), goal.camera.position.distanceTo(goal.focus));
    this.yaw = mix(this.yaw, goal.yaw);
    this.elevation = mix(this.elevation, goal.elevation);
    this.wallCutElevation = mix(this.wallCutElevation, goal.wallCutElevation);
    this.minimum = mix(this.minimum, goal.minimum);
    this.lens = goal.lens; this.aspect = goal.aspect;
    const { position } = this.camera;
    if (last) {
      this.focus.copy(goal.focus); position.copy(goal.camera.position);
      return 0;
    }
    this.focus.lerp(goal.focus, share);
    const flat = Math.cos(this.elevation) * distance;
    position.set(this.focus.x + Math.sin(this.yaw) * flat, this.focus.y + Math.sin(this.elevation) * distance,
      this.focus.z + Math.cos(this.yaw) * flat);
    const turn = Math.abs(goal.yaw - this.yaw) + Math.abs(goal.elevation - this.elevation);
    return height * this.lens[5] / 2 * (turn + position.distanceTo(goal.camera.position) / Math.max(this.cm * 25, distance));
  }

  orbit(dx: number, dy: number, width: number, height: number): void {
    const radius=this.camera.position.distanceTo(this.focus);
    const yaw = this.yaw - dx / Math.max(1, width) * Math.PI * 2;
    const elevation = Math.max(0, Math.min(Math.PI / 2, this.elevation + dy / Math.max(1, height) * Math.PI));
    if (yaw !== this.yaw || elevation !== this.elevation) this.wallCutElevation = elevation;
    this.yaw = yaw;
    this.elevation = elevation;
    const horizontal=Math.cos(this.elevation)*radius;
    this.camera.position.set(this.focus.x+Math.sin(this.yaw)*horizontal,
      this.focus.y+Math.sin(this.elevation)*radius,this.focus.z+Math.cos(this.yaw)*horizontal);
    if(this.camera.position.y<this.minimum) {
      this.focus.y+=this.minimum-this.camera.position.y; this.camera.position.y=this.minimum;
    }
    this.minimum=Math.min(this.cm*120,Math.max(this.minimum,this.camera.position.y));
  }

  pan(dx: number,dy: number,width:number,height:number): void {
    const distance=this.camera.position.distanceTo(this.focus),m=this.camera.projectionMatrix.elements;
    const right=new Vector3(1,0,0).applyQuaternion(this.camera.quaternion);
    const up=new Vector3(0,1,0).applyQuaternion(this.camera.quaternion);
    const delta=right.multiplyScalar(-2*distance*dx/Math.max(1,width)/m[0])
      .addScaledVector(up,2*distance*dy/Math.max(1,height)/m[5]);
    delta.y=Math.max(delta.y,this.minimum-this.camera.position.y);
    this.camera.position.add(delta);this.focus.add(delta);
    this.minimum=Math.min(this.cm*120,Math.max(this.minimum,this.camera.position.y));
  }

  dolly(amount:number,x:number,y:number): void {
    if (!Number.isFinite(amount) || !amount) return;
    this.moveAlongRay(x,y,amount,{wheel:true});
  }

  pinch(scale:number,x:number,y:number): void {
    if (!(scale > 0) || !Number.isFinite(scale) || scale === 1) return;
    // A 15% spread is roughly one wheel tick only for walking and levelling
    // at eye height. At overview distances use the actual perspective ratio.
    this.moveAlongRay(x,y,Math.log(scale)/.15,{ scale });
  }

  private moveAlongRay(x:number,y:number,amount:number,move:{wheel:true}|{scale:number}): void {
    const camera=this.camera,p=camera.position;
    const forward=camera.getWorldDirection(new Vector3()),distance=p.distanceTo(this.focus);
    const ray=new Vector3(x*2-1,1-y*2,.5).unproject(camera).sub(p).normalize();
    // Scale is inversely proportional to depth. Correct for an off-centre
    // ray so the point between the fingers stays put and ratios compose.
    let step:number;
    if ('wheel' in move) {
      // Follow the floor point under the pointer. The camera's saved orbit
      // pivot may be above the floor, especially after panning.
      const rise = Math.max(0,p.y-this.minimum);
      const walking = 25*this.cm*amount;
      const t = Math.min(1,rise/(140*this.cm));
      const blend = t*t*(3-2*t);
      const depth = distance/Math.max(.1,ray.dot(forward));
      const down = Math.min(1,Math.max(0,(-ray.y-.12)/.18));
      const anchor = depth + down*down*(3-2*down)*(p.y/Math.max(.12,-ray.y)-depth);
      const ratio = Math.pow(1.13, -Math.max(-12,Math.min(12,amount)));
      const proportional = anchor*(1-ratio);
      const walkingMix = Math.min(1,Math.max(0,(rise-60*this.cm)/(80*this.cm)));
      const weight = down*blend + (1-down)*walkingMix;
      step = weight*proportional + (1-weight)*walking;
      // Zooming out must also leave the walking plane directly under a
      // top-down camera. Limit runaway scroll well beyond the overview.
      if (step < 0) step = Math.max(step,-Math.max(0,Math.hypot(this.bounds.w,this.bounds.h)*100-distance));
    } else step = Math.sign(amount)*Math.max(25*this.cm*Math.abs(amount),
      distance*Math.abs(1-1/move.scale)/ray.dot(forward));
    const delta=ray.multiplyScalar(step);
    delta.y=Math.max(delta.y,this.minimum-p.y);
    p.add(delta);
    const longitudinal=delta.dot(forward);
    this.focus.add(delta.clone().addScaledVector(forward,-longitudinal));
    // Keep an optical focus ahead even after walking through its old position.
    this.focus.copy(p).addScaledVector(forward,Math.max(25*this.cm,distance-longitudinal));
    if(p.y<=this.minimum+1e-6 && step>0 && this.elevation<Math.PI/2-.001) {
      this.elevation=Math.max(0,this.elevation-Math.min(.12,Math.abs(amount)*.035));
      const d=p.distanceTo(this.focus);
      this.focus.set(p.x-Math.sin(this.yaw)*Math.cos(this.elevation)*d,
        p.y-Math.sin(this.elevation)*d,p.z-Math.cos(this.yaw)*Math.cos(this.elevation)*d);
    }
    this.minimum=Math.min(this.cm*120,Math.max(this.minimum,p.y));
  }

  fit(bounds: ViewRect,wallHeight:number,preserveAngle=false,aspect=this.aspect,
    viewport: ViewRect = { x: 0, y: 0, w: 1, h: 1 }): void {
    const fitElevation = 40 * Math.PI / 180;
    if (!preserveAngle && this.elevation < fitElevation) {
      this.elevation = this.wallCutElevation = fitElevation;
    }
    // At a horizontal viewing angle the focus must be at eye height. Keep
    // the current yaw/elevation, including exactly overhead and level views.
    const focusHeight=preserveAngle?Math.max(wallHeight*.5,this.minimum):wallHeight*.5;
    this.focus.set(bounds.x+bounds.w/2,focusHeight,bounds.y+bounds.h/2);
    // Fit centres the content while keeping the current focal length.
    const centerX = 2 * viewport.x + viewport.w - 1, centerY = 1 - 2 * viewport.y - viewport.h;
    this.lens=[...this.lens];this.lens[8]=-centerX;this.lens[9]=-centerY;
    const corners=[bounds.x,bounds.x+bounds.w].flatMap(x=>[bounds.y,bounds.y+bounds.h]
      .flatMap(z=>[0,wallHeight].map(y=>new Vector3(x,y,z))));
    const place=(distance:number)=>{
      this.camera.position.set(this.focus.x+Math.sin(this.yaw)*Math.cos(this.elevation)*distance,
        this.focus.y+Math.sin(this.elevation)*distance,this.focus.z+Math.cos(this.yaw)*Math.cos(this.elevation)*distance);
      this.update(aspect);
      // Framing bounds can contain empty margin outside the much tighter
      // geometry clip range. Test what the lens frames, not that empty
      // space satisfies the renderer's near/far depth cut.
      return corners.every(p=>{
        const view=p.clone().applyMatrix4(this.camera.matrixWorldInverse);
        if(view.z>=-this.cm)return false;
        const v=view.applyMatrix4(this.camera.projectionMatrix);
        return Math.abs(v.x-centerX)<=.88*viewport.w&&Math.abs(v.y-centerY)<=.88*viewport.h;
      });
    };
    let low=Math.max(this.cm,(this.minimum-this.focus.y)/Math.max(1e-8,Math.sin(this.elevation)));
    let high=Math.max(low*2,Math.hypot(bounds.w,bounds.h));
    for(let i=0;i<20&&!place(high);i++)high*=2;
    for(let i=0;i<32;i++){const middle=(low+high)/2;if(place(middle))high=middle;else low=middle;}
    place(high);
  }

  update(aspect:number,clipBounds?:Box3,underlay?:Box3): PerspectiveCamera {
    const camera=this.camera;
    if(clipBounds){this.clipBounds=clipBounds;this.underlay=underlay;}
    // Explicit up vector remains stable at the pole, including its azimuth.
    camera.up.set(-Math.sin(this.yaw)*Math.sin(this.elevation),Math.cos(this.elevation),-Math.cos(this.yaw)*Math.sin(this.elevation));
    camera.lookAt(this.focus);camera.updateMatrixWorld(true);
    const distance=camera.position.distanceTo(this.focus);
    const clip=this.clipBounds&&freeCameraClipRange(camera,this.clipBounds,this.cm,distance,this.underlay);
    const near=clip?.near??this.cm;
    const far=clip?.far??Math.max(near*100,distance*4+Math.hypot(this.bounds.w,this.bounds.h)*4);
    camera.near=near;camera.far=far;
    const m=this.lens,e0=m[0]*this.aspect/aspect,e5=m[5];
    const left=near*(m[8]-1)/e0,right=near*(m[8]+1)/e0;
    const bottom=near*(m[9]-1)/e5,top=near*(m[9]+1)/e5;
    camera.projectionMatrix.makePerspective(left,right,top,bottom,near,far,WebGLCoordinateSystem);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    return camera;
  }
}
