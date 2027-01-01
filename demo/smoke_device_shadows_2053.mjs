// Legacy plans cannot re-enable shadows on device icons.
import assert from 'node:assert/strict';
import { finish } from './serve.mjs';
import { startIsoPaintScene } from './helpers/iso-paint-scene.mjs';

const { page, browser } = await startIsoPaintScene({
  width: 1100, height: 800, editableFinishes: true,
  browserArgs: ['--enable-unsafe-swiftshader'],
  configureFixture({ config }) {
    const space = config.spaces[0];
    space.settings = { ...space.settings, show_names: true, transparent_walls_3d: false };
    space.settings.device_shadows_3d = true;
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
  assert.ok(view.markers.length > 0 && view.labels > 0 && view.contacts === view.labels);
  const dlg = page.locator('houseplan-card hp-dialog[data-kind="space"][settings-layout]');
  {
    await page.evaluate(async () => {
      const c = window.__isoPaint;
      c._openSpaceDialog('edit', c._space);
      await c.updateComplete;
    });
    await dlg.locator('[data-section-target="3d"]').click();
    const shadows = dlg.locator('#space-device-shadows-3d');
    assert.equal(await shadows.count(), 0);
    await dlg.locator('[data-section-target="basics"]').click();
    const title = dlg.locator('input[id$="-title"]');
    await title.fill('Legacy icon shadows');
    await dlg.locator('[data-hp="dialog-confirm"]').click();
    await page.waitForFunction(({ labels }) => {
      const c = window.__isoPaint;
      return !c._spaceDialog && c._plan3dHost?.world.paintedContactShadows.length === labels;
    }, view);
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
    assert.equal(frame.saved, undefined);
    assert.deepEqual(frame.markers, view.markers);
    assert.ok(frame.labelsCorrect && frame.sameGeometry && frame.sameModelShadowKey);
  }
  await finish(browser, { legacyIgnored: true, switchRemoved: true, otherShadowsAndGeometryKept: true });
} finally {
  await browser.close();
}
