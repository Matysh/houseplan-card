// #2053: a live 3D frame follows the saved setting without replacing marker faces or room shadows.
import assert from 'node:assert/strict';
import { finish } from './serve.mjs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';

const { page, browser } = await startIsoPaintScene({
  width: 1100, height: 800, editableFinishes: true,
  browserArgs: ['--enable-unsafe-swiftshader'],
  configureFixture({ config }) {
    const space = config.spaces[0];
    space.settings = { ...space.settings, show_names: true, transparent_walls_3d: false };
    delete space.settings.device_shadows_3d;
  },
});
try {
  const view = await page.evaluate(() => {
    const c = window.__isoPaint;
    const frame = c._plan3dPresentation;
    const world = c._plan3dHost.world;
    window.__hpInitialShadowFrame = { floor: frame.world.physical.floor, models: world.labModels.shadowKey };
    return {
      markers: c._plan3dHost.markers.map(marker => [marker.center, marker.faces.length]),
      labels: frame.labelShadows?.length ?? 0,
      contacts: world.paintedContactShadows.length,
    };
  });
  assert.ok(view.markers.length > 0 && view.labels > 0 && view.contacts > view.labels);
  const dlg = page.locator('houseplan-card hp-dialog[data-kind="space"][settings-layout]');
  for (const enabled of [false, true]) {
    await page.evaluate(async () => {
      const c = window.__isoPaint;
      c._openSpaceDialog('edit', c._space);
      await c.updateComplete;
    });
    await dlg.locator('[data-section-target="3d"]').click();
    const shadows = dlg.locator('#space-device-shadows-3d');
    assert.equal(await shadows.isChecked(), !enabled);
    await shadows.setChecked(enabled);
    await dlg.locator('[data-hp="dialog-confirm"]').click();
    await page.waitForFunction(({ enabled, contacts, labels }) => {
      const c = window.__isoPaint;
      return !c._spaceDialog && c._plan3dHost?.world.paintedContactShadows.length === (enabled ? contacts : labels);
    }, { enabled, ...view });
    const frame = await page.evaluate(() => {
      const c = window.__isoPaint;
      const frame = c._plan3dPresentation;
      const world = c._plan3dHost.world;
      const original = window.__hpInitialShadowFrame;
      return {
        saved: c._serverCfg.spaces.find(s => s.id === c._space).settings.device_shadows_3d,
        sameGeometry: frame.world.physical.floor === original.floor,
        sameModelShadowKey: world.labModels.shadowKey === original.models,
        markers: c._plan3dHost.markers.map(marker => [marker.center, marker.faces.length]),
        labelsCorrect: JSON.stringify(world.paintedContactShadows.slice(0, frame.labelShadows.length)) === JSON.stringify(frame.labelShadows),
      };
    });
    assert.equal(frame.saved, enabled ? undefined : false);
    assert.deepEqual(frame.markers, view.markers);
    assert.ok(frame.labelsCorrect && frame.sameGeometry && frame.sameModelShadowKey);
  }
  await finish(browser, { defaultOn: true, settingsSaveUpdatesFrame: true, otherShadowsAndGeometryKept: true });
} finally {
  await browser.close();
}
