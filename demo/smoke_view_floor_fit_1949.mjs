import { launchPanelCold, checkAll, finish } from './serve.mjs';
import { assertFreshDemoBundleUnlessAllowed } from './bundle-freshness.mjs';

// A normal-sized building in physical coordinates can be several times
// wider than the technical 1000-unit placeholder.
const { page, browser } = await launchPanelCold({ width: 393, height: 800 });
const measurements = [];
try {
  await page.evaluate(async () => {
    const hass = window.__mkHass();
    const result = await hass.callWS({ type: 'houseplan/config/get' });
    const config = structuredClone(result.config);
    for (const space of config.spaces) {
      space.plan_url = null;
      space.view_box = [0, 0, 1, 1]; // not the content extent
      for (const room of space.rooms) {
        // Only the room determines the fit: no separately positioned devices.
        room.area = null;
        room.poly = room.poly.map(([x, y]) => [1 + 4 * x, .5 + 4 * y]);
      }
    }
    await window.__pushServerConfig(config);
    const open = async (target, zoom) => {
      history.replaceState(null, '', target);
      if (zoom !== undefined) localStorage.setItem('houseplan_card_zoom_v1', JSON.stringify({ garden: zoom }));
      const host = document.getElementById('host');
      host.style.cssText = 'width:100%;height:100vh;margin:0;padding:0';
      const panel = document.createElement('houseplan-panel');
      panel.panel = { component_name: 'houseplan-panel' };
      panel.hass = window.__mkHass();
      panel.narrow = true;
      panel.route = { prefix: '/houseplan', path: '' };
      host.replaceChildren(panel);
      await import('/assets/houseplan-panel.js');
    };
    window.__openFitPanel = open;
    await open('/houseplan?hpkiosk=1&hpspace=2');
  });
  await assertFreshDemoBundleUnlessAllowed(page);
  const sample = async (name, zoom = 1) => {
    await page.waitForFunction(() => {
      const card = document.querySelector('houseplan-panel')?.shadowRoot?.querySelector('houseplan-card');
      const stage = card?.shadowRoot?.querySelector('.stage');
      const plan = stage?.querySelector('svg.plan-svg');
      if (!card?._loadOk || !plan?.querySelector('[data-hp="room"]') || stage.hasAttribute('data-hp-floor-cache'))
        return false;
      const { width, height } = plan.viewBox.baseVal;
      // Rotation check waits for the measured camera rather than relying on
      // the browser delivering ResizeObserver within a fixed timer.
      return Math.abs(width / height - stage.clientWidth / stage.clientHeight) < .02;
    });
    const result = await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const root = document.querySelector('houseplan-panel').shadowRoot.querySelector('houseplan-card').shadowRoot;
      const svg = root.querySelector('svg.plan-svg');
      const stage = svg.getBoundingClientRect();
      const room = svg.querySelector('[data-hp="room"]').getBoundingClientRect();
      return {
        containment: room.width > 0 && room.height > 0 && room.left >= stage.left - 2
          && room.right <= stage.right + 2 && room.top >= stage.top - 2 && room.bottom <= stage.bottom + 2,
        centerError: Math.max(Math.abs((room.left + room.right - stage.left - stage.right) / 2),
          Math.abs((room.top + room.bottom - stage.top - stage.bottom) / 2)),
        coverage: Math.max(room.width / stage.width, room.height / stage.height),
        preference: JSON.parse(localStorage.getItem('houseplan_card_zoom_v1') || '{}').garden,
      };
    });
    measurements.push([name, result]);
    return zoom === 1 ? result.containment && result.coverage > .5
      : !result.containment && result.coverage > 1 && result.centerError < 3 && result.preference === zoom;
  };
  const cases = { coldFixedKioskFitsPhysicalFloor: await sample('cold-fixed-kiosk') };
  await page.setViewportSize({ width: 800, height: 393 });
  cases.landscapeKeepsFloorFitted = await sample('landscape');
  await page.setViewportSize({ width: 393, height: 800 });
  cases.portraitKeepsFloorFitted = await sample('portrait');
  await page.evaluate(() => window.__openFitPanel('/houseplan?hpkiosk=1&hpspace=2', 1.8));
  cases.coldKioskUsesSavedScalar = await sample('saved-zoom', 1.8);
  const card = page.locator('houseplan-panel houseplan-card');
  const box = await card.locator('.stage').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0,-140);
  await page.waitForFunction(() => {
    const current = document.querySelector('houseplan-panel').shadowRoot.querySelector('houseplan-card');
    return current._savedCardViewport()?.zoom > 1.9 && !current._cameraTransition.active;
  });
  const kioskZoom = await card.evaluate(current => current._zoom);
  await page.evaluate(() => window.__openFitPanel('/houseplan#space=garden'));
  await sample('ordinary-panel-after-kiosk');
  cases.bareKioskDoesNotWriteTheMainPanelZoom = await card.evaluate(current => !current._savedCardViewport()
    && Math.abs(current._zoom - 1.8) < .001);
  await page.evaluate(() => window.__openFitPanel('/houseplan?hpkiosk=1&hpspace=2'));
  await sample('bare-kiosk-again');
  cases.bareKioskRestoresItsOwnCamera = Math.abs(await card.evaluate(current => current._zoom) - kioskZoom) < .001;
  console.log(JSON.stringify(measurements));
  checkAll(cases);
  await finish(browser);
} catch (error) {
  await browser.close();
  throw error;
}
