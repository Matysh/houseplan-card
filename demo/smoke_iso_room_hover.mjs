import assert from 'node:assert/strict';
import { checkAll, finish, launchColdView } from './serve.mjs';
import { makeInteriorWindowFixture } from './fixtures/interior-window-light.mjs';

const { page, browser } = await launchColdView({ width: 1280, height: 850 }, 1, [], { reducedMotion: 'reduce' });
const result = {};
try {
  const fixture = makeInteriorWindowFixture();
  const space = fixture.config.spaces[0];
  space.settings.show_names = false;
  space.settings.glow_enabled = false;
  fixture.config.settings.glow_enabled = false;
  await page.evaluate(async fixture => {
    await window.__hpTest.settled();
    await window.__hpTest.setServerConfig(() => fixture.config);
    await window.__hpTest.setLayout(() => fixture.layout);
    await window.__hpTest.setVolumetricView(true);
    window.__card._fitAll();
  }, fixture);
  const ready = () => page.waitForFunction(() => {
    const card = window.__card;
    return card?._plan3dHost?.canvas.hasAttribute('data-hp-plan-3d-ready')
      && !!card._plan3dHost.viewport.painted && !card._rotationMotion.blocksInput;
  });
  await ready();

  const probes = (leftProbe = [1300, 1400]) => page.evaluate(leftProbe => {
    const card = window.__card, host = card._plan3dHost;
    const { camera } = host.viewport.painted, height = card._plan3dPresentation.sectionHeight;
    const box = host.canvas.getBoundingClientRect();
    const point = (x, y, z = height) => {
      const v = camera.position.clone().set(x, z, y).project(camera);
      return { x: box.left + (v.x + 1) * box.width / 2, y: box.top + (1 - v.y) * box.height / 2 };
    };
    const near = Math.sign(camera.position.x - 2500);
    const farRoom = near > 0 ? 'left' : 'right';
    const faceX = 2500 + near * (30 / 240 * 1000 / 2);
    let side;
    // Sample the outside-the-aperture portion of the wall face. With the
    // physically taller wall, some lower points project past the far polygon.
    for (const y of [240, 280, 320, 350, 600, 620, 650, 700, 720]) {
      for (const fraction of [.45, .55, .65, .75, .82, .88, .92, .96, .98]) {
        const p = point(faceX, y*5, height * fraction);
        const target = card.renderRoot.elementFromPoint(p.x, p.y);
        if (target?.closest('[data-hp-room-hit], [data-hp="room"]')?.dataset.id === farRoom) {
          side = p;
          break;
        }
      }
      if (side) break;
    }
    return { left: point(...leftProbe), right: point(3650, 2000), top: point(2500, 1750), side, farRoom };
  }, leftProbe);
  const hover = async p => {
    await page.mouse.move(p.x, p.y);
    return page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const card = window.__card, host = card._plan3dHost;
      const outline = host.viewport.painted.scene.getObjectByName('room-hover-outline');
      const floor = host.viewport.painted.scene.getObjectByName('room-hover-floor');
      return { room: card._hoverRoom?.room.id, title: card._tip?.title, tipRoom: !!card._tip?.room,
        outline: outline?.position.y === card._plan3dPresentation.sectionHeight,
        tint: floor?.position.y === 0 };
    });
  };
  const p = await probes();
  assert.ok(p.side, 'visible shared wall face must overlap the far room’s original floor target');
  const side = await hover(p.side);
  result.wallFaceDoesNotPickFarFloor = side.room !== p.farRoom;
  const wall = await hover(p.top);
  result.sharedWallCapHasNoRoom = !wall.room && !wall.tipRoom && !wall.outline && !wall.tint;
  await page.evaluate(() => {
    const card = window.__card, cssColor = card._cssColor;
    card.style.setProperty('--hp-accent', '#19b85b');
    window.__hp1712AccentReads = 0;
    card._cssColor = function (value, fallback) {
      if (value.includes('--hp-accent')) window.__hp1712AccentReads++;
      return cssColor.call(this, value, fallback);
    };
  });
  const left = await hover(p.left), right = await hover(p.right);
  result.leftRoom = left.room === 'left' && left.title === 'Source' && left.outline && left.tint;
  result.rightRoom = right.room === 'right' && right.title === 'Receiving room' && right.outline && right.tint;
  // Sample the opaque stroke on the displayed mesh, not a position in the
  // invalidation key (which also includes geometry such as stairwells).
  const accent = () => page.evaluate(() => {
    const scene = window.__card._plan3dHost.viewport.painted.scene;
    const paint = scene.getObjectByName('room-hover-outline')?.material.map.image;
    const data = paint?.getContext('2d').getImageData(0, 0, paint.width, paint.height).data;
    let color = null;
    for (let i = 0; data && i < data.length; i += 4) {
      if (data[i + 3] !== 255) continue;
      color = Array.from(data.subarray(i, i + 3)).join(',');
      break;
    }
    return { color, reads: window.__hp1712AccentReads };
  });
  const firstAccent = await accent();
  result.initialHoverUsesThemeAccent = firstAccent.color === '25,184,91';
  await page.evaluate(async () => {
    const card = window.__card;
    for (let frame = 0; frame < 2; frame++) {
      card.requestUpdate();
      await card.updateComplete;
    }
  });
  const unchangedAccent = await accent();
  result.roomHoverRepaintReusesAccent = unchangedAccent.color === firstAccent.color
    && unchangedAccent.reads === firstAccent.reads;
  await page.evaluate(() => {
    const card = window.__card;
    card.style.setProperty('--hp-accent', '#b13b71');
    card.requestUpdate();
  });
  await page.waitForFunction(previous => window.__hp1712AccentReads > previous, unchangedAccent.reads);
  await page.evaluate(() => window.__hpTest.settled());
  const changedAccent = await accent();
  result.themeChangeRefreshesActiveHover = changedAccent.color === '177,59,113'
    && changedAccent.reads === unchangedAccent.reads + 1;
  const deviceTarget = page.locator('[data-hp="device"][data-id="d_light1"][data-hp-3d-native]').first();
  const device = await deviceTarget.boundingBox();
  assert.ok(device, 'the native 3D device hit target is visible');
  await page.evaluate(() => {
    const host = window.__card._plan3dHost;
    const pick = host.pick;
    window.__hoverPickCalls = 0;
    host.pick = function (...args) {
      window.__hoverPickCalls += 1;
      return pick.apply(this, args);
    };
  });
  const deviceCenter = { x: device.x + device.width / 2, y: device.y + device.height / 2 };
  await page.mouse.move(deviceCenter.x, deviceCenter.y, { steps: 8 });
  await page.waitForFunction(() => window.__card._tip?.deviceId === 'd_light1');
  result.deviceWinsOverRoom = await page.evaluate(() => !window.__card._tip.room && !window.__card._hoverRoom);
  result.deviceHoverDoesNotPickOnGpu = await page.evaluate(() => window.__hoverPickCalls === 0);
  result.roomGestureOnlyDefersToDevicePick = await deviceTarget.evaluate((target, point) => {
    const card = window.__card, host = card._plan3dHost;
    const pick = host.pick, pointOnSection = host.pointOnSection;
    const event = { clientX: point.x, clientY: point.y, composedPath: () => [target, card._stageEl] };
    try {
      host.pointOnSection = () => [1300, 1400];
      host.pick = () => 'stair:test';
      if (card._planGestureOwner(event).roomId !== 'left') return false;
      host.pick = () => 'd_light1';
      return card._planGestureOwner(event).kind === 'interactive';
    } finally {
      host.pick = pick;
      host.pointOnSection = pointOnSection;
    }
  }, deviceCenter);

  await page.evaluate(async () => {
    await window.__hpTest.setServerConfig(cfg => {
      const settings = cfg.spaces[0].settings;
      settings.transparent_walls_3d = true;
      settings.wall_fill = { c: '#8b9197', a: .55 };
      cfg.settings.show_room_tooltip = false;
    });
    const card = window.__card;
    card._rotatePlan(1);
    await window.__hpTest.settled();
  });
  await ready();
  const transformed = await probes();
  const room = await hover(transformed.right);
  const previousEye = await page.evaluate(() => window.__card._plan3dHost.viewport.painted.camera.position.toArray());
  await page.mouse.wheel(0, -130);
  await page.waitForFunction(previous => {
    const card = window.__card, host = card._plan3dHost;
    const frame = host?.viewport.painted;
    return host?.freeCamera === true && !card._cameraGestureActive && frame && !frame.motion
      && frame.camera.position.toArray().some((part, index) => Math.abs(part - previous[index]) > 1e-6);
  }, previousEye);
  // The original floor point can overlap the elevated native light button
  // after rotation. Exercise room picking at a fixed point away from it.
  const zoomed = await probes([1300, 3200]);
  const afterZoom = await hover(zoomed.left);
  result.rotatedTransparentWall = !room.tipRoom && room.room === 'right' && room.outline;
  result.zoomKeepsSectionAlignment = afterZoom.room === 'left' && afterZoom.outline;
  const beforePan = (await probes()).right;
  await page.mouse.move(zoomed.left.x, zoomed.left.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(zoomed.left.x - 80, zoomed.left.y + 40, { steps: 6 });
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction(() => !window.__card._cameraGestureActive);
  const panned = await probes();
  const afterPan = await hover(panned.right);
  result.panKeepsSectionAlignment = Math.hypot(panned.right.x - beforePan.x, panned.right.y - beforePan.y) > 20
    && afterPan.room === 'right' && afterPan.outline;

  await page.mouse.move(4, 4);
  result.leavingClears = await page.evaluate(() => !window.__card._hoverRoom && !window.__card._tip?.room);
  await page.evaluate(async () => {
    await window.__hpTest.setServerConfig(cfg => { delete cfg.settings.show_room_tooltip; });
    await window.__hpTest.setVolumetricView(false);
  });
  const flatPoint = await page.evaluate(() => {
    const card = window.__card;
    const room = card.renderRoot.querySelector('[data-hp-room-hit][data-id="left"], [data-hp="room"][data-id="left"]');
    const p = new DOMPoint(1300, 1400).matrixTransform(room.getScreenCTM());
    return { x: p.x, y: p.y };
  });
  await page.mouse.move(flatPoint.x, flatPoint.y);
  result.flatRoomStillUsesFloor = await page.evaluate(() => window.__card._tip?.room && window.__card._tip.title === 'Source');
  checkAll(result);
} finally {
  await finish(browser, result);
}
