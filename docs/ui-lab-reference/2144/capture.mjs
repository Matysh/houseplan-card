// UI Lab reference for #2144. Only the repository's synthetic plan, in an isolated browser.
import { once } from 'node:events';
import { mkdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createLabServer } from '../../../demo/ui-lab/server.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const dir = resolve(process.argv[2] || resolve(root, 'artifacts/ui-lab-2144'));
mkdirSync(dir, { recursive: true });
const server = createLabServer({ port: 0, requireFurniture: true, overrides: resolve(root, 'demo/ui-lab/overrides') });
server.listen(0, '127.0.0.1');
await once(server, 'listening');
let browser;
try {
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ ...(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1600, height: 980 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(45000);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === origin || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
  });
  const ui = selector => page.locator(selector);
  const panel = ui('.hp-properties').first();
  const pause = async () => { await page.evaluate(() => window.__lab.card.updateComplete); await page.waitForTimeout(460); };
  const capture = async (name, full = false) => {
    await pause();
    const path = resolve(dir, name + '.png');
    if (full) await page.screenshot({path});
    else await panel.screenshot({path});
    console.log(name);
  };
  await page.goto(origin);
  await ui('ha-card[data-hp-state="ready"]').first().waitFor({timeout: 90000});
  await page.evaluate(() => { const card = window.__lab.card; card._commitSpace('lab_upper'); card.requestUpdate(); });
  await pause();
  await ui('.modetab[data-mode=plan]').click();
  await page.waitForFunction(() => window.__lab.card._mode === 'plan');
  await pause();
  // Set the selection directly so the capture does not depend on projection or pointer coordinates.
  await page.evaluate(() => {
    const card = window.__lab.card;
    const passage = card._curSpaceCfg.openings.find(item => item.type === 'passage');
    card._editorRuntime.properties.select('opening', passage.id);
    card.requestUpdate();
  });
  const ceiling = ui('[data-field=properties-to-ceiling]');
  await ceiling.waitFor();
  await capture('01-ceiling');
  await ceiling.uncheck();
  await ui('[data-property=height_cm] input:not([type=checkbox])').fill('207');
  await ui('[data-action=properties-save]').click();
  await page.waitForFunction(() => window.__lab.card._curSpaceCfg.openings.some(o => o.type === 'passage' && o.height_cm === 207));
  await capture('02-height');
  await ui('.modetab[data-mode=plan] + .editor-close-slot .closex:visible').first().click();
  await pause();
  await ui('.modetab[data-mode=paint]').click();
  await ui('[data-hp=paint-panel]').waitFor();
  await pause();
  const pick = type => page.evaluate(type => {
    const card = window.__lab.card;
    const opening = card._openingsR.find(item => item.type === type);
    card._editorSessions.session.pick({ kind: 'opening', id: opening.id });
  }, type);
  const group = ui('[data-hp=paint-panel] footer input');
  const headings = ui('.hp-paint-section-title');
  const material = key => ui('[data-hp-material=' + key + ']').click();
  const color = i => ui('.hp-paint-colors').first().locator('button').nth(i).click();
  const scroll = y => ui('[data-hp=paint-panel] .hp-prop-scroll').evaluate((p,y) => p.scrollTop = y, y);
  await pick('door');
  await material('wood');
  await color(2);
  await scroll(0);
  await capture('03-common');
  await headings.nth(1).click();
  await material('metal');
  await color(1);
  await group.check();
  await scroll(272);
  await capture('04-part');
  await headings.nth(1).click();
  await capture('05-door-collapsed');
  await capture('06-toolbar', true);
  await pick('window');
  const popup = ui('hp-dialog[data-kind=confirm]');
  const confirm = label => popup.getByText(label, { exact: true });
  await confirm('Остаться').waitFor();
  await capture('07-change-surface', true);
  await confirm('Сохранить').click();
  await popup.waitFor({state:'detached'});
  await page.waitForFunction(() => window.__lab.card._editorSessions.session.editor.target?.openingType === 'window');
  await pause();
  await material('paint');
  await color(3);
  await group.check();
  await headings.first().click();
  await capture('08-windows');
  await ui('.modetab[data-mode=paint] + .editor-close-slot .closex:visible').first().click();
  await confirm('Остаться').waitFor();
  await capture('09-exit', true);
  await confirm('Остаться').click();
  await popup.waitFor({state:'detached'});
  console.log('UI Lab', server.provenance.productVersion, server.provenance.productFingerprint);
} finally {
  await browser?.close();
  server.close();
}
