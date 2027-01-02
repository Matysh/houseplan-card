import test from 'node:test';
import assert from 'node:assert/strict';

import { adoptCardConfigCapabilities, cardVersionReloadSafetySnapshot, cardInteractionIdleSnapshot } from '../test-build/version-recovery-card.js';

test('#1669 negotiates window section writes without breaking the v1 capability', () => {
  const host = { _syncVersionRecovery() {} };
  for (const [response, expected] of [
    [{}, null], [{window_sections_api:2}, null], [{opening_features_api:1}, 1],
    [{opening_features_api:1, window_sections_api:'2'}, 1], [{opening_features_api:1, window_sections_api:2}, 2],
  ]) {
    adoptCardConfigCapabilities(host, response);
    assert.equal(host._haOpeningFeaturesApi, expected);
  }
});
import { PhysicalBodyGestureRuntime } from '../test-build/physical-body-gesture.js';
import { BackdropFrameGestureRuntime } from '../test-build/backdrop-frame-gesture.js';

const pending = (size = 0) => ({ size });
const debounce = (value = false) => ({ pending: () => value });

test('#1216 graph-change version comes only from explicit backend capability',()=>{
 const host={_syncVersionRecovery(){}};
 for(const value of [undefined,null,1,'2',true,3]){adoptCardConfigCapabilities(host,{graph_change_api:value,config:{graph_change_api:2}});assert.equal(host._haGraphChangeApi,null);}
 adoptCardConfigCapabilities(host,{graph_change_api:2});assert.equal(host._haGraphChangeApi,2);
 adoptCardConfigCapabilities(host,{});assert.equal(host._haGraphChangeApi,null);
});

test('#1045 node deletion is a literal transport capability, never a saved config grant', () => {
  const host = { _syncVersionRecovery() {} };
  adoptCardConfigCapabilities(host, { wall_node_delete_api: 1, wall_node_move_api: 1,
    config: { wall_node_delete_api: false } });
  assert.equal(host._haWallNodeDeleteApi, 1); assert.equal(host._haWallNodeMoveApi, 1);
  for (const value of [undefined, 0, 2, true, '1', null]) {
    adoptCardConfigCapabilities(host, { wall_node_delete_api: value, wall_node_move_api: 1,
      config: { wall_node_delete_api: 1 } });
    assert.equal(host._haWallNodeDeleteApi, null); assert.equal(host._haWallNodeMoveApi, 1);
  }
});

function safeHost(overrides = {}) {
  return {
    ownerDocument: { defaultView: null },
    isConnected: true,
    _config: { kiosk: true },
    get _kiosk() { return this._config?.kiosk === true; },
    _hasFixedFloor: false,
    _model: [{ id: 'f1' }, { id: 'f2' }],
    _mode: 'view',
    _editing: false,
    _loadOk: true,
    _loading: false,
    _continuityDataReady: true,
    _resumeSettling: false,
    _connectionWasLost: false,
    _booting: false,
    _bootFading: false,
    _bootSettling: false,
    _bootSoft: false,
    _continuity: {
      hasCompleteFrame: true,
      state: 'steady',
      overlayBlocksInteraction: false,
    },
    _stageEl: { clientWidth: 800, clientHeight: 600 },
    _pointers: pending(),
    _touchContacts: pending(),
    _touchSequenceMultitouch: false,
    _roomPointer: null,
    _panStart: null,
    _panLock: null,
    _pinchStart: null,
    _swipeStart: null,
    _tabDrag: null,
    _tabDragRelease: null,
    _drag: null,
    _deviceDrag: null,
    _rlResize: null,
    _resize: null,
    _editorRuntime: null,
    _opDrag: null,
    _decorDraft: null,
    _decorMove: null,
    _dtDrag: null,
    _furnTouchPending: null,
    _compassDrag: null,
    _viewportGestureDirty: false,
    _devicePositionBusy: false,
    _modeTransitionBusy: false,
    _cameraTransition: { active: false },
    _slide: '',
    _warmModeRequest: 0,
    _writesPending: 0,
    _saveConfigDebounced: debounce(),
    _pendingPhysicalWrites: pending(),
    _persistLayout: debounce(),
    _dirtyPos: pending(),
    _sentPos: pending(),
    _cyclePausedUntil: 0,
    _zoom: 1,
    _editorSecondaryDialogBlocked: false,
    _partitionDeleteDialog: null,
    _roomDeleteDialog: null,
    _backdropGuard: null,
    _vacFit: null,
    _editorSecondary: null,
    _furnPalette: null,
    _decorImagePalette: null,
    ...overrides,
  };
}

test('card adapter baseline is safe only after the full rendered card settles', () => {
  assert.deepEqual(cardVersionReloadSafetySnapshot(safeHost()), {
    connected: true,
    initialFrameSettled: true,
    viewOnly: true,
    surfacesIdle: true,
    configWritesIdle: true,
    physicalWritesIdle: true,
    layoutWritesIdle: true,
    gesturesIdle: true,
    interactionPauseElapsed: true,
    baseZoom: true,
  });
});

test('#1165 reload uses the profile reference and effective carousel interval', () => {
  const host = safeHost({ _zoom: 2, _config: { kiosk: true, cycle: 0 }, _effectiveCycle: 10, _screenAtReference: true });
  assert.equal(cardVersionReloadSafetySnapshot(host).baseZoom, true);
  host._screenAtReference = false;
  assert.equal(cardVersionReloadSafetySnapshot(host).baseZoom, false);
  host._zoom = .5;
  assert.equal(cardVersionReloadSafetySnapshot(host).baseZoom, false);
  host._effectiveCycle = 0;
  assert.equal(cardVersionReloadSafetySnapshot(host).baseZoom, true);
  host._pointers = pending(1);
  assert.equal(cardVersionReloadSafetySnapshot(host).gesturesIdle, false);
});

test('#1213 deferred profile reference and explicit Fit hold carousel/reload until applied', () => {
  for (const pending of [{ _screenReferencePending: true }, { _screenFitRequest: 'double-tap' }]) {
    const host = safeHost(pending);
    assert.deepEqual(cardInteractionIdleSnapshot(host), { gesturesIdle: false, surfacesIdle: true });
    assert.equal(cardVersionReloadSafetySnapshot(host).gesturesIdle, false);
    host._screenReferencePending = false; host._screenFitRequest = null;
    assert.deepEqual(cardInteractionIdleSnapshot(host), { gesturesIdle: true, surfacesIdle: true });
  }
});

test('#861 version reload safety sees both actual gesture owners until their state-only reset', () => {
  const plan = { plan_url: '/plan.svg', plan_aspect: 1 }, partition = { id: 'p', a: [0, 0], b: [100, 0], cm: 10 };
  const common = { queueTarget: {}, point: () => [0, 0], snap: p => p, snapshot: () => null,
    publish() {}, toast() {} };
  const physicalGesture = new PhysicalBodyGestureRuntime({ ...common,
    space: () => ({ partitions: [partition], wall_columns: [] }), storedGeometry: () => null,
    sceneUnitsPerCm: () => 25, commit() {}, select() {}, openDialog() {}, now: () => 0 });
  const backdropGesture = new BackdropFrameGestureRuntime({ ...common, plan: () => plan,
    mode: () => 'decor', tool: () => 'backdrop', gridPitch: () => 25, record() {}, save() {},
    configChanged() {}, formatLength: () => '1 m' });
  const host = safeHost({ _editorRuntime: { physicalGesture, backdropGesture } });
  const pointer = { pointerId: 1, clientX: 0, clientY: 0, stopPropagation() {}, target: null };
  assert.equal(cardVersionReloadSafetySnapshot(host).gesturesIdle, true);
  physicalGesture.begin(pointer, 'partition', 'p');
  assert.equal(cardVersionReloadSafetySnapshot(host).gesturesIdle, false);
  physicalGesture.reset();
  assert.equal(cardVersionReloadSafetySnapshot(host).gesturesIdle, true);
  backdropGesture.begin(pointer);
  assert.equal(cardVersionReloadSafetySnapshot(host).gesturesIdle, false);
  backdropGesture.reset();
  assert.equal(cardVersionReloadSafetySnapshot(host).gesturesIdle, true);
});

test('card adapter maps editor state into the kiosk reload guard', () => {
  for (const overrides of [
    { _config: { kiosk: false } },
    { _mode: 'plan' },
    { _editing: true },
  ]) {
    assert.equal(cardVersionReloadSafetySnapshot(safeHost(overrides)).viewOnly, false);
  }
});

test('#1103 runtime kiosk uses the same version-reload guards without a saved kiosk option', () => {
  const routeHost = { _kiosk: true, _config: { cycle: 0 }, _zoom: 2.4 };
  const snapshot = cardVersionReloadSafetySnapshot(safeHost(routeHost));
  assert.equal(snapshot.viewOnly, true);
  assert.equal(snapshot.baseZoom, true);
  for (const [field, overrides] of [
    ['viewOnly', { _kiosk: false }], ['viewOnly', { _mode: 'devices' }],
    ['viewOnly', { _editing: true }], ['initialFrameSettled', { _loading: true }],
    ['gesturesIdle', { _pointers: pending(1) }], ['surfacesIdle', { _editorSecondaryDialogBlocked: true }],
    ['configWritesIdle', { _writesPending: 1 }], ['physicalWritesIdle', { _pendingPhysicalWrites: pending(1) }],
    ['layoutWritesIdle', { _dirtyPos: pending(1) }], ['interactionPauseElapsed', { _cyclePausedUntil: Date.now() + 60000 }],
    ['baseZoom', { _config: { cycle: 10 } }],
  ]) assert.equal(cardVersionReloadSafetySnapshot(safeHost({ ...routeHost, ...overrides }))[field], false, field);
});

test('card adapter maps blocking surfaces into the kiosk reload guard', () => {
  for (const overrides of [
    { _editorSecondaryDialogBlocked: true },
    { _partitionDeleteDialog: {} },
    { _roomDeleteDialog: {} },
    { _backdropGuard: {} },
    { _vacFit: {} },
    { _editorSecondary: { hasOpenGroup: true } },
    { _furnPalette: {} },
    { _decorImagePalette: {} },
  ]) {
    assert.equal(cardVersionReloadSafetySnapshot(safeHost(overrides)).surfacesIdle, false);
  }
});

test('card adapter maps config writes into the kiosk reload guard', () => {
  assert.equal(cardVersionReloadSafetySnapshot(safeHost({ _writesPending: 1 })).configWritesIdle,
    false);
  assert.equal(cardVersionReloadSafetySnapshot(safeHost({
    _saveConfigDebounced: debounce(true),
  })).configWritesIdle, false);
});

test('card adapter maps interaction pause into the kiosk reload guard', () => {
  assert.equal(cardVersionReloadSafetySnapshot(safeHost({
    _cyclePausedUntil: Date.now() + 60_000,
  })).interactionPauseElapsed, false);
});

test('#894 enlarged non-carousel recovery changes only the zoom predicate', () => {
  const enlarged = { _zoom: 2.4, _config: { kiosk: true, cycle: 0 } };
  assert.equal(cardVersionReloadSafetySnapshot(safeHost(enlarged)).baseZoom, true);
  assert.equal(cardVersionReloadSafetySnapshot(safeHost({ ...enlarged, _config: { kiosk: true, cycle: 10 } })).baseZoom, false);
  assert.equal(cardVersionReloadSafetySnapshot(safeHost({ ...enlarged, _config: { kiosk: false, cycle: 0 } })).viewOnly, false);
  for (const [field, overrides] of [
    ['connected', { isConnected: false }], ['initialFrameSettled', { _loading: true }],
    ['gesturesIdle', { _pointers: pending(1) }], ['surfacesIdle', { _editorSecondaryDialogBlocked: true }],
    ['configWritesIdle', { _writesPending: 1 }], ['physicalWritesIdle', { _pendingPhysicalWrites: pending(1) }],
    ['layoutWritesIdle', { _dirtyPos: pending(1) }], ['interactionPauseElapsed', { _cyclePausedUntil: Date.now() + 60000 }],
  ]) assert.equal(cardVersionReloadSafetySnapshot(safeHost({ ...enlarged, ...overrides }))[field], false, field);
});

test('#1113 external-screen editing is a literal config/get capability, never a saved namespace grant',()=>{
  const host={_syncVersionRecovery(){}};
  adoptCardConfigCapabilities(host,{external_screens_api:1});assert.equal(host._haExternalScreensApi,1);
  adoptCardConfigCapabilities(host,{external_screens_api:2});assert.equal(host._haExternalScreensApi,2);
  adoptCardConfigCapabilities(host,{external_screens_api:3});assert.equal(host._haExternalScreensApi,3);
  for(const value of [undefined,0,4,true,'1',null]){
    adoptCardConfigCapabilities(host,{external_screens_api:value,config:{settings:{external_screens:{version:1,next_id:1,screens:[]}}}});
    assert.equal(host._haExternalScreensApi,null);
  }
});

// #1113 authenticated own config stream is an independent literal capability.
test('#1113 profile stream capability accepts only the exact protocol version',()=>{
  for(const value of [undefined,null,0,2,true,'1']) {
    const host={_syncVersionRecovery(){}};adoptCardConfigCapabilities(host,{external_screens_events_api:value});assert.equal(host._haExternalScreensEventsApi,null);
  }
  const host={_syncVersionRecovery(){}};adoptCardConfigCapabilities(host,{external_screens_events_api:1});assert.equal(host._haExternalScreensEventsApi,1);
});

test('#1330 attach is a literal runtime capability and disappears with authority/absent response',()=>{
  const host={_syncVersionRecovery(){}};
  adoptCardConfigCapabilities(host,{wall_node_attach_api:1});assert.equal(host._haWallNodeAttachApi,1);
  for(const value of [undefined,null,0,2,true,'1']){
    adoptCardConfigCapabilities(host,{wall_node_attach_api:value,config:{wall_node_attach_api:1}});
    assert.equal(host._haWallNodeAttachApi,null);
  }
  adoptCardConfigCapabilities(host,{wall_node_attach_api:1});adoptCardConfigCapabilities(host,null);
  assert.equal(host._haWallNodeAttachApi,null);
});

test('#2161 a failed finish migration has its own recovery state', () => {
  const host = { _syncVersionRecovery() {} };
  adoptCardConfigCapabilities(host, { surface_finish_api: 1, finish_appearance_recovery: true });
  assert.equal(host._haSurfaceFinishApi, 1);
  assert.equal(host._haFinishAppearanceRecovery, true);
  adoptCardConfigCapabilities(host, { surface_finish_api: 2 });
  assert.equal(host._haSurfaceFinishApi, 2);
  assert.equal(host._haFinishAppearanceRecovery, false);
});
