// Synthetic HA forecast transport; real product summary/editor rendering and lifecycle.
import { launch, check, finish } from './serve.mjs';
import { mkdirSync } from 'node:fs';
import { mdiWeatherCloudy, mdiWeatherPartlyCloudy, mdiWeatherRainy } from '@mdi/js';
const { page, browser } = await launch({ width: 1280, height: 720 });
// Date is fixed; timers/rAF remain real. Moscow is already on November 5.
await page.clock.setFixedTime(new Date('2026-11-04T21:30:00Z'));
mkdirSync('output/issue1174', { recursive: true });
try {
  await page.waitForFunction(() => !!window.__card?._serverCfg && !!window.__card?.shadowRoot?.querySelector('.summary-control'));
  await page.evaluate(async icons => {
    const card = window.__card, root = () => card.shadowRoot;
    Object.assign(window.__ICONS, icons);
    document.querySelector('#host').style.cssText = 'width:1280px;padding:0;margin:0';
    for (const [key, value] of Object.entries({ '--card-background-color': '#1e1e1e', '--ha-card-background': '#1e1e1e',
      '--secondary-background-color': '#1e1e1e', '--primary-text-color': '#e1e1e1', '--secondary-text-color': '#aaa', '--divider-color': '#383838', '--primary-color': '#64b5f6' })) card.style.setProperty(key, value);
    const settle = async () => { await card.updateComplete; await new Promise(requestAnimationFrame); await card.updateComplete;
      await root().querySelector('hp-summary-weather')?.updateComplete; };
    card.setConfig({ ...card._config, language: 'ru', kiosk: false });
    card.narrow = false;
    const subscriptions = [], opened = [], writes = [];
    const weather = { state: 'cloudy', attributes: { friendly_name: 'Дом', temperature: 8, apparent_temperature: 6,
      temperature_unit: '°C', wind_speed: 3.2, wind_speed_unit: 'm/s', wind_bearing: 225, humidity: 76, supported_features: 1 } };
    const originalCallWS = card.hass.callWS, connection = card.hass.connection;
    const originalSubscribeMessage = connection.subscribeMessage.bind(connection);
    // Keep the original connection/subscribeEvents and its real fixture store:
    // config events, CAS and Save ACK must still flow through normal adoption.
    connection.subscribeMessage = (callback, message) => {
      if (message.type !== 'weather/subscribe_forecast') return originalSubscribeMessage(callback, message);
      const sub = { callback, message, released: false }; subscriptions.push(sub);
      return Promise.resolve(() => { sub.released = true; });
    };
    card.hass = { ...card.hass, connection, language: 'ru', locale: { language: 'ru', number_format: 'decimal_comma' },
      formatEntityState: state => ({ cloudy: 'Облачно', sunny: 'Солнечно' })[state.state] || state.state,
      callWS: async message => {
        const reply = await originalCallWS(message);
        if (message.type === 'houseplan/config/set') writes.push(structuredClone(message.config));
        return message.type === 'houseplan/config/get' ? { ...reply, summary_panel_api: 1 } : reply;
      },
      config: { ...card.hass.config, time_zone: 'Europe/Moscow', unit_system: { temperature: '°C' } },
      states: { ...card.hass.states, 'weather.lab_home': weather } };
    root().addEventListener('hass-more-info', event => opened.push(event.detail.entityId));
    await window.__hpTest.setServerConfig(cfg => {
      cfg.settings = { ...cfg.settings, summary_panel: { version: 1, title: 'Обзор дома', show_on_mobile: true,
        blocks: [], weather: { enabled: true, entity_id: 'weather.lab_home' } } };
    });
    await settle();
    const toggle = root().querySelector('[data-hp="summary-toggle"]');
    if (toggle?.getAttribute('aria-pressed') !== 'true') toggle?.click();
    await settle();
    window.__weather1174 = { card, root, settle, weather, subscriptions, opened, writes,
      widget: () => root().querySelector('hp-summary-weather'),
      set: async values => { card.hass = { ...card.hass, states: { ...card.hass.states, ...values } }; await settle(); },
      config: async weatherConfig => {
        await window.__hpTest.waitForWrites();
        await window.__hpTest.setServerConfig(cfg => { cfg.settings.summary_panel.weather = weatherConfig; });
        await settle();
      },
    };
  }, { 'mdi:weather-cloudy': mdiWeatherCloudy, 'mdi:weather-partly-cloudy': mdiWeatherPartlyCloudy, 'mdi:weather-rainy': mdiWeatherRainy });
  await page.waitForFunction(() => window.__weather1174.widget()?.textContent.includes('+8°'));
  check('weather works as the only panel content', await page.evaluate(() => {
    const f = window.__weather1174;
    return !f.root().querySelector('.summary-empty') && f.subscriptions.length === 1
      && f.widget().textContent.includes('Ветер юго-западный') && f.widget().textContent.includes('3,2 м/с');
  }));
  await page.evaluate(async () => {
    const f = window.__weather1174;
    const day = n => { const date = new Date('2026-11-05T12:00:00Z'); date.setUTCDate(date.getUTCDate() + n); return date.toISOString(); };
    f.subscriptions[0].callback({ type: 'daily', forecast: [
      { datetime: day(0), temperature: 10, templow: 4, condition: 'partlycloudy' },
      { datetime: day(1), temperature: 7, templow: 3, condition: 'rainy' },
      { datetime: day(2), temperature: 9, templow: 5, condition: 'cloudy' },
    ] }); await f.settle();
  });
  check('daily forecast shows three ordered days', await page.locator('hp-summary-weather .summary-weather-forecast > span').count() === 3);
  check('weather values remain in the accessible button name', await page.getByRole('button', { name: /\+8°.*Облачно.*Влажность/ }).count() === 1);
  check('document hide releases subscription and return restores a fresh forecast without toggling panel', await page.evaluate(async () => {
    const f = window.__weather1174, before = f.subscriptions.length, previous = f.subscriptions.at(-1);
    let visibility = 'hidden';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    document.dispatchEvent(new Event('visibilitychange')); await f.settle();
    const hidden = previous.released && f.subscriptions.length === before;
    visibility = 'visible'; document.dispatchEvent(new Event('visibilitychange')); await f.settle();
    const next = f.subscriptions.at(-1);
    next.callback({ type: 'daily', forecast: [
      { datetime: new Date().toISOString(), temperature: 10, templow: 4, condition: 'partlycloudy' },
    ] }); await f.settle();
    const restored = hidden && f.subscriptions.length === before + 1 && f.widget().textContent.includes('+10°');
    // Restore the full three-day fixture for visual evidence.
    const now = new Date('2026-11-05T12:00:00Z');
    next.callback({ type: 'daily', forecast: [10, 7, 9].map((temperature, i) => {
      const date = new Date(now); date.setUTCDate(date.getUTCDate() + i);
      return { datetime: date.toISOString(), temperature, templow: [4, 3, 5][i], condition: ['partlycloudy', 'rainy', 'cloudy'][i] };
    }) }); await f.settle();
    delete document.visibilityState;
    return restored;
  }));
  check('approved composition: square upper hover corners, matching separator rhythm and 3 columns', await page.evaluate(() => {
    const widget = window.__weather1174.widget(), action = getComputedStyle(widget.querySelector('button'));
    const wind = widget.querySelectorAll('.summary-weather-meta > span')[1].getBoundingClientRect();
    const humidity = widget.querySelectorAll('.summary-weather-meta > span')[2].getBoundingClientRect();
    const forecast = widget.querySelector('.summary-weather-forecast').getBoundingClientRect();
    return action.borderTopLeftRadius === '0px' && action.borderTopRightRadius === '0px'
      && parseFloat(action.borderBottomLeftRadius) > 0 && Math.abs(forecast.top - humidity.bottom) < 1
      && wind.height === humidity.height && getComputedStyle(widget.querySelector('.summary-weather-forecast')).paddingTop === '12px';
  }));
  await page.locator('hp-summary-weather').screenshot({ path: 'output/issue1174/weather-widget.png' });
  await page.screenshot({ path: 'output/issue1174/weather-only.png' });
  await page.locator('hp-summary-weather button').click();
  check('weather opens its own HA more-info', await page.evaluate(() => window.__weather1174.opened.at(-1) === 'weather.lab_home'));
  // #1270: a previous scene's after-paint continuity commit can legitimately
  // render the parent. Finish that scene before measuring the weather tick;
  // every render caused during the measured update still counts.
  await page.waitForFunction(() => window.__card._continuity.state === 'steady'
    && !window.__card._continuity.overlayVisible, undefined, { timeout: 5000 });
  await page.evaluate(() => window.__weather1174.settle());
  check('current weather and forecast updates do not rerender the parent plan', await page.evaluate(async () => {
    const f = window.__weather1174, card = f.card;
    const render = card.render; let renders = 0;
    card.render = function (...args) { renders++; return render.apply(this, args); };
    await f.set({ 'weather.lab_home': { ...f.weather, attributes: { ...f.weather.attributes, temperature: 9 } } });
    f.subscriptions.at(-1).callback({ type: 'daily', forecast: [] }); await f.settle();
    card.render = render;
    return renders === 0 && f.widget().textContent.includes('+9°');
  }));
  check('absent values are omitted, zero is retained, Fahrenheit and west bearing render correctly', await page.evaluate(async () => {
    const f = window.__weather1174;
    await f.set({ 'weather.lab_home': { state: 'sunny', attributes: { temperature: 32, temperature_unit: '°F',
      humidity: 0, wind_bearing: 270 } } });
    const text = f.widget().textContent;
    return text.includes('+32°F') && text.includes('0%') && text.includes('Ветер западный') && !text.includes('Ощущается');
  }));
  check('unavailable and deleted sources never silently switch to another location', await page.evaluate(async () => {
    const f = window.__weather1174;
    await f.set({ 'weather.lab_home': { state: 'unavailable' }, 'weather.lab_country': f.weather });
    const unavailable = f.widget().textContent.includes('Погода временно недоступна');
    const states = { ...f.card.hass.states }; delete states['weather.lab_home'];
    f.card.hass = { ...f.card.hass, states }; await f.settle();
    return unavailable && !f.widget().textContent.includes('+8°') && f.widget().textContent.includes('удал');
  }));
  await page.evaluate(async () => {
    const f = window.__weather1174;
    await f.set({ 'weather.lab_home': f.weather });
    await f.card._summary.openDialog(); await f.settle();
  });
  await page.waitForSelector('[data-field="summary-weather-enabled"]');
  await page.evaluate(async () => { await Promise.all(window.__weather1174.root().querySelector('hp-dialog').getAnimations({ subtree: true }).filter(a => a.effect?.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))); });
  await page.screenshot({ path: 'output/issue1174/weather-settings.png' });
  const picker = page.locator('[data-field="summary-weather-entity"]');
  await picker.selectOption('weather.lab_country');
  const checkbox = page.locator('[data-field="summary-weather-enabled"]');
  await checkbox.uncheck();
  check('hidden weather widget keeps the lighting source picker', await picker.isVisible());
  await picker.selectOption('weather.lab_home');
  check('selecting a lighting source does not enable the widget', !await checkbox.isChecked());
  await picker.selectOption('weather.lab_country');
  await checkbox.check();
  check('reenabling restores explicit source', await picker.inputValue() === 'weather.lab_country');
  await page.evaluate(async () => {
    const f = window.__weather1174;
    f.root().querySelector('hp-dialog[data-kind="summary"] [data-hp="dialog-confirm"]')?.click(); await f.settle();
    await window.__hpTest.waitForWrites(); await f.settle();
  });
  // Saving through the real summary handler; the isolated server stub records its wire body.
  check('selected weather source is saved in the configuration', await page.evaluate(() =>
    window.__weather1174.writes.at(-1)?.settings.summary_panel.weather.entity_id === 'weather.lab_country'));
  check('hide releases forecast and late replies cannot revive it', await page.evaluate(async () => {
    const f = window.__weather1174;
    await f.config({ enabled: true, entity_id: 'weather.lab_home' });
    f.root().querySelector('[data-hp="summary-toggle"]')?.click(); await f.settle();
    f.subscriptions.forEach(sub => sub.callback({ type: 'daily', forecast: [{ datetime: new Date().toISOString(), temperature: 999 }] }));
    await f.settle();
    return f.subscriptions.every(sub => sub.released) && !f.root().querySelector('.summary-overlay[aria-hidden="false"]');
  }));
  check('#1243: one localized heading follows visible content without rewriting the saved title', await page.evaluate(async () => {
    const f = window.__weather1174, card = f.card;
    if (f.root().querySelector('[data-hp="summary-toggle"]')?.getAttribute('aria-pressed') !== 'true') f.root().querySelector('[data-hp="summary-toggle"]')?.click();
    await f.config({ enabled: true, entity_id: 'weather.lab_home' }); await f.set({ 'weather.lab_home': f.weather });
    const refresh = async blocks => {
      await window.__hpTest.waitForWrites();
      await window.__hpTest.setServerConfig(cfg => { cfg.settings.summary_panel.blocks = structuredClone(blocks); });
      await f.settle();
      const deadline = performance.now() + 5000;
      while (['warm', 'cold'].includes(card._syncDangerConfirmLocaleGate())) {
        if (performance.now() > deadline) throw Error('locale did not become ready');
        await new Promise(requestAnimationFrame);
      }
      await f.settle();
    };
    const hidden = { id: 'other', title: 'Other', visible: true, scope: { type: 'space', space_id: 'another-space' }, values: [] };
    for (const [lang, title] of [['ru', 'Погода'], ['en', 'Weather'], ['de', 'Wetter'], ['fr', 'Météo']]) {
      card.setConfig({ ...card._config, language: lang });
      for (const narrow of [false, true]) {
        card.narrow = narrow;
        await refresh([hidden]);
        const panel = () => f.root().querySelector('[data-hp="summary-panel"]');
        const mismatch = phase => Error(`${lang}/${narrow}/${phase}: ${JSON.stringify({
          title: panel()?.querySelector('h2')?.textContent, weatherHeading: f.widget()?.querySelector('h3')?.textContent,
          weatherText: f.widget()?.textContent, blocks: card._settings.summary_panel.blocks,
          config: card._summary.config(), presentation: card._summary.presentation.phase,
          pending: card._read.pending, busy: card._read.busy, language: card._config.language,
        })}`);
        // Parent geometry/ResizeObserver and child Lit updates can enqueue one
        // another after the fixture's single-rAF settle. Observe the requested
        // final heading, not an arbitrary intermediate frame. Keep the same
        // bounded readiness deadline as locale loading above; never suppress
        // a wrong final heading or mutate the product to make this check pass.
        const ready = async (predicate, phase) => {
          const deadline = performance.now() + 5000;
          while (!predicate()) {
            if (performance.now() > deadline) throw mismatch(phase);
            await new Promise(requestAnimationFrame); await f.settle();
          }
        };
        if (panel()?.querySelector('h2')?.textContent !== title || panel()?.getAttribute('aria-label') !== title
          || f.widget()?.querySelector('h3') || f.root().querySelector('.summary-measure h2')?.textContent !== title) throw Error(`${lang}/${narrow}: ${JSON.stringify({ title: panel()?.querySelector('h2')?.textContent, aria: panel()?.getAttribute('aria-label'), widget: f.widget()?.querySelector('h3')?.textContent, measure: f.root().querySelector('.summary-measure h2')?.textContent, language: card._config.language, blocks:card._settings.summary_panel.blocks, mode:card._mode, sources: [...f.root().querySelectorAll('hp-summary-weather')].map(x=>({language:x.language, heading:x.showHeading})), current:card._summary.config() })}`);
        await f.set({ 'weather.lab_home': { ...f.weather, state: 'unavailable' } });
        await ready(() => !f.widget()?.querySelector('h3') && !!f.widget()?.textContent, 'unavailable');
        await f.set({ 'weather.lab_home': undefined });
        await ready(() => !f.widget()?.querySelector('h3') && !!f.widget()?.textContent, 'missing');
        await f.set({ 'weather.lab_home': f.weather });
        await refresh([{ ...hidden, scope: { type: 'all' } }]);
        await ready(() => panel()?.querySelector('h2')?.textContent === 'Обзор дома'
          && f.widget()?.querySelector('h3')?.textContent === title, 'mixed');
        const saved = (await card.hass.callWS({ type: 'houseplan/config/get' })).config.settings.summary_panel;
        if (card._settings.summary_panel.title !== 'Обзор дома' || saved.title !== 'Обзор дома'
          || saved.blocks.length !== 1 || saved.blocks[0].scope.type !== 'all') throw mismatch('saved-title');
      }
    }
    card.setConfig({ ...card._config, language: 'ru' }); card.narrow = false;
    await refresh([]);
    return true;
  }));
} finally { await finish(browser); }
