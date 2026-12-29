import assert from 'node:assert/strict';
import { launch, reportPageErrors } from './serve.mjs';
import { installSettingsSpaceFixture } from './helpers/settings-space-945-fixture.mjs';

const { page, browser } = await launch({ width: 1200, height: 900 });
const dialogs = [
  { kind: 'settings', open: () => page.evaluate(() => window.__card._openSettingsDialog()), section: 'display' },
  { kind: 'space', open: () => page.evaluate(() => window.__hpTest.openSpaceDialog('edit', 'f1').then(() => null)), section: 'appearance' },
];

try {
  await installSettingsSpaceFixture(page);
  for (const { kind, open, section } of dialogs) {
    for (const viewport of [{ width: 1200, height: 900 }, { width: 760, height: 480 }, { width: 390, height: 480 }]) {
      await page.setViewportSize(viewport);
      await open();
      const dialog = page.locator('houseplan-card hp-dialog[settings-layout][data-kind="' + kind + '"]');
      const nav = dialog.locator('.hpf-settings-nav');
      const mobile = dialog.locator('.hpf-settings-mobile');
      const mobileLayout = viewport.width < 550;
      if (mobileLayout) {
        assert.equal(await nav.isVisible(), false);
        await mobile.locator('select').selectOption(section);
      } else {
        await nav.locator('[data-section-target="' + section + '"]').click();
      }
      const layout = mobileLayout ? mobile : nav;
      const coords = () => layout.evaluate(el => [el, ...el.querySelectorAll('button')]
        .map(n => n.getBoundingClientRect()).map(({ x, y }) => [x, y]));
      const content = dialog.locator('.hpf-settings-content');
      const pane = content.locator('[data-settings-section="' + section + '"]');
      await pane.waitFor({ state: 'visible' });
      await content.hover();
      const before = await coords();
      const realOverflow = await content.evaluate(el => el.scrollHeight - el.clientHeight);
      assert.ok(realOverflow >= 20, kind + ' has scrollable real settings');
      await page.mouse.wheel(0, 280);
      await content.evaluate(el => new Promise(resolve => {
        if (el.scrollTop > 0) resolve();
        else el.addEventListener('scroll', resolve, { once: true });
      }), undefined, { timeout: 5000 });
      assert.deepEqual(await coords(), before, kind + ' navigation stays fixed at ' + viewport.width);
      const bottom = await content.evaluate(el => {
        el.scrollTop = el.scrollHeight;
        // The plan view section ends with notes about the spaces that override it.
        const visibleControls = [...el.querySelectorAll('input,button,select,.hpf-callout')].filter(n => n.getClientRects().length);
        const last = visibleControls.at(-1)?.getBoundingClientRect();
        const clip = el.getBoundingClientRect();
        return !!last && last.top >= clip.top - 1 && last.bottom <= clip.bottom + 1;
      });
      assert.ok(bottom, kind + ' lower content can be scrolled into view');
      const cancel = dialog.locator('.btn[data-hp="dialog-cancel"]');
      await cancel.click();
      await dialog.waitFor({ state: 'hidden' });
    }
  }
  assert.equal(await reportPageErrors(), false);
  console.log('OK: space and general settings retain navigation during desktop, short and mobile scrolling');
} finally { await browser.close(); }
