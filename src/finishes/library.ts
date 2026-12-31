import { layBrick } from './brick';
import type { SurfaceFinish } from '../surface-finish';
import { reliefs } from './relief';

// UI Lab only. Use ?textures=procedural for an A/B comparison with the same plan.
const scans = typeof document !== 'undefined' && !!document.getElementById('lab-launcher')
  && new URLSearchParams(location.search).get('textures') !== 'procedural';
// The original scans remain available for side-by-side comparisons.
const scanSide = scans && new URLSearchParams(location.search).get('textures') === '1k' ? 1024 : 512;

interface Sample {
  file: string;
  cm: number;
  contrast: number;
  bump: number;
}
const library: Record<string,Sample> = {
  marble: {file:'Marble012',cm:240,contrast:1.35,bump:.38},
  rough: {file:'rock_face_03',cm:200,contrast:1.12,bump:.85},
  concrete: {file:'concrete_wall_009',cm:181,contrast:1.42,bump:1.1},
  carpet: {file:'Carpet016',cm:120,contrast:1.55,bump:.95},
  fine: {file:'white_plaster_02',cm:100,contrast:.85,bump:.72},
  decorative: {file:'grey_plaster_03',cm:100,contrast:1,bump:.95},
  board: {file:'wood_floor',cm:170,contrast:1.12,bump:.82},
  herringbone: {file:'herringbone_parquet',cm:340,contrast:1.15,bump:.9},
  laminate: {file:'laminate_floor_03',cm:195,contrast:1.1,bump:.6},
  metal: {file:'Metal009',cm:75,contrast:1.25,bump:.65},
  tile: {file:'interior_tiles',cm:0,contrast:1.08,bump:.47},
  standard: {file:'red_brick_03',cm:1,contrast:1,bump:1},
  facing: {file:'Bricks051',cm:1,contrast:1,bump:1},
  handmade: {file:'large_red_bricks',cm:1,contrast:1,bump:1},
  aged: {file:'brick_wall_005',cm:1,contrast:1,bump:1},
  smoked: {file:'dark_brick_wall',cm:1,contrast:1,bump:1},
  plain: {file:'Wallpaper001A',cm:65,contrast:1.8,bump:1.1},
  stripe: {file:'Fabric071',cm:84,contrast:.48,bump:.38},
  pattern: {file:'quatrefoil_jacquard_fabric',cm:180,contrast:.9,bump:.64},
  linen: {file:'rough_linen',cm:72,contrast:1.4,bump:.65},
};
export function sampleFor(f: SurfaceFinish) {
  if(!scans) return;
  const name=f.material==='brick' ? f.variant??'standard' : f.material==='wallpaper' ? f.variant??'plain'
    : f.material==='wood'||f.material==='stone'||f.material==='plaster' ? f.variant : f.material;
  return name && Object.hasOwnProperty.call(library,name) ? library[name] : undefined;
}
export function textureSize(f: SurfaceFinish) {
  return sampleFor(f)?.cm ? scanSide : 512;
}

// Decoding is shared across swatches, floors and walls. Only active 3D surfaces request data maps.
const decoded=new Map<string,Promise<HTMLImageElement>>();
function channel(id:string,n:number) {
  const part=(/^[A-Z]/.test(id) ? ['Color','NormalGL','Roughness','Displacement'] : ['Diffuse','nor_gl','Rough','Displacement','AO'])[n];
  const url=scanSide===512 ? '/pbr512/'+id+'-'+part+'.webp' : '/pbr/'+id+'-'+part+'.jpg';
  let job=decoded.get(url);
  if(!job) {
    const image=new Image();
    image.src=url;
    job=image.decode().then(()=>image);
    decoded.set(url,job);
  }
  return job;
}

function read(image: HTMLImageElement, size:number, rotate:boolean) {
  const tmp=document.createElement('canvas');
  tmp.width=tmp.height=size;
  const ctx=tmp.getContext('2d',{willReadFrequently:true})!;
  if(rotate) {ctx.translate(0,size);ctx.rotate(-Math.PI/2);}
  ctx.drawImage(image,0,0,size,size);
  const bytes=ctx.getImageData(0,0,size,size).data;
  tmp.width=tmp.height=1;
  return bytes;
}
export const pendingScans = new WeakMap<HTMLCanvasElement,Promise<void>>();
export const scanIds = new WeakMap<HTMLCanvasElement,string>();

export function applySample(ctx: CanvasRenderingContext2D, finish:SurfaceFinish, sample:Sample) {
  const canvas=ctx.canvas, side=canvas.width, preview=side<128;
  const layout=finish.material==='tile'||finish.material==='brick';
  const hex=finish.variant==='hexagon', ceramic=finish.material==='tile';
  const rotate=finish.variant==='board'||finish.variant==='stripe';
  let detail=reliefs.get(canvas);
  if(!preview&&!detail) {
    const normals=new Uint8Array(side*side*4), surface=new Uint8Array(normals.length);
    new Uint32Array(normals.buffer).fill(0xffff8080);
    new Uint32Array(surface.buffer).fill(0xff00ff00);
    detail={normals,surface};
    reliefs.set(canvas,detail);
  }
  const brick=finish.material==='brick', jacquard=finish.variant==='pattern';
  const channels=preview?[0]:[0,1,2];
  if(brick&&!preview)channels.push(...(sample.file==='Bricks051'?[3]:[3,4]));
  if(jacquard)channels.push(3);
  const task=Promise.all(channels.map(n=>channel(sample.file,n))).then(images=>{
    if(brick){
      layBrick(ctx,finish,sample.file,images.map(image=>read(image,scanSide,false)),detail);
      scanIds.set(canvas,sample.file);
      return;
    }
    const size=ceramic ? (preview?256:scanSide) : side;
    const maps=images.map(image=>read(image,size,rotate));
    const [base,normals,rough]=maps;
    const motif=jacquard?maps[maps.length-1]:undefined;
    const pixels=ctx.getImageData(0,0,side,side), color=pixels.data;
    const mean=[0,0,0];
    let avgRough=0;
    for(let i=0;i<base.length;i+=16){
      mean[0]+=base[i];mean[1]+=base[i+1];mean[2]+=base[i+2];
      if(rough)avgRough+=rough[i];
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
      if(!mask||!vector)continue;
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
    scanIds.set(canvas,sample.file);
  }).catch(error=>{console.warn('UI Lab: material scan unavailable',sample.file,error);});
  pendingScans.set(canvas,task);
}
