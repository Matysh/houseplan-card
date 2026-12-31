import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expect } from 'playwright/test';
import { check, finish, launchPanelCold, requirePinnedBrowser } from './serve.mjs';
import { clickHeaderAction } from './helpers/header-actions.mjs';

requirePinnedBrowser('#1984 release notice');
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version;
const tag = 'v2.2.0';
const notes = language => {
  const name = language === 'ru' ? 'changelog_user_stable_ru.md' : 'changelog_user_stable_en.md';
  return readFileSync(new URL('../docs/' + name, import.meta.url), 'utf8')
    .split('<!-- release: ' + tag + ' -->')[1].split('<!-- release: ')[0]
    .replace(/^\s*<!-- base:.*?-->\s*/s, '').trim();
};
const notice = { version: tag.slice(1), showWhatsNew: true, ru: notes('ru'), en: notes('en'),
  actions: [{ paragraph: 1, action: 'settings-3d' }, { paragraph: 4, action: 'furniture-catalog' }] };

const { page, browser } = await launchPanelCold({ width: 1440, height: 960 });

async function mount({ beta = false, admin = true, surface = 'panel', auto = true, fresh = false, paint = false } = {}) {
  if (fresh) await page.goto('http://demo.local/demo.html?panel-cold=1', { waitUntil: 'domcontentloaded' });
  await page.evaluate(async ({ admin, surface, auto, notice }) => {
    const host = document.getElementById('host');
    host.style.cssText = 'width:100%;height:100vh;margin:0;padding:0';
    const pathname = surface === 'profile' ? '/houseplan?hpprofile=1' : surface === 'card' ? '/lovelace' : '/houseplan';
    history.replaceState(null, '', pathname);
    const hass = window.__mkHass(), calls = [];
    const callWS = hass.callWS.bind(hass);
    let shown = false;
    window.__noticeTest = calls;
    const source = { ...hass, locale: { ...hass.locale, language: 'ru' }, user: { ...hass.user, is_admin: admin },
      callWS: async message => {
        if (message.type !== 'houseplan/release_notice') return callWS(message);
        calls.push(message.operation);
        if (!admin) throw Error('unauthorized');
        if (message.operation === 'get') return { ...notice, showWhatsNew: auto };
        if (shown || !auto) return false;
        shown = true;
        return true;
      },
    };
    if (surface === 'card') {
      await import('/assets/houseplan-panel.js');
      const card = document.createElement('houseplan-card');
      card.setConfig({ type: 'custom:houseplan-card' });
      card.hass = source;
      host.replaceChildren(card);
      window.__card = card;
    } else {
      const panel = document.createElement('houseplan-panel');
      panel.route = { prefix: '/houseplan', path: location.pathname.slice('/houseplan'.length) };
      panel.hass = source;
      host.replaceChildren(panel);
      await import('/assets/houseplan-panel.js');
      window.__card = panel.shadowRoot.querySelector('houseplan-card');
    }
  }, { admin, surface, auto, notice: paint ? { ...notice, actions: [{ paragraph: 1, action: 'editor:paint' }] } : notice });
  try {
    await page.waitForFunction(() => window.__card?._loadOk && !window.__card._booting && !window.__card._bootFading
      && !window.__card._startupPending && !window.__card._floorPreparation?.pending, null, { timeout: 12_000 });
  } catch (error) {
    const state = await page.evaluate(() => {
      const c = window.__card;
      return [document.querySelector('houseplan-panel')?.shadowRoot?.innerHTML.slice(0,250),
        c?._loadOk, c?._booting, c?._bootFading, c?._startupPending, c?._floorPreparation?.pending,
        c?._model?.length, c?._planRecoveryRequired, c?.panelRoutePrefix, c?._desiredProjection, c?.renderRoot?.textContent?.slice(0,220)];
    });
    throw new Error('Release notice fixture did not present a plan: ' + JSON.stringify(state), { cause: error });
  }
  const card = page.locator('houseplan-card');
  if (beta) assert.deepEqual(await page.evaluate(() => window.__noticeTest), []);
  return card;
}

try {
  if (version.includes('-')) await mount({ beta: true });

  // Exercise the stable code path with a real published text in the local
  // harness. The real beta path above uses its untouched compiled version.
  await page.route(/\/assets\/(?:houseplan-assets\/)?[^/?]+\.js(?:\?|$)/, async route => {
    const file = new URL(route.request().url()).pathname.slice('/assets/'.length);
    let js;
    try { js = readFileSync(new URL('../dist/' + file, import.meta.url), 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return route.fallback(); throw error; }
    await route.fulfill({ contentType: 'text/javascript', body: js.replaceAll(version, notice.version) });
  });
  const card = await mount({ fresh: version.includes('-') });
  const overlay = card.locator('.release-notice');
  await expect(overlay.getByRole('heading', { name: 'Что нового' })).toBeVisible();
  await expect(overlay.locator('.release-notice-item')).toHaveCount(5);
  assert.deepEqual(await page.evaluate(() => window.__noticeTest), ['get', 'claim']);
  const layout = () => overlay.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const stage = el.getRootNode().querySelector('.stage').getBoundingClientRect();
    const hit = el.getRootNode().elementFromPoint(stage.left + 5, stage.top + stage.height / 2);
    return { centered: Math.abs(2 * rect.x + rect.width - 2 * stage.x - stage.width) < 2
      && Math.abs(2 * rect.y + rect.height - 2 * stage.y - stage.height) < 2,
      fits: rect.top >= stage.top && rect.bottom <= stage.bottom && rect.left >= stage.left && rect.right <= stage.right,
      outsideInteractive: !!hit?.closest('.stage'), };
  });
  assert.deepEqual(await layout(), { centered: true, fits: true, outsideInteractive: true });
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
  const openAbout = async current => {
    await clickHeaderAction(current, 'support');
    return current.locator('hp-dialog[data-kind="support"]');
  };
  const showFromAbout = async current => {
    await (await openAbout(current)).getByRole('button', { name: 'Что нового' }).click();
    await expect(current.locator('.release-notice')).toBeVisible();
  };
  await showFromAbout(card);
  await overlay.getByRole('button', { name: 'Настройки 3D →' }).click();
  await expect(card.locator('[data-settings-section="3d"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card.locator('[data-settings-section="3d"]')).toHaveCount(0);
  await showFromAbout(card);
  await overlay.getByRole('button', { name: 'Открыть каталог →' }).click();
  await page.waitForFunction(() => window.__card._mode === 'decor' && window.__card._decorTool === 'furniture');

  const optOut = await mount({ auto: false });
  await expect(optOut.locator('.release-notice')).toHaveCount(0);
  await showFromAbout(optOut);
  await page.setViewportSize({ width: 390, height: 780 });
  try { await expect.poll(layout).toEqual({ centered: true, fits: true, outsideInteractive: true }); }
  catch (error) {
    const rects = await overlay.evaluate(el => [el, el.parentElement, el.getRootNode().querySelector('.stage')]
      .map(node => node.getBoundingClientRect().toJSON()));
    throw new Error('Narrow release notice did not fit: ' + JSON.stringify(rects), { cause: error });
  }
  assert.equal(await overlay.locator('.release-notice-content').evaluate(el => el.scrollHeight > el.clientHeight), true);
  await overlay.getByRole('button', { name: 'Понятно' }).click();
  await expect(overlay).toHaveCount(0);

  await page.setViewportSize({ width: 1220, height: 900 });
  const forPaint = await mount({ paint: true });
  await forPaint.locator('.release-notice').getByRole('button', { name: 'Покраска →' }).click();
  await page.waitForFunction(() => window.__card._editorSessions.id === 'paint');
  for (const options of [{ admin: false }, { surface: 'card' }, { surface: 'profile' }]) {
    const current = await mount(options);
    if (options.surface !== 'profile')
      await expect((await openAbout(current)).getByRole('button', { name: 'Что нового' })).toHaveCount(0);
    await expect(current.locator('.release-notice')).toHaveCount(0);
    assert.deepEqual(await page.evaluate(() => window.__noticeTest), []);
  }
  check('stable notice defaults, permissions, route, one-time behavior and real shortcuts', true);
} finally {
  await finish(browser);
}
