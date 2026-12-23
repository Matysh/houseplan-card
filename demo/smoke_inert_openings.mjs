import { launch, checkAll, finish } from './serve.mjs';
import { currentGraphFixture, editGraphFixture } from './helpers/graph-fixture.mjs';
import { hostedRoomOpening } from './helpers/hosted-opening.mjs';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';
import { openingHitPoint } from './helpers/opening-hit.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const fixture = (locked = false) => {
  const { config } = projectViewPlanPair(currentGraphFixture({
    spaces: [{
      id: 'f1', title: 'Inert door', cell_cm: 5, settings: { show_borders: true },
      rooms: [{ id: 'r1', poly: [[.1, .1], [.9, .1], [.9, .85], [.1, .85]] }],
    }],
    markers: [], settings: { filter_seeded: true },
  }), {});
  // A View door must be attached to a physical carrier, not a plan-only orphan.
  editGraphFixture(config, 'f1', { kind: 'thickness', rooms: ['r1'], cm: 15 },
    draft => { for (const wall of draft.wall_segments) wall.cm = 15; });
  editGraphFixture(config, 'f1', { kind: 'openings', ids: ['op1'] }, draft => {
    draft.openings = [hostedRoomOpening(draft, {
      id: 'op1', type: 'door', x: 2.75, y: .5, angle: 0, length: 90 / 240,
      ...(locked ? { lock: 'lock.front_door' } : {}),
    })];
  });
  return config;
};
const { page, browser } = await launch({ width: 1500, height: 860 });
await prepareDesktopControls(page);
const res = await page.evaluate(async ({ unlocked, locked }) => {
  const out = {};
  const c = window.__card;
  const sr = () => c.shadowRoot || c.renderRoot;
  // Prove device cursors on the seeded demo, before installing the isolated door.
  out.viewDevCursor = getComputedStyle(sr().querySelector('.dev')).cursor;
  await window.__hpTest.setMode('devices');
  out.devModeCursor = getComputedStyle(sr().querySelector('.dev')).cursor;
  await window.__hpTest.setMode('view');
  await window.__hpTest.setServerConfig(unlocked);
  const hit = sr().querySelector('.op-hit');
  out.hasOpening = !!hit;
  const cs = hit ? getComputedStyle(hit) : null;
  out.viewInert = cs ? cs.pointerEvents === 'none' && cs.cursor === 'default' : null;
  out.lockBadgeInert = (() => { const l = sr().querySelector('.oplock'); return l ? getComputedStyle(l).pointerEvents === 'none' : 'no-badge'; })();
  // View: клик по открыванию ничего не открывает
  c._opClick({ stopPropagation(){} }, c._openingsR.find(item => item.id === 'op1'));
  out.viewClickNoop = !c._openingInfo && !c._openingDialog;
  // бейдж замка: замок привязан → бейдж кликабелен и открывает инфо
  await window.__hpTest.setServerConfig(locked);
  const badge = sr().querySelector('.oplock');
  out.badgeShown = !!badge;
  const bcs = badge ? getComputedStyle(badge) : null;
  out.badgeClickableInView = bcs ? bcs.pointerEvents === 'auto' && bcs.cursor === 'pointer' : null;
  badge?.click(); await window.__hpTest.settled();
  out.badgeOpensInfo = !!c._openingInfo;
  c._openingInfo = null;
  // Plan: the opening is selectable and its dialog opens on a double click.
  await window.__hpTest.setMode('plan');
  await window.__hpTest.setTool('select');
  out.badgeInertInPlan = (() => { const b = sr().querySelector('.oplock'); return b ? getComputedStyle(b).pointerEvents === 'none' : 'no-badge'; })();
  const cs2 = getComputedStyle(sr().querySelector('.op-hit'));
  out.planInteractive = cs2.pointerEvents === 'auto' && cs2.cursor === 'grab';
  return out;
}, { unlocked: fixture(), locked: fixture(true) });
const opening = page.locator('houseplan-card [data-id="op1"] .op-hit');
await page.evaluate(async () => {
  window.__card._fitAll(); // Fixture framing; the opening actions below use real pointer events.
  await window.__hpTest.settled();
});
await page.waitForFunction(() => !window.__card._cameraTransition.active);
const click = await openingHitPoint(opening);
await page.mouse.click(click.x, click.y);
await page.evaluate(() => window.__hpTest.settled());
res.planSingleClickSelects = await page.evaluate(() => {
  const card = window.__card;
  const selection = card._editorRuntime.properties.identity;
  return selection?.kind === 'opening' && selection.objectId === 'op1' && !card._openingDialog;
});
const edit = await openingHitPoint(opening);
await page.mouse.dblclick(edit.x, edit.y);
await page.evaluate(() => window.__hpTest.settled());
res.planDoubleClickEdits = await page.evaluate(() => window.__card._openingDialog?.id === 'op1');
// значения зафиксированы прогоном на v1.43.1 и сверены с кодом (audit T1)
checkAll(res, {
  "lockBadgeInert": "no-badge",
  "viewDevCursor": "pointer",
  "devModeCursor": "grab",
});
await finish(browser, res);
