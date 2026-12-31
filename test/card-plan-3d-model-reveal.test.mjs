import assert from 'node:assert/strict';
import test from 'node:test';
import { CardPlan3d } from '../test-build/card-plan-3d.js';

test('a late model frame wakes the waiting floor only after its current copy', () => {
  const attributes = new Set(['data-hp-plan-3d-ready']);
  const canvas = {
    ownerDocument: { defaultView: null },
    closest: () => null,
    hasAttribute: key => attributes.has(key),
    setAttribute: key => attributes.add(key),
    removeAttribute: key => attributes.delete(key),
  };
  const view = {};
  const root = {
    querySelector: selector => selector.startsWith('canvas') ? canvas : view,
    querySelectorAll: () => [],
  };
  let modelRevision = 1, floorPaints = 0, redraws = 0;
  let phase = 'waiting', floorCanEnter = false;
  const submitted = [];
  const card = new CardPlan3d({
    root: () => root, authority: () => 'local', pitch: () => 1, space: () => 'ground-floor',
    switchPhase: () => phase, floorKey: () => 'ground-floor|geometry',
    floorPainted: () => {
      floorPaints++;
      if (floorCanEnter && card.hasCurrentPaint()) phase = 'entering';
    },
    frameScope: () => `ground-floor|camera|models:${modelRevision}`,
    structureScope: () => 'ground-floor|geometry', continuityToken: () => 1,
    needsPaintProof: () => false, contacts: () => undefined,
    view: () => ({ x: 0, y: 0, w: 100, h: 100 }),
    redraw: () => redraws++, connected: () => true,
    report: () => {}, failedPaint: phase => assert.fail('unexpected renderer failure: ' + phase),
  });
  card.runtime = { Plan3dHost: class {
    keepsFullPixels = true;
    outputBlocked = false;
    constructor(canvas, view, offset, fail, paint) {
      this.canvas = canvas; this.view = view; this.paint = paint;
    }
    present(presentation, crop, markers, outlines, stamp) { submitted.push(stamp); }
    layoutSize() { return { width: 100, height: 100 }; }
    dispose() {}
  } };
  card.presentation = { world: { visualScale: 1, display: {} }, preset: {}, sectionHeight: 10 };
  const paintedMarkers = new Set();
  const paint = stamp => card.host.paint(paintedMarkers, new Set(), true, stamp);
  card.sync(); paint(submitted[0]);
  assert.equal(card.hasCurrentPaint(), true);
  assert.equal(floorPaints, 1);

  modelRevision++;
  card.sync();
  assert.equal(card.hasCurrentPaint(), false, 'geometry-only frame cannot reveal decoded models');
  paint(submitted[0]);
  assert.equal(card.hasCurrentPaint(), false, 'an obsolete copy cannot release the new frame');
  assert.equal(floorPaints, 1);
  paint(submitted[1]);
  assert.equal(card.hasCurrentPaint(), true);
  assert.equal(floorPaints, 2, 'same-floor model completion must offer the current copy');
  floorCanEnter = true;
  paint(submitted[1]);
  assert.equal(phase, 'entering', 'a repeat of the same stamp can release a waiting floor');
  assert.equal(floorPaints, 3);
  paint(submitted[1]);
  assert.equal(floorPaints, 3, 'a repeated copy cannot restart the entrance');
  assert.equal(redraws, 0, 'floor readiness does not schedule an unconditional redraw');
  card.dispose();
});

test('#2136 waiting for the first 3D frame keeps a status that is already on screen', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const window = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: globalThis });
  t.after(() => { if (window) Object.defineProperty(globalThis, 'window', window); else delete globalThis.window; });
  const wait = shown => {
    const card = new CardPlan3d({ authority: () => 'local', frameScope: () => undefined, report() {},
      protectScene() {}, connected: () => true, redraw() {}, statusShown: () => shown });
    card.waitForInitialFrame('3d-model-frame');
    return card;
  };
  assert.equal(wait(true).statusVisible, true);
  const quiet = wait(false);
  assert.equal(quiet.statusVisible, false, 'a short recovery without a status stays quiet');
  t.mock.timers.tick(150);
  assert.equal(quiet.statusVisible, true);
});
