// #1485: the same camera and HA state must produce the same visible frame
// during interaction and after settling, in every 3D preset. #1514 renders
// both frames through the same GPU scene.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { settleIsoPaint, startIsoPaintScene, zoomIsoPaint } from './helpers/iso-paint-scene.mjs';
import { reportPageErrors } from './serve.mjs';

const { PNG } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle');
const { browser, page } = await startIsoPaintScene({
  width: 1000, height: 760,
  configureFixture({ config }) {
    config.settings.glow_enabled = true;
    config.spaces[0].settings.glow_enabled = true;
  },
});

try {
  const card = page.locator('houseplan-card');
  const canvas = card.locator('canvas[data-hp-plan-3d-ready]');
  await canvas.waitFor({ state: 'attached' });
  const frame = async () => PNG.sync.read(await canvas.screenshot());
  const difference = (a, b) => {
    assert.equal(a.width, b.width);
    assert.equal(a.height, b.height);
    let pixels = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if ([0, 1, 2].some(channel => Math.abs(a.data[i + channel] - b.data[i + channel]) > 8)) pixels++;
    }
    return pixels / (a.width * a.height);
  };
  for (const darkMode of [false, true]) {
    const control = new Map();
    for (const state of ['off', 'on']) {
      await card.evaluate((node, { darkMode, state }) => {
        const { hass } = node;
        node.hass = {
          ...hass, themes: { ...hass.themes, darkMode },
          states: Object.fromEntries(Object.entries(hass.states).map(([id, value]) => [
            id, id.startsWith('light.') ? { ...value, state } : value,
          ])),
        };
      }, { darkMode, state });
      await settleIsoPaint(page);
      const stateDiff = [];
      for (const angle of [0, 45, 90, 135, 180, 225, 270, 315]) {
        assert.equal(await card.evaluate(node => node._rotation), angle);
        const baseline = await frame();
        if (state === 'off') control.set(angle, baseline);
        else stateDiff.push(difference(baseline, control.get(angle)));
        const prepare = await card.evaluate(async node => {
          const world = node._plan3dHost.world;
          const geometry = world.structure.children[0].geometry;
          const lightCount = node._plan3dPresentation.world.lights.length;
          node._liveVp(true);
          await new Promise(resolve => requestAnimationFrame(resolve));
          return { sameGeometry: world.structure.children[0].geometry === geometry, lightCount };
        });
        assert.ok(prepare.sameGeometry, 'Repainting the camera must keep the resident wall and floor meshes');
        if (state === 'on') assert.ok(prepare.lightCount > 0, 'Enabled fixtures reach the GPU light field');
        const ratio = difference(baseline, await frame());
        assert.ok(ratio <= .005, `Movement and settled state have the same paint at ${angle}° (${ratio})`);
        await card.locator('[data-hp="rotate-right"]').click();
        await settleIsoPaint(page);
      }
      if (state === 'on') assert.ok(Math.max(...stateDiff) > .025, 'Light changes must be visible in the painted frame');
    }
  }
  await zoomIsoPaint(page, 4);
  assert.equal(await canvas.count(), 1);
  if (await reportPageErrors()) throw new Error('Uncaught browser exception in the 3D motion scene');
  console.log('OK: 32 live 3D comparisons between interaction and settled paint');
} finally {
  await browser.close();
}

// Exercise the production card through the native light shader. The scene-level
// GPU smoke separately checks individual sun and lamp fades and occlusion.
const shadeId = 'cover.raster_solar_shade';
async function solarFrame(enabled) {
  const scene = await startIsoPaintScene({
    width: 1000, height: 760,
    configureFixture({ config, states }) {
      const floor = config.spaces[0];
      Object.assign(floor.settings, { plan_lighting_version: 1, sun_rays: enabled, north_deg: 0,
        // Keep ambient light identical to isolate window illumination and shading.
        time_lighting_3d: false, bg_mode: 'static', bg_color: '#17242e',
        fill_mode: 'custom', custom_fill: { c: '#263e52', a: 1 }, show_names: false });
      floor.decor = [];
      config.markers = [];
      for (const id of Object.keys(states)) if (id.startsWith('light.')) states[id].state = 'off';
      for (const opening of floor.openings.filter(item => item.type === 'window')) {
        if (opening.angle === 0) opening.length = .13;
        opening.height_cm = 112;
        opening.sill_height_cm = 12;
        opening.opening_features = {
          version: 1, side: 'negative',
          leaves: ['start', 'end'].map(hinge => ({
            id: hinge, hinge, manual: 'closed', shade: { enabled: true, contact: shadeId },
          })),
        };
      }
      states[shadeId] = { entity_id: shadeId, state: 'open', attributes: { current_position: 100 } };
      states['sun.sun'] = { entity_id: 'sun.sun', state: 'above_horizon',
        attributes: { azimuth: 0, elevation: 28, rising: true } };
    },
  });
  try {
    const card = scene.page.locator('houseplan-card');
    const canvas = card.locator('canvas[data-hp-plan-3d-ready]');
    await canvas.waitFor({ state: 'attached' });
    await settleIsoPaint(scene.page);
    const readSolar = () => card.evaluate(node => {
      const world = node._plan3dPresentation.world;
      return world.lights.filter(light => light.sun).map(light => {
        const opening = world.physical.openings.find(basis => light.id.startsWith('sun:' + basis.id + ':'));
        return { light, opening };
      });
    });
    const solar = await readSolar();
    if (enabled) {
      assert.deepEqual(solar.map(({ opening }) => opening?.id).sort(),
        ['perf-opening-0-0', 'perf-opening-0-7'], 'only the north-facing windows transmit sunlight');
      for (const { light, opening } of solar) {
        assert.ok(light.intensity > 0 && opening.face.depth > 0);
        assert.equal(light.sun.bottom, opening.windowProfile.glassBottom);
        assert.equal(light.sun.top, opening.apertureTop);
        assert.ok(light.sun.top > light.sun.bottom);
        const [a, b] = light.points;
        assert.ok(Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1])
          - Math.hypot(opening.axis.start[0] - opening.axis.end[0], opening.axis.start[1] - opening.axis.end[1])) < 1e-6,
        'fully raised shades transmit across the physical window span');
        assert.ok(Math.abs(light.sun.direction[1] - Math.sin(28 * Math.PI / 180)) < 1e-9);
      }
    } else assert.deepEqual(solar, []);
    const frame = PNG.sync.read(await canvas.screenshot());
    const floorTargets = enabled ? await card.evaluate((node, lights) => {
      const camera = node._plan3dHost.viewport.painted.camera;
      const point = camera.position.clone();
      return lights.map(({ points: [a, b], sun }) => {
        const [dx, up, dy] = sun.direction;
        return [[a, sun.bottom], [b, sun.bottom], [b, sun.top], [a, sun.top]].map(([plan, height]) => {
          const distance = height / up;
          point.set(plan[0] - distance * dx, 0, plan[1] - distance * dy).project(camera);
          return [(point.x + 1) / 2, (1 - point.y) / 2];
        });
      });
    }, solar.map(({ light }) => light)) : [];
    let shaded;
    if (enabled) {
      await card.evaluate((node, entity) => {
        const { hass } = node;
        window.__rasterSunBeforeShade = node._plan3dHost.viewport.painted;
        node.hass = { ...hass, states: { ...hass.states,
          [entity]: { entity_id: entity, state: 'closed', attributes: { current_position: 0 } },
        } };
      }, shadeId);
      await settleIsoPaint(scene.page);
      await scene.page.waitForFunction(() => {
        const host = window.__isoPaint._plan3dHost;
        return host.viewport.painted && host.viewport.painted !== window.__rasterSunBeforeShade
          && host.light.frame(performance.now()).sources.every(source => !source.sun);
      });
      assert.deepEqual(await readSolar(), [], 'closing the shades removes the native apertures');
      shaded = PNG.sync.read(await canvas.screenshot());
    }
    if (await reportPageErrors()) throw new Error('Uncaught browser exception in the solar scene');
    return { frame, shaded, floorTargets };
  } finally {
    await scene.browser.close();
  }
}

const { frame: daylight, shaded, floorTargets } = await solarFrame(true);
const { frame: control } = await solarFrame(false);
assert.deepEqual([daylight.width, daylight.height], [control.width, control.height]);
assert.deepEqual([shaded.width, shaded.height], [control.width, control.height]);
let litArea = 0, blockedArea = 0;
const luminanceDelta = (frame, offset) => [0, 1, 2]
  .reduce((sum, channel) => sum + frame.data[offset + channel] - control.data[offset + channel], 0);
const inBeam = (x, y, corners) => {
  const sides = corners.map(([ax, ay], i) => {
    const [bx, by] = corners[(i + 1) % corners.length];
    return (bx - ax) * (y - ay) - (by - ay) * (x - ax);
  });
  return sides.every(value => value >= 0) || sides.every(value => value <= 0);
};
for (let y = 0; y < daylight.height; y++) for (let x = 0; x < daylight.width; x++) {
  if (!floorTargets.some(corners => inBeam((x + .5) / daylight.width, (y + .5) / daylight.height, corners))) continue;
  const offset = 4 * (y * daylight.width + x);
  if (luminanceDelta(daylight, offset) < 18) continue;
  litArea++;
  if (luminanceDelta(shaded, offset) < 9) blockedArea++;
}
assert.ok(litArea > 1000, 'Sun must illuminate a visible area of the real frame (' + litArea + ' pixels)');
assert.ok(blockedArea > litArea * .85,
  'Closing shades must return the illuminated area to its unlit level (' + blockedArea + '/' + litArea + ' pixels)');
console.log('OK: sunlight reaches ' + litArea + ' pixels of the production 3D scene; closed shades block ' + blockedArea);
