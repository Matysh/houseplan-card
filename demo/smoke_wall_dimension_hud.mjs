// #1403: wall geometry/editor witness; do not accept hidden DOM text as visible ink.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {launch,reportPageErrors} from './serve.mjs';
import {prepareGoldenScenario} from './golden/harness.mjs';
import {GOLDEN_SCENARIOS} from './golden/matrix.mjs';
const {page,browser}=await launch();
try {
 for(const width of [1180,900,780]){
  const source=GOLDEN_SCENARIOS.find(s=>s.id==='wall-junctions-plan-preview-light');
  const scene={...source,viewport:{width,height:900}};
  await page.setViewportSize(scene.viewport);await prepareGoldenScenario(page,scene);
  const result=await page.evaluate(()=>{
   const c=window.__goldenCard,r=c.renderRoot,tray=r.querySelector('.editor-secondary').getBoundingClientRect();
   const overlaps=b=>b.left<tray.right&&tray.left<b.right&&b.top<tray.bottom&&tray.top<b.bottom;
   const rows=[...r.querySelectorAll('[data-hp="wall-side-dimension"]')];
   const list=r.querySelector('[data-hp="dimension-list"]');
   return {count:rows.length,values:rows.map(n=>Number(n.dataset.lengthCm)),
    readable:rows.every(n=>{const text=n.querySelector('text'),label=text.textContent.trim();
     if(!text.checkVisibility({checkVisibilityCSS:true})||overlaps(text.getBoundingClientRect()))return false;
     if(label==='1.200 m')return true;
     const entry=[...list?.querySelectorAll('[data-interval]')||[]].find(e=>e.dataset.interval===n.dataset.interval);
     return entry?.textContent.includes('1.200 m')&&!overlaps(list.getBoundingClientRect());
    })};
  });
  assert.equal(result.count,2);assert.deepEqual(result.values,[120,120]);
  assert.equal(result.readable,true,JSON.stringify({width,result}));
  mkdirSync('artifacts/1403',{recursive:true});
  await page.screenshot({path:`artifacts/1403/hud-${width}.png`});
 }
 for(const theme of ['light','dark'])for(const width of [1180,900,390]){
  const source=GOLDEN_SCENARIOS.find(s=>s.id===`safe-resize-handles-clamp-${theme}`);
  // Resizing the viewport can retire the held preview. Start a new native
  // gesture on each actual viewport, including the crowded mobile case.
  const compact=width===390,viewport={width,height:compact?540:900};
  await page.setViewportSize(viewport);
  await prepareGoldenScenario(page,{...source,id:'resize-hud-'+theme+'-'+width,viewport,safeResizePreview:false});
  await page.evaluate(async compact => {
    const card=window.__goldenCard;
    await card._setMode('plan');await card._ensureEditorRuntime();
    card._tool='resize';card.requestUpdate('_tool');await card.updateComplete;
    if(compact)card._applyView(1,710,335);
  },compact);
  await page.waitForFunction(()=>!window.__goldenCard._modeTransitionBusy&&!window.__goldenCard._cameraTransition.active);
  const handle=page.locator('[data-hp="room-resize"][data-room="resize-left"][data-edge="1"]').first();
  await handle.waitFor({state:'visible'});
  const target=await handle.boundingBox();
  assert.ok(target,'the shared edge has a visible Resize handle');
  const x=target.x+target.width/2,y=target.y+target.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x+(compact?48:-95),y,{steps:5});
  await page.waitForFunction(()=>window.__goldenCard.renderRoot.querySelector('[data-hp="wall-side-dimension"]'));
  const result=await page.evaluate(()=>{
   const r=window.__goldenCard.renderRoot,list=r.querySelector('[data-hp="dimension-list"]');
   const rect=n=>{const b=n.getBoundingClientRect();return{left:b.left,right:b.right,top:b.top,bottom:b.bottom};};
   const overlaps=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
   const fixed=[...r.querySelectorAll('.editor-secondary,.editor-quick,.zoombadge:not([hidden])')]
    .filter(n=>n.checkVisibility({checkVisibilityCSS:true})).map(rect);
   const stage=rect(r.querySelector('.stage')),box=list?rect(list):null;
   const entries=[...list?.querySelectorAll('[data-interval]')||[]];
   const rows=[...r.querySelectorAll('[data-hp="wall-side-dimension"]')];
   const allReferences=rows.every(n=>!/^\[\d+\]$/.test(n.querySelector('text').textContent.trim())
    ||entries.some(e=>e.dataset.interval===n.dataset.interval));
   const scrollReadable=entries.every(entry=>{
    list.scrollTop=entry.offsetTop;const b=rect(entry),outer=rect(list);
    return b.top>=outer.top&&b.bottom<=outer.bottom;
   });
   return {dimensionCount:rows.length,listed:entries.length,allReferences,scrollReadable,
    clear:!box||fixed.every(b=>!overlaps(box,b)),
    inside:!box||box.left>=stage.left&&box.top>=stage.top&&box.right<=stage.right&&box.bottom<=stage.bottom};
  });
  assert.equal(result.dimensionCount,8,'all two-sided dimensions for the two affected rooms must be painted');
  if(compact)assert.ok(result.listed>0,'crowded mobile Resize exercises the list fallback');
  assert.equal(result.allReferences,true);assert.equal(result.scrollReadable,true);
  assert.equal(result.inside,true);assert.equal(result.clear,true,JSON.stringify({theme,width,result}));
  mkdirSync('artifacts/1404',{recursive:true});
  await page.screenshot({path:`artifacts/1404/resize-${theme}-${width}.png`});
  await page.keyboard.press('Escape');await page.mouse.up();
 }
 assert.equal(await reportPageErrors(),false);
 console.log('PROCESS_NEXT_RESULT '+JSON.stringify({tests:9,passed:9,failed:0,skipped:0,status:'passed'}));
} finally {await browser.close();}
