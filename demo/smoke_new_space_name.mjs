import assert from 'node:assert/strict';
import { launchPanelCold, reportPageErrors } from './serve.mjs';
import { mountFirstSpace } from './helpers/first-space.mjs';
import { installHpTestOnPage } from './helpers/hp-test.mjs';

const { page, browser } = await launchPanelCold();
const dialog = kind => page.locator(`hp-dialog[data-kind="${kind}"]`);
const name = kind => dialog(kind).locator('input[data-field$="-title"]');
const save = kind => dialog(kind).locator('[data-hp="dialog-confirm"]');
const titles = () => page.evaluate(() => window.firstSpaceFixture.config.spaces.map(space => space.title));
const waitForSave = kind => dialog(kind).waitFor({ state: 'detached' });
const tick = () => page.evaluate(() => window.__card.updateComplete);

async function checkOpening(kind, expected, canSave = true) {
  const field = name(kind);
  await field.waitFor();
  assert.equal(await dialog(kind).locator('[id$="-cell-cm"], [data-help-key="space.cell_cm.help"]').count(), 0);
  assert.equal(await field.inputValue(), expected);
  await page.waitForFunction(kind => {
    const root = window.__card.renderRoot;
    const el = root.querySelector(`hp-dialog[data-kind="${kind}"] input[data-field$="-title"]`);
    return el && root.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length;
  }, kind, { timeout: 5000 });
  assert.equal(await field.getAttribute('aria-invalid'), null);
  assert.equal(await save(kind).isEnabled(), canSave);
}

try {
  for (const [language, defaultName, chosen, lengthUnit] of [
    ['en', 'New space', 'Workshop', 'mi'],
    ['ru', 'Новое пространство', 'Мастерская', 'km'],
  ]) {
    await page.evaluate(() => { sessionStorage.clear(); localStorage.clear(); });
    await page.reload();
    await mountFirstSpace(page, { language, lengthUnit, floors: false, persistConfig: true, waitHint: false });
    await installHpTestOnPage(page);
    await page.locator('[data-hp="trace-space"]').click();
    await checkOpening('onboarding', defaultName, false);
    await dialog('onboarding').locator('input[name="plansrc"][data-value="draw"]').check();
    await tick();
    assert.equal(await save('onboarding').isEnabled(), true);
    assert.equal(await page.evaluate(() => window.__card._imperial), lengthUnit === 'mi');
    // Saving the untouched suggestion is allowed and keeps that exact name.
    await save('onboarding').click();
    await waitForSave('onboarding');
    assert.deepEqual(await titles(), [defaultName]);

    await page.evaluate(() => window.__hpTest.openSpaceDialog('create'));
    await checkOpening('space', defaultName);
    const field = name('space');
    const review = dialog('space').locator('[data-action="review-fields"]');
    await page.keyboard.press('Backspace');
    await tick();
    assert.equal(await field.inputValue(), '');
    assert.equal(await field.getAttribute('aria-invalid'), null);
    assert.equal(await review.count(), 0);
    assert.equal(await save('space').isDisabled(), true);
    await page.keyboard.press('Tab');
    await tick();
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
    assert.equal(await review.count(), 1);
    await field.fill(chosen);
    await tick();
    assert.equal(await field.getAttribute('aria-invalid'), null);
    assert.equal(await save('space').isEnabled(), true);
    // The pointer blur follows the same rule, including whitespace-only names.
    await field.fill('   ');
    await tick();
    assert.equal(await field.getAttribute('aria-invalid'), null);
    await dialog('space').locator('#space-layer-decor').click();
    await tick();
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
    await field.fill(chosen);
    await save('space').click();
    await waitForSave('space');
    assert.deepEqual(await titles(), [defaultName, chosen]);
    assert.deepEqual(await page.evaluate(() => window.firstSpaceFixture.config.spaces
      .map(s => [s.coordinate_version, s.cell_cm])), [[1, 1], [1, 1]]);
  }
  assert.equal(await reportPageErrors(), false);
  console.log('OK: EN/RU default, selected focus, keyboard/pointer blur, correction and both save paths');
} finally {
  await browser.close();
}
