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
    const [a,b]=await card.locator('.stage svg image').first().evaluate(el=>{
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
  await action('distance-cancel').click();
  check('cancel',await saved(),start);
  await pick();
  await input.fill('3.85');
  await action('distance-save').click();
  const next=await saved();
  check('angle and calibration intact',next.slice(4),start.slice(4));
  check('ratio',Math.abs(next[2]/next[3]-.9/.72)<1e-4,true);
  check('diagonal metres',Math.abs(Math.hypot(next[2]*200,next[3]*160)*.012-3.85)<.05,true);
  await page.keyboard.press('Control+z');
  check('one undo',await saved(),start);
} finally { await finish(browser); }
