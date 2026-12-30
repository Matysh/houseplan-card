// #2117: real keyboard, mouse and touch through the production library.
// Supply catalog metadata only; the placement is committed through fake HA.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { launch, check, finish } from './serve.mjs';

const evidence = process.env.HP_FURNITURE_LIBRARY_EVIDENCE;
if (evidence) await mkdir(evidence, { recursive: true });

const item = (en, ru, category, group = 'furniture') => ({
  name: { en, ru }, category, group, width: 60, depth: 40, height: 85,
});
const items = {
  armchair: item('Armchair', 'Кресло мягкое', 'armchair'),
  yard_hanging: item('Hanging chair', 'Подвесное кресло', 'yard_furniture'),
  washer: item('Washing machine', 'Стиральная машина', 'washer', 'appliance'),
  ice_chest: item('Ice chest', 'Ice chest', 'ice_chest', 'appliance'),
  ...Object.fromEntries(Array.from({ length: 205 }, (_, i) =>
    ['sample_cabinet_' + i, item('Kitchen cabinet ' + (i + 1), 'Кухонный шкаф ' + (i + 1), 'kitchen_cabinet')])),
};
const wait = page => page.evaluate(() => window.__hpTest.settled());
const persisted = page => page.evaluate(async () => {
  const card = window.__card;
  const { config } = await card.hass.callWS({ type: 'houseplan/config/get' });
  return config.spaces.find(s => s.id === card._space)?.decor ?? [];
});
const countColumns = row => row.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(/\s+/).length);
const shop = card => card.locator('.furnlibrary[role="dialog"]');
const action = (card, name) => card.locator('[data-action="' + name + '"]');
const searchBox = card => card.locator('[data-field="furniture-search"]');
const subject = (card, id) => card.locator('[data-hp="furniture-item"][data-id="' + id + '"]');
const controls = card => card.locator('.furnfilters');
const tool = card => card.locator('[data-hp="tool"][data-tool="furniture"]').first();
const findGroup = (card, id) => card.locator('.furngroup[data-group="' + id + '"]');
const fitCanvasPoint = card => card.evaluate(c => {
  const stage = c.renderRoot.querySelector('.stage'), b = stage.getBoundingClientRect();
  for (const [x, y] of [[.72,.72],[.48,.66],[.68,.78],[.32,.8],[.8,.52]]) {
    const p = { x:b.left+b.width*x, y:b.top+b.height*y };
    const t = c.renderRoot.elementFromPoint(p.x, p.y);
    if (t?.closest('.stage') && !t.closest('.editor-secondary, .hp-properties, .summary-panel')) return p;
  }
  throw Error('Fixture has no native placement point outside the overlay');
});

for (const mobile of [false, true]) {
  const viewport = mobile ? { width:390, height:844 } : { width:1440, height:960 };
  const opts = { reducedMotion:'reduce', ...(mobile ? { hasTouch:true } : { locale:'tr-TR' }) };
  const { page, browser } = await launch(viewport, 1, [], opts);
  try {
    await page.locator('#host').evaluate(host => { host.style.cssText = 'width:calc(100vw - 16px);padding:0;margin:0'; });
    const card = page.locator('houseplan-card').first();
    await card.evaluate(async (c, data) => {
      c._config = { ...c._config, language:'ru' };
      await c.updateComplete;
      c._furnitureCatalog.accept({ loading:false, automatic:false, error:null,
        reference:{ format:1, version:'library-smoke', sha256:'b'.repeat(64) },
        manifest:{ format:1, version:'library-smoke', items:data, objects:{} } });
    }, items);
    await wait(page);
    await page.evaluate(() => window.__hpTest.setMode('decor'));
    const press = button => mobile ? button.tap() : button.click();
    await press(tool(card));
    await expect(searchBox(card)).toHaveAttribute('aria-label', /поиск/i);
    await expect(shop(card)).toBeVisible();
    await expect.poll(() => shop(card).evaluate(el => {
      const overlay = el.closest('.editor-secondary');
      return +getComputedStyle(overlay).opacity > .99 && overlay.getAnimations().every(a => a.playState !== 'running');
    })).toBe(true);
    check((mobile ? 'phone' : 'desktop') + ' opens the complete library directly',
      (await card.locator('[data-hp="furniture-item"]').count()) >= 250);
    check((mobile ? 'phone' : 'desktop') + ' grid columns',
      await countColumns(card.locator('.furnvariants').first()), mobile ? 2 : 4);
    if (evidence) await page.screenshot({path:join(evidence,mobile ? 'phone-library.png' : 'desktop-library.png')});

    if (mobile) {
      await page.setViewportSize({ width:390, height:470 }); await wait(page);
      const body = card.locator('.furnbody');
      const top = (await controls(card).boundingBox()).y;
      const scroll = await body.evaluate(el => { el.scrollTop = 320; return el.scrollTop; });
      check('short phone scrolls results without scrolling the filters',
        scroll > 100 && Math.abs((await controls(card).boundingBox()).y - top) < 1);
      await page.setViewportSize(viewport); await wait(page);
    }
    const search = searchBox(card);
    await search.fill('кресол');
    await expect(findGroup(card, 'armchair')).toBeVisible();
    await expect(findGroup(card, 'yard_furniture')).toBeVisible();
    check((mobile ? 'phone' : 'desktop') + ' typo matches home and garden', await card.locator('.furnsimilar').isVisible());
    if (evidence) await page.screenshot({path:join(evidence,mobile ? 'phone-typo.png' : 'desktop-typo.png')});
    await search.fill('lbdfy');
    await expect(subject(card, 'sofa')).toBeVisible();
    await search.fill('стиралка');
    await expect(subject(card, 'washer')).toBeVisible();

    if (!mobile) {
      // Clear search, navigate the actual custom listbox using its keyboard,
      // and then verify the dependent category list and result count.
      await search.press('Escape');
      await expect(search).toHaveValue('');
      const categoryTrigger = action(card, 'furniture-category-filter');
      await categoryTrigger.press('ArrowDown');
      await expect(categoryTrigger).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('i');
      await expect(card.locator('[data-hp="furniture-category"][data-id="ice_chest"]')).toBeFocused();
      await page.keyboard.press('Escape');
      const rooms = action(card, 'furniture-room-filter');
      await rooms.press('ArrowDown');
      await expect(rooms).toHaveAttribute('aria-expanded', 'true');
      const room = card.locator('[data-hp="furniture-room"][data-id="kitchen"]');
      await room.focus();
      await room.press('Enter');
      await expect(rooms).toHaveAttribute('aria-expanded', 'false');
      const categories = action(card, 'furniture-category-filter');
      await categories.click();
      await expect(card.locator('[data-hp="furniture-category"][data-id="yard_furniture"]')).toHaveCount(0);
      await card.locator('[data-hp="furniture-category"][data-id="kitchen_cabinet"]').click();
      await search.fill('шкаф');
      const body = card.locator('.furnbody');
      const top = await body.evaluate(el => { el.scrollTop = 470; return el.scrollTop; });
      check('the desktop results really scrolled', top > 300);
      const head = await controls(card).boundingBox();
      const id = await body.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return [...el.querySelectorAll('button[data-hp="furniture-item"]')].find(button => {
          const b = button.getBoundingClientRect();
          return b.top > rect.top+32 && b.bottom < rect.bottom;
        })?.dataset.id;
      });
      if (!id) throw Error('No visible result at the retained scroll position');
      await subject(card, id).click();
      const back = action(card,'furniture-palette-back');
      await expect(back).toBeVisible();
      if (evidence) await page.screenshot({path:join(evidence,'desktop-placement.png')});
      await back.click();
      await expect(search).toHaveValue('шкаф');
      check('back restores exact result scroll', await body.evaluate(el => el.scrollTop), top);
      check('scrolling leaves desktop filters in place', Math.abs((await controls(card).boundingBox()).y-head.y)<1);
      await rooms.click();
      await card.locator('[data-hp="furniture-room"][data-id="garden"]').click();
      await expect(search).toHaveValue('шкаф');
      await categories.click();
      await expect(card.locator('[data-hp="furniture-category"][data-id="all"]')).toHaveAttribute('aria-selected','true');
      await categories.press('Escape');
      await expect(categories).toHaveAttribute('aria-expanded','false');
      await action(card,'furniture-search-clear').click();
      await expect(search).toHaveValue('');
      await expect(shop(card)).toBeVisible();
      await rooms.click();
      await card.locator('[data-hp="furniture-room"][data-id="all"]').click();
      await search.fill('стиралка');
    }

    const before = await persisted(page);
    await press(subject(card,'washer'));
    const width = card.locator('[data-field="furniture-width"]');
    await expect(width).toBeVisible();
    await width.fill('0.76'); await width.press('Tab');
    await expect.poll(() => card.evaluate(c => c._furnPalette?.w)).toBeCloseTo(76, 6);
    const p = await fitCanvasPoint(card);
    if (mobile) await page.touchscreen.tap(p.x,p.y);
    else await page.mouse.click(p.x,p.y);
    await page.evaluate(() => window.__hpTest.waitForWrites());
    await expect.poll(async () => (await persisted(page)).length).toBe(before.length + 1);
    const placed = (await persisted(page)).find(d => !before.some(old => old.id === d.id));
    check((mobile ? 'touch' : 'mouse') + ' saves the chosen furniture id', placed?.symbol, 'washer');
    check((mobile ? 'phone' : 'desktop') + ' sizes remain finite after the edit', Number.isFinite(placed?.w) && placed.w > 0);
    await press(tool(card));
    await expect(search).toHaveValue('');
    await press(action(card,'furniture-palette-close'));
    await expect(search).toBeHidden();
    await wait(page);
  } finally { await finish(browser); }
}
