import { launch, check, finish, requirePinnedBrowser } from './serve.mjs';

requirePinnedBrowser();
const { page, browser } = await launch({ width: 1400, height: 1000 });
const card = page.locator('houseplan-card');
const decor = card.locator('.decorlayer').last();
const click = async (name, x, y, selected) => {
  const point = await decor.evaluate((layer, [x, y]) => {
    const p = new DOMPoint(x, y).matrixTransform(layer.getScreenCTM());
    return { x: p.x, y: p.y };
  }, [x, y]);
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
  await page.evaluate(async () => {
    const test = window.__hpTest;
    await test.setServerConfig(cfg => {
      cfg.spaces = [{ id: 'hit', title: 'Furniture selection', view_box: [0, 0, 1, 1],
        cell_cm: 5, rooms: [], decor: [
          { id: 'sofa', kind: 'furniture', symbol: 'sofa', x: .25, y: .28, w: .36, h: .18 },
          { id: 'cover', kind: 'rect', x: .43, y: .335, w: .14, h: .085, fill: true },
          { id: 'corner', kind: 'furniture', symbol: 'sofa_corner_right', x: .25, y: .58, w: .39, h: .255 },
        ] }];
      cfg.markers = [];
      return cfg;
    });
    await test.switchSpace('hit');
    await test.setMode('decor');
  });
  await page.evaluate(() => window.__card._fitAll());
  await page.waitForFunction(() => {
    const c = window.__card;
    return c._decorTool === 'select' && !c._cameraTransition.active
      && !c._modeTransitionBusy && !c._refitRaf && !c._pendingRefitSize;
  });
  await decor.locator('[data-id="sofa"][data-kind="furniture"]').first().waitFor({ state: 'attached' });

  await click('arm contour', 250, 370, 'sofa');
  await click('empty canvas clears selection', 180, 370, null);
  await click('seat center after deselecting', 360, 390, 'sofa');
  await click('higher item in the overlap', 495, 380, 'cover');
  await click('uncovered seat of the lower item', 360, 390, 'sofa');
  await click('empty part of the L-shaped sofa box', 335, 795, null);
  await click('interior of the chaise', 555, 785, 'corner');
} finally {
  await finish(browser);
}
