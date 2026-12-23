/** #1278: visible Properties must not consume an active opening's Escape. */
import assert from 'node:assert/strict';
import { launch, finish } from './serve.mjs';
import { currentGraphFixture, editGraphFixture } from './helpers/graph-fixture.mjs';
import { hostedRoomOpening } from './helpers/hosted-opening.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { fitVisibleView } from './helpers/view-controls.mjs';
import { currentCoordinateFixture } from './golden/coordinate-fixture.mjs';

const {config,coordinateScales}=await currentCoordinateFixture({config:currentGraphFixture({ spaces: [{ id: 'f1', title: 'Opening Escape',
  rooms: [{ id: 'room', name: 'Room', poly: [[.1,.1],[.9,.1],[.9,.8],[.1,.8]] }],
  openings: [{ id: 'opening', type: 'window', x: .3, y: .1, angle: 0, length: .1 }],
}], markers: [], settings: { filter_seeded: true } })});
editGraphFixture(config, 'f1', { kind: 'thickness', rooms: ['room'], cm: 15 },
  draft => { for (const wall of draft.wall_segments) wall.cm = 15; });
editGraphFixture(config, 'f1', { kind: 'openings', ids: ['opening'] }, draft => {
  draft.openings = [hostedRoomOpening(draft, draft.openings[0])];
});
const sourceScale=coordinateScales.f1;
const { page, browser } = await launch({ width: 2000, height: 1000 });
try {
  await prepareDesktopControls(page);
  await page.evaluate(async config => {
    const hp = window.__hpTest, card = window.__card;
    await hp.setServerConfig(config); await hp.switchSpace('f1');
    await hp.setMode('plan'); await hp.setTool('select'); await hp.waitForWrites();
    window.__openingEscapeWrites = [];
    const call = card.hass.callWS.bind(card.hass);
    card.hass = { ...card.hass, callWS: async message => {
      if (message.type === 'houseplan/config/set') window.__openingEscapeWrites.push(structuredClone(message));
      return call(message);
    } };
  }, config);
  const settle = async () => {
    await page.waitForFunction(() => !window.__card._modeTransitionBusy && !window.__card._cameraTransition.active);
    await page.evaluate(() => window.__hpTest.settled());
  };
  await settle();
  await fitVisibleView(page);
  await settle();
  const sample = () => page.evaluate(() => {
    const c = window.__card;
    return { config: c._serverCfg, writes: window.__openingEscapeWrites.length,
      history: c._geometryHistory.size, drag: !!c._opDrag, moved: !!c._opDrag?.moved,
      properties: c._editorRuntime.properties.identity?.kind };
  });
  const point = dx => page.evaluate(dx => {
    const c = window.__card;
    const opening = c._openingsR.find(item => item.id === 'opening');
    const m = c.renderRoot.querySelector('svg.plan-svg > g').getScreenCTM();
    const p = new DOMPoint(opening.rx + dx, opening.ry).matrixTransform(m);
    return { x:Math.round(p.x), y:Math.round(p.y) };
  }, dx*sourceScale);
  const begin = async () => {
    const a = await point(0), b = await point(150);
    await page.mouse.move(a.x,a.y); await page.mouse.down();
    await page.mouse.move(b.x,b.y,{steps:5}); await settle();
    const held = await sample(); assert.equal(held.drag,true, `opening must capture pointer at ${JSON.stringify(a)}`); assert.equal(held.moved,true);
    assert.equal(held.properties,'opening','the visible opening Properties owns selection');
  };
  const before = await sample();
  await begin();
  await page.keyboard.press('Escape'); await settle();
  const escaped = await sample();
  assert.equal(escaped.drag,false,'Escape retires the gesture before pointerup');
  for (const key of ['config','writes','history']) assert.deepEqual(escaped[key],before[key],key);
  await page.mouse.up(); await settle();
  const released = await sample();
  for (const key of ['config','writes','history']) assert.deepEqual(released[key],before[key],`late up ${key}`);
  await begin(); await page.mouse.up();
  await page.evaluate(() => window.__hpTest.waitForWrites()); await settle();
  const accepted = await sample();
  assert.equal(accepted.writes,before.writes+1); assert.equal(accepted.history,before.history+1);
  assert.notDeepEqual(accepted.config,before.config,'the next deliberate gesture can still commit');
} finally { await finish(browser,{}); }
