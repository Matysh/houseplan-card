import {chromium} from 'playwright';
import fs from 'node:fs';
import {resolve} from 'node:path';
const src=resolve('demo/ui-lab/pbr'), out=resolve('artifacts/pbr-512-encoded');
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'});
const page=await browser.newPage();
const stats=[];
try{
 for(const name of fs.readdirSync(src).filter(n=>n.endsWith('.jpg')).sort()){
   const original=fs.readFileSync(resolve(src,name));
   const quality=/-(Color|Diffuse)/.test(name) ? 0.80 : 0.90;
   const data=await page.evaluate(async({src,quality})=>{
     const image=new Image();image.src='data:image/jpeg;base64,'+src;await image.decode();
     const canvas=document.createElement('canvas');canvas.width=canvas.height=512;
     const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingQuality='high';
     ctx.drawImage(image,0,0,512,512);
     const url=canvas.toDataURL('image/webp',quality);
     if(!url.startsWith('data:image/webp;'))throw Error('WebP unavailable');
     const check=new Image();check.src=url;await check.decode();
     if(check.naturalWidth!==512||check.naturalHeight!==512)throw Error('wrong size');
     return url.split(',')[1];
   },{src:original.toString('base64'),quality});
   const bytes=Buffer.from(data,'base64');
   const target=name.replace('.jpg','.webp');
   fs.writeFileSync(resolve(out,target),bytes);
   stats.push([target,original.length,bytes.length,quality]);
 }
 fs.writeFileSync(resolve(out,'sizes.csv'),'file,original,encoded,quality\n'+stats.map(r=>r.join(',')).join('\n')+'\n');
 console.log(stats.length,stats.reduce((s,r)=>s+r[1],0),stats.reduce((s,r)=>s+r[2],0));
}finally{await browser.close()}
