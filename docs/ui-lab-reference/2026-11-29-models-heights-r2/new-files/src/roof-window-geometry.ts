import { difference, intersection } from 'polyclip-ts';
type Point = [number, number];
export interface RoofWindow {
  id: string; room_id: string; x: number; y: number; width: number; height: number; angle: number;
  appearance: 'glass' | 'outline'; light: boolean;
}
const ring = (points: number[][]): Point[] => points.map(p => [p[0], p[1]]);
export const roofCorners = (w: RoofWindow): Point[] => {
  const a=w.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
    w.x*1000+u*w.width*500*c-v*w.height*500*s,
    w.y*1000+u*w.width*500*s+v*w.height*500*c,
  ]);
};
export function roofFits(w: RoofWindow, floor: number[][], bodies: number[][][]=[]): boolean {
  if (floor.length<3 || ![w.x,w.y,w.width,w.height,w.angle].every(Number.isFinite) || w.width<=0 || w.height<=0) return false;
  try {
    const corners=roofCorners(w);
    if (difference([corners],[ring(floor)]).length) return false;
    return !bodies.some(body=>intersection([corners],[ring(body)]).length);
  } catch {return false;}
}
