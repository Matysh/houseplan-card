import assert from 'node:assert/strict';
import { UI_LANGUAGES } from '../scripts/i18n-languages.mjs';
import { launchPanelCold, finish, check } from './serve.mjs';
import { mountFirstSpace } from './helpers/first-space.mjs';

const sessions = [], out = {};
const empty = page => page.locator('[data-hp=empty] hp-plan-converter-info');
const startPanel = page => page.locator('[data-hp=empty].first-plan');
const floors = page => page.locator('hp-dialog[data-kind=import]');
const writes = page => page.evaluate(() => window.firstSpaceFixture.calls.filter(m =>
  /houseplan\/(config\/set|layout\/(set|update|delete))/.test(m.type)).length);
async function start(options = {}) {
  const s = await launchPanelCold({ width: options.width || 1040, height: 900 }); sessions.push(s);
  s.requests = []; s.page.on('request', r => s.requests.push(r.url()));
  await mountFirstSpace(s.page, options); return s;
}
try {
  {
    const s = await launchPanelCold(); sessions.push(s);
    await s.page.route('**/hp-plan-converter-info-*.js', route => route.abort());
    await mountFirstSpace(s.page, { waitHint: false });
    await s.page.locator('[data-hp=import-floors]').click();
    await floors(s.page).waitFor();
    await floors(s.page).locator('input[type=checkbox]').first().uncheck();
    await floors(s.page).locator('input[type=checkbox]').last().uncheck();
    assert.ok(await floors(s.page).locator('[data-hp=dialog-confirm]').isDisabled());
    await floors(s.page).locator('[data-action=import-manual]').click();
    await s.page.locator('hp-dialog[data-kind=onboarding]').waitFor();
    await s.page.evaluate(() => window.__hpUiCapture?.('onboarding-space-dialog', 'hp-dialog[data-kind="onboarding"]'));
    // #998: first-install onboarding registers the shared select without the
    // full editor having been opened earlier in this browser.
    const choice=s.page.locator('hp-dialog[data-kind=onboarding] hp-settings-select').filter({visible:true}).first();
    const trigger=choice.locator('[data-hp=select-trigger]');
    await trigger.waitFor();
    const dimensions=await trigger.evaluate(el=>({height:el.getBoundingClientRect().height,radius:getComputedStyle(el).borderTopLeftRadius}));
    assert.deepEqual(dimensions,{height:44,radius:'8px'});
    await trigger.click();await choice.locator('[role=listbox]').waitFor();
    await s.page.keyboard.press('Escape');
    assert.ok(await s.page.locator('hp-dialog[data-kind=onboarding]').isVisible());
    assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    assert.equal(await writes(s.page), 0);
    out.failedHintRetainsFloorWorkflow = true;
  }
  for (const options of [{ writer: false, admin: false }, { writer: false }, { storage: false }, { transport: false },
    { writer: false, kiosk: true }]) {
    const { page, requests } = await start(options);
    assert.equal(await page.locator('[data-hp=create-space], [data-hp=import-backup]').count(), 0);
    assert.equal(await floors(page).count(), 0);
    assert.equal(await empty(page).count(), 1);
    if (options.storage === false)
      assert.match(await page.locator('[data-hp=empty]').innerText(), /Install the House Plan integration/);
    assert.ok(!requests.some(url => /houseplan-editor-runtime|houseplan-onboarding-runtime|settings-dialogs|hp-settings-select/.test(url)),
      'passive information must not load the editor/settings graph');
    assert.equal(await writes(page), 0);
  }
  out.rightsStorageAndKiosk = true;
  {
    const { page } = await start({ language: 'ru', width: 320, readError: 'coordinate_recovery_required', waitHint: false });
    const warning = page.locator('[data-hp=empty][role=alert]');
    await warning.waitFor();
    const message = await warning.innerText();
    assert.match(message, /Не удалось открыть сохранённый план/);
    assert.match(message, /Исходные данные сохранены/);
    assert.match(message, /Настройки → Система → Устранение проблем/);
    assert.doesNotMatch(message, /Установите интеграцию|Пространств пока нет/);
    assert.equal(await empty(page).count(), 0);
    assert.equal(await startPanel(page).count(), 0);
    const repairs = warning.getByRole('link', { name: 'Устранение проблем', exact: true });
    assert.equal(await repairs.getAttribute('href'), '/config/repairs');
    const initialUrl = page.url();
    await page.evaluate(() => {
      window.firstSpaceFixture.routes = [];
      window.addEventListener('location-changed', () => window.firstSpaceFixture.routes.push(location.pathname));
    });
    for (const activate of [() => repairs.click(), () => repairs.press('Enter')]) {
      await activate();
      assert.equal(page.url(), new URL('/config/repairs', initialUrl).href);
      assert.deepEqual(await page.evaluate(() => window.firstSpaceFixture.routes.splice(0)), ['/config/repairs']);
      await page.goBack();
      assert.equal(page.url(), initialUrl);
    }
    await page.evaluate(async () => {
      window.firstSpaceFixture.readError = null;
      await window.__card._loadFromServer();
    });
    await startPanel(page).waitFor();
    assert.equal(await warning.count(), 0);
    assert.equal(await writes(page), 0);
    out.planRecoveryClearsAfterSuccessfulRead = true;
  }
  {
    // A stable (even non-writable) HA context at both completions can hide
    // accidental coupling to its write lease. Hold the actual Retry request
    // across a context change while the passive empty-plan hint stays relevant.
    const s = await launchPanelCold(); sessions.push(s);
    await s.page.emulateMedia({ reducedMotion: 'reduce' });
    const attempts = [];
    let releaseRetry;
    const held = new Promise(resolve => { releaseRetry = resolve; });
    await s.page.route('**/hp-plan-converter-info-*.js*', async route => {
      const query = new URL(route.request().url()).search; attempts.push(query);
      if (!query) return route.fulfill({ status: 404, body: 'ordinary unavailable information module' });
      await held;
      return route.fallback();
    });
    await mountFirstSpace(s.page, { transport: false, admin: false, waitHint: false });
    const notice = s.page.locator('[data-hp="view-runtime-notice"]');
    const retry = notice.locator('[data-hp="view-runtime-retry"]');
    try {
      await Promise.all([
        s.page.waitForRequest(r => /\/hp-plan-converter-info-[^/?]+\.js\?/.test(r.url())),
        retry.click(),
      ]);
      const changed = await s.page.evaluate(async () => {
        const card = window.__card, before = card.planHost.authorityKey;
        card.hass = { ...card.hass, user: { ...card.hass.user, id: 'first-space-other-reader' } };
        await card.updateComplete;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return card.planHost.authorityKey !== before && !card.planHost.environment.connected;
      });
      assert.ok(changed, 'fixture must replace HA authority without gaining write transport');
      assert.ok(await notice.getByText('Plan converter information', { exact: true }).isVisible()
        && await notice.getAttribute('aria-hidden') !== 'true' && await retry.count() === 0,
      'in-flight informational Retry must keep the same recovery notice across an HA authority change');
    } finally { releaseRetry(); }
    await empty(s.page).locator('a').waitFor();
    await notice.waitFor({ state: 'detached' });
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0], ''); assert.ok(attempts[1]);
    assert.equal(await writes(s.page), 0);
    out.informationalRecoveryWithoutWriteTransport = true;
  }
  const { page, requests } = await start();
  assert.equal(await floors(page).count(), 0);
  const anchor = startPanel(page).locator('[data-hp=convert-space]');
  assert.equal(await anchor.getAttribute('href'), 'https://houseplan.tech/convert/');
  assert.equal(await anchor.getAttribute('target'), '_blank');
  assert.equal(await anchor.getAttribute('rel'), 'noopener noreferrer');
  assert.match(await anchor.innerText(), /Sweet Home 3D, Easy Floorplan, IFC, Picture Elements/);
  assert.ok(!requests.some(url => url.startsWith('https://houseplan.tech/convert/')), 'no converter prefetch');
  await page.context().route('https://houseplan.tech/convert/**', route => route.fulfill({ body: 'Synthetic converter destination' }));
  const popupPromise = page.waitForEvent('popup'); await anchor.focus(); await page.keyboard.press('Enter');
  const popup = await popupPromise; await popup.waitForLoadState();
  assert.equal(popup.url(), 'https://houseplan.tech/convert/'); await popup.close();
  assert.equal(await writes(page), 0);
  out.converterOpensOnlyOnActivation = true;
  const floorChoice = page.locator('[data-hp=import-floors]');
  await floorChoice.focus();
  await page.keyboard.press('Enter');
  await floors(page).waitFor();
  assert.equal(await floors(page).locator('a[href*="/convert"]').count(), 0);
  const selected = floors(page).locator('input[type=checkbox]');
  assert.equal(await floors(page).locator('input:checked').count(), 2);
  await selected.first().uncheck(); await selected.last().uncheck();
  assert.ok(await floors(page).locator('[data-hp=dialog-confirm]').isDisabled());
  await selected.last().check();
  assert.match(await floors(page).locator('[data-hp=dialog-confirm]').innerText(), /1/);
  await floors(page).locator('button.close').click(); await floors(page).waitFor({ state: 'detached' });
  assert.ok(await startPanel(page).isVisible());
  await page.waitForFunction(() => window.__card.renderRoot.querySelector('[data-hp=import-floors]')?.matches(':focus'));
  const traceChoice = page.locator('[data-hp=trace-space]');
  await traceChoice.focus();
  await page.keyboard.press('Enter');
  const trace = page.locator('hp-dialog[data-kind=onboarding]');
  await trace.waitFor();
  assert.ok(await trace.locator('input[name=plansrc][data-value=file]').isChecked());
  await trace.locator('button.close').click();
  await trace.waitFor({ state: 'detached' });
  assert.ok(await startPanel(page).isVisible());
  await page.waitForFunction(() => window.__card.renderRoot.querySelector('[data-hp=trace-space]')?.matches(':focus'));
  assert.equal(await writes(page), 0);
  out.cancelDoesNotWrite = true;
  assert.ok(await page.evaluate(async () => {
    const card = window.__card;
    card._loadOk = false;
    card.requestUpdate();
    try {
      await card.updateComplete;
      const empty = card.renderRoot.querySelector('[data-hp=empty]');
      return !!empty && !empty.querySelector('.muted, button');
    } finally {
      card._loadOk = true;
      card.requestUpdate();
      await card.updateComplete;
    }
  }), 'reload of an empty installation has neither a read-only warning nor setup actions');
  // Ordinary backend subscription inputs: a restored/created plan hides the hint;
  // deletion of the last space restores it, with no first-visit storage flag.
  for (const spaces of [[{ id: 'restored', title: 'Restored', coordinate_version: 1, rooms: [] }], []]) {
    await page.evaluate(spaces => {
      const f = window.firstSpaceFixture; f.config.spaces = spaces;
      let rev; do { rev = window.__pushServerConfig(f.config); } while (rev <= window.__card._cfgRev);
    }, spaces);
    await page.waitForFunction(n => window.__card._model.length === n, spaces.length);
    assert.equal(await startPanel(page).count(), spaces.length ? 0 : 1);
  }
  out.currentEmptyLifecycle = true;
  for (const language of UI_LANGUAGES) {
    const s = await start({ writer: false, admin: false, language, width: 320 });
    const info = empty(s.page); await info.locator('a').waitFor();
    await s.page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await info.locator('a').evaluate(e => getComputedStyle(e).transitionDuration), '0s');
    const first = await info.locator('p').innerText();
    assert.ok(first.includes('Sweet Home 3D (.sh3d)') && first.includes('Easy Floorplan (YAML / JSON)'));
    await info.evaluate(e => { e.formats = [...e.formats, { name: 'Very long future format with a descriptive name', extensions: ['.extra', '.second'] }]; });
    await s.page.waitForFunction(() => window.__card.renderRoot.querySelector('hp-plan-converter-info').shadowRoot.textContent.includes('.extra'));
    const size = await info.evaluate(e => ({ w: e.clientWidth, content: e.scrollWidth, h: e.offsetHeight }));
    assert.ok(size.w <= 320 && size.content <= size.w && size.h > 42, JSON.stringify(size));
    assert.equal(await writes(s.page), 0);
  }
  out.everyLocaleAndFutureFormatsWrap = true;
  for (const language of UI_LANGUAGES) {
    const s = await start({ language, width: 390, floors: false });
    const panel = startPanel(s.page);
    const entries = await panel.locator('.start-choice').evaluateAll(nodes =>
      nodes.map(node => [node.dataset.hp, node.clientWidth, node.scrollWidth, node.textContent.trim().length]));
    assert.deepEqual(entries.map(row => row[0]), ['create-space', 'trace-space', 'convert-space', 'example-space']);
    assert.ok(entries.every(([, visible, scroll, label]) => visible > 0 && scroll <= visible && label > 0));
    assert.equal(await panel.locator('[data-hp=import-floors]').count(), 0);
    assert.equal(await writes(s.page), 0);
  }
  out.narrowFirstPlanFitsEveryLanguage = true;
  for (const [key, value] of Object.entries(out)) check(key, value);
} finally {
  for (const session of sessions) await finish(session.browser, out);
}

