import { launch, checkAll, finish } from './serve.mjs';
import { prepareDesktopControls } from './helpers/desktop-controls.mjs';

const { browser, page } = await launch({ width: 1800, height: 900 }, 1, [], { reducedMotion: 'reduce' });
await prepareDesktopControls(page);
const out = await page.evaluate(async () => {
  const c = window.__card, api = window.__hpTest;
  const root = c.renderRoot, field = () => root.querySelector('select[data-field="snap-step"]');
  const set = async v => {
    const s = field();
    s.value = String(v);
    s.dispatchEvent(new Event('change', { bubbles: true }));
    await c.updateComplete;
    return c._snapCm === v && Number(field().value) === v;
  };
  await api.setServerConfig(cfg => {
    cfg.spaces = [cfg.spaces[0], { id: 'snap-b', title: 'B', view_box: [0,0,1,1],
      cell_cm: 1, coordinate_version: 1, rooms: [] }];
    return cfg;
  });
  await api.setMode('plan');
  const original = c._space, user = c.hass.user, config = JSON.stringify(c._serverCfg);
  const first = c._snapCm === 1 && await set(10);
  c._stepZoom(1);
  c._rotatePlan(1);
  await api.settled();
  const camera = c._snapCm === 10 && Number(field().value) === 10;
  const intact = JSON.stringify(c._serverCfg) === config;
  await api.setMode('view');
  const noView = !field();
  const other = [...root.querySelectorAll('[data-hp="space-tab"]')].find(t => t.dataset.id && t.dataset.id !== original);
  if (!other) throw Error('Expected two editable spaces');
  other.click();
  await api.settled();
  await api.setMode('plan');
  const shared = original !== c._space && c._snapCm === 10 && await set(0.1);
  const switchUser = async u => {
    c.hass = { ...c.hass, user: u };
    c.requestUpdate();
    await api.settled();
    await api.setMode('plan');
  };
  await switchUser({ ...user, id: 'snap-user-b' });
  const independent = c._snapCm === 1 && await set(5);
  await switchUser(user);
  return { first, camera, intact, noView, shared, independent, restored: c._snapCm === 0.1 };
});
await page.setViewportSize({width:360,height:740});
const step = page.locator('houseplan-card select[data-field="snap-step"]');
await step.selectOption('10', { timeout: 5000 });
const stepBox = await step.boundingBox();
out.phone = !!stepBox && stepBox.x >= 0 && stepBox.x + stepBox.width <= 360
  && await page.evaluate(() => window.__card._snapCm === 10);
await step.selectOption('0.1');
await page.reload();
await page.waitForFunction(() => window.__card?._booting === false && window.__card._devices.length > 0);
out.reopened = await page.evaluate(() => {
  window.__card.hass = { ...window.__card.hass };
  return window.__card._snapCm === 0.1;
});
checkAll(out);
await finish(browser, out);
