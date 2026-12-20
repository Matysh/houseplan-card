import { launch, checkAll, finish } from './serve.mjs';
const { page, browser } = await launch();
const res = await page.evaluate(async () => {
  const out = {};
  const c = window.__card;
  const root = c.shadowRoot || c.renderRoot;
  const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  // #725 AC2: an update pass (willUpdate → render) builds the config
  // fingerprint at most once, however often it reads `_model`. A floor switch
  // through the real tab is the hot path the fingerprint used to dominate.
  let fingerprintBuilds = 0;
  const passBuilds = [];
  const origFingerprint = c._cfgFingerprint.bind(c);
  c._cfgFingerprint = (...a) => { fingerprintBuilds++; return origFingerprint(...a); }; // private-ok: счётчик сборок отпечатка за проход (#725)
  const origWillUpdate = c.willUpdate.bind(c);
  c.willUpdate = (...a) => { fingerprintBuilds = 0; return origWillUpdate(...a); }; // private-ok: счётчик сборок отпечатка за проход (#725)
  const origRender = c.render.bind(c);
  c.render = (...a) => { try { return origRender(...a); } finally { passBuilds.push(fingerprintBuilds); } }; // private-ok: счётчик сборок отпечатка за проход (#725)
  const startSpace = c._space;
  const choices = root.querySelector('[data-hp="space-select-value"]')?.options
    || root.querySelectorAll('[data-hp="space-tab"]');
  const otherId = [...choices].map(choice => choice.value || choice.dataset.id).find(id => id !== startSpace);
  for (const id of [otherId, startSpace]) {
    await window.__hpTest.switchSpace(id);
    await window.__hpTest.settled(); await frames(); await window.__hpTest.settled();
  }
  out.floorSwitchRoundTrip = !!otherId && c._space === startSpace && passBuilds.length >= 2;
  out.fingerprintBuildsPerPass = Math.max(0, ...passBuilds);
  // #306: a hass tick that changes no geometry must not rebuild spaces. The
  // shared zero-wall resolver may run during paint, but must not storm.
  let zeroCalls = 0, buildCalls = 0;
  const origZero = c._zeroWalls.bind(c);
  c._zeroWalls = (...a) => { zeroCalls++; return origZero(...a); };
  const origBuild = c._buildModel.bind(c);
  c._buildModel = (...a) => { buildCalls++; return origBuild(...a); };
  const sp = c._curSpaceCfg;
  sp.zero_wall_style = 'dashed';
  c._cfgEpoch++; c.requestUpdate(); await window.__hpTest.settled();
  zeroCalls = 0; buildCalls = 0;
  const devicesBeforeHassTicks = c._devices;
  for (let i = 0; i < 10; i++) {
    c.hass = { ...c.hass, states: { ...c.hass.states } };
    await window.__hpTest.settled();
  }
  out.zeroResolutionBounded = zeroCalls <= 30;
  out.modelBuildsPer10Renders = buildCalls;
  out.devicesStableAcrossHassTicks = c._devices === devicesBeforeHassTicks;

  // #146: the browser-clock fallback repaints only the environment. A 30 s
  // tick must not rebuild the plan, devices, wall union, or sun-ray geometry.
  c._serverCfg = {
    ...c._serverCfg,
    settings: { ...(c._serverCfg?.settings || {}), bg_mode: 'daynight' },
  };
  const statesWithoutSun = { ...c.hass.states };
  delete statesWithoutSun['sun.sun'];
  c.hass = { ...c.hass, states: statesWithoutSun };
  c.requestUpdate(); await window.__hpTest.settled();
  const clockModel = c._model;
  const clockDevices = c._devices;
  const clockWallUnion = c._wallUnionCache;
  const clockSunRays = c._sunRaysCache;
  buildCalls = 0;
  c._dayCycleClockKey = 'force-next-clock-tick';
  c._dayCycleTick();
  await window.__hpTest.settled();
  out.fallbackClockActive = (c.shadowRoot || c.renderRoot)
    .querySelector('.hp-day-cycle-env')?.dataset.dayCycleSource === 'clock';
  out.clockTickModelBuilds = buildCalls;
  out.clockTickKeepsModel = c._model === clockModel;
  out.clockTickKeepsDevices = c._devices === clockDevices;
  out.clockTickKeepsWallUnion = c._wallUnionCache === clockWallUnion;
  out.clockTickKeepsSunRays = c._sunRaysCache === clockSunRays;

  const before = zeroCalls;
  sp.zero_wall_style = 'solid';
  c._cfgEpoch++; c.requestUpdate(); await window.__hpTest.settled();
  out.invalidatesOnEdit = zeroCalls > before;
  // The shared demo has no zero wall by default. Add one independent axis so
  // the paint assertion exercises #306 instead of passing only when another
  // fixture happens to contain a legacy open span.
  await window.__hpTest.setServerConfig(cfg => {
    const active = cfg.spaces.find(s => s.id === c._space);
    active.partitions = [...(active.partitions || []), { id: 'perf-zero-wall', a: [0.1, 0.95], b: [0.2, 0.95], cm: 0 }];
    active.zero_wall_style = 'dashed';
    active.settings = { ...(active.settings || {}), show_borders: true };
  });
  out.dashesStillRendered = (c.shadowRoot || c.renderRoot).querySelectorAll('.zero-wall').length > 0;
  return out;
});
checkAll(res, {
  modelBuildsPer10Renders: 0,
  clockTickModelBuilds: 0,
  fingerprintBuildsPerPass: 1,
});
await finish(browser, res);
