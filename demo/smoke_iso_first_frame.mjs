// #654: the first visible successful frame is already 3D with the settled
// floor classification. The same boundary covers ordinary View and kiosk;
// a failed lazy chunk must release to the existing safe Flat fallback.
import { assertFreshDemoBundleUnlessAllowed } from './bundle-freshness.mjs';
import { checkAll, finish, launchPanelCold } from './serve.mjs';
import { createHash } from 'node:crypto';

async function observe({ volumetric = true, kiosk = false, delay = 0, fail = false }) {
  const { page, browser } = await launchPanelCold({ width: 900, height: 760 });
  await page.route('**/plan-3d-runtime-*.js*', async (route) => {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    if (fail) await route.fulfill({ status: 503, body: 'injected iso runtime failure' });
    else await route.fallback();
  });
  // Derive the real trusted adapter scope without mounting a card (which would
  // preload the very lazy ISO chunk whose first paint this test observes).
  const scope = await page.evaluate(async () => {
    await import('/assets/houseplan-card.js');
    const probe = document.createElement('houseplan-card'); probe.hass = window.__mkHass();
    return probe.planHost.cacheScope;
  });
  if (!scope) throw Error('#654 fixture has no trusted cache scope');
  // canonicalCacheInput(string) is JSON.stringify(string).
  const scopedKey = 'houseplan_scoped_hint_v1:' + createHash('sha256').update(JSON.stringify(scope)).digest('hex');
  await page.evaluate(async ({ wantsIso, isKiosk, scope, scopedKey }) => {
    document.documentElement.style.setProperty('--ha-card-background', '#fff');
    const hass = window.__mkHass();
    const configResult = await hass.callWS({ type: 'houseplan/config/get' });
    const layoutResult = await hass.callWS({ type: 'houseplan/layout/get' });
    const config = structuredClone(configResult.config);
    config.settings = { ...(config.settings || {}), ...(wantsIso ? { volumetric_view: true } : {}) };
    if (wantsIso) for (const space of config.spaces) space.settings = { ...space.settings, show_borders: true };
    const rev = window.__pushServerConfig(config);
    const snapshot = {
      config, rev, layout: layoutResult.layout, layout_rev: layoutResult.rev,
    };
    localStorage.setItem('houseplan_card_cfg_v1', JSON.stringify(snapshot));
    localStorage.setItem(scopedKey, JSON.stringify({ version: 1, scope, snapshot }));
    await import('/assets/houseplan-card.js');
    const card = document.createElement('houseplan-card');
    card.setConfig({ type: 'custom:houseplan-card', title: 'House Plan', icon_size: 3.4,
      ...(isKiosk ? { kiosk: true } : {}) });
    document.getElementById('host').appendChild(card);
    card.hass = hass;
    window.__card = card;
  }, { wantsIso: volumetric, isKiosk: kiosk, scope, scopedKey });
  await page.waitForFunction(() => window.__card?._model?.length > 0, { timeout: 9000 });
  await assertFreshDemoBundleUnlessAllowed(page);
  const result = await page.evaluate(async (expectFailure) => {
    const card = window.__card;
    const records = [];
    const read = () => {
      const stage = card.renderRoot.querySelector('.stage');
      const wrap = stage?.querySelector(':scope > .zoomwrap');
      // An empty preparation SVG is not an intermediate Flat plan. Any actual
      // architectural L1 pixels still count; do not skip a populated preview.
      const iso = !!stage?.classList.contains('projection-iso');
      const gpu = !!wrap?.querySelector('canvas[data-hp-plan-3d-ready]');
      const painted = iso ? gpu : !!wrap?.querySelector('path, polygon, polyline, rect, circle, ellipse, line, image');
      const visible = painted && getComputedStyle(wrap).visibility === 'visible' && +getComputedStyle(wrap).opacity > 0;
      const light = !!stage?.querySelector('.dev.iso-floor-light');
      records.push({ visible, painted, iso, light, gpu, readiness: stage?.dataset.hpIsoReadiness || '',
        booting: stage?.classList.contains('hpboot') ?? false,
        status: !!stage?.querySelector('.floor-preparation-status'),
        waitsForLive: stage?.hasAttribute('data-hp-startup-pending') ?? false,
        fallback: !!stage?.querySelector('.plan-3d-fallback button'),
        markerPlacement: stage?.querySelector('.dev')?.getAttribute('data-hp-iso-floor') || null });
      return records.at(-1);
    };
    const deadline = performance.now() + 7000;
    while (performance.now() < deadline) {
      const now = read();
      if (now.visible && (expectFailure ? !now.iso : now.iso && now.light)) break;
      await new Promise((done) => requestAnimationFrame(done));
    }
    const visible = records.filter((row) => row.visible);
    return { records, firstVisible: visible[0] || null };
  }, fail);
  await browser.close();
  return result;
}

const ordinary = await observe({ delay: 1600 });
const kiosk = await observe({ kiosk: true, delay: 350 });
const failed = await observe({ kiosk: true, delay: 50, fail: true });
const flat = await observe({ volumetric: false, kiosk: true });

const out = {
  ordinaryNeverShowsIntermediateFlat: ordinary.records
    .filter((row) => row.visible).every((row) => row.iso),
  ordinaryFirstVisibleIsSettledIso: ordinary.firstVisible?.iso === true
    && ordinary.firstVisible.light === true && ordinary.firstVisible.readiness === 'ready'
    && ordinary.firstVisible.gpu,
  ordinaryPendingOutlivesBootCap: ordinary.records.some((row) =>
    row.painted && !row.iso && !row.booting && !row.visible && row.readiness === 'pending' && row.status),
  kioskNeverShowsIntermediateFlat: kiosk.records
    .filter((row) => row.visible).every((row) => row.iso),
  kioskFirstVisibleIsSettledIso: kiosk.firstVisible?.iso === true
    && kiosk.firstVisible.light === true && kiosk.firstVisible.readiness === 'ready'
    && kiosk.firstVisible.gpu,
  failedChunkReleasesFiniteFlatFallback: failed.firstVisible?.iso === false
    && failed.firstVisible.readiness === 'fallback' && failed.firstVisible.waitsForLive === false && failed.firstVisible.fallback,
  flatKioskHasNoIsoWait: flat.firstVisible?.iso === false
    && flat.firstVisible.readiness === '' && flat.firstVisible.waitsForLive === false,
};

checkAll(out);
await finish(null, { checks: out, ordinary: ordinary.firstVisible, kiosk: kiosk.firstVisible });
