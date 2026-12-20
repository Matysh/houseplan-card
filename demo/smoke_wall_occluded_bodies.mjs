import { fixtureWallKey } from './fixtures/wall-key.mjs';
import { launch, check, finish, requirePinnedBrowser } from './serve.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';
import { canonicalizeConfigGeometry } from '../test-build/coordinate-canonicalization.js';
requirePinnedBrowser();
const { page, browser } = await launch({ width: 1640, height: 980 },1,[],{hasTouch:true});
const sourceScale=5;
await page.exposeFunction('__physicalCoveredBodies',async cfg=>
  canonicalizeConfigGeometry((await currentCoordinateFixture({
    config:currentGraphFixture({...cfg,model_version:10,markers:[]}),
  })).config));
const card = page.locator('houseplan-card');
await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });
try {
  const col = id => card.locator('[data-hp="wall-column"][data-id="'+id+'"]');
  const center = async id => {
    const {x,y,width,height} = await col(id).boundingBox();
    return [x+width/2,y+height/2];
  };
  // Offset from the centre dot: it remains the wall junction's handle.
  const crossBody = async () => {
    const [x,y] = await center('cross');
    return [x-11,y];
  };
  const selection = () => page.evaluate(() => window.__card._physicalSel);
  const poly=[[.2,.35],[.65,.35],[.8,.35],[.8,.8],[.2,.8]];
  const walls=poly.map((a,i,p)=>({key:fixtureWallKey(a,p[(i+1)%p.length]),a,b:p[(i+1)%p.length],cm:16}));
  await page.evaluate(async walls => {
    await window.__hpTest.waitForWrites();
    const cfg=structuredClone(window.__card._serverCfg);
    cfg.spaces = [{ id:'room-test', title:'Covered bodies', view_box:[0,0,1,1], cell_cm:5, rooms:[{id:'room',name:'Room',area:'',wall_ids:['side0','side1','side2','side3','side4'],poly:[[.2,.35],[.65,.35],[.8,.35],[.8,.8],[.2,.8]]}],
        walls,wall_segments: [[.2,.35],[.65,.35],[.8,.35],[.8,.8],[.2,.8]].map((a,i,p)=>({id:'side'+i,a,b:p[(i+1)%p.length],cm:16})),
        partitions:[{id:'p',a:[.65,.35],b:[.65,.56],cm:12},
          {id:'buried',a:[.4,.35],b:[.53,.35],cm:10}],
        wall_columns:[{id:'circle',shape:'circle',center:[.33,.35],cm:12}] }];
    await window.__hpTest.setServerConfig(await window.__physicalCoveredBodies(cfg));
    await window.__hpTest.switchSpace('room-test');
    await window.__hpTest.setMode('plan');
  },walls);
  await col('circle').waitFor();
  const hints = prefix => card.locator('.hp-occluded-body[clip-path^="url(#hp-'+prefix+'-wall-clip-"] path[stroke-dasharray]');
  check('covered.room_column', await hints('body').count(),1);
  check('covered.no_T_cap',await hints('room').count(),1);
  check('covered.buried_partition',await hints('room').evaluate((el,scale)=>el.getBBox().x < 500*scale,sourceScale),true);
  await page.mouse.click(...await center('circle'));
  check('covered.room_hit',(await selection())?.id,'circle');
  await page.waitForTimeout(500);
  await page.mouse.click(...await center('circle'));
  check('covered.contour_cycle',await page.evaluate(()=>window.__card._editorRuntime.properties.identity?.objectId),'side0');
  await page.evaluate(()=>window.__hpTest.setMode('view'));

  await page.evaluate(async () => {
    await window.__hpTest.waitForWrites();
    const cfg=structuredClone(window.__card._serverCfg);
    cfg.spaces = [{ id:'inside', title:'Covered bodies', view_box:[0,0,1,1], cell_cm:5, rooms:[], wall_segments:[],
        partitions:[{id:'p',a:[.2,.35],b:[.65,.35],cm:70},{id:'r',a:[.65,.35],b:[.8,.35],cm:70},{id:'q',a:[.65,.23],b:[.65,.35],cm:55},{id:'t',a:[.65,.35],b:[.65,.56],cm:55}],
        stairs:[{id:'s',kind:'straight',x:.57,y:.35,angle:0,length:.08,width:.045,direction:'forward',height_cm:250}],
        wall_columns:[{id:'circle',shape:'circle',center:[.33,.35],cm:30},
          {id:'edge',shape:'square',center:[.48,.384],cm:30,angle:22},
          {id:'cross',shape:'square',center:[.65,.35],cm:30,angle:0}] }];
    await window.__hpTest.setServerConfig(await window.__physicalCoveredBodies(cfg));
    await window.__hpTest.switchSpace('inside');
    await window.__hpTest.setMode('plan');
  });
  await col('circle').waitFor();
  const settle = () => page.evaluate(() => window.__hpTest.waitForWrites());
  const state = () => page.evaluate(() => {
    const {wall_columns,partitions} = window.__card._serverCfg.spaces.find(s => s.id === 'inside');
    return { columns:wall_columns, walls:JSON.stringify([...partitions].sort((a,b)=>a.id.localeCompare(b.id))) };
  });
  const start = await state();
  check('covered.hints', await card.locator('.hp-occluded-body path[stroke-dasharray]').count(),4);
  check('covered.no_initial_selection', await selection(),null);
  const [x,y] = await center('circle');
  await page.mouse.click(x,y);
  check('covered.circle', (await selection())?.id,'circle');
  await page.waitForTimeout(500); // within overlap tap interval
  await page.mouse.move(x,y);
  await page.mouse.down();
  await page.mouse.move(x,y+144,{steps:10});
  await page.mouse.up();
  await settle();
  const moved = await state();
  check('covered.once', moved.columns.length,3);
  check('covered.moved', moved.columns.find(c => c.id==='circle').center[1] > .40*sourceScale,true);
  check('covered.same_walls', moved.walls,start.walls);
  await page.keyboard.press('Control+z');
  await settle();
  check('covered.undo',JSON.stringify(await state()),JSON.stringify(start));
  await page.keyboard.press('Control+y');
  await settle();
  check('covered.redo',JSON.stringify(await state()),JSON.stringify(moved));
  await page.touchscreen.tap(...await crossBody());
  check('covered.cross', (await selection())?.id,'cross');
  await page.keyboard.press('Delete');
  await settle();
  const deleted = await state();
  check('covered.deleted',deleted.columns.some(c => c.id==='cross'),false);
  check('covered.walls_after_delete',deleted.walls,start.walls);
  await page.keyboard.press('Control+z');
  await settle();
  await page.touchscreen.tap(...await crossBody());
  check('covered.undo_selectable',(await selection())?.id,'cross');
  await page.mouse.click(...await center('edge'));
  check('covered.edge',(await selection())?.id,'edge');
  await page.mouse.click(...await crossBody());
  await page.waitForTimeout(500);
  await page.mouse.click(...await crossBody());
  check('covered.partition',(await selection())?.kind,'partition');
  const step = card.locator('.hp-covered-stair-hit');
  const pos = await step.evaluate(el => {
    const p = el.getPointAtLength(0).matrixTransform(el.getScreenCTM());
    return [p.x,p.y];
  });
  await page.mouse.click(...pos);
  await page.evaluate(()=>window.__card.updateComplete);
  check('covered.stair',await card.locator('[data-hp="stair-frame"]').count(),1);
  await settle();
  // The fixture server lives in the document. Carry its response across
  // reload, not the editor's optimistic client copy.
  const saved = await page.evaluate(async () =>
    (await window.__card.hass.callWS({type:'houseplan/config/get'})).config);
  await page.reload();
  await page.waitForFunction(()=>!!window.__card?._serverCfg);
  await page.evaluate(()=>window.__card._ensureEditorRuntime());
  await installHpTestOnPage(page);
  await page.evaluate(async cfg => {
    await window.__hpTest.setServerConfig(cfg);
    await window.__hpTest.switchSpace('inside');
    await window.__hpTest.setMode('plan');
  },saved);
  await col('cross').waitFor();
  check('covered.reload',JSON.stringify(await state()),JSON.stringify(moved));
  await page.setViewportSize({width: 620, height: 900});
  await page.waitForFunction(()=>!window.__card._editorRuntime.properties.wide);
  await page.evaluate(async scale => {
    const c = window.__card;
    c._applyView(2,650*scale,350*scale);
    await c.updateComplete;
    await window.__hpTest.settled();
  },sourceScale);
  const selectedInk = kind => card.locator('[data-hp-mode-layer="plan-ink"] .physical-chrome[data-kind="'+kind+'-selection"] .frame')
    .evaluateAll(nodes=>nodes.some(el=>el.checkVisibility({opacityProperty:true,visibilityProperty:true})
      && getComputedStyle(el).stroke !== 'none' && el.getBoundingClientRect().width > 0));
  await page.touchscreen.tap(...await center('cross'));
  await settle();
  check('covered.compact_column',await selectedInk('square'),true);
  await page.waitForTimeout(500);
  await page.touchscreen.tap(...await center('cross'));
  await settle();
  check('covered.compact_wall',await selectedInk('partition'),true);
  check('covered.compact_switch',await selectedInk('square'),false);
  await page.evaluate(()=>window.__hpTest.setMode('view'));
  const visibleHints = () => card.locator('.hp-occluded-body').evaluateAll(nodes =>
    nodes.filter(el => el.checkVisibility({opacityProperty:true,visibilityProperty:true})).length);
  check('covered.hidden_in_view',await visibleHints(),0);
  await page.evaluate(()=>window.__hpTest.setVolumetricView());
  check('covered.hidden_in_3d',await visibleHints(),0);
} finally { await finish(browser); }
