import type { SurfaceFinish } from '../surface-finish';
import type { Relief } from './relief';
import faces from './brick-faces.json';

// One brick size, independent of the mortar thickness and the source scan.
export const brickCm: [number, number] = [25, 6.5];
const columns = 5, rows = 16;
export function brickPeriod(f: SurfaceFinish): [number, number] {
  const joint = (f.joint?.mm ?? 9) / 10;
  return [(brickCm[0] + joint) * columns, (brickCm[1] + joint) * rows];
}
const clamp = (x:number) => Math.min(1,Math.max(0,x));
const colorOf = (color:string) => {
  const value = Number.parseInt(color.slice(1),16);
  return [value>>16,(value>>8)&255,value&255];
};

// Each rectangle is one scanned stretcher, identified between valleys in the
// displacement map. Coordinates wrap at the edges of the original 1K capture.
export function layBrick(ctx:CanvasRenderingContext2D, finish:SurfaceFinish, id:string,
  images:Uint8ClampedArray[], detail?:Relief) {
  const boxes=faces[id as keyof typeof faces];
  const [base,normal,rough,height,occlusion]=images;
  const n=ctx.canvas.width;
  const frame=ctx.createImageData(n,n), out=frame.data;
  const body=colorOf(finish.color??'#ad5641'), mortar=colorOf(finish.joint?.color??'#d8cabc');
  const gap=(finish.joint?.mm??9)/10, w=brickCm[0]+gap, h=brickCm[1]+gap;
  const roughness=finish.variant==='facing'?.18:finish.variant==='aged'?1.25:finish.variant==='handmade'?1:.72;
  const shadeRange=finish.variant==='facing'?8:finish.variant==='aged'?28:16;
  const mean=[0,0,0];
  // Face coordinates refer to the 1K master, including boxes crossing the repeat.
  const side=Math.sqrt(base.length/4), scale=side/1024;
  const index=(v:number)=>Math.floor(v*scale)&(side-1);
  const at=(x:number,y:number)=>4*(index(y)*side+index(x));
  for (const [x,y,a,b] of boxes) {
    for(let i=1;i<=5;i++) for(let j=1;j<=3;j++){
      const p=at(x+a*i/6,y+b*j/4);
      for(let k=0;k<3;k++)mean[k]+=base[p+k]/(boxes.length*15);
    }
  }
  const elevation=new Float32Array(n*n);
  const xCount=detail?columns:2,yCount=detail?rows:6;
  const aa=Math.max(.045,h*yCount/n*.58);
  for(let y=0;y<n;y++){
    const v=(y+.5)*yCount/n, row=Math.floor(v), fy=v-row;
    for(let x=0;x<n;x++){
      const u=(x+.5)*xCount/n+(row&1)*.5, col=Math.floor(u)%xCount, fx=u-Math.floor(u);
      const cell=row*xCount+col, seed=((cell+1)*2654435761)>>>0;
      const [x0,y0,bw,bh]=boxes[(cell*23+row*7+Math.floor(row/3)*11)%boxes.length];
      const px=clamp(.5+(fx-.5)*w/brickCm[0]),py=clamp(.5+(fy-.5)*h/brickCm[1]);
      const sx=x0+bw*(.066+.868*px),sy=y0+bh*(.142+.716*py);
      const p=at(sx,sy);
      const rand=((Math.imul(x+11,374761393)^Math.imul(y+17,668265263))>>>8)/16777216-.5;
      const ao=occlusion?occlusion[p]/255:1;
      const relief=height?height[p]/255:.55;
      const chipping=roughness*((1-ao)*.55+.18*(.52-relief)+.068*rand);
      const dx=Math.abs((fx-.5)*w)-brickCm[0]*.5,dy=Math.abs((fy-.5)*h)-brickCm[1]*.5;
      const radius=.07+.38*roughness;
      const corner=Math.sqrt(Math.max(0,dx+radius)**2+Math.max(0,dy+radius)**2);
      const d=gap===0?2:radius-corner-Math.min(0,Math.max(dx,dy)+radius)-chipping;
      const m=clamp(.5+d/(2*aa)), lip=clamp((d+.09)/(.26+roughness*.23));
      const face=m*m*(3-2*m);
      const i=y*n+x, q=4*i;
      elevation[i]=(.2*face+.8*lip)*(.66+roughness*.34+.32*relief)+.08*rand*(1-face);
      const level=((seed>>>16)/65535-.5)*shadeRange*2;
      const occluded=(.68+.32*ao)*(.83+.17*lip);
      const mortarShade=.78+.12*clamp(-d/.32)+.09*rand;
      for(let k=0;k<3;k++){
        const color=body[k]+(base[p+k]-mean[k])*(.67+roughness*.26)+level;
        out[q+k]=color*occluded*face+mortar[k]*mortarShade*(1-face);
      }
      out[q+3]=255;
      if(!detail)continue;
      const {normals,surface}=detail;
      const bump=face*Math.min(1,.74+.32*roughness);
      normals[q]=128+(normal[p]-128)*bump;
      normals[q+1]=128+(normal[p+1]-128)*bump;
      normals[q+2]=255;normals[q+3]=255;
      surface[q]=255*(1-face);
      surface[q+1]=247*(1-face)+(156+.37*rough[p])*face;
      surface[q+3]=255;
    }
  }
  ctx.putImageData(frame,0,0);
  if(!detail)return;
  // Compose the scanned tangent normals with the joint profile in centimetres.
  const vec=detail.normals;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=4*(y*n+x);
    const dx=(vec[i]-128)/127+(elevation[y*n+(x+n-1)%n]-elevation[y*n+(x+1)%n])*.36*n/(w*columns);
    const dy=(vec[i+1]-128)/127+(elevation[((y+1)%n)*n+x]-elevation[((y+n-1)%n)*n+x])*.36*n/(h*rows);
    const factor=127/Math.sqrt(1+dx*dx+dy*dy);
    vec[i]=128+factor*dx;vec[i+1]=128+factor*dy;vec[i+2]=128+factor;
  }
}
