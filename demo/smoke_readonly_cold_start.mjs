// #131: a read-only HA session may read the House Plan snapshot while HA
// rejects event subscriptions. #2009: such a session listens through the
// integration's own command and never asks HA for the refused events. The initial frame must still select one exact
// space and render every raw-space layer before any user click.
import { launch, checkAll, finish } from './serve.mjs';
import { makeVisualMatrixFixture } from './fixtures/visual-matrix.mjs';

const fixture = makeVisualMatrixFixture();
const { page, browser } = await launch({ width: 820, height: 760 });

const result = await page.evaluate(async (rawFixture) => {
  const out = {};
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const HP = customElements.get('houseplan-card');
  const host = document.getElementById('host');
  window.__card.remove();
  HP._warmBootReset?.();
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('houseplan_card_')) localStorage.removeItem(key);
  }
  history.replaceState(null, '', '/demo.html');

  const fixture = structuredClone(rawFixture);
  const lighting = fixture.config.spaces.find((space) => space.id === 'golden-lighting');
  const geometry = fixture.config.spaces.find((space) => space.id === 'golden-geometry');
  lighting.id = 'home';
  lighting.title = 'Home';
  lighting.settings = {
    ...lighting.settings,
    fill_mode: 'custom',
    custom_fill: { c: '#cdbb96', a: 0.42 },
    glow_enabled: true,
    show_borders: true,
  };
  lighting.decor = [{
    id: 'readonly-furniture', kind: 'rect', x: 0.16, y: 0.18, w: 0.12, h: 0.08,
    color: '#8d6e63', opacity: 1, width_cm: 2, fill: true,
    fill_color: '#bcaaa4', fill_opacity: 1,
  }];
  geometry.id = 'upstairs';
  geometry.title = 'Upstairs';
  fixture.config.spaces = [lighting, geometry];
  fixture.config.settings.known_devices = Object.keys(fixture.devices).sort();
  fixture.config.markers.push({
    id: 'golden-light-one', binding: 'device:golden-light-one', display: 'value',
  });
  fixture.layout = Object.fromEntries(Object.entries(fixture.layout).map(([id, pos]) => [
    id,
    { ...pos, s: pos.s === 'golden-lighting' ? 'home' : pos.s === 'golden-geometry' ? 'upstairs' : pos.s },
  ]));

  const base = window.__mkHass();
  const makeHass = (subscriptionMode = 'partial') => {
    const calls = { configGets: 0, configSets: 0, layoutGets: 0, trailGets: 0, events: {}, refused: [], unsubscribed: [] };
    const receivers = new Map(), socket = new EventTarget();
    const connection = {
      connected: true,
      addEventListener: (type, listener) => socket.addEventListener(type, listener),
      removeEventListener: (type, listener) => socket.removeEventListener(type, listener),
      subscribeEvents: async (_callback, event) => {
        if (String(event).startsWith('houseplan_')) {
          calls.refused.push(event);
          throw new Error('unauthorized');
        }
        return () => {};
      },
      subscribeMessage: async (callback, message) => {
        if (message.type !== 'houseplan/events/subscribe') return () => {};
        const { event } = message;
        calls.events[event] = (calls.events[event] || 0) + 1;
        if (!connection.registered || subscriptionMode === 'reject-all' || (subscriptionMode === 'partial'
            && (event === 'houseplan_config_updated' || event === 'houseplan_trail_updated'))) {
          throw Object.assign(new Error('Unknown command.'), { code: 'unknown_command' });
        }
        const listeners = receivers.get(event) || new Set();
        receivers.set(event, listeners.add(callback));
        return () => { listeners.delete(callback); calls.unsubscribed.push(event); };
      },
      registered: true,
    };
    const server = { config: structuredClone(fixture.config), layout: structuredClone(fixture.layout), rev: 131, layoutRev: 131, off: [], lampRev: 0 };
    const emit = (event, data) => { for (const listener of [...receivers.get(event) || []]) listener({ data }); };
    const fire = (type) => socket.dispatchEvent(new Event(type));
    const hass = {
      ...base,
      user: { id: 'readonly', name: 'Readonly', is_admin: false },
      devices: fixture.devices,
      entities: fixture.entities,
      areas: fixture.areas,
      states: fixture.states,
      connection,
      callWS: async (message) => {
        if (message.type === 'houseplan/config/get') {
          calls.configGets += 1;
          if (!connection.registered) throw Object.assign(new Error('Unknown command.'), { code: 'unknown_command' });
          return { config: structuredClone(server.config), rev: server.rev, can_write: false,
            virtual_lights: { rev: server.lampRev, config_rev: server.rev, off: [...server.off] } };
        }
        if (message.type === 'houseplan/config/set') {
          calls.configSets += 1;
          const error = new Error('Only administrators may edit the configuration');
          error.code = 'unauthorized';
          throw error;
        }
        if (message.type === 'houseplan/layout/get') {
          calls.layoutGets += 1;
          if (!connection.registered) throw Object.assign(new Error('Unknown command.'), { code: 'unknown_command' });
          return { layout: structuredClone(server.layout), rev: server.layoutRev };
        }
        if (message.type === 'houseplan/trail/get') { calls.trailGets += 1; return { trails: {} }; }
        if (message.type === 'config/device_registry/list') return Object.values(fixture.devices);
        if (message.type === 'config/entity_registry/list') return Object.values(fixture.entities);
        if (message.type === 'config_entries/get') {
          return [{ entry_id: 'golden_entry', domain: 'houseplan_golden', title: 'Golden' }];
        }
        if (message.type === 'manifest/list') {
          return [{ domain: 'houseplan_golden', name: 'Golden' }];
        }
        return { ok: true };
      },
    };
    return { hass, calls, server, emit, fire, receivers, connection };
  };

  const layerSnapshot = (card) => {
    const root = card.shadowRoot || card.renderRoot;
    return {
      exactSpace: card._curSpaceCfg?.id || null,
      activeSpace: root.querySelector('[data-hp="space-select-value"]')?.value
        || root.querySelector('[data-hp="space-tab"].active')?.getAttribute('data-id') || null,
      rooms: root.querySelectorAll('[data-hp="room"]').length,
      decor: root.querySelectorAll('[data-hp="decor"]').length,
      walls: root.querySelectorAll('.wallbodies .wallbody-fill').length,
      glow: root.querySelectorAll('.glow-spot').length,
      devices: root.querySelectorAll('[data-hp="device"]').length,
      values: root.querySelectorAll('[data-hp="device"] .valtext').length,
    };
  };
  const complete = (snapshot) => snapshot.exactSpace === 'home'
    && snapshot.activeSpace === 'home' && snapshot.rooms > 0 && snapshot.decor > 0
    && snapshot.walls > 0 && snapshot.glow > 0 && snapshot.devices > 0 && snapshot.values > 0;
  const waitForCard = async (card, calls, kiosk = false) => {
    const until = performance.now() + 9000;
    while (performance.now() < until) {
      const snapshot = layerSnapshot(card);
      const allSubscriptionsTried = ['houseplan_config_updated', 'houseplan_trail_updated', 'houseplan_layout_updated']
        .every((event) => calls.events[event] === 1);
      if (card._loadOk && !card._loading && card._booting === false
          && allSubscriptionsTried && complete({
            ...snapshot,
            activeSpace: kiosk ? 'home' : snapshot.activeSpace,
          })) return snapshot;
      await sleep(25);
    }
    throw new Error(`readonly card did not settle: ${JSON.stringify({
      state: layerSnapshot(card), calls, space: card._space, loadOk: card._loadOk,
    })}`);
  };
  const mount = async (title, options = {}) => {
    const runtime = makeHass(options.subscriptionMode);
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', title, kiosk: !!options.kiosk });
    host.appendChild(card);
    card.hass = runtime.hass;
    const snapshot = await waitForCard(card, runtime.calls, !!options.kiosk);
    return { card, snapshot, ...runtime };
  };

  const cold = await mount('Readonly cold start');
  const initialConfigReads = cold.calls.configGets;
  out.coldStartsOneMandatoryPair = initialConfigReads > 0 && cold.calls.layoutGets === 1;
  out.coldSelectsExactSpace = cold.card._space === 'home'
    && cold.snapshot.exactSpace === 'home' && cold.snapshot.activeSpace === 'home';
  out.coldRendersAllSpatialLayers = complete(cold.snapshot);
  out.readOnlyStaysReadOnly = cold.card._canEdit === false
    && !(cold.card.shadowRoot || cold.card.renderRoot).querySelector('.modetab');
  out.allSubscriptionsAttempted = ['houseplan_config_updated', 'houseplan_trail_updated', 'houseplan_layout_updated']
    .every((event) => cold.calls.events[event] === 1);
  out.allowedSubscriptionAdopted = typeof cold.card._unsubLayout === 'function'
    && !cold.card._unsubCfg && !cold.card._unsubTrail;
  out.cacheWritten = !!localStorage.getItem('houseplan_card_cfg_v2');
  const beforeClick = layerSnapshot(cold.card);
  cold.card._pickSpace('home');
  await cold.card.updateComplete;
  out.activeTabClickIsNoop = JSON.stringify(layerSnapshot(cold.card)) === JSON.stringify(beforeClick);
  await sleep(700);
  // #1052: direct-LQI capability is an independent initial config read.
  // Neither failed subscriptions nor the active-tab click may add another read.
  out.optionalFailureNoFullRetry = cold.calls.configGets === initialConfigReads
    && cold.calls.layoutGets === 1;

  const readonlyToasts = [];
  cold.card._showToast = (message) => { readonlyToasts.push(message); };
  const addedDeviceId = 'readonly-added-light';
  const addedEntityId = 'light.readonly_added_light';
  cold.card.hass = {
    ...cold.card.hass,
    devices: {
      ...cold.card.hass.devices,
      [addedDeviceId]: {
        id: addedDeviceId,
        name: 'Readonly added light',
        model: 'READONLY-NEW',
        area_id: 'golden_light_left',
        identifiers: [['houseplan_golden', addedDeviceId]],
        config_entries: ['golden_entry'],
        entry_type: null,
        via_device_id: null,
        disabled_by: null,
      },
    },
    entities: {
      ...cold.card.hass.entities,
      [addedEntityId]: {
        entity_id: addedEntityId,
        device_id: addedDeviceId,
        platform: 'houseplan_golden',
        config_entry_id: 'golden_entry',
        disabled_by: null,
      },
    },
    states: {
      ...cold.card.hass.states,
      [addedEntityId]: {
        entity_id: addedEntityId,
        state: 'off',
        attributes: { friendly_name: 'Readonly added light' },
      },
    },
  };
  await cold.card.updateComplete;
  await sleep(700);
  out.readonlyNewDeviceDoesNotWrite = cold.calls.configSets === 0;
  out.readonlyNewDeviceDoesNotToast = readonlyToasts.length === 0;
  out.readonlyKnownDevicesStayAuthoritative = !cold.card._settings.known_devices.includes(addedDeviceId);
  cold.card.remove();
  for (let i = 0; i < 160 && !cold.calls.unsubscribed.includes('houseplan_layout_updated'); i++) await sleep(20);
  out.successfulSubscriptionCleanedUp = cold.calls.unsubscribed.includes('houseplan_layout_updated');

  const warm = await mount('Readonly cold start');
  out.warmRemountKeepsCompleteSpace = complete(warm.snapshot) && warm.card._space === 'home';
  warm.card.remove();
  await sleep(20);

  HP._warmBootReset?.();
  const reload = await mount('Readonly simulated reload');
  out.cachedReloadKeepsCompleteSpace = complete(reload.snapshot) && reload.card._space === 'home';
  reload.card.remove();
  await sleep(20);

  HP._warmBootReset?.();
  localStorage.removeItem('houseplan_card_cfg_v2');
  localStorage.removeItem('houseplan_card_nav_v1');
  const kiosk = await mount('Readonly cold kiosk', { kiosk: true, subscriptionMode: 'reject-all' });
  const kioskRoot = kiosk.card.shadowRoot || kiosk.card.renderRoot;
  out.coldKioskCompleteWithoutHeaderAction = kiosk.card._space === 'home'
    && kiosk.snapshot.exactSpace === 'home' && kiosk.snapshot.rooms > 0
    && kiosk.snapshot.decor > 0 && kiosk.snapshot.walls > 0 && kiosk.snapshot.glow > 0
    && kiosk.snapshot.devices > 0 && getComputedStyle(kioskRoot.querySelector('.hdr')).display === 'none';
  out.kioskCacheWritten = !!localStorage.getItem('houseplan_card_cfg_v2');
  kiosk.card.remove();

  // #2009: an open plan follows changes made elsewhere.
  const until = async (test) => {
    for (let i = 0; i < 400; i++) { if (test()) return true; await sleep(20); }
    return false;
  };
  HP._warmBootReset?.();
  const live = await mount('Readonly live', { subscriptionMode: 'accept' });
  const { card, calls, server, emit, fire, receivers, connection } = live;
  const small = document.createElement('houseplan-space-card');
  small.setConfig({ type: 'custom:houseplan-space-card', space: 'home', show_button: false });
  small.hass = live.hass;
  host.appendChild(small);
  const events = ['houseplan_config_updated', 'houseplan_layout_updated', 'houseplan_virtual_light_updated'];
  const listening = () => events.every((event) => receivers.get(event)?.size === 2)
    && receivers.get('houseplan_trail_updated')?.size === 1;
  out.bothCardsListen = await until(() => listening() && small._snap?.rev === 131);
  const rename = (title) => {
    server.config.spaces[0].title = title; server.rev += 1;
    emit('houseplan_config_updated', { rev: server.rev });
  };
  const titled = (title) => () => card._serverCfg?.spaces[0].title === title
    && small._snap?.config.spaces[0].title === title;
  rename('Renamed elsewhere');
  out.planChangeArrives = await until(titled('Renamed elsewhere'));
  const moved = Object.keys(server.layout)[0];
  server.layout[moved] = { ...server.layout[moved], x: server.layout[moved].x + 0.01 }; server.layoutRev += 1;
  emit('houseplan_layout_updated', { rev: server.layoutRev });
  out.positionArrives = await until(() => card._layout[moved]?.x === server.layout[moved].x
    && small._snap?.layout[moved]?.x === server.layout[moved].x);
  const trailReads = calls.trailGets;
  emit('houseplan_trail_updated', {});
  out.trailIsReadAgain = await until(() => calls.trailGets === trailReads + 1);
  server.off = ['virtual-lamp']; server.lampRev += 1;
  emit('houseplan_virtual_light_updated', { marker_id: 'virtual-lamp', on: false, rev: server.lampRev });
  out.virtualLightArrives = await until(() => card._virtualLights.off.has('virtual-lamp')
    && small._snap?.virtualLights.off.has('virtual-lamp'));

  // HA restart: the socket returns before the integration knows its commands.
  connection.connected = false; fire('disconnected');
  await sleep(50);
  connection.registered = false; connection.connected = true; fire('ready');
  await sleep(200);
  server.config.spaces[0].title = 'Renamed offline'; server.rev += 1;
  connection.registered = true;
  out.restartCatchesUp = await until(() => listening() && titled('Renamed offline')());
  rename('Renamed after restart');
  out.updatesResumeAfterRestart = await until(titled('Renamed after restart'));
  small.remove(); card.remove();
  out.refusedEventsNeverRequested = [cold, warm, reload, kiosk, live].every((entry) => entry.calls.refused.length === 0);

  return out;
}, fixture);

checkAll(result);
await finish(browser, result);
