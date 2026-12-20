// #890: public setConfig, accepted transport/cache, acknowledgement and foreign HA ownership.
import { launch, checkAll, finish, requirePinnedBrowser } from './serve.mjs';
requirePinnedBrowser('config authority');
const { page, browser } = await launch();
const out = await page.evaluate(async () => {
  const c = window.__card, o = {};
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const pause = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
  await pause(650); c._saveConfigDebounced.flush(); await c._writeChain.catch(() => {});
  const base = c.hass.callWS, options = copy(c._config);
  let server = copy(c._serverCfg), rev = c._cfgRev;
  const writes = [], queuedConfigCallbacks = [];
  const originalConnection = c.hass.connection;
  const trackedConnection = { ...originalConnection, subscribeEvents: async (receive, event) => {
    if (event === 'houseplan_config_updated') queuedConfigCallbacks.push(receive);
    return originalConnection.subscribeEvents.call(originalConnection, receive, event);
  } };
  let refuse = null, heldWrite = null;
  c.hass = { ...c.hass, connection: trackedConnection, callWS: async (message) => {
    if (message.type === 'houseplan/config/get') {
      const response = await base(message); server = copy(response.config); rev = response.rev;
      return { ...response, can_write: true };
    }
    if (message.type === 'houseplan/config/set') {
      writes.push(copy(message));
      if (heldWrite) await heldWrite;
      if (refuse) throw Object.assign(new Error(refuse), { code: refuse });
      if (message.expected_rev !== rev) throw Object.assign(new Error('conflict'), { code: 'conflict' });
      server = copy(message.config); const response = await base(message); rev = response.rev; return response;
    }
    return base(message);
  } };
  for (let i = 0; i < 100 && (!c._loadOk || c._liveSyncAttempt); i++) await pause();
  o.trackedAuthorityReady = c._loadOk && queuedConfigCallbacks.length > 0;
  const stale = { config: copy(server), rev, layout: copy(c._layout), layout_rev: c._layoutRev };
  const hp = window.__hpTest;
  const spaceDialog = await hp.openSpaceDialog('edit', c._serverCfg.spaces[0].id);
  await hp.input(spaceDialog.querySelector('input'), 'Accepted 890');
  [...spaceDialog.querySelectorAll('button')].find((button) => /^(Save|Сохранить)$/.test(button.textContent.trim())).click();
  await hp.waitForWrites();
  const acceptedRev = c._cfgRev;
  // Discover the actual LS_CFG key from the accepted document, never couple the oracle to a guessed name.
  const key = Object.keys(localStorage).find((key) => {
    try { const value = JSON.parse(localStorage.getItem(key)); return value?.config?.spaces && value?.rev === acceptedRev; } catch { return false; }
  });
  o.acceptedCached = !!key;
  localStorage.setItem(key, JSON.stringify(stale));
  c._geometryHistory.push({ name: '890 history', before: {}, after: {} });
  c.setConfig(options); await c.updateComplete;
  o.liveSetConfigKeepsAccepted = c._cfgRev === acceptedRev && c._serverCfg.spaces[0].title === 'Accepted 890';
  o.historyPreserved = c._geometryHistory.undoName === '890 history';
  c._serverCfg.settings.unknown_890 = 'pending'; // private-ok: #890 seed an unknown-field pending writer draft unavailable in GUI, not a UI-action oracle.
  const target = c._serverCfg.spaces.at(-1).id;
  c.setConfig({ ...options, floor: target }); await c.updateComplete;
  o.fixedFloorKeepsDraft = c._space === target && c._serverCfg.settings.unknown_890 === 'pending' && c._cfgRev === acceptedRev;
  c.setConfig({ ...options, default_floor: target }); await c.updateComplete;
  o.defaultFloorKeepsAuthority = c._space === target && c._cfgRev === acceptedRev && c._serverCfg.settings.unknown_890 === 'pending';
  await c._saveConfigNow();
  o.nextSaveUsesAcceptedRev = writes.at(-1).expected_rev === acceptedRev;
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = () => { throw new Error('quota'); };
  try { c._serverCfg.settings.unknown_890 = 'quota accepted'; await c._saveConfigNow(); o.cacheFailureKeepsSuccess = c._cfgRev === rev; } // private-ok: #890 isolate storage quota failure at the actual transport boundary with an unknown-field draft.
  finally { Storage.prototype.setItem = setItem; }
  c._cacheSnapshot();
  c._serverCfg.settings.unknown_890 = 'unsaved'; c._cacheSnapshot(); // private-ok: #890 seed unsent unknown-field content to test the cache boundary, no UI equivalent.
  o.cacheNeverAcceptsDraft = JSON.parse(localStorage.getItem(key)).config.settings.unknown_890 === 'quota accepted';
  // A legacy global hint cannot paint before a trusted HA read scope exists.
  const unscoped = document.createElement('houseplan-card'); unscoped.setConfig(options);
  o.unscopedLegacyHintDoesNotPaint = !unscoped._serverCfg && !unscoped._loadOk && !unscoped._canEdit;
  // A same-owner scoped hint can paint, but never authorizes a write.
  const cold = document.createElement('houseplan-card'); cold.hass = c.hass; cold.setConfig(options);
  // Admin editor visibility comes from the actual HA identity, not this hint;
  // the hint must not supply a fresh server grant or usable write authority.
  o.coldHintPaintsWithoutWriter = !!cold._serverCfg && !cold._loadOk && cold._serverCanWrite === null;
  let coldRejected = false; try { await cold._sendConfigCandidate(cold._serverCfg); } catch { coldRejected = true; }
  o.coldWriteRefused = coldRejected;
  await hp.setServerConfig((cfg) => { cfg.settings.new_device_ids = ['d_mower', '890-other']; return cfg; });
  server = copy(c._serverCfg); rev = c._cfgRev;
  refuse = 'unauthorized'; const beforeAck = writes.length;
  await hp.setMode('devices');
  const markerDialog = await hp.openMarkerDialog('d_mower');
  await c._writeChain.catch(() => {}); await pause(30);
  o.failedAckRestoresAttention = c._newIds.has('d_mower') && c._newIds.has('890-other');
  await pause(600);
  o.ackHasNoRetryLoop = writes.length === beforeAck + 1;
  await hp.close(markerDialog, { via: 'cancel' });
  refuse = null; await hp.openMarkerDialog('d_mower'); await c._writeChain; await pause(30);
  o.acceptedAckOnlyClearsItsId = !c._newIds.has('d_mower') && c._newIds.has('890-other');
  o.configUnauthorizedText = /permission to save|прав на сохранение/.test(c._errText({ code: 'unauthorized' }));
  o.backupUnauthorizedUnchanged = /export or import|экспорт или импорт/.test(c._editorRuntime._backupErrorText({ code: 'unauthorized' }));
  // Same-connection reconnect does not discard an independent local draft.
  c._serverCfg.settings.unknown_890 = 'same connection'; c.hass = { ...c.hass }; await c.updateComplete; // private-ok: #890 reconnect probe of independent unknown-field draft, no UI field exists.
  o.sameContextKeepsDraft = c._serverCfg.settings.unknown_890 === 'same connection';
  let releaseA; heldWrite = new Promise((resolve) => { releaseA = resolve; });
  const pendingA = c._saveConfigNow().catch((error) => error.code);
  await pause();
  const configB = copy(server); configB.spaces[0].title = 'Authority B';
  let releaseB; const waitB = new Promise((resolve) => { releaseB = resolve; });
  let bWrites = 0, bConfigReads = 0, bLayoutReads = 0;
  const queuedOldEvent = queuedConfigCallbacks.at(-1);
  o.oldSubscriptionInstalledBeforeSwitch = typeof c._unsubCfg === 'function' && typeof queuedOldEvent === 'function';
  // #890 AC6: B has its own event bus, not a copy of A's subscribeEvents.
  // The already installed A subscription still receives the explicit late
  // server push below; isolating B must not hide that delivery.
  const foreignConnection = () => ({ ...c.hass.connection, subscribeEvents: async () => () => {} });
  c.hass = { ...c.hass, user: { ...c.hass.user, id: 'foreign-authority-890' }, connection: foreignConnection(), callWS: async (message) => {
    if (message.type === 'houseplan/config/get') { bConfigReads++; await waitB; return { config: copy(configB), rev: 3, can_write: true, coordinate_api: 1 }; }
    if (message.type === 'houseplan/layout/get') { bLayoutReads++; await waitB; return { layout: {}, rev: 2 }; }
    if (message.type === 'houseplan/config/set') { bWrites++; return { rev: 4 }; }
    return base(message);
  } };
  await pause();
  o.foreignContextDropsAuthority = !c._loadOk && !c._canEdit && c._cfgRev === 0;
  // #1052: a new connection also probes direct-LQI capability. Count changes
  // caused by late A, not the unrelated reads already started in B.
  const bReadsBeforeLateA = bConfigReads, bLayoutsBeforeLateA = bLayoutReads;
  o.bMandatoryPairStartsBeforeOldReply = bReadsBeforeLateA > 0 && bLayoutsBeforeLateA === 1;
  releaseA(); const staleCode = await pendingA;
  // Production delivers config_updated when A's save commits. The old fixture
  // does not emit for config/set; deliver the same real server event explicitly
  // through its public push API. This also remains valid on the honest fixture
  // which emitted once during base(message): both late A events must be fenced.
  const lateARevision = window.__pushServerConfig(copy(server));
  // A callback already queued by the transport may run after unsubscribe.
  // Deliver the real installed transport callback, not the card's private receiver.
  queuedOldEvent({ event_type: 'houseplan_config_updated', data: { rev: lateARevision } });
  await pause();
  o.lateAEventDoesNotStartConfigOnlyReadInB = lateARevision > 3
    && bConfigReads === bReadsBeforeLateA && bLayoutReads === bLayoutsBeforeLateA;
  o.oldReplyIsFenced = staleCode === 'context-changed' && c._cfgRev === 0 && bWrites === 0;
  releaseB();
  for (let i = 0; i < 100 && !c._loadOk; i++) await pause();
  o.bReceivesItsOwnAuthority = c._loadOk && c._cfgRev === 3 && c._layoutRev === 2
    && c._serverCfg.spaces[0].title === 'Authority B';
  // AC6 order matters: B mandatory reads and its own write win before A replies.
  // Run both production writers, with an installed editor and a View-only card.
  const fastContext = async (card, label) => {
    const config = copy(card._serverCfg); config.spaces[0].title = `Fast ${label}`;
    let releaseOld, enteredOld = false;
    const oldResponse = new Promise((resolve) => { releaseOld = resolve; });
    card.hass = { ...card.hass, callWS: async (message) => {
      if (message.type === 'houseplan/config/set') { enteredOld = true; await oldResponse; return { rev: 100 }; }
      return base(message);
    } };
    const oldWrite = card._writeConfig().catch((error) => error.code); // private-ok: #890 exercise the real shared transport queue, including View metadata without loading the editor.
    for (let i = 0; i < 100 && !enteredOld; i++) await pause();
    let releaseOwn, ownEntered = false;
    const ownResponse = new Promise((resolve) => { releaseOwn = resolve; });
    const ownWrites = [];
    card.hass = { ...card.hass, connection: foreignConnection(), callWS: async (message) => {
      if (message.type === 'houseplan/config/get') return { config: copy(config), rev: 3, can_write: true, coordinate_api: 1 };
      if (message.type === 'houseplan/layout/get') return { layout: {}, rev: 2 };
      if (message.type === 'houseplan/config/set') {
        ownWrites.push(copy(message));
        if (ownWrites.length === 1) { ownEntered = true; await ownResponse; }
        return { rev: 3 + ownWrites.length };
      }
      return base(message);
    } };
    for (let i = 0; i < 100 && !card._loadOk; i++) await pause();
    o[`${label}FastLoadBeforeOldReply`] = card._loadOk && card._cfgRev === 3
      && card._serverCfg.spaces[0].title === `Fast ${label}` && card._writesPending === 0;
    const ownWrite = card._writeConfig().catch((error) => error.code); // private-ok: #890 hold transport to observe per-context queue/count, not a GUI action oracle.
    for (let i = 0; i < 100 && !ownEntered; i++) await pause();
    o[`${label}OwnWriteBeforeOldReply`] = ownEntered && ownWrites[0]?.expected_rev === 3 && card._writesPending === 1;
    releaseOld(); const oldCode = await oldWrite;
    o[`${label}LateOldReplyKeepsOwnCounter`] = oldCode === 'context-changed' && card._writesPending === 1
      && card._cfgRev === 3 && card._serverCfg.spaces[0].title === `Fast ${label}`;
    releaseOwn(); await ownWrite;
    o[`${label}OwnWriteSettlesItsCounter`] = card._writesPending === 0 && card._cfgRev === 4;
    await card._writeConfig(); // private-ok: #890 assert expected_rev at the real View/editor writer boundary.
    o[`${label}NextWriteUsesOwnRev`] = ownWrites.at(-1).expected_rev === 4 && card._writesPending === 0;
  };
  await fastContext(c, 'editor');
  cold.hass = c.hass; document.body.append(cold);
  for (let i = 0; i < 100 && !cold._loadOk; i++) await pause();
  o.viewFixtureHasNoEditor = cold._loadOk && !cold._editorRuntime;
  await fastContext(cold, 'view');
  cold.remove();
  // A→B→A can coalesce before Lit gets a turn. The returned A connection is
  // numerically the same object as the old subscription, but a new authority
  // epoch must own a freshly usable subscription after the accepted load.
  const currentA = window.__mkHass(); c.hass = currentA;
  await c.updateComplete;
  c.hass = { ...currentA };
  for (let i = 0; i < 100 && (!c._loadOk || c._liveSyncAttempt); i++) await pause();
  o.returnedAReadyBeforeCoalescedSwitch = c._loadOk
    && c._liveSyncConnection === c.planHost.authorityKey && c.hass.connection === currentA.connection;
  c.hass = { ...currentA, connection: foreignConnection() };
  c.hass = currentA;
  await c.updateComplete;
  c.hass = { ...currentA };
  for (let i = 0; i < 100 && (!c._loadOk || c._liveSyncAttempt); i++) await pause();
  if (!c._loadOk || !c._serverCfg) throw Error(`returned A load did not complete: ${JSON.stringify({initialReady:o.returnedAReadyBeforeCoalescedSwitch,rev:c._cfgRev,layout:c._layoutRev,loading:c._loading,pending:c._read.pending,busy:c._read.busy})}`);
  const returningConfig = copy(c._serverCfg); returningConfig.spaces[0].title = 'Returned A live update';
  const returningRev = window.__pushServerConfig(returningConfig);
  for (let i = 0; i < 100 && c._cfgRev !== returningRev; i++) await pause();
  o.coalescedReturnRearmsCurrentSubscription = c._loadOk && c._cfgRev === returningRev
    && c._serverCfg.spaces[0].title === 'Returned A live update';
  return o;
});
checkAll(out, Object.fromEntries(Object.keys(out).map((key) => [key, true])));
await finish(browser);
