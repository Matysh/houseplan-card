import {chromium} from 'playwright';
import fs from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const dir=resolve(process.argv[2]||'artifacts/tile-patterns');
fs.mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({...(fs.existsSync(chromium.executablePath())?{}:{channel:'chrome'}),args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:800}});
page.setDefaultTimeout(150000);
const panel=page.locator('[data-hp=paint-panel]').first();
const pattern=panel.locator('hp-settings-select:has(select[name="paint-pattern"])');
async function choose(label,variant,dimensions,layout){
  await pattern.locator('button').first().click();
  await pattern.getByRole('option',{name:label,exact:true}).click();
  await page.waitForTimeout(1400);
  const f=await page.evaluate(()=>{
    const e=window.__lab.card._editorSessions.session.editor;
    return e.currentFinish(e.target.sections[0]);
  });
  console.log(variant,f);
  assert.equal(f.variant,variant);
  assert.deepEqual(f.cell_cm,dimensions);
  assert.equal(f.layout,layout);
  assert.equal(f.joint.mm,3);
  assert.equal(f.color,'#b6d2d1');
  assert.equal(f.gloss,'gloss');
  await panel.locator('select[name="paint-layout"]').evaluate(el=>el.closest('.hp-prop-field').scrollIntoView({block:'center'}));
  await page.mouse.move(10,45);
  await page.waitForTimeout(600);
  await page.screenshot({path:resolve(dir,variant+'.png')});
}
try{
  await page.goto('http://127.0.0.1:8891/?materials=tile');
  await page.locator('ha-card[data-hp-state="ready"]').first().waitFor();
  const view3d=page.locator('[data-hp=view-3d]');
  if(await view3d.getAttribute('aria-pressed')!=='true')await view3d.click();
  await page.waitForFunction(()=>{
    const w=window.__lab.card._plan3dHost?.world, ids=new Set();
    w?.scene.traverseVisible(o=>{for(const m of [o.material].flat())if(m?.userData?.hpFinish&&m.map?.name)ids.add(m.map.name)});
    return ids.size>=6&&!w.light.reflections.dirty;
  });
  await page.waitForTimeout(1200);
  await page.screenshot({path:resolve(dir,'tile.png'),clip:{x:135,y:95,width:784,height:640}});
  console.log('Scene captured');
  await page.locator('.modetab[data-mode=paint]').click();await panel.waitFor();
  await page.evaluate(()=>window.__lab.card._editorSessions.session.editor.open({kind:'wall',edge:{kind:'wall',id:'lamp_wall_AB'},face:'right'},false));
  await pattern.waitFor();
  await choose('Квадрат','square',[30,30],'grid');
  await choose('Кабанчик','subway',[20,10],'half');
} catch(error){
  console.log((await panel.innerText({timeout:3000}).catch(()=>'' )).slice(0,600));
  await page.screenshot({path:resolve(dir,'debug.png')});throw error;
} finally{await browser.close()}
