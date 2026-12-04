/** #1665: browser input, the real topology overlay and the painted WebGL camera. */
import assert from 'node:assert/strict';
import { launch, check, finish } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const { page, browser } = await launch({ width: 1400, height: 900 }, 1, [], { reducedMotion: 'no-preference' });
const overlay = page.locator('hp-zigbee-topology-overlay');
const line = overlay.locator('[data-hp="zigbee-topology-line"]');
const suspended = 'data-hp-routes-suspended';
try {
  await prepareDesktopControls(page);
  await page.evaluate(async () => {
    const card = window.__card, original = card.hass;
    card.setConfig({ ...card._config, language: 'en' });
    card.hass = { ...original, callWS: message => {
      if (message.type === 'config_entries/get') return Promise.resolve([{ entry_id: 'rotation-zha',
        domain: 'zha', title: 'ZHA', state: 'loaded' }]);
      if (message.type === 'zha/devices') return Promise.resolve([
        { ieee: '00124b0000000001', nwk: 1, device_reg_id: 'd_light1', device_type: 'Router',
          neighbors: [], routes: [{ dest_nwk: 0, next_hop: 0, route_status: 'Active' }] },
        { ieee: '00124b0000000002', nwk: 0, device_reg_id: 'd_lamp', device_type: 'Coordinator', neighbors: [] },
      ]);
      return original.callWS(message);
    } };
    await window.__hpTest.setServerConfig(cfg => {
      cfg.settings = { ...cfg.settings, zigbee_topology: { enabled: true, z2m_base_topics: [] } };
      const space = cfg.spaces.find(s => s.id === 'f1');
      space.plan_url = null;
      space.view_box = [0, 0, 1, 1];
      space.settings = { ...space.settings, show_names: false, glow_enabled: false };
      space.led_strips = [{ id: 'zigbee-3d-led', marker: 'd_light1', active: true,
        points: [[.64, .62], [.80, .62], [.80, .70]] }];
      const shown = ['d_lamp', 'd_light1'];
      cfg.markers = cfg.markers.map(m => ({ ...m, hidden: !shown.includes(m.id) }));
      const present = new Set(cfg.markers.map(m => m.id));
      for (const id of Object.keys(original.devices || {})) if (!present.has(id)) cfg.markers.push({
        id, binding: `device:${id}`, space: 'f1', hidden: !shown.includes(id),
      });
    });
    await window.__hpTest.setLayout({ ...card._pos, d_lamp: { s: 'f1', x: .5, y: .5 } });
    await window.__hpTest.setMode('plan');
  });
  const root = page.locator('#host > houseplan-card');
  await root.locator('[data-hp="settings"]').click();
  await root.locator('[data-section-target="zigbee"]').click();
  await root.locator('hp-zigbee-topology-settings').getByRole('button', { name: /Read ZHA/ }).click();
  await page.evaluate(async () => { await window.__hpTest.close(); await window.__hpTest.setMode('view'); });
  await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  const canvas = root.locator('canvas[data-hp-plan-3d-ready]');
  await canvas.waitFor();
  const box = await canvas.boundingBox();
  assert.ok(box);

  await page.evaluate(() => {
    // Independent witness: derive endpoints from fixture geometry and the
    // copied camera, never from the overlay callback or HTML marker styles.
    window.__readZigbeeFrame = () => {
      const card = window.__card, host = card._plan3dHost, camera = host.viewport.painted?.camera;
      const node = card.renderRoot.querySelector('hp-zigbee-topology-overlay');
      const stroke = node?.shadowRoot.querySelector('[data-hp="zigbee-topology-line"]');
      if (!camera || !node) return null;
      const canvas = host.canvas.getBoundingClientRect(), rail = node.getBoundingClientRect();
      const lamp = host.paintedMarkers?.find(item => item.id === 'd_lamp');
      const ribbon = host.presentation.world.ribbons?.find(item => item.owner === 'd_light1');
      if (!lamp || !ribbon) return null;
      const [a, b, c] = ribbon.path.points;
      const fraction = (1 + Math.hypot(c[0] - b[0], c[1] - b[1])
        / Math.hypot(b[0] - a[0], b[1] - a[1])) / 2;
      const screen = (x, y, z) => {
        const p = camera.position.clone().set(x, y, z).project(camera);
        return [canvas.left + (p.x + 1) * canvas.width / 2, canvas.top + (1 - p.y) * canvas.height / 2];
      };
      const face = lamp.faces[0];
      const origin = screen(lamp.center[0] + (face.left + face.right) * lamp.diameter / 2, lamp.height,
        lamp.center[1] + (face.top + face.bottom) * lamp.diameter / 2);
      const target = screen(a[0] + (b[0] - a[0]) * fraction, ribbon.height ?? host.presentation.sectionHeight,
        a[1] + (b[1] - a[1]) * fraction);
      const depths = [...node.shadowRoot.querySelectorAll('svg[data-hp-route-layer]')];
      const alpha = depths.map(svg => Number(getComputedStyle(svg).opacity));
      const length = stroke && ['x1', 'y1', 'x2', 'y2'].map(key => Number(stroke.getAttribute(key)));
      const at = length && [[rail.left + length[0] * rail.width / node.clientWidth,
        rail.top + length[1] * rail.height / node.clientHeight],
      [rail.left + length[2] * rail.width / node.clientWidth, rail.top + length[3] * rail.height / node.clientHeight]];
      const masked = depths.length === 2 && depths.every(layer => !!layer.querySelector('[data-hp-native-core-mask] polygon'));
      return { origin, target, alpha, at, masked, suspended: node.hasAttribute('data-hp-routes-suspended'),
        coasting: host.coasting, returning: !!(host.returning || host.returnPending),
        moving: host.routeMotionActive, free: host.freeCamera, owner: node.getAttribute('data-tooltip-owner') };
    };
    // Sample at the DOM boundary that releases the opacity transition;
    // waiting for the end here would miss a single stale visible frame.
    const node = window.__card.renderRoot.querySelector('hp-zigbee-topology-overlay');
    window.__zigbeeReveals = [];
    new MutationObserver(() => {
      if (!node.hasAttribute('data-hp-routes-suspended')) window.__zigbeeReveals.push(window.__readZigbeeFrame());
    }).observe(node, { attributes: true, attributeFilter: ['data-hp-routes-suspended'] });
    window.__zigbeeTurns = [];
    window.__card._plan3dHost.canvas.closest('.stage').addEventListener('hp-3d-route-frame', event => {
      if (event.detail === 'moving') window.__zigbeeTurns.push(window.__readZigbeeFrame());
    });
  });
  const read = () => page.evaluate(() => window.__readZigbeeFrame());
  const wait = predicate => page.waitForFunction(predicate, null, { timeout: 8000 });
  const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const aligned = frame => !!frame?.at && gap(frame.at[0], frame.origin) < 1
    && gap(frame.at[1], frame.target) < 1;
  const ready = () => wait(() => {
    const frame = window.__readZigbeeFrame();
    return frame?.at && !frame.moving && !frame.suspended && frame.alpha.every(a => a === 1);
  });
  const hoverLamp = async () => {
    const point = (await read()).origin;
    await page.mouse.move(...point);
    await ready();
  };
  const turn = amount => page.evaluate(turn => window.__card._rotatePlan(turn), amount);
  const fixed = () => wait(() => {
    const f = window.__readZigbeeFrame();
    return f && !f.moving && !f.free;
  });
  // Keep the real pointer in the overlap of the two device projections.
  // Showing routes when the caller's pointer ends up over empty space
  // would be wrong; no synthetic pointerover is used to get routes back.
  const firstOrigin = (await read()).origin;
  await turn(1);
  await fixed();
  const secondOrigin = (await read()).origin;
  await turn(-1);
  await fixed();
  await page.mouse.move(...firstOrigin.map((n, i) => (n + secondOrigin[i]) / 2));
  await ready();
  const initial = await read();
  check('fixed projection aligns the icon and the elevated LED midpoint', aligned(initial));
  await turn(1);
  await wait(() => window.__readZigbeeFrame()?.suspended);
  const start = await read();
  check('preset turn suspends main and over-battery route SVGs together', start.moving && start.alpha.length === 2);
  await wait(() => {
    const frame = window.__readZigbeeFrame();
    return frame?.returning && frame.alpha.length === 2 && frame.alpha.every(a => a === 0);
  });
  await ready();
  const afterPreset = await read();
  check('both route endpoints follow the new preset without another pointer event',
    aligned(afterPreset) && gap(initial.target, afterPreset.target) > 10);

  await page.evaluate(() => {
    window.__rapidZigbeeTurn = null;
    window.__card._rotatePlan(-1);
    const look = () => {
      const frame = window.__readZigbeeFrame();
      if (frame?.at && !frame.suspended && frame.alpha.every(a => a > 0 && a < 1)) {
        window.__card._rotatePlan(1);
        window.__rapidZigbeeTurn = { frame, reversed: window.__readZigbeeFrame()?.suspended };
      } else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await wait(() => !!window.__rapidZigbeeTurn);
  const rapid = await page.evaluate(() => window.__rapidZigbeeTurn);
  check('a new turn immediately reverses an in-flight fade-in', rapid.reversed && aligned(rapid.frame));
  await ready();

  // A short orbit releases back over the same cap without a new hover
  // event. The pause is longer than the old 160 ms raster-settle timer.
  const [u, v] = (await read()).origin;
  await page.mouse.move(u, v);
  await page.mouse.down();
  await page.mouse.move(u + 10, v, { steps: 2 });
  const beforeRelease = await page.evaluate(async () => {
    await new Promise(resolve => setTimeout(resolve, 320));
    return { paused: window.__readZigbeeFrame(), revealCount: window.__zigbeeReveals.length };
  });
  check('a pause with the pointer down stays suspended after the raster-settle timeout',
    beforeRelease.paused.moving && beforeRelease.paused.suspended
      && beforeRelease.paused.alpha.length === 2 && beforeRelease.paused.alpha.every(a => a === 0));
  await page.mouse.up();
  await ready();
  const resumedWithoutHover = await page.evaluate(n => window.__zigbeeReveals.slice(n),
    beforeRelease.revealCount);
  check('releasing over the same device fades in fresh, masked routes without new hover',
    resumedWithoutHover.some(frame => aligned(frame) && frame.masked
      && frame.alpha.length === 2 && frame.alpha.every(a => a === 0)));

  const [x, y] = (await read()).origin;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 115, y - 25, { steps: 4 });
  // Use real pointer delivery; immediate release gives the sampled orbit a
  // velocity and does not inject a fake settle/paint event.
  await page.mouse.up();
  const { coast, startOrbit } = await page.evaluate(() => ({
    coast: window.__readZigbeeFrame(), startOrbit: window.__zigbeeTurns.at(-1),
  }));
  check('free orbit fades existing route ink instead of removing it on pointerout',
    !!startOrbit.at && startOrbit.suspended && startOrbit.alpha.length === 2);
  check('release does not reveal the route during inertia', coast.coasting && coast.suspended && coast.moving);
  check('route is suspended for the entire released gesture', await page.evaluate(async () => {
    let inertialPaints = 0, hiddenPaints = 0;
    do {
      const frame = window.__readZigbeeFrame();
      if (!frame?.coasting) return inertialPaints > 0 && hiddenPaints > 0;
      if (!frame.suspended || !frame.moving) return false;
      inertialPaints++;
      if (frame.alpha.length === 2 && frame.alpha.every(a => a === 0)) hiddenPaints++;
      await new Promise(resolve => requestAnimationFrame(resolve));
    } while (true);
  }));
  await wait(() => window.__readZigbeeFrame()?.free && !window.__readZigbeeFrame()?.moving);
  await hoverLamp();
  const afterOrbit = await read();
  check('both endpoints follow the painted free camera rather than preset marker positions',
    aligned(afterOrbit) && gap(afterPreset.target, afterOrbit.target) > 10);

  await page.mouse.move(2, 2);
  await line.waitFor({ state: 'detached' });
  check('leaving the device retires the normal hover overlay', !(await overlay.getAttribute('data-tooltip-owner')));
  const revealed = (await page.evaluate(() => window.__zigbeeReveals)).filter(frame => frame?.at);
  check('release of the opacity transition never uses stale coordinates', revealed.length >= 4 && revealed.every(aligned));
  console.log(JSON.stringify({ initial, start, afterPreset, coast, afterOrbit, revealed }));
} finally {
  await finish(browser);
}
