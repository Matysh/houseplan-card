/** #2157: capture the physical scene and keep information in the main view. */
import assert from 'node:assert/strict';
import { launch, reportPageErrors } from './serve.mjs';
import { furniture, mountLamps } from './helpers/light-models-fixture.mjs';

const { page, browser } = await launch({ width: 900, height: 680 }, 1,
  ['--enable-unsafe-swiftshader'], { reducedMotion: 'reduce' });

try {
  await mountLamps(page, {
    decor: [
      furniture('lamp', 'test_pendant', 290, 275, 60, 60,
        { elevation_auto: true, height_cm: 40, light: { marker: 'a', active: true } }),
      furniture('sofa', 'sofa', 565, 360, 160, 90),
    ],
    strips: [{ id: 'ribbon', points: [[2.3, 2.6], [3.7, 2.6]], marker: 'b' }],
    markers: { b: { height_cm: 80 } },
    settings: { show_names: true, show_lqi: true, label_temp: true, glow_enabled: true },
  });
  await page.evaluate(async () => {
    const card = window.__card, hp = window.__hpTest;
    const entity = 'sensor.probe_temperature', device = 'probe-radio';
    card.hass = { ...card.hass,
      devices: { ...card.hass.devices, [device]: { id: device, name: 'Probe radio' } },
      entities: { ...card.hass.entities, [entity]: { entity_id: entity, device_id: device, platform: 'zha' } },
      states: { ...card.hass.states, [entity]: { entity_id: entity, state: '23.5',
        attributes: { device_class: 'temperature', unit_of_measurement: '°C' } } },
      zigbeeLqi: { [device]: { lqi: 173, provider: 'zha', available: true, observed_at: 1, measurement_at: 1 } },
    };
    await hp.setServerConfig(cfg => {
      const space = cfg.spaces[0], room = space.rooms[0];
      room.wall_ids = ['north', 'east', 'south', 'west'];
      space.wall_segments = room.wall_ids.map((id, i) => ({ id, a: room.poly[i], b: room.poly[(i + 1) % 4], cm: 12 }));
      space.openings = [
        { id: 'window', type: 'window', x: 2, y: .2, angle: 0, length: .7, host: { kind: 'wall', id: 'north', t: .45 } },
        { id: 'door', type: 'door', x: 4.2, y: 1.4, angle: 90, length: .45, host: { kind: 'wall', id: 'east', t: .4 } },
      ];
      cfg.markers.push({ id: 'probe', binding: 'entity:' + entity, room_id: room.id, space: space.id });
    });
    await hp.setLayout(layout => ({ ...layout, probe: { s: 'f1', x: 3.4, y: 1.25 } }));
    window.__lamps.set('light.lamp_a', 'on');
    await hp.setVolumetricView(true);
    card._fitAll();
  });
  await page.waitForFunction(() => {
    const card = window.__card, host = card._plan3dHost;
    const root = card.renderRoot;
    const signal = [...root.querySelectorAll('.lqi')].some(element => element.textContent.trim() === '173');
    const room = root.querySelector('.roomlabel[data-id="room"]');
    return host?.canvas.hasAttribute('data-hp-plan-3d-ready') && card._fixture('a')?.shown
      && host.captions.group.children.length > 0 && signal
      && room?.textContent.includes('Room') && room.textContent.includes('23.5');
  });
  // Observe actual draws, including the capture cameras. Keep mesh hooks in
  // place across lighting updates and use one set of tags per render pass.
  await page.evaluate(async () => {
    const card = window.__card;
    const renderer = card._plan3dHost.viewport.output.renderer;
    const original = renderer.render.bind(renderer);
    const marked = new WeakMap();
    const seen = window.__reflectionContents = {
      capture: new Set(), view: new Set(), hold: true, routesOffered: false,
    };
    // A changed floor presentation can clear the hovered route. Hold the
    // probe until that presentation has painted the test route again.
    const probes = Object.getPrototypeOf(card._plan3dHost.world.light.reflections);
    const renderProbe = probes.render;
    probes.render = function (...args) {
      if (!seen.hold) return renderProbe.apply(this, args);
    };
    renderer.render = (scene, camera) => {
      const host = card._plan3dHost, world = host.world;
      const roots = {
        captions: host.captions.group, routes: scene.getObjectByName('zigbee-routes'),
        markers: world.markers.group, outlines: world.markerGlass, viewBatches: world.furnitureBatches.group,
        walls: world.structure, openings: world.openings, furnishings: world.furniture,
        lampModel: world.labModels.group, fixtureAlerts: world.labModels.fixtureCoats, strip: world.ribbons,
      };
      if (renderer.getRenderTarget()?.isWebGLCubeRenderTarget && roots.routes?.visible)
        seen.routesOffered = true;
      for (const [label, group] of Object.entries(roots)) group?.traverse(object => {
        if (!object.isMesh || marked.has(object)) return;
        marked.set(object, label);
        const draw = object.onBeforeRender;
        object.onBeforeRender = function (activeRenderer, ...args) {
          const pass = activeRenderer.getRenderTarget()?.isWebGLCubeRenderTarget ? 'capture' : 'view';
          seen[pass].add(label);
          const material = args[3];
          if (label === 'lampModel' && material?.emissiveIntensity > 0 && material.emissive?.getHex())
            seen[pass].add('litLamp');
          draw.call(this, activeRenderer, ...args);
        };
      });
      return original(scene, camera);
    };
    await window.__hpTest.setServerConfig(cfg => {
      cfg.spaces[0].rooms[0].finish = { floor: { material: 'wood', variant: 'board', gloss: 'gloss' } };
    });
  });
  const capture = async previous => {
    await page.waitForFunction(previous => {
      const host = window.__card._plan3dHost;
      const reflections = host?.world.light.reflections;
      if (!reflections?.floor('room') || reflections.revision <= previous) return false;
      host.presentZigbeeRoutes([{ origin: 'c', target: 'probe', direction: 'toward-neighbor', color: '#18ff28' }]);
      if (!host.world.scene.getObjectByName('zigbee-routes')?.visible
        || !window.__reflectionContents.view.has('routes')) return false;
      // Release the probe in the same turn: a frame of a light fade between
      // two calls from the test could hide the route again.
      window.__reflectionContents.hold = false;
      host.draw();
      return true;
    }, previous, { timeout: 30000 });
    await page.waitForFunction(previous => {
      const reflections = window.__card._plan3dHost?.world.light.reflections;
      const probe = reflections?.floor('room');
      return probe?.target && probe.stamp > previous && probe.stamp === reflections.revision;
    }, previous, { timeout: 30000 });
    return page.evaluate(() => {
      const host = window.__card._plan3dHost, probe = host.world.light.reflections.floor('room');
      const renderer = host.viewport.output.renderer, pixel = new Uint8Array(4), pixels = [];
      for (const face of [0, 1, 3, 4, 5]) {
        for (const x of [.25, .5, .75]) for (const y of [.25, .5, .75]) {
          renderer.readRenderTargetPixels(probe.target, Math.floor(probe.target.width * x),
            Math.floor(probe.target.height * y), 1, 1, pixel, face);
          pixels.push(...pixel);
        }
      }
      const seen = window.__reflectionContents;
      seen.hold = true;
      return { stamp: probe.stamp, view: [...seen.view], capture: [...seen.capture],
        routesOffered: seen.routesOffered, pixels };
    });
  };
  const clearDraws = () => page.evaluate(() => {
    const seen = window.__reflectionContents;
    seen.capture.clear();
    seen.view.clear();
    seen.routesOffered = false;
  });
  const assertLayers = result => {
    assert.ok(result.routesOffered, 'the active route is present when the probe renders');
    for (const label of ['captions', 'routes', 'markers']) {
      assert.ok(result.view.includes(label), `main view draws ${label}: ${result.view}`);
      assert.ok(!result.capture.includes(label), `room capture excludes ${label}: ${result.capture}`);
    }
    for (const label of ['outlines', 'viewBatches', 'fixtureAlerts'])
      assert.ok(!result.capture.includes(label), `room capture excludes ${label}: ${result.capture}`);
    for (const label of ['walls', 'openings', 'furnishings', 'lampModel', 'strip'])
      assert.ok(result.capture.includes(label), `capture draws ${label}: ${result.capture}`);
  };

  const first = await capture(-1);
  assertLayers(first);
  assert.ok(first.capture.includes('litLamp'), 'the illuminated fixture is visible in the capture');
  await clearDraws();
  await page.evaluate(() => window.__lamps.set('light.lamp_a', 'off'));
  const lampOff = await capture(first.stamp);
  assertLayers(lampOff);
  assert.notDeepEqual(lampOff.pixels, first.pixels, 'changing the physical lamp changes the reflected light');

  await clearDraws();
  await page.evaluate(() => window.__lamps.set('light.lamp_b', 'on'));
  const ribbonOn = await capture(lampOff.stamp);
  assertLayers(ribbonOn);
  assert.notDeepEqual(ribbonOn.pixels, lampOff.pixels, 'switching on the LED changes the reflected light');
  assert.equal(await reportPageErrors(), false);
  console.log('OK: the first capture and both lighting updates draw physical contents, without the 3D information layers.');
} finally {
  await browser.close();
}
