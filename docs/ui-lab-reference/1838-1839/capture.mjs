// Rebuild the six reference frames from the synthetic fixture in this checkout.
// No existing browser profile or running UI Lab is used.
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createLabServer } from '../../../demo/ui-lab/server.mjs';

const out = fileURLToPath(new URL('./frames/', import.meta.url));
mkdirSync(out, { recursive: true });
const server = createLabServer({
  port: 0, fixture: 'demo/ui-lab/steps.json', theme: 'demo/ui-lab/default-plan/theme.css',
  assets: 'demo/ui-lab/default-plan/assets', overrides: 'demo/ui-lab/overrides'
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port;
let browser;
try {
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const errors = [];
  for (const [file, query, ready, width, height] of [
    ['1838-node', '?preview=1838', '[data-property="led_height_2"]', 1440, 900],
    ['1838-compact', '?preview=1838', '#led-small-height', 820, 740],
    ['1839-opening', '?preview=1839', '[data-property="stair_cut"]', 1440, 960],
    ['1839-dialog', '?preview=1839', '#stair-cut', 820, 940],
    ['3d-shadows', '', 'canvas[data-hp-plan-3d-ready]', 1600, 1000],
    ['3d-comparison', '?ledShadows=off', 'canvas[data-hp-plan-3d-ready]', 1600, 1000]
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'ru-RU' });
    try {
      page.on('pageerror', e => errors.push(file + ': ' + e.message));
      page.on('console', msg => { if (/Shader Error/.test(msg.text())) errors.push(msg.text()); });
      await page.goto(origin + '/HousePlan' + query);
      await page.locator(ready).first().waitFor({state: 'visible', timeout: 20000});
      await page.evaluate(() => document.fonts.ready);
      // Let the editor transition and the fixture's initial light fade finish.
      await page.waitForTimeout(1400);
      await page.screenshot({path: out + file + '.png'});
      console.log(file);
    } catch (e) { errors.push(file + ': ' + e.message); }
    finally { await page.close(); }
  }
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await browser?.close();
  server.close();
}
