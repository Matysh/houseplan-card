/** #1665: browser input, the real topology overlay and the painted WebGL camera. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { launch, check, finish } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const { page, browser } = await launch({ width: 1400, height: 900 }, 1, [], { reducedMotion: 'no-preference' },
  undefined, undefined, '/demo.html?large-coordinate-fixture');
const overlay = page.locator('hp-zigbee-topology-overlay');
const line = overlay.locator('[data-hp="zigbee-topology-line"]');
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
      space.view_box = [0, 0, 5, 5];
      space.settings = { ...space.settings, show_names: false, glow_enabled: false };
      space.led_strips = [{ id: 'zigbee-3d-led', marker: 'd_light1', active: true,
        points: [[3.2, 3.1], [4, 3.1], [4, 3.5]], heights_cm: [60, 120, 100] }];
      const shown = ['d_lamp', 'd_light1'];
      cfg.markers = cfg.markers.map(m => ({ ...m, hidden: !shown.includes(m.id) }));
      const present = new Set(cfg.markers.map(m => m.id));
      for (const id of Object.keys(original.devices || {})) if (!present.has(id)) cfg.markers.push({
        id, binding: `device:${id}`, space: 'f1', hidden: !shown.includes(id),
      });
    });
    await window.__hpTest.setLayout({ d_lamp: { s: 'f1', x: 2.5, y: 2.5 } });
    await window.__hpTest.setMode('plan');
  });
  const root = page.locator('#host > houseplan-card');
  await root.locator('[data-hp="settings"]').click();
  await root.locator('[data-section-target="zigbee"]').click();
  await root.locator('hp-zigbee-topology-settings').getByRole('button', { name: /Read ZHA/ }).click();
  await page.evaluate(async () => { await window.__hpTest.close(); await window.__hpTest.setMode('view'); });
  await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  await page.evaluate(() => window.__card._fitAll());
  await page.waitForFunction(() => !window.__card._cameraTransition.target && !window.__card._screenFitRequest);
  const canvas = root.locator('canvas[data-hp-plan-3d-ready]');
  await canvas.waitFor();
  const box = await canvas.boundingBox();
  assert.ok(box);


  const output = process.env.HOUSEPLAN_ZIGBEE_3D_EVIDENCE;
  if (output) mkdirSync(output, { recursive: true });
  const capture = name => output ? page.screenshot({ path: join(output, name + '.png') }) : Promise.resolve();
  const wait = (predicate, arg) => page.waitForFunction(predicate, arg, { timeout: 15000, polling: 100 });

  await page.evaluate(() => {
    window.__zigbeeFrame = () => {
      const card = window.__card, host = card._plan3dHost, frame = host?.viewport.painted;
      const overlay = card.renderRoot.querySelector('hp-zigbee-topology-overlay');
      if (!frame || !overlay) return null;
      const group = frame.scene.getObjectByName('zigbee-routes');
      const arrows = group?.visible ? group.children.filter(node => node.visible) : [];
      return {
        owner: overlay.getAttribute('data-tooltip-owner'),
        svg: overlay.shadowRoot.querySelectorAll('svg[data-hp-route-layer]').length,
        halos: overlay.shadowRoot.querySelectorAll('.halo').length,
        moving: host.routeMotionActive,
        free: host.freeCamera,
        arrows: arrows.map(arrow => {
          const [shaft, head] = arrow.children;
          const local = (part, y) => part.localToWorld(part.position.clone().set(0, y, 0)).toArray();
          return { ...arrow.userData, shape: [shaft.geometry.type, head.geometry.type],
            radii: [shaft.scale.x, head.scale.x], depth: [shaft.material.depthTest, head.material.depthTest],
            start: local(shaft, -.5), joint: local(shaft, .5), base: local(head, -.5), tip: local(head, .5) };
        }),
        lamp: host.screenRouteAnchor('d_lamp'), led: host.screenRouteAnchor('d_light1'),
      };
    };
    window.__zigbeePick = ([x, y]) => {
      const host = window.__card._plan3dHost, rect = host.canvas.getBoundingClientRect();
      return host.viewport.pick((x - rect.left) / rect.width, (y - rect.top) / rect.height) || null;
    };
  });

  const read = () => page.evaluate(() => window.__zigbeeFrame());
  const routes = id => wait(id => {
    const frame = window.__zigbeeFrame();
    return frame?.owner === id && frame.arrows.length === 1 && !frame.moving;
  }, id);
  const none = () => wait(() => {
    const frame = window.__zigbeeFrame();
    return frame && frame.owner === null && frame.arrows.length === 0;
  });
  const hoverLamp = async () => {
    const { lamp } = await read();
    assert.equal(await page.evaluate(p => window.__zigbeePick(p), lamp), 'd_lamp');
    await page.mouse.move(...lamp);
    await routes('d_lamp');
    return lamp;
  };
  const measure = () => page.evaluate(() => {
    const host = window.__card._plan3dHost;
    const lamp = host.paintedMarkers.find(item => item.id === 'd_lamp'), face = lamp.faces[0];
    const ribbon = host.presentation.world.ribbons.find(item => item.owner === 'd_light1');
    const [a, b, c] = ribbon.anchors;
    const [ha,hb,hc] = ribbon.levels;
    const ab = Math.hypot(b[0]-a[0],hb-ha,b[1]-a[1]);
    const bc = Math.hypot(c[0]-b[0],hc-hb,c[1]-b[1]);
    const t = (ab+bc)/(2*ab);
    if (!(ha<hb && hc<hb && t<1)) throw Error('Fixture must contain a sloped first leg holding the physical midpoint');
    const axisHeight=ha+(hb-ha)*t;
    const top=axisHeight+ribbon.width/2;
    return {
      lamp: [lamp.center[0] + (face.left + face.right) * lamp.diameter / 2, lamp.height,
        lamp.center[1] + (face.top + face.bottom) * lamp.diameter / 2],
      lampRadius: Math.max(face.right - face.left, face.bottom - face.top) * lamp.diameter / 2,
      led: [a[0]+(b[0]-a[0])*t, top, a[1]+(b[1]-a[1])*t],
      ledFirstNodeTop: ribbon.height,
    };
  });

  await wait(() => window.__zigbeeFrame()?.lamp?.length === 2);
  const pointer = await hoverLamp();
  const initial = await read();
  const anchors = await measure();
  const distance = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
  const arrow = initial.arrows[0];
  assert.deepEqual(arrow.shape, ['CylinderGeometry', 'ConeGeometry']);
  assert.ok(arrow.radii[0] < arrow.radii[1] && arrow.radii[0] / 5 < 1);
  assert.deepEqual(arrow.depth, [true, true]);
  assert.equal(initial.svg, 0);
  assert.equal(initial.halos, 0);
  assert.ok(distance(arrow.joint, arrow.base) < .001, 'shaft ends exactly at the cone base');
  assert.ok(Math.abs(anchors.led[1]-anchors.ledFirstNodeTop)>30,
    'the route source must differ materially from the first LED node height');
  assert.ok(distance(arrow.start, [anchors.led[0],anchors.led[1]+arrow.radii[0],anchors.led[2]]) < .001,
    'direction starts just above the physical LED');
  assert.ok(Math.abs(Math.hypot(arrow.tip[0]-anchors.lamp[0],arrow.tip[2]-anchors.lamp[2])
    - anchors.lampRadius - arrow.radii[0]) < .001, 'the inbound arrow stops outside the entire lamp face');
  const checkAnchors = async movement => {
    const [current] = (await read()).arrows;
    assert.ok(current, `${movement}: the native arrow is visible`);
    assert.ok(distance(current.start, arrow.start) < .001, `${movement}: the LED end stays at its world anchor`);
    assert.ok(distance(current.tip, arrow.tip) < .001, `${movement}: the lamp end stays at its world anchor`);
  };
  await capture('fixed');

  // Nearby pixels can still be valid for accessible clicks. They cannot own topology.
  const empty = await page.evaluate(([x, y]) => {
    const host = window.__card._plan3dHost;
    for (const [dx, dy] of [[22,0],[-22,0],[0,22],[0,-22],[20,20],[-20,20],[20,-20],[-20,-20]]) {
      const point = [x + dx, y + dy];
      if (!window.__zigbeePick(point) && host.pick(...point) === 'd_lamp') return point;
    }
  }, pointer);
  assert.ok(empty, 'fixture includes an empty pixel within the wider click target');
  await page.mouse.move(...empty);
  await none();
  await hoverLamp();

  // Move the scene under a real stationary pointer. Check both loss and re-acquisition.
  const pan = (dx, dy) => page.evaluate(([dx, dy]) => window.__card._plan3dHost.navigate('pan', dx, dy), [dx, dy]);
  await pan(145, 35);
  await none();
  assert.equal(await page.evaluate(p => window.__zigbeePick(p), pointer), null);
  await pan(-145, -35);
  await routes('d_lamp');
  assert.equal(await page.evaluate(p => window.__zigbeePick(p), pointer), 'd_lamp');
  await checkAnchors('pan');

  await page.evaluate(async ([x, y]) => {
    const host = window.__card._plan3dHost;
    for (let i = 0; i < 6; i++) {
      const point = host.screenRouteAnchor('d_light1');
      if (!point) throw Error('LED left the painted camera');
      if (Math.hypot(x - point[0], y - point[1]) < 1) return;
      host.navigate('pan', x - point[0], y - point[1]);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }
  }, pointer);
  await routes('d_light1');
  assert.equal(await page.evaluate(p => window.__zigbeePick(p), pointer), 'd_light1');
  await checkAnchors('hovered endpoint change');
  await capture('free-camera');

  // Zoom and fixed presets repaint the hit before the next arrow can appear.
  await page.evaluate(() => window.__card._plan3dHost.navigate('dolly', 2, 0, .8, .2));
  await wait(p => {
    const frame = window.__zigbeeFrame(), owner = window.__zigbeePick(p);
    return frame?.owner === owner && (owner ? frame.arrows.length === 1 : !frame.arrows.length);
  }, pointer);
  const zoomedLamp = await hoverLamp();
  await checkAnchors('zoom');
  await page.evaluate(() => window.__card._rotatePlan(1));
  await wait(() => {
    const frame = window.__zigbeeFrame();
    return frame?.moving && frame.arrows.length === 0;
  });
  await wait(p => {
    const frame = window.__zigbeeFrame(), owner = window.__zigbeePick(p);
    return frame && !frame.free && !frame.moving && frame.owner === owner;
  }, zoomedLamp);

  const lamp = await hoverLamp();
  await checkAnchors('rotation');
  await page.mouse.down();
  await page.mouse.move(lamp[0] + 85, lamp[1] + 24, { steps: 4 });
  await wait(() => {
    const frame = window.__zigbeeFrame();
    return frame?.moving && frame.arrows.length === 0;
  });
  await page.mouse.up();
  await wait(p => {
    const frame = window.__zigbeeFrame();
    return frame && !frame.moving && frame.owner === window.__zigbeePick(p);
  }, [lamp[0] + 85, lamp[1] + 24]);

  await page.evaluate(() => window.__hpTest.setVolumetricView(false));
  await root.locator('[data-hp="stage"][data-projection="flat"]').waitFor();
  await root.locator('.dev[data-id="d_lamp"] .device-core').hover();
  await line.waitFor();
  assert.equal(await line.getAttribute('data-direction'), 'toward-origin');
  await capture('flat');

  // #1817: compare the real canvas with/without the route. An assertion on
  // CylinderGeometry alone misses changes in projection and rasterization.
  const widthAt = async (label, expected) => {
    await hoverLamp();
    const [route] = (await read()).arrows;
    const sample = await page.evaluate(() => {
      const { canvas, viewport } = window.__card._plan3dHost;
      const { camera, scene } = viewport.painted;
      const [shaft] = scene.getObjectByName('zigbee-routes').children.find(a => a.visible).children;
      const screen = y => {
        const p = shaft.localToWorld(shaft.position.clone().set(0, y, 0)).project(camera);
        return [(p.x + 1) * canvas.width / 2, (1 - p.y) * canvas.height / 2];
      };
      const [ax, ay] = screen(-.5), [bx, by] = screen(.5);
      const length = Math.hypot(ax - bx, ay - by);
      const mx = (ax + bx) / 2, my = (ay + by) / 2;
      const x = Math.floor(mx) - 36, y = Math.floor(my) - 36;
      const pixels = canvas.getContext('2d').getImageData(x, y, 72, 72);
      const diameter = [1, -1].map(side => {
        const p=shaft.localToWorld(shaft.position.clone().set(side,0,0)).project(camera);
        return [p.x*canvas.width/2,p.y*canvas.height/2];
      });
      return { x, y, cx: mx - x, cy: my - y, dx: (bx - ax) / length, dy: (by - ay) / length,
        length, diameter:Math.hypot(diameter[0][0]-diameter[1][0],diameter[0][1]-diameter[1][1]),
        shaftRed:Math.min(...pixels.data.filter((_,i)=>i%4===0)),
        red: Array.from(pixels.data.filter((_, i) => i % 4 === 0)) };
    });
    assert.ok(sample.length > 128, 'central 64px must be clear of devices and the cone');
    await capture('devices-' + label);
    await page.mouse.move(2, 2);
    await none();
    const width = await page.evaluate(async ({ x, y, cx, cy, dx, dy, red }) => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const { canvas } = window.__card._plan3dHost;
      const bg = canvas.getContext('2d').getImageData(x, y, 72, 72).data;
      // Integrate subpixel coverage across a 12px strip normal to the shaft.
      // The neutral route's lit red channel averages 143 in the accepted
      // #1704 fixture. Compare each sample with its own floor, including grain.
      let area = 0;
      for (let i = 0; i < red.length; i++) {
        const u = i % 72 + .5 - cx, v = Math.floor(i / 72) + .5 - cy;
        if (Math.abs(u * dx + v * dy) >= 32 || Math.abs(v * dx - u * dy) >= 6) continue;
        const floor = bg[i * 4];
        if (floor < 200) throw Error('Zigbee width fixture lost its unobstructed light floor');
        area += Math.max(0, floor - red[i]) / (floor - 143);
      }
      return area / 64;
    }, sample);
    console.log('Zigbee shaft', label, width.toFixed(3), 'px',
      JSON.stringify({diameter:sample.diameter, coreRed:sample.shaftRed, radii:route.radii}));
    // 1400×900, DPR 1, #1704 and v2.1.2. Allow 0.10px for MSAA edge
    // rounding and the shaded facets, less than a 10% change at either zoom.
    assert.ok(Math.abs(width - expected) <= .10, label + ': expected ' + expected + ' ± .10px, saw ' + width);
    const scale = await page.evaluate(() => window.__card._plan3dHost.presentation.world.visualScale);
    assert.ok(Math.abs(route.radii[1] / scale - 2.6) < .001, label + ': proportional cone radius');
    assert.ok(Math.abs(distance(route.base, route.tip) / scale - 7) < .001, label + ': proportional cone length');
  };

  // Keep the room, icon sizes and camera physically equivalent (#239).
  const devices = async cellCm => {
    await page.mouse.move(2, 2);
    await page.evaluate(async cellCm => {
      window.__card._rememberPlanRotation(0);
      const k = 5 / cellCm;
      await window.__hpTest.setServerConfig(cfg => {
        cfg.spaces = [{ id: 'f1', title: 'Links', plan_url: null, cell_cm: cellCm,
          view_box: [0, 0, k, k], settings: { show_names: false, glow_enabled: false, show_borders: true,
            // The shaft is measured in pixels against the floor: keep it off the real sky.
            time_lighting_3d: false, constant_light_3d: 'day' },
          rooms: [{ id: 'room', name: 'Room',
            poly: [[0, 0], [k, 0], [k, k], [0, k]] }] }];
      });
      await window.__hpTest.setLayout({ d_lamp: { s: 'f1', x: .36 * k, y: .48 * k },
        d_light1: { s: 'f1', x: .66 * k, y: .55 * k } });
      await window.__hpTest.setVolumetricView(true);
    }, cellCm);
    await wait(() => {
      const card=window.__card, host=card._plan3dHost;
      const lamp=host?.paintedMarkers?.find(m=>m.id==='d_lamp');
      return lamp && Math.hypot(lamp.center[0]-1800,lamp.center[1]-2400)<.01
        && window.__zigbeeFrame()?.lamp && !window.__zigbeeFrame().moving;
    });
  };
  const zoomTo = async zoom => {
    await page.mouse.move(2, 2);
    await page.evaluate(async zoom => {
      const card = window.__card, [x, y, w, h] = card._baseVb();
      card._applyView(zoom, x + w / 2, y + h / 2);
      card.requestUpdate();
      await card.updateComplete;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, zoom);
  };
  // Keep the accepted projected scale rather than binding the raster
  // measurement to Fit, whose margins changed in the coordinate rework.
  const overview=1.12;
  for (const cellCm of [5, 1, 2.54]) {
    await devices(cellCm);
    await page.evaluate(() => window.__card._plan3dHost.resetFree());
    await zoomTo(overview);
    await widthAt(cellCm + '-overview', 1.20);
    await zoomTo(overview*1.7);
    await widthAt(cellCm + '-zoom', 2.03);
    await zoomTo(overview);
    for (const direction of [1, -1]) {
      await page.evaluate(d => window.__card._rotatePlan(d), direction);
      await wait(() => window.__zigbeeFrame()?.moving);
      await wait(() => !window.__zigbeeFrame()?.free && !window.__zigbeeFrame()?.moving);
    }
    await widthAt(cellCm + '-returned', 1.20);
    await page.evaluate(() => window.__hpTest.setVolumetricView(false));
  }
  console.log('PASS #1704, #1817: native arrow, hover, grid-independent width at both zooms and Flat parity');
} finally {
  await finish(browser);
}
