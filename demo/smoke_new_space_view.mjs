/** #2000: a created floor opens with its own view. The transport sends no config
 * event, so nothing but the arrival itself can replace the previous camera. */
import { launchPanelCold, check, finish } from './serve.mjs';
import { mountFirstSpace } from './helpers/first-space.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';

const { page, browser } = await launchPanelCold({ width: 1400, height: 900 });
const dialog = kind => page.locator(`hp-dialog[data-kind="${kind}"]`);
const settled = () => page.evaluate(() => window.__hpTest.settled());
const view = () => page.evaluate(() => {
  const c = window.__card, base = c._baseVb();
  return { space: c._space, zoom: c._zoom, centre: [c._view.x + c._view.w / 2, c._view.y + c._view.h / 2],
    base: [base[0] + base[2] / 2, base[1] + base[3] / 2] };
});
async function save(kind, title) {
  if (title) await dialog(kind).locator('input[data-field$="-title"]').fill(title);
  await dialog(kind).locator('[data-hp="dialog-confirm"]').click();
  await dialog(kind).waitFor({ state: 'detached' });
  await settled();
}

await mountFirstSpace(page, { floors: false, persistConfig: true, waitHint: false });
await installHpTestOnPage(page);
await page.locator('[data-hp="create-space"]').click();
await page.locator('ha-card[data-hp-mode="plan"]').waitFor(); await settled();

for (const mode of ['plan', 'view']) {
  await page.evaluate(mode => window.__hpTest.setMode(mode), mode); await settled();
  // An off-centre zoom of the floor on screen: the camera the new floor must not keep.
  await page.evaluate(() => { const c = window.__card, b = c._baseVb(); c._applyView(3, b[0] + b[2] * .2, b[1] + b[3] * .2); });
  await settled();
  const before = await view();
  check(`${mode}: the previous floor is really zoomed`, before.zoom > 2.5 && Math.abs(before.centre[0] - before.base[0]) > 100);
  await page.evaluate(() => window.__hpTest.openSpaceDialog('create'));
  await dialog('space').waitFor(); await save('space', `After ${mode}`);
  await page.waitForFunction(() => window.__card._mode === 'plan' && !window.__card._modeTransitionBusy); await settled();
  const after = await view();
  console.log(mode, JSON.stringify({ before, after }));
  check(`${mode}: the new floor is open`, after.space !== before.space);
  check(`${mode}: its view is centred on it`, Math.abs(after.centre[0] - after.base[0]) < 2 && Math.abs(after.centre[1] - after.base[1]) < 2);
  check(`${mode}: the zoom of the previous floor is not kept`, after.zoom < 1.6);
}
await finish(browser);
