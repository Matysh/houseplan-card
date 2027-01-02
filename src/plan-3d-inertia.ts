export interface OrbitSample { x:number; y:number; at:number }
export interface OrbitVelocity { x:number; y:number }

/** Positions are viewport-normalized angles; timestamps come from input, not
 * render completion. A held pointer or a slow adjustment does not launch. */
export function orbitReleaseVelocity(samples:readonly OrbitSample[],at:number):OrbitVelocity|undefined {
  const last=samples[samples.length-1];
  if(!last||at-last.at>120||at<last.at)return;
  const recent=samples.filter(sample=>last.at-sample.at<=120);
  const first=recent.length>=2?recent[0]:samples[samples.length-2];
  if(!first||last.at-first.at>250)return;
  const elapsed=Math.max(16,at-first.at)/1000;
  const x=(last.x-first.x)/elapsed,y=(last.y-first.y)/elapsed;
  const speed=Math.hypot(x,y);
  if(!Number.isFinite(speed)||speed<.45)return;
  const limit=Math.min(1,6/speed);
  return {x:x*limit,y:y*limit};
}

/** Time constants in seconds, chosen by the owner on the stand (#2165). The
 * camera covers 63% of the way to its goal in one of them; `coast` is how long
 * a flick keeps turning the goal. */
export interface Plan3dGlide { orbit:number; pan:number; pinch:number; dolly:number; coast:number }
export const PLAN_3D_GLIDE:Readonly<Plan3dGlide>={orbit:.09,pan:.08,pinch:.035,dolly:.14,coast:.35};

/** Share of the remaining way covered in this time, however it is divided
 * into frames. */
export function glideShare(seconds:number,constant:number):number {
  return constant>0 ? 1-Math.exp(-Math.max(0,seconds)/constant) : 1;
}

/** Exact exponential displacement is independent of the display frame rate. */
export function orbitCoastStep(velocity:OrbitVelocity,seconds:number,constant=PLAN_3D_GLIDE.coast) {
  if(!(constant>0))return {x:0,y:0,velocity:{x:0,y:0}};
  const decay=Math.exp(-Math.max(0,seconds)/constant),distance=constant*(1-decay);
  return {x:velocity.x*distance,y:velocity.y*distance,
    velocity:{x:velocity.x*decay,y:velocity.y*decay}};
}
