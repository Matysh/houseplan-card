import { launch, check, finish, requirePinnedBrowser } from './serve.mjs';

requirePinnedBrowser();
const { page, browser } = await launch({ width: 1400, height: 1000 });
const fixtureScale = 5;
const card = page.locator('houseplan-card');
const decor = card.locator('.decorlayer').last();
const click = async (name, x, y, selected) => {
  const point = await decor.evaluate((layer, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(layer.getScreenCTM());
    return { x: p.x, y: p.y };
  }, [x * fixtureScale, y * fixtureScale]);
  await page.mouse.click(point.x, point.y);
  const actual = await page.evaluate(async () => {
    const c = window.__card;
    await c.updateComplete;
    await c._editorRuntime._whenLiveEditorSettled();
    return c._decorSel ?? null;
  });
  check(`furniture select: ${name}`, actual, selected);
};

try {
  await page.evaluate(async scale => {
    const test = window.__hpTest;
    await test.setServerConfig(cfg => {
      cfg.spaces = [{ id: 'hit', title: 'Furniture selection', view_box: [0, 0, scale, scale],
        coordinate_version: 1, rooms: [], decor: [
          { id: 'sofa', kind: 'furniture', symbol: 'sofa', x: .25, y: .28, w: .36, h: .18 },
          { id: 'cover', kind: 'rect', x: .43, y: .335, w: .14, h: .085, fill: true },
          // Thin strokes and a deeper sofa keep the legacy stroke hit zone
          // from masking a missing back cushion in the selection silhouette.
          { id: 'corner', kind: 'furniture', symbol: 'sofa_corner_right',
            x: .25, y: .58, w: .39, h: .34, width_cm: 1 },
          { id: 'three', kind: 'furniture', symbol: 'sofa_three_seat',
            x: .67, y: .33, w: .30, h: .18, width_cm: 1 },
        ] }];
      for (const shape of cfg.spaces[0].decor)
        for (const key of ['x', 'y', 'w', 'h']) shape[key] *= scale;
      cfg.markers = [];
      return cfg;
    });
    await test.switchSpace('hit');
    await test.setMode('decor');
  }, fixtureScale);
  await page.evaluate(() => window.__card._fitAll());
  await page.waitForFunction(() => {
    const c = window.__card;
    return c._decorTool === 'select' && !c._cameraTransition.active
      && !c._modeTransitionBusy && !c._refitRaf && !c._pendingRefitSize;
  });
  await decor.locator('[data-id="sofa"][data-kind="furniture"]').first().waitFor({ state: 'attached' });

  await click('arm contour', 250, 370, 'sofa');
  await click('empty canvas clears selection', 650, 520, null);
  await click('seat center after deselecting', 360, 390, 'sofa');
  await click('higher item in the overlap', 495, 380, 'cover');
  await click('uncovered seat of the lower item', 360, 390, 'sofa');
  await click('empty part of the L-shaped sofa box', 335, 795, null);
  await click('interior of the chaise', 555, 785, 'corner');
  await click('clear selection before back cushion', 650, 520, null);
  await click('right back cushion of deep corner sofa', 550, 602, 'corner');
  await click('clear selection before three-seater', 650, 520, null);
  await click('right back cushion of deep three-seater', 903, 350, 'three');
} finally {
  await finish(browser);
}
