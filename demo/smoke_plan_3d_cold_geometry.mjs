import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFreshDemoBundle } from './bundle-freshness.mjs';
import { makeLargeHouseFixture } from './fixtures/large-house.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { mountResumeFixture } from './helpers/plan-3d-resume-fixture.mjs';
import { loadBundledPlan3dHost } from './helpers/plan-3d-bundle.mjs';
import { launchPanelCold, reportPageErrors, requirePinnedBrowser } from './serve.mjs';

requirePinnedBrowser('large cold 3D geometry waits one paint and is cancellable');
const fixture = makeLargeHouseFixture({floors:2,roomsPerFloor:4,devices:16,openings:8,partitions:2,columns:0,decor:3,stairs:28});
fixture.config = currentGraphFixture(fixture.config);
fixture.config.settings.volumetric_view = true;
const entry = readFileSync(new URL('./srv/demo.html', import.meta.url));
const manifest = JSON.parse(readFileSync(new URL('./srv/assets/houseplan-assets.json', import.meta.url)));
const asset = manifest.files.find(({path}) => /(?:^|\/)plan-3d-runtime-[^/]+\.js$/.test(path))?.path;
assert.ok(asset);
const {page, browser} = await launchPanelCold();
try {
  await page.route('**/houseplan?panel-cold=1', r => r.fulfill({ contentType:'text/html', body:entry }));
  async function mount(retire) {
    await page.goto('http://demo.local/houseplan?panel-cold=1',{waitUntil:'domcontentloaded'});
    await page.evaluate(async ({fixture,asset,source,retire,loadSource}) => {
      await import('/assets/houseplan-panel.js');
      const Plan3dHost = await (new Function('return (' + loadSource + ')'))()(asset);
      const audit = window.geometryAudit = { count:0, tick:false, built:0, retired:false };
      const { present, presentNow } = Plan3dHost.prototype;
      Plan3dHost.prototype.present = function (...args) {
        if (audit.count || !args[0].world.stairs?.length) return present.apply(this,args);
        audit.count = args[0].world.stairs.length;
        audit.host = this;
        requestAnimationFrame(() => { audit.tick = true; });
        const result = present.apply(this,args);
        audit.held = !this.presentation && !this.keepsFullPixels;
        if (retire) queueMicrotask(() => { window.__tabResume.panel.remove(); audit.retired = true; });
        return result;
      };
      Plan3dHost.prototype.presentNow = function (...args) {
        if (this === audit.host && !this.presentation) {
          audit.built++;
          audit.paintOpportunity = audit.tick;
        }
        return presentNow.apply(this,args);
      };
      const mountResumeFixture = new Function('return (' + source + ')')();
      mountResumeFixture({data:fixture});
    }, {fixture,asset,source:mountResumeFixture.toString(),retire,loadSource:loadBundledPlan3dHost.toString()});
    await assertFreshDemoBundle(page);
  }
  await mount(false);
  await page.locator('houseplan-panel houseplan-card [data-hp-plan-3d-ready]').waitFor({timeout:25_000});
  const ready = await page.evaluate(() => {
    const {count,held,built,paintOpportunity} = window.geometryAudit;
    return {count,held,built,paintOpportunity};
  });
  assert.deepEqual(ready,{count:28,held:true,built:1,paintOpportunity:true});
  await mount(true);
  await page.waitForFunction(() => window.geometryAudit?.retired && window.geometryAudit.tick);
  const cancelled = await page.evaluate(async () => {
    for (let i=0;i<5;i++) await new Promise(requestAnimationFrame);
    const {host,built} = window.geometryAudit;
    return [host.disposed,built,host.keepsFullPixels];
  });
  assert.deepEqual(cancelled,[true,0,false]);
  assert.equal(await reportPageErrors(),false);
} finally { await browser.close(); }
