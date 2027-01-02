import assert from 'node:assert/strict';
import { launchPanelCold, checkAll, finish } from './serve.mjs';

const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#498"/></svg>';

async function coldStart(name, statuses, manual) {
  const { page, browser } = await launchPanelCold();
  const path = '/api/houseplan/content/plans/_/' + name + '.svg';
  const seen = [];
  try {
    await page.route('**' + path + '?authSig=*', route => {
      const code = statuses[seen.length] ?? 500;
      seen.push(code);
      return route.fulfill({ status: code, contentType: 'image/svg+xml',
        headers: { 'cache-control': 'no-store' }, body: code === 200 ? svg : '' });
    });
    await page.evaluate(async () => {
      customElements.define('home-assistant', class extends HTMLElement {});
      const root = document.createElement('home-assistant');
      root.hass = { locale: { language: 'en' } };
      document.body.append(root);
      await import('/assets/houseplan-card.js');
    });
    await page.waitForFunction(() => !!customElements.get('houseplan-space-card'), undefined, { timeout: 8000 });
    await page.evaluate(path => {
      if (document.querySelector('houseplan-card')) throw Error('A full card seeded the static fixture');
      const hass = window.__mkHass();
      const card = document.createElement('houseplan-space-card');
      card.setConfig({ type: 'custom:houseplan-space-card', space: 'f1' });
      let configUnavailable = path.endsWith('/cold-temporary.svg');
      card.hass = { ...hass, callWS: async message => {
        if (message.type === 'houseplan/config/get' && configUnavailable) {
          configUnavailable = false;
          throw Error('HA integration is still starting');
        }
        if (message.type === 'houseplan/content/sign') {
          return { urls: Object.fromEntries(message.paths.map(candidate => [candidate, candidate + '?authSig=cold'])) };
        }
        const result = await hass.callWS(message);
        if (message.type !== 'houseplan/config/get') return result;
        const config = structuredClone(result.config);
        config.spaces.find(space => space.id === 'f1').plan_url = path;
        return { ...result, config };
      } };
      document.querySelector('#host').append(card);
    }, path);

    const card = page.locator('houseplan-space-card');
    const retry = card.locator('.hp-static-error button');
    await retry.waitFor({ state: 'visible', timeout: 9000 }).catch(async error => {
      const probe = await card.evaluate(host => {
        const cache = host._signer.shared;
        return { snap: !!host._snap?.config, loaded: host._loadedOnce, loading: host._loading,
          frame: host._continuity.hasCompleteFrame, state: host._continuity.state,
          failures: cache?.failures.size, temporary: [...(cache?.temporaryImages.values() ?? [])]
            .map(({ attempt, exhausted, late }) => ({ attempt, exhausted, late })),
          signed: cache?.signed.size, trace: host.houseplanContinuityTrace().slice(-8).map(item => item.event),
          note: host.renderRoot.querySelector('ha-card')?.textContent.trim().slice(0, 100) };
      });
      throw Error(name + ' cold error did not expose Retry: ' + JSON.stringify({ seen, probe }), { cause: error });
    });
    assert.deepEqual(seen, statuses.slice(0, -1), 'the cold error appears before a successful download');
    assert.equal(await card.evaluate(host => !host._snap?.config && !host._continuity.hasCompleteFrame
      && host._continuity.awaitingAssetRecovery), true, 'the test has no previously accepted configuration or frame');
    if (manual) await retry.click();
    await page.waitForFunction(path => {
      const card = document.querySelector('houseplan-space-card');
      const stage = card?.renderRoot.querySelector('.hp-static-stage');
      return card?._backdropRaw() === path && card._continuity.state === 'steady'
        && card._continuity.hasCompleteFrame && !card._continuity.overlayBlocksInteraction
        && !card.renderRoot.querySelector('.recoveryoverlay') && stage && !stage.closest('[inert]');
    }, path, { timeout: 22000 });
    assert.deepEqual(seen, statuses);
    checkAll({ [name]: true });
  } finally { await finish(browser); }
}

await coldStart('cold-temporary', [503, 503, 503, 200], false);
await coldStart('cold-manual', [403, 200], true);
