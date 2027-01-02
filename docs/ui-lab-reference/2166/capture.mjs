import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const dest = process.argv[2] || 'output/2166';
mkdirSync(dest, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message.slice(0, 150)); });
  await page.goto('http://127.0.0.1:8891/?noPrewarm&time=day');
  const results = [];
  async function ready(id) {
    await page.waitForFunction(floor => {
      const c = window.__lab?.card, h = c?._plan3dHost;
      return c?._space === floor && !c._floorPreparation?.pending && !c._booting && c._floorModelsReady()
        && c._spatial.hasCurrentPaint() && h?.viewport.painted && h.world.labModels.group.children.length > 0
        && !c._floorSwitch && h.viewport.keepsFullPixels && !h.viewport.refinement && !h.viewport.reveal.active && !h.world.loading;
    }, id, { timeout: 180000 });
  }
  async function click(attr) {
    await page.locator('#lab-sky [' + attr + ']').click({ timeout: 20000 });
    await page.waitForTimeout(attr.includes('period') ? 3200 : 650);
  }
  async function capture(name, contact, shadow) {
    await page.waitForTimeout(1400);
    const row = await page.evaluate(() => {
      const c = __lab.card, h = c._plan3dHost, w = h.presentation.world;
      const btn = document.querySelector('#lab-sky [data-effect="shadow"]');
      const matrix = h.viewport.interactiveFrame(.5,.5).camera.matrixWorld.elements;
      return { space: c._space, period: document.querySelector('#lab-sky [data-period][aria-pressed=true]').dataset.period,
        contact: !!w.environment?.contact, shadow: !!w.environment?.shadow, disabled: btn.disabled,
        spill: !!document.querySelector('[data-effect="spill"]') || !!w.environment?.spill,
        camera: matrix.map(v => +v.toFixed(5)) };
    });
    assert.equal(row.contact, contact);
    assert.equal(row.shadow, shadow);
    assert.equal(row.disabled, row.period === 'night');
    assert.equal(row.spill, false);
    await page.screenshot({path:join(dest, name + '.png')});
    results.push({name, ...row});
    writeFileSync(join(dest,'frames.json'), JSON.stringify(results, null, 2) + '\n');
    console.log(name, row.space, row.period, row.contact, row.shadow);
  }
  await ready('lab_ground');
  await capture('day', true, true);
  await click('data-effect=shadow');
  await capture('contact', true, false);
  await click('data-effect=contact');
  await capture('original', false, false);
  await click('data-effect=contact');
  await click('data-effect=shadow');
  for (const period of ['morning','evening','night']) {
    await click('data-period=' + period);
    await capture(period,true,period !== 'night');
  }
  await page.evaluate(() => {
    const h = __lab.card._plan3dHost;
    h.navigate('orbit', -31, -108);
    h.releaseOrbit(performance.now());
  });
  await page.waitForTimeout(1800);
  await capture('night-low',true,false);
  await click('data-period=day');
  await capture('day-low',true,true);
  await page.locator('houseplan-card').locator('[data-hp="space-tab"][data-space="lab_upper"]').first().click();
  await ready('lab_upper');
  await capture('upper',true,true);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
