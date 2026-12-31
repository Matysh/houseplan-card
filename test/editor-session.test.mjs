import assert from 'node:assert/strict';
import test from 'node:test';
import { EDITORS } from '../test-build/editor-registry.js';
import { EditorSessions } from '../test-build/editor-session.js';
import { createModeEditors } from '../test-build/editors/mode/registry.js';

function setup({ dirty = false } = {}) {
  const calls = [];
  const card = {
    isConnected: true, clientWidth: 1280, planHost: { authorityKey: 'home' },
    _canEdit: true, _kiosk: false, _loadOk: true, _space: 'f1', _cfgRev: 4, _mode: 'view',
    _isoEnabled: false, _spatial: { failure: undefined }, _sessionReturn: null,
    _bookmarkCamera() { return { space: this._space, whole: false, viewport: { centerX: 1, centerY: 2, pixelsPerUnit: 3 } }; },
    _modeCarriesProjection() { calls.push('carry'); },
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
  const before = card._bookmarkCamera();
  card._bookmarkCamera = () => assert.fail('the camera moved in the editor is not remembered');
  await sessions.toggle(probe);
  assert.equal(sessions.session, session, 'pressing the active tab keeps its session open');
  assert.deepEqual(calls, ['opened']);
  sessions.exit();
  assert.equal(sessions.session, undefined);
  assert.equal(controls().current(), false);
  assert.deepEqual(card._sessionReturn, before, 'leaving returns to the 2D camera it opened from');
});

test('#2078 the 2D camera is returned only to the floor it was taken on, and 3D keeps its own', async () => {
  const other = setup();
  await other.sessions.toggle(other.probe);
  other.card._space = 'f2';
  other.sessions.exit();
  assert.equal(other.card._sessionReturn, null, 'another floor');
  const iso = setup();
  iso.card._isoEnabled = true;
  await iso.sessions.toggle(iso.probe);
  iso.sessions.exit();
  assert.equal(iso.card._sessionReturn, null, 'opened over 3D');
  const turned = setup();
  await turned.sessions.toggle(turned.probe);
  turned.card._isoEnabled = true;
  turned.sessions.exit();
  assert.equal(turned.card._sessionReturn, null, '3D was turned on while the editor was open');
});

test('#2079 an editor with a mode hands its camera over in one change of mode, both ways', async () => {
  const { card, calls, sessions, probe } = setup();
  card._mode = 'plan';
  const setMode = card._setMode;
  card._setMode = function (mode) { calls.push(`opening:${sessions.opening}`); setMode.call(this, mode); };
  await sessions.toggle(probe);
  assert.deepEqual(calls, ['opening:true', 'mode:view', 'carry', 'opened'], '3D is chosen before the change of mode');
  assert.equal(sessions.opening, false);
  calls.length = 0;
  assert.equal(sessions.deferMode(() => {
    assert.ok(sessions.session, 'the mode changes from the scene on the screen');
    assert.ok(card._sessionReturn);
    assert.equal(sessions.deferMode(() => assert.fail('asked twice')), false);
    card._mode = 'decor';
  }), true);
  assert.equal(sessions.session, undefined);
  assert.deepEqual(calls, ['dispose', 'carry']);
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

test('#2049 the open session gets hover and a tap target through the shared calls', async () => {
  const { card, calls, sessions, probe, session } = setup();
  assert.equal(sessions.hover({ clientX: 1, buttons: 0, pointerType: 'mouse' }), false, 'View keeps its own hover');
  await sessions.toggle(probe);
  calls.length = 0;
  assert.equal(sessions.hover({ clientX: 7, buttons: 0, pointerType: 'mouse' }), true);
  assert.equal(sessions.hover({ clientX: 8, buttons: 1, pointerType: 'mouse' }), true);
  assert.equal(sessions.hover({ clientX: 9, buttons: 0, pointerType: 'touch' }), true);
  assert.equal(sessions.hover(), true);
  assert.deepEqual(calls, ['hover:7', 'hover:undefined', 'hover:undefined', 'hover:undefined'],
    'only a mouse without a pressed button points at a target');
  sessions.frame(true, false);
  sessions.pointerDown(touch(1, 40));
  const tap = sessions.releaseTouch(1);
  assert.equal(tap.session, session);
  tap.session.pick(tap.target);
  assert.equal(calls.at(-1), 'pick:40');
  assert.equal(sessions.wide, true);
  card.clientWidth = 1023;
  assert.equal(sessions.wide, false);
});

test('#2049 Escape, Undo and Redo reach the open session, but not from a dialog, a field or another card', async t => {
  const had = Object.hasOwn(globalThis, 'Element'), before = globalThis.Element;
  t.after(() => { if (had) globalThis.Element = before; else delete globalThis.Element; });
  globalThis.Element = class { constructor(selector) { this.selector = selector; }
    matches(list) { return list.split(',').includes(this.selector); } };
  const { calls, sessions, probe } = setup();
  const owner = {};
  const press = (key, { path = [owner], ...rest } = {}) => {
    const event = { key, defaultPrevented: false, composedPath: () => path,
      preventDefault() { this.defaultPrevented = true; }, ...rest };
    const taken = sessions.key(event, owner, () => calls.push('focus'));
    assert.equal(event.defaultPrevented, taken || !!rest.defaultPrevented);
    return taken;
  };
  assert.equal(press('Escape'), false, 'no session is open');
  await sessions.toggle(probe);
  calls.length = 0;
  assert.equal(press('Escape'), true);
  assert.equal(press('z', { ctrlKey: true }), true);
  assert.equal(press('Z', { metaKey: true, shiftKey: true }), true);
  assert.equal(press('y', { ctrlKey: true }), true);
  const expected = ['focus', 'escape', 'undo', 'redo', 'redo'];
  assert.deepEqual(calls, expected);
  const field = new Element('input'), dialog = new Element('dialog');
  assert.equal(press('z', { ctrlKey: true, path: [field, owner] }), false, 'a field keeps its own history');
  assert.equal(press('Escape', { path: [dialog, owner] }), false);
  assert.equal(press('Escape', { path: [{}] }), false);
  assert.equal(press('Escape', { defaultPrevented: true }), false);
  assert.equal(press('z'), false);
  assert.equal(press('z', { ctrlKey: true, altKey: true }), false);
  assert.deepEqual(calls, expected);
});

test('#2049 the registry and the editor code agree on who owns the device icons', () => {
  const editors = createModeEditors({}, {});
  const modes = EDITORS.filter(entry => entry.surface === 'mode');
  assert.deepEqual(modes.map(entry => entry.id).sort(), Object.keys(editors).sort());
  for (const entry of modes) assert.equal(!!entry.ownsMarkers, !!editors[entry.id].markers, entry.id);
});
