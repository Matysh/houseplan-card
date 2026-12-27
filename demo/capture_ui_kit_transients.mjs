#!/usr/bin/env node
import { largePlanFile } from './helpers/large-plan-file.mjs';
import { applyUiKitTheme } from './helpers/ui-kit-theme.mjs';
// #1146: rare-state comparison frames, not lifecycle acceptance or golden accept.
// Native input/public HA ports, with one declared recovery-controller fixture.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { launchColdView, launchPanelCold, captureUiKitSurface, finish } from './serve.mjs';
import { mountFirstSpace } from './helpers/first-space.mjs';
import { assertFreshDemoBundle } from './bundle-freshness.mjs';

process.env.HP_UI_KIT_CAPTURE_DIR ||= resolve('artifacts/ui-kit-capture');
const { values } = parseArgs({ options: { width: { type: 'string' }, theme: { type: 'string' } } });
const themes = values.theme ? [values.theme] : ['light', 'dark'];
const widths = values.width ? [Number(values.width)] : [1280, 1024, 390];
assert.ok(themes.every(theme => ['light', 'dark'].includes(theme)) && widths.every(width => Number.isInteger(width) && width >= 320));
const manifest = JSON.parse(readFileSync('dist/houseplan-assets.json', 'utf8'));
const runtime = manifest.files.find(file => /houseplan-editor-runtime-[^/]+\.js$/.test(file.path));
assert.ok(runtime);
for (const theme of themes) for (const width of widths) {
  // waitForCard=false: observe cold entry before the ordinary launch helper
  // waits for the plan to be ready. Every context starts without persisted data.
  const { page, browser } = await launchColdView({ width, height: 1000 }, 1, [], {}, undefined, undefined, undefined, false);
  try {
    // The general smoke harness defaults to a 780px host. This matrix measures
    // the actual requested card width, while the startup status is visible.
    await page.locator('#host').evaluate(host => { host.style.cssText = 'width:100%;max-width:100%;margin:0;padding:0'; });
    const startupGeometry = await page.locator('houseplan-card .floor-preparation-status').evaluate(element => {
      const stage = element.closest('.stage').getBoundingClientRect(), status = element.getBoundingClientRect();
      return { width:stage.width, pillWidth:status.width, dx:status.left-stage.left, dy:status.top-stage.top };
    });
    assert.ok(startupGeometry.width <= width && startupGeometry.pillWidth > 0
      && startupGeometry.dx >= 0 && startupGeometry.dx < 36 && startupGeometry.dy >= 0 && startupGeometry.dy < 36,
      JSON.stringify(startupGeometry));
    await captureUiKitSurface(page, 'boot-loading-states', 'houseplan-card .stage');
    await assertFreshDemoBundle(page);
    await page.waitForFunction(() => window.__card?._loadOk && !window.__card._booting && window.__card._continuity.hasCompleteFrame);
    await applyUiKitTheme(page, theme);
    await page.evaluate(async theme => {
      const card = window.__card, events = new EventTarget();
      window.__uiKitEvents = events;
      card.hass = { ...card.hass, themes: { ...card.hass.themes, darkMode: theme === 'dark' },
        connection: { ...card.hass.connection, addEventListener: events.addEventListener.bind(events),
          removeEventListener: events.removeEventListener.bind(events) } };
      await window.__hpTest.settled();
      const previous = card._continuity;
      previous.dispose();
      // private-ok: #1146 comparison-only fixture for the no-complete-frame
      // branch, unreachable from a settled smoke's cached plan. Replace the
      // owned controller with a fresh instance of the actual production class;
      // native HA disconnect/ready events still drive its timers and DOM. This
      // frame is not evidence of reachability, recovery or user acceptance.
      card._continuity = new previous.constructor(() => card.requestUpdate());
      events.dispatchEvent(new Event('disconnected'));
    }, theme);
    await captureUiKitSurface(page, 'continuity-recovery-overlay', 'houseplan-card .recoveryoverlay');
    await page.evaluate(() => window.__uiKitEvents.dispatchEvent(new Event('ready')));
    await page.locator('houseplan-card .recoveryoverlay').waitFor({ state: 'hidden' });
    let releaseChunk; const heldChunk = new Promise(resolve => { releaseChunk = resolve; });
    await page.route(`**/${runtime.path.split('/').at(-1)}*`, async route => { await heldChunk; await route.fallback(); });
    const card = page.locator('houseplan-card');
    if (await card.locator('[data-hp="mode-tab"][data-mode="plan"]').isVisible())
      await card.locator('[data-hp="mode-tab"][data-mode="plan"]').click();
    else {
      await card.locator('[data-hp="header-actions-trigger"]').click();
      await card.locator('[data-hp="header-actions-menu"] [data-hp="action"][data-action="mode-plan"]').click();
    }
    await captureUiKitSurface(page, 'editor-loading', 'houseplan-card .editorloading');
    releaseChunk();
    await card.locator('[data-hp="toolbar"][data-kind="plan"]').waitFor();
  } finally { await finish(browser); }

  const first = await launchPanelCold({ width, height: 1000 });
  try {
    await mountFirstSpace(first.page);
    await applyUiKitTheme(first.page, theme);
    await first.page.locator('[data-hp="import-floors"]').click();
    const floors = first.page.locator('hp-dialog[data-kind="import"]');
    await floors.locator('[data-action="import-manual"]').click();
    const onboarding = first.page.locator('hp-dialog[data-kind="onboarding"]'); await onboarding.waitFor();
    await captureUiKitSurface(first.page, 'onboarding-space-dialog', 'hp-dialog[data-kind="onboarding"]');
    await onboarding.locator('input[name="plansrc"][data-value="file"]').check();
    await onboarding.locator('[data-hp="image-upload"]').setInputFiles(await largePlanFile(first.page));
    const guard = first.page.locator('hp-dialog[data-kind="decor"]');
    await guard.waitFor({state:'visible'});
    await captureUiKitSurface(first.page, 'onboarding-backdrop-guard', 'hp-dialog[data-kind="decor"]');
    await guard.locator('[slot="footer"] [data-hp="dialog-cancel"]').click();
    assert.equal(await onboarding.isVisible(), true);
  } catch (error) {
    console.log('onboarding capture diagnostics', JSON.stringify(await first.page.evaluate(() => {
      const c=window.__card;
      return {source:c._spaceDialog?.source,guard:!!c._backdropGuard,toast:c._toast,
        onboarding:!!c._onboardingRuntime,editor:!!c._editorRuntime,
        dialogs:[...c.renderRoot.querySelectorAll('hp-dialog')].map(d=>({kind:d.dataset.kind,rects:d.getClientRects().length,title:d.title}))};
    })));
    throw error;
  } finally { await finish(first.browser); }
  console.log(`CAPTURE COMPLETE ${theme}/${width}`);
}
