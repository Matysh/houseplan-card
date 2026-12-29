// #442: marker Save is an immutable config transaction. A rejected semantic
// write restores the accepted View while keeping the dialog draft for Retry;
// failures after config acceptance never roll the accepted marker back.
import { launch, check, checkAll, finish } from './serve.mjs';

const { page: rollbackPage, browser: rollbackBrowser } = await launch();
const out = await rollbackPage.evaluate(async () => {
  const c = window.__card;
  const result = {};
  await new Promise((resolve) => setTimeout(resolve, 650));
  c._saveConfigDebounced?.flush?.();
  await c._writeChain;
  await c._areaRelocationWrite;

  c._setMode('devices');
  await c.updateComplete;
  const device = c._devices[0];
  const markerId = device.id;
  const acceptedName = c._serverCfg.markers.find((item) => item.id === markerId)?.name ?? null;
  let acceptedFingerprint = c._cfgContentFingerprint;
  c._openMarkerDialog(device);
  await c.updateComplete;
  const draftName = 'Rejected marker draft #442';
  c._markerDialog = { ...c._markerDialog, name: draftName };

  const realWS = c.hass.callWS;
  let rejectConfig = false;
  let configWrites = 0;
  let configGate = null;
  let rejectLayout = false;
  c.hass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/set') {
      configWrites += 1;
      const rejectThis = rejectConfig;
      if (configGate) await configGate.promise;
      if (rejectThis) throw new Error('semantic marker reject');
    }
    if (message.type === 'houseplan/layout/update' && rejectLayout)
      throw new Error('layout unavailable');
    return realWS(message);
  } };
  await c.updateComplete;

  // Queue the rejected marker attempt behind an older accepted write. Its
  // rollback guard must adopt the revision actually used after the queue wait.
  let releasePrior;
  configGate = { promise: new Promise((resolve) => { releasePrior = resolve; }) };
  // The older write changes the plan: a write of unchanged content keeps the
  // revision, and the stale rollback guard would match by accident.
  c._serverCfg.spaces[0].title = 'Renamed before the marker save';
  const revisionBeforePrior = c._cfgRev;
  const priorWrite = c._writeConfig();
  while (configWrites === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  acceptedFingerprint = c._cfgContentFingerprint;
  rejectConfig = true;
  const rejectedWrite = c._saveMarker();
  releasePrior();
  await priorWrite;
  result.priorWriteAdvancedRevision = c._cfgRev > revisionBeforePrior;
  configGate = null;
  await rejectedWrite;
  await c.updateComplete;
  const rejectedMarker = c._serverCfg.markers.find((item) => item.id === markerId);
  result.rejectedConfigRestored = (rejectedMarker?.name ?? null) === acceptedName;
  result.rejectedViewRestored = c._devices.find((item) => item.id === markerId)?.name === device.name;
  result.acceptedFingerprintRestored = c._cfgContentFingerprint === acceptedFingerprint;
  result.dialogDraftPreserved = c._markerDialog?.name === draftName && c._markerDialog.busy === false;
  result.rejectHasNoSuccess = c._toast !== c._t('toast.marker_saved');
  result.oneRejectedWrite = configWrites === 2;

  rejectConfig = false;
  await c._saveMarker();
  await c.updateComplete;
  result.retryAccepted = c._serverCfg.markers.find((item) => item.id === markerId)?.name === draftName;
  result.retryClosedAndToasted = c._markerDialog === null && c._toast === c._t('toast.marker_saved');
  result.retryWroteOnce = configWrites === 3;

  // A new virtual marker has a layout side effect after config/set. Reject
  // that second phase: the already accepted config must remain authoritative.
  c._openMarkerDialog();
  const virtualName = 'Accepted before layout failure #442';
  c._markerDialog = { ...c._markerDialog, name: virtualName, binding: 'virtual' };
  rejectLayout = true;
  await c._saveMarker();
  await c.updateComplete;
  result.sideEffectFailureKeepsAcceptedConfig = c._serverCfg.markers
    .some((item) => item.name === virtualName);
  result.sideEffectFailureHasNoSuccess = c._toast !== c._t('toast.marker_saved');
  result.sideEffectFailureKeepsDraft = c._markerDialog?.name === virtualName
    && c._markerDialog.busy === false;

  // #2073: Save again places the same device; it used to add a second one.
  const acceptedId = c._serverCfg.markers.find((item) => item.name === virtualName)?.id;
  rejectLayout = false;
  await c._saveMarker();
  await c.updateComplete;
  const saved = c._serverCfg.markers.filter((item) => item.name === virtualName);
  result.sideEffectRetryKeepsOneDevice = saved.length === 1 && saved[0].id === acceptedId;
  result.sideEffectRetryClosesDialog = c._markerDialog === null;

  c.hass = { ...c.hass, callWS: realWS };
  return result;
});

checkAll(out);
await finish(rollbackBrowser);

// #842 AC1/AC4 through real input: Playwright clicks the device and the
// dialog's «Save»; the stored plan arrives as a server event; `config/set` is
// observed on the HA connection object the card is given.
// Keep this independent of the overlapping unplaced marker deliberately
// retained after the first scenario's accepted config and failed layout.
const { page, browser } = await launch();
const ev = (fn, arg) => page.evaluate(fn, arg);
await ev(async () => {
  const c = window.__card;
  const real = c.hass.callWS;
  const state = { sets: [], reject: 0 };
  window.__842 = state;
  c.hass = { ...c.hass, callWS: async (message) => {
    if (message.type === 'houseplan/config/set') {
      state.sets.push(structuredClone(message.config));
      if (state.reject > 0) { state.reject -= 1; throw new Error('offline (#842 smoke)'); }
    }
    return real(message);
  } };
  state.composition = (cfg) => {
    const space = cfg.spaces.find((item) => item.id === 'f1');
    const ids = (list) => (list || []).map((item) => item.id).join(',');
    return { rooms: ids(space.rooms), openings: ids(space.openings), partitions: ids(space.partitions),
      columns: ids(space.wall_columns),
      finish: space.wall_columns?.find((item) => item.id === 'c-square')?.finish ?? null,
      label: space.wall_columns?.find((item) => item.id === 'c-round')?.label ?? null };
  };
  await window.__hpTest.setServerConfig((cfg) => {
    const space = cfg.spaces.find((item) => item.id === 'f1');
    delete space.segments;
    space.partitions = [
      { id: 'p-host', a: [0.1, 0.3], b: [0.3, 0.3], cm: 15 },
      { id: 'p-free', a: [0.1, 0.45], b: [0.3, 0.45], cm: 10 },
    ].map(p => ({ ...p, a: p.a.map(x => x * 5), b: p.b.map(x => x * 5) }));
    space.wall_columns = [
      { id: 'c-square', shape: 'square', center: [0.45, 0.3], cm: 30, angle: 0, finish: 'brick' },
      { id: 'c-round', shape: 'circle', center: [0.45, 0.45], cm: 20, label: 'pillar' },
    ].map(c => ({ ...c, center: c.center.map(x => x * 5) }));
    space.openings = [
      { id: 'o-room', type: 'door', x: 0.3, y: 0.14, angle: 0, length: 0.05 },
      { id: 'o-partition', type: 'door', x: 0.2, y: 0.3, angle: 0, length: 0.05,
        host: { kind: 'partition', id: 'p-host', t: 0.5 } },
    ].map(o => ({ ...o, x: o.x * 5, y: o.y * 5, length: o.length * 5 }));
    return cfg;
  });
  await window.__hpTest.setMode('devices');
  state.sets.length = 0;
});
const markerDialog = 'hp-dialog[data-kind="marker"]';
const saveDevice = async (id, name) => {
  await page.locator(`[data-hp="device"][data-id="${id}"]`).click();
  await page.locator('.editor-quick [data-action="device-context-settings"]').click();
  await page.locator(`${markerDialog} #marker-name`).fill(name);
  await page.locator(`${markerDialog} .dialog-action-commit [data-hp="dialog-confirm"]`).click();
};
const stored = await ev(() => window.__842.composition(window.__card._serverCfg));
await saveDevice('d_lamp', 'Lamp #842');
await page.waitForFunction(() => !window.__card.shadowRoot.querySelector('hp-dialog[data-kind="marker"]'), null, { timeout: 5000 });
const ac1 = await ev(() => ({ writes: window.__842.sets.length, sent: window.__842.composition(window.__842.sets[0]) }));
check('#842 AC1: the real Save sends one config/set with every plan object and unknown column fields', ac1,
  { writes: 1, sent: { ...stored, finish: 'brick', label: 'pillar' } });
const reread = await ev(async () => {
  await window.__hpTest.setServerConfig(window.__842.sets[0]);
  return window.__842.composition(window.__card._serverCfg);
});
check('#842 AC1: a re-read has the same composition', reread, ac1.sent);

// #890: the explicit visit owns its accepted ack separately. A later refused
// dialog Save preserves that accepted attention change and the editable draft,
// rather than retrying an acknowledgement automatically.
await ev(async () => {
  await window.__hpTest.setServerConfig((cfg) => {
    cfg.settings.new_device_ids = ['d_tv'];
    return cfg;
  });
  window.__842.sets.length = 0;
  window.__842.reject = 0;
});
await page.locator('[data-hp="device"][data-id="d_tv"]').click();
await ev(() => window.__card._writeChain);
await page.locator('.editor-quick [data-action="device-context-settings"]').click();
await ev(() => { window.__842.reject = 1; });
await page.locator(`${markerDialog} #marker-name`).fill('TV #842');
await page.locator(`${markerDialog} .dialog-action-commit [data-hp="dialog-confirm"]`).click();
await page.waitForTimeout(1200);
const ac4 = await ev(() => {
  const [ack, attempt] = window.__842.sets;
  const named = (cfg) => !!cfg?.markers?.some((item) => item.name === 'TV #842');
  return {
    writes: window.__842.sets.length,
    attemptIsTheSave: named(attempt) && !(attempt?.settings?.new_device_ids || []).includes('d_tv'),
    acceptedAckClearsAttention: !!ack && !(ack.settings.new_device_ids || []).includes('d_tv'),
    ackWithoutDraft: !named(ack),
    dialogKeepsDraft: window.__card.shadowRoot.querySelector('hp-dialog[data-kind="marker"] #marker-name')?.value === 'TV #842',
  };
});
check('#890 explicit ack precedes refused marker Save without an automatic retry', ac4, {
  writes: 2, attemptIsTheSave: true, acceptedAckClearsAttention: true, ackWithoutDraft: true, dialogKeepsDraft: true,
});

await finish(browser, out);
