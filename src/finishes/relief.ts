import type { SurfaceFinish } from '../surface-finish';
import { finishCellDimensions } from '../surface-finish';

// Periodic value noise. All octaves wrap on the same physical repeat.
function lattice(x: number, y: number, seed: number) {
  let a = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801) ^ seed;
  a = Math.imul(a ^ a >>> 16, 0x7feb352d);
  a = Math.imul(a ^ a >>> 15, 0x846ca68b);
  return ((a ^ a >>> 16) >>> 0) / 2147483648 - 1;
}
const smooth = (a: number) => a * a * (3 - 2 * a);
const unit = (a: number) => Math.min(1, Math.max(0, a));
const frac = (a: number) => a - Math.floor(a);
function field(u: number, v: number, w: number, h = w, seed = 131) {
  const x = frac(u) * w, y = frac(v) * h;
  const i = Math.floor(x), j = Math.floor(y), k = (i+1)%w, l = (j+1)%h;
  const a = smooth(x-i), b = smooth(y-j);
  return (lattice(i,j,seed)*(1-a)+lattice(k,j,seed)*a)*(1-b)
       + (lattice(i,l,seed)*(1-a)+lattice(k,l,seed)*a)*b;
}

// The same height profile drives the bevel normal and the glaze mask.
function edge(u: number, v: number, hex: boolean, half: boolean, w: number, h: number) {
  if (hex) {
    const x = Math.abs(u - Math.round(u)), y = Math.abs(v - Math.round(v));
    return Math.max(.5-Math.max(x, .5*x+1.5*y), .5-Math.max(.5-x,.5*(.5-x)+1.5*(.5-y))) * w;
  }
  const x = frac(u*2 + (half && v >= .5 ? .5 : 0)), y = frac(v*2);
  return Math.min(w * Math.min(x,1-x), h * Math.min(y,1-y));
}

export interface Relief { normals: Uint8Array; surface: Uint8Array }
export const reliefs = new WeakMap<HTMLCanvasElement, Relief>();
export function textureDetail(ctx: CanvasRenderingContext2D, f: SurfaceFinish, size: number) {
  const frame = ctx.getImageData(0,0,size,size), color = frame.data;
  const heights = new Float32Array(size*size), surface = new Uint8Array(size*size*4);
  const normals = new Uint8Array(surface.length);
  const [w,h] = finishCellDimensions(f) ?? [30,30];
  const gap = (f.joint?.mm ?? 0) / 20;
  const hex = f.variant === 'hexagon', brick = f.material === 'brick';
  const subway = f.material === 'tile' && f.variant === 'subway';
  const bevel = subway ? Math.min(.65, Math.min(w,h)*.15) : Math.max(.16, w/size*2);
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const u=(x+.5)/size,v=(y+.5)/size,i=y*size+x,p=4*i;
    const grit=lattice(x,y,813), broad=field(u,v,5), mid=field(u,v,19);
    let z=0, shade=0, rough=.92, joint=0;
    switch (f.material) {
      case 'brick':
      case 'tile': {
        const d=edge(u,v,hex,f.layout==='half',w,h)-gap;
        const lip=gap>0 || subway ? smooth(unit(d/bevel)) : 1;
        const groutEdge=subway ? Math.min(.12,bevel) : bevel;
        joint=gap>0 ? 1-smooth(unit(d/groutEdge+.32)) : 0;
        z=lip*1.35+(brick ? .21*grit+.29*mid+.25*broad : .045*broad+.009*mid+.0008*grit);
        shade=(lip-1)*11+(brick ? grit*9+mid*14+broad*13 : mid*1.5+broad*2);
        rough=.93+.05*mid;
        break;
      }
      case 'concrete': {
        const sand=field(u,v,83), pin=unit((field(u,v,112,112,95)-.63)*4);
        const cloud=field(u,v,3)*.65+broad*.48+mid*.34+sand*.18;
        shade=cloud*18+grit*6-pin*48;
        z=cloud*.34+sand*.12+grit*.055-pin*.66;
        rough=.86+.11*pin+.08*cloud;
        break;
      }
      case 'carpet': {
        const sweep=field(u,v,11,7);
        const t=u+.007*sweep+.002*mid;
        const yarn=field(t,v,94,58), fiber=field(t+.036*Math.sin(v*2*Math.PI)+.018*sweep,v,209,71);
        const loops=Math.cos(2*Math.PI*96*t);
        shade=16*sweep+21*yarn+25*fiber+12*grit+7*loops;
        z=.48*yarn+.54*fiber+.19*loops+.19*grit;
        rough=.96+.035*yarn;
        break;
      }
      case 'stone': {
        const fine=field(u,v,64), dust=field(u,v,157);
        const a=u+.076*broad+.021*mid+.004*fine+.001*dust;
        const b=v+.082*field(u,v,4,4,773)+.024*field(u,v,12)+.006*fine;
        if (f.variant==='rough') {
          // Fractured planes separated by warped mineral seams.
          const span=field(a,b,8,7), facets=field(a,b,24,17), cracks=field(a,b,47,38);
          const cut=Math.tanh(12*span)+.52*Math.tanh(9*facets)+.25*Math.tanh(8*cracks);
          const groove=Math.exp(-Math.abs(span)*37);
          shade=18*cut+11*facets+17*fine+8*dust+grit*6-26*groove;
          z=1.36*cut+1.65*span+.58*facets+.37*fine+.11*dust+.052*grit-.74*groove;
          rough=.86+.08*facets+.05*groove;
        } else {
          const vein=Math.abs(field(a,b,3,2,312)+.18*field(a,b,7,5)+.028*fine);
          const hair=Math.abs(field(a,b,7,5,331)+.03*dust);
          const line=Math.exp(-vein*56)*.78+.38*Math.exp(-vein*12)
            +Math.exp(-hair*90)*unit(1.05-vein*2.7)*.68;
          shade=9*broad+6*mid+4*fine+2*dust-line*(52+24*mid)+2*grit;
          z=.004*fine+.012*broad-.018*line;
          rough=.86+.11*line+.05*mid;
        }
        break;
      }
      case 'metal': {
        const brush=field(u,v,7,310)+.56*field(u,v,28,187);
        shade=brush*18+grit*3;
        z=brush*.052;
        rough=.83+.11*brush;
        break;
      }
      case 'wood': {
        // Follow the grain drawn in local plank coordinates, including parquet.
        const relief=(color[p]+color[p+1]+color[p+2])/765;
        z=relief*2.1+.018*grit; rough=.99-.18*relief+.035*mid;
        break;
      }
      default: {
        const strength=f.material==='plaster' ? (f.variant==='fine'?.09:.27):.018;
        const fleck=field(u,v,87)+.55*grit;
        z=strength*(fleck+mid); shade=strength*(fleck*42+mid*32+broad*24);
      }
    }
    heights[i]=z;
    for(let k=0;k<3;k++) color[p+k]+=shade;
    surface[p]=255*unit(joint); surface[p+1]=255*unit(rough);
    surface[p+2]=0;surface[p+3]=255;
  }
  ctx.putImageData(frame,0,0);
  if(size<128) return;
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const i=y*size+x,p=i*4;
    const dx=heights[y*size+(x+size-1)%size]-heights[y*size+(x+1)%size];
    const dy=heights[((y+1)%size)*size+x]-heights[((y+size-1)%size)*size+x];
    const scale=127/Math.sqrt(1+dx*dx+dy*dy);
    normals[p]=128+scale*dx; normals[p+1]=128+scale*dy; normals[p+2]=128+scale; normals[p+3]=255;
  }
  reliefs.set(ctx.canvas,{normals,surface});
}
