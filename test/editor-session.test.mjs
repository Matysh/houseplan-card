import assert from 'node:assert/strict';
import test from 'node:test';
import { EDITORS } from '../test-build/editor-registry.js';
import { EditorSessions } from '../test-build/editor-session.js';

function setup({ dirty = false } = {}) {
  const calls = [];
  const card = {
    isConnected: true, clientWidth: 1280, planHost: { authorityKey: 'home' },
    _canEdit: true, _kiosk: false, _loadOk: true, _space: 'f1', _cfgRev: 4, _mode: 'view',
    _renderProjection: 'flat', _spatial: { failure: undefined }, _view: { x: 1, y: 2, w: 3, h: 4 }, _zoom: 2,
    _isoProjectionSnapshot: {}, _modeSceneRevision: 0,
    _ensureEditorRuntime: async () => true, _ensureIsoSceneRuntime: async () => true,
    _setMode(mode) { calls.push('mode:' + mode); this._mode = mode; },
    _clearTransientHover() {}, _clearRoomFocus() {}, _resetDeviceHitState() {}, requestUpdate() {},
  };
  const state = { dirty, waiting: undefined };
  const session = {
    scene: { display: { glow: false } }, interactive: true,
    beforeLeave(next) { if (state.dirty) state.waiting = next; else next(); },
    reset() { calls.push('reset'); }, dispose() { calls.push('dispose'); }, opened() { calls.push('opened'); },
    panel: () => 'panel', escape() { calls.push('escape'); }, history(step) { calls.push(step); },
    hit: event => event.clientX, hover(target) { calls.push('hover:' + target); }, pick(target) { calls.push('pick:' + target); },
  };
  let controls;
  const probe = { id: 'probe', surface: 'view-3d', icon: 'mdi:test-tube',
    label: 'mode.paint', shortLabel: 'mode.paint', tip: 'mode.paint_tip',
    load: async () => ({ create(host, given) { assert.equal(host, card); controls = given; return session; } }) };
  const sessions = new EditorSessions(card, [...EDITORS, probe]);
  return { card, calls, state, session, sessions, probe, controls: () => controls };
}
const touch = (pointerId, clientX) => ({ pointerId, clientX, pointerType: 'touch', isPrimary: true });

test('#2049 one registry entry is offered after the built-in editors and opens a complete session', async () => {
  const { card, calls, sessions, probe, session, controls } = setup();
  assert.deepEqual(sessions.entries({ markers: true }).map(entry => entry.id),
    ['plan', 'devices', 'decor', 'paint', 'probe']);
  assert.deepEqual(sessions.entries({ markers: false }).map(entry => entry.id), ['plan', 'decor', 'paint', 'probe']);
  await sessions.toggle(probe);
  assert.equal(sessions.session, session);
  assert.equal(sessions.id, 'probe');
  assert.deepEqual(calls, ['opened']);
  assert.equal(controls().current('f1'), true);
  assert.equal(controls().current('other'), false);
  card._view = { x: 9, y: 9, w: 9, h: 9 }; card._zoom = 7;
  await sessions.toggle(probe);
  assert.equal(sessions.session, undefined);
  assert.equal(controls().current(), false);
  assert.deepEqual([card._view, card._zoom], [{ x: 1, y: 2, w: 3, h: 4 }, 2], 'leaving returns to the flat view it opened from');
});

test('#2049 an editor with a mode keeps the ordinary mode transition', async () => {
  const { calls, sessions } = setup();
  await sessions.toggle(EDITORS.find(entry => entry.id === 'plan'));
  assert.deepEqual(calls, ['mode:plan']);
  assert.equal(sessions.session, undefined);
});

test('#2049 a navigation during loading makes the entry obsolete', async () => {
  for (const interrupt of [s => s.sessions.deferMode(() => {}), s => { s.card._space = 'f2'; },
    s => { s.card._canEdit = false; }, s => { s.card.planHost.authorityKey = 'other'; }]) {
    const run = setup();
    const opening = run.sessions.toggle(run.probe);
    interrupt(run);
    await opening;
    assert.equal(run.sessions.session, undefined);
  }
});

test('#2049 unsaved changes hold mode and space navigation', async () => {
  const { calls, state, sessions, probe } = setup({ dirty: true });
  assert.equal(sessions.deferSpace(() => assert.fail('no session is open')), false);
  await sessions.toggle(probe);
  let moved = 0;
  assert.equal(sessions.deferSpace(() => moved++), true);
  assert.equal(moved, 0);
  state.waiting();
  assert.equal(moved, 1);
  assert.ok(sessions.session, 'a space change keeps the editor open');
  assert.equal(sessions.deferMode(() => moved++), true);
  assert.equal(moved, 1);
  state.waiting();
  assert.equal(moved, 2);
  assert.equal(sessions.session, undefined);
  assert.deepEqual(calls, ['opened', 'reset', 'dispose']);
});

test('#2049 a touch keeps the target it started on and expires with the plan or the scene', async () => {
  const { card, sessions, probe } = setup();
  await sessions.toggle(probe);
  sessions.pointerDown(touch(1, 40));
  assert.equal(sessions.releaseTouch(1), undefined, 'the scene is not presented yet');
  sessions.frame(true, false);
  sessions.pointerDown(touch(2, 41));
  assert.equal(sessions.releaseTouch(9), undefined);
  assert.equal(sessions.releaseTouch(2).target, 41);
  assert.equal(sessions.releaseTouch(2), undefined);
  sessions.pointerDown(touch(3, 42));
  card._cfgRev++;
  assert.equal(sessions.releaseTouch(3), undefined);
  sessions.pointerDown(touch(4, 43));
  sessions.pointerCancel(4);
  assert.equal(sessions.releaseTouch(4), undefined);
});

test('#2049 a failed scene drops the draft and lost rights close the session', async () => {
  const { card, calls, sessions, probe } = setup();
  await sessions.toggle(probe);
  sessions.frame(true, false);
  sessions.frame(false, true);
  assert.equal(sessions.acceptsInput, false);
  assert.deepEqual(calls, ['opened', 'reset']);
  card._canEdit = false;
  sessions.frame(true, false);
  assert.equal(sessions.session, undefined);
});
