// Unsaved form edits lock mutations, not the editor camera.
import assert from 'node:assert/strict';
import { launch, finish } from './serve.mjs';
import { currentGraphFixture } from '../test/helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';
import { waitForUiKitPaint } from './helpers/ui-kit-paint.mjs';

const {page,browser}=await launch({width:1550,height:840},1,[],{reducedMotion:'reduce',hasTouch:true});
page.setDefaultTimeout(4500);
try {
  const {config,layout}=await currentCoordinateFixture({config:{
    model_version:10, settings:{}, markers:[
      {id:'lamp', binding:'virtual', name:'Lamp', display:'static_icon', space:'edt'},
    ], spaces:[{id:'edt',title:'Editors',cell_cm:5,view_box:[0,0,1,.8],
      rooms:[], wall_segments:[], partitions:[{id:'wall',a:[.1,.2],b:[.45,.2],cm:15}],
      decor:[{id:'box', kind:'rect', x:.15,y:.4,w:.15,h:.13,fill:true,fill_color:'#abc',color:'#374',width_cm:2}],
    }],
  },layout:{lamp:{s:'edt',x:.38,y:.41}}});
  await page.addStyleTag({content:'#host{width:100%;padding:0;margin:0}'});
  await page.evaluate(async ({config,layout})=>{
    const t=window.__hpTest;
    await t.setServerConfig(config); await t.setLayout(layout); await t.switchSpace('edt');
  },{config:currentGraphFixture(config),layout});
  const card=page.locator('houseplan-card');
  const panel=card.locator('.hp-properties');
  const settle=()=>page.evaluate(()=>window.__hpTest.settled());
  const state=()=>page.evaluate(async()=>{
    const c=window.__card, props=c._editorRuntime.properties;
    await c.updateComplete;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const matrix=c.renderRoot.querySelector('[data-hp="stage"]').getScreenCTM();
    return {x:matrix.e,y:matrix.f,pointers:c._pointers.size,blocked:props.fields.blocked,
      snapshot:JSON.stringify([props.identity,props.fields.draft?.raw,c._serverCfg,c._layout,c._geometryHistory.size])};
  });
  const cdp=await page.context().newCDPSession(page);
  const errors=[];
  for(const [mode,kind,id,key,value] of [
    ['decor','rect','box','w','155'],['plan','partition','wall','cm','20'],['devices','device','lamp','size','120'],
  ]) {
    await page.evaluate(async ([mode,kind,id])=>{
      const c=window.__card;
      await window.__hpTest.setMode(mode);
      if(mode==='plan') await window.__hpTest.setTool('select');
      if(mode==='decor') c._editorRuntime._activateDecorTool('select');
      c._fitAll();
      const p=c._editorRuntime.properties;
      if(mode==='devices') p.selectDevice(c._devices.find(d=>d.id===id));
      else p.select(kind,id);
    },[mode,kind,id]);
    await waitForUiKitPaint(page); await settle();
    const field=panel.locator('[data-property="'+key+'"] input');
    await field.fill(value); await settle();
    const rect=await card.locator('.stage').boundingBox();
    const x=Math.round(rect.x+.68*rect.width),y=Math.round(rect.y+.60*rect.height);
    await page.mouse.move(x,y);
    const before=await state();
    await page.mouse.down();
    await page.mouse.move(x+74,y-33,{steps:6});
    const held=await state();
    await page.mouse.up(); await settle();
    const after=await state();
    console.log(mode, 'delta', Math.round(after.x-before.x),Math.round(after.y-before.y),'blocked',after.blocked);
    for(const sample of [held,after]) {
      if(Math.abs(sample.x-before.x-74)>1||Math.abs(sample.y-before.y+33)>1||sample.blocked) errors.push(mode);
      assert.equal(sample.snapshot,before.snapshot,mode+' keeps the selection, geometry and draft');
    }
    assert.equal(after.pointers,0);
    assert.equal(await field.inputValue(),value);
    assert.ok(await field.evaluate(i=>i.matches(':focus')), 'a mouse pan keeps focus in the field');
    const touch = (type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    await touch('touchStart',{x,y,id:1});
    await touch('touchMove',{x:x-60,y:y+32,id:1});
    await touch('touchEnd');
    await settle();
    const moved=await state();
    assert.equal(moved.snapshot,before.snapshot);
    assert.ok(Math.abs(moved.x-after.x+60)<2 && Math.abs(moved.y-after.y-32)<2, mode+' touch pan');
    assert.equal(moved.pointers,0);
    assert.equal(moved.blocked,false);
    await touch('touchStart',{x,y,id:2});
    await touch('touchMove',{x:x+52,y:y+10,id:2});
    await touch('touchCancel');
    await settle();
    const cancelled=await state();
    assert.equal(cancelled.pointers,0);
    assert.equal(cancelled.snapshot,before.snapshot);
    assert.equal(cancelled.blocked,false);
    await page.mouse.click(x,y);
    await settle();
    const click=await state();
    assert.equal(click.snapshot,before.snapshot);
    assert.equal(click.blocked,true,'a click still guards against changing selection');
    await panel.locator('[data-action="properties-cancel"]').click();
    await settle();
    assert.equal(await panel.locator('[data-action="properties-save"]').isDisabled(),true);
    if(mode==='decor') {
      await field.fill(value); await settle();
      await page.mouse.move(x,y); await page.mouse.down();
      await page.mouse.move(x+22,y+10,{steps:4}); await page.mouse.up(); await settle();
      const box=card.locator('.dshape[data-hp="decor"][data-id="box"]').first();
      const bounds=await box.boundingBox();
      const cx=bounds.x+bounds.width/2, cy=bounds.y+bounds.height/2;
      const view=await state();
      const pos=panel.locator('[data-property="x"] input');
      const oldX=await pos.inputValue();
      await page.mouse.move(cx,cy); await page.mouse.down();
      await page.mouse.move(cx+45,cy+13,{steps:6}); await page.mouse.up(); await settle();
      const result=await state();
      assert.equal(result.blocked,false,'moving selected decor edits its draft without a navigation warning');
      assert.equal(result.x,view.x);
      assert.equal(result.y,view.y);
      assert.notEqual(await pos.inputValue(),oldX);
      assert.equal(await field.inputValue(),value);
      await panel.locator('[data-action="properties-save"]').click(); await settle();
      await page.waitForFunction(()=>!window.__card._editorRuntime.properties.fields.draft);
      const saved=await page.evaluate(()=>window.__card._curSpaceCfg.decor.find(d=>d.id==='box').w*240);
      assert.ok(Math.abs(saved-155)<0.01);
    }
  }
  assert.deepEqual(errors,[]);
} finally { await finish(browser); }
