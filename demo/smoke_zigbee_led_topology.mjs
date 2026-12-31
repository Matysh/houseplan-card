import { prepareDesktopControls } from './helpers/desktop-controls.mjs';
import { devicePointerPoint } from './helpers/device-pointer-point.mjs';
// #1004: real mouse input and public config/provider fixtures. No product patch.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { launch, check, finish, requirePinnedBrowser } from './serve.mjs';
import { fixtureWallKey } from './fixtures/wall-key.mjs';

requirePinnedBrowser('smoke_zigbee_led_topology');
const artifacts = new URL('../artifacts/zigbee-led-1004/', import.meta.url);
mkdirSync(artifacts, { recursive: true });
const { page, browser } = await launch({ width: 2000, height: 900 });
await prepareDesktopControls(page);
const root = page.locator('#host > houseplan-card');
const samples = [];
try {
  await page.evaluate(async () => {
    const card = window.__card, original = card.hass;
    card.setConfig({ ...card._config, language: 'en' });
    const calls = { zha: 0, writes: 0, service: 0 };
    window.__ledTopologyCalls = calls;
    const zha = [
      { ieee: '00124b0000000001', nwk: 1, device_reg_id: 'd_light1', device_type: 'Router',
        routes: [{ dest_nwk: 0, next_hop: 0, route_status: 'Active' }], neighbors: [] },
      { ieee: '00124b0000000002', nwk: 0, device_reg_id: 'd_lamp', device_type: 'Coordinator', neighbors: [] },
      { ieee: '00124b0000000003', nwk: 3, device_reg_id: 'd_bedlight', device_type: 'EndDevice',
        neighbors: [{ ieee: '00124b0000000001', relationship: 'Parent', lqi: 150 }] },
    ];
    card.hass = { ...original,
      callWS: async message => {
        if (message.type === 'config_entries/get') return [{ entry_id: 'led-topology-zha',
          domain: 'zha', title: 'ZHA', state: 'loaded' }];
        if (message.type === 'zha/devices') { calls.zha++; return zha; }
        if (/houseplan\/(config|layout)\/(set|update)/.test(message.type)) calls.writes++;
        return original.callWS(message);
      },
      callService: (...args) => { calls.service++; return original.callService(...args); },
    };
    await window.__hpTest.setServerConfig(cfg => {
      cfg.settings = { ...cfg.settings, volumetric_view: false,
        zigbee_topology: { enabled: true, z2m_base_topics: [] } };
      const space = cfg.spaces.find(s => s.id === 'f1');
      space.plan_url = null;
      space.view_box = [0, 0, 5, 4];
      space.rooms = space.rooms.map(room=>({...room,poly:room.poly.map(p=>p.map(value=>value*5))}));
      space.settings = { ...space.settings, show_names: false, glow_enabled: false };
      space.led_strips = [
        { id: 'led-router', marker: 'd_light1', active: true,
          points: [[.75, 1.25], [2, 1.25], [2, 2.25]] },
      ];
      cfg.markers = cfg.markers.map(m => ({ ...m,
        hidden: !['d_light1', 'd_lamp', 'd_bedlight'].includes(m.id) }));
      // The demo also auto-places HA devices without a persisted marker. Give
      // those unrelated devices an explicit hidden marker; otherwise an
      // invisible 44px icon floor can legitimately win over this fixture LED.
      const present = new Set(cfg.markers.map(m => m.id));
      for (const id of Object.keys(original.devices || {})) if (!present.has(id)) cfg.markers.push({
        id, binding: `device:${id}`, space: 'f1', hidden: !['d_light1', 'd_lamp', 'd_bedlight'].includes(id),
      });
    });
    await window.__hpTest.setLayout({ d_light1:{s:'f1',x:1.1,y:1.1},
      d_lamp: { s: 'f1', x: 3.75, y: 1.4 }, d_bedlight: { s: 'f1', x: 3.25, y: 3.25 } });
    await window.__hpTest.setMode('plan');
  });
  await root.locator('[data-hp="settings"]').click();
  await root.locator('[data-section-target="zigbee"]').click();
  await root.locator('hp-zigbee-topology-settings').getByRole('button', { name: /Read ZHA/ }).click();
  await page.waitForFunction(() => window.__ledTopologyCalls.zha === 1);
  await page.evaluate(async () => { await window.__hpTest.close(); await window.__hpTest.setMode('view'); });
  await root.locator('[data-hp="zoom-fit"]').click();
  await page.waitForFunction(()=>!window.__card._cameraTransition.active);
  await root.locator('.led-hit[data-id="d_light1"]').waitFor();
  const hover = async (id, strip = false) => {
    await page.mouse.move(2, 2);
    const native = strip && await page.evaluate(() => window.__card._effectiveProjection() === 'iso');
    // A native lamp/ribbon may paint at a different height from the SVG
    // editor hit floor. In WebGL, use the actual painted scene's hit;
    // do not infer a 3D ribbon's hover from a coincident DOM stroke.
    const pointer = native ? await page.waitForFunction(id => {
      const host=window.__card._plan3dHost;
      if (!host || host.routeMotionActive) return false;
      const p=host.screenRouteAnchor(id);
      if (!p) return false;
      const box=host.canvas.getBoundingClientRect();
      for (const [dx,dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]) {
        const x=Math.round(p[0])+dx,y=Math.round(p[1])+dy;
        if (host.viewport.pick((x-box.left)/box.width,(y-box.top)/box.height)===id)
          return {x,y,observation:[{point:p,native:true}]};
      }
      return false;
    },id).then(async handle=>{
      try { return await handle.jsonValue(); } finally { await handle.dispose(); }
    }) : await devicePointerPoint(page, root.locator(`[data-hp="device"][data-id="${id}"]`), {strip});
    const {observation,...point}=pointer;
    await page.mouse.move(point.x, point.y);
    await page.evaluate(() => window.__hpTest.settled());
    await page.waitForTimeout(160);
    const sample = await root.locator('hp-zigbee-topology-overlay').evaluate((node, point) => ({
      lines: window.__card._plan3dHost?.viewport.painted?.scene.getObjectByName('zigbee-routes')?.visible
        ? window.__card._plan3dHost.viewport.painted.scene.getObjectByName('zigbee-routes').children.filter(arrow => arrow.visible).length
        : node.shadowRoot.querySelectorAll('[data-hp="zigbee-topology-line"]').length,
      arrows: [...node.shadowRoot.querySelectorAll('[data-hp="zigbee-topology-arrow"]')].map(n => n.dataset.direction),
      hoverOwner: node.getAttribute('data-tooltip-owner'),
      markedOwner: window.__card.renderRoot.querySelector('[data-hp-device-hover]')?.getAttribute('data-id'),
      actualHit: window.__card.renderRoot.elementFromPoint(point.x, point.y)?.outerHTML.slice(0, 180),
    }), point);
    samples.push({ id, point, observation, ...sample }); return { point, ...sample };
  };
  const fromIcon = await hover('d_lamp');
  check('icon hover draws confirmed route to LED', fromIcon.lines, 1);
  const fromLed = await hover('d_light1', true);
  check('LED hover draws its outgoing and confirmed incoming routes', fromLed.lines, 2);
  check('LED hover draws both data-directed arrows', fromLed.arrows.length, 2);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fromLed.point] });
  await page.waitForTimeout(80);
  check('native touch on the SVG target clears topology and borrowed paint', await root.evaluate(card =>
    !card.renderRoot.querySelector('[data-hp-zigbee-topology-endpoint]')
    && !card.renderRoot.querySelector('hp-zigbee-topology-overlay')?.shadowRoot.querySelector('line')));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
  await page.mouse.move(2, 2);
  // Chromium can deliver a fresh trusted mouse-over after the CDP pen move
  // when tooltip/layout retires. Snapshot the pen's own settled delivery before
  // a different physical input is allowed to take ownership.
  await root.evaluate(card => {
    window.__ledPenReceipt = null;
    const root = card.renderRoot;
    const observe = event => {
      if (event.pointerType !== 'pen') return;
      root.removeEventListener('pointermove', observe, true);
      queueMicrotask(async () => {
        await card.updateComplete;
        const overlay = root.querySelector('hp-zigbee-topology-overlay');
        await overlay?.updateComplete;
        window.__ledPenReceipt = {
          trusted: event.isTrusted, pointerType: event.pointerType,
          noEndpoint: !root.querySelector('[data-hp-zigbee-topology-endpoint]'),
          noRoutes: !overlay?.shadowRoot.querySelector('line'),
          noOwner: !overlay?.hasAttribute('data-tooltip-owner'),
          noTip: !card._tip,
        };
      });
    };
    root.addEventListener('pointermove', observe, true);
  });
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', pointerType: 'pen', ...fromLed.point });
  await page.waitForFunction(() => window.__ledPenReceipt !== null);
  const penReceipt = await page.evaluate(() => window.__ledPenReceipt);
  samples.push({ penReceipt });
  check('native pen over the SVG target cannot activate topology',
    penReceipt.trusted && penReceipt.pointerType === 'pen'
      && penReceipt.noEndpoint && penReceipt.noRoutes && penReceipt.noOwner && penReceipt.noTip);
  await cdp.detach();
  await hover('d_light1', true);
  const pendingFrames = await root.locator('hp-zigbee-topology-overlay').evaluate(async overlay => {
    const samples = [];
    for (let i = 0; i < 8; i++) {
      await new Promise(resolve => requestAnimationFrame(resolve));
      samples.push(overlay._layoutFrame);
    }
    return samples;
  });
  check('steady SVG hover does not retain a repeating overlay layout RAF', pendingFrames.every(frame => frame === 0));
  await page.evaluate(() => {
    const card = window.__card; card.setConfig({ ...card._config, kiosk: true });
    return window.__hpTest.settled();
  });
  check('public kiosk entry removes topology and every borrowed LED endpoint', await root.evaluate(card =>
    !card.renderRoot.querySelector('hp-zigbee-topology-overlay,[data-hp-zigbee-topology-endpoint]')
    && [...card.renderRoot.querySelectorAll('.led-core')].every(n => getComputedStyle(n).visibility === 'visible')));
  await page.evaluate(() => {
    const card = window.__card; card.setConfig({ ...card._config, kiosk: false });
    return window.__hpTest.settled();
  });
  check('fresh mouse hover after kiosk restores the same directed SVG routes', (await hover('d_light1', true)).lines, 2);
  // A wide tube can cover a small fixed-size halo if it paints a level above
  // that halo. Ordinary hover on/off pixels must change inside the ring itself.
  await page.evaluate(() => window.__card.setConfig({ ...window.__card._config, icon_size: 8 }));
  await hover('d_light1', true);
  let thickness = 0;
  for (let i = 0; i < 12; i++) {
    thickness = await root.locator('[data-marker="d_light1"] .led-outline').evaluate(node =>
      Number(node.getAttribute('stroke-width')) * Math.hypot(node.getScreenCTM().a, node.getScreenCTM().b));
    if (thickness > 24) break;
    const point = await root.locator('.led-hit[data-id="d_light1"]').evaluate(node => {
      const p = node.getPointAtLength(node.getTotalLength() * .3).matrixTransform(node.getScreenCTM());
      return { x: p.x, y: p.y };
    });
    await page.mouse.move(point.x, point.y - 60); // empty scene, not the LED action target
    await page.mouse.wheel(0, -450);
    await page.waitForTimeout(180);
  }
  await hover('d_light1', true);
  const halo = root.locator('[data-hp="zigbee-topology-led-anchor"][data-id="d_light1"]');
  const haloBox = await halo.boundingBox();
  const painted = await page.screenshot({ scale: 'css', animations: 'disabled' });
  await page.mouse.move(2, 2);
  await halo.waitFor({ state: 'detached' });
  await page.evaluate(() => window.__hpTest.settled());
  const hidden = await page.screenshot({ scale: 'css', animations: 'disabled' });
  await hover('d_light1', true);
  const ringPixels = await page.evaluate(async ({ painted, hidden, box }) => {
    const pixels = async png => {
      const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height), ctx = canvas.getContext('2d');
      ctx.drawImage(image, 0, 0); const data = ctx.getImageData(0, 0, image.width, image.height);
      image.close(); return data;
    };
    const a = await pixels(painted), b = await pixels(hidden);
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    let changed = 0;
    for (let y = Math.floor(cy - 8); y <= cy + 8; y++) for (let x = Math.floor(cx - 8); x <= cx + 8; x++) {
      const radius = Math.hypot(x + .5 - cx, y + .5 - cy);
      if (radius < 4 || radius > 7.5) continue;
      const p = (y * a.width + x) * 4;
      if ([0, 1, 2].some(k => Math.abs(a.data[p + k] - b.data[p + k]) > 6)) changed++;
    }
    return changed;
  }, { painted: painted.toString('base64'), hidden: hidden.toString('base64'), box: haloBox });
  samples.push({ wideTube: { thickness, haloBox, ringPixels } });
  check('wide tube is genuinely larger than the small fixed halo', thickness > 24);
  check('wide tube retains actual visible halo ring pixels', ringPixels >= 12);
  await page.evaluate(() => window.__card.setConfig({ ...window.__card._config, icon_size: 2.5 }));
  await root.locator('[data-hp="zoom-fit"]').click();
  await page.evaluate(() => window.__hpTest.settled());

  const inspect = () => root.locator('hp-zigbee-topology-overlay').evaluate(overlay => {
    const card = window.__card, cardRoot = card.renderRoot;
    const host = card._plan3dHost, camera = host?.viewport.painted?.camera;
    const canvas = camera && host.canvas.getBoundingClientRect();
    const project = (node, x, y) => {
      if (node.closest('[data-hp-iso-perspective-floor]')) {
        const probe = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        probe.setAttribute('x', x);
        probe.setAttribute('y', y);
        node.parentElement.append(probe);
        const box = probe.getBoundingClientRect();
        probe.remove();
        return { x: box.x, y: box.y };
      }
      const p = new DOMPoint(Number(x), Number(y)).matrixTransform(node.getScreenCTM());
      return { x: p.x, y: p.y };
    };
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const halos = [...overlay.shadowRoot.querySelectorAll('[data-hp="zigbee-topology-led-anchor"]')];
    const paths = [...cardRoot.querySelectorAll('.led-hit')];
    const endpoints = camera ? paths.filter(path => path.hasAttribute('data-hp-zigbee-topology-endpoint'))
      : halos.map(halo => paths.find(path => path.dataset.id === halo.dataset.id));
    const anchors = endpoints.map(path => {
      const id = path.dataset.id;
      const half = path.getPointAtLength(path.getTotalLength() / 2);
      const expected = project(path, half.x, half.y);
      const rect = halos.find(halo => halo.dataset.id === id)?.getBoundingClientRect();
      const nativePoint = camera && host.screenRouteAnchor(id);
      const centre = camera ? { x: nativePoint?.[0], y: nativePoint?.[1] }
        : { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const ribbon = host?.presentation.world.ribbons.find(item => item.owner === id);
      // These planar fixtures keep the same midpoint in SVG and in 3D.
      // The hit projects the tube axis; the native route lifts off the top.
      // A sloped independent witness runs in smoke_zigbee_3d_rotation.
      if (camera && ribbon?.levels?.some(level=>level!==ribbon.levels[0]))
        throw Error('Planar LED topology witness unexpectedly contains a slope');
      const top = ribbon?.height ?? host?.presentation.sectionHeight;
      const axisHeight = ribbon && (ribbon.levels?.[0] ?? top-ribbon.depth+ribbon.width/2);
      const native = camera && ribbon && camera.position.clone()
        .set(half.x, axisHeight, half.y).project(camera);
      const world = camera && ribbon && [half.x, axisHeight+ribbon.width/2, half.y];
      const physicalError = native && distance(centre, {
        x: canvas.left + (native.x + 1) * canvas.width / 2,
        y: canvas.top + (1 - native.y) * canvas.height / 2,
      });
      const paint = [...overlay.shadowRoot.querySelectorAll('[data-hp="zigbee-topology-led-participant"]')]
        .find(n => n.dataset.id === id);
      const body = path.closest('[data-led-strip]');
      const nativeOutline = body.querySelector('.led-topology-outline');
      return { id, expected, centre, physicalError, world, aligned: (camera ? physicalError : distance(expected, centre)) < .8,
        width: rect?.width, height: rect?.height,
        realShape: !!paint && [...paint.querySelectorAll(':scope > path')].every(n => n.getAttribute('d') === path.getAttribute('d')),
        inert: !!paint && [...paint.querySelectorAll('path')].every(n => getComputedStyle(n).pointerEvents === 'none')
          && !paint.querySelector('[data-hp="device"], [tabindex], [role="button"]'),
        bodyBorrowed: getComputedStyle(body.querySelector('.led-core')).visibility === 'hidden',
        nativeHighlight: !paint && nativeOutline?.getAttribute('d') === path.getAttribute('d')
          && getComputedStyle(nativeOutline).visibility === 'visible' && getComputedStyle(nativeOutline).pointerEvents === 'none',
      };
    });
    const lines = [...overlay.shadowRoot.querySelectorAll('[data-hp="zigbee-topology-line"]')].map(line => ({
      start: project(line, line.getAttribute('x1'), line.getAttribute('y1')),
      end: project(line, line.getAttribute('x2'), line.getAttribute('y2')),
    }));
    const arrows = [...overlay.shadowRoot.querySelectorAll('[data-hp="zigbee-topology-arrow"]')].map(arrow =>
      project(arrow, arrow.points[0].x, arrow.points[0].y));
    const group = host?.viewport.painted?.scene.getObjectByName('zigbee-routes');
    const nativeArrows = group?.visible ? group.children.filter(arrow => arrow.visible).map(arrow => {
      const [shaft, head] = arrow.children;
      const at = (mesh, y) => mesh.localToWorld(mesh.position.clone().set(0, y, 0)).toArray();
      return { source: at(shaft, -.5), tip: at(head, .5), lift: shaft.scale.x, directed: head.geometry.type === 'ConeGeometry' };
    }) : [];
    // The cylindrical ink rests on the ribbon rather than cutting through
    // it. Match the horizontal anchor and the physical lift of its radius.
    const reaches = (point, end, lift) => point && Math.hypot(point[0]-end[0],point[1]+lift-end[1],point[2]-end[2]) < 1;
    return { anchors, halos: halos.length, lines: camera ? nativeArrows.length : lines.length,
      localEndpoints: anchors.every(a => camera
        ? nativeArrows.some(arrow => reaches(a.world, arrow.source, arrow.lift) || reaches(a.world, arrow.tip, arrow.lift))
        : lines.some(line => Math.min(distance(a.expected, line.start), distance(a.expected, line.end)) < .8)),
      ledArrow: camera
        ? nativeArrows.every(arrow => arrow.directed) && anchors.some(a => nativeArrows.some(arrow => reaches(a.world, arrow.tip, arrow.lift)))
        : anchors.some(a => arrows.some(tip => Math.abs(distance(a.centre, tip) - 10) < .8)),
      layers: [...overlay.shadowRoot.querySelectorAll('svg')].map(n => ({ name: n.className.baseVal, z: getComputedStyle(n).zIndex })),
    };
  });
  await page.evaluate(async () => window.__hpTest.setServerConfig(cfg => {
    cfg.spaces.find(s => s.id === 'f1').led_strips.push({ id: 'led-coordinator', marker: 'd_lamp',
      active: true, points: [[3.4, .75], [4.2, .75], [4.2, 2.1], [3.4, 2.1], [3.4, .75]] });
  }));
  const callsBeforeCamera = await page.evaluate(() => ({ ...window.__ledTopologyCalls }));
  for (const mode of ['flat', 'direct', 'iso']) for (const theme of ['light', 'dark']) {
    const iso = mode !== 'flat';
    // Keep the RAF-backed facade promise rooted in the page and wait from
    // Playwright (smoke_zigbee_tooltip_layout): CDP can collect a pending evaluate.
    await page.evaluate(iso => {
      const probe = window.__ledProjection = { done: false, error: null };
      window.__hpTest.setVolumetricView(iso).then(() => { probe.done = true; },
        error => { probe.error = String(error?.stack || error); probe.done = true; });
    }, iso);
    await page.waitForFunction(() => window.__ledProjection.done, null, { polling: 25 });
    const projectionError = await page.evaluate(() => window.__ledProjection.error);
    if (projectionError) throw Error(`projection switch failed: ${projectionError}`);
    await page.evaluate(theme => {
      const c = window.__card;
      c.hass = { ...c.hass, themes: { ...c.hass.themes, darkMode: theme === 'dark' } };
    }, theme);
    if (theme === 'light' && iso) {
      await root.locator(mode === 'direct' ? '[data-hp="rotate-right"]' : '[data-hp="rotate-left"]').click();
      await page.waitForFunction(direct => window.__card._isoFloorCamera?.perspective
        && (window.__card._isoFloorCamera.rotDeg % 90 === 0) === direct, mode === 'direct');
    }
    await hover('d_light1', true);
    const geometry = await inspect(), name = mode + '-' + theme;
    samples.push({ name, geometry });
    check(`${name} LED-to-LED and LED-to-icon routes remain directed`, geometry.lines, 2);
    check(`${name} both real LED endpoints are aligned`, geometry.anchors.length === 2 && geometry.anchors.every(a => a.aligned));
    if (iso) check(`${name} no screen-space circles`, geometry.halos, 0);
    else check(`${name} both halos remain fourteen screen pixels`,
      geometry.halos === 2 && geometry.anchors.every(a => Math.abs(a.width - 14) < .25 && Math.abs(a.height - 14) < .25));
    check(name + ' visible LED paths are highlighted', geometry.anchors.every(a => mode !== 'flat'
      ? a.nativeHighlight && !a.bodyBorrowed : a.realShape && a.inert && a.bodyBorrowed));
    check(`${name} line ends reach real LED anchors`, geometry.localEndpoints);
    check(`${name} incoming arrow ends at its LED endpoint`, geometry.ledArrow);
    await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, artifacts)), scale: 'css' });
  }
  check('hover/camera/theme do not fetch topology, write or call services', await page.evaluate(() => window.__ledTopologyCalls), callsBeforeCamera);
  await hover('d_lamp', true);
  const fromOtherEnd = await inspect();
  check('closed LED hover uses the same two local anchors', fromOtherEnd.anchors.length === 2 && fromOtherEnd.anchors.every(a => a.aligned));
  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    cfg.spaces.find(s => s.id === 'f1').led_strips[0].points = [[.75, 1.25], [2.25, 1.25]];
  }));
  await hover('d_light1', true);
  check('straight LED uses its visible half-length with the same confirmed routes', (await inspect()).lines === 2
    && (await inspect()).anchors.every(a => a.aligned));
  await page.setViewportSize({ width: 1000, height: 820 });
  await hover('d_light1', true);
  const resized = await inspect();
  check('container resize updates both projected endpoints without screen-space halos',
    resized.anchors.length === 2 && resized.anchors.every(a => a.aligned) && resized.halos === 0);
  const beforeOrbit = (await inspect()).anchors.find(a => a.id === 'd_light1').centre;
  await page.mouse.move(950, 740);
  await page.mouse.down();
  await page.mouse.move(910, 715, { steps: 5 });
  await page.mouse.up();
  await hover('d_light1', true);
  const orbited = await inspect(), afterOrbit = orbited.anchors.find(a => a.id === 'd_light1')?.centre;
  check('free 3D orbit keeps native LED paths and their route endpoints aligned',
    await page.evaluate(() => window.__card._plan3dHost.freeCamera)
    && orbited.lines === 2 && orbited.anchors.length === 2 && orbited.anchors.every(a => a.aligned && a.physicalError < .8)
    && !!afterOrbit && Math.hypot(afterOrbit.x - beforeOrbit.x, afterOrbit.y - beforeOrbit.y) > 5);
  await page.mouse.move(950, 740);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(920, 730, { steps: 5 });
  await page.mouse.up({ button: 'right' });
  await hover('d_light1', true);
  const panned = await inspect(), afterPan = panned.anchors.find(a => a.id === 'd_light1')?.centre;
  check('free 3D pan keeps native LED paths and their route endpoints aligned',
    panned.lines === 2 && panned.anchors.length === 2 && panned.anchors.every(a => a.aligned && a.physicalError < .8)
    && !!afterOrbit && !!afterPan && Math.hypot(afterPan.x - afterOrbit.x, afterPan.y - afterOrbit.y) > 5);
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.evaluate(() => window.__hpTest.setVolumetricView(false));
  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    const space = cfg.spaces.find(s => s.id === 'f1');
    space.led_strips[1].points = space.led_strips[0].points.map(([x, y]) => [x, y + .04]);
  }));
  const nearest = await hover('d_light1', true);
  check('nearest LED owner wins over the later-painted overlapping hit floor', nearest.hoverOwner, 'd_light1');
  check('nearest LED keeps its two actual data routes', nearest.lines, 2);
  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    const source = Object.values(window.__card.hass.entities || {}).find(e => e.device_id === 'd_light1' && e.entity_id.startsWith('light.'));
    cfg.markers.find(m => m.id === 'd_light1').value_badge = { enabled: true, position: 'bottom',
      source: { kind: 'entity_state', entity_id: source.entity_id } };
  }));
  await hover('d_light1', true);
  check('passive value badge does not control LED topology eligibility', (await inspect()).lines, 2);
  check('enabled badge is real passive paint', await root.locator('[data-led-badge="d_light1"] .value-badge').count(), 1);
  const room = { id: 'led-wall-oracle', name: 'Wall offset',
    poly: [[.975, .875], [2.525, .875], [2.525, 2.425], [.975, 2.425]] };
  const walls = room.poly.map((a, i) => { const b = room.poly[(i + 1) % room.poly.length];
    return { a, b, key: fixtureWallKey(a, b), cm: 12 }; });
  await page.evaluate(({ room, walls }) => window.__hpTest.setServerConfig(cfg => {
    const space = cfg.spaces.find(s => s.id === 'f1');
    Object.assign(space, {coordinate_version:1,cell_cm:1,rooms: [room], walls, wall_segments: [], partitions: [], wall_columns: [], openings: [], decor: [] });
    space.led_strips[0].points = [[1, .9], [1, 2.4], [2.5, 2.4]];
    space.led_strips[1].points = [[3.4, .75], [4.2, .75], [4.2, 2.1], [3.4, 2.1], [3.4, .75]];
    cfg.markers.find(m => m.id === 'd_light1').room_id = room.id;
  }), { room, walls });
  await hover('d_light1', true);
  const offset = await root.locator('.led-hit[data-id="d_light1"]').evaluate(path => {
    const half = path.getPointAtLength(path.getTotalLength() / 2);
    return { x: half.x, y: half.y, d: path.getAttribute('d') };
  });
  samples.push({ wallOffset: offset });
  check('endpoint follows the analytic physical wall inset rather than stored vertices',
    Math.abs(offset.x/5 - 201.5) < .05 && Math.abs(offset.y/5 - 478.5) < .05);
  check('wall-offset halo and routes remain on the real painted path', (await inspect()).anchors.every(a => a.aligned) && (await inspect()).localEndpoints);
  await page.evaluate(() => {
    const c = window.__card;
    c.hass = { ...c.hass, states: Object.fromEntries(Object.entries(c.hass.states).map(([id, row]) =>
      [id, id.startsWith('light.') ? { ...row, state: 'off' } : row])) };
  });
  await hover('d_light1', true);
  check('off participant keeps its transparent core without double alpha', await root.locator('hp-zigbee-topology-overlay').evaluate(overlay => {
    const paint = overlay.shadowRoot.querySelector('[data-hp="zigbee-topology-led-participant"][data-id="d_light1"]');
    const core = paint?.querySelector(':scope > path:last-child');
    const ring=paint?.querySelector(':scope > path.led-highlight');
    const masks=[...paint?.querySelectorAll('mask')||[]];
    const geometry=core?.getBBox(), ringWidth=Number(ring?.getAttribute('stroke-width'));
    const original=window.__card.renderRoot.querySelector('[data-marker="d_light1"] .led-core');
    return Number(core?.getAttribute('stroke-opacity')) === .7
      && !!original && getComputedStyle(original).visibility==='hidden'
      && !!paint.querySelector(':scope > path[mask]')
      // The compositing masks must cover only the local path and its stroke
      // padding, in current world units, not an arbitrary pre-migration cap.
      && geometry && ringWidth>0 && masks.length===2 && masks.every(mask =>
        Number(mask.getAttribute('width'))>geometry.width && Number(mask.getAttribute('width'))<geometry.width+3*ringWidth
        && Number(mask.getAttribute('height'))>geometry.height && Number(mask.getAttribute('height'))<geometry.height+3*ringWidth);
  }));
  // The hovered source is replaced while the mouse stays at its old path.
  // Its newly visible icon is elsewhere; no fresh pointer intent owns it.
  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    cfg.spaces.find(s => s.id === 'f1').led_strips[0].active = false;
  }));
  await page.waitForTimeout(120);
  check('retired source path cannot retain hover on a different-position icon', await root.locator('hp-zigbee-topology-overlay').evaluate(overlay =>
    !overlay.shadowRoot.querySelector('line,[data-hp="zigbee-topology-led-anchor"]')));
  await hover('d_light1');
  check('LED-to-icon switch keeps the icon-to-LED route', (await inspect()).lines, 2);
  check('retired LED geometry leaves only the current closed LED participant', (await inspect()).anchors.map(a => a.id).join(), 'd_lamp');
  await page.evaluate(() => window.__hpTest.setMode('devices'));
  check('editor removes the topology overlay', await root.locator('hp-zigbee-topology-overlay').count(), 0);
  check('editor restores original LED core paint', await root.locator('[data-marker="d_lamp"] .led-core').evaluate(n => getComputedStyle(n).visibility), 'visible');
  await page.evaluate(() => window.__hpTest.setMode('view'));
  await hover('d_light1');
  await page.evaluate(() => {
    const c = window.__card; c.hass = { ...c.hass, user: { ...c.hass.user, is_admin: false } };
  });
  await page.evaluate(() => window.__hpTest.settled());
  check('non-admin has no topology entry', await root.locator('hp-zigbee-topology-overlay').count(), 0);
  await page.evaluate(() => {
    const c = window.__card; c.hass = { ...c.hass, user: { ...c.hass.user, is_admin: true } };
  });
  await hover('d_light1');
  await page.mouse.move(2, 2);
  await page.evaluate(() => window.__hpTest.settled());
  check('pointer departure restores original body and clears every endpoint owner', await page.evaluate(() =>
    !window.__card.renderRoot.querySelector('[data-hp-zigbee-topology-endpoint]')
    && [...window.__card.renderRoot.querySelectorAll('.led-core')].every(n => getComputedStyle(n).visibility === 'visible')));
  check('idle overlay releases its layout RAF and resize observer', await root.locator('hp-zigbee-topology-overlay').evaluate(overlay =>
    overlay._layoutFrame === 0 && overlay._layoutResize === undefined));
  for (let cycle = 0; cycle < 2; cycle++) {
    await hover('d_light1');
    const detached = await page.evaluate(async () => {
      const card = window.__card, parent = card.parentElement;
      card.remove();
      await Promise.resolve();
      const cleared = !card.renderRoot.querySelector('[data-hp-zigbee-topology-endpoint]');
      parent.append(card);
      await window.__hpTest.settled();
      return cleared;
    });
    check(`detach ${cycle + 1} clears transient LED and HTML ownership`, detached);
    await hover('d_light1');
    check(`remount ${cycle + 1} accepts fresh native hover without stale LED geometry`, (await inspect()).lines === 2
      && (await inspect()).anchors.every(a => a.aligned));
  }
  await page.evaluate(() => window.__hpTest.setServerConfig(cfg => {
    cfg.settings.zigbee_topology.enabled = false;
  }));
  check('disabled topology releases the LED body and all endpoint ownership', await page.evaluate(() =>
    !window.__card.renderRoot.querySelector('hp-zigbee-topology-overlay,[data-hp-zigbee-topology-endpoint]')
    && [...window.__card.renderRoot.querySelectorAll('.led-core')].every(n => getComputedStyle(n).visibility === 'visible')));
  check('only the explicit provider read occurred', await page.evaluate(() => window.__ledTopologyCalls.zha), 1);
  check('hover never actuated an HA service', await page.evaluate(() => window.__ledTopologyCalls.service), 0);
  writeFileSync(new URL('samples.json', artifacts), JSON.stringify(samples, null, 2));
  console.log(JSON.stringify(samples));
} finally {
  await finish(browser);
}
