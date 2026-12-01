import assert from 'node:assert/strict';
import test from 'node:test';
import { CardPlan3d } from '../test-build/card-plan-3d.js';

test('a late model frame wakes the waiting floor only after its current copy', () => {
  const attributes = new Set(['data-hp-plan-3d-ready']);
  const canvas = {
    hasAttribute: key => attributes.has(key),
    setAttribute: key => attributes.add(key),
    removeAttribute: key => attributes.delete(key),
  };
  const view = {};
  const root = {
    querySelector: selector => selector.startsWith('canvas') ? canvas : view,
    querySelectorAll: () => [],
  };
  let modelRevision = 1, redraws = 0;
  const submitted = [];
  const card = new CardPlan3d({
    root: () => root, authority: () => 'local', pitch: () => 1,
    switchPhase: () => 'waiting', floorKey: () => 'ground-floor|geometry',
    frameScope: () => `ground-floor|camera|models:${modelRevision}`,
    structureScope: () => 'ground-floor|geometry', continuityToken: () => 1,
    needsPaintProof: () => false, contacts: () => undefined,
    view: () => ({ x: 0, y: 0, w: 100, h: 100 }),
    redraw: () => redraws++, connected: () => true,
    failedPaint: () => assert.fail('unexpected renderer failure'),
  });
  card.runtime = { Plan3dHost: class {
    keepsFullPixels = true;
    outputBlocked = false;
    constructor(canvas, view, offset, fail, paint) {
      this.canvas = canvas; this.view = view; this.paint = paint;
    }
    present(presentation, crop, markers, outlines, stamp) { submitted.push(stamp); }
    dispose() {}
  } };
  card.presentation = { preset: {}, sectionHeight: 10 };
  const paintedMarkers = new Set();
  const paint = stamp => card.host.paint(paintedMarkers, new Set(), true, stamp);
  card.sync(); paint(submitted[0]);
  assert.equal(card.hasCurrentPaint(), true);
  redraws = 0;

  modelRevision++;
  card.sync();
  assert.equal(card.hasCurrentPaint(), false, 'geometry-only frame cannot reveal decoded models');
  paint(submitted[0]);
  assert.equal(card.hasCurrentPaint(), false, 'an obsolete copy cannot release the new frame');
  assert.equal(redraws, 0);
  paint(submitted[1]);
  assert.equal(card.hasCurrentPaint(), true);
  assert.equal(redraws, 1, 'same-floor model completion must wake the waiting reveal');
  paint(submitted[1]);
  assert.equal(redraws, 1, 'repeated copies do not restart the entrance');
  card.dispose();
});
