// UI Lab only. Run from repository root with the local demo server running on port 8891.
import {chromium} from 'playwright';
import fs from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve(process.argv[2]||'artifacts/pbr-comparison');
fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({...(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultTimeout(120000);
page.on('pageerror',err=>console.error(err.message.slice(0,200)));
const pause=ms=>page.waitForTimeout(ms);
const panel=page.locator('[data-hp=paint-panel]').first();
// Optional preview. Only intercept /pbr/ in this isolated Playwright page.
const encoder=await browser.newPage();
const encoded=new Map();
async function encode(name,width){
 const data=fs.readFileSync(resolve('demo/ui-lab/pbr',name)).toString('base64');
 const base64=await encoder.evaluate(async({data,name,width})=>{
   const image=new Image();image.src='data:image/jpeg;base64,'+data;await image.decode();
   const color=/-(Color|Diffuse)/.test(name), normal=/-(nor_gl|NormalGL)/.test(name);
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
   canvas.width=width||(color||normal?1024:512);
   canvas.height=Math.round(image.naturalHeight*canvas.width/image.naturalWidth);
   ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const blob=await new Promise(r=>canvas.toBlob(r,'image/webp',color?.8:.9));
   if(blob?.type!=='image/webp')throw Error('WebP unavailable');
   return await new Promise(resolve=>{const rd=new FileReader();rd.onload=()=>resolve(rd.result.split(',')[1]);rd.readAsDataURL(blob)});
 },{data,name,width});
 return Buffer.from(base64,'base64');
}
await page.route('**/pbr/*.jpg',async route=>{
 const name=route.request().url().split('/').pop();
 if(!encoded.has(name))encoded.set(name,encode(name));
 await route.fulfill({contentType:'image/webp',body:await encoded.get(name)});
});
const seen=new Set(),stats={};
page.on('response',r=>{if(r.url().includes('/pbr/')&&r.ok())seen.add(r.url().split('/').pop())});
function log(label){
  const files=[...seen].sort();
  stats[label]={count:files.length,bytes:files.reduce((s,n)=>s+fs.statSync(resolve('demo/ui-lab/pbr',n)).size,0),files};
  console.log(label,files.length,stats[label].bytes);
  fs.writeFileSync(resolve(dir,'original-sources.json'),JSON.stringify(stats,null,2));
}
async function inspect(label){
  await page.waitForFunction(()=>getComputedStyle(window.__lab.card.shadowRoot.querySelector('[data-hp=paint-panel] > .hp-prop-scroll > .hp-prop-group:first-child')).paddingTop==='8px');
  await pause(900);
  console.log(label,await panel.evaluate(p=>{
    const scroller=p.querySelector('.hp-prop-scroll'), head=p.querySelector('header');
    return [getComputedStyle(scroller.firstElementChild).paddingTop,scroller.firstElementChild.getBoundingClientRect().top-head.getBoundingClientRect().bottom];
  }));
  await panel.screenshot({path:resolve(dir,label+'.png')});
  log(label);
}
try{
 for(const [scene,expected] of [['brick',5],['wallpaper',4],['1',8]]){
  seen.clear();
  await page.goto('http://127.0.0.1:8891/?textures=1k&materials='+scene);
  await page.locator('ha-card[data-hp-state="ready"]').first().waitFor();
  const view3d=page.locator('[data-hp=view-3d]');
  if(await view3d.getAttribute('aria-pressed')!=='true')await view3d.click();
  await page.waitForFunction(count=>{
    const world=window.__lab.card._plan3dHost?.world, ids=new Set();
    world?.scene.traverseVisible(o=>{for(const m of [o.material].flat())if(m?.userData?.hpFinish&&m.map?.name)ids.add(m.map.name)});
    return ids.size>=count&&!world.light.reflections.dirty;
  },expected);
  await pause(1600);
  log(scene);
  await page.screenshot({path:resolve(dir,scene+'.png'),clip:{x:120,y:100,width:1020,height:695}});
  if(scene==='brick'){
    await page.locator('.modetab[data-mode=paint]').click();await panel.waitFor();
    await inspect('empty');
    await page.evaluate(()=>window.__lab.card._editorSessions.session.editor.open({kind:'wall',edge:{kind:'wall',id:'lamp_wall_AB'},face:'left'},false));
    await inspect('selected');
    const extra=stats.selected.files.filter(n=>!stats.empty.files.includes(n));
    const thumbs=[];
    for(const n of extra) thumbs.push([n,(await encode(n,96)).length]);
    console.log('96px WebP q80',thumbs.reduce((total,t)=>total+t[1],0));
    fs.writeFileSync(resolve(dir,'thumbs.json'),JSON.stringify(thumbs,null,2));
  }
 }
}finally{await browser.close()}
