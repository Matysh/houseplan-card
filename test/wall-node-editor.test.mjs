import test from 'node:test';
import assert from 'node:assert/strict';
import { nothing } from 'lit';
import { WallNodeEditor } from '../test-build/wall-node-editor.js';
import { commitWallSegmentModel, WallSegmentModelError } from '../test-build/wall-segment-model.js';
import { decodePoint, pointToNumbers } from '../test-build/plan-exact.js';
import { applyNodeMove, prepareNodeMove, structuralWallNodes } from '../test-build/wall-node-move.js';

function setup({ legacy = false, hitRadius = 0.0012, deleteEnabled = false,
  screenPoint = ev => [ev.clientX, ev.clientY], pixelUnits = .0001 } = {}) {
  const raw = { model_version: 10, spaces: [{ id: 'f', rooms: [], wall_segments: [],
    partitions: [{ id: 'w', a: [0, 0], b: [1, 0], cm: 0 }] }], markers: [], settings: {} };
  const cfg = legacy ? raw : commitWallSegmentModel(raw).config;
  const context = { enabled: true, api: true, space: 'f', revision: 1 };
  const capture = new Set(), lifecycle = [];
  const stage = { style: {}, setPointerCapture: p => { lifecycle.push('capture'); capture.add(p); },
    hasPointerCapture: p => capture.has(p), releasePointerCapture: p => capture.delete(p) };
  const window = new EventTarget(), toasts = [], writes = [], recorded = [];
  const frames = new Map(); let frameId = 0, autoFrames = true;
  const flushFrame = () => { const ready = [...frames.values()]; frames.clear(); for (const run of ready) run(0); };
  window.requestAnimationFrame = run => { const id = ++frameId; frames.set(id, run);
    if (autoFrames) setImmediate(() => { const task = frames.get(id); frames.delete(id); task?.(0); });
    return id; };
  window.cancelAnimationFrame = id => frames.delete(id);
  const listeners = new Set(), add = window.addEventListener.bind(window), remove = window.removeEventListener.bind(window);
  window.addEventListener = (type, listener) => { if (type === 'pagehide') listeners.add(listener); add(type, listener); };
  window.removeEventListener = (type, listener) => { if (type === 'pagehide') listeners.delete(listener); remove(type, listener); };
  let paintResolve, paint = Promise.resolve(), writeResolve, writeGate = Promise.resolve();
  let fail = null, retireOnWrite = false, validPreview = true;
  const changes = [], validations = [];
  const port = { context: () => context, config: () => cfg,
    screenPoint, unitsPerPixel: () => pixelUnits, hitRadius: units => units ? hitRadius : .0006,
    stage: () => stage, root: () => ({ querySelectorAll: () => [] }),
    document: { defaultView: window, createElementNS: () => ({ style: {}, classList: { add() {} }, appendChild() {} }) },
    text: key => key, toast: text => toasts.push(text),
    freezeViewport: () => lifecycle.push('freeze'),
    changed: () => { lifecycle.push('changed'); changes.push([editor.busy, recorded.length]); },
    validate: (...args) => { validations.push(args); return validPreview; }, paintOpportunity: () => paint,
    write: async h => {
      writes.push(h); await writeGate; if (fail) throw fail;
      if (retireOnWrite) { context.revision++; editor.paint(); }
      const nodes = structuralWallNodes(h.beforeSpace);
      assert.ok(h.intent.node_id && h.intent.target_p, 'current editor sends exact identity-owned intent');
      const node = nodes.find(n => n.nodeId === h.intent.node_id);
      const r = applyNodeMove(prepareNodeMove(h.beforeSpace, node, nodes), h.intent.target, h.intent.axis);
      assert.equal(r.ok, true);
      assert.deepEqual(r.space.plan_graph.nodes.find(n => n.id === h.intent.node_id).p, h.intent.target_p);
      return { ...cfg, spaces: [r.space] };
    }, record: (...args) => recorded.push(args), history: async () => {} };
  if (deleteEnabled) port.delete = {
    context: () => context, navigation: () => 0, epoch: () => 0, claim: () => () => true,
    beforeIntent: () => true, basis: () => ({}), validate: () => true,
    write: async () => { assert.fail('right down is not a delete command'); },
    record: () => { assert.fail('right down cannot create history'); },
  };
  const editor = new WallNodeEditor(port);
  let pointer = [0, 0];
  // A native up reports the current pointer, not an implicit jump to origin.
  const ev = (type, x = type === 'pointerup' ? pointer[0] : 0, y = type === 'pointerup' ? pointer[1] : 0, patch = {}) => {
    pointer = [x, y];
    return ({ type, pointerId: 1, pointerType: 'mouse',
    isPrimary: true, button: 0, detail: 1, clientX: x, clientY: y, composedPath: () => [stage],
    preventDefault() {}, stopImmediatePropagation() {}, ...patch });
  };
  return { cfg, context, capture, stage, lifecycle, editor, ev, writes, recorded, toasts, window, listeners, changes, validations, frames,
    holdFrames: () => { autoFrames = false; }, flushFrame,
    refusePreview: () => { validPreview = false; },
    holdPaint: () => { paint = new Promise(resolve => { paintResolve = resolve; }); },
    holdWrite: () => { writeGate = new Promise(resolve => { writeResolve = resolve; }); },
    finishWrite: () => writeResolve(),
    finishPaint: () => paintResolve(), refuse: (code = 'refused') => { fail = Object.assign(new Error(code), { code }); }, retireAtWrite: () => { retireOnWrite = true; } };
}
test('#1835 column under a node receives the halo but not the painted dot', () => {
  for (const [offset, captured] of [[.0005, true], [.0009, false]]) {
    const s = setup();
    const column = { matches: selector => selector === '[data-hp="wall-column"]' };
    const down = s.ev('pointerdown', offset, 0, { composedPath: () => [column, s.stage] });
    assert.equal(s.editor.guardEvent(down), captured);
    assert.equal(s.capture.has(1), captured);
    s.editor.cancel();
  }
});

// structuredClone intentionally drops Symbol annotations; retain them when
// proving that graph-derived source/carrier metadata was never mutated.
const snapshot = value => {
  if (Array.isArray(value)) return value.map(snapshot);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Reflect.ownKeys(value)
    .filter(key => Object.prototype.propertyIsEnumerable.call(value, key))
    .map(key => [key, snapshot(value[key])]));
};

const replacePartitions = (s, partitions) => {
  s.cfg.spaces[0] = commitWallSegmentModel({ model_version: 10,
    spaces: [{ id: 'f', rooms: [], partitions }], markers: [], settings: {} }).config.spaces[0];
  s.cfg.model_version = 11;
};
const settle = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; return { promise: new Promise(r => { resolve = r; }), resolve: v => resolve(v) }; };

test('#928: Select omits unsafe legacy handles without repairing data or weakening writes', () => {
  const s = setup({ legacy: true });
  const bad = { id: 'duplicate-contour', a: [0, 0], b: [0, 1], cm: 15 };
  s.cfg.spaces[0].wall_segments = [bad, snapshot(bad)];
  const before = snapshot(s.cfg);
  for (let i = 0; i < 3; i++) assert.equal(s.editor.render(), nothing);
  assert.equal(s.editor.guardEvent(s.ev('pointerdown')), false);
  assert.equal(s.editor.dragging, false);
  assert.equal(s.capture.size, 0);
  assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
  assert.deepEqual(s.cfg, before);
  assert.throws(() => commitWallSegmentModel(s.cfg),
    error => error instanceof WallSegmentModelError && error.reason === 'invalid-room' && /duplicate-id/.test(error.message));
  s.cfg.spaces[0].wall_segments = [];
  assert.notEqual(s.editor.render(), nothing, 'a new valid snapshot restores handles');
  assert.equal(s.editor.guardEvent(s.ev('pointerdown')), true);
  s.editor.dispose();
});

test('#928: unexpected topology exceptions remain visible instead of being swallowed', () => {
  const s = setup();
  const failure = new TypeError('unexpected source failure');
  let serializations = 0;
  Object.defineProperty(s.cfg.spaces[0], 'toJSON', { value() {
    // Let the cache key be read; fail during the subsequent topology
    // projection so this still exercises its selective error handling.
    if (++serializations === 2) throw failure;
    return snapshot(this);
  } });
  assert.throws(() => s.editor.render(), error => error === failure);
  s.editor.dispose();
});

test('#1750: wall-node topology does not read settings outside its floor', () => {
  const s = setup();
  Object.defineProperty(s.cfg, 'markers', { get() { assert.fail('topology read unrelated markers'); } });
  assert.notEqual(s.editor.render(), nothing);
  s.editor.dispose();
});

test('a successful node capture freezes the presented viewport before the first preview paint', async () => {
  const s = setup(); s.holdFrames();
  assert.equal(s.editor.guardEvent(s.ev('pointerdown')), true);
  assert.equal(s.editor.dragging, true);
  assert.deepEqual(s.lifecycle, ['capture', 'freeze', 'changed']);
  s.editor.guardEvent(s.ev('pointermove', .25, .3)); s.flushFrame();
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.writes.length, 1); assert.equal(s.recorded.length, 1);
  assert.equal(s.lifecycle.filter(phase => phase === 'freeze').length, 1);
  s.editor.dispose();
});

test('#1457 right mouse down is consumed before downstream gesture owners without acquiring Move', () => {
  for (const enabled of [true, false]) {
    const s = setup({ deleteEnabled: true }); s.context.enabled = enabled;
    const calls = [];
    const event = s.ev('pointerdown', 0, 0, { button: 2,
      preventDefault: () => calls.push('prevent'), stopImmediatePropagation: () => calls.push('stop') });
    try {
      assert.equal(s.editor.guardEvent(event), enabled);
      assert.deepEqual(calls, enabled ? ['prevent', 'stop'] : []);
      assert.equal(s.editor.dragging, false);
      assert.equal(s.editor.activePointerId, null);
      assert.equal(s.capture.size, 0);
      assert.deepEqual(s.lifecycle, []);
      assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
    } finally { s.editor.dispose(); }
  }
});

test('rejected node presses and failed capture do not acquire the viewport', () => {
  for (const rejection of ['disabled', 'outside', 'miss', 'busy', 'touch', 'secondary',
    'nonprimary', 'api', 'ambiguous', 'unsupported', 'capture-failed']) {
    const s = setup(); let event = s.ev('pointerdown');
    if (rejection === 'disabled') s.context.enabled = false;
    else if (rejection === 'outside') event = s.ev('pointerdown', 0, 0, { composedPath: () => [] });
    else if (rejection === 'miss') event = s.ev('pointerdown', .5, .5);
    else if (rejection === 'busy') s.editor.busy = true;
    else if (rejection === 'touch') event = s.ev('pointerdown', 0, 0, { pointerType: 'touch' });
    else if (rejection === 'secondary') event = s.ev('pointerdown', 0, 0, { button: 2 });
    else if (rejection === 'nonprimary') event = s.ev('pointerdown', 0, 0, { isPrimary: false });
    else if (rejection === 'api') s.context.api = false;
    else if (rejection === 'ambiguous') replacePartitions(s, [
      { id: 'w', a: [0, 0], b: [1, 0], cm: 0 },
      { id: 'near', a: [0, .0005], b: [1, .0005], cm: 0 }]);
    else if (rejection === 'unsupported') replacePartitions(s, [
      { id: 'h', a: [-1, 0], b: [1, 0], cm: 0 },
      { id: 'v', a: [0, -1], b: [0, 1], cm: 0 },
      { id: 'd', a: [-1, -1], b: [1, 1], cm: 0 },
    ]);
    else s.stage.setPointerCapture = () => { s.lifecycle.push('capture'); throw new Error('capture refused'); };
    s.editor.guardEvent(event);
    assert.equal(s.editor.dragging, false, rejection);
    assert.equal(s.capture.size, 0, rejection);
    assert.deepEqual(s.lifecycle, rejection === 'capture-failed' ? ['capture'] : [], rejection);
    assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
    if (rejection === 'ambiguous') assert.deepEqual(s.toasts, ['node_move_ambiguous']);
    if (rejection === 'unsupported') assert.deepEqual(s.toasts, ['node_move_unsupported_junction']);
    s.editor.dispose();
  }
});

test('native event turns share one frame and repeated snapped positions reuse the candidate', async () => {
  const s = setup(); s.holdFrames(); s.editor.guardEvent(s.ev('pointerdown'));
  for (const x of [.2, .25, .3]) {
    s.editor.guardEvent(s.ev('pointermove', x, .3)); await settle();
  }
  assert.equal(s.frames.size, 1); assert.equal(s.validations.length, 0);
  s.flushFrame();
  assert.deepEqual(s.editor.preview.sp.partitions[0].a, [.3, .3]);
  assert.equal(s.validations.length, 1);
  const candidate = s.editor.preview.sp, paints = s.changes.length;
  for (let i = 0; i < 5; i++) {
    s.editor.guardEvent(s.ev('pointermove', .30001, .30001)); s.flushFrame();
  }
  assert.equal(s.editor.preview.sp, candidate); assert.equal(s.validations.length, 1);
  assert.equal(s.changes.length, paints); s.editor.dispose();
});

test('#1844 pointer capture does not jump and the imperial preview is the exact committed target', async () => {
  const s = setup();
  Object.assign(s.cfg.spaces[0], { coordinate_version: 1, cell_cm: 1 });
  s.context.stepCm = 2.54;
  s.holdFrames();
  s.editor.guardEvent(s.ev('pointerdown', .0008, 0));
  s.editor.guardEvent(s.ev('pointermove', .00081, .00001)); s.flushFrame();
  assert.equal(s.validations.length, 0);
  s.editor.guardEvent(s.ev('pointermove', .0008 - 2.54 / 240, 2.54 / 240)); s.flushFrame();
  const preview = s.editor.preview.sp;
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.writes.length, 1);
  assert.deepEqual(s.writes[0].intent.target_p, ['q', '-127', '12000', '127', '12000']);
  assert.deepEqual(s.recorded[0][1].plan_graph, preview.plan_graph);
  assert.equal('stepCm' in s.writes[0].intent, false);
  s.editor.dispose();
});

test('#1851 pointer intent has one exact preview and write across rotated and zoomed viewports', async () => {
  const turns = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const results = new Map();
  // Keep the millimetre displacement outside the nearby-wall guide radius.
  for (const step of [.1, .5, 2.54]) for (const pixels of [50000, 125000]) for (const [c, s] of turns) {
    const screen = (x, y) => [96 + pixels * (c * x - s * y), 64 + pixels * (s * x + c * y)];
    const project = ev => {
      const x = (ev.clientX - 96) / pixels, y = (ev.clientY - 64) / pixels;
      return [c * x + s * y, -s * x + c * y];
    };
    const h = setup({ screenPoint: project, pixelUnits: 1 / pixels });
    const origin = [.12343, -.04375];
    replacePartitions(h, [{ id: 'w', a: origin, b: [1, origin[1]], cm: 0 }]);
    Object.assign(h.cfg.spaces[0], { coordinate_version: 1, cell_cm: 1 });
    h.context.stepCm = step;
    h.holdFrames();
    assert.equal(h.editor.guardEvent(h.ev('pointerdown', ...screen(origin[0] + 1 / pixels, origin[1]))), true);
    const target = screen(origin[0] + 1 / pixels + step / 240, origin[1] - step / 240);
    h.editor.guardEvent(h.ev('pointermove', ...target)); h.flushFrame();
    const preview = h.editor.preview.sp;
    h.editor.guardEvent(h.ev('pointerup', ...target)); await settle();
    assert.equal(h.writes.length, 1);
    assert.deepEqual(h.recorded[0][1].plan_graph, preview.plan_graph);
    const { target: point, target_p: exact } = h.writes[0].intent;
    assert.ok(Math.abs(point[0] - origin[0] - step / 240) < 1e-12);
    assert.ok(Math.abs(point[1] - origin[1] + step / 240) < 1e-12);
    if (results.has(step)) assert.deepEqual(exact, results.get(step));
    else results.set(step, exact);
    h.editor.dispose();
  }
});

test('#1851 Shift constrains a free node to the same exact diagonal in preview and write', async () => {
  const h = setup();
  Object.assign(h.cfg.spaces[0], { coordinate_version: 1, cell_cm: 1 });
  h.context.stepCm = .5;
  h.holdFrames();
  assert.equal(h.editor.guardEvent(h.ev('pointerdown')), true);
  h.editor.guardEvent(h.ev('pointermove', .27, .20, { shiftKey: true }));
  h.flushFrame();
  const preview = h.editor.preview.sp.plan_graph;
  h.editor.guardEvent(h.ev('pointerup', .27, .20, { shiftKey: true }));
  await settle();
  assert.equal(h.writes.length, 1);
  const { target, target_p } = h.writes[0].intent;
  assert.deepEqual(target, [113 / 480, 113 / 480]);
  assert.deepEqual(pointToNumbers(decodePoint(target_p)), target);
  assert.deepEqual(h.recorded[0][1].plan_graph, preview);
  h.editor.dispose();
});

test('sub-epsilon movement on the free axis cannot retarget the proved snapped candidate', async () => {
  const s = setup(); s.holdFrames(); s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', 1, .3)); s.flushFrame();
  const original = s.editor.preview.sp;
  s.editor.guardEvent(s.ev('pointermove', 1, .3000000009)); s.flushFrame();
  assert.equal(s.editor.preview.sp, original);
  assert.equal(s.validations.length, 1, 'the canonical snapped point is unchanged');
  assert.deepEqual(s.editor.preview.sp.partitions[0].a, [1, .3]);
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.deepEqual(s.writes[0].intent.target, [1, .3], 'write commits the same canonical point that was previewed');
  assert.deepEqual(s.writes[0].intent.target_p, ['l', '240', '72']);
  s.editor.dispose();
});

test('crossing geometry guides preserve an exact off-grid target', async () => {
  const s = setup(); s.holdFrames();
  replacePartitions(s, [
    { id: 'w', a: [0, 0], b: [1, 0], cm: 0 },
    { id: 'guide', a: [0, 0], b: [2, .300001], cm: 0 },
  ]);
  s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', 1, .300001)); s.flushFrame();
  assert.deepEqual(s.editor.preview.sp.partitions.find(w => w.id === 'w').a, [1, .300001]);
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.deepEqual(s.writes[0].intent.target, [1, .300001]);
  assert.deepEqual(s.writes[0].intent.target_p, ['q', '1', '1', '300001', '1000000']);
  s.editor.dispose();
});

test('exact targets closer than the node tolerance are proved separately', async () => {
  const s = setup(); s.holdFrames();
  replacePartitions(s, [
    { id: 'w', a: [0, 0], b: [1, 0], cm: 0 },
    { id: 'g1', a: [0, 0], b: [2, .300001], cm: 0 },
    { id: 'g2', a: [0, 0], b: [2.5, .3000010008], cm: 0 },
  ]);
  s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', 1, .300001)); s.flushFrame();
  assert.equal(s.editor.session.invalid, 'invalid', 'the first exact target is refused');
  s.editor.guardEvent(s.ev('pointermove', 1, .3000010008)); s.flushFrame();
  assert.equal(s.editor.session.invalid, null, 'the refusal does not cover the neighbouring exact target');
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.deepEqual(s.writes[0]?.intent.target, [1, .3000010008]);
  s.editor.dispose();
});

test('pending frame release flushes the newest target and cannot run again after commit', async () => {
  const s = setup(); s.holdFrames(); s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', .2, .3)); await settle();
  s.editor.guardEvent(s.ev('pointermove', .4, .3)); await settle();
  assert.equal(s.validations.length, 0);
  s.editor.guardEvent(s.ev('pointerup')); await settle(); s.flushFrame();
  assert.equal(s.frames.size, 0); assert.equal(s.writes.length, 1);
  assert.deepEqual(s.writes[0].intent.target, [.4, .3]);
  assert.equal(s.validations.filter(v => !v[2]).length, 1);
  assert.equal(s.recorded.length, 1); s.editor.dispose();
});

test('a guide-only change paints without computing a candidate and a repeated refusal stays refused', async () => {
  const s = setup(); s.holdFrames(); s.editor.guardEvent(s.ev('pointerdown'));
  s.context.stepCm = 10;
  const capturedPaints = s.changes.length;
  s.editor.guardEvent(s.ev('pointermove', 0, .0007)); s.flushFrame();
  assert.equal(s.validations.length, 0); assert.equal(s.editor.preview, null);
  assert.equal(s.changes.length, capturedPaints + 1, 'origin axis guide was painted');
  s.context.stepCm = 1;
  s.refusePreview(); s.editor.guardEvent(s.ev('pointermove', .25, .3)); s.flushFrame();
  assert.equal(s.editor.invalid, 'invalid'); const candidate = s.editor.preview.sp;
  s.editor.guardEvent(s.ev('pointermove', .25001, .30001)); s.flushFrame();
  assert.equal(s.validations.length, 1); assert.equal(s.editor.preview.sp, candidate);
  assert.equal(s.editor.invalid, 'invalid');
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0); s.editor.dispose();
});

test('X keeps the first unambiguous carrier even when later native events precede the frame', () => {
  const s = setup(); s.holdFrames();
  replacePartitions(s, [
    { id: 'h', a: [-1, 0], b: [1, 0], cm: 0 },
    { id: 'v', a: [0, -1], b: [0, 1], cm: 0 },
  ]);
  s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', .25, .001));
  s.editor.guardEvent(s.ev('pointermove', .1, .3));
  s.flushFrame();
  assert.equal(s.editor.invalid, null);
  const walls = s.editor.preview.sp.partitions;
  assert.deepEqual(walls.find(w => w.id === 'h').a, [-1, 0]);
  assert.deepEqual(walls.find(w => w.id === 'h~1').b, [1, 0]);
  assert.ok(walls.filter(w => w.id === 'h' || w.id === 'h~1').every(w => w.a[1] === 0 && w.b[1] === 0),
    'both stable carrier children keep the frozen horizontal axis');
  assert.deepEqual(walls.map(w => w.id), s.cfg.spaces[0].partitions.map(w => w.id), 'no preview identity reconstruction');
  assert.ok(walls.some(w => w.a[0] === .1 || w.b[0] === .1)); s.editor.dispose();
});

test('pending frames retire on cancel, context changes and disposal without a late candidate', () => {
  for (const terminal of ['cancel', 'revision', 'floor', 'permission', 'dispose', 'pointercancel', 'lostpointercapture']) {
    const s = setup(); s.holdFrames(); s.editor.guardEvent(s.ev('pointerdown'));
    s.editor.guardEvent(s.ev('pointermove', .25, .3));
    if (terminal === 'cancel') s.editor.cancel();
    else if (terminal === 'dispose') s.editor.dispose();
    else if (terminal === 'revision') s.context.revision++;
    else if (terminal === 'floor') s.context.space = 'other';
    else if (terminal === 'permission') s.context.enabled = false;
    else s.editor.guardEvent(s.ev(terminal));
    s.flushFrame();
    assert.equal(s.frames.size, 0); assert.equal(s.editor.dragging, false);
    assert.equal(s.editor.preview, null); assert.equal(s.validations.length, 0);
    assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0); s.editor.dispose();
  }
});

test('queued release flushes the last move and waits for paint before any write/history', async () => {
  const s = setup(); s.holdPaint();
  assert.equal(s.editor.guardEvent(s.ev('pointerdown')), true);
  s.editor.guardEvent(s.ev('pointermove', 0.25, 0.3));
  s.editor.guardEvent(s.ev('pointerup'));
  assert.deepEqual(s.editor.preview.sp.partitions[0].a, [0.25, 0.3]);
  assert.deepEqual(s.cfg.spaces[0].partitions[0].a, [0, 0]);
  assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
  s.finishPaint(); await settle();
  assert.equal(s.writes.length, 1); assert.equal(s.recorded.length, 1);
  assert.equal(s.editor.dragging, false); assert.equal(s.capture.size, 0);
  s.editor.dispose();
});

test('cancel or disposal while the final paint awaits prevents the write and history', async () => {
  for (const terminal of ['cancel', 'dispose']) {
    const s = setup(); s.holdPaint(); s.editor.guardEvent(s.ev('pointerdown'));
    s.editor.guardEvent(s.ev('pointermove', .25, .3)); s.editor.guardEvent(s.ev('pointerup'));
    s.editor[terminal](); s.finishPaint(); await settle();
    assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
    assert.equal(s.editor.preview, null); assert.equal(s.capture.size, 0); s.editor.dispose();
  }
});

test('a delivered retired frame cannot flush a newer gesture', () => {
  const s = setup(); s.holdFrames(); s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', .2, .3));
  const retired = [...s.frames.values()][0]; s.editor.cancel();
  s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointermove', .4, .3));
  retired(0);
  assert.equal(s.validations.length, 0); assert.equal(s.frames.size, 1);
  s.flushFrame(); assert.deepEqual(s.editor.preview.sp.partitions[0].a, [.4, .3]);
  assert.equal(s.validations.length, 1); s.editor.dispose();
});

test('own revision adoption before history record still refreshes the enabled Undo toolbar', async () => {
  const s = setup(); s.retireAtWrite();
  s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointermove', 0.25, 0.3));
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.recorded.length, 1); assert.equal(s.editor.busy, false);
  assert.deepEqual(s.changes.at(-1), [false, 1]); s.editor.dispose();
});
test('cancel kills queued move, release and delayed activation; new down re-arms', async () => {
  const s = setup();
  s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', 0.25, 0.3));
  assert.equal(s.editor.cancel(), true);
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.editor.preview, null); assert.equal(s.writes.length, 0);
  assert.equal(s.editor.guardEvent(s.ev('click')), true);
  assert.equal(s.editor.guardEvent(s.ev('pointerdown')), true);
  assert.equal(s.capture.size, 1); s.editor.dispose();
});
test('last invalid candidate cannot commit the previous valid preview', async () => {
  const s = setup(); s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', 0.25, 0.3)); await settle();
  assert.ok(s.editor.preview);
  s.editor.guardEvent(s.ev('pointermove', 5_000_001, 5_000_002));
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
  assert.equal(s.editor.dragging, false); s.editor.dispose();
});

test('retired node tail blocks only compatible stage clicks, not keyboard or toolbar activation', async () => {
  for (const commit of [false, true]) {
    const s = setup(); s.editor.guardEvent(s.ev('pointerdown'));
    s.editor.guardEvent(s.ev('pointermove', .25, .3));
    if (commit) { s.editor.guardEvent(s.ev('pointerup')); await settle(); } else s.editor.cancel();
    assert.equal(s.editor.guardEvent(s.ev('click', 0, 0, { detail: 0 })), false, 'keyboard click inside stage');
    assert.equal(s.editor.guardEvent(s.ev('click', 0, 0, { composedPath: () => [{ toolbar: true }] })), false,
      'unrelated toolbar click outside stage');
    assert.equal(s.editor.guardEvent(s.ev('click')), true, 'late compatible click still suppressed');
    assert.equal(s.writes.length, Number(commit)); assert.equal(s.recorded.length, Number(commit));
    s.editor.dispose();
  }
});
test('external revision while final paint awaits wins, without restoring frozen config', async () => {
  const s = setup(); s.holdPaint(); s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointermove', 0.25, 0.3)); s.editor.guardEvent(s.ev('pointerup'));
  const nodes = structuralWallNodes(s.cfg.spaces[0]), n = nodes.find(n => n.point[0] === 0 && n.point[1] === 0);
  const foreign = applyNodeMove(prepareNodeMove(s.cfg.spaces[0], n, nodes), [.5, .5], null);
  assert.equal(foreign.ok, true);
  s.cfg.spaces[0] = foreign.space; s.context.revision++;
  s.finishPaint(); await settle();
  assert.equal(s.writes.length, 0); assert.deepEqual(s.cfg.spaces[0].partitions[0].a, [0.5, 0.5]);
  s.editor.dispose();
});

test('a paint after context adoption cancels before touching detached live groups', () => {
  for (const change of ['disabled', 'space', 'revision', 'api']) {
    const s = setup(); s.editor.guardEvent(s.ev('pointerdown'));
    if (change === 'disabled') s.context.enabled = false;
    if (change === 'space') s.context.space = 'other';
    if (change === 'revision') s.context.revision++;
    if (change === 'api') s.context.api = false;
    // The fake root deliberately has no querySelector: reaching DOM construction
    // instead of retiring the stale session fails, even without a browser.
    assert.doesNotThrow(() => s.editor.paint());
    assert.equal(s.editor.dragging, false); assert.equal(s.capture.size, 0);
    assert.equal(s.writes.length, 0); s.editor.dispose();
  }
});
for (const terminal of ['pointercancel', 'lostpointercapture', 'second-pointer', 'pagehide', 'floor', 'permission']) {
  test(`${terminal} aborts without a write/history entry and clears capture`, async () => {
    const s = setup(); s.editor.guardEvent(s.ev('pointerdown'));
    s.editor.guardEvent(s.ev('pointermove', 0.25, 0.3)); await settle();
    if (terminal === 'second-pointer') s.editor.guardEvent(s.ev('pointerdown', 0, 0, { pointerId: 2, pointerType: 'touch' }));
    else if (terminal === 'pagehide') s.window.dispatchEvent(new Event('pagehide'));
    else if (terminal === 'floor' || terminal === 'permission') {
      if (terminal === 'floor') s.context.space = 'another'; else s.context.enabled = false;
      s.editor.render();
    } else s.editor.guardEvent(s.ev(terminal));
    s.editor.guardEvent(s.ev('pointerup')); await settle();
    assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
    assert.equal(s.capture.size, 0); assert.equal(s.editor.preview, null); s.editor.dispose();
  });
}
test('disabled capability and touch fail closed; unchanged click writes nothing', async () => {
  const s = setup(); s.context.api = false;
  assert.equal(s.editor.guardEvent(s.ev('pointerdown')), true);
  assert.equal(s.capture.size, 0); assert.deepEqual(s.toasts, ['node_move_update_required']);
  s.context.api = true;
  assert.equal(s.editor.guardEvent(s.ev('pointerdown', 0, 0, { pointerType: 'touch' })), false);
  s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0); s.editor.dispose();
});
test('refused server write leaves no optimistic geometry for the next writer', async () => {
  const s = setup(); s.refuse(); const baseline = snapshot(s.cfg);
  s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointermove', 0.25, 0.3));
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.writes.length, 1); assert.equal(s.recorded.length, 0); assert.deepEqual(s.cfg, baseline);
  assert.equal(s.editor.busy, false); assert.equal(s.editor.preview, null); s.editor.dispose();
});
test('#891 AC4 actual node editor release distinguishes conflict, proof and temporary backend/transport refusal', async () => {
  for (const [code, expected] of [
    ['conflict', 'node_move_write_conflict'], ['node_move_invalid', 'node_move_invalid'],
    ['timeout', 'node_move_write_unavailable'], ['node_move_backend_unavailable', 'node_move_write_unavailable'],
    ['node_move_unknown', 'node_move_write_unavailable'], ['wall_model_client_outdated', 'node_move_update_required'],
  ]) {
    const s = setup(); s.refuse(code); const baseline = snapshot(s.cfg);
    s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointermove', .25, .3));
    s.editor.guardEvent(s.ev('pointerup')); await settle();
    assert.deepEqual(s.toasts, [expected], code);
    assert.equal(s.recorded.length, 0, code); assert.deepEqual(s.cfg, baseline, code);
    assert.equal(s.writes.length, 1, 'one attempt, never automatic resend');
    s.editor.dispose();
  }
});
test('#891 AC4 a late refusal of a retired native gesture cannot add a toast/history in the new context', async () => {
  const s = setup(); s.holdWrite(); s.refuse('timeout');
  s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointermove', .25, .3));
  s.editor.guardEvent(s.ev('pointerup')); await settle();
  assert.equal(s.writes.length, 1);
  s.context.space = 'other'; s.context.revision++; s.editor.paint();
  s.finishWrite(); await settle();
  assert.equal(s.recorded.length, 0); assert.deepEqual(s.toasts, []);
  assert.equal(s.context.space, 'other'); assert.equal(s.editor.busy, false);
  s.editor.dispose();
});
test('100 accepted/cancelled gestures leave one listener and no transient state; disposal removes it', async () => {
  const s = setup(); assert.equal(s.listeners.size, 1);
  for (let i = 0; i < 100; i++) {
    s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointermove', .25, .3));
    if (i % 2) s.editor.guardEvent(s.ev('pointerup')); else s.editor.cancel();
    await settle();
    assert.equal(s.listeners.size, 1); assert.equal(s.capture.size, 0);
    assert.equal(s.editor.preview, null); assert.equal(s.editor.cache, null);
    assert.equal(s.editor.touched.size, 0); assert.equal(s.editor.liveRoots.length, 0);
    assert.equal(s.editor.sourceGhost, null); assert.equal(s.editor.sourceCoverage, null);
  }
  assert.equal(s.writes.length, 50); s.editor.dispose(); assert.equal(s.listeners.size, 0);
});

test('#843 AC7: an own accepted write during the gesture advances its revision; any other change retires', async () => {
  for (const holds of [true, false]) {
    const s = setup(), bases = [], checks = [];
    s.editor.port.basis = space => { const basis = { epoch: 7, space, floor: 'start' }; bases.push(basis); return basis; };
    s.editor.port.holds = basis => { checks.push(basis); return holds; };
    const write = s.editor.port.write; let sent = null;
    s.editor.port.write = (history, basis) => { sent = basis; return write(history, basis); };
    s.editor.guardEvent(s.ev('pointerdown')); s.editor.guardEvent(s.ev('pointermove', .25, .3)); await settle();
    s.context.revision++; // the own Save that waited (or flew) is accepted mid-gesture
    s.editor.guardEvent(s.ev('pointermove', .26, .3)); await settle();
    assert.equal(s.editor.dragging, holds); assert.deepEqual(checks, [bases[0]]);
    s.editor.guardEvent(s.ev('pointermove', .27, .3)); await settle();
    assert.equal(checks.length, 1, 'the advanced revision is the new start; no repeated floor proof per frame');
    s.editor.guardEvent(s.ev('pointerup')); await settle();
    assert.equal(s.writes.length, Number(holds)); assert.equal(s.recorded.length, Number(holds));
    if (holds) assert.equal(sent, bases[0], 'the write is judged against the gesture start, not the current state');
    s.editor.dispose();
  }
});
test('#843 node history: one transaction at a time, busy until the port settles', async () => {
  const s = setup(), gate = deferred(), calls = [];
  s.editor.port.history = direction => { calls.push(direction); return gate.promise; };
  s.editor.history('undo'); s.editor.history('undo'); s.editor.history('redo');
  assert.deepEqual(calls, ['undo']); assert.equal(s.editor.busy, true);
  assert.deepEqual(s.changes.at(-1), [true, 0], 'toolbar learns the busy state at once');
  assert.equal(s.editor.guardEvent(s.ev('pointerdown')), true); assert.equal(s.capture.size, 0, 'no capture over a pending command');
  gate.resolve(); await settle();
  assert.equal(s.editor.busy, false); assert.deepEqual(s.changes.at(-1), [false, 0]);
  s.editor.history('redo'); assert.deepEqual(calls, ['undo', 'redo']); s.editor.dispose();
});

test('#1305 pointerup consumes its actual final coordinate; an offset click does not move', async () => {
  const s = setup();
  s.editor.guardEvent(s.ev('pointerdown', .0005, 0));
  s.editor.guardEvent(s.ev('pointerup', .0005, 0)); await settle();
  assert.equal(s.writes.length, 0); assert.equal(s.recorded.length, 0);
  s.editor.guardEvent(s.ev('pointerdown'));
  s.editor.guardEvent(s.ev('pointerup', .25, .3)); await settle();
  assert.equal(s.writes.length, 1); assert.deepEqual(s.writes[0].intent.target, [.25, .3]);
  s.editor.dispose();
});


test('visible node edge captures either endpoint before the wall body, and cancel writes nothing (#1259)', () => {
  for (const x of [0.0019, 1 - 0.0019]) {
    const f = setup({ hitRadius: 0.002 });
    const before = structuredClone(f.cfg);
    assert.equal(f.editor.guardEvent(f.ev('pointerdown', x, 0)), true);
    assert.equal(f.editor.dragging, true);
    assert.equal(f.capture.has(1), true);
    f.editor.cancel();
    assert.equal(f.editor.dragging, false);
    assert.equal(f.capture.size, 0);
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.cfg, before);
  }
});
