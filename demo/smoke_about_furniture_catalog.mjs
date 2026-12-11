import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { launchColdView, reportPageErrors, requirePinnedBrowser } from './serve.mjs';
import { clickHeaderAction } from './helpers/header-actions.mjs';

requirePinnedBrowser('1768 furniture catalog in About');
const archiveUrl = `https://raw.githubusercontent.com/Matysh/houseplan-card/furniture-catalog/v1/packages/${'a'.repeat(64)}.zip`;

async function setup({ admin, width, delay = false }) {
  const { page, browser } = await launchColdView({ width, height: 800 });
  await page.evaluate(async ({ admin, delay, archiveUrl }) => {
    const old = window.__card, base = old.hass;
    const chair = { name: { en: 'Stock chair', ru: 'Стул' }, group: 'furniture', category: 'chair',
      width: 40, depth: 40, height: 80, elevation: 0, model: 'a'.repeat(64), preview: 'b'.repeat(64), fallback: [] };
    const ref = (version, hash) => ({ format: 1, version, sha256: hash.repeat(64) });
    const fixture = window.__catalog1768 = { calls: [], recommendationState: 'outdated', version: '2026.12.07.9',
      managedBy: 'integration', result: null, refreshing: false, legacy: false };
    const barrier = delay ? new Promise(resolve => { fixture.release = resolve; }) : Promise.resolve();
    const snapshot = () => {
      const current = fixture.version ? ref(fixture.version, fixture.version.endsWith('.9') ? 'c' : 'd') : null;
      return Response.json({ automatic: false, loading: fixture.refreshing, error: null, reference: current,
        manifest: current ? { format: 1, version: current.version, items: { chair: { ...chair, width: fixture.version.endsWith('.9') ? 40 : 45 } }, objects: {} } : null,
        ...(fixture.legacy ? {} : { status: { recommended: ref('2026.12.07.10', 'e'), archiveUrl,
          recommendationState: fixture.recommendationState, managedBy: fixture.managedBy,
          refreshing: fixture.refreshing, result: fixture.result, latestError: fixture.result === 'failed' } }) });
    };
    const card = document.createElement('houseplan-card');
    card.setConfig({ ...old._config, language: 'en', view: 'flat' });
    card.hass = { ...base, user: { ...base.user, id: admin ? 'catalog-admin' : 'catalog-viewer', is_admin: admin },
      callWS: async message => {
        const response = await base.callWS(message);
        return message.type === 'houseplan/config/get'
          ? { ...response, can_write: admin, support_api: 1 } : response;
      },
      fetchWithAuth: async (path, init) => {
        if (!path.startsWith('/api/houseplan/furniture/catalog')) return base.fetchWithAuth(path, init);
        const method = init?.method ?? 'GET';
        if (method === 'POST' && init?.headers?.['Content-Type'] === 'application/zip') {
          fixture.calls.push({ path, method, zip: await init.body.text() });
          await new Promise(resolve => { fixture.finishZip = resolve; });
          if (fixture.uploadError) return Response.json({ error: fixture.uploadError }, { status: 400 });
          return snapshot();
        }
        fixture.calls.push({ path, method, body: init?.body });
        if (method === 'POST') fixture.refreshing = true;
        await barrier;
        return snapshot();
      },
    };
    const mount = document.getElementById('host');
    Object.assign(mount.style, { width: '100%', boxSizing: 'border-box' });
    mount.replaceChildren(card);
    window.__card = card;
  }, { admin, delay, archiveUrl });
  await page.waitForFunction(() => window.__card._norm && !window.__card._booting && !window.__card._bootFading);
  const card = page.locator('houseplan-card');
  const dialog = card.locator('hp-dialog[data-kind="support"]');
  const info = dialog.locator('[data-hp="about-furniture-catalog"]');
  try { await clickHeaderAction(card, 'support'); }
  catch (error) {
    await browser.close();
    throw error;
  }
  return { page, browser, dialog, info };
}

const reader = await setup({ admin: false, width: 390, delay: true });
try {
  const { page, dialog, info } = reader;
  await expect(info).toContainText('Checking catalog status');
  await expect(info).not.toContainText('not installed');
  await page.evaluate(() => window.__catalog1768.release());
  await expect(info).toContainText('2026.12.07.9');
  await expect(info).toContainText('older than recommended');
  await expect(info).toContainText('Only a Home Assistant administrator');
  await expect(info.locator('[data-hp="catalog-refresh"]')).toHaveCount(0);
  await expect(info.locator('[data-hp="catalog-upload"]')).toHaveCount(0);
  await expect(dialog.locator('#support-message')).toHaveCount(0);
  assert.equal(await page.evaluate(() => !!window.__card._editorRuntime), false);
  assert.ok(await info.evaluate(node => node.getBoundingClientRect().right <= innerWidth));
  assert.ok((await page.evaluate(() => window.__catalog1768.calls))
    .every(call => call.method === 'GET' && !call.path.includes('view=3d')));
  assert.equal(await reportPageErrors(), false);
} finally { await reader.browser.close(); }

const writer = await setup({ admin: true, width: 1000 });
try {
  const { page, dialog, info } = writer;
  const draft = dialog.locator('#support-message');
  await draft.fill('A feedback draft must survive catalog changes.');
  const refresh = info.locator('[data-hp="catalog-refresh"]');
  await refresh.click();
  await expect(refresh).toBeDisabled();
  await expect(info).toContainText('Updating the furniture catalog');
  await page.evaluate(() => Object.assign(window.__catalog1768, { version: '2026.12.07.10',
    recommendationState: 'current', refreshing: false, result: 'updated' }));
  await expect(info).toContainText('Catalog updated.');
  await expect(info).toContainText('suitable for this Houseplan release');
  await expect(draft).toHaveValue('A feedback draft must survive catalog changes.');
  assert.equal(await page.evaluate(() => window.__card._furnitureCatalog.item('chair').width), 45);
  const post = (await page.evaluate(() => window.__catalog1768.calls)).filter(call => call.method === 'POST');
  assert.equal(post.length, 1);
  assert.deepEqual(JSON.parse(post[0].body), { refresh: true });
  await refresh.click();
  await page.evaluate(() => Object.assign(window.__catalog1768, { refreshing: false, result: 'failed' }));
  await expect(info).toContainText('Houseplan is still using the installed catalog.');
  await expect(draft).toHaveValue('A feedback draft must survive catalog changes.');
  await page.evaluate(() => {
    Object.assign(window.__catalog1768, { version: '2026.12.07.11', managedBy: 'host', result: null });
    window.__card._furnitureCatalog.readStatus();
  });
  await expect(info).toContainText('managed by the host');
  await expect(refresh).toHaveCount(0);
  const upload = info.locator('[data-hp="catalog-upload"]');
  await expect(info.locator('[data-hp="catalog-download"]')).toHaveAttribute('href', archiveUrl);
  const chooser = page.waitForEvent('filechooser');
  await upload.click();
  await (await chooser).setFiles({ name: 'catalog.zip', mimeType: 'application/zip', buffer: Buffer.from('local archive') });
  await expect(info).toContainText('Installing furniture catalog');
  await expect(upload).toBeDisabled();
  await page.waitForFunction(() => !!window.__catalog1768.finishZip);
  await page.evaluate(() => {
    Object.assign(window.__catalog1768, { version: '2026.12.07.13', result: null });
    window.__catalog1768.finishZip();
    delete window.__catalog1768.finishZip;
  });
  await expect(info).toContainText('Furniture catalog installed.');
  await expect(info).toContainText('Installed: 2026.12.07.13');
  await expect(draft).toHaveValue('A feedback draft must survive catalog changes.');
  await info.locator('[data-hp="catalog-file"]').setInputFiles({
    name: 'older.zip', mimeType: 'application/zip', buffer: Buffer.from('old archive'),
  });
  await page.waitForFunction(() => !!window.__catalog1768.finishZip);
  await page.evaluate(() => {
    window.__catalog1768.uploadError = 'catalog_older';
    window.__catalog1768.finishZip();
  });
  await expect(info).toContainText('This ZIP is older');
  await expect(info).toContainText('Installed: 2026.12.07.13');
  assert.equal(await page.evaluate(() => window.__card._furnitureCatalog.state.automatic), false);
  assert.deepEqual((await page.evaluate(() => window.__catalog1768.calls))
    .filter(call => call.zip).map(call => [call.path, call.zip]), [
    ['/api/houseplan/furniture/catalog', 'local archive'],
    ['/api/houseplan/furniture/catalog', 'old archive'],
  ]);
  assert.ok((await page.evaluate(() => window.__catalog1768.calls)).every(call => !call.path.includes('view=3d')));
  await page.evaluate(() => Object.assign(window.__catalog1768, { legacy: true, version: '2026.12.07.12' }));
  await info.locator('[data-hp="catalog-read-status"]').click();
  await expect(info).toContainText('does not report the recommendation');
  await expect(info).toContainText('Installed: 2026.12.07.12');
  await expect(info.locator('[data-hp="catalog-download"]')).toHaveCount(0);
  await expect(info).not.toContainText('not installed');
  assert.equal(await reportPageErrors(), false);
} finally { await writer.browser.close(); }

console.log('PASS #1768/#1770 About reader, administrator, catalog lifecycle and local ZIP');
