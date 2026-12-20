// #1211: downloadable converter bytes consumed by the real panel View.
// Synthetic transport only; backend persistence is checked separately.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { launchPanelCold, finish, check, watchPage } from './serve.mjs';
import { convertEasy } from '../scripts/sh3d-convert/easy.mjs';
import { documentForDownload } from '../scripts/sh3d-convert/output.mjs';

const { page, browser } = await launchPanelCold({ width: 1280, height: 800 });
const artifacts = new URL('../artifacts/easy-converter-openings/', import.meta.url);
mkdirSync(artifacts, { recursive: true });
try {
  const context = page.context();
  const converter = watchPage(await context.newPage());
  await converter.route(/^https?:/, route => route.abort());
  await converter.goto(pathToFileURL(fileURLToPath(new URL('../scripts/sh3d-convert/dist/index.html', import.meta.url))).href);
  await converter.locator('#format').selectOption('easy');
  const source = readFileSync(new URL('../scripts/sh3d-convert/fixtures/easy-content.json', import.meta.url), 'utf8');
  await converter.locator('#paste').fill(source);
  await converter.locator('#convert-paste').click();
  const downloadDocument = async () => {
    const downloading = converter.waitForEvent('download');
    await converter.locator('.level button').click();
    const download = await downloading;
    return JSON.parse(readFileSync(await download.path(), 'utf8'));
  };
  const target = converter.locator('#download-target');
  assert.equal(await target.inputValue(), 'compatible');
  const compatible = await downloadDocument();
  assert.deepEqual(compatible, documentForDownload(
    convertEasy(source, { now: compatible.created_at }).documents[0], 'compatible'));
  assert.equal(Object.hasOwn(compatible.payload.config.spaces[0], 'coordinate_version'), false);
  await target.selectOption('current');
  const document = await downloadDocument();
  assert.deepEqual(document, convertEasy(source, { now: document.created_at }).documents[0]);
  assert.equal(document.payload.config.spaces[0].coordinate_version, 1);
  await converter.close();

  const mount = async () => {
    await page.evaluate(document => {
      const hass = window.__mkHass(), original = hass.callWS;
      hass.callWS = async message => {
        if (message.type === 'houseplan/config/get') return {
          config: { ...structuredClone(document.payload.config), model_version: document.model_version },
          rev: 1, can_write: false, coordinate_api: 1,
        };
        if (message.type === 'houseplan/layout/get') return { layout: structuredClone(document.payload.layout), rev: 1 };
        if (message.type === 'houseplan/config/set') throw Error('View must not write');
        return original(message);
      };
      // HA assigns properties to the panel before its module upgrades it.
      // Root module loading in the document, not an evaluate-only import
      // promise which Chromium can collect before cold definition completes.
      const panel = window.document.createElement('houseplan-panel');
      panel.hass = hass;
      window.document.querySelector('#host').append(panel);
    }, document);
    await page.addScriptTag({ type: 'module', url: 'http://demo.local/assets/houseplan-panel.js' });
    await page.waitForFunction(() => document.querySelector('houseplan-panel')?.shadowRoot?.querySelector('houseplan-card'));
    await page.evaluate(() => {
      window.__card = document.querySelector('houseplan-panel').shadowRoot.querySelector('houseplan-card');
    });
    await page.waitForFunction(() => window.__card?._loadOk);
  };
  const space = document.payload.config.spaces[0], opening = space.openings[0];
  for (const stage of ['initial', 'reload']) {
    if (stage === 'reload') await page.reload();
    await mount();
    const symbol = page.locator(`[data-hp="opening"][data-id="${opening.id}"]`);
    await symbol.waitFor({ state: 'visible' });
    check(`${stage}: door symbol visible over background`, await symbol.isVisible());
    check(`${stage}: doorway retains its host`, await page.evaluate(expected => {
      const c = window.__card, saved = c._curSpaceCfg.openings[0];
      return c._curSpaceCfg.plan_url === '/local/plan.png'
        && saved.host.id === expected.host.id && saved.host.t === expected.host.t;
    }, opening));
    check(`${stage}: no orphan symbol`, await page.locator('[data-hp="opening-orphan"]').count() === 0);
  }
  await page.screenshot({ path: fileURLToPath(new URL('reopened.png', artifacts)) });
} finally { await finish(browser); }
