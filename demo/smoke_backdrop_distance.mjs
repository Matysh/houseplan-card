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
      Object.assign(cfg.spaces.find(s=>s.id==='f1'),{plan_angle:29,plan_scale_x:.9,plan_scale_y:.72,plan_x:.06,plan_y:.07});
      return cfg;
    });
    await window.__hpTest.setMode('decor');
    await window.__hpTest.setTool('backdrop');
    await window.__hpTest.settled();
  });
  const card=page.locator('houseplan-card');
  const action=name=>card.locator('[data-action="'+name+'"]');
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
  for(const raw of ['', '0','-1','abc','9999999']) {
    await input.fill(raw);
    check('invalid: '+raw,await action('distance-save').isDisabled(),true);
  }
  await input.fill('3,85');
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
  await input.fill('3.85');
  const image = card.locator('.stage image[data-hp="backdrop"]').first();
  const box = () => image.evaluate(el => ['x','y','width','height'].map(k => Number(el.getAttribute(k))));
  const preview = await box();
  await action('distance-save').click();
  const next=await saved();
  const equalBox = (a,b) => a.every((v,i) => Math.abs(v-b[i]) < 0.0001);
  check('preview matches commit',equalBox(preview,await box()));
  check('angle and calibration intact',next.slice(4),start.slice(4));
  check('ratio',Math.abs(next[2]/next[3]-.9/.72)<1e-4,true);
  check('diagonal metres',Math.abs(Math.hypot(next[2]*200,next[3]*160)*.012-3.85)<.05,true);
  await page.keyboard.press('Control+z');
  check('one undo',await saved(),start);
  await page.evaluate(() => window.__hpTest.settled());
  await page.keyboard.press('Control+Shift+z');
  await page.evaluate(() => window.__hpTest.settled());
  check('one redo',await saved(),next);
  const config = await page.evaluate(async () =>
    (await window.__card.hass.callWS({type:'houseplan/config/get'})).config);
  // The demo server is memory-only. Start a fresh document from its actual persisted response.
  const html = readFileSync(new URL('./srv/demo.html',import.meta.url),'utf8')
    .replace('const server=createFixtureStore(CFG,LAYOUT,',
      () => 'const server=createFixtureStore(' + JSON.stringify(config).replaceAll('<','\\u003c') + ',LAYOUT,');
  await page.route('**/demo.html', route => route.fulfill({ contentType:'text/html', body:html }), { times:1 });
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => window.__card?._booting === false);
  await image.waitFor();
  check('reloaded image matches preview',equalBox(preview,await box()));
} finally { await finish(browser); }
