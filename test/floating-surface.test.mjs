import test from 'node:test';
import assert from 'node:assert/strict';
import { floatingViewport, placeFloatingSurface, placeInspectorSurface } from '../test-build/floating-surface.js';

const rect = (left, top, width, height) => ({
  left, top, width, height, right: left + width, bottom: top + height,
});

test('floating surface uses the preferred bottom side when it fits', () => {
  assert.deepEqual(
    placeFloatingSurface(rect(100, 100, 20, 20), rect(0, 0, 100, 50), {
      left: 0, top: 0, width: 500, height: 500,
    }),
    { left: 100, top: 127, side: 'bottom', maxWidth: 484, maxHeight: 484 },
  );
});

test('floating surface flips above an anchor near the lower edge', () => {
  assert.deepEqual(
    placeFloatingSurface(rect(100, 440, 20, 20), rect(0, 0, 100, 80), {
      left: 0, top: 0, width: 500, height: 500,
    }),
    { left: 100, top: 353, side: 'top', maxWidth: 484, maxHeight: 484 },
  );
});

test('floating surface shifts back inside when its trigger is below the viewport', () => {
  assert.deepEqual(
    placeFloatingSurface(rect(100, 540, 20, 20), rect(0, 0, 100, 80), {
      left: 0, top: 0, width: 500, height: 500,
    }),
    { left: 100, top: 412, side: 'top', maxWidth: 484, maxHeight: 484 },
  );
});

test('floating surface shifts inside both horizontal safe edges', () => {
  const viewport = { left: 0, top: 0, width: 500, height: 500 };
  assert.equal(placeFloatingSurface(rect(-10, 100, 20, 20), rect(0, 0, 100, 50), viewport).left, 8);
  assert.equal(placeFloatingSurface(rect(450, 100, 20, 20), rect(0, 0, 100, 50), viewport).left, 370);
});

test('oversized surfaces are constrained and pinned to the safe viewport', () => {
  assert.deepEqual(
    placeFloatingSurface(rect(20, 10, 10, 20), rect(0, 0, 900, 700), {
      left: 0, top: 0, width: 300, height: 200,
    }),
    { left: 8, top: 8, side: 'bottom', maxWidth: 284, maxHeight: 184 },
  );
});

test('visual viewport offsets are preserved for pinch zoom and virtual keyboards', () => {
  assert.deepEqual(floatingViewport({
    innerWidth: 1000,
    innerHeight: 800,
    visualViewport: { offsetLeft: 31, offsetTop: 47, width: 390, height: 520 },
  }), { left: 31, top: 47, width: 390, height: 520 });
});

test('inspector palettes align with the same left edge for both field columns', () => {
  const panel = rect(920, 0, 360, 900);
  const viewport = { left: 0, top: 0, width: 1280, height: 900 };
  for (const x of [940, 1110]) {
    const point = placeInspectorSurface(panel, rect(x, 450, 140, 36), rect(0, 0, 332, 340), viewport);
    assert.deepEqual(point, { left: 576, top: 432, side: 'left' });
    assert.equal(panel.left - (point.left + 332), 12);
  }
});

test('a left-hand compact inspector opens the palette on the free side, or centers it on phones', () => {
  const pop=rect(0,0,332,340),trigger=rect(20,320,164,32);
  assert.deepEqual(placeInspectorSurface(rect(8,8,360,794),trigger,pop,{left:0,top:0,width:990,height:810}),
    {left:380,top:300,side:'right'});
  assert.deepEqual(placeInspectorSurface(rect(8,8,374,405),trigger,pop,{left:0,top:0,width:390,height:844}),
    {left:29,top:300,side:'over'});
});

test('near the last material or a visual viewport edge, slide up without covering the panel', () => {
  const panel = rect(792, 0, 360, 720), box = rect(0, 0, 332, 368);
  const viewport = { left: 24, top: 60, width: 1100, height: 630 };
  assert.deepEqual(placeInspectorSurface(panel, rect(810, 612, 325, 32), box, viewport),
    { left: 448, top: 312, side: 'left' });
  assert.equal(placeInspectorSurface(panel, rect(810, 60, 325, 32), box, viewport).top, 70);
  assert.deepEqual(placeInspectorSurface(rect(0, 0, 360, 720), rect(10, 52, 330, 32), box,
    {left:0, top:0, width:360, height:700}), { left: 14, top: 32, side: 'over' });
});

test('inspector keeps the live object visible while preserving the 12px gap at the left of the panel', () => {
  const panel = rect(920, 0, 360, 900), trigger = rect(936, 718, 326, 36), pop = rect(0, 0, 332, 497);
  const viewport = { left: 0, top: 0, width: 1280, height: 900 };
  const above = placeInspectorSurface(panel, trigger, pop, viewport, rect(602,592,72,37));
  assert.deepEqual(above, { left: 576, top: 83, side: 'left' });
  const below = placeInspectorSurface(panel, rect(936,245,325,36), pop, viewport, rect(602,270,72,37));
  assert.deepEqual(below, { left: 576, top: 319, side: 'left' });
  assert.deepEqual(placeInspectorSurface(panel, trigger, pop, viewport, rect(110,592,72,37)),
    placeInspectorSurface(panel, trigger, pop, viewport));
});

test('short screens scroll the popup when needed but keep a usable minimum for large selections', () => {
  const panel = rect(792,0,360,720), trigger = rect(810,613,325,32), box = rect(0,0,332,497);
  const viewport = { left:0,top:0,width:1152,height:720 };
  assert.deepEqual(placeInspectorSurface(panel, trigger, box, viewport, rect(501,490,80,40)),
    { left:448,top:10,side:'left',maxHeight:468 });
  assert.deepEqual(placeInspectorSurface(panel, trigger, box, viewport, rect(100,30,640,660)),
    { left:448,top:213,side:'left' });
});
