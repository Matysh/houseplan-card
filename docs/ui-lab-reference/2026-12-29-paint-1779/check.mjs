// UI Lab only. Run against the two pinned prototype patches and the synthetic plan.
// Each check uses an isolated context. Nothing is written to Home Assistant.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const port=Number(process.argv[2]||8890);
assert.ok(Number.isInteger(port)&&port>0&&port<65536);
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[];
async function enter(phone=false){
  const page=await browser.newPage({hasTouch:phone,viewport:phone?{width:390,height:844}:{width:1376,height:935}});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+port+'/',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__lab?.card?._plan3dHost?.presentation?.world?.lights?.length>0
    &&!window.__lab.card._startupPending,null,{timeout:45000});
  assert.equal(await page.evaluate(async()=> (await (await fetch('/provenance.json')).json()).privateDataset),false);
  if(phone){
    await page.locator('[data-hp=header-actions-trigger]').tap();
    await page.getByText('Покраска',{exact:true}).filter({visible:true}).last().tap();
  }else await page.locator('[data-mode=paint]').click();
  await page.waitForFunction(()=>window.__hpPaint?.world?.targets.size>0);
  await page.locator('.p-sheet .hp-prop-sketch').waitFor({state:'visible'});
  await page.waitForTimeout(900);
  return page;
}

async function pose(page){
  return page.evaluate(()=>{
    const h=window.__hpPaint.card._plan3dHost,c=h.frame.camera;
    const {x,y,width,height}=h.canvas.getBoundingClientRect();
    return [x,y,width,height,c.matrixWorld.toArray(),c.projectionMatrix.toArray()];
  });
}

async function panel(phone){
  const page=await enter(phone),initial=await pose(page);
  const xy=await page.evaluate(()=>{
    const w=window.__hpPaint.world;
    const {x,y,width,height}=w.h.canvas.getBoundingClientRect();
    for(let i=x+30;i<x+width-30;i+=6)for(let j=y+100;j<y+height-30;j+=6){
      if(w.hit(i,j)?.id==='wall:lab_object_1963:1')return [i,j];
    }
  });
  assert.ok(xy,'Kitchen wall not visible on the synthetic Ground floor');
  if(phone)await page.touchscreen.tap(...xy);
  else await page.mouse.click(...xy);
  await page.locator('[data-material=brick]').waitFor({state:'visible'});
  assert.deepEqual(await pose(page),initial);
  // One outside loop with the doorway (8 edges) and three windows (12).
  assert.equal(await page.evaluate(()=>window.__hpPaint.world.lines.children[0].geometry.attributes.position.count),40);
  await page.locator('[data-material=brick]').click();
  if(!phone)await page.locator('.p-check input').check();
  await page.locator('.p-foot [data-do=save]').click();
  await page.locator('.p-sheet .hp-prop-sketch').waitFor({state:'visible'});
  await page.waitForTimeout(800);
  assert.deepEqual(await pose(page),initial);
  const count=await page.evaluate(()=>Object.keys(window.__hpPaint.saved()).length);
  assert.ok(count>(phone?0:1));
  await page.locator('[data-do=undo]').click();
  await page.waitForFunction(()=>!window.__hpPaint.busy&&!Object.keys(window.__hpPaint.saved()).length);
  await page.close();
  console.log('Panel, outline, save and undo OK',phone?'390 × 844':'1376 × 935');
}

async function rotation(mode){
  const page=await enter();
  // Force contrasting finishes only in this page, including columns inside a wall junction.
  await page.evaluate(async mode=>{
    const u=window.__hpPaint,c=u.card,saved={};
    const {defaults}=await import('/paint-materials.mjs');
    for(const p of u.world.parts){
      if(!['wall','top','column','end','opening'].includes(p.obj.type)||p.role==='detail')continue;
      const f=defaults(p.obj.type==='column'?'brick':p.obj.type==='wall'?'tile':'paint');
      if(p.opening)f.color='#ff3030';
      for(const id of p.storage)saved[id]=f;
    }
    const display=c._spaceDisplayForRender.bind(c);
    c._spaceDisplayForRender=()=>({...display(),lowerWalls3d:u.active?undefined:mode});
    u.saved=()=>saved;
  },mode);
  await page.locator('[data-do=exit]').click();
  await page.waitForFunction(()=>window.__hpPaint.world?.cut&&window.__hpPaint.world.finish.children.length);
  const data=await page.evaluate(async()=>{
    const u=window.__hpPaint,r={frames:0,openings:0,walls:0,invalid:0,above:0,maxDrift:0};
    const poses=new Set();
    for(let turn=0;turn<4;turn++){
      u.card._rotatePlan(1);
      const start=performance.now();
      do{
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const w=u.world,cut=w.cut;
        poses.add([...cut.walls.values()].map(s=>Math.round(s.current)).join(','));
        r.frames++;
        for(const p of w.parts){
          if(!p.current?.visible)continue;
          const g=p.current.geometry,{position,uv}=g.attributes;
          const n=Math.min(g.drawRange.count,position.count),wall=cut.openings.get(p.opening);
          const limit=wall&&(p.panel?cut.leafHeight(wall):wall.current);
          for(let j=0;j<n;j++){
            const y=position.getY(j);
            if(!Number.isFinite(y+uv.getX(j)+uv.getY(j)))r.invalid++;
            if(wall){
              r.openings++;
              if(y>limit+.001)r.above++;
            }
            if(p.face){
              const [{a,i},b,c,du,dv,x,v]=p.face.tracks[j];
              const source=Math.fround(a[i+1]*b+a[i+4]*c+a[i+7]*(1-b-c));
              r.walls++;
              r.maxDrift=Math.max(r.maxDrift,Math.abs(source-y),
                Math.abs(x+du*y-uv.getX(j)),Math.abs(v+dv*y-uv.getY(j)));
            }
          }
        }
      }while(performance.now()-start<1400);
    }
    return {...r,poses:poses.size};
  });
  console.log(mode,data);
  assert.ok(data.poses>1&&data.walls>0&&data.openings>0);
  assert.equal(data.above,0);
  assert.equal(data.invalid,0);
  assert.ok(data.maxDrift<.001);
  await page.close();
}

try{
  await panel(false);
  await panel(true);
  await rotation('facade');
  await rotation('nearest');
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();
}
