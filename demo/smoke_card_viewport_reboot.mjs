import assert from 'node:assert/strict';
import { assertFreshDemoBundle } from './bundle-freshness.mjs';
import { launchColdView, reportPageErrors, requirePinnedBrowser } from './serve.mjs';

requirePinnedBrowser('Lovelace camera survives a cold browser restart');
const size = {width:1400,height:840};
const ready = page => page.waitForFunction(() => window.viewportCards.every(c =>
  c._view && c._loadOk && !c._booting && !c._bootSoft && !c._cameraTransition.active
  && !c._floorPreparation?.pending && c._continuity.state === 'steady' && c._continuity.hasCompleteFrame),
  null, {timeout:25_000});
const camera = (page,index) => page.evaluate(i => {
  const c = window.viewportCards[i];
  const {x,y,w,h} = c._view;
  return [c._zoom,x+w/2,y+h/2,w,h];
}, index);
const close = (after,before,what) => {
  for (let i=0;i<before.length;i++)
    assert.ok(Math.abs(after[i]-before[i])<.03, what + ': ' + JSON.stringify({after,before}));
};

async function open(viewport=size, storageState, view='flat') {
  const run = await launchColdView(viewport,1,[],{reducedMotion:'reduce',storageState},undefined,undefined,
    '/demo.html?panel-cold=1',false);
  try {
    const {page} = run;
    await page.evaluate(async view => {
      await import('/assets/houseplan-card.js');
      history.replaceState(null,'','/dashboard-tablet/home');
      const mount = document.getElementById('host'), grid = document.createElement('hui-view');
      mount.style.cssText='max-width:none;width:100%;margin:0;padding:0';
      grid.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px';
      mount.replaceChildren(grid);
      const hass = window.__mkHass();
      const {config} = await hass.callWS({type:'houseplan/config/get'});
      config.spaces = config.spaces.map(space => ({
        ...space,settings:{...space.settings,show_borders:true},
      }));
      window.__pushServerConfig(config);
      window.viewportCards = [0,1].map(() => {
        const c = document.createElement('houseplan-card');
        c.setConfig({type:'custom:houseplan-card',view,floor:'f1',kiosk:true,cycle:0});
        c.hass = hass;
        grid.append(c);
        return c;
      });
    }, view);
    await assertFreshDemoBundle(page);
    await ready(page);
    return run;
  } catch (error) {
    await run.browser.close();
    throw error;
  }
}

async function drag(page, index, dx, dy) {
  const stage = page.locator('houseplan-card').nth(index).locator('.stage');
  const box = await stage.boundingBox();
  assert.ok(box);
  const x = box.x + box.width*.5, y = box.y + box.height*.6;
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x+dx,y+dy,{steps:5});
  await page.mouse.up();
}

let run = await open();
try {
  const {page} = run;
  const before = await Promise.all([camera(page,0),camera(page,1)]);
  const stage = await page.locator('houseplan-card').first().locator('.stage').boundingBox();
  await page.mouse.move(stage.x+stage.width*.62,stage.y+stage.height*.55);
  await page.mouse.wheel(0,-230);
  await page.waitForFunction(() => window.viewportCards[0]._zoom>1.1 && !window.viewportCards[0]._cameraTransition.active);
  await drag(page,0,66,-44);
  await drag(page,1,-57,41);
  const saved = await Promise.all([camera(page,0),camera(page,1)]);
  assert.ok(saved[0][0]>1.1 && Math.abs(saved[1][0]-before[1][0])<.001);
  assert.ok(Math.abs(saved[1][1]-before[1][1])>5,'a pure pan must move the second camera without changing its zoom');
  await page.evaluate(() => sessionStorage.setItem('test-stale-session','not durable'));
  const disk = await page.context().storageState();
  assert.equal(await reportPageErrors(),false);
  await run.browser.close();

  run = await open(size,disk);
  assert.equal(await run.page.evaluate(() => sessionStorage.getItem('test-stale-session')),null);
  for (const i of [0,1]) close(await camera(run.page,i),saved[i],'fresh browser and same dashboard placement '+i);
  await run.page.evaluate(() => window.viewportCards[0]._fitAll());
  await ready(run.page);
  const fit = await camera(run.page,0);
  assert.ok(Math.abs(fit[0]-1)<.001);
  const resetDisk = await run.page.context().storageState();
  await run.browser.close();

  run = await open({width:1320,height:900},resetDisk);
  close((await camera(run.page,0)).slice(0,3),fit.slice(0,3),'Fit all stays saved after a tablet viewport change');
  close((await camera(run.page,1)).slice(0,3),saved[1].slice(0,3),'the second card preserves its own pan when the aspect changes');
  assert.equal(await reportPageErrors(),false);
  await run.browser.close();

  run = await open(size,disk,'iso');
  const nativeReady = async page => {
    try {
      await page.waitForFunction(() => window.viewportCards.every(c =>
        c._plan3dHost?.canvas.hasAttribute('data-hp-plan-3d-ready')),null,{timeout:12_000});
    } catch (error) {
      const state = await page.evaluate(() => window.viewportCards.map(c => [
        c._desiredProjection,c._renderProjection,c._isoEnabled,c._spatial.failure,c._plan3dHost?.frame?.complete,
        c._stageEl?.getBoundingClientRect().toJSON(),
      ]));
      throw new Error('3D did not open: ' + JSON.stringify(state), {cause:error});
    }
  };
  await nativeReady(run.page);
  const iso = await run.page.locator('houseplan-card').first().locator('.stage').boundingBox();
  await run.page.mouse.move(iso.x+iso.width*.55,iso.y+iso.height*.55);
  await run.page.mouse.wheel(0,-210);
  await run.page.waitForFunction(() => Object.keys(localStorage).some(key =>
    key.startsWith('houseplan_card_viewport_v1:') && JSON.parse(localStorage.getItem(key))?.pose));
  const pose = await run.page.evaluate(() => window.viewportCards[0]._plan3dHost.freeCameraPose);
  assert.ok(pose);
  const spatialDisk = await run.page.context().storageState();
  await run.browser.close();

  run = await open(size,spatialDisk,'iso');
  await nativeReady(run.page);
  const restored = await run.page.evaluate(() => window.viewportCards[0]._plan3dHost.freeCameraPose);
  assert.ok(restored,'the first complete frame takes the stored free 3D pose');
  close(restored.position,pose.position,'free 3D position');
  close(restored.focus,pose.focus,'free 3D target');
  close(restored.lens,pose.lens,'free 3D lens');
  assert.equal(await run.page.evaluate(() => window.viewportCards[1]._plan3dHost.freeCamera),false);
  assert.equal(await reportPageErrors(),false);
} finally { await run.browser.close(); }
