import { mkdirSync } from 'node:fs';
import { launch, check, finish } from './serve.mjs';
import { checkEditorPanelMotion } from './helpers/editor-panel-motion-witness.mjs';

const shots = process.env.HP_EDITOR_PANELS_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });

const { page, browser } = await launch({ width: 1400, height: 900 }, 1, [], { reducedMotion: 'reduce' });
const card = page.locator('houseplan-card');
const stage = card.locator('.stage');
const tray = card.locator('.editor-secondary-host.open .editor-secondary');
const zoomBadge = stage.locator('.zoombadge');
const inlineZoom = tray.locator('.editor-zoom');
const settle = () => page.evaluate(() => window.__hpTest.settled());
const resize = async (width, height = width < 1000 ? 760 : 900) => {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await settle();
};
const zoom = percent => card.evaluate((c, target) => {
  if (target === 100) c._resetZoom();
  else c._zoomAt(c._stageEl.clientWidth / 2, c._stageEl.clientHeight / 2, target / 100);
}, percent);
const mode = async target => {
  await page.evaluate(name => window.__hpTest.setMode(name), target);
  await settle();
};
const inspectMenu = async (name, attribute, width) => {
  const launcher = card.locator('[' + attribute + '="' + name + '"]');
  await launcher.click();
  await tray.waitFor();
  await settle();
  const [canvas, button, menu] = await Promise.all([stage.boundingBox(), launcher.boundingBox(), tray.boundingBox()]);
  const screen = name + ':' + width;
  check(screen + ': one anchored menu', await tray.count(), 1);
  check(screen + ': below toolbar and inside stage',
    menu.y >= canvas.y - 1 && menu.y >= button.y + button.height - 1
      && menu.x >= canvas.x + 7 && menu.x + menu.width <= canvas.x + canvas.width - 7);
  const x = width < 600 ? canvas.x + 8
    : Math.max(canvas.x + 8, Math.min(button.x, canvas.x + canvas.width - 8 - menu.width));
  check(screen + ': left alignment', Math.abs(menu.x - x) <= 1.5);
  check(screen + ': accessible name', !!(await tray.getAttribute('aria-label'))?.trim());
  if (attribute === 'data-editor-group') {
    check(screen + ': no repeated heading', await tray.locator('.editor-context-label').count(), 0);
    check(screen + ': real options', await tray.locator('.editor-group-item').count() > 0);
  } else {
    check(screen + ': library heading retained', await tray.locator('.furnhd').count(), 1);
  }
  if (shots && [390, 1400].includes(width)) await page.screenshot({path: shots + '/menu-' + name + '-' + width + '.png'});
  await launcher.click();
  await settle();
  check(screen + ': second click closes', await tray.locator('[data-group-item]').count(), 0);
  check(screen + ': no menu remains', await card.locator('.editor-secondary-host.open[data-submenu]').count(), 0);
};

try {
  page.setDefaultTimeout(7500);
  await page.addStyleTag({ content: '#host{width:100%;padding:0;margin:0}' });
  await mode('plan');
  for (const width of [1400, 1024, 1023, 600, 390, 320]) {
    await resize(width);
    for (const name of ['rooms', 'opening', 'stairs']) await inspectMenu(name, 'data-editor-group', width);
  }
  await resize(390, 320);
  await inspectMenu('opening', 'data-editor-group', 390);
  await resize(390);
  await zoom(145);
  await settle();
  const rooms = card.locator('[data-editor-group="rooms"]');
  await rooms.click();
  check('top menu leaves zoom in the corner', await zoomBadge.isVisible());
  check('top menu has no inline zoom', await inlineZoom.count(), 0);
  await rooms.click();
  await page.evaluate(() => window.__hpTest.setTool('draw'));
  await settle();
  check('drawing shows one inline 145%', [await inlineZoom.textContent(), await zoomBadge.isVisible()], ['145%', false]);
  await zoom(100);
  await settle();
  check('100% collapses the readout', [await inlineZoom.getAttribute('aria-hidden'), await zoomBadge.isVisible()], ['true', false]);
  await page.evaluate(async () => {
    const c = window.__card, call = c.hass.callWS.bind(c.hass);
    c.hass = { ...c.hass, callWS: async message => {
      if (message.type === 'houseplan/config/get') return { ...(await call(message)), decor_assets_api: 1 };
      if (message.type === 'houseplan/assets/list') return { assets: [] };
      return call(message);
    } };
    await window.__hpTest.setServerConfig(structuredClone(c._serverCfg));
  });
  await mode('decor');
  for (const width of [390, 1400]) {
    await resize(width);
    await inspectMenu('shapes', 'data-editor-group', width);
    await inspectMenu('furniture', 'data-editor-palette', width);
    await inspectMenu('image', 'data-editor-palette', width);
  }
  for (const motion of ['no-preference', 'reduce']) await checkEditorPanelMotion(page, motion);
} finally {
  await finish(browser);
}
