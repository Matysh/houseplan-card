// #1070 AC7: rotated editor gestures save canonical geometry.
// #1829: inspect the painted wall geometry while the native mouse is held.
import assert from 'node:assert/strict';
import { launch, check, finish, requirePinnedBrowser } from './serve.mjs';
import { editGraphFixture } from './helpers/graph-fixture.mjs';
import { hostedRoomOpening } from './helpers/hosted-opening.mjs';
import { createFixtureStore } from './srv/fixture-state.js';
import { commitWallSegmentModel } from '../test-build/wall-segment-model.js';
import { applyNodeMove, prepareNodeMove, structuralWallNodes } from '../test-build/wall-node-move.js';
requirePinnedBrowser();
const initial = commitWallSegmentModel({ spaces: [{ id: 'rotate-editor', title: 'Canonical editing', coordinate_version: 1, cell_cm: 1,
  view_box: [0,0,1,1], rooms: [{ id: 'room', name: 'Room', area: null,
    poly: [[.05,.05],[.95,.05],[.95,.95],[.35,.95],[.35,.6],[.05,.6]] }],
  partitions: [{ id: 'node-wall', a: [.2,.4], b: [.6,.4], cm: 25 },
    { id: 'thin-wall', a: [.2,.2], b: [.6,.2], cm: 0 }],
  openings: [{ id: 'window', type: 'window', x: .7, y: .05, angle: 0, length: .08 }],
  plan_url: '/local/1829-background.svg', zero_wall_style: 'dashed', decor: [] }],
  markers: [{ id: 'moving', binding: 'virtual', space: 'rotate-editor', name: 'Moving', icon: 'mdi:home' }],
  settings: { filter_seeded: true, known_devices: [], new_device_ids: [] } }).config;
const carrier = initial.spaces[0].wall_segments.find(wall => wall.a[1] === .05 && wall.b[1] === .05);
assert.ok(carrier, 'the rotation fixture needs the top contour as the window carrier');
editGraphFixture(initial, 'rotate-editor', { kind: 'thickness', edges: [{ kind: 'wall', id: carrier.id }], cm: 15 },
  draft => { draft.wall_segments.find(wall => wall.id === carrier.id).cm = 15; });
editGraphFixture(initial, 'rotate-editor', { kind: 'openings', ids: ['window'] }, draft => {
  draft.openings = [hostedRoomOpening(draft, draft.openings[0])];
});
let store, nodeWrites;
const { page, browser } = await launch({ width: 1200, height: 1050 });
const card = page.locator('houseplan-card');
await page.route('**/local/1829-background.svg*', route => route.fulfill({
  contentType: 'image/svg+xml',
  body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M10 15H85V65H65" fill="none" stroke="#468"/></svg>',
}));
await page.emulateMedia({ reducedMotion: 'reduce' });
// Wire-only fixture: retain real CAS and the canonical node transaction used by
// the existing #803 browser fixture; no gesture or coordinate method is replaced.
await page.exposeFunction('rotationEditorWire', message => {
  if (message.type === 'houseplan/config/get') return { ...store.handle(message), wall_node_move_api: 1, coordinate_api: 1 };
  if (message.type === 'houseplan/wall/node_move') {
    const saved = store.handle({ type: 'houseplan/config/get' });
    assert.equal(message.expected_rev, saved.rev);
    const source = message.direction === 'undo' ? message.before_space : saved.config.spaces[0];
    const nodes = structuralWallNodes(source);
    const node = nodes.find(n => Math.hypot(n.point[0] - message.intent.point[0], n.point[1] - message.intent.point[1]) < 1e-8);
    const moved = applyNodeMove(prepareNodeMove(source, node, nodes, message.intent.split_ids), message.intent.target, message.intent.axis);
    assert.equal(moved.ok, true);
    const config = commitWallSegmentModel({ ...saved.config, spaces: [message.direction === 'undo' ? source : moved.space] }).config;
    const rev = store.pushConfig(config); nodeWrites.push(structuredClone(message));
    return { config, rev, ok: true };
  }
  return store.handle(message) ?? null;
});
const wait = async () => {
  await page.waitForFunction(() => { const c = window.__card; return !c._booting && !c._bootSoft && !c._modeTransitionBusy && !c._cameraTransition.active && !c._refitRaf && !c._pendingRefitSize; });
  await page.evaluate(async () => { await window.__hpTest.waitForWrites(); await window.__hpTest.settled(); });
};
const point = (x, y) => card.locator('.decorlayer').evaluate((ink, p) => {
  const result = new DOMPoint(p[0], p[1]).matrixTransform(ink.getScreenCTM()); return { x: result.x, y: result.y };
}, [x,y]);
const click = async (x,y) => { const p = await point(x,y); await page.mouse.click(p.x,p.y); };
const drag = async (a,b) => { await page.mouse.move(a.x,a.y); await page.mouse.down(); await page.mouse.move(b.x,b.y,{steps:8}); await page.mouse.up(); await wait(); };
const center = async locator => { const r = await locator.boundingBox({ timeout: 5000 }); return {x:r.x+r.width/2,y:r.y+r.height/2}; };
const close = (a, b) => !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) < 1;
const paint = (target, y) => page.evaluate(({ target, y }) => {
  const root = window.__card.renderRoot;
  const live = root.querySelector('[data-hp-node-live="2"]');
  const reference = root.querySelector('.decorlayer');
  const at = (el, x, y) => {
    const matrix = el?.getScreenCTM();
    if (!matrix) return null;
    const pos = new DOMPoint(x, y).matrixTransform(matrix);
    return { x: pos.x, y: pos.y };
  };
  const expected = at(reference, ...target);
  const mid = at(reference, (target[0] + 600) / 2, (target[1] + y) / 2);
  const active = live?.querySelector('.hp-node-handle');
  const probe = (el, p) => new DOMPoint(p.x, p.y).matrixTransform(el.getScreenCTM().inverse());
  const masonry = [...(live?.querySelectorAll('.wallbodies path[fill-rule]') ?? [])]
    .some(path => path.isPointInFill(probe(path, mid)));
  const thinEnd = [...(live?.querySelectorAll('.zero-wall') ?? [])].flatMap(line => [
    [line, line.x1.baseVal.value, line.y1.baseVal.value],
    [line, line.x2.baseVal.value, line.y2.baseVal.value],
  ]).filter(([, x, y]) => Math.hypot(x - target[0], y - target[1]) < .001)
    .map(([line, x, y]) => at(line, x, y));
  const axis = [...(live?.querySelectorAll('.plan-snap-line') ?? [])].find(line => {
    const a = [line.x1.baseVal.value, line.y1.baseVal.value];
    const b = [line.x2.baseVal.value, line.y2.baseVal.value];
    return (a[0] === target[0] && a[1] === target[1] && b[0] === 600 && b[1] === y)
      || (b[0] === target[0] && b[1] === target[1] && a[0] === 600 && a[1] === y);
  });
  const farNode = root.querySelector('.hp-node-handle[cx="950"][cy="950"]');
  const fill = root.querySelector('[data-hp-node-live="1"] path.room');
  const ghost = live?.querySelector('.hp-node-source');
  const opening = live?.querySelector('[data-id="window"]');
  const openingTranslation = opening?.transform.baseVal.getItem(0).matrix;
  const witnesses = [...root.querySelectorAll('[data-context="node"] [data-hp="wall-side-dimension"]')]
    .flatMap(row => {
      const line = row.querySelector('[data-hp="dimension-witnesses"] line');
      return line ? [{
        actual: at(line, line.x1.baseVal.value, line.y1.baseVal.value),
        expected: at(reference, ...JSON.parse(row.dataset.from)),
      }] : [];
    });
  return {
    active: active ? at(active, active.cx.baseVal.value, active.cy.baseVal.value) : null,
    expected, mid, masonry, thinEnd,
    axis: at(axis, ...target), fill: at(fill, ...target), ghost: at(ghost, 330, y),
    oldMid: at(reference, 330, y),
    opening: at(opening, 0, 0),
    expectedOpening: openingTranslation && at(reference, openingTranslation.e, openingTranslation.f),
    witnesses,
    fixed: {
      far: at(farNode, 950, 950),
      grid: at(root.querySelector('[data-hp-live-grid]'), 100, 100),
      backdrop: at(root.querySelector('[data-hp="backdrop"]'), 100, 100),
    },
  };
}, { target, y });
const heldDrag = async (rotation, y, targets, terminal) => {
  const node = card.locator('.hp-node-handle[cx="200"][cy="' + y + '"]');
  const start = await center(node);
  const before = await paint([200, y], y);
  const writeCount = nodeWrites.length;
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (const target of targets) {
    const next = await point(...target);
    await page.mouse.move(next.x, next.y, { steps: 4 });
    await page.waitForFunction(([x, y]) => {
      const node = window.__card.renderRoot.querySelector('[data-hp-node-live="2"] [data-hp-node-state="preview"] .hp-node-handle');
      return node && Math.abs(+node.getAttribute('cx') - x) < .001 && Math.abs(+node.getAttribute('cy') - y) < .001;
    }, target, { timeout: 5000 }).catch(async error => {
      console.log(await page.evaluate(() => {
        const c = window.__card, e = c._editorRuntime.nodeMove;
        return { invalid: e.invalid, dragging: e.dragging, target: e.session?.target };
      }));
      throw error;
    });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const frame = await paint(target, y);
    const label = rotation + '° before ' + terminal + ' at ' + target.join(',');
    check(label + ' active node and construction line align', close(frame.active, next) && close(frame.axis, next));
    check(label + ' real wall geometry aligns', y === 400 ? frame.masonry : frame.thinEnd.some(end => close(end, next)));
    check(label + ' fill and source ghost align', close(frame.fill, next) && close(frame.ghost, frame.oldMid));
    check(label + ' distant node, grid and backdrop stay fixed', Object.keys(before.fixed)
      .every(key => close(frame.fixed[key], before.fixed[key])));
    if (y === 400) {
      check(label + ' opening aligns', close(frame.opening, frame.expectedOpening));
      check(label + ' dimension witnesses align with the floor', frame.witnesses.length > 0
        && frame.witnesses.every(witness => close(witness.actual, witness.expected)));
    }
    check(label + ' records no write while held', nodeWrites.length === writeCount);
  }
};
const previewRetired = () => page.evaluate(() => {
  const root = window.__card.renderRoot;
  return !root.querySelector('[data-hp-node-live]')
    && ![...root.querySelectorAll('svg [style]')].some(element => element.style.mask.includes('#hp-node-'));
});
const results = [];
try {
  for (const rotation of [0,90,180,270]) {
    store = createFixtureStore(initial, { moving: { s: 'rotate-editor', x:.4, y:.65 } }); nodeWrites = [];
    await page.evaluate(rotation => {
      const old = window.__card, hass = window.__mkHass(), original = hass.callWS;
      hass.devices = {}; hass.entities = {}; hass.states = {}; hass.connection = { ...hass.connection };
      hass.callWS = async message => message.type.endsWith('registry/list') ? []
        : await window.rotationEditorWire(message) ?? original(message);
      const c = document.createElement('houseplan-card'); c.setConfig({type:'custom:houseplan-card',rotation});
      old.remove(); document.getElementById('host').append(c); window.__card = c; c.hass = hass;
    }, rotation);
    await wait();
    await page.evaluate(async () => { await window.__hpTest.setMode('plan'); await window.__hpTest.setTool('draw'); }); await wait();
    await click(650,750); await click(850,750); await page.keyboard.press('Escape'); await wait();
    const afterDraw = store.handle({ type:'houseplan/config/get' }).config.spaces[0];
    const drawn = afterDraw.partitions.find(wall => !['node-wall', 'thin-wall'].includes(wall.id));
    check(`wall drawing at ${rotation} saves a real segment`, !!drawn && drawn.a[1] === .75 && drawn.b[1] === .75);
    await page.evaluate(() => window.__hpTest.setTool('select')); await wait();
    const focus = await point(410, 410);
    await page.mouse.move(focus.x, focus.y);
    await page.mouse.wheel(0, -180);
    await page.waitForFunction(() => window.__hpTest.viewFrameSnapshot().camera.zoom > 1);
    await wait();
    const pan = await point(740, 300);
    await drag(pan, { x: pan.x + 18, y: pan.y - 14 });
    check(rotation + '° fixture has zoom and pan', !close(pan, await point(740, 300))
      && await page.evaluate(() => window.__hpTest.viewFrameSnapshot().camera.zoom > 1));
    await heldDrag(rotation, 400, [[250,450],[250,500]], 'release');
    await page.mouse.up();
    await wait();
    const movedNode = card.locator('.hp-node-handle[cx="250"][cy="500"]');
    check(rotation + '° release keeps the projected position', close(await center(movedNode), await point(250,500))
      && await previewRetired());
    check(rotation + '° release saves one canonical transaction', nodeWrites.length === 1
      && Math.abs(nodeWrites[0].intent.target[0] - .25) < 1e-8 && Math.abs(nodeWrites[0].intent.target[1] - .5) < 1e-8);
    await page.keyboard.press('Control+z');
    await wait();
    const restored = store.handle({ type: 'houseplan/config/get' }).config.spaces[0];
    check(rotation + '° undo restores the room, walls and opening', nodeWrites.length === 2
      && nodeWrites[1].direction === 'undo'
      && JSON.stringify([restored.rooms, restored.wall_segments, restored.openings])
        === JSON.stringify([afterDraw.rooms, afterDraw.wall_segments, afterDraw.openings]));
    await heldDrag(rotation, 200, [[250,250],[250,300]], 'Esc');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await wait();
    check(rotation + '° Esc retires preview without writing', await previewRetired() && nodeWrites.length === 2);
    await heldDrag(rotation, 200, [[250,250]], 'pointercancel');
    await page.evaluate(() => {
      const c = window.__card;
      c._stageEl.dispatchEvent(new PointerEvent('pointercancel', {
        pointerId: c._editorRuntime.nodeMove.activePointerId, bubbles: true, composed: true,
      }));
    });
    await page.mouse.up();
    await wait();
    check(rotation + '° pointercancel retires preview without writing', await previewRetired() && nodeWrites.length === 2);
    if (rotation >= 180) continue;
    await page.mouse.wheel(0, 180);
    await wait();
    await page.evaluate(() => window.__hpTest.setMode('devices')); await wait();
    const device = card.locator('[data-hp="device"][data-id="moving"]');
    await drag(await center(device), await point(500,700));
    const layout = store.handle({type:'houseplan/layout/get'}).layout.moving;
    check(`device drag at ${rotation} saves the intended canonical point`, Math.abs(layout.x - .5) < .0002 && Math.abs(layout.y - .7) < .0002);
    const nudgeBefore = await center(device);
    await page.keyboard.press('ArrowRight'); await wait();
    const nudgeAfter = await center(device);
    check(`keyboard right at ${rotation} moves right on screen`, nudgeAfter.x > nudgeBefore.x + 1 && Math.abs(nudgeAfter.y - nudgeBefore.y) < 1);
    await page.evaluate(async () => { await window.__hpTest.setMode('decor'); await window.__hpTest.setTool('rect'); }); await wait();
    await drag(await point(500,650), await point(600,750));
    const saved = store.handle({type:'houseplan/config/get'}).config.spaces[0];
    const shape = saved.decor.find(shape => shape.kind === 'rect');
    check(`decor creation at ${rotation} saves a canonical rectangle`, !!shape && Math.abs(shape.x-.5)<1e-8 && Math.abs(shape.y-.65)<1e-8
      && Math.abs(shape.w-.1)<1e-8 && Math.abs(shape.h-.1)<1e-8);
    results.push({ wall: {a:drawn.a,b:drawn.b,cm:drawn.cm}, node: nodeWrites[0].intent.target, device: {x:layout.x,y:layout.y},
      decor: {x:shape.x,y:shape.y,w:shape.w,h:shape.h} });
  }
  check('wall/node/decor gestures store identical numbers with and without a quarter turn', JSON.stringify({...results[0],device:null}) === JSON.stringify({...results[1],device:null}));
  check('device drag differs by less than native subpixel precision', Math.abs(results[0].device.x-results[1].device.x)<.0002
    && Math.abs(results[0].device.y-results[1].device.y)<.0002);
} finally { await browser.close(); finish(); }
