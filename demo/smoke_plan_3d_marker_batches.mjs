import assert from 'node:assert/strict';
import { startIsoPaintScene, settleIsoPaint } from './helpers/iso-paint-scene.mjs';
import { makeIsoDevicePresentationFixture } from './fixtures/iso-device-presentation.mjs';
import { reportPageErrors } from './serve.mjs';

const configureFixture=fixture=>{
  Object.assign(fixture,makeIsoDevicePresentationFixture());
  const space=fixture.config.spaces[0].id;
  for (const [id,size,height] of [['layer-lower',3.3,40],['layer-top',1.8,41],['layer-hidden',1.3,29],['layer-batched',1.6,50]]) {
    const entity='sensor.'+id.replaceAll('-','_');
    fixture.devices[id]={id,name:id};
    fixture.config.settings.known_devices.push(id);
    fixture.entities[entity]={entity_id:entity,device_id:id,platform:'demo'};
    fixture.states[entity]={entity_id:entity,state:'19.4',attributes:{unit_of_measurement:'°C'}};
    fixture.layout[id]={s:space,x:id==='layer-batched'?.60:.49,y:id==='layer-batched'?.36:.49};
    fixture.config.markers.push({id,space,binding:'device:'+id,display:'static_icon',
      tap_action:'info',icon:'mdi:thermometer',size,height_cm:height});
  }
};

for (const touch of [false,true]) {
  const {page,browser}=await startIsoPaintScene({width:980,height:780,configureFixture,hasTouch:touch,
    browserArgs:['--enable-unsafe-swiftshader']});
  try {
    await settleIsoPaint(page);
    const report=await page.evaluate(()=>{
      const card=window.__isoPaint, host=card._plan3dHost;
      const {world,viewport}=host;
      const box=host.canvas.getBoundingClientRect();
      const bounds=id=>{
        const values=host.screenCoreSilhouettes(new Set([id]))[0];
        if(!values?.length) throw Error('Missing source silhouette for '+id);
        const ux=values.map(p=>p[0]),uy=values.map(p=>p[1]);
        return [Math.min(...ux),Math.min(...uy),Math.max(...ux),Math.max(...uy)];
      };
      const clip=[box.left,box.top,box.right,box.bottom];
      const renderer=viewport.output.renderer;
      const context=renderer.getContext();
      const results=[];
      const originalRender=renderer.render;
      renderer.render=function(scene,camera) {
        const target=this.getRenderTarget();
        results.push(target ? [target.width,target.height] : 'main');
        return originalRender.call(this,scene,camera);
      };
      const run=()=>{
        viewport.present({...host.frame},true);
        const before=results.splice(0);
        const positions={};
        const grid=(id,tries)=>{
          const [l,t,r,b]=bounds(id);
          for (const v of tries) for (const u of tries) {
            const x=Math.round(l+(r-l)*u), y=Math.round(t+(b-t)*v);
            if(x<clip[0]||x>clip[2]||y<clip[1]||y>clip[3]) continue;
            const here=viewport.pick((x-box.left)/box.width,(y-box.top)/box.height);
            if (here===id) {positions[id]={x,y}; return;}
          }
        };
        grid('layer-top',[.5,.4,.6,.3,.7]);
        grid('layer-lower',[.5,.18,.82,.32,.68]);
        grid('layer-batched',[.5,.4,.6,.3,.7]);
        const [l,t,r,b]=bounds('layer-hidden');
        const hidden=viewport.pick(((l+r)/2-box.left)/box.width,((t+b)/2-box.top)/box.height);
        return {positions,hidden,before,pickTargets:results,
          stencil:context.getContextAttributes().stencil,
          batches:world.markers.batches.group.children.length,
          batchedSource:world.markers.markers.get('layer-batched:0').body.layers.mask===0,
          originalOccluders:host.occluders.every(mesh=>!mesh.userData.plan3dDerivedPaint)};
      };
      try { return run(); }
      finally { renderer.render=originalRender; }
    });
    assert.ok(report.batches>0,'the real viewport uses the new body path');
    assert.ok(report.batchedSource,'the separate device is drawn by its packet, not its pick mesh');
    assert.ok(report.originalOccluders);
    assert.deepEqual(report.before,['main'],'an ordinary color frame uses one scene pass only');
    assert.equal(report.stencil,false);
    assert.ok(report.pickTargets.length>0);
    assert.ok(report.pickTargets.every(size=>Array.isArray(size) && size[0]===1 && size[1]===1),
      'visible surface witnesses use only 1×1 picks');
    assert.equal(report.hidden,'layer-top','the smaller hidden body cannot claim the top cap');
    for (const id of ['layer-top','layer-lower','layer-batched']) {
      const point=report.positions[id];
      assert.ok(point,'need a real visible pixel for '+id);
      await page.evaluate(()=>{
        const card=window.__isoPaint;
        card._infoCard=null;
        card.requestUpdate();
        return card.updateComplete;
      });
      if (touch) await page.touchscreen.tap(point.x,point.y);
      else {
        await page.mouse.move(point.x,point.y);
        assert.equal(await page.evaluate(({x,y})=>window.__isoPaint._plan3dHost.pickPaintedDevice(x,y),point),id);
        await page.mouse.click(point.x,point.y);
      }
      await page.waitForFunction(id=>window.__isoPaint._infoCard?.id===id,id,{timeout:3500});
    }
    if (!touch) {
      await page.evaluate(()=>{
        const card=window.__isoPaint;
        card._infoCard=null;
        card.requestUpdate();
        return card.updateComplete;
      });
      await page.locator('.dev[data-id="layer-top"]').focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(()=>window.__isoPaint._infoCard?.id==='layer-top',null,{timeout:3500});
    }
    assert.equal(await reportPageErrors(),false);
  } finally { await browser.close(); }
}
