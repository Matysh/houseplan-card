import assert from 'node:assert/strict';
import { launch, reportPageErrors } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { clickHeaderAction } from './helpers/header-actions.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const fixture = currentGraphFixture({ settings: { volumetric_view: false }, markers: [], spaces: [{
  settings: { show_borders: true, transparent_walls_3d: true, wall_fill: { c: '#526378', a: .38 } },
  id: 'skylight-floor', title: 'Skylight floor', coordinate_version: 1, cell_cm: 1, view_box: [0, 0, 5, 5],
  partitions: [{ id: 'wall', cm: 23, a: [1.1, 1.15], b: [3, 1.15] }],
  rooms: [{ id: 'room', name: 'Attic', poly: [[.75, .75], [4.25, .75], [4.25, 4.25], [.75, 4.25]] }],
}] });
const { browser, page } = await launch({ width: 1500, height: 940 });
const card = page.locator('houseplan-card');
const panel = card.locator('[data-hp="roof-properties"]');
const windowSelector = '[data-hp="roof-window"]';
const settled = () => page.evaluate(() => window.__hpTest.settled());
const writesIdle = () => page.evaluate(() => window.__hpTest.waitForWrites());
const storedSpace = () => page.evaluate(async () =>
  (await window.__card.hass.callWS({ type: 'houseplan/config/get' })).config.spaces[0]);
const mode = (next) => page.evaluate(value => window.__hpTest.setMode(value), next);
const screenPoint = (x, y) => page.evaluate(([xCoord, yCoord]) => {
  const svg = window.__card.renderRoot.querySelector('.plan-svg');
  const point = new DOMPoint(xCoord, yCoord).matrixTransform(svg.getScreenCTM());
  return { x: point.x, y: point.y };
}, [x, y]);
const clickPlan = async (x, y) => {
  const point = await screenPoint(x, y);
  await page.mouse.click(point.x, point.y);
  await settled();
};
const field = async (name, value) => {
  const input = panel.locator('#roof-' + name);
  await input.fill(String(value));
  await input.press('Enter');
  await writesIdle();
};
const state = async () => (await storedSpace()).roof_windows?.[0];
// Choose an exposed point on the pane. The room's settings gear can cover part of it.
const panePoint = roof => {
  const angle = roof.angle * Math.PI / 180;
  return [
    (roof.x + roof.width * .40 * Math.cos(angle)) * 1000,
    (roof.y + roof.width * .40 * Math.sin(angle)) * 1000,
  ];
};

try {
  await prepareDesktopControls(page);
  await page.evaluate(cfg => window.__hpTest.setServerConfig(cfg), fixture);
  await page.evaluate(() => window.__hpTest.switchSpace('skylight-floor'));
  const before = await storedSpace();
  assert.equal(before.roof_windows, undefined);

  await mode('plan');
  await page.evaluate(() => window.__hpTest.setTool('opening'));
  await card.locator('[data-group-item="skylight"]').click();
  await panel.waitFor();
  await clickPlan(850, 850);
  await card.locator('[data-hp="toast"][data-id="roof.fit"]').waitFor({ timeout: 5000 });
  assert.equal(await state(), undefined, 'a footprint crossing masonry is refused');
  await clickPlan(2500, 2500);
  await writesIdle();
  const created = await state();
  assert.equal(created.room_id, 'room');
  assert.equal(created.light, false);
  assert.equal(Math.round(created.width * 240), 78);
  assert.equal(Math.round(created.height * 240), 118);
  assert.equal(await card.locator('[data-hp="roof-resize"]').count(), 4);

  const viewport = page.viewportSize();
  const stage = card.locator('.stage');
  const rotationHandle = card.locator('[data-hp="roof-rotate"]');
  const stageBefore = await stage.boundingBox();
  const handleBefore = await rotationHandle.boundingBox();
  assert.ok(stageBefore && handleBefore && handleBefore.width > 0);
  await page.setViewportSize({ width: viewport.width - 360, height: viewport.height });
  await settled();
  const stageAfter = await stage.boundingBox();
  const handleAfter = await rotationHandle.boundingBox();
  assert.ok(stageAfter && stageAfter.width < stageBefore.width - 200, 'the plan narrows with the viewport');
  assert.ok(handleAfter && Math.abs(handleAfter.width - handleBefore.width) < 0.75,
    'the skylight rotation handle retains its screen size after resize');
  await page.setViewportSize(viewport);
  await settled();

  await field('width', 30);
  await field('height', 30);
  await panel.locator('.barclose').click();
  const gear = card.locator('[data-hp="room-settings"][data-room="room"]');
  const box = await gear.boundingBox();
  assert.ok(box);
  const gearCenter = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  assert.equal(await page.evaluate(({ x, y }) => window.__card.renderRoot.elementFromPoint(x, y)
    ?.closest('[data-hp="room-settings"]')?.dataset.room, gearCenter), 'room');
  await page.mouse.click(gearCenter.x, gearCenter.y);
  await panel.waitFor();
  assert.equal(await card.locator('[data-hp="roof-resize"]').count(), 4,
    'the room gear does not intercept an overlapped minimum-size pane');

  await field('width', 105);
  await field('height', 92);
  await field('angle', 44);
  const edited = await state();
  assert.equal(Math.round(edited.width * 240), 105);
  assert.equal(Math.round(edited.height * 240), 92);
  assert.equal(edited.angle, 44);
  await page.keyboard.press('Control+z');
  await writesIdle();
  assert.equal((await state()).angle, 0);
  await page.keyboard.press('Control+Shift+z');
  await writesIdle();
  assert.deepEqual(await state(), edited);

  const center = await screenPoint(...panePoint(edited));
  const destination = await screenPoint(edited.x * 1000 + 200, edited.y * 1000 + 100);
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(destination.x, destination.y, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await writesIdle();
  assert.deepEqual(await state(), edited, 'Esc cancels the pointer draft without committing');
  await panel.locator('.hp-prop-action.delete').click();
  await writesIdle();
  assert.deepEqual((await storedSpace()).roof_windows, []);
  await page.keyboard.press('Control+z');
  await writesIdle();
  assert.deepEqual(await state(), edited, 'Undo can always restore a valid deleted skylight');


  await card.locator('[data-hp="editor-close"].closex:visible').click();
  await settled();
  await card.locator('.roof-glazing-layer ' + windowSelector).waitFor();
  assert.equal(await card.locator('[data-hp="roof-resize"]').count(), 0);
  await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  await page.waitForFunction(() => window.__card._plan3dHost?.world.roofWindows.group.children.length === 1);
  const roof = await page.evaluate(() => {
    const mesh = window.__card._plan3dHost.world.roofWindows.group.children[0];
    return {
      count: mesh.children.length, height: mesh.position.y, angle: mesh.rotation.y,
      pickThrough: mesh.children.every(child => child.userData.plan3dPick?.occludes === false),
    };
  });
  assert.equal(roof.count, 3, 'native volume has glazing and two rails');
  assert.ok(roof.pickThrough, 'roof glass and rails leave devices pickable');
  assert.ok(roof.height > 0 && Math.abs(roof.angle + 44 * Math.PI / 180) < 1e-10);
  assert.equal(await card.locator('.roof-glazing-layer ' + windowSelector).count(), 0);

  const canvas = card.locator('canvas[data-hp-plan-3d-ready]');
  await canvas.waitFor();
  const originalYaw = await page.evaluate(() => window.__card._rotation);
  const targetYaw = (originalYaw + 180) % 360;
  const turnTo = async target => {
    const pose = () => page.evaluate(() => ({
      yaw: window.__card._rotation, free: window.__card._plan3dHost.freeCamera,
    }));
    for (let step = 0; step < 9; step++) {
      const before = await pose();
      if (before.yaw === target && !before.free) return;
      await clickHeaderAction(card, 'rotate-right');
      await page.waitForFunction(({ free, yaw }) => {
        const card = window.__card;
        return !card._plan3dHost.freeCamera && (free || card._rotation !== yaw);
      }, before);
      await settled();
    }
    assert.fail('Rotation did not reach the target preset');
  };
  await turnTo(targetYaw);
  const reversed = await page.evaluate(() => {
    const card = window.__card, world = card._plan3dHost.world;
    return {
      yaw: card._rotation, roofCount: world.roofWindows.group.children.length,
      translucentWall: world.structure.children.some(obj =>
        obj.isMesh && [obj.material].flat().some(mat => mat.transparent && mat.opacity === .38)),
    };
  });
  assert.deepEqual(reversed, {yaw: targetYaw, roofCount: 1, translucentWall: true});
  await turnTo(originalYaw);

  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    cfg.spaces[0].roof_windows[0].room_id = 'lost-room';
    return cfg;
  }));
  await page.waitForFunction(() => window.__card._plan3dHost?.world.roofWindows.group.children.length === 0);
  await mode('plan');
  await card.locator(windowSelector + '[data-orphan="true"]').waitFor();
  assert.equal((await state()).room_id, 'lost-room', 'an orphan remains recoverable in Plan');

  // Returning from 3D preserves the user camera. Fit the fixture so the
  // deletion below exercises a native pick of the actual orphan aperture.
  await page.evaluate(async () => { await window.__hpTest.setTool('select'); window.__card._fitAll(); await window.__hpTest.settled(); });
  await clickPlan(...panePoint(edited));
  await panel.locator('.hp-prop-action.delete').click();
  await writesIdle();
  const final = await storedSpace();
  assert.deepEqual(final.roof_windows, []);
  await page.keyboard.press('Control+z');
  await card.locator('[data-hp="toast"][data-id="history.removed_undo"]').waitFor();
  assert.equal(await card.locator(windowSelector).count(), 0, 'rejected Undo never paints a ghost');
  await writesIdle();
  assert.deepEqual(await storedSpace(), final, 'orphan deletion Undo performs no write');
  assert.deepEqual(final.wall_segments, before.wall_segments);
  assert.deepEqual(final.partitions, before.partitions);
  assert.deepEqual(final.openings, before.openings);
  if (await reportPageErrors()) throw Error('Uncaught errors in the skylight scenario');
  console.log('Skylight placement, history, storage, 2D/3D and orphan recovery passed.');
} finally {
  await browser.close();
}
