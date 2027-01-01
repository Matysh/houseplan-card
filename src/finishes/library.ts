import { layBrick } from './brick';
import type { SurfaceFinish } from '../surface-finish';
import { reliefFor, reliefs } from './relief';

import { finishMedia, finishPreviewOrder } from './media';
import { sampleFor, type FinishSample } from './samples';

const scanSide = 512;

export function textureSize(f: SurfaceFinish) {
  return sampleFor(f)?.cm ? scanSide : 512;
}

// A finish never triggers a network request outside the installed bundle.
const loading = new Map<string, Promise<HTMLImageElement>>();
const decoded = new Map<string, HTMLImageElement>();
const maximumDecoded = 24;
function load(document: Document, file: string): Promise<HTMLImageElement> {
  const cached = decoded.get(file);
  if (cached) {
    decoded.delete(file);
    decoded.set(file, cached);
    return Promise.resolve(cached);
  }
  const inFlight = loading.get(file);
  if (inFlight) return inFlight;
  const url = finishMedia(file);
  if (!url) return Promise.reject(new Error('Missing installed finish asset ' + file));
  const image = document.createElement('img');
  image.src = url;
  const job = image.decode().then(() => {
    decoded.set(file, image);
    if (decoded.size > maximumDecoded) decoded.delete(decoded.keys().next().value!);
    return image;
  }).finally(() => loading.delete(file));
  loading.set(file, job);
  return job;
}

function channel(document: Document, id: string, index: number) {
  const parts = /^[A-Z]/.test(id) ? ['Color', 'NormalGL', 'Roughness', 'Displacement']
    : ['Diffuse', 'nor_gl', 'Rough', 'Displacement', 'AO'];
  return load(document, id + '-' + parts[index] + '.webp');
}

function read(image: HTMLImageElement, size: number, rotate: boolean, previewIndex?: number) {
  const canvas = image.ownerDocument.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  if (rotate) {
    ctx.translate(0, size);
    ctx.rotate(-Math.PI / 2);
  }
  if (previewIndex === undefined) ctx.drawImage(image, 0, 0, size, size);
  else ctx.drawImage(image, (previewIndex % 5) * 64, Math.floor(previewIndex / 5) * 64, 64, 64, 0, 0, size, size);
  const bytes = ctx.getImageData(0, 0, size, size).data;
  canvas.width = canvas.height = 1;
  return bytes;
}
export const pendingScans = new WeakMap<HTMLCanvasElement,Promise<void>>();
export const scanIds = new WeakMap<HTMLCanvasElement,string>();

export function applySample(ctx: CanvasRenderingContext2D, finish:SurfaceFinish, sample: FinishSample) {
  const canvas=ctx.canvas, side=canvas.width, preview=side<128;
  const layout=finish.material==='tile'||finish.material==='brick';
  const hex=finish.variant==='hexagon', ceramic=finish.material==='tile';
  const rotate=finish.variant==='board'||finish.variant==='stripe';
  let detail=reliefs.get(canvas);
  if(!preview&&!detail) detail=reliefFor(canvas,finish,side,({normals,surface})=>{
    new Uint32Array(normals.buffer).fill(0xffff8080);
    new Uint32Array(surface.buffer).fill(0xff00ff00);
  });
  const brick=finish.material==='brick', jacquard=finish.variant==='pattern';
  const channels=[0,1,2];
  if(brick&&!preview)channels.push(...(sample.file==='Bricks051'?[3]:[3,4]));
  if(jacquard && !preview)channels.push(3);
  const document = canvas.ownerDocument;
  const previewIndex = preview ? finishPreviewOrder.indexOf(sample.file) : undefined;
  const sources = preview ? [load(document, 'previews.webp')]
    : channels.map(index => channel(document, sample.file, index));
  const task=Promise.all(sources).then(images=>{
    if (previewIndex === -1) return;
    if(brick){
      layBrick(ctx,finish,sample.file,images.map(image=>read(image, preview ? 64 : scanSide, false, previewIndex)),detail);
      if(detail)detail.scanned=true;
      scanIds.set(canvas,sample.file);
      return;
    }
    const size=ceramic ? (preview ? 64 : scanSide) : side;
    // Another color of this finish may have composed the shared relief already.
    const compose=!preview&&!!detail&&!detail.scanned;
    const maps=images.map((image,index)=>!compose&&(index===1||index===2)
      ? new Uint8ClampedArray(0) : read(image,size,rotate,previewIndex));
    const [base,normals,rough]=maps;
    const motif=jacquard && !preview ? maps[maps.length-1] : undefined;
    const pixels=ctx.getImageData(0,0,side,side), color=pixels.data;
    const mean=[0,0,0];
    let avgRough=0;
    for(let i=0;i<base.length;i+=16){
      mean[0]+=base[i];mean[1]+=base[i+1];mean[2]+=base[i+2];
      if(compose)avgRough+=rough[i];
    }
    for(let c=0;c<3;c++)mean[c]/=base.length/16;
    avgRough/=base.length/16;
    const tint=parseInt((finish.color??'#d0d0d0').slice(1),16);
    const rgb=[tint>>16,(tint>>8)&255,tint&255];
    const mask=detail?.surface, vector=detail?.normals;
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const i=4*(y*side+x);
      let at=i;
      if(ceramic){
        // Interior Tiles is a diagonal 3x3 lattice. Sample only the glazed interiors.
        // HousePlan still owns the bevels, grout width, tint, offset and bond.
        const u=(x+.5)/side,v=(y+.5)/side;
        let a=u*2+(v>=.5&&finish.layout==='half'?.5:0),b=v*2;
        let col=Math.floor(a),row=Math.floor(b);
        a-=col+.5;b-=row+.5;
        if(hex){
          const dx=u-Math.round(u),dy=v-Math.round(v);
          const center=Math.abs(dx)+3*Math.abs(dy)>1;
          a=center?u-.5:dx;
          b=(center?v-.5:dy)*Math.sqrt(3);
          col=center?1:0;row=0;
        }
        const radius=hex?.19:.293;
        const sx=(1+col+row)/6+radius*(a-b)*.5;
        const sy=(2+col-row)/6+radius*(a+b)*.5;
        at=4*(Math.floor(sy*size)*size+Math.floor(sx*size));
      }
      const joint=layout && mask ? mask[i]/255 : 0;
      const weight=1-joint;
      const weave=motif?(motif[at]-126)*.52:0;
      for(let c=0;c<3;c++){
        const change=(base[at+c]-mean[c])*sample.contrast+weave;
        const value=layout ? color[i+c] : rgb[c];
        color[i+c]=value+weight*change*(.55+.45*Math.min(1,value/120));
      }
      if (!compose || !mask || !vector) continue;
      let nx=normals[at]-127.5,ny=normals[at+1]-127.5;
      if(rotate) [nx,ny]=[-ny,nx];
      if(ceramic) [nx,ny]=[(nx-ny)*Math.SQRT1_2,(nx+ny)*Math.SQRT1_2];
      const nz=Math.max(24,normals[at+2]-127.5);
      const prior=layout?Math.max(20,vector[i+2]-128):1;
      const dx=nx/nz*sample.bump*weight+(layout?(vector[i]-128)/prior:0);
      const dy=ny/nz*sample.bump*weight+(layout?(vector[i+1]-128)/prior:0);
      const length=127/Math.sqrt(1+dx*dx+dy*dy);
      vector[i]=128+dx*length;vector[i+1]=128+dy*length;vector[i+2]=128+length;
      // Preserve contrast in measured microsurface roughness while keeping all three user presets distinct.
      mask[i+1]=Math.min(255,Math.max(150,222+(rough[at]-avgRough)*.92));
    }
    ctx.putImageData(pixels,0,0);
    if(compose)detail!.scanned=true;
    scanIds.set(canvas,sample.file);
  }).catch(() => { /* Keep the base color and any tile or mortar layout. */ });
  pendingScans.set(canvas,task);
}
