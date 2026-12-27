import assert from 'node:assert/strict';
import test from 'node:test';
import { annotateSpaceGraphOpeningRuns } from '../test-build/graph-opening-run.js';
import { commitGraphEditResult } from '../test-build/graph-edit-intent.js';
import { migrateGraphSpace } from '../test-build/plan-graph.js';

globalThis.customElements ??= { get: () => undefined, define() {} };
const { HouseplanEditorRuntime } = await import('../test-build/houseplan-editor-runtime.js');

function fixture({ width = .4, corner = false, thicknessChange = false, savedHost = false } = {}) {
  const opening = { id: 'old-window', type: 'window', x: .46, y: 0, angle: 0, length: width };
  const poly = corner ? [[0, 0], [.5, 0], [.5, 1], [0, 1]] : [[0, 0], [.5, 0], [1, 0], [1, 1], [0, 1]];
  const space = migrateGraphSpace({
    id: 'floor', cell_cm: 1, rooms: [{ id: 'basement', poly }],
    wall_segments: poly.map((a, i) => ({ id: 'wall-' + i, a, b: poly[(i + 1) % poly.length],
      cm: i === 1 && thicknessChange ? 30 : 20 })),
    openings: [],
  }, { sourceModelVersion: 10 }).space;
  if (savedHost) {
    const wall = space.wall_segments.find(({ a, b }) => a[1] === 0 && b[1] === 0
      && Math.min(a[0], b[0]) === 0);
    opening.host = { kind: 'wall', id: wall.id,
      ...(wall.a[0] === 0 ? { t: .92, tq: ['23', '25'] } : { t: .08, tq: ['2', '25'] }) };
  }
  space.openings = [opening];
  annotateSpaceGraphOpeningRuns(space);
  const before = structuredClone(space);
  const toasts = [];
  let committed;
  const host = {
    _curSpaceCfg: space, _spaceModel: () => space, _spaceH: 1000, _cellCm: 1, _gridPitch: 1000 / 240,
    _serverCfg: { model_version: 11 }, _haSceneHeightsApi: 1,
    _openingDialog: {
      id: opening.id, type: 'window', x: opening.x * 1000, y: opening.y * 1000, angle: 0,
      lengthCm: 96, lengthTouched: false, contact: '', lock: '', invert: false, flipH: false, flipV: false,
    },
    _t: key => key, _showToast: (_message, key) => toasts.push(key), requestUpdate() {},
  };
  const runtime = Object.assign(Object.create(HouseplanEditorRuntime.prototype), {
    // These are width/sill writes, with no selected dimension to reposition.
    host, properties: { openingReference: () => null }, _geometrySnapshot: () => before,
    _commitPhysicalGeometry(_label, baseline, _points, _history, intent) {
      committed = commitGraphEditResult(baseline, space, intent).space;
      return true;
    },
  });
  return { before, host, toasts, get saved() { return committed; }, save: () => runtime._saveOpening() };
}

test('saving an unchanged unbound legacy window restores the host across a straight wall seam', () => {
  const subject = fixture();
  const top = subject.before.wall_segments.filter(wall => wall.a[1] === 0 && wall.b[1] === 0);
  assert.equal(top.length, 2, 'the saved wall is split underneath the window');
  subject.save();
  assert.deepEqual(subject.toasts, []);
  const [window] = subject.saved.openings;
  assert.equal(window.host.kind, 'wall');
  assert.equal(window.host.id, top.find(wall => Math.min(wall.a[0], wall.b[0]) === 0).id);
  assert.deepEqual([window.x, window.y, window.length], [.46, 0, .4]);
  assert.deepEqual(subject.saved.plan_graph, subject.before.plan_graph);
  assert.equal(subject.host._openingDialog, null);
});

test('if the window cannot fit before a real corner, keep the dialog and report the wall binding problem', () => {
  const subject = fixture({ corner: true });
  const draft = subject.host._openingDialog;
  subject.save();
  assert.deepEqual(subject.toasts, ['toast.opening_wall_binding_failed']);
  assert.equal(subject.saved, undefined);
  assert.strictEqual(subject.host._openingDialog, draft);
  assert.deepEqual(subject.host._curSpaceCfg.openings, subject.before.openings);
});

test('editing a crossing window retains its exact existing anchor and saves its new sill height', () => {
  const subject = fixture({ savedHost: true });
  subject.host._openingDialog.x += 1e-10; // representational drift in the displayed centre
  subject.host._openingDialog.sill_height_cm = 92;
  subject.save();
  assert.deepEqual(subject.toasts, []);
  const [window] = subject.saved.openings;
  assert.deepEqual(window.host, subject.before.openings[0].host);
  assert.deepEqual([window.x, window.y, window.length, window.sill_height_cm], [.46, 0, .4, 92]);
  assert.deepEqual(subject.saved.plan_graph, subject.before.plan_graph);
});

test('collinear walls of different thickness do not authorize a crossing window', () => {
  const subject = fixture({ thicknessChange: true });
  subject.save();
  assert.deepEqual(subject.toasts, ['toast.opening_wall_binding_failed']);
  assert.equal(subject.saved, undefined);
});
