// Run from the repository root with the UI Lab Playwright dependency.
import {chromium} from 'playwright';
import fs from 'node:fs';
import {resolve} from 'node:path';
import {deflateRawSync} from 'node:zlib';
const dir=resolve('demo/ui-lab/pbr'), out=resolve(process.argv[2]||'artifacts/pbr-size');
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'});
const page=await browser.newPage(); page.on('console',m=>console.log(m.text()));
const fields=['file','original','deflate','width','height','jpeg90','webp90','webp80','webp512','hybrid','normal_deg_90','normal_deg_80'];
const csv=[fields.join(',')];
console.log(browser.version());
try{
for(const file of fs.readdirSync(dir).filter(n=>n.endsWith('.jpg')).sort()){
 const src=fs.readFileSync(resolve(dir,file));
 const result=await page.evaluate(async({data,file})=>{
  const image=new Image();image.src='data:image/jpeg;base64,'+data;await image.decode();
  const w=image.naturalWidth,h=image.naturalHeight;if(w!==1024||h!==1024)console.log(file,w,h);
  const c=document.createElement('canvas'),ctx=c.getContext('2d',{willReadFrequently:true});
  const normal=/-(nor_gl|NormalGL)/.test(file);
  const sizes=[],angles=[];
  for(const [size,format,quality] of [[1024,'jpeg',.9],[1024,'webp',.9],[1024,'webp',.8],[512,'webp',.9]]){
   c.width=Math.round(w*size/1024);c.height=Math.round(h*size/1024);ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,c.width,c.height);
   const mime='image/'+format;
   const blob=await new Promise(r=>c.toBlob(r,mime,quality));
   if(blob?.type!==mime)throw Error('Codec not available');
   sizes.push(blob.size);
   if(normal&&size===1024&&format==='webp'){
     const a=ctx.getImageData(0,0,c.width,c.height).data;
     const decoded=await createImageBitmap(blob);ctx.drawImage(decoded,0,0);decoded.close();
     const b=ctx.getImageData(0,0,c.width,c.height).data;
     let total=0;
     for(let i=0;i<a.length;i+=4){
       let dot=0,aa=0,bb=0;
       for(let ch=0;ch<3;ch++){
         const x=a[i+ch]-127.5,y=b[i+ch]-127.5;
         dot+=x*y;aa+=x*x;bb+=y*y;
       }
       total+=Math.acos(Math.max(-1,Math.min(1,dot/Math.sqrt(aa*bb))));
     }
     angles.push((180*total/Math.PI/(c.width*c.height)).toFixed(3));
   }
  }
  const hybrid=normal?sizes[1]:/-(Color|Diffuse)/.test(file)?sizes[2]:sizes[3];
  return [w,h,...sizes,hybrid,...(normal?angles:['',''])];
 },{data:src.toString('base64'),file});
 csv.push([file,src.length,deflateRawSync(src).length,...result].join(','));
 fs.writeFileSync(resolve(out,'maps.csv'),csv.join('\n')+'\n');
}
}finally{await browser.close()}
console.log(csv.length-1,'maps');
