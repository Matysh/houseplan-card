import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, check, finish, requirePinnedBrowser } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
requirePinnedBrowser('1845');
const {page,browser}=await launch({width:1640,height:940});
page.setDefaultTimeout(4500);
try {
  await prepareDesktopControls(page);
  await page.evaluate(async()=>{
    await window.__hpTest.setServerConfig(cfg=>{
      Object.assign(cfg.spaces.find(s=>s.id==='f1'),{coordinate_version:1,cell_cm:1,
        plan_angle:29,plan_scale_x:.9,plan_scale_y:.72,plan_x:.06,plan_y:.07});
      return cfg;
    });
    await window.__hpTest.setMode('decor');
    await window.__hpTest.setTool('backdrop');
    await window.__hpTest.settled();
  });
  const card=page.locator('houseplan-card');
  const action=name=>card.locator('[data-action="'+name+'"],[data-action="properties-'+name+'"]');
  const input=card.locator('[data-field="backdrop-distance"]');
  const saved=()=>page.evaluate(async()=>{
    await window.__hpTest.waitForWrites();
    const {config}=await window.__card.hass.callWS({type:'houseplan/config/get'});
    const {plan_x,plan_y,plan_scale_x,plan_scale_y,plan_angle,cell_cm}=config.spaces.find(s=>s.id==='f1');
    return [plan_x,plan_y,plan_scale_x,plan_scale_y,plan_angle,cell_cm];
  });
  const start=await saved();
  const pick=async()=>{
    await action('backdrop-distance').click();
    const [a,b]=await card.locator('.stage image[data-hp="backdrop"]').first().evaluate(el=>{
      const r=el.getBBox();
      return [.4,.6].map(k=>{
        const pt=new DOMPoint(r.x+k*r.width,r.y+k*r.height).matrixTransform(el.getScreenCTM());
        return [pt.x,pt.y];
      });
    });
    await page.mouse.click(...a);
    await page.mouse.click(...a);
    check('same point ignored',await input.count(),0);
    await page.mouse.click(...b);
    await input.waitFor();
  };
  await pick();
  check('blank field is neutral',await input.getAttribute('aria-invalid'),null);
  for(const raw of ['', '0','-1','abc','9999999']) {
    await input.fill(raw);
    check('invalid: '+raw,await action('distance-save').isDisabled(),true);
    if (raw) check('flag invalid entry: '+raw,await input.getAttribute('aria-invalid'),'true');
  }
  // This synthetic floor keeps its small normalized footprint while using
  // the current frame. The target gives the same relative zoom as the
  // legacy 3.85 m witness without filling the phone with the enlarged image.
  await input.fill('0,77');
  await card.locator('[data-calibration-preview]').waitFor();
  await page.setViewportSize({width:360,height:740});
  await page.evaluate(() => window.__hpTest.settled());
  for (const id of ['distance-save','distance-cancel']) {
    const b = await action(id).boundingBox();
    check('phone: '+id,!!b && b.x >= 0 && b.x + b.width <= 360);
  }
  await page.setViewportSize({width:1640,height:940});
  await page.evaluate(() => window.__hpTest.settled());
  check('no stale handles during preview',await card.locator('.hp-prop-selection, .bdframe').count(),0);
  await action('distance-cancel').click();
  await card.locator('.bdframe').waitFor();
  await card.locator('.hp-prop-selection').waitFor();
  check('cancel',await saved(),start);
  await card.locator('select[data-field="snap-step"]').selectOption('100');
  const stage = await card.locator('.stage').boundingBox();
  await page.mouse.move(stage.x + stage.width/2, stage.y + stage.height/2);
  await page.mouse.wheel(0,-120);
  await page.evaluate(() => window.__hpTest.settled());
  await pick();
  await input.fill('0.77');
  const image = card.locator('.stage image[data-hp="backdrop"]').first();
  const box = () => image.evaluate(el => ['x','y','width','height'].map(k => Number(el.getAttribute(k))));
  const preview = await box();
  await action('distance-save').click();
  const next=await saved();
  const equalBox = (a,b) => a.every((v,i) => Math.abs(v-b[i]) < 0.0001);
  check('preview matches commit',equalBox(preview,await box()));
  check('angle and calibration intact',next.slice(4),start.slice(4));
  check('ratio',Math.abs(next[2]/next[3]-.9/.72)<1e-4,true);
  check('diagonal metres',Math.abs(Math.hypot(next[2]*200,next[3]*160)*.0024-0.77)<.01,true);
  await page.keyboard.press('Control+z');
  check('one undo',await saved(),start);
  await page.evaluate(() => window.__hpTest.settled());
  await page.keyboard.press('Control+Shift+z');
  await page.evaluate(() => window.__hpTest.settled());
  check('one redo',await saved(),next);
  await page.setViewportSize({width:360,height:740});
  await page.evaluate(async () => {
    await window.__hpTest.setMode('decor');
    await window.__hpTest.setTool('backdrop');
    await window.__hpTest.settled();
  });
  await action('backdrop-distance').click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', {enabled:true, maxTouchPoints:2});
  const touch = (type,...points) => cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],id)=>({x,y,id}))
  });
  const settle = () => page.evaluate(() => window.__hpTest.settled());
  const center = async () => {
    const r = await image.boundingBox();
    return [r.x+r.width/2,r.y+r.height/2];
  };
  const tap = async point => {
    // A calibration tap is a fresh contact after the previous navigation
    // gesture. Give Chromium a frame to deliver the press before releasing it.
    await page.waitForFunction(() => {
      const c = window.__card;
      return !c._touchContacts.size && !c._pointers.size && !c._suppressClick;
    });
    await touch('touchStart',point);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
    await touch('touchEnd');
    await settle();
  };
  const markers = card.locator('g[stroke="#1465ca"] > circle');
  const [x,y] = await center();
  const initialWidth = (await image.boundingBox()).width;
  await touch('touchStart',[x-12,y],[x+12,y]);
  await touch('touchMove',[x-18,y],[x+18,y]);
  await touch('touchMove',[x-24,y],[x+24,y]);
  await touch('touchEnd');
  await settle();
  check('pinch zooms the image', (await image.boundingBox()).width > initialWidth * 1.1);
  check('pinch selects no endpoints',await markers.count(),0);
  const [u,v] = await center();
  await tap([u-12,v]);
  check('first tap selects A',await markers.count(),1);
  await touch('touchStart',[u,v]);
  await touch('touchMove',[u+18,v]);
  await touch('touchMove',[u+34,v]);
  await touch('touchEnd');
  await settle();
  const [p,q] = await center();
  check('drag between taps pans the image',p > u+8);
  check('drag does not select B',await markers.count(),1);
  await tap([p+12,q]);
  await input.waitFor();
  await input.press('Escape');
  await action('backdrop-distance').waitFor();
  check('Escape keeps the tool and cancels just calibration',await saved(),next);
  await cdp.detach();
  await page.setViewportSize({width:1640,height:940});
  const config = await page.evaluate(async () =>
    (await window.__card.hass.callWS({type:'houseplan/config/get'})).config);
  // The demo server is memory-only. Start a fresh document from its actual persisted response.
  const demo = readFileSync(new URL('./srv/demo.html',import.meta.url),'utf8');
  const seed = 'const server=createFixtureStore(config,layout,';
  assert.equal(demo.split(seed).length, 2, 'the persisted-data reload must replace exactly one fixture seed');
  const html = demo.replace(seed,
    () => 'const server=createFixtureStore(' + JSON.stringify(config).replaceAll('<','\\u003c') + ',layout,');
  await page.route('**/demo.html', route => route.fulfill({ contentType:'text/html', body:html }), { times:1 });
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.__card?._booting === false);
  await image.waitFor();
  check('reloaded image matches preview',equalBox(preview,await box()));
} finally { await finish(browser); }
