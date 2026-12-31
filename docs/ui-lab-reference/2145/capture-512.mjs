import {chromium} from 'playwright';
import fs from 'node:fs';
import {resolve} from 'node:path';
const dir=resolve('artifacts/pbr-512-test');
fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({...(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
try {
for(const [scene,expected] of [['brick',5],['1',8],['wallpaper',4]])for(const res of ['512','1k']){
const page=await browser.newPage({viewport:{width:1440,height:900}});
page.setDefaultTimeout(180000);
const maps=new Set();
page.on('response',r=>{if(r.url().includes('/pbr')){if(!r.ok())console.error('failed',r.url());else maps.add(r.url().split('/').slice(-2).join('/'))}});
page.on('pageerror',err=>console.error(err.message.slice(0,200)));
await page.goto('http://127.0.0.1:8891/?materials='+scene+(res==='512'?'':'&textures=1k'));
await page.locator('ha-card[data-hp-state="ready"]').first().waitFor();
const view3d=page.locator('[data-hp=view-3d]');
if(await view3d.getAttribute('aria-pressed')!=='true')await view3d.click();
await page.waitForFunction(count=>{
 const world=window.__lab.card._plan3dHost?.world, ids=new Set();
 world?.scene.traverseVisible(o=>{for(const m of [o.material].flat())if(m?.userData?.hpFinish&&m.map?.name)ids.add(m.map.name)});
 return ids.size>=count&&!world.light.reflections.dirty;
},expected);
await page.waitForTimeout(1000);
const sizes=await page.evaluate(()=>{
 const world=window.__lab.card._plan3dHost.world, widths=new Set();
 world.scene.traverseVisible(o=>{for(const m of [o.material].flat())if(m?.userData?.hpFinish&&m.map?.name)widths.add([m.map,m.normalMap,m.roughnessMap].map(t=>t?.image?.width).join('/'))});
 return [...widths];
});
if(res==='512' && (sizes.length!==1||sizes[0]!=='512/512/512'))throw Error('Unexpected texture resolution '+sizes);
if(!maps.size || [...maps].some(n=>!n.startsWith(res==='512'?'pbr512/':'pbr/')))throw Error('Unexpected texture source');
console.log(scene,res,sizes,maps.size,[...maps].reduce((s,n)=>s+fs.statSync(resolve('demo/ui-lab',n)).size,0));
await page.screenshot({path:resolve(dir,scene+'-'+res+'.png'),clip:{x:120,y:100,width:1020,height:695}});
const [x,y]=scene==='1'?[470,494]:[600,234];
await page.mouse.move(x,y);
for (let i=0;i<4;i++){await page.mouse.wheel(0,-260);await page.waitForTimeout(120)}
await page.mouse.move(50,90);
await page.waitForTimeout(1200);
await page.screenshot({path:resolve(dir,scene+'-'+res+'-zoom.png'),clip:{x:150,y:102,width:890,height:620}});
await page.close();
}
}finally{await browser.close()}
