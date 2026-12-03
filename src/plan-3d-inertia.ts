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

/** Exact exponential displacement is independent of the display frame rate. */
export function orbitCoastStep(velocity:OrbitVelocity,seconds:number) {
  const decay=Math.exp(-Math.max(0,seconds)/.5),distance=.5*(1-decay);
  return {x:velocity.x*distance,y:velocity.y*distance,
    velocity:{x:velocity.x*decay,y:velocity.y*decay}};
}
