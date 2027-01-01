import type { SurfaceFinish } from '../surface-finish';
import { finishCellDimensions } from '../surface-finish';

const unit = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (value: number) => value * value * (3 - 2 * value);
const frac = (value: number) => value - Math.floor(value);

// The same height profile drives the bevel normal and the glaze mask.
function edge(u: number, v: number, hex: boolean, half: boolean, w: number, h: number) {
  if (hex) {
    const x = Math.abs(u - Math.round(u)), y = Math.abs(v - Math.round(v));
    return Math.max(.5-Math.max(x, .5*x+1.5*y), .5-Math.max(.5-x,.5*(.5-x)+1.5*(.5-y))) * w;
  }
  const x = frac(u*2 + (half && v >= .5 ? .5 : 0)), y = frac(v*2);
  return Math.min(w * Math.min(x,1-x), h * Math.min(y,1-y));
}

export interface Relief {
  normals: Uint8Array;
  surface: Uint8Array;
  /** The scan is already composed into these pixels. */
  scanned: boolean;
}
export const reliefs = new WeakMap<HTMLCanvasElement, Relief>();

// Colors of one finish share its relief. Canvases own it; this index does not.
const shared = new Map<string, WeakRef<Relief>>();
function reliefKey(f: SurfaceFinish, size: number): string {
  return JSON.stringify([f.material, f.variant, f.layout, f.joint?.mm, finishCellDimensions(f), size]);
}

/** Reuse the relief of the same finish in another color, or fill a new one. */
export function reliefFor(canvas: HTMLCanvasElement, f: SurfaceFinish, size: number, fill: (relief: Relief) => void): Relief {
  const key = reliefKey(f, size);
  let relief = shared.get(key)?.deref();
  if (!relief) {
    relief = { normals: new Uint8Array(size * size * 4), surface: new Uint8Array(size * size * 4), scanned: false };
    fill(relief);
    for (const [old, reference] of shared) if (!reference.deref()) shared.delete(old);
    shared.set(key, new WeakRef(relief));
  }
  reliefs.set(canvas, relief);
  return relief;
}

export function textureDetail(ctx: CanvasRenderingContext2D, f: SurfaceFinish, size: number) {
  reliefFor(ctx.canvas, f, size, relief => fillJoints(relief, f, size));
  shadeJoints(ctx, f, size);
}

function jointProfile(f: SurfaceFinish, size: number) {
  const [w,h] = finishCellDimensions(f) ?? [30,30];
  const gap = (f.joint?.mm ?? 0) / 20;
  const hex = f.variant === 'hexagon';
  const subway = f.variant === 'subway';
  const bevel = subway ? Math.min(.65, Math.min(w, h) * .15) : Math.max(.16, w / size * 2);
  const groutEdge = subway ? Math.min(.12, bevel) : bevel;
  return (x: number, y: number) => {
    const distance = edge((x + .5) / size, (y + .5) / size, hex, f.layout === 'half', w, h) - gap;
    return {
      lip: gap > 0 || subway ? smooth(unit(distance / bevel)) : 1,
      joint: gap > 0 ? 1 - smooth(unit(distance / groutEdge + .32)) : 0,
    };
  };
}

function shadeJoints(ctx: CanvasRenderingContext2D, f: SurfaceFinish, size: number): void {
  const frame = ctx.getImageData(0,0,size,size), color = frame.data;
  const profile = jointProfile(f, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const pixel = 4 * (y * size + x), { lip } = profile(x, y);
    for (let channel = 0; channel < 3; channel++) color[pixel + channel] += (lip - 1) * 11;
  }
  ctx.putImageData(frame,0,0);
}

function fillJoints({ normals, surface }: Relief, f: SurfaceFinish, size: number): void {
  const heights = new Float32Array(size*size);
  const profile = jointProfile(f, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = y * size + x, pixel = 4 * index, { lip, joint } = profile(x, y);
    heights[index] = lip * 1.35;
    surface[pixel] = 255 * joint;
    surface[pixel + 1] = 237;
    surface[pixel + 3] = 255;
  }

  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const i=y*size+x,p=i*4;
    const dx=heights[y*size+(x+size-1)%size]-heights[y*size+(x+1)%size];
    const dy=heights[((y+1)%size)*size+x]-heights[((y+size-1)%size)*size+x];
    const scale=127/Math.sqrt(1+dx*dx+dy*dy);
    normals[p]=128+scale*dx; normals[p+1]=128+scale*dy; normals[p+2]=128+scale; normals[p+3]=255;
  }
}
