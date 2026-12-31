import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { SOFTWARE_3D_FLOOR_TIMEOUT_MS } from './helpers/hp-test.mjs';
/** #1092: actual full Flat/2.5D and static-card output, not renderer source text. */
import { mkdir } from 'node:fs/promises';
import { launch, checkAll, finish, requirePinnedBrowser } from './serve.mjs';
requirePinnedBrowser('#1092 removed decorative outline');
const { page, browser } = await launch({width:2000,height:952},2,[],
  {floorTimeoutMs:SOFTWARE_3D_FLOOR_TIMEOUT_MS});
await prepareDesktopControls(page);
const out={};
const read=()=>page.evaluate(()=>{
  const card=window.__card,root=card.renderRoot,stage=root.querySelector('.stage');
  const canvas=root.querySelector('canvas[data-hp-plan-3d-ready]');
  const floor=card._plan3dHost?.world.structure.children[0];
  const nativePaper=!!(canvas?.width&&canvas?.height&&floor?.geometry.getAttribute('position').count&&floor.material.opacity===1);
  return {outline:root.querySelectorAll('.hp-paper-outline-svg').length,
    paper:[...root.querySelectorAll('.hp-paperg')].map(n=>getComputedStyle(n).filter),
    environment:!!root.querySelector('.hp-day-cycle-bg.active'),
    paperCount:root.querySelectorAll('.hp-paper').length,
    nativePaper,
    viewBox:root.querySelector('.plan-svg')?.getAttribute('viewBox'),
    iso:stage.classList.contains('projection-iso')};
});
try{
  await mkdir('demo/out/daycycle-outline-1092',{recursive:true});
  await page.evaluate(async()=>{
    await window.__hpTest.setServerConfig(cfg=>({...cfg,
      settings:{...cfg.settings,bg_mode:'daynight'},
      spaces:cfg.spaces.map(s=>({...s,settings:{...s.settings,bg_mode:'daynight',show_borders:true}}))}));
    const c=window.__card;
    c.hass={...c.hass,states:{...c.hass.states,'sun.sun':{entity_id:'sun.sun',state:'above_horizon',
      attributes:{azimuth:180,elevation:40,rising:false}}}};
    await window.__hpTest.setMode('view');
    await window.__hpTest.settled();
  });
  const flat=await read();
  out.flatHasEnvironmentAndOpaquePaper=flat.environment&&flat.paperCount>0&&flat.paper.every(v=>v==='none');
  out.flatHasNoDecorativeOutline=flat.outline===0;
  await page.locator('houseplan-card [data-hp="zoom-in"]').click();
  await page.waitForFunction(()=>!window.__card._cameraTransition.active);
  await page.evaluate(()=>window.__hpTest.settled());
  const zoomed=await read();
  out.cameraStillChangesViewBox=zoomed.viewBox!==flat.viewBox;
  out.cameraCreatesNoOutline=zoomed.outline===0&&zoomed.paper.every(v=>v==='none');
  await page.screenshot({path:'demo/out/daycycle-outline-1092/flat.png'});
  await page.evaluate(async()=>{await window.__hpTest.setVolumetricView(true);await window.__hpTest.settled();});
  await page.waitForFunction(()=>{
    const root=window.__card.renderRoot;
    return !!root.querySelector('.plan-svg[data-projection="iso"]')&&!root.querySelector('.stage.hpiso-pending');
  },null,{timeout:9000});
  const iso=await read();
  out.isometricKeepsEnvironmentAndPaper=iso.iso&&iso.environment&&(iso.paperCount>0||iso.nativePaper);
  out.isometricHasNoDecorativeOutline=iso.outline===0&&iso.paper.every(v=>v==='none');
  await page.screenshot({path:'demo/out/daycycle-outline-1092/isometric.png'});
  const stat=await page.evaluate(async()=>{
    const full=window.__card,sc=document.createElement('houseplan-space-card');
    sc.setConfig({type:'custom:houseplan-space-card',space:full._space,title:'',show_button:false});
    sc.hass=full.hass;document.body.appendChild(sc);
    for(let n=0;n<120&&!sc.renderRoot?.querySelector('.hp-static-stage');n++)await new Promise(r=>setTimeout(r,50));
    await sc.updateComplete;
    const root=sc.renderRoot;
    return{outline:root.querySelectorAll('.hp-paper-outline-svg').length,
      environment:!!root.querySelector('.hp-day-cycle-bg.active'),paper:root.querySelectorAll('.hp-paper').length,
      filters:[...root.querySelectorAll('.hp-paperg')].map(n=>getComputedStyle(n).filter)};
  });
  out.staticKeepsEnvironmentAndPaper=stat.environment&&stat.paper>0;
  out.staticHasNoDecorativeOutline=stat.outline===0&&stat.filters.every(v=>v==='none');
  checkAll(out);await finish(browser,out);
}catch(error){
  console.error('Outline smoke state:',await page.evaluate(()=>{
    const c=window.__card,r=c.renderRoot;
    return{stage:r.querySelector('.stage')?.className,isoSvg:!!r.querySelector('.plan-svg[data-projection="iso"]'),
      desired:c._desiredProjection,runtime:c._isoSceneRuntimeLoader?.state,
      structural:c._serverCfg.spaces.find(s=>s.id===c._space)?.settings};
  }));
  throw error;
}finally{await browser.close();}
