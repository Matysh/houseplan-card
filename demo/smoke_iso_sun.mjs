// Live 3D sunlight uses a physical aperture and sun direction. The projected 2D wedges remain independent.
import assert from 'node:assert/strict';
import { launch, checkAll, finish } from './serve.mjs';
import { currentGraphFixture } from './helpers/graph-fixture.mjs';
import { SOFTWARE_3D_FLOOR_TIMEOUT_MS } from './helpers/hp-test.mjs';
import { fixtureWallKey } from './fixtures/wall-key.mjs';
import { projectViewPlanPair } from '../test-build/view-source-coordinates.js';

const { page, browser } = await launch({ width: 900, height: 900 }, 1, [],
  { reducedMotion: 'no-preference', floorTimeoutMs: SOFTWARE_3D_FLOOR_TIMEOUT_MS });
await page.clock.install();
await page.exposeFunction('driveSolarClock', ({ pause, advance, skip }) => {
  if (pause !== undefined) return page.clock.pauseAt(pause);
  if (advance !== undefined) return page.clock.runFor(advance);
  if (skip !== undefined) return page.clock.fastForward(skip);
  return page.clock.resume();
});
const res = await page.evaluate(async () => {
  const out = {};
  const c = window.__card;
  const t = window.__hpTest;
  const sr = () => c.renderRoot;
  const setSun = async (azimuth, elevation) => {
    c.hass = { ...c.hass, states: { ...c.hass.states, 'sun.sun': {
      entity_id: 'sun.sun', state: elevation > 0 ? 'above_horizon' : 'below_horizon',
      attributes: { azimuth, elevation, rising: azimuth <= 180 },
    } } };
    await t.settled();
  };
  const setFloor = (color) => t.setServerConfig((cfg) => {
    const space = cfg.spaces.find((item) => item.id === 'f1');
    space.settings = { ...(space.settings || {}), fill_mode: 'custom', custom_fill: { c: color, a: 1 } };
    return cfg;
  });
  const flatWedges = () => [...sr().querySelectorAll('.sunlayer polygon')];
  const solar = () => c._plan3dHost ? c._plan3dPresentation.world.lights.filter(light => light.sun) : [];
  const litIds = () => [...new Set(solar().map(light => light.id.split(':')[1]))].sort();
  const south = () => solar().find(light => light.id.startsWith('sun:wS:'))?.sun;

  await t.setServerConfig((cfg) => {
    const space = cfg.spaces.find((item) => item.id === 'f1');
    space.openings = [
      { id: 'wN', type: 'window', x: 0.30, y: 0.14, angle: 0, length: 0.08 },
      { id: 'wE', type: 'window', x: 0.96, y: 0.60, angle: 90, length: 0.08 },
      { id: 'wS', type: 'window', x: 0.30, y: 0.86, angle: 0, length: 0.08 },
      { id: 'wW', type: 'window', x: 0.04, y: 0.30, angle: 90, length: 0.08 },
      { id: 'wI', type: 'window', x: 0.55, y: 0.30, angle: 90, length: 0.08 },
      { id: 'dS', type: 'door', x: 0.20, y: 0.86, angle: 0, length: 0.1 },
    ];
    space.settings = { ...(space.settings || {}), show_borders: true, glow_enabled: true };
    cfg.settings = { ...(cfg.settings || {}), sun_rays: true, north_deg: 0 };
    return cfg;
  });
  await setFloor('#737777');

  // Flat reference: the wedges and their exact markup.
  await setSun(180, 30);
  const flatLit = (c._sunRaysCache?.rays || []).map((r) => r.openingId).sort();
  const flatMarkup = sr().querySelector('.sunlayer')?.outerHTML ?? '';
  out.flatHasWedges = flatWedges().length > 0 && solar().length === 0;

  await t.setVolumetricView(true);
  await setSun(180, 30);
  out.washReplacesWedges = solar().some(light => light.intensity > 0) && flatWedges().length === 0;
  out.sameWindowsAsSunRays = JSON.stringify(litIds()) === JSON.stringify(flatLit) && flatLit.length > 0;
  out.interiorWindowDark = !litIds().includes('wI');

  const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const until = async (predicate) => {
    const deadline = performance.now() + 6500;
    while (!predicate()) {
      if (performance.now() > deadline) throw Error('3D solar transition did not settle');
      await frame();
    }
  };
  const painted = (time = performance.now()) => c._plan3dHost.light.frame(time).sources.filter(light => light.sun);
  const toggleLamp = async () => {
    const state = c.hass.states['light.ceiling'];
    c.hass = { ...c.hass, states: { ...c.hass.states,
      'light.ceiling': { ...state, state: state.state === 'on' ? 'off' : 'on' } } };
    await t.settled();
  };
  const sunlightSettled = () => {
    const target = solar().find(light => light.id.startsWith('sun:wS:'));
    return !!target && target.intensity > 0 && painted().some(light => light.id === target.id && light.intensity === target.intensity);
  };
  await until(sunlightSettled);
  const initialSun = solar().find(light => light.id.startsWith('sun:wS:')).intensity;
  const stable = JSON.stringify(painted());
  await toggleLamp();
  out.settledSunPreservedOnLampOff = JSON.stringify(painted()) === stable;
  await toggleLamp();
  out.settledSunPreservedOnLampOn = JSON.stringify(painted()) === stable;

  // The card's sunset timeout and the WebGL host's interpolation share the
  // same fixture clock while the normal HA updates and frame callbacks run.
  const driveClock = window.driveSolarClock;
  await driveClock({ pause: Date.now() + 1500 });
  try {
    const settle = async change => {
      let complete = false;
      const update = change().finally(() => { complete = true; });
      for (let frame = 0; !complete && frame < 10; frame++) await driveClock({ advance: 20 });
      if (!complete) throw Error('Solar fixture update did not settle on the controlled clock');
      await update;
    };
    const start = performance.now();
    await settle(() => setSun(180, 2));
    const readSouth = at => painted(at).find(light => light.id.startsWith('sun:wS:'));
    const falling = readSouth(start + 300);
    const expected = readSouth(start + 800);
    const lampTarget = () => JSON.stringify(c._plan3dPresentation.world.lights.find(light => light.id === 'f1|d_light1'));
    const previousLamp = lampTarget();
    await driveClock({ advance: start + 450 - performance.now() });
    await settle(toggleLamp);
    await driveClock({ advance: start + 800 - performance.now() });
    const stillFalling = readSouth(performance.now());
    out.solarFadeNotRestartedOnLamp = previousLamp !== lampTarget()
      && falling?.intensity < initialSun && stillFalling?.intensity > 0 && stillFalling.intensity < falling.intensity
      && JSON.stringify(stillFalling) === JSON.stringify(expected);
    await driveClock({ skip: 2200 });
  } finally {
    await driveClock({});
  }
  await until(() => painted().every(light => light.intensity === 0));
  await setSun(180, 30);
  await until(sunlightSettled);

  const reach = angle => {
    const source = south();
    if (!source) return undefined;
    const [x, y, z] = source.direction;
    const level = angle * Math.PI / 180;
    return Math.abs(y - Math.sin(level)) < 1e-9 ? source.top * Math.hypot(x, z) / y : undefined;
  };
  await setSun(180, 10);
  const low = reach(10);
  await setSun(180, 60);
  const high = reach(60);
  out.projectedReachFollowsElevation = low > high && high > 0;
  out.physicalWindowAperture = south()?.top > south()?.bottom && south()?.bottom > 0;

  await setSun(150, 30);
  const east = Math.sign(south()?.direction[0]);
  await setSun(210, 30);
  const west = Math.sign(south()?.direction[0]);
  out.shearFollowsSun = east !== 0 && west === -east;

  const emittedColor = JSON.stringify(solar()[0]?.color);
  await setFloor('#eee8de');
  out.emissionIndependentOfFloorColor = Array.isArray(solar()[0]?.color) && JSON.stringify(solar()[0].color) === emittedColor;

  // Gates of sun_rays: below 3° nothing, night nothing, feature off nothing.
  await setSun(180, 2);
  out.lowSunHidden = solar().every(light => light.intensity === 0);
  await setSun(180, -8);
  out.nightEmpty = solar().length === 0 && flatWedges().length === 0;
  await t.setServerConfig((cfg) => { cfg.settings = { ...cfg.settings, sun_rays: false }; return cfg; });
  await setSun(180, 30);
  out.featureOffEmpty = solar().length === 0 && painted().length === 0;
  await t.setServerConfig((cfg) => { cfg.settings = { ...cfg.settings, sun_rays: true }; return cfg; });
  await setSun(180, 30);

  // Editors draw no light.
  await t.setMode('plan');
  while(c._modeTransitionBusy || c._modeTransitionPreparing) await new Promise(resolve=>requestAnimationFrame(resolve));
  out.editorNoLight = solar().length === 0 && flatWedges().length === 0;
  await t.setMode('view');

  // Back to Flat: the same wedges, byte for byte.
  await setFloor('#737777');
  await t.setVolumetricView(false);
  await setSun(180, 30);
  out.flatWedgesUnchanged = solar().length === 0 && (sr().querySelector('.sunlayer')?.outerHTML ?? '') === flatMarkup;
  return out;
});
async function paintedRoomBoundary(page, style, transparentSource = false) {
  const floorColor = '#252525';
  const left = [[.1, .2], [.325, .2], [.325, .8], [.1, .8]];
  const right = [[.325, .2], [.725, .2], [.725, .8], [.325, .8]];
  const walls = [
    ['west', left[3], left[0], 24],
    ['north', left[0], left[1], 0],
    ['south', left[2], left[3], 0],
    ['between', left[1], left[2], transparentSource ? 24 : 0],
    ['upper', right[0], right[1], 0],
    ['lower', right[2], right[3], 0],
    ['east', right[1], right[2], 0],
  ].map(([id, a, b, cm]) => ({ id, a, b, cm, key: fixtureWallKey(a, b) }));
  const config = currentGraphFixture({
    model_version: 10, markers: [], settings: { volumetric_view: false, sun_rays: true, north_deg: 0 },
    spaces: [{
      id: 'f1', title: 'Solar boundary', view_box: [0, 0, 1, 1], cell_cm: 5,
      zero_wall_style: style, walls, wall_segments: walls.map(({ key, ...wall }) => wall),
      settings: { show_borders: true, show_names: false, glow_enabled: false,
        time_lighting_3d:false,constant_light_3d:'day',fill_mode: 'custom', custom_fill: { c: floorColor, a: 1 } },
      rooms: [
        { id: 'left', name: 'Left', poly: left, wall_ids: ['north', 'between', 'south', 'west'],
          ...(transparentSource ? { settings: { sun_transparent: true } } : {}) },
        { id: 'right', name: 'Right', poly: right, wall_ids: ['upper', 'east', 'lower', 'between'] },
      ],
      openings: [{ id: 'west-facing', type: 'window', x: transparentSource ? .325 : .1, y: .5,
        angle: 90, length: .25, host: { kind: 'wall', id: transparentSource ? 'between' : 'west', t: .5 } }],
    }],
  });
  const live = projectViewPlanPair(config, {});
  await page.evaluate(config => window.__hpTest.setServerConfig(config), structuredClone(live.config));
  await page.evaluate(() => window.__hpTest.setVolumetricView(true));
  await page.evaluate(() => window.__card._fitAll());
  await page.waitForFunction(() => {
    const c = window.__card, host = c._plan3dHost;
    return !c._cameraTransition.target && !c._screenFitRequest
      && !!host?.viewport.painted?.complete && host.viewport.painted === host.frame && !host.frame.motion;
  });
  const frames = [];
  for (const on of [false, true]) {
    await page.evaluate(async on => {
      const c = window.__card;
      c.hass = { ...c.hass, states: { ...c.hass.states, 'sun.sun': {
        entity_id: 'sun.sun', state: on ? 'above_horizon' : 'below_horizon',
        attributes: { azimuth: 270, elevation: on ? 20 : -8, rising: false },
      } } };
      await window.__hpTest.settled();
    }, on);
    await page.waitForFunction(on => {
      const c = window.__card, frame = c._plan3dHost?.viewport.painted;
      return !!frame && c._plan3dHost.light.frame(performance.now()).sources.some(light => light.sun && light.intensity > 0) === on;
    }, on);
    frames.push(await page.evaluate(transparentSource => {
      const host = window.__card._plan3dHost;
      const { camera } = host.viewport.painted, canvas = host.canvas;
      const ctx = canvas.getContext('2d');
      const floorPixel = x => {
        // The centre mullion correctly casts a narrow shadow at y = 500.
        const p = camera.position.clone().set(x * 5, 0, 465 * 5).project(camera);
        const at = [Math.round((p.x + 1) * canvas.width / 2), Math.round((1 - p.y) * canvas.height / 2)];
        return [...ctx.getImageData(...at, 1, 1).data];
      };
      // The thick partition projects over x = 295 on the source side. Probe
      // the exposed floor there, not the visible window frame or wall reveal.
      return { left: floorPixel(transparentSource ? 180 : 295), right: floorPixel(transparentSource ? 530 : 375),
        aperture: host.presentation.world.lights.filter(light => light.sun)
          .map(({ id, sun: { bottom, top } }) => ({ id, bottom, top })) };
    }, transparentSource));
  }
  const [dark, sun] = frames;
  const receiver = transparentSource ? 'right' : 'left', neighbour = transparentSource ? 'left' : 'right';
  const changed = sun[receiver].slice(0, 3).reduce((sum, value, i) => sum + value - dark[receiver][i], 0);
  const samples = { style, transparentSource, dark, sun };
  // The unlit shader sample remains pinned at each physical probe. The
  // scene migration changes its raster sampling, not the sunlight oracle.
  const unlit = transparentSource ? [36, 36] : [38, 38];
  assert.deepEqual([dark.left, dark.right], unlit.map(v => [v, v, v, 255]),
    'both probes see the textured floor before sunlight: ' + JSON.stringify(samples));
  assert.ok(changed > 25, 'actual floor in the host room is lit: ' + JSON.stringify(samples));
  assert.deepEqual(sun[neighbour], dark[neighbour], 'the other room keeps its exact unlit pixel: ' + JSON.stringify(samples));
  return samples;
}

checkAll(res);
await finish(browser, res);

for (const fixture of [['solid', false], ['dashed', false], ['solid', true]]) {
  const proof = await launch({ width: 900, height: 900 }, 1, [],
    { reducedMotion: 'reduce', floorTimeoutMs: SOFTWARE_3D_FLOOR_TIMEOUT_MS });
  try {
    console.log(JSON.stringify(await paintedRoomBoundary(proof.page, ...fixture)));
  } finally {
    await finish(proof.browser);
  }
}
