import test from 'node:test';
import assert from 'node:assert/strict';
import { recoverConfigWriteConflict } from '../test-build/config-write-conflict.js';

test('#612 AC1: a View conflict reloads without an editor runtime or exception', async () => {
  const events = [];

  assert.doesNotThrow(() => recoverConfigWriteConflict(null, () => {
    events.push('reload');
  }));

  assert.deepEqual(events, ['reload']);
});

test('#612: an editor conflict cancels its draft before reloading', () => {
  const events = [];
  recoverConfigWriteConflict(
    { _cancelPath: () => events.push('cancel') },
    () => { events.push('reload'); },
  );

  assert.deepEqual(events, ['cancel', 'reload']);
});

// #842 К4/К5: the marker Save cancels a pending deferred write whose content
// its candidate carries. A rolled-back rejection re-arms that write once; a
// conflict, a newer edit or reload, and an accepted config never do.
const { editorWriteHarness, markerDraft, settle } = await import('./helpers/editor-write-host.mjs');

function markerWithPendingEdit(t, reject, { pending = true } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const marker = { id: 'v_842', binding: 'virtual', name: 'Lamp', space: 'f1', area: null, room_id: null, hidden: false };
  const h = editorWriteHarness({
    config: { spaces: [{ id: 'f1', title: 'Floor', rooms: [] }], markers: [marker], settings: {} },
    reject, marker,
  });
  if (pending) {
    // An independent edit waiting for its deferred write (e.g. a decor gesture).
    h.host._serverCfg.settings.show_room_tooltip = false;
    h.runtime._saveConfig();
  }
  h.host._markerDialog = markerDraft(marker, { name: 'Lamp renamed' });
  return h;
}

test('#842 AC4 marker: a rejected Save re-arms the pending edit once; it is then written by one config/set', async (t) => {
  const h = markerWithPendingEdit(t, (_config, n) => (n === 1 ? new Error('offline') : null));
  await h.runtime._saveMarker();
  await settle();
  assert.deepEqual(h.rollbacks, [true]);
  assert.equal(h.host._saveConfigDebounced.pending(), true, 'the cancelled deferred write is armed again');
  t.mock.timers.tick(500);
  await settle();
  assert.equal(h.server.sets.length, 2, 'the rejected Save, then exactly one restored write');
  assert.equal(h.server.sets[1].settings.show_room_tooltip, false, 'the independent edit is saved');
  assert.equal(h.server.sets[1].markers[0].name, 'Lamp', 'the dialog draft is not');
  assert.equal(h.host._markerDialog?.name, 'Lamp renamed');
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(h.server.sets.length, 2, 'no further write');
});

test('#842 AC4 marker: without a pending edit a rejection arms nothing', async (t) => {
  const h = markerWithPendingEdit(t, () => new Error('offline'), { pending: false });
  await h.runtime._saveMarker();
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(h.server.sets.length, 1);
  assert.equal(h.host._saveConfigDebounced.arms, 0);
});

test('#842 AC4 marker: a revision conflict restores nothing — the reload policy owns the config', async (t) => {
  const h = markerWithPendingEdit(t, (_config, n) => (n === 1
    ? Object.assign(new Error('changed elsewhere'), { code: 'conflict' }) : null));
  h.server.config.settings = { theirs: true };
  h.server.rev = 5;
  await h.runtime._saveMarker();
  await settle();
  assert.deepEqual(h.rollbacks, [false], 'the reload replaced the attempt');
  assert.equal(h.host._serverCfg.settings.theirs, true, 'the authoritative config is adopted');
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(h.server.sets.length, 1, 'no restored write over the newer config');
});

test('#842 AC5: a late rejection after a newer local edit rolls nothing back and restores nothing', async (t) => {
  let release;
  const h = markerWithPendingEdit(t, null);
  h.server.reject = (_config, n) => (n === 1 ? new Error('late') : null);
  const send = h.host._sendConfigCandidate.bind(h.host);
  h.host._sendConfigCandidate = async (candidate) => {
    await new Promise((resolve) => { release = resolve; });
    return send(candidate);
  };
  const saving = h.runtime._saveMarker();
  await settle();
  h.host._serverCfg.settings.newer = 'local'; // a newer edit lands while Save is in flight
  release();
  await saving;
  await settle();
  assert.deepEqual(h.rollbacks, [false]);
  assert.equal(h.host._serverCfg.settings.newer, 'local', 'the newer edit is not rolled back');
  assert.equal(h.host._saveConfigDebounced.pending(), false, 'and no older deferred write is restored over it');
});

test('#842 AC5: the restored write sends the live config of its own moment, and teardown sends it once', async (t) => {
  const h = markerWithPendingEdit(t, (_config, n) => (n === 1 ? new Error('offline') : null));
  await h.runtime._saveMarker();
  await settle();
  h.host._serverCfg.settings.later = 'edit after the rejection';
  h.host._saveConfigDebounced.flush(); // disconnectedCallback → flush()
  await settle();
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(h.server.sets.length, 2, 'teardown sends the restored write exactly once');
  assert.equal(h.server.sets[1].settings.later, 'edit after the rejection', 'live config of that moment');
  assert.equal(h.server.sets[1].settings.show_room_tooltip, false);
});

test('#842 AC5: a layout/update failure after the accepted config keeps the marker and restores nothing', async (t) => {
  const marker = { id: 'v_new', binding: 'virtual', name: '', space: 'f1', area: null, room_id: null, hidden: false };
  const h = markerWithPendingEdit(t, null);
  // A new virtual marker places its icon by layout/update after config/set.
  h.host._markerDialog = markerDraft(marker, { devId: null, name: 'New icon', room: '' });
  h.host._normPos = (space, x, y) => ({ s: space, x, y });
  h.host._roomCenter = () => [0, 0];
  h.host.hass = { callWS: async (message) => {
    if (message.type === 'houseplan/layout/update') throw new Error('layout unavailable');
    return { rev: 1 };
  } };
  await h.runtime._saveMarker();
  await settle();
  assert.equal(h.server.sets.length, 1);
  assert.ok(h.host._serverCfg.markers.some((item) => item.name === 'New icon'), 'the accepted marker stays');
  assert.deepEqual(h.rollbacks, [], 'no rollback after acceptance');
  t.mock.timers.tick(5000);
  await settle();
  assert.equal(h.server.sets.length, 1, 'the pending edit travelled with the accepted config — nothing restored');
  assert.equal(h.server.sets[0].settings.show_room_tooltip, false);
});

// #2073: the accepted device keeps its id for the retry, and its refused position is sent again.
function refusedPosition(t, draft, { devices = [], pendingBind = null } = {}) {
  const h = markerWithPendingEdit(t, null, { pending: false });
  const updates = [], order = [];
  let refuse = true;
  h.host._devices.push(...devices);
  h.host._normPos = (space, x, y) => ({ s: space, x, y });
  h.host._ledEditor = { markerMoveBlocked: () => false,
    linkMarker: (_candidate, oldId, id) => { if (!oldId) pendingBind?.push(id); } };
  h.host.hass = { callWS: async (message) => {
    order.push(message.type);
    if (message.type === 'houseplan/files/migrate')
      return { mapping: { 'a.pdf': 'a.pdf' } };
    if (message.type !== 'houseplan/layout/update') return { rev: 1 };
    updates.push(message);
    if (refuse) throw new Error('layout unavailable');
    return { rev: 2 };
  } };
  h.host._markerDialog = markerDraft({ id: null, name: 'New icon' }, { devId: undefined, ...draft });
  return { h, updates, order, allow: () => { refuse = false; } };
}

test('#2073: Save again after a refused position keeps one new device and places it', async (t) => {
  const bound = [];
  const { h, updates, order, allow } = refusedPosition(t, {
    uploadId: 'up_1', pdfs: [{ name: 'a', url: '/houseplan_files/files/up_1/a.pdf' }],
  }, { pendingBind: bound });
  await h.runtime._saveMarker();
  const first = h.host._serverCfg.markers.find((item) => item.name === 'New icon');
  assert.equal(h.host._markerDialog.devId, first.id, 'the open dialog now edits the saved device');
  assert.equal(h.host._markerDialog.busy, false);
  allow();
  h.host._markerDialog = { ...h.host._markerDialog, name: 'Renamed before the retry' };
  await h.runtime._saveMarker();
  assert.deepEqual(h.server.config.markers.map((item) => [item.id, item.name]),
    [['v_842', 'Lamp'], [first.id, 'Renamed before the retry']]);
  assert.deepEqual(updates.map((item) => [item.device_id, item.pos]),
    [[first.id, updates[0].pos], [first.id, updates[0].pos]], 'the same position is sent again');
  assert.equal(h.host._markerDialog, null, 'the retry closes the dialog');
  assert.deepEqual(bound, [first.id], 'the waiting LED strip is linked once, to the first and only device');
  assert.equal(order.filter((type) => type === 'houseplan/files/migrate').length, 1, 'attachments move once');
  assert.equal(order.filter((type) => type === 'houseplan/files/cleanup').length, 1);
});

test('#2073: a device moved off Home Assistant is not doubled by the retry either', async (t) => {
  const source = { id: 'd_tv', binding: 'device:d_tv', name: 'TV', space: 'f1' };
  const { h, updates, order, allow } = refusedPosition(t, { devId: 'd_tv', name: 'Own TV' },
    { devices: [{ id: 'd_tv', space: 'f1', marker: source }] });
  h.host._layout.d_tv = { s: 'f1', x: 0.3, y: 0.4 };
  await h.runtime._saveMarker();
  allow();
  await h.runtime._saveMarker();
  assert.equal(h.server.config.markers.filter((item) => item.name === 'Own TV').length, 1);
  assert.equal(updates.length, 2);
  assert.deepEqual([updates[1].pos.x, updates[1].pos.y], [0.3, 0.4], 'the icon stays where it was');
  assert.equal(order.filter((type) => type === 'houseplan/layout/delete').length, 1, 'the old position is dropped once');
});

test('#2086: a new device stored without an answer is not added again', async (t) => {
  const { h, updates, allow } = refusedPosition(t, {});
  allow();
  let now = 1e12;
  t.mock.method(Date, 'now', () => (now += 1000)); // a second between the two clicks
  const send = h.host._sendConfigCandidate;
  h.host._sendConfigCandidate = async (candidate) => { await send(candidate); throw Object.assign(new Error('changed'), { code: 'conflict' }); };
  await h.runtime._saveMarker();
  assert.equal(h.host._markerDialog.devId, undefined, 'the dialog does not claim a device it has no answer about');
  h.host._sendConfigCandidate = send;
  t.mock.timers.tick(5000);
  await h.runtime._saveMarker();
  assert.equal(h.server.config.markers.filter((item) => item.name === 'New icon').length, 1);
  assert.equal(updates.length, 1);
});

test('#2086: a lost answer, a conflict and a third Save still leave one device with one id', async (t) => {
  const { h, updates, allow } = refusedPosition(t, {});
  allow();
  let now = 1e12;
  t.mock.method(Date, 'now', () => (now += 1000));
  const send = h.host._sendConfigCandidate;
  const outcomes = ['lost', 'conflict'], sent = [];
  h.host._sendConfigCandidate = async (candidate) => {
    sent.push(candidate.markers?.find((item) => item.name === 'New icon')?.id);
    const outcome = outcomes.shift();
    if (outcome === 'conflict') throw Object.assign(new Error('changed'), { code: 'conflict' });
    const answer = await send(candidate);
    if (outcome === 'lost') throw new Error('connection lost');
    return answer;
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    await h.runtime._saveMarker();
    t.mock.timers.tick(5000);
    await settle();
  }
  assert.deepEqual(outcomes, [], 'both failures happened');
  const saved = h.server.config.markers.filter((item) => item.name === 'New icon');
  assert.equal(saved.length, 1);
  assert.deepEqual([...new Set(sent.filter(Boolean))], [saved[0].id], 'every attempt carries the same id');
  assert.equal(updates.length, 1);
  assert.equal(h.host._markerDialog, null, 'the third Save closes the dialog');
});

test('#2073: the position never goes to a host that replaced the one that accepted the plan', async (t) => {
  const { h, updates, allow } = refusedPosition(t, { uploadId: 'up_1', pdfs: [{ name: 'a', url: '/houseplan_files/files/up_1/a.pdf' }] });
  allow();
  const second = [], first = h.host.hass.callWS;
  let generation = 1;
  h.host._configWriteGuard = () => { const own = generation; return () => own === generation; };
  h.host.hass = { callWS: async (message) => {
    if (message.type === 'houseplan/files/cleanup') {
      generation += 1;
      h.host.hass = { callWS: async (other) => { second.push(other.type); return { rev: 1 }; } };
    }
    return first(message);
  } };
  await h.runtime._saveMarker();
  assert.equal(generation, 2, 'the host changed while the files were cleaned up');
  assert.deepEqual([second.includes('houseplan/layout/update'), updates.length], [false, 0]);
});
